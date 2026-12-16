import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { lockfile } from '../rules/90-lockfile.ts'
import { selfRemoval } from '../rules/99-self-removal.ts'
import { rules } from '../rules/index.ts'
import { makeTree } from './helpers.ts'

describe('rule 90: lockfile', () => {
  it('matches once when pnpm-lock.yaml exists and notes the refresh', async () => {
    const ctx = RepoContext.load(makeTree({ 'pnpm-lock.yaml': 'lockfileVersion: 9\n' }))
    const result = await lockfile.apply(ctx)
    expect(result.matched).toBe(1)
    expect(result.changed).toEqual([])
    expect(result.notes?.join(' ')).toContain('--lockfile-only')
  })

  it('does not match without a lockfile and is required', async () => {
    const result = await lockfile.apply(RepoContext.load(makeTree({ 'package.json': '{}\n' })))
    expect(result.matched).toBe(0)
    expect(lockfile.optional).toBe(false)
  })
})

describe('rule 99: self-removal', () => {
  it('deletes the sanitizer and the fork-only workflows, counting removed paths', async () => {
    const root = makeTree({
      'tools/sanitize/src/cli.ts': 'x\n',
      'tools/sanitize/package.json': '{}\n',
      '.github/workflows/sanitize.yml': 'a\n',
      '.github/workflows/sync-upstream.yml': 'b\n',
      'package.json': '{}\n',
    })
    const result = await selfRemoval.apply(RepoContext.load(root))
    expect(result.matched).toBe(3)
    expect(existsSync(join(root, 'tools/sanitize'))).toBe(false)
    expect(existsSync(join(root, '.github/workflows/sanitize.yml'))).toBe(false)
    expect(existsSync(join(root, 'package.json'))).toBe(true)
  })

  it('runs last, after the lockfile rule', () => {
    expect(rules.slice(-2)).toEqual([lockfile, selfRemoval])
  })
})
