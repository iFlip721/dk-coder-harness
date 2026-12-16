import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { makeTree, PI_AI_ALLOWED_ROWS } from './helpers.ts'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const run = (...args: string[]) => spawnSync('npx', ['tsx', 'src/cli.ts', ...args], { encoding: 'utf8', cwd })
const EMPTY_RULES = fileURLToPath(new URL('empty-rules.ts', import.meta.url))
const runEmpty = (...args: string[]) => run('--rules', EMPTY_RULES, ...args)

const ALLOWED_TREE = {
  LICENSE: 'Copyright (c) 2026 DeepSeek\n',
  'package.json': '{"dependencies":{"@deepseek-ai/libreoffice-kit":"1.0.0"}}\n',
  'pnpm-lock.yaml': "'@deepseek-ai/libreoffice-kit@1.0.0': {}\n",
  'THIRD_PARTY_NOTICES.md': '[kit](https://github.com/deepseek-ai/dsh-libreoffice-kit)\n',
  ...PI_AI_ALLOWED_ROWS,
}

describe('cli', () => {
  it('exits 2 without --root', () => {
    const r = run()
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('--root')
  })

  it('exits 0 on empty rule set with a clean audit and writes report json+md', () => {
    const root = makeTree({ ...ALLOWED_TREE, 'a.txt': 'a' })
    const out = makeTree({})
    const json = join(out, 'r', 'report.json')
    const r = runEmpty('--root', root, '--report', json, '--upstream-sha', 'abc123')
    expect(r.status).toBe(0)
    const report = JSON.parse(readFileSync(json, 'utf8'))
    expect(report.upstreamSha).toBe('abc123')
    expect(report.audit.ok).toBe(true)
    expect(existsSync(join(out, 'r', 'report.md'))).toBe(true)
  })

  it('exits 1 with code audit and still writes the report', () => {
    const root = makeTree({ ...ALLOWED_TREE, 'src/a.ts': 'const x = "DeepSeek"\n' })
    const out = makeTree({})
    const json = join(out, 'report.json')
    const r = runEmpty('--root', root, '--report', json)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('code: audit')
    expect(JSON.parse(readFileSync(json, 'utf8')).error.code).toBe('audit')
    expect(readFileSync(join(out, 'report.md'), 'utf8')).toContain('src/a.ts:1')
  })

  it('skips the audit when --until is set', () => {
    const root = makeTree({ 'a.txt': 'DeepSeek' })
    expect(runEmpty('--root', root, '--until', 'delete').status).toBe(0)
  })

  it('surfaces the original error when the report cannot be written', () => {
    const root = makeTree({ 'src/a.ts': 'DeepSeek\n' })
    const blocker = makeTree({ file: 'x' })
    const r = runEmpty('--root', root, '--report', join(blocker, 'file', 'report.json'))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('code: audit')
    expect(r.stderr).toContain('could not write report')
  })

  it('exits 2 for an empty or unknown --until and unknown --only ids', () => {
    const root = makeTree({ 'a.txt': 'a' })
    expect(run('--root', root, '--until', '').status).toBe(2)
    expect(run('--root', root, '--until', 'nope').status).toBe(2)
    const only = run('--root', root, '--only', 'missing-rule')
    expect(only.status).toBe(2)
    expect(only.stderr).toContain('missing-rule')
  })
})

describe('cli --only', () => {
  it('runs one real rule and skips the audit', () => {
    const root = makeTree({ '.github/workflows/x.yml': 'name: x\n', 'a.txt': 'DeepSeek' })
    const r = run('--root', root, '--only', 'workflows/delete')
    expect(r.status).toBe(0)
    expect(existsSync(join(root, '.github'))).toBe(false)
    expect(existsSync(join(root, 'a.txt'))).toBe(true)
  })
})

describe('cli --audit-only', () => {
  it('audits only the listed files with the shipped allowlist and runs no rules', () => {
    const root = makeTree({ 'pnpm-lock.yaml': "'@deepseek-ai/libreoffice-kit@1.0.0': {}\n", '.github/workflows/x.yml': 'name: DeepSeek\n' })
    expect(run('--root', root, '--audit-only', 'pnpm-lock.yaml').status).toBe(0)
    expect(existsSync(join(root, '.github/workflows/x.yml'))).toBe(true)
  })

  it('exits 1 with code audit on a hit in a listed file', () => {
    const root = makeTree({ 'pnpm-lock.yaml': "'@deepseek-ai/dsh-old@1.0.0': {}\n" })
    const r = run('--root', root, '--audit-only', 'pnpm-lock.yaml')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('code: audit')
    expect(r.stderr).toContain('pnpm-lock.yaml:1')
  })

  it('exits 2 for a listed file that does not exist or with rule options', () => {
    const root = makeTree({ 'a.txt': 'a' })
    expect(run('--root', root, '--audit-only', 'missing.yaml').status).toBe(2)
    expect(run('--root', root, '--audit-only', 'a.txt', '--only', 'workflows/delete').status).toBe(2)
  })
})
