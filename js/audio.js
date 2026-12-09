/* Fretboard Atlas Â· Audio: the plucked string, recorded guitar and bass sounds, the scale player, phrases.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= audio (plucked string) ================= */
let ac = null, master = null, bus = null, unlocked = false, blockedWarned = false; const bufCache = {};
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
function getAudio(){
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // iOS 17+: treat this as media playback so the ring/silent switch doesn't mute it
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    ac = new AC({latencyHint:'interactive'});
    { const a = ac, seen = () => { if (a.state === 'running') a.__ran = true; }; a.addEventListener('statechange', seen); seen(); }      // it has played: a restart later is worth saying
    master = ac.createDynamicsCompressor();            // keeps six-note strums from clipping
    master.threshold.value = -10; master.ratio.value = 4;
    bus = ac.createGain(); bus.connect(ac.destination);
    master.connect(bus);
    setTimeout(() => { gsLoad(gsNow()); gsLowLoad(); }, 0);      // the guitar's recordings, ready by the time it's played much
  }
  return ac;
}
/* older iOS: a looping silent <audio> element moves the page into the "playback" audio session */
let silentEl = null;
function silentWav(){
  const n = 2205, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 22050, true); v.setUint32(28, 44100, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); });
  return 'data:audio/wav;base64,' + btoa(s);
}
/* must run inside a real tap: resume the context and start a sound so mobile browsers unlock audio */
function unlockAudio(){
  // runs even with tap sounds off: the metronome, loop and Play buttons still need a running (and, on iOS, unmuted) engine,
  // and this is what wakes the engine after a phone call or a trip to another app
  let a = getAudio(); if (!a) return;
  if (audioStuck(a)) a = audioRestart();      // a tap is the one moment a fresh engine is allowed to start
  if (a.state !== 'running') audioResume(a, true);
  if (silentEl && silentEl.paused) { const pr = silentEl.play(); if (pr && pr.catch) pr.catch(() => {}); }      // iOS pauses it in the background, and without it the silent switch mutes the app
  if (unlocked) return;
  try { const b = a.createBuffer(1, 1, 22050), s = a.createBufferSource(); s.buffer = b; s.connect(a.destination); s.start(0); } catch (e) {}
  if (IS_IOS && !navigator.audioSession) {
    try {
      silentEl = silentEl || Object.assign(document.createElement('audio'), {src:silentWav(), loop:true, preload:'auto'});
      silentEl.setAttribute('playsinline', ''); silentEl.volume = 0.01;
      const pr = silentEl.play(); if (pr && pr.catch) pr.catch(() => {});
    } catch (e) {}
  }
  unlocked = true;
}
['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, unlockAudio, {capture:true, passive:true}));
/* the engine can come back from a while in the background (or a reload, or another app's sound) unable to play:
   paused and never resuming, "interrupted", closed, or "running" with its clock stopped. Each of those is seen here,
   and the next tap starts a fresh engine in its place. */
function audioResume(a, tap){      // (only a tap's resume counts: without one, browsers are allowed to refuse)
  const p = a.resume(); if (p && p.catch) p.catch(() => {});
  if (tap) setTimeout(() => { if (ac === a && a.state !== 'running' && document.visibilityState === 'visible') a.__stuck = true; }, 1000);
}
const audioMicBusy = () => !!((typeof rec !== 'undefined' && rec) || (typeof tc !== 'undefined' && tc) || tuner.on || (typeof armIn !== 'undefined' && armIn));      // the mic is on this engine: leave it be
function audioStuck(a){ return (a.state === 'closed' || !!a.__stuck) && !audioMicBusy(); }
function audioProbe(){      // is the clock moving?
  const a = ac; if (!a || a.state !== 'running' || a.__probe) return;
  const t0 = a.currentTime, w0 = performance.now(); a.__probe = true;
  setTimeout(() => { a.__probe = false; if (ac !== a || a.state !== 'running' || document.visibilityState !== 'visible') return;
    const dw = (performance.now() - w0) / 1000, dt = a.currentTime - t0; if (dw > 0.3 && dt < 0.01) a.__stuck = true; }, 450);
}
function audioRestart(){
  const ran = !!ac.__ran, was = metro.on || tbp.on || sp.on || drone.on;
  if (tbp.on) tbStop(true); if (sp.on) scalePlayStop(true);
  const a = rebuildAudio(); audioResume(a, true);
  if (ran) toast(was ? 'Sound had stopped, so it’s been restarted. Press play again.' : 'Sound had stopped, so it’s been restarted.');      // (an engine that never played: swapped quietly)
  return a;
}
function audioCheck(){ if (!ac || document.visibilityState !== 'visible') return; if (ac.state === 'running') audioProbe(); else if (ac.state !== 'closed') audioResume(ac); }
document.addEventListener('visibilitychange', audioCheck); addEventListener('pageshow', audioCheck); addEventListener('focus', audioCheck);
setInterval(() => { if (document.visibilityState === 'visible' && (metro.on || tbp.on || sp.on)) audioProbe(); }, 5000);      // while something plays
function warnIfBlocked(){
  setTimeout(() => {
    if (!state.sound || !ac || ac.state === 'running' || blockedWarned) return;
    blockedWarned = true;
    toast(IS_IOS ? 'Sound is blocked. Tap the neck again, and check the silent switch and volume.' : 'Sound is blocked by the browser. Tap the neck again to enable it.');
  }, 600);
}
function makeBuf(midi){
  let buf = bufCache[midi];
  if (buf) return buf;
  // the string loop is N samples plus half a sample from the averaging filter, so it rings at sr / (N + 0.5).
  // N has to be whole, which leaves every note a little flat or sharp (up to ~40 cents up high, and octaves that beat);
  // buf.rate is the playback rate that puts it exactly on pitch.
  const sr = ac.sampleRate, f = 440 * Math.pow(2, (midi - 69) / 12), N = Math.max(2, Math.round(sr / f - 0.5)), len = Math.floor(sr * 1.8);
  buf = ac.createBuffer(1, len, sr); const d = buf.getChannelData(0);
  let prev = 0; for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; d[i] = (r + prev) * .5; prev = r; }
  for (let i = N; i < len; i++) d[i] = 0.996 * 0.5 * (d[i - N] + (i - N - 1 >= 0 ? d[i - N - 1] : 0));
  // short fade-in removes the click at the start of each note
  for (let i = 0; i < 64 && i < len; i++) d[i] *= i / 64;
  buf.rate = f * (N + 0.5) / sr;
  return (bufCache[midi] = buf);
}
/* sampled guitars and basses (FreePats, CC0: see sounds/CREDITS.md): a recording every few semitones, named by its MIDI note,
   the nearest one played faster or slower for the notes between. Loaded the first time a sound is used; until then the
   synthesized string above plays instead, so there's never silence. */
