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

# Song-level tone entries (`SONGS`)

- `src/tone/data.ts`: `SONGS` (tuple style like `ARTISTS`; optional `Gear`), `songNote`; `Guitar` got a `pickup` family.
- `src/tone/suggest.ts`: `normTitle`, song lookup after own choice and remembered tone and before the acoustic check,
  `recordingGear`, `pickupNote`. Confidence high, description "Known song: …".
- Card: native `<details id="recGear">` under the description, hidden unless the entry has gear facts. It sits in the old
  card; #84 (new result card) is not in this tree, so move it into the summary when that lands.
- Notes in `tone.nl.ts`/`tone.en.ts` (`songs`); texts `rec.*`, `pickup.*`, `suggest.song` in both catalogues.
- CONTRIBUTING.md: "Adding a song".

## Open points for the owner
- **20 entries, not about 50.** Each one rests on a sentence I read on a Wikipedia page for that recording (URL and quote in
  the comment). Wikipedia says little about gear, so I did not fill the gap from memory or from other tools' databases.
  More songs need sources first; do those in the small song-only PRs.
- The tone type and values per entry are my judgement from the source (e.g. Purple Haze `crunch`, Satisfaction
  `rhythm_drive`); the 10 that are in `reference-songs.json` agree with its `expected`. Please review the others.
- Pickup types: for 7 entries (Epiphone Les Paul, Gibson SG, Les Paul Junior, Telecaster, Stratocaster x3) the pickup type is that
  of the named model, not stated by the source. The comment says so. Frankenstrat, Killing in the Name's Telecaster and Seven
  Nation Army have no pickup type, so they show no pickup sentence.
- Pedal order: sources name pedals but rarely give the order; the list is the order the source names them.
- "Live" titles match the studio entry (as the issue asks), so "On the recording" may sit on a live version.
- Guitar `pickup` of `active` never equals a recording's, so the pickup sentence always shows for it.

## Verification
- typecheck, unit tests (87) and build pass. Red first: the new tests failed on the missing exports.
- The browser tests cannot run in this sandbox (Chromium lacks `libglib`); the two new e2e tests in `app.spec.ts` have not
  run. CI must run `npm test`.

## Accessibility
- The line is a native `<details>`/`<summary>`: keyboard (Enter/Space) and VoiceOver (expanded/collapsed) work without ARIA.
  The pickup sentence is in the same paragraph, so it is read with the gear. Not done: moving focus or announcing the
  line when a song is picked (the description above it is not live either).

---

# Merge with origin/main
- `src/ui/result.ts`: kept both imports (`./part.ts` and `./motion.ts`). `.agent/plan.md`: kept both plans.
- Typecheck, 91 unit tests and build pass. Playwright e2e could not run here (browsers not installed); CI must run them.
