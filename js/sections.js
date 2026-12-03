/* Fretboard Atlas · Song sections: name stretches of the song (Intro, Verse, Chorus) on a strip above the tracks, then
   jump to one, loop it, or change the song a section at a time across every track: duplicate it, move it, take its
   bars out, add bars to it. Whatever comes after moves along (or up), as in an arranger track: nothing ends up on top of
   anything. A clip across a section's edge is cut there first, so a section always moves as a clean block; envelopes
   go with their bars.
   Saved: T.secs [{id, a, b, name}], ticks on bar lines (bars, not seconds: a tempo change leaves them where they are).
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const Sections = (() => {
const NAMES = ['Intro', 'Verse', 'Pre', 'Chorus', 'Bridge', 'Solo', 'Break', 'Outro'];
const NEXT = ['Verse', 'Chorus', 'Verse', 'Chorus', 'Bridge', 'Chorus', 'Outro'];      // a new section's name, by how many there are
const COL = {intro:0, outro:0, verse:1, pre:2, chorus:3, bridge:4, solo:5, break:6};
const MAXN = 64, MAXA = 200, MAXS = 64;      // clips a note lane / an audio lane keeps (as tbClean reads them); sections
let sel = 0, dropAt = 0;      // the section picked (its id); when a drag last ended (its click isn't a tap)

const list = T => T && Array.isArray(T.secs) ? T.secs : [];
const sorted = T => list(T).slice().sort((x, y) => x.a - y.a);
const barT = T => tbBar(T);
const colOf = name => { const k = String(name).toLowerCase().replace(/\s*\d+$/, ''); return k in COL ? COL[k] : [...k].reduce((h, c) => h + c.charCodeAt(0), 0) % 7; };
/* its name as shown: numbered when the song has more than one of it (Chorus 1, Chorus 2) */
function label(T, s){ const same = sorted(T).filter(x => x.name === s.name); return same.length > 1 ? s.name + ' ' + (same.indexOf(s) + 1) : s.name; }
const at = (T, tk) => list(T).find(s => tk >= s.a && tk < s.b) || null;
const picked = T => list(T).find(s => s.id === sel) || null;
/* the transport's readout: the section it's in, and bar.beat */
function where(tk){ const T = tbTab(), s = T && tk != null && at(T, tk); return s ? `${label(T, s)} · ${arrPos(tk)}` : arrPos(tk); }      // (text: escape it to put it in HTML)

/* ---- the song, a stretch at a time. X is a copy of the tab (plain data); S hands out new ids ---- */
const cp = o => JSON.parse(JSON.stringify(o));

const isA = kind => kind === 'audio';
const lanesOf = X => [{kind:'gtr', o:X, k:'gclips'}].concat((X.tracks || []).map(tr => ({kind:tr.kind, o:tr, k:'clips'})));
const envSlots = X => [{o:X, k:'genv'}, {o:X, k:'menv'}].concat((X.tracks || []).map(tr => ({o:tr, k:'env'})));
const envEach = (X, fn) => envSlots(X).forEach(sl => { const E = sl.o[sl.k]; if (E && typeof E === 'object') Object.keys(E).forEach(k => { if (Array.isArray(E[k]) && E[k].length) fn(E, k, k === 'cut'); }); });
const addPt = (P, tk, v) => { if (!P.some(p => p[0] === tk)) P.push([tk, v]); };
const byTick = (x, y) => x[0] - y[0];
function endOf(X, kind, c){
  if (isA(kind)) { const d = tbClipDur(c); return d ? Tempo.after(X, c.at, d * tbRepOfC(c)) : c.at; }
  return (c.at || 0) + tbClipLen(kind, c);
}
/* a clip that repeats, as that many clips one after another */
function unroll(X, kind, c, S){
  const rep = tbRepOfC(c), out = [];
  if (isA(kind)) { const d = tbClipDur(c); if (!d) return [c];
    for (let r = 0; r < rep; r++) { const x = Object.assign(cp(c), {id:r ? S.nid() : c.id, at:Tempo.after(X, c.at, r * d), len:d}); delete x.rep; if (r && c.stack) x.stack = S.stack(c.stack, 'r' + r); out.push(x); }
    return out; }
  const len = c.len > 0 ? c.len : tbClipRaw(kind, c);
  for (let r = 0; r < rep; r++) { const x = Object.assign(cp(c), {id:r ? null : c.id, at:(c.at || 0) + r * len, len}); delete x.rep; out.push(x); }
  return out;
}
/* a clip in two at tick t (inside it). A note or a column that starts before the line stays whole in the first part (it
   rings on over the line, as it did); the second part starts with what starts from the line on. An audio clip is cut
   at the line, and the other takes of its stack with it. */
