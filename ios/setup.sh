#!/bin/sh
# Prepares the Xcode project: puts ToneMatch.html in the app and generates ToneMatch.xcodeproj with XcodeGen.
# The page comes from ../dist (after `npm run build`), else from the latest GitHub release.
# Your signing values live in ios/local.env (not in git), so running this again keeps them:
#   TONEMATCH_BUNDLE_ID=nl.yourname.tonematch   unique per Apple account
#   TONEMATCH_TEAM=ABCDE12345                   your team ID (Xcode fills it in after you pick a team, see README)
set -eu
cd "$(dirname "$0")"

if [ -f local.env ]; then
  . ./local.env
fi
export TONEMATCH_BUNDLE_ID="${TONEMATCH_BUNDLE_ID:-io.github.tonematch.app}"
export TONEMATCH_TEAM="${TONEMATCH_TEAM:-}"

page=ToneMatch/Resources/ToneMatch.html
if [ -f ../dist/ToneMatch.html ]; then
  cp ../dist/ToneMatch.html "$page"
  echo "page: ../dist/ToneMatch.html"
else
  curl -fsSL -o "$page" https://github.com/DonnyWeijers/tonematch/releases/latest/download/ToneMatch.html
  echo "page: latest release"
fi

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "XcodeGen is missing: brew install xcodegen" >&2
  exit 1
fi
xcodegen generate
echo "bundle id: $TONEMATCH_BUNDLE_ID, team: ${TONEMATCH_TEAM:-none (pick one in Xcode)}"
echo "Open ios/ToneMatch.xcodeproj in Xcode: scheme ToneMatchSideload for the FX100, ToneMatch for the App Store."
