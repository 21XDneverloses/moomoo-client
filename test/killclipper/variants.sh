#!/bin/sh
# Which capture path keeps the frames on the graphics card (format NV12, not I420), and what each costs.
cd "$(dirname "$0")/../.."
for v in "" "--video-capture-use-gpu-memory-buffer" "--video-capture-use-gpu-memory-buffer --enable-gpu-memory-buffer-video-frames --enable-gpu-memory-buffer-compositor-resources" "KC_TAB" "KC_TAB --video-capture-use-gpu-memory-buffer"; do
  tab=0; f="$v"; case "$v" in KC_TAB*) tab=1; f="${v#KC_TAB}";; esac
  echo "== variant: ${v:-plain}"
  # shellcheck disable=SC2086
  KC_QUICK=1 KC_TAB=$tab npx electron $f test/killclipper/spike.js 2>&1 | grep '^KC {"run"'
done
