#!/usr/bin/env bash
# Runs the sanitized-tree gate in <out-dir>: frozen install, typecheck, build, then the unit tests (`pnpm run test`).
# The lockfile is not refreshed here: stage.sh writes it, and --frozen-lockfile checks it.
# A staged tree without .git gets a one-commit repository of exactly the files in <out-dir>.files first, because the build records `git rev-parse HEAD`.
# Usage: scripts/gate.sh <out-dir> [--skip-build] [--skip-tests]
# Exits non-zero on the first failing step. Extra pnpm install flags can be passed through GATE_INSTALL_FLAGS.
set -euo pipefail

usage() {
  echo "usage: $0 <out-dir> [--skip-build] [--skip-tests]" >&2
  exit 2
}
[ "$#" -ge 1 ] || usage
out="$1"
shift
skip_build=false
skip_tests=false
for option in "$@"; do
  case "$option" in
    --skip-build) skip_build=true ;;
    --skip-tests) skip_tests=true ;;
    *) echo "unknown option: $option" >&2; usage ;;
  esac
done
if [ ! -f "$out/package.json" ]; then
  echo "not a staged tree (no package.json): $out" >&2
  exit 2
fi

files="$out.files"
[ -f "$files" ] || { echo "no staged file list: $files (scripts/stage.sh writes it)" >&2; exit 2; }
files="$(cd "$(dirname "$files")" && pwd -P)/$(basename "$files")"
cd "$out"
if [ ! -e .git ]; then
  git init -q
  git --literal-pathspecs add -f --pathspec-from-file="$files" --pathspec-file-nul
  GIT_AUTHOR_DATE=1970-01-01T00:00:00Z GIT_COMMITTER_DATE=1970-01-01T00:00:00Z \
    git -c user.name=sanitize -c user.email=sanitize@localhost -c commit.gpgsign=false \
    commit -q --no-verify -m 'staged tree'
fi
# shellcheck disable=SC2086 # GATE_INSTALL_FLAGS is a deliberately word-split flag list.
pnpm install --frozen-lockfile ${GATE_INSTALL_FLAGS:-}
pnpm run typecheck
if [ "$skip_build" = false ]; then
  pnpm run build
fi
if [ "$skip_tests" = false ]; then
  pnpm run test
fi
