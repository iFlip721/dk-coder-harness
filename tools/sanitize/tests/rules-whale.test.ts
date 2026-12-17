import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { RepoContext } from '../src/context.ts'
import { deleteOfficialBrand, removeRunningWhale, removeWhaleMarks, replaceAppIcons } from '../rules/79-remove-whale-artwork.ts'
import { makeTree } from './helpers.ts'

const pkg = (name: string): string => `{"name":"${name}"}\n`
const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8')

describe('brand/delete-official-package', () => {
  const tree = (): Record<string, string> => ({
    'packages/client/ui-brand-official/package.json': pkg('@deepseek-ai/dsh-client-ui-brand-official'),
    'packages/client/ui-brand-official/src/client/index.ts': 'export {}\n',
    'packages/bundle/web-app/package.json':
      '{\n  "name": "@x/web-app",\n  "dependencies": {\n    "@deepseek-ai/dsh-client-ui-brand-official": "workspace:*",\n    "@x/kept": "workspace:*"\n  }\n}\n',
    'packages/bundle/web-app/cordis.patch.yml': [
      '- insert:',
      '    - id: ui-chat',
      "      name: '@deepseek-ai/dsh-client-ui-chat'",
      '',
      '    # Official occupants for the sidebar brand slots and the home whale frame layer.',
      '    - id: ui-brand-official',
      "      name: '@deepseek-ai/dsh-client-ui-brand-official'",
      '',
      '    - id: ui-attachment',
      "      name: '@deepseek-ai/dsh-client-ui-attachment'",
      '',
    ].join('\n'),
    'apps/web/tests/home-whale.e2e.ts': 'it.todo("whale")\n',
  })

  it('deletes the package, its dependency, its bundle row with the row comment, and the home-whale e2e', async () => {
    const root = makeTree(tree())
    const ctx = RepoContext.load(root)
    await deleteOfficialBrand.apply(ctx)
    expect(ctx.exists('packages/client/ui-brand-official')).toBe(false)
    expect(ctx.exists('apps/web/tests/home-whale.e2e.ts')).toBe(false)
    expect(ctx.deleted.names.has('@deepseek-ai/dsh-client-ui-brand-official')).toBe(true)
    expect(read(root, 'packages/bundle/web-app/package.json')).not.toContain('brand-official')
    const rows = read(root, 'packages/bundle/web-app/cordis.patch.yml')
    expect(rows).not.toMatch(/brand-official|whale/)
    expect(rows).toContain('ui-chat')
    expect(rows).toContain('ui-attachment')
  })

  it('fails when the bundle row is missing', () => {
    const spec = tree()
    spec['packages/bundle/web-app/cordis.patch.yml'] = "- insert:\n    - id: ui-chat\n      name: '@deepseek-ai/dsh-client-ui-chat'\n"
    expect(() => deleteOfficialBrand.apply(RepoContext.load(makeTree(spec)))).toThrow(/expected 1 bundle row, found 0/)
  })

  it('fails when the home-whale e2e is missing', () => {
    const spec = tree()
    delete spec['apps/web/tests/home-whale.e2e.ts']
    expect(() => deleteOfficialBrand.apply(RepoContext.load(makeTree(spec)))).toThrow(/home-whale\.e2e\.ts/)
  })
})

const P = 'packages/client/ui-primitives'
const S = 'packages/client/ui-sidebar'
const HERO = 'packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx'
const HERO_CSS = 'packages/client/ui-conversation/src/client/skeleton/HeroShell.module.css'
const L = 'packages/experimental/liveshare'
const RUNTIME_TESTS = 'packages/test-support/client-runtime/tests'
const CATALOG = 'packages/extensions/cordis-client-runner/src/client/slot-catalog.ts'
const SNAPSHOT = `${S}/tests/__snapshots__/sidebar-snapshot.client.spec.tsx.snap`

