---
description: "The dk-ext group map: fork-only extensions that stay out of official bundles, for maintainers of this fork."
kind: "package-group"
---

# packages/dk-ext

## Summary

The dk-ext group holds fork-only extensions. Its packages use the `@dk-ext/` scope, are private, and join no official bundle; a profile mounts each one through its own Loader patch entry.

## Table of Contents

- [Packages](#packages)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role | ctx key |
|---|---|---|
| [`anthropic-auth`](anthropic-auth/README.md) | Anthropic authentication field on the Models provider card: API key or Claude subscription sign-in | `ctx.dkAnthropicAuth` |

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
