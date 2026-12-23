import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { nl } from '../../src/i18n/nl.ts';

// Swift asks for a text by its key, which no compiler checks: a wrong key would show as the key itself.
test('every text of the native screens is in the catalogue', () => {
  const dir = new URL('../../ios/TonePair/Sources/', import.meta.url);
  const missing: string[] = [];
  for (const file of readdirSync(dir)) {
    const code = readFileSync(new URL(file, dir), 'utf8');
    for (const [call] of code.matchAll(/\bt\((?:"[^"]*"|[^()"]*\? "[^"]*" : "[^"]*")/g)) {
      for (const [, key] of call.matchAll(/"([^"\\]+)"/g)) if (!(key in nl)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});
