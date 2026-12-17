import { SanitizeError } from '../context.ts'
import type { RepoContext } from '../context.ts'
import type { RuleResult } from '../rule.ts'
import { replaceText } from './text.ts'

/** Upstream's `scripts/run-gates.spec.ts` assertion on the first N gate ids a mode schedules. */
const ORDERING = /expect\(ids\.slice\(0, (\d+)\)\)\.toEqual\(\[\n([\s\S]*?\n) {4}\]\)/g

/**
 * Removes the gate `id` from the ordering assertion that names it and shrinks its slice by one. Removing a gate keeps
 * the relative order of the others, so the first N - 1 ids that remain are the first N named before, minus `id`; the
 * edit does not depend on which gates upstream lists. Exactly one assertion must name `id`.
 * @param ctx - repository context.
 * @param file - the run-gates spec.
 * @param id - gate id the sanitized tree no longer schedules.
 * @returns the edit result.
 */
export function dropOrderedGate(ctx: RepoContext, file: string, id: string): RuleResult {
  if (!ctx.exists(file)) throw new SanitizeError('no-match', `file not found: ${file}`)
  const entry = `'${id}',`
  const result = replaceText(ctx, [file], (text) => {
    let count = 0
    const next = text.replace(ORDERING, (whole, size: string, body: string) => {
      if (!body.includes(entry)) return whole
      count++
      const lines = body.split('\n').map((line) => line.replace(` ${entry}`, '').replace(new RegExp(`^( *)${entry} ?`), '$1'))
      const kept = lines.filter((line) => line.trim() !== '' || line === '')
      return `expect(ids.slice(0, ${Number(size) - 1})).toEqual([\n${kept.join('\n')}    ])`
    })
    return { text: next, count }
  })
  if (result.matched !== 1) throw new SanitizeError('no-match', `${file}: expected 1 gate ordering naming '${id}', found ${result.matched}`)
  return result
}
