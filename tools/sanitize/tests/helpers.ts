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

/** Files whose lines satisfy the shipped allowlist's pi-ai `deepseek` rows (rule 50 keeps the provider id excluded). */
export const PI_AI_ALLOWED_ROWS: Record<string, string> = {
  'packages/llm/llm-pi-ai/src/catalog.ts':
    "  'deepseek': true,\n// thinkingFormat: deepseek\nbuiltinProviders().filter(provider => provider.id !== 'deepseek')\n",
  'packages/llm/llm-pi-ai/scripts/gen-provider-data.ts': "type T = Exclude<BuiltinProvider, 'deepseek'>\n",
  'packages/llm/llm-pi-ai/tests/catalog.spec.ts': "const [m] = getBuiltinModels('deepseek')\n",
}
