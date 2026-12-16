import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { deleteWorkspacePackages, removeDependency, removeTsconfigRefs } from '../src/helpers/json.ts'
import { editYaml, removeCordisRows } from '../src/helpers/yaml.ts'
import { makeTree } from './helpers.ts'

const load = (spec: Parameters<typeof makeTree>[0]) => RepoContext.load(makeTree(spec))
const read = (ctx: RepoContext, p: string) => readFileSync(join(ctx.root, p), 'utf8')

const PATCH = `- insert:
    # keep me
    - id: a
      name: '@x/a'

    # telemetry row
    - id: otel
      name: '@x/otel'
      config:
        url: !!js process.env.X ?? 'y'

    - id: b
      name: '@x/b'
      disabled: !!js "!ctx.get('p')"
`

describe('removeCordisRows', () => {
  it('removes patch row and its comment', () => {
    const ctx = load({ 'p.yml': PATCH })
    const r = removeCordisRows(ctx, 'p.yml', { id: ['otel'] })
    const out = read(ctx, 'p.yml')
    expect(r.matched).toBe(1)
    expect(out).toContain('# keep me')
    expect(out).toContain('id: a')
    expect(out).not.toContain('otel')
    expect(out).not.toContain('# telemetry row')
  })

  it('preserves !!js tags on surviving rows', () => {
    const ctx = load({ 'p.yml': PATCH })
    removeCordisRows(ctx, 'p.yml', { id: ['otel'] })
    expect(read(ctx, 'p.yml')).toBe(
      `- insert:\n    # keep me\n    - id: a\n      name: '@x/a'\n\n    - id: b\n      name: '@x/b'\n      disabled: !!js "!ctx.get('p')"\n`,
    )
  })

  it('matches by name and handles plugins: lists and override entries', () => {
    const ctx = load({
      'c.yml': `plugins:\n  # gone\n  - name: '@x/t'\n  - name: '@x/k'\n`,
      'o.yml': `- id: keep\n  config:\n    a: 1\n- id: drop\n  disabled: true\n`,
    })
    expect(removeCordisRows(ctx, 'c.yml', { name: ['@x/t'] }).matched).toBe(1)
    expect(read(ctx, 'c.yml')).toBe(`plugins:\n  - name: '@x/k'\n`)
    expect(removeCordisRows(ctx, 'o.yml', { id: ['drop'] }).matched).toBe(1)
    expect(read(ctx, 'o.yml')).toBe(`- id: keep\n  config:\n    a: 1\n`)
  })

  it('removes an insert entry emptied by the match and reports no match as zero', () => {
    const ctx = load({ 'p.yml': `- insert:\n    - id: only\n- id: other\n` })
    expect(removeCordisRows(ctx, 'p.yml', { id: ['nope'] })).toEqual({ changed: [], matched: 0 })
    expect(removeCordisRows(ctx, 'p.yml', { id: ['only'] }).matched).toBe(1)
    expect(read(ctx, 'p.yml')).toBe(`- id: other\n`)
  })
})

describe('removeCordisRows line endings', () => {
  it('keeps CRLF line endings', () => {
    const ctx = load({ 'p.yml': PATCH.replace(/\n/g, '\r\n') })
    removeCordisRows(ctx, 'p.yml', { id: ['otel'] })
    const out = read(ctx, 'p.yml')
    expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    expect(out).not.toContain('otel')
    expect(out).toContain("name: '@x/b'\r\n")
  })

  it('keeps a missing final newline', () => {
    const ctx = load({ 'p.yml': '- id: a\n- id: b' })
    removeCordisRows(ctx, 'p.yml', { id: ['b'] })
    expect(read(ctx, 'p.yml')).toBe('- id: a')
    const crlf = load({ 'p.yml': '- id: a\r\n- id: b' })
    removeCordisRows(crlf, 'p.yml', { id: ['b'] })
    expect(read(crlf, 'p.yml')).toBe('- id: a')
  })
})

describe('editYaml', () => {
  it('rewrites only when fn matches and keeps !!js scalars', () => {
    const ctx = load({ 'y.yml': `a: 1\nb: !!js process.env.X\n` })
    expect(editYaml(ctx, 'y.yml', () => 0).changed).toEqual([])
    editYaml(ctx, 'y.yml', (doc) => (doc.delete('a') ? 1 : 0))
    expect(read(ctx, 'y.yml')).toBe(`b: !!js process.env.X\n`)
  })
})

describe('removeDependency', () => {
  it('drops from all sections and keeps 2-space formatting', () => {
    const ctx = load({
      'a/package.json': `{\n  "name": "a",\n  "dependencies": {\n    "x": "1",\n    "y": "2"\n  },\n  "devDependencies": {\n    "x": "1"\n  },\n  "peerDependencies": { "x": "1" },\n  "peerDependenciesMeta": {\n    "x": { "optional": true }\n  }\n}\n`,
      'node_modules/q/package.json': `{"dependencies":{"x":"1"}}`,
      'pnpm-workspace.yaml': `overrides:\n  x: 1\n  z: 2\n`,
    })
    const r = removeDependency(ctx, ['x'])
    expect(r.matched).toBe(5)
    expect(read(ctx, 'a/package.json')).toBe(
      `{\n  "name": "a",\n  "dependencies": {\n    "y": "2"\n  }\n}\n`,
    )
    expect(read(ctx, 'node_modules/q/package.json')).toContain('"x"')
    expect(read(ctx, 'pnpm-workspace.yaml')).toBe(`overrides:\n  z: 2\n`)
  })
})

