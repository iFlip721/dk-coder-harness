import type { Context } from '@coder-harness/cordis'
import { credentialKey, type CredentialKey } from '@coder-harness/dsh-credentials'
import type { AuthorizationEntry, AuthorizationNotice, AuthorizationPrompt, AuthorizationOutcome } from '@coder-harness/dsh-authorization'
import type { AnthropicAuthStatus, ApiKeySource, PromptId, SignInEvent } from './types.ts'

/**
 * The key for Anthropic credentials.
 */
const ANTHROPIC_KEY: CredentialKey = credentialKey('llm-pi-ai', 'anthropic')

/**
 * Bridge over Host authorization and credentials services for Anthropic.
 */
export class AnthropicAuthBridge {
  private lastPromptId: PromptId | null = null
  private lastPromptResolve: ((value: string | null) => void) | null = null

  constructor(
    private ctx: any,
    private emit: (event: SignInEvent) => void
  ) {}

  /**
   * Get the current authentication status.
   */
  async status(): Promise<AnthropicAuthStatus> {
    // Check if signed in by reading the credential record
    const record = await this.ctx.credentials.readRecord(ANTHROPIC_KEY)
    const signedIn = record !== undefined

    // Check if a flow is in flight
    const entry = this.ctx.authorization.describe(ANTHROPIC_KEY)
    const inFlight = entry?.inFlight ?? false

    // Check API key source
    const apiKeyRef = 'ANTHROPIC_API_KEY' as any
    const apiKeyInfo = await this.ctx.credentials.describe(apiKeyRef)
    let apiKeySource: ApiKeySource = undefined
    if (apiKeyInfo?.source) {
      apiKeySource = apiKeyInfo.source as ApiKeySource
    }

    // Check if OAuth flow is available
    const flow = this.ctx.authorization.describe(ANTHROPIC_KEY)
    const flowAvailable = flow?.methods.some((m: { id: string }) => m.id === 'oauth') ?? false

    return { signedIn, inFlight, flowAvailable, apiKeySource }
  }

  /**
   * Begin the sign-in flow.
   */
  async beginSignIn(): Promise<void> {
    const entry = this.ctx.authorization.describe(ANTHROPIC_KEY)
    if (!entry) {
      this.emit({
        kind: 'failed',
        message: 'No sign-in flow available for llm-pi-ai/anthropic',
      })
      return
    }

    const oauthMethod = entry.methods.find((m: { id: string }) => m.id === 'oauth')
    if (!oauthMethod) {
      this.emit({
        kind: 'failed',
        message: 'OAuth method not available for llm-pi-ai/anthropic',
      })
      return
    }

    // Call begin with our interaction
    const outcome = await this.ctx.authorization.begin({
      key: ANTHROPIC_KEY,
      method: 'oauth',
      interaction: {
        notify: async (notice: AuthorizationNotice) => {
          this.emit({
            kind: 'notice',
            message: notice.message,
            url: notice.url,
            code: notice.code,
          })
        },
        prompt: async (prompt: AuthorizationPrompt) => {
          // Create a unique prompt ID - use string for comparison simplicity
          const promptId = Symbol() as unknown as PromptId

          // Wait for the answer
          let answer: string | null = null
          await new Promise<void>(resolve => {
            this.lastPromptId = promptId
            this.lastPromptResolve = value => {
              answer = value
              resolve()
            }
          })

          // Clear the prompt state
          this.lastPromptId = null
          this.lastPromptResolve = null

          return answer ?? ''
        },
      },
    })

    // Emit the settled event
    this.emit({
      kind: 'settled',
      outcome: outcome.status === 'authorized' ? 'authorized' : 'cancelled',
    })
  }

  /**
   * Answer a prompt with the provided value.
   */
  answer(promptId: PromptId, value: string | null): void {
    // PromptId is a branded symbol type
    if (this.lastPromptId && (this.lastPromptId as any) === promptId && this.lastPromptResolve) {
      this.lastPromptResolve(value)
    }
  }

  /**
   * Cancel the current in-flight sign-in.
   */
  cancel(): void {
    this.ctx.authorization.cancel(ANTHROPIC_KEY)
  }

  /**
   * Sign out by deleting the credential record.
   */
  async signOut(): Promise<void> {
    await this.ctx.credentials.deleteRecord(ANTHROPIC_KEY)
  }
}
