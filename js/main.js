/* Fretboard Atlas Â· The main redraw, and events.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= main render ================= */
let lastView = '';
function render(){
  // rebuilding the same screen must not move it: hold the panel's height meanwhile and put the scroll back
  const view = state.tab + '|' + (state.tab === 'practice' ? pgroup(state.ptab) : ''), hold = view === lastView; lastView = view;
  const mm = $('#menus'), y0 = window.scrollY, m0 = mm.scrollTop;
  if (hold) panel.style.minHeight = panel.offsetHeight + 'px';
  // the scale player stops when its layer no longer has a scale position to play (changed, cleared or removed)
  if (sp.on) { const pl = state.layers.find(x => x.id === sp.layerId); if (!pl || pl.kind !== 'scale' || !pl.pos) scalePlayStop(true); }
  if (tbp.on && state.tab !== 'tab' && !(rec && (rec.owned === 'tab' || rec.owned === 'track'))) tbStop(true);      // recording over it, it keeps playing      // a tab only plays while it's open
  document.body.classList.toggle('tabed', state.tab === 'tab');      // writing tab: a small phone gives the transport the room Focus took
  renderToolbar();
  renderBoard();
  renderPview();
  renderStrip();
  pvFollow();
  if (state.tab !== 'practice') state.lastSub[grpOf(state.tab)] = state.tab;
  const sc0 = hold ? [...panel.querySelectorAll('[id]')].filter(e => e.id !== 'tbsheet' && (e.scrollLeft || e.scrollTop)).map(e => [e.id, e.scrollLeft, e.scrollTop]) : [];      // and anything scrolled inside it (the step grid, the roll, the tracklist)
  panel.innerHTML = subNav() +(state.tab === 'finder' ? renderFinder() : state.tab === 'circle' ? renderCircle() : state.tab === 'pins' ? renderPins() : state.tab === 'tab' ? renderTab() : state.tab === 'practice' ? renderPractice() : renderLayers());
  sc0.forEach(([id, x, y]) => { const e = document.getElementById(id); if (e && panel.contains(e)) { e.scrollLeft = x; e.scrollTop = y; } });
  wamMount();      // a plugin's own controls, put back after the redraw
  { const r = panel.querySelector('.ptabs:not(.subtabs)'), b = r && r.querySelector('[aria-selected="true"]'); if (b && r.scrollWidth > r.clientWidth) r.scrollLeft = b.offsetLeft - r.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; }     // keep the open section in sight
  panel.querySelectorAll('.scfam').forEach(r => { const b = r.querySelector('[aria-pressed="true"]'); if (b && r.scrollWidth > r.clientWidth) r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; });      // and the scale family you're in

  if (state.tab === 'tab') { const sh = $('#tbsheet'); if (sh) tbSeeCol(sh, sh.querySelector('.tbc.cur')); }      // the cursor in sight
  if (!hold && state.tab === 'tab' && thumbQ.matches && !landQ.matches) setTimeout(tbScrollFit, 0);      // a phone: the editor sits right under the neck
  if (hold) { panel.style.minHeight = ''; if (mm.scrollTop !== m0) mm.scrollTop = m0; if (Math.abs(window.scrollY - y0) > 1 && !landQ.matches) scrollTo({top:y0, behavior:'instant'}); }
  tunerPaint();
  tickUI();
  save();
}
function setNeckHidden(h){ state.neckHidden = h; renderToolbar(); save(); if (!h) renderBoard(); }
/* sideways phone: the menus are a sidebar over the neck — closed, open (part of the neck still showing) or full screen */
function applySide(){
  const m = $('#menus'); if (!m) return;
  m.classList.toggle('open', side !== 'closed'); m.classList.toggle('full', side === 'full'); m.classList.toggle('lefty', !!state.lefty);
  const fb = $('#menusFull'); fb.setAttribute('aria-pressed', String(side === 'full')); fb.textContent = side === 'full' ? '⤡ Show the neck' : '⤢ Full screen';
  $('#menusOpen').setAttribute('aria-expanded', String(side !== 'closed'));
  if (landQ.matches) { m.inert = side === 'closed'; neck.inert = side === 'full'; } else { m.inert = false; neck.inert = false; }
  // open sidebar: room to scroll the neck out from under it. A left-handed neck's spare room is on the left,
  // so shift the scroll by the same amount to keep the neck where it was.
  const open = landQ.matches && side === 'open', lefty = !!state.lefty, bs = $('#boardScroll');
  const was = document.body.classList.contains('side-open') && document.body.classList.contains('side-lefty');
  document.body.classList.toggle('side-open', open); document.body.classList.toggle('side-lefty', lefty);
  const now = open && lefty;
  if (now !== was && bs) { const w = Math.min(440, innerWidth * 0.56); bs.scrollLeft = Math.max(0, bs.scrollLeft + (now ? w : -w)); }
}
let animT = null;
function setSide(v){
  const mm = $('#menus'); mm.classList.add('anim'); clearTimeout(animT); animT = setTimeout(() => mm.classList.remove('anim'), 320);
  side = v; applySide(); if (v !== 'closed') { const t = $('.menus .tabs [aria-selected="true"]'); if (t && landQ.matches) t.focus({preventScroll:true}); } else if (landQ.matches) $('#menusOpen').focus({preventScroll:true}); }
