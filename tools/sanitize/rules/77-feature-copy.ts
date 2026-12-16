import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, replaceText } from '../src/helpers/text.ts'
import { removeTestCases } from '../src/helpers/ts.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

const PKG = 'packages/client/ui-settings-web-search'
const CLIENT = `${PKG}/src/client`

/**
 * Replaces one string value per locale block (`export const <locale> = {` … ) of a dictionary, requiring every locale
 * in `values` to be found exactly once.
 *
 * @param ctx Repository to edit.
 * @param file Dictionary file.
 * @param key Dictionary key, quoted or bare.
 * @param values Replacement value per locale, as source text including its quotes.
 * @returns The edit result.
 */
export function replaceLocaleValue(ctx: RepoContext, file: string, key: string, values: Record<string, string>): RuleResult {
  if (!ctx.exists(file)) throw new SanitizeError('no-match', `file not found: ${file}`)
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const line = new RegExp(`^( {2}'?${escaped}'?: )[^\\n]*,\\n`, 'm')
  return replaceText(ctx, [file], (text) => {
    const found = new Set<string>()
    const blocks = text.split(/(?=^export const \w+)/m).map((block) => {
      const locale = /^export const (\w+)/.exec(block)?.[1]
      const value = locale === undefined ? undefined : values[locale]
      if (value === undefined || !line.test(block)) return block
      found.add(locale!)
      return block.replace(line, (_, head: string) => `${head}${value},\n`)
    })
    const missing = Object.keys(values).filter((locale) => !found.has(locale))
    if (missing.length > 0) throw new SanitizeError('no-match', `${file}: ${key} not found for locales: ${missing.join(', ')}`)
    return { text: blocks.join(''), count: found.size }
  })
}

/** Keys of the deleted Search/Fetch API, server-side search, billing and key controls, in every locale. */
const REMOVED_KEYS = [
  'providerDeepSeek', 'providerLegacy', 'legacyKeyHint', 'maxUses', 'maxUsesHint', 'invalidMaxUses', 'providerDeepSeekFetch',
  'credential', 'baseUrl', 'baseUrlHint', 'apiKeyUnsetApi', 'apiKeySet', 'count', 'countHint', 'invalidNumber', 'invalidCount',
  'billing', 'billingAuto', 'billingAutoHint', 'billingAccount', 'billingAccountHint', 'billingApiKey', 'billingApiKeyHint',
  'billingAdvancedOverride',
]
const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt']

/** Automatic Search selection copy: the web service's rule once no provider is preferred by model route. */
const SEARCH_AUTO_HINT: Record<string, string> = {
  en: "'Uses the registered search provider while exactly one is available.'",
  zh: "'仅有一个可用的搜索提供方时自动使用它。'",
  ja: "'利用可能な検索プロバイダーが 1 つだけの場合、そのプロバイダーを使います。'",
  es: "'Usa el proveedor de búsqueda registrado cuando solo hay uno disponible.'",
  fr: '"Utilise le fournisseur de recherche enregistré lorsqu\'un seul est disponible."',
  de: "'Verwendet den registrierten Suchanbieter, wenn genau einer verfügbar ist.'",
  ru: "'Использует зарегистрированного поставщика поиска, если доступен ровно один.'",
  pt: "'Usa o provedor de pesquisa registrado quando há exatamente um disponível.'",
}

const LOCALE_KEY_UNION = `export type WebSearchSettingsLocaleKey =
  | 'title' | 'description' | 'searchSection' | 'fetchSection'
  | 'providerLocal' | 'providerMissing' | 'providerAuto' | 'searchAutoHint'
  | 'providersFailed' | 'retry'
  | 'pluginProviderHint' | 'searchGuide'
  | 'overridden' | 'reset' | 'readOnly' | 'unavailable'
  | 'save' | 'saving' | 'saveFailed'
`

type Edit = [from: string | RegExp, to: string, count?: number]

