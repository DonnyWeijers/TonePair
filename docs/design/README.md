# Design: audit, mock-up, flows and screens

Everything the UI redesign (#77) was designed from, copied out of the project workspace so the repo is enough to
carry on. Read this with [../ui-architecture.md](../ui-architecture.md) (how to build it) and
[../roadmap.md](../roadmap.md) (what to build first).

| What | Where |
|---|---|
| Audit of v13.5.0, design direction, tone match, flows, motion tokens, failure states, the plan in four releases, Mobbin references | [audit-and-design-plan.md](audit-and-design-plan.md) |
| A screenshot of every mock-up board | [screens/](screens/) |
| The mock-up's source, one file per board, and the board list (`canvas.json`) | [mockup/](mockup/) |

The mock-up is the reference for layout. Where it and the device code disagree on device behaviour, the code's
safety rules win (AGENTS.md).

## Screens

| Board | Size | Screenshot | Source | Built in |
|---|---|---|---|---|
| iPhone 1 · First run | 390×844 | [png](screens/iphone-1-first-run.png) | [FirstRun](mockup/FirstRun.dc.html) | #90 |
| iPhone 2 · Home and search | 390×844 | [png](screens/iphone-2-home-and-search.png) | [Main](mockup/Main.dc.html) | #90 |
| iPhone 3 · Suggested tone | 390×844 | [png](screens/iphone-3-suggested-tone.png) | [Result](mockup/Result.dc.html) | #84, #88, #91 |
| iPhone 4 · Device sheet | 390×844 | [png](screens/iphone-4-device-sheet.png) | [Device](mockup/Device.dc.html) | #86 |
| iPhone 5 · Tone match | 390×844 | [png](screens/iphone-5-tone-match.png) | [ToneMatch](mockup/ToneMatch.dc.html) | #95, #96 |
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
