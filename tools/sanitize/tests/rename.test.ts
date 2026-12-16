import { existsSync, readFileSync, readlinkSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext, SanitizeError } from '../src/context.ts'
import { renameCommands, renamePathSegment, renamePaths, renameText, replaceText } from '../src/rename.ts'
import { makeTree } from './helpers.ts'

const LIBRE = [/@deepseek-ai\/libreoffice-kit[\w-]*/]

describe('renameText', () => {
  const cases: [string, string][] = [
    ['@deepseek-ai/dsh-agent-loop', '@coder-harness/dsh-agent-loop'],
    ['DeepSeek Harness', 'Coder-Harness'],
    ['Deep Seek Harness', 'Coder-Harness'],
    ['DeepSeekHarness', 'CoderHarness'],
    ['deepseek-harness', 'coder-harness'],
    ['deepseek_harness_runtime', 'coder_harness_runtime'],
    ['DEEPSEEK_HARNESS', 'CODER_HARNESS'],
    ['deepseekAccount', 'coderHarnessAccount'],
    ['DeepSeekFileStore', 'CoderHarnessFileStore'],
    ['LlmDeepSeek', 'LlmCoderHarness'],
    ['svc_deepseek', 'svc_coder_harness'],
    ['DEFAULT_DEEPSEEK_X', 'DEFAULT_CODER_HARNESS_X'],
    ['DeepseekClient', 'CoderHarnessClient'],
    ['Deepseek', 'Coder-Harness'],
    ['Use DeepSeek to', 'Use Coder-Harness to'],
    ['DeepSeek-V4', 'Coder-Harness-V4'],
    ['new DeepSeek()', 'new CoderHarness()'],
    ['import deepseek-x', 'import coder-harness-x'],
    ['Get a key from DeepSeek.', 'Get a key from Coder-Harness.'],
    ['Billed as DeepSeek says', 'Billed as Coder-Harness says'],
    ['the type\nDeepSeek is', 'the type\nCoder-Harness is'],
    ['Use this type DeepSeek.', 'Use this type Coder-Harness.'],
    ['class DeepSeek {', 'class CoderHarness {'],
    ['new DeepSeek(', 'new CoderHarness('],
    ['import { DeepSeek } from "x"', 'import { CoderHarness } from "x"'],
    ['type DeepSeek = string', 'type CoderHarness = string'],
    ['const deepseek = new MockAdapter()', 'const coderHarness = new MockAdapter()'],
    ['expect(deepseek.requests[0])', 'expect(coderHarness.requests[0])'],
    ["providers: { deepseek: { apiKeyEnv: 'K' } }", "providers: { coderHarness: { apiKeyEnv: 'K' } }"],
    ['      deepseek: {', '      coderHarness: {'],
    ['a?.deepseek?.b', 'a?.coderHarness?.b'],
    ["      ['deepseek', deepseek],", "      ['coder-harness', coderHarness],"],
    ['f(a, deepseek)', 'f(a, coderHarness)'],
    ['const RE = /^@deepseek-ai\\/dsh-x$/', 'const RE = /^@coder-harness\\/dsh-x$/'],
    ["join('node_modules', '@deepseek-ai', 'dsh')", "join('node_modules', '@coder-harness', 'dsh')"],
    ['the `@deepseek-ai` scope', 'the `@coder-harness` scope'],
    ['[x](#deepseek-aidsh-tool-fs)', '[x](#coder-harnessdsh-tool-fs)'],
    ['schema-catalog/deepseek-ai-dsh-tool-fs.json', 'schema-catalog/coder-harness-dsh-tool-fs.json'],
    ['/deepseek-ai-node-addon-system:', '/coder-harness-node-addon-system:'],
    ['#source-readers-deepseek-ai-dsh-typert', '#source-readers-coder-harness-dsh-typert'],
    ['%APPDATA%\\@deepseek-ai\\dsh-desktop', '%APPDATA%\\@coder-harness\\dsh-desktop'],
    ['Caches/@deepseek-aidsh-desktop', 'Caches/@coder-harnessdsh-desktop'],
    ['Cordis into @deepseek-ai scope.', 'Cordis into @coder-harness scope.'],
    ['the deepseek-ai organization', 'the coder-harness organization'],
    ['Use deepseek. Then', 'Use coder-harness. Then'],
    ["const id = 'deepseek'", "const id = 'coder-harness'"],
    ['see deepseek.md and deepseek.ts', 'see coder-harness.md and coder-harness.ts'],
    ['deepseek-ai/DeepSeek-R1-0528', 'deepseek-ai/DeepSeek-R1-0528'],
    ['https://huggingface.co/deepseek-ai/DeepSeek-R1 and DeepSeek', 'https://huggingface.co/deepseek-ai/DeepSeek-R1 and Coder-Harness'],
    ['深度求索', 'Coder-Harness'],
    ['github.com/deepseek-ai/deepseek-harness', 'github.com/iFlip721/dk-coder-harness'],
    ['deepseek-ai/deepseek-harness', 'iFlip721/dk-coder-harness'],
    ['@deepseek-ai/libreoffice-kit-linux-x64-glibc', '@deepseek-ai/libreoffice-kit-linux-x64-glibc'],
  ]
  for (const [input, expected] of cases) {
    it(`${input} -> ${expected}`, () => {
      expect(renameText(input, LIBRE).text).toBe(expected)
    })
  }

  it('counts per rename-map row label', () => {
    const { counts } = renameText('@deepseek-ai/x DeepSeek Harness deepseek-harness DeepSeek deepseekFoo', [])
    expect(counts).toEqual({ '@deepseek-ai/': 1, 'DeepSeek Harness': 1, 'deepseek-harness': 1, DeepSeek: 1, deepseek: 1 })
  })

  it('leaves protected spans untouched next to renamed ones', () => {
    const t = '@deepseek-ai/libreoffice-kit and @deepseek-ai/dsh-x'
    expect(renameText(t, LIBRE).text).toBe('@deepseek-ai/libreoffice-kit and @coder-harness/dsh-x')
  })
})