function split(X, kind, c, t, S){
  if (isA(kind)) { const d = tbClipDur(c), cut = Tempo.sec(X, t) - Tempo.sec(X, c.at), one = Object.assign(cp(c), {len:cut}), two = Object.assign(cp(c), {id:S.nid(), at:t, off:(c.off || 0) + cut, len:d - cut});
    delete one.fo; delete two.fi; if (c.stack) two.stack = S.stack(c.stack, 't' + t); return [one, two]; }
  const lt = t - (c.at || 0), one = cp(c), two = cp(c); delete one.seq; delete two.seq; delete two.name; two.id = null;
  const own = ce => { if (c.len > 0) one.len = Math.min(c.len, Math.max(lt, ce)); else delete one.len; };      // (a length of its own: to the line, or as far as what rings over it)
  if (kind === 'keys') { one.notes = []; two.notes = [];
    (c.notes || []).forEach(n => { if (n[0] < lt) one.notes.push(n.slice()); else two.notes.push([n[0] - lt, n[1], n[2], n[3]]); });
    own(keysEnd(one)); two.at = (c.at || 0) + lt; if (c.len > 0) two.len = c.len - lt; else delete two.len; return two.notes.length ? [one, two] : [one]; }
  one.cols = []; two.cols = []; let x = 0, x2 = null;
  (c.cols || []).forEach(col => { if (x < lt) one.cols.push(cp(col)); else { if (x2 == null) x2 = x; two.cols.push(cp(col)); } x += col.d; });
  own(one.cols.reduce((s, col) => s + col.d, 0));
  if (x2 == null) return [one];
  two.at = (c.at || 0) + x2; if (c.len > 0) { if (c.len <= x2) return [one]; two.len = c.len - x2; } else delete two.len;
  return [one, two];
}
/* nothing across tick t: every clip that runs over it is cut there (one that repeats: its repeats first) */
function cutAt(X, t, S){
  lanesOf(X).forEach(Ln => { const cs = Ln.o[Ln.k]; if (!Array.isArray(cs)) return; const q = cs.slice(), out = [];
    while (q.length) { const c = q.shift(), a = c.at || 0;
      if (!(a < t - 1e-6 && endOf(X, Ln.kind, c) > t + 1e-6)) { out.push(c); continue; }
      if (tbRepOfC(c) > 1) { const u = unroll(X, Ln.kind, c, S); if (u.length > 1) { q.unshift(...u); continue; } }
      out.push(...split(X, Ln.kind, c, t, S)); }
    Ln.o[Ln.k] = out; });
}
/* d ticks of nothing at t: what's from t on moves along (an envelope holds its value across the gap) */
function insertTime(X, t, d, S){
  cutAt(X, t, S);
  lanesOf(X).forEach(Ln => (Ln.o[Ln.k] || []).forEach(c => { if ((c.at || 0) >= t - 1e-6) c.at = (c.at || 0) + d; }));
  envEach(X, (E, k, lg) => { const P = E[k], hold = P[0][0] < t && P[P.length - 1][0] >= t, v = hold ? envAt(P, t, lg) : 0;
    P.forEach(p => { if (p[0] >= t) p[0] += d; }); if (hold) { addPt(P, t, v); addPt(P, t + d, v); } P.sort(byTick); });
  list(X).forEach(s => { if (s.a >= t) { s.a += d; s.b += d; } else if (s.b > t) s.b += d; });
  const R = X.reg; if (R) { if (R.a >= t) { R.a += d; R.b += d; } else if (R.b > t) R.b += d; }
  Tempo.shift(X, t, d);      // tempo changes move along too
}
/* the bars from a to b taken out: what comes after moves up */
function removeTime(X, a, b, S){
  cutAt(X, a, S); cutAt(X, b, S); const d = b - a, f = x => x < a ? x : x < b ? a : x - d;
  lanesOf(X).forEach(Ln => { const cs = Ln.o[Ln.k]; if (!Array.isArray(cs)) return;
    Ln.o[Ln.k] = cs.filter(c => !((c.at || 0) >= a - 1e-6 && (c.at || 0) < b - 1e-6)); Ln.o[Ln.k].forEach(c => { if ((c.at || 0) >= b - 1e-6) c.at = (c.at || 0) - d; }); });
  envEach(X, (E, k, lg) => { const P = E[k], later = P.some(p => p[0] >= a), before = P.some(p => p[0] < a), vA = envAt(P, a, lg), vB = envAt(P, b, lg);
    const Q = P.filter(p => p[0] < a || p[0] >= b).map(p => p[0] >= b ? [p[0] - d].concat(p.slice(1)) : p);
    if (later) { if (before && vA !== vB && a > 0) addPt(Q, a - 1, vA); addPt(Q, a, vB); }
    E[k] = Q.sort(byTick); });
  X.secs = list(X).map(s => Object.assign(s, {a:f(s.a), b:f(s.b)})).filter(s => s.b > s.a);
  if (X.reg) { X.reg = {a:f(X.reg.a), b:f(X.reg.b)}; if (X.reg.b <= X.reg.a) delete X.reg; }
  Tempo.cut(X, a, b);
}
/* what's in a to b (cut at both ends first), to put somewhere else: each lane's clips, each envelope's points */
function copyRange(X, a, b){
  const lanes = lanesOf(X).map(Ln => (Ln.o[Ln.k] || []).filter(c => (c.at || 0) >= a - 1e-6 && (c.at || 0) < b - 1e-6).map(c => Object.assign(cp(c), {at:(c.at || 0) - a})));
  const envs = envSlots(X).map(sl => { const E = sl.o[sl.k]; if (!E || typeof E !== 'object') return null; const o = {};
    Object.keys(E).forEach(k => { const P = E[k], lg = k === 'cut'; if (Array.isArray(P) && P.length) o[k] = {v0:envAt(P, a, lg), v1:envAt(P, b - 1, lg), pts:P.filter(p => p[0] > a && p[0] < b - 1).map(p => [p[0] - a].concat(p.slice(1)))}; });
    return o; });
  return {lanes, envs, tempo:Tempo.copy(X, a, b)};
}
/* ...and put at p, into len ticks of room made there */
function paste(X, p, len, C, S){
  Tempo.paste(X, p, len, C.tempo);      // its tempo, and the tempo after it as it was
  lanesOf(X).forEach((Ln, i) => { const add = (C.lanes[i] || []).map(c => { const x = Object.assign(cp(c), {at:c.at + p, id:isA(Ln.kind) ? S.nid() : null}); if (x.stack) x.stack = S.stack(x.stack, 'p' + p); return x; });
    if (add.length) Ln.o[Ln.k] = (Ln.o[Ln.k] || []).concat(add); });
  envSlots(X).forEach((sl, i) => { const o = C.envs[i], E = sl.o[sl.k]; if (!o || !E) return;
    Object.keys(o).forEach(k => { const P0 = E[k] || [], P = P0.filter(q => q[0] < p || q[0] >= p + len), c = o[k];
      if (p > 0 && P0.some(q => q[0] < p)) addPt(P, p - 1, envAt(P0, p - 1, k === 'cut'));      // what leads up to it stays as it was
      addPt(P, p, c.v0); c.pts.forEach(q => P.push([q[0] + p].concat(q.slice(1)))); if (len > 1) addPt(P, p + len - 1, c.v1); E[k] = P.sort(byTick); }); });
}

