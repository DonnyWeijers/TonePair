#!/bin/sh
# Prepares the Xcode project: puts ToneMatch.html in the app and generates ToneMatch.xcodeproj with XcodeGen.
# The page comes from ../dist (after `npm run build`), else from the latest GitHub release.
set -eu
cd "$(dirname "$0")"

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
echo "Open ios/ToneMatch.xcodeproj in Xcode."