function revealNeck(){
  if (landQ.matches) { if (side === 'full') setSide('open'); neck.classList.remove('flash'); void neck.offsetWidth; neck.classList.add('flash'); return; }
  if (state.neckHidden) setNeckHidden(false);       // something was put on the neck: bring it back
  const r = neck.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) neck.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  neck.classList.remove('flash'); void neck.offsetWidth; neck.classList.add('flash');
}
function loadMain(kind, root, type, quiet){
  const L = state.layers[0];
  L.kind = kind; L.root = mod(root); L.type = type; L.hidden = []; L.visible = true;
  if (L.pos && L.pos.style == null && kind === 'scale') L.pos = {s:0, f:L.pos.f, style:'box'};
  adjustPos(L);
  state.tap = null;
  if (state.tab === 'finder') state.tab = 'layers';
  render(); if (!quiet) revealNeck();      // quiet: composing, so the page stays where it is
}
function nextColor(){ const used = state.layers.map(L => L.color); for (let c = 0; c < 4; c++) if (!used.includes(c)) return c; return 0; }

/* ================= events ================= */
$('#kit').addEventListener('click', e => { const g = e.target.closest('[data-dk]'); if (!g) return; const T = tbDoc(), k = +g.dataset.dk; if (!T || T.kind !== 'drums') { drumHit(k); return; } if (T.track && T.track.seq) { drumHit(k, 0, null, seqHit, kitCur()); return; } tbPut(k, 0, true); tbRender(); });
board.addEventListener('click', e => {
  const cell = e.target.closest('.cell'); if (!cell) return;
  const s = +cell.dataset.s, f = +cell.dataset.f;
  const tun = TUNINGS[state.tuning].midi, midi = tun[s] + f, pc = mod(midi);
  if (quiz) { quizTap(s, f); return; }
  if (state.tab === 'tab' && !pvOn()) { if (!tbDoc()) handleTab('tbnew', {dataset:{}}); tbPut(s, f, true); tbRender(); return; }     // writing tab: the note goes in at the cursor
  if (pvOn() || (guide && state.tab === 'practice') || (state.tab !== 'finder' && (followView() || loopShape()))) { pluck(midi); return; }     // practicing: tapping the neck only sounds the note
  if (Mastery.on()) { if (Mastery.tap(s, f)) { pluck(midi); render(); return; } toast(Mastery.tapText(s, f)); pluck(midi); return; }      // tapping out a scale drill; else the mastery map explains a fret
  if (heatOn) {     // the heatmap view explains a fret instead of changing the root
    const b = quizAgg(state.heatFam || 'all').cells.get(s + ':' + f);
    toast(b ? `${strOrd(s)} string, ${f ? 'fret ' + f : 'open'} · ${pn(noteName(pc))} · ${b.ok} of ${b.n} right${b.ms.length ? ` · avg ${(median(b.ms) / 1000).toFixed(1)} s` : ''}` : `${strOrd(s)} string, ${f ? 'fret ' + f : 'open'} · ${pn(noteName(pc))} · no answers here yet`);
    pluck(midi); return;
  }
  if (state.tab === 'finder') {
    state.readName = null;
    const idx = state.picks.findIndex(p => p.s === s && p.f === f);
    if (idx >= 0) state.picks.splice(idx, 1);
    else {
      if (state.onePerString) state.picks = state.picks.filter(p => p.s !== s);
      state.picks.push({s, f}); pluck(midi);
    }
  } else {
    state.pinView = null; state.compare = null;
    const L = state.layers[0];
    if (L.kind === 'notes') { const k = L.notes.indexOf(pc); if (k >= 0) L.notes.splice(k, 1); else L.notes.push(pc); }
    else if (L.kind === 'chord' && L.pos && pc === L.root && s <= 3) { L.pos = {s, f}; setAnchor(L); L.visible = true; }   // tap a root to move the focus there
    else if (isArp(L) && L.pos && s <= 2 && f <= 17 && pc === L.root) {   // arpeggio: tap a root to move the shape there
      // keep the way the hand sits if that shape exists from this string and fits on the neck, else the other one
      const opts = scalePositions(L).filter(p => p.s === s && p.f === f);
      const keep = opts.find(p => p.d === (L.pos.d || 1)) || opts[0];
      if (keep) { L.pos = {s, f, d:keep.d, style:L.pos.style}; setAnchor(L); L.visible = true; }
    }
    else if (L.kind === 'scale' && !isArp(L) && L.pos && s === 0 && f <= 14 && layerLabels(L).some(l => mod(L.root + semi(l)) === pc)) { L.pos = {s:0, f, style:L.pos.style}; setAnchor(L); L.visible = true; }
    else { L.root = pc; L.visible = true; adjustPos(L); }
    state.tap = {s, f}; pluck(midi);
  }
  render();
});

