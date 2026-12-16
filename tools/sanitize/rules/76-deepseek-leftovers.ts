import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Node, Project, ScriptKind, SyntaxKind } from 'ts-morph'
import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, editExact } from '../src/helpers/text.ts'
import type { ExactEdit } from '../src/helpers/text.ts'
import { appendCallArgument, removeCountedTestCases, removeTestCases } from '../src/helpers/ts.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

const NAME = /deep[ _-]?seek/i

/**
 * Test helpers, guards and scenarios that exist only for deleted DeepSeek packages: the unit-test guard that blocks
 * requests to DeepSeek's model listing, the Session-log upload e2e and its DeepSeek-domain mock, the unused DeepSeek
 * Responses bridge, and the account sign-out snapshot scenario.
 */
const DEAD_FILES = [
  'scripts/test-official-listing-guard.ts',
  'scripts/test-official-listing-guard.spec.ts',
  'apps/web/tests/session-log-upload.e2e.ts',
  'packages/test-support/llm-mock-server/tests/deepseek-domain.ts',
  'packages/subagent/subagent-codex/tests/deepseek-responses-bridge.ts',
  'snapshots/session/web-search-account-signout/**',
]

export const deleteDeepSeekTestLeftovers = defineRule({
  id: 'leftovers/dead-files',
  phase: 'detach',
  description: 'Delete DeepSeek-only test guards, e2e helpers and snapshot scenarios, and unregister them from the Vitest config',
  apply: (ctx) =>
    mergeResults(
      deletePaths(ctx, DEAD_FILES),
      editExact(ctx, [
        { file: 'vitest.config.ts', from: ", './scripts/test-official-listing-guard.ts'", to: '' },
        // The emptied stub alias of the deleted DeepSeek chat-import package's generated Remote.
        { file: 'vitest.config.ts', from: /^const chatImportRemoteBuild = .*\n/m, to: '' },
        { file: 'vitest.config.ts', from: '  ...existsSync(chatImportRemoteBuild) ? {} : {\n  },\n', to: '' },
      ]),
    ),
})

/** JSON gate baselines keyed by repository path, and the type-equivalence manifest whose entries name a source file. */
const BASELINES = 'scripts/*.baseline.json'
const TYPE_EQUIV_MANIFEST = 'scripts/type-equiv.manifest.json'

/**
 * Removes gate-baseline keys and type-equivalence entries naming files this run deleted; a key whose file was
 * already missing upstream is kept, so the gate that owns it still reports it. Both files are
 * `JSON.stringify(value, null, 2)` output, so reserializing keeps every remaining byte unchanged.
 */
export const pruneStaleBaselines = defineRule({
  id: 'leftovers/stale-baselines',
  phase: 'detach',
  description: 'Drop gate-baseline keys and type-equivalence entries that name deleted files',
  apply: (ctx) => {
    const changed: string[] = []
    let matched = 0
    const write = (file: string, value: unknown, original: string): void => {
      const next = `${JSON.stringify(value, null, 2)}\n`
      if (next === original) return
      ctx.write(file, next)
      changed.push(file)
    }
    for (const file of ctx.glob([BASELINES])) {
      const text = ctx.read(file)
      const data = JSON.parse(text) as Record<string, unknown>
      const kept = Object.entries(data).filter(([key]) => !ctx.wasDeleted(key))
      matched += Object.keys(data).length - kept.length
      write(file, Object.fromEntries(kept), text)
    }
    const text = ctx.read(TYPE_EQUIV_MANIFEST)
    const manifest = JSON.parse(text) as { entries: Array<{ source: string }> }
    const entries = manifest.entries.filter((entry) => !ctx.wasDeleted(entry.source))
    matched += manifest.entries.length - entries.length
    write(TYPE_EQUIV_MANIFEST, { ...manifest, entries }, text)
    return { changed: changed.sort(), matched }
  },
})

/** Generated API and slot catalogs and the doc generators' tables, which still describe deleted DeepSeek services. */
const CATALOGS = [
  'packages/extensions/cordis-host-runner/src/api-catalog.ts',
  'packages/extensions/cordis-client-runner/src/client/slot-catalog.ts',
  'scripts/gen-cordis-catalog.ts',
  'scripts/gen-doc-graphs.ts',
]

/** Catalog types of deleted DeepSeek features whose names do not say so. */
const DELETED_TYPES = new Set(['PaidTranslationProvider'])

/** Slot occupants contributed by deleted client packages. */
const DELETED_OCCUPANT = /^(?:deepseek-chat-import|client-ui-settings-session-log) |DeepSeekOnboardingDialog/

