import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { dropOrderedGate } from '../src/helpers/gates.ts'
import { makeTree } from './helpers.ts'

const SPEC = 'scripts/run-gates.spec.ts'

const ordering = (size: number, ...lines: string[]): string =>
  [`    expect(ids.slice(0, ${size})).toEqual([`, ...lines.map((line) => `      ${line}`), '    ])', ''].join('\n')

const apply = (text: string, ...ids: string[]): string => {
  const root = makeTree({ [SPEC]: text })
  const ctx = RepoContext.load(root)
  for (const id of ids) dropOrderedGate(ctx, SPEC, id)
  return readFileSync(join(root, SPEC), 'utf8')
}

describe('dropOrderedGate', () => {
  const upstream = ordering(
    10,
    "'doc-typecheck', 'docs-site-build', 'doc-graphs', 'cli-help', 'markdown-links', 'type-equivalence',",
    "'cordis-catalog', 'cordis-inspect-catalog', 'mermaid', 'translation-pairing',",
  )

  it('removes each gate and shrinks the slice by one per removal', () => {
    expect(apply(upstream, 'docs-site-build', 'translation-pairing')).toBe(ordering(
      8,
      "'doc-typecheck', 'doc-graphs', 'cli-help', 'markdown-links', 'type-equivalence',",
      "'cordis-catalog', 'cordis-inspect-catalog', 'mermaid',",
    ))
  })

  it('drops a line that held only the removed gate', () => {
    expect(apply(ordering(3, "'a', 'b',", "'gone',"), 'gone')).toBe(ordering(2, "'a', 'b',"))
  })

  it('fails when no ordering names the gate', () => {
    expect(() => apply(upstream, 'workflow-guest')).toThrow(/expected 1 gate ordering naming 'workflow-guest', found 0/)
  })

  it('fails when two orderings name the gate', () => {
    expect(() => apply(`${upstream}${upstream}`, 'mermaid')).toThrow(/found 2/)
  })
})
