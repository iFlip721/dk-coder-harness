import { isMap, isSeq } from 'yaml'
import type { Node } from 'yaml'
import { deleteWorkspacePackages, removeRootScripts } from '../src/helpers/json.ts'
import { replaceText } from '../src/helpers/text.ts'
import { parseYaml, removeCordisRows } from '../src/helpers/yaml.ts'
import { SanitizeError } from '../src/context.ts'
import type { RepoContext } from '../src/context.ts'
import { defineRule, mergeResults } from '../src/rule.ts'

const WEB_APP_ROWS = 'packages/bundle/web-app/cordis.patch.yml'
const DESKTOP_ONLY = `ctx.get('profileContext')?.name !== 'desktop'`

/** Ids of web-app rows whose `disabled` expression is exactly the Desktop-only gate. */
function desktopGatedIds(ctx: RepoContext): string[] {
  const ids: string[] = []
  const visit = (seq: Node | null | undefined): void => {
    if (!isSeq(seq)) return
    for (const item of seq.items) {
      if (!isMap(item)) continue
      const id = item.get('id')
      if (typeof id === 'string' && item.get('disabled') === DESKTOP_ONLY) ids.push(id)
      visit(item.get('insert', true) as Node | undefined)
    }
  }
  const root = parseYaml(ctx.read(WEB_APP_ROWS)).contents
  visit(root as Node)
  return ids
}

/** Removes the Makefile target block `name:` (recipe lines up to the next blank line), its `.PHONY` entry and its help line. */
function removeMakeTargets(text: string, targets: string[]): { text: string; count: number } {
  let out = text
  let count = 0
  for (const t of targets) {
    const block = new RegExp(`^${t}:[^\\n]*\\n(?:\\t[^\\n]*\\n)*\\n?`, 'm')
    if (block.test(out)) {
      out = out.replace(block, '')
      count++
    }
    out = out.replace(new RegExp(`^\\t@echo "make ${t}\\s[^\\n]*\\n`, 'm'), '')
    out = out.replace(new RegExp(`^(\\.PHONY:[^\\n]*?) ${t}(?=[ \\n])`, 'm'), '$1')
  }
  return { text: out, count }
}

export const deleteDesktopApps = defineRule({
  id: 'desktop/delete',
  phase: 'delete',
  description: 'Delete the Desktop apps, their root scripts and Makefile targets',
  apply(ctx) {
    const pkgs = deleteWorkspacePackages(ctx, ['apps/desktop', 'apps/desktop-host', 'apps/desktop-publisher'])
    const scripts = removeRootScripts(
      ctx,
      (key, cmd) => key !== 'build:lib:host' && (key.includes('desktop') || /dsh-desktop|apps\/desktop/.test(cmd)),
    )
    const hostBuild = replaceText(ctx, ['package.json'], (text) => {
      const next = text.replace(' && pnpm --filter @deepseek-ai/dsh-desktop run bundle', '')
      return { text: next, count: next === text ? 0 : 1 }
    })
    const make = replaceText(ctx, ['Makefile'], (text) => {
      const removed = removeMakeTargets(text, ['desktop', 'dev-desktop'])
      return { text: removed.text.replace(', the Desktop launcher accepts none.', '.'), count: removed.count }
    })
    const hostScript = (JSON.parse(ctx.read('package.json')) as { scripts?: Record<string, string> }).scripts?.['build:lib:host']
    if (hostScript?.includes('dsh-desktop')) {
      throw new SanitizeError('no-match', `build:lib:host still references dsh-desktop: ${hostScript}`, 'desktop/delete')
    }
    return mergeResults(pkgs, scripts, hostBuild, make)
  },
})

export const removeDesktopRows = defineRule({
  id: 'desktop/remove-rows',
  phase: 'delete',
  description: 'Remove web-app cordis rows disabled outside the desktop profile',
  apply: (ctx) => removeCordisRows(ctx, WEB_APP_ROWS, { id: desktopGatedIds(ctx) }),
})
