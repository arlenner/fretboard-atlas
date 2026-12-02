/* Fretboard Atlas · Audio files onto audio tracks: a loop, a reference track or a bounce from elsewhere is kept in this
   browser like a recording (it's in Takes too) and goes in as a clip. Pick files, or drop them anywhere in the studio:
   on an audio track's strip in the tracklist, at that point; on another track's strip, a new audio track there.
   Several files go one after another.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const AIMP_EXT = /\.(wav|wave|mp3|m4a|mp4|aac|ogg|oga|opus|flac|aif|aiff|aifc|caf|webm)$/i, AIMP_MAX = 400 * 1024 * 1024;
const aimpOk = f => !!f && (/^audio\//.test(f.type || '') || AIMP_EXT.test(f.name || ''));
const aimpName = f => (f.name || 'Audio').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 40) || 'Audio';
let aimpBusy = false;
/* where: {id: a track, at: a tick} (both optional) */
async function audImport(files, where){
  const T = tbTab(); if (!T || aimpBusy) return;
  const all = [...(files || [])], list = all.filter(aimpOk); where = where || {};
  if (!list.length) { toast(all.length ? 'Those aren’t audio files this can read (WAV, AIFF, MP3, M4A, FLAC, OGG).' : 'No file there.'); return; }
  const cur = tbTrack(T), audioOf = id => (T.tracks || []).find(x => x.id === id && x.kind === 'audio') || null;
  let tr = where.id != null ? audioOf(where.id) : cur && cur.kind === 'audio' ? cur : audioOf(armOf(T));
  if (!tr && (T.tracks || []).length >= TB_MAXTR) { toast(`There are ${TB_MAXTR} tracks already: open an audio track, then import onto it.`); return; }
  const at0 = where.at != null ? where.at : tr && tr === cur ? tba.at || 0 : Math.round(tbPosTick() / TQ) * TQ;
  aimpBusy = true; toast(list.length > 1 ? `Reading ${list.length} files…` : `Reading ${list[0].name}…`);
  const got = [], bad = [];
  try {
    for (const f of list) {
      if (f.size > AIMP_MAX) { bad.push(f.name + ' (too big)'); continue; }
      let id = Date.now(); while (takes.some(t => t.id === id) || tbAudC[id]) id++;
      await tbAudLoad(id, f);      // decodes it, and keeps its waveform
      const A = tbAudC[id]; if (!A || !A.buf) { delete tbAudC[id]; bad.push(f.name); continue; }
      if (!takes.length) storeKeep(false);      // the first: ask the browser to keep them
      const meta = {id, ts:Date.now(), ms:Math.round(A.buf.duration * 1000), song:aimpName(f), bpm:null, star:false, size:f.size, mime:f.type || 'audio/wav', src:'file'};
      try { await takeTx((m, b) => { m.put(meta); b.put(f, id); }, 'readwrite'); } catch (e) { meta.mem = f; }
      takes.push(meta); got.push({meta, dur:A.buf.duration, bpm:+((f.name || '').match(/(\d{2,3})\s*bpm/i) || [])[1] || 0});
    }
  } finally { aimpBusy = false; }
  if (!got.length) { toast(`This browser can’t read ${bad.length > 1 ? 'those files' : bad[0] || 'that file'}.`); return; }
  // in one undo step: a new audio track if it needs one, then the clips, one after another
  const spt = 60 / T.bpm / TQ, ids = []; let t = Math.max(0, at0);
  tbEditTab(X => {
    if (!tr) { let tid = Date.now(); while ((X.tracks || []).some(x => x.id === tid)) tid++; tr = {id:tid, kind:'audio', name:got[0].meta.song.slice(0, 24), clips:[], cols:[]}; X.tracks = (X.tracks || []).concat([tr]); }
    got.forEach(g => { let cid = Date.now(); while ((tr.clips || []).some(c => c.id === cid) || ids.includes(cid)) cid++; ids.push(cid);
      tr.clips = (tr.clips || []).concat([{id:cid, take:g.meta.id, at:t, off:0, name:g.meta.song}]); t = Math.ceil((t + g.dur / spt) / TQ) * TQ; });
  });
  tbGoTrack(tr.id); tba.at = Math.max(0, at0); tba.clip = ids[ids.length - 1];
  const tempo = got.find(g => g.bpm && Math.abs(g.bpm - T.bpm) > 0.5);
  toast(`${got.length > 1 ? got.length + ' files' : got[0].meta.song} on ${tr.name}, from bar ${arrPos(at0)}${bad.length ? `. Couldn’t read ${bad.join(', ')}` : ''}${tempo ? `. Its name says ${tempo.bpm} bpm and the song is at ${T.bpm}: set the song to ${tempo.bpm} to keep it in time` : ''}.`);
  render();
}
/* the button (a file picker) */
const aimpBtn = (cls, label) => `<label class="${cls || 'chip'} aimp" title="Put a WAV, AIFF, MP3, M4A, FLAC or OGG file on an audio track, at the cursor (or drop files on the studio)">${label || '＋ Audio file'}<input type="file" data-aimp multiple accept="audio/*,.wav,.wave,.mp3,.m4a,.aac,.ogg,.opus,.flac,.aif,.aiff,.caf" hidden></label>`;
document.addEventListener('change', e => { const el = e.target; if (el && el.dataset && el.dataset.aimp !== undefined && el.files && el.files.length) { const fs = [...el.files]; el.value = ''; audImport(fs); } });
/* dropping files on the studio (the drum kit's own drop targets come first) */
const aimpHere = e => state.tab === 'tab' && !!tbTab() && kitHasFile(e) && kitDropAt(e) < 0 && !(e.target.closest && e.target.closest('#projIn'));
function aimpWhere(e){
  const body = e.target.closest && e.target.closest('[data-tlbody]'); if (!body) return {};
  const T = tbTab(), id = +body.dataset.tlbody, r = body.getBoundingClientRect(), at = Math.max(0, Math.round((e.clientX - r.left) / TL_PX / TQ) * TQ);
  return (T.tracks || []).some(x => x.id === id && x.kind === 'audio') ? {id, at} : {at, id:-1};      // -1: not an audio track, so a new one
}
document.addEventListener('dragover', e => {
  if (!aimpHere(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  const lane = e.target.closest && e.target.closest('.tlane'); document.querySelectorAll('.aimpdrop').forEach(x => { if (x !== lane) x.classList.remove('aimpdrop'); });
  if (lane) lane.classList.add('aimpdrop'); document.body.classList.add('aimpdrag');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) { document.body.classList.remove('aimpdrag'); document.querySelectorAll('.aimpdrop').forEach(x => x.classList.remove('aimpdrop')); } });
document.addEventListener('drop', e => {
  document.body.classList.remove('aimpdrag'); document.querySelectorAll('.aimpdrop').forEach(x => x.classList.remove('aimpdrop'));
  if (!aimpHere(e)) return; e.preventDefault();
  const fs = [...(e.dataTransfer.files || [])], proj = fs.find(f => /\.fatlas$/i.test(f.name));
  if (proj) { projImport(proj); return; }      // a project file: opened, not put on a track
  audImport(fs, aimpWhere(e));
});
if (window.fretboardAtlas) window.fretboardAtlas.aimp = {audImport, aimpOk};
