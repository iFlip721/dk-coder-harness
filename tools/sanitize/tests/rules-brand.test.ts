import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { BRAND_LOCALES, renameDisplayBrand } from '../rules/86-rename-display-brand.ts'
import { makeTree } from './helpers.ts'

const LOCALE_TEXT: Record<string, string> = {
  en: 'DSH Local Build',
  de: 'Lokaler DSH-Build',
  fr: 'Version locale de DSH',
  es: 'Compilación local de DSH',
  ru: 'Локальная сборка DSH',
  pt: 'Versão local do DSH',
  ja: 'DSHローカルビルド',
  zh: 'DSH 本地构建',
}

function upstream(): Record<string, string> {
  const spec: Record<string, string> = {
    'apps/web/index.html':
      '<head>\n    <meta name="apple-mobile-web-app-title" content="DSH" />\n    <title>DSH Local Build</title>\n</head>\n',
    'apps/web/public/manifest.webmanifest': '{\n  "name": "Coder-Harness",\n  "short_name": "DSH",\n  "start_url": "./"\n}\n',
    'apps/web/tests/pwa-manifest.e2e.ts':
      "expect(index).toContain('<meta name=\"apple-mobile-web-app-title\" content=\"DSH\" />')\n  expect(manifest).toEqual({\n    short_name: 'DSH',\n  })\n",
    'apps/web/vite.config.ts':
      "const DEFAULT_CLIENT_TITLE = 'DSH Local Build'\nconst x = process.env.DSH_CLIENT_TITLE\nhtml.replace('<title>DSH Local Build</title>', t)\n",
    'apps/web/tests/built-boot.expected.client.e2e.ts':
      "expect(screen.queryByText('DSH Local Build')).toBeNull()\nscreen.getByText('DSH Local Build')\nclientBuildValue('DSH_CLIENT_VERSION')\n",
    'packages/client/ui-sidebar/tests/__snapshots__/sidebar-snapshot.client.spec.tsx.snap':
      '  DSH Local Build\n  DSH Local Build\n  DSH 本地构建\n',
  }
  spec['packages/client/ui-sidebar/tests/sidebar-root.client.spec.tsx'] = Array.from(
    { length: 5 },
    () => "    expect(screen.getByText('DSH Local Build')).toBeTruthy()\n",
  ).join('') + "    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3')\n"
  spec['packages/experimental/liveshare/src/client/locales.ts'] = Array.from({ length: 8 }, () => [
    "  'viewer.picker.version': 'DSH',\n",
    "  'dialog.hostUnavailable': 'Cannot reach the DSH Liveshare share service.',\n",
    "  'dialog.ownerStateHeld': 'Another DSH process holds the share state.',\n",
    "  'other.key': 'DSH stays outside the listed keys',\n",
  ].join('')).join('')
  spec['packages/experimental/liveshare/tests/share-relay-in-force.client.spec.tsx'] =
    "const UNREACHABLE = 'Cannot reach the DSH Liveshare share service.'\n"
  spec['packages/experimental/liveshare/tests/viewer-brand.client.spec.tsx'] = [
    "  it('links home and states the owner and the owner DSH version', async () => {",
    "    publish({ owner: 'a', dshVersion: '0.1.5-rc.2' })",
    "    expect(link.textContent).toContain('DSH 0.1.5-rc.2')",
    "    expect(link.getAttribute('title')).toBe('by a · DSH 0.1.5-rc.2 · relay r')",
    "    expect(link.textContent).not.toContain('DSH')",
    "    expect(link.textContent).toContain('DSH 0.1.5-rc.2')",
    "    expect(link.textContent).toContain('DSH 0.1.5-rc.2')",
    "    expect(link.getAttribute('title')).toContain('DSH 0.1.5-rc.2+9f2c4d1')",
    '',
  ].join('\n')
  spec['packages/experimental/skill-badge/tests/skill-badge.spec.ts'] = "        .toMatchObject({ meta: { title: 'DSH' } })\n"
  spec['packages/client/ui-plugin-market/tests/discover.client.spec.tsx'] =
    "expect(screen.getAllByText('This version is not compatible with the running DSH 0.2.0; it requires DSH 0.1.0.'))\n"
  spec['packages/computer-use/app-cast/tests/float-layer.client.spec.tsx'] = "toContain('Allow Screen Recording for DSH Computer Use')\n"
  spec['packages/experimental/client-ui-voice-input/tests/preparation.client.spec.tsx'] = "toContain('运行 DSH 的机器的 DNS 和代理设置')\n"
  spec['packages/client/ui-plugin-manager/tests/components.client.spec.tsx'] = 'getByText(`2.0.0 needs x; this DSH is ${runtime}`)\n'
  spec['packages/mcp/mcp-account/tests/account.spec.ts'] = "hint: text({ zh: '授权需要在运行 DSH 的这台电脑上的浏览器中完成。' }),\n"
  for (const lang of Object.keys(LOCALE_TEXT)) {
    spec[`packages/experimental/skill-badge/locale/${lang}.json`] =
      '{\n  "meta": {\n    "title": "DSH",\n    "description": "powered-by-DSH badge"\n  }\n}\n'
  }
  for (const [lang, text] of Object.entries(LOCALE_TEXT)) {
    spec[`packages/client/locale/src/locales/${lang}.ts`] = `  'brand.localBuild': '${text}',\n  'other': '@coder-harness/dsh-base',\n`
  }
  return spec
}

