#!/usr/bin/env bash
# Usage: check-scope.sh <build-ref> <feat-ref> <sanitize-ref>
#
# Fails when a promotion of <feat-ref> onto <build-ref> could conflict with a sanitize merge or leak a feat-only file:
#   1. feat changed a path outside PROMOTED_PATHS and FEAT_ONLY_PATHS since its merge base with build;
#   2. the sanitize tree contains an owned path, so upstream now uses the namespace;
#   3. build contains a feat-only path.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=SCRIPTDIR/lib.sh
source "$here/lib.sh"

[ $# -eq 3 ] || die "usage: check-scope.sh <build-ref> <feat-ref> <sanitize-ref>"
build="$(resolve_commit "$1")"
feat="$(resolve_commit "$2")"
sanitize="$(resolve_commit "$3")"
failed=0

base="$(git merge-base "$build" "$feat")" || die "$2 shares no history with $1"
outside=()
while IFS= read -r -d '' path; do
  is_under "$path" "${PROMOTED_PATHS[@]}" "${FEAT_ONLY_PATHS[@]}" || outside+=("$path")
done < <(git diff -z --name-only --no-renames "$base" "$feat")
if [ ${#outside[@]} -gt 0 ]; then
  failed=1
  printf 'error: feat changed %d path(s) owned by upstream; a sanitize merge can conflict with these:\n' "${#outside[@]}" >&2
  printf '  %s\n' "${outside[@]}" >&2
  echo "  Move the change under ${PROMOTED_PATHS[*]}, or revert it on $FEAT_BRANCH." >&2
fi

collisions="$(git ls-tree -r --name-only "$sanitize" -- "${PROMOTED_PATHS[@]}" "${FEAT_ONLY_PATHS[@]}")"
if [ -n "$collisions" ]; then
  failed=1
  echo "error: $3 now contains paths this fork owns; rename the fork namespace before promoting:" >&2
  printf '  %s\n' "$collisions" >&2
fi

leaked="$(git ls-tree -r --name-only "$build" -- "${FEAT_ONLY_PATHS[@]}")"
if [ -n "$leaked" ]; then
  failed=1
  echo "error: $1 contains feat-only paths; delete them from $BUILD_BRANCH:" >&2
  printf '  %s\n' "$leaked" >&2
fi

[ "$failed" -eq 0 ] || exit 1
echo "scope: ok (feat changes only ${PROMOTED_PATHS[*]} ${FEAT_ONLY_PATHS[*]})"
