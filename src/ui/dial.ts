// Reading a drag on a rotary knob. No DOM, so it can be unit-tested.

/** 'turn': the pointer moves around the knob and the knob follows it. 'slide': straight up or down, up is more. */
export type DragMode = 'turn' | 'slide';

/** Degrees of rotation for the full 0-10 range (the arc drawn in knobs.ts). */
export const SWEEP = 270;

/**
 * Chooses how to read a drag from its first few pixels. (sx, sy) is where the pointer went down relative to the
 * knob's centre, (dx, dy) the first movement and r the knob's radius; y grows downwards, as on screen.
 * Near the centre a direction around the knob means nothing, so that is always a slide. Further out, a movement
 * along the rim is a turn and a movement towards or away from the centre is a slide.
 */
export function dragMode(sx: number, sy: number, dx: number, dy: number, r: number): DragMode {
  if (Math.hypot(sx, sy) < r * 0.4) return 'slide';
  const along = Math.abs(sx * dy - sy * dx);
  const across = Math.abs(sx * dx + sy * dy);
  return along > across ? 'turn' : 'slide';
}

/** Clockwise angle in degrees from point a to point b around the centre, between -180 and 180. */
export function turned(ax: number, ay: number, bx: number, by: number): number {
  const deg = ((Math.atan2(by, bx) - Math.atan2(ay, ax)) * 180) / Math.PI;
  return ((deg + 540) % 360) - 180;
}