const gsBuf = {}, gsBusy = {}, gsBad = {}, gsHooks = {get:u => fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })};
function gsLoad(id){
  const S = GSND[id], a = getAudio(); if (!S || !S.k || !a || gsBuf[id] || gsBusy[id] || Date.now() - (gsBad[id] || 0) < 30000) return gsBusy[id] || Promise.resolve(gsBuf[id]);
  return (gsBusy[id] = Promise.all(S.k.map(k => gsHooks.get(`sounds/${id}/${k}.flac`).then(b => new Promise((ok, no) => a.decodeAudioData(b, ok, no))).then(buf => [k, buf])))
    .then(all => { const B = {}; all.forEach(([k, buf]) => { B[k] = gsTrim(a, buf); }); gsBuf[id] = B; return B; })
    .catch(() => { gsBad[id] = Date.now(); return null; }).finally(() => { delete gsBusy[id]; }));
}
/* a recording made to sit in place of the synthesized string: at most 4.5 s (fading out over the last half second), as loud */
function gsTrim(a, buf){
  const sr = buf.sampleRate, n = Math.min(buf.length, Math.round(sr * 4.5)), fade = Math.round(sr * 0.5), src = buf.getChannelData(0), out = a.createBuffer(1, n, sr), d = out.getChannelData(0);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(src[i]));
  const k = pk > 0 ? GS_PEAK / pk : 1;
  for (let i = 0; i < n; i++) d[i] = src[i] * k * (i > n - fade ? (n - i) / fade : 1);
  return out;
}
const GS_PEAK = 0.42;      // about as loud as the synthesized string
function gsLowLoad(){ if (ac && gsLowOf(TUNINGS[state.tuning].midi[0], gsNow())) gsLoad(GS_LOW); }      // a neck that goes that low: the bass's recordings too
/* what to play for a note: {b:buffer, r:playback rate} */
const GS_LOW = 'finger';      // under a guitar sound's lowest recording (an 8-string's low E and B): the bass's, not a guitar note slowed down
const gsLowOf = (midi, id) => { const S = GSND[id]; return !!(S && S.k && !S.bass && midi < S.k[0] - 2); };
function gsVoice(midi, id){
  if (gsLowOf(midi, id)) id = GS_LOW;
  const S = GSND[id], B = S && S.k && gsBuf[id];
  if (!B) { if (S && S.k) gsLoad(id); const b = makeBuf(midi); return {b, r:b.rate}; }
  const k = S.k.reduce((x, y) => Math.abs(y - midi) < Math.abs(x - midi) ? y : x);
  return {b:B[k], r:Math.pow(2, (midi - k) / 12 - ((S.c || {})[k] || 0) / 1200)};
}
const gsNow = () => GSND[state.gsnd] && !GSND[state.gsnd].bass ? state.gsnd : 'clean';      // the guitar you hear outside a tab
/* a track's sound: its own if it has one that fits its neck, or the guitar sound (a bass: the finger bass) */
function gsOf(L){ const b = tbIsBass(L), v = L && L.snd; return GSND[v] && !!GSND[v].bass === b ? v : b ? 'finger' : gsNow(); }
/* a plucked note at an exact audio-clock time (used by the backing loop) */
function pluckAt(midi, when, gain = 0.32){
  const a = getAudio(); if (!a) return;
  const src = a.createBufferSource(), g = a.createGain(), v = gsVoice(midi, gsNow());
  src.buffer = v.b; src.playbackRate.value = v.r; g.gain.value = gain; src.connect(g); g.connect(master);
  src.start(Math.max(when, a.currentTime));
}
/* previews (a quiz question, a strummed chord, a progression) cut the one before them, so old notes don't ring into new ones */
let pvGroup = null, pvSink = null;
function voiceCut(src, g, t){
  try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.04); src.stop(t + 0.05); } catch (e) {}
}
/* each preview plays through its own channel: cutting fades it and then unplugs it, so nothing on it can keep ringing */
function previewCut(){
  const G = pvGroup; pvGroup = null; if (!G) return;
  G.dead = true; const t = G.a.currentTime; G.v.splice(0).forEach(([src, g]) => voiceCut(src, g, t));
  try { G.gn.gain.cancelScheduledValues(t); G.gn.gain.setValueAtTime(G.gn.gain.value, t); G.gn.gain.linearRampToValueAtTime(0, t + 0.03); } catch (e) {}
  setTimeout(() => { try { G.gn.disconnect(); } catch (e) {} }, 80);
}
function preview(fn){
  if (pvSink) return fn();      // already inside one: same group
  previewCut();
  const a = getAudio(); if (!a || !master) return fn();
  const gn = a.createGain(); gn.connect(master);
  pvSink = pvGroup = {a, gn, v:[], dead:false};
  try { return fn(); } finally { pvSink = null; }
}
function pluck(midi, delay = 0, force, snd, dest, dur){
  if (!state.sound && !force) return;
  try {
    const a = getAudio(); if (!a) return;
    const G = pvSink;
    const play = () => {
      if (G && (G.dead || G.a !== a)) return;
      const src = a.createBufferSource(), g = a.createGain(), v = gsVoice(midi, snd || gsNow());
      src.buffer = v.b; src.playbackRate.value = v.r; g.gain.value = 0.32; src.connect(g); g.connect(typeof dest === 'function' ? dest() || master : dest || (G ? G.gn : master));
      const t0 = a.currentTime + delay + (G ? 0.02 : 0.005);      // in a preview: just after the cut, not on top of it
      src.start(t0);
      if (dur) voiceCut(src, g, t0 + dur);      // let go when the next chord comes in
      if (G) { G.v.push([src, g]); src.onended = () => { const i = G.v.findIndex(x => x[0] === src); if (i >= 0) G.v.splice(i, 1); }; }
    };
    // never queue notes on a suspended context: they would all fire at once when it wakes up
    if (a.state === 'running') play();
    else { a.resume().then(() => { if (a.state === 'running') play(); }).catch(() => {}); warnIfBlocked(); }
  } catch (e) {}
}
/* ---- playing a scale or arpeggio position: at a set tempo, up or up-and-down, once or looped, lighting each note ---- */
const sp = {on:false, layerId:null, srcs:[], events:[], timer:0, raf:0, lit:null};
const PER_NAMES = {1:'quarter notes', 2:'8ths', 3:'triplets', 4:'16ths', 6:'sextuplets'};
/* ---- hard-mode phrases: fret-hand hammers (from nowhere) answered by plucks, built from the layer's own notes ----
   A phrase is two bars of cells. A cell is h hammered arpeggio notes, then p plucked ones. Both bars share a rhythm of cells.
   Each cell has to be playable: hammers and plucks on different strings (with Same string on, now and then a pluck is on a hammered string: another fret, or the note still held there), a hand span of 4 frets (3 down low), 4 fingers. */
