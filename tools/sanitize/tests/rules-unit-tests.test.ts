import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { removeAnalyticsAssertions, removeDeletedPathTestReferences } from '../rules/60-remove-dead-tests-docs.ts'
import { keepRenameSensitiveFixtures, removeRemovedBehaviorCases, routeSdkTests } from '../rules/76-deepseek-leftovers.ts'
import { makeTree } from './helpers.ts'

const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8')
const ROUTE = "{ provider: 'fixture-provider', model: 'fixture-model' }"
const SDK = 'packages/sdk/client/tests'

const SDK_TREE = {
  [`${SDK}/sdk-client.spec.ts`]: 'const a = createProcessDeepSeekHarness(fakeLaunch())\nconst b = createProcessDeepSeekHarness(fakeLaunch(), { cwd })\nconst c = new DeepSeekHarness()\n',
  [`${SDK}/run.spec.ts`]: 'const h = createProcessDeepSeekHarness({\n  command,\n})\n',
  [`${SDK}/cot-translation-projection.spec.ts`]: 'const h = createProcessDeepSeekHarness({ command })\n',
  'packages/subagent/subagent-dsh-sdk/tests/subagent-dsh-sdk.spec.ts': 'const harness = defaultCreateHarness({})\n',
}

describe('leftovers/sdk-test-route', () => {
  it('passes the fixture route wherever an SDK test relied on the default route', async () => {
    const root = makeTree(SDK_TREE)
    expect((await routeSdkTests.apply(RepoContext.load(root))).matched).toBe(5)
    expect(read(root, `${SDK}/sdk-client.spec.ts`)).toBe(
      `const a = createProcessDeepSeekHarness(fakeLaunch(), ${ROUTE})\nconst b = createProcessDeepSeekHarness(fakeLaunch(), { cwd })\nconst c = new DeepSeekHarness(${ROUTE})\n`,
    )
    expect(read(root, `${SDK}/run.spec.ts`)).toBe(`const h = createProcessDeepSeekHarness({\n  command,\n}, ${ROUTE})\n`)
    expect(read(root, 'packages/subagent/subagent-dsh-sdk/tests/subagent-dsh-sdk.spec.ts')).toBe(`const harness = defaultCreateHarness(${ROUTE})\n`)
  })

  it('fails when a spec no longer constructs the SDK without a route', async () => {
    const root = makeTree({ ...SDK_TREE, [`${SDK}/run.spec.ts`]: `const h = createProcessDeepSeekHarness(launch, ${ROUTE})\n` })
    await expect(async () => routeSdkTests.apply(RepoContext.load(root))).rejects.toThrow(/run\.spec\.ts/)
  })
})

const CHAT = 'packages/client/ui-chat/tests/conversation-node-definitions.client.spec.ts'
const TOOL_WEB = 'packages/web/tool-web/tests/tool-web.spec.ts'
const SHELL = 'packages/client/ui-settings-general/tests/shell.client.spec.ts'
const SHELL_SPEC = "/** Steps in coordinator order; both come from ui-settings-models. */\nconst S = [\n  { id: 'welcome-notice', order: -100 },\n  { id: 'deepseek-official', order: 0 },\n]\n"

describe('leftovers/removed-behavior-cases', () => {
  it('removes the sign-out stop reason and route-based search selection cases only', async () => {
    const root = makeTree({
      [CHAT]: "it('signed out', () => { x({ reason: 'deepseek-account/signed-out' }) })\nit('kept', () => { x() })\n",
      [TOOL_WEB]: "it.each([['a', 'deepseek-search-api']])('selects %s', () => { x() })\nit('kept', () => { x('deepseek-account') })\n",
      [SHELL]: SHELL_SPEC,
    })
    expect((await removeRemovedBehaviorCases.apply(RepoContext.load(root))).matched).toBe(4)
    expect(read(root, SHELL)).toBe("/** Steps in coordinator order; it comes from ui-settings-models. */\nconst S = [\n  { id: 'welcome-notice', order: -100 },\n]\n")
    expect(read(root, CHAT)).toBe("it('kept', () => { x() })\n")
    expect(read(root, TOOL_WEB)).toBe("it('kept', () => { x('deepseek-account') })\n")
  })

  it('fails when upstream changed the number of such cases', async () => {
    const root = makeTree({ [CHAT]: "it('kept', () => { x() })\n", [TOOL_WEB]: "it('s', () => { x('deepseek-search-api') })\n", [SHELL]: SHELL_SPEC })
    await expect(async () => removeRemovedBehaviorCases.apply(RepoContext.load(root))).rejects.toThrow(/expected 1/)
  })
})

