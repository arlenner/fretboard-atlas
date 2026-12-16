/* Fretboard Atlas Â· Chord names, and drawing the screen: toolbar, neck, layers, chord finder, circle of fifths.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= chord identification ================= */
function identify(pcs, bass){
  const uniq = [...new Set(pcs)];
  const out = [];
  if (uniq.length < 2) return {exact:out, near:[]};
  const near = [];
  for (const r of uniq) {
    const rel = new Set(uniq.map(p => mod(p - r)));
    for (const id of CHORD_ORDER) {
      const c = CHORDS[id];
      const tset = new Set(c.labels.map(semi));
      const optional = [];
      if (c.labels.length >= 4 && c.labels.includes('5')) optional.push(7);
      if (['11','m11','13','maj13','m13'].includes(id)) optional.push(2);
      let found = null;
      for (let mask = 0; mask < (1 << optional.length) && !found; mask++) {
        const omit = optional.filter((_, k) => mask & (1 << k));
        const t = [...tset].filter(x => !omit.includes(x));
        if (t.length === rel.size && t.every(x => rel.has(x))) found = omit;
      }
      if (found) {
        out.push(makeCand(r, id, bass, found, 100 - 6 * found.length - c.labels.length + (r === bass ? 12 : 0) - (c.rare ? 16 : 0)));   // rare names never headline over a common one
      } else if (rel.size >= 2 && c.labels.length >= 3 && tset.size - rel.size === 1 && [...rel].every(x => tset.has(x))) {
        const missing = c.labels.find(l => !rel.has(semi(l)));
        near.push(Object.assign(makeCand(r, id, bass, [], 50 - c.labels.length + (r === bass ? 8 : 0) - (c.rare ? 16 : 0)), {missing}));
      }
    }
  }
  // rootless readings: 9th/11th/13th chords whose root isn't played (common in jazz voicings)
  if (uniq.length >= 4) {
    let added = 0;
    for (let r = 0; r < 12 && added < 2; r++) {
      if (uniq.includes(r)) continue;
      const rel = new Set(uniq.map(p => mod(p - r)).concat([0]));
      for (const id of CHORD_ORDER) {
        const c = CHORDS[id];
        if (c.labels.length < 5) continue;
        const tset = new Set(c.labels.map(semi));
        const t = [...tset].filter(x => !(x === 7 && rel.size < tset.size));
        if (t.length === rel.size && t.every(x => rel.has(x))) {
          const omit = t.length < tset.size ? [7] : [];
          out.push(Object.assign(makeCand(r, id, bass, omit, 100 - c.labels.length - 20 - 6 * omit.length, true), {rootless:true}));
          added++; break;
        }
      }
    }
  }
  const dedupe = arr => { const seen = new Set(); return arr.sort((a, b) => b.score - a.score || a.name.length - b.name.length).filter(c => !seen.has(c.name) && seen.add(c.name)); };
  return {exact:dedupe(out), near:dedupe(near).slice(0, 6)};
}
function makeCand(r, id, bass, omit, score, rootless){
  const c = CHORDS[id], rn = rootName(r, c.labels);
  let name = pn(rn) + c.sym;
  const bl = c.labels.find(l => semi(l) === mod(bass - r));
  if (bass !== r && !rootless) name += '/' + pn(bl ? spell(rn, bl) : noteName(bass));
  const tags = [];
  if (rootless) tags.push('no root');
  if (omit.includes(7)) tags.push('no 5');
  if (omit.includes(2)) tags.push('no 9');
  // how the bass note relates to this reading
  let pos;
  if (rootless) pos = `Rootless · ${pn(rn)} is implied, not played`;
  else if (bass === r) pos = 'Root position';
  else {
    const d = bl ? degOf(bl) : 0;
    const inv = {3:'1st inversion', 5:'2nd inversion', 7:'3rd inversion'}[d];
    pos = (inv ? inv + ' · ' : '') + `${pn(bl ? spell(rn, bl) : noteName(bass))} (${bl ? pl(bl) : '?'}) in the bass`;
  }
  return {root:r, type:id, name, tags, score, rn, pos, rootless:!!rootless, labels:c.labels.filter(l => !omit.includes(semi(l)))};
}
/* the readings for the notes currently picked (or a pinned shape), plus which one the player chose */
function readings(picks){
  const tun = TUNINGS[state.tuning].midi;
  const sorted = picks.map(p => tun[p.s] + p.f).sort((a, b) => a - b);
  if (sorted.length < 2) return {exact:[], near:[], sel:null};
  const pcs = sorted.map(m => mod(m));
  const res = identify(pcs, pcs[0]);
  const sel = res.exact.find(c => c.name === state.readName) || res.exact[0] || null;
  return Object.assign(res, {sel});
}

/* ================= rendering: toolbar ================= */
const $ = s => document.querySelector(s);
const board = $('#board'), panel = $('#panel'), neck = $('#neck');
const tuningSel = $('#setTuning');
tuningSel.innerHTML = Object.entries(TUNINGS).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join('');
const gsndSel = $('#setGsnd');
gsndSel.innerHTML = Object.entries(GSND).filter(([, s]) => !s.bass).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('');

/* a section that folds to one line; whether it is open is remembered */
const foldOpen = (key, def) => { const f = state.folds || {}; return f[key] === undefined ? !!def : !!f[key]; };
function fold(key, title, sum, body, def, cls){
  if (sheetCap) { const s = TB_SHEETS.find(x => x[3].includes(key));      // writing tab: this one lives in a panel, not on the page
    if (s) { sheetCap.has.add(s[0]); if (tbSh === s[0]) sheetCap.push(`<section class="shsec"><h4>${title}${sum ? ` <small>${sum}</small>` : ''}</h4>${body}</section>`); return ''; } }
  const open = foldOpen(key, def);
  return `<div class="fold${open ? '' : ' shut'}${cls ? ' ' + cls : ''}"><button type="button" class="fold-h" data-act="fold" data-v="${key}" data-d="${def ? 1 : ''}" aria-expanded="${open}"><b>${title}</b><small>${sum || ''}</small><i aria-hidden="true">${open ? '▴' : '▾'}</i></button><div class="fold-b">${body}</div></div>`;
}
/* three tabs, by what you came to do: Explore (layers, chord finder), Write (the progression, the circle) and Practice */
const grpOf = t => t === 'layers' || t === 'finder' ? 'explore' : t === 'practice' ? 'practice' : 'write';
const SUBS = {explore:[['layers', 'Layers'], ['finder', 'Chord finder']], write:[['pins', 'Progression'], ['circle', 'Circle of fifths'], ['tab', 'Tab']]};
function subNav(){
  const g = grpOf(state.tab), L = SUBS[g]; if (!L) return '';
  return `<div class="ptabs subtabs" role="tablist" aria-label="${g === 'explore' ? 'Explore' : 'Write'}">${L.map(([v, n]) => `<button type="button" role="tab" data-act="subtab" data-v="${v}" aria-selected="${state.tab === v}"${v === 'pins' ? ' id="pinsTab"' : ''}>${n}${v === 'pins' && state.pins.length ? ` · ${state.pins.length} pinned` : ''}${v === 'pins' && loop.on ? '<i class="live" title="Running"></i>' : ''}</button>`).join('')}</div>`;
}
/* Focus: only the neck and whatever is running */
let focusMode = false;      // Focus: the neck alone, full screen
const focusOn = () => focusMode && !pvOn();
function setFocus(on){ focusMode = on; if (on) { side = 'closed'; ['#menu', '#savesMenu'].forEach(id => { $(id).open = false; }); } render(); if (on) scrollTo(0, 0); }
let circOpen = null;      // the progression whose buttons are showing on the Circle tab
function renderToolbar(){
  { const b = $("#brandSub"); if (b) b.textContent = `24 frets · ${nStr()} strings`; }
  document.body.classList.toggle('tips', !!state.tips); $('#tipsBtn').setAttribute('aria-pressed', String(!!state.tips));
  { const b = $('#todayBtn'), live = state.session && !state.session.done; b.dataset.act = live ? 'pvopen' : 'mgo'; b.textContent = live ? '▶ Practice view' : '▶ Work on the gaps'; b.title = live ? 'Back to the lesson you are in' : 'A short quiz on the weakest part of the neck'; }
  const pick = state.tab === 'finder';
  document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === 'pick') === pick)));
  document.querySelectorAll('#labelSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.label === state.labelMode)));
  document.querySelectorAll('#colorSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === state.colorBy)));
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.grp === grpOf(state.tab))));
  document.body.classList.toggle('focus', focusOn());
  tuningSel.value = state.tuning; gsndSel.value = gsNow(); $('#setMicCh').value = state.micCh === '1' || state.micCh === '2' ? state.micCh : 'both'; $('#setRecQ').value = state.recQ;
  $('#setPref').value = state.pref;
  $('#setExt').value = state.extNames;
  $('#setFlip').checked = state.flip;
  $('#setLefty').checked = state.lefty;
  $('#setNames').checked = state.allNames;
  $('#setSound').checked = state.sound;
  $('#soundBtn').setAttribute('aria-pressed', String(!!state.sound));
  // collapsible neck
  const hid = !!state.neckHidden && !landQ.matches && !pvOn() && !focusOn();       // a sideways phone always shows the neck (the menus slide over it)
  applySide();
  neck.hidden = hid; $('#neckBar').hidden = !hid; $('.neck-wrap').classList.toggle('collapsed', hid);
  $('#neckBar').setAttribute('aria-expanded', 'false'); $('#neckHide').setAttribute('aria-expanded', 'true');
  if (hid) { const L = state.layers[0]; $('#neckBarInfo').textContent = quiz ? 'Quiz running' : L && L.visible ? layerTitle(L).replace(/<[^>]+>/g, '') : ''; }
  $('#micText').textContent = 'Microphone: ' + ({granted:'allowed ✓', denied:'blocked', prompt:'will ask when needed'}[micPerm] || 'not used yet');
  $('#micAllowBtn').textContent = micPerm === 'granted' ? 'Test' : micPerm === 'denied' ? 'How to allow' : 'Allow microphone';
  const mh = $('#micHelpText'), helpTxt = micAllowMsg || (micPerm === 'denied' ? micHelp('NotAllowedError') : '');
  mh.hidden = !helpTxt; mh.textContent = helpTxt;
  if (!avCal) $('#avText').textContent = `Sound delay: ${Math.round(avLag() * 1000)} ms`;
  $('#calText').textContent = state.micCal ? `Mic timing: ${Math.abs(state.micCal.ms)} ms ${state.micCal.ms >= 0 ? 'late' : 'early'} (±${state.micCal.sd})` : 'Mic timing: not calibrated';
  neck.classList.toggle('lefty', state.lefty);
}

