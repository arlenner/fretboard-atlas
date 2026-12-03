/* Fretboard Atlas · Shared returns: one reverb and one delay that every track can send to (after its fader), so the
   parts sit in one room. Each track has a send level for each (0 to 1); each return has its settings and a level, into
   the Master. Stems are made without them (dry), as they're made without the Master.
   Saved: a track's sends in tr.sends {r, d} (the tab's guitar: T.gsends); the returns in T.ret {r:{size, vol}, d:{sync, fb, vol}}.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const Sends = (() => {

const SIZES = [[1.2, 'Room'], [2.4, 'Hall'], [4, 'Big']], SYNC = [['8', '1/8'], ['8d', '1/8 dotted'], ['4', '1/4'], ['4t', '1/4 triplet']], FB = [[0.2, 'Once or twice'], [0.4, 'A few'], [0.6, 'Long']];
const settings = T => { const r = T.ret || {}; return {r:Object.assign({size:2.4, vol:0.8}, r.r || {}), d:Object.assign({sync:'8d', fb:0.4, vol:0.7}, r.d || {})}; };
/* a return, built once a play: its input (what the sends go into), its effect (all wet), its level; into the Master */
function returnIn(a, S, T, key, master){
  S.ret = S.ret || {}; if (S.ret[key]) return S.ret[key].in;
  const R = settings(T)[key], inp = a.createGain(), g = a.createGain(), node = {p:{}, slots:[]};
  if (key === 'r') {
    const hp = a.createBiquadFilter(), cv = a.createConvolver(); hp.type = 'highpass'; hp.frequency.value = 180;      // no mud: the lows stay dry
    cv.buffer = revIR(a, R.size); inp.connect(hp); hp.connect(cv); cv.connect(g); node.cv = cv;
  } else {
    const d = a.createDelay(4), fb = a.createGain(), lp = a.createBiquadFilter(); d.delayTime.value = Math.min(3.9, 60 / T.bpm * (FX_SYNC[R.sync] || 0.75));
    lp.type = 'lowpass'; lp.frequency.value = 3500; fb.gain.value = R.fb;      // each repeat a little darker
    inp.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(g); node.dly = d; node.fb = fb;
  }
  g.gain.value = R.vol; g.connect(master);
  S.ret[key] = {in:inp, g, node}; return inp;
}
/* a track's sends, from after its fader (none for the Master, or a stem) */
function wire(a, S, T, L, g, master){
  if (S.dry || L.id < 0 || !tbLanes(T).some(x => x.sends)) return null;      // (nothing sends: no reverb running for nothing)
  const s = L.sends || {}, out = {};
  ['r', 'd'].forEach(k => { const sg = a.createGain(); sg.gain.value = s[k] || 0; g.connect(sg); sg.connect(returnIn(a, S, T, k, master)); out[k] = sg; });
  return out;
}
/* while it plays: sends and return levels follow the sliders (the first send of all: played again, with the returns) */
function live(T, mix){
  if (tbp.on && !tbp.rec && mix === tbp.mix && !tbp.ret && tbLanes(T).some(x => x.sends)) { tbStart(0); return; }
  tbLanes(T).forEach(L => { const m = mix[L.id]; if (m && m.sends) ['r', 'd'].forEach(k => { m.sends[k].gain.value = (L.sends || {})[k] || 0; }); });
  const R = settings(T), ret = tbp.ret || {}; ['r', 'd'].forEach(k => { if (ret[k]) ret[k].g.gain.value = R[k].vol; });
}
/* the mixer's rows for the returns */
function html(T){
  const R = settings(T), seg = (act, list, cur) => `<div class="seg wrapseg">${list.map(([v, t]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join('')}</div>`;
  const lvl = (id, v, name) => `<label class="mixs"><small>Level</small><input type="range" min="0" max="150" step="1" value="${Math.round(v * 100)}" data-mix="${id}" data-p="vol" aria-label="${name} level"></label>`;
  return `<div class="retbox"><span class="rl">Shared returns · every track’s Rev and Dly send here</span>
    <div class="row retrow"><b class="mixmn">Reverb</b>${seg('tbretr', SIZES, R.r.size)}${lvl(-2, R.r.vol, 'Reverb return')}</div>
    <div class="row retrow"><b class="mixmn">Delay</b>${seg('tbretd', SYNC, R.d.sync)}${seg('tbretf', FB, R.d.fb)}${lvl(-3, R.d.vol, 'Delay return')}</div></div>`;
}
function set(k, p, v){
  tbEditTab(T => { const R = settings(T); R[k][p] = v; T.ret = retClean(R) || undefined; if (!T.ret) delete T.ret; });
  if (tbp.on && !tbp.rec) tbStart(0);      // a new room: built again
}
return {settings, wire, live, html, set};
})();
if (window.fretboardAtlas) window.fretboardAtlas.sends = Sends;
