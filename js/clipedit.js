/* Fretboard Atlas · Editing clips: split one in two, repeat it, fade an audio clip in and out, copy an audio clip, and
   (in the tracklist) trim a clip by its edges. Splitting a take that has others in its stack splits them all at the same
   point, so each part can have its own take: comping.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

/* ---- a note clip in two, at a column (t: ticks into the clip, on a column's start) ---- */
function splitNoteClip(kind, c, t, id2){
  const one = Object.assign({}, c), two = Object.assign({}, c, {id:id2, at:(c.at || 0) + t}); delete one.seq; delete two.seq; delete two.name;
  if (c.len > 0) { one.len = t; two.len = c.len - t; } else { delete one.len; delete two.len; }
  if (kind === 'keys') { one.notes = []; two.notes = []; (c.notes || []).forEach(n => { if (n[0] < t) one.notes.push(n[0] + n[1] > t ? [n[0], t - n[0], n[2], n[3]] : n.slice()); else two.notes.push([n[0] - t, n[1], n[2], n[3]]); }); }
  else { one.cols = []; two.cols = []; let x = 0; (c.cols || []).forEach(col => { (x < t ? one.cols : two.cols).push(JSON.parse(JSON.stringify(col))); x += col.d; }); }
  return [one, two];
}
/* the tick of the editor's cursor in the clip being written (a column's start) */
const splitAt = A => A.kind === 'keys' ? Math.round((kst.at || 0) / 6) * 6 : (tbStarts(A)[Math.min(tbc.c, A.cols.length)] || 0);
function clipSplit(){
  const T = tbTab(), A = tbDoc(); if (!T || !A) return;
  if (A.kind === 'audio') return audSplit(T, A);
  const tr = tbTrack(T), id = tr ? tr.id : 0, kind = tr ? tr.kind : 'gtr', c = tbClipCur(T, id); if (!c) return;
  if (tbRepOfC(c) > 1) { toast('Set it to play once (Repeat ×1) to split it.'); return; }
  const t = splitAt(A), len = tbClipRaw(kind, c);
  if (t <= 0 || t >= (c.len > 0 ? c.len : len)) { toast('Put the cursor inside the clip, where it should be cut.'); return; }
  const cs = tbClipsOf(T, id), id2 = cs.reduce((m, x) => Math.max(m, x.id), 0) + 1, wasSteps = !!c.seq;
  tbEditTab(X => { const L = tbClipsOf(X, id), k = L.findIndex(x => x.id === c.id); if (k < 0) return; const [a, b] = splitNoteClip(kind, L[k], t, id2); L.splice(k, 1, a, b); });
  tbClipSel[T.id + ':' + id] = id2; tbNoPick = false; tbVw = null; tbc = {c:0, s:kind === 'drums' ? 1 : 5}; kst.at = 0;
  toast(`Split: the second part starts on bar ${Math.floor(((c.at || 0) + t) / (tbBar(T))) + 1}${wasSteps ? ' (both are tab now, not steps)' : ''}.`);
}
/* an audio clip in two, at the audio cursor; with others in its stack, all of them, so each part can have its own take */
function audSplit(T, A){
  const tr = A.track, c = tbClipOf(A, tba.clip), X = tbTab(); if (!c) { toast('Pick a take first.'); return; }
  if (tbRepOfC(c) > 1) { toast('Set it to play once (Repeat ×1) to split it.'); return; }
  const d = tbClipDur(c), t = tba.at; if (!d || t <= c.at || t >= Tempo.after(X, c.at, d)) { toast('Put the cursor inside the take, where it should be cut.'); return; }
  const cut = Tempo.sec(X, t) - Tempo.sec(X, c.at), s2 = Date.now(), group = c.stack ? (tr.clips || []).filter(x => x.stack === c.stack && x.at === c.at) : [c];
  let first = null;
  tbEditTab(() => { group.forEach((x, i) => { const dx = tbClipDur(x) || d, two = Object.assign({}, x, {id:s2 + i, at:t, off:x.off + cut, len:dx - cut}); delete two.fi; x.len = cut; delete x.fo;
      if (x.stack) two.stack = s2 + 1000; tr.clips.push(two); if (x === c) first = two; }); });
  tba.clip = first ? first.id : tba.clip;
  toast(group.length > 1 ? `Split, with its ${group.length - 1} other take${group.length > 2 ? 's' : ''}: each part can have its own (Takes here).` : 'Split.');
}
/* ---- repeat: a clip plays N times. A note clip that has no length of its own gets one in whole bars, so repeats keep time ---- */
function clipRepeat(dv){
  const T = tbTab(), A = tbDoc(); if (!T || !A) return;
  if (A.kind === 'audio') { const c = tbClipOf(A, tba.clip); if (!c) return; tbEditTab(() => { const r = Math.max(1, Math.min(64, tbRepOfC(c) + dv)); if (r > 1) c.rep = r; else delete c.rep; }); return; }
  const tr = tbTrack(T), id = tr ? tr.id : 0, kind = tr ? tr.kind : 'gtr', c = tbClipCur(T, id), bt = tbBar(T); if (!c) return;
  tbEditTab(() => { const r = Math.max(1, Math.min(64, tbRepOfC(c) + dv)); if (r > 1) { c.rep = r; if (!(c.len > 0)) c.len = Math.max(1, Math.ceil(tbClipRaw(kind, c) / bt)) * bt; } else delete c.rep; });
}
/* ---- an audio clip's fades (seconds), and a copy of it right after it ---- */
function clipFade(which, dv){
  const A = tbDoc(), c = A && A.kind === 'audio' && tbClipOf(A, tba.clip); if (!c) return; const d = tbClipDur(c) || 0;
  tbEditTab(() => { const v = Math.round(Math.max(0, Math.min(d / 2, (c[which] || 0) + dv)) * 100) / 100; if (v > 0) c[which] = v; else delete c[which]; });
}
function audCopy(){
  const T = tbTab(), A = tbDoc(), c = A && A.kind === 'audio' && tbClipOf(A, tba.clip); if (!c) return; const d = tbClipDur(c) || 0;
  const at = Math.ceil(Tempo.after(T, c.at, d * tbRepOfC(c)) / TQ) * TQ, two = Object.assign({}, JSON.parse(JSON.stringify(c)), {id:Date.now(), at}); delete two.stack; delete two.alt;
  tbEditTab(() => { A.track.clips.push(two); }); tba.clip = two.id; toast('Copied to bar ' + (Math.floor(at / (tbBar(T))) + 1));
}
/* the audio clip's controls (split, copy, repeat, fades) */
function audClipTools(T, c){
  const fmt2 = v => (v || 0).toFixed(2) + ' s';
  return `<div class="row tbclipsel"><button type="button" class="btn" data-act="tbcsplit" title="Cut it in two at the cursor">✂ Split</button><button type="button" class="btn" data-act="tbacopy" title="A copy, right after it">⧉ Copy</button>
    <span class="cl">Repeat</span><button type="button" class="ib" data-act="tbcrep" data-v="-1" aria-label="Fewer times"${tbRepOfC(c) > 1 ? '' : ' disabled'}>−</button><b>×${tbRepOfC(c)}</b><button type="button" class="ib" data-act="tbcrep" data-v="1" aria-label="More times">+</button>
    <span class="cl">Fade in</span><button type="button" class="ib" data-act="tbfade" data-e="fi" data-v="-0.05" aria-label="Shorter fade in">−</button><b>${fmt2(c.fi)}</b><button type="button" class="ib" data-act="tbfade" data-e="fi" data-v="0.05" aria-label="Longer fade in">+</button>
    <span class="cl">Fade out</span><button type="button" class="ib" data-act="tbfade" data-e="fo" data-v="-0.05" aria-label="Shorter fade out">−</button><b>${fmt2(c.fo)}</b><button type="button" class="ib" data-act="tbfade" data-e="fo" data-v="0.05" aria-label="Longer fade out">+</button></div>`;
}
/* a note clip's (in the Clips row): split at the cursor, repeat */
function noteClipTools(T, c){
  return `<button type="button" class="chip" data-act="tbcsplit" title="Cut this clip in two at the cursor">✂ Split</button><span class="cl">Repeat</span><button type="button" class="ib" data-act="tbcrep" data-v="-1" aria-label="Fewer times"${tbRepOfC(c) > 1 ? '' : ' disabled'}>−</button><b class="tbcrep">×${tbRepOfC(c)}</b><button type="button" class="ib" data-act="tbcrep" data-v="1" aria-label="More times">+</button>`;
}

