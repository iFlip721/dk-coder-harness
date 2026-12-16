import { isMap, isScalar } from 'yaml'
import { deleteWorkspacePackages, removeDependency, removeTsconfigRefs } from '../src/helpers/json.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editExact } from '../src/helpers/text.ts'
import type { ExactEdit } from '../src/helpers/text.ts'
import { removeImportsOf, removeStringEntries, removeTestCases } from '../src/helpers/ts.ts'
import { editYaml, forEachRow } from '../src/helpers/yaml.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

/** Product and application sources whose imports of deleted packages are removed together with their usages. */
const SOURCES = ['packages/**/src/**/*.{ts,tsx}', 'apps/**/src/**/*.{ts,tsx}', 'scripts/*.ts']

/** Product-analytics calls whose receivers are augmented by the deleted analytics package. */
const ANALYTICS_CALLS = [/productAnalytics/, /trackProductEvent/]

/**
 * Repository gates, policy lists and aliases that name workspace packages or directories by string literal. Specs are
 * excluded: their literals are fixture data, and rule 60 deletes the specs that exist only for deleted packages.
 */
const POLICY_LISTS = ['scripts/*.ts', 'packages/util/official-bundles/src/*.ts', 'vitest*.config.ts']
const POLICY_LIST_IGNORE = ['**/*.spec.ts']

/** pnpm dependency patches for packages only the deleted Desktop app installed. */
const UNUSED_PATCHES = ['@electron/osx-sign@1.3.3', 'app-builder-lib@26.17.0']

const PI_AI = 'packages/llm/llm-pi-ai'
const PI_AI_DATA = `${PI_AI}/src/provider-data.generated.ts`
const PI_AI_GENERATOR = `${PI_AI}/scripts/gen-provider-data.ts`
const PROVIDER_DATA_TYPE = 'Record<BuiltinProvider, ProviderData>'
const PROVIDER_DATA_TYPE_WITHOUT_DEEPSEEK = "Record<Exclude<BuiltinProvider, 'deepseek'>, ProviderData>"

export const detachPackageReferences = defineRule({
  id: 'detach/package-references',
  phase: 'detach',
  description: 'Drop deleted packages from every package.json dependency section and tsconfig reference or path',
  // Safety net: deleteWorkspacePackages already detaches direct dependents, so this normally finds nothing.
  optional: true,
  apply: (ctx) =>
    mergeResults(removeDependency(ctx, [...ctx.deleted.names].sort()), removeTsconfigRefs(ctx, [...ctx.deleted.dirs].sort())),
})

export const detachPolicyLists = defineRule({
  id: 'detach/policy-lists',
  phase: 'detach',
  description: 'Remove deleted package names and directories from repository gate lists, official bundles and aliases',
  apply: (ctx) =>
    removeStringEntries(ctx, ctx.glob(POLICY_LISTS, POLICY_LIST_IGNORE), [...ctx.deleted.names, ...ctx.deleted.dirs].sort(), {
      subpaths: true,
    }),
})

export const detachSourceImports = defineRule({
  id: 'detach/source-imports',
  phase: 'detach',
  description: 'Remove imports of deleted packages and the statements that use them, including product-analytics calls',
  apply: (ctx) =>
    removeImportsOf(ctx, SOURCES, [...ctx.deleted.names].sort(), { removeCallsMatching: ANALYTICS_CALLS }),
})

export const detachUnusedPatches = defineRule({
  id: 'detach/unused-patches',
  phase: 'detach',
  description: 'Remove pnpm patches whose packages only the deleted Desktop app installed',
  apply: (ctx) => {
    const edited = editYaml(ctx, 'pnpm-workspace.yaml', (doc) => {
      const patches = doc.get('patchedDependencies', true)
      if (!isMap(patches)) return 0
      const before = patches.items.length
      patches.items = patches.items.filter((p) => !(isScalar(p.key) && UNUSED_PATCHES.includes(String(p.key.value))))
      return before - patches.items.length
    })
    const files = deletePaths(
      ctx,
      UNUSED_PATCHES.map((p) => `patches/${p.replace('/', '__')}.patch`),
    )
    return mergeResults(edited, files)
  },
})

export const detachFeedbackIdentity = defineRule({
  id: 'detach/feedback-anonymous-id',
  phase: 'detach',
  description: 'Drop the anonymous user id from the /feedback acknowledgement',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: 'packages/feedback/command-feedback/src/index.ts',
        from: "import { getOrCreateAnonymousUserId } from '@deepseek-ai/dsh-anonymous-user-id'\n",
        to: '',
      },
      {
        file: 'packages/feedback/command-feedback/src/index.ts',
        from: '\\nAnonymous user: ${getOrCreateAnonymousUserId()}.`',
        to: '`',
      },
      {
        file: 'packages/feedback/command-feedback/src/index.ts',
        from: ' * @returns an acknowledgement containing the receiving session and anonymous\n * user ids,',
        to: ' * @returns an acknowledgement containing the receiving session id,',
      },
    ]),
})

