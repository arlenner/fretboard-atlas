/* Fretboard Atlas · Mastering the neck: how well you know every fret, one layer per skill (note names, intervals,
   chords rooted there, scale positions in each area), drawn on the neck, with one button that works on the weakest part.
   It reads what the app already records: quiz answers per fret, tempo tests and ratings per scale position. No schedule.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
const Mastery = (() => {
  const D = 864e5, FADE = 21 * D, WIN = 10;
  /* id, name, the quizzes that count, how fast a mastered answer is (ms), the quizzes "Work on the gaps" runs, what a slot is */
  const LAYERS = [
    {id:'notes', name:'Note names', types:['find-note', 'name-note'], ms:2500, run:['name-note', 'find-note'], unit:'frets'},
    {id:'ivs', name:'Intervals', types:['find-interval', 'name-interval', 'ear-find'], ms:3500, run:['find-interval', 'name-interval'], unit:'frets'},
    {id:'chords', name:'Chords', types:['name-chord'], ms:7000, run:['name-chord'], unit:'root areas'},
    {id:'scales', name:'Scale positions', types:[], ms:0, run:[], unit:'areas'}];
  const LV = ['Not yet', 'Learning', 'Solid', 'Mastered'], WEIGHT = [0, 0.25, 0.6, 1];
  const layer = id => LAYERS.find(l => l.id === id) || LAYERS[0];
  function cfg(){
    const c = state.mastery = Object.assign({layer:'notes', span:'12', show:true}, state.mastery || {});
    if (!LAYERS.some(l => l.id === c.layer)) c.layer = 'notes';
    if (c.span !== '24') c.span = '12';
    c.show = c.show !== false;
    return c;
  }
  const top = () => cfg().span === '24' ? 24 : 12;
  // areas of about four frets the whole way up: one 12-fret block above the 12th would swamp everything else
  const AREAS = [[0, 4], [5, 8], [9, 12], [13, 16], [17, 20], [21, 24]];
  const zones = () => AREAS.filter(z => z[0] <= top()).map(z => [z[0], z[1], `Frets ${z[0]}–${z[1]}`]);
  const zoneOf = f => zones().findIndex(z => f >= z[0] && f <= z[1]);

  /* a fret's level from its last 10 answers: mastered is 9 in 10 right and quick; solid is 3 in 4 right; fading is solid or
     better but untested for three weeks */
  function grade(rows, ms, now){
    if (!rows.length) return {lvl:0, n:0};
    const r = rows.slice(-WIN), n = r.length, ok = r.filter(a => a.ok).length, acc = ok / n;
    const t = r.filter(a => a.ok && a.ms).map(a => a.ms), med = t.length ? median(t) : null, last = r[n - 1].t;
    const lvl = n >= 5 && acc >= 0.9 && med != null && med <= ms ? 3 : n >= 3 && acc >= 0.75 ? 2 : 1;
    return {lvl, n, ok, acc, med, last, fading:lvl >= 2 && now - last > FADE};
  }
  /* what a layer grades: every fret; or for chords, each root string (the lower four of the six) in each area, since a
     shape moves as a unit and one per fret would take hundreds of answers to fill. A chord key is "string:z<area>". */
  const croot = () => { const o = []; for (let s = loStr(); s <= tunNow().length - 3; s++) o.push(s); return o; };
  const keyOf = (id, s, f) => { if (id !== 'chords') return s + ':' + f; const k = f > 20 ? -1 : zoneOf(f); return k < 0 ? null : s + ':z' + k; };
  const zoneOfKey = k => { const b = k.split(':')[1]; return b[0] === 'z' ? +b.slice(1) : zoneOf(+b); };
  function slots(id){
    const tun = tunNow(), out = [];
    if (id === 'chords') croot().forEach(s => zones().forEach((z, k) => { if (z[0] <= 20) out.push(s + ':z' + k); }));
    else for (let s = 0; s < tun.length; s++) for (let f = 0; f <= top(); f++) out.push(s + ':' + f);
    return out;
  }
  function cells(id){
    const L = layer(id), now = Date.now(), by = new Map();
    answers.forEach(a => {
      if (!L.types.includes(a.q) || a.s == null || a.f == null || (a.tun || 'std') !== state.tuning) return;
      const k = keyOf(id, a.s, a.f); if (k) (by.get(k) || by.set(k, []).get(k)).push(a);
    });
    const out = new Map(); slots(id).forEach(k => out.set(k, grade(by.get(k) || [], L.ms, now)));
    return out;
  }
  /* scale positions, per area of the neck: the best clean tempo-test speed and the best rating of any scale played there */
  const posFret = key => { const m = /^scale\|[^|]*\|[^|]*\|f(\d+)/.exec(key || ''); return m ? +m[1] : null; };
  function scaleAreas(){
    const now = Date.now(), Z = zones(), out = Z.map(() => ({lvl:0, clean:0, ms:0, last:0, rev:-1, n:0}));
    practiceLog.forEach(e => { const f = posFret(e.key), k = f == null ? -1 : zoneOf(f); if (k < 0) return;
      const o = out[k]; o.ms += e.ms || 0; o.n++; o.last = Math.max(o.last, e.ts || 0); if (e.clean) o.clean = Math.max(o.clean, e.clean); });
    Object.entries((review && review.items) || {}).forEach(([key, r]) => { const f = posFret(key), k = f == null ? -1 : zoneOf(f); if (k < 0 || !r.n) return;
      const o = out[k]; o.rev = Math.max(o.rev, r.lvl); o.last = Math.max(o.last, r.last || 0); });
    out.forEach(o => { o.lvl = o.clean >= 110 || o.rev >= REV_KNOWN ? 3 : o.clean >= 80 || o.rev >= 2 ? 2 : o.n || o.rev >= 0 ? 1 : 0; o.fading = o.lvl >= 2 && !!o.last && now - o.last > FADE; });
    return out;
  }
  const score = c => c && c.lvl ? WEIGHT[c.lvl] * (c.fading ? 0.5 : 1) : 0;

  /* everything one layer says: counts per level, per area, and its share mastered */
  let memo = null;
  function view(id){
    id = id || cfg().layer;
    const key = [id, top(), state.tuning, answers.length, practiceLog.length, Object.keys((review && review.items) || {}).length, Math.floor(Date.now() / 36e5)].join('|');
    if (memo && memo[id] && memo[id].key === key) return memo[id];
    const Z = zones(), v = {id, key, zones:Z.map(z => ({z, cnt:[0, 0, 0, 0], fading:0, total:0, score:0}))};
    if (id === 'scales') {
      v.areas = scaleAreas();
      v.areas.forEach((a, k) => { const zz = v.zones[k]; zz.cnt[a.lvl]++; zz.total = 1; zz.fading = a.fading ? 1 : 0; zz.score = score(a); zz.area = a; });
    } else {
      v.cells = cells(id);
      v.cells.forEach((c, k) => { const zz = v.zones[zoneOfKey(k)]; if (!zz) return; zz.cnt[c.lvl]++; zz.total++; if (c.fading) zz.fading++; zz.score += score(c); });
      v.zones.forEach(zz => { zz.score = zz.total ? zz.score / zz.total : 0; });
    }
    v.cnt = [0, 1, 2, 3].map(l => v.zones.reduce((a, zz) => a + zz.cnt[l], 0));
    v.fading = v.zones.reduce((a, zz) => a + zz.fading, 0);
    v.total = v.zones.reduce((a, zz) => a + zz.total, 0);
    v.pct = v.total ? Math.round(v.cnt[3] / v.total * 100) : 0;
    memo = memo || {}; memo[id] = v;
    return v;
  }
  /* the weakest area, in this order: shaky or fading frets to fix (the most of them for its size); then solid frets still
     to master; then new ground, from the lowest untried area up. Untried frets never outrank ones you're getting wrong. */
  function gaps(id){
    const Z = view(id).zones.map((zz, k) => ({k, zz})).filter(x => x.zz.total);
    const pick = f => { let best = null; Z.forEach(x => { const n = f(x.zz); if (n > 0 && (!best || n > best.need + 1e-9)) best = Object.assign({need:n}, x); }); return best; };
    const fresh = Z.find(x => x.zz.cnt[0] > 0);
    return pick(zz => (zz.cnt[1] * 3 + zz.fading * 2.5) / zz.total) || pick(zz => (zz.cnt[2] - zz.fading) / zz.total) || (fresh ? Object.assign({need:1}, fresh) : null);
  }
  const zName = z => z[0] === 0 ? `frets 0–${z[1]}` : `frets ${z[0]}–${z[1]}`;
  function gapText(id, g){
    if (!g) return 'Every area here is mastered.';
    const c = g.zz.cnt, bits = [c[1] && `${c[1]} shaky`, g.zz.fading && `${g.zz.fading} fading`, c[0] && `${c[0]} not tried yet`].filter(Boolean);
    return id === 'scales' ? `Next: ${zName(g.zz.z)}${g.zz.area && g.zz.area.clean ? ` · clean at ${g.zz.area.clean} bpm so far` : g.zz.cnt[0] ? ' · not played yet' : ''}` : `Next: ${zName(g.zz.z)}${bits.length ? ' · ' + bits.join(', ') : ''}`;
  }

  /* "Work on the gaps": a short quiz on the weakest area of this layer, leaning on its weakest frets; for scales, the
     position there goes on the neck and the tempo test is a tap away */
  let runs = 0;
  function start(id){
    id = id || cfg().layer;
    const L = layer(id), g = gaps(id);
    if (!g) { toast(`${L.name}: everything in frets 0–${top()} is mastered.${top() === 12 ? ' Try the whole neck.' : ''}`); return false; }
    const z = g.zz.z;
    if (id === 'scales') return scaleGo(z);
    const lo = id === 'chords' ? Math.max(0, z[0] - 1) : z[0], hi = id === 'chords' ? Math.min(24, z[1] + 2) : z[1], key = lo + '-' + hi;    // chord shapes need a little room
    if (!QUIZ_RANGES[key]) QUIZ_RANGES[key] = [lo, hi];
    const type = L.run[runs++ % L.run.length];
    state.tab = 'practice'; state.ptab = 'neck';
    quizStart({type, range:key, focus:'weak', mode:'count', limit:10, secs:0, endsAt:0, gap:id});
    toast(`${L.name}, ${zName(z)}: 10 questions, leaning on what you miss`);
    return true;
  }
  function scaleGo(z){
    const M = mainScale();
    if (!M) { toast('Put a scale on the neck first (Explore), then come back: its positions are what this layer tracks.'); return false; }
    const L = state.layers[0], ps = scalePositions(L).filter(p => p.f >= z[0] && p.f <= z[1]);
    if (!ps.length) { toast(`${scaleTitle(L.root, L.type)} has no position starting in ${zName(z)}.`); return false; }
    L.pos = {s:0, f:ps[0].f, style:(L.pos && L.pos.style) || 'box'}; setAnchor(L); L.visible = true;
    state.tab = 'practice'; state.ptab = 'time'; render();
    toast(`${scaleTitle(L.root, L.type)}, ${zName(z)}, is on the neck. Run a tempo test: its clean speed is what counts.`);
    return true;
  }

  /* ---- drawing ---- */
  // the map steps aside for anything else using the neck: a quiz, the heatmap, a guided lesson, a loop being followed
  const on = () => state.tab === 'practice' && !pvOn() && pgroup(state.ptab) === 'neck' && !quiz && !heatOn && !guide && !followView() && !loopShape() && cfg().show;
  function dot(s, f){
    const v = view();
    if (v.id === 'scales') { const k = zoneOf(f); if (k < 0) return ''; const a = v.areas[k]; return `<span class="dot mst mz m${a.lvl}${a.fading ? ' mf' : ''}" aria-hidden="true"></span>`; }
    const k = keyOf(v.id, s, f), c = k && v.cells.get(k); if (!c) return '';
    return `<span class="dot mst${v.id === 'chords' ? ' mz' : ''} m${c.lvl}${c.fading ? ' mf' : ''}" aria-label="${LV[c.lvl]}${c.fading ? ', fading' : ''}"></span>`;
  }
  function tapText(s, f){
    const v = view(), where = `${strOrd(s)} string, ${f ? 'fret ' + f : 'open'} · ${pn(noteName(TUNINGS[state.tuning].midi[s] + f))}`;
    if (v.id === 'scales') { const k = zoneOf(f), a = k < 0 ? null : v.areas[k]; if (!a) return where;
      return `${zName(v.zones[k].z)} · ${LV[a.lvl]}${a.fading ? ', fading' : ''}${a.clean ? ` · clean at ${a.clean} bpm` : ''}${a.ms ? ` · ${Math.round(a.ms / 60000)} min played` : ''}`; }
    const k = keyOf(v.id, s, f), c = k && v.cells.get(k); if (!c) return where + (v.id === 'chords' ? ' · chords are tracked by their root, on the lower four strings' : '');
    if (v.id === 'chords') return `Chords rooted on the ${strOrd(s)} string, ${zName(v.zones[zoneOfKey(k)].z)} · ${LV[c.lvl]}${c.fading ? ', fading' : ''}${c.n ? ` · ${c.ok} of the last ${c.n} right${c.med ? ` · ${(c.med / 1000).toFixed(1)} s` : ''}` : ''}`;
    return `${where} · ${LV[c.lvl]}${c.fading ? ', fading' : ''}${c.n ? ` · ${c.ok} of the last ${c.n} right${c.med ? ` · ${(c.med / 1000).toFixed(1)} s` : ''}` : ''}`;
  }
  const chip = (l, t) => `<span><i class="mk m${l}"></i>${t}</span>`;
  function legend(){
    const v = view(), L = layer(v.id);
    return `<span><b>Mastering the neck · ${L.name}</b><span class="lg-tip"> · ${v.cnt[3]} of ${v.total} ${L.unit} mastered</span></span>
      ${chip(3, 'mastered')}${chip(2, 'solid')}${chip(1, 'learning')}${chip(0, 'not yet')}<span><i class="mk m3 mf"></i>fading</span><span class="lg-tip">tap a fret for details</span>`;
  }
  const bar = (cnt, total) => `<span class="mbar">${[3, 2, 1].map(l => cnt[l] ? `<i class="m${l}" style="width:${cnt[l] / total * 100}%"></i>` : '').join('')}</span>`;
  function card(){
    const c = cfg(), v = view(), L = layer(c.layer), g = gaps(c.layer);
    const tabs = `<div class="seg mlayers">${LAYERS.map(l => { const x = view(l.id); return `<button type="button" data-act="mlayer" data-v="${l.id}" aria-pressed="${c.layer === l.id}">${l.name}<small>${x.pct}%</small></button>`; }).join('')}</div>`;
    const counts = `<div class="mcounts">${[3, 2, 1, 0].map(l => chip(l, `${v.cnt[l]} ${LV[l].toLowerCase()}`)).join('')}${v.fading ? `<span><i class="mk m3 mf"></i>${v.fading} fading</span>` : ''}</div>`;
    const rows = v.zones.map(zz => `<div class="mzone"><b>${zz.z[2]}</b>${bar(zz.cnt, zz.total || 1)}<small>${c.layer === 'scales' ? (zz.area.clean ? `clean ${zz.area.clean} bpm` : LV[zz.area.lvl].toLowerCase()) : `${zz.cnt[3]} of ${zz.total}`}${zz.fading && c.layer !== 'scales' ? ` · ${zz.fading} fading` : ''}</small></div>`).join('');
    const how = {notes:'Mastered: 9 of your last 10 answers on that fret right, typically under 2.5 s. Solid: 3 in 4 right. Fading: solid or better, but not tested in 3 weeks.',
      ivs:'Mastered: 9 of your last 10 right on that fret, typically under 3.5 s. Solid: 3 in 4 right. Fading: not tested in 3 weeks.',
      chords:'Each chord counts for the string its root is on, in its area of the neck. Mastered: 9 of your last 10 right, typically under 7 s. Solid: 3 in 4 right.',
      scales:'An area is solid once a scale position there is clean at 80 bpm in a tempo test, or you’ve rated it well twice; mastered at 110 bpm or once you know it. Fading: not played in 3 weeks.'}[c.layer];
    return `<div class="card mastery">
      <div class="row" style="justify-content:space-between"><b>Mastering the neck</b><span class="info">${c.layer === 'scales' && mainScale() ? esc(scaleTitle(mainScale().root, mainScale().type)) + ' and any other scale' : `frets 0–${top()}`}</span></div>
      ${tabs}
      <div class="mhead"><b>${v.pct}%</b><span>${v.cnt[3]} of ${v.total} ${L.unit} mastered</span></div>
      ${bar(v.cnt, v.total || 1)}${counts}
      <div class="mzones">${rows}</div>
      <div class="row"><button type="button" class="btn primary big-btn" data-act="mgo"${g ? '' : ' disabled'}>${c.layer === 'scales' ? '▶ Play the weakest area' : '▶ Work on the gaps'}</button><span class="opt-note">${gapText(c.layer, g)}</span></div>
      <div class="row"><div class="seg">${[['12', 'Frets 0–12'], ['24', 'Whole neck']].map(([k, t]) => `<button type="button" data-act="mspan" data-v="${k}" aria-pressed="${c.span === k}">${t}</button>`).join('')}</div>
        <label class="chk"><input type="checkbox" data-act="mshow"${c.show ? ' checked' : ''}> Show on the neck</label></div>
      <span class="opt-note tip">${how}</span>
    </div>`;
  }
  function handle(act, b){
    const c = cfg(), v = b.dataset.v;
    if (act === 'mlayer') { c.layer = v; save(); render(); return true; }
    if (act === 'mspan') { c.span = v; save(); render(); return true; }
    if (act === 'mshow') { c.show = !!b.checked; save(); render(); return true; }
    if (act === 'mgo') { start(); render(); return true; }
    return false;
  }

  /* how much the chord quiz should lean on a root here: untried or shaky areas most, mastered ones least */
  function chordWeight(s, f){ const k = keyOf('chords', s, f), c = k && view('chords').cells.get(k); return !c ? 1 : [4, 3, 1.6, 1][c.lvl] * (c.fading ? 2 : 1); }
  const api = {LAYERS, chordWeight, LV, cfg, grade, cells, scaleAreas, view, gaps, start, on, dot, tapText, legend, card, handle, zones};
  if (window.fretboardAtlas) window.fretboardAtlas.mastery = api;
  return api;
})();
