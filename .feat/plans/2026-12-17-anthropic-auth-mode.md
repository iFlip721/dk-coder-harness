# Anthropic authentication mode (API key or subscription) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the Anthropic provider card under Settings → Models → Third-party model provider, add an "Authentication" dropdown with two choices, "API key" and "Subscription". Subscription signs in with a Claude Pro/Max account instead of a pasted key.

**Architecture:** The feature is a fork-only Cordis plugin under `dk-ext/`, loaded by a `--patch` overlay, with no edits to upstream files (`.feat/SPEC.md`). Its browser half registers into the existing `settings.models.provider-card` slot under key `anthropic`. Its Host half bridges the browser to the sign-in flow that `dsh-llm-pi-ai` already registers on `ctx.authorization` for the credential record `llm-pi-ai/anthropic` (pi-ai 1.10.0 ships `anthropicOAuth`). After sign-in, `dsh-llm-pi-ai` uses the stored record for the `anthropic` route whenever no API-key reference resolves.

**Tech Stack:** TypeScript (ESM, `strict`), Cordis plugins (`@coder-harness/cordis`), React client half built in the client-module lazy-CJS format, Vitest, pnpm (separate `dk-ext` workspace).

**Spec:** No separate design doc: the owner chose to go straight to a plan. Requirements come from the request ("a dropdown next to Provider when Anthropic is selected, choosing API key or Subscription login"), from `.feat/SPEC.md`, and from the recon findings recorded below.

## Recon findings this plan relies on

- `packages/client/ui-settings-models/src/client/slot-contract.ts`: `settings.models.provider-card` is a keyed slot, dispatched with the adapter namespace as `entryKey` on saved cards and on the catalog add-provider draft card. Its owner props are `ProviderCardExtrasOwnerProps { provider, configured, keyConfigured }`. It renders inside the card (`ModelsSection.tsx:487,588,683`), not inline beside the Provider `<select>`. Placing the control in that exact spot would mean editing `ProviderEditor.tsx`, which upstream owns.
- `settings.models.sign-in` is declared but nothing renders it. This plan does not use it.
- `packages/llm/llm-pi-ai/src/login.ts` registers a flow per catalog provider with an OAuth login. For `anthropic` the methods are `[{ id: 'oauth', … }]`, plus `api-key` when pi-ai collects a key interactively. The record key is `credentialKey('llm-pi-ai', 'anthropic')`, and sign-out is `deleteRecord(recordKeyFor('anthropic'))` (`auth.ts:183`).
- The `llm-pi-ai` README says a stored sign-in "authenticates its route beneath any `apiKeyEnv` override". A resolving API-key reference therefore wins over the subscription.
- The Models editor stores a typed key under `deriveKeyRef('anthropic')`, which is `ANTHROPIC_API_KEY` (`store.ts:154`).
- `ctx.authorization` (`begin`, `cancel`, `describe`, `list`) exists only on the Host. No Remote namespace exposes it to the browser: `dsh-api-remotes` mounts a fixed, upstream-owned list. The browser bridge is this plugin's job.
- The client module system serves a package's browser half only for a Loader row whose specifier is the bare package name, with `dsh.client` in its `package.json` (`docs/cookbook/adding-a-settings-card.md` §5). An overlay row that names an absolute `.ts` path may not get one. Task 2 settles this.

## Global Constraints

- Change only `dk-ext/` and `.feat/`. `check-scope.sh` fails any other path, including `pnpm-lock.yaml`, `ProviderEditor.tsx` and `dsh-api-remotes`.
- `dk-ext/` stays out of the root workspace. It has its own `package.json` (`packageManager: "pnpm@11.28.5"`, `engines.node` copied from the root `package.json`, and a `check` script), its own `pnpm-workspace.yaml`, and a committed `pnpm-lock.yaml`. The `check` script may run `pnpm --dir .. install --frozen-lockfile` when it needs the harness.
- Owned names use the `dk-` prefix and never contain `coder-harness`. The package is `@dk-ext/anthropic-auth`, the plugin id is `dk-anthropic-auth`, and the slot registration id is `dk-anthropic-auth-mode`.
- Credential identifiers, fixed: sign-in record `llm-pi-ai/anthropic`, sign-in method id `oauth`, stored-key reference `ANTHROPIC_API_KEY`.
- UI copy goes through a typed locale dictionary with `en` and `zh` entries, in sentence case. Fixed English copy: dropdown label "Authentication", options "API key" and "Subscription", buttons "Sign in with Claude", "Sign out" and "Cancel", status "Signed in with your Claude subscription".
- Repository rules apply: branded opaque ids, `HarnessError` for coded failures, every registration through `ctx.effect()` or a slot registration disposer, JSDoc on exports, no `as unknown`, and exactly one trailing newline per file.