/** One upstream-shaped excerpt per file the mark rule edits; each holds every anchor the rule requires. */
function markTree(): Record<string, string> {
  return {
    [`${P}/src/client/FishLogo.tsx`]: 'export function FishLogo() {}\n',
    [`${P}/src/client/BrandWordmark.tsx`]: 'export function BrandWordmark() {}\n',
    [`${P}/src/client/index.ts`]: [
      "export { FishLogo, FISH_LOGO_PATH, FISH_LOGO_VIEWBOX } from './FishLogo.tsx'",
      "export { BrandWordmark } from './BrandWordmark.tsx'",
      "export type { BrandWordmarkProps } from './BrandWordmark.tsx'",
      "export { LinkIcon } from './LinkIcon.tsx'",
      '',
    ].join('\n'),
    [`${P}/tests/icons.client.spec.tsx`]:
      "describe('Icons', () => {\n  it('a', () => {})\n})\n\ndescribe('FishLogo', () => {\n  it('b', () => {\n  })\n})\n\ndescribe('BrandWordmark', () => {\n  it('c', () => {\n  })\n})\n",
    [`${P}/README.md`]: [
      '| `icons/*`, `FishLogo`, `BrandWordmark`, `LinkIcon` | Glyphs and brand marks. Grips. |',
      '',
      'Behavior. `FishLogo` and `BrandWordmark` fill brand slots. `FileTypeIcon` renders tiles.',
      '',
      '- **A** — a.',
      '- **The fish logo is a redrawn approximation** — x.',
      '- **B** — b.',
      '',
    ].join('\n'),
    [`${S}/src/client/SidebarRoot.tsx`]: [
      'import {',
      '  FishLogo, IconAppsAddOutlineRegular, IconNewChatOutlineMedium,',
      "} from '@deepseek-ai/dsh-client-ui-primitives/client'",
      '  // Rail resting state is the whale mark; hovering swaps in the panel icon',
      "            {renderSlot('sidebar.brand.mark', { size: 24 }, { fallback: <FishLogo size={24} /> })}",
      '            Mouse clicks on the local-build fallbacks copy the version instead. */}',
      "                {renderSlot('sidebar.brand.mark', { size: 24 }, {",
      '                  fallback: buildVersion === undefined',
      '                    ? <FishLogo size={24} />',
      '                    : <span className={css.copyVersion} data-copy-version onClick={copyVersion(buildVersion)}><FishLogo size={24} /></span>,',
      '                })}',
      '',
    ].join('\n'),
    [`${S}/src/client/SidebarRoot.module.css`]: [
      '/* Rail geometry: 18px from the rail top to',
      "   the whale's box (24px to the 24-wide whale glyph itself). */",
      '/* Rail logo swap: collapsed, the toggle rests as the whale mark (brand ink,',
      '   no hover circle) and hovering reveals the panel icon — the expand',
      '   affordance (figma sidebar-hover flow). Expanded it is a plain panel icon. */',
      '.collapsed .toggle .panelIcon {',
      '  display: none;',
      '}',
      '',
      '.railMark {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '}',
      '',
    ].join('\n'),
    [`${S}/src/client/contract/slots.ts`]: [
      '    /**',
      '     * Brand mark rendered in the expanded brand row and collapsed rail.',
      "     * Declared by this package's `sidebar` entry; deployments may replace",
      "     * the shell's fish fallback without replacing the surrounding controls.",
      '     */',
      '',
    ].join('\n'),
    [`${S}/README.md`]:
      'Without occupants, the shell uses the fish mark and a localized local-build label. Clicking the fallback mark or label of such a build copies that badge text.\n',
    [`${S}/tests/sidebar-root.client.spec.tsx`]: [
      "    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3-rc.4')",
      '    const { container } = render(<SidebarRoot',
      "    expect(screen.getByText('1.2.3-rc.4-0123456-dirty')).toBeTruthy()",
      "    expect(container.querySelector('svg')).not.toBeNull()",
      '  })',
      '',
      '    expect(copiedToasts()).toEqual([])',
      '    // The fallback mark copies too, and its click still reaches document.',
      '    const documentClick = vi.fn()',
      '    await act(async () => { fireEvent.click(mark) })',
      '    expect(writeText).toHaveBeenCalledTimes(3)',
      "    expect(copiedToasts()).toEqual(['Version copied'])",
      '    expect(startSession).not.toHaveBeenCalled()',
      '',
    ].join('\n'),
    [SNAPSHOT]: "            <div\n              data-plugin=\"\"\n              data-slot=\"sidebar.brand.mark\"\n              style=\"display: contents;\"\n            >\n              <span\n                class=\"copyVersion\"\n                data-copy-version=\"true\"\n              >\n                <svg\n                  aria-hidden=\"true\"\n                  width=\"24\"\n                />\n              </span>\n            </div>\n            <div\n              data-plugin=\"\"\n              data-slot=\"sidebar.brand.mark\"\n              style=\"display: contents;\"\n            >\n              <span\n                class=\"copyVersion\"\n                data-copy-version=\"true\"\n              >\n                <svg\n                  aria-hidden=\"true\"\n                  width=\"24\"\n                />\n              </span>\n            </div>\n            <div\n              data-plugin=\"\"\n              data-slot=\"sidebar.brand.mark\"\n              style=\"display: contents;\"\n            >\n              <span\n                class=\"copyVersion\"\n                data-copy-version=\"true\"\n              >\n                <svg\n                  aria-hidden=\"true\"\n                  width=\"24\"\n                />\n              </span>\n            </div>\n          <div\n            data-plugin=\"\"\n            data-slot=\"sidebar.brand.mark\"\n            style=\"display: contents;\"\n          >\n            <svg\n              aria-hidden=\"true\"\n              viewBox=\"0 0 23.16 17.04\"\n            />\n          </div>\n",
    'packages/client/ui-conversation/tests/skeleton.client.spec.tsx': '    expect(renderSlot.mock.calls[0]?.[2]?.fallback).toBeTruthy()\n',
    [HERO]: [
      "import { useId, useState } from 'react'",
      "import type { ReactNode, Ref } from 'react'",
      'import {',
      '  FISH_LOGO_PATH, FISH_LOGO_VIEWBOX, IconChevronDownOutlineRegular, IconFolderCloseRegular,',
      "} from '@deepseek-ai/dsh-client-ui-primitives/client'",
      '',
      '/* Hover swim morph targets: the resting FISH_LOGO_PATH. */',
      "const HERO_SWIM_UP_PATH =\n  'M0'",
      '',
      '/**',
      ' * The hero fish.',
      ' */',
      'function HeroFish({ hovering }: { hovering: boolean }) {',
      '  return (',
      '    <svg />',
      '  )',
      '}',
      '',
      'export function HeroShell() {',
      '  const [hovering, setHovering] = useState(false)',
      '  return (',
      '    <div>',
      '          {/* figma 34:10412: fish 34×25 leading the headline, gap 10. */}',
      '          <span',
      '            className={css.fishHitbox}',
      '            onPointerLeave={() => { setHovering(false) }}',
      '          >',
      "            {renderSlot('conversation.hero.brand.mark', { size: 34 }, {",
      '              fallback: <HeroFish hovering={hovering} />,',
      '            })}',
      '          </span>',
      '          <span className={css.titleGroup} />',
      '    </div>',
      '  )',
      '}',
      '',
    ].join('\n'),
    [HERO_CSS]: [
      '/* NEW SESSION hero (figma Input_Bottom 75:8208): fish + title, workspace chip',
      '   above the card. */',
      '/* figma 34:10411: fish + title, gap 10, centered; 26/32 wt500. The preview',
      '   badge rides the title. */',
      '.headline {',
      '  /* Overflow-driven: the fish and the title group are two wrap units sharing',
      '     one centered line while they fit; squeezed, the fish takes its own line',
      '     above the group. */',
      '  /* Wrapped, the fish sits on its own line; more air than the 10px side gap',
      '     keeps it reading as a mark. */',
      '}',
      '',
      '/* Keep hover detection on a stationary box while the fallback mark moves',
      '   within it. */',
      '.fishHitbox {',
      '  display: inline-flex;',
      '}',
      '',
      '@keyframes hero-fish-swim {',
      '  35% {',
      '    transform: rotate(-4deg);',
      '  }',
      '}',
      '',
      '@media (hover: hover) and (prefers-reduced-motion: no-preference) {',
      '  .fishHitbox:hover .fish {',
      '    animation: hero-fish-swim 1.6s ease-in-out infinite;',
      '  }',
      '}',
      '',
      '/* Workspace row sits 12px above the input card. */',
      '.body {',
      '  gap: 12px;',
      '}',
      '',
    ].join('\n'),
    [`${L}/src/client/viewer-brand.tsx`]: [
      '/**',
      " * The page's brand row — instead of a floating banner. The mark stays the shipped",
      ' * Harness logo; the name seat becomes the way home.',
      ' */',
      "import { useSyncExternalStore, type ReactNode } from 'react'",
      "import { FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'",
      '/**',
      ' * owner\'s own plugins, so the shipped brand (including `ui-brand-official`, which registers both at',
      ' * the default rank on official builds) is already registered at rank 0. A second registration fails.',
      ' */',
      '/**',
      " * Render the mark slot: the shipped Harness logo at the shell's requested size.",
      ' * @param props - Host-supplied mark presentation.',
      ' */',
      'export function ViewerBrandMark({ size }: SidebarBrandMarkOwnerProps): ReactNode {',
      '  return <FishLogo size={size} />',
      '}',
      '',
      'export const kept = 1',
      '',
    ].join('\n'),
    [`${L}/tests/viewer-brand.client.spec.tsx`]: [
      "  it('renders the shipped Harness mark at the size the shell asks for', () => {",
      '    const { container } = render(<ViewerBrandMark size={24} />)',
      "    expect(container.querySelector('svg')).not.toBeNull()",
      '  })',
      '})',
      '',
    ].join('\n'),
    [`${L}/tests/viewer-brand-registration.client.spec.tsx`]: [
      ' * owner\'s own plugins, so the shipped brand — including `ui-brand-official` on an official build —',
      ' * already occupies both slots.',
      "    expect(mark.container.querySelector('[data-shipped=\"brand-mark\"]')).toBeNull()",
      "    expect(mark.container.querySelector('svg')).not.toBeNull()",
      "    expect(mark.container.querySelector('svg')).not.toBeNull()",
      '',
    ].join('\n'),
    [CATALOG]: [
      '    occupants: [',
      "      'client-ui-brand-official PixelWhale id \\'pixel-whale\\'',",
      '    ],',
      "    doc: 'Brand mark.\\nDeclared by this package\\'s `sidebar` entry; deployments may replace\\nthe shell\\'s fish fallback without replacing the surrounding controls.',",
      '    occupants: [',
      "      'client-ui-brand-official OfficialBrandMark',",
      "      'experimental-liveshare ViewerBrandMark',",
      '    ],',
      '    occupants: [',
      "      'client-ui-brand-official OfficialBrandName',",
      "      'experimental-liveshare ViewerBrandName',",
      '    ],',
      '',
    ].join('\n'),
    'docs/subsystems/slots.md': '├─ conversation.hero.frame [hoc]\n│  └─ id=pixel-whale [PixelWhale]\n├─ conversation.hero.brand.mark\n',
    'packages/preset/agent-preset/skills/dsh-doc/references/packages.md':
      '| `@deepseek-ai/dsh-client-ui-brand-official` | no | Brand |\n| `@deepseek-ai/dsh-client-ui-chat` | yes | Chat |\n',
    'apps/web/tests/startup-auto-selection.e2e.ts': [
      "    const headline = page.getByText('Into the Unknown', { exact: true })",
      '    const fish = fishHitbox.locator(\'svg\')',
      "    expect(await fish.evaluate(node => getComputedStyle(node).animationName)).not.toBe('none')",
      '    await page.evaluate(() => {})',
      '',
    ].join('\n'),
    [`${RUNTIME_TESTS}/assembly-modules.client.spec.ts`]: [
      "const BRAND = '@deepseek-ai/dsh-client-ui-brand-official'",
      'row(BRAND)',
      '{ [BRAND]: provided }',
      '[TYPERT, BRAND]',
      'modules.get(BRAND)',
      '',
    ].join('\n'),
    [`${RUNTIME_TESTS}/assembly-test-client.client.spec.ts`]: [
      "const BRAND = '@deepseek-ai/dsh-client-ui-brand-official'",
      '{ [BRAND]: { apply } }',
      'entry.options.name === BRAND',
      '',
    ].join('\n'),
  }
}