describe('leftovers/rename-sensitive-fixtures', () => {
  it('replaces the fuzzy workspace name in the fixture and its expectation', async () => {
    const file = 'packages/client/ui-workspace/tests/workspace-picker.client.spec.tsx'
    const status = 'packages/client/ui-chat/tests/running-status.client.spec.tsx'
    const usage = 'packages/client/ui-chat/tests/turn-usage-panel.client.spec.tsx'
    const root = makeTree({
      [file]: "workspace('fuzzy', 'deepseek-harness'),\n.toEqual(['DSH release', 'deepseek-harness'])\n",
      [status]: "expect(a).not.toContain('-')\nexpect(b).not.toContain('-')\n",
      [usage]: "routes: [{ provider: 'deepseek', model: 'deepseek-chat' }],\nexpect(d).toContain('Provider / modeldeepseek/deepseek-chat')\n",
    })
    await keepRenameSensitiveFixtures.apply(RepoContext.load(root))
    expect(read(root, file)).toBe("workspace('fuzzy', 'design-shell'),\n.toEqual(['DSH release', 'design-shell'])\n")
    expect(read(root, status)).toBe('expect(a).not.toMatch(/-\\d/)\nexpect(b).not.toMatch(/-\\d/)\n')
    expect(read(root, usage)).toBe("routes: [{ provider: 'openai', model: 'gpt-4o' }],\nexpect(d).toContain('Provider / modelopenai/gpt-4o')\n")
  })
})

describe('dead/analytics-assertions', () => {
  it('removes the track-spy statements from both specs', async () => {
    const spec = "it('switches', () => {\n  const b = bench()\n  b.select('x')\n  expect(b.current).toBe('x')\n  expect(b.track).toHaveBeenCalledOnce()\n})\n"
    const root = makeTree({
      'packages/client/ui-agent-preset/tests/apply.client.spec.ts': spec,
      'packages/client/ui-plugin-manager/tests/manager-store.client.spec.ts': spec,
    })
    expect((await removeAnalyticsAssertions.apply(RepoContext.load(root))).matched).toBe(2)
    expect(read(root, 'packages/client/ui-agent-preset/tests/apply.client.spec.ts')).not.toContain('track')
  })
})

