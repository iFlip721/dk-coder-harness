// Stage the documentation `@coder-harness/dsh` publishes into apps/cli/docs, which release:pack requires.
//
// The sanitized tree dropped upstream's stage-dsh-docs.ts (it read the deleted website manifest), while
// the dsh release family still refuses a tarball without docs/ and docs/upgrade-guide/README.md.
// This copies docs/ without the maintainer-only material and writes the upgrade-guide index.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const source = join(root, 'docs')
const destination = join(root, 'apps', 'cli', 'docs')
const excludedDirectories = new Set(['persistence-changes', 'i18n'])

rmSync(destination, { recursive: true, force: true })
cpSync(source, destination, {
  recursive: true,
  filter: (path) => {
    const parts = relative(source, path).split(sep)
    return !excludedDirectories.has(parts[0]) && !path.endsWith('.i18n.yaml')
  },
})

const guidesRoot = join(source, 'upgrade-guide')
const versions = existsSync(guidesRoot)
  ? readdirSync(guidesRoot).filter(name => name.startsWith('v'))
      .sort((left, right) => right.localeCompare(left, 'en', { numeric: true }))
  : []
const lines = [
  '# Upgrade guides',
  '',
  'A `v<T>` section lists what to change when upgrading from release vT to the release after it. Paths are relative to this file.',
]
for (const version of versions) {
  const items = readdirSync(join(guidesRoot, version)).filter(item => existsSync(join(guidesRoot, version, item, 'guide.md'))).sort()
  if (items.length === 0) continue
  lines.push('', `## ${version}`, '', '| Item | Summary |', '| --- | --- |')
  for (const item of items) {
    const text = readFileSync(join(guidesRoot, version, item, 'guide.md'), 'utf8')
    const description = /^description:\s*"?(.*?)"?\s*$/m.exec(text)?.[1] ?? ''
    const title = /^# (.+)$/m.exec(text)?.[1] ?? item
    const cell = value => value.replace(/\s+/g, ' ').trim().replaceAll('|', '\\|')
    lines.push(`| [${cell(title)}](${version}/${item}/guide.md) | ${cell(description)} |`)
  }
}
const index = join(destination, 'upgrade-guide', 'README.md')
mkdirSync(dirname(index), { recursive: true })
writeFileSync(index, `${lines.join('\n')}\n`)
console.log(`stage-docs: staged docs into ${relative(root, destination)} with ${String(versions.length)} upgrade-guide release(s)`)
