# @dk-ext/anthropic-auth

Anthropic authentication mode plugin for Coder-Harness.

This plugin adds an "Authentication" dropdown to the Anthropic provider card, allowing users to choose between "API key" and "Subscription" (Claude Pro/Max sign-in) authentication modes.

## Architecture

The plugin consists of two parts:

1. **Host half** (`src/index.ts`, `src/bridge.ts`, `src/types.ts`): Bridges to `ctx.authorization` and `ctx.credentials` services for the Host.
2. **Browser half** (`src/client/index.tsx`, `src/client/AuthModeField.tsx`, `src/client/mode.ts`, `src/client/locales.ts`): Renders the Authentication field on the provider card.

## APIs

### Host Bridge (`src/types.ts`)

```typescript
export interface AuthClient {
  status(): Promise<AnthropicAuthStatus>
  beginSignIn(onEvent: (e: SignInEvent) => void): Promise<void>
  answer(id: PromptId, value: string | null): void
  cancel(): void
  signOut(): Promise<void>
}
```

### Authentication Mode (`src/client/mode.ts`)

```typescript
export type AuthMode = 'api-key' | 'subscription'

export function deriveAuthMode(status: AnthropicAuthStatus, keyConfigured: boolean): AuthMode
export function modeNotices(selected: AuthMode, status: AnthropicAuthStatus, configured: boolean): ModeNotice[]
```

## Development

```sh
pnpm install
pnpm run check          # typecheck + test
```

## Slot registration

The plugin registers into `settings.models.provider-card` with key `dk-anthropic-auth-mode` for the Anthropic provider.
