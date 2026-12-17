import { posix } from 'node:path'
import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, editExact, replaceText } from '../src/helpers/text.ts'
import { removeCountedTestCases, removeImportsOf, removeStatementsUsing, removeStringEntries, removeTestCases } from '../src/helpers/ts.ts'
import { removeCordisRows } from '../src/helpers/yaml.ts'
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
  // Native frame-forwarding e2e tests load the addon that only the deleted Desktop app builds (`build:native`).
  'packages/shared-texture/frame-forwarding/tests/{desktop-bridge,event-backlog,receiver}-native.e2e.ts',
  'packages/shared-texture/frame-forwarding/tests/event-backlog-stress.e2e.ts',
]

/**
 * Tests of deleted DeepSeek features that import no deleted package: the Web search round trip through the DeepSeek
 * web-search provider and the native DeepSeek image-offload request snapshot. Deleted with the tests that import them.
 */
const DEEPSEEK_ONLY_TESTS = ['apps/web/tests/web-search-round.e2e.ts', 'apps/cli/tests/profiles/acp/tests/image-offload.expected.e2e.ts']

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

/** Matches an import, re-export, `require`, dynamic `import()` or `vi.mock` of a deleted package or one of its subpaths. */
function deletedImportPattern(ctx: RepoContext): RegExp | undefined {
  const names = [...ctx.deleted.names].sort()
  if (names.length === 0) return undefined
  const alt = names.map(escape).join('|')
  return new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\brequire\\(\\s*|\\bvi\\.mock\\(\\s*|^\\s*import\\s+)(['"])(?:${alt})(?:/[^'"\\n]*)?\\1`, 'm')
}

/** Matches a Cordis fixture row that loads a deleted package (`name: <package>`). */
function deletedRowPattern(ctx: RepoContext): RegExp | undefined {
  const names = [...ctx.deleted.names].sort()
  if (names.length === 0) return undefined
  return new RegExp(`^\\s*(?:-\\s+)?name:\\s*(['"]?)(?:${names.map(escape).join('|')})\\1\\s*$`, 'm')
}

/**
 * Deletes test files that import a deleted package (or, for YAML fixtures, load one as a Cordis row), are live
 * DeepSeek tests, read a deleted workflow, exercise a deleted DeepSeek feature, or are listed in
 * {@link DEEPSEEK_ONLY_TESTS}; then every remaining test file that imports a deleted test file, a file inside a deleted
 * package directory or a missing local module through a relative path, until nothing more is deleted. A test that only
 * mentions a deleted package is not deleted here; `dead/deleted-package-mentions` edits those first.
 */
function deleteDeadTests(ctx: RepoContext): RuleResult {
  const imports = deletedImportPattern(ctx)
  const rows = deletedRowPattern(ctx)
  const tests = ctx.glob(TEST_FILES, ['**/node_modules/**', 'snapshots/**']).filter((f) => readable(ctx, f))
  const dead = new Set<string>(DEEPSEEK_ONLY_TESTS.filter((f) => ctx.exists(f)))
  for (const file of tests) {
    const text = ctx.read(file)
    if (
      (imports && SOURCE.test(file) && imports.test(text))
      || (rows && /\.ya?ml$/.test(file) && rows.test(text))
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
 * import; the rest of the case is deleted, along with any symlink elsewhere whose target this deletes.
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
  const result = deletePaths(ctx, paths)
  const links = ctx.files().filter((f) => ctx.isSymlink(f) && ctx.wasDeleted(posix.join(posix.dirname(f), ctx.linkTarget(f))))
  for (const link of links) ctx.delete(link)
  return { changed: [...result.changed, ...links].sort(), matched: sorted.length }
}

/**
 * Specs deleted because they import a deleted package as a model adapter or serializer fixture and cannot be kept
 * without rewriting them against another provider. Accepted coverage loss (C6).
 */
const ACCEPTED_LOSSES = [
  'spill-policy multimodal*.spec.ts, subagent continuation-messages-adapter.spec.ts, compaction-image-offload image-offload.spec.ts, cua-macos large-image-ptc.spec.ts, tool-agent-team tool-team.spec.ts: import dsh-llm-deepseek as a serializer/adapter fixture',
  'llm-pi-ai protocol-roundtrip.spec.ts, llm-retry {invalid-tool-arguments,transport-recovery}.spec.ts, sdk/server server.spec.ts, tool-fs and subagent-spawn-in-process tests/harness.ts (and the specs importing them): assemble the DeepSeek API-key provider (dsh-deepseek-auth, dsh-llm-deepseek-api-key) as their model',
  'llm-replay llm-replay.spec.ts: imports dsh-deepseek-llm-api-extensions; tool-web integration.spec.ts: imports dsh-web-deepseek-api',
  'Web e2e home-greeting, settings-appearance, sidebar-alignment, cot-translation-paid (dsh-deepseek-account), model-badge (dsh-llm-deepseek); ui-entry-customization menu and ui-sidebar panel-list client specs (dsh-client-product-analytics)',
  'webworker-packer image-loadable.spec.ts keeps its other cases; the plugin-inventory case loaded the deleted inventory package',
]

export const removeDeadTests = defineRule({
  id: 'dead/tests',
  phase: 'detach',
  description:
    'Delete tests that import a deleted package (YAML fixtures: load one as a row), need DEEPSEEK_API_KEY, read a deleted workflow or test a deleted DeepSeek feature, and the tests that import them',
  apply: (ctx) => ({ ...deleteDeadTests(ctx), notes: ACCEPTED_LOSSES }),
})

/** Builds a pattern matching any deleted package name as a whole token, or one that never matches. */
function namesOrNever(ctx: RepoContext): RegExp {
  return deletedNamePattern(ctx) ?? /(?!)/
}

/** Own-line `['<row id>', '<deleted package>'],` tuples in expected-roster tables. */
function rosterTupleLine(ctx: RepoContext): RegExp {
  const names = [...ctx.deleted.names].sort().map(escape).join('|')
  return new RegExp(`^ *\\['[\\w-]+', '(?:${names})'\\],\\n`, 'gm')
}

const IMAGE_LOADABLE = 'packages/experimental/webworker-packer/tests/image-loadable.spec.ts'
const COMMAND_FEEDBACK_SPEC = 'packages/feedback/command-feedback/tests/command-feedback.spec.ts'
const COMMAND_FEEDBACK_LOADER_SPEC = 'packages/feedback/command-feedback/tests/loader-composition.spec.ts'

/**
 * Edits tests that only mention a deleted package so `dead/tests` keeps them: expected-roster rows and list entries
 * naming a deleted package, assertions about a deleted package's rows, a fixture module name, the plugin-inventory case
 * of the packed-image spec, patch rows that disable a deleted provider row, and the anonymous-user mocks of the feedback
 * command specs, whose source no longer reads an anonymous id.
 */
export const removeDeletedPackageMentions = defineRule({
  id: 'dead/deleted-package-mentions',
  phase: 'detach',
  description: 'Edit tests that only mention a deleted package so they are kept: remove the entries, assertions and mocks naming it',
  apply: (ctx) => {
    const names = [...ctx.deleted.names]
    return mergeResults(
      editExact(ctx, [
        { file: 'apps/cli/tests/built-bin.e2e.ts', from: rosterTupleLine(ctx), to: '' },
        { file: 'packages/bundle/sdk-minimal/tests/sdk-minimal.spec.ts', from: rosterTupleLine(ctx), to: '' },
        // Any non-MCP module serves this fixture row; the deleted provider package is not loaded.
        {
          file: 'packages/experimental/client-ui-connectors/tests/custom-servers.spec.ts',
          from: "module: '@deepseek-ai/dsh-llm-deepseek' }",
          to: "module: '@deepseek-ai/dsh-llm-pi-ai' }",
        },
        { file: IMAGE_LOADABLE, from: /^const PLUGIN_INVENTORY = [^\n]*\n/m, to: '' },
        { file: IMAGE_LOADABLE, from: /^let pluginInventoryMemo: [^\n]*\nconst packedPluginInventory = [\s\S]*?\n\}\)\n\n?/m, to: '' },
        { file: COMMAND_FEEDBACK_SPEC, from: /^const \{ USER_ID, getOrCreateAnonymousUserId \} = vi\.hoisted\([\s\S]*?\n\}\)\n\n/m, to: '' },
        { file: COMMAND_FEEDBACK_SPEC, from: /^vi\.mock\('@deepseek-ai\/dsh-anonymous-user-id', [\s\S]*?\n\}\)\)\n\n/m, to: '' },
        { file: COMMAND_FEEDBACK_SPEC, from: /^beforeEach\(\(\) => getOrCreateAnonymousUserId\.mockClear\(\)\)\n\n?/m, to: '' },
        { file: COMMAND_FEEDBACK_SPEC, from: /^ *expect\(getOrCreateAnonymousUserId\)\.not\.toHaveBeenCalled\(\)\n/gm, to: '' },
        { file: COMMAND_FEEDBACK_SPEC, from: '\\nAnonymous user: ${USER_ID}.', to: '' },
        // Only the anonymous-user mock used these.
        { file: COMMAND_FEEDBACK_SPEC, from: "import { beforeEach, describe, expect, it, vi } from 'vitest'", to: "import { describe, expect, it } from 'vitest'" },
        { file: COMMAND_FEEDBACK_LOADER_SPEC, from: "import { getOrCreateAnonymousUserId } from '@deepseek-ai/dsh-anonymous-user-id'\n", to: '' },
        { file: COMMAND_FEEDBACK_LOADER_SPEC, from: /^ *const userId = getOrCreateAnonymousUserId\([^\n]*\n/m, to: '' },
        { file: COMMAND_FEEDBACK_LOADER_SPEC, from: '\\nAnonymous user: ${userId}.', to: '' },
        // The retired-bundle cases list the deleted chat import beside a kept entry, which removeStringEntries leaves.
        {
          file: 'packages/boot/app-boot/tests/profile.spec.ts',
          from: "'@deepseek-ai/dsh-experimental-ralph-bundle', '@deepseek-ai/dsh-deepseek-chat-import',",
          to: "'@deepseek-ai/dsh-experimental-ralph-bundle',",
        },
      ]),
      removeTestCases(ctx, [IMAGE_LOADABLE], [/packedPluginInventory\(\)/]),
      removeStringEntries(ctx, ['packages/boot/app-boot/tests/profile.spec.ts', 'packages/client/ui-plugin-manager/tests/components.client.spec.tsx'], names),
      removeImportsOf(ctx, ['packages/bundle/base/tests/base.spec.ts'], [], { removeCallsMatching: [namesOrNever(ctx)] }),
      ...['apps/cli/tests/profiles/acp/tests/fixtures/control-surface/cordis.yml', 'packages/subagent/subagent-dsh-sdk/tests/fixtures/loader/child.patch.yml']
        .map((file) => removeCordisRows(ctx, file, { name: names })),
    )
  },
})

/**
 * Test cases that read a file of a snapshot case {@link deleteDeadSnapshots} deletes: the corpus check of the snapshot
 * diff page reads each blank-Session catalog scenario (`sdk/text-turn`, `web/fresh-round-trip`,
 * `session/ptc-turn-scoped`), and the event-admission case replays `session/workflow-run`. All record a DeepSeek model.
 * The corpus check was the only reader of the spec's repository `root`, which goes with it.
 */
const SNAPSHOT_READERS: Array<[file: string, pattern: RegExp]> = [
  ['scripts/snapshot-diff-page.spec.ts', /finds both sidecars of the \$title as regular files in the corpus/],
  ['packages/session/session-persistence-jsonl/tests/current-event-admission.spec.ts', /snapshots\/session\/workflow-run\//],
]

export const removeDeadSnapshots = defineRule({
  id: 'dead/snapshots',
  phase: 'detach',
  description: 'Delete recorded-session snapshot cases that reference a deleted package or a DeepSeek model, and the test cases reading them',
  apply: (ctx) =>
    mergeResults(
      deleteDeadSnapshots(ctx),
      ...SNAPSHOT_READERS.map(([file, pattern]) => removeCountedTestCases(ctx, file, [pattern], 1, { pruneOrphanedHelpers: true })),
    ),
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

/**
 * Specs whose benches hand the controller a `track` spy as its analytics service. Their cases assert switch, install,
 * toggle and uninstall behavior alongside the deleted events, so only the statements reading the spy go.
 */
const ANALYTICS_SPY_SPECS = [
  'packages/client/ui-agent-preset/tests/apply.client.spec.ts',
  'packages/client/ui-plugin-manager/tests/manager-store.client.spec.ts',
]

export const removeAnalyticsAssertions = defineRule({
  id: 'dead/analytics-assertions',
  phase: 'detach',
  description: 'Remove the assertions on the analytics track spy from agent-preset and plugin-manager specs, keeping their other assertions',
  apply: (ctx) => removeStatementsUsing(ctx, ANALYTICS_SPY_SPECS, ['track']),
})

/**
 * Unit-test references to paths that the delete phase removed: telemetry packages (rule 10), the Desktop apps (rule 20),
 * `apps/plugin-market-generator`, `website/` and `python/` (rule 70), and `ui-settings-account` and
 * `ui-account-notifications` (rule 40). Each list entry
 * or probe naming a deleted path is dropped; a case that reads only deleted files is removed; the plugin-manager tests
 * that borrowed the Desktop app's pnpm use the root workspace's pnpm devDependency instead.
 */
const THEME_TESTS = 'packages/client/ui-theme/tests'
const SETTINGS_GENERAL_TESTS = 'packages/client/ui-settings-general/tests'

export const removeDeletedPathTestReferences = defineRule({
  id: 'dead/deleted-path-test-references',
  phase: 'detach',
  description: 'Drop unit-test references to deleted packages, apps, website/ and python/, and point Desktop pnpm users at the root pnpm',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, [
        { file: 'scripts/doc-standard.spec.ts', from: /^ {2}'packages\/identity\/anonymous-user-id': [^\n]*\n/m, to: '' },
        { file: 'scripts/doc-standard.spec.ts', from: /^ {2}'packages\/session\/session-telemetry': [^\n]*\n/m, to: '' },
        { file: 'scripts/run-gates.spec.ts', from: "        'apps/desktop/tests/acl-skill.built.e2e.ts',\n        'apps/desktop/tests/installed-docs-asar.built.e2e.ts',\n", to: '' },
        { file: 'scripts/typescript-compiler.spec.ts', from: "it.each(['.', 'apps/desktop', 'native/system/packages/entry',", to: "it.each(['.', 'native/system/packages/entry'," },
        { file: 'scripts/check-workspace-constraints.spec.ts', from: "it.each(['ui-chat', 'ui-settings-account'])(", to: "it.each(['ui-chat'])(" },
        { file: 'scripts/oxlint-contract.spec.ts', from: "      ['website', 'website', 'tsconfig.host.json'],\n", to: '' },
      ]),
      editCounted(ctx, 'packages/boot/plugin-manager/tests/manager.spec.ts', [
        ['../../../../apps/desktop/node_modules/pnpm/bin/pnpm.mjs', '../../../../node_modules/pnpm/bin/pnpm.mjs', 3],
      ]),
      // The account package owned the chrome rows and radius exceptions that ui-theme's manifests list.
      editExact(ctx, [
        { file: `${THEME_TESTS}/app-region-styles.client.spec.ts`, from: "const PLATFORM_OVERLAY = 'client/ui-settings-account/src/client/PlatformOverlay.module.css'\n", to: '' },
        { file: `${THEME_TESTS}/app-region-styles.client.spec.ts`, from: /^ {2}\{\n {4}file: 'client\/ui-settings-account\/src\/client\/OnboardingSurface\.module\.css',\n[\s\S]*?\n {2}\},\n/m, to: '' },
        { file: `${THEME_TESTS}/app-region-styles.client.spec.ts`, from: /^ {2}\{\n {4}file: PLATFORM_OVERLAY,\n[\s\S]*?\n {2}\},\n/m, to: '' },
        { file: `${THEME_TESTS}/expected/radius-exceptions.expected.json`, from: /^ {2}"ui-account-notifications\/[^"]*": \[\n(?: {4}[^\n]*\n)*? {2}\],\n/m, to: '' },
        { file: `${THEME_TESTS}/expected/radius-exceptions.expected.json`, from: /^ {2}"ui-settings-account\/[^"]*": \[\n(?: {4}[^\n]*\n)*? {2}\],\n/m, to: '' },
      ]),
      // The account menu was the only `settings.launcher` occupant; these cases open Settings through it.
      removeCountedTestCases(ctx, `${SETTINGS_GENERAL_TESTS}/section-icon.client.spec.tsx`, [/name: 'Account menu'/], 1),
      removeCountedTestCases(ctx, `${SETTINGS_GENERAL_TESTS}/groups.client.spec.tsx`, [/name: '账号菜单'/], 1),
      removeCountedTestCases(ctx, `${SETTINGS_GENERAL_TESTS}/shell.client.spec.ts`, [/'account\/watch'/], 1),
      // Both private tools whose exemption the case reads are deleted.
      removeCountedTestCases(ctx, 'scripts/check-workspace-constraints.spec.ts', [/exempts private tool %s from release rules/], 1),
      // The Python manifests are deleted, and THIRD_PARTY_NOTICES.md is not regenerated for the sanitized manifests.
      removeCountedTestCases(ctx, 'scripts/gen-third-party-notices.spec.ts', [/python\/sdk\/pyproject\.toml/], 1),
      removeCountedTestCases(ctx, 'scripts/gen-third-party-notices.spec.ts', [/stale notices/], 1),
    ),
})

const RESCOPE_SPEC = 'scripts/rescope-vendor.spec.ts'
const BUILD_SPEC = 'scripts/build.spec.ts'
const CORPUS_SPEC = 'packages/test-support/llm-replay/tests/session-format-corpus.spec.ts'
const CORPUS_INVENTORY = 'packages/test-support/llm-replay/tests/session-format-corpus-inventory.ts'

/**
 * Removes `'<path>': { ... },` entries (with a preceding own-line comment) from the Session corpus inventory whose
 * fixture no longer exists, so the inventory names only fixtures the corpus spec still reads.
 */
function removeMissingCorpusFixtures(ctx: RepoContext): RuleResult {
  return replaceText(ctx, [CORPUS_INVENTORY], (text) => {
    let count = 0
    const missing = (path: string): boolean => {
      const gone = !ctx.exists(path)
      if (gone) count++
      return gone
    }
    const next = text
      .replace(/(?:^ {2}\/\/[^\n]*\n)?^ {2}'([^']+)': \{\n[\s\S]*?^ {2}\},\n/gm, (entry, path: string) => (missing(path) ? '' : entry))
      .replace(/^ {2}'([^']+\.jsonl)',\n/gm, (entry, path: string) => (missing(path) ? '' : entry))
    return { text: next, count }
  })
}

