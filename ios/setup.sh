#!/bin/sh
# Prepares the Xcode project: puts TonePair.html and core.js in the apps and generates TonePair.xcodeproj with XcodeGen.
# The page comes from ../dist (after `npm run build`), else from the latest GitHub release.
# Your signing values live in ios/local.env (not in git), so running this again keeps them:
#   TONEPAIR_BUNDLE_ID=nl.yourname.tonepair   unique per Apple account
#   TONEPAIR_TEAM=ABCDE12345                   your team ID (Xcode fills it in after you pick a team, see README)
#   TONEPAIR_ICLOUD=YES                        iCloud sync, when the App ID has iCloud (README; not with a free Apple ID)
set -eu
cd "$(dirname "$0")"

if [ -f local.env ]; then
  . ./local.env
fi
# The default ID keeps the project's first name: with another one iOS sees a new app, without the saved tones.
# A local.env from before the rename still counts, for the same reason.
export TONEPAIR_BUNDLE_ID="${TONEPAIR_BUNDLE_ID:-${TONEMATCH_BUNDLE_ID:-io.github.tonematch.app}}"
export TONEPAIR_TEAM="${TONEPAIR_TEAM:-${TONEMATCH_TEAM:-}}"
export TONEPAIR_ICLOUD="${TONEPAIR_ICLOUD:-NO}"

page=TonePairWeb/Resources/TonePair.html
if [ -f ../dist/TonePair.html ]; then
  cp ../dist/TonePair.html "$page"
  echo "page: ../dist/TonePair.html"
else
  curl -fsSL -o "$page" https://github.com/DonnyWeijers/TonePair/releases/latest/download/TonePair.html
  echo "page: latest release"
fi

core=TonePair/Resources/core.js
[ -f ../dist/core.js ] || (cd .. && npm run build:app) # `npm run build:app`: the logic of the native app
cp ../dist/core.js "$core"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "XcodeGen is missing: brew install xcodegen" >&2
  exit 1
fi
xcodegen generate
echo "bundle id: $TONEPAIR_BUNDLE_ID, team: ${TONEPAIR_TEAM:-none (pick one in Xcode)}"
echo "iCloud sync: $TONEPAIR_ICLOUD"
echo "Open ios/TonePair.xcodeproj in Xcode: scheme TonePairWebSideload for the FX100, TonePairWeb for the App Store. TonePair and TonePairSideload are 2.0."
