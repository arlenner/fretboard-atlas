/* Fretboard Atlas · The sound engine: how a tab plays, live (the speakers) or offline (a WAV, a stem). The transport (tbp),
   tbStart / tbStop, tbEngine (a lane's chain: pedals, envelopes, fader, pan, sends, into the Master), envelope curves, the
   made-up reverb rooms, and the neck taps that go through their track's chain.
   Moved out of tab.js (the model and the editor stay there). One of the app's scripts, loaded in order by index.html right
   after tab.js; they share one scope (see js/README.md). */
"use strict";

/* ---- playing it: legato notes (h p /) have no pick attack, a slide glides, a bend rises, a new note on a string stops the last ---- */
const tbp = {on:false, srcs:[], events:[], timer:0, raf:0, lit:[], k:-1};
function tbStop(quiet){
  if (LiveBounce.on) LiveBounce.cancel();      // Stop ends a real-time bounce too (livebounce.js)
  let rk = null; try { rk = rec; } catch (e) {} if (rk && rk.owned === 'track' && tbp.on) { takeStop(); return; }      // stopping the tab stops a recording onto a track
  if (tbp.on && typeof midiRecEnd === 'function') midiRecEnd();      // a MIDI recording ends with the song (before the clock stops)
  if (tbp.mix) { mixKill(tbp.mix); Object.values(tbp.mix).forEach(m => { try { m.g.disconnect(); } catch (e) {} }); } tbp.mix = {}; if (tbp.ret) Object.values(tbp.ret).forEach(r => { try { r.g.disconnect(); } catch (e) {} }); tbp.ret = null; loudOff(); if (tbp.on) wamHush(); Object.values(wamI).forEach(W => { W.dest = null; });
  clearTimeout(tbp.timer); cancelAnimationFrame(tbp.raf); arrMeters(false);
  tbp.srcs.forEach(s => { try { s.stop(); } catch (e) {} });
  tbp.lit.forEach(e => e.classList.remove('playing'));
  Object.assign(tbp, {on:false, srcs:[], events:[], lit:[], k:-1});
  document.querySelectorAll('.tbc.on').forEach(e => e.classList.remove('on'));
  if (!quiet) render();
}
/* the song's tick at an audio-clock time, while it plays (the pass that was playing then; on the tempo map) */
function tbpTick(t){
  const T = tbTab(); if (!tbp.on || !tbp.spt || !T) return null; const P = tbp.passes.filter(p => p.base <= t).pop() || {base:tbp.base, tk0:tbp.tk0};
  return Tempo.tick(T, Tempo.sec(T, P.tk0) + (t - P.base));
}
/* an envelope's value at a tick: flat before the first point and after the last, a straight line between */
/* how an envelope goes from a point to the next: a line, smooth (an S), fast then slow, slow then fast, or held until the next */
const ENV_CV = {'':'Line', s:'Smooth', f:'Fast', w:'Slow', h:'Hold'};
function envShape(c, x){ if (typeof c === 'number') return c > 0 ? 1 - Math.pow(1 - x, 1 + 6 * c) : Math.pow(x, 1 - 6 * c);      // a bend: early (> 0) or late (< 0)
  return c === 's' ? (1 - Math.cos(Math.PI * x)) / 2 : c === 'f' ? 1 - (1 - x) * (1 - x) : c === 'w' ? x * x : c === 'h' ? (x >= 1 ? 1 : 0) : x; }
