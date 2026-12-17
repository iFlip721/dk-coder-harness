import { visit } from 'jsonc-parser'
import { ts } from 'ts-morph'
import { SanitizeError } from '../src/context.ts'
import { editCounted, editExact, replaceText } from '../src/helpers/text.ts'
import type { ExactEdit } from '../src/helpers/text.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

/** Product display name replacing the `DSH` ("DeepSeek Harness") display brand. */
const BRAND = 'Coder-Harness'

/** `brand.localBuild` per locale: upstream text and its replacement. */
export const BRAND_LOCALES: Record<string, [from: string, to: string]> = {
  en: ["'DSH Local Build'", `'${BRAND} Local Build'`],
  de: ["'Lokaler DSH-Build'", `'Lokaler ${BRAND}-Build'`],
  fr: ["'Version locale de DSH'", `'Version locale de ${BRAND}'`],
  es: ["'Compilación local de DSH'", `'Compilación local de ${BRAND}'`],
  ru: ["'Локальная сборка DSH'", `'Локальная сборка ${BRAND}'`],
  pt: ["'Versão local do DSH'", `'Versão local do ${BRAND}'`],
  ja: ["'DSHローカルビルド'", `'${BRAND}ローカルビルド'`],
  zh: ["'DSH 本地构建'", `'${BRAND} 本地构建'`],
}

const SIDEBAR_SNAPSHOT = 'packages/client/ui-sidebar/tests/__snapshots__/sidebar-snapshot.client.spec.tsx.snap'

/**
 * Exact display-string edits. Identifiers C3 keeps (`dsh-` package prefix, `DSH_*` variables, `.dsh/`,
 * `dsh.client`) are never matched: every `from` is a quoted or delimited display text.
 */
const EDITS: ExactEdit[] = [
  {
    file: 'apps/web/index.html',
    from: '<meta name="apple-mobile-web-app-title" content="DSH" />',
    to: `<meta name="apple-mobile-web-app-title" content="${BRAND}" />`,
  },
  { file: 'apps/web/index.html', from: '<title>DSH Local Build</title>', to: `<title>${BRAND} Local Build</title>` },
  { file: 'apps/web/public/manifest.webmanifest', from: '"short_name": "DSH"', to: `"short_name": "${BRAND}"` },
  {
    file: 'apps/web/tests/pwa-manifest.e2e.ts',
    from: `'<meta name="apple-mobile-web-app-title" content="DSH" />'`,
    to: `'<meta name="apple-mobile-web-app-title" content="${BRAND}" />'`,
  },
  { file: 'apps/web/tests/pwa-manifest.e2e.ts', from: "short_name: 'DSH',", to: `short_name: '${BRAND}',` },
  { file: 'apps/web/vite.config.ts', from: "'DSH Local Build'", to: `'${BRAND} Local Build'` },
  { file: 'apps/web/vite.config.ts', from: "'<title>DSH Local Build</title>'", to: `'<title>${BRAND} Local Build</title>'` },
  { file: 'apps/web/tests/built-boot.expected.client.e2e.ts', from: "'DSH Local Build'", to: `'${BRAND} Local Build'` },
  { file: SIDEBAR_SNAPSHOT, from: /(?<=^\s*)DSH Local Build$/m, to: `${BRAND} Local Build` },
  { file: SIDEBAR_SNAPSHOT, from: /(?<=^\s*)DSH 本地构建$/m, to: `${BRAND} 本地构建` },
  ...Object.entries(BRAND_LOCALES).map(([lang, [from, to]]) => ({
    file: `packages/client/locale/src/locales/${lang}.ts`,
    from: `'brand.localBuild': ${from}`,
    to: `'brand.localBuild': ${to}`,
  })),
]

const LIVESHARE = 'packages/experimental/liveshare'
const SKILL_BADGE = 'packages/experimental/skill-badge'

