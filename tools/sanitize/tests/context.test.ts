import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext, SanitizeError } from '../src/context.ts'
import { makeTree } from './helpers.ts'

describe('RepoContext', () => {
  it('records every file a delete removes, and nothing a move relocates', () => {
    const ctx = RepoContext.load(makeTree({ 'a/b.txt': '', 'a/c/d.txt': '', 'e.txt': '', 'f.txt': '' }))
    ctx.delete('a')
    ctx.move('e.txt', 'g.txt')
    expect(['a/b.txt', 'a/c/d.txt', 'a', 'e.txt', 'f.txt'].map((p) => ctx.wasDeleted(p))).toEqual([true, true, false, false, false])
  })

  it('files() is sorted and excludes .git', () => {
    const ctx = RepoContext.load(makeTree({ 'b.txt': '', 'a/c.txt': '', '.git/HEAD': '' }))
    expect(ctx.files()).toEqual(['a/c.txt', 'b.txt'])
  })

  it('isText detects NUL', () => {
    const ctx = RepoContext.load(makeTree({ 'bin.dat': Buffer.from([0x50, 0x00]), 't.txt': 'hello' }))
    expect(ctx.isText('bin.dat')).toBe(false)
    expect(ctx.isText('t.txt')).toBe(true)
  })

  it('read on binary throws SanitizeError binary', () => {
    const ctx = RepoContext.load(makeTree({ 'bin.dat': Buffer.from([0x50, 0x00]) }))
    expect(() => ctx.read('bin.dat')).toThrowError(SanitizeError)
    try {
      ctx.read('bin.dat')
    } catch (e) {
      expect((e as SanitizeError).code).toBe('binary')
    }
  })

  it('write through symlink edits target and keeps link', () => {
    const root = makeTree({ 'AGENTS.md': 'x', 'CLAUDE.md': { link: 'AGENTS.md' } })
    const ctx = RepoContext.load(root)
    ctx.write('CLAUDE.md', 'y')
    expect(ctx.read('AGENTS.md')).toBe('y')
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('y')
    expect(ctx.isSymlink('CLAUDE.md')).toBe(true)
    expect(lstatSync(join(root, 'CLAUDE.md')).isSymbolicLink()).toBe(true)
  })

  it('lists symlinks as entries without descending into linked directories', () => {
    const ctx = RepoContext.load(makeTree({ 'd/f.txt': 'a', 'link': { link: 'd' } }))
    expect(ctx.files()).toEqual(['d/f.txt', 'link'])
    expect(ctx.isSymlink('link')).toBe(true)
  })

  it('move refuses collision', () => {
    const root = makeTree({ a: 'A', b: 'B' })
    const ctx = RepoContext.load(root)
    try {
      ctx.move('a', 'b')
      expect.unreachable()
    } catch (e) {
      expect((e as SanitizeError).code).toBe('collision')
    }
    expect(ctx.read('a')).toBe('A')
    expect(ctx.read('b')).toBe('B')
  })

  it('move keeps symlinks as symlinks and moves directories', () => {
    const root = makeTree({ 'AGENTS.md': 'x', 'CLAUDE.md': { link: 'AGENTS.md' }, 'd/f.txt': 'f' })
    const ctx = RepoContext.load(root)
    ctx.move('CLAUDE.md', 'C2.md')
    ctx.move('d', 'e/d2')
    expect(readlinkSync(join(root, 'C2.md'))).toBe('AGENTS.md')
    expect(ctx.files()).toEqual(['AGENTS.md', 'C2.md', 'e/d2/f.txt'])
    expect(ctx.exists('d')).toBe(false)
  })

  it('delete directory updates index', () => {
    const root = makeTree({ 'd/a.txt': '1', 'd/s/b.txt': '2', 'k.txt': '3' })
    const ctx = RepoContext.load(root)
    ctx.delete('d')
    expect(ctx.files()).toEqual(['k.txt'])
    expect(existsSync(join(root, 'd'))).toBe(false)
  })

  it('glob matches dotfiles, honours ignore and is sorted', () => {
    const ctx = RepoContext.load(makeTree({ '.github/w.yml': '', 'src/b.ts': '', 'src/a.ts': '', 'src/x.d.ts': '' }))
    expect(ctx.glob('**/*.ts', ['**/*.d.ts'])).toEqual(['src/a.ts', 'src/b.ts'])
    expect(ctx.glob(['.github/**'])).toEqual(['.github/w.yml'])
  })
})
