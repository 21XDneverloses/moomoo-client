#!/bin/sh
# Dev UI test (hidden window, its own data folder, never the one you play with):
#   scripts/ui-test.sh <out-dir> ['{"zoom":125}']      MMC_GPU_BACKEND=gl to try another backend
set -e
cd "$(dirname "$0")/.."
OUT=${1:?out dir}; mkdir -p "$OUT"
D=$(mktemp -d "${TMPDIR:-/tmp}/mmc-ui.XXXXXX")
printf "%s" "${2:-}" | node -e 'const c=JSON.parse(require("fs").readFileSync(0,"utf8")||"{}");require("fs").writeFileSync(process.argv[1]+"/config.json",JSON.stringify(Object.assign({configVersion:5,showLauncher:false,autoUpdate:false,statsBox:true},c)))' "$D"
MMC_USER_DATA="$D" MMC_UI_TEST="$OUT" npx electron . >/dev/null 2>&1 || true
cat "$OUT/result.json"
