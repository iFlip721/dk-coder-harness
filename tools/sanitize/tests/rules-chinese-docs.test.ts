import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { deleteChineseDocs, detachTranslationGates, unlinkChineseDocs } from '../rules/08-remove-chinese-docs.ts'
import { makeTree } from './helpers.ts'

const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8')

function tree(): Record<string, string> {
  return {
    'docs/guide.md': [
      '# Guide',
      '',
      'English | [中文](guide.zh.md)',
      '',
      'See [setup](setup.md), [setup in Chinese](setup.zh.md#安装) and [the note](<notes/a b.zh.md>).',
      'An absolute link stays: [tag](https://github.com/x/y/blob/v1/README.zh.md).',
      'A pair is `foo.md` and `English | [中文](foo.zh.md)`.',
      '',
      '```md',
      '# Template',
      '',
      'English | [中文](README.zh.md)',
      '',
      '[setup](setup.zh.md)',
      '```',
      '',
    ].join('\n'),
    'docs/guide.zh.md': '# 指南\n',
    'docs/guide.i18n.yaml': '/guide:\n  en: a\n  zh: b\n',
    'docs/setup.md': '# Setup\n',
    'docs/setup.zh.md': '# 安装\n',
    'docs/notes/a b.md': '# Note\n',
    'docs/notes/a b.zh.md': '# 笔记\n',
    'README.zh.md': '# 根\n',
    'scripts/fixtures/translation-prompt/examples/rules.zh.md': '# 示例\n',
    'scripts/translation-prompt.ts': 'export {}\n',
    'scripts/verify-translation-prompt.ts': 'export {}\n',
    'scripts/translation-prompt.spec.ts': 'export {}\n',
    'scripts/translation-prompt.expected.spec.ts': 'export {}\n',
    'scripts/snapshots/translation-prompt-v4/request-response.expected.json': '{}\n',
    'scripts/translation-pairing.ts': 'export {}\n',
    'packages/connector/notion/locale/zh.json': '{\n  "meta": {\n    "detail": "docs/DETAIL.zh.md"\n  }\n}\n',
    'packages/connector/notion/locale/en.json': '{\n  "meta": {\n    "detail": "docs/DETAIL.md"\n  }\n}\n',
    'packages/connector/notion/docs/DETAIL.md': '# Notion\n',
    'packages/connector/notion/docs/DETAIL.zh.md': '# Notion 中文\n',
    'packages/computer-use/cua-macos/package.json': '{\n  "files": [\n    "native/README.md",\n    "native/README.zh.md",\n    "src"\n  ]\n}\n',
    'packages/computer-use/cua-macos/native/README.md': '# Native\n',
    'packages/computer-use/cua-macos/native/README.zh.md': '# 原生\n',
  }
}

async function sanitize(spec: Record<string, string>): Promise<{ root: string, ctx: RepoContext }> {
  const root = makeTree(spec)
  const ctx = RepoContext.load(root)
  await deleteChineseDocs.apply(ctx)
  await unlinkChineseDocs.apply(ctx)
  return { root, ctx }
}

describe('i18n/delete-chinese-docs', () => {
  it('deletes every translation, pair record and the translation-prompt tool, keeping the pairing library', async () => {
    const { ctx } = await sanitize(tree())
    expect(ctx.files().filter((f) => f.includes('.zh.md') || f.includes('translation-prompt') || f.endsWith('.i18n.yaml'))).toEqual([])
    expect(ctx.exists('scripts/translation-pairing.ts')).toBe(true)
    expect(ctx.exists('docs/guide.md')).toBe(true)
  })

  it('fails when the translation-prompt tool is missing', () => {
    const spec = tree()
    delete spec['scripts/verify-translation-prompt.ts']
    expect(() => deleteChineseDocs.apply(RepoContext.load(makeTree(spec)))).toThrow(/not found: scripts\/verify-translation-prompt\.ts/)
  })

  it('fails when the tree has no translations', () => {
    const spec = Object.fromEntries(Object.entries(tree()).filter(([p]) => !p.endsWith('.zh.md') || p.startsWith('scripts/fixtures/')))
    expect(() => deleteChineseDocs.apply(RepoContext.load(makeTree(spec)))).toThrow(/no \*\*\/\*\.zh\.md files/)
  })
})

describe('i18n/unlink-chinese-docs', () => {
  it('drops switchers, also in templates, and points relative links outside code at English pages', async () => {
    const { root } = await sanitize(tree())
    expect(read(root, 'docs/guide.md')).toBe([
      '# Guide',
      '',
      'See [setup](setup.md), [setup in Chinese](setup.md) and [the note](<notes/a b.md>).',
      'An absolute link stays: [tag](https://github.com/x/y/blob/v1/README.zh.md).',
      'A pair is `foo.md` and `English | [中文](foo.zh.md)`.',
      '',
      '```md',
      '# Template',
      '',
      '[setup](setup.zh.md)',
      '```',
      '',
    ].join('\n'))
  })

  it("points a plugin's Chinese detail page and package file list at the English docs", async () => {
    const { root } = await sanitize(tree())
    expect(read(root, 'packages/connector/notion/locale/zh.json')).toContain('"detail": "docs/DETAIL.md"')
    expect(read(root, 'packages/computer-use/cua-macos/package.json')).toBe('{\n  "files": [\n    "native/README.md",\n    "src"\n  ]\n}\n')
  })

  it('fails when a Chinese detail page has no English page', async () => {
    const spec = tree()
    delete spec['packages/connector/notion/docs/DETAIL.md']
    await expect(sanitize(spec)).rejects.toThrow(/no English detail page for docs\/DETAIL\.zh\.md/)
  })

  it('fails when a deleted translation is the last entry of a package file list', async () => {
    const spec = tree()
    spec['packages/computer-use/cua-macos/package.json'] = '{\n  "files": [\n    "src",\n    "native/README.zh.md"\n  ]\n}\n'
    await expect(sanitize(spec)).rejects.toThrow(/native\/README\.zh\.md is the last entry/)
  })
})

