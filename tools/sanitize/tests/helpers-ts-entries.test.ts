import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeStringEntries } from '../src/helpers/ts.ts'
import { makeTree } from './helpers.ts'

function run(src: string, values: string[], subpaths?: boolean) {
  const ctx = RepoContext.load(makeTree({ 'a.ts': src }))
  const result = removeStringEntries(ctx, ['*.ts'], values, { subpaths })
  return { result, out: readFileSync(join(ctx.root, 'a.ts'), 'utf8') }
}

describe('removeStringEntries', () => {
  it('removes object properties keyed by a value, including multi-line values', () => {
    const src = `const a = {\n  'x': ['A'],\n  'gone': [\n    'B',\n  ],\n  keep: 1,\n}\n`
    const { out, result } = run(src, ['gone'])
    expect(out).toBe(`const a = {\n  'x': ['A'],\n  keep: 1,\n}\n`)
    expect(result).toMatchObject({ matched: 1, changed: ['a.ts'] })
  })

  it('removes array elements on their own line, keeping the trailing comma style', () => {
    const { out, result } = run(`const a = [\n  'x',\n  'gone',\n  'y'\n]\n`, ['gone'])
    expect(out).toBe(`const a = [\n  'x',\n  'y'\n]\n`)
    expect(result.matched).toBe(1)
  })

  it('removes a tuple whose first item is the value', () => {
    const { out } = run(`const a = [\n  ['gone/x', 'why'],\n  ['keep', 'why'],\n]\n`, ['gone'], true)
    expect(out).toBe(`const a = [\n  ['keep', 'why'],\n]\n`)
  })

  it('leaves inline lists, argument arrays, other literals and partial matches alone', () => {
    const src = `const a = ['gone-too', 'gone']\nf(['--filter', 'gone', 'run'])\nconst b = { k: 'gone' }\n`
    const { out, result } = run(src, ['gone'])
    expect(out).toBe(src)
    expect(result).toEqual({ changed: [], matched: 0 })
  })

  it('matches subpaths only when asked', () => {
    const src = `const a = {\n  'gone/remote': 1,\n  'gone-x/remote': 2,\n}\n`
    expect(run(src, ['gone']).out).toBe(src)
    expect(run(src, ['gone'], true).out).toBe(`const a = {\n  'gone-x/remote': 2,\n}\n`)
  })
})
