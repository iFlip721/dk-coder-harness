#!/usr/bin/env bash
# Runs the sanitized-tree gate in <out-dir>: frozen install, typecheck, build, then the unit tests (`pnpm run test`;
# files that fail in the parallel run are run again serially with a 60 s timeout, and the gate fails if they fail again).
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
  unit="$(mktemp -d)"
  # The exec-host sandbox tests expect the OS temp directory to differ from /tmp, as it does on macOS and on upstream's
  # CI hosts; hosted Linux runners leave TMPDIR unset. Give the suite its own temp directory outside /tmp.
  case "${TMPDIR:-/tmp}" in /tmp | /tmp/) export TMPDIR="${RUNNER_TEMP:-$HOME}/gate-unit-tmp"; mkdir -p "$TMPDIR" ;; esac
  # Upstream runs the full suite serially or on 64-core hosts. On a small hosted runner, git- and process-heavy files
  # exceed vitest's 5 s default even alone, so a file that fails in the parallel run is run again serially with a 60 s
  # test and hook timeout; the gate fails if it fails again (an assertion failure, or a test that takes over 60 s).
  if ! pnpm run test --reporter=default --reporter=json --outputFile="$unit/report.json"; then
    [ -s "$unit/report.json" ] || { echo "unit tests failed without a JSON report" >&2; exit 1; }
    node -e '
      const { testResults } = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))
      const cwd = process.cwd() + "/"
      for (const r of testResults) if (r.status === "failed") console.log(r.name.startsWith(cwd) ? r.name.slice(cwd.length) : r.name)
    ' "$unit/report.json" >"$unit/failed"
    [ -s "$unit/failed" ] || { echo "unit tests failed but the report names no failed file" >&2; exit 1; }
    echo "re-running $(wc -l <"$unit/failed" | tr -d ' ') failed test file(s) serially:"
    cat "$unit/failed"
    xargs pnpm exec vitest run --no-file-parallelism --maxWorkers=1 --testTimeout=60000 --hookTimeout=60000 <"$unit/failed"
  fi
fi
