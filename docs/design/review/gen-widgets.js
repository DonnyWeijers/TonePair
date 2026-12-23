// Boards for the Home Screen widgets of the native app (iPhone and iPad), a page of the design review's board.
// node gen-widgets.js <output folder>   writes <folder>/Wg*.dc.html and <folder>/widgets.json (boards and notes to merge
// into the board's canvas.json).
const fs = require('fs');
const out = process.argv[2].replace(/\/?$/, '/');
const MONO = "'JetBrains Mono', monospace", DISP = "'Space Grotesk', sans-serif", SYS = '-apple-system, Inter, system-ui, sans-serif';
const DARK = { bg: '#0b0c0e', panel: '#15171b', panel2: '#1b1e23', ink: '#eceae6', mute: '#a2a6ad', line: '#262a31', track: '#323741', accent: '#f2a93b', accentT: '#ffcf7a', onAccent: '#1a1206', tint: 'linear-gradient(180deg, rgba(217,134,43,.30), rgba(21,23,27,0) 96px)' };
const LIGHT = { bg: '#f6f4ef', panel: '#ffffff', panel2: '#efece5', ink: '#17181b', mute: '#5c6068', line: '#dedad1', track: '#d6d1c6', accent: '#f2a93b', accentT: '#8a5300', onAccent: '#1a1206', tint: 'linear-gradient(180deg, rgba(242,169,59,.26), rgba(255,255,255,0) 96px)' };
// The tinted Home Screen of iOS 18: one colour, picked by the person. The widget gives up its own colours.
const MONOC = { bg: '#0b0c0e', panel: '#1a1b1d', panel2: '#26282b', ink: '#f2f2f2', mute: '#a9abae', line: '#2e3033', track: '#3a3c40', accent: '#f2f2f2', accentT: '#f2f2f2', onAccent: '#111', tint: 'none' };
const ART = { sultans: 'linear-gradient(135deg,#7a1f1a,#d9862b)', black: 'linear-gradient(135deg,#1a1a1a,#5a5a5a)', bridge: 'linear-gradient(135deg,#1d3b5c,#9fc3d9)', sandman: 'linear-gradient(135deg,#0d2a33,#3f7f86)', hell: 'linear-gradient(135deg,#5c1d1d,#d96b6b)', wing: 'linear-gradient(135deg,#4a3a12,#d9c26b)', smoke: 'linear-gradient(135deg,#2c1d4a,#8a6bd9)' };
const SONGS = [['sultans', 'Sultans of Swing', 'Dire Straits', 'Clean'], ['black', 'Back in Black', 'AC/DC', 'Rhythm drive'], ['bridge', 'Under the Bridge', 'Red Hot Chili Peppers', 'Edge of breakup'], ['smoke', 'Smoke on the Water', 'Deep Purple', 'Crunch'], ['wing', 'Little Wing', 'Jimi Hendrix', 'Edge of breakup'], ['sandman', 'Enter Sandman', 'Metallica', 'High gain'], ['hell', 'Highway to Hell', 'AC/DC', 'Rhythm drive']];
const P = { list: '<path d="M8 6h12M8 12h12M8 18h12"></path><path d="M4 6h.01M4 12h.01M4 18h.01"></path>', book: '<path d="M6 3h12v18l-6-4-6 4z"></path>', ear: '<path d="M7 9a5 5 0 0110 0c0 3-3 4-3 7a3 3 0 01-6 0"></path><path d="M10 9a2 2 0 014 0"></path>', play: '<path d="M8 5l11 7-11 7z"></path>', plus: '<path d="M12 5v14M5 12h14"></path>', search: '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>', knob: '<circle cx="12" cy="12" r="8"></circle><path d="M12 12l4-5"></path>' };
const ico = (n, s = 20, c = 'currentColor', w = 1.9) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const art = (k, s = 36, r = 8) => `<span aria-hidden="true" style="width: ${s}px; height: ${s}px; border-radius: ${r}px; flex: none; background: ${ART[k]}"></span>`;
const clamp = (n) => `display: -webkit-box; -webkit-line-clamp: ${n}; -webkit-box-orient: vertical; overflow: hidden`;
const one = 'white-space: nowrap; overflow: hidden; text-overflow: ellipsis';

