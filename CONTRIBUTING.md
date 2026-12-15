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

## Releases

Leave package versions alone in routine PRs. CI selects the next patch from the latest
release when changes land on main. Agree on a minor or major bump with the maintainer
before changing both package files. CI builds and tests that version before publishing
the HTML, SHA256SUMS, build provenance and the Linux amd64 image. Check the version
in the footer against the release. A rerun of an already released commit keeps its version.
