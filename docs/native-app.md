# The native app (TonePair 2.0)

The agreed structure for rebuilding the iPhone and iPad app in Swift and SwiftUI (tracking issue #148). The app of
today, the page in a web view (`ios/TonePairWeb/`), ships as 1.x and keeps building until the last step replaces it. The
website does not change and stays the reference for tone logic and device behaviour. This note describes what to
build, not what exists.

## 1. What stays fixed

- **The safety rules of `AGENTS.md` hold in Swift word for word.** The FX100 code sends only the commands in
  `COMMANDS_ALLOWED`; the Kemper code writes only after `prepareTarget()` has checked the active rig by name. A port
  keeps every guard, order and timing of the TypeScript engine it ports. Where the mock-up and the engine disagree, the
  engine wins.
- **The website is the reference.** Tone data and texts have one source, the TypeScript files. Logic is written twice
  and held together by shared vectors (section 4).
- **The App Store app never links ExternalAccessory** and declares no accessory protocol (#17). The FX100 link exists
  only in the sideload app, as today.
- Same bundle identifier, so 2.0 installs over 1.x. Version 2.0.0, iOS 18 or newer (people on 16 and 17 keep 1.x), Swift 6 language mode.
- No third-party Swift package, no backend, no account, no tracking. The privacy manifest stays true.
- UI text is Dutch and English from the catalogues in `src/i18n/`; code and comments are English.

## 2. Layout

```
ios/
  Packages/ToneCore/          Swift package. Foundation only: no UIKit, SwiftUI, CoreMIDI, AVFoundation.
    Sources/ToneCore/
      Generated/              tone data and both text catalogues as JSON (written by scripts/native-export.mjs)
      Text/                   t(), fill(), the language
      Tone/                   params, suggest, amps, guitars, chain, part, rigs, library, setlist, tone file,
                              measure, score, tune
      Search/                 song search, MusicBrainz (the network behind a protocol)
      Devices/                Device, Kemper engine, FX100 (bytes ... editor, plan), Helix export, manual
      Simulators/             the simulated Stage (also the app's demo) and the simulated FX100
      Store/                  the app's own data, and the import from the web view's storage
      Models/                 the state of each screen: what is shown, what is locked, what a tap does
    Tests/ToneCoreTests/      replays test/vectors/*.json, plus tests of its own
  TonePair/                   the app: SwiftUI views and the parts only iOS has
    App/ Views/ Controls/     thin views over ToneCore's models; Dial, chain strip, meter
    Platform/                 CoreMIDI transport, ExternalAccessory transport (FX100 only), AVAudioEngine input,
                              ShazamKit, App Intents, MetricKit, the one-time read of the web view's storage
  TonePairWeb/                the 1.x app. Untouched until the switch.
scripts/native-export.mjs     writes Generated/ and test/vectors/ from the TypeScript sources
test/vectors/                 what the TypeScript code answers; both test suites check against it
```

- **ToneCore compiles and tests on Linux.** That is the rule that keeps logic out of the views, and it gives the
  cloud a seconds-long loop: `swift test --package-path ios/Packages/ToneCore`. A type that needs an Apple framework
  goes behind a protocol in ToneCore and gets its implementation in `ios/TonePair/Platform/`.
- **Screens are thin.** What a screen shows and allows lives in an `@Observable` model in `ToneCore/Models`
  (Observation is part of Swift, also on Linux). The rule "everything that changes the tone is locked during a send"
  is a model property with a test, not a view modifier.
- **Three seams**, each a protocol with a fake for tests:
  `MIDITransport` (ports, send, receive, port changes), `ByteTransport` (open, write, read, closed) and `Clock`
  (sleep and now, so a timeout test takes no time). Engines are actors; one send at a time.
- **Targets** in `ios/project.yml`: `TonePair` (App Store) and `TonePairSideload` (condition `FX100`, the accessory
  protocol key) next to `TonePairWeb` and `TonePairWebSideload`. The iOS workflow builds all four until the switch.

## 3. One source for data and texts

`scripts/native-export.mjs` imports the TypeScript modules and writes, with stable key order:

- `tone.json`: tone types, genre rules, presets, artists, songs (each pattern as its source and flags), guitars, amps,
  the knob map and groups, effect types, the FX100 plan tables and models.
- `texts.nl.json`, `texts.en.json`: both catalogues and the tone texts, keys unchanged. Swift's `t("key", [..])`
  fills `{name}` the way `fill()` does. A text only the app needs still goes in the catalogues.
- The generated files are committed, so the package builds without Node. `test/unit/native-export.test.ts` fails
  when they are stale; the message names the command to run.
- Every exported pattern must compile in Swift and match the same inputs: a vector lists each pattern with strings
  that must and must not match.

`InfoPlist.strings` and `AppShortcuts.strings` stay native files, as iOS requires.

## 4. Vectors: how two implementations stay one

A vector is a JSON file with inputs and what the TypeScript code answered. The same script writes them; the node test
above fails when they are stale, and the Swift tests replay them.

| Vector | Input | Must be equal |
|---|---|---|
| `suggest` | every song of `reference-songs.json`, each `SONGS` and artist entry, a spread of genre tags, × guitar × device | tone type, every value, the note id, the gear |
| `search` | recorded iTunes and MusicBrainz answers | the result list, the normalised titles, the genre tags |
| `kemper` | a script per case for the simulated Stage: send, read-back, wrong rig, no answer, unplug, scan, live edits | every byte written, in order, and the end state and status key |
| `fx100` | the same for the simulated FX100, with its `real` quirks | every frame written, in order, and the end state |
| `plan`, `helix`, `tonefile` | settings; tones and setlists | FX100 parameter values; the `.hlx` text; export and import, refusals included |
| `storage` | storage of the 1.x page, older shapes included | the app's data after the import |
| `audio` | the sample buffers of `test/unit/audio-fixtures.ts` | spectrum bands, the measurement, the score, each step of the tuning loop (to 1e-6) |

Rules:
- A change to tone logic, device code, the tone file or stored shapes changes TypeScript, the vectors and Swift in one
  pull request. CI fails otherwise, because one of the two suites no longer matches the vectors.
- Timing is not in a vector. Both engines take their delays from named constants; a Swift test checks the constants
  against the exported values.
- Swift's own tests cover what has no TypeScript twin: the transports' framing, the models, the storage files.

## 5. Data

- The app's data are JSON files in Application Support, written atomically through a `Store` protocol (in memory in
  tests): `tones.json`, `setlists.json`, `settings.json` (device, guitar, own guitars and amps, Kemper settings and
  scanned rigs, recent songs, choices per song, first run). Not `UserDefaults`.
- The shapes are the page's shapes, so the tone file (`docs/tone-file.md`) reads and writes without conversion.
- **Import from 1.x**, once, on the first start of 2.0:
  1. `Platform/WebStorageReader` loads a small bundled HTML file with `loadFileURL` in a hidden `WKWebView` on the
     default data store, evaluates `JSON.stringify(localStorage)` and lets the web view go.
  2. `ToneCore.importWebStorage(_:)` turns the keys into the app's files. It accepts everything `src/ui/saved.ts`
     accepts today, the `artists` key from before saved tones included, and drops what it cannot read without failing.
  3. The app reads its files back, then sets `importedFromWeb` in `settings.json`. Until then every start tries again.
  4. Nothing is deleted from the web view's storage.
  The demo's settings live in session storage and are not imported.
- The language follows iOS (per-app setting); the page's `lang` key is ignored.

## 6. Screens

The boards in `docs/design/` are the design. The page "Native Swift app" of the mock-up shows the four changes:

| Web view of today | Native |
|---|---|
| `home` with tiles for My tones and Setlists | `TabView`: Find, My tones, Setlists. `.sidebarAdaptable` gives the iPad its sidebar |
| `tone`, `match`, `set`, `setlist` views with their own Back | pushed on the tab's `NavigationStack`; the tab bar hides, the action bar is a bottom safe-area inset |
| the sheet (`src/ui/sheet.ts`) | `.sheet` with detents. The connection sheet of today (`ConnectionView.swift`) moves over |
| `⋯` menus in lists | swipe actions and a context menu with the same entries; `.onMove` to reorder a setlist |
| page zoom for the text size | Dynamic Type; a layout must hold up to the largest accessibility size |
| `first-run` | a full-screen cover with the same two questions |

- Colours, radii and type sizes come from `src/style.css`'s tokens, as constants in one file. The three fonts are
  bundled with their licences, as on the page.
- `Dial` is one control: drag, tap the value to type, `accessibilityAdjustableAction`, the same steps as
  `src/ui/dial.ts`.
- Device differences come from `Device`, never from a check on its id in a view.
- A send starts only from a press on a button whose label says Send. The setlist's "Send as I go" keeps the rules of
  #136 through the model that owns it.

## 7. Tests

| What | Where | When |
|---|---|---|
| `swift test` on ToneCore (vectors and its own tests) | Linux: a job in `ci.yml`, in the `swift:6.2-noble` image; locally in the cloud | Every pull request |
| `npm test` | Linux | Every pull request (the export and vector tests are part of it) |
| Both new targets compile; the store app has no accessory key or framework | `ios.yml`, macOS | Every pull request that touches `ios/` |
| UI tests (XCUITest) with the simulated Stage: first run, search, tone, send, adjust live, wrong rig, save, setlist, tone check with a file as input; an accessibility audit per screen; a screenshot per screen, iPhone and iPad, both languages, kept as an artifact | `ios.yml` with `simulator` on, and `mac-test` | Before a screen step merges: look at the screenshots |
| Update over 1.x: install the 1.x build, fill it through its page, install 2.0 over it, check tones, setlists and settings | the same job | From the data step on |
| Real iPhone, iPad, Stage and FX100 | the owner, through TestFlight and the sideload build | Before the switch |

Swift in the cloud container: `download.swift.org` is not reachable, the official image's toolchain layer is. Fetch
`library/swift:6.2-noble` (amd64) from `registry-1.docker.io` with a token from `auth.docker.io`, untar its largest
layer into `/opt/swift` and put `/opt/swift/usr/bin` on `PATH`. SwiftUI code does not compile there: keep it thin and
let `ios.yml` compile it.

## 8. Steps

One pull request per issue, in the order of the tracking issue. Until the last step no pull request changes
`ios/TonePairWeb/` or removes anything from the page.
