/* Fretboard Atlas · The mixer and the effects: a lane's mixer settings (tbMixGet / tbMixSet, the Master as lane -1), the
   Mixer fold and its live sliders, the Effects fold (the pedalboard, each pedal's settings, envelopes drawn and bent).
   Moved out of tab.js. One of the app's scripts, loaded in order by index.html right after engine.js; they share one
   scope (see js/README.md). */
"use strict";

/* a lane's mixer settings, read and written the same way for the tab's own guitar and the other tracks */
function tbMixGet(T, id){ if (id === -1) return tbMst(T); const L = tbLanes(T).find(x => x.id === id); return L || null; }
/* the master, as a lane of its own (id -1): its effects (a limiter, to start), envelopes and fader. Not played as a track:
   every track goes through it. */
function tbMst(T){ return {id:-1, kind:'master', name:'Master', vol:T.mvol == null ? 1 : T.mvol, pan:0, mute:false, solo:false, fx:T.mfx || MST_FX, env:T.menv, clips:[], cols:[]}; }
function tbMixSet(T, id, k, v){
  if (id === -2 || id === -3) { const R = Sends.settings(T); R[id === -2 ? 'r' : 'd'].vol = v; T.ret = retClean(R); if (!T.ret) delete T.ret; return; }      // a shared return's level
  if (k === 'sr' || k === 'sd') { const key = k === 'sr' ? 'r' : 'd', tr = id ? (T.tracks || []).find(x => x.id === id) : null; if (id && !tr) return; const s = Object.assign({}, id ? tr.sends : T.gsends); s[key] = v; const c = sendsClean(s);
    if (id) { if (c) tr.sends = c; else delete tr.sends; } else { if (c) T.gsends = c; else delete T.gsends; } return; }
  if (id === -1) { if (k === 'vol') { if (v === 1) delete T.mvol; else T.mvol = v; } return; }
  if (!id) { const key = {mute:'gmute', solo:'gsolo', vol:'gvol', pan:'gpan'}[k]; if (v === false || (k === 'vol' && v === 1) || (k === 'pan' && v === 0)) delete T[key]; else T[key] = v; return; }
  const tr = (T.tracks || []).find(x => x.id === id); if (!tr) return;
  if (v === false || (k === 'vol' && v === 1) || (k === 'pan' && v === 0)) delete tr[k]; else tr[k] = v;
}
/* the mixer: a row a track, with its name, mute, solo, volume and pan. The sliders change a playing tab as you move them. */
function tbMixHtml(T){
  const rows = tbOrder(T, tbLanes(T)).map(L => `<div class="row nw mixrow"><input class="task-in trname" type="text" maxlength="30" data-tr="${L.id}" aria-label="Track name" value="${esc(L.name)}"${L.id ? '' : ' disabled title="The tab’s own guitar track"'}>
    <button type="button" class="ib${L.mute ? ' sel' : ''}" data-act="tbmixmute" data-v="${L.id}" aria-pressed="${L.mute}" aria-label="Mute ${esc(L.name)}">M</button><button type="button" class="ib${L.solo ? ' sel' : ''}" data-act="tbmixsolo" data-v="${L.id}" aria-pressed="${L.solo}" aria-label="Solo ${esc(L.name)}">S</button>
    <label class="mixs"><small>Vol</small><input type="range" min="0" max="150" step="1" value="${Math.round(L.vol * 100)}" data-mix="${L.id}" data-p="vol" aria-label="${esc(L.name)} volume"></label>
    <label class="mixs"><small>Pan</small><input type="range" min="-100" max="100" step="1" value="${Math.round(L.pan * 100)}" data-mix="${L.id}" data-p="pan" aria-label="${esc(L.name)} pan, left to right"></label>
    ${L.kind === 'master' ? '' : ['r', 'd'].map(k => `<label class="mixs mixsend"><small>${k === 'r' ? 'Rev' : 'Dly'}</small><input type="range" min="0" max="100" step="1" value="${Math.round(((L.sends || {})[k] || 0) * 100)}" data-mix="${L.id}" data-p="s${k}" aria-label="${esc(L.name)} send to the shared ${k === 'r' ? 'reverb' : 'delay'}"></label>`).join('')}</div>`).join('');
  const M = tbMst(T), mrow = `<div class="row nw mixrow mixmst"><b class="mixmn">Master</b><button type="button" class="btn${mstOn ? ' sel' : ''}" data-act="tbmst" data-v="${mstOn ? 0 : 1}" aria-pressed="${mstOn}" title="The Master’s effects and envelopes">${esc(fxOf(M).chain.filter(P => P.on).map(fxName).join(', ') || 'Effects')}</button>
    <label class="mixs"><small>Vol</small><input type="range" min="0" max="150" step="1" value="${Math.round(M.vol * 100)}" data-mix="-1" data-p="vol" aria-label="Master volume"></label></div>`;
  return fold('tbmix', 'Mixer', `${tbLanes(T).length} track${tbLanes(T).length === 1 ? '' : 's'}`, rows + mrow + Groups.html(T) + Sends.html(T) + '<span class="hint tip">Volume, pan and the Rev and Dly sends change while it plays. A double tap on a slider puts it back in the middle. Every track goes through the Master: its limiter keeps the song from clipping (tap it for its settings).</span>');
}
/* beats to start from: one bar at the cursor, built a beat at a time so it fits any number of beats */
/* moving the mixer's sliders: saved, and heard at once if the tab is playing */
function tbMixLive(){ const T = tbTab(); if (!T || !tbp.mix) return; tbLanes(T).concat([tbMst(T)]).forEach(L => { const m = tbp.mix[L.id]; if (!m) return; m.g.gain.value = L.vol * Groups.vol(T, L); if (m.p) m.p.pan.value = L.pan; }); Sends.live(T, tbp.mix); }
document.addEventListener('input', e => { const el = e.target; if (!el.dataset || el.dataset.mix == null) return; const T = tbTab(); if (!T) return; tbMixSet(T, +el.dataset.mix, el.dataset.p, +el.value / 100); tbMixLive(); storeTabs(); });
document.addEventListener('dblclick', e => { const el = e.target; if (!el.dataset || el.dataset.mix == null) return; el.value = el.dataset.p === 'vol' ? 100 : 0; el.dispatchEvent(new Event('input', {bubbles:true})); });
document.addEventListener('change', e => { const el = e.target; if (!el.classList || !el.classList.contains('trname')) return; const T = tbTab(), tr = T && (T.tracks || []).find(x => x.id === +el.dataset.tr); if (!tr) return; tr.name = el.value.trim().slice(0, 30) || tr.name; storeTabs(); render(); });
/* ---- the Effects fold: the track being written. Sliders change a playing tab at once; switching an effect on or off
   starts it again. Envelopes: pick what to shape, then tap the strip to add a point (drag to move, double tap to remove). ---- */
