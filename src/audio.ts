// Tone analysis: listens to the device's USB audio, draws the spectrum and compares two 3-second snapshots per band.
// The tone check (#14, src/tone/measure.ts) measures a riff twice and a note dying away, and compares that with a
// reference the player saved with "Onthoud voor artiest".

import { $, $btn, $in, $sel, announce, esc, setStatus, sleep, store, waitFor } from './lib/dom.ts';
import { dev, DEVICES } from './ui/devices/index.ts';
import { date, t, type Key } from './i18n/index.ts';
import { app, on, vals } from './state.ts';
import { audioFailure, failMain, showFailure } from './ui/fail.ts';
import { setKnob } from './ui/knobs.ts';
import { closeSheet, openedSheet, openSheet } from './ui/sheet.ts';
import { score } from './tone/score.ts';
import { typeRef } from './tone/type-ranges.ts';
import { pickupNow } from './ui/result.ts';
import { startTune, tuneStep, MAX_ROUNDS, TUNE_KNOBS, type Knobs } from './tone/tune.ts';
import { CATS, GTR, isCategory } from './tone/data.ts';
import {
  advice, BAND_FLOOR_DB, BANDS, captureOf, cleanRefs, compare, findRef, frameStats, fromRecording, measurement, sustain, take, unsteady, withoutRef, withRef,
  type Capture, type FrameStats, type Measurement, type Metric, type ToneRef,
} from './tone/measure.ts';

/** Why the input did not open: access refused, no input at all, one that is taken, a page that gets no microphone (such as
 *  one over plain http), or one that went away; 'other' for anything else. `detail` is the
 *  browser's own message. */
export interface AudioFail { why: 'blocked' | 'none' | 'busy' | 'unsupported' | 'lost' | 'other'; detail?: string }

const whyOf = (e: Error): AudioFail['why'] =>
  !navigator.mediaDevices ? 'unsupported'
  : e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'blocked'
  : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'none'
  : e.name === 'NotReadableError' || e.name === 'AbortError' ? 'busy' : 'other';

let actx: AudioContext | null = null;
let an: AnalyserNode | null = null;
let fbuf = new Float32Array(0);
let tbuf = new Float32Array(0);
/** Frames of the tone check while it records. */
let measuring: FrameStats[] | null = null;
/** The label of the open audio input. */
let inputLabel = '';
let src: MediaStreamAudioSourceNode | null = null;
let stream: MediaStream | null = null;
/** Counts closeInput(): an input that is still opening then does not stay open. */
let closes = 0;
let snapA: number[] | null = null;
let snapB: number[] | null = null;
let collecting: { s: number[]; spectrum: number[]; n: number } | null = null;
let tick = 0;
let traceA: number[] | null = null;
let traceB: number[] | null = null;
let frozen = false;
let lastDraw = -Infinity;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const points = 160;
const freq = (i: number) => 40 * 400 ** (i / points);

// Keep a peak per logarithmic interval, then average the captured power across frames.
function spectrum(hz: number): number[] {
  return Array.from({ length: points }, (_, i) => {
    const start = Math.round(freq(i) / hz);
    const end = Math.max(start + 1, Math.round(freq(i + 1) / hz));
    let peak = -Infinity;
    for (let k = start; k < end && k < fbuf.length; k++) peak = Math.max(peak, fbuf[k]);
    return 10 ** (peak / 10);
  });
}
let lastRel: number[] | null = null;

