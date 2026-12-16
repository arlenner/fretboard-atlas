/* Fretboard Atlas · Triads on three strings: every close-voiced major, minor, diminished, augmented and sus triad on each group
   of three neighbouring strings, in root position and both inversions. Explore shows them on a chord or triad-arpeggio
   layer (the whole string group, or one shape at a time stepping up the neck); the Build the triad quiz names one and
   you tap its three notes, which the Triads layer of Mastering the neck grades per string group and area.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
const Triads = (() => {
  const TYPES = ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'];
  const INV = ['Root position', '1st inversion', '2nd inversion'], INV_SHORT = ['Root', '1st', '2nd'];
  // which note is lowest: the root, then the chord's own middle and top notes (the 3rd and 5th, or a sus chord's 2nd or 4th)
  const ORD = {2:'2nd', 3:'3rd', 4:'4th', 5:'5th'};
  const bass = (type, k) => { const l = CHORDS[type].labels[k]; return k ? `the ${l.replace(/^b/, '♭').replace(/^#/, '♯').replace(/\d/, d => ORD[d] || d + 'th')} in the bass` : 'the root in the bass'; };
  const groups = () => Array.from({length:Math.max(0, nStr() - 2)}, (_, g) => g);
  const grpName = g => [0, 1, 2].map(k => pn(noteName(mod(tunNow()[g + k])))).join('–');
  const ivsOf = type => CHORDS[type].labels.map(semi);
  const labOf = (type, iv) => CHORDS[type].labels.find(l => mod(semi(l)) === mod(iv)) || INTERVALS[mod(iv)];

  /* every shape of one triad on the strings g, g+1, g+2: the bass note on g, then each next chord tone up on the next
     string. Shapes wider than a 5-fret stretch are left out (on odd tunings some are). */
  function shapes(root, type, g){
    const tun = tunNow(), iv = ivsOf(type), out = [];
    if (g < 0 || g + 2 >= tun.length) return out;
    for (let inv = 0; inv < 3; inv++) {
      const o = [iv[inv], iv[(inv + 1) % 3], iv[(inv + 2) % 3]];
      for (let f0 = 0; f0 <= 24; f0++) {
        const p0 = tun[g] + f0; if (mod(p0 - root) !== mod(o[0])) continue;
        const p1 = p0 + (mod(o[1] - o[0]) || 12), p2 = p1 + (mod(o[2] - o[1]) || 12), f1 = p1 - tun[g + 1], f2 = p2 - tun[g + 2];
        if (f1 < 0 || f2 < 0 || f1 > 24 || f2 > 24) continue;
        const lo = Math.min(f0, f1, f2), hi = Math.max(f0, f1, f2);
        if (hi - lo > 5) continue;
        out.push({g, inv, lo, hi, notes:[{s:g, f:f0, iv:mod(o[0])}, {s:g + 1, f:f1, iv:mod(o[1])}, {s:g + 2, f:f2, iv:mod(o[2])}]});
      }
    }
    return out.sort((a, b) => a.lo - b.lo || a.inv - b.inv);
  }
  const has = (x, s, f) => x.notes.some(n => n.s === s && n.f === f);
  const midis = x => x.notes.map(n => tunNow()[n.s] + n.f);

  /* ---- Explore: a layer's triads (a chord layer, or a triad arpeggio) ---- */
  const typeOf = L => !L ? null : L.kind === 'chord' ? L.type : isArp(L) ? SCALES[L.type].chord : null;
  const can = L => TYPES.includes(typeOf(L));
  const on = L => can(L) && !L.pos && Number.isInteger(L.tri) && L.tri >= 0 && L.tri <= nStr() - 3;
  const invs = L => { const a = Array.isArray(L.triInv) ? L.triInv.filter(k => k === 0 || k === 1 || k === 2) : []; return a.length ? a : [0, 1, 2]; };
  const list = L => shapes(L.root, typeOf(L), L.tri).filter(x => invs(L).includes(x.inv));
  const atOf = x => x.lo + x.inv / 10;      // a shape's place on the neck, kept when the root changes (the nearest one is shown)
  function cur(L){
    if (L.triAt == null || typeof L.triAt !== 'number') return null;
    const ls = list(L); if (!ls.length) return null;
    return ls.reduce((a, x) => Math.abs(atOf(x) - L.triAt) < Math.abs(atOf(a) - L.triAt) ? x : a);
  }
  // what the neck keeps: one shape, or every shape on the string group
  function focus(L){
    const one = cur(L), sh = one ? [one] : list(L);
    return {shape:sh.flatMap(x => x.notes.map(n => ({s:n.s, f:n.f}))), lo:one ? one.lo : 0, hi:one ? one.hi : 24, scale:true, tri:{g:L.tri, one}};
  }
  const summary = L => on(L) ? `${grpName(L.tri)}${cur(L) ? ' · ' + INV_SHORT[cur(L).inv] : ''}` : 'off';
  const shapeText = (T, x) => x.notes.map(n => pl(labOf(T, n.iv))).join(' ');
  function cardHtml(L, i){
    const T = typeOf(L), g = on(L) ? L.tri : null, name = chordName(L.root, T);
    let h = `<div class="row"><span class="rl">Strings</span><div class="seg tgrp"><button type="button" data-act="trig" data-i="${i}" data-v="off" aria-pressed="${g == null}">Off</button>${groups().map(x => `<button type="button" data-act="trig" data-i="${i}" data-v="${x}" aria-pressed="${g === x}">${grpName(x)}</button>`).join('')}</div></div>`;
    if (g == null) return h + `<span class="info tip">Pick three strings to see every ${name} triad on them, in root position and both inversions${L.pos ? '. This replaces the position chosen above' : ''}.</span>`;
    const ls = list(L), one = cur(L), iv = invs(L), oi = one ? ls.findIndex(x => atOf(x) === atOf(one)) : -1;
    h += `<div class="row"><span class="rl">Inversions</span>${[0, 1, 2].map(k => `<button type="button" class="chip tog${iv.includes(k) ? ' sel' : ''}" data-act="triinv" data-i="${i}" data-v="${k}" aria-pressed="${iv.includes(k)}" title="${INV[k]}: ${bass(T, k)}">${INV[k]}</button>`).join('')}</div>
      <div class="row"><button type="button" class="chip${one ? '' : ' sel'}" data-act="triat" data-i="${i}" data-v="all">All</button>
        <button type="button" class="ib" data-act="tristep" data-i="${i}" data-v="-1" aria-label="The shape below"${one && oi <= 0 ? ' disabled' : ''}>◀</button>
        <button type="button" class="ib" data-act="tristep" data-i="${i}" data-v="1" aria-label="The shape above"${one && oi >= ls.length - 1 ? ' disabled' : ''}>▶</button>
        ${ls.map(x => `<button type="button" class="chip${one && atOf(x) === atOf(one) ? ' sel' : ''}" data-act="triat" data-i="${i}" data-v="${atOf(x)}" title="${INV[x.inv]}: ${shapeText(T, x)}, low to high">${INV_SHORT[x.inv]} · ${x.lo}–${x.hi}</button>`).join('')}</div>`;
    h += one
      ? `<div class="row"><button type="button" class="btn" data-act="triplay" data-i="${i}">▶ Play</button></div><span class="info tip"><b>${INV[one.inv]}</b> of ${name}, ${bass(T, one.inv)}: ${shapeText(T, one)} from the ${grpName(g).split('–')[0]} string up, frets ${one.lo}–${one.hi}. ▶ steps to the next shape up the neck.</span>`
      : `<span class="info tip">Every ${name} triad on the ${grpName(g)} strings. Going up the neck, each inversion leads into the next: root position, 1st, 2nd, then root again an octave up. Pick one to see it alone.</span>`;
    return h;
  }
  const play = x => strumMidis(midis(x), 0.06);
  function handleLayer(act, b, L){
    if (!/^tri(g|inv|at|step|play)$/.test(act) || !L) return false;
    const v = b.dataset.v;
    if (act === 'trig') { if (v === 'off') L.tri = null; else { L.tri = +v; L.pos = null; L.visible = true; const x = cur(L); if (x) play(x); } }
    else if (act === 'triinv') { const a = invs(L).slice(), k = +v, j = a.indexOf(k); if (j >= 0) { if (a.length > 1) a.splice(j, 1); } else a.push(k); L.triInv = a.length === 3 ? null : a.sort(); }
    else if (act === 'triat') { L.triAt = v === 'all' ? null : +v; const x = cur(L); if (x) play(x); }
    else if (act === 'tristep') {
      const ls = list(L); if (!ls.length) return true;
      const c = cur(L), at = c ? ls.findIndex(x => atOf(x) === atOf(c)) : -1, k = Math.max(0, Math.min(ls.length - 1, at >= 0 ? at + +v : +v > 0 ? 0 : ls.length - 1));
      L.triAt = atOf(ls[k]); play(ls[k]);
    } else if (act === 'triplay') { const x = cur(L); if (x) play(x); }
    return true;
  }
  const legend = (L, who) => { const one = cur(L); return `<span class="lg-tip">${who || 'Triads: '}${grpName(L.tri)} strings · ${one ? `${INV[one.inv]}, frets ${one.lo}–${one.hi}` : invs(L).length === 3 ? 'every inversion' : invs(L).map(k => INV[k]).join(' and ')}</span>`; };

  /* ---- the Build the triad quiz: a triad, its inversion and its strings are named; tap its three notes ---- */
  const SETS = {mm:'Major & minor', all:'+ dim & aug', sus:'+ sus2 & sus4'};      // each adds to the one before
  const cfg = () => { const c = state.quizCfg.tq = Object.assign({set:'mm'}, state.quizCfg.tq || {}); if (!SETS[c.set]) c.set = 'mm'; return c; };
  function next(agg, last, W){
    const set = (quiz.tq || cfg()).set, types = set === 'sus' ? TYPES : set === 'all' ? TYPES.slice(0, 4) : ['maj', 'min'], [lo, hi] = QUIZ_RANGES[quiz.range];
    const type = agg ? weightedPick(types, id => W(agg.cts.get(id))) : rnd(types), root = Math.floor(Math.random() * 12), inv = Math.floor(Math.random() * 3);
    if (last && last.type === type && last.root === root && last.inv === inv) return null;
    const z = quiz.tz, cands = [];
    groups().forEach(g => shapes(root, type, g).forEach(x => { if (x.inv === inv && x.lo >= lo && x.hi <= hi && (!z || (x.lo >= z[0] && x.lo <= z[1]))) cands.push(x); }));
    if (!cands.length) return null;
    const x = typeof Mastery !== 'undefined' ? weightedPick(cands, c => Mastery.triWeight(c.g, c.lo)) : rnd(cands);
    // any shape of it on those strings counts (an octave apart, both can fit in a wide range)
    return {type, root, inv, g:x.g, ok:cands.filter(c => c.g === x.g), found:[], miss:0, shape:null};
  }
  const qOn = (s, f) => { const q = quiz && quiz.q; return !q || (s >= q.g && s <= q.g + 2); };      // only its three strings are live
  function tap(s, f){
    const q = quiz.q; if (!q || q.found.some(n => n.s === s && n.f === f)) return;
    const fits = q.ok.filter(x => has(x, s, f) && q.found.every(n => has(x, n.s, n.f)));
    if (fits.length) { q.found.push({s, f}); if (q.found.length === 3) done(false); return; }
    q.miss++; quizFlash(s, f, false);
    const pc = mod(tunNow()[s] + f - q.root);
    if (ivsOf(q.type).includes(pc)) toast(q.found.length ? 'A note of the chord, but not in this shape' : `A note of the chord, but this is the ${INV[q.inv].toLowerCase()}: ${bass(q.type, q.inv)}`);
  }
  function done(gave){
    const q = quiz.q, x = q.ok.find(c => q.found.every(n => has(c, n.s, n.f))) || q.ok[0], ok = !gave && !q.miss;
    q.shape = x;
    recAnswer(Object.assign({ok, ct:q.type, root:q.root, inv:q.inv, s:q.g, f:x.lo}, gave ? {skip:true} : {}));
    if (ok) quiz.ok++; else quiz.bad++;
    quiz.reveal = {ok}; quiz.lock = true;
    strumMidis(midis(x), 0.06, true);
    quizScored();
  }
  const giveUp = () => { if (quiz && quiz.q && !quiz.lock) done(true); };
  const prompt = q => `Build <b>${chordName(q.root, q.type)}</b>, ${INV[q.inv].toLowerCase()} (${bass(q.type, q.inv)}), on the ${grpName(q.g)} strings${q.found.length ? ` · ${q.found.length}/3` : ''}${q.miss ? ` · <b class="badc">${q.miss} wrong</b>` : ''}`;
  function dot(s, f){
    const q = quiz.q; if (!q) return '';
    const fl = quiz.flash; if (fl && fl.s === s && fl.f === f && !fl.ok) return '<span class="dot qbad">✕</span>';
    const got = q.found.some(n => n.s === s && n.f === f), x = q.shape;
    if (!got && !(x && has(x, s, f))) return '';
    const l = pl(labOf(q.type, tunNow()[s] + f - q.root));
    return got ? `<span class="dot qok">${l}</span>` : `<span class="dot mdr mmiss" aria-label="missed, ${l}">${l}</span>`;
  }
  const cfgHtml = () => { const c = cfg(); return `<div class="row"><span class="rl">Triads</span><div class="seg">${Object.entries(SETS).map(([k, t]) => `<button type="button" data-act="tqcfg" data-v="${k}" aria-pressed="${c.set === k}">${t}</button>`).join('')}</div><span class="opt-note">Every inversion, on any three neighbouring strings.</span></div>`; };
  const cfgSummary = () => SETS[cfg().set].replace('+ ', 'with ');
  function setCfg(v){ if (SETS[v]) cfg().set = v; }

  const api = {TYPES, INV, groups, grpName, shapes, can, on, list, cur, focus, summary, cardHtml, handleLayer, legend, next, qOn, tap, giveUp, prompt, dot, cfg, cfgHtml, cfgSummary, setCfg};
  if (window.fretboardAtlas) window.fretboardAtlas.triads = api;
  return api;
})();
