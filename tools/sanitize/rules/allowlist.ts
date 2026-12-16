import type { AllowEntry } from '../src/audit.ts'

const LIBREOFFICE_KIT = /@deepseek-ai\/libreoffice-kit[\w-]*/
const LICENSE_COPYRIGHT = /Copyright \(c\) \d{4} DeepSeek\b/

/** Residual-name exceptions from DESIGN.md "Allowlist"; each must match at least once. */
export const allowlist: AllowEntry[] = [
  { path: 'LICENSE', pattern: LICENSE_COPYRIGHT, reason: 'MIT condition: the copyright line is never modified' },
  {
    path: '**/package.json',
    pattern: LIBREOFFICE_KIT,
    reason: 'External published package; cannot be renamed',
  },
  {
    path: 'pnpm-lock.yaml',
    pattern: LIBREOFFICE_KIT,
    reason: 'Lockfile integrity and resolution entries for the external package',
  },
  {
    path: 'packages/llm/llm-pi-ai/src/catalog.ts',
    pattern: /^ {2}'deepseek': true,$/,
    reason: "pi-ai thinkingFormat value (a reasoning wire format other providers also use); the Record key gate requires it",
  },
  {
    path: 'packages/llm/llm-pi-ai/src/{catalog,index}.ts',
    pattern: /thinkingFormat: deepseek|`deepseek` and `openrouter` send/,
    reason: 'Documentation of the pi-ai deepseek thinkingFormat value',
  },
  {
    path: 'packages/llm/llm-pi-ai/{src,scripts}/*.ts',
    pattern: /provider\.id !== 'deepseek'|Exclude<BuiltinProvider, 'deepseek'>/,
    reason: 'pi-ai built-in provider id, excluded so DeepSeek cannot be selected (D2)',
  },
]

/** Patterns the rename must leave untouched: libreoffice-kit names and the LICENSE copyright line. */
export const renameProtect: RegExp[] = [LIBREOFFICE_KIT, LICENSE_COPYRIGHT]
