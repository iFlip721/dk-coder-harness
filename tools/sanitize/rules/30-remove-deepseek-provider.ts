import { isMap } from 'yaml'
import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { deleteWorkspacePackages } from '../src/helpers/json.ts'
import { editYaml, forEachRow, removeCordisRows } from '../src/helpers/yaml.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

/** DeepSeek model providers, their wire extensions, package inventory and account/auth/chat-import packages. */
const PROVIDER_PACKAGES = [
  'packages/llm/llm-deepseek',
  'packages/llm/llm-deepseek-account',
  'packages/llm/llm-deepseek-api-key',
  'packages/llm/deepseek-llm-api-extensions',
  'packages/llm/plugin-package-inventory-deepseek',
  'packages/account/deepseek-account',
  'packages/account/deepseek-auth',
  'packages/account/deepseek-chat-import',
]

/** Cordis row ids and package names of the packages above. */
const PROVIDER_ROWS = {
  id: [
    'llm-deepseek',
    'llm-deepseek-account',
    'llm-deepseek-api-key',
    'deepseek-llm-api-extensions',
    'plugin-package-inventory-deepseek',
    'deepseek-account',
    'deepseek-auth',
    'deepseek-chat-import',
  ],
  name: [
    '@deepseek-ai/dsh-llm-deepseek',
    '@deepseek-ai/dsh-llm-deepseek-account',
    '@deepseek-ai/dsh-llm-deepseek-api-key',
    '@deepseek-ai/dsh-deepseek-llm-api-extensions',
    '@deepseek-ai/dsh-plugin-package-inventory-deepseek',
    '@deepseek-ai/dsh-deepseek-account',
    '@deepseek-ai/dsh-deepseek-auth',
    '@deepseek-ai/dsh-deepseek-chat-import',
  ],
}

/** Bundle manifests that carry cordis rows of the provider packages. */
const BUNDLE_ROW_FILES = ['packages/bundle/*/cordis.patch.yml', 'packages/bundle/*/cordis.yml']

const DEFAULT_MODEL_SOURCE = 'packages/core/agent-default-model/src/index.ts'

export const deleteProviderPackages = defineRule({
  id: 'provider/delete-packages',
  phase: 'delete',
  description: 'Delete the DeepSeek LLM provider, account, auth and chat-import packages and their dependency references',
  apply: (ctx) => deleteWorkspacePackages(ctx, PROVIDER_PACKAGES),
})

export const removeProviderRows = defineRule({
  id: 'provider/remove-rows',
  phase: 'delete',
  description: 'Remove the DeepSeek provider, account, auth and chat-import rows from the bundle manifests',
  apply: (ctx) => mergeResults(...ctx.glob(BUNDLE_ROW_FILES).map((file) => removeCordisRows(ctx, file, PROVIDER_ROWS))),
})

/** Schema form of a Config field: `required` for `z.string().required()`, `optional` for a plain `z.string()` call. */
function fieldForm(source: string, field: string): 'required' | 'optional' | undefined {
  if (new RegExp(`\\b${field}:\\s*z\\.string\\(\\)\\.required\\(\\)`).test(source)) return 'required'
  if (new RegExp(`\\b${field}:\\s*z\\.string\\(\\)\\.(?:volatile|default|optional)\\(`).test(source)) return 'optional'
  return undefined
}

/**
 * Sets the `provider` and `model` of rows named `agent-default-model` to empty strings. A required Config field
 * accepts the empty string, so the service still loads and its consumers (session and model settings controllers)
 * activate; a turn without a session model then fails with the agent's "no provider/model" error (C4).
 */
function blankDefaultSelection(ctx: RepoContext, file: string): RuleResult {
  return editYaml(ctx, file, (doc) => {
    let count = 0
    forEachRow(doc, (item) => {
      if (item.get('id') !== 'agent-default-model') return
      const config = item.get('config', true)
      if (!isMap(config)) return
      for (const key of ['provider', 'model']) {
        if (!config.has(key)) continue
        config.set(key, '')
        count++
      }
    })
    return count
  })
}

/** Removes the `provider` and `model` keys of the `config` of rows named `agent-default-model`; an emptied `config` goes with them. */
function dropDefaultSelection(ctx: RepoContext, file: string): RuleResult {
  return editYaml(ctx, file, (doc) => {
    let count = 0
    forEachRow(doc, (item) => {
      if (item.get('id') !== 'agent-default-model') return
      const config = item.get('config', true)
      if (!isMap(config)) return
      for (const key of ['provider', 'model']) if (config.delete(key)) count++
      if (config.items.length === 0) item.delete('config')
    })
    return count
  })
}

export const defaultModel = defineRule({
  id: 'provider/default-model',
  phase: 'delete',
  description: 'Drop the DeepSeek default model from agent-default-model: keys when optional, empty strings when required',
  apply(ctx) {
    if (!ctx.exists(DEFAULT_MODEL_SOURCE)) {
      throw new SanitizeError('no-match', `agent-default-model source not found: ${DEFAULT_MODEL_SOURCE}`, 'provider/default-model')
    }
    const source = ctx.read(DEFAULT_MODEL_SOURCE)
    const forms = [fieldForm(source, 'provider'), fieldForm(source, 'model')]
    if (forms.includes(undefined)) {
      throw new SanitizeError(
        'parse',
        `${DEFAULT_MODEL_SOURCE}: cannot classify the provider and model Config fields as required or optional`,
        'provider/default-model',
      )
    }
    const required = forms.includes('required')
    const files = ctx.glob(BUNDLE_ROW_FILES)
    const result = mergeResults(
      ...files.map((file) => (required ? blankDefaultSelection(ctx, file) : dropDefaultSelection(ctx, file))),
    )
    const branch = required
      ? 'agent-default-model Config requires provider and model: set them to empty strings'
      : 'agent-default-model Config makes provider and model optional: removed the two keys'
    return { ...result, notes: [branch] }
  },
})
