/* Fretboard Atlas Â· Practice: metronome, fretboard quiz, heatmap, backing loop, composing, practice log, review, guides, Today.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= practice: metronome ================= */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const metro = {on:false, next:0, tick:0, timer:null, taps:[]};
const clickBufs = {};
function clickBuf(kind){
  // short synthetic woodblock-ish clicks: accent, beat, subdivision
  if (clickBufs[kind]) return clickBufs[kind];
  const a = getAudio(), sr = a.sampleRate;
  if (kind.startsWith('mic')) return (clickBufs[kind] = micClickBuf(sr, kind === 'mic-acc' ? 1 : kind === 'mic-sub' ? 0.45 : 0.75, a));
  const len = Math.floor(sr * 0.04), b = a.createBuffer(1, len, sr), d = b.getChannelData(0);
  const f = {acc:1760, beat:1180, sub:820}[kind];
  for (let i = 0; i < len; i++) { const t = i / sr; d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 90) * (kind === 'sub' ? 0.5 : 1); }
  return (clickBufs[kind] = b);
}
/* while the mic is judging, the click is a soft-attack 9 kHz tick: audible, but outside the band the
   note detector listens to (70 Hz–5 kHz), so the speaker can't pass for your playing */
function micClickData(sr, amp){
  const len = Math.floor(sr * 0.035), d = new Float32Array(len), att = Math.floor(sr * 0.003);
  for (let i = 0; i < len; i++) { const t = i / sr, env = i < att ? 0.5 - 0.5 * Math.cos(Math.PI * i / att) : Math.exp(-(t - att / sr) * 120); d[i] = amp * env * Math.sin(2 * Math.PI * 9000 * t); }
  return d;
}
function micClickBuf(sr, amp, a){ const data = micClickData(sr, amp), b = a.createBuffer(1, data.length, sr); b.getChannelData(0).set(data); return b; }
function playClick(kind, when){
  const a = getAudio(), src = a.createBufferSource(), g = a.createGain();
  src.buffer = clickBuf(micT.on && !(cal && cal.self) ? 'mic-' + kind : kind); g.gain.value = state.metro.vol; src.connect(g); g.connect(bus); src.start(when);
}
/* what you see waits for what you hear: Bluetooth headphones play the sound later than the browser schedules it */
function avLag(){ return Math.max(0, Math.min(600, Math.round(+state.avDelay || 0))) / 1000; }
var avCal = null;      // var: the settings are drawn before this line runs
function avCalStart(){
  const a = getAudio(); if (!a) return; if (a.state !== 'running') a.resume().catch(() => {});
  const spb = 0.6, n = 12, t0 = a.currentTime + 0.4;
  avCal = {t0, spb, n, taps:[]};
  for (let k = 0; k < n; k++) { const s = a.createBufferSource(), g = a.createGain(); s.buffer = clickBuf(k % 4 ? 'beat' : 'acc'); g.gain.value = 0.4; s.connect(g); g.connect(master); s.start(t0 + k * spb); }
  $('#avText').textContent = 'Tap the button on every click you hear…'; $('#avTapBtn').textContent = 'Tap'; $('#avTapBtn').classList.add('primary');
  setTimeout(avCalEnd, (0.4 + n * spb + 0.6) * 1000);
}
function avCalTap(e){ if (!avCal || !ac) return; e.preventDefault(); avCal.taps.push(ac.currentTime + (e.timeStamp - performance.now()) / 1000); }
function avCalEnd(){
  const c = avCal; avCal = null; if (!c) return;
  const ds = c.taps.map(x => { const k = Math.round((x - c.t0 - 0.1) / c.spb); return k >= 2 && k < c.n ? x - (c.t0 + k * c.spb) : null; }).filter(d => d != null && d > -0.15 && d < 0.5).sort((a, b) => a - b);
  $('#avTapBtn').textContent = 'Tap along'; $('#avTapBtn').classList.remove('primary');
  if (ds.length < 5) { toast('Not enough taps to measure. Tap the button on each click, starting with the third.'); render(); return; }
  const med = ds[ds.length >> 1]; state.avDelay = Math.max(0, Math.min(600, Math.round(med * 100) * 10)); save();
  toast(`Sound delay set to ${state.avDelay} ms. Nudge it with − and + if the notes still light up early or late.`); render();
}
function flashBeat(n, rest){
  document.querySelectorAll('.beats').forEach(el => [...el.children].forEach((d, k) => { d.classList.toggle('on', k === n && !rest); d.classList.toggle('rest', k === n && !!rest); }));
}
/* what happens on a given tick: which click (or none), which beat of the bar, which bar */
function clickFor(tick, m){
  const perBar = m.sub * m.beats, bar = Math.floor(tick / perBar);
  const isBeat = tick % m.sub === 0, beatNo = Math.floor(tick / m.sub) % m.beats;
  const resting = m.gap.on && (bar % (m.gap.play + m.gap.rest)) >= m.gap.play;
  let kind = isBeat ? (beatNo === 0 && m.accent ? 'acc' : 'beat') : 'sub';
  if (m.clickMode === 'backbeat') kind = isBeat && beatNo % 2 === 1 ? 'beat' : null;        // 2 & 4 (and 6…)
  else if (m.clickMode === 'one') kind = isBeat && beatNo === 0 ? 'acc' : null;
  if (resting) kind = null;
  return {kind, isBeat, beatNo, bar, resting, barStart:tick % perBar === 0};
}
/* speed ladder: tempo for a given bar, starting from `start` */
function ladderBpm(start, bar, l){ return Math.min(Math.max(start, l.max), start + Math.floor(bar / l.bars) * l.step); }
function metroSchedule(){
  const a = ac; if (!a || !metro.on) return;
  const m = state.metro;
  if (metro.next < a.currentTime) metro.next = a.currentTime + 0.03;      // fell behind (tab was asleep): skip ahead, don't burst
  while (metro.next < a.currentTime + 0.12) {
    const c = clickFor(metro.tick, m);
    // remember every tick's time (incl. subdivisions) so the mic can be graded against it
    if (metro.grid) { metro.grid.push({t:metro.next, bar:c.bar, beat:c.beatNo, isBeat:c.isBeat}); if (metro.grid.length > 800) metro.grid.splice(0, 200); }
    if (c.barStart && m.ladder.on && metro.ladderStart != null) {
      const b = ladderBpm(metro.ladderStart, Math.max(0, c.bar - (metro.ladderBar0 || 0)), m.ladder);
      if (b !== m.bpm) setBpm(b);
    }
    if (c.kind && (!loop.on || state.backing.click || (rec && c.bar < loop.bar0))) playClick(c.kind, metro.next);
    if (loop.on) loopTick(c, metro.next);
    metro.peak = Math.max(metro.peak || 0, m.bpm);
    if (c.isBeat) { const n = c.beatNo, rest = c.resting; setTimeout(() => { if (metro.on) flashBeat(n, rest); }, Math.max(0, (metro.next - a.currentTime + avLag()) * 1000)); }
    metro.tick++; metro.next += 60 / m.bpm / m.sub;
  }
}
function metroStart(){
  const a = getAudio(); if (!a) { toast('This browser has no audio support.'); return; }
  if (a.state !== 'running') a.resume().catch(() => {});
  metro.on = true; metro.tick = 0; metro.next = a.currentTime + 0.06;
  metro.ladderStart = state.metro.ladder.on ? state.metro.bpm : null; metro.ladderBar0 = 0;
  metro.startedAt = Date.now(); metro.peak = state.metro.bpm; metro.grid = [];
  clearInterval(metro.timer); metro.timer = setInterval(metroSchedule, 25); metroSchedule();
  requestWake();
  setTimeout(() => { if (metro.on && ac.state !== 'running') toast('The metronome is silent because the browser blocked sound. Tap Start again.'); }, 600);
}
function metroStop(){
  // metronome practice outside a lesson gets its own log entry (a lesson logs its own items)
  if (metro.on && metro.startedAt && !(state.session && !state.session.done) && Date.now() - metro.startedAt >= 60000)
    logEntry({kind:'metro', key:'metro', title:loop.on ? 'Playing along with a loop' : 'Metronome practice', ms:Date.now() - metro.startedAt, bpm:metro.peak || state.metro.bpm});
  if (loop.on) { loop.on = false; loop.idx = -1; }
  metro.loopOwned = false;
  metro.on = false; clearInterval(metro.timer); metro.timer = null; flashBeat(-1); releaseWake();
  if (metro.ladderStart != null) {
    const reached = state.metro.bpm; setBpm(metro.ladderStart); metro.ladderStart = null;
    if (reached !== state.metro.bpm) toast(`Speed ladder reached ${reached} bpm. Tempo reset to ${state.metro.bpm}.`);
  }
}
function setBpm(b){
  state.metro.bpm = Math.max(30, Math.min(260, Math.round(b)));
  document.querySelectorAll('[data-bpm-out]').forEach(el => { el.textContent = state.metro.bpm; });
  const nm = $('#mName'); if (nm) nm.textContent = tempoName(state.metro.bpm);
  const r = $('#mRange'); if (r && +r.value !== state.metro.bpm) r.value = state.metro.bpm;
  save();
}
function tapTempo(){
  const now = performance.now();
  metro.taps = metro.taps.filter(t => now - t < 2500); metro.taps.push(now);
  if (metro.taps.length >= 2) {
    const iv = []; for (let k = 1; k < metro.taps.length; k++) iv.push(metro.taps[k] - metro.taps[k - 1]);
    const recent = iv.slice(-4); setBpm(60000 / (recent.reduce((s, x) => s + x, 0) / recent.length));
  }
}
const TEMPO_NAMES = [[40,'Grave'],[60,'Largo'],[66,'Larghetto'],[76,'Adagio'],[108,'Andante'],[120,'Moderato'],[156,'Allegro'],[176,'Vivace'],[200,'Presto'],[999,'Prestissimo']];
const tempoName = b => TEMPO_NAMES.find(([lim]) => b < lim)[1];

/* screen wake lock while practicing (optional: refused on some browsers) */
let wake = null;
async function requestWake(){ try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) {} }
function releaseWake(){ try { if (wake && !metro.on && !rec && !tc && !(state.session && !state.session.done && !state.session.paused)) { wake.release(); wake = null; } } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (metro.on || (state.session && !state.session.done && !state.session.paused))) requestWake(); });

