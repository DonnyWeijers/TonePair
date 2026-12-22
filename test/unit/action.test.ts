import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Link } from '../../src/devices/device.ts';
import { actionState, mainOf, verdict, type ActionState, type Sent } from '../../src/ui/action.ts';

const idle: Sent = { kind: 'idle' };
const links: Link[] = ['none', 'off', 'target', 'ready'];

test('actionState: the first row that applies wins', () => {
  for (const link of links) {
    assert.equal(actionState(link, { kind: 'sending' }), 'sending', link);
    assert.equal(actionState(link, { kind: 'stopped', written: 3, total: 40 }), 'lost', link);
  }
  // nothing was written: the bar goes back to the link
  assert.equal(actionState('ready', { kind: 'stopped', written: 0, total: 40 }), 'ready');
  assert.equal(actionState('off', { kind: 'stopped', written: 0, total: 40 }), 'off');
  for (const link of ['none', 'off', 'target'] as const) {
    assert.equal(actionState(link, idle), link);
    assert.equal(actionState(link, { kind: 'verified', ok: 5, skipped: 0 }), link, 'a lost link beats an old result');
    assert.equal(actionState(link, { kind: 'unconfirmed', ok: 1, total: 2, skipped: 0, kept: false }), link);
  }
  assert.equal(actionState('ready', idle), 'ready');
  assert.equal(actionState('ready', { kind: 'verified', ok: 27, skipped: 0 }), 'verified');
  assert.equal(actionState('ready', { kind: 'unconfirmed', ok: 25, total: 27, skipped: 0, kept: false }), 'unconfirmed');
});

test('mainOf: one main button per state, and what it does', () => {
  const main = (state: ActionState, link: Link, kept = false) => { const m = mainOf(state, link, kept); return [m.op, m.label]; };
  assert.deepEqual(main('none', 'none'), ['check', null]);
  assert.deepEqual(main('off', 'off'), ['connect', 'bar.connect']);
  assert.deepEqual(main('target', 'target'), ['target', 'bar.chooseRig']);
  assert.deepEqual(main('ready', 'ready'), ['send', null]); // the device's own text
  assert.deepEqual(main('sending', 'ready'), ['wait', 'bar.sending']);
  assert.deepEqual(main('verified', 'ready'), ['check', null]);
  assert.deepEqual(main('unconfirmed', 'ready'), ['send', 'bar.sendAgain']);
  assert.deepEqual(main('unconfirmed', 'ready', true), ['check', null]); // "Keep as it is"
  // lost: what the link still needs first, and never a send on its own
  assert.deepEqual(main('lost', 'ready'), ['send', 'bar.sendAgain']);
  assert.deepEqual(main('lost', 'target'), ['target', 'bar.chooseRig']);
  for (const link of ['off', 'none'] as const) assert.deepEqual(main('lost', link), ['connect', 'bar.connect']);
});

test('verdict: rows a device skipped on purpose do not count against verified', () => {
  const row = (matches: boolean, skipped = false) => ({ matches, skipped });
  assert.deepEqual(verdict([row(true), row(true)]), { ok: 2, total: 2, skipped: 0 });
  assert.deepEqual(verdict([row(true), row(false, true), row(false, true)]), { ok: 1, total: 1, skipped: 2 });
  assert.deepEqual(verdict([row(true), row(false)]), { ok: 1, total: 2, skipped: 0 });
});
