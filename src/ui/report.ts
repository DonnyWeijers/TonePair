// "Report a problem" (#51): the sheet that shows the whole report before anything is done with it. The text in the box is
// exactly what is shared, copied or downloaded. The page sends it nowhere: the player picks where it goes.
// Opened by every button with data-report: the footer, the device sheet, the check table and the failure cards.

import { announce, demoActive, $, $in, $sel } from '../lib/dom.ts';
import { saveFile } from '../lib/download.ts';
import { APP } from '../lib/env.ts';
import { noteError, seenErrors } from '../lib/errors.ts';
import { hidden } from '../lib/private.ts';
import { getLang, LANGS, t } from '../i18n/index.ts';
import { composeReport, type ReportLog } from '../report.ts';
import { app } from '../state.ts';
import { GTR } from '../tone/data.ts';
import { dev, DEVICES } from './devices/index.ts';
import type { DeviceId } from '../devices/device.ts';
import { ownGuitars, recentSongs } from './result.ts';
import { openSheet } from './sheet.ts';
import { lastEnded } from './verification.ts';

/** What the app knows (PageView.swift "readLog"): its version, the system and its log of devices, ports and crashes. */
interface AppSide {
  version: string;
  system: string;
  lines: string[];
}
let appSide: AppSide | null = null;

const native = () => (APP ? window.webkit?.messageHandlers?.tmApp : undefined);

async function readApp(): Promise<void> {
  try {
    const got = (await native()?.postMessage({ op: 'readLog' })) as Partial<AppSide> | undefined;
    if (got) appSide = { version: String(got.version ?? ''), system: String(got.system ?? ''), lines: Array.isArray(got.lines) ? got.lines.map(String) : [] };
  } catch {
    /* the report goes without it */
  }
}

/** The pickup type of the chosen guitar: its own name is the player's. */
function pickups(): string {
  const id = $sel('gtr').value;
  const base = ownGuitars().find((g) => g.id === id)?.base ?? id;
  return Object.hasOwn(GTR, base) ? GTR[base].name : t('common.unknown');
}

function songs(): string[] {
  const list = [...(app.cur && !app.cur.typed ? [app.cur] : []), ...recentSongs()].map((s) => `${s.artist} – ${s.song}`);
  return [...new Set(list)];
}

function paint(): void {
  const d = dev();
  const send = lastEnded();
  const logs: ReportLog[] = d.log?.() ?? [];
  if (appSide?.lines.length) logs.push({ title: t('report.appLog'), lines: appSide.lines });
  const text = composeReport({
    version: document.querySelector<HTMLMetaElement>('meta[name="version"]')?.content || '?',
    app: APP ? appSide?.version || window.ToneMatchApp?.version || '?' : '',
    system: appSide?.system || navigator.userAgent,
    device: d.reportName ?? d.name, link: d.link(), demo: demoActive(),
    guitar: pickups(), language: LANGS[getLang()],
    what: $<HTMLTextAreaElement>('repWhat').value,
    send: send && { ...send, device: DEVICES[send.device as DeviceId].reportName ?? DEVICES[send.device as DeviceId].short }, errors: seenErrors(), logs,
    songs: $in('repSongs').checked ? songs() : null,
  }, hidden());
  $('repText').textContent = text;
  $('repSize').textContent = t('report.size', { n: Math.max(1, Math.round(new Blob([text]).size / 1024)) });
}

const say = (text: string, bad = false): void => {
  $('repSt').textContent = text;
  $('repSt').className = 'status' + (bad ? ' err' : ' ok');
  announce(text, bad);
};

/** On the clipboard; in the app through the app, as a web view may refuse. */
async function copy(done: string): Promise<void> {
  const text = $('repText').textContent ?? '';
  try {
    const n = native();
    if (n) await n.postMessage({ op: 'copy', text });
    else await navigator.clipboard.writeText(text);
    say(done);
  } catch {
    say(t('report.copyFailed'), true);
  }
}

async function openReport(): Promise<void> {
  $('repSt').textContent = '';
  paint();
  openSheet('report');
  $('repText').scrollTop = 0;
  if (native()) {
    await readApp();
    paint();
  }
}

export function initReport(): void {
  addEventListener('error', (e) => {
    // the line and column, not the address: that of a saved copy holds the player's folder
    if (e.message) noteError(`${e.message} (${e.lineno}:${e.colno})`);
  });
  addEventListener('unhandledrejection', (e) => {
    const why: unknown = e.reason;
    noteError(why instanceof Error ? `${why.name}: ${why.message}` : String(why));
  });
  document.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest?.('[data-report]')) void openReport();
  });
  $('repGoT').textContent = t(APP ? 'report.share' : 'report.download');
  $('repGo').classList.toggle('share', APP);
  $('repNote').textContent = t(APP ? 'report.noteApp' : 'report.noteWeb');
  $('repWhat').oninput = $('repSongs').onchange = paint;
  $('repGo').onclick = () => void saveFile(t('report.file'), $('repText').textContent ?? '', 'text/plain')
    .catch((err: unknown) => say(t('report.saveFailed', { error: (err as Error).message }), true));
  $('repCopy').onclick = () => void copy(t('report.copied'));
  // the link itself opens GitHub, with an empty form; the copy starts in the same tap
  $('repGit').onclick = () => void copy(t('report.copiedGit'));
}
