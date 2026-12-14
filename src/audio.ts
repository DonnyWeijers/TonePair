// Tone analysis: listens to the device's USB audio, draws the spectrum and compares two 3-second snapshots per band.
// The tone check (#14, src/tone/measure.ts) measures a riff twice and a note dying away, and compares that with a
// reference the player saved with "Onthoud voor artiest".

import { $, $btn, $in, $sel, esc, setStatus, sleep, store } from './lib/dom.ts';
import { dev, DEVICES } from './devices/index.ts';
import { app, on, vals } from './state.ts';
import { CATS, GTR, isCategory } from './tone/data.ts';
import {
  advice, BAND_FLOOR_DB, BANDS, captureOf, cleanRefs, compare, findRef, frameStats, measurement, sustain, take, unsteady, withoutRef, withRef,
  type Capture, type FrameStats, type Measurement, type Metric, type ToneRef,
} from './tone/measure.ts';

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

async function openAudio(id: string): Promise<void> {
  const st = 'audSt';
  try {
    actx = actx || new AudioContext();
    actx.resume().catch(() => {}); // still inside the click: iOS only starts audio after a gesture
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    const curId = stream.getAudioTracks()[0].getSettings().deviceId;
    const k = devs.find((d) => dev().audioMatch.test(d.label));
    if (!id && k && k.deviceId !== curId) return openAudio(k.deviceId); // pick the device's own input automatically
    $('audSel').innerHTML = devs.map((d) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'audio-ingang')}</option>`).join('');
    $sel('audSel').value = curId ?? '';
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
    src.connect(an); // deliberately not to the speakers: no feedback
    const label = devs.find((d) => d.deviceId === curId)?.label || '';
    inputLabel = label;
    const match = dev().audioMatch.test(label);
    setStatus(
      st,
      match ? 'Luistert naar "' + label + '". Speel iets en kijk naar het spectrum.' : 'Luistert naar "' + label + '". ' + dev().audioHint,
      match ? 'ok' : 'err',
    );
    $btn('snapBtn').disabled = false;
    $btn('measureBtn').disabled = false;
  } catch (e) {
    setStatus(st, 'Audio-ingang niet te openen: ' + (e as Error).message + ' (sta de microfoon toe via het slotje in de adresbalk)', 'err');
  }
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
  if (measuring) {
    an.getFloatTimeDomainData(tbuf);
    measuring.push(frameStats(performance.now(), fbuf, hz, tbuf));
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

const f1 = (v: number | null | undefined): string => (v == null ? '–' : v.toFixed(1));

function renderBands(): void {
  $('bandT').innerHTML = BANDS.map((b, j) => {
    const d = snapA && snapB ? snapB[j] - snapA[j] : null;
    const colour = d == null || Math.abs(d) < 1.5 ? 'inherit' : d > 0 ? 'var(--ok)' : 'var(--hot)';
    return `<tr><td>${b[0]} <span style="color:var(--mute)">${b[1]}–${b[2] >= 1000 ? b[2] / 1000 + 'k' : b[2]} Hz</span></td><td>${f1(lastRel?.[j])}</td><td>${f1(snapA?.[j])}</td><td>${f1(snapB?.[j])}</td><td style="color:${colour}">${d == null ? '–' : (d > 0 ? '+' : '') + d.toFixed(1)}</td><td>${b[3]}</td></tr>`;
  }).join('');
}

function snapshot(): void {
  const st = 'audSt';
  $btn('snapBtn').disabled = true;
  collecting = { s: BANDS.map(() => 0), spectrum: Array(points).fill(0), n: 0 };
  setStatus(st, 'Opnemen… speel nu 3 seconden.');
  setTimeout(() => {
    const c = collecting as { s: number[]; spectrum: number[]; n: number };
    collecting = null;
    $btn('snapBtn').disabled = false;
    if (c.n < 20) {
      setStatus(st, 'Te weinig signaal opgevangen. Speel tijdens de opname, of zet het volume van de USB-uitgang op de Stage hoger.', 'err');
      return;
    }
    const avg = c.s.map((v) => 10 * Math.log10(v / c.n + 1e-12));
    const curve = c.spectrum.map(v => v / c.n);
    if (!traceA) traceA = curve;
    else {
      if (traceB) traceA = traceB;
      traceB = curve;
    }
    $('legend').textContent = traceB ? '┄ A  ·  blauw B' : '┄ A';
    if (frozen) draw(null);
    if (!snapA) snapA = avg;
    else if (!snapB) snapB = avg;
    else {
      snapA = snapB;
      snapB = avg;
    }
    setStatus(st, 'Momentopname ' + (snapB ? 'B' : 'A') + ' opgeslagen.', 'ok');
    renderBands();
    $('snapNote').textContent = snapB
      ? 'Waarden zijn het aandeel van elke band in het totaal (dB), dus onafhankelijk van hoe hard je speelt. Groen = B heeft daar meer energie, oranje = minder. Een volgende opname schuift B naar A.'
      : 'Verander nu iets (bijvoorbeeld Treble) en neem een tweede opname om te vergelijken.';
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

const refs = (): ToneRef[] => cleanRefs(store.get('toneRefs', []));

/** What the measurement is taken with: song, guitar, device, input, rig and tone type of this moment. */
function conditions(): Omit<ToneRef, 'at' | 'm'> {
  const capture: Capture = captureOf(inputLabel, dev().id, dev().audioMatch);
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

const REFUSED = {
  silence: 'Te weinig signaal: speel tijdens de opname, of zet het volume van de ingang hoger.',
  clipping: 'De ingang stuurt over (clipping): zet het volume van de ingang of de uitgang van je apparaat lager en meet opnieuw.',
};

async function measureTone(): Promise<void> {
  const st = 'measureSt';
  if (!an || measuring) return;
  $btn('measureBtn').disabled = true;
  last = null; // a refused or broken-off measurement leaves nothing to keep
  try {
    setStatus(st, 'Speel je riff (1 van 2)… 4 seconden.');
    const a = take((await record(RIFF_MS + SETTLE_MS, false, SETTLE_MS)) ?? []);
    if (!a.ok) return setStatus(st, REFUSED[a.reason], 'err');
    setStatus(st, 'Klaar voor de tweede keer…');
    await sleep(1500);
    setStatus(st, 'Speel dezelfde riff nog een keer (2 van 2)… 4 seconden.');
    const b = take((await record(RIFF_MS + SETTLE_MS, false, SETTLE_MS)) ?? []);
    if (!b.ok) return setStatus(st, REFUSED[b.reason], 'err');
    setStatus(st, 'Laat de riff uitklinken en demp de snaren… dan één noot.');
    await sleep(2000);
    setStatus(st, 'Nu: sla één noot aan, laat hem uitklinken en blijf daarna stil… 6 seconden. Of sla dit over.');
    const tail = await record(SUSTAIN_MS, true);
    const s = tail ? sustain(tail) : null;
    last = { m: measurement(a.m, b.m, s), ctx: conditions(), tone: toneNow() };
    setStatus(st, 'Gemeten' + (tail ? '' : ' (zonder uitklinken)') + '.', 'ok');
    showCheck();
  } finally {
    measuring = null;
    $btn('measureBtn').disabled = !an;
  }
}

const LABEL: Record<Metric, string> = {
  low: 'Laag', lowmid: 'Laag-mid', mid: 'Mid', high: 'Hoog', presence: 'Presence', centroid: 'Helderheid (zwaartepunt)',
  crest: 'Pieken boven gemiddelde', decay: 'Uitklinken (20 dB, één noot)', noise: 'Ruis in de stilte (één keer)',
};
const UNIT: Record<Metric, string> = { low: 'dB', lowmid: 'dB', mid: 'dB', high: 'dB', presence: 'dB', centroid: 'Hz', crest: 'dB', decay: 'ms', noise: 'dBFS' };
const BAND_METRICS = new Set<Metric>(['low', 'lowmid', 'mid', 'high', 'presence']);
const fmt = (m: Metric, v: number): string =>
  BAND_METRICS.has(m) && v <= BAND_FLOOR_DB
    ? `≤ ${BAND_FLOOR_DB} dB` // almost nothing in this band: the exact level would be noise
    : (m === 'centroid' || m === 'decay' ? Math.round(v) : v.toFixed(1)) + ' ' + UNIT[m];
const guitarName = (id: string): string => (Object.hasOwn(GTR, id) ? GTR[id].name : $sel('gtr').querySelector<HTMLOptionElement>(`option[value="${CSS.escape(id)}"]`)?.textContent || 'een andere gitaar');
const deviceName = (id: string): string => (Object.hasOwn(DEVICES, id) ? DEVICES[id as keyof typeof DEVICES].short : id);
const describe = (r: ToneRef): string =>
  `${r.song || 'alle nummers'} · ${guitarName(r.guitar)} · ${deviceName(r.device)} · ${r.capture === 'usb' ? 'USB-audio' : 'microfoon'} · ${new Date(r.at).toLocaleDateString('nl-NL')}`;

function showCheck(): void {
  renderRefs();
  if (!last) return;
  $('measureOut').hidden = false;
  const { m, ctx } = last;
  const out: string[] = [];
  if (unsteady(m)) out.push('<p class="note">Je twee opnames verschilden veel: de vergelijking is onzeker. Speel de riff zo gelijk mogelijk en meet opnieuw.</p>');
  if (!ctx.artist) out.push('<p>Zoek eerst een nummer: een referentie hoort bij een artiest.</p>');
  else {
    const found = findRef(refs(), ctx);
    if (!found.ref) {
      out.push(`<p>Nog geen referentie voor ${esc(ctx.artist)} met deze gitaar, dit apparaat en deze ingang. Klinkt het goed? Klik op "Onthoud voor artiest".</p>`);
      if (found.other.length) out.push(`<p class="note">Wel ${found.other.length === 1 ? 'een referentie' : found.other.length + ' referenties'} onder andere omstandigheden, niet te vergelijken: ${found.other.map((r) => esc(describe(r))).join('; ')}.</p>`);
    } else {
      const rows = compare(m, found.ref.m);
      const { lines, tryFirst } = advice(rows);
      out.push(`<p class="note">Referentie: ${esc(describe(found.ref))}.</p>`);
      if (found.changed.length) out.push(`<p class="note">Anders dan bij je referentie: ${found.changed.map(esc).join(', ')}. Dat kan de verschillen verklaren.</p>`);
      out.push('<ul>' + lines.map((l) => `<li>${esc(l)}</li>`).join('') + '</ul>');
      if (tryFirst) out.push(`<p><b>${esc(tryFirst)}</b></p>`);
      out.push(
        '<div class="bands"><table><thead><tr><th>Meting</th><th>Referentie</th><th>Nu</th><th>Verschil</th><th>Telt vanaf</th></tr></thead><tbody>' +
          rows.map((r) => {
            const pct = r.metric === 'centroid' || r.metric === 'decay';
            const d = (r.diff > 0 ? '+' : '') + r.diff.toFixed(1) + (pct ? ' %' : ' dB');
            return `<tr><td>${LABEL[r.metric]}</td><td>${fmt(r.metric, r.ref)}</td><td>${fmt(r.metric, r.now)}</td><td${r.clear ? ' style="color:var(--accent2)"' : ''}>${d}</td><td>± ${r.tol.toFixed(1)}${pct ? ' %' : ' dB'}</td></tr>`;
          }).join('') + '</tbody></table></div>',
      );
    }
  }
  $('cmpRef').innerHTML = out.join('');
  const cat = isCategory(ctx.category) ? CATS[ctx.category] : 'onbekend';
  const v = m.v;
  $('cmpType').textContent =
    `Toontype ${cat}. Hoe elk toontype hoort te meten is nog niet vastgesteld (dat vraagt opnames van beide apparaten), dus hier geen oordeel of percentage. Gemeten: ` +
    (['centroid', 'crest', 'decay', 'noise'] as Metric[]).filter((k) => v[k] != null).map((k) => LABEL[k].toLowerCase() + ' ' + fmt(k, v[k] as number)).join(', ') + '.';
}

function renderRefs(): void {
  const artist = app.cur?.artist;
  const mine = artist ? refs().filter((r) => r.artist.toLowerCase() === artist.toLowerCase()) : [];
  $('refList').innerHTML = mine.length
    ? `<h4>Referenties voor ${esc(artist as string)}</h4><ul class="reflist">` +
      mine.map((r, i) => `<li><span>${esc(describe(r))}</span><button class="alt" data-ref="${i}" aria-label="Verwijder referentie ${esc(describe(r))}">Verwijder</button></li>`).join('') + '</ul>'
    : '';
  $('refList').querySelectorAll<HTMLButtonElement>('[data-ref]').forEach((b) => {
    b.onclick = () => {
      store.set('toneRefs', withoutRef(refs(), mine[Number(b.dataset.ref)]));
      showCheck();
    };
  });
}

/** "Onthoud voor artiest": also keeps the last measurement as the reference, when the tone is still the one measured. */
function saveRef(): void {
  const cur = app.cur;
  if (!last || !cur) return;
  const { m, ctx, tone } = last;
  if (ctx.artist !== cur.artist || ctx.song !== cur.song) return;
  if (tone !== toneNow()) {
    $('sendStatus').textContent += ' De toonmeting is niet bewaard: de toon is veranderd sinds de meting. Meet opnieuw en klik dan nog eens.';
    return;
  }
  if (unsteady(m)) {
    $('sendStatus').textContent += ' De toonmeting is niet bewaard: de twee opnames verschilden te veel.';
    return;
  }
  const ref: ToneRef = { ...ctx, song: $in('refSong').checked ? ctx.song : '', at: Date.now(), m };
  let list = withRef(refs(), ref);
  // kept for the whole artist while on this song: this song's own reference is outdated, or it would still win
  if (!ref.song) list = withoutRef(list, { ...ref, song: ctx.song });
  store.set('toneRefs', list);
  $('sendStatus').textContent += ' De toonmeting is bewaard als referentie' + (ref.song ? ' voor dit nummer.' : '.');
  showCheck();
}

export function initAudio(): void {
  renderBands();
  $('measureBtn').onclick = () => void measureTone();
  $('measureSkip').onclick = () => skip?.();
  // after the page's own handler (ui/result.ts), which saves the settings and sets the status
  $('saveBtn').addEventListener('click', saveRef);
  // the references shown follow the song
  new MutationObserver(renderRefs).observe($('song'), { childList: true, characterData: true, subtree: true });
  $('freeze').onclick = () => {
    frozen = !frozen;
    $('freeze').setAttribute('aria-pressed', String(frozen));
    $('freeze').textContent = frozen ? 'Hervatten' : 'Beeld pauzeren';
  };
  $('audBtn').onclick = () => openAudio($sel('audSel').value);
  $('audSel').onchange = () => openAudio($sel('audSel').value);
  $('snapBtn').onclick = snapshot;
}