export const detachPiAiDeepSeek = defineRule({
  id: 'detach/pi-ai-deepseek',
  phase: 'detach',
  description: 'Remove the DeepSeek catalog provider from llm-pi-ai so it cannot be selected',
  apply: (ctx) =>
    editExact(ctx, [
      { file: PI_AI_DATA, from: /^ {2}'deepseek': \{[^\n]*\},\n/m, to: '' },
      { file: PI_AI_DATA, from: PROVIDER_DATA_TYPE, to: PROVIDER_DATA_TYPE_WITHOUT_DEEPSEEK },
      // The generator emits the type inside a single-quoted string literal.
      { file: PI_AI_GENERATOR, from: PROVIDER_DATA_TYPE, to: PROVIDER_DATA_TYPE_WITHOUT_DEEPSEEK.replace(/'/g, "\\'") },
      {
        file: PI_AI_GENERATOR,
        from: '    ...getBuiltinProviders().filter(id => !built.has(id)).map(catalogOnlyProvider),\n  ]\n',
        to: "    ...getBuiltinProviders().filter(id => !built.has(id)).map(catalogOnlyProvider),\n  ].filter(provider => provider.id !== 'deepseek')\n",
      },
      {
        file: `${PI_AI}/src/catalog.ts`,
        from: 'builtinProviders().filter(servesChat)',
        to: "builtinProviders().filter(provider => provider.id !== 'deepseek' && servesChat(provider))",
      },
    ]),
})

export const detachSdkServerFallback = defineRule({
  id: 'detach/sdk-server-fallback',
  phase: 'detach',
  description: 'Remove the SDK server fallback that mounted the deleted DeepSeek provider for an unknown provider route',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: 'packages/sdk/server/src/server.ts',
        from: /^ {4}if \(!this\.hasAdapterFor\(provider\)\) \{\n[\s\S]*?\n {4}\}\n {4}\/\/ Adapter presence was read from this service above; a successful fallback mount also requires it\.\n/m,
        to: '    if (!this.hasAdapterFor(provider)) throw new Error(`no adapter registered for provider "${provider}"`)\n',
      },
    ]),
})

const COMPILE_STEPS = 'scripts/compile-referenced-projects.ts'

export const detachDesktopBuildStep = defineRule({
  id: 'detach/desktop-build-step',
  phase: 'detach',
  description: 'Remove the deleted Desktop bundle step from the artifact build and its spec',
  apply: (ctx) =>
    editExact(ctx, [
      { file: COMPILE_STEPS, from: " | 'desktop-bundle'", to: '' },
      {
        file: COMPILE_STEPS,
        from: "    pnpmStep('desktop-bundle', 'Desktop bundle', ['--filter', '@deepseek-ai/dsh-desktop', 'run', 'bundle'], ['host-bundle']),\n    compilerStep(root, compiler, 'client', mode, ['desktop-bundle']),\n",
        to: "    compilerStep(root, compiler, 'client', mode, ['host-bundle']),\n",
      },
      {
        file: 'scripts/compile-referenced-projects.spec.ts',
        from: /^ *\['--filter', '@deepseek-ai\/dsh-desktop', 'run', 'bundle'\],\n/m,
        to: '',
      },
      {
        file: 'scripts/compile-referenced-projects.spec.ts',
        from: "it('stops after a failed Host bundler before Desktop and Client builds'",
        to: "it('stops after a failed Host bundler before Client builds'",
      },
    ]),
})

const OPTIONAL_BUNDLES_SPEC = 'scripts/optional-bundles.spec.ts'

export const detachDesktopBundleSpec = defineRule({
  id: 'detach/optional-bundles-desktop-spec',
  phase: 'detach',
  description: 'Reduce the optional bundle spec to the Web profile: drop its Desktop profile cases and Desktop imports',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: OPTIONAL_BUNDLES_SPEC,
        from: /\ndescribe\('Desktop remote configuration delivery', \(\) => \{\n[\s\S]*?\n\}\)\n/,
        to: '',
      },
      { file: OPTIONAL_BUNDLES_SPEC, from: "import { createPluginProfile } from '../apps/desktop/src/project-manager.ts'\n", to: '' },
      { file: OPTIONAL_BUNDLES_SPEC, from: "['packages/*/*/package.json', 'apps/desktop-host/package.json']", to: "['packages/*/*/package.json']" },
      { file: OPTIONAL_BUNDLES_SPEC, from: "surface: 'web' | 'desktop'", to: "surface: 'web'" },
      { file: OPTIONAL_BUNDLES_SPEC, from: "  if (surface === 'desktop') createPluginProfile(directory)\n  else initProfile(", to: '  initProfile(' },
      { file: OPTIONAL_BUNDLES_SPEC, from: "['web', 'desktop'] as const", to: "['web'] as const" },
    ]),
})

const BUILD_SCRIPT = 'scripts/build.ts'

export const detachDocsStaging = defineRule({
  id: 'detach/docs-staging',
  phase: 'detach',
  description: 'Stop staging published docs into the CLI package: the page list came from the deleted website',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, [
        { file: BUILD_SCRIPT, from: "import { stagePublishedDshDocs } from './stage-dsh-docs.ts'\n", to: '' },
        { file: BUILD_SCRIPT, from: /^ {2}if \(stageDshDocs\) \{\n[\s\S]*?\n {2}\}\n/m, to: '' },
        { file: BUILD_SCRIPT, from: 'const { scope, profile, serial, stageDshDocs, crossCheck } =', to: 'const { scope, profile, serial, crossCheck } =' },
        { file: 'package.json', from: ' --stage-dsh-docs"', to: '"' },
      ]),
      deletePaths(ctx, ['scripts/stage-dsh-docs.ts', 'scripts/stage-dsh-docs.spec.ts']),
    ),
})