const DOC_SPEC = [
  "  it('keeps the reference example linked from the skill', () => {",
  "    expect(skill).toContain('session-persistence-jsonl/README.md')",
  "    expect(skill).toContain('session-persistence-jsonl/README.zh.md')",
  '  })',
  '',
  "describe('Session format release authority', () => {",
  "  it('keeps bilingual release metadata consistent with the writer and tagged evidence', () => {",
  "    const records = ['docs/session-format-status.md', 'docs/session-format-status.zh.md'].map(file =>",
  '      validate(file),',
  '    )',
  '    expect(records[0]).toEqual(records[1])',
  '  })',
  '',
  "  it('maps historical Session format references', () => {",
  '    expect(files.length).toBe(readCurrentSessionFormatVersion(root) * 2)',
  '  })',
  '})',
  '',
  "describe('reference-example README pair', () => {",
  "  it('keeps exact English/Chinese physical line alignment', () => {})",
  '})',
  '',
].join('\n')

describe('i18n/detach-translation-gates', () => {
  const gateTree = (): Record<string, string> => ({
    'package.json': '{\n  "scripts": {\n    "verify-translation-prompt": "tsx scripts/verify-translation-prompt.ts",\n    "test": "vitest run"\n  }\n}\n',
    'scripts/run-gates.ts': [
      "    pnpmScript('mermaid', 'verify-mermaid'),",
      "    pnpmScript('translation-pairing', 'verify-translation-pairing', { label: 'translation pairing', quick: true }),",
      "    pnpmScript('markdown-wrap', 'verify-md-wrap', { label: 'markdown wrap', quick: true }),",
      "    pnpmScript('translation-prompt', 'verify-translation-prompt', { label: 'translation prompt', quick: true }),",
      '',
    ].join('\n'),
    'scripts/run-gates.spec.ts': [
      '    expect(ids.slice(0, 11)).toEqual([',
      "      'doc-typecheck', 'doc-graphs', 'cli-help', 'markdown-links', 'type-equivalence',",
      "      'cordis-catalog', 'cordis-inspect-catalog', 'workflow-guest', 'mermaid', 'translation-pairing', 'markdown-wrap',",
      '    ])',
      '',
    ].join('\n'),
    'scripts/doc-standard.spec.ts': DOC_SPEC,
    'scripts/rescope-vendor.spec.ts': [
      '  it.each([',
      "    'docs/tool-catalog.md',",
      ...Array.from({ length: 9 }, (_, i) => `    'docs/page-${i}.zh.md',`),
      '  ])',
      '',
    ].join('\n'),
  })

  it('unhooks the translation gates and updates the specs that read translations', async () => {
    const root = makeTree(gateTree())
    await detachTranslationGates.apply(RepoContext.load(root))
    expect(read(root, 'package.json')).toBe('{\n  "scripts": {\n    "test": "vitest run"\n  }\n}\n')
    expect(read(root, 'scripts/run-gates.ts')).not.toContain('translation')
    expect(read(root, 'scripts/run-gates.spec.ts')).toContain("expect(ids.slice(0, 10)).toEqual([")
    expect(read(root, 'scripts/run-gates.spec.ts')).not.toContain('translation-pairing')
    expect(read(root, 'scripts/doc-standard.spec.ts')).toBe([
      "  it('keeps the reference example linked from the skill', () => {",
      "    expect(skill).toContain('session-persistence-jsonl/README.md')",
      '  })',
      '',
      "describe('Session format release authority', () => {",
      "  it('keeps release metadata consistent with the writer and tagged evidence', () => {",
      "    validateSessionFormatRelease(readFileSync(resolve(root, 'docs/session-format-status.md'), 'utf8'), readCurrentSessionFormatVersion(root))",
      '  })',
      '',
      "  it('maps historical Session format references', () => {",
      '    expect(files.length).toBe(readCurrentSessionFormatVersion(root))',
      '  })',
      '})',
      '',
    ].join('\n'))
    expect(read(root, 'scripts/rescope-vendor.spec.ts')).toBe("  it.each([\n    'docs/tool-catalog.md',\n  ])\n")
  })

  it('fails when a translation case of the rescope spec has changed', () => {
    const spec = gateTree()
    spec['scripts/rescope-vendor.spec.ts'] = spec['scripts/rescope-vendor.spec.ts']!.replace("    'docs/page-0.zh.md',\n", '')
    expect(() => detachTranslationGates.apply(RepoContext.load(makeTree(spec)))).toThrow(/expected 9 match\(es\)/)
  })
})