/* ================= practice: fretboard quiz ================= */
const QUIZ_TYPES = {
  'find-note':     {name:'Find the note',     desc:'Tap every place a note appears in the range.'},
  'name-note':     {name:'Name the note',     desc:'A fret is marked. Pick its note name.'},
  'find-interval': {name:'Find the interval', desc:'A root is shown and played. Tap the interval within 4 frets of it.', plays:true},
  'name-interval': {name:'Name the interval', desc:'Two dots are shown and played. Name the distance from the root.', plays:true},
  'ear-interval':  {name:'Hear the interval', desc:'Two notes play, low then high. Name the interval.', ear:true},
  'ear-chord':     {name:'Hear the chord',    desc:'A chord plays. Name its quality.', ear:true},
  'ear-find':      {name:'Hear it, find it',  desc:'The root is shown and played, then a second note. Tap it.', ear:true},
  'name-chord':    {name:'Name the chord',    desc:'A chord shape is shown and played. Name it, root and all.', plays:true},
  'build-triad':   {name:'Build the triad',   desc:'A triad, its inversion and three strings are named. Tap its three notes.'},
  'name-fret':     {name:'Name a whole fret', desc:'One fret, every string. Name each note, low string to high.'},
  'all-interval':  {name:'Find every interval', desc:'A root is shown and played. Tap every place its interval sits within 4 frets, on any string.', plays:true},
  'name-string':   {name:'Name a whole string', desc:'One string, fret by fret. Name each note, low fret to high.'},
  'name-around':   {name:'Name everything around a root', desc:'A root and the notes within 4 frets of it are marked. Name each one\'s interval.', plays:true},
  'same-pitch':    {name:'Every place this pitch is', desc:'A note is shown and played. Tap every other place that sounds the same pitch, not just the same name.', plays:true},
};
/* quizzes that ask about marked spots one at a time, in order (q.cells, q.res) */
const QSEQ = ['name-fret', 'name-string', 'name-around'];
const NOTE_QS = ['find-note', 'name-note', 'name-fret', 'name-string', 'same-pitch'];
const EAR_CHORDS = [['maj','Major'], ['min','Minor'], ['7','Dominant 7'], ['maj7','Major 7'], ['m7','Minor 7'], ['m7b5','Half-dim'], ['dim','Diminished'], ['aug','Augmented']];
/* play the current ear question (always audible, even with tap sounds muted) */
function quizPlay(){ preview(quizPlayNow); }
function quizPlayNow(){
  const q = quiz && quiz.q; if (!q) return;
  const tun = TUNINGS[state.tuning].midi;
  if (quiz.type === 'ear-interval') { pluck(q.rootMidi, 0, true); pluck(q.rootMidi + q.iv, 0.75, true); }
  else if (quiz.type === 'ear-chord') strumMidis(chordMidis(q.root, EAR_CHORDS[q.ci][0]), 0.045, true);
  else if (quiz.type === 'ear-find') { pluck(tun[q.root.s] + q.root.f, 0, true); pluck(q.targetMidi, 0.8, true); }
  else if (quiz.type === 'name-chord') ChordQuiz.play();
  else if (quiz.type === 'same-pitch') pluck(q.m, 0, true);
  else if (quiz.type === 'find-interval' || quiz.type === 'all-interval' || quiz.type === 'name-around') pluck(tun[q.root.s] + q.root.f, 0, true);      // the root, so you hear where you're starting from
  else if (quiz.type === 'name-interval') { const rm = tun[q.root.s] + q.root.f; pluck(rm, 0, true); pluck(rm + q.iv, 0.75, true); }      // the root, then the interval above it
}
const QUIZ_RANGES = {'0-5':[0, 5], '0-12':[0, 12], '0-24':[0, 24]};
const QUIZ_LENGTHS = {q10:{mode:'count', n:10, label:'10 questions'}, q20:{mode:'count', n:20, label:'20 questions'}, t60:{mode:'time', s:60, label:'60 seconds'}, t120:{mode:'time', s:120, label:'2 minutes'}};
const POOL_CORE = [2, 3, 4, 5, 7, 9, 10, 11], POOL_ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const quizIvs = () => { const v = (quiz && quiz.ivs) || state.quizCfg.ivs; return v && v.length ? v : POOL_CORE; };      // the intervals this quiz asks about
let quiz = null;
const qCells = () => {
  const [lo, hi] = QUIZ_RANGES[quiz.range], out = [];
  for (let s = 0; s < nStr(); s++) for (let f = lo; f <= hi; f++) out.push({s, f});
  return out;
};
const qPc = c => mod(TUNINGS[state.tuning].midi[c.s] + c.f);
const qIn = (s, f) => { const [lo, hi] = QUIZ_RANGES[quiz.range]; return f >= lo && f <= hi && (quiz.type !== 'build-triad' || Triads.qOn(s, f)) && (quiz.type !== 'name-fret' || !quiz.q || f === quiz.q.f) && (quiz.type !== 'name-string' || !quiz.q || (s === quiz.q.s && f >= quiz.q.lo && f <= quiz.q.hi)); };
// a sequence quiz: which of q.cells is being asked about now, or -1 once it's done
const nfCur = q => q.res.length < q.cells.length ? q.res.length : -1;
// the frets a whole-string question covers: the range, at most 13 frets (an octave) at a time
const nsWindows = range => range === '0-5' ? [[0, 5]] : range === '0-12' ? [[0, 12]] : [[0, 12], [12, 24]];
const ivLabel = iv => pl(INTERVALS[iv]);
function quizStart(opts){
  const cfg = state.quizCfg, len = QUIZ_LENGTHS[cfg.length];
  quiz = Object.assign({type:cfg.type, range:cfg.range, pool:cfg.pool, ivs:(cfg.ivs || POOL_CORE).slice(), focus:cfg.focus || 'random', cq:ChordQuiz.clean(cfg.cq), mode:len.mode, limit:len.n || 0, secs:len.s || 0,
    n:0, ok:0, bad:0, t0:Date.now(), endsAt:len.mode === 'time' ? Date.now() + len.s * 1000 : 0, q:null, flash:null, reveal:null, lock:false}, opts || {});
  if (quiz.mode === 'session') { quiz.limit = 0; quiz.endsAt = 0; }
  state.pinView = null; state.compare = null;
  quizNext(); requestWake(); render(); revealNeck();
}
function quizNext(){
  previewCut();      // the last question stops now: a moment of quiet, then the next one
  const cells = qCells(), last = quiz.q, pool = quizIvs();
  quiz.reveal = null; quiz.lock = false; quiz.lastT = null;
  const tun = TUNINGS[state.tuning].midi;
  // "weak spots first": weight choices by how often you miss them (unseen things get a middling weight)
  const agg = quiz.focus === 'weak' ? quizAgg(quiz.gap === 'ear' ? 'ear' : 'all') : null;      // the Ear layer's gaps go by what you hear, not what you find
  const W = b => { const w = weakness(b, agg.med); return 0.15 + w * w * 8; };   // missed ≈ 2× unseen, solid ≈ ⅙ of unseen
  const pickIv = () => agg ? weightedPick(pool, iv => W(agg.ivs.get(iv))) : rnd(pool);
  const pickCell = list => agg ? weightedPick(list, c => W(agg.cells.get(c.s + ':' + c.f))) : rnd(list);
  for (let tries = 0; tries < 60; tries++) {
    if (quiz.type === 'name-chord') {
      const q = ChordQuiz.next(agg, last, W); if (!q) continue;
      quiz.q = q;
    } else if (quiz.type === 'build-triad') {
      const q = Triads.next(agg, last, W); if (!q) continue;
      quiz.q = q;
    } else if (quiz.type === 'name-fret') {
      // a fret, leaning on the columns whose spots you know least
      const [lo, hi] = QUIZ_RANGES[quiz.range], fs = []; for (let f = lo; f <= hi; f++) fs.push(f);
      const f = agg ? weightedPick(fs, x => tun.reduce((a, _, s) => a + W(agg.cells.get(s + ':' + x)), 0)) : rnd(fs);
      if (last && last.f === f && fs.length > 1) continue;
      quiz.q = {f, cells:tun.map((_, s) => ({s, f})), res:[]};
    } else if (quiz.type === 'name-string') {
      // a string, leaning on the ones whose spots you know least
      const [lo, hi] = rnd(nsWindows(quiz.range)), ss = tun.map((_, s) => s), fs = []; for (let f = lo; f <= hi; f++) fs.push(f);
      const s = agg ? weightedPick(ss, x => fs.reduce((a, f) => a + W(agg.cells.get(x + ':' + f)), 0)) : rnd(ss);
      if (last && last.s === s && ss.length > 1 && tries < 30) continue;
      quiz.q = {s, lo, hi, cells:fs.map(f => ({s, f})), res:[]};
    } else if (quiz.type === 'name-around') {
      // one spot for each interval in the pool, within 4 frets of the root, asked in a shuffled order
      const root = rnd(cells), rpc = qPc(root), out = [];
      pool.forEach(iv => {
        const near = cells.filter(c => !(c.s === root.s && c.f === root.f) && Math.abs(c.f - root.f) <= 4 && qPc(c) === mod(rpc + iv) && !out.some(o => o.s === c.s && o.f === c.f));
        if (near.length) out.push(Object.assign({iv}, pickCell(near)));
      });
      if (out.length < Math.min(4, pool.length)) continue;
      for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
      quiz.q = {root, rpc, cells:out, res:[]};
    } else if (quiz.type === 'same-pitch') {
      // every other place on the neck (in range) that sounds this exact pitch
      const root = pickCell(cells), m = tun[root.s] + root.f;
      const targets = cells.filter(c => !(c.s === root.s && c.f === root.f) && tun[c.s] + c.f === m);
      if (!targets.length || (targets.length < 2 && tries < 30)) continue;
      if (last && last.m === m && tries < 40) continue;
      quiz.q = {root, m, pc:mod(m), targets, found:[]};
    } else if (quiz.type === 'all-interval') {
      // every place the interval sits within 4 frets of the root, in octaves and on other strings: at least two of them
      const iv = pickIv(), root = rnd(cells), rpc = qPc(root);
      const targets = cells.filter(c => !(c.s === root.s && c.f === root.f) && Math.abs(c.f - root.f) <= 4 && qPc(c) === mod(rpc + iv));
      if (targets.length < 2) continue;
      if (last && last.iv === iv && tries < 30) continue;
      quiz.q = {root, iv, rpc, targets, found:[]};
    } else if (quiz.type === 'ear-interval') {
      const iv = pickIv(), rootMidi = 45 + Math.floor(Math.random() * 15);   // A2..B3
      if (last && last.iv === iv && tries < 30) continue;
      quiz.q = {iv, rootMidi, rpc:mod(rootMidi)};
    } else if (quiz.type === 'ear-chord') {
      const ci = agg ? weightedPick(EAR_CHORDS.map((_, k) => k), k => W(agg.chords.get(k))) : Math.floor(Math.random() * EAR_CHORDS.length);
      if (last && last.ci === ci && tries < 30) continue;
      quiz.q = {ci, root:Math.floor(Math.random() * 12)};
    } else if (quiz.type === 'ear-find') {
      const iv = pickIv(), root = rnd(cells), rm = tun[root.s] + root.f, targetMidi = rm + iv;
      // the played note must exist within 4 frets of the root, in range
      const targets = cells.filter(c => tun[c.s] + c.f === targetMidi && Math.abs(c.f - root.f) <= 4);
      if (!targets.length) continue;
      quiz.q = {root, iv, targetMidi, targets, rpc:mod(rm)};
    } else if (quiz.type === 'find-note') {
      const pc = agg ? weightedPick([0,1,2,3,4,5,6,7,8,9,10,11], p => W(agg.pcs.get(p))) : Math.floor(Math.random() * 12);
      if (last && last.pc === pc) continue;
      quiz.q = {pc, targets:cells.filter(c => qPc(c) === pc), found:[]};
    } else if (quiz.type === 'name-note') {
      const cell = pickCell(cells);
      if (last && last.cell && last.cell.s === cell.s && last.cell.f === cell.f) continue;
      quiz.q = {cell, pc:qPc(cell)};
    } else {
      const iv = pickIv(), root = rnd(cells), rpc = qPc(root);
      const near = cells.filter(c => !(c.s === root.s && c.f === root.f) && Math.abs(c.f - root.f) <= 4 && qPc(c) === mod(rpc + iv));
      if (!near.length) continue;
      if (quiz.type === 'find-interval') quiz.q = {root, iv, targets:near, rpc};
      else {
        const target = rnd(near.filter(c => Math.abs(c.s - root.s) <= 3).concat([])) || rnd(near);
        quiz.q = {root, target, iv, rpc};
      }
    }
    break;
  }
  quiz.qt = Date.now();
  if (QUIZ_TYPES[quiz.type].ear || QUIZ_TYPES[quiz.type].plays) setTimeout(() => { if (quiz && quiz.q) quizPlay(); }, 250);
}
function quizPrompt(){
  const q = quiz.q; if (!q) return '';
  switch (quiz.type) {
    case 'find-note': return `Find every <b>${pn(noteName(q.pc))}</b> · ${q.found.length}/${q.targets.length}`;
    case 'name-note': return 'Which note is marked?';
    case 'find-interval': return `Find the <b>${ivLabel(q.iv)}</b> of ${pn(noteName(q.rpc))}`;
    case 'ear-interval': return 'Listen: which interval is that?';
    case 'ear-chord': return 'Listen: what kind of chord is that?';
    case 'name-chord': return 'Name this chord';
    case 'build-triad': return Triads.prompt(q);
    case 'name-fret': { const s = nfCur(q); return s < 0 ? `Fret ${q.f}: ${q.res.filter(r => r.ok).length} of ${q.res.length} right` : `Fret ${q.f}: name the ${strOrd(s)} string <small>(${s + 1} of ${nStr()})</small>`; }
    case 'name-string': { const i = nfCur(q), where = `${strOrd(q.s)} string`; return i < 0 ? `${where}, frets ${q.lo}–${q.hi}: ${q.res.filter(r => r.ok).length} of ${q.res.length} right` : `${where}: name fret ${q.cells[i].f} <small>(${i + 1} of ${q.cells.length})</small>`; }
    case 'name-around': { const i = nfCur(q); return i < 0 ? `Around ${pn(noteName(q.rpc))}: ${q.res.filter(r => r.ok).length} of ${q.res.length} right` : `Around ${pn(noteName(q.rpc))}: which interval is the <b>?</b> <small>(${i + 1} of ${q.cells.length})</small>`; }
    case 'same-pitch': return `Find every other place this exact <b>${pn(noteName(q.pc))}</b> sounds · ${q.found.length}/${q.targets.length}`;
    case 'all-interval': return `Find every <b>${ivLabel(q.iv)}</b> of ${pn(noteName(q.rpc))} · ${q.found.length}/${q.targets.length}`;
    case 'ear-find': return `Listen: ${pn(noteName(q.rpc))}, then a higher note. Tap it.`;
    default: return `Interval from ${pn(noteName(q.rpc))} to the ?`;
  }
}
function quizFlash(s, f, ok){
  quiz.flash = {s, f, ok}; const tag = quiz.flash;
  setTimeout(() => { if (quiz && quiz.flash === tag) { quiz.flash = null; render(); } }, 650);
}
function quizScored(){
  quiz.n++;
  if (quiz.mode === 'count' && quiz.n >= quiz.limit) { setTimeout(() => quizEnd(), 500); return; }
  setTimeout(() => { if (quiz) { quizNext(); render(); } }, quiz.reveal && !quiz.reveal.ok ? (quiz.type === 'name-chord' ? 2600 : 900) : 500);
}
function quizTap(s, f){
  if (!quiz || quiz.lock || !qIn(s, f)) return;
  const q = quiz.q, pc = mod(TUNINGS[state.tuning].midi[s] + f);
  preview(() => pluck(TUNINGS[state.tuning].midi[s] + f));      // each tap cuts what was ringing
  if (quiz.type === 'build-triad') Triads.tap(s, f);
  else if (quiz.type === 'same-pitch') {
    if ((s === q.root.s && f === q.root.f) || q.found.some(c => c.s === s && c.f === f)) return;
    if (q.targets.some(c => c.s === s && c.f === f)) { recAnswer({ok:true, s, f, pc:q.pc}); q.found.push({s, f}); quiz.ok++; if (q.found.length === q.targets.length) { quiz.lock = true; quizScored(); } }
    else { recAnswer({ok:false, s, f, pc:q.pc, as:pc}); quiz.bad++; quizFlash(s, f, false); if (pc === q.pc) toast(TUNINGS[state.tuning].midi[s] + f > q.m ? 'Right name, but an octave higher.' : 'Right name, but an octave lower.'); }
  } else if (quiz.type === 'all-interval') {
    if ((s === q.root.s && f === q.root.f) || q.found.some(c => c.s === s && c.f === f)) return;
    if (q.targets.some(c => c.s === s && c.f === f)) { recAnswer({ok:true, s, f, iv:q.iv}); q.found.push({s, f}); quiz.ok++; if (q.found.length === q.targets.length) { quiz.lock = true; quizScored(); } }
    else { recAnswer({ok:false, s, f, iv:q.iv, as:mod(pc - q.rpc)}); quiz.bad++; quizFlash(s, f, false); if (pc === mod(q.rpc + q.iv)) toast('Right note, but stay within 4 frets of the root.'); }
  } else if (quiz.type === 'find-note') {
    if (q.found.some(c => c.s === s && c.f === f)) return;
    if (pc === q.pc) { recAnswer({ok:true, s, f, pc:q.pc}); q.found.push({s, f}); quiz.ok++; if (q.found.length === q.targets.length) { quiz.lock = true; quizScored(); } }
    else { recAnswer({ok:false, s, f, pc:q.pc, as:pc}); quiz.bad++; quizFlash(s, f, false); }
  } else if (quiz.type === 'ear-find') {
    if (s === q.root.s && f === q.root.f) { quizPlay(); return; }        // tapping the root replays the question
    const m = TUNINGS[state.tuning].midi[s] + f;
    if (m === q.targetMidi) { recAnswer({ok:true, s, f, iv:q.iv}); quiz.ok++; quiz.reveal = {s, f, ok:true}; quiz.lock = true; quizScored(); }
    else { recAnswer({ok:false, s, f, iv:q.iv, as:mod(m - TUNINGS[state.tuning].midi[q.root.s] - q.root.f)}); quiz.bad++; quizFlash(s, f, false); if (mod(m) === mod(q.targetMidi)) toast('Right note name, wrong octave. It was higher, near the root.'); }
  } else if (quiz.type === 'find-interval') {
    if (s === q.root.s && f === q.root.f) return;
    if (q.targets.some(c => c.s === s && c.f === f)) { recAnswer({ok:true, s, f, iv:q.iv}); quiz.ok++; quiz.reveal = {s, f, ok:true}; quiz.lock = true; quizScored(); }
    else { recAnswer({ok:false, s, f, iv:q.iv, as:mod(pc - q.rpc)}); quiz.bad++; quizFlash(s, f, false); if (pc === mod(q.rpc + q.iv)) toast('Right note, but stay within 4 frets of the root.'); }
  }
  render();
}
function quizAnswer(v){
  if (!quiz || quiz.lock) return;
  const q = quiz.q;
  if (QSEQ.includes(quiz.type)) {      // one marked spot at a time, in order; a wrong answer is shown and it moves on
    const i = nfCur(q); if (i < 0) return;
    const c = q.cells[i], m = TUNINGS[state.tuning].midi[c.s] + c.f, pc = mod(m);
    const ok = quiz.type === 'name-around' ? v === c.iv : v === pc;
    recAnswer(Object.assign({ok, s:c.s, f:c.f}, quiz.type === 'name-around' ? {iv:c.iv} : {pc}, ok ? {} : {as:v}));
    q.res.push({ok, picked:v}); if (ok) quiz.ok++; else quiz.bad++;
    preview(() => pluck(m));
    if (nfCur(q) < 0) { quiz.lock = true; quiz.reveal = {ok:q.res.every(r => r.ok)}; quizScored(); }
    render(); return;
  }
  const ok = quiz.type === 'name-note' ? v === q.pc : quiz.type === 'ear-chord' ? v === q.ci : v === q.iv;
  const as = ok ? {} : {as:v};      // a wrong answer keeps what you took it for
  if (quiz.type === 'name-note') recAnswer(Object.assign({ok, s:q.cell.s, f:q.cell.f, pc:q.pc}, as));
  else if (quiz.type === 'name-interval') recAnswer(Object.assign({ok, s:q.target.s, f:q.target.f, iv:q.iv}, as));
  else if (quiz.type === 'ear-chord') recAnswer(Object.assign({ok, ci:q.ci}, as));
  else recAnswer(Object.assign({ok, iv:q.iv}, as));
  if (ok) quiz.ok++; else quiz.bad++;
  quiz.reveal = {ok, picked:v}; quiz.lock = true;
  if (quiz.type === 'name-note' || quiz.type === 'name-interval') {
    const cell = quiz.type === 'name-note' ? q.cell : q.target;
    preview(() => pluck(TUNINGS[state.tuning].midi[cell.s] + cell.f));
  } else if (!ok) quizPlay();                                        // hear it again with the answer in mind
  quizScored(); render();
}
function quizResult(){
  const secs = Math.round((Date.now() - quiz.t0) / 1000), tries = quiz.ok + quiz.bad;
  return {type:quiz.type, mode:quiz.mode, length:state.quizCfg.length, n:quiz.n, ok:quiz.ok, bad:quiz.bad, secs, acc:tries ? Math.round(quiz.ok / tries * 100) : 0};
}
function quizEnd(silent){
  if (!quiz) return;
  previewCut();
  const r = quizResult(), fromLesson = quiz.mode === 'session', gap = !!quiz.gap;      // a Work-on-the-gaps run keeps no best score: its area is its own
  quiz = null;
  if (!fromLesson && r.n) logEntry({kind:'quiz', key:'quiz|' + r.type, title:QUIZ_TYPES[r.type].name, ms:r.secs * 1000, quiz:{acc:r.acc, n:r.n}});
  if (!fromLesson && r.n >= 5) reviewGrade({kind:'quiz', quiz:r.type}, quizGrade(r));
  if (!fromLesson && !gap && r.n) {
    const key = r.type + '|' + r.length, best = state.quizBest[key];
    // timed runs: most questions answered wins; counted runs: best accuracy, then fastest
    const better = !best || (r.mode === 'time' ? (r.n > best.n || (r.n === best.n && r.acc > best.acc)) : (r.acc > best.acc || (r.acc === best.acc && r.secs < best.secs)));
    r.best = better; if (better) state.quizBest[key] = r;
    state.quizLast = r;
  }
  if (!silent && r.n) toast(`${QUIZ_TYPES[r.type].name}: ${r.n} question${r.n > 1 ? 's' : ''} · ${r.acc}% accurate · ${fmt(r.secs * 1000)}${r.best ? ' · new best!' : ''}`);
  releaseWake(); render();
}
function quizTick(){
  if (!quiz) return;
  if (quiz.mode === 'time' && Date.now() >= quiz.endsAt) { quizEnd(); return; }
  const t = quiz.mode === 'time' ? fmt(quiz.endsAt - Date.now()) : fmt(Date.now() - quiz.t0);
  document.querySelectorAll('[data-quiz-time]').forEach(el => { el.textContent = t; });
}
setInterval(quizTick, 250);
/* neck drawing while a quiz runs; returns the dot markup for one cell, or '' */
function quizDot(s, f){
  const q = quiz.q; if (!q) return '';
  const fl = quiz.flash;
  if (fl && fl.s === s && fl.f === f && !fl.ok) return '<span class="dot qbad" aria-label="wrong">✕</span>';
  const pc = mod(TUNINGS[state.tuning].midi[s] + f), name = pn(noteName(pc));
  const root = (c) => c && c.s === s && c.f === f;
  if (quiz.type === 'name-chord') return ChordQuiz.dot(s, f);
  if (quiz.type === 'build-triad') return Triads.dot(s, f);
  if (QSEQ.includes(quiz.type)) {
    if (q.root && root(q.root)) return `<span class="dot sv s1 root" style="--c:var(--i0)">${shapeSvg(1)}${state.labelMode === 'note' ? pn(noteName(q.rpc)) : 'R'}</span>`;
    const i = q.cells.findIndex(root); if (i < 0) return '';
    const r = q.res[i], lab = quiz.type === 'name-around' ? ivLabel(q.cells[i].iv) : name;
    if (r) return `<span class="dot ${r.ok ? 'qok' : 'qbad'}" aria-label="${r.ok ? 'right' : 'wrong'}, ${lab}">${lab}</span>`;
    return i === nfCur(q) ? '<span class="dot qask">?</span>' : '<span class="dot qnext" aria-label="still to name"></span>';
  }
  if (quiz.type === 'same-pitch') {
    if (root(q.root)) return `<span class="dot sv s1 root" style="--c:var(--i0)">${shapeSvg(1)}${name}</span>`;
    if (q.found.some(root)) return `<span class="dot qok">${name}</span>`;
    if (quiz.reveal && q.targets.some(root)) return `<span class="dot mdr mmiss" aria-label="missed, ${name}">${name}</span>`;
    return '';
  }
  if (quiz.type === 'all-interval') {
    if (root(q.root)) return `<span class="dot sv s1 root" style="--c:var(--i0)">${shapeSvg(1)}${state.labelMode === 'note' ? pn(noteName(q.rpc)) : 'R'}</span>`;
    if (q.found.some(root)) return `<span class="dot qok">${ivLabel(q.iv)}</span>`;
    if (quiz.reveal && q.targets.some(root)) return `<span class="dot mdr mmiss" aria-label="missed, ${ivLabel(q.iv)}">${ivLabel(q.iv)}</span>`;
    return '';
  }
  if (quiz.type === 'ear-interval' || quiz.type === 'ear-chord') return '';
  if (quiz.type === 'ear-find') {
    if (root(q.root)) return `<span class="dot sv s1 root" style="--c:var(--i0)">${shapeSvg(1)}${state.labelMode === 'note' ? pn(noteName(q.rpc)) : 'R'}</span>`;
    if (quiz.reveal && quiz.reveal.s === s && quiz.reveal.f === f) return `<span class="dot qok">${ivLabel(q.iv)}</span>`;
    return '';
  }
  if (quiz.type === 'find-note') {
    if (q.found.some(c => c.s === s && c.f === f)) return `<span class="dot qok">${name}</span>`;
    return '';
  }
  if (quiz.type === 'name-note') {
    if (!root(q.cell)) return '';
    return quiz.reveal ? `<span class="dot ${quiz.reveal.ok ? 'qok' : 'qbad'}">${name}</span>` : '<span class="dot qask">?</span>';
  }
  if (root(q.root)) return `<span class="dot sv s1 root" style="--c:var(--i0)">${shapeSvg(1)}${state.labelMode === 'note' ? pn(noteName(q.rpc)) : 'R'}</span>`;
  if (quiz.type === 'find-interval') {
    if (quiz.reveal && quiz.reveal.s === s && quiz.reveal.f === f) return `<span class="dot qok">${ivLabel(q.iv)}</span>`;
    return '';
  }
  if (root(q.target)) return quiz.reveal ? `<span class="dot ${quiz.reveal.ok ? 'qok' : 'qbad'}">${ivLabel(q.iv)}</span>` : '<span class="dot qask">?</span>';
  return '';
}
function quizStripHtml(){
  const q = quiz.q;
  let answers = '';
  if (quiz.type === 'name-note' || quiz.type === 'name-fret' || quiz.type === 'name-string') answers = [0,1,2,3,4,5,6,7,8,9,10,11].map(pc => {
    const st = quiz.reveal ? (pc === q.pc ? ' right' : pc === quiz.reveal.picked ? ' wrong' : '') : '';
    return `<button type="button" class="ib qa${st}" data-act="qans" data-v="${pc}">${pn(noteName(pc))}</button>`;
  }).join('');
  if (quiz.type === 'ear-chord') answers = EAR_CHORDS.map(([, label], ci) => {
    const st = quiz.reveal ? (ci === q.ci ? ' right' : ci === quiz.reveal.picked ? ' wrong' : '') : '';
    return `<button type="button" class="ib qa${st}" data-act="qans" data-v="${ci}">${label}</button>`;
  }).join('');
  if (quiz.type === 'name-interval' || quiz.type === 'ear-interval' || quiz.type === 'name-around') answers = quizIvs().map(iv => {
    const st = quiz.reveal ? (iv === q.iv ? ' right' : iv === quiz.reveal.picked ? ' wrong' : '') : '';
    return `<button type="button" class="ib qa${st}" data-act="qans" data-v="${iv}" title="${intervalName(iv)}">${ivLabel(iv)}</button>`;
  }).join('');
  const prog = quiz.mode === 'count' ? `${Math.min(quiz.n + 1, quiz.limit)}/${quiz.limit}` : `${quiz.n} done`;
  return `<span class="st-item"><small>Quiz · ${prog}</small><span>${quizPrompt()}</span></span>
    ${quiz.type === 'name-chord' ? ChordQuiz.strip() : answers ? `<span class="qanswers">${answers}</span>` : ''}
    ${QUIZ_TYPES[quiz.type].ear || QUIZ_TYPES[quiz.type].plays ? `<button type="button" class="ib" data-act="qreplay">${quiz.type === 'find-interval' ? '▶ Hear the root' : '▶ Hear again'}</button>` : ''}
    <span class="qscore"><b class="okc">✓ ${quiz.ok}</b> <b class="badc">✕ ${quiz.bad}</b></span>
    ${quiz.mode !== 'session' ? `<span class="t" data-quiz-time>${quiz.mode === 'time' ? fmt(quiz.endsAt - Date.now()) : fmt(Date.now() - quiz.t0)}</span>` : ''}
    <button type="button" class="ib" data-act="qskip">Skip</button>
    ${quiz.mode !== 'session' ? '<button type="button" class="ib" data-act="qstop">End quiz</button>' : ''}`;
}

