/* Fretboard Atlas · Feel: a track's swing and humanize, applied as it plays (the notes stay as written, so it can be
   changed any time and the WAV sounds the same), and quantize for keys notes (that one moves them; undo goes back).
   Swing: the off-beat 8th or 16th of each pair comes late, 50% (straight) to 75% (hard; 67% is a triplet feel).
   Humanize: each note a little early or late (up to ±N ms), and for keys a little softer or harder: the same on every play.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

/* a number from 0 to 1 for a note, always the same for the same track, time and note */
function feelRnd(a, b, c){
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
/* where a tick lands once swung: pairs of g ticks, the second one late */
function feelSwing(tick, g, r){
  if (r === 0.5) return tick; const P = 2 * g, base = Math.floor(tick / P) * P, p = tick - base;
  return base + (p <= g ? p * 2 * r : 2 * g * r + (p - g) * 2 * (1 - r));
}
/* a track's clock with its feel: at(tick) for ends, at(tick, key) for a note's start (key: its pitch or drum, for humanize) */
function feelAt(L, at){
  const F = L && L.feel; if (!F || (!(F.sw > 50) && !F.hu)) return at;
  const r = (F.sw || 50) / 100, g = F.g || 12, hu = (F.hu || 0) / 1000, seed = (L.id || 7) % 1000003;
  return (tick, key) => at(feelSwing(tick, g, r)) + (key != null && hu ? (feelRnd(seed, Math.round(tick * 8), key) * 2 - 1) * hu : 0);
}
/* a keys note's velocity, humanized */
function feelVel(L, n){
  const F = L && L.feel, v = n[3]; if (!F || !F.hv) return v;
  return Math.max(1, Math.min(127, Math.round(v + (feelRnd((L.id || 7) % 1000003, n[0] * 8 + 3, n[2]) * 2 - 1) * F.hv)));
}
/* ---- the controls ---- */
const FEEL_SW = [50, 54, 58, 62, 67, 71, 75], FEEL_HU = [0, 4, 8, 15, 25], FEEL_HV = [0, 8, 16, 30];
const feelGet = (T, id) => { const L = tbMixGet(T, id); return Object.assign({sw:50, g:12, hu:0, hv:0}, L && L.feel || {}); };
function feelSet(T, id, k, v){
  tbEditTab(X => {
    const tr = id ? (X.tracks || []).find(x => x.id === id) : null, F = Object.assign({}, id ? tr && tr.feel : X.gfeel); if (id && !tr) return;
    F[k] = v; const out = feelClean(F);
    if (id) { if (out) tr.feel = out; else delete tr.feel; } else { if (out) X.gfeel = out; else delete X.gfeel; }
  });
}
function feelHtml(T){
  const tr = tbTrack(T), id = tr ? tr.id : 0, L = tbMixGet(T, id); if (!L || L.kind === 'audio') return '';
  const F = feelGet(T, id), keys = L.kind === 'keys', on = F.sw > 50 || F.hu || F.hv;
  const seg = (k, vals, lab) => `<div class="seg wrapseg">${vals.map(v => `<button type="button" data-act="tbfeel" data-e="${k}" data-v="${v}" aria-pressed="${F[k] === v}">${lab(v)}</button>`).join('')}</div>`;
  const sum = on ? [F.sw > 50 ? `swing ${F.sw}% on ${F.g === 6 ? '16ths' : '8ths'}` : '', F.hu ? `±${F.hu} ms` : '', F.hv ? `velocity ±${F.hv}` : ''].filter(Boolean).join(' · ') : 'straight, on the grid';
  const n = keys ? ((tbDoc().track || {}).notes || []).length : 0, g = state.keysGrid || 6;
  return fold('tbfeel', 'Feel', sum, `
    <div class="row"><span class="rl">Swing</span>${seg('sw', FEEL_SW, v => v === 50 ? 'Straight' : v + '%')}</div>
    <div class="row"><span class="rl">Swing the</span><div class="seg"><button type="button" data-act="tbfeel" data-e="g" data-v="12" aria-pressed="${F.g !== 6}">8ths</button><button type="button" data-act="tbfeel" data-e="g" data-v="6" aria-pressed="${F.g === 6}">16ths</button></div></div>
    <div class="row"><span class="rl">Humanize timing</span>${seg('hu', FEEL_HU, v => v ? '±' + v + ' ms' : 'Off')}</div>
    ${keys ? `<div class="row"><span class="rl">Humanize velocity</span>${seg('hv', FEEL_HV, v => v ? '±' + v : 'Off')}</div>` : ''}
    ${keys ? `<div class="row"><span class="rl">Quantize</span><button type="button" class="btn" data-act="tbquant" data-v="1"${n ? '' : ' disabled'} title="Every note's start onto the grid (${GRID_NAME[g] || '1/16'}, the roll's Grid)">Onto the grid</button><button type="button" class="btn" data-act="tbquant" data-v="0.5"${n ? '' : ' disabled'} title="Halfway there: tighter, still played">50%</button><span class="info">Grid: ${GRID_NAME[g] || '1/16'}</span></div>` : ''}
    <span class="hint tip">Swing and humanize change how this track plays, not its notes: switch them off and it’s back on the grid. 58% is a light shuffle, 67% a triplet swing. Humanize moves each note a little early or late, the same way every time.${keys ? ' Quantize does move the notes (undo goes back).' : ''}</span>`);
}
const GRID_NAME = {24:'1/4', 12:'1/8', 6:'1/16', 8:'1/8 triplets', 3:'1/32'};
/* keys notes onto the grid: s 1 all the way, 0.5 halfway. Lengths stay; a note that would land on another of the same pitch stays put */
function keysQuantize(s){
  const A = tbDoc(); if (!A || A.kind !== 'keys') return; const ns = A.track.notes || [], g = state.keysGrid || 6; let moved = 0;
  if (!ns.length) return;
  tbEditTab(() => {
    ns.forEach(n => { const q = Math.round(n[0] / g) * g, to = Math.max(0, Math.round(n[0] + (q - n[0]) * s)); if (to === n[0] || ns.some(m => m !== n && m[2] === n[2] && m[0] === to)) return; n[0] = to; moved++; });
    ns.sort((x, y) => x[0] - y[0] || x[2] - y[2]);
  });
  kst.sel = -1; toast(moved ? `${moved} note${moved > 1 ? 's' : ''} moved ${s < 1 ? 'halfway ' : ''}onto the ${GRID_NAME[g] || g + '-tick'} grid.` : `Already on the ${GRID_NAME[g] || ''} grid.`);
}
if (window.fretboardAtlas) window.fretboardAtlas.feel = {feelAt, feelSwing, feelVel, keysQuantize};
