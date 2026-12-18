/**
 * Host half of `@dk-ext/anthropic-auth`: the `dkAnthropicAuth` Remote runs the Anthropic OAuth flow that
 * `llm-pi-ai` registers, relays its notices and prompts to the page that started it, and signs out by deleting the
 * subscription record.
 * @module @dk-ext/anthropic-auth
 */

import type { Context } from '@coder-harness/cordis'
import { AuthorizationDeclinedError, AuthorizationError, type AuthorizationPrompt } from '@coder-harness/dsh-authorization'
import { brandString } from '@coder-harness/dsh-brand'
import { credentialKey, credentialRef } from '@coder-harness/dsh-credentials'
import { Remote, TypertRemoteService } from '@coder-harness/dsh-typert-protocol'
import type {
  AnthropicApiKeySource, AnthropicAuthNotice, AnthropicAuthPrompt, AnthropicAuthPromptId, AnthropicAuthResult,
  AnthropicAuthView,
} from './types.ts'

export type * from './types.ts'

declare module '@coder-harness/cordis' {
  interface Context {
    /** Anthropic subscription sign-in for the Models settings page. */
    dkAnthropicAuth: DkAnthropicAuth
  }
}

/** The record `llm-pi-ai` reads for a signed-in Anthropic route. */
const RECORD = credentialKey('llm-pi-ai', 'anthropic')
/** The API-key reference that takes precedence over the subscription record. */
const API_KEY = credentialRef('ANTHROPIC_API_KEY')
/** The `llm-pi-ai` method id of the subscription sign-in. */
const OAUTH = 'oauth'

interface PendingPrompt {
  readonly prompt: AnthropicAuthPrompt
  readonly settle: (answer: string | Error) => void
}

interface RunningAttempt {
  readonly controller: AbortController
  notice: AnthropicAuthNotice | undefined
  pending: PendingPrompt | undefined
}

function sourceOf(source: string | undefined): AnthropicApiKeySource | undefined {
  return source === 'file' || source === 'env' ? source : undefined
}

function wirePrompt(id: AnthropicAuthPromptId, prompt: AuthorizationPrompt): AnthropicAuthPrompt {
  switch (prompt.kind) {
    case 'text':
    case 'secret':
      return {
        id, kind: prompt.kind, message: prompt.message,
        ...prompt.placeholder === undefined ? {} : { placeholder: prompt.placeholder },
      }
    case 'select':
      return { id, kind: 'select', message: prompt.message, options: prompt.options.map(({ id: value, label }) => ({ id: value, label })) }
  }
}

/** Host service behind the `dkAnthropicAuth` Remote namespace. One attempt runs at a time. */
export default class DkAnthropicAuth extends TypertRemoteService {
  static inject = ['authorization', 'credentials']

  private attempt: RunningAttempt | undefined
  private result: AnthropicAuthResult | undefined
  private promptSeq = 0
  private readonly listeners = new Set<() => void>()
  private readonly lifetime = new AbortController()

  /** @param ctx - the Host context carrying `authorization` and `credentials`. */
  constructor(ctx: Context) {
    super(ctx, 'dkAnthropicAuth')
    ctx.on('credentials/record-updated', (key) => { if (key === RECORD) this.changed() })
    ctx.on('credentials/reference-updated', (ref) => { if (ref === API_KEY) this.changed() })
    ctx.effect(() => () => {
      this.attempt?.controller.abort(new Error('dkAnthropicAuth: service disposed'))
      this.lifetime.abort(new Error('dkAnthropicAuth: service disposed'))
    })
  }

  /**
   * Follow the sign-in state.
   * @param signal - the Client's observation lifetime; disposal also ends the stream.
   * @returns the current view, then one view after each change, coalescing changes that arrive before the next read.
   */
  @Remote({ mode: 'stream' })
  async *watch(signal: AbortSignal): AsyncIterable<AnthropicAuthView> {
    const combined = AbortSignal.any([signal, this.lifetime.signal])
    let wake = Promise.withResolvers<void>()
    let changed = true
    const notify = (): void => { changed = true; wake.resolve() }
    this.listeners.add(notify)
    combined.addEventListener('abort', notify, { once: true })
    try {
      for (;;) {
        if (!changed) await wake.promise
        if (combined.aborted) break
        wake = Promise.withResolvers<void>()
        changed = false
        yield await this.view()
      }
    } finally {
      this.listeners.delete(notify)
      combined.removeEventListener('abort', notify)
    }
  }

