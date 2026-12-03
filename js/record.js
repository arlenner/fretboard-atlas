/* Fretboard Atlas · Recording: a region of bars to loop or punch into, a take a pass when looping (pick the one that plays),
   an armed track's input on its meter, and hearing it through the track's effects.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

/* ---- the region: bars to loop, or to punch a recording into. T.reg = {a, b}, ticks on bar lines ---- */
const tbRegOf = T => T && T.reg && T.reg.b > T.reg.a ? T.reg : null;
const regBars = (T, R) => `bars ${R.a / (tbBar(T)) + 1}–${R.b / (tbBar(T))}`;
/* in the transport: the region (if there is one), Punch, and clearing it */
function regTransport(){
  const T = tbTab(), R = tbRegOf(T); if (!R) return '';
  return `<span class="tbreg" title="The region: ↻ loops it; Punch records only into it"><b>${regBars(T, R).replace('bars ', '')}</b><button type="button" class="chip${state.tabPunch ? ' sel' : ''}" data-act="tbpunch" aria-pressed="${!!state.tabPunch}" title="Record only into the region (the rest of the take is a run-up)">Punch</button><button type="button" class="ib" data-act="tbregx" aria-label="Clear the region">✕</button></span>`;
}
/* on the ruler and the lanes: where it is */
const regBand = (T, cls) => { const R = tbRegOf(T); return R ? `<b class="${cls}" style="left:${(R.a * TL_PX).toFixed(1)}px;width:${((R.b - R.a) * TL_PX).toFixed(1)}px" aria-hidden="true"></b>` : ''; };
/* drawn across the ruler: a bar at a time; a tap on the region takes it away, a tap elsewhere is a one-bar region */
let regDrag = null;
document.addEventListener('pointerdown', e => { const r = e.target.closest && e.target.closest('.tlbars'); if (!r || !tbTab()) return; const T = tbTab(), bt = tbBar(T), x = e.clientX - r.getBoundingClientRect().left, bar = Math.max(0, Math.floor(x / (bt * TL_PX)));
  regDrag = {el:r, bt, from:bar, to:bar, moved:false}; try { r.setPointerCapture(e.pointerId); } catch (x2) {} e.preventDefault(); });
document.addEventListener('pointermove', e => { const D = regDrag; if (!D) return; const bar = Math.max(0, Math.floor((e.clientX - D.el.getBoundingClientRect().left) / (D.bt * TL_PX))); if (bar !== D.to) { D.to = bar; D.moved = true;
  const lo = Math.min(D.from, D.to), hi = Math.max(D.from, D.to) + 1; let b = D.el.querySelector('.tlreg'); if (!b) { b = document.createElement('b'); b.className = 'tlreg'; D.el.appendChild(b); } b.style.left = (lo * D.bt * TL_PX) + 'px'; b.style.width = ((hi - lo) * D.bt * TL_PX) + 'px'; } });
document.addEventListener('pointerup', () => { const D = regDrag; regDrag = null; if (!D) return; const T = tbTab(); if (!T) return;
  const lo = Math.min(D.from, D.to), hi = Math.max(D.from, D.to) + 1, R = tbRegOf(T), inR = R && lo * D.bt >= R.a && hi * D.bt <= R.b;
  tbEditTab(X => { if (!D.moved && inR) delete X.reg; else X.reg = {a:lo * D.bt, b:hi * D.bt}; });
  if (tbp.on && !tbp.rec) tbStart(0); render(); });

/* ---- a recording onto a track, done: where it goes. Looping a region: a take for each pass, the last one playing (the
   others kept, to pick); punching: only the region's part. Earlier takes over the region join the stack. ---- */
