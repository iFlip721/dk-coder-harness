import type { RepoContext } from '../context.ts'
import type { RuleResult } from '../rule.ts'

const MAX_SAMPLES = 20
const MAX_SAMPLE_LENGTH = 200

/** Result of a text transform: the new text and the number of replacements made. */
export type TextTransform = (text: string, path: string) => { text: string; count: number }

function isPureCrlf(text: string): boolean {
  return text.includes('\r\n') && !/(?<!\r)\n/.test(text)
}

function clip(line: string): string {
  const trimmed = line.trim()
  return trimmed.length > MAX_SAMPLE_LENGTH ? `${trimmed.slice(0, MAX_SAMPLE_LENGTH)}...` : trimmed
}

/** Lines whose rewrite produced the prose form `Coder-Harness`, formatted `path:line: before → after`. */
function proseSamples(path: string, before: string, after: string): string[] {
  const a = before.split(/\r?\n/)
  const b = after.split(/\r?\n/)
  if (a.length !== b.length) return []
  const out: string[] = []
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && b[i].includes('Coder-Harness')) out.push(`${path}:${i + 1}: ${clip(a[i])} → ${clip(b[i])}`)
  }
  return out
}

/**
 * Applies `fn` to every text file matching `globs`, skipping symlinks (their targets are listed
 * separately) and binary files. CRLF files are transformed as LF and converted back, and the
 * presence or absence of a final newline is preserved. `matched` is the sum of `fn` counts;
 * `notes` holds up to 20 changed prose lines for human review.
 *
 * @param ctx Repository to edit.
 * @param globs picomatch patterns selecting files.
 * @param fn Transform returning the new text and its replacement count.
 * @returns Changed paths, total match count and prose samples.
 */
export function replaceText(ctx: RepoContext, globs: string[], fn: TextTransform): RuleResult {
  const changed: string[] = []
  const notes: string[] = []
  let matched = 0
  for (const path of ctx.glob(globs)) {
    if (ctx.isSymlink(path) || !ctx.isText(path)) continue
    const original = ctx.read(path)
    const crlf = isPureCrlf(original)
    const input = crlf ? original.replace(/\r\n/g, '\n') : original
    const result = fn(input, path)
    matched += result.count
    let output = result.text
    const eol = crlf ? '\r\n' : '\n'
    if (crlf) output = output.replace(/\n/g, '\r\n')
    const hadFinal = original.endsWith('\n')
    if (!hadFinal) output = output.replace(/\r?\n$/, '')
    else if (!output.endsWith('\n')) output += eol
    if (output === original) continue
    ctx.write(path, output)
    changed.push(path)
    for (const sample of proseSamples(path, original, output)) {
      if (notes.length < MAX_SAMPLES) notes.push(sample)
    }
  }
  return { changed, matched, notes }
}
