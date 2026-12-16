/* Fretboard Atlas Â· Sync with Google Drive, and starting up.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
/* ================= sync with Google: your data in a hidden app folder in your own Google Drive =================
   No server. The browser signs in with Google (a token good for an hour), reads the file, merges, writes it back.
   The merge is three-way, against what this device last synced (the base): whatever changed on only one side keeps that
   change, deletions too. Changed on both: this device wins, except on its first sync, where what's in Drive wins.
   Things that belong to one device (sound delay, mic timing, where you are in the app) are never synced.
   Your own drum kits go too: their names in this file, each sound as a file of its own beside it (syncKits, below).
   Recordings don't (they can be big: a project file carries those). */
var SYNC = null;
const SYNC_CID = '798129945030-qmhaqovsp8kmfefd7f9mcrcjur3p1av5.apps.googleusercontent.com', SYNC_FILE = 'fretboard-atlas-sync.json';
const SYNC_META = 'fretboard-atlas-sync-v1', SYNC_BASE = 'fretboard-atlas-sync-base-v1';
const SYNC_LOCAL = ['micIn', 'micCh', 'recQ', 'recQv', 'recLat', 'playOne', 'tabPunch', 'tab', 'ptab', 'lastSub', 'pview', 'neckHidden', 'folds', 'secOpen', 'ingOpen', 'tap', 'pinView', 'tabCur', 'tabTrack', 'tabView', 'keysLen', 'keysGrid', 'keysStep', 'kitLast', 'fsKey', 'session', 'tkErr', 'sound', 'avDelay', 'micCal', 'rotated'];
SYNC = {linked:false, token:null, exp:0, fid:null, busy:false, again:false, timer:0, last:0, err:'', gis:null, client:null, pushed:''};
try { const m = JSON.parse(localStorage.getItem(SYNC_META)); if (m && m.linked) Object.assign(SYNC, {linked:true, last:+m.last || 0}); } catch (e) {}
function syncMetaSave(){ try { localStorage.setItem(SYNC_META, JSON.stringify({linked:SYNC.linked, last:SYNC.last})); } catch (e) {} }
const sj = x => x === undefined ? undefined : JSON.stringify(x);
const syncCanon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, j) => (o[j] = v[j], o), {}) : v);      // the same data, whatever order its keys are in
function syncBundle(){
  const st = {}; Object.keys(state).forEach(k => { if (!SYNC_LOCAL.includes(k)) st[k] = state[k]; });
  return clone({v:1, state:st, tabs, saves, phrases:phrFavs, answers, log:practiceLog, review, time:timeLog, kits});
}
/* one thing, three ways: here (l), in Drive (r), as last synced here (b) */
function syncPick(l, r, b, noBase){
  const L = sj(l), R = sj(r); if (L === R) return l;
  if (noBase) return r !== undefined ? r : l;
  const B = sj(b); if (L === B) return r; if (R === B) return l;
  return l !== undefined ? l : r;
}
function syncKeyed(L, R, B, key, noBase){
  const m = a => new Map((Array.isArray(a) ? a : []).filter(x => x && typeof x === 'object').map(x => [String(key(x)), x]));
  const ml = m(L), mr = m(R), mb = m(B), out = [], seen = new Set();
  for (const k of [...ml.keys(), ...mr.keys()]) { if (seen.has(k)) continue; seen.add(k); const v = syncPick(ml.get(k), mr.get(k), mb.get(k), noBase); if (v !== undefined) out.push(v); }
  return out;
}
function syncObj(L, R, B, noBase, skip){
  const out = {}; L = L || {}; R = R && typeof R === 'object' ? R : {}; B = B || {};
  new Set([...Object.keys(L), ...Object.keys(R)]).forEach(k => { if (skip && skip.includes(k)) return; const v = syncPick(L[k], R[k], B[k], noBase); if (v !== undefined) out[k] = v; });
  return out;
}
function syncMerge(L, R, B){
  if (!R || R.v !== 1) return L;
  const nb = !B || B.v !== 1; B = nb ? {} : B;
  const log = (k, f, cap) => syncKeyed(L[k], R[k], B[k], sj, nb).sort((a, b) => (a[f] || 0) - (b[f] || 0)).slice(-cap);
  const rv = x => x && typeof x === 'object' ? x : {};
  return {v:1, state:syncObj(L.state, R.state, B.state, nb, SYNC_LOCAL), tabs:syncKeyed(L.tabs, R.tabs, B.tabs, t => t.id, nb), saves:syncKeyed(L.saves, R.saves, B.saves, s => s.id, nb),
    phrases:syncKeyed(L.phrases, R.phrases, B.phrases, f => { try { return phrKey(f); } catch (e) { return sj(f); } }, nb),
    answers:log('answers', 't', 6000), log:log('log', 'ts', 3000), time:log('time', 'ts', 500),
    review:{seeded:!!(rv(L.review).seeded || rv(R.review).seeded), items:syncObj(rv(L.review).items, rv(R.review).items, rv(B.review).items, nb)},
    kits:Array.isArray(R.kits) ? syncKeyed(L.kits, R.kits, B.kits, k => k.id, nb) : L.kits || []};      // (Drive written by a version of the app from before kits synced has no list: it says nothing about them)
}
/* put the merged data to use here, checked the same way as when the app loads */
function syncApply(M){
  const L = syncBundle(); let any = false;
  if (sj(M.state) !== sj(L.state)) {
    Object.keys(state).forEach(k => { if (!SYNC_LOCAL.includes(k) && !(k in M.state)) delete state[k]; });
    Object.keys(M.state).forEach(k => { state[k] = clone(M.state[k]); });
    Object.keys(DEF).forEach(k => { if (!(k in state)) state[k] = clone(DEF[k]); });
    normState(); phrLoad(); save(); any = true;
  }
  if (sj(M.tabs) !== sj(L.tabs)) { tabs = M.tabs.map(tbClean).filter(Boolean); storeTabs(); any = true; }
  if (sj(M.saves) !== sj(L.saves)) { saves = M.saves.filter(s => s && s.snap); storeSaves(); any = true; }
  if (sj(M.phrases) !== sj(L.phrases)) { phrFavs = M.phrases.filter(phrFavOk); storePhr(); any = true; }
  if (sj(M.answers) !== sj(L.answers)) { answers = M.answers.filter(a => a && a.t); try { localStorage.setItem(ANSKEY, JSON.stringify(answers)); } catch (e) {} any = true; }
  if (sj(M.log) !== sj(L.log)) { practiceLog = M.log.filter(e => e && e.ts); saveLog(); any = true; }
  if (sj(M.review) !== sj(L.review)) { review = {seeded:!!M.review.seeded, items:M.review.items || {}}; saveReview(); any = true; }
  if (sj(M.time) !== sj(L.time)) { timeLog = M.time.filter(x => x && x.ts); saveTimeLog(); any = true; }
  if (M.kits && sj(M.kits) !== sj(L.kits)) { kits = M.kits.filter(k => k && /^k\d{1,15}$/.test(k.id)).map(k => Object.assign({id:k.id, name:String(k.name || 'My kit').slice(0, 30)}, BUILT[k.base] ? {base:k.base} : {}));
    Object.keys(kitS).forEach(id => { if (!BUILT[id] && !kits.some(k => k.id === id)) delete kitS[id]; }); kitSave(); any = true; }
  if (any) render();
}
async function syncFetch(url, opt){
  opt = opt || {};
  const r = await fetch(url, Object.assign({}, opt, {headers:Object.assign({Authorization:'Bearer ' + SYNC.token}, opt.headers || {})}));
  if (r.status === 401 || r.status === 403 && /auth|scope|insufficient/i.test(r.statusText)) { SYNC.token = null; throw new Error('auth'); }
  if (!r.ok) throw new Error('drive ' + r.status);
  return r;
}
async function syncRun(){
  if (!SYNC.linked) return;
  if (!SYNC.token || Date.now() > SYNC.exp) { SYNC.token = null; syncUi(); return; }
  if (SYNC.busy) { SYNC.again = true; return; }
  SYNC.busy = true; SYNC.err = ''; syncUi();
  const D = 'https://www.googleapis.com/drive/v3/files', U = 'https://www.googleapis.com/upload/drive/v3/files';
  try {
    if (!SYNC.fid) { const j = await (await syncFetch(D + '?spaces=appDataFolder&fields=files(id)&q=' + encodeURIComponent(`name='${SYNC_FILE}'`))).json(); SYNC.fid = j.files && j.files[0] ? j.files[0].id : null; }
    let R = null;
    if (SYNC.fid) { const r = await syncFetch(D + '/' + SYNC.fid + '?alt=media'); try { R = await r.json(); } catch (e) { R = null; } }
    let B = null; try { B = JSON.parse(localStorage.getItem(SYNC_BASE)); } catch (e) {}
    const L = syncBundle(), M = syncMerge(L, R, B), ms = sj(M), mc = syncCanon(M);
    if (mc !== syncCanon(L)) syncApply(M);
    if (!R || mc !== syncCanon(R)) {
      if (SYNC.fid) await syncFetch(U + '/' + SYNC.fid + '?uploadType=media', {method:'PATCH', headers:{'Content-Type':'application/json'}, body:ms});
      else {
        const fd = new FormData();
        fd.append('metadata', new Blob([JSON.stringify({name:SYNC_FILE, parents:['appDataFolder']})], {type:'application/json'}));
        fd.append('file', new Blob([ms], {type:'application/json'}));
        SYNC.fid = (await (await syncFetch(U + '?uploadType=multipart&fields=id', {method:'POST', body:fd})).json()).id;
      }
    }
    try { localStorage.setItem(SYNC_BASE, ms); } catch (e) {}
    await syncKits(D, U);
    SYNC.pushed = sj(syncBundle()); SYNC.last = Date.now(); syncMetaSave();
  } catch (e) { SYNC.err = e.message === 'auth' ? '' : navigator.onLine === false ? 'offline, will sync when you are back online' : 'could not reach Google Drive, will try again'; }
  SYNC.busy = false; syncUi();
  if (SYNC.again) { SYNC.again = false; syncSoon(500); }
}
/* ---- your own kit sounds: each one a file in the same hidden folder (the audio itself; which kit and drum, and when it
   was put there, in the file's properties). Three-way like the rest, against what this device last synced (SYNC_KITS:
   sound id -> when it was saved): the newer one wins; one gone from a side where it was last synced is deleted. ---- */
