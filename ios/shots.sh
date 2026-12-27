#!/bin/bash
# Opens a debug simulator build of the native app on every main screen and saves a screenshot of each.
# Usage: ios/shots.sh <path to .app> <folder> ; SCREENS="tone sent nl" for these only, `nl` is the tone in Dutch, `large-play` a screen with the largest text ; the device is an iPhone 17 and an iPad (A16), or the last of each in the list.
set -euo pipefail
app=$1
out=$2
bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
mkdir -p "$out"
stop() { # simulator, kind: the app has to be running still
  local running
  running=$(xcrun simctl spawn "$1" launchctl list)
  xcrun simctl shutdown "$1"
  grep -qE "^[0-9]+.*UIKitApplication:$bundle" <<< "$running" || { echo "$2: the app stopped" >&2; return 1; }
}
one() {
  local kind=$1 devices udid
  devices=$(xcrun simctl list devices available | grep -E "^ +$kind ") || { echo "No $kind simulator" >&2; return 1; }
  udid=$({ grep -E "^ +$kind (17|\(A16\)) \(" <<< "$devices" || echo "$devices"; } | tail -1 |
    grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}')
  xcrun simctl bootstatus "$udid" -b > /dev/null
  xcrun simctl install "$udid" "$app"
  shot() { # name, screen, seconds, more arguments
    local name=$1 screen=$2 wait=$3
    shift 3
    xcrun simctl launch --terminate-running-process "$udid" "$bundle" -screen "$screen" "$@" > /dev/null
    sleep "$wait"
    xcrun simctl io "$udid" screenshot --type=jpeg "$out/$kind-$name.jpg" 2> /dev/null
  }
  xcrun simctl ui "$udid" appearance dark
  shot first first "${SMOKE_WAIT:-15}"
  for screen in ${SCREENS:-find music tone device connected guitar save sent checknew check checkgraph more icloud icloud-join tones setlist play widgets widgets-more}; do
    case $screen in connected | sent | widgets*) wait=9 ;; check | checkgraph | large-check | large-checkgraph) wait=25 ;; *) wait=5 ;; esac
    case $screen in
      nl) shot nl tone 5 -AppleLanguages '(nl)' -AppleLocale nl_NL ;;
      large-*)
        xcrun simctl ui "$udid" content_size accessibility-extra-large
        shot "$screen" "${screen#large-}" "$wait"
        xcrun simctl ui "$udid" content_size large
        ;;
      *) shot "$screen" "$screen" "$wait" ;;
    esac
  done
  if [[ -n "${SCREENS:-}" ]]; then
    stop "$udid" "$kind"
    return
  fi
  # what the control of Control Centre opens: listening, and the way to Settings without the microphone
  xcrun simctl privacy "$udid" grant microphone "$bundle"
  shot hear hear 4
  xcrun simctl privacy "$udid" revoke microphone "$bundle"
  shot hear-denied hear 5
  xcrun simctl privacy "$udid" reset microphone "$bundle"
  xcrun simctl ui "$udid" appearance light
  shot light-nl tone 5 -AppleLanguages '(nl)' -AppleLocale nl_NL
  shot light-tones tones 5
  shot light-nl-widgets widgets 9 -AppleLanguages '(nl)' -AppleLocale nl_NL
  shot light-nl-widgets-more widgets-more 9 -AppleLanguages '(nl)' -AppleLocale nl_NL
  xcrun simctl ui "$udid" content_size accessibility-extra-large
  shot large-tone tone 5
  shot large-play play 5
  shot large-check check 25
  shot large-checkgraph checkgraph 25
  shot large-problem problem 5
  xcrun simctl ui "$udid" content_size large
  stop "$udid" "$kind"
}
one iPhone & phone=$!
one iPad & pad=$!
wait $phone
wait $pad
