/* Fretboard Atlas · Selecting columns of the guitar / drum tab sheet by hand, to copy, cut, delete or paste them:
   with a mouse, press on a column and drag across the rest; with a finger, double-tap and keep it down, then slide
   (one finger still scrolls the sheet, and a double-tap alone selects that one column). Near an edge the sheet scrolls
   along. What's selected is tab.js's tbSel (from where it started) to the cursor (tbc.c), the same as Select, shift
   and the arrows; the bar with Copy, Cut and Delete then shows under the sheet.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const SheetSel = (() => {
const TAP = 350, NEAR = 32, EDGE = 32;      // a double-tap: the second within 350 ms, near the first
let drag = null, last = null, eat = 0;      // drag: {a, x, y, moved}; last: the tap before (a finger); eat: swallow clicks until then (the end of a drag isn't a tap)
const sheetDoc = () => { const T = tbDoc(); return T && T.kind !== 'audio' && T.kind !== 'keys' && !(T.track && T.track.seq) ? T : null; };
/* the column at a point: the sheet's middle at that x (a finger can stray above or below it) */
function colAt(x){
  const sh = $('#tbsheet'); if (!sh) return null; const R = sh.getBoundingClientRect(), y = R.top + R.height * 0.6;
  const el = document.elementFromPoint(Math.max(R.left + 2, Math.min(R.right - 2, x)), y), c = el && el.closest && el.closest('#tbsheet .tbc');
  return c ? +c.dataset.c : null;
}
/* while dragging, only the marks change (no redraw under the finger) */
function paint(){
  const T = tbDoc(), sh = $('#tbsheet'); if (!T || !sh) return; const rg = tbRange(T);
  sh.querySelectorAll('.tbc').forEach(e => { const k = +e.dataset.c; e.classList.toggle('sel', !!rg && k >= rg[0] && k <= rg[1]); e.classList.toggle('cur', k === tbc.c); });
}
function begin(k, x, y){ const T = sheetDoc(); if (!T || !T.cols.length || k == null) return false; drag = {a:Math.min(k, T.cols.length - 1), x, y, moved:false}; return true; }
function move(x, y){
  const d = drag; if (!d) return; if (!d.moved && Math.hypot(x - d.x, y - d.y) < 6) return;
  const T = tbDoc(), sh = $('#tbsheet'); if (!T || !sh) return;
  if (!d.moved) { d.moved = true; tbSel = {a:d.a}; tbNum = null; }
  const R = sh.getBoundingClientRect(); if (x < R.left + EDGE) sh.scrollLeft -= 18; else if (x > R.right - EDGE) sh.scrollLeft += 18;      // to columns out of sight
  const k = colAt(x); if (k != null) tbc.c = Math.min(k, T.cols.length);
  paint();
}
function end(tap){
  const d = drag; drag = null; if (!d) return;
  if (d.moved) eat = Date.now() + 400;
  else if (tap) { tbSel = {a:d.a}; tbc.c = d.a; tbNum = null; }      // a double-tap: that column
  else return;      // a mouse press that didn't move: an ordinary click
  render(); const sh = $('#tbsheet'); if (sh) sh.focus({preventScroll:true});
}
const onCol = e => sheetDoc() && e.target && e.target.closest && e.target.closest('#tbsheet .tbc');
// a mouse (or a pen held like one)
document.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0 || e.shiftKey || !onCol(e)) return; begin(colAt(e.clientX), e.clientX, e.clientY); });
document.addEventListener('pointermove', e => { if (drag && e.pointerType === 'mouse') { move(e.clientX, e.clientY); if (drag && drag.moved) { e.preventDefault(); try { getSelection().removeAllRanges(); } catch (x) {} } } });
document.addEventListener('pointerup', e => { if (drag && e.pointerType === 'mouse') end(false); });
// a finger: double-tap and hold, then slide
document.addEventListener('touchstart', e => {
  if (e.touches.length !== 1) { if (drag) { drag = null; render(); } last = null; return; }
  const t = e.touches[0], now = Date.now(); if (!onCol(e)) { last = null; return; }
  if (last && now - last.t < TAP && Math.hypot(t.clientX - last.x, t.clientY - last.y) < NEAR) { last = null; if (begin(colAt(t.clientX), t.clientX, t.clientY)) e.preventDefault(); return; }      // (no zoom, no scroll, no click)
  last = {t:now, x:t.clientX, y:t.clientY};
}, {passive:false});
document.addEventListener('touchmove', e => { if (!drag) return; e.preventDefault(); const t = e.touches[0]; if (t) move(t.clientX, t.clientY); }, {passive:false});
document.addEventListener('touchend', e => { if (!drag) return; e.preventDefault(); end(true); }, {passive:false});
document.addEventListener('touchcancel', () => { if (drag) { drag = null; render(); } });
document.addEventListener('click', e => { if (Date.now() < eat && e.target && e.target.closest && e.target.closest('#tbsheet')) { e.stopPropagation(); e.preventDefault(); } }, true);
return {colAt, get dragging(){ return !!drag; }};
})();
if (window.fretboardAtlas) window.fretboardAtlas.sheetSel = SheetSel;
