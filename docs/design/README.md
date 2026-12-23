# Design: audit, mock-up, flows and screens

Everything the UI redesign (#77) was designed from, copied out of the project workspace so the repo is enough to
carry on. Read this with [../ui-architecture.md](../ui-architecture.md) (how to build it) and
[../roadmap.md](../roadmap.md) (what to build first).

| What | Where |
|---|---|
| Audit of v13.5.0, design direction, tone match, flows, motion tokens, failure states, the plan in four releases, Mobbin references | [audit-and-design-plan.md](audit-and-design-plan.md) |
| A screenshot of every mock-up board | [screens/](screens/) |
| The mock-up's source, one file per board, and the board list (`canvas.json`) | [mockup/](mockup/) |
| The board of the design review for the native app (iPhone, iPad, light mode, Apple Watch, one web fix): source, generator and a picture per artboard. Approved by the owner on 2026-12-23, built in #164 to #174; see [../design-review.md](../design-review.md) | [review/](review/) |

The mock-up is the reference for layout. Where it and the device code disagree on device behaviour, the code's
safety rules win (AGENTS.md).

## Screens

| Board | Size | Screenshot | Source | Built in |
|---|---|---|---|---|
| iPhone 1 · First run | 390×844 | [png](screens/iphone-1-first-run.png) | [FirstRun](mockup/FirstRun.dc.html) | #90 |
| iPhone 2 · Home and search | 390×844 | [png](screens/iphone-2-home-and-search.png) | [Main](mockup/Main.dc.html) | #90 |
| iPhone 3 · Suggested tone | 390×844 | [png](screens/iphone-3-suggested-tone.png) | [Result](mockup/Result.dc.html) | #84, #88, #91 |
| iPhone 4 · Device sheet | 390×844 | [png](screens/iphone-4-device-sheet.png) | [Device](mockup/Device.dc.html) | #86 |
| iPhone 5 · Tone match | 390×844 | [png](screens/iphone-5-tone-match.png) | [Tone match](mockup/MatchMeter.dc.html) | #95, #96 |
| iPad 1 · First run | 1180×820 | [png](screens/ipad-1-first-run.png) | [IPadFirstRun](mockup/IPadFirstRun.dc.html) | #90 |
| iPad 2 · Search and tone, split view | 1180×820 | [png](screens/ipad-2-search-and-tone-split-view.png) | [IPadMain](mockup/IPadMain.dc.html) | #84, #91, #96 |
| iPad 3 · Device sheet | 1180×820 | [png](screens/ipad-3-device-sheet.png) | [IPadDevice](mockup/IPadDevice.dc.html) | #86 |
| Web · Suggested tone | 1440×900 | [png](screens/web-suggested-tone.png) | [Desktop](mockup/Desktop.dc.html) | #84, #88, #91 |

## Flows, motion and failure states

| Board | Screenshot | Source | Built in |
|---|---|---|---|
| Main flow: from a song to a matched tone | [png](screens/main-flow.png) | [Flows](mockup/Flows.dc.html) | #88, #96 |
| Motion specimens: four tokens, six animations, reduced motion | [png](screens/motion-specimens.png) | [Motion](mockup/Motion.dc.html) | #94 |
| Failure states, each with a way out | [png](screens/iphone-failure-states.png) | [States](mockup/States.dc.html) | #88 |

![Main flow](screens/main-flow.png)

## After v1: saved tones, setlists, hearing the song, reporting a problem

Designed on 2026-12-22 from the backlog (#47), on the mock-up's page "Saved tones and setlists". The owner picked saved
tones and setlists to build first, and the other two later that day. The notes on that page (in `canvas.json`) say what each
design decides and what it leaves for later.

| Board | Size | Screenshot | Source | Built in |
|---|---|---|---|---|
| iPhone 1 · Home with My tones and Setlists | 390×844 | [png](screens/after-v1-iphone-1-home.png) | [SavedHome](mockup/SavedHome.dc.html) | #135, #136 |
| iPhone 2 · Save a tone | 390×844 | [png](screens/after-v1-iphone-2-save-a-tone.png) | [SavedSave](mockup/SavedSave.dc.html) | #135 |
| iPhone 3 · My tones | 390×844 | [png](screens/after-v1-iphone-3-my-tones.png) | [SavedLibrary](mockup/SavedLibrary.dc.html) | #135 |
| iPhone 4 · Import a file | 390×844 | [png](screens/after-v1-iphone-4-import-a-file.png) | [SavedImport](mockup/SavedImport.dc.html) | #135 |
| iPhone 5 · A setlist | 390×844 | [png](screens/after-v1-iphone-5-a-setlist.png) | [SetlistEdit](mockup/SetlistEdit.dc.html) | #136 |
| iPhone 6 · Playing a setlist (clickable) | 390×844 | [png](screens/after-v1-iphone-6-playing-a-setlist.png) | [SetlistPlay](mockup/SetlistPlay.dc.html) | #136 |
| iPhone 7 · Hear which song is playing (app only) | 1250×838 | [png](screens/after-v1-iphone-7-hear-the-song.png) | [IdentifySong](mockup/IdentifySong.dc.html) | #49 |
| iPhone 8 · Report a problem | 390×844 | [png](screens/after-v1-iphone-8-report-a-problem.png) | [ReportPhone](mockup/ReportPhone.dc.html) | #51 |
| iPad 1 · My tones and a saved tone | 1180×820 | [png](screens/after-v1-ipad-1-my-tones.png) | [IPadLibrary](mockup/IPadLibrary.dc.html) | #135 |
| iPad 2 · Playing a setlist, Send as I go on | 1180×820 | [png](screens/after-v1-ipad-2-playing-a-setlist.png) | [IPadSetlist](mockup/IPadSetlist.dc.html) | #136 |
| iPad 3 · Hear which song is playing (app only) | 1180×820 | [png](screens/after-v1-ipad-3-hear-the-song.png) | [IPadIdentify](mockup/IPadIdentify.dc.html) | #49 |
| Web 1 · My tones and a saved tone | 1440×900 | [png](screens/after-v1-web-1-my-tones.png) | [WebLibrary](mockup/WebLibrary.dc.html) | #135 |
| Web 2 · Playing a setlist, Send as I go off | 1440×900 | [png](screens/after-v1-web-2-playing-a-setlist.png) | [WebSetlist](mockup/WebSetlist.dc.html) | #136 |
| Web 3 · Report a problem | 1440×900 | [png](screens/after-v1-web-3-report-a-problem.png) | [WebReport](mockup/WebReport.dc.html) | #51 |

## Share a tone, other gear over MIDI

Designed on 2026-12-22 from the backlog (#47), on the mock-up's page "Share a tone, other gear". The owner picked both.

| Board | Size | Screenshot | Source | Built for |
|---|---|---|---|---|
| iPhone 1 · Share a tone | 390×844 | [png](screens/share-midi-iphone-1-share-a-tone.png) | [ShareTone](mockup/ShareTone.dc.html) | #48 |
| iPhone 2 · A shared tone arrives | 390×844 | [png](screens/share-midi-iphone-2-a-tone-arrives.png) | [ShareArrives](mockup/ShareArrives.dc.html) | #48 |
| iPhone 3 · Other gear: set it up | 390×844 | [png](screens/share-midi-iphone-3-other-gear-set-up.png) | [MidiSetup](mockup/MidiSetup.dc.html) | #47 |
| iPhone 4 · Other gear: sent, not checked | 390×844 | [png](screens/share-midi-iphone-4-other-gear-sent.png) | [MidiSend](mockup/MidiSend.dc.html) | #47 |
| iPad 1 · A shared tone arrives | 1180×820 | [png](screens/share-midi-ipad-1-a-tone-arrives.png) | [IPadShareArrives](mockup/IPadShareArrives.dc.html) | #48 |
| iPad 2 · Other gear | 1180×820 | [png](screens/share-midi-ipad-2-other-gear.png) | [IPadMidi](mockup/IPadMidi.dc.html) | #47 |
| Web 1 · Share a tone | 1440×900 | [png](screens/share-midi-web-1-share-a-tone.png) | [WebShare](mockup/WebShare.dc.html) | #48 |
| Web 2 · Other gear | 1440×900 | [png](screens/share-midi-web-2-other-gear.png) | [WebMidi](mockup/WebMidi.dc.html) | #47 |

## About the mock-up files

- The screenshots show each board as it opens. The boards are clickable in the live mock-up (tone types, signal
  chain blocks, the device sheet, the tone match steps); the other states are in the source files.
- A `.dc.html` file is plain HTML and CSS inside an `<x-dc>` element, with a small script for the clicks. It needs
  the design canvas runtime (`support.js`, not in the repo) to run, so read it as source: sizes, colours, spacing,
  texts and timings are all in the file.
- The live copies, for those with access to the project: the
  [mock-up](https://claude.ai/artifact/LENaZqUrbtugBt25atAdy7) and the
  [audit and design plan](https://claude.ai/artifact/GnX2gVuAKhRcAuRJuoVPDh). When either changes, copy it here again
  in the same pull request as the issue that changed it.
- Mock-up texts are English only and name example gear; the app's texts go in both catalogues and follow the
  naming rules in #18.

## The native app (2.0)

Designed on 2026-12-22 for the rebuild in Swift (#148), on the mock-up's page "Native Swift app". The look stays; these
boards show what changes. Every other screen is rebuilt from the boards above. The website does not change. How to
build it: [../native-app.md](../native-app.md).

| Board | Size | Screenshot | Source | Built in |
|---|---|---|---|---|
| iPhone 1 · Find, with the tab bar | 390×844 | [png](screens/native-iphone-1-find.png) | [NativeFind](mockup/NativeFind.dc.html) | #153 |
| iPhone 2 · A tone | 390×844 | [png](screens/native-iphone-2-a-tone.png) | [NativeTone](mockup/NativeTone.dc.html) | #153, #154 |
| iPhone 3 · My tones, a row swiped | 390×844 | [png](screens/native-iphone-3-my-tones.png) | [NativeTones](mockup/NativeTones.dc.html) | #155 |
| iPad · Sidebar and tone | 1180×820 | [png](screens/native-ipad-sidebar-and-tone.png) | [NativeIPad](mockup/NativeIPad.dc.html) | #153, #154 |
