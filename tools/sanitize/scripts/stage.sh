#!/usr/bin/env bash
# Stages the committed HEAD tree into <out-dir> and sanitizes it there.
# Usage: scripts/stage.sh <out-dir> [sanitize cli args...]
# The report is written to <out-dir>.report.json. Uncommitted changes are not staged: commit first.
# The staged file list is written to <out-dir>.files (NUL-separated, ./-relative, sorted, outside <out-dir>) after
# the CLI and the lockfile refresh succeed, so gate.sh and publish.sh snapshot exactly these files: tracked-but-ignored upstream
# fixtures are kept, and build output (node_modules, lib/, *.tsbuildinfo) never enters.
# After a successful run the staged pnpm-lock.yaml is refreshed to the sanitized workspace, so the
# output installs with --frozen-lockfile. pnpm keeps every locked version that is still referenced,
# so the refresh only prunes. Extra pnpm flags can be passed through STAGE_INSTALL_FLAGS.
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "usage: $0 <out-dir> [sanitize cli args...]" >&2
  exit 2
fi
out="$1"
shift
repo="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"

mkdir -p "$out"
resolved="$(cd "$out" && pwd -P)"
case "$resolved" in
  "" | "/" | "$(cd "$HOME" && pwd -P)" | "$repo")
    echo "refusing to delete $resolved" >&2
    exit 2
    ;;
esac
if [ "$out" = "." ] || [[ "$repo/" == "$resolved/"* ]]; then
  echo "refusing to delete $resolved: it is or contains the repository" >&2
  exit 2
fi
rm -rf "$resolved"
# A failed run must not leave the previous list beside a new tree.
rm -f "$out.files"
mkdir -p "$out"
git -C "$repo" archive HEAD | tar -x -C "$out"
pnpm --dir "$repo/tools/sanitize" sanitize --root "$out" --report "$out.report.json" "$@"
# shellcheck disable=SC2086 # STAGE_INSTALL_FLAGS is a deliberately word-split flag list.
(cd "$out" && pnpm install --lockfile-only ${STAGE_INSTALL_FLAGS:-})
# Listed after the lockfile refresh, so a newly created lockfile is included.
(cd "$out" && find . -mindepth 1 -path ./.git -prune -o \( -type f -o -type l \) -print0 | LC_ALL=C sort -z) >"$out.files"
