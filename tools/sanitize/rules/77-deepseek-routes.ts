import { SanitizeError } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, editExact, replaceText } from '../src/helpers/text.ts'
import type { ExactEdit } from '../src/helpers/text.ts'
import { removeTestCases } from '../src/helpers/ts.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

/** One edit applied to a Markdown file. */
interface MarkdownEdit {
  /** Path without the `.md` suffix. */
  base: string
  en: [from: string | RegExp, to: string]
}

function markdown(edits: MarkdownEdit[]): ExactEdit[] {
  return edits.map(({ base, en }) => ({ file: `${base}.md`, from: en[0], to: en[1] }))
}

const MODELS = 'packages/client/ui-settings-models'

/**
 * Removes the Models page's DeepSeek Account row: the store's account catalog probe, availability flag and key
 * exemption, the page's signed-in badge and display-name override, their locale keys and style, the tests of that
 * behavior and of the deleted account/official sort, and the README paragraph describing the row.
 */
export const removeAccountRoute = defineRule({
  id: 'leftovers/account-route',
  phase: 'detach',
  description: 'Remove the DeepSeek Account row from the Models settings page, its copy, style, tests and README paragraph',
  apply: (ctx) =>
    mergeResults(
      editCounted(ctx, `${MODELS}/src/client/store.ts`, [
        ['  /** Account route has usable credentials for the configured inference origin. */\n  accountAvailable?: boolean\n', ''],
        ["apiKeyEnv: entry.provider === 'deepseek-account' ? undefined : apiKeyEnvOf(", 'apiKeyEnv: apiKeyEnvOf('],
        [/ {4}if \(rows\.some\(row => row\.entry\.provider === 'deepseek-account'\)\) \{\n[\s\S]*?\n {4}\}\n/, ''],
        ["rows.filter(row => row.entry.provider !== 'deepseek-account').flatMap(", 'rows.flatMap('],
        [
          "rows.filter(row => row.entry.provider !== 'deepseek-account' || row.accountAvailable === true).map((row) => {\n        if (row.entry.provider === 'deepseek-account') return row\n",
          'rows.map((row) => {\n',
        ],
        ["  if (row.entry.provider === 'deepseek-account') return row.accountAvailable === true\n", ''],
      ]),
      editCounted(ctx, `${MODELS}/src/client/ModelsSection.tsx`, [
        ["  if (anyUsable || row.entry.provider === 'deepseek-account') return false", '  if (anyUsable) return false'],
        [
          "  const state = { ...snapshot, rows: snapshot.rows.map(row => row.entry.provider === 'deepseek-account'\n    ? { ...row, entry: { ...row.entry, displayName: t('deepSeekAccount') } } : row) }",
          '  const state = snapshot',
        ],
        [/\n {18}\{\/\* The store keeps the account row only while the account lists models\. \*\/\}\n[\s\S]*?\n {20}: null\}/, ''],
        [
          "{/* The account catalog comes from the account listing; its model overrides live in cordis.patch.yml.\n                      An open card is dismissed by its own Cancel. */}\n                  {row.entry.provider === 'deepseek-account' || open",
          '{/* An open card is dismissed by its own Cancel. */}\n                  {open',
        ],
      ]),
      editCounted(ctx, `${MODELS}/src/client/locales.ts`, [[/^ {2}'?(?:deepSeekAccount|accountSignedIn)'?: [^\n]*\n/m, '', 16]]),
      editCounted(ctx, `${MODELS}/src/client/ModelsSection.module.css`, [[/\n\.accountStatus \{[^}]*\}\n/, '\n']]),
      removeTestCases(ctx, [`${MODELS}/tests/*.spec.ts`, `${MODELS}/tests/*.spec.tsx`], [
        /accountAvailable/,
        /places account and official before/,
        // The pinned DeepSeek endpoint placeholder went with the DeepSeek provider defaults.
        /Default to use DEEPSEEK_BASE_URL/,
      ]),
      editExact(
        ctx,
        markdown([
          {
            base: `${MODELS}/README`,
            en: [/^The Models page includes \*\*DeepSeek Account\*\*[^\n]*\n\n/m, ''],
          },
          {
            base: `${MODELS}/README`,
            en: [/ The DeepSeek step targets `deepseek-official`[^\n]*?no provider settings are changed\./, ''],
          },
        ]),
      ),
    ),
})

