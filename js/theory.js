/* Fretboard Atlas Â· Music theory: notes, intervals, scales, chords, tunings, the neck's strings.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
const thumbQ = matchMedia('(orientation: portrait) and (max-width: 700px)');
/* a phone held sideways gets its own layout: the neck fills the screen and the menus are a sidebar */
const landQ = matchMedia('(orientation: landscape) and (max-height: 520px)');
let side = 'closed';          // that sidebar: 'closed', 'open' (over part of the neck) or 'full' (whole screen)
/* ================= music theory ================= */
const mod = (n, m = 12) => ((n % m) + m) % m;
const LETTERS = 'CDEFGAB';
const NAT = [0, 2, 4, 5, 7, 9, 11];
const BASE = {1:0, 2:2, 3:4, 4:5, 5:7, 6:9, 7:11, 9:14, 11:17, 13:21};
const ACC = {bb:-2, b:-1, '':0, '#':1, '##':2};
const SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const DEFAULT = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];

function lab(l){ const m = /^(bb|b|##|#)?(\d+)$/.exec(l); return {n:+m[2], semi:BASE[+m[2]] + ACC[m[1] || '']}; }
const semi = l => mod(lab(l).semi);
function pcOf(nm){ let p = NAT[LETTERS.indexOf(nm[0])]; for (const ch of nm.slice(1)) p += ch === '#' ? 1 : ch === 'b' ? -1 : 0; return mod(p); }
function spell(root, l){
  const {n, semi:s} = lab(l);
  const li = (LETTERS.indexOf(root[0]) + n - 1) % 7;
  const target = mod(pcOf(root) + s);
  let d = mod(target - NAT[li]); if (d > 6) d -= 12;
  if (Math.abs(d) > 2) return DEFAULT[target];
  return LETTERS[li] + ({'-2':'bb','-1':'b','0':'','1':'#','2':'##'})[d];
}
const pn = nm => nm ? nm[0] + nm.slice(1).replace(/##/g, '𝄪').replace(/#/g, '♯').replace(/b/g, '♭') : '';
/* interval label for display; the "Extension names" setting can show 2/4/6 as 9/11/13 or the reverse */
function extLabel(l){
  const m = /^(bb|b|##|#)?(\d+)$/.exec(l); if (!m) return l;
  const acc = m[1] || '', n = +m[2], mode = state.extNames;
  if (mode === 'simple' && (n === 9 || n === 11 || n === 13)) return acc + (n - 7);
  if (mode === 'compound' && (n === 2 || n === 4 || n === 6)) return acc + (n + 7);
  return l;
}
const pl = l => l === '1' ? 'R' : extLabel(l).replace(/#/g, '♯').replace(/b/g, '♭');
function intervalName(k){
  if (state.extNames === 'compound') return ({1:'Minor 9th', 2:'Major 9th', 5:'Perfect 11th', 8:'Minor 13th', 9:'Major 13th'})[k] || INTERVAL_NAMES[k];
  return INTERVAL_NAMES[k];
}
function noteName(pc){ pc = mod(pc); return state.pref === 'sharp' ? SHARP[pc] : state.pref === 'flat' ? FLAT[pc] : DEFAULT[pc]; }
function rootName(pc, labels){
  pc = mod(pc);
  if (state.pref === 'sharp') return SHARP[pc];
  if (state.pref === 'flat') return FLAT[pc];
  if (SHARP[pc] === FLAT[pc]) return SHARP[pc];
  if (!labels || labels.length < 2) return DEFAULT[pc];
  const score = r => labels.reduce((a, l) => { const c = spell(r, l).length - 1; return a + (c >= 2 ? 4 : c); }, 0);
  const a = score(SHARP[pc]), b = score(FLAT[pc]);
  return a < b ? SHARP[pc] : b < a ? FLAT[pc] : DEFAULT[pc];
}

const INTERVALS = ['1','b2','2','b3','3','4','b5','5','b6','6','b7','7'];
const INTERVAL_NAMES = ['Root','Minor 2nd','Major 2nd','Minor 3rd','Major 3rd','Perfect 4th','Tritone','Perfect 5th','Minor 6th','Major 6th','Minor 7th','Major 7th'];

const SCALES = {
  ionian:    {name:'Ionian (major)', short:'Ionian', labels:['1','2','3','4','5','6','7']},
  dorian:    {name:'Dorian', short:'Dorian', labels:['1','2','b3','4','5','6','b7']},
  phrygian:  {name:'Phrygian', short:'Phrygian', labels:['1','b2','b3','4','5','b6','b7']},
  lydian:    {name:'Lydian', short:'Lydian', labels:['1','2','3','#4','5','6','7']},
  mixolydian:{name:'Mixolydian', short:'Mixolydian', labels:['1','2','3','4','5','6','b7']},
  aeolian:   {name:'Aeolian (natural minor)', short:'Aeolian', labels:['1','2','b3','4','5','b6','b7']},
  locrian:   {name:'Locrian', short:'Locrian', labels:['1','b2','b3','4','b5','b6','b7']},
  majPent:   {name:'Major pentatonic', labels:['1','2','3','5','6']},
  minPent:   {name:'Minor pentatonic', labels:['1','b3','4','5','b7']},
  blues:     {name:'Blues', labels:['1','b3','4','b5','5','b7']},
  majBlues:  {name:'Major blues', labels:['1','2','b3','3','5','6']},
  harmMin:   {name:'Harmonic minor', labels:['1','2','b3','4','5','b6','7']},
  melMin:    {name:'Melodic minor', labels:['1','2','b3','4','5','6','7']},
  phrygDom:  {name:'Phrygian dominant', labels:['1','b2','3','4','5','b6','b7']},
  lydDom:    {name:'Lydian dominant', labels:['1','2','3','#4','5','6','b7']},
  altered:   {name:'Altered', labels:['1','b2','#2','3','#4','b6','b7']},
  domPent:   {name:'Dominant pentatonic', labels:['1','2','3','5','b7']},
  m6Pent:    {name:'Minor 6 pentatonic', labels:['1','b3','4','5','6']},
  // pentatonics from Japan, Egypt and Bali
  hirajoshi: {name:'Hirajōshi', labels:['1','2','b3','5','b6']},
  inSen:     {name:'In-sen', labels:['1','b2','4','5','b7']},
  iwato:     {name:'Iwato', labels:['1','b2','4','b5','b7']},
  kumoi:     {name:'Kumoi', labels:['1','2','b3','5','6']},
  yo:        {name:'Yo (ritsu)', labels:['1','2','4','5','6']},
  egyptian:  {name:'Egyptian (suspended)', labels:['1','2','4','5','b7']},
  pelog:     {name:'Pelog (Balinese)', labels:['1','b2','b3','5','b6']},
  // modes of melodic minor
  dorianb2:  {name:'Dorian ♭2', labels:['1','b2','b3','4','5','6','b7']},
  lydAug:    {name:'Lydian augmented', labels:['1','2','3','#4','#5','6','7']},
  mixob6:    {name:'Mixolydian ♭6', labels:['1','2','3','4','5','b6','b7']},
  locNat2:   {name:'Locrian ♮2', labels:['1','2','b3','4','b5','b6','b7']},
  // modes of harmonic minor
  locNat6:   {name:'Locrian ♮6', labels:['1','b2','b3','4','b5','6','b7']},
  ionAug:    {name:'Ionian ♯5', labels:['1','2','3','4','#5','6','7']},
  ukrDorian: {name:'Ukrainian dorian (dorian ♯4)', labels:['1','2','b3','#4','5','6','b7']},
  lydS2:     {name:'Lydian ♯2', labels:['1','#2','3','#4','5','6','7']},
  ultraLoc:  {name:'Ultralocrian', labels:['1','b2','b3','b4','b5','b6','bb7']},
  // harmonic major and other seven-note colors
  harmMaj:   {name:'Harmonic major', labels:['1','2','3','4','5','b6','7']},
  doubleHarm:{name:'Double harmonic (Byzantine)', labels:['1','b2','3','4','5','b6','7']},
  hungMin:   {name:'Hungarian minor', labels:['1','2','b3','#4','5','b6','7']},
  hungMaj:   {name:'Hungarian major', labels:['1','#2','3','#4','5','6','b7']},
  neaMin:    {name:'Neapolitan minor', labels:['1','b2','b3','4','5','b6','7']},
  neaMaj:    {name:'Neapolitan major', labels:['1','b2','b3','4','5','6','7']},
  persian:   {name:'Persian', labels:['1','b2','3','4','b5','b6','7']},
  enigmatic: {name:'Enigmatic', labels:['1','b2','3','#4','#5','#6','7']},
  prometheus:{name:'Prometheus', labels:['1','2','3','#4','6','b7']},
  bebopDom:  {name:'Bebop dominant', labels:['1','2','3','4','5','6','b7','7']},
  bebopMaj:  {name:'Bebop major', labels:['1','2','3','4','5','#5','6','7']},
  augmented: {name:'Augmented (hexatonic)', labels:['1','#2','3','5','#5','7']},
  wholeTone: {name:'Whole tone', labels:['1','2','3','#4','#5','b7']},
  dimHW:     {name:'Diminished (half-whole)', labels:['1','b2','#2','3','#4','5','6','b7']},
  dimWH:     {name:'Diminished (whole-half)', labels:['1','2','b3','4','b5','b6','6','7']},
  chromatic: {name:'Chromatic', labels:INTERVALS.slice()}
};
const MODES = ['ionian','dorian','phrygian','lydian','mixolydian','aeolian','locrian'];
const MODE_OFF = [0, 2, 4, 5, 7, 9, 11];
const MODE_CHAR = ['The plain major scale.', 'Minor with a natural 6.', 'Minor with a ♭2.', 'Major with a ♯4.', 'Major with a ♭7.', 'The plain minor scale.', 'Minor with a ♭2 and ♭5.'];
/* the major scale a layer's relative modes come from: its own if it is a mode, else the major or natural minor on its root */
const modeParent = L => { const k = MODES.indexOf(L.type); return mod(L.root - MODE_OFF[k >= 0 ? k : SCALES[L.type].labels.includes('b3') ? 5 : 0]); };
const OTHER_SCALES = [
  ['Pentatonic & blues', ['majPent','minPent','blues','majBlues','domPent','m6Pent']],
  ['World pentatonics', ['hirajoshi','inSen','iwato','kumoi','yo','egyptian','pelog']],
  ['Melodic minor & its modes', ['melMin','dorianb2','lydAug','lydDom','mixob6','locNat2','altered']],
  ['Harmonic minor & its modes', ['harmMin','locNat6','ionAug','ukrDorian','phrygDom','lydS2','ultraLoc']],
  ['Harmonic major & exotic', ['harmMaj','doubleHarm','hungMin','hungMaj','neaMin','neaMaj','persian','enigmatic','prometheus']],
  ['Bebop', ['bebopDom','bebopMaj']],
  ['Symmetric', ['augmented','wholeTone','dimHW','dimWH','chromatic']]
];

const CHORD_LIST = [
  ['Triads', [
    ['maj','','Major',['1','3','5']], ['min','m','Minor',['1','b3','5']], ['dim','dim','Diminished',['1','b3','b5']],
    ['aug','aug','Augmented',['1','3','#5']], ['sus2','sus2','Suspended 2nd',['1','2','5']], ['sus4','sus4','Suspended 4th',['1','4','5']],
    ['5','5','Power chord',['1','5']]]],
  ['Sixths & sevenths', [
    ['6','6','Major 6th',['1','3','5','6']], ['m6','m6','Minor 6th',['1','b3','5','6']],
    ['7','7','Dominant 7th',['1','3','5','b7']], ['maj7','maj7','Major 7th',['1','3','5','7']], ['m7','m7','Minor 7th',['1','b3','5','b7']],
    ['mM7','m(maj7)','Minor-major 7th',['1','b3','5','7']], ['m7b5','m7♭5','Half-diminished',['1','b3','b5','b7']],
    ['dim7','dim7','Diminished 7th',['1','b3','b5','bb7']], ['7sus4','7sus4','Dominant 7th sus4',['1','4','5','b7']],
    ['7s5','7♯5','Augmented 7th',['1','3','#5','b7']], ['M7s5','maj7♯5','Augmented major 7th',['1','3','#5','7']],
    ['7b5','7♭5','Dominant 7th flat 5',['1','3','b5','b7']]]],
  ['Extended', [
    ['add9','add9','Added 9th',['1','3','5','9']], ['madd9','m(add9)','Minor added 9th',['1','b3','5','9']],
    ['69','6/9','Six-nine',['1','3','5','6','9']], ['9','9','Dominant 9th',['1','3','5','b7','9']],
    ['maj9','maj9','Major 9th',['1','3','5','7','9']], ['m9','m9','Minor 9th',['1','b3','5','b7','9']],
    ['7b9','7♭9','Dominant 7th flat 9',['1','3','5','b7','b9']], ['7s9','7♯9','Dominant 7th sharp 9',['1','3','5','b7','#9']],
    ['add11','add11','Added 11th',['1','3','5','11']], ['11','11','Dominant 11th',['1','3','5','b7','9','11']],
    ['m11','m11','Minor 11th',['1','b3','5','b7','9','11']], ['7s11','7♯11','Dominant 7th sharp 11',['1','3','5','b7','#11']],
    ['M7s11','maj7♯11','Major 7th sharp 11',['1','3','5','7','#11']], ['13','13','Dominant 13th',['1','3','5','b7','9','13']],
    ['maj13','maj13','Major 13th',['1','3','5','7','9','13']], ['m13','m13','Minor 13th',['1','b3','5','b7','9','13']]]],
  // for the melodic-minor modes, harmonic major and the exotic scales
  ['Altered & exotic', [
    ['9s11','9♯11','Dominant 9th sharp 11',['1','3','5','b7','9','#11']], ['13s11','13♯11','Dominant 13th sharp 11',['1','3','5','b7','9','#11','13']],
    ['9b5','9♭5','Dominant 9th flat 5',['1','3','b5','b7','9']], ['9s5','9♯5','Augmented 9th',['1','3','#5','b7','9']],
    ['7b13','7♭13','Dominant 7th flat 13',['1','3','5','b7','b13']], ['13b9','13♭9','Dominant 13th flat 9',['1','3','5','b7','b9','13']],
    ['7b9b13','7♭9♭13','Dominant 7th flat 9 flat 13',['1','3','5','b7','b9','b13']], ['7s9b13','7♯9♭13','Dominant 7th sharp 9 flat 13',['1','3','5','b7','#9','b13']],
    ['7b9s11','7♭9♯11','Dominant 7th flat 9 sharp 11',['1','3','5','b7','b9','#11']], ['7b5b9','7♭5♭9','Dominant 7th flat 5 flat 9',['1','3','b5','b7','b9']],
    ['7s5b9','7♯5♭9','Dominant 7th sharp 5 flat 9',['1','3','#5','b7','b9']], ['7s5s9','7♯5♯9','Dominant 7th sharp 5 sharp 9',['1','3','#5','b7','#9']],
    ['7alt','7alt','Altered dominant (3 ♭7 ♯9 ♭13)',['1','3','b7','#9','b13']],
    ['9sus4','9sus4','Dominant 9th sus4',['1','4','5','b7','9']], ['13sus4','13sus4','Dominant 13th sus4',['1','4','5','b7','9','13']],
    ['7sus4b9','7sus4♭9','Phrygian sus (7sus4 flat 9)',['1','4','5','b7','b9']],
    ['maj9s11','maj9♯11','Major 9th sharp 11 (Lydian)',['1','3','5','7','9','#11']], ['maj13s11','maj13♯11','Major 13th sharp 11',['1','3','5','7','9','#11','13']],
    ['6s11','6♯11','Major 6th sharp 11',['1','3','5','6','#11']], ['maj9s5','maj9♯5','Augmented major 9th',['1','3','#5','7','9']],
    ['maj7b5','maj7♭5','Major 7th flat 5',['1','3','b5','7']], ['maj7b9','maj7♭9','Major 7th flat 9',['1','3','5','7','b9']],
    ['m69','m6/9','Minor six-nine',['1','b3','5','6','9']], ['mM9','m(maj9)','Minor-major 9th',['1','b3','5','7','9']],
    ['m7b9','m7♭9','Minor 7th flat 9 (Phrygian)',['1','b3','5','b7','b9']], ['mb6','m(♭6)','Minor added flat 6th',['1','b3','5','b6']],
    ['m9b5','m9♭5','Half-diminished 9th',['1','b3','b5','b7','9']], ['m11b5','m11♭5','Half-diminished 11th',['1','b3','b5','b7','11']],
    ['dimM7','dim(maj7)','Diminished major 7th',['1','b3','b5','7']],
    ['susb2','sus♭2','Suspended flat 2nd',['1','b2','5']], ['suss4','sus♯4','Suspended sharp 4th (Lydian)',['1','#4','5']]]]
];
const CHORDS = {}; const CHORD_ORDER = [];
CHORD_LIST.forEach(([g, list]) => list.forEach(([id, sym, name, labels]) => { CHORDS[id] = {id, sym, name, labels, rare:g === 'Altered & exotic'}; CHORD_ORDER.push(id); }));
const QUICK_CHORDS = ['maj','min','7','maj7','m7','dim','sus4','m7b5'];
/* arpeggios: a chord's tones laid out like a scale, so they get positions, patterns and playback */
const ARP_TYPES = ['maj','min','7','maj7','m7','m7b5','dim7','dim','aug','mM7','6','m6','9','maj9','m9'];
const QUICK_ARPS = ['maj','min','7','maj7','m7','m7b5','dim7'];
ARP_TYPES.forEach(cid => { SCALES['arp_' + cid] = {name:CHORDS[cid].name + ' arpeggio', labels:CHORDS[cid].labels.slice(), arp:true, chord:cid}; });
OTHER_SCALES.push(['Arpeggios', ARP_TYPES.map(c => 'arp_' + c)]);
/* the families the scale picker shows, with short names for its tabs */
const SC_FAM_SHORT = {'Pentatonic & blues':'Pentatonic', 'World pentatonics':'World', 'Melodic minor & its modes':'Melodic minor', 'Harmonic minor & its modes':'Harmonic minor', 'Harmonic major & exotic':'Exotic'};
const SC_FAMS = [['modes', 'Modes', MODES]].concat(OTHER_SCALES.map(([g, ids]) => [g, SC_FAM_SHORT[g] || g, ids]));
const scFamOf = type => { const f = SC_FAMS.find(x => x[2].includes(type)); return f ? f[0] : 'modes'; };
/* lesson ingredients come from the same lists as the rest of the app, so new scales and chords show up there too */
const LESSON_SCALE_GROUPS = [['Modes', MODES.slice()]].concat(OTHER_SCALES.map(([g, ids]) => [g, ids.filter(id => id !== 'chromatic' && SCALES[id])])).filter(([, ids]) => ids.length);
const LESSON_CHORD_GROUPS = () => CHORD_LIST.map(([g, list]) => [g, list.map(x => x[0]).filter(id => id !== '5')]);
/* scale names in running text: generic words lowercase (harmonic minor), mode and proper names keep their capital (Lydian dominant, Hungarian minor) */
const PROPER_WORD = /^\(?(Ionian|Dorian|Phrygian|Lydian|Mixolydian|Aeolian|Locrian|Ultralocrian|Hirajōshi|In-sen|Iwato|Kumoi|Yo|Egyptian|Pelog|Balinese|Ukrainian|Byzantine|Hungarian|Neapolitan|Persian|Prometheus)/;
const scaleNameLc = nm => nm.split(' ').map(w => PROPER_WORD.test(w) ? w : w.toLowerCase()).join(' ');
const scaleTitle = (rootPc, type) => { const S = SCALES[type], rn = pn(rootName(rootPc, S.labels)); return S.arp ? `${rn}${CHORDS[S.chord].sym} arpeggio` : `${rn} ${S.short || scaleNameLc(S.name)}`; };

const TUNINGS = {
  std:{name:'Standard  E A D G B E', midi:[40,45,50,55,59,64]},
  halfDown:{name:'Half step down', midi:[39,44,49,54,58,63]},
  dropD:{name:'Drop D  D A D G B E', midi:[38,45,50,55,59,64]},
  dStd:{name:'D standard', midi:[38,43,48,53,57,62]},
  dadgad:{name:'DADGAD', midi:[38,45,50,55,57,62]},
  openG:{name:'Open G  D G D G B D', midi:[38,43,50,55,59,62]},
  openD:{name:'Open D  D A D F♯ A D', midi:[38,45,50,54,57,62]},
  openE:{name:'Open E  E B E G♯ B E', midi:[40,47,52,56,59,64]},
  // extended range: the top six are a six-string tuning (standard, or D standard), with lower strings under them
  s7:{name:'7-string  B E A D G B E', midi:[35,40,45,50,55,59,64]},
  s8:{name:'8-string  F♯ B E A D G B E', midi:[30,35,40,45,50,55,59,64]},
  s8e:{name:'8-string, low E  E B E A D G B E', midi:[28,35,40,45,50,55,59,64]},
  s8bass:{name:'8-string, bass style  E A D G C F A D', midi:[28,33,38,43,48,53,57,62]}
};
const GAUGE = [3.2, 2.7, 2.2, 1.8, 1.35, 1.05];
const gaugeOf = n => n > 6 ? [4.6, 4.1, 3.6].slice(9 - n).concat(GAUGE) : GAUGE;      // thicker strings under the six
/* the neck you play: how many strings, and the first of the six a guitar shape sits on (2 on an 8-string) */
const tunNow = () => TUNINGS[state.tuning].midi, nStr = () => tunNow().length, loStr = () => Math.max(0, nStr() - 6);
/* a string's name by its number from the top: 1st … 8th */
const strOrd = (s, n = nStr()) => { const k = n - s; return k + (k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th'); };
/* a bass neck (E A D G, an octave under the guitar's low strings), for an instrument track written on one */
const BASS_TUN = [28, 33, 38, 43], BASS_GAUGE = [5, 4.3, 3.6, 2.9];
const tbIsBass = tr => !!tr && (tr.kind === 'wam' || tr.kind === 'gtr') && tr.rep === 'bass';
/* the strings a track is written on: its own tuning (tr.tun; the tab's own guitar: the tab's), 6, 7 or 8 strings. A track
   from before tracks had one: the top six of the neck's tuning, as it always was. String 0 is the lowest. */
const tunOf = tr => tbIsBass(tr) ? BASS_TUN : tr && TUNINGS[tr.tun] ? TUNINGS[tr.tun].midi : TUNINGS[state.tuning].midi.slice(-6);
/* the six-string tuning a track without one has been playing in (the top six of the neck's) */
const tunLegacy = () => { const six = TUNINGS[state.tuning].midi.slice(-6).join(); return Object.keys(TUNINGS).find(k => TUNINGS[k].midi.length === 6 && TUNINGS[k].midi.join() === six) || 'std'; };
/* notes from one set of strings onto another: the same string counted from the top (the same fret, or, keep: the same
   pitch); a note that doesn't fit there (a string that isn't there, a fret off the neck) goes to the string it fits best */
function tunMove(ns, from, to, keepFret){
  const out = [], used = new Set(), d = to.length - from.length;
  ns.forEach(q => { const p = from[q.s] + q.f; let s = q.s + d, f = keepFret ? q.f : p - to[s];
    if (to[s] == null || f < 0 || f > 24 || used.has(s)) { s = -1; to.forEach((o, k) => { const ff = p - o; if (!used.has(k) && ff >= 0 && ff <= 24 && (s < 0 || ff < p - to[s])) s = k; }); if (s < 0) return; f = p - to[s]; }
    used.add(s); out.push(Object.assign({}, q, {s, f})); });
  return out;
}
/* the built-in sounds for a neck: k, the MIDI notes recorded (files sounds/<id>/<k>.flac); c, how sharp a recording is, in cents (measured), taken off */
const GSND = {
  clean:{name:'Clean electric', k:[36, 41, 45, 48, 52, 55, 59, 64, 67, 71, 74, 80, 85], c:{45:18}},
  jazz:{name:'Jazz electric', k:[36, 41, 45, 48, 52, 55, 59, 64, 67, 71, 74, 80, 85], c:{45:20, 52:8}},
  nylon:{name:'Nylon acoustic', k:[31, 34, 37, 40, 45, 50, 54, 57, 60, 63, 66, 70, 73, 76, 79, 82], c:{31:9, 57:9, 60:9, 63:9, 73:9}},
  string:{name:'Synth string'},
  finger:{name:'Finger bass', bass:true, k:[28, 30, 32, 34, 36, 38, 39], c:{30:14, 34:7}},
  pick:{name:'Pick bass', bass:true, k:[28, 30, 32, 34, 36, 38, 40], c:{28:12, 30:17, 32:10, 34:7}},
  bstring:{name:'Synth string', bass:true}
};
const strRows = n => Array.from({length:n}, (_, k) => n - 1 - k);      // top to bottom on the tab
const INLAY = [3,5,7,9,15,17,19,21], DOUBLE = [12,24];

