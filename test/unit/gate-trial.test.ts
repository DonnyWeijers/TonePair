import assert from 'node:assert/strict';
import { test } from 'node:test';

test('fails on purpose, to try the gate', () => {
  assert.equal(1, 2);
});
