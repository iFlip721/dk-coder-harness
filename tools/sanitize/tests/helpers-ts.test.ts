import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeImportsOf } from '../src/helpers/ts.ts'
import { makeTree } from './helpers.ts'

const MOD = ['@x/analytics']

function run(src: string, opts?: Parameters<typeof removeImportsOf>[3], file = 'a.ts') {
  const ctx = RepoContext.load(makeTree({ [file]: src }))
  const result = removeImportsOf(ctx, ['**/*.{ts,tsx}'], MOD, opts)
  return { result, out: readFileSync(join(ctx.root, file), 'utf8'), ctx }
}

describe('removeImportsOf', () => {
  it('removes import and call statement', () => {
    const { result, out } = run(`import { track } from '@x/analytics'\ntrack('a')\nkeep()\n`)
    expect(out).toBe('keep()\n')
    expect(result).toMatchObject({ matched: 1, changed: ['a.ts'] })
  })

  it('removes subpath import', () => {
    const { out } = run(`import { track } from '@x/analytics/client'\ntrack('a')\nkeep()\n`)
    expect(out).toBe('keep()\n')
  })

  it('does not match a sibling package sharing the prefix', () => {
    const src = `import { t } from '@x/analytics-other'\nt()\n`
    const { out, result } = run(src)
    expect(out).toBe(src)
    expect(result.matched).toBe(0)
  })

  it('removes export-from declarations', () => {
    const { out } = run(`export * from '@x/analytics'\nexport { a } from '@x/analytics/b'\nkeep()\n`)
    expect(out).toBe('keep()\n')
  })

  it('removes JSX attribute', () => {
    const { out } = run(
      `import { track } from '@x/analytics'\nexport const a = <Sidebar trackProductEvent={track} title="t" />\n`,
      undefined,
      'a.tsx',
    )
    expect(out).toBe(`export const a = <Sidebar title="t" />\n`)
  })

  it('removes object property and array element', () => {
    const { out } = run(
      `import { track, T } from '@x/analytics'\nconst o = { a: 1, t: track, b: 2 }\nconst l = [1, track, 2]\nconst m = { a: 1, onClick: () => track('x') }\nkeep(o, l, m)\n`,
    )
    expect(out).toContain('{ a: 1, b: 2 }')
    expect(out).toContain('[1, 2]')
    expect(out).toContain('const m = { a: 1 }')
    expect(out).not.toContain('track')
  })

  it('removes if-statement on removed binding', () => {
    const { out } = run(`import { enabled } from '@x/analytics'\nif (enabled) {\n  other()\n}\nkeep()\n`)
    expect(out).toBe('keep()\n')
  })

  it('removes case clause and cascades through variable statements', () => {
    const { out } = run(
      `import { K } from '@x/analytics'\nconst t = K\nswitch (v) {\n  case K:\n    a()\n    break\n  case 'b':\n    b()\n}\nuse(t)\nkeep()\n`,
    )
    expect(out).not.toContain('case K')
    expect(out).toContain(`case 'b'`)
    expect(out).not.toContain('const t')
    expect(out).not.toContain('use(t)')
    expect(out).toContain('keep()')
  })

  it('removes type alias and interface referencing a removed type', () => {
    const { out } = run(
      `import type { Ev } from '@x/analytics'\ntype E = Ev | null\ninterface P { e: E }\nconst z: number = 1\n`,
    )
    expect(out).toBe('const z: number = 1\n')
  })

  it('leaves unrelated code byte-identical', () => {
    const rest = `// header comment\nconst   a  =  1 ;\n\n/* block */\nfunction f( x ) { return x+1 }\n`
    const { out } = run(`import { track } from '@x/analytics'\n${rest}track('a')\n`)
    expect(out).toBe(rest)
  })

  it('leaves unremovable references alone and does not write unchanged files', () => {
    const src = `function f() {\n  return 1\n}\nconst ok = 1\n`
    const ctx = RepoContext.load(makeTree({ 'a.ts': src }))
    const before = statSync(join(ctx.root, 'a.ts')).mtimeMs
    const r = removeImportsOf(ctx, ['**/*.ts'], MOD)
    expect(r).toMatchObject({ matched: 0, changed: [] })
    expect(statSync(join(ctx.root, 'a.ts')).mtimeMs).toBe(before)
    const kept = run(`import { t } from '@x/analytics'\nfunction f() {\n  return t()\n}\n`)
    expect(kept.out).toBe(`function f() {\n  return t()\n}\n`)
  })

  it('matches RegExp modules', () => {
    const ctx = RepoContext.load(makeTree({ 'a.ts': `import { t } from '@y/zed/sub'\nt()\nkeep()\n` }))
    const r = removeImportsOf(ctx, ['**/*.ts'], [/^@y\//])
    expect(r.matched).toBe(1)
    expect(readFileSync(join(ctx.root, 'a.ts'), 'utf8')).toBe('keep()\n')
  })

  it('skips symlinks', () => {
    const ctx = RepoContext.load(
      makeTree({ 'a.ts': `import { t } from '@x/analytics'\nt()\n`, 'b.ts': { link: 'a.ts' } }),
    )
    const r = removeImportsOf(ctx, ['**/*.ts'], MOD)
    expect(r.changed).toEqual(['a.ts'])
    expect(ctx.isSymlink('b.ts')).toBe(true)
  })

  it('optional-chain call through ctx.get is removed', () => {
    const { out, result } = run(`ctx.get('productAnalytics')?.track('x')\nkeep()\n`, {
      removeCallsMatching: [/productAnalytics/],
    })
    expect(out).toBe('keep()\n')
    expect(result.changed).toEqual(['a.ts'])
    expect(result.matched).toBe(0)
    expect(result.notes?.join('\n')).toContain('a.ts')
  })

  const IMP = `import { track } from '@x/analytics'\n`

  it('removes an unbraced sole if branch by removing the whole if', () => {
    expect(run(`${IMP}if (x) track()\nkeep()\n`).out).toBe('keep()\n')
  })

  it('leaves unbraced else, loop and labeled bodies valid', () => {
    for (const body of [
      `if (x) keep()\nelse track()\n`,
      `if (x) track()\nelse keep()\n`,
      `for (;;) track()\n`,
      `while (x) track()\n`,
      `lbl: track()\n`,
    ]) {
      const { out } = run(`${IMP}${body}`)
      expect(out).toBe(body)
    }
  })

  it('removes matching calls only where the output stays valid', () => {
    const { out } = run(`for (;;) a.productAnalytics()\nkeep()\n`, { removeCallsMatching: [/productAnalytics/] })
    expect(out).toBe(`for (;;) a.productAnalytics()\nkeep()\n`)
  })

  it('removes only the offending declarator of a multi-declarator statement', () => {
    const { out } = run(`${IMP}const a = track, b = 2\nuse(a)\nuse(b)\n`)
    expect(out).toBe(`const b = 2\nuse(b)\n`)
  })

  it('keeps the comment above a removed import', () => {
    const { out } = run(`/** Module doc. */\nimport { track } from '@x/analytics'\nimport { a } from 'b'\na()\n`)
    expect(out).toBe(`/** Module doc. */\nimport { a } from 'b'\na()\n`)
  })

  it('removes only the innermost statement matching removeCallsMatching', () => {
    const src = `register(() => {\n  ctx.get('productAnalytics')?.track('x')\n  keep()\n})\n`
    const { out } = run(src, { removeCallsMatching: [/productAnalytics/] })
    expect(out).toBe(`register(() => {\n  keep()\n})\n`)
  })
})
