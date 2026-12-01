/* Fretboard Atlas Â· The microphone: tuner, tempo test, mic timing, Time Check, takes.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= microphone access (shared) ================= */
const IS_ANDROID = /Android/i.test(navigator.userAgent);
const IS_STANDALONE = (() => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } })();
let micUsers = 0, micPerm = 'unknown';
/* iOS 17+: the page's audio mode was set to "playback" (so the silent switch doesn't mute it), and that mode
   doesn't allow recording. Switch to play-and-record while any mic feature is on, then back. */
function micSessionStart(){ micUsers++; try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {} }
function micSessionEnd(){ micUsers = Math.max(0, micUsers - 1); if (!micUsers) { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} } }
/* what to tell the player when the mic can't be opened, by error and by phone */
function micHelp(errName, plat){
  const p = plat || (IS_IOS ? (IS_STANDALONE ? 'ios-app' : 'ios') : IS_ANDROID ? 'android' : 'desktop');
  if (errName === 'insecure') return 'The microphone only works on a secure (https) page. Open the app from its https address.';
  if (errName === 'unsupported') return 'This browser does not let web pages use the microphone. Try Safari on iPhone or Chrome on Android.';
  if (errName === 'NotFoundError' || errName === 'OverconstrainedError') return 'No microphone was found. If you use a headset or adapter, check it is plugged in.';
  if (errName === 'NotReadableError' || errName === 'AbortError') return 'The microphone is busy. Close any call, voice memo or recording app, then try again.';
  if (errName === 'InvalidStateError') return p.startsWith('ios')
    ? 'iOS would not start the microphone (InvalidStateError). Stop any music or video in other apps, make sure no call is active, then tap Start again. If it keeps happening, close the Safari tab or app completely and reopen it.'
    : 'The browser would not start the microphone (InvalidStateError). Close other apps or tabs using audio, then try again, or reload the page.';
  if (errName === 'NotAllowedError' || errName === 'SecurityError') {
    if (p === 'ios') return 'Microphone access is blocked for this site. In Safari, tap the “aA” button in the address bar → Website Settings → Microphone → Allow, then try again. If there is no option, check Settings → Apps → Safari → Microphone.';
    if (p === 'ios-app') return 'Microphone access is blocked. Open Settings → Apps → Safari → Microphone and choose Ask or Allow, then reopen the app. (The home-screen app uses Safari’s settings.)';
    if (p === 'android') return 'Microphone access is blocked for this site. In Chrome, tap the icon left of the address → Permissions → Microphone → Allow. If that is already on, check Android Settings → Apps → Chrome → Permissions → Microphone.';
    return 'Microphone access is blocked for this site. Click the icon left of the address bar, allow the microphone, then try again.';
  }
  return 'The microphone could not be opened' + (errName ? ' (' + errName + ')' : '') + '. Try again, or reload the page.';
}
/* open the mic with pitch-friendly settings; returns {stream} or {err} with an explanation */
async function openMic(){
  if (!window.isSecureContext) return {err:micHelp('insecure')};
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return {err:micHelp('unsupported')};
  micSessionStart();
  // voice processing (echo cancel, noise gate, auto gain) bends pitch and swallows quiet notes, so ask for it off
  const ask = async () => {
    const base = {echoCancellation:false, noiseSuppression:false, autoGainControl:false}, pick = state.micIn ? {deviceId:{exact:state.micIn}} : {}, two = state.micCh === '1' || state.micCh === '2' ? {channelCount:{ideal:2}} : {};
    try { return await navigator.mediaDevices.getUserMedia({audio:Object.assign({}, base, pick, two)}); }
    catch (e) {
      // the chosen input isn't plugged in: the system's, and say so
      if (state.micIn && e && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) { toast('The chosen input isn’t connected, so the system’s input is used.'); try { return await navigator.mediaDevices.getUserMedia({audio:Object.assign({}, base, two)}); } catch (e2) { e = e2; } }
      if (e && e.name === 'OverconstrainedError') return await navigator.mediaDevices.getUserMedia({audio:true}); throw e; }
  };
  const wait = ms => new Promise(res => setTimeout(res, ms));
  let lastErr = null;
  // iOS can refuse with InvalidStateError ("failed to start the audio device") while its audio is set up
  // for playback only. Retry with the audio engine paused so the mode switch can take effect, then with
  // the browser's default mode.
  const attempts = [
    async () => ask(),
    async () => { if (ac && ac.state === 'running') await ac.suspend().catch(() => {}); try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {} await wait(350); return ask(); },
    async () => { try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {} await wait(350); return ask(); }
  ];
  for (const attempt of attempts) {
    try {
      const stream = await attempt();
      if (ac && ac.state !== 'running') await ac.resume().catch(() => {});
      micPerm = 'granted'; setTimeout(micListFill, 0); return {stream};      // now the inputs can be named
    } catch (e) {
      lastErr = e;
      if (!e || e.name !== 'InvalidStateError') break;          // only the audio-device error is worth retrying
    }
  }
  if (ac && ac.state !== 'running') ac.resume().catch(() => {});
  micSessionEnd();
  if (lastErr && (lastErr.name === 'NotAllowedError' || lastErr.name === 'SecurityError')) micPerm = 'denied';
  return {err:micHelp(lastErr && lastErr.name)};
}
function closeMic(stream){ if (stream) { stream.getTracks().forEach(tr => tr.stop()); micSessionEnd(); } }
/* the mic's own sample rate, where the browser reports it */
function trackRate(stream){ try { const s = stream.getAudioTracks()[0].getSettings(); return s && s.sampleRate || 0; } catch (e) { return 0; } }
/* start a fresh audio engine (iOS can hand silence to an engine created before recording began,
   especially when the sample rate changed). Stops anything playing on the old one. */
