import { Node, Project, ScriptKind, SyntaxKind } from 'ts-morph'
import type { SourceFile, Statement, VariableDeclaration } from 'ts-morph'
import { SanitizeError } from '../context.ts'
import type { RepoContext } from '../context.ts'
import type { RuleResult } from '../rule.ts'

export interface RemoveImportsOptions {
  /** Expression statements whose source text matches any pattern are removed. */
  removeCallsMatching?: RegExp[]
}

type Matcher = string | RegExp

const SPECIFIER_SCAN = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g

/** Resets `lastIndex` so global or sticky patterns behave like plain tests. */
function test(re: RegExp, text: string): boolean {
  re.lastIndex = 0
  return re.test(text)
}

function specifierMatches(specifier: string, modules: Matcher[]): boolean {
  return modules.some((m) =>
    typeof m === 'string' ? specifier === m || specifier.startsWith(`${m}/`) : test(m, specifier),
  )
}

/** Cheap text check deciding whether a file is worth parsing. */
function worthParsing(text: string, modules: Matcher[], calls: RegExp[]): boolean {
  if (calls.some((re) => test(re, text))) return true
  const strings = modules.filter((m): m is string => typeof m === 'string')
  if (strings.some((s) => text.includes(s))) return true
  if (modules.length === strings.length) return false
  for (const m of text.matchAll(SPECIFIER_SCAN)) if (specifierMatches(m[2]!, modules)) return true
  return false
}

/** Names introduced by an import declaration. */
function importBindings(decl: Node): string[] {
  if (!Node.isImportDeclaration(decl)) return []
  const names: string[] = []
  const def = decl.getDefaultImport()
  if (def) names.push(def.getText())
  const ns = decl.getNamespaceImport()
  if (ns) names.push(ns.getText())
  for (const spec of decl.getNamedImports()) names.push((spec.getAliasNode() ?? spec.getNameNode()).getText())
  return names
}

/** Identifier names bound by one variable declarator, including destructured bindings. */
function declaratorNames(d: VariableDeclaration): string[] {
  const name = d.getNameNode()
  return Node.isIdentifier(name) ? [name.getText()] : name.getDescendantsOfKind(SyntaxKind.Identifier).map((i) => i.getText())
}

/**
 * Returns the node to delete when `stmt` must disappear while the output stays valid: the statement itself
 * inside a statement list, or the enclosing `if` when `stmt` is its unbraced sole branch. Other unbraced
 * bodies (else, loops, labels) return undefined and are left for the typecheck.
 */
function removableStatement(stmt: Statement): Statement | undefined {
  const parent = stmt.getParent()
  if (!parent) return undefined
  if (Node.isSourceFile(parent) || Node.isBlock(parent) || Node.isModuleBlock(parent) || Node.isCaseClause(parent) || Node.isDefaultClause(parent))
    return stmt
  if (Node.isIfStatement(parent) && parent.getThenStatement() === stmt && !parent.getElseStatement()) return removableStatement(parent)
  return undefined
}

/** True when the identifier is a declaration or property name, not a reference to a binding. */
function isNonReference(id: Node): boolean {
  const parent = id.getParent()
  if (!parent) return false
  if (Node.isPropertyAccessExpression(parent)) return parent.getNameNode() === id
  if (Node.isQualifiedName(parent)) return parent.getRight() === id
  if (Node.isPropertyAssignment(parent)) return parent.getNameNode() === id
  if (Node.isPropertyNamed(parent) || Node.isNamed(parent)) return parent.getNameNode() === id
  if (Node.isBindingElement(parent)) return parent.getNameNode() === id || parent.getPropertyNameNode() === id
  return false
}

/** Stops the upward search; references inside these nodes are not removed through an outer statement. */
function isBoundary(node: Node): boolean {
  return (
    Node.isSourceFile(node) ||
    Node.isBlock(node) ||
    Node.isModuleBlock(node) ||
    Node.isFunctionDeclaration(node) ||
    Node.isFunctionExpression(node) ||
    Node.isMethodDeclaration(node) ||
    Node.isConstructorDeclaration(node) ||
    Node.isGetAccessorDeclaration(node) ||
    Node.isSetAccessorDeclaration(node) ||
    Node.isClassDeclaration(node) ||
    Node.isClassExpression(node)
  )
}

