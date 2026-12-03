/* Fretboard Atlas · The arrangement: every track on one timeline with its header (mute, solo, arm, volume, a level meter),
   above the editor on a wide screen; the transport's Song / This track and where it's playing.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";

const wideQ = matchMedia('(min-width: 900px)');      // a Mac or a big screen: the arrangement and the editor together
const arrBoth = () => wideQ.matches && state.tab === 'tab' && tbSheetsOn;      // (with the tools in their panels: the tests of the older page turn both off)
wideQ.addEventListener && wideQ.addEventListener('change', () => { if (state.tab === 'tab') render(); });

/* ---- arming: the audio track a recording goes onto (by tab) ---- */
const tbArmed = {};
const armOf = T => T && tbArmed[T.id] && (T.tracks || []).some(x => x.id === tbArmed[T.id] && x.kind === 'audio') ? tbArmed[T.id] : 0;

/* a track's header controls: mute and solo dots (red on, green off) with their letter under them, arm (an audio track),
   volume, and a level meter that moves while it plays */
function arrHead(T, L){
  const dot = (act, on, letter, label, cls) => `<button type="button" class="tldot${cls ? ' ' + cls : ''}${on ? ' on' : ''}" data-act="${act}" data-v="${L.id}" aria-pressed="${on}" aria-label="${label}" title="${label}"><i aria-hidden="true"></i><small>${letter}</small></button>`;
  return `<div class="tlctl">${dot('tbmixmute', !!L.mute, 'M', 'Mute ' + esc(L.name))}${dot('tbmixsolo', !!L.solo, 'S', 'Solo ' + esc(L.name))}${L.kind === 'audio' ? dot('tbarm', armOf(T) === L.id, 'R', 'Arm ' + esc(L.name) + ' to record onto (its input on the meter)', 'arm') : ''}${armOf(T) && armOf(T) === L.id ? dot('tbmon', !!(armIn && armIn.mon), 'H', 'Hear the input through ' + esc(L.name) + '’s effects (headphones; a little delay: an interface’s direct monitor has none)', 'mon') : ''}
    <input class="tlvol" type="range" min="0" max="150" step="1" value="${Math.round(L.vol * 100)}" data-mix="${L.id}" data-p="vol" aria-label="${esc(L.name)} volume" title="Volume"><span class="tlmeter" data-meter="${L.id}" aria-hidden="true"><i></i></span></div>`;
}

/* ---- the transport's own controls: Song (every track) or This track (only the one being written); where it is ---- */
function arrTransport(){
  const T = tbTab(); if (!T) return '';
  return `${arrOnly("tbonly")}<span class="tbpos" id="tbpos" title="Section, bar and beat">${esc(Sections.where(tbPosTick()))}</span>${regTransport()}<button type="button" class="ib kbbtn" data-act="tbkeys" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">⌨</button>`;
}
/* Song or Track (in the transport; on a phone, by the tracks, where there is room) */
function arrOnly(cls){
  return `<div class="seg ${cls}" aria-label="Play"><button type="button" data-act="tbonly" data-v="0" aria-pressed="${!state.playOne}" title="Every track">Song</button><button type="button" data-act="tbonly" data-v="1" aria-pressed="${!!state.playOne}" title="Only the track being written">Track</button></div>`;
}
const arrPos = tk => { const T = tbTab(); if (!T || tk == null) return '1.1'; const bt = tbBar(T), bq = tbBeatT(T); return `${Math.floor(tk / bt) + 1}.${Math.floor((tk % bt) / bq) + 1}`; };      // (6/8: the eighth it's on)
/* the tick the cursor is at (in the tab, not just its clip) */
function tbPosTick(){ const A = tbDoc(); if (!A) return 0; if (A.kind === 'audio') return tba.at || 0; if (A.kind === 'keys') return (A.track ? A.track.at || 0 : 0) + (kst.at || 0); const off = A.track ? A.track.at || 0 : A.gat || 0; return off + (tbStarts(A)[Math.min(tbc.c, A.cols.length)] || 0); }

/* ---- level meters: each track's output, while it plays (the live sound only; a WAV being made has none) ---- */
let meterBuf = null;
function arrMeters(on){
  document.querySelectorAll('.tlmeter[data-meter]').forEach(el => {
    const m = on && tbp.mix && tbp.mix[el.dataset.meter], i = el.firstElementChild; if (!i) return;
    if (!m || !m.an) { i.style.width = '0%'; i.classList.remove('hot'); return; }
    if (!meterBuf || meterBuf.length !== m.an.fftSize) meterBuf = new Float32Array(m.an.fftSize); m.an.getFloatTimeDomainData(meterBuf);
    let pk = 0; for (let k = 0; k < meterBuf.length; k++) { const v = Math.abs(meterBuf[k]); if (v > pk) pk = v; }
    const db = pk > 0 ? 20 * Math.log10(pk) : -90, w = Math.max(0, Math.min(100, (db + 48) / 48 * 100));      // -48 dB to 0 dB across
    m.hold = Math.max(w, (m.hold || 0) - 2.5); i.style.width = m.hold.toFixed(1) + '%'; i.classList.toggle('hot', pk > 0.89);
  });
  if (!on || (arrMeters.n = (arrMeters.n || 0) + 1) % 6 === 0) loudPaint();      // the master's loudness, a few times a second (and the whole play's once it stops)
}