describe('brand/remove-marks', () => {
  it('deletes the mark primitives and leaves every mark seat empty', async () => {
    const root = makeTree(markTree())
    const ctx = RepoContext.load(root)
    await removeWhaleMarks.apply(ctx)
    expect(ctx.exists(`${P}/src/client/FishLogo.tsx`)).toBe(false)
    expect(ctx.exists(`${P}/src/client/BrandWordmark.tsx`)).toBe(false)
    for (const path of Object.keys(markTree()).filter((p) => ctx.exists(p))) {
      expect(read(root, path), path).not.toMatch(/FishLogo|FISH_LOGO|BrandWordmark|HeroFish|fishHitbox|setHovering|whale|brand-official|fish (?:logo|mark|fallback)|鱼形/i)
    }
    expect(read(root, `${P}/src/client/index.ts`)).toBe("export { LinkIcon } from './LinkIcon.tsx'\n")
    expect(read(root, `${P}/tests/icons.client.spec.tsx`)).toBe("describe('Icons', () => {\n  it('a', () => {})\n})\n")
    expect(read(root, `${P}/README.md`)).toBe(
      '| `icons/*`, `LinkIcon` | Glyphs. Grips. |\n\nBehavior. `FileTypeIcon` renders tiles.\n\n- **A** — a.\n- **B** — b.\n',
    )
    expect(read(root, `${S}/src/client/SidebarRoot.tsx`).match(/renderSlot\('sidebar\.brand\.mark', \{ size: 24 \}\)/g)).toHaveLength(2)
    const css = read(root, `${S}/src/client/SidebarRoot.module.css`)
    expect(css).toContain('.collapsed .toggle:has(:where(.railMark > [data-slot]:not(:empty))) .panelIcon {\n  display: none;\n}')
    expect(css).toContain('.railMark:has(> [data-slot]:empty),\n.brandMark:has(> [data-slot]:empty) {\n  display: none;\n}\n')
    expect(read(root, `${S}/tests/sidebar-root.client.spec.tsx`)).toBe(
      "    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3-rc.4')\n    render(<SidebarRoot\n    expect(screen.getByText('1.2.3-rc.4-0123456-dirty')).toBeTruthy()\n  })\n\n    expect(copiedToasts()).toEqual([])\n    expect(startSession).not.toHaveBeenCalled()\n",
    )
    expect(read(root, SNAPSHOT)).toBe([
      ...Array.from({ length: 3 }, () => '            <div\n              data-plugin=""\n              data-slot="sidebar.brand.mark"\n              style="display: contents;"\n            />'),
      '          <div\n            data-plugin=""\n            data-slot="sidebar.brand.mark"\n            style="display: contents;"\n          />',
      '',
    ].join('\n'))
    expect(read(root, 'packages/client/ui-conversation/tests/skeleton.client.spec.tsx')).toBe('    expect(renderSlot.mock.calls[0]?.[2]).toBeUndefined()\n')
    const hero = read(root, HERO)
    expect(hero).toContain("    <div>\n          {renderSlot('conversation.hero.brand.mark', { size: 34 })}\n          <span className={css.titleGroup} />")
    expect(hero).not.toContain('useState')
    expect(read(root, HERO_CSS)).toContain('}\n\n/* Workspace row sits 12px above the input card. */')
    expect(read(root, HERO_CSS)).not.toMatch(/hero-fish-swim|\.fish\b/)
    expect(read(root, `${L}/src/client/viewer-brand.tsx`)).toContain(
      "export function ViewerBrandMark(_props: SidebarBrandMarkOwnerProps): ReactNode {\n  return null\n}\n\nexport const kept = 1\n",
    )
    expect(read(root, `${L}/tests/viewer-brand-registration.client.spec.tsx`)).not.toContain("querySelector('svg')")
    const catalog = read(root, CATALOG)
    expect(catalog).toContain("    occupants: [],\n    doc: ")
    expect(catalog).toContain("    occupants: [\n      'experimental-liveshare ViewerBrandMark',\n    ],")
    expect(read(root, 'docs/subsystems/slots.md')).toBe('├─ conversation.hero.frame [hoc]\n├─ conversation.hero.brand.mark\n')
    expect(read(root, 'apps/web/tests/startup-auto-selection.e2e.ts')).toBe(
      "    await page.getByText('Into the Unknown', { exact: true }).waitFor()\n    await page.evaluate(() => {})\n",
    )
    expect(read(root, `${RUNTIME_TESTS}/assembly-modules.client.spec.ts`)).toBe(
      "const PROVIDED = '@deepseek-ai/dsh-client-ui-secret-mask'\nrow(PROVIDED)\n{ [PROVIDED]: provided }\n[TYPERT, PROVIDED]\nmodules.get(PROVIDED)\n",
    )
  })

  it('fails when an anchor has drifted', () => {
    const spec = markTree()
    spec[`${S}/src/client/SidebarRoot.tsx`] = spec[`${S}/src/client/SidebarRoot.tsx`]!.replace('  FishLogo, IconAppsAddOutlineRegular,', '  IconAppsAddOutlineRegular,')
    expect(() => removeWhaleMarks.apply(RepoContext.load(makeTree(spec)))).toThrow(/no match/)
  })
})