interface Target {
  node: Node
  remove: () => void
  names: string[]
}

function statementTarget(stmt: Statement, names: string[]): Target | undefined {
  const node = removableStatement(stmt)
  return node && { node, remove: () => node.remove(), names }
}

/** Finds the nearest removable construct above `id`, or undefined when nothing safe applies. */
function targetFor(id: Node): Target | undefined {
  let crossedFunction = false
  let prev: Node = id
  for (let node: Node | undefined = id; node; prev = node, node = node.getParent()) {
    if (isBoundary(node)) return undefined
    if (Node.isArrowFunction(node)) {
      // Only an expression body is crossed; a block body would have exposed a statement first.
      if (node.getBody() !== prev) return undefined
      crossedFunction = true
      continue
    }
    if (Node.isJsxAttribute(node) || Node.isJsxSpreadAttribute(node)) return { node, remove: () => node.remove(), names: [] }
    if (Node.isPropertyAssignment(node) || Node.isShorthandPropertyAssignment(node))
      return { node, remove: () => node.remove(), names: [] }
    if (Node.isSpreadAssignment(node)) return { node, remove: () => node.remove(), names: [] }
    const parent = node.getParent()
    if (parent && Node.isArrayLiteralExpression(parent) && parent.getElements().includes(node as never))
      return { node, remove: () => parent.removeElement(node as never), names: [] }
    if (Node.isCaseClause(node) && node.getExpression() === prev) return { node, remove: () => node.remove(), names: [] }
    if (crossedFunction) continue
    if (Node.isExpressionStatement(node)) return statementTarget(node, [])
    if (Node.isVariableDeclaration(node)) {
      const stmt = node.getParent()?.getParent()
      if (Node.isVariableStatement(stmt) && stmt.getDeclarations().length > 1)
        return { node, remove: () => node.remove(), names: declaratorNames(node) }
    }
    if (Node.isVariableStatement(node)) return statementTarget(node, node.getDeclarations().flatMap(declaratorNames))
    if (Node.isTypeAliasDeclaration(node) || Node.isInterfaceDeclaration(node)) return statementTarget(node, [node.getName()])
    if (Node.isPropertySignature(node) || Node.isMethodSignature(node)) {
      const owner = node.getParent()
      if (Node.isInterfaceDeclaration(owner) && owner.getMembers().length === 1)
        return { node: owner, remove: () => owner.remove(), names: [owner.getName()] }
      return { node, remove: () => node.remove(), names: [] }
    }
    if (Node.isIfStatement(node) && node.getExpression() === prev) return statementTarget(node, [])
  }
  return undefined
}

/** Removes top-level statements whose text matches one of `patterns`; returns how many were removed. */
function removeMatchingCalls(sf: SourceFile, patterns: RegExp[]): number {
  const matching = sf
    .getDescendantsOfKind(SyntaxKind.ExpressionStatement)
    .filter((s) => patterns.some((re) => test(re, s.getText())))
  // Only the innermost matching statements: an enclosing statement matches through its nested callbacks.
  const hits = matching.filter(
    (s) => !matching.some((o) => o !== s && o.getStart() >= s.getStart() && o.getEnd() <= s.getEnd()),
  )
  let removed = 0
  for (const stmt of hits) {
    const node = stmt.wasForgotten() ? undefined : removableStatement(stmt)
    if (!node || node.wasForgotten()) continue
    node.remove()
    removed++
  }
  return removed
}

