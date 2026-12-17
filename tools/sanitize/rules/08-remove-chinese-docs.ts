import { posix } from 'node:path'
import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, editExact, replaceText } from '../src/helpers/text.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

/**
 * The fork's documentation is English only. Upstream keeps a Simplified Chinese `foo.zh.md` beside each `foo.md` and a
 * `foo.i18n.yaml` record of the pair's section hashes; both go, and what pointed at a translation points at the English
 * page. The model-driven translation-prompt tool goes with them, and the translation-only doc gates are unhooked. The
 * pairing library under `scripts/` stays, because upstream's doc generators import it. Chinese UI locale strings and
 * assets (`locale/zh.json`, `*.zh.svg`) are product copy, not documentation, and stay.
 */

const TRANSLATIONS = '**/*.zh.md'
const PAIR_RECORDS = '**/*.i18n.yaml'
/** The tool that renders `docs/i18n/translation-prompt.md` into a model request, with its tests and their inputs. */
const PROMPT_TOOL = [
  'scripts/translation-prompt.ts',
  'scripts/verify-translation-prompt.ts',
  'scripts/translation-prompt.spec.ts',
  'scripts/translation-prompt.expected.spec.ts',
  'scripts/fixtures/translation-prompt',
  'scripts/snapshots/translation-prompt-v4',
]

export const deleteChineseDocs = defineRule({
  id: 'i18n/delete-chinese-docs',
  phase: 'delete',
  description: 'Delete every Chinese documentation translation (*.zh.md), bilingual pair record (*.i18n.yaml) and the translation-prompt tool',
  apply(ctx) {
    const missing = PROMPT_TOOL.filter((path) => !ctx.exists(path))
    if (missing.length > 0) throw new SanitizeError('no-match', `i18n/delete-chinese-docs: not found: ${missing.join(', ')}`)
    const tool = deletePaths(ctx, PROMPT_TOOL)
    const translations = ctx.glob(TRANSLATIONS)
    const records = ctx.glob(PAIR_RECORDS)
    if (translations.length === 0) throw new SanitizeError('no-match', `i18n/delete-chinese-docs: no ${TRANSLATIONS} files`)
    if (records.length === 0) throw new SanitizeError('no-match', `i18n/delete-chinese-docs: no ${PAIR_RECORDS} files`)
    for (const path of [...translations, ...records]) ctx.delete(path)
    return mergeResults(tool, { changed: [...translations, ...records], matched: translations.length + records.length })
  },
})

/**
 * `English | [中文](foo.zh.md)` on its own line after an English page's H1, with the blank line that follows it. Doc
 * templates carry it inside a fence, so it goes there too; inline examples are never at a line start.
 */
const SWITCHER = /^English \| \[中文\]\((?:<[^>\n]*\.zh\.md>|[^)\n]*\.zh\.md)\)\n\n?/gm
/** A Markdown link whose target is a `.zh.md` page, in `(path)` or `(<path>)` form, with an optional fragment. */
const LINK = /\]\((?:<([^>\n]*?)\.zh\.md(?:#[^>\n]*)?>|([^)\s<]*?)\.zh\.md(?:#[^)\s]*)?)\)/g
/** Fenced code blocks and inline code spans, whose text is quoted rather than linked. */
const CODE = /(^```[\s\S]*?^```$|`[^`\n]*`)/m

/** The English sibling of a deleted translation that `target` names relative to `from`, or undefined. */
function englishSibling(ctx: RepoContext, from: string, target: string): string | undefined {
  if (target.includes('://')) return undefined
  const base = target.startsWith('/') ? target.slice(1) : posix.join(posix.dirname(from), target)
  return !ctx.exists(`${base}.zh.md`) && ctx.exists(`${base}.md`) ? base : undefined
}

/** Drops language switchers and points links to deleted translations at their English pages; code keeps its links. */
function unlinkMarkdown(ctx: RepoContext): RuleResult {
  return replaceText(ctx, ['**/*.md'], (text, path) => {
    let count = 0
    const relink = (prose: string): string =>
      prose.replace(LINK, (link, bracketed: string | undefined, bare: string | undefined) => {
        const target = bracketed ?? bare!
        if (englishSibling(ctx, path, target) === undefined) return link
        count++
        // Chinese heading anchors do not exist on the English page, so the fragment goes.
        return bracketed === undefined ? `](${target}.md)` : `](<${target}.md>)`
      })
    const parts = text.replace(SWITCHER, () => (count++, '')).split(new RegExp(CODE.source, 'gm'))
    return { text: parts.map((part, i) => (i % 2 === 1 ? part : relink(part))).join(''), count }
  })
}

/** Points a plugin's Chinese `meta.detail` at its English detail page once the translation is gone. */
function unlinkLocaleDetails(ctx: RepoContext): RuleResult {
  return replaceText(ctx, ['**/locale/zh.json'], (text, path) => {
    let count = 0
    const root = posix.dirname(posix.dirname(path))
    const next = text.replace(/("detail": ")([^"\n]+)\.zh\.md"/g, (whole, key: string, target: string) => {
      if (ctx.exists(posix.join(root, `${target}.zh.md`))) return whole
      if (!ctx.exists(posix.join(root, `${target}.md`))) throw new SanitizeError('no-match', `${path}: no English detail page for ${target}.zh.md`)
      count++
      return `${key}${target}.md"`
    })
    return { text: next, count }
  })
}

