/* Fretboard Atlas · The studio's foundations: lossless recording, keeping recordings safe, and project files.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

/* ================= lossless recording: the input's own samples, taken on the audio thread =================
   A recorder node sits on the audio thread and hands back every sample it's given, and the exact audio-clock frame the
   first one arrived on, so a take lines up to the sample (the browser's compressed recorder starts a little after it's
   asked to, by an amount that varies). The take is kept as a WAV (24-bit, mono). */
const REC_WORKLET = `class FaRec extends AudioWorkletProcessor {
  constructor(){ super(); this.on = true; this.first = -1; this.buf = new Float32Array(16384); this.n = 0;
    this.port.onmessage = e => { if (e.data === 'stop') { this.flush(); this.on = false; this.port.postMessage({done:true}); } }; }
  flush(){ if (this.n) { this.port.postMessage({d:this.buf.slice(0, this.n)}); this.n = 0; } }
  process(inputs){
    if (!this.on) return false;
    const ch = inputs[0] && inputs[0][0];
    if (ch) { if (this.first < 0) { this.first = currentFrame; this.port.postMessage({first:currentFrame}); }
      if (this.n + ch.length > this.buf.length) this.flush(); this.buf.set(ch, this.n); this.n += ch.length; }
    return true;
  }
}
registerProcessor('fa-rec', FaRec);`;
const recMods = new WeakMap();      // audio context -> its recorder module, loading or loaded
const recOk = a => !!(a && a.audioWorklet && typeof AudioWorkletNode !== 'undefined');
async function recBegin(a, src){
  if (!recOk(a)) return null;
  if (!recMods.get(a)) recMods.set(a, a.audioWorklet.addModule(URL.createObjectURL(new Blob([REC_WORKLET], {type:'application/javascript'}))));
  await recMods.get(a);
  const node = new AudioWorkletNode(a, 'fa-rec', {numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[1], channelCount:1, channelCountMode:'explicit', channelInterpretation:'speakers'});
  const R = {node, src, chunks:[], len:0, first:null, sr:a.sampleRate, end:null};
  node.port.onmessage = e => { const m = e.data; if (m.d) { R.chunks.push(m.d); R.len += m.d.length; } else if (m.first != null) R.first = m.first; else if (m.done && R.end) R.end(); };
  const z = a.createGain(); z.gain.value = 0; src.connect(node); node.connect(z); z.connect(a.destination); R.z = z;      // pulled by the speakers (silently), so it runs
  return R;
}
/* stop: {blob (a WAV), start (the audio-clock time of its first sample, or null), dur (seconds)} */
function recEnd(R){
  return new Promise(res => {
    let done = false;
    R.end = () => { if (done) return; done = true; try { R.src.disconnect(R.node); R.node.disconnect(); R.z.disconnect(); } catch (e) {}
      res({blob:wavPcm(R.chunks, R.len, R.sr, 24), start:R.first == null ? null : R.first / R.sr, dur:R.len / R.sr}); };
    try { R.node.port.postMessage('stop'); } catch (e) {}
    setTimeout(() => R.end(), 1500);      // if the audio thread has gone quiet, with what came
  });
}
/* a WAV file of samples as they are (no normalising): 16 or 24-bit, mono */
const wavPcm = (chunks, len, sr, bits) => new Blob([wavBytes(chunks, len, sr, bits)], {type:'audio/wav'});
function wavBytes(chunks, len, sr, bits){
  const by = bits / 8, size = 44 + len * by, b = new ArrayBuffer(size), v = new DataView(b), s4 = (o, t) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s4(0, 'RIFF'); v.setUint32(4, size - 8, true); s4(8, 'WAVE'); s4(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * by, true); v.setUint16(32, by, true); v.setUint16(34, bits, true); s4(36, 'data'); v.setUint32(40, len * by, true);
  let o = 44; const top = bits === 24 ? 8388607 : 32767;
  for (const c of chunks) for (let i = 0; i < c.length; i++) { const x = Math.round(Math.max(-1, Math.min(1, c[i])) * top);
    if (bits === 24) { v.setUint8(o, x & 255); v.setUint8(o + 1, (x >> 8) & 255); v.setUint8(o + 2, (x >> 16) & 255); } else v.setInt16(o, x, true); o += by; }
  return b;
}

/* ================= keeping recordings safe =================
   Takes and your own kit sounds live in this browser's storage, which a browser may clear when it runs short of space,
   unless it's asked to keep it. So it's asked the first time a take is saved, and Settings and the Tab panel say how it stands. */
const stSafe = {persisted:null, used:null, quota:null};
async function storeCheck(){
  try { if (navigator.storage && navigator.storage.persisted) stSafe.persisted = await navigator.storage.persisted(); } catch (e) {}
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); stSafe.used = e.usage; stSafe.quota = e.quota; } } catch (e) {}
  return stSafe;
}
async function storeKeep(ask){
  try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) { const ok = await navigator.storage.persist(); if (ask) toast(ok ? 'Your recordings will be kept.' : 'This browser didn’t agree to keep them for sure. Export your projects to be safe.'); } else if (ask) toast('They’re kept already.'); } catch (e) {}
  await storeCheck(); render();
}
const mbOf = n => n == null ? '…' : n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB' : (n / 1e9).toFixed(1) + ' GB';
function storeLine(){
  const s = stSafe; if (s.persisted == null && s.used == null) { storeCheck().then(() => render()); return 'Checking…'; }
  return `${mbOf(s.used)} used in this browser${s.quota ? ' (of ' + mbOf(s.quota) + ')' : ''} · ${s.persisted ? 'kept: the browser won’t clear it' : 'the browser could clear it if it runs short of space'}`;
}

