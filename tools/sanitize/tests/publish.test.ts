import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const publish = fileURLToPath(new URL('../scripts/publish.sh', import.meta.url))
const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()

/** A clone of a bare origin holding one `master` commit, plus a staged tree with a file list. */
function fixture(files: Record<string, string>, listed: string[] = Object.keys(files)) {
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
  return { base, bare, work, out }
}

/**
 * A `gh api` stand-in for the REST pull-request calls publish.sh makes. It keeps one PR in `<state>/pr`, merges it in
 * the bare origin with a real merge commit (base tip first parent, head second), and logs each call.
 */
const GH_STUB = `#!/usr/bin/env bash
set -euo pipefail
echo "$*" >>"$STUB_STATE/calls"
pr="$STUB_STATE/pr"
[ "$1" = api ] || { echo "gh stub: unexpected call: $*" >&2; exit 1; }
shift
method=GET; path=''; b=''; h=''
while [ "$#" -gt 0 ]; do
  case "$1" in
    -X) method="$2"; shift 2 ;;
    -f|-F) case "$2" in base=*) b="\${2#base=}" ;; head=*) h="\${2#head=}" ;; esac; shift 2 ;;
    --jq) shift 2 ;;
    repos/*) path="$1"; shift ;;
    *) shift ;;
  esac
done
case "$method $path" in
  "GET "*"/pulls?"*)
    if [ -f "$pr" ] && [ "$(cut -d' ' -f4 "$pr")" = open ] && [[ "$path" == *":$(cut -d' ' -f3 "$pr")" ]]; then cut -d' ' -f1 "$pr"; fi ;;
  "POST "*/pulls) echo "1 $b $h open" >"$pr"; printf 'HTTP/2.0 201 Created\\n\\n{"number":1}\\n' ;;
  "GET "*/pulls/*) echo true ;;
  "PUT "*/merge)
    read -r n b h _ <"$pr"
    g() { git --git-dir="$STUB_BARE" -c user.name=gh -c user.email=gh@t "$@"; }
    base="$(g rev-parse "refs/heads/$b")"; head="$(g rev-parse "refs/heads/$h")"
    merge="$(g commit-tree "$head^{tree}" -p "$base" -p "$head" -m "Merge pull request #$n")"
    g update-ref "refs/heads/$b" "$merge" "$base"
    echo "$n $b $h merged" >"$pr"; echo "$merge" ;;
  *) echo "gh stub: unexpected call: $method $path" >&2; exit 1 ;;
esac
`

/** Runs publish.sh for real against the fixture's bare origin, with the gh stand-in first on PATH. */
function publishLive(f: ReturnType<typeof fixture>, sha = 'abcdef1234') {
  const bin = join(f.base, 'bin')
  const state = join(f.base, 'gh-state')
  mkdirSync(bin, { recursive: true })
  mkdirSync(state, { recursive: true })
  writeFileSync(join(bin, 'gh'), GH_STUB)
  chmodSync(join(bin, 'gh'), 0o755)
  const r = spawnSync(publish, ['--out', f.out, '--report-md', `${f.out}.report.md`, '--upstream-sha', sha], {
    cwd: f.work,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STUB_STATE: state, STUB_BARE: f.bare, GITHUB_REPOSITORY: 'owner/repo' },
  })
  const calls = existsSync(join(state, 'calls')) ? readFileSync(join(state, 'calls'), 'utf8').trim().split('\n') : []
  return { ...r, calls }
}

const remote = (f: ReturnType<typeof fixture>, ...args: string[]) => git(f.base, `--git-dir=${f.bare}`, ...args)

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
  it('refuses a tools/sanitize with uncommitted changes before touching the output', () => {
    const repo = mkdtempSync(join(tmpdir(), 'stage-repo-'))
    const script = join(repo, 'tools/sanitize/scripts/stage.sh')
    mkdirSync(dirname(script), { recursive: true })
    writeFileSync(script, readFileSync(fileURLToPath(new URL('../scripts/stage.sh', import.meta.url))))
    chmodSync(script, 0o755)
    git(repo, 'init', '-q')
    git(repo, 'add', '-A')
    git(repo, 'commit', '-q', '-m', 'init')
    writeFileSync(join(repo, 'tools/sanitize/rule.ts'), 'edit\n')
    const out = join(mkdtempSync(join(tmpdir(), 'stage-')), 'out')
    mkdirSync(out)
    writeFileSync(join(out, 'keep'), 'x')
    const r = spawnSync(script, [out], { encoding: 'utf8', env: { ...process.env, STAGE_ALLOW_DIRTY_SANITIZER: '' } })
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('tools/sanitize has uncommitted changes')
    expect(r.stderr).toContain('tools/sanitize/rule.ts')
    expect(existsSync(join(out, 'keep'))).toBe(true)
  })

  it('removes a stale list when the CLI fails', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'stage-')), 'out')
    writeFileSync(`${out}.files`, './old\0')
    const stage = fileURLToPath(new URL('../scripts/stage.sh', import.meta.url))
    expect(() => execFileSync(stage, [out, '--bogus'], { stdio: 'pipe' })).toThrow()
    expect(existsSync(`${out}.files`)).toBe(false)
  })
})