function page(title, w, h, body, bg) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&amp;family=JetBrains+Mono:wght@500&amp;family=Space+Grotesk:wght@500;600;700&amp;display=swap" rel="stylesheet">
<style>
body{margin:0;background:${bg}}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
`;
}

// ---------- parts ----------
// A widget: the system's rounded box. A tap anywhere opens the app; nothing in a widget sends.
const wg = (c, w, h, inner, o = {}) => `<div style="position: relative; width: ${w}px; height: ${h}px; flex: none; box-sizing: border-box; overflow: hidden; border-radius: ${o.r || 22}px; padding: ${o.pad || 16}px; background: ${c.panel}; color: ${c.ink}; font: 400 13px/1.25 ${SYS}; ${o.flat ? '' : 'border: 1px solid ' + c.line}">${o.tint === false ? '' : `<div aria-hidden="true" style="position: absolute; inset: 0; background: ${c.tint}"></div>`}<div style="position: relative; height: 100%; display: flex; flex-direction: column">${inner}</div></div>`;
const tag = (c, icon, t) => `<p style="margin: 0; display: flex; align-items: center; gap: 5px; font: 600 12px ${SYS}; color: ${c.accentT}">${ico(icon, 14, 'currentColor', 2.2)}${t}</p>`;
const pill = (c, t, icon = 'play') => `<span style="display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 13px; border-radius: 15px; background: ${c.accent}; color: ${c.onAccent}; font: 600 14px ${SYS}; white-space: nowrap">${ico(icon, 13, 'currentColor', 2.4)}${t}</span>`;
const songRow = (c, s, i, o = {}) => `<div style="display: flex; align-items: center; gap: 9px; min-width: 0">${o.num ? `<span style="width: 14px; flex: none; text-align: right; font: 500 12px ${MONO}; color: ${c.mute}">${i + 1}</span>` : ''}${o.art ? art(s[0], o.art, 7) : ''}<span style="min-width: 0; flex: 1"><b style="display: block; font: 600 ${o.fs || 14}px ${SYS}; ${one}">${s[1]}</b><span style="display: block; font-size: 12px; color: ${c.mute}; ${one}">${o.artist ? s[2] + ' · ' : ''}${s[3]}</span></span></div>`;
// The dial: the brand's own knob, with its value in the middle.
const dial = (c, label, v, s = 50, o = {}) => { const r = s / 2 - 3.5, cx = s / 2, len = 2 * Math.PI * r * 0.75, on = len * v / 10;
  return `<span role="img" aria-label="${label} ${v.toFixed(1)} of 10" style="display: flex; flex-direction: column; align-items: center; gap: 2px; flex: none"><span style="position: relative; width: ${s}px; height: ${s}px"><svg width="${s}" height="${s}" aria-hidden="true" style="transform: rotate(135deg)"><circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${c.track}" stroke-width="${o.sw || 4}" stroke-linecap="round" stroke-dasharray="${len} 999"></circle><circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${c.accent === '#f2a93b' && c === LIGHT ? '#c98112' : c.accent}" stroke-width="${o.sw || 4}" stroke-linecap="round" stroke-dasharray="${on} 999"></circle></svg><span style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font: 500 ${o.fs || Math.round(s * .3)}px ${MONO}">${v.toFixed(1)}</span></span><span style="font: 500 ${o.ls || 11}px/1.15 ${SYS}; color: ${c.mute}">${label}</span></span>`; };
const KN = [['Gain', 1.4], ['Bass', 4.7], ['Mid', 5.0], ['Treble', 6.8], ['Pres.', 5.8]];
const SM = 158, MW = 338, LH = 354;

