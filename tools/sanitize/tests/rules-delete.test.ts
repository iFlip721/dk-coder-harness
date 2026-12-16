import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeRootScripts, removeWorkspaceGlobs } from '../src/helpers/json.ts'
import { deleteDesktopApps, removeDesktopRows } from '../rules/20-remove-desktop.ts'
import { deleteTelemetryDocs, deleteTelemetryPackages, removeTelemetryRows } from '../rules/10-remove-telemetry.ts'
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
    })
    const ctx = RepoContext.load(root)
    await scopeWebOnly.apply(ctx)
    for (const p of ['website', 'python', 'apps/plugin-market-generator']) expect(ctx.exists(p)).toBe(false)
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toContain('"keep"')
    expect(readFileSync(join(root, 'package.json'), 'utf8')).not.toContain('website')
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
