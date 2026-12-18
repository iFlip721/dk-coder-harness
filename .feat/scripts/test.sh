#!/usr/bin/env bash
# Usage: test.sh
#
# Runs the promotion scripts against a scratch repository with build, feat and sanitize branches, and checks the
# behaviors that .feat/SPEC.md describes. Touches nothing outside a temporary directory.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

failures=0
ok() { printf 'ok   %s\n' "$1"; }
not_ok() {
  printf 'FAIL %s\n' "$1"
  failures=$((failures + 1))
}
check() {
  local name="$1"
  shift
  if "$@"; then ok "$name"; else not_ok "$name"; fi
}
# Runs a command that must fail with stderr containing <pattern>.
check_fails() {
  local name="$1" pattern="$2"
  shift 2
  local err
  if err="$("$@" 2>&1 >/dev/null)"; then
    not_ok "$name (succeeded)"
  elif grep -q -- "$pattern" <<<"$err"; then
    ok "$name"
  else
    not_ok "$name (stderr lacks '$pattern': $err)"
  fi
}

scope() { bash "$here/check-scope.sh" build/coder-harness feat/coder-harness sanitize/coder-harness; }
project() { bash "$here/project.sh" build/coder-harness feat/coder-harness; }
sync() { bash "$here/sync-from-build.sh" build/coder-harness; }
# Simulates the publish job: fast-forwards build to the promotion commit.
promote() {
  local commit
  commit="$(project)"
  if [ -z "$commit" ]; then
    not_ok "promote found nothing to promote"
    return 0
  fi
  git update-ref refs/heads/build/coder-harness "$commit" "$(git rev-parse build/coder-harness)"
}
blob() { git show "$1" 2>/dev/null; }
absent() { ! git cat-file -e "$1" 2>/dev/null; }
commit_all() { git add -A && git commit -q "$@"; }

cd "$scratch"
git init -q -b build/coder-harness repo
cd repo
git config user.name test
git config user.email test@example.invalid
git config commit.gpgsign false
echo v1 >README.md
commit_all -m "upstream"
git switch -q --orphan sanitize/coder-harness
echo v1 >README.md
commit_all -m "sanitized snapshot"
git switch -q -c feat/coder-harness build/coder-harness
mkdir -p .feat dk-ext
echo spec >.feat/SPEC.md
echo a1 >dk-ext/a.txt
echo b1 >dk-ext/b.txt
commit_all -m "feature v1"

echo "# promotion"
check "scope accepts feat that changes only owned paths" scope
first="$(project)"
check "promotion commit has build as its parent" test "$(git rev-parse "$first^")" = "$(git rev-parse build/coder-harness)"
check "promotion copies dk-ext" test "$(blob "$first:dk-ext/a.txt")" = a1
check "promotion leaves feat-only files on feat" absent "$first:.feat/SPEC.md"
check "promotion leaves upstream files unchanged" test "$(blob "$first:README.md")" = v1
check "promotion commit records its feat commit" grep -q "^Promoted-From: $(git rev-parse feat/coder-harness)$" <<<"$(git log -1 --format=%B "$first")"
check "the same inputs give the same commit id" test "$(project)" = "$first"
promote
check "a second promotion of the same feat commit has nothing to do" test -z "$(project 2>/dev/null)"

echo "# sync from build"
git switch -q build/coder-harness
echo v2 >README.md
commit_all -m "sanitize merge"
git switch -q feat/coder-harness
echo a2 >dk-ext/a.txt
git rm -q dk-ext/b.txt
echo c1 >dk-ext/c.txt
commit_all -m "feature v2"
check "sync merges build into feat" sync
check "sync takes upstream changes from build" test "$(blob HEAD:README.md)" = v2
check "sync keeps feat's version of promoted files" test "$(blob HEAD:dk-ext/a.txt)" = a2
check "sync keeps files feat deleted deleted" absent HEAD:dk-ext/b.txt
check "sync keeps feat-only files" test "$(blob HEAD:.feat/SPEC.md)" = spec
check "sync records a merge commit" test "$(git rev-list --parents -n 1 HEAD | wc -w)" -eq 3
check "sync again reports up to date" sync
check "scope accepts feat after a sync" scope
promote
check "build receives the synced feature" test "$(blob build/coder-harness:dk-ext/c.txt)" = c1
check "build drops files feat deleted" absent build/coder-harness:dk-ext/b.txt

echo "# drift"
git switch -q build/coder-harness
echo hand >dk-ext/a.txt
commit_all -m "hand edit on build"
git switch -q feat/coder-harness
echo a3 >dk-ext/a.txt
commit_all -m "feature v3"
check_fails "projection refuses to overwrite hand edits on build" "differs from the last promotion" project
git commit -q --allow-empty -m "accept build drift" -m "Promote-Overwrite-Build: true"
check "the overwrite trailer allows the projection" test -n "$(project 2>/dev/null)"
promote
echo a4 >dk-ext/a.txt
commit_all -m "feature v4"
check "the next promotion needs no trailer" test -n "$(project)"

echo "# scope violations"
echo feat-edit >README.md
commit_all -m "upstream edit on feat"
check_fails "scope rejects an upstream-owned file changed on feat" "README.md" scope
git switch -q build/coder-harness
echo v3 >README.md
commit_all -m "another sanitize merge"
git switch -q feat/coder-harness
check_fails "sync stops on a conflict in an upstream-owned file" "README.md" sync
git merge --abort
git reset -q --hard HEAD~1

git switch -q sanitize/coder-harness
mkdir -p dk-ext
echo upstream >dk-ext/x.txt
commit_all -m "upstream starts using dk-ext"
check_fails "scope rejects a namespace that sanitize now uses" "now contains paths" scope
git reset -q --hard HEAD~1

git switch -q build/coder-harness
mkdir -p .feat
echo leaked >.feat/SPEC.md
commit_all -m "feat-only file on build"
check_fails "scope rejects a feat-only file on build" "feat-only" scope
git reset -q --hard HEAD~1
git switch -q feat/coder-harness

echo "# removal"
git rm -r -q dk-ext
commit_all -m "remove the feature"
promote
check "removing dk-ext on feat removes it from build" absent build/coder-harness:dk-ext

[ "$failures" -eq 0 ] || {
  echo "$failures check(s) failed" >&2
  exit 1
}
echo "all checks passed"