const TRANSLATOR = 'packages/experimental/translator/src'
const COT_TRANSLATION = 'packages/experimental/client-ui-cot-translation/src'

export const detachPaidTranslation = defineRule({
  id: 'detach/paid-translation',
  phase: 'detach',
  description: 'Reduce the translator and its settings UI to the anonymous Google and Bing providers (the paid DeepSeek routes were deleted)',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: `${TRANSLATOR}/types.ts`,
        from: "/** Explicit native DeepSeek credential route selected for paid translation. */\nexport type PaidTranslationProvider = 'deepseek-account' | 'deepseek-official'\n\n",
        to: '',
      },
      {
        file: `${TRANSLATOR}/types.ts`,
        from: '/** Explicit anonymous endpoint or native paid model route. */\nexport type TranslationProvider = AnonymousTranslationProvider | PaidTranslationProvider\n',
        to: '/** Explicit anonymous endpoint. */\nexport type TranslationProvider = AnonymousTranslationProvider\n',
      },
      { file: `${TRANSLATOR}/types.ts`, from: /\/\*\* Fully resolved native request [^\n]*\nexport interface PaidTranslationSpec [\s\S]*?\n\}\n\n/, to: '' },
      {
        file: `${TRANSLATOR}/types.ts`,
        from: 'export type TranslationSpec = AnonymousTranslationSpec | PaidTranslationSpec\n',
        to: 'export type TranslationSpec = AnonymousTranslationSpec\n',
      },
      {
        file: `${TRANSLATOR}/index.ts`,
        from: '/** Routing and bounds for anonymous requests and independent native model translation. */',
        to: '/** Routing and bounds for anonymous translation requests. */',
      },
      { file: `${TRANSLATOR}/index.ts`, from: /\n {2}\/\*\* Deadline for native admission [^\n]*\n {2}deepseekTimeoutMs: number\n {2}\/\*\* [^\n]*\n {2}deepseekMaxOutputTokens: number/, to: '' },
      {
        file: `${TRANSLATOR}/index.ts`,
        from: "z.union(['google', 'bing', 'deepseek-account', 'deepseek-official'] as const)",
        to: "z.union(['google', 'bing'] as const)",
      },
      { file: `${TRANSLATOR}/index.ts`, from: /\n {4}deepseekTimeoutMs: z\.[^\n]*\n {4}deepseekMaxOutputTokens: z\.[^\n]*/, to: '' },
      {
        file: `${TRANSLATOR}/index.ts`,
        from: '    const combined = this.signal(signal)\n    const task = Promise.resolve().then(() => availablePaidProviders(this.ctx, this.config, combined, (work) => { this.track(work) }))\n    this.track(task)\n    return task\n',
        to: "    this.signal(signal)\n    return ['bing', 'google']\n",
      },
      {
        file: `${TRANSLATOR}/index.ts`,
        from: '   * @returns anonymous choices followed by eligible explicitly selected paid routes.',
        to: '   * @returns the anonymous choices.',
      },
      { file: `${TRANSLATOR}/index.ts`, from: /\n {6}case 'deepseek-account':\n {6}case 'deepseek-official': \{\n[\s\S]*?\n {6}\}/, to: '' },
      { file: `${TRANSLATOR}/index.ts`, from: /\n {8}case 'deepseek-account':\n {8}case 'deepseek-official':\n {10}return translateWithDeepSeek\([^\n]*/, to: '' },
      {
        file: `${TRANSLATOR}/index.ts`,
        from: '      targetLanguage: spec.targetLanguage }\n    const inSession',
        to: '      targetLanguage: spec.targetLanguage, recipe: anonymousRecipe(spec.provider, this.config) }\n    const inSession',
      },
      { file: `${TRANSLATOR}/index.ts`, from: /\n {8}case 'deepseek-account':\n {8}case 'deepseek-official': return inSession\(spec\.sessionId\)/, to: '' },
      // With one spec variant left, narrowing `provider` no longer narrows the spec itself.
      { file: `${TRANSLATOR}/index.ts`, from: 'default: return assertNever(spec)\n', to: 'default: return assertNever(spec.provider)\n' },
      { file: `${COT_TRANSLATION}/preferences.ts`, from: "'bing', 'google', 'deepseek-account', 'deepseek-official',", to: "'bing', 'google'," },
      { file: `${COT_TRANSLATION}/client/TranslationSettings.tsx`, from: /\n {4}case 'deepseek-account': return [^\n]*\n {4}case 'deepseek-official': return [^\n]*/, to: '' },
      { file: `${COT_TRANSLATION}/client/TranslationSettings.tsx`, from: /\n {2}const paid = state\.provider\.text === 'deepseek-account'[^\n]*/, to: '' },
      { file: `${COT_TRANSLATION}/client/TranslationSettings.tsx`, from: "t(paid ? 'paidNotice' : 'anonymousNotice')", to: "t('anonymousNotice')" },
      { file: `${COT_TRANSLATION}/client/mount.ts`, from: /\n {4}ctx\.remote\.\$on\('deepseek-account\/[^\n]*/, to: '' },
    ]),
})

