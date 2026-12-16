---
kind: upgrade-guide
description: "The fixed 1017 model badge package is removed; model badges come from the Coder-Harness model listing."
---
# The `ui-coder-harness-model-label-1017` package is removed

English | [中文](guide.zh.md)

## Change

`@coder-harness/dsh-client-ui-coder-harness-model-label-1017` and its `ui-coder-harness-model-label-1017` row in the Web bundle are removed, and the package receives no further releases. The composer model selector shows the badge that the Coder-Harness `GET /models` listing declares for a model; without a declared badge, `Coder-Harness-V4.1-Flash` shows no `1017`. A profile patch that disables or edits the removed row matches no entry, so boot warns that the entry is not found and skips the patch.

## Migration

1. Delete the patch whose `id` is `ui-coder-harness-model-label-1017`, with its `disabled` or other fields, from `$DSH_HOME/profiles/<profile>/cordis.patch.yml` and from any overlay passed with `--patch`.
2. Remove `@coder-harness/dsh-client-ui-coder-harness-model-label-1017` from the dependencies of any package that lists it.
3. To change how model names or badges render, contribute to the `conversation.input.model.label` slot; its owner props carry the catalog `model.badge` ([label extensions](../../../../packages/client/ui-model-selection/README.md#use-this-package)).
4. Restart DSH and confirm that boot reports no missing `ui-coder-harness-model-label-1017` entry.
