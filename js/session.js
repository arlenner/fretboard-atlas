/* Fretboard Atlas Â· Practice lessons and sessions.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= practice: lesson & session ================= */
const rnd = a => a[Math.floor(Math.random() * a.length)];
const itemLike = it => ({kind:it.kind, root:it.root, type:it.type, pos:it.pos, hidden:[], notes:[]});
function itemTitle(it){
  if (it.kind === 'text') return esc(it.text);
  if (it.kind === 'quiz') return (QUIZ_TYPES[it.quiz] || QUIZ_TYPES['find-note']).name;
  if (it.kind === 'scale') return scaleTitle(it.root, it.type);
  return chordName(it.root, it.type);
}
function itemSub(it){
  if (it.kind === 'text') return 'Your own task';
  if (it.kind === 'quiz') return `Fretboard quiz · frets ${QUIZ_RANGES[state.quizCfg.range].join('–')} · questions keep coming until time is up`;
  if (it.kind === 'scale') {
    if (!it.pos) return 'Scale · whole neck';
    if (SCALES[it.type].arp) return `${cagedOf(it.pos).n} shape, root on the ${strOrd(it.pos.s || 0)} string, fret ${it.pos.f} · ${it.pos.style === 'nps' ? 'sweep' : 'chord shape'}`;
    const p = scalePositions(itemLike(it)).find(z => z.f === it.pos.f);
    return `Position ${p ? p.n : ''} at fret ${it.pos.f} · ${it.pos.style === 'nps' ? (SCALES[it.type].labels.length >= 7 ? '3' : '2') + ' notes per string' : 'box'}`;
  }
  return CHORDS[it.type].name + (it.pos ? ` · root on the ${strOrd(it.pos.s)} string, fret ${it.pos.f}` : ' · whole neck');
}
function rollItem(cfg, avoid){
  for (let tries = 0; tries < 25; tries++) {
    const kinds = [];
    if (cfg.scales && cfg.scalePool.length) kinds.push('scale');
    if (cfg.chords && cfg.chordPool.length) kinds.push('chord');
    if (cfg.quizzes && cfg.quizPool.length) kinds.push('quiz');
    if (!kinds.length) return null;
    const kind = rnd(kinds);
    if (kind === 'quiz') {
      const qt = rnd(cfg.quizPool);
      if (avoid && avoid.kind === 'quiz' && avoid.quiz === qt) continue;
      return {id:state.lesson.nextItem++, kind:'quiz', quiz:qt, min:cfg.minutes, bpm:null};
    }
    const root = rnd(cfg.keys.length ? cfg.keys : [0,1,2,3,4,5,6,7,8,9,10,11]);
    const type = rnd(kind === 'scale' ? cfg.scalePool : cfg.chordPool);
    const it = {id:state.lesson.nextItem++, kind, root, type, pos:null, min:cfg.minutes, bpm:null};
    if (cfg.positions) {
      if (kind === 'scale') {
        const L = itemLike(it), arp = isArp(L), want = arp ? cfg.arpStyle || 'box' : cfg.style;
        const all = scalePositions(L).filter(p => p.f <= 12); let style = want === 'mix' ? rnd(['box', 'nps']) : want, ps = all;
        if (style === 'nps' && !arp) { ps = all.filter(p => npsClean(L, p.f)); if (!ps.length) { ps = all; style = 'box'; } }
        if (ps.length) { const p = rnd(ps); it.pos = {s:p.s || 0, f:p.f, ...(p.d ? {d:p.d} : {}), style}; }
      } else {
        const ps = rootPositions(itemLike(it)).filter(p => p.f <= 12 && findVoicing(root, type, p.s, p.f));
        if (ps.length) { const p = rnd(ps); it.pos = {s:p.s, f:p.f}; }
      }
    }
    if (avoid && avoid.kind === it.kind && avoid.root === it.root && avoid.type === it.type) continue;
    return it;
  }
  return null;
}
function generateLesson(){
  const cfg = state.lesson.cfg, items = [];
  for (let k = 0; k < cfg.count; k++) { const it = rollItem(cfg, items[k - 1]); if (it) items.push(it); }
  if (!items.length) { toast('Pick at least one scale or chord type to build a lesson from.'); return false; }
  state.lesson.items = items; state.lesson.today = false; state.session = null; return true;
}
function itemFromNeck(){
  const L = state.layers[0];
  if (L.kind !== 'scale' && L.kind !== 'chord') return null;
  return {id:state.lesson.nextItem++, kind:L.kind, root:L.root, type:L.type, pos:L.pos ? Object.assign({}, L.pos) : null, min:state.lesson.cfg.minutes, bpm:null};
}
function loadItem(it){
  if (it.bpm) setBpm(it.bpm);
  if (it.kind === 'quiz') { quizStart({type:it.quiz, range:state.quizCfg.range, pool:state.quizCfg.pool, focus:it.focus || state.quizCfg.focus || 'random', mode:'session'}); return; }
  if (it.kind === 'text') return;
  const L = state.layers[0];
  L.kind = it.kind; L.root = it.root; L.type = it.type; L.hidden = []; L.visible = true;
  L.pos = it.pos ? Object.assign({}, it.pos) : null; setAnchor(L);
  state.tap = null; state.pinView = null; state.compare = null;
}
function chime(final){
  try {
    const a = getAudio(); if (!a) return; if (a.state !== 'running') a.resume().catch(() => {});
    const notes = final ? [784, 988, 1175, 1568] : [880, 1319];
    notes.forEach((f, k) => {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + 0.02 + k * 0.14;
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 1);
    });
    if (navigator.vibrate) navigator.vibrate(final ? [120, 80, 120] : 150);
  } catch (e) {}
}
const sessRemaining = s => s.paused ? s.remaining : s.endsAt - Date.now();
function sessStart(i){
  const it = state.lesson.items[i]; if (!it) return;
  const startedAt = state.session && !state.session.done && state.session.startedAt ? state.session.startedAt : Date.now();
  sessLog();             // log the item we are leaving
  if (quiz) quizEnd();   // a running quiz reports its score as you move on
  state.session = {idx:i, paused:false, endsAt:Date.now() + it.min * 60000, remaining:0, done:false, timeUp:false, startedAt,
    planned:it.min * 60000, peak:metro.on ? state.metro.bpm : null, clean:null, rating:null, reps:state.session && !state.session.done && state.session.reps || [], ms:state.session && !state.session.done && state.session.ms || 0};
  loadItem(it); requestWake(); render();
}
function sessPause(){ const s = state.session; if (!s || s.done) return; if (s.paused) { s.paused = false; s.timeUp = false; s.endsAt = Date.now() + Math.max(s.remaining, 0); requestWake(); } else { s.paused = true; s.remaining = Math.max(0, s.endsAt - Date.now()); releaseWake(); } render(); }
function sessStep(dir){
  const s = state.session; if (!s || s.done) return;
  const j = s.idx + dir;
  if (j >= state.lesson.items.length) return sessFinish();
  if (j < 0) return;
  sessStart(j);
}
function sessFinish(){
  const total = state.lesson.items.reduce((a, it) => a + it.min, 0), n = state.lesson.items.length;
  sessLog();
  if (quiz && quiz.mode === 'session') quizEnd();
  state.session = {done:true, total, n, reps:state.session && state.session.reps || [], ms:state.session ? state.session.ms || 0 : 0}; chime(true); releaseWake(); render();
}
function sessStop(){ sessLog(); if (quiz && quiz.mode === 'session') quizEnd(); state.session = null; releaseWake(); render(); }
function sessAddMinute(){ const s = state.session; if (!s || s.done) return; if (s.paused) s.remaining += 60000; else s.endsAt += 60000; s.planned = (s.planned || 0) + 60000; s.timeUp = false; tickUI(); }
/* write the current lesson item to the practice log: real minutes spent, top tempo, clean tempo, quiz score */
function sessLog(){
  const s = state.session; if (!s || s.done || s.noLog) return;
  const it = state.lesson.items[s.idx]; if (!it) return;
  const spent = Math.max(0, (s.planned || it.min * 60000) - Math.max(0, sessRemaining(s)));
  if (spent < 20000 && !s.rating) return;          // skipped straight past it
  const e = {kind:it.kind, key:itemKey(it), title:logTitleFor(it), ms:spent, bpm:s.peak || null, clean:s.clean || null};
  if (quiz && quiz.mode === 'session') { const r = quizResult(); if (r.n) e.quiz = {acc:r.acc, n:r.n}; }
  if (spent >= 20000) logEntry(e);
  s.ms = (s.ms || 0) + spent;
  if (it.kind === 'quiz' && !e.quiz) return;       // nothing answered: nothing to schedule
  reviewGrade(it, s.rating || (e.quiz ? quizGrade(e.quiz) : 'hold'));
  s.reps = (s.reps || []).filter(x => x.key !== e.key).concat({key:e.key, title:e.title, item:bareItem(it), quiz:e.quiz || null});
}
function fmt(ms){ const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
function tickUI(){
  const s = state.session;
  if (s && !s.done && !s.paused && s.endsAt - Date.now() <= 0) {
    if (state.lesson.auto && s.idx < state.lesson.items.length - 1) { chime(false); sessStep(1); return; }
    if (state.lesson.auto) { sessFinish(); return; }
    s.paused = true; s.remaining = 0; s.timeUp = true; chime(false); render(); return;
  }
  if (!s || s.done) return;
  if (metro.on && !s.paused) s.peak = Math.max(s.peak || 0, state.metro.bpm);
  const it = state.lesson.items[s.idx], rem = sessRemaining(s);
  const t = fmt(rem);
  document.querySelectorAll('[data-sess-time]').forEach(el => { el.textContent = t; });
  // overall progress through the lesson
  const all = state.lesson.items.reduce((a, x) => a + x.min, 0) * 60000;
  const before = state.lesson.items.slice(0, s.idx).reduce((a, x) => a + x.min, 0) * 60000;
  const doneMs = before + Math.max(0, it.min * 60000 - rem);
  document.querySelectorAll('[data-sess-bar]').forEach(el => { el.style.width = (all ? Math.min(100, doneMs / all * 100) : 0) + '%'; });
}
setInterval(tickUI, 250);

function renderStrip(){
  const el = $('#strip'), s = state.session, items = state.lesson.items;
  const live = s && !s.done && items[s.idx];
  const pv = pvOn();        // practice view has its own timer and metronome, so the strip only carries the rest
  el.hidden = !(focusOn() || (!pv && (live || metro.on)) || quiz || drone.on || heatOn || tt || tc || rec || tuner.on || (pv && loop.on));
  if (el.hidden) { el.innerHTML = ''; return; }
  let h = '';
  if (rec) h += `<span class="st-item"><b><span class="recdot"></span> Recording</b><small data-rec-time>${fmt(Date.now() - rec.t0)}</small></span><button type="button" class="ib" data-act="tkstop">■ Stop and keep</button>`;
  if (tc) h += `<span class="st-item"><b>Time Check</b></span><button type="button" class="ib" data-act="tccancel">■ Stop</button>`;
  if (tt) h += `<div class="qrow"><span class="st-item"><small>Tempo test</small><b>${tt.bpm} bpm</b><small>${tt.streak}/${state.ttCfg.need} clean</small></span>
    <button type="button" class="ib tt-ok" data-act="ttclean">✓ Clean</button><button type="button" class="ib tt-bad" data-act="ttslip">✕ Slipped</button><button type="button" class="ib" data-act="ttend">Finish</button></div>`;
  if (tuner.on) h += `<span class="st-item"><b>Tuner on</b><small>${tuner.reading ? pn(noteName(mod(tuner.reading.midi))) + ' ' + (tuner.reading.cents > 0 ? '+' : '') + tuner.reading.cents + '¢' : 'listening'}</small></span><button type="button" class="ib" data-act="tunstop">■ Mic off</button>`;
  if (heatOn && !quiz) h += `<span class="st-item"><b>Weak-spot heatmap</b><small>${FAMILIES[state.heatFam || 'all'].label}</small></span><button type="button" class="ib" data-act="heatoff">Close heatmap</button>`;
  if (loop.on && loop.chords.length) {
    const k = Math.max(0, loop.idx), nx = (k + 1) % loop.chords.length;
    h += `<span class="st-loop">Loop <b>${loop.chords[k].name}</b>${loop.chords.length > 1 ? ` <small>then ${loop.chords[nx].name}${neckView() === 'tones' && loop.idx >= 0 ? ' · ' + leadText(loop.chords[k], loop.chords[nx]) : ''}</small>` : ''}</span><button type="button" class="ib" data-act="bstart">■ Loop</button>`;
  }
  if (drone.on) h += `<button type="button" class="ib" data-act="dstart" aria-label="Stop drone">■ Drone ${pn(DEFAULT[state.drone.root])}</button>`;
  if (quiz) h += `<div class="qrow">${quizStripHtml()}</div>`;
  if (live && !pv) {
    h += `<span class="st-item"><small>${s.idx + 1}/${items.length}</small><b>${itemTitle(items[s.idx])}</b></span>
      <span class="t" data-sess-time>${fmt(sessRemaining(s))}</span>
      <button type="button" class="ib" data-act="sesspause">${s.paused ? (s.timeUp ? 'Time’s up · Resume' : 'Resume') : 'Pause'}</button>
      <button type="button" class="ib" data-act="sessnext">${s.idx === items.length - 1 ? 'Finish' : 'Next'}</button>
      <button type="button" class="ib" data-act="pvopen">Practice view</button>`;
  }
  if (!pv && !tc) h += `<span class="st-metro"><span class="beats">${Array.from({length:state.metro.beats}, () => '<i></i>').join('')}</span>
    <button type="button" class="ib" data-act="mtoggle" aria-label="${metro.on ? 'Stop' : 'Start'} metronome">${metro.on ? '■' : '▶'} <span data-bpm-out>${state.metro.bpm}</span> bpm</button></span>`;
  if (focusOn()) h += `<button type="button" class="ib focus-x" data-act="focusoff">✕ Exit focus</button>`;
  el.innerHTML = h;
  if (quiz) ChordQuiz.after();
}

let lessonArmed = false, lessonTimer = null, revArmed = false, revTimer = null;
function stepper(act, val, label, step){
  return `<span class="stepper"><button type="button" class="ib" data-act="${act}" data-v="-${step || 1}" aria-label="Less: ${label}">−</button><span class="val">${val}</span><button type="button" class="ib" data-act="${act}" data-v="${step || 1}" aria-label="More: ${label}">+</button></span>`;
}
function renderPractice(){
  const m = state.metro, Ls = state.lesson, cfg = Ls.cfg, s = state.session, items = Ls.items;
  const total = items.reduce((a, it) => a + it.min, 0);
  const subs = [[1, 'Quarters'], [2, '8ths'], [3, 'Triplets'], [4, '16ths']];
  const metroCard = `<div class="card">
    <div class="row" style="justify-content:space-between"><b>Metronome</b><span class="beats">${Array.from({length:m.beats}, (_, k) => `<i class="${k === 0 && m.accent ? 'acc' : ''}"></i>`).join('')}</span></div>
    <div class="bpm-row"><span class="bpm" data-bpm-out>${m.bpm}</span><span>bpm</span><span class="tempo-name" id="mName">${tempoName(m.bpm)}</span></div>
    <input type="range" id="mRange" min="30" max="260" step="1" value="${m.bpm}" data-act="mrange" aria-label="Tempo">
    <div class="row">
      <button type="button" class="ib" data-act="mbpm" data-v="-5">−5</button><button type="button" class="ib" data-act="mbpm" data-v="-1">−1</button>
      <button type="button" class="ib" data-act="mbpm" data-v="1">+1</button><button type="button" class="ib" data-act="mbpm" data-v="5">+5</button>
      <button type="button" class="btn" data-act="mtap">Tap tempo</button></div>
    <div class="row"><button type="button" class="btn primary big-btn" data-act="mtoggle">${metro.on ? 'Stop' : 'Start'} metronome</button></div>
    ${fold('metro', 'Adjust', [m.beats + ' beats', subs.find(x => x[0] === m.sub)[1].toLowerCase(), {all:'every beat', backbeat:'2 & 4', one:'beat 1'}[m.clickMode], m.gap.on && 'gap click', m.ladder.on && 'speed ladder'].filter(Boolean).join(' · '), `<div class="row"><span class="rl">Beats per bar</span>
      <span class="stepper"><button type="button" class="ib" data-act="mbeats" data-v="-1" aria-label="Fewer beats">−</button><span class="val">${m.beats}</span><button type="button" class="ib" data-act="mbeats" data-v="1" aria-label="More beats">+</button></span>
      <label class="chk"><input type="checkbox" id="mAccent" data-act="maccent"${m.accent ? ' checked' : ''}> Accent beat 1</label></div>
    <div class="row"><span class="rl">Subdivision</span><div class="seg">${subs.map(([v, t]) => `<button type="button" data-act="msub" data-v="${v}" aria-pressed="${m.sub === v}">${t}</button>`).join('')}</div></div>
    <div class="row"><span class="rl">Volume</span><input type="range" id="mVol" min="0.05" max="1" step="0.05" value="${m.vol}" data-act="mvol" aria-label="Metronome volume"></div>
    <div class="metro-opts">
      <div class="row"><span class="rl">Click on</span><div class="seg">
        ${[['all','Every beat'],['backbeat','2 & 4'],['one','Beat 1']].map(([v, t]) => `<button type="button" data-act="mclick" data-v="${v}" aria-pressed="${m.clickMode === v}">${t}</button>`).join('')}</div>
        ${m.clickMode === 'backbeat' ? '<span class="opt-note">Feel 1 and 3 yourself, like a drummer’s hi-hat.</span>' : ''}</div>
      <div class="row"><label class="chk"><input type="checkbox" id="mGap" data-act="mgap"${m.gap.on ? ' checked' : ''}> Gap click</label>
        ${m.gap.on ? `<span>play</span>${stepper('mgplay', m.gap.play, 'bars of click')}<span>bars, rest</span>${stepper('mgrest', m.gap.rest, 'bars of silence')}<span>bars</span>` : '<span class="opt-note">Drops out for a few bars so you keep time on your own.</span>'}</div>
      <div class="row"><label class="chk"><input type="checkbox" id="mLadder" data-act="mladder"${m.ladder.on ? ' checked' : ''}> Speed ladder</label>
        ${m.ladder.on ? `<span>+</span>${stepper('mlstep', m.ladder.step, 'bpm per step')}<span>bpm every</span>${stepper('mlbars', m.ladder.bars, 'bars per step')}<span>bars up to</span>${stepper('mlmax', m.ladder.max, 'top tempo', 5)}<span>bpm</span>` : '<span class="opt-note">Raises the tempo step by step while you play.</span>'}</div>
    </div>`)}
  </div>`;

  // session panel
  let sess = '';
  if (s && s.done) {
    sess = `<div class="sess"><span class="rl" style="color:inherit;opacity:.7">Lesson complete</span>
      <span class="time">${s.total} min</span><span>${s.n} item${s.n > 1 ? 's' : ''} practiced. Nice work.</span>
      <div class="row"><button type="button" class="btn primary" data-act="sessstart" data-v="0">Run it again</button><button type="button" class="btn" data-act="sessstop">Close</button></div></div>`;
  } else if (s && items[s.idx]) {
    const it = items[s.idx];
    sess = `<div class="sess">
      <div class="row" style="justify-content:space-between"><span class="rl" style="color:inherit;opacity:.7">Now practicing · ${s.idx + 1} of ${items.length}</span>${s.timeUp ? '<span class="timeup">Time’s up</span>' : ''}</div>
      <b style="font-size:20px">${itemTitle(it)}</b><small style="opacity:.75">${itemSub(it)}${it.bpm ? ` · ${it.bpm} bpm` : ''}</small>
      <span class="time" data-sess-time>${fmt(sessRemaining(s))}</span>
      <div class="bar-track"><i data-sess-bar></i></div>
      <div class="row">
        <button type="button" class="btn primary" data-act="sesspause">${s.paused ? 'Resume' : 'Pause'}</button>
        <button type="button" class="btn" data-act="sessprev"${s.idx === 0 ? ' disabled' : ''}>Previous</button>
        <button type="button" class="btn" data-act="sessnext">${s.idx === items.length - 1 ? 'Finish' : 'Next'}</button>
        <button type="button" class="btn" data-act="sessplus">+1 min</button>
        <button type="button" class="btn" data-act="sessstop">Stop</button></div>
      ${it.kind !== 'quiz' ? `<div class="row"><button type="button" class="btn" data-act="ttstart">Tempo test this item</button><button type="button" class="btn" data-act="sessclean">${s.clean ? `✓ Clean at ${s.clean} bpm · update to ${state.metro.bpm}` : `Mark clean at ${state.metro.bpm} bpm`}</button><small style="opacity:.7">Logs the tempo you can play this cleanly.</small></div>` : ''}</div>`;
  }

  const itemRows = items.map((it, k) => {
    const cur = s && !s.done && s.idx === k, past = s && !s.done && k < s.idx;
    return `<div class="item${cur ? ' cur' : ''}${past ? ' past' : ''}">
      <span class="n">${k + 1}</span>
      <span class="it"><b>${itemTitle(it)}</b><small>${it.why ? `<em class="why2">${esc(it.why)}</em> ` : ''}${itemSub(it)} · ${it.min} min${it.bpm ? ` · ${it.bpm} bpm` : ''}</small></span>
      <span class="ctl2">
        <button type="button" class="ib" data-act="imin" data-id="${it.id}" data-v="-1" aria-label="One minute less">−</button>
        <span class="dur">${it.min} min</span>
        <button type="button" class="ib" data-act="imin" data-id="${it.id}" data-v="1" aria-label="One minute more">+</button>
        <button type="button" class="ib" data-act="ibpm" data-id="${it.id}" title="Tempo for this item: tap to set it to the metronome's tempo, tap again to clear">${it.bpm ? it.bpm + ' bpm' : '♩ —'}</button>
        ${it.kind !== 'text' ? `<button type="button" class="ib" data-act="iroll" data-id="${it.id}" aria-label="Re-roll this item" title="Re-roll">🎲</button>` : ''}
        <button type="button" class="ib" data-act="imove" data-id="${it.id}" data-v="-1" aria-label="Move up"${k === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" class="ib" data-act="imove" data-id="${it.id}" data-v="1" aria-label="Move down"${k === items.length - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" class="ib" data-act="idel" data-id="${it.id}" aria-label="Remove">✕</button>
      </span>
      <button type="button" class="ib go" data-act="sessstart" data-v="${k}" aria-label="Start from here" title="Start from here">▶</button></div>`;
  }).join('');

  const chipT = (on, act, v, label, k) => `<button type="button" class="chip tog${on ? ' sel' : ''}" data-act="${act}" data-v="${v}"${k ? ` data-k="${k}"` : ''} aria-pressed="${on}">${label}</button>`;
  // ingredient groups fold away; a closed group shows how many are picked and the first few names
  const grpHtml = (k, groups, pool, label) => groups.map(([g, ids], gi) => {
    const key = k + gi, open = !!(state.ingOpen || {})[key], picked = ids.filter(id => pool.includes(id));
    return `<div class="ing-grp${open ? ' open' : ''}${picked.length ? ' some' : ''}">
      <button type="button" class="ing-h" data-act="inggrp" data-v="${key}" aria-expanded="${open}"><span class="car" aria-hidden="true">${open ? '▾' : '▸'}</span><b>${g}</b><small>${picked.length} of ${ids.length}</small>${!open && picked.length ? `<span class="ing-pre">${picked.slice(0, 4).map(label).join(', ')}${picked.length > 4 ? ' …' : ''}</span>` : ''}</button>
      ${open ? `<div class="ing-chips">${ids.map(id => chipT(pool.includes(id), 'lpool', id, label(id), k)).join('')}<button type="button" class="btn" data-act="lgrp" data-k="${k}" data-g="${gi}" data-v="all">All</button><button type="button" class="btn" data-act="lgrp" data-k="${k}" data-g="${gi}" data-v="none">None</button></div>` : ''}</div>`;
  }).join('');
  const allNone = k => `<button type="button" class="btn" data-act="lpoolall" data-k="${k}" data-v="all">All</button><button type="button" class="btn" data-act="lpoolall" data-k="${k}" data-v="none">None</button>`;
  const kindsOn = [cfg.scales && cfg.scalePool.length && 'scales', cfg.chords && cfg.chordPool.length && 'chords', cfg.quizzes && cfg.quizPool.length && 'quizzes'].filter(Boolean);
  const mixNote = !kindsOn.length ? '<span class="mix-note warn">Nothing is included yet. Tick at least one of Scales, Chords or Quizzes.</span>'
    : kindsOn.length === 1 ? `<span class="mix-note warn">Lessons will only contain ${kindsOn[0]}. Tap the others above to mix them in.</span>`
    : `<span class="mix-note">Lessons will mix ${kindsOn.slice(0, -1).join(', ')} and ${kindsOn[kindsOn.length - 1]}.</span>`;
  const genBtn = `<button type="button" class="btn${items.length ? '' : ' primary'}" data-act="lgen">${lessonArmed ? 'Tap again to replace your lesson' : items.length ? 'Generate a new lesson' : 'Generate lesson'}</button>`;
  const ing = (items.length ? `<div class="row">${genBtn}</div>` : '') + (kindsOn.length ? '' : mixNote) + fold('ing', 'Adjust', `${kindsOn.join(', ') || 'nothing included'} · ${cfg.keys.length === 12 ? 'all keys' : cfg.keys.length + (cfg.keys.length === 1 ? ' key' : ' keys')} · ${cfg.count} × ${cfg.minutes} min`, `<div class="ing">
    <div class="row"><span class="rl">Include · tap to turn on or off</span>${chipT(cfg.scales, 'linc', 'scales', 'Scales')}${chipT(cfg.chords, 'linc', 'chords', 'Chords')}${chipT(cfg.quizzes, 'linc', 'quizzes', 'Quizzes')}
      <button type="button" class="btn" data-act="lall">Select everything</button>${mixNote}</div>
    ${cfg.scales ? `<div class="row"><span class="rl">Scales to draw from · ${cfg.scalePool.length} picked</span>${allNone('scale')}</div><div class="ing-grps">${grpHtml('scale', LESSON_SCALE_GROUPS, cfg.scalePool, id => SCALES[id].short || SCALES[id].name)}</div>` : ''}
    ${cfg.chords ? `<div class="row"><span class="rl">Chord types to draw from · ${cfg.chordPool.length} picked</span>${allNone('chord')}</div><div class="ing-grps">${grpHtml('chord', LESSON_CHORD_GROUPS(), cfg.chordPool, id => 'C' + CHORDS[id].sym)}</div>` : ''}
    ${cfg.quizzes ? `<div class="row"><span class="rl">Quizzes to draw from</span>${Object.entries(QUIZ_TYPES).map(([k, t]) => chipT(cfg.quizPool.includes(k), 'lqpool', k, t.name)).join('')}${allNone('quiz')}</div>` : ''}
    <div class="row"><span class="rl">Keys</span>${[0,1,2,3,4,5,6,7,8,9,10,11].map(pc => chipT(cfg.keys.includes(pc), 'lkey', pc, pn(DEFAULT[pc]))).join('')}
      <button type="button" class="btn" data-act="lkeys" data-v="all">All</button><button type="button" class="btn" data-act="lkeys" data-v="nat">Naturals</button></div>
    <div class="row"><span class="rl">Where on the neck</span><div class="seg">
      <button type="button" data-act="lpos" data-v="0" aria-pressed="${!cfg.positions}">Whole neck</button>
      <button type="button" data-act="lpos" data-v="1" aria-pressed="${cfg.positions}">Random position</button></div>
      </div>${cfg.positions && cfg.scales ? `
    <div class="row"><span class="rl">Scale fingering</span><div class="seg">${[['nps','Notes per string'],['box','Box'],['mix','Mix']].map(([v, t]) => `<button type="button" data-act="lstyle" data-v="${v}" aria-pressed="${cfg.style === v}">${t}</button>`).join('')}</div></div>
    ${cfg.scalePool.some(id => SCALES[id] && SCALES[id].arp) ? `<div class="row"><span class="rl">Arpeggio fingering</span><div class="seg">${[['box','Shape'],['nps','Sweep'],['mix','Mix']].map(([v, t]) => `<button type="button" data-act="larp" data-v="${v}" aria-pressed="${(cfg.arpStyle || 'box') === v}">${t}</button>`).join('')}</div></div>` : ''}` : ''}
    <div class="row"><span class="rl">Size</span>
      <span class="stepper"><button type="button" class="ib" data-act="lcount" data-v="-1" aria-label="Fewer items">−</button><span class="val">${cfg.count}</span><button type="button" class="ib" data-act="lcount" data-v="1" aria-label="More items">+</button></span> items ×
      <span class="stepper"><button type="button" class="ib" data-act="lminutes" data-v="-1" aria-label="Fewer minutes">−</button><span class="val">${cfg.minutes}</span><button type="button" class="ib" data-act="lminutes" data-v="1" aria-label="More minutes">+</button></span> min each</div>
    <div class="row"><label class="chk"><input type="checkbox" id="lAuto" data-act="lauto"${Ls.auto ? ' checked' : ''}> Move to the next item automatically when time is up</label></div>
  </div>`);

  const rs = reviewStats(), tmin = Ls.todayMin || 20, liveS = s && !s.done;
  const todayCard = liveS ? '' : `<div class="card today"><div class="row" style="justify-content:space-between"><b>Today</b><span class="info">${rs.due ? `${rs.due} due for review` : rs.all ? 'nothing due: something new' : 'your first session'}</span></div>
    <span class="info tip">What’s due, what you miss in quizzes, and one new thing. Rate each item and it comes back when you need it.</span>
    <div class="row"><div class="seg">${[10, 20, 30].map(x => `<button type="button" data-act="todaymin" data-v="${x}" aria-pressed="${tmin === x}">${x} min</button>`).join('')}</div>
      <button type="button" class="btn primary big-btn" data-act="todaygo">▶ Start today</button><button type="button" class="btn" data-act="todaysee">${Ls.today ? 'Shuffle' : 'See it first'}</button>
      ${Ls.today && Ls.mine && Ls.mine.length ? `<button type="button" class="btn" data-act="todaymine">Back to my lesson (${Ls.mine.length})</button>` : ''}</div></div>`;
  const revRows = reviewList().sort((a, b) => a.due - b.due).slice(0, 8).map(r => `<div class="lrow"><span class="it"><b>${esc(logTitleFor(r.item))}</b><small>${dueText(r.due)}</small></span><span class="lvl" title="Level ${r.lvl + 1} of 7" aria-label="Level ${r.lvl + 1} of 7">${REV_DAYS.map((_, k) => `<i class="${k <= r.lvl ? 'on' : ''}"></i>`).join('')}</span></div>`).join('');
  const revCard = `<div class="card"><div class="row" style="justify-content:space-between"><b>Review</b><span class="info">Spaced by how it went</span></div>
    <div class="lstats"><span><b>${rs.due}</b><small>due now</small></span><span><b>${rs.week}</b><small>due in the next 7 days</small></span><span><b>${rs.known}</b><small>of ${rs.all} known well</small></span></div>
    ${revRows ? `<span class="rl">Coming up</span><div class="lrows">${revRows}</div><div class="row"><button type="button" class="btn" data-act="revreset">${revArmed ? 'Tap again to clear the schedule' : 'Clear schedule'}</button></div>` : '<p class="info" style="margin:0">Finish a lesson item and it gets scheduled here.</p>'}</div>`;
  const lessonCard = `${todayCard}<div class="card">
    <div class="row" style="justify-content:space-between"><b>${Ls.today ? 'Today’s lesson' : 'Lesson'}</b><span class="info">${items.length ? `${items.length} item${items.length > 1 ? 's' : ''} · ${total} min total` : 'Empty'}</span></div>
    ${sess}
    ${items.length ? `<div class="items${foldOpen('items', false) ? ' edit' : ''}">${itemRows}</div>` : `<p class="info tip" style="margin:0">Roll a random lesson from the ingredients below, or add what's on the neck and your own tasks. Each item gets its own timer.</p>`}
    <div class="row">
      ${items.length && !(s && !s.done) ? `<button type="button" class="btn primary big-btn" data-act="sessstart" data-v="0">▶ Start lesson</button>` : ''}
      ${items.length ? `<button type="button" class="btn" data-act="fold" data-v="items" aria-pressed="${foldOpen('items', false)}">${foldOpen('items', false) ? 'Done' : 'Edit'}</button>` : genBtn}
      </div>${fold('ladd', 'Add something', 'what’s on the neck, or your own task', `<div class="row">
      <button type="button" class="btn" data-act="iaddneck">+ What's on the neck</button>
      <span class="task-add"><input type="text" class="task-in" id="newTask" maxlength="80" placeholder="Custom task, e.g. alternate picking 16ths" aria-label="Custom task">
      <button type="button" class="btn" data-act="iaddtask">+ Add task</button></span></div>`)}
    ${ing}
  </div>`;
  const qc = state.quizCfg, isIv = qc.type.endsWith('interval') || qc.type === 'ear-find';
  const bestOf = state.quizBest[qc.type + '|' + qc.length];
  const resLine = r => `${r.n} question${r.n === 1 ? '' : 's'} · ${r.acc}% accurate · ${fmt(r.secs * 1000)}`;
  const quizCard = `<div class="card">
    <div class="row" style="justify-content:space-between"><b>Fretboard quiz</b>${quiz && quiz.mode !== 'session' ? '<span class="info">Running: answer on the neck</span>' : ''}</div>
    <div class="quiz-types">${Object.entries(QUIZ_TYPES).map(([k, t]) => `<button type="button" data-act="qtype" data-v="${k}" aria-pressed="${qc.type === k}"><b>${t.name}</b><small>${t.desc}</small></button>`).join('')}</div>
    <div class="row">${quiz && quiz.mode !== 'session'
      ? '<button type="button" class="btn primary big-btn" data-act="qstop">End quiz</button>'
      : '<button type="button" class="btn primary big-btn" data-act="qstart">▶ Start quiz</button>'}</div>
    ${fold('quiz', 'Adjust', `${qc.type === 'name-chord' ? ChordQuiz.cfgSummary(ChordQuiz.clean(qc.cq)) + ' · ' : qc.type === 'build-triad' ? Triads.cfgSummary() + ' · ' : ''}frets ${qc.range.replace('-', '–')}${isIv ? ` · ${qc.ivs.length === POOL_ALL.length ? 'all intervals' : qc.ivs.map(ivLabel).join(' ')}` : ''} · ${QUIZ_LENGTHS[qc.length].label}${qc.focus === 'weak' ? ' · weak spots first' : ''}`, `<div class="row"><span class="rl">Frets</span><div class="seg">${['0-5', '0-12', '0-24'].map(k => `<button type="button" data-act="qrange" data-v="${k}" aria-pressed="${qc.range === k}">${k.replace('-', '–')}</button>`).join('')}</div>
      </div>
    ${isIv ? `<div class="row"><span class="rl">Intervals</span>${POOL_ALL.map(iv => `<button type="button" class="chip tog${qc.ivs.includes(iv) ? ' sel' : ''}" data-act="qiv" data-v="${iv}" aria-pressed="${qc.ivs.includes(iv)}" title="${intervalName(iv)}">${ivLabel(iv)}</button>`).join('')}<button type="button" class="btn" data-act="qpool" data-v="core" title="${POOL_CORE.map(ivLabel).join(' ')}">Core</button><button type="button" class="btn" data-act="qpool" data-v="all">All</button></div>` : ''}
    ${qc.type === 'name-chord' ? ChordQuiz.cfgHtml(ChordQuiz.clean(qc.cq)) : qc.type === 'build-triad' ? Triads.cfgHtml() : ''}
    <div class="row"><span class="rl">Length</span><div class="seg">${Object.entries(QUIZ_LENGTHS).map(([k, l]) => `<button type="button" data-act="qlen" data-v="${k}" aria-pressed="${qc.length === k}">${l.label}</button>`).join('')}</div></div>
    <div class="row"><span class="rl">Questions</span><div class="seg">
      <button type="button" data-act="qfocus" data-v="random" aria-pressed="${(qc.focus || 'random') === 'random'}">Random</button>
      <button type="button" data-act="qfocus" data-v="weak" aria-pressed="${qc.focus === 'weak'}">Weak spots first</button></div>
      ${qc.focus === 'weak' ? '<span class="opt-note">Asks more often about what you miss or answer slowly. Lesson quizzes do too.</span>' : ''}</div>`)}
    ${state.quizLast ? `<div class="info qres">Last: <b>${QUIZ_TYPES[state.quizLast.type].name}</b>, ${resLine(state.quizLast)}${state.quizLast.best ? ' · new best' : ''}</div>` : ''}
    ${bestOf ? `<div class="info qres">Best for this quiz and length: ${resLine(bestOf)}</div>` : ''}
  </div>`;
  // play along: progression loop + drone
  const B = state.backing, D = state.drone;
  const keyName = pc => pn(rootName(pc, (B.minor ? SCALES.aeolian : SCALES.ionian).labels));
  const chordsNow = backingChords();
  const playCard = `<div class="card">
    <div class="row" style="justify-content:space-between"><b>Play along</b><span class="info">Uses the metronome tempo (${state.metro.bpm} bpm)</span></div>
    <div class="row loop-chords">${chordsNow.length ? chordsNow.map((c, k) => `<span class="lc${loop.on && loop.idx === k ? ' on' : ''}">${c.name}</span>`).join('<span class="info">→</span>') : `<span class="info">${B.source === 'lane' ? 'The Looper is empty. Build one on the Pinboard tab.' : 'Your Pinboard is empty. Pin chords to loop them.'}</span>`}</div>
    <div class="row"><button type="button" class="btn primary big-btn" data-act="bstart">${loop.on ? '■ Stop loop' : '▶ Start loop'}</button></div>
    ${fold('bchords', 'Chords', B.source === 'lane' ? 'the Looper' : B.source === 'pins' ? 'my Pinboard' : `${keyName(B.key)} ${B.minor ? 'minor' : 'major'} · ${(PROG_LIST[B.minor ? 'minor' : 'major'][B.prog] || [''])[0]}`, `<div class="row"><span class="rl">Loop</span><div class="seg"><button type="button" data-act="bsrc" data-v="prog" aria-pressed="${B.source === 'prog'}">Progression</button><button type="button" data-act="bsrc" data-v="pins" aria-pressed="${B.source === 'pins'}">My Pinboard</button><button type="button" data-act="bsrc" data-v="lane" aria-pressed="${B.source === 'lane'}">Looper</button></div></div>
    ${B.source === 'prog' ? `<div class="row">
      <select class="sel" id="bKey" data-act="bkey" aria-label="Key">${[0,1,2,3,4,5,6,7,8,9,10,11].map(pc => `<option value="${pc}"${B.key === pc ? ' selected' : ''}>${keyName(pc)}</option>`).join('')}</select>
      <div class="seg"><button type="button" data-act="bmode" data-v="0" aria-pressed="${!B.minor}">Major</button><button type="button" data-act="bmode" data-v="1" aria-pressed="${B.minor}">Minor</button></div>
      <select class="sel" id="bProg" data-act="bprog" aria-label="Progression">${PROG_LIST[B.minor ? 'minor' : 'major'].map(([n], k) => `<option value="${k}"${B.prog === k ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <div class="seg">${[['tri', 'Triads'], ['sev', '7ths'], ['color', 'Colorful']].map(([v, t]) => `<button type="button" data-act="b7" data-v="${v}" aria-pressed="${backingStyle() === v}">${t}</button>`).join('')}</div></div>` : ''}`)}
    ${fold('bsound', 'Sound', `${{strum1:'strum on 1', quarters:'every beat', pad:'sustained'}[B.pattern]}${B.drums ? ' · drums' : ''}${B.click ? ' · click' : ''}`, `<div class="row"><span class="rl">Feel</span>
      <div class="seg">${[['strum1','Strum on 1'], ['quarters','Every beat'], ['pad','Sustained']].map(([v, t]) => `<button type="button" data-act="bpat" data-v="${v}" aria-pressed="${B.pattern === v}">${t}</button>`).join('')}</div>
      ${B.source === 'lane' ? '<span class="info">Chord lengths come from the Looper.</span>' : ''}<div class="seg"${B.source === 'lane' ? ' hidden' : ''}>${[1, 2, 4].map(n => `<button type="button" data-act="bbpc" data-v="${n}" aria-pressed="${B.bpc === n}">${n} bar${n > 1 ? 's' : ''} each</button>`).join('')}</div></div>
    <div class="row"><label class="chk"><input type="checkbox" id="bDrums" data-act="bdrums"${B.drums ? ' checked' : ''}> Drums</label>
      <label class="chk"><input type="checkbox" id="bClick" data-act="bclick"${B.click ? ' checked' : ''}> Click too</label></div>
    <div class="row"><span class="rl">Loop volume</span><input type="range" id="bVol" min="0.1" max="1" step="0.05" value="${B.vol}" data-act="bvol" aria-label="Loop volume"></div>`)}
    ${fold('bneck', 'On the neck', {tones:'follow the changes', chord:'each chord’s shape', off:'leave it alone'}[neckView()], `<div class="row"><span class="rl">On the neck</span><div class="seg">${[['tones', 'Follow the changes'], ['chord', 'Each chord’s shape'], ['off', 'Leave it alone']].map(([v, t]) => `<button type="button" data-act="bview" data-v="${v}" aria-pressed="${neckView() === v}">${t}</button>`).join('')}</div></div>
    ${neckView() === 'tones' ? `<div class="row"><span class="rl">Scale under the chords</span><div class="seg">${[['best', 'Best for each chord'], ['key', 'One for the whole loop'], ['mine', 'My main layer']].map(([v, t]) => `<button type="button" data-act="bunder" data-v="${v}" aria-pressed="${(B.under || 'best') === v}"${v === 'mine' && !mainScale() ? ' disabled title="Set the main layer to a scale first"' : ''}>${t}</button>`).join('')}</div></div>
    <div class="row"><span class="rl">Where</span><div class="seg">${[['auto', state.layers[0].pos && state.layers[0].visible ? 'My position' : 'Whole neck'], ['low', '0–4'], ['mid', '4–8'], ['high', '7–11'], ['top', '11–15']].map(([v, t]) => `<button type="button" data-act="barea" data-v="${v}" aria-pressed="${(B.area || 'auto') === v}">${t}</button>`).join('')}</div></div>
    ${chordsNow.length ? `<div class="chg">${chordsNow.map((c, k) => { const sc = scaleFor(c), nx = chordsNow[(k + 1) % chordsNow.length]; return `<span><b>${c.name}</b><small>${scaleTitle(sc.root, sc.type)}</small>${chordsNow.length > 1 ? `<small class="ld">${leadText(c, nx)}</small>` : ''}</span>`; }).join('')}</div>
    <span class="opt-note tip">Big notes belong to the chord. Just before each change, dashed rings show the next chord’s 3rd and 7th (its 5th if it has no 7th): land on one as it arrives. Your layers come back when the loop stops.</span>` : ''}` : ''}`)}
    <div class="metro-opts">
      <div class="row" style="justify-content:space-between"><b>Drone</b><button type="button" class="btn" data-act="dstart">${drone.on ? '■ Stop drone' : '▶ Start drone'}</button></div>
      <span class="opt-note tip">A held root note for hearing modes and checking intonation.</span>
      ${fold('drone', 'Adjust', `${pn(DEFAULT[D.root])}${D.fifth ? ' with its 5th' : ''}`, `<div class="row">${[0,1,2,3,4,5,6,7,8,9,10,11].map(pc => `<button type="button" class="chip${D.root === pc ? ' sel' : ''}" data-act="droot" data-v="${pc}">${pn(DEFAULT[pc])}</button>`).join('')}
        <button type="button" class="btn" data-act="dmatch" title="Use the root of the main layer">Match the neck</button></div>
      <div class="row"><div class="seg"><button type="button" data-act="dfifth" data-v="0" aria-pressed="${!D.fifth}">Root</button><button type="button" data-act="dfifth" data-v="1" aria-pressed="${D.fifth}">Root + 5th</button></div>
        <input type="range" id="dVol" min="0.05" max="1" step="0.05" value="${D.vol}" data-act="dvol" aria-label="Drone volume" style="flex:1 1 120px; width:auto"></div>`)}
    </div>
  </div>`;

  // practice log
  const st = logStats(), maxMs = Math.max(60000, ...st.days.map(x => x.ms));
  const bars = st.days.map((x, k) => `<span class="lbar${k === 13 ? ' today' : ''}" title="${x.d.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric'})}: ${fmtMin(x.ms)}"><i style="height:${Math.round(x.ms / maxMs * 100)}%"></i><small>${'SMTWTFS'[x.d.getDay()]}</small></span>`).join('');
  const exRows = (logShowAll ? st.exercises : st.exercises.slice(0, 8)).map(x => `<div class="lrow"><span class="it"><b>${esc(x.title)}</b><small>${x.n} session${x.n > 1 ? 's' : ''} · ${fmtMin(x.ms)} · last ${ago(x.last)}</small></span>
      <span class="lval">${x.best ? (x.first && x.first !== x.best ? `${x.first} → <b>${x.best}</b> bpm` : `<b>${x.best}</b> bpm`) : x.bestQuiz != null ? `best <b>${x.bestQuiz}%</b>` : ''}</span></div>`).join('');
  const recent = practiceLog.slice(-6).reverse().map(e => `<div class="lrow"><span class="it"><b>${esc(e.title)}</b><small>${new Date(e.ts).toLocaleString(undefined, {weekday:'short', hour:'numeric', minute:'2-digit'})}</small></span>
      <span class="lval">${fmtMin(e.ms || 0)}${e.clean ? ` · clean ${e.clean} bpm` : e.bpm ? ` · ${e.bpm} bpm` : ''}${e.quiz ? ` · ${e.quiz.acc}%` : ''}</span></div>`).join('');
  const logCard = `<div class="card">
    <div class="row" style="justify-content:space-between"><b>Practice log</b><span class="info">Saved in this browser</span></div>
    <div class="lstats"><span><b>${fmtMin(st.week)}</b><small>last 7 days</small></span><span><b>${st.streak} day${st.streak === 1 ? '' : 's'}</b><small>streak</small></span><span><b>${fmtMin(st.total)}</b><small>all time</small></span></div>
    <div class="lbars" role="img" aria-label="Minutes practiced on each of the last 14 days">${bars}</div>
    ${practiceLog.length ? `<span class="rl">By exercise · tempo is your clean tempo when marked, otherwise the top metronome tempo</span><div class="lrows">${exRows}</div>
      ${st.exercises.length > 8 ? `<button type="button" class="btn" data-act="logall">${logShowAll ? 'Show fewer' : `Show all ${st.exercises.length}`}</button>` : ''}
      <span class="rl">Recent</span><div class="lrows">${recent}</div>`
      : '<p class="info" style="margin:0">Nothing logged yet. Lesson items, quizzes and metronome sessions over a minute are logged here automatically.</p>'}
    <div class="row"><button type="button" class="btn" data-act="logcopy">Copy backup</button>
      <button type="button" class="btn" data-act="logrestoreshow">Restore from backup</button>
      ${practiceLog.length ? `<button type="button" class="btn" data-act="logclear">${logArmed ? 'Tap again to delete the whole log' : 'Clear log'}</button>` : ''}</div>
    <div class="row" id="restoreRow" hidden><textarea id="restoreText" class="task-in" rows="3" placeholder="Paste a backup here" aria-label="Backup to restore"></textarea><button type="button" class="btn primary" data-act="logrestore">Restore</button></div>
  </div>`;
  // weak spots
  const fam = state.heatFam || 'all', ag = quizAgg(fam);
  const drillType = {notes:'name-note', intervals:'find-interval', ear:'ear-interval', all:'name-note'}[fam];
  const weakCard = `<div class="card qprog">
    <div class="row" style="justify-content:space-between"><b>Progress and weak spots</b><span class="info">From every quiz answer, saved in this browser</span></div>
    <div class="row"><div class="seg">${Object.entries(FAMILIES).map(([k, x]) => `<button type="button" data-act="wfam" data-v="${k}" aria-pressed="${fam === k}">${x.label}</button>`).join('')}</div></div>
    ${ag.n ? progressHtml(fam, ag) : '<p class="info" style="margin:0">No quiz answers yet. Every quiz you take is tracked here, fret by fret.</p>'}
    <div class="row">
      <button type="button" class="btn${heatOn ? ' primary' : ''}" data-act="heat">${heatOn ? 'Hide heatmap' : 'Show heatmap on the neck'}</button>
      ${ag.n ? `<button type="button" class="btn primary" data-act="wdrill" data-v="${drillType}">Drill my weak spots</button>` : ''}
      ${answers.length ? `<button type="button" class="btn" data-act="wclear">${heatArmed ? 'Tap again to reset quiz stats' : 'Reset quiz stats'}</button>` : ''}</div>
  </div>`;
  // tuner
  const tunStr = TUNINGS[state.tuning].midi.map((m, s) => `<button type="button" class="chip" data-act="tunref" data-s="${s}" title="Play the ${strOrd(s)} string reference">${pn(noteName(mod(m)))}<small style="opacity:.6">${Math.floor(m / 12) - 1}</small></button>`).join('');
  const tunerCard = `<div class="card">
    <div class="row" style="justify-content:space-between"><b>Tuner</b><span class="info">${TUNINGS[state.tuning].name.split('  ')[0]} · A = 440 Hz</span></div>
    <div class="tview idle" id="tunerView"></div>
    ${tuner.err ? `<p class="mix-note warn" style="margin:0">${esc(tuner.err)}</p>` : ''}
    <div class="row"><button type="button" class="btn primary big-btn" data-act="${tuner.on ? 'tunstop' : 'tunstart'}">${tuner.on ? '■ Stop tuner' : '🎤 Start tuner'}</button>
      <span class="opt-note">Tune one string at a time in a quiet room. The mic turns off when you stop.</span></div>
    <div class="row"><span class="rl">Reference tones · low to high</span>${tunStr}</div>
  </div>`;
  // tempo test
  const tc = state.ttCfg, tgt = tt || ttTarget(), prevClean = tt ? tt.prev : lastClean(tgt.key);
  const ttCard = `<div class="card">
    <div class="row" style="justify-content:space-between"><b>Tempo test</b><span class="info">${(tt ? tt.auto : tc.judge === 'mic') ? 'The mic grades each pass’s timing. The app climbs the tempo.' : 'You judge each pass. The app climbs the tempo.'}</span></div>
    ${tt ? `<div class="sess">
        <span class="rl" style="color:inherit;opacity:.7">Testing · ${esc(tt.title)}</span>
        <div class="row" style="align-items:baseline"><span class="time">${tt.bpm}</span><span>bpm</span>
          <span class="ttdots">${Array.from({length:tc.need}, (_, k) => `<i class="${k < tt.streak ? 'on' : ''}"></i>`).join('')}</span>
          <small style="opacity:.75">${tt.streak} of ${tc.need} clean${tt.slips ? ` · ${tt.slips} slip${tt.slips > 1 ? 's' : ''}` : ''}${tt.best ? ` · best so far ${tt.best}` : ''}</small></div>
        <div class="row"><button type="button" class="btn primary big-btn tt-ok" data-act="ttclean">✓ Clean</button><button type="button" class="btn big-btn tt-bad" data-act="ttslip">✕ Slipped</button>
          <button type="button" class="btn" data-act="ttend">Finish test</button><button type="button" class="btn" data-act="ttcancel">Cancel</button></div>
        ${tt.auto ? (() => {
          const lp = tt.lastPass, tol = STRICT[tc.strict || 'normal'][0] * 1000;
          if (!lp) return `<small style="opacity:.75">Listening. Play the exercise continuously; every ${tc.bars || 2} bars the mic grades the pass. You can still tap Clean or Slipped to overrule it.</small>`;
          const marks = lp.errs.map((e, k) => e == null ? `<i class="miss" style="left:${(k + 0.5) / lp.errs.length * 100}%"></i>` : `<i style="left:${(k + 0.5) / lp.errs.length * 100}%; top:${50 + Math.max(-48, Math.min(48, e * 1000 / tol * 48))}%"></i>`).join('');
          return `<div class="passrep"><span><b>${lp.clean ? '✓ Clean' : '✕ Slipped'}</b> · ${lp.hits}/${lp.total} notes${lp.extras ? ` · ${lp.extras} extra` : ''}${lp.hits ? ` · ${Math.abs(Math.round(lp.mean * 1000))} ms ${lp.mean >= 0 ? 'late' : 'early'} on average · spread ±${Math.round(lp.sd * 1000)} ms` : ''}</span>
            <span class="tline" title="Each dot is a note: above the line is early, below is late; red marks a missed click">${marks}</span></div>`;
        })() : `<small style="opacity:.75">Play the exercise once through, then tap how it went. ${tc.need} clean in a row raises the tempo by ${tc.step}; ${tc.slips} slips at one tempo end the test.</small>`}</div>`
      : cal ? calPanel()
      : `<div class="row"><span>Exercise: <b>${esc(tgt.title)}</b>${tgt.fromLesson ? ' <small class="opt-note">(current lesson item)</small>' : ''}</span></div>
        ${micT.err ? `<p class="mix-note warn" style="margin:0">${esc(micT.err)}</p>` : ''}
        <div class="row"><button type="button" class="btn primary big-btn" data-act="ttstart">▶ Start tempo test</button>
          <span class="opt-note">${prevClean ? `Last clean: <b>${prevClean} bpm</b>. Starts at ${Math.max(30, prevClean - tc.step * 2)}.` : `Starts at the metronome tempo (${state.metro.bpm} bpm).`}</span></div>
        ${tc.judge === 'mic' && !state.micCal ? '<span class="opt-note"><b>Calibrate first</b>: it’s in Adjust.</span>' : ''}
        ${fold('tt', 'Adjust', `${tc.judge === 'mic' ? 'the mic judges' : 'you judge'} · +${tc.step} bpm after ${tc.need} clean`, `<div class="row"><span class="rl">Who judges each pass</span><div class="seg">
          <button type="button" data-act="ttjudge" data-v="me" aria-pressed="${tc.judge !== 'mic'}">I do (tap)</button>
          <button type="button" data-act="ttjudge" data-v="mic" aria-pressed="${tc.judge === 'mic'}">Mic (timing)</button></div></div>
        ${tc.judge === 'mic' ? `<div class="row"><span class="opt-note">${state.micCal ? `Mic timing calibrated: notes land ${Math.abs(state.micCal.ms)} ms ${state.micCal.ms >= 0 ? 'after' : 'before'} the click (±${state.micCal.sd} ms).` : '<b>Calibrate first</b> so the app knows your phone’s audio delay.'}</span>
            <button type="button" class="btn${state.micCal ? '' : ' primary'}" data-act="calstart">${state.micCal ? 'Recalibrate' : 'Calibrate mic timing'}</button></div>
          <div class="row"><span class="rl">Timing window</span><div class="seg">${Object.entries(STRICT).map(([k, x]) => `<button type="button" data-act="ttstrict" data-v="${k}" aria-pressed="${(tc.strict || 'normal') === k}">${x[1]}</button>`).join('')}</div>
            <span>Bars per pass</span>${stepper('ttbars', tc.bars || 2, 'bars per pass')}</div>
          <p class="opt-note" style="margin:0">Headphones give the best results. Without them the click switches to a high tick the mic ignores. The mic checks that a note starts on every click${state.metro.sub > 1 ? ` and subdivision (${['', '', '8ths', 'triplets', '16ths'][state.metro.sub]})` : ''}, on time, with no more than one extra. It can’t hear whether they were the right notes, so tap Slipped if you fumbled one.</p>` : ''}
        <div class="row"><input type="text" class="task-in" id="ttName" maxlength="60" placeholder="Or name your own, e.g. Spider exercise" aria-label="Exercise name"></div>
        <div class="row"><span>Step</span>${stepper('ttstep', tc.step, 'bpm per step')}<span>bpm · clean passes</span>${stepper('ttneed', tc.need, 'clean passes per step')}<span>· slips allowed</span>${stepper('ttslips', tc.slips, 'slips that end the test')}</div>`)}
        ${state.ttLast ? `<div class="info qres">Last test: <b>${esc(state.ttLast.title)}</b> · ${state.ttLast.best ? `clean at <b>${state.ttLast.best} bpm</b>` : 'no clean tempo'} · ${state.ttLast.passes} passes</div>` : ''}`}
  </div>`;
  // four groups, so one thing at a time fills the screen; the tuner sits apart. ("all" is the old everything-at-once page, kept for testing)
  // the neck first: how well you know it, and the gaps to work on. Plans (a timed lesson, Today, review) wait at the end.
  const PT = [['neck', 'The neck', !!guide || (!!quiz && !!quiz.gap)], ['time', 'Time', metro.on || !!tt || tcOn()], ['play', 'Play', loop.on || drone.on || !!rec], ['train', 'Train', !!quiz && quiz.mode !== 'session' && !quiz.gap], ['plans', 'Plans', s && !s.done]];
  const pt = pgroup(state.ptab);
  const nav = `<div class="ptabs" role="tablist" aria-label="Practice sections">${PT.map(([v, t, live]) => `<button type="button" role="tab" data-act="ptab" data-v="${v}" aria-selected="${pt === v}">${t}${live ? '<i class="live" title="Running"></i>' : ''}</button>`).join('')}<button type="button" role="tab" class="pt-tuner" data-act="ptab" data-v="tuner" aria-selected="${pt === 'tuner'}">Tuner${tuner.on ? '<i class="live" title="Running"></i>' : ''}</button></div>`;
  if (pt === 'neck' && guide) return `<div class="practice one"><div class="pcol">${renderLearn()}</div></div>`;
  if (pt === 'all') return `${nav}<div class="practice"><div class="pcol">${metroCard}${ttCard}${renderTimeCheck()}${tunerCard}${playCard}${renderTakes()}${quizCard}</div><div class="pcol">${lessonCard}${weakCard}${revCard}${logCard}</div></div>`;
  const body = {neck:[Mastery.card(), renderLearnList()], time:[metroCard + ttCard, renderTimeCheck()], play:[playCard, renderTakes()], train:[quizCard + weakCard, logCard], plans:[lessonCard, revCard], tuner:[tunerCard]}[pt];
  return `${nav}<div class="practice ${body.length > 1 ? 'two' : 'one'}">${body.map(c => `<div class="pcol">${c}</div>`).join('')}</div>`;
}
function handlePractice(act, b){
  const v = b.dataset.v, cfg = state.lesson.cfg, items = state.lesson.items;
  const it = b.dataset.id ? items.find(x => x.id === +b.dataset.id) : null;
  // starting something whose card is in another section opens that section
  if (act[0] === 'g' && handleGuide(act, b)) return true;
  if (act[0] === 'c' && act[1] === 'p' && handleCompose(act, b)) return true;
  if ((act[0] === 't' && (act[1] === 'c' || act[1] === 'k')) && handleTime(act, b)) return true;
  if (act[0] === 't' && act[1] === 'b' && handleTab(act, b)) return true;
  if (tc && ['ttstart', 'calstart', 'calself', 'tunstart', 'bstart', 'dstart', 'mtoggle', 'qstart', 'wdrill', 'sessstart', 'sessnext', 'sessprev', 'todaygo', 'todaystart'].includes(act)) tcEnd(true);
  if (rec && ['ttstart', 'calstart', 'calself', 'tunstart', 'tcstart'].includes(act)) { toast('Stop the recording first.'); return true; }
  const goTo = {calstart:state.ptab === 'time' ? 'time' : 'metro', calself:'time', ttstart:'metro', qstart:'quiz', wdrill:'quiz', tunstart:'tuner'}[act];
  if (goTo && state.ptab !== 'all') state.ptab = goTo;
  switch (act) {
    case 'fold': state.folds = Object.assign({}, state.folds, {[v]:!foldOpen(v, !!b.dataset.d)});
      if (!b.classList.contains('fold-h')) { render(); return true; }
      // open in place: rebuilding the panel can lose a phone's scroll position
      panel.querySelectorAll(`.fold-h[data-v="${v}"]`).forEach(h => { const on = foldOpen(v, !!h.dataset.d); h.parentNode.classList.toggle('shut', !on); h.setAttribute('aria-expanded', String(on)); h.lastElementChild.textContent = on ? '▴' : '▾'; });
      save(); return true;
    case 'progopen': circOpen = circOpen === +b.dataset.p ? null : +b.dataset.p;
      panel.querySelectorAll('.prog-h').forEach(h => { const on = circOpen === +h.dataset.p; h.parentNode.classList.toggle('open', on); h.setAttribute('aria-expanded', String(on)); h.lastElementChild.textContent = on ? '▴' : '▾'; });
      return true;
    case 'ptab': state.ptab = v; render(); return true;
    case 'subtab': state.tab = v; render(); return true;
    case 'focusoff': setFocus(false); return true;
    case 'mtoggle': if (metro.on) metroStop(); else metroStart(); render(); return true;
    case 'mbpm': setBpm(state.metro.bpm + +v); return true;
    case 'mtap': tapTempo(); return true;
    case 'mbeats': state.metro.beats = Math.max(1, Math.min(12, state.metro.beats + +v)); render(); return true;
    case 'msub': state.metro.sub = +v; render(); return true;
    case 'mclick': state.metro.clickMode = v; render(); return true;
    case 'qtype': state.quizCfg.type = v; render(); return true;
    case 'qrange': state.quizCfg.range = v; render(); return true;
    case 'qpool': state.quizCfg.pool = v; state.quizCfg.ivs = (v === 'all' ? POOL_ALL : POOL_CORE).slice(); render(); return true;
    case 'qiv': { const q = state.quizCfg, n = +v, has = q.ivs.includes(n); if (has && q.ivs.length <= 1) return true;      // at least one to ask about
      q.ivs = has ? q.ivs.filter(x => x !== n) : q.ivs.concat(n).sort((a, b) => a - b); render(); return true; }
    case 'qlen': state.quizCfg.length = v; render(); return true;
    case 'qstart': quizStart(); return true;
    case 'qstop': quizEnd(); return true;
    case 'qans': quizAnswer(+v); return true;
    case 'qreplay': quizPlay(); return true;
    case 'mlayer': case 'mspan': case 'mgo': case 'mpool': case 'mdshow': case 'mdmark': case 'mdstop': case 'mdmode': return Mastery.handle(act, b);
    case 'cqcfg': ChordQuiz.setCfg(b.dataset.k, v); render(); return true;
    case 'tqcfg': Triads.setCfg(v); render(); return true;
    case 'cqpick': ChordQuiz.pick(v); return true;
    case 'cqkey': ChordQuiz.key(v); return true;
    case 'cqcheck': ChordQuiz.check(); return true;
    case 'micallow': micAllowFlow(); return true;
    case 'avlag': state.avDelay = Math.max(0, Math.min(600, Math.round(avLag() * 1000) + +v)); save(); render(); return true;
    case 'avcal': if (!avCal) avCalStart(); return true;
    // tuner
    case 'tunstart': tunerStart(); return true;
    case 'tunstop': tunerStop(); return true;
    case 'tunref': { const m = TUNINGS[state.tuning].midi[+b.dataset.s]; pluck(m, 0, true); setTimeout(() => pluck(m, 0, true), 1600); return true; }
    // tempo test
    case 'ttstart': ttStart(); return true;
    case 'ttclean': ttMark(true, true); return true;
    case 'ttslip': ttMark(false, true); return true;
    case 'ttjudge': state.ttCfg.judge = v; render(); return true;
    case 'ttstrict': state.ttCfg.strict = v; render(); return true;
    case 'ttbars': state.ttCfg.bars = Math.max(1, Math.min(8, (state.ttCfg.bars || 2) + +v)); render(); return true;
    case 'calstart': case 'calself':
      if (state.tab !== 'practice') { state.tab = 'practice'; const m = $('#menu'); if (m) m.open = false; }
      calStart(act === 'calself'); return true;
    case 'calcancel': if (cal) { metroStop(); Object.assign(state.metro, cal.saved); setBpm(cal.saved.bpm); micTimingStop(); cal = null; } render(); return true;
    case 'ttend': ttEnd(); return true;
    case 'ttcancel': ttEnd(true); toast('Tempo test cancelled, nothing logged'); return true;
    case 'ttstep': state.ttCfg.step = Math.max(1, Math.min(20, state.ttCfg.step + +v)); render(); return true;
    case 'ttneed': state.ttCfg.need = Math.max(1, Math.min(10, state.ttCfg.need + +v)); render(); return true;
    case 'ttslips': state.ttCfg.slips = Math.max(1, Math.min(5, state.ttCfg.slips + +v)); render(); return true;
    case 'qfocus': state.quizCfg.focus = v; render(); return true;
    case 'wfam': state.heatFam = v; render(); return true;
    case 'pgskill': progSkill = v; render(); return true;
    case 'pgdim': progDim = v; render(); return true;
    case 'pgpt': { const c = document.getElementById(b.dataset.for); if (c) c.textContent = b.dataset.cap; document.querySelectorAll('#' + b.dataset.for.replace('cap', 'svg') + ' .pgdot.on').forEach(e => e.classList.remove('on')); const d = b.previousElementSibling; if (d) d.classList.add('on'); return true; }
    case 'heat': heatOn = !heatOn; if (heatOn) { if (quiz) quizEnd(); revealNeck(); } render(); return true;
    case 'heatoff': heatOn = false; render(); return true;
    case 'wdrill':
      heatOn = false; state.quizCfg.focus = 'weak'; state.quizCfg.type = v;
      if (!state.quizCfg.length.startsWith('q')) state.quizCfg.length = 'q10';
      quizStart(); toast('Drilling your weak spots: questions lean toward what you miss'); return true;
    case 'wclear':
      if (!heatArmed) { heatArmed = true; clearTimeout(heatTimer); heatTimer = setTimeout(() => { heatArmed = false; if (state.tab === 'practice') render(); }, 3000); render(); return true; }
      heatArmed = false; answers = []; try { localStorage.setItem(ANSKEY, '[]'); } catch (e) {} toast('Quiz stats reset'); render(); return true;
    // play along
    case 'bview': state.backing.view = v; state.backing.follow = v !== 'off'; render(); return true;
    case 'bunder': state.backing.under = v; render(); return true;
    case 'barea': state.backing.area = v; render(); return true;
    case 'bsrc': state.backing.source = v; refreshLoop(); render(); return true;
    case 'bmode': state.backing.minor = v === '1'; state.backing.prog = 0; refreshLoop(); render(); return true;
    case 'b7': state.backing.style = v; state.backing.sevenths = v === 'sev'; refreshLoop(); render(); return true;
    case 'bbpc': state.backing.bpc = +v; render(); return true;
    case 'bpat': state.backing.pattern = v; render(); return true;
    case 'bstart': if (loop.on) loopStop(); else loopStart(); return true;
    case 'droot': state.drone.root = +v; if (drone.on) droneStart(); render(); return true;
    case 'dfifth': state.drone.fifth = v === '1'; if (drone.on) droneStart(); render(); return true;
    case 'dmatch': state.drone.root = state.layers[0].root; if (drone.on) droneStart(); toast(`Drone set to ${pn(noteName(state.drone.root))}`); render(); return true;
    case 'dstart': if (drone.on) droneStop(); else droneStart(); render(); return true;
    // log
    case 'sessclean': if (state.session && !state.session.done) { state.session.clean = state.metro.bpm; toast(`Marked clean at ${state.metro.bpm} bpm`); render(); } return true;
    case 'logall': logShowAll = !logShowAll; render(); return true;
    case 'logcopy': {
      const text = JSON.stringify({app:'fretboard-atlas', version:2, exported:new Date().toISOString(), log:practiceLog, answers, review, phrases:phrFavs});
      const done = () => toast(`Backup copied: ${practiceLog.length} log entries and ${answers.length} quiz answers. Paste it somewhere safe.`);
      const fallback = () => { const row = $('#restoreRow'), ta = $('#restoreText'); if (row && ta) { row.hidden = false; ta.value = text; ta.select(); } toast('Copying was blocked. The backup is selected in the box below. Copy it from there.'); };
      try { navigator.clipboard.writeText(text).then(done, fallback); } catch (e) { fallback(); }
      return true;
    }
    case 'logrestoreshow': { const row = $('#restoreRow'); if (row) { row.hidden = !row.hidden; if (!row.hidden) $('#restoreText').focus(); } return true; }
    case 'logrestore': {
      const ta = $('#restoreText'); let data;
      try { data = JSON.parse(ta.value); } catch (e) { toast('That backup could not be read. Paste the whole text from Copy backup.'); return true; }
      const entries = Array.isArray(data) ? data : data && Array.isArray(data.log) ? data.log : null;
      if (!entries) { toast('That backup has no practice log in it.'); return true; }
      const seen = new Set(practiceLog.map(e => e.id)); let added = 0;
      entries.forEach(e => { if (e && e.ts && e.key && !seen.has(e.id)) { practiceLog.push(e); added++; } });
      practiceLog.sort((a, b) => a.ts - b.ts); saveLog();
      let addedAns = 0;
      if (data && Array.isArray(data.answers)) {
        const k = a => [a.t, a.q, a.s, a.f, a.iv, a.ci, a.ok].join('|'), have = new Set(answers.map(k));
        data.answers.forEach(a => { if (a && a.t && a.q && !have.has(k(a))) { answers.push(a); addedAns++; } });
        answers.sort((a, b) => a.t - b.t); saveAnswers();
      }
      if (data && data.review && data.review.items && typeof data.review.items === 'object') {
        Object.entries(data.review.items).forEach(([k, r]) => { const cur = review.items[k]; if (r && revItemOk(r.item) && Number.isFinite(r.due) && Number.isInteger(r.lvl) && r.lvl >= 0 && r.lvl < REV_DAYS.length && (!cur || (r.last || 0) > (cur.last || 0))) review.items[k] = r; });
        review.seeded = true; saveReview();
      }
      if (data && Array.isArray(data.phrases)) { const have = new Set(phrFavs.map(phrKey)); data.phrases.filter(phrFavOk).forEach(f => { if (!have.has(phrKey(f))) { have.add(phrKey(f)); phrFavs.push(f); } }); storePhr(); }
      toast(`Restored ${added} log entr${added === 1 ? 'y' : 'ies'}${addedAns ? ` and ${addedAns} quiz answers` : ''}${entries.length - added ? `, skipped ${entries.length - added} already here` : ''}.`); render(); return true;
    }
    case 'logclear':
      if (!logArmed) { logArmed = true; clearTimeout(logTimer); logTimer = setTimeout(() => { logArmed = false; if (state.tab === 'practice') render(); }, 3000); render(); return true; }
      logArmed = false; practiceLog = []; saveLog(); toast('Practice log cleared'); render(); return true;
    case 'qskip':
      if (!quiz || quiz.lock) return true;
      if (quiz.type === 'build-triad') { Triads.giveUp(); render(); return true; }      // shows the shape and counts it missed
      if (QSEQ.includes(quiz.type)) {      // every spot not yet named counts as missed
        const q = quiz.q;
        for (let i = nfCur(q); i >= 0; i = nfCur(q)) { const c = q.cells[i]; recAnswer(Object.assign({ok:false, s:c.s, f:c.f, skip:true}, quiz.type === 'name-around' ? {iv:c.iv} : {pc:mod(TUNINGS[state.tuning].midi[c.s] + c.f)})); q.res.push({ok:false, picked:-1}); quiz.bad++; }
        quiz.lock = true; quiz.reveal = {ok:false}; quizScored(); render(); return true;
      }
      if (quiz.type === 'all-interval' || quiz.type === 'same-pitch') { const q = quiz.q; q.targets.filter(c => !q.found.some(x => x.s === c.s && x.f === c.f)).forEach(c => recAnswer(Object.assign({ok:false, s:c.s, f:c.f, skip:true}, quiz.type === 'same-pitch' ? {pc:q.pc} : {iv:q.iv}))); quiz.bad++; quiz.lock = true; quiz.reveal = {ok:false}; quizScored(); render(); return true; }
      {  // a skip counts as a miss for whatever was asked
        const q = quiz.q;
        if (quiz.type === 'find-note') q.targets.filter(c => !q.found.some(x => x.s === c.s && x.f === c.f)).forEach(c => recAnswer({ok:false, s:c.s, f:c.f, pc:q.pc, skip:true}));
        else if (quiz.type === 'name-note') recAnswer({ok:false, s:q.cell.s, f:q.cell.f, pc:q.pc, skip:true});
        else if (quiz.type === 'name-interval') recAnswer({ok:false, s:q.target.s, f:q.target.f, iv:q.iv, skip:true});
        else if (quiz.type === 'ear-chord') recAnswer({ok:false, ci:q.ci, skip:true});
        else if (quiz.type === 'name-chord') recAnswer({ok:false, ct:q.type, root:q.root, s:q.shape[0].s, f:q.shape[0].f, skip:true});
        else { const c = q.targets && q.targets[0]; recAnswer(Object.assign({ok:false, iv:q.iv, skip:true}, c ? {s:c.s, f:c.f} : {})); }
      }
      quiz.bad++; quiz.lock = true;
      if (quiz.type === 'name-note') quiz.reveal = {ok:false, picked:-1};
      else if (quiz.type === 'name-interval') quiz.reveal = {ok:false, picked:-1};
      else if (quiz.type === 'name-chord') quiz.reveal = {ok:false, said:'skip'};
      quizScored(); render(); return true;
    case 'lpoolall': {
      const all = {scale:LESSON_SCALE_GROUPS.flatMap(g => g[1]), chord:LESSON_CHORD_GROUPS().flatMap(g => g[1]), quiz:Object.keys(QUIZ_TYPES)}[b.dataset.k];
      const list = v === 'all' ? all.slice() : [];
      if (b.dataset.k === 'scale') cfg.scalePool = list; else if (b.dataset.k === 'chord') cfg.chordPool = list; else cfg.quizPool = list;
      render(); return true;
    }
    case 'lall':
      cfg.scales = cfg.chords = cfg.quizzes = true;
      cfg.scalePool = LESSON_SCALE_GROUPS.flatMap(g => g[1]);
      cfg.chordPool = LESSON_CHORD_GROUPS().flatMap(g => g[1]);
      cfg.quizPool = Object.keys(QUIZ_TYPES); cfg.keys = [0,1,2,3,4,5,6,7,8,9,10,11];
      toast('Everything selected: all scales, chord types, quizzes and keys'); render(); return true;
    case 'inggrp': state.ingOpen = state.ingOpen || {}; state.ingOpen[v] = !state.ingOpen[v]; render(); return true;
    case 'lgrp': {
      const groups = b.dataset.k === 'scale' ? LESSON_SCALE_GROUPS : LESSON_CHORD_GROUPS(), ids = (groups[+b.dataset.g] || [, []])[1];
      const key = b.dataset.k === 'scale' ? 'scalePool' : 'chordPool';
      cfg[key] = v === 'all' ? [...new Set(cfg[key].concat(ids))] : cfg[key].filter(id => !ids.includes(id));
      render(); return true;
    }
    case 'lqpool': { const k = cfg.quizPool.indexOf(v); if (k >= 0) cfg.quizPool.splice(k, 1); else cfg.quizPool.push(v); render(); return true; }
    case 'mgplay': state.metro.gap.play = Math.max(1, Math.min(16, state.metro.gap.play + +v)); render(); return true;
    case 'mgrest': state.metro.gap.rest = Math.max(1, Math.min(16, state.metro.gap.rest + +v)); render(); return true;
    case 'mlstep': state.metro.ladder.step = Math.max(1, Math.min(20, state.metro.ladder.step + +v)); render(); return true;
    case 'mlbars': state.metro.ladder.bars = Math.max(1, Math.min(32, state.metro.ladder.bars + +v)); render(); return true;
    case 'mlmax': state.metro.ladder.max = Math.max(40, Math.min(260, state.metro.ladder.max + +v)); render(); return true;
    case 'sesspause': sessPause(); return true;
    case 'sessnext': sessStep(1); return true;
    case 'sessprev': sessStep(-1); return true;
    case 'sessplus': sessAddMinute(); return true;
    case 'sessstop': sessStop(); return true;
    case 'sessstart': if (guide) guideEnd(false); if (items.length) { pvOpen(); sessStart(+v || 0); } return true;
    case 'todaygo': setToday(true); return true;
    case 'todaysee': setToday(false); return true;
    case 'todaymin': state.lesson.todayMin = +v; if (state.lesson.today && !state.session) setToday(false); else render(); return true;
    case 'todaymine': state.lesson.items = (state.lesson.mine || []).filter(x => x.kind === 'text' || revItemOk(x)); state.lesson.mine = null; state.lesson.today = false; render(); return true;
    case 'pvopen': if (state.session) { pvOpen(); render(); } return true;
    case 'pvexit': state.pview = false; render(); return true;
    case 'pvrate': { const s = state.session; if (s && !s.done) { s.rating = s.rating === v ? null : v; render(); } return true; }
    case 'pvrerate': { const x = state.session && (state.session.reps || [])[+b.dataset.k]; if (x && revItemOk(x.item)) { reviewGrade(x.item, v); render(); } return true; }
    case 'revreset':
      if (!revArmed) { revArmed = true; clearTimeout(revTimer); revTimer = setTimeout(() => { revArmed = false; if (state.tab === 'practice') render(); }, 3000); render(); return true; }
      revArmed = false; review = {seeded:true, items:{}}; saveReview(); toast('Review schedule cleared. Your practice log is untouched.'); render(); return true;
    case 'imin': if (it) it.min = Math.max(1, Math.min(90, it.min + +v)); render(); return true;
    case 'ibpm': if (it) it.bpm = it.bpm ? null : state.metro.bpm; render(); return true;
    case 'iroll': {
      if (!it) return true;
      const k = items.indexOf(it), fresh = rollItem(cfg, it);
      if (fresh) { fresh.min = it.min; fresh.bpm = it.bpm; items[k] = fresh; if (state.session && !state.session.done && state.session.idx === k) { loadItem(fresh); } }
      render(); return true;
    }
    case 'imove': {
      const k = items.indexOf(it), to = k + +v; if (k < 0 || to < 0 || to >= items.length) return true;
      items.splice(k, 1); items.splice(to, 0, it);
      if (state.session && !state.session.done) { if (state.session.idx === k) state.session.idx = to; else if (state.session.idx === to) state.session.idx = k; }
      render(); return true;
    }
    case 'idel': {
      const k = items.indexOf(it); if (k < 0) return true;
      items.splice(k, 1);
      const s = state.session;
      if (s && !s.done) { if (!items.length) state.session = null; else if (k < s.idx) s.idx--; else if (k === s.idx) { s.idx = Math.min(s.idx, items.length - 1); s.noLog = true; sessStart(s.idx); return true; } }
      render(); return true;
    }
    case 'iaddneck': { const x = itemFromNeck(); if (!x) { toast('Set the main layer to a scale or chord first.'); return true; } items.push(x); toast(`Added ${itemTitle(x)}`); render(); return true; }
    case 'iaddtask': {
      const inp = $('#newTask'), text = inp ? inp.value.trim() : '';
      if (!text) { toast('Type a task first, e.g. "spider exercise".'); if (inp) inp.focus(); return true; }
      items.push({id:state.lesson.nextItem++, kind:'text', text, min:cfg.minutes, bpm:null}); render(); return true;
    }
    case 'linc': cfg[v] = !cfg[v]; render(); return true;
    case 'lpool': { const pool = b.dataset.k === 'scale' ? cfg.scalePool : cfg.chordPool, k = pool.indexOf(v); if (k >= 0) pool.splice(k, 1); else pool.push(v); render(); return true; }
    case 'lkey': { const pc = +v, k = cfg.keys.indexOf(pc); if (k >= 0) cfg.keys.splice(k, 1); else cfg.keys.push(pc); render(); return true; }
    case 'lkeys': cfg.keys = v === 'all' ? [0,1,2,3,4,5,6,7,8,9,10,11] : [0,2,4,5,7,9,11]; render(); return true;
    case 'lpos': cfg.positions = v === '1'; render(); return true;
    case 'lstyle': cfg.style = v; render(); return true;
    case 'larp': cfg.arpStyle = v; render(); return true;
    case 'lcount': cfg.count = Math.max(1, Math.min(12, cfg.count + +v)); render(); return true;
    case 'lminutes': cfg.minutes = Math.max(1, Math.min(60, cfg.minutes + +v)); render(); return true;
    case 'lgen':
      if (items.length && !lessonArmed) { lessonArmed = true; clearTimeout(lessonTimer); lessonTimer = setTimeout(() => { lessonArmed = false; if (state.tab === 'practice') render(); }, 3000); render(); return true; }
      lessonArmed = false; if (generateLesson()) toast(`New lesson: ${state.lesson.items.length} items, ${state.lesson.items.reduce((a, x) => a + x.min, 0)} min`); render(); return true;
  }
  return false;
}
['#pview', '#todayBtnWrap'].forEach(id => $(id).addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) handlePractice(b.dataset.act, b); }));
// keyboards and page-turner pedals: → / Page Down next, ← / Page Up previous, space pause, Esc exit
document.addEventListener('keydown', e => {
  if (!pvOn() || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const onCtl = e.target.closest && e.target.closest('input, textarea, select');
  if (onCtl) return;
  const go = {ArrowRight:'sessnext', PageDown:'sessnext', ArrowLeft:'sessprev', PageUp:'sessprev', ' ':'sesspause', Escape:'pvexit'}[e.key];
  if (!go || (state.session.done && go !== 'pvexit')) return;
  e.preventDefault(); handlePractice(state.session.done ? 'sessstop' : go, {dataset:{}});
});
document.addEventListener('keyup', e => { if (e.key === ' ' && pvOn() && !(e.target.closest && e.target.closest('input, textarea, select'))) e.preventDefault(); });   // and not also the focused button
$('#legend').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) handlePractice(b.dataset.act, b); });      // the tab's Play, tempo and loop
$('#strip').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) handlePractice(b.dataset.act, b); });
$('#focusBtn').addEventListener('click', () => setFocus(true));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && focusOn() && !e.defaultPrevented) setFocus(false); });
$('#neckHide').addEventListener('click', () => { setNeckHidden(true); toast('Neck hidden. Tap “Show neck” to bring it back.'); });
$('#menusOpen').addEventListener('click', () => setSide('open'));
$('#menusClose').addEventListener('click', () => setSide('closed'));
$('#menusFull').addEventListener('click', () => setSide(side === 'full' ? 'open' : 'full'));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && landQ.matches && side !== 'closed' && !e.defaultPrevented) setSide('closed'); });
/* rotating: start each orientation clean. Browsers differ in which event they send and when the new size is ready, so check on
   all of them and again a little later; only an actual switch redraws. */