/** Display edits whose occurrence count is fixed: [file, from, to, exact count]. */
const COUNTED: Array<[file: string, from: string | RegExp, to: string, count: number]> = [
  // Runs after rule 60, which keeps only the cases that do not assert analytics, and rule 79, which removes the fallback-mark copy check.
  ['packages/client/ui-sidebar/tests/sidebar-root.client.spec.tsx', "getByText('DSH Local Build')", `getByText('${BRAND} Local Build')`, 5],
  // Eight locales, three display keys each, whose test expectations below copy them; the locale-value pass renames the rest.
  [
    `${LIVESHARE}/src/client/locales.ts`,
    /(?<=^ {2}'(?:viewer\.picker\.version|dialog\.hostUnavailable|dialog\.ownerStateHeld)': '[^'\n]*)DSH/gm,
    BRAND,
    24,
  ],
  [
    `${LIVESHARE}/tests/share-relay-in-force.client.spec.tsx`,
    "'Cannot reach the DSH Liveshare share service.'",
    `'Cannot reach the ${BRAND} Liveshare share service.'`,
    1,
  ],
  [`${LIVESHARE}/tests/viewer-brand.client.spec.tsx`, 'DSH 0.1.5-rc.2', `${BRAND} 0.1.5-rc.2`, 5],
  [`${LIVESHARE}/tests/viewer-brand.client.spec.tsx`, "not.toContain('DSH')", `not.toContain('${BRAND}')`, 1],
  [`${SKILL_BADGE}/tests/skill-badge.spec.ts`, "meta: { title: 'DSH' }", `meta: { title: '${BRAND}' }`, 1],
  // Test expectations that copy locale values the locale-value pass renames.
  [
    'packages/client/ui-plugin-market/tests/discover.client.spec.tsx',
    "'This version is not compatible with the running DSH 0.2.0; it requires DSH 0.1.0.'",
    `'This version is not compatible with the running ${BRAND} 0.2.0; it requires ${BRAND} 0.1.0.'`,
    1,
  ],
  ['packages/computer-use/app-cast/tests/float-layer.client.spec.tsx', "'Allow Screen Recording for DSH Computer Use'", `'Allow Screen Recording for ${BRAND} Computer Use'`, 1],
  ['packages/experimental/client-ui-voice-input/tests/preparation.client.spec.tsx', "'运行 DSH 的机器的 DNS 和代理设置'", `'运行 ${BRAND} 的机器的 DNS 和代理设置'`, 1],
  ['packages/client/ui-plugin-manager/tests/components.client.spec.tsx', '; this DSH is ${runtime}`', `; this ${BRAND} is \${runtime}\``, 1],
  ['packages/mcp/mcp-account/tests/account.spec.ts', "'授权需要在运行 DSH 的这台电脑上的浏览器中完成。'", `'授权需要在运行 ${BRAND} 的这台电脑上的浏览器中完成。'`, 1],
  // The component title, which the badge test asserts; the locale-value pass renames the descriptions.
  ...Object.keys(BRAND_LOCALES).map((lang): [string, string, string, number] => [
    `${SKILL_BADGE}/locale/${lang}.json`,
    '"title": "DSH"',
    `"title": "${BRAND}"`,
    1,
  ]),
]

/** Locale files whose string values the generic pass rewrites; the audit's `brand` check covers the same files. */
export const LOCALE_GLOBS = ['**/locales.ts', '**/locales/*.ts', '**/locale/*.json', '**/*.i18n.yaml']
/** The display brand as a word; `DSH_*` variables, `DSH.x` identifiers and `DSH-` compounds (handled by exact edits above) are excluded; a sentence-final `DSH.` is renamed. */
const DISPLAY_DSH = /\bDSH\b(?![_\-]|\.\w)/g

/** Replaces the brand inside `[start, end)` ranges of `text`, which must not overlap. */
function replaceInRanges(text: string, ranges: Array<[number, number]>): { text: string; count: number } {
  let count = 0
  let next = text
  for (const [start, end] of [...ranges].sort((a, b) => b[0] - a[0])) {
    const value = next.slice(start, end).replace(DISPLAY_DSH, () => (count++, BRAND))
    next = next.slice(0, start) + value + next.slice(end)
  }
  return { text: next, count }
}

/** String and template literal ranges of a TypeScript dictionary, except property names and module specifiers. */
function tsValueRanges(text: string, path: string): Array<[number, number]> {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const ranges: Array<[number, number]> = []
  const walk = (node: ts.Node): void => {
    const literal = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
    const parent = node.parent as ts.Node | undefined
    const key = parent !== undefined && (ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) && parent.name === node
    const specifier = parent !== undefined && (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isExternalModuleReference(parent))
    if (literal && !key && !specifier) ranges.push([node.getStart(file), node.end])
    ts.forEachChild(node, walk)
  }
  walk(file)
  return ranges
}

/** String value ranges of a JSON document (object keys excluded). */
function jsonValueRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  visit(text, {
    onLiteralValue: (value: unknown, offset: number, length: number) => {
      if (typeof value === 'string') ranges.push([offset, offset + length])
    },
  })
  return ranges
}

/** Value ranges of a flat YAML mapping: the text after `key: `; comment lines and keys are excluded. */
function yamlValueRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  let offset = 0
  for (const line of text.split('\n')) {
    const match = /^(\s*(?:- )?[^\s#][^:#]*:\s+)(?!#)/.exec(line)
    if (match !== null) ranges.push([offset + match[1]!.length, offset + line.length])
    offset += line.length + 1
  }
  return ranges
}

/**
 * Renames the `DSH` display brand in every locale dictionary's string values: TypeScript dictionaries (`locales.ts`,
 * `locales/*.ts`), plugin `locale/*.json` and `*.i18n.yaml`. Keys, comments, module specifiers and identifiers are never
 * edited. Must match at least once so a changed file layout fails the run.
 */
function renameLocaleValues(ctx: Parameters<typeof replaceText>[0]): RuleResult {
  const result = replaceText(ctx, LOCALE_GLOBS, (text, path) => {
    if (!new RegExp(DISPLAY_DSH.source).test(text)) return { text, count: 0 }
    if (path.endsWith('.json')) return replaceInRanges(text, jsonValueRanges(text))
    if (path.endsWith('.yaml')) return replaceInRanges(text, yamlValueRanges(text))
    return replaceInRanges(text, tsValueRanges(text, path))
  })
  if (result.matched === 0) throw new SanitizeError('no-match', 'rename/display-brand: no DSH display brand in any locale file', 'rename/display-brand')
  return result
}

export const renameDisplayBrand = defineRule({
  id: 'rename/display-brand',
  phase: 'rename-contents',
  description:
    'Rename the DSH display brand to Coder-Harness in the Web title, PWA manifest, locale string values and the test expectations that copy them',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, EDITS),
      ...COUNTED.map(([file, from, to, count]) => editCounted(ctx, file, [[from, to, count]])),
      renameLocaleValues(ctx),
    ),
})