const PHR = {};
/* settings can come from a saved setup or a shared link, so only known values get in */
const PHR_MAX = 999999, num = (x, lo, hi, d) => Number.isInteger(x) && x >= lo && x <= hi ? x : d;
function phrLoad(){
  const x = state.playCfg.phr || {}, c = x.bpm === undefined && x.seen ? state.playCfg : x;       // before phrases had their own tempo they shared the scale's
  Object.keys(PHR).forEach(k => delete PHR[k]);
  Object.assign(PHR, {kind:x.kind === 'motif' ? 'motif' : 'hp', tech:['1', '2', '3', 'mix'].includes(x.tech) ? x.tech : '1', pluck:['open', 'held', 'rot'].includes(x.pluck) ? x.pluck : 'open', n:num(x.n, 1, PHR_MAX, 1), turn:!!x.turn, old:typeof x.old === 'string' ? x.old : '', oldV:num(x.oldV, 1, 4, 1), trip:x.trip === 6 ? 6 : 3, same:x.same !== false,
    bpm:num(c.bpm, 30, 300, 60), per:num(c.per, 1, 4, 4), tone:['ring', 'stacc', 'mute'].includes(c.tone) ? c.tone : 'ring', loop:c.loop === undefined ? true : !!c.loop});
  state.playCfg.phr = PHR;
}phrLoad();
const PHR_TECH = {1:['Single', 'one hammer, one pluck'], 2:['Double', 'two hammers, two plucks'], 3:['Triple', 'three hammers, three plucks'], mix:['Combos', 'one to three of each, mixed']};
const PHR_PLUCK = {open:'Open strings', held:'Held note', rot:'Rotating note'};
function seeded(str){ let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
/* a hammer onto the fret you just plucked (still held, still ringing: the last note on that string) can't be played */
function phrHeldHammer(seq){ const at = {}; for (const x of seq) { if (x.h && x.f && at[x.s] === x.f) return true; at[x.s] = x.h ? -1 : x.f; } return false; }
/* the cells of one bar of len units. tri: in straight time a group of three is a triplet in the space of two, starting on an even unit. */
function phrCells(tech, len, rnd, tri){
  if (tri) {
    const out = [], u = n => Math.min(n, 2); let off = 0;
    while (off < len) { let h, p, n; do { h = 1 + Math.floor(rnd() * 3); p = 1 + Math.floor(rnd() * 3); n = u(h) + u(p); } while (off + n > len || len - off - n === 1 || h === 3 && off % 2 || p === 3 && (off + u(h)) % 2); out.push([h, p]); off += n; }
    return out;
  }
  const out = []; let rem = len;
  while (rem > 0) {
    let h, p;
    if (tech === 'mix') { do { h = 1 + Math.floor(rnd() * 3); p = 1 + Math.floor(rnd() * 3); } while (h + p > rem || rem - h - p === 1); }
    else h = p = Math.min(+tech, rem >> 1);
    out.push([h, p]); rem -= h + p;
  }
  return out;
}
/* a phrase, tried again (the same way each time) if it can't be fingered, or if looping round would hammer a fret just plucked */
function phraseFor(L){
  if (PHR.kind === 'motif') return motifFor(L);
  let keep = null;
  for (let salt = 0; salt < 6; salt++) {
    const r = phraseTry(L, salt); if (!r) return r;
    if (!r.notes.length) { keep = keep || r; continue; }
    const lc = r.notes[r.notes.length - 1].cell;
    if (!phrHeldHammer(r.notes.concat(r.notes.filter(x => x.cell < lc)))) return r;
    if (!keep || !keep.notes.length) keep = r;
  }
  return keep;
}
function phraseTry(L, salt){
  const P = PHR, fp = scalePosFor(L); if (!fp) return null;
  const c = phrInfo(L), tri = c.v === 3;
  const tun = TUNINGS[state.tuning].midi, labels = layerLabels(L), pcs = labels.map(l => mod(L.root + semi(l)));
  const rnd = seeded([P.tech, P.pluck, P.n, L.root, L.type, fp.lo, c.per, state.tuning].join('|') + (salt ? '|' + salt : '')), pick = a => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 5; i++) rnd();
  const win = []; for (let s = 0; s < tun.length; s++) for (let f = Math.max(1, fp.lo); f <= fp.hi; f++) { const m = tun[s] + f; if (pcs.includes(mod(m))) win.push({s, f, m}); }
  win.sort((a, b) => a.m - b.m || a.s - b.s);
  const open = tun.map((m, s) => ({s, f:0, m})).filter(n => pcs.includes(mod(n.m)));
  let src = P.pluck, note = '';
  const same = !!P.same && src !== 'held';      // only asks the random numbers for anything when it's on, so phrases without it stay as they were
  if (src === 'open' && !open.length) { src = 'held'; note = 'No open string is in this ' + (isArp(L) ? 'arpeggio' : 'scale') + ', so a held note is plucked instead.'; }
  const held = src === 'held' ? pick(win.filter(n => n.s >= 3).length ? win.filter(n => n.s >= 3) : win) : null;
  const seven = labels.length === 7 && !isArp(L), D = seven ? chordsInScale(L) : null, degs = seven ? [0, pick([1, 2, 3, 4, 5])] : [0, 0];
  const fits = ns => { const fr = ns.filter(n => n.f).map(n => n.f), lo = Math.min(...fr), hi = Math.max(...fr); return !fr.length || hi - lo <= (lo < 5 ? 3 : 4); };
  const cells = phrCells(P.tech, 4 * c.per, rnd, tri), notes = [], chords = [];
  // favorites saved before phrases could descend keep the notes they had
  const v2 = c.v >= 2, dir0 = v2 && rnd() < .5 ? -1 : 1;
  let at = null, dir = dir0, cn = 0, oi = 0, last = null;
  // v4 rotating: the hammers step through the chord by the same amount each cell (a sequence), and the plucks cycle through
  // two or three of the bar's chord tones in a set order (the rotation you hear), on a string near the last hammer, within a 5th of it
  const v4 = c.v >= 4 && src === 'rot', step = v4 ? 1 + (rnd() < .3 ? 1 : 0) : 0, order = v4 ? [[0, 1, 2], [0, 2, 1], [2, 1, 0], [0, 2], [2, 0, 1]][Math.floor(rnd() * 5)] : null;
  let ri = 0, rot = null;
  for (let bar = 0; bar < 2; bar++) {
    let un = bar * 4 * c.per;      // where we are, in units of the note value
    if (v2 && bar) dir = rnd() < .65 ? -dir0 : dir0;       // bar 2 usually answers the other way
    const tones = seven ? [0, 2, 4, 6].map(k => pcs[(degs[bar] + k) % 7]) : pcs, d = seven && D[degs[bar]];
    chords.push(d ? (d.stack ? d.name + CHORDS[d.stack].sym : d.name + ' in thirds') : layerTitle(L).replace(/<[^>]+>/g, ''));
    const A = win.filter(n => tones.includes(mod(n.m)) && !(held && n.s === held.s));
    if (v4) {       // the bar's root, third and fifth (the nearest notes this scale has to them)
      const r0 = seven ? pcs[degs[bar]] : pcs[0], near = st => pcs.map(x => [x, Math.abs(mod(x - r0) - st)]).sort((a, b) => a[1] - b[1])[0];
      const ct = [[r0, 0], near(seven ? mod(pcs[(degs[bar] + 2) % 7] - r0) : 3.5), near(seven ? mod(pcs[(degs[bar] + 4) % 7] - r0) : 7)];
      rot = order.map(k => ct[k]).filter(x => x[1] <= 1).map(x => x[0]).filter((x, j, a) => a.indexOf(x) === j); if (rot.length < 2) rot = [r0, ...pcs.filter(x => x !== r0).slice(0, 1)];
    }
    for (const [h0, p0] of cells) {
      const total = h0 + p0; let done = null;
      if (v2 && at != null && !v4 && rnd() < .12) dir = -dir;
      const fall = v2 && (rnd() < .85 ? dir < 0 : dir > 0);       // this cell falls: hammered from a higher string to a lower one
      const ss = same && rnd() < .3;      // this cell plucks a string it hammered on
      // every cell would rather not clash with the start when the phrase loops round, but will if nothing else fits
      for (const wrap of [true, false]) for (let h = Math.min(h0, A.length); h >= 1 && !done; h--) for (const dn of fall && h > 1 ? [true, false] : [fall]) {
        if (done) break;
        const p = total - h, starts = A.map((_, k) => k).filter(k => k + h <= A.length);
        // walk on from where the last cell was, turning round at the ends
        const want = at == null ? (dir < 0 ? starts.length - 1 : 0) + dir * Math.floor(rnd() * Math.max(1, starts.length / 2)) : at + dir * (v4 ? step : 1 + Math.floor(rnd() * 2));
        starts.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
        for (const k of starts) {
          if (k === at && starts.length > 2) continue;
          let H = A.slice(k, k + h);
          if (dn && h > 1) { H = [A[k + h - 1]]; for (let j = k + h - 2; j >= 0 && H.length < h; j--) if (A[j].s < H[H.length - 1].s && A[j].m < H[H.length - 1].m) H.push(A[j]); if (H.length < h) continue; }
          const hs = new Set(H.map(n => n.s)), top = Math.max(...hs);
          if (new Set(H.map(n => n.m)).size < h || !fits(H)) continue;
          let X = [];
          // the last note hammered on each string is still held, so it can be picked again
          const held2 = new Set(ss && src !== 'open' ? H.filter((q, j) => !H.slice(j + 1).some(r => r.s === q.s)).map(q => q.s + ':' + q.f) : []);
          if (src === 'held') { if (!fits([...H, held])) continue; X = [held]; }
          else {
            const pool = (src === 'open' ? open : win).filter(n => (ss || !hs.has(n.s)) && (src === 'open' || fits([...H, n])) && (!H.some(q => q.m === n.m) || held2.has(n.s + ':' + n.f)));
            const sm = ss ? pool.filter(n => hs.has(n.s)) : [], hi = pool.filter(n => n.s > top), rest = (hi.length ? hi : pool).filter(n => !hs.has(n.s));
            const use = sm.length ? sm.concat(rest) : (hi.length ? hi : pool).slice(), from = sm.length || use.length;      // a same-string cell starts its plucks on one
            const max = src === 'open' ? 3 : 4 - h, first = use.length ? (src === 'open' ? oi++ % from : Math.floor(rnd() * from)) : 0;
            if (v4) {
              const lh = H[H.length - 1], close = (pool.filter(n => Math.abs(n.s - lh.s) <= 2 && Math.abs(n.m - lh.m) <= 7 && n.m !== lh.m).length ? pool.filter(n => Math.abs(n.s - lh.s) <= 2 && Math.abs(n.m - lh.m) <= 7 && n.m !== lh.m) : pool.filter(n => Math.abs(n.m - lh.m) <= 9 && n.m !== lh.m));
              for (let j = 0; j < Math.min(p, max); j++) {
                const pc = rot[(ri + j) % rot.length], cand = close.filter(n => !X.some(q => q.s === n.s || q.m === n.m) && fits([...H, ...X, n]));
                if (!cand.length) break;
                cand.sort((a, b) => (mod(a.m) !== pc) - (mod(b.m) !== pc) || Math.abs(a.m - lh.m) - Math.abs(b.m - lh.m) || a.s - b.s); X.push(cand[0]);
              }
            } else {
            for (let j = 0; j < use.length && X.length < Math.min(p, max); j++) { const n = use[(first + j) % use.length]; if (!X.some(q => q.s === n.s) && (src === 'open' || fits([...H, ...X, n]))) X.push(n); }
            if (src === 'rot' && X.length === 1 && last === X[0].m) { const o = use.filter(n => n.m !== last); if (o.length) X = [pick(o)]; }
            X.sort((a, b) => dn ? b.s - a.s : a.s - b.s);
            }
          }
          if (!X.length) continue;
          done = [...H.map(n => Object.assign({h:true}, n)), ...Array.from({length:p}, (_, j) => Object.assign({h:false}, X[j % X.length]))];
          // nor across cells, nor from the end of the phrase back round to its start when it loops
          if (phrHeldHammer(notes.concat(done, wrap ? notes : []))) { done = null; continue; }
          if (at != null && k < at && dir > 0 || k >= A.length - h) dir = -1; else if (k <= 0 || v2 && at != null && k > at) dir = 1;
          at = k; last = X[0].m; if (v4) ri++; break;
        }
      }
      if (!done) return {notes:[], note:'No playable phrase here. Try another position or plucked note.'};
      done.forEach((n, j) => {
        const run = j < h0 ? h0 : p0, jj = j < h0 ? j : j - h0, t3 = tri && run === 3, d = t3 ? 2 / 3 : 1, whole = c.per % 3 === 0;
        notes.push(Object.assign(n, {cell:cn, start:j === 0, bar, gi:jj, gn:run, t:un / c.per, d:d / c.per, tri:t3 ? jj : whole ? Math.round(un) % 3 : -1})); un = t3 && jj === 2 ? Math.round(un + d) : un + d;
      }); cn++;
    }
  }
  return {notes, chords, note, cells, per:c.per};
}
/* ---- motif and variation: a short idea of 3 to 5 picked notes, then the same idea changed one way at a time ----
   Two bars of four statements (two at quarter notes): the idea; a variation (moved up or down the scale, a new rhythm,
   upside down or backwards); the idea moved onto bar 2's chord; and that again with a new ending on the chord's root. */
