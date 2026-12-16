import { posix } from 'node:path'
import type { RepoContext } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editExact, replaceText } from '../src/helpers/text.ts'
import { removeTestCases } from '../src/helpers/ts.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

/** Test sources and their fixtures. */
const TEST_FILES = [
  '**/tests/**',
  '**/__tests__/**',
  '**/*.spec.{ts,tsx,mts}',
  '**/*.test.{ts,tsx,mts}',
  '**/*.e2e.{ts,tsx,mts}',
]

/** Real-API tests: an e2e file that reads the DeepSeek key cannot run without DeepSeek. */
const LIVE_TEST = /\.e2e\.(?:ts|tsx|mts)$/
const API_KEY = 'DEEPSEEK_API_KEY'

/**
 * Repository scripts that exist only for the deleted Python SDK, Desktop app and documentation website: Python runtime
 * packaging, Desktop packaging, the cua-helper release packaging built on Desktop signing scripts, and the website
 * projection gates.
 */
const APP_ONLY_SCRIPTS = [
  'scripts/cua-helper',
  'scripts/project-doc-site.ts',
  'scripts/project-doc-site.spec.ts',
  'scripts/verify-doc-site-fragments.ts',
  'scripts/verify-doc-site-fragments.spec.ts',
  // The staging helpers (`build-exe-for-python-sdk-staging*`) are shared with the SSH helper build and stay.
  'scripts/build-exe-for-python-sdk.ts',
  'scripts/build-exe-for-python-sdk.spec.ts',
  'scripts/build-exe-for-python-sdk-{assets,native-pty,office,resources}*',
  'scripts/build-python-release.py',
  'scripts/smoke-python-runtime.py',
  'scripts/python-runtime-*',
  'scripts/python-snapshot-workflow-order.spec.ts',
  'scripts/desktop-*',
  // Web e2e round trip through the deleted DeepSeek web-search provider.
  'apps/web/tests/web-search-round.e2e.ts',
]

/**
 * Tests of deleted DeepSeek features that never name a deleted package: the account service on the test context and
 * the Session event the deleted DeepSeek session-log package declared.
 */
