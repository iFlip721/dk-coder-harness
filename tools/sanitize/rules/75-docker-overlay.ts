import { chmodSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SanitizeError } from '../src/context.ts'
import { editExact } from '../src/helpers/text.ts'
import { defineRule, type Rule } from '../src/rule.ts'
import { FORK_URL } from './78-vendor-urls.ts'

/** The shipped overlay: `tools/sanitize/overlay`, located from this module, not from `--root`. */
const OVERLAY_DIR = fileURLToPath(new URL('../overlay/', import.meta.url))

function overlayFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
}

/**
 * Builds the rule that copies every file under `overlayDir` into the sanitized root, keeping file modes.
 * @param overlayDir Directory whose tree is copied.
 * @returns A detach-phase rule; `matched` is the number of files copied.
 * @throws SanitizeError `collision` before writing anything when a destination already exists.
 */
export function dockerOverlayRule(overlayDir: string): Rule {
  return defineRule({
    id: 'docker/overlay',
    phase: 'detach',
    description: 'Add the Web image files: Dockerfile, .dockerignore, compose.yaml and docker/entrypoint.sh',
    apply(ctx) {
      const files = overlayFiles(overlayDir)
      const taken = files.filter((f) => ctx.exists(f))
      if (taken.length > 0) {
        throw new SanitizeError('collision', `overlay would overwrite existing files: ${taken.join(', ')}`)
      }
      for (const f of files) {
        const source = join(overlayDir, f)
        ctx.write(f, readFileSync(source, 'utf8'))
        chmodSync(join(ctx.root, f), statSync(source).mode & 0o777)
      }
      return { changed: files, matched: files.length }
    },
  })
}

export const dockerOverlay = dockerOverlayRule(OVERLAY_DIR)

/** Docker Compose run steps shared by both READMEs: the overlay's compose.yaml builds the image from the checkout. */
const COMPOSE_STEPS = [
  '```sh',
  `git clone ${FORK_URL}.git`,
  'cd dk-coder-harness',
  'mkdir -p workspace',
  'DSH_CLIENT_COMMIT_HASH="$(git rev-parse HEAD)" docker compose up -d --build',
  'docker compose logs web',
  '```',
].join('\n')

const RUN_WITH_DOCKER_EN = [
  '### Run with Docker',
  '',
  'Install Docker with the Compose plugin, then build and start the Web image from a checkout:',
  '',
  COMPOSE_STEPS,
  '',
  'The log prints the tokenized Web UI URL; open it on this machine, because `compose.yaml` publishes port 3080 on `127.0.0.1` only. `./workspace` is mounted at `/workspace` and must be writable by uid 10001. `compose.yaml` lists the other settings. See [Web UI guide](docs/user/guide/index.md).',
  '',
].join('\n')

const RUN_WITH_DOCKER_ZH = [
  '### 使用 Docker 运行',
  '',
  '安装带 Compose 插件的 Docker，然后在仓库检出中构建并启动 Web 镜像：',
  '',
  COMPOSE_STEPS,
  '',
  '日志会打印带令牌的 Web UI URL；请在本机打开，因为 `compose.yaml` 只在 `127.0.0.1` 上发布 3080 端口。`./workspace` 挂载到 `/workspace`，且必须可由 uid 10001 写入。其他设置见 `compose.yaml`。详见 [Web UI 指南](docs/user/guide/index.zh.md)。',
  '',
].join('\n')

/** Clone steps that `cd` into upstream's directory name; the fork clones into `dk-coder-harness`. */
const CLONE_DOCS = [
  'README.md',
  'README.zh.md',
  'docs/cordis-tutorial/index.md',
  'docs/cordis-tutorial/index.zh.md',
  'docs/user/guide/python-sdk.md',
  'docs/user/guide/python-sdk.zh.md',
]
const UPGRADE_GUIDE = 'docs/upgrade-guide/v0.2.3-alpha.4/working-directory-context-plugin/guide'

/**
 * Replaces the READMEs' "Run from npm" section, whose `npx` command would install the unowned `@coder-harness` scope after
 * the rename, with Docker Compose steps for the overlay image; points every clone step at the fork's directory; and turns
 * the upgrade guide's `npm install` into adding the workspace package. Drops the Chinese README's WeChat group line, whose
 * QR-code table rule 78 removes.
 */
export const dockerRunDocs = defineRule({
  id: 'docker/run-docs',
  phase: 'detach',
  description: 'Replace the npm run instructions with Docker Compose, fix the clone directory and drop npm installs of the package scope',
  apply: (ctx) =>
    editExact(ctx, [
      { file: 'README.md', from: /^### Run from `npm`\n[\s\S]*?(?=^### Run from source$)/m, to: `${RUN_WITH_DOCKER_EN}\n` },
      { file: 'README.zh.md', from: /^### 通过 `npm` 运行\n[\s\S]*?(?=^<a id="run-from-source"><\/a>$)/m, to: `${RUN_WITH_DOCKER_ZH}\n` },
      { file: 'README.zh.md', from: /^- 欢迎加入 DeepSeek Harness 企微群！[^\n]*\n/m, to: '' },
      ...CLONE_DOCS.map((file) => ({ file, from: '/deepseek-harness.git\ncd deepseek-harness\n', to: '/deepseek-harness.git\ncd dk-coder-harness\n' })),
      {
        file: `${UPGRADE_GUIDE}.md`,
        from: 'Install the package where your composition resolves plugins, such as `npm install @deepseek-ai/dsh-working-directory-context`.',
        to: 'Add the workspace package `@deepseek-ai/dsh-working-directory-context` to the composition that resolves plugins.',
      },
      {
        file: `${UPGRADE_GUIDE}.zh.md`,
        from: '在你的组合解析插件的位置安装该包，例如 `npm install @deepseek-ai/dsh-working-directory-context`。',
        to: '将工作区包 `@deepseek-ai/dsh-working-directory-context` 加入解析插件的组合。',
      },
    ]),
})