// ---------- A: a setlist ----------
const setSmall = (c) => wg(c, SM, SM, `${tag(c, 'list', 'Setlist')}<b style="margin-top: 6px; font: 700 18px/1.15 ${DISP}; ${clamp(2)}">Friday rehearsal</b><span style="flex: 1"></span><span style="font-size: 12px; color: ${c.mute}">7 songs · starts with</span><b style="font: 600 14px ${SYS}; ${one}">Sultans of Swing</b>`);
const setMed = (c) => wg(c, MW, SM, `<div style="display: flex; gap: 14px; height: 100%"><div style="width: 112px; flex: none; display: flex; flex-direction: column">${tag(c, 'list', 'Setlist')}<b style="margin-top: 6px; font: 700 18px/1.15 ${DISP}; ${clamp(2)}">Friday rehearsal</b><span style="margin-top: 2px; font-size: 12px; color: ${c.mute}">7 songs</span><span style="flex: 1"></span><span>${pill(c, 'Start')}</span></div><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between">${SONGS.slice(0, 3).map((s, i) => songRow(c, s, i, { num: 1 })).join('')}</div></div>`);
const setLarge = (c) => wg(c, MW, LH, `<div style="display: flex; align-items: flex-start; gap: 10px"><div style="flex: 1; min-width: 0">${tag(c, 'list', 'Setlist')}<b style="display: block; margin-top: 4px; font: 700 20px/1.15 ${DISP}; ${one}">Friday rehearsal</b><span style="font-size: 12px; color: ${c.mute}">7 songs</span></div>${pill(c, 'Start')}</div><div style="flex: 1; margin-top: 12px; display: flex; flex-direction: column; justify-content: space-between">${SONGS.slice(0, 6).map((s, i) => songRow(c, s, i, { num: 1, art: 30 })).join('')}</div><span style="margin-top: 8px; font-size: 12px; color: ${c.mute}">and 1 more</span>`);
const setXL = (c) => wg(c, 716, 342, `<div style="display: flex; gap: 24px; height: 100%"><div style="width: 170px; flex: none; display: flex; flex-direction: column">${tag(c, 'list', 'Setlist')}<b style="margin-top: 6px; font: 700 24px/1.1 ${DISP}; ${clamp(3)}">Friday rehearsal</b><span style="margin-top: 4px; font-size: 13px; color: ${c.mute}">7 songs</span><span style="flex: 1"></span><span>${pill(c, 'Start')}</span></div><div style="flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: column; grid-template-rows: repeat(4, 1fr); column-gap: 20px; align-items: center">${SONGS.map((s, i) => songRow(c, s, i, { num: 1, art: 36, fs: 15 })).join('')}</div></div>`, { pad: 20 });
const setEmpty = (c) => wg(c, SM, SM, `${tag(c, 'list', 'Setlist')}<b style="margin-top: 6px; font: 700 18px/1.15 ${DISP}">No setlist yet</b><span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 5px; font: 600 14px ${SYS}; color: ${c.accentT}">${ico('plus', 15, 'currentColor', 2.4)}Make one</span>`);

// ---------- B: recent tones ----------
const toneSmall = (c, s = SONGS[2]) => wg(c, SM, SM, `${art(s[0], 44, 10)}<span style="flex: 1"></span><b style="font: 700 16px/1.15 ${DISP}; ${clamp(2)}">${s[1]}</b><span style="margin-top: 2px; font-size: 12px; color: ${c.mute}; ${one}">${s[2]}</span><span style="margin-top: 2px; font: 600 12px ${SYS}; color: ${c.accentT}">${s[3]}</span>`);
const toneMed = (c) => wg(c, MW, SM, `${tag(c, 'book', 'Recent tones')}<div style="flex: 1; margin-top: 7px; display: flex; flex-direction: column; justify-content: space-between">${[SONGS[2], SONGS[0], SONGS[5]].map((s) => songRow(c, s, 0, { art: 30, artist: 1 })).join('')}</div>`);
const toneLarge = (c) => wg(c, MW, LH, `${tag(c, 'book', 'Recent tones')}<div style="flex: 1; margin-top: 10px; display: flex; flex-direction: column; justify-content: space-between">${[2, 0, 5, 4, 1, 3].map((k) => songRow(c, SONGS[k], 0, { art: 40, artist: 1, fs: 15 })).join('')}</div>`);
const toneEmpty = (c) => wg(c, SM, SM, `${tag(c, 'book', 'Recent tones')}<b style="margin-top: 6px; font: 700 18px/1.15 ${DISP}">No tones yet</b><span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 5px; font: 600 14px ${SYS}; color: ${c.accentT}">${ico('search', 15, 'currentColor', 2.4)}Find a song</span>`);