const CONTROLLER: Edit[] = [
  [
    /^\/\*\*\n \* The web search and fetch page's staged form[\s\S]*?\n \*\/\n/m,
    "/**\n * The web search and fetch page's staged form over the `web` settings\n * namespace, whose `searchProvider` and `fetchProvider` the two provider menus\n * write.\n *\n * A selection equal to the deployment's composed value clears the override\n * instead of storing a copy of it, and while the deployment composes no\n * provider for a capability its menu also offers automatic selection, which\n * clears the override. The menus offer the providers the Host reports through\n * `web/listProviders`, the official ones first in a fixed order and the rest\n * in registration order, plus a selected id the Host no longer registers. A\n * failed read is reported on the page with a retry.\n */\n",
  ],
  [
    '  SettingsFormModel, settingsNumberField, settingsTextField,\n  type SettingsFieldState, type SettingsFormActions, type SettingsFormShell, type SettingsFormScope,',
    '  SettingsFormModel, settingsTextField,\n  type SettingsFormActions, type SettingsFormShell, type SettingsFormScope,',
  ],
  [
    /\/\*\*\n \* Namespaces this page edits\.[\s\S]*?export const WEB_NS = 'web'\n/,
    "/**\n * Namespace of the web service's provider selection, the only one this page\n * edits. Spelled here rather than imported: a client package must not depend\n * on a Host package.\n */\nexport const WEB_NS = 'web'\n",
  ],
  [/\/\*\* Credential reference legacy Messages search resolves[\s\S]*?export type WebSearchCardField = [^\n]*\n\n/, ''],
  [/\/\*\* The Messages search fields this page edits\. \*\/[\s\S]*?(?=\/\*\* One entry of a provider menu\. \*\/)/, ''],
  ["export type WebSearchKind = 'deepseek' | 'legacy' | 'plugin' | 'none'", "export type WebSearchKind = 'plugin' | 'none'"],
  ["export type WebFetchKind = 'local' | 'deepseek' | 'plugin' | 'none'", "export type WebFetchKind = 'local' | 'plugin' | 'none'"],
  [/\/\*\* The legacy key control\. \*\/\nexport interface WebApiKeyState[\s\S]*?\n\}\n\n/, ''],
  [/ {2}\/\*\* Search API results per search, shown[\s\S]*?legacyKey: WebApiKeyState \| undefined\n/, ''],
  [/ {2}\/\*\* Stage draft text for one control\. \*\/\n[^\n]*\n {2}\/\*\* Stage a clear for one section field\. \*\/\n[^\n]*\n/, ''],
  [/ {2}\/\*\* Stage one capability's billing;[^\n]*\n[^\n]*\n/, ''],
  [/\/\*\* A capability whose DeepSeek API has a billing menu\. \*\/[\s\S]*?(?=\/\*\* Settings scopes for the namespaces the page edits\. \*\/)/, ''],
  [/ {2}\/\*\* Search and Fetch API settings\. \*\/\n[^\n]*\n {2}\/\*\* Legacy Messages search settings\. \*\/\n[^\n]*\n/, ''],
  [/\/\*\* What the credentials domain last reported for the legacy key control\. \*\/[\s\S]*?type CredentialViews = [^\n]*\n\n/, ''],
  [
    '/** Bridges the settings scopes, the provider lists, and the credentials domain onto the page. */',
    '/** Bridges the provider selection scope and the provider lists onto the page. */',
  ],
  ['  private readonly api: SettingsFormModel<WebApiSettings>\n  private readonly legacy: SettingsFormModel<WebLegacySettings>\n', ''],
  [/ {2}private credential: CredentialState\n[\s\S]*? {2}private droppingDraft = false\n/, ''],
  [
    "   * @param ctx - the page plugin's context, whose `remote.credentials` namespace\n   * answers for the credential the legacy key control references, and whose\n   * `remote.web` namespace lists the registered providers.",
    "   * @param ctx - the page plugin's context, whose `remote.web` namespace lists\n   * the registered providers.",
  ],
  [
    / {4}this\.credential = \{ ref: this\.ref\(\)[\s\S]*?(?= {4}this\.selectionServed = )/,
    "    this.selection = new SettingsFormModel(scopes.web, [\n      settingsTextField('searchProvider'), settingsTextField('fetchProvider'),\n    ])\n",
  ],
  [
    '      ...[this.selection, this.api, this.legacy].map(form => form.bind(() => form.shell()).subscribe(() => { this.publish() })),\n      ...[scopes.web, scopes.api, scopes.legacy].map(scope => scope.subscribe(() => { this.queueCredentialRead() })),\n',
    '      this.selection.bind(() => this.selection.shell()).subscribe(() => { this.publish() }),\n',
  ],
  ['    void this.readCredential()\n    this.refreshProviders()', '    this.refreshProviders()'],
  [
    / {2}\/\*\*\n {3}\* Republish after a form or scope change\.[\s\S]*?\n {4}this\.store\.set\(this\.projection\(\)\)\n {2}\}\n/,
    '  /** Republish after a form or provider list change. */\n  private publish(): void {\n    this.store.set(this.projection())\n  }\n',
  ],
  [/ {2}\/\*\* The reference the key control addresses[\s\S]*?(?= {2}private projection\(\): WebSearchCardState \{)/, ''],
  [/ {4}const primary = this\.selection\.shell\(\)\n {4}const served = [\s\S]*?\n {4}\}\n/, '    const shell: SettingsFormShell = this.selection.shell()\n'],
  [/ {6}count: this\.api\.field\('count'\),\n[\s\S]*?legacyKey: [^\n]*\n/, ''],
  [/ {2}\/\*\* One capability's billing as its menu renders it\. \*\/[\s\S]*?(?= {2}\/\*\*\n {3}\* Re-read the registered providers\.)/, ''],
  [/ {2}\/\*\* Clear the old reference's answer[\s\S]*?(?= {2}\/\*\*\n {3}\* Build the face)/, ''],
  [/ {6}edit: \(field, text\) => \{[\s\S]*?\n {6}\},\n {6}resetField: \(field\) => \{[\s\S]*?\n {6}\},\n/, ''],
  ['      selectBilling: (capability, billing) => { this.selectBilling(capability, billing) },\n', ''],
  [
    '      discard: () => {\n        for (const form of [this.selection, this.api, this.legacy]) form.actions().discard()\n      },',
    '      discard: () => { this.selection.actions().discard() },',
  ],
  [/ {2}\/\*\*\n {3}\* Stage one capability's billing\.[\s\S]*?(?= {2}\/\*\*\n {3}\* Save the API section)/, ''],
  [
    / {2}\/\*\*\n {3}\* Save the API section before the selection[\s\S]*?(?= {2}\/\*\* Release subscriptions)/,
    '  /**\n   * Save the staged selection.\n   * @returns settlement after the write.\n   */\n  private async save(): Promise<void> {\n    const state = this.projection()\n    if (!state.available || state.invalid || state.saving || !state.dirty) return\n    await this.selection.save()\n  }\n\n',
  ],
  ['    for (const form of [this.selection, this.api, this.legacy]) form.dispose()', '    this.selection.dispose()'],
]

const CARD: Edit[] = [
  [
    /^\/\*\*\n \* The web search and fetch settings page: one section per capability[\s\S]*?\n \*\/\n/m,
    '/**\n * The web search and fetch settings page: one section per capability, each\n * with a provider menu and its explanation.\n */\n',
  ],
  [
    '  Button, IconChevronDownOutlineRegular, Menu, SettingsForm, SettingsSecretField, SettingsValueField, Tag,\n',
    '  Button, IconChevronDownOutlineRegular, Menu, SettingsForm,\n',
  ],
  [
    '  PROVIDER_IDS, type WebBilling, type WebBillingState, type WebProviderOption, type WebProviderSelection,\n  type WebSearchCardFace, type WebSearchCardState,',
    '  PROVIDER_IDS, type WebProviderOption, type WebProviderSelection, type WebSearchCardFace, type WebSearchCardState,',
  ],
  ['  const { t, edit, resetField } = props\n', '  const { t } = props\n'],
  [/ {2}const editCount = useCallback[\s\S]*?const resetMaxUses = [^\n]*\n/, ''],
  // The Search API and server-side search panels, which end where the Search section closes.
  [/ {8}\{search\.kind === 'deepseek' && \([\s\S]*?\n {8}\)\}\n(?= {6}<\/section>)/, ''],
  [/ {8}\{state\.fetchBilling !== undefined && \([\s\S]*?\n {8}\)\}\n/, ''],
  [/\/\*\* Dictionary names of each billing and its explanation, in menu order\. \*\/[\s\S]*?(?=\/\*\*\n \* A notice that a list could not be read)/, ''],
]

const INDEX: Edit[] = [
  [
    /^\/\*\*\n \* The web search and fetch settings page, browser half:[\s\S]*?\n \*\/\n/m,
    "/**\n * The web search and fetch settings page, browser half: one provider menu per\n * capability, which writes the `web` provider selection. The page registers\n * into the Plugins page's `plugins.item` slot while the Host serves `web`.\n */\n",
  ],
  ['import { WEB_API_NS, WEB_NS, WEB_SEARCH_NS, WebSearchCardController }', 'import { WEB_NS, WebSearchCardController }'],
  [
    '  WebApiSettings, WebLegacySettings, WebProviderSelection, WebSearchCardFace, WebSearchCardScopes, WebSearchCardState,',
    '  WebProviderSelection, WebSearchCardFace, WebSearchCardScopes, WebSearchCardState,',
  ],
  ["'remote', 'remote.credentials', 'remote.web', 'configForms'", "'remote', 'remote.web', 'configForms'"],
  [
    '{\n    web: ctx.configForms.get(WEB_NS), api: ctx.configForms.get(WEB_API_NS), legacy: ctx.configForms.get(WEB_SEARCH_NS),\n  }',
    '{ web: ctx.configForms.get(WEB_NS) }',
  ],
  [/ {2}\/\/ The credentials the page reports are not part[\s\S]*?'ui-settings-web-search: credential invalidations',\n {2}\)\n/, ''],
]

const LOCALES_FILE: Edit[] = [
  [/^export type WebSearchSettingsLocaleKey =\n[\s\S]*?\n\n/m, `${LOCALE_KEY_UNION}\n`],
  [new RegExp(`^ {2}'?(?:${REMOVED_KEYS.join('|')})'?: [^\\n]*\\n`, 'm'), '', REMOVED_KEYS.length * LOCALES.length],
]

const STYLES: Edit[] = [
  [
    /^\/\*\n \* Web search and fetch page: two provider sections[\s\S]*?\n \*\/\n/m,
    '/*\n * Web search and fetch page: two provider sections, each a title and a menu\n * with its hints, told apart by spacing.\n */\n',
  ],
]

/** Card cases and suites that render the deleted Search API, billing, server-side search and key controls. */
const CARD_SPEC: Edit[] = [
  ["import type { SettingsFieldState, SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives/client'", "import type { SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives/client'"],
  [/^function field\(text: string[\s\S]*?\n\}\n\n/m, ''],
  [
    /^\/\*\* Each official provider's registered description;[\s\S]*?(?=^function cardActions\(\) \{)/m,
    [
      "/** Each provider's registered description; the page shows the active language's entry. */",
      'const DESCRIPTIONS: Record<string, { en: string; zh: string }> = {',
      "  'exa': { en: 'Exa search description.', zh: 'Exa 搜索说明' },",
      "  'http': { en: 'Direct fetch description.', zh: '本机获取说明' },",
      '}',
      '',
      'function options(...ids: string[]): WebProviderOption[] {',
      '  return ids.map(id => ({ id, ...DESCRIPTIONS[id] === undefined ? {} : { description: DESCRIPTIONS[id] }, missing: false }))',
      '}',
      '',
      '/** Menu entries as the controller orders them. */',
      "const SEARCH_OPTIONS = options('exa', 'brave')",
      "const FETCH_OPTIONS = options('http', 'jina')",
      '',
      '/** The locale service\'s resolution, with Chinese active. */',
      "const resolveText = vi.fn((text: string | { en: string; [locale: string]: string }) => typeof text === 'string' ? text : text.zh ?? text.en)",
      '',
      '/** A plugin Search provider with local fetch. */',
      'function shipped(): WebSearchCardState {',
      '  return {',
      '    ...settled,',
      '    selectionBlocked: false,',
      '    providersFailed: false,',
      "    search: { selected: 'exa', options: SEARCH_OPTIONS, kind: 'plugin', auto: false },",
      "    fetch: { selected: 'http', options: FETCH_OPTIONS, kind: 'local', auto: false },",
      '  }',
      '}',
      '',
      '/** Search and Fetch providers that take no settings on this page. */',
      'function plugins(): WebSearchCardState {',
      '  const base = shipped()',
      '  return {',
      '    ...base,',
      "    search: { selected: 'exa', kind: 'plugin', auto: false, options: [{ id: 'exa', title: 'Exa', missing: false }] },",
      "    fetch: { selected: '', kind: 'none', auto: false, options: [] },",
      '  }',
      '}',
      '',
      '',
    ].join('\n'),
  ],
  [
    '    edit: vi.fn(), resetField: vi.fn(), selectProvider: vi.fn(), selectBilling: vi.fn(), retryProviders: vi.fn(), save: vi.fn(),\n    discard: vi.fn(),',
    '    selectProvider: vi.fn(), retryProviders: vi.fn(), save: vi.fn(), discard: vi.fn(),',
  ],
  [/\n\/\*\* The billing menu of a section,[^\n]*\nconst billingMenu = [^\n]*\n/, ''],
  [/^describe\('WebSearchCard billing', [\s\S]*?^\}\)\n\n/m, ''],
  ['    expect(screen.queryByLabelText(en.count)).toBeNull()\n', '', 2],
  ['    expect(screen.queryByText(en.credential)).toBeNull()\n', ''],
  ['    renderPage({ ...apis(), ...state, selectionBlocked: true })', '    renderPage({ ...shipped(), ...state, selectionBlocked: true })'],
]
const CARD_CASES = [
  /it\('resets the legacy endpoint and search limit/,
  /it\('edits and resets the Search API result count/,
  /it\('keeps the legacy key control usable/,
  /it\('disables the legacy key control/,
  /it\('explains the supported result count/,
]

/** Controller suites of the deleted sections; the provider cases move to neutral provider ids. */
const CONTROLLER_SPEC: Edit[] = [
  ['  type WebApiSettings, type WebLegacySettings, type WebProviderSelection,', '  type WebProviderSelection,'],
  [
    "  search: [{ id: 'deepseek-search-api' }, { id: 'deepseek-official' }],\n  fetch: [{ id: 'http' }, { id: 'deepseek-fetch-api' }],",
    "  search: [{ id: 'brave' }, { id: 'tavily' }],\n  fetch: [{ id: 'http' }, { id: 'firecrawl' }],",
  ],
  [
    "/** The shipped composition's selection: the DeepSeek Search API and local HTTP fetch. */\nconst SHIPPED_SELECTION = { searchProvider: 'deepseek-search-api', fetchProvider: 'http' }\n\n/** Legacy Messages search with local HTTP fetch, the selection that shows the key control. */\nconst LEGACY_SELECTION = { searchProvider: 'deepseek-official', fetchProvider: 'http' }\n",
    "/** A registered Search provider and local HTTP fetch. */\nconst SHIPPED_SELECTION = { searchProvider: 'brave', fetchProvider: 'http' }\n",
  ],
  [
    /^\/\*\*\n \* Mount the controller over three stub scopes\.[\s\S]*?\n\}\n\n(?=\/\*\* Selection layers)/m,
    [
      '/**',
      ' * Mount the controller over a stub selection scope.',
      ' * @param options - whether the Host accepts writes, the credential answer, and a replacement context.',
      ' * @returns the scope, the controller, its face, and a state reader.',
      ' */',
      'function bench(options: { accept?: boolean; configured?: boolean | Record<string, boolean>; ctx?: never } = {}) {',
      '  const web = stubConfigForm<WebProviderSelection>()',
      '  if (options.accept === true) acceptWrites(web)',
      '  const remote = remoteApi(options.configured ?? true)',
      '  const controller = new WebSearchCardController({ web: web.scope }, options.ctx ?? remote.ctx)',
      '  const face = controller.inject()',
      '  return { web, credentials: remote, controller, face, state: () => face.hooks.webSearchCard.getSnapshot() }',
      '}',
      '',
      '',
    ].join('\n'),
  ],
  [
    /^\/\*\* The API section the shipped composition resolves[\s\S]*?^const API_SELECTION = [^\n]*\n\n/m,
    [
      '/** Serve the selection, with the shipped selection unless one is given, and no user layer. */',
      'function serve(b: ReturnType<typeof bench>, selection: SelectionLayers = {}): void {',
      "  b.web.publish({ status: 'ready', writable: true, value: SHIPPED_SELECTION, base: SHIPPED_SELECTION, user: {}, ...selection })",
      '}',
      '',
      '',
    ].join('\n'),
  ],
  [/^describe\('WebSearchCardController deployment defaults', [\s\S]*?^\}\)\n\n/m, ''],
  [/^describe\('WebSearchCardController sections', [\s\S]*?^\}\)\n\n/m, ''],
  [/^ {2}it\('blocks provider changes while an invalid edit is staged'[\s\S]*?\n {2}\}\)\n\n/m, ''],
  [/^ {2}it\('hides provider controls while the API section is not served'[\s\S]*?\n {2}\}\)\n\n/m, ''],
  [
    /^ {2}it\('saves nothing before the selection is served or while a save runs'[\s\S]*?\n {2}\}\)\n/m,
    [
      "  it('saves nothing before the selection is served or while a save runs', async () => {",
      '    const b = bench({ accept: true })',
      '    b.face.save()',
      '    expect(b.state().available).toBe(false)',
      '    serve(b)',
      '    let release: (accepted: boolean) => void = () => {}',
      '    b.web.mutate.mockImplementation(() => new Promise<boolean>((resolve) => { release = resolve }))',
      "    b.face.selectProvider('searchProvider', 'tavily')",
      '    b.face.save()',
      '    await vi.waitFor(() => { expect(b.state().saving).toBe(true) })',
      '    b.face.save()',
      '    release(true)',
      '    await vi.waitFor(() => { expect(b.state().saving).toBe(false) })',
      '    expect(b.web.mutate).toHaveBeenCalledTimes(1)',
      "    expect(b.web.mutate.mock.calls[0]?.[0]).toEqual([{ op: 'set', path: ['searchProvider'], value: 'tavily' }])",
      '    b.controller.dispose()',
      '  })',
      '',
    ].join('\n'),
  ],
  ['    for (const host of [b.web, b.api]) expect(host.listenerCount()).toBe(0)', '    expect(b.web.listenerCount()).toBe(0)'],
]

