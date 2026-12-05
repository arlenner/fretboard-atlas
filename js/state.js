/* Fretboard Atlas Â· State: settings and what's on the neck, saved in this browser; saved setups and shared links; layer helpers.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= state ================= */
const KEY = 'fretboard-atlas-v1';
const DEF = {
  tuning:'std', gsnd:'clean', labelMode:'interval', colorBy:'interval', extNames:'auto', pref:'auto', flip:false, lefty:false, sound:true, allNames:false,
  onePerString:true, echoes:true, tab:'layers',
  layers:[{id:1, kind:'scale', root:9, type:'dorian', hidden:[], notes:[], visible:true, color:0}],
  picks:[], tap:null, circle:{i:0, minor:false, sevenths:false, pin:false}, nextId:2,
  pins:[], nextPin:1, pinView:null,
  tabCur:null, tabTrack:0, tabAdv:false, tabPm:false, tabFromCur:false, tabDur:12, tabLoop:true, tabClick:false, tabCount:false,      // Write > Tab: the open tab and how it's written and played
  playCfg:{bpm:90, per:4, dir:'up', loop:false, tone:'ring'},     // playing a scale or arpeggio: tempo, notes per beat, direction, ring/staccato/muted
  metro:{bpm:80, beats:4, sub:1, accent:true, vol:0.8, clickMode:'all',
    gap:{on:false, play:2, rest:2}, ladder:{on:false, step:5, bars:4, max:140}},
  mastery:{layer:'notes', span:'12', show:true},
  quizCfg:{type:'find-note', range:'0-12', pool:'core', length:'q10', cq:{set:'sev', show:'iv', ans:'mc'}},
  backing:{source:'prog', key:0, minor:false, prog:0, sevenths:false, style:'color', bpc:1, pattern:'strum1', drums:true, click:false, follow:true, vol:0.8},
  drone:{root:2, fifth:true, vol:0.35},
  ttCfg:{step:4, need:3, slips:2, judge:'me', strict:'normal', bars:2}, ttLast:null, micCal:null, avDelay:0,
  quizBest:{}, quizLast:null,
  lane:[],          // the Looper: [{root, type, name, bars, shape?, tuning?}]
  lesson:{items:[], nextItem:1, auto:true, cfg:{
    scales:true, chords:true,
    scalePool:['ionian','dorian','mixolydian','aeolian','majPent','minPent','blues'],
    chordPool:['maj','min','7','maj7','m7','m7b5'],
    keys:[0,1,2,3,4,5,6,7,8,9,10,11], positions:true, style:'nps', arpStyle:'box', count:4, minutes:5,
    quizzes:true, quizPool:['find-note','name-note','find-interval','name-interval','ear-interval','ear-chord','ear-find'], v:3}},
  session:null
};
const MAX_PINS = 32;
const clone = o => JSON.parse(JSON.stringify(o));
let state = clone(DEF);
try {
  const s = JSON.parse(localStorage.getItem(KEY));
  if (s && Array.isArray(s.layers) && s.layers.length) state = Object.assign(clone(DEF), s);
} catch (e) {}
function fixSub(){ const o = state.lastSub || {}; state.lastSub = {explore:o.explore === 'finder' ? 'finder' : 'layers', write:['circle', 'tab'].includes(o.write) ? o.write : 'pins'}; }
/* something saved: Google sync picks it up soon (sync.js; before it has loaded, nothing to do) */
function syncDirty(){ try { if (SYNC && SYNC.linked) syncSoon(4000); } catch (e) {} }
function normState(){
state.layers = state.layers.filter(L => L && ['intervals','chord','scale','notes'].includes(L.kind)).slice(0, 4);
if (!state.layers.length) state.layers = clone(DEF.layers);
state.layers.forEach(L => {
  if (L.kind === 'chord' && !CHORDS[L.type]) L.type = 'maj';
  if (L.kind === 'scale' && !SCALES[L.type]) L.type = 'ionian';
  L.hidden = L.hidden || []; L.notes = L.notes || [];
});
if (!TUNINGS[state.tuning]) state.tuning = 'std'; if (!GSND[state.gsnd] || GSND[state.gsnd].bass) state.gsnd = 'clean';
if (typeof state.micIn !== 'string' || state.micIn.length > 300) state.micIn = ''; if (!['both', '1', '2'].includes(state.micCh)) state.micCh = 'both'; if (!state.recQv) { state.recQ = 'wav'; state.recQv = 1; }      // recordings: lossless from now on (once; then as chosen)
if (!['wav', 'high', 'std'].includes(state.recQ)) state.recQ = 'wav';      // the recording input
if (!state.recLat || typeof state.recLat !== 'object' || Array.isArray(state.recLat)) state.recLat = {};      // the recording delay measured for each input (ms)
state.pins = (Array.isArray(state.pins) ? state.pins : []).filter(p => p && (p.type == null || CHORDS[p.type]));
if (!['layers','finder','circle','pins','tab','practice'].includes(state.tab)) state.tab = 'layers';
fixSub();
state.metro = Object.assign(clone(DEF.metro), state.metro || {});
state.metro.gap = Object.assign(clone(DEF.metro.gap), state.metro.gap || {});
state.metro.ladder = Object.assign(clone(DEF.metro.ladder), state.metro.ladder || {});
if (state.ptab === 'today' || state.ptab === 'lesson') state.ptab = 'neck';      // Practice opens on the neck now; the timed lesson lives under Plans
state.quizCfg = Object.assign(clone(DEF.quizCfg), state.quizCfg || {});
// the intervals the interval quizzes ask about, picked one by one (before, a Core or All switch; Core now has the 2 as well)
{ const q = state.quizCfg, ok = Array.isArray(q.ivs) ? [...new Set(q.ivs.filter(n => Number.isInteger(n) && n >= 1 && n <= 11))].sort((a, b) => a - b) : [];
  q.ivs = ok.length ? ok : q.pool === 'all' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [2, 3, 4, 5, 7, 9, 10, 11]; }
state.quizBest = state.quizBest || {};
// loops saved before the Triads / 7ths / Colorful switch: a 7ths choice stays 7ths (triads were the old default, so those get the new colorful default)
if (state.backing && !state.backing.style && state.backing.sevenths) state.backing.style = 'sev';
state.backing = Object.assign(clone(DEF.backing), state.backing || {});
state.playCfg = Object.assign(clone(DEF.playCfg), state.playCfg || {});
state.lane = (Array.isArray(state.lane) ? state.lane : []).filter(it => it && CHORDS[it.type]).slice(0, 32);
state.circle = Object.assign(clone(DEF.circle), state.circle || {});
state.drone = Object.assign(clone(DEF.drone), state.drone || {});
state.ttCfg = Object.assign(clone(DEF.ttCfg), state.ttCfg || {});
state.lesson = Object.assign(clone(DEF.lesson), state.lesson || {});
if (state.lesson.cfg && state.lesson.cfg.style && !state.lesson.cfg.arpStyle) state.lesson.cfg.arpStyle = state.lesson.cfg.style;      // arpeggios used to share the scales' setting
state.lesson.cfg = Object.assign(clone(DEF.lesson.cfg), state.lesson.cfg || {});
// quizzes became a regular ingredient (on by default); older saved settings had them off
if ((state.lesson.cfg.v || 0) < 2) state.lesson.cfg.quizzes = true;
// v3 added ear-training quizzes to the default quiz pool
if ((state.lesson.cfg.v || 0) < 3) { ['ear-interval','ear-chord','ear-find'].forEach(k => { if (!state.lesson.cfg.quizPool.includes(k)) state.lesson.cfg.quizPool.push(k); }); }
state.lesson.cfg.v = 3;
state.lesson.items = (state.lesson.items || []).filter(it => it && (it.kind === 'text' || it.kind === 'quiz' || (it.kind === 'scale' && SCALES[it.type]) || (it.kind === 'chord' && CHORDS[it.type])));
}
normState();
// a session that was running when the page closed comes back paused, with its time left intact
if (state.session && !state.session.done) {
  if (!state.lesson.items[state.session.idx]) state.session = null;
  else if (!state.session.paused) { state.session.paused = true; state.session.remaining = Math.max(0, state.session.endsAt - Date.now()); }
}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} syncDirty(); }

