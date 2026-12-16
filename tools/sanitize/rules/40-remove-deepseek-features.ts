import { isMap, isScalar, isSeq } from 'yaml'
import type { Node } from 'yaml'
import { deletePaths } from '../src/helpers/paths.ts'
import { deleteWorkspacePackages } from '../src/helpers/json.ts'
import { replaceText } from '../src/helpers/text.ts'
import { removeImportsOf } from '../src/helpers/ts.ts'
import { editYaml, removeCordisRows } from '../src/helpers/yaml.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

/**
 * Feature packages that only reach DeepSeek services.
 *
 * `experimental/client-ui-voice-input` is kept: besides `speech-to-text-deepseek` it serves the local
 * `speech-to-text-sensevoice` backend. `experimental/client-ui-read-aloud` is deleted: its only backend
 * is `text-to-speech-deepseek`.
 */
const FEATURE_PACKAGES = [
  'packages/web/web-deepseek-api',
  'packages/web/web-search-deepseek',
  'packages/experimental/speech-to-text-deepseek',
  'packages/experimental/text-to-speech-deepseek',
  'packages/experimental/client-ui-read-aloud',
  'packages/client/ui-settings-account',
  'packages/client/ui-account-notifications',
]

/** Rows of the feature packages in the bundle manifests. */
const FEATURE_ROWS = {
  id: [
    'web-search-deepseek',
    'web-deepseek-api',
    'speech-to-text-deepseek',
    'text-to-speech-deepseek',
    'ui-read-aloud',
    'ui-settings-account',
    'ui-account-notifications',
  ],
  name: [
    '@deepseek-ai/dsh-web-search-deepseek',
    '@deepseek-ai/dsh-web-deepseek-api',
    '@deepseek-ai/dsh-speech-to-text-deepseek',
    '@deepseek-ai/dsh-text-to-speech-deepseek',
    '@deepseek-ai/dsh-client-ui-read-aloud',
    '@deepseek-ai/dsh-client-ui-settings-account',
    '@deepseek-ai/dsh-client-ui-account-notifications',
  ],
}

const ROW_FILES = ['packages/bundle/*/cordis.patch.yml', 'packages/*/*-bundle/cordis.patch.yml']

/** Specifiers of every DeepSeek provider, account, auth, web, speech and account-UI package. */
const DELETED_PACKAGE_IMPORTS =
  /^@deepseek-ai\/dsh-(?:[a-z-]*deepseek[a-z-]*|client-ui-settings-account|client-ui-account-notifications|client-ui-read-aloud)(?:\/|$)/

/** Client packages whose DeepSeek sections are removed in place instead of deleting the package. */
const SETTINGS_UI_SOURCES = [
  'packages/client/ui-settings-models/src/**',
  'packages/client/ui-settings-web-search/src/**',
  'packages/experimental/client-ui-voice-input/src/**',
]

const TRANSLATOR = 'packages/experimental/translator'
const VOICE_INPUT_BUNDLE = 'packages/experimental/voice-input-bundle/cordis.patch.yml'

export const deleteFeaturePackages = defineRule({
  id: 'features/delete-packages',
  phase: 'delete',
  description: 'Delete the DeepSeek web, speech and account UI packages and their dependency references',
  apply: (ctx) => deleteWorkspacePackages(ctx, FEATURE_PACKAGES),
})

export const removeFeatureRows = defineRule({
  id: 'features/remove-rows',
  phase: 'delete',
  description: 'Remove the DeepSeek web, speech and account UI rows from the bundle manifests',
  apply: (ctx) => mergeResults(...ctx.glob(ROW_FILES).map((file) => removeCordisRows(ctx, file, FEATURE_ROWS))),
})

export const dropDeepSeekSpeechOrder = defineRule({
  id: 'features/voice-input-order',
  phase: 'delete',
  description: 'Remove the deleted DeepSeek speech provider from the voice input autoOrder',
  apply: (ctx) =>
    editYaml(ctx, VOICE_INPUT_BUNDLE, (doc) => {
      let count = 0
      const visit = (seq: Node | null | undefined): void => {
        if (!isSeq(seq)) return
        for (const item of seq.items) {
          if (!isMap(item)) continue
          const insert = item.get('insert', true)
          if (isSeq(insert)) visit(insert)
          if (item.get('id') !== 'speech-to-text') continue
          const config = item.get('config', true)
          const order = isMap(config) ? config.get('autoOrder', true) : undefined
          if (!isSeq(order)) continue
          const before = order.items.length
          order.items = order.items.filter((i) => !(isScalar(i) && i.value === 'deepseek-asr'))
          count += before - order.items.length
        }
      }
      visit(doc.contents as Node)
      return count
    }),
})

export const removeFeatureUi = defineRule({
  id: 'features/remove-ui',
  phase: 'delete',
  description:
    'Remove DeepSeek imports and locale links from the models and web-search settings and voice input, and the translator DeepSeek provider',
  apply(ctx) {
    const imports = removeImportsOf(ctx, SETTINGS_UI_SOURCES, [DELETED_PACKAGE_IMPORTS])
    const translator = removeImportsOf(ctx, [`${TRANSLATOR}/src/**`], ['./deepseek.ts'])
    const translatorSource = deletePaths(ctx, [`${TRANSLATOR}/src/deepseek.ts`])
    const locales = replaceText(
      ctx,
      SETTINGS_UI_SOURCES.map((g) => g.replace('/**', '/**/locales.ts')),
      (text) => {
        let count = 0
        let next = text.replace(/^[ \t]*'?(?:deepSeekBaseUrl|searchGuideUrl|cloudGuideUrl)'?:[^\n]*deepseek\.com[^\n]*\n/gm, () => {
          count++
          return ''
        })
        next = next.replace(/ \| 'searchGuideUrl'/g, () => {
          count++
          return ''
        })
        return { text: next, count }
      },
    )
    const guideLink = replaceText(ctx, ['packages/experimental/client-ui-voice-input/src/**/PreparationCard.tsx'], (text) => {
      let count = 0
      const next = text.replace(/^[ \t]*<a [^\n]*props\.t\('cloudGuideUrl'\)[^\n]*<\/a>\n/gm, () => {
        count++
        return ''
      })
      return { text: next, count }
    })
    const notes = [imports, translator, locales, guideLink].flatMap((r) => r.notes ?? [])
    return { ...mergeResults(imports, translator, translatorSource, locales, guideLink), notes }
  },
})
