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
    'apps/web/vite.config.ts':
      "const DEFAULT_CLIENT_TITLE = 'DSH Local Build'\nconst x = process.env.DSH_CLIENT_TITLE\nhtml.replace('<title>DSH Local Build</title>', t)\n",
    'apps/web/tests/built-boot.expected.client.e2e.ts':
      "expect(screen.queryByText('DSH Local Build')).toBeNull()\nscreen.getByText('DSH Local Build')\nclientBuildValue('DSH_CLIENT_VERSION')\n",
    'packages/client/ui-sidebar/tests/__snapshots__/sidebar-snapshot.client.spec.tsx.snap':
      '  DSH Local Build\n  DSH Local Build\n  DSH 本地构建\n',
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
    expect(result.changed).toHaveLength(12)
    expect(result.matched).toBe(2 + 2 + 2 + 3 + 8)
    const read = (p: string) => readFileSync(join(root, p), 'utf8')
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
    expect(Object.keys(BRAND_LOCALES).sort()).toEqual(Object.keys(LOCALE_TEXT).sort())
  })

  it('fails loud when an upstream display string drifts', async () => {
    const spec = upstream()
    spec['packages/client/locale/src/locales/fr.ts'] = "  'brand.localBuild': 'Build local DSH',\n"
    const root = makeTree(spec)
    await expect(async () => renameDisplayBrand.apply(RepoContext.load(root))).rejects.toMatchObject({ code: 'no-match' })
  })
})