/* ================= quiz answers, weak spots & heatmap ================= */
const ANSKEY = 'fretboard-atlas-answers-v1';
let answers = [];
try { answers = JSON.parse(localStorage.getItem(ANSKEY)) || []; if (!Array.isArray(answers)) answers = []; } catch (e) { answers = []; }
let ansTimer = null;
function saveAnswers(){ clearTimeout(ansTimer); ansTimer = setTimeout(() => { try { localStorage.setItem(ANSKEY, JSON.stringify(answers.slice(-6000))); } catch (e) {} syncDirty(); }, 400); }
/* one row per answer: quiz type, right/wrong, response time, and the fret / note / interval involved */
function recAnswer(o){
  if (!quiz) return;
  const now = Date.now();
  answers.push(Object.assign({t:now, q:quiz.type, tun:state.tuning, ms:Math.max(0, now - (quiz.lastT || quiz.qt || now))}, o));
  quiz.lastT = now; saveAnswers();
}
const FAMILIES = {
  all:{label:'Everything', types:null},
  notes:{label:'Note names', types:NOTE_QS},
  intervals:{label:'Intervals', types:['find-interval','name-interval','all-interval','name-around','ear-find','ear-interval']},
  ear:{label:'Ear training', types:['ear-interval','ear-chord','ear-find']},
  chords:{label:'Chords', types:['name-chord','build-triad','ear-chord']}
};
const ZONES = [[0, 4, 'Frets 0–4'], [5, 8, 'Frets 5–8'], [9, 12, 'Frets 9–12'], [13, 24, 'Frets 13–24']];
function median(xs){ if (!xs.length) return 0; const s = xs.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
/* roll answers up by fret, note, string, zone, interval and chord quality */
function quizAgg(family, only){
  const types = FAMILIES[family || 'all'].types;
  const rows = answers.filter(a => (!types || types.includes(a.q)) && (!only || a.q === only));
  const bucket = () => ({n:0, ok:0, ms:[]});
  const add = (map, k, a) => { if (k == null) return; const b = map.get(k) || map.set(k, bucket()).get(k); b.n++; if (a.ok) b.ok++; if (a.ok && a.ms) b.ms.push(a.ms); };
  const cells = new Map(), pcs = new Map(), strings = new Map(), zones = new Map(), ivs = new Map(), chords = new Map(), cts = new Map();
  const tun = TUNINGS[state.tuning].midi;
  rows.forEach(a => {
    const hasCell = a.s != null && a.f != null && (a.tun || 'std') === state.tuning;
    if (hasCell) { add(cells, a.s + ':' + a.f, a); add(strings, a.s, a); add(zones, ZONES.findIndex(z => a.f >= z[0] && a.f <= z[1]), a); }
    const pc = a.pc != null ? a.pc : hasCell && NOTE_QS.includes(a.q) ? mod(tun[a.s] + a.f) : null;
    if (NOTE_QS.includes(a.q)) add(pcs, a.pc != null ? a.pc : pc, a);
    if (a.iv != null) add(ivs, a.iv, a);
    if (a.ci != null) add(chords, a.ci, a);
    if (a.ct != null && CHORDS[a.ct]) add(cts, a.ct, a);
  });
  const okMs = rows.filter(a => a.ok && a.ms).map(a => a.ms);
  return {rows, cells, pcs, strings, zones, ivs, chords, cts, n:rows.length, ok:rows.filter(a => a.ok).length, med:median(okMs)};
}
/* how weak something is: smoothed miss rate, plus a bump for answering slowly */
function weakness(b, med){
  if (!b) return 0.5;
  const miss = (b.n - b.ok + 1) / (b.n + 2);
  const slow = med && b.ms.length ? Math.min(1, Math.max(0, median(b.ms) / med - 1)) : 0;
  return miss + slow * 0.35;
}
function weightedPick(items, weightOf){
  const w = items.map(weightOf), total = w.reduce((a, x) => a + x, 0);
  let r = Math.random() * total;
  for (let k = 0; k < items.length; k++) { r -= w[k]; if (r <= 0) return items[k]; }
  return items[items.length - 1];
}
/* what you take one thing for: wrong answers, grouped by the right answer and the one given (twice or more) */
function mixUps(family, only, limit = 6){
  const types = FAMILIES[family || 'all'].types, m = new Map();
  answers.forEach(a => {
    if (a.ok || a.as == null || (types && !types.includes(a.q)) || (only && a.q !== only)) return;
    const kind = a.ct != null ? 'k' : a.ci != null ? 'c' : a.iv != null ? 'i' : a.pc != null ? 'n' : null; if (!kind) return;
    if (kind === 'k' && a.as === a.ct) return;      // the right kind of chord on the wrong root isn't a mix-up of kinds
    const key = kind + ':' + (kind === 'k' ? a.ct : kind === 'c' ? a.ci : kind === 'i' ? a.iv : a.pc) + ':' + a.as;
    m.set(key, (m.get(key) || 0) + 1);
  });
  const nm = (kind, v) => kind === 'k' ? (CHORDS[v] ? CHORDS[v].sym || 'maj' : 'something else') : kind === 'c' ? (EAR_CHORDS[v] || [0, '?'])[1] : kind === 'i' ? (v === 0 ? 'the root' : ivLabel(v)) : pn(noteName(v));
  return [...m.entries()].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1]).slice(0, limit)
    .map(([key, n]) => { const [kind, t, as] = key.split(':'); return {kind, right:nm(kind, kind === 'k' ? t : +t), as:nm(kind, kind === 'k' ? as : +as), n}; });
}
/* ---- progress: the last week against the four before, a weekly line per measure, a bar per interval / chord / note, mix-ups ---- */
let progSkill = 'all', progDim = null;      // the skill the charts show, the breakdown open
const pct = x => Math.round(x * 100), secs = ms => (ms / 1000).toFixed(1) + ' s';
const progSum = r => { const ok = r.filter(a => a.ok); return {n:r.length, acc:r.length ? ok.length / r.length : null, ms:median(ok.filter(a => a.ms).map(a => a.ms)) || null}; };
/* the last n weeks, Monday to Sunday, oldest first */
function progWeeks(rows, n = 12){
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  const st = []; for (let k = 0; k < n; k++) { st.unshift(d.getTime()); d.setDate(d.getDate() - 7); }
  return st.map((s, k) => Object.assign({s}, progSum(rows.filter(a => a.t >= s && (k + 1 >= n || a.t < st[k + 1])))));
}
const wkDay = s => new Date(s).toLocaleDateString(undefined, {month:'short', day:'numeric'});
/* one measure week by week, on its own axis: a gap where you didn't practice; tap a point for its numbers */
function progLine(id, weeks, key, max, ticks, fmt, title){
  const W = 340, H = 118, L = 36, R = 10, T = 8, B = 20, n = weeks.length;
  const x = k => L + k * (W - L - R) / (n - 1), y = v => T + (1 - Math.min(v, max) / max) * (H - T - B);
  const pts = weeks.map((w, k) => w[key] == null ? null : {x:x(k), y:y(w[key]), w, last:k === n - 1});
  let d = '', open = false; pts.forEach(p => { if (!p) { open = false; return; } d += (open ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); open = true; });
  const cap = p => `${p.last ? 'This week' : 'Week of ' + wkDay(p.w.s)}: ${fmt(p.w[key])} · ${p.w.n} answer${p.w.n === 1 ? '' : 's'}`;
  const end = pts.filter(Boolean).pop();
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pggrid"/><text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end" class="pgtick">${fmt(v)}</text>`).join('');
  const xl = `<text x="${x(0)}" y="${H - 4}" class="pgtick">${wkDay(weeks[0].s)}</text><text x="${x(n - 1)}" y="${H - 4}" text-anchor="end" class="pgtick">this week</text>`;
  const dots = pts.filter(Boolean).map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" class="pgdot${p === end ? ' on' : ''}"/><circle cx="${p.x}" cy="${p.y}" r="14" class="pghit" data-act="pgpt" data-for="${id}cap" data-cap="${esc(cap(p))}"><title>${esc(cap(p))}</title></circle>`).join('');
  return `<div class="pgchart"><span class="wh">${title}</span>
    <svg id="${id}svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}, week by week. ${end ? esc(cap(end)) : ''}">${grid}${xl}<path d="${d}" class="pgline"/>${dots}</svg>
    <small class="pgcap" id="${id}cap" aria-live="polite">${end ? esc(cap(end)) : 'No answers in the last 12 weeks.'}</small></div>`;
}
/* the colour of a % right bar: red at 65% or less, green at 90% or more, and between them orange, yellow, then yellow-green */
const pgColor = a => a <= 65 ? 'var(--bad)' : a >= 90 ? 'var(--ok)' : `hsl(${Math.round(28 + (a - 65) / 25 * 62)} 88% 50%)`;
/* a bar per item in musical order: % right, with the typical time and how many answers beside it; the three weakest marked */
function progBars(map, order, nameOf, med){
  const rows = order.filter(k => map.has(k)).map(k => [k, map.get(k)]);
  const weak = rows.filter(([, b]) => b.n >= 3 && b.ok < b.n).sort((p, q) => (q[1].n - q[1].ok + 1) / (q[1].n + 2) - (p[1].n - p[1].ok + 1) / (p[1].n + 2)).slice(0, 3).map(([k]) => k);
  return `<div class="pgbars"><span class="pgh">${''}</span><span class="pgh">% right</span><span class="pgh">time · answers</span>${rows.map(([k, b]) => { const a = pct(b.ok / b.n), w = weak.includes(k), t = b.ms.length ? secs(median(b.ms)) : '–';
    return `<div class="pgbar" title="${esc(nameOf(k))}: ${a}% right of ${b.n}, typical time ${t}"><b>${nameOf(k)}${w ? '<em>weak</em>' : ''}</b><span class="mtr"><i style="width:${Math.max(a, 2)}%;background:${pgColor(a)}"></i></span><span class="mv">${a}%<small>${t} · ${b.n}</small></span></div>`; }).join('')}</div>`;
}
function progressHtml(fam, ag){
  const now = Date.now(), D = 864e5, skills = Object.keys(QUIZ_TYPES).filter(k => ag.rows.some(a => a.q === k));
  if (progSkill !== 'all' && !skills.includes(progSkill)) progSkill = 'all';
  const one = progSkill === 'all' ? null : progSkill, rows = one ? ag.rows.filter(a => a.q === one) : ag.rows, B = one ? quizAgg(fam, one) : ag;
  // the headline: the last 7 days (or everything, if there's nothing this week), against the 4 weeks before
  const N = progSum(rows.filter(a => a.t > now - 7 * D)), P = progSum(rows.filter(a => a.t <= now - 7 * D && a.t > now - 35 * D)), cur = N.n ? N : progSum(rows);
  const cmp = N.n >= 5 && P.n >= 5;
  const dAcc = cmp ? pct(N.acc) - pct(P.acc) : null, dMs = cmp && N.ms && P.ms ? (N.ms - P.ms) / 1000 : null;
  const dl = (txt, good) => `<small class="dl${good == null ? '' : good ? ' up' : ' down'}">${txt}</small>`;
  const tiles = `<div class="lstats pgtiles">
    <span><b>${cur.n}</b><small>answers, ${N.n ? 'last 7 days' : 'all time'}</small></span>
    <span><b>${pct(cur.acc)}%</b><small>right</small>${dAcc == null ? '' : dAcc === 0 ? dl('same as the 4 weeks before') : dl(`${dAcc > 0 ? '+' : '−'}${Math.abs(dAcc)} pts vs the 4 weeks before`, dAcc > 0)}</span>
    <span><b>${cur.ms ? secs(cur.ms) : '–'}</b><small>per question</small>${dMs == null || Math.abs(dMs) < 0.05 ? '' : dl(`${Math.abs(dMs).toFixed(1)} s ${dMs < 0 ? 'faster' : 'slower'}`, dMs < 0)}</span></div>`;
  const chips = skills.length > 1 ? `<div class="row pgsk">${[['all', 'All of these']].concat(skills.map(k => [k, QUIZ_TYPES[k].name])).map(([k, t]) => `<button type="button" class="chip${progSkill === k ? ' sel' : ''}" data-act="pgskill" data-v="${k}" aria-pressed="${progSkill === k}">${t}</button>`).join('')}</div>` : '';
  // the trend: % right and time per question, each on its own chart
  const wk = progWeeks(rows), top = Math.max(0, ...wk.map(w => w.ms || 0)) / 1000, tmax = ([2, 4, 6, 8, 10, 15, 20, 30, 60].find(v => v >= top * 1.1) || Math.ceil(top)) * 1000;
  const charts = `<div class="pgcharts">${progLine('pgacc', wk, 'acc', 1, [0, .5, 1], v => pct(v) + '%', '% right')}${progLine('pgms', wk, 'ms', tmax, [0, tmax / 2, tmax], v => v ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + ' s' : '0', 'Time per question (right answers)')}</div>`;
  // what you're bad at: every interval, chord, note, string and fret zone
  const tun = TUNINGS[state.tuning].midi, dims = [
    ['iv', 'Intervals', B.ivs, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], iv => ivLabel(iv)],
    ['chord', 'Chords', B.chords, EAR_CHORDS.map((c, k) => k), ci => EAR_CHORDS[ci][1]],
    ['ct', 'Chord names', B.cts, CHORD_ORDER, id => CHORDS[id].sym || 'maj'],
    ['note', 'Notes', B.pcs, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], pc => pn(noteName(pc))],
    ['string', 'Strings', B.strings, tun.map((m, s) => s).reverse(), s => `${strOrd(s)} · ${pn(noteName(tun[s]))}`],
    ['zone', 'Frets', B.zones, ZONES.map((z, k) => k), z => ZONES[z][2]]
  ].filter(d => d[2].size);
  const dim = dims.find(d => d[0] === progDim) || dims[0];
  const bars = dim ? `<div class="pgchart"><div class="row" style="justify-content:space-between"><span class="wh">What you get wrong most</span>${dims.length > 1 ? `<div class="seg">${dims.map(d => `<button type="button" data-act="pgdim" data-v="${d[0]}" aria-pressed="${d === dim}">${d[1]}</button>`).join('')}</div>` : ''}</div>${progBars(dim[2], dim[3], dim[4], B.med)}</div>` : '';
  const mx = mixUps(fam, one);
  const mix = `<div class="pgchart"><span class="wh">Mix-ups · the right answer → what you said</span>${mx.length ? mx.map(m => `<div class="wrow"><b>${m.right} → ${m.as}</b><small>${m.n} times</small></div>`).join('') : '<small class="pgcap">None yet. Wrong answers are kept with what you answered from now on, and anything you mix up twice shows here.</small>'}</div>`;
  return `<div class="pgwrap">${tiles}${chips}${charts}${bars}${mix}</div>`;
}
let heatArmed = false, heatTimer = null, heatOn = false;
function heatClass(b, med){
  if (!b || !b.n) return '';
  const acc = b.ok / b.n, slow = med && b.ms.length && median(b.ms) > med * 1.5;
  return acc < 0.6 ? 'h-bad' : acc < 0.85 || slow ? 'h-mid' : 'h-good';
}

/* ================= practice: backing loop & drone ================= */
/* chords from outside the key (borrowed from the parallel key, or a step out): interval from the key root,
   roman numeral, and the plain triad / 7th used when the progression is shown plain */
const DEG = {
  iv:{l:'4', num:'iv', tri:'min', sev:'m7'}, bVII:{l:'b7', num:'♭VII', tri:'maj', sev:'7'}, bVI:{l:'b6', num:'♭VI', tri:'maj', sev:'maj7'},
  bIII:{l:'b3', num:'♭III', tri:'maj', sev:'maj7'}, II:{l:'2', num:'II', tri:'maj', sev:'7'}, bII:{l:'b2', num:'♭II', tri:'maj', sev:'maj7'},
  V:{l:'5', num:'V', tri:'maj', sev:'7'}, IV:{l:'4', num:'IV', tri:'maj', sev:'7'}
};
/* name, scale degrees, and a "colorful" version: each chord its own quality, the way the progression is
   usually played (an add9 or maj7 here, a dominant 7 pulling home there, 9ths and 13ths for jazz) */
const PROG_LIST = {
  major:[
    ['Pop · I–V–vi–IV', [0, 4, 5, 3], ['add9', 'maj', 'm7', 'maj7']],
    ['Three-chord rock · I–IV–V', [0, 3, 4], ['maj', 'maj', '7']],
    ['Doo-wop · I–vi–IV–V', [0, 5, 3, 4], ['6', 'm7', 'maj', '7']],
    ['Jazz ii–V–I', [1, 4, 0], ['m9', '13', 'maj9']],
    ['Sad pop · vi–IV–I–V', [5, 3, 0, 4], ['m7', 'maj7', 'add9', 'sus4']],
    ['Blues-ish · I–IV–I–V', [0, 3, 0, 4], ['7', '9', '13', '7s9']],
    ['Altered ii–V–I', [1, 4, 0], ['m11', '7alt', 'maj9']],
    ['Royal road · IV–V–iii–vi', [3, 4, 2, 5], ['maj9', '13sus4', 'm7', 'm9']],
    ['Backdoor · iv–♭VII–I', [DEG.iv, DEG.bVII, 0], ['m6', '9', 'maj7']],
    ['Lydian float · I–II', [0, DEG.II], ['maj9s11', '13']]],
  minor:[
    ['Minor · i–iv–v', [0, 3, 4], ['m9', 'm7', 'm7']],
    ['Epic · i–VI–III–VII', [0, 5, 2, 6], ['min', 'maj7', 'add9', 'maj']],
    ['Andalusian · i–VII–VI–V', [0, 6, 5, 7], ['min', 'maj', 'maj7', '7b9']],
    ['Minor ii–V–i', [1, 7, 0], ['m7b5', '7b9b13', 'm9']],
    ['Dorian vamp · i–IV', [0, 8], ['m9', '13']],
    ['Harmonic minor · i–iv–V', [0, 3, 7], ['mM9', 'm9', '7b9b13']],
    ['Phrygian vamp · i–♭II', [0, DEG.bII], ['m7', 'M7s11']],
    ['Line cliché · i–i(maj7)–i7–i6', [0, 0, 0, 0], ['min', 'mM7', 'm7', 'm6']]]
};
const PROG_TRI = {major:['maj','min','min','maj','maj','min','dim'], minor:['min','dim','maj','min','min','maj','maj']};
const PROG_SEV = {major:['maj7','m7','m7','maj7','7','m7','m7b5'], minor:['m7','m7b5','maj7','m7','m7','maj7','7']};
const PROG_NUM = {major:['I','ii','iii','IV','V','vi','vii°'], minor:['i','ii°','III','iv','v','VI','VII']};
/* chords of a progression in a key. style: 'tri' | 'sev' | 'color' (true/false also accepted for 7ths/triads).
   Degree 7 = the harmonic-minor V, degree 8 = the Dorian IV (major chord on 4). */
/* a degree: 0-6 in the key, 7 = the harmonic-minor V, 8 = the Dorian IV, or a DEG entry from outside the key */
function progDeg(d, minor){
  if (typeof d === 'object' && d) return d;
  if (d === 7) return DEG.V;
  if (d === 8) return DEG.IV;
  const mk = minor ? 'minor' : 'major', sc = minor ? SCALES.aeolian : SCALES.ionian;
  return {l:sc.labels[d], num:PROG_NUM[mk][d], tri:PROG_TRI[mk][d], sev:PROG_SEV[mk][d]};
}
function degChord(key, minor, d, type){
  const g = progDeg(d, minor), kn = rootName(key, (minor ? SCALES.aeolian : SCALES.ionian).labels), base = spell(kn, g.l);
  return {root:mod(key + semi(g.l)), type, num:g.num, base, name:pn(base) + CHORDS[type].sym};
}
function progressionChords(key, minor, progIdx, style){
  style = style === true ? 'sev' : style === false || style == null ? 'tri' : style;
  const list = PROG_LIST[minor ? 'minor' : 'major'], pr = list[Math.min(progIdx, list.length - 1)];
  return pr[1].map((d, k) => { const g = progDeg(d, minor); return degChord(key, minor, d, style === 'color' ? pr[2][k] : style === 'sev' ? g.sev : g.tri); });
}
/* ---- random progressions: home (T) → away (S) → tension (D) → home, with chord colors that fit the key ---- */
const ROLL_COLOR = ['maj','min','maj7','add9','6','69','maj9','m7','m9','m11','madd9','m6','7','9','13','sus2','sus4','7sus4','m7b5'];
const ROLL_WILD = ['maj9s11','M7s11','6s11','13sus4','9sus4','m69','mM9','m7b9','7sus4b9','13s11','9s11'];
const ROLL_ALT = ['7alt','7b9b13','13b9','7s9b13','7b9'];
const ROLL_BORROW = {major:[[DEG.bVI, ['maj7','add9','maj9']], [DEG.bVII, ['9','13','add9']], [DEG.iv, ['m6','m7','m9']], [DEG.bIII, ['maj7','add9']]],
                     minor:[[DEG.bII, ['maj7','M7s11']], [DEG.IV, ['9','13']], [DEG.V, ['7b9','7b9b13','7alt']]]};
