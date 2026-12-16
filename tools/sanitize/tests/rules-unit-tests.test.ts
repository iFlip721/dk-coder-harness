import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import {
  removeAnalyticsAssertions,
  removeDeletedDocReferences,
  removeDeletedFileTestCases,
  removeDeletedPathTestReferences,
  removeDeletedRowAssertions,
} from '../rules/60-remove-dead-tests-docs.ts'
import {
  keepRenameSensitiveFixtures,
  prunePersistenceSchemaRule,
  removeCatalogReproductionCase,
  removeRemovedBehaviorCases,
  routeSdkTests,
} from '../rules/76-deepseek-leftovers.ts'
import { refreshLintFingerprints } from '../rules/85-rename-contents.ts'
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
      'packages/util/text-search/tests/text-search.spec.ts': "      { id: 'flash', title: 'DeepSeekFlash' },\n",
      'scripts/verify-public-repository-links.spec.ts': "    const unavailableRepository = ['deepseek-ai', 'deepseek-harness-sdk'].join('/')\n",
    })
    await keepRenameSensitiveFixtures.apply(RepoContext.load(root))
    expect(read(root, file)).toBe("workspace('fuzzy', 'design-shell'),\n.toEqual(['DSH release', 'design-shell'])\n")
    expect(read(root, status)).toBe('expect(a).not.toMatch(/-\\d/)\nexpect(b).not.toMatch(/-\\d/)\n')
    expect(read(root, usage)).toBe("routes: [{ provider: 'openai', model: 'gpt-4o' }],\nexpect(d).toContain('Provider / modelopenai/gpt-4o')\n")
    expect(read(root, 'packages/util/text-search/tests/text-search.spec.ts')).toBe("      { id: 'flash', title: 'SpeedFlash' },\n")
    // Built from the same parts as the checker, so both rename alike.
    expect(read(root, 'scripts/verify-public-repository-links.spec.ts')).toBe(
      "    const unavailableRepository = [['deepseek', 'ai'].join('-'), ['deepseek', 'harness', 'sdk'].join('-')].join('/')\n",
    )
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

/** A persistence schema inventory in the committed one-entry-per-line layout. */
function schemaText(roots: object[], types: object[], nodes: Record<string, object>): string {
  const lines = (values: string[], open: string, close: string): string => `${open}\n${values.map((v) => `    ${v}`).join(',\n')}\n  ${close}`
  return `{\n  "formatVersion": 2,\n  "roots": ${lines(roots.map((r) => JSON.stringify(r)), '[', ']')},\n`
    + `  "types": ${lines(types.map((t) => JSON.stringify(t)), '[', ']')},\n`
    + `  "nodes": ${lines(Object.entries(nodes).map(([k, n]) => `${JSON.stringify(k)}: ${JSON.stringify(n)}`), '{', '}')}\n}\n`
}

const key = (c: string): string => c.repeat(16)
const digest = (c: string): string => c.repeat(64)