  /**
   * Start the subscription sign-in. The attempt runs on the Host; its notices, prompts, and result arrive on
   * {@link watch}, and a refusal by the flow, such as no registered Anthropic flow, arrives as a `failed` result.
   * @returns once the attempt has started.
   * @throws {AuthorizationError} `ALREADY_IN_FLIGHT` when an attempt started through this Remote is still running.
   */
  @Remote
  signIn(): Promise<void> {
    if (this.attempt !== undefined) {
      return Promise.reject(new AuthorizationError('an Anthropic sign-in attempt is already running', 'ALREADY_IN_FLIGHT'))
    }
    const attempt: RunningAttempt = { controller: new AbortController(), notice: undefined, pending: undefined }
    this.attempt = attempt
    this.result = undefined
    this.changed()
    void this.run(attempt)
    return Promise.resolve()
  }

  /**
   * Answer the prompt the running attempt waits on.
   * @param id - the prompt being answered; an answer to any other prompt is ignored.
   * @param value - the typed text, or the chosen option's id.
   * @returns once the answer is handed to the flow.
   */
  @Remote
  answer(id: AnthropicAuthPromptId, value: string): Promise<void> {
    const pending = this.attempt?.pending
    if (pending?.prompt.id === id) pending.settle(value)
    return Promise.resolve()
  }

  /**
   * Withdraw the running attempt and any prompt it waits on; it ends `cancelled` unless it is already committing its
   * record.
   * @returns once the withdrawal is requested.
   */
  @Remote
  cancel(): Promise<void> {
    this.attempt?.controller.abort(new AuthorizationDeclinedError('the sign-in was cancelled'))
    return Promise.resolve()
  }

  /**
   * Sign out by deleting the subscription record.
   * @returns after the record is deleted.
   */
  @Remote
  async signOut(): Promise<void> {
    await this.ctx.credentials.deleteRecord(RECORD)
  }

  private async run(attempt: RunningAttempt): Promise<void> {
    let result: AnthropicAuthResult
    try {
      const outcome = await this.ctx.authorization.begin({
        key: RECORD,
        method: OAUTH,
        signal: attempt.controller.signal,
        interaction: {
          notify: (notice) => {
            attempt.notice = {
              message: notice.message,
              ...notice.url === undefined ? {} : { url: notice.url },
              ...notice.code === undefined ? {} : { code: notice.code },
            }
            this.changed()
          },
          prompt: prompt => this.ask(attempt, prompt),
        },
      })
      result = { outcome: outcome.status }
    } catch (error) {
      this.ctx.logger.warn('anthropic sign-in failed: %s', error)
      result = { outcome: 'failed', message: error instanceof Error ? error.message : String(error) }
    }
    attempt.pending?.settle(new AuthorizationDeclinedError('the sign-in ended'))
    this.attempt = undefined
    this.result = result
    this.changed()
  }

  private ask(attempt: RunningAttempt, prompt: AuthorizationPrompt): Promise<string> {
    const id = brandString<AnthropicAuthPromptId>(`prompt-${String(++this.promptSeq)}`)
    const { promise, resolve, reject } = Promise.withResolvers<string>()
    const signals = [attempt.controller.signal, ...prompt.signal === undefined ? [] : [prompt.signal]]
    const withdraw = (): void => { settle(new AuthorizationDeclinedError('the prompt was withdrawn')) }
    const settle = (answer: string | Error): void => {
      if (attempt.pending?.prompt.id !== id) return
      attempt.pending = undefined
      for (const signal of signals) signal.removeEventListener('abort', withdraw)
      this.changed()
      if (answer instanceof Error) reject(answer)
      else resolve(answer)
    }
    attempt.pending = { prompt: wirePrompt(id, prompt), settle }
    for (const signal of signals) signal.addEventListener('abort', withdraw, { once: true })
    this.changed()
    if (signals.some(signal => signal.aborted)) withdraw()
    return promise
  }

  private async view(): Promise<AnthropicAuthView> {
    const [record, apiKey] = await Promise.all([
      this.ctx.credentials.describeRecord(RECORD),
      this.ctx.credentials.describe(API_KEY),
    ])
    const apiKeySource = apiKey.configured ? sourceOf(apiKey.source) : undefined
    const attempt = this.attempt
    return {
      flowAvailable: this.ctx.authorization.describe(RECORD)?.methods.some(method => method.id === OAUTH) ?? false,
      signedIn: record.configured,
      ...apiKeySource === undefined ? {} : { apiKeySource },
      ...attempt === undefined ? {} : {
        attempt: {
          ...attempt.notice === undefined ? {} : { notice: attempt.notice },
          ...attempt.pending === undefined ? {} : { prompt: attempt.pending.prompt },
        },
      },
      ...this.result === undefined ? {} : { result: this.result },
    }
  }

  private changed(): void {
    for (const notify of this.listeners) notify()
  }
}
