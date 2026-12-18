import type { Context } from '@coder-harness/cordis'
import { credentialKey } from '@coder-harness/dsh-credentials'
import { AnthropicAuthBridge } from './bridge.ts'
import type { AnthropicAuthStatus, PromptId, SignInEvent } from './types.ts'

export const name = 'dk-anthropic-auth'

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

/**
 * Global bridge instance for the Host.
 */
let bridgeInstance: AnthropicAuthBridge | null = null

/**
 * Apply the plugin by exposing the bridge.
 */
export function apply(ctx: Context): void {
  // Create the bridge
  const bridge = new AnthropicAuthBridge(ctx, event => {
    // Emit the event to listeners
    ctx.logger.debug('anthropic-auth: %o', event)
  })
  bridgeInstance = bridge

  // Expose the bridge through a global for the browser half to use
  // The browser half will import this module and use the bridge
  ;(globalThis as any).dkAnthropicAuthBridge = {
    status: async () => bridge.status(),
    beginSignIn: async (onEvent: (e: SignInEvent) => void) => bridge.beginSignIn(),
    answer: (id: PromptId, value: string | null) => bridge.answer(id, value),
    cancel: () => bridge.cancel(),
    signOut: async () => bridge.signOut(),
  }
}

/**
 * Get the bridge instance for use in tests.
 */
export function getBridge(): AnthropicAuthBridge | null {
  return bridgeInstance
}
