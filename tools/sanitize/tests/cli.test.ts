import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeTree } from './helpers.ts'

const run = (...args: string[]) => spawnSync('npx', ['tsx', 'src/cli.ts', ...args], { encoding: 'utf8' })

describe('cli', () => {
  it('exits 2 without --root', () => {
    const r = run()
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('--root')
  })

  it('exits 0 on empty rule set and writes report json+md', () => {
    const root = makeTree({ 'a.txt': 'a' })
    const out = makeTree({})
    const json = join(out, 'r', 'report.json')
    const r = run('--root', root, '--report', json, '--upstream-sha', 'abc123')
    expect(r.status).toBe(0)
    expect(JSON.parse(readFileSync(json, 'utf8')).upstreamSha).toBe('abc123')
    expect(existsSync(join(out, 'r', 'report.md'))).toBe(true)
  })
})