const SYNC_KITS = 'fretboard-atlas-sync-kits-v1', KITF = 'fretboard-atlas-kit-';
async function syncKits(D, U){
  SYNC.kitDirty = false;
  let recs; try { recs = (await kitTx('readonly', s => s.getAll())) || []; } catch (e) { return; }      // (no database here: nothing to do)
  const loc = new Map(recs.filter(r => r && r.id && (r.data || r.blob)).map(r => [r.id, r])), rem = new Map(); let tok = '';
  do { const j = await (await syncFetch(D + '?spaces=appDataFolder&pageSize=1000&fields=nextPageToken,files(id,description,appProperties)&q=' + encodeURIComponent(`name contains '${KITF}'`) + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''))).json();
    (j.files || []).forEach(f => { const p = f.appProperties || {}; if (/^k\d{1,15}:\w{1,4}$/.test(p.sid || '')) rem.set(p.sid, {fid:f.id, at:+p.at || 1, desc:f.description}); }); tok = j.nextPageToken || ''; } while (tok);
  let base = {}; try { base = JSON.parse(localStorage.getItem(SYNC_KITS)) || {}; } catch (e) {}
  const next = {}, put = async (id, r, fid) => {
    const at = +r.at || 1, M = {appProperties:{sid:id, at:String(at)}, description:JSON.stringify({name:r.name || 'sound', credit:r.credit || null, type:r.type || ''})};
    if (!fid) Object.assign(M, {name:KITF + id.replace(':', '-'), parents:['appDataFolder']});
    const fd = new FormData(); fd.append('metadata', new Blob([JSON.stringify(M)], {type:'application/json'})); fd.append('file', r.data instanceof Blob ? r.data : new Blob([r.data || r.blob], {type:r.type || 'application/octet-stream'}));
    await syncFetch(U + (fid ? '/' + fid : '') + '?uploadType=multipart&fields=id', {method:fid ? 'PATCH' : 'POST', body:fd}); next[id] = at; };
  let here = false;
  for (const id of new Set([...loc.keys(), ...rem.keys()])) {
    const l = loc.get(id), r = rem.get(id), b = base[id], [kit, drum] = id.split(':'), la = l ? +l.at || 1 : 0;
    const known = kits.some(k => k.id === kit) && DK.some(d => d.id === drum);
    if (!known || (!l && r && b === r.at) || (l && !r && b === la)) {      // its kit is gone, or the sound was taken away on one side
      if (r) await syncFetch(D + '/' + r.fid, {method:'DELETE'});
      if (l) { try { await kitTx('readwrite', s => s.delete(id)); } catch (e) {} if (kitS[kit] && kitS[kit][drum]) { delete kitS[kit][drum]; here = true; } }
      continue; }
    if (l && (!r || la > r.at)) await put(id, l, r && r.fid);
    else if (r && (!l || r.at > la)) {      // newer in Drive: brought here, and ready to play
      const data = await (await syncFetch(D + '/' + r.fid + '?alt=media')).arrayBuffer(); let d = {}; try { d = JSON.parse(r.desc) || {}; } catch (e) {}
      const rec = {id, kit, drum, name:String(d.name || 'sound').slice(0, 40), credit:d.credit && typeof d.credit === 'object' ? d.credit : null, data, type:String(d.type || ''), size:data.byteLength, at:r.at};
      try { await kitTx('readwrite', s => s.put(rec)); } catch (e) {}
      try { (kitS[kit] = kitS[kit] || {})[drum] = Object.assign({name:rec.name}, rec.credit ? {credit:rec.credit} : {}, await kitDecode(data)); here = true; } catch (e) {}
      next[id] = r.at; }
    else next[id] = la;
  }
  try { localStorage.setItem(SYNC_KITS, JSON.stringify(next)); } catch (e) {}
  if (here && state.tab === 'tab') render();
}
/* something was saved here: send it a few seconds later (only if it really changed) */