/* ---- an edit of the song: made on a copy first, so one that won't fit (too many clips on a lane) changes nothing ---- */
function run(fn, msg){
  const T = tbTab(); if (!T) return false;
  const X = JSON.parse(JSON.stringify(T)); X.secs = list(X);
  let uid = Date.now(); const stk = {}, S = {nid:() => ++uid, stack:(o, k) => stk[o + ':' + k] || (stk[o + ':' + k] = ++uid), sel:0};
  if (fn(X, S) === false) return false;
  for (const Ln of lanesOf(X)) {
    const cs = (Ln.o[Ln.k] || []).sort((x, y) => (x.at || 0) - (y.at || 0));
    if (!isA(Ln.kind)) { const ids = new Set(); let mx = cs.reduce((m, c) => Math.max(m, c.id || 0), 0);
      cs.forEach(c => { if (!c.id || ids.has(c.id)) c.id = ++mx; ids.add(c.id); if (!c.at) delete c.at; }); if (!cs.length) cs.push(tbMkClip(Ln.kind)); }
    Ln.o[Ln.k] = cs;
    if (cs.length > (isA(Ln.kind) ? MAXA : MAXN)) { toast(`That would put more than ${isA(Ln.kind) ? MAXA : MAXN} clips on ${Ln.o === X ? 'the guitar' : Ln.o.name}, more than a track keeps. Join some clips first.`); return false; }
  }
  tbEditTab(T2 => {
    T2.gclips = X.gclips; T2.bpm = X.bpm; ['genv', 'menv', 'reg', 'tempo'].forEach(k => { if (X[k]) T2[k] = X[k]; else delete T2[k]; });
    (T2.tracks || []).forEach((tr, i) => { const x = X.tracks[i]; if (!x) return; tr.clips = x.clips; if (x.env) tr.env = x.env; else delete tr.env; });
    if (X.secs.length) T2.secs = X.secs.sort((x, y) => x.a - y.a); else delete T2.secs;
  });
  if (S.sel) sel = S.sel; tbVw = null;
  if (tbp.on && !tbp.rec) tbStart(0);
  if (msg) toast(msg);
  render(); return true;
}
const newId = X => list(X).reduce((m, s) => Math.max(m, s.id), 0) + 1;
const bars = (T, a, b) => b - a === barT(T) ? `bar ${a / barT(T) + 1}` : `bars ${a / barT(T) + 1}–${b / barT(T)}`;

