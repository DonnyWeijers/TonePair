# The iPhone and iPad app

The structure of the app since 2.0 (tracking issue #148). The app of 1.x was the page in a web view; its code is in the history
before the switch (#158).

**The route: native screens, shared logic** (chosen by the owner on 2026-12-23; it replaces the plan to write all logic again
in Swift). The screens are SwiftUI. The tone rules, the song search, the saved tones and the code that talks to the amps are the
website's own TypeScript, bundled to one script that runs in JavaScriptCore, the engine iOS brings along. There is no web page
and no web view, apart from one hidden read of the old data.

## 1. What stays fixed

- **The safety rules of `AGENTS.md` hold, because the same code enforces them.** The FX100 engine sends only the commands in
  `COMMANDS_ALLOWED`; the Kemper engine writes only after `prepareTarget()` has checked the active rig by name. Swift passes bytes
  and never decides what to send.
- **One source for logic, data and texts:** `src/`. Nothing of it is written again in Swift, except where JavaScript is too slow
  (section 6), and then a test compares the two.
- **The App Store app never links ExternalAccessory** and declares no accessory protocol (#17). The FX100 link exists only
  in the sideload app.
- Same bundle identifier, so 2.0 installs over 1.x. Version 2.0.0, iOS 18 or newer (people on 16 and 17 keep 1.x).
- No third-party Swift package, no backend, no account, no tracking.
- UI text is Dutch and English from `src/i18n/`; code and comments are English.
- Nothing goes to TestFlight or the App Store without the owner's OK.

## 2. Layout

```
src/native/                   the app's logic without a page: actions in, views out
  core.ts                     the actions, which of them wait for a send, and the views
  card.ts send.ts kemper.ts fx100.ts midi.ts plain.ts devices.ts find.ts library.ts setlists.ts play.ts names.ts
  platform.ts                 what a browser has and JavaScriptCore has not: timers, fetch, streams, events
  app.ts                      the entry; `npm run build:app` bundles it to dist/core.js
ios/Packages/TonePairCore/    Swift, no UIKit or SwiftUI: builds and tests on Linux too
  Script.swift                JavaScriptCore through its C interface
  Engine.swift                starts the script, gives it time, storage and devices, takes the views
  Files.swift WebImport.swift the data, and the move from 1.x
  Views.swift                 the views as Swift values
ios/TonePair/                 the app: SwiftUI screens and what only iOS has (CoreMIDI, ShazamKit, the microphone, App Intents)
ios/TonePair/FX100/           the FX100 link over ExternalAccessory, in the sideload app only
ios/TonePair/Shared/          what the app and its widgets both show: colours, the widgets' views, the control's intent
ios/TonePairWidgets/          the widget extension: a setlist, the knobs, the Live Activity, the control
ios/TonePairWatch/            the Watch app: the remote for a setlist
```

- **Actions in, views out.** A screen calls an action by name (`knob`, `send`, `pick`). The core works out its views (`tone`,
  `bar`, `device`, `find`, `play`, `library`, `setlists`, `guitars`, `asks`, `said`) and hands over the ones that changed, as JSON.
  A view holds texts ready to show, in the app's language, and says what is possible. A screen decides nothing about tones or devices.
- **Locked during a send.** `core.ts` lists which actions change the tone, the device or the lists; they are refused while a send, a
  scan or a read runs. A new action goes in one of the two lists.
- **One way to send:** `src/native/send.ts`. A setlist, "Send as I go" and the shortcuts go through it.
- **Devices.** CoreMIDI and the FX100 link reach the script as Web MIDI and Web Serial, through `src/native/shims/`.
- **Targets** in `ios/project.yml`: `TonePair` (App Store) and `TonePairSideload` (condition `FX100`, the accessory protocol key).

## 3. Data

- One JSON file per value in Application Support, with the names and shapes the page keeps in local storage. So the core reads them
  as the website does, older shapes included, and the tone file (`docs/tone-file.md`) needs no conversion.
- **The move from 1.x**, once, before the first screen of 2.0: a hidden `WKWebView` loads a small bundled file with `loadFileURL`
  and answers `JSON.stringify(localStorage)`; `WebImport` writes the known values and reads each file back before it marks the move
  as done. A value the app already has goes before the old one; lists are joined by id. Until it is done every start tries again.
  The web view's storage is never changed or cleared.
- The page's `lang` is ignored: the language follows iOS.

**iCloud** ("Keep in sync with iCloud" in More, off until the player turns it on). Saved tones, setlists and own guitars, in iCloud's key-value
store (`NSUbiquitousKeyValueStore`, 1 MB and 1024 keys). The rules are in `src/tone/sync.ts`, when they run in `src/native/cloud.ts`, and
`CloudStore.swift` only passes texts. The chosen amp, its settings, measurements and recent songs stay on each device.

- One entry per tone, setlist and guitar with the time of its last change; the later change is used. A removal leaves a mark (`gone`). **An
  entry that is only missing never removes anything**: the store is also empty while it loads or after somebody signs out.
- Ids on a device never change. `ids` in the notes (the stored value `cloud`) says which shared entry each one is, because "g1" is another guitar on each device.
- Turning it on with tones on both sides asks first and shows the counts. The same tone (song, guitar, device and name) becomes one.
- Changes from iCloud wait while a send, a setlist or an import runs, and never send to an amp. Another Apple account turns the sync off.
- iOS does not say whether an upload arrived, so the app says "On", never "Up to date". It says "Waiting" until iOS names an account or iCloud has sent something.
- It is only in builds with `TONEPAIR_ICLOUD=YES` (`ios/icloud.yml`), because a free Apple ID cannot sign the entitlement. In other builds the switch is not there.

## 4. Screens

`DESIGN.md` and the approved boards in `docs/design/review/` are the design. Colours, radii and type are constants in one file. Three tabs (Find,
My tones, Setlists; a sidebar on the iPad), a stack per tab, sheets for the device and for More. Text follows Dynamic Type up to the
largest size. A send starts only from a button whose label says Send.

**The song from Apple Music** (`MusicRow.swift`): the title and artist of what plays in the Music app, through `systemMusicPlayer`. iOS asks
for access after a tap on the row, never before (`NSAppleMusicUsageDescription`). A tap on the song opens its tone (`pickPlaying`) and sends
nothing. A song from Home Sharing has no name for other apps, so the row says that nothing plays. No cover: Apple asks for its badge next to each.

**Widgets, Live Activity and control** (#172, #179, #180, #181). `src/native/widgets.ts` works out what they show; the app
(`WidgetFeed.swift`) stores that as one file in the App Group's folder and reloads them. The extension links only
`TonePairWidgetData`: no script, no device code, no network, so it cannot send. A tap opens the app with a `WidgetLink`; Start opens the
setlist ready to play and sends nothing. The Live Activity shows a result only when the device gave one, ends with the setlist, and stops
being believed after two hours, because iOS can stop the app without a word. No covers in widgets: Apple asks for its badge next to each.
The App Group is `group.<bundle identifier>` and the extension `<bundle identifier>.widgets`. Without that group in the signature the
widgets stay empty and the app works as always.

**The Watch app** (#173): Previous, Send and Next for the setlist that plays on the iPhone, watchOS 11 or newer, part of the
iPhone app (`<bundle identifier>.watchkitapp`). It only asks; the script does every step and send (`remote` in `core.ts`).

- The messages and both sides' rules are in the package (`TonePairRemote`), so they are tested on Linux. `WatchRemote.swift` (iPhone)
  and `WatchApp.swift` only carry them.
- **A press is done at once or never.** Only `sendMessageData`, which fails out of reach; never the kinds of message iOS keeps for later. iOS
  can still hold such a message back for a moment, so a press carries its time and the iPhone refuses one older than 2.5 seconds. The
  Watch waits longer than that before it says that there was no answer, and never tries again.
- **A press counts for what the Watch showed**: the setlist, the song by its name, and whether the button also sends. Anything else
  there by now means no. The buttons rest a moment when what they do changes, so a double tap is one press.
- **A lost answer is not a failed press.** The Watch asks how things are first, and says "No answer" only when the press was not done.
- The iPhone app has to be on the screen: in the background iOS can stop it in the middle of a send.
- Send as I go is shown and can't be turned on from the Watch. The Digital Crown only shows the list.

**The live sound graph** (`GraphCard.swift`, under "Check my tone"): the website's tone analysis with snapshots A and B. The spectrum stays in
Swift (`SoundGraph.swift` in the package) and never goes to the script. A and B stay in memory until the app closes or another input is used.

## 5. Tests

| What | Where |
|---|---|
| `test/unit/native.test.ts`: the core against the simulated Kemper, FX100 and other MIDI gear | `npm test`, Linux |
| `test/unit/native-script.test.ts`: the built script with its own timers and streams and the shims, up to the bytes for a simulated Kemper and FX100 | `npm test`, Linux |
| `swift test --package-path ios/Packages/TonePairCore`: the bundled script in JavaScriptCore with the same simulated devices, the files and the move from 1.x | job `swift` in `ci.yml`, Linux |
| `ios/Tests/main.swift`: the MIDI parser, the FX100 write queue, what the app log may say | the same job |
| All targets compile, and the store app has no accessory key or framework | `ios/mac-check.sh`, run by `ios.yml`: on the owner's MacBook first, else on a Mac of GitHub |
| Each main screen on an iPhone and an iPad simulator, dark and light, Dutch and English, with large text | `ios/shots.sh`, from the same script; someone looks at its screenshots before a screen pull request merges |
| The Watch and the iPhone: late, lost, double and out-of-reach presses | `RemoteTests.swift` in the package, `remote:` in `test/unit/native.test.ts` |
| The App Store pictures, only when asked for (`ONLY=store`) | `ios/store-shots.sh`, from the same script (`ios/store/README.md`) |
| The Watch app in every state at 40, 45 and 49 mm | `ios/watch-shots.sh`, from the same script |
| The widgets on a simulator's Home Screen and the Live Activity | `ios/UITests/`, from the same script |
| Xcode's accessibility audit of each main screen; a small touch target, a missing label or a wrong trait fails, the rest is in `audit.txt` | `ios/UITests/AuditTests.swift`, from the same script |
| Every text key in the Swift code is in both catalogues | `test/unit/app-texts.test.ts` |
| Real iPhone, iPad, Kemper and FX100 | the owner; the list is in `ios/README.md` |

Swift on Linux in the cloud container: `download.swift.org` is not reachable, the official image's toolchain layer is. Fetch
`library/swift:6.2-noble` (amd64) from `registry-1.docker.io` with a token from `auth.docker.io`, untar its largest layer into
`/opt/swift` and put `/opt/swift/usr/bin` on `PATH`. JavaScriptCore: `apt-get install libjavascriptcoregtk-4.1-dev`. Run `npm run
build:app` first. Set `JSC_useJIT=0`: on an iPhone JavaScriptCore has no JIT outside a browser.

## 6. Speed

Measured on Linux without JIT on 2026-12-23: starting the script 14 ms, a suggestion for 64 songs 8 ms, a send to the simulated Kemper as fast as
in a browser. Only the tone check is too slow (about 10 ms per frame of sound), so its measurement (`frameStats` in
`src/tone/measure.ts`) and the sound input are Swift (`Analyser.swift`, `AudioInput.swift`), with a test that both give the same
numbers. The rest of the check, the score and the tuning loop stay in the script (`src/native/check.ts`).

## 7. Pull requests

| | What | Issues |
|---|---|---|
| 1 | The core, the Swift package that runs it, the data and the move from 1.x, tests in CI (#184) | #149, #150, #151, #152 |
| 2 | All main screens for iPhone and iPad, first run, sharing, Shortcuts, song recognition, the tone check, the FX100 link in the sideload app (#185) | #153, #154, #155, #156, #157, #164, #165, #166, #167, #168, #169, #170, #171 |
| 3 | The switch to 2.0: one app, 1.x and the page's app-only code removed | #158 |

The code that writes to an amp and the move of the player's data get a full review; screens get a light one. The Live Activity (#172)
and the Watch (#173) come after 2.0's core works.
