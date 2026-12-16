import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { editExact } from '../src/helpers/text.ts'
import { makeTree } from './helpers.ts'

describe('editExact', () => {
  it('replaces every occurrence of strings and regexes and counts them', () => {
    const ctx = RepoContext.load(makeTree({ 'a.ts': 'x $1 x\r\ny\r\n' }))
    const result = editExact(ctx, [
      { file: 'a.ts', from: 'x', to: 'z' },
      { file: 'a.ts', from: /^y$/m, to: '$&w' },
    ])
    expect(readFileSync(join(ctx.root, 'a.ts'), 'utf8')).toBe('z $1 z\r\n$&w\r\n')
    expect(result).toEqual({ changed: ['a.ts'], matched: 3 })
  })

  it('throws no-match for an edit that matches nothing or a missing file', () => {
    const ctx = RepoContext.load(makeTree({ 'a.ts': 'x\n' }))
    expect(() => editExact(ctx, [{ file: 'a.ts', from: 'q', to: '' }])).toThrow(/a\.ts: no match for q/)
    expect(() => editExact(ctx, [{ file: 'b.ts', from: 'x', to: '' }])).toThrow(/file not found: b\.ts/)
  })
})
