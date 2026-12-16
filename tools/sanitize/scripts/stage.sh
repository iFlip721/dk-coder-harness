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

rm -rf "$out"
mkdir -p "$out"
git -C "$repo" archive HEAD | tar -x -C "$out"
pnpm --dir "$repo/tools/sanitize" sanitize --root "$out" --report "$out.report.json" "$@"