describe('rule 86: display brand', () => {
  it('renames the DSH display brand to Coder-Harness and keeps dsh identifiers', async () => {
    const root = makeTree(upstream())
    const result = await renameDisplayBrand.apply(RepoContext.load(root))
    expect(result.changed).toHaveLength(14 + 13 + 5)
    // The last two terms are the locale-value pass: liveshare's other key and the badge descriptions, eight locales each.
    expect(result.matched).toBe(2 + 1 + 2 + 2 + 2 + 3 + 8 + 5 + 24 + 1 + 6 + 1 + 5 + 8 + 8 + 8)
    const read = (p: string) => readFileSync(join(root, p), 'utf8')
    expect(read('packages/mcp/mcp-account/tests/account.spec.ts')).toBe("hint: text({ zh: '授权需要在运行 Coder-Harness 的这台电脑上的浏览器中完成。' }),\n")
    expect(read('packages/client/ui-plugin-market/tests/discover.client.spec.tsx')).toContain('running Coder-Harness 0.2.0; it requires Coder-Harness 0.1.0.')
    expect(read('packages/client/ui-plugin-manager/tests/components.client.spec.tsx')).toBe('getByText(`2.0.0 needs x; this Coder-Harness is ${runtime}`)\n')
    expect(read('apps/web/index.html')).toBe(
      '<head>\n    <meta name="apple-mobile-web-app-title" content="Coder-Harness" />\n    <title>Coder-Harness Local Build</title>\n</head>\n',
    )
    expect(read('apps/web/vite.config.ts')).toBe(
      "const DEFAULT_CLIENT_TITLE = 'Coder-Harness Local Build'\nconst x = process.env.DSH_CLIENT_TITLE\nhtml.replace('<title>Coder-Harness Local Build</title>', t)\n",
    )
    expect(read('apps/web/tests/built-boot.expected.client.e2e.ts')).toContain("clientBuildValue('DSH_CLIENT_VERSION')")
    expect(read('apps/web/tests/built-boot.expected.client.e2e.ts')).not.toContain('DSH Local Build')
    expect(read('packages/client/ui-sidebar/tests/__snapshots__/sidebar-snapshot.client.spec.tsx.snap')).toBe(
      '  Coder-Harness Local Build\n  Coder-Harness Local Build\n  Coder-Harness 本地构建\n',
    )
    expect(read('packages/client/locale/src/locales/de.ts')).toBe(
      "  'brand.localBuild': 'Lokaler Coder-Harness-Build',\n  'other': '@coder-harness/dsh-base',\n",
    )
    expect(read('packages/client/locale/src/locales/ja.ts')).toContain("'Coder-Harnessローカルビルド'")
    expect(read('apps/web/public/manifest.webmanifest')).toBe(
      '{\n  "name": "Coder-Harness",\n  "short_name": "Coder-Harness",\n  "start_url": "./"\n}\n',
    )
    expect(read('apps/web/tests/pwa-manifest.e2e.ts')).toBe(
      "expect(index).toContain('<meta name=\"apple-mobile-web-app-title\" content=\"Coder-Harness\" />')\n  expect(manifest).toEqual({\n    short_name: 'Coder-Harness',\n  })\n",
    )
    expect(read('packages/client/ui-sidebar/tests/sidebar-root.client.spec.tsx')).toBe(
      Array.from({ length: 5 }, () => "    expect(screen.getByText('Coder-Harness Local Build')).toBeTruthy()\n").join('')
        + "    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3')\n",
    )
    const liveshare = read('packages/experimental/liveshare/src/client/locales.ts')
    expect(liveshare.split("'viewer.picker.version': 'Coder-Harness',").length - 1).toBe(8)
    expect(liveshare).toContain("'dialog.hostUnavailable': 'Cannot reach the Coder-Harness Liveshare share service.',")
    expect(liveshare).toContain("'dialog.ownerStateHeld': 'Another Coder-Harness process holds the share state.',")
    expect(liveshare.split("'other.key': 'Coder-Harness stays outside the listed keys',").length - 1).toBe(8)
    expect(read('packages/experimental/liveshare/tests/share-relay-in-force.client.spec.tsx')).toBe(
      "const UNREACHABLE = 'Cannot reach the Coder-Harness Liveshare share service.'\n",
    )
    const brand = read('packages/experimental/liveshare/tests/viewer-brand.client.spec.tsx')
    expect(brand).toContain("not.toContain('Coder-Harness')")
    expect(brand).toContain("'by a · Coder-Harness 0.1.5-rc.2 · relay r'")
    expect(brand).toContain("toContain('Coder-Harness 0.1.5-rc.2+9f2c4d1')")
    expect(brand).toContain("dshVersion: '0.1.5-rc.2'")
    expect(read('packages/experimental/skill-badge/locale/fr.json')).toBe(
      '{\n  "meta": {\n    "title": "Coder-Harness",\n    "description": "powered-by-Coder-Harness badge"\n  }\n}\n',
    )
    expect(read('packages/experimental/skill-badge/tests/skill-badge.spec.ts')).toContain("title: 'Coder-Harness'")
    expect(Object.keys(BRAND_LOCALES).sort()).toEqual(Object.keys(LOCALE_TEXT).sort())
  })

  it('renames the DSH display brand in locale string values only, never in keys, comments, imports or identifiers', async () => {
    const spec = upstream()
    spec['packages/a/src/client/locales.ts'] = [
      "import type { DSHKey } from './DSH types.ts'",
      '// DSH keeps this comment',
      'export const en = {',
      "  'DSH title': 'DSH runs “{command}”, see `DSH ${x} docs`',",
      "  env: 'Set DSH_HOME, DSH.client or the DSH-Build flag',",
      "  host: 'Finish in a browser on the computer running DSH.',",
      '}',
      '',
    ].join('\n')
    spec['packages/b/locale/ja.json'] = '{\n  "DSH": "DSH を実行しているマシン",\n  "n": 1\n}\n'
    spec['packages/c/README.i18n.yaml'] = '# DSH comment\ntitle: DSH guide\nDSH_KEY: value\n'
    const root = makeTree(spec)
    await renameDisplayBrand.apply(RepoContext.load(root))
    const read = (p: string) => readFileSync(join(root, p), 'utf8')
    expect(read('packages/a/src/client/locales.ts')).toBe([
      "import type { DSHKey } from './DSH types.ts'",
      '// DSH keeps this comment',
      'export const en = {',
      "  'DSH title': 'Coder-Harness runs “{command}”, see `Coder-Harness ${x} docs`',",
      "  env: 'Set DSH_HOME, DSH.client or the DSH-Build flag',",
      "  host: 'Finish in a browser on the computer running Coder-Harness.',",
      '}',
      '',
    ].join('\n'))
    expect(read('packages/b/locale/ja.json')).toBe('{\n  "DSH": "Coder-Harness を実行しているマシン",\n  "n": 1\n}\n')
    expect(read('packages/c/README.i18n.yaml')).toBe('# DSH comment\ntitle: Coder-Harness guide\nDSH_KEY: value\n')
  })

  it('fails loud when the manifest short_name drifts', async () => {
    const spec = upstream()
    spec['apps/web/public/manifest.webmanifest'] = '{\n  "short_name": "CH"\n}\n'
    const root = makeTree(spec)
    await expect(async () => renameDisplayBrand.apply(RepoContext.load(root))).rejects.toMatchObject({ code: 'no-match' })
  })

  it('fails loud when a counted display string appears a different number of times', async () => {
    const spec = upstream()
    spec['packages/client/ui-sidebar/tests/sidebar-root.client.spec.tsx'] = "expect(screen.getByText('DSH Local Build'))\n"
    const root = makeTree(spec)
    await expect(async () => renameDisplayBrand.apply(RepoContext.load(root))).rejects.toMatchObject({ code: 'no-match' })
  })

  it('fails loud when an upstream display string drifts', async () => {
    const spec = upstream()
    spec['packages/client/locale/src/locales/fr.ts'] = "  'brand.localBuild': 'Build local DSH',\n"
    const root = makeTree(spec)
    await expect(async () => renameDisplayBrand.apply(RepoContext.load(root))).rejects.toMatchObject({ code: 'no-match' })
  })
})
