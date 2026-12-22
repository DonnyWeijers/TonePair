// The problem report (#51): plain text the player reads first and then shares, copies or pastes themselves. Nothing here
// sends anything. Names of rigs, ports, tones and guitars are replaced, and so are the songs unless the player adds them.
// No DOM, so it can be unit-tested; src/ui/report.ts gathers the facts and shows the text.

import { t, type Key } from './i18n/index.ts';
import type { SeenError } from './lib/errors.ts';
import { MAX_ERRORS } from './lib/errors.ts';
import type { Kind } from './lib/private.ts';

export interface ReportLog {
  title: string;
  /** Oldest first. */
  lines: string[];
}

/** How the last send ended, kept when the player turns a knob afterwards. */
export interface LastSend {
  at: number;
  /** The device it went to: another one can be chosen since. */
  device: string;
  ok: number;
  total: number;
  /** The settings that did not read back as sent. */
  open: string[];
  /** Set when the send stopped before its read-back. */
  stopped?: boolean;
  /** Set when the device gives no answer: nothing was read back. */
  unchecked?: boolean;
  /** Set when the tone of before the send was put back. */
  restored?: boolean;
}

export interface ReportFacts {
  version: string;
  /** Version of the iPhone and iPad app; '' on the web. */
  app: string;
  system: string;
  device: string;
  link: string;
  demo: boolean;
  /** The pickup type, not the player's own name for the guitar. */
  guitar: string;
  language: string;
  what: string;
  send: LastSend | null;
  errors: readonly SeenError[];
  logs: ReportLog[];
  /** null: not asked for. */
  songs: string[] | null;
}

/** A log is cut to its last lines: a GitHub issue takes 65,536 characters. */
export const MAX_LINES = 120;

const time = (at: number): string => new Date(at).toLocaleTimeString('nl-NL');
/** Rig A … Rig Z, Rig AA. */
const letter = (n: number): string => (n >= 26 ? letter(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));

/** MIDI and Bluetooth bytes: a reply can hold a name, so only what the protocol needs stays. */
function cutBytes(hex: string): string {
  const b = hex.split(' ');
  const starts = (...x: string[]) => x.every((v, i) => b[i].toLowerCase() === v);
  // a Kemper message: the address stays, and the value only when it is a number (function 01)
  const keep = starts('f0', '00', '20', '33') ? (b[6] === '01' && b.length <= 13 ? b.length : 10) : starts('f0') ? 4 : 8;
  return b.length <= keep ? hex : `${b.slice(0, keep).join(' ')} … (${b.length} bytes)`;
}

/** Takes names, songs, addresses and long byte strings out of a text. One redactor per report: a rig keeps its letter. */
export function redactor(known: ReadonlyMap<string, Kind>, songs: boolean): (text: string) => string {
  const words = [...known].filter(([, kind]) => !songs || kind !== 'song').map(([w]) => w).sort((a, b) => b.length - a.length);
  // as whole bytes a name can also be part of a byte string ("be", "40"): there only between quotes
  const names = pattern(words.filter((w) => !PAIRS.test(w) && w.length > 2), words);
  const short = pattern(words.filter((w) => /\p{L}/u.test(w)), []);
  const rigs = new Map<string, string>();
  const label = (word: string): string => {
    const kind = known.get(word);
    if (kind === 'port') return t(/kemper|profiler/i.test(word) ? 'report.portKemper' : 'report.portOther');
    if (kind !== 'rig') return t(kind === 'song' ? 'report.song' : 'report.name');
    if (!rigs.has(word)) rigs.set(word, 'Rig ' + letter(rigs.size));
    return rigs.get(word)!;
  };
  // a label stands in as a number between two private characters until the end, so a rig called "A" does not match "Rig A"
  const labels: string[] = [];
  const mark = (word: string): string => `\uE000${labels.push(label(word)) - 1}\uE001`;
  const swap = (text: string, find: RegExp): string =>
    text.replace(find, (_m, quoted?: string, before = '', word = '') => (quoted ? `"${mark(quoted)}"` : before + mark(word)));
  return (text) =>
    swap(text.replace(URLS, (_m, scheme: string, host: string) => (/^https?$/i.test(scheme) ? `${scheme}://${host}/…` : `${scheme}:…`)), names)
      .split(BYTES) // the odd parts are bytes
      .map((part, i) => (i % 2 ? cutBytes(part) : swap(part, short)))
      .join('')
      .replace(/\uE000(\d+)\uE001/g, (_m, n: string) => labels[+n] ?? '');
}

const URLS = /\b([a-z]+):\/\/([^\s/"'<>)]*)[^\s"'<>)]*/gi;
const BYTES = /(\b[0-9a-f]{2}(?: [0-9a-f]{2}){3,}\b)/gi;
const PAIRS = /^[0-9a-f]{2}(?: [0-9a-f]{2})*$/i;

/** Finds names, longest first, as whole words (a rig called "On" must not eat into "Only"), and `quoted` ones between
 *  quotes. A name of one or two digits is only found there, or it would hit every time and count. No lookbehind: Safari
 *  before 16.4 has none. */
function pattern(words: string[], quoted: string[]): RegExp {
  const plain = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const any = (list: string[]) => list.join('|') || '(?!)';
  const end = (w: string) => plain(w) + (/[\p{L}\p{N}]$/u.test(w) ? '(?![\\p{L}\\p{N}])' : '');
  return new RegExp(`"\\s*(${any(quoted.map(plain))})\\s*"|(^|[^\\p{L}\\p{N}])(${any(words.map(end))})`, 'gu');
}

const block = (title: string, lines: string[]): string[] => ['', title, ...lines.map((x) => '  ' + x)];

export function composeReport(f: ReportFacts, known: ReadonlyMap<string, Kind>): string {
  const clean = redactor(known, !!f.songs);
  // other gear is called what the player typed
  const device = (name: string): string => (known.get(name) === 'name' ? t('report.name') : name);
  const out = [
    ['TonePair ' + f.version, f.app ? t('report.app', { v: f.app }) : t('report.web'), f.system].join(' · '),
    t('report.device', { name: device(f.device), link: f.link }) + (f.demo ? ' · ' + t('report.demo') : ''),
    t('report.guitar', { pickups: f.guitar, language: f.language }),
  ];
  const s = f.send;
  out.push(!s ? t('report.noSend')
    : t(s.stopped ? 'report.sendStopped' : s.unchecked ? 'report.sendOnly' : 'report.send', { time: time(s.at), device: device(s.device), ok: s.ok, total: s.total }));
  if (s?.open.length) out.push('  ' + t('report.open', { list: s.open.join(', ') }));
  if (s?.restored) out.push('  ' + t('report.restored'));
  if (f.what.trim()) out.push(...block(t('report.whatIn'), f.what.trim().split('\n')));
  out.push(...block(t('report.errors', { n: f.errors.length, max: MAX_ERRORS }),
    f.errors.length ? f.errors.map((e) => `${time(e.at)}  ${clean(e.text)}${e.n > 1 ? ` (${e.n}×)` : ''}`) : [t('common.none')]));
  for (const log of f.logs) {
    if (!log.lines.length) continue;
    const last = log.lines.slice(-MAX_LINES);
    const title = t(last.length < log.lines.length ? 'report.logCut' : 'report.log' satisfies Key, { title: log.title, n: log.lines.length, last: last.length });
    out.push(...block(title, last.map(clean)));
  }
  if (f.songs) out.push(...block(t('report.songsIn'), f.songs.length ? f.songs : [t('common.none')]));
  out.push('', t('report.replaced'));
  return out.join('\n') + '\n';
}
