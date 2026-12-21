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