describe('leftovers/persistence-schema', () => {
  const kept = { key: 'event:a/b', kind: 'event', event: 'a/b', surface: false, digest: digest('a') }
  const dead = { key: 'event:web/deepseek-x', kind: 'event', event: 'web/deepseek-x', surface: false, digest: digest('d') }
  const nodes = {
    [key('a')]: { kind: 'object', properties: [{ name: 'type', type: key('b') }] },
    [key('b')]: { kind: 'primitive', type: 'string' },
    [key('c')]: { kind: 'literal', value: false },
    [key('d')]: { kind: 'object', properties: [{ name: 'type', type: key('e') }, { name: 'text', type: key('b') }] },
    [key('e')]: { kind: 'literal', value: 'web/deepseek-x' },
  }
  const types = ['a', 'b', 'c', 'd', 'e'].map((c) => ({
    digest: digest(c),
    names: c === 'd' ? ['packages/web/web-search-deepseek/src/provider.ts#DeepSeekX'] : [],
    sources: c === 'b' ? ['packages/llm/llm/src/types.ts', 'packages/web/web-search-deepseek/src/provider.ts'] : [],
  }))

  it('drops the DeepSeek roots, the nodes only they reach and their sources, keeping type-only nodes', async () => {
    const root = makeTree({ 'docs/persistence-schema.json': schemaText([kept, dead], types, nodes) })
    expect((await prunePersistenceSchemaRule.apply(RepoContext.load(root))).matched).toBe(1)
    expect(read(root, 'docs/persistence-schema.json')).toBe(schemaText(
      [kept],
      [{ digest: digest('a'), names: [], sources: [] }, { digest: digest('b'), names: [], sources: ['packages/llm/llm/src/types.ts'] }, { digest: digest('c'), names: [], sources: [] }],
      { [key('a')]: nodes[key('a')]!, [key('b')]: nodes[key('b')]!, [key('c')]: nodes[key('c')]! },
    ))
  })

  it('fails without a DeepSeek root, or when a kept node still names DeepSeek', async () => {
    const clean = makeTree({ 'docs/persistence-schema.json': schemaText([kept], types.slice(0, 3), { [key('a')]: nodes[key('a')]!, [key('b')]: nodes[key('b')]!, [key('c')]: nodes[key('c')]! }) })
    await expect(async () => prunePersistenceSchemaRule.apply(RepoContext.load(clean))).rejects.toThrow(/no DeepSeek event root/)
    const shared = makeTree({ 'docs/persistence-schema.json': schemaText([kept, dead], types, { ...nodes, [key('b')]: { kind: 'literal', value: 'deepseek' } }) })
    await expect(async () => prunePersistenceSchemaRule.apply(RepoContext.load(shared))).rejects.toThrow(/still names DeepSeek/)
  })
})

describe('leftovers/catalog-reproduction-case', () => {
  it('removes only the byte-for-byte case and moves its projection timeout to the next projecting case', async () => {
    const file = 'packages/typert/generator/tests/cordis-catalog.spec.ts'
    const enums = "  it('includes referenced framework enums in the runtime declaration closure', "
    const root = makeTree({ [file]: `it('reproduces every committed catalog artifact byte for byte', { timeout: 1 }, () => {})\n${enums}() => {\n  })\n` })
    await removeCatalogReproductionCase.apply(RepoContext.load(root))
    expect(read(root, file)).toBe(`${enums}{ timeout: 480_000 }, () => {\n  })\n`)
  })
})

describe('dead/deleted-row-assertions', () => {
  const tree = {
    'packages/bundle/base/tests/base.spec.ts':
      "    expect(rows.find(row => row.id === 'session-telemetry-otel')?.disabled).toBeUndefined()\n    expect(rows.find(row => row.id === 'session-telemetry-otel')?.config?.['mode']).toEqual({\n      x: 1,\n    })\n    kept()\n",
    'packages/bundle/sdk-minimal/tests/sdk-minimal.spec.ts': "    expect(rows.find(row => row.id === 'llm-deepseek')?.config).toEqual({\n      apiKeyEnv: 'K',\n    })\n    kept()\n",
    'packages/bundle/acp-app/tests/acp-app.spec.ts': "      inject: ['acpAppStartup'],\n      config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },\n",
    'packages/bundle/web-app/tests/browser-defaults.spec.ts': "it.each([1])('applies %s', () => { find('ui-sidebar-browser') })\n",
    'packages/sdk/server/tests/plugin-apply.spec.ts': [
      'class DelayedAdapter {}',
      'async function mockCompletionServer() { return 1 }',
      'async function mountPlugin(storageDir) {',
      '  await ctx.plugin(JsonlSessionPersistence, { root: storageDir })',
      '}',
      "it('a', async () => { await mockCompletionServer(); stub('DEEPSEEK_BASE_URL') })",
      "it('b', async () => { await mockCompletionServer(); stub('DEEPSEEK_BASE_URL') })",
      "it('kept', () => { mountPlugin('x') })",
      '',
    ].join('\n'),
  }

  it('removes the assertions, registers the initialize route and prunes helpers only the removed cases used', async () => {
    const root = makeTree(tree)
    await removeDeletedRowAssertions.apply(RepoContext.load(root))
    expect(read(root, 'packages/bundle/base/tests/base.spec.ts')).toBe('    kept()\n')
    expect(read(root, 'packages/bundle/sdk-minimal/tests/sdk-minimal.spec.ts')).toBe('    kept()\n')
    expect(read(root, 'packages/bundle/acp-app/tests/acp-app.spec.ts')).toBe("      inject: ['acpAppStartup'],\n")
    expect(existsSync(join(root, 'packages/bundle/web-app/tests/browser-defaults.spec.ts'))).toBe(false)
    const apply = read(root, 'packages/sdk/server/tests/plugin-apply.spec.ts')
    expect(apply).toContain("  ctx.llm.registerAdapter(['deepseek-official'], new DelayedAdapter())\n")
    expect(apply).not.toContain('mockCompletionServer')
    expect(apply).not.toContain('DEEPSEEK_BASE_URL')
  })
})

