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

## Review follow-up (PR #107)
- This branch dropped `test/unit/search.test.ts` as out of scope for #90. Main has since added it on purpose (#102), so the
  merge keeps main's file; it is not part of this branch's change.
- No frontend change, so no new accessibility considerations.

---

# #90 Home: examples, recent rows, first run

This section is the plan for the #90 diff. The sections above belong to other issues (#94, #95, search tests) that
came in through merges from main; they do not describe this change.

## Scope
1. **Examples on home**: `EXAMPLES` in `src/tone/data.ts` (6 songs, one tone type apiece) shown as chips under the
   search box (`#examples`, `renderExamples` in `src/ui/result.ts`). One tap opens the result with the genre already
   known, so no lookup is needed and it works offline.
2. **Recent rows with artwork**: `#recent` is a `<ul>`; each `<li>` has a cover (`artwork()`, linked to the store when
   known) and a button. The list is always visible, no longer inside a `<details>`. It re-renders when the guitar or a
   song's tone type changes, because the second line depends on them.
3. **Second line with the tone type**: `songRow()` shows `artist · tone type` on recent rows and search hits
   (replaces the `(genre)` suffix).
4. **`fallback` on `Suggestion`** (`src/tone/suggest.ts`): true when no artist rule and no known genre pointed to a type
   (crunch is then only the start value). `songRow()` leaves the type out when `fallback` is set, so the row never
   names a guess as a verdict.
5. **First-run onboarding** (`src/ui/first-run.ts`, `#firstRun` in `src/index.html`): two questions (device,
   guitar), both optional. "Find a song" applies the picks through the existing `#devSel` and `#gtr` selects (their
   `change` handlers store and validate); "Skip" changes nothing. Both set `onboarded`. Not shown in the iOS app
   (`APP`), which has its own screens.
6. **`blurb` fields**: `Device.blurb` (kemper, fx100, manual) and `Guitar.blurb`, one line per card, in both language
   catalogues (`dev.*.blurb` in `nl.ts`/`en.ts`, guitar blurbs in `tone.nl.ts`/`tone.en.ts`).
7. Test fixture: `open()` pre-sets `onboarded` unless `fresh: true`, so existing e2e tests skip the first run.

## Onboarding detection (`SETTINGS` in `first-run.ts`)
First run = none of these localStorage keys is set: `onboarded`, `device`, `gtr`, `guitars`, `artists`, `songTypes`,
`recentTracks`. The last six are written by the user's own choices in earlier versions, so an existing user is never
shown the welcome screen after an update. `onboarded` is written by both buttons. Covered by the
"returning profile" tests (`device`, `gtr`, `artists`, `recentTracks`); `guitars` and `songTypes` use the same check
and have no test of their own.

## Acceptance criteria
- Fresh profile: welcome card, rest of the page hidden; Go applies the picks; Skip leaves defaults; neither shows again after reload.
- Profile with any key above: home directly.
- Example chip: result in one tap, offline.
- Recent row: cover (only when known), title, `artist · type`; one tap opens the result; clear-all empties the list.
- Search hit rows have the same second line; no type named when `fallback`.
- All new text in nl and en (`i18n.test.ts`).

## Accessibility
- Cards are `<label>` + native radio in a `<fieldset>`/`<legend>` per question, so name, group, and arrow-key
  navigation come from the browser.
- The radio is visually hidden with `opacity:0` and covers the whole label (`position:absolute;inset:0`), not
  `display:none` or `visibility:hidden`, so it stays focusable and the tap target is the whole card (min height 44px).
- Checked state is shown by border and background (not by colour alone: the border changes too); focus by
  `label:has(input:focus-visible)` outline, 2px accent. Chromium and WebKit support `:has()`.
- After Go or Skip, focus moves to the search field (`#term`), so focus is not lost on a hidden element.
- Recent rows are a real list (`ul`/`li`); the cover is decorative, the button holds the text.
- Deferred: focus is not moved into the welcome card on load (the card is first in the page order, so keyboard and
  screen-reader users reach it first anyway); no pre-selected card, so Go without picks is the same as Skip.
  Not checked with axe for the first-run view.

## Verification
- Typecheck passes, unit tests pass (78), build passes.
- **The new `test/e2e/home.spec.ts` tests were NOT run.** I installed Chromium here, but it does not start: the
  sandbox lacks system libraries (`libglib-2.0.so.0`), there is no root and no Docker. All 11 home tests failed at
  browser launch, none on an assertion; that says nothing about the tests. The same applies to the edited
  `app.spec.ts`, `mobile.spec.ts` (the `#history summary` clicks removed) and `fixtures.ts`. CI must run `npm test`; do
  not treat these tests as green until it does.
