import { posix } from 'node:path'
import { applyEdits, modify, parse } from 'jsonc-parser'
import type { ParseError } from 'jsonc-parser'
import type { RepoContext } from '../context.ts'
import { SanitizeError } from '../context.ts'
import type { RuleResult } from '../rule.ts'
import { editYaml } from './yaml.ts'
import { isMap } from 'yaml'
import { deletePaths } from './paths.ts'

const DEP_SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies', 'peerDependenciesMeta']

type JsonPath = (string | number)[]

function eolOf(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

/** Removes `path` from JSONC `text`, keeping the remaining formatting. */
function removeAt(text: string, path: JsonPath): string {
  const edits = modify(text, path, undefined, { formattingOptions: { insertSpaces: true, tabSize: 2, eol: eolOf(text) } })
  return applyEdits(text, edits)
}

function parseJsonc(file: string, text: string): unknown {
  const errors: ParseError[] = []
  const value = parse(text, errors, { allowTrailingComma: true })
  if (errors.length) throw new SanitizeError('parse', `invalid JSON in ${file}`)
  return value
}

function jsonFiles(ctx: RepoContext, pattern: string): string[] {
  return ctx.glob(pattern, ['**/node_modules/**']).filter((f) => !ctx.isSymlink(f))
}

/**
 * Removes `names` from the dependency sections of every `package.json` and from `overrides` of `pnpm-workspace.yaml`.
 * `matched` is the number of removed entries.
 */
export function removeDependency(ctx: RepoContext, names: string[]): RuleResult {
  const changed: string[] = []
  let matched = 0
  for (const file of jsonFiles(ctx, '**/package.json')) {
    let text = ctx.read(file)
    const doc = parseJsonc(file, text) as Record<string, Record<string, unknown> | undefined>
    let count = 0
    for (const section of DEP_SECTIONS) {
      const entries = doc?.[section]
      if (!entries || typeof entries !== 'object') continue
      const hits = names.filter((name) => name in entries)
      if (hits.length === 0) continue
      count += hits.length
      // A section left empty is removed instead of leaving `{}` with odd whitespace.
      if (hits.length === Object.keys(entries).length) text = removeAt(text, [section])
      else for (const name of hits) text = removeAt(text, [section, name])
    }
    if (count) {
      ctx.write(file, text)
      changed.push(file)
      matched += count
    }
  }
  if (ctx.exists('pnpm-workspace.yaml')) {
    const r = editYaml(ctx, 'pnpm-workspace.yaml', (doc) => {
      const overrides = doc.get('overrides', true)
      if (!isMap(overrides)) return 0
      let n = 0
      for (const name of names) if (overrides.delete(name)) n++
      return n
    })
    if (r.matched) {
      changed.push(...r.changed)
      matched += r.matched
    }
  }
  return { changed: changed.sort(), matched }
}

function insideDeleted(resolved: string, deletedDirs: string[]): boolean {
  return deletedDirs.some((d) => resolved === d || resolved.startsWith(`${d}/`))
}

/**
 * Removes `references[].path` entries and `compilerOptions.paths` keys or values resolving into a deleted directory,
 * in every `tsconfig*.json`. `matched` is the number of removed entries.
 */
export function removeTsconfigRefs(ctx: RepoContext, deletedDirs: string[]): RuleResult {
  const dirs = deletedDirs.map((d) => posix.normalize(d).replace(/\/$/, ''))
  const changed: string[] = []
  let matched = 0
  for (const file of jsonFiles(ctx, '**/tsconfig*.json')) {
    let text = ctx.read(file)
    const base = posix.dirname(file)
    const resolve = (p: string): string => posix.normalize(posix.join(base, p))
    let count = 0
    // Re-parse after each edit so indices stay valid.
    for (;;) {
      const doc = parseJsonc(file, text) as {
        references?: { path?: string }[]
        compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> }
      }
      let edited = false
      const refs = doc?.references
      if (Array.isArray(refs)) {
        const idx = refs.findIndex((r) => typeof r?.path === 'string' && insideDeleted(resolve(r.path), dirs))
        if (idx >= 0) {
          text = removeAt(text, ['references', idx])
          count++
          edited = true
        }
      }
      const paths = doc?.compilerOptions?.paths
      if (!edited && paths && typeof paths === 'object') {
        const pathBase = doc.compilerOptions?.baseUrl ?? '.'
        const resolveValue = (p: string): string => posix.normalize(posix.join(base, pathBase, p))
        for (const [key, values] of Object.entries(paths)) {
          const keyIsPath = key.startsWith('.') && insideDeleted(resolve(key), dirs)
          const vals = Array.isArray(values) ? values : []
          const idx = vals.findIndex((v) => typeof v === 'string' && insideDeleted(resolveValue(v), dirs))
          if (keyIsPath || (idx >= 0 && vals.length === 1)) {
            text = removeAt(text, ['compilerOptions', 'paths', key])
            count++
            edited = true
          } else if (idx >= 0) {
            text = removeAt(text, ['compilerOptions', 'paths', key, idx])
            count++
            edited = true
          }
          if (edited) break
        }
      }
      if (!edited) break
    }
    if (count) {
      ctx.write(file, text)
      changed.push(file)
      matched += count
    }
  }
  return { changed: changed.sort(), matched }
}

/**
 * Deletes workspace package directories, then detaches them from every `package.json` and `tsconfig*.json`.
 * Records the package names and directories in `ctx.deleted`. Throws `no-match` for a missing directory or `package.json`.
 */
export function deleteWorkspacePackages(ctx: RepoContext, dirs: string[]): RuleResult & { names: string[] } {
  const clean = dirs.map((d) => posix.normalize(d).replace(/\/$/, ''))
  const names: string[] = []
  for (const dir of clean) {
    if (!ctx.exists(dir)) throw new SanitizeError('no-match', `workspace package directory not found: ${dir}`)
    const manifest = `${dir}/package.json`
    if (!ctx.exists(manifest)) throw new SanitizeError('no-match', `no package.json in workspace package directory: ${dir}`)
    const name = (parseJsonc(manifest, ctx.read(manifest)) as { name?: unknown })?.name
    if (typeof name !== 'string') throw new SanitizeError('no-match', `package.json without a name: ${manifest}`)
    names.push(name)
  }
  const changed = new Set<string>(clean)
  deletePaths(ctx, clean)
  for (const d of clean) ctx.deleted.dirs.add(d)
  for (const n of names) ctx.deleted.names.add(n)
  const deps = removeDependency(ctx, names)
  const refs = removeTsconfigRefs(ctx, clean)
  for (const f of [...deps.changed, ...refs.changed]) changed.add(f)
  return { changed: [...changed].sort(), matched: clean.length, names }
}