let fxEnv = 'vol', fxPt = -1;      // the envelope being drawn, and its point picked
const fxLane = () => { const T = tbTab(); return T && (mstOn ? tbMst(T) : tbMixGet(T, (tbTrack(T) || {id:0}).id)); };
function fxGet(T, id){ return id ? ((T.tracks || []).find(x => x.id === id) || {}) : null; }
function fxStore(T, id, fx, env){
  if (id === -1) { if (fx !== undefined) T.mfx = fxClean(fx) || {chain:[]}; if (env !== undefined) { const c = envClean(env); if (c) T.menv = c; else delete T.menv; } return; }
  const tr = id ? (T.tracks || []).find(x => x.id === id) : null;
  if (fx !== undefined) { const c = fxClean(fx); if (id) { if (c) tr.fx = c; else delete tr.fx; } else { if (c) T.gfx = c; else delete T.gfx; } }
  if (env !== undefined) { const c = envClean(env); if (id) { if (c) tr.env = c; else delete tr.env; } else { if (c) T.genv = c; else delete T.genv; } }
}
/* a slider's value to the effect's, and back: frequencies on a log scale */
const FX_UI = {
  filter:['Filter', [['f', 'Cutoff', 20, 20000, 'log', v => v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz'], ['q', 'Resonance', 0.1, 20, 'log', v => v.toFixed(1)]]],
  eq:['EQ', [['lo', 'Low', -18, 18, 'lin', v => (v > 0 ? '+' : '') + v.toFixed(0) + ' dB'], ['mid', 'Mid', -18, 18, 'lin', v => (v > 0 ? '+' : '') + v.toFixed(0) + ' dB'], ['hi', 'High', -18, 18, 'lin', v => (v > 0 ? '+' : '') + v.toFixed(0) + ' dB']]],
  drive:['Drive', [['amt', 'Amount', 0, 1, 'lin', v => Math.round(v * 100) + '%']]],
  comp:['Compressor', [['th', 'Threshold', -60, 0, 'lin', v => v.toFixed(0) + ' dB'], ['ratio', 'Ratio', 1, 20, 'log', v => v.toFixed(1) + ':1']]],
  delay:['Delay', [['fb', 'Repeats', 0, 0.9, 'lin', v => Math.round(v * 100) + '%'], ['mix', 'Amount', 0, 1, 'lin', v => Math.round(v * 100) + '%']]],
  reverb:['Reverb', [['size', 'Size', 0.3, 8, 'log', v => v.toFixed(1) + ' s'], ['mix', 'Amount', 0, 1, 'lin', v => Math.round(v * 100) + '%']]],
  lim:['Limiter', [['gain', 'Louder by', 0, 18, 'lin', v => '+' + v.toFixed(1) + ' dB'], ['ceil', 'Ceiling', -6, 0, 'lin', v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB'], ['rel', 'Release', 0.01, 1, 'log', v => Math.round(v * 1000) + ' ms']]]
};
const fxTo = (lo, hi, sc, x) => sc === 'log' ? lo * Math.pow(hi / lo, x / 1000) : lo + (hi - lo) * x / 1000;
const fxFrom = (lo, hi, sc, v) => Math.round(sc === 'log' ? 1000 * Math.log(v / lo) / Math.log(hi / lo) : 1000 * (v - lo) / (hi - lo));
function tbFxHtml(T){
  const L = fxLane() || tbMixGet(T, 0), F = fxOf(L), on = F.chain.filter(P => P.on), id = L.id;
  const rows = tbBoardHtml(L);
  // the envelope strip, as wide as the tab
  const bt = T.beats * TQ, PX = 1.25, E = (L.env || {})[fxEnv] || [], P = ENV_P[fxEnv], H = 72;
  let end = 4 * bt; tbLanes(T).forEach(x => { if (x.kind === 'audio') (x.clips || []).forEach(c => { const d = tbClipDur(c) * tbRepOfC(c); end = Math.max(end, c.at + (d || 4) * T.bpm / 60 * TQ); }); else end = Math.max(end, tbEndOf(T, x)); });
  const W = (Math.ceil(end / bt) + 1) * bt * PX, y = v => { const r = fxEnv === 'cut' ? Math.log(v / P[1]) / Math.log(P[2] / P[1]) : (v - P[1]) / (P[2] - P[1]); return H - 4 - r * (H - 8); };
  let grid = ''; for (let x = 0; x <= end + bt; x += TQ) grid += `<line x1="${x * PX}" y1="0" x2="${x * PX}" y2="${H}" class="${x % bt ? 'b' : 'bar'}"/>`;
  const need = {cut:'filter', drv:'drive', dly:'delay', rev:'reverb'}[fxEnv], live = !need || on.some(P => P.k === need);      // an envelope for an effect works on the first one of its kind
  const line = E.length ? `<polyline points="${envPts(E, end + bt, fxEnv === 'cut').map(q => `${q[0] * PX},${y(q[1])}`).join(' ')}"/>${envHandles(E, PX, y, fxEnv === 'cut')}${E.map((q, k) => `<circle cx="${q[0] * PX}" cy="${y(q[1])}" r="6" data-k="${k}"${k === fxPt ? ' class="sel"' : ''}/>`).join('')}` : `<line x1="0" y1="${y(P[3])}" x2="${W}" y2="${y(P[3])}" class="flat"/>`;
  const forW = id === -1 ? `<span class="info forw">For the <b>Master</b>: the whole mix goes through it. <button type="button" class="btn" data-act="tbmst" data-v="0">Back to ${esc((tbTrack(T) || {name:'Guitar'}).name)}</button></span>`
    : `<span class="info forw">For <b>${esc(L.name)}</b>. Pick a track above to change another, or the Master.</span>`;
  return fold('tbfx', 'Effects', `${esc(L.name)}${on.length ? ' · ' + on.map(fxName).join(', ') : ' · none'}`, forW + rows)
    + fold('tbenv', 'Envelopes', `${esc(L.name)}${L.env ? ' · ' + Object.keys(L.env).map(k => ENV_P[k][0]).join(', ') : ''}`, `${forW}
    <div class="row nw"><span class="rl">Envelope</span><div class="seg" aria-label="What the envelope changes">${Object.entries(ENV_P).filter(([k]) => !(k === 'pitch' && (L.kind === 'drums' || id === -1))).map(([k, p]) => `<button type="button" data-act="tbenv" data-v="${k}" aria-pressed="${fxEnv === k}">${p[0]}${(L.env || {})[k] ? ' •' : ''}</button>`).join('')}</div>
      ${E.length ? `<button type="button" class="btn" data-act="tbenvclear">Clear</button>` : ''}</div>
    ${E[fxPt] && fxPt < E.length - 1 ? `<div class="row nw"><span class="rl">To the next point</span><div class="seg" aria-label="How it goes to the next point">${Object.entries(ENV_CV).map(([c, n]) => `<button type="button" data-act="tbenvcurve" data-v="${c}" aria-pressed="${(E[fxPt][2] || '') === c}">${n}</button>`).join('')}</div></div>` : ''}
    <div class="envwrap"><svg class="envsvg" id="envsvg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-env="${fxEnv}" data-px="${PX}" role="img" aria-label="${P[0]} envelope: tap to add a point, drag to move, double tap to remove">${grid}${line}</svg></div>
    <span class="hint tip">${live ? '' : `Add ${({cut:'a filter', drv:'a drive', dly:'a delay', rev:'a reverb'})[fxEnv]} pedal (and leave it on) for this envelope to be heard. `}Tap the strip to add a point; drag one to move it; double tap one to take it off. Points snap to 16ths. Before the first point and after the last it stays level.</span>`);
}
/* live: a slider moved while the tab plays */
function fxLive(){
  const T = tbTab(), L = fxLane(); if (!T || !L || !tbp.mix) return; const m = tbp.mix[L.id]; if (!m) return;
  fxOf(L).chain.forEach(P => { const o = m.node.p && m.node.p[P.id]; if (!o) return;
    if (o.filter) { o.filter.frequency.value = P.f; o.filter.Q.value = P.q; }
    ['lo', 'mid', 'hi'].forEach(k => { if (o[k]) o[k].gain.value = P[k]; });
    if (o.drv) { o.drv.gain.value = 1 + P.amt * 12; o.drvPost.gain.value = 1 / (1 + P.amt * 3); }
    if (o.comp) { o.comp.threshold.value = P.th; o.comp.ratio.value = P.ratio; }
    if (o.dly) { o.dly.gain.value = P.mix; o.dfb.gain.value = P.fb; }
    if (o.rev) o.rev.gain.value = P.mix;
    if (o.lim) o.lim.set(P); });
}
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.fx) return; const T = tbTab(), L = fxLane(); if (!T || !L) return;
  const [id, p] = el.dataset.fx.split('.'), F = fxOf(L), P = F.chain.find(x => x.id === +id); if (!P || !FX_UI[P.k]) return; const d = FX_UI[P.k][1].find(x => x[0] === p);
  P[p] = +fxTo(d[2], d[3], d[4], +el.value).toFixed(4); fxStore(T, L.id, F); const o = el.parentNode.querySelector('output'); if (o) o.textContent = d[5](P[p]); fxLive(); storeTabs();
  const tl = document.querySelector(`.pedal[data-pd="${P.id}"] small`); if (tl) tl.textContent = fxSum(P);      // the pedal shows it too
});
/* drawing an envelope: tap adds a point (or picks one up), drag moves it, double tap removes it */
/* dragging a pedal along the chain: it follows the finger, and goes in where it's let go */
let pdDrag = null, pdNoClick = {id:0, at:0};
document.addEventListener('pointerdown', e => { const t = e.target.closest && e.target.closest('.pedal[data-pd]'); if (t) pdDrag = {el:t, id:+t.dataset.pd, x:e.clientX, y:e.clientY, on:false, pid:e.pointerId}; });
document.addEventListener('pointermove', e => { const D = pdDrag; if (!D || e.pointerId !== D.pid) return; const dx = e.clientX - D.x, dy = e.clientY - D.y;
  if (!D.on && Math.hypot(dx, dy) > 10) { D.on = true; D.el.classList.add('drag'); try { D.el.setPointerCapture(D.pid); } catch (x) {} }
  if (D.on) { D.el.style.transform = `translate(${dx}px, ${dy}px)`; e.preventDefault(); } });
const pdEnd = e => { const D = pdDrag; pdDrag = null; if (!D || !D.on) return; D.el.style.transform = ''; D.el.classList.remove('drag'); pdNoClick = {id:D.id, at:Date.now()};
  if (e.type === 'pointercancel') return;
  let to = 0; [...document.querySelectorAll('.pedal[data-pd]')].filter(x => x !== D.el).forEach((x, k) => { const r = x.getBoundingClientRect(); if (e.clientY > r.bottom || (e.clientY >= r.top && e.clientX > r.left + r.width / 2)) to = k + 1; });      // after every pedal it's past
  handleTab('tbpdmove', {dataset:{v:String(D.id), to:String(to)}}); render(); };
document.addEventListener('pointerup', pdEnd); document.addEventListener('pointercancel', pdEnd);
/* bending an envelope: each stretch between two points has a handle in its middle. Drag it up or down to bend the stretch
   (it gets there early, or late); double tap it to straighten it. The bend is the first point's p[2], -0.95 to 0.95. */
function envHandles(E, PX, yv, lg){
  let s = ''; for (let k = 0; k < E.length - 1; k++) { const a = E[k], b = E[k + 1]; if (b[0] - a[0] < 12 || a[2] === 'h' || a[1] === b[1]) continue;
    const tm = (a[0] + b[0]) / 2, x = tm * PX, yy = yv(envAt(E, tm, lg)); s += `<rect class="envh${typeof a[2] === 'number' ? ' on' : ''}" data-seg="${k}" x="${(x - 6).toFixed(1)}" y="${(yy - 6).toFixed(1)}" width="12" height="12" rx="2" transform="rotate(45 ${x.toFixed(1)} ${yy.toFixed(1)})"><title>Drag up or down to bend; double tap to straighten</title></rect>`; }
  return s;
}
let envTen = null;
document.addEventListener('pointerdown', e => {
  const h = e.target.closest && e.target.closest('#envsvg rect.envh'); if (!h) return; e.preventDefault(); e.stopImmediatePropagation();      // (not a new point)
  const T = tbTab(), L = fxLane(), E = L && L.env && L.env[fxEnv], k = +h.dataset.seg; if (!T || !E || !E[k] || !E[k + 1]) return;
  tbUndo.push(JSON.stringify(T)); tbRedo = []; envTen = {k, y0:e.clientY, t0:typeof E[k][2] === 'number' ? E[k][2] : 0, up:E[k + 1][1] > E[k][1]};
  try { h.ownerSVGElement.setPointerCapture(e.pointerId); } catch (x) {}
}, true);
document.addEventListener('pointermove', e => {
  if (!envTen) return; const svg = document.getElementById('envsvg'), T = tbTab(), L = fxLane(); if (!svg || !T || !L || !L.env || !L.env[fxEnv]) return;
  const dy = e.clientY - envTen.y0, t = Math.max(-0.95, Math.min(0.95, envTen.t0 + (envTen.up ? -dy : dy) / 40)), pts = L.env[fxEnv].map(q => q.slice()); if (!pts[envTen.k]) return;
  if (Math.abs(t) < 0.03) pts[envTen.k].length = 2; else pts[envTen.k][2] = Math.round(t * 100) / 100;      // near the middle: a straight line again
  fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); envDraw(svg);
});
document.addEventListener('pointerup', () => { if (!envTen) return; envTen = null; storeTabs(); if (tbp.on && !tbp.rec) tbStart(0); render(); });
document.addEventListener('dblclick', e => {
  const h = e.target.closest && e.target.closest('#envsvg rect.envh'); if (!h) return; e.stopImmediatePropagation();
  const T = tbTab(), L = fxLane(), k = +h.dataset.seg; if (!T || !L || !L.env || !L.env[fxEnv] || !L.env[fxEnv][k]) return;
  tbEditTab(() => { const pts = L.env[fxEnv].map(q => q.slice()); pts[k].length = 2; fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); }); render();
}, true);
let envDrag = null;
function envPt(e, svg){ const r = svg.getBoundingClientRect(), PX = +svg.dataset.px, P = ENV_P[svg.dataset.env], H = 72, x = Math.max(0, e.clientX - r.left), yy = Math.max(4, Math.min(H - 4, e.clientY - r.top)), f = (H - 4 - yy) / (H - 8);
  const v = svg.dataset.env === 'cut' ? P[1] * Math.pow(P[2] / P[1], f) : P[1] + (P[2] - P[1]) * f;
  return [Math.round(x / PX / 6) * 6, svg.dataset.env === 'pitch' ? Math.round(v / 100) * 100 : +v.toFixed(svg.dataset.env === 'cut' ? 0 : 3)]; }      // pitch: whole semitones
document.addEventListener('pointerdown', e => {
  const svg = e.target.closest && e.target.closest('#envsvg'); if (!svg) return; e.preventDefault();
  const T = tbTab(), L = fxLane(); if (!T || !L) return; const env = Object.assign({}, L.env || {}), pts = (env[fxEnv] || []).map(q => q.slice()), pt = envPt(e, svg);
  const hit = e.target.tagName === 'circle' ? +e.target.dataset.k : -1;
  tbUndo.push(JSON.stringify(T)); tbRedo = [];
  let k = hit; if (k < 0) { pts.push(pt); pts.sort((a, b) => a[0] - b[0]); k = pts.indexOf(pt); } fxPt = k;
  env[fxEnv] = pts; fxStore(T, L.id, undefined, env); envDrag = {svg, k, id:pointerIdOf(e)}; try { svg.setPointerCapture(e.pointerId); } catch (x) {}
  if (hit < 0) { storeTabs(); render(); envDrag.svg = document.getElementById('envsvg'); }
});
const pointerIdOf = e => e.pointerId;
document.addEventListener('pointermove', e => {
  if (!envDrag) return; const svg = document.getElementById('envsvg'); if (!svg) return; const T = tbTab(), L = fxLane(); if (!T || !L || !L.env || !L.env[fxEnv]) return;
  const pts = L.env[fxEnv].map(q => q.slice()); if (!pts[envDrag.k]) return; pts[envDrag.k] = envPt(e, svg);
  if (L.env[fxEnv][envDrag.k] && L.env[fxEnv][envDrag.k][2]) pts[envDrag.k][2] = L.env[fxEnv][envDrag.k][2];      // a point keeps its curve as it moves
  const moved = pts[envDrag.k]; pts.sort((a, b) => a[0] - b[0]); envDrag.k = pts.indexOf(moved); fxPt = envDrag.k;
  fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); envDraw(svg);
});
document.addEventListener('pointerup', () => { if (!envDrag) return; envDrag = null; storeTabs(); render(); });
document.addEventListener('dblclick', e => {
  const c = e.target.closest && e.target.closest('#envsvg circle'); if (!c) return; const T = tbTab(), L = fxLane(); if (!T || !L || !L.env) return;
  tbUndo.push(JSON.stringify(T)); const pts = (L.env[fxEnv] || []).filter((q, k) => k !== +c.dataset.k); fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); storeTabs(); render();
});
/* redraw just the line while dragging (a full redraw would lose the pointer) */
function envDraw(svg){
  const T = tbTab(), L = fxLane(), E = (L.env || {})[fxEnv] || [], P = ENV_P[fxEnv], PX = +svg.dataset.px, H = 72, W = +svg.getAttribute('width');
  const y = v => { const r = fxEnv === 'cut' ? Math.log(v / P[1]) / Math.log(P[2] / P[1]) : (v - P[1]) / (P[2] - P[1]); return H - 4 - r * (H - 8); };
  svg.querySelectorAll('polyline, circle, line.flat, rect.envh').forEach(x => x.remove());
  if (!E.length) return; const ns = 'http://www.w3.org/2000/svg', pl = document.createElementNS(ns, 'polyline');
  pl.setAttribute('points', envPts(E, W / PX, fxEnv === 'cut').map(q => `${q[0] * PX},${y(q[1])}`).join(' ')); svg.appendChild(pl); svg.insertAdjacentHTML('beforeend', envHandles(E, PX, y, fxEnv === 'cut'));
  E.forEach((q, k) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', q[0] * PX); c.setAttribute('cy', y(q[1])); c.setAttribute('r', 6); c.dataset.k = k; svg.appendChild(c); });
}
/* ---- the pedalboard: a track's pedals in the order the sound goes through them. Tap one for its settings; drag it along to
   reorder (or ◀ ▶); ＋ adds a built-in effect or a plugin. Each kind has its colour: drive orange, modulation purple,
   delay and reverb blue, dynamics green, EQ and filter teal, other plugins grey. ---- */
let fxSel = 0;      // the pedal whose settings are open (its id)
const FX_COL = {filter:'eqf', eq:'eqf', drive:'drv', comp:'dyn', delay:'tim', reverb:'tim', lim:'dyn'};
const fxColOf = P => { if (P.k !== 'plug') return FX_COL[P.k]; const t = (P.type || '') + ' ' + (P.name || '');
  return /distort|amp|overdrive|fuzz|muff|ts9|disto/i.test(t) ? 'drv' : /modul|chorus|phaser|flanger|tremolo|pitch|vibrato/i.test(t) ? 'mod' : /delay|reverb|echo|verb|hole/i.test(t) ? 'tim' : /equali|filter|\beq\b/i.test(t) ? 'eqf' : /dynamic|compress|limit/i.test(t) ? 'dyn' : 'plg'; };
const fxName = P => P.k === 'plug' ? (P.name || 'Plugin') : FX_UI[P.k][0];
const FX_DLY = {'16':'1/16', '8':'1/8', '8d':'1/8.', '4t':'1/4 trip', '4':'1/4'};
/* a pedal's main setting, in a few words */
const fxSum = P => { if (P.k === 'plug') return P.type || 'Plugin'; const U = FX_UI[P.k], s = (i, v) => U[1][i][5](v);
  return P.k === 'filter' ? ({lowpass:'Low-pass', highpass:'High-pass', bandpass:'Band'})[P.type] + ' ' + s(0, P.f) : P.k === 'eq' ? [s(0, P.lo), s(1, P.mid), s(2, P.hi)].join(' ') : P.k === 'drive' ? s(0, P.amt)
    : P.k === 'comp' ? s(1, P.ratio) + ' at ' + s(0, P.th) : P.k === 'delay' ? FX_DLY[P.sync] + ' · ' + s(1, P.mix) : P.k === 'lim' ? s(0, P.gain) + ' · ' + s(1, P.ceil) : s(0, P.size) + ' · ' + s(1, P.mix); };
function tbBoardHtml(L){
  const ch = fxOf(L).chain, sel = ch.find(P => P.id === fxSel), plugs = ch.filter(P => P.k === 'plug').length;
  const tile = P => `<button type="button" class="pedal c-${fxColOf(P)}${P.on ? '' : ' off'}${P.id === fxSel ? ' sel' : ''}" data-act="tbpdsel" data-v="${P.id}" data-pd="${P.id}" aria-pressed="${P.id === fxSel}" title="${esc(fxName(P))}: tap for its settings, drag to move it"><b>${esc(fxName(P))}</b><small>${esc(P.on ? fxSum(P) : 'bypassed')}</small></button>`;
  const arrow = '<i class="pdarrow" aria-hidden="true">›</i>';
  const board = `<div class="pedals" id="pedals" aria-label="The effects, in order"><span class="pdend">In</span>${ch.map(tile).join(arrow)}${ch.length ? arrow : ''}${ch.length < FX_MAXP ? `<button type="button" class="pedal pdadd${fxAddOpen ? ' sel' : ''}" data-act="tbpdlist" aria-expanded="${fxAddOpen}" aria-label="Add an effect">＋</button>` : ''}<span class="pdend">Out</span></div>`;
  return board + (fxAddOpen ? fxAddHtml(plugs) : '') + (sel ? fxPedalHtml(L, sel, ch) : ch.length ? '<span class="hint">Tap a pedal for its settings; drag one along to change the order.</span>' : '<span class="hint">No effects yet: ＋ adds one.</span>');
}
/* the settings of the pedal picked */
function fxPedalHtml(L, P, ch){
  const i = ch.indexOf(P), key = L.id + ':' + P.id, X = P.k === 'plug' && wamFx[key];
  const head = `<div class="row nw pdhead c-${fxColOf(P)}"><b>${esc(fxName(P))}</b><button type="button" class="chip${P.on ? ' sel' : ''}" data-act="tbpdon" aria-pressed="${P.on}" title="Bypass it (it stays in its place)">${P.on ? 'On' : 'Bypassed'}</button>
    <button type="button" class="ib" data-act="tbpdmv" data-v="-1" aria-label="Earlier in the chain"${i > 0 ? '' : ' disabled'}>◀</button><button type="button" class="ib" data-act="tbpdmv" data-v="1" aria-label="Later in the chain"${i < ch.length - 1 ? '' : ' disabled'}>▶</button><button type="button" class="ib" data-act="tbpddel" aria-label="Take ${esc(fxName(P))} off">✕</button></div>`;
  if (P.k === 'plug') { const st = !P.on ? 'bypassed' : X && X.busy ? 'Loading…' : X && X.err ? X.err : X && X.inst ? 'Ready' : 'Loads when it plays';
    return `<div class="pddetail">${head}<div class="row nw"><span class="info">${esc(st)}</span><button type="button" class="btn${fxGui === key ? ' sel' : ''}" data-act="tbpdgui"${X && X.inst ? '' : ' disabled'}>Its controls</button><button type="button" class="btn" data-act="tbpdkeep" title="Keep its settings with the tab"${X && X.inst ? '' : ' disabled'}>Keep its settings</button></div>
      <span class="hint tip">A plugin effect is a Web Audio Module: someone else’s code from its own site, running in this page under its own licence. Only add ones you trust. Plugins play live; the WAV leaves them out for now.</span></div>`; }
  const [name, ps] = FX_UI[P.k];
  return `<div class="pddetail">${head}
    ${P.k === 'filter' ? `<div class="seg" aria-label="Filter type">${[['lowpass', 'Low-pass'], ['highpass', 'High-pass'], ['bandpass', 'Band']].map(([v, t]) => `<button type="button" data-act="tbpdtype" data-v="${v}" aria-pressed="${P.type === v}">${t}</button>`).join('')}</div>` : ''}
    ${P.k === 'delay' ? `<div class="seg" aria-label="Delay time">${Object.entries(FX_DLY).map(([v, t]) => `<button type="button" data-act="tbpdsync" data-v="${v}" aria-pressed="${P.sync === v}">${t}</button>`).join('')}</div>` : ''}
    ${ps.map(([p, lab, lo, hi, sc, show]) => `<label class="fxs"><small>${lab}</small><input type="range" min="0" max="1000" value="${fxFrom(lo, hi, sc, P[p])}" data-fx="${P.id}.${p}" aria-label="${name} ${lab}"><output>${show(P[p])}</output></label>`).join('')}</div>`;
}
/* ＋: the built-in effects, then plugin effects (the community's, the examples', yours) or any plugin's address */
function fxAddHtml(plugs){
  const groups = {}; wamFxList().forEach(p => (groups[p.type] = groups[p.type] || []).push(p));
  const kindOf = p => p.type === 'Yours' ? '' : p.type.startsWith('More') ? (p.desc || '').split(' · ')[0] : p.type;
  const chip = p => `<button type="button" class="chip pdchip c-${fxColOf({k:'plug', type:kindOf(p), name:p.name})}" data-act="tbpdplug" data-u="${esc(p.url)}" data-n="${esc(p.name)}" data-t="${esc(kindOf(p))}" title="${esc(p.vendor + (p.desc ? ': ' + p.desc : ''))}">${esc(p.name)}</button>${p.mine ? `<button type="button" class="ib" data-act="tbwamforget" data-u="${esc(p.url)}" aria-label="Take ${esc(p.name)} off this list">✕</button>` : ''}`;
  const plugList = plugs >= FX_MAXPLUG ? `<span class="info">Up to ${FX_MAXPLUG} plugins on a track.</span>`
    : `${wamAll ? '' : `<span class="info">${wamCatBusy ? 'Getting the community plugin list…' : 'No community plugin list yet.'}</span>`}${Object.entries(groups).map(([g, list]) => `<div class="pfxgrp"><small>${esc(g)}${g.startsWith('More') ? ' (no licence stated there)' : ''}</small><div class="row">${list.map(chip).join('')}</div></div>`).join('')}
    <div class="row nw"><input class="task-in" id="wamfxurl" type="url" autocomplete="off" spellcheck="false" placeholder="https://…/index.js" aria-label="A plugin effect’s address"><button type="button" class="btn" data-act="tbpdurl">Use</button></div>`;
  return `<div class="pdadds"><div class="pfxgrp"><small>Built in</small><div class="row">${Object.keys(FX_UI).filter(k => k !== 'lim' || mstOn).map(k => `<button type="button" class="chip pdchip c-${FX_COL[k]}" data-act="tbpdadd" data-v="${k}">${FX_UI[k][0]}</button>`).join('')}</div></div>${plugList}</div>`;
}
