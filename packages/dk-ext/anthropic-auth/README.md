---
description: "Fork-only Anthropic authentication field on the Models settings provider card: keep the API key or sign in with a Claude subscription through the `dkAnthropicAuth` Remote."
kind: "package-reference"
---

# @dk-ext/anthropic-auth

## Summary

The Anthropic provider card on the Models settings page gains an Authentication field with two modes: the API key the card already edits, or a Claude subscription. In subscription mode the user signs in through the OAuth flow that `llm-pi-ai` registers for the `llm-pi-ai/anthropic` record, answers the flow's prompts on the card, and signs out by deleting that record. The Host half is the `dkAnthropicAuth` Remote; the browser half registers the field in the `settings.models.provider-card` slot. This package is fork-only and is not part of any official bundle.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Build the package, then mount its Host entry in a `cdh` Web profile. The Loader entry names the Host entry by absolute path, which only a source launch (`pnpm cdh web`) can import:

```sh
pnpm run typecheck                                  # generates lib/typert.* for the Remote
pnpm --filter @dk-ext/anthropic-auth run bundle     # emits lib/index.js and the browser bundle lib/client.js
pnpm --filter @dk-ext/anthropic-auth run overlay    # prints the Loader patch entry
```

Add the printed entry to the profile's `cordis.patch.yml` (for example `~/.dsh/profiles/web/cordis.patch.yml`), or save it to a file and pass `--patch <file>` to `pnpm cdh web`. The browser bundle is served from `lib/client.js`, so rebuild after changing `src/client`.

The field renders only on rows whose provider id is `anthropic`: a configured Anthropic provider's card, or the Add provider form once Anthropic is chosen. It starts on the subscription while a sign-in runs or when a stored subscription record serves requests, and on the API key otherwise.

- A resolving `ANTHROPIC_API_KEY` takes precedence over the subscription record in `llm-pi-ai`; the field warns when the key comes from the environment or the credential file.
- Sign-in is available before the Anthropic provider is saved, because `llm-pi-ai` registers its OAuth flow at mount; it stays disabled while the Host offers no Anthropic OAuth flow.
- A notice's page is linked only when it is HTTPS, or HTTP on a loopback host.

<a id="understand-the-implementation"></a>
## Understand the implementation

`DkAnthropicAuth` (`src/index.ts`) injects `authorization` and `credentials`. Its Remote methods:

| Method | Behavior |
|---|---|
| `watch(signal)` | Stream of `AnthropicAuthView`: flow availability, sign-in state, API key source, the running attempt's notice and prompt, and the latest result. A new view follows each credential change and each attempt change. |
| `signIn()` | Starts `authorization.begin()` for `llm-pi-ai/anthropic` with method `oauth`; rejects with `ALREADY_IN_FLIGHT` while an attempt it started runs. A flow failure arrives as a `failed` result. |
| `answer(id, value)` | Answers the waiting prompt; an answer naming any other prompt is ignored. |
| `cancel()` | Withdraws the attempt and its waiting prompt; it ends `cancelled`. |
| `signOut()` | Deletes the `llm-pi-ai/anthropic` record. |

The browser half (`src/client/mount.ts`) mounts the generated Remote contribution, follows `watch` and reopens it with exponential backoff after a failure, and registers `AuthModeField` under the `llm-pi-ai` key of the provider-card slot, which dispatches on the serving adapter's namespace.

<a id="model-experience"></a>
## Model Experience

None, as the field only changes which stored Anthropic credential `llm-pi-ai` resolves and adds no model input or Session events.

#### KV Cache effect

None.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The field sits in the card's extension area below the provider fields, not beside the provider selector, because the slot renders inside the card.
- The card's own API key field stays visible in both modes; this package does not change `ui-settings-models`.
- The Loader entry is an absolute source path, so a packaged Desktop or a built `cdh` cannot mount it.
- The keyed slot accepts one registrant per adapter key; another `llm-pi-ai` provider-card registrant would conflict with this one.
- Dictionaries ship in English and Simplified Chinese only.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The package lives under `packages/` because the Typert generator analyzes only projects under `<root>/packages`; a Remote outside it is never generated.

</details>
