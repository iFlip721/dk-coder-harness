import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext, SanitizeError } from '../src/context.ts'
import { vendorUrlRule } from '../rules/78-vendor-urls.ts'
import { renameCommandRule } from '../rules/82-rename-command.ts'
import { renameContentsRule } from '../rules/85-rename-contents.ts'
import { makeTree, type TreeSpec } from './helpers.ts'

/** One file per vendor-URL table entry, so every entry matches. */
const VENDOR_TREE: TreeSpec = {
  'README.md':
    'X is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).\n'
    + 'Docs: https://deepseek-harness.github.io/deepseek-harness/guide/x\n'
    + 'Join <a href="https://discord.gg/4MrtZUhpxg">us</a>.\n',
  'README.zh.md': 'X 是由 [DeepSeek AI](https://deepseek.com) 开发的开源框架\n\n<table>\n<img src="https://cdn.deepseek.com/a.png">\n</table>\n\n## 参与\n',
  'docs/a.md': 'See https://github.com/deepseek-harness/deepseek-harness/issues/1 now\n',
  'docs/b.md': 'keep\nhttps://github.com/deepseek-harness/turtle-ui\n',
  'docs/c.md': 'Get keys at https://platform.deepseek.com/ today.\nkeep\n',
  'apps/cli/reference/README.md': 'dsh plugin remove turtle-ui\nkeep\n',
  'pkg/tests/a.spec.ts': "fetch('https://api.deepseek.com/models')\n",
  'pkg/src/ua.ts': "const UA = 'x/0.0.1 (+https://github.com/deepseek-ai)'\nconst KIT = 'https://github.com/deepseek-ai/dsh-libreoffice-kit'\n",
  'tools/sanitize/x.md': 'https://api.deepseek.com\n',
}

const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8')