export const detachAcpDefaultModel = defineRule({
  id: 'detach/acp-default-model',
  phase: 'detach',
  description: 'Remove the DeepSeek provider and model from the ACP app row (bring your own provider, no default model)',
  apply: (ctx) =>
    editYaml(ctx, 'packages/bundle/acp-app/cordis.patch.yml', (doc) => {
      let count = 0
      forEachRow(doc, (row) => {
        if (row.get('id') !== 'acp') return
        const config = row.get('config', true)
        if (!isMap(config)) return
        for (const key of ['provider', 'model']) if (config.delete(key)) count++
        if (config.items.length === 0) row.delete('config')
      })
      return count
    }),
})

export const deleteReadAloudBundle = defineRule({
  id: 'detach/read-aloud-bundle',
  phase: 'detach',
  description: 'Delete the read-aloud bundle: its only speech provider and its UI were DeepSeek packages',
  apply: (ctx) => deleteWorkspacePackages(ctx, ['packages/experimental/read-aloud-bundle']),
})

export const detachAccountEvents = defineRule({
  id: 'detach/account-events',
  phase: 'detach',
  description: 'Stop forwarding the deleted DeepSeek account events to Remote clients',
  apply: (ctx) =>
    editExact(ctx, [
      { file: 'packages/api/remotes/src/remote-events.ts', from: /^ {2}\{ event: 'deepseek-account\/[^\n]*\n/m, to: '' },
    ]),
})

const MODELS_SETTINGS = 'packages/client/ui-settings-models/src/client'

export const detachDeepSeekOnboarding = defineRule({
  id: 'detach/deepseek-onboarding',
  phase: 'detach',
  description: 'Remove the first-run dialog that asked for the deleted official DeepSeek credential',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, [
        {
          file: `${MODELS_SETTINGS}/index.ts`,
          from: "import { DeepSeekOnboardingDialog } from './DeepSeekOnboardingDialog.tsx'\nimport type { DeepSeekOnboardingInjected } from './DeepSeekOnboardingDialog.tsx'\n",
          to: '',
        },
        { file: `${MODELS_SETTINGS}/index.ts`, from: /^ {2}const deepSeekOnboardingInjected = [\s\S]*?\n {2}\}\)\n/m, to: '' },
        // The credential-onboarding choice only decided whether that dialog opened on its own.
        { file: `${MODELS_SETTINGS}/index.ts`, from: /^ {2}\/\/ Whether the official-DeepSeek step opens on its own[^\n]*\n {2}const automatic: ObservableSnapshot<boolean> = \{\n[\s\S]*?\n {2}\}\n/m, to: '' },
        { file: `${MODELS_SETTINGS}/index.ts`, from: /\n\/\*\* Credential-onboarding choice while the Host sends none[^\n]*\nconst ABSENT_CREDENTIAL_ONBOARDING = true\n/, to: '' },
        { file: `${MODELS_SETTINGS}/index.ts`, from: "import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'\n", to: '' },
        {
          file: `${MODELS_SETTINGS}/index.ts`,
          from: ' * @param config - Host-synced credential-onboarding choice, followed live until the official-DeepSeek step mounts.\n */\nexport function apply(ctx: ClientContext, config: SyncedConfig<ModelsConfig>): void {',
          to: ' * @param _config - Host-synced Models configuration; no Client behavior reads it.\n */\nexport function apply(ctx: ClientContext, _config: SyncedConfig<ModelsConfig>): void {',
        },
        {
          file: `${MODELS_SETTINGS}/index.ts`,
          from: /^ {2}ctx\.slots\.inject\('settings\.onboarding', \(\) => ctx\.slots\.register\(\{\n {4}name: 'settings\.onboarding',\n {4}id: 'deepseek-official',\n[\s\S]*?\}, DeepSeekOnboardingDialog\)\)\n/m,
          to: '',
        },
      ]),
      deletePaths(ctx, [`${MODELS_SETTINGS}/DeepSeekOnboardingDialog.tsx`, `${MODELS_SETTINGS}/DeepSeekOnboardingDialog.module.css`]),
    ),
})

const CLIENT = 'packages/client'
const SIDEBAR = `${CLIENT}/ui-sidebar/src/client`
const MODEL_DIRECTORY = `${CLIENT}/ui-model-selection/src/client`
const PLUGIN_MANAGER_STORE = `${CLIENT}/ui-plugin-manager/src/client/manager-store.ts`

/**
 * Removes what `detach/source-imports` leaves of the product-analytics plumbing: analytics-only helpers, callback
 * parameters and locals that only fed the deleted events, and the sidebar's click-tracking prop.
 */
/**
 * Analytics assertion lines inside sidebar-root cases whose subject is routing, toggling or version copying; with them
 * removed, rule 60's analytics filter only deletes the cases that exist to assert New Session click reports.
 */
