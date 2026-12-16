/* Fretboard Atlas Â· Chord positions and voicings, the Pinboard, the Looper.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= chord positions & voicings ================= */
function nearestFret(s, pc, near){
  const tun = TUNINGS[state.tuning].midi; let best = null;
  for (let f = 0; f <= 24; f++) if (mod(tun[s] + f) === pc && (best == null || Math.abs(f - near) < Math.abs(best - near))) best = f;
  return best;
}
function rootPositions(L){
  const tun = TUNINGS[state.tuning].midi, out = [];      // (chords sit on the top six: on a 7 or 8-string the strings under them are for scales and riffs)
  for (let f = 0; f <= 20; f++) for (let s = loStr(); s <= tun.length - 3; s++) if (mod(tun[s] + f) === L.root) out.push({s, f});
  return out.sort((a, b) => a.f - b.f || a.s - b.s);
}
const voicingCache = new Map();
/* best playable voicing with the root as bass at (s0, rf): one note per string above it, 4-fret span, ≤4 fingers */
const no5Of = L => !!L.fit && (L.hidden || []).includes('5');
function findVoicing(root, type, s0, rf, no5){
  const key = [state.tuning, root, type, s0, rf, no5 ? 'x5' : ''].join('|');
  if (voicingCache.has(key)) return voicingCache.get(key);
  const tun = TUNINGS[state.tuning].midi, c = CHORDS[type];
  const tones = new Set(c.labels.filter(l => !(no5 && l === '5')).map(l => mod(root + semi(l))));
  const opt = new Set(no5 ? ['5'] : []);
  if (c.labels.length >= 4) opt.add('5');
  if (c.labels.includes('11') || c.labels.includes('13')) opt.add('9');
  if (c.labels.includes('13')) opt.add('11');
  if (c.labels.includes('11')) opt.add('3');
  const required = c.labels.filter(l => !opt.has(l)).map(l => mod(root + semi(l)));
  let best = null;
  const los = rf === 0 ? [1] : [];
  for (let lo = Math.max(1, rf - 3); lo <= rf; lo++) los.push(lo);
  for (const lo of los) {
    const hi = lo + 3;
    const options = [];
    for (let s = s0 + 1; s < Math.min(tun.length, s0 + 6); s++) {
      const o = [-1];
      if (lo === 1 && tones.has(mod(tun[s]))) o.push(0);   // open strings only in first position
      for (let f = lo; f <= hi; f++) if (tones.has(mod(tun[s] + f))) o.push(f);
      options.push(o);
    }
    const pick = new Array(options.length);
    const walk = k => {
      if (k === options.length) {
        const notes = [{s:s0, f:rf}];
        pick.forEach((f, j) => { if (f >= 0) notes.push({s:s0 + 1 + j, f}); });
        const pcs = new Set(notes.map(n => mod(tun[n.s] + n.f)));
        if (!required.every(pc => pcs.has(pc))) return;
        const fretted = notes.filter(n => n.f > 0).map(n => n.f);
        let fingers = 0;
        if (fretted.length) {
          const minF = Math.min(...fretted), maxF = Math.max(...fretted);
          if (maxF - minF > 3) return;
          fingers = fretted.filter(f => f > minF).length + 1;
          if (fingers > 4) return;
          // a barre (two or more notes at the lowest fret) covers every string between them: none of those can ring open
          const barre = notes.filter(n => n.f === minF);
          if (barre.length >= 2) {
            const bs = Math.min(...barre.map(n => n.s)), be = Math.max(...barre.map(n => n.s));
            if (notes.some(n => n.f === 0 && n.s > bs && n.s < be)) return;
          }
        }
        // interior mutes (a skipped string between played ones) are awkward
        const played = notes.map(n => n.s), top = Math.max(...played);
        let interior = 0; for (let s = s0; s <= top; s++) if (!played.includes(s)) interior++;
        const opens = notes.filter(n => n.f === 0).length;
        // prefer the root under the first finger: shapes that stretch below the root fret lose a little per fret
        const below = fretted.length ? Math.max(0, rf - Math.min(...fretted)) : 0;
        const score = notes.length * 3 - interior * 4 + opens * 0.5 + pcs.size * 0.5 - fingers * 0.3 - below * 0.4;
        if (!best || score > best.score) best = {score, shape:notes, lo, hi};
        return;
      }
      for (const f of options[k]) { pick[k] = f; walk(k + 1); }
    };
    walk(0);
  }
  voicingCache.set(key, best);
  return best;
}
function voicingFor(L){
  if (!L.pos) return null;
  const v = findVoicing(L.root, L.type, L.pos.s, L.pos.f, no5Of(L));
  if (v) return v;
  const lo = Math.max(1, L.pos.f - 1);
  return {shape:null, lo, hi:lo + 3};
}
function tabText(shape){
  const fr = tunNow().map((_, s) => { const q = shape.find(z => z.s === s); return q ? String(q.f) : 'x'; });
  return fr.some(x => x.length > 1) ? fr.join('-') : fr.join('');
}
/* where on the neck a position sits: midpoint of its lowest and highest fret (open strings count as 0) */
function shapeCenter(shape){ const fr = shape.map(q => q.f); return (Math.min(...fr) + Math.max(...fr)) / 2; }
function posCenter(L, pos){
  if (L.kind === 'scale') { const fp = scalePosFor(Object.assign({}, L, {pos})); return fp && fp.shape.length ? shapeCenter(fp.shape) : pos.f + 1.5; }
  const v = findVoicing(L.root, L.type, pos.s, pos.f, no5Of(L)); return v ? shapeCenter(v.shape) : pos.f + 1.5;
}
/* remember the hand area the player chose; later chords and scales stay near it instead of drifting */
function setAnchor(L){ if (L.pos) L.anchor = posCenter(L, L.pos); }
/* after the root, type or kind changes: pick the playable position closest to the anchored area */
function adjustPos(L){
  if (!L.pos) return;
  const anchor = L.anchor != null ? L.anchor : L.pos.f + 1.5;
  let cands;
  if (L.kind === 'scale') cands = scalePositions(L).map(p => Object.assign({s:p.s, f:p.f, style:L.pos.style || 'box'}, p.d ? {d:p.d} : {}));
  else cands = rootPositions(L).filter(p => findVoicing(L.root, L.type, p.s, p.f, no5Of(L))).map(p => ({s:p.s, f:p.f}));
  if (!cands.length) { L.pos = null; return; }
  // closest to the anchor; ties go to the lower string (fuller bass), then the lower fret
  cands.sort((a, b) => Math.abs(posCenter(L, a) - anchor) - Math.abs(posCenter(L, b) - anchor) || a.s - b.s || a.f - b.f);
  L.pos = cands[0];
}

