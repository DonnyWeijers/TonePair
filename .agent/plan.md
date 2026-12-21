# Issue #72: own amps, scales, fold rules, effects chain (manual mode)

This PR is the #72 feature. The earlier plan here (tests-only `search.test.ts`) belonged to PR #102, which is already
merged, and was left behind in the file. It is replaced.

## Change
- `src/tone/amps.ts` (pure): own-amp layouts (EQ type, master, built-in reverb/delay), scales (0-10, 1-10, 0-12, clock),
  fold rules, fold tips, `effectsChain`. `src/tone/chain.ts`: the signal order.
- `src/devices/device.ts`: optional `scale`, `adapts`, `fold`, `chain`; `manual.ts` implements them. Other devices
  are unchanged, so there are no device checks in the UI.
- `src/ui/amps.ts` (amp picker, "My amps"), `src/ui/chain.ts` (effects chain), `knobs.ts` (values on the amp's scale),
  `result.ts`, `shell.ts`. `src/index.html`, `src/style.css`, catalogues `nl.ts` and `en.ts` (both languages).
- Own amps are stored locally only. No device protocol or send path changed (FX100 and Kemper safety untouched).
- Version 13.5.0 -> 13.6.0 (feature; latest tag v13.5.6), both package files.

## Tests
- `test/unit/amps.test.ts`, `test/e2e/amps.spec.ts`.
- Typecheck, build and 86 unit tests pass here.
- The e2e suite could not run in this sandbox: Chromium is missing system libraries (`libglib-2.0.so.0`). CI or the
  Playwright image must run it.

## Accessibility
- The amp picker has a `<label for>`; the chain is a labelled section with an ordered list (signal order is meaning).
- Values are shown as text (number and clock position), not by the knob angle alone.
- Deferred: no screen-reader pass on the "My amps" editor beyond the axe run in `a11y.spec.ts`.