/** Opens the audio input; null when it is open, else why not. */
async function openAudio(id: string): Promise<AudioFail | null> {
  const st = 'audSt';
  try {
    actx = actx || new AudioContext();
    actx.resume().catch(() => {}); // still inside the click: iOS only starts audio after a gesture
    if (stream) stream.getTracks().forEach((t) => t.stop());
    const before = closes;
    const opened = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (before !== closes) {
      opened.getTracks().forEach((t) => t.stop()); // closeInput() came first
      return null;
    }
    stream = opened;
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    const curId = stream.getAudioTracks()[0].getSettings().deviceId;
    const k = devs.find((d) => dev().audioMatch.test(d.label));
    if (!id && k && k.deviceId !== curId) return openAudio(k.deviceId); // pick the device's own input automatically
    listInputs(devs, curId);
    await actx.resume();
    if (src) src.disconnect();
    src = actx.createMediaStreamSource(stream);
    if (!an) {
      an = actx.createAnalyser();
      an.fftSize = 8192;
      an.smoothingTimeConstant = 0.6;
      fbuf = new Float32Array(an.frequencyBinCount);
      tbuf = new Float32Array(an.fftSize);
      requestAnimationFrame(frame);
    }
    $('plot').hidden = false;
    $('audTools').hidden = false;
    src.connect(an); // deliberately not to the speakers: no feedback
    $('audFail').hidden = true; // also when the tone match opened it
    $('audBtn').hidden = false;
    const label = devs.find((d) => d.deviceId === curId)?.label || '';
    inputLabel = label;
    const match = dev().audioMatch.test(label);
    setStatus(
      st,
      match ? t('audio.listening', { label }) + ' ' + t('audio.play') : t('audio.listening', { label }) + ' ' + dev().audioHint,
      match ? 'ok' : 'err',
    );
    $btn('snapBtn').disabled = false;
    $btn('measureBtn').disabled = false;
    $btn('tuneBtn').disabled = false;
    return null;
  } catch (e) {
    setStatus(st, '', 'err'); // the lamp; the words are on the card
    return { why: whyOf(e as Error), detail: (e as Error).message };
  }
}

/** Opens the input from the sheet: a failure is a card in the place of the button. */
async function openHere(id = $sel('audSel').value): Promise<void> {
  const card = $('audFail');
  const had = card.contains(document.activeElement) || document.activeElement === $('audBtn');
  const fail = await openAudio(id);
  if (fail) {
    $('audBtn').hidden = true;
    showFailure(card, audioFailure(fail, () => void openHere(), closeSheet));
  }
  // the button that was pressed is gone or made again
  if (had && openedSheet() === 'listen') (fail ? failMain(card) : $btn('audBtn'))?.focus({ preventScroll: true });
}

/** The tone match listens through the input that is open, or opens the chosen one (inside a click: iOS wants that). */
export function listen(): Promise<AudioFail | null> {
  if (!stream?.active || !an) return openAudio($sel('audSel').value);
  actx?.resume().catch(() => {}); // iOS stops the audio of a page in the background
  return Promise.resolve(null);
}

/** Whether the open input still gives sound: false once it is unplugged or its permission is taken back. */
export const inputOpen = (): boolean => !!stream?.active;

/** Lets go of the audio input, for another listener (hear.ts). "Listen" or the tone match opens it again. */
export function closeInput(): void {
  closes++;
  tuneStopped = true; // a running tune goes back to its best tone
  if (!stream) return;
  stream.getTracks().forEach((t) => t.stop());
  stream = null;
  src?.disconnect();
  src = null;
  setStatus('audSt', '');
  for (const id of ['snapBtn', 'measureBtn', 'tuneBtn']) $btn(id).disabled = true;
}

/** Every analyser frame goes to the watcher too, while the tone match is open. */
let watcher: ((frame: FrameStats) => void) | null = null;
export const watchFrames = (cb: typeof watcher): void => {
  watcher = cb;
};

function listInputs(devs: MediaDeviceInfo[], curId: string | undefined): void {
  $('audSel').innerHTML = devs.map((d) => `<option value="${esc(d.deviceId)}">${esc(d.label || t('audio.input'))}</option>`).join('');
  $sel('audSel').value = curId ?? '';
}

// A device plugged in (or switched to class-compliant USB audio) after "Listen" appears without a reload: refresh the
// list and move to the device's own input when the open one is not it.
async function inputsChanged(): Promise<void> {
  if (!stream) return;
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  const curId = stream.getAudioTracks()[0]?.getSettings().deviceId;
  const k = devs.find((d) => dev().audioMatch.test(d.label));
  if (k && k.deviceId !== curId && !dev().audioMatch.test(inputLabel)) {
    await openHere(k.deviceId);
    return;
  }
  listInputs(devs, curId);
}

