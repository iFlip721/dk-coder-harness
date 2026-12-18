/** Browser half: the Anthropic authentication field on the Models provider card and its `dkAnthropicAuth` Remote calls. */
import type { Context } from '@coder-harness/cordis'
import remote from '@dk-ext/anthropic-auth/remote'
import { mountAnthropicAuth } from './mount.ts'

export { inject } from './mount.ts'
export type { AnthropicAuthInjected, AuthModeFieldProps } from './AuthModeField.tsx'
export type { AnthropicAuthKey } from './locales.ts'

/**
 * Mount the authentication field and its Remote methods.
 * @param ctx - browser plugin context.
 * @returns disposer joining field and Remote withdrawal.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  return await mountAnthropicAuth(ctx, remote)
}