const DEEPSEEK_FEATURE = /\.deepseekAccount\b|['"]session-log-deepseek\/delivery-accepted['"]/

/** A test that loads a workflow file from the repository; rule 00 deletes every workflow. */
const READS_WORKFLOW = /(?:readFileSync|loadWorkflow)\([^\n]*\.github\/workflows/

/** Snapshot cases recorded against the DeepSeek provider name a DeepSeek model or provider route. */
const DEEPSEEK_MODEL = /deepseek-(?:official|messages|flash|pro|chat|reasoner|v\d)/

const SOURCE = /\.(?:ts|tsx|mts|cts|js|mjs)$/
const RELATIVE_SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bvi\.mock\(\s*)(['"])(\.{1,2}\/[^'"\n]+)\1/g

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Matches any deleted package name as a whole token (a sibling name sharing the prefix does not match). */
function deletedNamePattern(ctx: RepoContext): RegExp | undefined {
  const names = [...ctx.deleted.names].sort()
  if (names.length === 0) return undefined
  return new RegExp(`(?:${names.map(escape).join('|')})(?![\\w-])`)
}

function readable(ctx: RepoContext, file: string): boolean {
  return !ctx.isSymlink(file) && ctx.isText(file)
}

/** Resolves a relative specifier written in `from` to a repo path, trying the specifier as written first. */
function resolveRelative(from: string, specifier: string): string[] {
  const base = posix.normalize(posix.join(posix.dirname(from), specifier))
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]
}

/**
 * Deletes test files that reference a deleted package, are live DeepSeek tests or read a deleted workflow, then every
 * remaining test file that imports a deleted test file or a file inside a deleted package directory through a relative
 * path, until nothing more is deleted.
 */
function deleteDeadTests(ctx: RepoContext): RuleResult {
  const names = deletedNamePattern(ctx)
  const tests = ctx.glob(TEST_FILES, ['**/node_modules/**', 'snapshots/**']).filter((f) => readable(ctx, f))
  const dead = new Set<string>()
  for (const file of tests) {
    const text = ctx.read(file)
    if (
      (names && names.test(text))
      || (LIVE_TEST.test(file) && text.includes(API_KEY))
      || READS_WORKFLOW.test(text)
      || DEEPSEEK_FEATURE.test(text)
    ) dead.add(file)
  }
  const deletedDirs = [...ctx.deleted.dirs]
  const isDead = (p: string): boolean => dead.has(p) || deletedDirs.some((d) => p.startsWith(`${d}/`))
  // A local TypeScript import (written with its extension, per repository convention) whose file no longer exists.
  const isMissing = (specifier: string, p: string): boolean => /\.(?:ts|tsx|mts|mjs)$/.test(specifier) && !ctx.exists(p)
  for (let grew = true; grew; ) {
    grew = false
    for (const file of tests) {
      if (dead.has(file) || !SOURCE.test(file)) continue
      const text = ctx.read(file)
      for (const m of text.matchAll(RELATIVE_SPECIFIER)) {
        const candidates = resolveRelative(file, m[2]!)
        if (candidates.some(isDead) || isMissing(m[2]!, candidates[0]!)) {
          dead.add(file)
          grew = true
          break
        }
      }
    }
  }
  const sorted = [...dead].sort()
  return { ...deletePaths(ctx, sorted), matched: sorted.length }
}

/** A snapshot case path written in a source file outside `snapshots/`, e.g. a test importing a case's fixture module. */
const SNAPSHOT_CASE_REFERENCE = /snapshots\/([\w.-]+)\/([\w.-]+)\//g
/** Fixture modules a case shares with tests outside `snapshots/`. */
const CASE_MODULE = /\.(?:mjs|d\.mts)$/

/**
 * Deletes `snapshots/<group>/<case>/` directories that reference a deleted package or the DeepSeek provider. A case
 * whose path a source file outside `snapshots/` names keeps its `.mjs`/`.d.mts` fixture modules, which those tests
 * import; the rest of the case is deleted.
 */
function deleteDeadSnapshots(ctx: RepoContext): RuleResult {
  const names = deletedNamePattern(ctx)
  const cases = new Set<string>()
  for (const file of ctx.glob('snapshots/*/*/**')) {
    const parts = file.split('/')
    if (parts.length < 4) continue
    const dir = parts.slice(0, 3).join('/')
    if (cases.has(dir) || !readable(ctx, file)) continue
    const text = ctx.read(file)
    if ((names && names.test(text)) || DEEPSEEK_MODEL.test(text)) cases.add(dir)
  }
  const referenced = new Set<string>()
  for (const file of ctx.glob(['{packages,apps,scripts}/**/*.{ts,tsx,mts}'], ['**/node_modules/**'])) {
    if (!readable(ctx, file)) continue
    for (const m of ctx.read(file).matchAll(SNAPSHOT_CASE_REFERENCE)) referenced.add(`snapshots/${m[1]}/${m[2]}`)
  }
  const sorted = [...cases].sort()
  const paths = sorted.flatMap((dir) =>
    referenced.has(dir) ? ctx.glob(`${dir}/**`).filter((f) => !CASE_MODULE.test(f)) : [dir],
  )
  return { ...deletePaths(ctx, paths), matched: sorted.length }
}

export const removeDeadTests = defineRule({
  id: 'dead/tests',
  phase: 'detach',
  description:
    'Delete tests and fixtures that import a deleted package, need DEEPSEEK_API_KEY or read a deleted workflow, and the tests that import them',
  apply: deleteDeadTests,
})

export const removeDeadSnapshots = defineRule({
  id: 'dead/snapshots',
  phase: 'detach',
  description: 'Delete recorded-session snapshot cases that reference a deleted package or a DeepSeek model',
  apply: deleteDeadSnapshots,
})

export const removeDeepSeekDocs = defineRule({
  id: 'dead/deepseek-docs',
  phase: 'detach',
  description: 'Delete docs and Agent Notes whose path names DeepSeek',
  apply: (ctx) => deletePaths(ctx, ['docs/**/*deepseek*', 'docs/**/*deepseek*/**', '.agents/notes/**/*deepseek*']),
})

/**
 * Removes generated per-package sections (`<!-- BEGIN GENERATED config-catalog:<name> -->` … `END`) and table rows
 * whose first cell names a deleted package.
 */
function removeCatalogEntries(ctx: RepoContext): RuleResult {
  const names = [...ctx.deleted.names]
  return replaceText(ctx, ['docs/config-catalog.md'], (text) => {
    let count = 0
    let next = text
    for (const name of names) {
      const n = escape(name)
      next = next.replace(
        new RegExp(`<!-- BEGIN GENERATED config-catalog:${n} -->\\n[\\s\\S]*?<!-- END GENERATED config-catalog:${n} -->\\n\\n?`, 'g'),
        () => {
          count++
          return ''
        },
      )
      next = next.replace(new RegExp(`^\\| \`${n}\` \\|[^\\n]*\\n`, 'gm'), () => {
        count++
        return ''
      })
    }
    return { text: next, count }
  })
}

/**
 * Removes the Mermaid nodes of deleted packages from the capability-seam graph, the services they own, and every edge
 * that touches either.
 */
function removeSeamNodes(ctx: RepoContext): RuleResult {
  const ids = [...ctx.deleted.dirs].map((d) => `pkg_${posix.basename(d).replace(/-/g, '_')}`)
  return replaceText(ctx, ['docs/capability-seams.md'], (text) => {
    const nodes = new Set(ids)
    for (const m of text.matchAll(/^\s*(pkg_\w+) --> (svc_\w+)\s*$/gm)) if (nodes.has(m[1]!)) nodes.add(m[2]!)
    const token = new RegExp(`\\b(?:${[...nodes].join('|')})\\b`)
    const lines = text.split('\n')
    const kept = lines.filter((l) => !token.test(l))
    return { text: kept.join('\n'), count: lines.length - kept.length }
  })
}

export const removeDeletedPackageDocRows = defineRule({
  id: 'dead/doc-rows',
  phase: 'detach',
  description: 'Remove deleted packages from the generated config catalog and capability-seam graph',
  apply: (ctx) => mergeResults(removeCatalogEntries(ctx), removeSeamNodes(ctx)),
})

export const removeAppOnlyScripts = defineRule({
  id: 'dead/app-only-scripts',
  phase: 'detach',
  description: 'Delete repository scripts and specs that exist only for the deleted Python SDK and Desktop app',
  apply: (ctx) => deletePaths(ctx, APP_ONLY_SCRIPTS),
})

export const removeWorkflowTestCase = defineRule({
  id: 'dead/workflow-test-case',
  phase: 'detach',
  description: 'Remove the client build environment test that reads deleted workflow files',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: 'scripts/client-build-environment.client.spec.ts',
        from: /\n {2}it\('keeps public client values out of workflow-wide environments', [\s\S]*?\n {2}\}\)\n/,
        to: '\n',
      },
      {
        file: 'scripts/client-build-environment.client.spec.ts',
        from: /^const dshBuildWorkflows = \[[\s\S]*?\n\]\n\n?/m,
        to: '',
      },
      // Only the removed case used these.
      { file: 'scripts/client-build-environment.client.spec.ts', from: 'mkdtempSync, readFileSync, rmSync', to: 'mkdtempSync, rmSync' },
      { file: 'scripts/client-build-environment.client.spec.ts', from: "import yaml from 'js-yaml'\n", to: '' },
      { file: 'scripts/client-build-environment.client.spec.ts', from: "const root = resolve(import.meta.dirname, '..')\n", to: '' },
      { file: 'scripts/client-build-environment.client.spec.ts', from: "import { dirname, join, resolve } from 'node:path'", to: "import { dirname, join } from 'node:path'" },
    ]),
})