function rebuildAudio(){
  if (metro.on) metroStop();
  if (drone.on) droneStop(true);
  try { if (ac) ac.close(); } catch (e) {}
  ac = null; master = null; unlocked = false;
  return getAudio();
}
/* get an engine that matches the mic, running */
/* the input as a node: with Input 1 or 2 chosen (and two sides arriving), only that side, sent to both (so a take sits in the middle) */
function micSide(a, stream){
  const src = a.createMediaStreamSource(stream), tr = stream.getAudioTracks()[0], set = tr && tr.getSettings ? tr.getSettings() : {};
  if ((state.micCh !== '1' && state.micCh !== '2') || set.channelCount === 1) return {node:src, nodes:[src], picked:false};
  const sp = a.createChannelSplitter(2), g = a.createGain(); src.connect(sp); sp.connect(g, state.micCh === '2' ? 1 : 0);
  return {node:g, nodes:[src, sp, g], picked:true};
}
/* the inputs there are (their names show once the mic has been allowed) */
async function micListFill(){
  const sel = $('#setMicIn'); if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  let ins = []; try { ins = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications'); } catch (e) {}
  const has = ins.some(d => d.deviceId === state.micIn);
  sel.innerHTML = '<option value="">The system’s input</option>' + ins.map((d, k) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Input ' + (k + 1) + ' (allow the mic to see its name)')}</option>`).join('') + (state.micIn && !has ? '<option value="' + esc(state.micIn) + '">The one chosen before (not connected)</option>' : '');
  sel.value = state.micIn || '';
}
async function audioForMic(stream){
  let a = getAudio();
  const sr = trackRate(stream);
  if (sr && a && Math.abs(sr - a.sampleRate) > 1) a = rebuildAudio();
  if (a && a.state !== 'running') await a.resume().catch(() => {});
  return a;
}
/* current permission, where the browser can tell us (Chrome, Safari 16+) */
async function refreshMicPerm(){
  try { if (navigator.permissions && navigator.permissions.query) { const st = await navigator.permissions.query({name:'microphone'}); micPerm = st.state; st.onchange = () => { micPerm = st.state; renderToolbar(); }; } } catch (e) {}
  renderToolbar();
}
let micAllowMsg = '';
async function micAllowFlow(){
  const r = await openMic();
  if (r.stream) { closeMic(r.stream); micAllowMsg = ''; toast('Microphone allowed. The tuner and mic timing are ready.'); }
  else micAllowMsg = r.err;
  renderToolbar();
}

/* ================= tuner: YIN pitch detection on the microphone ================= */
/* returns {freq, clarity} for one block of samples, or null when there is no clear pitch */
function detectPitch(buf, sr){
  const n = buf.length;
  let rms = 0; for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.003) return null;                                   // too quiet: no reading rather than a guess
  const lowHz = Math.min(60, 440 * Math.pow(2, (tunNow()[0] - 69) / 12) * 0.85);      // down to the lowest string, with room to tune up to it (an 8-string's low E is 41 Hz)
  const minTau = Math.floor(sr / 1400), maxTau = Math.min(Math.floor(sr / lowHz), Math.floor(n / 2));
  const W = n - maxTau, d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0; for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; sum += x * x; }
    d[tau] = sum;
  }
  // cumulative mean normalised difference
  const cmnd = new Float32Array(maxTau + 1); cmnd[0] = 1; let run = 0;
  for (let tau = 1; tau <= maxTau; tau++) { run += d[tau]; cmnd[tau] = run ? d[tau] * tau / run : 1; }
  // first dip under the threshold (YIN's guard against octave errors), then its local minimum
  let tau = -1;
  for (let t = Math.max(2, minTau); t <= maxTau; t++) {
    if (cmnd[t] < 0.12) { while (t + 1 <= maxTau && cmnd[t + 1] < cmnd[t]) t++; tau = t; break; }
  }
  if (tau < 0) {                                                   // no dip under threshold: take the global minimum if it's decent
    let best = 1, bt = -1; for (let t = Math.max(2, minTau); t <= maxTau; t++) if (cmnd[t] < best) { best = cmnd[t]; bt = t; }
    if (best > 0.3) return null; tau = bt;
  }
  // parabolic interpolation for sub-sample accuracy
  let better = tau;
  if (tau > 1 && tau < maxTau) {
    const a = cmnd[tau - 1], b = cmnd[tau], c = cmnd[tau + 1], den = a + c - 2 * b;
    if (den) better = tau + (a - c) / (2 * den);
  }
  return {freq:sr / better, clarity:1 - cmnd[tau]};
}
const tuner = {on:false, stream:null, src:null, an:null, buf:null, raf:0, hist:[], reading:null, inTuneSince:0, err:''};
async function tunerStart(){
  tuner.err = '';
  const a0 = getAudio(); if (!a0) return; if (a0.state !== 'running') a0.resume().catch(() => {});
  const r = await openMic();
  if (!r.stream) { tuner.err = r.err; render(); return; }
  tuner.stream = r.stream;
  tunerConnect(await audioForMic(r.stream));
  tuner.on = true; tuner.hist = []; tuner.cand = []; tuner.disp = null; tuner.reading = null; tuner.rebuilt = false; tuner.level = 0; requestWake();
  let last = 0;
  const loopFn = t => {
    if (!tuner.on) return;
    tuner.raf = requestAnimationFrame(loopFn);
    if (t - last < 45 || !tuner.an) return; last = t;             // ~20 readings a second
    tuner.an.getFloatTimeDomainData(tuner.buf);
    let sq = 0, mx = 0; for (let i = 0; i < tuner.buf.length; i++) { const x = tuner.buf[i]; sq += x * x; const ab = x < 0 ? -x : x; if (ab > mx) mx = ab; }
    tuner.level = Math.sqrt(sq / tuner.buf.length); tuner.maxAbs = Math.max(tuner.maxAbs, mx);
    // halve the sample rate (averaging pairs) — plenty for guitar, and ~4x less work per reading
    const half = tuner.half || (tuner.half = new Float32Array(tuner.buf.length / 2));
    for (let i = 0; i < half.length; i++) half[i] = (tuner.buf[2 * i] + tuner.buf[2 * i + 1]) * 0.5;
    tunerFeed(detectPitch(half, ac.sampleRate / 2));
  };
  tuner.raf = requestAnimationFrame(loopFn);
  // watchdog: total digital silence means the engine isn't getting the mic; rebuild it once, then explain
  const check = () => {
    if (!tuner.on) return;
    if (tuner.maxAbs > 1e-7) return;
    if (!tuner.rebuilt) {
      tuner.rebuilt = true;
      try { tuner.src.disconnect(); } catch (e) {}
      const a2 = rebuildAudio(); a2.resume().catch(() => {});
      tunerConnect(a2); setTimeout(check, 1800);
    } else { tuner.err = 'The microphone is on, but no sound is reaching the app. Close the tab or app completely and reopen it, then try again. If you use Bluetooth headphones, try without them.'; render(); }
  };
  setTimeout(check, 1500);
  render();
}
/* mic → analyser → silent output (Safari only processes nodes that lead to the speakers) */
function tunerConnect(a){
  tuner.src = a.createMediaStreamSource(tuner.stream);
  tuner.an = a.createAnalyser(); tuner.an.fftSize = 4096; tuner.buf = new Float32Array(tuner.an.fftSize); tuner.half = null;
  const sink = a.createGain(); sink.gain.value = 0;
  tuner.src.connect(tuner.an); tuner.an.connect(sink); sink.connect(a.destination);
  tuner.maxAbs = 0;
}
function tunerStop(){
  tuner.on = false; cancelAnimationFrame(tuner.raf);
  try { if (tuner.src) tuner.src.disconnect(); } catch (e) {}
  closeMic(tuner.stream);
  tuner.stream = tuner.src = tuner.an = null; tuner.reading = null; releaseWake(); render();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && tuner.on) tunerStop(); });
/* turn raw detections into a steady reading: median of recent notes, nearest string of the current tuning */
/* calm by design: a new note must show up 3 readings in a row before it takes over (one stray octave
   or harmonic is ignored), the last reading is held briefly as a note fades, and the needle eases */
function tunerFeed(p, now){
  now = now == null ? Date.now() : now;
  const hist = tuner.hist, cur = hist.length ? median(hist) : null;
  const m = p ? 69 + 12 * Math.log2(p.freq / 440) : null;
  const sameNote = m != null && cur != null && Math.abs(m - cur) <= 0.7;
  const usable = m != null && p.clarity >= (sameNote ? 0.55 : 0.7);   // easier to keep a note than to start one
  if (!usable) {
    tuner.cand = [];
    if (tuner.reading && now - (tuner.lastGood || 0) > 1200) { tuner.hist = []; tuner.reading = null; tuner.inTuneSince = 0; }
    tunerPaint(); return;
  }
  tuner.lastGood = now;
  if (cur == null || sameNote) { tuner.cand = []; hist.push(m); if (hist.length > 9) hist.shift(); }
  else {
    const c = tuner.cand || (tuner.cand = []);
    if (c.length && Math.abs(m - median(c)) > 0.5) c.length = 0;
    c.push(m);
    if (c.length < 3) { tunerPaint(); return; }                     // not convinced yet: keep showing the current note
    tuner.hist = c.slice(); tuner.cand = []; tuner.disp = null; tuner.inTuneSince = 0;
  }
  const mm = median(tuner.hist);
  tuner.disp = tuner.disp == null ? mm : tuner.disp + 0.35 * (mm - tuner.disp);      // ease the needle
  const v = tuner.disp, near = Math.round(v), cents = Math.round((v - near) * 100);
  const tun = TUNINGS[state.tuning].midi;
  let sIdx = 0; tun.forEach((t, k) => { if (Math.abs(t - v) < Math.abs(tun[sIdx] - v)) sIdx = k; });
  const strCents = Math.round((v - tun[sIdx]) * 100);
  tuner.reading = {freq:440 * Math.pow(2, (v - 69) / 12), midi:near, cents, s:sIdx, strCents, steady:tuner.hist.length >= 3};
  // in tune within ±5 cents; it takes drifting past ±8 to lose it (no flicker at the edge)
  const lim = tuner.inTuneSince ? 8 : 5;
  if (Math.abs(cents) <= lim && tuner.reading.steady) { if (!tuner.inTuneSince) tuner.inTuneSince = now; } else tuner.inTuneSince = 0;
  tunerPaint();
}
/* update just the tuner display, not the whole page, ~20 times a second */
function tunerLevelHtml(){
  if (!tuner.on) return '';
  const lv = tuner.level || 0, db = lv > 0 ? 20 * Math.log10(lv) : -100, pct = Math.max(0, Math.min(100, (db + 66) / 60 * 100));
  const msg = tuner.maxAbs <= 1e-7 ? 'No sound reaching the app yet…' : lv < 0.002 ? 'Very quiet: play louder or move the phone closer' : 'Hearing you';
  return `<span class="tlevel" aria-label="Input level"><i style="width:${pct.toFixed(0)}%"></i></span><span class="tsub">Input: ${msg}</span>`;
}
function tunerPaint(){
  const el = $('#tunerView'); if (!el) return;
  const r = tuner.reading;
  if (!r) { el.className = 'tview idle'; el.innerHTML = `<span class="tnote">–</span><span class="tsub">${tuner.on ? 'Play one string and let it ring' : 'Tap Start tuner and allow the microphone'}</span><span class="tmeter"><i style="left:50%"></i></span>${tunerLevelHtml()}`; return; }
  const ok = tuner.inTuneSince && Date.now() - tuner.inTuneSince > 400;
  const pos = 50 + Math.max(-50, Math.min(50, r.cents));
  const sNote = TUNINGS[state.tuning].midi[r.s];
  const hint = Math.abs(r.strCents) <= 300
    ? `${strOrd(r.s)} string ${pn(noteName(mod(sNote)))} · ${Math.abs(r.strCents) <= 5 ? 'in tune' : Math.abs(r.strCents) + ' cents ' + (r.strCents < 0 ? 'flat, tune up' : 'sharp, tune down')}`
    : 'Not near an open string of this tuning';
  el.className = 'tview' + (ok ? ' ok' : Math.abs(r.cents) <= 10 ? ' near' : '');
  el.innerHTML = `<span class="tnote">${pn(noteName(mod(r.midi)))}<small>${Math.floor(r.midi / 12) - 1}</small></span>
    <span class="tsub">${r.cents > 0 ? '+' : ''}${r.cents} cents · ${r.freq.toFixed(1)} Hz</span>
    <span class="tmeter"><b></b><i style="left:${pos}%"></i></span><span class="tsub">${hint}</span>${tunerLevelHtml()}`;
}