// ---------- C: the knobs of the last tone ----------
const knobSmall = (c) => wg(c, SM, SM, `<b style="flex: none; font: 600 12px/16px ${SYS}; color: ${c.accentT}; ${one}">Under the Bridge</b><div style="flex: 1; min-height: 0; margin-top: 5px; display: grid; grid-template-columns: repeat(2, 1fr); align-content: space-between; justify-items: center">${KN.slice(0, 4).map(([l, v]) => dial(c, l, v, 38, { fs: 12 })).join('')}</div>`, { pad: 13 });
const knobMed = (c) => wg(c, MW, SM, `<div style="display: flex; align-items: center; gap: 10px">${art('bridge', 34, 8)}<span style="flex: 1; min-width: 0"><b style="display: block; font: 700 16px/1.15 ${DISP}; ${one}">Under the Bridge</b><span style="display: block; font-size: 12px; color: ${c.mute}; ${one}">Edge of breakup · neck pickup</span></span></div><div style="flex: 1; display: flex; align-items: flex-end; justify-content: space-between">${KN.map(([l, v]) => dial(c, l, v, 52)).join('')}</div>`);
const knobEmpty = (c) => wg(c, SM, SM, `${tag(c, 'knob', 'Knobs')}<b style="margin-top: 6px; font: 700 18px/1.15 ${DISP}">No tone open yet</b><span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 5px; font: 600 14px ${SYS}; color: ${c.accentT}">${ico('search', 15, 'currentColor', 2.4)}Find a song</span>`);
// StandBy: the iPhone on its side on a charger. Two small widgets, drawn larger, on black.
const standBy = () => { const c = { ...DARK, panel: '#000', line: '#000', tint: 'none' };
  const big = (inner) => `<div style="width: 300px; height: 300px; box-sizing: border-box; padding: 6px; display: flex; flex-direction: column; color: #fff">${inner}</div>`;
  return `<div style="width: 844px; height: 390px; flex: none; box-sizing: border-box; border-radius: 44px; background: #000; display: flex; align-items: center; justify-content: center; gap: 72px">${big(`<b style="font: 600 20px ${SYS}; color: #ffcf7a; ${one}">Under the Bridge</b><span style="font-size: 15px; color: #a2a6ad">Edge of breakup</span><div style="flex: 1; margin-top: 8px; display: grid; grid-template-columns: repeat(2, 1fr); align-content: space-between; justify-items: center">${KN.slice(0, 4).map(([l, v]) => dial(c, l, v, 92, { sw: 7, ls: 16 })).join('')}</div>`)}${big(`<p style="margin: 0; display: flex; align-items: center; gap: 7px; font: 600 18px ${SYS}; color: #ffcf7a">${ico('list', 20, 'currentColor', 2.2)}Setlist</p><b style="margin-top: 8px; font: 700 34px/1.1 ${DISP}">Friday rehearsal</b><span style="flex: 1"></span><span style="font-size: 18px; color: #a2a6ad">7 songs · starts with</span><b style="font: 600 24px ${SYS}; ${one}">Sultans of Swing</b>`)}</div>`; };

