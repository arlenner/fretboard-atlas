/* Fretboard Atlas Â· Tab and tracks: the tab model, tracks, mixer, effects, envelopes, the sound engine, plugins, keys, drums, export.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= Tab: write your own, a column at a time =================
   A tab is columns in order. Each column lasts d ticks (24 a beat, so dotted notes and triplets come out whole)
   and holds at most one note a string; no notes is a rest. A note can be hammered, pulled, slid into, bent, shaken or dead. */
const TABKEY = 'fretboard-atlas-tabs-v1', TQ = 24, TMAX = 2000;
const TBASE = [[96, '1/1', 'Whole note', 'W'], [48, '1/2', 'Half note', 'H'], [24, '1/4', 'Quarter note', 'Q'], [12, '1/8', '8th note', 'E'], [6, '1/16', '16th note', 'S'], [3, '1/32', '32nd note', 'T']];
const TSYM = {96:'1', 48:'½', 24:'¼', 12:'⅛', 6:'16', 3:'32'};
const TTECH = {h:['h', 'Hammer-on'], p:['p', 'Pull-off'], s:['/', 'Slide into it'], b:['b', 'Bend it up a whole step'], v:['~', 'Vibrato'], x:['x', 'Dead (muted) note'], n:['<>', 'Natural harmonic: touch the string over the fret wire, not pressing it down'], a:['PH', 'Pinch harmonic: catch the string with the thumb as you pick']};
/* what a natural harmonic sounds, above the open string, by fret (where there is one); a pinch harmonic, an octave and a fifth over the note */
const TB_NH = {3:31, 4:28, 5:24, 7:19, 9:28, 12:12, 16:28, 19:19, 24:24};
const tbHarmPitch = (q, tun) => { const o = (tun || TUNINGS[state.tuning].midi)[q.s]; return q.t === 'n' ? o + (TB_NH[q.f] || 12) : o + q.f + 19; };
const tbDec = d => { for (const [b] of TBASE) { if (d === b) return {b, m:''}; if (d === b * 1.5) return {b, m:'dot'}; if (d === b * 2 / 3) return {b, m:'tri'}; } return null; };
const tbLenName = d => { const x = tbDec(d); return x ? TBASE.find(z => z[0] === x.b)[2].replace(' note', '').toLowerCase() + (x.m === 'dot' ? ', dotted' : x.m === 'tri' ? ' triplet' : '') : (d / TQ).toFixed(2).replace(/\.?0+$/, '') + ' beats'; };
const tbDurOk = d => Number.isInteger(d) && !!tbDec(d);
const tbMake = (b, m) => m === 'dot' ? b * 1.5 : m === 'tri' ? b * 2 / 3 : b;
const tbFit = d => { let best = 6; for (const [b] of TBASE) for (const m of ['', 'dot', 'tri']) { const x = tbMake(b, m); if (x <= d && x > best) best = x; } return best; };
/* ---- other tracks in a tab: drums (a bass will be next). A drum note is {s: the drum, f:0}, so the editor's columns,
   lengths, selection and undo work the same on them. DROWS: the drum sheet, top to bottom. ---- */
const DK = [{id:'bd', name:'Kick', sh:'BD', sym:'o'}, {id:'sn', name:'Snare', sh:'SN', sym:'o'}, {id:'hh', name:'Hi-hat', sh:'HH', sym:'x'}, {id:'oh', name:'Open hi-hat', sh:'OH', sym:'o'},
  {id:'t1', name:'High tom', sh:'T1', sym:'o'}, {id:'t2', name:'Low tom', sh:'T2', sym:'o'}, {id:'ft', name:'Floor tom', sh:'FT', sym:'o'}, {id:'cr', name:'Crash', sh:'CR', sym:'X'}, {id:'rd', name:'Ride', sh:'RD', sym:'x'}];
const DROWS = [7, 8, 3, 2, 4, 5, 6, 1, 0];
const TB_KINDS = {gtr:'Guitar', drums:'Drums', audio:'Audio', wam:'Instrument', keys:'Keys'};
/* used when saved tabs are read in, at the start: so they're here, before that */
const FX_DEF = {filter:{on:false, type:'lowpass', f:8000, q:0.7}, eq:{on:false, lo:0, mid:0, hi:0}, drive:{on:false, amt:0.3}, comp:{on:false, th:-18, ratio:4}, delay:{on:false, sync:'8d', fb:0.35, mix:0.25}, reverb:{on:false, size:2, mix:0.25}, lim:{on:false, gain:0, ceil:-1, rel:0.15}};
/* the master channel: the whole mix goes through it. A new song's master has a limiter on it, so it never clips. */
const MST_FX = {chain:[{id:1, k:'lim'}]};
let mstOn = false;      // the master is the one picked (its effects and envelopes are the ones shown)
const FX_SYNC = {'4':1, '8':0.5, '8d':0.75, '16':0.25, '4t':2 / 3};
const FX_MAXP = 12, FX_MAXPLUG = 6;      // pedals on a track, and how many of them can be plugins
const ENV_P = {vol:['Volume', 0, 1.5, 1], pan:['Pan', -1, 1, 0], cut:['Filter', 40, 18000, 8000], drv:['Drive', 0, 1, 0.3], dly:['Delay', 0, 1, 0.25], rev:['Reverb', 0, 1, 0.25], pitch:['Pitch', -1200, 1200, 0]};      // pitch in cents: an octave either way
function wamOk(u){ return typeof u === 'string' && /^https:\/\/[^\s"'<>]+\.m?js(\?[^\s"'<>]*)?$/i.test(u) && u.length <= 500; }
function tbCleanCols(cs, dr){
  return (Array.isArray(cs) ? cs : []).slice(0, TMAX).filter(c => c && tbDurOk(c.d)).map(c => {
    const seen = new Set(), raw = (Array.isArray(c.n) ? c.n : []).filter(q => q && num(q.s, 0, dr ? DK.length - 1 : 5, -1) >= 0 && (dr || num(q.f, 0, 24, -1) >= 0) && !seen.has(q.s) && seen.add(q.s));
    const n = dr ? raw.map(q => Object.assign({s:q.s, f:0}, q.t === 'g' || q.t === 'a' ? {t:q.t} : {})) : raw.map(q => Object.assign({s:q.s, f:q.f}, TTECH[q.t] ? {t:q.t} : {}, q.t !== 'x' && num(q.len, 1, 9999, 0) ? {len:q.len} : {}, q.dy === 'g' || q.dy === 'a' ? {dy:q.dy} : {}, q.at === 'T' || q.at === 'P' ? {at:q.at} : {}));
    return Object.assign({d:c.d, n}, typeof c.lab === 'string' && c.lab.trim() ? {lab:c.lab.trim().slice(0, 24)} : {}, !dr && c.pm === true ? {pm:true} : {});
  });
}
/* ---- clips: a track's notes are in clips, each with its own start (ticks), so a song is laid out like a DAW's: a verse
   here, the chorus there, a fill in bar 16. clip: {id, at, cols} (a neck or drum track; a drum clip may be a step pattern,
   seq) or {id, at, notes} (keys). The tab's own guitar keeps its clips in T.gclips; an audio track's clips are slices of takes.
   Code that knows only one clip still works: a track (and the tab, for its guitar) answers .cols, .notes, .seq and .at
   (.gat) with its first clip's. Those aren't saved; but saved tabs keep a copy of the first clip there too, so an older
   version of the app (on another device, say) still opens them. ---- */
const TB_CF = ['cols', 'notes', 'seq', 'at'], tbLiveDone = new WeakSet();
const tbMkClip = (kind, id, at) => Object.assign({id:id || 1}, at ? {at} : {}, kind === 'keys' ? {notes:[]} : {cols:[]});
/* the first clip's field, as the track's own (it makes the clip if there's none yet) */
function tbAcc(o, list, f, name, kind){
  Object.defineProperty(o, name || f, {configurable:true, enumerable:false,
    get(){ const c = list()[0]; return !c ? (f === 'cols' || f === 'notes' ? [] : f === 'at' ? 0 : undefined) : f === 'at' ? c.at || 0 : c[f]; },
    set(v){ const L = list(); if (!L.length) L.push(tbMkClip(kind())); const c = L[0]; if (v === undefined || (f === 'at' && !v)) delete c[f]; else c[f] = v; }});
}
function tbLiveTrack(tr){
  if (!tr || typeof tr !== 'object' || tr.kind === 'audio' || tbLiveDone.has(tr)) return tr; tbLiveDone.add(tr);
  if (!Array.isArray(tr.clips) || !tr.clips.length) {      // an older track: one stream of notes, from where it starts
    const c = Object.assign({id:1}, tr.at ? {at:tr.at} : {}, tr.kind === 'keys' ? {notes:Array.isArray(tr.notes) ? tr.notes : []} : {cols:Array.isArray(tr.cols) ? tr.cols : []}, tr.seq ? {seq:tr.seq} : {}); tr.clips = [c]; }
  TB_CF.forEach(f => { delete tr[f]; tbAcc(tr, () => tr.clips, f, f, () => tr.kind); });
  Object.defineProperty(tr, 'toJSON', {configurable:true, enumerable:false, value(){ const o = Object.assign({}, this), c = this.clips[0] || {};      // and its first clip's notes where an older version looks for them
    if (this.kind === 'keys') o.notes = c.notes || []; else o.cols = c.cols || []; if (c.at) o.at = c.at; if (c.seq) o.seq = c.seq; return o; }});
  return tr;
}
function tbLive(T){
  if (!T || typeof T !== 'object') return T;
  if (!tbLiveDone.has(T)) { tbLiveDone.add(T);
    if (!Array.isArray(T.gclips) || !T.gclips.length) T.gclips = [Object.assign({id:1}, T.gat ? {at:T.gat} : {}, {cols:Array.isArray(T.cols) ? T.cols : []})];
    delete T.cols; delete T.gat; tbAcc(T, () => T.gclips, 'cols', 'cols', () => 'gtr'); tbAcc(T, () => T.gclips, 'at', 'gat', () => 'gtr');
    Object.defineProperty(T, 'toJSON', {configurable:true, enumerable:false, value(){ const o = Object.assign({}, this), c = this.gclips[0] || {}; o.cols = c.cols || []; if (c.at) o.gat = c.at; return o; }}); }
  (T.tracks || []).forEach(tbLiveTrack);
  return T;
}
/* a lane's clips, as one stream to play (or measure, or draw): each clip at its start, rests between, and a clip that
   runs into the next stops there (the later one wins, as in a DAW) */
function tbMerge(kind, clips){
  const cs = (clips || []).filter(Boolean).slice().sort((x, y) => (x.at || 0) - (y.at || 0)); if (!cs.length) return {at:0, cols:[], notes:[]};
  if (kind === 'keys') return {at:0, cols:[], notes:cs.flatMap(c => tbClipBody('keys', c).notes.map(n => [n[0] + (c.at || 0), n[1], n[2], n[3]])).sort((x, y) => x[0] - y[0])};
  const at0 = cs[0].at || 0, cols = []; let t = at0;
  cs.forEach((c, i) => { const s = c.at || 0, nx = cs[i + 1] ? cs[i + 1].at || 0 : Infinity;
    if (s > t) { cols.push({d:s - t, n:[]}); t = s; }      // silence up to it
    for (const col of tbClipBody(kind, c).cols) { if (t >= nx) break; const d = Math.min(col.d, nx - t); cols.push(d === col.d ? col : Object.assign({}, col, {d})); t += d; } });      // (as it plays: its length, its repeats)
  return {at:at0, cols, notes:[]};
}
const tbClipsOf = (T, id) => !T ? [] : id ? (((T.tracks || []).find(x => x.id === id) || {}).clips || []) : (T.gclips || []);
/* the clip being written on each track (by tab and track), else its first */
const tbClipSel = {};
function tbClipCur(T, id){ const cs = tbClipsOf(T, id), k = T.id + ':' + id; let c = cs.find(x => x.id === tbClipSel[k]); if (!c) { c = cs[0]; if (c) tbClipSel[k] = c.id; } return c || null; }
/* a stand-in for a track (or the tab) whose notes are one clip's: everything else is the track's own */
function tbClipView(o, c, isTab){
  const own = isTab ? {cols:'cols', gat:'at', at:'at'} : {cols:'cols', notes:'notes', seq:'seq', at:'at'};
  return new Proxy(o, {
    get(t, k){ if (k === '__clip') return c; if (k === '__real') return t; const f = own[k]; return f ? (f === 'at' ? c.at || 0 : f === 'cols' || f === 'notes' ? c[f] || ((f === 'cols' ? c.notes : c.cols) ? [] : (c[f] = [])) : c[f]) : t[k]; },
    set(t, k, v){ const f = own[k]; if (f) { if (v === undefined || (f === 'at' && !v)) delete c[f]; else c[f] = v; } else t[k] = v; return true; },
    deleteProperty(t, k){ const f = own[k]; if (f) delete c[f]; else delete t[k]; return true; },
    has(t, k){ return !!own[k] || k in t; }
  });
}
/* a track's clips, cleaned (an older track's one stream becomes its first clip) */
function tbCleanNClips(x){
  const kind = x.kind, src = Array.isArray(x.clips) && x.clips.length && !x.clips.some(c => c && c.take != null) ? x.clips : [{id:1, at:x.at, cols:x.cols, notes:x.notes, seq:x.seq}], ids = new Set();
  const out = src.filter(c => c && typeof c === 'object').slice(0, 64).map(c => { let id = num(c.id, 1, 9e15, 0); if (!id || ids.has(id)) { id = 1; while (ids.has(id)) id++; } ids.add(id);
    return Object.assign({id}, num(c.at, 1, 1e7, 0) ? {at:c.at} : {}, kind === 'keys' ? {notes:keysClean(c.notes)} : {cols:tbCleanCols(c.cols, kind === 'drums')}, kind === 'drums' && seqClean(c.seq) ? {seq:seqClean(c.seq)} : {}, typeof c.name === 'string' && c.name.trim() ? {name:c.name.trim().slice(0, 30)} : {}, num(c.len, 1, 1e6, 0) ? {len:c.len} : {}, num(c.rep, 2, 64, 0) ? {rep:c.rep} : {}); });      // len: its length (ticks); rep: repeats
  return out.length ? out : [tbMkClip(kind)];
}
function tbClean(t){
  if (!t || typeof t !== 'object' || !(Array.isArray(t.cols) || Array.isArray(t.gclips))) return null;
  const ids = new Set(), tracks = (Array.isArray(t.tracks) ? t.tracks : []).filter(x => x && TB_KINDS[x.kind] && num(x.id, 1, 9e15, 0) && !ids.has(x.id) && ids.add(x.id)).slice(0, 31)
    .map(x => Object.assign({id:x.id, kind:x.kind, name:String(x.name || TB_KINDS[x.kind]).slice(0, 30)}, x.kind === 'audio' ? {cols:[], clips:tbCleanClips(x.clips)} : {clips:tbCleanNClips(x)}, x.kind === 'keys' ? Object.assign({}, ['piano', 'ep', 'organ', 'synth', 'pad', 'syn'].includes(x.snd) ? {snd:x.snd} : {}, x.snd === 'syn' && synClean(x.syn) ? {syn:synClean(x.syn)} : {}) : {}, x.kind === 'wam' || x.kind === 'keys' ? Object.assign({}, wamOk(x.url) ? {url:x.url} : {}, typeof x.plug === 'string' && x.plug ? {plug:x.plug.slice(0, 60)} : {}, typeof x.wst === 'string' && x.wst.length <= 100000 ? {wst:x.wst} : {}) : {}, (x.kind === 'wam' || x.kind === 'gtr') && x.rep === 'bass' ? {rep:'bass'} : {}, x.kind === 'gtr' && GSND[x.snd] && !!GSND[x.snd].bass === (x.rep === 'bass') ? {snd:x.snd} : {}, x.mute === true ? {mute:true} : {}, x.solo === true ? {solo:true} : {}, tbVolOk(x.vol) ? {vol:x.vol} : {}, tbPanOk(x.pan) ? {pan:x.pan} : {}, fxClean(x.fx) ? {fx:fxClean(x.fx)} : {}, envClean(x.env) ? {env:envClean(x.env)} : {}, typeof x.kit === 'string' && /^(k\d{1,15}|@[a-z0-9]{1,12})$/.test(x.kit) ? {kit:x.kit} : {}, x.kind !== 'audio' && feelClean(x.feel) ? {feel:feelClean(x.feel)} : {}, sendsClean(x.sends) ? {sends:sendsClean(x.sends)} : {}, num(x.grp, 1, 99, 0) ? {grp:x.grp} : {}));
  return tbLive(Object.assign({id:num(t.id, 1, 9e15, 0) || Date.now(), name:String(t.name || 'Untitled tab').slice(0, 60), bpm:num(t.bpm, 30, 300, 90), beats:num(t.beats, 1, 12, 4), gclips:tbCleanNClips({kind:'gtr', clips:t.gclips, cols:t.cols, at:t.gat})},
    t.gmute === true ? {gmute:true} : {}, t.gsolo === true ? {gsolo:true} : {}, Array.isArray(t.order) && t.order.length && t.order.every(x => num(x, 1, 9e15, 0)) ? {order:t.order.slice(0, 32)} : {}, tbVolOk(t.gvol) ? {gvol:t.gvol} : {}, GSND[t.gsnd] && !GSND[t.gsnd].bass ? {gsnd:t.gsnd} : {}, tbPanOk(t.gpan) ? {gpan:t.gpan} : {}, fxClean(t.gfx) ? {gfx:fxClean(t.gfx)} : {}, envClean(t.genv) ? {genv:envClean(t.genv)} : {}, regClean(t.reg) ? {reg:regClean(t.reg)} : {}, feelClean(t.gfeel) ? {gfeel:feelClean(t.gfeel)} : {}, sendsClean(t.gsends) ? {gsends:sendsClean(t.gsends)} : {}, retClean(t.ret) ? {ret:retClean(t.ret)} : {}, groupsClean(t.groups) ? {groups:groupsClean(t.groups)} : {}, num(t.ggrp, 1, 99, 0) ? {ggrp:t.ggrp} : {}, tracks.length ? {tracks} : {},
    t.mfx && typeof t.mfx === 'object' ? {mfx:fxClean(t.mfx) || {chain:[]}} : {}, envClean(t.menv) ? {menv:envClean(t.menv)} : {}, tbVolOk(t.mvol) ? {mvol:t.mvol} : {}));      // the master: kept even with nothing on it (or the limiter would come back)
}
let tabs = [];
/* reading saved tabs: one at a time, so a tab that can't be read stays as it was instead of taking the others with it;
   and a copy of what was saved, kept before the first change, to get back to if ever something goes wrong */
let tbLoadBad = 0;
try {
  const raw = localStorage.getItem(TABKEY), x = JSON.parse(raw);
  if (Array.isArray(x)) {
    tabs = x.map(t => { try { return tbClean(t); } catch (e) { tbLoadBad++; return t && typeof t === 'object' && Array.isArray(t.cols) ? t : null; } }).filter(Boolean);
    if (raw && raw.length > 2) try { localStorage.setItem(TABKEY + '-backup', raw); } catch (e) {}
  }
} catch (e) {}
function storeTabs(){ syncDirty(); try { localStorage.setItem(TABKEY, JSON.stringify(tabs)); } catch (e) { toast('Could not save: the browser storage is full.'); } }
const tbTab = () => tbLive(tabs.find(t => t.id === state.tabCur) || null);
/* ---- the tab's tracks. The guitar is the tab's own columns; the others are in T.tracks. tbDoc() is the track being
   written: the tab itself for the guitar, or a stand-in for another track that shares the tab's name, tempo and beats. ---- */
const tbTrack = T => T && state.tabTrack ? (T.tracks || []).find(x => x.id === state.tabTrack) || null : null;
let tbVw = null;
function tbDoc(){
  const T = tbTab(); if (!T) return T; const tr = tbTrack(T), c = tr && tr.kind === 'audio' ? null : tbClipCur(T, tr ? tr.id : 0);      // the clip being written
  if (tbVw && tbVw.T === T && tbVw.tr === tr && tbVw.c === c) return tbVw.v;
  if (!tr) { const v = c ? tbClipView(T, c, true) : T; tbVw = {T, tr, c, v}; return v; }      // the tab's own guitar: the tab, its notes the clip's
  const tv = c ? tbClipView(tr, c) : tr;
  // another guitar track works like the first (no kind); an audio track has clips, not columns
  const v = {kind:tr.kind === 'gtr' || tr.kind === 'wam' ? undefined : tr.kind, track:tv, get id(){ return T.id; }, get name(){ return T.name; }, set name(x){ T.name = x; }, get bpm(){ return T.bpm; }, set bpm(x){ T.bpm = x; },
    get beats(){ return T.beats; }, set beats(x){ T.beats = x; }, get cols(){ return tr.kind === 'audio' ? [] : tv.cols; }, set cols(x){ if (tr.kind !== 'audio') tv.cols = x; }};
  tbVw = {T, tr, c, v}; return v;
}
/* every track as a lane to play: the tab's own guitar (id 0) first. Mixer: vol 0-1.5, pan -1..1, mute, solo. */
const tbLanes = T => (tbLive(T), [Object.assign({id:0, kind:'gtr', name:'Guitar', snd:T.gsnd, mute:!!T.gmute, solo:!!T.gsolo, vol:T.gvol == null ? 1 : T.gvol, pan:T.gpan || 0, fx:T.gfx, env:T.genv, feel:T.gfeel, sends:T.gsends, grp:T.ggrp, clips:T.gclips || []}, tbMerge('gtr', T.gclips))].concat((T.tracks || []).map(x => x.kind === 'audio' ? Object.assign({vol:1, pan:0}, x) : Object.assign({vol:1, pan:0}, x, tbMerge(x.kind, x.clips)))));      // a track's clips, as one stream
const tbHeard = (T, L) => { const so = x => x.solo || !!(tgOf(T, x) || {}).solo, g = tgOf(T, L); return !L.mute && !(g && g.mute) && (!tbLanes(T).some(so) || so(L)); };      // with a group: its mute and solo too      // with any track soloed, only those
/* is there anything to play, from this tick on (in a track that's heard)? */
const tbHas = (T, tick) => !!T && tbLanes(T).some(L => { if (!tbHeard(T, L)) return false; if (L.kind === 'audio') return (L.clips || []).length > 0; if (L.kind === 'keys') return (L.notes || []).some(n => n[0] + (L.at || 0) >= tick); const st = tbStarts(L), o = L.at || 0; return L.cols.some((c, k) => c.n.length && st[k] + o >= tick); });
/* a lane's mixer settings, read and written the same way for the tab's own guitar and the other tracks */
function tbMixGet(T, id){ if (id === -1) return tbMst(T); const L = tbLanes(T).find(x => x.id === id); return L || null; }
/* the master, as a lane of its own (id -1): its effects (a limiter, to start), envelopes and fader. Not played as a track:
   every track goes through it. */
function tbMst(T){ return {id:-1, kind:'master', name:'Master', vol:T.mvol == null ? 1 : T.mvol, pan:0, mute:false, solo:false, fx:T.mfx || MST_FX, env:T.menv, clips:[], cols:[]}; }
function tbMixSet(T, id, k, v){
  if (id === -2 || id === -3) { const R = retOf(T); R[id === -2 ? 'r' : 'd'].vol = v; T.ret = retClean(R); if (!T.ret) delete T.ret; return; }      // a shared return's level
  if (k === 'sr' || k === 'sd') { const key = k === 'sr' ? 'r' : 'd', tr = id ? (T.tracks || []).find(x => x.id === id) : null; if (id && !tr) return; const s = Object.assign({}, id ? tr.sends : T.gsends); s[key] = v; const c = sendsClean(s);
    if (id) { if (c) tr.sends = c; else delete tr.sends; } else { if (c) T.gsends = c; else delete T.gsends; } return; }
  if (id === -1) { if (k === 'vol') { if (v === 1) delete T.mvol; else T.mvol = v; } return; }
  if (!id) { const key = {mute:'gmute', solo:'gsolo', vol:'gvol', pan:'gpan'}[k]; if (v === false || (k === 'vol' && v === 1) || (k === 'pan' && v === 0)) delete T[key]; else T[key] = v; return; }
  const tr = (T.tracks || []).find(x => x.id === id); if (!tr) return;
  if (v === false || (k === 'vol' && v === 1) || (k === 'pan' && v === 0)) delete tr[k]; else tr[k] = v;
}
function tbEditTab(fn){ const T = tbTab(); if (!T) return; tbUndo.push(JSON.stringify(T)); if (tbUndo.length > 200) tbUndo.shift(); tbRedo = []; fn(T); storeTabs(); }
/* switching track: the cursor stays at the same point in time */
function tbGoTrack(id){
  const A0 = tbDoc(), tick = A0 ? (A0.kind === 'audio' ? tba.at : A0.kind === 'keys' ? kst.at : tbStarts(A0)[Math.min(tbc.c, A0.cols.length)]) : 0;
  state.tabTrack = id || 0; tbSel = null; tbNum = null; mstOn = false;
  const A = tbDoc(); if (A.kind === 'audio') { tba.at = Math.floor(tick / TQ) * TQ; tba.clip = null; return; }
  if (A.kind === 'keys') { kst.at = Math.floor(tick / TQ) * TQ; kst.sel = -1; kst.plug = false; const ns = A.track.notes || []; if (ns.length) kst.lo = Math.max(0, Math.min(103, 12 * Math.floor(ns[0][2] / 12) - 5)); return; }
  const st = tbStarts(A), k = st.findIndex(x => x >= tick);
  tbc = {c:k < 0 ? A.cols.length : Math.min(k, A.cols.length), s:A.kind === 'drums' ? 1 : 5};
}
const TB_MAXTR = 31;      // and the tab's own guitar: 32 (the saved tabs are read with the same number, written out, before this line runs)
const tbKindName = k => ({gtr:'Guitar', bass:'Bass', drums:'Drums', audio:'Audio', wam:'Instrument', keys:'Keys'})[k] || 'Track';
/* ---- the clips of the track being written: pick one (it's what the editor writes), a new one after the last, a copy
   of this one after it, or take it away. Each is named by the bar it starts on. ---- */
/* a clip's notes as written (ticks long), and as they play: cut or padded to its length (len), repeated (rep) times */
const tbClipRaw = (kind, c) => kind === 'keys' ? keysEnd({notes:c.notes || []}) : (c.cols || []).reduce((a, x) => a + x.d, 0);
const tbRepOfC = c => Math.max(1, Math.min(64, c.rep || 1));
function tbClipBody(kind, c){
  const L0 = tbClipRaw(kind, c), len = c.len > 0 ? c.len : L0, rep = tbRepOfC(c);
  if (kind === 'keys') { const one = (c.notes || []).filter(n => n[0] < len).map(n => n[0] + n[1] > len ? [n[0], len - n[0], n[2], n[3]] : n), notes = [];
    for (let r = 0; r < rep; r++) one.forEach(n => notes.push(r ? [n[0] + r * len, n[1], n[2], n[3]] : n)); return {notes, dur:len * rep}; }
  if (rep === 1 && !(c.len > 0)) return {cols:c.cols || [], dur:L0};      // as it is
  const one = []; let t = 0; for (const col of c.cols || []) { if (t >= len) break; const d = Math.min(col.d, len - t); one.push(d === col.d ? col : Object.assign({}, col, {d})); t += d; }
  if (t < len) one.push({d:len - t, n:[]});      // shorter than its length: silence to the end
  const cols = []; for (let r = 0; r < rep; r++) cols.push(...one); return {cols, dur:len * rep};
}
const tbClipLen = (kind, c) => tbClipBody(kind, c).dur;      // how long it plays, repeats and all
function tbClipBar(T){
  const tr = tbTrack(T), id = tr ? tr.id : 0; if (tr && tr.kind === 'audio') return '';
  const cs = tbClipsOf(T, id).slice().sort((x, y) => (x.at || 0) - (y.at || 0)), cur = tbClipCur(T, id), bt = T.beats * TQ, kind = tr ? tr.kind : 'gtr';
  const name = c => c.name || 'Bar ' + (Math.floor((c.at || 0) / bt) + 1), bars = c => Math.max(1, Math.ceil(tbClipLen(kind, c) / bt));
  return `<div class="row tbtracks tbclips"><span class="info">Clips</span><div class="seg wrapseg" aria-label="Its clips">${cs.map(c => `<button type="button" data-act="tbnclip" data-v="${c.id}" aria-pressed="${c === cur}" title="${esc(name(c))}: ${bars(c)} bar${bars(c) > 1 ? 's' : ''}">${esc(name(c))}</button>`).join('')}</div>
    <button type="button" class="chip" data-act="tbnclipnew" title="A new, empty clip after the last one">＋ Clip</button><button type="button" class="chip" data-act="tbnclipdup" title="A copy of this clip, right after it">⧉ Copy</button>${cur ? noteClipTools(T, cur) : ""}${cs.length > 1 ? `<button type="button" class="ib" data-act="tbnclipdel" aria-label="${tbDelArm === 'cl' + (cur || {}).id ? 'Tap again to take this clip away' : 'Take this clip away'}">${tbDelArm === 'cl' + (cur || {}).id ? '✕?' : '✕'}</button>` : ''}</div>`;
}
/* the clip actions; true when they've drawn the screen themselves */
function tbClipAct(act, v){
  const T = tbTab(); if (!T) return false; const tr = tbTrack(T), id = tr ? tr.id : 0; if (tr && tr.kind === 'audio') return false;
  const kind = tr ? tr.kind : 'gtr', bt = T.beats * TQ, cs = tbClipsOf(T, id), cur = tbClipCur(T, id), next = () => cs.reduce((m, c) => Math.max(m, c.id), 0) + 1;
  const go = c => { tbClipSel[T.id + ':' + id] = c.id; tbVw = null; tbc = {c:0, s:kind === 'drums' ? 1 : 5}; tbSel = null; kst.at = 0; kst.sel = -1; };
  if (act === 'tbnclip') { const c = cs.find(x => x.id === +v); if (c) go(c); return false; }
  if (act === 'tbnclipnew') { const end = cs.reduce((m, c) => Math.max(m, (c.at || 0) + Math.max(bt, tbClipLen(kind, c))), 0),      /* an empty clip takes a bar */ at = Math.ceil(end / bt) * bt, c = tbMkClip(kind, next(), at);
    tbEditTab(X => { tbClipsOf(X, id).push(c); }); go(c); toast('A new clip at bar ' + (at / bt + 1)); return false; }
  if (act === 'tbnclipdup') { if (!cur) return false; const c = JSON.parse(JSON.stringify(cur)); c.id = next(); c.at = (cur.at || 0) + Math.max(1, Math.ceil(tbClipLen(kind, cur) / bt)) * bt; delete c.name;
    tbEditTab(X => { const L = tbClipsOf(X, id); L.filter(x => (x.at || 0) >= c.at).forEach(x => { x.at = (x.at || 0) + (c.at - (cur.at || 0)); });      // what came after moves along to make room
      L.push(c); }); go(c); toast('Copied to bar ' + (c.at / bt + 1)); return false; }
  if (act === 'tbnclipdel') { if (!cur || cs.length < 2) return false; if (tbDelArm !== 'cl' + cur.id) { tbDelArm = 'cl' + cur.id; return false; } tbDelArm = null;
    const rest = cs.filter(x => x !== cur).sort((x, y) => (x.at || 0) - (y.at || 0)), prev = rest.filter(x => (x.at || 0) <= (cur.at || 0)).pop() || rest[0];
    tbEditTab(X => { const L = tbClipsOf(X, id), k = L.findIndex(x => x.id === cur.id); if (k >= 0) L.splice(k, 1); }); go(prev); return false; }
  return false;
}
function tbTracksHtml(T){ return tbTracksRow(T) + tbClipBar(T); }
function tbTracksRow(T){
  const tr = T.tracks || [], cur = tbTrack(T), id = cur ? cur.id : 0, L = tbMixGet(T, id);
  const one = x => `<button type="button" data-act="tbtrack" data-v="${x.id}" aria-pressed="${id === x.id}">${x.kind === 'audio' ? '<span aria-hidden="true">〰 </span>' : ''}${esc(x.name)}${x.mute ? ' <span aria-label="(muted)">🔇</span>' : ''}${x.solo ? ' <span class="solo" aria-label="(solo)">S</span>' : ''}</button>`;
  return `<div class="row nw tbtracks">${tbViewSeg()}</div><div class="row nw tbtracks tbtrsel"><div class="seg wrapseg" aria-label="Track">${tbOrder(T, tbLanes(T)).map(one).join('')}</div>${arrOnly('tbonly tbonly2')}</div>
    <div class="row tbtracks tbadd">${tr.length < TB_MAXTR ? ['gtr', 'bass', 'keys', 'drums', 'audio', 'wam'].map(k => `<button type="button" class="chip" data-act="tbaddtrack" data-v="${k}" title="${k === 'audio' ? 'A track to record onto, played with the tab' : k === 'wam' ? 'A track played by a plugin instrument (a Web Audio Module)' : 'Another ' + tbKindName(k).toLowerCase() + ' track, played with the tab'}">＋ ${tbKindName(k)}</button>`).join('') : ''}${aimpBtn()}
    <button type="button" class="chip${L.mute ? ' sel' : ''}" data-act="tbmutetrack" aria-pressed="${L.mute}" title="Leave this track out when the tab plays">Mute</button>
    <button type="button" class="chip${L.solo ? ' sel' : ''}" data-act="tbsolotrack" aria-pressed="${L.solo}" title="Hear only the soloed tracks">Solo</button>
    ${L.kind === 'drums' ? `<div class="seg" aria-label="How the drums are written"><button type="button" data-act="tbseqmode" data-v="steps" aria-pressed="${!!(tbClipCur(T, id) || {}).seq}" title="A looping pattern of steps">Steps</button><button type="button" data-act="tbseqmode" data-v="tab" aria-pressed="${!(tbClipCur(T, id) || {}).seq}" title="Column by column, for fills and odd rhythms">Tab</button></div>` : ''}
    ${cur ? `<button type="button" class="ib" data-act="tbtrackdel" aria-label="${tbDelArm === 'tr' + cur.id ? 'Tap again to delete' : 'Delete'} the ${esc(cur.name)} track">${tbDelArm === 'tr' + cur.id ? 'Delete?' : '✕'}</button>` : ''}</div>`;
}
/* the mixer: a row a track, with its name, mute, solo, volume and pan. The sliders change a playing tab as you move them. */
function tbMixHtml(T){
  const rows = tbOrder(T, tbLanes(T)).map(L => `<div class="row nw mixrow"><input class="task-in trname" type="text" maxlength="30" data-tr="${L.id}" aria-label="Track name" value="${esc(L.name)}"${L.id ? '' : ' disabled title="The tab’s own guitar track"'}>
    <button type="button" class="ib${L.mute ? ' sel' : ''}" data-act="tbmixmute" data-v="${L.id}" aria-pressed="${L.mute}" aria-label="Mute ${esc(L.name)}">M</button><button type="button" class="ib${L.solo ? ' sel' : ''}" data-act="tbmixsolo" data-v="${L.id}" aria-pressed="${L.solo}" aria-label="Solo ${esc(L.name)}">S</button>
    <label class="mixs"><small>Vol</small><input type="range" min="0" max="150" step="1" value="${Math.round(L.vol * 100)}" data-mix="${L.id}" data-p="vol" aria-label="${esc(L.name)} volume"></label>
    <label class="mixs"><small>Pan</small><input type="range" min="-100" max="100" step="1" value="${Math.round(L.pan * 100)}" data-mix="${L.id}" data-p="pan" aria-label="${esc(L.name)} pan, left to right"></label>
    ${L.kind === 'master' ? '' : ['r', 'd'].map(k => `<label class="mixs mixsend"><small>${k === 'r' ? 'Rev' : 'Dly'}</small><input type="range" min="0" max="100" step="1" value="${Math.round(((L.sends || {})[k] || 0) * 100)}" data-mix="${L.id}" data-p="s${k}" aria-label="${esc(L.name)} send to the shared ${k === 'r' ? 'reverb' : 'delay'}"></label>`).join('')}</div>`).join('');
  const M = tbMst(T), mrow = `<div class="row nw mixrow mixmst"><b class="mixmn">Master</b><button type="button" class="btn${mstOn ? ' sel' : ''}" data-act="tbmst" data-v="${mstOn ? 0 : 1}" aria-pressed="${mstOn}" title="The Master’s effects and envelopes">${esc(fxOf(M).chain.filter(P => P.on).map(fxName).join(', ') || 'Effects')}</button>
    <label class="mixs"><small>Vol</small><input type="range" min="0" max="150" step="1" value="${Math.round(M.vol * 100)}" data-mix="-1" data-p="vol" aria-label="Master volume"></label></div>`;
  return fold('tbmix', 'Mixer', `${tbLanes(T).length} track${tbLanes(T).length === 1 ? '' : 's'}`, rows + mrow + tgHtml(T) + retHtml(T) + '<span class="hint tip">Volume, pan and the Rev and Dly sends change while it plays. A double tap on a slider puts it back in the middle. Every track goes through the Master: its limiter keeps the song from clipping (tap it for its settings).</span>');
}
/* beats to start from: one bar at the cursor, built a beat at a time so it fits any number of beats */
const TB_BEATS = {
  rock:['Rock', 12, (b, j) => [2].concat(j ? (b % 4 === 2 ? [0] : []) : b % 2 ? [1] : [0])],
  half:['Half-time', 12, (b, j) => [2].concat(j ? [] : b % 4 === 0 ? [0] : b % 4 === 2 ? [1] : [])],
  four:['Four on the floor', 12, (b, j) => j ? [3] : [0].concat(b % 2 ? [1] : [])],
  shuf:['Shuffle', 8, (b, j) => j === 1 ? [] : [2].concat(j ? [] : b % 2 ? [1] : [0])]
};
function tbBeat(k){
  const T = tbDoc(), P = TB_BEATS[k]; if (!T || !P) return;
  const per = TQ / P[1], cols = [];
  for (let b = 0; b < T.beats; b++) for (let j = 0; j < per; j++) cols.push({d:P[1], n:P[2](b, j).map(s => ({s, f:0}))});
  tbInsert(cols, 'a bar of ' + P[0].toLowerCase());
}
/* ---- drum sounds, made on the spot: a falling sine for the kick and toms, noise for the snare, and a cluster of
   square waves high-passed (the classic drum-machine cymbal) for the hi-hats, ride and crash ---- */
let drNoise = null, drOpen = null;
function drumNoise(a){ if (!drNoise || drNoise.ctx !== a) { const b = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; drNoise = {ctx:a, b}; } return drNoise.b; }
/* where a drum's sound goes: straight out, or through the Lo-fi kit's filter (one chain, shared, made the first time) */
let drFx = null;
function drRoute(a, fx, n, dest){
  dest = dest || master;
  if (fx !== 'lofi') { n.connect(dest); return; }
  if (!drFx || drFx.a !== a) drFx = {a, m:new Map()};      // a filter chain for each place it goes
  let fxin = drFx.m.get(dest); if (!fxin) {
    const lp = a.createBiquadFilter(), hp = a.createBiquadFilter(), sh = a.createWaveShaper(), g = a.createGain(), c = new Float32Array(1024);
    lp.type = 'lowpass'; lp.frequency.value = 3400; lp.Q.value = 0.6; hp.type = 'highpass'; hp.frequency.value = 45;
    for (let k = 0; k < 1024; k++) { const x = k / 511.5 - 1; c[k] = Math.tanh(x * 1.6) / Math.tanh(1.6); } sh.curve = c; g.gain.value = 0.95;
    hp.connect(lp); lp.connect(sh); sh.connect(g); g.connect(dest); fxin = hp; drFx.m.set(dest, hp);
  }
  n.connect(fxin);
}
function drumHit(i, when, out, t, kit, dest){
  const a = (dest && dest.context) || getAudio(), D = DK[i];      // live, or a WAV being made offline if (!a || !D) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  when = Math.max(when || 0, a.currentTime + 0.005);
  const keep = n => { if (out) out.push(n); };
  const bus0 = a.createGain(); bus0.gain.value = t === "g" ? 0.3 : t === "a" ? 1.35 : 1; drRoute(a, kitFx(kit), bus0, dest);      // a ghost note is soft, an accent hard
  const env = (g, peak, dec) => { g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(peak, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + dec); };
  const filt = (type, f, q) => { const x = a.createBiquadFilter(); x.type = type; x.frequency.value = f; if (q) x.Q.value = q; return x; };
  const noise = (hp, lp, peak, dec) => {
    const s = a.createBufferSource(), g = a.createGain(); s.buffer = drumNoise(a); let n = s;
    if (hp) { const f = filt('highpass', hp); n.connect(f); n = f; } if (lp) { const f = filt('lowpass', lp); n.connect(f); n = f; }
    n.connect(g); g.connect(bus0); env(g, peak, dec); s.start(when, Math.random()); s.stop(when + dec + 0.05); keep(s); return g;
  };
  const tone = (f0, f1, peak, dec, type) => {
    const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + dec * 0.5);
    o.connect(g); g.connect(bus0); env(g, peak, dec); o.start(when); o.stop(when + dec + 0.05); keep(o);
  };
  const metal = (hp, peak, dec) => {
    const g = a.createGain(), f = filt('highpass', hp), bp = filt('bandpass', 10000, 0.6);
    [2, 3, 4.16, 5.43, 6.79, 8.21].forEach(r => { const o = a.createOscillator(); o.type = 'square'; o.frequency.value = 40 * r; o.connect(bp); o.start(when); o.stop(when + dec + 0.05); keep(o); });
    bp.connect(f); f.connect(g); g.connect(bus0); env(g, peak, dec); return g;
  };
  const choke = () => { if (drOpen && drOpen.at < when) { drOpen.g.gain.cancelScheduledValues(when); drOpen.g.gain.setTargetAtTime(0.0001, when, 0.008); drOpen = null; } };
  const S = kitSound(i, kit);      // a sound on this drum in the kit being played (yours, or the kit's own)
  if (S) { const s = a.createBufferSource(), g = a.createGain(); s.buffer = S.buf; g.gain.value = S.gain; s.connect(g); g.connect(bus0); if (D.id === 'hh' || D.id === 'oh' || D.id === 'cr') choke(); if (D.id === 'oh') drOpen = {g, at:when}; s.start(when); s.stop(when + Math.min(S.buf.duration, 8) + 0.01); keep(s); kitHits++; return; }
  switch (D.id) {
    case 'bd': tone(150, 42, 0.75, 0.42); noise(0, 900, 0.12, 0.025); break;
    case 'sn': noise(1400, 0, 0.42, 0.2); tone(230, 170, 0.28, 0.11, 'triangle'); break;
    case 'hh': choke(); metal(7000, 0.22, 0.055); break;
    case 'oh': choke(); drOpen = {g:metal(7000, 0.2, 0.5), at:when}; break;
    case 't1': tone(250, 160, 0.55, 0.38); noise(0, 2500, 0.05, 0.05); break;
    case 't2': tone(185, 120, 0.6, 0.45); noise(0, 2000, 0.05, 0.05); break;
    case 'ft': tone(125, 78, 0.65, 0.6); noise(0, 1500, 0.05, 0.06); break;
    case 'cr': choke(); metal(5000, 0.2, 1.5); noise(4000, 0, 0.14, 1.3); break;
    case 'rd': metal(6500, 0.1, 0.9); tone(1200, 1150, 0.035, 0.7); break;
  }
}
/* the kit, drawn where the neck is: tap a drum to put it in the column at the cursor. on: the drums in that column. */
function kitSvg(on, tall){
  const g = (i, inner, lx, ly) => `<g class="dk${on.has(i) ? ' on' : ''}${kitMine(i, kitCur()) ? ' own' : ''}" data-dk="${i}" role="button" aria-label="${DK[i].name}${on.has(i) ? ' (in this column)' : ''}" aria-pressed="${on.has(i)}">${inner}<text x="${lx}" y="${ly}">${i === 3 ? 'Open' : DK[i].name}<tspan class="kn"> ${i + 1}</tspan>${kitMine(i, kitCur()) ? '<tspan class="mine"> ●</tspan>' : ''}</text></g>`;
  const drum = (cx, cy, rx, ry, h) => `<path class="sh" d="M${cx - rx} ${cy} v${h} a${rx} ${ry} 0 0 0 ${2 * rx} 0 v${-h}"/><ellipse class="hd" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
  const cym = (cx, cy, rx, ry, sl) => `<line class="st" x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy + (sl || 95)}"/><ellipse class="cy" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/><ellipse class="bell" cx="${cx}" cy="${cy - 1}" rx="${rx * 0.18}" ry="${ry * 0.35}"/>`;
  const hat = (cx, cy, rx, sl) => `<line class="st" x1="${cx}" y1="${cy + 4}" x2="${cx}" y2="${cy + sl}"/><ellipse class="cy" cx="${cx}" cy="${cy}" rx="${rx}" ry="${rx * 0.21}"/><ellipse class="cy" cx="${cx}" cy="${cy + 6}" rx="${rx}" ry="${rx * 0.18}"/>`;
  const svg = (w, body) => `<svg viewBox="0 0 ${w} 250" preserveAspectRatio="xMidYMid meet" aria-label="Drum kit: tap a drum to put it in the column at the cursor">${body}</svg>`;
  // an upright phone: the same kit, packed closer, so it's drawn bigger
  if (tall) return svg(360, `
    ${g(0, `<circle class="sh" cx="182" cy="190" r="54"/><circle class="hd" cx="182" cy="190" r="45"/>`, 182, 195).replace("<text ", "<text class=\"in\" ")}
    ${g(4, drum(146, 92, 40, 13, 22), 146, 75)}
    ${g(5, drum(242, 92, 42, 14, 24), 242, 75)}
    ${g(1, drum(62, 186, 54, 17, 24), 62, 238)}
    ${g(6, drum(302, 180, 54, 18, 34), 302, 244)}
    ${g(7, cym(76, 34, 64, 13, 34), 76, 15)}
    ${g(8, cym(288, 36, 66, 14, 28), 288, 17)}
    ${g(2, hat(48, 104, 44, 46), 48, 89)}
    ${g(3, `<rect class="pill" x="10" y="124" width="76" height="26" rx="13"/>`, 48, 142)}`);
  return svg(640, `
    ${g(0, `<circle class="sh" cx="322" cy="178" r="64"/><circle class="hd" cx="322" cy="178" r="54"/><circle class="logo" cx="322" cy="178" r="20"/>`, 322, 246)}
    ${g(4, drum(262, 92, 46, 16, 30), 262, 72)}
    ${g(5, drum(380, 92, 50, 17, 32), 380, 72)}
    ${g(1, drum(178, 160, 60, 20, 30), 178, 216)}
    ${g(6, drum(486, 162, 64, 22, 46), 486, 236)}
    ${g(7, cym(110, 46, 78, 18), 110, 22)}
    ${g(8, cym(540, 52, 86, 20), 540, 26)}
    ${g(2, hat(62, 128, 56, 100), 62, 112)}
    ${g(3, `<rect class="pill" x="20" y="150" width="84" height="26" rx="13"/>`, 62, 168)}`);
}
/* record yourself over the tab: every track plays (looping, if Loop is on) and the take goes in Practice > Takes */
/* ---- fills and rolls: a stretch of drums from the cursor, at an even rate. It takes the place of what's there,
   so the beat after it doesn't move. Soft to loud: ghost notes, then normal, then accents. ---- */
const TB_FILLS = {sn:'Snare roll', hh:'Hi-hat roll', toms:'Down the toms', hip:'Hip-hop'};
const TB_RATES = [[12, '8ths'], [8, '8th triplets'], [6, '16ths'], [4, 'Sextuplets'], [3, '32nds']];
function tbFillCfg(){
  const d = {k:'sn', r:6, len:24, cres:true, crash:true}, x = Object.assign({}, d, state.tbFill || {});
  if (!TB_FILLS[x.k]) x.k = d.k; if (!TB_RATES.some(r => r[0] === x.r)) x.r = d.r; if (![12, 24, 48, 0].includes(x.len)) x.len = d.len;
  x.cres = x.cres !== false; x.crash = x.crash !== false; return (state.tbFill = x);
}
const tbFillLen = (T, F) => F.len || T.beats * TQ;      // 0: a bar
const tbFillLens = () => [[12, '½ beat'], [24, '1 beat'], [48, '2 beats'], [0, '1 bar']];
function tbFillNotes(k, n, r, cres){
  const dyn = p => cres ? (p < 0.3 ? 'g' : p >= 0.75 ? 'a' : '') : '', N = (s, t) => Object.assign({s, f:0}, t ? {t} : {}), tri = r === 8 || r === 4;
  return Array.from({length:n}, (_, i) => {
    const p = n > 1 ? i / (n - 1) : 1;
    if (k === 'sn') return [N(1, dyn(p))];
    if (k === 'hh') return [N(2, dyn(p))];
    if (k === 'toms') return [N([1, 4, 5, 6][Math.min(3, Math.floor(i * 4 / n))], dyn(p))];
    // hip-hop: kick and hat on the pulse, ghost snares between, a kick then a hard snare to finish
    if (i === n - 1) return [N(1, 'a')];
    if (i === n - 2 && n > 3) return [N(0)];
    const m = tri ? i % 3 : i % 4;
    return m === 0 ? [N(0), N(2)] : tri ? [N(1, 'g')] : m === 2 ? [N(2)] : [N(1, 'g')];
  });
}
function tbFill(){
  const T = tbDoc(), F = tbFillCfg(); if (!T || T.kind !== 'drums') return;
  const L = tbFillLen(T, F), n = L / F.r; if (!Number.isInteger(n)) { toast('That length doesn’t divide into those notes. Pick another length.'); return; }
  const st = tbStarts(T), k = Math.min(tbc.c, T.cols.length), start = st[k], end = start + L;
  let j = k; while (j < T.cols.length && st[j] < end) j++;
  const left = Math.max(0, st[j] - end), rests = left ? tbRests(left, true) || [] : [];
  if (T.cols.length - (j - k) + n + rests.length + 1 > TMAX) { toast('That tab is as long as it can be.'); return; }
  const cols = tbFillNotes(F.k, n, F.r, F.cres && F.k !== 'hip').map(ns => ({d:F.r, n:ns})).concat(rests.map(d => ({d, n:[]})));
  tbEdit(T => {
    T.cols.splice(k, j - k, ...cols);
    if (F.crash) {      // a crash and a kick on the beat after it, in place of the hi-hat there
      const at = k + n; if (at >= T.cols.length) T.cols.push({d:state.tabDur, n:[]});
      const c = T.cols[at]; c.n = c.n.filter(q => ![0, 2, 3, 7].includes(q.s)).concat([{s:7, f:0}, {s:0, f:0}]);
    }
  });
  tbc.c = k + n; tbc.s = 1;
  toast(`Added a ${TB_FILLS[F.k].toLowerCase()}: ${n} ${TB_RATES.find(r => r[0] === F.r)[1].toLowerCase()}`);
}
function tbFillHtml(T){
  const F = tbFillCfg(), L = tbFillLen(T, F), n = L / F.r, ok = Number.isInteger(n), rn = TB_RATES.find(r => r[0] === F.r)[1];
  const sg = (act, v, t, on, dis, h) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${on}"${dis ? ' disabled' : ''}${h ? ` title="${h}"` : ''}>${t}</button>`;
  const ln = tbFillLens().find(x => x[0] === F.len)[1];
  return fold('tbfill', 'Fills and rolls', `${TB_FILLS[F.k]} · ${rn.toLowerCase()} · ${ln}`, `<div class="row"><div class="seg wrapseg" aria-label="Fill">${Object.entries(TB_FILLS).map(([k, t]) => sg('tbfk', k, t, F.k === k)).join('')}</div></div>
    <div class="row nw"><span class="rl">Notes</span><div class="seg" aria-label="Notes">${TB_RATES.map(([r, t]) => sg('tbfr', r, t, F.r === r)).join('')}</div></div>
    <div class="row nw"><span class="rl">Length</span><div class="seg" aria-label="Length of the fill">${tbFillLens().map(([v, t]) => { const g = Number.isInteger(tbFillLen(T, {len:v}) / F.r); return sg('tbfl', v, t, F.len === v, !g, g ? '' : 'Those notes don’t fit in that length'); }).join('')}</div></div>
    <div class="row"><button type="button" class="chip${F.cres && F.k !== 'hip' ? ' sel' : ''}" data-act="tbfcres" aria-pressed="${F.cres && F.k !== 'hip'}"${F.k === 'hip' ? ' disabled title="Hip-hop fills have their own ghost notes and accents"' : ' title="Ghost notes first, accents at the end"'}>Soft to loud</button>
      <button type="button" class="chip${F.crash ? ' sel' : ''}" data-act="tbfcrash" aria-pressed="${F.crash}" title="A crash and a kick on the beat after the fill">Crash after</button></div>
    <div class="row">
      <button type="button" class="btn primary" data-act="tbfill"${ok ? '' : ' disabled'}>＋ Put in ${ok ? n : ''} at the cursor</button></div>
    <span class="hint tip">The fill takes the place of whatever is there for its length, from the cursor, so the beat after it stays where it was. Undo takes it back.</span>`);
}
/* how hard a drum is hit: a ghost note, normal, or an accent */
function tbVel(v){ tbEdit(T => { const c = T.cols[tbc.c], q = c && c.n.find(x => x.s === tbc.s); if (!q) return; if (!v || q.t === v) delete q.t; else q.t = v; }); }
const tbVelRow = q => `<div class="row nw"><div class="seg" aria-label="How hard">${[['g', 'Ghost', 'Soft: a ghost note'], ['', 'Normal', ''], ['a', 'Accent', 'Hit it harder']].map(([v, t, h]) => `<button type="button" data-act="tbvel" data-v="${v}" aria-pressed="${!!q && (q.t || '') === v}"${q ? '' : ' disabled'}${h ? ` title="${h}"` : ''}>${t}</button>`).join('')}</div></div>`;
/* ---- your own kits: sounds of your own on any drum, in kits you can switch between. Each drum track picks its kit
   (Built-in, or one of yours), so songs can sound different. A drum with no sound in a kit plays the built-in one.
   Drag a sound file onto a drum, or Load one in Kit (a phone's file picker). The sounds stay in this browser
   (IndexedDB) like recordings; the kit names are in localStorage; neither is synced. Each sound is levelled when read in. ---- */
const KITKEY = 'fretboard-atlas-kits-v1';
/* the kits that come with the app: CC0 one-shots from Freesound, in kits/ (a sound id each), loaded the first time a kit is used.
   Classic is the drums made on the spot. Lo-fi plays through a dull, slightly crunchy filter. */
const BUILT = {
  '@acoustic':{name:'Acoustic', s:{bd:[581461, 'johnnydekk', 'Fractanimal Acoustic Kit, Kick 7'], sn:[581469, 'johnnydekk', 'Fractanimal Acoustic Kit, Snare 1'], hh:[581474, 'johnnydekk', 'Fractanimal Acoustic Kit, Hi-hat 2'], oh:[581476, 'johnnydekk', 'Fractanimal Acoustic Kit, Hi-hat open/close 1'],
    t1:[581448, 'johnnydekk', 'Fractanimal Acoustic Kit, High Tom 4'], t2:[581459, 'johnnydekk', 'Fractanimal Acoustic Kit, Mid Tom 1'], ft:[581467, 'johnnydekk', 'Fractanimal Acoustic Kit, Low Tom 1'], cr:[696224, 'ankealtd', 'Meinl Byzance 18" Medium Thin Crash'], rd:[696238, 'ankealtd', 'Meinl Byzance 20" Extra Dry Medium Ride']}},
  '@808':{name:'808', s:{bd:[351063, 'thaighaudio', 'Rusty Box 808 style kick 1'], sn:[455642, 'Uberproduktion', 'FD808A Snare'], hh:[455639, 'Uberproduktion', 'FD808A HiHat closed'], oh:[455638, 'Uberproduktion', 'FD808A HiHat open'],
    t1:[455645, 'Uberproduktion', 'FD808A Tom hi'], t2:[455644, 'Uberproduktion', 'FD808A Tom mid'], ft:[455643, 'Uberproduktion', 'FD808A Tom low'], cr:[455634, 'Uberproduktion', 'FD808A Cymbal'], rd:[414948, 'GRD-music-', 'Classic TR-909 Cym 3']}},
  '@lofi':{name:'Lo-fi', fx:'lofi', s:{bd:[563667, 'Uberproduktion', 'LoFi KO Kick'], sn:[503789, 'reathance', 'lo-fi snare 2'], hh:[503778, 'reathance', 'lo-fi hi hat'], oh:[581476, 'johnnydekk', 'Fractanimal Acoustic Kit, Hi-hat open/close 1'],
    t1:[581448, 'johnnydekk', 'Fractanimal Acoustic Kit, High Tom 4'], t2:[581459, 'johnnydekk', 'Fractanimal Acoustic Kit, Mid Tom 1'], ft:[581467, 'johnnydekk', 'Fractanimal Acoustic Kit, Low Tom 1'], cr:[696210, 'ankealtd', 'Meinl Byzance 16" Extra Dry Thin Crash'], rd:[696238, 'ankealtd', 'Meinl Byzance 20" Extra Dry Medium Ride']}}
};
const KITBASES = [['', 'Classic']].concat(Object.entries(BUILT).map(([id, b]) => [id, b.name]));
let kits = [];      // [{id:'k1', name, base}]: base is the kit a drum with no sound of yours plays
try { const x = JSON.parse(localStorage.getItem(KITKEY)); if (Array.isArray(x)) kits = x.filter(k => k && /^k\d{1,15}$/.test(k.id)).map(k => Object.assign({id:k.id, name:String(k.name || 'My kit').slice(0, 30)}, BUILT[k.base] ? {base:k.base} : {})); } catch (e) {}
const kitSave = () => { try { localStorage.setItem(KITKEY, JSON.stringify(kits)); } catch (e) {} };
const kitS = {};      // kit id -> drum id -> {name, buf, gain}
let kitDb = null, kitHits = 0, kitDelArm = null;
const kitBuilt = {}, kitBuiltDone = {};      // a built-in kit: loading (a promise); done trying
function kitBuiltLoad(id){
  const B = BUILT[id]; if (!B || kitBuilt[id]) return kitBuilt[id] || null;
  return (kitBuilt[id] = Promise.all(Object.entries(B.s).map(async ([d, [sid, user, name]]) => {
    try { const r = await fetch(`kits/${sid}.mp3`); if (!r.ok) return; const x = await kitDecode(await r.arrayBuffer()); (kitS[id] = kitS[id] || {})[d] = Object.assign({name, credit:{id:sid, name, user, lic:'CC0', url:`https://freesound.org/people/${user}/sounds/${sid}/`}}, x); } catch (e) {}
  })).then(() => { kitBuiltDone[id] = true; if (state.tab === 'tab' && (tbDoc() || {}).kind === 'drums') render(); }));
}
function kitStore(){
  if (!kitDb) kitDb = new Promise((res, rej) => { try { const q = indexedDB.open('fretboard-atlas-kit', 1); q.onupgradeneeded = () => q.result.createObjectStore('s', {keyPath:'id'}); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } });
  return kitDb;
}
async function kitTx(mode, fn){ const db = await kitStore(); return new Promise((res, rej) => { const t = db.transaction('s', mode); let r; t.oncomplete = () => res(r && r.result); t.onerror = t.onabort = () => rej(t.error); r = fn(t.objectStore('s')); }); }
async function kitDecode(blob){
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, ab = blob instanceof ArrayBuffer ? blob.slice(0) : await blob.arrayBuffer();      // decoding uses it up, so a stored copy is copied again
  const buf = await new Promise((res, rej) => { const p = new C(1, 1, 44100).decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
  const d = buf.getChannelData(0), n = Math.min(d.length, buf.sampleRate * 2); let pk = 0; for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; }
  return {buf, gain:pk > 0.001 ? Math.min(4, 0.8 / pk) : 1};
}
/* the kit a drum track plays (from a tab made on another device, a kit this browser doesn't have is Classic) */
const kitOf = tr => tr && tr.kit && (BUILT[tr.kit] || kits.some(k => k.id === tr.kit)) ? tr.kit : '';
const kitCur = () => { const T = tbDoc(); return T && T.kind === 'drums' ? kitOf(T.track) : ''; };
const kitBase = kit => BUILT[kit] ? kit : ((kits.find(k => k.id === kit) || {}).base || '');      // a built-in kit, or the one yours is based on
const kitFx = kit => (BUILT[kitBase(kit)] || {}).fx || '';
/* the sound a drum plays in a kit: yours, else the kit it's based on (loaded when first wanted), else none (Classic) */
function kitSound(i, kit){
  const d = DK[i].id, own = kit && kitS[kit] && kitS[kit][d]; if (own) return own;
  const b = kitBase(kit); if (!b) return null; if (!kitBuilt[b]) kitBuiltLoad(b);
  return kitS[b] && kitS[b][d] || null;
}
const kitMine = (i, kit) => !!kit && !BUILT[kit] && !!(kitS[kit] && kitS[kit][DK[i].id]);      // one of your own sounds
function kitNew(name, base){
  let n = Date.now(); while (kits.some(k => k.id === 'k' + n)) n++; const id = 'k' + n;
  kits.push(Object.assign({id, name:(name || (kits.length ? 'Kit ' + (kits.length + 1) : 'My kit')).slice(0, 30)}, BUILT[base] ? {base} : {})); kitSave(); kitS[id] = {};
  const T = tbDoc(); if (T && T.kind === 'drums') { T.track.kit = id; storeTabs(); state.kitLast = id; }
  return id;
}
const KIT_EXT = /\.(wav|wave|mp3|m4a|aac|ogg|oga|opus|flac|webm|aif|aiff|caf)$/i;
async function kitSet(i, file, credit){
  const D = DK[i]; if (!D || !file) return;
  if (!/^audio\//.test(file.type || '') && !KIT_EXT.test(file.name || '')) { toast('That isn’t a sound file. Try a WAV, MP3, M4A or OGG.'); return; }
  if (file.size > 8e6) { toast('That file is too big for a drum. Use a short one-shot sound, under 8 MB.'); return; }
  let x; try { x = await kitDecode(file); } catch (e) { toast('This browser couldn’t read that file as audio.'); return; }
  let kit = kitCur(), made = false; if (!kit || BUILT[kit]) { kit = kitNew(undefined, kit); made = true; }      // the kits that come with the app stay as they are: your sound starts a kit of your own, based on that one
  const name = String(file.name || 'sound').replace(/\.[^.]+$/, '').slice(0, 40) || 'sound';
  (kitS[kit] = kitS[kit] || {})[D.id] = Object.assign({name}, x, credit ? {credit} : {});
  toast(made ? `${D.name}: ${name}, in a new kit, “${kits.find(k => k.id === kit).name}”` : `${D.name}: ${name}`); drumHit(i, 0, null, '', kit); render();
  // then kept for next time: the bytes themselves (stored in the database, not as a file beside it)
  try { const data = await file.arrayBuffer(); await kitTx('readwrite', s => s.put({id:kit + ':' + D.id, kit, drum:D.id, name, credit:credit || null, data, type:file.type || '', size:data.byteLength, at:Date.now()})); }
  catch (e) { toast('Using it now, but this browser wouldn’t keep it for next time.'); }
}
async function kitClear(i){ const kit = kitCur(), D = DK[i]; if (!kit || BUILT[kit] || !D || !kitS[kit]) return; delete kitS[kit][D.id]; render(); try { await kitTx('readwrite', s => s.delete(kit + ':' + D.id)); } catch (e) {} }
async function kitDelete(kit){
  const k = kits.find(x => x.id === kit); if (!k) return;
  kits = kits.filter(x => x !== k); kitSave(); const ids = Object.keys(kitS[kit] || {}); delete kitS[kit];
  tabs.forEach(t => (t.tracks || []).forEach(tr => { if (tr.kit === kit) { if (k.base) tr.kit = k.base; else delete tr.kit; } })); storeTabs();
  toast(`Deleted the kit “${k.name}”`); render();
  try { await kitTx('readwrite', s => ids.forEach(d => s.delete(kit + ':' + d))); } catch (e) {}
}
async function kitLoadAll(){
  try {
    const all = (await kitTx('readonly', s => s.getAll())) || [];
    for (const r of all) { if (!kits.some(k => k.id === r.kit) || !DK.some(d => d.id === r.drum) || !(r.data || r.blob)) continue; try { (kitS[r.kit] = kitS[r.kit] || {})[r.drum] = Object.assign({name:r.name}, r.credit ? {credit:r.credit} : {}, await kitDecode(r.data || r.blob)); } catch (e) {} }
    if (all.length && state.tab === 'tab' && (tbDoc() || {}).kind === 'drums') render();
  } catch (e) {}
}
function tbKitHtml(){
  const kit = kitCur(), K = kits.find(k => k.id === kit), B = BUILT[kit], base = kitBase(kit), own = K ? DK.filter((d, i) => kitMine(i, kit)).length : 0;
  if (base) kitBuiltLoad(base);
  const pick = (id, name) => `<button type="button" data-act="tbkitpick" data-v="${id}" aria-pressed="${kit === id}">${esc(name)}</button>`;
  const credits = DK.map((d, i) => kitSound(i, kit)).filter(S => S && S.credit), cc = credits.filter(S => S.credit.lic !== 'CC0');
  return fold('tbkit', 'Kit', K ? `${esc(K.name)} · ${own} of ${DK.length} your own` : (B ? B.name : 'Classic'), `<div class="row"><div class="seg wrapseg" aria-label="The kit this track plays">${KITBASES.map(([id, n]) => pick(id, n)).join('')}${kits.map(k => pick(k.id, k.name)).join('')}</div>
      <button type="button" class="chip" data-act="tbkitnew" title="A new kit of your own, for this track">＋ New kit</button></div>
    ${K ? `<div class="row"><input class="task-in" id="kitname" type="text" maxlength="30" autocomplete="off" aria-label="Kit name" value="${esc(K.name)}">
      <button type="button" class="btn" data-act="tbkitdel" title="Delete this kit and its sounds">${kitDelArm === kit ? 'Delete it?' : 'Delete kit'}</button></div>
      <div class="row nw"><span class="rl">The rest from</span><div class="seg" aria-label="Drums with no sound of yours play">${KITBASES.map(([id, n]) => `<button type="button" data-act="tbkitbase" data-v="${id}" aria-pressed="${(K.base || '') === id}">${n}</button>`).join('')}</div></div>` : ''}
    ${DK.map((d, i) => { const S = kitSound(i, kit), mine = kitMine(i, kit);
    return `<div class="row nw kitrow" data-kitdrop="${i}"><b>${d.name}</b><span class="info">${mine ? '● ' : ''}${S ? esc(S.name.replace(/^Fractanimal Acoustic Kit, /, '')) + (S.credit && mine ? `<small> · ${esc(S.credit.user)}, ${S.credit.lic}</small>` : '') : base && !kitBuiltDone[base] ? 'loading…' : 'built-in Classic'}</span>
      <button type="button" class="ib" data-act="tbkitplay" data-v="${i}" aria-label="Hear the ${d.name.toLowerCase()}">▶</button>
      <button type="button" class="btn" data-act="tbfs" data-v="${i}" aria-pressed="${fs.i === i}" title="Find a sound on Freesound">Find</button>
      <label class="btn kitload">Load…<input type="file" accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff" data-kit="${i}" aria-label="Load a sound for the ${d.name.toLowerCase()}"></label>
      ${mine ? `<button type="button" class="ib" data-act="tbkitclear" data-v="${i}" aria-label="Back to the ${(BUILT[base] || {name:'Classic'}).name} ${d.name.toLowerCase()}">✕</button>` : ''}</div>${fsHtml(i)}`; }).join('')}
    ${cc.length ? `<span class="hint tip">Credits: ${cc.map(S => `<a href="${esc(S.credit.url || 'https://freesound.org')}" target="_blank" rel="noopener">${esc(S.credit.name)}</a> by ${esc(S.credit.user)} (${S.credit.lic})`).join('; ')}.</span>` : ''}
    ${base ? `<span class="hint tip">The ${BUILT[base].name} kit’s sounds are from Freesound, given away as CC0 by ${[...new Set(Object.values(BUILT[base].s).map(x => x[1]))].map(u => `<a href="https://freesound.org/people/${esc(u)}/" target="_blank" rel="noopener">${esc(u)}</a>`).join(', ')}. Thank you.</span>` : ''}
    <span class="hint tip">Drag a sound file onto a drum in the kit (or onto its row here), Load one or Find one. ${K ? 'It goes in this kit.' : 'The kits that come with the app stay as they are: your first sound starts a kit of your own, based on this one.'} Each drum track plays its own kit. Short one-shot sounds work best: WAV, MP3, M4A or OGG. Your kits stay in this browser and aren’t synced.</span>`);
}
/* dropping a file on a drum (or its row) */
function kitDropAt(e){ const el = e.target && e.target.closest ? e.target.closest('#kit [data-dk], [data-kitdrop]') : null; return el ? +(el.dataset.dk != null ? el.dataset.dk : el.dataset.kitdrop) : -1; }
const kitHasFile = e => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
document.addEventListener('dragover', e => { if (!kitHasFile(e)) return; const i = kitDropAt(e); document.querySelectorAll('.kitdrop').forEach(x => x.classList.remove('kitdrop')); if (i < 0) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; e.target.closest('[data-dk], [data-kitdrop]').classList.add('kitdrop'); });
document.addEventListener('dragleave', e => { if (e.target && e.target.classList) e.target.classList.remove('kitdrop'); });
document.addEventListener('drop', e => { if (!kitHasFile(e)) return; const i = kitDropAt(e); document.querySelectorAll('.kitdrop').forEach(x => x.classList.remove('kitdrop')); if (i < 0) return; e.preventDefault(); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) kitSet(i, f); });
document.addEventListener('change', e => {
  const el = e.target; if (!el || !el.dataset) return;
  if (el.id === 'kitname') { const K = kits.find(k => k.id === kitCur()); if (K) { K.name = el.value.trim().slice(0, 30) || K.name; kitSave(); render(); } return; }
  if (el.dataset.kit == null || !el.files || !el.files[0]) return; kitSet(+el.dataset.kit, el.files[0]); el.value = '';
});
kitLoadAll();
/* ---- finding drum sounds on Freesound: search, hear the preview, use it. Your own API key (freesound.org/apiv2/apply),
   kept on this device and sent only to Freesound. Short sounds only; CC0 (no credit needed) unless you add CC-BY,
   whose credit is kept with the sound and listed under the kit. ---- */
const FS_Q = {bd:'kick drum one shot', sn:'snare drum one shot', hh:'closed hihat', oh:'open hihat', t1:'high tom drum', t2:'tom drum', ft:'floor tom', cr:'crash cymbal', rd:'ride cymbal'};
const fs = {i:-1, q:'', res:null, busy:false, err:'', by:false, prev:null, keyEdit:false};
const fsLic = l => /zero|publicdomain/i.test(l) ? 'CC0' : /by-nc/i.test(l) ? 'CC BY-NC' : /\/by\//i.test(l) || /^attribution$/i.test(l) ? 'CC BY' : /sampling/i.test(l) ? 'Sampling+' : String(l || '').slice(0, 20);
const fsKey = () => String(state.fsKey || '').trim();
async function fsSearch(){
  const key = fsKey(); if (!key || fs.i < 0) return;
  fs.busy = true; fs.err = ''; fs.res = null; render();
  const lic = fs.by ? 'license:("Creative Commons 0" OR "Attribution")' : 'license:"Creative Commons 0"';
  const u = 'https://freesound.org/apiv2/search/text/?' + new URLSearchParams({query:fs.q, filter:lic + ' duration:[0 TO 4]', fields:'id,name,username,license,duration,previews,url', page_size:'15', sort:'score', token:key});
  try {
    const r = await fetch(u);
    if (r.status === 401 || r.status === 403) throw new Error('key');
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    fs.res = (j.results || []).map(x => ({id:x.id, name:String(x.name || 'sound').slice(0, 60), user:String(x.username || '').slice(0, 40), lic:fsLic(x.license), dur:+x.duration || 0, prev:x.previews && (x.previews['preview-hq-mp3'] || x.previews['preview-lq-mp3']), url:x.url}))
      .filter(x => x.prev && (x.lic === 'CC0' || (fs.by && x.lic === 'CC BY')));
  } catch (e) { fs.err = e.message === 'key' ? 'Freesound didn’t accept that API key. Check it, or make a new one.' : 'Couldn’t reach Freesound from here. Check the connection and try again.'; }
  fs.busy = false; render();
}
function fsPlay(k){
  const x = fs.res && fs.res[k]; if (!x) return;
  if (fs.prev) { fs.prev.pause(); fs.prev = null; }
  try { fs.prev = new Audio(x.prev); fs.prev.play().catch(() => toast('That preview wouldn’t play.')); } catch (e) {}
}
async function fsUse(k){
  const x = fs.res && fs.res[k], i = fs.i; if (!x || i < 0) return;
  toast('Getting ' + x.name + '…');
  let ab; try { const r = await fetch(x.prev); if (!r.ok) throw 0; ab = await r.arrayBuffer(); } catch (e) { toast('Couldn’t get that sound from Freesound. Try another one.'); return; }
  await kitSet(i, new File([ab], x.name.replace(/\.[^.]+$/, '') + '.mp3', {type:'audio/mpeg'}), {id:x.id, name:x.name, user:x.user, lic:x.lic, url:x.url});
}
/* the search, under the drum's row */
function fsHtml(i){
  if (fs.i !== i) return '';
  const key = fsKey();
  if (!key || fs.keyEdit) return `<div class="fsbox"><b>Find a ${DK[i].name.toLowerCase()} on Freesound</b>
    <span class="hint tip">Freesound needs a free account and an API key: sign in at freesound.org, then get one at <a href="https://freesound.org/apiv2/apply" target="_blank" rel="noopener">freesound.org/apiv2/apply</a> (any name and description will do) and paste the "Client secret/Api key" here. It stays on this device and only goes to Freesound.</span>
    <div class="row nw"><input class="task-in" id="fskey" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="API key" aria-label="Freesound API key" value="${esc(key)}"><button type="button" class="btn primary" data-act="tbfskey">Save</button><button type="button" class="ib" data-act="tbfsclose" aria-label="Close">✕</button></div></div>`;
  const res = fs.busy ? '<span class="info">Searching…</span>' : fs.err ? `<span class="info">${esc(fs.err)}</span>` : !fs.res ? '' : !fs.res.length ? '<span class="info">Nothing found. Try other words.</span>'
    : fs.res.map((x, k) => `<div class="row nw fsres"><button type="button" class="ib" data-act="tbfsplay" data-v="${k}" aria-label="Hear ${esc(x.name)}">▶</button><span class="fsn"><b>${esc(x.name)}</b><small>${esc(x.user)} · ${x.dur.toFixed(1)} s · ${x.lic}</small></span><button type="button" class="btn" data-act="tbfsuse" data-v="${k}">Use</button></div>`).join('');
  return `<div class="fsbox"><div class="row nw"><input class="task-in" id="fsq" type="search" enterkeyhint="search" autocomplete="off" aria-label="Search Freesound" value="${esc(fs.q)}"><button type="button" class="btn primary" data-act="tbfsgo">Search</button><button type="button" class="ib" data-act="tbfsclose" aria-label="Close">✕</button></div>
    <div class="row"><button type="button" class="chip${fs.by ? ' sel' : ''}" data-act="tbfsby" aria-pressed="${fs.by}" title="Also sounds that ask to be credited. The credit is kept with the sound and listed under the kit.">Include CC BY</button><button type="button" class="chip" data-act="tbfskeyedit">API key…</button></div>
    ${res}</div>`;
}
/* the credits for the sounds in a kit that ask for them */
function fsCredits(kit){
  const c = DK.map(d => kitS[kit] && kitS[kit][d.id]).filter(S => S && S.credit && S.credit.lic !== 'CC0');
  return c.length ? `<span class="hint tip">Sounds from Freesound: ${c.map(S => `<a href="${esc(S.credit.url || 'https://freesound.org')}" target="_blank" rel="noopener">${esc(S.credit.name)}</a> by ${esc(S.credit.user)} (${S.credit.lic})`).join('; ')}.</span>` : '';
}
/* ---- audio tracks: recordings (takes) placed on a lane at a point in the tab, played with it. A clip is
   {id, take, at (ticks), off (seconds into the take), len (seconds, or null to its end), name}. The sound itself
   stays in Takes (this browser); the tab keeps only where each take goes. ---- */
const tba = {at:0, clip:null};      // the audio track's cursor (ticks, on a beat) and the clip picked
const tbAudC = {};      // take id -> {buf, peaks}, {p:true} while loading, {miss:true} when it isn't in this browser
function tbAudGet(id){ const x = tbAudC[id]; if (x && x.buf) return x; if (!x) tbAudLoad(id); return null; }
async function tbAudLoad(id, blob){
  if (tbAudC[id] && (tbAudC[id].buf || tbAudC[id].p)) return; tbAudC[id] = {p:true};
  try {
    const b = blob || await takeTx((m, s) => s.get(id)) || (takes.find(t => t.id === id) || {}).mem;
    if (!b) { tbAudC[id] = {miss:true}; return; }
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, ab = await b.arrayBuffer();
    const buf = await new Promise((res, rej) => { const p = new C(1, 1, 44100).decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
    const d = buf.getChannelData(0), N = 800, per = Math.max(1, Math.floor(d.length / N)), peaks = new Float32Array(N); let top = 0.001;
    for (let k = 0; k < N; k++) { let m = 0; for (let i = k * per, e = Math.min(d.length, i + per); i < e; i++) { const v = Math.abs(d[i]); if (v > m) m = v; } peaks[k] = m; if (m > top) top = m; }
    for (let k = 0; k < N; k++) peaks[k] /= top;
    tbAudC[id] = {buf, peaks};
  } catch (e) { tbAudC[id] = {miss:true}; }
  if (state.tab === 'tab' && (tbDoc() || {}).kind === 'audio' && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) render();
}
/* a clip's length in seconds (null until its take is loaded) */
const tbClipDur = c => { const A = tbAudC[c.take]; return A && A.buf ? Math.max(0.02, c.len != null ? Math.min(c.len, A.buf.duration - c.off) : A.buf.duration - c.off) : (c.len || null); };
/* the region (bars to loop or punch into): ticks, on bar lines */
function tbFadeOk(v){ return typeof v === "number" && v > 0 && v <= 30; }      // (a function: the saved tabs are read before this line runs)
/* the synth's preset and knobs, cleaned (a function: saved tabs are read before the synth's file loads) */
function synClean(s){ if (!s || typeof s !== "object" || typeof s.p !== "string" || !/^[a-z]{1,12}$/.test(s.p)) return null; const k = {}; if (s.k && typeof s.k === "object") ["b", "q", "a", "r", "d", "c"].forEach(n => { if (num(s.k[n], 0, 100, -1) >= 0 && s.k[n] !== 50) k[n] = s.k[n]; }); return Object.assign({p:s.p}, Object.keys(k).length ? {k} : {}); }
function regClean(r){ return r && num(r.a, 0, 1e7, -1) >= 0 && num(r.b, 1, 1e7, 0) > r.a ? {a:r.a, b:r.b} : null; }
function tbCleanClips(cs){
  return (Array.isArray(cs) ? cs : []).filter(c => c && num(c.take, 1, 9e15, 0) && num(c.at, 0, 1e9, -1) >= 0).slice(0, 200).map(c => Object.assign({id:num(c.id, 1, 9e15, 0) || c.take, take:c.take, at:c.at, off:typeof c.off === 'number' && c.off >= 0 && c.off < 3600 ? c.off : 0, name:String(c.name || 'Take').slice(0, 60)}, typeof c.len === 'number' && c.len > 0 && c.len < 3600 ? {len:c.len} : {}, num(c.stack, 1, 9e15, 0) ? {stack:c.stack} : {}, c.alt === true ? {alt:true} : {}, tbFadeOk(c.fi) ? {fi:c.fi} : {}, tbFadeOk(c.fo) ? {fo:c.fo} : {}, num(c.rep, 2, 64, 0) ? {rep:c.rep} : {}));      // fi, fo: fades (seconds); rep: plays that many times      // (stack: the takes of one place; alt: one not playing)
}
/* a track's feel (swing, humanize: groove.js), cleaned; a function, as saved tabs are read before that file loads */
function feelClean(f){ if (!f || typeof f !== 'object') return null; const o = {}; if (num(f.sw, 51, 75, 0)) o.sw = f.sw; if (f.g === 6) o.g = 6; if (num(f.hu, 1, 40, 0)) o.hu = f.hu; if (num(f.hv, 1, 40, 0)) o.hv = f.hv; return Object.keys(o).length ? o : null; }
/* a track's sends to the shared returns (sends.js), and the returns' settings: cleaned here, as saved tabs are read before that file loads */
function sendsClean(s){ if (!s || typeof s !== 'object') return null; const o = {}; ['r', 'd'].forEach(k => { if (typeof s[k] === 'number' && s[k] > 0 && s[k] <= 1.5) o[k] = Math.round(s[k] * 100) / 100; }); return Object.keys(o).length ? o : null; }
function retClean(R){
  if (!R || typeof R !== 'object') return null; const o = {}, r = R.r || {}, d = R.d || {}, lv = (v, def) => typeof v === 'number' && v >= 0 && v <= 1.5 && v !== def;
  const rr = Object.assign({}, [1.2, 4].includes(r.size) ? {size:r.size} : {}, lv(r.vol, 0.8) ? {vol:r.vol} : {}), dd = Object.assign({}, ['8', '4', '4t'].includes(d.sync) ? {sync:d.sync} : {}, [0.2, 0.6].includes(d.fb) ? {fb:d.fb} : {}, lv(d.vol, 0.7) ? {vol:d.vol} : {});
  if (Object.keys(rr).length) o.r = rr; if (Object.keys(dd).length) o.d = dd; return Object.keys(o).length ? o : null;
}
/* track groups (groups.js), cleaned here: saved tabs are read before that file loads */
function groupsClean(gs){ if (!Array.isArray(gs)) return null; const ids = new Set(), out = gs.filter(g => g && num(g.id, 1, 99, 0) && !ids.has(g.id) && ids.add(g.id)).slice(0, 8).map(g => Object.assign({id:g.id, name:String(g.name || 'Group').slice(0, 20)}, tbVolOk(g.vol) ? {vol:g.vol} : {}, g.mute === true ? {mute:true} : {}, g.solo === true ? {solo:true} : {})); return out.length ? out : null; }
function tbVolOk(v){ return typeof v === 'number' && v >= 0 && v <= 1.5 && v !== 1; }
function tbPanOk(v){ return typeof v === 'number' && v >= -1 && v <= 1 && v !== 0; }
/* a recording onto an audio track, just finished: it goes in at the tick it started from, lined up by the mic's delay */
function tbClipFromTake(R, meta, blob){
  const T = tabs.find(t => t.id === R.tab), tr = T && (T.tracks || []).find(x => x.id === R.trk); if (!tr) return;
  const lat = recLatS(R, T);      // the recording delay (measured for this input, or the browser's guess), and the master's look-ahead
  if (T === tbTab()) { tbUndo.push(JSON.stringify(T)); tbRedo = []; }
  const cs = recClips(T, tr, R, meta, lat); if (!cs.length) { toast('Nothing was recorded inside the region.'); return; }      // a take a pass when looping a region; only the region when punching
  tr.clips = (tr.clips || []).concat(cs); storeTabs(); tba.clip = cs[cs.length - 1].id;
  tbAudLoad(meta.id, blob); toast(`${cs.length > 1 ? cs.length + ' takes' : 'Take'} added to ${tr.name}${cs.length > 1 ? ' (the last plays: Takes here picks another)' : ''}${recLatGet() != null ? '' : '. Measure the recording delay (under the track) so takes land exactly where you played'}`);
}
const tbClipOf = (T, id) => { const tr = T && T.track; return tr && (tr.clips || []).find(c => c.id === id) || null; };
/* the audio track: a ruler of bars, the clips (with their waveforms), the cursor; then what to do with them */
function tbAudioHtml(T){
  const TT = tbTab(), tr = T.track, bt = TT.beats * TQ, PX = 1.25, spt = 60 / TT.bpm / TQ;      // 30 px a beat
  let end = 4 * bt;
  tbLanes(TT).forEach(L => { if (L.kind === 'audio') (L.clips || []).forEach(c => { const d = tbClipDur(c) * tbRepOfC(c); end = Math.max(end, c.at + (d || 4) / spt); }); else end = Math.max(end, tbStarts(L)[L.cols.length]); });
  end = Math.max(end, tba.at + bt); const bars = Math.ceil(end / bt) + 1, W = bars * bt * PX;
  let beats = ''; for (let x = 0; x < bars * bt; x += TQ) beats += `<i data-act="tbaudat" data-v="${x}" class="${x % bt ? '' : 'bar'}" style="left:${x * PX}px;width:${TQ * PX}px" title="Bar ${Math.floor(x / bt) + 1}, beat ${(x % bt) / TQ + 1}"></i>`;
  let ruler = ''; for (let b = 0; b < bars; b++) ruler += `<span style="left:${b * bt * PX + 3}px">${b + 1}</span>`;
  const clips = (tr.clips || []).filter(c => !c.alt).map(c => {      // (a take that isn't the one playing: picked from Takes here)
    const A = tbAudC[c.take], d = tbClipDur(c) && tbClipDur(c) * tbRepOfC(c), w = Math.max(18, (d || 4 * 60 / TT.bpm) / spt * PX); let wave = '';
    if (A && A.peaks) { const N = A.peaks.length, i0 = c.off / A.buf.duration * N, i1 = (c.off + d) / A.buf.duration * N, cols = Math.max(2, Math.floor(w / 2)); let p = '';
      for (let x = 0; x < cols; x++) { const v = A.peaks[Math.min(N - 1, Math.floor(i0 + (i1 - i0) * x / cols))] * 15; p += `M${x * 2} ${16 - v}V${16 + v}`; }
      wave = `<svg viewBox="0 0 ${cols * 2} 32" preserveAspectRatio="none" aria-hidden="true"><path d="${p}"/></svg>`; }
    else if (!A) tbAudLoad(c.take);
    return `<button type="button" class="tba-clip${tba.clip === c.id ? ' sel' : ''}${A && A.miss ? ' miss' : ''}" data-act="tbclip" data-v="${c.id}" style="left:${c.at * PX}px;width:${w}px" title="${esc(c.name)}">${wave}<small>${A && A.miss ? 'not in this browser · ' : ''}${esc(c.name)}</small></button>`;
  }).join('');
  const sel = tbClipOf(T, tba.clip), recNow = (() => { try { return !!rec && rec.owned === 'track'; } catch (e) { return false; } })();
  const where = `Bar ${Math.floor(tba.at / bt) + 1}, beat ${(tba.at % bt) / TQ + 1}`;
  const tk = takes.slice().sort((x, y) => y.ts - x.ts).slice(0, 12);
  return `<div class="tbaud" id="tbaud" style="--w:${W}px"><div class="tba-in"><div class="tba-ruler">${ruler}</div><div class="tba-lane">${beats}${clips}<b class="tba-cur" style="left:${tba.at * PX}px"></b><b class="tba-ph" id="tbaudph" hidden></b></div></div></div>
    <div class="tbtools"><div class="row nw"><button type="button" class="ib" data-act="tbaudmove" data-v="${-TQ}" aria-label="A beat back"${tba.at > 0 ? '' : ' disabled'}>◀</button><button type="button" class="ib" data-act="tbaudmove" data-v="${TQ}" aria-label="A beat on">▶</button>
      <span class="info">${where}</span><button type="button" class="ib" data-act="tbundo" aria-label="Undo"${tbUndo.length ? "" : " disabled"}>↶</button><button type="button" class="ib" data-act="tbredo" aria-label="Redo"${tbRedo.length ? "" : " disabled"}>↷</button>
      <button type="button" class="btn${recNow ? ' primary' : ''}" data-act="tbrec">${recNow ? '■ Stop recording' : '● Record'}</button></div>
    ${sel ? `<div class="row tbclipsel"><b>${esc(sel.name)}</b>
        <span class="cl">Move</span><button type="button" class="ib" data-act="tbclipmove" data-v="-6" aria-label="A 16th earlier">⇤</button><button type="button" class="ib" data-act="tbclipmove" data-v="6" aria-label="A 16th later">⇥</button>
        <span class="cl">Nudge</span><button type="button" class="ib" data-act="tbclipnudge" data-v="10" aria-label="10 ms earlier">−</button><button type="button" class="ib" data-act="tbclipnudge" data-v="-10" aria-label="10 ms later">+</button></div>
      <div class="row tbclipsel"><span class="cl">Start</span><button type="button" class="ib" data-act="tbcliptrim" data-e="s" data-v="-6" aria-label="Start a 16th sooner">⇤</button><button type="button" class="ib" data-act="tbcliptrim" data-e="s" data-v="6" aria-label="Cut a 16th off the start">⇥</button>
        <span class="cl">End</span><button type="button" class="ib" data-act="tbcliptrim" data-e="e" data-v="-6" aria-label="Cut a 16th off the end">⇤</button><button type="button" class="ib" data-act="tbcliptrim" data-e="e" data-v="6" aria-label="End a 16th later">⇥</button>
        <button type="button" class="btn" data-act="tbclipdel">✕ Take</button></div>${audClipTools(null, sel)}` : `<span class="info">Tap a beat to put the cursor there, or a take to move, trim or delete it.</span>`}
    </div>
    ${stackHtml(T)}
    <div class="row">${aimpBtn('btn', '＋ Import an audio file here')}<span class="info">At the cursor. Or drop files on the studio.</span></div>
    ${fold('tbtakes', 'Put a take here', tk.length || '', tk.length ? `<div class="phfavs">${tk.map(t => `<div class="phfav"><button type="button" class="btn" data-act="tbclipadd" data-v="${t.id}"><b>${esc(t.song)}</b><small>${fmt(t.ms)} · ${new Date(t.ts).toLocaleDateString()}</small></button></div>`).join('')}</div>` : '<span class="info">No takes yet. Record one here, or in Practice, Takes.</span>')}
    <span class="hint tip">● Record plays the tab from the cursor (after a count-in, if it’s on in Tab settings) and records you onto this track; it stops when the tab ends, or when you tap ■. Use headphones so the mic only hears you. Takes line up using the recording delay (measure it once for each input, below). The recordings stay in this browser; the tab keeps where they go.</span>`;
}
function tbAudioPage(T, TT, list){
  return `<div class="tbx">${tbTracksHtml(TT)}${tbAudioHtml(T)}${latHtml()}${tbMixHtml(TT)}${tbFxHtml(TT)}${tbExpHtml(TT)}
    ${fold('tbset', 'Tab settings', `${esc(TT.name)} · ${TT.beats}/4${state.tabClick ? ' · click' : ''}${state.tabCount ? ' · count-in' : ''}`, `<div class="row"><button type="button" class="chip${state.tabClick ? ' sel' : ''}" data-act="tbclick" aria-pressed="${!!state.tabClick}" title="A click on every beat">Click</button>
        <button type="button" class="chip${state.tabCount ? ' sel' : ''}" data-act="tbcount" aria-pressed="${!!state.tabCount}" title="One bar of clicks first">Count in</button>
        <button type="button" class="chip tog${state.tabFromCur ? ' sel' : ''}" data-act="tbfromcur" aria-pressed="${!!state.tabFromCur}" title="Play starts where the cursor is, not at the beginning">Play from the cursor</button></div>`)}
    ${fold('tblist', 'Your tabs', tabs.length, `<div class="phfavs">${list}</div><div class="row"><button type="button" class="btn" data-act="tbnew">＋ New tab</button></div>`)}</div>`;
}
/* moving the mixer's sliders: saved, and heard at once if the tab is playing */
function tbMixLive(){ const T = tbTab(); if (!T || !tbp.mix) return; tbLanes(T).concat([tbMst(T)]).forEach(L => { const m = tbp.mix[L.id]; if (!m) return; m.g.gain.value = L.vol * tgVol(T, L); if (m.p) m.p.pan.value = L.pan; }); sendsLive(T, tbp.mix); }
document.addEventListener('input', e => { const el = e.target; if (!el.dataset || el.dataset.mix == null) return; const T = tbTab(); if (!T) return; tbMixSet(T, +el.dataset.mix, el.dataset.p, +el.value / 100); tbMixLive(); storeTabs(); });
document.addEventListener('dblclick', e => { const el = e.target; if (!el.dataset || el.dataset.mix == null) return; el.value = el.dataset.p === 'vol' ? 100 : 0; el.dispatchEvent(new Event('input', {bubbles:true})); });
document.addEventListener('change', e => { const el = e.target; if (!el.classList || !el.classList.contains('trname')) return; const T = tbTab(), tr = T && (T.tracks || []).find(x => x.id === +el.dataset.tr); if (!tr) return; tr.name = el.value.trim().slice(0, 30) || tr.name; storeTabs(); render(); });
/* ---- the Effects fold: the track being written. Sliders change a playing tab at once; switching an effect on or off
   starts it again. Envelopes: pick what to shape, then tap the strip to add a point (drag to move, double tap to remove). ---- */
let fxEnv = 'vol', fxPt = -1;      // the envelope being drawn, and its point picked
const fxLane = () => { const T = tbTab(); return T && (mstOn ? tbMst(T) : tbMixGet(T, (tbTrack(T) || {id:0}).id)); };
function fxGet(T, id){ return id ? ((T.tracks || []).find(x => x.id === id) || {}) : null; }
function fxStore(T, id, fx, env){
  if (id === -1) { if (fx !== undefined) T.mfx = fxClean(fx) || {chain:[]}; if (env !== undefined) { const c = envClean(env); if (c) T.menv = c; else delete T.menv; } return; }
  const tr = id ? (T.tracks || []).find(x => x.id === id) : null;
  if (fx !== undefined) { const c = fxClean(fx); if (id) { if (c) tr.fx = c; else delete tr.fx; } else { if (c) T.gfx = c; else delete T.gfx; } }
  if (env !== undefined) { const c = envClean(env); if (id) { if (c) tr.env = c; else delete tr.env; } else { if (c) T.genv = c; else delete T.genv; } }
}
/* a slider's value to the effect's, and back: frequencies on a log scale */
const FX_UI = {
  filter:['Filter', [['f', 'Cutoff', 20, 20000, 'log', v => v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz'], ['q', 'Resonance', 0.1, 20, 'log', v => v.toFixed(1)]]],
  eq:['EQ', [['lo', 'Low', -18, 18, 'lin', v => (v > 0 ? '+' : '') + v.toFixed(0) + ' dB'], ['mid', 'Mid', -18, 18, 'lin', v => (v > 0 ? '+' : '') + v.toFixed(0) + ' dB'], ['hi', 'High', -18, 18, 'lin', v => (v > 0 ? '+' : '') + v.toFixed(0) + ' dB']]],
  drive:['Drive', [['amt', 'Amount', 0, 1, 'lin', v => Math.round(v * 100) + '%']]],
  comp:['Compressor', [['th', 'Threshold', -60, 0, 'lin', v => v.toFixed(0) + ' dB'], ['ratio', 'Ratio', 1, 20, 'log', v => v.toFixed(1) + ':1']]],
  delay:['Delay', [['fb', 'Repeats', 0, 0.9, 'lin', v => Math.round(v * 100) + '%'], ['mix', 'Amount', 0, 1, 'lin', v => Math.round(v * 100) + '%']]],
  reverb:['Reverb', [['size', 'Size', 0.3, 8, 'log', v => v.toFixed(1) + ' s'], ['mix', 'Amount', 0, 1, 'lin', v => Math.round(v * 100) + '%']]],
  lim:['Limiter', [['gain', 'Louder by', 0, 18, 'lin', v => '+' + v.toFixed(1) + ' dB'], ['ceil', 'Ceiling', -6, 0, 'lin', v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB'], ['rel', 'Release', 0.01, 1, 'log', v => Math.round(v * 1000) + ' ms']]]
};
const fxTo = (lo, hi, sc, x) => sc === 'log' ? lo * Math.pow(hi / lo, x / 1000) : lo + (hi - lo) * x / 1000;
const fxFrom = (lo, hi, sc, v) => Math.round(sc === 'log' ? 1000 * Math.log(v / lo) / Math.log(hi / lo) : 1000 * (v - lo) / (hi - lo));
function tbFxHtml(T){
  const L = fxLane() || tbMixGet(T, 0), F = fxOf(L), on = F.chain.filter(P => P.on), id = L.id;
  const rows = tbBoardHtml(L);
  // the envelope strip, as wide as the tab
  const bt = T.beats * TQ, PX = 1.25, E = (L.env || {})[fxEnv] || [], P = ENV_P[fxEnv], H = 72;
  let end = 4 * bt; tbLanes(T).forEach(x => { if (x.kind === 'audio') (x.clips || []).forEach(c => { const d = tbClipDur(c) * tbRepOfC(c); end = Math.max(end, c.at + (d || 4) * T.bpm / 60 * TQ); }); else end = Math.max(end, tbEndOf(T, x)); });
  const W = (Math.ceil(end / bt) + 1) * bt * PX, y = v => { const r = fxEnv === 'cut' ? Math.log(v / P[1]) / Math.log(P[2] / P[1]) : (v - P[1]) / (P[2] - P[1]); return H - 4 - r * (H - 8); };
  let grid = ''; for (let x = 0; x <= end + bt; x += TQ) grid += `<line x1="${x * PX}" y1="0" x2="${x * PX}" y2="${H}" class="${x % bt ? 'b' : 'bar'}"/>`;
  const need = {cut:'filter', drv:'drive', dly:'delay', rev:'reverb'}[fxEnv], live = !need || on.some(P => P.k === need);      // an envelope for an effect works on the first one of its kind
  const line = E.length ? `<polyline points="${envPts(E, end + bt, fxEnv === 'cut').map(q => `${q[0] * PX},${y(q[1])}`).join(' ')}"/>${envHandles(E, PX, y, fxEnv === 'cut')}${E.map((q, k) => `<circle cx="${q[0] * PX}" cy="${y(q[1])}" r="6" data-k="${k}"${k === fxPt ? ' class="sel"' : ''}/>`).join('')}` : `<line x1="0" y1="${y(P[3])}" x2="${W}" y2="${y(P[3])}" class="flat"/>`;
  const forW = id === -1 ? `<span class="info forw">For the <b>Master</b>: the whole mix goes through it. <button type="button" class="btn" data-act="tbmst" data-v="0">Back to ${esc((tbTrack(T) || {name:'Guitar'}).name)}</button></span>`
    : `<span class="info forw">For <b>${esc(L.name)}</b>. Pick a track above to change another, or the Master.</span>`;
  return fold('tbfx', 'Effects', `${esc(L.name)}${on.length ? ' · ' + on.map(fxName).join(', ') : ' · none'}`, forW + rows)
    + fold('tbenv', 'Envelopes', `${esc(L.name)}${L.env ? ' · ' + Object.keys(L.env).map(k => ENV_P[k][0]).join(', ') : ''}`, `${forW}
    <div class="row nw"><span class="rl">Envelope</span><div class="seg" aria-label="What the envelope changes">${Object.entries(ENV_P).filter(([k]) => !(k === 'pitch' && (L.kind === 'drums' || id === -1))).map(([k, p]) => `<button type="button" data-act="tbenv" data-v="${k}" aria-pressed="${fxEnv === k}">${p[0]}${(L.env || {})[k] ? ' •' : ''}</button>`).join('')}</div>
      ${E.length ? `<button type="button" class="btn" data-act="tbenvclear">Clear</button>` : ''}</div>
    ${E[fxPt] && fxPt < E.length - 1 ? `<div class="row nw"><span class="rl">To the next point</span><div class="seg" aria-label="How it goes to the next point">${Object.entries(ENV_CV).map(([c, n]) => `<button type="button" data-act="tbenvcurve" data-v="${c}" aria-pressed="${(E[fxPt][2] || '') === c}">${n}</button>`).join('')}</div></div>` : ''}
    <div class="envwrap"><svg class="envsvg" id="envsvg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-env="${fxEnv}" data-px="${PX}" role="img" aria-label="${P[0]} envelope: tap to add a point, drag to move, double tap to remove">${grid}${line}</svg></div>
    <span class="hint tip">${live ? '' : `Add ${({cut:'a filter', drv:'a drive', dly:'a delay', rev:'a reverb'})[fxEnv]} pedal (and leave it on) for this envelope to be heard. `}Tap the strip to add a point; drag one to move it; double tap one to take it off. Points snap to 16ths. Before the first point and after the last it stays level.</span>`);
}
/* live: a slider moved while the tab plays */
function fxLive(){
  const T = tbTab(), L = fxLane(); if (!T || !L || !tbp.mix) return; const m = tbp.mix[L.id]; if (!m) return;
  fxOf(L).chain.forEach(P => { const o = m.node.p && m.node.p[P.id]; if (!o) return;
    if (o.filter) { o.filter.frequency.value = P.f; o.filter.Q.value = P.q; }
    ['lo', 'mid', 'hi'].forEach(k => { if (o[k]) o[k].gain.value = P[k]; });
    if (o.drv) { o.drv.gain.value = 1 + P.amt * 12; o.drvPost.gain.value = 1 / (1 + P.amt * 3); }
    if (o.comp) { o.comp.threshold.value = P.th; o.comp.ratio.value = P.ratio; }
    if (o.dly) { o.dly.gain.value = P.mix; o.dfb.gain.value = P.fb; }
    if (o.rev) o.rev.gain.value = P.mix;
    if (o.lim) o.lim.set(P); });
}
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.fx) return; const T = tbTab(), L = fxLane(); if (!T || !L) return;
  const [id, p] = el.dataset.fx.split('.'), F = fxOf(L), P = F.chain.find(x => x.id === +id); if (!P || !FX_UI[P.k]) return; const d = FX_UI[P.k][1].find(x => x[0] === p);
  P[p] = +fxTo(d[2], d[3], d[4], +el.value).toFixed(4); fxStore(T, L.id, F); const o = el.parentNode.querySelector('output'); if (o) o.textContent = d[5](P[p]); fxLive(); storeTabs();
  const tl = document.querySelector(`.pedal[data-pd="${P.id}"] small`); if (tl) tl.textContent = fxSum(P);      // the pedal shows it too
});
/* drawing an envelope: tap adds a point (or picks one up), drag moves it, double tap removes it */
/* dragging a pedal along the chain: it follows the finger, and goes in where it's let go */
let pdDrag = null, pdNoClick = {id:0, at:0};
document.addEventListener('pointerdown', e => { const t = e.target.closest && e.target.closest('.pedal[data-pd]'); if (t) pdDrag = {el:t, id:+t.dataset.pd, x:e.clientX, y:e.clientY, on:false, pid:e.pointerId}; });
document.addEventListener('pointermove', e => { const D = pdDrag; if (!D || e.pointerId !== D.pid) return; const dx = e.clientX - D.x, dy = e.clientY - D.y;
  if (!D.on && Math.hypot(dx, dy) > 10) { D.on = true; D.el.classList.add('drag'); try { D.el.setPointerCapture(D.pid); } catch (x) {} }
  if (D.on) { D.el.style.transform = `translate(${dx}px, ${dy}px)`; e.preventDefault(); } });
const pdEnd = e => { const D = pdDrag; pdDrag = null; if (!D || !D.on) return; D.el.style.transform = ''; D.el.classList.remove('drag'); pdNoClick = {id:D.id, at:Date.now()};
  if (e.type === 'pointercancel') return;
  let to = 0; [...document.querySelectorAll('.pedal[data-pd]')].filter(x => x !== D.el).forEach((x, k) => { const r = x.getBoundingClientRect(); if (e.clientY > r.bottom || (e.clientY >= r.top && e.clientX > r.left + r.width / 2)) to = k + 1; });      // after every pedal it's past
  handleTab('tbpdmove', {dataset:{v:String(D.id), to:String(to)}}); render(); };
document.addEventListener('pointerup', pdEnd); document.addEventListener('pointercancel', pdEnd);
/* a panel swiped down (by its grab bar or the top of it, not its buttons) closes */
let shSwipe = null;
document.addEventListener('pointerdown', e => { const h = e.target.closest && e.target.closest('.shgrab, .shhead, .shtitle'); if (!h || e.target.closest('button')) return; const sh = h.closest('.sheet'); if (sh) shSwipe = {sh, y:e.clientY, pid:e.pointerId}; });
document.addEventListener('pointermove', e => { const W = shSwipe; if (!W || e.pointerId !== W.pid) return; const dy = Math.max(0, e.clientY - W.y); W.sh.style.transform = dy ? `translateY(${dy}px)` : ''; W.dy = dy; });
const shEnd = () => { const W = shSwipe; shSwipe = null; if (!W) return; if ((W.dy || 0) > 70) { handleTab('tbsheetx', {dataset:{}}); render(); } else W.sh.style.transform = ''; };
document.addEventListener('pointerup', shEnd); document.addEventListener('pointercancel', shEnd);
/* bending an envelope: each stretch between two points has a handle in its middle. Drag it up or down to bend the stretch
   (it gets there early, or late); double tap it to straighten it. The bend is the first point's p[2], -0.95 to 0.95. */
function envHandles(E, PX, yv, lg){
  let s = ''; for (let k = 0; k < E.length - 1; k++) { const a = E[k], b = E[k + 1]; if (b[0] - a[0] < 12 || a[2] === 'h' || a[1] === b[1]) continue;
    const tm = (a[0] + b[0]) / 2, x = tm * PX, yy = yv(envAt(E, tm, lg)); s += `<rect class="envh${typeof a[2] === 'number' ? ' on' : ''}" data-seg="${k}" x="${(x - 6).toFixed(1)}" y="${(yy - 6).toFixed(1)}" width="12" height="12" rx="2" transform="rotate(45 ${x.toFixed(1)} ${yy.toFixed(1)})"><title>Drag up or down to bend; double tap to straighten</title></rect>`; }
  return s;
}
let envTen = null;
document.addEventListener('pointerdown', e => {
  const h = e.target.closest && e.target.closest('#envsvg rect.envh'); if (!h) return; e.preventDefault(); e.stopImmediatePropagation();      // (not a new point)
  const T = tbTab(), L = fxLane(), E = L && L.env && L.env[fxEnv], k = +h.dataset.seg; if (!T || !E || !E[k] || !E[k + 1]) return;
  tbUndo.push(JSON.stringify(T)); tbRedo = []; envTen = {k, y0:e.clientY, t0:typeof E[k][2] === 'number' ? E[k][2] : 0, up:E[k + 1][1] > E[k][1]};
  try { h.ownerSVGElement.setPointerCapture(e.pointerId); } catch (x) {}
}, true);
document.addEventListener('pointermove', e => {
  if (!envTen) return; const svg = document.getElementById('envsvg'), T = tbTab(), L = fxLane(); if (!svg || !T || !L || !L.env || !L.env[fxEnv]) return;
  const dy = e.clientY - envTen.y0, t = Math.max(-0.95, Math.min(0.95, envTen.t0 + (envTen.up ? -dy : dy) / 40)), pts = L.env[fxEnv].map(q => q.slice()); if (!pts[envTen.k]) return;
  if (Math.abs(t) < 0.03) pts[envTen.k].length = 2; else pts[envTen.k][2] = Math.round(t * 100) / 100;      // near the middle: a straight line again
  fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); envDraw(svg);
});
document.addEventListener('pointerup', () => { if (!envTen) return; envTen = null; storeTabs(); if (tbp.on && !tbp.rec) tbStart(0); render(); });
document.addEventListener('dblclick', e => {
  const h = e.target.closest && e.target.closest('#envsvg rect.envh'); if (!h) return; e.stopImmediatePropagation();
  const T = tbTab(), L = fxLane(), k = +h.dataset.seg; if (!T || !L || !L.env || !L.env[fxEnv] || !L.env[fxEnv][k]) return;
  tbEditTab(() => { const pts = L.env[fxEnv].map(q => q.slice()); pts[k].length = 2; fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); }); render();
}, true);
let envDrag = null;
function envPt(e, svg){ const r = svg.getBoundingClientRect(), PX = +svg.dataset.px, P = ENV_P[svg.dataset.env], H = 72, x = Math.max(0, e.clientX - r.left), yy = Math.max(4, Math.min(H - 4, e.clientY - r.top)), f = (H - 4 - yy) / (H - 8);
  const v = svg.dataset.env === 'cut' ? P[1] * Math.pow(P[2] / P[1], f) : P[1] + (P[2] - P[1]) * f;
  return [Math.round(x / PX / 6) * 6, svg.dataset.env === 'pitch' ? Math.round(v / 100) * 100 : +v.toFixed(svg.dataset.env === 'cut' ? 0 : 3)]; }      // pitch: whole semitones
document.addEventListener('pointerdown', e => {
  const svg = e.target.closest && e.target.closest('#envsvg'); if (!svg) return; e.preventDefault();
  const T = tbTab(), L = fxLane(); if (!T || !L) return; const env = Object.assign({}, L.env || {}), pts = (env[fxEnv] || []).map(q => q.slice()), pt = envPt(e, svg);
  const hit = e.target.tagName === 'circle' ? +e.target.dataset.k : -1;
  tbUndo.push(JSON.stringify(T)); tbRedo = [];
  let k = hit; if (k < 0) { pts.push(pt); pts.sort((a, b) => a[0] - b[0]); k = pts.indexOf(pt); } fxPt = k;
  env[fxEnv] = pts; fxStore(T, L.id, undefined, env); envDrag = {svg, k, id:pointerIdOf(e)}; try { svg.setPointerCapture(e.pointerId); } catch (x) {}
  if (hit < 0) { storeTabs(); render(); envDrag.svg = document.getElementById('envsvg'); }
});
const pointerIdOf = e => e.pointerId;
document.addEventListener('pointermove', e => {
  if (!envDrag) return; const svg = document.getElementById('envsvg'); if (!svg) return; const T = tbTab(), L = fxLane(); if (!T || !L || !L.env || !L.env[fxEnv]) return;
  const pts = L.env[fxEnv].map(q => q.slice()); if (!pts[envDrag.k]) return; pts[envDrag.k] = envPt(e, svg);
  if (L.env[fxEnv][envDrag.k] && L.env[fxEnv][envDrag.k][2]) pts[envDrag.k][2] = L.env[fxEnv][envDrag.k][2];      // a point keeps its curve as it moves
  const moved = pts[envDrag.k]; pts.sort((a, b) => a[0] - b[0]); envDrag.k = pts.indexOf(moved); fxPt = envDrag.k;
  fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); envDraw(svg);
});
document.addEventListener('pointerup', () => { if (!envDrag) return; envDrag = null; storeTabs(); render(); });
document.addEventListener('dblclick', e => {
  const c = e.target.closest && e.target.closest('#envsvg circle'); if (!c) return; const T = tbTab(), L = fxLane(); if (!T || !L || !L.env) return;
  tbUndo.push(JSON.stringify(T)); const pts = (L.env[fxEnv] || []).filter((q, k) => k !== +c.dataset.k); fxStore(T, L.id, undefined, Object.assign({}, L.env, {[fxEnv]:pts})); storeTabs(); render();
});
/* redraw just the line while dragging (a full redraw would lose the pointer) */
function envDraw(svg){
  const T = tbTab(), L = fxLane(), E = (L.env || {})[fxEnv] || [], P = ENV_P[fxEnv], PX = +svg.dataset.px, H = 72, W = +svg.getAttribute('width');
  const y = v => { const r = fxEnv === 'cut' ? Math.log(v / P[1]) / Math.log(P[2] / P[1]) : (v - P[1]) / (P[2] - P[1]); return H - 4 - r * (H - 8); };
  svg.querySelectorAll('polyline, circle, line.flat, rect.envh').forEach(x => x.remove());
  if (!E.length) return; const ns = 'http://www.w3.org/2000/svg', pl = document.createElementNS(ns, 'polyline');
  pl.setAttribute('points', envPts(E, W / PX, fxEnv === 'cut').map(q => `${q[0] * PX},${y(q[1])}`).join(' ')); svg.appendChild(pl); svg.insertAdjacentHTML('beforeend', envHandles(E, PX, y, fxEnv === 'cut'));
  E.forEach((q, k) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', q[0] * PX); c.setAttribute('cy', y(q[1])); c.setAttribute('r', 6); c.dataset.k = k; svg.appendChild(c); });
}
/* ---- export: a WAV of the whole tab (rendered offline, faster than it plays: effects, envelopes, kits and audio takes
   included) and a MIDI file of its note tracks (guitars on their own channels, drums on channel 10, General MIDI). ---- */
const GM_DRUM = {bd:36, sn:38, hh:42, oh:46, t1:50, t2:47, ft:43, cr:49, rd:51};
function tbFileName(T, ext){ return (String(T.name || 'tab').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 50) || 'tab') + '.' + ext; }
async function tbSave(blob, name){
  const file = new File([blob], name, {type:blob.type});
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({files:[file]})) { try { await navigator.share({files:[file]}); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const u = URL.createObjectURL(blob), x = document.createElement('a'); x.href = u; x.download = name; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
/* how long the tab is, in ticks: every heard track's end, on a bar line */
function tbLength(T){
  const bt = T.beats * TQ, spt = 60 / T.bpm / TQ; let end = 0;
  tbLanes(T).forEach(L => { if (!tbHeard(T, L)) return; if (L.kind === 'audio') (L.clips || []).forEach(c => { const d = tbClipDur(c) * tbRepOfC(c); if (d) end = Math.max(end, c.at + d / spt); }); else end = Math.max(end, tbEndOf(T, L)); });
  return Math.ceil(end / bt) * bt;
}
let tbWavBusy = false, tbWavErr = '';
async function tbWav(){
  const T = tbTab(); if (!T || tbWavBusy) return; if (!tbHas(T, 0)) { toast('There’s nothing to hear in this tab yet.'); return; }
  tbWavBusy = true; render(); toast('Making the WAV…');
  try {
    const buf = await tbBounce(T, {}); if (!buf) return;
    tbLoudLast = loudOf(buf); const L0 = tbLoudLast;      // how loud it is, as streaming services measure it
    await tbSave(wavOf(buf), tbFileName(T, 'wav'));
    const plugs = tbLanes(T).some(L => (L.kind === 'wam' || (L.kind === 'keys' && L.url)) && tbHeard(T, L)) || tbLanes(T).concat([tbMst(T)]).some(L => tbHeard(T, L) && fxOf(L).chain.some(p => p.k === 'plug' && p.on));
    toast(`WAV made${plugs ? ', without the plugins (they can’t play offline yet)' : ''}: ${dbTxt(L0.lufs, 'LUFS')}, true peak ${dbTxt(L0.tp, 'dBTP')}`);
  } catch (e) { tbWavErr = String(e && e.stack || e); toast('The WAV couldn’t be made in this browser.'); }
  finally { tbWavBusy = false; render(); }
}
/* the song (or one track of it, o.only; a stem, o.stem: before the master), rendered offline as it plays: an AudioBuffer */
async function tbBounce(T, o){
  getAudio();      // the guitar's sounds are made for the app's own audio first
  await Promise.all(tbLanes(T).filter(L => L.kind === 'gtr' && (o.stem ? !L.mute : tbHeard(T, L))).map(L => gsLoad(gsOf(L))));      // and its recordings loaded
  // everything it needs, loaded first: built-in kits and audio takes
  await Promise.all(tbLanes(T).map(L => L.kind === 'drums' && kitBase(kitOf(L)) ? kitBuiltLoad(kitBase(kitOf(L))) : null).filter(Boolean));
  for (const L of tbLanes(T)) if (L.kind === 'audio') for (const c of L.clips || []) await tbAudLoad(c.take);
  const spt = 60 / T.bpm / TQ, bt = T.beats * TQ, len = tbLength(T), sr = 44100, tail = 2.5, secs = len * spt + tail;
  if (secs > 600) { toast('That’s longer than 10 minutes: too long to make a WAV here.'); return null; }
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, off = new C(2, Math.ceil(sr * secs), sr);
  await dspLoad(off);      // the master's limiter, on the audio thread
  const M = off.createGain(); M.connect(off.destination);      // (the master channel does the rest)
  const S = {srcs:[], mix:{}, dr:0, au:0, dry:!!o.stem}, E = tbEngine(off, M, S), base = 0.05; drOpen = null;
  E.pass(T, null, 0, tick => base + tick * spt, spt, bt, o.only != null ? {only:o.only, stem:!!o.stem} : {});
  return off.startRendering();
}
/* 16-bit stereo PCM */
function wavOf(buf){
  const ch = Math.min(2, buf.numberOfChannels), n = buf.length, dv = new DataView(new ArrayBuffer(44 + n * ch * 2)), w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, buf.sampleRate, true); dv.setUint32(28, buf.sampleRate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  const d = [...Array(ch)].map((_, c) => buf.getChannelData(c)); let o = 44, pk = 0;
  d.forEach(x => { for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; } });
  const g = pk > 0.97 ? 0.97 / pk : 1;      // never clipped: a mix that would be is turned down as a whole
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, d[c][i] * g)); dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([dv.buffer], {type:'audio/wav'});
}
/* MIDI: 480 ticks a quarter note (20 of ours); a guitar note lasts until the next note on its string, a rest, its mute, or 2 beats */
function midiBytes(T){
  const PPQ = 480, K = PPQ / TQ, vlq = v => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
  const track = evs => { evs.sort((x, y) => x.t - y.t || x.o - y.o); let last = 0; const b = []; evs.forEach(e => { b.push(...vlq(Math.max(0, Math.round(e.t - last))), ...e.d); last = Math.round(e.t); }); b.push(0, 0xff, 0x2f, 0); return [0x4d, 0x54, 0x72, 0x6b, (b.length >>> 24) & 255, (b.length >>> 16) & 255, (b.length >>> 8) & 255, b.length & 255, ...b]; };
  const text = (type, s) => { const by = [...new TextEncoder().encode(s)].slice(0, 120); return [0xff, type, ...vlq(by.length), ...by]; };
  const us = Math.round(60e6 / T.bpm), tracks = [track([{t:0, o:0, d:text(3, T.name)}, {t:0, o:1, d:[0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255]}, {t:0, o:2, d:[0xff, 0x58, 4, T.beats, 2, 24, 8]}])];
  let ch = 0;
  tbLanes(T).forEach(L => {
    if (L.kind === 'keys') { const ns = L.notes || []; if (!ns.length) return; if (ch % 16 === 9) ch++; const c0 = ch % 16; ch++; const o = L.at || 0, evs = [{t:0, o:0, d:text(3, L.name)}, {t:0, o:1, d:[0xc0 | c0, (L.snd === 'syn' ? ({Bass:38, Lead:81, Pad:89, Keys:11, Pluck:46, Brass:62, Chip:80})[(SYN_BY[(L.syn || {}).p] || SYN[0]).cat] : ({ep:4, organ:16, synth:81, pad:89})[L.snd]) || 0]}, {t:0, o:1, d:[0xb0 | c0, 7, Math.round(Math.min(1, L.vol) * 100)]}, {t:0, o:1, d:[0xb0 | c0, 10, Math.round(64 + L.pan * 63)]}];
      ns.forEach(n => evs.push({t:(n[0] + o) * K, o:3, d:[0x90 | c0, n[2], n[3]]}, {t:(n[0] + o + n[1]) * K, o:2, d:[0x80 | c0, n[2], 0]})); tracks.push(track(evs)); return; }
    if (L.kind === 'audio' || !L.cols.some(c => c.n.length)) return;
    const st = tbStarts(L).map(x => x + (L.at || 0)), evs = [{t:0, o:0, d:text(3, L.name)}], drum = L.kind === 'drums';
    let c0 = 9; if (!drum) { if (ch % 16 === 9) ch++; c0 = ch % 16; ch++; }      // channel 10 is for drums
    const vol = Math.round(Math.min(1, L.vol) * 100); evs.push({t:0, o:1, d:[0xb0 | c0, 7, vol]}, {t:0, o:1, d:[0xb0 | c0, 10, Math.round(64 + L.pan * 63)]});
    if (!drum) evs.push({t:0, o:1, d:[0xc0 | c0, tbIsBass(L) ? 33 : L.kind === 'wam' ? 0 : 25]});      // steel-string guitar (a plugin track: piano; on a bass neck: bass)
    const tun = tunOf(L);
    L.cols.forEach((c, k) => c.n.forEach(q => {
      if (!drum && tun[q.s] == null) return;
      if (drum) { const n = GM_DRUM[DK[q.s].id], v = q.t === 'g' ? 40 : q.t === 'a' ? 122 : 96; evs.push({t:st[k] * K, o:3, d:[0x90 | c0, n, v]}, {t:(st[k] + Math.min(c.d, 6)) * K, o:2, d:[0x80 | c0, n, 0]}); return; }
      if (q.t === 'x') return;
      let e = st[k] + Math.min(2 * TQ, q.len || 1e9); for (let j = k + 1; j < L.cols.length; j++) { if (!L.cols[j].n.length || L.cols[j].n.some(z => z.s === q.s)) { e = Math.min(e, st[j]); break; } } e = Math.min(e, st[L.cols.length]);
      const n = Math.max(0, Math.min(127, q.t === 'n' || q.t === 'a' ? tbHarmPitch(q, tun) : tun[q.s] + q.f)), v = tbVelOf(q, c, 96);
      evs.push({t:st[k] * K, o:3, d:[0x90 | c0, n, v]}, {t:Math.max(st[k] + 1, e) * K, o:2, d:[0x80 | c0, n, 0]});
    }));
    tracks.push(track(evs));
  });
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, PPQ >> 8, PPQ & 255];
  return new Uint8Array(head.concat(...tracks));
}
const midiOf = T => new Blob([midiBytes(T)], {type:'audio/midi'});
function tbExpHtml(T){
  const L0 = tbLoudLast, busy = tbWavBusy || !!tbStemBusy;
  return fold('tbexp', 'Export', 'WAV, stems, MIDI', `<div class="row"><button type="button" class="btn" data-act="tbwav"${busy ? ' disabled' : ''} title="Every track mixed, through the master, with its effects and envelopes">${tbWavBusy ? 'Making the WAV…' : 'WAV mixdown'}</button>
      <button type="button" class="btn" data-act="tbstems"${busy ? ' disabled' : ''} title="Each track as its own WAV, before the master">${tbStemBusy ? 'Stem ' + tbStemBusy + '…' : 'Stems'}</button>
      <button type="button" class="btn" data-act="tbmidi" title="The guitar and drum tracks as notes, for any DAW">MIDI file</button></div>
    ${L0 ? `<div class="row nw loudrep"><span class="info">Last WAV: <b>${dbTxt(L0.lufs, 'LUFS')}</b>, true peak <b>${dbTxt(L0.tp, 'dBTP')}</b>${L0.tp > -1 ? ' (over −1: it may distort once a streaming service squeezes it)' : ''}</span></div>` : ''}
    <span class="hint tip">The WAV is the whole tab once through, as you hear it (mute or solo to leave tracks out), through the Master, with a couple of seconds for the last sounds to die away. Its loudness is measured the way streaming services do: most play songs at about −14 LUFS and turn louder ones down, so going much past that only costs you punch. Keep the true peak under −1 dBTP. Stems are each track on its own (muted ones left out), all the length of the song, 24-bit, before the Master, so they add up to the mix: for Logic or a mix engineer. The MIDI file has a track for each guitar and drum track, at the tab’s tempo and time; drums use the General MIDI map on channel 10, and audio tracks aren’t in it.</span>`);
}
/* ---- instrument tracks: a Web Audio Module (WAM 2) plugin played by the track's notes, written on the neck like a guitar
   track. A plugin loads from its own web address, from the community list at webaudiomodules.com or any address you give;
   it is someone else's code, running in this page. The tab keeps the address and, when you ask, the plugin's settings. ---- */
const WAM_SDK = 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js';
const WAM_LIST = 'https://www.webaudiomodules.com/community/plugins.json', WAM_BASE = 'https://www.webaudiomodules.com/community/plugins/';
const wamHooks = {imp:u => import(u), host:async a => { const {initializeWamHost} = await import(WAM_SDK); const [gid] = await initializeWamHost(a); return gid; }};
const wamI = {};      // track id -> {url, ctx, inst, gui, name, busy, err}
let wamHost = null, wamCat = null, wamCatBusy = false, wamShow = false;
function wamHostFor(a){ if (!wamHost || wamHost.ctx !== a) wamHost = {ctx:a, p:wamHooks.host(a)}; return wamHost.p; }
async function wamLoad(tr){
  const a = getAudio(); if (!a || !wamOk(tr.url)) return;
  const old = wamI[tr.id]; if (old && old.url === tr.url && old.ctx === a && (old.inst || old.busy)) return;
  if (old && old.inst) { try { old.inst.audioNode.disconnect(); } catch (e) {} }
  const W = wamI[tr.id] = {url:tr.url, ctx:a, busy:true, name:tr.plug || ''}; render();
  try {
    const gid = await wamHostFor(a), mod = await wamHooks.imp(tr.url), WAM = mod && mod.default; if (!WAM || !WAM.createInstance) throw new Error('not a plugin');
    const inst = await WAM.createInstance(gid, a); if (wamI[tr.id] !== W) return;
    if (tr.wst) { try { await inst.audioNode.setState(JSON.parse(tr.wst)); } catch (e) {} }
    Object.assign(W, {inst, busy:false, name:(inst.descriptor && inst.descriptor.name) || inst.name || tr.plug || 'Plugin'});
    if (!tr.plug || tr.plug !== W.name) { tr.plug = String(W.name).slice(0, 60); storeTabs(); }
    if (wamMine('inst').some(p => p.url === tr.url && p.name !== W.name)) wamRemember('inst', tr.url, W.name);
  } catch (e) { Object.assign(W, {busy:false, err:'This plugin didn’t load: ' + String(e && e.message || e).slice(0, 140)}); }
  render();
}
/* the plugin, ready on this audio context (and starting to load if it isn't) */
function wamGet(L, a){ const W = wamI[L.id]; if (W && W.inst && W.url === L.url && W.ctx === a) return W; if (L.url && (!W || W.url !== L.url || W.ctx !== getAudio()) && a === getAudio()) wamLoad(L); return null; }
/* every note of a track as [start tick, end tick, MIDI note, velocity]: a note lasts until the next on its string, a rest, its mute, or 2 beats */
function tbSpans(L){
  const tun = tunOf(L), st = tbStarts(L), out = [];
  L.cols.forEach((c, k) => c.n.forEach(q => {
    if (q.t === 'x' || tun[q.s] == null) return;
    let e = st[k] + Math.min(2 * TQ, q.len || 1e9); for (let j = k + 1; j < L.cols.length; j++) if (!L.cols[j].n.length || L.cols[j].n.some(z => z.s === q.s)) { e = Math.min(e, st[j]); break; }
    e = Math.max(st[k] + 1, Math.min(e, st[L.cols.length]));
    out.push([st[k], e, Math.max(0, Math.min(127, q.t === 'n' || q.t === 'a' ? tbHarmPitch(q, tun) : tun[q.s] + q.f)), tbVelOf(q, c, 100)]);
  }));
  return out;
}
/* an instrument track written another way: on a guitar neck, a bass neck or a keyboard. Notes keep their pitch and time;
   on a neck each note finds a string (the highest that has it, so the lowest fret), an octave up or down if it's off the neck,
   and lasts as long as a note length allows */
function tbNeckCols(notes, tun){
  const at = new Map(); notes.forEach(n => { if (!at.has(n[0])) at.set(n[0], []); at.get(n[0]).push(n); });
  const ts = [...at.keys()].sort((a, b) => a - b), lo = tun[0], hi = tun[tun.length - 1] + 24, cols = [];
  const len = d => d >= 6 ? tbFit(d) : 3; let t = 0;
  ts.forEach((s, i) => {
    while (s - t >= 3) { const d = len(s - t); cols.push({d, n:[]}); t += d; }      // a rest up to it
    const ns = at.get(s), end = Math.min(i + 1 < ts.length ? ts[i + 1] : 1e9, s + Math.max(...ns.map(n => n[1]))), used = new Set(), n = [];
    [...new Set(ns.map(x => { let p = x[2]; while (p < lo) p += 12; while (p > hi) p -= 12; return p; }))].sort((a, b) => b - a).forEach(p => {
      for (let k = tun.length - 1; k >= 0; k--) if (!used.has(k) && p >= tun[k] && p - tun[k] <= 24) { used.add(k); n.push({s:k, f:p - tun[k]}); return; }
    });
    const d = len(Math.max(3, end - t)); cols.push({d, n}); t += d;
  });
  return cols.slice(0, TMAX);
}
/* a guitar track moved onto a bass neck or back: the notes an octave down (or up), on the same string and fret where it has one,
   so the techniques stay; the guitar's two high strings find a place on the bass by pitch */
function tbNeckSwap(tr, to){
  const from = tunOf(tr); if (to === 'bass') tr.rep = 'bass'; else delete tr.rep; delete tr.snd;
  const tn = tunOf(tr), sh = to === 'bass' ? -12 : 12, fits = (s, p) => tn[s] != null && p - tn[s] >= 0 && p - tn[s] <= 24;
  (tr.clips || []).flatMap(cl => cl.cols || []).forEach(c => { const used = new Set(), n = [];      // every clip's columns
    c.n.slice().sort((x, y) => x.s - y.s).forEach(q => {
      let p = from[q.s] + (q.t === 'x' ? 0 : q.f) + sh, s = fits(q.s, p) && !used.has(q.s) ? q.s : -1;
      for (let o = 0; s < 0 && o < 3; o++) { for (let k = tn.length - 1; k >= 0; k--) if (!used.has(k) && fits(k, p)) { s = k; break; } if (s < 0) p += p < tn[0] ? 12 : -12; }
      if (s < 0) return; used.add(s); n.push(Object.assign({}, q, {s, f:q.t === 'x' ? q.f : p - tn[s]}));
    });
    c.n = n; });
}
function tbGsndHtml(T){
  const L = T.track || {kind:'gtr', snd:T.gsnd}, bass = tbIsBass(L), cur = gsOf(L);
  return fold('tbgsnd', 'Sound', esc(GSND[cur].name) + (bass ? ' · bass neck' : ''), `<div class="row tbtracks"><div class="seg wrapseg" aria-label="Its sound">${Object.entries(GSND).filter(([, s]) => !!s.bass === bass).map(([k, s]) => `<button type="button" data-act="tbgsnd" data-v="${k}" aria-pressed="${cur === k}">${esc(s.name)}</button>`).join('')}</div>
    ${T.track ? `<div class="seg" aria-label="What it's written on"><button type="button" data-act="tbneck" data-v="gtr" aria-pressed="${!bass}">Guitar neck</button><button type="button" data-act="tbneck" data-v="bass" aria-pressed="${bass}">Bass neck</button></div>` : ''}</div>`, true);
}
const tbRepOf = tr => tr.kind === 'keys' ? 'keys' : tbIsBass(tr) ? 'bass' : 'gtr';
const tbRepHtml = tr => { const rep = tbRepOf(tr); return `<div class="row nw"><span class="rl">Write it on</span><div class="seg" aria-label="What it's written on">${[['gtr', 'Guitar neck'], ['bass', 'Bass neck'], ['keys', 'Keys']].map(([k, t]) => `<button type="button" data-act="tbrep" data-v="${k}" aria-pressed="${rep === k}">${t}</button>`).join('')}</div></div>`; };
function tbRep(tr, to){
  const from = tbRepOf(tr); if (from === to || !['gtr', 'bass', 'keys'].includes(to)) return false;
  const real = tr.__real || tr, clips = real.clips || [];
  // each clip's notes, as pitches and times (read while it's still what it was)
  const notes = clips.map(c => from === 'keys' ? (c.notes || []).map(n => n.slice()) : tbSpans({kind:real.kind, rep:real.rep, cols:c.cols || []}).map(([s, e, p, v]) => [s, e - s, p, v]));
  if (to === 'keys') { real.kind = 'keys'; delete real.rep; clips.forEach((c, i) => { c.notes = notes[i]; delete c.cols; delete c.seq; }); }
  else { real.kind = 'wam'; if (to === 'bass') real.rep = 'bass'; else delete real.rep; delete real.snd; const tun = tunOf(real); clips.forEach((c, i) => { c.cols = tbNeckCols(notes[i], tun); delete c.notes; }); }
  return true;
}
/* stop every plugin's notes (the tab stopped) */
function wamHush(){ Object.values(wamI).forEach(W => { if (!W.inst) return; const n = W.inst.audioNode; try { if (n.clearEvents) n.clearEvents(); n.scheduleEvents({type:'wam-midi', time:W.ctx.currentTime, data:{bytes:[0xb0, 123, 0]}}); } catch (e) {} }); }
async function wamCatalog(){
  if (wamCat || wamCatBusy) return; wamCatBusy = true; render();
  try { const r = await fetch(WAM_LIST); const all = await r.json(); wamAll = Array.isArray(all) ? all : []; wamCat = all.filter(p => p && wamOk(WAM_BASE + p.path) && (p.category || []).some(c => /Instrument/.test(c)) && !(p.category || []).some(c => /External Device/.test(c)) && !/Audio Player/.test((p.category || []).join())).map(p => ({name:String(p.name).slice(0, 60), vendor:String(p.vendor || '').slice(0, 60), desc:String(p.description || '').slice(0, 160), url:WAM_BASE + p.path})); }
  catch (e) { wamCat = []; toast('Couldn’t get the plugin list. Check the connection.'); }
  wamCatBusy = false; render();
}
/* the plugin's own panel stays mounted across redraws */
function wamTouch(box){
  if (!box || box.dataset.touch) return; box.dataset.touch = '1'; let tgt = null, moved = false, x0 = 0, y0 = 0;
  const own = el => el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);      // its own sliders and menus already work by touch
  const send = (type, el, p) => el.dispatchEvent(new MouseEvent(type, {bubbles:true, cancelable:true, composed:true, view:window, clientX:p.clientX, clientY:p.clientY, screenX:p.screenX, screenY:p.screenY, button:0, buttons:type === 'mouseup' || type === 'click' ? 0 : 1}));
  box.addEventListener('touchstart', e => { const el = e.composedPath()[0], p = e.changedTouches[0]; if (own(el) || e.touches.length > 1) return; tgt = el; moved = false; x0 = p.clientX; y0 = p.clientY; send('mousedown', tgt, p); e.preventDefault(); }, {passive:false});
  box.addEventListener('touchmove', e => { if (!tgt) return; const p = e.changedTouches[0]; if (Math.hypot(p.clientX - x0, p.clientY - y0) > 3) moved = true; send('mousemove', tgt, p); e.preventDefault(); }, {passive:false});
  const up = e => { if (!tgt) return; const p = e.changedTouches[0], el = tgt; tgt = null; send('mouseup', el, p); if (!moved) send('click', el, p); e.preventDefault(); };
  box.addEventListener('touchend', up, {passive:false}); box.addEventListener('touchcancel', up, {passive:false});
}
/* a plugin's own controls, in a panel of their own over the page. The page's redraws never touch it: many plugins draw
   themselves again each time they're moved, so a tap on a note used to pile copies up. A finger on the controls works them;
   the strip down the right side scrolls. Fit shrinks controls wider than the screen to fit. */
let wamDockEl = null, wamDockFit = true, wamDockRO = null;
function wamDockFor(){
  if (state.tab !== 'tab') return null;
  if (fxGui) { const X = wamFx[fxGui]; if (X && X.inst) return X; }
  const T = tbDoc(), W = T && T.track && wamI[T.track.id]; return wamShow && W && W.inst ? W : null;
}
function wamDockMake(){
  const d = document.createElement('div'); d.id = 'wamdock'; d.className = 'wamdock'; d.hidden = true; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Plugin controls');
  d.innerHTML = `<div class="wdhead"><b class="wdname"></b><small class="wdtip" hidden>Turn the phone sideways: bigger</small><button type="button" class="chip sel" data-wd="fit" aria-pressed="true" title="Shrink the controls to fit the screen">Fit</button><button type="button" class="ib" data-wd="close" aria-label="Close the controls">✕</button></div>
    <div class="wamscroll"><div class="wamsizer"><div class="wamfit"></div></div></div><div class="wdstrip" title="Drag here to scroll the controls" aria-hidden="true">⋮</div>`;
  d.addEventListener('click', e => { const b = e.target.closest('[data-wd]'); if (!b) return;
    if (b.dataset.wd === 'close') { wamShow = false; fxGui = null; render(); }
    else { wamDockFit = !wamDockFit; b.classList.toggle('sel', wamDockFit); b.setAttribute('aria-pressed', wamDockFit); wamDockSize(); } });
  // the strip: drag it to scroll the controls, up and down or side to side
  const sc = d.querySelector('.wamscroll'), strip = d.querySelector('.wdstrip'); let p0 = null;
  strip.addEventListener('pointerdown', e => { p0 = {x:e.clientX, y:e.clientY}; try { strip.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
  strip.addEventListener('pointermove', e => { if (!p0) return; sc.scrollTop -= e.clientY - p0.y; sc.scrollLeft -= e.clientX - p0.x; p0 = {x:e.clientX, y:e.clientY}; });
  const end = () => { p0 = null; }; strip.addEventListener('pointerup', end); strip.addEventListener('pointercancel', end);
  document.body.appendChild(d); wamTouch(d.querySelector('.wamfit'));
  let raf = 0; const again = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!d.hidden) wamDockSize(); }); };      // once a frame at most: sizing it can make it resize itself
  if (window.ResizeObserver) wamDockRO = new ResizeObserver(again); addEventListener('resize', again);      // and when the phone turns
  return d;
}
function wamDockSize(){
  const d = wamDockEl, fit = d && d.querySelector('.wamfit'), g = fit && fit.firstElementChild, sz = d && d.querySelector('.wamsizer'), sc = d && d.querySelector('.wamscroll'); if (!g) return;
  // its real size: everything it draws, inside its shadow too (its own box can be smaller than its controls), at full size and unclipped
  fit.style.transform = ''; fit.style.width = 'max-content'; fit.style.height = ''; sz.style.width = ''; sz.style.height = ''; sz.style.overflow = 'visible';
  const r0 = fit.getBoundingClientRect(); let w = Math.max(g.scrollWidth, g.offsetWidth, 1), h = Math.max(g.scrollHeight, g.offsetHeight, 1), n = 0;
  const walk = el => { if (n++ > 4000) return; const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) { w = Math.max(w, r.right - r0.left); h = Math.max(h, r.bottom - r0.top); } for (const c of el.children) walk(c); if (el.shadowRoot) for (const c of el.shadowRoot.children) walk(c); };
  walk(g); w = Math.ceil(w); h = Math.ceil(h); sz.style.overflow = '';
  // Fit: the whole of it on the screen, smaller if need be (never bigger)
  const rw = sc.clientWidth - 38, rh = sc.clientHeight - 10, k = wamDockFit && rw > 50 && rh > 50 ? Math.min(1, rw / w, rh / h) : 1;
  fit.style.width = w + 'px'; fit.style.height = h + 'px'; fit.style.transform = k < 1 ? `scale(${k})` : '';
  sz.style.width = Math.ceil(w * k) + 'px'; sz.style.height = Math.ceil(h * k) + 'px';
  d.querySelector('.wdtip').hidden = !(k < 0.75 && innerHeight > innerWidth && w > h);      // a wide plugin on an upright phone: it'd be bigger sideways
}
function wamMount(){
  const o = wamDockFor(); if (!wamDockEl && !o) return; if (!wamDockEl) wamDockEl = wamDockMake();
  document.body.classList.toggle('wdopen', !!o);      // the page gets room under it, to scroll everything clear
  if (!o) { wamDockEl.hidden = true; return; }      // put away, not taken out: it stays as it was
  const fit = wamDockEl.querySelector('.wamfit'), was = wamDockEl.hidden; wamDockEl.hidden = false;
  wamDockEl.querySelector('.wdname').textContent = (o.inst.descriptor && o.inst.descriptor.name) || o.name || 'Plugin';
  if (!o.gui) { o.gui = 'making'; Promise.resolve(o.inst.createGui()).then(g => { o.gui = g; wamMount(); }).catch(() => { o.gui = null; fit.innerHTML = '<span class="info" style="color:#ddd">This plugin has no controls of its own.</span>'; }); }
  if (!o.gui || o.gui === 'making') { if (wamDockRO) wamDockRO.disconnect(); fit.innerHTML = '<span class="info" style="color:#ddd">Opening its controls…</span>'; return; }
  if (o.gui.parentNode !== fit) { if (wamDockRO) wamDockRO.disconnect(); fit.innerHTML = ''; fit.appendChild(o.gui); if (wamDockRO) wamDockRO.observe(o.gui); wamDockSize(); }
  else if (was) wamDockSize();
}
function tbWamHtml(T){
  const tr = T.track, W = wamI[tr.id], st = !tr.url ? 'No plugin yet' : W && W.busy ? 'Loading…' : W && W.err ? W.err : W && W.inst ? 'Ready' : 'Loads when it plays, or tap Load';
  const one = p => `<div class="phfav"><button type="button" class="btn${tr.url === p.url ? ' sel' : ''}" data-act="tbwamuse" data-u="${esc(p.url)}" data-n="${esc(p.name)}"><b>${esc(p.name)}</b><small>${esc(p.vendor)}${p.desc ? ' · ' + esc(p.desc) : ''}</small></button>${p.mine ? `<button type="button" class="ib" data-act="tbwamforget" data-u="${esc(p.url)}" aria-label="Take ${esc(p.name)} off this list">✕</button>` : ''}</div>`;
  const mine = wamMine('inst').map(p => ({name:p.name, vendor:'used by its address', url:p.url, mine:true}));
  const cat = wamCat ? `<small class="wamsrc">From the community list (webaudiomodules.com)</small>${wamCat.length ? wamCat.map(one).join('') : '<span class="info">None found there.</span>'}
    <small class="wamsrc">More, from the ${WAM_EXV} (no licence stated there)</small>${WAM_MORE.filter(p => p.kind === 'inst').map(one).join('')}
    ${mine.length ? `<small class="wamsrc">Yours</small>${mine.map(one).join('')}` : ''}` : '';
  const reps = tbRepHtml(tr);
  return fold('tbwam', 'Instrument', tr.plug ? esc(tr.plug) : 'choose a plugin', `${reps}<div class="row nw"><b>${esc(tr.plug || 'No plugin')}</b><span class="info">${esc(st)}</span></div>
    <div class="row">${tr.url ? `<button type="button" class="btn" data-act="tbwamload">${W && W.inst ? 'Reload' : 'Load'}</button><button type="button" class="chip${wamShow ? ' sel' : ''}" data-act="tbwamgui" aria-pressed="${wamShow}"${W && W.inst ? '' : ' disabled'}>Its controls</button><button type="button" class="btn" data-act="tbwamkeep"${W && W.inst ? '' : ' disabled'} title="Save the plugin’s settings with the tab">Keep its settings</button>` : ''}
      <button type="button" class="btn" data-act="tbwamlist"${wamCatBusy ? ' disabled' : ''}>${wamCat ? 'Community instruments' : wamCatBusy ? 'Getting the list…' : 'Find instruments'}</button></div>
    ${wamShow && W && W.inst ? '<span class="hint">Its controls are open in their own panel. ✕ there closes it.</span>' : ''}
    ${cat ? `<div class="phfavs">${cat}</div>` : ''}
    <div class="row nw"><input class="task-in" id="wamurl" type="url" autocomplete="off" spellcheck="false" placeholder="https://…/index.js" aria-label="A plugin’s address" value="${esc(tr.url && !(wamCat || []).some(p => p.url === tr.url) ? tr.url : '')}"><button type="button" class="btn" data-act="tbwamurl">Use</button></div>
    <span class="hint tip">Write the notes on the neck, as on a guitar track; the plugin plays them. Plugins are Web Audio Modules: someone else’s code, loaded from its own site and run in this page, under its own licence. Only load ones you trust. The community list is at webaudiomodules.com. Instrument tracks aren’t in the WAV yet; they are in the MIDI file.</span>`);
}
/* ---- plugin effects: up to 4 Web Audio Module effects on a track, after the compressor and before the delay and reverb.
   Each slot passes the sound straight through until its plugin has loaded, then the plugin goes in. ---- */
const wamFx = {};      // 'track id:slot' -> {url, ctx, inst, gui, busy, err, wired:{sIn, sOut}}
let wamAll = null, fxAddOpen = false, fxGui = null;
const WAM_FX_MAX = 4;
const WAM_EX = 'https://mainline.i3s.unice.fr/wam2/packages/', WAM_EXV = 'WAM examples (Université Côte d’Azur)';
const WAM_MORE = [
  ['inst', 'Synthesizer', 'OBXD', 'An Oberheim OB-X style polysynth, by Jari Kleimola', 'obxd'], ['inst', 'Synthesizer', 'TinySynth', 'A General MIDI synth (no controls of its own)', 'tinySynth/src'], ['inst', 'Physical model', 'Faust Flute', 'A flute, modelled in Faust (Grame)', 'faustFlute'],
  ['fx', 'Amp Simulator', 'Guitar AmpSim 60s', 'Made with Faust', 'GuitarAmpSim60s'], ['fx', 'Distortion', 'BigMuff Fuzz', 'Made with Faust', 'BigMuff'], ['fx', 'Distortion', 'TS9 Overdrive (Faust)', 'Made with Faust', 'TS9_OverdriveFaustGenerated'],
  ['fx', 'Modulation', 'Stone Phaser Stereo', 'Made with Faust', 'StonePhaserStereo'], ['fx', 'Delay', 'Faust PingPong Delay', 'Made with Faust', 'faustPingPongDelay/plugin'], ['fx', 'Distortion', 'Quadrafuzz', '', 'quadrafuzz/dist'],
  ['fx', 'Amp Simulator', 'Disto Machine', '', 'disto_machine/src'], ['fx', 'Equalizer & Filter', 'Graphic Equaliser', '', 'graphicEqualizer/src'], ['fx', 'Delay', 'PingPongDelay', '', 'pingpongdelay/dist'], ['fx', 'Pitch', 'Csound PitchShifter', '', 'csoundPitchShifter/dist']
].map(([kind, type, name, desc, path]) => ({kind, type, name, desc, vendor:WAM_EXV, url:WAM_EX + path + '/index.js', more:true}));
/* plugins you've used by their address, kept so they're in the lists next time (on every device: it's a setting) */
function wamMine(kind){ return (Array.isArray(state.wamMine) ? state.wamMine : []).filter(p => p && wamOk(p.url) && p.kind === kind); }
function wamRemember(kind, url, name){ const all = (Array.isArray(state.wamMine) ? state.wamMine : []).filter(p => p && p.url !== url); all.unshift({kind, url, name:String(name || url.replace(/\/index\.m?js.*$/, '').split('/').pop() || 'Plugin').slice(0, 60)}); state.wamMine = all.slice(0, 24); save(); }
const wamFxList = () => (wamAll || []).filter(p => (p.category || [])[0] === 'Effect' && (p.category || [])[1] !== 'Visualization' && !/^Audio Input$/.test(p.name)).map(p => ({name:String(p.name).slice(0, 60), type:String((p.category || [])[1] || 'Effect'), vendor:String(p.vendor || '').slice(0, 60), desc:String(p.description || '').slice(0, 160), url:WAM_BASE + p.path})).filter(p => wamOk(p.url)).concat(WAM_MORE.filter(p => p.kind === 'fx').map(p => Object.assign({}, p, {type:'More, from the WAM examples', desc:p.type + (p.desc ? ' · ' + p.desc : '')})), wamMine('fx').map(p => ({name:p.name, type:'Yours', vendor:'used by its address', desc:'', url:p.url, mine:true})));
/* put a slot's plugin in (or, until it's ready, a straight wire) */
function wamFxWire(a, key, P, sIn, sOut){
  const X = wamFx[key];
  if (X && X.inst && X.url === P.url && X.ctx === a) { const n = X.inst.audioNode; try { n.disconnect(); } catch (e) {} sIn.connect(n); n.connect(sOut); X.wired = {sIn, sOut}; return true; }
  sIn.connect(sOut); if (a === getAudio()) wamFxLoad(key, P); return false;
}
async function wamFxLoad(key, P){
  const a = getAudio(); if (!a || !wamOk(P.url)) return;
  const old = wamFx[key]; if (old && old.url === P.url && old.ctx === a && (old.inst || old.busy || old.err)) return;
  if (old && old.inst) { try { old.inst.audioNode.disconnect(); } catch (e) {} }
  const X = wamFx[key] = {url:P.url, ctx:a, busy:true}; render();
  try {
    const gid = await wamHostFor(a), mod = await wamHooks.imp(P.url), WAM = mod && mod.default; if (!WAM || !WAM.createInstance) throw new Error('not a plugin');
    const inst = await WAM.createInstance(gid, a); if (wamFx[key] !== X) return;
    if (P.wst) { try { await inst.audioNode.setState(JSON.parse(P.wst)); } catch (e) {} }
    Object.assign(X, {inst, busy:false}); const nm = inst.descriptor && inst.descriptor.name; if (nm && wamMine('fx').some(p => p.url === P.url && p.name !== nm)) wamRemember('fx', P.url, nm);
    // playing already: swap the straight wire for the plugin
    Object.values(tbp.mix || {}).forEach(m => (m.node.slots || []).forEach(s => { if (s.key === key && s.url === P.url) { try { s.sIn.disconnect(); } catch (e) {} wamFxWire(a, key, P, s.sIn, s.sOut); } }));
  } catch (e) { Object.assign(X, {busy:false, err:'Didn’t load: ' + String(e && e.message || e).slice(0, 120)}); }
  render();
}
function wamFxDrop(id){ Object.keys(wamFx).forEach(k => { if (k.split(':')[0] === String(id)) { const X = wamFx[k]; if (X.inst) { try { X.inst.audioNode.disconnect(); } catch (e) {} } delete wamFx[k]; } }); if (fxGui && fxGui.split(':')[0] === String(id)) fxGui = null; }
/* ---- the pedalboard: a track's pedals in the order the sound goes through them. Tap one for its settings; drag it along to
   reorder (or ◀ ▶); ＋ adds a built-in effect or a plugin. Each kind has its colour: drive orange, modulation purple,
   delay and reverb blue, dynamics green, EQ and filter teal, other plugins grey. ---- */
let fxSel = 0;      // the pedal whose settings are open (its id)
const FX_COL = {filter:'eqf', eq:'eqf', drive:'drv', comp:'dyn', delay:'tim', reverb:'tim', lim:'dyn'};
const fxColOf = P => { if (P.k !== 'plug') return FX_COL[P.k]; const t = (P.type || '') + ' ' + (P.name || '');
  return /distort|amp|overdrive|fuzz|muff|ts9|disto/i.test(t) ? 'drv' : /modul|chorus|phaser|flanger|tremolo|pitch|vibrato/i.test(t) ? 'mod' : /delay|reverb|echo|verb|hole/i.test(t) ? 'tim' : /equali|filter|\beq\b/i.test(t) ? 'eqf' : /dynamic|compress|limit/i.test(t) ? 'dyn' : 'plg'; };
const fxName = P => P.k === 'plug' ? (P.name || 'Plugin') : FX_UI[P.k][0];
const FX_DLY = {'16':'1/16', '8':'1/8', '8d':'1/8.', '4t':'1/4 trip', '4':'1/4'};
/* a pedal's main setting, in a few words */
const fxSum = P => { if (P.k === 'plug') return P.type || 'Plugin'; const U = FX_UI[P.k], s = (i, v) => U[1][i][5](v);
  return P.k === 'filter' ? ({lowpass:'Low-pass', highpass:'High-pass', bandpass:'Band'})[P.type] + ' ' + s(0, P.f) : P.k === 'eq' ? [s(0, P.lo), s(1, P.mid), s(2, P.hi)].join(' ') : P.k === 'drive' ? s(0, P.amt)
    : P.k === 'comp' ? s(1, P.ratio) + ' at ' + s(0, P.th) : P.k === 'delay' ? FX_DLY[P.sync] + ' · ' + s(1, P.mix) : P.k === 'lim' ? s(0, P.gain) + ' · ' + s(1, P.ceil) : s(0, P.size) + ' · ' + s(1, P.mix); };
function tbBoardHtml(L){
  const ch = fxOf(L).chain, sel = ch.find(P => P.id === fxSel), plugs = ch.filter(P => P.k === 'plug').length;
  const tile = P => `<button type="button" class="pedal c-${fxColOf(P)}${P.on ? '' : ' off'}${P.id === fxSel ? ' sel' : ''}" data-act="tbpdsel" data-v="${P.id}" data-pd="${P.id}" aria-pressed="${P.id === fxSel}" title="${esc(fxName(P))}: tap for its settings, drag to move it"><b>${esc(fxName(P))}</b><small>${esc(P.on ? fxSum(P) : 'bypassed')}</small></button>`;
  const arrow = '<i class="pdarrow" aria-hidden="true">›</i>';
  const board = `<div class="pedals" id="pedals" aria-label="The effects, in order"><span class="pdend">In</span>${ch.map(tile).join(arrow)}${ch.length ? arrow : ''}${ch.length < FX_MAXP ? `<button type="button" class="pedal pdadd${fxAddOpen ? ' sel' : ''}" data-act="tbpdlist" aria-expanded="${fxAddOpen}" aria-label="Add an effect">＋</button>` : ''}<span class="pdend">Out</span></div>`;
  return board + (fxAddOpen ? fxAddHtml(plugs) : '') + (sel ? fxPedalHtml(L, sel, ch) : ch.length ? '<span class="hint">Tap a pedal for its settings; drag one along to change the order.</span>' : '<span class="hint">No effects yet: ＋ adds one.</span>');
}
/* the settings of the pedal picked */
function fxPedalHtml(L, P, ch){
  const i = ch.indexOf(P), key = L.id + ':' + P.id, X = P.k === 'plug' && wamFx[key];
  const head = `<div class="row nw pdhead c-${fxColOf(P)}"><b>${esc(fxName(P))}</b><button type="button" class="chip${P.on ? ' sel' : ''}" data-act="tbpdon" aria-pressed="${P.on}" title="Bypass it (it stays in its place)">${P.on ? 'On' : 'Bypassed'}</button>
    <button type="button" class="ib" data-act="tbpdmv" data-v="-1" aria-label="Earlier in the chain"${i > 0 ? '' : ' disabled'}>◀</button><button type="button" class="ib" data-act="tbpdmv" data-v="1" aria-label="Later in the chain"${i < ch.length - 1 ? '' : ' disabled'}>▶</button><button type="button" class="ib" data-act="tbpddel" aria-label="Take ${esc(fxName(P))} off">✕</button></div>`;
  if (P.k === 'plug') { const st = !P.on ? 'bypassed' : X && X.busy ? 'Loading…' : X && X.err ? X.err : X && X.inst ? 'Ready' : 'Loads when it plays';
    return `<div class="pddetail">${head}<div class="row nw"><span class="info">${esc(st)}</span><button type="button" class="btn${fxGui === key ? ' sel' : ''}" data-act="tbpdgui"${X && X.inst ? '' : ' disabled'}>Its controls</button><button type="button" class="btn" data-act="tbpdkeep" title="Keep its settings with the tab"${X && X.inst ? '' : ' disabled'}>Keep its settings</button></div>
      <span class="hint tip">A plugin effect is a Web Audio Module: someone else’s code from its own site, running in this page under its own licence. Only add ones you trust. Plugins play live; the WAV leaves them out for now.</span></div>`; }
  const [name, ps] = FX_UI[P.k];
  return `<div class="pddetail">${head}
    ${P.k === 'filter' ? `<div class="seg" aria-label="Filter type">${[['lowpass', 'Low-pass'], ['highpass', 'High-pass'], ['bandpass', 'Band']].map(([v, t]) => `<button type="button" data-act="tbpdtype" data-v="${v}" aria-pressed="${P.type === v}">${t}</button>`).join('')}</div>` : ''}
    ${P.k === 'delay' ? `<div class="seg" aria-label="Delay time">${Object.entries(FX_DLY).map(([v, t]) => `<button type="button" data-act="tbpdsync" data-v="${v}" aria-pressed="${P.sync === v}">${t}</button>`).join('')}</div>` : ''}
    ${ps.map(([p, lab, lo, hi, sc, show]) => `<label class="fxs"><small>${lab}</small><input type="range" min="0" max="1000" value="${fxFrom(lo, hi, sc, P[p])}" data-fx="${P.id}.${p}" aria-label="${name} ${lab}"><output>${show(P[p])}</output></label>`).join('')}</div>`;
}
/* ＋: the built-in effects, then plugin effects (the community's, the examples', yours) or any plugin's address */
function fxAddHtml(plugs){
  const groups = {}; wamFxList().forEach(p => (groups[p.type] = groups[p.type] || []).push(p));
  const kindOf = p => p.type === 'Yours' ? '' : p.type.startsWith('More') ? (p.desc || '').split(' · ')[0] : p.type;
  const chip = p => `<button type="button" class="chip pdchip c-${fxColOf({k:'plug', type:kindOf(p), name:p.name})}" data-act="tbpdplug" data-u="${esc(p.url)}" data-n="${esc(p.name)}" data-t="${esc(kindOf(p))}" title="${esc(p.vendor + (p.desc ? ': ' + p.desc : ''))}">${esc(p.name)}</button>${p.mine ? `<button type="button" class="ib" data-act="tbwamforget" data-u="${esc(p.url)}" aria-label="Take ${esc(p.name)} off this list">✕</button>` : ''}`;
  const plugList = plugs >= FX_MAXPLUG ? `<span class="info">Up to ${FX_MAXPLUG} plugins on a track.</span>`
    : `${wamAll ? '' : `<span class="info">${wamCatBusy ? 'Getting the community plugin list…' : 'No community plugin list yet.'}</span>`}${Object.entries(groups).map(([g, list]) => `<div class="pfxgrp"><small>${esc(g)}${g.startsWith('More') ? ' (no licence stated there)' : ''}</small><div class="row">${list.map(chip).join('')}</div></div>`).join('')}
    <div class="row nw"><input class="task-in" id="wamfxurl" type="url" autocomplete="off" spellcheck="false" placeholder="https://…/index.js" aria-label="A plugin effect’s address"><button type="button" class="btn" data-act="tbpdurl">Use</button></div>`;
  return `<div class="pdadds"><div class="pfxgrp"><small>Built in</small><div class="row">${Object.keys(FX_UI).filter(k => k !== 'lim' || mstOn).map(k => `<button type="button" class="chip pdchip c-${FX_COL[k]}" data-act="tbpdadd" data-v="${k}">${FX_UI[k][0]}</button>`).join('')}</div></div>${plugList}</div>`;
}
/* ---- the drum step sequencer: a pattern of steps (16ths, 8ths or 8th triplets) over 1 to 4 bars, repeated. While a drum track
   is in Steps, its columns are made from the pattern, so it plays, mixes and exports like any other; Tab turns it back into
   columns to write fills by hand. seq: {res (steps a beat), bars, rep, h:[[drum, step, kind]]}, kind '' | 'a' | 'g'. ---- */
const SEQ_RES = [[4, '16ths'], [2, '8ths'], [3, '8th triplets']];
let seqHit = '';      // what a tap puts in: a normal hit, an accent or a ghost note
function seqClean(x){
  if (!x || typeof x !== 'object' || ![2, 3, 4].includes(x.res)) return null;
  const bars = num(x.bars, 1, 4, 1), rep = num(x.rep, 1, 64, 4), seen = new Set();
  const h = (Array.isArray(x.h) ? x.h : []).filter(e => Array.isArray(e) && num(e[0], 0, 8, -1) >= 0 && num(e[1], 0, 4 * 12 * 4 - 1, -1) >= 0 && !seen.has(e[0] + ':' + e[1]) && seen.add(e[0] + ':' + e[1])).map(e => e[2] === 'a' || e[2] === 'g' ? [e[0], e[1], e[2]] : [e[0], e[1]]);
  return {res:x.res, bars, rep, h};
}
const seqSteps = (sq, T) => sq.bars * T.beats * sq.res;
/* the pattern, as the track's columns: a column a step, repeated */
function seqApply(tr, T){
  const sq = tr.seq; if (!sq) return; const per = seqSteps(sq, T), d = TQ / sq.res, by = {};
  sq.h.forEach(([s, i, k]) => { if (i < per) (by[i] = by[i] || []).push(Object.assign({s, f:0}, k ? {t:k} : {})); });
  const rep = Math.max(1, Math.min(sq.rep, Math.floor(TMAX / per))), cols = [];
  for (let r = 0; r < rep; r++) for (let i = 0; i < per; i++) cols.push({d, n:(by[i] || []).map(q => Object.assign({}, q))});
  tr.cols = cols;
}
/* from Tab to Steps: the first bars of the track, rounded to the grid */
function seqFrom(tr, T, res){
  const d = TQ / res, bars = 1, per = bars * T.beats * res, st = tbStarts(tr), h = [], seen = new Set(); let off = 0;
  tr.cols.forEach((c, k) => { const i = Math.round(st[k] / d); if (Math.abs(i * d - st[k]) > 0.01) off++; if (i >= per) return; c.n.forEach(q => { const key = q.s + ':' + i; if (seen.has(key)) return; seen.add(key); h.push(q.t === 'a' || q.t === 'g' ? [q.s, i, q.t] : [q.s, i]); }); });
  const total = st[tr.cols.length] || 0, rep = Math.max(1, Math.ceil(total / (per * d)));
  return {seq:{res, bars, rep:Math.min(64, rep), h}, off};
}
function tbSeqHtml(T){
  const tr = T.track, sq = tr.seq, TT = tbTab(), per = seqSteps(sq, TT), beat = sq.res, bar = TT.beats * sq.res, has = {};
  sq.h.forEach(([s, i, k]) => { has[s + ':' + i] = k || 'n'; });
  const head = Array.from({length:per}, (_, i) => `<i class="${i % bar ? i % beat ? '' : 'bt' : 'br'}">${i % beat ? '' : (Math.floor(i / beat) % TT.beats) + 1}</i>`).join('');
  const rows = DROWS.map(s => `<div class="seqrow"><b title="${DK[s].name}">${DK[s].sh}</b>${Array.from({length:per}, (_, i) => { const k = has[s + ':' + i];
    return `<button type="button" class="seqc${k ? ' on k-' + k : ''}${i % bar ? i % beat ? '' : ' bt' : ' br'}" data-act="tbseq" data-s="${s}" data-i="${i}" aria-label="${DK[s].name}, step ${i + 1}${k ? (k === 'a' ? ', accent' : k === 'g' ? ', ghost' : ', on') : ''}" aria-pressed="${!!k}"></button>`; }).join('')}</div>`).join('');
  return `<div class="seqwrap" id="seqgrid"><div class="seqgrid" style="--n:${per}"><div class="seqrow seqhead"><b></b>${head}</div>${rows}</div></div>
    <div class="tbtools"><div class="row nw"><div class="seg" aria-label="A tap puts in">${[['', 'Hit'], ['a', 'Accent'], ['g', 'Ghost']].map(([v, t]) => `<button type="button" data-act="tbseqhit" data-v="${v}" aria-pressed="${seqHit === v}">${t}</button>`).join('')}</div>
      <button type="button" class="ib" data-act="tbundo" aria-label="Undo"${tbUndo.length ? '' : ' disabled'}>↶</button><button type="button" class="ib" data-act="tbredo" aria-label="Redo"${tbRedo.length ? '' : ' disabled'}>↷</button>
      <button type="button" class="btn" data-act="tbseqclear"${sq.h.length ? '' : ' disabled'}>Clear</button></div>
    <div class="row nw"><div class="seg" aria-label="Steps">${SEQ_RES.map(([r, t]) => `<button type="button" data-act="tbseqres" data-v="${r}" aria-pressed="${sq.res === r}">${t}</button>`).join('')}</div>
      <div class="seg" aria-label="Pattern length">${[1, 2, 4].map(b => `<button type="button" data-act="tbseqbars" data-v="${b}" aria-pressed="${sq.bars === b}">${b} bar${b > 1 ? 's' : ''}</button>`).join('')}</div></div>
    <div class="row nw"><span class="rl">Plays</span><span class="sp-tempo"><button type="button" class="ib" data-act="tbseqrep" data-v="-1" aria-label="Once fewer"${sq.rep > 1 ? '' : ' disabled'}>−</button><b>${sq.rep}×</b><button type="button" class="ib" data-act="tbseqrep" data-v="1" aria-label="Once more"${sq.rep < 64 ? '' : ' disabled'}>+</button></span>
      <span class="info">${sq.rep * sq.bars} bar${sq.rep * sq.bars > 1 ? 's' : ''} in all</span></div>
    <div class="row"><span class="rl">Start from</span>${Object.entries(TB_BEATS).map(([k, b]) => `<button type="button" class="chip" data-act="tbseqbeat" data-v="${k}">${b[0]}</button>`).join('')}</div>
    <span class="hint tip">Tap a step to put a hit in; tap it again to take it out. Accent and Ghost put in a harder or softer hit. The pattern plays ${sq.rep}× (the loop goes round it). For fills and odd rhythms, switch the track to Tab: the pattern becomes columns you can change one by one.</span></div>`;
}
/* the step under the playhead, lit */
function seqPaint(tick){
  const g = document.getElementById('seqgrid'), T = tbDoc(); if (!g || !T || !T.track || !T.track.seq) return;
  const sq = T.track.seq, TT = tbTab(), per = seqSteps(sq, TT), d = TQ / sq.res, i = tick < 0 ? -1 : Math.floor((tick - (T.track.at || 0)) / d) % per;
  if (g.dataset.on === String(i)) return; g.dataset.on = i;
  g.querySelectorAll('.seqc.now').forEach(x => x.classList.remove('now')); if (i >= 0) g.querySelectorAll(`.seqc[data-i="${i}"]`).forEach(x => x.classList.add('now'));
}
/* ---- the tracklist: every track as a strip on one bar timeline. Drag a strip sideways to move the track in time (by bars),
   drag its ≡ to put it higher or lower, tap to pick it, double tap or hold to open it. ---- */
let TL_PX = 0.6 * (state.tlZoom || 1);      // pixels a tick: 14.4 a beat (zoomed: state.tlZoom)
const tbOff = (T, L) => L.id ? ((T.tracks || []).find(x => x.id === L.id) || {}).at || 0 : T.gat || 0;
function tbOrder(T, lanes){ const o = Array.isArray(T.order) ? T.order : []; if (!o.length) return lanes; const ix = id => { const i = o.indexOf(id); return i < 0 ? 1e6 + id : i; }; return lanes.slice().sort((a, b) => a.id === 0 ? -1 : b.id === 0 ? 1 : ix(a.id) - ix(b.id)); }
function tbLaneEnd(T, L){
  const spt = 60 / T.bpm / TQ; if (L.kind === 'audio') return (L.clips || []).reduce((e, c) => { const d = tbClipDur(c) * tbRepOfC(c); return Math.max(e, c.at + (d || 4 * 60 / T.bpm) / spt); }, 0);
  return tbEndOf(T, L);
}
/* a lane's clips, each as it plays: from its start, and stopping where the next one starts */
function tbClipSegs(kind, clips){
  const cs = (clips || []).filter(Boolean).slice().sort((x, y) => (x.at || 0) - (y.at || 0));
  return cs.map((c, i) => { const s = c.at || 0, nx = cs[i + 1] ? cs[i + 1].at || 0 : Infinity;
    if (kind === 'keys') { const B = tbClipBody('keys', c), ns = B.notes.filter(n => s + n[0] < nx); return {c, at:s, notes:ns, end:Math.min(nx, Math.max(s + TQ, s + (c.len > 0 || c.rep > 1 ? B.dur : keysEnd({notes:ns}))))}; }
    const cols = []; let t = s; for (const col of tbClipBody(kind, c).cols) { if (t >= nx) break; const d = Math.min(col.d, nx - t); cols.push(d === col.d ? col : Object.assign({}, col, {d})); t += d; }
    return {c, at:s, cols, end:Math.min(nx, Math.max(t, s + TQ))}; });
}
/* a small picture of a track: each clip (a box, its notes, hits or waveform in it) */
/* the picked clip's grips, to trim it by a finger: its end (an audio clip: its start too) */
const tlGrips = (x, w, H, both) => `<rect class="mgrip" data-edge="r" x="${(x + w - 8).toFixed(1)}" y="2" width="16" height="${H - 4}" rx="4"/>${both ? `<rect class="mgrip" data-edge="l" x="${(x - 8).toFixed(1)}" y="2" width="16" height="${H - 4}" rx="4"/>` : ''}`;
function tbMini(T, L, W, H){
  const X = t => (t * TL_PX).toFixed(1), sel = (tbTrack(T) || {id:0}).id === L.id ? (L.kind === 'audio' ? tba.clip : (tbClipCur(T, L.id) || {}).id) : null; let s = '';
  if (L.kind === 'audio') (L.clips || []).forEach(c => { if (c.alt) return; const A = tbAudC[c.take], d = (tbClipDur(c) || 4 * 60 / T.bpm) * tbRepOfC(c), w = d / (60 / T.bpm / TQ) * TL_PX; let g = `<rect x="${X(c.at)}" y="3" width="${w.toFixed(1)}" height="${H - 6}" rx="3" class="mclip${c.id === sel ? ' sel' : ''}"/>`;
    if (A && A.peaks) { let p = ''; const N = A.peaks.length, cols = Math.max(2, Math.floor(w / 3)); for (let x = 0; x < cols; x++) { const v = A.peaks[Math.min(N - 1, Math.floor((c.off / A.buf.duration + d / A.buf.duration * x / cols) * N))] * (H / 2 - 5); p += `M${(c.at * TL_PX + x * 3).toFixed(1)} ${H / 2 - v}V${H / 2 + v}`; } g += `<path d="${p}" class="mwave"/>`; }
    else if (!A) tbAudLoad(c.take);
    s += `<g data-tlclip="${c.id}"${c.id === sel ? ' class="sel"' : ''}>${g}${c.id === sel ? tlGrips(c.at * TL_PX, w, H, true) : ''}</g>`; });
  else { const many = (L.clips || []).length > 1;
    tbClipSegs(L.kind, L.clips).forEach(({c, at, cols, notes, end}) => {
      let g = many || c.id === sel ? `<rect x="${X(at)}" y="1" width="${Math.max(4, (end - at) * TL_PX - 1).toFixed(1)}" height="${H - 2}" rx="4" class="mbox${c.id === sel && many ? ' sel' : ''}"/>` : '';      // one clip on its own: no box, as before
      if (L.kind === 'keys') { if (notes.length) { const lo = Math.min(...notes.map(n => n[2])), hi = Math.max(...notes.map(n => n[2])) + 1, rh = (H - 6) / Math.max(12, hi - lo); notes.forEach(n => { g += `<rect x="${X(at + n[0])}" y="${(3 + (hi - 1 - n[2]) * rh).toFixed(1)}" width="${Math.max(2, n[1] * TL_PX - 1).toFixed(1)}" height="${Math.max(2, rh - 0.5).toFixed(1)}" class="mnote"/>`; }); } }
      else { const st = tbStarts({cols}), dr = L.kind === 'drums', rows = dr ? 9 : tunOf(L).length, rh = (H - 6) / rows;
        cols.forEach((col, k) => col.n.forEach(q => { const r = dr ? DROWS.indexOf(q.s) : rows - 1 - q.s; g += `<rect x="${X(at + st[k])}" y="${(3 + r * rh).toFixed(1)}" width="${Math.max(2, col.d * TL_PX - 1).toFixed(1)}" height="${Math.max(2, rh - 1).toFixed(1)}" class="mnote${q.t === 'g' ? ' g' : ''}"/>`; })); }
      s += `<g data-tlclip="${c.id}"${c.id === sel ? ' class="sel"' : ''}>${g}${c.id === sel ? tlGrips(at * TL_PX, (end - at) * TL_PX, H, false) : ''}</g>`; }); }
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`;
}
/* the master's row, under the tracks: its fader and meter, what's on it, and how loud the song is */
function tbMstRow(T, W){
  const M = tbMst(T), on = fxOf(M).chain.filter(P => P.on);
  return `<div class="tlane tlmst${mstOn ? ' cur' : ''}" data-tl="-1"><div class="tlhead"><span class="tlgrip" aria-hidden="true"></span><button type="button" class="tlname" data-act="tbmst" data-v="${mstOn ? 0 : 1}" aria-pressed="${mstOn}" title="The Master: its effects and envelopes">Master<small>${on.length ? esc(on.map(fxName).join(', ')) : 'no effects'}</small></button>
      <div class="tlctl"><input class="tlvol" type="range" min="0" max="150" step="1" value="${Math.round(M.vol * 100)}" data-mix="-1" data-p="vol" aria-label="Master volume" title="Master volume"><span class="tlmeter" data-meter="-1" aria-hidden="true"><i></i></span></div></div>
    <div class="tlbody tlmstb" style="width:${W}px"><span class="mstloud${loud.pk > 0.989 ? ' hot' : ''}" id="mstloud" role="status">${esc(loudText())}</span></div></div>`;
}
function tbListHtml(T){
  const lanes = tbOrder(T, tbLanes(T)), bt = T.beats * TQ, cur = (tbTrack(T) || {id:0}).id;
  const end = Math.max(8 * bt, ...lanes.map(L => tbLaneEnd(T, L))), bars = Math.ceil(end / bt) + 2, W = Math.round(bars * bt * TL_PX), H = 40;
  let ruler = ''; for (let b = 0; b < bars; b++) ruler += `<span style="left:${(b * bt * TL_PX).toFixed(1)}px">${b + 1}</span>`;
  const row = L => `<div class="tlane${L.id === cur ? ' cur' : ''}${L.mute ? ' muted' : ''}" data-tl="${L.id}">
      <div class="tlhead"><span class="tlgrip" data-tlgrip="${L.id}" aria-label="Drag to move ${esc(L.name)} up or down" title="Drag up or down">≡</span><button type="button" class="tlname" data-act="tbtlopen" data-v="${L.id}" title="Open ${esc(L.name)}">${esc(L.name)}<small>${L.kind === 'drums' ? ((L.clips || []).some(c => c.seq) ? 'steps' : 'drums') : L.kind === 'audio' ? 'audio' : L.kind === 'wam' ? esc(L.plug || 'instrument') : L.kind === 'keys' ? (L.url ? esc(L.plug || 'plugin') : 'keys') : 'guitar'}</small></button>
        ${arrHead(T, L)}</div>
      <div class="tlbody" data-tlbody="${L.id}" style="width:${W}px">${regBand(T, "tlregl")}${tbMini(T, L, W, H)}</div></div>`;
  return `<div class="tlist" id="tlist"><div class="tlscroll" id="tlscroll"><div class="tlinner" style="--w:${W}px"><div class="tlruler"><div class="tlhead tlzoom"><span class="info">Zoom</span><button type="button" class="ib" data-act="tbtlzoom" data-v="-1" aria-label="Zoom out">−</button><button type="button" class="ib" data-act="tbtlzoom" data-v="1" aria-label="Zoom in">+</button></div><div class="tlbars" style="width:${W}px" title="Drag across the bars to mark a region (loop it with ↻, or punch into it); tap it to take it away">${ruler}${regBand(T, "tlreg")}<b class="tlph" id="tlph" hidden></b></div></div>${lanes.map(row).join('')}${tbMstRow(T, W)}</div></div></div>
    <span class="hint tip">Drag a track’s strip sideways to move it in time, a bar at a time; drag its ≡ to put it higher or lower. Tap a name to pick that track, double tap a strip (or hold it) to open it.</span>`;
}
/* dragging in the tracklist: a clip along (a bar at a time), the strip between clips moves the whole track, ≡ up or
   down. A tap on a clip picks it (the one the editor writes); hold it, or double tap, to open it. */
let tlDrag = null, tlTap = null, tlTap0 = null;      // (tlTap: a finger down, not yet a tap or a scroll; tlTap0: the last tap, for a double tap)
const tbClipList = (X, id) => id ? ((X.tracks || []).find(x => x.id === id) || {}).clips || [] : (X.gclips || []);
function tbClipPick(id, clip){ const T = tbTab(); if (!T) return; const L = id ? (T.tracks || []).find(x => x.id === id) : null; if (L && L.kind === 'audio') tba.clip = clip; else tbClipSel[T.id + ':' + id] = clip; }
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest && e.target.closest('[data-tlgrip]'), body = !grip && e.target.closest && e.target.closest('[data-tlbody]'); if (!grip && !body) return;
  const id = +(grip ? grip.dataset.tlgrip : body.dataset.tlbody), lane = e.target.closest('.tlane'), cg = body && e.target.closest('[data-tlclip]'), clip = cg ? +cg.dataset.tlclip : null;
  const touch = e.pointerType === 'touch' || e.pointerType === 'pen', eg = body && e.target.closest('.mgrip');
  if (touch && body && !eg && !(cg && cg.classList.contains('sel'))) { tlTap = {id, clip, x:e.clientX, y:e.clientY, pid:e.pointerId, hold:setTimeout(() => { if (tlTap) { const t = tlTap; tlTap = null; if (t.clip != null) tbClipPick(t.id, t.clip); tbTlOpen(t.id); } }, 550)}; return; }      // a finger: a tap picks a clip, a drag scrolls (only the picked clip moves)
  const bx = cg && (cg.querySelector('.mbox, .mclip') || cg).getBoundingClientRect(), au = !!(lane && lane.querySelector('.mclip')), edge = eg ? eg.dataset.edge : touch ? null : bx && bx.width > 20 ? (e.clientX > bx.right - 8 ? 'r' : au && e.clientX < bx.left + 8 ? 'l' : null) : null;      // by its edge: trim it
  tlDrag = {id, clip, cg, edge, touch, kind:grip ? 'v' : 'h', x0:e.clientX, y0:e.clientY, lane, moved:false, hold:setTimeout(() => { if (tlDrag && !tlDrag.moved) { const d = tlDrag; tlDrag = null; if (d.clip != null) tbClipPick(d.id, d.clip); tbTlOpen(d.id); } }, 550)};
  try { (grip || body).setPointerCapture(e.pointerId); } catch (x) {}
  if (grip) e.preventDefault();
});
document.addEventListener('pointermove', e => {
  if (!tlDrag) return; const d = tlDrag, dx = e.clientX - d.x0, dy = e.clientY - d.y0;
  if (!d.moved && Math.hypot(dx, dy) < 8) return; if (!d.moved) { d.moved = true; clearTimeout(d.hold); }
  if (d.kind === 'h' && d.edge) { d.dtk = Math.round(dx / TL_PX / 6) * 6; const r = d.cg.querySelector('.mbox, .mclip'); if (r) { if (d.w0 == null) { d.w0 = +r.getAttribute('width'); d.x0r = +r.getAttribute('x'); } const px = d.dtk * TL_PX; if (d.edge === 'r') r.setAttribute('width', Math.max(4, d.w0 + px)); else { r.setAttribute('x', d.x0r + px); r.setAttribute('width', Math.max(4, d.w0 - px)); } } return; }      // trimming: the box follows
  if (d.kind === 'h') { const T = tbTab(), bt = T.beats * TQ, bars = Math.round(dx / (bt * TL_PX)), cs = tbClipList(T, d.id), mine = d.clip != null ? cs.filter(c => c.id === d.clip) : cs, off = mine.length ? Math.min(...mine.map(c => c.at || 0)) : 0;
    d.bars = Math.max(-Math.floor(off / bt), bars); const px = d.bars * bt * TL_PX;
    if (d.clip != null && d.cg) d.cg.setAttribute('transform', `translate(${px} 0)`); else d.lane.querySelector('svg').style.transform = `translateX(${px}px)`; }
  else { d.lane.style.transform = `translateY(${dy}px)`; d.lane.classList.add('drag'); d.dy = dy; }
});
document.addEventListener('pointerup', () => {
  if (!tlDrag) return; const d = tlDrag; tlDrag = null; clearTimeout(d.hold);
  const T = tbTab(); if (!T) return;
  if (!d.moved) { if (d.kind === 'h' && d.clip != null) { const now = Date.now(), dbl = d.touch && tlTap0 && tlTap0.clip === d.clip && tlTap0.id === d.id && now - tlTap0.at < 450; tlTap0 = {id:d.id, clip:d.clip, at:now}; tbClipPick(d.id, d.clip); if (dbl) tbTlOpen(d.id); else render(); } return; }      // a tap on a clip: it's the one written
  if (d.kind === 'h' && d.edge) { if (d.dtk) clipTrim(T, d.id, d.clip, d.edge, d.dtk); tbClipPick(d.id, d.clip); if (tbp.on && !tbp.rec) tbStart(0); render(); return; }      // trimmed
  if (d.kind === 'h' && d.bars) { const bt = T.beats * TQ, dt = d.bars * bt;
    tbEditTab(X => { const tr = d.id ? (X.tracks || []).find(x => x.id === d.id) : null, audio = tr && tr.kind === 'audio';
      tbClipList(X, d.id).filter(c => d.clip == null || c.id === d.clip).forEach(c => { c.at = Math.max(0, (c.at || 0) + dt); if (!c.at && !audio) delete c.at; }); });
    if (d.clip != null) tbClipPick(d.id, d.clip); }
  if (d.kind === 'v' && d.id) { const lanes = tbOrder(T, tbLanes(T)).map(x => x.id), from = lanes.indexOf(d.id), to = Math.max(1, Math.min(lanes.length - 1, from + Math.round((d.dy || 0) / (d.lane.offsetHeight || 46))));
    if (to !== from) tbEditTab(X => { lanes.splice(from, 1); lanes.splice(to, 0, d.id); X.order = lanes.filter(x => x); }); }
  if (tbp.on && !tbp.rec) tbStart(0); render();
});
document.addEventListener('dblclick', e => { const b = e.target.closest && e.target.closest('[data-tlbody]'); if (!b) return; const cg = e.target.closest('[data-tlclip]'); if (cg) tbClipPick(+b.dataset.tlbody, +cg.dataset.tlclip); tbTlOpen(+b.dataset.tlbody); });
/* a finger on the tracklist: moved, it's a scroll; let go where it was, a tap (it picks the clip); two taps on one clip open it */
document.addEventListener('pointermove', e => { const t = tlTap; if (t && e.pointerId === t.pid && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) { clearTimeout(t.hold); tlTap = null; } });
document.addEventListener('pointerup', e => { const t = tlTap; if (!t || e.pointerId !== t.pid) return; tlTap = null; clearTimeout(t.hold);
  const now = Date.now(), dbl = t.clip != null && tlTap0 && tlTap0.clip === t.clip && tlTap0.id === t.id && now - tlTap0.at < 450; tlTap0 = {id:t.id, clip:t.clip, at:now};
  if (t.clip != null) tbClipPick(t.id, t.clip); if (dbl) tbTlOpen(t.id); else render(); });
document.addEventListener('pointercancel', () => { if (tlTap) { clearTimeout(tlTap.hold); tlTap = null; } if (tlDrag) { clearTimeout(tlDrag.hold); tlDrag = null; render(); } });      // the page scrolled
function tbTlOpen(id){ state.tabView = 'edit'; tbGoTrack(id); render(); }
const tbViewSeg = () => arrBoth() ? `` : `<div class="seg" aria-label="View"><button type="button" data-act="tbview" data-v="list" aria-pressed="${state.tabView === 'list'}" title="Every track on one timeline">▦ Tracks</button><button type="button" data-act="tbview" data-v="edit" aria-pressed="${state.tabView !== 'list'}" title="The track being written">✎ Edit</button></div>`;
function tbListPage(TT, list){
  return `<div class="tbx"><div class="row nw tbtracks">${tbViewSeg()}${arrOnly('tbonly tbonly2')}</div><div class="row tbtracks tbadd">${(TT.tracks || []).length < TB_MAXTR ? ['gtr', 'bass', 'keys', 'drums', 'audio', 'wam'].map(k => `<button type="button" class="chip" data-act="tbaddtrack" data-v="${k}">＋ ${tbKindName(k)}</button>`).join('') : ''}${aimpBtn()}</div>
    ${tbListHtml(TT)}${tbMixHtml(TT)}${tbExpHtml(TT)}
    ${fold('tblist', 'Your tabs', tabs.length, `<div class="phfavs">${list}</div><div class="row"><button type="button" class="btn" data-act="tbnew">＋ New tab</button></div>`)}</div>`;
}
function tbSeqPage(T, TT, list){
  return `<div class="tbx">${tbTracksHtml(TT)}${tbSeqHtml(T)}${tbKitHtml()}${feelHtml(TT)}${tbMixHtml(TT)}${tbFxHtml(TT)}${tbExpHtml(TT)}
    ${fold('tbset', 'Tab settings', `${esc(TT.name)} · ${TT.beats}/4`, `<div class="row"><span class="sp-tempo"><button type="button" class="ib" data-act="tbbeats" data-v="-1" aria-label="Fewer beats a bar"${TT.beats <= 1 ? ' disabled' : ''}>−</button><b>${TT.beats}/4</b><button type="button" class="ib" data-act="tbbeats" data-v="1" aria-label="More beats a bar"${TT.beats >= 12 ? ' disabled' : ''}>+</button></span>
        <button type="button" class="chip${state.tabClick ? ' sel' : ''}" data-act="tbclick" aria-pressed="${!!state.tabClick}">Click</button><button type="button" class="chip${state.tabCount ? ' sel' : ''}" data-act="tbcount" aria-pressed="${!!state.tabCount}">Count in</button></div>`)}
    ${fold('tblist', 'Your tabs', tabs.length, `<div class="phfavs">${list}</div><div class="row"><button type="button" class="btn" data-act="tbnew">＋ New tab</button></div>`)}</div>`;
}
/* ---- keys tracks: notes on a piano roll, written on a keyboard where the neck is (a tap puts the note in at the cursor) or
   drawn on the roll. A note is [start tick, length, MIDI note, velocity]. The sound is made here (piano, electric piano,
   organ, synth, pad: they play in the WAV too) or by a plugin instrument. ---- */
const KEYS_SND = {piano:'Piano', ep:'Electric piano', organ:'Organ', synth:'Synth', pad:'Pad', syn:'Synth presets'};      // syn: the built-in synth, its preset and knobs in tr.syn (synth.js)
const KEYS_LO = 36, KEYS_HI = 96;      // C2 to C7 on the keyboard
const kst = {at:0, sel:-1, lo:55, drag:null};      // the cursor, the note picked, the lowest row the roll shows, a drag
const isBlack = p => [1, 3, 6, 8, 10].includes(p % 12);
const pName = p => ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][p % 12] + (Math.floor(p / 12) - 1);
function keysClean(ns){ return (Array.isArray(ns) ? ns : []).filter(n => Array.isArray(n) && num(n[0], 0, 1e7, -1) >= 0 && num(n[1], 1, 1e5, 0) && num(n[2], 0, 127, -1) >= 0).slice(0, 4000).map(n => [n[0], n[1], n[2], num(n[3], 1, 127, 100)]); }
const keysEnd = L => (L.notes || []).reduce((e, n) => Math.max(e, n[0] + n[1]), 0);
/* where any track ends, in ticks from the start of the tab */
function tbEndOf(T, L){
  const spt = 60 / T.bpm / TQ;
  if (L.kind === 'audio') return (L.clips || []).reduce((e, c) => { const d = tbClipDur(c) * tbRepOfC(c); return Math.max(e, c.at + (d || 4 * 60 / T.bpm) / spt); }, 0);
  return (L.at || 0) + (L.kind === 'keys' ? keysEnd(L) : tbStarts(L)[L.cols.length]);
}
/* the built-in sounds: a few oscillators each, shaped by an envelope; a note rings on a little after it ends */
function keysVoice(a, dest, snd, p, t0, dur, vel, srcs, pfn){
  if (snd && typeof snd === 'object') return synthVoice(a, dest, snd, p, t0, dur, vel, srcs, pfn);      // the built-in synth: its patch
  const f = 440 * Math.pow(2, (p - 69) / 12), v = vel / 127, g = a.createGain(), out = a.createGain(); out.gain.value = 0.22 * v; g.connect(out); out.connect(dest);
  const osc = (type, fr, gain, det) => { const o = a.createOscillator(), og = a.createGain(); o.type = type; o.frequency.value = fr; if (det) o.detune.value = det; if (pfn) pfn(o.detune, det || 0); og.gain.value = gain; o.connect(og); og.connect(g); srcs.push(o); return o; };
  const t1 = t0 + dur; let end = t1 + 0.3, os = [];
  g.gain.setValueAtTime(0.0001, t0);
  if (snd === 'piano') { os = [osc('triangle', f, 1), osc('sine', f * 2, 0.35), osc('sine', f * 3, 0.12)]; g.gain.exponentialRampToValueAtTime(1, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.4); g.gain.setTargetAtTime(0.0001, t0 + 0.4, 0.9 + 200 / f); g.gain.setTargetAtTime(0.0001, t1, 0.12); end = t1 + 0.7; }
  else if (snd === 'ep') { const m = a.createOscillator(), mg = a.createGain(); m.frequency.value = f; if (pfn) pfn(m.detune, 0); mg.gain.setValueAtTime(f * 1.6, t0); mg.gain.exponentialRampToValueAtTime(f * 0.15, t0 + 0.6); m.connect(mg); srcs.push(m); os = [osc('sine', f, 1)]; mg.connect(os[0].frequency); os.push(m);
    g.gain.exponentialRampToValueAtTime(1, t0 + 0.003); g.gain.setTargetAtTime(0.25, t0 + 0.02, 0.7); g.gain.setTargetAtTime(0.0001, t1, 0.15); end = t1 + 0.8; }
  else if (snd === 'organ') { os = [osc('sine', f, 1), osc('sine', f * 2, 0.6), osc('sine', f * 3, 0.35), osc('sine', f * 4, 0.2), osc('sine', f / 2, 0.4)]; g.gain.linearRampToValueAtTime(0.8, t0 + 0.01); g.gain.setValueAtTime(0.8, t1); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.05); end = t1 + 0.1; }
  else if (snd === 'synth') { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(Math.min(16000, f * 12), t0); lp.frequency.exponentialRampToValueAtTime(Math.min(16000, f * 2.5), t0 + 0.35); g.disconnect(); g.connect(lp); lp.connect(out);
    os = [osc('sawtooth', f, 0.6, -6), osc('sawtooth', f, 0.6, 6)]; g.gain.exponentialRampToValueAtTime(1, t0 + 0.005); g.gain.setTargetAtTime(0.6, t0 + 0.05, 0.2); g.gain.setTargetAtTime(0.0001, t1, 0.08); end = t1 + 0.5; }
  else { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 4); g.disconnect(); g.connect(lp); lp.connect(out);
    os = [osc('sawtooth', f, 0.45, -9), osc('sawtooth', f, 0.45, 9), osc('triangle', f / 2, 0.4)]; g.gain.linearRampToValueAtTime(0.8, t0 + 0.35); g.gain.setValueAtTime(0.8, Math.max(t0 + 0.35, t1)); g.gain.setTargetAtTime(0.0001, Math.max(t0 + 0.35, t1), 0.4); end = Math.max(t0 + 0.35, t1) + 2; }
  os.forEach(o => { o.start(t0); o.stop(end); });
}
/* a note now (a tap on the keyboard): the plugin, if it's ready, else the built-in sound */
function keysPlayNow(tr, p, vel){
  const a = getAudio(); if (!a) return; if (a.state !== 'running') a.resume().catch(() => {});
  const W = tr.url && wamI[tr.id]; if (W && W.inst) { try { if (!W.dest) W.inst.audioNode.connect(master); W.inst.audioNode.scheduleEvents({type:'wam-midi', time:a.currentTime, data:{bytes:[0x90, p, vel || 100]}}, {type:'wam-midi', time:a.currentTime + 0.45, data:{bytes:[0x80, p, 0]}}); } catch (e) {} return; }
  keysVoice(a, tbTapDest(), tr.snd === 'syn' ? synPatch(tr) : tr.snd || 'piano', p, a.currentTime + 0.01, 0.4, vel || 100, []);      // through the track's pedals
}
/* the keyboard, where the neck is: the notes at the cursor are lit */
function keysBoardHtml(tr){
  const on = new Set((tr.notes || []).filter(n => n[0] <= kst.at && n[0] + n[1] > kst.at).map(n => n[2])), whites = [];
  for (let p = KEYS_LO; p <= KEYS_HI; p++) if (!isBlack(p)) whites.push(p);
  const W = 100 / whites.length;
  const wk = whites.map((p, i) => `<button type="button" class="pk w${on.has(p) ? ' on' : ''}" data-pk="${p}" style="left:${(i * W).toFixed(3)}%;width:${W.toFixed(3)}%" aria-label="${pName(p)}">${p % 12 === 0 ? `<small>${pName(p)}</small>` : ''}</button>`).join('');
  const bk = []; whites.forEach((p, i) => { if (p + 1 <= KEYS_HI && isBlack(p + 1)) bk.push(`<button type="button" class="pk b${on.has(p + 1) ? ' on' : ''}" data-pk="${p + 1}" style="left:${((i + 0.68) * W).toFixed(3)}%;width:${(W * 0.64).toFixed(3)}%" aria-label="${pName(p + 1)}"></button>`); });
  return `<div class="pkeys" id="pkeys"><div class="pkin">${wk}${bk.join('')}</div></div>`;
}
/* the piano roll: 2 octaves at a time (▲ ▼ move them), time left to right; zoomed in and out (state.keysZoom), its rows taller on a touch screen */
const prPX = () => 1.25 * (state.keysZoom || 1), prRH = () => matchMedia("(pointer: coarse)").matches ? 22 : 15;
/* the picked note's end, to drag it longer or shorter: big enough for a finger */
const prGrip = (tr, lo, hi, PX, RH) => { const n = kst.sel >= 0 && (tr.notes || [])[kst.sel]; if (!n || n[2] < lo || n[2] >= hi) return ''; const x = (n[0] + n[1]) * PX; return `<rect class="prgrip" data-k="${kst.sel}" x="${(x - 9).toFixed(1)}" y="${(hi - 1 - n[2]) * RH}" width="18" height="${RH}" rx="4"><title>Drag to make it longer or shorter</title></rect>`; };
function keysRollHtml(T){
  const tr = T.track, TT = tbTab(), bt = TT.beats * TQ, PX = prPX(), RH = prRH(), lo = kst.lo, hi = lo + 24, H = (hi - lo) * RH;
  const end = Math.max(4 * bt, keysEnd(tr) + bt, kst.at + bt), W = Math.round((Math.ceil(end / bt) + 1) * bt * PX), g = state.keysGrid || 6;
  let rows = ''; for (let p = lo; p < hi; p++) { const y = (hi - 1 - p) * RH; rows += `<rect x="0" y="${y}" width="${W}" height="${RH}" class="${isBlack(p) ? 'kb' : 'kw'}${p % 12 === 0 ? ' kc' : ''}"/>`; }
  let lines = ''; for (let x = 0; x <= W / PX; x += g) lines += `<line x1="${x * PX}" y1="0" x2="${x * PX}" y2="${H}" class="${x % bt ? x % TQ ? 'g' : 'b' : 'bar'}"/>`;
  const notes = (tr.notes || []).map((n, k) => n[2] >= lo && n[2] < hi ? `<rect x="${n[0] * PX + 0.5}" y="${(hi - 1 - n[2]) * RH + 1}" width="${Math.max(3, n[1] * PX - 1)}" height="${RH - 2}" rx="3" class="pn${k === kst.sel ? ' sel' : ''}" data-k="${k}" style="opacity:${(0.45 + 0.55 * n[3] / 127).toFixed(2)}"/>` : '').join('');
  const out = (tr.notes || []).filter(n => n[2] < lo || n[2] >= hi), below = out.filter(n => n[2] < lo).length, above = out.length - below;
  let labels = ''; for (let p = lo; p < hi; p++) if (p % 12 === 0 || p === lo) labels += `<span style="top:${(hi - 1 - p) * RH}px">${pName(p)}</span>`;
  let ruler = ''; for (let b = 0; b * bt * PX < W; b++) ruler += `<span style="left:${b * bt * PX + 3}px">${b + 1}</span>`;
  return `<div class="proll"><div class="prside"><button type="button" class="ib" data-act="tbkoct" data-v="12" aria-label="An octave up"${hi > 120 ? ' disabled' : ''}>▲${above ? `<small>${above}</small>` : ''}</button><div class="prlab" style="height:${H}px">${labels}</div><button type="button" class="ib" data-act="tbkoct" data-v="-12" aria-label="An octave down"${lo < 12 ? ' disabled' : ''}>▼${below ? `<small>${below}</small>` : ''}</button></div>
    <div class="prscroll" id="prscroll"><div class="prruler" style="width:${W}px" data-kruler="1">${ruler}<b class="tba-cur" style="left:${kst.at * PX}px"></b></div>
    <svg class="prsvg" id="prsvg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-lo="${lo}" data-hi="${hi}" data-px="${PX}" data-rh="${RH}" role="img" aria-label="Piano roll: tap to put a note in, drag one to move it, drag its end to make it longer, double tap to take it out">${rows}${lines}${notes}${prGrip(tr, lo, hi, PX, RH)}<line x1="${kst.at * PX}" y1="0" x2="${kst.at * PX}" y2="${H}" class="cur"/><line id="prph" x1="0" y1="0" x2="0" y2="${H}" class="ph" visibility="hidden"/></svg></div></div>`;
}
function tbKeysHtml(T){
  const tr = T.track, TT = tbTab(), n = kst.sel >= 0 && (tr.notes || [])[kst.sel], bt = TT.beats * TQ, len = state.keysLen || 24, g = state.keysGrid || 6;
  return `${keysRollHtml(T)}
    <div class="tbtools"><div class="row nw"><button type="button" class="ib" data-act="tbkmove" data-v="-1" aria-label="Cursor back"${kst.at > 0 ? '' : ' disabled'}>◀</button><button type="button" class="ib" data-act="tbkmove" data-v="1" aria-label="Cursor on">▶</button>
      <span class="info">Bar ${Math.floor(kst.at / bt) + 1}, beat ${((kst.at % bt) / TQ + 1).toFixed(kst.at % TQ ? 2 : 0).replace(/\.?0+$/, '')}</span>
      <button type="button" class="ib" data-act="tbundo" aria-label="Undo"${tbUndo.length ? '' : ' disabled'}>↶</button><button type="button" class="ib" data-act="tbredo" aria-label="Redo"${tbRedo.length ? '' : ' disabled'}>↷</button></div>
    <div class="row nw"><span class="rl">Length</span><div class="seg" aria-label="A new note’s length">${TBASE.slice(0, 5).map(([b, t]) => `<button type="button" data-act="tbklen" data-v="${b}" aria-pressed="${len === b}">${t}</button>`).join('')}<button type="button" data-act="tbklen" data-v="8" aria-pressed="${len === 8}" title="8th triplet">⅛³</button></div></div>
    <div class="row nw"><span class="rl">Grid</span><div class="seg" aria-label="What notes snap to">${[[24, '1/4'], [12, '1/8'], [6, '1/16'], [8, '1/8³'], [3, '1/32']].map(([v, t]) => `<button type="button" data-act="tbkgrid" data-v="${v}" aria-pressed="${g === v}">${t}</button>`).join('')}</div><span class="rl">Zoom</span><button type="button" class="ib" data-act="tbkzoom" data-v="-1" aria-label="Zoom out"${(state.keysZoom || 1) <= 0.5 ? " disabled" : ""}>−</button><button type="button" class="ib" data-act="tbkzoom" data-v="1" aria-label="Zoom in"${(state.keysZoom || 1) >= 4 ? " disabled" : ""}>+</button>
      <button type="button" class="chip tog${state.keysStep ? ' sel' : ''}" data-act="tbkstep" aria-pressed="${!!state.keysStep}" title="After a note from the keyboard, move the cursor on by its length (off: stack a chord)">Move on</button></div>
    ${n ? `<div class="row nw tbclipsel"><b>${pName(n[2])}</b><span class="cl">How hard</span><div class="seg">${[[50, 'Soft'], [90, 'Medium'], [120, 'Hard']].map(([v, t]) => `<button type="button" data-act="tbkvel" data-v="${v}" aria-pressed="${Math.abs(n[3] - v) < 15}">${t}</button>`).join('')}</div><button type="button" class="btn" data-act="tbkdel">✕ Note</button></div>` : ''}
    <div class="row nw"><span class="rl">Sound</span><div class="seg wrapseg" aria-label="Its sound">${Object.entries(KEYS_SND).map(([k, t]) => `<button type="button" data-act="tbksnd" data-v="${k}" aria-pressed="${!tr.url && (tr.snd || 'piano') === k}">${t}</button>`).join('')}<button type="button" data-act="tbksnd" data-v="plug" aria-pressed="${!!tr.url}">Plugin…</button></div></div>
    <span class="hint tip">Tap the keyboard up top to put a note in at the cursor (tap the ruler to move the cursor); or tap the roll. Drag a note to move it, drag its right end to make it longer or shorter, double tap it to take it out. ▲ ▼ show other octaves; a number on them says how many notes are out of sight.</span></div>
    ${tr.url || kst.plug ? tbWamHtml(T) : (tr.snd === "syn" ? synthHtml(tr) : "") + tbRepHtml(tr)}`;
}
function tbKeysPage(T, TT, list){
  return `<div class="tbx">${tbTracksHtml(TT)}${tbKeysHtml(T)}${midiHtml()}${feelHtml(TT)}${tbMixHtml(TT)}${tbFxHtml(TT)}${tbExpHtml(TT)}
    ${fold('tblist', 'Your tabs', tabs.length, `<div class="phfavs">${list}</div><div class="row"><button type="button" class="btn" data-act="tbnew">＋ New tab</button></div>`)}</div>`;
}
/* a key tapped: the note in at the cursor (the same note there again takes it out) */
function keysPut(p){
  const T = tbDoc(); if (!T || T.kind !== 'keys') return; const tr = T.track, len = state.keysLen || 24, ns = tr.notes || [];
  const k = ns.findIndex(n => n[2] === p && n[0] === kst.at);
  tbEditTab(() => { tr.notes = ns; if (k >= 0) ns.splice(k, 1); else ns.push([kst.at, len, p, 100]); ns.sort((x, y) => x[0] - y[0] || x[2] - y[2]); });
  if (k < 0) { keysPlayNow(tr, p, 100); kst.sel = tr.notes.findIndex(n => n[2] === p && n[0] === kst.at); if (state.keysStep) kst.at += len; } else kst.sel = -1;
  if (p < kst.lo || p >= kst.lo + 24) kst.lo = Math.max(0, Math.min(103, 12 * Math.floor(p / 12) - 5));
}
/* the roll, by hand: tap, drag, stretch, double tap */
function keysPt(e, svg){ const r = svg.getBoundingClientRect(), PX = +svg.dataset.px, RH = +svg.dataset.rh, hi = +svg.dataset.hi, x = e.clientX - r.left, y = e.clientY - r.top; return {tick:Math.max(0, x / PX), p:hi - 1 - Math.floor(y / RH), x}; }
/* the roll by hand. A mouse: press to put a note in (or pick one up), drag to move it, drag its end to size it.
   A finger: a drag scrolls the roll; a tap picks a note (or puts one in); the picked note drags, and its grip sizes it. */
document.addEventListener('pointerdown', e => {
  const svg = e.target.closest && e.target.closest('#prsvg'); if (!svg) return; const T = tbDoc(); if (!T || T.kind !== 'keys') return;
  const tr = T.track, ns = tr.notes = tr.notes || [], g = state.keysGrid || 6, pt = keysPt(e, svg), PX = +svg.dataset.px, snap = x => Math.round(x / g) * g;
  const touch = e.pointerType === 'touch' || e.pointerType === 'pen', grip = e.target.classList.contains('prgrip'), onNote = e.target.classList.contains('pn'), k0 = grip || onNote ? +e.target.dataset.k : -1;
  if (touch && !grip && (k0 < 0 || k0 !== kst.sel)) { kst.tap = {x:e.clientX, y:e.clientY, k:k0, pt, id:e.pointerId}; return; }      // decided when it's let go: a tap, or a scroll
  e.preventDefault(); tbUndo.push(JSON.stringify(tbTab())); tbRedo = [];
  let k = k0, mode = grip ? 'size' : 'move';
  if (k >= 0) { const n = ns[k]; if (!grip && !touch && pt.x > (n[0] + n[1]) * PX - 7) mode = 'size'; kst.sel = k; }
  else { const t0 = Math.floor(pt.tick / g) * g, nn = [t0, state.keysLen || 24, pt.p, 100]; ns.push(nn); ns.sort((x, y) => x[0] - y[0] || x[2] - y[2]); k = ns.indexOf(nn); kst.sel = k; keysPlayNow(tr, pt.p, 100); mode = 'new'; }
  const n = ns[k]; kst.drag = {k, mode, t0:n[0], p0:n[2], d0:n[1], x0:pt.tick, y0:pt.p, moved:false, note:n, snap};
  try { svg.setPointerCapture(e.pointerId); } catch (x) {} storeTabs(); if (!touch) render();      // (a finger's drag keeps the roll as it is until it's let go)
});
document.addEventListener('pointermove', e => {
  const d = kst.drag; if (!d) return; const svg = document.getElementById('prsvg'); if (!svg) return; const pt = keysPt(e, svg), n = d.note;
  if (d.mode === 'size') n[1] = Math.max(state.keysGrid || 6, d.snap(d.d0 + pt.tick - d.x0));
  else { const t = Math.max(0, d.snap(d.t0 + pt.tick - d.x0)), p = Math.max(0, Math.min(127, d.p0 + pt.p - d.y0)); if (t !== n[0] || p !== n[2]) { d.moved = true; n[0] = t; if (p !== n[2]) { n[2] = p; keysPlayNow(tbDoc().track, p, 80); } } }
  const r = svg.querySelector(`.pn[data-k="${d.k}"]`), gr = svg.querySelector('.prgrip'), PX = +svg.dataset.px, RH = +svg.dataset.rh, hi = +svg.dataset.hi;
  if (r) { r.setAttribute('x', n[0] * PX + 0.5); r.setAttribute('y', (hi - 1 - n[2]) * RH + 1); r.setAttribute('width', Math.max(3, n[1] * PX - 1)); }
  if (gr) { gr.setAttribute('x', ((n[0] + n[1]) * PX - 9).toFixed(1)); gr.setAttribute('y', (hi - 1 - n[2]) * RH); }
});
/* a finger let go without moving: pick the note it was on, or put a note in there */
function prTap(t){
  const T = tbDoc(); if (!T || T.kind !== 'keys') return; const tr = T.track, ns = tr.notes = tr.notes || [], g = state.keysGrid || 6;
  if (t.k >= 0 && ns[t.k]) { kst.sel = t.k; keysPlayNow(tr, ns[t.k][2], ns[t.k][3]); render(); return; }
  const nn = [Math.floor(t.pt.tick / g) * g, state.keysLen || 24, t.pt.p, 100];
  tbEditTab(() => { ns.push(nn); ns.sort((x, y) => x[0] - y[0] || x[2] - y[2]); }); kst.sel = ns.indexOf(nn); keysPlayNow(tr, t.pt.p, 100); render();
}
document.addEventListener('pointerup', e => { const t = kst.tap; if (t && e.pointerId === t.id) { kst.tap = null; if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10) prTap(t); } });
document.addEventListener('pointercancel', () => { kst.tap = null; if (kst.drag) { kst.drag = null; render(); } });      // the page scrolled instead
document.addEventListener('pointerup', () => { const d = kst.drag; if (!d) return; kst.drag = null; const T = tbDoc(); if (T && T.track && T.track.notes) { T.track.notes.sort((x, y) => x[0] - y[0] || x[2] - y[2]); kst.sel = T.track.notes.indexOf(d.note); } storeTabs(); render(); });
document.addEventListener('dblclick', e => { const r = e.target.closest && e.target.closest('#prsvg .pn'); if (!r) return; const T = tbDoc(); if (!T || T.kind !== 'keys') return; tbEditTab(() => { T.track.notes.splice(+r.dataset.k, 1); }); kst.sel = -1; render(); });
document.addEventListener('click', e => {
  const k = e.target.closest && e.target.closest('#pkeys [data-pk]'); if (k) { keysPut(+k.dataset.pk); tbRender(); return; }
  const ru = e.target.closest && e.target.closest('[data-kruler]'); if (ru) { const r = ru.getBoundingClientRect(), g = state.keysGrid || 6; kst.at = Math.max(0, Math.round((e.clientX - r.left) / prPX() / g) * g); kst.sel = -1; render(); }
});
/* playing: the keys sounding, lit */
function keysPaint(tick){
  const box = document.getElementById('pkeys'), T = tbDoc(), ph = document.getElementById('prph'), o = T && T.track ? T.track.at || 0 : 0;
  if (ph) { if (tick < 0) ph.setAttribute('visibility', 'hidden'); else { const x = (tick - o) * prPX(); ph.setAttribute('x1', x); ph.setAttribute('x2', x); ph.setAttribute('visibility', 'visible'); } }
  if (!box || !T || T.kind !== 'keys') return; const on = new Set(tick < 0 ? [] : (T.track.notes || []).filter(n => n[0] + o <= tick && n[0] + o + n[1] > tick).map(n => n[2])), key = [...on].join();
  if (box.dataset.on === key) return; box.dataset.on = key; box.querySelectorAll('.pk.playing').forEach(x => x.classList.remove('playing')); on.forEach(p => { const x = box.querySelector(`[data-pk="${p}"]`); if (x) x.classList.add('playing'); });
}
function tbRecBtn(){
  let r = null; try { r = rec; } catch (e) {} const mine = (!!r && (r.owned === 'tab' || r.owned === 'track')) || midi.rec, onto = (tbDoc() || {}).kind === 'audio' || ((tbDoc() || {}).kind === 'keys' && midiIns().length > 0);
  return `<button type="button" class="chip tbrec${mine ? ' sel' : ''}" data-act="tbrec" aria-pressed="${mine}" title="${mine ? 'Stop recording' : onto ? ((tbDoc() || {}).kind === 'keys' ? 'Record what you play on the MIDI keyboard, from the cursor' : 'Record onto this audio track, from the cursor') : 'Record yourself over the tab, with all its tracks. The take goes in Practice, Takes.'}"${r && !mine ? ' disabled' : ''}>${mine ? (midi.rec ? '■ <span class="tl">Stop</span>' : '■ <span data-rec-time>0:00</span>') : '● <span class="tl">Rec</span>'}</button>`;
}
let tbc = {c:0, s:5}, tbUndo = [], tbRedo = [], tbDelArm = null, tbNum = null;     // the cursor (column, string), undo, a delete waiting for its second tap, a number being typed
function tbOpen(id){ tbLast = null; tbSel = null; mstOn = false; state.tabCur = id; state.tabTrack = 0; const T = tbDoc(); tbc = {c:T ? T.cols.length : 0, s:5}; tbUndo = []; tbRedo = []; tbNum = null; if (tbp.on) tbStop(true); }
function tbEdit(fn){ const T = tbDoc(); if (!T) return; tbUndo.push(JSON.stringify(tbTab())); if (tbUndo.length > 200) tbUndo.shift(); tbRedo = []; fn(T); tbc.c = Math.max(0, Math.min(tbc.c, T.cols.length)); storeTabs(); }
function tbUndoDo(redo){
  const T = tbTab(), from = redo ? tbRedo : tbUndo, to = redo ? tbUndo : tbRedo; if (!T || !from.length) return false;
  to.push(JSON.stringify(T)); const o = tbClean(JSON.parse(from.pop()));
  if (o) { Object.assign(T, o, {id:T.id}); if (!o.tracks) delete T.tracks; ['gmute', 'gsolo', 'gvol', 'gpan', 'gfx', 'genv', 'gsnd', 'order'].forEach(k => { if (o[k] == null) delete T[k]; }); }      // (its clips come with it; gat and cols are its first clip's)
  if (state.tabTrack && !tbTrack(T)) state.tabTrack = 0;
  tbc.c = Math.min(tbc.c, tbDoc().cols.length); storeTabs(); return true;
}
const tbAt = T => T.cols[tbc.c] || null;
const tbNew = () => Object.assign({d:state.tabDur, n:[]}, state.tabPm && !(tbDoc() || {}).kind ? {pm:true} : {});      // new columns stay palm-muted while you're muting
/* muting one note: it stops ringing len ticks after it starts. tbStarts: where each column starts, in ticks. */
const tbStarts = T => { let a = 0; return T.cols.map(c => { const x = a; a += c.d; return x; }).concat([a]); };
/* the note still ringing on string s just before column c (none after a rest or a newer note) */
function tbRinging(T, c, s){
  for (let j = Math.min(c, T.cols.length) - 1; j >= 0; j--) { const z = T.cols[j]; if (!z.n.length) return null; const q = z.n.find(x => x.s === s); if (q) return q.t === 'x' ? null : {j, q}; }
  return null;
}
/* where each muted note stops, as marks: 'column:string' -> 'at' (the mute is where that column starts) or 'in' (partway through it) */
function tbMutes(T){
  const st = tbStarts(T), out = new Map();
  T.cols.forEach((c, k) => c.n.forEach(q => {
    if (!q.len || q.t === 'x') return;
    const mt = st[k] + q.len; let j = k + 1;
    while (j < T.cols.length && st[j + 1] <= mt) { if (!T.cols[j].n.length || T.cols[j].n.some(x => x.s === q.s)) return; j++; }      // cut sooner anyway
    if (j < T.cols.length && st[j] < mt && (!T.cols[j].n.length || T.cols[j].n.some(x => x.s === q.s))) return;
    if (st[j] === mt) { if (j < T.cols.length && T.cols[j].n.some(x => x.s === q.s)) return; out.set(j + ':' + q.s, 'at'); }
    else out.set((j - 1) + ':' + q.s, j - 1 === k ? 'own' : 'in');
  }));
  return out;
}
function tbMuteHere(){
  const T = tbDoc(); if (!T || T.kind) return;
  const r = tbRinging(T, tbc.c, tbc.s); if (!r) { toast('Nothing is ringing on this string here.'); return; }
  const st = tbStarts(T); tbEdit(T => { T.cols[r.j].n.find(x => x.s === tbc.s).len = st[tbc.c] - st[r.j]; });
}
/* selecting columns: from the anchor to the cursor. The copied columns stay while the page is open, for any tab. */
let tbSel = null, tbClip = null, tbShift = false;
const tbRange = T => { if (!tbSel || !T.cols.length) return null; const a = Math.max(0, Math.min(tbSel.a, tbc.c, T.cols.length - 1)), b = Math.min(T.cols.length - 1, Math.max(tbSel.a, tbc.c)); return b >= a ? [a, b] : null; };
function tbCopy(cut){
  const T = tbDoc(), r = T && tbRange(T); if (!r) return;
  tbClip = clone(T.cols.slice(r[0], r[1] + 1)); tbSel = null;
  if (cut) { tbEdit(T => T.cols.splice(r[0], r[1] - r[0] + 1)); tbc.c = r[0]; }
  toast(`${cut ? 'Cut' : 'Copied'} ${tbClip.length} column${tbClip.length === 1 ? '' : 's'}. Paste puts ${tbClip.length === 1 ? 'it' : 'them'} in at the cursor.`);
}
function tbSelDel(){ const T = tbDoc(), r = T && tbRange(T); if (!r) return; tbSel = null; tbEdit(T => T.cols.splice(r[0], r[1] - r[0] + 1)); tbc.c = r[0]; }
function tbPasteCols(){
  const T = tbDoc(); if (!T || !tbClip || !tbClip.length) return;
  if (T.cols.length + tbClip.length > TMAX) { toast('That would make the tab too long.'); return; }
  const n = tbClip.length; tbSel = null; tbEdit(T => T.cols.splice(tbc.c, 0, ...clone(tbClip))); tbc.c += n;
}
/* triplet groups, for their brackets: three in the time of two (a "3"), or six 16th triplets filling a beat (a "6").
   A group never crosses a bar line; one that's cut short is marked as not full. */
function tbTuplets(T){
  const st = tbStarts(T), bt = T.beats * TQ, out = [], tri = k => { const d = T.cols[k] && tbDec(T.cols[k].d); return !!d && d.m === 'tri'; };
  let k = 0;
  while (k < T.cols.length) {
    if (!tri(k)) { k++; continue; }
    const barEnd = (Math.floor(st[k] / bt) + 1) * bt;
    if (T.cols[k].d === 4 && st[k] % TQ === 0 && st[k] + TQ <= barEnd && k + 5 < T.cols.length && T.cols.slice(k, k + 6).every(c => c.d === 4)) { out.push({from:k, to:k + 5, n:6, full:true}); k += 6; continue; }
    const span = T.cols[k].d * 3; let j = k, acc = 0;
    while (j < T.cols.length && acc < span && st[j] < barEnd && tri(j)) { acc += T.cols[j].d; j++; }
    out.push({from:k, to:j - 1, n:3, full:acc === span}); k = j;
  }
  return out;
}
const tbW = d => Math.max(14, Math.round(24 + 9 * Math.log2(d / 6)));
/* palm mute: the column at the cursor, and the ones written after it, until it's turned off */
function tbPmToggle(){
  const T = tbDoc(); if (!T || T.kind) return;
  const c = tbAt(T), on = !(c ? c.pm : state.tabPm); state.tabPm = on;
  if (c) tbEdit(T => { if (on) T.cols[tbc.c].pm = true; else delete T.cols[tbc.c].pm; });
}
/* the bars, by where the beats fall: [{from, to, ticks}]; the last one is the bar being written (maybe empty) */
function tbBars(T){
  const bt = T.beats * TQ, bars = []; let cur = {from:0, ticks:0};
  T.cols.forEach((c, k) => { cur.ticks += c.d; if (cur.ticks >= bt) { bars.push(Object.assign(cur, {to:k + 1})); cur = {from:k + 1, ticks:0}; } });
  bars.push(Object.assign(cur, {to:T.cols.length}));
  return bars;
}
/* a note as tab text: h7 p5 /9 \5 7b 7~ x. A slide shows which way it goes from the last note on that string. */
const tbPre = (q, pf) => q.t === 'n' ? '<' : q.t === 'h' ? 'h' : q.t === 'p' ? 'p' : q.t === 's' ? (pf != null && pf > q.f ? '\\' : '/') : '';
const tbCore = q => q.t === 'x' ? 'x' : String(q.f) + (q.t === 'b' ? 'b' : q.t === 'v' ? '~' : q.t === 'n' ? '>' : q.t === 'a' ? 'PH' : '');
/* a note on the tab sheet: a ghost note in brackets, an accent bold (its class), slap and pop as T and P beside it, as bass tab writes them */
const tbShow = (q, pf) => { const x = tbPre(q, pf) + tbCore(q); return (q.dy === 'g' ? '(' + x + ')' : x) + (q.at ? `<sup>${q.at}</sup>` : ''); };
/* how hard a note is played, as a MIDI velocity (for plugins and the MIDI file) */
const tbVelOf = (q, c, base) => q.dy === 'g' ? 45 : q.dy === 'a' ? 122 : q.at ? 112 : c.pm ? 70 : q.t === 'h' || q.t === 'p' ? 80 : base;
/* the sound of how a note is played, put between it and its track: harder or softer (a ghost, duller too); a slap or a pop,
   brighter, with the click of a thumb hitting the string or a finger snapping it back. Returns where the note goes. */
const tbNoise = new WeakMap();
function tbTouch(a, dest, q, t, S){
  let nd = dest;
  if (q.at) {
    const hs = a.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = q.at === 'P' ? 1800 : 900; hs.gain.value = q.at === 'P' ? 11 : 8; hs.connect(nd); nd = hs;
    let nb = tbNoise.get(a); if (!nb) { nb = a.createBuffer(1, Math.round(a.sampleRate * 0.05), a.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; tbNoise.set(a, nb); }
    const n = a.createBufferSource(), bp = a.createBiquadFilter(), ng = a.createGain(); n.buffer = nb; bp.type = 'bandpass'; bp.frequency.value = q.at === 'P' ? 4200 : 2000; bp.Q.value = 1.2;
    ng.gain.setValueAtTime(q.at === 'P' ? 0.45 : 0.35, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.03); n.connect(bp); bp.connect(ng); ng.connect(dest); n.start(t); n.stop(t + 0.05); if (S) S.srcs.push(n);
  }
  if (q.dy === 'g') { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200; lp.connect(nd); nd = lp; }
  const vf = q.dy === 'a' ? 1.5 : q.dy === 'g' ? 0.4 : q.at ? 1.2 : 1;
  if (vf !== 1) { const vg = a.createGain(); vg.gain.value = vf; vg.connect(nd); nd = vg; }
  return nd;
}
/* put a note on string s at fret f in the cursor's column. From the neck, the same note again takes it off; Step moves on. */
function tbPut(s, f, fromNeck){
  const T = tbDoc(); if (!T) return; tbSel = null;
  if (tbc.c >= T.cols.length && T.cols.length >= TMAX) { toast('That tab is as long as it can be.'); return; }
  let off = false;
  tbEdit(T => {
    if (tbc.c >= T.cols.length) T.cols.push(tbNew());
    const c = T.cols[tbc.c], k = c.n.findIndex(q => q.s === s);
    if (k >= 0 && fromNeck && c.n[k].f === f && c.n[k].t !== 'x') { c.n.splice(k, 1); off = true; }
    else if (k >= 0) { c.n[k] = Object.assign({}, c.n[k], {f}); if (c.n[k].t === 'x') delete c.n[k].t; }
    else c.n.push({s, f});
    if (T.kind === 'drums' && !off && (s === 2 || s === 3)) c.n = c.n.filter(q => q.s !== 5 - s);      // the hi-hat is open or closed, not both
  });
  tbc.s = s;
  if (!off) { const wt = T.track && T.track.kind === 'wam' && wamI[T.track.id]; if (T.kind === 'drums') drumHit(s, 0, null, '', kitCur(), tbTapDest()); else if (wt && wt.inst) { const nn = tunOf(T.track)[s] + f, a = getAudio(); try { if (!wt.dest) wt.inst.audioNode.connect(master); wt.inst.audioNode.scheduleEvents({type:'wam-midi', time:a.currentTime, data:{bytes:[0x90, nn, 100]}}, {type:'wam-midi', time:a.currentTime + 0.5, data:{bytes:[0x80, nn, 0]}}); } catch (e) {} } else pluck(tunOf(T.track)[s] + f, 0, false, gsOf(T.track || {kind:'gtr', snd:T.gsnd}), tbTapDest); if (fromNeck && state.tabAdv) tbc.c = Math.min(tbc.c + 1, T.cols.length); }
}
function tbTech(t){
  if ((tbDoc() || {}).kind) return;
  const T = tbDoc(), c = T && tbAt(T), q = c && c.n.find(z => z.s === tbc.s);
  if (!q && t !== 'x') { toast('Put a note on this string first.'); return; }
  if (t === 'n' && q.t !== 'n' && !TB_NH[q.f]) { toast('No natural harmonic at that fret. They ring at frets 3, 4, 5, 7, 9, 12, 16, 19 and 24.'); return; }
  tbEdit(T => {
    if (tbc.c >= T.cols.length) T.cols.push(tbNew());
    const c = T.cols[tbc.c], q = c.n.find(z => z.s === tbc.s);
    if (!q) c.n.push({s:tbc.s, f:0, t:'x'});
    else if (q.t === t) delete q.t; else q.t = t;
  });
}
/* every length a column can have, longest first; a stretch of time as rests, longest first (null when it can't be written) */
const TB_ANY = [...new Set(TBASE.flatMap(([b]) => ['', 'dot', 'tri'].map(m => tbMake(b, m))))].filter(Number.isInteger).sort((a, b) => b - a), TB_ALL = TB_ANY.filter(v => v >= 4);
function tbRests(g, any){ const L = any ? TB_ANY : TB_ALL, out = []; while (g > 0) { const x = L.find(v => v <= g); if (!x) return null; out.push(x); g -= x; } return out; }
/* a new length for column k that leaves the notes after it where they were: a shorter note leaves a rest behind it,
   a longer one takes the time from the rests after it. Without the rests to take, the rest of the tab moves. */
function tbResize(T, k, d){
  const c = T.cols[k], old = c.d; c.d = d;
  if (k >= T.cols.length - 1 || d === old) return;
  // take as few of the rests after it as it needs, and write what's left of them (and of the old length) as rests again
  for (let j = k + 1, acc = 0; ; acc += T.cols[j++].d) {
    const left = old - d + acc, r = left >= 0 && tbRests(left);
    if (r) { T.cols.splice(k + 1, j - k - 1, ...r.map(x => ({d:x, n:[]}))); return; }
    if (j >= T.cols.length || T.cols[j].n.length) return;
  }
}
function tbSetDur(b, m){
  const T = tbDoc(); if (!T) return;
  const d = tbMake(b, m); if (!Number.isInteger(d)) { toast('A 32nd can’t be dotted.'); return; } state.tabDur = d;
  if (tbAt(T)) tbEdit(T => tbResize(T, tbc.c, d));
}
/* split the column into n of the same time: the notes stay in the first, the rest are empty for new notes */
const tbCanSplit = (c, n) => !!c && tbDurOk(c.d / n);
function tbSplit(n){
  const T = tbDoc(), c = T && tbAt(T); if (!c) return;
  if (!tbCanSplit(c, n)) { toast(`A ${tbLenName(c.d)} can't be split in ${n === 2 ? 'two' : 'three'}.`); return; }
  if (T.cols.length + n - 1 > TMAX) { toast('That tab is as long as it can be.'); return; }
  const d = c.d / n;
  tbEdit(T => { T.cols[tbc.c].d = d; T.cols.splice(tbc.c + 1, 0, ...Array.from({length:n - 1}, () => Object.assign({d, n:[]}, c.pm ? {pm:true} : {}))); });
  state.tabDur = d; tbc.c++;
}
function tbCurDur(){ const T = tbDoc(), c = T && tbAt(T); return tbDec(c ? c.d : state.tabDur) || {b:12, m:''}; }
function tbDupBar(){
  const T = tbDoc(); if (!T || !T.cols.length) return;
  const bars = tbBars(T), b = bars.find(x => tbc.c >= x.from && tbc.c < x.to) || bars.filter(x => x.to > x.from).pop(); if (!b) return;
  if (T.cols.length + b.to - b.from > TMAX) { toast('That tab is as long as it can be.'); return; }
  tbEdit(T => { T.cols.splice(b.to, 0, ...clone(T.cols.slice(b.from, b.to))); }); tbc.c = b.to;
}
/* ---- a chord by name: its easiest shape goes in the column, named above it; Other shape walks up the neck ---- */
let tbChordQ = '', tbLast = null;     // what's typed in the chord box; the chord last put in (for Other shape)
const tbFound = q => String(q || '').trim() ? (findChords(q).slice(0, 6).map(c => `<button type="button" class="chip" data-act="tbchordadd" data-r="${c.root}" data-t="${c.type}" title="${CHORDS[c.type].name}">＋ ${c.name}</button>`).join('') || '<span class="info">Start with a note, A to G, then the chord: Am7, G, F♯m, C7♯9</span>') : '';
function tbChordAdd(root, type){
  const T = tbDoc(); if (!T || !CHORDS[type]) return;
  const p = {root, type}, vs = pinVoicings(p).sort((a, b) => shapeCenter(a.shape) - shapeCenter(b.shape)), v = pinVoicing(p, vs);
  if (!v) { toast('No shape for that chord in this tuning.'); return; }
  if (tbc.c >= T.cols.length && T.cols.length >= TMAX) { toast('That tab is as long as it can be.'); return; }
  const name = pn(rootName(root, CHORDS[type].labels)) + CHORDS[type].sym;
  tbEdit(T => { if (tbc.c >= T.cols.length) T.cols.push(tbNew()); Object.assign(T.cols[tbc.c], {n:v.shape.map(q => ({s:q.s, f:q.f})), lab:name.slice(0, 24)}); });
  tbLast = {root, type, name, vs, k:vs.indexOf(v), c:tbc.c};
  strumMidis(v.shape.map(q => TUNINGS[state.tuning].midi[q.s] + q.f), .035, true);
  if (state.tabAdv) tbc.c = Math.min(tbc.c + 1, T.cols.length);
}
function tbChordNext(){
  const T = tbDoc(), L = tbLast; if (!T || !L || !T.cols[L.c] || L.vs.length < 2) return;
  L.k = (L.k + 1) % L.vs.length; const sh = L.vs[L.k].shape;
  tbEdit(T => { T.cols[L.c].n = sh.map(q => ({s:q.s, f:q.f})); });
  strumMidis(sh.map(q => TUNINGS[state.tuning].midi[q.s] + q.f), .035, true);
}
/* ---- bringing things in from the rest of the app ---- */
function tbInsert(cols, lab){
  const T = tbDoc(); if (!T || !cols.length) return;
  if (T.cols.length + cols.length > TMAX) { toast('That would make the tab too long.'); return; }
  tbEdit(T => { T.cols.splice(tbc.c, 0, ...cols); }); tbc.c += cols.length;
  toast(`Added ${lab}`);
}
const tbPhLayer = () => state.layers.find(L => L.kind === 'scale' && L.pos && L.type !== 'chromatic');
function tbFromPhrase(){
  const L = tbPhLayer(), ph = L && phraseFor(L);
  if (!ph || !ph.notes.length) { toast('Pick a scale position on the Layers tab first, so there is a phrase to add.'); return; }
  const T = tbDoc(); if (T && !T.cols.length) T.bpm = PHR.bpm;
  const lead = tbRests(Math.round(ph.notes[0].t * TQ)) || [];      // a motif can start just after the beat
  tbInsert(lead.map(x => ({d:x, n:[]})).concat(ph.notes.flatMap((n, j) => { const d = Math.max(4, Math.round(n.d * TQ)), d0 = tbFit(d), r = tbRests(d - d0) || [];
    return [Object.assign({d:d0, n:[Object.assign({s:n.s, f:n.f}, n.h ? {t:'h'} : {})]}, j === 0 || n.bar !== ph.notes[j - 1].bar ? {lab:String(ph.chords[n.bar]).slice(0, 24)} : {}), ...r.map(x => ({d:x, n:[]}))]; })), `phrase #${PHR.n}`);
}
function tbFromPins(){
  const T = tbDoc(); if (!T) return;
  const d = tbFit(T.beats * TQ), cols = state.pins.map(p => { const sh = p.shape || (pinVoicing(p) || {}).shape; return sh && sh.length ? {d, n:sh.map(q => ({s:q.s, f:q.f})), lab:String(p.name).slice(0, 24)} : null; }).filter(Boolean);
  if (!cols.length) { toast('Pin some chords on the Progression tab first.'); return; }
  tbInsert(cols, cols.length === 1 ? '1 chord' : cols.length + ' chords');
}
function tbFromPicks(){
  if (!state.picks.length) { toast('Pick notes in the Chord finder first.'); return; }
  const r = readings(state.picks).sel;
  tbInsert([Object.assign({d:state.tabDur, n:state.picks.map(p => ({s:p.s, f:p.f}))}, r ? {lab:r.name.slice(0, 24)} : {})], r ? r.name : 'the picked notes');
}
/* ---- as plain text, to copy anywhere; and reading text tab back in ---- */
function tbText(T){
  const tun = tunOf(T.track), rws = strRows(tun.length), names = rws.map(s => { const n = DEFAULT[mod(tun[s])]; return s === tun.length - 1 && tun.length > 4 ? n.toLowerCase() : n; });
  const nw = Math.max(...names.map(n => n.length)), out = [`${T.name} · ${T.bpm} bpm · ${T.beats}/4`];
  const last = [], blocks = []; let blk = null;
  const tups = tbTuplets(T);
  const start = () => { blk = {lab:' '.repeat(nw + 1), pm:' '.repeat(nw + 1), tp:' '.repeat(nw + 1), str:names.map(n => n.padEnd(nw) + '|'), rh:' '.repeat(nw + 1), any:false}; };
  start();
  const mutes = tbMutes(T);
  tbBars(T).filter(b => b.to > b.from).forEach(b => {
    let lab = '', pm = '', str = rws.map(() => ''), rh = ''; const cs = {}, cw = {};
    for (let k = b.from; k < b.to; k++) {
      const c = T.cols[k], dc = tbDec(c.d), cells = rws.map(s => { const q = c.n.find(z => z.s === s); return q ? [tbPre(q, last[s]), tbCore(q)] : mutes.has(k + ':' + s) ? ['', '*'] : null; });
      c.n.forEach(q => { if (q.t !== 'x') last[q.s] = q.f; });
      const pre = cells.some(x => x && x[0]) ? 1 : 0, tok = TBASE.find(x => x[0] === dc.b)[3] + (dc.m === 'dot' ? '.' : dc.m === 'tri' ? '3' : '') + (c.n.length ? '' : 'r');
      const w = Math.max(pre + Math.max(0, ...cells.map(x => x ? x[1].length : 0)), pre + tok.length, c.lab ? pre + c.lab.length + 2 : 0) + 1 + (c.d >= 24) + (c.d >= 48) * 2 + (c.d >= 96) * 2;
      cells.forEach((x, r) => { str[r] += x ? ('-'.repeat(pre - x[0].length) + x[0] + x[1]).padEnd(w, '-') : '-'.repeat(w); });
      cs[k] = rh.length; cw[k] = w; rh += (' '.repeat(pre) + tok).padEnd(w); lab += (' '.repeat(pre) + (c.lab || '')).padEnd(w);
      pm += !c.pm ? ' '.repeat(w) : (k > 0 && T.cols[k - 1].pm ? '' : 'PM').padEnd(w, '-');
    }
    if (blk.any && blk.str[0].length + str[0].length > 78) { blocks.push(blk); start(); }
    const tl = Array.from({length:rh.length}, () => ' ');
    tups.filter(g => g.from >= b.from && g.to < b.to).forEach(g => {
      const a = cs[g.from], e = Math.max(a, cs[g.to] + cw[g.to] - 2), lb = String(g.n);
      if (e - a >= 2) { for (let x = a; x <= e; x++) tl[x] = '─'; tl[a] = '└'; tl[e] = '┘'; }
      const m = e - a >= 2 ? Math.floor((a + e) / 2) : a; tl[m] = lb;
    });
    blk.tp += tl.join('') + ' ';
    blk.pm += pm + (T.cols[b.to - 1].pm && T.cols[b.to] && T.cols[b.to].pm ? '-' : ' '); blk.lab += lab + ' '; blk.rh += rh + ' '; blk.str = blk.str.map((l, r) => l + str[r] + '|'); blk.any = true;
  });
  if (blk.any) blocks.push(blk);
  blocks.forEach(b => { out.push(''); if (b.lab.trim()) out.push(b.lab.trimEnd()); if (b.pm.trim()) out.push(b.pm.trimEnd()); out.push(...b.str, b.rh.trimEnd()); if (b.tp.trim()) out.push(b.tp.trimEnd()); });
  return out.join('\n') + '\n';
}
const TB_STR = /^\s*[A-Ga-g][#b♯♭]?\s*[|:]/, TB_BARE = /^\s*\|?[-0-9hpbsx\/\\~|r() *<>PH]+$/;
const tbIsStr = l => typeof l === 'string' && (TB_STR.test(l) || (TB_BARE.test(l) && /---/.test(l)));
function tbParse(txt){
  const L = String(txt || '').replace(/\r/g, '').replace(/\t/g, '    ').split('\n'), cols = [];
  let name = '', bpm = 0, beats = 0, seen = false;
  for (let i = 0; i < L.length; i++) {
    if (!seen && L[i].trim() && !tbIsStr(L[i])) {
      const m = L[i].match(/^(.*?) · (\d+) bpm · (\d+)\/4\s*$/);
      if (m) { name = m[1]; bpm = +m[2]; beats = +m[3]; } else if (!name) name = L[i].trim().slice(0, 60);
    }
    if (i + 5 >= L.length || ![0, 1, 2, 3, 4, 5].every(k => tbIsStr(L[i + k]))) continue;
    seen = true;
    const B = L.slice(i, i + 6), from = B.map(l => { const m = l.match(/^\s*(?:[A-Ga-g][#b♯♭]?\s*)?[|:]?/); return m ? m[0].length : 0; });
    const isPm = l => typeof l === 'string' && /^\s*P\.?M\.?/i.test(l) && /^[\sPpMm.\-_|~]+$/.test(l);
    const pmL = i > 0 && isPm(L[i - 1]) ? L[i - 1] : '', a0 = i - (pmL ? 2 : 1);
    const above = a0 >= 0 && L[a0].trim() && !tbIsStr(L[a0]) && !isPm(L[a0]) ? L[a0] : '', below = L[i + 6] || '';
    const pms = []; if (pmL) { const re = /P\.?M\.?[-._~|]*/gi; let m; while ((m = re.exec(pmL))) pms.push([m.index, m.index + m[0].length]); }
    const rh = /^[\sWHQEST.3r]+$/.test(below) && /[WHQEST]/.test(below) ? below : '';
    const labs = []; if (above) { const re = /\S+(?: \S+)*/g; let m; while ((m = re.exec(above))) labs.push({x:m.index, t:m[0]}); }
    const width = Math.max(...B.map(l => l.length), rh.length), here = [], stars = [];
    for (let x = 0; x < width; x++) {
      const n = [];
      B.forEach((l, r) => {
        if (x < from[r]) return;
        const ch = l[x], pr = x > from[r] ? l[x - 1] : '', s = 5 - r;
        if (/\d/.test(ch) && !/\d/.test(pr)) {
          let j = x; if (/\d/.test(l[x + 1] || '') && +l.slice(x, x + 2) <= 24) j = x + 1;
          const f = +l.slice(x, j + 1), nx = l[j + 1] || ''; if (f > 24) return;
          const t = pr === '<' ? 'n' : nx === 'P' && l[j + 2] === 'H' ? 'a' : /[hH]/.test(pr) ? 'h' : /[pP]/.test(pr) ? 'p' : /[\/\\sS]/.test(pr) ? 's' : nx === 'b' ? 'b' : nx === '~' ? 'v' : '';
          n.push(Object.assign({s, f}, t ? {t} : {}));
        } else if (/[xX]/.test(ch) && !/[xX]/.test(pr)) n.push({s, f:0, t:'x'});
        else if (ch === '*') stars.push({x, s});
      });
      const tk = rh ? rh.slice(x).match(/^([WHQEST])(\.|3)?(r)?/) : null, gap = rh && x > 0 && rh[x - 1] !== ' ';
      if (!n.length && !(tk && tk[3] && !gap)) continue;
      const base = tk && !gap ? TBASE.find(z => z[3] === tk[1])[0] : 12, d = tk && !gap ? tbMake(base, tk[2] === '.' ? 'dot' : tk[2] === '3' ? 'tri' : '') : 12;
      here.push({x, col:Object.assign({d, n:n.filter((q, k) => n.findIndex(z => z.s === q.s) === k)}, pms.some(([a, e]) => x >= a && x < e) ? {pm:true} : {})});
    }
    labs.forEach(lb => { const h = here.find(z => z.x >= lb.x); if (h && !h.col.lab) h.col.lab = lb.t.slice(0, 24); });
    // a * mutes the note before it on that string, where the next column starts
    if (stars.length) {
      let a = 0; const seq = cols.map(c => { const x = {tk:a, col:c}; a += c.d; return x; }), base = seq.length;
      here.forEach(h => { seq.push({tk:a, col:h.col, x:h.x}); a += h.col.d; });
      stars.forEach(st => {
        const h = seq.slice(base).find(z => z.x >= st.x), at = h ? h.tk : a;
        for (let j = seq.length - 1; j >= 0; j--) { if (seq[j].tk >= at) continue; const q = seq[j].col.n.find(z => z.s === st.s); if (q) { if (q.t !== 'x') q.len = at - seq[j].tk; break; } }
      });
    }
    cols.push(...here.map(h => h.col));
    i += 5 + (rh ? 1 : 0);
  }
  if (!cols.length) return null;
  return tbClean({id:Date.now(), name:name || 'Pasted tab', bpm:bpm || 90, beats:beats || 4, cols});
}
/* ---- playing it: legato notes (h p /) have no pick attack, a slide glides, a bend rises, a new note on a string stops the last ---- */
const tbp = {on:false, srcs:[], events:[], timer:0, raf:0, lit:[], k:-1};
function tbStop(quiet){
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
/* ---- a track's effects, in order: filter, EQ, drive, compressor, then delay and reverb sends. Only what's changed from
   these is saved. Envelopes: points [tick, value] for vol, pan, cut (filter cutoff), drv, dly, rev. ---- */
/* ---- effects: each track's own chain of pedals, in the order the sound goes through them. A pedal is a built-in effect
   (filter, EQ, drive, compressor, delay, reverb) or a plugin effect; a bypassed one stays in its place, switched off.
   fx: {chain:[{id, k, on:false (bypassed), ...the settings not at their defaults}]}; a plugin pedal: {id, k:'plug', url, name, type, on, wst} ---- */
/* an older tab's effects (a fixed set, in a fixed order) as a chain in that order, so it sounds as it did */
function fxChainOld(x){
  const ch = []; let id = 1;
  const add = k => { const s = x[k]; if (!s || typeof s !== 'object' || !(s.on === true || Object.keys(s).some(p => p !== 'on'))) return; const o = Object.assign({id:id++, k}, s); if (s.on === true) delete o.on; else o.on = false; ch.push(o); };
  ['filter', 'eq', 'drive', 'comp'].forEach(add);
  (Array.isArray(x.plugs) ? x.plugs : []).forEach(p => { if (p && typeof p === 'object') ch.push(Object.assign({id:id++, k:'plug'}, p)); });
  ['delay', 'reverb'].forEach(add);
  return ch;
}
/* a track's chain, every pedal with all its settings (and on: true or false) */
const fxOf = L => { const x = L.fx || {}, ch = Array.isArray(x.chain) ? x.chain : fxChainOld(x);
  return {chain:ch.filter(p => p && (p.k === 'plug' || FX_DEF[p.k])).map(p => Object.assign({}, p.k === 'plug' ? {} : FX_DEF[p.k], p, {on:p.on !== false}))}; };
function fxClean(x){
  if (!x || typeof x !== 'object') return null; const rng = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
  const ok = {filter:{type:v => ['lowpass', 'highpass', 'bandpass'].includes(v), f:v => rng(v, 20, 20000), q:v => rng(v, 0.1, 20)}, eq:{lo:v => rng(v, -18, 18), mid:v => rng(v, -18, 18), hi:v => rng(v, -18, 18)},
    drive:{amt:v => rng(v, 0, 1)}, comp:{th:v => rng(v, -60, 0), ratio:v => rng(v, 1, 20)}, delay:{sync:v => !!FX_SYNC[v], fb:v => rng(v, 0, 0.9), mix:v => rng(v, 0, 1)}, reverb:{size:v => rng(v, 0.3, 8), mix:v => rng(v, 0, 1)}, lim:{gain:v => rng(v, 0, 18), ceil:v => rng(v, -6, 0), rel:v => rng(v, 0.01, 1)}};
  const src = Array.isArray(x.chain) ? x.chain : fxChainOld(x), ids = new Set(), ch = []; let plugs = 0;
  src.forEach(p => {
    if (!p || typeof p !== 'object' || ch.length >= FX_MAXP) return;
    let id = num(p.id, 1, 9999, 0); if (!id || ids.has(id)) { id = 1; while (ids.has(id)) id++; }
    if (p.k === 'plug') { if (!wamOk(p.url) || plugs >= FX_MAXPLUG) return; plugs++; ids.add(id);
      ch.push(Object.assign({id, k:'plug', url:p.url}, typeof p.name === 'string' && p.name ? {name:p.name.slice(0, 60)} : {}, typeof p.type === 'string' && p.type ? {type:p.type.slice(0, 40)} : {}, p.on === false ? {on:false} : {}, typeof p.wst === 'string' && p.wst.length <= 100000 ? {wst:p.wst} : {})); return; }
    const v = ok[p.k]; if (!v) return; ids.add(id); const o = {id, k:p.k}; if (p.on === false) o.on = false;
    for (const q in v) if (p[q] !== undefined && p[q] !== FX_DEF[p.k][q] && v[q](p[q])) o[q] = p[q];
    ch.push(o);
  });
  return ch.length ? {chain:ch} : null;
}
function envClean(x){
  if (!x || typeof x !== 'object') return null; const o = {};
  for (const k in ENV_P) { const pts = Array.isArray(x[k]) ? x[k].filter(p => Array.isArray(p) && num(p[0], 0, 1e9, -1) >= 0 && typeof p[1] === 'number' && p[1] >= ENV_P[k][1] && p[1] <= ENV_P[k][2]).map(p => ['s', 'f', 'w', 'h'].includes(p[2]) || (typeof p[2] === 'number' && p[2] !== 0 && Math.abs(p[2]) < 1) ? [p[0], p[1], typeof p[2] === 'number' ? Math.round(p[2] * 100) / 100 : p[2]] : [p[0], p[1]]).sort((a, b) => a[0] - b[0]).slice(0, 200) : []; if (pts.length) o[k] = pts; }
  return Object.keys(o).length ? o : null;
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
    const g = a.createGain(), p = a.createStereoPanner ? a.createStereoPanner() : null, to = L.id === -1 || S.dry ? M : out(tbMst(T), T); g.gain.value = L.vol * tgVol(T, L); n.connect(g); const sends = sendsWire(a, S, T, L, g, to);      // to the shared reverb and delay (sends.js)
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
  const aud = (L, tk0, at, spt, dest, pf) => { let end = tk0; (L.clips || []).forEach(c => { if (c.alt) return; const A = tbAudGet(c.take); if (!A) return; const one = tbClipDur(c), rep = tbRepOfC(c);
    for (let r = 0; r < rep; r++) { const s0 = c.at + r * one / spt, e = Math.min(s0 + one / spt, REG), dur = (e - s0) * spt; end = Math.max(end, s0 + one / spt); if (e <= tk0 || dur <= 0) continue;
      const skip = Math.max(0, (tk0 - s0) * spt), s = a.createBufferSource(), g = a.createGain(); s.buffer = A.buf; s.connect(g); g.connect(dest);
      const T0 = at(s0), t0 = at(Math.max(s0, tk0)), fi = Math.min(c.fi || 0, one / 2), fo = Math.min(c.fo || 0, one / 2), lvl = x => Math.min(1, fi ? x / fi : 1, fo ? (one - x) / fo : 1);
      g.gain.setValueAtTime(Math.max(0, lvl(skip)), t0); if (fi && skip < fi) g.gain.linearRampToValueAtTime(1, T0 + fi);      // fade in
      if (fo) { const f0 = Math.max(t0, T0 + one - fo); g.gain.setValueAtTime(Math.max(0, lvl(f0 - T0)), f0); g.gain.linearRampToValueAtTime(0, T0 + one); }      // fade out
      if (pf && s.detune) pf(s.detune, Math.max(s0, tk0), (dur - skip) / spt); s.start(t0, c.off + skip, dur - skip); S.srcs.push(s); S.au = (S.au || 0) + 1; } }); return end; };
  const click = (when, acc) => { const cs = a.createBufferSource(), g = a.createGain(); cs.buffer = clickBuf(acc ? 'acc' : 'beat'); g.gain.value = 0.25; cs.connect(g); g.connect(M); cs.start(when + (S.clk || 0)); S.srcs.push(cs); };      // (as late as the master is, so it's with the music)
  /* the guitar: rings until the next note on its string, a rest or a mute */
  const gtr = (cols, k0, st, at, spt, dest, pf, L) => {
    const tun = tunOf(L), snd = gsOf(L), onStr = [], lastF = [];
    cols.slice(0, k0).forEach(c => c.n.forEach(q => { if (q.t !== 'x') lastF[q.s] = q.f; }));
    const cut = (o, when) => { if (!o.stop || o.stop > when) { o.g.gain.setTargetAtTime(0, when, 0.012); try { o.src.stop(when + 0.08); } catch (e) {} } };
    cols.slice(k0).forEach((c, j) => {
      if (st[k0 + j] >= REG) return;      // past the end of the region being looped
      const t = at(st[k0 + j], 1), dt = c.d * spt;      // (a column's notes together: humanized as one strum)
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
        if (q.len && q.t !== 'x') { const e = t + q.len * spt; if (!stopAt || e < stopAt) { g.gain.setTargetAtTime(0, e, 0.015); stopAt = e + 0.12; } }      // muted partway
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
    let endTick = tk0, lanes = 0; const played = [];
    /* a track's pitch envelope, on a note's own pitch (cents), for as long as it sounds */
    const pfOf = L => { const pts = L.env && L.env.pitch; if (!pts || !pts.length) return null; return (prm, tick, dur, base) => { try { const n = Math.max(2, Math.min(64, Math.ceil(dur / 6) + 1)), arr = new Float32Array(n); for (let i = 0; i < n; i++) arr[i] = (base || 0) + envAt(pts, tick + dur * i / (n - 1)); prm.setValueCurveAtTime(arr, at(tick), Math.max(0.01, dur * spt)); } catch (e) {} }; };
    /* and for a plugin: pitch bend (taken as 2 semitones either way), every 16th */
    const bendOf = (L, t0, t1) => { const pts = L.env && L.env.pitch, out = []; if (!pts || !pts.length) return out; for (let tk = t0; tk <= t1; tk += 6) { const v = Math.max(0, Math.min(16383, Math.round(8192 + envAt(pts, tk) / 200 * 8191))); out.push({type:'wam-midi', time:at(tk), data:{bytes:[0xe0, v & 127, v >> 7]}}); } return out; };
    tbLanes(T).forEach(L => {
      if ((opt.stem ? L.mute : !tbHeard(T, L)) || (opt.only != null && L.id !== opt.only)) return;      // This track: only the one being written (a stem: soloing doesn't matter)
      if (L.kind === 'audio') { if (!(L.clips || []).length) return; const e = aud(L, tk0, at, spt, out(L, T), pfOf(L)); if (e > tk0) { endTick = Math.max(endTick, e); lanes++; played.push(L); } return; }
      const atL = feelAt(L, at);      // its swing and humanize (groove.js)
      if (L.kind === 'keys') {      // keys: the built-in sound, or a plugin
        const o = L.at || 0, ns = (L.notes || []).filter(n => n[0] + o >= tk0 && n[0] + o < REG).map(n => n[0] + o + n[1] > REG ? [n[0], REG - o - n[0], n[2], n[3]] : n); if (!ns.length) return; endTick = Math.max(endTick, o + keysEnd(L)); lanes++; const dest = out(L, T);
        if (L.url) { const W = wamGet(L, a); if (!W) return; const nn = W.inst.audioNode; if (W.dest !== dest) { try { nn.disconnect(); } catch (x) {} nn.connect(dest); W.dest = dest; }
          try { nn.scheduleEvents(...bendOf(L, tk0, o + keysEnd(L)), ...ns.flatMap(n => [{type:'wam-midi', time:atL(n[0] + o, n[2]), data:{bytes:[0x90, n[2], feelVel(L, n)]}}, {type:'wam-midi', time:atL(n[0] + o + n[1]), data:{bytes:[0x80, n[2], 0]}}])); } catch (x) {} S.wam = (S.wam || 0) + ns.length; }
        else { const pf = pfOf(L); ns.forEach(n => keysVoice(a, dest, L.snd === 'syn' ? synPatch(L) : L.snd || 'piano', n[2], atL(n[0] + o, n[2]), n[1] * spt, feelVel(L, n), S.srcs, pf ? (prm, b) => pf(prm, n[0] + o, n[1] + 2 * TQ, b) : null)); S.keys = (S.keys || 0) + ns.length; }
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
      if (L.kind === 'drums') drums(L.cols, k, st, atL, kitOf(L), out(L, T)); else gtr(L.cols, k, st, atL, spt, out(L, T), pfOf(L), L);
    });
    if (lanes > 1 || (A && A.kind)) endTick = Math.ceil(endTick / bt) * bt;      // with drums, it loops on a bar line so the beat stays even
    if (opt.rec) endTick = endTick > tk0 ? endTick + bt : tk0 + 64 * bt;      // recording: a bar after the end to ring out (or, over nothing, 64 bars of click)
    played.forEach(L => env(L, tk0, endTick, at)); if (S.mix[-1]) env(tbMst(T), tk0, endTick, at);      // (and the master's: a fade at the end of the song)
    return {endTick, lanes};
  };
  return {out, aud, click, gtr, drums, pass};
}
/* play the tab, every track that isn't muted, from column `from` of the track being written */
function tbStart(from, opt){
  opt = opt || {}; if (state.playOne && opt.only == null && !opt.rec) opt.only = (tbTrack(tbTab()) || {id:0}).id;      // This track (recording always hears the song)
  const A0 = tbDoc(), T0 = tbTab(); if (!A0 || (!opt.rec && !tbHas(T0, opt.tick != null ? opt.tick : tbStarts(A0)[Math.min(from, A0.cols.length)]))) return;
  if (sp.on) scalePlayStop(true);
  tbStop(true);
  const a = getAudio(); if (!a) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  tbp.on = true; tbp.dr = tbp.dr || 0; tbp.rec = !!opt.rec; tbp.mix = {}; tbp.ret = null; tbp.passes = []; tbp.loud = true; tbp.clk = mstLatS(T0); dspLoad(a);
  const E = tbEngine(a, bus, tbp), click = E.click;      // (the master channel does what the app's own compressor did: straight out)
  const cycle = (t0, first) => {
    const T = tbTab(), A = tbDoc(); if (!tbp.on || !T || !A) { tbStop(); return; }
    const aoff = A.track ? A.track.at || 0 : A.gat || 0,      /* where the clip being written starts */ k0 = Math.min(from, A.cols.length), RG = state.tabLoop ? tbRegOf(T) : null, tk0 = RG ? RG.a : opt.tick != null ? opt.tick : tbStarts(A)[k0] + aoff;      // looping a region: from its start
    if (!opt.rec && !tbHas(T, tk0)) { tbStop(); return; }
    const spt = 60 / T.bpm / TQ, bt = T.beats * TQ;
    let t = t0;
    if (first && state.tabCount) { for (let k = 0; k < T.beats; k++) click(t + k * TQ * spt, !k); t += bt * spt; }
    const base = t, at = tick => base + (tick - tk0) * spt;
    if (first) Object.assign(tbp, {base, tk0, spt}); tbp.passes.push({base, tk0});      // each pass: where it starts (a loop recording's takes; the playhead)
    const pr = E.pass(T, A, tk0, at, spt, bt, RG ? Object.assign({}, opt, {to:RG.b}) : opt), endTick = RG ? RG.b : pr.endTick, lanes = pr.lanes;
    if (state.tabClick || (opt.rec && !lanes)) for (let x = Math.ceil(tk0 / TQ) * TQ; x < endTick; x += TQ) click(at(x), x % bt === 0);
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
    if (tbp.spt) { const P = tbp.passes.filter(p => p.base <= now).pop() || {base:tbp.base, tk0:tbp.tk0}, tk = P.tk0 + (now - P.base) / tbp.spt, on = now >= tbp.base,      /* (the pass playing: a loop goes back) */ ph = document.getElementById('tbaudph'), lp = document.getElementById('tlph'), sq = document.getElementById('seqgrid');      // the playheads: audio track, tracklist, steps
      if (ph) { ph.hidden = !on; ph.style.left = (tk * 1.25) + 'px'; } if (lp) { lp.hidden = !on; lp.style.left = (tk * TL_PX) + 'px'; } if (sq) seqPaint(on ? tk : -1); keysPaint(on ? tk : -1);
        { const pe = document.getElementById('tbpos'); if (pe && on) pe.textContent = arrPos(Math.max(0, Math.floor(tk))); } arrMeters(true); }      // where it is; how loud each track is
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
/* ---- drawing it ---- */
function tbSheet(T){
  const dr = T.kind === 'drums', bt = T.beats * TQ, bars = tbBars(T), last = [], tun = tunOf(T.track), rws = dr ? DROWS : strRows(tun.length), mutes = dr ? new Map() : tbMutes(T), rg = tbRange(T), tps = tbTuplets(T), tpOf = []; let tick = 0;
  tps.forEach(g => { for (let k = g.from; k <= g.to; k++) tpOf[k] = g; });
  if (!dr && tbc.s >= tun.length) tbc.s = tun.length - 1;      // a bass has four strings
  const col = k => {
    const c = T.cols[k], ghost = !c, cur = k === tbc.c, d = ghost ? state.tabDur : c.d, dc = tbDec(d) || {b:12, m:''};
    const w = tbW(d), beat = !ghost && tick % TQ === 0 ? (tick % bt) / TQ + 1 : '';
    const rows = rws.map(s => {
      const q = c && c.n.find(z => z.s === s), at = cur && tbc.s === s;
      const mu = mutes.get(k + ':' + s), cls = [at ? 'at' : '', mu && !q ? 'mu mu-' + mu : ''].filter(Boolean).join(' ');
      return `<i data-act="tbcell" data-c="${k}" data-s="${s}"${cls ? ` class="${cls}"` : ''}${mu && !q ? ' title="Muted here"' : ''}>${q ? `<b class="${q.t ? 't-' + q.t : ''}${mu === 'own' ? ' cut' : ''}${q.dy === 'a' ? ' acc' : q.dy === 'g' ? ' gh' : ''}"${q.len ? ` title="Muted after ${tbLenName(q.len)}"` : ''}>${dr ? (q.t === 'g' ? '(' + DK[s].sym + ')' : q.t === 'a' ? DK[s].sym.toUpperCase() : DK[s].sym) : tbShow(q, last[s])}</b>` : mu ? '<b class="mk" aria-label="muted">◼</b>' : ''}</i>`;
    }).join('');
    if (c) { c.n.forEach(q => { if (q.t !== 'x') last[q.s] = q.f; }); tick += c.d; }
    const len = TSYM[dc.b] + (dc.m === 'dot' ? '.' : ''), g = !ghost && tpOf[k];
    const tp = g ? `<span class="tpr on${k === g.from ? ' st' : ''}${k === g.to ? ' en' : ''}${g.full ? '' : ' part'}"${g.full ? '' : ' title="Not a full triplet"'}>${k === g.from ? `<span class="tpn" style="width:${T.cols.slice(g.from, g.to + 1).reduce((a, c) => a + tbW(c.d), 0) - 6}px"><b>${g.n}</b></span>` : ''}</span>` : '<span class="tpr"></span>';
    const pm = ghost ? state.tabPm : !!c.pm, pmPrev = k > 0 && T.cols[k - 1] && T.cols[k - 1].pm, pmNext = ghost ? false : (T.cols[k + 1] ? !!T.cols[k + 1].pm : k + 1 === tbc.c && state.tabPm);
    return `<span class="tbc${cur ? ' cur' : ''}${rg && k >= rg[0] && k <= rg[1] ? ' sel' : ''}${ghost ? ' ghost' : c.n.length ? '' : ' rest'}${pm ? ' pm' : ''}" data-c="${k}" style="--w:${w}px" title="${ghost ? 'A new column' : (c.n.length ? '' : 'Rest · ') + TBASE.find(x => x[0] === dc.b)[2] + (dc.m === 'dot' ? ', dotted' : dc.m === 'tri' ? ', triplet' : '') + (pm ? ', palm-muted' : '')}"><em>${ghost ? '＋' : c.lab ? esc(c.lab) : ''}</em><q class="${pm ? (pmPrev ? 'on' : 'on st') + (pmNext ? '' : ' en') : ''}">${pm && !pmPrev ? '<span>PM</span>' : ''}</q>${rows}${tp}<u>${ghost ? '' : (c.n.length ? '' : 'rest ') + len}</u><s>${beat}</s></span>`;
  };
  const names = (dr ? DROWS.map(s => `<i title="${DK[s].name}">${DK[s].sh}</i>`) : rws.map(s => `<i>${pn(noteName(tun[s]))}</i>`)).join('');
  return `<div class="tbsheet${dr ? ' drums' : ''}${tun.length === 4 ? ' bass' : ''}" id="tbsheet" tabindex="0" role="application" aria-label="${dr ? 'Drums' : 'Tab'}, ${T.cols.length} columns. Arrows move, numbers type a fret, Delete removes."><div class="tbnames"><small></small><em></em><q></q>${names}</div>${bars.map((b, n) => {
    const ks = []; for (let k = b.from; k < b.to; k++) ks.push(k); if (n === bars.length - 1) ks.push(T.cols.length);
    return `<div class="tbbar${b.ticks > bt ? ' over' : ''}"${b.ticks > bt ? ` title="This bar is longer than ${T.beats} beats"` : ''}><small>${n + 1}</small><div class="tbcols">${ks.map(col).join('')}</div></div>`;
  }).join('')}</div>`;
}
/* ---- the tab's tools as panels. One round button by the thumb opens a bar of them; each opens its panel over the lower part
   of the screen, one at a time, with the neck and the notes still in sight. ✕, a swipe down or its button again closes it.
   [id, icon, name, the folds it holds] ---- */
const TB_SHEETS = [
  ['mix', '🎚', 'Mix', ['tbmix']],
  ['fx', '🎛', 'Effects', ['tbfx']],
  ['env', '〰', 'Envelopes', ['tbenv']],
  ['snd', '🎸', 'Sound', ['tbgsnd', 'tbwam', 'tbkit']],
  ['exp', '⤓', 'Export', ['tbexp']],
  ['tab', '⚙', 'Tab', ['tbset', 'tbmore', 'tbproj', 'tbtext', 'tblist']]
];
let sheetCap = null, fabOpen = false, tbSh = null, tbSheetsOn = true;      // (tests of what's in the panels can have them on the page instead)      // while the tab is drawn: what goes in the panel; is the bar of buttons open
function renderTab(){
  const both = arrBoth() && !!tbDoc(); if (both && state.tabView === 'list') state.tabView = 'edit';      // a wide screen: the arrangement is always there, over the editor
  document.body.classList.toggle('arrboth', both);
  const edit = tbSheetsOn && state.tabView !== 'list' && !!tbDoc(); if (!edit) { if (tbSh) tbSh = null; document.body.classList.remove('shopen'); return renderTabPage(); }
  sheetCap = []; sheetCap.has = new Set(); let html, cap;
  try { html = renderTabPage(); if (both) html = `<div class="tbx tbarr">${tbListHtml(tbTab())}</div>` + html; } finally { cap = sheetCap; sheetCap = null; }
  if (tbSh && !cap.has.has(tbSh)) tbSh = null;      // this track has no such panel (a drum track's envelopes are there; a keys track has no Sound panel)
  const T = tbTab(), L = fxLane(), F = L ? fxOf(L).chain.filter(P => P.on).length : 0, badge = {fx:F || '', env:L && L.env ? '•' : '', mix:L && (L.mute || L.solo) ? (L.solo ? 'S' : 'M') : ''};
  const acts = TB_SHEETS.filter(s => cap.has.has(s[0]));
  const sh = TB_SHEETS.find(s => s[0] === tbSh);
  const fab = `<div class="fab${fabOpen ? ' open' : ''}" id="tbfab">${fabOpen ? `<div class="fabbar" role="toolbar" aria-label="Tools">${acts.map(([id, ic, name]) => `<button type="button" class="fabact${tbSh === id ? ' sel' : ''}" data-act="tbsheet" data-v="${id}" aria-pressed="${tbSh === id}"><span class="fabl">${name}</span><span class="fabi" aria-hidden="true">${ic}${badge[id] ? `<em>${badge[id]}</em>` : ''}</span></button>`).join('')}</div>` : ''}
    <button type="button" class="fabmain${sh && !fabOpen ? ' on' : ''}" data-act="tbfab" aria-expanded="${fabOpen}" aria-label="${fabOpen ? 'Close the tools' : 'Tools: mix, effects, envelopes, sound, export, tab'}">${fabOpen ? '✕' : sh ? sh[1] : '☰'}</button></div>`;
  const tabsRow = acts.map(([id, ic, name]) => `<button type="button" class="shtab${tbSh === id ? ' sel' : ''}" data-act="tbsheet" data-v="${id}" aria-pressed="${tbSh === id}" aria-label="${name}" title="${name}"><span aria-hidden="true">${ic}</span>${badge[id] ? `<em>${badge[id]}</em>` : ''}</button>`).join('');
  const panel = sh ? `<div class="sheet" id="tbsheetp" role="dialog" aria-label="${sh[2]}"><div class="shgrab" aria-hidden="true"></div><div class="shhead"><div class="shtabs">${tabsRow}</div><button type="button" class="ib" data-act="tbsheetx" aria-label="Close ${sh[2]}">✕</button></div><div class="shtitle"><b>${sh[2]}</b>${L ? `<small>${esc(L.name)}</small>` : ''}</div><div class="shbody" id="shbody">${cap.join('')}</div></div>` : '';
  document.body.classList.toggle('shopen', !!sh);
  return html + panel + (sh ? '' : fab);      // with a panel open, its own row of buttons switches between them
}
function renderTabPage(){
  if (!tbDurOk(state.tabDur)) state.tabDur = 12;
  const T = tbDoc(), TT = tbTab(), dr = !!T && T.kind === 'drums';
  const imp = `<textarea id="tbpaste" class="tbpaste" rows="7" spellcheck="false" placeholder="e|-----0-----|&#10;B|---1---1---|&#10;G|-2-------2-|&#10;D|-----------|&#10;A|-----------|&#10;E|-----------|" aria-label="Text tab to read in"></textarea>
    <div class="row"><button type="button" class="btn" data-act="tbimport">Read it in as a new tab</button></div>
    <span class="hint tip">Six lines, high e on top. The rhythm comes from a line of W H Q E S under them, as in a tab copied from here. Without one, every note is an 8th.</span>`;
  const list = tabs.map(t => `<div class="phfav"><button type="button" class="btn${t === TT ? ' sel' : ''}" data-act="tbopen" data-v="${t.id}" aria-pressed="${t === TT}"><b>${esc(t.name)}</b><small>${t.cols.length} column${t.cols.length === 1 ? '' : 's'}${t.tracks && t.tracks.length ? ' + drums' : ''} · ${t.bpm} bpm · ${t.beats}/4</small></button><button type="button" class="ib" data-act="tbdel" data-v="${t.id}" aria-label="${tbDelArm === t.id ? 'Tap again to delete' : 'Delete'} ${esc(t.name)}">${tbDelArm === t.id ? 'Delete?' : '✕'}</button></div>`).join('');
  if (!T) return `<div class="tbx"><div class="empty"><h3>Write tab</h3>
      <p class="tip">Tap the neck to write notes, or type a chord name, a column at a time, then play it back at any tempo. Hammer-ons, pull-offs, slides, bends, vibrato and rests.</p>
      <div class="row"><button type="button" class="btn primary" data-act="tbnew">＋ New tab</button></div></div>
    ${tabs.length ? fold('tblist', 'Your tabs', tabs.length, `<div class="phfavs">${list}</div>`, true) : ''}
    ${fold('tbtext', 'Paste a text tab', '', imp)}</div>`;
  if (state.tabView === 'list') return tbListPage(TT, list);
  if (T.kind === 'audio') return tbAudioPage(T, TT, list);
  if (dr && T.track && T.track.seq) return tbSeqPage(T, TT, list);
  if (T.kind === 'keys') return tbKeysPage(T, TT, list);
  const c = tbAt(T), q = c && c.n.find(z => z.s === tbc.s), dc = tbCurDur(), bars = tbBars(T), bi = bars.findIndex(b => tbc.c >= b.from && (tbc.c < b.to || b === bars[bars.length - 1]));
  const rd = !dr && c && c.n.length > 1 ? readings(c.n.filter(z => z.t !== 'x')).sel : null, ph = tbPhLayer();
  const where = c ? `Column ${tbc.c + 1} of ${T.cols.length} · bar ${bi + 1} · ${dr ? DK[tbc.s].name : strOrd(tbc.s, tunOf(T.track).length) + ' string'}${rd ? ` · sounds like <b>${rd.name}</b>` : ''}${bars[bi] && bars[bi].ticks > T.beats * TQ ? ` · this bar is longer than ${T.beats} beats` : ''}` : `New column · bar ${bi + 1}. ${dr ? 'Tap the drums' : 'Tap the neck'} to put ${dr ? 'hits' : 'notes'} in it${state.tabAdv ? '' : ', then Next ▶'}.`;
  const sel = (() => { const rg = tbRange(T), pst = tbClip && tbClip.length ? `<button type="button" class="btn" data-act="tbpastecols" title="Put the copied columns in at the cursor">Paste ${tbClip.length}</button>` : '';
    if (!tbSel) return {bar:pst ? `<div class="row nw tbselrow">${pst}<span class="info">at the cursor</span></div>` : '', btn:`<button type="button" class="btn" data-act="tbselect"${T.cols.length ? '' : ' disabled'} title="Select columns to copy, cut or delete">Select</button>`};
    return {bar:`<div class="row nw tbselrow"><span class="info"><b>${rg ? rg[1] - rg[0] + 1 : 0}</b> selected · tap the last column</span><button type="button" class="btn" data-act="tbcopycols"${rg ? '' : ' disabled'}>Copy</button><button type="button" class="btn" data-act="tbcut"${rg ? '' : ' disabled'}>Cut</button><button type="button" class="btn" data-act="tbseldel"${rg ? '' : ' disabled'}>Delete</button><button type="button" class="ib" data-act="tbselclear" aria-label="Stop selecting">✕</button>${pst}</div>`, btn:''};
  })();
  const ring = !dr && !q && tbc.c > 0 ? tbRinging(T, tbc.c, tbc.s) : null;
  const muteRow = ring ? `<button type="button" class="btn" data-act="tbmutehere" title="Stop the note ringing on this string right here">◼ Mute the ${tbCore(ring.q)} here</button>${ring.q.len ? '<span class="info">it is muted earlier now</span>' : ''}`
    : `<span class="info">Mute after</span><div class="seg" aria-label="Mute this note after">${[[0, 'Rings'], ...TBASE.slice().reverse().map(([b, l]) => [b, l])].map(([d, l]) => `<button type="button" data-act="tbmute" data-v="${d}" aria-pressed="${!!q && (q.len || 0) === d}" title="${d ? 'Stop it ringing after a ' + tbLenName(d) : 'Let it ring until the next note on this string'}"${q && q.t !== 'x' ? '' : ' disabled'}>${l}</button>`).join('')}</div>${q && q.len && !tbDec(q.len) ? `<span class="info">muted after ${tbLenName(q.len)}</span>` : ''}`;
  return `<div class="tbx">
    ${tbTracksHtml(TT)}
    ${T.track && T.track.kind === 'wam' ? tbWamHtml(T) : !T.kind ? tbGsndHtml(T) : ''}
    ${tbSheet(T)}
    <div class="tbtools">
      <div class="row nw tbedit"><button type="button" class="ib" data-act="tbmove" data-v="-1" aria-label="Previous column"${tbc.c <= 0 ? ' disabled' : ''}>◀</button><button type="button" class="btn primary" data-act="tbmove" data-v="1" title="Move to the next column"${tbc.c >= T.cols.length ? ' disabled' : ''}>Next ▶</button>
        <button type="button" class="btn" data-act="tbrest" title="Make this column a rest">Rest</button>
        <button type="button" class="btn" data-act="tbdelnote"${q ? '' : ' disabled'}>✕ Note</button>
        <button type="button" class="ib" data-act="tbundo" aria-label="Undo"${tbUndo.length ? '' : ' disabled'}>↶</button><button type="button" class="ib" data-act="tbredo" aria-label="Redo"${tbRedo.length ? '' : ' disabled'}>↷</button></div>
      ${sel.bar}
      <div class="row nw"><div class="seg" aria-label="Length">${TBASE.map(([b, t, h]) => `<button type="button" data-act="tbdur" data-v="${b}" aria-pressed="${dc.b === b}" title="${h}">${t}</button>`).join('')}</div>
        <button type="button" class="chip${dc.m === 'dot' ? ' sel' : ''}" data-act="tbdot" aria-pressed="${dc.m === 'dot'}" title="Half as long again">Dotted</button>
        <button type="button" class="chip${dc.m === 'tri' ? ' sel' : ''}" data-act="tbtri" aria-pressed="${dc.m === 'tri'}" title="Three in the time of two">Triplet</button>
      </div>
      ${dr ? tbVelRow(q) : `<div class="row nw"><div class="seg" aria-label="Technique">${Object.entries(TTECH).map(([k, [t, h]]) => `<button type="button" data-act="tbtech" data-v="${k}" aria-pressed="${!!q && q.t === k}" title="${h}"${q || k === 'x' ? '' : ' disabled'}>${t === '/' ? '/ \\' : esc(t)}</button>`).join('')}</div>
        <button type="button" class="chip${(c ? c.pm : state.tabPm) ? ' sel' : ''}" data-act="tbpm" aria-pressed="${!!(c ? c.pm : state.tabPm)}" title="Palm mute: rest the picking hand on the strings by the bridge. Stays on for the columns you write next.">PM</button></div>
      <div class="row nw"><div class="seg" aria-label="How hard">${[['g', 'Ghost', 'Barely there: a ghost note, short and soft'], ['', 'Normal', ''], ['a', 'Accent', 'Play it harder']].map(([v, t, h]) => `<button type="button" data-act="tbdyn" data-v="${v}" aria-pressed="${!!q && (q.dy || '') === v}"${q && q.t !== 'x' ? '' : ' disabled'}${h ? ` title="${h}"` : ''}>${t}</button>`).join('')}</div>
        <div class="seg" aria-label="Slap or pop">${[['T', 'Slap', 'Slap: the thumb hits the string (T)'], ['P', 'Pop', 'Pop: a finger pulls the string and lets it snap back (P)']].map(([v, t, h]) => `<button type="button" data-act="tbatk" data-v="${v}" aria-pressed="${!!q && q.at === v}"${q && q.t !== 'x' ? '' : ' disabled'} title="${h}">${t}</button>`).join('')}</div></div>`}
      <div class="row nw tbmuterow"><button type="button" class="chip" data-act="tbsplit" data-v="2"${tbCanSplit(c, 2) ? '' : ' disabled'} title="Split this column into two halves: the note keeps the first, the second is empty for a new note">Split ½</button>
        <button type="button" class="chip" data-act="tbsplit" data-v="3"${tbCanSplit(c, 3) ? '' : ' disabled'} title="Split this column into a triplet: the note keeps the first, the other two are empty">Split ⅓</button>
        ${dr ? '' : muteRow}</div>
      <span class="info tbwhere">${where}</span>
    </div>
    ${dr ? tbFillHtml(T) + tbKitHtml() : ''}
    ${feelHtml(TT)}
    ${tbMixHtml(TT)}
    ${tbFxHtml(TT)}
    ${tbExpHtml(TT)}
    ${fold('tbmore', 'More tools', 'insert, chords, select, labels', `<div class="row"><button type="button" class="btn" data-act="tbins" title="A new empty column here">Insert</button>
        <button type="button" class="btn" data-act="tbdelcol"${c ? '' : ' disabled'}>✕ Column</button>${sel.btn}
        <button type="button" class="btn" data-act="tbdup"${T.cols.length ? '' : ' disabled'} title="Copy this bar right after itself">Repeat this bar</button>
        <button type="button" class="chip tog${state.tabAdv ? ' sel' : ''}" data-act="tbstep" aria-pressed="${!!state.tabAdv}" title="For single-note lines: after each note (or chord), go to the next column by itself">Move on after each note</button></div>
      ${dr ? `<div class="row">${Object.entries(TB_BEATS).map(([k, b]) => `<button type="button" class="btn" data-act="tbbeat" data-v="${k}" title="A bar of it at the cursor">＋ ${b[0]}</button>`).join('')}</div><span class="hint tip">A bar of a beat at the cursor, to start from. Repeat this bar makes more of it.</span>` : `<div class="row tbchord"><input class="task-in" id="tbchord" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Chord: Am7, G, F#m…" aria-label="Put in a chord by name" value="${esc(tbChordQ)}"><span id="tbfound" class="row">${tbFound(tbChordQ)}</span>
        ${tbLast && T.cols[tbLast.c] && tbLast.vs.length > 1 ? `<button type="button" class="btn" data-act="tbchordnext" title="The same chord, another place on the neck">Other ${esc(tbLast.name)} shape (${tbLast.k + 1} of ${tbLast.vs.length})</button>` : ''}</div>`}
      <div class="row"><input class="task-in" id="tblab" type="text" maxlength="24" autocomplete="off" placeholder="Label: a chord or a part (Verse, Chorus)" aria-label="Label above this column" value="${esc(c && c.lab || '')}"${c ? '' : ' disabled'}></div>
      ${dr ? '' : `<div class="row"><button type="button" class="btn" data-act="tbaddph"${ph ? '' : ' disabled'} title="${ph ? 'The phrase from the Layers tab' : 'Pick a scale position on the Layers tab first'}">＋ Phrase #${PHR.n}</button>
        <button type="button" class="btn" data-act="tbaddpins"${state.pins.length ? '' : ' disabled'}>＋ Pinned chords${state.pins.length ? ` (${state.pins.length})` : ''}</button>
        <button type="button" class="btn" data-act="tbaddpicks"${state.picks.length ? '' : ' disabled'}>＋ Chord finder notes</button></div>
      <span class="hint tip">These go in at the cursor. The phrase comes from the practice phrases on the Layers tab, with its chords as labels.</span>`}`)}
    ${fold('tbset', 'Tab settings', `${esc(T.name)} · ${T.beats}/4${state.tabClick ? ' · click' : ''}${state.tabCount ? ' · count-in' : ''}`, `<div class="row"><input class="task-in tbname" id="tbname" type="text" maxlength="60" autocomplete="off" aria-label="Tab name" value="${esc(T.name)}">
        <span class="sp-tempo"><button type="button" class="ib" data-act="tbbeats" data-v="-1" aria-label="Fewer beats a bar"${T.beats <= 1 ? ' disabled' : ''}>−</button><b>${T.beats}/4</b><button type="button" class="ib" data-act="tbbeats" data-v="1" aria-label="More beats a bar"${T.beats >= 12 ? ' disabled' : ''}>+</button></span></div>
      <div class="row"><button type="button" class="chip${state.tabClick ? ' sel' : ''}" data-act="tbclick" aria-pressed="${!!state.tabClick}" title="A click on every beat">Click</button>
        <button type="button" class="chip${state.tabCount ? ' sel' : ''}" data-act="tbcount" aria-pressed="${!!state.tabCount}" title="One bar of clicks first">Count in</button>
        <button type="button" class="chip tog${state.tabFromCur ? ' sel' : ''}" data-act="tbfromcur" aria-pressed="${!!state.tabFromCur}" title="Play starts where the cursor is, not at the beginning">Play from the cursor</button></div>`)}
    ${tbProjHtml(TT)}
    ${fold('tbtext', 'Copy or paste text tab', '', `<div class="row"><button type="button" class="btn" data-act="tbcopy">Copy as text</button></div>${imp}`)}
    ${fold('tblist', 'Your tabs', tabs.length, `<div class="phfavs">${list}</div><div class="row"><button type="button" class="btn" data-act="tbnew">＋ New tab</button></div>`)}
    ${dr ? `<span class="hint tip">On a keyboard: click the tab, then 1 to 9 hit the ${DK.map(x => x.name.toLowerCase()).join(', ')}. G makes the drum at the cursor a ghost note, A an accent. Arrows move, Delete removes, R makes a rest, + and − change the length, Space plays, Ctrl+Z undoes.</span>` : `<span class="hint tip">On a keyboard: click the tab, then arrows move, numbers type a fret (two quickly for 10 and up), H P S B V X mark a technique, N and A natural and pinch harmonics, M palm-mutes, O mutes the ringing note at the cursor, Delete removes, R makes a rest, + and − change the length, Space plays, Ctrl+Z undoes. Play, tempo and loop are under the neck. Shift with the arrows (or a click) selects; Ctrl+C, X and V copy, cut and paste.</span>`}
  </div>`;
}
/* on a phone, scroll so the editor starts just under the pinned neck: the tab and its tools then fit on one screen */
function tbScrollFit(){ const top = $('#tbsheet'), w = $('.neck-wrap'); if (!top || !w) return; const pin = getComputedStyle(w).position === 'sticky' ? w.offsetHeight : 0; scrollTo({top:Math.max(0, top.getBoundingClientRect().top + scrollY - pin - 6), behavior:'instant'}); }
/* Play, tempo and loop: under the neck, so they never scroll away */
function tbTransport(){
  const T = tbDoc(); if (!T) return '';
  const c = tbAt(T), rd = !T.kind && c && c.n.length > 1 ? readings(c.n.filter(z => z.t !== 'x')).sel : null;
  let recT = false; try { recT = !!rec && (rec.owned === 'tab' || rec.owned === 'track'); } catch (e) {}      // recording over it: the tempo stays put, and the timer gets the room
  return `<span class="tbtr"><button type="button" class="btn${tbp.on ? ' primary' : ''}" data-act="tbplay" aria-pressed="${tbp.on}"${tbHas(tbTab(), 0) && !recT ? '' : ' disabled'}>${tbp.on ? '■ <span class="tl">Stop</span>' : '▶ <span class="tl">Play</span>'}</button>
    ${recT ? `<b>${T.bpm}</b>` : `<button type="button" class="ib" data-act="tbbpm" data-v="-5" aria-label="5 bpm slower">−</button><b>${T.bpm}</b><button type="button" class="ib" data-act="tbbpm" data-v="5" aria-label="5 bpm faster">+</button>`}<small>bpm</small>
    <button type="button" class="chip${state.tabLoop ? ' sel' : ''}" data-act="tbloop" aria-pressed="${!!state.tabLoop}" aria-label="Loop" title="Loop">↻</button>${tbRecBtn()}${arrTransport()}</span>${rd ? `<span class="lg-tip">sounds like <b>${rd.name}</b></span>` : ''}`;
}
/* scroll the tab sideways so a column is in sight (past the pinned string names), with some of what follows it */
function tbSeeCol(sh, col){
  if (!sh || !col) return;
  const r = col.getBoundingClientRect(), R = sh.getBoundingClientRect(), nm = sh.querySelector('.tbnames'), lo = R.left + (nm ? nm.offsetWidth : 0) + 4;
  if (r.left < lo) sh.scrollLeft -= lo - r.left + 30; else if (r.right > R.right - 8) sh.scrollLeft += r.right - R.right + Math.min(120, R.width / 3);
}
/* redraw, keeping the tab focused (for the keyboard) and the cursor in sight */
function tbRender(){
  const sh0 = $('#tbsheet'), had = document.activeElement === sh0, left = sh0 ? sh0.scrollLeft : 0;
  render();
  const sh = $('#tbsheet'); if (!sh) return;
  sh.scrollLeft = left; if (had) sh.focus({preventScroll:true});
  tbSeeCol(sh, sh.querySelector('.tbc.cur'));
}
function handleTab(act, b){
  const v = b.dataset.v, T = tbDoc();
  switch (act) {
    case 'tbnew': {
      const t = tbClean({id:Date.now(), name:'Tab ' + (tabs.length + 1), bpm:state.metro.bpm || 90, beats:4, cols:[]});
      tabs.unshift(t); storeTabs(); tbOpen(t.id); tbDelArm = null; render(); const s = $('#tbsheet'); if (s) s.focus({preventScroll:true}); return true;
    }
    case 'tbopen': tbOpen(+v); tbDelArm = null; render(); return true;
    case 'tbdel':
      if (tbDelArm !== +v) { tbDelArm = +v; render(); return true; }
      tabs = tabs.filter(t => t.id !== +v); storeTabs(); tbDelArm = null; if (state.tabCur === +v) tbOpen(null); render(); return true;
    case 'tbimport': {
      const el = $('#tbpaste'), t = el && tbParse(el.value);
      if (!t) { toast('No tab found there. It needs six lines, one a string.'); return true; }
      t.id = Date.now(); tabs.unshift(t); storeTabs(); tbOpen(t.id); render(); toast(`Read in ${t.cols.length} columns`); return true;
    }
  }
  if (!T) return false;
  switch (act) {
    case 'tbtrack': tbGoTrack(+v); if (T.kind !== 'drums' && tbDoc().kind === 'drums' && state.neckHidden) setNeckHidden(false); break;
    case 'tbaddtrack': { const X = tbTab(), bs = v === 'bass', k = bs ? 'gtr' : TB_KINDS[v] ? v : 'drums'; let id = Date.now(); while ((X.tracks || []).some(x => x.id === id)) id++; if ((X.tracks || []).length >= TB_MAXTR) break;
      const n = bs ? (X.tracks || []).filter(tbIsBass).length : (X.tracks || []).filter(x => x.kind === k && !tbIsBass(x)).length + (k === 'gtr' ? 1 : 0), nm = bs ? 'bass' : k;      // a bass is a guitar track on a bass neck
      tbEditTab(Y => { Y.tracks = (Y.tracks || []).concat([Object.assign({id, kind:k, name:n ? tbKindName(nm) + ' ' + (n + 1) : tbKindName(nm)}, bs ? {rep:'bass'} : {}, k === 'audio' ? {clips:[], cols:[]} : k === 'keys' ? {notes:[], cols:[]} : {cols:[]}, k === 'drums' && kitOf({kit:state.kitLast}) ? {kit:state.kitLast} : {}, k === 'drums' ? {seq:{res:4, bars:1, rep:4, h:[]}} : {})]); const nt = Y.tracks[Y.tracks.length - 1]; if (nt.seq) seqApply(nt, Y); });
      tbGoTrack(id); if (k === 'drums' && state.neckHidden) setNeckHidden(false); break; }
    case 'tbmutetrack': case 'tbsolotrack': case 'tbmixmute': case 'tbmixsolo': {
      const X = tbTab(), id = act === 'tbmixmute' || act === 'tbmixsolo' ? +v : (tbTrack(X) || {id:0}).id, key = /solo/.test(act) ? 'solo' : 'mute', L = tbMixGet(X, id); if (!L) break;
      tbMixSet(X, id, key, !L[key]); storeTabs(); if (tbp.on && !tbp.rec) tbStart(0); break; }
    case 'tbenv': fxEnv = ENV_P[v] ? v : 'vol'; fxPt = -1; break;
    case 'tbenvcurve': { const X = tbTab(), L = fxLane(), E = ((L.env || {})[fxEnv] || []).map(q => q.slice()); if (!E[fxPt]) break; if (v) E[fxPt][2] = v; else E[fxPt].length = 2; tbEditTab(() => fxStore(X, L.id, undefined, Object.assign({}, L.env || {}, {[fxEnv]:E}))); break; }
    case 'tbenvclear': { const X = tbTab(), L = fxLane(); tbEditTab(() => fxStore(X, L.id, undefined, Object.assign({}, L.env || {}, {[fxEnv]:[]}))); break; }
    case 'tbwav': tbWav(); return true;
    case 'tbstems': tbStems(); return true;
    case 'tbmst': mstOn = v === '1'; if (mstOn) { fxSel = 0; fxAddOpen = false; if (tbSheetsOn && !arrBoth() && !tbSh) tbSh = 'fx'; } break;      // the Master picked: its effects (and envelopes) are the ones shown
    case 'tblattest': latTest(); return true;
    case 'tblatset': { const k = recLatKey(), m = Object.assign({}, state.recLat || {}); if (v === 'x') delete m[k]; else if (m[k] != null) m[k] = Math.max(0, Math.min(500, Math.round((m[k] + +v) * 10) / 10)); state.recLat = m; latT.msg = ''; save(); break; }
    case 'tbkmove': kst.at = Math.max(0, kst.at + +v * (state.keysGrid || 6)); kst.sel = -1; break;
    case 'tbklen': state.keysLen = num(+v, 2, 96, 24); { const n = kst.sel >= 0 && (T.track.notes || [])[kst.sel]; if (n) tbEditTab(() => { n[1] = state.keysLen; }); } break;
    case 'tbkgrid': state.keysGrid = [24, 12, 6, 8, 3].includes(+v) ? +v : 6; break;
    case 'tbkzoom': { const z = [0.5, 0.75, 1, 1.5, 2, 3, 4], i = z.indexOf(state.keysZoom || 1); state.keysZoom = z[Math.max(0, Math.min(z.length - 1, (i < 0 ? 2 : i) + +v))]; save(); break; }
    case 'tbtlzoom': { const z = [0.5, 0.75, 1, 1.5, 2, 3], i = z.indexOf(state.tlZoom || 1); state.tlZoom = z[Math.max(0, Math.min(z.length - 1, (i < 0 ? 2 : i) + +v))]; TL_PX = 0.6 * state.tlZoom; save(); break; }
    case 'tbkstep': state.keysStep = !state.keysStep; break;
    case 'tbkvel': { const n = kst.sel >= 0 && (T.track.notes || [])[kst.sel]; if (n) { tbEditTab(() => { n[3] = num(+v, 1, 127, 100); }); keysPlayNow(T.track, n[2], n[3]); } break; }
    case 'tbkdel': { const k = kst.sel; if (k < 0 || !(T.track.notes || [])[k]) break; tbEditTab(() => { T.track.notes.splice(k, 1); }); kst.sel = -1; break; }
    case 'tbkoct': kst.lo = Math.max(0, Math.min(103, kst.lo + +v)); break;
    case 'tbksnd': { const tr = T.track; if (v === 'plug') { kst.plug = !kst.plug; state.folds = Object.assign({}, state.folds, {tbwam:true}); break; }
      if (!KEYS_SND[v]) break; kst.plug = false; tbEditTab(() => { tr.snd = v; delete tr.url; delete tr.plug; delete tr.wst; }); if (wamI[tr.id]) { try { wamI[tr.id].inst.audioNode.disconnect(); } catch (e) {} delete wamI[tr.id]; } keysPlayNow(tr, 60, 100); if (tbp.on && !tbp.rec) tbStart(0); break; }
    case 'tbview': state.tabView = v === 'list' ? 'list' : 'edit'; break;
    case 'tbtlopen': tbTlOpen(+v); return true;
    case 'tbseqmode': { const tr = T.track; if (!tr || tr.kind !== 'drums') break;
      if (v === 'tab') { if (tr.seq) tbEditTab(() => { delete tr.seq; if (!tr.cols.some(c => c.n.length)) tr.cols = []; }); tbc.c = Math.min(tbc.c, tr.cols.length); break; }      // an empty pattern: an empty tab
      if (tr.seq) break; const r = seqFrom(tr, tbTab(), 4); tbEditTab(() => { tr.seq = r.seq; seqApply(tr, tbTab()); }); tbc.c = Math.min(tbc.c, tr.cols.length); if (r.off) toast(r.off + ' hit' + (r.off > 1 ? 's' : '') + ' moved onto the grid of 16ths'); break; }
    case 'tbseq': { const tr = T.track, sq = tr && tr.seq; if (!sq) break; const s = +b.dataset.s, i = +b.dataset.i, k = sq.h.findIndex(e => e[0] === s && e[1] === i), was = k >= 0 ? sq.h[k][2] || '' : null;
      tbEditTab(() => { if (k >= 0) sq.h.splice(k, 1); if (was !== seqHit) { sq.h.push(seqHit ? [s, i, seqHit] : [s, i]); } seqApply(tr, tbTab()); });
      if (was !== seqHit) drumHit(s, 0, null, seqHit, kitCur(), tbTapDest()); break; }
    case 'tbseqhit': seqHit = v === 'a' || v === 'g' ? v : ''; break;
    case 'tbseqclear': { const tr = T.track; if (!tr || !tr.seq) break; tbEditTab(() => { tr.seq.h = []; seqApply(tr, tbTab()); }); break; }
    case 'tbseqres': { const tr = T.track, sq = tr && tr.seq, r2 = +v; if (!sq || ![2, 3, 4].includes(r2) || r2 === sq.res) break;
      tbEditTab(() => { const seen = new Set(); sq.h = sq.h.map(e => [e[0], Math.round(e[1] * r2 / sq.res), e[2]]).filter(e => !seen.has(e[0] + ':' + e[1]) && seen.add(e[0] + ':' + e[1])).map(e => e[2] ? e : [e[0], e[1]]); sq.res = r2; seqApply(tr, tbTab()); }); break; }
    case 'tbseqbars': { const tr = T.track, sq = tr && tr.seq; if (!sq) break; tbEditTab(() => { const old = sq.bars, nb = num(+v, 1, 4, 1), per0 = old * tbTab().beats * sq.res;
      if (nb > old) { const add = []; for (let c = 1; c < nb / old; c++) sq.h.forEach(e => add.push([e[0], e[1] + c * per0].concat(e[2] ? [e[2]] : []))); sq.h = sq.h.concat(add); }      // longer: the pattern copied into the new bars
      sq.bars = nb; sq.h = sq.h.filter(e => e[1] < seqSteps(sq, tbTab())); sq.rep = Math.max(1, Math.round(sq.rep * old / nb)); seqApply(tr, tbTab()); }); break; }
    case 'tbseqrep': { const tr = T.track, sq = tr && tr.seq; if (!sq) break; tbEditTab(() => { sq.rep = Math.max(1, Math.min(64, sq.rep + +v)); seqApply(tr, tbTab()); }); break; }
    case 'tbseqbeat': { const tr = T.track, sq = tr && tr.seq, P = TB_BEATS[v]; if (!sq || !P) break; const res = TQ / P[1], X = tbTab();
      tbEditTab(() => { const h = []; for (let b2 = 0; b2 < X.beats * sq.bars; b2++) for (let j = 0; j < res; j++) P[2](b2 % X.beats, j).forEach(s => h.push([s, b2 * res + j])); sq.res = res; sq.h = h; seqApply(tr, X); }); break; }
    case 'tbwamlist': wamCatalog(); return true;
    case 'tbprojout': projExport(tbTab()); return true;
    case 'tbkeep': storeKeep(true); return true;
    case 'tbnclip': case 'tbnclipnew': case 'tbnclipdup': case 'tbnclipdel': tbClipAct(act, v); break;
    case 'tbfab': fabOpen = !fabOpen; break;
    case 'tbsheet': tbSh = tbSh === v ? null : v; fabOpen = false; break;      // open its panel (the bar folds back to its one button), or close it
    case 'tbsheetx': tbSh = null; break;
    case 'tbpdsel': if (pdNoClick.id === +v && Date.now() - pdNoClick.at < 400) break; fxSel = fxSel === +v ? 0 : +v; fxAddOpen = false; break;      // (not the click at the end of a drag)
    case 'tbpdlist': fxAddOpen = !fxAddOpen; if (fxAddOpen) { fxSel = 0; if (!wamAll) wamCatalog(); } break;
    case 'tbpdon': case 'tbpdtype': case 'tbpdsync': case 'tbpdmv': case 'tbpddel': {      // the pedal picked: bypass, its filter type or delay time, move it, take it off
      const X = tbTab(), L = fxLane(), F = fxOf(L), i = F.chain.findIndex(P => P.id === fxSel), P = F.chain[i]; if (!P) break;
      tbEditTab(() => {
        if (act === 'tbpdon') P.on = !P.on; else if (act === 'tbpdtype') P.type = v; else if (act === 'tbpdsync') P.sync = v;
        else if (act === 'tbpdmv') { const j = i + +v; if (j < 0 || j >= F.chain.length) return; F.chain.splice(i, 1); F.chain.splice(j, 0, P); }
        else { F.chain.splice(i, 1); fxSel = 0; if (P.k === 'plug') { const key = L.id + ':' + P.id, Y = wamFx[key]; if (Y && Y.inst) { try { Y.inst.audioNode.disconnect(); } catch (e) {} } delete wamFx[key]; if (fxGui === key) fxGui = null; } }
        fxStore(X, L.id, F); });
      if (tbp.on && !tbp.rec) tbStart(0); break; }
    case 'tbpdadd': case 'tbpdplug': case 'tbpdurl': {      // a new pedal, at the end of the chain
      const X = tbTab(), L = fxLane(), F = fxOf(L), plug = act !== 'tbpdadd', u = act === 'tbpdplug' ? b.dataset.u : act === 'tbpdurl' ? (($('#wamfxurl') || {}).value || '').trim() : '';
      if (F.chain.length >= FX_MAXP) { toast(`Up to ${FX_MAXP} effects on a track.`); break; }
      if (plug && !wamOk(u)) { toast('That needs to be the https address of a plugin’s .js file.'); return true; }
      if (plug && F.chain.filter(P => P.k === 'plug').length >= FX_MAXPLUG) { toast(`Up to ${FX_MAXPLUG} plugins on a track.`); break; }
      if (!plug && !FX_UI[v]) break;
      const id = F.chain.reduce((m, P) => Math.max(m, P.id), 0) + 1, P = plug ? Object.assign({id, k:'plug', url:u}, act === 'tbpdplug' ? {name:b.dataset.n} : {}, b.dataset.t ? {type:b.dataset.t} : {}) : {id, k:v};
      tbEditTab(() => { F.chain.push(P); fxStore(X, L.id, F); }); fxSel = id; fxAddOpen = false;
      if (act === 'tbpdurl') wamRemember('fx', u);
      if (plug) wamFxLoad(L.id + ':' + id, P); if (tbp.on && !tbp.rec) tbStart(0); if (plug) return true; break; }
    case 'tbpdgui': { const key = fxLane().id + ':' + fxSel; fxGui = fxGui === key ? null : key; break; }
    case 'tbpdkeep': { const X = tbTab(), L = fxLane(), id = fxSel, W = wamFx[L.id + ':' + id]; if (!W || !W.inst) break;
      Promise.resolve(W.inst.audioNode.getState()).then(s => { const j = JSON.stringify(s); if (!j || j.length > 100000) { toast('Its settings are too big to keep with the tab.'); return; } const G = fxOf(fxLane()), P = G.chain.find(x => x.id === id); if (!P) return; P.wst = j; fxStore(X, L.id, G); storeTabs(); toast('Its settings are kept with the tab'); }).catch(() => toast('This plugin wouldn’t give its settings.')); return true; }
    case 'tbpdmove': {      // dragged to another place (b.dataset.to: its new index)
      const X = tbTab(), L = fxLane(), F = fxOf(L), i = F.chain.findIndex(P => P.id === +v), j = Math.max(0, Math.min(F.chain.length - 1, +b.dataset.to)); if (i < 0 || i === j) break;
      tbEditTab(() => { const [P] = F.chain.splice(i, 1); F.chain.splice(j, 0, P); fxStore(X, L.id, F); }); if (tbp.on && !tbp.rec) tbStart(0); break; }
    case 'tbwamuse': case 'tbwamurl': { const tr = T.track; if (!tr) break; const u = act === 'tbwamuse' ? b.dataset.u : (($('#wamurl') || {}).value || '').trim();
      if (!wamOk(u)) { toast('That needs to be the https address of a plugin’s .js file.'); return true; }
      tbEditTab(() => { tr.url = u; if (act === 'tbwamuse') tr.plug = b.dataset.n; else delete tr.plug; delete tr.wst; }); if (act === 'tbwamurl') wamRemember('inst', u); wamShow = false; wamLoad(tbTrack(tbTab())); return true; }
    case 'tbdyn': case 'tbatk': { if (T.kind) break; const k = act === 'tbdyn' ? 'dy' : 'at'; let hit = null;
      tbEdit(X => { const z = X.cols[tbc.c], q = z && z.n.find(x => x.s === tbc.s); if (!q || q.t === 'x') return; if (!v || q[k] === v) delete q[k]; else q[k] = v; hit = q; });
      if (!hit) toast('Put a note on this string first.'); break; }
    case 'tbgsnd': { const S = GSND[v], tr = T.track, X = tbTab(); if (!S) break; const L = tr || {kind:'gtr'}; if (!!S.bass !== tbIsBass(L)) break;
      tbEditTab(() => { if (tr) tr.snd = v; else X.gsnd = v; }); const m = tunOf(L)[1] + 3; Promise.resolve(gsLoad(v)).then(() => pluck(m, 0, true, v)); break; }      // a C, in its new sound
    case 'tbneck': { const tr = T.track; if (!tr || tr.kind !== 'gtr' || (v === 'bass') === tbIsBass(tr)) break;
      tbEditTab(() => { tbNeckSwap(tr, v); }); tbVw = null; break; }
    case 'tbrep': { const tr = T.track; if (!tr || (tr.kind !== 'wam' && tr.kind !== 'keys')) break; const was = tbRepOf(tr); let ok = false;
      tbEditTab(() => { ok = tbRep(tr, v); }); if (!ok) break; tbVw = null; tbGoTrack(state.tabTrack); kst.plug = false;
      const n = tr.kind === 'keys' ? (tr.notes || []).length : tbSpans(tr).length;
      if (n) toast(`Now on ${v === 'keys' ? 'the keys' : v === 'bass' ? 'a bass neck' : 'a guitar neck'}: ${n} note${n > 1 ? 's' : ''}${v !== 'keys' && was === 'keys' ? ' (lengths rounded to note values)' : ''}. Undo goes back.`); break; }
    case 'tbwamforget':state.wamMine = (state.wamMine || []).filter(p => p.url !== b.dataset.u); save(); break;
    case 'tbwamload': { const tr = T.track, W = tr && wamI[tr.id]; if (!tr) break; if (W && W.inst) { try { W.inst.audioNode.disconnect(); } catch (e) {} } delete wamI[tr.id]; wamLoad(tr); return true; }
    case 'tbwamgui': wamShow = !wamShow; break;
    case 'tbwamkeep': { const tr = T.track, W = tr && wamI[tr.id]; if (!W || !W.inst) break;
      Promise.resolve(W.inst.audioNode.getState()).then(s => { const j = JSON.stringify(s); if (!j || j.length > 100000) { toast('Its settings are too big to keep with the tab.'); return; } tr.wst = j; storeTabs(); toast('Its settings are kept with the tab'); }).catch(() => toast('This plugin wouldn’t give its settings.')); return true; }
    case 'tbmidi': { const X = tbTab(); if (!tbLanes(X).some(L => L.kind !== 'audio' && L.cols.some(c => c.n.length))) { toast('There are no notes to put in a MIDI file yet.'); return true; } tbSave(midiOf(X), tbFileName(X, 'mid')); return true; }
    case 'tbaudat': tba.at = Math.max(0, +v); tba.clip = null; break;
    case 'tbaudmove': tba.at = Math.max(0, tba.at + +v); break;
    case 'tbclip': tba.clip = tba.clip === +v ? null : +v; break;
    case 'tbclipadd': { const tk = takes.find(x => x.id === +v); if (!tk || !T.track) break; const id = Date.now(); tbEditTab(() => { T.track.clips = (T.track.clips || []).concat([{id, take:tk.id, at:tba.at, off:0, name:tk.song}]); }); tba.clip = id; tbAudLoad(tk.id); break; }
    case 'tbclipdel': { const c = tbClipOf(T, tba.clip); if (!c) break; tbEditTab(() => { T.track.clips = T.track.clips.filter(x => x !== c); }); tba.clip = null; break; }
    case 'tbclipmove': { const c = tbClipOf(T, tba.clip); if (!c) break; tbEditTab(() => { c.at = Math.max(0, c.at + +v); }); break; }
    case 'tbclipnudge': { const c = tbClipOf(T, tba.clip); if (!c) break; tbEditTab(() => { c.off = Math.max(0, Math.round((c.off + +v / 1000) * 1000) / 1000); }); break; }
    case 'tbcliptrim': { const c = tbClipOf(T, tba.clip), d = c && tbClipDur(c), A = c && tbAudC[c.take]; if (!c || !d || !A || !A.buf) break; const spt = 60 / T.bpm / TQ, dt = +v * spt;
      tbEditTab(() => { if (b.dataset.e === 's') { const dd = Math.max(-c.off, Math.min(d - 0.05, dt)); c.at = Math.max(0, c.at + Math.round(dd / spt)); c.off += dd; c.len = d - dd; } else c.len = Math.max(0.05, Math.min(A.buf.duration - c.off, d + dt)); if (c.len >= A.buf.duration - c.off - 0.001) delete c.len; }); break; }    case 'tbtrackdel': { const X = tbTab(), tr = tbTrack(X); if (!tr) break; if (tbDelArm !== 'tr' + tr.id) { tbDelArm = 'tr' + tr.id; break; } tbDelArm = null; if (tbp.on) tbStop(true); tbEditTab(Y => { Y.tracks = Y.tracks.filter(x => x.id !== tr.id); wamFxDrop(tr.id); if (!Y.tracks.length) delete Y.tracks; }); state.tabTrack = 0; tbc.c = Math.min(tbc.c, X.cols.length); tbc.s = 5; break; }
    case 'tbbeat': tbBeat(v); break;
    case 'tbkitplay': drumHit(+v, 0, null, '', kitCur()); return true;
    case 'tbkitclear': kitClear(+v); return true;
    case 'tbkitpick': { const tr = T.track; if (!tr) break; if (v) tr.kit = v; else delete tr.kit; state.kitLast = v; kitDelArm = null; storeTabs(); if (tbp.on) tbStart(0); break; }
    case 'tbkitnew': kitNew(undefined, kitBase(kitCur())); kitDelArm = null; break;
    case 'tbkitbase': { const K = kits.find(k => k.id === kitCur()); if (K) { if (BUILT[v]) { K.base = v; kitBuiltLoad(v); } else delete K.base; kitSave(); } break; }
    case 'tbfs': if (fs.i === +v) { fs.i = -1; break; } fs.i = +v; fs.q = FS_Q[DK[+v].id] || DK[+v].name; fs.res = null; fs.err = ''; fs.keyEdit = false; if (fsKey()) { fsSearch(); return true; } break;
    case 'tbfsgo': { const el = $('#fsq'); if (el) fs.q = el.value.trim() || fs.q; fsSearch(); return true; }
    case 'tbfsby': fs.by = !fs.by; if (fsKey() && fs.i >= 0) { fsSearch(); return true; } break;
    case 'tbfsplay': fsPlay(+v); return true;
    case 'tbfsuse': fsUse(+v); return true;
    case 'tbfsclose': fs.i = -1; fs.keyEdit = false; if (fs.prev) { fs.prev.pause(); fs.prev = null; } break;
    case 'tbfskeyedit': fs.keyEdit = true; break;
    case 'tbfskey': { const el = $('#fskey'), k = el ? el.value.trim() : ''; state.fsKey = k.slice(0, 80); fs.keyEdit = false; save(); if (k) { fsSearch(); return true; } break; }
    case 'tbkitdel': { const k = kitCur(); if (!k) break; if (kitDelArm !== k) { kitDelArm = k; break; } kitDelArm = null; kitDelete(k); return true; }
    case 'tbvel': tbVel(v); break;
    case 'tbfk': tbFillCfg().k = v; break;
    case 'tbfr': { const F = tbFillCfg(); F.r = +v; if (!Number.isInteger(tbFillLen(T, F) / F.r)) F.len = 24; break; }
    case 'tbfl': tbFillCfg().len = +v; break;
    case 'tbfcres': { const F = tbFillCfg(); F.cres = !F.cres; break; }
    case 'tbfcrash': { const F = tbFillCfg(); F.crash = !F.crash; break; }
    case 'tbfill': tbFill(); break;
    case 'tbrec': { let r0 = null; try { r0 = rec; } catch (e) {} if (r0) { takeStop(); return true; }
      if (tbDoc().kind === 'keys' && (midi.rec || midiIns().length)) { if (midi.rec) tbStop(); else midiRecStart(); return true; }      // a keys track with a MIDI keyboard: record what's played
      const arm = armOf(tbTab()); if (arm && (tbTrack(tbTab()) || {}).id !== arm) { tbGoTrack(arm); render(); }      // an armed track: the recording goes onto it
      takeStart(tbDoc().kind === 'audio' ? 'track' : 'tab'); return true; }
    case 'tbarm': armToggle(+v); return true;      // (it opens the input, and draws when it has)
    case 'tbmon': armMon(!(armIn && armIn.mon)); return true;
    case 'tbpunch': state.tabPunch = !state.tabPunch; save(); break;
    case 'tbregx': tbEditTab(X => { delete X.reg; }); if (tbp.on && !tbp.rec) tbStart(0); break;
    case 'tbtake': stackPick(+v); break;
    case 'tbsynp': { const tr = T.track; if (!tr || tr.kind !== 'keys' || !SYN_BY[v]) break; tbEditTab(() => { tr.syn = {p:v}; }); keysPlayNow(tr, synMid(v), 100); break; }      // a preset: its own knobs (all in the middle)
    case 'tbsynk': { const tr = T.track, s = tr && tr.syn; if (!s || !s.k) break; tbEditTab(() => { delete s.k[v]; if (!Object.keys(s.k).length) delete s.k; }); keysPlayNow(tr, synMid(s.p), 100); break; }
    case 'tbcsplit': clipSplit(); break;
    case 'tbcrep': clipRepeat(+v); if (tbp.on && !tbp.rec) tbStart(0); break;
    case 'tbfade': clipFade(b.dataset.e === 'fo' ? 'fo' : 'fi', +v); break;
    case 'tbacopy': audCopy(); break;
    case 'tbonly': state.playOne = v === '1'; save(); if (tbp.on && !tbp.rec) tbStart(0); break;
    case 'tbcell': if (tbShift && !tbSel) tbSel = {a:Math.min(tbc.c, Math.max(0, T.cols.length - 1))}; tbc = {c:Math.min(+b.dataset.c, T.cols.length), s:+b.dataset.s}; tbNum = null; { const z = tbAt(T), q = z && z.n.find(x => x.s === tbc.s); if (q && T.kind === 'drums') drumHit(q.s, 0, null, q.t, kitCur()); else if (q && q.t !== 'x') pluck(TUNINGS[state.tuning].midi[q.s] + q.f); } break;
    case 'tbbpm': T.bpm = Math.max(30, Math.min(300, T.bpm + +v)); storeTabs(); break;
    case 'tbbeats': tbEdit(T => { T.beats = Math.max(1, Math.min(12, T.beats + +v)); }); (tbTab().tracks || []).forEach(tr => { if (tr.seq) seqApply(tr, tbTab()); }); storeTabs(); break;
    case 'tbplay': if (tbp.on) tbStop(true); else if (T.kind === 'audio') tbStart(0, state.tabFromCur ? {tick:tba.at} : {}); else if (T.kind === 'keys') tbStart(0, state.tabFromCur ? {tick:kst.at + (T.track.at || 0)} : {}); else tbStart(state.tabFromCur && tbc.c < T.cols.length && T.cols.slice(tbc.c).some(x => x.n.length) ? tbc.c : 0); break;
    case 'tbfromcur': state.tabFromCur = !state.tabFromCur; break;
    case 'tbplayhere': tbStart(tbc.c); break;
    case 'tbloop': state.tabLoop = !state.tabLoop; break;
    case 'tbfeel': feelSet(tbTab(), (tbTrack(tbTab()) || {id:0}).id, b.dataset.e, +v); if (tbp.on && !tbp.rec) tbStart(0); break;
    case 'tbquant': keysQuantize(+v); break;
    case 'tbkeys': kbHelp(); return true;
    case 'tbmidion': midiConnect(); return true;
    case 'tbretr': retSet('r', 'size', +v); break;
    case 'tbgrpnew': case 'tbgrpdel': case 'tbgrpmute': case 'tbgrpsolo': case 'tbgrpin': tgAct(act, v, b); break;
    case 'tbretd': retSet('d', 'sync', v); break;
    case 'tbretf': retSet('d', 'fb', +v); break;
    case 'tbclick': state.tabClick = !state.tabClick; if (tbp.on) tbStart(0); break;
    case 'tbcount': state.tabCount = !state.tabCount; break;
    case 'tbdur': tbSetDur(+v, tbCurDur().m); break;
    case 'tbdot': { const d = tbCurDur(); tbSetDur(d.b, d.m === 'dot' ? '' : 'dot'); break; }
    case 'tbtri': { const d = tbCurDur(); tbSetDur(d.b, d.m === 'tri' ? '' : 'tri'); break; }
    case 'tbsplit': tbSplit(+v); break;
    case 'tbtech': tbTech(v); break;
    case 'tbpm': tbPmToggle(); break;
    case 'tbselect': tbSel = {a:Math.min(tbc.c, T.cols.length - 1)}; break;
    case 'tbselclear': tbSel = null; break;
    case 'tbcopycols': tbCopy(false); break;
    case 'tbcut': tbCopy(true); break;
    case 'tbseldel': tbSelDel(); break;
    case 'tbpastecols': tbPasteCols(); break;
    case 'tbmute': tbEdit(T => { const z = T.cols[tbc.c], q = z && z.n.find(x => x.s === tbc.s); if (q) { if (+v) q.len = +v; else delete q.len; } }); break;
    case 'tbmutehere': tbMuteHere(); break;
    case 'tbstep': state.tabAdv = !state.tabAdv; break;
    case 'tbmove': tbc.c = Math.max(0, Math.min(T.cols.length, tbc.c + +v)); tbNum = null; break;
    case 'tbrest': if (tbc.c >= T.cols.length) { tbEdit(T => T.cols.push(tbNew())); tbc.c = T.cols.length; } else tbEdit(T => { T.cols[tbc.c].n = []; }); break;
    case 'tbins': tbEdit(T => T.cols.splice(tbc.c, 0, tbNew())); break;
    case 'tbdelnote': tbEdit(T => { const z = T.cols[tbc.c]; if (z) z.n = z.n.filter(x => x.s !== tbc.s); }); break;
    case 'tbdelcol': tbEdit(T => T.cols.splice(tbc.c, 1)); break;
    case 'tbundo': if (!tbUndoDo(false)) return true; break;
    case 'tbredo': if (!tbUndoDo(true)) return true; break;
    case 'tbdup': tbDupBar(); break;
    case 'tbchordadd': tbChordAdd(+b.dataset.r, b.dataset.t); tbChordQ = ''; break;
    case 'tbchordnext': tbChordNext(); break;
    case 'tbaddph': tbFromPhrase(); break;
    case 'tbaddpins': tbFromPins(); break;
    case 'tbaddpicks': tbFromPicks(); break;
    case 'tbcopy': {
      const txt = tbText(tbTab()), done = () => toast('Copied. Paste it anywhere.'), fail = () => { const el = $('#tbpaste'); if (el) { el.value = txt; el.select(); } toast('Copy it from the box below.'); };
      try { navigator.clipboard.writeText(txt).then(done, fail); } catch (e) { fail(); }
      return true;
    }
    default: return false;
  }
  tbRender(); return true;
}
/* the keyboard, while the tab has focus */
function tbKey(e){
  const T = tbDoc(); if (!T) return;
  if (T.kind === 'audio' || T.kind === 'keys' || (T.track && T.track.seq)) { if (e.key === ' ') { e.preventDefault(); handleTab('tbplay', {dataset:{}}); } return; }
  const k = e.key, ctl = e.ctrlKey || e.metaKey, lk = k.length === 1 ? k.toLowerCase() : k;
  const go = () => { e.preventDefault(); tbRender(); };
  if (ctl && lk === 'z') { tbUndoDo(e.shiftKey); return go(); }
  if (ctl && lk === 'y') { tbUndoDo(true); return go(); }
  if (ctl && lk === 'a') { tbSel = {a:0}; tbc.c = T.cols.length; return go(); }
  if (ctl && lk === 'c') { if (tbRange(T)) { tbCopy(false); return go(); } return; }
  if (ctl && lk === 'x') { if (tbRange(T)) { tbCopy(true); return go(); } return; }
  if (ctl && lk === 'v') { if (tbClip) { tbPasteCols(); return go(); } return; }
  if (k === 'Escape' && tbSel) { tbSel = null; return go(); }
  if ((k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Home' || k === 'End') && !ctl) { if (e.shiftKey) { if (!tbSel) tbSel = {a:Math.min(tbc.c, Math.max(0, T.cols.length - 1))}; } else tbSel = null; }
  if ((k === 'Delete' || k === 'Backspace') && tbSel && tbRange(T)) { tbSelDel(); return go(); }
  if (ctl || e.altKey) return;
  if (T.kind === 'drums') {
    if (/^[1-9]$/.test(k)) { tbPut(+k - 1, 0, true); return go(); }
    if (k === 'ArrowUp' || k === 'ArrowDown') { const r = DROWS.indexOf(tbc.s); tbc.s = DROWS[Math.max(0, Math.min(DROWS.length - 1, (r < 0 ? 7 : r) + (k === 'ArrowUp' ? -1 : 1)))]; return go(); }
    if (lk === 'g' || lk === 'a') { tbVel(lk); return go(); }
    if (k.length === 1 && 'hpsbvxnmo/\\~0'.includes(lk)) return;
  }
  if (/^[0-9]$/.test(k)) {
    const d = +k, now = Date.now();
    if (tbNum && now - tbNum.at < 900 && tbNum.c === tbc.c && tbNum.s === tbc.s && tbNum.v * 10 + d <= 24) { tbPut(tbc.s, tbNum.v * 10 + d); tbNum = null; }
    else { tbPut(tbc.s, d); tbNum = d >= 1 && d <= 2 ? {c:tbc.c, s:tbc.s, v:d, at:now} : null; }
    return go();
  }
  tbNum = null;
  const n = T.cols.length;
  switch (lk) {
    case 'ArrowLeft': tbc.c = Math.max(0, tbc.c - 1); return go();
    case 'ArrowRight': tbc.c = Math.min(n, tbc.c + 1); return go();
    case 'ArrowUp': tbc.s = Math.min(tunOf(T.track).length - 1, tbc.s + 1); return go();
    case 'ArrowDown': tbc.s = Math.max(0, tbc.s - 1); return go();
    case 'Home': tbc.c = 0; return go();
    case 'End': tbc.c = n; return go();
    case 'Delete': case 'Backspace': {
      const c = tbAt(T);
      if (c && c.n.some(x => x.s === tbc.s)) tbEdit(T => { T.cols[tbc.c].n = T.cols[tbc.c].n.filter(x => x.s !== tbc.s); });
      else if (c) tbEdit(T => T.cols.splice(tbc.c, 1));
      else if (k === 'Backspace' && tbc.c > 0) tbc.c--;
      return go();
    }
    case 'Insert': case 'i': tbEdit(T => T.cols.splice(tbc.c, 0, tbNew())); return go();
    case 'r': handleTab('tbrest', {dataset:{}}); e.preventDefault(); return;
    case 'h': case 'p': case 's': case 'b': case 'v': case 'x': case 'n': case 'a':
      if (e.shiftKey && (lk === 'a' || lk === 'p')) { handleTab(lk === 'a' ? 'tbdyn' : 'tbatk', {dataset:{v:lk === 'a' ? 'a' : 'P'}}); return go(); }      // Shift: accent, pop
      tbTech(lk); return go();
    case 'g': if (e.shiftKey) { handleTab('tbdyn', {dataset:{v:'g'}}); return go(); } return;      // Shift+G: a ghost note
    case 'm': tbPmToggle(); return go();
    case 'o': { const z = tbAt(T), q = z && z.n.find(x => x.s === tbc.s); if (q) tbEdit(() => { delete q.len; }); else tbMuteHere(); return go(); }
    case '/': case '\\': tbTech('s'); return go();
    case '~': tbTech('v'); return go();
    case '+': case '=': case '-': case '_': {
      const d = tbCurDur(), at = TBASE.findIndex(x => x[0] === d.b), to = TBASE[Math.max(0, Math.min(TBASE.length - 1, at + (lk === '+' || lk === '=' ? -1 : 1)))][0];
      tbSetDur(to, d.m); return go();
    }
    case '.': { const d = tbCurDur(); tbSetDur(d.b, d.m === 'dot' ? '' : 'dot'); return go(); }
    case 't': { if (e.shiftKey) { handleTab('tbatk', {dataset:{v:'T'}}); return go(); } const d = tbCurDur(); tbSetDur(d.b, d.m === 'tri' ? '' : 'tri'); return go(); }      // Shift+T: slap
    case ' ': case 'Enter': if (tbp.on) tbStop(true); else tbStart(k === 'Enter' && tbc.c < n ? tbc.c : 0); return go();
  }
}

