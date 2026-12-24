import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
// @ts-expect-error a script without types
import { plan } from '../../scripts/ios-plan.mjs';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('iOS check: a change does what it needs and no more', () => {
  assert.deepEqual(plan(['src/style.css', 'src/ui/bar.ts', 'test/e2e/mobile.spec.ts', 'scripts/calibrate.ts', 'CHANGELOG.md']), { native: 'no', old: false });
  const few = 'screen:find screen:sent screen:play screen:nl';
  assert.deepEqual(plan(['src/tone/data.ts', 'src/i18n/nl.ts', 'src/style.css', '']), { native: few, old: false });
  assert.deepEqual(plan(['ios/TonePairWatch/Sources/RemoteScreen.swift', 'docs/testing.md']), { native: 'watch', old: false });
  assert.deepEqual(plan(['ios/TonePair/Sources/GuitarSheet.swift', 'ios/TonePair/Sources/MoreSheet.swift']), { native: 'screen:guitar screen:more screen:problem screen:icloud', old: false });
  assert.deepEqual(plan(['ios/TonePairWeb/Sources/MIDIBridge.swift']), { native: few, old: true });
  assert.deepEqual(plan(['ios/TonePairWeb/Resources/midi-shim.js']), { native: few, old: true });
  for (const path of ['ios/project.yml', 'ios/setup.sh', 'package-lock.json']) {
    assert.match(plan([path]).native, /^release update /, path);
    assert.equal(plan([path]).old, true, path);
  }
  assert.equal(plan(['ios/TonePairWatch/Sources/WatchApp.swift', 'something-new']).native, 'full');
});

test('iOS check: every part and screen that the plan names exists', () => {
  const known = `${read('ios/mac-check.sh')}\n${read('ios/shots.sh')}`;
  const words = new Set([...read('scripts/ios-plan.mjs').matchAll(/screen:([a-z-]+)|, '(watch|audit|update|store)'/g)].map((m) => m[1] ?? m[2]));
  assert.ok(words.size > 12);
  for (const word of words) assert.match(known, new RegExp(`\\b${word}\\b`), word);
  // a Swift file that has no line would mean the full check for a fix
  for (const path of execFileSync('git', ['ls-files', 'ios'], { encoding: 'utf8' }).trim().split('\n')) assert.notEqual(plan([path]).native, 'full', path);
});

test('iOS check: a change to any file of the app\'s script is looked at in the app', async () => {
  const { metafile } = await build({ entryPoints: ['src/native/app.ts'], bundle: true, write: false, metafile: true, logLevel: 'silent' });
  const files = Object.keys(metafile.inputs);
  assert.ok(files.length > 50);
  for (const file of files) assert.notEqual(plan([file]).native, 'no', file);
});
