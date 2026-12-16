import type { AllowEntry } from '../src/audit.ts'

/** The kit's package names, also as split path segments (`'@deepseek-ai', 'libreoffice-kit'`, `"@deepseek-ai" / "libreoffice-kit-wasm"`). */
const LIBREOFFICE_KIT = /@deepseek-ai(?:\/|['"`][ \t]*[,/][ \t]*['"`])libreoffice-kit[\w-]*/
const LIBREOFFICE_KIT_REPOSITORY = /github\.com\/deepseek-ai\/dsh-libreoffice-kit/
const LICENSE_COPYRIGHT = /Copyright \(c\) \d{4} DeepSeek\b/

const PI_AI = 'packages/llm/llm-pi-ai'

/**
 * `deepseek` literals that `@earendil-works/pi-ai` defines: its `thinkingFormat` value and its built-in provider id.
 * Each is listed explicitly and scoped to the files that hold it; the rename leaves them untouched there.
 */
const PI_AI_LITERALS: Array<{ path: string; pattern: RegExp; reason: string }> = [
  {
    path: `${PI_AI}/src/catalog.ts`,
    pattern: /^ {2}'deepseek': true,$/m,
    reason: 'pi-ai thinkingFormat value (a reasoning wire format other providers also use); the Record key gate requires it',
  },
  {
    path: `${PI_AI}/src/{catalog,index}.ts`,
    pattern: /thinkingFormat: deepseek|`deepseek` and `openrouter` send/,
    reason: 'Documentation of the pi-ai deepseek thinkingFormat value',
  },
  {
    path: `${PI_AI}/{src,scripts}/*.ts`,
    pattern: /provider\.id !== 'deepseek'|Exclude<BuiltinProvider, \\?'deepseek\\?'>/,
    reason: 'pi-ai built-in provider id, excluded so DeepSeek cannot be selected (D2)',
  },
  {
    path: `${PI_AI}/tests/*.ts`,
    pattern: /getBuiltinModels\('deepseek'\)|thinkingFormat: 'deepseek'/,
    reason: 'pi-ai built-in catalog provider and thinkingFormat values that the adapter tests read as fixture data; the pi-ai types accept no other spelling',
  },
]

/** Residual-name exceptions from DESIGN.md "Allowlist"; each must match at least once. */
export const allowlist: AllowEntry[] = [
  { path: '**/LICENSE', pattern: LICENSE_COPYRIGHT, reason: 'MIT condition: copyright lines are never modified' },
  {
    path: '**',
    pattern: LIBREOFFICE_KIT,
    reason: 'External published package; its name cannot be renamed wherever it is imported, declared or resolved',
  },
  {
    path: '**',
    pattern: LIBREOFFICE_KIT_REPOSITORY,
    reason: "Source repository of the external MPL-2.0 package, named by its attribution and notices",
  },
  ...PI_AI_LITERALS,
]

/** Patterns the rename must leave untouched everywhere: libreoffice-kit names, its repository and copyright lines. */
export const renameProtect: RegExp[] = [LIBREOFFICE_KIT, LIBREOFFICE_KIT_REPOSITORY, LICENSE_COPYRIGHT]

/** Patterns the rename leaves untouched only in files matching `path` (the pi-ai protocol literals). */
export const scopedRenameProtect: Array<{ path: string; pattern: RegExp }> = PI_AI_LITERALS.map(({ path, pattern }) => ({
  path,
  pattern,
}))
