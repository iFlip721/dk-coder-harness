import { readFileSync, readlinkSync } from 'node:fs'
import { join } from 'node:path'
import picomatch from 'picomatch'
import type { RepoContext } from './context.ts'
import { renameCommands } from './rename.ts'

/** Permits matching lines in matching files; an entry that permits nothing is stale. */
export interface AllowEntry {
  /** picomatch glob over repo-relative paths. */
  path: string
  /** Tested against the line text; for `binary` hits it is tested against the file path. */
  pattern: RegExp
  reason: string
}

export interface Hit {
  path: string
  /** 1-based; 0 for binary, path and symlink-target hits. */
  line: number
  text: string
  kind: 'name' | 'url' | 'command' | 'binary' | 'feature' | 'install' | 'brand'
}

/** Options for {@link runAudits}. */
export interface AuditOptions {
  /**
   * Scan only these repo-relative files (for example the refreshed lockfile). Stale allowlist entries are not reported
   * for a partial scan, because entries for other files cannot match.
   */
  paths?: string[]
}

export interface AuditResult {
  /** Hits not covered by any allowlist entry. */
  hits: Hit[]
  staleAllow: AllowEntry[]
  ok: boolean
}

const NAME = /deep[\s_-]?seek|深度求索/i
const URL_HOST = /https?:\/\/[^\s'"`)]*(deepseek|deepseeksvc|coder-harness\.com)[^\s'"`)]*/i
/** Upstream's organization and docs site after the scope rename: neither is owned by the fork. */
const RENAMED_UPSTREAM_URL = /github\.com[/:]coder-harness\b|(?<![\w-])coder-harness\.github\.io/i
/** Copy of DeepSeek-only features (account, API key billing, Search/Fetch APIs, cloud recognition) after the rename. */
const FEATURE_COPY = /Coder-Harness[ -](?:account|API key|Search API|Fetch API|server-side search|balance|cloud recognition|official)/i
const FEATURE_FILES = picomatch(['packages/**/src/**', '**/locale/**'], { dot: true })
/** Installing a package of the `@coder-harness` scope, which no one owns on npm. */
const INSTALL = /(?:npx|npm i(?:nstall)?|pnpm (?:add|dlx))(?: -g)? @coder-harness\//
const INSTALL_IGNORED = picomatch('snapshots/**', { dot: true })
/** The `DSH` display brand; `DSH_*` variables, `DSH.x` identifiers and `DSH-` compounds are excluded (rule 86 edits the compounds it ships). */
const DISPLAY_BRAND = /\bDSH\b(?![_\-]|\.\w)/
const LOCALE_FILES = picomatch(['**/locales.ts', '**/locales/*.ts', '**/locale/*.json', '**/*.i18n.yaml'], { dot: true })
const TEXT_PROBE_BYTES = 8192

/**
 * Scans every path and symlink target for the product name, and every non-symlink file for residual product names, vendor URL hosts and renamed
 * upstream links, leftover `dsh` command invocations, installs of the unowned `@coder-harness` scope (outside `snapshots/`), DeepSeek-only
 * feature copy (package `src/` and `locale/` files), the `DSH` display brand (locale files) and binary files containing `deepseek`
 * (case-insensitive ASCII). Symlinks are skipped; their content is audited through the target.
 *
 * @param ctx Sanitized repository.
 * @param allow Allowlist; each entry must permit at least one hit.
 * @param options `paths` restricts the scan to those files.
 * @returns Unallowed hits in path/line order, stale entries and the overall verdict.
 */
export function runAudits(ctx: RepoContext, allow: AllowEntry[], options: AuditOptions = {}): AuditResult {
  const entries = allow.map((entry) => ({
    entry,
    glob: picomatch(entry.path, { dot: true }),
    pattern: new RegExp(entry.pattern.source, entry.pattern.flags.replace(/[gy]/g, '')),
    used: false,
  }))
  const hits: Hit[] = []

  const report = (hit: Hit): void => {
    let allowed = false
    for (const e of entries) {
      if (e.glob(hit.path) && e.pattern.test(hit.text)) {
        e.used = true
        allowed = true
      }
    }
    if (!allowed) hits.push(hit)
  }

  const paths = options.paths === undefined ? ctx.files() : [...options.paths].sort()
  for (const path of paths) {
    if (NAME.test(path)) report({ path, line: 0, text: path, kind: 'name' })
    if (ctx.isSymlink(path)) {
      const target = readlinkSync(join(ctx.root, path))
      if (NAME.test(target)) report({ path, line: 0, text: `${path} -> ${target}`, kind: 'name' })
      continue
    }
    const buf = readFileSync(join(ctx.root, path))
    if (buf.subarray(0, TEXT_PROBE_BYTES).includes(0)) {
      if (buf.toString('latin1').toLowerCase().includes('deepseek')) {
        report({ path, line: 0, text: path, kind: 'binary' })
      }
      continue
    }
    const feature = FEATURE_FILES(path)
    const install = !INSTALL_IGNORED(path)
    const locale = LOCALE_FILES(path)
    for (const [index, text] of buf.toString('utf8').split(/\r?\n/).entries()) {
      const line = index + 1
      if (NAME.test(text)) report({ path, line, text, kind: 'name' })
      if (URL_HOST.test(text) || RENAMED_UPSTREAM_URL.test(text)) report({ path, line, text, kind: 'url' })
      if (renameCommands(text).count > 0) report({ path, line, text, kind: 'command' })
      if (feature && FEATURE_COPY.test(text)) report({ path, line, text, kind: 'feature' })
      if (install && INSTALL.test(text)) report({ path, line, text, kind: 'install' })
      if (locale && DISPLAY_BRAND.test(text)) report({ path, line, text, kind: 'brand' })
    }
  }

  const staleAllow = options.paths === undefined ? entries.filter((e) => !e.used).map((e) => e.entry) : []
  return { hits, staleAllow, ok: hits.length === 0 && staleAllow.length === 0 }
}
