// Motion helpers. The animations are CSS (style.css); this only starts them. Display only: nothing here is waited
// for, and with reduced motion the CSS ends every animation, so these calls change nothing the user sees.

import { $ } from '../lib/dom.ts';

/** Plays a CSS animation again: the class goes, the layout is read once, the class comes back. */
export function replay(el: Element, cls: string): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

const centre = (id: string): [number, number] | null => {
  const r = $(id).getBoundingClientRect();
  return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null;
};

/** A verified send: a pulse travels from the send button to the device chip, which then glows once. */
export function sendPulse(): void {
  const from = centre('sendBtn');
  const to = centre('ledMidi');
  if (!from || !to) return;
  const pulse = $('pulse');
  for (const [name, v] of [['x0', from[0]], ['y0', from[1]], ['x1', to[0]], ['y1', to[1]]] as const) pulse.style.setProperty('--' + name, v + 'px');
  replay(pulse, 'go');
  replay($('pillMidi'), 'land');
}
