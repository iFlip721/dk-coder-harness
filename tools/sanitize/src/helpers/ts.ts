import { Node, Project, ScriptKind, SyntaxKind } from 'ts-morph'
import type { SourceFile } from 'ts-morph'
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

/** Identifier names declared by a variable statement, including destructured bindings. */
function declaredNames(stmt: Node): string[] {
  if (!Node.isVariableStatement(stmt)) return []
  return stmt.getDeclarations().flatMap((d) => {
    const name = d.getNameNode()
    return Node.isIdentifier(name) ? [name.getText()] : name.getDescendantsOfKind(SyntaxKind.Identifier).map((i) => i.getText())
  })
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
    if (Node.isExpressionStatement(node)) return { node, remove: () => node.remove(), names: [] }
    if (Node.isVariableStatement(node)) return { node, remove: () => node.remove(), names: declaredNames(node) }
    if (Node.isTypeAliasDeclaration(node) || Node.isInterfaceDeclaration(node))
      return { node, remove: () => node.remove(), names: [node.getName()] }
    if (Node.isPropertySignature(node) || Node.isMethodSignature(node)) {
      const owner = node.getParent()
      if (Node.isInterfaceDeclaration(owner) && owner.getMembers().length === 1)
        return { node: owner, remove: () => owner.remove(), names: [owner.getName()] }
      return { node, remove: () => node.remove(), names: [] }
    }
    if (Node.isIfStatement(node) && node.getExpression() === prev) return { node, remove: () => node.remove(), names: [] }
  }
  return undefined
}

/** Removes top-level statements whose text matches one of `patterns`; returns how many were removed. */
function removeMatchingCalls(sf: SourceFile, patterns: RegExp[]): number {
  const hits = sf
    .getDescendantsOfKind(SyntaxKind.ExpressionStatement)
    .filter((s) => patterns.some((re) => test(re, s.getText())))
  let removed = 0
  for (const stmt of hits) {
    if (stmt.wasForgotten()) continue
    stmt.remove()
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
    const sf = project.createSourceFile(`/${file}`, text, {
      overwrite: true,
      scriptKind: file.endsWith('x') ? ScriptKind.TSX : ScriptKind.TS,
    })
    const bindings = new Set<string>()
    let removedDecls = 0
    for (const decl of [...sf.getImportDeclarations(), ...sf.getExportDeclarations()]) {
      const spec = decl.getModuleSpecifierValue()
      if (spec === undefined || !specifierMatches(spec, modules)) continue
      for (const n of importBindings(decl)) bindings.add(n)
      decl.remove()
      removedDecls++
    }
    const removedCalls = calls.length > 0 ? removeMatchingCalls(sf, calls) : 0
    removeReferences(sf, bindings)
    const next = sf.getFullText()
    project.removeSourceFile(sf)
    if (next === text) continue
    ctx.write(file, next)
    changed.push(file)
    matched += removedDecls
    if (removedCalls > 0) notes.push(`${file}: removed ${removedCalls} matching call statement(s)`)
  }
  return { changed, matched, ...(notes.length > 0 ? { notes } : {}) }
}