describe('dead/deleted-path-test-references', () => {
  const tree = {
    'scripts/doc-standard.spec.ts':
      "const L = {\n  'packages/identity/anonymous-user-id': 'x',\n  'packages/sdk/client': 'y',\n  'packages/session/session-telemetry': 'z',\n}\n",
    'scripts/run-gates.spec.ts':
      "        'a.e2e.ts',\n        'apps/desktop/tests/acl-skill.built.e2e.ts',\n        'apps/desktop/tests/installed-docs-asar.built.e2e.ts',\n",
    'scripts/typescript-compiler.spec.ts': "it.each(['.', 'apps/desktop', 'native/system/packages/entry', 'b'])('x', () => {})\n",
    'scripts/check-workspace-constraints.spec.ts':
      "it.each(['a'])('exempts private tool %s from release rules in its own directory only', () => {})\nit.each(['ui-chat', 'ui-settings-account'])(\n  'assets %s', () => {})\n",
    'scripts/oxlint-contract.spec.ts': "      ['cli', 'apps/cli', 'tsconfig.host.json'],\n      ['website', 'website', 'tsconfig.host.json'],\n",
    'packages/boot/plugin-manager/tests/manager.spec.ts': Array(3).fill("new URL('../../../../apps/desktop/node_modules/pnpm/bin/pnpm.mjs', u)\n").join(''),
    'scripts/gen-third-party-notices.spec.ts':
      "it('matches', () => { expect(a, 'stale notices').toBe(b) })\nit('reads', () => { read('python/sdk/pyproject.toml') })\nit('kept', () => {})\n",
    'packages/client/ui-theme/tests/app-region-styles.client.spec.ts': [
      "const PLUGIN_MANAGER = 'p.css'",
      "const PLATFORM_OVERLAY = 'client/ui-settings-account/src/client/PlatformOverlay.module.css'",
      'const ROWS = [',
      '  {',
      "    file: 'client/ui-settings-account/src/client/OnboardingSurface.module.css',",
      "    selector: '.dragBand',",
      '  },',
      '  {',
      '    file: PLUGIN_MANAGER,',
      '  },',
      '  {',
      '    file: PLATFORM_OVERLAY,',
      "    height: ['height', '48px'],",
      '  },',
      ']',
      '',
    ].join('\n'),
    'packages/client/ui-theme/tests/expected/radius-exceptions.expected.json':
      '{\n  "ui-account-notifications/a.css": [\n    ".card: x"\n  ],\n  "ui-plan/b.css": [\n    ".c: y"\n  ],\n  "ui-settings-account/c.css": [\n    ".d: z",\n    ".e: w"\n  ],\n  "ui-shortcuts/d.css": [\n    ".f: v"\n  ]\n}\n',
    'packages/client/ui-settings-general/tests/section-icon.client.spec.tsx': "it('icon', () => { click({ name: 'Account menu' }) })\n",
    'packages/client/ui-settings-general/tests/groups.client.spec.tsx': "it('groups', () => { click({ name: '账号菜单' }) })\n",
    'packages/client/ui-settings-general/tests/shell.client.spec.ts':
      "it('account', () => { push('account/watch') })\nit('kept', () => {})\n",
  }

  it('drops every reference to a deleted path', async () => {
    const root = makeTree(tree)
    await removeDeletedPathTestReferences.apply(RepoContext.load(root))
    expect(read(root, 'scripts/doc-standard.spec.ts')).toBe("const L = {\n  'packages/sdk/client': 'y',\n}\n")
    expect(read(root, 'scripts/run-gates.spec.ts')).toBe("        'a.e2e.ts',\n")
    expect(read(root, 'scripts/typescript-compiler.spec.ts')).toBe("it.each(['.', 'native/system/packages/entry', 'b'])('x', () => {})\n")
    expect(read(root, 'scripts/check-workspace-constraints.spec.ts')).toBe("it.each(['ui-chat'])(\n  'assets %s', () => {})\n")
    expect(read(root, 'scripts/oxlint-contract.spec.ts')).toBe("      ['cli', 'apps/cli', 'tsconfig.host.json'],\n")
    expect(read(root, 'packages/boot/plugin-manager/tests/manager.spec.ts')).toBe(
      Array(3).fill("new URL('../../../../node_modules/pnpm/bin/pnpm.mjs', u)\n").join(''),
    )
    expect(read(root, 'scripts/gen-third-party-notices.spec.ts')).toBe("it('kept', () => {})\n")
    expect(read(root, 'packages/client/ui-theme/tests/app-region-styles.client.spec.ts')).toBe(
      "const PLUGIN_MANAGER = 'p.css'\nconst ROWS = [\n  {\n    file: PLUGIN_MANAGER,\n  },\n]\n",
    )
    expect(read(root, 'packages/client/ui-theme/tests/expected/radius-exceptions.expected.json')).toBe(
      '{\n  "ui-plan/b.css": [\n    ".c: y"\n  ],\n  "ui-shortcuts/d.css": [\n    ".f: v"\n  ]\n}\n',
    )
    // A spec left without a case is deleted.
    expect(existsSync(join(root, 'packages/client/ui-settings-general/tests/section-icon.client.spec.tsx'))).toBe(false)
    expect(read(root, 'packages/client/ui-settings-general/tests/shell.client.spec.ts')).toBe("it('kept', () => {})\n")
  })

  it('fails when the Desktop pnpm path count changed', async () => {
    const root = makeTree({ ...tree, 'packages/boot/plugin-manager/tests/manager.spec.ts': "'../../../../apps/desktop/node_modules/pnpm/bin/pnpm.mjs'\n" })
    await expect(async () => removeDeletedPathTestReferences.apply(RepoContext.load(root))).rejects.toThrow(/manager\.spec\.ts/)
  })
})
