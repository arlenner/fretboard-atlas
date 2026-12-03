/* Fretboard Atlas · Tempo changes: a song's tempo can jump at any beat, or ramp (a smooth speed-up or slow-down from the
   change before). Everything that turns song time (ticks) into seconds asks here: the engine, recording, audio clips,
   the playhead, the WAV and MIDI files. A ramp is exact (tempo goes in a straight line over the ticks; the seconds are
   its integral), not steps.
   Saved: T.bpm is the tempo at the start; T.tempo [{at, bpm, r?}] the changes after it (at: ticks, on a beat; r: ramp
   into it). The meter (T.beats over T.unit, 4 or 8) is in tab.js: tbBar, tbBeatT.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const Tempo = (() => {
const K = 60 / TQ;      // seconds a tick at 1 bpm
const has = T => !!(T && Array.isArray(T.tempo) && T.tempo.length);
const cache = new WeakMap();
/* the song as stretches: each from x0 to x1 (ticks), tempo b0 to b1, s0 seconds in */
function segs(T){
  const pts = T.tempo, key = T.bpm + '|' + pts.map(p => p.at + ':' + p.bpm + (p.r ? 'r' : '')).join(',');
  const c = cache.get(T); if (c && c.key === key) return c.s;
  const s = []; let x = 0, b = T.bpm, sec = 0;
  pts.forEach(p => { if (p.at <= x) { b = p.bpm; return; } const g = {x0:x, x1:p.at, b0:b, b1:p.r ? p.bpm : b, s0:sec}; sec += secIn(g, p.at); s.push(g); x = p.at; b = p.bpm; });
  s.push({x0:x, x1:Infinity, b0:b, b1:b, s0:sec}); cache.set(T, {key, s}); return s;
}
const slope = g => (g.b1 - g.b0) / (g.x1 - g.x0);
function secIn(g, x){ const d = x - g.x0; if (g.b1 === g.b0) return K * d / g.b0; const k = slope(g); return K / k * Math.log((g.b0 + k * d) / g.b0); }
function tickIn(g, s){ if (g.b1 === g.b0) return g.x0 + s * g.b0 / K; const k = slope(g); return g.x0 + g.b0 * (Math.exp(s * k / K) - 1) / k; }
const segAt = (s, f) => { let i = s.length - 1; while (i > 0 && !f(s[i])) i--; return s[i]; };
/* seconds from the start to tick tk (and back) */
function sec(T, tk){ if (!has(T) || tk <= 0) return tk * K / T.bpm; const g = segAt(segs(T), g => g.x0 <= tk); return g.s0 + secIn(g, tk); }
function tick(T, s){ if (!has(T) || s <= 0) return s * T.bpm / K; const g = segAt(segs(T), g => g.s0 <= s); return tickIn(g, s - g.s0); }
function bpmAt(T, tk){ if (!has(T) || tk <= 0) return T.bpm; const g = segAt(segs(T), g => g.x0 <= tk); return g.b1 === g.b0 ? g.b0 : g.b0 + slope(g) * (tk - g.x0); }
const span = (T, tk, d) => sec(T, tk + d) - sec(T, tk);      // how long d ticks from tk last (seconds)
const after = (T, tk, s) => tick(T, sec(T, tk) + s);      // the tick s seconds after tick tk
const sptAt = (T, tk) => K / bpmAt(T, tk);      // seconds a tick, there
const fmt = v => String(Math.round(v * 10) / 10);

/* ---- with the song's sections (sections.js): tempo changes move, go and are copied with their bars ---- */
function tidy(X){ if (!has(X)) { delete X.tempo; return; } let b = X.bpm; const out = [], ps = X.tempo.sort((p, q) => p.at - q.at);      // (a change to the tempo it's already at is kept only if a ramp starts from it)
  ps.forEach((p, i) => { p.bpm = Math.round(p.bpm); if (p.at <= 0) { if (!p.r) X.bpm = p.bpm; b = X.bpm; return; } if (out.length && out[out.length - 1].at === p.at) out.pop(); if (p.bpm === b && !p.r && !(ps[i + 1] && ps[i + 1].r)) return; out.push(p); b = p.bpm; });
  if (out.length) X.tempo = out; else delete X.tempo; }