function frame(): void {
  if (!an || !actx) return;
  an.getFloatFrequencyData(fbuf);
  const hz = actx.sampleRate / an.fftSize;
  const pw = BANDS.map(([, a, b]) => {
    let s = 0;
    for (let k = Math.ceil(a / hz); k <= Math.floor(b / hz) && k < fbuf.length; k++) s += 10 ** (fbuf[k] / 10);
    return s;
  });
  const tot = pw.reduce((x, y) => x + y, 0);
  const lvl = 10 * Math.log10(tot + 1e-20);
  const rel = pw.map((p) => 10 * Math.log10(p / (tot || 1e-20) + 1e-12));
  if (measuring || watcher) {
    an.getFloatTimeDomainData(tbuf);
    const stats = frameStats(performance.now(), fbuf, hz, tbuf);
    measuring?.push(stats);
    watcher?.(stats);
  }
  if (collecting && lvl > -70) {
    const c = collecting;
    c.n++;
    spectrum(hz).forEach((v, j) => (c.spectrum[j] += v));
    pw.forEach((p, j) => (c.s[j] += p / tot));
  }
  if (++tick % 6 === 0) {
    lastRel = lvl > -70 ? rel : null;
    renderBands();
  }
  const now = performance.now();
  if (!frozen && now - lastDraw >= (reduced.matches ? 500 : 33)) {
    draw(lvl > -70 ? spectrum(hz) : null);
    lastDraw = now;
  }
  requestAnimationFrame(frame);
}

function draw(live: number[] | null): void {
  const c = $<HTMLCanvasElement>('spec');
  const x = c.getContext('2d');
  if (!x || !c.clientWidth) return;
  const w = c.clientWidth;
  const h = c.clientHeight;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  if (c.width !== Math.round(w * scale) || c.height !== Math.round(h * scale)) {
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
  }
  x.setTransform(scale, 0, 0, scale, 0, 0);
  x.clearRect(0, 0, w, h);
  const px = (f: number) => 30 + Math.log(f / 40) / Math.log(400) * (w - 44);
  const py = (db: number) => 10 + Math.min(1, Math.max(0, -db / 100)) * (h - 34);
  x.font = '11px system-ui';
  x.fillStyle = '#9da5b2';
  x.strokeStyle = '#2c323b';
  x.lineWidth = 1;
  x.beginPath();
  for (const db of [-20, -40, -60, -80]) {
    x.fillText(String(db), 2, py(db) + 4);
    x.moveTo(30, py(db));
    x.lineTo(w - 12, py(db));
  }
  x.textAlign = 'center';
  for (const f of w < 500 ? [100, 500, 2000, 10000] : [100, 250, 500, 1000, 2000, 5000, 10000]) {
    x.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), px(f), h - 6);
    x.moveTo(px(f), 10);
    x.lineTo(px(f), h - 24);
  }
  x.stroke();
  x.textAlign = 'start';
  function line(ctx: CanvasRenderingContext2D, data: number[], colour: string, dashed = false): void {
    ctx.beginPath();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.setLineDash(dashed ? [5, 4] : []);
    data.forEach((v, i) => ctx.lineTo(px(freq(i)), py(10 * Math.log10(v + 1e-12))));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (traceA) line(x, traceA, '#f4f6fb', true);
  if (traceB) line(x, traceB, '#65baff');
  if (live) line(x, live, '#ffb444');
}

/** One decimal, and never "-0.0". */
const f1 = (v: number | null | undefined): string => (v == null ? '–' : v.toFixed(1).replace(/^-0\.0$/, '0.0'));
/** A difference: with a plus when it is more, and no sign when it rounds to nothing. */
const change = (d: number): string => (Number(f1(d)) > 0 ? '+' : '') + f1(d);

function renderBands(): void {
  $('bandT').innerHTML = BANDS.map((b, j) => {
    const d = snapA && snapB ? snapB[j] - snapA[j] : null;
    const colour = d == null || Math.abs(d) < 1.5 ? 'inherit' : d > 0 ? 'var(--ok)' : 'var(--hot)';
    return `<tr><td>${t(`band.${b[0]}`)} <span style="color:var(--mute)">${b[1]}–${b[2] >= 1000 ? b[2] / 1000 + 'k' : b[2]} Hz</span></td><td>${f1(lastRel?.[j])}</td><td>${f1(snapA?.[j])}</td><td>${f1(snapB?.[j])}</td><td style="color:${colour}">${d == null ? '–' : change(d)}</td><td>${t(`bandKnob.${b[0]}`)}</td></tr>`;
  }).join('');
}

