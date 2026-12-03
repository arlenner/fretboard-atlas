/* Fretboard Atlas · Studio keyboard shortcuts: play, record, split, duplicate, nudge, tracks, mute and solo, loop, click,
   undo, and a list of them all (?). Only in the studio, never while typing in a field; on the guitar or drum tab sheet,
   its own keys (fret numbers, techniques, durations) come first.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const KB_LIST = [
  ['Space', 'Play / stop'], ['R', 'Record / stop'], ['S', 'Split the clip at the cursor'], ['⌘D', 'Duplicate the clip, right after it'],
  ['← →', 'Nudge the clip a beat (⇧ a bar, ⌥ a 16th)'], ['↑ ↓', 'The track above / below'], ['⌫', 'Delete the clip'], ['Esc', 'No clip picked'],
  ['M', 'Mute the track'], ['⇧S', 'Solo the track'], ['L', 'Loop on / off'], ['K', 'Click on / off'],
  [', .', 'Cursor back / on a bar'], ['Home', 'Cursor to the start'], ['[ ]', 'The section before / after'], ['⌘Z', 'Undo'], ['⇧⌘Z', 'Redo'], ['?', 'This list']
];
const kbStudio = () => state.tab === 'tab' && !!tbTab() && !(typeof pvOn === 'function' && pvOn());
const kbTyping = el => !!(el && el.closest && el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
const kbAct = (act, v) => handleTab(act, {dataset:{v:v == null ? '' : String(v)}});
/* the clip being worked on: an audio track's picked take, or the note clip being written */
function kbClip(){
  const T = tbTab(), A = tbDoc(); if (!T || !A) return null;
  if (A.kind === 'audio') return tbClipOf(A, tba.clip);
  if (tbNoPick) return null;
  const tr = tbTrack(T); return tbClipCur(T, tr ? tr.id : 0);
}
function kbNudge(dtk){
  const T = tbTab(), c = kbClip(); if (!c) { toast('Pick a clip to move first.'); return; }
  const at = Math.max(0, (c.at || 0) + dtk); if (at === (c.at || 0)) return;
  tbEditTab(() => { c.at = at; }); tbVw = null;
  toast(`Moved to ${arrPos(at)}${at % TQ ? ' (off the beat)' : ''}`); tbRender();
}
/* the cursor, in whichever editor is open, to a tick in the song */
function kbCursor(tick){
  const A = tbDoc(); if (!A) return; tick = Math.max(0, tick);
  if (A.kind === 'audio') tba.at = tick;
  else if (A.kind === 'keys') kst.at = Math.max(0, tick - (A.track.at || 0));
  else { const off = A.track ? A.track.at || 0 : A.gat || 0, st = tbStarts(A), k = st.findIndex(x => x + off >= tick); tbc.c = k < 0 ? A.cols.length : Math.min(k, A.cols.length); tbSel = null; }
  tbRender();
}
function kbTrack(d){
  const T = tbTab(), ls = tbOrder(T, tbLanes(T)), cur = (tbTrack(T) || {id:0}).id, k = ls.findIndex(L => L.id === cur), to = ls[Math.max(0, Math.min(ls.length - 1, k + d))];
  if (to && to.id !== cur) kbAct('tbtrack', to.id);
}
function kbDelete(){
  const A = tbDoc(); if (!A) return;
  if (A.kind === 'audio') { if (!tba.clip) return; kbAct('tbclipdel'); toast('Clip deleted. ⌘Z brings it back.'); return; }
  if (tbNoPick) return;
  const T = tbTab(), tr = tbTrack(T); if (tbClipsOf(T, tr ? tr.id : 0).length < 2) { toast('That’s the track’s only clip.'); return; }
  tbClipAct('tbnclipdel'); tbClipAct('tbnclipdel'); toast('Clip deleted. ⌘Z brings it back.'); tbRender();      // (the button asks twice; a key press is meant)
}
function kbDuplicate(){
  const A = tbDoc(); if (!A) return;
  if (A.kind === 'audio') { if (!tba.clip) { toast('Pick a take to duplicate first.'); return; } kbAct('tbacopy'); return; }
  if (tbNoPick) { toast('Pick a clip to duplicate first.'); return; }
  tbClipAct('tbnclipdup'); tbRender();
}
/* the list, over the page (Esc or a tap closes it) */
function kbHelp(on){
  let el = document.getElementById('kbHelp');
  if (on === false || (on === undefined && el)) { if (el) el.remove(); return; }
  if (el) return;
  el = document.createElement('div'); el.id = 'kbHelp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Studio keyboard shortcuts');
  el.innerHTML = `<div class="kbbox"><div class="row" style="justify-content:space-between"><b>Studio keys</b><button type="button" class="ib" data-kbclose aria-label="Close">✕</button></div>
    <dl>${KB_LIST.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl>
    <small class="info">⌘ is Ctrl on Windows. Not while typing in a box; on the tab sheet its own keys come first.</small></div>`;
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-kbclose]')) kbHelp(false); });
  document.body.appendChild(el); const x = el.querySelector('[data-kbclose]'); if (x) x.focus();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('kbHelp')) { kbHelp(false); e.preventDefault(); return; }
  if (e.defaultPrevented || e.isComposing || !kbStudio() || kbTyping(e.target)) return;
  const A = tbDoc(), T = tbTab(), cmd = e.metaKey || e.ctrlKey, k = e.key, lk = k.length === 1 ? k.toLowerCase() : k;
  // the guitar / drum tab sheet has keys of its own: only what it doesn't use gets through
  const sheet = e.target && e.target.id === 'tbsheet' && A && A.kind !== 'audio' && A.kind !== 'keys' && !(A.track && A.track.seq);
  if (sheet && !(cmd && lk === 'd') && k !== '?' && k !== 'Escape') return;
  if (e.target && e.target.id === 'tbsheet' && (k === ' ' || (cmd && /^[zy]$/.test(lk)))) return;      // its own play and undo
  const onBtn = e.target && e.target.closest && e.target.closest('button, a, [role="button"], [data-act]');
  const go = fn => { e.preventDefault(); fn(); };
  if (k === 'Escape' && !cmd) { if (tbUnpick()) go(() => { toast('No clip picked. Play plays the whole song.'); render(); }); return; }      // (the sheet's own Esc, clearing a selection, comes first)
  if (cmd && !e.altKey) {
    if (lk === 'd') return go(kbDuplicate);
    if (lk === 'z') return go(() => kbAct(e.shiftKey ? 'tbredo' : 'tbundo'));
    if (lk === 'y') return go(() => kbAct('tbredo'));
    return;
  }
  if (e.repeat && !/^Arrow/.test(k)) return;
  const bt = tbBar(T), step = e.shiftKey ? bt : e.altKey ? TQ / 4 : tbBeatT(T);
  switch (k) {
    case ' ': return go(() => kbAct('tbplay'));
    case 'ArrowLeft': return go(() => kbNudge(-step));
    case 'ArrowRight': return go(() => kbNudge(step));
    case 'ArrowUp': return go(() => kbTrack(-1));
    case 'ArrowDown': return go(() => kbTrack(1));
    case 'Delete': case 'Backspace': return go(kbDelete);
    case 'Home': return go(() => kbCursor(0));
    case '[': return go(() => Sections.jump(-1));
    case ']': return go(() => Sections.jump(1));
    case ',': return go(() => kbCursor(Math.floor((tbPosTick() - 1) / bt) * bt));
    case '.': return go(() => kbCursor(Math.floor(tbPosTick() / bt + 1) * bt));
    case '?': return go(() => kbHelp());
  }
  if (e.altKey || onBtn && k === 'Enter') return;
  switch (lk) {
    case 'r': return go(() => kbAct('tbrec'));
    case 's': return go(() => e.shiftKey ? kbAct('tbsolotrack') : kbAct('tbcsplit'));
    case 'm': return go(() => kbAct('tbmutetrack'));
    case 'l': return go(() => kbAct('tbloop'));
    case 'k': return go(() => kbAct('tbclick'));
  }
});
document.addEventListener('keyup', e => { if (e.key === ' ' && kbStudio() && !kbTyping(e.target) && !(e.target && e.target.id === 'tbsheet')) e.preventDefault(); });      // not also the focused button
if (window.fretboardAtlas) window.fretboardAtlas.kb = {KB_LIST, kbHelp};
