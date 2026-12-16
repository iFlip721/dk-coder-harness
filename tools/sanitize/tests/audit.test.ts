import { describe, expect, it } from 'vitest'
import { type AllowEntry, runAudits } from '../src/audit.ts'
import { RepoContext } from '../src/context.ts'
import { renderMarkdown } from '../src/report.ts'
import { allowlist } from '../rules/allowlist.ts'
import { makeTree, PI_AI_ALLOWED_ROWS, type TreeSpec } from './helpers.ts'

const audit = (spec: TreeSpec, allow: AllowEntry[] = []) => runAudits(RepoContext.load(makeTree(spec)), allow)

describe('runAudits', () => {
  it('reports name hit with line number', () => {
    const r = audit({ 'src/a.ts': 'ok\nconst x = "Deep-Seek"\n' })
    expect(r.ok).toBe(false)
    expect(r.hits).toEqual([{ path: 'src/a.ts', line: 2, text: 'const x = "Deep-Seek"', kind: 'name' }])
  })

  it('reports the Chinese name', () => {
    expect(audit({ 'a.md': '深度求索' }).hits[0]?.kind).toBe('name')
  })

  it('binary hit reported', () => {
    const r = audit({ 'f.bin': Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('xxDEEPSEEKxx')]) })
    expect(r.hits).toEqual([{ path: 'f.bin', line: 0, text: 'f.bin', kind: 'binary' }])
  })

  it('clean binary and symlinks are not hits', () => {
    const r = audit({ 'f.bin': Buffer.from([0, 1, 2]), 'real.txt': 'fine', 'link.txt': { link: 'real.txt' }, 'dead': { link: 'nowhere' } })
    expect(r).toEqual({ hits: [], staleAllow: [], ok: true })
  })

  it('reports path and symlink-target names with line 0', () => {
    const r = audit({ 'deepseek-x/a.txt': 'ok', 'l.txt': { link: 'deepseek-x/a.txt' } })
    expect(r.hits).toEqual([
      { path: 'deepseek-x/a.txt', line: 0, text: 'deepseek-x/a.txt', kind: 'name' },
      { path: 'l.txt', line: 0, text: 'l.txt -> deepseek-x/a.txt', kind: 'name' },
    ])
  })

  it('path hits are allowable by path glob', () => {
    const allow = [{ path: 'keep/**', pattern: /deepseek/, reason: 'r' }]
    expect(audit({ 'keep/deepseek.txt': 'ok' }, allow).ok).toBe(true)
  })

  it('allowlisted hit passes', () => {
    const allow = [{ path: 'LICENSE', pattern: /Copyright/, reason: 'r' }]
    const r = audit({ LICENSE: 'Copyright (c) 2026 DeepSeek\n' }, allow)
    expect(r).toEqual({ hits: [], staleAllow: [], ok: true })
  })

  it('allow path glob must match', () => {
    const allow = [{ path: 'LICENSE', pattern: /Copyright/, reason: 'r' }]
    const r = audit({ LICENSE: 'Copyright (c) 2026 DeepSeek\n', 'docs/LICENSE': 'Copyright DeepSeek' }, allow)
    expect(r.hits.map((h) => h.path)).toEqual(['docs/LICENSE'])
  })

  it('stale entry fails', () => {
    const allow = [{ path: 'LICENSE', pattern: /Copyright/, reason: 'r' }]
    const r = audit({ 'a.txt': 'clean' }, allow)
    expect(r.hits).toEqual([])
    expect(r.staleAllow).toEqual(allow)
    expect(r.ok).toBe(false)
  })

  it('renamed vendor url api.coder-harness.com is a url hit', () => {
    const r = audit({ 'a.ts': 'fetch("https://api.coder-harness.com/v1")\n' })
    expect(r.hits.map((h) => h.kind)).toEqual(['url'])
  })

  it('leftover dsh command is a command hit', () => {
    const r = audit({ 'README.md': 'intro\n$ dsh web\nuse DSH_HOME and dsh-core\n' })
    expect(r.hits).toEqual([{ path: 'README.md', line: 2, text: '$ dsh web', kind: 'command' }])
  })

  it('env-prefixed dsh invocation is a command hit', () => {
    const r = audit({ 'notes.md': 'a one-shot `KEY=… dsh` overrides it\n' })
    expect(r.hits).toEqual([{ path: 'notes.md', line: 1, text: 'a one-shot `KEY=… dsh` overrides it', kind: 'command' }])
  })

  it('handles CRLF lines', () => {
    expect(audit({ 'a.txt': 'x\r\nDeepSeek\r\n' }).hits[0]).toMatchObject({ line: 2, text: 'DeepSeek' })
  })

  it('shipped allowlist is satisfied by its own rows', () => {
    const r = audit({
      LICENSE: 'Copyright (c) 2026 DeepSeek\n',
      'packages/x/package.json': '{"@deepseek-ai/libreoffice-kit":"1"}\n',
      'pnpm-lock.yaml': "'@deepseek-ai/libreoffice-kit-linux-x64@1': {}\n",
      'THIRD_PARTY_NOTICES.md': '[kit](https://github.com/deepseek-ai/dsh-libreoffice-kit)\n',
      ...PI_AI_ALLOWED_ROWS,
    }, allowlist)
    expect(r).toEqual({ hits: [], staleAllow: [], ok: true })
  })
})

describe('audit report', () => {
  it('Markdown report lists hits as path:line', () => {
    const audit_ = audit({ 'src/a.ts': 'x\nDeepSeek\n' })
    const md = renderMarkdown({ rules: [], audit: audit_ })
    expect(md).toContain('- src/a.ts:2 (name)')
  })

  it('serializes stale patterns as source strings in JSON', async () => {
    const { writeReport } = await import('../src/report.ts')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const a = audit({ 'a.txt': 'x' }, [{ path: 'q', pattern: /abc/i, reason: 'r' }])
    const out = join(makeTree({}), 'r.json')
    writeReport({ rules: [], audit: a }, out)
    expect(JSON.parse(readFileSync(out, 'utf8')).audit.staleAllow[0].pattern).toBe('abc')
  })

  it('caps the Markdown listing at 200 hits', () => {
    const spec: TreeSpec = { 'a.txt': Array.from({ length: 205 }, () => 'DeepSeek').join('\n') }
    const a = audit(spec)
    const md = renderMarkdown({ rules: [], audit: a })
    expect(a.hits).toHaveLength(205)
    expect(md.match(/^- a\.txt:/gm)).toHaveLength(200)
    expect(md).toContain('- … 5 more')
  })
})
