# Merge resolution: src/audio.ts
- Kept both sides: main's `listInputs`/`inputsChanged` (hot-plugged input) and this branch's `listen`/`watchBands`.
- `openAudio` now returns `string | null`, so `inputsChanged` awaits it and returns (it stays `Promise<void>`).
- Accessibility: no UI change.
- Checks: typecheck and unit tests (88) pass, build ok. Browser e2e could not run here (Chromium lacks system libs, e.g. libglib).