/* ================= rendering: neck ================= */
function fretCols(){ const a = []; for (let f = 1; f <= 24; f++) a.push('minmax(0, ' + Math.pow(2, -f / 40).toFixed(3) + 'fr)'); return a.join(' '); }
const FRET_COLS = fretCols();

function renderBoard(){
  let tun = TUNINGS[state.tuning].midi;
  // on the Pinboard, a pinned shape is shown the same way as picked notes
  const playPin = loopShape(), follow = followView();
  const viewPin = playPin || (state.tab === 'pins' && !follow ? state.pins.find(p => p.id === state.pinView) : null);
  const pinShape = viewPin && viewPin.shape ? viewPin.shape : null;
  const tabDoc = state.tab === 'tab' && !follow && !playPin ? tbDoc() : null, tabCol = tabDoc && !tabDoc.kind ? (tbAt(tabDoc) || {n:[]}).n.filter(q => q.t !== 'x') : null;
  const bass = !!tabDoc && tbIsBass(tabDoc.track) && !pvOn() && !quiz; if (bass) tun = BASS_TUN;      // an instrument track written on a bass: the neck is a bass
  else if (tabCol && !pvOn() && !quiz) tun = tunOf(tabDoc.track || tabDoc);      // a guitar track: its own strings (6, 7 or 8, in its tuning)
  const NS = tun.length, gauge = bass ? BASS_GAUGE : gaugeOf(NS);
  const kitEl = $('#kit'), drv = !!tabDoc && tabDoc.kind === 'drums' && !pvOn() && !quiz, pkEl = $('#pkbox'), kv = !!tabDoc && tabDoc.kind === 'keys' && !pvOn() && !quiz;
  kitEl.hidden = !drv; pkEl.hidden = !kv; $('#boardScroll').hidden = drv || kv;
  if (kv) { const sc = pkEl.querySelector('#pkeys'), sl = sc ? sc.scrollLeft : null; pkEl.innerHTML = keysBoardHtml(tabDoc.track); const nk = pkEl.querySelector('#pkeys'); if (sl != null) nk.scrollLeft = sl; else { const c4 = nk.querySelector('[data-pk="60"]'); if (c4) nk.scrollLeft = c4.offsetLeft - nk.clientWidth / 2 + 40; } $('#legend').innerHTML = tbTransport(); return; }
  if (drv) { const c = tbAt(tabDoc); kitEl.innerHTML = kitSvg(new Set(c ? c.n.map(q => q.s) : []), matchMedia("(max-width: 600px)").matches && !landQ.matches); $('#legend').innerHTML = tbTransport(); return; }
  const pickMode = state.tab === 'finder' || !!pinShape || !!tabCol;
  const picks = pinShape || tabCol || state.picks;
  const maps = state.layers.map(L => L.visible ? layerMap(L) : null);
  const main = state.layers[0];
  const pickPcs = new Set(picks.map(p => mod(tun[p.s] + p.f)));
  // in pick mode, colour picked notes by their interval from the best chord name's root
  // the chord reading picked notes are drawn against (root, labels); the player can choose another candidate
  let reading = null;
  if (pinShape && viewPin.type) reading = {root:viewPin.root, labels:CHORDS[viewPin.type].labels, name:viewPin.name};
  else if (pickMode) reading = readings(picks).sel;
  const pickRoot = reading ? reading.root : null;
  // Pinboard compare: draw the selected pins themselves (their frets, or every position for named chords)
  const cmp = (state.tab === 'pins' && !pinShape && !follow && Array.isArray(state.compare))
    ? state.compare.map(id => state.pins.find(p => p.id === id)).filter(p => p && p.type) : [];
  const cmpMode = cmp.length > 0;
  const cmpPcs = cmp.map(p => new Set(CHORDS[p.type].labels.map(l => mod(p.root + semi(l)))));
  // position focus: every visible chord or scale layer with a position is filtered to its own position
  const heatAgg = heatOn && !quiz && !pickMode && !cmpMode ? quizAgg(state.heatFam || 'all') : null;
  const mastV = !heatAgg && !pickMode && !cmpMode && Mastery.on();      // Practice, The neck: how well you know each fret
  const fv = pickMode || cmpMode || quiz || heatAgg || mastV ? null : follow;
  const foci = (pickMode || cmpMode || quiz || heatAgg || mastV || fv) ? [] : state.layers.map((L, i) => L.visible && (L.kind === 'chord' || L.kind === 'scale') && (L.pos || Triads.on(L)) ? Object.assign({i}, focusFor(L)) : null).filter(Boolean);
  const focus = foci.length > 0;
  const voiced = foci.filter(F => F.shape && !F.scale);             // chord layers showing one voicing
  const solo = state.layers.filter(L => L.visible).length === 1;   // nothing else on the neck: the chord's other tones are shown too
  const cmpHit = (k, s, f, pc) => { const p = cmp[k]; return (p.shape && (p.tuning || 'std') === state.tuning) ? p.shape.some(q => q.s === s && q.f === f) : cmpPcs[k].has(pc); };
  const readLabel = iv => (reading.labels.find(l => semi(l) === iv) || INTERVALS[iv]);
  const R = 'var(--row)';
  const charPcs = guide && (guide.step === 1 || guide.step === 2) ? new Set(guideRef(guide.type).ch.map(l => mod(guide.root + semi(l)))) : null;
  let inl = '';
  for (let f = 1; f <= 24; f++) {
    let dots = '';
    const at = k => bass ? `${k / NS * 100}%` : `calc(${R} * ${k})`;      // a bass's rows stretch to fill the neck
    if (INLAY.includes(f)) dots = `<i style="top:${at(NS / 2)}"></i>`;
    if (DOUBLE.includes(f)) dots = `<i style="top:${at(NS / 2 - 1)}"></i><i style="top:${at(NS / 2 + 1)}"></i>`;
    inl += `<div class="inl">${dots}</div>`;
  }
  let html = `<div class="wood" style="grid-template-columns:${FRET_COLS}">${inl}</div>`;
  for (let r = 0; r < NS; r++) {
    const s = state.flip ? r : NS - 1 - r;
    for (let f = 0; f <= 24; f++) {
      const pc = mod(tun[s] + f);
      const hits = [];
      maps.forEach((m, i) => { if (m && m.has(pc)) hits.push(Object.assign({i}, m.get(pc))); });
      let dim = false, muted = false;
      if (focus) {
        dim = true;
        foci.forEach(F => {
          const inV = !!(F.shape && F.shape.some(q => q.s === s && q.f === f)), inWin = inV || (f >= F.lo && f <= F.hi);
          if (inWin) dim = false;
          const k = hits.findIndex(h => h.i === F.i);
          if (k < 0) return;
          // scales keep only the pattern's own notes; chords keep the voicing, plus (on their own) other in-position tones, smaller
          const keep = F.scale ? inV : F.shape ? inV || (solo && inWin) : inWin;
          if (!keep) hits.splice(k, 1);
          else if (F.shape && !F.scale) hits[k].focus = inV ? 'vc' : 'alt';
        });
        hits.sort((a, b) => (b.focus === 'vc') - (a.focus === 'vc') || a.i - b.i);   // the voicing is drawn on top
        if (voiced.length && hits.length && !hits[0].focus) hits[0].focus = 'ctx';    // everything else steps back behind it
        muted = f === 0 && voiced.length > 0 && !voiced.some(F => F.shape.some(q => q.s === s)) && (dim || !hits.length || solo);
      }
      let dot = '';
      if (quiz) { dot = quizDot(s, f); dim = !qIn(s, f); muted = false; }
      else if (heatAgg) {
        muted = false;
        const b = heatAgg.cells.get(s + ':' + f);
        if (b) {
          const pct = Math.round(b.ok / b.n * 100);
          // fewer than 3 answers: still solid (so the string doesn't show through), but marked as a rough guess
          dot = `<span class="dot heat ${heatClass(b, heatAgg.med)}${b.n < 3 ? ' few' : ''}" aria-label="${pct}% right from ${b.n} answer${b.n > 1 ? 's' : ''}">${pct}</span>`;
        }
      }
      else if (mastV) { muted = false; dot = Mastery.dot(s, f); }
      else if (fv) { dot = followDot(fv, pc); dim = !!fv.win && (f < fv.win[0] || f > fv.win[1]); if (dim) dot = ''; }
      else if (cmpMode) {
        const hc = cmp.map((p, k) => k).filter(k => cmpHit(k, s, f, pc));
        if (hc.length) {
          const k = hc[0], p = cmp[k], iv = mod(pc - p.root);
          const l = CHORDS[p.type].labels.find(x => semi(x) === iv) || INTERVALS[iv], dg = degOf(l);
          const text = state.labelMode === 'note' ? pn(spell(rootName(p.root, CHORDS[p.type].labels), l)) : pl(l);
          let cls = 'dot sv s' + dg + (dg === 1 ? ' root' : ''), st = `--c:var(--l${k});`, pip = '';
          if (hc[1] != null) { cls += ' ring2'; st += `--c2:var(--l${hc[1]});`; }
          if (hc[2] != null) pip = `<span class="pip" style="--c3:var(--l${hc[2]})"></span>`;
          dot = `<span class="${cls}" style="${st}">${shapeSvg(dg)}${text}${pip}</span>`;
        }
      } else if (pickMode) {
        if (picks.some(p => p.s === s && p.f === f)) {
          if (pickRoot == null) dot = `<span class="dot pick">${pn(noteName(pc))}</span>`;
          else {
            const iv = mod(pc - pickRoot), l = readLabel(iv), dg = degOf(l);
            const rn = rootName(pickRoot, reading.labels);
            const text = state.labelMode === 'note' ? pn(spell(rn, l)) : pl(l);
            dot = `<span class="dot pick iv sv s${dg}" style="--c:${byIv() ? 'var(--i' + iv + ')' : 'var(--pick)'}">${shapeSvg(dg)}${text}</span>`;
          }
        }
        else if (playPin) { if (f === 0 && !picks.some(p => p.s === s)) dot = '<span class="dot mute" aria-hidden="true">×</span>'; }
        else if (state.echoes && pickPcs.has(pc)) dot = `<span class="dot echo">${pn(noteName(pc))}</span>`;
        else if (hits.length) dot = `<span class="dot faint" style="--c:${byIv() ? 'var(--neutral)' : colOf(hits[0].i)}"></span>`;
      } else if (hits.length) {
        const h = hits[0];
        const text = (state.labelMode === 'note' || h.label == null) ? pn(h.name) : pl(h.label);
        const dg = degOf(h.label);
        let cls = 'dot sv s' + dg, st, pip = '';
        if (h.isRoot) cls += ' root';
        if (h.focus) cls += ' ' + h.focus;
        else if (charPcs && h.i === 0 && charPcs.has(pc)) cls += ' vc';      // a guide is pointing out these notes
        if (text.length >= 3) cls += ' lg3';
        if (byIv()) {
          st = `--c:${ivCol(h.label)};`;
          if (h.i > 0 && !(h.focus === 'vc' && voiced[0].i === h.i)) cls += ' hollow';   // the highlighted voicing is solid, even as an overlay
          if (hits[1] && !voiced.length) cls += ' multi';   // with a voicing up, the white outline means the voicing
        } else {
          st = `--c:${colOf(h.i)};`;
          if (hits[1]) { cls += ' ring'; st += `--c2:${colOf(hits[1].i)};`; }
          if (hits[2]) pip = `<span class="pip" style="--c3:${colOf(hits[2].i)}"></span>`;
        }
        dot = `<span class="${cls}" style="${st}">${shapeSvg(dg)}${text}${pip}</span>`;
      } else if (!focus && main.visible && main.kind !== 'notes' && pc === main.root) {
        dot = `<span class="dot ghost root" style="--c:${byIv() ? 'var(--i0)' : colOf(0)}">${state.labelMode === 'note' ? pn(layerRoot(main)) : 'R'}</span>`;
      }
      if (muted) dot = `<span class="dot mute" aria-hidden="true">×</span>`;
      if (!dot && !quiz && !heatAgg && (state.allNames || f === 0)) dot = `<span class="dot nm">${pn(noteName(pc))}</span>`;
      const tapped = !pickMode && state.tap && state.tap.s === s && state.tap.f === f;
      html += `<button type="button" class="cell${f === 0 ? ' open' : ''}${tapped ? ' tapped' : ''}${dim ? ' dim' : ''}" data-s="${s}" data-f="${f}" style="--g:${gauge[s]}px" aria-label="${bass ? "Bass string" : "String"} ${NS - s}, ${f === 0 ? 'open' : 'fret ' + f}, ${noteName(pc)}">${dot}</button>`;
    }
  }
  board.style.gridTemplateColumns = 'var(--open) ' + FRET_COLS; board.style.setProperty('--ns', NS); board.classList.toggle('bass', bass);
  const motion = pickMode || quiz || heatAgg || mastV ? null : [state.tuning, NS, !!state.flip, !!state.lefty, fv ? 'follow' : cmpMode ? 'cmp' : 'layers'].join('|'), was = NeckMotion.before(board, motion);      // the same kind of picture: notes slide to their new places
  board.innerHTML = html;
  NeckMotion.after(board, motion, was);
  const fn = $('#fretnums');
  fn.style.gridTemplateColumns = 'var(--open) ' + FRET_COLS;
  let nums = '';
  for (let f = 0; f <= 24; f++) nums += `<span class="${INLAY.includes(f) || DOUBLE.includes(f) ? 'mk' : ''}">${f}</span>`;
  fn.innerHTML = nums;
  // legend
  const lg = state.layers.map((L, i) => {
    if (!L.visible) return '';
    const ft = layerFilterText(L);
    return `<span>${swatch(i, 'lg')}<b>${layerTitle(L)}</b>${ft ? ' · ' + ft : ''}</span>`;
  }).join('');
  // colour key: every interval currently on the neck, in order
  let key = '';
  if (byIv() && !pickMode) {
    const seen = new Map();
    state.layers.forEach(L => {
      if (!L.visible || L.kind === 'notes') return;
      layerLabels(L).forEach(l => { if (!L.hidden.includes(l) && !seen.has(semi(l))) seen.set(semi(l), l); });
    });
    if (seen.size) key = `<span class="key">${[...seen.entries()].sort((a, b) => a[0] - b[0]).map(([n, l]) => `<span class="dot sv kd s${degOf(l)}" style="--c:var(--i${n})" title="${intervalName(n)}">${shapeSvg(degOf(l))}${pl(l)}</span>`).join('')}</span>`;
  }
  let pickNote = '';
  if (pickMode && reading && !pinShape) pickNote = ` · reading as <b>${reading.name}</b>${byIv() ? `<span class="lg-tip"> · colored by interval from ${pn(rootName(pickRoot, reading.labels))}</span>` : ''}`;
  else if (pinShape && reading && byIv()) pickNote = `<span class="lg-tip"> · colored by interval from ${pn(rootName(pickRoot, reading.labels))}</span>`;
  if (tabDoc) { $('#legend').innerHTML = tbTransport(); return; }
  if (heatAgg) {
    $('#legend').innerHTML = `<span><b>Weak spots · ${FAMILIES[state.heatFam || 'all'].label}</b><span class="lg-tip"> · % right per fret from ${heatAgg.n} answers</span></span>
      <span><i style="--c:var(--ok)"></i>solid</span><span><i style="--c:#f59f00"></i>slow or shaky</span><span><i style="--c:var(--bad)"></i>often missed</span><span class="lg-tip">faint = fewer than 3 answers · tap a fret for details</span>`;
    return;
  }
  if (Mastery.on() && !pickMode && !cmpMode) { $('#legend').innerHTML = Mastery.legend(); return; }
  if (quiz) {
    $('#legend').innerHTML = `<span><b>${QUIZ_TYPES[quiz.type].name}</b> · ${quizPrompt()} · frets ${QUIZ_RANGES[quiz.range].join('–')}</span>`;
    return;
  }
  if (fv) {
    $('#legend').innerHTML = `<span><b>${fv.c.name}</b><span class="lg-tip"> · big notes are the chord, small ones ${scaleTitle(fv.sc.root, fv.sc.type)}</span></span>${fv.nx ? `<span class="lg-next${loop.preview ? ' on' : ''}">next <b>${fv.nx.name}</b> · ${leadText(fv.c, fv.nx)}</span>` : ''}`;
    return;
  }
  if (cmpMode) {
    const common = [...cmpPcs[0]].filter(pc => cmpPcs.every(set => set.has(pc)));
    $('#legend').innerHTML = cmp.map((p, k) => `<span><i style="--c:var(--l${k})"></i><b>${p.name}</b>${p.shape && (p.tuning || 'std') === state.tuning ? '' : ' · every position'}</span>`).join('')
      + (cmp.length > 1 ? `<span>${common.length ? 'Common tones: <b>' + common.map(pc => pn(noteName(pc))).join(' ') + '</b>' : 'No common tones'}<span class="lg-tip"> · a ring means two chords share that fret</span></span>` : '');
    return;
  }
  const posNote = F => {
    const P = state.layers[F.i], who = foci.length > 1 ? layerTitle(P) + ': ' : '';
    if (F.tri) return Triads.legend(P, who);
    if (isArp(P)) return `<span class="lg-tip">${who || 'Arpeggio: '}${cagedOf(P.pos).n} shape, root on the ${strOrd(P.pos.s || 0)} string, fret ${P.pos.f} · frets ${F.lo}–${F.hi} · ${P.pos.style === 'nps' ? 'sweep' : 'chord shape'}</span>`;
    if (F.scale) return `<span class="lg-tip">${who}Position ${scalePositions(P).find(p => p.f === P.pos.f)?.n || ''} · frets ${F.lo}–${F.hi} · ${P.pos.style === 'nps' ? (layerLabels(P).length >= 7 ? '3' : '2') + ' notes per string' : 'box'}</span>`;
    return `<span class="lg-tip">${who || 'Position: '}root on the ${strOrd(P.pos.s)} string, fret ${P.pos.f}${F.shape ? ' · <b>' + tabText(F.shape) + '</b>' : ' · no playable shape here, showing chord tones'}</span>`;
  };
  const nxL = playPin && loop.chords.length > 1 ? loop.chords[(loop.idx + 1) % loop.chords.length] : null;
  $('#legend').innerHTML = playPin
    ? `<span><i style="--c:var(--pick)"></i><b>${playPin.name}</b> playing · ${tabText(playPin.shape)}</span>${nxL ? `<span class="lg-next">next <b>${nxL.name}</b></span>` : ''}`
    : pinShape
    ? `<span><i style="--c:var(--pick)"></i><b>Pinned shape: ${viewPin.name}</b>${pickNote}<span class="lg-tip"> · tap the neck to go back to your layers</span></span>`
    : pickMode
    ? `<span><i style="--c:var(--pick)"></i><b>Picked notes</b><span class="lg-tip"> · tap frets to add or remove</span>${pickNote}</span>`
    : (lg ? lg + key + foci.map(posNote).join('') : '<span>All layers are hidden</span>');
}