describe('publish.sh live path (local bare origin, gh stand-in)', () => {
  const BRANCH = 'refs/heads/sanitize/coder-harness'

  it('bootstraps an orphan branch, merges one PR per change, and exits with no PR when nothing changed', () => {
    const f = fixture({ 'package.json': '{}\n', 'a.txt': 'one\n' })
    const first = publishLive(f)
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain('bootstrapping sanitize/coder-harness')
    const tip = remote(f, 'rev-parse', BRANCH)
    expect(first.stdout).toContain(`published: sanitize/coder-harness is at ${tip} (PR #1)`)
    // The merge's first parent is the orphan bootstrap commit, which shares no history with master.
    const bootstrap = remote(f, 'rev-parse', `${tip}^1`)
    expect(remote(f, 'ls-tree', '--name-only', bootstrap)).toBe('README.md')
    expect(spawnSync('git', [`--git-dir=${f.bare}`, 'merge-base', 'master', tip]).status).toBe(1)
    expect(remote(f, 'ls-tree', '-r', '--name-only', tip).split('\n')).toEqual(['a.txt', 'package.json'])
    expect(remote(f, 'for-each-ref', '--format=%(refname)', 'refs/heads/sanitize/run-*')).toBe('')
    expect(first.calls.filter((c) => / -X (POST|PUT) /.test(c))).toEqual([
      'api -X POST repos/owner/repo/pulls -f base=sanitize/coder-harness -f head=sanitize/run-abcdef1 -f title=Sanitize upstream abcdef1 -F ' +
        `body=@${f.out}.report.md --include`,
      'api -X PUT repos/owner/repo/pulls/1/merge -f merge_method=merge --jq .sha',
    ])

    const again = publishLive(f)
    expect(again.status).toBe(0)
    expect(again.stdout).toContain('No changes')
    expect(again.calls).toEqual(first.calls)
    expect(remote(f, 'rev-parse', BRANCH)).toBe(tip)
  })

  it('re-bootstraps a branch that shares history with master, leasing against its tip', () => {
    const f = fixture({ 'package.json': '{}\n' })
    git(f.work, 'push', '-q', 'origin', 'master:sanitize/coder-harness')
    const r = publishLive(f)
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('bootstrapping sanitize/coder-harness')
    const tip = remote(f, 'rev-parse', BRANCH)
    expect(spawnSync('git', [`--git-dir=${f.bare}`, 'merge-base', 'master', tip]).status).toBe(1)
  })

  it('never lets a PR add, change or delete the root README*, SAFETY* and LICENSE files after the seed', () => {
    const f = fixture({
      'package.json': '{}\n',
      'README.md': '# sanitized v1\n',
      'README.zh.md': '# zh v1\n',
      'SAFETY.md': 'safety v1\n',
      'LICENSE': 'license v1\n',
      'docs/README.md': 'nested v1\n',
      'a.txt': 'one\n',
    })
    const seed = publishLive(f)
    expect(seed.status, seed.stderr).toBe(0)
    expect(remote(f, 'show', `${BRANCH}:README.md`)).toBe('# sanitized v1')
    expect(remote(f, 'show', `${BRANCH}:LICENSE`)).toBe('license v1')
    // The owner edits README.md and deletes SAFETY.md directly on the branch.
    git(f.work, 'fetch', '-q', 'origin')
    git(f.work, 'checkout', '-q', '-b', 'own', 'origin/sanitize/coder-harness')
    writeFileSync(join(f.work, 'README.md'), '# owner copy\n')
    git(f.work, 'rm', '-q', 'SAFETY.md')
    git(f.work, 'commit', '-q', '-am', 'docs: own the root docs')
    git(f.work, 'push', '-q', 'origin', 'own:sanitize/coder-harness')
    git(f.work, 'checkout', '-q', 'master')
    // Upstream changes only to owned files publish nothing, including a new root README.
    writeFileSync(join(f.out, 'README.md'), '# sanitized v2\n')
    writeFileSync(join(f.out, 'README.zh.md'), '# zh v2\n')
    writeFileSync(join(f.out, 'SAFETY.md'), 'safety v2\n')
    writeFileSync(join(f.out, 'LICENSE'), 'license v2\n')
    writeFileSync(join(f.out, 'README.ja.md'), '# ja\n')
    writeFileSync(`${f.out}.files`, ['package.json', 'README.md', 'README.zh.md', 'SAFETY.md', 'LICENSE', 'README.ja.md', 'docs/README.md', 'a.txt'].map((p) => `./${p}\0`).join(''))
    const ownedOnly = publishLive(f, '2222222222')
    expect(ownedOnly.status, ownedOnly.stderr).toBe(0)
    expect(ownedOnly.stdout).toContain('No changes')
    // Other changes publish, nested READMEs follow upstream, and the owned root files stay as the branch has them.
    writeFileSync(join(f.out, 'a.txt'), 'two\n')
    writeFileSync(join(f.out, 'docs/README.md'), 'nested v2\n')
    const r = publishLive(f, '3333333333')
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('keeping README.md from sanitize/coder-harness')
    expect(remote(f, 'show', `${BRANCH}:README.md`)).toBe('# owner copy')
    expect(remote(f, 'show', `${BRANCH}:README.zh.md`)).toBe('# zh v1')
    expect(remote(f, 'show', `${BRANCH}:LICENSE`)).toBe('license v1')
    const root = remote(f, 'ls-tree', '--name-only', BRANCH).split('\n')
    expect(root).not.toContain('SAFETY.md')
    expect(root).not.toContain('README.ja.md')
    expect(remote(f, 'show', `${BRANCH}:docs/README.md`)).toBe('nested v2')
    expect(remote(f, 'show', `${BRANCH}:a.txt`)).toBe('two')
  })

  it('overwrites a stale run branch with a lease and reuses an open PR', () => {
    const f = fixture({ 'package.json': '{}\n', 'a.txt': 'one\n' })
    expect(publishLive(f).status).toBe(0)
    writeFileSync(join(f.out, 'a.txt'), 'two\n')
    // A previous attempt left the run branch and its open PR behind.
    git(f.work, 'push', '-q', 'origin', 'master:refs/heads/sanitize/run-1234567')
    writeFileSync(join(f.base, 'gh-state', 'pr'), '1 sanitize/coder-harness sanitize/run-1234567 open\n')
    const r = publishLive(f, '1234567890')
    expect(r.status, r.stderr).toBe(0)
    expect(r.calls.filter((c) => c.includes('-X POST'))).toHaveLength(1)
    const tip = remote(f, 'rev-parse', BRANCH)
    expect(remote(f, 'show', `${tip}:a.txt`)).toBe('two')
    expect(remote(f, 'log', '--format=%s', '-1', `${tip}^2`)).toBe('sanitize: upstream 1234567')
  })
})

