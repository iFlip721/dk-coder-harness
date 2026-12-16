---
kind: upgrade-guide
description: "@coder-harness/dsh-working-directory no longer adds the Current working directory line to model requests or checks the directory before each request; the new @coder-harness/dsh-working-directory-context plugin does."
---

# `Current working directory` moves to `@coder-harness/dsh-working-directory-context`

English | [中文](guide.zh.md)

## Change

`@coder-harness/dsh-working-directory` used to register the required runtime-context line `Current working directory: "<path>".` and to validate the Session's directory before every prompt assembly, restoring the original project when the directory had disappeared. It now only records the directory, folds it into Session projections, and queues a notice when the directory changes; its `inject` no longer includes `systemPrompt`. The line and the check before each request belong to the new [`@coder-harness/dsh-working-directory-context`](../../../../packages/context/working-directory-context/README.md) plugin, which the `dsh-base` and `dsh-sdk-minimal` bundles mount.

You are affected when your `cordis.yml`, profile, patch, or SDK host mounts `@coder-harness/dsh-working-directory` without either bundle. Model requests from that composition carry no working-directory line, and nothing validates the directory before a request is assembled: a vanished directory is replaced by the original project only when a tool or another plugin next calls `ensure`. Compositions built on `dsh-base` or `dsh-sdk-minimal` need no change.

## Migration

1. Add the plugin after the working-directory row:

   ```yaml
   - name: '@coder-harness/dsh-working-directory'
   - name: '@coder-harness/dsh-working-directory-context'
   ```

   An SDK host that composes plugins in code mounts `@coder-harness/dsh-working-directory-context` the same way, after `@coder-harness/dsh-working-directory` and `@coder-harness/dsh-system-prompt`.
2. Add the workspace package `@coder-harness/dsh-working-directory-context` to the composition that resolves plugins.
3. Start a Session and send one message. Confirm that the request's runtime context contains `Current working directory:` followed by the Session's directory.