document.getElementById('modeSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.tab = b.dataset.mode === 'pick' ? 'finder' : (state.tab === 'finder' ? 'layers' : state.tab);
  render();
});
document.getElementById('labelSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.labelMode = b.dataset.label; render();
});
document.getElementById('colorSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.colorBy = b.dataset.color; render();
});
document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const g = b.dataset.grp, same = grpOf(state.tab) === g; state.tab = g === 'practice' ? 'practice' : state.lastSub[g]; render();
  // the bar is always in reach on a phone, so a new tab starts at its top; tapping the open one goes back up
  if (thumbQ.matches) { const w = $('.neck-wrap'), y = panel.getBoundingClientRect().top + scrollY - (getComputedStyle(w).position === 'sticky' ? w.offsetHeight : 0); if (same) scrollTo(0, 0); else if (scrollY > y) scrollTo(0, Math.max(0, y)); }
});
/* the recording input: which one, which side the guitar is on, how good */
$('#setMicIn').addEventListener('change', e => { state.micIn = e.target.value; save(); toast('Used from the next time the mic opens. Calibrate mic timing again for this input, so takes line up.'); });
$('#setMicCh').addEventListener('change', e => { state.micCh = e.target.value; save(); });
$('#setRecQ').addEventListener('change', e => { state.recQ = e.target.value; save(); });
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => micListFill());      // plugged in or out
micListFill();
gsndSel.addEventListener('change', () => { state.gsnd = gsndSel.value; save(); const v = state.gsnd; Promise.resolve(gsLoad(v)).then(() => strumMidis(TUNINGS[state.tuning].midi.map((m, s) => m + [0, 2, 2, 1, 0, 0][s]), .035, true)); render(); });      // an E chord, in the new sound
tuningSel.addEventListener('change', () => { state.tuning = tuningSel.value; state.tap = null; state.picks = state.picks.filter(p => p.s < nStr()); state.layers.forEach(adjustPos); gsLowLoad(); render(); });
$('#setPref').addEventListener('change', e => { state.pref = e.target.value; render(); });
$('#setExt').addEventListener('change', e => { state.extNames = e.target.value; render(); });
$('#setFlip').addEventListener('change', e => { state.flip = e.target.checked; render(); });
$('#setLefty').addEventListener('change', e => { state.lefty = e.target.checked; render(); });
$('#setNames').addEventListener('change', e => { state.allNames = e.target.checked; render(); });
function setSound(on){
  state.sound = on; blockedWarned = false;
  if (on) { unlockAudio(); pluck(57); }          // a test note (A3) so you know it works
  renderToolbar(); save();
  toast(on ? 'Sound on' : 'Sound off');
}
