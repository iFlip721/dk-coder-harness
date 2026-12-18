/** Remote contribution mounting, the view stream, and the `settings.models.provider-card` field registration. */
import type { Context } from '@coder-harness/cordis'
import type { RemoteStream } from '@coder-harness/dsh-api-gateway/client'
import type {} from '@coder-harness/dsh-api-remotes/client'
import type {} from '@coder-harness/dsh-client-locale/client'
import type {} from '@coder-harness/dsh-client-ui-renderer/client'
import { createSnapshotStore, type SnapshotStore } from '@coder-harness/dsh-client-store'
import type {} from '@coder-harness/dsh-client-ui-settings-models/client'
import type {} from '@dk-ext/anthropic-auth/remote'
import type { RemoteResult, TypertRemoteContribution } from '@coder-harness/dsh-typert-protocol'
import type { AnthropicAuthView } from '../types.ts'
import { AuthModeField, type AnthropicAuthInjected } from './AuthModeField.tsx'
import { en, NS, zh } from './locales.ts'

/** Services the browser half reads. */
export const inject = ['remote', 'slots', 'locale']

/** The provider-card slot dispatches on the serving adapter's namespace; Anthropic routes are served by `llm-pi-ai`. */
const PI_AI_ADAPTER = 'llm-pi-ai'
/** First delay before reopening a stream that failed terminally; each further failure doubles it. */
const RETRY_BASE_MS = 1_000
/** Longest delay between reopening attempts. */
const RETRY_MAX_MS = 30_000

/**
 * Publish the Host view into `view` and reopen the stream after a backoff when it fails or ends, such as while the
 * Host service is reloading.
 * @param ctx - Context injecting the mounted `dkAnthropicAuth` Remote namespace.
 * @param view - the store the field reads; set to null while no stream delivers a view.
 * @returns disposer stopping the stream.
 */
function follow(ctx: Context, view: SnapshotStore<AnthropicAuthView | null>): () => void {
  let stream: RemoteStream<AnthropicAuthView> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let stopped = false
  const open = async (): Promise<void> => {
    const current = ctx.remote.$stream<AnthropicAuthView>({
      name: 'Anthropic sign-in',
      open: signal => ctx.remote.dkAnthropicAuth.watch(signal),
      ended: () => new Error('anthropic sign-in view stream ended'),
    })
    stream = current
    try {
      for await (const frame of current) {
        failures = 0
        view.set(frame.value)
        frame.accept()
      }
    } catch (error) {
      if (!stopped) ctx.logger.info('dk-anthropic-auth: view stream stopped; reopening it', error)
    }
    await current.dispose()
    if (stopped) return
    view.set(null)
    timer = setTimeout(() => { void open() }, Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** failures++))
  }
  void open()
  return () => {
    stopped = true
    clearTimeout(timer)
    void stream?.dispose()
  }
}

/**
 * Register the dictionaries, follow the view, and show the field on Anthropic provider cards.
 * @param ctx - Context injecting the mounted `dkAnthropicAuth` Remote namespace.
 */
function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dk-anthropic-auth: dictionaries')
  const view = createSnapshotStore<AnthropicAuthView | null>(null)
  ctx.effect(() => follow(ctx, view), 'dk-anthropic-auth: view stream')
  const settle = async (action: string, pending: Promise<RemoteResult<void>>): Promise<boolean> => {
    const result = await pending
    if (!result.ok) ctx.logger.warn('dk-anthropic-auth: %s failed', action, result.error)
    return result.ok
  }
  const remote = ctx.remote.dkAnthropicAuth
  const injected: AnthropicAuthInjected = {
    hooks: { anthropicAuth: view },
    signIn: () => settle('sign-in', remote.signIn()),
    answer: (id, value) => settle('answer', remote.answer(id, value)),
    cancel: () => settle('cancel', remote.cancel()),
    signOut: () => settle('sign-out', remote.signOut()),
  }
  ctx.effect(() => ctx.slots.inject('settings.models.provider-card', () => ctx.slots.register({
    name: 'settings.models.provider-card', key: PI_AI_ADAPTER, locale: NS, inject: () => injected,
  }, AuthModeField)), 'dk-anthropic-auth: provider card field')
}

/**
 * Mount the generated Remote contribution, then the field that calls it.
 * @param ctx - browser plugin context.
 * @param contribution - generated `dkAnthropicAuth` Remote definitions.
 * @returns disposer withdrawing the field before the Remote namespace.
 */
export async function mountAnthropicAuth(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const unmountRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.dkAnthropicAuth', ...inject.slice(1)], registerUi)
  return async () => {
    await ui.dispose()
    await unmountRemote()
  }
}