/* ---- what the buttons do ---- */
function add(T){
  const bt = barT(T), ss = sorted(T); if (ss.length >= MAXS) { toast('That’s as many sections as a song keeps.'); return; }
  let a = Math.floor(tbPosTick() / bt) * bt, inn; while ((inn = ss.find(s => a >= s.a && a < s.b))) a = inn.b;      // in a section already: the next one starts where it ends
  const nx = ss.find(s => s.a >= a), end = tbLength(T); let b = Math.min(nx ? nx.a : Infinity, a + 8 * bt); if (end > a) b = Math.min(b, Math.max(a + bt, end));
  const id = newId(T), name = NEXT[ss.length % NEXT.length];
  tbEditTab(X => { X.secs = list(X).concat([{id, a, b, name}]).sort((x, y) => x.a - y.a); });
  sel = id; render(); toast(`${name}: ${bars(T, a, b)}. Drag its edges to make it longer or shorter; rename it below the tracks.`);
}
function go(s){ kbCursor(s.a); if (tbp.on && !tbp.rec) tbStart(0, {tick:s.a}); }
function jump(d){
  const T = tbTab(), ss = sorted(T); if (!ss.length) { toast('No sections yet: ＋ in the Sections row marks one.'); return; }
  const pos = tbPosTick(), s = d > 0 ? ss.find(x => x.a > pos) : ss.filter(x => x.a < pos).pop(); if (!s) return;
  sel = s.id; go(s); render();
}
function loop(T, s){ tbEditTab(X => { X.reg = {a:s.a, b:s.b}; }); state.tabLoop = true; save(); if (tbp.on && !tbp.rec) tbStart(0); render(); toast(`Looping ${label(T, s)} (${bars(T, s.a, s.b)}).`); }
function dup(T, s){
  run((X, S) => { const x = list(X).find(y => y.id === s.id), len = x.b - x.a; cutAt(X, x.a, S); cutAt(X, x.b, S);
    const C = copyRange(X, x.a, x.b); insertTime(X, x.b, len, S); paste(X, x.b, len, C, S); S.sel = newId(X); X.secs.push({id:S.sel, a:x.b, b:x.b + len, name:x.name}); },
    `${s.name} again, right after it: the rest of the song moved along ${(s.b - s.a) / barT(T)} bar${s.b - s.a === barT(T) ? '' : 's'}.`);
}
function moveTo(T, s, to){
  if (to >= s.a && to <= s.b) return;
  run((X, S) => { const x = list(X).find(y => y.id === s.id), a = x.a, b = x.b, len = b - a, wasReg = X.reg && X.reg.a === a && X.reg.b === b;
    cutAt(X, a, S); cutAt(X, b, S); const C = copyRange(X, a, b); X.secs = X.secs.filter(y => y !== x); removeTime(X, a, b, S);
    const p = to > a ? to - len : to; insertTime(X, p, len, S); paste(X, p, len, C, S); x.a = p; x.b = p + len; X.secs.push(x); if (wasReg) X.reg = {a:p, b:p + len}; S.sel = x.id; },
    `${label(T, s)} moved: it starts on bar ${(to > s.a ? to - (s.b - s.a) : to) / barT(T) + 1} now.`);
}
function move(T, s, d){
  const ss = sorted(T), i = ss.indexOf(s), o = ss[i + d]; if (!o) { toast(d < 0 ? 'It’s the first section already.' : 'It’s the last section already.'); return; }
  moveTo(T, s, d < 0 ? o.a : o.b);
}
function del(T, s){
  run((X, S) => { const x = list(X).find(y => y.id === s.id); X.secs = X.secs.filter(y => y !== x); removeTime(X, x.a, x.b, S); },
    `${label(T, s)} taken out (${bars(T, s.a, s.b)}); the rest of the song moved up. ⌘Z brings it back.`);
  sel = 0; render();
}
function grow(T, s, where){
  run((X, S) => { const x = list(X).find(y => y.id === s.id), bt = barT(X); insertTime(X, where === 'a' ? x.a : x.b, bt, S); if (where === 'a') x.a -= bt; else x.b += bt; S.sel = x.id; },
    `An empty bar at the ${where === 'a' ? 'start' : 'end'} of ${label(T, s)}.`);
}
function unlabel(T, s){ tbEditTab(X => { X.secs = list(X).filter(y => y.id !== s.id); if (!X.secs.length) delete X.secs; }); sel = 0; render(); }
function rename(s, name){ name = String(name || '').trim().slice(0, 24); if (!name) return; tbEditTab(X => { const x = list(X).find(y => y.id === s.id); if (x) x.name = name; }); render(); }
function act(a, v, b){
  const T = tbTab(); if (!T) return true;
  if (a === 'tbsecadd') { add(T); return true; }
  if (a === 'tbsecpick') { if (Date.now() - dropAt < 400) return true; const s = list(T).find(x => x.id === +v); if (!s) return true; sel = sel === s.id ? 0 : s.id; if (sel) kbCursor(s.a); render(); return true; }
  const s = picked(T); if (!s) return true;
  switch (a) {
    case 'tbsecgo': go(s); break;
    case 'tbsecloop': loop(T, s); break;
    case 'tbsecdup': dup(T, s); break;
    case 'tbsecmove': move(T, s, +v); break;
    case 'tbsecgrow': grow(T, s, v); break;
    case 'tbsecdel': del(T, s); break;
    case 'tbsecunl': unlabel(T, s); break;
    case 'tbsecname': rename(s, v); break;
  }
  return true;
}