## Review Focus

1. **`ANTHROPIC_API_KEY` set in the shell while Subscription is chosen.** The key outranks the sign-in, so the user would think they are on their subscription while being billed per token. The card must say so whenever a key resolves from the environment. Tested in Task 4, `deriveAuthMode` "env key shadows subscription", and Task 5, "shows env-key warning".
2. **The user leaves the page or closes the card during sign-in.** The attempt must be cancelled, not left running. Otherwise the next "Sign in" fails with `ALREADY_IN_FLIGHT`. Tested in Task 3, "cancel withdraws the running attempt", and Task 5, "unmount cancels sign-in".
3. **Two tabs on the Models page.** The second tab's "Sign in" must be disabled while the first tab's attempt runs (`inFlight`), not throw. Tested in Task 3, "status reports inFlight", and Task 5, "sign-in disabled while in flight".
4. **Switching from Subscription back to API key while signed in.** The stored sign-in is deleted only after an explicit "Sign out", never as a side effect of moving the dropdown. Tested in Task 5, "switching to API key keeps the sign-in until Sign out".
5. **The add-provider draft card, before Anthropic is saved.** The slot dispatches with `configured: false`. Sign-in still works because the record is independent of the row, but the card states that the provider must also be saved. Tested in Task 5, "draft card shows save hint".

---

### Task 1: `dk-ext` workspace, package and overlay generator

**Files:**
- Create: `dk-ext/package.json`, `dk-ext/pnpm-workspace.yaml`, `dk-ext/pnpm-lock.yaml`, `dk-ext/tsconfig.json`, `dk-ext/vitest.config.ts`, `dk-ext/README.md`
- Create: `dk-ext/anthropic-auth/package.json` (name `@dk-ext/anthropic-auth`, `"type": "module"`, exports `.` and `./client`, `dsh.client: { platform: 'web', inject: ['@coder-harness/dsh-client-ui-settings-models'] }`)
- Create: `dk-ext/anthropic-auth/src/index.ts` (Host `name = 'dk-anthropic-auth'`, `apply` that does nothing yet)
- Create: `dk-ext/scripts/overlay.ts`, which prints the Web overlay YAML with absolute paths derived from `import.meta.url`
- Test: `dk-ext/scripts/overlay.spec.ts`

**Interfaces:**
- Produces: `renderOverlay(root: string): string`. It returns a `cordis.yml` patch that inserts `- id: dk-anthropic-auth` with `name: '<root>/anthropic-auth/src/index.ts'`, or the package form that Task 2 settles on.
- Produces: `pnpm run check` in `dk-ext/`, which runs `tsc --noEmit` and `vitest run`.

