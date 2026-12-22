// State shared by the UI and the devices.

import type { Settings } from './tone/data.ts';

/** A song as found by the search. */
export interface Song {
  song: string;
  artist: string;
  genre: string;
  /** Year of the recording's release, when the search knew it. */
  year?: number;
  /** Not a song from the search: what was typed, with a tone type the user picks (`artist` repeats it). */
  typed?: true;
}

/** Current knob values, ToneMatch scale 0-10, keyed by parameter (gain, bass, dly_mix, ...). */
export const vals: Settings = {};

/** Which effect blocks are switched on, keyed by group (drive, cmp, mod, dly, rev). */
export const on: Record<string, boolean> = {};

export const app: { cur: Song | null } = { cur: null };

/** Kemper effect type per movable block (drive, cmp, mod); 0 or missing = leave the type on the Stage as it is. */
export const fxType: Record<string, number> = {};
/** Blocks whose effect type the user chose themselves ("niet wijzigen" included): a suggestion never replaces it. */
export const fxChosen: Record<string, boolean> = {};
