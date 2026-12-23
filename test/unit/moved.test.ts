import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movedTo } from '../../src/lib/moved.ts';

test('only the old address has a new one', () => {
  assert.equal(movedTo('https://tonematch.test/'), 'https://tonepair.test/');
  assert.equal(movedTo('https://tonematch.test:8443/old?x=1#t=1~s'), 'https://tonepair.test:8443/');
  for (const here of ['https://tonepair.test/', 'https://example.test/tonematch.html', 'https://my-tonematch.test/', 'file:///tonematch.html']) assert.equal(movedTo(here), '');
});