let wasLand = landQ.matches, portraitY = 0;
function syncOrient(){
  const land = landQ.matches;
  if (land && !state.rotated) { state.rotated = true; document.body.classList.add('rotated'); save(); }
  if (land !== wasLand) {
    wasLand = land;
    const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur();    // a focused box keeps the keyboard and zoom up
    dragCleanup(); drag = null; eatClick = false;
    ['#menu', '#savesMenu'].forEach(id => { $(id).open = false; });
    clearTimeout(animT); $('#menus').classList.remove('anim');
    if (land) side = 'closed';                     // sideways starts on the neck
    pvSeen = null;                                 // practice view centers the position again
    render();
    if (!land) requestAnimationFrame(() => scrollTo(0, portraitY));
  } else applySide();
  if (land && (scrollY || document.documentElement.scrollTop || document.body.scrollTop)) { scrollTo(0, 0); document.documentElement.scrollTop = document.body.scrollTop = 0; }
}
document.body.classList.toggle('rotated', !!state.rotated);        // the 'turn your phone' hint has done its job
function syncSoon(){ syncOrient(); [120, 400, 900].forEach(ms => setTimeout(syncOrient, ms)); }
landQ.addEventListener('change', syncSoon);
addEventListener('orientationchange', syncSoon);
addEventListener('resize', syncOrient);
addEventListener('pageshow', syncOrient);
addEventListener('scroll', () => { if (!landQ.matches && !wasLand) portraitY = scrollY; }, {passive:true});
$('#neckBar').addEventListener('click', () => { setNeckHidden(false); neck.scrollIntoView({block:'nearest'}); });
$('#menu').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) { e.preventDefault(); handlePractice(b.dataset.act, b); } });
// sliders update live without redrawing the panel, so dragging stays smooth
panel.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.act === 'mrange') setBpm(+el.value);
  else if (el.dataset.act === 'mvol') { state.metro.vol = +el.value; save(); }
  else if (el.dataset.act === 'bvol') { state.backing.vol = +el.value; save(); }
  else if (el.dataset.act === 'dvol') { state.drone.vol = +el.value; droneVolume(); save(); }
});
/* phrase number: the tab follows as you type; typing stops the phrase, and Enter (or leaving the box) picks up again */
panel.addEventListener('input', e => { if (e.target.dataset.act === 'spnum') phrTyped(e.target); });
panel.addEventListener('focusin', e => { if (e.target.dataset.act === 'spnum') e.target.select(); });
panel.addEventListener('focusout', e => { if (e.target.dataset.act === 'spnum') { e.target.value = PHR.n; const L = state.layers[+e.target.dataset.i]; if (phrResume) { phrResume = false; if (L && L.pos && e.target.isConnected) setTimeout(() => { if (!sp.on && L.pos && phraseFor(L).notes.length) scalePlayStart(L, true); }, 250); } } });
panel.addEventListener('keydown', e => { if (e.target.dataset.act !== 'spnum') return; const d = {ArrowUp:1, ArrowDown:-1}[e.key]; if (d) { e.preventDefault(); e.target.value = Math.max(1, Math.min(PHR_MAX, PHR.n + d)); phrTyped(e.target); } else if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
panel.addEventListener('input', e => { if (e.target.id !== 'tbchord') return; tbChordQ = e.target.value; const f = $('#tbfound'); if (f) f.innerHTML = tbFound(tbChordQ); });
panel.addEventListener('keydown', e => {
  if (e.target.id !== 'tbchord' || e.key !== 'Enter') return;
  e.preventDefault(); const h = findChords(e.target.value)[0]; if (!h) return;
  tbChordAdd(h.root, h.type); tbChordQ = ''; tbRender(); const i = $('#tbchord'); if (i) i.focus({preventScroll:true});
});
panel.addEventListener('click', e => { tbShift = e.shiftKey; }, true);      // shift-click selects columns
panel.addEventListener('keydown', e => { if (e.target.id === 'tbsheet') tbKey(e); else if ((e.target.id === 'tbname' || e.target.id === 'tblab' || e.target.id === 'kitname') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
panel.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'fsq') { e.preventDefault(); handleTab('tbfsgo', {dataset:{}}); } else if (e.target.id === 'fskey') { e.preventDefault(); handleTab('tbfskey', {dataset:{}}); } });      // Enter searches Freesound, or saves the key
/* the tab's name and a column's label: saved as typed in, without redrawing (a tap elsewhere would be lost) */
panel.addEventListener('change', e => {
  const T = tbDoc(), id = e.target.id; if (!T || (id !== 'tbname' && id !== 'tblab')) return;
  if (id === 'tbname') { T.name = e.target.value.trim().slice(0, 60) || 'Untitled tab'; storeTabs(); return; }
  const v = e.target.value.trim().slice(0, 24), k = tbc.c; if (!T.cols[k]) return;
  tbEdit(T => { if (v) T.cols[k].lab = v; else delete T.cols[k].lab; });
  const em = panel.querySelector(`.tbc[data-c="${k}"] em`); if (em) em.textContent = v;
});
panel.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'newTask') { e.preventDefault(); handlePractice('iaddtask', e.target); } });
/* Looper chord search: update the results only, so the box keeps focus while typing; Enter adds the top match */
panel.addEventListener('input', e => { if (e.target.id !== 'laneFind') return; state.laneQ = e.target.value; const f = $('#laneFound'); if (f) f.innerHTML = foundHtml(state.laneQ); });
panel.addEventListener('keydown', e => {
  if (e.target.id !== 'laneFind' || e.key !== 'Enter') return;
  e.preventDefault(); const hit = findChords(state.laneQ)[0];
  if (hit && laneAdd([hit])) { strumMidis(chordMidis(hit.root, hit.type), .035, true); state.laneQ = ''; render(); const i = $('#laneFind'); if (i) i.focus(); }
});
/* drag and drop into the Looper, with pointer events so it works with a finger as well as a mouse.
   Sources: [data-drag] = "lane:<index>" (reorder), "pin:<id>", "chord:<root>:<type>". The lane is the drop target. */