function recMeta(R){ const T = tbTab(), G = tbRegOf(T); R.reg = (state.tabLoop || state.tabPunch) && G ? Object.assign({}, G) : null; R.loopRec = !!(state.tabLoop && R.reg); R.punch = !!(state.tabPunch && R.reg && !R.loopRec); R.passes = tbp.passes; }
function recClips(T, tr, R, meta, lat){
  const dur = (R.ms || 0) / 1000, song = meta.song || 'Take', from = tk => Tempo.sec(T, tk);      // (seconds between ticks: on the tempo map)
  if (R.loopRec && R.passes && R.passes.length) {
    const G = R.reg, len = from(G.b) - from(G.a), stack = Date.now();
    const cs = R.passes.map((p, i) => ({id:stack + i, take:meta.id, at:G.a, off:Math.max(0, p.base - R.recA + lat + from(G.a) - from(p.tk0)), len, name:`${song} · take ${i + 1}`, stack})).filter(c => c.off < dur - 0.25);
    stackJoin(tr, G, stack, cs); return cs; }
  if (R.punch) { const G = R.reg, off = Math.max(0, R.base - R.recA + lat + from(G.a) - from(R.tk0)), c = {id:Date.now(), take:meta.id, at:G.a, off, len:from(G.b) - from(G.a), name:song, stack:Date.now()}; stackJoin(tr, G, c.stack, [c]); return [c]; }
  return [{id:Date.now(), take:meta.id, at:R.tk0 || 0, off:Math.max(0, (R.base || 0) - (R.recA || 0) + lat), name:song}];
}
/* the new takes play (the last one); whatever was over the region before stays, as other takes in the same stack */
function stackJoin(tr, G, stack, cs){
  (tr.clips || []).forEach(c => { if (c.at < G.b && c.at >= G.a && !c.alt) { c.alt = true; c.stack = stack; } else if (c.stack && c.at >= G.a && c.at < G.b) c.stack = stack; });
  cs.forEach((c, i) => { if (i < cs.length - 1) c.alt = true; });
}
/* the takes of the clip picked (an audio track): choose the one that plays */
function stackHtml(T){
  const tr = T.track, c = tr && tbClipOf(T, tba.clip); if (!c || !c.stack) return '';
  const all = (tr.clips || []).filter(x => x.stack === c.stack).sort((x, y) => x.id - y.id); if (all.length < 2) return '';
  return `<div class="row nw"><span class="info">Takes here</span><div class="seg wrapseg" aria-label="Which take plays">${all.map((x, i) => `<button type="button" data-act="tbtake" data-v="${x.id}" aria-pressed="${!x.alt}" title="${esc(x.name || '')}">${i + 1}</button>`).join('')}</div></div>`;
}
function stackPick(id){ const T = tbDoc(), tr = T && T.track, c = tr && (tr.clips || []).find(x => x.id === id); if (!c || !c.stack) return;
  tbEditTab(() => { (tr.clips || []).forEach(x => { if (x.stack === c.stack) { if (x === c) delete x.alt; else x.alt = true; } }); }); tba.clip = id; if (tbp.on && !tbp.rec) tbStart(0); }

/* ---- arming: the track's input opens, its level on the track's meter; 🎧 hears it through the track's effects ---- */
let armIn = null;      // {T, id, stream, nodes, an, mon, chain}
async function armOpen(T, id){
  armClose(); const r = await openMic(); if (!r.stream) { toast(r.err || 'The input couldn’t be opened.'); return false; }
  const a = await audioForMic(r.stream), one = micSide(a, r.stream), an = a.createAnalyser(); an.fftSize = 512; one.node.connect(an);
  armIn = {tab:T.id, id, stream:r.stream, nodes:one.nodes, node:one.node, an, mon:false, chain:null}; armMeter(); return true;
}
function armClose(){ if (!armIn) return; const A = armIn; armIn = null; armMonOff(A); try { A.nodes.forEach(n => n.disconnect()); A.an.disconnect(); } catch (e) {} closeMic(A.stream); }
async function armToggle(id){
  const T = tbTab(); if (!T) return;
  if (armOf(T) === id) { tbArmed[T.id] = 0; armClose(); render(); return; }
  tbArmed[T.id] = id; render(); const ok = await armOpen(T, id); if (!ok) { tbArmed[T.id] = 0; } render();
}
/* hearing the input: through the armed track's own effects (a chain of its own, as a tapped note has) */
function armMon(on){
  const A = armIn, T = tbTab(); if (!A || !T) return; if (!on) { armMonOff(A); render(); return; }
  const L = tbMixGet(T, A.id), a = getAudio(); if (!L || !a) return; const S = {srcs:[], mix:{}, dr:0, au:0};
  dspLoad(a); A.chain = {S, inp:tbEngine(a, bus, S).out(L, T)}; A.node.connect(A.chain.inp); A.mon = true; render();
}
function armMonOff(A){ if (!A || !A.chain) { if (A) A.mon = false; return; } try { A.node.disconnect(A.chain.inp); mixKill(A.chain.S.mix); Object.values(A.chain.S.mix).forEach(m => { m.g.disconnect(); if (m.p) m.p.disconnect(); }); } catch (e) {} A.chain = null; A.mon = false; }
/* the armed track's meter: its input's level (while the tab isn't playing it) */
let armRaf = 0;
function armMeter(){
  cancelAnimationFrame(armRaf);
  const tick = () => { const A = armIn; if (!A) return; const el = document.querySelector(`.tlmeter[data-meter="${A.id}"] i`);
    if (el && !(tbp.on && tbp.mix && tbp.mix[A.id])) { const b = new Float32Array(A.an.fftSize); A.an.getFloatTimeDomainData(b); let pk = 0; for (let k = 0; k < b.length; k++) pk = Math.max(pk, Math.abs(b[k]));
      const db = pk > 0 ? 20 * Math.log10(pk) : -90, w = Math.max(0, Math.min(100, (db + 48) / 48 * 100)); A.hold = Math.max(w, (A.hold || 0) - 2.5); el.style.width = A.hold.toFixed(1) + '%'; el.classList.toggle('hot', pk > 0.89); el.classList.add('in'); }
    armRaf = requestAnimationFrame(tick); };
  armRaf = requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && armIn && !(typeof rec !== 'undefined' && rec)) { const T = tbTab(); if (T) tbArmed[T.id] = 0; armClose(); } });      // the input isn't kept open in the background
if (window.fretboardAtlas) window.fretboardAtlas.recording = {recClips, stackJoin, stackPick, tbRegOf, get armIn(){ return armIn; }};      // for the tests