/* ================= saved setups: named snapshots of what's on the neck, the pins and the Looper; also as a link ================= */
const SAVEKEY = 'fretboard-atlas-saves';
const SNAP_KEYS = ['layers', 'picks', 'readName', 'tuning', 'labelMode', 'colorBy', 'extNames', 'pref', 'flip', 'lefty', 'allNames', 'tab', 'circle', 'pins', 'nextPin', 'nextId', 'lane', 'backing', 'playCfg'];
let saves = [];
try { saves = JSON.parse(localStorage.getItem(SAVEKEY)) || []; if (!Array.isArray(saves)) saves = []; } catch (e) { saves = []; }
const storeSaves = () => { try { localStorage.setItem(SAVEKEY, JSON.stringify(saves)); syncDirty(); return true; } catch (e) { toast('Could not save: the browser storage is full.'); return false; } };
function snapshot(){
  const o = {v:1};
  SNAP_KEYS.forEach(k => { if (state[k] !== undefined) o[k] = clone(state[k]); });
  o.bpm = state.metro.bpm;
  if (o.circle) delete o.circle.pin;
  return o;
}
/* put a snapshot back, checking everything in it the way a saved session is checked at start-up */
function applySnapshot(o){
  if (!o || !Array.isArray(o.layers) || !o.layers.length) return false;
  if (sp.on) scalePlayStop(true);
  if (loop.on) loopStop();
  if (quiz) quizEnd(true);
  SNAP_KEYS.forEach(k => { if (o[k] !== undefined) state[k] = clone(o[k]); });
  state.layers = state.layers.filter(L => L && ['intervals','chord','scale','notes'].includes(L.kind)).slice(0, 4);
  if (!state.layers.length) state.layers = clone(DEF.layers);
  state.layers.forEach(L => {
    if (L.kind === 'chord' && !CHORDS[L.type]) L.type = 'maj';
    if (L.kind === 'scale' && !SCALES[L.type]) L.type = 'ionian';
    L.hidden = Array.isArray(L.hidden) ? L.hidden : []; L.notes = Array.isArray(L.notes) ? L.notes : []; L.root = mod(+L.root || 0);
  });
  if (!TUNINGS[state.tuning]) state.tuning = 'std';
  state.pins = (Array.isArray(state.pins) ? state.pins : []).filter(p => p && (p.type == null || CHORDS[p.type]));
  state.lane = (Array.isArray(state.lane) ? state.lane : []).filter(it => it && CHORDS[it.type]).slice(0, 32);
  state.picks = Array.isArray(state.picks) ? state.picks.filter(p => p && p.s >= 0 && p.s < TUNINGS[state.tuning].midi.length && p.f >= 0 && p.f <= 24) : [];
  if (!['layers','finder','circle','pins','tab','practice'].includes(state.tab)) state.tab = 'layers';
  fixSub();
  state.circle = Object.assign(clone(DEF.circle), state.circle || {});
  state.backing = Object.assign(clone(DEF.backing), state.backing || {});
  state.playCfg = Object.assign(clone(DEF.playCfg), state.playCfg || {}); phrLoad();
  state.nextId = Math.max(+state.nextId || 1, ...state.layers.map(L => (+L.id || 0) + 1));
  state.nextPin = Math.max(+state.nextPin || 1, ...state.pins.map(p => (+p.id || 0) + 1), 1);
  if (o.bpm) state.metro.bpm = Math.max(30, Math.min(260, +o.bpm || state.metro.bpm));
  state.pinView = null; state.compare = null; state.tap = null;
  return true;
}
/* a name that says what's in it: "A Prometheus + A9 chord · Looper: Am7 D9 G7alt · 4 pins" */
function autoSaveName(){
  const ls = state.layers.filter(L => L.visible !== false).map(layerTitle), parts = [ls.join(' + ') || layerTitle(state.layers[0])];
  if (state.lane.length) parts.push('Looper: ' + state.lane.slice(0, 4).map(it => it.name).join(' ') + (state.lane.length > 4 ? ' …' : ''));
  if (state.pins.length) parts.push(state.pins.length + ' pin' + (state.pins.length > 1 ? 's' : ''));
  return parts.join(' · ').replace(/<[^>]+>/g, '').slice(0, 90);
}
// links: the snapshot as URL-safe base64 in the #hash, so it never reaches a server
const b64url = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const snapLink = snap => location.href.split('#')[0] + '#s=' + b64url(JSON.stringify(snap));
function copyText(text, okMsg){
  const fallback = () => { const box = $('#savesLink'); if (box) { box.hidden = false; box.value = text; box.focus(); box.select(); } toast('Copy the link from the box'); };
  try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => toast(okMsg), fallback); return; } } catch (e) {}
  fallback();
}
let saveDelArmed = null;
function renderSaves(){
  const box = $('#savesPop'); if (!box) return;
  const when = ts => new Date(ts).toLocaleDateString(undefined, {month:'short', day:'numeric'}) + ' ' + new Date(ts).toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'});
  box.innerHTML = `<label>Save what's on screen as
      <span class="save-row"><input type="text" id="saveName" maxlength="90" value="${esc(autoSaveName())}" aria-label="Name for this setup"><button type="button" class="btn primary" data-sact="save">Save</button></span></label>
    <button type="button" class="btn" data-sact="link">🔗 Copy a link to this setup</button>
    <input type="text" id="savesLink" class="sel" readonly hidden aria-label="Link to this setup">
    <span class="hint">Saves keep the layers and overlays, picked notes, circle key and rolled progression, pins, the Looper, tempo and tuning. A link opens the same setup on any device.</span>
    ${saves.length ? `<div class="saves-list">${saves.slice().reverse().map(sv => `<div class="save-item">
        <button type="button" class="save-load" data-sact="load" data-id="${sv.id}"><b>${esc(sv.name)}</b><small>${when(sv.ts)}</small></button>
        <span class="save-acts"><button type="button" class="ib" data-sact="update" data-id="${sv.id}" title="Replace with what's on screen now" aria-label="Update ${esc(sv.name)} with what's on screen">⟳</button><button type="button" class="ib" data-sact="slink" data-id="${sv.id}" title="Copy a link" aria-label="Copy a link to ${esc(sv.name)}">🔗</button><button type="button" class="ib${saveDelArmed === sv.id ? ' armed' : ''}" data-sact="del" data-id="${sv.id}" aria-label="${saveDelArmed === sv.id ? 'Tap again to delete' : 'Delete'} ${esc(sv.name)}">${saveDelArmed === sv.id ? 'Delete?' : '✕'}</button></span></div>`).join('')}</div>`
      : '<span class="hint">Nothing saved yet.</span>'}`;
}
function saveAction(act, id){
  const sv = saves.find(x => x.id === id);
  if (act === 'save') {
    const name = (($('#saveName') || {}).value || '').trim() || autoSaveName();
    saves.push({id:Date.now() + Math.floor(Math.random() * 1000), name, ts:Date.now(), snap:snapshot()});
    if (saves.length > 60) saves = saves.slice(-60);
    if (storeSaves()) toast(`Saved “${name}”`);
  } else if (act === 'load' && sv) {
    if (applySnapshot(sv.snap)) { $('#savesMenu').open = false; render(); revealNeck(); toast(`Loaded “${sv.name}”`); }
  } else if (act === 'update' && sv) { sv.snap = snapshot(); sv.ts = Date.now(); if (storeSaves()) toast(`Updated “${sv.name}”`); }
  else if (act === 'link') copyText(snapLink(snapshot()), 'Link copied');
  else if (act === 'slink' && sv) copyText(snapLink(sv.snap), `Link to “${sv.name}” copied`);
  else if (act === 'del' && sv) {
    if (saveDelArmed !== id) { saveDelArmed = id; setTimeout(() => { if (saveDelArmed === id) { saveDelArmed = null; renderSaves(); } }, 3000); }
    else { saves = saves.filter(x => x.id !== id); saveDelArmed = null; storeSaves(); }
  }
  if (act !== 'load') renderSaves();
}
/* opened from a link: load it (it's not saved until you save it) and tidy the address bar */
function openLinkedSetup(){
  const m = /#s=([A-Za-z0-9_-]+)/.exec(location.hash); if (!m) return;
  try { if (applySnapshot(JSON.parse(unb64url(m[1])))) { render(); setTimeout(() => toast('Opened a shared setup. Save it (Saved menu) to keep it.'), 50); } else toast('That link has no setup in it.'); }
  catch (e) { toast('That link could not be read.'); }
  try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) {}
}

