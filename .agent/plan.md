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

# search.ts unit tests

- Added `test/unit/search.test.ts` only; nothing in `src/` changed. Typecheck and all 72 unit tests pass (Node 22, the sandbox default is Node 20).
- No bug found against the acceptance criteria.
- Observation, not fixed (out of scope): `normUrl` is not anchored, so text that merely contains `spotify:track:<id>` or
  `open.spotify.com/track/<id>`, or any text containing `spotify.link/`, is accepted (e.g. `https://example.com/?u=spotify.link/x`
  is returned as is). Output is only used as a Spotify oEmbed query, so the impact looks low. Not pinned by a test.
- Accessibility: not applicable (no UI change).

---

# Merge of origin/main (conflicts in `src/style.css`, `src/ui/result.ts`)

- `style.css`: kept both token sets in `:root` (`--tint` from the header work, the `--t-*`/`--ease*` motion tokens).
- `result.ts`: kept all three imports (`tintFromCover`, `wide`, `replay`).
- `test/unit/i18n.test.ts`: the page test already failed on our branch before the merge: the punctuation `:` in the
  screen-reader label of `.tonetype` is not text. Added `:` to `NEUTRAL` (like `·`); no text was exempted.
- Unit tests and typecheck pass. Playwright e2e could not run here (no browsers installed); CI must run `npm test`.
- Accessibility: no new UI; nothing changed by the merge.

---

# Review fix: reading order below 900 px (WCAG 2.4.3)

- `src/index.html`: removed `.pane-list`; the DOM is now hero → `.mainc` → `.side`. `src/style.css`: no `order`/`display:contents`;
  one column follows the DOM. From 900 px the grid places hero and `.side` in the left column, `.mainc` in the right one
  (`grid-column`/`grid-row`).
- New test in `twopanes.spec.ts`: on-screen order equals DOM order at 390 px.
- Deliberate, 900 px and wider: tab order is search → tone → connection, on screen the left column (search, connection)
  comes before the right one (tone). The sequence keeps meaning and operability (the workflow order, the same as on a
  phone), which is what 2.4.3 asks for; the alternative would break the phone order.
- Verification: typecheck, unit tests and build run here. Playwright browsers are not installed in this sandbox, so
  `twopanes.spec.ts` (new test, cover tint, CORS, `Clean`) has still not run red or green here; CI must pass it before merge.

---

# Merge with origin/main
- `src/ui/result.ts`: kept both imports (`./part.ts` and `./motion.ts`). `.agent/plan.md`: kept both plans.
- Typecheck, 80 unit tests and build pass. Playwright e2e could not run here (browsers not installed); CI must run them.

---

# Merge conflict resolution (origin/main into parts branch)
- `src/ui/result.ts`: kept all imports (`tint`, `view`, `part`, `motion`) and both calls in the `cat` change handler (`toneType()` then `resetParts()`).
- Typecheck, 93 unit tests and build pass. Playwright e2e not run here (no browsers); CI must run them. No new UI, so no accessibility change.