/* ================= tempo test: you judge each pass, the app climbs the tempo ================= */
let tt = null;
function ttTarget(){
  const s = state.session, items = state.lesson.items;
  if (s && !s.done && items[s.idx] && items[s.idx].kind !== 'quiz') { const it = items[s.idx]; return {key:itemKey(it), title:logTitleFor(it), fromLesson:true}; }
  const x = itemFromNeck();
  if (x) { state.lesson.nextItem--; return {key:itemKey(x), title:logTitleFor(x)}; }
  return {key:'free', title:'Free exercise'};
}
function lastClean(key){ let best = null; practiceLog.forEach(e => { if (e.key === key && e.clean) best = e.clean; }); return best; }
async function ttStart(){
  const cfg = state.ttCfg, tg = ttTarget();
  const auto = cfg.judge === 'mic';
  if (auto && !state.micCal) { toast('Calibrate mic timing first: it takes about 15 seconds.'); return; }
  if (auto && !(await micTimingStart())) return;
  const custom = ($('#ttName') && $('#ttName').value.trim()) || '';
  if (custom) { tg.key = 'text|' + custom.toLowerCase(); tg.title = custom; tg.fromLesson = false; }
  const prev = lastClean(tg.key);
  const start = prev ? Math.max(30, prev - cfg.step * 2) : state.metro.bpm;
  tt = Object.assign(tg, {bpm:start, start, streak:0, slips:0, best:null, passes:[], t0:Date.now(), prev, auto, lastPass:null, passBar:null});
  setBpm(start);
  if (!metro.on) { metroStart(); tt.passBar = 1; }                 // bar 0 is a count-in
  else tt.passBar = Math.floor(metro.tick / (state.metro.sub * state.metro.beats)) + 2;
  if (auto) micT.onsets = [];
  render(); revealNeck();
}
function ttMark(ok, manual){
  if (!tt) return;
  const cfg = state.ttCfg;
  if (manual && tt.auto) tt.lastPass = null;        // a tap overrides the mic for this pass
  tt.passes.push({bpm:tt.bpm, ok, by:manual || !tt.auto ? 'me' : 'mic'});
  if (ok) {
    tt.streak++;
    if (tt.streak >= cfg.need) {
      tt.best = tt.bpm; tt.streak = 0; tt.slips = 0;
      if (tt.bpm + cfg.step > 260) { ttEnd(); return; }
      tt.bpm += cfg.step; setBpm(tt.bpm);
      toast(`Clean at ${tt.best} bpm. Now try ${tt.bpm}.`);
    }
  } else {
    tt.streak = 0; tt.slips++;
    if (tt.slips >= cfg.slips) { ttEnd(); return; }
    toast(`Slipped at ${tt.bpm} bpm. ${cfg.slips - tt.slips} more slip${cfg.slips - tt.slips > 1 ? 's' : ''} here ends the test.`);
  }
  render();
}
function ttEnd(cancel){
  if (!tt) return;
  const r = tt; tt = null;
  if (r.auto) micTimingStop();
  if (!cancel && r.passes.length) {
    logEntry({kind:'tempo', key:r.key, title:r.title, ms:Date.now() - r.t0, bpm:Math.max(...r.passes.map(p => p.bpm)), clean:r.best || null, test:{start:r.start, passes:r.passes.length, judge:r.auto ? 'mic' : 'me'}});
    if (r.fromLesson && r.best && state.session && !state.session.done) state.session.clean = Math.max(state.session.clean || 0, r.best);
    state.ttLast = {title:r.title, best:r.best, prev:r.prev, start:r.start, passes:r.passes.length};
    if (r.best) setBpm(r.best);
    toast(r.best ? `Tempo test: clean at ${r.best} bpm${r.prev ? (r.best > r.prev ? `, up from ${r.prev}` : r.best === r.prev ? ', same as last time' : `, last time ${r.prev}`) : ''}.` : `No clean tempo yet. Try starting slower than ${r.start} bpm.`);
  }
  render();
}

