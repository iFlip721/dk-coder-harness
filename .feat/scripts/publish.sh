#!/usr/bin/env bash
# Usage: publish.sh --build-sha <sha> --feat-sha <sha> --expect-commit <sha> [--dry-run]
# Environment: GH_TOKEN (contents and pull requests write), GITHUB_REPOSITORY (owner/name); remote `origin`.
#
# Lands a checked promotion commit on build/coder-harness:
#   1. recomputes the promotion commit and requires the id the check job tested;
#   2. exits without changes when feat has a newer commit, whose own run promotes it;
#   3. fails when build moved since the check, so an untested tree never lands;
#   4. pushes the commit as promote/run-<feat>, opens or updates a pull request with the report;
#   5. fast-forwards build to the commit with a plain push, which the remote rejects if build moved meanwhile;
#   6. waits until GitHub marks the pull request merged, then deletes the run branch.
# --dry-run stops after step 3.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=SCRIPTDIR/lib.sh
source "$here/lib.sh"

build="" feat="" expect="" dry_run=false
while [ $# -gt 0 ]; do
  case "$1" in
    --build-sha) build="$2"; shift 2 ;;
    --feat-sha) feat="$2"; shift 2 ;;
    --expect-commit) expect="$2"; shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) die "unknown argument: $1" ;;
  esac
done
[ -n "$build" ] && [ -n "$feat" ] && [ -n "$expect" ] || die "--build-sha, --feat-sha and --expect-commit are required"
[ -n "${GITHUB_REPOSITORY:-}" ] || die "GITHUB_REPOSITORY must name the repository (owner/name)"

commit="$("$here/project.sh" "$build" "$feat")"
[ "$commit" = "$expect" ] || die "recomputed promotion commit '$commit' differs from the checked commit '$expect'"

remote_tip() {
  git ls-remote origin "refs/heads/$1" | cut -f 1
}
if [ "$(remote_tip "$FEAT_BRANCH")" != "$feat" ]; then
  echo "skipped: $FEAT_BRANCH has moved past $feat; the run for its newer commit promotes it"
  exit 0
fi
[ "$(remote_tip "$BUILD_BRANCH")" = "$build" ] ||
  die "$BUILD_BRANCH moved since the checks ran on $build; re-run this workflow to check the new build"

report="$("$here/report.sh" "$build" "$feat" "$commit")"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  printf '%s\n' "$report" >>"$GITHUB_STEP_SUMMARY"
fi
if [ "$dry_run" = true ]; then
  printf '%s\n\ndry run: nothing pushed\n' "$report"
  exit 0
fi

run="promote/run-$(git rev-parse --short=12 "$feat")"
git push --quiet --force-with-lease="refs/heads/$run:$(remote_tip "$run")" origin "$commit:refs/heads/$run"

api="repos/$GITHUB_REPOSITORY/pulls"
title="${PROMOTED_PATHS[*]}: promote $FEAT_BRANCH@$(git rev-parse --short=12 "$feat")"
number="$(gh api "$api?state=open&base=$BUILD_BRANCH&head=${GITHUB_REPOSITORY%%/*}:$run" --jq '.[0].number // empty')"
if [ -z "$number" ]; then
  number="$(gh api -X POST "$api" -f title="$title" -f head="$run" -f base="$BUILD_BRANCH" -f body="$report" --jq .number)"
else
  gh api -X PATCH "$api/$number" -f title="$title" -f body="$report" >/dev/null
fi
echo "pull request #$number opened for $run"

git push --quiet origin "$commit:refs/heads/$BUILD_BRANCH" ||
  die "the fast-forward of $BUILD_BRANCH was rejected (it moved); pull request #$number stays open; re-run this workflow"
echo "$BUILD_BRANCH fast-forwarded to $commit"

for _ in $(seq 1 30); do
  if [ "$(gh api "$api/$number" --jq .merged)" = true ]; then
    git push --quiet origin --delete "$run"
    echo "pull request #$number merged; deleted $run"
    exit 0
  fi
  sleep 2
done
echo "::warning::GitHub has not marked pull request #$number merged after 60 s; $BUILD_BRANCH already holds $commit. Close the pull request and delete $run by hand."