function snapshot(): void {
  const st = 'audSt';
  $btn('snapBtn').disabled = true;
  collecting = { s: BANDS.map(() => 0), spectrum: Array(points).fill(0), n: 0 };
  setStatus(st, t('snap.recording'));
  setTimeout(() => {
    const c = collecting as { s: number[]; spectrum: number[]; n: number };
    collecting = null;
    $btn('snapBtn').disabled = !inputOpen();
    if (c.n < 20) {
      setStatus(st, t('snap.silent'), 'err');
      return;
    }
    const avg = c.s.map((v) => 10 * Math.log10(v / c.n + 1e-12));
    const curve = c.spectrum.map(v => v / c.n);
    if (!traceA) traceA = curve;
    else {
      if (traceB) traceA = traceB;
      traceB = curve;
    }
    $('legend').textContent = traceB ? t('snap.legendAB') : '┄ A';
    if (frozen) draw(null);
    if (!snapA) snapA = avg;
    else if (!snapB) snapB = avg;
    else {
      snapA = snapB;
      snapB = avg;
    }
    setStatus(st, t('snap.saved', { which: snapB ? 'B' : 'A' }), 'ok');
    renderBands();
    $('snapNote').textContent = snapB
      ? t('snap.noteAB')
      : t('snap.noteA');
  }, 3000);
}

// ---------- Tone check ----------

const RIFF_MS = 4000;
const SUSTAIN_MS = 6000;
/**
 * The start of a riff take is left out: for about 0.2 s the analyser still holds the sound from before (its smoothing
 * and the input's delay), and the player needs a moment to start. Not for the sustained note: its attack is the peak.
 */
const SETTLE_MS = 400;
let skip: (() => void) | null = null;
/** The last measurement, the conditions it was taken in, and the tone that was set (see toneNow). */
let last: { m: Measurement; ctx: Omit<ToneRef, 'at' | 'm'>; tone: string } | null = null;

/** Everything that makes the tone on the page: song, guitar, tone type, knobs and switches, device and rig. */
const toneNow = (): string => JSON.stringify([conditions(), vals, on]);

export const refs = (): ToneRef[] => cleanRefs(store.get('toneRefs', []));

/** What the measurement is taken with: song, guitar, device, input, rig and tone type of this moment. */
export function conditions(): Omit<ToneRef, 'at' | 'm'> {
  const capture: Capture = captureOf(inputLabel, dev().audioMatch);
  return {
    artist: app.cur?.artist ?? '', song: app.cur?.song ?? '', guitar: $sel('gtr').value, device: dev().id, capture,
    rig: dev().targetReady() ? dev().targetLabel() : '', category: $sel('cat').value,
  };
}

/** Records for ms (or until skipped) and returns the frames, without the first settle ms. */
async function record(ms: number, skippable = false, settle = 0): Promise<FrameStats[] | null> {
  measuring = [];
  const from = performance.now() + settle;
  let skipped = false;
  if (skippable) {
    $('measureSkip').hidden = false;
    await new Promise<void>((done) => {
      const t = setTimeout(done, ms);
      skip = () => { skipped = true; clearTimeout(t); done() };
    });
    skip = null;
    $('measureSkip').hidden = true;
  } else await sleep(ms);
  const frames = measuring.filter((f) => f.t >= from);
  measuring = null;
  return skipped ? null : frames;
}

export const REFUSED = { silence: 'check.silence', clipping: 'check.clipping' } as const;

async function measureTone(): Promise<void> {
  const st = 'measureSt';
  if (!an || measuring || tuning) return;
  $btn('measureBtn').disabled = $btn('checkBtn').disabled = true;
  last = null; // a refused or broken-off measurement leaves nothing to keep
  syncSave();
  try {
    setStatus(st, t('check.riff1'));
    const a = take((await record(RIFF_MS + SETTLE_MS, false, SETTLE_MS)) ?? []);
    if (!a.ok) return setStatus(st, t(REFUSED[a.reason]), 'err');
    setStatus(st, t('check.ready2'));
    await sleep(1500);
    setStatus(st, t('check.riff2'));
    const b = take((await record(RIFF_MS + SETTLE_MS, false, SETTLE_MS)) ?? []);
    if (!b.ok) return setStatus(st, t(REFUSED[b.reason]), 'err');
    setStatus(st, t('check.mute'));
    await sleep(2000);
    setStatus(st, t('check.note'));
    const tail = await record(SUSTAIN_MS, true);
    const s = tail ? sustain(tail) : null;
    last = { m: measurement(a.m, b.m, s), ctx: conditions(), tone: toneNow() };
    setStatus(st, t(tail ? 'check.done' : 'check.doneNoDecay'), 'ok');
    showCheck();
  } finally {
    measuring = null;
    $btn('measureBtn').disabled = !inputOpen();
    $btn('checkBtn').disabled = false;
  }
}

