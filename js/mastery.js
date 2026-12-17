/* Fretboard Atlas · Mastering the neck: how well you know every fret, one layer per skill (note names, intervals,
   chords rooted there, scale positions in each area), drawn on the neck, with one button that works on the weakest part.
   It reads what the app already records: quiz answers per fret, tempo tests and ratings per scale position. No schedule.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
const Mastery = (() => {
  const D = 864e5, FADE = 21 * D, WIN = 10;
  /* id, name, the quizzes that count, how fast a mastered answer is (ms), the quizzes "Work on the gaps" runs, what a slot is */
  const LAYERS = [
    {id:'notes', name:'Note names', types:['find-note', 'name-note', 'name-fret', 'name-string', 'same-pitch'], ms:2500, run:['name-note', 'find-note', 'name-fret', 'name-string', 'same-pitch'], unit:'spots'},
    {id:'ivs', name:'Intervals', types:['find-interval', 'name-interval', 'all-interval', 'name-around', 'ear-find'], ms:3500, run:['find-interval', 'name-interval', 'all-interval', 'name-around'], unit:'spots'},
    {id:'chords', name:'Chords', types:['name-chord'], ms:7000, run:['name-chord'], unit:'root areas'},
    {id:'triads', name:'Triads', types:['build-triad'], ms:5000, run:['build-triad'], unit:'string groups'},
    {id:'scales', name:'Scale positions', types:[], ms:0, run:[], unit:'strings'},
    {id:'ear', name:'Ear', types:['ear-interval', 'ear-chord'], ms:0, run:[], unit:'sounds'}];
  /* the Ear layer isn't on the neck: each interval and each chord quality is a slot, graded like a fret. Its two groups
     stand in for areas, so the bars, the gaps and "Work on the gaps" work the same way. */
  const EAR = () => [
    {name:'Intervals', type:'ear-interval', field:'iv', ms:4000, units:POOL_ALL.map(iv => ({k:iv, lab:ivLabel(iv)}))},
    {name:'Chords', type:'ear-chord', field:'ci', ms:5000, units:EAR_CHORDS.map((c, k) => ({k, lab:c[1]}))}];
  const LV = ['Not yet', 'Learning', 'Solid', 'Mastered'], WEIGHT = [0, 0.25, 0.6, 1];
  const layer = id => LAYERS.find(l => l.id === id) || LAYERS[0];
  function cfg(){
    const c = state.mastery = Object.assign({layer:'notes', span:'12', show:true, pool:'common', dmode:'tap'}, state.mastery || {});
    if (c.pool !== 'all') c.pool = 'common';
    if (c.dmode !== 'play') c.dmode = 'tap';      // the scale drill: tap it out on the screen (away from the guitar), or play it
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
  // chords: each root string in each area; triads: each group of three strings (by its lowest) in each area; scales: each string in each area
  const zoned = id => id === 'chords' || id === 'triads' || id === 'scales';
  const keyOf = (id, s, f) => { if (!zoned(id)) return s + ':' + f; if (id === 'triads' && (s < 0 || s > nStr() - 3)) return null; const k = id !== 'scales' && f > 20 ? -1 : zoneOf(f); return k < 0 ? null : s + ':z' + k; };
  const zoneOfKey = k => { const b = k.split(':')[1]; return b[0] === 'z' ? +b.slice(1) : zoneOf(+b); };
  function slots(id){
    const tun = tunNow(), out = [];
    if (id === 'chords') croot().forEach(s => zones().forEach((z, k) => { if (z[0] <= 20) out.push(s + ':z' + k); }));
    else if (id === 'triads') Triads.groups().forEach(s => zones().forEach((z, k) => { if (z[0] <= 20) out.push(s + ':z' + k); }));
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
  /* tapped out on the screen, each string of the position is graded on its own, like a fret, from its last 10 tries in that
     area: a string is clean in a try when none of its notes was missed or had a wrong tap blamed on it (quick is per note).
     Tries logged before strings were tracked count for every string. An area is as strong as its weakest string. */
  const TAP_MS = 1500;
  function scaleAreas(){
    const now = Date.now(), Z = zones(), NS = nStr(), out = Z.map(() => ({lvl:0, clean:0, ms:0, last:0, rev:-1, n:0, taps:[], rows:Array.from({length:NS}, () => [])}));
    practiceLog.forEach(e => { const f = posFret(e.key), k = f == null ? -1 : zoneOf(f); if (k < 0) return;
      const o = out[k]; o.ms += e.ms || 0; o.n++; o.last = Math.max(o.last, e.ts || 0); if (e.clean) o.clean = Math.max(o.clean, e.clean);
      const T = e.kind === 'tap' && e.tap; if (!T || (T.tun && T.tun !== state.tuning)) return;
      o.taps.push({ok:!!T.ok, ms:T.msn, t:e.ts || 0});
      const by = Array.isArray(T.strs), bad = new Set(by && Array.isArray(T.bad) ? T.bad : []);
      (by ? T.strs : o.rows.map((_, s) => s)).forEach(s => { if (o.rows[s]) o.rows[s].push({ok:by ? !bad.has(s) : !!T.ok, ms:T.msn, t:e.ts || 0}); }); });
    Object.entries((review && review.items) || {}).forEach(([key, r]) => { const f = posFret(key), k = f == null ? -1 : zoneOf(f); if (k < 0 || !r.n) return;
      const o = out[k]; o.rev = Math.max(o.rev, r.lvl); o.last = Math.max(o.last, r.last || 0); });
    out.forEach(o => {
      const played = o.clean >= 110 || o.rev >= REV_KNOWN ? 3 : o.clean >= 80 || o.rev >= 2 ? 2 : o.n || o.rev >= 0 ? 1 : 0;      // played on the guitar: the whole position
      o.tap = o.taps.length ? grade(o.taps, TAP_MS, now) : null;      // whole tries, for the summary
      o.str = o.rows.map(rows => { const t = rows.length ? grade(rows, TAP_MS, now) : null, lvl = Math.max(played, t ? t.lvl : 0);
        return Object.assign({n:0}, t, {lvl, tap:t, fading:lvl >= 2 && !!o.last && now - o.last > FADE}); });
      o.lvl = Math.min(...o.str.map(c => c.lvl)); o.fading = o.lvl >= 2 && !!o.last && now - o.last > FADE; delete o.taps; delete o.rows; });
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
    if (id === 'ear') {
      const now = Date.now();
      v.zones = EAR().map(G => {
        const by = new Map(); answers.forEach(a => { if (a.q === G.type && a[G.field] != null) (by.get(a[G.field]) || by.set(a[G.field], []).get(a[G.field])).push(a); });
        const zz = {z:[0, 0, G.name], type:G.type, cnt:[0, 0, 0, 0], fading:0, total:0, score:0, items:[]};
        G.units.forEach(u => { const c = grade(by.get(u.k) || [], G.ms, now); zz.items.push(Object.assign({lab:u.lab}, c)); zz.cnt[c.lvl]++; zz.total++; if (c.fading) zz.fading++; zz.score += score(c); });
        zz.score /= zz.total; return zz;
      });
    } else if (id === 'scales') {
      v.areas = scaleAreas(); v.cells = new Map();
      v.areas.forEach((a, k) => { v.zones[k].area = a; a.str.forEach((c, s) => v.cells.set(s + ':z' + k, c)); });
    } else v.cells = cells(id);
    if (v.cells) {      // every layer but Ear: count its slots per area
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
  // "1st and 2nd strings", highest string first
  const strList = ss => { const a = ss.slice().sort((x, y) => y - x).map(s => strOrd(s)); return (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]) + (a.length > 1 ? ' strings' : ' string'); };
  function gapText(id, g){
    if (!g) return 'Every area here is mastered.';
    const c = g.zz.cnt, bits = [c[1] && `${c[1]} shaky`, g.zz.fading && `${g.zz.fading} fading`, c[0] && `${c[0]} not tried yet`].filter(Boolean);
    if (id === 'ear') { const weak = g.zz.items.filter(x => x.lvl === 1 || x.fading).map(x => x.lab).slice(0, 3);
      return `Next: ${g.zz.z[2].toLowerCase()}${weak.length ? ' · ' + weak.join(', ') : bits.length ? ' · ' + bits.join(', ') : ''}`; }
    if (id === 'scales') { const a = g.zz.area, weak = a ? a.str.map((c, s) => c.lvl === 1 || c.fading ? s : -1).filter(s => s >= 0) : [];
      return `Next: ${zName(g.zz.z)}${weak.length && weak.length < a.str.length ? ` · weak on the ${strList(weak)}` : weak.length ? ' · every string still learning' : a && a.clean ? ` · clean at ${a.clean} bpm so far` : c[0] === g.zz.total ? ' · not played yet' : bits.length ? ' · ' + bits.join(', ') : ''}`; }
    return `Next: ${zName(g.zz.z)}${bits.length ? ' · ' + bits.join(', ') : ''}`;
  }

  /* "Work on the gaps": a short quiz on the weakest area of this layer, leaning on its weakest frets; for scales, the
     position there goes on the neck and the tempo test is a tap away */
  let runs = 0;
  function start(id){
    id = id || cfg().layer;
    const L = layer(id), g = gaps(id);
    if (!g) { toast(id === 'ear' ? 'Ear: every interval and chord is mastered.' : `${L.name}: everything in frets 0–${top()} is mastered.${top() === 12 ? ' Try the whole neck.' : ''}`); return false; }
    const z = g.zz.z;
    if (id === 'ear') {
      state.tab = 'practice'; state.ptab = 'neck';
      quizStart({type:g.zz.type, range:'0-12', ivs:POOL_ALL.slice(), focus:'weak', mode:'count', limit:10, secs:0, endsAt:0, gap:id});
      toast(`Ear, ${z[2].toLowerCase()}: 10 questions, leaning on what you miss`);
      return true;
    }
    if (id === 'scales') return drillStart(z);
    const wide = id === 'chords' || id === 'triads', lo = wide ? Math.max(0, z[0] - 1) : z[0], hi = id === 'triads' ? Math.min(24, z[1] + 5) : id === 'chords' ? Math.min(24, z[1] + 2) : z[1], key = lo + '-' + hi;    // chord shapes need a little room
    if (!QUIZ_RANGES[key]) QUIZ_RANGES[key] = [lo, hi];
    const type = L.run[runs++ % L.run.length];
    state.tab = 'practice'; state.ptab = 'neck';
    quizStart(Object.assign({type, range:key, focus:'weak', mode:'count', limit:10, secs:0, endsAt:0, gap:id}, id === 'triads' ? {tz:[z[0], z[1]]} : {}));      // triads: shapes whose lowest fret is in the area
    toast(`${L.name}, ${zName(z)}: 10 questions, leaning on what you miss`);
    return true;
  }
  /* ---- scale drill: a random scale in the weakest area, named but not shown (only its first note), played from memory
     at the click's tempo and marked clean or not. It logs a tempo entry like the tempo test, so it feeds this layer, and
     it never touches what Explore has on the neck. ---- */
  const COMMON = ['ionian', 'aeolian', 'dorian', 'mixolydian', 'lydian', 'phrygian', 'majPent', 'minPent', 'blues', 'harmMin', 'melMin'];
  let drill = null;
  const drillPool = () => cfg().pool === 'all' ? Object.keys(SCALES).filter(k => !SCALES[k].arp && k !== 'chromatic') : COMMON.filter(k => SCALES[k]);
  const dItem = d => ({kind:'scale', root:d.root, type:d.type, pos:Object.assign({}, d.pos)});
  // where a position can start in an area: on any scale note on the lowest string (the box spans 4 frets from there)
  function starts(L, z){
    const tun = tunNow(), labels = SCALES[L.type].labels, out = [];
    for (let f = z[0]; f <= Math.min(z[1], 21); f++) { const k = labels.findIndex(l => mod(L.root + semi(l)) === mod(tun[0] + f)); if (k >= 0) out.push({f, label:labels[k]}); }
    return out;
  }
  function drillNew(z){
    const pool = drillPool(), st = state.lesson && state.lesson.cfg && state.lesson.cfg.style;
    for (let t = 0; t < 80; t++) {
      const L = {kind:'scale', root:Math.floor(Math.random() * 12), type:rnd(pool)}, ps = starts(L, z);
      if (!ps.length) continue;
      const p = rnd(ps);
      if (drill && drill.type === L.type && drill.root === L.root && drill.pos.f === p.f) continue;
      let style = st === 'box' ? 'box' : st === 'nps' ? 'nps' : rnd(['box', 'nps']);
      if (style === 'nps' && !npsClean(L, p.f)) style = 'box';
      drill = {root:L.root, type:L.type, pos:{s:0, f:p.f, style}, label:p.label, z, shown:false, t0:Date.now(),
        mode:cfg().dmode, got:new Set(['0:' + p.f]), bad:new Set(), miss:0, done:null, flash:null};      // tapping: the notes found (the first is given), the notes wrong taps were blamed on, wrong taps
      return true;
    }
    return false;
  }
  function drillStart(z){
    if (!drillNew(z)) { toast(`No scale fits ${zName(z)}.`); return false; }
    state.tab = 'practice'; state.ptab = 'neck'; render();
    toast(drill.mode === 'tap' ? `Scale drill, ${zName(z)}: tap out the position from memory` : `Scale drill, ${zName(z)}: play it from memory, then mark it`);
    return true;
  }
  const dShape = () => drill ? scalePosFor(Object.assign({kind:'scale', hidden:[]}, dItem(drill))).shape : [];
  const dHas = (s, f) => dShape().some(n => n.s === s && n.f === f);
  /* tapping it out: a note of the position is found; anything else is a wrong note, which fails the try. The right note on
     another string than this position uses isn't counted against you, only pointed out. Returns true when the tap was the drill's. */
  function tap(s, f){
    if (!drillOn() || drill.mode !== 'tap' || drill.done) return false;
    const d = drill, sh = dShape(), k = s + ':' + f; d.flash = null;
    if (dHas(s, f)) { if (!d.got.has(k)) { d.got.add(k); if (sh.every(n => d.got.has(n.s + ':' + n.f))) tapDone(false); } return true; }
    const tun = tunNow(), m = tun[s] + f;
    if (sh.some(n => !d.got.has(n.s + ':' + n.f) && tun[n.s] + n.f === m)) { toast('Right note, but this position plays it on another string'); return true; }
    // a wrong note is blamed on the note you were most likely after: the nearest one still to find on that string, else the nearest anywhere
    const un = sh.filter(n => !d.got.has(n.s + ':' + n.f)), on = un.filter(n => n.s === s), near = (on.length ? on : un).reduce((a, n) => !a || Math.abs(n.s - s) * 4 + Math.abs(n.f - f) < Math.abs(a.s - s) * 4 + Math.abs(a.f - f) ? n : a, null);
    if (near) d.bad.add(near.s + ':' + near.f);
    d.miss++; d.flash = {s, f}; return true;
  }
  /* the try is over: each string of the position is clean unless one of its notes had a wrong tap blamed on it, or was
     never found (Show me). The whole try is clean only with no wrong notes at all. */
  function tapDone(gave){
    const d = drill, sh = dShape(), it = dItem(d), n = Math.max(1, sh.length - 1), ms = Math.min(Date.now() - d.t0, 600000), ok = !gave && !d.miss;
    const strs = [...new Set(sh.map(x => x.s))].sort((a, b) => a - b), bad = strs.filter(s => sh.some(x => x.s === s && (d.bad.has(x.s + ':' + x.f) || !d.got.has(x.s + ':' + x.f))));
    d.done = {ok, gave, ms, n, strs, bad}; d.flash = null;
    logEntry({kind:'tap', key:itemKey(it), title:logTitleFor(it), ms, tap:{ok, miss:d.miss, notes:n, found:d.got.size - 1, msn:Math.round(ms / n), gave:!!gave, strs, bad, tun:state.tuning}});
  }
  function drillMark(how){
    if (!drill) return;
    if (how === 'giveup') { if (!drill.done) tapDone(true); return; }
    if (how === 'clean' || how === 'miss') {
      const it = dItem(drill), bpm = state.metro.bpm, ok = how === 'clean';
      logEntry({kind:'tempo', key:itemKey(it), title:logTitleFor(it), ms:Math.min(Date.now() - drill.t0, 600000), bpm, clean:ok ? bpm : null, test:{start:bpm, passes:1, judge:'me', drill:true}});
      toast(ok ? `${scaleTitle(drill.root, drill.type)}: clean at ${bpm} bpm, logged` : `${scaleTitle(drill.root, drill.type)}: logged as not clean yet`);
    }
    const g = gaps('scales'); drillNew(g ? g.zz.z : drill.z);
  }
  function drillCard(){
    const d = drill, nm = esc(scaleTitle(d.root, d.type)), tun = tunNow();
    const first = `${pn(noteName(tun[0] + d.pos.f))}, the ${pl(d.label)}`, where = `${d.pos.style === 'nps' ? 'Three notes per string' : 'Box'} position from the ${strOrd(0)} string, fret ${d.pos.f} (${first}).`;
    const mode = `<div class="seg">${[['tap', 'Tap it out'], ['play', 'Play it']].map(([k, t]) => `<button type="button" data-act="mdmode" data-v="${k}" aria-pressed="${d.mode === k}">${t}</button>`).join('')}</div>`;
    if (d.mode === 'tap') {
      const D = d.done, sec = D ? (D.ms / 1000).toFixed(0) + ' s' : '';
      const res = !D ? `${d.got.size - 1} of ${dShape().length - 1} notes${d.miss ? ` · <b>${d.miss} wrong</b>` : ''}`
        : D.ok ? `✓ Clean: all ${D.n} notes in ${sec}, ${(D.ms / D.n / 1000).toFixed(1)} s a note`
        : `${D.gave ? 'Shown.' : `All found, ${d.miss} wrong.`} ${D.strs.length - D.bad.length} of ${D.strs.length} strings clean${D.bad.length ? ` · work on the ${strList(D.bad)}` : ''}. The outlined notes are the ones you missed or tapped wrong first.`;
      return `<div class="mdrill">
      <span class="rl">Scale drill · ${zName(d.z)}</span>${mode}
      <div class="mdname">${nm}</div>
      <span class="opt-note">${where} Tap every other note of it on the neck, from memory. A wrong note counts against the string you were on.</span>
      <div class="mdprog${D ? (D.ok ? ' ok' : ' bad') : ''}" role="status">${res}</div>
      <div class="row">${D ? '<button type="button" class="btn primary" data-act="mdmark" data-v="next">Next scale ▶</button>'
        : '<button type="button" class="btn" data-act="mdmark" data-v="giveup">Show me</button><button type="button" class="btn" data-act="mdmark" data-v="skip">Skip</button>'}
        <button type="button" class="btn" data-act="mdstop">Stop drill</button></div>
    </div>`;
    }
    return `<div class="mdrill">
      <span class="rl">Scale drill · ${zName(d.z)}</span>${mode}
      <div class="mdname">${nm}</div>
      <span class="opt-note">${where} Play it up and down with the click, from memory.</span>
      <div class="row"><button type="button" class="btn${metro.on ? ' primary' : ''}" data-act="mtoggle">${metro.on ? '■ Click' : '▶ Click'}</button>${stepper('mbpm', `<span data-bpm-out>${state.metro.bpm}</span>`, 'tempo', 5)}<span>bpm</span>
        <button type="button" class="btn" data-act="mdshow">${d.shown ? 'Hide it' : 'Show it'}</button></div>
      <div class="row"><button type="button" class="btn primary" data-act="mdmark" data-v="clean">✓ Clean at <span data-bpm-out>${state.metro.bpm}</span></button>
        <button type="button" class="btn" data-act="mdmark" data-v="miss">✕ Not yet</button>
        <button type="button" class="btn" data-act="mdmark" data-v="skip">Skip</button>
        <button type="button" class="btn" data-act="mdstop">Stop drill</button></div>
    </div>`;
  }

  /* ---- drawing ---- */
  // the map steps aside for anything else using the neck: a quiz, the heatmap, a guided lesson, a loop being followed
  const drillOn = () => !!drill && cfg().layer === 'scales';
  const on = () => state.tab === 'practice' && !pvOn() && pgroup(state.ptab) === 'neck' && !quiz && !heatOn && !guide && !followView() && !loopShape() && cfg().layer !== 'ear' && (cfg().show || drillOn());      // Ear has nothing to draw on the neck
  // the drill's degree on a fret, if that fret is in its position (only once shown; the first note always)
  // tapping it out: the notes found so far, and the whole position once it's done (what you didn't find, outlined)
  function dDeg(s, f){
    const d = drill, first = s === 0 && f === d.pos.f, tapM = d.mode === 'tap', got = tapM && d.got.has(s + ':' + f);
    if (!first && !(tapM ? got || (!!d.done && dHas(s, f)) : d.shown && dHas(s, f))) return null;
    const iv = mod(tunNow()[s] + f - d.root);
    return {lab:SCALES[d.type].labels.find(l => mod(semi(l)) === iv) || '', first, missed:tapM && !first && (!got || !!d.done && d.bad.has(s + ':' + f))};
  }
  function dot(s, f){
    const v = view();
    if (drillOn()) {
      if (drill.flash && drill.flash.s === s && drill.flash.f === f) return '<span class="dot qbad" aria-label="not in this position">✕</span>';
      const x = dDeg(s, f); if (!x) return '';
      return `<span class="dot mdr${x.lab === '1' ? ' mr' : ''}${x.first ? ' m1st' : ''}${x.missed ? ' mmiss' : ''}" aria-label="${x.first ? 'start here, ' : ''}${x.missed ? 'missed, ' : ''}${esc(x.lab)}">${pl(x.lab)}</span>`; }
    const k = keyOf(v.id, s, f), c = k && v.cells.get(k); if (!c) return '';
    return `<span class="dot mst${zoned(v.id) ? ' mz' : ''} m${c.lvl}${c.fading ? ' mf' : ''}" aria-label="${LV[c.lvl]}${c.fading ? ', fading' : ''}"></span>`;
  }
  function tapText(s, f){
    const v = view(), where = `${strOrd(s)} string, ${f ? 'fret ' + f : 'open'} · ${pn(noteName(TUNINGS[state.tuning].midi[s] + f))}`;
    if (drillOn()) { const x = dDeg(s, f); return x ? `${where} · the ${pl(x.lab)}${x.first ? ' · start here' : ''}` : where; }      // no hint about notes still hidden
    if (v.id === 'scales') { const k = zoneOf(f), a = k < 0 ? null : v.areas[k], c = a && a.str[s]; if (!c) return where;
      return `Scales on the ${strOrd(s)} string, ${zName(v.zones[k].z)} · ${LV[c.lvl]}${c.fading ? ', fading' : ''}${c.tap ? ` · ${c.tap.ok} of the last ${c.tap.n} tapped clean` : ''}${a.clean ? ` · the whole position clean at ${a.clean} bpm` : ''}${a.ms ? ` · ${Math.round(a.ms / 60000)} min in this area` : ''}`; }
    const k = keyOf(v.id, s, f), c = k && v.cells.get(k); if (!c) return where + (v.id === 'chords' ? ' · chords are tracked by their root, on the lower four strings' : v.id === 'triads' ? ' · triads are tracked by the lowest of their three strings' : '');
    if (v.id === 'triads') return `Triads on the ${Triads.grpName(s)} strings, ${zName(v.zones[zoneOfKey(k)].z)} · ${LV[c.lvl]}${c.fading ? ', fading' : ''}${c.n ? ` · ${c.ok} of the last ${c.n} right${c.med ? ` · ${(c.med / 1000).toFixed(1)} s` : ''}` : ''}`;
    if (v.id === 'chords') return `Chords rooted on the ${strOrd(s)} string, ${zName(v.zones[zoneOfKey(k)].z)} · ${LV[c.lvl]}${c.fading ? ', fading' : ''}${c.n ? ` · ${c.ok} of the last ${c.n} right${c.med ? ` · ${(c.med / 1000).toFixed(1)} s` : ''}` : ''}`;
    return `${where} · ${LV[c.lvl]}${c.fading ? ', fading' : ''}${c.n ? ` · ${c.ok} of the last ${c.n} right${c.med ? ` · ${(c.med / 1000).toFixed(1)} s` : ''}` : ''}`;
  }
  const chip = (l, t) => `<span><i class="mk m${l}"></i>${t}</span>`;
  function legend(){
    const v = view(), L = layer(v.id);
    if (drillOn()) return `<span><b>Scale drill · ${esc(scaleTitle(drill.root, drill.type))}</b><span class="lg-tip"> · ${drill.mode === 'tap' ? (drill.done ? 'the whole position: the outlined notes are the ones you missed or tapped wrong first' : 'tap the rest of the position from memory') : drill.shown ? 'the position, with each note’s degree' : 'only the first note shows: play the rest from memory'}</span></span>`;
    return `<span><b>Mastering the neck · ${L.name}</b><span class="lg-tip"> · ${v.cnt[3]} of ${v.total} ${L.unit}${unitWhy(L)} mastered</span></span>
      ${chip(3, 'mastered')}${chip(2, 'solid')}${chip(1, 'learning')}${chip(0, 'not yet')}<span><i class="mk m3 mf"></i>fading</span><span class="lg-tip">tap a fret for details</span>`;
  }
  // say what a spot is, so 150 or 200 doesn't read as frets along the neck
  const unitWhy = L => L.unit === 'spots' ? ` (${nStr()} strings × frets 0–${top()})` : L.id === 'triads' ? ` (${Triads.groups().length} string groups × ${zones().filter(z => z[0] <= 20).length} areas)` : L.id === 'scales' ? ` (${nStr()} strings × ${zones().length} areas)` : '';
  const bar = (cnt, total) => `<span class="mbar">${[3, 2, 1].map(l => cnt[l] ? `<i class="m${l}" style="width:${cnt[l] / total * 100}%"></i>` : '').join('')}</span>`;
  function card(){
    const c = cfg(), v = view(), L = layer(c.layer), g = gaps(c.layer);
    const tabs = `<div class="seg mlayers">${LAYERS.map(l => { const x = view(l.id); return `<button type="button" data-act="mlayer" data-v="${l.id}" aria-pressed="${c.layer === l.id}">${l.name}<small>${x.pct}%</small></button>`; }).join('')}</div>`;
    const counts = `<div class="mcounts">${[3, 2, 1, 0].map(l => chip(l, `${v.cnt[l]} ${LV[l].toLowerCase()}`)).join('')}${v.fading ? `<span><i class="mk m3 mf"></i>${v.fading} fading</span>` : ''}</div>`;
    const rows = v.zones.map(zz => `<div class="mzone"><b>${zz.z[2]}</b>${bar(zz.cnt, zz.total || 1)}<small>${c.layer === 'scales' ? (zz.cnt[0] === zz.total ? 'not yet' : `${zz.cnt[3] + zz.cnt[2]} of ${zz.total} strings solid${zz.area.clean ? ` · clean ${zz.area.clean} bpm` : ''}`) : `${zz.cnt[3]} of ${zz.total}`}${zz.fading ? ` · ${zz.fading} fading` : ''}</small></div>`).join('');
    const how = {notes:'Mastered: 9 of your last 10 answers on that fret right, typically under 2.5 s. Solid: 3 in 4 right. Fading: solid or better, but not tested in 3 weeks.',
      ivs:'Mastered: 9 of your last 10 right on that fret, typically under 3.5 s. Solid: 3 in 4 right. Fading: not tested in 3 weeks.',
      chords:'Each chord counts for the string its root is on, in its area of the neck. Mastered: 9 of your last 10 right, typically under 7 s. Solid: 3 in 4 right.',
      triads:'Build the triad names a triad, its inversion and three strings; you tap its notes. Each counts for its string group in the area of its lowest fret. Mastered: 9 of your last 10 built with no wrong note, typically within 5 s. Solid: 3 in 4. Fading: not tested in 3 weeks.',
      ear:'Each interval and chord quality is graded on its own, from Hear the interval and Hear the chord. Mastered: 9 of your last 10 right, typically within 4 s (5 s for chords). Solid: 3 in 4 right. Fading: not heard in 3 weeks.',
      scales:'The drill names a random scale and position in your weakest area. Tapping it out, each string of the position is graded on its own: it is clean in a try when you found its notes with no wrong tap on the way; it is solid at 3 of its last 4 tries clean in that area, mastered at 9 of 10 and typically under 1.5 s a note. A wrong tap counts against the note you were most likely after, and Show me against the notes you hadn’t found. Playing it: solid once clean at 80 bpm (in the drill or a tempo test) or rated well twice, mastered at 110 bpm or once you know it. Fading: not practised in 3 weeks.'}[c.layer];
    const ear = c.layer !== 'ear' ? '' : v.zones.map(zz => `<div class="mchips"><span class="rl">${zz.z[2]}</span>${zz.items.map(x => `<span class="mchip m${x.lvl}${x.fading ? ' mf' : ''}" title="${LV[x.lvl]}${x.fading ? ', fading' : ''}${x.n ? `: ${x.ok} of the last ${x.n} right` : ''}">${x.lab}${x.n ? `<small>${x.ok}/${x.n}</small>` : ''}</span>`).join('')}</div>`).join('');
    const pool = c.layer === 'scales' ? `<div class="row"><span class="rl">Drill from</span><div class="seg">${[['common', 'Common scales'], ['all', 'Every scale']].map(([k, t]) => `<button type="button" data-act="mpool" data-v="${k}" aria-pressed="${c.pool === k}">${t}</button>`).join('')}</div></div>` : '';
    return `<div class="card mastery">
      <div class="row" style="justify-content:space-between"><b>Mastering the neck</b><span class="info">${c.layer === 'ear' ? 'by ear, in any key' : `${c.layer === 'scales' ? 'any scale, any key · ' : ''}frets 0–${top()}`}</span></div>
      ${tabs}${drillOn() ? drillCard() : ''}
      <div class="mhead"><b>${v.pct}%</b><span>${v.cnt[3]} of ${v.total} ${L.unit}${unitWhy(L)} mastered</span></div>
      ${bar(v.cnt, v.total || 1)}${counts}
      <div class="mzones">${rows}</div>${ear}
      <div class="row"><button type="button" class="btn primary big-btn" data-act="mgo"${g ? '' : ' disabled'}>${c.layer === 'scales' ? (drillOn() ? '▶ New scale, weakest area' : '▶ Drill a random scale') : '▶ Work on the gaps'}</button><span class="opt-note">${gapText(c.layer, g)}</span></div>${pool}
      ${c.layer === 'ear' ? '' : `<div class="row"><div class="seg">${[['12', 'Frets 0–12'], ['24', 'Whole neck']].map(([k, t]) => `<button type="button" data-act="mspan" data-v="${k}" aria-pressed="${c.span === k}">${t}</button>`).join('')}</div>
        <label class="chk"><input type="checkbox" data-act="mshow"${c.show ? ' checked' : ''}> Show on the neck</label></div>`}
      <span class="opt-note tip">${how}</span>
    </div>`;
  }
  function handle(act, b){
    const c = cfg(), v = b.dataset.v;
    if (act === 'mlayer') { c.layer = v; save(); render(); return true; }
    if (act === 'mspan') { c.span = v; save(); render(); return true; }
    if (act === 'mshow') { c.show = !!b.checked; save(); render(); return true; }
    if (act === 'mgo') { start(); render(); return true; }
    if (act === 'mpool') { c.pool = v; save(); if (drillOn()) drillNew(drill.z); render(); return true; }
    if (act === 'mdmode') { c.dmode = v === 'play' ? 'play' : 'tap'; save(); if (drill) drillNew(drill.z); render(); return true; }
    if (act === 'mdshow') { if (drill) drill.shown = !drill.shown; render(); return true; }
    if (act === 'mdmark') { drillMark(v); render(); return true; }
    if (act === 'mdstop') { drill = null; if (metro.on) metroStop(); render(); return true; }
    return false;
  }

  /* how much the chord quiz should lean on a root here: untried or shaky areas most, mastered ones least */
  function chordWeight(s, f){ const k = keyOf('chords', s, f), c = k && view('chords').cells.get(k); return !c ? 1 : [4, 3, 1.6, 1][c.lvl] * (c.fading ? 2 : 1); }
  function triWeight(g, f){ const k = keyOf('triads', g, f), c = k && view('triads').cells.get(k); return !c ? 1 : [4, 3, 1.6, 1][c.lvl] * (c.fading ? 2 : 1); }
  const api = {LAYERS, chordWeight, triWeight, drill:() => drill, drillNew, drillMark, tap, LV, cfg, grade, cells, scaleAreas, view, gaps, start, on, dot, tapText, legend, card, handle, zones};
  if (window.fretboardAtlas) window.fretboardAtlas.mastery = api;
  return api;
})();
