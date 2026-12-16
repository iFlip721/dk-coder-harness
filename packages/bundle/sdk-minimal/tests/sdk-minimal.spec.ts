/** The standalone SDK-minimal bundle's complete declared Cordis tree. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@coder-harness/cordis-plugin-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('dsh-sdk-minimal bundle', () => {
  it('declares one standalone allowlisted tree with every row dependency', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      dsh?: { bundle?: { patch?: string } }
    }
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    const patches = parseEntryYaml(readFileSync(resolve(root, manifest.dsh!.bundle!.patch!), 'utf8')) as Array<{ insert?: Array<{ id?: string; inject?: string[]; name?: string; config?: Record<string, unknown>; disabled?: unknown }> }>
    expect(patches).toHaveLength(1)
    const rows = patches[0]?.insert ?? []
    expect(rows.map(row => [row.id, row.name])).toEqual([
      ['sdk-app-startup', '@coder-harness/dsh-sdk-app'],
      ['sdk-jsonrpc-server', '@coder-harness/dsh-sdk-jsonrpc-server'],
      ['sandbox', '@coder-harness/dsh-sandbox-local'],
      ['filesystem', '@coder-harness/dsh-fs-local'],
      ['attachment-local', '@coder-harness/dsh-attachment-local'],
      ['tool-fs', '@coder-harness/dsh-tool-fs'],
      ['working-directory', '@coder-harness/dsh-working-directory'],
      ['working-directory-context', '@coder-harness/dsh-working-directory-context'],
      ['session-projection', '@coder-harness/dsh-session-projection'],
      ['token-meter', '@coder-harness/dsh-token-meter'],
      ['compaction-basic', '@coder-harness/dsh-compaction-basic'],
      ['image-offload', '@coder-harness/dsh-compaction-image-offload'],
      ['sandbox-policy', '@coder-harness/dsh-sandbox-policy'],
      ['subprocess', '@coder-harness/dsh-subprocess-local'],
      ['pty', '@coder-harness/dsh-terminal'],
      ['terminal-bash', '@coder-harness/dsh-terminal-bash'],
      ['terminal-pwsh', '@coder-harness/dsh-terminal-bash'],
      ['timer', '@coder-harness/cordis-plugin-timer'],
      ['llm', '@coder-harness/dsh-llm'],
      ['session', '@coder-harness/dsh-session-store'],
      ['session-title', '@coder-harness/dsh-session-title'],
      ['system-prompt', '@coder-harness/dsh-system-prompt'],
      ['tools', '@coder-harness/dsh-tools'],
      ['tool-registry-native', '@coder-harness/dsh-tool-registry-native'],
      ['mcp-resources', '@coder-harness/dsh-mcp-resources'],
      ['agent', '@coder-harness/dsh-agent'],
      ['llm-retry', '@coder-harness/dsh-llm-retry'],
      ['jobs', '@coder-harness/dsh-jobs-local'],
      ['agent-loop', '@coder-harness/dsh-agent-loop'],
      ['persistent-bash', '@coder-harness/dsh-tool-bash-persistent'],
      ['persistent-pwsh', '@coder-harness/dsh-tool-pwsh-persistent'],
      ['sessions', '@coder-harness/dsh-session-persistence-jsonl'],
      ['session-data-persisted', '@coder-harness/dsh-session-data-persisted'],
      ['session-checkpoint-policy', '@coder-harness/dsh-session-checkpoint-policy'],
    ])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.config).toEqual({ profile: 'sdk-minimal' })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      inject: ['sdkAppStartup', 'loader'],
      config: { maxTokensAsSuccess: false },
    })
    expect(rows.find(row => row.id === 'llm-coder-harness')?.config).toEqual({
      apiKeyEnv: 'CODER_HARNESS_API_KEY',
      defaultContextWindow: { __jsExpr: 'Number(process.env.DSH_CONTEXT_WINDOW ?? 1000000)' },
      streamIdleTimeoutMs: 172800000,
    })
    expect(rows.find(row => row.id === 'system-prompt')?.config).toEqual({
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: { __jsExpr: "process.env.DSH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'" },
    })
    expect(rows.find(row => row.id === 'agent-loop')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'tool-fs')?.config).toEqual({ read: false, readImage: true, write: false, edit: false })
    expect(rows.find(row => row.id === 'compaction-basic')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'terminal-bash')).toMatchObject({
      disabled: { __jsExpr: "process.platform === 'win32'" },
    })
    expect(rows.find(row => row.id === 'terminal-pwsh')).toMatchObject({
      disabled: { __jsExpr: "process.platform !== 'win32'" },
      config: { shellDialect: 'pwsh', timeoutMs: 300000 },
    })
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual(
      [...new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))].sort(),
    )
  })
})
