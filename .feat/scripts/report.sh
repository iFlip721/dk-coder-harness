#!/usr/bin/env bash
# Usage: report.sh <build-ref> <feat-ref> [<promotion-commit>]
#
# Prints a Markdown report of a promotion: the two inputs, how far feat trails build, and the files the promotion
# commit changes on build. Without a promotion commit it reports that there is nothing to promote.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=SCRIPTDIR/lib.sh
source "$here/lib.sh"

[ $# -ge 2 ] && [ $# -le 3 ] || die "usage: report.sh <build-ref> <feat-ref> [<promotion-commit>]"
build="$(resolve_commit "$1")"
feat="$(resolve_commit "$2")"
commit="${3:-}"

echo "## Promotion of \`${PROMOTED_PATHS[*]}\` to \`$BUILD_BRANCH\`"
echo
echo "| Input | Commit |"
echo "| --- | --- |"
echo "| \`$FEAT_BRANCH\` | \`$feat\` |"
echo "| \`$BUILD_BRANCH\` | \`$build\` |"
echo
behind="$(git rev-list --count "$feat..$build")"
if [ "$behind" -gt 0 ]; then
  echo "> [!NOTE]"
  echo "> \`$FEAT_BRANCH\` lacks $behind commit(s) of \`$BUILD_BRANCH\`. The checks ran on the promoted build tree, so this promotion is unaffected; run \`.feat/scripts/sync-from-build.sh\` on \`$FEAT_BRANCH\` to develop against the current build."
  echo
fi
if [ -z "$commit" ]; then
  echo "Nothing to promote: \`${PROMOTED_PATHS[*]}\` on \`$BUILD_BRANCH\` already matches \`$FEAT_BRANCH\`."
  exit 0
fi
echo "Promotion commit \`$commit\` changes:"
echo
echo '```'
git diff --stat=120 --no-renames "$build" "$commit"
echo '```'