function sidebarRootAnalyticsLines(file: string): ExactEdit[] {
  return [
    {
      file,
      from: "    // Expanded, both the wordmark and the capsule start a session and report a sidebar New Session click first.\n",
      to: '    // Expanded, both the wordmark and the capsule start a session.\n',
    },
    {
      file,
      from: "    expect(b.trackEntryClick.mock.calls).toEqual([\n      [{ menu_name: 'new_session', position: 'sidebar' }],\n      [{ menu_name: 'new_session', position: 'sidebar' }],\n    ])\n    expect(b.trackEntryClick.mock.invocationCallOrder[0]).toBeLessThan(b.startSession.mock.invocationCallOrder[0]!)\n",
      to: '',
    },
    { file, from: '    expect(b.trackEntryClick).toHaveBeenCalledTimes(2)\n', to: '' },
    { file, from: '    // Copying the version is not a New Session click.\n    expect(trackEntryClick).not.toHaveBeenCalled()\n', to: '' },
    { file, from: '    // The rest of the brand button still starts and reports a session.\n', to: '    // The rest of the brand button still starts a session.\n' },
    { file, from: "      expect(trackEntryClick).toHaveBeenCalledExactlyOnceWith({ menu_name: 'new_session', position: 'sidebar' })\n", to: '' },
    { file, from: "  expect(shell.trackEntryClick).toHaveBeenCalledExactlyOnceWith({ menu_name: 'new_session', position: 'sidebar' })\n", to: '' },
    { file, from: 'startSession, trackEntryClick,\n', to: 'startSession,\n' },
    { file, from: '  expect(trackEntryClick).not.toHaveBeenCalled()\n', to: '' },
    {
      file,
      from: "  // The window-chrome New Session control reports a titlebar click before starting the Session.\n  expect(trackEntryClick).toHaveBeenCalledExactlyOnceWith({ menu_name: 'new_session', position: 'titlebar' })\n  expect(trackEntryClick.mock.invocationCallOrder[0]).toBeLessThan(startSession.mock.invocationCallOrder[0]!)\n",
      to: '',
    },
  ]
}