/* ---- drawn: the Sections row over the tracks, a line at each edge across the lanes, and the picked one's tools ---- */
function row(T, W){
  const PX = TL_PX, blocks = sorted(T).map(s => `<button type="button" class="secblk sc${colOf(s.name)}${s.id === sel ? ' sel' : ''}" data-act="tbsecpick" data-v="${s.id}" data-sec="${s.id}" style="left:${(s.a * PX).toFixed(1)}px;width:${((s.b - s.a) * PX).toFixed(1)}px" aria-pressed="${s.id === sel}" title="${esc(label(T, s))}, ${bars(T, s.a, s.b)}: tap for its tools, drag it to move it, drag an edge to resize it"><i class="secg" data-secedge="a" aria-hidden="true"></i><span>${esc(label(T, s))}</span><i class="secg r" data-secedge="b" aria-hidden="true"></i></button>`).join('');
  return `<div class="tlruler tlsecrow"><div class="tlhead"><span class="info">Sections</span><button type="button" class="chip" data-act="tbsecadd" title="Mark a section from the cursor’s bar">＋ Section</button></div><div class="tlsecs" style="width:${W}px">${blocks}</div></div>`;
}
const lines = T => [...new Set(list(T).flatMap(s => [s.a, s.b]))].filter(x => x > 0).map(x => `<i class="secln" style="left:${(x * TL_PX).toFixed(1)}px" aria-hidden="true"></i>`).join('');
function bar(T){
  const s = picked(T); if (!s) return list(T).length ? '' : '<span class="hint tip">Sections: ＋ Section marks one from the cursor’s bar (Verse, Chorus…). Then duplicate it, move it or loop it, across every track.</span>';
  const ss = sorted(T), i = ss.indexOf(s), btn = (a, v, t, tip, dis) => `<button type="button" class="chip" data-act="${a}" data-v="${v}" title="${tip}"${dis ? ' disabled' : ''}>${t}</button>`;
  return `<div class="secbar"><div class="row nw"><span class="secsw sc${colOf(s.name)}" aria-hidden="true"></span><input class="task-in secname" type="text" maxlength="24" value="${esc(s.name)}" data-sec="${s.id}" aria-label="Section name"><span class="info">${bars(T, s.a, s.b)}</span></div>
    <div class="row secnames">${NAMES.map(n => `<button type="button" class="chip${n === s.name ? ' sel' : ''}" data-act="tbsecname" data-v="${n}" aria-pressed="${n === s.name}">${n}</button>`).join('')}</div>
    <div class="row">${btn('tbsecgo', '', '▶ Go', 'The cursor to its start (and play from there, if it’s playing)')}${btn('tbsecloop', '', '↻ Loop', 'Loop it (it becomes the region)')}${btn('tbsecdup', '', '⧉ Duplicate', 'Again, right after it: the rest of the song moves along')}${btn('tbsecmove', '-1', '◀ Earlier', 'Before the section before it', i <= 0)}${btn('tbsecmove', '1', 'Later ▶', 'After the section after it', i >= ss.length - 1)}</div>
    <div class="row">${btn('tbsecgrow', 'a', '＋ Bar at start', 'An empty bar at its start: it and the rest move along')}${btn('tbsecgrow', 'b', '＋ Bar at end', 'An empty bar at its end: the rest moves along')}${btn('tbsecdel', '', '✕ Delete its bars', 'Take its bars out of every track: the rest of the song moves up (⌘Z brings them back)')}${btn('tbsecunl', '', 'Remove the name only', 'Take the section away, leaving the music as it is')}</div></div>`;
}

