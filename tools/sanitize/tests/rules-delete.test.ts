import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeRootScripts, removeWorkspaceGlobs } from '../src/helpers/json.ts'
import { deleteDesktopApps, removeDesktopRows } from '../rules/20-remove-desktop.ts'
import { deleteTelemetryDocs, deleteTelemetryPackages, removeTelemetryOptOut, removeTelemetryRows } from '../rules/10-remove-telemetry.ts'
import { scopeWebOnly } from '../rules/70-scope-web-only.ts'
import { removeDeadSnapshots } from '../rules/60-remove-dead-tests-docs.ts'
import { pruneStaleBaselines } from '../rules/76-deepseek-leftovers.ts'
import { existsSync, lstatSync } from 'node:fs'
import { makeTree } from './helpers.ts'

const pkg = (name: string) => `{"name":"${name}"}\n`

describe('root manifest helpers', () => {
  it('removes scripts by predicate and keeps the rest', () => {
    const root = makeTree({ 'package.json': '{\n  "scripts": {\n    "a": "x",\n    "docs:build": "y"\n  }\n}\n' })
    const ctx = RepoContext.load(root)
    expect(removeRootScripts(ctx, (k) => k.startsWith('docs:')).matched).toBe(1)
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe('{\n  "scripts": {\n    "a": "x"\n  }\n}\n')
  })

  it('removes workspace globs from package.json and pnpm-workspace.yaml with their comments', () => {
    const root = makeTree({
      'package.json': '{\n  "workspaces": [\n    "apps/*",\n    "website"\n  ]\n}\n',
      'pnpm-workspace.yaml': 'packages:\n  - apps/*\n  # docs site\n  - website\n  - python/sdk-runtime\n\noverrides: {}\n',
    })
    const ctx = RepoContext.load(root)
    expect(removeWorkspaceGlobs(ctx, ['website', 'python/sdk-runtime']).matched).toBe(3)
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe('{\n  "workspaces": [\n    "apps/*"\n  ]\n}\n')
    expect(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toBe('packages:\n  - apps/*\n\noverrides: {}\n')
  })
})

describe('desktop and scope rules', () => {
  it('deletes desktop apps, scripts, make targets and gated rows', async () => {
    const root = makeTree({
      'apps/desktop/package.json': pkg('@x/desktop'),
      'apps/desktop-host/package.json': pkg('@x/desktop-host'),
      'apps/desktop-publisher/package.json': pkg('@x/desktop-publisher'),
      'package.json':
        '{\n  "scripts": {\n    "dev:desktop": "pnpm --filter @x/desktop run dev",\n    "keep": "a",\n    "build:lib:host": "tsc && pnpm --filter @deepseek-ai/dsh-desktop run bundle"\n  }\n}\n',
      Makefile:
        '.PHONY: help web desktop dev-desktop\n\nhelp:\n\t@echo "make web    x"\n\t@echo "make desktop  y"\n\nweb:\n\tpnpm web\n\ndesktop:\n\tpnpm desktop\n\ndev-desktop:\n\tpnpm dd\n',
      'packages/bundle/web-app/cordis.patch.yml':
        `- insert:\n    - id: gated\n      name: g\n      disabled: !!js "ctx.get('profileContext')?.name !== 'desktop'"\n    - id: kept\n      name: k\n`,
    })
    const ctx = RepoContext.load(root)
    expect((await deleteDesktopApps.apply(ctx)).matched).toBe(7)
    expect((await removeDesktopRows.apply(ctx)).matched).toBe(1)
    expect(ctx.exists('apps/desktop')).toBe(false)
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe('{\n  "scripts": {\n    "keep": "a",\n    "build:lib:host": "tsc"\n  }\n}\n')
    expect(readFileSync(join(root, 'Makefile'), 'utf8')).toBe(
      '.PHONY: help web\n\nhelp:\n\t@echo "make web    x"\n\nweb:\n\tpnpm web\n\n',
    )
    expect(readFileSync(join(root, 'packages/bundle/web-app/cordis.patch.yml'), 'utf8')).not.toContain('gated')
  })

  it('removes python, website and the plugin market generator', async () => {
    const root = makeTree({
      'website/package.json': pkg('@x/website'),
      'python/sdk-runtime/package.json': pkg('@x/py'),
      'python/sdk/a.py': 'x',
      'apps/plugin-market-generator/package.json': pkg('@x/pmg'),
      'package.json': '{"workspaces":["website"],"scripts":{"docs:build":"x","keep":"y"}}\n',
      'pnpm-workspace.yaml': 'packages:\n  - website\n  - python/sdk-runtime\n',
      '.gitlab-ci.yml': 'stages: [build]\n',
      'scripts/fixtures/python-sdk-office.mjs': 'x\n',
      'scripts/fixtures/other.mjs': 'x\n',
    })
    const ctx = RepoContext.load(root)
    await scopeWebOnly.apply(ctx)
    for (const p of ['website', 'python', 'apps/plugin-market-generator', '.gitlab-ci.yml', 'scripts/fixtures/python-sdk-office.mjs']) {
      expect(ctx.exists(p)).toBe(false)
    }
    expect(ctx.exists('scripts/fixtures/other.mjs')).toBe(true)
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toContain('"keep"')
    expect(readFileSync(join(root, 'package.json'), 'utf8')).not.toContain('website')
  })
})

describe('telemetry/opt-out-residue', () => {
  const CONTEXT = 'packages/boot/app-boot/src/profile-context.ts'
  const context = [
    "import { composeEntries, loadProfileDirectory, PROFILE_PATCH_FILENAME, type Profile } from './profile.ts'",
    'export interface ProfileContext {',
    '  readonly overlayPaths: readonly string[]',
    '  /** Launch-time DSH_TELEMETRY_DISABLED value; any non-empty value opts out. */',
    '  readonly telemetryDisabledEnv: string | undefined',
    '}',
    '',
    "const TELEMETRY_ROW_ID = 'session-telemetry-otel'",
    '',
    '/**',
    ' * Resolve the telemetry opt-out switch into its boot patch.',
    ' */',
    'export function resolveTelemetryPatch(disabledEnv: string | undefined, hasRow: boolean): PatchOptions | undefined {',
    "  if ((disabledEnv ?? '') === '' || !hasRow) return undefined",
    '  return { id: TELEMETRY_ROW_ID, disabled: true }',
    '}',
    '',
    'export function readProfilePatches(): PatchOptions[] {',
    '  const patches = structuredClone([])',
    '  const telemetryPatch = resolveTelemetryPatch(context.telemetryDisabledEnv,',
    '    composeEntries([patches]).some(row => row.id === TELEMETRY_ROW_ID))',
    '  if (telemetryPatch !== undefined) patches.push(telemetryPatch)',
    '  return patches',
    '}',
    '',
  ].join('\n')
  const catalog = [
    '  {',
    "    key: 'productAnalytics',",
    "    summary: 'a',",
    '    methods: [],',
    '  },',
    '  {',
    "    key: 'productTelemetry',",
    "    summary: 'b',",
    '    methods: [],',
    '  },',
    '  {',
    "    key: 'profileContext',",
    '    methods: [',
    '      {',
    "        signature: 'readonly overlayPaths: readonly string[]',",
    '        parameters: [],',
    '      },',
    '      {',
    "        signature: 'readonly telemetryDisabledEnv: string | undefined',",
    "        description: 'Launch-time DSH_TELEMETRY_DISABLED value; any non-empty value opts out.',",
    '        parameters: [],',
    '      },',
    '    ],',
    '  },',
    '',
  ].join('\n')
  const tree = () =>
    makeTree({
      [CONTEXT]: context,
      'packages/boot/app-boot/src/index.ts': "export { readBundlePatches, readProfilePatches, resolveTelemetryPatch, type ProfileContext } from './profile-context.ts'\n",
      'packages/boot/app-boot/tests/profile.spec.ts': [
        "it('composes current profile, home, and overlay files with telemetry precedence', () => {",
        '  const context = {',
        "    overlayPaths: [overlayPath], telemetryDisabledEnv: 'false',",
        '  }',
        "  expect(composeEntries([readProfilePatches('test', context)])[0]?.disabled).toBe(true)",
        '  const enabled = { ...context, telemetryDisabledEnv: undefined }',
        "  expect(composeEntries([readProfilePatches('test', enabled)])[0]?.disabled).toBe(false)",
        '})',
        '',
      ].join('\n'),
      'apps/cli/tests/telemetry-switch.spec.ts': "import { resolveTelemetryPatch } from '@deepseek-ai/dsh-app-boot'\n",
      'apps/cli/src/profile-boot.ts': '      overlayPaths: composed.overlayPaths, telemetryDisabledEnv: process.env.DSH_TELEMETRY_DISABLED,\n    }\n',
      'pkg/a/tests/x.spec.ts': "  const a = { home, overlayPaths: [], telemetryDisabledEnv: undefined }\n  const b = {\n    cwd,\n    telemetryDisabledEnv: undefined,\n  }\n",
      'packages/experimental/webworker-runtime/src/worker-host.ts': [
        '      const processShim = installProcessGlobal({ cwd: root })',
        '      const { patches } = prepareProfile(appBoot, mounted, manifest, root, processShim.env)',
        " * @param env - The process shim's environment, after the launch layers applied.",
        'function prepareProfile(',
        '  root: string,',
        '  env: Readonly<Record<string, string>>,',
        '): { patches: unknown[]; profile: ProfileContext; environment: unknown } {',
        '    overlayPaths: [], telemetryDisabledEnv: env.DSH_TELEMETRY_DISABLED,',
        '',
      ].join('\n'),
      'packages/extensions/cordis-host-runner/src/api-catalog.ts': catalog,
      'packages/client/README.md': '| a | b |\n| [`product-analytics/`](product-analytics/README.md) | x | `ctx.productAnalytics` |\n| keep | k |\n',
      'packages/client/README.zh.md': '| [`product-analytics/`](product-analytics/README.zh.md) | x |\n| keep | k |\n',
      'packages/host/README.md': '| [`product-telemetry-otel/`](product-telemetry-otel/README.md) | x |\n| keep | k |\n',
      'packages/host/README.zh.md': '| [`product-telemetry-otel/`](product-telemetry-otel/README.zh.md) | x |\n| keep | k |\n',
    })

  it('removes the opt-out switch, its field, catalog entries and group rows', async () => {
    const root = tree()
    const ctx = RepoContext.load(root)
    await removeTelemetryOptOut.apply(ctx)
    const read = (f: string) => readFileSync(join(root, f), 'utf8')
    expect(read(CONTEXT)).toBe([
      "import { loadProfileDirectory, PROFILE_PATCH_FILENAME, type Profile } from './profile.ts'",
      'export interface ProfileContext {',
      '  readonly overlayPaths: readonly string[]',
      '}',
      '',
      'export function readProfilePatches(): PatchOptions[] {',
      '  const patches = structuredClone([])',
      '  return patches',
      '}',
      '',
    ].join('\n'))
    expect(read('packages/boot/app-boot/src/index.ts')).not.toContain('resolveTelemetryPatch')
    expect(read('packages/boot/app-boot/tests/profile.spec.ts')).not.toMatch(/telemetry/i)
    expect(ctx.exists('apps/cli/tests/telemetry-switch.spec.ts')).toBe(false)
    expect(read('apps/cli/src/profile-boot.ts')).toBe('      overlayPaths: composed.overlayPaths,\n    }\n')
    expect(read('pkg/a/tests/x.spec.ts')).toBe('  const a = { home, overlayPaths: [] }\n  const b = {\n    cwd,\n  }\n')
    expect(read('packages/experimental/webworker-runtime/src/worker-host.ts')).toBe([
      '      installProcessGlobal({ cwd: root })',
      '      const { patches } = prepareProfile(appBoot, mounted, manifest, root)',
      'function prepareProfile(',
      '  root: string,',
      '): { patches: unknown[]; profile: ProfileContext; environment: unknown } {',
      '    overlayPaths: [],',
      '',
    ].join('\n'))
    const catalogText = read('packages/extensions/cordis-host-runner/src/api-catalog.ts')
    expect(catalogText).not.toMatch(/productAnalytics|productTelemetry|telemetryDisabledEnv/)
    expect(catalogText).toContain("key: 'profileContext'")
    expect(catalogText).toContain("signature: 'readonly overlayPaths: readonly string[]'")
    for (const f of ['packages/client/README.md', 'packages/client/README.zh.md', 'packages/host/README.md', 'packages/host/README.zh.md']) {
      expect(read(f)).not.toMatch(/product-(analytics|telemetry)/)
      expect(read(f)).toContain('| keep | k |')
    }
  })
})

describe('telemetry rules', () => {
  const dirs = [
    'session/session-telemetry-otel',
    'session/session-telemetry',
    'telemetry/otel',
    'telemetry/host-environment',
    'host/product-telemetry-otel',
    'client/product-analytics',
    'boot/remote-config',
    'identity/anonymous-user-id',
    'session/session-log-deepseek',
    'client/ui-settings-session-log',
  ]
  const rows = (...ids: string[]) => `- insert:\n${ids.map((id) => `    - id: ${id}\n      name: n-${id}\n`).join('')}    - id: keep\n      name: k\n`
  const tree = () =>
    makeTree({
      ...Object.fromEntries(dirs.map((d) => [`packages/${d}/package.json`, pkg(`@x/${d.split('/')[1]}`)])),
      'packages/bundle/base/cordis.patch.yml': rows('otel', 'session-telemetry-otel', 'session-log-deepseek', 'plugin-package-inventory-deepseek'),
      'packages/bundle/web-app/cordis.patch.yml': rows('desktop-product-telemetry', 'product-analytics', 'ui-settings-session-log'),
      'packages/bundle/sdk-minimal/cordis.patch.yml': rows('session-log-deepseek'),
      'apps/cli/tests/fixtures/dsh-badge/cordis.yml': '- id: session-telemetry-otel\n  disabled: true\n\n- id: keep\n',
      'docs/subsystems/session-telemetry.md': 'a',
      'docs/subsystems/product-telemetry.zh.md': 'b',
      'docs/subsystems/other.md': 'c',
    })

  it('deletes the ten packages', async () => {
    const ctx = RepoContext.load(tree())
    expect((await deleteTelemetryPackages.apply(ctx)).matched).toBe(10)
    for (const d of dirs) expect(ctx.exists(`packages/${d}`)).toBe(false)
  })

  it('removes the rows from all four files and keeps other rows', async () => {
    const root = tree()
    const ctx = RepoContext.load(root)
    const result = await removeTelemetryRows.apply(ctx)
    expect(result.matched).toBe(9)
    expect(result.changed).toHaveLength(4)
    for (const f of ['packages/bundle/base', 'packages/bundle/web-app', 'packages/bundle/sdk-minimal']) {
      const text = readFileSync(join(root, f, 'cordis.patch.yml'), 'utf8')
      expect(text).toContain('id: keep')
      expect(text).not.toMatch(/telemetry|otel|analytics|session-log/)
    }
    const badge = readFileSync(join(root, 'apps/cli/tests/fixtures/dsh-badge/cordis.yml'), 'utf8')
    expect(badge).toBe('- id: keep\n')
  })

  it('deletes the telemetry documents only', async () => {
    const ctx = RepoContext.load(tree())
    expect((await deleteTelemetryDocs.apply(ctx)).matched).toBe(2)
    expect(ctx.exists('docs/subsystems/other.md')).toBe(true)
  })
})

describe('leftover cleanups', () => {
  it('prunes only baseline keys and manifest entries whose file this run deleted', async () => {
    const root = makeTree({
      'scripts/a.baseline.json': '{\n  "gone/x.ts": 1,\n  "upstream-stale/y.ts": 2,\n  "kept/z.ts": 3,\n  "rule-name": 4\n}\n',
      'scripts/type-equiv.manifest.json': '{\n  "entries": [\n    {\n      "source": "gone/x.ts"\n    },\n    {\n      "source": "upstream-stale/y.ts"\n    }\n  ]\n}\n',
      'gone/x.ts': '',
      'kept/z.ts': '',
    })
    const ctx = RepoContext.load(root)
    ctx.delete('gone')
    const result = await pruneStaleBaselines.apply(ctx)
    expect(result.matched).toBe(2)
    expect(JSON.parse(readFileSync(join(root, 'scripts/a.baseline.json'), 'utf8'))).toEqual({ 'upstream-stale/y.ts': 2, 'kept/z.ts': 3, 'rule-name': 4 })
    expect(JSON.parse(readFileSync(join(root, 'scripts/type-equiv.manifest.json'), 'utf8'))).toEqual({ entries: [{ source: 'upstream-stale/y.ts' }] })
  })

  it('deletes a symlink whose target was in a deleted snapshot case', async () => {
    const root = makeTree({
      'snapshots/acp/dead-case/cordis.yml': 'model: deepseek-v4-flash\n',
      'snapshots/acp/live-case/cordis.yml': 'model: other\n',
      'apps/cli/tests/profiles/acp/cordis.yml': { link: '../../../../../snapshots/acp/dead-case/cordis.yml' },
      'apps/cli/tests/profiles/web/cordis.yml': { link: '../../../../../snapshots/acp/live-case/cordis.yml' },
    })
    const ctx = RepoContext.load(root)
    await removeDeadSnapshots.apply(ctx)
    expect(existsSync(join(root, 'snapshots/acp/dead-case'))).toBe(false)
    expect(() => lstatSync(join(root, 'apps/cli/tests/profiles/acp/cordis.yml'))).toThrow()
    expect(ctx.exists('apps/cli/tests/profiles/acp/cordis.yml')).toBe(false)
    expect(lstatSync(join(root, 'apps/cli/tests/profiles/web/cordis.yml')).isSymbolicLink()).toBe(true)
  })
})
