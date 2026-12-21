import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionState, mainOf, verdict, type ActionState, type Link, type Sent } from '../../src/ui/action.ts';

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
    assert.equal(actionState(link, { kind: 'unconfirmed', ok: 1, total: 2, kept: false }), link);
  }
  assert.equal(actionState('ready', idle), 'ready');
  assert.equal(actionState('ready', { kind: 'verified', ok: 27, skipped: 0 }), 'verified');
  assert.equal(actionState('ready', { kind: 'unconfirmed', ok: 25, total: 27, kept: false }), 'unconfirmed');
});

test('mainOf: one main button per state, and what it does', () => {
  const main = (state: ActionState, link: Link, kept = false) => { const m = mainOf(state, link, kept); return [m.label, m.op]; };
  assert.deepEqual(main('none', 'none'), ['bar.check', 'listen']);
  assert.deepEqual(main('off', 'off'), ['bar.connect', 'connect']);
  assert.deepEqual(main('target', 'target'), ['bar.chooseRig', 'target']);
  assert.deepEqual(main('ready', 'ready'), ['send', 'send']);
  assert.deepEqual(main('sending', 'ready'), ['bar.sending', 'none']);
  assert.deepEqual(main('verified', 'ready'), ['bar.check', 'listen']);
  assert.deepEqual(main('unconfirmed', 'ready'), ['bar.sendAgain', 'send']);
  assert.deepEqual(main('unconfirmed', 'ready', true), ['bar.check', 'listen']); // "Keep as it is"
  // lost: by link, and never a send on its own
  assert.deepEqual(main('lost', 'ready'), ['bar.sendAgain', 'send']);
  assert.deepEqual(main('lost', 'target'), ['bar.chooseRig', 'target']);
  assert.deepEqual(main('lost', 'off'), ['bar.connect', 'connect']);
  assert.deepEqual(main('lost', 'none'), ['bar.check', 'listen']);
});

test('verdict: rows a device skipped on purpose do not count against verified', () => {
  const row = (matches: boolean, skipped = false) => ({ matches, skipped });
  assert.deepEqual(verdict([row(true), row(true)]), { ok: 2, total: 2, skipped: 0 });
  assert.deepEqual(verdict([row(true), row(false, true), row(false, true)]), { ok: 1, total: 1, skipped: 2 });
  assert.deepEqual(verdict([row(true), row(false)]), { ok: 1, total: 2, skipped: 0 });
});
