// Tone analysis: listens to the device's USB audio, draws the spectrum and compares two 3-second snapshots per band.

import { $, $btn, $sel, esc, setStatus } from './lib/dom.ts';
import { dev } from './devices/index.ts';

const BANDS: [name: string, lo: number, hi: number, knob: string][] = [
  ['Laag', 80, 250, 'Bass'],
  ['Laag-mid', 250, 700, 'Mid (laag)'],
  ['Mid', 700, 2000, 'Mid'],
  ['Hoog', 2000, 5000, 'Treble'],
  ['Presence / lucht', 5000, 10000, 'Presence'],
];
let actx: AudioContext | null = null;
let an: AnalyserNode | null = null;
let fbuf = new Float32Array(0);
let src: MediaStreamAudioSourceNode | null = null;
let stream: MediaStream | null = null;
let snapA: number[] | null = null;
let snapB: number[] | null = null;
let collecting: { s: number[]; n: number } | null = null;
let tick = 0;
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
    $('audSel').innerHTML = devs.map((d) => `<option value="${d.deviceId}">${esc(d.label || 'audio-ingang')}</option>`).join('');
    $sel('audSel').value = curId ?? '';
    await actx.resume();
    if (src) src.disconnect();
    src = actx.createMediaStreamSource(stream);
    if (!an) {
      an = actx.createAnalyser();
      an.fftSize = 8192;
      an.smoothingTimeConstant = 0.6;
      fbuf = new Float32Array(an.frequencyBinCount);
      requestAnimationFrame(frame);
    }
    src.connect(an); // deliberately not to the speakers: no feedback
    const label = devs.find((d) => d.deviceId === curId)?.label || '';
    const match = dev().audioMatch.test(label);
    setStatus(
      st,
      match ? 'Luistert naar "' + label + '". Speel iets en kijk naar het spectrum.' : 'Luistert naar "' + label + '". ' + dev().audioHint,
      match ? 'ok' : 'err',
    );
    $btn('snapBtn').disabled = false;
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
    for (let k = Math.ceil(a / hz); k <= Math.floor(b / hz); k++) s += 10 ** (fbuf[k] / 10);
    return s;
  });
  const tot = pw.reduce((x, y) => x + y, 0);
  const lvl = 10 * Math.log10(tot + 1e-20);
  const rel = pw.map((p) => 10 * Math.log10(p / (tot || 1e-20) + 1e-12));
  if (collecting && lvl > -70) {
    const c = collecting;
    c.n++;
    pw.forEach((p, j) => (c.s[j] += p / tot));
  }
  if (++tick % 6 === 0) {
    lastRel = lvl > -70 ? rel : null;
    renderBands();
  }
  draw(hz);
  requestAnimationFrame(frame);
}

function draw(hz: number): void {
  const c = $<HTMLCanvasElement>('spec');
  const x = c.getContext('2d');
  if (!x) return;
  const W = c.width;
  const H = c.height;
  const cs = getComputedStyle(document.documentElement);
  x.clearRect(0, 0, W, H);
  const fx = (f: number) => (Math.log(f / 40) / Math.log(16000 / 40)) * W;
  const fy = (d: number) => H - ((Math.min(-20, Math.max(-110, d)) + 110) / 90) * H;
  x.fillStyle = cs.getPropertyValue('--mute');
  x.font = '11px system-ui';
  for (const f of [100, 250, 500, 1000, 2000, 5000, 10000]) {
    x.fillRect(fx(f), 0, 1, H);
    x.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), fx(f) + 3, 12);
  }
  x.strokeStyle = cs.getPropertyValue('--accent');
  x.lineWidth = 1.5;
  x.beginPath();
  const k0 = Math.ceil(40 / hz);
  for (let k = k0; k * hz < 16000 && k < fbuf.length; k++) {
    const X = fx(k * hz);
    const Y = fy(fbuf[k]);
    if (k === k0) x.moveTo(X, Y);
    else x.lineTo(X, Y);
  }
  x.stroke();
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
  collecting = { s: BANDS.map(() => 0), n: 0 };
  setStatus(st, 'Opnemen… speel nu 3 seconden.');
  setTimeout(() => {
    const c = collecting as { s: number[]; n: number };
    collecting = null;
    $btn('snapBtn').disabled = false;
    if (c.n < 20) {
      setStatus(st, 'Te weinig signaal opgevangen. Speel tijdens de opname, of zet het volume van de USB-uitgang op de Stage hoger.', 'err');
      return;
    }
    const avg = c.s.map((v) => 10 * Math.log10(v / c.n + 1e-12));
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

export function initAudio(): void {
  renderBands();
  $('audBtn').onclick = () => openAudio($sel('audSel').value);
  $('audSel').onchange = () => openAudio($sel('audSel').value);
  $('snapBtn').onclick = snapshot;
}
