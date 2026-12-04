/* Fretboard Atlas · Plugins in the export: a real-time bounce. Web Audio Module plugins (instrument tracks, and plugin
   pedals on a track or the Master) only run on the app's live audio, not in the faster-than-real-time render the WAV and
   stems are otherwise made with. So when one would be heard, the song is played through for real, for as long as it
   lasts, and the Master's output (for stems, each track's own) is taken sample by sample on the audio thread, lined up
   to the frame. The file is the same length, and starts at the same point, as the offline render. You hear it as it's
   made; Stop (or Play, or Space) ends it with no file.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const LiveBounce = (() => {
/* a stereo recorder: every 128-frame block it's handed (silence when nothing reaches it, so no frame is ever skipped) */
const WK = `class FaRec2 extends AudioWorkletProcessor {
  constructor(){ super(); this.on = true; this.first = -1; this.n = 0; this.l = new Float32Array(32768); this.r = new Float32Array(32768);
    this.port.onmessage = e => { if (e.data === 'stop') { this.flush(); this.on = false; this.port.postMessage({done:true}); } }; }
  flush(){ if (this.n) { this.port.postMessage({l:this.l.slice(0, this.n), r:this.r.slice(0, this.n)}); this.n = 0; } }
  process(inputs){
    if (!this.on) return false;
    const i = inputs[0] || [], L = i[0], R = i[1] || L, k = L ? L.length : 128;
    if (this.first < 0) { this.first = currentFrame; this.port.postMessage({first:currentFrame}); }
    if (this.n + k > this.l.length) this.flush();
    if (L) { this.l.set(L, this.n); this.r.set(R, this.n); } else { this.l.fill(0, this.n, this.n + k); this.r.fill(0, this.n, this.n + k); }
    this.n += k; return true;
  }
}
registerProcessor('fa-rec2', FaRec2);`;
const mods = new WeakMap(), LEAD = 0.05, SP = 2048; let TAIL = 2.5;      // (as the offline render: a moment before the first note, a couple of seconds to ring out)
let cur = null;      // the bounce being made: {a, t0, secs, stopped, tick}

const isInst = L => (L.kind === 'wam' || L.kind === 'keys') && !!L.url;
const plugs = L => fxOf(L).chain.filter(P => P.k === 'plug' && P.on);
/* the tracks a render plays (o as tbBounce takes it: only, stem; ids: several stems at once) */
const lanesOf = (T, o) => tbLanes(T).filter(L => (o.stem ? !L.mute : tbHeard(T, L)) && (o.only == null || L.id === o.only) && (!o.ids || o.ids.includes(L.id)));
/* does it need playing for real: a plugin instrument or pedal heard (the Master's too, in a mixdown) */
function need(T, o){ o = o || {}; if (!T) return false; const ls = lanesOf(T, o); return ls.some(L => isInst(L) || plugs(L).length) || (!o.stem && plugs(tbMst(T)).length > 0); }
let nap = ms => new Promise(r => setTimeout(r, ms));      // every pause it takes (the tests swap in one that passes real time: their clock is virtual)
async function wait(ok, ms){ for (let t = 0; ; t += 100) { const v = ok(); if (v || t >= ms) return v; await nap(100); } }
/* every plugin it needs, loaded on the live audio; the names of any that wouldn't */
async function ready(ls, a){
  const bad = [];
  for (const L of ls) {
    if (isInst(L)) { wamLoad(L); const W = await wait(() => { const W = wamI[L.id]; return W && W.url === L.url && W.ctx === a && !W.busy ? W : null; }, 30000); if (!W || !W.inst) bad.push(L.plug || L.name); }
    for (const P of plugs(L)) { const key = L.id + ':' + P.id; wamFxLoad(key, P); const X = await wait(() => { const X = wamFx[key]; return X && X.url === P.url && X.ctx === a && !X.busy ? X : null; }, 30000); if (!X || !X.inst) bad.push(P.name || 'a plugin'); }
  }
  return bad;
}
/* the mark: the first sample at full level, in the first couple of seconds taken (-1: not there) */
function markIn(chs){ let p = 0; for (const ch of chs) { for (let i = 0; i < ch.length; i++) if (ch[i] > 0.5) return p + i; p += ch.length; if (p > 2 * 48000 * 2) break; } return -1; }
const mmss = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/* how far it's got, for the Export panel */
function progress(){ if (!cur || !cur.secs) return cur ? 'Getting the plugins ready…' : ''; return `Recording in real time: ${mmss(cur.a.currentTime - cur.t0)} of ${mmss(cur.secs)}`; }
const paint = () => { const e = document.getElementById('lbprog'); if (e) e.textContent = progress(); };

