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
]

/** Patterns the rename must leave untouched: libreoffice-kit names and the LICENSE copyright line. */
export const renameProtect: RegExp[] = [LIBREOFFICE_KIT, LICENSE_COPYRIGHT]