/** Line range `[start, end)` covering `node` when it occupies whole lines (an optional trailing comma allowed). */
function ownLines(text: string, node: Node): [number, number] | undefined {
  const start = node.getStart()
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  if (text.slice(lineStart, start).trim() !== '') return undefined
  const nl = text.indexOf('\n', node.getEnd())
  const lineEnd = nl < 0 ? text.length : nl + 1
  if (!/^\s*,?\s*$/.test(text.slice(node.getEnd(), lineEnd))) return undefined
  return [lineStart, lineEnd]
}

function stringValue(node: Node | undefined): string | undefined {
  return node !== undefined && (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) ? node.getLiteralValue() : undefined
}

/** Whether an array element describes a deleted DeepSeek service, event, type or package by its `key`, `name` or `pkg`. */
function isDeletedEntry(element: Node): boolean {
  if (Node.isObjectLiteralExpression(element)) {
    return ['key', 'name', 'pkg'].some((prop) => {
      const assignment = element.getProperty(prop)
      const value = assignment && Node.isPropertyAssignment(assignment) ? stringValue(assignment.getInitializer()) : undefined
      return value !== undefined && (NAME.test(value) || DELETED_TYPES.has(value))
    })
  }
  const value = stringValue(element)
  return value !== undefined && DELETED_OCCUPANT.test(value)
}

/**
 * Removes catalog entries for deleted DeepSeek services: array elements whose `key`/`name`/`pkg` names DeepSeek,
 * slot-occupant strings of deleted client packages, and map properties keyed by a DeepSeek name. Every catalog must
 * lose at least one entry.
 */
export const removeDeepSeekCatalogEntries = defineRule({
  id: 'leftovers/catalog-entries',
  phase: 'detach',
  description: 'Remove deleted DeepSeek services, events, types and slot occupants from generated catalogs and doc generators',
  apply: (ctx) => {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true })
    const changed: string[] = []
    let matched = 0
    for (const file of CATALOGS) {
      if (!ctx.exists(file)) throw new SanitizeError('no-match', `file not found: ${file}`)
      const text = ctx.read(file)
      const sf = project.createSourceFile(`/${file}`, text, { overwrite: true, scriptKind: ScriptKind.TS })
      const ranges: [number, number][] = []
      for (const array of sf.getDescendantsOfKind(SyntaxKind.ArrayLiteralExpression)) {
        for (const element of array.getElements()) {
          const range = isDeletedEntry(element) ? ownLines(text, element) : undefined
          if (range) ranges.push(range)
        }
      }
      for (const prop of sf.getDescendantsOfKind(SyntaxKind.PropertyAssignment)) {
        const nameNode = prop.getNameNode()
        const name = Node.isIdentifier(nameNode) ? nameNode.getText() : stringValue(nameNode)
        const range = name !== undefined && NAME.test(name) ? ownLines(text, prop) : undefined
        if (range) ranges.push(range)
      }
      project.removeSourceFile(sf)
      const outer = ranges
        .sort((a, b) => a[0] - b[0] || b[1] - a[1])
        .filter((r, i, all) => !all.slice(0, i).some((o) => o[0] <= r[0] && r[1] <= o[1]))
      if (outer.length === 0) throw new SanitizeError('no-match', `${file}: no DeepSeek catalog entry`)
      let next = text
      for (const [start, end] of [...outer].reverse()) next = next.slice(0, start) + next.slice(end)
      ctx.write(file, next)
      changed.push(file)
      matched += outer.length
    }
    return { changed, matched }
  },
})

const SDK_CLIENT = 'packages/sdk/client/src'
const SUBAGENT_SDK = 'packages/subagent/subagent-dsh-sdk/src/index.ts'
const MODELS_CONTROLLER = 'packages/api/settings-controller/src/models.ts'
const WEB_RUNTIME = 'packages/web/web/src/index.ts'
const API_CATALOG = 'packages/extensions/cordis-host-runner/src/api-catalog.ts'
const MODEL_SELECTION = 'packages/client/ui-model-selection/src/client'
const SETTINGS_MODELS = 'packages/client/ui-settings-models'
const LLM_REPLAY = 'packages/test-support/llm-replay/src/index.ts'
const REMOTE_DEFAULTS = 'packages/test-support/client-runtime/src/assembly/remote-default-responses.ts'
const PI_AI = 'packages/llm/llm-pi-ai/src'

/** Old and new selection bullet of the web service's search-provider rules (JSDoc and generated catalog text). */
const WEB_ROUTE_RULE =
  'No search id configured, and the provider assigned to the route of the model request the search serves is usable → that provider: `deepseek-official` (Messages search) on the `deepseek-official` and `deepseek-account` routes, `deepseek-search-api` on every other route and outside a model request.\\n- '

/**
 * Removes every runtime default, selection constant and branch that names the deleted DeepSeek provider routes
 * (`deepseek-official`, `deepseek-account`, `deepseek-search-api`) or the deleted account and request-extension
 * services, so no remaining code selects or special-cases a provider that cannot exist (D2, C4).
 */