const rpick = a => a[Math.floor(Math.random() * a.length)];
const wpick = opts => { let r = Math.random() * opts.reduce((a, o) => a + o[1], 0); for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; } return opts[0][0]; };
function rollProgression(minor, spice, sevenths){
  const sc = minor ? SCALES.aeolian : SCALES.ionian, keyPcs = new Set(sc.labels.map(semi)), harmPcs = new Set(SCALES.harmMin.labels.map(semi));
  // chords for each job, weighted: V does most of the pulling home, the vii° only now and then
  const FN = minor ? {T:[[0, 3], [2, 2], [5, 2]], S:[[3, 3], [1, 1], [5, 2]], D:[[7, 4], [6, 2], [4, 1]]} : {T:[[0, 3], [5, 3], [2, 1]], S:[[3, 4], [1, 3]], D:[[4, 6], [6, 1]]};
  const NEXT = {T:[['S', 5], ['D', 3], ['T', 2]], S:[['D', 5], ['T', 3], ['S', 2]], D:[['T', 8], ['S', 2]]};
  const fns = ['T'], degs = [0];
  for (let k = 1; k < 4; k++) {
    let fn = wpick(NEXT[fns[k - 1]]);
    if (k === 3 && fn === 'T') fn = 'D';               // the last chord leads back to the first
    const opts = FN[fn].filter(([d]) => d !== degs[k - 1]);
    fns.push(fn); degs.push(wpick(opts.length ? opts : FN[fn]));
  }
  const fits = (l, t, pcs) => CHORDS[t].labels.every(x => pcs.has(mod(semi(l) + semi(x))));
  const items = degs.map(d => {
    const g = progDeg(d, minor);
    if (spice === 'plain') return {d, t:sevenths ? g.sev : g.tri};
    const pool = (spice === 'wild' ? ROLL_COLOR.concat(ROLL_WILD) : ROLL_COLOR).filter(t => fits(g.l, t, d === 7 ? harmPcs : keyPcs));
    return {d, t:pool.length ? rpick(pool) : g.tri};
  });
  if (spice === 'wild') {
    // a borrowed chord in one of the "away" spots, and an altered dominant where a V goes home
    if (Math.random() < 0.7) { const k = 1 + Math.floor(Math.random() * 3), [g, ts] = rpick(ROLL_BORROW[minor ? 'minor' : 'major']); items[k] = {d:g, t:rpick(ts)}; }
    items.forEach((it, k) => { const g = progDeg(it.d, minor), nx = items[(k + 1) % items.length]; if (g.l === '5' && nx.d === 0 && Math.random() < 0.75) it.t = rpick(ROLL_ALT); });   // only a V that goes home
  }
  return {minor, spice, items};
}
function backingChords(){
  const b = state.backing;
  if (b.source === 'pins') return state.pins.filter(p => p.type).map(p => ({root:p.root, type:p.type, name:p.name, shape:(c => c.shape && (c.tuning || 'std') === state.tuning ? c.shape : null)(pinChosen(p))}));
  if (b.source === 'lane') return state.lane.map(it => ({root:it.root, type:it.type, name:it.name, bars:it.bars || 1, shape:it.shape && (it.tuning || 'std') === state.tuning ? it.shape : null}));
  return progressionChords(b.key, b.minor, b.prog, backingStyle());
}
/* loop chord style; older saves only had the triads/7ths switch */
function backingStyle(){ const b = state.backing; return b.style || (b.sevenths ? 'sev' : 'tri'); }
/* a guitar voicing for each loop chord, near the main layer's hand area (or around fret 3) */
function voiceChord(c){
  const tun = TUNINGS[state.tuning].midi;
  if (c.shape) return {midis:c.shape.map(q => tun[q.s] + q.f), pos:null, shape:c.shape};
  const M = state.layers[0];
  const L = {kind:'chord', root:c.root, type:c.type, pos:{s:0, f:0}, anchor:M.anchor != null ? M.anchor : 3, hidden:[], notes:[]};
  adjustPos(L);
  const v = L.pos && findVoicing(c.root, c.type, L.pos.s, L.pos.f);
  return v ? {midis:v.shape.map(q => tun[q.s] + q.f), pos:L.pos, anchor:L.anchor, shape:v.shape} : {midis:chordMidis(c.root, c.type), pos:null};
}
const loop = {on:false, chords:[], voices:[], idx:-1, bar0:0};
const drumBufs = {};
function drumBuf(kind){
  if (drumBufs[kind]) return drumBufs[kind];
  const a = getAudio(), sr = a.sampleRate, len = Math.floor(sr * (kind === 'kick' ? 0.35 : kind === 'snare' ? 0.22 : 0.06));
  const b = a.createBuffer(1, len, sr), d = b.getChannelData(0); let prev = 0, ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (kind === 'kick') { const f = 45 + 90 * Math.exp(-t * 30); ph += 2 * Math.PI * f / sr; d[i] = Math.sin(ph) * Math.exp(-t * 9); }
    else if (kind === 'snare') { const n = Math.random() * 2 - 1; d[i] = (n * 0.7 + Math.sin(2 * Math.PI * 190 * t) * 0.4) * Math.exp(-t * 22) * 0.7; }
    else { const n = Math.random() * 2 - 1; d[i] = (n - prev) * Math.exp(-t * 70) * 0.35; prev = n; }
  }
  return (drumBufs[kind] = b);
}
function playDrum(kind, when){
  const a = getAudio(), src = a.createBufferSource(), g = a.createGain();
  src.buffer = drumBuf(kind); g.gain.value = state.backing.vol * 0.9; src.connect(g); g.connect(master); src.start(when);
}
function padChord(midis, when, dur){
  const a = getAudio();
  midis.forEach(m => {
    const o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), f = 440 * Math.pow(2, (m - 69) / 12);
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 2.001;
    const peak = 0.07 * state.backing.vol;
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + 0.08); g.gain.setValueAtTime(peak, when + dur - 0.15); g.gain.linearRampToValueAtTime(0, when + dur);
    o.connect(g); o2.connect(g); g.connect(master); o.start(when); o2.start(when); o.stop(when + dur + 0.05); o2.stop(when + dur + 0.05);
  });
}
/* which loop chord a beat falls on: each chord lasts its own number of beats (the Looper sets ½, 1 or 2 bars per
   chord; other loops use "bars each"). Returns the chord index, the beat within it, and its length in beats. */
function loopSlot(barIn, beatNo, chords){
  const m = state.metro, b = state.backing, list = chords || loop.chords;
  const lens = list.map(ch => Math.max(1, Math.round((ch.bars || b.bpc) * m.beats))), total = lens.reduce((a, x) => a + x, 0);
  let pos = (barIn * m.beats + beatNo) % total, k = 0;
  while (pos >= lens[k]) { pos -= lens[k]; k++; }
  return {k, pos, len:lens[k]};
}
/* ---- follow the changes: the chord of the moment over a scale, and where the next chord wants you to land ---- */
/* on the Pinboard a loop shows each chord's shape as it plays, without touching the layers (or the changes view, or nothing) */
const laneView = () => ['shape', 'tones', 'off'].includes(state.laneView) ? state.laneView : 'shape';
const neckView = () => loop.guide ? 'tones' : state.tab === 'pins' ? (laneView() === 'shape' && loop.idx >= 0 && loop.voices[loop.idx] && !loop.voices[loop.idx].shape ? 'tones' : laneView()) : state.backing.view || (state.backing.follow === false ? 'off' : 'tones');
const scalePcs = s => new Set(SCALES[s.type].labels.map(l => mod(s.root + semi(l))));
const chordTones = c => CHORDS[c.type].labels.filter(l => !(c.no5 && l === '5')).map(l => ({l, pc:mod(c.root + semi(l))}));
/* the scale the whole loop lives in: the key, or for pins and the Looper the mode on the first chord that covers the most chord tones */
function homeScale(){
  const b = state.backing;
  if (b.source === 'prog') return {root:b.key, type:b.minor ? 'aeolian' : 'ionian'};
  const list = loop.on ? loop.chords : backingChords(); if (!list.length) return {root:0, type:'ionian'};
  const root = list[0].root, cover = m => { const ps = scalePcs({root, type:m}); return list.reduce((a, c, k) => a + chordTones(c).filter(x => ps.has(x.pc)).length * (k ? 1 : 2), 0); };
  return {root, type:MODES.slice().sort((x, y) => cover(y) - cover(x))[0]};
}
/* for one chord: the scale on its root that holds every chord tone and leaves the home scale least */
function bestScale(c, home){
  const hp = scalePcs(home), all = chordTones(c), minor = all.some(x => x.l === 'b3') && !all.some(x => x.l === '3'), mel = (OTHER_SCALES.find(g => /^Melodic/.test(g[0])) || [0, []])[1];
  const find = tones => {
    let best = null;
    [...new Set(MODES.concat(...OTHER_SCALES.map(g => g[1])))].forEach(type => {
      const S = SCALES[type]; if (!S || S.arp || S.labels.length < 6 || S.labels.length > 8 || type === 'chromatic' || /bebop/i.test(S.name)) return;
      const ps = scalePcs({root:c.root, type}); if (!tones.every(x => ps.has(x.pc))) return;
      const inside = [...ps].filter(x => hp.has(x)).length;
      // familiar scales first: an exotic one has to keep clearly more of the key. A minor chord's scale shouldn't hold the major 3rd.
      const score = (inside - (ps.size - inside)) * 2 - Math.abs(S.labels.length - 7) * 1.5 - (MODES.includes(type) ? 0 : mel.includes(type) ? 1.5 : 4.5) - (minor && ps.has(mod(c.root + 4)) ? 5 : 0);
      if (!best || score > best.score) best = {root:c.root, type, score};
    });
    return best;
  };
  const best = find(all) || find(all.filter(x => x.l !== '5'));      // altered chords often leave the 5th out
  return best ? {root:best.root, type:best.type} : home;
}
const mainScale = () => { const L = state.layers[0]; return L.kind === 'scale' && L.type !== 'chromatic' && SCALES[L.type] && !SCALES[L.type].arp ? {root:L.root, type:L.type} : null; };
function scaleFor(c){
  if (loop.guide && guide) return {root:guide.root, type:guide.type};
  const u = state.backing.under || 'best';
  if (u === 'mine' && mainScale()) return mainScale();
  return u === 'best' ? bestScale(c, homeScale()) : homeScale();
}
/* the two notes that say which chord it is: its 3rd (or sus note) and its 7th (or 6th, or 5th) */
function guideTones(c){
  const T = chordTones(c), pick = (...ds) => { for (const d of ds) { const x = T.find(y => degOf(y.l) === d && y.l !== '9' && y.l !== '11' && y.l !== '13') || T.find(y => degOf(y.l) === d); if (x) return x; } return null; };
  return [pick(3, 4, 2), pick(7, 6, 5)].filter((x, k, a) => x && a.findIndex(y => y && y.pc === x.pc) === k);
}
/* how to get there: for each of the next chord's guide tones, the closest note of this chord */
function voiceLead(c, nx){
  const from = chordTones(c), dist = (a, b) => { const d = mod(b - a); return d > 6 ? d - 12 : d; };
  return guideTones(nx).map(g => { const f = from.slice().sort((a, b) => Math.abs(dist(a.pc, g.pc)) - Math.abs(dist(b.pc, g.pc)))[0]; return {from:f, to:g, step:dist(f.pc, g.pc)}; });
}
const toneName = (c, l) => pn(spell(rootName(c.root, CHORDS[c.type].labels), l));
const leadText = (c, nx) => voiceLead(c, nx).map(v => v.step === 0 ? `${toneName(nx, v.to.l)} stays` : `${toneName(c, v.from.l)} → ${toneName(nx, v.to.l)}`).join(', ');
const AREAS = {auto:null, low:[0, 4], mid:[4, 8], high:[7, 11], top:[11, 15]};
function loopShape(){
  if (!loop.on || loop.idx < 0 || state.tab !== 'pins' || quiz || neckView() !== 'shape' || !loop.chords[loop.idx] || !loop.voices[loop.idx]) return null;
  const c = loop.chords[loop.idx];
  return {shape:loop.voices[loop.idx].shape, root:c.root, type:c.type, name:c.name};
}
/* keep the playing shape in sight on a neck that scrolls sideways */
function loopReveal(){
  const ps = loopShape(), bs = $('#boardScroll'); if (!ps || !ps.shape || bs.scrollWidth <= bs.clientWidth) return;
  const b = bs.getBoundingClientRect(), rs = ps.shape.map(q => board.querySelector(`.cell[data-s="${q.s}"][data-f="${q.f}"]`).getBoundingClientRect());
  let hi = b.right; if (document.body.classList.contains('side-open')) { const m = $('#menus').getBoundingClientRect(); if (m.left > b.left) hi = Math.min(hi, m.left); }
  const L = Math.min(...rs.map(r => r.left)), R = Math.max(...rs.map(r => r.right));
  if (L < b.left || R > hi) bs.scrollLeft += (L + R) / 2 - (b.left + hi) / 2;
}
function followView(){
  if (!loop.on || loop.idx < 0 || neckView() !== 'tones' || !loop.chords[loop.idx]) return null;
  const c = loop.chords[loop.idx], n = loop.chords.length, nx = n > 1 ? loop.chords[(loop.idx + 1) % n] : null, sc = scaleFor(c), L = state.layers[0];
  const area = loop.guide ? 'auto' : state.backing.area || 'auto';
  let win = AREAS[area] || null;
  if (!win && area === 'auto' && L.visible && L.pos && (L.kind === 'scale' || L.kind === 'chord')) { const F = focusFor(L); if (F) win = [F.lo, F.hi]; }
  return {c, nx, sc, win, pcs:scalePcs(sc), cur:new Map(chordTones(c).map(x => [x.pc, x.l])), next:loop.preview && nx ? new Map(guideTones(nx).map(x => [x.pc, x.l])) : new Map()};
}
function followDot(fv, pc){
  const col = l => byIv() ? ivCol(l) : 'var(--l0)', txt = (c, l) => state.labelMode === 'note' ? toneName(c, l) : pl(l);
  const now = fv.cur.get(pc), nx = fv.next.get(pc);
  const mk = (l, t, cls, c) => `<span class="dot sv s${degOf(l)}${l === '1' && cls !== 'ctx' ? ' root' : ''}${t.length >= 3 ? ' lg3' : ''} ${cls}" style="--c:${c}">${shapeSvg(degOf(l))}${t}</span>`;
  // next chord's guide tone: a dashed ring. On a note you are already on, the ring goes around it (it stays).
  if (nx != null && now == null) return `<span class="dot land" aria-label="next: ${txt(fv.nx, nx)}">${txt(fv.nx, nx)}</span>`;
  if (now != null) return mk(now, txt(fv.c, now), nx != null ? 'stay' : 'now', col(now));
  if (!fv.pcs.has(pc)) return '';
  const iv = INTERVALS[mod(pc - fv.c.root)];
  return mk(iv, state.labelMode === 'note' ? pn(noteName(pc)) : pl(iv), 'ctx', byIv() ? ivCol(iv) : 'var(--neutral)');
}
/* the loop moved on: redraw the neck and the strip, and move the highlights, without rebuilding the panel under your fingers */
function loopPaint(){
  renderBoard(); renderStrip(); loopReveal();
  document.querySelectorAll('#panel .loop-chords .lc').forEach((el, k) => el.classList.toggle('on', loop.on && k === loop.idx));
  document.querySelectorAll('#panel .lane .slot').forEach((el, k) => el.classList.toggle('on', loop.on && state.backing.source === 'lane' && k === loop.idx));
}

/* called from the metronome scheduler for every tick while the loop runs */
function loopTick(c, when){
  if (!loop.on || !loop.chords.length || !c.isBeat) return;
  const m = state.metro, b = state.backing, spb = 60 / m.bpm;
  if (c.bar < loop.bar0) return;
  const {k, pos, len} = loopSlot(c.bar - loop.bar0, c.beatNo), lens = {[k]:len};
  const v = loop.voices[k], chordStart = pos === 0;
  if (chordStart) {
    const delay = Math.max(0, (when - ac.currentTime + avLag()) * 1000);
    setTimeout(() => { if (!loop.on || !loop.chords[k]) return; loop.idx = k; loop.preview = false; if (neckView() === 'chord') loopShowChord(k); else loopPaint(); }, delay);
  }
  // the last beats of a chord show where the next one wants you
  if (loop.chords.length > 1 && pos === len - Math.max(1, Math.min(m.beats, Math.floor(len / 2)))) {
    const delay = Math.max(0, (when - ac.currentTime + avLag()) * 1000) + (chordStart ? 5 : 0);
    setTimeout(() => { if (loop.on && loop.idx === k && neckView() === 'tones') { loop.preview = true; loopPaint(); } }, delay);
  }
  const vol = 0.3 * b.vol;
  if (b.pattern === 'pad') { if (chordStart) padChord(v.midis, when, spb * lens[k]); }
  else if (b.pattern === 'quarters' || c.barStart || chordStart) {
    const accent = c.beatNo === 0 ? 1 : 0.7;
    v.midis.slice().sort((x, y) => x - y).forEach((mm, j) => pluckAt(mm, when + j * 0.018, vol * accent));
  }
  if (b.drums) {
    if (c.beatNo % 2 === 0) playDrum('kick', when); else playDrum('snare', when);
    playDrum('hat', when); playDrum('hat', when + spb / 2);
  }
}
function loopShowChord(k){
  const c = loop.chords[k], v = loop.voices[k], L = state.layers[0];
  L.kind = 'chord'; L.root = c.root; L.type = c.type; L.hidden = []; L.visible = true;
  if (v.pos) { L.pos = Object.assign({}, v.pos); if (L.anchor == null) L.anchor = v.anchor; }
  state.pinView = null; state.compare = null; state.tap = null;
  render();
}
function loopStart(countIn){
  const chords = backingChords();
  if (!chords.length) { toast(state.backing.source === 'pins' ? 'Pin some chords first: the loop plays your Pinboard in order.' : state.backing.source === 'lane' ? 'The Looper is empty. Add chords on the Pinboard tab.' : 'That progression has no chords.'); return; }
  loop.chords = chords; loop.voices = chords.map(voiceChord); loop.idx = -1; loop.preview = false; loop.guide = false; loop.on = true;
  if (!metro.on) { loop.bar0 = countIn ? 1 : 0; metroStart(); metro.loopOwned = true; }
  else loop.bar0 = Math.ceil(metro.tick / (state.metro.sub * state.metro.beats));
  render();
}
/* settings changed while the loop plays: swap in the new chords without stopping the beat */
function refreshLoop(){
  if (!loop.on || loop.guide) return;
  const chords = backingChords(); if (!chords.length) { loopStop(); return; }
  loop.chords = chords; loop.voices = chords.map(voiceChord);
  if (loop.idx >= chords.length) loop.idx = -1;
}
function loopStop(){ if (metro.on && metro.loopOwned) metroStop(); loop.on = false; loop.guide = false; loop.idx = -1; metro.loopOwned = false; render(); }

/* drone: sustained root (and optional 5th), slightly detuned for a living sound */
const drone = {on:false, nodes:[], gain:null};
function droneStart(){
  const a = getAudio(); if (!a) return; if (a.state !== 'running') a.resume().catch(() => {});
  droneStop(true);
  const d = state.drone, g = a.createGain(), lp = a.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1400; g.gain.setValueAtTime(0, a.currentTime); g.gain.linearRampToValueAtTime(d.vol * 0.5, a.currentTime + 0.6);
  lp.connect(g); g.connect(bus);
  const base = 36 + mod(d.root - 0);                       // C2..B2
  const notes = [base, base + 12].concat(d.fifth ? [base + 7, base + 19] : []);
  notes.forEach((m, k) => [-2, 2].forEach(cents => {      // a gentle chorus, centred on the exact pitch
    const o = a.createOscillator(), og = a.createGain();
    o.type = k % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = 440 * Math.pow(2, (m - 69 + cents / 100) / 12);
    og.gain.value = (m >= base + 12 ? 0.12 : 0.2) / notes.length; o.connect(og); og.connect(lp); o.start();
    drone.nodes.push(o);
  }));
  drone.gain = g; drone.on = true; requestWake();
}
function droneStop(quiet){
  if (drone.gain && ac) { const g = drone.gain, t = ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.3); }
  const old = drone.nodes; setTimeout(() => old.forEach(o => { try { o.stop(); } catch (e) {} }), 350);
  drone.nodes = []; drone.gain = null; drone.on = false;
  if (!quiet) releaseWake();
}
function droneVolume(){ if (drone.gain && ac) drone.gain.gain.setTargetAtTime(state.drone.vol * 0.5, ac.currentTime, 0.05); }

