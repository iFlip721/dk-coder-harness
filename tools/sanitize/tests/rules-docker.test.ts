import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { dockerOverlay, dockerOverlayRule } from '../rules/75-docker-overlay.ts'
import { makeTree } from './helpers.ts'

describe('rule 75: Docker overlay', () => {
  it('copies every overlay file to the root, keeping modes, and counts each file', async () => {
    const overlay = makeTree({ Dockerfile: 'FROM x\n', '.dockerignore': '.git\n', 'docker/entrypoint.sh': '#!/bin/sh\n' })
    const { chmodSync } = await import('node:fs')
    chmodSync(join(overlay, 'docker/entrypoint.sh'), 0o755)
    const root = makeTree({ 'package.json': '{}\n' })
    const ctx = RepoContext.load(root)
    const result = await dockerOverlayRule(overlay).apply(ctx)
    expect(result).toEqual({ changed: ['.dockerignore', 'Dockerfile', 'docker/entrypoint.sh'], matched: 3 })
    expect(readFileSync(join(root, 'Dockerfile'), 'utf8')).toBe('FROM x\n')
    expect(statSync(join(root, 'docker/entrypoint.sh')).mode & 0o777).toBe(0o755)
    expect(ctx.files()).toContain('docker/entrypoint.sh')
  })

  it('refuses to overwrite an existing file', async () => {
    const overlay = makeTree({ Dockerfile: 'FROM x\n' })
    const root = makeTree({ Dockerfile: 'FROM upstream\n' })
    const ctx = RepoContext.load(root)
    await expect(async () => dockerOverlayRule(overlay).apply(ctx)).rejects.toMatchObject({ code: 'collision' })
    expect(readFileSync(join(root, 'Dockerfile'), 'utf8')).toBe('FROM upstream\n')
  })

  it('ships the image files in the detach phase', async () => {
    expect(dockerOverlay.phase).toBe('detach')
    const root = makeTree({ 'package.json': '{}\n' })
    const result = await dockerOverlay.apply(RepoContext.load(root))
    expect(result.changed).toEqual(['.dockerignore', 'Dockerfile', 'compose.yaml', 'docker/entrypoint.sh'])
    expect(statSync(join(root, 'docker/entrypoint.sh')).mode & 0o111).not.toBe(0)
  })
})

describe('rule 75: Docker run instructions', () => {
  const NPM_EN = '### Run from `npm`\n\nInstall `Node.js`, then run:\n\n```sh\nnpx @deepseek-ai/dsh web\n```\n\nThe command starts the Web UI at `http://127.0.0.1:3080` by default. See [Web UI guide](docs/user/guide/index.md).\n\n### Run from source\n'
  const NPM_ZH = '### 通过 `npm` 运行\n\n安装 `Node.js`，然后运行：\n\n```sh\nnpx @deepseek-ai/dsh web\n```\n\n该命令默认会在 `http://127.0.0.1:3080` 启动 Web UI。详见 [Web UI 指南](docs/user/guide/index.zh.md)。\n\n<a id="run-from-source"></a>\n'
  const CLONE = '```sh\ngit clone https://github.com/deepseek-ai/deepseek-harness.git\ncd deepseek-harness\n```\n'
  const GUIDE = 'docs/upgrade-guide/v0.2.3-alpha.4/working-directory-context-plugin/guide'
  const tree = {
    'README.md': `${NPM_EN}\n${CLONE}`,
    'README.zh.md': `${NPM_ZH}\n${CLONE}\n- 欢迎加入 DeepSeek Harness 企微群！扫描下方二维码填写入群问卷，小助手会定期发送入群邀请。\n`,
    'docs/cordis-tutorial/index.md': CLONE,
    'docs/cordis-tutorial/index.zh.md': CLONE,
    'docs/user/guide/python-sdk.md': CLONE,
    'docs/user/guide/python-sdk.zh.md': CLONE,
    [`${GUIDE}.md`]: '2. Install the package where your composition resolves plugins, such as `npm install @deepseek-ai/dsh-working-directory-context`.\n',
    [`${GUIDE}.zh.md`]: '2. 在你的组合解析插件的位置安装该包，例如 `npm install @deepseek-ai/dsh-working-directory-context`。\n',
  }

  it('replaces the npm run section with Docker Compose, fixes the checkout directory and drops npm installs', async () => {
    const { dockerRunDocs } = await import('../rules/75-docker-overlay.ts')
    const root = makeTree(tree)
    await dockerRunDocs.apply(RepoContext.load(root))
    const en = readFileSync(join(root, 'README.md'), 'utf8')
    const zh = readFileSync(join(root, 'README.zh.md'), 'utf8')
    expect(en).toContain('### Run with Docker\n')
    expect(en).toContain('docker compose up -d --build')
    expect(en).toContain('cd dk-coder-harness\n')
    expect(en).not.toMatch(/npx|Run from `npm`/)
    expect(zh).toContain('### 使用 Docker 运行\n')
    expect(zh).not.toMatch(/npx|企微群|cd deepseek-harness/)
    for (const doc of ['docs/cordis-tutorial/index.md', 'docs/user/guide/python-sdk.zh.md']) {
      expect(readFileSync(join(root, doc), 'utf8')).toContain('.git\ncd dk-coder-harness\n')
    }
    expect(readFileSync(join(root, `${GUIDE}.md`), 'utf8')).toBe(
      '2. Add the workspace package `@deepseek-ai/dsh-working-directory-context` to the composition that resolves plugins.\n',
    )
    expect(readFileSync(join(root, `${GUIDE}.zh.md`), 'utf8')).not.toContain('npm install')
  })

  it('fails when upstream drops the npm section', async () => {
    const { dockerRunDocs } = await import('../rules/75-docker-overlay.ts')
    const root = makeTree({ ...tree, 'README.md': CLONE })
    expect(() => dockerRunDocs.apply(RepoContext.load(root))).toThrow(/no match/)
  })
})
