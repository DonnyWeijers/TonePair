import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
// @ts-expect-error a script without types
import { plan } from '../../scripts/ios-plan.mjs';

test('iOS check: a change does what it needs and no more', () => {
  assert.deepEqual(plan(['src/style.css', 'src/ui/bar.ts', 'test/e2e/mobile.spec.ts', 'CHANGELOG.md']), { native: 'no', old: false });
  assert.deepEqual(plan(['src/tone/data.ts', 'src/i18n/nl.ts', 'src/style.css', '']), { native: 'quick', old: false });
  assert.deepEqual(plan(['src/tone/data.ts', 'ios/TonePair/Sources/ToneScreen.swift']), { native: 'full', old: false });
  assert.deepEqual(plan(['ios/TonePairWeb/Sources/MIDIBridge.swift']), { native: 'full', old: true });
  assert.deepEqual(plan(['ios/TonePairWeb/Resources/midi-shim.js']), { native: 'full', old: true });
  for (const path of ['ios/project.yml', 'ios/setup.sh', 'package-lock.json', '.github/workflows/ios.yml']) assert.equal(plan([path]).old, true, path);
  for (const path of ['ios/project.yml', 'ios/mac-check.sh', 'package-lock.json', 'scripts/build-app.mjs', '.github/workflows/ios.yml', 'PRIVACY.md', 'something-new']) {
    assert.equal(plan([path]).native, 'full', path);
  }
});

test('iOS check: a change to any file of the app\'s script is looked at in the app', async () => {
  const { metafile } = await build({ entryPoints: ['src/native/app.ts'], bundle: true, write: false, metafile: true, logLevel: 'silent' });
  const files = Object.keys(metafile.inputs);
  assert.ok(files.length > 50);
  for (const file of files) assert.notEqual(plan([file]).native, 'no', file);
});
