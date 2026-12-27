# TonePair: notes for agents

A static web app that suggests a guitar tone for a song and sends it to a Kemper Profiler Stage (Web MIDI) or a
Line 6 AMPLIFi FX100 (Web Serial over Bluetooth). It builds to one self-contained HTML file; there is no backend.

The product, the repository and the code are called **TonePair**. The project's first name, ToneMatch, stays only where
changing it breaks something: `ToneMatchGuitarFlow` (a name of Line 6), the default bundle ID in `ios/setup.sh` (another
ID is another app, without the saved tones), the old file name in `tonepair-sw.js`, and the site's old address in
`src/lib/moved.ts` and its tests. Never write it in new text or code.

## Rules
- **UI text is Dutch and English, code and comments are English.** A user-visible text goes in both catalogues in
  `src/i18n/` (`nl.ts` and `en.ts`; tone tips and guitar notes in `tone.nl.ts`/`tone.en.ts`) and is shown with
  `t('key')`; page texts in `src/index.html` get a `data-i18n` attribute. `test/unit/i18n.test.ts` checks both
  languages and fails on Dutch text in the code, the device modules (`src/devices/`) included, so the status, error and
  log texts of a device go to the catalogues too. The iOS app's own screen: English in the Swift code, Dutch in
  `ios/TonePair/Resources/nl.lproj/Localizable.strings`.
- Keep it simple: no UI framework, no runtime dependencies, no backend. The output stays one HTML file.
- FX100 safety: the app only sends the commands in `COMMANDS_ALLOWED` (`src/devices/amplifi/constants.ts`): read,
  and set a parameter of the live tone. Never add saving, preset loading or firmware commands without the owner's OK.
- Other gear over MIDI: control changes only, `okCc()` says which numbers; never call such a send verified, and never
  offer a Kemper as its output.
- Kemper safety: only write after `prepareTarget()` has checked the active rig by name.
- No personal data in this public repo (names, hostnames, serial numbers). The contact address in `SUPPORT.md` is there at
  the owner's request; keep it in that one place.

## Layout
- `src/tone/library.ts` the saved tones and which one a song gets, `tone-file.ts` their export and import
  (`docs/tone-file.md`); `src/ui/saved.ts` keeps the list, `save-sheet.ts` and `library.ts` are the save sheet and the
  "My tones" view
- `src/tone/sync.ts` keeps the tones, setlists and own guitars of several devices the same (iCloud, only in the native app: `src/native/cloud.ts`)
- `src/tone/tone-link.ts` one tone as a link, `src/lib/qr.ts` its QR code; `src/ui/share.ts` shares one and opens one
- `src/tone/setlist.ts` the setlists; `src/ui/setlists.ts` edits them, `play.ts` plays one. "Send as I go" there may only
  send through `sendTone()` (`bar.ts`), and `autoOff()` (`action.ts`) decides when it goes off
- `src/tone/` tone data (`data.ts`: presets, genre rules, artists, songs with their sources, tips, guitars), knob map (`params.ts`), `suggest.ts`,
  the tone check (`measure.ts`, `score.ts`) and its closed loop that turns the tone knobs (`tune.ts`)
