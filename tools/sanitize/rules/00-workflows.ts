import { deletePaths } from '../src/helpers/paths.ts'
import { defineRule } from '../src/rule.ts'

/**
 * Deletes all upstream GitHub metadata: workflows, composite actions, issue and PR templates, dependabot,
 * code ownership and maintenance tooling. Every file there is specific to upstream CI and issue handling.
 */
export const deleteWorkflows = defineRule({
  id: 'workflows/delete',
  phase: 'delete',
  description: 'Delete .github (upstream workflows, actions, templates and issue tooling)',
  apply: (ctx) => deletePaths(ctx, ['.github']),
})
