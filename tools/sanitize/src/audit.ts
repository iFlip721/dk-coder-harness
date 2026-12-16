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
  kind: 'name' | 'url' | 'command' | 'binary'
}

export interface AuditResult {
  /** Hits not covered by any allowlist entry. */
  hits: Hit[]
  staleAllow: AllowEntry[]
  ok: boolean
}

const NAME = /deep[\s_-]?seek|深度求索/i
const URL_HOST = /https?:\/\/[^\s'"`)]*(deepseek|deepseeksvc|coder-harness\.com)[^\s'"`)]*/i
const TEXT_PROBE_BYTES = 8192

/**
 * Scans every path and symlink target for the product name, and every non-symlink file for residual product names, vendor URL hosts, leftover `dsh`
 * command invocations and binary files containing `deepseek` (case-insensitive ASCII).
 * Symlinks are skipped; their content is audited through the target.
 *
 * @param ctx Sanitized repository.
 * @param allow Allowlist; each entry must permit at least one hit.
 * @returns Unallowed hits in path/line order, stale entries and the overall verdict.
 */
export function runAudits(ctx: RepoContext, allow: AllowEntry[]): AuditResult {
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

  for (const path of ctx.files()) {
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
    for (const [index, text] of buf.toString('utf8').split(/\r?\n/).entries()) {
      const line = index + 1
      if (NAME.test(text)) report({ path, line, text, kind: 'name' })
      if (URL_HOST.test(text)) report({ path, line, text, kind: 'url' })
      if (renameCommands(text).count > 0) report({ path, line, text, kind: 'command' })
    }
  }

  const staleAllow = entries.filter((e) => !e.used).map((e) => e.entry)
  return { hits, staleAllow, ok: hits.length === 0 && staleAllow.length === 0 }
}
