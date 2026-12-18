/** The `dkAnthropicAuth` Remote drives the Anthropic OAuth flow and publishes its notices, prompts, and result. */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@coder-harness/cordis'
import AuthorizationService, { type AuthorizationSession } from '@coder-harness/dsh-authorization'
import { credentialKey, type CredentialInfo, type CredentialRef } from '@coder-harness/dsh-credentials'
import { MemoryCredentials } from '../../../credentials/authorization/tests/memory.ts'
import DkAnthropicAuth from '../src/index.ts'
import type { AnthropicAuthView } from '../src/types.ts'

const RECORD = credentialKey('llm-pi-ai', 'anthropic')

/** Memory record store whose `ANTHROPIC_API_KEY` reference resolves from a chosen source. */
class KeyedCredentials extends MemoryCredentials {
  apiKeySource: 'file' | 'env' | undefined

  override describe(ref: CredentialRef): Promise<CredentialInfo> {
    if (ref !== 'ANTHROPIC_API_KEY' || this.apiKeySource === undefined) return super.describe(ref)
    return Promise.resolve({ configured: true, source: this.apiKeySource, writable: true })
  }
}

const contexts: Context[] = []
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
})

async function harness(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(KeyedCredentials)
  await ctx.plugin(AuthorizationService)
  await ctx.plugin(DkAnthropicAuth)
  return ctx
}

/** Register an Anthropic OAuth flow whose run is `run`, committing the record when it returns. */
function registerFlow(ctx: Context, run: (session: AuthorizationSession) => Promise<void> = () => Promise.resolve()): void {
  ctx.authorization.registerFlow({
    key: RECORD,
    label: 'Anthropic',
    methods: [{ id: 'oauth', label: 'Sign in with Claude' }],
    async run(session) {
      await run(session)
      await session.commit({ kind: 'grant', payload: { token: 'granted' } })
    },
  })
}

/** Collect the watch stream's frames until the test stops it. */
function frames(service: DkAnthropicAuth) {
  const controller = new AbortController()
  const seen: AnthropicAuthView[] = []
  const done = (async () => { for await (const view of service.watch(controller.signal)) seen.push(view) })()
  const latest = (): AnthropicAuthView | undefined => seen.at(-1)
  return {
    latest,
    until: async (match: (view: AnthropicAuthView) => boolean): Promise<AnthropicAuthView> => {
      await expect.poll(() => { const view = latest(); return view !== undefined && match(view) }).toBe(true)
      return latest()!
    },
    stop: async () => { controller.abort(); await done },
  }
}

describe('dkAnthropicAuth view', () => {
  it('reports no flow, no sign-in, and no API key on a bare Host', async () => {
    const ctx = await harness()
    const watch = frames(ctx.dkAnthropicAuth)
    expect(await watch.until(() => true)).toEqual({ flowAvailable: false, signedIn: false })
    await watch.stop()
  })

  it('reports the OAuth flow, the stored record, and the API key source', async () => {
    const ctx = await harness()
    registerFlow(ctx)
    ;(ctx.credentials as KeyedCredentials).apiKeySource = 'env'
    await ctx.credentials.modifyRecord(RECORD, () => Promise.resolve({ kind: 'grant', payload: {} }))
    const watch = frames(ctx.dkAnthropicAuth)
    expect(await watch.until(view => view.signedIn)).toEqual({ flowAvailable: true, signedIn: true, apiKeySource: 'env' })
    await watch.stop()
  })
})