let drag = null, eatClick = false;
/* the part of the screen the panel can be seen in: below a neck that stays put, above a tab bar at the bottom */
function dragView(){
  const land = landQ.matches, top = land ? 0 : Math.max(0, Math.min(innerHeight / 2, neck.closest('.neck-wrap') ? neck.closest('.neck-wrap').getBoundingClientRect().bottom : 0));
  const tb = document.querySelector('.menus > .tabs'), r = tb && getComputedStyle(tb).position === 'fixed' ? tb.getBoundingClientRect() : null;
  return {top, bottom:r && r.height ? r.top : innerHeight};
}
function dropAt(x, y){
  document.querySelectorAll('.lane .drop-before, .lane .drop-after, .lane.drop-end, .lane.drop-over').forEach(el => el.classList.remove('drop-before', 'drop-after', 'drop-end', 'drop-over'));
  if (x < 0 || y < 0 || !drag) return null;
  const el = document.elementFromPoint(x, y), near = l => { const r = l.getBoundingClientRect(); return x > r.left - 16 && x < r.right + 16 && y > r.top - 16 && y < r.bottom + 16; };
  let lane = null;
  if (drag.dock && (drag.dock.contains(el) || near(drag.dock))) { if (Math.hypot(x - drag.x, y - drag.y) < 40) return null; lane = drag.dock; }     // the dock may open under the finger: a small slip is not a drop
  else if (el && !el.closest('#neck, .neck-wrap')) lane = [...document.querySelectorAll('#panel .lane')].find(l => l.contains(el) || near(l)) || null;
  if (!lane) return null;
  lane.classList.add('drop-over');
  const slots = [...lane.querySelectorAll('.slot')], rs = slots.map(s => s.getBoundingClientRect());
  let idx = rs.findIndex(r => y < r.top || (y <= r.bottom && x < r.left + r.width / 2));
  if (idx < 0) { idx = slots.length; lane.classList.add('drop-end'); }
  else if (idx && y < rs[idx].top && y >= rs[idx - 1].top) slots[idx - 1].classList.add('drop-after');       // past the end of a row
  else slots[idx].classList.add('drop-before');
  return idx;
}
function dragCleanup(){
  if (!drag) return;
  clearTimeout(drag.timer); cancelAnimationFrame(drag.raf);
  if (drag.ghost) drag.ghost.remove();
  if (drag.dock) drag.dock.remove();
  if (drag.src) drag.src.classList.remove('dragging');
  document.body.classList.remove('is-dragging');
  dropAt(-1, -1);
}
/* the Looper is off the screen (a pin from a lower row): bring a copy of it to the bottom to drop on */
function dragDock(){
  const lane = panel.querySelector('.lane'); if (!lane) return;
  const r = lane.getBoundingClientRect(), v = dragView(); if (r.top >= v.top && r.bottom <= v.bottom) return;
  const d = lane.cloneNode(true), p = panel.getBoundingClientRect();
  d.classList.add('dock'); d.removeAttribute('aria-label');
  d.querySelectorAll('[data-drag]').forEach(x => x.removeAttribute('data-drag'));
  d.querySelectorAll('[style*="visibility"]').forEach(x => x.remove());
  const left = Math.max(8, p.left), right = Math.min(innerWidth - 8, p.right);
  Object.assign(d.style, {left:left + 'px', width:right - left + 'px', bottom:innerHeight - v.bottom + 8 + 'px'});
  document.body.appendChild(d); d.scrollTop = d.scrollHeight; drag.dock = d;
}
function dragBegin(){
  if (drag.src.classList.contains('pin-drag')) drag.src = drag.src.closest('.pin');
  const r = drag.src.getBoundingClientRect(), g = drag.src.cloneNode(true);
  g.classList.add('drag-ghost'); g.removeAttribute('data-drag'); g.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
  const pin = drag.src.classList.contains('pin');       // a card is big: carry a small one just above the pointer
  Object.assign(g.style, {left:(pin ? drag.x - 60 : r.left) + 'px', top:(pin ? drag.y - 112 : r.top) + 'px', width:(pin ? 120 : r.width) + 'px'});
  document.body.appendChild(g); drag.ghost = g; drag.on = true; drag.cx = drag.x; drag.cy = drag.y;
  drag.src.classList.add('dragging'); document.body.classList.add('is-dragging');
  if (!drag.kind.startsWith('lane')) dragDock();
  else {       // a Looper longer than the screen scrolls when you hold a chord at the edge
    const step = () => {
      if (!drag || !drag.on) return;
      const v = dragView(), lane = panel.querySelector('.lane'), r2 = lane && lane.getBoundingClientRect(), sc = landQ.matches ? $('#menus') : window;
      const dy = !r2 ? 0 : drag.cy < v.top + 48 && r2.top < v.top + 8 ? -9 : drag.cy > v.bottom - 48 && r2.bottom > v.bottom - 8 ? 9 : 0;
      if (dy) { sc.scrollBy({top:dy, behavior:'instant'}); drag.idx = dropAt(drag.cx, drag.cy); }
      drag.raf = requestAnimationFrame(step);
    };
    drag.raf = requestAnimationFrame(step);
  }
}
panel.addEventListener('pointerdown', e => {
  const src = e.target.closest('[data-drag]'); if (!src || e.button > 0 || drag) return;
  if (e.target.closest('.slot-acts, .pin-acts, .pin-v')) return;               // the buttons are just buttons
  drag = {src, kind:src.dataset.drag, x:e.clientX, y:e.clientY, on:false, id:e.pointerId};
  // a finger on a card scrolls the page; hold still for a moment to pick the card up
  if (e.pointerType === 'touch' && src.classList.contains('pin')) { const d = drag; d.hold = true; d.timer = setTimeout(() => { if (drag === d && d.hold) { d.hold = false; dragBegin(); try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} } }, 280); }
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (drag.hold) { dragCleanup(); drag = null; return; }       // moved before the hold: it's a scroll
    dragBegin();
  }
  e.preventDefault();
  drag.cx = e.clientX; drag.cy = e.clientY;
  drag.ghost.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px) rotate(-2deg)`;
  drag.idx = dropAt(e.clientX, e.clientY);
}, {passive:false});
document.addEventListener('touchmove', e => { if (drag && drag.on && e.cancelable) e.preventDefault(); }, {passive:false});
panel.addEventListener('contextmenu', e => { if (drag && (drag.on || drag.hold)) e.preventDefault(); });
document.addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; dragCleanup(); drag = null;
  if (!d.on) return;
  eatClick = true; setTimeout(() => { eatClick = false; }, 60);   // a touch screen can send its click a little after the pointerup
  if (d.idx == null) return;                                // dropped outside the lane: nothing changes
  const [kind, a, b] = d.kind.split(':');
  if (kind === 'lane') {
    const from = +a; let to = d.idx; if (from < to) to--;
    if (from !== to) { const [it] = state.lane.splice(from, 1); state.lane.splice(to, 0, it); refreshLoop(); }
  } else if (kind === 'pin') {
    const p = state.pins.find(z => z.id === +a); if (p && laneAdd([pinToLane(p)], d.idx) && d.dock) toast(`${p.name} is chord ${d.idx + 1} in the Looper`);
  } else if (kind === 'chord') {
    const r = +a, hit = findChords(state.laneQ).find(c => c.root === r && c.type === b);
    if (laneAdd([hit || {root:r, type:b, name:chordName(r, b)}], d.idx)) strumMidis(chordMidis(r, b), .035, true);
  }
  render();
});
document.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) { dragCleanup(); drag = null; } });
// a drag ends with a click on whatever it started on; swallow that one
document.addEventListener('click', e => { if (eatClick) { eatClick = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
// offline: the service worker keeps a copy of the app; with a connection you always get the newest version
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}     // ask the browser not to clear the practice data
lessonsToNps();
if (state.guideBack) guideRestore();      // the page closed in the middle of a guide: put the neck back
// small read-only hook for automated tests and the browser console
window.fretboardAtlas = {get state(){ return state; }, tapDest:tbTapDest, tbMerge, tbTrack, tbClipSel, get sheetsOn(){ return tbSheetsOn; }, set sheetsOn(v){ tbSheetsOn = !!v; }, get sheet(){ return tbSh; }, get fabOpen(){ return fabOpen; }, tbDoc, tbTab, tbClean, wamMore:WAM_MORE, env:{at:envAt, shape:envShape, pts:envPts, touch:wamTouch}, mic:{open:openMic, side:micSide, fill:micListFill}, gs:{SND:GSND, buf:gsBuf, bad:gsBad, busy:gsBusy, hooks:gsHooks, load:gsLoad, voice:gsVoice, of:gsOf, swap:tbNeckSwap}, keys:{kst, put:keysPut, voice:keysVoice, end:tbEndOf, clean:keysClean}, wam:{hooks:wamHooks, remember:wamRemember, dockSize:wamDockSize, I:wamI, FX:wamFx, fxList:wamFxList, get all(){ return wamAll; }, set all(v){ wamAll = v; }, load:wamLoad, spans:tbSpans, get cat(){ return wamCat; }, set cat(v){ wamCat = v; }, get show(){ return wamShow; }}, get tbWavErr(){ return tbWavErr; }, midiOf, midiBytes, wavOf, tbEngine, envAt, fxOf, tbLength, tba, tbAudC, tbClipFromTake, tbLanes, DK, drumHit, kitSvg, kitS, kitSet, kitClear, kitNew, kitDelete, kitLoadAll, BUILT, kitBuiltLoad, kitSound, fs, fsSearch, fsUse, get kits(){ return kits; }, get kitHits(){ return kitHits; }, tbText, tbParse, get tbc(){ return tbc; }, get tbp(){ return tbp; }, get tabs(){ return tabs; }, arpShape, scalePositions, scaleRun, chordSemis:t => CHORDS[t].labels.map(semi), rollProgression, makeBuf, pluckRate:m => makeBuf(m).rate, getAudio:() => getAudio(), findChords, loopSlot, snapshot, applySnapshot, snapLink, unb64url, get saves(){ return saves; }, setSide:v => setSide(v), get side(){ return side; }, get landscape(){ return landQ.matches; }, tick:() => { tickUI(); quizTick(); }, get metronomeOn(){ return metro.on; },
  get quiz(){ return quiz; }, clickFor:(t, m) => clickFor(t, m || state.metro), ladderBpm,
  get loop(){ return loop; }, get drone(){ return drone; }, get log(){ return practiceLog; }, progressionChords, phraseFor, phrLoad, get phrFavs(){ return phrFavs; }, phrFavOk, get sp(){ return sp; }, cpAnalyze, cpOptions, cpKeys, cpKind, cpTension, CP_T, cpPlay, analyzeTime, tcSegs, tcNext, get tc(){ return tc; }, set tc(v){ tc = v; }, get tcLast(){ return tcLast; }, set tcLast(v){ tcLast = v; }, tcEnd, get timeLog(){ return timeLog; }, get takes(){ return takes; }, get rec(){ return rec; }, takeBlob, takesLoad, get cal(){ return cal; }, logStats, loopTick, rollItem, npsClean, lessonsToNps, scalePosFor, itemLike, pinVoicings, pinVoicing, pinMidis, backingChords, CHORD_ORDER, GUIDE, guideRef, guideChords, guideLine, get guide(){ return guide; }, LESSON_SCALE_GROUPS, bestScale, guideTones, voiceLead, leadText, homeScale, scalesForChord, followView, loopShape, loopPaint, SCALES_:SCALES, CHORDS_:CHORDS, get review(){ return review; }, set review(v){ review = v; }, reviewGrade, reviewStats, buildToday, quizGrade, itemFromKey,
  get answers(){ return answers; }, quizAgg, weakness, quizNext:() => quizNext(),
  micHelp, micSessionStart, micSessionEnd, openMic, get micUsers(){ return micUsers; }, get audioCtx(){ return ac; },
  detectPitch, tunerFeed, get tuner(){ return tuner; }, get tt(){ return tt; },
  makeOnsetDetector, gradePass, calcLatency, ttAutoCheck, micClickData, get micT(){ return micT; }, get grid(){ return metro.grid; },
  // test seam: a mic-judged tempo test without opening a microphone (grid and onsets are supplied by the test)
  ttBeginSim:(bpm) => { tt = {key:'free', title:'Sim', bpm, start:bpm, streak:0, slips:0, best:null, passes:[], t0:Date.now(), prev:null, auto:true, lastPass:null, passBar:0}; metro.grid = []; micT.onsets = []; render(); }};

/* the Name the chord quiz's typing box: what's typed is kept as it changes, and Enter checks it */
document.addEventListener('input', e => { if (e.target.id === 'cqIn') ChordQuiz.typed(e.target.value); });
document.addEventListener('keydown', e => { if (e.target.id === 'cqIn' && e.key === 'Enter') { e.preventDefault(); ChordQuiz.typed(e.target.value); ChordQuiz.check(); } });