/* ================= rendering: layers tab ================= */
function rootChips(L, i){
  const lbls = layerLabels(L);
  let h = '';
  for (let pc = 0; pc < 12; pc++) h += `<button type="button" class="chip${L.root === pc ? ' sel' : ''}" data-act="root" data-i="${i}" data-v="${pc}">${pn(rootName(pc, lbls))}</button>`;
  return h;
}
/* ---- chords that fit a scale: every chord tone is a scale note (or all but the 5th, for 4+ note chords, marked "no 5") ---- */
function chordsInScale(L){
  const lbls = layerLabels(L), rn = layerRoot(L);
  const pcs = new Set(lbls.map(l => mod(L.root + semi(l))));
  return lbls.map((l, k) => {
    const r = mod(L.root + semi(l)), full = [], no5 = [];
    const pcKey = (t, drop5) => CHORDS[t].labels.filter(x => !(drop5 && x === '5')).map(x => mod(r + semi(x))).sort((a, b) => a - b).join(',');
    // "no 5" chords only where the scale has no altered 5th of its own on that note (there the b5 / #5 chords say it better),
    // except on the root, where the vamp chord matters most (Prometheus is a 9♯11 chord without its 5th)
    const altered5 = pcs.has(mod(r + 6)) || pcs.has(mod(r + 8));
    for (const t of CHORD_ORDER) {
      if (t === '5') continue;                         // a power chord fits almost anything and says nothing
      const cl = CHORDS[t].labels, miss = cl.filter(x => !pcs.has(mod(r + semi(x))));
      if (!miss.length) full.push({t, no5:false});
      else if (miss.length === 1 && miss[0] === '5' && cl.length >= 4 && (k === 0 || !altered5)) no5.push({t, no5:true});
    }
    // drop a "no 5" chord that is just another listed chord's notes (7♯11 no 5 = 7♭5)
    const have = new Set(full.map(f => pcKey(f.t, false)));
    const fits = full.concat(no5.filter(f => { const key = pcKey(f.t, true); if (have.has(key)) return false; have.add(key); return true; }));
    fits.sort((a, b) => CHORD_ORDER.indexOf(a.t) - CHORD_ORDER.indexOf(b.t));
    // seven-note scales: the chord built in thirds on this degree (the scale's own "diatonic" 7th chord)
    let stack = null, tri = null;
    if (lbls.length === 7) {
      const s = [0, 2, 4, 6].map(j => mod(semi(lbls[(k + j) % 7]) - semi(l)));
      tri = CHORD_ORDER.find(t => { const c = CHORDS[t].labels.map(semi); return c.length === 3 && s.slice(0, 3).every(v => c.includes(v)); }) || null;
      stack = CHORD_ORDER.find(t => { const c = CHORDS[t].labels.map(semi); return c.length === 4 && s.every(v => c.includes(v)); }) || tri;
    }
    return {l, r, name:pn(spell(rn, l)), fits, stack, tri};
  });
}
/* a seven-note scale's own chords: the triad and the 7th built in thirds on each note, numbered I to VII
   (lower case for minor and diminished, ° diminished, + augmented, with the scale's own ♭ or ♯ in front) */
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
function roman(d){
  const n = +String(d.l).replace(/\D/g, ''), acc = String(d.l).replace(/\d/g, ''), c = d.tri ? CHORDS[d.tri].labels.map(semi) : [];
  const minor = c.includes(3) && !c.includes(4), dim = c.includes(6) && !c.includes(7), aug = c.includes(8) && !c.includes(7), r = ROMAN[(n - 1) % 7] || '?';
  return acc.replace(/#/g, '♯').replace(/b/g, '♭') + (minor ? r.toLowerCase() : r) + (dim ? '°' : aug ? '+' : '');
}
function diaHtml(D, chip){
  if (D.length !== 7 || !D.every(d => d.tri)) return '';
  const col = d => `<div class="dia-c"><b>${roman(d)}</b>${chip(d, {t:d.tri, no5:false})}${d.stack && d.stack !== d.tri ? chip(d, {t:d.stack, no5:false}) : ''}</div>`;
  return `<span class="rl">Built on each note · triads and 7ths</span><div class="dia">${D.map(col).join('')}</div>`;
}
function fitHtml(L, i){
  if (L.kind !== 'scale' || !SCALES[L.type] || SCALES[L.type].arp || L.type === 'chromatic') return '';
  const D = chordsInScale(L), ovs = state.layers.filter(x => x.fit === L.id);
  const chip = (d, f) => {
    const on = ovs.some(x => x.kind === 'chord' && x.root === d.r && x.type === f.t && (x.hidden || []).includes('5') === f.no5);
    return `<button type="button" class="chip fitc${on ? ' sel' : ''}${d.stack === f.t && !f.no5 ? ' stk' : ''}" data-act="fitchord" data-i="${i}" data-r="${d.r}" data-t="${f.t}" data-no5="${f.no5 ? 1 : ''}" aria-pressed="${!!on}" title="${CHORDS[f.t].name}${f.no5 ? ', without the 5th' : ''}">${d.name}${CHORDS[f.t].sym}${f.no5 ? '<small>no 5</small>' : ''}</button>`;
  };
  const home = D[0], rn = layerRoot(L), sname = `${pn(rn)} ${SCALES[L.type].name}`;
  const row = d => `<div class="fit-row"><span class="fit-deg"><b>${pl(d.l)}</b> ${d.name}</span><span class="fit-chips">${d.fits.length ? d.fits.map(f => chip(d, f)).join('') : '<small class="hint">no chord fits on this note</small>'}</span></div>`;
  return `<div class="fit">
    <div class="row" style="justify-content:flex-end">${ovs.length ? `<button type="button" class="btn" data-act="fitclear" data-i="${i}">Clear from the neck</button>` : ''}</div>
    <span class="info tip">Every note of these chords is in ${sname}, so the whole scale sounds right over them. Tap one to hear it and see its tones on the neck over the scale.</span>
    ${diaHtml(D, chip)}
    <div class="row"><span class="rl">Tapping another chord</span><div class="seg">
      <button type="button" data-act="fitmulti" data-i="${i}" data-v="" aria-pressed="${!state.fitMulti}">Replaces it</button>
      <button type="button" data-act="fitmulti" data-i="${i}" data-v="1" aria-pressed="${!!state.fitMulti}">Adds to it</button></div></div>
    <span class="rl">On the root · vamp one of these</span>
    <div class="fit-chips">${home.fits.length ? home.fits.map(f => chip(home, f)).join('') : '<small class="hint">No chord fits on the root.</small>'}</div>
    <button type="button" class="btn" data-act="fitall" data-i="${i}" aria-expanded="${!!state.fitAll}">${state.fitAll ? 'Hide the other notes' : `Chords on every note of the scale (${D.slice(1).reduce((a, d) => a + d.fits.length, 0)} more)`}</button>
    ${state.fitAll ? `<div class="fit-all">${D.slice(1).map(row).join('')}</div>` : ''}
    ${D.some(d => d.stack) ? '<small class="hint tip">Outlined: the chord the scale builds in thirds on that note.</small>' : ''}
  </div>`;
}
/* ---- scales to play over a chord: on its root, every chord tone in the scale (or all but the 5th, for 4+ note chords) ----
   A rub is a scale note a half step above a chord tone: it clashes if you sit on it. Over a dominant 7th the altered tensions are wanted, so they are not rubs. */
function scalesForChord(L){
  const labels = CHORDS[L.type].labels, rel = new Set(labels.map(semi)), dom = labels.includes('3') && labels.includes('b7');
  const minor = labels.includes('b3') && !labels.includes('3');
  const rubs = pcs => [...pcs].filter(p => !rel.has(p) && rel.has(mod(p - 1)) && !(dom && [1, 3, 6, 8].includes(p)));
  const main = new Set(MODES.concat(...OTHER_SCALES.filter(g => /^Melodic|^Pentatonic|^Symmetric/.test(g[0])).map(g => g[1])));
  const out = [];
  MODES.concat(...OTHER_SCALES.map(g => g[1])).forEach(type => {
    const S = SCALES[type]; if (type === 'chromatic' || S.arp) return;
    const pcs = new Set(S.labels.map(semi)), miss = labels.filter(l => !pcs.has(semi(l))), no5 = miss.length === 1 && miss[0] === '5' && labels.length >= 4;
    if (miss.length && !no5 || minor && pcs.has(4)) return;
    const adds = [...pcs].filter(p => !rel.has(p)).sort((a, b) => a - b), rb = rubs(pcs);
    out.push({type, no5, adds, rubs:rb, main:main.has(type) && !no5, score:rb.length + (dom ? adds.filter(p => [1, 3, 6, 8].includes(p)).length * .6 : 0) + (MODES.includes(type) ? 0 : .3)});
  });
  if (!out.some(x => x.main)) out.forEach(x => { x.main = true; });
  out.sort((a, b) => a.score - b.score);
  // minor pentatonics on any note of the chord's world: none of their notes may rub (nor be a tension), and they must share something with the chord
  const pent = SCALES.minPent.labels.map(semi), pents = [];
  for (let r = 0; r < 12; r++) { const ps = new Set(pent.map(x => mod(x + r))); if ([...ps].some(p => !rel.has(p) && (rel.has(mod(p - 1)) || rel.has(3) && !rel.has(4) && p === 4)) || [...ps].filter(p => rel.has(p)).length < 2) continue; pents.push({r, adds:[...ps].filter(p => !rel.has(p)).sort((a, b) => a - b), in:[...ps].filter(p => rel.has(p)).length}); }
  pents.sort((a, b) => b.in - a.in);
  return {scales:out, pents, dom};
}
/* what a note is called against the chord: 9, ♯11, 13… */
function tensionName(L, p){
  const c = CHORDS[L.type].labels, min = c.includes('b3'), third = c.includes('3');
  return pl({1:'b9', 2:'9', 3:third ? '#9' : 'b3', 4:'3', 5:'11', 6:third || c.includes('5') ? '#11' : 'b5', 7:'5', 8:'b13', 9:c.includes('bb7') ? 'bb7' : '13', 10:'b7', 11:'7'}[p] || INTERVALS[p]);
}
const scaleShort = type => SCALES[type].short || SCALES[type].name;
function overHtml(L, i){
  const W = scalesForChord(L), ovs = state.layers.filter(x => x.kind === 'scale' && x.fit === L.id), lit = (r, t) => ovs.some(x => x.root === r && x.type === t);
  const btn = (r, type, sub, title) => `<button type="button" data-act="overscale" data-i="${i}" data-r="${r}" data-t="${type}" aria-pressed="${lit(r, type)}"${title ? ` title="${title}"` : ''}><b>${scaleTitle(r, type)}</b><small>${sub}</small></button>`;
  const sub = x => [x.no5 ? 'leaves out the 5' : '', x.adds.length ? 'adds ' + x.adds.filter(p => !x.rubs.includes(p)).map(p => tensionName(L, p)).join(' ') : 'chord tones only', x.rubs.length ? 'pass through ' + x.rubs.map(p => tensionName(L, p)).join(' ') : ''].filter(s => s && s !== 'adds ').join(' · ');
  const list = xs => `<div class="scl">${xs.map(x => btn(L.root, x.type, sub(x), (GUIDE[x.type] || [''])[0].replace(/"/g, '&quot;'))).join('')}</div>`;
  const a = W.scales.filter(x => x.main), pents = W.pents.filter(x => x.r || !W.scales.some(y => y.type === 'minPent')), more = W.scales.filter(x => !x.main), ov = ovs[0], g = ov && GUIDE[ov.type];
  return `<div class="fit over">
    ${ov ? `<div class="info"><b>${scaleTitle(ov.root, ov.type)}</b> is on the neck, hollow around the chord.${ov.root === L.root && g ? ' ' + g[0] : ''}</div><div class="row"><button type="button" class="btn" data-act="overmain" data-i="${i}">Practice this scale ▶</button><button type="button" class="btn" data-act="overclear" data-i="${i}">Clear from the neck</button></div>` : '<span class="info">Tap one to hear it over the chord and see it on the neck. Smoothest first.</span>'}
    ${a.length ? list(a) : '<span class="info">No scale here holds every note of this chord.</span>'}
    ${pents.length ? `<span class="rl">Pentatonics from other notes</span><div class="scl">${pents.map(x => btn(mod(L.root + x.r), 'minPent', x.adds.length ? 'adds ' + x.adds.map(p => tensionName(L, p)).join(' ') : 'chord tones only')).join('')}</div>` : ''}
    ${more.length ? fold('overmore', 'More colors', `${more.length} scale${more.length > 1 ? 's' : ''}`, list(more)) : ''}
    <span class="hint tip">“Pass through”: a half step above a chord tone, so it clashes if you stop on it. Over a 7th chord, ♭9, ♯9, ♯11 and ♭13 count as tensions instead: they want to resolve.</span>
  </div>`;
}
function overSum(L){
  const ov = state.layers.find(x => x.kind === 'scale' && x.fit === L.id); if (ov) return scaleTitle(ov.root, ov.type).replace(/<[^>]+>/g, '');
  const m = scalesForChord(L).scales; return m.slice(0, 2).map(x => scaleShort(x.type)).join(', ') + (m.length > 2 ? ` + ${m.length - 2} more` : '');
}
function layerCard(L, i){
  const c = colOf(i);
  const rn = layerRoot(L);
  const kinds = [['intervals','Intervals'],['chord','Chord'],['scale','Scale'],['notes','Notes']];
  let h = `<div class="card${L.visible ? '' : ' off'}" style="--c:${c}">
    <div class="card-h">${swatch(i, 'sw')}
      <div class="ttl"><b>${layerTitle(L)}</b><small>${i === 0 ? 'Main layer · follows your taps on the neck' : 'Overlay ' + i}</small></div>
      <div class="acts">${L.kind === 'chord' ? `<button type="button" class="btn" data-act="pinlayer" data-i="${i}">Pin</button>` : ''}<button type="button" class="btn" data-act="vis" data-i="${i}">${L.visible ? 'Hide' : 'Show'}</button>
      ${i > 0 ? `<button type="button" class="btn" data-act="del" data-i="${i}" aria-label="Remove overlay ${i}">Remove</button>` : ''}</div>
    </div>
    <div class="row"><div class="seg">${kinds.map(([k, t]) => `<button type="button" aria-pressed="${L.kind === k}" data-act="kind" data-i="${i}" data-v="${k}">${t}</button>`).join('')}</div></div>`;
  // on a phone only one section of the card is open at a time; a line of buttons shows what each is set to
  const secOpen = (state.secOpen || {})[L.id] !== undefined ? state.secOpen[L.id] : i === 0 ? 'root' : 'type';
  const sec = k => `<div class="sec${secOpen === k ? ' open' : ''}" data-sec="${k}">`;
  const posT = Triads.on(L) ? 'triads' : !L.pos ? 'whole neck' : L.kind === 'chord' ? `${strOrd(L.pos.s)} · ${L.pos.f}` : isArp(L) ? `${cagedOf(L.pos).n} shape` : `fret ${L.pos.f}`;
  if (L.kind !== 'notes') {
    const typeT = L.kind === 'chord' ? CHORDS[L.type].sym || 'major' : L.kind === 'scale' ? (SCALES[L.type].arp ? (CHORDS[SCALES[L.type].chord].sym || 'major') + ' arp' : SCALES[L.type].short || SCALES[L.type].name) : '';
    const tabs = [['root', 'Root', pn(rn)], L.kind === 'intervals' ? null : ['type', 'Type', typeT],
      L.kind === 'chord' || (L.kind === 'scale' && L.type !== 'chromatic') ? ['pos', 'Position', posT] : null, Triads.can(L) ? ['tri', 'Triads', Triads.summary(L)] : null,
      ['flt', 'Notes', L.hidden.length ? `${layerLabels(L).length - L.hidden.length} of ${layerLabels(L).length}` : 'all'],
      L.kind === 'scale' && !isArp(L) && L.type !== 'chromatic' ? ['fit', 'Chords', 'in this scale'] : L.kind === 'chord' ? ['fit', 'Scales', 'that fit'] : null].filter(Boolean);
    h += `<div class="lsum">${tabs.map(([k, a, v]) => `<button type="button" data-act="sec" data-i="${i}" data-v="${k}" aria-expanded="${secOpen === k}"><small>${a}</small><b>${v}</b></button>`).join('')}</div>`;
    h += `${sec('root')}<div class="row"><span class="rl">Root</span>${rootChips(L, i)}</div></div>`;
  }
  if (L.kind === 'chord') {
    h += `${sec('type')}<div class="row"><span class="rl">Chord type</span>${QUICK_CHORDS.map(id => `<button type="button" class="chip${L.type === id ? ' sel' : ''}" data-act="ctype" data-i="${i}" data-v="${id}">${pn(rn) + CHORDS[id].sym}</button>`).join('')}
      <select class="sel" id="ctype-${L.id}" data-act="ctype-sel" data-i="${i}" aria-label="All chord types">
      ${CHORD_LIST.map(([g, list]) => `<optgroup label="${g}">${list.map(([id, sym, name]) => `<option value="${id}"${L.type === id ? ' selected' : ''}>${pn(rn)}${sym} · ${name}</option>`).join('')}</optgroup>`).join('')}
      </select></div></div>`;
    const ps = rootPositions(L);
    h += sec('fit') + fold('over', 'Scales to play over it', overSum(L), overHtml(L, i), false, 'insec') + '</div>';
    const at = L.pos ? ps.findIndex(p => p.s === L.pos.s && p.f === L.pos.f) : -1;
    h += `${sec('pos')}${fold('pos', 'Position', posT, `<div class="row">
      <button type="button" class="chip${L.pos ? '' : ' sel'}" data-act="pos" data-i="${i}" data-v="none">Whole neck</button>
      <button type="button" class="ib" data-act="posstep" data-i="${i}" data-v="-1" aria-label="Previous position"${at <= 0 ? ' disabled' : ''}>◀</button>
      <button type="button" class="ib" data-act="posstep" data-i="${i}" data-v="1" aria-label="Next position"${at >= ps.length - 1 ? ' disabled' : ''}>▶</button>
      ${ps.map(p => {
        const ok = !!findVoicing(L.root, L.type, p.s, p.f, no5Of(L));
        const on = L.pos && p.s === L.pos.s && p.f === L.pos.f;
        return `<button type="button" class="chip${on ? ' sel' : ''}" data-act="pos" data-i="${i}" data-s="${p.s}" data-f="${p.f}"${ok ? '' : ' disabled title="No playable shape with every chord tone here"'} aria-label="Root on the ${strOrd(p.s)} string, fret ${p.f}">${strOrd(p.s)} · ${p.f}</button>`;
      }).join('')}</div>`, false, 'insec')}</div>`;
    if (L.pos) {
      const v = voicingFor(L);
      h += v && v.shape
        ? `<div class="voicing">${diagram({shape:v.shape, root:L.root, type:L.type, tuning:state.tuning})}
            <div class="vinfo"><span class="tabtxt">${tabText(v.shape)}</span>
              <span class="info">Root on the ${strOrd(L.pos.s)} string at fret ${L.pos.f}. ${!L.visible ? '' : state.layers.filter(x => x.visible).length > 1 ? 'This layer shows only these notes; other layers are shown smaller behind them.' : 'Other chord tones in this position are shown smaller.'}</span>
              <div class="row"><button type="button" class="btn" data-act="vplay" data-i="${i}">▶ Play</button><button type="button" class="btn" data-act="vpin" data-i="${i}">Pin this voicing</button></div></div></div>`
        : `<div class="info">No playable shape has every chord tone with the root here, so the neck shows the chord tones around fret ${L.pos.f} instead.</div>`;
    }
  }
  if (L.kind === 'scale') {
    // the scale: a row of families, then that family's scales one tap each (and the ones you used last)
    const fam = SC_FAMS.find(f => f[0] === state.scFam) || SC_FAMS.find(f => f[2].includes(L.type)) || SC_FAMS[0], curFam = scFamOf(L.type);
    const sChip = id => `<button type="button" class="chip${L.type === id ? ' sel' : ''}" data-act="stype" data-i="${i}" data-v="${id}" title="${scaleTitle(L.root, id).replace(/<[^>]+>/g, '')}">${SCALES[id].arp ? pn(rootName(L.root, CHORDS[SCALES[id].chord].labels)) + CHORDS[SCALES[id].chord].sym : MODES.includes(id) ? SCALES[id].short : SCALES[id].name}</button>`;
    const rec = (state.scRecent || []).filter(id => SCALES[id]).slice(0, 6);
    h += `${sec('type')}${rec.length > 1 ? `<div class="row"><span class="rl">Recent</span>${rec.map(sChip).join('')}</div>` : ''}
      <div class="seg scfam" aria-label="Scale family">${SC_FAMS.map(f => `<button type="button" data-act="scfam" data-i="${i}" data-v="${f[0]}" aria-pressed="${f === fam}"${f[0] === curFam && f !== fam ? ' title="The scale you have is in here"' : ''}>${f[1]}${f[0] === curFam && f !== fam ? '<i class="here" aria-label=" (yours is here)"></i>' : ''}</button>`).join('')}</div>
      ${fam[0] === 'modes' ? `<div class="row"><div class="seg" aria-label="Which modes"><button type="button" data-act="modeby" data-v="" aria-pressed="${!state.modeRel}">Same root (parallel)</button><button type="button" data-act="modeby" data-v="1" aria-pressed="${!!state.modeRel}">Same notes (relative)</button></div></div>
      <div class="row">${MODES.map((m, k) => { const r = state.modeRel ? mod(modeParent(L) + MODE_OFF[k]) : L.root; return `<button type="button" class="chip${L.type === m ? ' sel' : ''}" data-act="stype" data-i="${i}" data-v="${m}" data-r="${r}">${pn(rootName(r, SCALES[m].labels))} ${SCALES[m].short}</button>`; }).join('')}</div>
      ${state.modeRel ? `<span class="info">All from ${pn(rootName(modeParent(L), SCALES.ionian.labels))} major: the notes stay, the root moves.</span>` : MODES.includes(L.type) ? `<span class="info"><b>${SCALES[L.type].short}:</b> ${MODE_CHAR[MODES.indexOf(L.type)].replace(/^./, c => c.toLowerCase())}</span>` : ''}`
      : `<div class="row">${fam[2].filter(id => SCALES[id]).map(sChip).join('')}</div>`}
      ${MODES.includes(L.type) || fam[2].includes(L.type) ? '' : `<span class="info">Now: <b>${scaleTitle(L.root, L.type)}</b></span>`}</div>`;
    if (L.type !== 'chromatic') {
      const ps = scalePositions(L), arp = isArp(L);
      const same = p => L.pos && p.f === L.pos.f && (!arp || (p.s === (L.pos.s || 0) && p.d === (L.pos.d || 1)));
      const at = L.pos ? ps.findIndex(same) : -1;
      const rn = layerRoot(L), per = layerLabels(L).length >= 7 ? 3 : 2;
      h += `${sec('pos')}${fold('pos', 'Position', posT, `<div class="row">
        <button type="button" class="chip${L.pos ? '' : ' sel'}" data-act="spos" data-i="${i}" data-v="none">Whole neck</button>
        <button type="button" class="ib" data-act="sposstep" data-i="${i}" data-v="-1" aria-label="Previous position"${at <= 0 ? ' disabled' : ''}>◀</button>
        <button type="button" class="ib" data-act="sposstep" data-i="${i}" data-v="1" aria-label="Next position"${at >= ps.length - 1 ? ' disabled' : ''}>▶</button>
        ${ps.map(p => arp
          ? `<button type="button" class="chip${same(p) ? ' sel' : ''}" data-act="spos" data-i="${i}" data-s="${p.s}" data-f="${p.f}" data-d="${p.d}" aria-label="${p.cag} shape, root on the ${strOrd(p.s)} string at fret ${p.f}, frets ${p.lo} to ${p.hi}" title="Root on the ${strOrd(p.s)} string, fret ${p.f}">${p.cag} · ${p.lo}–${p.hi}</button>`
          : `<button type="button" class="chip${same(p) ? ' sel' : ''}" data-act="spos" data-i="${i}" data-s="0" data-f="${p.f}" aria-label="Position ${p.n}, starting on the ${pl(p.label)} at fret ${p.f}" title="Starts on ${pl(p.label)} (${pn(spell(rn, p.label))})">P${p.n} · ${p.f}</button>`).join('')}</div>`, false, 'insec')}</div>`;
      if (L.pos) {
        const fp = scalePosFor(L), cur = ps.find(same);
        const where = arp
          ? `${cagedOf(L.pos).n} shape of ${pn(rn)}${CHORDS[SCALES[L.type].chord].sym}: root on the ${strOrd(L.pos.s || 0)} string at fret ${L.pos.f}`
          : cur ? `Position ${cur.n} starts on the ${pl(cur.label)} (${pn(spell(rn, cur.label))}) at fret ${cur.f} on the low ${pn(noteName(mod(tunNow()[0])))} string` : '';
        h += `<div class="voicing"><div class="vinfo">
            <div class="row"><div class="seg">
              <button type="button" data-act="sstyle" data-i="${i}" data-v="box" aria-pressed="${L.pos.style !== 'nps'}">${arp ? 'Shape (all chord tones)' : 'Box'}</button>
              <button type="button" data-act="sstyle" data-i="${i}" data-v="nps" aria-pressed="${L.pos.style === 'nps'}">${arp ? 'Sweep' : per + ' notes per string'}</button></div>
              </div>
            ${scalePlayHtml(i, L, arp)}
            <span class="info tip">${where} · frets ${fp.lo}–${fp.hi} · ${fp.shape.length} notes. ${arp ? 'Tap a root on the ${strOrd(loStr())}, ${strOrd(loStr() + 1)} or ${strOrd(loStr() + 2)} string to move the shape there.' :'Tap a scale note on the low E string to move here.'}</span>
          </div></div>`;
      }
    }
  }
  if (Triads.can(L)) h += sec('tri') + fold('tri', 'Triads on three strings', Triads.summary(L), Triads.cardHtml(L, i), true, 'insec') + '</div>';
  if (L.kind === 'notes') {
    let n = '';
    for (let pc = 0; pc < 12; pc++) n += `<button type="button" class="chip${L.notes.includes(pc) ? ' on' : ''}" data-act="note" data-i="${i}" data-v="${pc}">${pn(noteName(pc))}</button>`;
    h += `<div class="row"><span class="rl">Notes to show${i === 0 ? ' · tapping the neck toggles notes too' : ''}</span>${n}</div>`;
  } else {
    const lbls = layerLabels(L);
    h += `${sec('flt')}<div class="row"><span class="rl">Filter · tap to show or hide</span>${lbls.map((l, k) => {
      const title = L.kind === 'intervals' ? intervalName(k) : 'Interval ' + pl(l);
      return `<button type="button" class="chip flt${L.hidden.includes(l) ? '' : ' on'}"${byIv() ? ` style="--c:${ivCol(l)}"` : ''} data-act="flt" data-i="${i}" data-v="${l}" title="${title}" aria-pressed="${!L.hidden.includes(l)}"><b>${pl(l)}</b><span>${pn(spell(rn, l))}</span></button>`;
    }).join('')}
      <button type="button" class="btn" data-act="fall" data-i="${i}">All</button>
      <button type="button" class="btn" data-act="froot" data-i="${i}">Root only</button></div></div>`;
    let info = `<span class="notes-line">${lbls.map(l => pn(spell(rn, l))).join('  ')}</span>`;
    if (L.kind === 'scale' && SCALES[L.type].arp) info += ` · the notes of <b>${pn(rootName(L.root, CHORDS[SCALES[L.type].chord].labels))}${CHORDS[SCALES[L.type].chord].sym}</b> played one at a time. Use Position for sweep and box shapes.`;
    if (L.kind === 'scale' && MODES.includes(L.type)) {
      const k = MODES.indexOf(L.type), ppc = mod(L.root - MODE_OFF[k]);
      info += ` · same notes as <b>${pn(rootName(ppc, SCALES.ionian.labels))} major</b>${k ? ` (mode ${k + 1})` : ''}`;
    }
    if (L.kind === 'chord') info += ` · ${CHORDS[L.type].name}, ${lbls.map(pl).join(' ')}`;
    if (L.kind === 'intervals') info = 'Every interval from the root. Turn on the ones you want to see.';
    h += `<div class="info">${info}</div>`;
    if (L.kind === 'scale' && GUIDE[L.type]) h += `<div class="row"><button type="button" class="btn" data-act="glearn" data-i="${i}">Learn this scale ▶</button></div>`;
    if (L.kind === 'scale' && L.type !== 'chromatic' && !L.pos) h += `<div class="row"><button type="button" class="btn" data-act="spphr" data-i="${i}">Hammer and pluck phrases ▶</button></div>`;
    if (L.kind === 'scale') { const fh = fitHtml(L, i); if (fh) h += sec('fit') + fold('fit', 'Chords in this scale', state.layers.filter(x => x.fit === L.id).map(x => layerTitle(x).replace(/<[^>]+>/g, '')).join(', '), fh, true, 'insec') + '</div>'; }
  }
  return h + '</div>';
}
function renderLayers(){
  return `<div class="toolbar2">
      ${addBtns()}
      <button type="button" class="btn tip" data-act="example">Example: G major 3rds &amp; 5ths + A roots &amp; ♭7s</button>
      <span class="info${state.layers.length >= 4 ? '' : ' tip'}">${state.layers.length >= 4 ? 'Four layers is the limit.' : byIv()
        ? (state.layers.some(L => L.visible && L.kind === 'chord' && L.pos) ? 'A white outline marks the notes of a chosen chord position. Other layers are smaller.' : 'Main layer dots are filled, overlay dots are hollow, and a white outline means more than one layer has that note.')
        : 'Where layers overlap, the first fills the dot and the second draws the ring.'}</span>
    </div>
    <div class="cards">${state.layers.map(layerCard).join('')}</div>
    <div class="toolbar2 add-end"${state.layers.length > 1 ? '' : ' hidden'}>${addBtns()}</div>`;
}
function addBtns(){
  const off = state.layers.length >= 4 ? ' disabled' : '';
  return `<button type="button" class="btn primary" data-act="addchord"${off}>+ Add chord</button><button type="button" class="btn primary" data-act="add"${off}>+ Add scale</button>`;
}
/* bring a just-added overlay's card into view, clear of the neck when that sticks to the top */
function showNewCard(){
  const c = $('.cards').lastElementChild; if (!c) return;
  // whichever is stuck to the top: the side menu's header, or the neck
  const top = $(landQ.matches ? '.side-head' : '.neck-wrap');
  c.style.scrollMarginTop = (getComputedStyle(top).position === 'sticky' ? top.offsetHeight + 8 : 8) + 'px';
  c.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}

/* ================= rendering: finder tab ================= */
function renderFinder(){
  const tun = TUNINGS[state.tuning].midi;
  const opts = `<label class="chk"><input type="checkbox" id="opt-ops" data-act="ops"${state.onePerString ? ' checked' : ''}> One note per string</label>
    <label class="chk"><input type="checkbox" id="opt-echo" data-act="echo"${state.echoes ? ' checked' : ''}> Outline the same notes elsewhere</label>`;
  if (!state.picks.length) {
    return `<div class="empty"><h3>Pick notes on the neck</h3>
      <p>Tap frets to build a shape. Possible chord names appear here as you add notes, with the lowest note used as the bass.</p>
      <div class="row"><button type="button" class="btn primary" data-act="pickex">Load an example shape</button></div>
      <div class="row">${opts}</div></div>`;
  }
  const picks = state.picks.map(p => Object.assign({}, p, {midi:tun[p.s] + p.f})).sort((a, b) => a.midi - b.midi);
  const pcs = picks.map(p => mod(p.midi)), bass = pcs[0];
  const {exact, near, sel} = readings(state.picks);
  const uniq = [...new Set(pcs)];
  const pickList = picks.map(p => `<span class="chip" title="String ${6 - p.s}, ${p.f ? 'fret ' + p.f : 'open'}">${pn(noteName(p.midi))}<small style="opacity:.6">${Math.floor(p.midi / 12) - 1}</small></span>`).join('');
  let main = '', candHtml = '';
  if (uniq.length === 1) {
    main = `<div class="big">${pn(noteName(bass))}</div><p class="info">One note. Add more to name a chord.</p>`;
  } else if (sel) {
    const others = exact.length - 1;
    main = `<span class="rl">${sel === exact[0] ? 'Best fit' : 'Your chosen reading'}${others ? ` · ${others} other name${others > 1 ? 's' : ''} below` : ''}</span>
      <div class="big">${sel.name}</div>
      <p class="info">${CHORDS[sel.type].name}${sel.tags.length ? ' (' + sel.tags.join(', ') + ')' : ''} · ${sel.pos}</p>
      <div class="row"><button type="button" class="btn primary" data-act="pinshape">Pin as ${sel.name}</button>
        <button type="button" class="btn" data-act="cand" data-r="${sel.root}" data-t="${sel.type}">Show every ${sel.name.split('/')[0]} on the neck</button></div>`;
    if (exact.length > 1) {
      const card = (c, k) => {
        const chord = CHORDS[c.type];
        const notes = c.labels.map(l => {
          const missing = c.rootless && l === '1';
          return `<span class="nt${missing ? ' miss' : ''}" style="--c:var(--i${semi(l)})"><b>${pn(spell(c.rn, l))}</b><i>${pl(l)}</i></span>`;
        }).join('');
        const badge = k === 0 ? 'Best fit' : c.rootless ? 'Rootless' : c.root !== bass ? 'Inversion' : 'Alternative';
        return `<div class="rd${c === sel ? ' on' : ''}">
          <button type="button" class="rd-main" data-act="read" data-n="${k}" aria-pressed="${c === sel}" aria-label="Read these notes as ${c.name}">
            <span class="badge">${badge}</span><b>${c.name}</b><small>${chord.name}${c.tags.length ? ' · ' + c.tags.join(', ') : ''}</small>
            <span class="why">${c.pos}</span><span class="nts">${notes}</span></button></div>`;
      };
      candHtml = `<div class="card cands-card"><div class="row" style="justify-content:space-between"><b>Candidate names</b>
          <span class="info">The same notes can name different chords. Tap one to read the neck that way.</span></div>
        <div class="rds">${exact.slice(0, 6).map(card).join('')}</div></div>`;
    }
  } else {
    main = `<div class="big" style="font-size:24px">No standard chord name</div><p class="info">These notes don't match a chord in the library as they are.</p>
      <div class="row"><button type="button" class="btn" data-act="pinshape">Pin this shape anyway</button></div>`;
  }
  if (uniq.length === 2) {
    const iv = mod(pcs.find(p => p !== bass) - bass);
    main += `<p class="info">Interval from the bass: <b>${INTERVAL_NAMES[iv]}</b> (${INTERVALS[iv].replace(/b/g, '♭')}).</p>`;
  }
  if (near.length && (!exact.length || uniq.length <= 3)) {
    main += `<span class="rl">Add one note to make</span><div class="cand">${near.map(c => `<button type="button" data-act="cand" data-r="${c.root}" data-t="${c.type}"><b>${c.name}</b><small>add ${pl(c.missing)} (${pn(spell(c.rn, c.missing))})</small></button>`).join('')}</div>`;
  }
  return `<div class="finder">
    <div class="card"><div class="row" style="justify-content:space-between"><b>Your notes, low to high</b>
      <span class="acts"><button type="button" class="btn" data-act="strum">Strum</button><button type="button" class="btn" data-act="clear">Clear</button></span></div>
      <div class="row">${pickList}</div>
      <div class="row"><button type="button" class="btn" data-act="pick2layer"${state.layers.length >= 4 ? ' disabled' : ''}>Add these notes as an overlay</button></div>
      <div class="row">${opts}</div></div>
    <div class="card" style="gap:8px">${main}</div>${candHtml}</div>`;
}

/* ================= rendering: circle tab ================= */
const MAJ_DISP = ['C','G','D','A','E','B','F♯','D♭','A♭','E♭','B♭','F'];
const MIN_DISP = ['Am','Em','Bm','F♯m','C♯m','G♯m','E♭m','B♭m','Fm','Cm','Gm','Dm'];
function keySig(i){
  const S = 'FCGDAEB', F = 'BEADGCF';
  if (i === 0) return 'No sharps or flats';
  if (i <= 5) return `${i} sharp${i > 1 ? 's' : ''}: ${S.slice(0, i).split('').map(x => x + '♯').join(' ')}`;
  if (i === 6) return '6 sharps (F♯) or 6 flats (G♭)';
  const n = 12 - i; return `${n} flat${n > 1 ? 's' : ''}: ${F.slice(0, n).split('').map(x => x + '♭').join(' ')}`;
}
function arc(r0, r1, a0, a1){
  const p = (r, a) => [(160 + r * Math.cos(a)).toFixed(2), (160 + r * Math.sin(a)).toFixed(2)];
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
}
let progCache = [];
function renderCircle(){
  const {i, minor, sevenths} = state.circle;
  const pinMode = !!state.circle.pin;
  const nums = {};
  const at = k => mod(i + k);
  if (!minor) { nums['o' + at(0)] = 'I'; nums['o' + at(-1)] = 'IV'; nums['o' + at(1)] = 'V'; nums['n' + at(0)] = 'vi'; nums['n' + at(-1)] = 'ii'; nums['n' + at(1)] = 'iii'; nums['n' + at(2)] = 'vii°'; }
  else { nums['n' + at(0)] = 'i'; nums['n' + at(-1)] = 'iv'; nums['n' + at(1)] = 'v'; nums['n' + at(2)] = 'ii°'; nums['o' + at(0)] = 'III'; nums['o' + at(-1)] = 'VI'; nums['o' + at(1)] = 'VII'; }
  let svg = '';
  for (let k = 0; k < 12; k++) {
    const a0 = (k * 30 - 105) * Math.PI / 180, a1 = (k * 30 - 75) * Math.PI / 180, am = (k * 30 - 90) * Math.PI / 180;
    const pos = (r, dy = 0) => `x="${(160 + r * Math.cos(am)).toFixed(1)}" y="${(160 + r * Math.sin(am) + dy).toFixed(1)}"`;
    for (const ring of ['o', 'n']) {
      const isKey = ring === (minor ? 'n' : 'o') && k === i;
      const num = nums[ring + k];
      const dimSeg = num && num.includes('°');
      const cls = ring + (isKey ? ' key' : dimSeg ? ' dim' : num ? ' dia' : '');
      const [r0, r1, rn] = ring === 'o' ? [110, 156, 133] : [70, 110, 90];
      const label = ring === 'o' ? MAJ_DISP[k] : MIN_DISP[k];
      const shown = dimSeg ? label.replace(/m$/, '°') : label;
      svg += `<path class="${cls}" d="${arc(r0, r1, a0, a1)}" data-act="ck" data-k="${k}" data-m="${ring === 'n' ? 1 : 0}" role="button" aria-label="${label}${ring === 'o' ? ' major' : ' minor'}"/>`;
      svg += `<text class="${ring === 'o' ? 'nmj' : 'nmn'}${isKey ? ' on' : ''}" ${pos(rn, num ? -5 : 0)}>${shown}</text>`;
      if (num) svg += `<text class="num${isKey ? ' on' : ''}" ${pos(rn, ring === 'o' ? 11 : 9)}>${num}</text>`;
    }
  }
  const kpc = minor ? mod(i * 7 + 9) : mod(i * 7);
  const sc = minor ? SCALES.aeolian : SCALES.ionian;
  const kn = rootName(kpc, sc.labels);
  svg += `<circle class="ctr" cx="160" cy="160" r="68"/><text class="ck" x="160" y="152">${pn(kn)}${minor ? 'm' : ''}</text><text class="cs" x="160" y="174">${minor ? 'minor' : 'major'} key</text>`;

  const TRI = minor ? ['min','dim','maj','min','min','maj','maj'] : ['maj','min','min','maj','maj','min','dim'];
  const SEV = minor ? ['m7','m7b5','maj7','m7','m7','maj7','7'] : ['maj7','m7','m7','maj7','7','m7','m7b5'];
  const NUM = minor ? ['i','ii°','III','iv','v','VI','VII'] : ['I','ii','iii','IV','V','vi','vii°'];
  const dia = sc.labels.map((l, d) => {
    const type = (sevenths ? SEV : TRI)[d];
    return {num:NUM[d], root:mod(kpc + semi(l)), name:spell(kn, l), type};
  });
  if (minor) dia.push({num:'V (harmonic)', root:mod(kpc + 7), name:spell(kn, '5'), type:sevenths ? '7' : 'maj'});
  const chordBtn = c => `<button type="button" class="chordbtn" data-act="cchord" data-r="${c.root}" data-t="${c.type}"><small>${c.num}</small><b>${pn(c.name)}${CHORDS[c.type].sym}</b></button>`;
  const PROGS = PROG_LIST[minor ? 'minor' : 'major'];
  const progStyle = state.circle.color !== false ? 'color' : sevenths ? 'sev' : 'tri';
  progCache = PROGS.map((p, n) => progressionChords(kpc, minor, n, progStyle).map(c => ({num:c.num, root:c.root, name:c.base, type:c.type})));
  // the rolled progression follows the key (it's stored as degrees); it sits after the list so Play / Pin all work the same way
  const roll = state.circle.roll && state.circle.roll.minor === minor ? state.circle.roll : null, spice = state.circle.spice || 'color', rollIdx = PROGS.length;
  if (roll) progCache[rollIdx] = roll.items.map(it => { const c = degChord(kpc, minor, it.d, it.t); return {num:c.num, root:c.root, name:c.base, type:c.type}; });
  const rel = minor ? {pc:mod(kpc + 3), t:'ionian', what:'Relative major'} : {pc:mod(kpc + 9), t:'aeolian', what:'Relative minor'};
  const scaleRows = [];
  const addS = (pc, t, sub) => scaleRows.push({pc, t, sub});
  if (!minor) {
    addS(kpc, 'ionian', 'The key itself');
    addS(rel.pc, rel.t, rel.what + ', same notes');
    addS(kpc, 'majPent', 'Five safe notes for melodies');
    addS(rel.pc, 'minPent', 'Works over the whole key');
    addS(rel.pc, 'blues', 'Minor pentatonic plus ♭5');
    [1, 2, 3, 4, 6].forEach(d => addS(mod(kpc + MODE_OFF[d]), MODES[d], 'Same notes, centred on ' + NUM[d]));
    addS(kpc, 'lydian', 'Brighter major, ♯4');
    addS(kpc, 'mixolydian', 'Bluesier major, ♭7');
  } else {
    addS(kpc, 'aeolian', 'The key itself');
    addS(kpc, 'harmMin', 'Raised 7th for a strong V–i');
    addS(kpc, 'melMin', 'Raised 6th and 7th');
    addS(kpc, 'minPent', 'Five safe notes for melodies');
    addS(kpc, 'blues', 'Minor pentatonic plus ♭5');
    addS(kpc, 'dorian', 'Brighter minor, raised 6th');
    addS(kpc, 'phrygian', 'Darker minor, ♭2');
    addS(rel.pc, rel.t, rel.what + ', same notes');
  }
  const keyPcs = sc.labels.map(l => mod(kpc + semi(l))), inKey = s => SCALES[s.t].labels.every(l => keyPcs.includes(mod(s.pc + semi(l))));
  const sclGroup = (title, rows) => rows.length ? `<span class="rl">${title}</span><div class="scl">${rows.map(s => {
    const S = SCALES[s.t];
    return `<button type="button" data-act="cscale" data-r="${s.pc}" data-t="${s.t}"><b>${pn(rootName(s.pc, S.labels))} ${S.short || scaleNameLc(S.name)}</b><small>${s.sub}</small></button>`;
  }).join('')}</div>` : '';
  const scaleHtml = sclGroup('All notes in the key', scaleRows.filter(inKey)) + sclGroup('Other colors: notes outside the key', scaleRows.filter(s => !inKey(s)));
  return `<div class="circle-wrap">
    <svg class="cof" viewBox="0 0 320 320" role="group" aria-label="Circle of fifths">${svg}</svg>
    <div class="kinfo">
      <div><h3>${pn(kn)} ${minor ? 'minor' : 'major'}</h3><div class="info">${keySig(i)} · ${minor ? 'relative major' : 'relative minor'} <b>${pn(rootName(rel.pc, SCALES[rel.t].labels))}${minor ? '' : 'm'}</b><span class="tip"> · tap any wedge to change key, tap a chord to put it on the neck</span></div></div>
      <div class="row">${dia.map(chordBtn).join('')}</div>
      ${fold('circ', 'Adjust', `${sevenths ? '7ths' : 'triads'} · tapping a chord ${pinMode ? 'pins it' : 'shows it'} · ${state.layers[0].pos ? 'one area of the neck' : 'whole neck'}`, `<div class="row"><span class="rl" style="width:auto;margin-right:8px">Diatonic chords</span>
        <div class="seg"><button type="button" data-act="c7" data-v="0" aria-pressed="${!sevenths}">Triads</button><button type="button" data-act="c7" data-v="1" aria-pressed="${sevenths}">7ths</button></div>
        <span class="rl" style="width:auto;margin:0 8px 0 12px">Tapping a chord</span>
        <div class="seg"><button type="button" data-act="cpin" data-v="0" aria-pressed="${!pinMode}">Shows it</button><button type="button" data-act="cpin" data-v="1" aria-pressed="${pinMode}">Pins it</button></div></div>
      <div class="row"><span class="rl" style="width:auto;margin-right:8px">Neck area</span>
        <div class="seg">${(() => {
          const M = state.layers[0], areas = [['whole','Whole neck'], [1.5,'Open'], [4.5,'Fret 3'], [6.5,'5'], [8.5,'7'], [10.5,'9'], [13.5,'12']];
          const on = !M.pos ? 'whole' : areas.slice(1).reduce((a, x) => Math.abs(x[0] - (M.anchor != null ? M.anchor : M.pos.f + 1.5)) < Math.abs(a[0] - (M.anchor != null ? M.anchor : M.pos.f + 1.5)) ? x : a)[0];
          return areas.map(([v, t]) => `<button type="button" data-act="carea" data-v="${v}" aria-pressed="${on === v}">${t}</button>`).join('');
        })()}</div>
        <span class="info tip">Chords and scales you tap stay in this area of the neck.</span></div>`)}
      ${fold('cscl', 'Suggested scales', `in the key, and other colors`, scaleHtml)}
      <div>${fold('cprog', 'Common progressions', progStyle === 'color' ? 'colorful' : 'plain', `<div class="row">
        <div class="seg"><button type="button" data-act="ccolor" data-v="0" aria-pressed="${progStyle !== 'color'}" title="Every chord a ${sevenths ? '7th' : 'triad'}, as set above">Plain</button><button type="button" data-act="ccolor" data-v="1" aria-pressed="${progStyle === 'color'}" title="Mixed qualities, the way each progression is usually played">Colorful</button></div>
        <span class="info tip">${progStyle === 'color' ? 'Mixed chord colors: add9s and maj7s, a dominant 7 pulling home, 9ths and 13ths for jazz.' : `All ${sevenths ? '7th chords' : 'triads'}, following the Diatonic chords setting.`}</span></div>
        ${PROGS.map(([name], p) => `<div class="prog${circOpen === p ? ' open' : ''}"><button type="button" class="prog-h" data-act="progopen" data-p="${p}" aria-expanded="${circOpen === p}"><span class="pn">${name}</span><span class="pc">${progCache[p].map(c => pn(c.name) + CHORDS[c.type].sym).join(' → ')}</span><i aria-hidden="true">${circOpen === p ? '▴' : '▾'}</i></button><div class="prog-b">${progCache[p].map(chordBtn).join('<span class="info">→</span>')}<button type="button" class="btn" data-act="prog" data-p="${p}" aria-label="Play ${name}">Play</button><button type="button" class="btn" data-act="pinprog" data-p="${p}" aria-label="Pin ${name}">Pin all</button><button type="button" class="btn" data-act="proglane" data-p="${p}" aria-label="Send ${name} to the Looper">→ Looper</button></div></div>`).join('')}`, true)}
        <div class="roll">
          <div class="row"><span class="rl" style="width:auto;margin-right:8px">Roll your own</span>
            <div class="seg" aria-label="How adventurous">${[['plain', 'Plain'], ['color', 'Colorful'], ['wild', 'Adventurous']].map(([v, t]) => `<button type="button" data-act="cspice" data-v="${v}" aria-pressed="${spice === v}">${t}</button>`).join('')}</div>
            <button type="button" class="btn primary" data-act="croll">🎲 ${roll ? 'Roll again' : 'Roll a progression'}</button></div>
          <span class="info tip">${spice === 'plain' ? `Diatonic ${sevenths ? '7ths' : 'triads'} only.` : spice === 'color' ? 'Every chord fits the key, each with its own color.' : 'Adds chords borrowed from outside the key and altered dominants that pull home.'} Four chords: home, away, tension, back home.</span>
          ${roll ? `<div class="prog"><span class="pn">Rolled · ${roll.spice === 'plain' ? 'plain' : roll.spice === 'wild' ? 'adventurous' : 'colorful'}</span>${progCache[rollIdx].map(chordBtn).join('<span class="info">→</span>')}<button type="button" class="btn" data-act="prog" data-p="${rollIdx}" aria-label="Play the rolled progression">Play</button><button type="button" class="btn" data-act="pinprog" data-p="${rollIdx}" aria-label="Pin the rolled progression">Pin all</button><button type="button" class="btn" data-act="proglane" data-p="${rollIdx}" aria-label="Send the rolled progression to the Looper">→ Looper</button></div>
            <span class="info tip">Like it? Send it to the Looper (Pinboard tab) to loop it with drums, or Pin all.</span>` : ''}
        </div></div>
    </div></div>`;
}