function removeReferences(sf: SourceFile, bindings: Set<string>): void {
  for (let progress = true; progress && bindings.size > 0; ) {
    progress = false
    const targets: Target[] = []
    for (const id of sf.getDescendantsOfKind(SyntaxKind.Identifier)) {
      if (!bindings.has(id.getText()) || isNonReference(id)) continue
      const t = targetFor(id)
      if (t && !targets.some((o) => o.node === t.node)) targets.push(t)
    }
    const outermost = targets.filter((t) => !targets.some((o) => o !== t && o.node.containsRange(t.node.getPos(), t.node.getEnd()) && o.node !== t.node))
    for (const t of outermost.reverse()) {
      if (t.node.wasForgotten()) continue
      for (const n of t.names) bindings.add(n)
      t.remove()
      progress = true
    }
  }
}

/**
 * Removes imports/re-exports of `modules` (strings also match subpaths) and the statements, attributes,
 * properties, elements and clauses that reference the removed bindings, across files matching `globs`.
 * `matched` counts removed import/export declarations; call removals are summarized in `notes`.
 */
export function removeImportsOf(
  ctx: RepoContext,
  globs: string[],
  modules: Matcher[],
  opts: RemoveImportsOptions = {},
): RuleResult {
  const calls = opts.removeCallsMatching ?? []
  const files = ctx.glob(globs).filter((f) => /\.(?:ts|tsx|mts|cts)$/.test(f) && !ctx.isSymlink(f))
  const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true })
  const changed: string[] = []
  const notes: string[] = []
  let matched = 0
  for (const file of files) {
    const text = ctx.read(file)
    if (!worthParsing(text, modules, calls)) continue
    let next: string
    let removedDecls = 0
    let removedCalls = 0
    try {
      let sf = project.createSourceFile(`/${file}`, text, {
        overwrite: true,
        scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS,
      })
      const bindings = new Set<string>()
      // Declarations are cut as text so the comments above them (often the module's JSDoc) stay in place.
      const cuts: [number, number][] = []
      for (const decl of [...sf.getImportDeclarations(), ...sf.getExportDeclarations()]) {
        const spec = decl.getModuleSpecifierValue()
        if (spec === undefined || !specifierMatches(spec, modules)) continue
        for (const n of importBindings(decl)) bindings.add(n)
        cuts.push(ownLines(text, decl) ?? [decl.getStart(), decl.getEnd()])
        removedDecls++
      }
      if (cuts.length > 0) {
        let cut = text
        for (const [start, end] of cuts.sort((a, b) => b[0] - a[0])) cut = cut.slice(0, start) + cut.slice(end)
        sf = project.createSourceFile(`/${file}`, cut, {
          overwrite: true,
          scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS,
        })
      }
      removedCalls = calls.length > 0 ? removeMatchingCalls(sf, calls) : 0
      removeReferences(sf, bindings)
      next = sf.getFullText()
      project.removeSourceFile(sf)
    } catch (error) {
      throw new SanitizeError('parse', `${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (next === text) continue
    ctx.write(file, next)
    changed.push(file)
    matched += removedDecls
    if (removedCalls > 0) notes.push(`${file}: removed ${removedCalls} matching call statement(s)`)
  }
  return { changed, matched, ...(notes.length > 0 ? { notes } : {}) }
}

/** Line range `[start, end)` covering `node` when it occupies whole lines (an optional trailing comma allowed). */
function ownLines(text: string, node: Node): [number, number] | undefined {
  const start = node.getStart()
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  if (text.slice(lineStart, start).trim() !== '') return undefined
  const nl = text.indexOf('\n', node.getEnd())
  const lineEnd = nl < 0 ? text.length : nl + 1
  if (!/^\s*,?\s*$/.test(text.slice(node.getEnd(), lineEnd))) return undefined
  return [lineStart, lineEnd]
}

/**
 * Removes list entries naming one of `values`, across TypeScript files matching `globs`: an object property keyed by the
 * string literal, an array element that is the literal, or a tuple element of an array whose first item is the literal.
 * An entry is removed only when it occupies whole lines, so inline argument lists and tuples are left alone. With
 * `subpaths`, a literal `<value>/<rest>` also matches. `matched` is the number of removed entries.
 */
export function removeStringEntries(
  ctx: RepoContext,
  globs: string[],
  values: string[],
  opts: { subpaths?: boolean } = {},
): RuleResult {
  const wanted = new Set(values)
  const matches = (s: string): boolean => wanted.has(s) || (opts.subpaths === true && values.some((v) => s.startsWith(`${v}/`)))
  const files = ctx.glob(globs).filter((f) => /\.(?:ts|tsx|mts|cts)$/.test(f) && !ctx.isSymlink(f))
  const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true })
  const changed: string[] = []
  let matched = 0
  for (const file of files) {
    const text = ctx.read(file)
    if (!values.some((v) => text.includes(v))) continue
    const ranges: [number, number][] = []
    try {
      const sf = project.createSourceFile(`/${file}`, text, {
        overwrite: true,
        scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS,
      })
      for (const lit of sf.getDescendantsOfKind(SyntaxKind.StringLiteral)) {
        if (!matches(lit.getLiteralValue())) continue
        const parent = lit.getParent()
        let entry: Node | undefined
        if (Node.isPropertyAssignment(parent) && parent.getNameNode() === lit) entry = parent
        else if (Node.isArrayLiteralExpression(parent)) {
          const outer = parent.getParent()
          entry = Node.isArrayLiteralExpression(outer) && parent.getElements()[0] === lit ? parent : lit
        }
        const range = entry && ownLines(text, entry)
        if (range) ranges.push(range)
      }
      project.removeSourceFile(sf)
    } catch (error) {
      throw new SanitizeError('parse', `${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
    const outer = ranges
      .sort((a, b) => a[0] - b[0] || b[1] - a[1])
      .filter((r, i, all) => !all.slice(0, i).some((o) => o[0] <= r[0] && r[1] <= o[1]))
    if (outer.length === 0) continue
    let next = text
    for (const [start, end] of [...outer].reverse()) next = next.slice(0, start) + next.slice(end)
    ctx.write(file, next)
    changed.push(file)
    matched += outer.length
  }
  return { changed, matched }
}

const TEST_CALL = /^(?:it|test)(?:\.\w+)*(?:\(|$)/
const SUITE_CALL = /^describe(?:\.\w+)*(?:\(|$)/

/** Removes `describe(...)` statements whose callback no longer contains a test case; the runner fails an empty suite. */
function removeEmptySuites(sf: SourceFile): void {
  const hasCase = (node: Node): boolean =>
    node.getDescendantsOfKind(SyntaxKind.CallExpression).some((c) => TEST_CALL.test(c.getExpression().getText()))
  const suites = sf.getDescendantsOfKind(SyntaxKind.ExpressionStatement).filter((s) => {
    const expr = s.getExpression()
    // A suite passes its body as a callback; `describe.mockRestore()` on a spy that is named `describe` does not.
    return Node.isCallExpression(expr) && SUITE_CALL.test(expr.getExpression().getText())
      && expr.getArguments().some((a) => Node.isArrowFunction(a) || Node.isFunctionExpression(a))
  })
  // Descendants come in document order, so reversing removes inner suites before their parents are tested.
  for (const stmt of suites.reverse()) if (!stmt.wasForgotten() && !hasCase(stmt)) stmt.remove()
}

/** Options for {@link removeTestCases}. */
export interface RemoveTestCasesOptions {
  /**
   * Also remove top-level, non-exported helpers that only the removed cases referenced, so `noUnusedLocals` passes.
   * Off by default: a later rule may delete such a helper by an exact pattern that must still match.
   */
  pruneOrphanedHelpers?: boolean
}

/** Identifier occurrence counts across the file. */
function identifierCounts(sf: SourceFile): Map<string, number> {
  const counts = new Map<string, number>()
  for (const id of sf.getDescendantsOfKind(SyntaxKind.Identifier)) counts.set(id.getText(), (counts.get(id.getText()) ?? 0) + 1)
  return counts
}

/** Names of the file's top-level, non-exported functions and single-name variables that some code references. */
function usedTopLevelNames(sf: SourceFile): Set<string> {
  const counts = identifierCounts(sf)
  return new Set(topLevelDeclarations(sf).map(([name]) => name).filter((name) => (counts.get(name) ?? 0) > 1))
}

function topLevelDeclarations(sf: SourceFile): Array<[name: string, statement: Statement]> {
  const out: Array<[string, Statement]> = []
  for (const stmt of sf.getStatements()) {
    if (Node.isFunctionDeclaration(stmt) && !stmt.isExported() && stmt.getName() !== undefined) out.push([stmt.getName()!, stmt])
    if (Node.isVariableStatement(stmt) && !stmt.isExported() && stmt.getDeclarations().length === 1) {
      const name = stmt.getDeclarations()[0]!.getNameNode()
      if (Node.isIdentifier(name)) out.push([name.getText(), stmt])
    }
  }
  return out
}

/**
 * Removes top-level helpers that only removed test cases used: a non-exported function or single-name variable that was
 * referenced before the removal and no longer is, repeated until none is left, so `noUnusedLocals` still passes.
 */
function pruneOrphanedDeclarations(sf: SourceFile, usedBefore: Set<string>): void {
  for (;;) {
    const counts = identifierCounts(sf)
    const orphans = topLevelDeclarations(sf).filter(([name]) => usedBefore.has(name) && (counts.get(name) ?? 0) <= 1)
    if (orphans.length === 0) return
    for (const [, stmt] of orphans) stmt.remove()
  }
}

/** Removes import specifiers (and then empty declarations) whose binding is not referenced elsewhere in the file. */
function pruneUnusedImports(sf: SourceFile): void {
  const counts = new Map<string, number>()
  for (const id of sf.getDescendantsOfKind(SyntaxKind.Identifier)) counts.set(id.getText(), (counts.get(id.getText()) ?? 0) + 1)
  const unused = (name: string): boolean => (counts.get(name) ?? 0) <= 1
  for (const decl of sf.getImportDeclarations()) {
    const clause = decl.getImportClause()
    if (!clause) continue
    const named = decl.getNamedImports()
    const def = decl.getDefaultImport()
    const ns = decl.getNamespaceImport()
    const bindings = [...named.map((n) => (n.getAliasNode() ?? n.getNameNode()).getText()), ...(def ? [def.getText()] : []), ...(ns ? [ns.getText()] : [])]
    // `import type {} from` augmentation imports and side-effect imports bind nothing and are kept.
    if (bindings.length === 0) continue
    if (bindings.every(unused)) {
      decl.remove()
      continue
    }
    for (const n of named) if (unused((n.getAliasNode() ?? n.getNameNode()).getText())) n.remove()
    if (def && unused(def.getText())) decl.removeDefaultImport()
  }
}

/**
 * Removes test cases (`it(...)`/`test(...)` statements, including `.each`/`.skip` forms) whose source text matches any
 * of `patterns`, across files matching `globs`, then removes `describe` blocks left without a test case and imports the
 * file no longer references. A file left with no test case is deleted. `matched` is the number of removed test cases.
 */
export function removeTestCases(ctx: RepoContext, globs: string[], patterns: RegExp[], options: RemoveTestCasesOptions = {}): RuleResult {
  const files = ctx.glob(globs).filter((f) => /\.(?:ts|tsx|mts|cts)$/.test(f) && !ctx.isSymlink(f))
  const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true })
  const changed: string[] = []
  let matched = 0
  for (const file of files) {
    const text = ctx.read(file)
    if (!patterns.some((re) => test(re, text))) continue
    let next: string
    let count = 0
    let empty = false
    try {
      const sf = project.createSourceFile(`/${file}`, text, {
        overwrite: true,
        scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS,
      })
      const usedBefore = usedTopLevelNames(sf)
      const cases = sf.getDescendantsOfKind(SyntaxKind.ExpressionStatement).filter((s) => {
        const expr = s.getExpression()
        return Node.isCallExpression(expr) && TEST_CALL.test(expr.getExpression().getText()) && patterns.some((re) => test(re, s.getText()))
      })
      for (const stmt of cases.reverse()) {
        if (stmt.wasForgotten()) continue
        stmt.remove()
        count++
      }
      if (count > 0) {
        removeEmptySuites(sf)
        if (options.pruneOrphanedHelpers === true) pruneOrphanedDeclarations(sf, usedBefore)
        pruneUnusedImports(sf)
      }
      empty = count > 0 && !sf.getDescendantsOfKind(SyntaxKind.CallExpression).some((c) => TEST_CALL.test(c.getExpression().getText()))
      next = sf.getFullText()
      project.removeSourceFile(sf)
    } catch (error) {
      throw new SanitizeError('parse', `${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (count === 0) continue
    // A spec with no test cases left fails the test runner, so it is deleted.
    if (empty) ctx.delete(file)
    else ctx.write(file, next)
    changed.push(file)
    matched += count
  }
  return { changed, matched }
}

/** Statements in a test-case callback, nested callbacks included, that can read a value: expressions and declarations. */
function caseStatements(body: Node): Statement[] {
  return body.getDescendants().filter((n): n is Statement => Node.isExpressionStatement(n) || Node.isVariableStatement(n))
}

/** Whether `node` contains an identifier (a variable or a property name) whose text is in `names`. */
function readsAny(node: Node, names: Set<string>): boolean {
  return node.getDescendantsOfKind(SyntaxKind.Identifier).some((id) => names.has(id.getText()))
}

/** The function passed as the last argument of a test-case call, which holds its statements. */
function caseCallback(stmt: Statement): Node | undefined {
  const expr = Node.isExpressionStatement(stmt) ? stmt.getExpression() : undefined
  if (!expr || !Node.isCallExpression(expr)) return undefined
  const last = expr.getArguments().filter((a) => Node.isArrowFunction(a) || Node.isFunctionExpression(a)).at(-1)
  return last
}

/**
 * Inside the test cases of each listed file, removes the statements that read one of `names` (as a variable or as a
 * property name, such as `b.track`), then the statements that read a variable those removed declarations bound. A
 * destructured binding of a name left unread is dropped from its pattern; a case left without any `expect` is removed,
 * and so is a suite left without a case. Code outside test cases, such as the bench that creates the value, is kept.
 * Every listed file must exist and lose at least one statement, so upstream drift fails the run. `matched` is the
 * number of removed statements, not counting removed cases.
 */
export function removeStatementsUsing(ctx: RepoContext, files: string[], names: string[]): RuleResult {
  const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true })
  const changed: string[] = []
  let matched = 0
  for (const file of files) {
    if (!ctx.exists(file)) throw new SanitizeError('no-match', `${file}: missing; expected statements reading ${names.join(', ')}`)
    let count = 0
    let next: string
    try {
      const sf = project.createSourceFile(`/${file}`, ctx.read(file), { overwrite: true, scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS })
      const cases = sf.getDescendantsOfKind(SyntaxKind.ExpressionStatement).filter((s) => {
        const expr = s.getExpression()
        return Node.isCallExpression(expr) && TEST_CALL.test(expr.getExpression().getText())
      })
      for (const testCase of cases) {
        const body = caseCallback(testCase)
        if (!body) continue
        const tainted = new Set(names)
        let removed = 0
        for (const stmt of caseStatements(body)) {
          if (stmt.wasForgotten()) continue
          if (Node.isVariableStatement(stmt)) {
            const declarations = stmt.getDeclarations()
            if (!declarations.some((d) => { const init = d.getInitializer(); return init !== undefined && readsAny(init, tainted) })) continue
            for (const d of declarations) for (const n of declaratorNames(d)) tainted.add(n)
          } else if (!readsAny(stmt, tainted)) continue
          stmt.remove()
          removed++
        }
        if (removed === 0) continue
        count += removed
        for (const pattern of body.getDescendantsOfKind(SyntaxKind.ObjectBindingPattern)) {
          const elements = pattern.getElements()
          const unread = (name: string) =>
            names.includes(name) && body.getDescendantsOfKind(SyntaxKind.Identifier).filter((id) => id.getText() === name).length <= 1
          const kept = elements.filter((e) => e.getPropertyNameNode() !== undefined || !unread(e.getName()))
          if (kept.length !== elements.length) pattern.replaceWithText(`{ ${kept.map((e) => e.getText()).join(', ')} }`)
        }
        if (!body.getDescendantsOfKind(SyntaxKind.Identifier).some((id) => id.getText() === 'expect')) testCase.remove()
      }
      if (count > 0) {
        removeEmptySuites(sf)
        pruneUnusedImports(sf)
      }
      next = sf.getFullText()
      project.removeSourceFile(sf)
    } catch (error) {
      throw new SanitizeError('parse', `${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (count === 0) throw new SanitizeError('no-match', `${file}: no test-case statement reads ${names.join(', ')}`)
    ctx.write(file, next)
    changed.push(file)
    matched += count
  }
  return { changed, matched }
}

/** One argument to append: to calls or constructions of `callee` that pass exactly `arity` arguments. */
export interface AppendedArgument {
  callee: string
  arity: number
  /** Source text of the appended argument. */
  argument: string
}

/**
 * Appends arguments to calls (`callee(...)`) and constructions (`new callee(...)`) across the listed files, for each
 * entry whose callee and argument count match. Every listed file must exist and gain at least one argument, so upstream
 * drift fails the run. `matched` is the number of extended calls.
 */
export function appendCallArgument(ctx: RepoContext, files: string[], entries: AppendedArgument[]): RuleResult {
  const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true })
  const changed: string[] = []
  let matched = 0
  for (const file of files) {
    if (!ctx.exists(file)) throw new SanitizeError('no-match', `${file}: missing; expected calls to extend`)
    let count = 0
    let next: string
    try {
      const sf = project.createSourceFile(`/${file}`, ctx.read(file), { overwrite: true, scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS })
      const inserts: Array<[at: number, text: string]> = []
      for (const call of [...sf.getDescendantsOfKind(SyntaxKind.CallExpression), ...sf.getDescendantsOfKind(SyntaxKind.NewExpression)]) {
        const args = call.getArguments()
        const entry = entries.find((e) => e.callee === call.getExpression().getText() && e.arity === args.length)
        // A construction without parentheses has no argument list to extend.
        if (!entry || !call.getText().endsWith(')')) continue
        inserts.push(args.length === 0 ? [call.getEnd() - 1, entry.argument] : [args.at(-1)!.getEnd(), `, ${entry.argument}`])
      }
      next = sf.getFullText()
      project.removeSourceFile(sf)
      // Later positions first, so an insertion never shifts one still to be made.
      for (const [at, text] of inserts.sort((a, b) => b[0] - a[0])) next = next.slice(0, at) + text + next.slice(at)
      count = inserts.length
    } catch (error) {
      throw new SanitizeError('parse', `${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (count === 0) throw new SanitizeError('no-match', `${file}: no call to ${entries.map((e) => e.callee).join(', ')} to extend`)
    ctx.write(file, next)
    changed.push(file)
    matched += count
  }
  return { changed, matched }
}

/**
 * {@link removeTestCases} on one file that must lose exactly `count` cases, so a case upstream added, renamed or
 * removed fails the run instead of being kept or deleted unseen.
 */
export function removeCountedTestCases(
  ctx: RepoContext,
  file: string,
  patterns: RegExp[],
  count: number,
  options: RemoveTestCasesOptions = {},
): RuleResult {
  const result = removeTestCases(ctx, [file], patterns, options)
  if (result.matched !== count) {
    throw new SanitizeError('no-match', `${file}: expected ${count} test case(s) matching ${patterns.map(String).join(', ')}, found ${result.matched}`)
  }
  return result
}