function syncSoon(ms){
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(() => { if (!SYNC.token || Date.now() > SYNC.exp) { SYNC.token = null; syncUi(); return; } if (ms >= 1000 && !SYNC.err && !SYNC.kitDirty && sj(syncBundle()) === SYNC.pushed) return; syncRun(); }, ms);
}
function syncGis(){
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (!SYNC.gis) SYNC.gis = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = () => { SYNC.gis = null; rej(new Error('gis')); }; document.head.appendChild(s); });
  return SYNC.gis;
}
/* the sign-in popup has to open straight from a tap, so Google's script is loaded ahead of time (when Settings opens, or at start once you're signed in) */
function syncSignIn(){
  if (!(window.google && google.accounts && google.accounts.oauth2)) { toast('Loading Google sign-in…'); syncGis().then(() => toast('Ready. Tap again to sign in.')).catch(() => toast('Could not load Google sign-in. Check your connection.')); return; }
  if (!SYNC.client) SYNC.client = google.accounts.oauth2.initTokenClient({client_id:SYNC_CID, scope:'https://www.googleapis.com/auth/drive.appdata',
    callback:r => {
      if (!r || !r.access_token) { toast('Sign-in did not finish.'); syncUi(); return; }
      const first = !SYNC.linked; SYNC.token = r.access_token; SYNC.exp = Date.now() + ((+r.expires_in || 3600) - 60) * 1000; SYNC.linked = true; syncMetaSave();
      if (first) toast('Signed in. Your data now syncs with your Google Drive.');
      syncRun();
    },
    error_callback:e => { toast(e && e.type === 'popup_closed' ? 'Sign-in window closed.' : e && e.type === 'popup_failed_to_open' ? 'The sign-in window was blocked. Allow pop-ups for this site and try again.' : 'Sign-in did not finish.'); syncUi(); }});
  SYNC.client.requestAccessToken({prompt:SYNC.linked ? '' : 'consent'});
}
function syncSignOut(){
  if (SYNC.token && window.google) { try { google.accounts.oauth2.revoke(SYNC.token, () => {}); } catch (e) {} }
  clearTimeout(SYNC.timer); Object.assign(SYNC, {linked:false, token:null, exp:0, fid:null, last:0, err:'', pushed:''});
  try { localStorage.removeItem(SYNC_BASE); localStorage.removeItem(SYNC_KITS); } catch (e) {}
  syncMetaSave(); syncUi(); toast('Signed out. Everything stays on this device, and in your Drive.');
}
const syncAgo = ts => { const s = (Date.now() - ts) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(ts).toLocaleDateString(); };
function syncUi(){
  const t = $('#syncText'), b = $('#syncBtn'), o = $('#syncOut'); if (!t) return;
  const live = SYNC.token && Date.now() < SYNC.exp;
  t.textContent = !SYNC.linked ? 'Google sync: off' : SYNC.busy ? 'Google sync: syncing…' : SYNC.err ? 'Google sync: ' + SYNC.err : live ? 'Google sync: on' + (SYNC.last ? ' · synced ' + syncAgo(SYNC.last) : '') : 'Google sync: signed out. Tap Sync now to connect again';
  b.textContent = SYNC.linked ? 'Sync now' : 'Sign in with Google'; o.hidden = !SYNC.linked;
}
function syncGo(){ if (SYNC.linked && SYNC.token && Date.now() < SYNC.exp) syncRun(); else syncSignIn(); }
$('#syncBtn').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); syncGo(); });
$('#syncOut').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); syncSignOut(); });
$('#menu').addEventListener('toggle', () => { if ($('#menu').open) { syncGis().catch(() => {}); syncUi(); } });
document.addEventListener('visibilitychange', () => { if (!SYNC.linked) return; if (document.visibilityState === 'visible') { syncUi(); syncSoon(300); } else if (SYNC.token) syncSoon(0); });
addEventListener('online', () => { if (SYNC.linked) syncSoon(300); });
setInterval(() => { if (SYNC.linked && SYNC.token && document.visibilityState === 'visible') syncSoon(300); else syncUi(); }, 120000);      // see what the other devices changed
if (SYNC.linked) syncGis().catch(() => {});
syncUi();
Object.assign(window.fretboardAtlas || {}, {syncMerge, syncBundle, syncApply, syncRun, syncKits, get SYNC(){ return SYNC; }});      // for the tests
$('#setSound').addEventListener('change', e => setSound(e.target.checked));
$('#avTapBtn').addEventListener('pointerdown', avCalTap);
$('#viewBtn').addEventListener('click', () => { const on = $('.bar').classList.toggle('showview'); $('#viewBtn').setAttribute('aria-expanded', String(on)); });
$('#tipsBtn').addEventListener('click', () => { state.tips = !state.tips; renderToolbar(); save(); toast(state.tips ? 'Explanations on' : 'Explanations off'); });
$('#soundBtn').addEventListener('click', () => setSound(!state.sound));
document.addEventListener('click', e => { ['#menu', '#savesMenu'].forEach(id => { const m = $(id); if (m.open && !m.contains(e.target)) m.open = false; }); });
$('#savesMenu').addEventListener('toggle', () => { if ($('#savesMenu').open) { $('#menu').open = false; saveDelArmed = null; renderSaves(); } });
$('#menu').addEventListener('toggle', () => { if ($('#menu').open) $('#savesMenu').open = false; });
$('#savesPop').addEventListener('click', e => { const b = e.target.closest('[data-sact]'); if (b) saveAction(b.dataset.sact, +b.dataset.id); });
$('#savesPop').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'saveName') { e.preventDefault(); saveAction('save'); } });