/* ================= mic timing: onsets, calibration and auto-judged passes ================= */
/* in-place radix-2 FFT (re, im of length N, a power of two) */
function fft(re, im){
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
/* note-start detector: spectral flux. A new pluck adds energy at new frequencies even while
   earlier notes are still ringing, which plain loudness can't see. ~5 ms steps over a ~21 ms window. */
function makeOnsetDetector(sr){
  const N = 1024, hop = 256, ring = new Float32Array(N), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const re = new Float32Array(N), im = new Float32Array(N), prev = new Float32Array(N / 2);
  const lo = Math.floor(70 / sr * N), hi = Math.min(N / 2, Math.ceil(5000 / sr * N));     // guitar range
  const st = {pending:0, hist:[], last:-1, above:false};
  let written = 0, head = 0;                                         // circular buffer: head is the oldest sample
  return (data, t0) => {
    const out = [];
    for (let i = 0; i < data.length; i++) {
      ring[head] = data[i]; head = (head + 1) & (N - 1); written++;
      if (++st.pending < hop || written < N) continue;
      st.pending = 0;
      let rms = 0;
      for (let k = 0; k < N; k++) { const x = ring[(head + k) & (N - 1)]; re[k] = x * win[k]; im[k] = 0; rms += x * x; }
      rms = Math.sqrt(rms / N);
      fft(re, im);
      let flux = 0;
      // magnitudes scaled so a full-scale sine reads 1 (Hann gain is N/4): then leakage from sounds
      // outside the guitar band (like the 9 kHz mic-mode click) stays negligible
      for (let k = lo; k < hi; k++) { const m = Math.log(1 + 100 * Math.hypot(re[k], im[k]) / (N / 4)); const dd = m - prev[k]; if (dd > 0) flux += dd; prev[k] = m; }
      const base = st.hist.length ? median(st.hist) : 0;
      const tEnd = t0 + (i + 1) / sr;                                  // the newest sample in the window
      const on = rms > 0.0015 && flux > base * 2.2 + 2;
      if (on && !st.above && tEnd - st.last > 0.06) { const t = tEnd - hop / (2 * sr); out.push(t); st.last = t; }
      st.above = on;
      st.hist.push(flux); if (st.hist.length > 30) st.hist.shift();
    }
    return out;
  };
}
/* grade one pass: every expected click needs a note within the window; extras are counted */
function gradePass(grid, onsets, latencyS, tolS){
  const used = new Set(), errs = []; let hits = 0;
  grid.forEach(g => {
    const want = g + latencyS; let bi = -1, bd = Infinity;
    onsets.forEach((o, k) => { if (used.has(k)) return; const dd = Math.abs(o - want); if (dd < bd) { bd = dd; bi = k; } });
    if (bi >= 0 && bd <= tolS) { used.add(bi); hits++; errs.push(onsets[bi] - want); } else errs.push(null);
  });
  const first = grid[0] + latencyS - tolS, lastG = grid[grid.length - 1] + latencyS + tolS;
  const extras = onsets.filter((o, k) => !used.has(k) && o >= first && o <= lastG).length;
  const e = errs.filter(x => x != null), mean = e.length ? e.reduce((a, x) => a + x, 0) / e.length : 0;
  const sd = e.length > 1 ? Math.sqrt(e.reduce((a, x) => a + (x - mean) * (x - mean), 0) / (e.length - 1)) : 0;
  return {hits, total:grid.length, extras, mean, sd, errs, clean:hits === grid.length && extras <= 1};
}
/* calibration: median click-to-note gap, and how consistent it was */
/* phones can add a lot of round-trip delay (speaker -> mic -> browser buffers), so first find the
   delay that lines up the most notes with clicks (searching -150..+500 ms), then measure around it */
function calcLatency(grid, onsets, diag){
  diag = diag || {};
  const near = (t, w) => { let bd = Infinity; onsets.forEach(o => { const dd = o - t; if (Math.abs(dd) < Math.abs(bd)) bd = dd; }); return Math.abs(bd) <= w ? bd : null; };
  let best = 0, bestN = -1;
  for (let c = -0.15; c <= 0.5001; c += 0.005) {
    const n = grid.filter(g => near(g + c, 0.04) != null).length;
    if (n > bestN || (n === bestN && Math.abs(c) < Math.abs(best))) { bestN = n; best = c; }
  }
  const offs = [];
  grid.forEach(g => { const d = near(g + best, 0.08); if (d != null) offs.push(best + d); });
  if (offs.length < Math.ceil(grid.length * 0.6)) {
    const heard = onsets.filter(o => o >= grid[0] - 0.3 && o <= grid[grid.length - 1] + 0.8).length;
    let why;
    if (diag.peak != null && diag.peak < 1e-4) why = 'No sound reached the app from the microphone. Check the mic permission, then close and reopen the app.';
    else if (heard < Math.ceil(grid.length * 0.6)) why = `Only ${heard} note${heard === 1 ? ' was' : 's were'} picked up (of ${grid.length}). Play louder and sharper, close to the phone, and let each note stop before the next.`;
    else why = `Heard ${heard} notes, but only ${offs.length} lined up with the clicks. Make sure you can hear the click clearly (turn the volume up), and play one note exactly on each click.`;
    return {ok:false, n:offs.length, heard, why};
  }
  const med = median(offs), mad = median(offs.map(x => Math.abs(x - med))) * 1.4826;
  if (mad > 0.03) return {ok:false, n:offs.length, why:'Your notes were spread out too much to measure. Try again, matching each click as closely as you can.'};
  return {ok:true, n:offs.length, ms:Math.round(med * 1000), sd:Math.round(mad * 1000)};
}
const STRICT = {relaxed:[0.05, 'Relaxed ±50 ms'], normal:[0.035, 'Normal ±35 ms'], strict:[0.02, 'Strict ±20 ms']};
/* shared microphone tap for timing (sample-accurate blocks with their audio-clock time) */
const micT = {stream:null, src:null, proc:null, detect:null, onsets:[], on:false};
async function micTimingStart(){
  if (micT.on) return true;
  if (loop.on) { loopStop(); toast('The play-along loop is paused while the mic judges your timing.'); }
  const a0 = getAudio(); if (!a0) return false; if (a0.state !== 'running') a0.resume().catch(() => {});
  micT.err = '';
  const r = await openMic();
  if (!r.stream) { micT.err = r.err; render(); return false; }
  micT.stream = r.stream;
  const a = await audioForMic(r.stream);                // fresh engine if the mic runs at a different sample rate
  micT.src = a.createMediaStreamSource(micT.stream);
  micT.proc = a.createScriptProcessor(1024, 1, 1);
  micT.detect = makeOnsetDetector(a.sampleRate); micT.onsets = []; micT.peak = 0;
  micT.proc.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0);
    const t0 = (e.playbackTime || a.currentTime) - d.length / a.sampleRate;     // when this block was captured, on the audio clock
    let pk = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; }
    if (pk > micT.peak) micT.peak = pk;
    const found = micT.detect(d, t0);
    if (found.length) { micT.onsets.push(...found); if (micT.onsets.length > 600) micT.onsets.splice(0, 200); }
  };
  const silent = a.createGain(); silent.gain.value = 0;        // keep the processor running without playing the mic back
  micT.src.connect(micT.proc); micT.proc.connect(silent); silent.connect(a.destination);
  micT.on = true; return true;
}
function micTimingStop(){
  try { if (micT.proc) { micT.proc.onaudioprocess = null; micT.proc.disconnect(); } if (micT.src) micT.src.disconnect(); } catch (e) {}
  closeMic(micT.stream);
  Object.assign(micT, {stream:null, src:null, proc:null, detect:null, onsets:[], on:false});
}
/* calibration run: 1 bar count-in, then 3 bars of quarter notes at 90 bpm */
let cal = null;
async function calStart(self){
  if (tt) ttEnd(true);
  if (!(await micTimingStart())) return;
  if (metro.on) metroStop();
  cal = {saved:clone(state.metro), t0:0, until:0, done:false, msg:'', self:!!self};
  Object.assign(state.metro, {bpm:90, beats:4, sub:1, accent:true, clickMode:'all', gap:{on:false, play:2, rest:2}, ladder:Object.assign({}, state.metro.ladder, {on:false})});
  metro.grid = []; micT.onsets = []; micT.peak = 0;
  metroStart();
  cal.until = ac.currentTime + 0.06 + 16 * (60 / 90) + 0.4;
  render();
}
function calTick(){
  if (!cal || cal.done || !ac) return;
  const beatsDone = (metro.grid || []).filter(g => g.isBeat && g.bar >= 1 && g.t < ac.currentTime - 0.15).length;
  const g0 = (metro.grid || []).find(g => g.isBeat && g.bar >= 1), heardNow = g0 ? micT.onsets.filter(o => o >= g0.t - 0.3).length : 0;
  const prog = `${Math.min(12, beatsDone)} of 12 clicks · ${heardNow} note${heardNow === 1 ? '' : 's'} heard${micT.peak < 1e-4 ? ' · no mic sound yet' : ''}`;
  document.querySelectorAll('.calprog').forEach(el => { el.textContent = prog; });
  if (ac.currentTime < cal.until + 0.3) return;                // a little extra so late-arriving notes still count
  const grid = metro.grid.filter(g => g.isBeat && g.bar >= 1 && g.bar <= 3).map(g => g.t);
  const r = calcLatency(grid, micT.onsets.slice(), {peak:micT.peak});
  metroStop(); Object.assign(state.metro, cal.saved); setBpm(cal.saved.bpm);
  micTimingStop();
  if (r.ok) { state.micCal = {ms:r.ms, sd:r.sd, at:Date.now(), self:cal.self}; toast(`Calibrated: ${cal.self ? 'sound' : 'your notes'} land${cal.self ? 's' : ''} ${Math.abs(r.ms)} ms ${r.ms >= 0 ? 'after' : 'before'} the click (±${r.sd} ms).`); cal = null; }
  else { cal.done = true; cal.msg = cal.self ? 'The mic could not pick out the clicks. Turn the volume up, unplug headphones, and keep the room quiet. Or calibrate by playing.' : r.why; }
  render();
}
setInterval(calTick, 200);
/* auto-judged tempo test: grade each pass from the mic, then step like the manual test */
function ttAutoCheck(){
  if (!tt || !tt.auto || !ac || !metro.grid) return;
  const c = state.ttCfg, bars = c.bars || 2, now = ac.currentTime;
  if (tt.passBar == null) return;
  const win = metro.grid.filter(g => g.bar >= tt.passBar && g.bar < tt.passBar + bars);
  const lastG = win.length ? win[win.length - 1] : null;
  if (!lastG || win.length < bars * state.metro.beats * state.metro.sub) return;     // pass not fully scheduled yet
  const tol = STRICT[c.strict || 'normal'][0], lat = (state.micCal ? state.micCal.ms : 0) / 1000;
  if (now < lastG.t + lat + tol + 0.12) return;                                     // wait for the last note of the pass
  const grid = win.map(g => g.t);
  const r = gradePass(grid, micT.onsets.filter(o => o >= grid[0] + lat - tol - 0.05 && o <= lastG.t + lat + tol + 0.05), lat, tol);
  tt.lastPass = r;
  const before = tt.bpm;
  ttMark(r.clean);
  if (!tt) return;
  // after a tempo change, give one free bar to settle in before grading again
  tt.passBar = lastG.bar + 1 + (tt.bpm !== before ? 1 : 0);
}
setInterval(ttAutoCheck, 100);

/* ================= Time Check: the click disappears, the mic measures what your time does without it ================= */
const TC_WHAT = {quarters:['Quarters', 1], eighths:['8ths', 2], triplets:['Triplets', 3], sixteenths:['16ths', 4], backbeat:['2 & 4', 1], free:['Anything (16th grid)', 4]};
const TC_PLANS = {grow:'1 → 2 → 4 → 8', 1:'1 bar', 2:'2 bars', 4:'4 bars', 8:'8 bars'};
const TC_HELD = 0.04;                 // a silence counts as held if you come back within 40 ms
const TIMEKEY = 'fretboard-atlas-time-v1';
let timeLog = [];
try { const t = JSON.parse(localStorage.getItem(TIMEKEY)); if (Array.isArray(t)) timeLog = t.filter(x => x && x.ts); } catch (e) {}
function saveTimeLog(){ syncDirty(); try { localStorage.setItem(TIMEKEY, JSON.stringify(timeLog.slice(-500))); } catch (e) {} }
state.tcCfg = Object.assign({what:'quarters', plan:'grow'}, state.tcCfg || {});
if (!TC_WHAT[state.tcCfg.what]) state.tcCfg.what = 'quarters';
if (!TC_PLANS[state.tcCfg.plan]) state.tcCfg.plan = 'grow';
let tc = null, tcLast = null; const tcOn = () => !!tc;
/* the round as stretches of bars: a count-in, then click and silence in turn, ending on click */
function tcSegs(plan){
  const offs = plan === 'grow' ? [1, 2, 4, 8] : plan === '8' ? [8, 8] : [+plan, +plan, +plan];
  const out = [{bars:1, on:true, count:true}, {bars:2, on:true}];
  offs.forEach(n => out.push({bars:n, on:false}, {bars:2, on:true}));
  let b = 0; out.forEach(s => { s.bar = b; b += s.bars; });
  return out;
}
const tcBars = segs => segs.reduce((a, s) => a + s.bars, 0);
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const sdOf = a => { if (a.length < 2) return 0; const m = avg(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); };
/* spec: {t0, spb, beats, segs, what}. Every note is matched to the slot it was meant for, following gradual drift, so a
   note 200 ms early after eight silent bars still counts as that note. */