export const detachAnalyticsResidue = defineRule({
  id: 'detach/analytics-residue',
  phase: 'detach',
  description: 'Remove analytics-only helpers, parameters and props left after the product-analytics calls were removed',
  apply: (ctx) =>
    mergeResults(
      removeImportsOf(ctx, [PLUGIN_MANAGER_STORE], [], {
        removeCallsMatching: [/this\.(?:trackToggle|finishAnalytics)\(/, /this\.analyticsAttempt = /],
      }),
      deletePaths(ctx, [
        // Only the install-attempt analytics event used the redacted install input.
        `${CLIENT}/ui-plugin-manager/src/client/sanitize-install-input.ts`,
        `${CLIENT}/ui-conversation/src/client/input/submission-analytics.ts`,
        `${CLIENT}/ui-agent-preset/src/client/analytics.ts`,
      ]),
      editExact(ctx, [
        // Message submissions were observed only to report them.
        { file: `${CLIENT}/ui-conversation/src/client/input/hub.ts`, from: "import { reportMessageSubmission } from './submission-analytics.ts'\n", to: '' },
        { file: `${CLIENT}/ui-conversation/src/client/input/hub.ts`, from: /^ {6}messageSubmitted: \(submission\) => \{ reportMessageSubmission\([^\n]*\n/m, to: '' },
        // Agent preset switches.
        { file: `${CLIENT}/ui-agent-preset/src/client/index.ts`, from: "import { analyticsMode } from './analytics.ts'\n", to: '' },
        {
          file: `${CLIENT}/ui-agent-preset/src/client/index.ts`,
          from: /^ {10}const state = seat\.store\.getSnapshot\(\)\n {10}const from = analyticsMode[\s\S]*?\n {10}if \(accepted && from !== undefined[^\n]*\n {10}\}\n/m,
          to: '          const outcome = await seat.select(id)\n',
        },
        // Session forks: the creation callback only reported the fork.
        { file: `${CLIENT}/ui-workspace/src/client/index.ts`, from: /\(childId\) => \{\n\s*\}, \{ allowMigration: false \}\)/, to: '() => {}, { allowMigration: false })' },
        { file: `${CLIENT}/ui-chat/src/client/apply.ts`, from: /^ {12}const turn = \[\.\.\.chat\.getSnapshot[^\n]*\n {12}const messageId = [^\n]*\n/m, to: '' },
        { file: `${CLIENT}/ui-chat/src/client/apply.ts`, from: /\(childId\) => \{\n\s*\}, \{ atSeq: seq \}\)/, to: '() => {}, { atSeq: seq })' },
        // Developer-tools toggle.
        {
          file: `${CLIENT}/ui-settings-general/src/client/index.ts`,
          from: /^ {8}const settings = ctx\.configForms\.get<\{ enabled: boolean \}>\('ui-settings'\)\n[\s\S]*?\n {8}await ctx\.configForms\.developerTools\.setEnabled\(enabled\)\n {8}if \(previous !== undefined[^\n]*\n {8}\}\n/m,
          to: '        await ctx.configForms.developerTools.setEnabled(enabled)\n',
        },
        // Model switches.
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: /^ {3}\* @param isBlank - [^\n]*\n {3}\* @param track - [^\n]*\n/m, to: '' },
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: /^ {4}private readonly isBlank: \(\) => boolean,\n {4}private readonly track\?: TrackProductEvent,\n/m, to: '' },
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: /^ {4}const previous = this\.store\.getSnapshot\(\)\.current\n {4}const previousEffort = [^\n]*\n {4}const nextEffort = [^\n]*\n/m, to: '' },
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: /^ {4}if \(previous !== null\) \{\n[\s\S]*?this\.track\?\.[\s\S]*?\n {4}\}\n/m, to: '' },
        { file: `${MODEL_DIRECTORY}/service.ts`, from: /^ {6}\(\) => binding\.session\.getSnapshot\(\)\.blank,\n {6}\(name, attributes\) => this\.ctx\.get\('productAnalytics'\)[^\n]*\n/m, to: '' },
        // Plugin manager: the analytics calls and attempt bookkeeping are removed above.
        { file: PLUGIN_MANAGER_STORE, from: /^ {2}private analyticsAttempt: [^\n]*\n/m, to: '' },
        { file: PLUGIN_MANAGER_STORE, from: /^ *if \(this\.ctx\.get\('productAnalytics'\)\?\.enabled\) \{\n *\}\n/m, to: '' },
        { file: PLUGIN_MANAGER_STORE, from: /^ {2}private trackToggle\([\s\S]*?\n {2}\}\n\n {2}private finishAnalytics\([\s\S]*?\n {2}\}\n\n/m, to: '' },
        { file: PLUGIN_MANAGER_STORE, from: "import { sanitizeInstallInput } from './sanitize-install-input.ts'\n", to: '' },
        { file: `${CLIENT}/ui-chat/src/client/apply.ts`, from: /^ {8}const chat = chatSource\(binding\)\n(?= {8}return \{\n {10}\.\.\.nodeSources\(binding\),)/m, to: '' },
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: /^ {3}\* @param sessionId - the owning session\.\n/m, to: '' },
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: /^ {4}private readonly sessionId: SessionId,\n/m, to: '' },
        { file: `${MODEL_DIRECTORY}/directory.ts`, from: "import type { SessionId } from '@deepseek-ai/dsh-api-remotes/client'\n", to: '' },
        { file: `${MODEL_DIRECTORY}/service.ts`, from: /^ {6}sessionId,\n(?= {6}\(\) => sessions\.subagentAddress)/m, to: '' },
        // Sidebar click tracking.
        { file: `${SIDEBAR}/index.ts`, from: /^ {4}trackEntryClick: [^\n]*\n/m, to: '' },
        { file: `${SIDEBAR}/HeaderLeadingControls.tsx`, from: 'trackEntryClick, ', to: '' },
        { file: `${SIDEBAR}/HeaderLeadingControls.tsx`, from: /^ *trackEntryClick\(\{[^\n]*\}\)\n/m, to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: /^ *(?:if \(entry !== undefined\) )?trackEntryClick\(\{[^\n]*\}\)\n/gm, to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: /^ *trackEntryClick(?:=\{trackEntryClick\})?,?\n/gm, to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: /^ {2}& Pick<InjectFace<SidebarRootInjected>, 'trackEntryClick'>\n/m, to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: " | 'trackEntryClick'", to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: /trackEntryClick, /g, to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: ', trackEntryClick]', to: ']' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: /^ *const entry = officialEntry\(id\)\n/gm, to: '' },
        { file: `${CLIENT}/ui-sidebar/tests/pointer-scrollbars.client.spec.tsx`, from: ' trackEntryClick={vi.fn()}', to: '' },
        { file: `${CLIENT}/ui-sidebar/tests/sidebar-root.client.spec.tsx`, from: ' trackEntryClick: vi.fn(),', to: '' },
        // Cases that only pass the prop keep their brand, build and routing coverage; analytics assertions still match rule 60.
        { file: `${CLIENT}/ui-sidebar/tests/sidebar-root.client.spec.tsx`, from: ' trackEntryClick={vi.fn()}', to: '' },
        // Mixed cases keep their routing, toggle and version-copy assertions without the analytics lines.
        ...sidebarRootAnalyticsLines(`${CLIENT}/ui-sidebar/tests/sidebar-root.client.spec.tsx`),
        { file: `${CLIENT}/ui-sidebar/tests/sidebar-root.client.spec.tsx`, from: /^ *const trackEntryClick = vi\.fn<[^\n]*\n/m, to: '' },
        { file: `${CLIENT}/ui-sidebar/tests/sidebar-root.client.spec.tsx`, from: ' trackEntryClick={trackEntryClick}', to: '' },
        { file: `${CLIENT}/ui-sidebar/tests/sidebar-root.client.spec.tsx`, from: /^ {4}trackEntryClick,\n/m, to: '' },
        { file: `${SIDEBAR}/SidebarRoot.tsx`, from: /\/\*\* Analytics category of an official panel[^\n]*\nfunction officialEntry\([\s\S]*?\n\}\n\n/, to: '' },
      ]),
    ),
})

