import type { AnthropicAuthStatus, PromptId, SignInEvent } from '../types.js'

/**
 * Client interface for the bridge, used by the browser half.
 */
export interface AuthClient {
  status(): Promise<AnthropicAuthStatus>
  beginSignIn(onEvent: (e: SignInEvent) => void): Promise<void>
  answer(id: PromptId, value: string | null): void
  cancel(): void
  signOut(): Promise<void>
}