/* ---- scale positions: each starts on a scale note on the low E string, numbered from the root ---- */
const isArp = L => L.kind === 'scale' && SCALES[L.type] && SCALES[L.type].arp;
/* arpeggio shape around a root position: the chord's hand position (like CAGED shapes), as a box or a sweep */
/* CAGED: each shape is named for the open chord it comes from, and set by its lowest root and which way the
   hand sits from it — up (root under the index finger) or down (root under the pinky). */
// w: the hand window in frets from that root (the A shape reaches one fret back for the 3rd on the 4th string)
const CAGED = [{n:'C', s:1, d:-1, w:[-3, 0]}, {n:'A', s:1, d:1, w:[-1, 3]}, {n:'G', s:0, d:-1, w:[-3, 0]}, {n:'E', s:0, d:1, w:[0, 3]}, {n:'D', s:2, d:1, w:[0, 3]}];
const cagedOf = pos => CAGED.find(c => c.s === (pos.s || 0) - loStr() && c.d === (pos.d || 1)) || CAGED[3];      // (on a 7 or 8-string, counted from the low E of the top six)
const arpWindow = pos => { const w = cagedOf(pos).w; return [Math.max(0, pos.f + w[0]), pos.f + w[1]]; };
function arpShape(L){
  const tun = TUNINGS[state.tuning].midi, S = SCALES[L.type];
  const pcs = new Set(S.labels.map(l => mod(L.root + semi(l))));
  const [lo, hi] = arpWindow(L.pos);
  const shape = [];
  if (L.pos.style === 'nps') shape.push(...sweepShape(tun, pcs, L.root, lo, hi));
  else for (let s = 0; s < tun.length; s++) for (let f = Math.max(0, lo); f <= hi; f++) if (pcs.has(mod(tun[s] + f))) shape.push({s, f});
  const frets = shape.map(q => q.f);
  return {shape, lo:Math.min(...frets), hi:Math.max(...frets), scale:true};
}
/* sweep: consecutive chord tones from the low E to the high e, each on the same string or the next, inside
   the shape's 4-fret window (a fret past either edge allowed, at a cost). Searches every way to do that and
   keeps the most sweepable: one note per middle string (two at most on the outer strings, like the classic
   2-1-1-1-2 roll), as little stretch as possible, as many notes as fit, ending on the root if it can. */
