#!/usr/bin/env bash
# Assemble the cdh web ship bundle that the CODER image installs.
#
# Usage: scripts/ship/assemble.sh <pack dir> <native dir> <out dir>
#   <pack dir>    holds npm/ (release:pack --family dsh), npm-vendor/ (--family vendor)
#                 and native-entry/ (the @coder-harness/node-addon-system tarball)
#   <native dir>  holds the linux-x64 and linux-arm64 platform tarballs, in any subfolders
#   <out dir>     receives bundle/ and cdh-web-<version>-<sha7>.tar.gz with its .sha256
#
# Only Linux platform packages ship: the bundle feeds a Linux image, never a desktop build.
# Environment: SHIP_COMMIT overrides the source commit (defaults to GITHUB_SHA, then git HEAD).
set -euo pipefail

[ $# -eq 3 ] || { echo "usage: $0 <pack dir> <native dir> <out dir>" >&2; exit 2; }
pack="$(cd "$1" && pwd)"; native="$(cd "$2" && pwd)"; mkdir -p "$3"; out="$(cd "$3" && pwd)"
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
die() { echo "assemble: $*" >&2; exit 1; }

version="$(node -p "require('$root/apps/cli/package.json').version")"
native_version="$(node -p "require('$root/native/system/packages/entry/package.json').version")"
commit="${SHIP_COMMIT:-${GITHUB_SHA:-$(git -C "$root" rev-parse HEAD)}}"
sha7="${commit:0:7}"
entry="coder-harness-node-addon-system-$native_version.tgz"

for d in npm npm-vendor native-entry; do [ -d "$pack/$d" ] || die "missing $pack/$d"; done
[ -f "$pack/npm/coder-harness-dsh-$version.tgz" ] || die "no coder-harness-dsh-$version.tgz in $pack/npm"
[ -f "$pack/native-entry/$entry" ] || die "no $entry in $pack/native-entry"

bundle="$out/bundle"
rm -rf "$bundle"; mkdir -p "$bundle/npm-native"
cp -R "$pack/npm" "$pack/npm-vendor" "$bundle/"
for arch in x64 arm64; do
  f="$(find "$native" -name "coder-harness-node-addon-system-linux-$arch-$native_version.tgz" | head -n1)"
  [ -n "$f" ] || die "no linux-$arch native tarball for $native_version under $native"
  cp "$f" "$bundle/npm-native/"
done
cp "$pack/native-entry/$entry" "$bundle/npm-native/"
# Platform packages first, the entry last, so an entry never points ahead of its binaries.
( cd "$bundle/npm-native"
  for f in *.tgz; do [ "$f" = "$entry" ] || echo "$f"; done > publish-order.txt
  echo "$entry" >> publish-order.txt )
cp "$here/make-package.mjs" "$bundle/make-package.mjs"
printf 'cdh %s\nsource commit %s\nnative %s (linux-arm64, linux-x64)\nbuilt %s\n' \
  "$version" "$commit" "$native_version" "$(date -u +%FT%TZ)" > "$bundle/VERSION"

name="cdh-web-$version-$sha7.tar.gz"
rm -f "$out"/cdh-web-*.tar.gz "$out"/cdh-web-*.tar.gz.sha256
# macOS tar would otherwise add AppleDouble ._ files and xattr headers that Linux tar rejects or misreads.
COPYFILE_DISABLE=1 tar --no-xattrs -C "$bundle" -czf "$out/$name" .
if command -v sha256sum >/dev/null; then sum=(sha256sum); else sum=(shasum -a 256); fi
( cd "$out" && "${sum[@]}" "$name" > "$name.sha256" )

count() { local n=0 f; for f in "$1"/*.tgz; do [ -e "$f" ] && n=$((n + 1)); done; echo "$n"; }
echo "assembled $name: $(count "$bundle/npm") dsh, $(count "$bundle/npm-vendor") vendor, $(count "$bundle/npm-native") native"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  { echo "version=$version"; echo "sha7=$sha7"; echo "commit=$commit"; echo "asset=$name"; } >> "$GITHUB_OUTPUT"
fi
