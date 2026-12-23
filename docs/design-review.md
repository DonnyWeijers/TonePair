# Design review: iPhone, iPad and Apple Watch

A review of TonePair's design before it becomes a native SwiftUI app (#148), with the web app as evidence. Steps 0 to 3
of the review are below. Nothing was changed in the app, the boards or the issues. The private boards and plans are
named, not linked: this repository is public.

| Step | State |
|---|---|
| 0. Check access | Done, 2026-12-23 |
| 1. Understand | Done, 2026-12-23 |
| 2. Research | Done, 2026-12-23 |
| 3. Review | Done, 2026-12-23. Approved by the owner, 2026-12-23 (see "Decisions") |
| 4. Improve the design | In progress |
| 5. Build one screen | Not started |
| 6. Build for Apple Watch | Only when the owner asks |

## Decisions

- **2026-12-23, step 3, the owner:** "All 15, plus the web fix". All fifteen iPhone and iPad findings go into step 4,
  and web finding 1 (the wrapped "Check my tone" button) gets a small web issue.
- **Apple Watch:** not overruled, so the outcome of step 3 stands: a small Watch app as the remote for a setlist,
  designed in step 4 and built last.
- **Open, finding 6:** dark only, or light as well. The owner has not chosen; step 4 draws light for the two main
  screens so the choice can be made on a picture.

## Step 0: access

- **App:** TonePair (repository `tonematch`). The repository is **public**.
- **Boards and plans:** all three opened. The mock-up canvas (45 boards on 7 pages; its copy is `docs/design/mockup/`,
  without the page "Version 2"), the native Swift plan and the UX plan of 2026-12-21. There is no Watch idea yet.
- **Tools:** Mobbin and the SwiftUI review, flows and screens skills are available.
- **Web app:** `src/`, built by `npm run build` to `dist/ToneMatch.html`. It runs locally with the mocked network and
  the simulated Kemper of `test/e2e/fixtures.ts` and `test/mocks/`. There is no backend and no production data.
- **Case B:** Swift is planned and not started. `ios/ToneMatch/` is the 1.x app, the page in a web view with a native
  connection sheet (`ConnectionView.swift`), Shortcuts and song recognition. `ios/Packages/ToneCore` and `ios/TonePair`
  do not exist; #148 to #158 are open.
- `mac-test` is not on the machine this review ran on. That matters from step 5 on.

## Step 1: understand

### Screens and flows

Board names are the files in `docs/design/mockup/`. "Swift" means native code that exists today.