function sweepShape(tun, pcs, root, lo, hi){
  const flo = Math.max(0, lo - 1), fhi = hi + 1, top = tun.length - 1;
  const path = [];
  let best = null, bestScore = Infinity;
  const score = () => {
    const per = {}; path.forEach(q => { per[q.s] = (per[q.s] || 0) + 1; });
    const sFirst = path[0].s;
    let midDoubles = 0; for (const k in per) if (+k !== sFirst && +k !== top && per[k] > 1) midDoubles += per[k] - 1;
    const last = path[path.length - 1], endsOnRoot = mod(tun[last.s] + last.f) === root;
    // a top-string reach up to the root (the 12-17 on the high e) is a slide or stretch at the end, not hand span
    const body = endsOnRoot && last.s === top && per[top] === 2 ? path.slice(0, -1) : path;
    const fr = body.map(q => q.f), span = Math.max(...fr) - Math.min(...fr);
    const outside = path.filter(q => q.f < lo || q.f > hi).length;
    return midDoubles * 2.5 + span * 1.5 + outside * 1.5 + sFirst * 4 - path.length * 1.2 - (endsOnRoot ? 1.5 : 0);
  };
  const dfs = (s, cnt, mn, mx) => {
    const cur = path[path.length - 1];
    if (s === top) { const sc = score(); if (sc < bestScore) { bestScore = sc; best = path.slice(); } }
    let m = tun[cur.s] + cur.f + 1; while (!pcs.has(mod(m))) m++;   // the next chord tone up
    for (const [x, c] of [[s, cnt + 1], [s + 1, 1]]) {
      if (x > top || c > 2) continue;
      const f = m - tun[x];
      if (f < flo || f > fhi) continue;
      const nmn = Math.min(mn, f), nmx = Math.max(mx, f);
      if (nmx - nmn > 5) continue;
      path.push({s:x, f}); dfs(x, c, nmn, nmx); path.pop();
    }
  };
  // start on any chord tone in the window on the low strings (the low E first, if it has one)
  for (let s0 = 0; s0 <= tun.length - 4; s0++) for (let f = flo; f <= fhi; f++) if (pcs.has(mod(tun[s0] + f))) {
    path.push({s:s0, f}); dfs(s0, 1, f, f); path.pop();
  }
  return best || [];
}
function scalePositions(L){
  const tun = TUNINGS[state.tuning].midi, labels = layerLabels(L), out = [];
  if (isArp(L)) {     // arpeggios: the five CAGED shapes, up the neck in order
    const o = loStr();
    CAGED.forEach(c => { for (let f = 0; f <= 17; f++) if (mod(tun[c.s + o] + f) === L.root) {
      if (f + c.w[0] < (c.w[0] < -1 ? 0 : -1)) continue;            // a down shape needs room below its root
      const lo = Math.max(0, f + c.w[0]), hi = f + c.w[1];
      if (lo <= 14) out.push({s:c.s + o, f, d:c.d, cag:c.n, lo, hi, n:1, label:'1'});
    } });
    return out.sort((a, b) => a.lo - b.lo || a.s - b.s);
  }
  for (let f = 0; f <= 14; f++) {
    const k = labels.findIndex(l => mod(L.root + semi(l)) === mod(tun[0] + f));
    if (k >= 0) out.push({s:0, f, n:k + 1, label:labels[k]});
  }
  return out;
}
function scalePosFor(L){
  if (!L.pos) return null;
  if (isArp(L)) return arpShape(L);
  const tun = TUNINGS[state.tuning].midi, labels = layerLabels(L);
  const pcs = new Set(labels.map(l => mod(L.root + semi(l))));
  const f0 = L.pos.f, shape = [];
  if (L.pos.style === 'nps') {
    const per = labels.length >= 7 ? 3 : 2;
    const midis = []; for (let m = tun[0]; m <= tun[tun.length - 1] + 24; m++) if (pcs.has(mod(m))) midis.push(m);
    let idx = midis.indexOf(tun[0] + f0);
    for (let s = 0; s < tun.length && idx >= 0; s++) {
      let n = 0;
      while (n < per && idx < midis.length) {
        const f = midis[idx] - tun[s];
        if (f < 0) { idx++; continue; }
        if (f > 24) break;
        shape.push({s, f}); idx++; n++;
      }
    }
  } else {
    const lo = Math.max(0, f0 - 1), hi = f0 === 0 ? 4 : f0 + 3;
    for (let s = 0; s < tun.length; s++) for (let f = lo; f <= hi; f++) if (pcs.has(mod(tun[s] + f))) shape.push({s, f});
  }
  const frets = shape.map(q => q.f);
  return {shape, lo:Math.min(...frets), hi:Math.max(...frets), scale:true};
}
/* does the notes-per-string run from this position cover all six strings without skipping a scale note? (some run off the nut) */
function npsClean(L, f){
  const tun = TUNINGS[state.tuning].midi, labels = layerLabels(L), pcs = new Set(labels.map(l => mod(L.root + semi(l))));
  const F = scalePosFor(Object.assign({}, L, {pos:{s:0, f, style:'nps'}})), m = F.shape.map(q => tun[q.s] + q.f);
  if (m.length !== (labels.length >= 7 ? 3 : 2) * tun.length) return false;
  let n = 0; for (let k = Math.min(...m); k <= Math.max(...m); k++) if (pcs.has(mod(k))) n++;
  return n === m.length;
}
/* lessons saved before notes per string became the default move over to it, once */
function lessonsToNps(){
  const cfg = state.lesson.cfg; if (cfg.npsV) return;
  reviewSeed();
  if (cfg.style !== 'mix') cfg.style = 'nps';
  cfg.npsV = 1;
  const conv = it => { if (it && it.kind === 'scale' && it.pos && it.pos.style !== 'nps' && SCALES[it.type] && !SCALES[it.type].arp && npsClean(itemLike(it), it.pos.f)) it.pos = Object.assign({}, it.pos, {style:'nps'}); };
  state.lesson.items.forEach(conv); (state.lesson.mine || []).forEach(conv);
  Object.keys(review.items).forEach(k => {
    const r = review.items[k]; if (!r || !r.item) return;
    conv(r.item); const n = r.item.kind === 'scale' ? itemKey(r.item) : k;
    if (n !== k) { delete review.items[k]; if (!review.items[n]) review.items[n] = r; }
  });
  saveReview(); save();
}
function focusFor(L){ return Triads.on(L) ? Triads.focus(L) : L.kind === 'scale' ? scalePosFor(L) : voicingFor(L); }

