import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AuditResult } from './audit.ts'
import type { Phase } from './rule.ts'

export type { AuditResult }

/** Markdown lists at most this many audit hits; the JSON report keeps all of them. */
export const MAX_LISTED_HITS = 200

export interface RuleRecord {
  id: string
  phase: Phase
  matched: number
  changed: number
  notes: string[]
  ms: number
}

export interface RunReport {
  upstreamSha?: string
  rules: RuleRecord[]
  audit?: AuditResult
  /** Set when the run failed; `rules` then holds the records gathered before the failure. */
  error?: { code: string; message: string; ruleId?: string }
}

/** Renders a deterministic Markdown report: no timestamps or durations. */
export function renderMarkdown(report: RunReport): string {
  const lines = ['# Sanitize report', '']
  if (report.upstreamSha) lines.push(`Upstream: \`${report.upstreamSha}\``, '')
  lines.push('| Rule | Phase | Matched | Changed |', '| --- | --- | ---: | ---: |')
  for (const r of report.rules) lines.push(`| ${r.id} | ${r.phase} | ${r.matched} | ${r.changed} |`)
  lines.push('')
  const noted = report.rules.filter((r) => r.notes.length > 0)
  if (noted.length > 0) {
    lines.push('## Notes', '')
    for (const r of noted) for (const note of r.notes) lines.push(`- ${r.id}: ${note}`)
    lines.push('')
  }
  if (report.error) {
    lines.push('## Error', '', `- code: ${report.error.code}`)
    if (report.error.ruleId) lines.push(`- rule: ${report.error.ruleId}`)
    lines.push(`- message: ${report.error.message}`, '')
  }
  if (report.audit) {
    const { hits, staleAllow } = report.audit
    lines.push('## Audit', '', report.audit.ok ? 'Passed.' : `Failed: ${hits.length} hits, ${staleAllow.length} stale allowlist entries.`, '')
    for (const hit of hits.slice(0, MAX_LISTED_HITS)) lines.push(`- ${hit.path}:${hit.line} (${hit.kind})`)
    if (hits.length > MAX_LISTED_HITS) lines.push(`- … ${hits.length - MAX_LISTED_HITS} more`)
    if (hits.length > 0) lines.push('')
    if (staleAllow.length > 0) {
      lines.push('Stale allowlist entries:', '')
      for (const e of staleAllow) lines.push(`- ${e.path} ${e.pattern.source}`)
      lines.push('')
    }
  }
  return lines.join('\n')
}

/** Writes `jsonPath` (with timings) and the sibling Markdown file `<jsonPath minus .json>.md`. */
export function writeReport(report: RunReport, jsonPath: string): void {
  mkdirSync(dirname(jsonPath), { recursive: true })
  writeFileSync(jsonPath, `${JSON.stringify(report, (_key, value: unknown) => (value instanceof RegExp ? value.source : value), 2)}\n`)
  writeFileSync(`${jsonPath.replace(/\.json$/, '')}.md`, renderMarkdown(report))
}
