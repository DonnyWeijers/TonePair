# ToneMatch: notes for agents

A static web app that suggests a guitar tone for a song and sends it to a Kemper Profiler Stage (Web MIDI) or a
Line 6 AMPLIFi FX100 (Web Serial over Bluetooth). It builds to one self-contained HTML file; there is no backend.

## Rules
- **UI text is Dutch and English, code and comments are English.** A user-visible text goes in both catalogues in
  `src/i18n/` (`nl.ts` and `en.ts`; tone tips and guitar notes in `tone.nl.ts`/`tone.en.ts`) and is shown with
  `t('key')`; page texts in `src/index.html` get a `data-i18n` attribute. `test/unit/i18n.test.ts` checks both
  languages and fails on Dutch text in the code, the device modules (`src/devices/`) included, so the status, error and
  log texts of a device go to the catalogues too. The iOS app's own screen: English in the Swift code, Dutch in
  `ios/ToneMatch/Resources/nl.lproj/Localizable.strings`.
- Keep it simple: no UI framework, no runtime dependencies, no backend. The output stays one HTML file.
- FX100 safety: the app only sends the commands in `COMMANDS_ALLOWED` (`src/devices/amplifi/constants.ts`): read,
  and set a parameter of the live tone. Never add saving, preset loading or firmware commands without the owner's OK.
- Kemper safety: only write after `prepareTarget()` has checked the active rig by name.
- No personal data in this public repo (names, hostnames, serial numbers).

## Layout
- `src/tone/` tone data (`data.ts`: presets, genre rules, artists, songs with their sources, tips, guitars), knob map (`params.ts`), `suggest.ts`,
  the tone check (`measure.ts`, `score.ts`) and its closed loop that turns the tone knobs (`tune.ts`)
- `src/devices/` the `Device` interface (`device.ts`), `kemper.ts`, `amplifi/` (FX100 protocol: bytes, frames,
  stream, records, session; `plan.ts` maps knobs to FX100 parameters; `fx100.ts` is the page side), `helix/` (preset
  file export, no connection: `hlx.ts` makes the `.hlx`, `helix.ts` is the page side, see `docs/helix-export.md`), `index.ts`
- `src/ui/` result card, knobs, top bar, the tone match meter (`match.ts`); `src/audio.ts` tone analysis; `src/search.ts` song search
- `src/i18n/` the texts per language and `t()`; the language follows the browser (the app: its iOS language), with a
  menu in the footer
- `src/index.html` + `src/style.css` page template; `scripts/build.mjs` writes `dist/ToneMatch.html`
- `test/unit/` pure logic (`node --test`), `test/e2e/` Playwright with simulated devices in `test/mocks/`
- `ios/` iPhone/iPad app: the page in a web view with `navigator.serial` bridged to the FX100 (ExternalAccessory)
  and Web MIDI bridged to the Kemper (CoreMIDI), see `ios/README.md`. The app only passes bytes: protocols and safety
  stay in the page. `APP` (`src/lib/env.ts`) tells the page it runs there.
- `docs/ui-architecture.md` the agreed structure for the UI redesign: views, the sheet, device chip, action bar,
  signal chain, tokens and the cut into pull requests. Read it before changing `src/ui/`, `src/index.html` or the layout.
- `docs/design/` the audit and design plan, the mock-up's source and a screenshot of every screen, flow and failure
  state (iPhone, iPad, web). `docs/roadmap.md` the MoSCoW priority, pick order and dependencies of the open issues:
  read it to choose the next issue.

## Commands
`npm ci`, then `npm test` (typecheck, unit tests, build, browser tests) or `npm run build`. Without Node or browsers
locally, run them in `mcr.microsoft.com/playwright:v1.66.0-noble` (the version must match `@playwright/test`).

## Changes
- A new device implements `Device` and is added to `DEVICES` in `src/devices/index.ts`; no device checks in the UI.
  A device that only exports a file implements `preset()` (the UI shows a download button, no connection).
- Add a test when you change pure logic (tone rules, FX100 plan or protocol). Don't add tests for their own sake.
- When a real device shows something the simulator does not, add it to the simulator (see `real` in
  `test/mocks/fx100.js`), so the fix stays covered.
- CI publishes patch releases automatically on main. Leave package versions unchanged for fixes.
  For features or breaking changes use an explicit higher semver based on the latest release tag
  and update both package files. CI creates the tag, HTML release and image.
