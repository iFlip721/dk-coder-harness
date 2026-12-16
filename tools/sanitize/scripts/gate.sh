#!/usr/bin/env bash
# Runs the sanitized-tree gate in <out-dir>: lockfile refresh, frozen install, typecheck, then build.
# Usage: scripts/gate.sh <out-dir> [--skip-build]
# Exits non-zero on the first failing step. Extra pnpm install flags can be passed through GATE_INSTALL_FLAGS.
set -euo pipefail

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  echo "usage: $0 <out-dir> [--skip-build]" >&2
  exit 2
fi
out="$1"
skip_build=false
if [ "$#" -eq 2 ]; then
  if [ "$2" != "--skip-build" ]; then
    echo "unknown option: $2" >&2
    exit 2
  fi
  skip_build=true
fi
if [ ! -f "$out/package.json" ]; then
  echo "not a staged tree (no package.json): $out" >&2
  exit 2
fi

cd "$out"
# shellcheck disable=SC2086 # GATE_INSTALL_FLAGS is a deliberately word-split flag list.
pnpm install --lockfile-only ${GATE_INSTALL_FLAGS:-}
# shellcheck disable=SC2086
pnpm install --frozen-lockfile ${GATE_INSTALL_FLAGS:-}
pnpm run typecheck
if [ "$skip_build" = false ]; then
  pnpm run build
fi