function analyzeTime(spec, onsets, lat){
  const {t0, spb, beats, segs, what} = spec, sub = TC_WHAT[what][1], step = spb / sub, barT = spb * beats, slots = [];
  segs.forEach((s, si) => { if (s.count) return;
    for (let k = 0; k < s.bars * beats * sub; k++) {
      const beat = Math.floor(k / sub) % beats, frac = k % sub;
      if (what === 'backbeat' && beat % 2 === 0) continue;
      slots.push({t:s.bar * barT + k * step, si, beat, frac, inSeg:k * step});
    } });
  const gap = what === 'backbeat' ? spb * 2 : step, tol = gap * (what === 'free' ? 0.5 : 0.4);
  let phi = 0, cur = -1, extras = 0; const hit = new Map();
  onsets.map(o => o - lat - t0).sort((a, b) => a - b).forEach(o => {
    if (o < slots[0].t - tol || o > slots[slots.length - 1].t + gap) return;
    let x = o - phi, bi = 0, bd = Infinity;
    slots.forEach((s, k) => { const d = Math.abs(x - s.t); if (d < bd) { bd = d; bi = k; } });
    if (slots[bi].si !== cur) {            // the click is back (or just went): forget the drift once it is audible again
      cur = slots[bi].si;
      if (segs[cur].on) { phi = 0; x = o; bd = Infinity; slots.forEach((s, k) => { const d = Math.abs(x - s.t); if (d < bd) { bd = d; bi = k; } }); }
    }
    if (bd > tol) { extras++; return; }
    const err = o - slots[bi].t, had = hit.get(bi);
    if (had != null && Math.abs(had - phi) <= Math.abs(err - phi)) { extras++; return; }
    if (had != null) extras++;
    hit.set(bi, err); phi += 0.3 * (err - phi);
  });
  const notes = [...hit.entries()].sort((a, b) => a[0] - b[0]).map(([k, err]) => Object.assign({k, err}, slots[k]));
  const need = what === 'free' ? (tcBars(segs) - 1) * 1.5 : slots.length * 0.5;
  if (notes.length < need) return {ok:false, n:notes.length, heard:onsets.length, why:onsets.length < need ? `Only ${onsets.length} note${onsets.length === 1 ? ' was' : 's were'} picked up. Play a little louder or sharper, close to the mic.` : `Heard ${onsets.length} notes, but only ${notes.length} of ${slots.length} lined up with ${TC_WHAT[what][0].toLowerCase()}. Check “What you play”, or choose Anything.`};
  const settled = n => !(segs[n.si].on && n.si > 1 && n.inSeg < spb * 0.99);        // the first beat after a silence is the catch-up
  const onNotes = notes.filter(n => segs[n.si].on && settled(n));
  const place = onNotes.length ? avg(onNotes.map(n => n.err)) : 0;
  // spread: how much neighbouring notes disagree. Slow drift cancels out of it.
  const diffs = []; for (let i = 1; i < notes.length; i++) { const a = notes[i - 1], b = notes[i]; if (a.si === b.si && settled(a) && settled(b) && b.t - a.t < gap * 2.5) diffs.push(b.err - a.err); }
  const spread = diffs.length >= 4 ? Math.sqrt(avg(diffs.map(d => d * d)) / 2) : null;
  const silences = segs.map((s, si) => ({s, si})).filter(x => !x.s.on).map(({s, si}) => {
    const ns = notes.filter(n => n.si === si), before = notes.filter(n => n.si === si - 1 && settled(n));
    if (ns.length < Math.max(3, what === 'backbeat' || what === 'quarters' ? 2 : 3) && !(ns.length === 2 && what === 'backbeat' && s.bars === 1)) return {bars:s.bars, drift:null};
    const base = before.length ? median(before.map(n => n.err)) : place;
    // a straight line through the silence, read off where the click comes back
    const mt = avg(ns.map(n => n.inSeg)), me = avg(ns.map(n => n.err)), vv = ns.reduce((a, n) => a + (n.inSeg - mt) ** 2, 0);
    const slope = ns.length >= 6 && vv ? ns.reduce((a, n) => a + (n.inSeg - mt) * (n.err - me), 0) / vv : null;
    const len = s.bars * barT, end = slope != null ? me + slope * (len - mt) : avg(ns.slice(-2).map(n => n.err)), drift = end - base;
    return {bars:s.bars, drift, bpm:60 / spb / (1 + drift / len)};
  });
  // where it slips: one kind of note that sits away from its neighbours
  const r = notes.filter(settled).map(n => { const near = notes.filter(m => m.si === n.si && m !== n && Math.abs(m.t - n.t) <= gap * 4.1); return near.length >= 3 ? Object.assign({r:n.err - avg(near.map(m => m.err))}, n) : null; }).filter(Boolean);
  const groups = [];
  for (let b = 0; b < beats; b++) groups.push([`beat ${b + 1}`, r.filter(n => n.beat === b && n.frac === 0)]);
  if (sub > 1) groups.push(['the notes between the beats', r.filter(n => n.frac > 0)]);
  groups.push(['the note after a rest', r.filter(n => { const i = notes.findIndex(m => m.k === n.k); return i > 0 && notes[i - 1].si === n.si && n.t - notes[i - 1].t > gap * 1.5; })]);
  let where = null;
  groups.forEach(([name, g]) => { if (g.length < 6) return; const m = avg(g.map(n => n.r)), se = sdOf(g.map(n => n.r)) / Math.sqrt(g.length); if (Math.abs(m) >= 0.01 && Math.abs(m) > 3 * se && (!where || Math.abs(m) > Math.abs(where.ms))) where = {name, ms:m}; });
  const sizes = [...new Set(silences.map(x => x.bars))].sort((a, b) => a - b);
  let held = 0; for (const n of sizes) { if (silences.filter(x => x.bars === n).every(x => x.drift != null && Math.abs(x.drift) <= TC_HELD)) held = n; else if (sizes.length > 1) break; }
  return {ok:true, n:notes.length, total:slots.length, extras, place, spread, silences, where, held, max:sizes[sizes.length - 1], notes};
}
async function tcStart(){
  if (!state.micCal) { toast('Calibrate mic timing first: it takes about 15 seconds.'); return; }
  if (tt) ttEnd(true); if (tuner.on) tunerStop(); if (quiz) quizEnd(true); if (sp.on) scalePlayStop(true); if (drone.on) droneStop();
  if (loop.on) loopStop(); if (metro.on) metroStop();
  if (!(await micTimingStart())) return;
  const m = state.metro, segs = tcSegs(state.tcCfg.plan), spb = 60 / m.bpm, beats = Math.max(2, m.beats), t0 = ac.currentTime + 0.4;
  const clicks = []; segs.forEach(s => { if (s.on) for (let k = 0; k < s.bars * beats; k++) clicks.push({t:t0 + (s.bar * beats + k) * spb, acc:k % beats === 0}); });
  micT.onsets = [];
  tc = {spec:{t0, spb, beats, segs, what:state.tcCfg.what}, plan:state.tcCfg.plan, bpm:m.bpm, clicks, next:0, all:[], end:t0 + tcBars(segs) * beats * spb, began:Date.now(), seg:-1, timer:setInterval(tcTick, 30)};
  requestWake(); tcTick(); render();
}
function tcTick(){
  if (!tc || !ac) return;
  const now = ac.currentTime, S = tc.spec;
  while (tc.next < tc.clicks.length && tc.clicks[tc.next].t < now + 0.15) { const c = tc.clicks[tc.next++]; if (c.t > now - 0.02) playClick(c.acc ? 'acc' : 'beat', Math.max(now, c.t)); }
  if (micT.onsets.length) { tc.all.push(...micT.onsets); micT.onsets = []; }
  const bar = (now - S.t0) / (S.spb * S.beats), si = Math.max(0, S.segs.findIndex(s => bar < s.bar + s.bars));
  if (si !== tc.seg && bar < tcBars(S.segs)) { tc.seg = si; tcPaint(); }
  const el = $('#tcHeard'); if (el) el.textContent = `${tc.all.length} notes heard`;
  if (now > tc.end + state.micCal.ms / 1000 + 0.35) tcEnd();
}
function tcSegText(){
  const s = tc && tc.seg >= 0 ? tc.spec.segs[tc.seg] : null;
  return !s || s.count ? ['Count-in', 'Come in on the next 1'] : s.on ? ['Click', 'Lock back in'] : ['Silence', `${s.bars} bar${s.bars > 1 ? 's' : ''}. Keep playing.`];
}
function tcPaint(){ const el = $('#tcNow'); if (!el || !tc) return; const [a, b] = tcSegText(); el.className = 'tcnow' + (a === 'Silence' ? ' quiet' : ''); el.innerHTML = `<b>${a}</b><span>${b}</span>`; }
function tcEnd(cancel){
  if (!tc) return;
  const r = tc; tc = null; clearInterval(r.timer);
  micTimingStop(); releaseWake();
  if (!cancel) {
    const x = analyzeTime(r.spec, r.all, state.micCal.ms / 1000); Object.assign(x, {bpm:r.bpm, what:r.spec.what, plan:r.plan, spec:r.spec});
    tcLast = x;
    if (x.ok) {
      timeLog.push({ts:Date.now(), bpm:r.bpm, what:x.what, plan:r.plan, held:x.held, max:x.max, place:Math.round(x.place * 1000), spread:x.spread == null ? null : Math.round(x.spread * 1000), sil:x.silences.map(s => [s.bars, s.drift == null ? null : Math.round(s.drift * 1000)])});
      saveTimeLog();
      if (!(state.session && !state.session.done)) logEntry({kind:'time', key:'time', title:'Time Check', ms:Date.now() - r.began, bpm:null, clean:null});
    }
  }
  render();
}
/* what to do next: the first silence that slipped, or the same thing slower, which is harder */
function tcNext(x){
  if (!x.ok) return null;
  if (x.held < x.max) { const n = x.silences.map(s => s.bars).find(b => b > x.held) || x.max; return x.plan === String(n) ? (n > 1 ? {plan:String(n / 2), bpm:x.bpm, t:`Step back to ${n / 2}-bar silences`} : {plan:'1', bpm:x.bpm, t:'Again'}) : {plan:String(n), bpm:x.bpm, t:`Work on ${n}-bar silences`}; }
  if (x.max < 8) return {plan:String(x.max * 2), bpm:x.bpm, t:`Move up to ${x.max * 2}-bar silences`};
  return x.bpm > 50 ? {plan:x.plan, bpm:Math.max(40, x.bpm - 15), t:`Same again at ${Math.max(40, x.bpm - 15)} bpm (slower is harder)`} : {plan:x.plan, bpm:x.bpm, t:'Again'};
}
const msT = s => Math.abs(Math.round(s * 1000)) + ' ms';
function tcPlot(x){
  const W = 340, H = 170, S = x.spec, barT = S.spb * S.beats, T = tcBars(S.segs) * barT, t1 = S.segs[1].bar * barT;
  const top = Math.max(60, Math.min(250, Math.ceil(Math.max(...x.notes.map(n => Math.abs(n.err * 1000))) / 20) * 20)), X = t => 34 + (t - t1) / (T - t1) * (W - 40), Y = ms => 14 + (H - 34) / 2 + Math.max(-top, Math.min(top, ms)) / top * (H - 34) / 2;
  let g = S.segs.filter(s => !s.on).map(s => `<rect class="q" x="${X(s.bar * barT).toFixed(1)}" y="14" width="${(X((s.bar + s.bars) * barT) - X(s.bar * barT)).toFixed(1)}" height="${H - 34}"/><text x="${((X(s.bar * barT) + X((s.bar + s.bars) * barT)) / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${s.bars}</text>`).join('');
  g += `<line class="z" x1="34" x2="${W - 6}" y1="${Y(0)}" y2="${Y(0)}"/><text x="0" y="22">early</text><text x="0" y="${Y(0) + 4}">0</text><text x="0" y="${H - 22}">late</text>`;
  g += x.notes.map(n => `<circle cx="${X(n.t).toFixed(1)}" cy="${Y(n.err * 1000).toFixed(1)}" r="2.6"><title>Bar ${Math.floor(n.t / barT)}, beat ${n.beat + 1}: ${msT(n.err)} ${n.err < 0 ? 'early' : 'late'}</title></circle>`).join('');
  return `<svg class="tcplot" viewBox="0 0 ${W} ${H}" role="img" aria-label="Each note, early above the line and late below. Shaded: the silences, with their length in bars.">${g}</svg><small class="opt-note">Each dot is a note: early above the line, late below (edge = ${top} ms). Shaded parts had no click; the number is bars.</small>`;
}
function renderTimeCheck(){
  const c = state.tcCfg, m = state.metro, M = state.micCal;
  if (tc) { const [a, b] = tcSegText(); return `<div class="card"><div class="sess"><span class="rl" style="color:inherit;opacity:.7">Time Check · ${tc.bpm} bpm · ${TC_WHAT[tc.spec.what][0]}</span><div class="tcnow${a === 'Silence' ? ' quiet' : ''}" id="tcNow"><b>${a}</b><span>${b}</span></div><small id="tcHeard" style="opacity:.75">0 notes heard</small><div class="row"><button type="button" class="btn" data-act="tccancel">Stop</button></div></div></div>`; }
  if (cal) return `<div class="card">${calPanel()}</div>`;
  let res = '';
  if (tcLast && !tcLast.ok) res = `<p class="mix-note warn" style="margin:0">${esc(tcLast.why)}</p>`;
  else if (tcLast) {
    const x = tcLast, nx = tcNext(x), rows = x.silences.map(s => `<div class="lrow"><span class="it"><b>${s.bars} bar${s.bars > 1 ? 's' : ''} of silence</b><small>${s.drift == null ? 'too few notes to tell' : Math.abs(s.drift) < 0.01 ? 'right with the click' : `${s.drift < 0 ? 'rushed' : 'dragged'}: played at about ${s.bpm.toFixed(1)} bpm`}</small></span><span class="lval">${s.drift == null ? '–' : `${Math.abs(s.drift) <= TC_HELD ? '✓ ' : '✕ '}<b>${msT(s.drift)}</b> ${s.drift < 0 ? 'early' : 'late'}`}</span></div>`).join('');
    const pl = Math.abs(x.place) < 0.008 ? 'right on it' : `${msT(x.place)} ${x.place < 0 ? 'ahead of' : 'behind'} it`;
    res = `<div class="tcres"><div class="tchead">${x.held ? `Held ${x.held} bar${x.held > 1 ? 's' : ''}` : 'Not held yet'}</div><span class="info">${x.bpm} bpm · ${TC_WHAT[x.what][0]} · held means you come back within 40 ms</span>
      <div class="lstats"><span><b>${x.spread == null ? '–' : '±' + Math.round(x.spread * 1000) + ' ms'}</b><small>note to note</small></span><span><b>${pl}</b><small>where you sit on the click</small></span></div>
      ${x.where ? `<p style="margin:0">Where it slips: <b>${x.where.name}</b> ${x.where.name.startsWith('the notes') ? 'land' : 'lands'} ${msT(x.where.ms)} ${x.where.ms < 0 ? 'early' : 'late'} against the notes around it.</p>` : ''}
      <div class="lrows">${rows}</div>${tcPlot(x)}
      ${M && M.self ? '' : '<small class="opt-note">“Where you sit” is measured from your own calibration, so a habit of playing early or late is partly hidden. Recalibrate with “Let it listen to itself” for a true reading.</small>'}
      <div class="row"><button type="button" class="btn primary big-btn" data-act="tcnext">▶ ${nx.t}</button></div></div>`;
  }
  const hist = timeLog.slice(-8).reverse().map(e => `<div class="lrow"><span class="it"><b>${e.held ? `Held ${e.held} bar${e.held > 1 ? 's' : ''}` : 'Not held'}${e.held < e.max ? ` of ${e.max}` : ''}</b><small>${e.bpm} bpm · ${(TC_WHAT[e.what] || ['?'])[0]} · ${new Date(e.ts).toLocaleDateString(undefined, {month:'short', day:'numeric'})}</small></span><span class="lval">${e.spread == null ? '' : `±<b>${e.spread}</b> ms`}</span></div>`).join('');
  const len = Math.round(tcBars(tcSegs(c.plan)) * Math.max(2, m.beats) * 60 / m.bpm);
  const calRow = `<div class="row"><span class="opt-note">${M ? `Calibrated${M.self ? ' by listening to itself' : ' by you playing along'}: ${Math.abs(M.ms)} ms (±${M.sd}).` : ''}</span><button type="button" class="btn${M ? '' : ' primary'}" data-act="calself">Let it listen to itself</button><button type="button" class="btn" data-act="calstart">Calibrate by playing</button></div>
    <span class="opt-note${M ? ' tip' : ''}">Listening to itself is the more accurate of the two: use the speaker, volume up, hands off. It can’t hear its own clicks through headphones.</span>`;
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>Time Check</b><span class="info">The click disappears. Keep going.</span></div>
    ${res}
    ${micT.err ? `<p class="mix-note warn" style="margin:0">${esc(micT.err)}</p>` : ''}
    <div class="row"><span class="rl">Tempo</span><button type="button" class="ib" data-act="mbpm" data-v="-5">−5</button><span class="val"><span data-bpm-out>${m.bpm}</span> bpm</span><button type="button" class="ib" data-act="mbpm" data-v="5">+5</button><span class="info">about ${fmt(len * 1000)}</span></div>
    <div class="row"><button type="button" class="btn${tcLast && tcLast.ok ? '' : ' primary'} big-btn" data-act="tcstart"${M ? '' : ' disabled'}>▶ Start round</button></div>
    ${M ? '' : '<span class="opt-note"><b>Calibrate first</b>, so your phone’s audio delay isn’t counted as your timing.</span>' + calRow}
    ${fold('tc', 'Adjust', `silences: ${TC_PLANS[c.plan]} · ${TC_WHAT[c.what][0]}${M ? ` · calibrated ±${M.sd} ms` : ''}`, `<div class="row"><span class="rl">Silences</span><div class="seg wrapseg">${['grow', '1', '2', '4', '8'].map(k => `<button type="button" data-act="tcplan" data-v="${k}" aria-pressed="${c.plan === k}">${TC_PLANS[k]}</button>`).join('')}</div></div>
    <div class="row"><span class="rl">What you play</span>${Object.entries(TC_WHAT).map(([k, [t]]) => `<button type="button" class="chip${c.what === k ? ' sel' : ''}" data-act="tcwhat" data-v="${k}" aria-pressed="${c.what === k}">${t}</button>`).join('')}</div>
    ${M ? calRow : ''}`)}
    ${M ? `<span class="opt-note tip">Single notes or muted stabs, not ringing chords. Wired headphones or the speaker; Bluetooth delay varies too much.</span>` : ''}
    ${hist ? fold('tchist', 'Recent rounds', String(Math.min(8, timeLog.length)), `<div class="lrows">${hist}</div>`) : ''}</div>`;
}
function calPanel(){
  return `<div class="sess"><span class="rl" style="color:inherit;opacity:.7">Calibrating mic timing</span>
    ${cal.done ? `<span class="timeup">${esc(cal.msg)}</span><div class="row"><button type="button" class="btn primary" data-act="${cal.self ? 'calself' : 'calstart'}">Try again</button><button type="button" class="btn" data-act="calcancel">Cancel</button></div>`
      : `<b style="font-size:18px">${cal.self ? 'Hands off: it’s listening to its own clicks' : 'Play a muted string on every click'}</b><small style="opacity:.75">${cal.self ? 'Speaker on, volume up, quiet room.' : 'One bar to get ready, then 12 clicks. Hold the phone near the guitar.'}</small><span class="time calprog" style="font-size:28px">0 of 12 clicks</span><div class="row"><button type="button" class="btn" data-act="calcancel">Cancel</button></div>`}</div>`;
}

/* ================= Takes: record yourself, keep it, listen back ================= */
state.tkCfg = Object.assign({over:'loop', mix:false}, state.tkCfg || {});
let takes = [], rec = null, recBusy = false, takeDb = null, takeArmed = null, takePlay = null;      // takePlay: {id, queue}
const takeAudio = new Audio(); let takeUrl = null;
function takeStore(){
  if (!takeDb) takeDb = new Promise((res, rej) => { try { const q = indexedDB.open('fretboard-atlas-takes', 1); q.onupgradeneeded = () => { q.result.createObjectStore('meta', {keyPath:'id'}); q.result.createObjectStore('blob'); }; q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } });
  return takeDb;
}
async function takeTx(fn, mode){
  const db = await takeStore();
  return new Promise((res, rej) => { const t = db.transaction(['meta', 'blob'], mode || 'readonly'); let out; t.oncomplete = () => res(out && out.result); t.onerror = t.onabort = () => rej(t.error); out = fn(t.objectStore('meta'), t.objectStore('blob')); });
}
async function takesLoad(){ try { takes = (await takeTx(m => m.getAll())) || []; if (state.tab === 'practice' && ['play', 'all'].includes(pgroup(state.ptab))) render(); } catch (e) { } }
function takeMime(){ return typeof MediaRecorder === 'undefined' ? null : ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)) || ''; }
async function takeStart(over){
  if (rec || recBusy) return;
  const mime = takeMime(), c = state.tkCfg, ov = over || c.over;
  if (mime == null) { toast('This browser can’t record audio.'); return; }
  if (ov === 'tab' && !tbHas(tbTab(), 0)) { toast('Put some notes or drums in the tab first.'); return; }
  if (ov === 'loop' && !loop.on && !backingChords().length) { toast('The loop is empty. Set one up in Play along, or record with a click.'); return; }
  const song = (($('#tkName') && $('#tkName').value.trim()) || '').slice(0, 60); c.name = song;
  if (tt) ttEnd(true); if (tc) tcEnd(true); if (tuner.on) tunerStop(); takeStopPlay();
  recBusy = true; let r;
  try { r = await openMic(); } finally { recBusy = false; }
  if (!r.stream) { state.tkErr = r.err; render(); return; }
  state.tkErr = '';
  try {
    const a = await audioForMic(r.stream), R = {stream:r.stream, chunks:[], nodes:[], mime, owned:null, latEst:latEst(a, r.stream)};      // (the browser's guess at the delay, for a take onto a track before it's measured)
    let out = r.stream;
    const one = micSide(a, r.stream);      // an interface's input 1 or 2: that side only, in the middle
    if (state.recQ === 'wav' && recOk(a)) {      // lossless: the input's own samples (and the backing, held back by the mic's delay, if it's mixed in)
      const sum = a.createGain(); one.node.connect(sum); R.nodes = one.nodes.concat([sum]);
      if (c.mix && ov !== 'track') { const d = a.createDelay(1); d.delayTime.value = Math.max(0, Math.min(0.9, (state.micCal ? state.micCal.ms : 0) / 1000)); bus.connect(d); d.connect(sum); R.nodes.push(d); R.bus = bus; R.delay = d; }
      R.wk = await recBegin(a, sum); R.mime = 'audio/wav';
    } else if (c.mix && ov !== 'track') {       // the mic arrives late, so the backing is held back by the same delay
      const dest = a.createMediaStreamDestination(), d = a.createDelay(1);
      d.delayTime.value = Math.max(0, Math.min(0.9, (state.micCal ? state.micCal.ms : 0) / 1000));
      one.node.connect(dest); bus.connect(d); d.connect(dest); R.nodes = one.nodes.concat([d]); R.bus = bus; R.delay = d; out = dest.stream;
    } else if (one.picked) { const dest = a.createMediaStreamDestination(); one.node.connect(dest); R.nodes = one.nodes; out = dest.stream; }
    else one.nodes.forEach(n => { try { n.disconnect(); } catch (e) {} });
    if (!R.wk) {      // compressed, by the browser's own recorder
      R.mr = new MediaRecorder(out, Object.assign({audioBitsPerSecond:state.recQ === 'high' ? 320000 : 128000}, mime ? {mimeType:mime} : {}));
      R.mr.ondataavailable = e => { if (e.data && e.data.size) R.chunks.push(e.data); };
      R.mr.onstop = () => takeSave(R);
      R.mr.onerror = () => takeStop();
    }
    r.stream.getAudioTracks().forEach(t => { t.onended = () => { if (rec === R) takeStop(); }; });
    if (R.mr) R.mr.start(1000); R.t0 = Date.now(); rec = R;
    if (ov === 'track') { const T = tbTab(), A = tbDoc(); if (loop.on) loopStop(); if (metro.on) metroStop(); R.recA = getAudio().currentTime; R.tab = T.id; R.trk = A.track.id; tbStart(0, {rec:true, tick:tba.at}); R.owned = 'track'; R.base = tbp.base; R.tk0 = tbp.tk0; recMeta(R); R.song = song || T.name + ' · ' + A.track.name; }
    else if (ov === 'tab') { const T = tbTab(); if (loop.on) loopStop(); if (metro.on) metroStop(); tbStart(0); R.owned = 'tab'; R.song = song || T.name; }
    else if (ov === 'loop') { if (!loop.on) { const had = metro.on; loopStart(true); R.owned = had ? 'loop' : 'both'; } R.song = song || loop.chords.slice(0, 8).map(x => x.name).join(' ') + (loop.chords.length > 8 ? ' …' : ''); }
    else if (ov === 'click') { if (!metro.on) { metroStart(); R.owned = 'metro'; } R.song = song || 'Over a click'; }
    else R.song = song || 'Free take';
    R.bpm = ov === 'none' ? null : ov === 'tab' || ov === 'track' ? tbTab().bpm : state.metro.bpm;
  } catch (e) { if (rec) takeStop(); else closeMic(r.stream); state.tkErr = 'The recording could not start. Try again, or reload the page.'; }
  requestWake(); render();
}
function takeStop(){
  if (!rec) return;
  const R = rec; rec = null; R.ms = Date.now() - R.t0;
  if (R.owned === 'both' || R.owned === 'loop') { if (loop.on) loopStop(); } else if (R.owned === 'metro' && metro.on) metroStop(); else if ((R.owned === 'tab' || R.owned === 'track') && tbp.on) tbStop(true);
  if (R.wk) recEnd(R.wk).then(x => { R.wav = x; takeSave(R); });
  else try { if (R.mr.state !== 'inactive') R.mr.stop(); else takeSave(R); } catch (e) { takeSave(R); }
  releaseWake(); render();
}
async function takeSave(R){
  if (R.saved) return; R.saved = true; if (rec === R) { rec = null; R.ms = Date.now() - R.t0; }
  try { if (R.bus) R.bus.disconnect(R.delay); R.nodes.forEach(n => n.disconnect()); } catch (e) {}
  closeMic(R.stream);
  const blob = R.wav ? R.wav.blob : new Blob(R.chunks, {type:((R.mr && R.mr.mimeType) || R.mime || 'audio/webm').split(';')[0]});
  if (R.wav) { R.ms = Math.round(R.wav.dur * 1000); if (R.wav.start != null) R.recA = R.wav.start; }      // lossless: its length, and the exact time its first sample came in (so it lines up to the sample)
  if (R.ms < 1000 || !blob.size) { toast('Too short to keep.'); render(); return; }
  if (!takes.length) storeKeep(false);      // the first take: ask the browser to keep them
  const meta = {id:Date.now(), ts:R.t0, ms:R.ms, song:R.song || 'Free take', bpm:R.bpm || null, star:false, size:blob.size, mime:blob.type};
  try { await takeTx((m, b) => { m.put(meta); b.put(blob, meta.id); }, 'readwrite'); takes.push(meta); toast('Take saved'); }
  catch (e) { meta.mem = blob; takes.push(meta); toast('This browser would not store the take. Download it before closing the page.'); }
  if (R.trk) tbClipFromTake(R, meta, blob);      // recorded onto an audio track: it goes there too
  if (R.ms >= 20000 && !(state.session && !state.session.done)) logEntry({kind:'take', key:'take|' + meta.song.toLowerCase(), title:'Take: ' + meta.song, ms:R.ms, bpm:null, clean:null});
  render();
}
const takeBlob = async t => t.mem || takeTx((m, b) => b.get(t.id));
function takeStopPlay(){ takeAudio.pause(); takePlay = null; if (takeUrl) { URL.revokeObjectURL(takeUrl); takeUrl = null; } }
async function takePlayId(id, queue){
  takeStopPlay();
  const t = takes.find(x => x.id === id); if (!t) return;
  if (loop.on) loopStop(); if (metro.on) metroStop(); if (drone.on) droneStop();
  let bl = null; try { bl = await takeBlob(t); } catch (e) {}
  if (!bl) { toast('That recording is no longer in this browser.'); return; }
  takePlay = {id, queue:queue || []}; takeUrl = URL.createObjectURL(bl); takeAudio.src = takeUrl;
  try { await takeAudio.play(); } catch (e) { if (takePlay && takePlay.id === id) { takeStopPlay(); toast('Tap play again.'); } }
  render();
}
takeAudio.addEventListener('ended', () => { const q = takePlay ? takePlay.queue : []; if (q.length) takePlayId(q[0], q.slice(1)); else { takeStopPlay(); render(); } });
setInterval(() => {
  if (rec) document.querySelectorAll('[data-rec-time]').forEach(el => { el.textContent = fmt(Date.now() - rec.t0); });
  if (takePlay) { const el = document.querySelector(`[data-tk-time="${takePlay.id}"]`); if (el) el.textContent = fmt(takeAudio.currentTime * 1000); }
}, 250);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (tc) tcEnd(true); if (rec) { takeStop(); toast('Recording stopped when the app went to the background. The take is saved.'); } } });
async function takeShare(t){
  let bl = null; try { bl = await takeBlob(t); } catch (e) {}
  if (!bl) { toast('That recording is no longer in this browser.'); return; }
  const d = new Date(t.ts), ext = /wav/.test(t.mime) ? 'wav' : /mp4/.test(t.mime) ? 'm4a' : /ogg/.test(t.mime) ? 'ogg' : 'webm', name = `${t.song.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 50) || 'take'} ${dayKey(t.ts)} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.${ext}`;
  const file = new File([bl], name, {type:t.mime});
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({files:[file]})) { try { await navigator.share({files:[file]}); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const u = URL.createObjectURL(bl), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
async function takeMeta(t){ if (!t.mem) try { await takeTx(m => { m.put(t); }, 'readwrite'); } catch (e) {} }
async function takeDelete(id){
  if (takePlay && takePlay.id === id) takeStopPlay();
  takes = takes.filter(x => x.id !== id); render();
  try { await takeTx((m, b) => { m.delete(id); b.delete(id); }, 'readwrite'); } catch (e) {}
}
function renderTakes(){
  const c = state.tkCfg, groups = {};
  takes.slice().sort((a, b) => b.ts - a.ts).forEach(t => { (groups[t.song] = groups[t.song] || []).push(t); });
  const ch = backingChords(), list = Object.entries(groups).map(([song, g]) => `<div class="tkgrp"><div class="row" style="justify-content:space-between"><b>${esc(song)}</b>${g.length > 1 ? `<button type="button" class="btn" data-act="tkcompare" data-id="${g[0].id}">▶ First, then latest</button>` : ''}</div>
    <div class="lrows">${g.map(t => { const on = takePlay && takePlay.id === t.id; return `<div class="lrow tkrow${on ? ' on' : ''}"><button type="button" class="ib" data-act="tkplay" data-id="${t.id}" aria-label="${on ? 'Stop' : 'Play'} take">${on ? '■' : '▶'}</button><span class="it"><b>${new Date(t.ts).toLocaleString(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'})}</b><small>${on ? `<span data-tk-time="${t.id}">${fmt(takeAudio.currentTime * 1000)}</span> of ` : ''}${fmt(t.ms)}${t.bpm ? ` · ${t.bpm} bpm` : ''}</small></span><span class="tkacts"><button type="button" class="ib" data-act="tkstar" data-id="${t.id}" aria-pressed="${!!t.star}" aria-label="Best take">${t.star ? '★' : '☆'}</button><button type="button" class="ib" data-act="tkshare" data-id="${t.id}" aria-label="Share or download">⤓</button><button type="button" class="ib" data-act="tkdel" data-id="${t.id}" aria-label="Delete take">${takeArmed === t.id ? 'Sure?' : '✕'}</button></span></div>`; }).join('')}</div></div>`).join('');
  const mb = takes.reduce((a, t) => a + (t.size || 0), 0) / 1048576;
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>Takes</b><span class="info">${takes.length ? `${takes.length} kept · ${mb < 0.1 ? '<0.1' : mb.toFixed(1)} MB` : 'Record, then listen back'}</span></div>
    ${rec ? `<div class="sess"><span class="rl" style="color:inherit;opacity:.7"><span class="recdot"></span> Recording · ${esc(rec.song || '')}</span><span class="time" data-rec-time>${fmt(Date.now() - rec.t0)}</span><div class="row"><button type="button" class="btn primary big-btn" data-act="tkstop">■ Stop and keep</button></div></div>`
    : `${state.tkErr ? `<p class="mix-note warn" style="margin:0">${esc(state.tkErr)}</p>` : ''}
      <div class="row"><button type="button" class="btn primary big-btn" data-act="tkrec"><span class="recdot"></span> Record</button></div>
      ${fold('tk', 'Adjust', `over ${{loop:'my loop', click:'a click', none:'nothing'}[c.over]}${c.over === 'loop' ? (ch.length ? ': ' + ch.slice(0, 8).map(x => esc(x.name)).join(' → ') : ' (empty)') : ''}${c.mix && c.over !== 'none' ? ' · mixed in' : ''}`, `<div class="row"><span class="rl">Over</span><div class="seg">${[['loop', 'My loop'], ['click', 'A click'], ['none', 'Nothing']].map(([k, t]) => `<button type="button" data-act="tkover" data-v="${k}" aria-pressed="${c.over === k}">${t}</button>`).join('')}</div></div>
      ${c.over === 'loop' ? `<span class="opt-note">${ch.length ? `${ch.slice(0, 8).map(x => esc(x.name)).join(' → ')}${ch.length > 8 ? ' …' : ''} at ${state.metro.bpm} bpm, after a one-bar count-in. Change it in Play along or the Looper.` : 'The loop is empty. Set one up in Play along or the Looper.'}</span>` : ''}
      ${c.over !== 'none' ? `<div class="row"><label class="chk"><input type="checkbox" id="tkMix" data-act="tkmix"${c.mix ? ' checked' : ''}> Add the ${c.over === 'loop' ? 'loop' : 'click'} to the recording</label><span class="opt-note">Turn on with headphones. On the speaker, the mic already hears it.${c.mix && !state.micCal ? ' Calibrate in Time first, or you will sound late against it.' : ''}</span></div>` : ''}
      <div class="row"><input type="text" class="task-in" id="tkName" maxlength="60" value="${esc($('#tkName') ? $('#tkName').value : c.name || '')}" placeholder="Name (optional): takes with the same name are kept together" aria-label="Name for this take"></div>`)}`}
    ${list || '<p class="opt-note" style="margin:0">One take today, one of the same thing in two weeks. Listening to both tells you more than any score.</p>'}
    ${takes.length ? '<span class="opt-note">Takes live in this browser only. Use ⤓ to keep a copy anywhere else.</span>' : ''}</div>`;
}
function handleTime(act, b){
  const v = b.dataset.v, id = +b.dataset.id, t = takes.find(x => x.id === id);
  switch (act) {
    case 'tcplan': state.tcCfg.plan = v; break;
    case 'tcwhat': state.tcCfg.what = v; break;
    case 'tcstart': case 'tcnext': {
      if (rec) { toast('Stop the recording first.'); return true; }
      const n = act === 'tcnext' && tcLast && tcNext(tcLast); if (n) { state.tcCfg.plan = n.plan; setBpm(n.bpm); }
      if (state.ptab !== 'all') state.ptab = 'time'; tcStart(); return true;
    }
    case 'tccancel': tcEnd(true); return true;
    case 'tkover': state.tkCfg.over = v; break;
    case 'tkrec': takeStart(); return true;
    case 'tkstop': takeStop(); return true;
    case 'tkplay': if (takePlay && takePlay.id === id) { takeStopPlay(); break; } if (rec) { toast('Stop the recording first.'); return true; } takePlayId(id); return true;
    case 'tkcompare': { if (rec) { toast('Stop the recording first.'); return true; } const g = takes.filter(x => t && x.song === t.song).sort((x, y) => x.ts - y.ts); if (g.length > 1) takePlayId(g[0].id, [g[g.length - 1].id]); return true; }
    case 'tkstar': if (t) { t.star = !t.star; takeMeta(t); } break;
    case 'tkshare': if (t) takeShare(t); return true;
    case 'tkdel': if (takeArmed !== id) { takeArmed = id; setTimeout(() => { if (takeArmed === id) { takeArmed = null; if (state.tab === 'practice') render(); } }, 3000); break; } takeArmed = null; takeDelete(id); return true;
    default: return false;
  }
  render(); return true;
}
takesLoad();