/** Removes deleted translations from package `files` lists; an entry must be followed by another, so no comma dangles. */
function unlistPackageFiles(ctx: RepoContext): RuleResult {
  return replaceText(ctx, ['**/package.json'], (text, path) => {
    let count = 0
    const root = posix.dirname(path)
    const next = text.replace(/^ *"([^"\n]+\.zh\.md)"(,?)\n/gm, (line, file: string, comma: string) => {
      if (ctx.exists(posix.join(root, file))) return line
      if (comma === '') throw new SanitizeError('no-match', `${path}: ${file} is the last entry of its list`)
      count++
      return ''
    })
    return { text: next, count }
  })
}

export const unlinkChineseDocs = defineRule({
  id: 'i18n/unlink-chinese-docs',
  phase: 'detach',
  description: 'Drop language switchers and point links, plugin detail pages and package file lists at the English docs',
  apply: (ctx) => mergeResults(unlinkMarkdown(ctx), unlinkLocaleDetails(ctx), unlistPackageFiles(ctx)),
})

const DOC_STANDARD_SPEC = 'scripts/doc-standard.spec.ts'

/**
 * Unhooks the translation-pairing and translation-prompt gates from upstream's doc gate lists, which no tree without
 * translations passes, and updates the specs that read deleted translations or count paired files.
 */
export const detachTranslationGates = defineRule({
  id: 'i18n/detach-translation-gates',
  phase: 'detach',
  description: 'Unhook the translation-only doc gates and update the specs that read Chinese translations',
  apply: (ctx) =>
    mergeResults(
      editExact(ctx, [
        { file: 'package.json', from: '    "verify-translation-prompt": "tsx scripts/verify-translation-prompt.ts",\n', to: '' },
        { file: 'scripts/run-gates.ts', from: /^ {4}pnpmScript\('translation-pairing', [^\n]*\n/m, to: '' },
        { file: 'scripts/run-gates.ts', from: /^ {4}pnpmScript\('translation-prompt', [^\n]*\n/m, to: '' },
        {
          file: 'scripts/run-gates.spec.ts',
          from: "    expect(ids.slice(0, 11)).toEqual([\n      'doc-typecheck', 'doc-graphs', 'cli-help', 'markdown-links', 'type-equivalence',\n      'cordis-catalog', 'cordis-inspect-catalog', 'workflow-guest', 'mermaid', 'translation-pairing', 'markdown-wrap',\n",
          to: "    expect(ids.slice(0, 10)).toEqual([\n      'doc-typecheck', 'doc-graphs', 'cli-help', 'markdown-links', 'type-equivalence',\n      'cordis-catalog', 'cordis-inspect-catalog', 'workflow-guest', 'mermaid', 'markdown-wrap',\n",
        },
        { file: DOC_STANDARD_SPEC, from: "    expect(skill).toContain('session-persistence-jsonl/README.zh.md')\n", to: '' },
        {
          file: DOC_STANDARD_SPEC,
          from: /^ {2}it\('keeps bilingual release metadata consistent with the writer and tagged evidence', \(\) => \{\n[\s\S]*?\n {2}\}\)\n/m,
          to: "  it('keeps release metadata consistent with the writer and tagged evidence', () => {\n    validateSessionFormatRelease(readFileSync(resolve(root, 'docs/session-format-status.md'), 'utf8'), readCurrentSessionFormatVersion(root))\n  })\n",
        },
        // One historical format reference per version, no longer an English and Chinese pair.
        { file: DOC_STANDARD_SPEC, from: 'expect(files.length).toBe(readCurrentSessionFormatVersion(root) * 2)', to: 'expect(files.length).toBe(readCurrentSessionFormatVersion(root))' },
        { file: DOC_STANDARD_SPEC, from: /\ndescribe\('reference-example README pair', \(\) => \{\n[\s\S]*?\n\}\)\n/, to: '' },
      ]),
      // Eight product-identifier cases read a deleted translation; one import-rewrite case names one.
      editCounted(ctx, 'scripts/rescope-vendor.spec.ts', [[/^ {4}'[^'\n]+\.zh\.md',\n/gm, '', 9]]),
    ),
})
