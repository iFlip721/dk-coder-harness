import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeTestCases } from '../src/helpers/ts.ts'
import { makeTree } from './helpers.ts'

describe('removeTestCases', () => {
  it('removes matching it/test cases and the imports only they used', () => {
    const src = [
      "import { it, expect, vi } from 'vitest'",
      "import { report } from './report.ts'",
      "import type {} from './augment.ts'",
      '',
      "it('keeps', () => { expect(1).toBe(1) })",
      "it.each([1])('drops %s', () => { const t = vi.fn(); report(t, 'productAnalytics') })",
      "test('drops too', () => { expect(report).toBeDefined() /* productAnalytics */ })",
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    const result = removeTestCases(ctx, ['*.ts'], [/productAnalytics/])
    expect(readFileSync(join(ctx.root, 'a.spec.ts'), 'utf8')).toBe(
      "import { it, expect } from 'vitest'\nimport type {} from './augment.ts'\n\nit('keeps', () => { expect(1).toBe(1) })\n",
    )
    expect(result).toEqual({ changed: ['a.spec.ts'], matched: 2 })
  })

  it('deletes a file whose every test case was removed', () => {
    const src = "import { it } from 'vitest'\nimport { track } from './t.ts'\n\nit('tracks', () => { track('productAnalytics') })\n"
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src, 'b.spec.ts': "describe('x', () => { it('y', () => {}) })\n" }))
    expect(removeTestCases(ctx, ['*.ts'], [/productAnalytics/])).toEqual({ changed: ['a.spec.ts'], matched: 1 })
    expect(existsSync(join(ctx.root, 'a.spec.ts'))).toBe(false)
  })

  it('removes describe blocks left without a test case, nested ones included', () => {
    const src = [
      "import { afterEach, describe, it } from 'vitest'",
      '',
      "describe('analytics', () => {",
      '  afterEach(() => {})',
      "  describe.each([1])('inner %s', () => {",
      "    it('tracks', () => { track('productAnalytics') })",
      '  })',
      '})',
      '',
      "describe('kept', () => {",
      "  it('works', () => {})",
      "  it('tracks', () => { track('productAnalytics') })",
      '})',
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    expect(removeTestCases(ctx, ['*.ts'], [/productAnalytics/])).toEqual({ changed: ['a.spec.ts'], matched: 2 })
    expect(readFileSync(join(ctx.root, 'a.spec.ts'), 'utf8')).toBe(
      "import { describe, it } from 'vitest'\ndescribe('kept', () => {\n  it('works', () => {})\n})\n",
    )
  })

  it('leaves files without a matching case untouched', () => {
    const src = "import { report } from './report.ts'\nreport('productAnalytics')\n"
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    expect(removeTestCases(ctx, ['*.ts'], [/productAnalytics/])).toEqual({ changed: [], matched: 0 })
    expect(readFileSync(join(ctx.root, 'a.spec.ts'), 'utf8')).toBe(src)
  })
})