describe('renamePathSegment', () => {
  it('maps kebab, snake and Pascal segments', () => {
    expect(renamePathSegment('deepseek-foo')).toBe('coder-harness-foo')
    expect(renamePathSegment('deepseek_foo.ts')).toBe('coder_harness_foo.ts')
    expect(renamePathSegment('DeepSeekFoo.ts')).toBe('CoderHarnessFoo.ts')
    expect(renamePathSegment('deepseek.ts')).toBe('coder-harness.ts')
    expect(renamePathSegment('@deepseek-ai')).toBe('@coder-harness')
    expect(renamePathSegment('plain.ts')).toBe('plain.ts')
  })
})

describe('renameCommands', () => {
  const changes: [string, string][] = [
    ['`dsh web`', '`cdh web`'],
    ['pnpm dsh --profile headless', 'pnpm cdh --profile headless'],
    ['$ dsh', '$ cdh'],
    ['`dsh`', '`cdh`'],
    ['"dsh web --port 1"', '"cdh web --port 1"'],
    ["'dsh --profile tui'", "'cdh --profile tui'"],
    ["'dsh: warning: x'", "'cdh: warning: x'"],
    ['`dsh: ${message}`', '`cdh: ${message}`'],
    ["'reasoning\\ndsh: SERVER: x\\n'", "'reasoning\\ncdh: SERVER: x\\n'"],
    ['`\\ndsh: installation rejected: ${w}`', '`\\ncdh: installation rejected: ${w}`'],
    ['  dsh --profile web', '  cdh --profile web'],
    ['dsh', 'cdh'],
    ['boot the web profile (same as: dsh --profile web)', 'boot the web profile (same as: cdh --profile web)'],
    ['Usage: dsh plugin [options]', 'Usage: cdh plugin [options]'],
    ['DSH_HOME=x dsh web', 'DSH_HOME=x cdh web'],
    ['pnpm build && dsh --profile web', 'pnpm build && cdh --profile web'],
    ['a one-shot `CODER_HARNESS_API_KEY=… dsh` could override', 'a one-shot `CODER_HARNESS_API_KEY=… cdh` could override'],
    ['DSH_HOME=/tmp/home dsh', 'DSH_HOME=/tmp/home cdh'],
    ['(`CODER_HARNESS_API_KEY=… dsh`)', '(`CODER_HARNESS_API_KEY=… cdh`)'],
    ['use a bare `dsh <config>` positional', 'use a bare `cdh <config>` positional'],
  ]
  for (const [i, o] of changes) it(`${i} -> ${o}`, () => expect(renameCommands(i).text).toBe(o))
  // A quoted bare `dsh` or a line-initial object key or operand is an identifier (the package-manifest field), not a command.
  const identifiers = [
    '"dsh"',
    '"dsh": {',
    "readProfileManifest('dsh', dir)",
    "['name', 'dsh'] as const",
    '      dsh: { profile: {} },',
    '      dsh !== null && x',
    '  dsh,',
    'npx @coder-harness/dsh web',
    'the dsh family',
    "typeof dsh === 'object' && dsh !== null",
    '{\\n  dsh: {}',
  ]
  for (const same of ['dsh-agent-loop', 'DSH_HOME', '.dsh/', 'dsh.client', '@coder-harness/dsh-x', 'pnpm dsh-foo', ...identifiers])
    it(`unchanged: ${same}`, () => expect(renameCommands(same)).toEqual({ text: same, count: 0 }))
})

