#!/usr/bin/env bash
# Packs a staged, gated tree into the artifact the publish job consumes, without anything gate.sh or the smoke test
# produced: <dest>/tree.tar holds exactly the files listed in <out-dir>.files, beside copies of that list and the reports.
# Usage: scripts/pack.sh <out-dir> <dest-dir>
# Fails when the gate changed a listed file: with <out-dir>/.git (written by gate.sh), its tracked files must be unchanged
# and must equal the list.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "usage: $0 <out-dir> <dest-dir>" >&2
  exit 2
fi
out="$1"
dest="$2"
files="$out.files"
[ -f "$out/package.json" ] || { echo "not a staged tree (no package.json): $out" >&2; exit 2; }
[ -f "$files" ] || { echo "no staged file list: $files (scripts/stage.sh writes it)" >&2; exit 2; }
"$(dirname "${BASH_SOURCE[0]}")/verify-tree.sh" "$out" "$files"
mkdir -p "$dest"
tar -C "$out" --null --no-recursion -T "$files" -cf "$dest/tree.tar"
cp "$files" "$dest/out.files"
for report in report.json report.md; do
  if [ -f "$out.$report" ]; then cp "$out.$report" "$dest/out.$report"; fi
done
echo "packed $(tr -cd '\0' <"$files" | wc -c | tr -d ' ') files into $dest/tree.tar"
