/* Fretboard Atlas · Finishing a song: the master channel's limiter and loudness meter, the recording delay (measured, so
   takes land where they were played), and stems (each track as its own WAV).
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

/* ================= loudness, as streaming services measure it (ITU-R BS.1770 / EBU R128) =================
   K-weighting: a high shelf (+4 dB above about 1.7 kHz, as a head hears) and a high-pass (below about 38 Hz), then the
   mean square, in 400 ms blocks. Integrated loudness: the blocks above -70 LUFS, then those within 10 LU of their mean. */
function kCoef(sr){      // the standard's two filters, for any sample rate (at 48 kHz, its own published coefficients)
  let K = Math.tan(Math.PI * 1681.974450955533 / sr), Q = 0.7071752369554196, Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416), a0 = 1 + K / Q + K * K;
  const shelf = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  K = Math.tan(Math.PI * 38.13547087602444 / sr); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
  const hp = [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  return [shelf, hp];
}
const lufsOf = ms => ms > 0 ? -0.691 + 10 * Math.log10(ms) : -Infinity;
/* integrated loudness from 100 ms blocks (each the K-weighted energy, summed over the channels) */
function lufsGated(blocks){
  const w = []; for (let i = 3; i < blocks.length; i++) w.push((blocks[i] + blocks[i - 1] + blocks[i - 2] + blocks[i - 3]) / 4);      // 400 ms windows, 75% overlap
  const abs = w.filter(x => lufsOf(x) > -70); if (!abs.length) return -Infinity;
  const rel = lufsOf(abs.reduce((s, x) => s + x, 0) / abs.length) - 10, g = abs.filter(x => lufsOf(x) > rel);
  return lufsOf(g.reduce((s, x) => s + x, 0) / g.length);
}
/* a finished mix: its integrated loudness, and its true peak (between the samples too: four times over, by interpolation) */
function loudOf(buf){
  const sr = buf.sampleRate, n = buf.length, ch = Math.min(2, buf.numberOfChannels), F = kCoef(sr), B = Math.round(sr / 10), blocks = new Float64Array(Math.floor(n / B));
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c), [a, b] = F; let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let i = 0, bi = 0, acc = 0, k = 0; i < n; i++) {
      const x = d[i], y = a[0] * x + a[1] * x1 + a[2] * x2 - a[3] * y1 - a[4] * y2, z = b[0] * y + b[1] * y1 + b[2] * y2 - b[3] * z1 - b[4] * z2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
      acc += z * z; if (++k === B) { if (bi < blocks.length) blocks[bi++] += acc / B; acc = 0; k = 0; } } }
  return {lufs:lufsGated(Array.from(blocks)), tp:truePeak(buf)};
}
/* the highest the waveform goes, in dB (dBTP): each sample, and three points between it and the next (a windowed sinc) */
const TP_H = (() => { const h = []; for (let p = 1; p < 4; p++) { const r = []; for (let k = -7; k <= 8; k++) { const t = k - p / 4, s = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t), w = 0.5 * (1 + Math.cos(Math.PI * t / 8.5)); r.push(s * w); } h.push(r); } return h; })();
function truePeak(buf){
  let pk = 0; const ch = Math.min(2, buf.numberOfChannels);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; } }
  if (!pk) return -Infinity; const lo = pk * 0.5; let tp = pk;
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c), n = d.length;
    for (let i = 7; i < n - 9; i++) { if (Math.abs(d[i]) < lo && Math.abs(d[i + 1]) < lo) continue;      // a peak between samples sits by a big one
      for (let p = 0; p < 3; p++) { const h = TP_H[p]; let s = 0; for (let k = 0; k < 16; k++) s += h[k] * d[i - 7 + k]; const v = Math.abs(s); if (v > tp) tp = v; } } }
  return 20 * Math.log10(tp);
}
const dbTxt = (v, u) => v === -Infinity || v == null || isNaN(v) ? '−∞' + (u ? ' ' + u : '') : (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + (u ? ' ' + u : '');

/* ================= on the audio thread: the limiter, and the loudness meter =================
   The limiter looks 5 ms ahead: it sees a peak coming and turns down before it, so nothing goes over the ceiling (to the
   sample, and between the samples: it measures the peaks a converter or an encoder will make), without the click of a
   sudden drop. Both sides are turned down together, so the stereo picture stays put. */
const LIM_LA = 0.005;      // how far it looks ahead
const LIM_LAT = LIM_LA + 0.0002;      // how late it makes the master (the look-ahead, and 8 samples for finding the peaks between samples)
const DSP_WORKLET = `const kCoef = ${kCoef.toString()}, TP_H = ${JSON.stringify(TP_H)};
class FaLim extends AudioWorkletProcessor {
  constructor(o){ super(); const p = (o && o.processorOptions) || {}; this.L = Math.max(1, Math.round(sampleRate * ${LIM_LA})); this.set(p);
    this.D = this.L + 8; this.bl = new Float32Array(this.D); this.br = new Float32Array(this.D); this.w = 0;      // the sound, held back
    this.hl = new Float32Array(16); this.hr = new Float32Array(16); this.hp = 0;      // the last 16 samples: the peaks between them
    this.qv = new Float32Array(this.L + 2); this.qi = new Int32Array(this.L + 2); this.qh = 0; this.qt = 0; this.n = 0;      // the least gain needed, over the look-ahead
    this.box = new Float32Array(this.L); this.bs = this.L; this.bw = 0; this.box.fill(1); this.env = 1; this.red = 1;
    this.port.onmessage = e => this.set(e.data); }
  set(p){ if (p.stop) { this.dead = true; return; } this.gin = Math.pow(10, (p.gain || 0) / 20); this.ceil = Math.pow(10, (p.ceil == null ? -1 : p.ceil) / 20); this.rc = 1 - Math.exp(-1 / (sampleRate * Math.max(0.005, p.rel || 0.15))); }
  process(ins, outs){
    if (this.dead) return false;
    const i = ins[0], o = outs[0], l = i[0], r = i[1] || l, ol = o[0], or = o[1] || o[0], N = ol.length, L = this.L, Q = L + 2;
    for (let k = 0; k < N; k++) {
      const xl = l ? l[k] * this.gin : 0, xr = r ? r[k] * this.gin : 0, n = this.n++, hl = this.hl, hr = this.hr;
      hl[this.hp] = xl; hr[this.hp] = xr; this.hp = (this.hp + 1) & 15;      // (oldest at hp: the sample 8 back is in the middle)
      let pk = Math.max(Math.abs(hl[(this.hp + 7) & 15]), Math.abs(hr[(this.hp + 7) & 15]));
      if (pk > this.ceil * 0.5) for (let q = 0; q < 3; q++) { const h = TP_H[q]; let sl = 0, sr = 0; for (let t = 0; t < 16; t++) { const z = (this.hp + t) & 15; sl += h[t] * hl[z]; sr += h[t] * hr[z]; } pk = Math.max(pk, Math.abs(sl), Math.abs(sr)); }
      const need = pk > this.ceil ? this.ceil / pk : 1;
      while (this.qt !== this.qh && this.qv[(this.qt - 1 + Q) % Q] >= need) this.qt = (this.qt - 1 + Q) % Q;      // a running minimum over L + 1 samples
      this.qv[this.qt] = need; this.qi[this.qt] = n; this.qt = (this.qt + 1) % Q;
      while (this.qi[this.qh] <= n - L - 1) this.qh = (this.qh + 1) % Q;
      const hm = this.qv[this.qh]; this.env = hm < this.env ? hm : this.env + (hm - this.env) * this.rc;      // down at once (it's ahead), back up slowly
      this.bs += this.env - this.box[this.bw]; this.box[this.bw] = this.env; this.bw = (this.bw + 1) % L; const g = this.bs / L;      // and smoothed over the look-ahead
      const j = this.w, dl = this.bl[j], dr = this.br[j]; this.bl[j] = xl; this.br[j] = xr; this.w = (j + 1) % this.D;
      ol[k] = dl * g; if (or !== ol) or[k] = dr * g; if (g < this.red) this.red = g;
    }
    if ((this.n & 8191) < N) { this.port.postMessage({red:this.red}); this.red = 1; }      // how much it turned down, now and then
    return true;
  }
}
registerProcessor('fa-lim', FaLim);
class FaLoud extends AudioWorkletProcessor {
  constructor(){ super(); this.F = kCoef(sampleRate); this.B = Math.round(sampleRate / 10); this.s = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]]; this.acc = 0; this.k = 0; this.pk = 0; this.port.onmessage = e => { if (e.data && e.data.stop) this.dead = true; }; }
  process(ins){
    if (this.dead) return false; const i = ins[0]; if (!i || !i.length) return true; const N = i[0].length, F = this.F;
    for (let c = 0; c < Math.min(2, i.length); c++) { const d = i[c], s = this.s[c]; let e = 0;
      for (let k = 0; k < N; k++) { const x = d[k], a = Math.abs(x); if (a > this.pk) this.pk = a;
        const y = F[0][0] * x + F[0][1] * s[0] + F[0][2] * s[1] - F[0][3] * s[2] - F[0][4] * s[3]; s[1] = s[0]; s[0] = x; s[3] = s[2]; s[2] = y;
        const z = F[1][0] * y + F[1][1] * s[4] + F[1][2] * s[5] - F[1][3] * s[6] - F[1][4] * s[7]; s[5] = s[4]; s[4] = y; s[7] = s[6]; s[6] = z; e += z * z; }
      this.acc += e; }
    this.k += N; if (this.k >= this.B) { this.port.postMessage({e:this.acc / this.k, pk:this.pk}); this.acc = 0; this.k = 0; this.pk = 0; }
    return true;
  }
}
registerProcessor('fa-loud', FaLoud);`;
const dspMods = new WeakMap();      // audio context -> {p (loading), ok}
function dspLoad(a){
  if (!recOk(a)) return Promise.resolve(false); let m = dspMods.get(a);
  if (!m) { m = {ok:false}; m.p = a.audioWorklet.addModule(URL.createObjectURL(new Blob([DSP_WORKLET], {type:'application/javascript'}))).then(() => (m.ok = true), () => false); dspMods.set(a, m); }
  return m.p;
}
const dspReady = a => { const m = a && dspMods.get(a); return !!(m && m.ok); };
/* a limiter pedal: on the audio thread when it's ready (the first play, the moment before, has a compressor standing in) */
function limNode(a, P){
  if (dspReady(a)) { const n = new AudioWorkletNode(a, 'fa-lim', {numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[2], channelCount:2, channelCountMode:'explicit', processorOptions:{gain:P.gain, ceil:P.ceil, rel:P.rel}});
    const o = {inp:n, out:n, red:1, set:Q => n.port.postMessage({gain:Q.gain, ceil:Q.ceil, rel:Q.rel}), kill:() => n.port.postMessage({stop:true})}; n.port.onmessage = e => { o.red = Math.min(o.red, e.data.red); }; return o; }
  dspLoad(a); const pre = a.createGain(), c = a.createDynamicsCompressor();
  const set = Q => { pre.gain.value = Math.pow(10, Q.gain / 20); c.threshold.value = Q.ceil; c.knee.value = 0; c.ratio.value = 20; c.attack.value = 0.001; c.release.value = Q.rel; };
  set(P); pre.connect(c); return {inp:pre, out:c, set, red:1, kill(){}};
}
/* a mix done with (stopped, or replaced): its limiters stop running on the audio thread */
function mixKill(mix){ Object.values(mix || {}).forEach(m => { const p = m && m.node && m.node.p; if (p) Object.values(p).forEach(o => { if (o && o.lim) o.lim.kill(); }); }); }
/* how late the master is: a limiter on it looks ahead (takes and the click allow for it) */
const mstLatS = T => T ? fxOf(tbMst(T)).chain.filter(P => P.on && P.k === 'lim').length * LIM_LAT : 0;

/* the meter on the master while the song plays: momentary (400 ms), short-term (3 s), and the whole play so far */
const loud = {blocks:[], pk:0, on:false, red:1};
function loudTap(a, node){
  loudOff(); loud.blocks = []; loud.pk = 0; loud.on = true; if (!dspReady(a)) { dspLoad(a); return; }
  const n = new AudioWorkletNode(a, 'fa-loud', {numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[1], channelCount:2, channelCountMode:'explicit'}), z = a.createGain(); z.gain.value = 0;
  n.port.onmessage = e => { if (loud.node !== n) return; loud.blocks.push(e.data.e); if (loud.blocks.length > 36000) loud.blocks.shift(); loud.pk = Math.max(loud.pk, e.data.pk); };
  node.connect(n); n.connect(z); z.connect(a.destination); loud.node = n;
}
function loudOff(){ const n = loud.node; loud.node = null; loud.on = false; if (n) { try { n.port.postMessage({stop:true}); n.disconnect(); } catch (e) {} } }
function loudStats(){
  const b = loud.blocks, mean = k => { const s = b.slice(-k); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : 0; };
  return {m:lufsOf(mean(4)), s:lufsOf(mean(30)), i:lufsGated(b), pk:loud.pk > 0 ? 20 * Math.log10(loud.pk) : -Infinity, n:b.length};
}
/* the readout by the master's meter: short-term loudness and the peak while it plays; the whole play's once it stops */
function loudText(){
  const s = loudStats();
  if (s.n < 4) return tbp.on ? 'Measuring…' : tbLoudLast ? `Last WAV: ${dbTxt(tbLoudLast.lufs, 'LUFS')} · ${dbTxt(tbLoudLast.tp, 'dBTP')}` : 'Play the song to measure its loudness';
  return tbp.on ? `${dbTxt(s.s, 'LUFS')} short-term · peak ${dbTxt(s.pk, 'dB')}` : `Last play: ${dbTxt(s.i, 'LUFS')} · peak ${dbTxt(s.pk, 'dB')}`;
}
function loudPaint(){ const el = document.getElementById('mstloud'); if (!el) return; el.textContent = loudText(); el.classList.toggle('hot', loud.pk > 0.989); }      // (over −0.1 dB: about to clip)
let tbLoudLast = null;      // the last WAV's loudness and true peak

/* ================= the recording delay: how late a recording arrives =================
   What you hear leaves the speakers a little after it's played, and what you play reaches the recorder a little after
   that. Measured once for each input: clicks go out, the input hears them (headphones held to the mic, or a cable from
   the interface's output to its input), and the gap is found to the sample. Takes are moved back by it. */
const recLatKey = () => (state.micIn || 'sys') + (state.micCh === '1' || state.micCh === '2' ? ':' + state.micCh : '');
const recLatGet = () => { const v = (state.recLat || {})[recLatKey()]; return typeof v === 'number' && v >= 0 && v <= 500 ? v : null; };
/* what the browser says the delay is, when it hasn't been measured (it often leaves part of it out) */
function latEst(a, stream){
  const tr = stream && stream.getAudioTracks && stream.getAudioTracks()[0], s = tr && tr.getSettings ? tr.getSettings() : {};
  return Math.max(0, Math.min(0.5, (a.outputLatency || 0) + (a.baseLatency || 0) + (typeof s.latency === 'number' ? s.latency : 0)));
}
/* the delay of a take, in seconds: measured (for its input) or the browser's guess; and the master's look-ahead */
const recLatS = (R, T) => (recLatGet() != null ? recLatGet() / 1000 : (R && R.latEst) || 0) + mstLatS(T);
/* where the clicks are in a recording: data (its samples), recA (the audio-clock time of the first), clicks (when each
   went out). Each one: the first sample past a third of the loudest near it. Returns the gap in ms, how many were heard,
   and how far apart they were. */
function latFind(data, sr, recA, clicks, gap){
  const ds = [], win = Math.round((gap || 0.35) * 0.85 * sr), pre = Math.round(0.04 * sr);
  clicks.forEach(c => {
    const e = Math.round((c - recA) * sr); if (e < pre || e + win > data.length) return;
    let pk = 0, ns = 0; for (let i = e; i < e + win; i++) pk = Math.max(pk, Math.abs(data[i])); for (let i = e - pre; i < e; i++) ns += data[i] * data[i]; ns = Math.sqrt(ns / pre);
    if (pk < 0.003 || pk < ns * 6) return;      // not heard over the room
    const th = pk / 3; let k = e; while (k < e + win && Math.abs(data[k]) < th) k++;
    ds.push((k / sr + recA - c) * 1000);
  });
  if (!ds.length) return {ms:null, n:0, spread:0};
  ds.sort((x, y) => x - y); const mid = ds.length > 5 ? ds.slice(1, -1) : ds, ms = mid[Math.floor(mid.length / 2)];
  return {ms:Math.round(ms * 10) / 10, n:ds.length, spread:Math.round((mid[mid.length - 1] - mid[0]) * 10) / 10};
}
const latT = {busy:false, msg:''};
async function latTest(){
  if (latT.busy) return; latT.busy = true; latT.msg = 'Listening for the clicks…'; render();
  let r = null, one = null;
  try {
    if (tbp.on) tbStop(true); armClose();
    r = await openMic(); if (!r.stream) throw new Error(r.err || 'The input couldn’t be opened.');
    const a = await audioForMic(r.stream); one = micSide(a, r.stream);
    const W = await recBegin(a, one.node); if (!W) throw new Error('This browser can’t measure it (no audio worklets).');
    for (let i = 0; i < 75 && W.first == null; i++) await new Promise(f => setTimeout(f, 20));
    const N = 8, gap = 0.35, t0 = a.currentTime + 0.35, sr = a.sampleRate, b = a.createBuffer(1, Math.round(sr * 0.003), sr), d = b.getChannelData(0), out = a.createGain(), clicks = [];
    for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 2000 * i / sr) * (1 - i / d.length);
    out.gain.value = 0.8; out.connect(a.destination);
    for (let k = 0; k < N; k++) { const s = a.createBufferSource(); s.buffer = b; s.connect(out); s.start(t0 + k * gap); clicks.push(t0 + k * gap); }
    await new Promise(f => setTimeout(f, (t0 + N * gap + 0.35 - a.currentTime) * 1000));
    const res = await recEnd(W), all = new Float32Array(W.len); let o = 0; W.chunks.forEach(c => { all.set(c, o); o += c.length; }); out.disconnect();
    const f = latFind(all, sr, res.start != null ? res.start : W.first / sr, clicks, gap);
    if (f.n < 5) latT.msg = `Heard ${f.n} of the ${N} clicks. Turn the volume up and hold the headphones right against the mic (or check the cable), then try again.`;
    else if (f.spread > 3) latT.msg = `The clicks came back unevenly (${f.spread} ms apart). Keep the room quiet and try again.`;
    else { state.recLat = Object.assign({}, state.recLat || {}, {[recLatKey()]:f.ms}); save(); latT.msg = `Measured: ${f.ms} ms (${f.n} of ${N} clicks, within ${f.spread} ms). New takes move back by this.`; }
  } catch (e) { latT.msg = String(e && e.message || e); }
  finally { if (one) one.nodes.forEach(n => { try { n.disconnect(); } catch (x) {} }); if (r && r.stream) closeMic(r.stream); latT.busy = false; render(); }
}
/* the Recording delay fold: what it is now, measure it, or set it by hand */
function latHtml(){
  const v = recLatGet(), a = typeof ac !== 'undefined' && ac, est = a ? Math.round(((a.outputLatency || 0) + (a.baseLatency || 0)) * 1000) : null;
  const now = v != null ? `${v} ms, measured` : `not measured${est != null ? ` (the browser guesses ${est} ms, which leaves out part of it)` : ''}`;
  return fold('tblat', 'Recording delay', v != null ? v + ' ms' : 'not measured', `<div class="row nw"><span class="info">For this input: <b>${esc(now)}</b></span></div>
    <div class="row"><button type="button" class="btn${v == null ? ' primary' : ''}" data-act="tblattest"${latT.busy ? ' disabled' : ''}>${latT.busy ? 'Listening…' : v != null ? 'Measure again' : 'Measure it'}</button>
      ${v != null ? `<span class="cl">By hand</span><button type="button" class="ib" data-act="tblatset" data-v="-1" aria-label="1 ms less">−</button><button type="button" class="ib" data-act="tblatset" data-v="1" aria-label="1 ms more">+</button><button type="button" class="btn" data-act="tblatset" data-v="x">Forget it</button>` : ''}</div>
    ${latT.msg ? `<span class="info latmsg" role="status">${esc(latT.msg)}</span>` : ''}
    <span class="hint tip">Everything you record arrives a little late: the sound takes time to reach your ears, and your playing takes time to reach the recorder. Measure it once for each input and every take lands where you played it. With the Mac’s mic: hold your headphones against it. With an interface: run a cable from its output to its input (turn the output down first), or hold headphones to a mic plugged into it. Then tap Measure: it plays eight clicks and finds them in what comes back.</span>`);
}

