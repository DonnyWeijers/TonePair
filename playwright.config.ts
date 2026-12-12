import { defineConfig, devices } from '@playwright/test';

// Browser tests against dist/ToneMatch.html (or TONEMATCH_HTML). The network is mocked: see test/e2e/fixtures.ts.
export default defineConfig({
  testDir: 'test/e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: 'list',
  use: { locale: 'nl-NL' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile/ },
    { name: 'webkit', use: { browserName: 'webkit' }, testMatch: /mobile/ },
  ],
});