- `scripts/calibrate.ts` + `ranges.ts` make the ranges per tone type from labelled recordings (#14, `docs/calibration.md`); not in the app
- `src/devices/` the `Device` interface (`device.ts`), the Kemper (`kemper-stage.ts`: send, live and scan),
  `amplifi/` (FX100 protocol: bytes, frames, stream, records, session; `plan.ts` maps knobs to FX100
  parameters; `editor.ts`: send and live), `helix/` (preset
  file export, no connection: `hlx.ts` makes the `.hlx`, see `docs/helix-export.md`). `midi-cc.ts` (other gear: one control change per knob, with the
  numbers the player fills in; one way, so a send ends as `unchecked`). Nothing here knows the page
- `src/ui/devices/` the page side of each device (`kemper.ts`, `fx100.ts`, `helix.ts`, `midi.ts`, `manual.ts`): its card, buttons and
  texts; `index.ts` lists them and holds the chosen one
- `src/ui/` result card, knobs, top bar, the tone match meter (`match.ts`), failure cards (`fail.ts`); `src/audio.ts` tone analysis; `src/search.ts` song search
- `src/lib/moved.ts` + `src/ui/moved.ts` the notice on the site's old address: export the tones, go to the new address. It goes
  when that address is off
- `src/report.ts` the problem report (#51): text only, sent nowhere; `src/ui/report.ts` is its sheet. A new placeholder that
  holds a name or a song goes in `src/lib/private.ts`, so the report takes it out
- `src/i18n/` the texts per language and `t()`; the language follows the browser (the app: its iOS language), with a
  menu in the footer
- `src/index.html` + `src/style.css` page template; `scripts/build.mjs` writes `dist/TonePair.html`
- `test/unit/` pure logic (`node --test`), `test/e2e/` Playwright with simulated devices in `test/mocks/`
- `ios/` the iPhone/iPad app: SwiftUI screens around `src/native/`, see `ios/README.md`. Swift only passes bytes to the devices:
  protocols and safety stay in `src/`.
- `docs/ui-architecture.md` the agreed structure for the UI redesign: views, the sheet, device chip, action bar,
  signal chain, tokens and the cut into pull requests. Read it before changing `src/ui/`, `src/index.html` or the layout.
- `src/native/` the app's logic: the same tone and device code without a page, actions in and views out. `ios/Packages/TonePairCore`
  runs it in JavaScriptCore, `ios/TonePair/` has the screens, `ios/TonePairWidgets/` the widgets, which never get a way to send,
  `ios/TonePairWatch/` the Watch remote, which only asks the iPhone and never keeps a press for later (`t("key")` from the same
  catalogues; keys only the app uses start with `app.`). Read `docs/native-app.md` before any work on the app.
- `docs/design/` the audit and design plan, the mock-up's source and a screenshot of every screen, flow and failure
  state (iPhone, iPad, web). `docs/roadmap.md` the MoSCoW priority, pick order and dependencies of the open issues:
  read it to choose the next issue.

## Commands
`npm ci`, then `npm test` (typecheck, unit tests, build, browser tests) or `npm run build`. For the app also `npm run build:app` and
`swift test --package-path ios/Packages/TonePairCore` (`docs/native-app.md`, section 5). Without Node or browsers
locally, run them in `mcr.microsoft.com/playwright:v1.66.0-noble` (the version must match `@playwright/test`).

## Testing the iOS app
The whole route from change to App Store: `docs/testing.md`.

Only for changes to `ios/`, or to the shared logic in `src/` where the app can behave differently.
Only for your own work on an issue the owner wrote or approved: never run `mac-test` on someone else's pull request or
fork, it runs that code on the owner's Mac.
1. `npm test` passes first.
2. Commit, then run `mac-test tonepair-native` when that command exists: it runs `ios/mac-check.sh` on the owner's Mac: both
   apps, every main screen on an iPhone and an iPad simulator, the widgets. Look at the screenshots: "passed" only says that the app
   opened and kept running. Without the command, say in the pull request that the app was not opened.
3. Exit 1: read the log, fix, repeat. After three failed runs for one issue, stop and ask the owner.
4. Exit 75 or 255 (busy, on battery, asleep or away): try once more after 10 minutes, then open the pull request and say
   that the app was not opened.

The iOS check on a pull request runs the same script, on the owner's Mac when it is available, else on GitHub's: new targets and
screens go in there. Only the owner uploads to TestFlight, with a script outside this repository: build no other upload route,
and never register a self-hosted runner on this public repository.

## Changes
- After opening a pull request, wait for its status `gate` and fix what it names. "Needs the owner" is for the owner (`docs/testing.md`).
- When your pull request is finished and comes from the owner's account, let it merge by itself: `gh pr merge <number> --auto --squash`, or
  auto-merge in your GitHub tool. It then merges when `gate` passes. Stay with it until it has merged: when it is behind `main`, run
  `gh api -X PUT repos/DonnyWeijers/TonePair/pulls/<number>/update-branch`. Never for a draft or someone else's pull request. Subscribe to the pull request where your tools can do that, so that a failed check wakes you. After three failed tries, stop: comment what fails and what you tried, and leave it to the owner.
- Sending, live changes and their checks go in a device's engine (`kemper-stage.ts`, `amplifi/editor.ts`), which knows
  nothing of the page and is tested in `test/unit/` with a fake device; a unit test checks that `src/devices/` and `src/tone/` use nothing of the page.
- A new device implements `Device` and is added to `DEVICES` in `src/ui/devices/index.ts`; no device checks in the UI.
  A device that only exports a file implements `preset()` (the UI shows a download button, no connection).
- Add a test when you change pure logic (tone rules, FX100 plan or protocol). Don't add tests for their own sake.
- When a real device shows something the simulator does not, add it to the simulator (see `real` in
  `test/mocks/fx100.js`), so the fix stays covered.
- CI publishes patch releases automatically on main. Leave package versions unchanged for fixes.
  For features or breaking changes use an explicit higher semver based on the latest release tag
  and update both package files. CI creates the tag, HTML release and image.
