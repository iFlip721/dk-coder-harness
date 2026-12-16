import { lstatSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import picomatch from 'picomatch'
import type { RepoContext } from './context.ts'
import type { RuleResult } from './rule.ts'
import { replaceText } from './helpers/text.ts'

export { replaceText }

const ALNUM = /[A-Za-z0-9]/
const PLACEHOLDER = ''
const NAME_PATTERN = /deep[ \t_-]?seek|深度求索/i

type Form = 'upper' | 'lower' | 'cap'
type Mode = 'text' | 'path'

function formOf(match: string): Form {
  if (!/[a-z]/.test(match)) return 'upper'
  if (!/[A-Z]/.test(match)) return 'lower'
  return 'cap'
}

/** Case-preserving spelling of `coder<sep>harness` for combined `deepseek<sep>harness` matches. */
function combined(match: string, sep: string): string {
  const form = formOf(match)
  if (form === 'upper') return `CODER${sep}HARNESS`
  if (form === 'lower') return `coder${sep}harness`
  return `Coder${sep}Harness`
}

const CODE_BEFORE = /(?:\b(?:new|class|extends|implements)[ \t]+|[<.])$/
const CODE_AFTER = /^(?:\??\.[A-Za-z_$]|\(|<|\[)/
const KEY_BEFORE = /(?:[{,][ \t]*|^[ \t]*)$/
const KEY_AFTER = /^[ \t]*:(?!:)[ \t]*\S/
/** A file name's extension: `deepseek.md` names a file, whose renamed form is kebab. */
const FILE_EXTENSION = /^\.(?:[cm]?[jt]sx?|md|json|ya?ml|txt|png|svg|css)\b/
const DECL_BEFORE = /\b(?:const|let|var|function|type|interface|enum)[ \t]+$/
const DECL_AFTER = /^[ \t]*[=({<;]/
const BRACE_BEFORE = /\b(?:import|export)\b[^\n{}]*\{[^\n{}]*$/
const BRACE_AFTER = /^[ \t]*[,}]/
const ELEMENT_BEFORE = /,[ \t]*$/
const ELEMENT_AFTER = /^[ \t]*[\])]/

/** True when a match sits in a code-shaped position on its own line: an operand, declaration, import, object key or last array element or argument. */
function codeContext(head: string, tail: string): boolean {
  if (CODE_BEFORE.test(head) || CODE_AFTER.test(tail)) return true
  if (KEY_BEFORE.test(head.slice(head.lastIndexOf('\n') + 1)) && KEY_AFTER.test(tail)) return true
  if (DECL_BEFORE.test(head) && DECL_AFTER.test(tail)) return true
  if (ELEMENT_BEFORE.test(head) && ELEMENT_AFTER.test(tail)) return true
  return BRACE_BEFORE.test(head) && BRACE_AFTER.test(tail)
}

/** Replacement for a bare `deepseek` match, chosen from its case form and neighbouring characters. */
function bare(match: string, before: string, after: string, tail: string, head: string, mode: Mode): string {
  const form = formOf(match)
  if (form === 'upper') return 'CODER_HARNESS'
  const snake = before === '_' || after === '_'
  if (ALNUM.test(before) || ALNUM.test(after)) {
    return form === 'lower' && !ALNUM.test(before) ? 'coderHarness' : 'CoderHarness'
  }
  if (snake) return form === 'lower' ? 'coder_harness' : mode === 'path' ? 'CoderHarness' : 'Coder_Harness'
  if (before === '-' || after === '-' || before === '/' || after === '/') {
    return form === 'lower' ? 'coder-harness' : mode === 'path' ? 'CoderHarness' : 'Coder-Harness'
  }
  if (mode === 'text' && codeContext(head, tail) && !(form === 'lower' && FILE_EXTENSION.test(tail))) {
    return form === 'lower' ? 'coderHarness' : 'CoderHarness'
  }
  if (form === 'cap' && codeContext(head, tail)) return 'CoderHarness'
  if (form === 'lower') return 'coder-harness'
  return mode === 'path' ? 'CoderHarness' : 'Coder-Harness'
}

interface MapRule {
  label: string
  re: RegExp
  to: (match: string, offset: number, whole: string) => string
}

const TEXT_RULES: MapRule[] = [
  { label: 'deepseek-ai/deepseek-harness', re: /(?<!@)deepseek-ai\/deepseek-harness/gi, to: () => 'iFlip721/dk-coder-harness' },
  { label: '@deepseek-ai/', re: /@deepseek-ai\//gi, to: () => '@coder-harness/' },
  // The scope or org name anywhere a slash does not follow: quoted path segments, regex-escaped and Windows separators, prose, `deepseek-ai-dsh-x` stems and `deepseek-aidsh-x` anchors.
  {
    label: 'deepseek-ai',
    re: /(?<![\w.])@?deepseek-ai(?=dsh|[^\w/]|$)/gim,
    to: (m) => (m.startsWith('@') ? '@coder-harness' : 'coder-harness'),
  },
  { label: 'DeepSeek Harness', re: /deep[ \t]?seek[ \t]harness/gi, to: () => 'Coder-Harness' },
  {
    label: 'DeepSeekHarness',
    re: /deepseekharness/gi,
    to: (m) => (/^[a-z]/.test(m) ? 'coderHarness' : formOf(m) === 'upper' ? 'CODERHARNESS' : 'CoderHarness'),
  },
  { label: 'deepseek-harness', re: /deepseek-harness/gi, to: (m) => combined(m, '-') },
  { label: 'DEEPSEEK_HARNESS', re: /DEEPSEEK_HARNESS/g, to: () => 'CODER_HARNESS' },
  { label: 'deepseek_harness', re: /deepseek_harness/gi, to: (m) => combined(m, '_') },
  { label: '深度求索', re: /深度求索/g, to: () => 'Coder-Harness' },
]

const BARE = /deep[ \t_-]?seek/gi
const BARE_LABELS: Record<Form, string> = { cap: 'DeepSeek', lower: 'deepseek', upper: 'DEEPSEEK' }

function bump(counts: Record<string, number>, label: string, n = 1): void {
  counts[label] = (counts[label] ?? 0) + n
}

/** Masks leftover `deepseek-ai/<x>` tokens (for example model ids) so the residual audit reports them. */
function maskOrgTokens(work: string, saved: string[]): string {
  return work.replace(/(?<![@\w])deepseek-ai\/[^\s'"`)<>\]]*/gi, (m) => {
    saved.push(m)
    return `${PLACEHOLDER}${saved.length - 1}${PLACEHOLDER}`
  })
}

function transform(text: string, protect: RegExp[], mode: Mode): { text: string; counts: Record<string, number> } {
  const counts: Record<string, number> = {}
  const saved: string[] = []
  let work = text
  for (const re of protect) {
    const global = re.global ? re : new RegExp(re.source, `${re.flags}g`)
    work = work.replace(global, (m) => {
      saved.push(m)
      return `${PLACEHOLDER}${saved.length - 1}${PLACEHOLDER}`
    })
  }
  for (const rule of TEXT_RULES) {
    if (rule.label === 'DeepSeek Harness') work = maskOrgTokens(work, saved)
    work = work.replace(rule.re, (m, ...rest) => {
      bump(counts, rule.label)
      return rule.to(m, rest[rest.length - 2] as number, rest[rest.length - 1] as string)
    })
  }
  work = work.replace(BARE, (m, ...rest) => {
    const offset = rest[rest.length - 2] as number
    const whole = rest[rest.length - 1] as string
    bump(counts, BARE_LABELS[formOf(m)])
    return bare(m, whole[offset - 1] ?? '', whole[offset + m.length] ?? '', whole.slice(offset + m.length), whole.slice(0, offset), mode)
  })
  if (saved.length > 0) {
    work = work.replace(new RegExp(`${PLACEHOLDER}(\\d+)${PLACEHOLDER}`, 'g'), (_, i: string) => saved[Number(i)])
  }
  return { text: work, counts }
}

/**
 * Applies the DESIGN rename map to `text`, classifying each bare match by its neighbouring characters.
 *
 * @param text Input text.
 * @param protect Patterns whose matches are left untouched.
 * @returns Rewritten text and counts keyed by the rename-map row's From label (hits only).
 */
export function renameText(text: string, protect: RegExp[]): { text: string; counts: Record<string, number> } {
  return transform(text, protect, 'text')
}

/**
 * Applies the rename map to one path segment: kebab `deepseek` becomes `coder-harness`, snake
 * `deepseek_` becomes `coder_harness_`, `DeepSeek` becomes `CoderHarness`.
 *
 * @param segment A single path component.
 * @returns The renamed component; unchanged when it holds no match.
 */
export function renamePathSegment(segment: string): string {
  if (/^@deepseek-ai$/i.test(segment)) return '@coder-harness'
  return transform(segment, [], 'path').text
}

const COMMAND = new RegExp(
  [
    // Line start (optionally after a `$ `/`> ` prompt): a subcommand or flag follows, or nothing.
    /(?<=^[ \t]*(?:[$>] )?)dsh(?=[ \t]+(?:-|[a-z])|[ \t]*$)/.source,
    // After `$ `, `pnpm ` or `npx `.
    /(?<=\$ |\bpnpm (?:run |exec )?|\bnpx )dsh(?=[ \t]+\S|[`'"]|\s|$|[,;:)]|\.(?:\s|$))/.source,
    // After a backtick or quote: arguments (or a `<placeholder>`) or a `dsh: ` diagnostic prefix follow.
    /(?<=[`'"])dsh(?=[ \t]+[-\w<]|:[ \t])/.source,
    // After a `\n` escape in a string: the `dsh: ` diagnostic prefix of a later output line.
    /(?<=\\n)dsh(?=:[ \t])/.source,
    // After an environment assignment such as `KEY=value dsh`.
    /(?<=\b[A-Z_][A-Z0-9_]*=\S*[ \t]+)dsh(?![\w@/.-])/.source,
    // Backtick-quoted inline code.
    /(?<=`)dsh(?=`)/.source,
    // Anywhere else, when a flag or one of the launcher's subcommands follows.
    /(?<![\w@/.$-])dsh(?=[ \t]+(?:--?[a-z]|(?:web|headless|tui|plugin|rescue|sdk|acp)\b))/.source,
  ].join('|'),
  'gm',
)

/**
 * Rewrites the `dsh` executable to `cdh` where it is a command token: at the start of a line when a
 * subcommand or flag (or nothing) follows; after `pnpm `, `npx ` or `$ `; after a backtick or
 * quote when arguments or a `dsh: ` diagnostic prefix follow; a `dsh: ` diagnostic prefix after a `\n` string
 * escape; after an environment assignment
 * (`KEY=value dsh`); as backtick-quoted inline code; and
 * anywhere a flag or a launcher subcommand (`web`, `headless`, `tui`, `plugin`, `rescue`, `sdk`, `acp`)
 * follows. A quoted bare `'dsh'`/`"dsh"`, a line-initial `dsh:` key and other code operands are
 * identifiers (the package-manifest field and profile namespace) and are left alone, as are
 * `dsh-<pkg>`, `DSH_`, `.dsh/` and `dsh.client`.
 *
 * @param text Input text.
 * @returns Rewritten text and the number of replacements.
 */
export function renameCommands(text: string): { text: string; count: number } {
  let count = 0
  const out = text.replace(COMMAND, () => {
    count++
    return 'cdh'
  })
  return { text: out, count }
}

function renameSegments(path: string): string {
  return path.split('/').map(renamePathSegment).join('/')
}

function linkResolves(ctx: RepoContext, linkPath: string, target: string): boolean {
  try {
    lstatSync(join(ctx.root, posix.dirname(linkPath), target))
    return true
  } catch {
    // ENOENT-style failure: the candidate target does not exist, so it is not a valid re-point.
    return false
  }
}

/**
 * Renames every path segment containing the product name, deepest paths first, then re-points
 * symlinks whose targets were renamed. A destination that already exists fails with a
 * `collision` SanitizeError before any further move.
 *
 * @param ctx Repository to edit.
 * @param ignore picomatch patterns; matching paths and their descendants are skipped.
 * @returns Renamed paths (new locations), the number of moves and re-pointed links.
 */
export function renamePaths(ctx: RepoContext, ignore: string[]): RuleResult {
  const skip = ignore.length > 0 ? picomatch(ignore, { dot: true }) : () => false
  const ignored = (p: string): boolean => {
    const parts = p.split('/')
    for (let i = 1; i <= parts.length; i++) if (skip(parts.slice(0, i).join('/'))) return true
    return false
  }
  const candidates = new Set<string>()
  for (const file of ctx.files()) {
    const parts = file.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join('/')
      if (NAME_PATTERN.test(parts[i - 1])) candidates.add(p)
    }
  }
  const ordered = [...candidates].sort((a, b) => b.split('/').length - a.split('/').length || (a < b ? -1 : 1))
  const changed: string[] = []
  let matched = 0
  for (const from of ordered) {
    if (ignored(from)) continue
    const slash = from.lastIndexOf('/')
    const parent = slash === -1 ? '' : from.slice(0, slash)
    const name = from.slice(slash + 1)
    const renamed = renamePathSegment(name)
    if (renamed === name) continue
    const to = parent === '' ? renamed : `${parent}/${renamed}`
    ctx.move(from, to)
    changed.push(to)
    matched++
  }
  for (const link of ctx.files()) {
    if (!ctx.isSymlink(link) || ignored(link)) continue
    const target = readlinkSync(join(ctx.root, link))
    const next = renameSegments(target)
    if (next === target || linkResolves(ctx, link, target) || !linkResolves(ctx, link, next)) continue
    const abs = join(ctx.root, link)
    unlinkSync(abs)
    symlinkSync(next, abs)
    changed.push(link)
    matched++
  }
  return { changed: changed.sort(), matched }
}