/* ================= stems: each track on its own, the length of the song, as 24-bit WAVs =================
   Before the master (no master limiter or fader), so the stems added together are the mix. Into a folder you pick
   where the browser allows it (Chrome, Edge), or one .zip. */
function wav24(buf){
  const ch = Math.min(2, buf.numberOfChannels), n = buf.length, size = 44 + n * ch * 3, b = new ArrayBuffer(size), v = new DataView(b), s4 = (o, t) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s4(0, 'RIFF'); v.setUint32(4, size - 8, true); s4(8, 'WAVE'); s4(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 3, true); v.setUint16(32, ch * 3, true); v.setUint16(34, 24, true); s4(36, 'data'); v.setUint32(40, n * ch * 3, true);
  const d = [...Array(ch)].map((_, c) => buf.getChannelData(c)), u = new Uint8Array(b); let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const x = Math.round(Math.max(-1, Math.min(1, d[c][i])) * 8388607); u[o] = x & 255; u[o + 1] = (x >> 8) & 255; u[o + 2] = (x >> 16) & 255; o += 3; }
  return b;
}
/* a .zip of files as they are (stored, not squeezed: WAVs hardly squeeze) */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u){ let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipOf(files){
  const parts = [], cen = []; let off = 0; const enc = new TextEncoder();
  files.forEach(f => { const nm = enc.encode(f.name), u = new Uint8Array(f.data), crc = crc32(u), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, u.length, true); h.setUint32(22, u.length, true); h.setUint16(26, nm.length, true);
    parts.push(h.buffer, nm, u); const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, u.length, true); c.setUint32(24, u.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(c.buffer, nm); off += 30 + nm.length + u.length; });
  const csz = cen.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
  return new Blob(parts.concat(cen, [e.buffer]), {type:'application/zip'});
}
const fileSafe = s => String(s || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 50);
let tbStemBusy = '';
async function tbStems(){
  const T = tbTab(); if (!T || tbStemBusy || tbWavBusy) return;
  const lanes = tbOrder(T, tbLanes(T)).filter(L => !L.mute); if (!lanes.length) { toast('Every track is muted.'); return; }
  let dir = null;
  if (window.showDirectoryPicker && !matchMedia('(pointer: coarse)').matches) { try { dir = await window.showDirectoryPicker({mode:'readwrite'}); } catch (e) { if (e && e.name === 'AbortError') return; dir = null; } }
  const song = fileSafe(T.name) || 'Song', files = []; let n = 0;
  try {
    // tracks with plugins: all recorded at once, in real time (livebounce.js); the rest rendered at that same sample rate
    const ids = lanes.filter(L => LiveBounce.need(T, {only:L.id, stem:true})).map(L => L.id); let live = null;
    if (ids.length) { tbStemBusy = 'with plugins, in real time'; render(); live = await LiveBounce.run(T, {ids, stem:true}); if (!live) return; }
    const sr = live ? getAudio().sampleRate : 44100;
    for (const L of lanes) {
      tbStemBusy = `${++n} of ${lanes.length}`; render();
      const buf = live && live.has(L.id) ? live.get(L.id) : await tbBounce(T, {only:L.id, stem:true, sr}); if (!buf) continue;
      let pk = 0; for (let c = 0; c < buf.numberOfChannels && !pk; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 7) if (Math.abs(d[i]) > 1e-5) { pk = 1; break; } }
      if (!pk) continue;      // a track with nothing to hear
      const name = `${String(n).padStart(2, '0')} ${fileSafe(L.name) || 'Track'}.wav`, data = wav24(buf);
      if (dir) { const fh = await dir.getFileHandle(`${song} - ${name}`, {create:true}), w = await fh.createWritable(); await w.write(data); await w.close(); files.push(name); }
      else files.push({name:`${song} stems/${name}`, data});
    }
    if (!files.length) { toast('There’s nothing to hear in the tracks yet.'); return; }
    if (!dir) await tbSave(zipOf(files), `${song} stems.zip`);
    toast(`${files.length} stem${files.length === 1 ? '' : 's'} made: 24-bit WAVs, all the song’s length, before the master`);
  } catch (e) { tbWavErr = String(e && e.stack || e); toast('The stems couldn’t be made in this browser.'); }
  finally { tbStemBusy = ''; render(); }
}
if (window.fretboardAtlas) window.fretboardAtlas.mixdown = {kCoef, loudOf, truePeak, lufsGated, latFind, recLatKey, wav24, zipOf, crc32, limNode, dspLoad, dspReady, mstLatS, recLatS, loudStats, get loud(){ return loud; }};      // for the tests