const label = (m: Metric): string => t(`metric.${m}` as Key);
const UNIT: Record<Metric, string> = { low: 'dB', lowmid: 'dB', mid: 'dB', high: 'dB', presence: 'dB', centroid: 'Hz', crest: 'dB', decay: 'ms', noise: 'dBFS', harmonics: 'dB' };
const BAND_METRICS = new Set<Metric>(['low', 'lowmid', 'mid', 'high', 'presence']);
const fmt = (m: Metric, v: number): string =>
  BAND_METRICS.has(m) && v <= BAND_FLOOR_DB
    ? `≤ ${BAND_FLOOR_DB} dB` // almost nothing in this band: the exact level would be noise
    : (m === 'centroid' || m === 'decay' ? Math.round(v) : v.toFixed(1)) + ' ' + UNIT[m];
const guitarName = (id: string): string => (Object.hasOwn(GTR, id) ? GTR[id].name : $sel('gtr').querySelector<HTMLOptionElement>(`option[value="${CSS.escape(id)}"]`)?.textContent || t('ref.otherGuitar'));
const deviceName = (id: string): string => (Object.hasOwn(DEVICES, id) ? DEVICES[id as keyof typeof DEVICES].short : id);
export const describe = (r: ToneRef): string =>
  r.capture === 'file' ? `${r.song || t('ref.allSongs')} · ${t('ref.file')} · ${date(r.at)}` :
  `${r.song || t('ref.allSongs')} · ${guitarName(r.guitar)} · ${deviceName(r.device)} · ${r.capture === 'usb' ? t('ref.usb') : t('ref.mic')} · ${date(r.at)}`;

function showCheck(): void {
  renderRefs();
  if (!last) return;
  $('measureOut').hidden = false;
  const { m, ctx } = last;
  const out: string[] = [];
  if (unsteady(m)) out.push(`<p class="note">${esc(t('check.unsteady'))}</p>`);
  if (!ctx.artist) out.push(`<p>${esc(t('check.noSong'))}</p>`);
  else {
    const found = findRef(refs(), ctx);
    if (!found.ref) {
      out.push(`<p>${esc(t('check.noRef', { artist: ctx.artist }))}</p>`);
      if (found.other.length) out.push(`<p class="note">${esc(t(found.other.length === 1 ? 'check.otherOne' : 'check.otherMany', { n: found.other.length, list: found.other.map(describe).join('; ') }))}</p>`);
    } else {
      const rows = compare(m, found.ref.m);
      const { lines, tryFirst } = advice(rows);
      out.push(`<p class="note">${esc(t('check.ref', { ref: describe(found.ref) }))}</p>`);
      if (found.changed.length) out.push(`<p class="note">${esc(t('check.changed', { list: found.changed.join(', ') }))}</p>`);
      out.push('<ul>' + lines.map((l) => `<li>${esc(l)}</li>`).join('') + '</ul>');
      if (tryFirst) out.push(`<p><b>${esc(tryFirst)}</b></p>`);
      out.push(
        `<div class="bands"><table><thead><tr><th>${t('check.thMeasure')}</th><th>${t('check.thRef')}</th><th>${t('check.thNow')}</th><th>${t('check.thDiff')}</th><th>${t('check.thTol')}</th></tr></thead><tbody>` +
          rows.map((r) => {
            const pct = r.metric === 'centroid' || r.metric === 'decay';
            const d = change(r.diff) + (pct ? ' %' : ' dB');
            return `<tr><td>${label(r.metric)}</td><td>${fmt(r.metric, r.ref)}</td><td>${fmt(r.metric, r.now)}</td><td${r.clear ? ' style="color:var(--accent2)"' : ''}>${d}</td><td>± ${r.tol.toFixed(1)}${pct ? ' %' : ' dB'}</td></tr>`;
          }).join('') + '</tbody></table></div>',
      );
    }
  }
  $('cmpRef').innerHTML = out.join('');
  const cat = isCategory(ctx.category) ? CATS[ctx.category] : t('common.unknown');
  const v = m.v;
  const ofType = typeRef(ctx, pickupNow());
  const fits = ofType && score(compare(m, ofType.m));
  $('cmpType').textContent =
    t(fits ? 'check.typeScore' : 'check.type', {
      type: cat, pct: fits?.percent ?? '',
      list: (['centroid', 'crest', 'decay', 'noise', 'harmonics'] as Metric[]).filter((k) => v[k] != null).map((k) => label(k).toLowerCase() + ' ' + fmt(k, v[k] as number)).join(', '),
    });
}