/* ================= composing: why a progression works, and where it could go next ================= */
state.compose = Object.assign({key:'auto', view:'', open:'home'}, state.compose || {});
let cpAt = null, cpUndo = null, cpTimers = [];
const cpCanUndo = () => !!cpUndo && cpUndo.now === JSON.stringify(state.lane);
const CP_NUM = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'], CP_LAB = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
/* what kind of chord it is, whatever its extensions */
function cpKind(type){
  const L = CHORDS[type].labels, h = x => L.includes(x);
  if (h('3')) return h('b7') ? 'dom' : h('#5') ? 'aug' : 'maj';
  if (h('b3')) return h('b5') ? (h('bb7') ? 'dim' : h('b7') ? 'hdim' : 'dim') : 'min';
  return h('b7') ? 'dom' : 'sus';
}
const keyId = k => k.root + (k.minor ? 'm' : 'M');
const keyTitle = k => `${pn(rootName(k.root, (k.minor ? SCALES.aeolian : SCALES.ionian).labels))} ${k.minor ? 'minor' : 'major'}`;
/* name a chord the way its key would spell it: A♭ in C minor, not G♯ */
function cpName(k, root, type){
  const kn = rootName(k.root, (k.minor ? SCALES.aeolian : SCALES.ionian).labels), n = spell(kn, CP_LAB[mod(root - k.root)]);
  return pn(/bb|##/.test(n) || ['Cb', 'Fb', 'E#', 'B#'].includes(n) ? rootName(root, CHORDS[type].labels) : n) + CHORDS[type].sym;
}
function cpNum(iv, type, kind){
  const sym = CHORDS[type].sym, min = kind === 'min' || kind === 'hdim' || kind === 'dim', n = min ? CP_NUM[iv].toLowerCase() : CP_NUM[iv];
  return n + (kind === 'hdim' ? 'ø' + (sym.replace(/^m/, '').replace('♭5', '')) : kind === 'dim' ? '°' + sym.replace(/^dim/, '') : min ? sym.replace(/^m(?!aj)/, '') : sym);
}
const CP_DIA = {M:{0:'maj', 2:'min', 4:'min', 5:'maj', 7:'dom', 9:'min', 11:'hdim'}, m:{0:'min', 2:'hdim', 3:'maj', 5:'min', 7:'min', 8:'maj', 10:'dom'}};
const CP_FN = {M:{0:'T', 2:'S', 4:'T', 5:'S', 7:'D', 9:'T', 11:'D'}, m:{0:'T', 2:'S', 3:'T', 5:'S', 7:'D', 8:'S', 10:'D', 11:'D'}};
function cpDiatonic(iv, type, kind, minor){
  const d = CP_DIA[minor ? 'm' : 'M'][iv]; if (!d) return false;
  const L = CHORDS[type].labels, maj7 = L.includes('7');
  if (kind === 'sus') return true;
  if (d === 'dom') return kind === 'dom' || (kind === 'maj' && !maj7);
  if (d === 'hdim') return kind === 'hdim' || (kind === 'dim' && !L.includes('bb7'));
  return kind === d;
}
const cpOrd = iv => CP_NUM[iv];
/* one chord in one key, with its neighbours: what it is called, what it does, and how far from home that is */
function cpLabel(c, key, prev, next, blues){
  const iv = mod(c.root - key.root), kind = cpKind(c.type), mk = key.minor ? 'm' : 'M', num = cpNum(iv, c.type, kind), FN = CP_FN[mk], L = CHORDS[c.type].labels;
  const nIv = next ? mod(next.root - key.root) : null, nName = next ? next.name : '', toNext = next ? mod(next.root - c.root) : null, nKind = next ? cpKind(next.type) : null;
  const R = (fn, k, cost, why, n) => ({iv, kind, num:n || num, fn, cls:k, cost, why});
  const home = key.minor ? 'i' : 'I', dia = CP_DIA[mk];
  if (kind === 'dom' && blues && (iv === 0 || iv === 5)) return R(iv ? 'S' : 'T', 'blues', .1, iv ? 'The blues IV: a ♭7 where the key wouldn’t have one, so it grooves rather than pulls.' : 'Home with a blues ♭7: it rests and pulls at once.');
  if (cpDiatonic(iv, c.type, kind, key.minor) && !(key.minor && iv === 10 && kind === 'dom' && nIv === 3)) {
    let why;
    if (iv === 0) why = prev && mod(prev.root - key.root) === 7 ? 'Home. The V before it makes this the arrival.' : 'Home.';
    else if (FN[iv] === 'D' && nIv === 0) why = iv === 7 && kind === 'min' ? 'A minor v: it falls home gently, with no leading note.' : iv === 10 ? 'Walks up a whole step into home. Softer than a V.' : 'The main pull home: its 3rd is the leading note, and its root drops a 5th.';
    else if (iv === 7 && nIv != null && kind !== 'min' && FN[nIv] !== 'D') why = nIv === (key.minor ? 8 : 9) ? `Deceptive: you expect home and get ${nName}.` : `Sets up home, then steps away to ${nName}.`;
    else if (FN[iv] === 'D') why = 'Wants to go home.';
    else if (FN[iv] === 'S' && nIv === 0) why = iv === 5 ? `${key.minor ? 'iv' : 'IV'} to ${home}, the “amen” move: home without the pull of a V.` : 'Slides home without a V.';
    else if (FN[iv] === 'S') why = nIv === 7 ? 'Sets up the V.' : 'Leaves home without much pull.';
    else why = `A softer home: it shares two notes with ${home}.`;
    return R(FN[iv], 'key', 0, why);
  }
  // V in minor, borrowed from the harmonic minor
  if (key.minor && iv === 7 && (kind === 'dom' || kind === 'maj' || kind === 'aug')) return R('D', 'key', 0, nIv === 0 ? 'The V of harmonic minor: its raised 3rd is the note that pulls home.' : 'The V of harmonic minor. Wants to go home.');
  if (iv === 7 && (kind === 'dom' || kind === 'sus' || kind === 'aug')) return R('D', 'key', 0, 'V with its pull held or sharpened.');
  if (kind === 'dim' && iv === 11) return R('D', 'key', .1, 'Built on the leading note: a V7♭9 without its root.');
  // dominants of something else
  const tgt = mod(iv + 5), tOk = dia[tgt] && tgt !== 0 || tgt === 7;
  if ((kind === 'dom' || (kind === 'maj' && next && toNext === 5 && !L.includes('7'))) && iv === 10 && nIv === 0) return R('D', 'backdoor', .4, 'The backdoor: ♭VII7 slides up a whole step into home. It borrows from the parallel minor.');
  if (kind === 'dom' && next && toNext === 11 && (nIv === 0 || dia[nIv])) return R('D', 'sub', .4, `Tritone sub: it stands in for the V of ${nName} and shares that chord’s 3rd and 7th. The bass slides down a half step.`, nIv === 0 ? 'subV' : `subV/${cpOrd(nIv)}`);
  if (key.minor && kind === 'dom' && iv === 5 && toNext !== 5) return R('S', 'modal', .3, 'The Dorian IV: a bright major 6th in a minor key.');
  if (!key.minor && kind === 'dom' && iv === 10 && toNext !== 5) return R('D', 'backdoor', .6, 'The backdoor dominant. It usually slides up to home.');
  if ((kind === 'dom' || kind === 'aug' || (kind === 'maj' && toNext === 5 && !L.includes('7'))) && tOk) {
    const res = toNext === 5, tn = res ? nName : cpOrd(tgt);
    return R('D', 'second', res ? .4 : kind === 'dom' ? .7 : 1.1, res ? `A borrowed V: it treats ${tn} as home for a moment, which makes ${tn} feel earned.` : `The V of ${tn}, but it doesn’t go there${next ? `: ${nName} is the surprise` : ''}.`, `V/${(dia[tgt] === 'min' || dia[tgt] === 'hdim') ? cpOrd(tgt).toLowerCase() : cpOrd(tgt)}`);
  }
  if (!key.minor && iv === 5 && kind === 'min' && nIv === 10 && nKind === 'dom') return R('S', 'borrow', .4, 'The minor iv that opens the backdoor: iv to ♭VII7 to home, all borrowed from the parallel minor.');
  if ((kind === 'min' || kind === 'hdim') && next && toNext === 5 && nKind === 'dom' && nIv !== 7) return R('S', 'relii', .5, `The ii that sets up ${nName}: together they point at ${pn(noteName(next.root + 5))}.`, `ii/${cpOrd(mod(nIv + 5))}`);
  if (kind === 'dim' && next && toNext === 1) return R('D', 'passdim', .4, `A passing diminished: it leads up a half step into ${nName}, like that chord’s V7♭9.`);
  if (kind === 'dim' && next && toNext === 11) return R('S', 'passdim', .5, `A passing diminished on the way down to ${nName}.`);
  if (kind === 'dim' && next && toNext === 0) return R('S', 'passdim', .5, `A diminished on the same root: it leans into ${nName} and lets go.`);
  // borrowed
  if (!key.minor) {
    const B = {'5min':['S', 'The minor iv, borrowed from the parallel minor. Its ♭6 falls a half step to the 5.'], '8maj':['S', '♭VI from the parallel minor: dark and wide.'], '3maj':['T', '♭III from the parallel minor: a rock color.'], '10maj':['S', '♭VII, the Mixolydian color: lift with no leading note.'], '0min':['T', 'Home turned minor.'], '7min':['S', 'A minor v: it takes away the pull, Mixolydian style.'], '2hdim':['S', 'iiø from the parallel minor: a darker way to set up V.'], '1maj':['S', '♭II, the Phrygian or Neapolitan color: a half step above home.'], '2maj':['S', 'The Lydian II: its ♯4 lifts the key.'], '2dom':['S', 'The Lydian II: its ♯4 lifts the key.']};
    const b = B[iv + kind]; if (b) return R(b[0], 'borrow', kind === 'maj' && (iv === 8 || iv === 10) ? .5 : .7, b[1]);
  } else {
    const B = {'5maj':['S', 'The Dorian IV: a bright major 6th in a minor key.'], '1maj':['S', '♭II, the Phrygian or Neapolitan color: a half step above home.'], '0maj':['T', 'The Picardy home: minor turns major.'], '2min':['S', 'The Dorian ii: the 6th is raised.'], '9hdim':['S', 'The Dorian viø.'], '3aug':['T', '♭III+ from harmonic minor: home’s leading note is inside it.'], '8dom':['S', '♭VI7: it leans down a half step to V.']};
    const b = B[iv + kind]; if (b) return R(b[0], 'borrow', iv === 0 ? .9 : .6, b[1]);
  }
  if (prev && prev.type === c.type && prev.root !== c.root) return R('S', 'parallel', 1.3, `The same chord shape as ${prev.name}, moved. It works by sound, not by key.`);
  if (prev && (kind === 'maj' || kind === 'min' || kind === 'dom') && [3, 4, 8, 9].includes(mod(c.root - prev.root))) { const com = cpCommon(prev, c); return R('S', 'mediant', 1.3, `A chromatic third from ${prev.name}${com.length ? `: ${com.join(' and ')} stay${com.length > 1 ? '' : 's'} put while everything else moves` : ''}.`); }
  if (iv === 0 && kind === 'dom') return R('T', 'second', .9, 'Home with a ♭7: it leans toward IV.');
  if (iv === 0 && (kind === 'aug' || kind === 'maj')) return R('T', 'borrow', .6, 'Home with a changed color.');
  return R('S', 'out', 2, 'Outside the key. The ear follows the smooth notes, or the surprise.');
}
function cpCommon(a, b){ const B = new Set(chordTones(b).map(x => x.pc)); return chordTones(a).filter(x => B.has(x.pc)).map(x => toneName(a, x.l)); }
const CP_KEYS = Array.from({length:24}, (_, i) => ({root:i % 12, minor:i >= 12}));
const cpBlues = (list, key) => { const has = iv => list.some(c => mod(c.root - key.root) === iv && cpKind(c.type) === 'dom'); return has(0) && has(5); };
/* the key at every chord: the cheapest path through the 24 keys, where changing key has to pay for itself */
function cpKeys(list, fixed){
  if (fixed) return list.map(() => fixed);
  const n = list.length, SW = 3, cost = CP_KEYS.map(key => { const bl = cpBlues(list, key); return list.map((c, i) => {
    const x = cpLabel(c, key, list[i - 1], list[i + 1], bl), tonic = x.iv === 0 && (x.cls === 'key' || x.cls === 'blues');
    let v = x.cost; if (tonic) { v -= .15; if (i === 0) v -= .7; if (i === n - 1) v -= .5; if (i && mod(list[i - 1].root - key.root) === 7 && ['dom', 'maj'].includes(cpKind(list[i - 1].type))) v -= .25; }
    return v; }); });
  let best = cost.map(c => c[0]); const back = [];
  for (let i = 1; i < n; i++) {
    const mk = best.indexOf(Math.min(...best)), b = [];
    best = best.map((v, k) => { const sw = best[mk] + SW; if (v <= sw) { b[k] = k; return v + cost[k][i]; } b[k] = mk; return sw + cost[k][i]; });
    back.push(b);
  }
  let k = best.indexOf(Math.min(...best)); const out = [k];
  for (let i = n - 2; i >= 0; i--) { k = back[i][k]; out.unshift(k); }
  return out.map(i => CP_KEYS[i]);
}
function cpFixed(){ const m = /^(\d+)([Mm])$/.exec(state.compose.key); return m && +m[1] < 12 ? {root:+m[1], minor:m[2] === 'm'} : null; }
function cpTension(x, c){
  const base = {T:x.iv === 0 ? .08 : .25, S:.42, D:.72}[x.fn], add = {key:0, blues:.1, second:.12, sub:.15, backdoor:.02, relii:.1, borrow:.14, modal:.1, passdim:.12, parallel:.2, mediant:.2, out:.35}[x.cls] || 0;
  return Math.min(1, base + add + CHORDS[c.type].labels.filter(l => ['b9', '#9', 'b13', '#5', '#11', 'b5'].includes(l)).length * .05);
}
function cpAnalyze(list, fixed){
  const keys = cpKeys(list, fixed);
  const rows = list.map((c, i) => { const key = keys[i], bl = cpBlues(list, key), x = cpLabel(c, key, list[i - 1], list[i + 1] || null, bl); return Object.assign(x, {key, name:c.name, bars:c.bars || 1, tension:cpTension(x, c), moved:i > 0 && keyId(keys[i - 1]) !== keyId(key)}); });
  return {keys, rows, notes:cpNotes(list, rows)};
}
function cpNotes(list, rows){
  const n = rows.length, out = [], last = rows[n - 1], first = rows[0];
  const areas = []; rows.forEach((r, i) => { if (!i || r.moved) areas.push({t:keyTitle(r.key), at:i}); });
  if (areas.length > 1) out.push(`Changes key: starts in ${areas[0].t}, then ${areas.slice(1).map(a => `${a.t} at chord ${a.at + 1} (${rows[a.at].name})`).join(', ')}.`);
  if (n < 2) return out;
  const off = rows.filter(r => r.cls !== 'key' && r.cls !== 'blues');
  out.push(off.length ? `${n - off.length} of ${n} chords are plain in the key. The color comes from ${[...new Set(off.map(r => r.name))].slice(0, 4).join(', ')}.` : `Every chord is in the key. Nothing here surprises, so melody and rhythm carry the interest.`);
  const tb = rows.filter(r => r.fn === 'T').reduce((a, r) => a + r.bars, 0), all = rows.reduce((a, r) => a + r.bars, 0);
  if (tb / all >= .6 && n > 2) out.push(`Home-type chords take up ${Math.round(tb / all * 100)}% of the time. Spending longer away would make coming back mean more.`);
  else if (!rows.some(r => r.iv === 0)) out.push('It never lands on home, which keeps it floating.');
  if (last.iv === 0) out.push(first.iv === 0 ? 'It starts and ends at home: closed. Good for an ending, gentle as a loop.' : 'It ends at home: closed.');
  else if (last.fn === 'D') out.push(`It ends on ${last.name}, which pulls back to the top: a natural loop.`);
  else out.push(`It ends on ${last.name}, unresolved without a strong pull: open, good before a new section.`);
  const mv = []; for (let i = 1; i < n; i++) { const d = mod(list[i].root - list[i - 1].root); mv.push(d === 5 || d === 7 ? 'f' : [1, 2, 10, 11].includes(d) ? 's' : d === 0 ? '0' : d === 6 ? 't' : 'h'); }
  const top = ['f', 's', 'h'].map(k => [k, mv.filter(x => x === k).length]).sort((a, b) => b[1] - a[1])[0];
  if (mv.length >= 3 && top[1] / mv.length >= .7) out.push({f:'The bass moves almost only in 4ths and 5ths: strong and forward. A step or a third would stand out.', s:'The bass moves almost only by step: smooth. A leap of a 4th would feel like an event.', h:'The roots move almost only in thirds: dreamy, with weak pull. A 4th or 5th would give it direction.'}[top[0]]);
  if (n >= 4 && rows.every(r => r.bars === rows[0].bars)) out.push(`Every chord lasts ${barsLabel(rows[0].bars)}. Changing that is the cheapest way to make contrast.`);
  const pk = rows.reduce((a, r, i) => r.tension > rows[a].tension ? i : a, 0);
  if (rows[pk].tension >= .6) out.push(`The tension peaks on chord ${pk + 1} (${rows[pk].name})${pk === n - 1 ? ', right at the end' : pk < n / 3 ? ', early' : ''}.`);
  return out;
}
/* ---- where can I go: chords that could come after one of yours, sorted by what they do ---- */
const CP_GROUPS = {home:['Go home', 'Resolve it'], on:['Carry on', 'Stay in the key'], tense:['Build tension', 'Make it want something'], dark:['Darken', 'Take light away'], lift:['Lift', 'Let light in'], surprise:['Surprise', 'Break the pattern'], key:['Change key', 'Move house']};
const CP_T = {maj:['maj', 'maj7', 'maj9'], min:['min', 'm7', 'm9'], mi:['min', 'm7', 'm7'], V:['maj', '7', '13'], dom:['7', '7', '9'], domb:['7', '7b9', '7b9b13'], alt:['7s5', '7alt', '7alt'], hdim:['dim', 'm7b5', 'm7b5'], dim:['dim7', 'dim7', 'dim7'], iv:['min', 'm6', 'm6'], sub:['7', '7', '9s11'], bd:['7', '9', '13'], bVII:['maj', 'maj', 'add9'], sus:['7sus4', '7sus4', '9sus4'], lyd:['maj', '7', '13'], pic:['maj', 'maj7', '69'], nea:['maj', 'maj7', 'M7s11'], mM:['min', 'mM7', 'mM9'], DIV:['maj', '7', '13']};
function cpStyle(list){ const lv = list.map(c => { const L = CHORDS[c.type].labels; return L.some(l => ['9', '11', '13', 'b9', '#9', '#11', 'b13'].includes(l)) ? 2 : L.some(l => ['b7', '7', 'bb7', '6'].includes(l)) ? 1 : 0; }); const m = lv.reduce((a, x) => a + x, 0) / (lv.length || 1); return m >= 1.3 ? 2 : m >= .5 ? 1 : 0; }
function cpOptions(list, at, fixed){
  const keys = cpKeys(list, fixed), key = keys[at], cur = list[at], next = list[at + 1] || null, st = cpStyle(list), c = mod(cur.root - key.root), ck = cpKind(cur.type), out = [];
  const mk = (iv, t, k) => { k = k || key; const root = mod(k.root + iv), type = CP_T[t] ? CP_T[t][st] : t; return {root, type, name:cpName(k, root, type)}; };
  const add = (g, chords, title, why) => {
    chords = chords.slice(); while (chords.length && chords[0].root === cur.root && (chords[0].type === cur.type || (cpKind(chords[0].type) === ck && chords.length > 1))) chords.shift();
    if (!chords.length || (next && chords.length === 1 && chords[0].root === next.root && chords[0].type === next.type)) return;
    const id = chords.map(x => x.root + x.type).join('>'); if (out.some(o => o.id === id && o.g === g)) return;
    out.push({g, id, chords, title, why});
  };
  const M = !key.minor, H = M ? 'maj' : 'min', homeN = cpName(key, key.root, 'maj');
  // go home
  if (M) {
    add('home', [mk(7, 'V'), mk(0, 'maj')], 'V – I', 'The strongest way home: the leading note pulls up while the root drops a 5th.');
    add('home', [mk(5, 'iv'), mk(0, 'maj')], 'iv – I', 'Minor plagal: the ♭6 falls a half step to the 5. Warm, a little sad.');
    add('home', [mk(10, 'bd'), mk(0, 'maj')], '♭VII7 – I', 'The backdoor: up a whole step into home, softer than V.');
    add('home', [mk(1, 'sub'), mk(0, 'maj')], 'subV – I', 'Tritone sub: V’s 3rd and 7th over a bass that slides down a half step.');
    add('home', [mk(5, 'maj'), mk(0, 'maj')], 'IV – I', 'The “amen”: home with no pull.');
  } else {
    add('home', [mk(7, 'domb'), mk(0, 'min')], 'V – i', 'Harmonic minor’s V: the raised leading note does the pulling.');
    add('home', [mk(10, 'bVII'), mk(0, 'min')], '♭VII – i', 'Up a whole step: modal, no leading note.');
    add('home', [mk(5, 'mi'), mk(0, 'min')], 'iv – i', 'Plagal: home without a V.');
    add('home', [mk(1, 'sub'), mk(0, 'min')], 'subV – i', 'Tritone sub: the bass slides down a half step into home.');
    add('home', [mk(2, 'hdim'), mk(7, 'domb'), mk(0, 'min')], 'iiø – V – i', 'The full minor cadence.');
  }
  // carry on
  const dia = M ? [[2, 'min'], [4, 'mi'], [5, 'maj'], [7, 'V'], [9, 'min']] : [[3, 'maj'], [5, 'min'], [7, 'mi'], [8, 'maj'], [10, 'bVII']], W = {5:4, 2:3, 1:3, 8:2.9, 9:3.1, 10:2.2, 11:2.1, 7:2.5, 3:1.5, 4:1.6, 6:1};
  const MOVE = d => d === 5 ? 'Root up a 4th: the strongest step forward.' : d === 7 ? 'Root up a 5th: opens out instead of pulling.' : d === 1 || d === 2 ? 'Root up a step: everything moves.' : d === 10 || d === 11 ? 'Root down a step: relaxes.' : d === 8 || d === 9 ? 'Root down a third: keeps two notes and changes the mood.' : d === 3 || d === 4 ? 'Root up a third: keeps two notes, gentle.' : 'A tritone away: far, but still in the key.';
  dia.filter(([iv]) => iv !== c).sort((a, b) => W[mod(b[0] - c)] - W[mod(a[0] - c)]).slice(0, 4).forEach(([iv, t]) => { const x = mk(iv, t), k = cpKind(x.type); add('on', [x], cpNum(iv, k === 'dom' ? 'maj' : k === 'min' ? 'min' : 'maj', k), MOVE(mod(iv - c))); });
  // tension
  add('tense', [mk(7, 'sus')], 'V sus', 'Dominant with the 3rd held back: pull you can stretch for bars.');
  add('tense', [mk(7, 'alt')], 'V altered', 'Every tension on: ♯9 and ♭13 lean hard toward home.');
  (M ? [[2, 'dom', 7, 'V'], [4, 'domb', 9, 'vi'], [9, 'domb', 2, 'ii'], [0, 'dom', 5, 'IV']] : [[0, 'domb', 5, 'iv'], [10, 'dom', 3, '♭III'], [5, 'dom', 10, '♭VII'], [2, 'dom', 7, 'V']])
    .forEach(([iv, t, to, nm]) => { const tc2 = mk(to, M ? {7:'V', 9:'min', 2:'min', 5:'maj'}[to] : {5:'min', 3:'maj', 10:'bVII', 7:'domb'}[to]); add('tense', [mk(iv, t), tc2], `V/${nm} – ${nm}`, `A V borrowed from ${tc2.name}: makes ${tc2.name} feel earned.`); });
  add('tense', [mk(11, 'dim')], 'vii°7', 'All tension, no root: it can slip home, or anywhere a half step up from its notes.');
  { const up = dia.find(([iv]) => iv === mod(c + 2)); if (up && ck !== 'dim') add('tense', [mk(mod(c + 1), 'dim'), mk(up[0], up[1])], 'Passing °7', 'Fills the whole step with a half-step climb in the bass.'); }
  // dark and light
  if (M) {
    add('dark', [mk(5, 'iv')], 'iv', 'Borrowed from the parallel minor. One note darker than IV.');
    add('dark', [mk(8, 'maj')], '♭VI', 'Wide and dark. It leads on to ♭VII or V.');
    add('dark', [mk(1, 'nea')], '♭II', 'Phrygian weight, a half step above home.');
    add('dark', [mk(2, 'hdim'), mk(7, 'domb')], 'iiø – V', 'Sets up home as if it were minor. Landing on major afterwards is the payoff.');
    add('dark', [mk(0, 'min')], 'i', 'Home itself turns minor.');
    add('dark', [mk(7, 'mi')], 'v', 'Takes the leading note away: the pull goes slack.');
    add('lift', [mk(5, 'maj')], 'IV', 'Opens up: the widest chord in the key.');
    add('lift', [mk(2, 'lyd')], 'II', 'The Lydian ♯4: brighter than the key.');
    add('lift', [mk(10, 'bVII'), mk(5, 'maj')], '♭VII – IV', 'Double plagal, the rock lift.');
    add('lift', [mk(8, 'bVII'), mk(10, 'bVII'), mk(0, 'maj')], '♭VI – ♭VII – I', 'Climbs by whole steps into home: the big finish.');
    add('lift', [mk(4, 'bVII')], 'III', 'A major chord where the ear expects minor.');
  } else {
    add('dark', [mk(1, 'nea')], '♭II', 'Phrygian weight, a half step above home.');
    add('dark', [mk(2, 'hdim')], 'iiø', 'Minor with a ♭5: uneasy, and it sets up V.');
    add('dark', [mk(0, 'mM')], 'i(maj7)', 'Home with a leading note inside: film-noir dark.');
    add('dark', [mk(7, 'mi')], 'v', 'No leading note: bleak and modal.');
    add('dark', [mk(8, 'maj')], '♭VI', 'Heavy and wide.');
    add('lift', [mk(5, 'DIV')], 'IV', 'The Dorian IV: a raised 6th lets the light in.');
    add('lift', [mk(3, 'maj')], '♭III', 'The relative major: same notes, sunnier center.');
    add('lift', [mk(8, 'bVII'), mk(10, 'bVII'), mk(0, 'pic')], '♭VI – ♭VII – I', 'Climbs by whole steps into a major home: the big finish.');
    add('lift', [mk(7, 'domb'), mk(0, 'pic')], 'V – I', 'Picardy: the cadence promises minor and lands on major.');
  }
  // surprise
  const same = d => { const root = mod(cur.root + d); return {root, type:cur.type, name:cpName(key, root, cur.type)}; };
  if (c === 7 && (ck === 'dom' || ck === 'maj')) { if (M) { add('surprise', [mk(9, 'min')], 'V – vi', 'Deceptive: they expect home.'); add('surprise', [mk(8, 'maj')], 'V – ♭VI', 'A bigger dodge, from the parallel minor.'); } else add('surprise', [mk(8, 'maj')], 'V – ♭VI', 'Deceptive: they expect home.'); }
  add('surprise', [same(3)], 'Same chord, up a minor third', 'Parallel: one shape moved. The ear accepts it because the sound stays constant.');
  add('surprise', [same(8)], 'Same chord, down a major third', 'Parallel, Coltrane distance.');
  add('surprise', [same(1), same(0)], 'Side-slip', 'Up a half step and back: tension with no theory needed.');
  { const a = ck === 'min' ? mk(mod(c + 8), 'min') : mk(mod(c + 4), 'maj'); if (cpKind(a.type) !== ck || a.type !== cur.type) add('surprise', [a], 'Chromatic third', 'A third away in the same color: one note stays, the rest shift.'); }
  add('surprise', [mk(mod(c + 6), 'nea')], 'A tritone away', 'As far as you can go. Works best held for a while.');
  // change key
  const T = M ? [[9, 1], [5, 0], [7, 0], [0, 1], [1, 0], [2, 0], [3, 0], [8, 0]] : [[3, 0], [0, 0], [5, 1], [7, 1], [1, 1], [2, 1], [8, 0]];
  T.map(([d, m]) => { const k = {root:mod(key.root + d), minor:!!m}, civ = mod(cur.root - k.root), piv = cpDiatonic(civ, cur.type, ck, k.minor);
    return {k, piv, ch:k.minor ? [mk(2, 'hdim', k), mk(7, 'domb', k), mk(0, 'min', k)] : [mk(2, 'min', k), mk(7, 'dom', k), mk(0, 'maj', k)], why:piv ? `${cur.name} is already ${cpNum(civ, cur.type, ck)} of ${keyTitle(k)}, so the door is open.` : d === 1 || d === 2 ? 'Straight up: the classic last-chorus lift.' : d === 0 ? 'Same home note, other mood.' : 'No shared door: the ii – V announces it.'}; })
    .sort((a, b) => b.piv - a.piv).slice(0, 6).forEach(o => add('key', o.ch, `To ${keyTitle(o.k)}`, o.why));
  return {key, options:out};
}
function cpPlay(chords){
  cpTimers.forEach(clearTimeout); cpTimers = [];
  const a = getAudio(); if (!a) return; if (a.state !== 'running') a.resume().catch(() => {});
  if (loop.on) loopStop();
  const step = Math.max(700, Math.min(1300, 60000 / state.metro.bpm * 2));
  chords.forEach((c, k) => cpTimers.push(setTimeout(() => strumMidis(voiceChord(c).midis, .03, true), k * step)));
}
const cpLane = () => state.lane.map(it => ({root:it.root, type:it.type, name:it.name, bars:it.bars || 1, shape:it.shape && (it.tuning || 'std') === state.tuning ? it.shape : null}));
const cpPos = n => cpAt == null || cpAt >= n ? n - 1 : cpAt;
function composeHtml(){
  const list = cpLane(), S = state.compose, fixed = cpFixed();
  if (!list.length) return `<div class="card compose"${cpCanUndo() || state.tips ? '' : ' hidden'}><b>Compose</b><span class="info">Put a chord in the Looper and this shows why your progression works and where it could go next.</span>${cpCanUndo() ? '<div class="row"><button type="button" class="btn" data-act="cpundo">↶ Undo</button></div>' : ''}</div>`;
  const A = cpAnalyze(list, fixed), at = cpPos(list.length);
  const keySel = `<select class="sel" id="cpKey" data-act="cpkey" aria-label="Key"><option value="auto"${fixed ? '' : ' selected'}>Auto: ${keyTitle(A.keys[at])}</option>${CP_KEYS.map(k => `<option value="${keyId(k)}"${fixed && keyId(fixed) === keyId(k) ? ' selected' : ''}>${keyTitle(k)}</option>`).join('')}</select>`;
  let body = '';
  if (S.view === 'why') {
    body = `<div class="cpnotes">${A.notes.map(x => `<p>${esc(x)}</p>`).join('')}</div>
      <div class="lrows">${A.rows.map((r, i) => `${r.moved || (!i && A.rows.some(z => z.moved)) ? `<span class="rl">${keyTitle(r.key)}</span>` : ''}<button type="button" class="lrow cprow" data-act="cphear" data-k="${i}"><span class="it"><b>${i + 1}. ${esc(r.name)} <span class="cpnum">${r.num}</span></b><small>${esc(r.why)}</small>${list[i + 1] ? `<small class="cplead">→ ${esc(list[i + 1].name)}: ${esc(leadText(list[i], list[i + 1]))}</small>` : ''}</span><span class="lval">${{T:'home', S:'away', D:'pull'}[r.fn]}</span></button>`).join('')}</div>
      <span class="opt-note tip">Tap a chord to hear it move to the next one. The bar in each Looper chord shows tension: longer pulls harder.</span>`;
  } else if (S.view) {
    const O = cpOptions(list, at, fixed), g = CP_GROUPS[S.open] ? S.open : 'home', nx = list[at + 1];
    const rows = O.options.filter(o => o.g === g).map(o => `<div class="lrow cpopt"><button type="button" class="cpplay" data-act="cpplay" data-v="${o.id}" aria-label="Hear ${esc(o.chords.map(x => x.name).join(' '))}"><span class="it"><b>▶ ${o.chords.map(x => esc(x.name)).join(' → ')}</b><small><b>${esc(o.title)}</b> · ${esc(o.why)}</small><small class="cplead">${esc(leadText(list[at], o.chords[0]))}</small></span></button><button type="button" class="ib" data-act="cpadd" data-v="${o.id}" aria-label="Add after ${esc(list[at].name)}">＋</button></div>`).join('');
    body = `<div class="row"><span>After <b>${at + 1}. ${esc(list[at].name)}</b>${nx ? `, before ${esc(nx.name)}` : ''}</span>${cpCanUndo() ? '<button type="button" class="btn" data-act="cpundo">↶ Undo</button>' : ''}</div>
      <div class="row cpgs">${Object.entries(CP_GROUPS).map(([k, [t]]) => `<button type="button" class="chip${g === k ? ' sel' : ''}" data-act="cpgroup" data-v="${k}" aria-pressed="${g === k}">${t}</button>`).join('')}</div>
      <div class="lrows">${rows || '<span class="info">Nothing new here from this chord. Try another group.</span>'}</div>
      <span class="opt-note tip">Tap an idea to hear it after your chord${nx ? ', then on into the next one' : ''}. ＋ puts it in the Looper. Tap another chord in the Looper to branch from there.</span>`;
  }
  return `<div class="card compose"><div class="row" style="justify-content:space-between"><div class="seg"><button type="button" data-act="cpview" data-v="next" aria-pressed="${S.view === 'next'}">Where can I go?</button><button type="button" data-act="cpview" data-v="why" aria-pressed="${S.view === 'why'}">Why does this work?</button></div>${S.view ? keySel : ''}</div>${body}</div>`;
}
function handleCompose(act, b){
  const v = b.dataset.v, k = +b.dataset.k, list = cpLane(), opt = () => cpOptions(list, cpPos(list.length), cpFixed()).options.find(o => o.id === v);
  switch (act) {
    case 'cpview': state.compose.view = state.compose.view === v ? '' : v; break;
    case 'cpgroup': state.compose.open = v; break;

    case 'cphear': cpPlay(list.slice(k, k + 2)); return true;
    case 'cpplay': { const o = opt(), at = cpPos(list.length); if (o) cpPlay([list[at], ...o.chords, ...(list[at + 1] ? [list[at + 1]] : [])]); return true; }
    case 'cpadd': { const o = opt(), at = cpPos(list.length); if (!o) return true; const was = clone(state.lane), n = laneAdd(o.chords, at + 1); if (n) { cpUndo = {was, now:JSON.stringify(state.lane)}; cpAt = at + n; toast(`Added ${o.chords.slice(0, n).map(x => x.name).join(' → ')}`); } break; }
    case 'cpundo': if (cpCanUndo()) { state.lane = cpUndo.was; cpUndo = null; cpAt = null; if (!state.lane.length && loop.on && state.backing.source === 'lane') loopStop(); else refreshLoop(); } break;
    default: return false;
  }
  render(); return true;
}

/* ================= practice log (stored in this browser) ================= */
const LOGKEY = 'fretboard-atlas-log-v1';
let practiceLog = [];
try { practiceLog = JSON.parse(localStorage.getItem(LOGKEY)) || []; if (!Array.isArray(practiceLog)) practiceLog = []; } catch (e) { practiceLog = []; }
function saveLog(){ syncDirty(); try { localStorage.setItem(LOGKEY, JSON.stringify(practiceLog.slice(-3000))); } catch (e) {} }
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function itemKey(it){
  if (it.kind === 'text') return 'text|' + it.text.toLowerCase();
  if (it.kind === 'quiz') return 'quiz|' + it.quiz;
  const p = it.pos ? (it.kind === 'scale' ? `|f${it.pos.f}${it.pos.style === 'nps' ? 'n' : 'b'}` : `|s${it.pos.s}f${it.pos.f}`) : '';
  return `${it.kind}|${it.root}|${it.type}${p}`;
}
function logEntry(e){
  practiceLog.push(Object.assign({id:Date.now() + Math.random(), ts:Date.now()}, e));
  saveLog();
}
function logTitleFor(it){ return it.kind === 'text' ? it.text : itemTitle(it) + (it.pos ? ' · ' + itemSub(it).split(' · ')[0] : ''); }
let logArmed = false, logTimer = null, logShowAll = false;
function logStats(){
  const now = Date.now(), byDay = {};
  practiceLog.forEach(e => { const k = dayKey(e.ts); byDay[k] = (byDay[k] || 0) + (e.ms || 0); });
  const days = []; for (let i = 13; i >= 0; i--) { const t = now - i * 86400000; days.push({k:dayKey(t), d:new Date(t), ms:byDay[dayKey(t)] || 0}); }
  const week = days.slice(-7).reduce((a, x) => a + x.ms, 0), total = practiceLog.reduce((a, e) => a + (e.ms || 0), 0);
  let streak = 0; for (let i = 0; ; i++) { const k = dayKey(now - i * 86400000); if (byDay[k]) streak++; else if (i === 0) continue; else break; if (i > 3650) break; }
  // per exercise
  const ex = {};
  practiceLog.forEach(e => {
    const x = ex[e.key] || (ex[e.key] = {key:e.key, title:e.title, n:0, ms:0, first:null, best:null, bestQuiz:null, last:0});
    x.n++; x.ms += e.ms || 0; x.last = Math.max(x.last, e.ts); x.title = e.title;
    const t = e.clean || e.bpm; if (t) { if (x.first == null) x.first = t; x.best = Math.max(x.best || 0, t); }
    if (e.quiz) x.bestQuiz = Math.max(x.bestQuiz || 0, e.quiz.acc);
  });
  return {days, week, total, streak, exercises:Object.values(ex).sort((a, b) => b.last - a.last)};
}
const fmtMin = ms => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const ago = ts => { const d = Math.floor((Date.now() - ts) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };

/* ================= spaced review: everything practiced comes back, sooner if it was tough, later if it was easy ================= */
const REVKEY = 'fretboard-atlas-review-v1', REV_DAYS = [1, 2, 4, 8, 16, 32, 64], REV_KNOWN = 4;
let review = {seeded:false, items:{}};
try { const r = JSON.parse(localStorage.getItem(REVKEY)); if (r && r.items && typeof r.items === 'object' && !Array.isArray(r.items)) review = {seeded:!!r.seeded, items:r.items}; } catch (e) {}
function saveReview(){ syncDirty(); try { localStorage.setItem(REVKEY, JSON.stringify(review)); } catch (e) {} }
const dayStart = (ts, plus) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); if (plus) d.setDate(d.getDate() + plus); return d.getTime(); };
const revItemOk = it => !!it && (it.kind === 'text' ? typeof it.text === 'string' && !!it.text : it.kind === 'quiz' ? !!QUIZ_TYPES[it.quiz] : it.root >= 0 && it.root < 12 && (it.kind === 'scale' ? !!SCALES[it.type] : it.kind === 'chord' && !!CHORDS[it.type]));
const bareItem = it => it.kind === 'text' ? {kind:'text', text:it.text} : it.kind === 'quiz' ? {kind:'quiz', quiz:it.quiz} : {kind:it.kind, root:it.root, type:it.type, pos:it.pos ? Object.assign({}, it.pos) : null};
/* grade: 'again' (tough), 'hold' (played, not rated), 'good' (OK) or 'easy'. Grading again on the same day replaces the earlier grade. */
function reviewGrade(it, grade, now){
  now = now || Date.now();
  const key = itemKey(it), today = dayKey(now);
  const r = review.items[key] || (review.items[key] = {item:bareItem(it), lvl:0, n:0, due:0});
  if (r.day !== today) { r.base = r.n ? r.lvl : -1; r.early = r.n > 0 && r.due > dayStart(now); r.was = r.n ? r.due : 0; r.day = today; r.n++; r.graded = false; }
  if (grade === 'hold' && r.graded) return r;
  if (grade !== 'hold') r.graded = true;
  const up = {again:-2, hold:0, good:r.early ? 0 : 1, easy:r.early ? 1 : 2}[grade];   // playing it ahead of time proves less
  r.lvl = Math.max(0, Math.min(REV_DAYS.length - 1, r.base + up));
  r.due = dayStart(now, REV_DAYS[r.lvl]);
  if (r.early && grade !== 'again') r.due = Math.max(r.due, r.was);
  r.last = now; r.grade = grade;
  saveReview(); return r;
}
const quizGrade = r => r.n < 5 ? 'hold' : r.acc < 70 ? 'again' : r.acc >= 97 && r.n >= 10 ? 'easy' : r.acc >= 90 ? 'good' : 'hold';
/* the first time, start from what the practice log already knows */
function itemFromKey(key, title){
  const a = key.split('|');
  if (a[0] === 'text') return {kind:'text', text:title || a.slice(1).join('|')};
  if (a[0] === 'quiz') return {kind:'quiz', quiz:a[1]};
  if (a[0] !== 'scale' && a[0] !== 'chord') return null;
  const it = {kind:a[0], root:+a[1], type:a[2], pos:null};
  if (!revItemOk(it)) return null;
  let m;
  if (a[3] && it.kind === 'scale' && (m = /^f(\d+)([nb])$/.exec(a[3]))) { const q = scalePositions(itemLike(it)).find(z => z.f === +m[1]); if (q) it.pos = Object.assign({s:q.s || 0, f:q.f, style:m[2] === 'n' ? 'nps' : 'box'}, q.d ? {d:q.d} : {}); }
  if (a[3] && it.kind === 'chord' && (m = /^s(\d)f(\d+)$/.exec(a[3]))) it.pos = {s:+m[1], f:+m[2]};
  return it;
}
function reviewSeed(){
  if (review.seeded) return;
  review.seeded = true;
  logStats().exercises.forEach(x => {
    const it = itemFromKey(x.key, x.title);
    if (!revItemOk(it) || review.items[x.key]) return;
    const lvl = x.n >= 3 ? 2 : 1;
    review.items[x.key] = {item:it, lvl, n:x.n, last:x.last, due:dayStart(x.last, REV_DAYS[lvl])};
  });
  saveReview();
}
function reviewList(){ reviewSeed(); return Object.entries(review.items).filter(([, r]) => r && revItemOk(r.item)).map(([key, r]) => Object.assign({key}, r)); }
function reviewStats(now){
  const t0 = dayStart(now || Date.now()), L = reviewList();
  return {all:L.length, due:L.filter(r => r.due <= t0).length, tomorrow:L.filter(r => r.due > t0 && r.due <= dayStart(t0, 1)).length,
    week:L.filter(r => r.due > t0 && r.due <= dayStart(t0, 7)).length, known:L.filter(r => r.lvl >= REV_KNOWN).length};
}
const dueText = (due, now) => { const d = Math.round((due - dayStart(now || Date.now())) / 86400000); return d < 0 ? `${-d} day${d === -1 ? '' : 's'} overdue` : d === 0 ? 'due today' : d === 1 ? 'tomorrow' : `in ${d} days`; };

