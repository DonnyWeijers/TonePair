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

# Merge with origin/main: conflict resolution

- `src/tone/score.ts`, `test/unit/score.test.ts`: both sides added the file. Kept both: `matchScore`/`tryFirst` (#96, used by
  `src/ui/match.ts`) and `score` (#95, used by `src/tone/tune.ts`). Tests of both are kept; the #95 reference is `base`.
- `src/audio.ts`: `describe` stays exported (match screen) and keeps the `file` capture branch; `openAudio` enables `tuneBtn` and returns null.
- `src/ui/knobs.ts`: comment only.
- Typecheck, unit tests (88) and build pass. Browser tests did not run here (no browsers); CI must run them.
- Accessibility: no UI change in the resolution.
