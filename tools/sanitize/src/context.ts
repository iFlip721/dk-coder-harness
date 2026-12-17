import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import picomatch from 'picomatch'
import type { RuleRecord } from './report.ts'

export type SanitizeErrorCode = 'collision' | 'no-match' | 'audit' | 'binary' | 'parse' | 'usage'

/** Failure raised by the sanitizer, tagged with a machine-readable code and an optional rule id. */
export class SanitizeError extends Error {
  readonly code: SanitizeErrorCode
  readonly ruleId?: string
  /** Records of the rules that completed before a runner failure, attached by `runRules`. */
  partialRecords?: RuleRecord[]

  constructor(code: SanitizeErrorCode, message: string, ruleId?: string) {
    super(message)
    this.name = 'SanitizeError'
    this.code = code
    this.ruleId = ruleId
  }
}

const TEXT_PROBE_BYTES = 8192

function lexists(abs: string): boolean {
  try {
    lstatSync(abs)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

/** Walks `root` with lstat, listing symlinks as entries and never descending into them. */
function walk(root: string, rel: string, out: string[]): void {
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`
    if (rel === '' && entry.name === '.git') continue
    if (entry.isDirectory()) walk(root, path, out)
    else out.push(path)
  }
}

/** In-memory index plus synchronous file operations over a checked-out repository tree. */
export class RepoContext {
  /** Workspace packages removed during this run; filled by deleteWorkspacePackages, read by rule 50. */
  readonly deleted: { names: Set<string>; dirs: Set<string> } = { names: new Set(), dirs: new Set() }
  private index: Set<string>
  /** Indexed paths that `delete` removed during this run; a `move` does not count. */
  private readonly removed = new Set<string>()

  private constructor(readonly root: string, files: string[]) {
    this.index = new Set(files)
  }

  /** Builds the file index for `root`. */
  static load(root: string): RepoContext {
    const files: string[] = []
    walk(root, '', files)
    return new RepoContext(root, files)
  }

  /** Repo-relative POSIX paths, sorted, excluding `.git/`; symlinks are listed as themselves. */
  files(): readonly string[] {
    return [...this.index].sort()
  }

  /** Sorted files matching `patterns` (picomatch semantics, `dot: true`) and not matching `ignore`. */
  glob(patterns: string | string[], ignore: string[] = []): string[] {
    const match = picomatch(patterns, { dot: true, ignore })
    return this.files().filter((f) => match(f))
  }

  exists(p: string): boolean {
    return lexists(join(this.root, p))
  }

  isSymlink(p: string): boolean {
    try {
      return lstatSync(join(this.root, p)).isSymbolicLink()
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  }

  /** False when a NUL byte appears in the first 8192 bytes; symlinks evaluate their target. */
  isText(p: string): boolean {
    const fd = openSync(join(this.root, p), 'r')
    try {
      const buf = Buffer.alloc(TEXT_PROBE_BYTES)
      const n = readSync(fd, buf, 0, TEXT_PROBE_BYTES, 0)
      return !buf.subarray(0, n).includes(0)
    } finally {
      closeSync(fd)
    }
  }

  /** Reads UTF-8 text, following symlinks; throws `SanitizeError('binary')` for non-text files. */
  read(p: string): string {
    if (!this.isText(p)) throw new SanitizeError('binary', `refusing to read binary file: ${p}`)
    return readFileSync(join(this.root, p), 'utf8')
  }

  /** Writes text (UTF-8) or bytes through a symlink to its target; the link itself is preserved. */
  write(p: string, content: string | Uint8Array): void {
    const abs = join(this.root, p)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content)
    this.index.add(p)
  }

  /** Removes a file, symlink or directory (recursively) and updates the index. */
  delete(p: string): void {
    rmSync(join(this.root, p), { recursive: true, force: true })
    const prefix = `${p}/`
    for (const f of this.index) if (f === p || f.startsWith(prefix)) this.removed.add(f)
    this.removeFromIndex(p)
  }

  /** Whether `delete` removed the file or symlink `p` during this run. */
  wasDeleted(p: string): boolean {
    return this.removed.has(p)
  }

  /** The target a symlink stores, as written (often relative to the link's directory). */
  linkTarget(p: string): string {
    return readlinkSync(join(this.root, p))
  }

  /** Moves a file, symlink or directory; throws `SanitizeError('collision')` if `to` exists. */
  move(from: string, to: string): void {
    const absTo = join(this.root, to)
    if (lexists(absTo)) throw new SanitizeError('collision', `cannot move ${from} to ${to}: destination exists`)
    mkdirSync(dirname(absTo), { recursive: true })
    renameSync(join(this.root, from), absTo)
    const prefix = `${from}/`
    for (const f of [...this.index]) {
      if (f === from) {
        this.index.delete(f)
        this.index.add(to)
      } else if (f.startsWith(prefix)) {
        this.index.delete(f)
        this.index.add(`${to}/${f.slice(prefix.length)}`)
      }
    }
  }

  private removeFromIndex(p: string): void {
    const prefix = `${p}/`
    for (const f of [...this.index]) if (f === p || f.startsWith(prefix)) this.index.delete(f)
  }
}