function motifFor(L){
  const fp = scalePosFor(L); if (!fp) return null;
  const per = phrInfo(L).per, tun = TUNINGS[state.tuning].midi, labels = layerLabels(L), pcs = labels.map(l => mod(L.root + semi(l)));
  const rnd = seeded(['motif', PHR.n, L.root, L.type, fp.lo, per, state.tuning].join('|')), pick = a => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 5; i++) rnd();
  // the position's notes, low to high, each pitch once (with every place it can be fingered)
  const by = new Map(); fp.shape.forEach(q => { const m = tun[q.s] + q.f; if (pcs.includes(mod(m))) (by.get(m) || by.set(m, []).get(m)).push({s:q.s, f:q.f, m}); });
  const U = [...by.keys()].sort((a, b) => a - b);
  if (U.length < 5) return {notes:[], chords:['', ''], note:'Not enough notes in this position for a motif. Try another position.', cells:[], per, kind:'motif', parts:[]};
  const seven = labels.length === 7 && !isArp(L), D = seven ? chordsInScale(L) : null, degs = seven ? [0, pick([3, 4, 4, 5, 1])] : [0, 0];
  const chords = degs.map(g => { const d = seven && D[g]; return d ? (d.stack ? d.name + CHORDS[d.stack].sym : d.name + ' in thirds') : layerTitle(L).replace(/<[^>]+>/g, ''); });
  const rootOf = bar => seven ? pcs[degs[bar]] : pcs[0];
  const tonesOf = bar => seven ? [0, 2, 4].map(k => pcs[(degs[bar] + k) % 7]) : pcs.filter(x => [0, 3, 4, 7].includes(mod(x - pcs[0])));
  // the grid: 16ths, or triplet 8ths. A statement is two beats (four at quarter notes), built a beat at a time from figures
  // that suit the note value picked: long notes and held beats, dotted rhythms, off-beats, now and then a figure over two beats
  const G = per === 3 ? 3 : 4, nS = per === 1 ? 2 : 4, beats = 8 / nS, slots = beats * G;
  const F1 = {1:[[[0], 5], [[], 2.5], [[0, 2], 2], [[2], 1], [[0, 3], .6]],
    2:[[[0, 2], 4], [[0], 2.5], [[2], 2], [[0, 3], 1.5], [[0, 2, 3], 1], [[0, 1, 2], 1], [[], 1.2]],
    3:[[[0, 1, 2], 2.5], [[0, 2], 3], [[0], 1.5], [[1, 2], 1.2], [[2], 1], [[0, 1], .8], [[], .8]],
    4:[[[0, 1, 2, 3], 3], [[0, 2, 3], 2], [[0, 1, 2], 2], [[0, 2], 2], [[0, 3], 1], [[1, 2, 3], 1], [[0, 1, 3], 1], [[2, 3], .8], [[0], .6]]}[per];
  const F2 = per === 3 ? [[[0, 2, 4], 1.5], [[0, 4], 1], [[0, 1, 2, 4], .8]] : per === 4 ? [[[0, 3, 6], 1], [[0, 3, 6, 7], 1], [[0, 2, 6], .8], [[2, 4, 6], .6]] : [[[0, 3, 6], 1], [[0, 6], 1], [[2, 6], .6], [[0, 2, 6], .8]];
  const wpick = a => { let r = rnd() * a.reduce((s, x) => s + x[1], 0); for (const x of a) if ((r -= x[1]) <= 0) return x[0]; return a[a.length - 1][0]; };
  const lo = 3, hi = per === 4 ? 7 : 6;
  const fig = b => { const on = []; for (let k = 0; k < beats; ) { if (k + 2 <= beats && rnd() < .25) { wpick(F2).forEach(u => on.push((b + k) * G + u)); k += 2; } else { wpick(F1).forEach(u => on.push((b + k) * G + u)); k++; } } return on; };
  const okR = on => on.length >= lo && on.length <= hi && on[0] < G;
  const rhythm = () => { let on = fig(0); for (let t = 0; t < 40 && !okR(on); t++) on = fig(0); return okR(on) ? on : [0, Math.floor(slots / 2), slots - G]; };
  // the same rhythm with one beat changed
  const rhythm1 = on => { const b = Math.floor(rnd() * beats), keep = on.filter(u => Math.floor(u / G) !== b), nw = wpick(F1).map(u => b * G + u); return keep.concat(nw).sort((x, y) => x - y); };
  const path = (i0, st, n) => { let i = Math.max(0, Math.min(U.length - 1, i0)); const out = [i]; st.slice(0, n - 1).forEach(x => { let j = i + x; if (j < 0 || j >= U.length) j = i - x; i = Math.max(0, Math.min(U.length - 1, j)); out.push(i); }); return out; };
  const nearPc = (i, tones) => { const c = U.map((m, j) => j).filter(j => tones.includes(mod(U[j]))); return c.length ? c.sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0] : i; };
  // the idea: starts on one of bar 1's chord tones, near the middle, and moves mostly by step
  const on0 = rhythm(), n0 = on0.length;
  const i0 = nearPc(Math.floor(U.length / 2) + Math.floor(rnd() * 3) - 1, tonesOf(0));
  const st = Array.from({length:12}, () => pick([1, 1, 2, -1, -1, -2, 0, 3, -3]));
  if (st.slice(0, n0 - 1).every(x => x === 0)) st[0] = 1;
  const idea = {on:on0, idx:path(i0, st, n0), name:'the idea'};
  const rel = o => o.map(x => x - o[0]).join(), sh8 = G === 3 ? 1 : 2;
  const vars = [
    () => { const sh = pick([1, -1, 2, -2]); return {on:on0, idx:path(i0 + sh, st, n0), name:sh > 0 ? (sh > 1 ? 'a third up' : 'a step up') : (sh < -1 ? 'a third down' : 'a step down')}; },
    () => { let on = on0; for (let t = 0; t < 10 && (rel(on) === rel(on0) || !okR(on)); t++) on = rhythm1(on0); return rel(on) === rel(on0) || !okR(on) ? null : {on, idx:path(i0, st, on.length), name:'new rhythm'}; },
    () => on0[0] + sh8 < G && on0[n0 - 1] + sh8 < slots ? {on:on0.map(u => u + sh8), idx:idea.idx, name:G === 3 ? 'a triplet later' : 'an 8th later'} : null,
    () => st.slice(0, n0 - 1).some(x => x) ? {on:on0, idx:path(i0, st.map(x => -x), n0), name:'upside down'} : null,
    () => new Set(idea.idx).size > 1 ? {on:on0, idx:idea.idx.slice().reverse(), name:'backwards'} : null
  ];
  const sig = S => S.on.join() + '/' + S.idx.join();
  // onto bar 2's chord: the smallest move that starts it on one of that chord's tones (sometimes with a beat of new rhythm)
  const t2 = tonesOf(1), sh2 = [0, 1, -1, 2, -2, 3, -3].find(x => i0 + x >= 0 && i0 + x < U.length && t2.includes(mod(U[i0 + x]))) || 0;
  let on3 = on0; if (rnd() < .35) { const r = rhythm1(on0); if (okR(r)) on3 = r; }
  const moved = {on:on3, idx:path(i0 + sh2, st, on3.length), name:sh2 ? 'moved to the new chord' : on3 === on0 ? 'again' : 'again, new rhythm'};
  // the ending lands on the chord's root, often a note early so it can ring
  const onE = on3.length > 3 && rnd() < .5 ? on3.slice(0, -1) : on3;
  const end = moved.idx.slice(0, onE.length), last = end.length - 1;
  end[last] = nearPc(end[last], [rootOf(1)]);
  if (end.join() === moved.idx.join() || rnd() < .4) { const a = end[last] + (end[last - 1] > end[last] ? -1 : 1), b2 = end[last] - (end[last - 1] > end[last] ? -1 : 1); end[last - 1] = a >= 0 && a < U.length ? a : b2; }
  for (const x of [1, -1, 2, -2]) { if (end.join() !== moved.idx.join()) break; const j = end[last - 1] + x; if (j >= 0 && j < U.length) end[last - 1] = j; }
  const ending = {on:onE, idx:end, name:'new ending'};
  // the variation has to sound different from the idea and from statement 3
  let v2 = null; for (let t = 0; t < 14 && !v2; t++) { v2 = pick(vars)(); if (v2 && (sig(v2) === sig(idea) || sig(v2) === sig(moved))) v2 = null; }
  const NM = {1:'a step up', '-1':'a step down', 2:'a third up', '-2':'a third down', 3:'a fourth up', '-3':'a fourth down'};
  for (const sh of [2, -2, 1, -1, 3, -3]) { if (v2 && sig(v2) !== sig(ending)) break; const c = {on:on0, idx:path(i0 + sh, st, n0), name:NM[sh]}; if (![idea, moved, ending].some(S => sig(S) === sig(c))) v2 = c; }
  const plan = nS === 4 ? [idea, v2 || moved, moved, ending] : [idea, Object.assign({}, ending, {name:'moved, new ending'})];
  // fingering: of the places a pitch can be played, the one nearest the last note
  const notes = []; let prev = null;
  plan.forEach((S, si) => S.idx.forEach((ix, j) => {
    const un = si * slots + S.on[j], d = (j + 1 < S.on.length ? S.on[j + 1] : si + 1 < plan.length ? slots + plan[si + 1].on[0] : slots) - S.on[j], m = U[ix];      // it lasts until the next note
    const q = by.get(m).slice().sort((a, b) => prev ? Math.abs(a.s - prev.s) + Math.abs(a.f - prev.f) / 3 - Math.abs(b.s - prev.s) - Math.abs(b.f - prev.f) / 3 : 0)[0]; prev = q;
    notes.push({s:q.s, f:q.f, m, h:false, cell:si, start:j === 0, bar:Math.floor(un / (4 * G)), gi:0, gn:1, t:un / G, d:d / G, tri:G === 3 ? Math.round(un) % 3 : -1});
  }));
  return {notes, chords, note:'', cells:[], per, kind:'motif', parts:plan.map(S => S.name), roots:[rootOf(0), rootOf(1)]};
}
/* the phrase as tab: one column a note, H or P above it (a motif: the statement's number over its first note) */
function phraseTab(ph){
  const NS = TUNINGS[state.tuning].midi.length, rows = Array.from({length:NS}, (_, j) => NS - 1 - j);      // highest string on top, however many there are
  return `<div class="phtab" tabindex="0" role="img" aria-label="Tab: ${ph.notes.map(n => `${n.h ? 'hammer' : 'pluck'} string ${NS - n.s} fret ${n.f}`).join(', ')}">${[0, 1].map(b => { const ns = ph.notes.map((n, k) => Object.assign({k}, n)).filter(n => n.bar === b);
    return `<div class="phbar"><small>${ph.chords[b]}</small><div class="phcols">${ns.map(n => `<span class="phc${n.h ? ' h' : ' p'}${n.start ? ' st' : ''} g${n.gn}${n.gi ? '' : ' gs'}${n.gi === n.gn - 1 ? ' ge' : ''}" data-phk="${n.k}"><em>${ph.kind === 'motif' ? (n.start ? n.cell + 1 : '') : n.h ? 'H' : 'P'}</em>${rows.map(s => `<i>${n.s === s ? `<b>${n.f}</b>` : ''}</i>`).join('')}<u>${Math.abs(n.t - Math.round(n.t)) < 1e-6 ? Math.round(n.t) - b * 4 + 1 : n.tri === 1 ? '<i class="tr3" title="Triplet">3</i>' : ''}</u></span>`).join('')}</div></div>`; }).join('')}</div>`;
}
function scaleRun(L){
  const fp = scalePosFor(L); if (!fp) return [];
  const tun = TUNINGS[state.tuning].midi, seen = new Set(), up = [];
  fp.shape.map(q => ({s:q.s, f:q.f, m:tun[q.s] + q.f})).sort((a, b) => a.m - b.m || a.s - b.s)
    .forEach(n => { if (!seen.has(n.m)) { seen.add(n.m); up.push(n); } });
  if (state.playCfg.dir === 'down') return up.reverse();      // from the top note down
  if (state.playCfg.dir !== 'updown' || up.length < 2) return up;
  const down = up.slice().reverse().slice(1);                // back down from the top
  return up.concat(state.playCfg.loop ? down.slice(0, -1) : down);   // looping: the next pass starts on the bottom note
}
function scalePlayStop(quiet){
  clearTimeout(sp.timer); cancelAnimationFrame(sp.raf);
  sp.srcs.forEach(s => { try { s.stop(); } catch (e) {} });
  Object.assign(sp, {on:false, ph:false, layerId:null, srcs:[], events:[]});
  if (sp.lit) { sp.lit.classList.remove('playing'); sp.lit = null; }
  if (!quiet) render();
}
function scalePlayStart(L, ph){
  scalePlayStop(true); if (tbp.on) tbStop(true);
  const a = getAudio(); if (!a) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  Object.assign(sp, {on:true, ph:!!ph, layerId:L.id}); const cfg = ph ? PHR : state.playCfg;
  const cycle = t0 => {
    const lay = state.layers.find(x => x.id === sp.layerId);
    const phx = ph && lay && lay.pos ? phraseFor(lay) : null, run = lay && lay.pos ? (ph ? (phx || {notes:[]}).notes : scaleRun(lay)) : [];
    if (!sp.on || !run.length) { scalePlayStop(); return; }
    const spb = 60 / cfg.bpm, dt0 = spb / cfg.per, span = ph ? 8 * spb : run.length * dt0;
    const tone = cfg.tone || 'ring', turn = ph && PHR.turn, onStr = [];
    run.forEach((n, k) => {
      const dt = ph ? n.d * spb : dt0, when = t0 + (ph ? n.t * spb : k * dt0), src = a.createBufferSource(), g = a.createGain();
      let stopAt = 0;
      { const v = gsVoice(n.m, gsNow()); src.buffer = v.b; src.playbackRate.value = v.r; } src.connect(g);
      if (tone === 'ring' && n.h) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; g.gain.value = 0.3; g.connect(lp); lp.connect(master); }      // a hammer has no pick attack
      else if (tone === 'ring') { g.gain.value = 0.32; g.connect(master); }
      else if (tone === 'stacc') {
        // staccato: full tone, cut off about three quarters of the way to the next note, with a soft release
        const len = Math.max(0.1, Math.min(0.5, dt * 0.75));
        g.gain.setValueAtTime(0.32, when); g.gain.setTargetAtTime(0, when + len, 0.03);
        g.connect(master); stopAt = when + len + 0.15;
      } else {
        // palm-muted: dull (low-passed) and dies away fast
        const lp = a.createBiquadFilter(), f = 440 * Math.pow(2, (n.m - 69) / 12);
        lp.type = 'lowpass'; lp.frequency.value = Math.min(1600, f * 3.5); lp.Q.value = 0.7;
        const len = Math.min(0.09, dt * 0.8);
        g.gain.setValueAtTime(0.5, when); g.gain.setTargetAtTime(0, when + len, 0.04);
        g.connect(lp); lp.connect(master); stopAt = when + len + 0.3;
      }
      if (ph && onStr[n.s]) { const o = onStr[n.s]; if (!o.stop || o.stop > when) { o.g.gain.setTargetAtTime(0, when, 0.012); try { o.src.stop(when + 0.08); } catch (e) {} } }
      onStr[n.s] = {src, g, stop:stopAt};
      src.start(when); if (stopAt) src.stop(stopAt);
      sp.srcs.push(src); sp.events.push({t:when, s:n.s, f:n.f, k});
    });
    if (turn) {       // the same length again, with only a click: your turn
      const t1 = t0 + span; sp.events.push({t:t1, s:-1, f:-1, k:-1});
      for (let k = 0; k < 8; k++) { const cs = a.createBufferSource(), g = a.createGain(); cs.buffer = clickBuf(k % 4 ? 'beat' : 'acc'); g.gain.value = 0.25; cs.connect(g); g.connect(master); cs.start(t1 + k * spb); sp.srcs.push(cs); }
    }
    const end = t0 + span * (turn ? 2 : 1);
    sp.srcs = sp.srcs.slice(-200); sp.events = sp.events.filter(e => e.t > a.currentTime - 1);
    // queue the next pass shortly before this one ends, or finish
    sp.timer = setTimeout(() => { if (!sp.on) return; if (cfg.loop) cycle(end); else sp.timer = setTimeout(() => scalePlayStop(), 400); }, Math.max(0, (end - a.currentTime - 0.25) * 1000));
  };
  cycle(a.currentTime + 0.06);
  // light up the note being played
  const paint = () => {
    if (!sp.on) return;
    const now = a.currentTime - avLag(); let cur = null;
    for (const e of sp.events) if (e.t <= now + 0.01) cur = e;
    const el = cur ? document.querySelector(`.cell[data-s="${cur.s}"][data-f="${cur.f}"]`) : null;
    if (el !== sp.lit) { if (sp.lit) sp.lit.classList.remove('playing'); if (el) el.classList.add('playing'); sp.lit = el; }
    else if (el && !el.classList.contains('playing')) el.classList.add('playing');   // the neck was redrawn
    if (ph) {
      const k = cur ? cur.k : -2, was = document.querySelector('.phc.on'), col = document.querySelector(`.phc[data-phk="${k}"]`), tab = document.querySelector('.phtab');
      if (was !== col) { if (was) was.classList.remove('on'); if (col) { col.classList.add('on'); if (tab.scrollWidth > tab.clientWidth) tab.scrollLeft = col.getBoundingClientRect().left - tab.getBoundingClientRect().left + tab.scrollLeft - tab.clientWidth / 3; } }
      if (tab) tab.classList.toggle('turn', k === -1);
    }
    sp.raf = requestAnimationFrame(paint);
  };
  sp.raf = requestAnimationFrame(paint);
  render();
}
/* changing speed, note value or direction while playing: start again from the bottom with the new settings */
function scalePlayRestart(){ if (!sp.on) return; const L = state.layers.find(x => x.id === sp.layerId); if (L) scalePlayStart(L, sp.ph); }
/* ---- favorite phrases: everything that makes the phrase (notes, spot, settings) and the tempo you last had it at ---- */
const PHRKEY = 'fretboard-atlas-phrases-v1';
const phrFavOk = f => f && typeof f === 'object' && SCALES[f.type] && f.type !== 'chromatic' && TUNINGS[f.tuning] && num(f.root, 0, 11, -1) >= 0 && PHR_TECH[f.tech] && PHR_PLUCK[f.pluck]
  && num(f.n, 1, PHR_MAX, 0) && [1, 2, 3, 4, 6].includes(f.per) && num(f.bpm, 30, 300, 0) && [undefined, 1, 2, 3, 4].includes(f.v) && [undefined, true, false].includes(f.same) && [undefined, 'motif'].includes(f.kind) && f.pos && num(f.pos.f, 0, 24, -1) >= 0 && num(f.pos.s, 0, 5, -1) >= 0 && ['box', 'nps'].includes(f.pos.style) && [undefined, 1, -1].includes(f.pos.d);
