# Review fixes: motion tokens (#94)

- `src/style.css`: `--ease` is now `cubic-bezier(.2,0,0,1)`, added `--ease-in` (`.22,1,.36,1`), renamed `--overshoot` to
  `--ease-knob`, as in `docs/ui-architecture.md` section 7. `--ease-in` is used for the things that enter (`cover-in`, `head-in`).
- `test/e2e/motion.spec.ts`: new test checks the three easing values against the spec.
- **Tone match settles (the sixth animation) is not done.** There is no match ring in the page yet; it comes with #91
  (header and `--tint`). `--t-dial` already covers it. Say so in the PR description.

## Verification
- typecheck, unit tests (63) and build pass.
- The browser tests could not run in this sandbox (no system libraries for Chromium or WebKit, no Docker). The new test
  was not run (red or green); I only checked the built CSS: the built HTML has the three tokens and no `--overshoot`. CI must run `npm test`.

## Accessibility
Unchanged: easing values only; the reduced-motion rule still ends all animations and transitions.

---

# #95 Tone match score: review fixes

- Added `src/tone/score.ts`: `score(rows: Row[])` returns `{ percent, level }` or `null` for no rows. A row scores
  full within its margin (`tol`) and nothing at three times the margin. `percent` is the mean. `level`: matched = no
  clear difference, close = none beyond twice the margin, far = the rest. Pure logic with no texts, so no i18n.
- Added `test/unit/score.test.ts`. It uses the `bass` option of `riff()` (kept, now used): the score falls as bass is
  added, and a little bass is `close`, a lot is `far`.
- Choices to confirm: the 1x, 2x and 3x thresholds, and that `percent` can be below 100 while `level` is `close`.
  The meter (#96) can adjust them. They are guesses until real recordings exist.
- Not run here: Playwright e2e (browsers are not installed in this sandbox). Typecheck, unit tests and build pass. No
  UI changed, so no accessibility work.

---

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

---

# Merge with origin/main
- `src/ui/knobs.ts`: kept both sides: the motion `--i` / `pathLength` / `--a` markup (#94) and the amp-scale `fmt()` value
  and `aria-valuetext` (#72).
- Typecheck, 90 unit tests and build pass. Playwright browsers are not installed here, so the e2e tests did not run; CI must run them.
