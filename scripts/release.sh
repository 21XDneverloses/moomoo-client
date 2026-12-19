#!/bin/sh
# Build and publish the version in package.json, and keep only the newest.
#   scripts/release.sh "release notes"
#   STABLE=1 scripts/release.sh "notes"   publishes straight to the stable
#   channel (a full release, marked Latest) - only when the owner asks for it.
# 1. builds Mac (arm64 + Intel) and Windows x64, writes latest-portable.yml
# 2. publishes vX.Y.Z as a BETA (GitHub prerelease) to the private repo and the
#    public downloads repo. Normal installs only update to full releases, so
#    nobody gets it until it is promoted with scripts/promote.sh (only after
#    the owner approves). Only a client with the Beta channel on sees betas.
# 3. every version stays on GitHub (the launcher's version picker uses them)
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

# koffi (Windows 1 ms timers, see setWinTimer in src/main.js) needs its
# Windows binary package, which npm skips on a Mac: fetch it for the build.
KV=$(node -p "require('./node_modules/koffi/package.json').version")
if [ ! -f node_modules/@koromix/koffi-win32-x64/package.json ] || [ "$(node -p "require('./node_modules/@koromix/koffi-win32-x64/package.json').version")" != "$KV" ]; then
  T=$(mktemp -d)
  (cd "$T" && npm pack "@koromix/koffi-win32-x64@$KV" >/dev/null)
  rm -rf node_modules/@koromix/koffi-win32-x64 && mkdir -p node_modules/@koromix/koffi-win32-x64
  tar xzf "$T"/koromix-koffi-win32-x64-*.tgz -C node_modules/@koromix/koffi-win32-x64 --strip-components=1
  rm -rf "$T"
fi
test -f node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node || { echo "koffi Windows binary missing"; exit 1; }

[ "$SKIP_BUILD" = 1 ] || npx electron-builder --mac --win --publish never
node scripts/portable-yml.js

D=dist
WIN="$D/MooMoo-Client-Setup-$V.exe $D/MooMoo-Client-Setup-$V.exe.blockmap $D/MooMoo-Client-$V-portable.exe $D/MooMoo-Client-$V-win.zip"
MAC="$D/MooMoo-Client-$V-arm64.dmg $D/MooMoo-Client-$V-x64.dmg $D/MooMoo-Client-$V-arm64-mac.zip $D/MooMoo-Client-$V-arm64-mac.zip.blockmap $D/MooMoo-Client-$V-x64-mac.zip $D/MooMoo-Client-$V-x64-mac.zip.blockmap"
META="$D/latest.yml $D/latest-mac.yml $D/latest-portable.yml"


# Create each release first, then upload (with retries: a dropped upload can
# leave a half asset behind, which --clobber replaces).
if [ "$STABLE" = 1 ]; then KIND="--latest"; TITLE="MooMoo Client $V"; else KIND="--prerelease"; TITLE="MooMoo Client $V (beta)"; fi
publish() {
  repo=$1; shift
  gh release view "v$V" -R "$repo" >/dev/null 2>&1 || gh release create "v$V" -R "$repo" $KIND --title "$TITLE" --notes "$NOTES"
  for try in 1 2 3; do
    gh release upload "v$V" -R "$repo" --clobber "$@" && return 0
    echo "upload failed, retrying ($try)"; sleep 5
  done
  return 1
}
# shellcheck disable=SC2086
publish $PRIVATE $WIN $MAC "$REL/open-in-moomoo-client.user.js" "$REL/READ ME FIRST.txt"
# shellcheck disable=SC2086
publish $PUBLIC $WIN $MAC $META

# Local release folder: only the newest build files.
for f in "$REL"/MooMoo*; do
  case "$f" in *"$V"*) ;; *) [ -e "$f" ] && osascript -e "tell application \"Finder\" to delete POSIX file \"$f\"" >/dev/null ;; esac
done
for f in MooMoo-Client-Setup-$V.exe MooMoo-Client-$V-portable.exe MooMoo-Client-$V-win.zip MooMoo-Client-$V-arm64.dmg MooMoo-Client-$V-x64.dmg; do
  [ -e "$REL/$f" ] || ln "$D/$f" "$REL/$f"
done
rm -f "$REL/MooMoo Client source.zip"; git archive --format=zip -o "$REL/MooMoo Client source.zip" HEAD
if [ "$STABLE" = 1 ]; then echo "Released v$V as the stable version."
else echo "Released v$V as a beta (prerelease). Promote with: scripts/promote.sh $V"; fi