let phrFavs = [];
try { const x = JSON.parse(localStorage.getItem(PHRKEY)); if (Array.isArray(x)) phrFavs = x.filter(phrFavOk); } catch (e) {}
function storePhr(){ syncDirty(); try { localStorage.setItem(PHRKEY, JSON.stringify(phrFavs)); } catch (e) { toast('Could not save: the browser storage is full.'); } }
const phrBase = f => [f.root, f.type, f.pos.s || 0, f.pos.f, f.pos.d || 0, f.pos.style === 'nps' ? 'nps' : 'box', f.tuning, f.tech, f.pluck, f.n, f.per].join('|') + (f.same ? '|s' : '') + (f.kind === 'motif' ? '|motif' : '');
const phrKey = f => phrBase(f) + (f.v >= 2 ? '|' + f.v : '');
const phrSpot = L => Object.assign({root:L.root, type:L.type, pos:Object.assign({s:L.pos.s || 0, f:L.pos.f, style:L.pos.style === 'nps' ? 'nps' : 'box'}, L.pos.d ? {d:L.pos.d} : {}), tuning:state.tuning, tech:PHR.tech, pluck:PHR.pluck, n:PHR.n, per:PHR.per, bpm:PHR.bpm, same:!!PHR.same}, PHR.kind === 'motif' ? {kind:'motif'} : {});
/* the note value and the generator in use. Triples and combos are on the triplet pulse (or sextuplets), so they play at the same speed.
   v4: rotating plucks follow the bar's chord in a pattern, close to the hammered notes, and the hammers move in a steady sequence.
   A favorite from before that keeps the rhythm and the notes it was saved with. */
