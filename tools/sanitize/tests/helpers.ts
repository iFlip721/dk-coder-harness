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