const APPLY_SPEC: Edit[] = [
  [
    '/** What the browser half registers, when, which credential it watches, and that it all leaves with the fiber. */',
    '/** What the browser half registers, when, and that it all leaves with the fiber. */',
  ],
  ["'remote', 'remote.credentials', 'remote.web', 'configForms'", "'remote', 'remote.web', 'configForms'"],
  ["await bench(['shell', 'web-deepseek-api'])", "await bench(['shell'])"],
]

/** Paragraph-level README edits: [English, Chinese] pairs; each must match once. */
const README: Array<[en: Edit, zh: Edit]> = [
  [
    [/^description: "The web search and fetch settings page[^\n]*\n/m, 'description: "The web search and fetch settings page on the dsh web client\'s Plugins page: the Search and Fetch provider menus."\n'],
    [/^description: "dsh Web 客户端插件页上的网页搜索与获取设置页[^\n]*\n/m, 'description: "dsh Web 客户端插件页上的网页搜索与获取设置页：Search 与 Fetch 提供方下拉框。"\n'],
  ],
  [
    [
      /^Open \*\*Plugins\*\* in the sidebar and select \*\*Web search and fetch\*\*[^\n]*\n/m,
      'Open **Plugins** in the sidebar and select **Web search and fetch** in the Official group to choose the providers web search and web fetch use. The page writes only on save. The page exists while the Host serves the `web` namespace.\n',
    ],
    [/^在侧栏打开\*\*插件\*\*，在官方分组里选择\*\*网页搜索与获取\*\*[^\n]*\n/m, '在侧栏打开**插件**，在官方分组里选择**网页搜索与获取**，即可选择网页搜索和网页获取使用的提供方。页面只在保存时写入。页面在 Host 服务 `web` 命名空间期间存在。\n'],
  ],
  [
    [
      /Under automatic Search selection the section states the Host's choice: [\s\S]*?edited after selecting it\./,
      "Under automatic Search selection the section states the Host's rule: it uses the registered search provider while exactly one is available ([provider selection](../../web/web/README.md#provider-selection)).",
    ],
    [/搜索为自动选择时，该节说明 Host 的选择：[\s\S]*?都要在选中它之后编辑。/, '搜索为自动选择时，该节说明 Host 的规则：只有一个可用的搜索提供方时使用它（[提供方选择](../../web/web/README.zh.md#provider-selection)）。'],
  ],
  [
    [", and Direct fetch's ends by suggesting DeepSeek Fetch API as plain text.", '.'],
    ['，本机直接获取的说明末尾以纯文本建议改用 DeepSeek Fetch API。', '。'],
  ],
  [
    [/^Under \*\*Web search provider\*\*, DeepSeek Search API[^\n]*\n\n/m, ''],
    [/^\*\*网页搜索提供方\*\*一节中，DeepSeek Search API[^\n]*\n\n/m, ''],
  ],
  [
    [/^\*\*DeepSeek server-side search\*\* shows its API key[^\n]*\n\n/m, ''],
    [/^\*\*DeepSeek 服务端搜索\*\*在同样的面板布局中[^\n]*\n\n/m, ''],
  ],
  [
    [/^Value fields render the effective value[^\n]*\n/m, 'The provider menus are disabled while a failed save is staged.\n'],
    [/^数值字段显示生效值[^\n]*\n/m, '暂存的保存失败时提供方下拉框不可用。\n'],
  ],
  [
    [/^A staged edit to a hidden provider's field is kept and saved\.[^\n]*\n/m, 'Nothing is written until **Save**; leaving the page drops the drafts.\n'],
    [/^对已隐藏提供方字段的暂存编辑会被保留并保存。[^\n]*\n/m, '点击**保存**之前不会写入任何内容；离开页面即丢弃草稿。\n'],
  ],
  [
    [
      /^The Host half is an empty `apply`[^\n]*\n/m,
      "The Host half is an empty `apply`, present only so the package holds a Loader row the client module system serves the browser half for. The browser half binds the `web` namespace through `ctx.configForms.get` and keeps one shared `SettingsFormModel` of `ui-primitives` in `WebSearchCardController`. The menus stage `searchProvider` and `fetchProvider` in `web`; a target equal to the composed value stages a reset instead, and so does the **Automatic** entry, which the menu offers while the composed `base` has no value for that field. The provider list comes from `remote.web.listProviders`, which keeps registration order; the controller moves the registered official providers to the front in its fixed order and keeps the rest in Host order. The list is read at construction, on each `web/providers-changed` event, on `connection/reset`, and when the `web` namespace becomes served; only the latest read publishes, a failed read keeps the previous list and sets the snapshot's `providersFailed` until a later read succeeds, and before the first successful answer a menu holds only the selected id. The face's `retryProviders` re-reads through the same sequence and disposal checks. `WebSearchCard` renders the provider menus with one local menu button over the `Menu` primitive. The page registers `WebSearchCard` into the Plugins page's `plugins.item` slot through `ctx.configForms.whileServed([web])`.\n",
    ],
    [
      /^宿主半侧是一个空的 `apply`[^\n]*\n/m,
      '宿主半侧是一个空的 `apply`，只为让本包占一条 Loader 行，客户端模块系统据此送出浏览器半侧。浏览器半侧通过 `ctx.configForms.get` 绑定 `web` 命名空间，在 `WebSearchCardController` 里维护一个 `ui-primitives` 共享的 `SettingsFormModel`。下拉框在 `web` 中暂存 `searchProvider` 和 `fetchProvider`；目标值等于组合值时改为暂存重置；组合的 `base` 对该字段没有值时，下拉框提供**自动选择**项，选中它同样暂存重置。提供方列表来自 `remote.web.listProviders`，该列表保持注册顺序；控制器把已注册的官方提供方按固定顺序移到最前，其余保持 Host 顺序。列表在构造时、每次 `web/providers-changed` 事件、`connection/reset` 以及 `web` 命名空间开始被服务时读取；只有最新一次读取会发布，读取失败时保留上一份列表，并在快照中设置 `providersFailed`，直到之后某次读取成功；首次成功应答前下拉框只包含已选 id。面上的 `retryProviders` 沿用同一套序号与释放检查重新读取。`WebSearchCard` 用基于 `Menu` 基础组件的本地下拉按钮渲染提供方下拉框。页面通过 `ctx.configForms.whileServed([web])` 把 `WebSearchCard` 注册进插件页的 `plugins.item` slot。\n',
    ],
  ],
  [
    [/^- \[credentials\]\(\.\.\/\.\.\/credentials\/README\.md\)[^\n]*\n- \[web-deepseek-api\][^\n]*\n/m, ''],
    [/^- \[credentials\]\(\.\.\/\.\.\/credentials\/README\.zh\.md\)[^\n]*\n- \[web-deepseek-api\][^\n]*\n/m, ''],
  ],
  [
    [
      / and so does automatic Search selection when the Host does not register the DeepSeek provider it prefers for the conversation's model\. The line under automatic Search selection is fixed copy that describes the Host with both DeepSeek search providers registered\./,
      ' and so does automatic Search selection.',
    ],
    [/；Host 没有注册它为会话模型优先选用的 DeepSeek 提供方时，搜索的自动选择同样如此。搜索自动选择下方的说明是固定文案，描述的是两个 DeepSeek 搜索提供方都已注册的 Host。/, '；搜索的自动选择同样如此。'],
  ],
  [
    [/\n- \*\*Billing availability is not shown\*\*[^\n]*\n/, ''],
    [/\n- \*\*不显示计费方式是否可用\*\*[^\n]*\n/, ''],
  ],
]

/**
 * Removes what the deleted DeepSeek Search API, Fetch API and server-side search providers left on the web search page:
 * the `web-deepseek-api` and `web-search-deepseek` namespaces, the result count, billing menus, legacy key, endpoint and
 * search-limit controls, the credential reads behind them, their locale keys, tests and README text. The page keeps the
 * two provider menus over the `web` namespace; automatic Search selection states the web service's remaining rule.
 */
export const removeWebSearchAccountSettings = defineRule({
  id: 'leftovers/web-search-settings',
  phase: 'detach',
  description: 'Remove the DeepSeek Search/Fetch API, server-side search and billing controls, namespaces, copy and tests from the web search page',
  apply: (ctx) =>
    mergeResults(
      editCounted(ctx, `${CLIENT}/web-search-card-controller.ts`, CONTROLLER),
      editCounted(ctx, `${CLIENT}/WebSearchCard.tsx`, CARD),
      editCounted(ctx, `${CLIENT}/index.ts`, INDEX),
      editCounted(ctx, `${CLIENT}/locales.ts`, LOCALES_FILE),
      replaceLocaleValue(ctx, `${CLIENT}/locales.ts`, 'searchAutoHint', SEARCH_AUTO_HINT),
      editCounted(ctx, `${CLIENT}/WebSearchCard.module.css`, STYLES),
      editCounted(ctx, `${PKG}/tests/card.client.spec.tsx`, CARD_SPEC),
      removeTestCases(ctx, [`${PKG}/tests/card.client.spec.tsx`], CARD_CASES),
      editCounted(ctx, `${PKG}/tests/controller.client.spec.ts`, CONTROLLER_SPEC),
      editCounted(ctx, `${PKG}/tests/apply.client.spec.ts`, APPLY_SPEC),
      removeTestCases(ctx, [`${PKG}/tests/apply.client.spec.ts`], [/it\('re-reads the credentials when the Host reports/]),
      editCounted(ctx, `${PKG}/README.md`, README.map(([en]) => en)),
      editCounted(ctx, `${PKG}/README.zh.md`, README.map(([, zh]) => zh)),
    ),
})

const VOICE_LOCALES = 'packages/experimental/client-ui-voice-input/src/client/locales.ts'
const VOICE_BUNDLE = 'packages/experimental/voice-input-bundle'
const MODEL_SELECTION_LOCALES = 'packages/client/ui-model-selection/src/client/locales.ts'
const SETTINGS_MODELS = 'packages/client/ui-settings-models'

/**
 * Voice input copy that named DeepSeek sign-in, API keys, balance and top-up. The deleted DeepSeek cloud recognizer
 * leaves no cloud provider in the tree, so the copy describes any cloud recognition provider a plugin registers.
 */
const VOICE_COPY: Record<string, Record<string, string>> = {
  'selection.autoHelp': {
    en: "'Automatic uses cloud recognition while a cloud provider is ready, and local recognition otherwise.'",
    zh: "'自动：有就绪的云端识别提供方时使用云端识别，否则使用本地识别'",
    ja: "'自動：クラウド認識プロバイダーの準備ができている間はクラウド認識、それ以外はローカル認識を使います。'",
    es: "'Automático usa el reconocimiento en la nube mientras haya un proveedor en la nube listo, y el local en caso contrario.'",
    fr: "\"Automatique utilise la reconnaissance cloud lorsqu'un fournisseur cloud est prêt, et la reconnaissance locale sinon.\"",
    de: "'Automatisch verwendet die Cloud-Erkennung, solange ein Cloud-Anbieter bereit ist, andernfalls die lokale Erkennung.'",
    ru: "'Автоматический режим использует облачное распознавание, пока готов облачный поставщик, и локальное в остальных случаях.'",
    pt: "'O modo automático usa o reconhecimento na nuvem enquanto houver um fornecedor na nuvem pronto, e o local nos restantes casos.'",
  },
  'unavailable.sign-in-required': {
    en: "\"Sign in to the provider's account to use it. No model download is needed.\"",
    zh: "'登录该提供方的账号后即可使用，无需下载模型'",
    ja: "'プロバイダーのアカウントにログインすると利用できます。モデルのダウンロードは不要です。'",
    es: "'Inicia sesión en la cuenta del proveedor para usarlo. No hace falta descargar modelos.'",
    fr: "\"Connectez-vous au compte du fournisseur pour l'utiliser. Aucun téléchargement de modèle n'est nécessaire.\"",
    de: "'Melden Sie sich beim Konto des Anbieters an, um sie zu verwenden. Es muss kein Modell heruntergeladen werden.'",
    ru: "'Войдите в аккаунт поставщика, чтобы пользоваться им. Скачивать модели не нужно.'",
    pt: "'Inicie sessão na conta do fornecedor para o utilizar. Não é necessário transferir modelos.'",
  },
  'signIn': {
    en: "'Sign in'", zh: "'登录'", ja: "'ログイン'", es: "'Iniciar sesión'", fr: "'Se connecter'", de: "'Anmelden'", ru: "'Войти'", pt: "'Iniciar sessão'",
  },
  'signInPrompt.title': {
    en: "'Cloud recognition requires signing in'",
    zh: "'云端识别需要登录'",
    ja: "'クラウド認識にはログインが必要です'",
    es: "'El reconocimiento en la nube requiere iniciar sesión'",
    fr: "'La reconnaissance cloud nécessite une connexion'",
    de: "'Die Cloud-Erkennung erfordert eine Anmeldung'",
    ru: "'Для облачного распознавания нужно войти'",
    pt: "'O reconhecimento na nuvem requer iniciar sessão'",
  },
  'signInPrompt.body': {
    en: "'A cloud recognition provider is selected. Sign in to its account to use it without downloading models.'",
    zh: "'当前选择了云端识别提供方。登录其账号后即可使用，无需下载模型'",
    ja: "'クラウド認識プロバイダーが選択されています。そのアカウントにログインすると、モデルをダウンロードせずに利用できます。'",
    es: "'Hay un proveedor de reconocimiento en la nube seleccionado. Inicia sesión en su cuenta para usarlo sin descargar modelos.'",
    fr: "\"Un fournisseur de reconnaissance cloud est sélectionné. Connectez-vous à son compte pour l'utiliser sans télécharger de modèle.\"",
    de: "'Ein Cloud-Erkennungsanbieter ist ausgewählt. Melden Sie sich bei seinem Konto an, um ihn ohne Modell-Download zu verwenden.'",
    ru: "'Выбран поставщик облачного распознавания. Войдите в его аккаунт, чтобы пользоваться им без загрузки моделей.'",
    pt: "'Está selecionado um fornecedor de reconhecimento na nuvem. Inicie sessão na sua conta para o utilizar sem transferir modelos.'",
  },
  'choicePrompt.body': {
    en: "'Sign in to a cloud recognition provider to use it without downloading models. You can also download a local model so recordings stay on the machine running DSH.'",
    zh: "'登录云端识别提供方即可使用云端识别，无需下载模型。也可以下载本地模型，录音只在运行 DSH 的机器上识别。'",
    ja: "'クラウド認識プロバイダーにログインすると、モデルをダウンロードせずにクラウド認識を使えます。ローカルモデルをダウンロードして、DSH を実行しているマシン上だけで認識することもできます。'",
    es: "'Inicia sesión en un proveedor de reconocimiento en la nube para usarlo sin descargar modelos. También puedes descargar un modelo local para que las grabaciones se reconozcan solo en la máquina que ejecuta DSH.'",
    fr: "'Connectez-vous à un fournisseur de reconnaissance cloud pour l’utiliser sans télécharger de modèle. Vous pouvez aussi télécharger un modèle local afin que les enregistrements soient reconnus uniquement sur la machine qui exécute DSH.'",
    de: "'Melden Sie sich bei einem Cloud-Erkennungsanbieter an, um ihn ohne Modell-Download zu verwenden. Sie können auch ein lokales Modell herunterladen, damit Aufnahmen nur auf dem Rechner erkannt werden, auf dem DSH läuft.'",
    ru: "'Войдите в аккаунт поставщика облачного распознавания, чтобы пользоваться им без загрузки моделей. Можно также скачать локальную модель, чтобы записи распознавались только на компьютере, где запущен DSH.'",
    pt: "'Inicie sessão num fornecedor de reconhecimento na nuvem para o utilizar sem transferir modelos. Também pode transferir um modelo local para que as gravações sejam reconhecidas apenas na máquina que executa o DSH.'",
  },
  'failure.sign-in-required': {
    en: "'Your sign-in has expired. Sign in again.'",
    zh: "'登录已失效，请重新登录'",
    ja: "'ログインの有効期限が切れました。もう一度ログインしてください。'",
    es: "'Tu sesión ha caducado. Vuelve a iniciar sesión.'",
    fr: "'Votre connexion a expiré. Reconnectez-vous.'",
    de: "'Ihre Anmeldung ist abgelaufen. Melden Sie sich erneut an.'",
    ru: "'Сеанс истёк. Войдите снова.'",
    pt: "'A sua sessão expirou. Inicie sessão novamente.'",
  },
  'failure.quota-exceeded': {
    en: "'The cloud recognition quota is used up. Use local recognition, or try again later.'",
    zh: "'云端识别额度已用完，可改用本地识别，或稍后重试'",
    ja: "'クラウド認識の利用枠を使い切りました。ローカル認識を使うか、後でもう一度お試しください。'",
    es: "'Se agotó la cuota del reconocimiento en la nube. Usa el reconocimiento local o vuelve a intentarlo más tarde.'",
    fr: "'Le quota de reconnaissance cloud est épuisé. Utilisez la reconnaissance locale ou réessayez plus tard.'",
    de: "'Das Kontingent der Cloud-Erkennung ist aufgebraucht. Verwenden Sie die lokale Erkennung oder versuchen Sie es später erneut.'",
    ru: "'Квота облачного распознавания исчерпана. Используйте локальное распознавание или повторите попытку позже.'",
    pt: "'A quota do reconhecimento na nuvem esgotou-se. Use o reconhecimento local ou tente novamente mais tarde.'",
  },
  'failure.api-key-invalid': {
    en: "\"The cloud provider's API key is invalid. Check it in the provider's settings.\"",
    zh: "'云端提供方的 API Key 无效，请在提供方设置中检查'",
    ja: "'クラウドプロバイダーの API キーが無効です。プロバイダーの設定で確認してください。'",
    es: "'La clave de API del proveedor en la nube no es válida. Revísala en los ajustes del proveedor.'",
    fr: "\"La clé API du fournisseur cloud n'est pas valide. Vérifiez-la dans les réglages du fournisseur.\"",
    de: "'Der API-Schlüssel des Cloud-Anbieters ist ungültig. Prüfen Sie ihn in den Einstellungen des Anbieters.'",
    ru: "'Ключ API облачного поставщика недействителен. Проверьте его в настройках поставщика.'",
    pt: "'A chave de API do fornecedor na nuvem não é válida. Verifique-a nas definições do fornecedor.'",
  },
  'cloudBilling': {
    en: "'Cloud recognition can be billed by its provider.'",
    zh: "'云端识别可能由其提供方收费。'",
    ja: "'クラウド認識にはプロバイダーによる料金が発生する場合があります。'",
    es: "'El reconocimiento en la nube puede tener coste según su proveedor.'",
    fr: "'La reconnaissance cloud peut être facturée par son fournisseur.'",
    de: "'Die Cloud-Erkennung kann vom Anbieter berechnet werden.'",
    ru: "'Облачное распознавание может оплачиваться у его поставщика.'",
    pt: "'O reconhecimento na nuvem pode ter custos cobrados pelo seu fornecedor.'",
  },
}

/** Voice input bundle description per locale file: local recognition plus any registered cloud provider. */
const BUNDLE_DESCRIPTION: Record<string, string> = {
  en: 'Dictate with the local SenseVoice model, or with a cloud recognition provider that a plugin registers.',
  zh: '下载本地 SenseVoice 模型转写录音，也可以使用插件注册的云端识别提供方。',
  ja: 'ローカルの SenseVoice モデル、またはプラグインが登録したクラウド認識プロバイダーで音声入力できます。',
  es: 'Dicta con el modelo local SenseVoice o con un proveedor de reconocimiento en la nube que registre un complemento.',
  fr: "Dictez avec le modèle local SenseVoice, ou avec un fournisseur de reconnaissance cloud qu'un plugin enregistre.",
  de: 'Diktieren Sie mit dem lokalen SenseVoice-Modell oder mit einem Cloud-Erkennungsanbieter, den ein Plugin registriert.',
  ru: 'Диктуйте с локальной моделью SenseVoice или с поставщиком облачного распознавания, которого регистрирует плагин.',
  pt: 'Dite com o modelo local SenseVoice ou com um fornecedor de reconhecimento na nuvem registado por um plugin.',
}

/** The comment form of a `sign-in-required` reason, shared by the speech, synthesis and reading types. */
const SIGN_IN_REASON = 'the provider needs its account sign-in or credentials.'

/** The welcome notice sentence about the upstream desktop app, which the web-only fork does not ship. */
const DESKTOP_SENTENCE: Record<string, string> = {
  en: ' The new desktop app now targets a broad range of users, while developer-related advanced features can be enabled in the settings.',
  zh: '现在，新的桌面端面向广泛用户，开发者相关的进阶功能可在配置中开启使用。',
  ja: '新しいデスクトップアプリは幅広いユーザーを対象としていますが、開発者向けの高度な機能は設定で有効にできます。',
  es: ' La nueva aplicación de escritorio ahora está dirigida a una amplia gama de usuarios, mientras que las funciones avanzadas relacionadas con los desarrolladores se pueden habilitar en la configuración.',
  fr: " La nouvelle application de bureau cible désormais un large éventail d'utilisateurs, tandis que les fonctionnalités avancées liées aux développeurs peuvent être activées dans les paramètres.",
  de: ' Die neue Desktop-App richtet sich nun an ein breites Nutzerspektrum, während entwicklerbezogene erweiterte Funktionen in den Einstellungen aktiviert werden können.',
  ru: ' Новое настольное приложение теперь ориентировано на широкий круг пользователей, а расширенные функции, связанные с разработчиком, можно включить в настройках.',
  pt: ' O novo aplicativo de desktop agora é direcionado a uma ampla gama de usuários, enquanto recursos avançados relacionados ao desenvolvedor podem ser habilitados nas configurações.',
}

/** Voice input bundle README paragraphs: [English, Chinese] edits. */
const BUNDLE_README: Array<[en: Edit, zh: Edit]> = [
  [
    ['composes a speech Service Definition, DeepSeek cloud and local SenseVoice providers,', 'composes a speech Service Definition, the local SenseVoice provider,'],
    ['组合语音服务定义、DeepSeek 云端与本地 SenseVoice Provider、', '组合语音服务定义、本地 SenseVoice Provider、'],
  ],
  [
    [
      'With a DeepSeek account or API key, cloud recognition is ready and no prompt appears. Without either, a dialog offers Sign in to DeepSeek, Download local model, and Later when the local models need preparation;',
      'When the local models need preparation, a dialog offers Download local model and Later;',
    ],
    ['有 DeepSeek 账号或 API Key 时，云端识别已就绪，不弹提示。两者都没有且本地模型需要准备时，弹窗提供“登录 DeepSeek”“下载本地模型”和“稍后”；', '本地模型需要准备时，弹窗提供“下载本地模型”和“稍后”；'],
  ],
  [
    [
      /^Recognition defaults to Automatic: a signed-in DeepSeek account[^\n]*\n/m,
      'Recognition defaults to Automatic: a ready cloud recognition provider that a plugin registers, otherwise the local SenseVoice provider.\n',
    ],
    [/^识别服务默认为“自动”：已登录 DeepSeek 账号[^\n]*\n/m, '识别服务默认为“自动”：有插件注册且已就绪的云端识别 Provider 时使用它，否则使用本地 SenseVoice Provider。\n'],
  ],
  [
    ['- The bundle supplies one cloud and one local recognizer.', '- The bundle supplies one local recognizer.'],
    ['- 此 Bundle 提供一个云端识别器和一个本地识别器。', '- 此 Bundle 提供一个本地识别器。'],
  ],
]

/**
 * Rewords the copy that sold deleted DeepSeek features — voice input sign-in, API key, balance and top-up copy, the
 * voice input bundle's DeepSeek cloud description, the model picker's unused `provider.account` group name, the models
 * page's unused DeepSeek onboarding description and the welcome notice's desktop-app sentence — and the comments that
 * describe them, so no locale or source names a DeepSeek account, key or service the fork no longer has.
 */
export const rewordAccountFeatureCopy = defineRule({
  id: 'leftovers/account-feature-copy',
  phase: 'detach',
  description: 'Reword voice input, bundle, model picker and welcome copy that named deleted DeepSeek account, key, balance and desktop features',
  apply: (ctx) => {
    const results: RuleResult[] = Object.entries(VOICE_COPY).map(([key, values]) => replaceLocaleValue(ctx, VOICE_LOCALES, key, values))
    const json: Edit[][] = LOCALES.map(() => [])
    return mergeResults(
      ...results,
      editCounted(ctx, 'packages/experimental/client-ui-voice-input/src/client/guidance.ts', [
        ['`sign-in`: the selected cloud provider needs a DeepSeek account;', '`sign-in`: the selected cloud provider needs its account sign-in;'],
      ]),
      editCounted(ctx, 'packages/experimental/speech-to-text/src/types.ts', [
        ['`sign-in-required`: neither a\n * DeepSeek account sign-in nor a DeepSeek API key is available.', `\`sign-in-required\`:\n * ${SIGN_IN_REASON}`],
      ]),
      editCounted(ctx, 'packages/experimental/text-to-speech/src/types.ts', [
        ['`sign-in-required`: neither a DeepSeek account sign-in nor a\n * DeepSeek API key is available.', `\`sign-in-required\`: ${SIGN_IN_REASON}`],
      ]),
      editCounted(ctx, 'packages/experimental/read-aloud/src/types.ts', [
        ['`sign-in-required`: neither a DeepSeek account\n * sign-in nor a DeepSeek API key is available.', `\`sign-in-required\`:\n * ${SIGN_IN_REASON}`],
      ]),
      editCounted(ctx, 'packages/web/web/src/types.ts', [
        ['result-count control (the DeepSeek Search API\'s `count`) should apply it', 'result-count control should apply it'],
      ]),
      editCounted(ctx, `${VOICE_BUNDLE}/package.json`, [
        ['"Experimental voice input with DeepSeek cloud recognition through a DeepSeek account or API key, and optional local SenseVoice"', '"Experimental voice input with local SenseVoice recognition and any registered cloud recognition provider"'],
      ]),
      ...LOCALES.map((locale, index) => {
        json[index]!.push([/("description": )"[^"\n]*"/, `$1${JSON.stringify(BUNDLE_DESCRIPTION[locale])}`])
        return editCounted(ctx, `${VOICE_BUNDLE}/locale/${locale}.json`, json[index]!)
      }),
      editCounted(ctx, `${VOICE_BUNDLE}/README.md`, BUNDLE_README.map(([en]) => en)),
      editCounted(ctx, `${VOICE_BUNDLE}/README.zh.md`, BUNDLE_README.map(([, zh]) => zh)),
      // The cloud guide link left with the deleted DeepSeek docs URL (rule 78); its case keeps the cost and help checks.
      editCounted(ctx, 'packages/experimental/client-ui-voice-input/tests/cloud.client.spec.tsx', [
        ['explains its current choice, cost, and guide', 'explains its current choice and cost'],
        [/^ {4}const guide = screen\.getByRole<HTMLAnchorElement>\('link', \{ name: zh\.cloudGuide \}\)\n {4}expect\(\[guide\.href, [^\n]*\n/m, ''],
      ]),
      editCounted(ctx, MODEL_SELECTION_LOCALES, [[/^ {2}'provider\.account': [^\n]*\n/m, '', LOCALES.length]]),
      removeTestCases(ctx, ['packages/client/ui-model-selection/tests/model-select.client.spec.tsx'], [/localizes the account group/]),
      // The removed case was the file's only reader of `en`; `en:` property keys keep the import pruner from noticing.
      editCounted(ctx, 'packages/client/ui-model-selection/tests/model-select.client.spec.tsx', [
        ["import { en, zh } from '../src/client/locales.ts'", "import { zh } from '../src/client/locales.ts'"],
      ]),
      editCounted(ctx, `${SETTINGS_MODELS}/src/client/locales.ts`, [
        [/^ {2}'?onboardingDescription'?: [^\n]*\n/m, '', LOCALES.length],
        ...LOCALES.map((locale): Edit => [DESKTOP_SENTENCE[locale]!, '']),
      ]),
      editCounted(ctx, `${SETTINGS_MODELS}/tests/welcome-notice.client.spec.tsx`, [[DESKTOP_SENTENCE.en!, '']]),
      editCounted(ctx, 'apps/web/tests/scaffold.ts', [[DESKTOP_SENTENCE.zh!, '']]),
      editCounted(ctx, 'apps/web/tests/expected/onboarding-deepseek-config/welcome.expected.md', [[DESKTOP_SENTENCE.zh!, '']]),
    )
  },
})

const MODEL_SELECTION_TESTS = 'packages/client/ui-model-selection/tests'

/**
 * Removes test cases of model-picker and web-service behavior that rule 76 deleted with the DeepSeek routes — account
 * and official provider ordering and headings, the hidden `off` effort on DeepSeek routes, model-switch analytics, and
 * route-preferred search provider selection — and the expected output only those cases wrote. Other rows of a
 * parameterized case stay.
 */
export const removeObsoleteRouteTests = defineRule({
  id: 'leftovers/obsolete-route-tests',
  phase: 'detach',
  description: 'Remove tests of deleted DeepSeek route ordering, off-effort hiding, model-switch analytics and route-preferred search',
  apply: (ctx) =>
    mergeResults(
      editCounted(ctx, `${MODEL_SELECTION_TESTS}/model-select.client.spec.tsx`, [
        [/^ {4}\{ provider: 'deepseek-(?:official|account)', defaultEffort: 'high', rows: \['Low', 'High'\] \},\n/gm, '', 2],
      ]),
      removeTestCases(ctx, [`${MODEL_SELECTION_TESTS}/model-select.client.spec.tsx`], [
        /names a saved off selection on a DeepSeek route/,
        /places account and official models before third-party models/,
      ]),
      deletePaths(ctx, [`${MODEL_SELECTION_TESTS}/expected/account-first.txt`]),
      removeTestCases(ctx, [`${MODEL_SELECTION_TESTS}/browser-plugin.client.spec.ts`], [
        /orders popup provider groups account-first/,
        /localizes account provider headings/,
        /reports accepted switches with blank=/,
      ]),
      removeTestCases(ctx, ['packages/web/web/tests/web.spec.ts'], [
        /runs Messages search for a model request on the %s route/,
        /runs the Search API for %s/,
        /still fails as ambiguous when the preferred provider is not registered/,
        /asks the provider preferred for the request route when none is configured/,
      ]),
    ),
})