// ---------- frames and sheets ----------
const cap = (t, s, w) => `<p style="margin: 12px 0 2px; font: 600 15px ${DISP}; color: #eceae6; max-width: ${w}px">${t}</p><p style="margin: 0; font-size: 13px; line-height: 1.4; color: #a2a6ad; max-width: ${w}px">${s}</p>`;
const fr = (t, s, inner, w, bg) => `<div style="flex: none; width: ${w}px">${bg ? `<div style="display: inline-flex; padding: 14px; margin: -14px 0 0 -14px; border-radius: 30px; background: ${bg}">${inner}</div>` : inner}${cap(t, s, w)}</div>`;
const sheet = (w, h, title, sub, rows) => `<div style="width: ${w}px; height: ${h}px; box-sizing: border-box; padding: 36px 40px; background: #0b0c0e; color: #eceae6; font: 400 15px/1.35 ${SYS}"><h1 style="margin: 0; font: 700 28px ${DISP}">${title}</h1><p style="margin: 6px 0 0; max-width: 900px; color: #a2a6ad">${sub}</p>${rows.map((r) => `<div style="display: flex; gap: 40px; align-items: flex-start; margin-top: 38px">${r.join('')}</div>`).join('')}</div>`;
const LB = '#e4e0d7';

const A = () => sheet(1500, 900, 'A · A setlist', 'Your setlist one tap away. You choose which setlist when you add the widget; without a choice it shows the one you played last. A tap opens that setlist, and Start opens it ready to play. Nothing is sent from a widget.', [
  [fr('Small', 'The name, how many songs, and the first one. A tap opens the setlist.', setSmall(DARK), 200), fr('Medium', 'The first three songs with their tone type. Start opens the playing screen.', setMed(DARK), MW), fr('Large', 'Six songs. Each row opens that song in the setlist.', setLarge(DARK), MW), fr('While it plays', 'The Live Activity takes over on the Lock Screen. The widget shows where you are.', wg(DARK, SM, SM, `${tag(DARK, 'play', 'Playing · 3 of 7')}<b style="margin-top: 6px; font: 700 18px/1.15 ${DISP}; ${clamp(2)}">Under the Bridge</b><span style="font-size: 12px; color: ${DARK.mute}">Edge of breakup</span><span style="flex: 1"></span><span style="font-size: 12px; color: ${DARK.mute}">Next</span><b style="font: 600 14px ${SYS}; ${one}">Smoke on the Water</b>`), 200)],
  [fr('Light', 'Follows the system, like the app.', setSmall(LIGHT), 200, LB), fr('Medium, light', 'The same amber for Start, the darker amber for text.', setMed(LIGHT), MW, LB), fr('No setlist yet', 'One action: it opens Setlists with a new one.', setEmpty(DARK), 200), fr('Tinted Home Screen', 'iOS draws widgets in one colour there. The layout holds without amber.', setSmall(MONOC), 200)],
]);
const Bw = () => sheet(1500, 870, 'B · Recent tones', 'The tones you opened or saved last. A tap on a song opens its tone, ready to send from the app.', [
  [fr('Small', 'The last tone: cover, song, artist, tone type.', toneSmall(DARK), 200), fr('Medium', 'Three tones. Each one is its own tap.', toneMed(DARK), MW), fr('Large', 'Six tones, with the artist.', toneLarge(DARK), MW), fr('No tones yet', 'It opens Find.', toneEmpty(DARK), 200)],
  [fr('Light', '', toneSmall(LIGHT, SONGS[0]), 200, LB), fr('Medium, light', '', toneMed(LIGHT), MW, LB), fr('Tinted Home Screen', 'Covers turn to one colour too; the names carry it.', wg(MONOC, SM, SM, `<span aria-hidden="true" style="width: 44px; height: 44px; border-radius: 10px; background: #3a3c40"></span><span style="flex: 1"></span><b style="font: 700 16px/1.15 ${DISP}; ${clamp(2)}">Under the Bridge</b><span style="margin-top: 2px; font-size: 12px; color: ${MONOC.mute}">Red Hot Chili Peppers</span><span style="margin-top: 2px; font: 600 12px ${SYS}">Edge of breakup</span>`), 200)],
]);
const C = () => sheet(1500, 950, 'C · The knobs of your last tone', 'For an amp you set by hand: the values to turn to, readable without opening the app. In StandBy the iPhone on its charger becomes the note on your amp. A tap opens the tone.', [
  [fr('Small', 'Gain, Bass, Mid and Treble as dials, the brand’s own control.', knobSmall(DARK), 200), fr('Medium', 'Five knobs, with the song, the tone type and the pickup to use.', knobMed(DARK), MW), fr('Light', '', knobMed(LIGHT), MW, LB), fr('No tone yet', 'It opens Find.', knobEmpty(DARK), 200)],
  [fr('StandBy', 'On a charger, on its side: two small widgets, large enough to read from where you stand. Black, as StandBy asks; in the dark iOS turns it red by itself.', standBy(), 844), fr('Tinted', '', knobSmall(MONOC), 200)],
]);

