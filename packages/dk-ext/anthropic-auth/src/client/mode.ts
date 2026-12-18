/** Which credential the Anthropic field shows, the warnings for that choice, and which sign-in pages it links. */

import type { AnthropicAuthView } from '../types.ts'

/** The credential the user chose for the Anthropic route. */
export type AuthMode = 'api-key' | 'subscription'

/** A condition that stops the subscription from serving requests, or from being signed into. */
export type ModeWarning = 'envKey' | 'storedKey' | 'flowUnavailable'

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * The mode the field starts on: the subscription while a sign-in runs or when the subscription serves requests,
 * otherwise the API key.
 * @param view - the Host's sign-in state, or null before it arrives.
 * @returns the initial mode.
 */
export function initialMode(view: AnthropicAuthView | null): AuthMode {
  if (view === null) return 'api-key'
  return view.attempt !== undefined || (view.signedIn && view.apiKeySource === undefined) ? 'subscription' : 'api-key'
}

/**
 * Warnings for the subscription mode. A resolving API key takes precedence over the subscription record in
 * `llm-pi-ai`, so the user is billed per token while one is configured.
 * @param selected - the mode the user chose.
 * @param view - the Host's sign-in state, or null before it arrives.
 * @returns the warnings in display order; empty in API key mode.
 */
export function modeWarnings(selected: AuthMode, view: AnthropicAuthView | null): ModeWarning[] {
  if (selected !== 'subscription' || view === null) return []
  const warnings: ModeWarning[] = []
  if (view.apiKeySource === 'env') warnings.push('envKey')
  if (view.apiKeySource === 'file') warnings.push('storedKey')
  if (!view.flowAvailable) warnings.push('flowUnavailable')
  return warnings
}

/**
 * The sign-in page to link: HTTPS, or HTTP on a loopback host such as a local OAuth callback.
 * @param url - the page a notice names.
 * @returns the URL to link, or undefined for any other value.
 */
export function signInPageUrl(url: string | undefined): string | undefined {
  if (url === undefined || !URL.canParse(url)) return undefined
  const parsed = new URL(url)
  return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname)) ? url : undefined
}
