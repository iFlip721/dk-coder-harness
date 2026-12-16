import { editCounted, editExact } from '../src/helpers/text.ts'
import type { ExactEdit } from '../src/helpers/text.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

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
  // Runs after rule 60, which keeps only the cases that do not assert analytics.
  ['packages/client/ui-sidebar/tests/sidebar-root.client.spec.tsx', "getByText('DSH Local Build')", `getByText('${BRAND} Local Build')`, 6],
  // Eight locales, three display keys each; other keys and comments keep their text.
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
  // The component title; the descriptions name the badge artwork's own "powered by dsh" text and stay.
  ...Object.keys(BRAND_LOCALES).map((lang): [string, string, string, number] => [
    `${SKILL_BADGE}/locale/${lang}.json`,
    '"title": "DSH"',
    `"title": "${BRAND}"`,
    1,
  ]),
]

export const renameDisplayBrand = defineRule({
  id: 'rename/display-brand',
  phase: 'rename-contents',
  description:
    'Rename the DSH display brand to Coder-Harness in the Web title, PWA manifest, brand, LiveShare and badge locale strings and their test expectations',
  apply: (ctx) =>
    mergeResults(editExact(ctx, EDITS), ...COUNTED.map(([file, from, to, count]) => editCounted(ctx, file, [[from, to, count]]))),
})
