import type { RepoContext } from './context.ts'
import { SanitizeError } from './context.ts'
import type { RuleRecord, RunReport } from './report.ts'
import { PHASES, type Phase, type Rule } from './rule.ts'

/**
 * Runs rules phase by phase, keeping declaration order within a phase.
 * @param opts.until Last phase to run (inclusive).
 * @param opts.only Rule ids to run; others are skipped.
 * @returns Per-rule records in execution order.
 * @throws SanitizeError `no-match` when a required rule matches nothing; rule errors propagate unchanged.
 */
export async function runRules(
  ctx: RepoContext,
  rules: Rule[],
  opts: { until?: Phase; only?: string[] } = {},
): Promise<RunReport> {
  const last = opts.until === undefined ? PHASES.length - 1 : PHASES.indexOf(opts.until)
  const records: RuleRecord[] = []
  for (const [index, phase] of PHASES.entries()) {
    if (index > last) break
    for (const rule of rules) {
      if (rule.phase !== phase) continue
      if (opts.only && !opts.only.includes(rule.id)) continue
      const start = performance.now()
      const result = await rule.apply(ctx)
      const ms = Math.round(performance.now() - start)
      if (result.matched === 0 && !rule.optional) {
        throw new SanitizeError('no-match', `required rule matched nothing: ${rule.id}`, rule.id)
      }
      records.push({
        id: rule.id,
        phase,
        matched: result.matched,
        changed: result.changed.length,
        notes: [...(result.notes ?? [])],
        ms,
      })
    }
  }
  return { rules: records }
}
