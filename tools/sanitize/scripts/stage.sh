#!/usr/bin/env bash
# Stages the committed HEAD tree into <out-dir> and sanitizes it there.
# Usage: scripts/stage.sh <out-dir> [sanitize cli args...]
# The report is written to <out-dir>.report.json. Uncommitted changes are not staged: commit first.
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
mkdir -p "$out"
git -C "$repo" archive HEAD | tar -x -C "$out"
pnpm --dir "$repo/tools/sanitize" sanitize --root "$out" --report "$out.report.json" "$@"
