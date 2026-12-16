import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { appendCallArgument, removeCountedTestCases, removeStatementsUsing, removeTestCases } from '../src/helpers/ts.ts'
import { makeTree } from './helpers.ts'

const read = (ctx: RepoContext, file: string) => readFileSync(join(ctx.root, file), 'utf8')

describe('removeStatementsUsing', () => {
  it('removes statements reading the name, statements reading values derived from it, and the unused binding', () => {
    const src = [
      "import { expect, it, vi } from 'vitest'",
      '',
      "it('installs and reports', async () => {",
      '  const { face, state, track } = bench()',
      '  face.install()',
      "  expect(state().phase).toBe('done')",
      "  await vi.waitFor(() => { expect(track).toHaveBeenCalledWith('install') })",
      "  const results = track.mock.calls.filter(([name]) => name === 'install')",
      '  expect(results).toHaveLength(1)',
      "  expect(state().notice).toBe('ok')",
      '})',
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    expect(removeStatementsUsing(ctx, ['a.spec.ts'], ['track'])).toEqual({ changed: ['a.spec.ts'], matched: 3 })
    expect(read(ctx, 'a.spec.ts')).toBe([
      "import { expect, it } from 'vitest'",
      '',
      "it('installs and reports', async () => {",
      '  const { face, state } = bench()',
      '  face.install()',
      "  expect(state().phase).toBe('done')",
      "  expect(state().notice).toBe('ok')",
      '})',
      '',
    ].join('\n'))
  })

  it('matches a property access, inside try blocks, and keeps the try', () => {
    const src = [
      "it('picks', async () => {",
      '  const b = await bench()',
      '  try {',
      "    await expect(b.seat.select('x')).resolves.toBeUndefined()",
      "    expect(b.track).toHaveBeenCalledOnce()",
      '  } finally { await b.dispose() }',
      '})',
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    expect(removeStatementsUsing(ctx, ['a.spec.ts'], ['track']).matched).toBe(1)
    expect(read(ctx, 'a.spec.ts')).toBe([
      "it('picks', async () => {",
      '  const b = await bench()',
      '  try {',
      "    await expect(b.seat.select('x')).resolves.toBeUndefined()",
      '  } finally { await b.dispose() }',
      '})',
      '',
    ].join('\n'))
  })

  it('removes a case left without an assertion, and its emptied suite', () => {
    const src = [
      "describe('analytics', () => {",
      "  it('reports only', () => {",
      '    const b = bench()',
      '    b.face.toggle()',
      "    expect(b.track).toHaveBeenCalledWith('toggle')",
      '  })',
      '})',
      '',
      "it('keeps', () => { expect(1).toBe(1) })",
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    expect(removeStatementsUsing(ctx, ['a.spec.ts'], ['track']).matched).toBe(1)
    expect(read(ctx, 'a.spec.ts')).toBe("it('keeps', () => { expect(1).toBe(1) })\n")
  })

  it('leaves helpers outside test cases alone', () => {
    const src = [
      'function bench() {',
      '  const track = vi.fn()',
      '  return { track }',
      '}',
      "it('reports', () => { const b = bench(); b.run(); expect(b.done).toBe(true); expect(b.track).toHaveBeenCalled() })",
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    removeStatementsUsing(ctx, ['a.spec.ts'], ['track'])
    expect(read(ctx, 'a.spec.ts')).toContain('  const track = vi.fn()\n  return { track }\n')
    expect(read(ctx, 'a.spec.ts')).not.toContain('b.track')
  })

  it('fails loud for a listed file without a matching statement', () => {
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': "it('x', () => { expect(1).toBe(1) })\n" }))
    expect(() => removeStatementsUsing(ctx, ['a.spec.ts'], ['track'])).toThrow(/a\.spec\.ts.*track/)
    expect(() => removeStatementsUsing(ctx, ['missing.spec.ts'], ['track'])).toThrow(/missing\.spec\.ts/)
  })
})

describe('appendCallArgument', () => {
  it('appends the argument to calls and constructions with the given arity only', () => {
    const src = [
      'const a = create(launch())',
      'const b = create(launch(), { cwd })',
      'const c = create({',
      '  command,',
      '})',
      'const d = new Harness()',
      'const e = new Harness({ provider })',
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    const route = "{ provider: 'p', model: 'm' }"
    const result = appendCallArgument(ctx, ['a.spec.ts'], [
      { callee: 'create', arity: 1, argument: route },
      { callee: 'Harness', arity: 0, argument: route },
    ])
    expect(result).toEqual({ changed: ['a.spec.ts'], matched: 3 })
    expect(read(ctx, 'a.spec.ts')).toBe([
      `const a = create(launch(), ${route})`,
      'const b = create(launch(), { cwd })',
      'const c = create({',
      '  command,',
      `}, ${route})`,
      `const d = new Harness(${route})`,
      'const e = new Harness({ provider })',
      '',
    ].join('\n'))
  })

  it('fails loud when a listed file has no call to extend', () => {
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': 'create(a, b)\n' }))
    expect(() => appendCallArgument(ctx, ['a.spec.ts'], [{ callee: 'create', arity: 1, argument: 'x' }])).toThrow(/a\.spec\.ts/)
  })
})

describe('removeCountedTestCases', () => {
  const src = "it('a', () => { x('drop') })\nit('b', () => { x('drop') })\nit('c', () => { x('keep') })\n"

  it('removes the expected number of cases', () => {
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    expect(removeCountedTestCases(ctx, 'a.spec.ts', [/'drop'/], 2).matched).toBe(2)
    expect(read(ctx, 'a.spec.ts')).toBe("it('c', () => { x('keep') })\n")
  })

  it('fails loud on another count or a missing file', () => {
    expect(() => removeCountedTestCases(RepoContext.load(makeTree({ 'a.spec.ts': src })), 'a.spec.ts', [/'drop'/], 1)).toThrow(/expected 1 .* found 2/)
    expect(() => removeCountedTestCases(RepoContext.load(makeTree({ 'a.spec.ts': src })), 'b.spec.ts', [/'drop'/], 1)).toThrow(/found 0/)
  })
})

describe('suite pruning', () => {
  it('keeps a call on a spy named describe, which is not a suite', () => {
    const src = [
      "it('restores', () => {",
      "  const describe = vi.spyOn(remote, 'describe')",
      '  try { expect(run()).toBe(1); expect(b.track).toHaveBeenCalled() } finally { describe.mockRestore() }',
      '})',
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    removeStatementsUsing(ctx, ['a.spec.ts'], ['track'])
    expect(read(ctx, 'a.spec.ts')).toContain('describe.mockRestore()')
  })
})

describe('removeTestCases helper pruning', () => {
  it('keeps helpers by default', () => {
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': "function server() { return 1 }\nit('drops', () => { server() /* DEEPSEEK */ })\nit('keeps', () => {})\n" }))
    removeTestCases(ctx, ['a.spec.ts'], [/DEEPSEEK/])
    expect(read(ctx, 'a.spec.ts')).toBe("function server() { return 1 }\n\nit('keeps', () => {})\n")
  })

  it('removes top-level helpers only the removed cases used, transitively, and keeps never-used ones', () => {
    const src = [
      "const RESPONSE = 'x'",
      'const unused = 1',
      'function server() { return RESPONSE }',
      'function kept() { return 2 }',
      "it('drops', () => { server() /* DEEPSEEK */ })",
      "it('keeps', () => { kept() })",
      '',
    ].join('\n')
    const ctx = RepoContext.load(makeTree({ 'a.spec.ts': src }))
    removeTestCases(ctx, ['a.spec.ts'], [/DEEPSEEK/], { pruneOrphanedHelpers: true })
    expect(read(ctx, 'a.spec.ts')).toBe("const unused = 1\n\nfunction kept() { return 2 }\n\nit('keeps', () => { kept() })\n")
  })
})
