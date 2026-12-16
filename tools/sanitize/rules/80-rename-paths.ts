import { renamePaths } from '../src/rename.ts'
import { defineRule } from '../src/rule.ts'

/** Never renamed: the MIT copyright file and the sanitizer itself (removed in the finalize phase). */
export const RENAME_IGNORE = ['LICENSE', 'tools/sanitize']

export const renamePathsRule = defineRule({
  id: 'rename/paths',
  phase: 'rename-paths',
  description: 'Rename path segments holding the product name per the rename map and re-point symlinks to renamed targets',
  apply: (ctx) => renamePaths(ctx, RENAME_IGNORE),
})
