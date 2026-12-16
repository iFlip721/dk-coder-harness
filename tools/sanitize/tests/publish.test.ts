import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const publish = fileURLToPath(new URL('../scripts/publish.sh', import.meta.url))
const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()

/** A clone of a bare origin holding one `master` commit, plus a staged tree with a file list. */
function fixture(files: Record<string, string>, listed: string[]) {
  const base = mkdtempSync(join(tmpdir(), 'publish-'))
  const bare = join(base, 'origin.git')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', bare])
  const work = join(base, 'work')
  execFileSync('git', ['clone', '-q', bare, work])
  git(work, 'checkout', '-q', '-b', 'master')
  git(work, 'commit', '-q', '--allow-empty', '-m', 'm')
  git(work, 'push', '-q', 'origin', 'master')
  const out = join(base, 'out')
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(out, rel)), { recursive: true })
    writeFileSync(join(out, rel), text)
  }
  writeFileSync(`${out}.files`, listed.map((f) => `./${f}\0`).join(''))
  writeFileSync(`${out}.report.md`, '# Sanitize report\n')
  return { work, out }
}

describe('publish.sh snapshot', () => {
  it('snapshots exactly the staged file list: ignored-but-tracked files stay, build output stays out', () => {
    const { work, out } = fixture(
      {
        'package.json': '{}\n',
        '.gitignore': '*.local\nnode_modules/\nlib/\n',
        'snapshots/app.local': 'fixture\n',
        'node_modules/x/index.js': 'junk\n',
        'lib/y.js': 'junk\n',
      },
      ['package.json', '.gitignore', 'snapshots/app.local'],
    )
    const log = execFileSync(publish, ['--out', out, '--report-md', `${out}.report.md`, '--upstream-sha', 'abcdef1234', '--dry-run'], {
      cwd: work,
      encoding: 'utf8',
    })
    const commit = /snapshot commit (\w+) for/.exec(log)![1]!
    const tree = git(work, 'ls-tree', '-r', '--name-only', commit).split('\n')
    expect(tree).toEqual(['.gitignore', 'package.json', 'snapshots/app.local'])
    expect(git(work, 'branch', '--list', 'sanitize/run-*')).toBe('')
  })

  it('treats listed names literally: a bracketed name does not pull in an unlisted sibling', () => {
    const { work, out } = fixture({ 'package.json': '{}\n', 'routes/[id].ts': 'a\n', 'routes/i.ts': 'b\n' }, ['package.json', 'routes/[id].ts'])
    const log = execFileSync(publish, ['--out', out, '--report-md', `${out}.report.md`, '--upstream-sha', 'abcdef1234', '--dry-run'], {
      cwd: work,
      encoding: 'utf8',
    })
    const commit = /snapshot commit (\w+) for/.exec(log)![1]!
    expect(git(work, 'ls-tree', '-r', '--name-only', commit).split('\n')).toEqual(['package.json', 'routes/[id].ts'])
  })
})

describe('stage.sh file list', () => {
  it('removes a stale list when the CLI fails', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'stage-')), 'out')
    writeFileSync(`${out}.files`, './old\0')
    const stage = fileURLToPath(new URL('../scripts/stage.sh', import.meta.url))
    expect(() => execFileSync(stage, [out, '--bogus'], { stdio: 'pipe' })).toThrow()
    expect(existsSync(`${out}.files`)).toBe(false)
  })
})