- [ ] **Step 1:** Write `overlay.spec.ts`. `renderOverlay('/abs/dk-ext')` contains `id: dk-anthropic-auth` and `/abs/dk-ext/anthropic-auth/src/index.ts`. Calling it with a relative path throws `Error('dk-ext root must be absolute')`.
- [ ] **Step 2:** Run `pnpm --dir dk-ext exec vitest run scripts/overlay.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `renderOverlay` and the package skeleton. Add `overlay` to the `dk-ext` scripts, writing to `dk-ext/.overlay.yml`, which is gitignored in `dk-ext/.gitignore`.
- [ ] **Step 4:** Run `pnpm --dir dk-ext install && pnpm --dir dk-ext run check`. Expected: PASS.
- [ ] **Step 5:** Run `.feat/scripts/check-scope.sh origin/build/coder-harness HEAD origin/sanitize/coder-harness`. Expected: `scope: ok`.
- [ ] **Step 6:** Commit: `feat(dk-ext): scaffold anthropic-auth package and overlay generator`.

### Task 2: Feasibility spike (time-boxed; settles transport and precedence)

Throwaway code under `dk-ext/anthropic-auth/spike/`, deleted at the end. The deliverable is a written decision appended to this plan under "Spike decisions". Later tasks read it.

Answer each question with evidence: a command and its output, or a screenshot.

- [ ] **Q1: does the browser half load?** Start `pnpm cdh web --patch apps/web/tests/pin-browse-picker.overlay.yml --patch dk-ext/.overlay.yml`. Check whether a client half that registers `settings.models.provider-card` for key `anthropic` (rendering "dk spike") appears on the Anthropic card. If the absolute-path row gets no half, try (a) `pnpm cdh plugin --profile web add <path-to-dk-ext/anthropic-auth>` and (b) a `file:` dependency in the profile. Record which form works and the exact overlay or profile step. Also check whether repeated `--patch` flags compose.
- [ ] **Q2: how does the browser call the Host?** Try, in order: (a) the plugin's own Remote namespace mounted from its client half through `ctx.remote.$mount()`, generated the way `packages/api/remotes` consumes `<pkg>/remote`; (b) a gateway route registered by the Host half. Pick the first that works from outside the root workspace. It must carry a server-to-browser event stream for sign-in notices and prompts. Record the exact registration calls.
- [ ] **Q3: which credential wins?** Measure the `anthropic` route's auth in three cases, with a stored sign-in record present in each: no key anywhere; `ANTHROPIC_API_KEY` stored in the credential file; `ANTHROPIC_API_KEY` only in the shell environment, with no `apiKeyEnv` on the row. Use `pnpm cdh --profile headless` with a one-line task, and inspect the outgoing auth header through `dsh-llm-pi-ai` request logging or the inspector. Do not log secret values; record only which source was used.
- [ ] **Q4: where does the slot render?** Screenshot its position on the saved Anthropic card and on the draft card.
- [ ] **Stop rule:** if Q1 or Q2 has no working answer without editing upstream files, stop. Report to the owner with the evidence; every remaining route needs an upstream change, which `.feat/SPEC.md` forbids.
- [ ] **Commit:** delete `spike/` and commit only the "Spike decisions" section of this plan: `docs(feat): record anthropic-auth spike decisions`.

### Task 3: Host bridge over `ctx.authorization`

**Task has been cleared**

**Files:**
- Create: `dk-ext/anthropic-auth/src/types.ts` (wire-safe types shared by both halves)
- Create: `dk-ext/anthropic-auth/src/bridge.ts`
- Modify: `dk-ext/anthropic-auth/src/index.ts` (inject `authorization` and `credentials`, construct the bridge, expose it through the Task 2 transport, and register everything through `ctx.effect()`)
- Test: `dk-ext/anthropic-auth/tests/bridge.spec.ts`

**Interfaces:**
- Produces, in `types.ts`:
  ```ts
  export type ApiKeySource = 'file' | 'env' | undefined
  export interface AnthropicAuthStatus { signedIn: boolean; inFlight: boolean; flowAvailable: boolean; apiKeySource: ApiKeySource }
  export type SignInEvent =
    | { kind: 'notice'; message: string; url?: string; code?: string }
    | { kind: 'prompt'; promptId: PromptId; message: string; secret: boolean }
    | { kind: 'settled'; outcome: 'authorized' | 'cancelled' }
    | { kind: 'failed'; message: string }
  export type PromptId = Branded<'dk-anthropic-auth/prompt'>
  ```
- Produces, in `bridge.ts`:
  `class AnthropicAuthBridge { status(): Promise<AnthropicAuthStatus>; beginSignIn(emit: (e: SignInEvent) => void): Promise<void>; answer(promptId: PromptId, value: string | null): void; cancel(): void; signOut(): Promise<void> }`.
  `status().signedIn` reads the presence of `llm-pi-ai/anthropic`. `apiKeySource` comes from `ctx.credentials.describe(['ANTHROPIC_API_KEY'])`. `flowAvailable` comes from `ctx.authorization.describe(key) !== undefined`. `beginSignIn` calls `ctx.authorization.begin` with method `oauth` and an interaction that turns notices into `notice` events and prompts into `prompt` events, resolved by `answer`. A `null` answer rejects with `AuthorizationDeclinedError`. `signOut` deletes the record.
- Consumes: the transport decided in Task 2 Q2.

- [ ] **Step 1:** Write `bridge.spec.ts` against fake `authorization` and `credentials` services:
  - "status reports signedIn from the record": `{ signedIn: true }` when the record exists and `false` after `signOut()`.
  - "status reports inFlight" mirrors `describe(key).inFlight`.
  - "status reports env key": `apiKeySource === 'env'` when describe returns `source: 'env'`.
  - "beginSignIn relays notice then prompt then settled": events arrive in order, and answering the prompt with `'code-123'` resolves the flow's prompt with `'code-123'`.
  - "declined prompt settles cancelled": `answer(id, null)` produces `{ kind: 'settled', outcome: 'cancelled' }`.
  - "cancel withdraws the running attempt": `cancel()` produces `settled/cancelled`, and `describe(key).inFlight` is `false`.
  - "no flow fails loud": without a registered flow, `beginSignIn` emits `{ kind: 'failed' }` whose message names `llm-pi-ai/anthropic`.
- [ ] **Step 2:** Run `pnpm --dir dk-ext exec vitest run anthropic-auth/tests/bridge.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the `types.ts` types and `AnthropicAuthBridge`, then wire it in `index.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS. Then run `pnpm --dir dk-ext run check`. Expected: PASS.
- [x] **Step 5:** Commit: `feat(dk-ext): host bridge for anthropic subscription sign-in`.

### Task 4: Authentication mode model (pure)

**Files:**
- Create: `dk-ext/anthropic-auth/src/client/mode.ts`
- Test: `dk-ext/anthropic-auth/tests/mode.client.spec.ts`

**Interfaces:**
- Consumes: `AnthropicAuthStatus` (Task 3).
- Produces:
  ```ts
  export type AuthMode = 'api-key' | 'subscription'
  export type ModeNotice = 'env-key-shadows-subscription' | 'stored-key-shadows-subscription' | 'save-provider-first' | 'flow-unavailable'
  export function deriveAuthMode(status: AnthropicAuthStatus, keyConfigured: boolean): AuthMode
  export function modeNotices(selected: AuthMode, status: AnthropicAuthStatus, configured: boolean): ModeNotice[]
  ```
  The initial selection comes from `deriveAuthMode`: `'subscription'` when signed in and no key resolves, otherwise `'api-key'`. The selection is not persisted on its own; it is derived from the credentials each time, so there is nothing to keep in sync.

- [ ] **Step 1:** Write tests:
  - "signed in and no key → subscription".
  - "signed in but stored key → api-key".
  - "env key shadows subscription": selecting `subscription` with `apiKeySource: 'env'` yields `['env-key-shadows-subscription']`.
  - "stored key shadows subscription": selecting `subscription` with `apiKeySource: 'file'` yields `['stored-key-shadows-subscription']`.
  - "draft card": `configured: false` includes `'save-provider-first'`.
  - "no flow": `flowAvailable: false` with `subscription` selected includes `'flow-unavailable'`.
- [ ] **Step 2:** Run `pnpm --dir dk-ext exec vitest run anthropic-auth/tests/mode.client.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement both functions.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(dk-ext): derive anthropic auth mode from credentials`.

### Task 5: Card UI and slot registration

**Files:**
- Create: `dk-ext/anthropic-auth/src/client/locales.ts` (`en` and `zh` dictionaries; English copy exactly as in Global Constraints, plus one string per `ModeNotice`)
- Create: `dk-ext/anthropic-auth/src/client/AuthModeField.tsx`
- Create: `dk-ext/anthropic-auth/src/client/index.ts` (registers into `settings.models.provider-card` with `key: 'anthropic'`, `id: 'dk-anthropic-auth-mode'` and its locale; returns the disposer)
- Test: `dk-ext/anthropic-auth/tests/AuthModeField.client.spec.tsx`

**Interfaces:**
- Consumes: `deriveAuthMode` and `modeNotices` (Task 4); the client-side bridge calls from the Task 2 transport, wrapped as `interface AuthClient { status(): Promise<AnthropicAuthStatus>; beginSignIn(onEvent: (e: SignInEvent) => void): Promise<void>; answer(id: PromptId, value: string | null): void; cancel(): void; signOut(): Promise<void> }`.
- Produces: `AuthModeField(props: ProviderCardExtrasOwnerProps & { client: AuthClient; t: (key: AuthLocaleKey) => string })`. Use the shared `@coder-harness/dsh-client-ui-primitives` select, button and tooltip, as `ProviderEditor.tsx` does.

Behavior:
- Selecting **Subscription** shows the status. When signed out, it shows "Sign in with Claude". A `notice` event with a `url` renders an "Open sign-in page" link that opens in a new tab, and shows `code` when one is present. A `prompt` event renders an input (a password input when `secret`) with Submit and Cancel. When signed in, it shows the signed-in status and "Sign out".
- When the selected mode is `subscription` and a stored key shadows it, the card offers "Remove saved API key" (using the existing `ModelsOperations.removeCredential` path through `remote.credentials`, or the bridge if Task 2 says so). It never removes the key automatically.
- The field never deletes the sign-in except through "Sign out".

- [ ] **Step 1:** Write component tests with a fake `AuthClient`:
  - "renders Authentication select with API key and Subscription".
  - "shows env-key warning": the selected subscription with `apiKeySource: 'env'` renders the notice text.
  - "sign-in disabled while in flight": `status.inFlight: true` gives a disabled button.
  - "sign-in relays prompt and submits answer": clicking Sign in, receiving a `prompt` event, and typing `abc` then Submit calls `answer(id, 'abc')`.
  - "unmount cancels sign-in": unmounting during an attempt calls `cancel()` once.
  - "switching to API key keeps the sign-in until Sign out": `signOut` is not called when the select changes.
  - "draft card shows save hint": `configured: false` renders the `save-provider-first` text.
- [ ] **Step 2:** Run `pnpm --dir dk-ext exec vitest run anthropic-auth/tests/AuthModeField.client.spec.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement the locales, `AuthModeField`, and the slot registration in `client/index.ts`.
- [ ] **Step 4:** Run again. Expected: PASS. Then run `pnpm --dir dk-ext run check`. Expected: PASS.
- [x] **Step 5:** Commit: `feat(dk-ext): anthropic authentication mode field on the provider card`.

