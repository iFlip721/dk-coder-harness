import picomatch from 'picomatch'
import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { replaceText } from '../src/helpers/text.ts'
import { defineRule } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'

/** The fork that replaces upstream's repository and documentation site. */
export const FORK_URL = 'https://github.com/iFlip721/dk-coder-harness'

/** Paths the vendor-URL pass never edits or reports: the sanitizer itself and the MIT copyright line's file. */
export const VENDOR_URL_IGNORE = ['tools/sanitize/**', 'LICENSE']

const ignored = picomatch(VENDOR_URL_IGNORE, { dot: true })

/** A DeepSeek-owned host (`deepseek.com`, `deepseeksvc.com` and their subdomains), with or without a scheme. */
export const VENDOR_HOST = /\b((?:[\w-]+\.)*)deepseek(?:svc)?\.com\b/gi

/** Test and fixture files, whose vendor URLs are sample data rather than links a user follows. */
const TEST_FILES = ['**/tests/**', '**/*.{spec,test,e2e}.*', '**/fixtures/**']

/**
 * One vendor-URL handling entry.
 * - `fork`: the match is an upstream repository or docs link and becomes {@link FORK_URL}.
 * - `replace`: the match becomes `to` (`$n` back-references allowed).
 * - `delete-line`: every line containing the match is removed.
 */
export interface VendorUrlEntry {
  match: RegExp
  action: 'fork' | 'replace' | 'delete-line'
  /** picomatch globs; default every file. */
  files?: string[]
  to?: string
}

/** Applied in order; every entry must match at least once so upstream drift fails the run. */
export const vendorUrls: VendorUrlEntry[] = [
  // Upstream repository (both organizations) and the documentation site.
  { match: /https?:\/\/github\.com\/deepseek-(?:ai|harness)\/deepseek-harness\b/g, action: 'fork' },
  // Organization-only links (the web fetcher's User-Agent contact URL); the scope rename would point them at an unowned organization.
  { match: /https?:\/\/github\.com\/deepseek-(?:ai|harness)(?![\w/-])/g, action: 'fork' },
  { match: /https?:\/\/deepseek-harness\.github\.io\/deepseek-harness(?:\/[^\s'"`)<>\]]*)?/g, action: 'fork' },
  // Other repositories of upstream's organization and third-party forks of upstream.
  { match: /github(?:\.com\/|:)deepseek-harness\/(?!deepseek-harness\b)|github\.com\/[\w-]+\/deepseek-harness\/commit\//, action: 'delete-line', files: ['**/*.md'] },
  { match: /\bremove turtle-ui\b/, action: 'delete-line', files: ['apps/cli/reference/README*.md'] },
  // README links to DeepSeek's site and community channels.
  { match: / developed by \[DeepSeek AI\]\(https:\/\/deepseek\.com\)\./g, action: 'replace', files: ['README.md'], to: '.' },
  { match: /是由 \[DeepSeek AI\]\(https:\/\/deepseek\.com\) 开发的开源/g, action: 'replace', files: ['README.zh.md'], to: '是开源' },
  { match: /\n<table>\n(?:(?!<\/table>)[\s\S])*?cdn\.deepseek\.com[\s\S]*?<\/table>\n/g, action: 'replace', files: ['README.zh.md'], to: '' },
  { match: /discord\.gg\/4MrtZUhpxg/, action: 'delete-line', files: ['README*.md'] },
  // Service and documentation links in prose: the sentence or table row holding them goes.
  { match: VENDOR_HOST, action: 'delete-line', files: ['**/*.md'] },
  // Sample URLs in tests and fixtures move to the reserved example domain (RFC 2606).
  { match: VENDOR_HOST, action: 'replace', files: TEST_FILES, to: '$1example.com' },
]

function applyEntry(ctx: RepoContext, entry: VendorUrlEntry): RuleResult {
  const global = new RegExp(entry.match.source, entry.match.flags.includes('g') ? entry.match.flags : `${entry.match.flags}g`)
  const line = new RegExp(entry.match.source, entry.match.flags.replace(/[gy]/g, ''))
  return replaceText(ctx, entry.files ?? ['**/*'], (text, path) => {
    if (ignored(path)) return { text, count: 0 }
    if (entry.action === 'delete-line') {
      const lines = text.split('\n')
      const kept = lines.filter((l) => !line.test(l))
      return { text: kept.join('\n'), count: lines.length - kept.length }
    }
    let count = 0
    const to = entry.action === 'fork' ? FORK_URL : (entry.to ?? '')
    const next = text.replace(global, (...args: string[]) => {
      count++
      return to.replace(/\$(\d)/g, (_, n: string) => args[Number(n)] ?? '')
    })
    return { text: next, count }
  })
}

/** Lines that still hold a DeepSeek-owned host, formatted `path:line: text`. */
export function findVendorUrls(ctx: RepoContext): string[] {
  const found: string[] = []
  const host = new RegExp(VENDOR_HOST.source, 'i')
  for (const path of ctx.glob(['**/*'], VENDOR_URL_IGNORE)) {
    if (ctx.isSymlink(path) || !ctx.isText(path)) continue
    for (const [i, text] of ctx.read(path).split(/\r?\n/).entries()) {
      if (host.test(text)) found.push(`${path}:${i + 1}: ${text.trim().slice(0, 160)}`)
    }
  }
  return found
}

export const vendorUrlRule = defineRule({
  id: 'vendor-urls',
  phase: 'detach',
  description: 'Point upstream repository and docs links at the fork, delete DeepSeek service links, and fail on any vendor URL left',
  apply: (ctx) => {
    const changed = new Set<string>()
    let matched = 0
    for (const entry of vendorUrls) {
      const result = applyEntry(ctx, entry)
      if (result.matched === 0) throw new SanitizeError('no-match', `vendor-urls: entry matched nothing: ${String(entry.match)}`)
      for (const path of result.changed) changed.add(path)
      matched += result.matched
    }
    const left = findVendorUrls(ctx)
    if (left.length > 0) {
      throw new SanitizeError('audit', `vendor URLs with no handling entry:\n${left.join('\n')}`, 'vendor-urls')
    }
    return { changed: [...changed].sort(), matched }
  },
})
