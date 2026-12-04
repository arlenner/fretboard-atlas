/* Fretboard Atlas · Sampled keys sounds: a recorded piano and a string section, for keys tracks (see sounds/CREDITS.md).
   Like the guitars: a recording every few semitones, named by its MIDI note, the nearest one played faster or slower for
   the notes between; loaded the first time the sound is used, the synthesized sound playing until then (never silence).
   Each recording loops near its end, so a note held longer than the recording keeps sounding (the piano's dying away,
   the strings' bowed sustain, which is blended so the loop is seamless). One velocity layer: a softer note is quieter
   and darker.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const Sampled = (() => {
const SR0 = 44100;      // the recordings' own rate (the loop points are in its frames)
/* k: each recording's note; lp: its loop [start, end] in frames (else lpS, lpE: for all, in seconds); rel: the release (s) */
const SETS = {
  piano:{name:'Piano', ext:'flac', rel:0.6, k:[24, 30, 35, 39, 42, 47, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 87, 90, 93, 96, 99, 102, 105, 107],
    lp:{24:[306378, 424657], 30:[240705, 351556], 35:[256475, 366932], 39:[288169, 398441], 42:[250236, 393511], 47:[238940, 341297], 51:[162986, 240314], 54:[194343, 265634], 57:[120679, 186801], 60:[145927, 213379], 63:[151896, 217597]}, lpAll:[138527, 185330], gain:0.38},
  strings:{name:'Strings', ext:'wav', rel:0.35, att:0.05, k:[36, 40, 43, 47, 50, 53, 55, 57, 59, 62, 66, 69, 72, 76, 79, 83, 86], lpS:1.0, lpE:3.0, gain:0.75, c:{40:-4}}
};
const buf = {}, busy = {}, bad = {};
const has = id => !!SETS[id];
function load(id){
  const S = SETS[id], a = getAudio(); if (!S || !a || buf[id] || busy[id] || Date.now() - (bad[id] || 0) < 30000) return busy[id] || Promise.resolve(buf[id] || null);
  return (busy[id] = Promise.all(S.k.map(k => gsHooks.get(`sounds/${id}/${k}.${S.ext}`).then(b => new Promise((ok, no) => a.decodeAudioData(b, ok, no))).then(B => [k, B])))
    .then(all => { const B = {}; all.forEach(([k, b]) => { B[k] = b; }); buf[id] = B; return B; })
    .catch(() => { bad[id] = Date.now(); return null; }).finally(() => { delete busy[id]; }));
}
/* the keys tracks' sampled sounds a tab uses, loading (for Play; a WAV waits for them) */
const used = T => [...new Set(tbLanes(T).filter(L => L.kind === 'keys' && !L.url && has(L.snd || 'piano')).map(L => L.snd || 'piano'))];
const prep = T => Promise.all(T ? used(T).map(load) : []);
/* a note: true if it played (the recordings are in), else false (and they start loading) */
function voice(a, dest, id, p, t0, dur, vel, srcs, pfn){
  const S = SETS[id], B = buf[id]; if (!S) return false; if (!B) { load(id); return false; }
  const k = S.k.reduce((x, y) => Math.abs(y - p) < Math.abs(x - p) ? y : x), b = B[k], v = vel / 127;
  const src = a.createBufferSource(), lp = a.createBiquadFilter(), g = a.createGain();
  src.buffer = b; src.playbackRate.value = Math.pow(2, (p - k) / 12 - ((S.c || {})[k] || 0) / 1200); if (pfn && src.detune) pfn(src.detune, 0);
  const L = S.lp ? (S.lp[k] || S.lpAll).map(f => f / SR0) : [S.lpS, S.lpE];
  if (L[1] > L[0] && L[1] <= b.duration + 0.01) { src.loop = true; src.loopStart = L[0]; src.loopEnd = Math.min(L[1], b.duration); }
  lp.type = 'lowpass'; lp.frequency.value = 1800 + 16000 * v * v; lp.Q.value = 0.5;      // softer: darker, as a real one is
  const lvl = S.gain * (0.25 + 0.75 * v) * v, t1 = t0 + dur;
  g.gain.setValueAtTime(S.att ? 0.0001 : lvl, t0); if (S.att) g.gain.linearRampToValueAtTime(lvl, t0 + S.att);
  g.gain.setValueAtTime(lvl, Math.max(t0 + (S.att || 0), t1)); g.gain.setTargetAtTime(0, Math.max(t0 + (S.att || 0), t1), S.rel / 4);      // let go: it dies away
  src.connect(lp); lp.connect(g); g.connect(dest); src.start(t0); src.stop(Math.max(t0 + (S.att || 0), t1) + S.rel * 1.6); srcs.push(src);
  return true;
}
const reset = id => { delete buf[id]; delete busy[id]; delete bad[id]; };      // (for the tests)
return {SETS, has, load, prep, voice, reset, get buf(){ return buf; }};
})();
if (window.fretboardAtlas) window.fretboardAtlas.sampled = Sampled;
