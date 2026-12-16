import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { defaultModel, deleteProviderPackages, removeProviderRows } from '../rules/30-remove-deepseek-provider.ts'
import {
  deleteFeaturePackages,
  dropDeepSeekSpeechOrder,
  removeFeatureRows,
  removeLocaleLinks,
  removeTranslatorProvider,
  removeUiImports,
  removeVoiceGuideLink,
} from '../rules/40-remove-deepseek-features.ts'
import { makeTree } from './helpers.ts'

const pkg = (name: string) => `{"name":"${name}"}\n`
const rows = (...ids: string[]) =>
  `- insert:\n${ids.map((id) => `    - id: ${id}\n      name: '@deepseek-ai/dsh-${id}'\n`).join('')}    - id: keep\n      name: k\n`

const PROVIDERS = [
  'llm/llm-deepseek',
  'llm/llm-deepseek-account',
  'llm/llm-deepseek-api-key',
  'llm/deepseek-llm-api-extensions',
  'llm/plugin-package-inventory-deepseek',
  'account/deepseek-account',
  'account/deepseek-auth',
  'account/deepseek-chat-import',
]

const FEATURES = [
  'web/web-deepseek-api',
  'web/web-search-deepseek',
  'experimental/speech-to-text-deepseek',
  'experimental/text-to-speech-deepseek',
  'experimental/client-ui-read-aloud',
  'client/ui-settings-account',
  'client/ui-account-notifications',
]

const packageFiles = (dirs: string[]) =>
  Object.fromEntries(dirs.map((d) => [`packages/${d}/package.json`, pkg(`@x/${d.split('/')[1]}`)]))

describe('provider rules', () => {
  it('deletes the eight provider packages', async () => {
    const ctx = RepoContext.load(makeTree(packageFiles(PROVIDERS)))
    expect((await deleteProviderPackages.apply(ctx)).matched).toBe(8)
    for (const d of PROVIDERS) expect(ctx.exists(`packages/${d}`)).toBe(false)
  })

  it('removes provider rows from every bundle and keeps others', async () => {
    const root = makeTree({
      'packages/bundle/base/cordis.patch.yml': rows('deepseek-llm-api-extensions', 'deepseek-account', 'deepseek-auth', 'llm-deepseek-account'),
      'packages/bundle/sdk-minimal/cordis.patch.yml': rows('plugin-package-inventory-deepseek', 'llm-deepseek'),
      'packages/bundle/web-app/cordis.patch.yml': rows('deepseek-chat-import'),
      'packages/bundle/headless/cordis.patch.yml': '- id: deepseek-account\n  disabled: true\n\n- id: keep\n',
    })
    const ctx = RepoContext.load(root)
    const result = await removeProviderRows.apply(ctx)
    expect(result.matched).toBe(8)
    expect(result.changed).toHaveLength(4)
    expect(readFileSync(join(root, 'packages/bundle/headless/cordis.patch.yml'), 'utf8')).toBe('- id: keep\n')
    expect(readFileSync(join(root, 'packages/bundle/base/cordis.patch.yml'), 'utf8')).not.toMatch(/deepseek/)
  })

  const base = `- insert:\n    - id: agent-default-model\n      name: '@deepseek-ai/dsh-agent-default-model'\n      config:\n        provider: deepseek-official\n        model: deepseek-flash\n        reasoningEffort: high\n    - id: keep\n      name: k\n`
  const source = (required: boolean) =>
    `static Config = z.object({\n  provider: z.string()${required ? '.required()' : ''}.volatile(),\n  model: z.string()${required ? '.required()' : ''}.volatile(),\n})\n`

  it('keeps the agent-default-model row with an empty selection when its schema requires provider and model', async () => {
    const root = makeTree({
      'packages/core/agent-default-model/src/index.ts': source(true),
      'packages/bundle/base/cordis.patch.yml': base,
    })
    const result = await defaultModel.apply(RepoContext.load(root))
    expect(result.matched).toBe(2)
    expect(result.notes?.[0]).toContain('empty strings')
    const text = readFileSync(join(root, 'packages/bundle/base/cordis.patch.yml'), 'utf8')
    expect(text).toContain(`config:\n        provider: ""\n        model: ""\n        reasoningEffort: high\n    - id: keep`)
    expect(text).not.toMatch(/deepseek-official|deepseek-flash/)
  })

  it('removes only provider and model keys when the schema makes them optional', async () => {
    const root = makeTree({
      'packages/core/agent-default-model/src/index.ts': source(false),
      'packages/bundle/base/cordis.patch.yml': base,
    })
    const result = await defaultModel.apply(RepoContext.load(root))
    expect(result.matched).toBe(2)
    expect(result.notes?.[0]).toContain('removed the two keys')
    const text = readFileSync(join(root, 'packages/bundle/base/cordis.patch.yml'), 'utf8')
    expect(text).toContain('id: agent-default-model')
    expect(text).toContain('reasoningEffort: high')
    expect(text).not.toMatch(/deepseek-official|deepseek-flash/)
  })
})

describe('default model schema classification', () => {
  it('fails loud when the schema form is not recognized', async () => {
    const root = makeTree({
      'packages/core/agent-default-model/src/index.ts': 'static Config = z.object({ provider: z.custom(), model: z.custom() })\n',
      'packages/bundle/base/cordis.patch.yml': '- id: agent-default-model\n',
    })
    await expect(Promise.resolve().then(() => defaultModel.apply(RepoContext.load(root)))).rejects.toMatchObject({
      code: 'parse',
      ruleId: 'provider/default-model',
    })
  })
})