/**
 * Tests that read files other rules deleted: the Desktop app and its icon sources, the Python SDK and runtime, the
 * recorded-session snapshots (dead/snapshots), the analytics modules (dead/analytics-*), the Desktop build step, the
 * published-docs staging, the telemetry row, and the Desktop-profile Browser row. Each edit removes only the cases or
 * assertions that read the deleted file; a spec whose every case does is deleted.
 */
export const removeDeletedFileTestCases = defineRule({
  id: 'dead/deleted-file-test-cases',
  phase: 'detach',
  description: 'Remove test cases and assertions that read files the delete and detach rules removed (Desktop, Python, snapshots, analytics)',
  apply: (ctx) =>
    mergeResults(
      // TILE_SOURCE is the deleted Desktop icon.
      removeCountedTestCases(ctx, 'apps/web/tests/app-icons.spec.ts', [/readFile\(TILE_SOURCE\b/], 5),
      removeCountedTestCases(ctx, 'scripts/primary-runtime/prepare.spec.ts', [/python\/sdk-runtime\/platforms\.json/, /apps\/desktop\/package\.json/], 2),
      removeCountedTestCases(ctx, 'scripts/verify-runtime-closure.spec.ts', [/'apps\/desktop\/package\.json'/], 1),
      removeCountedTestCases(ctx, 'scripts/verify-repository-references.spec.ts', [/const file = 'python\/sdk\/uv\.lock'/], 1),
      removeCountedTestCases(ctx, 'apps/web/tests/scaffold-generation.spec.ts', [/snapshots\/session\/(?:skill-load|text-turn)\//], 2),
      // Its only case migrates the recorded sdk and session snapshot pairs that dead/snapshots deleted.
      removeCountedTestCases(ctx, 'packages/session/session-format-v3-to-v4/tests/corpus.spec.ts', [/snapshots\/\$\{profile\}/], 1),
      editExact(ctx, [
        {
          file: 'packages/deliverables/deliverable-file-references/tests/prompt.spec.ts',
          from: /^ {4}\/\/ Only live request pins track current guidance; [^\n]*\n {4}for \(const scenario of \['fresh-round-trip'[\s\S]*?\n {4}\}\n\n {4}for \(const scenario of \['desktop-context'[\s\S]*?\n {4}\}\n\n/m,
          to: '',
        },
        { file: 'packages/deliverables/deliverable-file-references/tests/prompt.spec.ts', from: "import { readFile } from 'node:fs/promises'\n", to: '' },
        // The Python SDK executable fixtures record events of the deleted DeepSeek Session-log package.
        { file: CORPUS_SPEC, from: "const fixtures = ['snapshots', 'packages', 'scripts/snapshots/python-sdk-single-exe']", to: "const fixtures = ['snapshots', 'packages']" },
        { file: 'apps/cli/tests/resolved-profile-boot.spec.ts', from: "          { id: 'session-telemetry-otel', name: 'telemetry' },\n", to: '' },
        { file: 'apps/cli/tests/resolved-profile-boot.spec.ts', from: /^ *expect\(rows\.find\(row => row\.id === 'session-telemetry-otel'\)\?\.disabled\)\.toBe\(true\)\n/m, to: '' },
        {
          file: 'packages/test-support/client-runtime/tests/assembly-bundle-roster.client.spec.ts',
          from: /^ {4}expect\(bundleRoster\(WEB_PROFILE_BUNDLES, undefined, profileScope\('desktop'\)\)[^\n]*\n {6}\.toContain\('@deepseek-ai\/dsh-client-ui-sidebar-browser'\)\n/m,
          to: '',
        },
        { file: BUILD_SPEC, from: "  'desktop-bundle': ['host-bundle'],\n  'client-src': ['desktop-bundle'],\n", to: "  'client-src': ['host-bundle'],\n" },
        {
          file: BUILD_SPEC,
          from: "    expect(staging('build')).toBe(true)\n    expect(staging('build:official')).toBe(true)\n    for (const name of ['build:artifacts',",
          to: "    for (const name of ['build', 'build:official', 'build:artifacts',",
        },
        { file: BUILD_SPEC, from: "it('stages the published documentation only for the build and build:official scripts'", to: "it('stages the published documentation for no package script'" },
        // runCiBench no longer records the Desktop bundle step.
        {
          file: 'scripts/compile-referenced-projects.spec.ts',
          from: "toThrow('host compiler exited with')\n    expect(commands()).toHaveLength(7)",
          to: "toThrow('host compiler exited with')\n    expect(commands()).toHaveLength(6)",
        },
        { file: 'scripts/coverage-exempt.ts', from: "  { filter: 'scripts/persistence-schema.spec.ts', exclude: 'scripts/persistence-schema.spec.ts' },\n", to: '' },
        { file: RESCOPE_SPEC, from: "    'packages/client/ui-agent-preset/src/client/analytics.ts',\n    'packages/client/ui-agent-preset/tests/analytics.client.spec.ts',\n", to: '' },
        {
          file: RESCOPE_SPEC,
          from: "    'packages/client/ui-conversation/src/client/input/submission-analytics.ts',\n    'packages/client/ui-conversation/tests/service-orchestration.client.spec.ts',\n",
          to: '',
        },
        { file: RESCOPE_SPEC, from: "    'packages/client/ui-entry-customization/tests/menu.client.spec.tsx',\n", to: '' },
        { file: RESCOPE_SPEC, from: "    ['packages/client/ui-conversation/src/client/input/submission-analytics.ts', 1],\n", to: '' },
        { file: RESCOPE_SPEC, from: "    ['packages/client/ui-entry-customization/tests/menu.client.spec.tsx', 1],\n", to: '' },
      ]),
      removeMissingCorpusFixtures(ctx),
    ),
})

const LINK_ROW_READMES = ['packages/README*.md', 'packages/*/README*.md', 'docs/subsystems/README*.md']
const DOC_BUDGETS = 'scripts/doc-budgets.manifest.json'

/**
 * Removes Markdown table rows whose first-cell link points at a deleted file or package README, and doc-budget
 * manifest entries for deleted files, so `verify-doc-ownership` and `verify-doc-budgets` see no stale reference.
 */
export const removeDeletedDocReferences = defineRule({
  id: 'dead/deleted-doc-references',
  phase: 'detach',
  description: 'Remove emptied package groups, and README index rows and doc-budget entries that name a deleted package or document',
  apply: (ctx) => {
    // A package group whose packages were all deleted keeps only its README files; the group goes with them.
    const emptyGroups = ctx.glob('packages/*/README.md')
      .map((readme) => posix.dirname(readme))
      .filter((group) => ctx.glob(`${group}/*/package.json`).length === 0)
    const result = mergeResults(
      deletePaths(ctx, emptyGroups),
      replaceText(ctx, LINK_ROW_READMES, (text, path) => {
        let count = 0
        const dir = posix.dirname(path)
        const next = text.replace(/^\| \[[^\]\n]*\]\(([^)#\s]+)(?:#[^)]*)?\)[^\n]*\n/gm, (row, target: string) => {
          if (/^[a-z]+:/.test(target) || ctx.exists(posix.join(dir, target))) return row
          count++
          return ''
        })
        return { text: next, count }
      }),
      replaceText(ctx, [DOC_BUDGETS], (text) => {
        let count = 0
        const next = text.replace(/^ {2}"([^"]+)": \{[^\n]*\},?\n/gm, (entry, path: string) => {
          if (ctx.exists(path)) return entry
          count++
          return ''
        })
        // A removed last entry leaves the new last entry with a trailing comma.
        return { text: next.replace(/,(\n\}\n?)$/, '$1'), count }
      }),
    )
    if (result.matched === 0) throw new SanitizeError('no-match', 'no README index row or doc budget names a deleted file')
    return result
  },
})

const SDK_SERVER_APPLY_SPEC = 'packages/sdk/server/tests/plugin-apply.spec.ts'

/**
 * Bundle and SDK-server assertions on cordis rows and fallbacks that the delete and detach phases removed: the
 * `session-telemetry-otel` row (rule 10), the Desktop-gated Browser row (rule 20), the `llm-deepseek` row and the ACP
 * default model (rules 30 and 50), and the SDK server's DeepSeek adapter fallback (rule 50).
 */
export const removeDeletedRowAssertions = defineRule({
  id: 'dead/deleted-row-assertions',
  phase: 'detach',
  description: 'Remove bundle and SDK-server test assertions on deleted cordis rows, the ACP default model and the DeepSeek adapter fallback',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, [
        { file: 'packages/bundle/base/tests/base.spec.ts', from: /^ {4}expect\(rows\.find\(row => row\.id === 'session-telemetry-otel'\)\?\.disabled\)[^\n]*\n {4}expect\(rows\.find\(row => row\.id === 'session-telemetry-otel'\)[\s\S]*?\n {4}\}\)\n/m, to: '' },
        { file: 'packages/bundle/sdk-minimal/tests/sdk-minimal.spec.ts', from: /^ {4}expect\(rows\.find\(row => row\.id === 'llm-deepseek'\)\?\.config\)\.toEqual\(\{\n[\s\S]*?\n {4}\}\)\n/m, to: '' },
        { file: 'packages/bundle/acp-app/tests/acp-app.spec.ts', from: "      config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },\n", to: '' },
        // Initialize names this route; the SDK server no longer mounts the deleted DeepSeek adapter for it.
        {
          file: SDK_SERVER_APPLY_SPEC,
          from: '  await ctx.plugin(JsonlSessionPersistence, { root: storageDir })\n',
          to: "  await ctx.plugin(JsonlSessionPersistence, { root: storageDir })\n  ctx.llm.registerAdapter(['deepseek-official'], new DelayedAdapter())\n",
        },
      ]),
      // Every case reads the Browser row that was enabled only for the Desktop profile.
      removeCountedTestCases(ctx, 'packages/bundle/web-app/tests/browser-defaults.spec.ts', [/'ui-sidebar-browser'/], 1),
      // These turns reach the model through the deleted DeepSeek adapter at DEEPSEEK_BASE_URL.
      removeCountedTestCases(ctx, SDK_SERVER_APPLY_SPEC, [/DEEPSEEK_BASE_URL/], 2, { pruneOrphanedHelpers: true }),
    ),
})

export const removePaidTranslationTestCases = defineRule({
  id: 'dead/paid-translation-test-cases',
  phase: 'detach',
  description: 'Remove translator test cases that exercise the deleted paid DeepSeek translation providers',
  apply: (ctx) => removeTestCases(ctx, ctx.glob(COT_TRANSLATION_TESTS).filter((f) => readable(ctx, f)), PAID_TRANSLATION_TEST_CASE),
})
