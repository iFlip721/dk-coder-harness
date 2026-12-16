import picomatch from 'picomatch'
import type { RepoContext } from '../context.ts'
import type { RuleResult } from '../rule.ts'

/** Directory prefixes of every indexed file. */
function directories(files: readonly string[]): string[] {
  const dirs = new Set<string>()
  for (const f of files) {
    const parts = f.split('/')
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'))
  }
  return [...dirs].sort()
}

/**
 * Deletes every path matching `globs`: a literal path, a matching directory (counted once, with its contents)
 * or a matching file. `matched` counts deletions.
 */
export function deletePaths(ctx: RepoContext, globs: string[]): RuleResult {
  const changed: string[] = []
  for (const g of globs) {
    if (ctx.exists(g)) {
      ctx.delete(g)
      changed.push(g)
      continue
    }
    const isMatch = picomatch(g, { dot: true })
    const removedDirs: string[] = []
    for (const d of directories(ctx.files())) {
      if (removedDirs.some((r) => d.startsWith(`${r}/`)) || !isMatch(d)) continue
      removedDirs.push(d)
    }
    for (const d of removedDirs) {
      ctx.delete(d)
      changed.push(d)
    }
    for (const f of ctx.glob(g)) {
      ctx.delete(f)
      changed.push(f)
    }
  }
  changed.sort()
  return { changed, matched: changed.length }
}