describe('feature rules', () => {
  it('deletes the seven feature packages and keeps voice input', async () => {
    const ctx = RepoContext.load(makeTree({ ...packageFiles([...FEATURES, 'experimental/client-ui-voice-input']) }))
    expect((await deleteFeaturePackages.apply(ctx)).matched).toBe(7)
    expect(ctx.exists('packages/experimental/client-ui-voice-input')).toBe(true)
    expect(ctx.exists('packages/experimental/client-ui-read-aloud')).toBe(false)
  })

  it('removes feature rows from bundles and experimental bundles', async () => {
    const root = makeTree({
      'packages/bundle/base/cordis.patch.yml': rows('web-search-deepseek', 'web-deepseek-api'),
      'packages/bundle/web-app/cordis.patch.yml': rows('ui-settings-account', 'ui-account-notifications'),
      'packages/experimental/voice-input-bundle/cordis.patch.yml': rows('speech-to-text-deepseek'),
      'packages/experimental/read-aloud-bundle/cordis.patch.yml': rows('text-to-speech-deepseek', 'ui-read-aloud'),
    })
    const result = await removeFeatureRows.apply(RepoContext.load(root))
    expect(result.matched).toBe(7)
    expect(result.changed).toHaveLength(4)
  })

  it('removes deepseek-asr from the voice input autoOrder', async () => {
    const root = makeTree({
      'packages/experimental/voice-input-bundle/cordis.patch.yml':
        '- insert:\n    - id: speech-to-text\n      config:\n        autoOrder: [deepseek-asr, sensevoice-local]\n',
    })
    expect((await dropDeepSeekSpeechOrder.apply(RepoContext.load(root))).matched).toBe(1)
    expect(readFileSync(join(root, 'packages/experimental/voice-input-bundle/cordis.patch.yml'), 'utf8')).toContain(
      'autoOrder: [ sensevoice-local ]',
    )
  })

  it('removes imports of deleted packages and keeps others', async () => {
    const root = makeTree({
      'packages/client/ui-settings-models/src/client/Card.ts':
        "import { a } from '@deepseek-ai/dsh-client-ui-settings-account/client'\nimport { b } from '@deepseek-ai/dsh-other'\nexport const c = b\nexport const d = a\n",
    })
    const ctx = RepoContext.load(root)
    expect((await removeUiImports.apply(ctx)).matched).toBe(1)
    const text = readFileSync(join(root, 'packages/client/ui-settings-models/src/client/Card.ts'), 'utf8')
    expect(text).not.toContain('settings-account')
    expect(text).toContain('dsh-other')
  })

  it('deletes the translator provider and its import', async () => {
    const root = makeTree({
      'packages/experimental/translator/src/deepseek.ts': 'export const x = 1\n',
      'packages/experimental/translator/src/index.ts':
        "import { x } from './deepseek.ts'\nexport function f() { return 1 }\nexport const y = x\n",
    })
    const ctx = RepoContext.load(root)
    expect((await removeTranslatorProvider.apply(ctx)).matched).toBe(2)
    expect(ctx.exists('packages/experimental/translator/src/deepseek.ts')).toBe(false)
    expect(readFileSync(join(root, 'packages/experimental/translator/src/index.ts'), 'utf8')).not.toContain('deepseek')
  })

  it('deletes locale keys with DeepSeek URLs in all three packages', async () => {
    const root = makeTree({
      'packages/client/ui-settings-models/src/client/locales.ts':
        "export const en = {\n  keep: 'k',\n  deepSeekBaseUrl: 'https://api.deepseek.com/anthropic (x)',\n}\n",
      'packages/client/ui-settings-web-search/src/client/locales.ts':
        "type K =\n  | 'a' | 'searchGuide' | 'searchGuideUrl'\nexport const en = {\n  searchGuideUrl: 'https://api-docs.deepseek.com/guides/search',\n}\n",
      'packages/experimental/client-ui-voice-input/src/client/locales.ts':
        "export const en = {\n  'cloudGuideUrl': 'https://api-docs.deepseek.com/guides/asr',\n  'cloudGuide': 'g',\n}\n",
    })
    expect((await removeLocaleLinks.apply(RepoContext.load(root))).matched).toBe(4)
    const read = (p: string) => readFileSync(join(root, p), 'utf8')
    expect(read('packages/client/ui-settings-models/src/client/locales.ts')).toBe("export const en = {\n  keep: 'k',\n}\n")
    expect(read('packages/client/ui-settings-web-search/src/client/locales.ts')).toBe(
      "type K =\n  | 'a' | 'searchGuide'\nexport const en = {\n}\n",
    )
    expect(read('packages/experimental/client-ui-voice-input/src/client/locales.ts')).toBe(
      "export const en = {\n  'cloudGuide': 'g',\n}\n",
    )
  })

  it('removes the voice input cloud guide link line', async () => {
    const root = makeTree({
      'packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx':
        "const a = (\n  <p>\n    <a className={css.link} href={props.t('cloudGuideUrl')} rel=\"x\">{props.t('cloudGuide')}</a>\n  </p>\n)\n",
    })
    expect((await removeVoiceGuideLink.apply(RepoContext.load(root))).matched).toBe(1)
    expect(readFileSync(join(root, 'packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx'), 'utf8')).not.toContain(
      'cloudGuideUrl',
    )
  })
})
