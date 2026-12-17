import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SanitizeError } from '../src/context.ts'
import { deleteWorkspacePackages } from '../src/helpers/json.ts'
import { deletePaths } from '../src/helpers/paths.ts'
import { editCounted, editExact } from '../src/helpers/text.ts'
import type { ExactEdit } from '../src/helpers/text.ts'
import { removeCordisRows } from '../src/helpers/yaml.ts'
import { defineRule, mergeResults } from '../src/rule.ts'
import type { RuleResult } from '../src/rule.ts'
import type { RepoContext } from '../src/context.ts'

/**
 * The DeepSeek whale artwork: the official brand package (whale marks, the "deepseek HARNESS" wordmark and the home
 * pixel whale), the shell's fish mark and wordmark primitives, the running-status whale tail, and the Web favicons and
 * install icons, which upstream renders from the whale tile.
 */

const BRAND_OFFICIAL = 'packages/client/ui-brand-official'
const BRAND_ROWS = { id: ['ui-brand-official'], name: ['@deepseek-ai/dsh-client-ui-brand-official'] }
const ROW_FILES = ['packages/bundle/*/cordis.patch.yml', 'packages/*/*-bundle/cordis.patch.yml']
const HOME_WHALE_E2E = 'apps/web/tests/home-whale.e2e.ts'

/** Removes the rows that load the official brand package, with their leading comments; exactly one must exist. */
function removeBrandRows(ctx: RepoContext): RuleResult {
  const results = ctx.glob(ROW_FILES).map((file) => removeCordisRows(ctx, file, BRAND_ROWS))
  const rows = mergeResults(...results)
  if (rows.matched !== 1) throw new SanitizeError('no-match', `brand/delete-official-package: expected 1 bundle row, found ${rows.matched}`)
  return rows
}

export const deleteOfficialBrand = defineRule({
  id: 'brand/delete-official-package',
  phase: 'delete',
  description: 'Delete the official brand package (whale marks, DeepSeek wordmark, home pixel whale), its bundle row and the home-whale e2e',
  apply(ctx) {
    if (!ctx.exists(HOME_WHALE_E2E)) throw new SanitizeError('no-match', `file not found: ${HOME_WHALE_E2E}`)
    return mergeResults(deleteWorkspacePackages(ctx, [BRAND_OFFICIAL]), removeBrandRows(ctx), deletePaths(ctx, [HOME_WHALE_E2E]))
  },
})

const PRIMITIVES = 'packages/client/ui-primitives'
const SIDEBAR = 'packages/client/ui-sidebar'
const SIDEBAR_ROOT = `${SIDEBAR}/src/client/SidebarRoot.tsx`
const SIDEBAR_CSS = `${SIDEBAR}/src/client/SidebarRoot.module.css`
const SIDEBAR_SNAPSHOT = `${SIDEBAR}/tests/__snapshots__/sidebar-snapshot.client.spec.tsx.snap`
const HERO = 'packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx'
const HERO_CSS = 'packages/client/ui-conversation/src/client/skeleton/HeroShell.module.css'
const LIVESHARE = 'packages/experimental/liveshare'
const VIEWER_BRAND = `${LIVESHARE}/src/client/viewer-brand.tsx`
const SLOT_CATALOG = 'packages/extensions/cordis-client-runner/src/client/slot-catalog.ts'
const CLIENT_RUNTIME_TESTS = 'packages/test-support/client-runtime/tests'

/** A web-app client row that provides no service, so a test can replace it with a provided module. */
const PROVIDED_ROW = '@deepseek-ai/dsh-client-ui-secret-mask'

/**
 * The fish mark and the wordmark. Each mark seat renders nothing by default and hides while empty, so the brand name
 * and the collapsed rail's panel icon keep their positions; a plugin can still fill the seat. The expanded brand name
 * keeps its copy-version fallback.
 */
