import type { RepoContext } from './context.ts'

export type Phase = 'delete' | 'detach' | 'rename-paths' | 'rename-contents' | 'finalize'

/** Phases in execution order. */
export const PHASES: readonly Phase[] = ['delete', 'detach', 'rename-paths', 'rename-contents', 'finalize']

/** Outcome of one rule: touched paths, number of matches found, and optional notes. */
export interface RuleResult {
  changed: string[]
  matched: number
  notes?: string[]
}

/** A sanitizer step. A non-optional rule must match at least once or the run fails. */
export interface Rule {
  id: string
  phase: Phase
  description: string
  optional?: boolean
  apply(ctx: RepoContext): RuleResult | Promise<RuleResult>
}

/** Identity helper that type-checks a rule literal. */
export function defineRule(rule: Rule): Rule {
  return rule
}

/** Combines rule results: sorted unique `changed` paths and the summed `matched` count. */
export function mergeResults(...results: RuleResult[]): RuleResult {
  return {
    changed: [...new Set(results.flatMap((r) => r.changed))].sort(),
    matched: results.reduce((n, r) => n + r.matched, 0),
  }
}