describe('dead/deleted-file-test-cases', () => {
  const inventory = [
    'export const expectedUnsupported = {',
    "  'snapshots/web/kept/session.v2.jsonl': {",
    '    sourceVersion: 2,',
    '  },',
    '  // A deleted recording.',
    "  'snapshots/web/gone/session.v2.jsonl': {",
    '    sourceVersion: 2,',
    '  },',
    '}',
    'export const unversionedProtocolFixtures = new Set([',
    "  'snapshots/web/kept/session.jsonl',",
    "  'snapshots/web/gone/session.jsonl',",
    '])',
    '',
  ].join('\n')
  const tree: Record<string, string> = {
    'snapshots/web/kept/session.v2.jsonl': '{}\n',
    'snapshots/web/kept/session.jsonl': '{}\n',
    'apps/web/tests/app-icons.spec.ts': `${"it('t%', async () => { await readFile(TILE_SOURCE, 'utf8') })\n".repeat(5).replace(/%/g, () => 'x')}it('kept', () => {})\n`,
    'scripts/primary-runtime/prepare.spec.ts':
      "it('a', () => { read('../../python/sdk-runtime/platforms.json') })\nit('b', () => { read('../../apps/desktop/package.json') })\nit('kept', () => {})\n",
    'scripts/verify-runtime-closure.spec.ts': "it('a', () => { verify(root, 'apps/desktop/package.json') })\nit('kept', () => {})\n",
    'scripts/verify-repository-references.spec.ts': "it('a', () => { const file = 'python/sdk/uv.lock' })\nit('kept', () => {})\n",
    'apps/web/tests/scaffold-generation.spec.ts':
      "it.each([2])('a', () => { read('snapshots/session/skill-load/x') })\nit.each([1])('b', () => { read('snapshots/session/text-turn/x') })\nit('kept', () => {})\n",
    'packages/session/session-format-v3-to-v4/tests/corpus.spec.ts': "it('migrates', () => { const base = `snapshots/${profile}` })\n",
    'packages/deliverables/deliverable-file-references/tests/prompt.spec.ts': [
      "import { readFile } from 'node:fs/promises'",
      "it('mounts', async () => {",
      '    // Only live request pins track current guidance; seeded sessions retain their recorded prompt.',
      "    for (const scenario of ['fresh-round-trip', 'ptc-round']) {",
      '      await readFile(scenario)',
      '    }',
      '',
      "    for (const scenario of ['desktop-context']) {",
      '      await readFile(scenario)',
      '    }',
      '',
      '    await mounted.dispose()',
      '})',
      '',
    ].join('\n'),
    'packages/test-support/llm-replay/tests/session-format-corpus.spec.ts': "const fixtures = ['snapshots', 'packages', 'scripts/snapshots/python-sdk-single-exe']\n",
    'packages/test-support/llm-replay/tests/session-format-corpus-inventory.ts': inventory,
    'apps/cli/tests/resolved-profile-boot.spec.ts':
      "          { id: 'session-telemetry-otel', name: 'telemetry' },\n      expect(rows.find(row => row.id === 'session-telemetry-otel')?.disabled).toBe(true)\n      kept()\n",
    'packages/test-support/client-runtime/tests/assembly-bundle-roster.client.spec.ts':
      "    expect(bundleRoster(WEB_PROFILE_BUNDLES, undefined, profileScope('desktop')).rows.map(row => row.name))\n      .toContain('@deepseek-ai/dsh-client-ui-sidebar-browser')\n  })\n",
    'scripts/build.spec.ts': [
      "  'desktop-bundle': ['host-bundle'],",
      "  'client-src': ['desktop-bundle'],",
      "  it('stages the published documentation only for the build and build:official scripts', () => {",
      "    expect(staging('build')).toBe(true)",
      "    expect(staging('build:official')).toBe(true)",
      "    for (const name of ['build:artifacts', 'build:check']) expect(staging(name)).toBe(false)",
      '',
    ].join('\n'),
    'scripts/compile-referenced-projects.spec.ts': "    expect(() => { b() }).toThrow('host compiler exited with')\n    expect(commands()).toHaveLength(7)\n",
    'scripts/coverage-exempt.ts': "  { filter: 'scripts/persistence-schema.spec.ts', exclude: 'scripts/persistence-schema.spec.ts' },\n  { filter: 'k', exclude: 'k' },\n",
    'scripts/rescope-vendor.spec.ts': [
      "    'packages/client/ui-agent-preset/src/client/analytics.ts',",
      "    'packages/client/ui-agent-preset/tests/analytics.client.spec.ts',",
      "    'packages/client/ui-agent-preset/tests/components.client.spec.tsx',",
      "    'packages/client/ui-conversation/src/client/input/submission-analytics.ts',",
      "    'packages/client/ui-conversation/tests/service-orchestration.client.spec.ts',",
      "    'packages/client/ui-entry-customization/src/client/index.ts',",
      "    'packages/client/ui-entry-customization/tests/menu.client.spec.tsx',",
      "    ['packages/client/ui-conversation/src/client/input/submission-analytics.ts', 1],",
      "    ['packages/client/ui-conversation/tests/service-orchestration.client.spec.ts', 1],",
      "    ['packages/client/ui-entry-customization/tests/menu.client.spec.tsx', 1],",
      '',
    ].join('\n'),
  }

  it('removes the cases and assertions that read deleted files', async () => {
    const root = makeTree(tree)
    await removeDeletedFileTestCases.apply(RepoContext.load(root))
    for (const file of ['apps/web/tests/app-icons.spec.ts', 'scripts/primary-runtime/prepare.spec.ts', 'scripts/verify-runtime-closure.spec.ts',
      'scripts/verify-repository-references.spec.ts', 'apps/web/tests/scaffold-generation.spec.ts']) {
      expect(read(root, file), file).toBe("it('kept', () => {})\n")
    }
    expect(existsSync(join(root, 'packages/session/session-format-v3-to-v4/tests/corpus.spec.ts'))).toBe(false)
    expect(read(root, 'packages/deliverables/deliverable-file-references/tests/prompt.spec.ts')).toBe("it('mounts', async () => {\n    await mounted.dispose()\n})\n")
    expect(read(root, 'packages/test-support/llm-replay/tests/session-format-corpus.spec.ts')).toBe("const fixtures = ['snapshots', 'packages']\n")
    expect(read(root, 'packages/test-support/llm-replay/tests/session-format-corpus-inventory.ts')).toBe(
      "export const expectedUnsupported = {\n  'snapshots/web/kept/session.v2.jsonl': {\n    sourceVersion: 2,\n  },\n}\nexport const unversionedProtocolFixtures = new Set([\n  'snapshots/web/kept/session.jsonl',\n])\n",
    )
    expect(read(root, 'apps/cli/tests/resolved-profile-boot.spec.ts')).toBe('      kept()\n')
    expect(read(root, 'packages/test-support/client-runtime/tests/assembly-bundle-roster.client.spec.ts')).toBe('  })\n')
    expect(read(root, 'scripts/build.spec.ts')).toBe(
      "  'client-src': ['host-bundle'],\n  it('stages the published documentation for no package script', () => {\n    for (const name of ['build', 'build:official', 'build:artifacts', 'build:check']) expect(staging(name)).toBe(false)\n",
    )
    expect(read(root, 'scripts/compile-referenced-projects.spec.ts')).toContain('toHaveLength(6)')
    expect(read(root, 'scripts/coverage-exempt.ts')).toBe("  { filter: 'k', exclude: 'k' },\n")
    expect(read(root, 'scripts/rescope-vendor.spec.ts')).toBe(
      "    'packages/client/ui-agent-preset/tests/components.client.spec.tsx',\n    'packages/client/ui-entry-customization/src/client/index.ts',\n    ['packages/client/ui-conversation/tests/service-orchestration.client.spec.ts', 1],\n",
    )
  })

  it('fails when a spec no longer has the expected number of such cases', async () => {
    const root = makeTree({ ...tree, 'scripts/verify-runtime-closure.spec.ts': "it('kept', () => {})\n" })
    await expect(async () => removeDeletedFileTestCases.apply(RepoContext.load(root))).rejects.toThrow(/verify-runtime-closure/)
  })
})

