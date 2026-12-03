/* Fretboard Atlas · Track groups: one fader for all the drums, or all the guitars. A group has a name, a volume (it
   scales its tracks' own), mute and solo; a track is in one group at most. In the Mixer: ＋ Group, then tap the tracks
   that belong to it.
   Saved: T.groups [{id, name, vol?, mute?, solo?}], a track's group in tr.grp (the tab's guitar: T.ggrp).
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const Groups = (() => {

const MAX = 8;
const groupOf = (T, L) => L && L.grp ? (T.groups || []).find(g => g.id === L.grp) || null : null;
const vol = (T, L) => { const g = groupOf(T, L); return g && g.vol != null ? g.vol : 1; };
function html(T){
  const gs = T.groups || [], lanes = tbOrder(T, tbLanes(T));
  const rows = gs.map(g => `<div class="grprow"><div class="row nw mixrow"><input class="task-in grpname" type="text" maxlength="20" data-grp="${g.id}" aria-label="Group name" value="${esc(g.name)}">
      <button type="button" class="ib${g.mute ? ' sel' : ''}" data-act="tbgrpmute" data-v="${g.id}" aria-pressed="${!!g.mute}" aria-label="Mute the ${esc(g.name)} group">M</button><button type="button" class="ib${g.solo ? ' sel' : ''}" data-act="tbgrpsolo" data-v="${g.id}" aria-pressed="${!!g.solo}" aria-label="Solo the ${esc(g.name)} group">S</button>
      <label class="mixs"><small>Vol</small><input type="range" min="0" max="150" step="1" value="${Math.round((g.vol == null ? 1 : g.vol) * 100)}" data-gvol="${g.id}" aria-label="${esc(g.name)} group volume"></label>
      <button type="button" class="ib" data-act="tbgrpdel" data-v="${g.id}" aria-label="Take the ${esc(g.name)} group away (its tracks stay)">✕</button></div>
    <div class="row grpmem"><small class="info">In it:</small>${lanes.map(L => `<button type="button" class="chip${L.grp === g.id ? ' sel' : ''}" data-act="tbgrpin" data-v="${g.id}" data-e="${L.id}" aria-pressed="${L.grp === g.id}">${esc(L.name)}</button>`).join('')}</div></div>`).join('');
  return `<div class="grpbox"><span class="rl">Groups · one fader for several tracks</span>${rows}${gs.length < MAX ? '<div class="row"><button type="button" class="chip" data-act="tbgrpnew">＋ Group</button></div>' : ''}</div>`;
}
/* the group a track is in: tracks by id (0, the tab's own guitar) */
function setTrack(X, id, gid){
  if (!id) { if (gid) X.ggrp = gid; else delete X.ggrp; return; }
  const tr = (X.tracks || []).find(x => x.id === id); if (!tr) return; if (gid) tr.grp = gid; else delete tr.grp;
}
function act(act, v, b){
  const T = tbTab(); if (!T) return;
  if (act === 'tbgrpnew') { const ids = (T.groups || []).map(g => g.id); let id = 1; while (ids.includes(id)) id++;
    const drums = tbLanes(T).filter(L => L.kind === 'drums' && !L.grp).length > 1, gtrs = tbLanes(T).filter(L => (L.kind === 'gtr' || L.kind === 'audio') && !L.grp).length > 1;
    tbEditTab(X => { X.groups = (X.groups || []).concat([{id, name:drums ? 'Drums' : gtrs ? 'Guitars' : 'Group ' + id}]); }); return; }
  const g = (T.groups || []).find(x => x.id === +v); if (!g) return;
  if (act === 'tbgrpdel') { tbEditTab(X => { X.groups = X.groups.filter(x => x.id !== g.id); if (!X.groups.length) delete X.groups; tbLanes(X).forEach(L => { if (L.grp === g.id) setTrack(X, L.id, 0); }); }); return; }
  if (act === 'tbgrpmute' || act === 'tbgrpsolo') { const k = act === 'tbgrpmute' ? 'mute' : 'solo'; tbEditTab(() => { if (g[k]) delete g[k]; else g[k] = true; }); if (tbp.on && !tbp.rec) tbStart(0); return; }
  if (act === 'tbgrpin') { const id = +b.dataset.e, L = tbLanes(T).find(x => x.id === id); if (!L) return; tbEditTab(X => setTrack(X, id, L.grp === g.id ? 0 : g.id)); tbMixLive(); }
}
document.addEventListener('input', e => { const el = e.target; if (!el.dataset || el.dataset.gvol == null) return; const T = tbTab(), g = T && (T.groups || []).find(x => x.id === +el.dataset.gvol); if (!g) return; const v = +el.value / 100; if (v === 1) delete g.vol; else g.vol = v; tbMixLive(); storeTabs(); });
document.addEventListener('dblclick', e => { const el = e.target; if (!el.dataset || el.dataset.gvol == null) return; el.value = 100; el.dispatchEvent(new Event('input', {bubbles:true})); });
document.addEventListener('change', e => { const el = e.target; if (!el.classList || !el.classList.contains('grpname')) return; const T = tbTab(), g = T && (T.groups || []).find(x => x.id === +el.dataset.grp); if (!g) return; g.name = el.value.trim().slice(0, 20) || g.name; storeTabs(); render(); });
return {MAX, of:groupOf, vol, html, setTrack, act};
})();
if (window.fretboardAtlas) window.fretboardAtlas.groups = Groups;
