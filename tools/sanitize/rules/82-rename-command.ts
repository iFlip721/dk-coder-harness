import picomatch from 'picomatch'
import { SanitizeError } from '../src/context.ts'
import { renameCommands, replaceText } from '../src/rename.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'
import type { RepoContext } from '../src/context.ts'
import { RENAME_IGNORE } from './80-rename-paths.ts'

const ignored = picomatch(RENAME_IGNORE.flatMap((p) => [p, `${p}/**`]), { dot: true })

/** A `"dsh"` or `"dsh-<name>"` key, renamed to `"cdh"`/`"cdh-<name>"`. */
const DSH_KEY = /"dsh(-[\w-]+)?"(\s*:)/g

function renameKeys(block: string): { text: string; count: number } {
  let count = 0
  const text = block.replace(DSH_KEY, (_, suffix: string | undefined, colon: string) => {
    count++
    return `"cdh${suffix ?? ''}"${colon}`
  })
  return { text, count }
}

/** Renames `dsh`/`dsh-*` keys inside every package.json `bin` object and the root `dsh` script. */
function renameManifestCommands(ctx: RepoContext): RuleResult {
  const result = replaceText(ctx, ['**/package.json'], (text, path) => {
    if (ignored(path)) return { text, count: 0 }
    let count = 0
    let next = text.replace(/("bin"\s*:\s*\{)([^{}]*)(\})/g, (_, open: string, body: string, close: string) => {
      const renamed = renameKeys(body)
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
  apply: (ctx) =>
    mergeResults(
      renameManifestCommands(ctx),
      replaceText(ctx, ['**/*'], (text, path) => (ignored(path) ? { text, count: 0 } : renameCommands(text))),
    ),
})