/* play it through and take it: an AudioBuffer (o.ids: a Map of track id to its stem), or null if it was stopped or couldn't */
async function run(T, o){
  o = o || {}; const a = getAudio(); if (!a || cur || !T) return null;
  if (!recOk(a)) { toast('This browser can’t record the plugins, so they can’t be in the WAV.'); return null; }
  tbStop(true);
  const me = cur = {a, t0:0, secs:0, stopped:false, tick:setInterval(paint, 250)}; render();
  const recs = new Map(), hear = a.createGain(); let S = null;
  try {
    if (a.state !== 'running') { try { await a.resume(); } catch (e) {} }
    await tbBounceLoad(T, o);
    const bad = await ready(lanesOf(T, o).concat(o.stem ? [] : [tbMst(T)]), a);
    if (bad.length) { toast(`${bad.join(', ')} didn’t load, so the WAV wasn’t made. Check the connection and try again.`); return null; }
    await dspLoad(a); if (!mods.get(a)) mods.set(a, a.audioWorklet.addModule(URL.createObjectURL(new Blob([WK], {type:'application/javascript'}))).then(() => true, () => false)); const wk = await mods.get(a);      // (where a worklet can't load, the older script processor)
    if (me.stopped) return null;
    const secs = Tempo.sec(T, tbLength(T)) + TAIL, sr = a.sampleRate, N = Math.ceil(sr * secs);
    if (secs > 600) { toast('That’s longer than 10 minutes: too long to make a WAV here.'); return null; }
    hear.connect(a.destination);      // what you hear as it's made
    const mk = () => { const inp = a.createGain(), node = wk ? new AudioWorkletNode(a, 'fa-rec2', {numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[1], channelCount:2, channelCountMode:'explicit', channelInterpretation:'speakers'}) : a.createScriptProcessor(SP, 2, 2), z = a.createGain();
      z.gain.value = 0; inp.connect(node); node.connect(z); z.connect(a.destination); inp.connect(hear);      // (pulled by the speakers, silently, so it runs)
      const R = {inp, node, z, l:[], r:[], n:0, first:null, done:null};
      if (wk) node.port.onmessage = e => { const m = e.data; if (m.l) { R.l.push(m.l); R.r.push(m.r); R.n += m.l.length; } else if (m.first != null) R.first = m.first; else if (m.done && R.done) R.done(); };
      else node.onaudioprocess = e => { const ib = e.inputBuffer; if (R.first == null) R.first = Math.round(e.playbackTime * sr); R.l.push(ib.getChannelData(0).slice()); R.r.push(ib.getChannelData(ib.numberOfChannels > 1 ? 1 : 0).slice()); R.n += ib.length; };
      return R; };
    (o.ids || [null]).forEach(id => recs.set(id, mk()));
    if (!(await wait(() => [...recs.values()].every(R => R.first != null), 3000))) { toast('The audio isn’t running, so the WAV couldn’t be recorded.'); return null; }      // every recorder running before the first note
    // a mark (one sample, straight into each recorder, unheard) on a known frame: where it lands in what's taken lines it all up,
    // whatever delay the recorder has (a script processor hands its blocks over late, by an amount that varies)
    const mkF = Math.ceil((a.currentTime + 0.1) * sr), imp = a.createBuffer(1, 1, sr); imp.getChannelData(0)[0] = 1;
    recs.forEach(R => { const s = a.createBufferSource(); s.buffer = imp; s.connect(R.node); s.start(mkF / sr); R.mark = s; });
    S = {srcs:[], mix:{}, dr:0, au:0, dry:!!o.stem, to:o.ids ? L => (recs.get(L.id) || {}).inp || hear : null};
    const M = o.ids ? hear : recs.get(null).inp, E = tbEngine(a, M, S), base = mkF / sr + 0.3, t0 = base - LEAD, t0F = Math.round(t0 * sr);
    E.pass(T, null, 0, tick => base + Tempo.sec(T, tick), Tempo.sptAt(T, 0), tbBar(T), o.ids ? {ids:o.ids, stem:true} : o.only != null ? {only:o.only, stem:!!o.stem} : {});
    Object.assign(me, {t0, secs}); paint();
    const end = t0 + secs + 0.05; while (!me.stopped && a.currentTime < end) await nap(Math.min(250, Math.max(20, (end - a.currentTime) * 1000)));
    const stopped = !!me.stopped;
    const at0 = R => { const j = markIn(R.l); return j >= 0 ? j + t0F - mkF : t0F - R.first; };      // where t0 is in what a recorder took
    if (!stopped && !wk) await wait(() => [...recs.values()].every(R => R.n >= at0(R) + N), 2000);      // (the last blocks, from a script processor)
    await Promise.all([...recs.values()].map(R => new Promise(res => { if (!wk) { R.node.onaudioprocess = null; return res(); } R.done = res; try { R.node.port.postMessage('stop'); } catch (e) {} nap(1500).then(res); })));
    if (stopped) { toast('Stopped: no WAV made.'); return null; }
    // each recorder's samples from t0, for exactly as long as the offline render would be
    const outs = new Map();
    recs.forEach((R, id) => { const b = a.createBuffer(2, N, sr), off = at0(R);
      [R.l, R.r].forEach((chs, c) => { const d = b.getChannelData(c); let p = -off; for (const ch of chs) { const s = Math.max(0, -p), e = Math.min(ch.length, N - p); if (e > s) d.set(ch.subarray(s, e), p + s); p += ch.length; if (p >= N) break; } });
      outs.set(id, b); });
    return o.ids ? outs : outs.get(null);
  } finally {
    clearInterval(me.tick);
    if (S) { S.srcs.forEach(s => { try { s.stop(); } catch (e) {} }); mixKill(S.mix); Object.values(S.mix).forEach(m => { try { m.g.disconnect(); } catch (e) {} }); if (S.ret) Object.values(S.ret).forEach(r => { try { r.g.disconnect(); } catch (e) {} }); }
    Object.values(wamI).forEach(W => { if (W.inst && W.ctx === a) { const n = W.inst.audioNode; try { if (n.clearEvents) n.clearEvents(); n.scheduleEvents({type:'wam-midi', time:a.currentTime, data:{bytes:[0xb0, 123, 0]}}); } catch (e) {} } W.dest = null; });      // every note off
    recs.forEach(R => { try { R.inp.disconnect(); R.node.disconnect(); R.z.disconnect(); } catch (e) {} });
    try { hear.disconnect(); } catch (e) {}
    if (cur === me) cur = null; render();
  }
}
/* Stop: ends the bounce being made (no file) */
function cancel(){ if (!cur) return false; cur.stopped = true; return true; }
return {need, run, cancel, progress, get on(){ return !!cur; }, set tail(v){ TAIL = v; }, set nap(f){ nap = f; }};      // (tail, nap: for the tests)
})();
if (window.fretboardAtlas) window.fretboardAtlas.liveBounce = LiveBounce;