/* ---- dragging: a section along (it goes in at the nearest section edge), or an edge (a bar at a time; only the names move) ---- */
let drag = null;
document.addEventListener('pointerdown', e => {
  const blk = e.target.closest && e.target.closest('.secblk'); if (!blk || e.button > 0) return; const T = tbTab(), s = T && list(T).find(x => x.id === +blk.dataset.sec); if (!s) return;
  const g = e.target.closest('.secg'); drag = {el:blk, id:s.id, edge:g ? g.dataset.secedge : '', x:e.clientX, pid:e.pointerId, on:false, row:blk.parentElement};
  if (g) { try { blk.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); }
});
document.addEventListener('pointermove', e => {
  const D = drag; if (!D || e.pointerId !== D.pid) return; const dx = e.clientX - D.x; if (!D.on && Math.abs(dx) < 6) return;
  const T = tbTab(); if (!T) return; const bt = barT(T), s = list(T).find(x => x.id === D.id); if (!s) return;
  if (!D.on) { D.on = true; try { D.el.setPointerCapture(e.pointerId); } catch (x) {} }
  const tk = (e.clientX - D.row.getBoundingClientRect().left) / TL_PX, ss = sorted(T), i = ss.indexOf(s);
  if (D.edge) { const lo = D.edge === 'a' ? (i > 0 ? ss[i - 1].b : 0) : s.a + bt, hi = D.edge === 'a' ? s.b - bt : (ss[i + 1] ? ss[i + 1].a : 1e7);
    D.to = Math.max(lo, Math.min(hi, Math.round(tk / bt) * bt)); const a = D.edge === 'a' ? D.to : s.a, b = D.edge === 'b' ? D.to : s.b;
    D.el.style.left = (a * TL_PX) + 'px'; D.el.style.width = ((b - a) * TL_PX) + 'px'; return; }
  D.el.style.transform = `translateX(${dx}px)`; D.el.classList.add('drag');
  const edges = [...new Set(ss.flatMap(x => [x.a, x.b]))].filter(x => x < s.a || x > s.b); D.to = edges.length ? edges.reduce((m, x) => Math.abs(x - tk) < Math.abs(m - tk) ? x : m) : null;
  let mk = D.row.querySelector('.secdrop'); if (!mk) { mk = document.createElement('b'); mk.className = 'secdrop'; D.row.appendChild(mk); } mk.hidden = D.to == null; if (D.to != null) mk.style.left = (D.to * TL_PX) + 'px';
});
const dragEnd = e => {
  const D = drag; drag = null; if (!D || (e && e.pointerId !== D.pid) || !D.on) return; dropAt = Date.now();
  const T = tbTab(), s = T && list(T).find(x => x.id === D.id); if (!s || D.to == null || (e && e.type === 'pointercancel')) { render(); return; }
  if (D.edge) { tbEditTab(X => { const x = list(X).find(y => y.id === D.id); if (x) x[D.edge] = D.to; }); sel = s.id; render(); return; }
  moveTo(T, s, D.to); render();
};
document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);
document.addEventListener('change', e => { const el = e.target; if (!el.classList || !el.classList.contains('secname')) return; const T = tbTab(), s = T && list(T).find(x => x.id === +el.dataset.sec); if (s) rename(s, el.value); });

return {NAMES, label, at, where, row, lines, bar, act, jump, cutAt, insertTime, removeTime, copyRange, paste, run, pick:id => { sel = id; }};
})();
if (window.fretboardAtlas) window.fretboardAtlas.sections = Sections;
