import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext, SanitizeError } from '../src/context.ts'
import { removeObsoleteRouteTests, removeWebSearchAccountSettings, replaceLocaleValue, rewordAccountFeatureCopy } from '../rules/77-feature-copy.ts'
import { makeTree } from './helpers.ts'

const FILE = 'pkg/src/locales.ts'
const dictionary = (locales: string[]) =>
  locales.map((l) => `export const ${l} = {\n  'a.b-c': 'old ${l}',\n  plain: 'keep',\n}\n`).join('\n')

describe('replaceLocaleValue', () => {
  it('replaces one dotted key per locale block and leaves other keys', () => {
    const root = makeTree({ [FILE]: dictionary(['en', 'zh']) })
    const result = replaceLocaleValue(RepoContext.load(root), FILE, 'a.b-c', { en: "'new en'", zh: "'new zh'" })
    expect(result.matched).toBe(2)
    expect(readFileSync(join(root, FILE), 'utf8')).toBe(
      "export const en = {\n  'a.b-c': 'new en',\n  plain: 'keep',\n}\n\nexport const zh = {\n  'a.b-c': 'new zh',\n  plain: 'keep',\n}\n",
    )
  })

  it('treats the key literally, not as a pattern', () => {
    const root = makeTree({ [FILE]: "export const en = {\n  'aXb-c': 'x',\n}\n" })
    expect(() => replaceLocaleValue(RepoContext.load(root), FILE, 'a.b-c', { en: "'y'" })).toThrow(SanitizeError)
  })

  it('fails when a locale lacks the key', () => {
    const root = makeTree({ [FILE]: dictionary(['en']) })
    expect(() => replaceLocaleValue(RepoContext.load(root), FILE, 'a.b-c', { en: "'x'", zh: "'y'" })).toThrow(/zh/)
  })
})

describe('feature copy rules', () => {
  it.each([removeWebSearchAccountSettings, rewordAccountFeatureCopy, removeObsoleteRouteTests])('$id fails when its upstream files are absent', (rule) => {
    const root = makeTree({ 'README.md': 'x\n' })
    expect(() => rule.apply(RepoContext.load(root))).toThrow(SanitizeError)
  })
})
