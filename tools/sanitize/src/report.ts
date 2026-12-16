import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Phase } from './rule.ts'

/** Placeholder until the audit task defines its result type; kept in this one place. */
export type AuditResult = unknown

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
  return lines.join('\n')
}

/** Writes `jsonPath` (with timings) and the sibling Markdown file `<jsonPath minus .json>.md`. */
export function writeReport(report: RunReport, jsonPath: string): void {
  mkdirSync(dirname(jsonPath), { recursive: true })
  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(`${jsonPath.replace(/\.json$/, '')}.md`, renderMarkdown(report))
}
