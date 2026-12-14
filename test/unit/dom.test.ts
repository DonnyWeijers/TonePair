import assert from 'node:assert/strict';
import test from 'node:test';
import { esc } from '../../src/lib/dom.ts';

test('esc keeps every character readable and makes none of them markup', () => {
  assert.equal(esc('Rock & Roll <1> "live" \'77'), 'Rock &amp; Roll &lt;1&gt; &quot;live&quot; &#39;77');
  assert.equal(esc('Plain name'), 'Plain name');
});
