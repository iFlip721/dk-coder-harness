#!/usr/bin/env bash
# Checks that a staged tree still holds exactly the files its list names, unchanged since gate.sh committed them.
# Usage: scripts/verify-tree.sh <out-dir> <file-list>
# With <out-dir>/.git (gate.sh commits exactly the listed files there): tracked files must be unmodified and the
# tracked set must equal the list. Without it (an extracted artifact): every listed path must exist.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "usage: $0 <out-dir> <file-list>" >&2
  exit 2
fi
out="$1"
files="$2"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

if [ -e "$out/.git" ]; then
  g=(git -C "$out" -c core.autocrlf=false -c core.safecrlf=false -c core.fileMode=true -c core.symlinks=true)
  changed="$("${g[@]}" status --porcelain --untracked-files=no)"
  if [ -n "$changed" ]; then
    printf 'refusing: tracked files of %s changed after staging:\n%s\n' "$out" "$changed" >&2
    exit 1
  fi
  "${g[@]}" ls-files -z | LC_ALL=C sort -z >"$scratch/tracked"
  # The list is ./-relative; git paths are not.
  perl -0 -pe 's|^\./||' <"$files" | LC_ALL=C sort -z >"$scratch/listed"
  if ! cmp -s "$scratch/tracked" "$scratch/listed"; then
    echo "refusing: the tracked files of $out differ from $files" >&2
    diff <(tr '\0' '\n' <"$scratch/listed") <(tr '\0' '\n' <"$scratch/tracked") | head -n 20 >&2 || true
    exit 1
  fi
else
  missing=0
  while IFS= read -r -d '' path; do
    if [ ! -e "$out/$path" ] && [ ! -L "$out/$path" ]; then
      echo "refusing: listed file missing from $out: $path" >&2
      missing=1
    fi
  done <"$files"
  [ "$missing" -eq 0 ] || exit 1
fi