const phrUsesTrip = tech => tech === '3' || tech === 'mix';
const phrTrip = () => PHR.kind !== 'motif' && phrUsesTrip(PHR.tech);       // motifs are in straight time, or triplets, as you pick
const phrNewest = (tech, per, pluck) => pluck === 'rot' ? 4 : tech === 'mix' && per % 3 ? 3 : 2;
function phrInfo(L){
  const s = phrSpot(L), three = phrTrip();
  for (const p of three ? [PHR.trip, PHR.per] : [PHR.per]) if (PHR.old && PHR.old === phrBase(Object.assign(s, {per:p}))) return {per:p, v:PHR.oldV};
  const per = three ? PHR.trip : PHR.per; return {per, v:PHR.kind === 'motif' ? 1 : phrNewest(PHR.tech, per, PHR.pluck)};
}
const phrNow = L => Object.assign(phrSpot(L), phrInfo(L));
const phrFavOf = L => { const k = phrKey(phrNow(L)); return phrFavs.find(f => phrKey(f) === k); };
function phrFavTempo(L){ const f = L.pos && phrFavOf(L); if (f && f.bpm !== PHR.bpm) { f.bpm = PHR.bpm; storePhr(); } }
const phrFavName = f => `${scaleTitle(f.root, f.type).replace(/<[^>]+>/g, '')} · fret ${f.pos.f}`;
function phrFavHtml(L, i){
  const cur = phrFavOf(L);
  return phrFavs.length ? phrFavs.map((f, k) => `<div class="phfav"><button type="button" class="btn${f === cur ? ' sel' : ''}" data-act="spfavgo" data-i="${i}" data-v="${k}" aria-pressed="${f === cur}"><b>#${f.n} · ${f.kind === 'motif' ? 'Motif' : PHR_TECH[f.tech][0] + ' · ' + PHR_PLUCK[f.pluck]}</b><small>${phrFavName(f)} · ${PER_NAMES[f.per]} at ${f.bpm} bpm${f.tuning === state.tuning ? '' : ' · ' + TUNINGS[f.tuning].name}</small></button><button type="button" class="ib" data-act="spfavdel" data-i="${i}" data-v="${k}" aria-label="Remove phrase ${f.n} from favorites">✕</button></div>`).join('')
    : '<span class="info">Tap ☆ beside a phrase number to keep it here.</span>';
}
/* the parts that follow the phrase number, redrawn on their own while it is being typed */
const phrOut = (L, ph) => `${ph.note ? `<span class="info">${ph.note}</span>` : ''}${ph.notes.length ? phraseTab(ph) : ''}${ph.parts && ph.notes.length ? `<span class="info phparts">${ph.parts.map((p, k) => `<b>${k + 1}</b> ${p}`).join(' &middot; ')}</span>` : ''}`;
const phrStar = (L, i, ph) => { const on = !!phrFavOf(L); return `<button type="button" class="chip${on ? ' sel' : ''}" data-act="spfav" data-i="${i}" aria-pressed="${on}" aria-label="${on ? 'Remove from favorites' : 'Add to favorites'}"${ph.notes.length ? '' : ' disabled'}>${on ? '★ Favorite' : '☆ Favorite'}</button>`; };
let phrResume = false;       // it was playing when you started typing a number
function phrTyped(el){
  const L = state.layers[+el.dataset.i], n = parseInt(el.value.replace(/\D/g, ''), 10); if (!L || !L.pos || !(n >= 1)) return;
  if (sp.on && sp.ph) { phrResume = true; scalePlayStop(true); const p = panel.querySelector('[data-act="splay"][data-k="ph"][aria-pressed="true"]'); if (p) { p.textContent = '▶ Play the phrase'; p.classList.remove('primary'); p.setAttribute('aria-pressed', 'false'); } }
  PHR.n = Math.min(PHR_MAX, n); save();
  const box = el.closest('.phr'), ph = phraseFor(L); if (!box || !ph) return;
  box.querySelector('.phout').innerHTML = phrOut(L, ph); box.querySelector('.phstar').innerHTML = phrStar(L, +el.dataset.i, ph); box.querySelector('[data-act="spn"][data-v="-1"]').disabled = PHR.n <= 1; box.querySelector('[data-act="splay"]').disabled = !ph.notes.length;
  const fl = box.querySelector('.phfavs'); if (fl) fl.innerHTML = phrFavHtml(L, +el.dataset.i);
}
/* play, tempo and settings for one player: the scale (k '') or the phrase (k 'ph'). Each keeps its own. */
function playCtl(i, L, k, what){
  const c = k ? Object.assign({}, PHR, {per:phrInfo(L).per}) : state.playCfg, three = k && phrTrip(), on = sp.on && sp.ph === !!k && sp.layerId === L.id, at = `data-i="${i}" data-k="${k}"`;
  const nps = (c.bpm * c.per / 60).toFixed(1).replace(/\.0$/, '');
  const top = `<button type="button" class="btn${on ? ' primary' : ''}" data-act="splay" ${at} aria-pressed="${on}">${on ? '■ Stop' : `▶ Play the ${what}`}</button>
    <span class="sp-tempo"><button type="button" class="ib" data-act="spbpm" ${at} data-v="-5" aria-label="${what}: 5 bpm slower">−5</button>
      <b>${c.bpm}</b> bpm
      <button type="button" class="ib" data-act="spbpm" ${at} data-v="5" aria-label="${what}: 5 bpm faster">+5</button></span>`;
  const adj = `${fold(k ? 'phset' : 'splay', 'Adjust', `${PER_NAMES[c.per]} · ${k ? '' : (c.dir === 'updown' ? 'up and down' : c.dir === 'down' ? 'down' : 'up') + ' · '}${{ring:'ring', stacc:'staccato', mute:'muted'}[c.tone || 'ring']}${c.loop ? ' · loop' : ''}`, `<div class="row"><div class="seg" aria-label="Note value">${(three ? [3, 6] : [1, 2, 3, 4]).map(p => `<button type="button" data-act="spper" ${at} data-v="${p}" aria-pressed="${c.per === p}" title="${PER_NAMES[p]}">${three ? PER_NAMES[p] : ['♩', '♪', '3', '16'][p - 1]}</button>`).join('')}</div>
    ${k ? '' : `<div class="seg" aria-label="Direction"><button type="button" data-act="spdir" data-i="${i}" data-v="up" aria-pressed="${c.dir !== 'updown' && c.dir !== 'down'}">Up</button><button type="button" data-act="spdir" data-i="${i}" data-v="down" aria-pressed="${c.dir === 'down'}">Down</button><button type="button" data-act="spdir" data-i="${i}" data-v="updown" aria-pressed="${c.dir === 'updown'}">Up &amp; down</button></div>`}
    <div class="seg" aria-label="Sound">${[['ring', 'Ring', 'Let each note ring'], ['stacc', 'Staccato', 'Short, separated notes'], ['mute', 'Muted', 'Palm-muted: dull and short']].map(([v, t, h]) => `<button type="button" data-act="sptone" ${at} data-v="${v}" aria-pressed="${(c.tone || 'ring') === v}" title="${h}">${t}</button>`).join('')}</div>
    <button type="button" class="chip${c.loop ? ' sel' : ''}" data-act="sploop" ${at} aria-pressed="${c.loop}">↻ Loop</button>
    <button type="button" class="chip" data-act="spmetro" ${at} title="Use the metronome's tempo">= metronome (${state.metro.bpm})</button></div>`)}
    <span class="hint tip">${PER_NAMES[c.per]} at ${c.bpm} bpm · ${nps} notes a second</span>`;
  return {top, adj};
}
function scalePlayHtml(i, L, arp){
  const ph = phraseFor(L), sg = (k, v, t, on2, h) => `<button type="button" data-act="${k}" data-i="${i}" data-v="${v}" aria-pressed="${on2}"${h ? ` title="${h}"` : ''}>${t}</button>`;
  const s = playCtl(i, L, '', arp ? 'arpeggio' : 'scale'), p = playCtl(i, L, 'ph', 'phrase');
  const mo = PHR.kind === 'motif';
  const phUi = !ph ? '' : fold('phr', 'Practice phrases', `#${PHR.n} · ${mo ? 'Motif' : PHR_TECH[PHR.tech][0]} · ${PHR.bpm} bpm`, `<div class="phr">
    <div class="row"><div class="seg" aria-label="Kind of phrase">${sg('spkind', 'hp', 'Hammer &amp; pluck', !mo, 'Fret-hand hammers answered by plucks')}${sg('spkind', 'motif', 'Motif &amp; variation', mo, 'A short idea, then the same idea changed one way at a time')}</div></div>
    ${mo ? '' : `<div class="row"><div class="seg wrapseg" aria-label="Technique">${Object.entries(PHR_TECH).map(([k, [t, h]]) => sg('sptech', k, t, PHR.tech === k, h)).join('')}</div>
      <div class="seg wrapseg" aria-label="What is plucked">${Object.entries(PHR_PLUCK).map(([k, t]) => sg('sppluck', k, t, PHR.pluck === k)).join('')}</div>
      ${PHR.pluck === 'held' ? '' : `<button type="button" class="chip${PHR.same ? ' sel' : ''}" data-act="spsame" data-i="${i}" aria-pressed="${!!PHR.same}" title="Now and then, pluck a string you just hammered on">Same string sometimes</button>`}</div>`}
    <div class="row"><span class="phn">Phrase <button type="button" class="ib" data-act="spn" data-i="${i}" data-v="-1" aria-label="Previous phrase"${PHR.n <= 1 ? ' disabled' : ''}>◀</button><input class="task-in" id="phn-${L.id}" data-act="spnum" data-i="${i}" type="text" inputmode="numeric" enterkeyhint="done" maxlength="6" autocomplete="off" aria-label="Phrase number" value="${PHR.n}"><button type="button" class="ib" data-act="spn" data-i="${i}" data-v="1" aria-label="Next phrase"${PHR.n >= PHR_MAX ? ' disabled' : ''}>▶</button></span>
      <span class="phstar">${phrStar(L, i, ph)}</span></div>
    <div class="row">${p.top}
      <button type="button" class="chip${PHR.turn ? ' sel' : ''}" data-act="spturn" data-i="${i}" aria-pressed="${PHR.turn}" title="After each phrase, the same length with only a click">Your turn</button></div>
    <div class="phout">${phrOut(L, ph)}</div>
    ${mo ? `<span class="hint tip">Each number starts a statement: the idea, then the same idea changed one way. Listen for what stays the same. Then play the idea yourself and make your own changes to it: that's how a solo is built. A phrase number always gives the same phrase in this spot.</span>` : `<span class="hint tip">H: hammer it with the fretting hand alone, no pick. P: pluck it. Start slow enough that every hammer is as loud as the pluck. A phrase number always gives the same phrase in this spot. ${PHR_TECH[PHR.tech][1].replace(/^./, c => c.toUpperCase())}.</span>`}
    ${p.adj}
    ${fold('phfav', 'Favorites', phrFavs.length || '', `<div class="phfavs">${phrFavHtml(L, i)}</div>`)}</div>`);
  return `<div class="splay">${s.top}${s.adj}</div>${phUi}`;
}function strumMidis(midis, gap = .035, force){ preview(() => midis.slice().sort((a, b) => a - b).forEach((m, k) => pluck(m, k * gap, force))); }
/* chords one after another, each let go as the next comes in */
function chordSeq(list, step = .9){ preview(() => list.forEach((ms, k) => ms.slice().sort((a, b) => a - b).forEach((m, j) => pluck(m, k * step + j * .03, true, null, null, k < list.length - 1 ? step - j * .03 : 0)))); }
function chordMidis(rootPc, type){ const base = 48 + mod(rootPc); return CHORDS[type].labels.map(l => base + lab(l).semi); }

