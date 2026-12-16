import { parseArgs } from 'node:util'
import { allowlist } from '../rules/allowlist.ts'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Rule } from './rule.ts'
import { runAudits } from './audit.ts'
import { RepoContext, SanitizeError } from './context.ts'
import { type RunReport, writeReport } from './report.ts'
import { PHASES, type Phase } from './rule.ts'
import { runRules } from './runner.ts'

function usage(message: string): never {
  throw new SanitizeError('usage', message)
}

/**
 * Audits only `paths` (comma-separated, repo-relative) under `root` with the shipped allowlist and runs no rules; stage.sh
 * uses it for the lockfile it refreshes after the sanitize run. Stale allowlist entries are not reported for a partial scan.
 */
function auditOnly(root: string, paths: string[]): void {
  if (paths.length === 0) usage('--audit-only needs at least one path')
  const ctx = RepoContext.load(root)
  const missing = paths.filter((p) => !ctx.exists(p))
  if (missing.length > 0) usage(`--audit-only: not found: ${missing.join(', ')}`)
  const audit = runAudits(ctx, allowlist, { paths })
  if (!audit.ok) {
    const listed = audit.hits.map((h) => `${h.path}:${h.line} (${h.kind}): ${h.text.trim().slice(0, 160)}`)
    throw new SanitizeError('audit', `audit failed: ${audit.hits.length} hits\n${listed.join('\n')}`)
  }
}

async function main(): Promise<void> {
  let values
  try {
    ;({ values } = parseArgs({
      options: {
        root: { type: 'string' },
        rules: { type: 'string' },
        report: { type: 'string' },
        until: { type: 'string' },
        only: { type: 'string' },
        'upstream-sha': { type: 'string' },
        'audit-only': { type: 'string' },
      },
      strict: true,
    }))
  } catch (error) {
    usage((error as Error).message)
  }
  if (!values.root) usage('--root <dir> is required')
  if (values.until !== undefined && !PHASES.includes(values.until as Phase)) {
    usage(`--until must be one of: ${PHASES.join(', ')}`)
  }
  if (values['audit-only'] !== undefined) {
    if (values.rules !== undefined || values.until !== undefined || values.only !== undefined) {
      usage('--audit-only cannot be combined with --rules, --until or --only')
    }
    auditOnly(values.root, values['audit-only'].split(',').filter(Boolean))
    return
  }
  // `--rules <module>` swaps the rule set (tests use it); the default is the shipped catalog.
  const rulesUrl = values.rules ? pathToFileURL(resolve(values.rules)).href : new URL('../rules/index.ts', import.meta.url).href
  const { rules } = (await import(rulesUrl)) as { rules: Rule[] }
  const ctx = RepoContext.load(values.root)
  const report: RunReport = { rules: [] }
  if (values['upstream-sha']) report.upstreamSha = values['upstream-sha']
  try {
    const run = await runRules(ctx, rules, {
      until: values.until as Phase | undefined,
      only: values.only?.split(',').filter(Boolean),
    })
    report.rules = run.rules
    if (values.until === undefined && values.only === undefined) {
      report.audit = runAudits(ctx, allowlist)
      if (!report.audit.ok) {
        throw new SanitizeError(
          'audit',
          `audit failed: ${report.audit.hits.length} hits, ${report.audit.staleAllow.length} stale allowlist entries`,
        )
      }
    }
  } catch (error) {
    if (error instanceof SanitizeError) {
      if (error.partialRecords) report.rules = error.partialRecords
      report.error = { code: error.code, message: error.message, ...(error.ruleId ? { ruleId: error.ruleId } : {}) }
    }
    if (values.report) {
      try {
        writeReport(report, values.report)
      } catch (writeError) {
        console.error(`could not write report: ${(writeError as Error).message}`)
      }
    }
    throw error
  }
  if (values.report) writeReport(report, values.report)
}

try {
  await main()
} catch (error) {
  if (error instanceof SanitizeError) {
    console.error(`code: ${error.code}`)
    if (error.ruleId) console.error(`rule: ${error.ruleId}`)
    console.error(error.message)
    process.exit(error.code === 'usage' ? 2 : 1)
  }
  throw error
}