export const detachDeepSeekSettingsLinks = defineRule({
  id: 'detach/deepseek-settings-links',
  phase: 'detach',
  description: 'Remove the uses of the DeepSeek guide-link and base-URL locale keys that rule 40 deleted',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: `${CLIENT}/ui-settings-web-search/src/client/WebSearchCard.tsx`,
        from: /hint=\{search\.kind === 'deepseek' \|\| searchAuto\n\s*\? <a [^\n]*t\('searchGuideUrl'\)[^\n]*\n\s*: (search\.kind === 'plugin' \? t\('pluginProviderHint'\) : undefined)\} \/>/,
        to: "hint={search.kind === 'plugin' ? t('pluginProviderHint') : undefined} />",
      },
      // The case asserts only the removed guide link.
      { file: `${CLIENT}/ui-settings-web-search/tests/card.client.spec.tsx`, from: /^ {2}it\('shows the DeepSeek search guide after [\s\S]*?\n {2}\}\)\n\n/m, to: '' },
      { file: `${CLIENT}/ui-settings-web-search/tests/card.client.spec.tsx`, from: /^ {4}expect\(screen\.getByRole\('link', \{ name: en\.searchGuide \}\)\.getAttribute\('href'\)\)\.toBe\(en\.searchGuideUrl\)\n/m, to: '' },
      {
        file: `${CLIENT}/ui-settings-models/src/client/ProviderEditor.tsx`,
        from: /placeholder=\{family === 'deepseek'\n\s*\? t\('deepSeekBaseUrl'\)\n\s*: /,
        to: 'placeholder={',
      },
    ]),
})

export const detachLiveshareAnalyticsEndpoints = defineRule({
  id: 'detach/liveshare-analytics-endpoints',
  phase: 'detach',
  description: 'Remove the deleted product-analytics and account Remote endpoints from the liveshare endpoint classification and viewer policy',
  apply: (ctx) =>
    editExact(ctx, [
      { file: 'packages/experimental/liveshare/src/endpoint-classification.ts', from: /^ {2}'(?:productAnalytics|account)\/[^\n]*\n/gm, to: '' },
      { file: 'packages/experimental/liveshare/src/host/viewer-access-policy.ts', from: /^ {4}'productAnalytics\/[^\n]*\n/gm, to: '' },
      {
        file: 'packages/experimental/liveshare/tests/viewer-access-policy.spec.ts',
        from: "  'productAnalytics/enabled', 'productAnalytics/report', 'productAnalytics/watchPolicy',\n",
        to: '',
      },
    ]),
})

/**
 * The deleted Desktop host config was the only Host-aggregate project reference to these client projects, which the
 * Web e2e tests import (`ui-file-actions` reaches `ui-primitives`). Without them the aggregate program rejects the
 * imported files as unlisted (TS6307).
 */
const HOST_AGGREGATE_REFERENCES = ['./packages/client/shortcuts/tsconfig.host.json', './packages/client/ui-file-actions']

export const detachHostAggregateReferences = defineRule({
  id: 'detach/host-aggregate-references',
  phase: 'detach',
  description: 'Reference from the root Host config the client projects that only the Desktop host config referenced',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: 'tsconfig.host.json',
        from: '    { "path": "./packages/client/ui-sidebar-browser/tsconfig.host.json" },\n',
        to: `    { "path": "./packages/client/ui-sidebar-browser/tsconfig.host.json" },\n${HOST_AGGREGATE_REFERENCES.map((path) => `    { "path": "${path}" },\n`).join('')}`,
      },
    ]),
})

/** The npm publisher verified the CUA helper tarballs with the macOS and Windows helper pipeline built on Desktop signing. */
const RELEASE_PUBLISH = 'scripts/release/publish.ts'

/**
 * Removes the CUA helper tarball checks from the npm publisher. Release integrity changes: publication no longer
 * requires exactly one `@deepseek-ai/dsh-cua-windows` package built from the checked-out commit, and no longer checks
 * the `@deepseek-ai/dsh-cua-macos` helper payload against the CUA source digest. Both checks depended on
 * `scripts/cua-helper`, whose build and signing reuse the deleted Desktop packaging scripts.
 */
export const detachReleaseHelperVerification = defineRule({
  id: 'detach/release-helper-verification',
  phase: 'detach',
  description:
    'Remove the CUA helper tarball verification (Windows provider commit check, macOS payload digest check) from the npm publisher; it depended on the deleted Desktop signing scripts',
  apply: (ctx) => ({
    ...editExact(ctx, [
      { file: RELEASE_PUBLISH, from: /^import \{ [^}]+ \} from '\.\.\/cua-helper\/[^']+'\n/gm, to: '' },
      // `capture` read the release commit only for the Windows helper check.
      { file: RELEASE_PUBLISH, from: /(?<=^import \{[^}\n]*)\bcapture, (?=[^}\n]*\} from '\.\/process\.ts')/m, to: '' },
      {
        file: RELEASE_PUBLISH,
        from: /^ {2}const root = resolve\(import\.meta\.dirname, '\.\.\/\.\.'\)\n {2}if \(family\.id === 'dsh'\) \{\n[\s\S]*?\n {2}for \(const member of order\) \{\n {4}if \(member\.name !== '@deepseek-ai\/dsh-cua-macos'\) continue\n[^\n]*\n {2}\}\n/m,
        to: '',
      },
      { file: RELEASE_PUBLISH, from: ' * DSH publication requires one Windows CUA provider built from the checked-out commit.\n', to: '' },
    ]),
    notes: ['npm publication no longer verifies the CUA helper tarballs (Windows provider commit, macOS payload source digest)'],
  }),
})

const RUN_GATES = 'scripts/run-gates.ts'
const RUN_GATES_SPEC = 'scripts/run-gates.spec.ts'