| Screen or flow | On the board | Swift today | Web |
|---|---|---|---|
| First run: device, guitar | FirstRun, IPadFirstRun (3 devices, old name) | No | Yes (5 devices) |
| Find: search, recent, examples | NativeFind, Main | No | Yes |
| Search results, loading, no result, offline | States (iPhone only); no native board | No | Yes |
| Tone: header, type, guitar, core knobs, chain | NativeTone, NativeIPad, Result | No | Yes |
| A chain block open, with its knobs and effect type | Result (old); no native board | No | Yes |
| Rhythm and lead (#73) | Missing on the native boards | No | Yes |
| Own guitars, my amps (#72) | Only the guitar row | No | Yes |
| Device chip and sheet | Device, IPadDevice (3 devices) | **Yes** (1.x sheet) | Yes |
| Send, sent and verified, check table | Result, States | No | Yes |
| Adjust live | Missing | No | Yes |
| Failure states | States (iPhone only) | No | Yes |
| Save a tone | SavedSave | No | Yes |
| My tones | NativeTones, SavedLibrary, IPadLibrary | No | Yes |
| Tone file import and export | SavedImport | No | Yes |
| Share a tone (link, QR), a shared tone arrives | ShareTone, ShareArrives, IPadShareArrives | No | Yes |
| A setlist | SetlistEdit | No | Yes |
| Playing a setlist | SetlistPlay, IPadSetlist | No | Yes |
| Hear which song is playing | IdentifySong, IPadIdentify | Yes (bridge; the sheet is the page's) | App only |
| Tone match meter | ToneMatch (iPhone only) | No | Yes |
| Tone analysis: spectrum, reference, tuning loop | Missing | No | Yes |
| Other gear over MIDI | MidiSetup, MidiSend, IPadMidi | No | Yes |
| Helix preset export | Missing | No | Yes |
| Report a problem | ReportPhone (no iPad) | No | Yes |
| Language, privacy, licences | Missing | No | Yes (footer) |
| Shortcuts (next, previous, send a saved tone) | No screen | Yes (App Intents) | No |
| Apple Watch | Missing | No | No |

### The web app, as run

Built from `main` (v13.12.0) and run in Chromium with a simulated Kemper at 390×844 and 1440×900: first run, home,
results, tone, device sheet, send, check table, save, tone match, My tones, setlists. With a tone open the phone page is
2,004 px high (it was 6,388 px before the redesign, per the UX plan).

### Lessons from the web app

**Works, carry over**

| Lesson | Evidence |
|---|---|
| One main button that names the next step: Connect, Choose a rig, Send, Check my tone | #88, `test/e2e/action-bar.spec.ts` |
| A send ends in "Sent · 40 of 40 verified", which opens the check per setting | #1, `src/ui/verification.ts` |
| Every failure says what still works and has a way out | #89, `src/ui/fail.ts`, `failures.spec.ts` |
| First run is two questions with Skip, and the app is useful without a device | #31, #90, `home.spec.ts` |
| A demo device for people without hardware and for App Review | #30 |
| Delete with undo instead of a question | `library.spec.ts` |
| A tone belongs to its song, guitar and device | #135, `library.spec.ts` |
| "Send as I go" asks once, names the rig and turns itself off on any doubt | #136, `setlists.spec.ts` |
| The knob hint shows once | #83 |

**Fixed or redesigned, and why**

| What | Why | Evidence |
|---|---|---|
| Knobs changed while scrolling, and the change went out live | Touch and wheel on a dial need a deliberate gesture | #38 |
| Clockwise on the right half lowered the value | Dial maths | #37 |
| Knobs could not be used with VoiceOver; no Dynamic Type | Accessibility | #34, #82 |
| 34 knobs on one page became 5 core knobs and a chain strip | The first knob was 1,650 px down | #84, UX plan |
| Connection moved from the page into a chip and a sheet | It filled the page before the tone | #86, #127 |
| Tone analysis stays closed until opened | An empty table on every song | #81 |

**Known problems, do not copy**

| Problem | Evidence |
|---|---|
| A tap on a tone type is stored as the choice for the song and can outrank a saved tone | UX plan, finding 1 (assumption: not checked again on v13.12.0) |
| Search waits for a press on "Find tone" | Seen in this run; UX plan, finding 8 |
| After a send on a phone, "Check my tone" wraps to one syllable a line | Seen in this run at 390 px |
| A long paragraph about rigs under the knobs | Seen in this run |

**Edge cases and messages already solved**

Wrong rig stops a send before a write; a cable pulled during a send says how much went out and nothing is sent again
by itself (`action-bar.spec.ts`). Stored settings are validated (#42). Device and network strings are never inserted
as markup (#41). A failed genre lookup is not stored as "no tags" (#55). FX100 replies are matched to their command
(#43). Import names a damaged tone and refuses another file (`library.spec.ts`). A refused microphone gets Open
Settings (`tonecheck.spec.ts`). The report takes names and serial numbers out (`src/lib/private.ts`).

**Web only: becomes native or is dropped**

| Web | Native |
|---|---|
| The page's Back button and view swap | `NavigationStack`, edge swipe |
| The sheet (`src/ui/sheet.ts`) | `.sheet` with detents |
| `⋯` menus in lists | Swipe actions and context menus |
| Page zoom for text size | Dynamic Type |
| Language menu in the footer | The system's per-app language |
| "Home screen and offline" (install as a web app), browser MIDI permission, "use Chrome or Edge" | Dropped |
| Arrow keys and page-turner pedals in a setlist | Kept as keyboard shortcuts |
| The Apple Music badge next to artwork, the MusicBrainz credit | Kept: they are licence terms (#24, #26) |

### What the native app can reuse

Already agreed in `docs/native-app.md`: tone data and both text catalogues generated from the TypeScript sources; the
tone file and Helix formats; the stored JSON shapes; shared test vectors for suggest, search, Kemper, FX100, plan,
tone file, storage and audio; the simulated Stage and FX100. From the 1.x app: `MIDIBridge.swift` and
`MIDIParsing.swift` (CoreMIDI), `SongListener.swift` (ShazamKit), `Shortcuts.swift` (App Intents),
`ConnectionView.swift` and `AppText.swift`. A Watch app can share ToneCore's setlist model and texts.

### Conflicts

| Conflict | Which wins |
|---|---|
| Boards of first run, a setlist, failure states and the report say "ToneMatch"; the canvas and the UX plan carry it in their titles | The name is TonePair (#18). Fix in the board copy |
| Boards say "Kemper Stage" and "Stage"; the app says "Kemper Profiler" since other Kempers are supported | Current code |
| First-run and device-sheet boards show 3 devices; the app has 5 (Helix, other gear over MIDI, any amp) | Current code. A segmented control no longer fits |
| The native tone board shows artwork without Apple's badge and no source credit; #153 says "Apple's badge as today" | The issue and #24 |
| The native tone board has no rhythm and lead, no "On your guitar" on iPhone, no Adjust live; #153 and #154 list them | The issues. The board needs these states |
| The native board shows a year after the artist; the app shows none on the card | Open: `search.ts` has the year |
| The native plan says the other screens are rebuilt "without a design change", but their boards are older than the app | Newest approved board per feature, then the code |
| The page "Version 2" (tone curve, one knob tray, large view) | A proposal: the owner chose not to build it (2026-12-21). Not used as a source here |
| `ios/project.yml` targets iOS 16; the native plan says iOS 18 | Both hold: 16 is 1.x, 18 is 2.0 |
| `docs/ui-architecture.md`, `docs/design/README.md` and the audit link to private boards | To decide: this review's rule says no such links in a public repository |

### The three flows that matter most

1. **The first tone:** find a song, see the tone, connect, send, see it verified. It is the product, the route App
   Review walks, and where a new player failed before #88.
2. **Adjust and keep:** change the type, the guitar and the knobs, save, find it again in My tones. It is what
   brings a player back.
3. **Play a setlist:** step through the songs and send each tone. It is used with a guitar in the hands, away from
   the phone, so it sets the bar for large targets and for the Watch.

### Minimum iOS version

iOS 18 for the native app, as set in `docs/native-app.md` (the tab bar that becomes a sidebar on iPad). A Watch app
would need watchOS 11, the release that pairs with it.

### What boards and plans say about Apple Watch

Only the native plan: widgets, iCloud sync and an Apple Watch app "become possible" and each gets its own issue after
2.0. A note on the setlist board leaves Shortcuts and Siri for later; those exist now. No board shows a Watch.

## Step 2: research

Five Mobbin searches on iOS, none on web. Links only; no image is stored here.

| Flow | App | Borrow | Do not copy |
|---|---|---|---|
| First tone | [Deezer search](https://mobbin.com/screens/b6ca9d85-c0b8-4c4a-8878-f4e2d0ac8bc6) | Song recognition as a labelled row under the search field, above the recent searches | The banner colour, the icons on every row |
| First tone | [Phantom, connect a device](https://mobbin.com/flows/46dec262-06ff-49b1-8fef-1f2e82245197?tab=screens) | Three numbered steps and one Connect button, then one "looking" screen with Help | The full-screen takeover: ours stays a sheet |
| First tone | [Muse, connect a device](https://mobbin.com/flows/b4f8f7a2-0b88-422e-b925-0389574d9103?tab=screens) | "No devices found" with Scan again and one line on what to check | The bare look |
| Adjust and keep | [Sonos EQ](https://mobbin.com/screens/94dc4c87-2132-43f2-9e96-b0a3467426de) | A row per control with its value, minus and plus, and one Reset: the layout for the largest text sizes | Sliders as the normal layout: the dials carry the brand |
| Adjust and keep | [Deezer equaliser](https://mobbin.com/screens/f0bedc78-d898-46b2-9968-5c71c1fbf75c) | Previous and next around the preset name, as our tone type has | The decorative spectrum |
| Play a setlist | [Spotify, edit playlist](https://mobbin.com/screens/e0486c16-d841-442f-8172-e020cf712e19) | The system's edit mode: remove, drag handles, Cancel and Save | Nothing |
| Play a setlist | [Weverse playlist](https://mobbin.com/screens/83b6b151-59e0-41a8-831e-f74153cfbcd2) | Add a song on top, one full-width main button at the bottom | The two tiles |
| Play a setlist | [YouTube Music, now playing](https://mobbin.com/screens/71d8801a-051e-4e41-a4d5-b78220036d5d) | Title first, large transport in thumb reach | Artwork as the hero: ours shows the values |

Apple Watch (Mobbin has no Watch platform):
[Designing for watchOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-watchos),
[Live Activities](https://developer.apple.com/design/human-interface-guidelines/live-activities),
[Bring your Live Activity to Apple Watch](https://developer.apple.com/videos/play/wwdc2024/10068/),
[Design Live Activities for Apple Watch](https://developer.apple.com/videos/play/wwdc2024/10098/),
[watchOS apps](https://developer.apple.com/documentation/watchos-apps).

## Step 3: review

There is no SwiftUI screen to render, so the review's criteria were applied to the boards. Nothing here was seen in a
simulator.

### iPhone and iPad

| # | Screen | Problem | Fix | Reference | Effort |
|---|---|---|---|---|---|
| 1 | Tone | Artwork without Apple's badge and no MusicBrainz credit: a licence and App Review risk | Put the badge by the artwork and a Sources row on the board | #24, #26 | S |
| 2 | Tone | The board misses what the app does: rhythm and lead, "On your guitar" on iPhone, Adjust live, a saved tone with "Show the suggestion", an open block | Draw these states | #73, #135, #154 | M |
| 3 | Find | No loading, results, no-result or offline state on the native boards, and no rule for search while typing | Draw them with `.searchable`; search after a pause in typing | Deezer, `fail.ts` | M |
| 4 | iPad | One native board. Where results open, portrait, Split View and a narrow window are undefined; tone match, failure states and the report have no iPad board | Define the columns and draw portrait and one narrow width | NativeIPad | L |
| 5 | Device sheet | Board has 3 devices in a segmented control and old names; the app has 5 | A picker row, the current names, detents | Phantom, Muse | M |
| 6 | All | Dark only. No light mode, no Increase Contrast | Decide: dark is the brand and the app stays dark, with a high-contrast variant; or draw light | Brand | S or L |
| 7 | Tone | Five dials across 390 pt with 12 px labels cannot grow with the text size | A second layout for accessibility sizes: a row per knob with value, minus and plus | Sonos EQ, #34 | M |
| 8 | All | Small mono capitals (10 to 11 px) for section labels and chain blocks | Text styles that scale, footnote as the smallest | #82 | S |
| 9 | Tab bar, header | The tab bar and the device chip are drawn by hand | The system `TabView` and a toolbar item; the look then follows the iOS version | native plan | S |
| 10 | Tone | Save and Check my tone are icons without a label, and the waveform also means "hear the song" in Find | Labels, and two different symbols | `action.ts` | S |
| 11 | Tone, chip | State by colour alone: a block's dot, the chip's dot, red in the tone match | Add a shape or a word | #82 | S |
| 12 | My tones | Swipe shows three actions, Delete without undo, and a blue button outside the palette | Delete with undo as on the web; one or two swipe actions, the rest in the menu | `library.spec.ts` | S |
| 13 | Device sheet, Find | Waiting has no design: looking for the Kemper, scanning rigs, the genre lookup | A progress row per wait, with what to check | Muse | S |
| 14 | App | No home for privacy, licences, the report and export of everything | A menu in the toolbar or a Settings sheet | #27, #51 | S |
| 15 | Boards | Old name and old device names on the boards that are "rebuilt as they are" | Fix in the board copy | #18 | S |

Left out: 9 smaller findings (the year in the header, haptics per step, landscape on iPhone, keyboard shortcuts on
iPad, the tint when artwork has no colour, long titles, and three more of the same size).

**Works and should stay:** one main button per state; the verified chip and the check per setting; failure cards with
a way out; the two-question first run with Skip; the dial, the chain strip and the song-tinted header as the brand's
own components (they carry the brand: nothing in the system shows an amp); the demo; "Tones stay on this iPhone";
the setlist play screen with its large Previous and Next.

**App Store risks:** rule 4.2 goes away with the rebuild. What stays: artwork without the badge (row 1), licences
not reachable (row 14), the store app must stay free of the accessory framework (#17), and the microphone texts must
match both uses.

### Web app

| # | Finding | Evidence | Decision |
|---|---|---|---|
| 1 | After a send on a phone, "Check my tone" is squeezed next to the sent chip and wraps to one syllable a line | This run, 390 px, v13.12.0 | **Fix on web** |
| 2 | One main button that names the next step | #88, `action-bar.spec.ts` | Carry over |
| 3 | "Sent · n of n verified" opens the check per setting | #1, `verification.ts` | Carry over |
| 4 | Delete with undo | `library.spec.ts` | Carry over |
| 5 | The page's own Back button and view swap | `home.spec.ts` | Do differently |
| 6 | Search runs on a press on "Find tone" | This run | Do differently (search after a pause in typing); on web: leave, it is part of the Version 2 proposal |
| 7 | A long paragraph about rigs under the knobs, and the three steps on home | This run | Do differently (an info sheet) |
| 8 | Language, privacy and licences at the bottom of the page | This run | Do differently (system language, a Settings sheet) |

### Apple Watch

**Decision: a small Watch app (option 2), with one job: the remote for a setlist.** It is the only task that passes,
and it needs a button, which notifications and widgets cannot give. It cannot work without the phone, because the
iPhone holds the cable to the Kemper, so option 3 is out.

| Task tested | Several times a week or urgent | Easier on the wrist | No typing | Result |
|---|---|---|---|---|
| Next, Previous and Send in a setlist, with the phone on the amp | Yes: every song of a rehearsal | Yes: no walk to the phone, no pedal to buy | Yes | **Pass** |
| Feel that a send was verified or failed | With every send | Yes: a tap on the wrist, eyes on the band | Yes | Pass, as part of the remote |
| Read the knob values for an amp set by hand | Sometimes | No: the phone is larger and both hands are at the amp | Yes | Fail |
| See the tone match score | Sometimes | No: both hands are playing and the wrist moves | Yes | Fail |
| Hear which song is playing | Rarely | No: the tone opens on the phone anyway | Yes | Fail |
| A complication or widget | No: nothing changes outside a session | No | Yes | Fail |

It is designed in step 4 and built last (step 6), after the native setlist screen (#155). Whether the Watch reaches the
iPhone app reliably during a rehearsal can only be shown on real devices; if it cannot, the Watch app is dropped.

| # | Check | For this app |
|---|---|---|
| 1 | One task per screen, at most 3 screens | One screen: the song, its place in the list, Next. Previous and Send are smaller. No list editing |
| 2 | Safety | Next sends only while "Send as I go" is on, through the phone's own checked send (#136). Nothing is queued: with the phone out of reach the button is off, so no send can happen later |
| 3 | Readable at a glance | Title in two lines at most, tone type, "3 of 7" |
| 4 | Large targets, no typing | Next fills the lower half. No text entry |
| 5 | Digital Crown | Scrolls to look ahead in the list. It never sends |
| 6 | Haptics | Success when a send is verified, failure when it is not. Needs a real Watch to judge |
| 7 | Always On and the Smart Stack | Dimmed: title and place, no buttons. The setlist as a Live Activity on the iPhone also shows in the Smart Stack |
| 8 | Sizes, battery, permissions | Check 40 mm and 49 mm. Active only while a setlist plays. No health data, no permission |