/* ================= guides: one scale at a time — hear it, what makes it different, the chord it lives on, an ear check, then play ================= */
/* [how it feels, where it turns up, how to practice it] */
const GUIDE = {
  ionian:['Settled and bright. The 7 leans up into the root, and the 4 leans down onto the 3.', 'Most pop, folk and classical melody.', 'Treat the 4 as a passing note over a held major chord, or lean on it and let it fall to the 3.'],
  dorian:['Minor, but hopeful. The natural 6 lets some light in.', 'Funk, soul, modal jazz and a lot of folk. “So What” is the classic example.', 'Land on the 6 over the minor chord, then settle on the 5.'],
  phrygian:['Dark and tense, with a Spanish edge. The ♭2 sits a half step above home.', 'Flamenco, metal and film scores.', 'Fall from the ♭2 to the root. That half step is the whole sound.'],
  lydian:['Wide open and floating. The ♯4 takes away the pull that makes major feel settled.', 'Film and game scores, dream pop, modern jazz over maj7 chords.', 'Hold the ♯4 over a major chord, then let it rise to the 5.'],
  mixolydian:['Major with the edge taken off. The ♭7 keeps it bluesy and unresolved.', 'Rock, blues, funk and folk jams on one dominant chord.', 'Swap the 7 for the ♭7 in major licks you already know.'],
  aeolian:['Plainly sad or serious. The ♭6 is heavier than Dorian’s 6.', 'Rock and pop in minor keys.', 'Let the ♭6 drop to the 5.'],
  locrian:['Unstable: even the 5th is flat, so home never feels like home.', 'Mostly over half-diminished chords (the ii in a minor ii–V–i) and in metal.', 'Think of it as a color over m7♭5. Rest on the ♭5 or ♭3 rather than expecting it to settle.'],
  majPent:['Open and singable: major without its two half-step notes, so nothing clashes.', 'Country, folk, gospel, rock solos.', 'Lean on the 6 and the 2. Slide into the 3.'],
  minPent:['Tough and direct: minor without the 2 and the ♭6.', 'Blues, rock, almost everything.', 'Make phrases with two or three notes and leave gaps.'],
  blues:['Minor pentatonic with grit. The ♭5 is a passing sting between the 4 and the 5.', 'Blues, rock, jazz.', 'Pass through the ♭5. Don’t park on it.'],
  majBlues:['Sweet and sly. The ♭3 slides up into the major 3.', 'Country, gospel, jump blues.', 'Hammer from the ♭3 to the 3.'],
  domPent:['Major pentatonic with the 6 traded for a ♭7, so it spells out a dominant chord.', 'Dominant vamps, and some Indian-inspired jazz.', 'Outline a 9th chord: root, 3, 5, ♭7, 2.'],
  m6Pent:['Minor pentatonic with a 6 for the ♭7: bittersweet.', 'Minor blues, and over m6 chords.', 'Aim for the 6 and hear it against the ♭3: that interval is a tritone.'],
  hirajoshi:['Still and haunting: wide gaps beside close half steps.', 'Inspired by Japanese koto tuning. Also metal and ambient.', 'Use the two half steps (2 to ♭3, 5 to ♭6) as sighs.'],
  inSen:['Sparse, with a dark ♭2 and no 3rd, so neither major nor minor.', 'Koto-inspired music, and modal jazz over sus♭9 chords.', 'Try it over a held root and 4th.'],
  iwato:['Like Locrian with the ♭3 and ♭6 removed: hollow and unresolved.', 'Koto-inspired and ambient music.', 'Let notes ring over a drone.'],
  kumoi:['A minor pentatonic with a 2 and a natural 6: calm but wistful.', 'Japanese-inspired and modal jazz. The same notes as Dorian without the 4 and ♭7.', 'Hang on the 6, then step down to the 5.'],
  yo:['Neutral and bright, with no half steps and no 3rd.', 'Japanese folk song. Also good over sus chords.', 'Lean on the 4 as a resting place.'],
  egyptian:['Suspended and open: no 3rd at all.', 'Sus4 vamps, modern rock and fusion. It’s a mode of the major pentatonic.', 'Try it over a 7sus4 chord and let nothing resolve.'],
  pelog:['Dark and bell-like, with two half steps.', 'A rough guitar version of a Balinese gamelan tuning (the real one isn’t tuned like a guitar).', 'Play slow repeating patterns rather than runs.'],
  harmMin:['Minor with a raised 7 that pulls hard to the root. The gap from ♭6 to 7 sounds exotic.', 'Classical minor, tango, neoclassical metal.', 'Use it when the V7 chord arrives, then go back to natural minor.'],
  melMin:['Minor below, major above: smooth and sophisticated.', 'Jazz over m6 and m(maj7) chords. It’s the parent of seven modern modes.', 'Let the 6 and 7 carry you up to the root.'],
  dorianb2:['Dorian with Phrygian’s dark ♭2.', 'Over 7sus♭9 chords in modern jazz.', 'Contrast the ♭2 with the bright 6.'],
  lydAug:['Lydian pushed further: ♯4 and ♯5 float away from home.', 'Over maj7♯5 chords in jazz and film music.', 'Resolve the ♯5 up to the 6.'],
  lydDom:['Bright and bluesy at once: Lydian’s ♯4 with Mixolydian’s ♭7.', 'Over 7♯11 chords, tritone substitutes, and the backdoor ♭VII7. Also cartoon themes.', 'Over a dominant chord that doesn’t go home, land on the ♯4.'],
  mixob6:['A major 3rd with a minor-sounding top: bittersweet.', 'Film scores, and V chords heading to minor.', 'Let the ♭6 fall to the 5 while the major 3 rings.'],
  locNat2:['Locrian made usable: the natural 2 gives you a 9 to rest on.', 'Over m7♭5 chords, especially held ones.', 'Hold the 2 over the half-diminished chord.'],
  altered:['All the tension a dominant can hold: ♭9, ♯9, ♯11 and ♭13.', 'Over a V7 chord about to resolve. It’s melodic minor a half step up.', 'Play it just before the change and resolve by half step to a note of the I chord.'],
  locNat6:['Locrian with a brighter 6.', 'Over the iiø chord in minor, when the line is headed for harmonic minor.', 'Use the 6 to lead into the V chord’s 3rd.'],
  ionAug:['Major with the 5 stretched up.', 'Over maj7♯5 chords in minor keys.', 'Resolve the ♯5 to the 6.'],
  ukrDorian:['Dorian with a raised 4: yearning, with an Eastern European flavor.', 'Klezmer, Ukrainian and Romanian folk music.', 'Use the ♯4 as a slide up into the 5.'],
  phrygDom:['Spanish and Middle Eastern: a major 3rd right after a ♭2.', 'Flamenco, klezmer, metal. The sound of V7♭9 in a minor key.', 'Circle the gap between the ♭2 and the 3.'],
  lydS2:['Lydian with a wide ♯2: bright and slightly strange.', 'Over maj7 chords for an exotic color.', 'Use the ♯2 as a slide into the 3.'],
  ultraLoc:['Extremely unstable, with everything flattened.', 'Over diminished 7th chords resolving in minor.', 'Treat it as a short run into the next chord.'],
  harmMaj:['Major until the top, where a ♭6 clouds over.', 'Borrowed minor iv moments in jazz and romantic music.', 'Use the ♭6 falling to the 5 over the major chord.'],
  doubleHarm:['Ornate: two wide gaps, each next to half steps.', 'Middle Eastern and Byzantine-influenced music, surf rock (“Misirlou”).', 'Circle the root using the ♭2 and the 7.'],
  hungMin:['Harmonic minor with a ♯4: dramatic and theatrical.', 'Romani- and Hungarian-influenced music, film villains, metal.', 'Lean into the half steps around the 5 (♯4 and ♭6).'],
  hungMaj:['A dominant color with a ♯2 and ♯4, and a bluesy bite.', 'Over 7♯9 and 13♯11 chords.', 'Play the ♯2 against the 3.'],
  neaMin:['Harmonic minor with a dark ♭2.', 'Classical and metal.', 'Approach the root from both sides: ♭2 above, 7 below.'],
  neaMaj:['Melodic minor with a ♭2: smooth but shadowed.', 'Impressionist music and modern jazz.', 'Let the ♭2 resolve down while the 7 resolves up.'],
  persian:['Dense half steps around the root and the 4.', 'Film and metal for an exotic color (real Persian music uses its own tunings).', 'Play the half steps as ornaments around a held note.'],
  enigmatic:['Exactly that: close to whole-tone in the middle, half steps at the ends.', 'A famous puzzle scale that Verdi harmonized.', 'Improvise slowly over a held root. Find which notes feel like rest.'],
  prometheus:['Luminous and unresolved: Lydian dominant without its 5.', 'Scriabin’s “mystic chord” as a scale. Great over 13♯11 chords.', 'With no 5, use the ♯4 as your anchor and let the 6 and 2 glow around it.'],
  bebopDom:['Mixolydian with both 7s, so chord tones land on the beat.', 'Bebop lines over dominant chords.', 'Run down in 8ths starting with the root on a beat: root, ♭7, 5 and 3 all fall on beats within the bar.'],
  bebopMaj:['Major with a ♯5 passing note.', 'Bebop lines over major 6 chords.', 'Run it in 8ths from a chord tone on the beat: 1, 3, 5 and 6 stay on the beats.'],
  augmented:['Six notes in a minor-3rd, half-step pattern: shimmering and rootless.', 'Coltrane-style jazz, over maj7♯5 chords.', 'Move any idea up four frets: it still fits.'],
  wholeTone:['Dreamlike: all whole steps, so there’s no home.', 'Debussy, dream sequences, over 7♯5 chords.', 'Move any shape up two frets: it still fits.'],
  dimHW:['Tense but organized, repeating every minor 3rd.', 'Over 13♭9 dominant chords.', 'Move any lick up three frets: it still fits.'],
  dimWH:['Symmetrical and suspenseful.', 'Over diminished 7th chords.', 'Move any lick up three frets: it still fits.']
};
const GUIDE_CH = {ionian:['mixolydian', ['7']], dorian:['aeolian', ['6']], phrygian:['aeolian', ['b2']], lydian:['ionian', ['#4']], mixolydian:['ionian', ['b7']], aeolian:['dorian', ['b6']], locrian:['phrygian', ['b5']],
  majPent:['ionian', ['6']], minPent:['aeolian', ['b7']], yo:['ionian', ['4']], egyptian:['mixolydian', ['b7']], kumoi:['dorian', ['6']], inSen:['phrygian', ['b2']], iwato:['locrian', ['b5']], hirajoshi:['aeolian', ['b6']], pelog:['phrygian', ['b2']], domPent:['mixolydian', ['b7']],
  m6Pent:['dorian', ['6']], harmMin:['aeolian', ['7']], melMin:['aeolian', ['6', '7']], prometheus:['mixolydian', ['#4']], lydDom:['mixolydian', ['#4']], phrygDom:['mixolydian', ['b2', 'b6']], altered:['mixolydian', ['b2', '#2', '#4', 'b6']], bebopDom:['mixolydian', ['7']], ultraLoc:['locrian', ['b4', 'bb7']], locNat2:['locrian', ['2']]};