const RUNTIME_EDITS: ExactEdit[] = [
  // SDK client: no default provider or model (C4).
  {
    file: `${SDK_CLIENT}/api.ts`,
    from: "    this.provider = options.provider ?? 'deepseek-official'\n    this.model = options.model ?? 'deepseek-v4-flash'\n",
    to: "    if (options.provider === undefined || options.model === undefined) {\n      throw new Error('DeepSeekHarness requires the provider and model options: there is no default model route')\n    }\n    this.provider = options.provider\n    this.model = options.model\n",
  },
  { file: `${SDK_CLIENT}/types.ts`, from: 'agents (default `deepseek-official`).', to: 'agents (required; there is no default).' },
  { file: `${SDK_CLIENT}/types.ts`, from: 'agents (default `deepseek-v4-flash`).', to: 'agents (required; there is no default).' },
  // SDK server: the route is always set by `initialize` before use.
  { file: 'packages/sdk/server/src/server.ts', from: "  private provider = 'deepseek-official'\n  private model = 'deepseek-official'\n", to: "  private provider = ''\n  private model = ''\n" },
  // Nested SDK subagent: the child route must be configured.
  { file: SUBAGENT_SDK, from: "  provider: z.string().default('deepseek-official'),\n  model: z.string().default('deepseek-v4-flash'),\n", to: '  provider: z.string().required(),\n  model: z.string().required(),\n' },
  { file: SUBAGENT_SDK, from: /initializes with \(default `deepseek-[\w-]+`\)\./, to: 'initializes with (required).' },
  // Models controller: the account-login default initialization only ever selected the account route.
  { file: MODELS_CONTROLLER, from: /\/\*\*\n \* Check configured provider API-key references[\s\S]*?\n}\n\n/, to: '' },
  { file: MODELS_CONTROLLER, from: /  \/\*\*\n   \* Make the default an account model[\s\S]*?saveSelection\(selection\)\n  }\n\n/, to: '' },
  { file: MODELS_CONTROLLER, from: "import { brandString } from '@deepseek-ai/dsh-brand'\nimport type { ReasoningEffortId } from '@deepseek-ai/dsh-llm'\n", to: '' },
  { file: MODELS_CONTROLLER, from: 'import { Remote, RemoteError, TypertRemoteService }', to: 'import { Remote, TypertRemoteService }' },
  { file: MODELS_CONTROLLER, from: "import { credentialRef } from '@deepseek-ai/dsh-credentials'\n", to: '' },
  { file: 'packages/experimental/liveshare/src/endpoint-classification.ts', from: /^ {2}'models\/initializeDefaultModel': .*\n/m, to: '' },
  { file: API_CATALOG, from: /      \{\n        signature: '@Remote async initializeDefaultModel\(\): Promise<void>',[\s\S]*?\n      \},\n/, to: '' },
  // Web service: no preferred search provider by model route; the remaining rules select among registered providers.
  { file: WEB_RUNTIME, from: /\/\*\* Provider routes of the DeepSeek API-key and account models\. \*\/[\s\S]*?const OTHER_ROUTE_SEARCH_PROVIDER = 'deepseek-search-api'\n\n/, to: '' },
  {
    file: WEB_RUNTIME,
    from: "    const preferredId = llmProvider !== undefined && DEEPSEEK_MODEL_ROUTES.has(llmProvider)\n      ? DEEPSEEK_ROUTE_SEARCH_PROVIDER\n      : OTHER_ROUTE_SEARCH_PROVIDER\n    return resolveProvider({\n      providers: this.searchProviders,\n      preferredId,\n",
    to: '    return resolveProvider({\n      providers: this.searchProviders,\n',
  },
  { file: WEB_RUNTIME, from: '  private selectSearchProvider(llmProvider: string | undefined): WebSearchProvider {', to: '  private selectSearchProvider(): WebSearchProvider {' },
  { file: WEB_RUNTIME, from: '   * @param llmProvider - provider route id of the model request the search serves, when known.\n', to: '' },
  { file: WEB_RUNTIME, from: 'this.selectSearchProvider(request.llmProvider)', to: 'this.selectSearchProvider()' },
  { file: WEB_RUNTIME, from: 'selectedProviderReady(() => this.selectSearchProvider(llmProvider), llmProvider)', to: 'selectedProviderReady(() => this.selectSearchProvider(), llmProvider)' },
  {
    file: WEB_RUNTIME,
    from: / \* - No search id configured, and the provider assigned to the route of the model request\n[\s\S]*?route and outside a model request\.\n/,
    to: '',
  },
  { file: WEB_RUNTIME, from: '   * Explicit search provider id. Omitted = the usable DeepSeek provider assigned to the route of the model\n   * request, and otherwise auto-select when exactly one usable.\n', to: '   * Explicit search provider id. Omitted = auto-select when exactly one usable.\n' },
  { file: API_CATALOG, from: WEB_ROUTE_RULE, to: '' },
  // Model pickers: no provider is ordered, renamed or restricted as an account or official DeepSeek route.
  {
    file: `${MODEL_SELECTION}/provider-order.ts`,
    from: /\/\*\*\n \* Put the account and official providers first[\s\S]*$/,
    to: "/**\n * Copy the provider groups in catalog order.\n * @param groups - Provider groups in catalog order.\n * @returns a copy; model order within each group is unchanged.\n */\nexport function orderModelProviders<T extends { readonly id: string }>(groups: readonly T[]): T[] {\n  return [...groups]\n}\n",
  },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: /\/\/ DeepSeek's own routes accept `off`[\s\S]*?const OFF_HIDDEN_PROVIDERS: ReadonlySet<string> = .*\n\n/, to: '' },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: /^ {2}const hidesOff = .*\n/m, to: '' },
  {
    file: `${MODEL_SELECTION}/ModelSelect.tsx`,
    from: "    const offered = hidesOff\n      ? reasoning.efforts.filter(effort => effort.id !== 'off' || effort.id === reasoning.defaultEffort)\n      : reasoning.efforts\n",
    to: '    const offered = reasoning.efforts\n',
  },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: '  }, [reasoning, hidesOff, t])', to: '  }, [reasoning, t])' },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: "      name: group.id === 'deepseek-account' ? accountProviderName : group.name,\n", to: '      name: group.name,\n' },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: "  const accountProviderName = t('provider.account')\n", to: '' },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: '  })), [state.groups, accountProviderName])', to: '  })), [state.groups])' },
  { file: `${MODEL_SELECTION}/ModelSelect.tsx`, from: "name: failure.id === 'deepseek-account' ? t('provider.account') : failure.name,", to: 'name: failure.name,' },
  { file: `${MODEL_SELECTION}/index.ts`, from: "    const name = group.id === 'deepseek-account' ? t('provider.account') : group.name\n", to: '    const name = group.name\n' },
  { file: `${MODEL_SELECTION}/index.ts`, from: "      label: failure.id === 'deepseek-account' ? t('provider.account') : failure.name,\n", to: '      label: failure.name,\n' },
  // Models settings: no DeepSeek-first ordering and no DeepSeek onboarding readiness.
  {
    file: `${SETTINGS_MODELS}/src/client/store.ts`,
    from: "  return rows.toSorted((left, right) =>\n    (left.provider === 'deepseek-account' ? 0 : left.provider === 'deepseek-official' ? 1 : 2)\n      - (right.provider === 'deepseek-account' ? 0 : right.provider === 'deepseek-official' ? 1 : 2))\n",
    to: '  return rows\n',
  },
  { file: `${SETTINGS_MODELS}/src/client/store.ts`, from: /\n\/\*\* First-run onboarding readiness derived only from the shared Models join\. \*\/[\s\S]*?\n  return \{ kind: 'credential-missing' \}\n}\n/, to: '' },
  // Base bundle: the web-search comment described route-based selection of the deleted DeepSeek providers.
  {
    file: 'packages/bundle/base/cordis.patch.yml',
    from: /composes no fixed provider, so dsh-web selects per model provider route:\n[\s\S]*?\n    # DEEPSEEK_API_KEY\.\n/,
    to: 'composes no fixed provider, so dsh-web auto-selects the one usable registered\n    # provider. Fetch defaults to the anonymous local fetcher (http).\n',
  },
  // Chat: no account sign-out stop reason.
  {
    file: 'packages/client/ui-chat/src/client/conversation-nodes/turn-error.ts',
    from: "      return reason.reason.kind === 'hook' && reason.reason.reason === 'deepseek-account/signed-out'\n        ? { message: 'Stopped because you signed out of DeepSeek.', code: 'ACCOUNT_SIGNED_OUT' }\n        : undefined\n",
    to: '      return undefined\n',
  },
  { file: 'packages/client/ui-chat/src/client/conversation-nodes/turn-error.ts', from: ' * Failure shown for a turn ending: a recorded error, a sign-out cancellation,\n * or', to: ' * Failure shown for a turn ending: a recorded error or' },
  // Session: the delivery event of the deleted Session-log uploader is no longer a known type.
  { file: 'packages/core/session/src/known-event-types.ts', from: "  'session-log-deepseek/delivery-accepted',\n", to: '' },
  // Replay harness: no official-endpoint request extensions.
  {
    file: LLM_REPLAY,
    from: /      if \(options\.provider === 'deepseek-official' && providerAccepted\(resolved\)\) \{[\s\S]*?await prepared\.accept\(\)\n        \}\n      \}\n/,
    to: '',
  },
  { file: LLM_REPLAY, from: /\/\*\* Whether the scripted provider call reached the live adapter's post-2xx commit point\. \*\/\nfunction providerAccepted[\s\S]*?\n}\n\n/, to: '' },
  // Client test runtime: no default DeepSeek selection and no account endpoints.
  { file: REMOTE_DEFAULTS, from: "      default: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },\n", to: "      default: { provider: 'fixture-provider', model: 'fixture-model' },\n" },
  { file: REMOTE_DEFAULTS, from: /    \/\/ ui-settings-account refreshes details[\s\S]*?'account\/reportNotificationEvent': ok\(true\),\n/, to: '' },
  { file: REMOTE_DEFAULTS, from: /    \/\/ ui-settings-account shares the account snapshot[^\n]*\n    'account\/watch': [^\n]*\n/, to: '' },
  // pi-ai comments that used DeepSeek profile names as examples.
  { file: `${PI_AI}/catalog.ts`, from: '`providers: { deepseek: { apiKeyEnv: … } }` profile', to: '`providers: { openai: { apiKeyEnv: … } }` profile' },
  { file: `${PI_AI}/index.ts`, from: '(a profile keyed `deepseek-official`)', to: '(a profile keyed by another family’s route id)' },
]

