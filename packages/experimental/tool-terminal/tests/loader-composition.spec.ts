import { executeToolFixture } from '@coder-harness/dsh-tool-testkit'
import * as NativeToolRegistry from '@coder-harness/dsh-tool-registry-native'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createDetachedSession, unsupportedModel, provideWorkingDirectoryFixture, unsupportedInbox, registerTestAgent } from '@coder-harness/dsh-agent-loop-testkit'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@coder-harness/cordis'
import Loader from '@coder-harness/cordis-plugin-loader'
import Include from '@coder-harness/cordis-plugin-include'
import { brandString } from '@coder-harness/dsh-brand'
import type { ToolCallId } from '@coder-harness/dsh-llm'
import { type SessionId } from '@coder-harness/dsh-session'
import AgentRegistry from '@coder-harness/dsh-agent'
import type { Agent } from '@coder-harness/dsh-agent'
import SystemPrompt from '@coder-harness/dsh-system-prompt'
import ToolRuntime from '@coder-harness/dsh-tools'
import TerminalSessionService from '@coder-harness/dsh-terminal'
import SandboxProvider from '@coder-harness/dsh-sandbox'
import type { ConfinedArgv, SandboxPolicy } from '@coder-harness/dsh-sandbox'
import SandboxPolicyService from '@coder-harness/dsh-sandbox-policy'
import PersistedSessionDataService from '@coder-harness/dsh-session-data-persisted'
import SessionProjectionRegistry from '@coder-harness/dsh-session-projection'
import LocalSubprocessRuntime from '@coder-harness/dsh-subprocess-local'
import * as TerminalLocal from '@coder-harness/dsh-terminal-bash'
import * as ToolPty from '@coder-harness/dsh-tool-terminal'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

class PassthroughSandbox extends SandboxProvider {
  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: [...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}

async function agent(ctx: Context): Promise<Agent> {
  const scope = ctx.plugin(() => {})
  const id = brandString<SessionId>('pty-loader-agent')
  const session = await createDetachedSession(ctx, { id })
  const value: Agent = {
    id, options: {}, session, model: unsupportedModel(),
    inbox: unsupportedInbox(),
    status: 'idle',
    ctx: scope.ctx,
    send: () => {},
    followup: () => {}, steer: () => {}, inject: () => {}, cancel() {},
    runMaintenance: job => job(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  await registerTestAgent(ctx, value)
  return value
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

const suite = process.platform === 'linux' || process.platform === 'darwin' ? describe : describe.skip

suite('terminal real Loader composition through cordis.yml', () => {
  it('boots cordis.yml and preserves shell state across real tool calls', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-pty-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@coder-harness/dsh-agent'",
      "- name: '@coder-harness/dsh-system-prompt'",
      "- name: '@coder-harness/dsh-tools'",
      "- name: '@coder-harness/dsh-tool-registry-native'",
      "- name: '@coder-harness/dsh-terminal'",
      "- name: '@coder-harness/dsh-test-sandbox'",
      "- name: '@coder-harness/dsh-session-data-persisted'",
      "- name: '@coder-harness/dsh-session-projection'",
      "- name: '@coder-harness/dsh-sandbox-policy'",
      '  config:',
      '    mode: danger-full-access',
      `    workspaceRoot: ${JSON.stringify(root)}`,
      "- name: '@coder-harness/dsh-subprocess-local'",
      "- name: '@coder-harness/dsh-terminal-bash'",
      '  config:',
      '    pollIntervalMs: 10',
      '    exactProbeAfterMs: 20',
      '    idleSilenceMs: 250',
      '    handoffGraceMs: 250',
      '    timeoutMs: 2000',
      '    disposeGraceMs: 500',
      "- name: '@coder-harness/dsh-tool-terminal'",
      '',
    ].join('\n'))

    context = new Context()

    provideWorkingDirectoryFixture(context)
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@coder-harness/dsh-agent', AgentRegistry],
      ['@coder-harness/dsh-system-prompt', SystemPrompt],
      ['@coder-harness/dsh-tools', ToolRuntime],
      ['@coder-harness/dsh-tool-registry-native', NativeToolRegistry],
      ['@coder-harness/dsh-terminal', TerminalSessionService],
      ['@coder-harness/dsh-test-sandbox', PassthroughSandbox],
      ['@coder-harness/dsh-session-data-persisted', PersistedSessionDataService],
      ['@coder-harness/dsh-session-projection', SessionProjectionRegistry],
      ['@coder-harness/dsh-sandbox-policy', SandboxPolicyService],
      ['@coder-harness/dsh-subprocess-local', LocalSubprocessRuntime],
      ['@coder-harness/dsh-terminal-bash', TerminalLocal],
      ['@coder-harness/dsh-tool-terminal', ToolPty],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()

    const owner = await agent(context)
    const signal = new AbortController().signal
    const spawn = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('spawn'), name: 'terminal_open', arguments: { type: 'shell', name: 'main', cwd: root }, agent: owner,
    })
    expect(resultText(spawn)).toContain('started terminal session pty-1 (main)')

    await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('state'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'export KEEP=loader; cd /' }, agent: owner,
    })
    const read = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('read'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'printf "cwd=%s keep=%s\\n" "$PWD" "$KEEP"' }, agent: owner,
    })
    expect(resultText(read)).toContain('cwd=/ keep=loader')
    expect(context.terminals.list(owner)).toHaveLength(1)
  }, 15_000)
})
