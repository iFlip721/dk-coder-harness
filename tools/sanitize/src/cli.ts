import { parseArgs } from 'node:util'
import { rules } from '../rules/index.ts'
import { RepoContext, SanitizeError } from './context.ts'
import { writeReport } from './report.ts'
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
  if (values.until && !PHASES.includes(values.until as Phase)) {
    usage(`--until must be one of: ${PHASES.join(', ')}`)
  }
  const ctx = RepoContext.load(values.root)
  const report = await runRules(ctx, rules, {
    until: values.until as Phase | undefined,
    only: values.only?.split(',').filter(Boolean),
  })
  if (values['upstream-sha']) report.upstreamSha = values['upstream-sha']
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