/** The sheet's save button is there while there is a measurement of this song to keep. */
function syncSave(): void {
  $('measureSave').hidden = !last || !app.cur || last.ctx.artist !== app.cur.artist || last.ctx.song !== app.cur.song;
}

function renderRefs(): void {
  syncSave();
  const artist = app.cur?.artist;
  const mine = artist ? refs().filter((r) => r.artist.toLowerCase() === artist.toLowerCase()) : [];
  $('refList').innerHTML = mine.length
    ? `<h4>${esc(t('ref.listTitle', { artist: artist as string }))}</h4><ul class="reflist">` +
      mine.map((r, i) => `<li><span>${esc(describe(r))}</span><button class="alt" data-ref="${i}" aria-label="${esc(t('ref.removeLabel', { ref: describe(r) }))}">${t('common.remove')}</button></li>`).join('') + '</ul>'
    : '';
  $('refList').querySelectorAll<HTMLButtonElement>('[data-ref]').forEach((b) => {
    b.onclick = () => {
      store.set('toneRefs', withoutRef(refs(), mine[Number(b.dataset.ref)]));
      showCheck();
    };
  });
}

/** Adds a sentence to the send status and says it. */
function addToSend(text: string, urgent = false): void {
  $('sendStatus').textContent += ' ' + text;
  announce(text, urgent);
}

/** Saving the tone also keeps the last measurement as the reference, when the tone is still the one measured. */
function saveRef(): void {
  const cur = app.cur;
  if (!last || !cur) return;
  const { m, ctx, tone } = last;
  if (ctx.artist !== cur.artist || ctx.song !== cur.song) return;
  if (tone !== toneNow()) {
    addToSend(t('ref.notSavedChanged'), true);
    return;
  }
  if (unsteady(m)) {
    addToSend(t('ref.notSavedUnsteady'), true);
    return;
  }
  const ref: ToneRef = { ...ctx, song: $in('refSong').checked ? ctx.song : '', at: Date.now(), m };
  let list = withRef(refs(), ref);
  // kept for the whole artist while on this song: this song's own reference is outdated, or it would still win
  if (!ref.song) list = withoutRef(list, { ...ref, song: ctx.song });
  store.set('toneRefs', list);
  addToSend(t(ref.song ? 'ref.savedSong' : 'ref.saved'));
  showCheck();
}

// ---------- Reference from an audio file ----------

/** At most this much of a recording is measured (from its start). */
const FILE_MAX_S = 90;
/** One analyser frame per this many samples: about the frame rate of the live analysis at 48 kHz. */
const FILE_HOP = 1024;

/**
 * The frames of a recording, as the live analysis would see them: the same analyser settings, played into an offline
 * context that stops every hop to read it. The level is raised or lowered so the loudest sample is at 0.9: a mastered
 * recording sits at full scale, which is not clipping here, and loudness does not count in the comparison anyway.
 */
