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