/* ================= layer helpers ================= */
function layerLabels(L){
  if (L.kind === 'intervals') return INTERVALS;
  if (L.kind === 'chord') return CHORDS[L.type].labels;
  if (L.kind === 'scale') return SCALES[L.type].labels;
  return [];
}
const layerRoot = L => rootName(L.root, layerLabels(L));
function layerMap(L){
  const m = new Map();
  if (L.kind === 'notes') { L.notes.forEach(pc => m.set(pc, {label:null, name:noteName(pc), isRoot:false})); return m; }
  const rn = layerRoot(L);
  layerLabels(L).forEach(l => {
    if (L.hidden.includes(l)) return;
    const pc = mod(L.root + semi(l));
    if (!m.has(pc)) m.set(pc, {label:l, name:spell(rn, l), isRoot:l === '1'});
  });
  return m;
}
function layerTitle(L){
  const rn = pn(layerRoot(L));
  if (L.kind === 'intervals') return rn + ' intervals';
  if (L.kind === 'chord') return rn + CHORDS[L.type].sym + ' chord';
  if (L.kind === 'scale') return scaleTitle(L.root, L.type);
  return 'Custom notes';
}
function layerFilterText(L){
  if (L.kind === 'notes') return L.notes.map(pc => pn(noteName(pc))).join(' ') || 'none picked';
  if (!L.hidden.length) return '';
  const shown = layerLabels(L).filter(l => !L.hidden.includes(l)).map(pl);
  return shown.length ? 'only ' + shown.join(', ') : 'all hidden';
}
const colOf = i => 'var(--l' + state.layers[i].color + ')';
const byIv = () => state.colorBy === 'interval';
/* shape per scale degree, in a 0–100 box (slightly overshooting so pointed shapes look as big as round ones) */
const SHAPE_PATHS = {
  1:'M26 4H74A22 22 0 0 1 96 26V74A22 22 0 0 1 74 96H26A22 22 0 0 1 4 74V26A22 22 0 0 1 26 4Z',
  2:'M50 -2L103 93H-3Z',
  3:'M2 50A48 48 0 1 0 98 50A48 48 0 1 0 2 50Z',
  4:'M50 0L101 38L82 98H18L-1 38Z',
  5:'M50 -5L105 50L50 105L-5 50Z',
  6:'M-3 7H103L50 102Z',
  7:'M25 4H75L101 50L75 96H25L-1 50Z'
};
const SHAPE_NAMES = {1:'square', 2:'triangle', 3:'circle', 4:'pentagon', 5:'diamond', 6:'down-triangle', 7:'hexagon'};
const degOf = l => l == null ? 3 : ((lab(l).n - 1) % 7) + 1;
const shapeSvg = deg => `<svg class="shp" viewBox="0 0 100 100" aria-hidden="true"><path class="o" d="${SHAPE_PATHS[deg]}"/><path class="f" d="${SHAPE_PATHS[deg]}"/></svg>`;
const ivCol = l => l == null ? 'var(--neutral)' : 'var(--i' + semi(l) + ')';
/* swatch for a layer: its colour in layer mode; filled (main) or hollow (overlay) ink circle in interval mode */
const swatch = (i, cls) => byIv()
  ? `<${cls === 'sw' ? 'span' : 'i'} class="${cls === 'sw' ? 'sw' : ''}${i > 0 ? ' hollow' : ''}" style="--c:var(--ink)"></${cls === 'sw' ? 'span' : 'i'}>`
  : `<${cls === 'sw' ? 'span' : 'i'} class="${cls === 'sw' ? 'sw' : ''}" style="--c:${colOf(i)}"></${cls === 'sw' ? 'span' : 'i'}>`;