describe('dead/deleted-doc-references', () => {
  it('removes emptied package groups, then index rows and doc budgets naming a deleted file, keeping external and existing links', async () => {
    const root = makeTree({
      'packages/README.md': '| Group | Role |\n| [`core/`](core/README.md) | Core |\n| [`identity/`](identity/README.md) | Gone |\n| [`empty/`](empty/README.md) | Emptied |\n| [site](https://example.com) | External |\n',
      'packages/core/README.md': '# core\n',
      'packages/core/a/package.json': '{}\n',
      'packages/empty/README.md': '# empty\n',
      'packages/empty/README.zh.md': '# empty\n',
      'docs/subsystems/README.zh.md': '| [a.md](a.zh.md) | kept |\n| [gone.md](gone.zh.md#x) | gone |\n',
      'docs/subsystems/a.zh.md': '# a\n',
      'scripts/doc-budgets.manifest.json': '{\n  "AGENTS.md": { "target": 1, "ceiling": 1 },\n  "website/AGENTS.md": { "target": 1, "ceiling": 1 }\n}\n',
      'AGENTS.md': 'x\n',
    })
    expect((await removeDeletedDocReferences.apply(RepoContext.load(root))).matched).toBe(5)
    expect(existsSync(join(root, 'packages/empty'))).toBe(false)
    expect(existsSync(join(root, 'packages/core/README.md'))).toBe(true)
    expect(read(root, 'packages/README.md')).toBe('| Group | Role |\n| [`core/`](core/README.md) | Core |\n| [site](https://example.com) | External |\n')
    expect(read(root, 'docs/subsystems/README.zh.md')).toBe('| [a.md](a.zh.md) | kept |\n')
    expect(read(root, 'scripts/doc-budgets.manifest.json')).toBe('{\n  "AGENTS.md": { "target": 1, "ceiling": 1 }\n}\n')
  })

  it('fails when nothing names a deleted file', async () => {
    const root = makeTree({ 'packages/README.md': '| [`core/`](core/README.md) | Core |\n', 'packages/core/README.md': '# core\n', 'packages/core/a/package.json': '{}\n' })
    await expect(async () => removeDeletedDocReferences.apply(RepoContext.load(root))).rejects.toThrow()
  })
})

