import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
// @ts-expect-error a script without types
import { plan } from '../../scripts/ci-plan.mjs';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const tests = (...paths: string[]): string => plan(paths).tests;

test('CI: a change gets the tests it needs', () => {
  assert.equal(tests('docs/testing.md', 'README.md', '.github/workflows/ios.yml', ''), 'none');
  assert.equal(tests('ios/TonePair/Sources/MoreSheet.swift', 'docs/testing.md'), 'no-browser');
  assert.equal(tests('test/unit/tone.test.ts'), 'no-browser');
  assert.equal(tests('ios/TonePair/Sources/MoreSheet.swift', 'src/i18n/nl.ts'), 'all');
  for (const path of ['package-lock.json', 'PRIVACY.md', 'NOTICE.md', 'LICENSE', 'playwright.config.ts', '.github/workflows/ci.yml', 'scripts/ci-plan.mjs', 'something-new']) {
    assert.equal(tests(path), 'all', path);
  }
  assert.equal(tests(''), 'all');
});

test('CI: every file of the page and of the browser tests gets the browser tests', async () => {
  const { metafile } = await build({ entryPoints: ['src/main.ts'], bundle: true, write: false, metafile: true, logLevel: 'silent', loader: { '.svg': 'dataurl' } });
  const tracked = execFileSync('git', ['ls-files', 'src', 'test/e2e', 'test/mocks', 'test/fixtures'], { encoding: 'utf8' }).trim().split('\n');
  const specs = execFileSync('git', ['ls-files', 'test/e2e'], { encoding: 'utf8' }).trim().split('\n');
  // what the build and the browser tests read by name
  const named = ['scripts/build.mjs', ...specs].flatMap((f) => [...read(f).matchAll(/readFile(?:Sync)?\('([^']+)'/g)].map((m) => m[1]));
  assert.ok(named.includes('docs/tone-file.md') && named.includes('PRIVACY.md'));
  for (const file of [...Object.keys(metafile.inputs), ...tracked, ...named]) assert.equal(tests(file), 'all', file);
});

test('CI: a file that a unit test reads by name is never only text', () => {
  const files = execFileSync('git', ['ls-files', 'test/unit'], { encoding: 'utf8' }).trim().split('\n');
  const named = files.flatMap((f) => [...read(f).matchAll(/readFileSync\('([^']+\.[a-z]+)'/g)].map((m) => m[1]));
  assert.ok(named.length > 3);
  for (const file of named) assert.notEqual(tests(file), 'none', file);
});

