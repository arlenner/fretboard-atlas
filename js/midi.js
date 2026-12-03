/* Fretboard Atlas · A MIDI keyboard (Web MIDI: Chrome, Edge, Firefox; not Safari) on keys tracks. What you play sounds
   through the open keys track (its sound or plugin, its pedals), held for as long as the key is down, with the sustain
   pedal. Stopped: notes go in at the cursor (a chord together; Move on steps the cursor on once every key is up).
   ● Rec on a keys track: the song plays from the cursor (count-in if it's on) and what you play is recorded into the
   clip, placed by when you heard it (the output delay taken off). Undo takes the whole recording back.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const midi = {acc:null, err:'', rec:false, sus:false, live:new Map(), held:new Map(), step:new Set(), took:0};
const midiOk = () => typeof navigator.requestMIDIAccess === 'function';
const midiIns = () => midi.acc ? [...midi.acc.inputs.values()].filter(i => i.state !== 'disconnected') : [];
async function midiConnect(quiet){
  if (!midiOk()) { midi.err = 'This browser has no MIDI. Safari doesn’t; Chrome or Edge do.'; if (!quiet) render(); return; }
  try {
    midi.acc = await navigator.requestMIDIAccess(); midi.err = '';
    const hook = () => midiIns().forEach(i => { i.onmidimessage = midiMsg; });
    hook(); midi.acc.onstatechange = () => { hook(); if (state.tab === 'tab') render(); };
    if (!state.midiOn) { state.midiOn = true; save(); }
    if (!quiet) toast(midiIns().length ? `MIDI: ${midiIns().map(i => i.name).join(', ')}` : 'MIDI is on. Plug in a keyboard (or switch it on) and it shows here.');
  } catch (e) { midi.acc = null; midi.err = 'MIDI wasn’t allowed. The browser’s site settings can allow it.'; state.midiOn = false; save(); }
  if (!quiet) render();
}
/* the keys track being written, if that's what's open */
const midiTrack = () => { const A = state.tab === 'tab' && tbDoc(); return A && A.kind === 'keys' ? A : null; };
/* the song's tick for an audio-clock time, while it plays (the pass that was playing then) */
function midiTick(t){
  if (!tbp.on || !tbp.spt) return null; const P = tbp.passes.filter(p => p.base <= t).pop();
  if (!P) return t > tbp.base - 6 * tbp.spt ? tbp.tk0 : null;      // a hair early, in the count-in: on the first beat
  return tbpTick(t);      // (on the tempo map)
}
function midiMsg(e){
  const d = e.data; if (!d || d.length < 2) return; const kind = d[0] & 0xf0, p = d[1], v = d.length > 2 ? d[2] : 0;
  const a = getAudio(); if (!a) return; if (a.state !== 'running') a.resume().catch(() => {});
  const lag = Math.max(0, (performance.now() - (e.timeStamp || performance.now())) / 1000), now = a.currentTime - lag;      // when it was played
  if (kind === 0x90 && v > 0) midiOn(p, v, now);
  else if (kind === 0x80 || (kind === 0x90 && v === 0)) midiOff(p, now);
  else if (kind === 0xb0 && p === 64) { midi.sus = v >= 64; if (!midi.sus) [...midi.live.keys()].forEach(k => { if (!midi.held.has(k)) midiRelease(k, a.currentTime); }); }      // the sustain pedal
}
function midiOn(p, vel, now){
  const A = midiTrack(); if (!A) return; const tr = A.track, a = getAudio();
  midiRelease(p, a.currentTime);      // the same key again: the last one stops
  const W = tr.url && wamI[tr.id];
  if (W && W.inst) { try { if (!W.dest) W.inst.audioNode.connect(tbTapDest()); W.inst.audioNode.scheduleEvents({type:'wam-midi', time:a.currentTime, data:{bytes:[0x90, p, vel]}}); } catch (x) {} midi.live.set(p, {wam:W}); }
  else { const g = a.createGain(), srcs = []; g.connect(tbTapDest()); keysVoice(a, g, tr.snd === 'syn' ? synPatch(tr) : tr.snd || 'piano', p, a.currentTime + 0.003, 30, vel, srcs); midi.live.set(p, {g, srcs}); }
  const tk = midi.rec ? midiTick(now - (a.outputLatency || 0) - mstLatS(tbTab())) : null;      // as heard: the speakers' delay, and the master's look-ahead, taken off
  midi.held.set(p, {vel, tk});
  if (!midi.rec && !tbp.on) midiStep(A, p, vel);
  keysPaintLive();
}
function midiOff(p, now){
  const h = midi.held.get(p); midi.held.delete(p);
  if (!midi.sus) midiRelease(p, getAudio().currentTime);
  if (h && h.tk != null && midi.rec) {
    const A = midiTrack(), a = getAudio(), e = midiTick(now - (a.outputLatency || 0) - mstLatS(tbTab()));
    if (A && e != null) { const o = A.track.at || 0, s = Math.max(0, Math.round(h.tk - o)), len = Math.max(3, Math.round(e - h.tk));
      const ns = A.track.notes = A.track.notes || []; ns.push([s, len, p, h.vel]); ns.sort((x, y) => x[0] - y[0] || x[2] - y[2]); midi.took++; midiDraw(); }
  }
  if (!midi.held.size && midi.step.size) { if (state.keysStep) kst.at += state.keysLen || 24; midi.step.clear(); render(); }
  keysPaintLive();
}
/* a key let go (or the pedal up): its sound fades as a key's would */
function midiRelease(p, t){
  const L = midi.live.get(p); if (!L) return; midi.live.delete(p);
  if (L.wam) { try { L.wam.inst.audioNode.scheduleEvents({type:'wam-midi', time:t, data:{bytes:[0x80, p, 0]}}); } catch (x) {} return; }
  try { L.g.gain.setTargetAtTime(0, t, 0.08); L.srcs.forEach(s => { try { s.stop(t + 0.6); } catch (x) {} }); setTimeout(() => { try { L.g.disconnect(); } catch (x) {} }, 900); } catch (x) {}
}
/* stopped: the note in at the cursor (the keys held together make a chord there) */
function midiStep(A, p, vel){
  const tr = A.track, ns = tr.notes = tr.notes || [], len = state.keysLen || 24;
  if (ns.some(n => n[2] === p && n[0] === kst.at)) return;
  tbEditTab(() => { ns.push([kst.at, len, p, vel]); ns.sort((x, y) => x[0] - y[0] || x[2] - y[2]); });
  midi.step.add(p); kst.sel = ns.findIndex(n => n[2] === p && n[0] === kst.at);
  if (p < kst.lo || p >= kst.lo + 24) kst.lo = Math.max(0, Math.min(103, 12 * Math.floor(p / 12) - 5));
  render();
}
/* the keys held, lit on the keyboard up top */
function keysPaintLive(){
  const box = document.getElementById('pkeys'); if (!box) return;
  box.querySelectorAll('.pk.midi').forEach(x => x.classList.remove('midi'));
  midi.held.forEach((h, p) => { const x = box.querySelector(`[data-pk="${p}"]`); if (x) x.classList.add('midi'); });
}
let midiDrawQ = 0; function midiDraw(){ if (midiDrawQ) return; midiDrawQ = requestAnimationFrame(() => { midiDrawQ = 0; render(); }); }
/* ● Rec on a keys track */
function midiRecStart(){
  const T = tbTab(), A = midiTrack(); if (!T || !A) return;
  if (!midiIns().length) { toast('Connect a MIDI keyboard first (under the keys).'); return; }
  tbUndo.push(JSON.stringify(T)); if (tbUndo.length > 200) tbUndo.shift(); tbRedo = [];      // the whole recording: one undo
  midi.took = 0; midi.rec = true;
  tbStart(0, {tick:(A.track.at || 0) + (kst.at || 0), rec:true});
  if (!tbp.on) { midi.rec = false; return; }
  toast(state.tabCount ? 'Recording after a bar of count-in. Space or ■ stops.' : 'Recording. Space or ■ stops.'); render();
}
/* when the song stops: notes still held end there */
function midiRecEnd(){
  if (!midi.rec) return; const a = getAudio();
  if (a) [...midi.held.keys()].forEach(p => midiOff(p, a.currentTime));      // (while it still counts as recording)
  midi.rec = false;
  storeTabs(); toast(midi.took ? `${midi.took} note${midi.took > 1 ? 's' : ''} recorded. Feel › Quantize tightens them; ⌘Z takes them all back.` : 'Nothing recorded.');
}
/* under the keys: connect, what's connected, what it does */
function midiHtml(){
  const ins = midiIns();
  const what = !midiOk() ? '<span class="info">This browser has no MIDI (Safari doesn’t). Open the app in Chrome or Edge to play a MIDI keyboard.</span>'
    : !midi.acc ? `<button type="button" class="btn" data-act="tbmidion">🎹 Connect a MIDI keyboard</button>${midi.err ? `<span class="info warn">${esc(midi.err)}</span>` : ''}`
    : ins.length ? `<span class="midichip">🎹 ${ins.map(i => esc(i.name)).join(', ')}</span><span class="info">Play it to hear this track. Stopped: notes go in at the cursor. ● Rec records what you play.</span>`
    : '<span class="info">MIDI is on, no keyboard found: plug one in or switch it on.</span>';
  return `<div class="row midirow">${what}</div>`;
}
if (window.fretboardAtlas) window.fretboardAtlas.midi = {midi, midiMsg, midiRecStart, midiRecEnd, midiTick};
if (state.midiOn && midiOk()) setTimeout(() => midiConnect(true), 0);      // allowed before: on again (the browser remembers)