// Lock Screen widgets and a control
const lock = () => `<div style="position: relative; width: 390px; height: 844px; flex: none; overflow: hidden; border-radius: 44px; background: linear-gradient(160deg, #2a1a0c 0%, #0b0c0e 55%, #15171b 100%); color: #fff; font: 400 15px ${SYS}"><p style="margin: 70px 0 0; text-align: center; font: 600 16px ${SYS}; opacity: .9">${ico('list', 14, '#fff', 2.2)} Friday rehearsal · 7 songs</p><p style="margin: 0; text-align: center; font: 700 92px/1 ${SYS}; letter-spacing: -2px">9:41</p><div style="display: flex; gap: 12px; justify-content: center; margin-top: 14px"><div style="width: 160px; height: 72px; box-sizing: border-box; padding: 9px 12px; border-radius: 16px; background: rgba(255,255,255,.14)"><b style="display: block; font: 600 14px ${SYS}; ${one}">Friday rehearsal</b><span style="display: block; font-size: 12px; opacity: .8; ${one}">7 songs · Sultans of Swing</span><span style="display: block; font: 600 12px ${SYS}">Start</span></div><div role="img" aria-label="Hear which song is playing" style="width: 72px; height: 72px; border-radius: 50%; background: rgba(255,255,255,.14); display: flex; align-items: center; justify-content: center">${ico('ear', 34, '#fff', 1.8)}</div><div role="img" aria-label="Find a song" style="width: 72px; height: 72px; border-radius: 50%; background: rgba(255,255,255,.14); display: flex; align-items: center; justify-content: center">${ico('search', 32, '#fff', 1.8)}</div></div><div style="position: absolute; left: 46px; bottom: 54px; width: 50px; height: 50px; border-radius: 50%; background: rgba(255,255,255,.16); display: flex; align-items: center; justify-content: center">${ico('ear', 26, '#fff', 1.8)}</div><div aria-hidden="true" style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: #fff; opacity: .6"></div></div>`;
const control = () => `<div style="width: 300px; box-sizing: border-box; padding: 22px; border-radius: 34px; background: #1b1e23"><div style="display: flex; gap: 14px"><div role="img" aria-label="Control: Hear which song is playing" style="width: 66px; height: 66px; border-radius: 50%; background: #f2a93b; color: #1a1206; display: flex; align-items: center; justify-content: center">${ico('ear', 32, 'currentColor', 1.9)}</div><div style="width: 176px; height: 66px; box-sizing: border-box; border-radius: 33px; background: #2a2d33; display: flex; align-items: center; gap: 10px; padding: 0 16px">${ico('ear', 26, '#ffcf7a', 1.9)}<span><b style="display: block; font: 600 14px ${SYS}; color: #fff">Hear the song</b><span style="display: block; font-size: 12px; color: #a2a6ad">TonePair</span></span></div></div></div>`;
const D = () => sheet(1500, 1090, 'D · Lock Screen and a control', 'The smallest pieces. They only open the app at the right place.', [
  [fr('Lock Screen', 'Above the time: the setlist in one line. Below it: the setlist with Start, and two round ones for “Hear which song is playing” and Find. At the bottom left: the control.', lock(), 390),
    `<div style="display: flex; flex-direction: column; gap: 40px">${fr('Control: “Hear which song is playing”', 'For Control Centre, the Lock Screen’s corners and the Action button. One press opens the app, listening. The microphone is only on while the app is on screen, as today.', control(), 420)}${fr('Why no button that sends', 'A widget can run an action without opening the app. TonePair does not use that for sending: a send starts only from a button that says Send, in the app, where the rig is named and checked.', '', 420)}${fr('Not drawn: notifications', 'Left out. Nothing happens while you are not playing, so there is nothing to tell you.', '', 420)}</div>`],
]);

