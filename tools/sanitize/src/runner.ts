import type { RepoContext } from './context.ts'
import { SanitizeError } from './context.ts'
import type { RuleRecord, RunReport } from './report.ts'
import { PHASES, type Phase, type Rule } from './rule.ts'

/**
 * Runs rules phase by phase, keeping declaration order within a phase.
 * @param opts.until Last phase to run (inclusive).
 * @param opts.only Rule ids to run; others are skipped.
 * @returns Per-rule records in execution order.
 * @throws SanitizeError `usage` for duplicate rule ids, unknown `only` ids or an invalid `until`;
 *   every SanitizeError raised during the run carries `partialRecords`.
 * @throws SanitizeError `no-match` when a required rule matches nothing; rule errors propagate unchanged.
 */
export async function runRules(
  ctx: RepoContext,
  rules: Rule[],
  opts: { until?: Phase; only?: string[] } = {},
): Promise<RunReport> {
  const ids = new Set<string>()
  for (const rule of rules) {
    if (ids.has(rule.id)) throw new SanitizeError('usage', `duplicate rule id: ${rule.id}`, rule.id)
    ids.add(rule.id)
  }
  const unknown = (opts.only ?? []).filter((id) => !ids.has(id))
  if (unknown.length > 0) throw new SanitizeError('usage', `unknown rule id in --only: ${unknown.join(', ')}`)
  if (opts.only?.length === 0) throw new SanitizeError('usage', '--only must list at least one rule id')
  const last = opts.until === undefined ? PHASES.length - 1 : PHASES.indexOf(opts.until)
  if (last < 0) throw new SanitizeError('usage', `--until must be one of: ${PHASES.join(', ')}`)
  const records: RuleRecord[] = []
  try {
    await runPhases(ctx, rules, opts.only, last, records)
  } catch (error) {
    if (error instanceof SanitizeError) error.partialRecords = records
    throw error
  }
  return { rules: records }
}

async function runPhases(
  ctx: RepoContext,
  rules: Rule[],
  only: string[] | undefined,
  last: number,
  records: RuleRecord[],
): Promise<void> {
  for (const [index, phase] of PHASES.entries()) {
    if (index > last) break
    for (const rule of rules) {
      if (rule.phase !== phase) continue
      if (only && !only.includes(rule.id)) continue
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
}