const GUIDE_HOME = {altered:'7alt', bebopDom:'7', bebopMaj:'6', wholeTone:'7s5', dimHW:'13b9', dimWH:'dim7', prometheus:'13s11', augmented:'M7s5', hungMaj:'7'};
const GUIDE_PATH = ['minPent','majPent','aeolian','ionian','dorian','mixolydian','blues','lydian','phrygian','harmMin','melMin','lydDom','phrygDom','prometheus','altered','mixob6','locNat2','harmMaj','doubleHarm','hungMin','wholeTone','dimHW'];
const GUIDE_STEPS = ['Hear it', 'What’s different', 'Its chords', 'Ear check', 'Make music', 'Done'];
/* what to compare a scale with, and the notes that make the difference */
function guideRef(type){
  if (GUIDE_CH[type]) return {ref:GUIDE_CH[type][0], ch:GUIDE_CH[type][1]};
  const L = SCALES[type].labels, ps = new Set(L.map(semi)), third = ps.has(4) ? 4 : ps.has(3) ? 3 : null;
  const ref = ['ionian','aeolian','mixolydian','dorian','lydian','phrygian','locrian'].map((m, k) => {
    const mp = new Set(SCALES[m].labels.map(semi));
    return [m, [...ps].filter(x => mp.has(x)).length + (third != null && mp.has(third) ? 1.5 : 0) - k * 0.01];
  }).sort((a, b) => b[1] - a[1])[0][0];
  const rp = new Set(SCALES[ref].labels.map(semi)), ch = L.filter(l => !rp.has(semi(l)));
  return {ref, ch:ch.length ? ch.slice(0, 4) : [L[L.length - 1]]};
}
/* the home chord, and a second chord that brings the character note out */
function guideChords(type, root){
  const D = chordsInScale({kind:'scale', root, type, hidden:[], notes:[]}), chp = guideRef(type).ch.map(l => mod(root + semi(l)));
  const tones = (r, f) => CHORDS[f.t].labels.filter(l => !(f.no5 && l === '5')).map(l => mod(r + semi(l)));
  const plain = ['maj7','7','m7','m7b5','mM7','M7s5','6','m6','maj','min','7s5','7b5','dim7','sus4','7sus4','sus2','dim','aug'];
  const best = (d, want) => {
    if (d.stack) { const f = d.fits.find(x => x.t === d.stack && !x.no5); if (f) return f; }
    const r = f => { const k = plain.indexOf(f.t); return (k < 0 ? 40 : k) + (f.no5 ? 8 : 0) - (want && tones(d.r, f).some(x => chp.includes(x)) ? 12 : 0); };
    return d.fits.slice().sort((a, b) => r(a) - r(b))[0] || null;
  };
  const mk = (d, f) => f && {root:d.r, type:f.t, no5:f.no5, name:d.name + CHORDS[f.t].sym + (f.no5 ? ' (no 5)' : ''), label:d.l};
  const home = mk(D[0], D[0].fits.find(f => f.t === GUIDE_HOME[type]) || best(D[0], false));
  const third = t => CHORDS[t].labels.includes('3') ? '3' : CHORDS[t].labels.includes('b3') ? 'b3' : '';      // same kind of chord as home: major stays major
  const color = home ? D[0].fits.filter(f => f.t !== home.type && third(f.t) === third(home.type) && tones(D[0].r, f).some(x => chp.includes(x)) && CHORDS[f.t].labels.length >= 4).slice(0, 3).map(f => mk(D[0], f)) : [];
  const sc = {'7':3, maj7:3, maj:2.5, m7:1, '6':1.5, min:1};
  const second = D.slice(1).map(d => { const f = best(d, true); return f && {d, f, v:(tones(d.r, f).some(x => chp.includes(x)) ? 4 : 0) + (sc[f.t] || 0)}; }).filter(Boolean).sort((a, b) => b.v - a.v)[0];
  return {home, color, second:second ? mk(second.d, second.f) : null};
}
let guide = null;
const gp = {srcs:[], token:0};
function guideStopSound(){ gp.token++; gp.srcs.forEach(s => { try { s.stop(); } catch (e) {} }); gp.srcs = []; }
/* play a list of [midi, start, length] */
function guidePlay(seq){
  guideStopSound(); if (sp.on) scalePlayStop();
  const a = getAudio(); if (!a) return;
  const token = gp.token;
  const go = () => {
    if (token !== gp.token) return;
    const t0 = a.currentTime + 0.06;
    seq.forEach(([m, t, len]) => {
      const s = a.createBufferSource(), g = a.createGain(), v = gsVoice(m, gsNow()); s.buffer = v.b; s.playbackRate.value = v.r;
      g.gain.setValueAtTime(0.32, t0 + t); g.gain.setTargetAtTime(0, t0 + t + len, 0.06); s.connect(g); g.connect(master); s.start(t0 + t); s.stop(t0 + t + len + 0.4); gp.srcs.push(s);
    });
  };
  if (a.state === 'running') go(); else a.resume().then(go).catch(() => {});
}
const guideBase = root => 48 + mod(root);
function guideLine(type, root){          // root held underneath, then up to the octave and back
  const b = guideBase(root), up = SCALES[type].labels.map(l => b + mod(semi(l))).sort((x, y) => x - y).concat(b + 12), all = up.concat(up.slice(0, -1).reverse()), dt = 0.27;
  return [[b - 12, 0, 2.2], [b - 12, up.length * dt, 2.2]].concat(all.map((m, k) => [m, k * dt, k === all.length - 1 ? 1.2 : dt * 1.4]));
}
function guideDiff(){
  const R = guideRef(guide.type), b = guideBase(guide.root), rp = SCALES[R.ref].labels, out = []; let t = 0;
  R.ch.forEach(l => {
    const old = rp.find(x => degOf(x) === degOf(l)) || rp.slice().sort((x, y) => Math.abs(semi(x) - semi(l)) - Math.abs(semi(y) - semi(l)))[0];
    if (semi(old) !== semi(l)) { out.push([b - 12, t, 1.3], [b, t, .4], [b + mod(semi(old)), t + .5, .8]); t += 1.5; }
    out.push([b - 12, t, 1.8], [b, t, .4], [b + mod(semi(l)), t + .5, 1.2]); t += 2.1;
  });
  return out;
}
function guideLayers(){
  const g = guide, L = {id:state.nextId++, kind:'scale', root:g.root, type:g.type, hidden:[], notes:[], visible:true, color:0, pos:{s:0, f:g.fret, style:'box'}, anchor:g.fret + 1.5};
  const near = scalePositions(L).filter(p => npsClean(L, p.f)).sort((a, b) => Math.abs(a.f - g.fret) - Math.abs(b.f - g.fret))[0];
  if (near) { L.pos = {s:0, f:near.f, style:'nps'}; setAnchor(L); } else adjustPos(L);
  g.pos = L.pos ? Object.assign({}, L.pos) : null;
  state.layers = [L];
}
function guideStart(type, root){
  if (!SCALES[type] || !GUIDE[type]) return;
  if (state.session && !state.session.done) { toast('Finish or stop the lesson you are in first.'); return; }
  if (tc) tcEnd(true); guideQuiet(); if (quiz) quizEnd(true); if (loop.on) loopStop();
  state.session = null;
  if (!state.guideBack) state.guideBack = {layers:clone(state.layers), drone:state.drone.root};
  guide = {type, root:mod(root), step:0, fret:5, t0:Date.now(), ear:{n:0, ok:0, q:null, pick:null}, mission:0, rating:null};
  state.tab = 'practice'; state.ptab = 'learn'; state.drone.root = guide.root; state.pview = false; heatOn = false; state.tap = null;
  guideLayers(); requestWake();
  if (landQ.matches && side === 'closed') setSide('open');
  render();
  if (landQ.matches) $('#menus').scrollTop = 0; else scrollTo(0, Math.max(0, $('.neck-wrap').offsetTop));
}
function guideQuiet(){
  guideStopSound(); if (sp.on) scalePlayStop(true); if (drone.on) droneStop();
  if (loop.on && loop.guide) { if (metro.on && metro.loopOwned) metroStop(); loop.on = false; loop.idx = -1; metro.loopOwned = false; }
  loop.guide = false;
}
function guideStep(k){
  if (!guide) return;
  guideQuiet(); guide.step = Math.max(0, Math.min(GUIDE_STEPS.length - 1, k));
  if (guide.step === 3) Object.assign(guide.ear, {n:0, ok:0, q:null, pick:null});
  guideLayers();
  if (guide.step === GUIDE_STEPS.length - 1 && !guide.logged) {
    guide.logged = true; state.guides = state.guides || {}; state.guides[guide.type] = Date.now();
    const ms = Date.now() - guide.t0, it = guideItem();
    if (ms >= 20000) logEntry({kind:'scale', key:itemKey(it), title:logTitleFor(it), ms:Math.min(ms, 1800000), bpm:null, clean:null});
    reviewGrade(it, 'hold');
  }
  render();
  const c = $('.card.guide'), m = $('#menus');
  if (c && landQ.matches) m.scrollTop += c.getBoundingClientRect().top - $('.side-head').getBoundingClientRect().bottom - 6;
}
const guideItem = () => ({kind:'scale', root:guide.root, type:guide.type, pos:guide.pos});
function guideRestore(){ if (state.guideBack) { if (Array.isArray(state.guideBack.layers) && state.guideBack.layers.length) state.layers = state.guideBack.layers; state.drone.root = state.guideBack.drone || 0; state.guideBack = null; } }
function guideEnd(keep){
  if (!guide) return;
  guideQuiet();
  if (keep) { if (state.guideBack) state.drone.root = state.guideBack.drone || 0; state.guideBack = null; state.layers = state.layers.slice(0, 1); } else guideRestore();
  guide = null; releaseWake(); render();
}
const guideMissions = () => { const c = guideRef(guide.type).ch.map(pl), x = c[0]; return [`Use only the root and the ${x}. Hear them against the chord.`, `Play short phrases and end each one on the ${x}.`, `Start on the ${c[c.length - 1]}, end on the root.`, 'Three notes per phrase, then leave a bar empty.', 'Copy a rhythm you like, using any notes of the scale.', `Play freely. Every so often, hold the ${x}.`]; };
function guideVamp(){
  if (loop.on && loop.guide) { guideQuiet(); render(); return; }
  guideQuiet(); if (loop.on) loopStop();
  const G = guideChords(guide.type, guide.root), list = [G.home, G.second].filter(Boolean).map(c => ({root:c.root, type:c.type, name:c.name, bars:2, no5:c.no5}));
  if (!list.length) { state.drone.root = guide.root; droneStart(); render(); return; }
  loop.guide = true; loop.chords = list; loop.idx = -1; loop.preview = false; loop.on = true;
  // a "no 5" chord is played without its 5th, which isn't in the scale
  loop.voices = list.map(c => c.no5 ? {midis:CHORDS[c.type].labels.filter(l => l !== '5').map(l => guideBase(c.root) + lab(l).semi), pos:null} : voiceChord(c));
  if (!metro.on) { metroStart(); metro.loopOwned = true; loop.bar0 = 0; } else loop.bar0 = Math.ceil(metro.tick / (state.metro.sub * state.metro.beats));
  render();
}
function guideAsk(){ const e = guide.ear; e.q = Math.random() < 0.5 ? 'this' : 'ref'; e.pick = null; guidePlay(guideLine(e.q === 'this' ? guide.type : guideRef(guide.type).ref, guide.root)); render(); }
const listAnd = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
function renderLearn(){
  if (!guide) return renderLearnList();
  const g = guide, R = guideRef(g.type), S = SCALES[g.type], txt = GUIDE[g.type], rn = rootName(g.root, S.labels), title = scaleTitle(g.root, g.type), refT = scaleTitle(g.root, R.ref);
  const rp = new Set(SCALES[R.ref].labels.map(semi)), sps = new Set(S.labels.map(semi)), subset = [...sps].every(x => rp.has(x));
  const gone = SCALES[R.ref].labels.filter(l => !sps.has(semi(l)) && !S.labels.some(x => degOf(x) === degOf(l)));
  const b = (act, label, o) => `<button type="button" class="btn${o && o.p ? ' primary' : ''}" data-act="${act}"${o && o.v != null ? ` data-v="${o.v}"` : ''}${o && o.x ? ' ' + o.x : ''}>${label}</button>`;
  const ch = listAnd(R.ch.map(l => `<b>${pl(l)}</b> (${pn(spell(rn, l))})`)), goneT = listAnd(gone.map(l => `<b>${pl(l)}</b>`));
  let h = '';
  if (g.step === 0) h = `<p>${txt[0]}</p><p class="info"><b>You’ll hear it in:</b> ${txt[1]}</p>
    <div class="row">${b('gplay', sp.on ? '■ Stop' : '▶ Play it', {p:!sp.on})}${b('gdrone', drone.on ? '■ Stop drone' : '▶ Drone on ' + pn(rn))}</div>
    <p class="info">Start the drone, play the scale along with it, then try it yourself. Every note is heard against the root, and that’s what gives a scale its own sound.</p>
    <div class="row"><span class="rl">Where on the neck</span><div class="seg">${[0, 3, 5, 7, 10].map(f => `<button type="button" data-act="gfret" data-v="${f}" aria-pressed="${g.fret === f}">${f ? 'near ' + f : 'open'}</button>`).join('')}</div></div>`;
  else if (g.step === 1) h = `<div class="gform">${S.labels.map(l => `<span class="${R.ch.some(x => semi(x) === semi(l)) ? 'ch' : ''}"><b>${pl(l)}</b><small>${pn(spell(rn, l))}</small></span>`).join('')}</div>
    <p>Compare it with <b>${refT}</b>. ${subset ? `It uses the same notes but leaves out the ${goneT}. Listen for the ${ch}.` : `The difference is the ${ch}${gone.length ? `, and it leaves out the ${goneT}` : ''}.`} ${R.ch.length > 1 ? 'They’re' : 'It’s'} outlined in white on the neck.</p>
    <div class="row">${b('gline', '▶ ' + refT, {v:'ref'})}${b('gline', '▶ ' + title, {v:'this', p:true})}${subset ? '' : b('gdiff', '▶ Just the difference')}</div><p class="info"><b>Practice tip:</b> ${txt[2]}</p>`;
  else if (g.step === 2) {
    const G = guideChords(g.type, g.root), chip = c => `<button type="button" class="chip" data-act="gchord" data-r="${c.root}" data-t="${c.type}" data-no5="${c.no5 ? 1 : ''}">▶ ${c.name}</button>`;
    h = G.home ? `<p>Its home chord is <b>${G.home.name}</b>. Play it, then the scale over it.</p><div class="row">${chip(G.home)}${b('gover', '▶ Scale over the chord', {p:true})}</div>
      ${G.color.length ? `<span class="rl">Home chords with the character note in them</span><div class="row">${G.color.map(chip).join('')}</div>` : ''}
      ${G.second ? `<span class="rl">A chord to rock back and forth with</span><div class="row">${chip(G.second)}</div><p class="info">${G.home.name} ↔ ${G.second.name}, the chord on the ${pl(G.second.label)}. You’ll improvise over these two.</p>` : ''}`
      : '<p>No ordinary chord fits on its root, so use a drone instead.</p>';
  }
  else if (g.step === 3) {
    const e = g.ear, done = e.n >= 5;
    h = `<p>Is it <b>${title}</b> or <b>${refT}</b>? ${subset ? `Listen for whether you hear the ${goneT}.` : `Listen for the ${ch}.`}</p>
      ${e.q ? `<div class="row gans">${[['this', title], ['ref', refT]].map(([v, l]) => `<button type="button" class="btn${e.pick ? v === e.q ? ' right' : v === e.pick ? ' wrong' : '' : ''}" data-act="gans" data-v="${v}"${e.pick ? ' disabled' : ''}>${l}</button>`).join('')}</div>` : ''}
      ${done ? `<p><b>${e.ok} of 5.</b> ${e.ok >= 5 ? 'You’ve got it.' : e.ok >= 4 ? 'Nearly there.' : 'Play both again under “What’s different”, then retry.'}</p><div class="row">${b('gearagain', 'Try again')}</div>`
      : `<div class="row">${e.q ? b('greplay', '▶ Hear it again') : b('gask', '▶ Play the first one', {p:true})}${e.q && e.pick ? b('gask', '▶ Next', {p:true}) : ''}</div>
      <p class="info">${e.n} of 5 answered · ${e.ok} right</p>`}`;
  }
  else if (g.step === 4) {
    const G = guideChords(g.type, g.root), M = guideMissions(), on = loop.on && loop.guide || drone.on;
    h = `<p class="gmiss">${M[g.mission % M.length]}</p><div class="row">${b('gvamp', on ? '■ Stop' : G.home ? `▶ ${[G.home, G.second].filter(Boolean).map(c => c.name).join(' ↔ ')}` : '▶ Drone', {p:true})}${b('gmission', 'Another idea')}
      <span class="stepper"><button type="button" class="ib" data-act="mbpm" data-v="-5" aria-label="Slower">−</button><span class="val"><span data-bpm-out>${state.metro.bpm}</span> bpm</span><button type="button" class="ib" data-act="mbpm" data-v="5" aria-label="Faster">+</button></span></div>
      <p class="info">While it plays, big notes are the chord and small ones the rest of the scale. Dashed rings show where the next chord wants you.</p>`;
  }
  else {
    const n = guideNext(g.type), r = review.items[itemKey(guideItem())];
    h = `<p><b>${title}</b> is in your review schedule. How did it go?</p><div class="row grate">${RATES.map(([v, l]) => `<button type="button" class="btn${g.rating === v ? ' primary' : ''}" data-act="grate" data-v="${v}" aria-pressed="${g.rating === v}">${l}</button>`).join('')}</div>
    ${r ? `<p class="info">Back ${dueText(r.due)}.</p>` : ''}
    <div class="row">${n ? b('gnext', `Next: ${scaleTitle(g.root, n)}`, {v:n, p:true}) : ''}${b('gkeep', 'Keep it on the neck')}${b('gend', 'Put my neck back')}</div>`;
  }
  return `<div class="card guide"><div class="row" style="justify-content:space-between"><b class="gtitle">${title}</b>${b('gend', 'Close')}</div>
    <div class="gsteps" role="tablist" aria-label="Guide steps">${GUIDE_STEPS.map((s, k) => `<button type="button" role="tab" data-act="gstep" data-v="${k}" aria-selected="${g.step === k}" class="${k < g.step ? 'past' : ''}"><i></i><span>${s}</span></button>`).join('')}</div>
    <div class="gbody">${h}</div>
    ${g.step < GUIDE_STEPS.length - 1 ? `<div class="row gnav">${b('gstep', '◀', {v:g.step - 1, x:'aria-label="Previous step"' + (g.step ? '' : ' disabled')})}<button type="button" class="btn primary big-btn" data-act="gstep" data-v="${g.step + 1}">${GUIDE_STEPS[g.step + 1]} ▶</button></div>` : ''}</div>`;
}
function guideNext(after){ const done = state.guides || {}; return GUIDE_PATH.find(x => x !== after && !done[x]) || null; }
function renderLearnList(){
  const done = state.guides || {}, root = state.learnRoot == null ? (state.layers[0].root || 0) : state.learnRoot, M = mainScale(), nx = guideNext(), n = Object.keys(done).filter(k => GUIDE[k]).length;
  const chip = id => `<button type="button" class="chip${done[id] ? ' gdone' : ''}" data-act="gstart" data-v="${id}">${done[id] ? '✓ ' : ''}${scaleTitle(root, id)}</button>`;
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>Guided lessons</b><span class="info">${n} of ${Object.keys(GUIDE).length} done</span></div>
    <span class="info">About five minutes with one scale: hear it, find what makes it different, play its chords, test your ear, then improvise.</span>
    <div class="row">${nx ? `<button type="button" class="btn primary big-btn" data-act="gstart" data-v="${nx}">▶ ${scaleTitle(root, nx)}</button>` : ''}${M && GUIDE[M.type] && M.type !== nx ? `<button type="button" class="btn" data-act="gstart" data-v="${M.type}" data-r="${M.root}">▶ On the neck: ${scaleTitle(M.root, M.type)}</button>` : ''}</div>
    <div class="row"><span class="rl">Root</span>${[0,1,2,3,4,5,6,7,8,9,10,11].map(pc => `<button type="button" class="chip${root === pc ? ' sel' : ''}" data-act="groot" data-v="${pc}">${pn(DEFAULT[pc])}</button>`).join('')}</div>
    ${LESSON_SCALE_GROUPS.filter(([, ids]) => ids.some(id => GUIDE[id])).map(([gn, ids]) => `<span class="rl">${gn}</span><div class="row">${ids.filter(id => GUIDE[id]).map(chip).join('')}</div>`).join('')}</div>`;
}
function handleGuide(act, b){
  const v = b.dataset.v;
  if (act === 'gstart') { guideStart(v, b.dataset.r ? +b.dataset.r : state.learnRoot == null ? state.layers[0].root || 0 : state.learnRoot); return true; }
  if (act === 'groot') { state.learnRoot = +v; render(); return true; }
  if (!guide) return false;
  const e = guide.ear, ref = guideRef(guide.type).ref;
  switch (act) {
    case 'gstep': guideStep(+v); return true;
    case 'gfret': guide.fret = +v; if (sp.on) scalePlayStop(true); guideLayers(); render(); return true;
    case 'gplay': guideStopSound(); if (sp.on) scalePlayStop(); else if (state.layers[0].pos) scalePlayStart(state.layers[0]); return true;
    case 'gdrone': state.drone.root = guide.root; if (drone.on) droneStop(); else droneStart(); render(); return true;
    case 'gline': guidePlay(guideLine(v === 'ref' ? ref : guide.type, guide.root)); return true;
    case 'gdiff': guidePlay(guideDiff()); return true;
    case 'gchord': { const no5 = !!b.dataset.no5, base = guideBase(+b.dataset.r); guidePlay(CHORDS[b.dataset.t].labels.filter(l => !(no5 && l === '5')).map((l, k) => [base + lab(l).semi, k * .035, 2.2])); return true; }
    case 'gover': { const c = guideChords(guide.type, guide.root).home; if (c) guidePlay(CHORDS[c.type].labels.filter(l => !(c.no5 && l === '5')).map((l, k) => [guideBase(c.root) - 12 + lab(l).semi, k * .035, 3.4]).concat(guideLine(guide.type, guide.root).slice(2).map(([m, t, n]) => [m + 12, t + .5, n]))); return true; }
    case 'gask': guideAsk(); return true;
    case 'greplay': guidePlay(guideLine(e.q === 'this' ? guide.type : ref, guide.root)); return true;
    case 'gans': if (e.q && !e.pick) { e.pick = v; e.n++; if (v === e.q) e.ok++; render(); } return true;
    case 'gearagain': Object.assign(e, {n:0, ok:0, q:null, pick:null}); render(); return true;
    case 'gvamp': if (drone.on) { droneStop(); render(); } else guideVamp(); return true;
    case 'gmission': guide.mission++; render(); return true;
    case 'grate': guide.rating = v; reviewGrade(guideItem(), v); render(); return true;
    case 'gnext': guideStart(v, guide.root); return true;
    case 'gkeep': guideEnd(true); return true;
    case 'gend': guideEnd(false); return true;
  }
  return false;
}

/* ================= Today: a session built from what's due, what's weak, and something new ================= */
const TODAY = {10:[3, 4, 3], 20:[3, 5, 4, 4, 4], 30:[4, 6, 5, 5, 5, 5]};
/* a remembered position may not exist in the current tuning: move it to one that does */
function fitItem(it){
  if (!it.pos) return it;
  const L = itemLike(it);
  if (it.kind === 'chord') { if (!rootPositions(L).some(q => q.s === it.pos.s && q.f === it.pos.f) || !findVoicing(it.root, it.type, it.pos.s, it.pos.f)) { adjustPos(L); it.pos = L.pos; } }
  else if (it.kind === 'scale' && !scalePositions(L).some(q => q.f === it.pos.f && (!isArp(L) || (q.s === (it.pos.s || 0) && q.d === (it.pos.d || 1))))) { adjustPos(L); it.pos = L.pos; }
  return it;
}
function weakestQuiz(){
  const pool = state.lesson.cfg.quizzes ? state.lesson.cfg.quizPool.filter(q => QUIZ_TYPES[q]) : [];
  if (!pool.length) return null;
  const by = {}; answers.slice(-1500).forEach(a => { const b = by[a.q] || (by[a.q] = {n:0, ok:0, ms:[]}); b.n++; if (a.ok) b.ok++; });
  const tried = pool.filter(q => by[q] && by[q].n >= 5);
  if (!tried.length) return {quiz:rnd(pool), weak:false};
  const worst = tried.map(q => [q, weakness(by[q], 0)]).sort((a, b) => b[1] - a[1])[0];
  return worst[1] >= 0.15 ? {quiz:worst[0], weak:true} : {quiz:rnd(pool), weak:false};
}
function buildToday(mins, now){
  now = now || Date.now();
  const mm = TODAY[mins] || TODAY[20], t0 = dayStart(now), cfg = state.lesson.cfg, out = [], used = new Set();
  const add = (it, why) => {
    if (!it || out.length >= mm.length) return false;
    const key = itemKey(it); if (used.has(key)) return false;
    used.add(key);
    const x = fitItem(bareItem(it)), tempo = x.kind === 'scale' || x.kind === 'chord' ? lastClean(key) : null;
    used.add(itemKey(x));
    out.push(Object.assign(x, {id:state.lesson.nextItem++, min:5, bpm:tempo || null, why}, x.kind === 'quiz' && answers.length >= 20 ? {focus:'weak'} : {}));
    return true;
  };
  const list = reviewList(), known = new Set(list.map(r => r.key));
  const due = list.filter(r => r.due <= t0 && r.day !== dayKey(now)).sort((a, b) => a.lvl - b.lvl || a.due - b.due);
  const q = weakestQuiz();
  if (q) add({kind:'quiz', quiz:q.quiz}, q.weak ? 'Weak spot' : 'Warm-up');
  // something new keeps one place; if you've never played a scale or chord type, that comes first
  const types = new Set(list.map(r => r.item.kind + r.item.type));
  const fresh = () => {
    let best = null;
    for (let k = 0; k < 30; k++) {
      const it = rollItem(Object.assign({}, cfg, {quizzes:false})); if (!it) return null;
      state.lesson.nextItem--;
      const key = itemKey(it); if (known.has(key) || used.has(key)) continue;
      if (!types.has(it.kind + it.type)) return it;
      best = best || it;
    }
    return best;
  };
  due.forEach(r => { if (out.length < mm.length - 1) add(r.item, r.due < t0 ? `Review · ${dueText(r.due, now)}` : 'Review · due today'); });
  const nu = fresh(); if (nu) add(nu, 'New');
  due.forEach(r => add(r.item, 'Review'));
  // still room: the things you haven't played for longest, then more new ones
  list.filter(r => r.last && now - r.last > 3 * 86400000).sort((a, b) => a.last - b.last).forEach(r => add(r.item, `Last played ${ago(r.last)}`));
  for (let k = 0; k < 8 && out.length < mm.length; k++) { const it = fresh(); if (it) add(it, 'New'); else break; }
  for (let k = 0; k < 8 && out.length < mm.length; k++) { const it = rollItem(cfg); if (it) add(it, 'Extra'); else break; }
  // share out the minutes if there was less to play than places
  const total = mm.reduce((a, x) => a + x, 0);
  if (out.length === mm.length) out.forEach((it, k) => { it.min = mm[k]; });
  else out.forEach((it, k) => { it.min = Math.floor(total / out.length) + (k < total % out.length ? 1 : 0); });
  return out;
}
function setToday(start){
  if (guide) guideEnd(false);
  const items = buildToday(state.lesson.todayMin || 20);
  if (!items.length) { toast('Pick at least one scale, chord or quiz under Lesson ingredients first.'); return; }
  if (!state.lesson.today) state.lesson.mine = state.lesson.items.slice();     // your own lesson is kept to one side
  state.lesson.items = items; state.lesson.today = true; state.session = null;
  if (start) { pvOpen(); sessStart(0); } else render();
}
const pvOn = () => !!state.pview && !!state.session;
/* the old sections, by the group they're in now */
const pgroup = p => ({neck:'neck', learn:'neck', plans:'plans', lesson:'plans', today:'plans', review:'plans', metro:'time', time:'time', play:'play', takes:'play', quiz:'train', log:'train', train:'train', tuner:'tuner', all:'all'})[p] || 'neck';
function pvOpen(){
  state.pview = true; state.tab = 'practice'; heatOn = false; side = 'closed'; focusMode = false;
  ['#menu', '#savesMenu'].forEach(id => { $(id).open = false; });
  scrollTo(0, 0);
}
const RATES = [['again', 'Tough'], ['good', 'OK'], ['easy', 'Easy']];
const rateBtns = (act, cur, extra) => RATES.map(([v, l]) => `<button type="button" class="pv-r ${v}" data-act="${act}" data-v="${v}"${extra || ''} aria-pressed="${cur === v}">${l}</button>`).join('');
function renderPview(){
  const el = $('#pview'), s = state.session, items = state.lesson.items;
  if (state.pview && !s) state.pview = false;
  const on = pvOn();
  document.body.classList.toggle('pv', on); document.body.classList.toggle('pv-done', on && !!s.done);
  el.hidden = !on;
  if (!on) { el.innerHTML = ''; return; }
  if (s.done) {
    const st = reviewStats(), reps = s.reps || [];
    el.innerHTML = `<div class="pv-sum"><b class="pv-h">Done · ${s.ms != null ? (s.ms < 60000 ? 'under a minute' : fmtMin(s.ms)) : s.total + ' min'}</b>
      ${reps.length ? `<span class="pv-note">How did each one go? Tough ones come back tomorrow.</span><div class="pv-list">${reps.map((x, k) => {
        const r = review.items[x.key];
        return `<div class="pv-rep"><span><b>${esc(x.title)}</b><small>${x.quiz ? `${x.quiz.acc}% of ${x.quiz.n} · ` : ''}${r ? 'back ' + dueText(r.due) : ''}</small></span><span class="pv-rates">${rateBtns('pvrerate', r && r.graded ? r.grade : '', ` data-k="${k}"`)}</span></div>`;
      }).join('')}</div>` : '<span class="pv-note">Nothing was played long enough to log (20 seconds).</span>'}
      <span class="pv-note">${st.tomorrow} due tomorrow · ${st.known} of ${st.all} known well</span>
      <div class="pv-btns"><button type="button" class="pv-b main" data-act="sessstop">Close</button><button type="button" class="pv-b" data-act="sessstart" data-v="0">Run it again</button></div></div>`;
    return;
  }
  const it = items[s.idx], nx = items[s.idx + 1];
  el.innerHTML = `<div class="pv-top"><span class="pv-t"><small class="pv-k">${s.idx + 1} of ${items.length}${it.why ? ' · ' + esc(it.why) : ''}</small><b>${itemTitle(it)}</b><small class="pv-sub">${it.kind === 'quiz' ? 'Answer until time is up' : itemSub(it)}</small></span>
      <span class="pv-time${s.timeUp ? ' up' : ''}" data-sess-time>${fmt(sessRemaining(s))}</span></div>
    <div class="bar-track"><i data-sess-bar></i></div>
    ${it.kind === 'quiz' ? '' : `<div class="pv-rates" role="group" aria-label="How is it going?">${rateBtns('pvrate', s.rating || '')}</div>`}
    <div class="pv-btns"><button type="button" class="pv-b prev" data-act="sessprev" aria-label="Previous"${s.idx ? '' : ' disabled'}>◀</button>
      <button type="button" class="pv-b main" data-act="sesspause">${s.paused ? (s.timeUp ? 'Keep going' : 'Resume') : 'Pause'}</button>
      <button type="button" class="pv-b main" data-act="sessnext">${nx ? 'Next' : 'Finish'}</button></div>
    <div class="pv-tools"><button type="button" class="pv-s bpm" data-act="mbpm" data-v="-5" aria-label="Slower">−</button><button type="button" class="pv-s" data-act="mtoggle" aria-label="${metro.on ? 'Stop' : 'Start'} metronome">${metro.on ? '■' : '▶'} <span data-bpm-out>${state.metro.bpm}</span> bpm</button><button type="button" class="pv-s bpm" data-act="mbpm" data-v="5" aria-label="Faster">+</button>
      ${it.kind === 'quiz' ? '' : `<button type="button" class="pv-s cl" data-act="sessclean">${s.clean ? '✓ ' + s.clean : 'Clean'}</button>`}
      <button type="button" class="pv-s pl" data-act="sessplus" aria-label="One more minute">+1</button><button type="button" class="pv-s" data-act="pvexit" aria-label="Show the whole app">Exit</button></div>
    <small class="pv-next">${nx ? `Next: ${itemTitle(nx)}` : 'Last one'}</small>`;
}

/* practice view: bring the position (or the quiz's marked fret) into view when it changes, so you never have to swipe the neck */
let pvSeen = null;
function pvFollow(){
  if (!pvOn() || state.session.done) { pvSeen = null; return; }
  const q = quiz && quiz.q, key = state.session.idx + '|' + (q ? [q.cell, q.root && q.root.s != null ? q.root : 0, q.target].map(c => c ? c.s + ':' + c.f : '').join() : state.layers[0].pos ? state.layers[0].pos.s + ':' + state.layers[0].pos.f : '');
  if (key === pvSeen) return;
  pvSeen = key;
  const bs = $('#boardScroll');
  if (bs.scrollWidth <= bs.clientWidth + 4) return;
  const at = q ? [q.cell, q.root && q.root.s != null ? q.root : null, q.target].filter(Boolean).map(c => board.querySelector(`.cell[data-s="${c.s}"][data-f="${c.f}"]`)) : state.layers[0].pos ? [...board.querySelectorAll('.cell:not(.dim)')] : [];
  const rs = at.filter(Boolean).map(c => c.getBoundingClientRect()); if (!rs.length) return;
  const mid = (Math.min(...rs.map(r => r.left)) + Math.max(...rs.map(r => r.right))) / 2, b = bs.getBoundingClientRect();
  bs.scrollLeft += mid - (b.left + b.width / 2);
}

