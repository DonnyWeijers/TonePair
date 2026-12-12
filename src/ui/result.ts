// Search, the suggested tone card, tone type and guitar chips, and "Onthoud voor artiest".

import { $, $btn, $in, $sel, setStatus, store } from '../lib/dom.ts';
import { dev, readyText } from '../devices/index.ts';
import { previewAmp } from '../devices/amplifi/fx100.ts';
import { fillRigSel } from '../devices/kemper.ts';
import { artistTags, findTracks, normUrl, spotifyTitle, type Track } from '../search.ts';
import { app, on, vals } from '../state.ts';
import { CATS, GTR, isCategory, PRESET, REC, type Settings } from '../tone/data.ts';
import { G } from '../tone/params.ts';
import { knobValues, savedKey, suggest, type SavedTone, type Suggestion } from '../tone/suggest.ts';
import { buildKnobs } from './knobs.ts';

const fillVals = (src: Settings | null, useOffsets = true): void => {
  Object.assign(vals, knobValues(src, useOffsets ? GTR[$sel('gtr').value]?.offsets || {} : {}));
};
const setOn = (c: string): void => {
  for (const g in G) on[g] = isCategory(c) && REC[c].on.includes(g);
};

function chipsFor(sel: string, box: string): void {
  $(box).innerHTML = [...$sel(sel).options]
    .map((o) => `<button type="button" class="chip${o.value === $sel(sel).value ? ' on' : ''}" data-v="${o.value}">${o.textContent}</button>`)
    .join('');
  $(box)
    .querySelectorAll<HTMLButtonElement>('.chip')
    .forEach((b) => {
      b.onclick = () => {
        $sel(sel).value = b.dataset.v as string;
        $sel(sel).dispatchEvent(new Event('change'));
      };
    });
}
const syncChips = (): void => {
  chipsFor('cat', 'catChips');
  chipsFor('gtr', 'gtrChips');
};

function gtrNote(): void {
  const g = GTR[$sel('gtr').value];
  const c = $sel('cat').value;
  $('gtrNote').innerHTML = '<span><b>' + g.name + ':</b> ' + ((isCategory(c) && g.pick[c]) || '') + ' ' + g.note + '</span>';
  syncChips();
  previewAmp(true);
}

const savedTones = (): Record<string, SavedTone> => store.get('artists', {});

function show(j: Suggestion): void {
  fillVals(j.params, !j.saved);
  $('song').textContent = `${j.song || '?'} – ${j.artist || '?'}`;
  $('desc').textContent = j.description || '';
  $('fx').textContent = dev().noteText();
  $sel('cat').value = Object.hasOwn(CATS, j.category) ? j.category : 'crunch';
  setOn($sel('cat').value);
  buildKnobs();
  gtrNote();
  fillRigSel();
  $('result').hidden = false;
}

const analyse = (): Suggestion => {
  const cur = app.cur as NonNullable<typeof app.cur>;
  return suggest(cur, savedTones()[savedKey(cur.artist, $sel('gtr').value)]);
};

async function pick(t: Track): Promise<void> {
  $('cands').innerHTML = '';
  $('aiStatus').textContent = 'Genre ophalen…';
  const tags = await artistTags(t.artistName);
  app.cur = { song: t.trackName, artist: t.artistName, genre: [t.primaryGenreName, tags].filter(Boolean).join(', ') };
  show(analyse());
  setStatus('aiStatus', readyText(), 'ok');
  $btn('goBtn').disabled = false;
}

async function search(): Promise<void> {
  const url = normUrl($in('url').value);
  const st = 'aiStatus';
  $('cands').innerHTML = '';
  if (!url && !$in('term').value.trim()) {
    setStatus(st, 'Link niet herkend. Gebruik Delen > Link kopiëren bij een nummer (geen album of playlist), of vul titel + artiest in bij de zoekterm.', 'err');
    return;
  }
  $btn('goBtn').disabled = true;
  setStatus(st, 'Nummer opzoeken…');
  const title = url ? await spotifyTitle(url) : '';
  const term = [title, $in('term').value.trim()].filter(Boolean).join(' ');
  if (!term) {
    setStatus(st, 'Titel niet automatisch op te halen. Vul hieronder titel + artiest in.', 'err');
    $btn('goBtn').disabled = false;
    return;
  }
  try {
    const res = await findTracks(term);
    if (!res.length) throw new Error('Niets gevonden voor "' + term + '". Probeer titel + artiest in het zoekveld.');
    if (res.length === 1) return pick(res[0]);
    $(st).textContent = 'Welk nummer bedoel je?';
    $('cands').innerHTML = '';
    for (const t of res) {
      const b = document.createElement('button');
      b.className = 'alt';
      b.textContent = `${t.trackName} – ${t.artistName} (${t.primaryGenreName})`;
      b.onclick = () => pick(t);
      $('cands').appendChild(b);
    }
  } catch (e) {
    setStatus(st, 'Mislukt: ' + (e as Error).message + ' (controleer je internetverbinding of vul titel + artiest in het zoekveld in)', 'err');
  }
  $btn('goBtn').disabled = false;
}

export function initResult(): void {
  $('gtr').innerHTML = Object.entries(GTR)
    .map(([k, v]) => `<option value="${k}">${v.name}</option>`)
    .join('');
  $sel('gtr').value = store.get('gtr', 'lp');
  $('live').onchange = () => dev().onLiveToggle();
  $('gtr').onchange = () => {
    store.set('gtr', $sel('gtr').value);
    if (app.cur && !$('result').hidden) show(analyse());
    else gtrNote();
  };
  $('cat').innerHTML = Object.entries(CATS)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join('');
  $('goBtn').onclick = search;
  $('saveBtn').onclick = () => {
    const cur = app.cur;
    if (!cur) return;
    const a = savedTones();
    a[savedKey(cur.artist, $sel('gtr').value)] = { category: $sel('cat').value, params: { ...vals } };
    store.set('artists', a);
    setStatus('sendStatus', 'Opgeslagen voor ' + cur.artist + ' met deze gitaar.', 'ok');
  };
  $('cat').addEventListener('change', () => {
    if (!app.cur || $('result').hidden) return;
    const c = $sel('cat').value;
    if (isCategory(c)) {
      fillVals(PRESET[c]);
      setOn(c);
      buildKnobs();
      gtrNote();
      fillRigSel();
    }
  });
}