const CHAT = 'packages/client/ui-chat'

function runningTree(): Record<string, string | Buffer> {
  return {
    [`${CHAT}/src/client/chat/RunningWhaleTail.tsx`]: 'export function RunningWhaleTail() {}\n',
    [`${CHAT}/src/client/assets/running-whale@2x.png`]: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]),
    [`${CHAT}/tests/running-whale-tail.client.spec.tsx`]: 'it.todo("whale")\n',
    [`${CHAT}/src/client/chat/RunningStatus.tsx`]:
      "import { RunningWhaleTail } from './RunningWhaleTail.tsx'\n      <span>\n        <RunningWhaleTail />\n        <TextShimmer />\n      </span>\n",
    [`${CHAT}/src/client/chat/ChatView.module.css`]: [
      '.runningText {',
      '  min-width: 0;',
      '}',
      '',
      '.runningIcon {',
      '  display: inline-flex;',
      '}',
      '',
      '.runningWhaleAnimated {',
      '  display: none;',
      '}',
      '',
      "@supports (mask-mode: alpha) and (mask-image: url('')) {",
      '  @media (prefers-reduced-motion: no-preference) and (forced-colors: none) {',
      '    .runningWhaleAnimated {',
      '      display: block;',
      '    }',
      '  }',
      '}',
      '',
      '.openError {',
      '  color: red;',
      '}',
      '',
    ].join('\n'),
    [`${CHAT}/tests/chat-view.client.spec.tsx`]: [
      "    expect(status?.lastElementChild?.textContent).toBe('Running')",
      "    const icon = status?.querySelector('svg')?.parentElement",
      "    expect(icon?.getAttribute('aria-hidden')).toBe('true')",
      "    expect(icon?.firstElementChild?.tagName).toBe('SPAN')",
      "    expect(icon?.querySelectorAll('path')).toHaveLength(1)",
      "    expect(icon?.getAttribute('style')).toBeNull()",
      "    expect(status?.querySelector('animate')).toBeNull()",
      '',
    ].join('\n'),
    [`${CHAT}/README.md`]: 'Before.\n\nThe running status shows a whale whose APNG mask inherits the text color.\n\nAfter.\n\n- **Running-icon resolution** — the animated whale.\n\n- **Other** — x.\n',
    [`${CHAT}/src/client/conversation-nodes/README.md`]:
      "Chat shows an indicator at the running Turn's tail: a whale tail beside shimmering elapsed time. Ticks are silent. The whale is hidden from assistive technology and remains static under reduced motion.\n",
    'apps/web/tests/reasoning-preview.e2e.ts': [
      '/** Computed mask of the animated whale: the ui-chat package asset URL. */',
      'const WHALE_MASK = /whale/',
      '',
      '      await reasoning.waitFor()',
      "      const whale = page.locator('[data-chat-running] span[aria-hidden=\"true\"]:has(> svg)')",
      "      const animatedWhale = whale.locator(':scope > span')",
      "      const restingWhale = whale.locator(':scope > svg')",
      '      await whale.waitFor()',
      "      expect(selected).not.toContain('Deep diving')",
      "      expect(await whale.locator('animate').count()).toBe(0)",
      '      const expectStaticWhale = async () => {}',
      '      try {',
      '        await expectStaticWhale()',
      '      } finally {',
      '        await page.emulateMedia({ reducedMotion: null, forcedColors: null })',
      '      }',
      "      expect(await reasoning.getAttribute('data-preview')).toBeNull()",
      "      await whale.waitFor({ state: 'detached' })",
      '',
    ].join('\n'),
  }
}

