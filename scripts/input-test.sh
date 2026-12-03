#!/bin/sh
# Dev stress test (hidden window, its own data folder, default settings):
#   scripts/input-test.sh [out.json]       MMC_INPUT_HZ=2000 by default
# Extra settings can be passed as JSON in MMC_TEST_CONFIG, e.g. '{"batchMouse":false}'.
set -e
cd "$(dirname "$0")/.."
D=$(mktemp -d "${TMPDIR:-/tmp}/mmc-test.XXXXXX")
printf "%s" "${MMC_TEST_CONFIG:-}" | node -e 'const c=JSON.parse(require("fs").readFileSync(0,"utf8")||"{}");require("fs").writeFileSync(process.argv[1]+"/config.json",JSON.stringify(Object.assign({configVersion:5},c)))' "$D"
MMC_USER_DATA="$D" MMC_INPUT_TEST=1 MMC_INPUT_TEST_OUT="${1:-$D/input-test.json}" npx electron . 2>&1 | grep -v "^\[" | tail -n 200 >/dev/null
cat "${1:-$D/input-test.json}"
