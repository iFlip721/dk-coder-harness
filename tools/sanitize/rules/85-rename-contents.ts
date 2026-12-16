import { createHash } from 'node:crypto'
import picomatch from 'picomatch'
import { ts } from 'ts-morph'
import { SanitizeError } from '../src/context.ts'
import { renameText, replaceText } from '../src/rename.ts'
import { defineRule } from '../src/rule.ts'
import { renameProtect, scopedRenameProtect } from './allowlist.ts'
import { RENAME_IGNORE } from './80-rename-paths.ts'

const ignored = picomatch(RENAME_IGNORE.flatMap((p) => [p, `${p}/**`]), { dot: true })
const scoped = scopedRenameProtect.map(({ path, pattern }) => ({ match: picomatch(path, { dot: true }), pattern }))

/** Protected patterns for one file: the global list plus the entries scoped to its path. */
function protectFor(path: string): RegExp[] {
  return [...renameProtect, ...scoped.filter((e) => e.match(path)).map((e) => e.pattern)]
}

export const renameContentsRule = defineRule({
  id: 'rename/contents',
  phase: 'rename-contents',
  description: 'Apply the rename map to every text file, leaving protected external names and pi-ai protocol literals untouched',
  apply: (ctx) => {
    const counts: Record<string, number> = {}
    const result = replaceText(ctx, ['**/*'], (text, path) => {
      if (ignored(path)) return { text, count: 0 }
      const renamed = renameText(text, protectFor(path))
      let count = 0
      for (const [label, n] of Object.entries(renamed.counts)) {
        counts[label] = (counts[label] ?? 0) + n
        count += n
      }
      return { text: renamed.text, count }
    })
    const perPattern = Object.entries(counts)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([label, n]) => `${label}: ${n}`)
    return { ...result, notes: [`per pattern: ${perPattern.join(', ')}`, ...(result.notes ?? [])] }
  },
})

const OXLINT_CONFIG = '.oxlintrc.json'
const LINT_FINGERPRINT_SPEC = 'scripts/lint-rule-fingerprint.spec.ts'

type LintRules = Record<string, unknown>

function lintSeverity(value: unknown): number {
  const level = Array.isArray(value) ? (value as unknown[])[0] : value
  if (level === 'off' || level === 0) return 0
  if (level === 'warn' || level === 'warning' || level === 1) return 1
  if (level === 'error' || level === 2) return 2
  throw new SanitizeError('parse', `${OXLINT_CONFIG}: unsupported lint severity ${JSON.stringify(level)}`)
}

/** The fingerprint `scripts/lint-rule-fingerprint.spec.ts` computes for the enabled rules of the given overrides. */
function lintFingerprint(overrides: unknown[], indexes: number[]): string {
  const merged: LintRules = {}
  for (const index of indexes) {
    const override = overrides[index] as { rules?: LintRules } | undefined
    if (override?.rules === undefined) throw new SanitizeError('parse', `${OXLINT_CONFIG}: override ${index} has no rules object`)
    Object.assign(merged, override.rules)
  }
  const normalized = Object.fromEntries(Object.entries(merged)
    .filter(([, value]) => lintSeverity(value) > 0)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => [name, [lintSeverity(value), ...(Array.isArray(value) ? (value as unknown[]).slice(1) : [])]]))
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex')
}

/**
 * The lint fingerprint spec pins a SHA-256 of the enabled Oxlint rules, options included; the rename rewrites a rule
 * message in `.oxlintrc.json`, so this recomputes each pinned profile's fingerprint from the renamed config.
 * `matched` is the number of profiles found; it fails if the spec pins none.
 */
export const refreshLintFingerprints = defineRule({
  id: 'rename/lint-fingerprints',
  phase: 'finalize',
  description: 'Recompute the pinned Oxlint rule fingerprints from the renamed .oxlintrc.json',
  apply: (ctx) => {
    const parsed = ts.parseConfigFileTextToJson(OXLINT_CONFIG, ctx.read(OXLINT_CONFIG))
    const overrides = (parsed.config as { overrides?: unknown } | undefined)?.overrides
    if (parsed.error !== undefined || !Array.isArray(overrides)) throw new SanitizeError('parse', `${OXLINT_CONFIG}: no overrides array`)
    let matched = 0
    const spec = ctx.read(LINT_FINGERPRINT_SPEC)
    const next = spec.replace(
      /^( {4}indexes: \[([\d, ]+)\],\n {4}sha256: ')([0-9a-f]{64})(')/gm,
      (_, head: string, indexes: string, __: string, tail: string) => {
        matched++
        return `${head}${lintFingerprint(overrides, indexes.split(',').map((i) => Number(i.trim())))}${tail}`
      },
    )
    if (matched === 0) throw new SanitizeError('no-match', `${LINT_FINGERPRINT_SPEC}: no pinned profile`)
    if (next === spec) return { changed: [], matched }
    ctx.write(LINT_FINGERPRINT_SPEC, next)
    return { changed: [LINT_FINGERPRINT_SPEC], matched }
  },
})
