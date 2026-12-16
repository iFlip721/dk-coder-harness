import { deletePaths } from '../src/helpers/paths.ts'
import { defineRule } from '../src/rule.ts'

/** Paths that exist only on the fork's `master`: the sanitizer and the workflows that run it. */
const FORK_ONLY = ['tools/sanitize', '.github/workflows/sync-upstream.yml', '.github/workflows/sanitize.yml']

/**
 * Removes the sanitizer and its workflows from the output (D4), so the sanitized tree never carries them and the
 * residual audit does not scan the sanitizer's own patterns. `matched` counts the removed paths.
 */
export const selfRemoval = defineRule({
  id: 'self/removal',
  phase: 'finalize',
  description: 'Delete tools/sanitize and the fork-only workflows from the output',
  apply: (ctx) => deletePaths(ctx, FORK_ONLY),
})