describe('publish.sh refusals', () => {
  const dry = (f: ReturnType<typeof fixture>) =>
    spawnSync(publish, ['--out', f.out, '--report-md', `${f.out}.report.md`, '--upstream-sha', 'abcdef1234', '--dry-run'], {
      cwd: f.work,
      encoding: 'utf8',
    })

  it('refuses a tree holding CI definitions or the sanitizer', () => {
    for (const path of ['.gitlab-ci.yml', '.github/workflows/x.yml', 'tools/sanitize/a.ts']) {
      const r = dry(fixture({ 'package.json': '{}\n', [path]: 'x\n' }))
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('refusing to publish')
    }
  })

  it('refuses an extracted tree that lacks a listed file', () => {
    const r = dry(fixture({ 'package.json': '{}\n' }, ['package.json', 'gone.txt']))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('listed file missing')
  })

  it('refuses a gated tree whose tracked files changed or differ from the list', () => {
    const f = fixture({ 'package.json': '{}\n', 'a.txt': 'one\n' })
    git(f.out, 'init', '-q')
    git(f.out, 'add', '-A')
    git(f.out, 'commit', '-q', '-m', 'staged tree')
    expect(dry(f).status).toBe(0)
    writeFileSync(join(f.out, 'a.txt'), 'changed by the build\n')
    const changed = dry(f)
    expect(changed.status).toBe(1)
    expect(changed.stderr).toContain('changed after staging')
    git(f.out, 'checkout', '--', 'a.txt')
    writeFileSync(`${f.out}.files`, './package.json\0')
    const differs = dry(f)
    expect(differs.status).toBe(1)
    expect(differs.stderr).toContain('differ from')
  })
})

describe('pack.sh', () => {
  const pack = fileURLToPath(new URL('../scripts/pack.sh', import.meta.url))

  it('packs exactly the listed files with the list and reports, leaving build output behind', () => {
    const f = fixture({ 'package.json': '{}\n', 'routes/[id].ts': 'a\n', 'node_modules/x.js': 'junk\n' }, ['package.json', 'routes/[id].ts'])
    writeFileSync(`${f.out}.report.json`, '{}\n')
    const dest = join(f.base, 'artifact')
    execFileSync(pack, [f.out, dest], { encoding: 'utf8' })
    const listed = execFileSync('tar', ['-tf', join(dest, 'tree.tar')], { encoding: 'utf8' }).trim().split('\n').sort()
    expect(listed).toEqual(['./package.json', './routes/[id].ts'])
    expect(readFileSync(join(dest, 'out.files'), 'utf8')).toBe('./package.json\0./routes/[id].ts\0')
    expect(existsSync(join(dest, 'out.report.md'))).toBe(true)
    expect(existsSync(join(dest, 'out.report.json'))).toBe(true)
  })

  it('refuses a gated tree whose tracked files changed', () => {
    const f = fixture({ 'package.json': '{}\n' })
    git(f.out, 'init', '-q')
    git(f.out, 'add', '-A')
    git(f.out, 'commit', '-q', '-m', 'staged tree')
    writeFileSync(join(f.out, 'package.json'), '{"changed":true}\n')
    const r = spawnSync(pack, [f.out, join(f.base, 'artifact')], { encoding: 'utf8' })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('changed after staging')
  })
})