panel.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
  if (handlePractice(b.dataset.act, b)) return;
  const act = b.dataset.act, i = +b.dataset.i, L = state.layers[i], v = b.dataset.v;
  if (Triads.handleLayer(act, b, L)) { state.tap = null; render(); return; }
  switch (act) {
    case 'sec': { const cur = (state.secOpen || {})[L.id] !== undefined ? state.secOpen[L.id] : i === 0 ? 'root' : 'type'; const keep = {}; state.layers.forEach(x => { if ((state.secOpen || {})[x.id] !== undefined) keep[x.id] = state.secOpen[x.id]; }); keep[L.id] = cur === v ? null : v; state.secOpen = keep; break; }
    case 'glearn': guideStart(L.type, L.root); return;
    case 'vis': L.visible = !L.visible; break;
    case 'del': state.layers.splice(i, 1); break;
    case 'kind':
      if (L.kind === v) return;
      L.kind = v; L.hidden = []; L.pos = null;
      if (v === 'chord') L.type = 'maj';
      if (v === 'scale') L.type = 'ionian';
      if (v === 'intervals') L.hidden = INTERVALS.filter(l => !['1','3','5','b7'].includes(l));
      if (v === 'notes' && !L.notes.length) L.notes = [L.root];
      break;
    case 'root': L.root = +v; adjustPos(L); if (i === 0) state.tap = null; break;
    case 'pos':
      if (v === 'none') L.pos = null;
      else { L.pos = {s:+b.dataset.s, f:+b.dataset.f}; setAnchor(L); }
      state.tap = null;
      if (L.pos) { const vv = voicingFor(L); if (vv && vv.shape) strumMidis(vv.shape.map(q => TUNINGS[state.tuning].midi[q.s] + q.f)); revealNeck(); }
      break;
    case 'posstep': {
      const ps = rootPositions(L); if (!ps.length) return;
      let k = L.pos ? ps.findIndex(p => p.s === L.pos.s && p.f === L.pos.f) : -1;
      // skip positions with no playable shape
      do { k += +v; } while (k >= 0 && k < ps.length && !findVoicing(L.root, L.type, ps[k].s, ps[k].f, no5Of(L)));
      if (k < 0 || k >= ps.length) return;
      L.pos = {s:ps[k].s, f:ps[k].f}; setAnchor(L); state.tap = null;
      const vv = voicingFor(L); if (vv && vv.shape) strumMidis(vv.shape.map(q => TUNINGS[state.tuning].midi[q.s] + q.f));
      break;
    }
    case 'spos':
      L.pos = v === 'none' ? null : Object.assign({s:+(b.dataset.s || 0), f:+b.dataset.f, style:(L.pos && L.pos.style) || 'box'}, b.dataset.d ? {d:+b.dataset.d} : {});
      setAnchor(L); state.tap = null; if (L.pos) revealNeck(); break;
    case 'sposstep': {
      const ps = scalePositions(L); if (!ps.length) return;
      const k = (L.pos ? ps.findIndex(p => p.f === L.pos.f && (!isArp(L) || (p.s === (L.pos.s || 0) && p.d === (L.pos.d || 1)))) : -1) + +v;
      if (k < 0 || k >= ps.length) return;
      L.pos = Object.assign({s:ps[k].s || 0, f:ps[k].f, style:(L.pos && L.pos.style) || 'box'}, ps[k].d ? {d:ps[k].d} : {}); setAnchor(L); state.tap = null; break;
    }
    case 'sstyle': if (L.pos) { L.pos = Object.assign({}, L.pos, {style:v}); setAnchor(L); } break;
    case 'spkind': PHR.kind = v === 'motif' ? 'motif' : 'hp'; PHR.old = ''; if (sp.ph) scalePlayRestart(); break;
    case 'sptech': PHR.tech = v; if (sp.ph) scalePlayRestart(); break;
    case 'sppluck': PHR.pluck = v; if (sp.ph) scalePlayRestart(); break;
    case 'spsame': PHR.same = !PHR.same; if (sp.ph) scalePlayRestart(); break;
    case 'spn': PHR.n = Math.max(1, Math.min(PHR_MAX, PHR.n + +v)); if (sp.ph) scalePlayRestart(); break;
    case 'spturn': PHR.turn = !PHR.turn; if (PHR.turn) PHR.loop = true; if (sp.ph) scalePlayRestart(); break;
    case 'spphr': {       // straight into phrases: a position in the middle of the neck
      const ps = scalePositions(L), near = ps.slice().sort((x, y) => Math.abs(x.f - 5) - Math.abs(y.f - 5))[0]; if (!near) return;
      state.folds = Object.assign({}, state.folds, {phr:true});
      L.pos = Object.assign({s:near.s || 0, f:near.f, style:'box'}, near.d ? {d:near.d} : {}); setAnchor(L); state.tap = null; break;
    }
    case 'spfav': {
      const f = L.pos && phrFavOf(L); if (!L.pos) return;
      if (f) phrFavs = phrFavs.filter(x => x !== f); else phrFavs.unshift(phrNow(L));
      storePhr(); toast(f ? 'Removed from favorites' : `Phrase ${PHR.n} is in your favorites`); break;
    }
    case 'spfavdel': phrFavs.splice(+v, 1); storePhr(); break;
    case 'spfavgo': {
      const f = phrFavs[+v]; if (!f) return; const was = sp.on && sp.ph; if (sp.on) scalePlayStop(true);
      if (f.tuning !== state.tuning) { state.tuning = f.tuning; state.layers.forEach(x => { if (x !== L) adjustPos(x); }); toast('Tuning set to ' + TUNINGS[f.tuning].name); }
      if (L.type !== f.type) L.hidden = [];
      Object.assign(L, {root:f.root, type:f.type, pos:Object.assign({}, f.pos), visible:true}); setAnchor(L); state.tap = null;
      ['tech', 'pluck', 'n', 'bpm'].forEach(k => PHR[k] = f[k]); PHR.same = f.same === true; PHR.kind = f.kind === 'motif' ? 'motif' : 'hp'; if (f.kind !== 'motif' && phrUsesTrip(f.tech) && f.per % 3 === 0) PHR.trip = f.per; else PHR.per = f.per; PHR.old = phrBase(f); PHR.oldV = f.v || 1;
      if (was) scalePlayStart(L, true); break;
    }
    case 'splay': { const ph = b.dataset.k === 'ph'; if (sp.on && sp.layerId === L.id && sp.ph === ph) scalePlayStop(); else if (L.pos) scalePlayStart(L, ph); return; }
    case 'spbpm': case 'spper': case 'sptone': case 'sploop': case 'spmetro': {
      const ph = b.dataset.k === 'ph', c = ph ? PHR : state.playCfg;
      if (act === 'spbpm') c.bpm = Math.max(30, Math.min(300, c.bpm + +v));
      else if (act === 'spper') { if (ph) PHR.old = ''; if (ph && phrTrip()) PHR.trip = +v === 6 ? 6 : 3; else c.per = +v; }
      else if (act === 'sptone') c.tone = v;
      else if (act === 'spmetro') c.bpm = Math.max(30, Math.min(300, state.metro.bpm));
      else c.loop = !c.loop;       // switched off mid-run: finishes this pass
      if (ph && (act === 'spbpm' || act === 'spmetro')) phrFavTempo(L);
      if (act !== 'sploop' && sp.on && sp.ph === ph) scalePlayRestart(); break;
    }
    case 'spdir': state.playCfg.dir = v; if (!sp.ph) scalePlayRestart(); break;    case 'vplay': { const vv = voicingFor(L); if (vv && vv.shape) strumMidis(vv.shape.map(q => TUNINGS[state.tuning].midi[q.s] + q.f), .035, true); return; }
    case 'vpin': {
      const vv = voicingFor(L); if (!vv || !vv.shape) return;
      if (addPin({root:L.root, type:L.type, name:chordName(L.root, L.type), shape:vv.shape.map(q => ({s:q.s, f:q.f})), tuning:state.tuning}))
        toast(`Pinned ${chordName(L.root, L.type)} (${tabText(vv.shape)})`);
      break;
    }
    case 'fitchord': {
      const r = +b.dataset.r, t = b.dataset.t, no5 = !!b.dataset.no5, base = 48 + mod(r);
      strumMidis(CHORDS[t].labels.filter(l => !(no5 && l === '5')).map(l => base + lab(l).semi), .035, true);
      const ovs = state.layers.filter(x => x.fit === L.id), hidden = no5 ? ['5'] : [];
      const same = ovs.find(x => x.kind === 'chord' && x.root === r && x.type === t && (x.hidden || []).includes('5') === no5);
      if (same) { state.layers.splice(state.layers.indexOf(same), 1); break; }   // tapped again: take it off
      const ov = state.fitMulti ? null : ovs[0];
      if (ov && ovs.length > 1) state.layers = state.layers.filter(x => x.fit !== L.id || x === ov);
      if (ov) Object.assign(ov, {kind:'chord', root:r, type:t, hidden, visible:true, pos:null});
      else if (state.layers.length < 4) state.layers.push({id:state.nextId++, kind:'chord', root:r, type:t, hidden, notes:[], visible:true, color:nextColor(), fit:L.id});
      else { toast('Four layers already. Remove an overlay to see chords on the neck.'); return; }
      render(); revealNeck(); return;
    }
    case 'overscale': {
      const r = +b.dataset.r, t = b.dataset.t, ovs = state.layers.filter(x => x.kind === 'scale' && x.fit === L.id), same = ovs.find(x => x.root === r && x.type === t);
      if (same) { state.layers.splice(state.layers.indexOf(same), 1); break; }
      if (ovs[0]) Object.assign(ovs[0], {root:r, type:t, hidden:[], visible:true, pos:null});
      else if (state.layers.length < 4) state.layers.push({id:state.nextId++, kind:'scale', root:r, type:t, hidden:[], notes:[], visible:true, color:nextColor(), fit:L.id});
      else { toast('Four layers already. Remove an overlay to see a scale on the neck.'); return; }
      // the chord, then the scale over it
      preview(() => { strumMidis(chordMidis(L.root, L.type), .035, true);
        let m0 = 60 + L.root + mod(r - L.root); SCALES[t].labels.concat('8').forEach((l, k) => pluck(m0 + (l === '8' ? 12 : semi(l)), .6 + k * .17, true)); });
      break;
    }
    case 'overclear': state.layers = state.layers.filter(x => !(x.kind === 'scale' && x.fit === L.id)); break;
    case 'overmain': {
      const ov = state.layers.find(x => x.kind === 'scale' && x.fit === L.id); if (!ov) return;
      delete ov.fit; L.fit = ov.id; state.layers = [ov].concat(state.layers.filter(x => x !== ov)); state.tap = null;
      toast(`${scaleTitle(ov.root, ov.type).replace(/<[^>]+>/g, '')} is the main layer now. Pick a position to play it.`); break;
    }
    case 'fitclear': state.layers = state.layers.filter(x => x.fit !== L.id); break;
    case 'fitmulti': state.fitMulti = !!v; break;
    case 'fitall': state.fitAll = !state.fitAll; break;
    case 'ctype': L.type = v; L.hidden = []; break;
    case 'modeby': state.modeRel = !!v; break;
    case 'stype': if (b.dataset.r && L.root !== +b.dataset.r) { L.root = +b.dataset.r; if (i === 0) state.tap = null; } L.type = v; L.hidden = []; if (v === 'chromatic') L.pos = null; else adjustPos(L);
      state.scRecent = [v].concat((state.scRecent || []).filter(x => x !== v && SCALES[x])).slice(0, 8); break;
    case 'scfam': state.scFam = v; break;
    case 'note': { const pc = +v, k = L.notes.indexOf(pc); if (k >= 0) L.notes.splice(k, 1); else L.notes.push(pc); break; }
    case 'flt': { const k = L.hidden.indexOf(v); if (k >= 0) L.hidden.splice(k, 1); else L.hidden.push(v); break; }
    case 'fall': L.hidden = []; break;
    case 'froot': L.hidden = layerLabels(L).filter(l => l !== '1'); break;
    case 'add':
      if (state.layers.length >= 4) return;
      state.layers.push({id:state.nextId++, kind:'scale', root:state.layers[0].root, type:'ionian', hidden:[], notes:[], visible:true, color:nextColor()});
      render(); showNewCard(); return;
    case 'addchord': {
      if (state.layers.length >= 4) return;
      // starts a 4th above the last chord, so it doesn't land on top of it; a chord with a position brings its neighbor close by
      const last = [...state.layers].reverse().find(x => x.kind === 'chord' && x.visible);
      const N = {id:state.nextId++, kind:'chord', root:mod((last || state.layers[0]).root + (last ? 5 : 0)), type:last ? last.type : 'maj', hidden:[], notes:[], visible:true, color:nextColor()};
      if (last && last.pos) { N.pos = Object.assign({}, last.pos); N.anchor = last.anchor; adjustPos(N); }
      state.layers.push(N);
      render(); showNewCard(); toast(`Added ${chordName(N.root, N.type)}. Pick its root and type here.`); return;
    }
    case 'example':
      state.layers = [
        {id:state.nextId++, kind:'scale', root:7, type:'ionian', hidden:['1','2','4','6','7'], notes:[], visible:true, color:0},
        {id:state.nextId++, kind:'intervals', root:9, type:'', hidden:INTERVALS.filter(l => l !== '1' && l !== 'b7'), notes:[], visible:true, color:1}
      ];
      state.tap = null; render(); revealNeck(); return;
    case 'pickex':
      state.picks = [{s:1, f:3}, {s:2, f:2}, {s:3, f:0}, {s:4, f:0}, {s:5, f:0}]; state.readName = null;
      if (state.tuning !== 'std') state.tuning = 'std';
      break;
    case 'clear': state.picks = []; state.readName = null; break;
    case 'read': { const r = readings(state.picks).exact[+b.dataset.n]; if (r) state.readName = r.name; break; }
    case 'strum': { const tun = TUNINGS[state.tuning].midi; strumMidis(state.picks.map(p => tun[p.s] + p.f), .035, true); return; }
    case 'pick2layer': {
      if (state.layers.length >= 4) return;
      const tun = TUNINGS[state.tuning].midi;
      const notes = [...new Set(state.picks.map(p => mod(tun[p.s] + p.f)))];
      state.layers.push({id:state.nextId++, kind:'notes', root:notes[0] || 0, type:'', hidden:[], notes, visible:true, color:nextColor()});
      state.tab = 'layers'; break;
    }
    case 'cand': loadMain('chord', +b.dataset.r, b.dataset.t); return;
    case 'ck': state.circle.i = +b.dataset.k; state.circle.minor = b.dataset.m === '1'; break;
    case 'c7': state.circle.sevenths = v === '1'; break;
    case 'ccolor': state.circle.color = v === '1'; break;
    case 'cspice': state.circle.spice = v; break;
    case 'croll': state.circle.roll = rollProgression(state.circle.minor, state.circle.spice || 'color', state.circle.sevenths); {
      render();
      const p = PROG_LIST[state.circle.minor ? 'minor' : 'major'].length;
      progCache[p] && chordSeq(progCache[p].map(ch => chordMidis(ch.root, ch.type)));   // hear it right away
      return; }
    case 'cchord':
      strumMidis(chordMidis(+b.dataset.r, b.dataset.t));
      if (state.circle.pin) { if (pinFromChord(+b.dataset.r, b.dataset.t)) toast(`Pinned ${chordName(+b.dataset.r, b.dataset.t)}`); break; }
      loadMain('chord', +b.dataset.r, b.dataset.t); return;
    case 'cpin': state.circle.pin = v === '1'; break;
    case 'carea': {
      const M = state.layers[0];
      if (v === 'whole') { M.pos = null; M.anchor = null; break; }
      M.anchor = +v;
      // a placeholder position lets the next chord or scale snap to this area
      if (!M.pos) M.pos = M.kind === 'scale' ? {s:0, f:0, style:'box'} : {s:0, f:0};
      if (M.kind === 'chord' || M.kind === 'scale') adjustPos(M);
      break;
    }
    case 'pinprog': {
      const chords = progCache[+b.dataset.p]; let n = 0;
      for (const c of chords) { if (!pinFromChord(c.root, c.type)) break; n++; }
      if (n) toast(`Pinned ${chords.slice(0, n).map(c => pn(c.name) + CHORDS[c.type].sym).join(' – ')}`);
      break;
    }
    case 'pinlayer': if (L.kind === 'chord' && L.pos && (voicingFor(L) || {}).shape) { if (addPin({root:L.root, type:L.type, name:chordName(L.root, L.type), shape:voicingFor(L).shape.map(q => ({s:q.s, f:q.f})), tuning:state.tuning})) toast(`Pinned ${chordName(L.root, L.type)} (${tabText(voicingFor(L).shape)})`); }
      else if (pinFromChord(L.root, L.type)) toast(`Pinned ${chordName(L.root, L.type)}`); break;
    case 'pinshape': if (pinFromPicks()) toast(`Pinned ${state.pins[state.pins.length - 1].name}`); break;
    case 'pinex': [[7,'maj'],[2,'maj'],[4,'min'],[0,'maj']].forEach(([r, t]) => pinFromChord(r, t)); break;
    case 'laneadd': { const r = +b.dataset.r, t = b.dataset.t, hit = findChords(state.laneQ).find(c => c.root === r && c.type === t); if (laneAdd([hit || {root:r, type:t, name:chordName(r, t)}])) strumMidis(chordMidis(r, t), .035, true); break; }
    case 'lanedel': state.lane.splice(+b.dataset.k, 1); if (!state.lane.length && loop.on && state.backing.source === 'lane') loopStop(); else refreshLoop(); break;
    case 'laneview': state.laneView = v; break;
    case 'lanebars': { const it = state.lane[+b.dataset.k]; if (it) { it.bars = it.bars === 1 || it.bars == null ? 2 : it.bars === 2 ? 0.5 : 1; refreshLoop(); } break; }
    case 'laneshow': { const it = state.lane[+b.dataset.k]; if (it) { cpAt = +b.dataset.k; strumMidis(it.shape && (it.tuning || 'std') === state.tuning ? it.shape.map(q => TUNINGS[state.tuning].midi[q.s] + q.f) : chordMidis(it.root, it.type), .035, true); loadMain('chord', it.root, it.type, state.compose.view === 'next'); } return; }
    case 'laneplay':
      if (loop.on && state.backing.source === 'lane') loopStop();
      else { if (loop.on) loopStop(); state.backing.source = 'lane'; loopStart(); }
      return;
    case 'laneclear':
      if (!laneClearArmed) { laneClearArmed = true; setTimeout(() => { laneClearArmed = false; if (state.tab === 'pins') render(); }, 3000); break; }
      laneClearArmed = false; state.lane = []; if (loop.on && state.backing.source === 'lane') loopStop(); break;
    case 'pinlane1': { const p = state.pins.find(z => z.id === +b.dataset.id); if (p && laneAdd([pinToLane(p)])) toast(`Added ${p.name} to the Looper`); break; }
    case 'pinlane': { const n = laneAdd(state.pins.filter(p => p.type).map(pinToLane)); if (n) toast(`Added ${n} chord${n > 1 ? 's' : ''} to the Looper`); break; }
    case 'proglane': { const ch = progCache[+b.dataset.p] || [], n = laneAdd(ch.map(c => ({root:c.root, type:c.type, name:pn(c.name) + CHORDS[c.type].sym}))); if (n) toast(`Added ${ch.slice(0, n).map(c => pn(c.name) + CHORDS[c.type].sym).join(' – ')} to the Looper (Pinboard tab)`); break; }
    case 'pinshow': { const p = state.pins.find(z => z.id === +b.dataset.id); if (p) { strumMidis(pinMidis(p)); showPin(p); } return; }
    case 'pinvoice': {
      const p = state.pins.find(z => z.id === +b.dataset.id); if (!p) return;
      const vs = pinVoicings(p), v = vs[vs.indexOf(pinVoicing(p, vs)) + +b.dataset.v]; if (!v) return;
      p.pos = {s:v.s, f:v.f}; strumMidis(pinMidis(p)); refreshLoop();
      const M = state.layers[0];      // already on the neck: the neck follows
      if (state.pinView === p.id && M && M.kind === 'chord' && M.root === p.root && M.type === p.type && !v.no5) { M.pos = {s:v.s, f:v.f}; setAnchor(M); }
      break;
    }
    case 'pinplay': { const p = state.pins.find(z => z.id === +b.dataset.id); if (p) strumMidis(pinMidis(p), .035, true); return; }
    case 'pinplayall': chordSeq(state.pins.map(pinMidis)); return;
    case 'pinmove': {
      const k = state.pins.findIndex(z => z.id === +b.dataset.id), to = k + +v;
      if (k < 0 || to < 0 || to >= state.pins.length) return;
      const [p] = state.pins.splice(k, 1); state.pins.splice(to, 0, p); break;
    }
    case 'pindel': {
      state.pins = state.pins.filter(z => z.id !== +b.dataset.id);
      if (state.pinView === +b.dataset.id) state.pinView = null;
      if (Array.isArray(state.compare)) { state.compare = state.compare.filter(id => id !== +b.dataset.id); if (!state.compare.length) state.compare = null; }
      break;
    }
    case 'pinclear':
      if (!clearArmed) { clearArmed = true; clearTimeout(clearTimer); clearTimer = setTimeout(() => { clearArmed = false; if (state.tab === 'pins') render(); }, 3000); break; }
      clearArmed = false; state.pins = []; state.pinView = null; state.compare = null; break;
    case 'pincompare': {
      const sel = state.pins.filter(p => p.sel && p.type).slice(0, 4);
      if (!sel.length) return;
      state.compare = sel.map(p => p.id); state.pinView = null; state.tap = null;
      render(); revealNeck(); return;
    }
    case 'pinuncompare': state.compare = null; break;
    case 'cscale': loadMain('scale', +b.dataset.r, b.dataset.t); return;
    case 'prog': chordSeq(progCache[+b.dataset.p].map(c => chordMidis(c.root, c.type))); return;
    default: return;
  }
  render();
});
panel.addEventListener('change', e => {
  const el = e.target, act = el.dataset.act; if (!act) return;
  if (act === 'mshow') { Mastery.handle(act, el); return; }
  const L = state.layers[+el.dataset.i];
  if (act === 'ctype-sel') { L.type = el.value; L.hidden = []; }
  else if (act === 'stype-sel') { if (!el.value) return; L.type = el.value; L.hidden = []; if (L.type === 'chromatic') L.pos = null; else adjustPos(L); }
  else if (act === 'pinsel') {
    const p = state.pins.find(z => z.id === +el.dataset.id); if (!p) return;
    if (el.checked && state.pins.filter(z => z.sel).length >= 4) { el.checked = false; toast('You can compare up to four chords at once.'); return; }
    p.sel = el.checked;
    // while comparing, the ticks drive the comparison directly
    if (Array.isArray(state.compare)) {
      const ids = state.pins.filter(z => z.sel && z.type).slice(0, 4).map(z => z.id);
      state.compare = ids.length ? ids : null;
    }
  }
  else if (act === 'maccent') state.metro.accent = el.checked;
  else if (act === 'bkey') { state.backing.key = +el.value; refreshLoop(); }
  else if (act === 'bprog') { state.backing.prog = +el.value; refreshLoop(); }
  else if (act === 'cpkey') state.compose.key = el.value;
  else if (act === 'tkmix') state.tkCfg.mix = el.checked;
  else if (act === 'bdrums') state.backing.drums = el.checked;
  else if (act === 'bclick') state.backing.click = el.checked;
  else if (act === 'bfollow') state.backing.follow = el.checked;
  else if (act === 'bvol' || act === 'dvol') return;
  else if (act === 'mgap') state.metro.gap.on = el.checked;
  else if (act === 'mladder') {
    state.metro.ladder.on = el.checked;
    // switched on mid-run: climb from the current tempo, counting bars from now
    if (metro.on) { metro.ladderStart = el.checked ? state.metro.bpm : null; metro.ladderBar0 = Math.ceil(metro.tick / (state.metro.sub * state.metro.beats)); }
  }
  else if (act === 'lauto') state.lesson.auto = el.checked;
  else if (act === 'mrange' || act === 'mvol') return;
  else if (act === 'ops') state.onePerString = el.checked;
  else if (act === 'echo') state.echoes = el.checked;
  else return;
  render();
});

render();
openLinkedSetup();
refreshMicPerm();
