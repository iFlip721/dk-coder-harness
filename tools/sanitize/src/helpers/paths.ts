import type { RepoContext } from '../context.ts'
import type { RuleResult } from '../rule.ts'

/** Deletes every path matching `globs` (a literal path deletes the file or directory itself); `matched` counts deletions. */
export function deletePaths(ctx: RepoContext, globs: string[]): RuleResult {
  const changed: string[] = []
  for (const g of globs) {
    if (ctx.exists(g)) {
      ctx.delete(g)
      changed.push(g)
      continue
    }
    for (const f of ctx.glob(g)) {
      ctx.delete(f)
      changed.push(f)
    }
  }
  changed.sort()
  return { changed, matched: changed.length }
}
