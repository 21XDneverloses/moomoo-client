#!/bin/sh
# Build and publish the version in package.json, and keep only the newest.
#   scripts/release.sh "release notes"
# 1. builds Mac (arm64 + Intel) and Windows x64, writes latest-portable.yml
# 2. publishes vX.Y.Z to the private repo and to the public downloads repo
#    (the public one is what installed clients update from)
# 3. with PRUNE=1: deletes the previous release on both repos (git tags stay)
# 4. refreshes ~/Games/MooMoo Client Release with only the new files (the old
#    ones go to the Trash)
# Never touches anyone's settings: those live in the app's userData folder.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
NOTES=${1:-"MooMoo Client $V"}
PRIVATE=21XDneverloses/moomoo-client
PUBLIC=21XDneverloses/moomoo-client-releases
REL="$HOME/Games/MooMoo Client Release"

npx electron-builder --mac --win --publish never
node scripts/portable-yml.js

D=dist
WIN="$D/MooMoo-Client-Setup-$V.exe $D/MooMoo-Client-Setup-$V.exe.blockmap $D/MooMoo-Client-$V-portable.exe $D/MooMoo-Client-$V-win.zip"
MAC="$D/MooMoo-Client-$V-arm64.dmg $D/MooMoo-Client-$V-x64.dmg $D/MooMoo-Client-$V-arm64-mac.zip $D/MooMoo-Client-$V-arm64-mac.zip.blockmap $D/MooMoo-Client-$V-x64-mac.zip $D/MooMoo-Client-$V-x64-mac.zip.blockmap"
META="$D/latest.yml $D/latest-mac.yml $D/latest-portable.yml"

PREV_PRIVATE=$(gh release list -R $PRIVATE --limit 1 --json tagName -q '.[0].tagName' || true)
PREV_PUBLIC=$(gh release list -R $PUBLIC --limit 1 --json tagName -q '.[0].tagName' || true)

# shellcheck disable=SC2086
gh release create "v$V" -R $PRIVATE --title "MooMoo Client $V" --notes "$NOTES" $WIN $MAC "$REL/open-in-moomoo-client.user.js" "$REL/READ ME FIRST.txt"
# shellcheck disable=SC2086
gh release create "v$V" -R $PUBLIC --title "MooMoo Client $V" --notes "$NOTES" $WIN $MAC $META

if [ "$PRUNE" = 1 ]; then
  [ -n "$PREV_PRIVATE" ] && [ "$PREV_PRIVATE" != "v$V" ] && gh release delete "$PREV_PRIVATE" -R $PRIVATE --yes
  [ -n "$PREV_PUBLIC" ] && [ "$PREV_PUBLIC" != "v$V" ] && gh release delete "$PREV_PUBLIC" -R $PUBLIC --yes
fi

# Local release folder: only the newest build files.
for f in "$REL"/MooMoo*; do
  case "$f" in *"$V"*) ;; *) [ -e "$f" ] && osascript -e "tell application \"Finder\" to delete POSIX file \"$f\"" >/dev/null ;; esac
done
for f in MooMoo-Client-Setup-$V.exe MooMoo-Client-$V-portable.exe MooMoo-Client-$V-win.zip MooMoo-Client-$V-arm64.dmg MooMoo-Client-$V-x64.dmg; do
  [ -e "$REL/$f" ] || ln "$D/$f" "$REL/$f"
done
rm -f "$REL/MooMoo Client source.zip"; git archive --format=zip -o "$REL/MooMoo Client source.zip" HEAD
echo "Released v$V"