/* ================= pinboard ================= */
let toastTimer = null;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2400);
}
function chordName(root, type){ return pn(rootName(root, CHORDS[type].labels)) + CHORDS[type].sym; }
function addPin(p){
  if (state.pins.length >= MAX_PINS) { toast(`The board holds ${MAX_PINS} chords. Remove one to pin more.`); return false; }
  state.pins.push(Object.assign({id:state.nextPin++, shape:null, tuning:null, sel:false}, p));
  return true;
}
function pinFromChord(root, type){ return addPin({root:mod(root), type, name:chordName(root, type)}); }
function pinFromPicks(){
  const tun = TUNINGS[state.tuning].midi;
  const sorted = state.picks.map(p => Object.assign({}, p, {midi:tun[p.s] + p.f})).sort((a, b) => a.midi - b.midi);
  if (!sorted.length) return false;
  const pcs = sorted.map(p => mod(p.midi));
  const {exact, sel:top} = readings(state.picks);
  const shape = state.picks.map(p => ({s:p.s, f:p.f}));
  const alt = exact.filter(c => c !== top).slice(0, 3).map(c => c.name);
  if (top) return addPin({root:top.root, type:top.type, name:top.name, alt, shape, tuning:state.tuning});
  return addPin({root:pcs[0], type:null, name:[...new Set(pcs)].map(pc => pn(noteName(pc))).join(' '), shape, tuning:state.tuning});
}
/* every playable voicing of a pinned chord that has no shape of its own, low to high on the neck */
function pinVoicings(p){
  if (p.shape || !p.type) return [];
  const find = no5 => rootPositions(p).map(q => { const v = findVoicing(p.root, p.type, q.s, q.f, no5); return v && {s:q.s, f:q.f, shape:v.shape, score:v.score, no5}; }).filter(Boolean);
  const full = find(false);
  return full.length ? full : CHORDS[p.type].labels.includes('5') ? find(true) : [];
}
/* the voicing a pin shows: the one the player stepped to, or else a full, easy one low on the neck */
function pinVoicing(p, vs){
  vs = vs || pinVoicings(p);
  return vs.find(v => p.pos && v.s === p.pos.s && v.f === p.pos.f)
    || vs.reduce((a, v) => !a || v.score - shapeCenter(v.shape) * .7 > a.score - shapeCenter(a.shape) * .7 ? v : a, null);
}
/* what the Looper and play-along use: a fixed shape, or a voicing the player chose on the card */
function pinChosen(p){
  if (p.shape) return {shape:p.shape, tuning:p.tuning};
  const v = p.pos && pinVoicings(p).find(z => z.s === p.pos.s && z.f === p.pos.f);
  return v ? {shape:v.shape, tuning:state.tuning} : {shape:null, tuning:null};
}
function pinMidis(p){
  if (p.shape) { const tun = TUNINGS[p.tuning || 'std'].midi; return p.shape.map(q => tun[q.s] + q.f); }
  const v = pinVoicing(p);
  if (v) return v.shape.map(q => TUNINGS[state.tuning].midi[q.s] + q.f);
  return p.type ? chordMidis(p.root, p.type) : [];
}
/* a small chord box: strings low to high, left to right; dots coloured by interval */
function diagram(p){
  const tun = TUNINGS[p.tuning || 'std'].midi;
  const fretted = p.shape.filter(q => q.f > 0).map(q => q.f);
  const maxF = fretted.length ? Math.max(...fretted) : 0, minF = fretted.length ? Math.min(...fretted) : 1;
  const start = maxF <= 4 ? 1 : minF;
  const rows = Math.max(4, maxF - start + 1);
  const NS = tun.length, x = s => 18 + s * 13, y = r => 16 + r * 15, W = 18 + (NS - 1) * 13 + 9, H = y(rows) + 4;
  let g = '';
  for (let r = 0; r <= rows; r++) g += `<line class="${r === 0 && start === 1 ? 'nut' : ''}" x1="${x(0)}" x2="${x(NS - 1)}" y1="${y(r)}" y2="${y(r)}"/>`;
  for (let s = 0; s < NS; s++) g += `<line x1="${x(s)}" x2="${x(s)}" y1="${y(0)}" y2="${y(rows)}"/>`;
  if (start > 1) g += `<text x="2" y="${y(0) + 11}">${start}</text>`;
  for (let s = 0; s < NS; s++) {
    const q = p.shape.find(z => z.s === s);
    if (!q) { g += `<text x="${x(s) - 3}" y="10">×</text>`; continue; }
    const pc = mod(tun[s] + q.f);
    const fill = p.type && byIv() ? `var(--i${mod(pc - p.root)})` : 'var(--ink)';
    if (q.f === 0) g += `<circle class="od" cx="${x(s)}" cy="7" r="3.6"/>`;
    else g += `<circle class="fd" cx="${x(s)}" cy="${y(q.f - start) + 7.5}" r="5.2" style="fill:${fill}"/>`;
  }
  return `<svg class="diag" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chord diagram">${g}</svg>`;
}
/* ================= Looper: drag chords into a lane and loop them ================= */
/* chord search: "F#m7b5", "Dmaj9#11", "Bb13", "Eø", "C-7", "AΔ7"… → matching chords, exact first, then ones that start that way */
const CHORD_ALIAS = {'M':'', 'maj':'', 'M7':'maj7', 'Δ':'maj7', 'Δ7':'maj7', '^7':'maj7', 'ma7':'maj7', 'M9':'maj9', 'M13':'maj13', 'min':'m', 'mi':'m', '-':'m',
  'min7':'m7', 'ø':'m7b5', 'ø7':'m7b5', '°':'dim', 'o':'dim', '°7':'dim7', 'o7':'dim7', '+':'aug', '+7':'7#5', 'dom7':'7', 'mM7':'m(maj7)', 'mmaj7':'m(maj7)', 'mΔ7':'m(maj7)', 'alt':'7alt'};
