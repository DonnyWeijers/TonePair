// One saved tone as a link (docs/tone-file.md, "A tone as a link"). The whole tone is in the part after the #, which a
// browser does not send to a server. A link is read into the text of a tone file with one tone, so planImport()
// checks it as it checks a file. No DOM, so it can be unit-tested.

import { GTR } from './data.ts';
import type { OwnGuitar } from './guitars.ts';
import { cleanText, MAX_NAME, type LibraryTone } from './library.ts';
import { typeName } from './params.ts';
import { FORMAT, VERSION } from './tone-file.ts';

/** The knobs in the order of the link. It never changes: a new knob is added at the end. */
export const LINK_KNOBS = ('gate clean_sens dist_sens gain definition clarity power_sagging compressor bass mid treble presence cab_vol cab_hi cab_lo ' +
  'cab_char drv_drive drv_tone drv_vol cmp_int cmp_att mod_rate mod_depth mod_fb mod_mix dly_mix dly_fb dly_lo dly_hi dly_mod rev_mix rev_time ' +
  'rev_damp rev_pre tone').split(' ');
const NONE = '--';

/** Four characters that change when any other one does: a link that was cut off or changed on the way is refused. */
function check(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return ((h >>> 0) % 36 ** 4).toString(36).padStart(4, '0');
}

/** ~ divides the link; some apps write it as %7E, so a name cannot have one. */
const pack = (s: string): string => encodeURIComponent(s.replace(/~/g, '-')).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** The part of the link after "#t=". The player's own guitar goes along as its pickup type only. */
export function toneCode(x: LibraryTone, own: OwnGuitar[]): string {
  const knobs = LINK_KNOBS.map((k) => (k in x.params ? Math.round(x.params[k] * 10).toString(36).padStart(2, '0') : NONE)).join('');
  const effects = Object.entries(x.types ?? {}).map(([g, id]) => g + '.' + id).join('_');
  const guitar = own.find((g) => g.id === x.guitar)?.base ?? (Object.hasOwn(GTR, x.guitar) ? x.guitar : 'hb');
  const body = ['1', x.scope === 'song' ? 's' : 'a', pack(x.artist), pack(x.song), guitar, x.device, x.category, knobs.replace(/(--)+$/, ''), effects, pack(x.name)].join('~');
  return body + '~' + check(body);
}

export const toneLink = (base: string, x: LibraryTone, own: OwnGuitar[]): string => base + '#t=' + toneCode(x, own);

/** The code in a link or in what was typed, or undefined when there is none. */
export const codeIn = (text: string): string | undefined => /#t=([^\s#]+)/.exec(text)?.[1];

/**
 * The tone in a code as the text of a tone file, or why there is none. `mine`: the player's chosen guitar, which the
 * tone goes to when it has the same pickup type.
 */
export function readCode(code: string, mine?: OwnGuitar): { text: string; guitar: string } | 'broken' | 'newer' {
  const parts = code.replace(/%7e/gi, '~').split('~');
  if (parts.length > 1 && /^\d+$/.test(parts[0]) && +parts[0] > 1) return 'newer';
  if (parts.length !== 11 || check(parts.slice(0, 10).join('~')) !== parts[10]) return 'broken';
  const [, scope, artist, song, guitar, device, type, knobs, effects, name] = parts;
  try {
    const values: Record<string, number> = {};
    for (let i = 0; i < knobs.length; i += 2) {
      const v = knobs.slice(i, i + 2);
      if (v === NONE) continue;
      if (!/^[0-9a-z]{2}$/.test(v) || !LINK_KNOBS[i / 2]) return 'broken';
      values[LINK_KNOBS[i / 2]] = parseInt(v, 36) / 10;
    }
    const chosen = effects ? effects.split('_').map((e) => e.split('.')) : [];
    const text = JSON.stringify({
      format: FORMAT,
      version: VERSION,
      tones: [{
        ...(name ? { name: cleanText(decodeURIComponent(name), MAX_NAME) } : {}),
        for: scope === 's' ? 'song' : 'artist',
        artist: decodeURIComponent(artist),
        ...(scope === 's' ? { song: decodeURIComponent(song) } : {}),
        guitar: { type: guitar, ...(mine?.base === guitar ? { name: mine.name, output: mine.trim } : {}) },
        ...(device ? { device } : {}),
        type,
        values,
        // an effect this version does not know is refused by the import, as in a file
        ...(chosen.length ? { effects: Object.fromEntries(chosen.map(([g, id]) => [g, id === '0' ? null : (typeName(g, +id) ?? id)])) } : {}),
      }],
    });
    return { text, guitar };
  } catch {
    return 'broken'; // a % that is not an escape
  }
}
