import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { renderMarkdown } from '../src/report.ts'
import { defineRule, type Phase } from '../src/rule.ts'
import { runRules } from '../src/runner.ts'
import { makeTree } from './helpers.ts'

const ctx = () => RepoContext.load(makeTree({ 'a.txt': 'a' }))
const rule = (id: string, phase: Phase, matched = 1, optional = false) =>
  defineRule({ id, phase, description: id, optional, apply: () => ({ changed: [], matched }) })

describe('runRules', () => {
  it('runs phases in PHASES order regardless of array order', async () => {
    const report = await runRules(ctx(), [rule('f', 'finalize'), rule('d', 'delete')])
    expect(report.rules.map((r) => r.phase)).toEqual(['delete', 'finalize'])
  })

  it('keeps declaration order within a phase', async () => {
    const report = await runRules(ctx(), [rule('b', 'detach'), rule('a', 'detach')])
    expect(report.rules.map((r) => r.id)).toEqual(['b', 'a'])
  })

  it('fails on required rule with zero matches', async () => {
    await expect(runRules(ctx(), [rule('x', 'delete', 0)])).rejects.toMatchObject({
      code: 'no-match',
      ruleId: 'x',
    })
  })

  it('optional rule with zero matches passes', async () => {
    const report = await runRules(ctx(), [rule('x', 'delete', 0, true)])
    expect(report.rules[0]?.matched).toBe(0)
  })

  it('until stops after the named phase', async () => {
    const report = await runRules(ctx(), [rule('d', 'delete'), rule('r', 'rename-paths'), rule('f', 'finalize')], {
      until: 'rename-paths',
    })
    expect(report.rules.map((r) => r.id)).toEqual(['d', 'r'])
  })

  it('only filters by rule id', async () => {
    const report = await runRules(ctx(), [rule('d', 'delete'), rule('f', 'finalize')], { only: ['f'] })
    expect(report.rules.map((r) => r.id)).toEqual(['f'])
  })

  it('fails with usage on duplicate ids, unknown only ids and invalid until', async () => {
    await expect(runRules(ctx(), [rule('a', 'delete'), rule('a', 'detach')])).rejects.toMatchObject({ code: 'usage' })
    await expect(runRules(ctx(), [rule('a', 'delete')], { only: ['zz'] })).rejects.toMatchObject({ code: 'usage' })
    await expect(runRules(ctx(), [rule('a', 'delete')], { only: [] })).rejects.toMatchObject({ code: 'usage' })
    await expect(runRules(ctx(), [rule('a', 'delete')], { until: 'bogus' as Phase })).rejects.toMatchObject({
      code: 'usage',
    })
  })

  it('attaches the records gathered so far to a failing run', async () => {
    const err = await runRules(ctx(), [rule('ok', 'delete'), rule('bad', 'detach', 0)]).catch((e: unknown) => e)
    expect(err).toMatchObject({ code: 'no-match', partialRecords: [{ id: 'ok' }] })
  })

  it('rethrows non-Sanitize errors unchanged', async () => {
    const boom = new Error('boom')
    const bad = defineRule({ id: 'b', phase: 'delete', description: '', apply: () => { throw boom } })
    await expect(runRules(ctx(), [bad])).rejects.toBe(boom)
  })

  it('report is deterministic', async () => {
    const report = await runRules(ctx(), [rule('d', 'delete')])
    report.rules[0]!.ms = 1234
    const md = renderMarkdown(report)
    expect(md).not.toMatch(/1234|\d{4}-\d{2}-\d{2}|\bms\b/)
    expect(md).toContain('| d | delete | 1 | 0 |')
    expect(JSON.stringify(report)).toContain('"ms":1234')
  })
})
