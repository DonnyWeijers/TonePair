# Contributing to ToneMatch

Fork the repository, create a branch from current `main` and open a pull request.
No repository write access or server credentials are needed. Explain the behavior change,
the devices affected and how you tested it. Wait for maintainer approval before running
outside workflows. New commits require fresh review.

## Build and test

Use Node.js 22.18 or newer. Run `npm ci`, then `npm run build` to create
`dist/ToneMatch.html`. Run `npx playwright install chromium webkit` and `npm test`
for type checks, unit tests, the build and simulated device tests. CI uses the
Playwright container specified in `.github/workflows/ci.yml`. Add regression tests for fixes.

## Device and browser safety

- Keep the interface in Dutch and English (every new text in both catalogues in `src/i18n/`), English code and
  comments, and one self-contained HTML file.
- Keep FX100 commands within `COMMANDS_ALLOWED`. Only read or edit the live tone.
  Do not add saves, preset loads or firmware commands.
- Check the active Kemper rig name with `prepareTarget()` before writing.
- Discuss new network hosts first. Keep personal details and device identifiers out of fixtures.
- See [AGENTS.md](AGENTS.md) for the code layout and device-specific tests.

## Adding a song

A song entry gives one recording its own tone, ahead of the artist and genre rules (`SONGS` in `src/tone/data.ts`).

1. Find a public, citable source that says what was played on *that recording*: an article, an interview, a
   Wikipedia page. Do not copy from another tool's gear database, and leave out what a source says only about the
   artist in general or about the live show.
2. Add a line to `SONGS`, with a comment above it that gives the URL and the quote or fact it rests on:
   `[artist pattern, title pattern, tone type, changed values, note id, gear]`.
   - The artist pattern runs on the lower-case artist name. The title pattern runs on the normalised title (lower case,
     no punctuation or apostrophes, no remaster, live, radio edit or feat. part), so write it without those and anchor
     it (`/^purple haze$/`) to keep other songs out.
   - Changed values are on top of the tone type's preset; `{}` is fine.
   - `gear` is optional and only holds what the source states: `guitar`, `pickup` (`'sc'`, `'hb'` or `'p90'`: from
     the source, or the standard pickups of the model it names, and say so in the comment), `amp` and `pedals` (signal
     order when the source gives one). Product names only describe what was played.
3. Add the note (a few words about the sound) under the same id in `src/i18n/tone.nl.ts` and `tone.en.ts`.
4. If the song is in `test/fixtures/reference-songs.json`, its `expected` tone type should agree with the entry.
   Run `npm run test:unit`.

## Releases

Leave package versions alone in routine PRs. CI selects the next patch from the latest
release when changes land on main. Agree on a minor or major bump with the maintainer
before changing both package files. CI builds and tests that version before publishing
the HTML, SHA256SUMS, build provenance and the Linux amd64 image. Check the version
in the footer against the release. A rerun of an already released commit keeps its version.