const WEB_SEARCH = 'packages/client/ui-settings-web-search'
/** Provider ids of the deleted DeepSeek web providers. */
const DEEPSEEK_WEB_PROVIDER = /apiSearch|legacySearch|apiFetch|deepseek-(?:search-api|official|fetch-api)/

/** Controller suites that only cover the DeepSeek providers. */
const WEB_SEARCH_SUITES = ['legacy key', 'legacy key drafts', 'billing', 'advanced override', 'automatic selection']
/** Card and controller cases whose fixtures select or list the DeepSeek providers. */
const WEB_SEARCH_CASES = [
  /it\('offers legacy search in both locales/,
  /it\('names each provider menu by its section title/,
  /it\('names plugin providers by title or id/,
  /it\('offers automatic selection where the deployment composes no provider/,
  /it\('reports a failed provider list read in each section/,
  /it\('writes explicit selections when the deployment composes the APIs/,
]

/** Removes the deleted DeepSeek Search, server-side search and Fetch API providers from the web search page's menus. */
export const removeWebSearchRoutes = defineRule({
  id: 'leftovers/web-search-routes',
  phase: 'detach',
  description: 'Remove the deleted DeepSeek web providers from the web search settings page menus, its tests and README',
  apply: (ctx) =>
    mergeResults(
      editCounted(ctx, `${WEB_SEARCH}/src/client/web-search-card-controller.ts`, [
        ["  apiSearch: 'deepseek-search-api',\n  legacySearch: 'deepseek-official',\n", ''],
        ["  apiFetch: 'deepseek-fetch-api',\n", ''],
        ['  search: [PROVIDER_IDS.apiSearch, PROVIDER_IDS.legacySearch],\n  fetch: [PROVIDER_IDS.localFetch, PROVIDER_IDS.apiFetch],', '  search: [],\n  fetch: [PROVIDER_IDS.localFetch],'],
        [/ {4}if \(id === PROVIDER_IDS\.apiSearch\)[^\n]*\n {4}if \(id === PROVIDER_IDS\.legacySearch\)[^\n]*\n/, ''],
        [/ {4}if \(id === PROVIDER_IDS\.apiFetch\)[^\n]*\n/, ''],
      ]),
      editCounted(ctx, `${WEB_SEARCH}/src/client/WebSearchCard.tsx`, [
        [/ {2}\[PROVIDER_IDS\.(?:apiSearch|legacySearch|apiFetch)\]: '\w+',\n/, '', 3],
      ]),
      // Suites whose every case exercises the DeepSeek providers' legacy key, billing, own endpoint or automatic choice.
      editCounted(
        ctx,
        `${WEB_SEARCH}/tests/controller.client.spec.ts`,
        [
          ...WEB_SEARCH_SUITES.map((title): [RegExp, string] => [new RegExp(`^describe\\('WebSearchCardController ${title}', [\\s\\S]*?^\\}\\)\\n\\n?`, 'm'), '']),
          // Fixtures only those suites used.
          ["/** The legacy key's default reference. */\nconst LEGACY_KEY = 'DEEPSEEK_API_KEY'\n\n", ''],
          [/^\/\*\* Mount a Host that accepts writes, with legacy search selected[^\n]*\nasync function keyBench\([\s\S]*?^\}\n\n/m, ''],
        ],
      ),
      removeTestCases(ctx, [`${WEB_SEARCH}/tests/*.spec.ts`, `${WEB_SEARCH}/tests/*.spec.tsx`], [DEEPSEEK_WEB_PROVIDER, ...WEB_SEARCH_CASES]),
      editExact(
        ctx,
        markdown([
          {
            base: `${WEB_SEARCH}/README`,
            en: [
              /The official ones come first while registered: the Search menu lists [^;]*; every other provider/,
              '**Direct fetch** (`http`) comes first in the Fetch menu while registered; every other provider',
            ],
          },
        ]),
      ),
    ),
})

const COT = 'packages/experimental/client-ui-cot-translation/src/client/locales.ts'

/** Neutral unavailable-provider copy per locale, replacing text that pointed at the deleted DeepSeek account and API. */
const PROVIDER_UNAVAILABLE: Record<string, string> = {
  en: "'This provider is unavailable. Choose an available service.'",
  zh: "'此服务暂不可用，请选择可用的翻译服务'",
  ja: "'このプロバイダーは利用できません。利用可能なサービスを選択してください。'",
  es: "'Este proveedor no está disponible. Elige un servicio disponible.'",
  fr: '"Ce fournisseur n\'est pas disponible. Choisissez un service disponible."',
  de: "'Dieser Anbieter ist nicht verfügbar. Wählen Sie einen verfügbaren Dienst.'",
  ru: "'Этот провайдер недоступен. Выберите доступную услугу.'",
  pt: "'Este provedor não está disponível. Escolha um serviço disponível.'",
}

/**
 * Removes the paid DeepSeek translation copy from every reasoning-translation dictionary: the account and official
 * provider labels, the paid-request notice, and the unavailable-provider hint that named them.
 */
export const removeCotTranslationCopy = defineRule({
  id: 'leftovers/cot-translation-copy',
  phase: 'detach',
  description: 'Remove the paid DeepSeek translation labels and notices from the reasoning-translation dictionaries',
  apply: (ctx) =>
    replaceText(ctx, [COT], (text) => {
      const blocks = text.split(/(?=^export const \w+)/m)
      let count = 0
      const locales = new Set<string>()
      const next = blocks.map((block) => {
        const locale = /^export const (\w+)/.exec(block)?.[1]
        if (locale === undefined || !/providerUnavailable'?:/.test(block)) return block
        const neutral = PROVIDER_UNAVAILABLE[locale]
        if (neutral === undefined) throw new SanitizeError('no-match', `${COT}: no neutral providerUnavailable copy for locale ${locale}`)
        locales.add(locale)
        let out = block.replace(/^ {2}'?deepseekAccount'?: [^\n]*?, '?deepseekOfficial'?: [^\n]*\n/m, () => (count++, ''))
        out = out.replace(/^ {2}'?(?:deepseekAccount|deepseekOfficial|paidNotice)'?: [^\n]*\n/gm, () => (count++, ''))
        out = out.replace(/^( {2}'?providerUnavailable'?: )[^\n]*?,\n/m, (_, key: string) => (count++, `${key}${neutral},\n`))
        return out
      })
      const missing = Object.keys(PROVIDER_UNAVAILABLE).filter((l) => !locales.has(l))
      if (missing.length > 0) throw new SanitizeError('no-match', `${COT}: locales not found: ${missing.join(', ')}`)
      if (/deepseekAccount|deepseekOfficial|paidNotice/.test(next.join(''))) {
        throw new SanitizeError('no-match', `${COT}: paid DeepSeek copy left after the edit`)
      }
      return { text: next.join(''), count }
    }),
})

/**
 * README, doc-comment and registry text that still described the deleted DeepSeek account, official and search routes
 * as current behavior. Examples now use placeholders; paragraphs about deleted behavior are removed.
 */
export const removeRouteDocs = defineRule({
  id: 'leftovers/route-docs',
  phase: 'detach',
  description: 'Remove README and doc text about the deleted DeepSeek account, official and search routes, and the account group README',
  apply: (ctx) =>
    mergeResults(
      deletePaths(ctx, ['packages/account/README.md']),
      editExact(ctx, [
        { file: 'packages/README.md', from: /^\| \[`account\/`\]\(account\/README\.md\)[^\n]*\n/m, to: '' },
        { file: 'packages/core/session/src/known-event-types.ts', from: "  'web/deepseek-search-llm-request',\n", to: '' },
        {
          file: 'packages/sdk/server/src/server.ts',
          from: 'Validate and configure the SDK route, mounting the DeepSeek fallback only when unowned, then hold',
          to: 'Validate and configure the SDK route, then hold',
        },
        ...markdown([
          {
            base: 'packages/experimental/translator/README',
            en: ['`google`, `bing`, `deepseek-account`, or `deepseek-official`', '`google` or `bing`'],
          },
          {
            base: 'packages/experimental/translator/README',
            en: [/^A paid cache miss for nonempty text requires[^\n]*\n\n/m, ''],
          },
          { base: 'packages/llm/README', en: [/^\| \[`llm-deepseek-account\/`\][^\n]*\n/m, ''] },
          { base: 'packages/llm/llm-pi-ai/README', en: [/^- \[llm-deepseek adapter\][^\n]*\n/m, ''] },
          ...['packages/llm/llm/README', 'packages/sdk/client/README'].map((base) => ({
            base,
            en: ["  provider: 'deepseek-official',\n  model: 'deepseek-v4-flash',", "  provider: '<provider-id>',\n  model: '<model-id>',"] as [string, string],
            zh: ["  provider: 'deepseek-official',\n  model: 'deepseek-v4-flash',", "  provider: '<provider-id>',\n  model: '<model-id>',"] as [string, string],
          })),
          {
            base: 'packages/acp/acp/README',
            en: ['    provider: deepseek-official\n    model: deepseek-v4-pro', '    provider: <provider-id>\n    model: <model-id>'],
          },
          {
            base: 'packages/web/web/README',
            en: [/^The shipped `deepseek-official` and `deepseek-search-api` search ids[^\n]*\n\n/m, ''],
          },
          { base: 'packages/web/web/README', en: ["('deepseek-official')", "('anthropic')"] },
          {
            base: 'packages/bundle/web-app/README',
            en: [/^\*\*Settings → Models\*\* displays \*\*DeepSeek API\*\*[^\n]*\n\n/m, ''],
          },
          { base: 'packages/bundle/headless/README', en: ['- id: deepseek-account\n  disabled: false\n', ''] },
          {
            base: 'packages/bundle/acp-app/README',
            en: [
              "The shipped row creates sessions with `deepseek-official` and `deepseek-v4-flash`; a later patch can replace that row's complete config.",
              "The shipped row sets no provider or model; a patch supplies the row's complete config.",
            ],
          },
          {
            base: 'packages/bundle/base/README',
            en: ['for all users, including `deepseek-official`: new', 'for all users: new'],
          },
          {
            base: 'packages/feedback/message-feedback/README',
            en: ['for all users and providers, including `deepseek-official`, the shipped', 'for all users and providers, the shipped'],
          },
          {
            base: 'packages/sdk/server/README',
            en: [
              'A registered model adapter wins the route; an unowned `deepseek-official` route mounts the DeepSeek adapter, and any other unowned provider fails initialization.',
              'A registered model adapter wins the route; an unowned provider fails initialization.',
            ],
          },
          {
            base: 'packages/test-support/llm-replay/README',
            en: ['      - id: deepseek-official\n        name: DeepSeek\n', '      - id: fixture-provider\n        name: Fixture provider\n'],
          },
          {
            base: 'packages/test-support/llm-replay/README',
            en: [/^When replay serves `deepseek-official`[^\n]*\n\n/m, ''],
          },
          {
            base: 'packages/subagent/subagent-dsh-sdk/README',
            en: ['| `provider` | `deepseek-official` |', '| `provider` | required |'],
          },
        ]),
      ]),
    ),
})

/**
 * Web e2e scenarios of deleted DeepSeek features (account sign-in, chat-export import, account-billed cloud voice
 * recognition, the account bonus notice) with their overlays and expected output. Their packages and recorded Session
 * are deleted, so the scenarios cannot run.
 */
const ACCOUNT_E2E = [
  'apps/web/tests/account-login.e2e.ts',
  'apps/web/tests/fixtures/account-login/**',
  'apps/web/tests/expected/account-login/**',
  'apps/web/tests/deepseek-chat-import.e2e.ts',
  'apps/web/tests/deepseek-chat-import-account.e2e.ts',
  'apps/web/tests/fixtures/deepseek-chat-import-account/**',
  'apps/web/tests/voice-input-cloud.e2e.ts',
  'apps/web/tests/fixtures/voice-input-cloud/**',
  'apps/web/tests/expected/voice-input-cloud/**',
  'apps/web/tests/fixtures/bonus-notice/**',
  'apps/web/tests/expected/bonus-notice/**',
]

export const deleteAccountE2e = defineRule({
  id: 'leftovers/account-e2e',
  phase: 'detach',
  description: 'Delete Web e2e scenarios, overlays and expected output of deleted DeepSeek account features',
  apply: (ctx) =>
    mergeResults(
      ...ACCOUNT_E2E.map((path) => {
        const result = deletePaths(ctx, [path])
        if (result.changed.length === 0) throw new SanitizeError('no-match', `account e2e: nothing matches ${path}`)
        return result
      }),
    ),
})

const PI_AI_TESTS = 'packages/llm/llm-pi-ai/tests'

/**
 * The llm-pi-ai tests read pi-ai's built-in `deepseek` catalog route, which the sanitized adapter no longer serves.
 * They move to the built-in `moonshotai` route: `deepseek-flash` becomes `kimi-k3` and `deepseek-v4-pro` becomes
 * `kimi-k3.1-pro`; declared routes use the `zai` thinking format; third-party catalog models named after DeepSeek
 * become `glm-5.3` (OpenCode Go) and `kimi-k3.1-pro` (Qwen Token Plan).
 */
const PI_AI_SUBSTITUTIONS: Array<[RegExp, string]> = [
  [/thinkingFormat: 'deepseek'/g, "thinkingFormat: 'zai'"],
  [/(['"])deepseek(['"=])/g, '$1moonshotai$2'],
  [/(?<==)deepseek(?=['"])/g, 'moonshotai'],
  [/\bdeepseek(?=:|!)/g, 'moonshotai'],
  [/(['"])deepseek-flash\1/g, '$1kimi-k3$1'],
  [/(['"])deepseek-v4-pro\1/g, '$1kimi-k3.1-pro$1'],
  [/\bDEEPSEEK_API_KEY\b/g, 'MOONSHOT_API_KEY'],
]

/**
 * Rewrites pi-ai's built-in DeepSeek route, models and key variable in test source to their `moonshotai` equivalents.
 *
 * @param text Test source.
 * @returns Rewritten source and the number of replacements.
 */
export function moveToMoonshot(text: string): { text: string; count: number } {
  let count = 0
  let next = text
  for (const [re, to] of PI_AI_SUBSTITUTIONS) {
    count += [...next.matchAll(re)].length
    next = next.replace(re, to)
  }
  return { text: next, count }
}

/** Expectation changes where the `moonshotai` models differ from the DeepSeek ones the tests were written against. */
const PI_AI_FIXUPS: Record<string, Array<[from: string | RegExp, to: string, count?: number]>> = {
  'adapter.spec.ts': [
    // kimi-k3.1-pro uses the openai thinking format, which sends no `thinking` field.
    ["      max_tokens: 77,\n      thinking: { type: 'enabled' },\n      reasoning_effort: 'max',", "      max_tokens: 77,\n      reasoning_effort: 'max',"],
    // kimi-k3 cannot turn thinking off, so the second request uses its lowest level.
    [
      "      reasoningEffort: brandString<ReasoningEffortId>('off'),\n      messages: [],\n    })\n    expect(server.requests[1]).toMatchObject({ thinking: { type: 'disabled' } })\n    expect(server.requests[1]).not.toHaveProperty('reasoning_effort')",
      "      reasoningEffort: brandString<ReasoningEffortId>('low'),\n      messages: [],\n    })\n    expect(server.requests[1]).toMatchObject({ reasoning_effort: 'low' })",
    ],
    [
      "          efforts: [\n            { id: brandString<ReasoningEffortId>('off'), name: 'Off' },\n            { id: brandString<ReasoningEffortId>('low'), name: 'Low' },",
      "          efforts: [\n            { id: brandString<ReasoningEffortId>('low'), name: 'Low' },",
    ],
    [
      "expect((await ctx.llm.resolveModelInfo('moonshotai', 'kimi-k3')).reasoning?.defaultEffort).toBe(off)",
      "expect((await ctx.llm.resolveModelInfo('moonshotai', 'kimi-k3')).reasoning?.defaultEffort).toBeUndefined()",
    ],
    [/\n\n {4}const disabled = new Context\(\)\n[\s\S]*?defaultEffort: brandString<ReasoningEffortId>\('off'\) \} \}\)\n/, '\n'],
    // Every moonshotai model accepts images; the openai cases below keep the rejection coverage.
    [/ {4}await expect\(drain\(\{\n {6}provider: 'moonshotai',\n {6}model: 'kimi-k3\.1-pro',[\s\S]*?does not support image input',\n {4}\}\)\n/, ''],
    [/(provider: 'opencode-go',\n {6}model: |provider: 'opencode-go', model: )'deepseek-v4\.1-flash'/, "$1'glm-5.3'", 2],
    [/provider, model: 'deepseek-v4\.1-flash'/, "provider, model: 'kimi-k3.1-pro'"],
  ],
  'catalog.spec.ts': [
    [
      "expect(getSupportedThinkingLevels(catalogModel as Model<Api>)).toEqual(['off', 'low', 'high', 'max'])",
      "expect(getSupportedThinkingLevels(catalogModel as Model<Api>)).toEqual(['off', 'minimal', 'low', 'medium', 'high'])",
    ],
    [
      /const \[catalogModel\] = getBuiltinModels\('moonshotai'\)(\n[^\n]*\n {4}const inherited = )/,
      "const catalogModel = getBuiltinModels('moonshotai').find(model => model.id === 'kimi-k3')$1",
    ],
    ["models: [{ id: catalogModel.id, compat: { thinkingFormat: 'openai' } }] },", "models: [{ id: catalogModel.id, compat: { thinkingFormat: 'zai' } }] },"],
    ["toEqual({ ...inherited, thinkingFormat: 'openai' })", "toEqual({ ...inherited, thinkingFormat: 'zai' })"],
  ],
  // The case pinned DeepSeek V4 Pro's lack of mid-conversation system messages, which no moonshotai model shares.
  'conversation-updates.spec.ts': [[/\n {2}it\('sends a late system message as a reminder on DeepSeek V4 Pro'[\s\S]*?\n {2}\}\)\n/, '\n']],
  // The recorded DeepSeek GET /models reply is deleted with its row.
  'discovery.spec.ts': [[/ {2}\{\n {4}name: 'DeepSeek GET \/models',[\s\S]*?\n {2}\},\n/, '']],
}

/** Moves the llm-pi-ai tests off pi-ai's built-in DeepSeek route onto `moonshotai`. */
export const movePiAiTestsOffDeepSeek = defineRule({
  id: 'leftovers/pi-ai-tests',
  phase: 'detach',
  description: "Move the llm-pi-ai tests from pi-ai's built-in DeepSeek route to the moonshotai route and delete the recorded DeepSeek listing",
  apply: (ctx) =>
    mergeResults(
      deletePaths(ctx, [`${PI_AI_TESTS}/fixtures/model-listings/deepseek-2026-09-02.json`]),
      replaceText(ctx, [`${PI_AI_TESTS}/*.ts`], moveToMoonshot),
      ...Object.entries(PI_AI_FIXUPS).map(([file, edits]) => editCounted(ctx, `${PI_AI_TESTS}/${file}`, edits)),
    ),
})
