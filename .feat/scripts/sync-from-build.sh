#!/usr/bin/env bash
# Usage: sync-from-build.sh [<build-ref>]
#
# Merges <build-ref> (default: origin/build/coder-harness, fetched first) into the checked-out feat/coder-harness.
# feat is the only source of PROMOTED_PATHS and FEAT_ONLY_PATHS, so after the merge those paths are reset to their
# pre-merge feat versions: build only holds older copies of them, made by earlier promotions. Any other conflict means
# feat changed an upstream-owned file; the merge then stops for manual resolution.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=SCRIPTDIR/lib.sh
source "$here/lib.sh"

[ $# -le 1 ] || die "usage: sync-from-build.sh [<build-ref>]"
[ "$(git symbolic-ref --quiet --short HEAD)" = "$FEAT_BRANCH" ] || die "check out $FEAT_BRANCH first"
[ -z "$(git status --porcelain --untracked-files=no)" ] || die "commit or stash your changes first"
if [ $# -eq 1 ]; then
  source_ref="$1"
else
  git fetch --no-tags origin "$BUILD_BRANCH"
  source_ref="origin/$BUILD_BRANCH"
fi
build="$(resolve_commit "$source_ref")"
before="$(git rev-parse HEAD)"

if git merge-base --is-ancestor "$build" "$before"; then
  echo "already up to date with $source_ref"
  exit 0
fi

git merge --no-ff --no-commit "$build" >/dev/null || true
git rev-parse --verify --quiet MERGE_HEAD >/dev/null || die "the merge did not start; see the git output above"

for path in "${PROMOTED_PATHS[@]}" "${FEAT_ONLY_PATHS[@]}"; do
  git rm -r -q -f --ignore-unmatch -- "$path" >/dev/null
  if [ -n "$(git ls-tree --name-only "$before" -- "$path")" ]; then
    git checkout "$before" -- "$path"
  fi
done

conflicts="$(git diff --name-only --diff-filter=U)"
if [ -n "$conflicts" ]; then
  echo "error: these upstream-owned files conflict, so $FEAT_BRANCH changed them:" >&2
  printf '  %s\n' "$conflicts" >&2
  echo "  Resolve them in favor of $source_ref, then run 'git commit'; or run 'git merge --abort'." >&2
  exit 1
fi

git commit --no-edit -q
echo "merged $source_ref ($(git rev-parse --short=12 "$build")) into $FEAT_BRANCH; feat-owned paths kept"
