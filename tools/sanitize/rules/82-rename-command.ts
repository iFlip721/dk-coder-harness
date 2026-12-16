import picomatch from 'picomatch'
import { SanitizeError } from '../src/context.ts'
import { renameCommands, replaceText } from '../src/rename.ts'
import { editCounted } from '../src/helpers/text.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'
import type { RepoContext } from '../src/context.ts'
import { RENAME_IGNORE } from './80-rename-paths.ts'

const ignored = picomatch(RENAME_IGNORE.flatMap((p) => [p, `${p}/**`]), { dot: true })

/** A `"dsh"` or `"dsh-<name>"` key, renamed to `"cdh"`/`"cdh-<name>"`. */
const DSH_KEY = /"dsh(-[\w-]+)?"(\s*:)/g

function renameKeys(block: string, bins: Set<string>): { text: string; count: number } {
  let count = 0
  const text = block.replace(DSH_KEY, (_, suffix: string | undefined, colon: string) => {
    count++
    if (suffix !== undefined) bins.add(`dsh${suffix}`)
    return `"cdh${suffix ?? ''}"${colon}`
  })
  return { text, count }
}

/**
 * Renames `dsh`/`dsh-*` keys inside every package.json `bin` object and the root `dsh` script, adding each renamed
 * `dsh-<name>` bin to `bins`.
 */
function renameManifestCommands(ctx: RepoContext, bins: Set<string>): RuleResult {
  const result = replaceText(ctx, ['**/package.json'], (text, path) => {
    if (ignored(path)) return { text, count: 0 }
    let count = 0
    let next = text.replace(/("bin"\s*:\s*\{)([^{}]*)(\})/g, (_, open: string, body: string, close: string) => {
      const renamed = renameKeys(body, bins)
      count += renamed.count
      return `${open}${renamed.text}${close}`
    })
    if (path === 'package.json') {
      next = next.replace(/("scripts"\s*:\s*\{[^{}]*?)"dsh"(\s*:)/, (_, head: string, colon: string) => {
        count++
        return `${head}"cdh"${colon}`
      })
    }
    return { text: next, count }
  })
  if (!ctx.read('package.json').includes('"cdh":')) throw new SanitizeError('no-match', 'root package.json has no "dsh" script')
  return result
}

export const renameCommandRule = defineRule({
  id: 'rename/command',
  phase: 'rename-contents',
  description: 'Rename the dsh executable to cdh: bin keys, the root script and every command-token invocation',
  apply: (ctx) => {
    const bins = new Set<string>()
    const manifests = renameManifestCommands(ctx, bins)
    return mergeResults(
      manifests,
      replaceText(ctx, ['**/*'], (text, path) => (ignored(path) ? { text, count: 0 } : renameCommands(text))),
      renameBinCallers(ctx, bins),
      // The SDK client finds the CLI executable by its bin key, which the manifests above rename.
      editCounted(ctx, 'packages/sdk/client/src/launch.ts', [
        ['(dshManifest.bin as Record<string, unknown>).dsh\n', '(dshManifest.bin as Record<string, unknown>).cdh\n'],
        ['declares no dsh executable', 'declares no cdh executable'],
      ]),
      editCounted(ctx, 'packages/sdk/client/tests/launch.spec.ts', [['declares no dsh executable', 'declares no cdh executable']]),
      // Regular expressions that read the `dsh: ` diagnostic prefix the product now writes as `cdh: `.
      editCounted(ctx, 'packages/bundle/headless/tests/headless.spec.ts', [['/^dsh: Cannot read properties of null/', '/^cdh: Cannot read properties of null/']]),
      editCounted(ctx, 'apps/cli/tests/web-agent-shutdown.e2e.ts', [['/dsh: fatal|', '/cdh: fatal|']]),
      editCounted(ctx, 'packages/experimental/inspector/tests/plugin.host.spec.ts', [['/^dsh inspector: devtools:', '/^cdh inspector: devtools:']]),
      editCounted(ctx, 'packages/experimental/inspector/tests/bootstrap-route.host.spec.ts', [['/^dsh inspector:/u', '/^cdh inspector:/u']]),
      editCounted(ctx, 'packages/sdk/client/tests/sdk-client.spec.ts', [['waiting for dsh profile', 'waiting for cdh profile']]),
      editCounted(ctx, 'apps/cli/tests/source-launch.compat.spec.ts', [['rootPackage.scripts?.dsh)', 'rootPackage.scripts?.cdh)']]),
      // The launcher's help names its program `cdh`, like its usage lines; the bare `'dsh'` identifier is left alone above.
      editCounted(ctx, 'apps/cli/src/args.ts', [[".name('dsh')", ".name('cdh')"]]),
      // Generated CLI help pages name the command they document; the gate's launcher inventory names the renamed bin.
      editCounted(ctx, 'scripts/gen-cli-help.ts', [["['dsh', ...args]", "['cdh', ...args]", 2]]),
      editCounted(ctx, 'scripts/gen-cli-help.spec.ts', [["['dsh'], ['cdh plugin']", "['cdh'], ['cdh plugin']", 2]]),
      editCounted(ctx, 'scripts/verify-application-entrypoints.ts', [["['apps/cli/package.json', { dsh: 'lib/bin.js' }]", "['apps/cli/package.json', { cdh: 'lib/bin.js' }]"]]),
      // App-boot prefixes these diagnostics with its `binName` parameter, which defaults to the `'dsh'` identifier; the
      // command rename above rewrote the quoted expectations to `cdh: `.
      editCounted(ctx, 'packages/mcp/mcp-manager/tests/composition.spec.ts', [["toContain('cdh: warning: ", "toContain('dsh: warning: ", 5]]),
    )
  },
})

/**
 * Renames every other occurrence of a renamed `dsh-<name>` bin (scripts that invoke it, its usage text, gate tables)
 * as a whole token; a package name such as `@scope/dsh-<name>` or `dsh-<name>-lib` is a different token.
 */
function renameBinCallers(ctx: RepoContext, bins: Set<string>): RuleResult {
  if (bins.size === 0) return { changed: [], matched: 0 }
  const names = [...bins].sort().map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const token = new RegExp(`(?<![\\w@/.-])(?:${names.join('|')})(?![\\w-])`, 'g')
  return replaceText(ctx, ['**/*'], (text, path) => {
    if (ignored(path)) return { text, count: 0 }
    let count = 0
    const next = text.replace(token, (m) => {
      count++
      return `cdh${m.slice('dsh'.length)}`
    })
    return { text: next, count }
  })
}