describe('dkAnthropicAuth sign-in', () => {
  it('publishes the notice and prompt, and signs in once the prompt is answered', async () => {
    const ctx = await harness()
    let answered: string | undefined
    registerFlow(ctx, async (session) => {
      session.notify({ message: 'Open the page', url: 'https://claude.ai/oauth', code: 'AB-12' })
      answered = await session.prompt({ kind: 'text', message: 'Paste the code', placeholder: 'code' })
    })
    const watch = frames(ctx.dkAnthropicAuth)
    await ctx.dkAnthropicAuth.signIn()

    const asking = await watch.until(view => view.attempt?.prompt !== undefined)
    expect(asking.attempt).toEqual({
      notice: { message: 'Open the page', url: 'https://claude.ai/oauth', code: 'AB-12' },
      prompt: { id: asking.attempt!.prompt!.id, kind: 'text', message: 'Paste the code', placeholder: 'code' },
    })
    await ctx.dkAnthropicAuth.answer(asking.attempt!.prompt!.id, 'secret-code')

    const done = await watch.until(view => view.result !== undefined)
    expect(answered).toBe('secret-code')
    expect(done).toEqual({ flowAvailable: true, signedIn: true, result: { outcome: 'authorized' } })
    await watch.stop()
  })

  it('ignores an answer naming a prompt that is no longer asked', async () => {
    const ctx = await harness()
    const answers: string[] = []
    registerFlow(ctx, async (session) => {
      answers.push(await session.prompt({ kind: 'text', message: 'first' }))
      answers.push(await session.prompt({ kind: 'text', message: 'second' }))
    })
    const watch = frames(ctx.dkAnthropicAuth)
    await ctx.dkAnthropicAuth.signIn()
    const first = (await watch.until(view => view.attempt?.prompt?.message === 'first')).attempt!.prompt!.id
    await ctx.dkAnthropicAuth.answer(first, 'one')
    const second = (await watch.until(view => view.attempt?.prompt?.message === 'second')).attempt!.prompt!.id

    await ctx.dkAnthropicAuth.answer(first, 'stale')
    await ctx.dkAnthropicAuth.answer(second, 'two')

    await watch.until(view => view.result !== undefined)
    expect(answers).toEqual(['one', 'two'])
    await watch.stop()
  })

  it('relays a select prompt with its options', async () => {
    const ctx = await harness()
    registerFlow(ctx, async (session) => {
      await session.prompt({ kind: 'select', message: 'Pick', options: [{ id: 'max', label: 'Max', description: 'plan' }] })
    })
    const watch = frames(ctx.dkAnthropicAuth)
    await ctx.dkAnthropicAuth.signIn()

    const prompt = (await watch.until(view => view.attempt?.prompt !== undefined)).attempt!.prompt!
    expect(prompt).toEqual({ id: prompt.id, kind: 'select', message: 'Pick', options: [{ id: 'max', label: 'Max' }] })
    await ctx.dkAnthropicAuth.answer(prompt.id, 'max')
    await watch.until(view => view.result?.outcome === 'authorized')
    await watch.stop()
  })

  it('ends cancelled and withdraws the prompt when the user cancels', async () => {
    const ctx = await harness()
    registerFlow(ctx, async (session) => { await session.prompt({ kind: 'text', message: 'Paste the code' }) })
    const watch = frames(ctx.dkAnthropicAuth)
    await ctx.dkAnthropicAuth.signIn()
    await watch.until(view => view.attempt?.prompt !== undefined)

    await ctx.dkAnthropicAuth.cancel()

    expect(await watch.until(view => view.result !== undefined)).toEqual({
      flowAvailable: true, signedIn: false, result: { outcome: 'cancelled' },
    })
    expect(ctx.authorization.describe(RECORD)?.inFlight).toBe(false)
    await watch.stop()
  })

  it('reports a failed flow with its message', async () => {
    const ctx = await harness()
    registerFlow(ctx, () => Promise.reject(new Error('token exchange refused')))
    const watch = frames(ctx.dkAnthropicAuth)
    await ctx.dkAnthropicAuth.signIn()

    expect((await watch.until(view => view.result !== undefined)).result).toEqual({
      outcome: 'failed', message: 'token exchange refused',
    })
    await watch.stop()
  })

  it('reports a failed attempt when no Anthropic flow is registered', async () => {
    const ctx = await harness()
    const watch = frames(ctx.dkAnthropicAuth)
    await ctx.dkAnthropicAuth.signIn()

    expect((await watch.until(view => view.result !== undefined)).result?.outcome).toBe('failed')
    await watch.stop()
  })

  it('refuses a second sign-in while one runs', async () => {
    const ctx = await harness()
    registerFlow(ctx, async (session) => { await session.prompt({ kind: 'text', message: 'Paste the code' }) })
    await ctx.dkAnthropicAuth.signIn()

    await expect(ctx.dkAnthropicAuth.signIn()).rejects.toThrow(/already running/)
    await ctx.dkAnthropicAuth.cancel()
  })
})

describe('dkAnthropicAuth sign-out', () => {
  it('deletes the subscription record', async () => {
    const ctx = await harness()
    registerFlow(ctx)
    await ctx.credentials.modifyRecord(RECORD, () => Promise.resolve({ kind: 'grant', payload: {} }))
    const watch = frames(ctx.dkAnthropicAuth)
    await watch.until(view => view.signedIn)

    await ctx.dkAnthropicAuth.signOut()

    await watch.until(view => !view.signedIn)
    expect(await ctx.credentials.readRecord(RECORD)).toBeUndefined()
    await watch.stop()
  })
})