describe('replaceText', () => {
  const upper = (t: string) => ({ text: t.replace(/foo/g, 'bar'), count: (t.match(/foo/g) ?? []).length })

  it('keeps CRLF and missing final newline', () => {
    const root = makeTree({ 'a.txt': 'foo\r\nfoo', 'b.txt': 'foo\nfoo\n', 'c.txt': 'foo\r\n' })
    const res = replaceText(RepoContext.load(root), ['*.txt'], upper)
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('bar\r\nbar')
    expect(readFileSync(join(root, 'b.txt'), 'utf8')).toBe('bar\nbar\n')
    expect(readFileSync(join(root, 'c.txt'), 'utf8')).toBe('bar\r\n')
    expect(res.matched).toBe(5)
  })

  it('skips binaries and symlinks, edits targets once', () => {
    const root = makeTree({ 'AGENTS.md': 'foo\n', 'CLAUDE.md': { link: 'AGENTS.md' }, 'bin.dat': Buffer.from([0, 102, 111, 111]) })
    const res = replaceText(RepoContext.load(root), ['**'], upper)
    expect(res.changed).toEqual(['AGENTS.md'])
    expect(res.matched).toBe(1)
    expect(lstatSync(join(root, 'CLAUDE.md')).isSymbolicLink()).toBe(true)
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).toBe('bar\n')
  })

  it('notes include prose samples, capped at 20', () => {
    const lines = Array.from({ length: 30 }, () => 'Use DeepSeek to').join('\n')
    const root = makeTree({ 'a.md': lines, 'b.ts': 'const deepseekX = 1\n' })
    const res = replaceText(RepoContext.load(root), ['**'], (t) => ({ text: renameText(t, []).text, count: 1 }))
    expect(res.notes).toHaveLength(20)
    expect(res.notes?.[0]).toBe('a.md:1: Use DeepSeek to → Use Coder-Harness to')
  })
})

describe('renamePaths', () => {
  it('renames deepest first and re-points symlinks', () => {
    const root = makeTree({
      'packages/deepseek-x/src/deepseek-y.ts': 'x',
      'docs/AGENTS.md': 'a',
      'docs/link.md': { link: '../packages/deepseek-x/src/deepseek-y.ts' },
      'AGENTS.md': 'r',
      'CLAUDE.md': { link: 'AGENTS.md' },
    })
    const ctx = RepoContext.load(root)
    const res = renamePaths(ctx, [])
    expect(existsSync(join(root, 'packages/coder-harness-x/src/coder-harness-y.ts'))).toBe(true)
    expect(readlinkSync(join(root, 'docs/link.md'))).toBe('../packages/coder-harness-x/src/coder-harness-y.ts')
    expect(readFileSync(join(root, 'docs/link.md'), 'utf8')).toBe('x')
    expect(readlinkSync(join(root, 'CLAUDE.md'))).toBe('AGENTS.md')
    expect(res.matched).toBe(3)
  })

  it('renames a symlink whose own name matches', () => {
    const root = makeTree({ 'AGENTS.md': 'r', 'deepseek.md': { link: 'AGENTS.md' } })
    renamePaths(RepoContext.load(root), [])
    expect(readlinkSync(join(root, 'coder-harness.md'))).toBe('AGENTS.md')
  })

  it('renamePaths refuses collision', () => {
    const root = makeTree({ 'deepseek-x/a.txt': '1', 'coder-harness-x/a.txt': '2' })
    try {
      renamePaths(RepoContext.load(root), [])
      expect.unreachable()
    } catch (e) {
      expect((e as SanitizeError).code).toBe('collision')
    }
    expect(readFileSync(join(root, 'coder-harness-x/a.txt'), 'utf8')).toBe('2')
    expect(existsSync(join(root, 'deepseek-x/a.txt'))).toBe(true)
  })

  it('skips ignored paths', () => {
    const root = makeTree({ 'vendor/deepseek-x/a.txt': '1', 'deepseek-y/a.txt': '2' })
    renamePaths(RepoContext.load(root), ['vendor/**'])
    expect(existsSync(join(root, 'vendor/deepseek-x/a.txt'))).toBe(true)
    expect(existsSync(join(root, 'coder-harness-y/a.txt'))).toBe(true)
  })
})