/* d ticks of room at t: what's after moves along; a ramp across t holds its tempo over the room */
function shift(X, t, d){ if (!has(X)) return; const b = bpmAt(X, t), nx = X.tempo.find(p => p.at > t), ramp = nx && nx.r;
  X.tempo.forEach(p => { if (p.at >= t) p.at += d; }); if (ramp) X.tempo.push({at:t, bpm:b, r:1}, {at:t + d, bpm:b}); tidy(X); }
/* the bars a to b taken out: after it, the tempo is what it was at b */
function cut(X, a, b){ if (!has(X)) return; const bB = bpmAt(X, b), d = b - a, gone = X.tempo.some(p => p.at >= a && p.at < b) || bpmAt(X, a) !== bB;
  X.tempo = X.tempo.filter(p => p.at < a || p.at >= b); X.tempo.forEach(p => { if (p.at >= b) p.at -= d; });
  if (gone && !X.tempo.some(p => p.at === a)) X.tempo.push({at:a, bpm:bB}); tidy(X); }
const copy = (X, a, b) => ({b0:bpmAt(X, a), pts:has(X) ? X.tempo.filter(p => p.at > a && p.at < b).map(p => Object.assign({}, p, {at:p.at - a})) : []});
/* ...put at p, into len ticks of room: its tempo there, and what was after it again after it */
function paste(X, p, len, C){
  const bAfter = bpmAt(X, p + len), list = (X.tempo || []).filter(q => q.at < p || q.at >= p + len);
  if (p === 0) X.bpm = Math.round(C.b0); else list.push({at:p, bpm:C.b0}); C.pts.forEach(q => list.push(Object.assign({}, q, {at:q.at + p})));
  if (!list.some(q => q.at === p + len)) list.push({at:p + len, bpm:bAfter}); X.tempo = list; tidy(X);
}

