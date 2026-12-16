import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface Step {
  name?: string
  uses?: string
  run?: string
  with?: Record<string, unknown>
  env?: Record<string, string>
}
interface Job {
  needs?: string
  permissions?: Record<string, string>
  steps: Step[]
}

const workflow = parse(readFileSync(fileURLToPath(new URL('../../../.github/workflows/sanitize.yml', import.meta.url)), 'utf8')) as {
  permissions: Record<string, string>
  jobs: Record<string, Job>
}
const text = (job: Job): string => JSON.stringify(job)

describe('sanitize workflow', () => {
  it('grants the default token no write permission at any level', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' })
    for (const job of Object.values(workflow.jobs)) expect(job.permissions).toEqual({ contents: 'read' })
  })

  it('keeps SYNC_TOKEN and stored credentials out of the job that runs upstream and npm code', () => {
    const build = workflow.jobs.build!
    expect(text(build)).not.toContain('secrets.')
    const checkout = build.steps.find((s) => s.uses?.startsWith('actions/checkout@'))!
    expect(checkout.with?.['persist-credentials']).toBe(false)
    const runs = build.steps.map((s) => s.run ?? '').join('\n')
    for (const script of ['stage.sh', 'gate.sh', 'docker-smoke.sh', 'pack.sh', 'pnpm test', 'pnpm typecheck']) expect(runs).toContain(script)
    expect(runs).not.toContain('publish.sh')
  })

  it('prepares the bubblewrap sandbox the unit tests need before the gate runs them', () => {
    const steps = workflow.jobs.build!.steps.map((s) => s.run ?? '')
    const prepare = steps.findIndex((run) => run.includes('scripts/prepare-ci-bubblewrap.sh'))
    const gate = steps.findIndex((run) => run.includes('gate.sh'))
    expect(prepare).toBeGreaterThan(-1)
    expect(prepare).toBeLessThan(gate)
  })

  it('publishes from a fresh checkout without installing or running anything from the artifact', () => {
    const publish = workflow.jobs.publish!
    expect(publish.needs).toBe('build')
    const runs = publish.steps.map((s) => s.run ?? '').join('\n')
    expect(runs).toContain('tools/sanitize/scripts/publish.sh')
    expect(runs).not.toMatch(/\bpnpm\b|\bnpm\b|\bnode\b|gate\.sh|stage\.sh|docker/)
    expect(publish.steps.some((s) => s.uses?.startsWith('pnpm/') || s.uses?.startsWith('actions/setup-node'))).toBe(false)
    // publish.sh comes from the master checkout, never from the extracted tree.
    expect(runs).not.toMatch(/"\$out"\/[^ ]*\.sh|\$RUNNER_TEMP\/out\/[^ ]*\.sh/)
  })
})
