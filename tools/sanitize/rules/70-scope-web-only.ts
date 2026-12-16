import { deleteWorkspacePackages, removeRootScripts, removeWorkspaceGlobs } from '../src/helpers/json.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

const ROOT_SCRIPT_REFS = /^(docs:|website:)|website|python\/|plugin-market-generator/

export const scopeWebOnly = defineRule({
  id: 'scope/web-only',
  phase: 'delete',
  description: 'Delete python/, website/ and apps/plugin-market-generator with their workspace globs and root scripts',
  apply(ctx) {
    const pkgs = deleteWorkspacePackages(ctx, ['website', 'python/sdk-runtime', 'apps/plugin-market-generator'])
    const rest = deletePaths(ctx, ['python'])
    const globs = removeWorkspaceGlobs(ctx, ['website', 'python/sdk-runtime'])
    const scripts = removeRootScripts(ctx, (key, cmd) => ROOT_SCRIPT_REFS.test(key) || ROOT_SCRIPT_REFS.test(cmd))
    return mergeResults(pkgs, rest, globs, scripts)
  },
})