/* the envelope as a line to draw: each curve in small steps (lg: on a log scale, as the filter's cutoff is) */
function envPts(E, end, lg){ const out = [[0, E[0][1]]]; E.forEach((q, k) => { const nx = E[k + 1]; out.push([q[0], q[1]]); if (nx && q[2]) for (let i = 1; i < 16; i++) { const tk = q[0] + (nx[0] - q[0]) * i / 16; out.push([tk, envAt(E, tk, lg)]); } }); out.push([end, E[E.length - 1][1]]); return out; }
function envAt(pts, tick, lg){
  if (!pts || !pts.length) return null; if (tick <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) if (tick <= pts[k][0]) { const [t0, v0, c] = pts[k - 1], [t1, v1] = pts[k]; if (t1 === t0) return v1; const s = envShape(c, (tick - t0) / (t1 - t0));
    return lg && v0 > 0 && v1 > 0 ? v0 * Math.pow(v1 / v0, s) : v0 + (v1 - v0) * s; }      // the cutoff moves in octaves (as it's drawn, and as a straight line plays)
  return pts[pts.length - 1][1];
}
/* a room, made on the spot: noise dying away over `size` seconds, a little different left and right */
const revIRs = new Map();
function revIR(a, size){
  const key = a.sampleRate + ':' + size.toFixed(1); let b = revIRs.get(key); if (b && b.ctx === a) return b.buf;
  const n = Math.floor(a.sampleRate * size), buf = a.createBuffer(2, n, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3) * (i < a.sampleRate * 0.004 ? i / (a.sampleRate * 0.004) : 1); }
  revIRs.set(key, {ctx:a, buf}); return buf;
}
/* the sound of a tab, on any audio context: live (the speakers) or offline (a WAV). S: {srcs, mix, dr, au} it fills in. */
/* a note tapped on the neck goes through its track's pedals, volume and pan, as it sounds when the tab plays (it used to
   go straight to the speakers, so a delay or reverb was only heard on playback). Playing: into the track as it plays. */
