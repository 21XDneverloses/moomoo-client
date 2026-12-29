#!/bin/bash
# A Windows test version with its own data folder, as a zip. Made on Linux or a Mac; publishes nothing.
#   scripts/test-build.sh <folder name> <out dir>
set -e
cd "$(dirname "$0")/.."
NAME=${1:-MooMoo Test}; OUT=${2:-dist}; V=$(node -p "require('./package.json').version")
KV=$(node -p "require('./node_modules/koffi/package.json').version")
if [ ! -f node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node ]; then
  T=$(mktemp -d); (cd "$T" && npm pack "@koromix/koffi-win32-x64@$KV" >/dev/null 2>&1)
  mkdir -p node_modules/@koromix/koffi-win32-x64; tar xzf "$T"/koromix-koffi-win32-x64-*.tgz -C node_modules/@koromix/koffi-win32-x64 --strip-components=1; rm -rf "$T"
fi
rm -rf dist/win-unpacked; npx electron-builder --win dir --publish never
S=$(mktemp -d); mkdir "$S/$NAME"; mv dist/win-unpacked "$S/$NAME/app"; cp scripts/test-build/* "$S/$NAME/"; mv "$S/$NAME/prep.js" "$S/$NAME/app/prep.js"
mkdir -p "$OUT"; Z="$(cd "$OUT" && pwd)/${NAME// /-}-$V-windows.zip"; rm -f "$Z"; (cd "$S" && zip -q -r -1 "$Z" "$NAME"); rm -rf "$S"; ls -l "$Z"
