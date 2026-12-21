# Issue #73: Rhythm and lead parts

The previous plan here described `test/unit/search.test.ts` (issue #101). That test already exists on main (#102), so
the plan was stale, not the diff. This plan now describes the diff of this branch, which is issue #73 only.

## What the branch does
- `src/tone/part.ts`: `leadPart()`, a pure rule that derives the lead (solo) part from the rhythm part: more gain
  and mid, delay on with a minimum mix, drive on for crunch and below.
- `src/ui/part.ts` + `src/index.html`: a Rhythm/Lead switch (`#partChips`) on the card. Each part keeps its own knob
  values while the song is open; the last chosen part is remembered per song (`songParts` in the local store).
  With "Adjust live" on, switching sends only the changed knobs through the device's live methods.
- `src/ui/result.ts`: resets parts on a new suggestion; "remember for artist" always stores the rhythm part.
- `Device.raiseText` (kemper, fx100, manual): wording of the volume advice for a solo. Advice only, no volume is sent,
  so `COMMANDS_ALLOWED` and the Kemper `prepareTarget()` rule are unchanged.
- `src/devices/kemper.ts`, `amplifi/fx100.ts`: `partChips` is locked (inert) while a send runs.
- `src/i18n/nl.ts`, `en.ts`: `part.*` texts in both languages.
- Tests: `test/unit/lead.test.ts`, `test/e2e/parts.spec.ts`.

## Verification
- Typecheck, build and the 76 unit tests pass (Node 22).
- The Playwright e2e tests could not run in this sandbox (no browsers, no Docker); CI runs them.

## Accessibility
- The switch is a group of buttons with `aria-pressed`, labelled by `#partTitle` (`role="group"`, `aria-labelledby`).
- The solo volume tip is plain text in a `.tip` paragraph, shown only for the lead part. State is never colour only.
- Deferred: no live-region announcement when the part changes; the knobs visibly change and focus stays on the button.

---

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

# Merge with origin/main (part/lead)
- `src/ui/result.ts`: kept both imports (`./part.ts` and `./motion.ts`). `.agent/plan.md`: kept both plans.
- Typecheck, 80 unit tests and build pass. Playwright e2e could not run here (browsers not installed); CI must run them.
- Conflicts: `manual.ts` keeps the amp-aware `noteText`/`groups`/`scale`/`adapts`/`fold`/`chain` and adds `raiseText`
  (part). `result.ts` keeps `refill`/`initAmps` and `initPart()`. `shell.ts` keeps the refill-or-`buildKnobs` branch, then `paintPart()`.
- Typecheck, 101 unit tests and build pass. Playwright browsers are not installed here (no executable), so e2e did not run; CI must run it.
- Accessibility: no new UI in this merge.