### Task 6: End-to-end verification and docs

**Files:**
- Modify: `dk-ext/README.md` (what the plugin does, how to load it using the exact form from Task 2 Q1, the credential precedence from Task 2 Q3, and known limitations: the field sits in the card's extension area rather than beside Provider, and the upstream API-key field stays visible)

- [ ] **Step 1:** Run `pnpm --dir dk-ext run overlay`, then launch with `pnpm cdh web --patch apps/web/tests/pin-browse-picker.overlay.yml` plus the `dk-ext` load step from Task 2.
- [ ] **Step 2:** In the browser, open Settings → Models → Third-party model provider and pick Anthropic. Expected: the Authentication field shows API key and Subscription. Record a GIF named `anthropic-auth-mode.gif` covering choosing Subscription, signing in, the signed-in status, and Sign out.
- [ ] **Step 3:** Signed in with no key, send a one-line chat on an Anthropic model. Expected: a reply. Then set `ANTHROPIC_API_KEY` in the environment, restart, and confirm the env-key warning appears.
- [ ] **Step 4:** Run `.feat/scripts/check-scope.sh origin/build/coder-harness HEAD origin/sanitize/coder-harness` and `.feat/scripts/project.sh origin/build/coder-harness HEAD`. Expected: `scope: ok`, and a promotion commit id is printed.
- [ ] **Step 5:** Commit: `docs(dk-ext): anthropic-auth usage and limitations`. Open the pull request into `feat/coder-harness` (the check job runs `pnpm run check` on the promotion tree).

## Spike decisions

_Filled in by Task 2._
