#!/bin/sh
# Turn a beta into the stable version everyone updates to (only after the
# owner approves it):  scripts/promote.sh 1.0.8
set -e
V=${1:?version}
for R in 21XDneverloses/moomoo-client 21XDneverloses/moomoo-client-releases; do
  gh release edit "v$V" -R "$R" --prerelease=false --latest --title "MooMoo Client $V"
done
echo "v$V is now the stable version."
