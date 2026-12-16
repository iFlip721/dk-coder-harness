import picomatch from 'picomatch'
import { renameText, replaceText } from '../src/rename.ts'
import { defineRule } from '../src/rule.ts'
import { renameProtect, scopedRenameProtect } from './allowlist.ts'
import { RENAME_IGNORE } from './80-rename-paths.ts'

const ignored = picomatch(RENAME_IGNORE.flatMap((p) => [p, `${p}/**`]), { dot: true })
const scoped = scopedRenameProtect.map(({ path, pattern }) => ({ match: picomatch(path, { dot: true }), pattern }))

/** Protected patterns for one file: the global list plus the entries scoped to its path. */
function protectFor(path: string): RegExp[] {
  return [...renameProtect, ...scoped.filter((e) => e.match(path)).map((e) => e.pattern)]
}

export const renameContentsRule = defineRule({
  id: 'rename/contents',
  phase: 'rename-contents',
  description: 'Apply the rename map to every text file, leaving protected external names and pi-ai protocol literals untouched',
  apply: (ctx) => {
    const counts: Record<string, number> = {}
    const result = replaceText(ctx, ['**/*'], (text, path) => {
      if (ignored(path)) return { text, count: 0 }
      const renamed = renameText(text, protectFor(path))
      let count = 0
      for (const [label, n] of Object.entries(renamed.counts)) {
        counts[label] = (counts[label] ?? 0) + n
        count += n
      }
      return { text: renamed.text, count }
    })
    const perPattern = Object.entries(counts)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([label, n]) => `${label}: ${n}`)
    return { ...result, notes: [`per pattern: ${perPattern.join(', ')}`, ...(result.notes ?? [])] }
  },
})