/**
 * Removes the gates for deleted apps from the gate runner: the Electron binary install (`electron-install`, run through
 * the deleted Desktop package) and the documentation-site gates (`docs-site-build`, `windows-site`,
 * `docs-site-projection`), whose `docs:build` scripts and specs belonged to the deleted website. The spec loses only the
 * cases about those gates.
 */
export const detachDeletedAppGates = defineRule({
  id: 'detach/deleted-app-gates',
  phase: 'detach',
  description: 'Remove the Electron install and documentation-site gates for the deleted Desktop app and website from run-gates',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, [
        // Electron install.
        { file: RUN_GATES, from: /^\/\/ Native Electron fixtures need the locked binary[\s\S]*?\nfunction electronInstallGate\(\): Gate \{\n[\s\S]*?\n\}\n\n/m, to: '' },
        { file: RUN_GATES, from: /^ {4}electronInstallGate\(\),\n/m, to: '' },
        { file: RUN_GATES, from: "builtBinSmokeGate(['build', 'electron-install'])", to: 'builtBinSmokeGate()' },
        { file: RUN_GATES, from: /^ {2}const electron = [^\n]*electronInstallGate\(\)[^\n]*\n/gm, to: '' },
        { file: RUN_GATES, from: /^ {4}\.\.\.electron,\n/gm, to: '' },
        { file: RUN_GATES, from: "needs: ['native-system', ...electron.map(gate => gate.id)]", to: "needs: ['native-system']" },
        { file: RUN_GATES, from: 'function coverageGates(platform: NodeJS.Platform = process.platform): Gate[] {', to: 'function coverageGates(): Gate[] {' },
        { file: RUN_GATES, from: "coverageGates('win32').map(gate => gate.id === 'electron-install' ? gate : {", to: 'coverageGates().map(gate => ({' },
        { file: RUN_GATES, from: "    needs: [...new Set(['build', ...(gate.needs ?? [])])],\n  })\n", to: "    needs: [...new Set(['build', ...(gate.needs ?? [])])],\n  }))\n" },
        { file: RUN_GATES, from: / Native Windows shards provision the\n\/\/ Electron binary their instrumented suites load\./, to: '' },
        // Documentation site.
        { file: RUN_GATES, from: /^ {4}pnpmScript\('windows-site', 'docs:build', \{ label: 'production site' \}\),\n/gm, to: '' },
        {
          file: RUN_GATES,
          from: "    // Coverage owns Electron preparation. The required production site replaces\n    // the MPA build, which writes to the same output directory.\n    .filter(gate => gate.id !== 'build' && gate.id !== 'docs-site-build' && gate.id !== 'electron-install')\n",
          to: "    .filter(gate => gate.id !== 'build')\n",
        },
        { file: RUN_GATES, from: "        ...(gate.after ?? []).map(id => id === 'docs-site-build' ? 'windows-site' : id),\n", to: '        ...gate.after ?? [],\n' },
        { file: RUN_GATES, from: /^ {6}docsBuildScript: 'docs:build:mpa',\n/m, to: '' },
        { file: RUN_GATES, from: /^ {2}docsBuildScript\?: 'docs:build' \| 'docs:build:mpa'\n/m, to: '' },
        { file: RUN_GATES, from: '    // Stable FIFO starts the longest leaves first; only docs-site-build writes website/.generated.\n', to: '    // Stable FIFO starts the longest leaves first.\n' },
        { file: RUN_GATES, from: /^ {4}pnpmScript\('docs-site-build', [^\n]*\n/m, to: '' },
        { file: RUN_GATES, from: /^ {4}pnpmExec\('docs-site-projection', \[\n[\s\S]*?\n {4}\}\),\n/m, to: '' },
        // Spec: the doc-sync ordering case names the removed leaf; other cases about these gates are removed below.
        { file: RUN_GATES_SPEC, from: "'doc-typecheck', 'docs-site-build', 'doc-graphs',", to: "'doc-typecheck', 'doc-graphs'," },
        { file: RUN_GATES_SPEC, from: "      'cordis-catalog', 'cordis-inspect-catalog', 'workflow-guest', 'mermaid', 'translation-pairing',\n", to: "      'cordis-catalog', 'cordis-inspect-catalog', 'workflow-guest', 'mermaid', 'translation-pairing', 'markdown-wrap',\n" },
        { file: RUN_GATES_SPEC, from: "      .filter(gate => gate.id !== 'docs-site-build' && gate.id !== 'electron-install')\n", to: '' },
      ]),
      removeTestCases(ctx, [RUN_GATES_SPEC], [/electron-install|Electron|windows-site|docs-site-build|docs:build/]),
    ),
})

export const detachMakefileHeader = defineRule({
  id: 'detach/makefile-header',
  phase: 'detach',
  description: 'Describe the Makefile as Web-only after rule 20 removed its Desktop targets',
  apply: (ctx) =>
    editExact(ctx, [
      {
        file: 'Makefile',
        from: '# Short names for the Web and Desktop application commands. The package.json\n# scripts they call stay the source of truth; docs/development.md documents both.\n',
        to: '# Short names for the Web application commands. The package.json scripts they\n# call stay the source of truth; docs/development.md documents them.\n',
      },
    ]),
})