const normSym = s => s.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[()\s]/g, '').toLowerCase();
const SYM_INDEX = () => CHORD_ORDER.map(t => ({t, k:normSym(CHORDS[t].sym)}));
function findChords(q){
  const s = String(q || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b'), m = /^([A-Ga-g])(#|b)?(.*)$/.exec(s);
  if (!m) return [];
  const rname = m[1].toUpperCase() + (m[2] || ''), root = pcOf(rname);
  let rest = m[3].split('/')[0].trim();
  if (CHORD_ALIAS[rest] !== undefined) rest = CHORD_ALIAS[rest];
  else { if (rest[0] === '-') rest = 'm' + rest.slice(1); if (/^M(?!aj)/.test(rest)) rest = 'maj' + rest.slice(1); rest = rest.replace(/^Δ/, 'maj').replace(/([0-9])\+([0-9])/g, '$1#$2').replace(/([0-9])-([0-9])/g, '$1b$2'); }
  const key = normSym(rest), idx = SYM_INDEX();
  const hits = idx.filter(x => x.k === key).concat(idx.filter(x => x.k !== key && x.k.startsWith(key)));
  return hits.slice(0, 14).map(x => ({root, type:x.t, name:pn(rname) + CHORDS[x.t].sym}));
}
const LANE_MAX = 32;
const barsLabel = b => b === 0.5 ? '½ bar' : b === 2 ? '2 bars' : '1 bar';
function laneAdd(items, at){
  const room = LANE_MAX - state.lane.length;
  if (room <= 0) { toast(`The Looper holds ${LANE_MAX} chords.`); return 0; }
  const add = items.slice(0, room).map(c => Object.assign({root:mod(c.root), type:c.type, name:c.name, bars:c.bars || 1}, c.shape ? {shape:c.shape.map(q => ({s:q.s, f:q.f})), tuning:c.tuning || 'std'} : {}));
  state.lane.splice(at == null ? state.lane.length : at, 0, ...add);
  refreshLoop();
  return add.length;
}
const pinToLane = p => ({root:p.root, type:p.type, name:p.name, ...pinChosen(p)});
function foundHtml(q){
  if (!String(q || '').trim()) return '<span class="info tip">Type a chord name: F♯m7♭5, Dmaj9♯11, B♭13, E7alt, Cø, A–7…</span>';
  const hits = findChords(q);
  if (!hits.length) return '<span class="info">Start with a note name, A to G (with ♯ or ♭), then the chord: “Gm9”, “C7♯9”.</span>';
  return hits.map(c => `<button type="button" class="chip found-c" data-drag="chord:${c.root}:${c.type}" data-act="laneadd" data-r="${c.root}" data-t="${c.type}" title="${CHORDS[c.type].name}. Tap to add, or drag into the Looper">＋ ${c.name}</button>`).join('');
}
let laneClearArmed = false;
function laneHtml(){
  const L = state.lane, playing = loop.on && state.backing.source === 'lane';
  const total = L.reduce((a, it) => a + (it.bars || 1), 0);
  const A = L.length ? cpAnalyze(cpLane(), cpFixed()) : null, view = state.compose.view, at = cpPos(L.length);
  const slots = L.map((it, k) => `<div class="slot${view === 'next' && k === at ? ' sel' : ''}${playing && loop.idx === k ? ' on' : ''}" data-drag="lane:${k}" data-k="${k}" style="--bars:${it.bars || 1}">
      <button type="button" class="slot-main" data-act="laneshow" data-k="${k}" aria-label="Show ${esc(it.name)} on the neck"><small>${k + 1}</small><b>${esc(it.name)}</b><em title="Its place in ${keyTitle(A.rows[k].key)}">${A.rows[k].num}</em></button>
      <i class="ten" style="width:${Math.round(10 + A.rows[k].tension * 90)}%${view ? '' : '; visibility:hidden'}" title="Tension"></i>
      <span class="slot-acts"><button type="button" class="ib" data-act="lanebars" data-k="${k}" aria-label="Length ${barsLabel(it.bars || 1)}, tap to change">${barsLabel(it.bars || 1)}</button><button type="button" class="ib" data-act="lanedel" data-k="${k}" aria-label="Remove ${esc(it.name)}">✕</button></span></div>`).join('');
  return `<div class="card looper">
    <div class="row" style="justify-content:space-between"><b>Looper</b><span class="info">${L.length ? `${L.length} chord${L.length > 1 ? 's' : ''} · ${total % 1 ? total.toFixed(1) : total} bar${total === 1 ? '' : 's'} a loop` : 'Build a progression and loop it'}</span></div>
    <div class="lane${L.length ? '' : ' empty'}" aria-label="Looper lane">${slots}<div class="lane-end">${L.length ? 'Drop here' : 'Drag chords here from the search or your pins, or tap ＋ on one'}</div></div>
    <div class="row">
      <button type="button" class="btn primary" data-act="laneplay"${L.length ? '' : ' disabled'}>${playing ? '■ Stop' : '▶ Loop it'}</button>
      <span class="stepper"><button type="button" class="ib" data-act="mbpm" data-v="-5" aria-label="5 bpm slower">−5</button><span class="val">${state.metro.bpm} bpm</span><button type="button" class="ib" data-act="mbpm" data-v="5" aria-label="5 bpm faster">+5</button></span>
      ${L.length ? `<button type="button" class="btn" data-act="laneclear">${laneClearArmed ? 'Tap again to clear' : 'Clear'}</button>` : ''}
      <span class="info tip">Drag slots to reorder · tap a length to change it · sound and drums are set in Practice › Play along</span></div>
    ${L.length ? `<div class="row"><span class="rl">On the neck while it loops</span><div class="seg">${[['shape', 'Chord shapes'], ['tones', 'Chord and scale'], ['off', 'My layers']].map(([v, t]) => `<button type="button" data-act="laneview" data-v="${v}" aria-pressed="${laneView() === v}">${t}</button>`).join('')}</div></div>` : ''}
    <div class="find">
      <input type="search" id="laneFind" class="sel" placeholder="Find a chord: F♯m7♭5, Dmaj9♯11, B♭13…" autocomplete="off" spellcheck="false" value="${esc(state.laneQ || '')}" aria-label="Find a chord to add">
      <div class="found" id="laneFound">${foundHtml(state.laneQ)}</div>
    </div>
  </div>`;
}
let clearArmed = false, clearTimer = null;
function renderPins(){
  if (!state.pins.length) {
    return laneHtml() + composeHtml() + `<div class="empty"><h3>Pin chords to build a progression</h3>
      <p class="tip">Pinned chords stay here in order, so you can play them through, step through them on the neck, or overlay a few at once to compare.</p>
      <p>Pin a shape from the <b>Chord finder</b>, a chord or a whole progression from the <b>Circle of fifths</b>, or tap <b>Pin</b> on any chord layer.</p>
      <div class="row"><button type="button" class="btn primary" data-act="pinex">Pin an example: I–V–vi–IV in G</button></div></div>`;
  }
  const nSel = state.pins.filter(p => p.sel && p.type).length;
  const cards = state.pins.map((p, k) => {
    const sub = p.shape
      ? (p.type ? CHORDS[p.type].name : 'Custom shape') + (p.tuning && p.tuning !== 'std' ? ' · ' + TUNINGS[p.tuning].name.split('  ')[0] : '')
      : CHORDS[p.type].name;
    const vs = pinVoicings(p), v = pinVoicing(p, vs), at = vs.indexOf(v);
    const body = p.shape ? `${diagram(p)}<span class="tabtxt">${tabText(p.shape)}</span>`
      : `${v ? `${diagram({shape:v.shape, root:p.root, type:p.type, tuning:state.tuning})}<span class="tabtxt">${tabText(v.shape)}${v.no5 ? ' · no 5' : ''}</span>` : ''}<span class="pin-notes">${CHORDS[p.type].labels.map(l => pn(spell(rootName(p.root, CHORDS[p.type].labels), l))).join(' ')}</span>`;
    const ck = Array.isArray(state.compare) ? state.compare.indexOf(p.id) : -1;
    return `<div class="pin${state.pinView === p.id ? ' active' : ''}${p.sel ? ' sel' : ''}"${p.type ? ` data-drag="pin:${p.id}"` : ''}>
      <span class="pin-num pin-drag"${p.type ? ` data-drag="pin:${p.id}" title="Drag into the Looper"` : ''}>${ck >= 0 ? `<i style="--c:var(--l${ck})"></i>` : ''}${k + 1}</span>
      <button type="button" class="pin-main" data-act="pinshow" data-id="${p.id}" aria-label="Show ${p.name} on the neck"><b>${p.name}</b><small>${sub}</small>${p.alt && p.alt.length ? `<small>also ${p.alt.join(', ')}</small>` : ''}${body}</button>
      ${vs.length > 1 ? `<div class="row pin-v"><button type="button" class="ib" data-act="pinvoice" data-id="${p.id}" data-v="-1" aria-label="Voicing lower on the neck"${at <= 0 ? ' disabled' : ''}>◀</button><span class="info" aria-label="Voicing ${at + 1} of ${vs.length}">${at + 1} of ${vs.length}</span><button type="button" class="ib" data-act="pinvoice" data-id="${p.id}" data-v="1" aria-label="Voicing higher on the neck"${at >= vs.length - 1 ? ' disabled' : ''}>▶</button></div>` : ''}
      <div class="pin-acts">
        <button type="button" class="ib" data-act="pinplay" data-id="${p.id}" aria-label="Play ${p.name}">▶</button>
        ${p.type ? `<button type="button" class="ib" data-act="pinlane1" data-id="${p.id}" aria-label="Add ${p.name} to the Looper" title="Add to the Looper">＋</button>` : ''}
        <span class="row pin-edit" style="gap:4px"><button type="button" class="ib" data-act="pinmove" data-id="${p.id}" data-v="-1" aria-label="Move earlier"${k === 0 ? ' disabled' : ''}>←</button>
        <button type="button" class="ib" data-act="pinmove" data-id="${p.id}" data-v="1" aria-label="Move later"${k === state.pins.length - 1 ? ' disabled' : ''}>→</button>
        <button type="button" class="ib" data-act="pindel" data-id="${p.id}" aria-label="Remove ${p.name}">✕</button>
        ${p.type ? `<label class="chk"><input type="checkbox" id="pinsel-${p.id}" data-act="pinsel" data-id="${p.id}"${p.sel ? ' checked' : ''}> Compare</label>` : ''}</span>
      </div></div>`;
  }).join('');
  const pe = foldOpen('pinedit', false);
  return laneHtml() + composeHtml() + fold('pins', 'Pins', `${state.pins.length} pinned`, `<div class="toolbar2">
      <button type="button" class="btn primary" data-act="pinplayall">▶ Play all</button>
      <button type="button" class="btn" data-act="pinlane">All to the Looper</button>
      ${Array.isArray(state.compare) && state.compare.length
        ? `<button type="button" class="btn primary" data-act="pinuncompare">Stop comparing</button>`
        : `<button type="button" class="btn" data-act="pincompare"${pe || nSel ? '' : ' hidden'}${nSel ? '' : ' disabled'}>Compare ${nSel > 1 ? nSel + ' chords' : nSel === 1 ? '1 chord' : 'chords'} on the neck</button>`}
      <button type="button" class="btn" data-act="pinclear"${pe ? '' : ' hidden'}>${clearArmed ? 'Tap again to clear all' : 'Clear board'}</button>
      <button type="button" class="btn" data-act="fold" data-v="pinedit" aria-pressed="${pe}">${pe ? 'Done' : 'Edit and compare'}</button>
      <span class="info tip">Tap a chord to show it on the neck. Tick Compare on up to four to overlay them.</span>
    </div>
    <div class="pins${pe ? ' edit' : ''}">${cards}</div>`, true);
}
function showPin(p){
  state.compare = null;
  if (p.shape) {
    if (p.tuning && p.tuning !== state.tuning) { state.tuning = p.tuning; toast(`Switched tuning to ${TUNINGS[p.tuning].name.split('  ')[0]} for this shape`); }
    state.pinView = p.id; state.tap = null;
    render(); revealNeck();
  } else {
    loadMain('chord', p.root, p.type);
    const v = pinVoicing(p), L = state.layers[0];
    if (v && !v.no5 && L && L.kind === 'chord') { L.pos = {s:v.s, f:v.f}; setAnchor(L); }
    state.pinView = p.id; render();
  }
}