describe('vendor-urls', () => {
  it('forks upstream links, deletes service links, moves test URLs to example.com', async () => {
    const root = makeTree(VENDOR_TREE)
    await vendorUrlRule.apply(RepoContext.load(root))
    expect(read(root, 'README.md')).toBe('X is an open-source agent harness.\nDocs: https://github.com/iFlip721/dk-coder-harness\n')
    expect(read(root, 'README.zh.md')).toBe('X 是开源框架\n\n## 参与\n')
    expect(read(root, 'docs/a.md')).toBe('See https://github.com/iFlip721/dk-coder-harness/issues/1 now\n')
    expect(read(root, 'docs/b.md')).toBe('keep\n')
    expect(read(root, 'docs/c.md')).toBe('keep\n')
    expect(read(root, 'apps/cli/reference/README.md')).toBe('keep\n')
    expect(read(root, 'pkg/tests/a.spec.ts')).toBe("fetch('https://api.example.com/models')\n")
    expect(read(root, 'pkg/src/ua.ts')).toBe(
      "const UA = 'x/0.0.1 (+https://github.com/iFlip721/dk-coder-harness)'\nconst KIT = 'https://github.com/deepseek-ai/dsh-libreoffice-kit'\n",
    )
    expect(read(root, 'tools/sanitize/x.md')).toBe('https://api.deepseek.com\n')
  })

  it('fails on a vendor URL no entry handles', async () => {
    const ctx = RepoContext.load(makeTree({ ...VENDOR_TREE, 'src/a.ts': "const base = 'https://api.deepseek.com'\n" }))
    let error: unknown
    try {
      await vendorUrlRule.apply(ctx)
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(SanitizeError)
    expect(error).toMatchObject({ code: 'audit' })
    expect((error as Error).message).toContain('src/a.ts:1')
  })

  it('fails when an entry matches nothing', async () => {
    const rest = Object.fromEntries(Object.entries(VENDOR_TREE).filter(([path]) => path !== 'docs/b.md'))
    expect(() => vendorUrlRule.apply(RepoContext.load(makeTree(rest)))).toThrow(/entry matched nothing/)
  })
})

const SDK_LAUNCH = {
  'packages/sdk/client/src/launch.ts': "    ? (dshManifest.bin as Record<string, unknown>).dsh\n  if (bad) throw new Error('@deepseek-ai/dsh declares no dsh executable')\n",
  'packages/sdk/client/tests/launch.spec.ts': "        .toThrow('declares no dsh executable')\n",
  'packages/bundle/headless/tests/headless.spec.ts': "err: 'dsh: reasoning:\\nx\\ndsh: SERVER: y\\n'\nexpect(err).toMatch(/^dsh: Cannot read properties of null/)\n",
  'apps/cli/tests/web-agent-shutdown.e2e.ts': 'expect(stderr).not.toMatch(/dsh: fatal|other/u)\n',
  'packages/experimental/inspector/tests/plugin.host.spec.ts': 'expect(log).toHaveBeenCalledWith(expect.stringMatching(/^dsh inspector: devtools:\\/\\//u))\n',
  'packages/experimental/inspector/tests/bootstrap-route.host.spec.ts': 'expect(log).not.toHaveBeenCalledWith(expect.stringMatching(/^dsh inspector:/u))\n',
  'packages/sdk/client/tests/sdk-client.spec.ts': '.rejects.toThrow(/initialize timed out after 50ms waiting for dsh profile "p"/)\n',
  'apps/cli/tests/source-launch.compat.spec.ts': "expect(rootPackage.scripts?.dsh).toBe('x')\n",
  'apps/cli/src/args.ts': "    .name('dsh')\n",
  'scripts/gen-cli-help.ts': "const invocation = ['dsh', ...args].join(' ')\nthrow new Error(`${['dsh', ...args].join(' ')} --help`)\n",
  'scripts/gen-cli-help.spec.ts': "      ['dsh'], ['dsh plugin'], ['dsh web'],\n      ['dsh'], ['dsh plugin'],\n",
  'scripts/verify-application-entrypoints.ts': "  ['apps/cli/package.json', { dsh: 'lib/bin.js' }],\n",
  'packages/mcp/mcp-manager/tests/composition.spec.ts': "expect(warning).toContain('dsh: warning: 1 entry did not activate')\n".repeat(5),
}

describe('rename/command', () => {
  it('renames bin keys, the root script and command tokens, keeping the manifest field', async () => {
    const root = makeTree({
      'package.json': '{\n  "scripts": {\n    "dsh": "node bin.ts",\n    "dev": "pnpm dsh web"\n  }\n}\n',
      'apps/cli/package.json': '{\n  "bin": {\n    "dsh": "lib/bin.js"\n  },\n  "dsh": {\n    "profile": {}\n  }\n}\n',
      'packages/p/package.json': '{\n  "bin": {\n    "dsh-pack-vfs-image": "./bin.js"\n  }\n}\n',
      'tools/sanitize/README.md': 'pnpm dsh web\n',
      ...SDK_LAUNCH,
    })
    await renameCommandRule.apply(RepoContext.load(root))
    expect(read(root, 'package.json')).toBe('{\n  "scripts": {\n    "cdh": "node bin.ts",\n    "dev": "pnpm cdh web"\n  }\n}\n')
    expect(read(root, 'apps/cli/package.json')).toBe('{\n  "bin": {\n    "cdh": "lib/bin.js"\n  },\n  "dsh": {\n    "profile": {}\n  }\n}\n')
    expect(read(root, 'packages/p/package.json')).toContain('"cdh-pack-vfs-image": "./bin.js"')
    expect(read(root, 'tools/sanitize/README.md')).toBe('pnpm dsh web\n')
    // The SDK reads the renamed bin key of the CLI manifest.
    expect(read(root, 'packages/sdk/client/src/launch.ts')).toBe(
      "    ? (dshManifest.bin as Record<string, unknown>).cdh\n  if (bad) throw new Error('@deepseek-ai/dsh declares no cdh executable')\n",
    )
    expect(read(root, 'packages/sdk/client/tests/launch.spec.ts')).toBe("        .toThrow('declares no cdh executable')\n")
    // Every diagnostic prefix the headless spec reads, in a string after a newline escape or in a regular expression.
    expect(read(root, 'packages/bundle/headless/tests/headless.spec.ts')).toBe(
      "err: 'cdh: reasoning:\\nx\\ncdh: SERVER: y\\n'\nexpect(err).toMatch(/^cdh: Cannot read properties of null/)\n",
    )
    expect(read(root, 'apps/cli/tests/web-agent-shutdown.e2e.ts')).toBe('expect(stderr).not.toMatch(/cdh: fatal|other/u)\n')
    expect(read(root, 'packages/experimental/inspector/tests/plugin.host.spec.ts')).toContain('/^cdh inspector: devtools:')
    expect(read(root, 'packages/experimental/inspector/tests/bootstrap-route.host.spec.ts')).toContain('/^cdh inspector:/u')
    expect(read(root, 'packages/sdk/client/tests/sdk-client.spec.ts')).toContain('waiting for cdh profile')
    expect(read(root, 'apps/cli/tests/source-launch.compat.spec.ts')).toBe("expect(rootPackage.scripts?.cdh).toBe('x')\n")
    // The launcher's program name and the generated help pages follow the command; the bin inventory follows the bin key.
    expect(read(root, 'apps/cli/src/args.ts')).toBe("    .name('cdh')\n")
    expect(read(root, 'scripts/gen-cli-help.ts')).toBe("const invocation = ['cdh', ...args].join(' ')\nthrow new Error(`${['cdh', ...args].join(' ')} --help`)\n")
    expect(read(root, 'scripts/gen-cli-help.spec.ts')).toBe("      ['cdh'], ['cdh plugin'], ['cdh web'],\n      ['cdh'], ['cdh plugin'],\n")
    expect(read(root, 'scripts/verify-application-entrypoints.ts')).toBe("  ['apps/cli/package.json', { cdh: 'lib/bin.js' }],\n")
    // App-boot's binName diagnostics keep the `dsh` identifier, so their expectations are restored after the token rename.
    expect(read(root, 'packages/mcp/mcp-manager/tests/composition.spec.ts')).toBe("expect(warning).toContain('dsh: warning: 1 entry did not activate')\n".repeat(5))
  })

  it('renames every caller of a renamed dsh-<name> bin, leaving package names alone', async () => {
    const root = makeTree({
      'package.json': '{\n  "scripts": {\n    "dsh": "node bin.ts"\n  }\n}\n',
      'packages/p/package.json': '{\n  "name": "@deepseek-ai/dsh-pack-vfs-image-lib",\n  "bin": {\n    "dsh-pack-vfs-image": "./bin.js"\n  }\n}\n',
      'apps/web/package.json': '{\n  "scripts": {\n    "build:preview": "vite build && dsh-pack-vfs-image --out x"\n  }\n}\n',
      'packages/p/src/bin.ts': "const BIN_NAME = 'dsh-pack-vfs-image'\n// Usage: dsh-pack-vfs-image --out <file>\n",
      'scripts/verify.ts': "['packages/p/package.json', { 'dsh-pack-vfs-image': './bin.js' }],\n",
      ...SDK_LAUNCH,
    })
    await renameCommandRule.apply(RepoContext.load(root))
    expect(read(root, 'apps/web/package.json')).toContain('vite build && cdh-pack-vfs-image --out x')
    expect(read(root, 'packages/p/src/bin.ts')).toBe("const BIN_NAME = 'cdh-pack-vfs-image'\n// Usage: cdh-pack-vfs-image --out <file>\n")
    expect(read(root, 'scripts/verify.ts')).toBe("['packages/p/package.json', { 'cdh-pack-vfs-image': './bin.js' }],\n")
    expect(read(root, 'packages/p/package.json')).toContain('"name": "@deepseek-ai/dsh-pack-vfs-image-lib"')
  })
})

describe('rename/contents', () => {
  it('protects pi-ai protocol literals only in their files', async () => {
    const root = makeTree({
      'packages/llm/llm-pi-ai/src/catalog.ts': "  'deepseek': true,\nconst deepseekX = 1\n",
      'packages/other/src/a.ts': "  'deepseek': true,\n",
      LICENSE: 'Copyright (c) 2026 DeepSeek\n',
    })
    const result = await renameContentsRule.apply(RepoContext.load(root))
    expect(read(root, 'packages/llm/llm-pi-ai/src/catalog.ts')).toBe("  'deepseek': true,\nconst coderHarnessX = 1\n")
    expect(read(root, 'packages/other/src/a.ts')).toBe("  'coder-harness': true,\n")
    expect(read(root, 'LICENSE')).toBe('Copyright (c) 2026 DeepSeek\n')
    expect(result.notes?.[0]).toBe('per pattern: deepseek: 2')
  })

  it('keeps the libreoffice-kit scope as an import, a path segment and a Python path', async () => {
    const kit = [
      "import '@deepseek-ai/libreoffice-kit-wasm'",
      "join(root, 'node_modules', '@deepseek-ai', 'libreoffice-kit')",
      "join(out, '@deepseek-ai', `libreoffice-kit-${engine}`)",
      'office / "node_modules" / "@deepseek-ai" / "libreoffice-kit-wasm"',
      "join(root, 'node_modules', '@deepseek-ai', 'dsh')",
    ].join('\n')
    const root = makeTree({ 'a.ts': `${kit}\n` })
    await renameContentsRule.apply(RepoContext.load(root))
    expect(read(root, 'a.ts')).toBe(`${kit.replace("'@deepseek-ai', 'dsh'", "'@coder-harness', 'dsh'")}\n`)
  })
})
