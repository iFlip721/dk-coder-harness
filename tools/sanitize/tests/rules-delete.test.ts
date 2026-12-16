import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeRootScripts, removeWorkspaceGlobs } from '../src/helpers/json.ts'
import { deleteDesktopApps, removeDesktopRows } from '../rules/20-remove-desktop.ts'
import { scopeWebOnly } from '../rules/70-scope-web-only.ts'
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
    expect(deleteDesktopApps.apply(ctx)).toMatchObject({ matched: expect.any(Number) })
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