/* ---- the Tempo row over the tracks: the tempo as a line, a dot at each change (tap one for its tools) ---- */
let sel = -1;      // the change picked (its tick)
const picked = T => has(T) ? T.tempo.find(p => p.at === sel) || null : null;
function row(T, W){
  const PX = TL_PX, H = 30, end = W / PX, pts = T.tempo || [], all = [T.bpm].concat(pts.map(p => p.bpm)), lo = Math.min(...all), hi = Math.max(...all), span2 = Math.max(10, hi - lo);
  const y = b => (H - 5 - (b - lo + (span2 - (hi - lo)) / 2) / span2 * (H - 10)).toFixed(1);
  let d = `M0 ${y(T.bpm)}`, b = T.bpm; pts.forEach(p => { if (p.r) d += ` L${(p.at * PX).toFixed(1)} ${y(p.bpm)}`; else d += ` L${(p.at * PX).toFixed(1)} ${y(b)} L${(p.at * PX).toFixed(1)} ${y(p.bpm)}`; b = p.bpm; }); d += ` L${(end * PX).toFixed(1)} ${y(b)}`;
  const dots = pts.map(p => `<button type="button" class="tmpt${p.at === sel ? ' sel' : ''}" data-act="tbtmpick" data-v="${p.at}" style="left:${(p.at * PX).toFixed(1)}px" aria-pressed="${p.at === sel}" title="${p.r ? 'Ramps to' : 'Changes to'} ${fmt(p.bpm)} bpm at ${arrPos(p.at)}: tap for its tools">${p.r ? '↗' : ''}${fmt(p.bpm)}</button>`).join('');
  return `<div class="tlruler tltmrow"><div class="tlhead"><span class="info">Tempo</span><button type="button" class="chip" data-act="tbtmadd" title="A tempo change at the cursor">＋ Change</button></div><div class="tltm" style="width:${W}px"><svg width="${W}" height="${H}" aria-hidden="true"><path d="${d}"/></svg><span class="tmstart">${fmt(T.bpm)}</span>${dots}</div></div>`;
}
function bar(T){
  const p = picked(T); if (!p) return '';
  const i = T.tempo.indexOf(p), prev = i ? T.tempo[i - 1].bpm : T.bpm, bt = tbBar(T), beat = tbBeatT(T);
  const ib = (v, t, lab, dis) => `<button type="button" class="ib" data-act="${v[0]}" data-v="${v[1]}" aria-label="${lab}"${dis ? ' disabled' : ''}>${t}</button>`;
  return `<div class="secbar tmbar"><div class="row nw"><b>Tempo change</b><span class="info">at ${arrPos(p.at)} · from ${fmt(prev)} bpm</span></div>
    <div class="row nw"><span class="cl">Tempo</span>${ib(['tbtmbpm', -5], '−5', '5 bpm slower', p.bpm <= 30)}${ib(['tbtmbpm', -1], '−', '1 bpm slower', p.bpm <= 30)}<b class="tmbpm">${fmt(p.bpm)} bpm</b>${ib(['tbtmbpm', 1], '+', '1 bpm faster', p.bpm >= 300)}${ib(['tbtmbpm', 5], '+5', '5 bpm faster', p.bpm >= 300)}
      <div class="seg" aria-label="How it gets there"><button type="button" data-act="tbtmramp" data-v="0" aria-pressed="${!p.r}" title="The new tempo from this beat">Jump</button><button type="button" data-act="tbtmramp" data-v="1" aria-pressed="${!!p.r}" title="A smooth change from the tempo before, arriving here">Ramp</button></div></div>
    <div class="row"><span class="cl">Move</span>${ib(['tbtmmove', -bt], '−bar', 'A bar earlier', p.at - bt <= 0)}${ib(['tbtmmove', -beat], '−beat', 'A beat earlier', p.at - beat <= 0)}${ib(['tbtmmove', beat], '+beat', 'A beat later')}${ib(['tbtmmove', bt], '+bar', 'A bar later')}
      <button type="button" class="chip" data-act="tbtmdel" title="Take this change away">✕ Remove</button></div></div>`;
}
function edit(fn, msg){ tbEditTab(X => { X.tempo = (X.tempo || []).map(p => Object.assign({}, p)); fn(X); X.tempo.sort((p, q) => p.at - q.at); if (!X.tempo.length) delete X.tempo; }); if (tbp.on && !tbp.rec) tbStart(0); if (msg) toast(msg); render(); }
function act(a, v){
  const T = tbTab(); if (!T) return true;
  if (a === 'tbtmadd') {
    const beat = tbBeatT(T), at = Math.round(tbPosTick() / beat) * beat;
    if (at <= 0) { toast('At the start, the tempo is the one by Play (− and +). Put the cursor where the tempo should change.'); return true; }
    if (has(T) && T.tempo.some(p => p.at === at)) { sel = at; render(); return true; }
    if ((T.tempo || []).length >= 200) { toast('That’s as many tempo changes as a song keeps.'); return true; }
    const bpm = Math.round(bpmAt(T, at)); sel = at; edit(X => X.tempo.push({at, bpm}), `A tempo change at ${arrPos(at)}: set its bpm, and Jump or Ramp, below the tracks.`); return true; }
  if (a === 'tbtmpick') { sel = sel === +v ? -1 : +v; render(); return true; }
  const p = picked(T); if (!p) return true;
  if (a === 'tbtmbpm') edit(X => { const q = X.tempo.find(x => x.at === p.at); q.bpm = Math.max(30, Math.min(300, Math.round(q.bpm + +v))); });
  else if (a === 'tbtmramp') edit(X => { const q = X.tempo.find(x => x.at === p.at); if (+v) q.r = 1; else delete q.r; });
  else if (a === 'tbtmmove') { const to = p.at + +v; if (to <= 0) return true; if (T.tempo.some(x => x.at === to)) { toast('There’s a tempo change there already.'); return true; }
    sel = to; edit(X => { X.tempo.find(x => x.at === p.at).at = to; }); }
  else if (a === 'tbtmdel') { sel = -1; edit(X => { X.tempo = X.tempo.filter(x => x.at !== p.at); }, 'Tempo change taken away.'); }
  return true;
}
return {has, sec, tick, bpmAt, span, after, sptAt, shift, cut, copy, paste, row, bar, act, pick:at => { sel = at; }};
})();
if (window.fretboardAtlas) window.fretboardAtlas.tempo = Tempo;
