/**
 * Wire types of the `dkAnthropicAuth` Remote, shared by the Host service and the browser half.
 * @module @dk-ext/anthropic-auth/types
 */

import type { Branded } from '@coder-harness/dsh-brand'

/** One prompt of the running sign-in attempt; an answer names it, so an answer to a withdrawn prompt reaches nothing. */
export type AnthropicAuthPromptId = Branded<'dk-anthropic-auth/prompt'>

/** Source layer that supplies `ANTHROPIC_API_KEY`: the stored credential file or the process environment. */
export type AnthropicApiKeySource = 'file' | 'env'

/** One choice of a `select` prompt. */
export interface AnthropicAuthPromptOption {
  /** Value the answer carries when this option is chosen. */
  id: string
  /** User-facing label. */
  label: string
}

/** A question the running attempt waits on. */
export interface AnthropicAuthPrompt {
  /** Identity the answer must name. */
  id: AnthropicAuthPromptId
  /** `secret` input is masked; `select` is answered with an option id. */
  kind: 'text' | 'secret' | 'select'
  /** What to ask. */
  message: string
  /** Input hint for `text` and `secret` prompts. */
  placeholder?: string
  /** Choices of a `select` prompt. */
  options?: AnthropicAuthPromptOption[]
}

/** The latest instruction from the running attempt. */
export interface AnthropicAuthNotice {
  /** What is happening, or what the user must do next. */
  message: string
  /** A page the user must open to continue. */
  url?: string
  /** A short code the user must enter on that page. */
  code?: string
}

/** How the latest attempt ended. `failed` carries the failure message. */
export interface AnthropicAuthResult {
  /** `authorized` once the record is committed; `cancelled` when the user withdrew or declined. */
  outcome: 'authorized' | 'cancelled' | 'failed'
  /** The failure message of a `failed` attempt. */
  message?: string
}

/** The running attempt as the page renders it. */
export interface AnthropicAuthAttempt {
  /** The latest notice, until the attempt ends. */
  notice?: AnthropicAuthNotice
  /** The prompt the attempt waits on, if any. */
  prompt?: AnthropicAuthPrompt
}

/** Anthropic sign-in state the Host publishes on every change. */
export interface AnthropicAuthView {
  /** Whether `llm-pi-ai` registered an Anthropic OAuth flow. */
  flowAvailable: boolean
  /** Whether a subscription credential record is stored. */
  signedIn: boolean
  /** Source of a configured `ANTHROPIC_API_KEY`; absent while none resolves. */
  apiKeySource?: AnthropicApiKeySource
  /** The attempt started through this Remote while it runs. */
  attempt?: AnthropicAuthAttempt
  /** How the latest attempt started through this Remote ended. */
  result?: AnthropicAuthResult
}