describe('rename/lint-fingerprints', () => {
  const spec = (sha: string): string => `const profiles = {\n  source: {\n    count: 1,\n    indexes: [0, 1],\n    sha256: '${sha}',\n  },\n}\n`
  const config = '{\n  // comment\n  "overrides": [\n    { "rules": { "b": ["error", { "message": "use @coder-harness/x" }], "off": "off" } },\n    { "rules": { "a": "warn" } }\n  ]\n}\n'

  it('pins the fingerprint of the renamed config the way the spec computes it', async () => {
    const root = makeTree({ '.oxlintrc.json': config, 'scripts/lint-rule-fingerprint.spec.ts': spec('0'.repeat(64)) })
    expect((await refreshLintFingerprints.apply(RepoContext.load(root))).matched).toBe(1)
    const { createHash } = await import('node:crypto')
    const expected = createHash('sha256').update(JSON.stringify({ a: [1], b: [2, { message: 'use @coder-harness/x' }] })).digest('hex')
    expect(read(root, 'scripts/lint-rule-fingerprint.spec.ts')).toBe(spec(expected))
  })

  it('fails when the spec pins no profile', async () => {
    const root = makeTree({ '.oxlintrc.json': config, 'scripts/lint-rule-fingerprint.spec.ts': 'const profiles = {}\n' })
    await expect(async () => refreshLintFingerprints.apply(RepoContext.load(root))).rejects.toThrow(/no pinned profile/)
  })
})