/** Test cases that assert product-analytics events, whose plumbing rule 50 removed. */
const ANALYTICS_TEST_CASE = [/productAnalytics/, /[tT]rackProductEvent/, /reportMessageSubmission/, /trackEntryClick/, /analyticsMode/]

/** Translator test cases for the paid DeepSeek translation providers that rule 50 removed. */
const PAID_TRANSLATION_TEST_CASE = [/'deepseek-(?:account|official)'/]
const COT_TRANSLATION_TESTS = ['packages/experimental/client-ui-cot-translation/tests/**', 'packages/experimental/translator/tests/**']

export const removeAnalyticsTestCases = defineRule({
  id: 'dead/analytics-test-cases',
  phase: 'detach',
  description: 'Remove test cases that assert the deleted product-analytics events, keeping the rest of each spec',
  apply: (ctx) =>
    removeTestCases(
      ctx,
      ctx.glob(TEST_FILES, ['**/node_modules/**', 'snapshots/**']).filter((f) => readable(ctx, f)),
      ANALYTICS_TEST_CASE,
    ),
})

export const removePaidTranslationTestCases = defineRule({
  id: 'dead/paid-translation-test-cases',
  phase: 'detach',
  description: 'Remove translator test cases that exercise the deleted paid DeepSeek translation providers',
  apply: (ctx) => removeTestCases(ctx, ctx.glob(COT_TRANSLATION_TESTS).filter((f) => readable(ctx, f)), PAID_TRANSLATION_TEST_CASE),
})
