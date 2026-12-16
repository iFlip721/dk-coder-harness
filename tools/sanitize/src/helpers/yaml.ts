import { isMap, isScalar, isSeq, parseDocument } from 'yaml'
import type { Document, Node, YAMLMap } from 'yaml'
import type { RepoContext } from '../context.ts'
import type { RuleResult } from '../rule.ts'

/** Cordis `!!js` expressions kept verbatim as strings so documents round-trip. */
const JS_TAG = { tag: 'tag:yaml.org,2002:js', resolve: (str: string) => str }

/** Parses YAML text keeping source tokens and `!!js` tags. */
export function parseYaml(text: string): Document.Parsed {
  return parseDocument(text, { keepSourceTokens: true, customTags: [JS_TAG] })
}

/** Applies `fn` to the parsed document of `file`; rewrites the file when `fn` returns a positive match count. */
export function editYaml(ctx: RepoContext, file: string, fn: (doc: Document.Parsed) => number): RuleResult {
  const doc = parseYaml(ctx.read(file))
  const matched = fn(doc)
  if (matched === 0) return { changed: [], matched: 0 }
  ctx.write(file, doc.toString({ lineWidth: 0 }))
  return { changed: [file], matched }
}

interface RowMatch {
  id?: string[]
  name?: string[]
}

function scalarOf(map: YAMLMap, key: string): string | undefined {
  const v = map.get(key, true)
  return isScalar(v) && typeof v.value === 'string' ? v.value : undefined
}

function rowMatches(map: YAMLMap, match: RowMatch): boolean {
  const id = scalarOf(map, 'id')
  const name = scalarOf(map, 'name')
  return (id !== undefined && !!match.id?.includes(id)) || (name !== undefined && !!match.name?.includes(name))
}

/** Row maps of a plain list, a `plugins:` list and patch `insert:` lists, each with its parent chain. */
function collectRows(doc: Document.Parsed): { seq: Node; item: Node; parentItem?: Node }[] {
  const rows: { seq: Node; item: Node; parentItem?: Node }[] = []
  const visitList = (seq: Node | null | undefined): void => {
    if (!isSeq(seq)) return
    for (const item of seq.items) {
      if (!isMap(item)) continue
      rows.push({ seq, item })
      const insert = item.get('insert', true)
      if (isSeq(insert)) {
        for (const inner of insert.items) if (isMap(inner)) rows.push({ seq: insert, item: inner, parentItem: item })
      }
    }
  }
  const root = doc.contents
  if (isSeq(root)) visitList(root)
  else if (isMap(root)) visitList(root.get('plugins', true) as Node | undefined)
  return rows
}

/**
 * Removes list rows whose `id` or `name` matches, with the comment lines directly above and the blank lines after them.
 * Everything else, including `!!js` tags, comments and quoting, stays byte-identical. A patch `insert:` entry left empty is removed too.
 * `matched` is the number of rows removed.
 */
export function removeCordisRows(ctx: RepoContext, file: string, match: RowMatch): RuleResult {
  const text = ctx.read(file)
  const doc = parseYaml(text)
  const rows = collectRows(doc)
  const removed = new Set<Node>()
  let matched = 0
  for (const r of rows) {
    if (isMap(r.item) && rowMatches(r.item, match)) {
      removed.add(r.item)
      matched++
    }
  }
  if (matched === 0) return { changed: [], matched: 0 }
  for (const r of rows) {
    if (r.parentItem && isSeq(r.seq) && r.seq.items.every((i) => removed.has(i as Node))) removed.add(r.parentItem)
  }
  // An entry removed through its parent must not be removed twice.
  const ranges = [...removed]
    .filter((n) => !rows.some((r) => r.parentItem && removed.has(r.parentItem) && r.item === n))
    .map((n) => n.range as [number, number, number])
    .sort((a, b) => b[0] - a[0])
  let out = text
  for (const range of ranges) out = cutRow(out, range[0], range[1])
  ctx.write(file, out)
  return { changed: [file], matched }
}

/** Removes the list item whose value spans `[start, end)`, the comment block above it and blank lines below it. */
function cutRow(text: string, start: number, end: number): string {
  return cutLines(text, start, end, true)
}

/**
 * Removes the whole lines spanning `[start, end)` and the comment lines directly above them.
 * With `dropBlanks`, blank lines below are removed too. A removed last line keeps the file's final-newline state and line endings.
 */
export function cutLines(text: string, start: number, end: number, dropBlanks: boolean): string {
  const lines = text.split('\n')
  const offsets: number[] = []
  let pos = 0
  for (const l of lines) {
    offsets.push(pos)
    pos += l.length + 1
  }
  const lineOf = (offset: number): number => {
    let i = 0
    while (i + 1 < offsets.length && offsets[i + 1]! <= offset) i++
    return i
  }
  let first = lineOf(start)
  const last = lineOf(Math.max(start, end - 1))
  while (first > 0 && lines[first - 1]!.trim().startsWith('#')) first--
  let after = last + 1
  if (dropBlanks) while (after < lines.length && lines[after]!.trim() === '') after++
  if (after >= lines.length - 1 && lines[lines.length - 1] === '' && !dropBlanks) {
    after = lines.length - 1
  }
  if (after >= lines.length || (dropBlanks && after >= lines.length - 1 && lines[after] === '')) {
    // Nothing follows: drop the blank lines before the row instead.
    if (dropBlanks) while (first > 0 && lines[first - 1]!.trim() === '') first--
    const kept = lines.slice(0, first)
    if (kept.length === 0) return ''
    const endsWithNewline = text.endsWith('\n')
    const joined = kept.join('\n')
    return endsWithNewline ? `${joined}\n` : joined.replace(/\r$/, '')
  }
  return [...lines.slice(0, first), ...lines.slice(after)].join('\n')
}

/**
 * Calls `fn` for every row map of a top-level list, descending into nested patch `insert:` lists.
 * @param doc Parsed cordis manifest whose root is a list.
 * @param fn Visitor called with each row map.
 */
export function forEachRow(doc: Document.Parsed, fn: (row: YAMLMap) => void): void {
  const visit = (seq: Node | null | undefined): void => {
    if (!isSeq(seq)) return
    for (const item of seq.items) {
      if (!isMap(item)) continue
      visit(item.get('insert', true) as Node | undefined)
      fn(item)
    }
  }
  visit(doc.contents as Node)
}
