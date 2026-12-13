import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dragMode, turned } from '../../src/ui/dial.ts';

test('knob drag: along the rim is a turn, through the centre or radial is a slide', () => {
  const r = 28;
  assert.equal(dragMode(22, 0, 0, 5, r), 'turn'); // right edge, moving down
  assert.equal(dragMode(-22, 0, 0, -5, r), 'turn'); // left edge, moving up
  assert.equal(dragMode(0, -22, 5, 0, r), 'turn'); // top, moving right
  assert.equal(dragMode(0, -22, 0, -5, r), 'slide'); // top, moving up: away from the centre
  assert.equal(dragMode(22, 0, -5, 0, r), 'slide'); // right edge, moving in
  assert.equal(dragMode(3, 2, 0, -5, r), 'slide'); // near the centre: always up/down
  assert.equal(dragMode(10, 0, 0, 5, r), 'slide'); // inside 40 % of the radius
});

test('knob turn: clockwise on screen is positive, also across the left side where the angle wraps', () => {
  assert.equal(Math.round(turned(22, 0, 0, 22)), 90); // right -> bottom
  assert.equal(Math.round(turned(0, 22, 22, 0)), -90); // bottom -> right
  assert.equal(Math.round(turned(0, -22, 22, 0)), 90); // top -> right
  assert.equal(Math.round(turned(-22, -1, -22, 1)), -5); // left side, moving down = anticlockwise
  assert.equal(Math.round(turned(-22, 1, -22, -1)), 5); // left side, moving up = clockwise
});