async function fileFrames(file: File): Promise<FrameStats[]> {
  // an offline context decodes without opening the sound output
  const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
  const rate = decoded.sampleRate;
  const length = Math.min(decoded.length, Math.round(FILE_MAX_S * rate));
  const ctx = new OfflineAudioContext(1, length, rate);
  const source = new AudioBufferSourceNode(ctx, { buffer: decoded });
  let peak = 0;
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const d = decoded.getChannelData(c);
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(d[i]));
  }
  const analyser = new AnalyserNode(ctx, { fftSize: 8192, smoothingTimeConstant: 0.6 });
  source.connect(new GainNode(ctx, { gain: peak > 0 ? 0.9 / peak : 1 })).connect(analyser).connect(ctx.destination);
  const fb = new Float32Array(analyser.frequencyBinCount);
  const tb = new Float32Array(analyser.fftSize);
  const frames: FrameStats[] = [];
  const hz = rate / analyser.fftSize;
  for (let i = analyser.fftSize; i < length - 128; i += FILE_HOP) {
    const at = i / rate;
    ctx.suspend(at).then(() => {
      analyser.getFloatFrequencyData(fb);
      analyser.getFloatTimeDomainData(tb);
      frames.push(frameStats(at * 1000, fb, hz, tb));
      return ctx.resume();
    }).catch(() => {});
  }
  source.start();
  await ctx.startRendering();
  return frames;
}

/** "Referentie uit audiobestand": measures the chosen recording and keeps it as the reference for this song. Only the
 *  measured values are kept, as with a played reference; the sound itself stays where it is. */
async function refFromFile(file: File): Promise<void> {
  const st = 'measureSt';
  const cur = app.cur;
  if (!cur) return setStatus(st, t('check.noSong'), 'err');
  setStatus(st, t('file.reading', { name: file.name }));
  let frames: FrameStats[];
  try {
    frames = await fileFrames(file);
  } catch {
    return setStatus(st, t('file.unreadable', { name: file.name }), 'err');
  }
  const r = fromRecording(frames);
  if (!r.ok) return setStatus(st, t(r.reason === 'silence' ? 'file.silence' : 'file.clipping'), 'err');
  const ref: ToneRef = { artist: cur.artist, song: cur.song, guitar: '', device: '', capture: 'file', rig: '', category: '', at: Date.now(), m: r.m };
  store.set('toneRefs', withRef(refs(), ref));
  setStatus(st, t('file.saved', { name: file.name, song: cur.song }), 'ok');
  showCheck();
}

// ---------- Auto-tune (closed loop) ----------

/** One round of the loop: after a turn the device needs a moment, then two short takes of the riff the player keeps
 *  playing (no pause in between, no sustained note: decay, noise and overtones are not compared). */
const TUNE_SETTLE_MS = 800;
const TUNE_TAKE_MS = 3000;
let tuning = false;
let tuneStopped = false;

function tuneLog(text: string): void {
  const li = document.createElement('li');
  li.textContent = text;
  $('tuneLog').append(li);
}

/** Puts these knobs on the page and, with "Adjust live" on, on the device. */
function setKnobs(knobs: Knobs): void {
  for (const [k, v] of Object.entries(knobs)) if (vals[k] !== v) setKnob(k, v);
}

/** The knob's name as the device shows it. */
export function knobName(k: string): string {
  for (const g of Object.values(dev().groups())) if (g.p[k]) return g.p[k][1];
  return k;
}

/** Whether a turned knob still reaches the device: its safety checks can switch live editing off at any moment. */
const canTune = (): boolean => $in('live').checked && dev().targetReady();

/** Waits until the device has the last turn, so that the next take measures it; false when it did not get there. */
async function landed(): Promise<boolean> {
  return (await waitFor(() => !canTune() || !dev().livePending(), 8000)) && canTune();
}

