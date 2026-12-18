import type { Branded } from '@coder-harness/dsh-brand'

/**
 * Source of an API key credential.
 */
export type ApiKeySource = 'file' | 'env' | undefined

/**
 * Current authentication status for Anthropic.
 */
export interface AnthropicAuthStatus {
  /** Whether the user is signed in with a Claude subscription. */
  signedIn: boolean
  /** Whether a sign-in attempt is in flight. */
  inFlight: boolean
  /** Whether the OAuth flow is available for this provider. */
  flowAvailable: boolean
  /** Source of the ANTHROPIC_API_KEY credential, if any. */
  apiKeySource: ApiKeySource
}

/**
 * Authentication mode - which type of credential to use.
 */
export type AuthMode = 'api-key' | 'subscription'

/**
 * Brand for prompt identifiers.
 */
export type PromptId = Branded<'dk-anthropic-auth/prompt'>

/**
 * Notices about the current mode selection.
 */
export type ModeNotice = 'env-key-shadows-subscription' | 'stored-key-shadows-subscription' | 'save-provider-first' | 'flow-unavailable'

/**
 * Derive the initial authentication mode from the current status.
 * @param status - the current auth status.
 * @param keyConfigured - whether the credential reference is configured.
 * @returns the derived auth mode.
 */
export function deriveAuthMode(status: AnthropicAuthStatus, keyConfigured: boolean): AuthMode {
  // If signed in with a subscription and no API key is resolving, use subscription
  if (status.signedIn && !status.apiKeySource) {
    return 'subscription'
  }
  // Otherwise default to API key mode
  return 'api-key'
}

/**
 * Get mode-specific notices for the given selection and status.
 * @param selected - the selected auth mode.
 * @param status - the current auth status.
 * @param configured - whether the provider is configured (saved).
 * @returns an array of mode notices.
 */
export function modeNotices(selected: AuthMode, status: AnthropicAuthStatus, configured: boolean): ModeNotice[] {
  const notices: ModeNotice[] = []

  // If subscription selected but env key shadows it
  if (selected === 'subscription' && status.apiKeySource === 'env') {
    notices.push('env-key-shadows-subscription')
  }

  // If subscription selected but stored key shadows it
  if (selected === 'subscription' && status.apiKeySource === 'file') {
    notices.push('stored-key-shadows-subscription')
  }

  // If provider not yet configured (draft card)
  if (!configured) {
    notices.push('save-provider-first')
  }

  // If subscription selected but no flow available
  if (selected === 'subscription' && !status.flowAvailable) {
    notices.push('flow-unavailable')
  }

  return notices
}