// In context: an iPhone Home Screen and the iPad's extra large widget
const iconGrid = (n, c = 'rgba(255,255,255,.16)') => `<div style="display: grid; grid-template-columns: repeat(4, 62px); justify-content: space-between; row-gap: 24px">${Array.from({ length: n }, () => `<span aria-hidden="true" style="width: 62px; height: 62px; border-radius: 15px; background: ${c}"></span>`).join('')}</div>`;
const home = () => `<div style="position: relative; width: 390px; height: 844px; flex: none; overflow: hidden; box-sizing: border-box; padding: 64px 26px 0; background: linear-gradient(170deg, #3a2410 0%, #17120d 45%, #0b0c0e 100%)"><div style="display: flex; flex-direction: column; gap: 22px">${setMed(DARK)}<div style="display: flex; justify-content: space-between">${knobSmall(DARK)}${toneSmall(DARK)}</div>${iconGrid(8)}</div><div style="position: absolute; left: 14px; right: 14px; bottom: 14px; height: 94px; box-sizing: border-box; padding: 16px 20px; border-radius: 34px; background: rgba(255,255,255,.12)">${iconGrid(4, 'rgba(255,255,255,.2)')}</div></div>`;
const padHome = () => `<div style="width: 1180px; height: 820px; flex: none; box-sizing: border-box; padding: 70px 100px 0; background: linear-gradient(170deg, #3a2410 0%, #17120d 45%, #0b0c0e 100%)"><div style="display: flex; gap: 28px; align-items: flex-start">${setXL(DARK)}<div style="display: flex; flex-direction: column; gap: 26px">${knobSmall(DARK)}${toneSmall(DARK)}</div></div><div style="display: grid; grid-template-columns: repeat(6, 68px); justify-content: space-between; row-gap: 40px; margin-top: 54px">${Array.from({ length: 12 }, () => `<span aria-hidden="true" style="width: 68px; height: 68px; border-radius: 16px; background: rgba(255,255,255,.16)"></span>`).join('')}</div></div>`;

// ---------- boards ----------
const B = {};
const add = (name, title, w, h, body) => { B[name] = { title, w, h, html: page(title, w, h, body, '#0b0c0e') }; };
add('WgHome', 'Widgets · On an iPhone Home Screen', 390, 844, home());
add('WgSetlist', 'Widgets · A · A setlist', 1500, 900, A());
add('WgTones', 'Widgets · B · Recent tones', 1500, 870, Bw());
add('WgKnobs', 'Widgets · C · The knobs of your last tone', 1500, 950, C());
add('WgLock', 'Widgets · D · Lock Screen and a control', 1500, 1090, D());
add('WgPad', 'Widgets · On an iPad: the extra large setlist', 1180, 820, padHome());
const boards = {}; let x = 0;
for (const [name, b] of Object.entries(B)) { boards[name + '.dc.html'] = { x, y: 0, w: b.w, h: b.h, title: b.title, page: 'widgets' }; x += b.w + 80; fs.writeFileSync(out + name + '.dc.html', b.html); }
const notes = { n7: { x: 0, y: -300, w: 900, size: 'm', fill: 'yellow', page: 'widgets', text: 'Home Screen widgets for iPhone and iPad, to choose from. A: a setlist. B: recent tones. C: the knobs of your last tone, also for StandBy. D: Lock Screen widgets and a control for "Hear which song is playing". Every widget only opens the app at the right place; none of them sends. Light, dark and the tinted Home Screen are drawn. Not approved yet.' } };
fs.writeFileSync(out + 'widgets.json', JSON.stringify({ page: { id: 'widgets', name: 'Widgets' }, boards, notes }, null, 1));
console.log(Object.keys(B).length + ' boards');