const MARK_EDITS: ExactEdit[] = [
  { file: `${PRIMITIVES}/src/client/index.ts`, from: "export { FishLogo, FISH_LOGO_PATH, FISH_LOGO_VIEWBOX } from './FishLogo.tsx'\n", to: '' },
  { file: `${PRIMITIVES}/src/client/index.ts`, from: "export { BrandWordmark } from './BrandWordmark.tsx'\nexport type { BrandWordmarkProps } from './BrandWordmark.tsx'\n", to: '' },
  { file: `${PRIMITIVES}/tests/icons.client.spec.tsx`, from: /\ndescribe\('FishLogo', \(\) => \{\n[\s\S]*?\n\}\)\n/, to: '' },
  { file: `${PRIMITIVES}/tests/icons.client.spec.tsx`, from: /\ndescribe\('BrandWordmark', \(\) => \{\n[\s\S]*?\n\}\)\n/, to: '' },
  { file: `${PRIMITIVES}/README.md`, from: '| `icons/*`, `FishLogo`, `BrandWordmark`, ', to: '| `icons/*`, ' },
  { file: `${PRIMITIVES}/README.md`, from: ' | Glyphs and brand marks. ', to: ' | Glyphs. ' },
  { file: `${PRIMITIVES}/README.md`, from: '`FishLogo` and `BrandWordmark` fill brand slots. ', to: '' },

  { file: SIDEBAR_ROOT, from: '  FishLogo, IconAppsAddOutlineRegular,', to: '  IconAppsAddOutlineRegular,' },
  {
    file: SIDEBAR_ROOT,
    from: '  // Rail resting state is the whale mark; hovering swaps in the panel icon\n',
    to: '  // Rail resting state is a filled `sidebar.brand.mark` seat; hovering swaps in the panel icon\n',
  },
  { file: SIDEBAR_ROOT, from: "renderSlot('sidebar.brand.mark', { size: 24 }, { fallback: <FishLogo size={24} /> })", to: "renderSlot('sidebar.brand.mark', { size: 24 })" },
  {
    file: SIDEBAR_ROOT,
    from: /renderSlot\('sidebar\.brand\.mark', \{ size: 24 \}, \{\n {18}fallback: buildVersion === undefined\n[^\n]*\n[^\n]*FishLogo[^\n]*\n {16}\}\)/,
    to: "renderSlot('sidebar.brand.mark', { size: 24 })",
  },
  { file: SIDEBAR_ROOT, from: '            Mouse clicks on the local-build fallbacks copy the version instead. */}', to: '            Mouse clicks on the local-build fallback copy the version instead. */}' },
  { file: SIDEBAR_CSS, from: "   the whale's box (24px to the 24-wide whale glyph itself). */", to: "   the toggle's box. */" },
  {
    file: SIDEBAR_CSS,
    from: '/* Rail logo swap: collapsed, the toggle rests as the whale mark (brand ink,\n   no hover circle) and hovering reveals the panel icon — the expand\n   affordance (figma sidebar-hover flow). Expanded it is a plain panel icon. */\n.collapsed .toggle .panelIcon {\n',
    to: '/* Rail logo swap: collapsed, a filled mark seat rests in the toggle (brand\n   ink, no hover circle) and hovering reveals the panel icon — the expand\n   affordance (figma sidebar-hover flow). An empty seat leaves the panel icon\n   showing. Expanded it is a plain panel icon. :where() keeps the hover rule\n   below the more specific one. */\n.collapsed .toggle:has(:where(.railMark > [data-slot]:not(:empty))) .panelIcon {\n',
  },
  {
    file: SIDEBAR_CSS,
    from: '\n.railMark {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n}\n',
    to: '\n.railMark {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n}\n\n/* An empty mark seat takes no space, so the name keeps its position. */\n.railMark:has(> [data-slot]:empty),\n.brandMark:has(> [data-slot]:empty) {\n  display: none;\n}\n',
  },
  {
    file: `${SIDEBAR}/src/client/contract/slots.ts`,
    from: "     * Declared by this package's `sidebar` entry; deployments may replace\n     * the shell's fish fallback without replacing the surrounding controls.\n",
    to: "     * Declared by this package's `sidebar` entry; the shell renders no\n     * fallback, and a deployment fills it without replacing the surrounding controls.\n",
  },
  {
    file: `${SIDEBAR}/README.md`,
    from: 'Without occupants, the shell uses the fish mark and a localized local-build label.',
    to: 'Without occupants, the mark seat stays empty and the shell uses a localized local-build label.',
  },
  { file: `${SIDEBAR}/README.md`, from: 'Clicking the fallback mark or label of such a build copies', to: 'Clicking the fallback label of such a build copies' },
  { file: `${SIDEBAR}/tests/sidebar-root.client.spec.tsx`, from: "    expect(container.querySelector('svg')).not.toBeNull()\n  })\n", to: '  })\n' },
  {
    file: `${SIDEBAR}/tests/sidebar-root.client.spec.tsx`,
    from: "    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3-rc.4')\n    const { container } = render(<SidebarRoot\n",
    to: "    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3-rc.4')\n    render(<SidebarRoot\n",
  },
  {
    file: `${SIDEBAR}/tests/sidebar-root.client.spec.tsx`,
    from: /^ {4}\/\/ The fallback mark copies too, and its click still reaches document\.\n[\s\S]*?^ {4}expect\(copiedToasts\(\)\)\.toEqual\(\['Version copied'\]\)\n/m,
    to: '',
  },

  {
    file: 'packages/client/ui-conversation/tests/skeleton.client.spec.tsx',
    from: '    expect(renderSlot.mock.calls[0]?.[2]?.fallback).toBeTruthy()\n',
    to: '    expect(renderSlot.mock.calls[0]?.[2]).toBeUndefined()\n',
  },
  { file: HERO, from: "import { useId, useState } from 'react'\n", to: "import { useId } from 'react'\n" },
  { file: HERO, from: '  FISH_LOGO_PATH, FISH_LOGO_VIEWBOX, IconChevronDownOutlineRegular,', to: '  IconChevronDownOutlineRegular,' },
  { file: HERO, from: /\/\* Hover swim morph targets[\s\S]*?\nfunction HeroFish\([^\n]*\n[\s\S]*?\n\}\n\n/, to: '' },
  { file: HERO, from: '  const [hovering, setHovering] = useState(false)\n', to: '' },
  {
    file: HERO,
    from: /^ {10}\{\/\* figma 34:10412[^\n]*\n {10}<span\n {12}className=\{css\.fishHitbox\}[\s\S]*?\n {10}<\/span>\n/m,
    to: "          {renderSlot('conversation.hero.brand.mark', { size: 34 })}\n",
  },
  { file: HERO_CSS, from: '/* NEW SESSION hero (figma Input_Bottom 75:8208): fish + title, workspace chip', to: '/* NEW SESSION hero (figma Input_Bottom 75:8208): mark + title, workspace chip' },
  { file: HERO_CSS, from: '/* figma 34:10411: fish + title, gap 10, centered; 26/32 wt500. The preview', to: '/* figma 34:10411: mark + title, gap 10, centered; 26/32 wt500. The preview' },
  {
    file: HERO_CSS,
    from: '  /* Overflow-driven: the fish and the title group are two wrap units sharing\n     one centered line while they fit; squeezed, the fish takes its own line\n',
    to: '  /* Overflow-driven: a filled mark seat and the title group are two wrap units\n     sharing one centered line while they fit; squeezed, the mark takes its own line\n',
  },
  { file: HERO_CSS, from: '  /* Wrapped, the fish sits on its own line; more air than the 10px side gap', to: '  /* Wrapped, the mark sits on its own line; more air than the 10px side gap' },
  // The fallback fish's hover hitbox, its swim keyframes and their media query.
  { file: HERO_CSS, from: /\n\/\* Keep hover detection on a stationary box[\s\S]*?\n {2}\.fishHitbox:hover \.fish \{\n[^\n]*\n {2}\}\n\}\n/, to: '' },

  { file: VIEWER_BRAND, from: "import { FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'\n", to: '' },
  { file: VIEWER_BRAND, from: ' The mark stays the shipped\n * Harness logo; the name seat becomes', to: ' The mark seat stays empty;\n * the name seat becomes' },
  {
    file: VIEWER_BRAND,
    from: 'the shipped brand (including `ui-brand-official`, which registers both at\n * the default rank on official builds) is already registered at rank 0.',
    to: 'the shipped brand is already registered at rank 0.',
  },
  {
    file: VIEWER_BRAND,
    from: /\/\*\*\n \* Render the mark slot: the shipped Harness logo[\s\S]*?\n\}\n/,
    to: '/**\n * Render the mark slot with no artwork, so the owner\'s mark stays shadowed.\n * @returns nothing.\n */\nexport function ViewerBrandMark(_props: SidebarBrandMarkOwnerProps): ReactNode {\n  return null\n}\n',
  },
  {
    file: `${LIVESHARE}/tests/viewer-brand.client.spec.tsx`,
    from: /^ {2}it\('renders the shipped Harness mark at the size the shell asks for', \(\) => \{\n[\s\S]*?\n {2}\}\)\n/m,
    to: "  it('renders no mark artwork', () => {\n    const { container } = render(<ViewerBrandMark size={24} />)\n    expect(container.childElementCount).toBe(0)\n  })\n",
  },
  {
    file: `${LIVESHARE}/tests/viewer-brand-registration.client.spec.tsx`,
    from: ' * owner\'s own plugins, so the shipped brand — including `ui-brand-official` on an official build —\n * already occupies',
    to: ' * owner\'s own plugins, so the shipped brand already occupies',
  },

  { file: SLOT_CATALOG, from: /\n {6}'client-ui-brand-official PixelWhale id \\'pixel-whale\\'',\n {4}\]/, to: ']' },
  { file: SLOT_CATALOG, from: /^ {6}'client-ui-brand-official Official(?:BrandMark|BrandName)',\n/gm, to: '' },
  {
    file: SLOT_CATALOG,
    from: "Declared by this package\\'s `sidebar` entry; deployments may replace\\nthe shell\\'s fish fallback without replacing the surrounding controls.",
    to: "Declared by this package\\'s `sidebar` entry; the shell renders no\\nfallback, and a deployment fills it without replacing the surrounding controls.",
  },
  { file: 'docs/subsystems/slots.md', from: '│  └─ id=pixel-whale [PixelWhale]\n', to: '' },
  { file: `${PRIMITIVES}/README.md`, from: /^- \*\*The fish logo is a redrawn approximation\*\*[^\n]*\n/m, to: '' },
  { file: 'packages/preset/agent-preset/skills/dsh-doc/references/packages.md', from: /^\| `@deepseek-ai\/dsh-client-ui-brand-official` \|[^\n]*\n/m, to: '' },
  // The e2e keeps its resident-tree checks; the hero mark seat it hovered is empty.
  {
    file: 'apps/web/tests/startup-auto-selection.e2e.ts',
    from: /^ {4}const headline = page\.getByText\('Into the Unknown', \{ exact: true \}\)\n[\s\S]*?\.animationName\)\)\.not\.toBe\('none'\)\n/m,
    to: "    await page.getByText('Into the Unknown', { exact: true }).waitFor()\n",
  },
]