async function autoTune(): Promise<void> {
  const st = 'tuneSt';
  if (!an || measuring || tuning) return;
  const ctx = conditions();
  if (!ctx.artist) return setStatus(st, t('tune.noSong'), 'err');
  const ref = findRef(refs(), ctx).ref;
  if (!ref) return setStatus(st, t('tune.noRef', { artist: ctx.artist }), 'err');
  if (dev().unchecked) return setStatus(st, t('cc.noTune'), 'err');
  if (dev().id === 'manual' || !canTune()) return setStatus(st, t('tune.noLive'), 'err');
  const knobs = Object.values(dev().groups()).flatMap((g) => Object.keys(g.p)).filter((k) => k in TUNE_KNOBS && k in vals);
  if (!knobs.length) return setStatus(st, t('tune.noKnobs'), 'err');

  tuning = true;
  tuneStopped = false;
  $btn('tuneBtn').disabled = true;
  $btn('measureBtn').disabled = $btn('checkBtn').disabled = true;
  $('tuneStop').hidden = false;
  $('tuneLog').textContent = '';
  let state = startTune(knobs);
  // the page's knobs are no longer the device's: turn nothing more and claim no result
  const lost = () => setStatus(st, t('tune.lostLive'), 'err');
  try {
    for (let n = 1; ; n++) {
      setStatus(st, t('tune.round', { n, max: MAX_ROUNDS }));
      if (!(await landed())) return lost();
      await sleep(TUNE_SETTLE_MS);
      if (tuneStopped) break;
      const now: Knobs = Object.fromEntries(knobs.map((k) => [k, vals[k]]));
      const a = take((await record(TUNE_TAKE_MS + SETTLE_MS, false, SETTLE_MS)) ?? []);
      const b = a.ok ? take((await record(TUNE_TAKE_MS)) ?? []) : a;
      if (!canTune()) return lost();
      if (tuneStopped) break;
      if (!a.ok || !b.ok) {
        if (state.best) setKnobs(state.best.knobs);
        if (!(await landed())) return lost();
        setStatus(st, t(REFUSED[(!a.ok ? a : b as { reason: 'silence' | 'clipping' }).reason]), 'err');
        return;
      }
      const out = tuneStep(state, now, compare(measurement(a.m, b.m), ref.m));
      if (!out) return;
      state = out.state;
      const { next } = out;
      if (next.kind === 'done') {
        setKnobs(next.knobs);
        if (!(await landed())) return lost();
        const key = next.why === 'matched' ? 'tune.matched' : next.why === 'converged' ? 'tune.converged' : 'tune.rounds';
        setStatus(st, t(key, { score: next.percent, max: MAX_ROUNDS }), next.why === 'rounds' ? undefined : 'ok');
        return;
      }
      tuneLog(t('tune.turn', { n, score: next.percent, knob: knobName(next.knob), from: next.from.toFixed(1), to: next.to.toFixed(1) }));
      setKnobs(next.knobs);
    }
    // stopped by the player: back to the best tone measured
    if (!canTune()) return lost();
    if (state.best) setKnobs(state.best.knobs);
    if (!(await landed())) return lost();
    setStatus(st, t('tune.stopped'));
  } finally {
    tuning = false;
    measuring = null;
    $('tuneStop').hidden = true;
    $btn('tuneBtn').disabled = !inputOpen();
    $btn('measureBtn').disabled = !inputOpen();
    $btn('checkBtn').disabled = false;
  }
}

export function initAudio(): void {
  renderBands();
  $('measureBtn').onclick = () => void measureTone();
  $('measureSkip').onclick = () => skip?.();
  $('tuneBtn').onclick = () => void autoTune();
  $in('refFile').onchange = () => {
    const f = $in('refFile').files?.[0];
    $in('refFile').value = ''; // the same file again is a new choice
    if (f) void refFromFile(f);
  };
  $('tuneStop').onclick = () => { tuneStopped = true; };
  // after the save sheet saved the settings and set the status
  document.addEventListener('tonepair:saved', () => {
    saveRef();
    if (!last) return;
    $('measureSt').textContent = $('sendStatus').textContent;
    $('measureSt').className = 'status';
  });
  // the references shown follow the song
  new MutationObserver(renderRefs).observe($('song'), { childList: true, characterData: true, subtree: true });
  $('freeze').onclick = () => {
    frozen = !frozen;
    $('freeze').setAttribute('aria-pressed', String(frozen));
    $('freeze').textContent = frozen ? t('audio.resume') : t('audio.freeze');
  };
  $('listenBtn').onclick = () => openSheet('listen');
  $('audBtn').onclick = $('audSel').onchange = () => void openHere();
  // the same as the save button in the bar behind this sheet: the save sheet takes this one's place
  $('measureSave').onclick = () => {
    if ($btn('saveBtn').disabled || !app.cur) return;
    $btn('saveBtn').click();
  };
  $('snapBtn').onclick = snapshot;
  navigator.mediaDevices?.addEventListener('devicechange', () => void inputsChanged());
}
