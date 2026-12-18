// @vitest-environment jsdom
/** The browser half mounts the Remote namespace, follows the view with retries, forwards calls, and leaves with the plugin. */
import { Context, Service } from '@coder-harness/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@coder-harness/dsh-client-locale/client'
import { SlotRegistry } from '@coder-harness/dsh-client-ui-renderer/client'
import { RemoteError, type RemoteResult, type TypertRemoteContribution } from '@coder-harness/dsh-typert-protocol'
import type { RemoteStreamOptions } from '@coder-harness/dsh-api-gateway/client'
import { brandString } from '@coder-harness/dsh-brand'
import type { AnthropicAuthInjected } from '../src/client/AuthModeField.tsx'
import { mountAnthropicAuth } from '../src/client/mount.ts'
import type { AnthropicAuthPromptId, AnthropicAuthView } from '../src/types.ts'

const SLOT = 'settings.models.provider-card'
const contribution: TypertRemoteContribution = { package: '@dk-ext/anthropic-auth', descriptors: [] }
const contexts: Context[] = []

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  vi.useRealTimers()
})

/** Single-consumer stream the spec drives frame by frame. */
function scriptedStream() {
  const pending: Array<{ value: AnthropicAuthView } | { error: Error }> = []
  let wake: (() => void) | undefined
  const accept = vi.fn()
  const stream = {
    dispose: vi.fn(() => Promise.resolve()),
    async *[Symbol.asyncIterator]() {
      for (;;) {
        const next = pending.shift()
        if (next === undefined) {
          await new Promise<void>((resolve) => { wake = resolve })
          continue
        }
        if ('error' in next) throw next.error
        yield { generation: 1, value: next.value, signal: new AbortController().signal, accept }
      }
    },
  }
  return {
    stream, accept,
    push(value: AnthropicAuthView) { pending.push({ value }); wake?.() },
    fail(error: Error) { pending.push({ error }); wake?.() },
  }
}

const ok = (): Promise<RemoteResult<void>> => Promise.resolve({ ok: true, value: undefined })

async function fixture() {
  const ctx = new Context()
  contexts.push(ctx)
  const streams: Array<ReturnType<typeof scriptedStream>> = []
  const options: Array<RemoteStreamOptions<AnthropicAuthView>> = []
  const unmount = vi.fn(() => Promise.resolve())
  class TestRemote extends Service {
    constructor() { super(ctx, 'remote') }
    $mount(value: TypertRemoteContribution) { expect(value).toBe(contribution); return Promise.resolve(unmount) }
    $stream(value: RemoteStreamOptions<AnthropicAuthView>) {
      options.push(value)
      const script = scriptedStream()
      streams.push(script)
      return script.stream
    }
  }
  new TestRemote()
  const calls = {
    watch: vi.fn(),
    signIn: vi.fn(ok),
    answer: vi.fn((_id: AnthropicAuthPromptId, _value: string) => ok()),
    cancel: vi.fn(ok),
    signOut: vi.fn(ok),
  }
  ctx.provide('remote.dkAnthropicAuth', calls as never)
  ctx.provide('locale', new LocaleRuntime(ctx))
  await ctx.plugin(SlotRegistry)
  ctx.slots.register({ name: 'root', children: { [SLOT]: { kind: 'keyed', scope: 'root' } } } as never, () => null)
  const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
  const info = vi.spyOn(ctx.logger, 'info').mockImplementation(() => {})
  return { ctx, streams, options, unmount, calls, warn, info }
}

function injectedFace(value: Record<string, unknown>): asserts value is Record<string, unknown> & AnthropicAuthInjected {
  if (typeof value.signIn !== 'function' || typeof value.answer !== 'function') throw new Error('unexpected field face')
}

function face(ctx: Context): AnthropicAuthInjected {
  const entry = ctx.slots.entries(SLOT)[0]
  if (entry === undefined || typeof entry.inject !== 'function') throw new Error('the field is not registered')
  const value = entry.inject()
  injectedFace(value)
  return value
}

const VIEW: AnthropicAuthView = { flowAvailable: true, signedIn: false }

describe('plugin body', () => {
  it('registers under the pi-ai adapter key, publishes frames, forwards calls, and withdraws everything on disposal', async () => {
    const run = await fixture()
    const dispose = await mountAnthropicAuth(run.ctx, contribution)
    await vi.waitFor(() => { expect(run.streams).toHaveLength(1) })
    expect(run.ctx.slots.entries(SLOT).map(entry => [entry.options.key, entry.locale])).toEqual([['llm-pi-ai', 'dkAnthropicAuth']])
    expect(run.ctx.locale.bind('dkAnthropicAuth')('label')).toBe('Authentication')

    const injected = face(run.ctx)
    expect(injected.hooks.anthropicAuth.getSnapshot()).toBeNull()
    const signal = new AbortController().signal
    run.options[0]!.open(signal)
    expect(run.calls.watch).toHaveBeenCalledWith(signal)
    run.streams[0]!.push(VIEW)
    await vi.waitFor(() => { expect(injected.hooks.anthropicAuth.getSnapshot()).toBe(VIEW) })
    expect(run.streams[0]!.accept).toHaveBeenCalledOnce()

    const id = brandString<AnthropicAuthPromptId>('prompt-1')
    expect(await injected.signIn()).toBe(true)
    expect(await injected.answer(id, 'code')).toBe(true)
    expect(await injected.cancel()).toBe(true)
    expect(await injected.signOut()).toBe(true)
    expect(run.calls.answer).toHaveBeenCalledWith(id, 'code')
    const refused = new RemoteError('gateway/internal', 'refused', {})
    run.calls.signIn.mockResolvedValueOnce({ ok: false, error: refused })
    expect(await injected.signIn()).toBe(false)
    expect(run.warn).toHaveBeenCalledWith('dk-anthropic-auth: %s failed', 'sign-in', refused)

    await dispose()
    expect(run.ctx.slots.entries(SLOT)).toEqual([])
    expect(run.streams[0]!.stream.dispose).toHaveBeenCalled()
    expect(run.unmount).toHaveBeenCalledOnce()
  })

  it('clears the view on a stream failure and reopens the stream with backoff', async () => {
    const run = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const dispose = await mountAnthropicAuth(run.ctx, contribution)
    await vi.waitFor(() => { expect(run.streams).toHaveLength(1) })
    const injected = face(run.ctx)
    run.streams[0]!.push(VIEW)
    await vi.waitFor(() => { expect(injected.hooks.anthropicAuth.getSnapshot()).toBe(VIEW) })

    run.streams[0]!.fail(new Error('service unavailable'))
    await vi.waitFor(() => { expect(injected.hooks.anthropicAuth.getSnapshot()).toBeNull() })
    expect(run.info).toHaveBeenCalledWith('dk-anthropic-auth: view stream stopped; reopening it', new Error('service unavailable'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run.streams).toHaveLength(2)

    await dispose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run.streams).toHaveLength(2)
  })
})
