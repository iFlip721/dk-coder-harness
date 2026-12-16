import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export type TreeSpec = Record<string, string | Buffer | { link: string }>

/** Creates a temporary directory populated from `spec` and returns its path. */
export function makeTree(spec: TreeSpec): string {
  const root = mkdtempSync(join(tmpdir(), 'sanitize-'))
  for (const [rel, value] of Object.entries(spec)) {
    const abs = join(root, rel)
    mkdirSync(dirname(abs), { recursive: true })
    if (typeof value === 'object' && !Buffer.isBuffer(value)) symlinkSync(value.link, abs)
    else writeFileSync(abs, value)
  }
  return root
}

/** Files whose lines satisfy the shipped allowlist's scoped rows: the pi-ai `deepseek` literals (rule 50 keeps the provider id excluded) and the app-boot `dsh: ` diagnostics. */
export const PI_AI_ALLOWED_ROWS: Record<string, string> = {
  'packages/llm/llm-pi-ai/src/catalog.ts':
    "  'deepseek': true,\n// thinkingFormat: deepseek\nbuiltinProviders().filter(provider => provider.id !== 'deepseek')\n",
  'packages/llm/llm-pi-ai/scripts/gen-provider-data.ts': "type T = Exclude<BuiltinProvider, 'deepseek'>\n",
  // The app-boot binName diagnostics the MCP manager composition spec reads.
  'packages/mcp/mcp-manager/tests/composition.spec.ts': "expect(warning).toContain('dsh: warning: 1 entry did not activate')\n",
}
