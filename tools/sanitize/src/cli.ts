import { parseArgs } from 'node:util'
import { allowlist } from '../rules/allowlist.ts'
import { rules } from '../rules/index.ts'
import { runAudits } from './audit.ts'
import { RepoContext, SanitizeError } from './context.ts'
import { type RunReport, writeReport } from './report.ts'
import { PHASES, type Phase } from './rule.ts'
import { runRules } from './runner.ts'

function usage(message: string): never {
  throw new SanitizeError('usage', message)
}

async function main(): Promise<void> {
  let values
  try {
    ;({ values } = parseArgs({
      options: {
        root: { type: 'string' },
        report: { type: 'string' },
        until: { type: 'string' },
        only: { type: 'string' },
        'upstream-sha': { type: 'string' },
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