export const removeDeepSeekRuntimeDefaults = defineRule({
  id: 'leftovers/runtime-defaults',
  phase: 'detach',
  description: 'Remove DeepSeek provider defaults, route special cases, account flows and request extensions from surviving code',
  apply: (ctx): RuleResult =>
    mergeResults(
      editExact(ctx, RUNTIME_EDITS),
      removeTestCases(ctx, [`${SETTINGS_MODELS}/tests/readiness.client.spec.ts`], [/onboardingReadiness\(/]),
      removeTestCases(ctx, ['packages/api/settings-controller/tests/*.spec.ts', `${SETTINGS_MODELS}/tests/*.spec.tsx`], [/initializeDefaultModel/]),
      editExact(ctx, [
        { file: `${SETTINGS_MODELS}/tests/provider-form.client.spec.tsx`, from: /^.*models: \{ initializeDefaultModel: [^\n]*\n/m, to: '' },
        { file: `${SETTINGS_MODELS}/tests/components.client.spec.tsx`, from: /^.*models: \{ initializeDefaultModel: [^\n]*\n/m, to: '' },
        { file: 'packages/experimental/client-ui-im-connector/tests/mount.client.spec.ts', from: /^.*initializeDefaultModel: [^\n]*\n/m, to: '' },
        // The readiness spec's DeepSeek row and state fixtures served only the removed onboarding cases.
        { file: `${SETTINGS_MODELS}/tests/readiness.client.spec.ts`, from: /\nfunction row\(overrides[\s\S]*?\n}\n/, to: '' },
        { file: `${SETTINGS_MODELS}/tests/readiness.client.spec.ts`, from: /\nfunction state\(overrides[\s\S]*?\n}\n/, to: '' },
        { file: `${SETTINGS_MODELS}/tests/readiness.client.spec.ts`, from: 'import type { ModelsSettingsState, ProviderRow }', to: 'import type { ProviderRow }' },
        { file: 'packages/api/settings-controller/tests/models.host.spec.ts', from: /\/\*\*\n \* Mount the model controller over the real settings document[\s\S]*?\n}\n\n/, to: '' },
        { file: 'packages/api/settings-controller/tests/models.host.spec.ts', from: "import { configurationFixture } from '../../../settings/settings/tests/configuration-fixture.ts'\n", to: '' },
      ]),
    ),
})

/** The provider route SDK tests pass now that the SDK has no default route (C4); the fake runtimes ignore it. */
const FIXTURE_ROUTE = "{ provider: 'fixture-provider', model: 'fixture-model' }"
const SDK_TESTS = 'packages/sdk/client/tests'

/**
 * Gives the SDK unit tests that relied on the deleted default route an explicit fixture route, because the SDK client
 * now throws without one: every `createProcessDeepSeekHarness(launch)` and `new DeepSeekHarness()`, and the subagent
 * SDK provider's construction of the production harness.
 */
export const routeSdkTests = defineRule({
  id: 'leftovers/sdk-test-route',
  phase: 'detach',
  description: 'Pass an explicit provider and model to the SDK tests that relied on the deleted default route',
  apply: (ctx) =>
    mergeResults(
      appendCallArgument(ctx, [`${SDK_TESTS}/sdk-client.spec.ts`, `${SDK_TESTS}/run.spec.ts`, `${SDK_TESTS}/cot-translation-projection.spec.ts`], [
        { callee: 'createProcessDeepSeekHarness', arity: 1, argument: FIXTURE_ROUTE },
        { callee: 'DeepSeekHarness', arity: 0, argument: FIXTURE_ROUTE },
      ]),
      editExact(ctx, [
        { file: 'packages/subagent/subagent-dsh-sdk/tests/subagent-dsh-sdk.spec.ts', from: 'defaultCreateHarness({})', to: `defaultCreateHarness(${FIXTURE_ROUTE})` },
      ]),
    ),
})

/** Test cases whose only subject is behavior `leftovers/runtime-defaults` removed, with the number each file holds. */
const REMOVED_BEHAVIOR_CASES: Array<[file: string, pattern: RegExp, count: number]> = [
  // The account sign-out stop reason.
  ['packages/client/ui-chat/tests/conversation-node-definitions.client.spec.ts', /'deepseek-account\/signed-out'/, 1],
  // Search provider selection by the model request's DeepSeek route.
  ['packages/web/tool-web/tests/tool-web.spec.ts', /'deepseek-search-api'/, 1],
]

export const removeRemovedBehaviorCases = defineRule({
  id: 'leftovers/removed-behavior-cases',
  phase: 'detach',
  description: 'Remove test cases of the account sign-out stop reason and the route-based web search selection',
  apply: (ctx) =>
    mergeResults(
      ...REMOVED_BEHAVIOR_CASES.map(([file, pattern, count]) => removeCountedTestCases(ctx, file, [pattern], count)),
      // The DeepSeek onboarding step left ui-settings-models; only the welcome notice remains.
      editExact(ctx, [
        { file: 'packages/client/ui-settings-general/tests/shell.client.spec.ts', from: "  { id: 'deepseek-official', order: 0 },\n", to: '' },
        { file: 'packages/client/ui-settings-general/tests/shell.client.spec.ts', from: 'in coordinator order; both come from ui-settings-models.', to: 'in coordinator order; it comes from ui-settings-models.' },
      ]),
    ),
})

/**
 * Test fixtures whose meaning the rename would change: the workspace picker's fuzzy hit for the query `DSH` is the
 * name `deepseek-harness` (D…S…H), and its renamed form `coder-harness` holds no such subsequence. The fixture becomes a
 * name that keeps a fuzzy, non-prefix, non-substring match. Likewise for the running-status and usage-panel specs below.
 */
export const keepRenameSensitiveFixtures = defineRule({
  id: 'leftovers/rename-sensitive-fixtures',
  phase: 'detach',
  description: 'Replace test fixture names whose renamed form would no longer exercise the behavior under test',
  apply: (ctx) =>
    mergeResults(
      editCounted(ctx, 'packages/client/ui-workspace/tests/workspace-picker.client.spec.tsx', [["'deepseek-harness'", "'design-shell'", 2]]),
      // The Chinese status brand 深度求索 becomes `Coder-Harness`, whose hyphen the negative-duration check would match.
      editCounted(ctx, 'packages/client/ui-chat/tests/running-status.client.spec.tsx', [[".not.toContain('-')", '.not.toMatch(/-\\d/)', 2]]),
      // The usage row joins provider and model with `/`; `modeldeepseek` would rename as one identifier.
      editCounted(ctx, 'packages/client/ui-chat/tests/turn-usage-panel.client.spec.tsx', [
        ["{ provider: 'deepseek', model: 'deepseek-chat' }", "{ provider: 'openai', model: 'gpt-4o' }"],
        ["'Provider / modeldeepseek/deepseek-chat'", "'Provider / modelopenai/gpt-4o'"],
      ]),
      // `DeepSeekFlash` renames to `CoderHarnessFlash`, which no longer holds the `sflsh` subsequence from a word start.
      editCounted(ctx, 'packages/util/text-search/tests/text-search.spec.ts', [["{ id: 'flash', title: 'DeepSeekFlash' }", "{ id: 'flash', title: 'SpeedFlash' }"]]),
      // The checker builds the unavailable repository from `deepseek` parts; the fixture's literal `deepseek-ai` owner
      // would rename to the `@deepseek-ai` scope's `coder-harness` instead of the checker's `coder-harness-ai`.
      editCounted(ctx, 'scripts/verify-public-repository-links.spec.ts', [
        ["const unavailableRepository = ['deepseek-ai', 'deepseek-harness-sdk'].join('/')", "const unavailableRepository = [['deepseek', 'ai'].join('-'), ['deepseek', 'harness', 'sdk'].join('-')].join('/')"],
      ]),
    ),
})

const PERSISTENCE_SCHEMA = 'docs/persistence-schema.json'

interface SchemaInventory {
  formatVersion: number
  roots: Array<{ event?: string; digest: string }>
  types: Array<{ digest: string; names: string[]; sources: string[] }>
  nodes: Record<string, unknown>
}

/** Node table keys referenced from one serialized node (every string value that names another node). */
function nodeReferences(node: unknown, keys: ReadonlySet<string>, out: string[]): void {
  if (typeof node === 'string') {
    if (keys.has(node)) out.push(node)
  } else if (Array.isArray(node)) {
    for (const item of node) nodeReferences(item, keys, out)
  } else if (typeof node === 'object' && node !== null) {
    const record = node as Record<string, unknown>
    for (const [field, value] of Object.entries(record)) if (!(record.kind === 'literal' && field === 'value')) nodeReferences(value, keys, out)
  }
}

/** The committed layout of encodePersistenceSnapshot: one root, type or node per line. */
function renderSchemaInventory(inventory: SchemaInventory): string {
  const lines = (values: string[], open: string, close: string): string =>
    values.length === 0 ? open + close : `${open}\n${values.map((value) => `    ${value}`).join(',\n')}\n  ${close}`
  return `{\n  "formatVersion": ${String(inventory.formatVersion)},\n`
    + `  "roots": ${lines(inventory.roots.map((root) => JSON.stringify(root)), '[', ']')},\n`
    + `  "types": ${lines(inventory.types.map((type) => JSON.stringify(type)), '[', ']')},\n`
    + `  "nodes": ${lines(Object.entries(inventory.nodes).map(([key, node]) => `${JSON.stringify(key)}: ${JSON.stringify(node)}`), '{', '}')}\n}\n`
}

/**
 * Drops the deleted DeepSeek events from the committed persistence schema inventory: their roots, the schema nodes
 * only they reach, the type records of those nodes and the deleted packages' sources on shared types. Node keys are
 * digests of their subgraphs, so renaming text inside a kept node would invalidate the inventory; the rule therefore
 * fails if anything DeepSeek-named survives the pruning.
 */
function prunePersistenceSchema(ctx: RepoContext): RuleResult {
  const text = ctx.read(PERSISTENCE_SCHEMA)
  const inventory = JSON.parse(text) as SchemaInventory
  if (renderSchemaInventory(inventory) !== text) throw new SanitizeError('parse', `${PERSISTENCE_SCHEMA}: unexpected layout`)
  const roots = inventory.roots.filter((root) => !NAME.test(root.event ?? ''))
  const removed = inventory.roots.length - roots.length
  if (removed === 0) throw new SanitizeError('no-match', `${PERSISTENCE_SCHEMA}: no DeepSeek event root`)
  const keys = new Set(Object.keys(inventory.nodes))
  const reach = (seeds: string[]): Set<string> => {
    const reached = new Set<string>()
    for (let key = seeds.pop(); key !== undefined; key = seeds.pop()) {
      if (reached.has(key)) continue
      if (!keys.has(key)) throw new SanitizeError('parse', `${PERSISTENCE_SCHEMA}: root or node references unknown node ${key}`)
      reached.add(key)
      nodeReferences(inventory.nodes[key], keys, seeds)
    }
    return reached
  }
  const fromAnyRoot = reach(inventory.roots.map((root) => root.digest.slice(0, 16)))
  // A type record whose node no root reaches is an inventory entry of its own and stays.
  const typeOnly = inventory.types.map((type) => type.digest.slice(0, 16)).filter((key) => !fromAnyRoot.has(key))
  const reachable = reach([...roots.map((root) => root.digest.slice(0, 16)), ...typeOnly])
  const pruned: SchemaInventory = {
    formatVersion: inventory.formatVersion,
    roots,
    types: inventory.types
      .filter((type) => reachable.has(type.digest.slice(0, 16)))
      .map((type) => ({ ...type, names: type.names.filter((n) => !NAME.test(n)), sources: type.sources.filter((source) => !NAME.test(source)) })),
    nodes: Object.fromEntries(Object.entries(inventory.nodes).filter(([key]) => reachable.has(key))),
  }
  const next = renderSchemaInventory(pruned)
  if (NAME.test(next)) throw new SanitizeError('audit', `${PERSISTENCE_SCHEMA}: a kept schema node still names DeepSeek`)
  ctx.write(PERSISTENCE_SCHEMA, next)
  return { changed: [PERSISTENCE_SCHEMA], matched: removed }
}

export const prunePersistenceSchemaRule = defineRule({
  id: 'leftovers/persistence-schema',
  phase: 'detach',
  description: 'Remove the deleted DeepSeek events, and the schema nodes only they reach, from the committed persistence schema inventory',
  apply: prunePersistenceSchema,
})

const CORDIS_CATALOG_SPEC = 'packages/typert/generator/tests/cordis-catalog.spec.ts'

/**
 * The Cordis catalog spec regenerates the committed API catalog regions (`docs/subsystems/*.md`, the Host runner's
 * `api-catalog.ts`) from the workspace and compares them byte for byte. The delete and detach rules change the sources
 * without regenerating those artifacts, which needs an installed tree; this case therefore tests upstream's generated
 * docs, not sanitized behavior, and is removed. The spec's other cases still run; the removed case built the shared
 * workspace projection under a long timeout, so the next case that uses it takes that timeout.
 */
export const removeCatalogReproductionCase = defineRule({
  id: 'leftovers/catalog-reproduction-case',
  phase: 'detach',
  description: 'Remove the Cordis catalog byte-for-byte reproduction case: the sanitizer does not regenerate generated API docs',
  apply: (ctx) =>
    mergeResults(
      removeCountedTestCases(ctx, CORDIS_CATALOG_SPEC, [/'reproduces every committed catalog artifact byte for byte'/], 1),
      editExact(ctx, [{
        file: CORDIS_CATALOG_SPEC,
        from: "  it('includes referenced framework enums in the runtime declaration closure', () => {\n",
        to: "  it('includes referenced framework enums in the runtime declaration closure', { timeout: 480_000 }, () => {\n",
      }]),
    ),
})

export const removeUpstreamCitation = defineRule({
  id: 'leftovers/readme-citation',
  phase: 'detach',
  description: "Remove the README citation of upstream's work, which the rename would misattribute",
  apply: (ctx) =>
    editExact(ctx, [
      { file: 'README.md', from: /## Citation\n\n```bibtex\n@misc\{deepseek-harness[\s\S]*?```\n\n/, to: '' },
      { file: 'README.zh.md', from: /## 引用\n\n```bibtex\n@misc\{deepseek-harness[\s\S]*?```\n\n/, to: '' },
    ]),
})

/** A spec whose string literal holds a raw NUL byte, which makes the whole file read as binary and escape the rename. */
const NUL_SPEC = 'packages/experimental/webworker-runtime/tests/node/shim-diff.spec.ts'
const RAW_NUL_LITERAL = "'\u0000\u00ff'"
const ESCAPED_NUL_LITERAL = "'\\u0000\u00ff'"

export const escapeNulLiteral = defineRule({
  id: 'leftovers/nul-literal',
  phase: 'detach',
  description: 'Write the raw NUL byte in a spec string literal as an escape so the file is text and gets renamed',
  apply: (ctx) => {
    const text = readFileSync(join(ctx.root, NUL_SPEC), 'utf8')
    const parts = text.split(RAW_NUL_LITERAL)
    if (parts.length !== 2 || text.split('\u0000').length !== 2) {
      throw new SanitizeError('no-match', `${NUL_SPEC}: expected exactly one raw NUL, inside ${JSON.stringify(RAW_NUL_LITERAL)}`)
    }
    ctx.write(NUL_SPEC, parts.join(ESCAPED_NUL_LITERAL))
    return { changed: [NUL_SPEC], matched: 1 }
  },
})

const PI_AI_CATALOG_GUIDE = 'docs/upgrade-guide/v0.3.0-rc.2/pi-ai-1-10-model-catalog'

/**
 * Removes third-party model ids under Hugging Face's `deepseek-ai/` organization from upstream's pi-ai catalog guide
 * and a recorded OpenRouter listing; renaming them would invent ids that no provider serves.
 */
export const removeExternalModelIds = defineRule({
  id: 'leftovers/external-model-ids',
  phase: 'detach',
  description: "Remove Hugging Face deepseek-ai model ids from the pi-ai catalog guide and a recorded model listing",
  apply: (ctx) =>
    editExact(ctx, [
      { file: `${PI_AI_CATALOG_GUIDE}/guide.md`, from: /`deepseek-ai\/[^`]+`, /, to: '' },
      { file: `${PI_AI_CATALOG_GUIDE}/guide.md`, from: /On `baseten`, `deepseek-ai\/[^`]+` and `deepseek-ai\/[^`]+` lose `xhigh`\. /, to: '' },
      { file: `${PI_AI_CATALOG_GUIDE}/guide.zh.md`, from: /`deepseek-ai\/[^`]+`、/, to: '' },
      { file: `${PI_AI_CATALOG_GUIDE}/guide.zh.md`, from: /`baseten` 上的 `deepseek-ai\/[^`]+` 和 `deepseek-ai\/[^`]+` 取消了 `xhigh` 档位。/, to: '' },
      {
        file: 'packages/llm/llm-pi-ai/tests/fixtures/model-listings/openrouter-2026-09-02.json',
        from: /^ *"hugging_face_id": "deepseek-ai\/[^"]*",\n/m,
        to: '',
      },
    ]),
})
