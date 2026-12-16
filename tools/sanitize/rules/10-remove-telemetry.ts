import { deletePaths } from '../src/helpers/paths.ts'
import { deleteWorkspacePackages } from '../src/helpers/json.ts'
import { removeCordisRows } from '../src/helpers/yaml.ts'
import type { RuleResult } from '../src/rule.ts'
import { defineRule } from '../src/rule.ts'

/** Packages that send telemetry or identity data to DeepSeek endpoints, with the packages that feed them. */
const TELEMETRY_PACKAGES = [
  'packages/session/session-telemetry-otel',
  'packages/session/session-telemetry',
  'packages/telemetry/otel',
  'packages/telemetry/host-environment',
  'packages/host/product-telemetry-otel',
  'packages/client/product-analytics',
  'packages/boot/remote-config',
  'packages/identity/anonymous-user-id',
  'packages/session/session-log-deepseek',
]

function merge(results: RuleResult[]): RuleResult {
  return {
    changed: [...new Set(results.flatMap((r) => r.changed))].sort(),
    matched: results.reduce((n, r) => n + r.matched, 0),
  }
}

export const deleteTelemetryPackages = defineRule({
  id: 'telemetry/delete-packages',
  phase: 'delete',
  description: 'Delete telemetry, remote-config and anonymous-id packages and their dependency references',
  apply: (ctx) => deleteWorkspacePackages(ctx, TELEMETRY_PACKAGES),
})

export const removeTelemetryRows = defineRule({
  id: 'telemetry/remove-rows',
  phase: 'delete',
  description: 'Remove telemetry rows from the base, web-app and sdk-minimal bundles and the dsh-badge fixture',
  apply: (ctx) =>
    merge([
      removeCordisRows(ctx, 'packages/bundle/base/cordis.patch.yml', {
        id: ['otel', 'session-telemetry-otel', 'session-log-deepseek', 'plugin-package-inventory-deepseek'],
      }),
      removeCordisRows(ctx, 'packages/bundle/web-app/cordis.patch.yml', {
        id: ['desktop-product-telemetry', 'product-analytics'],
      }),
      removeCordisRows(ctx, 'packages/bundle/sdk-minimal/cordis.patch.yml', {
        id: ['session-log-deepseek'],
      }),
      removeCordisRows(ctx, 'apps/cli/tests/fixtures/dsh-badge/cordis.yml', { id: ['session-telemetry-otel'] }),
    ]),
})

export const deleteTelemetryDocs = defineRule({
  id: 'telemetry/delete-docs',
  phase: 'delete',
  description: 'Delete the session and product telemetry subsystem documents',
  apply: (ctx) => deletePaths(ctx, ['docs/subsystems/session-telemetry*', 'docs/subsystems/product-telemetry*']),
})