/* ================= project files: a tab with its recordings and your kit sounds, in one file =================
   To back a project up, or take it to another device. The file: 'FATLAS1\n', the length of a JSON header (4 bytes),
   the header, then each recording and sound one after another, as the header lists them. */
const PROJ_MAGIC = 'FATLAS1\n';
async function projExport(T){
  if (!T) return;
  const ids = [...new Set((T.tracks || []).filter(x => x.kind === 'audio').flatMap(x => (x.clips || []).map(c => c.take)))];
  const parts = [], head = {v:1, app:'Fretboard Atlas', at:Date.now(), tab:JSON.parse(JSON.stringify(T)), takes:[], kits:[]};
  for (const id of ids) { const t = takes.find(x => x.id === id); let b = null; try { b = t && await takeBlob(t); } catch (e) {} if (!t || !b) continue;
    const m = Object.assign({}, t); delete m.mem; head.takes.push({meta:m, n:b.size, type:b.type}); parts.push(b); }
  const kitIds = [...new Set((T.tracks || []).filter(x => x.kind === 'drums' && x.kit && !BUILT[x.kit]).map(x => x.kit))];
  for (const k of kitIds) { const K = kits.find(x => x.id === k); if (!K) continue; let recs = []; try { recs = ((await kitTx('readonly', s => s.getAll())) || []).filter(r => r.kit === k); } catch (e) {}
    head.kits.push({kit:Object.assign({}, K), sounds:recs.map(r => { const o = Object.assign({}, r); delete o.data; o.n = r.data.byteLength; return o; })}); recs.forEach(r => parts.push(new Blob([r.data]))); }
  const hj = new TextEncoder().encode(JSON.stringify(head)), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, hj.length, true);
  const file = new Blob([PROJ_MAGIC, len, hj, ...parts], {type:'application/octet-stream'});
  await tbSave(file, (T.name.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 50) || 'project') + '.fatlas');
  const n = head.takes.length; toast(`Project saved${n ? `, with ${n} recording${n > 1 ? 's' : ''}` : ''}${head.kits.length ? ' and your kit' : ''}.`);
}
async function projImport(file){
  try {
    const ab = await file.arrayBuffer(), u8 = new Uint8Array(ab);
    if (new TextDecoder().decode(u8.slice(0, 8)) !== PROJ_MAGIC) { toast('That isn’t a Fretboard Atlas project file.'); return; }
    const hl = new DataView(ab).getUint32(8, true), head = JSON.parse(new TextDecoder().decode(u8.slice(12, 12 + hl)));
    let o = 12 + hl; const take = n => { const s = ab.slice(o, o + n); o += n; return s; };
    let got = 0;
    for (const t of head.takes || []) { const data = take(t.n); const m = t.meta; if (!m || !num(m.id, 1, 9e15, 0) || takes.some(x => x.id === m.id)) continue;      // already here
      const blob = new Blob([data], {type:t.type || m.mime || 'audio/wav'}); try { await takeTx((ms, bs) => { ms.put(m); bs.put(blob, m.id); }, 'readwrite'); } catch (e) { m.mem = blob; } takes.push(m); got++; }
    for (const k of head.kits || []) { const K = k.kit || {}, have = kits.some(x => x.id === K.id), sounds = (k.sounds || []).map(s => Object.assign({}, s, {data:take(s.n)}));
      if (have || !/^k\d{1,15}$/.test(K.id || '')) continue; kits.push(Object.assign({id:K.id, name:String(K.name || 'Kit').slice(0, 30)}, BUILT[K.base] ? {base:K.base} : {})); kitSave();
      try { await kitTx('readwrite', s => sounds.forEach(x => { const r = Object.assign({}, x); delete r.n; s.put(r); })); } catch (e) {} }
    const t = tbClean(head.tab); if (!t) { toast('That project file couldn’t be read.'); return; }
    let id = Date.now(); while (tabs.some(x => x.id === id)) id++; t.id = id; if (tabs.some(x => x.name === t.name)) t.name = (t.name + ' (imported)').slice(0, 60);
    tabs.unshift(t); state.tabCur = t.id; state.tabTrack = 0; storeTabs(); save();
    kitLoadAll();      // its kit sounds, ready to play
    toast(`Opened ${t.name}${got ? `, with ${got} recording${got > 1 ? 's' : ''}` : ''}.`); storeKeep(false); render();
  } catch (e) { toast('That project file couldn’t be read.'); }
}
/* the Tab panel's Project section */
function tbProjHtml(T){
  return fold('tbproj', 'Project file', 'back up, move to another device', `<div class="row"><button type="button" class="btn" data-act="tbprojout">Save this project as a file</button><label class="btn">Open a project file<input type="file" id="projIn" accept=".fatlas,application/octet-stream" hidden></label></div>
    <span class="hint">One file with the tab, its recordings and your own kit sounds: keep it as a backup, or open it on another device. Google sync keeps tabs, settings and your kits, but not recordings.</span>
    <div class="row nw"><span class="info">${storeLine()}</span>${stSafe.persisted ? '' : '<button type="button" class="btn" data-act="tbkeep">Keep my recordings</button>'}</div>`);
}
document.addEventListener('change', e => { if (e.target && e.target.id === 'projIn' && e.target.files && e.target.files[0]) { projImport(e.target.files[0]); e.target.value = ''; } });
if (window.fretboardAtlas) window.fretboardAtlas.studio = {wavBytes, recOk, recBegin, recEnd, projExport, projImport, storeLine, stSafe, PROJ_MAGIC};      // for the tests