describe('brand/remove-running-whale', () => {
  it('deletes the whale tail and keeps the shimmering elapsed time', async () => {
    const root = makeTree(runningTree())
    const ctx = RepoContext.load(root)
    await removeRunningWhale.apply(ctx)
    for (const path of ['RunningWhaleTail.tsx', 'running-whale@2x.png', 'running-whale-tail.client.spec.tsx']) {
      expect(ctx.files().some((f) => f.endsWith(path)), path).toBe(false)
    }
    expect(read(root, `${CHAT}/src/client/chat/RunningStatus.tsx`)).toBe('      <span>\n        <TextShimmer />\n      </span>\n')
    expect(read(root, `${CHAT}/src/client/chat/ChatView.module.css`)).toBe('.runningText {\n  min-width: 0;\n}\n\n.openError {\n  color: red;\n}\n')
    expect(read(root, `${CHAT}/tests/chat-view.client.spec.tsx`)).toBe(
      "    expect(status?.lastElementChild?.textContent).toBe('Running')\n    expect(status?.querySelector('animate')).toBeNull()\n",
    )
    expect(read(root, `${CHAT}/README.md`)).toBe('Before.\n\nAfter.\n\n- **Other** — x.\n')
    expect(read(root, `${CHAT}/src/client/conversation-nodes/README.md`)).toBe(
      "Chat shows an indicator at the running Turn's tail: shimmering elapsed time. Ticks are silent.\n",
    )
    expect(read(root, 'apps/web/tests/reasoning-preview.e2e.ts')).toBe([
      '',
      '      await reasoning.waitFor()',
      "      const runningStatus = page.locator('[data-chat-running]')",
      '      await runningStatus.waitFor()',
      "      expect(selected).not.toContain('Deep diving')",
      "      expect(await reasoning.getAttribute('data-preview')).toBeNull()",
      "      await runningStatus.waitFor({ state: 'detached' })",
      '',
    ].join('\n'))
  })

  it('fails when the whale tail component is missing', () => {
    const spec = runningTree()
    delete spec[`${CHAT}/src/client/chat/RunningWhaleTail.tsx`]
    expect(() => removeRunningWhale.apply(RepoContext.load(makeTree(spec)))).toThrow(/RunningWhaleTail\.tsx/)
  })
})