/* ---- trimming a clip by its edges, in the tracklist (a 16th at a time): an audio clip at either end, a note clip at its end ---- */
function clipTrim(T, id, clipId, edge, dtk){
  const tr = id ? (T.tracks || []).find(x => x.id === id) : null, audio = tr && tr.kind === 'audio', list = id ? (tr || {}).clips || [] : T.gclips || [], c = list.find(x => x.id === clipId); if (!c || !dtk) return;
  const spt = Tempo.sptAt(T, c.at), kind = tr ? tr.kind : 'gtr';      // (seconds a tick where it starts)
  tbEditTab(() => {
    if (audio) { const d = tbClipDur(c) || 0, A = tbAudC[c.take], max = A && A.buf ? A.buf.duration : 1e9;
      if (edge === 'r') c.len = Math.max(0.05, Math.min(max - c.off, d + dtk * spt));
      else { const dt = Math.max(-c.off / spt, Math.min(dtk, (d - 0.05) / spt)); c.at = Math.max(0, c.at + dt); c.off += dt * spt; c.len = d - dt * spt; } }
    else if (edge === 'r') { const L0 = c.len > 0 ? c.len : tbClipRaw(kind, c); c.len = Math.max(6, L0 + dtk); }
  });
}
if (window.fretboardAtlas) window.fretboardAtlas.clipEdit = {splitNoteClip, clipTrim, tbClipBody};      // for the tests
