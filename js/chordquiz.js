/* Fretboard Atlas · The "Name the chord" quiz: a chord shape on the neck (labelled with intervals, notes, or not at all),
   named by picking from four, or by building its name from buttons or typing it (C♯m7♭5).
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
const ChordQuiz = (() => {
  /* which chords it asks about: each set adds to the one before; the power chord is left out (it has no quality to name) */
  const TRI = ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'];
  const SEV = TRI.concat(['6', 'm6', '7', 'maj7', 'm7', 'mM7', 'm7b5', 'dim7', '7sus4']);
  const EXT = SEV.concat(['7s5', 'M7s5', '7b5', 'add9', 'madd9', '69', '9', 'maj9', 'm9', '7b9', '7s9', 'add11', '11', 'm11', '7s11', 'M7s11', '13', 'maj13', 'm13']);
  const SETS = {tri:['Triads', TRI], sev:['+ 6ths & 7ths', SEV], ext:['+ Extended', EXT], all:['Everything', null]};
  const SHOWS = {iv:'Intervals', note:'Notes', none:'Dots only'};
  const ANS = {mc:'Pick from 4', build:'Build it'};
  const DEF = {set:'sev', show:'iv', ans:'mc'};
  const pool = set => (SETS[set] || SETS.sev)[1] || CHORD_ORDER.filter(id => id !== '5');
  const clean = c => { const o = Object.assign({}, DEF, c || {}); if (!SETS[o.set]) o.set = DEF.set; if (!SHOWS[o.show]) o.show = DEF.show; if (!ANS[o.ans]) o.ans = DEF.ans; return o; };

  /* ---- chord sets as semitones above the root ---- */
  const setOf = id => new Set(CHORDS[id].labels.map(semi));
  const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
  const no5 = a => new Set([...a].filter(x => x !== 7));
  // two spellings match if they're the same notes, or the same once the plain 5th is set aside (it's the note most often left out)
  const match = (a, b) => same(a, b) || same(no5(a), no5(b));
  const idOf = set => CHORD_ORDER.find(id => id !== '5' && same(setOf(id), set)) || CHORD_ORDER.find(id => id !== '5' && match(setOf(id), set)) || null;

  /* ---- reading a typed chord name: C, Cm, C#m7b5, Bbmaj9, F#7#9, Ebm(maj7), G6/9, Dsus4, Aadd9, E7alt, C°7, Cø, CΔ7 ---- */
  const LETTER = {C:0, D:2, E:4, F:5, G:7, A:9, B:11};
  const TOK = /(maj|Maj|MAJ|ma(?=[0-9])|M|min|Min|mi|m|-|dim|aug|\+|sus2|sus4|sus|add|alt|no3|no5|6\/9|69|13|11|9|7|6|5|4|2|#|b)/y;
  function parse(str){
    const s = String(str || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/Δ/g, 'maj').replace(/°/g, 'dim').replace(/ø7?/g, 'm7b5').replace(/[()\s,/]/g, m => m === '/' ? '/' : '');
    const m = /^([A-Ga-g])(#|b)?/.exec(s); if (!m) return null;
    const root = mod(LETTER[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0));
    let third = 4, fifth = 7, sus = null, sev = null, six = false, majF = false, dimF = false, add = false, acc = 0;
    const ext = new Set(), alt = new Set(), r = s.slice(m[0].length), sevDef = () => majF ? 11 : dimF ? 9 : 10;
    let i = 0;
    while (i < r.length) {
      TOK.lastIndex = i; const t = TOK.exec(r); if (!t) return null;
      const k = t[1]; i = TOK.lastIndex;
      TOK.lastIndex = i; const next = TOK.exec(r), digitNext = !!next && /^\d/.test(next[1]);
      if (k === '#' || k === 'b' || ((k === '+' || k === '-') && digitNext && t.index > 0)) { if (!digitNext) return null; acc = k === '#' || k === '+' ? 1 : -1; continue; }
      if (/^\d/.test(k)) {
        const n = k === '6/9' || k === '69' ? 69 : +k;
        if (acc) {
          if (n === 5) fifth = acc > 0 ? 8 : 6;
          else if (n === 9) alt.add(acc > 0 ? 3 : 1);
          else if (n === 11) alt.add(acc > 0 ? 6 : 4);
          else if (n === 13) alt.add(acc > 0 ? 10 : 8);
          else return null;
          acc = 0; continue;
        }
        if (add) { const d = {2:2, 9:2, 4:5, 11:5, 6:9, 13:9}[n]; if (d == null) return null; ext.add(d); add = false; continue; }
        if (n === 69) { six = true; ext.add(2); }
        else if (n === 6) six = true;
        else if (n === 7) sev = sevDef();
        else if (n === 9) { if (!six && sev == null) sev = sevDef(); ext.add(2); }
        else if (n === 11) { if (sev == null) sev = sevDef(); ext.add(2); ext.add(5); }
        else if (n === 13) { if (sev == null) sev = sevDef(); ext.add(2); ext.add(9); }
        else if (n === 5) third = null;                       // a power chord
        else if (n === 2) sus = 2;
        else if (n === 4) sus = 5;
        continue;
      }
      if (acc) return null;
      if (k === 'maj' || k === 'Maj' || k === 'MAJ' || k === 'ma' || k === 'M') majF = true;
      else if (k === 'min' || k === 'Min' || k === 'mi' || k === 'm' || k === '-') third = 3;
      else if (k === 'dim') { third = 3; fifth = 6; dimF = true; }
      else if (k === 'aug' || k === '+') fifth = 8;
      else if (k === 'sus2') sus = 2;
      else if (k === 'sus4' || k === 'sus') sus = 5;
      else if (k === 'add') add = true;
      else if (k === 'alt') { sev = 10; alt.add(3); alt.add(8); fifth = null; }
      else if (k === 'no3') third = null;
      else if (k === 'no5') fifth = null;
    }
    if (acc || add) return null;
    // a ♭9 or ♯9 takes the 9th's place, a ♯11 the 11th's, a ♭13 the 13th's
    if (alt.has(1) || alt.has(3)) ext.delete(2);
    if (alt.has(6)) ext.delete(5);
    if (alt.has(8) && ext.has(9) && !six) ext.delete(9);
    const out = new Set([0]);
    if (sus != null) out.add(sus); else if (third != null) out.add(third);
    if (fifth != null) out.add(fifth);
    if (six) out.add(9);
    if (sev != null) out.add(sev);
    ext.forEach(x => out.add(x)); alt.forEach(x => out.add(x));
    return {root, set:out};
  }

  /* ---- a question: a chord, a root, and a playable shape with the root as its lowest note, inside the fret range ---- */
  function next(agg, last, W){
    const ids = pool(quiz.cq.set), tun = TUNINGS[state.tuning].midi;
    const type = agg ? weightedPick(ids, id => W(agg.cts.get(id))) : rnd(ids), root = Math.floor(Math.random() * 12);
    if (last && last.type === type && last.root === root) return null;
    const vs = rootPositions({root}).filter(p => qIn(p.s, p.f)).map(p => findVoicing(root, type, p.s, p.f, false))
      .filter(v => v && v.shape && v.shape.every(n => qIn(n.s, n.f)));
    if (!vs.length) return null;
    // any voicing with every note but perhaps the 5th, not only the fullest (those sit on the low strings, so the D and G
    // string roots never came up); weighted toward roots whose string and area you know least
    const full = v => new Set(v.shape.map(n => mod(tun[n.s] + n.f))).size, top = Math.max(...vs.map(full));
    const need = setOf(type).size - (setOf(type).has(7) ? 1 : 0), low = v => v.shape.reduce((a, n) => n.s < a.s ? n : a);
    const fit = vs.filter(x => full(x) === top || full(x) >= need);
    const v = typeof Mastery !== 'undefined' ? weightedPick(fit, x => Mastery.chordWeight(low(x).s, low(x).f)) : rnd(fit), shape = v.shape.slice().sort((a, b) => a.s - b.s);
    const pcs = shape.map(n => mod(tun[n.s] + n.f)), shown = new Set(pcs.map(p => mod(p - root)));
    // names that are just as right: any reading of these notes on this root (a 9th with no 5th, a 6th that's also a 13th…)
    const ok = [...new Set([type].concat(identify(pcs, pcs[0]).exact.filter(c => c.root === root).map(c => c.type)))];
    const q = {type, root, shape, shown, ok, typed:'', opts:null};
    if (quiz.cq.ans === 'mc') q.opts = options(q, ids);
    return q;
  }
  const right = (q, root, set) => root === q.root && (match(set, q.shown) || q.ok.some(id => match(set, setOf(id))));
  /* four names: the answer, two on the same root that share the most notes with it, one on another of its notes */
  function options(q, ids){
    const tun = TUNINGS[state.tuning].midi, pcs = new Set(q.shape.map(n => mod(tun[n.s] + n.f)));
    const bad = (r, id) => right(q, r, setOf(id)) || same(new Set([...setOf(id)].map(x => mod(x + r))), pcs);
    const near = id => { const a = setOf(id), b = setOf(q.type); return [...a].filter(x => b.has(x)).length * 2 - [...a].filter(x => !b.has(x)).length - [...b].filter(x => !a.has(x)).length + Math.random() * 1.5; };
    const wide = ids.length < 8 ? CHORD_ORDER.filter(id => id !== '5' && !CHORDS[id].rare) : ids;
    const sameRoot = wide.filter(id => !bad(q.root, id)).sort((x, y) => near(y) - near(x));
    const out = [[q.root, q.type]], seen = new Set([q.root + ':' + q.type]);
    const put = (r, id) => { const k = r + ':' + id; if (!seen.has(k) && !bad(r, id)) { seen.add(k); out.push([r, id]); } };
    sameRoot.slice(0, 2).forEach(id => put(q.root, id));
    const others = [...pcs].filter(p => p !== q.root);
    for (let t = 0; t < 20 && out.length < 4; t++) put(others.length ? rnd(others) : mod(q.root + 5), t < 10 ? q.type : rnd(ids));
    for (let t = 0; t < 40 && out.length < 4; t++) put(q.root, rnd(wide));
    return out.sort(() => Math.random() - 0.5);
  }

  /* ---- names and labels ---- */
  const nameOf = (r, id) => chordName(r, id);
  const formula = id => CHORDS[id].labels.map(pl).join(' ');
  const labelOf = (q, iv) => CHORDS[q.type].labels.find(l => semi(l) === iv) || INTERVALS[iv];
  const setText = (root, set) => { const id = idOf(set); return id ? nameOf(root, id) : pn(noteName(root)) + ' (' + [...set].sort((a, b) => a - b).map(x => pl(INTERVALS[x])).join(' ') + ')'; };

  /* ---- answering ---- */
  function answer(root, set, typedId){
    if (!quiz || quiz.lock || !quiz.q) return;
    const q = quiz.q, ok = right(q, root, set), as = typedId || idOf(set);
    recAnswer(Object.assign({ok, ct:q.type, root:q.root, s:q.shape[0].s, f:q.shape[0].f}, ok ? {} : {as:as || 'other', asr:root}));
    if (ok) quiz.ok++; else quiz.bad++;
    quiz.reveal = {ok, said:setText(root, set)}; quiz.lock = true;
    if (!ok) quizPlay();
    quizScored(); render();
  }
  function pick(v){ const [r, id] = String(v).split(':'); if (CHORDS[id]) answer(+r, setOf(id), id); }
  function check(){
    if (!quiz || quiz.lock || !quiz.q) return;
    const p = parse(quiz.q.typed);
    if (!p) { toast(quiz.q.typed.trim() ? 'I can’t read that as a chord. Start with the root, like C♯m7♭5 or B♭maj9.' : 'Build the chord’s name first: its root, then its quality.'); return; }
    answer(p.root, p.set);
  }
  const KEYS = [['C', 'D', 'E', 'F', 'G', 'A', 'B', '♭', '♯'], ['maj', 'm', 'dim', 'aug', 'sus2', 'sus4'], ['6', '7', 'add', '5', '9', '11', '13']];
  function key(v){
    if (!quiz || quiz.lock || !quiz.q) return;
    const q = quiz.q;
    if (v === 'del') q.typed = q.typed.replace(/(maj|dim|aug|sus2|sus4|add|11|13|.)$/u, '');
    else if (v === 'clr') q.typed = '';
    else if (/^[A-G]$/.test(v)) q.typed = v;                    // a root starts a new name
    else q.typed += v;
    want = true; render();
  }
  function typed(v){ if (quiz && quiz.q) { quiz.q.typed = v; tAt = Date.now(); } }

  /* ---- drawing: the shape on the neck, and the answer strip ---- */
  function dot(s, f){
    const q = quiz.q, n = q.shape.find(x => x.s === s && x.f === f); if (!n) return '';
    const iv = mod(TUNINGS[state.tuning].midi[s] + f - q.root), l = labelOf(q, iv), show = quiz.reveal ? 'iv' : quiz.cq.show;
    if (show === 'iv') { const dg = degOf(l); return `<span class="dot sv s${dg}${iv === 0 ? ' root' : ''}" style="--c:var(--i${iv})">${shapeSvg(dg)}${pl(l)}</span>`; }
    if (show === 'note') return `<span class="dot cqn">${pn(spell(rootName(q.root, CHORDS[q.type].labels), l))}</span>`;
    return '<span class="dot cqn" aria-label="a note of the chord"></span>';
  }
  function strip(){
    const q = quiz.q; if (!q) return '';
    const R = quiz.reveal;
    const res = R ? `<span class="cqres ${R.ok ? 'okc' : 'badc'}">${R.ok ? '✓' : '✕'} <b>${nameOf(q.root, q.type)}</b> · ${formula(q.type)}${R.ok ? '' : `<small>You said ${R.said}</small>`}</span>` : '';
    if (quiz.cq.ans === 'mc') return `<span class="qanswers">${(q.opts || []).map(([r, id]) => {
      const st = R ? (r === q.root && id === q.type ? ' right' : R.said === nameOf(r, id) && !R.ok ? ' wrong' : '') : '';
      return `<button type="button" class="ib qa${st}" data-act="cqpick" data-v="${r}:${id}">${nameOf(r, id)}</button>`; }).join('')}</span>${res}`;
    const keys = KEYS.map(row => `<span class="cqkeys">${row.map(k => `<button type="button" class="ib qa" data-act="cqkey" data-v="${k}">${k}</button>`).join('')}</span>`).join('');
    return `<span class="cqbuild"><span class="cqentry"><input type="text" id="cqIn" class="task-in" value="${esc(q.typed)}" placeholder="C♯m7♭5" aria-label="The chord’s name" autocomplete="off" autocapitalize="off" spellcheck="false"${R ? ' disabled' : ''}>
      <button type="button" class="ib" data-act="cqkey" data-v="del" aria-label="Delete the last part">⌫</button><button type="button" class="ib primary" data-act="cqcheck">Check</button></span>${keys}</span>${res}`;
  }
  /* after the strip redraws, typing carries on in the box (not on touch screens, where it would pop the keyboard up) */
  let want = false, tAt = 0, seen = null;      // a key was tapped; when something was last typed; the question last focused for
  function after(){
    const el = document.getElementById('cqIn'); if (!el || el.disabled || !quiz || quiz.type !== 'name-chord') return;
    const go = want || seen !== quiz.q || Date.now() - tAt < 8000; want = false; seen = quiz.q;
    if (go && matchMedia('(pointer: fine)').matches) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
  function play(){ const q = quiz && quiz.q; if (q) strumMidis(q.shape.map(n => TUNINGS[state.tuning].midi[n.s] + n.f), 0.045, true); }

  /* ---- settings, under the quiz's Adjust ---- */
  const seg = (k, map, cur) => `<div class="seg">${Object.entries(map).map(([v, t]) => `<button type="button" data-act="cqcfg" data-k="${k}" data-v="${v}" aria-pressed="${cur === v}">${Array.isArray(t) ? t[0] : t}</button>`).join('')}</div>`;
  function cfgHtml(c){
    return `<div class="row"><span class="rl">Chords</span>${seg('set', SETS, c.set)}</div>
      <div class="row"><span class="rl">Show</span>${seg('show', SHOWS, c.show)}${c.show === 'iv' ? '' : '<span class="opt-note">The lowest note is always the root.</span>'}</div>
      <div class="row"><span class="rl">Answer</span>${seg('ans', ANS, c.ans)}${c.ans === 'build' ? '<span class="opt-note">Tap the root, then its quality, or type it: C♯m7♭5, B♭maj9, F♯7♯9.</span>' : ''}</div>`;
  }
  const cfgSummary = c => `${SETS[c.set][0].replace('+ ', 'up to ')} · ${SHOWS[c.show].toLowerCase()} · ${ANS[c.ans].toLowerCase()}`;
  function setCfg(k, v){ const c = state.quizCfg.cq = clean(state.quizCfg.cq); if (k in DEF) c[k] = v; state.quizCfg.cq = clean(c); }

  const api = {SETS, DEF, pool, clean, parse, match, setOf, idOf, next, options, right, answer, pick, check, key, typed, dot, strip, after, play, cfgHtml, cfgSummary, setCfg, formula};
  if (window.fretboardAtlas) window.fretboardAtlas.chordQuiz = api;
  return api;
})();
