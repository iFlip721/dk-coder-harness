/** Model Remote catalog projection and account default-model initialization. */
import { describe, expect, it } from 'vitest'
import { Context } from '@coder-harness/cordis'
import { brandString } from '@coder-harness/dsh-brand'
import LlmRuntime, { LlmAdapter, type ReasoningEffortId } from '@coder-harness/dsh-llm'
import type {
  GenerateOptions, LlmModelInfo, LlmModelReasoningInfo, LlmProviderInfo, LlmResolvedModelInfo, StreamChunk,
} from '@coder-harness/dsh-llm'
import { ModelController } from '../src/models.ts'
import type { ModelCatalogSelection } from '../src/types.ts'

class CatalogAdapter extends LlmAdapter {
  constructor(
    private readonly name: string,
    private readonly models: readonly LlmModelInfo[] | Error,
    private readonly reasoning?: LlmModelReasoningInfo,
    private readonly exactError?: Error,
  ) {
    super()
  }

  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: this.name }
  }

  override listModels(): Promise<readonly LlmModelInfo[]> {
    return this.models instanceof Error ? Promise.reject(this.models) : Promise.resolve(this.models)
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    if (this.exactError !== undefined) return Promise.reject(this.exactError)
    return Promise.resolve({
      provider, id: model, name: model,
      ...this.reasoning === undefined ? {} : { reasoning: this.reasoning },
    })
  }

  override async *stream(_options: GenerateOptions): AsyncIterable<StreamChunk> {
    // Catalog tests never enter provider streaming.
  }
}

const REASONING: LlmModelReasoningInfo = {
  efforts: [
    { id: brandString<ReasoningEffortId>('off'), name: 'Off' },
    { id: brandString<ReasoningEffortId>('high'), name: 'High' },
    { id: brandString<ReasoningEffortId>('max'), name: 'Max' },
  ],
  defaultEffort: brandString<ReasoningEffortId>('high'),
}

/**
 * Mount the model controller over the real LLM registry and an in-memory default.
 * @param options - the optional settings and credential providers.
 * @returns the context and its controller.
 */
async function boot(options: {
  readonly settings?: object
  readonly credentials?: object
} = {}) {
  const ctx = new Context()
  let selection: ModelCatalogSelection = { provider: 'coder-harness-official', model: 'coder-harness-chat' }
  await ctx.plugin(LlmRuntime)
  ctx.provide('agentDefaultModel', {
    currentSelection: () => selection,
    saveSelection: (next: ModelCatalogSelection) => { selection = next; return Promise.resolve() },
  } as never)
  if (options.settings !== undefined) ctx.provide('settings', options.settings as never)
  if (options.credentials !== undefined) ctx.provide('credentials', options.credentials as never)
  await ctx.plugin(ModelController)
  return { ctx, models: ctx.modelController }
}

describe('models catalog', () => {
  it('groups successful providers and isolates provider failures', async () => {
    const { ctx, models } = await boot()
    ctx.llm.registerAdapter(['coder-harness-official'], new CatalogAdapter('Coder-Harness', [
      { provider: 'coder-harness-official', id: 'coder-harness-chat', name: 'Coder-Harness Chat' },
      { provider: 'coder-harness-official', id: 'coder-harness-reasoner', name: 'Coder-Harness Reasoner', description: 'Reasoning model' },
    ], REASONING))
    ctx.llm.registerAdapter(['broken'], new CatalogAdapter('Broken Provider', new Error('catalog offline')))
    ctx.llm.registerAdapter(['metadata-broken'], new CatalogAdapter('Metadata Broken', [
      { provider: 'metadata-broken', id: 'listed', name: 'Listed' },
    ], undefined, new Error('reasoning metadata offline')))
    ctx.llm.registerAdapter(['empty'], new CatalogAdapter('Empty Provider', []))
    ctx.llm.registerAdapter(['duplicate'], new CatalogAdapter('Duplicate Provider', [
      { provider: 'duplicate', id: 'same', name: 'Same' },
      { provider: 'duplicate', id: 'same', name: 'Same Again' },
    ]))
    try {
      expect(await models.catalog()).toEqual({
        default: { provider: 'coder-harness-official', model: 'coder-harness-chat' },
        routableProviders: ['coder-harness-official'],
        groups: [{
          id: 'coder-harness-official',
          name: 'Coder-Harness',
          models: [
            { id: 'coder-harness-chat', name: 'Coder-Harness Chat', reasoning: REASONING },
            { id: 'coder-harness-reasoner', name: 'Coder-Harness Reasoner', description: 'Reasoning model', reasoning: REASONING },
          ],
        }],
        failures: [
          { id: 'broken', name: 'Broken Provider', message: 'catalog offline' },
          { id: 'metadata-broken', name: 'Metadata Broken', message: 'reasoning metadata offline' },
          {
            id: 'duplicate',
            name: 'Duplicate Provider',
            message: 'adapter returned invalid or duplicate model metadata for provider "duplicate"',
          },
        ],
      })
    } finally { await ctx.fiber.dispose() }
  })

  it('preserves optional catalog metadata and string provider failures', async () => {
    const { ctx, models } = await boot()
    ctx.llm.registerAdapter(['plain'], new CatalogAdapter('Plain', [
      { provider: 'plain', id: 'plain-model', name: 'Plain Model' },
      { provider: 'plain', id: 'badged-model', name: 'Badged Model', badge: { text: { en: 'New', zh: '新' }, tone: 'info' } },
    ]))
    ctx.llm.registerAdapter(['described-reasoning'], new CatalogAdapter('Described Reasoning', [
      { provider: 'described-reasoning', id: 'reasoning-model', name: 'Reasoning Model' },
    ], {
      efforts: [{ id: brandString<ReasoningEffortId>('high'), name: 'High', description: 'More thinking' }],
    }))
    ctx.llm.registerAdapter(['string-failure'], new class extends CatalogAdapter {
      override listModels(): Promise<readonly LlmModelInfo[]> {
        // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- non-Error provider normalization is the scenario.
        return Promise.reject('string catalog failure')
      }
    }('String Failure', []))
    try {
      const catalog = await models.catalog()
      expect(catalog.groups).toEqual([
        { id: 'plain', name: 'Plain', models: [
          { id: 'plain-model', name: 'Plain Model' },
          { id: 'badged-model', name: 'Badged Model', badge: { text: { en: 'New', zh: '新' }, tone: 'info' } },
        ] },
        {
          id: 'described-reasoning',
          name: 'Described Reasoning',
          models: [{
            id: 'reasoning-model',
            name: 'Reasoning Model',
            reasoning: { efforts: [{ id: 'high', name: 'High', description: 'More thinking' }] },
          }],
        },
      ])
      expect(catalog.failures).toEqual([
        { id: 'string-failure', name: 'String Failure', message: 'string catalog failure' },
      ])
    } finally { await ctx.fiber.dispose() }
  })
})
