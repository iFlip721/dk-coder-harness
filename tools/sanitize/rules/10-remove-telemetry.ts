import { SanitizeError } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, replaceText } from '../src/helpers/text.ts'
import { deleteWorkspacePackages } from '../src/helpers/json.ts'
import { removeCordisRows } from '../src/helpers/yaml.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

/** Packages that send telemetry or identity data to DeepSeek endpoints, with the packages that feed or configure them. */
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
  'packages/client/ui-settings-session-log',
]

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
    mergeResults(
      removeCordisRows(ctx, 'packages/bundle/base/cordis.patch.yml', {
        id: ['otel', 'session-telemetry-otel', 'session-log-deepseek', 'plugin-package-inventory-deepseek'],
      }),
      removeCordisRows(ctx, 'packages/bundle/web-app/cordis.patch.yml', {
        id: ['desktop-product-telemetry', 'product-analytics', 'ui-settings-session-log'],
      }),
      removeCordisRows(ctx, 'packages/bundle/sdk-minimal/cordis.patch.yml', {
        id: ['session-log-deepseek'],
      }),
      removeCordisRows(ctx, 'apps/cli/tests/fixtures/dsh-badge/cordis.yml', { id: ['session-telemetry-otel'] }),
    ),
})

export const deleteTelemetryDocs = defineRule({
  id: 'telemetry/delete-docs',
  phase: 'delete',
  description: 'Delete the session and product telemetry subsystem documents',
  apply: (ctx) => deletePaths(ctx, ['docs/subsystems/session-telemetry*', 'docs/subsystems/product-telemetry*']),
})

const PROFILE_CONTEXT = 'packages/boot/app-boot/src/profile-context.ts'

/** A `telemetryDisabledEnv` property in an object literal: on its own line, mid-line, or last before `}`. */
const DISABLED_ENV_PROPERTY: Array<[RegExp, string]> = [
  [/^[ \t]*telemetryDisabledEnv: [^,\n]+,\n/gm, ''],
  [/, telemetryDisabledEnv: [^,}\n]*?(?= *\})/g, ''],
  [/ telemetryDisabledEnv: [^,}\n]+,/g, ''],
]

/**
 * Removes the `DSH_TELEMETRY_DISABLED` opt-out switch, which only disabled the deleted `session-telemetry-otel` row:
 * `resolveTelemetryPatch`, the profile context's `telemetryDisabledEnv` field and every value passed for it, the
 * switch's test, and the generated catalog entries of the deleted product analytics and telemetry services.
 * Environment values that tests and scripts still set for `DSH_TELEMETRY_DISABLED` are inert and kept.
 */
export const removeTelemetryOptOut = defineRule({
  id: 'telemetry/opt-out-residue',
  phase: 'detach',
  description: 'Remove the telemetry opt-out patch, the profile context field that carried it, and deleted analytics catalog entries',
  apply: (ctx) => {
    const results = [
      editCounted(ctx, PROFILE_CONTEXT, [
        ['import { composeEntries, loadProfileDirectory,', 'import { loadProfileDirectory,'],
        ['  /** Launch-time DSH_TELEMETRY_DISABLED value; any non-empty value opts out. */\n  readonly telemetryDisabledEnv: string | undefined\n', ''],
        [/^const TELEMETRY_ROW_ID = [^\n]*\n\n\/\*\*\n \* Resolve the telemetry opt-out switch[\s\S]*?\n\}\n\n/m, ''],
        [/^ {2}const telemetryPatch = resolveTelemetryPatch\([\s\S]*?\n {2}if \(telemetryPatch !== undefined\) patches\.push\(telemetryPatch\)\n/m, ''],
      ]),
      editCounted(ctx, 'packages/boot/app-boot/src/index.ts', [['readProfilePatches, resolveTelemetryPatch,', 'readProfilePatches,']]),
      editCounted(ctx, 'packages/boot/app-boot/tests/profile.spec.ts', [
        ['overlay files with telemetry precedence', 'overlay files in precedence order'],
        [
          "    overlayPaths: [overlayPath], telemetryDisabledEnv: 'false',\n  }\n  expect(composeEntries([readProfilePatches('test', context)])[0]?.disabled).toBe(true)\n  const enabled = { ...context, telemetryDisabledEnv: undefined }\n",
          '    overlayPaths: [overlayPath],\n  }\n  const enabled = context\n',
        ],
      ]),
      deletePaths(ctx, ['apps/cli/tests/telemetry-switch.spec.ts']),
      // The webworker host passed its process environment to prepareProfile only for the switch.
      editCounted(ctx, 'packages/experimental/webworker-runtime/src/worker-host.ts', [
        ['      const processShim = installProcessGlobal(', '      installProcessGlobal('],
        ['prepareProfile(appBoot, mounted, manifest, root, processShim.env)', 'prepareProfile(appBoot, mounted, manifest, root)'],
        [" * @param env - The process shim's environment, after the launch layers applied.\n", ''],
        ['  root: string,\n  env: Readonly<Record<string, string>>,\n): { patches: unknown[]; profile: ProfileContext; environment: unknown } {', '  root: string,\n): { patches: unknown[]; profile: ProfileContext; environment: unknown } {'],
      ]),
      editCounted(ctx, 'packages/extensions/cordis-host-runner/src/api-catalog.ts', [
        [/^ {2}\{\n {4}key: 'product(?:Analytics|Telemetry)',\n[\s\S]*?\n {2}\},\n/gm, '', 2],
        [/^ {6}\{\n {8}signature: 'readonly telemetryDisabledEnv: string \| undefined',\n[\s\S]*?\n {6}\},\n/m, ''],
      ]),
      ...['packages/client/README.md', 'packages/client/README.zh.md', 'packages/host/README.md', 'packages/host/README.zh.md'].map((file) =>
        editCounted(ctx, file, [[/^\| \[`product-(?:analytics|telemetry-otel)\/`\][^\n]*\n/m, '']])),
      replaceText(ctx, ['**/*.ts', '**/*.tsx'], (text) => {
        let count = 0
        for (const [pattern, to] of DISABLED_ENV_PROPERTY) {
          text = text.replace(pattern, () => {
            count++
            return to
          })
        }
        return { text, count }
      }),
    ]
    if (results.at(-1)!.matched === 0) throw new SanitizeError('no-match', 'no telemetryDisabledEnv property found', 'telemetry/opt-out-residue')
    return mergeResults(...results)
  },
})