let tbPv = null;
function tbTapDest(){
  const T = tbTab(), a = getAudio(), L = T && tbMixGet(T, (tbTrack(T) || {id:0}).id); if (!T || !L || !a) return master;      // (the track being written, even with the master picked)
  if (tbp.on && tbp.mix && tbp.mix[L.id]) return tbp.mix[L.id].in;
  dspLoad(a); const key = L.id + '|' + JSON.stringify(L.fx || null) + '|' + L.vol + '|' + L.pan + '|' + T.bpm + '|' + JSON.stringify(T.mfx || null) + '|' + T.mvol + '|' + dspReady(a);
  if (!tbPv || tbPv.key !== key || tbPv.a !== a) {
    if (tbPv) { mixKill(tbPv.S.mix); Object.values(tbPv.S.mix).forEach(m => { try { m.g.disconnect(); if (m.p) m.p.disconnect(); } catch (e) {} }); }      // the old one's tail rings out as it's cut: fine, it's a tap
    const S = {srcs:[], mix:{}, dr:0, au:0}; tbPv = {key, a, S, id:L.id, inp:tbEngine(a, bus, S).out(L, T)};      // (through the master, as it plays)
  }
  return tbPv.inp;
}
function tbEngine(a, M, S){
  let REG = Infinity;      // the end of the region being looped (a tick): nothing starts there or after, and what rings stops
  /* each track's way out: its effects, then volume and pan */
  const out = (L, T) => {
    let m = S.mix[L.id]; if (m) return m.in;
    const F = fxOf(L), node = {}, beat = 60 / T.bpm;
    let n = a.createGain(); const inp = n;
    // the pedals, in order; a bypassed one is left out. node.p[id]: each pedal's parts (for live changes); node.filter, drv, dly, rev: the first of each (for envelopes)
    node.p = {}; node.slots = [];
    F.chain.forEach(P => { if (!P.on) return; const o = node.p[P.id] = {};
      if (P.k === 'filter') { const f = a.createBiquadFilter(); f.type = P.type; f.frequency.value = P.f; f.Q.value = P.q; n.connect(f); n = f; o.filter = f; node.filter = node.filter || f; }
      else if (P.k === 'eq') [['lo', 'lowshelf', 120], ['mid', 'peaking', 1000], ['hi', 'highshelf', 7000]].forEach(([k, ty, fq]) => { const f = a.createBiquadFilter(); f.type = ty; f.frequency.value = fq; f.gain.value = P[k]; if (ty === 'peaking') f.Q.value = 0.9; n.connect(f); n = f; o[k] = f; });
      else if (P.k === 'drive') { const pre = a.createGain(), sh = a.createWaveShaper(), post = a.createGain(), c = new Float32Array(2048); for (let k = 0; k < 2048; k++) { const x = k / 1023.5 - 1; c[k] = Math.tanh(x * 3) / Math.tanh(3); } sh.curve = c; sh.oversample = '2x'; pre.gain.value = 1 + P.amt * 12; post.gain.value = 1 / (1 + P.amt * 3); n.connect(pre); pre.connect(sh); sh.connect(post); n = post; o.drv = pre; o.drvPost = post; node.drv = node.drv || pre; }
      else if (P.k === 'comp') { const c = a.createDynamicsCompressor(); c.threshold.value = P.th; c.ratio.value = P.ratio; c.attack.value = 0.005; c.release.value = 0.15; n.connect(c); n = c; o.comp = c; }
      else if (P.k === 'plug') { const sIn = a.createGain(), sOut = a.createGain(), key = L.id + ':' + P.id; n.connect(sIn); node.slots.push({key, url:P.url, sIn, sOut}); wamFxWire(a, key, P, sIn, sOut); n = sOut; }      // a plugin
      else if (P.k === 'delay') { const sum = a.createGain(), d = a.createDelay(4), fb = a.createGain(), w = a.createGain(); d.delayTime.value = Math.min(3.9, beat * FX_SYNC[P.sync]); fb.gain.value = P.fb; w.gain.value = P.mix; n.connect(sum); n.connect(d); d.connect(fb); fb.connect(d); d.connect(w); w.connect(sum); n = sum; o.dly = w; o.dfb = fb; o.dtime = d; node.dly = node.dly || w; }      // the sound, and its echoes on top
      else if (P.k === 'reverb') { const sum = a.createGain(), cv = a.createConvolver(), w = a.createGain(); cv.buffer = revIR(a, P.size); w.gain.value = P.mix; n.connect(sum); n.connect(cv); cv.connect(w); w.connect(sum); n = sum; o.rev = w; node.rev = node.rev || w; }
      else if (P.k === 'lim') { const l = limNode(a, P); n.connect(l.inp); n = l.out; o.lim = l; }      // the limiter (the master's)
    });
    // then its fader and pan, into the master (the master itself, and a stem, straight out)
    const g = a.createGain(), p = a.createStereoPanner ? a.createStereoPanner() : null, to = L.id === -1 || S.dry ? (S.to ? S.to(L) : M) : out(tbMst(T), T); g.gain.value = L.vol * Groups.vol(T, L); n.connect(g); const sends = Sends.wire(a, S, T, L, g, to);      // to the shared reverb and delay (sends.js)
    if (p) { p.pan.value = L.pan; g.connect(p); p.connect(to); } else g.connect(to);
    const live = typeof OfflineAudioContext === 'undefined' || !(a instanceof OfflineAudioContext);
    let an = null; if (live) { an = a.createAnalyser(); an.fftSize = 512; (p || g).connect(an); }      // its level, for the meter (live only)
    if (live && L.id === -1 && S.loud) loudTap(a, p || g);      // the master's loudness, as it plays
    m = S.mix[L.id] = {in:inp, g, p, node, an, sends}; return inp;
  };
  /* a track's envelopes, from tick tk0 for as long as this pass lasts */
  const env = (L, tk0, tk1, at) => {
    const m = S.mix[L.id], E = L.env; if (!m || !E) return;
    const prm = {vol:m.g.gain, pan:m.p && m.p.pan, cut:m.node.filter && m.node.filter.frequency, drv:m.node.drv && m.node.drv.gain, dly:m.node.dly && m.node.dly.gain, rev:m.node.rev && m.node.rev.gain};
    for (const k in E) {
      const P = prm[k], pts = E[k]; if (!P || !pts.length) continue;
      const map = v => k === 'drv' ? 1 + v * 12 : v, t0 = at(tk0);
      const lg = k === 'cut';      // the cutoff: in octaves
      try { P.cancelScheduledValues(t0); P.setValueAtTime(map(envAt(pts, tk0, lg)), t0);
        for (let j = 1; j < pts.length; j++) { const a0 = Math.max(pts[j - 1][0], tk0), a1 = Math.min(pts[j][0], tk1), c = pts[j - 1][2] || ''; if (a1 <= a0) continue;
          if (!c && a1 === pts[j][0]) { if (k === 'cut') P.exponentialRampToValueAtTime(Math.max(20, pts[j][1]), at(a1)); else P.linearRampToValueAtTime(map(pts[j][1]), at(a1)); continue; }
          const n = 24, arr = new Float32Array(n + 1); for (let i = 0; i <= n; i++) arr[i] = map(envAt(pts, a0 + (a1 - a0) * i / n, lg)); P.setValueCurveAtTime(arr, at(a0) + 1e-4, at(a1) - at(a0) - 1e-4); } } catch (e) {}
    }
  };
  /* an audio track: each clip (each of its repeats) from where the tab starts, faded in and out as it's set; returns the tick its last clip ends.
     A take of a stack that isn't the one playing is left out; past the end of a region being looped, cut. */
  const aud = (L, tk0, at, T, dest, pf) => { let end = tk0; const sk0 = Tempo.sec(T, tk0); (L.clips || []).forEach(c => { if (c.alt) return; const A = tbAudGet(c.take); if (!A) return; const one = tbClipDur(c), rep = tbRepOfC(c), cs = Tempo.sec(T, c.at);
    for (let r = 0; r < rep; r++) { const S0 = cs + r * one, s0 = Tempo.tick(T, S0), e1 = Tempo.tick(T, S0 + one), e = Math.min(e1, REG), dur = Tempo.sec(T, e) - S0; end = Math.max(end, e1); if (e <= tk0 || dur <= 0) continue;      // (a clip is seconds long: where it ends in the song depends on the tempo under it)
      const skip = Math.max(0, sk0 - S0), s = a.createBufferSource(), g = a.createGain(); s.buffer = A.buf; s.connect(g); g.connect(dest);
      const T0 = at(s0), t0 = at(Math.max(s0, tk0)), fi = Math.min(c.fi || 0, one / 2), fo = Math.min(c.fo || 0, one / 2), lvl = x => Math.min(1, fi ? x / fi : 1, fo ? (one - x) / fo : 1);
      g.gain.setValueAtTime(Math.max(0, lvl(skip)), t0); if (fi && skip < fi) g.gain.linearRampToValueAtTime(1, T0 + fi);      // fade in
      if (fo) { const f0 = Math.max(t0, T0 + one - fo); g.gain.setValueAtTime(Math.max(0, lvl(f0 - T0)), f0); g.gain.linearRampToValueAtTime(0, T0 + one); }      // fade out
      if (pf && s.detune) pf(s.detune, Math.max(s0, tk0), e - Math.max(s0, tk0)); s.start(t0, c.off + skip, dur - skip); S.srcs.push(s); S.au = (S.au || 0) + 1; } }); return end; };
  const click = (when, acc) => { const cs = a.createBufferSource(), g = a.createGain(); cs.buffer = clickBuf(acc ? 'acc' : 'beat'); g.gain.value = 0.25; cs.connect(g); g.connect(M); cs.start(when + (S.clk || 0)); S.srcs.push(cs); };      // (as late as the master is, so it's with the music)
  /* the guitar: rings until the next note on its string, a rest or a mute */
  const gtr = (cols, k0, st, at, sp, dest, pf, L) => {      // sp(tick, ticks): how long that lasts (seconds), on the tempo map
    const tun = tunOf(L), snd = gsOf(L), onStr = [], lastF = [];
    cols.slice(0, k0).forEach(c => c.n.forEach(q => { if (q.t !== 'x') lastF[q.s] = q.f; }));
    const cut = (o, when) => { if (!o.stop || o.stop > when) { o.g.gain.setTargetAtTime(0, when, 0.012); try { o.src.stop(when + 0.08); } catch (e) {} } };
    cols.slice(k0).forEach((c, j) => {
      if (st[k0 + j] >= REG) return;      // past the end of the region being looped
      const t = at(st[k0 + j], 1), dt = sp(st[k0 + j], c.d);      // (a column's notes together: humanized as one strum)
      if (!c.n.length) onStr.forEach((o, s) => { if (o) { cut(o, t); onStr[s] = null; } });      // a rest stops everything
      c.n.forEach(q => {
        const m = tun[q.s] + q.f, harm = q.t === 'n' || q.t === 'a', src = harm ? a.createOscillator() : a.createBufferSource(), g = a.createGain(), bend = q.t === 'b';
        const nd = tbTouch(a, dest, q, t, S);      // how it's played
        let stopAt = 0, rate = 1;
        if (harm) { src.type = q.t === 'a' ? 'triangle' : 'sine'; src.frequency.value = 440 * Math.pow(2, (tbHarmPitch(q, tun) - 69) / 12); }
        else { const v = gsVoice(bend ? m + 2 : m, snd); src.buffer = v.b; rate = v.r; src.playbackRate.value = rate; }
        src.connect(g); if (pf && src.detune) pf(src.detune, st[k0 + j], Math.max(c.d, 2 * TQ));
        if (harm) {      // a harmonic: a pure, bell-like tone that rings a long time
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(q.t === 'a' ? 0.2 : 0.26, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 2.4); g.connect(nd); stopAt = t + 2.5;
        } else if (q.t === 'x') {
          const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
          g.gain.setValueAtTime(0.5, t); g.gain.setTargetAtTime(0, t + 0.02, 0.02); g.connect(lp); lp.connect(nd); stopAt = t + 0.25;
        } else if (c.pm) {
          const lp = a.createBiquadFilter(), fq = 440 * Math.pow(2, (m - 69) / 12), len = Math.min(0.14, dt * 0.85);
          lp.type = 'lowpass'; lp.frequency.value = Math.min(1600, fq * 3.5); lp.Q.value = 0.7;
          g.gain.setValueAtTime(0.5, t); g.gain.setTargetAtTime(0, t + len, 0.04); g.connect(lp); lp.connect(nd); stopAt = t + len + 0.3;
        } else if (q.t === 'h' || q.t === 'p' || q.t === 's') { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; g.gain.value = 0.3; g.connect(lp); lp.connect(nd); }
        else { g.gain.value = 0.32; g.connect(nd); }
        if (q.dy === 'g' && !harm && q.t !== 'x') { const e2 = t + Math.min(0.16, dt); if (!stopAt || e2 < stopAt) { g.gain.setTargetAtTime(0, e2, 0.03); stopAt = e2 + 0.2; } }      // a ghost note: barely there, and short
        if (bend) { src.playbackRate.setValueAtTime(rate * Math.pow(2, -2 / 12), t); src.playbackRate.linearRampToValueAtTime(rate, t + Math.min(0.2, dt * 0.6)); }
        if (q.t === 's' && lastF[q.s] != null && lastF[q.s] !== q.f) { src.playbackRate.setValueAtTime(rate * Math.pow(2, (lastF[q.s] - q.f) / 12), t); src.playbackRate.exponentialRampToValueAtTime(rate, t + Math.min(0.12, dt * 0.5)); }
        if (q.t === 'v' && src.detune) {
          const o = a.createOscillator(), og = a.createGain(); o.frequency.value = 5.5;
          og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(35, t + Math.min(0.25, dt * 0.4));
          o.connect(og); og.connect(src.detune); o.start(t); o.stop(t + dt + 1); S.srcs.push(o);
        }
        if (q.len && q.t !== 'x') { const e = t + sp(st[k0 + j], q.len); if (!stopAt || e < stopAt) { g.gain.setTargetAtTime(0, e, 0.015); stopAt = e + 0.12; } }      // muted partway
        if (onStr[q.s]) cut(onStr[q.s], t);
        onStr[q.s] = {src, g, stop:stopAt};
        src.start(t); if (stopAt) src.stop(stopAt); S.srcs.push(src);
        if (q.t !== 'x') lastF[q.s] = q.f;
      });
    });
    if (REG < Infinity) onStr.forEach(o => { if (o) cut(o, at(REG)); });      // what still rings stops at the region's end
  };
  const drums = (cols, k0, st, at, kit, dest) => cols.slice(k0).forEach((c, j) => { if (st[k0 + j] >= REG) return; c.n.forEach(q => { drumHit(q.s, at(st[k0 + j], q.s + 1), S.srcs, q.t, kit, dest); S.dr++; }); });
  /* one pass of the tab from tick tk0: every heard track scheduled; returns where it ends and how many tracks played */
  const pass = (T, A, tk0, at, spt, bt, opt) => {
    REG = opt.to != null ? opt.to : Infinity;
    let endTick = tk0, lanes = 0; const played = [], sp = (tk, d) => Tempo.span(T, tk, d);      // (spt: the tempo where it starts; durations go by the tempo map)
    /* a track's pitch envelope, on a note's own pitch (cents), for as long as it sounds */
    const pfOf = L => { const pts = L.env && L.env.pitch; if (!pts || !pts.length) return null; return (prm, tick, dur, base) => { try { const n = Math.max(2, Math.min(64, Math.ceil(dur / 6) + 1)), arr = new Float32Array(n); for (let i = 0; i < n; i++) arr[i] = (base || 0) + envAt(pts, tick + dur * i / (n - 1)); prm.setValueCurveAtTime(arr, at(tick), Math.max(0.01, sp(tick, dur))); } catch (e) {} }; };
    /* and for a plugin: pitch bend (taken as 2 semitones either way), every 16th */
    const bendOf = (L, t0, t1) => { const pts = L.env && L.env.pitch, out = []; if (!pts || !pts.length) return out; for (let tk = t0; tk <= t1; tk += 6) { const v = Math.max(0, Math.min(16383, Math.round(8192 + envAt(pts, tk) / 200 * 8191))); out.push({type:'wam-midi', time:at(tk), data:{bytes:[0xe0, v & 127, v >> 7]}}); } return out; };
    tbLanes(T).forEach(L => {
      if ((opt.stem ? L.mute : !tbHeard(T, L)) || (opt.only != null && L.id !== opt.only) || (opt.ids && !opt.ids.includes(L.id))) return;      // This track: only the one being written (a stem: soloing doesn't matter)
      if (L.kind === 'audio') { if (!(L.clips || []).length) return; const e = aud(L, tk0, at, T, out(L, T), pfOf(L)); if (e > tk0) { endTick = Math.max(endTick, e); lanes++; played.push(L); } return; }
      const atL = feelAt(L, at);      // its swing and humanize (groove.js)
      if (L.kind === 'keys') {      // keys: the built-in sound, or a plugin
        const o = L.at || 0, ns = (L.notes || []).filter(n => n[0] + o >= tk0 && n[0] + o < REG).map(n => n[0] + o + n[1] > REG ? [n[0], REG - o - n[0], n[2], n[3]] : n); if (!ns.length) return; endTick = Math.max(endTick, o + keysEnd(L)); lanes++; const dest = out(L, T);
        if (L.url) { const W = wamGet(L, a); if (!W) return; const nn = W.inst.audioNode; if (W.dest !== dest) { try { nn.disconnect(); } catch (x) {} nn.connect(dest); W.dest = dest; }
          try { nn.scheduleEvents(...bendOf(L, tk0, o + keysEnd(L)), ...ns.flatMap(n => [{type:'wam-midi', time:atL(n[0] + o, n[2]), data:{bytes:[0x90, n[2], feelVel(L, n)]}}, {type:'wam-midi', time:atL(n[0] + o + n[1]), data:{bytes:[0x80, n[2], 0]}}])); } catch (x) {} S.wam = (S.wam || 0) + ns.length; }
        else { const pf = pfOf(L); ns.forEach(n => keysVoice(a, dest, L.snd === 'syn' ? synPatch(L) : L.snd || 'piano', n[2], atL(n[0] + o, n[2]), sp(n[0] + o, n[1]), feelVel(L, n), S.srcs, pf ? (prm, b) => pf(prm, n[0] + o, n[1] + 2 * TQ, b) : null)); S.keys = (S.keys || 0) + ns.length; }
        played.push(L); return;
      }
      if (L.kind === 'wam') {      // a plugin: its notes as MIDI, at their times
        const o = L.at || 0, sp2 = tbSpans(L).map(x => [x[0] + o, Math.min(x[1] + o, REG), x[2], x[3]]).filter(x => x[0] >= tk0 && x[0] < REG), e = o + tbStarts(L)[L.cols.length]; if (e <= tk0 || !sp2.length) return; endTick = Math.max(endTick, e); lanes++;
        const W = wamGet(L, a); if (!W) return; const dest = out(L, T), n = W.inst.audioNode;
        if (W.dest !== dest) { try { n.disconnect(); } catch (x) {} n.connect(dest); W.dest = dest; }
        try { n.scheduleEvents(...bendOf(L, tk0, e), ...sp2.flatMap(([s0, s1, nn, v]) => [{type:'wam-midi', time:atL(s0, nn), data:{bytes:[0x90, nn, v]}}, {type:'wam-midi', time:atL(s1), data:{bytes:[0x80, nn, 0]}}])); } catch (x) {}
        S.wam = (S.wam || 0) + sp2.length; played.push(L); return;
      }
      const st = tbStarts(L).map(x => x + (L.at || 0)), k = st.findIndex(x => x >= tk0); if (k < 0 || k >= L.cols.length) return;
      endTick = Math.max(endTick, st[L.cols.length]); if (L.cols.some(c => c.n.length)) lanes++; played.push(L);
      if (L.kind === 'drums') drums(L.cols, k, st, atL, kitOf(L), out(L, T)); else gtr(L.cols, k, st, atL, sp, out(L, T), pfOf(L), L);
    });
    if (lanes > 1 || (A && A.kind)) endTick = Math.ceil(endTick / bt) * bt;      // with drums, it loops on a bar line so the beat stays even
    if (opt.rec) endTick = endTick > tk0 ? endTick + bt : tk0 + 64 * bt;      // recording: a bar after the end to ring out (or, over nothing, 64 bars of click)
    played.forEach(L => env(L, tk0, endTick, at)); if (S.mix[-1]) env(tbMst(T), tk0, endTick, at);      // (and the master's: a fade at the end of the song)
    return {endTick, lanes};
  };
  return {out, aud, click, gtr, drums, pass};
}
/* where Play starts when it isn't told: the song's start (This track: where that track's first clip starts), whichever clip is open */
function tbSongFrom(T, only){ if (only == null || !T) return 0; const cs = tbClipsOf(T, only).filter(c => !c.alt); return cs.length ? Math.min(...cs.map(c => c.at || 0)) : 0; }
/* play the tab, every track that isn't muted: from opt.tick, else column `from` (> 0) of the clip being written, else the song's start */
function tbStart(from, opt){
  if (LiveBounce.on) { toast('The WAV is being recorded in real time. Stop ends it.'); return; }
  opt = opt || {}; if (state.playOne && opt.only == null && !opt.rec) opt.only = (tbTrack(tbTab()) || {id:0}).id;      // This track (recording always hears the song)
  const A0 = tbDoc(), T0 = tbTab(); if (!A0) return;
  if (opt.tick == null && !(from > 0)) opt.tick = tbSongFrom(T0, opt.only);
  if (!opt.rec && !tbHas(T0, opt.tick != null ? opt.tick : tbStarts(A0)[Math.min(from, A0.cols.length)] + (A0.track ? A0.track.at || 0 : A0.gat || 0))) return;
  if (sp.on) scalePlayStop(true);
  tbStop(true);
  const a = getAudio(); if (!a) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  tbLowLoad(T0); Sampled.prep(T0);
  tbp.on = true; tbp.dr = tbp.dr || 0; tbp.rec = !!opt.rec; tbp.mix = {}; tbp.ret = null; tbp.passes = []; tbp.loud = true; tbp.clk = mstLatS(T0); dspLoad(a);
  const E = tbEngine(a, bus, tbp), click = E.click;      // (the master channel does what the app's own compressor did: straight out)
  const cycle = (t0, first) => {
    const T = tbTab(), A = tbDoc(); if (!tbp.on || !T || !A) { tbStop(); return; }
    const aoff = A.track ? A.track.at || 0 : A.gat || 0,      /* where the clip being written starts */ k0 = Math.min(from, A.cols.length), RG = state.tabLoop ? tbRegOf(T) : null, tk0 = RG ? RG.a : opt.tick != null ? opt.tick : tbStarts(A)[k0] + aoff;      // looping a region: from its start
    if (!opt.rec && !tbHas(T, tk0)) { tbStop(); return; }
    const bt = tbBar(T), bq = tbBeatT(T), s0 = Tempo.sec(T, tk0), spt = Tempo.sptAt(T, tk0);
    let t = t0;
    if (first && state.tabCount) { const sb = Tempo.span(T, tk0, bq); for (let k = 0; k < T.beats; k++) click(t + k * sb, !k); t += T.beats * sb; }      // a bar of the meter's beats, at the tempo it starts at
    const base = t, at = tick => base + Tempo.sec(T, tick) - s0;
    if (first) Object.assign(tbp, {base, tk0, spt}); tbp.passes.push({base, tk0});      // each pass: where it starts (a loop recording's takes; the playhead)
    const pr = E.pass(T, A, tk0, at, spt, bt, RG ? Object.assign({}, opt, {to:RG.b}) : opt), endTick = RG ? RG.b : pr.endTick, lanes = pr.lanes;
    if (state.tabClick || (opt.rec && !lanes)) for (let x = Math.ceil(tk0 / bq) * bq; x < endTick; x += bq) click(at(x), x % bt === 0);      // (6/8: every eighth)
    const sa = tbStarts(A).map(x => x + aoff); for (let k = k0; k < A.cols.length; k++) tbp.events.push({t:at(sa[k]), k});
    const end = at(endTick);
    tbp.srcs = tbp.srcs.slice(-1500); tbp.events = tbp.events.filter(e => e.t > a.currentTime - 1);
    tbp.timer = setTimeout(() => { if (!tbp.on) return; if (state.tabLoop && (!tbp.rec || RG)) cycle(end, false);      /* recording loops a region (a take a pass) */ else tbp.timer = setTimeout(() => tbStop(), Math.max(400, (end - a.currentTime) * 1000 + 300)); }, Math.max(0, (end - a.currentTime - 0.25) * 1000));
  };
  cycle(a.currentTime + 0.08, true);
  const paint = () => {
    if (!tbp.on) return;
    const now = a.currentTime - avLag(); let cur = null;
    for (const e of tbp.events) if (e.t <= now + 0.01) cur = e;
    if (tbp.spt) { const tk = tbpTick(now), on = now >= tbp.base,      /* (the pass playing: a loop goes back) */ ph = document.getElementById('tbaudph'), lp = document.getElementById('tlph'), sq = document.getElementById('seqgrid');      // the playheads: audio track, tracklist, steps
      if (ph) { ph.hidden = !on; ph.style.left = (tk * 1.25) + 'px'; } if (lp) { lp.hidden = !on; lp.style.left = (tk * TL_PX) + 'px'; } if (sq) seqPaint(on ? tk : -1); keysPaint(on ? tk : -1);
        { const pe = document.getElementById('tbpos'); if (pe && on) pe.textContent = Sections.where(Math.max(0, Math.floor(tk))); } arrMeters(true); }      // where it is; how loud each track is
    const k = cur ? cur.k : -1, col = k >= 0 ? document.querySelector(`.tbc[data-c="${k}"]`) : null;
    if (k !== tbp.k || (col && !col.classList.contains('on')) || tbp.lit.some(e => !e.isConnected)) {
      tbp.k = k; document.querySelectorAll('.tbc.on').forEach(e => { if (e !== col) e.classList.remove('on'); });
      if (col) { col.classList.add('on'); const sh = col.closest('.tbsheet'), r = col.getBoundingClientRect(), R = sh && sh.getBoundingClientRect(); if (sh && (r.left < R.left + 40 || r.right > R.right - 8)) sh.scrollLeft += r.left - R.left - R.width / 4; }      // the note playing stays in sight
      tbp.lit.forEach(e => e.classList.remove('playing'));
      const T = tbDoc(), c = T && T.cols[k];
      tbp.lit = c ? c.n.map(q => document.querySelector(T.kind === 'drums' ? `#kit [data-dk="${q.s}"]` : `.cell[data-s="${q.s}"][data-f="${q.f}"]`)).filter(Boolean) : [];
      tbp.lit.forEach(e => e.classList.add('playing'));
    }
    tbp.raf = requestAnimationFrame(paint);
  };
  tbp.raf = requestAnimationFrame(paint);
}