const ASSETS = fileURLToPath(new URL('../assets/app-icons/', import.meta.url))
const ICONS = ['favicon.svg', 'favicon-dark.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']

function iconTree(): Record<string, string | Buffer> {
  const spec: Record<string, string | Buffer> = Object.fromEntries(ICONS.map((f) => [`apps/web/public/${f}`, 'whale\n']))
  spec['apps/web/scripts/render-app-icons.ts'] = [
    ' * variant scales the whale inside the platform\'s safe zone while retaining',
    '/** The whale group inside the tile; the only element a maskable icon scales. */',
    ' * only the whale scales into the safe zone a platform mask may crop.',
    '',
  ].join('\n')
  spec['apps/web/tests/pwa-manifest.e2e.ts'] = '// Measure contrast over white so transparent corners cannot count as whale ink.\n'
  return spec
}

describe('brand/replace-app-icons', () => {
  it('copies the placeholder icons byte for byte over the whale icons', async () => {
    const root = makeTree(iconTree())
    const result = await replaceAppIcons.apply(RepoContext.load(root))
    expect(result.matched).toBe(ICONS.length + 4)
    for (const file of ICONS) {
      expect(readFileSync(join(root, 'apps/web/public', file)).equals(readFileSync(join(ASSETS, file))), file).toBe(true)
    }
    expect(read(root, 'apps/web/scripts/render-app-icons.ts')).not.toContain('whale')
    expect(read(root, 'apps/web/tests/pwa-manifest.e2e.ts')).toContain('cannot count as artwork ink.')
  })

  it('keeps each favicon color in one fill attribute, as the PWA e2e compares the pair', () => {
    const light = readFileSync(join(ASSETS, 'favicon.svg'), 'utf8')
    const dark = readFileSync(join(ASSETS, 'favicon-dark.svg'), 'utf8')
    expect(light).toContain('fill="#000"')
    expect(dark.replace('fill="#fff"', 'fill="#000"')).toBe(light)
  })

  it('fails when an upstream icon is missing', () => {
    const spec = iconTree()
    delete spec['apps/web/public/icon-512.png']
    expect(() => replaceAppIcons.apply(RepoContext.load(makeTree(spec)))).toThrow(/icon-512\.png/)
  })
})
