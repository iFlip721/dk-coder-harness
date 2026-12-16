import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext, SanitizeError } from '../src/context.ts'
import { moveToMoonshot, removeCotTranslationCopy } from '../rules/77-deepseek-routes.ts'
import { makeTree } from './helpers.ts'

const COT = 'packages/experimental/client-ui-cot-translation/src/client/locales.ts'
const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt']

describe('leftovers/pi-ai-tests', () => {
  it('moves the built-in DeepSeek route, models and key to moonshotai', () => {
    const input = [
      "getBuiltinModels('deepseek')",
      "const m = { provider: 'deepseek', model: 'deepseek-flash' }",
      "model: 'deepseek-v4-pro'",
      "compat: { thinkingFormat: 'deepseek' }",
      'process.env.DEEPSEEK_API_KEY',
      "'      deepseek:'",
      'catalog.deepseek!.models',
      "provider: 'deepseek-account'",
    ].join('\n')
    expect(moveToMoonshot(input).text).toBe([
      "getBuiltinModels('moonshotai')",
      "const m = { provider: 'moonshotai', model: 'kimi-k3' }",
      "model: 'kimi-k3.1-pro'",
      "compat: { thinkingFormat: 'zai' }",
      'process.env.MOONSHOT_API_KEY',
      "'      moonshotai:'",
      'catalog.moonshotai!.models',
      "provider: 'deepseek-account'",
    ].join('\n'))
  })
})

describe('leftovers/cot-translation-copy', () => {
  const block = (l: string) =>
    `export const ${l} = {\n  title: 'T',\n  deepseekAccount: 'A', deepseekOfficial: 'O',\n  paidNotice: 'Paid',\n  providerUnavailable: 'Sign in to DeepSeek',\n  other: 'x',\n}\n`

  it('removes paid labels and notices and neutralizes the unavailable hint in every locale', async () => {
    const root = makeTree({ [COT]: LOCALES.map(block).join('\n') })
    await removeCotTranslationCopy.apply(RepoContext.load(root))
    const text = readFileSync(join(root, COT), 'utf8')
    expect(text).not.toMatch(/deepseek|paidNotice|Sign in/)
    expect(text).toContain("export const en = {\n  title: 'T',\n  providerUnavailable: 'This provider is unavailable. Choose an available service.',\n  other: 'x',\n}\n")
    expect(text).toContain("  providerUnavailable: \"Ce fournisseur n'est pas disponible. Choisissez un service disponible.\",\n")
  })

  it('fails when a locale is missing', () => {
    const root = makeTree({ [COT]: LOCALES.slice(1).map(block).join('\n') })
    expect(() => removeCotTranslationCopy.apply(RepoContext.load(root))).toThrow(SanitizeError)
  })
})
