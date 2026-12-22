// What a text on the page can hold of the player's own: names of rigs, ports, tones and guitars, and the songs they
// looked up. t() tells it here when it fills one in, so a problem report (src/report.ts) can take it out of the error
// and log texts again. In memory only.

export type Kind = 'rig' | 'port' | 'name' | 'song';

const MAX = 2000;
const known = new Map<string, Kind>();

export function hide(kind: Kind, value: string): void {
  const v = value.trim();
  if (!v) return;
  // a song that is also the name of something stays hidden when the songs are shown
  const as = kind === 'song' ? known.get(v) ?? kind : kind;
  known.delete(v); // to the end: the oldest goes first
  known.set(v, as);
  if (known.size > MAX) known.delete(known.keys().next().value as string);
}

export const hidden = (): ReadonlyMap<string, Kind> => known;

/** Placeholders that hold something private in every text. */
const ALWAYS: Record<string, Kind> = {
  rig: 'rig', active: 'rig', wanted: 'rig', then: 'rig', now: 'rig', port: 'port',
  artist: 'song', song: 'song', term: 'song', guitar: 'name', file: 'name', set: 'name',
};
/** The texts in which these are private; elsewhere {name} is a knob or an effect, {text} and {target} an answer or a model. */
const NAMED = /^(?:save|share|shared|short|cc|lib|imp|set|guitar|file|amp)\.|^fx\.(?:info|targetLive|log\.liveTone)$/;

/** Called by t() for every text with values in it. */
export function hideParams(key: string, params: Record<string, string | number>): void {
  for (const [p, value] of Object.entries(params)) {
    if (typeof value !== 'string') continue;
    const kind = Object.hasOwn(ALWAYS, p) ? ALWAYS[p]
      : p === 'name' && NAMED.test(key) ? 'name'
      : p === 'title' && key.startsWith('short.') ? 'song'
      : p === 'text' && key === 'diag.answered' ? 'rig'
      : p === 'text' && key === 'fx.log.badFrames' ? 'name'
      : p === 'label' && key === 'audio.listening' ? 'name' // a headset can be called after its owner
      : p === 'target' && key.startsWith('play.') ? 'rig'
      : null;
    if (kind) hide(kind, value);
  }
}
