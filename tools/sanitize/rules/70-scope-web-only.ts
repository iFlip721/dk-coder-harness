import { deleteWorkspacePackages, removeRootScripts, removeWorkspaceGlobs } from '../src/helpers/json.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { SanitizeError } from '../src/context.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

/**
 * Python SDK release and snapshot leftovers outside `python/`: the GitLab pipeline that only publishes Python wheels, and the
 * Node fixtures only the Python snapshot cases ran. `scripts/build-exe-for-python-sdk-staging.ts` stays: the surviving
 * SSH helper build imports its staging helpers.
 */
const PYTHON_LEFTOVERS = ['.gitlab-ci.yml', 'scripts/fixtures/python-*.mjs']

const ROOT_SCRIPT_REFS = /^(docs:|website:)|website|python\/|plugin-market-generator/

export const scopeWebOnly = defineRule({
  id: 'scope/web-only',
  phase: 'delete',
  description:
    'Delete python/, website/ and apps/plugin-market-generator with their workspace globs and root scripts, the Python GitLab pipeline and fixtures',
  apply(ctx) {
    const pkgs = deleteWorkspacePackages(ctx, ['website', 'python/sdk-runtime', 'apps/plugin-market-generator'])
    const leftovers = PYTHON_LEFTOVERS.map((glob) => {
      const result = deletePaths(ctx, [glob])
      if (result.changed.length === 0) throw new SanitizeError('no-match', `scope/web-only: nothing matches ${glob}`)
      return result
    })
    const rest = deletePaths(ctx, ['python'])
    const globs = removeWorkspaceGlobs(ctx, ['website', 'python/sdk-runtime'])
    const scripts = removeRootScripts(ctx, (key, cmd) => ROOT_SCRIPT_REFS.test(key) || ROOT_SCRIPT_REFS.test(cmd))
    return mergeResults(pkgs, ...leftovers, rest, globs, scripts)
  },
})
