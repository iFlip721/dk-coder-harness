import type { CredentialKey } from '@coder-harness/dsh-credentials'
import type { AuthorizationMethod } from '@coder-harness/dsh-authorization'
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
  /** Whether a sign-in attempt is in progress. */
  inFlight: boolean
  /** Whether the OAuth flow is available for this provider. */
  flowAvailable: boolean
  /** Source of the ANTHROPIC_API_KEY credential, if any. */
  apiKeySource: ApiKeySource
}

/**
 * Events emitted during sign-in.
 */
export type SignInEvent =
  | { kind: 'notice'; message: string; url?: string; code?: string }
  | { kind: 'prompt'; promptId: PromptId; message: string; secret: boolean }
  | { kind: 'settled'; outcome: 'authorized' | 'cancelled' }
  | { kind: 'failed'; message: string }

/**
 * Brand for prompt identifiers.
 */
export type PromptId = Branded<'dk-anthropic-auth/prompt'>
