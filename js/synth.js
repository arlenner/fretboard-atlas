/* Fretboard Atlas · The built-in synth, for keys tracks: pick a preset (bass, lead, pad, keys, pluck, brass, chip), then
   shape it with six plain knobs. Every knob's middle is the preset as it was made. It plays in the WAV too (it's built in).
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

/* a preset: two oscillators (type, octave, level; uni: 3 voices spread by det cents), noise, a filter (cut Hz, res Q,
   fenv: how far its envelope opens it, in octaves, fd its decay), and the level's envelope (a d s r, seconds) */
const SYN = [
  ['sub', 'Bass', 'Sub bass', {o1:['sine', -1, 1], o2:['triangle', 0, 0.35], cut:900, res:0.7, fenv:0, fd:0.2, a:0.005, d:0.25, s:0.9, r:0.12}],
  ['acid', 'Bass', 'Acid bass', {o1:['sawtooth', -1, 1], cut:380, res:14, fenv:3.2, fd:0.18, a:0.003, d:0.25, s:0.6, r:0.08}],
  ['reese', 'Bass', 'Reese bass', {o1:['sawtooth', -1, 0.8], o2:['sawtooth', -1, 0.8], uni:1, det:16, cut:900, res:2, fenv:0.6, fd:0.4, a:0.01, d:0.3, s:0.9, r:0.2}],
  ['pbass', 'Bass', 'Pluck bass', {o1:['square', -1, 0.8], o2:['sine', -1, 0.6], cut:600, res:3, fenv:2.5, fd:0.12, a:0.002, d:0.3, s:0.35, r:0.08}],
  ['saw', 'Lead', 'Saw lead', {o1:['sawtooth', 0, 0.8], o2:['sawtooth', 0, 0.8], uni:1, det:9, cut:4200, res:2, fenv:0.8, fd:0.3, a:0.005, d:0.2, s:0.85, r:0.15}],
  ['sq', 'Lead', 'Square lead', {o1:['square', 0, 0.8], o2:['square', 1, 0.25], cut:3600, res:1.5, fenv:0.5, fd:0.2, a:0.005, d:0.2, s:0.8, r:0.12}],
  ['soft', 'Lead', 'Soft lead', {o1:['triangle', 0, 1], o2:['sine', 1, 0.3], vib:5, cut:2600, res:0.8, fenv:0.3, fd:0.3, a:0.03, d:0.3, s:0.85, r:0.25}],
  ['warm', 'Pad', 'Warm pad', {o1:['sawtooth', 0, 0.6], o2:['sawtooth', -1, 0.5], uni:1, det:14, cut:1500, res:1.2, fenv:0.6, fd:1.2, a:0.6, d:0.8, s:0.85, r:1.4}],
  ['glass', 'Pad', 'Glass pad', {o1:['sine', 0, 0.8], o2:['triangle', 1, 0.5], uni:1, det:7, cut:6000, res:1, fenv:0, fd:1, a:0.45, d:1, s:0.8, r:1.8}],
  ['str', 'Pad', 'Strings', {o1:['sawtooth', 0, 0.7], o2:['sawtooth', 0, 0.7], uni:1, det:12, vib:3, cut:3200, res:0.8, fenv:0.3, fd:0.6, a:0.28, d:0.5, s:0.9, r:0.7}],
  ['bell', 'Keys', 'Bell', {o1:['sine', 0, 1], o2:['sine', 2, 0.45], cut:9000, res:0.7, fenv:0, fd:0.3, a:0.002, d:1.6, s:0, r:1.2}],
  ['mallet', 'Keys', 'Mallet', {o1:['triangle', 0, 1], o2:['sine', 2, 0.2], cut:5000, res:0.7, fenv:0.8, fd:0.08, a:0.002, d:0.45, s:0, r:0.3}],
  ['pluck', 'Pluck', 'Pluck', {o1:['sawtooth', 0, 0.8], o2:['square', 0, 0.3], cut:700, res:3, fenv:3.5, fd:0.12, a:0.002, d:0.35, s:0, r:0.25}],
  ['brass', 'Brass', 'Brass', {o1:['sawtooth', 0, 0.8], o2:['sawtooth', 0, 0.8], uni:1, det:6, cut:1000, res:1.5, fenv:2, fd:0.35, fa:0.08, a:0.05, d:0.3, s:0.85, r:0.18}],
  ['chip', 'Chip', '8-bit', {o1:['square', 0, 0.9], cut:18000, res:0.7, fenv:0, fd:0.1, a:0.001, d:0.1, s:0.9, r:0.04}],
  ['chipb', 'Chip', '8-bit bass', {o1:['triangle', -1, 1], o2:['square', -1, 0.25], cut:18000, res:0.7, fenv:0, fd:0.1, a:0.001, d:0.1, s:0.95, r:0.04}]
].map(([id, cat, name, p]) => ({id, cat, name, p}));
const SYN_BY = Object.fromEntries(SYN.map(x => [x.id, x]));
/* the knobs: 0 to 100, 50 is the preset as it was made */
const SYN_K = [['b', 'Brightness'], ['q', 'Resonance'], ['a', 'Attack'], ['r', 'Release'], ['d', 'Detune'], ['c', 'Character']];
/* the sound a track's synth makes: its preset, with its knobs turned */
function synPatch(tr){
  const s = tr.syn || {}, B = (SYN_BY[s.p] || SYN[0]).p, k = Object.assign({b:50, q:50, a:50, r:50, d:50, c:50}, s.k || {}), x = n => (k[n] - 50) / 25;
  return Object.assign({}, B, {cut:Math.min(19000, Math.max(60, B.cut * Math.pow(2, x('b') * 2))), res:Math.min(24, Math.max(0.3, B.res * Math.pow(2, x('q')))),
    a:Math.max(0.001, B.a * Math.pow(4, x('a'))), r:Math.max(0.02, B.r * Math.pow(4, x('r'))), det:(B.det || 4) * k.d / 50, uni:B.uni || (k.d > 60 ? 1 : 0), o2mix:k.c / 50, noise:Math.max(0, (k.c - 70) / 30) * 0.15});
}
/* a note: the two oscillators (or three voices each), through the filter, shaped by the envelopes; it rings out its release */
function synthVoice(a, dest, P, p, t0, dur, vel, srcs, pfn){
  const f = 440 * Math.pow(2, (p - 69) / 12), v = vel / 127, amp = a.createGain(), lp = a.createBiquadFilter(), out = a.createGain(), t1 = t0 + dur, end = t1 + P.r * 4 + 0.05;
  lp.type = 'lowpass'; lp.Q.value = P.res; out.gain.value = 0.2 * v; amp.connect(lp); lp.connect(out); out.connect(dest);
  const c0 = P.cut, c1 = Math.min(19500, c0 * Math.pow(2, P.fenv || 0)), fa = P.fa || 0.002;      // the filter: opened by its envelope, then back
  lp.frequency.setValueAtTime(c0, t0); lp.frequency.exponentialRampToValueAtTime(Math.max(c0, c1), t0 + fa); lp.frequency.setTargetAtTime(c0, t0 + fa, Math.max(0.01, P.fd / 3));
  const vib = P.vib ? (() => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 5.2; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(P.vib * 3, t0 + 0.4); o.connect(g); o.start(t0); o.stop(end); srcs.push(o); return g; })() : null;
  const osc = (type, oct, lvl) => { const n = P.uni ? 3 : 1; for (let i = 0; i < n; i++) { const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = f * Math.pow(2, oct); o.detune.value = n > 1 ? (i - 1) * P.det : 0;
      if (pfn) pfn(o.detune, o.detune.value); if (vib) vib.connect(o.detune); g.gain.value = lvl / n; o.connect(g); g.connect(amp); o.start(t0); o.stop(end); srcs.push(o); } };
  if (P.o1) osc(P.o1[0], P.o1[1], P.o1[2]); if (P.o2) osc(P.o2[0], P.o2[1], P.o2[2] * P.o2mix);
  if (P.noise > 0) { const b = a.createBuffer(1, Math.round(a.sampleRate * 0.5), a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = a.createBufferSource(), g = a.createGain(); n.buffer = b; n.loop = true; g.gain.value = P.noise; n.connect(g); g.connect(amp); n.start(t0); n.stop(end); srcs.push(n); }
  // the level: attack, decay to the sustain, held while the note is down, then the release
  const s = Math.max(0.0001, P.s), A = t0 + P.a;
  amp.gain.setValueAtTime(0.0001, t0); amp.gain.exponentialRampToValueAtTime(1, A); amp.gain.setTargetAtTime(s, A, Math.max(0.005, P.d / 3));
  amp.gain.cancelScheduledValues(Math.max(t1, A)); amp.gain.setTargetAtTime(0.0001, Math.max(t1, A), Math.max(0.005, P.r / 3));
}
/* the synth's place in the keys track: the presets by kind, and the knobs */
function synthHtml(tr){
  const s = tr.syn || {}, cur = SYN_BY[s.p] ? s.p : SYN[0].id, k = Object.assign({b:50, q:50, a:50, r:50, d:50, c:50}, s.k || {}), cats = [...new Set(SYN.map(x => x.cat))];
  return `<div class="syn"><div class="synpre">${cats.map(c => `<div class="syncat"><small>${c}</small><div class="row">${SYN.filter(x => x.cat === c).map(x => `<button type="button" class="chip syntile${x.id === cur ? ' sel' : ''}" data-act="tbsynp" data-v="${x.id}" aria-pressed="${x.id === cur}">${x.name}</button>`).join('')}</div></div>`).join('')}</div>
    <div class="synknobs">${SYN_K.map(([n, t]) => `<label class="synk"><small>${t}</small><input type="range" min="0" max="100" value="${k[n]}" data-syn="${n}" aria-label="${t}"><button type="button" class="ib" data-act="tbsynk" data-v="${n}" aria-label="${t} back to the preset" title="Back to the preset"${k[n] === 50 ? ' disabled' : ''}>↺</button></label>`).join('')}</div>
    <span class="hint">Pick a sound, then turn it: Brightness opens or closes the filter, Resonance makes it ring, Attack fades notes in, Release lets them ring on, Detune thickens it, Character brings in the second sound (and, past three quarters, some noise). Every knob's middle is the preset as it was made; ↺ puts it back.</span></div>`;
}
/* turning a knob: heard at once (a note, now and then) */
let synHeard = 0;
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.syn) return; const T = tbDoc(), tr = T && T.track; if (!tr || tr.kind !== 'keys') return;
  const s = tr.syn = tr.syn || {p:SYN[0].id}; s.k = Object.assign({}, s.k || {}, {[el.dataset.syn]:+el.value}); if (s.k[el.dataset.syn] === 50) delete s.k[el.dataset.syn]; storeTabs();
  const rb = el.parentNode.querySelector('[data-act="tbsynk"]'); if (rb) rb.disabled = +el.value === 50;      // ↺ there as soon as it's turned
  if (Date.now() - synHeard > 350) { synHeard = Date.now(); keysPlayNow(tr, synMid(s.p), 100); }
});
const synMid = id => (SYN_BY[id] || {}).cat === 'Bass' || id === 'chipb' ? 41 : 60;      // a bass is heard low
if (window.fretboardAtlas) window.fretboardAtlas.synth = {patch:synPatch, voice:synthVoice, SYN};      // for the tests