/** The client-runtime specs replaced the official brand row with a provided module; another web-app row takes its place. */
function retargetProvidedRow(ctx: RepoContext): RuleResult {
  return mergeResults(
    ...['assembly-modules.client.spec.ts', 'assembly-test-client.client.spec.ts'].map((spec) =>
      editCounted(ctx, `${CLIENT_RUNTIME_TESTS}/${spec}`, [
        [/\bBRAND\b/g, 'PROVIDED', spec === 'assembly-modules.client.spec.ts' ? 5 : 3],
        ["const PROVIDED = '@deepseek-ai/dsh-client-ui-brand-official'", `const PROVIDED = '${PROVIDED_ROW}'`],
      ]),
    ),
  )
}

export const removeWhaleMarks = defineRule({
  id: 'brand/remove-marks',
  phase: 'detach',
  description: 'Delete the FishLogo and BrandWordmark primitives; leave the sidebar, hero and Liveshare viewer mark seats empty and hidden',
  apply: (ctx) =>
    mergeResults(
      deletePaths(ctx, [`${PRIMITIVES}/src/client/FishLogo.tsx`, `${PRIMITIVES}/src/client/BrandWordmark.tsx`]),
      editExact(ctx, MARK_EDITS),
      // Each mark seat keeps its empty slot anchor.
      editCounted(ctx, SIDEBAR_SNAPSHOT, [
        [/(data-slot="sidebar\.brand\.mark"\n *style="display: contents;"\n)( *)>\n(?: *<span\n *class="copyVersion"\n *data-copy-version="true"\n *>\n)? *<svg\n(?: *[A-Za-z-]+="[^"\n]*"\n)* *\/>\n(?: *<\/span>\n)?\2<\/div>\n/g, '$1$2/>\n', 4],
      ]),
      editCounted(ctx, `${LIVESHARE}/tests/viewer-brand-registration.client.spec.tsx`, [
        ["    expect(mark.container.querySelector('svg')).not.toBeNull()\n", '', 2],
      ]),
      retargetProvidedRow(ctx),
    ),
})

const CHAT = 'packages/client/ui-chat'

const RUNNING_WHALE_EDITS: ExactEdit[] = [
  { file: `${CHAT}/src/client/chat/RunningStatus.tsx`, from: "import { RunningWhaleTail } from './RunningWhaleTail.tsx'\n", to: '' },
  { file: `${CHAT}/src/client/chat/RunningStatus.tsx`, from: '        <RunningWhaleTail />\n', to: '' },
  {
    file: `${CHAT}/tests/chat-view.client.spec.tsx`,
    from: /^ {4}const icon = status\?\.querySelector\('svg'\)\?\.parentElement\n(?: {4}expect\(icon\?[^\n]*\n){4}/m,
    to: '',
  },
  // The icon box, the animated mask and the static fallback; nothing else uses them.
  {
    file: `${CHAT}/src/client/chat/ChatView.module.css`,
    from: /\n\.runningIcon \{\n[\s\S]*?\n\}\n\n\.runningWhaleAnimated \{[\s\S]*?\n@supports \(mask-mode: alpha\)[\s\S]*?\n {2}\}\n\}\n/,
    to: '',
  },
  { file: `${CHAT}/README.md`, from: /^The running status shows a whale whose APNG mask[^\n]*\n\n/m, to: '' },
  { file: `${CHAT}/README.md`, from: /^- \*\*Running-icon resolution\*\*[^\n]*\n\n/m, to: '' },
  { file: `${CHAT}/src/client/conversation-nodes/README.md`, from: "the running Turn's tail: a whale tail beside shimmering elapsed time.", to: "the running Turn's tail: shimmering elapsed time." },
  { file: `${CHAT}/src/client/conversation-nodes/README.md`, from: ' The whale is hidden from assistive technology and remains static under reduced motion.', to: '' },
  // The e2e keeps its reasoning-preview steps and waits on the running status instead of the whale.
  { file: 'apps/web/tests/reasoning-preview.e2e.ts', from: /^\/\*\* Computed mask of the animated whale[^\n]*\nconst WHALE_MASK = [^\n]*\n/m, to: '' },
  {
    file: 'apps/web/tests/reasoning-preview.e2e.ts',
    from: /^ {6}const whale = page\.locator\([^\n]*\n {6}const animatedWhale = [^\n]*\n {6}const restingWhale = [^\n]*\n {6}await whale\.waitFor\(\)\n/m,
    to: "      const runningStatus = page.locator('[data-chat-running]')\n      await runningStatus.waitFor()\n",
  },
  {
    file: 'apps/web/tests/reasoning-preview.e2e.ts',
    from: /^ {6}expect\(await whale\.locator\('animate'\)\.count\(\)\)\.toBe\(0\)\n {6}const expectStaticWhale = [\s\S]*?\n {6}\} finally \{\n {8}await page\.emulateMedia\(\{ reducedMotion: null, forcedColors: null \}\)\n {6}\}\n/m,
    to: '',
  },
  { file: 'apps/web/tests/reasoning-preview.e2e.ts', from: "await whale.waitFor({ state: 'detached' })", to: "await runningStatus.waitFor({ state: 'detached' })" },
]

export const removeRunningWhale = defineRule({
  id: 'brand/remove-running-whale',
  phase: 'detach',
  description: 'Delete the running-status whale tail (component, APNG, styles, spec), leaving the shimmering elapsed time',
  apply(ctx) {
    const files = [
      `${CHAT}/src/client/chat/RunningWhaleTail.tsx`,
      `${CHAT}/src/client/assets/running-whale@2x.png`,
      `${CHAT}/tests/running-whale-tail.client.spec.tsx`,
    ]
    const missing = files.filter((f) => !ctx.exists(f))
    if (missing.length > 0) throw new SanitizeError('no-match', `brand/remove-running-whale: not found: ${missing.join(', ')}`)
    return mergeResults(deletePaths(ctx, files), editExact(ctx, RUNNING_WHALE_EDITS))
  },
})

/** Placeholder icons shipped with the sanitizer (see `assets/app-icons/README.md`), located from this module. */
const APP_ICON_DIR = fileURLToPath(new URL('../assets/app-icons/', import.meta.url))
const APP_ICONS = ['favicon.svg', 'favicon-dark.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']

/** The generator and its e2e describe the tile artwork, which is no longer a whale. */
const APP_ICON_EDITS: ExactEdit[] = [
  { file: 'apps/web/scripts/render-app-icons.ts', from: " * variant scales the whale inside the platform's safe zone", to: " * variant scales the artwork inside the platform's safe zone" },
  { file: 'apps/web/scripts/render-app-icons.ts', from: '/** The whale group inside the tile;', to: '/** The artwork group inside the tile;' },
  { file: 'apps/web/scripts/render-app-icons.ts', from: ' * only the whale scales into the safe zone', to: ' * only the artwork scales into the safe zone' },
  { file: 'apps/web/tests/pwa-manifest.e2e.ts', from: 'cannot count as whale ink.', to: 'cannot count as artwork ink.' },
]

export const replaceAppIcons = defineRule({
  id: 'brand/replace-app-icons',
  phase: 'detach',
  description: 'Replace the whale favicons and Web install icons with the neutral placeholders in assets/app-icons',
  apply(ctx) {
    const targets = APP_ICONS.map((file) => `apps/web/public/${file}`)
    const missing = targets.filter((t) => !ctx.exists(t))
    if (missing.length > 0) throw new SanitizeError('no-match', `brand/replace-app-icons: not found: ${missing.join(', ')}`)
    APP_ICONS.forEach((file, i) => ctx.write(targets[i]!, readFileSync(`${APP_ICON_DIR}${file}`)))
    return mergeResults({ changed: targets, matched: targets.length }, editExact(ctx, APP_ICON_EDITS))
  },
})