describe('removeDependency pnpm-workspace.yaml', () => {
  const long = 'x'.repeat(120)
  it('leaves unrelated lines byte-identical and drops an emptied overrides key', () => {
    const head = `packages:\n  - 'a/*'\ncatalog: { a: 1,   b: 2 }\n\nnote: "${long} ${long}"\n`
    const ctx = load({ 'pnpm-workspace.yaml': `${head}overrides:\n  # why\n  x: "${long} ${long}"\n  z: { v: 1 }\n` })
    expect(removeDependency(ctx, ['x']).matched).toBe(1)
    expect(read(ctx, 'pnpm-workspace.yaml')).toBe(`${head}overrides:\n  z: { v: 1 }\n`)
    const ctx2 = load({ 'pnpm-workspace.yaml': `${head}overrides:\n  x: 1\n` })
    removeDependency(ctx2, ['x'])
    expect(read(ctx2, 'pnpm-workspace.yaml')).toBe(head)
  })
})

describe('removeTsconfigRefs', () => {
  it('drops reference into deleted dir', () => {
    const ctx = load({ 'p/b/tsconfig.json': `{"references":[{"path":"../a"},{"path":"../b"}]}` })
    const r = removeTsconfigRefs(ctx, ['p/a'])
    expect(r.matched).toBe(1)
    const parsed = JSON.parse(read(ctx, 'p/b/tsconfig.json'))
    expect(parsed.references).toEqual([{ path: '../b' }])
  })

  it('handles JSONC and compilerOptions.paths', () => {
    const ctx = load({
      'tsconfig.base.json': `{\n  // c\n  "compilerOptions": {\n    "paths": {\n      "@p/a": ["packages/a/src/index.ts",],\n      "@p/b": ["packages/b/src/index.ts", "packages/a/x.ts"],\n    }\n  }\n}\n`,
    })
    expect(removeTsconfigRefs(ctx, ['packages/a']).matched).toBe(2)
    const out = read(ctx, 'tsconfig.base.json')
    expect(out).toContain('// c')
    expect(out).not.toContain('@p/a')
    expect(out).not.toContain('packages/a/x.ts')
    expect(out).toContain('packages/b/src/index.ts')
  })
})

describe('deletePaths', () => {
  it('deletes literal paths and globs', () => {
    const ctx = load({ 'd/x.txt': '1', 'd/y.txt': '2', 'k.log': '3', 'keep.md': '4' })
    const r = deletePaths(ctx, ['d', '*.log'])
    expect(r.matched).toBe(2)
    expect(ctx.exists('d')).toBe(false)
    expect(ctx.exists('keep.md')).toBe(true)
  })

  it('deletes directories matched by a glob, once each', () => {
    const ctx = load({ 'packages/a/otel/x.ts': '1', 'packages/a/otel/y/z.ts': '2', 'packages/b/otel/x.ts': '3', 'packages/b/keep.ts': '4' })
    const r = deletePaths(ctx, ['packages/*/otel'])
    expect(r.matched).toBe(2)
    expect(r.changed).toEqual(['packages/a/otel', 'packages/b/otel'])
    expect(ctx.exists('packages/a/otel')).toBe(false)
    expect(ctx.exists('packages/b/keep.ts')).toBe(true)
  })
})

describe('deleteWorkspacePackages', () => {
  const spec = {
    'packages/a/package.json': `{\n  "name": "@s/a"\n}\n`,
    'packages/b/package.json': `{\n  "name": "@s/b",\n  "dependencies": {\n    "@s/a": "workspace:*"\n  }\n}\n`,
    'packages/b/tsconfig.json': `{"references":[{"path":"../a"}]}`,
  }

  it('returns names and detaches dependents', () => {
    const ctx = load(spec)
    const r = deleteWorkspacePackages(ctx, ['packages/a'])
    expect(r.names).toEqual(['@s/a'])
    expect(ctx.exists('packages/a')).toBe(false)
    expect(ctx.deleted.names.has('@s/a')).toBe(true)
    expect(ctx.deleted.dirs.has('packages/a')).toBe(true)
    expect(read(ctx, 'packages/b/package.json')).not.toContain('@s/a')
    expect(JSON.parse(read(ctx, 'packages/b/tsconfig.json')).references).toEqual([])
  })

  it('throws no-match on missing dir', () => {
    const ctx = load(spec)
    expect(() => deleteWorkspacePackages(ctx, ['packages/nope'])).toThrow(/packages\/nope/)
    expect(() => deleteWorkspacePackages(ctx, ['packages/nope'])).toThrowError(expect.objectContaining({ code: 'no-match' }))
  })
})
