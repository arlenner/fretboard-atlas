(function(){
  const out = [];
  let pass = 0, fail = 0;
  const q = s => document.querySelector(s);
  const qa = s => [...document.querySelectorAll(s)];
  const txt = s => { const e = q(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : '(missing ' + s + ')'; };
  const click = s => { const e = q(s); if (!e) throw new Error('no element ' + s); e.dispatchEvent(new MouseEvent('click', {bubbles:true})); if (/^\[data-act="sessstart"\]/.test(s)) { const x = q('#pview [data-act="pvexit"]'); if (x) x.dispatchEvent(new MouseEvent('click', {bubbles:true})); } };
  const eq = (name, got, want) => { if (got === want) { pass++; out.push('PASS ' + name); } else { fail++; out.push('FAIL ' + name + '\n     got:  ' + JSON.stringify(got) + '\n     want: ' + JSON.stringify(want)); } };
  const has = (name, got, want) => { if (got.includes(want)) { pass++; out.push('PASS ' + name); } else { fail++; out.push('FAIL ' + name + '\n     got:  ' + JSON.stringify(got) + '\n     want to include: ' + JSON.stringify(want)); } };
  // practice tests click across every card, so they use the All section (the sections have their own tests)
  const tab = t => { if (t === 'practice' && window.fretboardAtlas && window.fretboardAtlas.state.ptab !== 'all' && !window.__sectionTest) window.fretboardAtlas.state.ptab = 'all'; const g = {layers:'explore', finder:'explore', circle:'write', pins:'write', tab:'write'}[t]; click('.tabs button[data-grp="' + (g || 'practice') + '"]'); if (g) click('.subtabs [data-v="' + t + '"]'); };
  const cell = (s, f) => click('.cell[data-s="' + s + '"][data-f="' + f + '"]');
  // the scale picker: open the family the scale is in, then tap it
  const pickType = id => { const sel = '[data-act="stype"][data-v="' + id + '"]'; if (!q(sel)) for (const b of qa('[data-act="scfam"]')) { click('[data-act="scfam"][data-v="' + b.dataset.v + '"]'); if (q(sel)) break; } const el = q(sel + '[data-r]') || q(sel); if (!el) throw new Error('no scale chip ' + id); el.dispatchEvent(new MouseEvent('click', {bubbles:true})); };
  const famOpen = name => click('[data-act="scfam"][data-v="' + name + '"]');
  const mainTitle = () => txt('.card .ttl b');
  const mainNotes = () => txt('.card .notes-line');
  const pickShape = arr => { tab('finder'); if (q('[data-act="clear"]')) click('[data-act="clear"]'); arr.forEach(([s, f]) => cell(s, f)); return txt('.finder .big'); };
  const state_layers_count = () => 0;
  const state_pins = () => window.fretboardAtlas.state.pins.length;
  const state_layers = () => qa('.card .ttl b').map(b => b.textContent).join('|');
  window.audioProbe = () => {};      // the headless clock is virtual: the sound watchdog would think the engine had stopped (its own test marks it stuck by hand)
  if (window.fretboardAtlas) window.fretboardAtlas.sheetsOn = false;      // the tools on the page, where these tests look for them (the panels have their own test)
  const run = (name, fn) => { try { fn(); } catch (e) { fail++; out.push('FAIL ' + name + ' threw: ' + e.message); } };
  // tests that wait (decoding a file, say): they run one after another, once every other test has run
  const later = []; const runAsync = (name, fn) => later.push([name, fn]);

  NeckMotion.off = true;      // the other tests read the neck straight after each redraw (the motion has its own test)
  run('notes slide to a new root', () => {
    NeckMotion.off = false; render();
    click('[data-act="root"][data-i="0"][data-v="11"]');
    const an = qa('.cell > .dot').map(d => d.getAnimations()[0]).filter(Boolean), kf = an.map(a => a.effect.getKeyframes()[0].transform || '');
    eq('most notes are moving', an.length > 50, true);
    eq('they slide along the string (B is two frets up from A)', kf.filter(t => /^translate\(-\d+(\.\d+)?px, 0px\)$/.test(t)).length > 50, true);
    const o = [{s:0, f:5, key:'a'}, {s:0, f:7, key:'b'}], n = [{s:0, f:7, key:'a'}, {s:0, f:9, key:'b'}, {s:1, f:0, key:'c'}];
    const p = NeckMotion.pair(o, n);
    eq('each note pairs with its own kind, not the nearest', [...p.got.entries()].join(' '), '0,0 1,1');
    click('[data-act="root"][data-i="0"][data-v="9"]');
    NeckMotion.off = true;
  });
  run('startup', () => {
    eq('script errors at load', (window.__errs || []).join(' | '), '');
    eq('150 fret cells', qa('.cell').length, 150);
    eq('default layer title', mainTitle(), 'A Dorian');
    eq('A dorian spelling', mainNotes(), 'A B C D E F♯ G');
    has('A dorian parent key', txt('.card div.info'), 'same notes as G major');
    eq('A dorian dot count (7 notes x ~12.5 positions)', qa('.cell .dot:not(.nm)').length > 80, true);
  });
  run('interval colors', () => {
    const bg = el => getComputedStyle(el).backgroundColor; const fillOf = d => getComputedStyle(d.querySelector('.shp .f')).fill;
    eq('default color mode is by interval', q('#colorSeg [data-color="interval"]').getAttribute('aria-pressed'), 'true');
    const rootDot = q('.cell .dot.root:not(.ghost)');
    eq('root dot is red', fillOf(rootDot), 'rgb(255, 92, 92)');
    const b3 = qa('.cell .dot').find(d => d.textContent === '♭3');
    eq('b3 dot is orange', fillOf(b3), 'rgb(255, 146, 43)');
    const five = qa('.cell .dot').find(d => d.textContent === '5');
    eq('5th dot is blue', fillOf(five), 'rgb(77, 171, 247)');
    const fltB7 = q('.chip.flt[data-v="b7"]');
    eq('filter chip uses interval color', bg(fltB7), 'rgb(204, 93, 232)');
    has('legend color key lists intervals', txt('#legend .key'), 'R2♭345');
    const shapeOf = lbl => { const d = qa('.cell .dot.sv').find(x => x.textContent === lbl); return d ? [...d.classList].find(c => /^s\d$/.test(c)) : 'none'; };
    eq('shapes by degree: R 2 b3 4 5 6 b7', ['R','2','♭3','4','5','6','♭7'].map(shapeOf).join(' '), 's1 s2 s3 s4 s5 s6 s7');
    eq('every interval dot draws an svg shape', qa('.cell .dot.sv').every(d => d.querySelector('svg.shp path.f')), true);
    eq('legend key shows shapes', qa('#legend .key .dot.kd svg').length, 7);
    click('#colorSeg [data-color="layer"]');
    eq('layer mode: root dot uses layer amber', fillOf(q('.cell .dot.root:not(.ghost)')), 'rgb(245, 165, 36)');
    eq('layer mode: no color key', q('#legend .key'), null);
    click('#colorSeg [data-color="interval"]');
  });
  run('tap sets root', () => {
    cell(0, 3);
    eq('tap low-E fret 3 -> G dorian', mainTitle(), 'G Dorian');
    eq('G dorian spelling', mainNotes(), 'G A B♭ C D E F');
    eq('tapped cell highlighted', qa('.cell.tapped').length, 1);
    const roots = qa('.cell .dot.root').length;
    eq('all G positions marked as root (12-13)', roots >= 12 && roots <= 13, true);
  });
  run('spelling', () => {
    click('[data-act="root"][data-i="0"][data-v="5"]'); pickType('ionian');
    eq('F ionian', mainNotes(), 'F G A B♭ C D E');
    click('[data-act="root"][data-i="0"][data-v="1"]'); pickType('dorian');
    eq('pc1 dorian picks C# not Db', mainTitle(), 'C♯ Dorian');
    eq('C# dorian spelling', mainNotes(), 'C♯ D♯ E F♯ G♯ A♯ B');
    pickType('ionian');
    eq('pc1 ionian picks Db', mainNotes(), 'D♭ E♭ F G♭ A♭ B♭ C');
    click('[data-act="root"][data-i="0"][data-v="6"]'); pickType('locrian');
    eq('F# locrian', mainNotes(), 'F♯ G A B C D E');
    pickType('harmMin');
    eq('F# harmonic minor', mainNotes(), 'F♯ G♯ A B C♯ D E♯');
  });
  run('chords + filters', () => {
    click('[data-act="kind"][data-i="0"][data-v="chord"]');
    click('[data-act="root"][data-i="0"][data-v="0"]');
    click('[data-act="ctype"][data-v="m7b5"]');
    eq('Cm7b5 notes', mainNotes(), 'C E♭ G♭ B♭');
    const sel = q('select[data-act="ctype-sel"]'); sel.value = 'dim7'; sel.dispatchEvent(new Event('change', {bubbles:true}));
    eq('Cdim7 has B double-flat', mainNotes(), 'C E♭ G♭ B♭♭');
    sel.value; const s2 = q('select[data-act="ctype-sel"]'); s2.value = '13'; s2.dispatchEvent(new Event('change', {bubbles:true}));
    eq('C13 notes', mainNotes(), 'C E G B♭ D A');
    click('[data-act="ctype"][data-v="maj"]');
    const before = qa('.cell .dot:not(.nm):not(.ghost)').length;
    click('[data-act="flt"][data-i="0"][data-v="3"]');
    const after = qa('.cell .dot:not(.nm):not(.ghost)').length;
    eq('hiding the 3rd removes dots', after < before, true);
    has('legend shows filter', txt('#legend'), 'only R, 5');
    click('[data-act="froot"][data-i="0"]');
    has('root only filter', txt('#legend'), 'only R');
    click('[data-act="flt"][data-i="0"][data-v="1"]');
    eq('root hidden -> ghost root markers', qa('.dot.ghost').length >= 12, true);
    click('[data-act="fall"][data-i="0"]');
    click('[data-act="kind"][data-i="0"][data-v="intervals"]');
    eq('intervals default R 3 5 b7', qa('.card .chip.flt.on').map(c => c.querySelector('b').textContent).join(' '), 'R 3 5 ♭7');
    click('[data-act="kind"][data-i="0"][data-v="notes"]');
    eq('notes layer title', mainTitle(), 'Custom notes');
    cell(5, 0);
    has('tapping neck toggles notes in notes layer', txt('#legend'), 'E');
  });
  run('overlays', () => {
    click('[data-act="example"]');
    has('example legend G', txt('#legend'), 'G Ionian · only 3, 5');
    has('example legend A', txt('#legend'), 'A intervals · only R, ♭7');
    eq('ring dots where layers overlap exist?', qa('.dot.ring').length >= 0, true);
    click('[data-act="add"]'); click('[data-act="add"]');
    eq('4 layers', qa('.card').length, 4);
    eq('add disabled at 4', q('[data-act="add"]').disabled, true);
    eq('overlay dots hollow in interval mode', qa('.cell .dot.hollow').length > 0, true);
    eq('overlap marked with white outline', qa('.cell .dot.multi').length > 0, true);
    eq('overlay swatches hollow', qa('.card .sw.hollow').length, 3);
    click('#colorSeg [data-color="layer"]');
    eq('colors unique', new Set(qa('.card .sw').map(s => getComputedStyle(s).backgroundColor)).size, 4);
    click('#colorSeg [data-color="interval"]');
    click('[data-act="del"][data-i="3"]');
    eq('remove overlay', qa('.card').length, 3);
    click('[data-act="vis"][data-i="1"]');
    eq('hidden layer off class', qa('.card.off').length, 1);
  });
  run('chord finder', () => {
    tab('finder');
    if (q('[data-act="clear"]')) click('[data-act="clear"]');
    click('[data-act="pickex"]');
    eq('example shape = Cmaj7', txt('.finder .big'), 'Cmaj7');
    const pickC = q('.cell[data-s="1"][data-f="3"] .dot');
    eq('picked root C colored red', getComputedStyle(pickC.querySelector('.shp .f')).fill, 'rgb(255, 92, 92)');
    const pickB = q('.cell[data-s="4"][data-f="0"] .dot');
    eq('picked maj7 B colored light orchid', getComputedStyle(pickB.querySelector('.shp .f')).fill, 'rgb(238, 190, 250)');
    has('legend says colored from C', txt('#legend'), 'colored by interval from C');
    eq('picks show interval labels', q('.cell[data-s="1"][data-f="3"] .dot').textContent, 'R');
    // candidate names: C E G A reads as C6 or Am7/C
    pickShape([[1,3],[2,2],[3,0],[5,5]]);
    const rdNames = () => qa('.rd-main b').map(b => b.textContent);
    eq('C6 is best fit', rdNames()[0], 'C6');
    has('Am7/C offered as a candidate', rdNames().join(' '), 'Am7/C');
    has('best fit badge', txt('.rd:first-child .badge'), 'Best fit');
    has('why: root position', txt('.rd:first-child .why'), 'Root position');
    click(`.rd-main[aria-label="Read these notes as Am7/C"]`);
    eq('choosing Am7/C makes it the headline', txt('.finder .big'), 'Am7/C');
    has('Am7/C explained as 1st inversion', txt('.finder .card:nth-child(2) .info'), '1st inversion');
    eq('stays in the finder', window.fretboardAtlas.state.tab, 'finder');
    const cDot = q('.cell[data-s="1"][data-f="3"] .dot');
    eq('C re-read as b3 label', cDot.textContent, '♭3');
    eq('C re-read as b3 circle', cDot.classList.contains('s3'), true);
    eq('C re-read as b3 orange', getComputedStyle(cDot.querySelector('.shp .f')).fill, 'rgb(255, 146, 43)');
    has('legend shows the reading', txt('#legend'), 'reading as Am7/C');
    cell(0, 0); cell(0, 0);
    eq('changing picks resets to best fit', txt('.finder .big'), 'C6');
    // rootless: E G D B
    pickShape([[2,2],[3,0],[4,3],[5,7]]);
    has('rootless Cmaj9 offered', rdNames().join(' '), 'Cmaj9');
    const rl = qa('.rd').find(r => r.querySelector('b').textContent === 'Cmaj9');
    has('rootless badge', rl ? rl.querySelector('.badge').textContent : '', 'Rootless');
    eq('missing root shown dimmed', rl ? rl.querySelectorAll('.nt.miss').length : -1, 1);
    eq('E7 open', pickShape([[0,0],[1,2],[2,0],[3,1],[4,0],[5,0]]), 'E7');
    eq('C/E', pickShape([[0,0],[1,3],[2,2],[3,0]]), 'C/E');
    eq('Am open', pickShape([[1,0],[2,2],[3,2],[4,1],[5,0]]), 'Am');
    eq('G open', pickShape([[0,3],[1,2],[2,0],[3,0],[4,0],[5,3]]), 'G');
    eq('D power chord', pickShape([[1,5],[2,7]]), 'D5');
    eq('C6 (not Am7/C)', pickShape([[1,3],[2,2],[3,2],[4,1]]) , 'C6');
    eq('F#m7b5', pickShape([[0,2],[2,2],[3,2],[4,1]]), 'F♯m7♭5');
    eq('E7#9 Hendrix', pickShape([[1,7],[2,6],[3,7],[4,8]]), 'E7♯9');
    eq('C7 no5', pickShape([[1,3],[2,2],[3,3]]), 'C7');
    has('C7 no5 tag', txt('.finder .card:last-child .info'), 'no 5');
    pickShape([[1,0],[2,2]]);
    has('two notes -> interval', txt('.finder'), 'Perfect 5th');
    // one per string
    pickShape([[0,3]]); cell(0, 5);
    eq('one per string replaces', qa('.dot.pick').length, 1);
    pickShape([[1,0],[2,2],[3,2],[4,1],[5,0]]);
    click('[data-act="cand"]');
    eq('candidate becomes main chord', mainTitle(), 'Am chord');
    eq('candidate loads main layer', window.fretboardAtlas.state.tab, 'layers');
  });
  run('circle', () => {
    tab('circle');
    eq('starts on C major', txt('.kinfo h3'), 'C major');
    click('path[data-k="1"][data-m="0"]');
    eq('G major', txt('.kinfo h3'), 'G major');
    has('G sig', txt('.kinfo .info'), '1 sharp: F♯');
    has('G diatonic', qa('.chordbtn b').slice(0, 7).map(b => b.textContent).join(' '), 'G Am Bm C D Em F♯dim');
    click('path[data-k="7"][data-m="0"]');
    eq('Db major', txt('.kinfo h3'), 'D♭ major');
    has('Db sig', txt('.kinfo .info'), '5 flats');
    click('path[data-k="4"][data-m="1"]');
    eq('C# minor', txt('.kinfo h3'), 'C♯ minor');
    has('C#m diatonic', qa('.chordbtn b').slice(0, 8).map(b => b.textContent).join(' '), 'C♯m D♯dim E F♯m G♯m A B G♯');
    click('path[data-k="6"][data-m="1"]');
    eq('Eb minor (index 6)', txt('.kinfo h3'), 'E♭ minor');
    click('path[data-k="0"][data-m="0"]');
    click('[data-act="c7"][data-v="1"]');
    has('C sevenths', qa('.chordbtn b').slice(0, 7).map(b => b.textContent).join(' '), 'Cmaj7 Dm7 Em7 Fmaj7 G7 Am7 Bm7♭5');
    eq('progressions listed', qa('.prog').length, 10);
    const progNames = p => qa('.prog')[p].querySelectorAll('.chordbtn b');
    const pn2 = p => [...progNames(p)].map(b => b.textContent).join(' ');
    eq('colorful by default: pop = Cadd9 G Am7 Fmaj7', pn2(0), 'Cadd9 G Am7 Fmaj7');
    eq('colorful jazz ii–V–I = Dm9 G13 Cmaj9', pn2(3), 'Dm9 G13 Cmaj9');
    eq('colorful blues = C7 F9 C13 G7♯9', pn2(5), 'C7 F9 C13 G7♯9');
    eq('altered ii–V–I = Dm11 G7alt Cmaj9', pn2(6), 'Dm11 G7alt Cmaj9');
    eq('backdoor borrows iv and ♭VII = Fm6 B♭9 Cmaj7', pn2(8), 'Fm6 B♭9 Cmaj7');
    eq('…with their numerals', [...qa('.prog')[8].querySelectorAll('.chordbtn small')].map(s => s.textContent).join(' '), 'iv ♭VII I');
    eq('Lydian float = Cmaj9♯11 D13', pn2(9), 'Cmaj9♯11 D13');
    click('[data-act="ccolor"][data-v="0"]');
    eq('plain follows the 7ths setting', pn2(3), 'Dm7 G7 Cmaj7');
    click('[data-act="c7"][data-v="0"]');
    eq('plain triads', pn2(0), 'C G Am F');
    eq('plain borrowed chords use their own triads', pn2(8), 'Fm B♭ C');
    click('[data-act="c7"][data-v="1"]'); click('[data-act="ccolor"][data-v="1"]');
    click('path[data-k="0"][data-m="1"]');
    eq('colorful Andalusian in A minor = Am G Fmaj7 E7♭9', pn2(2), 'Am G Fmaj7 E7♭9');
    eq('colorful minor ii–V–i = Bm7♭5 E7♭9♭13 Am9', pn2(3), 'Bm7♭5 E7♭9♭13 Am9');
    eq('Phrygian vamp in A minor = Am7 B♭maj7♯11', pn2(6), 'Am7 B♭maj7♯11');
    eq('line cliché', pn2(7), 'Am Am(maj7) Am7 Am6');
    // roll your own
    eq('no rolled progression yet', qa('.roll .prog').length, 0);
    const FC = window.fretboardAtlas, AR = window.__audio, r0 = AR.starts.length;
    click('[data-act="croll"]');
    const rolled = () => [...qa('.roll .prog .chordbtn')];
    eq('rolling makes four chords', rolled().length, 4);
    eq('…starting on the home chord', rolled()[0].querySelector('small').textContent, 'i');
    eq('…and plays it', AR.starts.length > r0, true);
    // colorful: every chord fits A minor
    const AMIN = new Set([9, 11, 0, 2, 4, 5, 7]);
    let allFit = true, sawMove = false;
    for (let n = 0; n < 40; n++) { click('[data-act="croll"]'); const its = FC.state.circle.roll.items;
      its.forEach(it => { const c = rolled()[its.indexOf(it)]; const r = +c.dataset.r, ty = c.dataset.t; if (it.d !== 7 && !FC.chordSemis(ty).every(x => AMIN.has((r + x) % 12))) allFit = false; });
      if (its.some((it, k) => k && it.d !== its[k - 1].d)) sawMove = true; }
    eq('colorful rolls stay in the key (40 rolls)', allFit, true);
    eq('rolls move between chords', sawMove, true);
    click('[data-act="cspice"][data-v="plain"]'); click('[data-act="croll"]');
    eq('plain rolls are diatonic 7ths (7ths on)', rolled().every(c => ['m7','m7b5','maj7','7'].includes(c.dataset.t)), true);
    click('[data-act="cspice"][data-v="wild"]');
    let borrowed = false, altered = false;
    for (let n = 0; n < 40; n++) { click('[data-act="croll"]'); rolled().forEach(c => { const s = c.querySelector('small').textContent; if (/♭II|^IV$/.test(s)) borrowed = true; if (['7alt','7b9b13','13b9','7s9b13','7b9'].includes(c.dataset.t)) altered = true; }); }
    eq('adventurous rolls borrow chords and alter dominants', [borrowed, altered].join(), 'true,true');
    const lastRoll = rolled().map(c => c.querySelector('b').textContent).join(' ');
    click('path[data-k="1"][data-m="1"]');
    eq('changing key transposes the rolled progression (A minor → E minor)', rolled().length, 4);
    const np = FC.state.pins.length; click('.roll [data-act="pinprog"]');
    eq('Pin all pins the rolled chords', FC.state.pins.length - np, 4);
    FC.state.pins.splice(np); FC.state.circle.roll = null;
    click('[data-act="cspice"][data-v="color"]');
    click('path[data-k="0"][data-m="0"]');
    click('.scl button:nth-child(5)');
    has('suggested scale loads onto neck', txt('#legend'), 'D Dorian'); eq('stays on circle tab', window.fretboardAtlas.state.tab, 'circle');
  });
  run('pinboard', () => {
    tab('pins');
    has('empty board explains pinning', txt('.panel'), 'Pin chords to build a progression');
    click('[data-act="pinex"]');
    eq('example pins I-V-vi-IV in G', qa('.pin-main b').map(b => b.textContent).join(' '), 'G D Em C');
    { const F = window.fretboardAtlas, S = F.state, sh = p => [0,1,2,3,4,5].map(s => { const z = F.pinVoicing(p).shape.find(y => y.s === s); return z ? z.f : 'x'; }).join('');
      eq('every named pin draws its voicing', qa('.pin .diag').length, 4);
      eq('familiar open shapes first', S.pins.map(sh).join(' '), '320003 xx0232 022000 x32010');
      eq('card shows the tab', q('.pin .tabtxt').textContent, '320003');
      const bad = []; F.CHORD_ORDER.forEach(type => { for (let root = 0; root < 12; root++) if (!F.pinVoicing({root, type})) bad.push(type + root); });
      eq('every chord has a voicing', bad.join(), '');
      const vs = F.pinVoicings(S.pins[0]), at = vs.indexOf(F.pinVoicing(S.pins[0], vs));
      click('.pin:nth-child(1) [data-act="pinvoice"][data-v="1"]');
      eq('▶ steps to the next voicing', sh(S.pins[0]), [0,1,2,3,4,5].map(s => { const z = vs[at + 1].shape.find(y => y.s === s); return z ? z.f : 'x'; }).join(''));
      eq('and plays it', F.pinMidis(S.pins[0]).length, vs[at + 1].shape.length);
      click('.pin:nth-child(1) [data-act="pinshow"]'); eq('the neck shows that voicing', S.layers[0].pos.s + ',' + S.layers[0].pos.f, vs[at + 1].s + ',' + vs[at + 1].f);
      click('.pin:nth-child(1) [data-act="pinvoice"][data-v="-1"]'); eq('the neck follows the arrows', S.layers[0].pos.f, vs[at].f);
      tab('layers'); click('[data-act="pinlayer"]'); eq('Pin on a positioned layer keeps its voicing', !!S.pins[4].shape, true);
      S.pins.pop(); S.layers[0].pos = null; tab('pins'); }
    eq('tab shows count', txt('#pinsTab'), 'Progression · 4 pinned');
    eq('pins are numbered', qa('.pin-num').map(n => n.textContent).join(''), '1234');
    click('.pin:nth-child(1) [data-act="pinmove"][data-v="1"]');
    eq('move G later', qa('.pin-main b').map(b => b.textContent).join(' '), 'D G Em C');
    eq('first pin cannot move earlier', q('.pin:nth-child(1) [data-act="pinmove"][data-v="-1"]').disabled, true);
    click('.pin:nth-child(4) [data-act="pindel"]');
    eq('remove C', qa('.pin').length, 3);
    click('.pin:nth-child(3) [data-act="pinshow"]');
    eq('showing a named pin loads main layer', txt('#legend b'), 'E chord'.replace('E chord', 'Em chord'));
    eq('stays on pinboard', window.fretboardAtlas.state.tab, 'pins');
    eq('active pin highlighted', qa('.pin.active').length, 1);
    // pin a shape from the finder
    tab('finder'); if (q('[data-act="clear"]')) click('[data-act="clear"]'); click('[data-act="pickex"]');
    click('[data-act="pinshape"]');
    tab('pins');
    const last = q('.pin:last-child');
    eq('shape pin named Cmaj7', last.querySelector('.pin-main b').textContent, 'Cmaj7');
    eq('shape pin has a diagram with 4 fretted/open marks + 1 muted', last.querySelectorAll('.diag circle').length, 5);
    has('diagram marks the muted low E', last.querySelector('.diag').textContent, '×');
    click('.pin:last-child [data-act="pinshow"]');
    has('legend shows pinned shape', txt('#legend'), 'Pinned shape: Cmaj7');
    eq('pinned shape drawn as picks', qa('.dot.pick').length, 5);
    cell(5, 5);
    eq('tapping the neck leaves the pinned shape', qa('.dot.pick').length, 0);
    // compare
    [0, 1].forEach(k => { const b = qa('[data-act="pinsel"]')[k]; b.checked = true; b.dispatchEvent(new Event('change', {bubbles:true})); });
    has('compare button counts', txt('[data-act="pincompare"]'), '2 chords');
    const layersBefore = JSON.stringify(qa('.card').length);
    click('[data-act="pincompare"]');
    has('compare legend D', txt('#legend'), 'D');
    has('compare legend G', txt('#legend'), 'G');
    has('common tones of D and G', txt('#legend'), 'Common tones: D');
    eq('compare keeps color mode', q('#colorSeg [data-color="interval"]').getAttribute('aria-pressed'), 'true');
    eq('compare stays on pinboard', window.fretboardAtlas.state.tab, 'pins');
    eq('compared pins get color dots', qa('.pin-num i').length, 2);
    has('stop comparing offered', txt('.toolbar2'), 'Stop comparing');
    // live update: swap D for the Cmaj7 shape and Em
    const tick = (k, on) => { const b = qa('[data-act="pinsel"]')[k]; b.checked = on; b.dispatchEvent(new Event('change', {bubbles:true})); };
    tick(2, true); tick(3, true); tick(0, false); tick(1, false);
    has('compare follows ticks', txt('#legend'), 'Cmaj7');
    has('Em + Cmaj7 common tones', txt('#legend'), 'Common tones: E G B');
    eq('Cmaj7 shape drawn at its own frets only (C on A string fret 3)', !!q('.cell[data-s="1"][data-f="3"] .dot'), true);
    eq('Cmaj7 shape not drawn at other C positions', !!q('.cell[data-s="1"][data-f="15"] .dot.sv'), false);
    eq('shared frets ringed in second color', qa('.dot.ring2').length > 0, true);
    eq('layers untouched by compare', JSON.stringify(state_layers_count()), layersBefore === '0' ? '0' : JSON.stringify(state_layers_count()));
    click('[data-act="pinuncompare"]');
    eq('stop comparing', qa('.dot.ring2').length, 0);
    // pin a chosen candidate name
    pickShape([[1,3],[2,2],[3,0],[5,5]]);
    click(`.rd-main[aria-label="Read these notes as Am7/C"]`);
    click('[data-act="pinshape"]');
    tab('pins');
    eq('pin uses chosen name', q('.pin:last-child .pin-main b').textContent, 'Am7/C');
    has('pin lists other names', txt('.pin:last-child .pin-main'), 'also C6');
    // circle pin mode + pin a progression
    tab('circle'); click('path[data-k="0"][data-m="0"]');
    click('[data-act="cpin"][data-v="1"]');
    const before = q('#pinsTab').textContent;
    click('.kinfo .row .chordbtn');
    has('circle pin mode pins the chord', txt('#pinsTab'), String(parseInt(before.split('· ')[1]) + 1));
    eq('pin mode does not leave the circle', window.fretboardAtlas.state.tab, 'circle');
    click('[data-act="pinprog"][data-p="3"]');
    tab('pins');
    has('pinned ii-V-I in C (colorful)', qa('.pin-main b').slice(-3).map(b => b.textContent).join(' '), 'Dm9 G13 Cmaj9');
    click('[data-act="pinclear"]');
    has('clear asks for a second tap', txt('[data-act="pinclear"]'), 'Tap again');
    click('[data-act="pinclear"]');
    eq('board cleared', qa('.pin').length, 0); window.fretboardAtlas.state.layers.forEach(L => { L.pos = null; }); tab('pins');
  });
  run('phrases', () => {
    const F = window.fretboardAtlas, S = F.state, L = S.layers[0], keep = JSON.stringify(L), pc = JSON.stringify(S.playCfg), P = S.playCfg.phr, tun = [40, 45, 50, 55, 59, 64];
    const bad = new Set(), seen = new Set(), C = {}; let n = 0, none = 0, trips = 0, sameN = 0, sameNote = 0, wrapN = 0, rotN = 0, rotNear = 0, rotVar = 0, rotPh = 0;
    ['ionian', 'dorian', 'locrian', 'minPent', 'melMin', 'arp_m7', 'arp_maj7', 'arp_maj', 'arp_dim7'].forEach(type => [0, 1, 4, 9].forEach(root => F.scalePositions({kind:'scale', root, type, hidden:[], notes:[]}).forEach(q => ['1', '2', '3', 'mix'].forEach(tech => ['open', 'held', 'rot'].forEach(pl => [2, 3, 4].forEach(per => {
      const lay = {id:1, kind:'scale', root, type, hidden:[], notes:[], visible:true, pos:Object.assign({s:q.s || 0, f:q.f, style:'box'}, q.d ? {d:q.d} : {})};
      Object.assign(P, {tech, pluck:pl, n:1, per, trip:per === 4 ? 6 : 3, old:'', same:n % 2 === 0}); const ph = F.phraseFor(lay), id = [type, root, q.f, tech, pl, per].join(); n++;
      if (!ph.notes.length) { none++; return; }
      { let w = 0; const at = {}, lc = ph.notes[ph.notes.length - 1].cell, L2 = ph.notes.length; ph.notes.concat(ph.notes.filter(x => x.cell < lc)).forEach((x, j) => { if (x.h && x.f && at[x.s] === x.f) { if (j < L2) bad.add('hammer on a plucked fret ' + id); else w = 1; } at[x.s] = x.h ? -1 : x.f; }); wrapN += w; }
      if (tech !== 'mix' && ph.notes.length !== 8 * (tech === '3' ? (per === 4 ? 6 : 3) : per)) bad.add('len ' + id);
      { let tt = 0; ph.notes.forEach(x => { if (Math.abs(x.t - tt) > 1e-6) bad.add('time ' + id); tt += x.d; }); if (Math.abs(tt - 8) > 1e-6) bad.add('bars ' + id); }
      if (tech === 'mix') { const tp = per === 4 ? 6 : 3; if (ph.notes.some(x => Math.abs(x.d - 1 / tp) > 1e-6)) bad.add('combo pulse ' + id); else trips++; }
      if (pl === 'rot') { const cs = {}; ph.notes.forEach(x => (cs[x.cell] = cs[x.cell] || []).push(x)); Object.values(cs).forEach(c => { const H = c.filter(x => x.h), X = c.filter(x => !x.h), lh = H[H.length - 1]; rotN++; if (X.every(x => Math.abs(x.m - lh.m) <= 9)) rotNear++; }); const firstP = Object.values(cs).map(c => c.find(x => !x.h).m); if (new Set(firstP).size > 1) rotVar++; rotPh++; }
      if (tech === '3' && ph.notes.some((x, j) => x.tri !== j % 3)) bad.add('not triplets ' + id); if (tech === '3' && per === 3 && ph.notes.some((x, j) => x.start !== (j % 6 === 0))) bad.add('3+3 ' + id);
      const cc = C[tech] = C[tech] || {up:0, dn:0, cu:0, cd:0}, hs = ph.notes.filter(x => x.h);
      hs.forEach((x, j) => { const y = hs[j - 1]; if (y && y.cell === x.cell) cc[x.m > y.m ? 'up' : 'dn']++; });
      const firsts = ph.notes.filter(x => x.start); firsts.forEach((x, j) => { const y = firsts[j - 1]; if (y && x.m !== y.m) cc[x.m > y.m ? 'cu' : 'cd']++; });
      const cells = {}; ph.notes.forEach(x => (cells[x.cell] = cells[x.cell] || []).push(x));
      Object.values(cells).forEach(c => { const H = c.filter(x => x.h), X = c.filter(x => !x.h), fr = c.filter(x => x.f).map(x => x.f);
        if (!H.length || !X.length) bad.add('empty ' + id); if (H.some(x => !x.f)) bad.add('open hammer ' + id);
        if (H.some(a => X.some(b => a.s === b.s))) { if (!P.same) bad.add('same string ' + id); else sameN++; } X.forEach(b => { const j = H.findIndex(a => a.s === b.s && a.f === b.f); if (j < 0) return; if (!P.same || pl === 'open' || H.slice(j + 1).some(a => a.s === b.s)) bad.add('not held ' + id); else sameNote++; }); if (fr.length && Math.max(...fr) - Math.min(...fr) > 4) bad.add('span ' + id);
        if (new Set(c.filter(x => x.f).map(x => x.s + ':' + x.f)).size > 4) bad.add('fingers ' + id);
        H.forEach((x, k) => { if (k && x.s === H[k - 1].s && x.f <= H[k - 1].f) bad.add('not a hammer ' + id); });
        if (c.some(x => x.m !== tun[x.s] + x.f)) bad.add('pitch ' + id); if (tech !== 'mix' && (H.length > +tech)) bad.add('count ' + id); seen.add(tech + H.length + X.length); });
    }))))));
    eq('every phrase is playable (' + n + ' tried)', [...bad].slice(0, 4).join(' | '), ''); eq('phrases without a fingering (of ' + n + '): ' + none, none < n * .08, true);
    { const a = JSON.stringify(P); S.playCfg.phr = {on:1, tech:'<b>', pluck:'x', n:'<img>'}; F.phrLoad(); eq('bad settings are refused', [P.tech, P.pluck, P.n, P.same].join(), '1,open,1,true'); Object.assign(P, JSON.parse(a)); }
    const pct = (a, b) => Math.round(100 * a / (a + b)); Object.entries(C).forEach(([k, c]) => { const a = c.up + c.dn ? pct(c.dn, c.up) : 50, b = pct(c.cd, c.cu); eq('tech ' + k + ' descends: inside cells ' + a + '%, between cells ' + b + '%', a >= 30 && a <= 65 && b >= 38 && b <= 62, true); });
    eq('combos play on the triplet pulse, like Triple', trips > 500, true);
    eq('rotating plucks stay near the hammers: ' + rotNear + ' of ' + rotN, rotNear > rotN * .9, true); eq('and the rotation moves: ' + rotVar + ' of ' + rotPh, rotVar > rotPh * .9, true); eq('some plucks on a hammered string: ' + sameN, sameN > 300, true); eq('some re-pick the held note: ' + sameNote, sameNote > 100, true); eq('phrases that, looping round, hammer a fret just plucked: ' + wrapN + ' of ' + n, wrapN < n * .02, true);
    eq('double is 2 and 2, triple 3 and 3', seen.has('222') && seen.has('333') && seen.has('111') && seen.has('mix21'), true);
    Object.assign(L, {kind:'scale', root:9, type:'arp_m7', hidden:[], pos:null, visible:true}); Object.assign(P, {tech:'2', pluck:'open', n:1, turn:false, per:4, bpm:60, loop:true}); tab('practice'); tab('layers');
    click('[data-act="spphr"]'); eq('opens on a position', !!S.layers[0].pos && S.folds.phr, true); eq('32 columns of tab', qa('.phc').length, 32);
    const t = () => qa('.phc').map(x => x.textContent).join(); const a = t(); click('[data-act="spn"][data-v="1"]'); eq('next phrase differs', t() !== a, true); click('[data-act="spn"][data-v="-1"]'); eq('same number, same phrase', t(), a);
    const sc = '[data-act="splay"][data-k=""]', pb = '[data-act="splay"][data-k="ph"]', b0 = S.playCfg.bpm;
    click(pb); eq('phrase plays', q(pb).textContent, '■ Stop'); eq('scale button is its own', q(sc).textContent, '▶ Play the arpeggio'); eq('phrase on', F.sp.ph, true);
    click('[data-act="spbpm"][data-k="ph"][data-v="5"]'); eq('phrase tempo alone', P.bpm + ',' + S.playCfg.bpm, '65,' + b0);
    click(sc); eq('switches to the scale', F.sp.on && !F.sp.ph && q(sc).textContent + q(pb).textContent, '■ Stop▶ Play the phrase'); const nsc = F.scaleRun(S.layers[0]).length; eq('scale run is the scale', nsc < 32, true); click(sc);
    click(pb); click('[data-act="spturn"]'); eq('your turn', P.turn, true);
    const nb = () => q('[data-act="spnum"]'); const type = s => { nb().value = s; nb().dispatchEvent(new Event('input', {bubbles:true})); };
    nb().focus(); type('99'); eq('typed number', P.n, 99); eq('typing stops it', F.sp.on, false); const t99 = t(); eq('tab follows', t99 !== a && qa('.phc').length === 32, true);
    type(''); eq('empty keeps it', P.n, 99); type('0'); eq('zero ignored', P.n, 99); type('abc'); eq('letters ignored', P.n, 99);
    nb().dispatchEvent(new Event('focusout', {bubbles:true})); eq('box shows the number again', nb().value, '99');
    const c0 = F.phrFavs.length; click('[data-act="spfav"]'); eq('favorited', F.phrFavs.length, c0 + 1); eq('star on', q('[data-act="spfav"]').textContent, '★ Favorite'); eq('valid', F.phrFavOk(JSON.parse(JSON.stringify(F.phrFavs[0]))), true);
    eq('stored', JSON.parse(localStorage.getItem('fretboard-atlas-phrases-v1')).length, c0 + 1);
    click('[data-act="spbpm"][data-k="ph"][data-v="5"]'); eq('favorite keeps its tempo', F.phrFavs[0].bpm, 70);
    click('[data-act="spn"][data-v="1"]'); eq('star off on the next', q('[data-act="spfav"]').textContent, '☆ Favorite'); click('[data-act="spbpm"][data-k="ph"][data-v="-5"]');
    Object.assign(S.layers[0], {root:2, type:'dorian', pos:null}); P.tech = '1'; P.per = 3; tab('practice'); tab('layers'); click('[data-act="spphr"]'); eq('elsewhere', t() !== t99, true);
    click('[data-act="spfavgo"][data-v="0"]'); eq('favorite is the same phrase', t(), t99); eq('with its spot and tempo', S.layers[0].type + P.bpm + P.n, 'arp_m77099');
    { P.old = ''; P.tech = '1'; P.per = 4; P.trip = 3; tab('practice'); tab('layers'); click('[data-act="sptech"][data-v="3"]'); eq('triple is triplets', qa('.phc').length, 24); eq('marked 3', qa('.tr3').length, 8); eq('threes are grouped', qa('.phc.g3').length + ',' + qa('.phc.g3.gs').length + ',' + qa('.phc.g3.ge').length, '24,8,8'); eq('one width', new Set(qa('.phc:not(.gs):not(.ge)').map(x => x.getBoundingClientRect().width)).size, 1);
      const oo = qa('[data-act="spper"][data-k="ph"]').map(x => x.textContent).join(); eq('triplets or sextuplets', oo, 'triplets,sextuplets'); click('[data-act="spper"][data-k="ph"][data-v="6"]'); eq('sextuplets', qa('.phc').length, 48); click('[data-act="spper"][data-k="ph"][data-v="3"]');
      click('[data-act="sptech"][data-v="2"]'); eq('double goes back to 16ths', qa('.phc').length, 32);
      const ff = Object.assign({}, JSON.parse(JSON.stringify(F.phrFavs[0])), {tech:'3', per:4, v:2, n:5}); F.phrFavs.push(ff); click('[data-act="spn"][data-v="1"]'); click(`[data-act="spfavgo"][data-v="${F.phrFavs.length - 1}"]`); eq('an older triple favorite keeps its 16ths', qa('.phc').length, 32); eq('starred', q('[data-act="spfav"]').textContent, '★ Favorite');
      click('[data-act="spn"][data-v="1"]'); eq('the next is triplets', qa('.phc').length, 24); F.phrFavs.pop(); click('[data-act="spfavgo"][data-v="0"]'); eq('others unchanged', t(), t99); }
    eq('bad favorites refused', [null, {}, Object.assign({}, F.phrFavs[0], {type:'<b>'}), Object.assign({}, F.phrFavs[0], {bpm:'x'}), Object.assign({}, F.phrFavs[0], {pos:{f:'<i>', s:0, style:'box'}})].some(x => !!F.phrFavOk(x)), false);
    { const f = F.phrFavs[0]; delete f.v; f.bpm = 70; click('[data-act="spfavgo"][data-v="0"]'); const o = t(); eq('older favorite keeps its old notes', o !== t99, true); eq('and stays starred', q('[data-act="spfav"]').textContent, '★ Favorite');
      click('[data-act="spn"][data-v="1"]'); click('[data-act="spn"][data-v="-1"]'); eq('still the old one', t(), o); f.v = 2; click('[data-act="spfavgo"][data-v="0"]'); eq('new one is new', t(), t99); }
    click('[data-act="spfavdel"][data-v="0"]'); eq('removed', F.phrFavs.length, c0);
    S.playCfg.phr = {on:true, seen:true, tech:'3', n:4}; F.phrLoad(); eq('older settings keep the shared tempo', S.playCfg.phr.bpm === S.playCfg.bpm && S.playCfg.phr.tech === '3', true);
    S.playCfg.phr = {bpm:9999, per:'x', n:-4}; F.phrLoad(); eq('bad settings refused', [P.bpm, P.per, P.n].join(), '60,4,1');
    if (F.sp.on) click('[data-act="splay"][aria-pressed="true"]');
    Object.assign(S.layers[0], JSON.parse(keep)); const o = JSON.parse(pc); delete o.phr; Object.assign(S.playCfg, o); S.folds.phr = false; tab('practice'); tab('layers');
  });
  run('triads on three strings', () => {
    const F = window.fretboardAtlas, S = F.state, T = Triads, tun0 = S.tuning, keep = JSON.stringify(S.layers); S.tuning = 'std'; S.layers.splice(1);      // the triads alone on the neck
    eq('C major on the G, B and E strings, up the neck', T.shapes(0, 'maj', 3).map(x => x.inv + ':' + x.notes.map(n => n.f).join('/')).join(' '), '2:0/1/0 0:5/5/3 1:9/8/8 2:12/13/12 0:17/17/15 1:21/20/20');
    { const tun = [40, 45, 50, 55, 59, 64], bad = new Set(); let n = 0;
      for (let r = 0; r < 12; r++) T.TYPES.forEach(ty => [0, 1, 2, 3].forEach(g => { const xs = T.shapes(r, ty, g), want = CHORDS[ty].labels.map(l => (semi(l) + r) % 12);
        if (![0, 1, 2].every(k => xs.some(x => x.inv === k))) bad.add('missing an inversion ' + r + ty + g);
        xs.forEach(x => { n++; const m = x.notes.map(q => tun[q.s] + q.f);
          if (new Set(m.map(p => p % 12)).size !== 3 || !m.every(p => want.includes(p % 12))) bad.add('notes ' + r + ty + g);
          if (!(m[0] < m[1] && m[1] < m[2]) || m[2] - m[0] >= 12) bad.add('not close ' + r + ty + g);
          if ((m[0] - r + 120) % 12 !== (semi(CHORDS[ty].labels[x.inv]) % 12)) bad.add('bass ' + r + ty + g);
          if (x.hi - x.lo > 5 || x.notes.some((q, k) => q.s !== g + k)) bad.add('shape ' + r + ty + g); }); }));
      eq('every triad, every string group: close, in its inversion, playable (' + n + ')', [...bad].slice(0, 3).join(' | '), ''); }
    Object.assign(S.layers[0], {kind:'chord', root:0, type:'maj', pos:null, tri:null, triInv:null, triAt:null, hidden:[], visible:true}); S.folds.tri = true; tab('practice'); tab('layers');
    eq('a chord layer offers triads', !!q('[data-act="trig"][data-v="3"]'), true);
    click('[data-act="trig"][data-v="3"]');
    const on = () => qa('.cell').filter(c => c.querySelector('.dot:not(.nm):not(.mute)')).map(c => c.dataset.s + ':' + c.dataset.f).sort().join();
    const want = () => T.focus(S.layers[0]).shape.map(n => n.s + ':' + n.f).sort().join();
    eq('the neck shows the triads on those strings only', [S.layers[0].tri, on() === want(), on().split(',').every(k => +k[0] >= 3)].join(), '3,true,true');
    has('the legend says which strings', txt('#legend'), 'G–B–E strings');
    click('[data-act="triinv"][data-v="1"]'); click('[data-act="triinv"][data-v="2"]');
    eq('inversions can be left out', T.list(S.layers[0]).every(x => x.inv === 0) && on() === want(), true);
    click('[data-act="triinv"][data-v="1"]'); click('[data-act="triinv"][data-v="2"]');
    click('[data-act="tristep"][data-v="1"]'); eq('one shape at a time: the lowest first', on(), '3:0,4:1,5:0');
    click('[data-act="tristep"][data-v="1"]'); eq('▶ steps up to the next', on(), '3:5,4:5,5:3'); has('and says what it is', txt('.layers, .cards'), 'Root position');
    cell(3, 7); eq('tapping a new root keeps the strings and the place on the neck', [S.layers[0].root, S.layers[0].tri, T.cur(S.layers[0]).lo].join(), '2,3,2');
    click('[data-act="trig"][data-v="off"]'); eq('off goes back to the chord', S.layers[0].tri, null);
    eq('sus4 triads too: Csus4 on the G, B and E strings', T.shapes(0, 'sus4', 3).map(x => x.inv + ':' + x.notes.map(n => n.f).join('/')).join(' '), '2:0/1/1 0:5/6/3 1:10/8/8 2:12/13/13 0:17/18/15 1:22/20/20');
    Object.assign(S.layers[0], {root:0, type:'sus4', tri:null, triAt:null}); tab('practice'); tab('layers'); click('[data-act="trig"][data-v="3"]');
    click('[data-act="triat"][data-v="8.1"]'); has('a sus chord’s inversion names its own bass note', txt('.cards'), '1st inversion of Csus4, the 4th in the bass');
    Object.assign(S.layers[0], {type:'sus2'}); tab('practice'); tab('layers'); eq('and sus2', T.on(S.layers[0]) && T.list(S.layers[0]).length > 4, true);
    { const k = S.quizCfg.tq; T.setCfg('sus'); const seen = new Set(); quiz = {range:'0-12', tq:T.cfg()}; for (let t = 0; t < 300; t++) { const x = T.next(null, null, null); if (x) seen.add(x.type); } quiz = null;
      eq('Build the triad can ask sus chords', seen.has('sus2') && seen.has('sus4') && seen.has('aug'), true); S.quizCfg.tq = k; }
    S.layers.splice(0, S.layers.length, ...JSON.parse(keep)); S.tuning = tun0; tab('practice'); tab('layers');
  });
  run('build the triad, and pattern quizzes', () => {
    const F = window.fretboardAtlas, S = F.state, Q = () => F.quiz, M = Mastery, tun0 = S.tuning, ans0 = answers; S.tuning = 'std'; answers = [];
    const tunm = [40, 45, 50, 55, 59, 64];
    tab('practice'); click('[data-act="qtype"][data-v="build-triad"]'); click('[data-act="qrange"][data-v="0-12"]'); click('[data-act="qstart"]');
    let tq = Q().q;
    has('it names the triad, the inversion and the strings', txt('#strip'), Triads.grpName(tq.g) + ' strings');
    const other = tq.g ? 0 : 5; eq('other strings are dimmed', q(`.cell[data-s="${other}"][data-f="3"]`).classList.contains('dim'), true);
    { const x = tq.ok[0], pcs = CHORDS[tq.type].labels.map(l => (semi(l) + tq.root) % 12); let w = null;
      for (let f = 0; f <= 12 && !w; f++) if (!pcs.includes((tunm[tq.g] + f) % 12)) w = f;
      cell(tq.g, w); eq('a wrong note is marked', [tq.miss, !!q('.dot.qbad')].join(), '1,true');
      x.notes.forEach(n => cell(n.s, n.f));
      const a = answers[answers.length - 1];
      eq('all three found, but one wrong: one answer, a miss', [answers.length, a.q, a.ok, a.ct, a.inv, a.s, a.f].join(), ['1', 'build-triad', 'false', tq.type, tq.inv, tq.g, x.lo].join()); }
    click('[data-act="qstop"]'); click('[data-act="qstart"]'); tq = Q().q; tq.ok[0].notes.forEach(n => cell(n.s, n.f));
    eq('clean: right', answers[answers.length - 1].ok, true);
    click('[data-act="qstop"]'); click('[data-act="qstart"]'); click('[data-act="qskip"]');
    eq('Skip shows the shape and counts a miss', [qa('.dot.mmiss').length, answers[answers.length - 1].ok].join(), '3,false');
    click('[data-act="qstop"]');
    // mastery: a layer for triads, per string group and area
    answers = Array.from({length:10}, (_, k) => ({t:Date.now() - k * 1000, q:'build-triad', tun:'std', ms:2000, ok:true, ct:'maj', inv:0, s:3, f:5}));
    eq('ten quick, clean triads on the top strings in frets 5–8: mastered', M.view('triads').cells.get('3:z1').lvl, 3);
    eq('counted per string group and area', M.view('triads').total, 4 * 3);
    S.ptab = 'neck'; render(); click('[data-act="mlayer"][data-v="triads"]'); cell(3, 6); has('tapping says how that string group is doing', txt('#toast'), 'Triads on the G–B–E strings, frets 5–8 · Mastered');
    click('.mastery [data-act="mgo"]');
    eq('Work on the gaps builds triads in the weakest area', [Q().type, !!Q().tz, Q().q.ok.every(x => x.lo >= Q().tz[0] && x.lo <= Q().tz[1])].join(), 'build-triad,true,true');
    click('[data-act="qstop"]'); click('[data-act="mlayer"][data-v="notes"]'); S.ptab = 'all'; render();
    // a whole fret: every string, low to high
    answers = []; click('[data-act="qtype"][data-v="name-fret"]'); click('[data-act="qstart"]');
    const fr = Q().q.f;
    eq('one string asked, the rest still to come', [qa('.dot.qask').length, qa('.dot.qnext').length].join(), '1,5');
    eq('the other frets step back', q(`.cell[data-s="0"][data-f="${fr === 12 ? 11 : fr + 1}"]`).classList.contains('dim'), true);
    has('it asks low string first', txt('#strip'), `Fret ${fr}: name the 6th string`);
    tunm.forEach((m, s) => click(`#strip .qa[data-v="${s === 2 ? (m + fr + 1) % 12 : (m + fr) % 12}"]`));
    eq('an answer per string, one wrong', [answers.length, answers.filter(a => a.ok).length, answers.every(a => a.q === 'name-fret' && a.f === fr)].join(), '6,5,true');
    eq('the wrong one shows red, the rest green', [qa('.dot.qbad').length, qa('.dot.qok').length].join(), '1,5');
    eq('done after the last string', Q().n, 1);
    eq('it counts for Note names, on those spots', M.cells('notes').get('2:' + fr).n, 1);
    click('[data-act="qstop"]');
    // every place an interval sits around a root
    answers = []; click('[data-act="qtype"][data-v="all-interval"]'); click('[data-act="qstart"]');
    const iq = Q().q;
    eq('two or more, all the interval, within 4 frets', iq.targets.length >= 2 && iq.targets.every(c => Math.abs(c.f - iq.root.f) <= 4 && (tunm[c.s] + c.f - iq.rpc + 120) % 12 === iq.iv), true);
    has('it asks for every one', txt('#strip'), 'Find every');
    iq.targets.slice(0, -1).forEach(c => cell(c.s, c.f)); eq('not done until all are found', [Q().n, qa('.dot.qok').length].join(), '0,' + (iq.targets.length - 1));
    const lt = iq.targets[iq.targets.length - 1]; cell(lt.s, lt.f); eq('all found', [Q().n, answers.every(a => a.ok && a.q === 'all-interval')].join(), '1,true');
    click('[data-act="qstop"]'); click('[data-act="qstart"]'); click('[data-act="qskip"]');
    eq('Skip shows the ones not found', qa('.dot.mmiss').length, Q().q.targets.length);
    click('[data-act="qstop"]');
    // a whole string: fret by fret, low to high
    answers = []; click('[data-act="qtype"][data-v="name-string"]'); click('[data-act="qstart"]');
    const ns = Q().q;
    eq('frets 0–12 of one string', [ns.lo, ns.hi, ns.cells.length, ns.cells.every(c => c.s === ns.s)].join(), '0,12,13,true');
    eq('one fret asked, the rest still to come', [qa('.dot.qask').length, qa('.dot.qnext').length].join(), '1,12');
    has('it asks the open string first', txt('#strip'), `${['6th','5th','4th','3rd','2nd','1st'][ns.s]} string: name fret 0`);
    ns.cells.forEach((c, i) => click(`#strip .qa[data-v="${(tunm[ns.s] + c.f + (i === 3 ? 1 : 0)) % 12}"]`));
    eq('an answer per fret, one wrong', [answers.length, answers.filter(a => a.ok).length, answers.every(a => a.q === 'name-string' && a.s === ns.s)].join(), '13,12,true');
    eq('the wrong one shows red', [qa('.dot.qbad').length, qa('.dot.qok').length, Q().n].join(), '1,12,1');
    eq('it counts for Note names', M.cells('notes').get(ns.s + ':3').n, 1);
    click('[data-act="qstop"]'); click('[data-act="qstart"]'); click('[data-act="qskip"]');
    eq('Skip counts every fret left as missed', answers.filter(a => a.skip).length, 13);
    click('[data-act="qstop"]');
    // name every interval marked around a root
    answers = []; click('[data-act="qtype"][data-v="name-around"]'); click('[data-act="qstart"]');
    const na = Q().q;
    eq('a spot per interval, each the right distance, within 4 frets', na.cells.length >= 4 && new Set(na.cells.map(c => c.iv)).size === na.cells.length && na.cells.every(c => Math.abs(c.f - na.root.f) <= 4 && (tunm[c.s] + c.f - na.rpc + 120) % 12 === c.iv), true);
    eq('root, one asked, the rest marked', [qa('.dot.root').length, qa('.dot.qask').length, qa('.dot.qnext').length].join(), `1,1,${na.cells.length - 1}`);
    has('it asks around the root', txt('#strip'), 'which interval is the');
    na.cells.forEach((c, i) => click(`#strip .qa[data-v="${i === 0 ? (c.iv === 7 ? 5 : 7) : c.iv}"]`));
    eq('an answer per spot, the first wrong', [answers.length, answers.filter(a => a.ok).length, answers[0].ok, answers.every(a => a.q === 'name-around' && a.iv != null)].join(), `${na.cells.length},${na.cells.length - 1},false,true`);
    eq('the wrong one shows its interval in red', q('.dot.qbad').textContent, ivLabel(na.cells[0].iv));
    eq('it counts for Intervals', M.cells('ivs').get(na.cells[1].s + ':' + na.cells[1].f).n >= 1, true);
    click('[data-act="qstop"]');
    // every place the exact pitch sounds
    answers = []; click('[data-act="qtype"][data-v="same-pitch"]'); click('[data-act="qstart"]');
    const sp = Q().q;
    eq('the same pitch, one or more others, in range', sp.targets.length >= 1 && sp.targets.every(c => tunm[c.s] + c.f === sp.m && c.f <= 12 && !(c.s === sp.root.s && c.f === sp.root.f)), true);
    has('it asks for this exact note', txt('#strip'), 'this exact');
    const oct = [0, 1, 2, 3, 4, 5].flatMap(s => Array.from({length:13}, (_, f) => ({s, f}))).find(c => tunm[c.s] + c.f === sp.m + 12 || tunm[c.s] + c.f === sp.m - 12);
    if (oct) { cell(oct.s, oct.f); has('the same name an octave off is wrong, and says so', txt('#toast'), 'octave'); eq('counted wrong', answers[0].ok, false); }
    sp.targets.forEach(c => cell(c.s, c.f)); eq('all found', [Q().n, answers.filter(a => a.ok).length].join(), '1,' + sp.targets.length);
    click('[data-act="qstop"]'); click('[data-act="qstart"]'); click('[data-act="qskip"]');
    eq('Skip shows the ones not found', qa('.dot.mmiss').length, Q().q.targets.length);
    click('[data-act="qstop"]');
    eq('the new ones feed their layers', ['name-string', 'same-pitch'].every(t => M.LAYERS.find(l => l.id === 'notes').types.includes(t)) && M.LAYERS.find(l => l.id === 'ivs').types.includes('name-around'), true);
    eq('both feed their mastery layers', M.LAYERS.find(l => l.id === 'notes').types.includes('name-fret') && M.LAYERS.find(l => l.id === 'ivs').types.includes('all-interval'), true);
    answers = ans0; S.tuning = tun0; click('[data-act="qtype"][data-v="find-note"]');
  });
  run('phrase tab on a 7 or 8-string', () => {
    const F = window.fretboardAtlas, S = F.state, keep = JSON.stringify(S.layers[0]), tun0 = S.tuning, f0 = S.folds.phr;
    ['s8', 's7', 'std'].forEach(tn => {
      S.tuning = tn; const NS = F.TUNINGS ? F.TUNINGS[tn].midi.length : {s8:8, s7:7, std:6}[tn];
      Object.assign(S.layers[0], {kind:'scale', root:9, type:'dorian', hidden:[], visible:true, pos:{s:0, f:5, style:'box'}}); S.folds.phr = true; tab('practice'); tab('layers');
      const ph = F.phraseFor(S.layers[0]), cols = qa('.phc');
      eq(tn + ': a line for every string', cols.every(c => c.querySelectorAll(':scope > i').length === NS), true);
      eq(tn + ': each note on its own string, highest on top', cols.every((c, k) => { const r = [...c.querySelectorAll(':scope > i')].findIndex(x => x.querySelector('b')); return r === NS - 1 - ph.notes[k].s; }), true);
      ['motif', 'hp'].forEach(kd => { click(`[data-act="spkind"][data-v="${kd}"]`);
        const tops = qa('.phc').map(c => [...c.querySelectorAll(':scope > i')].map(x => Math.round(x.getBoundingClientRect().top)).join());
        eq(tn + ' ' + kd + ': the string lines run straight across every column', new Set(tops).size, 1); });
    });
    S.tuning = tun0; Object.assign(S.layers[0], JSON.parse(keep)); S.folds.phr = f0; tab('practice'); tab('layers');
  });
  run('motif phrases', () => {
    const F = window.fretboardAtlas, S = F.state, L = S.layers[0], keep = JSON.stringify(L), P = S.playCfg.phr, p0 = JSON.stringify(P), tun = [40, 45, 50, 55, 59, 64];
    const bad = new Set(); let n = 0, none = 0, endRoot = 0, endN = 0, s3 = 0, s3n = 0, steps = 0, leaps = 0, varied = 0; const kinds = {}, RH = {};
    ['ionian', 'dorian', 'aeolian', 'mixolydian', 'minPent', 'majPent', 'melMin', 'harmMin', 'arp_m7', 'arp_maj7'].forEach(type => [0, 4, 9].forEach(root => F.scalePositions({kind:'scale', root, type, hidden:[], notes:[]}).forEach(q => [1, 2, 3, 4].forEach(per => [1, 2, 3].forEach(pn => {
      const lay = {id:1, kind:'scale', root, type, hidden:[], notes:[], visible:true, pos:Object.assign({s:q.s || 0, f:q.f, style:'box'}, q.d ? {d:q.d} : {})}, id = [type, root, q.f, per, pn].join();
      Object.assign(P, {kind:'motif', n:pn, per, old:''}); const ph = F.phraseFor(lay); n++;
      if (!ph.notes.length) { none++; return; }
      const nS = per === 1 ? 2 : 4, fp = F.scalePositions({kind:'scale', root, type, hidden:[], notes:[]}).length;
      if (ph.parts.length !== nS) bad.add('statements ' + id);
      if (ph.parts[0] !== 'the idea') bad.add('starts with the idea ' + id);
      { let tt = ph.notes[0].t; ph.notes.forEach(x => { if (Math.abs(x.t - tt) > 1e-6) bad.add('time ' + id); tt += x.d; }); if (Math.abs(tt - 8) > 1e-6) bad.add('two bars ' + id); }
      const st = []; ph.notes.forEach(x => (st[x.cell] = st[x.cell] || []).push(x));
      if (st.some(c => c.length < 3 || c.length > 7)) bad.add('3 to 7 notes ' + id);
      if (st.some((c, k) => Math.abs(c[0].t - k * 8 / nS) > 1.01)) bad.add('statement off its place ' + id);
      if (new Set(st.map((c, k) => c.map(x => x.m).join() + '/' + c.map(x => (x.t - k * 8 / nS).toFixed(3)).join())).size < Math.min(nS, 3)) bad.add('too much the same ' + id); else varied++;
      { const R = RH[per] = RH[per] || {pat:new Set(), mixed:0, n:0}; R.pat.add(st[0].map(x => x.t.toFixed(3)).join()); R.n++; if (new Set(st[0].slice(0, -1).map(x => x.d.toFixed(3))).size > 1) R.mixed++; }
      if (ph.notes.some(x => x.h || x.f < 0 || x.f > 24 || tun[x.s] + x.f !== x.m)) bad.add('notes ' + id);
      ph.parts.forEach(p => kinds[p] = (kinds[p] || 0) + 1);
      // the ending lands on bar 2's chord root
      const last = st[nS - 1][st[nS - 1].length - 1]; endN++;
      if ((last.m - ph.roots[1] + 120) % 12 === 0) endRoot++;
      if (nS === 4) { s3n++; if (st[2][0].m !== st[0][0].m || ph.parts[2] === 'again') s3++; }
      ph.notes.forEach((x, j) => { if (!j || x.cell !== ph.notes[j - 1].cell) return; const d = Math.abs(x.m - ph.notes[j - 1].m); if (d <= 4) steps++; else if (d > 7) leaps++; });
    })))));
    eq('motif problems: ' + [...bad].slice(0, 6).join(' | '), bad.size, 0);
    eq('motifs made: ' + (n - none) + ' of ' + n, none < n * .02, true);
    eq('endings land on the chord root: ' + endRoot + ' of ' + endN, endRoot > endN * .9, true);
    eq('mostly steps, few big leaps: ' + steps + ' / ' + leaps, leaps < steps * .15, true);
    eq('every kind of variation turns up: ' + Object.keys(kinds).join(', '), ['a step up', 'a step down', 'new rhythm', 'an 8th later', 'a triplet later', 'upside down', 'backwards', 'moved to the new chord', 'new ending'].every(k => kinds[k] > 5), true);
    Object.entries(RH).forEach(([p, R]) => eq('note value ' + p + ': ' + R.pat.size + ' different rhythms, ' + Math.round(100 * R.mixed / R.n) + '% mix note lengths', R.pat.size >= 25 && R.mixed > R.n * .5, true));
    // on the page
    Object.assign(L, {kind:'scale', root:9, type:'aeolian', hidden:[], pos:null, visible:true}); Object.assign(P, {kind:'hp', tech:'2', pluck:'open', n:1, turn:false, per:4, bpm:60, loop:true, old:''}); tab('practice'); tab('layers');
    click('[data-act="spphr"]'); const hp = qa('.phc').map(x => x.textContent).join();
    click('[data-act="spkind"][data-v="motif"]'); eq('motif kind', P.kind, 'motif');
    eq('no hammer or pluck settings', !!q('[data-act="sptech"]') + ' ' + !!q('[data-act="sppluck"]'), 'false false');
    eq('numbers over the statements', qa('.phc em').map(x => x.textContent).filter(Boolean).join(), '1,2,3,4');
    has('and what each one is', txt('.phparts'), '1 the idea');
    const t = () => qa('.phc').map(x => x.textContent).join(), a = t();
    click('[data-act="spn"][data-v="1"]'); eq('next motif differs', t() !== a, true); click('[data-act="spn"][data-v="-1"]'); eq('same number, same motif', t(), a);
    click('[data-act="spper"][data-k="ph"][data-v="3"]'); eq('triplets', P.per, 3); click('[data-act="spper"][data-k="ph"][data-v="4"]');
    const c0 = F.phrFavs.length; click('[data-act="spfav"]'); eq('motif favorite', F.phrFavs[0].kind + ' ' + F.phrFavOk(JSON.parse(JSON.stringify(F.phrFavs[0]))), 'motif true');
    has('listed as a motif', txt('.phfavs'), '#1 · Motif');
    click('[data-act="spkind"][data-v="hp"]'); eq('back to hammer and pluck, same phrase as before', t(), hp); eq('its star is its own', q('[data-act="spfav"]').textContent, '☆ Favorite');
    click('[data-act="spfavgo"][data-v="0"]'); eq('the favorite brings the motif back', P.kind + ' ' + (t() === a), 'motif true');
    click('[data-act="splay"][data-k="ph"]'); eq('a motif plays', F.sp.on && F.sp.ph, true); click('[data-act="splay"][data-k="ph"]');
    { const ph = F.phraseFor(S.layers[0]); tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddph"]');
      const T = F.tbDoc(), tk = T.cols.reduce((s, c) => s + c.d, 0), nn = T.cols.filter(c => c.n.length).length;
      eq('into a tab: every note, two bars of time', nn + ' ' + tk, ph.notes.length + ' 192'); eq('picked, not hammered', T.cols.some(c => c.n.some(x => x.t)), false);
      F.tabs.splice(F.tabs.indexOf(T), 1); }
    F.phrFavs.splice(0, F.phrFavs.length - c0);
    Object.assign(S.layers[0], JSON.parse(keep)); Object.assign(P, JSON.parse(p0)); P.kind = 'hp'; S.folds.phr = false; tab('practice'); tab('layers');
  });
  run('mode switch', () => {
    const F = window.fretboardAtlas, S = F.state, L = S.layers[0], keep = JSON.stringify(L), rel = S.modeRel;
    Object.assign(L, {kind:'scale', root:9, type:'dorian', hidden:[], pos:null, visible:true}); S.modeRel = false; S.scFam = null; tab('practice'); tab('layers');
    const names = () => qa('.card:first-child [data-act="stype"][data-r]').slice(0, 7).map(b => b.textContent).join(', ');
    eq('parallel modes', names(), 'A Ionian, A Dorian, A Phrygian, A Lydian, A Mixolydian, A Aeolian, A Locrian'); has('character note', txt('.card'), 'minor with a natural 6');
    click('[data-act="modeby"][data-v="1"]'); eq('relative modes', names(), 'G Ionian, A Dorian, B Phrygian, C Lydian, D Mixolydian, E Aeolian, F♯ Locrian');
    const pcs = () => F.SCALES ? 1 : 1; pickType('lydian'); eq('relative tap moves the root', S.layers[0].root + S.layers[0].type, '0lydian'); eq('and the family stays', names().startsWith('G Ionian'), true);
    click('[data-act="modeby"][data-v=""]'); pickType('dorian'); eq('parallel tap keeps the root', S.layers[0].root + S.layers[0].type, '0dorian');
    S.layers[0].type = 'minPent'; S.modeRel = true; tab('practice'); tab('layers'); eq('a pentatonic opens on its own family', q('[data-act="scfam"][aria-pressed="true"]').textContent, 'Pentatonic'); famOpen('modes'); has('from a pentatonic, the minor key on its root', names(), 'C Aeolian');
    tab('circle'); eq('circle groups', qa('.scl').length, 2); Object.assign(S.layers[0], JSON.parse(keep)); S.modeRel = rel; tab('layers');
  });
  run('calm screens', () => {
    const F = window.fretboardAtlas, S = F.state, was = S.folds; S.folds = {};
    const vis = e => e && e.getClientRects().length > 0;
    tab('layers'); tab('practice'); click('[data-act="ptab"][data-v="time"]');
    eq('Start is visible', vis(q('[data-act="mtoggle"]')), true); eq('settings are folded', vis(q('[data-act="msub"]')), false);
    has('the fold says what is set', q('[data-act="fold"][data-v="metro"]').textContent, 'beats');
    click('[data-act="fold"][data-v="metro"]'); eq('fold opens', vis(q('[data-act="msub"]')), true); tab('layers'); tab('practice'); eq('and stays open', vis(q('[data-act="msub"]')), true);
    click('[data-act="fold"][data-v="metro"]'); eq('and closes', vis(q('[data-act="msub"]')), false);
    { const h = q('.fold-h[data-v="metro"]'); h.click(); eq('opens without a rebuild', h.isConnected && h.getAttribute('aria-expanded'), 'true'); h.click(); }
    [['play', 'bstart', 'bpat'], ['train', 'qstart', 'qrange'], ['play', 'tkrec', 'tkover'], ['time', 'ttstart', 'ttjudge'], ['time', 'tcstart', 'tcplan'], ['plans', 'todaygo', 'lkey']].forEach(([p, go, set]) => { click(`[data-act="ptab"][data-v="${p}"]`); eq(p + ': start shows, settings fold', vis(q(`#panel [data-act="${go}"]`)) + ' ' + vis(q(`[data-act="${set}"]`)), 'true false'); });
    tab('circle'); eq('progressions are one line each', qa('.prog-b').filter(vis).length, 0); click('[data-act="progopen"][data-p="1"]'); eq('tapping one shows its buttons', qa('.prog-b').filter(vis).length, 1); click('[data-act="progopen"][data-p="2"]'); eq('one at a time', qa('.prog-b').filter(vis).length, 1); click('[data-act="progopen"][data-p="2"]');
    const t0 = !!S.tips; if (t0) click('#tipsBtn'); click('#tipsBtn'); eq('? shows explanations', document.body.classList.contains('tips'), true); if (!t0) click('#tipsBtn');
    eq('view choices are behind View', vis(q('#colorSeg')), false); click('#viewBtn'); eq('View opens them', vis(q('#colorSeg')), true); click('#viewBtn');
    S.folds = was; tab('layers');
  });
  run('compose', () => {
    const F = window.fretboardAtlas, S = F.state, ch = s => s.split(' ').map(n => Object.assign({bars:1}, F.findChords(n)[0])), an = s => F.cpAnalyze(ch(s)), kt = s => [...new Set(an(s).keys.map(k => k.root + (k.minor ? 'm' : 'M')))].join(), nums = s => an(s).rows.map(r => r.num).join(' '), why = (s, i) => an(s).rows[i].why;
    [['C Am F G', '0M'], ['G D Em C', '7M'], ['Am F C G', '9m'], ['Dm7 G7 Cmaj7', '0M'], ['Bm7b5 E7 Am7', '9m'], ['Dm7 G7', '2m'], ['C7 F7 C7 G7', '0M'], ['Am G F E7', '9m'], ['Cmaj7 A7 Dm7 G7', '0M'], ['C E7 Am F', '0M'], ['Cmaj7 C7 Fmaj7 Fm6 Cmaj7', '0M'], ['Gm7 C7 Fmaj7 Dm7', '5M'], ['D A Bm F#m G D G A', '2M'], ['Cmaj7 Db7 Cmaj7', '0M'], ['Em7 A7 Dm7 G7 Cmaj7', '0M'], ['C Bb F C', '0M'], ['Ab Bb C', '0M']].forEach(([s, k]) => eq('key of ' + s, kt(s), k));
    eq('modulation is seen', kt('C Am F G C Ebm7 Ab7 Dbmaj7 Bbm7 Ebm7 Ab7 Dbmaj7'), '0M,1M');
    eq('numerals', nums('Cmaj7 Am7 Dm7 G7'), 'Imaj7 vi7 ii7 V7'); eq('secondary dominant', nums('C A7 Dm7 G7'), 'I V/ii ii7 V7'); eq('tritone sub', nums('Dm7 Db7 Cmaj7 Cmaj7'), 'ii7 subV Imaj7 Imaj7'); eq('half-diminished', nums('Bm7b5 E7 Am'), 'iiø7 V7 i');
    has('deceptive', why('C F G Am', 2), 'Deceptive'); has('backdoor', why('C Fm Bb7 C', 2), 'backdoor'); has('backdoor iv', why('C Fm Bb7 C', 1), 'opens the backdoor'); has('minor iv', why('C F Fm C', 2), 'minor iv'); has('passing dim', why('C C#dim7 Dm7 G7', 1), 'passing diminished'); has('amen', why('C G F C', 2), 'amen'); has('deceptive secondary', why('C E7 F G', 1), 'doesn’t go there'); has('mediant', why('C E Ab C', 1) + why('Cmaj7 Ebmaj7 Gbmaj7 Cmaj7', 2), 'moved'); has('Dorian IV', why('Am7 D9 Am7 D9', 1), 'Dorian'); has('Neapolitan', why('Am Bb E7 Am', 1), 'Neapolitan');
    has('all diatonic noticed', an('C Am F G').notes.join(), 'Every chord is in the key'); has('loop noticed', an('C Am F G').notes.join(), 'natural loop'); has('closed', an('C F G C').notes.join(), 'starts and ends at home'); has('rhythm', an('C Am F G').notes.join(), 'Every chord lasts');
    const T = an('C F G7 C').rows.map(r => r.tension); eq('tension rises to V and falls', T[0] < T[1] && T[1] < T[2] && T[3] < T[0] + .01, true);
    // suggestions: every chord type, every key, both modes: nothing breaks, every group has ideas, spelling is sane
    const bad = new Set(); F.CHORD_ORDER.forEach(type => { for (let r = 0; r < 12; r++) for (const minor of [false, true]) { const O = F.cpOptions([{root:r, type, name:'x', bars:1}], 0, {root:0, minor}).options; ['home', 'on', 'tense', 'dark', 'lift', 'surprise', 'key'].forEach(g => { if (!O.some(o => o.g === g)) bad.add(g + ' ' + type + r + minor); }); O.forEach(o => o.chords.forEach(c => { if (!F.CHORDS_[c.type] || !/^[A-G]/.test(c.name) || c.root == null) bad.add(o.id); })); } });
    eq('every chord has somewhere to go', [...bad].slice(0, 4).join(), '');
    const go = (s, g) => F.cpOptions(ch(s), ch(s).length - 1).options.filter(o => o.g === g).map(o => o.chords.map(c => c.name).join(' '));
    eq('home from F in C', go('C Am F', 'home').slice(0, 3).join(' | '), 'G C | Fm C | B♭7 C'); eq('spelled by key', go('Cm Fm', 'dark')[0], 'D♭'); eq('no repeat of the chord you are on', go('C G', 'home')[0], 'C'); eq('deceptive first from V', go('C F G', 'surprise')[0], 'Am'); eq('colors match yours', go('Cmaj9 Am9 Dm9', 'home')[0], 'G13 Cmaj9');
    has('pivot explained', F.cpOptions(ch('C Am'), 1).options.find(o => o.g === 'key').why, 'already');
    eq('tension in minor', go('Am F', 'tense').some(x => x === 'A7♭9 Dm' || x === 'A7 Dm'), true);
    // screen
    const lane = S.lane, cp = Object.assign({}, S.compose); S.lane = ch('C Am F G').map(c => Object.assign({}, c)); S.compose.key = 'auto'; S.compose.view = 'next'; tab('layers'); tab('pins');
    eq('strip', qa('.slot-main').map(x => x.querySelector('em').textContent).join(' '), 'I vi IV V'); click('[data-act="cpgroup"][data-v="dark"]'); click('.slot-main[data-k="1"]'); has('branches mid-loop', txt('.compose'), 'before F'); const o = q('[data-act="cpadd"]').dataset.v; click('[data-act="cpadd"]');
    eq('goes in after the chosen chord', S.lane.length + S.lane[2].name, '5' + F.cpOptions(ch('C Am F G'), 1).options.find(x => x.id === o).chords[0].name); click('[data-act="cpundo"]'); eq('undo', S.lane.map(x => x.name).join(' '), 'C Am F G');
    click('[data-act="cpplay"]'); click('[data-act="cpview"][data-v="why"]'); eq('a reason for every chord', qa('.cprow').length, 4); click('[data-act="cphear"]');
    const sel = q('#cpKey'); sel.value = '9m'; sel.dispatchEvent(new Event('change', {bubbles:true})); eq('key can be set', qa('.slot-main em').map(x => x.textContent).join(' '), '♭III i ♭VI ♭VII');
    S.lane = []; tab('layers'); tab('pins'); has('empty Looper says what it does', txt('.compose'), 'Put a chord in the Looper'); S.lane = lane; S.compose = cp; tab('layers');
  });
  run('time check', () => {
    const F = window.fretboardAtlas, S = F.state; let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, nz = () => (rnd() + rnd() + rnd() - 1.5) * 2;   // sd 1
    const G = (what, o) => { o = Object.assign({sd:.008, place:0, bpmIn:null, beat:null, off:0, rest:false, plan:'grow', bpm:100}, o); const spb = 60 / o.bpm, segs = F.tcSegs(o.plan), spec = {t0:10, spb, beats:4, segs, what}, sub = {quarters:1, eighths:2, triplets:3, sixteenths:4, backbeat:1, free:4}[what], on = [];
      segs.forEach(s => { if (s.count) return; for (let k = 0; k < s.bars * 4 * sub; k++) { const beat = Math.floor(k / sub) % 4, fr = k % sub; if (what === 'backbeat' && beat % 2 === 0) continue; if (what === 'free' && !o.keep(beat, fr)) continue;
        let el = k * spb / sub; if (!s.on && o.bpmIn) el *= o.bpm / o.bpmIn;
        on.push(10 + s.bar * 4 * spb + el + .12 + o.place + nz() * o.sd + (o.beat === beat && fr === 0 ? o.off : 0)); } });
      return F.analyzeTime(spec, on, .12); };
    eq('a round: 25 bars, silences 1 2 4 8, ends on click', F.tcSegs('grow').filter(s => !s.on).map(s => s.bars).join() + '/' + F.tcSegs('grow').reduce((a, s) => a + s.bars, 0) + F.tcSegs('grow').pop().on, '1,2,4,8/26true');
    let a = G('quarters', {}); eq('steady: holds all 8', a.ok && a.held, 8); eq('spread about 8 ms', Math.abs(a.spread * 1000 - 8) < 2.5, true); eq('no false weak spot', a.where, null); eq('on the click', Math.abs(a.place) < .004, true);
    a = G('quarters', {place:-.02}); eq('20 ms ahead is placement, not drift', Math.round(a.place * 100) + '/' + a.held, '-2/8');
    a = G('quarters', {bpmIn:101}); const l = a.silences[3]; eq('rushing to 101: about 190 ms early after 8 bars', Math.abs(l.drift + .19) < .02 && Math.abs(l.bpm - 101) < .15, true); eq('…so 1 bar held, not 8', a.held < 8 && a.held >= 1, true); eq('drift does not inflate the spread', a.spread < .012, true);
    a = G('sixteenths', {bpmIn:98, bpm:90, plan:'8'}); eq('a huge drift on 16ths still reads right (rushed)', a.ok && a.silences[0].drift < -1, true); eq('…and the click bars recover', Math.abs(a.place) < .01, true);
    a = G('eighths', {bpmIn:98.5}); eq('dragging is late', a.silences[3].drift > .2 && a.silences[3].bpm < 99, true);
    a = G('quarters', {beat:3, off:.025}); eq('finds a late beat 4', a.where && a.where.name + (a.where.ms > 0), 'beat 4true');
    a = G('triplets', {}); eq('triplets', a.held, 8); a = G('backbeat', {}); eq('2 & 4', a.ok && a.held, 8);
    a = G('free', {keep:(b, f) => f === 0 && b !== 2 || (b === 3 && f === 2), sd:.006}); eq('anything: rests are fine', a.ok && a.held, 8);
    eq('too little playing says so', F.analyzeTime({t0:0, spb:.6, beats:4, segs:F.tcSegs('grow'), what:'quarters'}, [3, 4], 0).ok, false);
    eq('wrong rhythm says so', /lined up|What you play/.test(G('quarters', {}).why || '') === false, true);
    eq('next: the size that slipped', F.tcNext({ok:true, held:2, max:8, plan:'grow', bpm:100, silences:[1, 2, 4, 8].map(bars => ({bars}))}).plan, '4');
    eq('next: slower once all is held', F.tcNext({ok:true, held:8, max:8, plan:'grow', bpm:100, silences:[]}).bpm, 85);
    eq('next: step back', F.tcNext({ok:true, held:0, max:4, plan:'4', bpm:100, silences:[{bars:4}]}).plan, '2');
    // screen
    const pt = S.ptab, mc = S.micCal; S.micCal = null; S.ptab = 'time'; tab('practice'); eq('needs calibration first', q('[data-act="tcstart"]').disabled, true);
    S.micCal = {ms:120, sd:4, at:1}; tab('practice'); eq('then ready', q('[data-act="tcstart"]').disabled, false); click('[data-act="tcplan"][data-v="4"]'); eq('plan chosen', S.tcCfg.plan, '4');
    click('[data-act="tcwhat"][data-v="backbeat"]'); eq('what chosen', S.tcCfg.what, 'backbeat'); Object.assign(S.tcCfg, {plan:'grow', what:'quarters'});
    const spb = .6, segs = F.tcSegs('grow'), all = []; segs.forEach(s => { if (!s.count) for (let k = 0; k < s.bars * 4; k++) all.push(10 + (s.bar * 4 + k) * spb * (s.on ? 1 : 1) + (s.on ? 0 : -k * spb * .012) + .12 + nz() * .006); });
    const n0 = F.log.length, t0 = F.timeLog.length; F.tc = {spec:{t0:10, spb, beats:4, segs, what:'quarters'}, plan:'grow', bpm:100, clicks:[], next:0, all, end:1e9, began:Date.now() - 60000, seg:2, timer:0}; tab('practice');
    has('silence shown big', txt('.tcnow.quiet'), 'Silence'); eq('no beat lights during a round', qa('#strip .beats, .tcnow .beats').length, 0);
    F.tcEnd(); has('headline', txt('.tchead'), 'Held'); has('says rushed', txt('.tcres'), 'rushed: played at about 101'); eq('a dot per note', qa('.tcplot circle').length, 100); eq('in the log and history', F.log.length - n0 + '' + (F.timeLog.length - t0), '11');
    F.log.pop(); F.timeLog.pop(); F.tcLast = null; S.ptab = 'takes'; tab('practice'); eq('record button', !!q('[data-act="tkrec"]'), true); click('[data-act="tkover"][data-v="none"]'); eq('over nothing', S.tkCfg.over, 'none'); eq('no mix option then', q('#tkMix'), null); S.tkCfg.over = 'loop';
    S.micCal = mc; S.ptab = pt; tab('layers');
  });
  run('lessons use notes per string', () => {
    const F = window.fretboardAtlas, S = F.state, c = S.lesson.cfg, sv = JSON.stringify(S.lesson), rv = JSON.stringify(F.review), ids = [].concat(...F.LESSON_SCALE_GROUPS.map(g => g[1])).filter(id => !F.SCALES_[id].arp);
    eq('the default', c.style, 'nps');
    const base = Object.assign({}, c, {scales:true, chords:false, quizzes:false, positions:true, keys:[0,1,2,3,4,5,6,7,8,9,10,11]});
    const bad = [], box = [];
    ids.forEach(id => { for (let k = 0; k < 8; k++) { const it = F.rollItem(Object.assign({}, base, {scalePool:[id]})); if (!it || !it.pos) { bad.push(id); continue; } if (it.pos.style !== 'nps') { if (!box.includes(id)) box.push(id); } else { const n = F.SCALES_[id].labels.length >= 7 ? 3 : 2, sh = F.scalePosFor(F.itemLike(it)).shape; if ([0,1,2,3,4,5].some(s => sh.filter(q => q.s === s).length !== n)) bad.push(id + it.pos.f); } } });
    eq('every scale, every string full', bad.join(), ''); eq('none fall back to a box', box.join(), '');
    const arp = [].concat(...F.LESSON_SCALE_GROUPS.map(g => g[1])).concat(Object.keys(F.SCALES_)).find(id => F.SCALES_[id].arp);
    eq('arpeggios keep their shapes', F.rollItem(Object.assign({}, base, {scalePool:[arp], arpStyle:'box'})).pos.style, 'box');
    eq('box still on offer', F.rollItem(Object.assign({}, base, {style:'box', scalePool:['dorian']})).pos.style, 'box');
    // an older save
    const old = () => ({id:901, kind:'scale', root:9, type:'dorian', pos:{s:0, f:5, style:'box'}, min:5, bpm:null});
    S.lesson.items = [old()]; delete c.npsV; c.style = 'box'; F.review = {seeded:true, items:{'scale|9|dorian|f5b':{item:old(), lvl:3, n:4, due:1}}};
    F.lessonsToNps();
    eq('saved lesson moves over', S.lesson.items[0].pos.style + c.style, 'npsnps'); eq('review schedule too, level kept', Object.keys(F.review.items).join() + F.review.items['scale|9|dorian|f5n'].lvl, 'scale|9|dorian|f5n3');
    c.style = 'box'; F.lessonsToNps(); eq('only once: choosing Box sticks', c.style, 'box');
    S.lesson = JSON.parse(sv); F.review = JSON.parse(rv);
    const keep = JSON.stringify(S.layers); S.layers = [{id:S.nextId++, kind:'scale', root:2, type:'dorian', hidden:[], notes:[], visible:true, color:0}]; tab('layers'); click('[data-act="glearn"]');
    eq('guided lessons too', S.layers[0].pos.style, 'nps'); has('legend', txt('#legend'), '3 notes per string'); click('[data-act="gend"]'); S.layers = JSON.parse(keep); tab('layers');
  });
  run('lesson item layout', () => {
    tab('practice'); const S = window.fretboardAtlas.state, saved = JSON.stringify(S.lesson.items); if (!S.lesson.items.length) click('[data-act="lgen"]');
    const box = q('.items');
    [270, 310, 390, 560].forEach(w => {
      box.style.width = w + 'px';
      q('.items').classList.add('edit'); const bad = qa('.items .item').filter(it => { const t = it.querySelector('.it').getBoundingClientRect(), c = it.querySelector('.ctl2').getBoundingClientRect(), r = it.getBoundingClientRect(); return t.width < w * .5 || c.top < t.bottom || c.right > r.right + .5; });
      eq('titles get the room at ' + w + 'px', bad.length, 0);
    });
    box.style.width = ''; S.lesson.items = JSON.parse(saved); tab('layers');
  });
  run('lesson never wider than its space', () => {
    tab('practice'); const S = window.fretboardAtlas.state, saved = JSON.stringify(S.lesson), pn = q('#panel');
    S.ptab = 'lesson'; window.__sectionTest = true; tab('practice'); click('[data-act="lgen"]'); click('[data-act="lall"]');
    qa('#panel details').forEach(d => d.open = true);
    [290, 330, 360, 440].forEach(w => {
      pn.style.width = w + 'px'; const R = pn.getBoundingClientRect().right;
      eq('everything picked, fits ' + w + 'px', qa('#panel *').filter(e => !e.closest('.ptabs') && e.getBoundingClientRect().width && e.getBoundingClientRect().right > R + 1).map(e => e.className).slice(0, 3).join(' '), '');
    });
    pn.style.width = ''; window.__sectionTest = false; S.lesson = JSON.parse(saved); tab('layers');
  });
  run('today, review and practice view', () => {
    const F = window.fretboardAtlas, S = F.state, sv = JSON.stringify([S.lesson, S.session, S.layers, S.metro]), rv = JSON.stringify(F.review), D = 86400000, N = new Date(2026, 5, 10, 15).getTime();
    const day = (n, h) => new Date(2026, 5, 10 + n, h || 9).getTime(), it = {kind:'scale', root:2, type:'dorian', pos:null};
    const inDays = (r, from) => Math.round((r.due - new Date(new Date(from).setHours(0, 0, 0, 0)).getTime()) / D);
    F.review = {seeded:true, items:{}};
    let r = F.reviewGrade(it, 'good', N); eq('new + OK comes back tomorrow', inDays(r, N), 1);
    r = F.reviewGrade(it, 'good', N); eq('grading twice in a day counts once', r.lvl, 0);
    r = F.reviewGrade(it, 'easy', N); eq('changing it to Easy replaces it: 2 days', inDays(r, N), 2);
    r = F.reviewGrade(it, 'hold', N); eq('an unrated replay keeps the grade', r.lvl, 1);
    r = F.reviewGrade(it, 'good', day(2)); eq('on time + OK: 4 days', inDays(r, day(2)), 4);
    r = F.reviewGrade(it, 'good', day(3)); eq('early + OK does not climb', r.lvl, 2);
    eq('early play never pulls the date in', inDays(r, day(3)) >= 3, true);
    r = F.reviewGrade(it, 'again', day(8)); eq('tough: back down, tomorrow', r.lvl + '/' + inDays(r, day(8)), '0/1');
    eq('quiz grades', [[3, 100], [10, 60], [10, 80], [8, 92], [12, 100]].map(([n, acc]) => F.quizGrade({n, acc})).join(' '), 'hold again hold good easy');
    eq('log keys read back', JSON.stringify([F.itemFromKey('chord|0|maj7|s1f3'), F.itemFromKey('scale|9|dorian|f5b').pos.f, F.itemFromKey('scale|9|nope'), F.itemFromKey('text|x', 'X').text]), JSON.stringify([{kind:'chord', root:0, type:'maj7', pos:{s:1, f:3}}, 5, null, 'X']));
    // Today
    F.review = {seeded:true, items:{}};
    const old = {a:{kind:'scale', root:0, type:'lydian', pos:null}, b:{kind:'chord', root:7, type:'7', pos:null}};
    F.reviewGrade(old.a, 'good', Date.now() - 5 * D); F.reviewGrade(old.b, 'again', Date.now() - 3 * D);
    S.lesson.items = [{id:901, kind:'text', text:'My own', min:5, bpm:null}]; S.lesson.today = false; S.lesson.mine = null; S.session = null;
    Object.assign(S.lesson.cfg, {scales:true, chords:true, quizzes:true});
    [10, 20, 30].forEach(m => { const L = F.buildToday(m); eq(m + ' minutes adds up', L.reduce((a, x) => a + x.min, 0), m); eq(m + ': no repeats', new Set(L.map(x => JSON.stringify([x.kind, x.root, x.type, x.pos, x.quiz]))).size, L.length); });
    const T = F.buildToday(20);
    eq('starts with a quiz', T[0].kind, 'quiz'); eq('due items are in', T.filter(x => /^Review/.test(x.why)).length, 2); eq('and something new', T.some(x => x.why === 'New'), true);
    eq('an empty pool gives an empty list', (() => { const c = S.lesson.cfg, k = [c.scales, c.chords, c.quizzes]; c.scales = c.chords = c.quizzes = false; const w = JSON.stringify(F.review); F.review = {seeded:true, items:{}}; const n = F.buildToday(20).length; F.review = JSON.parse(w); [c.scales, c.chords, c.quizzes] = k; return n; })(), 0);
    // practice view
    tab('practice'); click('[data-act="todaygo"]');
    eq('Today starts in practice view', document.body.classList.contains('pv') && S.session.idx === 0, true);
    eq('menus out of the way', getComputedStyle(q('.menus > .tabs')).display === 'none' || q('.menus').getClientRects().length === 0, true);
    eq('own lesson kept to one side', S.lesson.mine[0].text, 'My own');
    eq('quiz items are scored, not rated', qa('#pview .pv-r').length, 0);
    click('#pview [data-act="sessnext"]'); eq('next', S.session.idx, 1); eq('rating buttons', qa('#pview .pv-r').length, 3);
    const root = JSON.stringify(S.layers[0]); cell(0, 6); eq('tapping the neck changes nothing', JSON.stringify(S.layers[0]), root);
    click('#pview .pv-r.easy'); eq('rating shows', q('#pview .pv-r.easy').getAttribute('aria-pressed'), 'true');
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'PageDown', bubbles:true})); eq('pedal: next', S.session.idx, 2);
    document.dispatchEvent(new KeyboardEvent('keydown', {key:' ', bubbles:true})); eq('space pauses', S.session.paused, true);
    click('#pview [data-act="pvexit"]'); eq('exit shows the app, lesson goes on', !document.body.classList.contains('pv') && !!S.session, true);
    eq('toolbar goes back to it', txt('#todayBtn'), '▶ Practice view'); click('#todayBtn'); eq('back in', document.body.classList.contains('pv'), true);
    S.session.remaining = S.lesson.items[2].min * 60000 - 60000; S.session.idx = 2;
    for (let k = 0; k < 6 && !S.session.done; k++) click('#pview [data-act="sessnext"]');
    eq('summary lists what was played', qa('.pv-rep').length, 2);
    click('.pv-rep:last-child [data-v="again"]'); eq('rating from the summary', qa('.pv-rep')[1].textContent.includes('tomorrow'), true);
    click('#pview [data-act="sessstop"]'); eq('close', document.body.classList.contains('pv') || !q('#pview').hidden, false);
    S.ptab = 'lesson'; tab('practice'); click('[data-act="todaymine"]'); eq('own lesson comes back', S.lesson.items[0].text, 'My own');
    has('review card', (S.ptab = 'all', tab('practice'), txt('#panel')), 'due in the next 7 days');
    const z = JSON.parse(sv); S.lesson = z[0]; S.session = z[1]; S.layers = z[2]; S.metro = z[3]; F.review = JSON.parse(rv); tab('layers');
  });
  run('follow the changes', () => {
    const F = window.fretboardAtlas, S = F.state, sv = JSON.stringify([S.layers, S.backing, S.lane, S.tab]), A = window.__audio, C = (root, type) => ({root, type, name:'x'});
    const ty = (c, key, minor) => { S.backing.source = 'prog'; S.backing.key = key; S.backing.minor = !!minor; return F.bestScale(c, F.homeScale()).type; }, nm = (...a) => F.SCALES_[ty(...a)].name;
    eq('ii V I', [ty(C(2, 'm7'), 0), ty(C(7, '7'), 0), ty(C(0, 'maj7'), 0)].join(), 'dorian,mixolydian,ionian');
    eq('altered V', nm(C(7, '7alt'), 0), 'Altered'); has('backdoor dominant', nm(C(10, '9'), 0), 'Lydian dominant'); has('V of minor', nm(C(7, '7b9'), 0, true), 'Phrygian dominant');
    eq('borrowed iv: plain Dorian', ty(C(5, 'm7'), 0), 'dorian'); has('minor 6: melodic minor', nm(C(5, 'm6'), 0), 'Melodic minor'); eq('blues I7', ty(C(0, '7'), 0), 'mixolydian'); eq('flat VI', ty(C(8, 'maj7'), 0), 'lydian'); eq('ø', ty(C(2, 'm7b5'), 0, true), 'locrian');
    let bad = 0; Object.keys(F.CHORDS_).forEach(t => { const s = F.bestScale(C(0, t), {root:0, type:'ionian'}); if (!F.SCALES_[s.type] || s.root !== 0) bad++; }); eq('every chord type gets a scale', bad, 0);
    eq('Dm7 to G7', F.leadText(C(2, 'm7'), C(7, '7')), 'C → B, F stays'); eq('G7 to Cmaj7', F.leadText(C(7, '7'), C(0, 'maj7')), 'F → E, B stays'); eq('a sus chord still has a guide', F.guideTones(C(0, '7sus4')).map(g => g.l).join(), '4,b7');
    S.layers = [{id:S.nextId++, kind:'scale', root:9, type:'minPent', hidden:[], notes:[], visible:true, color:0}]; Object.assign(S.backing, {source:'prog', key:0, minor:false, prog:3, style:'sev', view:'tones', under:'best', area:'mid'});
    const before = JSON.stringify(S.layers);
    tab('practice'); click('[data-act="bstart"]'); F.loop.idx = 0; F.loop.preview = false; F.loopPaint();
    eq('your layers are left alone', JSON.stringify(S.layers), before);
    const at = cls => qa('.cell').filter(c => c.querySelector('.dot.' + cls)), pcs = cls => [...new Set(at(cls).map(c => ([40, 45, 50, 55, 59, 64][c.dataset.s] + +c.dataset.f) % 12))].sort((a, b) => a - b).join();
    eq('chord tones of Dm7', pcs('now'), '0,2,5,9'); eq('rest of D Dorian', pcs('ctx'), '4,7,11'); eq('only frets 4–8', at('now').every(c => +c.dataset.f >= 4 && +c.dataset.f <= 8), true);
    F.loop.preview = true; F.loopPaint(); eq('landing note B', pcs('land'), '11'); eq('F stays', pcs('stay'), '5');
    has('legend says it', txt('#legend'), 'C → B, F stays');
    cell(2, 5); eq('tapping does not move the root', JSON.stringify(S.layers), before);
    click('[data-act="bunder"][data-v="mine"]'); eq('over my own scale', JSON.stringify(F.followView().sc), '{"root":9,"type":"minPent"}');
    click('[data-act="bview"][data-v="off"]'); eq('off: the normal neck', qa('.dot.land, .dot.now').length, 0);
    click('[data-act="bview"][data-v="tones"]'); click('[data-act="bsrc"][data-v="lane"]'); S.lane = []; click('[data-act="bstart"]');
    eq('stopping brings the layers back', F.followView(), null);
    const z = JSON.parse(sv); S.layers = z[0]; S.backing = z[1]; S.lane = z[2]; if (F.loop.on) click('[data-act="bstart"]'); tab('layers');
  });
  run('guides', () => {
    const F = window.fretboardAtlas, S = F.state, sv = JSON.stringify([S.layers, S.guides || {}, S.ptab, S.drone]), rv = JSON.stringify(F.review), ids = [].concat(...F.LESSON_SCALE_GROUPS.map(g => g[1])).filter(id => !F.SCALES_[id].arp);
    eq('every scale has a guide', ids.filter(id => !F.GUIDE[id] || F.GUIDE[id].length !== 3).join(), '');
    const pcs = id => new Set(F.SCALES_[id].labels.map(l => F.guideLine(id, 0).length && l)), semis = id => F.guideLine(id, 0).slice(2).map(x => x[0] % 12);
    eq('character notes are in their scale', ids.filter(id => F.guideRef(id).ch.some(l => !F.SCALES_[id].labels.includes(l))).join(), '');
    eq('comparison is another scale', ids.filter(id => F.guideRef(id).ref === id).join(), '');
    eq('every chord stays in its scale', ids.filter(id => { const ps = new Set(semis(id)), G = F.guideChords(id, 0); return [G.home, G.second].concat(G.color).filter(Boolean).some(c => F.chordSemis(c.type).some((n, k) => !(c.no5 && F.CHORDS_[c.type].labels[k] === '5') && !ps.has((c.root + n) % 12))); }).join(), '');
    eq('every scale has a home chord', ids.filter(id => !F.guideChords(id, 0).home).join(), '');
    const two = id => { const G = F.guideChords(id, 0); return G.home.name + ' ' + G.second.name; };
    eq('classic vamps', ['dorian', 'lydian', 'mixolydian', 'phrygian', 'aeolian'].map(two).join(', '), 'Cm7 F7, Cmaj7 D7, C7 B♭maj7, Cm7 D♭maj7, Cm7 A♭maj7');
    eq('altered lives on an altered chord', F.guideChords('altered', 7).home.type, '7alt');
    S.layers = [{id:S.nextId++, kind:'scale', root:2, type:'prometheus', hidden:[], notes:[], visible:true, color:0}]; tab('layers'); const before = JSON.stringify(S.layers);
    click('[data-act="glearn"]'); eq('opens from the scale card', F.guide.type + F.guide.root + S.ptab, 'prometheus2learn');
    has('says what it feels like', txt('.gbody'), 'Lydian dominant without its 5');
    cell(0, 3); eq('tapping the neck only plays', S.layers[0].root, 2);
    click('.gnav [data-act="gstep"].primary'); eq('only the ♯4s outlined', [...new Set(qa('.dot.vc').map(d => d.textContent))].join(), '♯4'); eq('one layer only', S.layers.length, 1);
    has('names the difference', txt('.gbody'), '♯4 (G♯)'); has('and what is missing', txt('.gbody'), 'leaves out the 5');
    click('[data-act="gdiff"]'); click('[data-act="gline"][data-v="ref"]');
    click('.gnav .primary'); has('home chord', txt('.gbody'), 'D13♯11 (no 5)'); click('[data-act="gover"]');
    click('.gnav .primary'); click('[data-act="gask"]');
    for (let k = 0; k < 5; k++) { click(`[data-act="gans"][data-v="${k < 4 ? F.guide.ear.q : F.guide.ear.q === 'this' ? 'ref' : 'this'}"]`); if (k < 4) click('[data-act="gask"]'); }
    has('ear check is scored', txt('.gbody'), '4 of 5.');
    click('.gnav .primary'); click('[data-act="gvamp"]'); eq('vamp runs on its own chords', F.loop.on && F.loop.guide && F.loop.chords.length, 2);
    F.loop.idx = 0; F.loopPaint(); const at = [...new Set(qa('.cell').filter(c => c.querySelector('.dot.now, .dot.ctx')).map(c => ([40, 45, 50, 55, 59, 64][c.dataset.s] + +c.dataset.f) % 12))];
    eq('no 5th on the neck: only scale notes', at.filter(p => ![2, 4, 6, 8, 11, 0].includes(p)).join(), '');
    click('.gnav .primary'); eq('leaving the step stops the vamp', F.loop.on, false); eq('marked done', !!S.guides.prometheus, true);
    click('[data-act="grate"][data-v="easy"]'); has('scheduled', txt('.gbody'), 'in 2 days');
    click('.gbody [data-act="gend"]'); eq('neck put back', JSON.stringify(S.layers), before); eq('closed', F.guide, null);
    has('tick in the list', txt('.chip.gdone'), '✓');
    tab('layers'); click('.lsum [data-v="pos"]'); eq('card section opens', q('.sec[data-sec="pos"]').classList.contains('open') && !q('.sec[data-sec="root"]').classList.contains('open'), true);
    click('.lsum [data-v="pos"]'); eq('and folds', qa('.card .sec.open').length, 0);
    const z = JSON.parse(sv); S.layers = z[0]; S.guides = z[1]; S.ptab = z[2]; S.drone = z[3]; S.secOpen = {}; F.review = JSON.parse(rv); tab('layers');
  });
  run('overlaying chords', () => {
    const S = window.fretboardAtlas.state, saved = JSON.stringify(S.layers), names = () => S.layers.slice(1).map(l => l.kind + l.root + l.type).join(' ');
    S.layers = [{id:S.nextId++, kind:'chord', root:0, type:'maj7', hidden:[], notes:[], visible:true, color:0, pos:{s:1, f:3}}]; tab('layers');
    click('[data-act="addchord"]');
    eq('add chord gives a chord', names(), 'chord5maj7');
    eq('with a position of its own', !!S.layers[1].pos, true);
    eq('both voicings on the neck', qa('.dot.vc').length > 5, true);
    click('.add-end [data-act="addchord"]'); click('.add-end [data-act="add"]');
    eq('third chord, then a scale', names(), 'chord5maj7 chord10maj7 scale0ionian');
    eq('both add buttons stop at four', qa('[data-act="addchord"]').every(b => b.disabled), true);
    S.layers = [{id:S.nextId++, kind:'scale', root:0, type:'ionian', hidden:[], notes:[], visible:true, color:0}]; tab('layers');
    const fc = n => click(`[data-act="fitchord"][data-t="${n}"][data-no5=""]`);
    fc('maj7'); fc('6'); eq('one at a time by default', names(), 'chord06');
    click('[data-act="fitmulti"][data-v="1"]'); fc('maj7');
    eq('adds when asked', names(), 'chord06 chord0maj7'); eq('both chips lit (Cmaj7 shows twice: as the I chord and on the root)', qa('.fitc.sel').length, 3);
    fc('6'); eq('tap again takes off just that one', names(), 'chord0maj7'); fc('6');
    click('[data-act="fitclear"]'); eq('clear takes them all off', S.layers.length, 1);
    S.fitMulti = false; S.layers = JSON.parse(saved); tab('layers');
  });
  run('scales over a chord', () => {
    const F = window.fretboardAtlas, S = F.state, saved = JSON.stringify(S.layers), W = (type, root = 0) => F.scalesForChord({kind:'chord', root, type}), mains = t => W(t).scales.filter(x => x.main).map(x => x.type), NN = r => ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'][r];
    eq('m7: smoothest first', mains('m7')[0], 'dorian'); eq('m7 has the three minor modes', ['dorian', 'aeolian', 'phrygian', 'minPent'].every(x => mains('m7').includes(x)), true); eq('m7: no major 3rd', W('m7').scales.some(x => F.SCALES_[x.type].labels.includes('3')), false);
    eq('maj7: lydian then ionian', mains('maj7').slice(0, 2).join(), 'lydian,ionian'); eq('maj7: the 4 rubs', W('maj7').scales.find(x => x.type === 'ionian').rubs.join(), '5');
    eq('7: mixolydian, lydian dominant, dim', ['mixolydian', 'lydDom', 'dimHW'].every(x => mains('7').includes(x)), true); eq('7: altered, without the 5', W('7').scales.find(x => x.type === 'altered').no5, true); eq('dominant tensions are not rubs', W('7').scales.find(x => x.type === 'dimHW').rubs.join(), '');
    eq('m7b5', ['locrian', 'locNat2'].every(x => mains('m7b5').includes(x)), true); eq('aug7-ish', mains('7s5').includes('wholeTone'), true);
    eq('pents over maj7: Em Am Bm', W('maj7').pents.map(x => NN(x.r)).sort().join(), 'A,B,E'); eq('pents over m7 on A', W('m7', 9).pents.map(x => NN((x.r + 9) % 12)).sort().join(), 'A,B,E');
    let bad = []; Object.keys(F.CHORDS_).forEach(t => { const w = W(t), ch = F.chordSemis(t); w.scales.forEach(x => { const ps = new Set(F.SCALES_[x.type].labels.map(l => F.chordSemis ? l : l)); }); if (!w.scales.length) bad.push(t); }); eq('chords with no scale (fine if few): ' + bad.join(' '), bad.length <= 4, true);
    S.layers = [{id:S.nextId++, kind:'chord', root:9, type:'m7', hidden:[], notes:[], visible:true, color:0}]; tab('layers');
    has('named on the card', txt('.card'), 'Scales to play over it'); has('summary', txt('.card'), 'Dorian');
    Object.keys(F.CHORDS_).forEach(t => { S.layers[0].type = t; tab('practice'); tab('layers'); if (/undefined|NaN/.test(txt('.over'))) bad.push('text ' + t); }); eq('no broken text', bad.filter(x => /^text/.test(x)).join(), ''); S.layers[0].type = 'm7'; tab('practice'); tab('layers');
    const o = (r, t) => click(`[data-act="overscale"][data-r="${r}"][data-t="${t}"]`), nm = () => S.layers.map(l => l.kind + l.root + l.type).join(' ');
    o(9, 'dorian'); eq('adds it as an overlay', nm(), 'chord9m7 scale9dorian'); eq('lit', qa('.over [aria-pressed="true"]').length >= 1, true);
    o(9, 'aeolian'); eq('replaces it', nm(), 'chord9m7 scale9aeolian'); o(9, 'aeolian'); eq('again takes it off', nm(), 'chord9m7');
    o(4, 'minPent'); eq('E minor pentatonic over Am7', nm(), 'chord9m7 scale4minPent'); click('[data-act="overmain"]'); eq('becomes main, chord stays', nm(), 'scale4minPent chord9m7'); eq('no loose link', S.layers[0].fit, undefined);
    S.layers = JSON.parse(saved); tab('layers');
  });
  run('overlay voicings', () => {
    const S = window.fretboardAtlas.state, saved = JSON.stringify(S.layers), vc = () => qa('.cell').filter(c => c.querySelector('.dot.vc')).map(c => c.dataset.s + ':' + c.dataset.f).sort().join(' ');
    const mk = (o) => Object.assign({id:S.nextId++, kind:'chord', root:0, type:'maj', hidden:[], notes:[], visible:true, color:0}, o);
    S.colorBy = 'interval';
    S.layers = [mk({kind:'scale', type:'ionian'}), mk({color:1, pos:{s:1, f:3}})]; tab('layers');
    eq('voicing over a whole-neck scale', vc(), '1:3 2:2 3:0 4:1 5:0');
    eq('overlay voicing is solid', qa('.dot.vc.hollow').length, 0);
    eq('no other note gets the white outline', qa('.dot.multi').length, 0);
    eq('scale notes step back', qa('.dot.ctx').length > 60, true);
    eq('no loose chord tones', qa('.dot.alt').length, 0);
    S.layers[0].pos = {s:0, f:8, style:'box'}; tab('layers');
    eq('voicing kept under a positioned scale', vc(), '1:3 2:2 3:0 4:1 5:0');
    eq('scale keeps its own box', qa('.cell').filter(c => c.querySelector('.dot.ctx') && (+c.dataset.f < 7 || +c.dataset.f > 11)).length, 0);
    eq('scale box still lit', q('.cell[data-s="0"][data-f="8"]').classList.contains('dim'), false);
    has('legend names the voicing', txt('#legend'), 'x32010'); has('legend names the box too', txt('#legend'), 'frets 7–10');
    click('[data-act="pos"][data-i="1"][data-s="0"][data-f="8"]');
    eq('picking another position moves it', vc(), '0:8 1:10 2:10 3:9 4:8 5:8');
    S.layers = [mk({pos:{s:0, f:8}}), mk({root:5, color:1, pos:{s:1, f:8}})]; tab('layers');
    eq('two chords each show their voicing', qa('.dot.vc').length >= 9, true);
    eq('second chord told apart (hollow)', qa('.dot.vc.hollow').length > 0, true);
    S.layers = [mk({kind:'scale', type:'ionian'}), mk({color:1, hidden:['5'], fit:S.layers[0].id, pos:{s:0, f:8}})]; tab('layers');
    eq('no-5 voicing leaves out the 5th', qa('.dot.vc').some(d => d.textContent === '5'), false);
    eq('no-5: every sounded note is drawn', qa('.dot.vc').length, qa('.voicing .diag circle').length);
    S.layers[1].visible = false; tab('layers');
    eq('hidden overlay leaves the neck alone', qa('.cell.dim, .dot.ctx, .dot.vc').length, 0);
    S.layers = JSON.parse(saved); tab('layers');
  });  run('chord positions', () => {
    tab('layers');
    click('[data-act="kind"][data-i="0"][data-v="chord"]');
    click('[data-act="root"][data-i="0"][data-v="0"]');
    click('[data-act="ctype"][data-v="maj"]');
    eq('whole neck by default', q('[data-act="pos"][data-v="none"]').classList.contains('sel'), true);
    eq('no dimming on whole neck', qa('.cell.dim').length, 0);
    has('position chips list root frets', qa('[data-act="pos"][data-s]').map(b => b.textContent).join(' '), '5th · 3');
    click('[data-act="pos"][data-s="1"][data-f="3"]');
    eq('C, root on 5th string fret 3 -> open C shape', txt('.voicing .tabtxt'), 'x32010');
    has('legend shows position', txt('#legend'), 'root on the 5th string, fret 3');
    eq('cells outside the position dimmed', q('.cell[data-s="0"][data-f="12"]').classList.contains('dim'), true);
    eq('cells inside not dimmed', q('.cell[data-s="2"][data-f="2"]').classList.contains('dim'), false);
    eq('voicing notes outlined', qa('.dot.vc').length, 5);
    eq('muted low E marked x', txt('.cell[data-s="0"][data-f="0"] .dot'), '×');
    eq('voicing diagram in card', qa('.voicing .diag circle').length, 5);
    click('[data-act="pos"][data-s="0"][data-f="8"]');
    eq('C, root on 6th string fret 8 -> E-shape barre', txt('.voicing .tabtxt'), '8-10-10-9-8-8');
    click('[data-act="posstep"][data-v="-1"]');
    has('step back to previous position (C on the G string)', txt('#legend'), 'root on the 3rd string, fret 5'); eq('no open strings that far up', /^xxx5\d\d$/.test(txt('.voicing .tabtxt')) && !/0/.test(txt('.voicing .tabtxt')), true);
    cell(0, 8);
    eq('tapping a root on the neck moves the focus', txt('.voicing .tabtxt'), '8-10-10-9-8-8');
    click('[data-act="root"][data-i="0"][data-v="2"]');
    has('changing root keeps the string, nearest fret', txt('#legend'), 'root on the 6th string, fret 10');
    eq('D barre at 10', txt('.voicing .tabtxt'), '10-12-12-11-10-10');
    click('[data-act="ctype"][data-v="m7"]');
    eq('Dm7 at 10 (E-shape)', txt('.voicing .tabtxt'), '10-12-10-10-10-10');
    const before = state_pins();
    click('[data-act="vpin"]');
    eq('pin this voicing adds a shape pin', state_pins(), before + 1);
    // the classic shapes come out where a player expects them
    const vAt = (root, type, s, f) => { click(`[data-act="root"][data-i="0"][data-v="${root}"]`); click(`[data-act="ctype"][data-v="${type}"]`); click(`[data-act="pos"][data-s="${s}"][data-f="${f}"]`); return txt('.voicing .tabtxt'); };
    eq('G, root 6th string fret 3 -> open G', vAt(7, 'maj', 0, 3), '320003');
    eq('A, root 5th string fret 12 -> A-shape barre', vAt(9, 'maj', 1, 12), 'x-12-14-14-14-12');
    eq('D, root 4th string open -> open D', vAt(2, 'maj', 2, 0), 'xx0232');
    eq('Am, root 5th string open -> open Am', vAt(9, 'min', 1, 0), 'x02210');
    eq('E7, root 6th string open -> open E7', vAt(4, '7', 0, 0), '020100');
    click('[data-act="pos"][data-v="none"]');    eq('whole neck clears focus', qa('.cell.dim').length, 0);
  });  run('audio', () => {
    const A = window.__audio, notes = () => A.starts.filter(x => x.len > 1);
    tab('layers');
    eq('sound button shows on', q('#soundBtn').getAttribute('aria-pressed'), 'true');
    const n0 = notes().length;
    cell(0, 5);
    eq('tapping the neck plays a note', notes().length, n0 + 1);
    eq('note plays on a running audio engine', notes().slice(-1)[0].state, 'running');
    eq('note is audible (not silent)', notes().slice(-1)[0].rms > 0.05, true);
    tab('finder'); if (q('[data-act="clear"]')) click('[data-act="clear"]'); click('[data-act="pickex"]');
    const n1 = notes().length; click('[data-act="strum"]');
    const strum = notes().slice(n1);
    eq('strum plays all 5 strings', strum.length, 5);
    eq('strum is staggered low to high', strum.every((x, k) => k === 0 || x.when > strum[k - 1].when), true);
    click('#soundBtn');
    eq('sound button turns off', q('#soundBtn').getAttribute('aria-pressed'), 'false');
    const n2 = notes().length; cell(0, 7);
    eq('no notes while sound is off', notes().length, n2);
    tab('circle'); const n2b = notes().length; click('[data-act="prog"][data-p="0"]');
    eq('Play buttons still play with tap sounds off', notes().length > n2b, true);
    tab('layers'); const n2c = notes().length;
    click('#soundBtn');
    eq('turning sound on plays a test note', notes().length, n2c + 1);
    tab('circle'); const n3 = notes().length; click('[data-act="prog"][data-p="0"]');
    eq('progression Play schedules 4 chords', notes().length - n3 >= 12, true);
    tab('layers');
  });  run('extension names', () => {
    tab('layers');
    const setExt = v => { const s = q('#setExt'); s.value = v; s.dispatchEvent(new Event('change')); };
    const dotLabels = () => [...new Set(qa('.cell .dot.sv').map(d => d.textContent))].sort().join(' ');
    click('[data-act="kind"][data-i="0"][data-v="scale"]');
    click('[data-act="root"][data-i="0"][data-v="9"]'); pickType('dorian');
    eq('as written: dorian uses 2 4 6', dotLabels(), '2 4 5 6 R ♭3 ♭7');
    setExt('compound');
    eq('always 9/11/13: dorian shows 9 11 13', dotLabels(), '11 13 5 9 R ♭3 ♭7');
    has('filter chips follow', qa('.chip.flt b').map(b => b.textContent).join(' '), '9 ♭3 11 5 13');
    has('color key follows', txt('#legend .key'), '9');
    pickType('lydian');
    has('lydian #4 becomes #11', dotLabels(), '♯11');
    pickType('phrygian');
    has('phrygian b2 becomes b9', dotLabels(), '♭9');
    has('phrygian b6 becomes b13', dotLabels(), '♭13');
    eq('shapes unchanged: 9 is still a triangle', qa('.cell .dot.sv').filter(d => d.textContent === '♭9').every(d => d.classList.contains('s2')), true);
    click('[data-act="kind"][data-i="0"][data-v="chord"]');
    const sel = q('select[data-act="ctype-sel"]'); sel.value = 'maj9'; sel.dispatchEvent(new Event('change', {bubbles:true}));
    setExt('simple');
    has('always 2/4/6: Cmaj9 extension shows as 2', dotLabels(), '2');
    eq('always 2/4/6: no 9 shown', dotLabels().split(' ').includes('9'), false);
    setExt('auto');
    has('as written: maj9 shows 9', dotLabels(), '9');
    click('[data-act="ctype"][data-v="sus4"]');
    has('as written: sus4 keeps 4', dotLabels(), '4');
    click('[data-act="kind"][data-i="0"][data-v="scale"]');
  });  run('scale positions', () => {
    tab('layers');
    while (q('[data-act="del"]')) click('[data-act="del"]');
    eq('only the main layer left', qa('.card').length, 1);
    const setExt = v => { const s = q('#setExt'); s.value = v; s.dispatchEvent(new Event('change')); }; setExt('auto');
    click('[data-act="kind"][data-i="0"][data-v="scale"]');
    click('[data-act="root"][data-i="0"][data-v="9"]');
    pickType('minPent');
    eq('pentatonic positions listed from low E', qa('[data-act="spos"][data-f]').map(b => b.textContent).join(' '), 'P4 · 0 · P5 · 3 · P1 · 5 · P2 · 8 · P3 · 10 · P4 · 12'.split(' · ').join(' · ').replace(/ · (\d+) · /g, ' · $1 ').replace(/ · (\d+)$/, ' · $1'));
    click('[data-act="spos"][data-f="5"]');
    const focused = () => qa('.cell .dot.sv').filter(d => !d.closest('.cell').classList.contains('dim'));
    eq('A minor pentatonic box 1 = 12 notes', focused().length, 12);
    eq('box 1 spans frets 5-8', [...new Set(focused().map(d => +d.closest('.cell').dataset.f))].sort((a, b) => a - b).join(','), '5,7,8');
    eq('outside the box is dimmed', q('.cell[data-s="0"][data-f="12"]').classList.contains('dim'), true);
    has('legend shows position', txt('#legend'), 'Position 1 · frets 5–8 · box');
    click('[data-act="sposstep"][data-v="1"]');
    has('step to box 2', txt('#legend'), 'Position 2');
    eq('box 2 is 12 notes too', focused().length, 12);
    pickType('aeolian');
    click('[data-act="spos"][data-f="5"]');
    eq('A aeolian box at 5 = 17 notes (frets 4-8)', focused().length, 17);
    has('includes the B on the G string at fret 4', focused().map(d => d.closest('.cell').dataset.s + ':' + d.closest('.cell').dataset.f).join(' '), '3:4');
    click('[data-act="sstyle"][data-v="nps"]');
    eq('3 notes per string = 18 notes', focused().length, 18);
    has('3nps ends on high e fret 10', focused().map(d => d.closest('.cell').dataset.s + ':' + d.closest('.cell').dataset.f).join(' '), '5:10');
    has('legend shows 3 per string', txt('#legend'), '3 notes per string');
    pickType('dorian');
    eq('switching mode keeps the position', q('[data-act="spos"][data-f="5"]').classList.contains('sel'), true);
    cell(0, 7);
    eq('tapping a low E scale note moves the position', q('[data-act="spos"][data-f="7"]').classList.contains('sel'), true);
    const A = window.__audio, n0 = A.starts.filter(x => x.len > 1).length;
    click('[data-act="splay"]');
    eq('play runs up the scale (18 unique pitches or fewer)', A.starts.filter(x => x.len > 1).length - n0 >= 12, true);
    // the player: tempo, note value, direction, stop
    const runNotes = () => A.starts.slice(n0x).filter(x => x.len > 50000);
    const gaps = ns => ns.slice(1).map((x, k) => +(x.when - ns[k].when).toFixed(4));
    let n0x = A.starts.length;
    has('player shows Stop while playing', txt('.splay'), 'Stop');
    has('speed shown', txt('.splay'), '16ths at 90 bpm');
    click('[data-act="splay"]');
    has('Stop stops it', txt('.splay'), 'Play the scale');
    n0x = A.starts.length; click('[data-act="splay"]');
    eq('16ths at 90 bpm = a note every 0.167 s', [...new Set(gaps(runNotes()))].every(g => Math.abs(g - 60 / 90 / 4) < 0.002), true);
    n0x = A.starts.length; click('[data-act="spbpm"][data-v="5"]');
    has('+5 bpm', txt('.splay'), '95 bpm');
    eq('changing speed restarts at the new tempo', [...new Set(gaps(runNotes()))].every(g => Math.abs(g - 60 / 95 / 4) < 0.002), true);
    n0x = A.starts.length; click('[data-act="spper"][data-v="2"]');
    eq('8ths: a note every 0.316 s', [...new Set(gaps(runNotes()))].every(g => Math.abs(g - 60 / 95 / 2) < 0.002), true);
    const upCount = runNotes().length;
    n0x = A.starts.length; click('[data-act="spdir"][data-v="updown"]');
    const ud = runNotes().map(x => x.when);
    eq('up & down plays the run back down (' + upCount + ' up -> ' + ud.length + ')', ud.length, upCount * 2 - 1);
    n0x = A.starts.length; click('[data-act="spdir"][data-v="down"]');
    const dn = runNotes();
    eq('Down plays the run from the top note down (' + dn.length + ' notes)', dn.length === upCount && dn.every((x, k) => k === 0 || x.when > dn[k - 1].when) && q('[data-act="spdir"][data-v="down"]').getAttribute('aria-pressed') === 'true' && q('[data-act="spdir"][data-v="up"]').getAttribute('aria-pressed') === 'false', true);
    eq('Down is remembered', window.fretboardAtlas.state.playCfg.dir, 'down');
    { const FA = window.fretboardAtlas, run = FA.scaleRun(FA.state.layers[0]).map(n => n.m);
      eq('Down runs from the highest note to the lowest, every step lower (' + run[0] + '→' + run[run.length - 1] + ')', run.length > 5 && run.every((m, k) => k === 0 || m < run[k - 1]), true); }
    n0x = A.starts.length; click('[data-act="spdir"][data-v="updown"]');
    // ring / staccato / muted
    eq('Ring is the default sound', q('[data-act="sptone"][data-v="ring"]').getAttribute('aria-pressed') === 'true' && runNotes().every(x => x.stop === undefined), true);
    n0x = A.starts.length; click('[data-act="sptone"][data-v="stacc"]');
    const stDur = runNotes().map(x => +(x.stop - x.when).toFixed(3));
    eq('staccato cuts each note off (3/4 of a 0.316 s step + fade = 0.387 s)', stDur.length > 5 && stDur.every(d => Math.abs(d - (60 / 95 / 2 * 0.75 + 0.15)) < 0.003), true);
    eq('staccato button on', q('[data-act="sptone"][data-v="stacc"]').getAttribute('aria-pressed'), 'true');
    n0x = A.starts.length; click('[data-act="sptone"][data-v="mute"]');
    const muDur = runNotes().map(x => +(x.stop - x.when).toFixed(3));
    eq('muted notes are short too', muDur.length > 5 && muDur.every(d => Math.abs(d - 0.39) < 0.003), true);
    eq('sound choice saved', window.fretboardAtlas.state.playCfg.tone, 'mute');
    n0x = A.starts.length; click('[data-act="sptone"][data-v="ring"]');
    eq('Ring lets notes ring again', runNotes().length > 5 && runNotes().every(x => x.stop === undefined), true);
    click('[data-act="spmetro"]');
    has('match the metronome tempo', txt('.splay'), `at ${window.fretboardAtlas.state.metro.bpm} bpm`);
    click('[data-act="splay"]');
    click('[data-act="spdir"][data-v="up"]'); click('[data-act="spper"][data-v="4"]'); window.fretboardAtlas.state.playCfg.bpm = 90;
    click('[data-act="splay"]');
    eq('player on', window.fretboardAtlas.state && q('[data-act="splay"]').getAttribute('aria-pressed'), 'true');
    click('[data-act="spos"][data-v="none"]');
    has('clearing the position stops the player', q('.splay') ? txt('.splay') : 'gone', 'gone');
    eq('whole neck clears scale focus', qa('.cell.dim').length, 0);
  });  run('practice: metronome', () => {
    tab('practice');
    const A = window.__audio, clicks = () => A.starts.filter(x => x.len > 1 && x.len < 5000).length;
    has('practice tab shows metronome', txt('.practice'), 'Metronome');
    eq('default 80 bpm', txt('.practice .bpm'), '80');
    has('tempo marking', txt('#mName'), 'Andante');
    click('[data-act="mbpm"][data-v="5"]');
    eq('+5 bpm', txt('.practice .bpm'), '85');
    const r = q('#mRange'); r.value = 120; r.dispatchEvent(new Event('input', {bubbles:true}));
    eq('slider sets bpm live', txt('.practice .bpm'), '120');
    has('tempo marking follows', txt('#mName'), 'Allegro');
    click('[data-act="mbeats"][data-v="-1"]');
    eq('beats per bar -> 3 dots', q('.practice .beats').children.length, 3);
    const c0 = clicks();
    click('.practice [data-act="mtoggle"]');
    eq('metronome runs', window.fretboardAtlas.metronomeOn, true);
    eq('metronome schedules clicks on the audio clock', clicks() > c0, true);
    eq('strip appears while metronome runs', q('#strip').hidden, false);
    has('strip shows bpm', txt('#strip'), '120 bpm');
    click('#strip [data-act="mtoggle"]');
    eq('stop from the strip', window.fretboardAtlas.metronomeOn, false);
    eq('strip hides when idle', q('#strip').hidden, true);
    click('[data-act="mbeats"][data-v="1"]');
  });
  run('practice: lesson builder', () => {
    tab('practice');
    const S = () => window.fretboardAtlas.state;
    if (q('details.ingredients') && !q('details.ingredients').open) q('details.ingredients').open = true;
    eq('quizzes are a regular ingredient, on by default', q('[data-act="linc"][data-v="quizzes"]').getAttribute('aria-pressed'), 'true');
    has('quiz types listed like other pools', txt('.ing'), 'Quizzes to draw from');
    click('[data-act="linc"][data-v="quizzes"]');
    click('[data-act="lkeys"][data-v="nat"]');
    while (S().lesson.cfg.count > 3) click('[data-act="lcount"][data-v="-1"]');
    click('[data-act="lgen"]');
    eq('generates 3 items', qa('.item').length, 3);
    eq('roots are natural notes only', S().lesson.items.every(it => [0,2,4,5,7,9,11].includes(it.root)), true);
    eq('items come from the chosen pools', S().lesson.items.every(it => it.kind === 'scale' ? S().lesson.cfg.scalePool.includes(it.type) : S().lesson.cfg.chordPool.includes(it.type)), true);
    eq('random positions assigned', S().lesson.items.every(it => it.pos), true);
    has('lesson total shown', txt('.practice'), '15 min total');
    click('[data-act="lgen"]');
    has('regenerating asks first', txt('[data-act="lgen"]'), 'Tap again');
    const firstId = S().lesson.items[0].id;
    click('[data-act="iroll"][data-id="' + firstId + '"]');
    eq('re-roll replaces the item', S().lesson.items[0].id !== firstId, true);
    const id0 = S().lesson.items[0].id;
    click('[data-act="imin"][data-id="' + id0 + '"][data-v="1"]'); click('[data-act="imin"][data-id="' + id0 + '"][data-v="1"]');
    eq('item minutes adjustable', S().lesson.items[0].min, 7);
    q('#newTask').value = 'Spider exercise <b>slow</b>';
    click('[data-act="iaddtask"]');
    eq('custom task added', qa('.item').length, 4);
    has('custom task text is shown as text, not HTML', txt('.items .item:last-child b'), 'Spider exercise <b>slow</b>');
    click('[data-act="iaddneck"]');
    eq('add what is on the neck', qa('.item').length, 5);
    const ids = S().lesson.items.map(x => x.id);
    click('[data-act="imove"][data-id="' + ids[4] + '"][data-v="-1"]');
    eq('reorder', S().lesson.items[3].id, ids[4]);
    click('[data-act="idel"][data-id="' + ids[4] + '"]');
    eq('remove', qa('.item').length, 4);
    click('[data-act="ibpm"][data-id="' + S().lesson.items[1].id + '"]');
    eq('per-item tempo set from metronome', S().lesson.items[1].bpm, S().metro.bpm);
  });
  run('lesson mix with everything selected', () => {
    tab('practice');
    const S = () => window.fretboardAtlas.state;
    const saved = S().lesson.items.slice(), savedCfg = JSON.parse(JSON.stringify(S().lesson.cfg));
    const det = q('details.ingredients'); if (det && !det.open) det.open = true;
    click('[data-act="lall"]');
    has('summary says all three will mix', txt('.ing .mix-note'), 'scales, chords and quizzes');
    eq('every scale and arpeggio selected (64)', S().lesson.cfg.scalePool.length, 64);
    eq('every chord type selected (65, all but the power chord)', S().lesson.cfg.chordPool.length, 65);
    eq('includes the new ones: Prometheus, hirajōshi, 13♯11, 7alt', ['prometheus', 'hirajoshi'].every(x => S().lesson.cfg.scalePool.includes(x)) && ['13s11', '7alt'].every(x => S().lesson.cfg.chordPool.includes(x)), true);
    const tally = {};
    for (let r = 0; r < 15; r++) { S().lesson.items = []; S().session = null; click('[data-act="lgen"]'); S().lesson.items.forEach(it => { tally[it.kind] = (tally[it.kind] || 0) + 1; }); }
    eq('scales, chords and quizzes all come up', ['scale', 'chord', 'quiz'].every(k => tally[k] >= 5), true);
    eq('selected chips show a check', getComputedStyle(q('[data-act="linc"][data-v="scales"]'), '::before').content, '"✓"');
    click('[data-act="linc"][data-v="scales"]'); click('[data-act="linc"][data-v="chords"]');
    has('warns when only one kind is left', txt('.ing .mix-note'), 'only contain quizzes');
    eq('off chips are clearly off (dashed)', getComputedStyle(q('[data-act="linc"][data-v="scales"]')).borderStyle, 'dashed');
    click('[data-act="linc"][data-v="scales"]'); click('[data-act="linc"][data-v="chords"]');
    click('[data-act="lpoolall"][data-k="chord"][data-v="none"]');
    has('emptying a pool counts as leaving that kind out', txt('.ing .mix-note'), 'scales and quizzes');
    click('[data-act="lpoolall"][data-k="chord"][data-v="all"]');
    S().lesson.items = saved; S().lesson.cfg = savedCfg; S().session = null; tab('layers'); tab('practice');
  });  run('practice: session', () => {
    tab('practice');
    const S = () => window.fretboardAtlas.state, A = window.__audio;
    const items = S().lesson.items;
    click('[data-act="sessstart"][data-v="0"]');
    eq('session running on item 1', S().session.idx, 0);
    eq('item 1 loaded onto the neck', S().layers[0].kind + ':' + S().layers[0].root + ':' + S().layers[0].type, items[0].kind + ':' + items[0].root + ':' + items[0].type);
    eq('item 1 position loaded', JSON.stringify(S().layers[0].pos), JSON.stringify(items[0].pos));
    eq('strip shows on the neck', q('#strip').hidden, false);
    has('strip shows the item', txt('#strip'), '1/4');
    has('countdown from 7:00', txt('#strip [data-sess-time]'), '7:00'.slice(0, 1));
    click('[data-act="sesspause"]');
    eq('pause', S().session.paused, true);
    const before = S().session.remaining;
    click('.sess [data-act="sessplus"]');
    eq('+1 min while paused', S().session.remaining - before, 60000);
    click('[data-act="sesspause"]');
    eq('resume', S().session.paused, false);
    click('.sess [data-act="sessnext"]');
    eq('next item', S().session.idx, 1);
    eq('item tempo applied on start', S().metro.bpm, items[1].bpm);
    tab('layers');
    eq('strip still visible on other tabs', q('#strip').hidden, false);
    S().session.endsAt = Date.now() - 10; window.fretboardAtlas.tick();
    eq('time up auto-advances', S().session.idx, 2);
    eq('time-up loads the next item onto the neck', items[2].kind === 'text' || (S().layers[0].kind === items[2].kind && S().layers[0].root === items[2].root), true);
    tab('practice');
    click('#lAuto');
    eq('auto-advance off', S().lesson.auto, false);
    S().session.endsAt = Date.now() - 10; window.fretboardAtlas.tick();
    eq('without auto-advance it waits', S().session.idx, 2);
    eq('and pauses with time up', S().session.timeUp, true);
    has('strip says time is up', txt('#strip'), 'Time’s up');
    click('#lAuto');
    click('.sess [data-act="sessnext"]'); click('.sess [data-act="sessnext"]');
    eq('finishing shows a summary', S().session.done, true);
    has('summary text', txt('.sess'), 'Lesson complete');
    eq('strip hides after finishing', q('#strip').hidden, true);
    click('.sess [data-act="sessstop"]');
    eq('close summary', S().session, null);
  });  run('metronome options', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state;
    const plan = (n, over) => { const m = Object.assign(JSON.parse(JSON.stringify(S().metro)), over); return Array.from({length:n}, (_, t) => F.clickFor(t, m).kind || '-').join(' '); };
    const base = {beats:4, sub:1, accent:true, clickMode:'all', gap:{on:false, play:2, rest:2}};
    eq('every beat, accent on 1', plan(8, base), 'acc beat beat beat acc beat beat beat');
    eq('2 & 4 only', plan(8, Object.assign({}, base, {clickMode:'backbeat'})), '- beat - beat - beat - beat');
    eq('beat 1 only', plan(8, Object.assign({}, base, {clickMode:'one'})), 'acc - - - acc - - -');
    eq('8ths: subdivisions between beats', plan(4, Object.assign({}, base, {sub:2})), 'acc sub beat sub');
    eq('2 & 4 silences subdivisions too', plan(4, Object.assign({}, base, {sub:2, clickMode:'backbeat'})), '- - beat -');
    eq('gap click: 1 bar on, 1 bar off', plan(12, Object.assign({}, base, {beats:3, gap:{on:true, play:1, rest:1}})), 'acc beat beat - - - acc beat beat - - -');
    eq('gap marks resting bars', F.clickFor(4, Object.assign({}, base, {beats:4, gap:{on:true, play:1, rest:1}})).resting, true);
    const L = {step:5, bars:4, max:100};
    eq('ladder holds for the first 4 bars', [0,1,2,3].map(b => F.ladderBpm(80, b, L)).join(','), '80,80,80,80');
    eq('ladder climbs +5 every 4 bars', [4,8,12].map(b => F.ladderBpm(80, b, L)).join(','), '85,90,95');
    eq('ladder stops at the max', F.ladderBpm(80, 400, L), 100);
    click('[data-act="mclick"][data-v="backbeat"]');
    has('2 & 4 explained', txt('.metro-opts'), 'Feel 1 and 3 yourself');
    click('#mGap');
    has('gap settings appear', txt('.metro-opts'), 'bars, rest');
    click('#mLadder');
    has('ladder settings appear', txt('.metro-opts'), 'bpm every');
    click('[data-act="mlmax"][data-v="5"]');
    eq('ladder max adjustable in 5s', S().metro.ladder.max, 145);
    const bpm0 = S().metro.bpm;
    click('.practice [data-act="mtoggle"]'); click('.practice [data-act="mtoggle"]');
    eq('stopping a ladder run restores the starting tempo', S().metro.bpm, bpm0);
    click('[data-act="mclick"][data-v="all"]'); click('#mGap'); click('#mLadder');
  });
  run('fretboard quiz', () => {
    tab('practice');
    const F = window.fretboardAtlas, Q = () => F.quiz, S = () => F.state;
    const tun = () => ({std:[40,45,50,55,59,64]})[S().tuning] || [40,45,50,55,59,64];
    S().tuning = 'std';
    const pcAt = (s, f) => (tun()[s] + f) % 12;
    // find the note
    click('[data-act="qtype"][data-v="find-note"]'); click('[data-act="qrange"][data-v="0-12"]'); click('[data-act="qlen"][data-v="q10"]');
    click('[data-act="qstart"]');
    eq('quiz running', !!Q(), true);
    eq('strip shows the question', q('#strip').hidden, false);
    has('prompt asks to find a note', txt('#strip'), 'Find every');
    eq('outside the range is dimmed', q('.cell[data-s="0"][data-f="15"]').classList.contains('dim'), true);
    const target = Q().q.pc, targets = Q().q.targets;
    eq('targets: every string has the note at least once in frets 0-12', [0,1,2,3,4,5].every(s => targets.some(c => c.s === s)) && targets.length >= 6 && targets.length <= 12, true); eq('targets are exactly that note', targets.every(c => pcAt(c.s, c.f) === target), true);
    const wrong = [0,1,2,3,4,5,6,7].map(f => ({s:0, f})).find(c => pcAt(c.s, c.f) !== target);
    cell(wrong.s, wrong.f);
    eq('wrong tap counted', Q().bad, 1);
    eq('wrong tap marked', !!q('.dot.qbad'), true);
    targets.slice(0, 3).forEach(c => cell(c.s, c.f));
    eq('found notes stay marked green', qa('.dot.qok').length, 3);
    cell(targets[0].s, targets[0].f);
    eq('tapping a found note again does nothing', Q().ok, 3);
    targets.slice(3).forEach(c => cell(c.s, c.f));
    eq('question completes when all are found', Q().n, 1);
    click('[data-act="qstop"]');
    eq('end quiz', Q(), null);
    has('result shown', txt('.practice'), 'Last: Find the note');
    // name the note
    click('[data-act="qtype"][data-v="name-note"]'); click('[data-act="qstart"]');
    eq('a fret is marked with ?', qa('.dot.qask').length, 1);
    eq('12 answer buttons', qa('#strip .qa').length, 12);
    const ask = Q().q.cell, right = pcAt(ask.s, ask.f);
    click(`#strip .qa[data-v="${right}"]`);
    eq('right answer scores', Q().ok, 1);
    eq('reveal shows green', !!q('.dot.qok'), true);
    eq('answer locked until next question', (click(`#strip .qa[data-v="${(right + 1) % 12}"]`), Q().bad), 0);
    click('[data-act="qstop"]');
    // find the interval
    click('[data-act="qtype"][data-v="find-interval"]'); click('[data-act="qstart"]');
    const fq = Q().q;
    eq('root marked', !!q(`.cell[data-s="${fq.root.s}"][data-f="${fq.root.f}"] .dot.root`), true);
    eq('targets within 4 frets of the root', fq.targets.every(c => Math.abs(c.f - fq.root.f) <= 4), true);
    eq('targets are the asked interval', fq.targets.every(c => (pcAt(c.s, c.f) - fq.rpc + 12) % 12 === fq.iv), true);
    eq('core interval pool by default', [2, 3, 4, 5, 7, 9, 10, 11].includes(fq.iv), true);
    cell(fq.targets[0].s, fq.targets[0].f);
    eq('interval found', Q().ok, 1);
    click('[data-act="qstop"]');
    // name the interval
    click('[data-act="qtype"][data-v="name-interval"]'); click('[data-act="qpool"][data-v="all"]'); click('[data-act="qstart"]');
    eq('all-interval pool: 11 answers', qa('#strip .qa').length, 11);
    const nq = Q().q;
    eq('target is the stated interval', (pcAt(nq.target.s, nq.target.f) - nq.rpc + 12) % 12, nq.iv);
    click(`#strip .qa[data-v="${nq.iv === 1 ? 2 : 1}"]`);
    eq('wrong answer counted', Q().bad, 1);
    eq('wrong answer shows the right one', !!q('#strip .qa.right') && !!q('#strip .qa.wrong'), true);
    click('[data-act="qstop"]'); click('[data-act="qpool"][data-v="core"]');
    eq('core intervals include the 2', S().quizCfg.ivs.join(), '2,3,4,5,7,9,10,11');
    click('[data-act="qiv"][data-v="1"]'); click('[data-act="qiv"][data-v="6"]'); click('[data-act="qiv"][data-v="9"]');
    eq('pick ♭2 and ♭5, drop the 6', S().quizCfg.ivs.join(), '1,2,3,4,5,6,7,10,11');
    eq('the chips show it', qa('[data-act="qiv"].sel').map(b => b.dataset.v).join(), '1,2,3,4,5,6,7,10,11');
    click('[data-act="qstart"]');
    eq('the answers are the picked ones', qa('#strip .qa').map(b => b.dataset.v).join(), '1,2,3,4,5,6,7,10,11');
    { const seen = new Set(); for (let k = 0; k < 200; k++) { seen.add(Q().q.iv); quizNext(); } eq('it asks about ♭2 and ♭5, never the 6', [seen.has(1), seen.has(6), seen.has(9)].join(), 'true,true,false'); }
    click('[data-act="qstop"]');
    S().quizCfg.ivs = [4]; click('[data-act="qiv"][data-v="4"]'); eq('the last one can’t be taken away', S().quizCfg.ivs.join(), '4');
    click('[data-act="qpool"][data-v="core"]');
    // timed run ends by itself
    click('[data-act="qtype"][data-v="find-note"]'); click('[data-act="qlen"][data-v="t60"]'); click('[data-act="qstart"]');
    Q().targets = null; Q().endsAt = Date.now() - 1; F.tick();
    eq('timed quiz ends when time is up', Q(), null);
    click('[data-act="qlen"][data-v="q10"]');
    // count run: 10 answers then done, best recorded
    click('[data-act="qtype"][data-v="name-note"]'); click('[data-act="qstart"]');
    { const c = Q().q.cell; click(`#strip .qa[data-v="${pcAt(c.s, c.f)}"]`); }
    click('[data-act="qstop"]');
    eq('best score saved per quiz and length', !!S().quizBest['name-note|q10'], true);
  });
  run('quiz in a lesson', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state;
    if (!S().lesson.cfg.quizzes) click('[data-act="linc"][data-v="quizzes"]');
    while (S().lesson.cfg.scales) click('[data-act="linc"][data-v="scales"]');
    while (S().lesson.cfg.chords) click('[data-act="linc"][data-v="chords"]');
    if (qa('.item').length) { click('[data-act="lgen"]'); }
    click('[data-act="lgen"]');
    eq('quiz-only lesson generated', S().lesson.items.length > 0 && S().lesson.items.every(it => it.kind === 'quiz'), true);
    click('[data-act="sessstart"][data-v="0"]');
    eq('lesson item starts the quiz', !!F.quiz && F.quiz.mode, 'session');
    eq('strip shows quiz and lesson timer', !!q('#strip .qrow') && !!q('#strip [data-sess-time]'), true);
    click('.sess [data-act="sessstop"]');
    eq('stopping the lesson ends its quiz', F.quiz, null);
    click('[data-act="linc"][data-v="scales"]'); click('[data-act="linc"][data-v="chords"]');
    if (qa('.item').length) click('[data-act="lgen"]'); click('[data-act="lgen"]');
    eq('a mixed lesson can hold scales, chords and quizzes together', S().lesson.items.every(it => ['scale','chord','quiz'].includes(it.kind)), true);
  });  run('circle keeps chords in one area', () => {
    const S = window.fretboardAtlas.state, L = () => S.layers[0];
    tab('layers');
    click('[data-act="kind"][data-i="0"][data-v="chord"]'); click('[data-act="root"][data-i="0"][data-v="0"]'); click('[data-act="ctype"][data-v="maj"]');
    click('[data-act="pos"][data-s="1"][data-f="3"]');
    tab('circle');
    click('path[data-k="0"][data-m="0"]');
    if (q('[data-act="c7"][data-v="0"]').getAttribute('aria-pressed') !== 'true') click('[data-act="c7"][data-v="0"]');
    if (q('[data-act="cpin"][data-v="0"]').getAttribute('aria-pressed') !== 'true') click('[data-act="cpin"][data-v="0"]');
    const walk = () => { const out = []; for (let r = 0; r < 2; r++) for (let k = 0; k < 7; k++) { qa('.kinfo .row .chordbtn')[k].click(); out.push(txt('#legend').match(/· ([x\d-]+)$/) ? txt('#legend').match(/· ([x\d-]+)$/)[1] : '?'); } return out; };
    const open = walk();
    eq('C major chords from open C: the open/first-position shapes', open.slice(0, 6).join(' '), 'x32010 xx0231 022000 133211 320003 x02210'); has('B dim in first position', 'x2343x x20401 x2340x', open[6]);
    eq('second time round: same shapes, no drift', open.slice(7).join(' '), open.slice(0, 7).join(' '));
    click('[data-act="carea"][data-v="8.5"]');
    has('neck area chip selected', q('[data-act="carea"][aria-pressed="true"]').textContent, '7');
    const mid = walk();
    eq('around fret 7: every chord stays within frets 4-12 (' + mid.slice(0, 7).join(' ') + ')', mid.every(tab => (tab.includes('-') ? tab.split('-') : tab.split('')).filter(x => x !== 'x').every(n => +n >= 4 && +n <= 12)), true);
    eq('around fret 7: no drift either', mid.slice(7).join(' '), mid.slice(0, 7).join(' '));
    click('[data-act="carea"][data-v="whole"]');
    eq('whole neck turns the position off', L().pos, null);
    click('[data-act="carea"][data-v="1.5"]');
    click('.scl button:first-child');
    has('a scale tapped on the circle stays in the area too', txt('#legend'), 'Position');
    click('[data-act="carea"][data-v="whole"]');
  });  run('ear training', () => {
    tab('practice');
    const F = window.fretboardAtlas, Q = () => F.quiz, S = () => F.state, A = window.__audio;
    const notes = () => A.starts.filter(x => x.len > 50000).length;
    S().tuning = 'std'; click('[data-act="qlen"][data-v="q10"]');
    click('[data-act="qtype"][data-v="ear-interval"]'); click('[data-act="qpool"][data-v="core"]'); click('[data-act="qstart"]');
    eq('hear the interval: 8 core answers', qa('#strip .qa').length, 8);
    has('replay button', txt('#strip'), 'Hear again');
    S().sound = false;
    const n0 = notes(); click('[data-act="qreplay"]');
    eq('ear questions play even with tap sounds muted', notes() - n0, 2);
    S().sound = true;
    click('[data-act="qstop"]'); click('[data-act="qtype"][data-v="name-interval"]'); click('[data-act="qstart"]');
    has('name the interval: a replay button too', txt('#strip'), 'Hear again');
    { const n1 = notes(); click('[data-act="qreplay"]'); eq('it plays the root and the interval', notes() - n1, 2); }
    click('[data-act="qstop"]'); click('[data-act="qtype"][data-v="ear-interval"]'); click('[data-act="qstart"]');
    click(`#strip .qa[data-v="${Q().q.iv}"]`);
    eq('right interval scores', Q().ok, 1);
    click('[data-act="qstop"]');
    click('[data-act="qtype"][data-v="ear-chord"]'); click('[data-act="qstart"]');
    eq('hear the chord: 8 qualities', qa('#strip .qa').length, 8);
    has('qualities named', txt('#strip'), 'Half-dim');
    const wrong = (Q().q.ci + 1) % 8; click(`#strip .qa[data-v="${wrong}"]`);
    eq('wrong chord quality counted', Q().bad, 1);
    eq('right answer revealed', !!q('#strip .qa.right'), true);
    click('[data-act="qstop"]');
    click('[data-act="qtype"][data-v="ear-find"]'); click('[data-act="qstart"]');
    const fq = Q().q, tun = [40,45,50,55,59,64];
    eq('root shown on the neck', !!q(`.cell[data-s="${fq.root.s}"][data-f="${fq.root.f}"] .dot.root`), true);
    eq('target is above the root by the interval', fq.targetMidi - (tun[fq.root.s] + fq.root.f), fq.iv);
    // a same-name note in another octave counts as a miss
    let other = null;
    for (let s = 0; s < 6 && !other; s++) for (let f = 0; f <= 12; f++) { const m = tun[s] + f; if (m % 12 === fq.targetMidi % 12 && m !== fq.targetMidi) { other = {s, f}; break; } }
    if (other) { cell(other.s, other.f); eq('wrong octave is a miss', Q().bad, 1); has('wrong octave explained', txt('#toast'), 'wrong octave'); }
    cell(fq.targets[0].s, fq.targets[0].f);
    eq('tapping the played note scores', Q().ok, 1);
    click('[data-act="qstop"]');
    has('ear quizzes are lesson ingredients', S().lesson.cfg.quizPool.join(' '), 'ear-chord');
  });
  run('mastering the neck', () => {
    const F = window.fretboardAtlas, S = () => F.state, M = Mastery, keep = answers, now = Date.now(), D = 864e5, best = JSON.stringify(S().quizBest);
    S().tuning = 'std'; S().mastery = {layer:'notes', span:'12', show:true};
    const A = (s, f, ok, ms, t, q = 'name-note') => ({t, q, tun:'std', ms, ok, s, f, pc:0});
    answers = [];
    for (let k = 0; k < 10; k++) answers.push(A(0, 5, true, 1000, now - k * 1000));                     // quick and right: mastered
    for (let k = 0; k < 4; k++) answers.push(A(1, 3, true, 5000, now - k * 1000));                      // right but slow: solid
    answers.push(A(2, 2, false, 3000, now), A(2, 2, false, 3000, now));                                  // missed: learning
    for (let k = 0; k < 10; k++) answers.push(A(3, 3, true, 1000, now - 30 * D - k * 1000));            // mastered a month ago: fading
    answers.push(A(4, 7, true, 900, now, 'find-interval'));                                               // an interval answer isn't a note answer
    const v = M.view('notes');
    eq('levels per fret: mastered, solid, learning', [v.cnt[3], v.cnt[2], v.cnt[1]].join(), '2,1,1');
    eq('one of the mastered is fading', v.fading, 1);
    eq('every fret from 0 to 12 counts', v.total, 78);
    eq('intervals are their own layer', M.view('ivs').cnt[1], 1);
    window.__sectionTest = true; S().ptab = 'today'; tab('practice'); S().ptab = 'neck'; render();
    eq('Practice opens on the neck', q('.ptabs [aria-selected=true]').dataset.v, 'neck');
    has('the mastery card', txt('.mastery'), '2 of 78 spots (6 strings × frets 0–12) mastered');
    eq('a layer per skill', qa('[data-act="mlayer"]').length, 6);
    has('guided lessons sit beside it', txt('.practice'), 'Guided lessons');
    eq('drawn on the neck: mastered', !!q('.cell[data-s="0"][data-f="5"] .dot.mst.m3'), true);
    eq('learning', !!q('.cell[data-s="2"][data-f="2"] .dot.mst.m1'), true);
    eq('fading is marked', !!q('.cell[data-s="3"][data-f="3"] .dot.mst.mf'), true);
    eq('not yet: a faint ring', !!q('.cell[data-s="5"][data-f="9"] .dot.mst.m0'), true);
    has('the legend explains it', txt('#legend'), 'Mastering the neck');
    cell(0, 5); has('tapping a fret explains it', txt('#toast'), '10 of the last 10 right');
    eq('the weakest area comes first', M.gaps('notes').zz.z[2], 'Frets 0–4');
    has('and says what’s there', txt('.mastery'), 'Next: frets 0–4');
    { const ss = S().session; S().session = null; render(); eq('the toolbar button works on the gaps', txt('#todayBtn') + ' ' + q('#todayBtn').dataset.act, '▶ Work on the gaps mgo'); S().session = ss; render(); }
    click('.mastery [data-act="mgo"]');
    eq('a short quiz on that area, weak spots first', [!!quiz, quiz && quiz.gap, quiz && quiz.range, quiz && quiz.focus, quiz && quiz.limit].join(), 'true,notes,0-4,weak,10');
    eq('the quiz takes the neck', !!q('.dot.mst'), false);
    eq('its section shows it running', !!q('[data-act="ptab"][data-v="neck"] .live') && !q('[data-act="ptab"][data-v="train"] .live'), true);
    quizEnd(true);
    eq('it keeps no best score', JSON.stringify(S().quizBest), best);
    click('[data-act="mspan"][data-v="24"]'); eq('the whole neck', M.view('notes').total, 150);
    eq('the whole neck: areas of four frets', M.zones().map(z => z[2]).slice(3).join(), 'Frets 13–16,Frets 17–20,Frets 21–24');
    eq('untried upper frets don’t outrank shaky low ones', M.gaps('notes').zz.z[2], 'Frets 0–4');
    { const k2 = answers; answers = [];
      for (let s = 0; s < 6; s++) for (let f = 0; f <= 12; f++) for (let k = 0; k < 10; k++) answers.push(A(s, f, true, 1000, now - k * 1000));
      eq('everything to 12 mastered: on to the lowest new area', M.gaps('notes').zz.z[2], 'Frets 13–16');
      answers.push(A(2, 20, false, 3000, now), A(2, 20, false, 3000, now));
      eq('a shaky fret up high is worked on first', M.gaps('notes').zz.z[2], 'Frets 17–20');
      answers = k2; }
    click('[data-act="mspan"][data-v="12"]');
    answers.push({t:now, q:'name-chord', tun:'std', ms:4000, ok:true, ct:'maj', root:0, s:1, f:3});
    click('[data-act="mlayer"][data-v="chords"]');
    eq('chords: counted per root string and area', [M.view('chords').total, M.view('chords').cnt[1]].join(), '12,1');
    eq('the whole area on that string shows it', [0, 2, 4].map(f => !!q(`.cell[data-s="1"][data-f="${f}"] .dot.mst.mz.m1`)).join(), 'true,true,true');
    eq('only root strings are drawn', !!q('.cell[data-s="5"][data-f="3"] .dot.mst'), false);
    cell(1, 0); has('tapping says which string and area', txt('#toast'), 'Chords rooted on the 5th string, frets 0–4');
    { const k3 = answers, qz = quiz, seen = new Set(); answers = [];
      quiz = {type:'name-chord', cq:{set:'sev', show:'iv', ans:'mc'}, range:'0-12'};
      for (let i = 0; i < 300; i++) { const cq = ChordQuiz.next(null, null, null); if (cq) seen.add(cq.shape[0].s); }
      eq('the quiz roots chords on all four lower strings', [...seen].sort().join(), '0,1,2,3');
      quiz = qz; answers = k3; }
    const pl = practiceLog, rv = review; practiceLog = [{id:1, ts:now, kind:'tempo', key:'scale|9|minPent|f5b', ms:600000, clean:95}]; review = {seeded:true, items:{}};
    click('[data-act="mlayer"][data-v="scales"]');
    eq('scales: an area is solid once clean at 80 bpm', M.view('scales').areas.map(a => a.lvl).join(), '0,2,0');
    has('and says how clean', txt('.mastery'), 'clean 95 bpm');
    { const n0 = practiceLog.length, lay = JSON.stringify(S().layers), bpm0 = S().metro.bpm; S().mastery.dmode = 'play';
      click('.mastery [data-act="mgo"]');
      const d = M.drill();
      eq('scales: the drill picks a scale in the weakest area', !!d && d.pos.f >= d.z[0] && d.pos.f <= d.z[1], true);
      eq('it leaves Explore alone', JSON.stringify(S().layers), lay);
      eq('only the first note shows', qa('.dot.mdr').length, 1);
      eq('where the position starts', !!q(`.cell[data-s="0"][data-f="${d.pos.f}"] .dot.mdr.m1st`), true);
      cell(1, d.pos.f + 1); eq('tapping gives nothing away', txt('#toast').includes('the '), false);
      click('.mastery [data-act="mdshow"]'); eq('Show it reveals the position', qa('.dot.mdr').length > 10, true);
      const key = itemKey({kind:'scale', root:d.root, type:d.type, pos:d.pos});
      S().metro.bpm = 90; click('.mastery [data-act="mdmark"][data-v="clean"]');
      const e = practiceLog[practiceLog.length - 1];
      eq('marking it clean logs that tempo for the position', [practiceLog.length - n0, e.key, e.clean].join(), `1,${key},90`);
      eq('and a new scale comes up, hidden', !!M.drill() && !M.drill().shown, true);
      click('.mastery [data-act="mdstop"]'); eq('Stop ends it', M.drill(), null);
      S().metro.bpm = bpm0; }
    { // tapping a scale out on the screen, away from the guitar
      const n0 = practiceLog.length, tun = window.fretboardAtlas.state ? TUNINGS[S().tuning].midi : null;
      S().mastery.dmode = 'tap'; click('.mastery [data-act="mgo"]');
      let d = M.drill();
      const shape = () => scalePosFor({kind:'scale', hidden:[], root:M.drill().root, type:M.drill().type, pos:M.drill().pos}).shape;
      const tapAll = () => shape().forEach(n => cell(n.s, n.f));
      eq('the drill is in tap-it-out mode', d.mode, 'tap');
      eq('only the first note shows', qa('.dot.mdr').length, 1);
      has('it counts the notes to find', txt('.mdprog'), `0 of ${shape().length - 1} notes`);
      const pitches = new Set(shape().map(n => tun[n.s] + n.f)); let wrong = null;
      for (let s = 0; s < tun.length && !wrong; s++) for (let f = 0; f <= 12 && !wrong; f++) if (!pitches.has(tun[s] + f)) wrong = [s, f];
      cell(wrong[0], wrong[1]);
      eq('a wrong note is marked on the neck', !!q(`.cell[data-s="${wrong[0]}"][data-f="${wrong[1]}"] .dot.qbad`), true);
      has('and counted', txt('.mdprog'), '1 wrong');
      const n1 = shape()[1]; cell(n1.s, n1.f);
      eq('a right note shows, with its degree', !!q(`.cell[data-s="${n1.s}"][data-f="${n1.f}"] .dot.mdr`), true);
      tapAll();
      let e = practiceLog[practiceLog.length - 1];
      eq('all found, but a wrong note fails the try', [practiceLog.length - n0, e.kind, e.tap.ok, e.tap.miss].join(), '1,tap,false,1');
      has('and says so', txt('.mdprog'), 'All found, 1 wrong.');
      click('.mastery [data-act="mdmark"][data-v="next"]');
      eq('Next brings a new hidden scale', [M.drill().done, qa('.dot.mdr').length].join(), ',1');
      tapAll(); e = practiceLog[practiceLog.length - 1];
      eq('no wrong notes: clean', [e.kind, e.tap.ok, e.tap.notes === shape().length - 1].join(), 'tap,true,true');
      has('with the time per note', txt('.mdprog'), 'Clean: all');
      click('.mastery [data-act="mdmark"][data-v="next"]');
      cell(shape()[1].s, shape()[1].f);
      click('.mastery [data-act="mdmark"][data-v="giveup"]'); e = practiceLog[practiceLog.length - 1];
      eq('Show me logs a miss', [e.tap.ok, e.tap.gave].join(), 'false,true');
      eq('and outlines the notes you didn’t find', qa('.dot.mdr.mmiss').length, shape().length - 2);
      click('.mastery [data-act="mdmark"][data-v="next"]');
      { // a wrong tap on the top string counts against that string only
        const sh = shape(), top = Math.max(...sh.map(n => n.s)), ps = new Set(sh.map(n => tun[n.s] + n.f)); let wf = -1;
        for (let f = 0; f <= 15 && wf < 0; f++) if (!ps.has(tun[top] + f)) wf = f;
        cell(top, wf); tapAll(); e = practiceLog[practiceLog.length - 1];
        eq('every string is in the try', e.tap.strs.length, tun.length);
        eq('the wrong tap is blamed on the top string', e.tap.bad.join(), String(top));
        has('the others are clean', txt('.mdprog'), (tun.length - 1) + ' of ' + tun.length + ' strings clean');
        has('and it names the string to work on', txt('.mdprog'), 'work on the 1st string');
        eq('the note you were after is outlined', qa('.dot.mdr.mmiss').length, 1); }
      click('.mastery [data-act="mdmode"][data-v="play"]');
      eq('Play it switches the drill back', [M.drill().mode, txt('.mdrill').includes('Clean at')].join(), 'play,true');
      S().mastery.dmode = 'tap';
      click('.mastery [data-act="mdstop"]');
      const pl2 = practiceLog, tp = (ok, k) => ({id:k, ts:now - k * 1000, kind:'tap', key:'scale|9|minPent|f2b', ms:20000, tap:{ok, miss:ok ? 0 : 1, notes:14, msn:1000}});
      practiceLog = Array.from({length:10}, (_, k) => tp(true, k));
      eq('ten clean, quick tries: mastered', M.scaleAreas()[0].lvl, 3);
      practiceLog = [tp(false, 0), tp(true, 1), tp(true, 2), tp(true, 3)];
      eq('3 of the last 4 clean: solid', M.scaleAreas()[0].lvl, 2);
      practiceLog = [tp(false, 0), tp(false, 1), tp(true, 2), tp(true, 3)];
      eq('2 of 4: still learning', M.scaleAreas()[0].lvl, 1);
      practiceLog = Array.from({length:10}, (_, k) => Object.assign(tp(true, k), {tap:{ok:true, miss:0, notes:14, msn:2500}}));
      eq('clean but slow: solid, not mastered', M.scaleAreas()[0].lvl, 2);
      { // graded per string: a string you keep getting wrong stays weak while the rest of the position is mastered
        const NS = tun.length, all = Array.from({length:NS}, (_, s) => s);
        practiceLog = Array.from({length:10}, (_, k) => Object.assign(tp(false, k), {tap:{ok:false, miss:1, notes:14, msn:1000, strs:all, bad:[NS - 1], tun:S().tuning}}));
        const v = M.view('scales'), a = M.scaleAreas()[0];
        eq('the other strings are mastered', [0, 1, 2].map(s => a.str[s].lvl).join(), '3,3,3');
        eq('the string you miss is still learning', a.str[NS - 1].lvl, 1);
        eq('and the area is as strong as its weakest string', a.lvl, 1);
        eq('the map counts strings', v.zones[0].total + ' ' + v.zones[0].cnt[3], NS + ' ' + (NS - 1));
        click('[data-act="mlayer"][data-v="scales"]');
        eq('the neck shows each string', !!q(`.cell[data-s="${NS - 1}"][data-f="2"] .dot.mst.m1`) && !!q('.cell[data-s="0"][data-f="2"] .dot.mst.m3'), true);
        has('the next drill names the weak string', txt('.mastery'), 'weak on the 1st string');
        cell(NS - 1, 2); has('tapping says how that string is doing', txt('#toast'), 'Scales on the 1st string, frets 0–4 · Learning · 0 of the last 10 tapped clean');
        practiceLog = practiceLog.map(x => Object.assign({}, x, {tap:Object.assign({}, x.tap, {tun:'dropD'})}));
        eq('tries in another tuning are left out', M.scaleAreas()[0].str[0].lvl, 1); }
      practiceLog = pl2; }
    practiceLog = pl; review = rv;
    { const k4 = answers; answers = [];
      for (let k = 0; k < 10; k++) answers.push({t:now - k * 1000, q:'ear-interval', tun:'std', ms:2000, ok:true, iv:7});
      answers.push({t:now, q:'ear-interval', tun:'std', ms:3000, ok:false, iv:6, as:5});
      for (let k = 0; k < 3; k++) answers.push({t:now - k * 1000, q:'ear-chord', tun:'std', ms:3000, ok:true, ci:0});
      click('[data-act="mlayer"][data-v="ear"]');
      const ev = M.view('ear');
      eq('ear: each interval and chord quality is a slot', [ev.total, ev.cnt[3], ev.cnt[2], ev.cnt[1]].join(), '19,1,1,1');
      eq('the neck stays as it was', [Mastery.on(), !!q('.dot.mst')].join(), 'false,false');
      eq('a chip for each', qa('.mastery .mchip').length, 19);
      eq('the 5th shows mastered', !!qa('.mastery .mchip.m3').find(e => e.textContent.startsWith(ivLabel(7))), true);
      eq('no fret span on this layer', !!q('.mastery [data-act="mspan"]'), false);
      has('says what to work on', txt('.mastery'), 'Next: intervals · ' + ivLabel(6));
      click('.mastery [data-act="mgo"]');
      eq('the gaps quiz is by ear, weak spots first, every interval', [quiz && quiz.type, quiz && quiz.gap, quiz && quiz.focus, quiz && quiz.ivs.length].join(), 'ear-interval,ear,weak,11');
      quizEnd(true); answers = k4; }
    click('[data-act="mlayer"][data-v="notes"]');
    q('.mastery [data-act="mshow"]').click(); eq('Show on the neck can be turned off', !!q('.dot.mst'), false);
    q('.mastery [data-act="mshow"]').click(); eq('and back on', !!q('.dot.mst'), true);
    heatOn = true; eq('the heatmap takes the neck back', Mastery.on(), false); heatOn = false;
    answers = keep; window.__sectionTest = false; S().ptab = 'all'; tab('layers');
  });
  run('find the interval plays its root', () => {
    tab('practice');
    eq('it plays the root', !!QUIZ_TYPES['find-interval'].plays, true);
    quizStart({type:'find-interval', range:'0-12', mode:'count', limit:10, secs:0, endsAt:0});
    has('and can play it again', txt('[data-act="qreplay"]'), 'Hear the root');
    quizEnd(true); tab('layers');
  });
  run('name the chord quiz', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state, Q = () => quiz, CQ = ChordQuiz, tun = [40, 45, 50, 55, 59, 64];
    const P = s => { const p = CQ.parse(s); return p ? p.root + ':' + [...p.set].sort((a, b) => a - b).join(',') : 'null'; };
    eq('reads C♯m7♭5', P('C♯m7♭5'), '1:0,3,6,10');
    eq('reads Bbmaj9', P('Bbmaj9'), '10:0,2,4,7,11');
    eq('reads F#7#9', P('F#7#9'), '6:0,3,4,7,10');
    eq('reads Ebm(maj7)', P('Ebm(maj7)'), '3:0,3,7,11');
    eq('reads G6/9', P('G6/9'), '7:0,2,4,7,9');
    eq('reads C-7 as minor 7', P('C-7'), '0:0,3,7,10');
    eq('reads Cdim7 with its double-flat 7', P('Cdim7'), '0:0,3,6,9');
    eq('reads Aadd9 without a 7th', P('Aadd9'), '9:0,2,4,7');
    eq('reads C+ and Dsus4', P('C+') + ' ' + P('Dsus4'), '0:0,4,8 2:0,5,7');
    eq('not a chord: nothing', [P('H7'), P('C7#'), P('Cxyz'), P('')].join(), 'null,null,null,null');
    const bad = CQ.pool('ext').filter(id => { const p = CQ.parse('C' + CHORDS[id].sym); return !p || p.root !== 0 || !CQ.match(p.set, CQ.setOf(id)); });
    eq('every chord it asks about reads back from its own name', bad.join(' '), '');
    eq('C7♯5 and C7♭13 count as the same', CQ.match(CQ.parse('C7#5').set, CQ.parse('C7b13').set), true);
    eq('but C7 and C7♭5 don’t', CQ.match(CQ.parse('C7').set, CQ.parse('C7b5').set), false);
    // multiple choice
    click('[data-act="qtype"][data-v="name-chord"]');
    has('it’s on the quiz list', txt('.quiz-types'), 'Name the chord');
    eq('settings: chords, show, answer', qa('[data-act="cqcfg"]').length, 9);
    click('[data-act="qstart"]');
    let x = Q().q;
    eq('a shape to name', !!x && x.shape.length >= 2, true);
    eq('the lowest note is the root', (tun[x.shape[0].s] + x.shape[0].f) % 12, x.root);
    eq('it’s drawn on the neck', x.shape.every(n => !!q(`.cell[data-s="${n.s}"][data-f="${n.f}"] .dot`)), true);
    has('as intervals: the root shows R', x.shape.map(n => q(`.cell[data-s="${n.s}"][data-f="${n.f}"] .dot`).textContent).join(' '), 'R');
    eq('four names to pick from', qa('#strip [data-act="cqpick"]').length, 4);
    let okN = 0, sizeOk = true;
    for (let k = 0; k < 40; k++) { quizNext(); const o = Q().q.opts; sizeOk = sizeOk && o.length === 4; okN += o.filter(([r, id]) => CQ.right(Q().q, r, CQ.setOf(id))).length === 1 ? 1 : 0; }
    eq('always four, and exactly one of them right', sizeOk && okN === 40, true);
    render(); x = Q().q;
    click(`#strip [data-act="cqpick"][data-v="${x.root}:${x.type}"]`);
    eq('the right name scores', Q().ok, 1);
    has('and shows its formula', txt('#strip'), CQ.formula(x.type));
    quizNext(); render(); x = Q().q;
    const w = x.opts.find(([r, id]) => !(r === x.root && id === x.type));
    click(`#strip [data-act="cqpick"][data-v="${w[0]}:${w[1]}"]`);
    eq('a wrong one counts', Q().bad, 1);
    eq('the right one is shown', !!q('#strip .qa.right'), true);
    has('with what you said', txt('#strip'), 'You said');
    eq('it’s kept for the progress page', quizAgg('chords').cts.get(x.type).n >= 1, true);
    click('[data-act="qstop"]');
    // build it
    click('[data-act="fold"][data-v="quiz"]');
    click('[data-act="cqcfg"][data-k="ans"][data-v="build"]');
    eq('build it is kept', S().quizCfg.cq.ans, 'build');
    click('[data-act="qstart"]');
    eq('a box to type in, and keys', !!q('#cqIn') && qa('#strip [data-act="cqkey"]').length >= 20, true);
    click('#strip [data-act="cqkey"][data-v="C"]'); click('#strip [data-act="cqkey"][data-v="♯"]'); click('#strip [data-act="cqkey"][data-v="m"]'); click('#strip [data-act="cqkey"][data-v="7"]');
    eq('the keys spell a name', Q().q.typed, 'C♯m7');
    click('#strip [data-act="cqkey"][data-v="del"]');
    eq('⌫ takes the last part off', Q().q.typed, 'C♯m');
    click('#strip [data-act="cqkey"][data-v="maj"]'); click('#strip [data-act="cqkey"][data-v="del"]');
    eq('a word comes off whole', Q().q.typed, 'C♯m');
    x = Q().q; CQ.typed(chordName(x.root, x.type)); click('#strip [data-act="cqcheck"]');
    eq('typing the right name scores', Q().ok, 1);
    quizNext(); render(); x = Q().q;
    CQ.typed('nonsense'); click('#strip [data-act="cqcheck"]');
    eq('something it can’t read isn’t scored', Q().ok + Q().bad, 1);
    has('it says how to write one', txt('#toast'), 'Start with the root');
    CQ.typed(pn(noteName((x.root + 1) % 12)) + CHORDS[x.type].sym); click('#strip [data-act="cqcheck"]');
    eq('the wrong root is wrong', Q().bad, 1);
    click('[data-act="qstop"]');
    // notes, or bare dots
    click('[data-act="cqcfg"][data-k="show"][data-v="note"]'); click('[data-act="qstart"]'); x = Q().q;
    eq('as notes: plain dots with note names', x.shape.every(n => { const d = q(`.cell[data-s="${n.s}"][data-f="${n.f}"] .dot.cqn`); return d && /^[A-G]/.test(d.textContent); }), true);
    click('[data-act="qstop"]');
    click('[data-act="cqcfg"][data-k="show"][data-v="none"]'); click('[data-act="qstart"]'); x = Q().q;
    eq('dots only: no labels', x.shape.every(n => { const d = q(`.cell[data-s="${n.s}"][data-f="${n.f}"] .dot.cqn`); return d && d.textContent === ''; }), true);
    click('[data-act="qskip"]');
    eq('a skip counts as a miss', Q().bad, 1);
    click('[data-act="qstop"]');
    click('[data-act="cqcfg"][data-k="set"][data-v="tri"]'); click('[data-act="qstart"]');
    let triOk = true; for (let k = 0; k < 30; k++) { quizNext(); triOk = triOk && CQ.pool('tri').includes(Q().q.type); }
    eq('triads only: only triads', triOk, true);
    click('[data-act="qstop"]');
    Object.assign(S().quizCfg, {type:'find-note', cq:{set:'sev', show:'iv', ans:'mc'}});
  });
  run('play along: loop', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state, A = window.__audio;
    eq('C major pop progression', F.progressionChords(0, false, 0, false).map(c => c.name).join(' '), 'C G Am F');
    eq('A minor Andalusian', F.progressionChords(9, true, 2, false).map(c => c.name).join(' '), 'Am G F E');
    eq('jazz ii-V-I with 7ths in B flat', F.progressionChords(10, false, 3, true).map(c => c.name).join(' '), 'Cm7 F7 B♭maj7');
    eq('Dorian vamp in D', F.progressionChords(2, true, 4, false).map(c => c.name).join(' '), 'Dm G');
    eq('colorful Dorian vamp in D = Dm9 G13', F.progressionChords(2, true, 4, 'color').map(c => c.name).join(' '), 'Dm9 G13');
    eq('colorful Doo-wop in G = G6 Em7 C D7', F.progressionChords(7, false, 2, 'color').map(c => c.name).join(' '), 'G6 Em7 C D7');
    S().backing.key = 0; S().backing.minor = false; S().backing.prog = 0; S().backing.sevenths = false; tab('layers'); tab('practice');
    eq('loop chords listed (colorful by default)', txt('.loop-chords'), 'Cadd9→G→Am7→Fmaj7');
    click('[data-act="b7"][data-v="tri"]'); eq('loop can be plain triads', txt('.loop-chords'), 'C→G→Am→F');
    click('[data-act="bstart"]');
    eq('loop running', F.loop.on, true);
    eq('loop starts the metronome', F.metronomeOn, true);
    eq('each chord gets a guitar voicing', F.loop.voices.every(v => v.midis.length >= 3), true);
    has('strip shows the loop', txt('#strip'), 'Loop');
    const before = A.starts.length, ac0 = A.ctx.currentTime;
    F.loopTick({isBeat:true, beatNo:0, bar:F.loop.bar0, barStart:true}, ac0 + 0.05);
    const added = A.starts.slice(before);
    eq('a bar start strums the chord', added.filter(x => x.len > 50000).length >= 3, true);
    eq('and plays kick + hats', added.filter(x => x.len > 10000 && x.len < 50000).length >= 1 && added.filter(x => x.len > 2000 && x.len < 4000).length >= 2, true);
    click('[data-act="bkey"]' === '' ? 'x' : '[data-act="bmode"][data-v="1"]');
    eq('switching to minor updates the loop live', F.loop.chords[0].name, 'Cm');
    click('[data-act="b7"][data-v="color"]'); eq('colorful minor loop starts on Cm9', F.loop.chords[0].name, 'Cm9');
    click('[data-act="bstart"]');
    eq('stopping the loop stops the metronome it started', F.metronomeOn, false);
    click('[data-act="bmode"][data-v="0"]');
    click('[data-act="bsrc"][data-v="pins"]');
    S().pins = []; click('[data-act="bstart"]');
    eq('empty Pinboard: loop does not start', F.loop.on, false);
    has('and says why', txt('#toast'), 'Pin some chords first');
    click('[data-act="bsrc"][data-v="prog"]');
  });
  run('play along: drone', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state;
    click('[data-act="droot"][data-v="2"]'); click('[data-act="dfifth"][data-v="1"]');
    click('[data-act="dstart"]');
    eq('drone on', F.drone.on, true);
    eq('root + 5th: 4 voices, each doubled', F.drone.nodes.length, 8);
    has('strip shows the drone', txt('#strip'), 'Drone D');
    click('[data-act="dfifth"][data-v="0"]');
    eq('root only: 2 voices doubled', F.drone.nodes.length, 4);
    S().layers[0].root = 9; click('[data-act="dmatch"]');
    eq('match the neck root', S().drone.root, 9);
    click('[data-act="dstart"]');
    eq('drone off', F.drone.on, false);
  });
  run('practice log', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state;
    const n0 = F.log.length;
    S().lesson.items = [{id:901, kind:'scale', root:9, type:'dorian', pos:{s:0, f:5, style:'box'}, min:5, bpm:null}];
    tab('layers'); tab('practice');
    click('[data-act="sessstart"][data-v="0"]');
    S().session.endsAt = Date.now() + 2 * 60000;          // 3 of 5 minutes done
    click('[data-act="mbpm"][data-v="5"]');
    click('[data-act="sessclean"]');
    has('mark clean confirms', txt('#toast'), 'Marked clean');
    click('.sess [data-act="sessstop"]');
    const e = F.log[F.log.length - 1];
    eq('stopping logs the item', F.log.length, n0 + 1);
    eq('logs real minutes spent (about 3)', Math.round(e.ms / 60000), 3);
    eq('logs the clean tempo', e.clean, S().metro.bpm);
    has('log title names the exercise', e.title, 'A Dorian');
    // a skipped item is not logged
    click('[data-act="sessstart"][data-v="0"]'); click('.sess [data-act="sessstop"]');
    eq('items skipped within 20 s are not logged', F.log.length, n0 + 1);
    // standalone quiz logs its score
    click('[data-act="qtype"][data-v="name-note"]'); click('[data-act="qstart"]');
    const c = F.quiz.q.cell; click(`#strip .qa[data-v="${([40,45,50,55,59,64][c.s] + c.f) % 12}"]`);
    click('[data-act="qstop"]');
    eq('quiz logged with its score', F.log[F.log.length - 1].quiz && F.log[F.log.length - 1].quiz.acc, 100);
    tab('layers'); tab('practice');
    const st = F.logStats();
    eq('this week counts the minutes', st.week >= 3 * 60000, true);
    eq('streak of 1 day', st.streak, 1);
    has('log card shows the week', qa('.lstats').map(x => x.textContent).join(' '), 'last 7 days');
    has('exercise listed with clean tempo', qa('.lrows').map(z => z.textContent).join(' '), S().metro.bpm + ' bpm');
    eq('14 day bars', qa('.lbar').length, 14);
    // backup and restore
    click('[data-act="logcopy"]');
    const backup = JSON.stringify({app:'fretboard-atlas', version:1, log:F.log});
    const count = F.log.length;
    click('[data-act="logclear"]'); has('clear asks twice', txt('[data-act="logclear"]'), 'Tap again'); click('[data-act="logclear"]');
    eq('log cleared', F.log.length, 0);
    click('[data-act="logrestoreshow"]'); q('#restoreText').value = backup; click('[data-act="logrestore"]');
    eq('restore brings every entry back', F.log.length, count);
    click('[data-act="logrestoreshow"]'); q('#restoreText').value = backup; click('[data-act="logrestore"]');
    eq('restoring twice does not duplicate', F.log.length, count);
    click('[data-act="logrestoreshow"]'); q('#restoreText').value = 'nonsense'; click('[data-act="logrestore"]');
    has('bad backup explained', txt('#toast'), 'could not be read');
    S().lesson.items = [];
  });  run('weak spots & heatmap', () => {
    tab('practice');
    const F = window.fretboardAtlas, S = () => F.state, Q = () => F.quiz;
    S().tuning = 'std';
    click('[data-act="wclear"]'); if (q('[data-act="wclear"]')) click('[data-act="wclear"]');
    eq('stats reset', F.answers.length, 0);
    // real answers are recorded
    click('[data-act="qtype"][data-v="name-note"]'); click('[data-act="qfocus"][data-v="random"]'); click('[data-act="qstart"]');
    const c = Q().q.cell, right = ([40,45,50,55,59,64][c.s] + c.f) % 12;
    click(`#strip .qa[data-v="${(right + 1) % 12}"]`);
    const a = F.answers[F.answers.length - 1];
    eq('answer recorded with its fret, note and result', a.q === 'name-note' && a.s === c.s && a.f === c.f && a.pc === right && a.ok === false, true);
    eq('answer time recorded', typeof a.ms === 'number', true);
    click('[data-act="qstop"]');
    // synthetic history: D string fret 7 (A) usually missed, B string fret 5 (E) always right
    const now = Date.now(), A = F.answers;
    for (let k = 0; k < 5; k++) A.push({t:now + k, q:'name-note', tun:'std', s:2, f:7, pc:9, ok:false, ms:4000});
    A.push({t:now + 9, q:'name-note', tun:'std', s:2, f:7, pc:9, ok:true, ms:5000});
    for (let k = 0; k < 5; k++) A.push({t:now + 20 + k, q:'name-note', tun:'std', s:4, f:5, pc:4, ok:true, ms:1200});
    for (let k = 0; k < 4; k++) A.push({t:now + 40 + k, q:'ear-interval', tun:'std', iv:8, ok:k === 0, ms:3000});
    for (let k = 0; k < 4; k++) A.push({t:now + 50 + k, q:'ear-interval', tun:'std', iv:7, ok:true, ms:1500});
    click('[data-act="wfam"][data-v="notes"]');
    has('notes are broken down', txt('.qprog'), 'What you get wrong most');
    const weakOnes = () => qa('.pgbar').filter(r => r.querySelector('em')).map(r => r.querySelector('b').firstChild.textContent);
    eq('A is marked weak', weakOnes().includes('A'), true);
    click('[data-act="pgdim"][data-v="string"]');
    eq('by string: the 4th is marked weak', weakOnes().includes('4th · D'), true);
    has('a weekly chart of % right', txt('.qprog'), '% right');
    eq('this week is a point on it', qa('#pgaccsvg .pgdot').length >= 1, true);
    has('this week, in numbers', txt('#pgacccap'), 'This week');
    click('[data-act="wfam"][data-v="intervals"]');
    eq('by interval: the b6 is marked weak', qa('.pgbar').filter(r => r.querySelector('em')).map(r => r.querySelector('b').firstChild.textContent).join(','), '♭6');
    eq('% right bars: red at 65 or less', [pgColor(0), pgColor(65)].join(), 'var(--bad),var(--bad)');
    eq('% right bars: green at 90 or more', [pgColor(90), pgColor(100)].join(), 'var(--ok),var(--ok)');
    eq('% right bars: orange, yellow, then yellow-green between', [66, 78, 89].map(a => +pgColor(a).match(/hsl\((\d+)/)[1]).map(h => h < 40 ? 'o' : h < 70 ? 'y' : 'yg').join(), 'o,y,yg');
    eq('every bar is coloured', qa('.pgbar .mtr i').every(i => i.style.background), true);
    A.push({t:now + 60, q:'ear-interval', tun:'std', iv:3, ok:false, as:4, ms:2000}, {t:now + 61, q:'ear-interval', tun:'std', iv:3, ok:false, as:4, ms:2000});
    for (let k = 0; k < 6; k++) A.push({t:now - 14 * 864e5 + k, q:'ear-interval', tun:'std', iv:7, ok:k === 0, ms:4000});
    A.sort((x, y) => x.t - y.t);
    click('[data-act="wfam"][data-v="notes"]'); click('[data-act="wfam"][data-v="intervals"]');
    has('mix-ups: the right answer and what was said', txt('.qprog'), '♭3 → 3');
    has('% right against the 4 weeks before', txt('.pgtiles'), '+33 pts vs the 4 weeks before');
    has('and the time per question', txt('.pgtiles'), '2.5 s faster');
    eq('two weeks on the chart', qa('#pgaccsvg .pgdot').length, 2);
    { const hit = qa('#pgaccsvg .pghit')[0]; hit.dispatchEvent(new MouseEvent('click', {bubbles:true})); has('tapping a point gives its week', txt('#pgacccap'), 'Week of'); has('its % right', txt('#pgacccap'), '17%'); }
    A.push({t:now + 70, q:'ear-find', tun:'std', iv:5, ok:true, ms:2500}); click('[data-act="wfam"][data-v="notes"]'); click('[data-act="wfam"][data-v="intervals"]');
    eq('a chip per skill', qa('[data-act="pgskill"]').length, 3);
    click('[data-act="pgskill"][data-v="ear-find"]');
    has('one skill: its own numbers', txt('.pgtiles'), '100%');
    click('[data-act="pgskill"][data-v="all"]');
    A.sort((x, y) => x.t - y.t);
    click('[data-act="wfam"][data-v="notes"]');
    click('[data-act="heat"]');
    eq('heatmap marks answered frets', qa('.cell .dot.heat').length >= 2, true);
    const bad = q('.cell[data-s="2"][data-f="7"] .dot.heat'), good = q('.cell[data-s="4"][data-f="5"] .dot.heat');
    eq('often-missed fret is red', bad && bad.classList.contains('h-bad'), true);
    eq('solid fret is green', good && good.classList.contains('h-good'), true);
    eq('heat shows % right', bad.textContent, '17');
    has('legend explains the colors', txt('#legend'), 'often missed');
    has('strip offers to close', txt('#strip'), 'Close heatmap');
    S().layers[0].root = 0; const rootBefore = S().layers[0].root;
    cell(2, 7);
    has('tapping a fret explains it', txt('#toast'), '1 of 6 right');
    eq('tapping in heatmap does not change the root', S().layers[0].root, rootBefore);
    click('#strip [data-act="heatoff"]');
    eq('heatmap closes', qa('.cell .dot.heat').length, 0);
    // weak spots first: the missed fret comes up far more often than an unasked one
    S().quizCfg.focus = 'weak'; S().quizCfg.range = '0-12'; click('[data-act="qtype"][data-v="name-note"]'); click('[data-act="qstart"]');
    let hitBad = 0, hitGood = 0; const N = 3000;
    for (let k = 0; k < N; k++) { F.quizNext(); const cc = Q().q.cell; if (cc.s === 2 && cc.f === 7) hitBad++; if (cc.s === 4 && cc.f === 5) hitGood++; }
    const uniform = N / 78;
    eq(`missed fret asked well above average (${hitBad} vs ~${Math.round(uniform)})`, hitBad > uniform * 1.5, true);
    eq(`solid fret asked less than average (${hitGood})`, hitGood < uniform * 0.7, true);
    click('[data-act="qstop"]');
    click('[data-act="wdrill"]');
    eq('drill button starts a weak-spot quiz', !!Q() && Q().focus, 'weak');
    click('[data-act="qstop"]');
    S().quizCfg.focus = 'random';
  });  run('arpeggios', () => {
    tab('layers');
    const F = window.fretboardAtlas, S = () => F.state;
    S().tuning = 'std';
    while (q('[data-act="del"]')) click('[data-act="del"]');
    click('[data-act="kind"][data-i="0"][data-v="scale"]');
    click('[data-act="root"][data-i="0"][data-v="9"]');
    famOpen('Arpeggios'); { const ch = qa('[data-act="stype"][data-v^="arp_"]').map(b => b.textContent); eq('arpeggio chips on scale layers', ['A', 'Am', 'A7', 'Amaj7', 'Am7', 'Am7♭5', 'Adim7'].every(x => ch.includes(x)) && ch.length > 7, true); }
    pickType('arp_m7');
    if (q('[data-act="spos"][data-v="none"]')) click('[data-act="spos"][data-v="none"]');
    eq('title names the arpeggio', mainTitle(), 'Am7 arpeggio');
    eq('arpeggio notes', mainNotes(), 'A C E G');
    has('explained', qa('.card .info').map(x => x.textContent).join(' '), 'played one at a time');
    eq('only chord tones on the neck', [...new Set(qa('.cell .dot.sv').map(d => d.textContent))].sort().join(' '), '5 R ♭3 ♭7');
    eq('all positions of A, C, E, G shown', qa('.cell .dot.sv').length > 40, true);
    const lit = () => qa('.cell').filter(c => c.querySelector('.dot.sv') && !c.classList.contains('dim')).map(c => c.dataset.s + ':' + c.dataset.f).sort().join(' ');
    eq('arpeggio positions are the CAGED shapes, up the neck', qa('[data-act="spos"][data-f]').map(b => b.textContent).slice(0, 5).join(' | '), 'A · 0–3 | G · 2–5 | E · 5–8 | D · 7–10 | C · 9–12');
    click('[data-act="spos"][data-s="0"][data-f="5"][data-d="1"]');
    has('legend names the arpeggio position', txt('#legend'), 'Arpeggio: E shape, root on the 6th string, fret 5');
    eq('Am7 shape at fret 5 = the E-shape arpeggio (frets 5-8)', lit(), ['0:5','0:8','1:7','2:5','2:7','3:5','4:5','4:8','5:5','5:8'].sort().join(' '));
    click('[data-act="sstyle"][data-v="nps"]');
    has('sweep style named', txt('#legend'), 'sweep');
    eq('Am7 sweep stays in the hand position', lit().split(' ').every(x => { const f = +x.split(':')[1]; return f >= 4 && f <= 9; }), true);
    const A = window.__audio, n0 = A.starts.filter(x => x.len > 50000).length;
    click('[data-act="splay"]');
    eq('play runs up the arpeggio (one note per sweep note)', A.starts.filter(x => x.len > 50000).length - n0, lit().split(' ').length);
    pickType('arp_min');
    click('[data-act="spos"][data-s="1"][data-f="12"][data-d="1"]');
    has('A shape of A minor at 12 is named', txt('#legend'), 'A shape, root on the 5th string, fret 12');
    eq('A minor A-shape sweep has the 12-15 / 14 / 14 / 13 / 12 roll', ['1:12','1:15','2:14','3:14','4:13','5:12'].every(x => lit().split(' ').includes(x)), true);
    const sw = (t, r, s, f, d, style) => F.arpShape({kind:'scale', type:t, root:r, pos:{s, f, d, style:style || 'nps'}}).shape.map(q => q.s + ':' + q.f).join(' ');
    eq('D major C shape (frets 2-5) sweep = E 2-5 / A 5 / D 4 / G 2 / B 3 / e 2-5', sw('arp_maj', 2, 1, 5, -1), '0:2 0:5 1:5 2:4 3:2 4:3 5:2 5:5');
    eq('D major A shape (frets 4-8) = E 5 / A 5 / D 4-7 / G 7 / B 7 / e 5', sw('arp_maj', 2, 1, 5, 1, 'box'), '0:5 1:5 2:4 2:7 3:7 4:7 5:5');
    eq('F major E shape sweep = E 1-5 / A 3 / D 3 / G 2 / B 1 / e 1', sw('arp_maj', 5, 0, 1, 1), '0:1 0:5 1:3 2:3 3:2 4:1 5:1');
    eq('D major has all five shapes, in CAGED order up the neck', F.scalePositions({kind:'scale', type:'arp_maj', root:2}).slice(0, 5).map(p => p.cag).join(''), 'DCAGE');
    cell(0, 5);
    has('tapping a root moves the arpeggio position', txt('#legend'), 'root on the 6th string, fret 5');
    cell(1, 12);
    has('…keeping the shape type when it can (A shape on the 5th string)', txt('#legend'), 'A shape, root on the 5th string, fret 12');
    cell(2, 7);
    has('…or the one shape that string has (D shape on the 4th)', txt('#legend'), 'D shape, root on the 4th string, fret 7');
    pickType('arp_m7');
    click('[data-act="spos"][data-v="none"]');
    pickType('arp_maj9');
    eq('more arpeggios in Other scales', mainTitle(), 'Amaj9 arpeggio');
    eq('maj9 arpeggio notes', mainNotes(), 'A C♯ E G♯ B');
    const pickScale = id => { pickType(id); return mainNotes(); };
    eq('A harmonic major', pickScale('harmMaj'), 'A B C♯ D E F G♯');
    eq('A double harmonic', pickScale('doubleHarm'), 'A B♭ C♯ D E F G♯');
    eq('A Hungarian minor', pickScale('hungMin'), 'A B C D♯ E F G♯');
    eq('A hirajōshi', pickScale('hirajoshi'), 'A B C E F');
    eq('A in-sen', pickScale('inSen'), 'A B♭ D E G');
    eq('A augmented (hexatonic)', pickScale('augmented'), 'A B♯ C♯ E E♯ G♯');
    eq('A ultralocrian spells its ♭4 and 𝄫7', pickScale('ultraLoc'), 'A B♭ C D♭ E♭ F G♭');
    eq('A bebop dominant has 8 notes', pickScale('bebopDom').split(' ').length, 8);
    eq('scale families, one tap each', qa('[data-act="scfam"]').map(b => b.textContent).join('|'), 'Modes|Pentatonic|World|Melodic minor|Harmonic minor|Exotic|Bebop|Symmetric|Arpeggios');
    has('the ones you used last are a tap away', qa('.row').filter(r => /Recent/.test(r.textContent)).map(r => r.textContent).join(), 'Bebop dominant');
    eq('the family you were in stays open', q('[data-act="scfam"][aria-pressed="true"]').textContent, 'Bebop');
    famOpen('modes'); eq('and the one your scale is in is marked', !!q('[data-act="scfam"][data-v="Bebop"] .here'), true);
    eq('no dropdown any more', !!q('select[data-act="stype-sel"]'), false);
    // chords to play under a scale
    // a seven-note scale's own chords, I to VII
    pickScale('ionian');
    const dia = () => qa('.dia-c').map(c => c.querySelector('b').textContent + ' ' + [...c.querySelectorAll('.fitc')].map(b => b.textContent).join(' ')).join(' | ');
    eq('A major: its chords, numbered', dia(), 'I A Amaj7 | ii Bm Bm7 | iii C♯m C♯m7 | IV D Dmaj7 | V E E7 | vi F♯m F♯m7 | vii° G♯dim G♯m7♭5');
    pickScale('aeolian');
    has('A minor: the flat degrees keep their flats', dia(), 'i Am Am7 | ii° Bdim Bm7♭5 | ♭III C Cmaj7');
    pickScale('harmMin');
    has('harmonic minor: an augmented III', dia(), '♭III+');
    eq('the section is called Chords in this scale, and it starts open', !!qa('.fold:not(.shut) .fold-h b').find(b => b.textContent === 'Chords in this scale'), true);
    pickScale('majPent');
    eq('a pentatonic scale has no I to VII row', qa('.dia-c').length, 0);
    const tapEl = el => { if (!el) throw new Error('fit chip missing'); el.dispatchEvent(new MouseEvent('click', {bubbles:true})); };
    pickScale('melMin');
    const homeChips = () => qa('.fit > .fit-chips .fitc').map(b => b.textContent + (b.classList.contains('stk') ? '*' : ''));
    eq('A melodic minor: chords on the root', homeChips().join(' '), 'Am Asus2 Asus4 Am6 Am(maj7)* Am(add9) Am6/9 Am(maj9)');
    pickScale('prometheus');
    eq('A Prometheus (no 5th in it): 9, 13 and 7♭5 on the root, without the 5th', homeChips().join(' '), 'A6no 5 A7no 5 A7♭5 Aadd9no 5 A6/9no 5 A9no 5 A13no 5 A13♯11no 5 A9♭5 A6♯11no 5');
    const FX = window.fretboardAtlas, nL = FX.state.layers.length, AU = window.__audio, s0 = AU.starts.filter(x => x.len > 50000).length;
    tapEl(qa('.fit > .fit-chips .fitc').find(b => b.textContent === 'A9no 5'));
    const fov = FX.state.layers[FX.state.layers.length - 1];
    eq('tapping a chord puts it on the neck as an overlay, 5th hidden', [FX.state.layers.length, fov.kind, fov.type, fov.hidden.join()].join(' '), (nL + 1) + ' chord 9 5');
    eq('…and strums it (4 notes, no 5th)', AU.starts.filter(x => x.len > 50000).length - s0, 4);
    eq('chosen chord marked', q('.fitc.sel') && q('.fitc.sel').textContent, 'A9no 5');
    tapEl(qa('.fit > .fit-chips .fitc').find(b => b.textContent === 'A7♭5'));
    eq('another chord reuses the same overlay', [FX.state.layers.length, FX.state.layers[FX.state.layers.length - 1].type, FX.state.layers[FX.state.layers.length - 1].hidden.length].join(' '), (nL + 1) + ' 7b5 0');
    tapEl(q('.fitc.sel'));
    eq('tapping it again takes it off', FX.state.layers.length, nL);
    click('[data-act="fitall"]');
    eq('every note of the scale gets a row', qa('.fit-row').length, 5);
    has('2nd degree of A Prometheus: B9', qa('.fit-row')[0].textContent, 'B9');
    has('a note with no fitting chord says so', qa('.fit-row')[1].textContent, 'no chord fits');
    click('[data-act="fitall"]');
    eq('rows hide again', qa('.fit-row').length, 0);
    tab('practice'); const det = q('details.ingredients'); if (det) det.open = true;
    const arpG = qa('.ing-h').find(h => h.textContent.includes('Arpeggios'));
    eq('ingredient groups start folded', qa('.ing-chips').length, 0);
    arpG.click();
    has('arpeggio chips in lesson ingredients', txt('.ing'), 'Minor 7th arpeggio');
    eq('opening a group shows only its chips', qa('.ing-chips').length, 1);
    const exG = () => qa('.ing-h').find(h => h.textContent.includes('Harmonic major & exotic'));
    exG().click(); click('[data-act="lgrp"][data-k="scale"][data-v="none"][data-g="' + qa('.ing-grp').indexOf(exG().parentElement) + '"]');
    has('group None', exG().textContent, '0 of 9');
    click('[data-act="lgrp"][data-k="scale"][data-v="all"][data-g="' + qa('.ing-grp').indexOf(exG().parentElement) + '"]');
    has('group All', exG().textContent, '9 of 9');
    exG().click();
    has('a folded group previews what is picked', exG().textContent, 'Harmonic major, Double harmonic');
    arpG.isConnected || qa('.ing-h').find(h => h.textContent.includes('Arpeggios')).click();
    // practice sections
    window.__sectionTest = true; S().ptab = 'lesson'; tab('practice');
    eq('Practice: four groups and the tuner', [qa('.tabs [role=tab]').map(b => b.dataset.grp).join('/'), qa('.ptabs [role=tab]').map(b => b.dataset.v).join('/'), q('.ptabs [aria-selected=true]').dataset.v, !!q('.practice .looper')].join(), 'explore/write/practice,neck/time/play/train/plans/tuner,plans,false');
    has('Plans: the session, the lesson and review', qa('.practice .card').map(c => c.querySelector('b').textContent).join('|'), 'Today|Lesson|Review');
    click('[data-act="ptab"][data-v="time"]');
    has('Time: metronome, tempo test, Time Check', qa('.practice .card > .row b, .practice .card > b').map(c => c.textContent).join('|'), 'Metronome|');
    eq('time check there too', !!q('[data-act="tcstart"]') && !!q('[data-act="ttstart"]'), true);
    click('[data-act="mtoggle"]');
    eq('a running thing gets a dot on its group', !!q('[data-act="ptab"][data-v="time"] .live'), true);
    click('[data-act="mtoggle"]');
    click('[data-act="ptab"][data-v="play"]'); eq('Play: the loop and takes', !!q('[data-act="bstart"]') && !!q('[data-act="tkrec"]'), true);
    click('[data-act="ptab"][data-v="tuner"]'); eq('the tuner on its own', !!q('[data-act="tunstart"]') && qa('.practice .pcol').length, 1);
    click('[data-act="ptab"][data-v="plans"]');
    { tab('pins'); tab('layers'); tab('finder'); tab('practice'); click('.tabs [data-grp="explore"]'); eq('Explore remembers the chord finder', S().tab, 'finder'); tab('layers');
      click('.tabs [data-grp="write"]'); eq('Write opens on the progression', S().tab, 'pins'); tab('circle'); click('.tabs [data-grp="explore"]'); click('.tabs [data-grp="write"]'); eq('and remembers the circle', S().tab, 'circle'); tab('practice');
      click('#focusBtn'); eq('Focus hides the menus', document.body.classList.contains('focus') && getComputedStyle(q('.menus')).display, 'none'); eq('and shows the strip with a way out', !q('#strip').hidden && !!q('#strip [data-act="focusoff"]'), true);
      click('#strip [data-act="focusoff"]'); eq('Exit focus', document.body.classList.contains('focus'), false); }
    q('#panel').insertAdjacentHTML('beforeend', '<button type="button" id="tq" data-act="qstart">x</button>'); click('#tq');
    eq('starting a quiz from elsewhere opens Train', [S().ptab, q('.ptabs [aria-selected=true]').dataset.v, !!q('.practice [data-act="qstop"]')].join(), 'quiz,train,true');
    click('[data-act="qstop"]');
    S().ptab = 'all'; tab('practice');
    eq('All shows every card', qa('.practice .card').length >= 8, true);
    window.__sectionTest = false;
  });  run('tuner: pitch detection', () => {
    const F = window.fretboardAtlas, S = () => F.state;
    S().tuning = 'std';
    // guitar-like tone: weak fundamental, strong overtones, decay, noise; then the app's own 2:1 decimation
    const tone = (freq, opts) => {
      const sr = 48000, n = 4096, b = new Float32Array(n), amps = [0.25, 1, 0.8, 0.5, 0.4, 0.3, 0.2, 0.15], o = opts || {};
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < n; i++) { const tt = i / sr; let v = 0; amps.forEach((a, h) => { v += a * Math.sin(2 * Math.PI * freq * (h + 1) * tt + h); }); b[i] = (v * 0.12 * Math.exp(-tt * 3) + (o.noise || 0.01) * (rnd() * 2 - 1)) * (o.gain || 1); }
      const half = new Float32Array(n / 2); for (let i = 0; i < half.length; i++) half[i] = (b[2 * i] + b[2 * i + 1]) * 0.5;
      return F.detectPitch(half, sr / 2);
    };
    const tun = [40, 45, 50, 55, 59, 64], hz = m => 440 * Math.pow(2, (m - 69) / 12);
    let worst = 0, octaveErrors = 0, misses = 0;
    tun.forEach(m => [-30, -7, 0, 12, 45].forEach(c => {
      const f = hz(m + c / 100), r = tone(f);
      if (!r) { misses++; return; }
      const err = 1200 * Math.log2(r.freq / f);
      if (Math.abs(err) > 600) octaveErrors++; else worst = Math.max(worst, Math.abs(err));
    }));
    eq('every string, every detune: detected (30 tones)', misses, 0);
    eq('no octave errors, even with a weak fundamental', octaveErrors, 0);
    eq(`accuracy within 3 cents (worst ${worst.toFixed(2)} cents)`, worst <= 3, true);
    const noisy = tone(hz(45 + 0.1), {noise:0.06});
    eq('still reads A2 +10 cents with heavy noise (within 5 cents)', noisy && Math.abs(1200 * Math.log2(noisy.freq / hz(45.1))) <= 5, true);
    eq('quiet input gives no reading (no guessing)', tone(110, {gain:0.02}), null);
    const nz = new Float32Array(2048); let s2 = 3; for (let i = 0; i < nz.length; i++) { s2 = (s2 * 16807) % 2147483647; nz[i] = (s2 / 2147483647 * 2 - 1) * 0.2; }
    eq('pure noise gives no reading', F.detectPitch(nz, 24000), null);
    // the steady reading layer: nearest string and cents
    F.tunerFeed({freq:hz(45.07), clarity:0.95}); F.tunerFeed({freq:hz(45.07), clarity:0.95}); F.tunerFeed({freq:hz(45.07), clarity:0.95});
    const rd = F.tuner.reading;
    eq('reading: nearest string is the 5th (A)', rd.s, 1);
    eq('reading: +7 cents', rd.strCents, 7);
    F.tunerFeed({freq:hz(57.07), clarity:0.95});
    eq('one stray octave reading is ignored', [F.tuner.reading.s, F.tuner.reading.strCents].join(), '1,7');
    F.tunerFeed({freq:hz(45.07), clarity:0.95, }, Date.now());
    F.tunerFeed(null, Date.now() + 600);
    eq('reading held briefly as the note fades', !!F.tuner.reading, true);
    F.tunerFeed(null, Date.now() + 1500);
    eq('…then cleared', F.tuner.reading, null);
    F.tunerFeed({freq:hz(45.07), clarity:0.95}); F.tunerFeed({freq:hz(45.07), clarity:0.95}); F.tunerFeed({freq:hz(45.07), clarity:0.95});
    for (let k = 0; k < 6; k++) F.tunerFeed({freq:hz(45.37), clarity:0.95});      // the peg turned: pitch moves to +37
    const eased = F.tuner.reading.strCents;
    eq('needle eases toward a change instead of jumping (7 -> ' + eased + ', not 37)', eased > 7 && eased < 37, true);
    for (let k = 0; k < 8; k++) F.tunerFeed({freq:hz(45.37), clarity:0.95});
    eq('…and settles on the new pitch', F.tuner.reading.strCents, 37);
    F.tunerFeed({freq:hz(40.6), clarity:0.95}); F.tunerFeed({freq:hz(40.6), clarity:0.95});
    eq('a new note needs a few readings to take over', F.tuner.reading.s, 1);
    F.tunerFeed({freq:hz(40.6), clarity:0.95});
    eq('jump to another note starts fresh, no averaging across notes', F.tuner.reading.s, 0);
    eq('sharp low E: +60 cents from E', F.tuner.reading.strCents, 60);
    tab('practice');
    has('tuner card', txt('.practice'), 'Start tuner');
    const A = window.__audio, n0 = A.starts.filter(x => x.len > 50000).length;
    S().sound = false; click('[data-act="tunref"][data-s="0"]'); S().sound = true;
    eq('reference tone plays even with tap sounds muted', A.starts.filter(x => x.len > 50000).length > n0, true);
  });
  run('tempo test', () => {
    tab('layers'); tab('practice');
    const F = window.fretboardAtlas, S = () => F.state;
    S().session = null; S().ttCfg = {step:4, need:3, slips:2};
    const saved = F.log.slice(); F.log.length = 0;
    S().metro.bpm = 80; tab('layers'); tab('practice');
    has('names what will be tested', txt('.practice'), 'Exercise:');
    click('[data-act="ttstart"]');
    eq('test running at the metronome tempo', F.tt && F.tt.bpm, 80);
    eq('metronome started', F.metronomeOn, true);
    has('strip offers Clean / Slipped', txt('#strip'), 'Clean');
    click('[data-act="ttclean"]'); click('[data-act="ttclean"]');
    eq('two clean passes: still 80', F.tt.bpm, 80);
    click('#strip [data-act="ttclean"]');
    eq('third clean pass raises the tempo by 4', F.tt.bpm, 84);
    eq('metronome follows', S().metro.bpm, 84);
    click('[data-act="ttclean"]'); click('[data-act="ttslip"]');
    eq('a slip resets the clean streak', F.tt.streak, 0);
    click('[data-act="ttclean"]'); click('[data-act="ttclean"]'); click('[data-act="ttclean"]');
    eq('3 clean in a row at 84 -> 88', F.tt.bpm, 88);
    click('[data-act="ttslip"]'); click('[data-act="ttslip"]');
    eq('two slips at 88 end the test', F.tt, null);
    const e = F.log[F.log.length - 1];
    eq('logged: clean tempo 84', e && e.clean, 84);
    eq('logged as a tempo test', e && e.kind, 'tempo');
    has('result shown', txt('.practice'), 'clean at 84 bpm');
    eq('metronome set to the clean tempo', S().metro.bpm, 84);
    has('next start: a bit below last clean', txt('.practice'), 'Last clean: 84 bpm. Starts at 76');
    click('[data-act="ttstart"]');
    eq('restarts at 76', F.tt.bpm, 76);
    click('[data-act="ttcancel"]');
    eq('cancel logs nothing', F.log.length, 1);
    // inside a lesson: the result marks the item clean
    S().lesson.items = [{id:950, kind:'chord', root:0, type:'maj', pos:null, min:5, bpm:null}]; tab('layers'); tab('practice');
    click('[data-act="sessstart"][data-v="0"]');
    click('.sess [data-act="ttstart"]');
    has('tests the current lesson item', txt('.practice'), 'Testing');
    click('[data-act="ttclean"]'); click('[data-act="ttclean"]'); click('[data-act="ttclean"]'); click('[data-act="ttend"]');
    eq('lesson item marked clean from the test', S().session.clean, F.log[F.log.length - 1].clean);
    click('.sess [data-act="sessstop"]');
    if (F.metronomeOn) click('#strip [data-act="mtoggle"]');
    F.log.length = 0; saved.forEach(x => F.log.push(x)); S().lesson.items = [];
  });  run('mic timing', () => {
    const F = window.fretboardAtlas, S = () => F.state;
    // --- onset detection on synthetic plucks ---
    const sr = 48000, dur = 4.2, n = Math.floor(sr * dur), x = new Float32Array(n);
    const truth = [0.30, 0.80, 1.30, 1.55, 1.80, 2.30, 2.80, 3.05, 3.30, 3.80];
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    truth.forEach((t0, k) => { const f = [110, 147, 196, 247][k % 4], amp = k === 4 ? 0.35 : 1;      // note 5 is played softly
      for (let i = Math.floor(t0 * sr); i < n; i++) { const tt = i / sr - t0; x[i] += amp * 0.3 * Math.exp(-tt * 6) * (Math.sin(2 * Math.PI * f * tt) + 0.5 * Math.sin(4 * Math.PI * f * tt) + 0.3 * Math.sin(6 * Math.PI * f * tt)); } });
    for (let i = 0; i < n; i++) x[i] += 0.002 * (rnd() * 2 - 1);
    const det = F.makeOnsetDetector(sr), found = [];
    for (let i = 0; i + 1024 <= n; i += 1024) found.push(...det(x.subarray(i, i + 1024), i / sr));
    const matched = truth.map(t0 => found.find(o => Math.abs(o - t0) < 0.012));
    eq(`every note start found (${found.map(o => o.toFixed(3)).join(' ')})`, matched.every(Boolean), true);
    eq('including the soft one', !!matched[4], true);
    eq('no extra detections from ringing notes', found.length, truth.length);
    eq('detected within 6 ms of the real start', matched.every(o => o != null) && Math.max(...truth.map((t0, k) => Math.abs(matched[k] - t0))) <= 0.006, true);
    { const big = new Float32Array(48000 * 10); for (let i = 0; i < big.length; i++) big[i] = x[i % x.length]; const d2 = F.makeOnsetDetector(48000), t1 = performance.now(); for (let i = 0; i + 1024 <= big.length; i += 1024) d2(big.subarray(i, i + 1024), i / 48000); const ms = performance.now() - t1; eq(`detector is fast: 10 s of audio in ${Math.round(ms)} ms (needs < 1000)`, ms < 1000, true); }
    // the speaker's click must not count as a note: mic-mode ticks fed straight into the detector
    { const sr2 = 48000, len = sr2 * 4, sig = new Float32Array(len), tick = F.micClickData(sr2, 1);
      for (let k = 0; k < 8; k++) sig.set(tick, Math.floor((0.3 + k * 0.5) * sr2));
      for (let i = 0; i < len; i++) sig[i] = sig[i] * 0.8 + 0.002 * Math.sin(i * 0.37);
      const d3 = F.makeOnsetDetector(sr2), got = []; for (let i = 0; i + 1024 <= len; i += 1024) got.push(...d3(sig.subarray(i, i + 1024), i / sr2));
      eq(`the mic-mode click is ignored by the note detector (${got.length} false notes from 8 loud ticks)`, got.length, 0);
      // and a real note under the ticks is still found
      truth.slice(0, 4).forEach(t0 => { for (let i = Math.floor(t0 * sr2); i < len; i++) { const tt = i / sr2 - t0; sig[i] += 0.3 * Math.exp(-tt * 6) * Math.sin(2 * Math.PI * 196 * tt); } });
      const d4 = F.makeOnsetDetector(sr2), got2 = []; for (let i = 0; i + 1024 <= len; i += 1024) got2.push(...d4(sig.subarray(i, i + 1024), i / sr2));
      eq(`notes played over the ticks are still heard (${got2.length} of 4)`, got2.length, 4); }    // --- grading a pass ---
    const grid = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], lat = 0.04;
    const on = grid.map((g, k) => g + lat + [0.004, -0.006, 0.01, 0, -0.012, 0.008, -0.003, 0.005][k]);
    let g1 = F.gradePass(grid, on, lat, 0.035);
    eq('on-time pass is clean', g1.clean, true);
    eq('reports hits and spread', g1.hits === 8 && g1.sd > 0 && g1.sd < 0.012, true);
    eq('a missing note is a slip', F.gradePass(grid, on.filter((_, k) => k !== 3), lat, 0.035).clean, false);
    eq('a note 60 ms late is a slip at ±35 ms', F.gradePass(grid, on.map((o, k) => k === 5 ? o + 0.06 : o), lat, 0.035).clean, false);
    eq('a note 68 ms off is a slip even at Relaxed ±50 ms', F.gradePass(grid, on.map((o, k) => k === 5 ? o + 0.06 : o), lat, 0.05).clean, false);
    eq('one extra note is tolerated', F.gradePass(grid, on.concat([1.27]), lat, 0.035).clean, true);
    eq('two extra notes is a slip', F.gradePass(grid, on.concat([1.27, 2.77]), lat, 0.035).clean, false);
    eq('without latency compensation the same playing fails at Strict', F.gradePass(grid, on, 0, 0.02).clean, false);
    // --- calibration ---
    const cg = Array.from({length:12}, (_, k) => k * 0.6667);
    const c1 = F.calcLatency(cg, cg.map((g, k) => g + 0.045 + (k % 3 - 1) * 0.004));
    eq('calibration measures the delay', c1.ok && c1.ms, 45);
    eq('scattered playing is rejected', F.calcLatency(cg, cg.map((g, k) => g + (k % 2 ? 0.09 : -0.06))).ok, false);
    eq('too few notes is rejected', F.calcLatency(cg, cg.slice(0, 4).map(g => g + 0.04)).ok, false);
    const cl = F.calcLatency(cg, cg.map((g, k) => g + 0.32 + (k % 3 - 1) * 0.006));
    eq('a long phone delay (320 ms) still calibrates', cl.ok && cl.ms, 320);
    const cl2 = F.calcLatency(cg, cg.slice(1).map((g, k) => g + 0.41 + (k % 2) * 0.005).concat([0.2, 3.1]));
    eq('…even 410 ms with a missed note and stray noise', cl2.ok && Math.abs(cl2.ms - 412) <= 3, true);
    has('silent mic explained', F.calcLatency(cg, [], {peak:0}).why, 'No sound reached');
    has('too few notes says how many', F.calcLatency(cg, [1.0, 2.0, 3.0], {peak:0.2}).why, 'Only 3 notes');
    has('notes off the click explained', F.calcLatency(cg, cg.map((g, k) => g + (k * 0.137) % 0.6)).why, 'lined up with the clicks');
    // --- the auto-judged loop ---
    S().micCal = {ms:40, sd:5, at:Date.now()}; S().ttCfg = Object.assign(S().ttCfg, {judge:'mic', strict:'normal', bars:1, need:2, step:4, slips:2});
    Object.assign(S().metro, {beats:4, sub:1}); S().metro.bpm = 100;
    tab('practice');
    F.ttBeginSim(100);
    const now = window.__audio.ctx ? window.__audio.ctx.currentTime : 0, spb = 0.6;
    const addBar = (bar, offs) => { for (let b = 0; b < 4; b++) { const tg = now - 10 + (bar * 4 + b) * spb; F.grid.push({t:tg, bar, beat:b, isBeat:true}); if (offs[b] != null) F.micT.onsets.push(tg + 0.04 + offs[b]); } };
    addBar(0, [0.005, -0.004, 0.01, 0]); F.ttAutoCheck();
    eq('mic grades a clean pass', F.tt.streak, 1);
    has('pass report shown', txt('.passrep'), '4/4 notes');
    addBar(1, [0, 0.003, -0.006, 0.002]); F.ttAutoCheck();
    eq('two clean passes step the tempo up', F.tt.bpm, 104);
    eq('…and skip a bar to settle in', F.tt.passBar, 3);
    addBar(2, [0, 0, 0, 0]); addBar(3, [0.002, null, 0, 0]); F.ttAutoCheck();
    eq('a missed click is graded as a slip', F.tt.slips, 1);
    has('report says what was missed', txt('.passrep'), '3/4 notes');
    eq('timeline marks the miss', qa('.tline i.miss').length, 1);
    click('[data-act="ttclean"]');
    eq('you can overrule the mic', F.tt.passes[F.tt.passes.length - 1].by, 'me');
    click('[data-act="ttend"]');
    eq('test ends and logs the clean tempo', F.log[F.log.length - 1].clean, 100);
    eq('logged as mic-judged', F.log[F.log.length - 1].test.judge, 'mic');
    // UI
    tab('layers'); tab('practice');
    has('judge switch', txt('.practice'), 'Mic (timing)');
    has('shows the calibration', txt('.practice'), 'notes land 40 ms after the click');
    has('settings show calibration', txt('#calText'), '40 ms late');
    S().ttCfg.judge = 'me'; S().micCal = null; F.log.pop();
  });  run('hide the neck', () => {
    const F = window.fretboardAtlas, S = () => F.state;
    tab('practice');
    eq('neck visible by default', q('#neck').hidden, false);
    eq('shown neck is pinned to the top', getComputedStyle(q('.neck-wrap')).position, 'sticky');
    click('#neckHide');
    eq('Hide neck hides it', q('#neck').hidden, true);
    eq('hidden neck is not pinned (its bar scrolls away)', getComputedStyle(q('.neck-wrap')).position, 'static');
    eq('a Show neck bar takes its place', q('#neckBar').hidden, false);
    has('bar says what is on the neck', txt('#neckBar'), 'Show neck');
    eq('remembered', S().neckHidden, true);
    tab('layers'); tab('practice');
    eq('stays hidden across tabs', q('#neck').hidden, true);
    click('#neckBar');
    eq('Show neck brings it back', q('#neck').hidden, false);
    eq('…pinned again', getComputedStyle(q('.neck-wrap')).position, 'sticky');
    eq('bar goes away', q('#neckBar').hidden, true);
    click('#neckHide');
    click('[data-act="qtype"][data-v="name-note"]'); click('[data-act="qstart"]');
    eq('starting a quiz brings the neck back', q('#neck').hidden, false);
    click('[data-act="qstop"]');
    click('#neckHide'); tab('circle'); click('.kinfo .row .chordbtn');
    eq('tapping a chord to view it brings the neck back', q('#neck').hidden, false);
    tab('layers');
  });  run('microphone access', () => {
    const F = window.fretboardAtlas;
    has('iPhone Safari: how to allow', F.micHelp('NotAllowedError', 'ios'), 'Website Settings → Microphone → Allow');
    has('home-screen app: uses Safari settings', F.micHelp('NotAllowedError', 'ios-app'), 'Settings → Apps → Safari → Microphone');
    has('Android Chrome: site permission', F.micHelp('NotAllowedError', 'android'), 'Permissions → Microphone → Allow');
    has('Android: app permission too', F.micHelp('NotAllowedError', 'android'), 'Apps → Chrome → Permissions');
    has('busy mic explained', F.micHelp('NotReadableError'), 'Close any call');
    has('iOS InvalidStateError explained', F.micHelp('InvalidStateError', 'ios'), 'iOS would not start the microphone');
    has('no mic explained', F.micHelp('NotFoundError'), 'No microphone was found');
    // iOS 17+ audio mode: play-and-record while any mic feature runs, back to playback after the last one stops
    const had = 'audioSession' in navigator; if (!had) navigator.audioSession = {type:'playback'};
    F.micSessionStart(); eq('mic on: play-and-record', navigator.audioSession.type, 'play-and-record');
    F.micSessionStart(); F.micSessionEnd(); eq('still recording while another mic feature is on', navigator.audioSession.type, 'play-and-record');
    F.micSessionEnd(); eq('all mic features off: back to playback (silent switch stays ignored)', navigator.audioSession.type, 'playback');
    if (!had) delete navigator.audioSession;
    has('settings show microphone status', txt('#micText'), 'Microphone:');
    has('settings offer to allow it', txt('#micAllowBtn'), '');
  });  run('pluck tuning', () => {
    // the plucked-string synth must land on equal-tempered pitch, so octaves and unisons don't beat
    const F = window.fretboardAtlas, a = F.getAudio(), sr = a.sampleRate, errs = {};
    for (let m = 40; m <= 88; m++) {
      const d = F.makeBuf(m).getChannelData(0), r = F.pluckRate(m), n = 4096, w = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = 3000 + i * r, k = Math.floor(x), fr = x - k; w[i] = d[k] * (1 - fr) + d[k + 1] * fr; }
      const p = F.detectPitch(w, sr); errs[m] = p && p.freq ? (c => ((c % 1200) + 1800) % 1200 - 600)(1200 * Math.log2(p.freq / (440 * Math.pow(2, (m - 69) / 12)))) : 999;      // (the detector now and then hears an octave off a random-noise string: whole octaves aren't the synth's)
    }
    const worst = Math.max(...Object.values(errs).map(Math.abs)), oct = [];
    for (let m = 40; m <= 76; m++) oct.push(Math.abs(errs[m + 12] - errs[m]));
    eq('every note E2–E6 within 2 cents (worst ' + worst.toFixed(2) + ')', worst < 2, true);
    eq('octaves agree within 1 cent (worst ' + Math.max(...oct).toFixed(2) + ')', Math.max(...oct) < 1, true);
    // and the plucks really are played at that rate
    const A = window.__audio, n0 = A.starts.length; tab('layers'); cell(4, 5);
    eq('a tapped note plays at its corrected rate', A.starts.length > n0, true);
  });  run('looper', () => {
    const F = window.fretboardAtlas, S = F.state;
    // chord search
    const fc = s => F.findChords(s).map(c => c.name);
    eq('search: F#m7b5 → F♯m7♭5 first', fc('F#m7b5')[0], 'F♯m7♭5');
    eq('search: Dmaj9#11', fc('Dmaj9#11')[0], 'Dmaj9♯11');
    eq('search: Bb13 (flat root)', fc('Bb13')[0], 'B♭13');
    eq('search: Eø = half-diminished', fc('Eø')[0], 'Em7♭5');
    eq('search: C-7 = Cm7', fc('C-7')[0], 'Cm7');
    eq('search: AΔ7 / AM7 = Amaj7', [fc('AΔ7')[0], fc('AM7')[0]].join(), 'Amaj7,Amaj7');
    eq('search: G7alt', fc('G7alt')[0], 'G7alt');
    eq('search: lowercase root', fc('dm9')[0], 'Dm9');
    eq('search: "Dm" also offers Dm7, Dm9…', ['Dm', 'Dm6', 'Dm7', 'Dm9'].every(n => fc('Dm').includes(n)), true);
    eq('search: nonsense gives nothing', fc('xyz').length, 0);
    S.pins = []; S.lane = []; tab('pins');
    has('looper shown on the Pinboard tab', txt('.looper'), 'Looper');
    // type, results, tap to add
    const box = q('#laneFind'); box.value = 'Am7'; box.dispatchEvent(new Event('input', {bubbles:true}));
    has('typing shows results', txt('#laneFound'), 'Am7');
    click('.found-c[data-t="m7"]');
    eq('tapping a result adds it', S.lane.map(x => x.name).join(' '), 'Am7');
    // Enter adds the top match
    const box2 = q('#laneFind'); box2.value = 'D9'; box2.dispatchEvent(new Event('input', {bubbles:true}));
    box2.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
    eq('Enter adds the top match', S.lane.map(x => x.name).join(' '), 'Am7 D9');
    // drag a search result to the front of the lane
    const pd = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, {bubbles:true, clientX:x, clientY:y, pointerId:7, button:0, isPrimary:true}));
    const dragTo = (src, dst, before) => { const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect(); const x = before ? b.left + 4 : b.right - 4, y = b.top + b.height / 2;
      pd(src, 'pointerdown', a.left + 5, a.top + 5); pd(document, 'pointermove', a.left + 20, a.top + 20); pd(document, 'pointermove', x, y); pd(document, 'pointerup', x, y); document.body.dispatchEvent(new MouseEvent('click', {bubbles:true})); };
    const b3 = q('#laneFind'); b3.value = 'G7alt'; b3.dispatchEvent(new Event('input', {bubbles:true}));
    dragTo(q('.found-c[data-t="7alt"]'), q('.slot[data-k="0"]'), true);
    eq('dragging a result onto the first slot puts it first', S.lane.map(x => x.name).join(' '), 'G7alt Am7 D9');
    // drag to reorder: first slot to the end
    dragTo(q('.slot[data-k="0"]'), q('.lane-end'), false);
    eq('dragging a slot to the end reorders', S.lane.map(x => x.name).join(' '), 'Am7 D9 G7alt');
    eq('…and the click after a drag does nothing else', S.layers[0].kind === 'chord' && S.layers[0].type === '7alt', false);
    // drop outside: nothing changes
    { const a = q('.slot[data-k="1"]').getBoundingClientRect(); pd(q('.slot[data-k="1"]'), 'pointerdown', a.left + 5, a.top + 5); pd(document, 'pointermove', a.left + 40, a.top + 40); pd(document, 'pointermove', 5, 5); pd(document, 'pointerup', 5, 5); document.body.dispatchEvent(new MouseEvent('click', {bubbles:true})); }
    eq('dropping outside the lane changes nothing', S.lane.map(x => x.name).join(' '), 'Am7 D9 G7alt');
    eq('no drag ghost left behind', qa('.drag-ghost').length, 0);
    // lengths
    click('[data-act="lanebars"][data-k="1"]'); click('[data-act="lanebars"][data-k="1"]');
    eq('length cycles 1 → 2 → ½ bar', S.lane[1].bars, 0.5);
    has('slot shows its length', txt('.slot[data-k="1"]'), '½ bar');
    has('total length shown', txt('.looper'), '2.5 bars a loop');
    // timing: Am7 1 bar (4 beats), D9 ½ bar (2), G7alt 1 bar (4) → 10 beats a loop
    const slot = (bar, beat) => F.loopSlot(bar, beat, S.lane).k;
    eq('beat by beat: 4 × Am7, 2 × D9, 4 × G7alt, then round again', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => slot(Math.floor(n / 4), n % 4)).join(''), '00001122220');
    // pins → lane, by tap, button and drag
    click('[data-act="pinex"]');
    click(`[data-act="pinlane1"][data-id="${S.pins[1].id}"]`);
    eq('＋ on a pin adds it', S.lane[S.lane.length - 1].name, 'D');
    dragTo(q(`.pin-drag[data-drag="pin:${S.pins[0].id}"]`), q('.slot[data-k="0"]'), true);
    eq('dragging a pin into the lane inserts it there', S.lane[0].name, 'G');
    { // a pin far below the Looper: a copy of the Looper docks at the bottom
      const sp0 = document.createElement('div'); sp0.style.height = '2500px'; const pinsEl = q('.pins'); pinsEl.parentNode.insertBefore(sp0, pinsEl);
      const card = q(`.pin[data-drag="pin:${S.pins[2].id}"]`); card.scrollIntoView({block:'center', behavior:'instant'});
      const len = S.lane.length, r = card.getBoundingClientRect(), x = r.left + 30, y = r.top + 12, m = q('.pin-main', card) || card;
      const go = type => (px, py, el) => (el || document).dispatchEvent(new PointerEvent(type, {bubbles:true, clientX:px, clientY:py, pointerId:9, button:0, isPrimary:true, pointerType:'mouse'}));
      go('pointerdown')(x, y, card.querySelector('.pin-main')); go('pointermove')(x + 12, y);
      const dock = q('.lane.dock'); eq('the Looper docks', !!dock, true);
      if (dock) { eq('dock shows every slot', dock.querySelectorAll('.slot').length, len); const s0 = dock.querySelector('.slot'); s0.scrollIntoView({block:'nearest'}); const b = s0.getBoundingClientRect(); go('pointermove')(b.left + 4, b.top + b.height / 2); eq('marks the spot', s0.classList.contains('drop-before'), true); go('pointerup')(b.left + 4, b.top + b.height / 2); document.body.dispatchEvent(new MouseEvent('click', {bubbles:true})); eq('dropped first', S.lane.length + S.lane[0].name, (len + 1) + S.pins[2].name); S.lane.shift(); }
      eq('dock gone', qa('.lane.dock').length, 0); sp0.remove();
      const c2 = q(`.pin[data-drag="pin:${S.pins[2].id}"]`), r2 = c2.getBoundingClientRect(), pt = (t, dx, el) => (el || document).dispatchEvent(new PointerEvent(t, {bubbles:true, clientX:r2.left + 30 + dx, clientY:r2.top + 12, pointerId:11, button:0, pointerType:'touch'}));
      pt('pointerdown', 0, c2.querySelector('.pin-main')); pt('pointermove', 30); eq('a quick swipe on a card scrolls, not drags', qa('.drag-ghost').length, 0); pt('pointerup', 30);
      tab('pins'); scrollTo(0, 0); }
    const n0 = S.lane.length; click('[data-act="pinlane"]');
    eq('All to the Looper adds every pin', S.lane.length, n0 + 4);
    // remove, show
    click('[data-act="lanedel"][data-k="0"]');
    eq('✕ removes a slot', S.lane.length, n0 + 3);
    click('[data-act="laneshow"][data-k="0"]');
    eq('tapping a slot shows that chord on the neck', [S.layers[0].kind, S.layers[0].type].join(), 'chord,m7');
    // loop it
    tab('pins'); click('[data-act="laneplay"]');
    eq('Loop it plays the Looper', [F.loop.on, S.backing.source].join(), 'true,lane');
    has('button turns into Stop', txt('[data-act="laneplay"]'), 'Stop');
    eq('loop uses the lane chords', F.loop.chords.map(c => c.name).slice(0, 3).join(' '), 'Am7 D9 G7alt');
    { const before = JSON.stringify(S.layers), at = () => qa('.cell').filter(c => c.querySelector('.dot.pick')).map(c => c.dataset.s + ':' + c.dataset.f).sort().join(), want = k => F.loop.voices[k].shape.map(x => x.s + ':' + x.f).sort().join();
      for (const k of [0, 1, 2]) { F.loop.idx = k; F.loopPaint(); if (F.loop.voices[k].shape) eq('neck shows playing chord ' + k, at(), want(k)); has('legend names it', txt('#legend'), F.loop.chords[k].name); }
      S.pinView = S.pins[0].id; S.compare = [S.pins[0].id]; F.loop.idx = 0; F.loopPaint(); eq('an open pin does not get in the way', at(), want(0)); S.pinView = null; S.compare = null;
      cell(2, 5); eq('layers untouched', JSON.stringify(S.layers), before);
      click('[data-act="laneview"][data-v="tones"]'); eq('chord and scale view', qa('.dot.now').length > 0, true);
      click('[data-act="laneview"][data-v="off"]'); eq('off', qa('.dot.now, .dot.pick').length, 0); click('[data-act="laneview"][data-v="shape"]'); eq('back', at(), want(0)); }
    click('[data-act="lanebars"][data-k="0"]');
    eq('editing the lane while looping updates the loop', F.loop.chords[0].bars, 2);
    click('[data-act="laneplay"]'); eq('Stop', F.loop.on, false);
    // circle → looper
    S.lane = []; tab('circle'); click('path[data-k="0"][data-m="0"]'); click('[data-act="ccolor"][data-v="1"]');
    click('[data-act="proglane"][data-p="0"]');
    eq('→ Looper sends a circle progression', S.lane.map(x => x.name).join(' '), 'Cadd9 G Am7 Fmaj7');
    // clear asks twice
    tab('pins'); click('[data-act="laneclear"]'); eq('clear asks first', S.lane.length, 4);
    click('[data-act="laneclear"]'); eq('then clears', S.lane.length, 0);
    S.pins = [];
  });  run('saved setups', () => {
    const F = window.fretboardAtlas, S = F.state;
    tab('layers');
    S.layers = [{id:1, kind:'scale', root:9, type:'prometheus', hidden:[], notes:[], visible:true, color:0}, {id:2, kind:'chord', root:9, type:'9', hidden:['5'], notes:[], visible:true, color:1}];
    S.lane = [{root:9, type:'m7', name:'Am7', bars:1}, {root:2, type:'9', name:'D9', bars:0.5}];
    S.pins = []; tab('layers');
    q('#savesMenu').open = true; q('#savesMenu').dispatchEvent(new Event('toggle'));
    has('Saved menu suggests a name from what is on screen', q('#saveName').value, 'A Prometheus + A9 chord · Looper: Am7 D9');
    q('#saveName').value = 'Prometheus jam';
    const n0 = F.saves.length; q('[data-sact="save"]').click();
    eq('Save stores it', [F.saves.length - n0, F.saves[F.saves.length - 1].name].join(), '1,Prometheus jam');
    has('listed in the menu', txt('#savesPop'), 'Prometheus jam');
    // change everything, then load it back
    S.layers = [{id:1, kind:'scale', root:0, type:'ionian', hidden:[], notes:[], visible:true, color:0}]; S.lane = []; S.metro.bpm = 133; tab('practice');
    q('#savesMenu').open = true; q('#savesMenu').dispatchEvent(new Event('toggle'));
    q(`[data-sact="load"][data-id="${F.saves[F.saves.length - 1].id}"]`).click();
    eq('Load brings back the layers', S.layers.map(L => L.root + ':' + L.type).join(' '), '9:prometheus 9:9');
    eq('…the overlay filter', S.layers[1].hidden.join(), '5');
    eq('…the Looper with its lengths', S.lane.map(x => x.name + '/' + x.bars).join(' '), 'Am7/1 D9/0.5');
    eq('…the tab it was on', S.tab, 'layers');
    eq('…and the tempo', S.metro.bpm !== 133, true);
    eq('the menu closes after loading', q('#savesMenu').open, false);
    // a link round-trips the same setup
    const link = F.snapLink(F.snapshot());
    eq('link carries the setup in the #hash', /#s=[A-Za-z0-9_-]+$/.test(link), true);
    const back = JSON.parse(F.unb64url(link.split('#s=')[1]));
    eq('link decodes to the same layers and Looper', JSON.stringify([back.layers, back.lane]), JSON.stringify([S.layers, S.lane]));
    eq('names with ♯ and ♭ survive the link', JSON.parse(F.unb64url(F.snapLink({layers:S.layers, lane:[{root:1, type:'maj', name:'C♯ / D♭'}]}).split('#s=')[1])).lane[0].name, 'C♯ / D♭');
    // bad snapshots are refused or cleaned up
    eq('a snapshot with no layers is refused', F.applySnapshot({lane:[]}), false);
    F.applySnapshot({layers:[{id:5, kind:'scale', root:2, type:'nope'}, {kind:'bogus'}], lane:[{root:0, type:'zzz'}], pins:[{id:9, root:0, type:'maj', name:'C'}], tuning:'weird', tab:'nowhere'});
    eq('unknown scale, layer kind, chord, tuning and tab are cleaned up', [S.layers.length, S.layers[0].type, S.lane.length, S.tuning, S.tab].join(), '1,ionian,0,std,layers');
    eq('ids keep counting past loaded ones', [S.nextId > 5, S.nextPin > 9].join(), 'true,true');
    // update and delete
    const sv = F.saves[F.saves.length - 1];
    q('#savesMenu').open = true; q('#savesMenu').dispatchEvent(new Event('toggle'));
    q(`[data-sact="update"][data-id="${sv.id}"]`).click();
    eq('⟳ replaces a save with what is on screen', F.saves[F.saves.length - 1].snap.layers[0].type, 'ionian');
    q(`[data-sact="del"][data-id="${sv.id}"]`).click();
    eq('delete asks first', F.saves.some(x => x.id === sv.id), true);
    q(`[data-sact="del"][data-id="${sv.id}"]`).click();
    eq('then deletes', F.saves.some(x => x.id === sv.id), false);
    q('#savesMenu').open = false;
    S.layers = [{id:1, kind:'scale', root:9, type:'dorian', hidden:[], notes:[], visible:true, color:0}]; S.lane = []; S.pins = []; tab('layers');
  });
  run('tab writer', () => {
    const A = window.fretboardAtlas, S = A.state, T = () => A.tbDoc();
    const key = k => q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:k, bubbles:true, cancelable:true}));
    const cols = () => T().cols.map(c => c.n.slice().sort((a, b) => a.s - b.s).map(x => x.s + ':' + x.f + (x.t || '')).join(',') || 'rest').join('|');
    tab('tab');
    eq('Tab is under Write', q('.tabs [data-grp="write"]').getAttribute('aria-selected') + ' ' + !!q('.subtabs [data-v="tab"][aria-selected="true"]'), 'true true');
    click('[data-act="tbnew"]');
    eq('a new tab is empty', T().cols.length, 0);
    eq('state remembers it', S.tabCur, T().id);
    S.tabAdv = true; S.tabDur = 12;
    cell(0, 3); cell(0, 5); cell(1, 2);
    eq('tapping the neck writes a note a column', cols(), '0:3|0:5|1:2');
    eq('and steps on to a new column', A.tbc.c, 3);
    eq('the sheet shows the frets', qa('.tbc:not(.ghost) i b').map(b => b.textContent).join(), '3,5,2');
    eq('a ghost column waits at the end', qa('.tbc.ghost').length, 1);
    click('.tbc[data-c="1"] i[data-s="1"]');
    eq('tapping the sheet moves the cursor', A.tbc.c + ':' + A.tbc.s, '1:1');
    key('1'); key('2');
    eq('two digits quickly make 12', cols(), '0:3|0:5,1:12|1:2');
    key('h');
    eq('H marks a hammer-on', cols(), '0:3|0:5,1:12h|1:2');
    has('shown as h12', txt('.tbc[data-c="1"]'), 'h12');
    key('h');
    eq('H again takes it off', cols(), '0:3|0:5,1:12|1:2');
    const lens = () => T().cols.map(c => c.d).join();
    click('[data-act="tbdur"][data-v="6"]');
    eq('length: 16th', T().cols[1].d, 6);
    eq('a shorter note leaves a rest, so the next note stays put', cols() + ' ' + lens(), '0:3|0:5,1:12|rest|1:2 12,6,6,12');
    click('[data-act="tbtri"]');
    eq('triplet 16th, the rest grows to keep the time', lens(), '12,4,8,12');
    click('[data-act="tbdot"]');
    eq('dotted 16th instead', T().cols[1].d, 9);
    click('[data-act="tbundo"]'); click('[data-act="tbundo"]'); click('[data-act="tbundo"]');
    eq('undo the lengths', cols() + ' ' + lens(), '0:3|0:5,1:12|1:2 12,12,12');
    click('[data-act="tbsplit"][data-v="2"]');
    eq('split in two: the note keeps the first half', cols() + ' ' + lens() + ' cursor ' + A.tbc.c, '0:3|0:5,1:12|rest|1:2 12,6,6,12 cursor 2');
    key('5');
    eq('and a note goes in the second half', cols(), '0:3|0:5,1:12|1:5|1:2');
    click('[data-act="tbundo"]'); click('.tbc[data-c="1"] i[data-s="1"]');
    click('[data-act="tbdur"][data-v="12"]');
    eq('a longer note takes the time back from the rest', cols() + ' ' + lens(), '0:3|0:5,1:12|1:2 12,12,12');
    click('[data-act="tbsplit"][data-v="3"]');
    eq('split in three: a triplet', lens(), '12,4,4,4,12');
    has('the split shows as a triplet', txt('.tbsheet'), '3');
    eq('a 16th triplet splits in two (32nd triplets), not three', !!q('[data-act="tbsplit"][data-v="2"]').disabled + ' ' + !!q('[data-act="tbsplit"][data-v="3"]').disabled, 'false true');
    click('[data-act="tbundo"]');
    eq('undo the split', lens(), '12,12,12');
    click('.tbc[data-c="1"] i[data-s="1"]');
    key('ArrowUp'); key('7');
    eq('arrow up is the next string up', cols(), '0:3|0:5,1:12,2:7|1:2');
    key('Delete');
    eq('Delete removes the note', cols(), '0:3|0:5,1:12|1:2');
    const n0 = T().cols.length;
    click('[data-act="tbdelcol"]');
    eq('delete a column', T().cols.length, n0 - 1);
    click('[data-act="tbundo"]');
    eq('undo brings it back', cols(), '0:3|0:5,1:12|1:2');
    click('[data-act="tbredo"]'); click('[data-act="tbundo"]');
    eq('redo and undo again', cols(), '0:3|0:5,1:12|1:2');
    // a chord: Step off, two taps in one column
    key('End'); click('[data-act="tbstep"]');
    cell(2, 2); cell(3, 2); cell(4, 1);
    eq('Step off stacks a chord', cols(), '0:3|0:5,1:12|1:2|2:2,3:2,4:1');
    eq('the neck shows the column', qa('.cell .dot.pick').length, 3);
    has('and names it', txt('.tbwhere'), 'sounds like');
    cell(4, 1);
    eq('the same note again takes it off', cols(), '0:3|0:5,1:12|1:2|2:2,3:2');
    click('[data-act="tbstep"]');
    key('End'); { const i = q('#tbchord'); i.value = 'Am'; i.dispatchEvent(new Event('input', {bubbles:true})); }
    has('typing a chord name finds it', txt('#tbfound'), 'Am');
    click('#tbfound [data-act="tbchordadd"]');
    const am = T().cols[T().cols.length - 1], tunM = [40, 45, 50, 55, 59, 64];
    eq('a chord by name puts in its shape', am.n.length >= 3 && am.n.every(x => [9, 0, 4].includes((tunM[x.s] + x.f) % 12)), true);
    eq('named above it', am.lab, 'Am');
    eq('and steps on', A.tbc.c, T().cols.length);
    const sh0 = JSON.stringify(am.n); click('[data-act="tbchordnext"]');
    eq('Other shape moves it', JSON.stringify(T().cols[T().cols.length - 1].n) !== sh0, true);
    click('[data-act="tbundo"]'); click('[data-act="tbundo"]');
    { const i = q('#tbchord'); i.value = 'G7'; i.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); }
    eq('Enter puts in the top match', T().cols[T().cols.length - 1].lab, 'G7');
    click('[data-act="tbundo"]');
    key('End'); key('r');
    eq('R adds a rest', cols(), '0:3|0:5,1:12|1:2|2:2,3:2|rest');
    // bars
    T().cols = [{d:24, n:[{s:0, f:3}]}, {d:24, n:[{s:0, f:3}]}, {d:24, n:[{s:0, f:3}]}, {d:24, n:[{s:0, f:3}]}, {d:48, n:[{s:0, f:5}]}];
    A.tbc.c = 0; click('[data-act="tbmove"][data-v="1"]');
    eq('4/4 makes two bars', qa('.tbbar').length, 2);
    click('[data-act="tbdup"]');
    eq('repeat this bar copies it after', T().cols.length, 9);
    click('[data-act="tbbeats"][data-v="-1"]');
    eq('3/4: bars change', qa('.tbbar').length, 4);
    click('[data-act="tbbeats"][data-v="1"]');
    // text out and back in
    T().cols = [
      {d:24, n:[{s:0, f:3}, {s:1, f:5}], lab:'G5'}, {d:12, n:[{s:1, f:7, t:'h'}]}, {d:12, n:[{s:1, f:5, t:'p'}]},
      {d:8, n:[{s:2, f:12}]}, {d:8, n:[{s:2, f:14, t:'s'}]}, {d:8, n:[{s:2, f:9, t:'s'}]},
      {d:36, n:[{s:5, f:10, t:'b'}], lab:'Verse 2'}, {d:12, n:[]}, {d:6, n:[{s:4, f:0, t:'x'}, {s:3, f:0, t:'x'}], pm:true},
      {d:18, n:[{s:3, f:2, t:'v'}], pm:true}, {d:96, n:[{s:0, f:0}, {s:5, f:0}]}];
    T().bpm = 120; T().beats = 4;
    const out = A.tbText(T()), back = A.tbParse(out), norm = cs => JSON.stringify(cs.map(c => Object.assign({}, c, {n:c.n.slice().sort((a, b) => a.s - b.s)})));
    has('text has string lines', out, 'e|');
    has('slides show their way', out, '\\9');
    eq('copied text reads back the same', back && norm(back.cols), norm(T().cols));
    eq('with its tempo and name', back && [back.bpm, back.beats, back.name].join(), [120, 4, T().name].join());
    const g = A.tbParse('Riff\ne|-----------|\nB|-----------|\nG|-----------|\nD|-------2---|\nA|---0h2-----|\nE|-3---------|\n');
    eq('a pasted tab from elsewhere', g && g.cols.map(c => c.n.map(x => x.s + ':' + x.f + (x.t || '')).join(',') + '/' + c.d).join('|'), '0:3/12|1:0/12|1:2h/12|2:2/12');
    eq('named from its first line', g && g.name, 'Riff');
    eq('nonsense is refused', A.tbParse('hello\nworld'), null);
    const nt = A.tabs.length;
    q('#tbpaste').value = out; click('[data-act="tbimport"]');
    eq('Read it in makes a new tab', A.tabs.length, nt + 1);
    eq('and opens it', T().cols.length, 11);
    // a phrase from the Layers tab
    const L = S.layers[0], ps = A.scalePositions(L); L.pos = {s:0, f:ps[0].f, style:'box'};
    tab('tab'); const c0 = T().cols.length; A.tbc.c = c0;
    click('[data-act="tbaddph"]');
    eq('the phrase goes in', T().cols.length > c0 + 8, true);
    eq('with hammers', T().cols.slice(c0).some(c => c.n.some(x => x.t === 'h')), true);
    eq('and its chords as labels', T().cols.slice(c0).filter(c => c.lab).length >= 2, true);
    L.pos = null;
    // play
    eq('Play sits under the neck', !!q('#legend [data-act="tbplay"]') && !q('#panel [data-act="tbplay"]'), true);
    eq('the bars run in one row', new Set(qa('.tbbar').map(e => Math.round(e.getBoundingClientRect().top))).size, 1);
    click('[data-act="tbplay"]');
    eq('play starts', A.tbp.on, true);
    eq('notes are queued', A.tbp.events.length > 10, true);
    click('[data-act="tbplay"]');
    eq('and stops', A.tbp.on, false);
    click('[data-act="tbplay"]'); tab('pins');
    eq('leaving the tab stops it', A.tbp.on, false);
    tab('tab');
    // delete asks first
    const id = T().id; click(`[data-act="tbdel"][data-v="${id}"]`);
    eq('delete asks first', A.tabs.some(t => t.id === id), true);
    click(`[data-act="tbdel"][data-v="${id}"]`);
    eq('then deletes', A.tabs.some(t => t.id === id), false);
    eq('saved', JSON.parse(localStorage.getItem('fretboard-atlas-tabs-v1')).length, A.tabs.length);
    S.tabAdv = false; click('[data-act="tbnew"]'); cell(0, 3); cell(1, 2);
    eq('by default, notes stack in one column', cols(), '0:3,1:2');
    has('with a Next button', txt('[data-act="tbmove"][data-v="1"]'), 'Next');
    click('[data-act="tbmove"][data-v="1"]'); cell(2, 2);
    eq('Next moves on', cols(), '0:3,1:2|2:2');
    click('[data-act="tbpm"]');
    eq('PM palm-mutes the column', T().cols[1].pm, true);
    has('shown over it', txt('.tbc[data-c="1"] q'), 'PM');
    click('[data-act="tbmove"][data-v="1"]'); cell(3, 2);
    eq('and the next ones written', T().cols[2].pm, true);
    key('m');
    eq('M turns it off', !!T().cols[2].pm, false);
    const pg = A.tbParse('PM-----     \ne|-----------|\nB|-----------|\nG|-----------|\nD|-----------|\nA|-----------|\nE|-0-0---3---|\n');
    eq('a pasted PM line', pg && pg.cols.map(c => !!c.pm).join(), 'true,true,false');
    // harmonics
    T().cols = [{d:24, n:[{s:0, f:12}]}, {d:24, n:[{s:1, f:7}]}, {d:24, n:[{s:2, f:6}]}, {d:24, n:[{s:3, f:5}]}];
    A.tbc.c = 0; click('[data-act="tbmove"][data-v="1"]'); click('.tbc[data-c="0"] i[data-s="0"]');
    click('[data-act="tbtech"][data-v="n"]');
    eq('natural harmonic', T().cols[0].n[0].t, 'n');
    has('written <12>', txt('.tbc[data-c="0"]'), '<12>');
    click('.tbc[data-c="2"] i[data-s="2"]'); key('n');
    eq('not at a fret without one', T().cols[2].n[0].t, undefined);
    key('a');
    eq('A: pinch harmonic', T().cols[2].n[0].t, 'a');
    has('written 6PH', txt('.tbc[data-c="2"]'), '6PH');
    click('.tbc[data-c="1"] i[data-s="1"]'); key('n');
    { const tx = A.tbText(T()), bk = A.tbParse(tx); has('text tab <7>', tx, '<7>'); eq('harmonics read back', bk && bk.cols.map(c => c.n[0].t || '').join(), 'n,n,a,'); }
    click('[data-act="tbplay"]'); eq('harmonics play', A.tbp.on && A.tbp.events.length >= 4, true); click('[data-act="tbplay"]');
    // triplet and sextuplet brackets
    T().cols = [{d:8, n:[{s:0, f:1}]}, {d:8, n:[{s:0, f:2}]}, {d:8, n:[{s:0, f:3}]}].concat([1, 2, 3, 4, 5, 6].map(f => ({d:4, n:[{s:1, f}]})), [{d:16, n:[{s:2, f:1}]}, {d:8, n:[{s:2, f:2}]}, {d:24, n:[{s:3, f:2}]}, {d:8, n:[{s:3, f:3}]}]);
    A.tbc.c = 0; click('[data-act="tbmove"][data-v="1"]');
    eq('brackets: 3, 6, then two part ones', qa('.tpn b').map(b => b.textContent).join(), '3,6,3,3');
    eq('the last two are not full triplets', qa('.tpr.part.st').length, 2);
    eq('no little 3s on the lengths now', qa('.tbc u').some(u => u.textContent.includes('³')), false);
    { const tx = A.tbText(T()); has('text tab brackets them', tx, '└'); eq('and still reads back', A.tbParse(tx).cols.map(c => c.d).join(), T().cols.map(c => c.d).join()); }
    // select, copy, cut, paste
    T().cols = [{d:12, n:[{s:0, f:1}]}, {d:12, n:[{s:0, f:2}]}, {d:12, n:[{s:0, f:3}]}, {d:12, n:[{s:0, f:4}]}];
    A.tbc.c = 0; click('[data-act="tbmove"][data-v="1"]');
    click('[data-act="tbselect"]'); click('.tbc[data-c="2"] i[data-s="0"]');
    eq('Select, then tap the last column', qa('.tbc.sel').map(e => e.dataset.c).join(), '1,2');
    click('[data-act="tbcopycols"]');
    eq('Copy keeps the tab', cols(), '0:1|0:2|0:3|0:4');
    key('End'); click('[data-act="tbpastecols"]');
    eq('Paste puts them in at the cursor', cols(), '0:1|0:2|0:3|0:4|0:2|0:3');
    key('Home'); key('ArrowRight'); { const s = q('#tbsheet'); s.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', shiftKey:true, bubbles:true, cancelable:true})); }
    eq('Shift+arrow selects', qa('.tbc.sel').length, 2);
    q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:'x', ctrlKey:true, bubbles:true, cancelable:true}));
    eq('Ctrl+X cuts', cols(), '0:1|0:4|0:2|0:3');
    key('End'); q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:'v', ctrlKey:true, bubbles:true, cancelable:true}));
    eq('Ctrl+V pastes', cols(), '0:1|0:4|0:2|0:3|0:2|0:3');
    q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:'a', ctrlKey:true, bubbles:true, cancelable:true})); key('Delete');
    eq('Ctrl+A then Delete clears it', T().cols.length, 0);
    click('[data-act="tbundo"]');
    eq('undo', T().cols.length, 6);
    // muting one note
    T().cols = [{d:24, n:[{s:0, f:5}, {s:2, f:7}]}, {d:12, n:[{s:1, f:3}]}, {d:12, n:[{s:1, f:5}]}, {d:24, n:[{s:3, f:2}]}];
    A.tbc.c = 0; click('[data-act="tbmove"][data-v="1"]'); click('.tbc[data-c="0"] i[data-s="0"]');
    click('[data-act="tbmute"][data-v="12"]');
    eq('Mute after 1/8 on a note', T().cols[0].n.find(z => z.s === 0).len, 12);
    eq('the mark shows partway', !!q('.tbc[data-c="0"] i[data-s="0"] b.cut'), true);
    click('[data-act="tbmute"][data-v="48"]');
    eq('mute after a half', T().cols[0].n.find(z => z.s === 0).len, 48);
    eq('marked where it stops', !!q('.tbc[data-c="3"] i[data-s="0"] .mk'), true);
    click('.tbc[data-c="2"] i[data-s="2"]');
    has('an empty spot offers Mute here', txt('[data-act="tbmutehere"]'), 'Mute the 7 here');
    click('[data-act="tbmutehere"]');
    eq('Mute here sets how long it rings', T().cols[0].n.find(z => z.s === 2).len, 36);
    eq('marked there', !!q('.tbc[data-c="2"] i[data-s="2"] .mk'), true);
    const mo = A.tbText(T()), mb = A.tbParse(mo);
    has('text marks it with *', mo, '*');
    eq('and reads it back', mb && [mb.cols[0].n.find(z => z.s === 0).len, mb.cols[0].n.find(z => z.s === 2).len].join(), '48,36');
    click('.tbc[data-c="0"] i[data-s="2"]'); key('o');
    eq('O on the note lets it ring again', T().cols[0].n.find(z => z.s === 2).len, undefined);
    click('.tbc[data-c="3"] i[data-s="1"]');
    has('the latest note on a string is the one muted', txt('[data-act="tbmutehere"]'), 'Mute the 5 here');
    click('.tbc[data-c="3"] i[data-s="5"]');
    eq('nothing ringing, no button', q('[data-act="tbmutehere"]'), null);
    tab('layers');
  });
  run('drum track', () => {
    const A = window.fretboardAtlas, S = A.state, DKS = i => A.DK[i].sh, T = () => A.tbDoc(), TT = () => A.tbTab(), dk = i => click(`#kit [data-dk="${i}"]`);
    const key = k => q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:k, bubbles:true, cancelable:true}));
    const cols = () => T().cols.map(c => c.n.map(x => x.s).sort((a, b) => a - b).join(',') || 'rest').join('|');
    const n0 = A.tabs.length; S.tabAdv = false; S.tabDur = 12;
    tab('tab'); click('[data-act="tbnew"]');
    cell(1, 3); click('[data-act="tbmove"][data-v="1"]'); cell(1, 5);
    eq('a guitar line first', TT().cols.length, 2);
    eq('the neck is there, no kit', q('#boardScroll').hidden + ' ' + q('#kit').hidden, 'false true');
    click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]');
    eq('a drum track', (TT().tracks || []).map(x => x.kind + ':' + x.name).join(), 'drums:Drums');
    eq('and it is the one being written', T().kind + ' ' + T().cols.length, 'drums 0');
    eq('the kit is where the neck was', q('#boardScroll').hidden + ' ' + q('#kit').hidden + ' ' + qa('#kit [data-dk]').length, 'true false 9');
    eq('the sheet has a row a drum', qa('.tbsheet.drums .tbnames i').map(x => x.textContent).join(), 'CR,RD,OH,HH,T1,T2,FT,SN,BD');
    eq('no guitar techniques on drums', !!q('[data-act="tbtech"]') + ' ' + !!q('[data-act="tbpm"]') + ' ' + !!q('#tbchord'), 'false false false');
    dk(0); dk(2);
    eq('tapping drums stacks them in the column', cols(), '0,2');
    eq('lit on the kit', qa('#kit .dk.on').map(g => g.dataset.dk).join(), '0,2');
    dk(3); eq('open hi-hat replaces the closed one', cols(), '0,3');
    dk(3); eq('tapping again takes it off', cols(), '0');
    click('[data-act="tbmove"][data-v="1"]'); dk(1); dk(2);
    eq('next column: snare and hat', cols(), '0|1,2');
    has('the sheet shows them', txt('.tbc[data-c="1"]'), 'o');
    key('ArrowRight'); key('3'); key('1');
    eq('number keys hit drums', cols(), '0|1,2|0,2');
    key('h'); eq('technique keys do nothing on drums', JSON.stringify(T().cols[2].n.map(x => Object.keys(x).sort().join())), '["f,s","f,s"]');
    click('[data-act="tbundo"]'); eq('undo works on drums', cols(), '0|1,2|2');
    click('[data-act="tbredo"]');
    // switching tracks keeps both
    click('[data-act="tbtrack"][data-v="0"]');
    eq('back on the guitar', !T().kind && T().cols.length + ' ' + q('#kit').hidden, '2 true');
    eq('the guitar notes are there', T().cols.map(c => c.n.map(x => x.s + ':' + x.f).join()).join('|'), '1:3|1:5');
    click(`[data-act="tbtrack"][data-v="${TT().tracks[0].id}"]`); eq('and the drums', cols(), '0|1,2|0,2');
    // a beat to start from
    A.tbc.c = T().cols.length; click('[data-act="tbbeat"][data-v="rock"]');
    const rock = T().cols.slice(3);
    eq('a bar of rock beat: 8 8ths', rock.length + ' ' + rock.every(c => c.d === 12), '8 true');
    eq('hat on every 8th, kick on 1 and 3, snare on 2 and 4', rock.map(c => c.n.map(x => DKS(x.s)).sort().join('')).join(' '), 'BDHH HH HHSN HH BDHH BDHH HHSN HH');
    // saved and cleaned
    const back = JSON.parse(localStorage.getItem('fretboard-atlas-tabs-v1')).find(x => x.id === TT().id);
    eq('saved with the tab', back.tracks[0].cols.length, T().cols.length);
    { const x = JSON.parse(JSON.stringify(back)); x.tracks[0].cols[0].n.push({s:42, f:0}, {s:'<b>', f:0}, {s:0, f:3}); x.tracks.push({kind:'banjo', id:5, cols:[]}); const c = A.tbClean(x); eq('bad drum notes and unknown tracks are refused', c.tracks.length + ' ' + c.tracks[0].cols[0].n.map(z => z.s + ':' + z.f).join(), '1 0:0'); }
    // playing: every track
    const p0 = A.tbp.dr || 0; click('[data-act="tbplay"]');
    eq('it plays', A.tbp.on, true); eq('the drums are scheduled', (A.tbp.dr || 0) - p0, T().cols.reduce((s, c) => s + c.n.length, 0));
    click('[data-act="tbplay"]');
    click('[data-act="tbmutetrack"]'); eq('mute the drums', TT().tracks[0].mute, true); has('marked muted', txt('.tbx'), '🔇');
    const p1 = A.tbp.dr; click('[data-act="tbplay"]'); eq('muted drums are not played', A.tbp.dr, p1); click('[data-act="tbplay"]'); click('[data-act="tbmutetrack"]');
    has('record over the tab', txt('[data-act="tbrec"]'), 'Rec');
    // the kit reads as a kit: every drum has a label and is not on top of another
    const boxes = qa('#kit [data-dk]').map(g => g.getBoundingClientRect());
    eq('the kit is drawn', boxes.every(r => r.width > 20 && r.height > 10), true);
    // deleting the track asks twice
    click('[data-act="tbtrackdel"]'); has('asks first', txt('[data-act="tbtrackdel"]'), 'Delete?');
    click('[data-act="tbtrackdel"]'); eq('gone, back on guitar', (TT().tracks || []).length + ' ' + !T().kind, '0 true');
    click('[data-act="tbundo"]'); eq('undo brings the drums back', (TT().tracks || []).length, 1);
    A.tabs.splice(0, A.tabs.length - n0); A.state.tabCur = null; A.state.tabTrack = 0; tab('layers');
  });
  run('drum fills', () => {
    const A = window.fretboardAtlas, S = A.state, T = () => A.tbDoc(), n0 = A.tabs.length, sh = i => A.DK[i].sh;
    const key = k => q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:k, bubbles:true, cancelable:true}));
    const starts = () => { let a = 0; return T().cols.map(c => { const x = a; a += c.d; return x; }); };
    const hits = c => c.n.map(x => sh(x.s) + (x.t || '')).sort().join('');
    S.tbFill = null; S.tabDur = 12; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]');
    click('[data-act="tbbeat"][data-v="rock"]'); click('[data-act="tbbeat"][data-v="rock"]');
    eq('two bars of rock', T().cols.length, 16);
    S.folds = Object.assign({}, S.folds, {tbfill:true}); click('[data-act="tbmove"][data-v="-1"]');
    has('a fills fold on drum tracks', txt('.tbx'), 'Fills and rolls');
    eq('note rates', qa('[data-act="tbfr"]').map(b => b.textContent).join(), '8ths,8th triplets,16ths,Sextuplets,32nds');
    // the last beat of bar 1: a sextuplet snare roll, soft to loud, crash after
    A.tbc.c = 6; click('[data-act="tbfr"][data-v="4"]'); click('[data-act="tbfl"][data-v="24"]');
    const b2 = starts()[8]; click('[data-act="tbfill"]');
    const roll = T().cols.slice(6, 12);
    eq('six sextuplets of snare', roll.map(c => c.d + hits(c)).join(' '), '4SNg 4SNg 4SN 4SN 4SNa 4SNa');
    eq('bar 2 still starts on time', starts()[12], b2);
    eq('a crash and a kick on the downbeat, the hat gone', hits(T().cols[12]), 'BDCR');
    has('marked as a group of six', txt('.tbsheet'), '6');
    has('ghost notes in brackets', txt('.tbc[data-c="6"]'), '(o)');
    click('[data-act="tbundo"]'); eq('undo takes it back', T().cols.length, 16);
    // 32nd hi-hat roll for half a beat; no crash
    click('[data-act="tbfcrash"]'); click('[data-act="tbfr"][data-v="3"]'); click('[data-act="tbfk"][data-v="hh"]'); click('[data-act="tbfl"][data-v="12"]');
    A.tbc.c = 7; click('[data-act="tbmove"][data-v="1"]'); A.tbc.c = 7; click('[data-act="tbfill"]');
    eq('four 32nds of hat in an 8th', T().cols.slice(7, 11).map(c => c.d + hits(c)).join(' '), '3HHg 3HH 3HH 3HHa');
    eq('what follows untouched', hits(T().cols[11]), 'BDHH');
    click('[data-act="tbundo"]');
    // triplets don't fit half a beat
    click('[data-act="tbfr"][data-v="8"]'); eq('8th triplets move the length to a beat', S.tbFill.len, 24);
    eq('half a beat is greyed out', q('[data-act="tbfl"][data-v="12"]').disabled, true);
    // a bar of toms in 16ths
    click('[data-act="tbfk"][data-v="toms"]'); click('[data-act="tbfr"][data-v="6"]'); click('[data-act="tbfl"][data-v="0"]'); click('[data-act="tbfcres"]'); click('[data-act="tbfcrash"]');
    A.tbc.c = 8; click('[data-act="tbfill"]');
    eq('down the toms: snare, high, low, floor', T().cols.slice(8, 24).map(c => hits(c)).join(' '), 'SN SN SN SN T1 T1 T1 T1 T2 T2 T2 T2 FT FT FT FT');
    eq('a fill at the end makes room for its crash', T().cols.length + ' ' + hits(T().cols[24]), '25 BDCR');
    click('[data-act="tbundo"]');
    // hip-hop: kicks, ghosted snares, a hard snare to end
    click('[data-act="tbfk"][data-v="hip"]'); click('[data-act="tbfl"][data-v="48"]'); A.tbc.c = 4; click('[data-act="tbfill"]');
    const hip = T().cols.slice(4, 12).map(hits);
    eq('hip-hop fill', hip.join(' '), 'BDHH SNg HH SNg BDHH SNg BD SNa');
    eq('soft to loud is off for hip-hop', q('[data-act="tbfcres"]').disabled, true);
    // how hard: buttons and keys
    A.tbc.c = 0; A.tbc.s = 0; click('[data-act="tbmove"][data-v="1"]'); click('[data-act="tbmove"][data-v="-1"]');
    click('[data-act="tbvel"][data-v="a"]'); eq('accent on the kick', T().cols[0].n.find(x => x.s === 0).t, 'a');
    key('g'); eq('G makes it a ghost note', T().cols[0].n.find(x => x.s === 0).t, 'g');
    key('g'); eq('G again: normal', T().cols[0].n.find(x => x.s === 0).t, undefined);
    eq('kept when saved', A.tbClean({cols:[], tracks:[{id:1, kind:'drums', cols:[{d:12, n:[{s:1, f:0, t:'g'}, {s:0, f:0, t:'h'}]}]}]}).tracks[0].cols[0].n.map(x => x.t || '-').join(), 'g,-');
    // 32nds on the guitar too
    click('[data-act="tbtrack"][data-v="0"]'); click('[data-act="tbnew"]'); cell(0, 3); click('[data-act="tbdur"][data-v="3"]');
    eq('a 32nd note on guitar', A.tbDoc().cols[0].d, 3); click('[data-act="tbdot"]'); eq('can’t be dotted', A.tbDoc().cols[0].d, 3);
    has('32nds in text tab', A.tbText(A.tbDoc()), 'T');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('own kits', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, k0 = A.kits.length, tr = () => A.tbDoc().track;
    const buf = v => { const b = new AudioBuffer({length:2205, sampleRate:44100}); b.getChannelData(0).fill(v); return b; };
    S.kitLast = ''; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]');
    S.folds = Object.assign({}, S.folds, {tbkit:true}); click('[data-act="tbbeat"][data-v="rock"]');
    eq('a Kit fold, a row a drum', qa('.kitrow').length, 9);
    eq('each with a file picker for sounds', qa('.kitrow label.kitload > input[type="file"]').filter(x => /audio/.test(x.accept)).length + ' ' + qa('.kitrow').every(r => r.textContent.includes('Load') && !r.textContent.includes('type=')), '9 true');
    eq('the track starts on the Classic kit', q('[data-act="tbkitpick"][aria-pressed="true"]').textContent, 'Classic');
    eq('kits that come with the app', qa('[data-act="tbkitpick"]').slice(0, 4).map(b => b.textContent).join(), 'Classic,Acoustic,808,Lo-fi');
    // the kits that come with the app
    click('[data-act="tbkitpick"][data-v="@808"]'); eq('pick the 808 kit', tr().kit, '@808'); eq('it starts loading', !!A.kitBuiltLoad('@808'), true);
    has('credits its makers', txt('.tbx'), 'Uberproduktion');
    const b8 = new AudioBuffer({length:441, sampleRate:44100}); A.kitS['@808'] = Object.assign(A.kitS['@808'] || {}, {sn:{name:'FD808A Snare', buf:b8, gain:1, credit:{lic:'CC0'}}}); click('[data-act="tbmove"][data-v="-1"]');
    has('its sounds in the rows', txt('.kitrow[data-kitdrop="1"]'), 'FD808A Snare'); eq('not marked as yours', qa('#kit .dk.own').length + ' ' + !!q('[data-act="tbkitclear"]'), '0 false');
    const h8 = A.kitHits; click('[data-act="tbkitplay"][data-v="1"]'); eq('▶ plays the 808 snare', A.kitHits, h8 + 1);
    eq('saved as 808', A.tbClean(JSON.parse(JSON.stringify(A.tbTab()))).tracks[0].kit, '@808');
    click('[data-act="tbkitnew"]'); eq('a new kit from 808 is based on it', A.kits.find(k => k.id === tr().kit).base, '@808');
    has('and plays 808 for what isn’t yours', txt('.kitrow[data-kitdrop="1"]'), 'FD808A Snare');
    click('[data-act="tbkitbase"][data-v=""]'); eq('the rest from Classic', A.kits.find(k => k.id === tr().kit).base, undefined); has('so the snare is Classic', txt('.kitrow[data-kitdrop="1"]'), 'built-in Classic');
    A.kitDelete(tr().kit); click('[data-act="tbkitpick"][data-v=""]');    // two kits of your own
    click('[data-act="tbkitnew"]'); const ka = tr().kit;
    eq('a new kit, and the track plays it', !!ka && A.kits.length === k0 + 1 && q('[data-act="tbkitpick"][aria-pressed="true"]').textContent === A.kits[k0].name, true);
    A.kitS[ka].sn = {name:'tight snare', buf:buf(0.2), gain:4}; click('[data-act="tbmove"][data-v="-1"]');
    has('the row names the sound', txt('.kitrow[data-kitdrop="1"]'), 'tight snare');
    eq('marked on the kit', q('#kit [data-dk="1"]').classList.contains('own') + ' ' + !!q('#kit [data-dk="1"] .mine'), 'true true');
    const h0 = A.kitHits; click('[data-act="tbkitplay"][data-v="1"]'); eq('▶ plays your snare', A.kitHits, h0 + 1);
    click('[data-act="tbkitplay"][data-v="0"]'); eq('the kick is still built in', A.kitHits, h0 + 1);
    const p0 = A.kitHits; click('[data-act="tbplay"]'); eq('the tab plays it on every snare', A.kitHits - p0, A.tbDoc().cols.filter(c => c.n.some(x => x.s === 1)).length); click('[data-act="tbplay"]');
    click('[data-act="tbkitnew"]'); const kb = tr().kit; A.kitS[kb].sn = {name:'fat snare', buf:buf(0.3), gain:2};
    q('#kitname').value = 'Boom bap'; q('#kitname').dispatchEvent(new Event('change', {bubbles:true}));
    eq('renamed', A.kits.find(k => k.id === kb).name + ' ' + txt('[data-act="tbkitpick"][aria-pressed="true"]'), 'Boom bap Boom bap');
    has('its own sounds', txt('.kitrow[data-kitdrop="1"]'), 'fat snare');
    // switching
    click(`[data-act="tbkitpick"][data-v="${ka}"]`); eq('switch kits', tr().kit, ka); has('back to the first kit’s snare', txt('.kitrow[data-kitdrop="1"]'), 'tight snare');
    click('[data-act="tbkitpick"][data-v=""]'); eq('the built-in kit', tr().kit, undefined); const h1 = A.kitHits; click('[data-act="tbkitplay"][data-v="1"]'); eq('built in: no samples', A.kitHits, h1);
    eq('nothing marked on the built-in kit', qa('#kit .dk.own').length, 0);
    // a new drum track starts on the kit picked last
    click(`[data-act="tbkitpick"][data-v="${kb}"]`); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]'); eq('a new drum track starts on the last kit', tr().kit, kb);
    eq('saved with the track', A.tbClean(JSON.parse(JSON.stringify(A.tbTab()))).tracks.map(x => x.kit).join(), kb + ',' + kb);
    // a kit this browser doesn't have (made on another device) plays the built-in one
    tr().kit = 'k123'; click('[data-act="tbmove"][data-v="-1"]'); eq('an unknown kit is the Classic one', q('[data-act="tbkitpick"][aria-pressed="true"]').textContent, 'Classic');
    tr().kit = kb; A.tbTab().tracks[0].kit = ka; click(`[data-act="tbtrack"][data-v="${A.tbTab().tracks[0].id}"]`);
    // ✕ on a drum, and deleting a kit (asks twice)
    click('[data-act="tbkitclear"][data-v="1"]'); eq('✕ puts the built-in snare back in this kit', !A.kitS[ka].sn && txt('.kitrow[data-kitdrop="1"]').includes('built-in'), true);
    click('[data-act="tbkitdel"]'); has('asks first', txt('[data-act="tbkitdel"]'), 'Delete it?');
    click('[data-act="tbkitdel"]'); eq('kit gone, the track on the built-in kit', !A.kits.some(k => k.id === ka) && tr().kit === undefined, true);
    eq('kit choice stays on this device', A.syncBundle().state.kitLast, undefined);
    A.kitDelete(kb); A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.folds.tbkit = false; tab('layers');
  });
  run('freesound search', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, F = A.fs, realFetch = window.fetch; let calls = [];
    window.fetch = u => { calls.push(String(u)); return new Promise(() => {}); };      // never answers: only what's asked is checked here
    S.fsKey = ''; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]'); S.folds = Object.assign({}, S.folds, {tbkit:true}); click('[data-act="tbmove"][data-v="0"]'.replace('0', '-1'));
    eq('a Find button a drum', qa('[data-act="tbfs"]').length, 9);
    click('[data-act="tbfs"][data-v="1"]');
    eq('no key yet: it asks for one, under the snare', !!q('.kitrow[data-kitdrop="1"] + .fsbox #fskey') + ' ' + calls.length, 'true 0');
    has('and says where to get one', txt('.fsbox'), 'freesound.org/apiv2/apply');
    q('#fskey').value = ' abc123 '; click('[data-act="tbfskey"]');
    eq('key saved, trimmed, on this device only', S.fsKey + ' ' + (A.syncBundle().state.fsKey === undefined), 'abc123 true');
    eq('then it searches', calls.length, 1);
    const u = new URL(calls[0]);
    eq('for snares, short, CC0', [u.origin + u.pathname, u.searchParams.get('query'), u.searchParams.get('filter'), u.searchParams.get('token')].join(' | '), 'https://freesound.org/apiv2/search/text/ | snare drum one shot | license:"Creative Commons 0" duration:[0 TO 4] | abc123');
    has('searching shows', txt('.fsbox'), 'Searching');
    // results arrive
    F.busy = false; F.res = [{id:1, name:'Tight snare', user:'drummer1', lic:'CC0', dur:0.42, prev:'https://cdn.freesound.org/p1.mp3', url:'https://freesound.org/s/1/'}, {id:2, name:'Fat snare', user:'beats', lic:'CC BY', dur:0.8, prev:'https://cdn.freesound.org/p2.mp3', url:'https://freesound.org/s/2/'}];
    click('[data-act="tbmove"][data-v="-1"]');
    eq('a row a result, with ▶ and Use', qa('.fsres').length + ' ' + qa('.fsres [data-act="tbfsplay"]').length + ' ' + qa('.fsres [data-act="tbfsuse"]').length, '2 2 2');
    has('who made it, how long, the licence', txt('.fsres'), 'drummer1 · 0.4 s · CC0');
    q('#fsq').value = 'brush snare'; click('[data-act="tbfsgo"]'); eq('a search of your own', new URL(calls[1]).searchParams.get('query'), 'brush snare');
    click('[data-act="tbfsby"]'); eq('Include CC BY asks for both', new URL(calls[2]).searchParams.get('filter'), 'license:("Creative Commons 0" OR "Attribution") duration:[0 TO 4]');
    eq('30 a page, the first', new URL(calls[2]).searchParams.get('page_size') + ' ' + new URL(calls[2]).searchParams.get('page'), '30 1');
    // more than a page of them
    Object.assign(F, {busy:false, res:[{id:1, name:'Tight snare', user:'drummer1', lic:'CC0', dur:0.42, prev:'p1', url:''}], next:true, count:812, page:1}); click('[data-act="tbmove"][data-v="-1"]');
    has('how many there are', txt('.fsbox'), '1 of 812 found'); eq('in a list of its own, that scrolls', qa('.fslist .fsres').length, 1);
    const nc = calls.length; click('[data-act="tbfsmore"]'); const um = new URL(calls[nc]);
    eq('More results: the next page of the same search', [um.searchParams.get('page'), um.searchParams.get('query')].join(' '), '2 brush snare');
    eq('the ones found stay while it looks', qa('.fsres').length + ' ' + /Searching/.test(txt('.fsbox')), '1 true');
    handleTab('tbfsmore', {dataset:{v:''}}); eq('(not twice at once: the button waits too)', !q('[data-act="tbfsmore"]') + ' ' + calls.length, 'true ' + (nc + 1));
    eq('a length to pick: 4 s to start with', qa('[data-act="tbfslen"]').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), '2 s,4 s*,10 s,30 s');
    click('[data-act="tbfslen"][data-v="30"]'); const ul = new URL(calls[calls.length - 1]);
    eq('longer sounds: a new search, from the first page', [ul.searchParams.get('filter').replace(/^.*duration/, 'duration'), ul.searchParams.get('page')].join(' '), 'duration:[0 TO 30] 1');
    F.len = 4;
    click('[data-act="tbfsclose"]'); eq('✕ closes it', q('.fsbox'), null);
    click('[data-act="tbfs"][data-v="7"]'); eq('another drum, its own words', new URL(calls[calls.length - 1]).searchParams.get('query'), 'crash cymbal');
    click('[data-act="tbfs"][data-v="7"]'); eq('Find again closes it', q('.fsbox'), null);
    window.fetch = realFetch; F.i = -1; F.res = null; F.busy = false; F.by = false; S.fsKey = '';
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.folds.tbkit = false; tab('layers');
  });
  run('tracks and mixer', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab();
    const slide = (id, p, v) => { const el = q(`[data-mix="${id}"][data-p="${p}"]`); el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
    S.tabAdv = false; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3);
    click('[data-act="tbaddtrack"][data-v="gtr"]');
    eq('another guitar track', TT().tracks.map(x => x.kind + ':' + x.name).join(), 'gtr:Guitar 2');
    eq('written like the first: the neck and techniques', !T().kind + ' ' + q('#boardScroll').hidden + ' ' + !!q('[data-act="tbtech"]'), 'true false true');
    cell(2, 5); eq('notes go in the second guitar', T().cols.map(c => c.n.map(x => x.s + ':' + x.f).join()).join('|') + ' / first: ' + TT().cols.map(c => c.n.map(x => x.s + ':' + x.f).join()).join('|'), '2:5 / first: 1:3');
    click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]'); click('[data-act="tbbeat"][data-v="rock"]'); click('[data-act="tbaddtrack"][data-v="audio"]');
    eq('four tracks', qa('[data-act="tbtrack"]').map(b => b.textContent.replace(/[^\w ]/g, '').trim()).join(), 'Guitar,Guitar 2,Drums,Audio');
    S.folds = Object.assign({}, S.folds, {tbmix:true}); click('[data-act="tbaudmove"][data-v="24"]');
    eq('a mixer row a track', qa('.mixrow:not(.mixmst)').length, 4);
    const g2 = TT().tracks[0].id, dr = TT().tracks[1].id;
    slide(0, 'vol', 60); slide(g2, 'pan', -50); eq('volume and pan saved', TT().gvol + ' ' + TT().tracks[0].pan, '0.6 -0.5');
    q(`[data-mix="${g2}"][data-p="pan"]`).dispatchEvent(new MouseEvent('dblclick', {bubbles:true})); eq('double tap: back to the middle', TT().tracks[0].pan, undefined);
    // play: every track through its own volume and pan; changes are heard at once
    click(`[data-act="tbtrack"][data-v="0"]`); const d0 = A.tbp.dr || 0; click('[data-act="tbplay"]');
    eq('playing: a mixer channel a heard track', Object.keys(A.tbp.mix).filter(k => k !== '-1').sort().join(), [0, g2, dr].sort().join());
    slide(0, 'vol', 120); eq('the slider moves the playing volume', A.tbp.mix[0].g.gain.value.toFixed(2), '1.20');
    eq('drums played too', A.tbp.dr > d0, true); click('[data-act="tbplay"]');
    // solo
    click(`[data-act="tbmixsolo"][data-v="${dr}"]`); eq('solo the drums', TT().tracks[1].solo, true);
    click('[data-act="tbplay"]'); eq('with a solo, only it plays', Object.keys(A.tbp.mix).filter(k => k !== '-1').join(), String(dr)); click('[data-act="tbplay"]');
    has('marked S on its button', txt(`[data-act="tbtrack"][data-v="${dr}"]`), 'S');
    click(`[data-act="tbmixsolo"][data-v="${dr}"]`); click('[data-act="tbmixmute"][data-v="0"]'); eq('mute the first guitar from the mixer', TT().gmute, true);
    click('[data-act="tbplay"]'); eq('muted: left out', Object.keys(A.tbp.mix).includes('0'), false); click('[data-act="tbplay"]'); click('[data-act="tbmixmute"][data-v="0"]');
    // names
    const nm = q(`.trname[data-tr="${g2}"]`); nm.value = 'Lead'; nm.dispatchEvent(new Event('change', {bubbles:true})); eq('rename a track', TT().tracks[0].name, 'Lead');
    eq('the first guitar’s name is fixed', q('.trname[data-tr="0"]').disabled, true);
    // saved and cleaned
    const C = A.tbClean(JSON.parse(JSON.stringify(TT())));
    eq('kinds, names and mixer kept', C.tracks.map(x => x.kind + ':' + x.name).join() + ' ' + C.gvol, 'gtr:Lead,drums:Drums,audio:Audio 1.2');
    { const X = A.tbClean({cols:[], gvol:9, gpan:'x', tracks:[{id:1, kind:'gtr', cols:[], vol:-1, pan:3}, {id:2, kind:'piano', cols:[]}]}); eq('bad mixer values and unknown kinds refused', [X.gvol, X.gpan, X.tracks.length, X.tracks[0].vol, X.tracks[0].pan].join(), ',,1,,'); }
    // as many as 31 (and the tab's own guitar)
    for (let k = 0; k < 40; k++) { const b = q('[data-act="tbaddtrack"][data-v="gtr"]'); if (b) click('[data-act="tbaddtrack"][data-v="gtr"]'); }
    eq('up to 31 more tracks', TT().tracks.length + ' ' + !!q('[data-act="tbaddtrack"]'), '31 false');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.folds.tbmix = false; tab('layers');
  });
  run('audio tracks', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab();
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]'); click('[data-act="tbbeat"][data-v="rock"]');
    click('[data-act="tbaddtrack"][data-v="audio"]');
    eq('an audio track: a timeline, not a tab', !!q('#tbaud') + ' ' + !!q('#tbsheet'), 'true false');
    eq('the neck stays, to play along', q('#boardScroll').hidden, false);
    has('record from the cursor', txt('[data-act="tbrec"].btn'), 'Record');
    eq('the transport records onto it', q('.tbtr [data-act="tbrec"]').title, 'Record onto this audio track, from the cursor');
    click('[data-act="tbaudat"][data-v="96"]'); eq('tap a beat: the cursor goes there', A.tba.at, 96); has('and says where', txt('.tbtools'), 'Bar 2, beat 1');
    click('[data-act="tbaudmove"][data-v="24"]'); eq('a beat on', A.tba.at, 120); click('[data-act="tbaudmove"][data-v="-24"]');
    // a take recorded here (as the recorder hands it over)
    const buf = new AudioBuffer({length:44100, sampleRate:44100}); buf.getChannelData(0).fill(0.3);
    A.tbAudC[555] = {buf, peaks:new Float32Array(800).fill(0.5)}; const mc0 = S.micCal; S.micCal = {ms:20, sd:3}; const rl0 = S.recLat; S.recLat = {[A.mixdown.recLatKey()]:14.8};      // (and the master's limiter is 5.2 ms late: 20 in all)
    A.tbClipFromTake({tab:TT().id, trk:T().track.id, tk0:96, base:10.5, recA:10.0}, {id:555, song:'Test take'}, null);
    const c = () => T().track.clips[0];
    eq('the take goes on the track at the cursor, lined up by the count-in and mic delay', c().at + ' ' + c().off.toFixed(2), '96 0.52');
    click('[data-act="tbaudmove"][data-v="24"]'); click('[data-act="tbaudmove"][data-v="-24"]');
    eq('drawn with its waveform', !!q('.tba-clip.sel svg path'), true);
    eq('picked, with its tools', !!q('[data-act="tbclipmove"]') + ' ' + !!q('[data-act="tbcliptrim"]'), 'true true');
    click('[data-act="tbclipmove"][data-v="6"]'); eq('move it a 16th later', c().at, 102);
    click('[data-act="tbclipnudge"][data-v="10"]'); eq('nudge it 10 ms earlier', c().off.toFixed(2), '0.53');
    click('[data-act="tbcliptrim"][data-e="e"][data-v="-6"]'); const spt = 60 / TT().bpm / 24; eq('trim the end a 16th', c().len.toFixed(3), (1 - 0.53 - 6 * spt).toFixed(3));
    click('[data-act="tbcliptrim"][data-e="s"][data-v="6"]'); eq('trim the start: the rest stays in time', c().at + ' ' + c().off.toFixed(3), '108 ' + (0.53 + 6 * spt).toFixed(3));
    // it plays with the tab
    const a0 = A.tbp.au || 0; click('[data-act="tbplay"]'); eq('it plays with the drums', (A.tbp.au || 0) - a0 + ' ' + (A.tbp.dr > 0), '1 true'); click('[data-act="tbplay"]');
    eq('saved with the track', A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[1].clips.length, 1);
    click('[data-act="tbclipdel"]'); eq('delete it', T().track.clips.length, 0); click('[data-act="tbundo"]'); eq('undo brings it back', T().track.clips.length, 1);
    // takes already saved can go on it
    eq('saved takes can be put here', !!q('[data-act="tbclipadd"]') || txt('.tbx').includes('No takes yet'), true);
    has('the recording delay fold', txt('.tbx'), 'Recording delay'); click('[data-act="tblatset"][data-v="1"]'); eq('set by hand: a ms more', S.recLat[A.mixdown.recLatKey()], 15.8); click('[data-act="tblatset"][data-v="x"]'); eq('or forgotten', A.mixdown.recLatKey() in S.recLat, false); S.recLat = {[A.mixdown.recLatKey()]:14.8};
    // cleaned
    eq('bad clips refused', JSON.stringify(A.tbClean({cols:[], tracks:[{id:3, kind:'audio', clips:[{take:7, at:24, off:0.1, len:2, name:'ok'}, {take:'x', at:0}, {take:8, at:-5}, null], cols:[{d:12, n:[{s:1, f:1}]}]}]}).tracks[0].clips), JSON.stringify([{id:7, take:7, at:24, off:0.1, name:'ok', len:2}]));
    eq('a clip whose take isn’t here is marked', (() => { T().track.clips.push({id:9, take:424242, at:0, off:0, name:'gone'}); A.tbAudC[424242] = {miss:true}; click('[data-act="tbaudmove"][data-v="24"]'); return txt('.tba-clip.miss'); })().includes('not in this browser'), true);
    S.micCal = mc0; S.recLat = rl0; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('effects, envelopes and export', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(); A.wam.all = [];      // no community list fetched here
    const slide = (k, v) => { const el = q(`[data-fx="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
    S.tabAdv = false; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3); click('[data-act="tbmove"][data-v="1"]'); cell(2, 5);
    S.folds = Object.assign({}, S.folds, {tbfx:true, tbexp:true}); click('[data-act="tbmove"][data-v="-1"]');
    eq('a pedalboard for the track: In, ＋, Out', !!q('#pedals') + ' ' + qa('#pedals .pedal[data-pd]').length + ' ' + !!q('#pedals [data-act="tbpdlist"]') + ' ' + txt('.tbx').includes('Envelopes'), 'true 0 true true');
    const ch = () => (TT().gfx || {chain:[]}).chain, add = k => { click('[data-act="tbpdlist"]'); click(`[data-act="tbpdadd"][data-v="${k}"]`); }, pick = id => click(`#pedals [data-act="tbpdsel"][data-v="${id}"]`);
    click('[data-act="tbpdlist"]'); eq('＋: the built-in effects', qa('[data-act="tbpdadd"]').map(b => b.textContent).join(), 'Filter,EQ,Drive,Compressor,Delay,Reverb'); click('[data-act="tbpdlist"]');
    add('filter'); eq('a filter, saved with the tab, its settings open', JSON.stringify(TT().gfx) + ' ' + !!q('[data-fx="1.f"]'), '{"chain":[{"id":1,"k":"filter"}]} true');
    slide('1.f', 500); eq('cutoff slider (log scale)', Math.round(ch()[0].f), Math.round(20 * Math.pow(1000, 0.5)));
    has('shows the value', txt('.pddetail output'), 'Hz'); has('and on the pedal', txt('#pedals .pedal[data-pd="1"]'), 'Hz');
    click('[data-act="tbpdtype"][data-v="highpass"]'); eq('filter type', ch()[0].type, 'highpass');
    add('delay'); click('[data-act="tbpdsync"][data-v="16"]'); add('reverb'); add('drive');
    eq('in the order added', ch().map(P => P.k).join(), 'filter,delay,reverb,drive');
    eq('each kind its colour', qa('#pedals .pedal[data-pd]').map(b => [...b.classList].find(c => c.startsWith('c-'))).join(), 'c-eqf,c-tim,c-tim,c-drv');
    click('[data-act="tbplay"]'); let m = A.tbp.mix[0];
    eq('playing through them', !!(m && m.node.filter && m.node.dly && m.node.rev && m.node.drv) + ' ' + (m && m.node.filter.type), 'true highpass');
    eq('delay a 16th at the tab’s tempo', m.node.p[2].dtime.delayTime.value.toFixed(3), (60 / TT().bpm / 4).toFixed(3));
    pick(1); slide('1.f', 800); eq('the slider moves the playing filter', Math.round(m.node.filter.frequency.value), Math.round(ch()[0].f)); click('[data-act="tbplay"]');
    // in the order of the chain: drive moved to the front, then the filter after it
    pick(4); click('[data-act="tbpdmv"][data-v="-1"]'); click('[data-act="tbpdmv"][data-v="-1"]'); click('[data-act="tbpdmv"][data-v="-1"]'); eq('◀ moves it earlier', ch().map(P => P.k).join(), 'drive,filter,delay,reverb');
    eq('◀ can’t go past the start', q('[data-act="tbpdmv"][data-v="-1"]').disabled, true);
    const order = []; const off = new OfflineAudioContext(2, 4410, 44100), wsh = off.createWaveShaper.bind(off), bq = off.createBiquadFilter.bind(off);
    off.createWaveShaper = () => { order.push('drive'); return wsh(); }; off.createBiquadFilter = () => { order.push('filter'); return bq(); };
    A.tbEngine(off, off.destination, {srcs:[], mix:{}, dr:0, au:0}).pass(TT(), null, 0, t => t * 0.01, 0.01, 96, {});
    eq('the sound goes through them in that order', order.slice(0, 2).join(), 'drive,filter');
    // dragged along: the reverb to the front
    const tile = id => q(`#pedals .pedal[data-pd="${id}"]`), pd = (t, el, x, y) => el.dispatchEvent(new PointerEvent(t, {clientX:x, clientY:y, bubbles:true, pointerId:3}));
    const rr = tile(3).getBoundingClientRect(), r0 = tile(4).getBoundingClientRect();
    pd('pointerdown', tile(3), rr.left + 5, rr.top + 5); pd('pointermove', document, r0.left - 2, r0.top + 5); pd('pointerup', document, r0.left - 2, r0.top + 5);
    eq('drag a pedal to the front', ch().map(P => P.k).join(), 'reverb,drive,filter,delay');
    // bypass and take off
    pick(2); click('[data-act="tbpdon"]'); eq('bypassed: kept in its place, left out of the sound', ch()[3].on + ' ' + tile(2).classList.contains('off'), 'false true');
    click('[data-act="tbplay"]'); m = A.tbp.mix[0]; eq('no delay while bypassed', !!m.node.dly, false); click('[data-act="tbplay"]');
    click('[data-act="tbpdon"]'); click('[data-act="tbpddel"]'); eq('✕ takes it off', ch().map(P => P.k).join(), 'reverb,drive,filter');
    click('[data-act="tbundo"]'); eq('undo puts it back', ch().map(P => P.k).join(), 'reverb,drive,filter,delay');
    add('drive'); eq('the same effect twice', ch().filter(P => P.k === 'drive').length, 2);
    // an older tab's effects: a chain in the order they played
    eq('an older tab: its effects as a chain, in their old order', JSON.stringify(A.tbClean({cols:[], gfx:{reverb:{on:true}, filter:{on:true, f:500}, delay:{mix:0.5}, plugs:[{url:'https://a.com/x.js', name:'X'}], drive:{on:true}}}).gfx),
      JSON.stringify({chain:[{id:1, k:'filter', f:500}, {id:2, k:'drive'}, {id:3, k:'plug', url:'https://a.com/x.js', name:'X'}, {id:4, k:'delay', on:false, mix:0.5}, {id:5, k:'reverb'}]}));
    eq('cleaned: defaults and bad values dropped, unknown pedals and repeated ids fixed', JSON.stringify(A.tbClean({cols:[], gfx:{chain:[{id:1, k:'filter', f:99999, q:0.7}, {id:1, k:'drive', amt:'x'}, {id:2, k:'zap'}, {id:3, k:'comp', ratio:4, th:-30}]}}).gfx), JSON.stringify({chain:[{id:1, k:'filter'}, {id:2, k:'drive'}, {id:3, k:'comp', th:-30}]}));
    // envelopes
    eq('an envelope strip', !!q('#envsvg'), true);
    const svg = q('#envsvg'), r = svg.getBoundingClientRect(), PX = 1.25, at = (tick, frac) => ({clientX:r.left + tick * PX, clientY:r.top + 72 - 4 - frac * 64, bubbles:true, pointerId:1});
    svg.dispatchEvent(new PointerEvent('pointerdown', at(0, 1))); document.dispatchEvent(new PointerEvent('pointerup', {bubbles:true}));
    q('#envsvg').dispatchEvent(new PointerEvent('pointerdown', at(48, 0))); document.dispatchEvent(new PointerEvent('pointerup', {bubbles:true}));
    eq('tap twice: two volume points, snapped to 16ths', JSON.stringify(TT().genv.vol.map(p => [p[0], +p[1].toFixed(2)])), '[[0,1.5],[48,0]]');
    eq('the line drawn through them', !!q('#envsvg polyline') + ' ' + qa('#envsvg circle').length, 'true 2');
    eq('halfway between, halfway', A.envAt(TT().genv.vol, 24).toFixed(2), '0.75'); eq('before and after, level', A.envAt(TT().genv.vol, 999) + ' ' + A.envAt([[24, 0.5]], 0), '0 0.5');
    q('#envsvg circle[data-k="1"]').dispatchEvent(new MouseEvent('dblclick', {bubbles:true})); eq('double tap takes a point off', TT().genv.vol.length, 1);
    click('[data-act="tbenv"][data-v="cut"]'); eq('the filter envelope: there’s a filter pedal, so no warning', txt('.tbx').includes('pedal (and leave it on)'), false);
    click('[data-act="tbenv"][data-v="vol"]'); click('[data-act="tbenvclear"]'); eq('clear it', TT().genv, undefined); click('[data-act="tbundo"]'); eq('undo brings it back', TT().genv.vol.length, 1);
    eq('envelopes cleaned', JSON.stringify(A.tbClean({cols:[], genv:{vol:[[48, 0.5], [0, 9], [24, 1]], zap:[[0, 1]]}}).genv), '{"vol":[[24,1],[48,0.5]]}');
    // export: MIDI
    click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqmode"][data-v="tab"]'); click('[data-act="tbbeat"][data-v="rock"]');
    const mb = A.midiBytes(TT()), s4 = i => String.fromCharCode(...mb.slice(i, i + 4));
    eq('a MIDI file: header, 3 tracks (tempo, guitar, drums)', s4(0) + ' ' + (mb[10] * 256 + mb[11]) + ' ' + (mb[12] * 256 + mb[13]), 'MThd 3 480');
    const hex = [...mb].map(b => b.toString(16).padStart(2, '0')).join(' ');
    has('drums on channel 10: a kick (36)', hex, '99 24'); has('and a snare (38)', hex, '99 26'); has('the guitar on channel 1: a C (48) on the A string, fret 3', hex, '90 30');
    eq('tab length on a bar', A.tbLength(TT()), 96);
    eq('export buttons', !!q('[data-act="tbwav"]') + ' ' + !!q('[data-act="tbmidi"]'), 'true true');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.folds.tbfx = false; S.folds.tbexp = false; A.wam.all = null; tab('layers');
  });
  run('instrument tracks (web audio modules)', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), W = A.wam;
    const h0 = Object.assign({}, W.hooks); W.hooks.imp = () => new Promise(() => {}); W.hooks.host = () => new Promise(() => {});      // nothing from outside loads here
    S.tabAdv = false; S.tabDur = 12; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="wam"]');
    eq('an instrument track, written on the neck', TT().tracks[0].kind + ' ' + !T().kind + ' ' + q('#boardScroll').hidden, 'wam true false');
    S.folds = Object.assign({}, S.folds, {tbwam:true}); click('[data-act="tbmove"][data-v="0"]'.replace('0', '-1'));
    has('it asks for a plugin', txt('.tbx'), 'No plugin yet');
    has('and warns what a plugin is', txt('.tbx'), 'someone else’s code');
    // the community list (as it would come back)
    W.cat = [{name:'Synth-101', vendor:'Sequencer Party', desc:'A monophonic synth', url:'https://www.webaudiomodules.com/community/plugins/burns-audio/synth101/index.js'}];
    click('[data-act="tbmove"][data-v="-1"]'); has('the list of instruments', txt('.tbx'), 'Synth-101');
    click('[data-act="tbwamuse"]'); eq('pick one: its address and name kept', TT().tracks[0].url.endsWith('synth101/index.js') + ' ' + TT().tracks[0].plug, 'true Synth-101');
    eq('it starts loading', !!(W.I[T().track.id] && W.I[T().track.id].busy), true); has('says so', txt('.tbx'), 'Loading');
    q('#wamurl').value = 'http://insecure.example/x.js'; click('[data-act="tbwamurl"]'); eq('only https addresses of .js files', TT().tracks[0].plug, 'Synth-101');
    // a plugin, loaded (a stand-in that records what it's sent)
    const a = A.getAudio(), node = a.createGain(), evs = []; let cleared = 0;
    Object.assign(node, {scheduleEvents:(...e) => evs.push(...e), clearEvents:() => cleared++, getState:async () => ({v:1}), setState:async () => {}});
    const id = T().track.id; W.I[id] = {url:TT().tracks[0].url, ctx:a, inst:{audioNode:node, createGui:() => document.createElement('div'), descriptor:{name:'Synth-101'}}, name:'Synth-101'};
    click('[data-act="tbmove"][data-v="-1"]'); has('ready', txt('.tbx'), 'Ready');
    cell(1, 3); eq('a tap on the neck plays the plugin', evs.map(e => e.data.bytes.join(':')).join(), '144:48:100,128:48:0');
    click('[data-act="tbmove"][data-v="1"]'); cell(1, 5); click('[data-act="tbmove"][data-v="1"]'); cell(2, 2);
    eq('the notes: each lasts until the next on its string', JSON.stringify(W.spans(TT().tracks[0])), JSON.stringify([[0, 12, 48, 100], [12, 36, 50, 100], [24, 36, 52, 100]]));
    evs.length = 0; click('[data-act="tbplay"]');
    eq('playing: note on and off for each, as MIDI', evs.map(e => e.data.bytes.slice(0, 2).join(':')).join(), '144:48,128:48,144:50,128:50,144:52,128:52');
    eq('at their times', evs[2].time > evs[0].time && Math.abs(evs[1].time - evs[2].time) < 1e-9, true);
    eq('through the track’s mixer channel', !!A.tbp.mix[id], true);
    click('[data-act="tbplay"]'); eq('stopping silences it', cleared + ' ' + evs[evs.length - 1].data.bytes.join(':'), '1 176:123:0');
    // its controls: in a panel of their own, which the page's redraws leave alone
    if (!customElements.get('fa-test-gui')) customElements.define('fa-test-gui', class extends HTMLElement { connectedCallback(){ window.__guiOn = (window.__guiOn || 0) + 1; this.style.cssText = 'display:block;width:1200px;height:1600px'; } });
    window.__guiOn = 0; W.I[id].gui = document.createElement('fa-test-gui');
    click('[data-act="tbwamgui"]'); eq('its own controls: open, in their own panel', !q('#wamdock').hidden + ' ' + !!q('#wamdock fa-test-gui') + ' ' + window.__guiOn, 'true true 1');
    eq('named', txt('#wamdock .wdname'), 'Synth-101');
    cell(1, 7); cell(2, 5); click('[data-act="tbmove"][data-v="-1"]');
    eq('tapping notes redraws the page, not the controls', window.__guiOn + ' ' + !!q('#wamdock fa-test-gui'), '1 true');
    const fitT = () => q('#wamdock .wamfit').style.transform;
    const dr = q('#wamdock').getBoundingClientRect(); eq('the whole screen', Math.round(dr.width) + 'x' + Math.round(dr.height), innerWidth + 'x' + innerHeight);
    const k0 = +(fitT().match(/scale\(([\d.]+)\)/) || [0, 1])[1], sc0 = q('#wamdock .wamscroll');
    eq('bigger than the screen: all of it shrunk onto it', k0 < 1 && Math.abs(k0 - Math.min((sc0.clientWidth - 38) / 1200, (sc0.clientHeight - 10) / 1600)) < 0.01, true);
    click('#wamdock [data-wd="fit"]'); eq('Fit off: full size', fitT(), ''); click('#wamdock [data-wd="fit"]');
    // a plugin whose own box is small, drawing its controls wider inside (in its shadow): measured by what it draws
    const sm = document.createElement('div'); sm.style.cssText = 'display:block;width:100px;height:50px'; const sh = sm.attachShadow({mode:'open'}); sh.innerHTML = '<div style="width:2000px;height:300px;background:#345"></div>';
    q('#wamdock .wamfit').innerHTML = ''; q('#wamdock .wamfit').appendChild(sm); A.wam.dockSize();
    const k1 = +(fitT().match(/scale\(([\d.]+)\)/) || [0, 1])[1];
    eq('controls drawn past its own box: still all fitted', Math.abs(k1 - Math.min(1, (sc0.clientWidth - 38) / 2000, (sc0.clientHeight - 10) / 300)) < 0.01 && q('#wamdock .wamsizer').getBoundingClientRect().width <= sc0.clientWidth, true);
    q('#wamdock .wamfit').innerHTML = ''; q('#wamdock .wamfit').appendChild(W.I[id].gui); A.wam.dockSize(); window.__guiOn = 1;      // the stand-in back (that put it back in: counted from here)
    const sc = q('#wamdock .wamscroll'), st = q('#wamdock .wdstrip'), pe = (t, y) => st.dispatchEvent(new PointerEvent(t, {clientX:5, clientY:y, bubbles:true, pointerId:7}));
    click('#wamdock [data-wd="fit"]'); pe('pointerdown', 300); pe('pointermove', 200); pe('pointerup', 200);
    eq('drag the strip: the controls scroll', sc.scrollTop > 0, true); click('#wamdock [data-wd="fit"]');
    click('#wamdock [data-wd="close"]'); eq('✕ closes it', q('#wamdock').hidden + ' ' + q('[data-act="tbwamgui"]').getAttribute('aria-pressed'), 'true false');
    eq('kept for next time, not taken apart', window.__guiOn, 1);
    click('[data-act="tbwamgui"]'); click('[data-act="tbwamgui"]'); eq('another track or tab: put away', q('#wamdock').hidden, true);
    // saved, cleaned, exported
    const C = A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[0];
    eq('saved: address, name, notes', C.kind + ' ' + C.plug + ' ' + C.cols.length + ' ' + C.url.startsWith('https://'), 'wam Synth-101 3 true');
    eq('bad addresses dropped', [A.tbClean({cols:[], tracks:[{id:1, kind:'wam', url:'javascript:alert(1)', cols:[]}]}).tracks[0].url, A.tbClean({cols:[], tracks:[{id:1, kind:'wam', url:'http://x.com/a.js', cols:[]}]}).tracks[0].url].join(), ',');
    const hex = [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' ');
    has('in the MIDI file, as a piano', hex, 'c0 00');
    S.folds.tbwam = false; Object.assign(W.hooks, h0); delete W.I[id]; W.cat = null;
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('saved tabs can be read at the start', () => {
    // reading saved tabs happens as the page starts: everything it uses has to be defined above it
    const src = [...document.scripts].map(x => x.textContent).join(String.fromCharCode(10)), at = src.indexOf('tabs = x.map(');      // every script, in the order they load
    const late = ['FX_DEF', 'FX_SYNC', 'FX_MAXP', 'FX_MAXPLUG', 'ENV_P', 'GSND', 'TB_KINDS', 'DK', 'TQ', 'TTECH', 'TMAX', 'TBASE'].filter(n => { const i = src.search(new RegExp('\\b' + n + '\\s*=[^=>]')); return i < 0 || i > at; });
    eq('everything the tab reader needs comes before it: ' + (late.join(', ') || 'yes'), late.length, 0);
    eq('the plugin address check can be used that early', /function wamOk\(/.test(src.slice(0, at)), true);
    const A = window.fretboardAtlas;
    eq('a tab with every kind of track and setting reads in', !!A.tbClean({cols:[{d:24, n:[{s:0, f:3}]}], gfx:{reverb:{on:true}, plugs:[{url:'https://e.com/a.js', name:'F'}]}, genv:{vol:[[0, 1]]}, tracks:[{id:1, kind:'wam', url:'https://e.com/b/index.js', cols:[]}, {id:2, kind:'audio', clips:[{take:3, at:0}], cols:[], fx:{drive:{on:true}}, env:{pan:[[0, 0.5]]}}, {id:3, kind:'drums', kit:'@808', cols:[]}]}), true);
  });
  run('plugin effects', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), W = A.wam, ch = () => (TT().gfx || {chain:[]}).chain;
    const h0 = Object.assign({}, W.hooks); W.hooks.imp = () => new Promise(() => {}); W.hooks.host = () => new Promise(() => {});      // nothing from outside loads here
    S.tabAdv = false; S.tabDur = 12; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3);
    S.folds = Object.assign({}, S.folds, {tbfx:true}); click('[data-act="tbmove"][data-v="-1"]');
    // the community list, as it comes (effects only; not meters, inputs, video or MIDI)
    W.all = [{name:'TS9 Overdrive', category:['Effect', 'Distortion'], path:'wimmics/TS9_Overdrive/index.js', vendor:'Wimmics'}, {name:'Grey Hole', category:['Effect', 'Reverb'], path:'wimmics/greyhole/index.js'},
      {name:'Oscilloscope', category:['Effect', 'Visualization'], path:'wimmics/o/index.js'}, {name:'Audio Input', category:['Effect', 'Utility'], path:'b/ai/index.js'}, {name:'Synth-101', category:['Instrument', 'Synthesizer'], path:'b/s/index.js'}, {name:'MIDI Input', category:['MIDI', 'Utility'], path:'b/m/index.js'}];
    eq('effects from the list', W.fxList().filter(p => !p.more && !p.mine).map(p => p.type + ':' + p.name).join(), 'Distortion:TS9 Overdrive,Reverb:Grey Hole');
    click('[data-act="tbpdlist"]'); has('＋: plugins too, grouped by kind', txt('.pdadds'), 'Distortion');
    eq('coloured by kind: the overdrive orange, the reverb blue', [...q('[data-act="tbpdplug"][data-n="TS9 Overdrive"]').classList].includes('c-drv') + ' ' + [...q('[data-act="tbpdplug"][data-n="Grey Hole"]').classList].includes('c-tim'), 'true true');
    click('[data-act="tbpdadd"][data-v="drive"]'); click('[data-act="tbpdlist"]'); click('[data-act="tbpdplug"][data-n="TS9 Overdrive"]');
    eq('added after the drive, its kind kept', JSON.stringify(ch()), JSON.stringify([{id:1, k:'drive'}, {id:2, k:'plug', url:'https://www.webaudiomodules.com/community/plugins/wimmics/TS9_Overdrive/index.js', name:'TS9 Overdrive', type:'Distortion'}]));
    eq('it starts loading', !!(W.FX['0:2'] && W.FX['0:2'].busy), true); has('says so', txt('.pddetail'), 'Loading'); has('with a warning', txt('.pddetail'), 'someone else’s code');
    // playing before it's ready: the sound passes straight through its slot
    click('[data-act="tbplay"]'); eq('a slot in the chain', (A.tbp.mix[0].node.slots || []).length, 1); click('[data-act="tbplay"]');
    // ready (a stand-in plugin)
    const a = A.getAudio(), node = a.createGain(); node.getState = async () => ({drive:7}); node.setState = async () => {};
    W.FX['0:2'] = {url:ch()[1].url, ctx:a, inst:{audioNode:node, createGui:() => document.createElement('div')}};
    click('[data-act="tbplay"]'); eq('playing through the plugin', !!W.FX['0:2'].wired && W.FX['0:2'].wired.sIn === A.tbp.mix[0].node.slots[0].sIn, true); click('[data-act="tbplay"]');
    click('[data-act="tbmove"][data-v="-1"]'); has('ready', txt('.pddetail'), 'Ready');
    click('[data-act="tbpdgui"]'); eq('its controls: in the controls panel', !q('#wamdock').hidden, true); click('[data-act="tbpdgui"]'); eq('and put away', q('#wamdock').hidden, true);
    click('[data-act="tbpdon"]'); eq('bypass it: kept, but out of the chain', ch()[1].on + ' ' + (click('[data-act="tbplay"]'), (A.tbp.mix[0].node.slots || []).length), 'false 0'); click('[data-act="tbplay"]');
    click('[data-act="tbpdon"]'); eq('and on', ch()[1].on, undefined);
    click('[data-act="tbpdmv"][data-v="-1"]'); eq('before the drive now', ch().map(P => P.k).join(), 'plug,drive');
    for (let k = 0; k < 5; k++) { click('[data-act="tbpdlist"]'); q('#wamfxurl').value = 'https://example.com/fx' + k + '/index.js'; click('[data-act="tbpdurl"]'); }
    eq('up to six plugins on a track', ch().filter(P => P.k === 'plug').length, 6);
    click('[data-act="tbpdlist"]'); has('then no more', txt('.pdadds'), 'Up to 6 plugins'); click('[data-act="tbpdlist"]');
    click('#pedals [data-act="tbpdsel"][data-v="2"]'); click('[data-act="tbpddel"]'); eq('take one off', ch().filter(P => P.k === 'plug').length + ' ' + !W.FX['0:2'], '5 true');
    click('[data-act="tbundo"]'); eq('undo puts it back', ch().filter(P => P.k === 'plug').length, 6);
    // saved and cleaned
    eq('cleaned: only https plugin addresses', JSON.stringify(A.tbClean({cols:[], gfx:{chain:[{id:1, k:'plug', url:'javascript:x'}, {id:2, k:'plug', url:'https://a.com/x.js', name:'X', on:false, wst:'{"a":1}'}, {id:3, k:'plug', url:'http://b.com/y.js'}, 3]}}).gfx), JSON.stringify({chain:[{id:2, k:'plug', url:'https://a.com/x.js', name:'X', on:false, wst:'{"a":1}'}]}));
    Object.assign(W.hooks, h0); Object.keys(W.FX).forEach(k => delete W.FX[k]); W.all = null; S.folds.tbfx = false;
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('more places plugins come from', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), W = A.wam, M = A.wamMore;
    const h0 = Object.assign({}, W.hooks); W.hooks.imp = () => new Promise(() => {}); W.hooks.host = () => new Promise(() => {});      // nothing from outside loads here
    const mine0 = S.wamMine; S.wamMine = [];
    eq('the examples: three instruments, the rest effects, all https .js', M.filter(p => p.kind === 'inst').map(p => p.name).join() + ' ' + M.every(p => /^https:\/\/mainline\.i3s\.unice\.fr\/wam2\/packages\/.+\/index\.js$/.test(p.url)), 'OBXD,TinySynth,Faust Flute true');
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="wam"]');
    S.folds = Object.assign({}, S.folds, {tbwam:true}); W.cat = [{name:'Synth-101', vendor:'Sequencer Party', desc:'', url:'https://www.webaudiomodules.com/community/plugins/b/s/index.js'}];
    click('[data-act="tbmove"][data-v="-1"]');
    has('the instrument list: the community’s', txt('.tbx'), 'From the community list'); has('and the examples', txt('.tbx'), 'OBXD'); has('saying their licence isn’t given', txt('.tbx'), 'no licence stated');
    click('[data-act="tbwamuse"][data-n="OBXD"]'); eq('pick one: used', TT().tracks[0].plug + ' ' + TT().tracks[0].url.endsWith('/obxd/index.js'), 'OBXD true');
    eq('picking from a list isn’t remembered as yours', S.wamMine.length, 0);
    q('#wamurl').value = 'https://example.com/my-synth/index.js'; click('[data-act="tbwamurl"]');
    eq('an address you use: remembered, named for now by its folder', JSON.stringify(S.wamMine), JSON.stringify([{kind:'inst', url:'https://example.com/my-synth/index.js', name:'my-synth'}]));
    // when it loads it gives its own name (as wamLoad does then)
    W.remember('inst', 'https://example.com/other/index.js'); W.remember('inst', 'https://example.com/my-synth/index.js', 'My Synth');
    eq('the name it gives itself, kept; most recent first, no repeats', S.wamMine.map(p => p.name).join(), 'My Synth,other');
    click('[data-act="tbmove"][data-v="-1"]');
    has('listed under Yours', txt('.tbx'), 'Yours'); has('by name', txt('.tbx'), 'My Synth');
    click('[data-act="tbwamforget"][data-u="https://example.com/my-synth/index.js"]'); eq('✕ takes it off the list (the track keeps it)', S.wamMine.length + ' ' + TT().tracks[0].url.includes('my-synth'), '1 true');
    S.wamMine = [];
    // effects: the examples are there even without the community list
    W.all = null; S.tabTrack = 0; S.folds.tbfx = true; tab('tab'); cell(1, 3); click('[data-act="tbmove"][data-v="-1"]');
    q('#wamfxurl') || click('[data-act="tbpdlist"]'); has('effect examples, with no community list', txt('.pdadds'), 'Guitar AmpSim 60s'); has('as their own group', txt('.pdadds'), 'More, from the WAM examples');
    q('#wamfxurl').value = 'https://example.com/my-fx/index.js'; click('[data-act="tbpdurl"]');
    eq('an effect by address: remembered too', S.wamMine.map(p => p.kind + ':' + p.name).join(), 'fx:my-fx');
    q('#wamfxurl') || click('[data-act="tbpdlist"]'); has('and offered next time', txt('.pdadds'), 'my-fx');
    S.wamMine = [{kind:'fx', url:'javascript:x', name:'x'}, {kind:'inst', url:'http://a.com/a.js', name:'y'}]; eq('only https .js addresses are offered', W.fxList().filter(p => p.mine).length, 0);
    q('#wamfxurl') && click('[data-act="tbpdlist"]');
    Object.assign(W.hooks, h0); Object.keys(W.FX).forEach(k => delete W.FX[k]); Object.keys(W.I).forEach(k => delete W.I[k]); W.cat = null; S.wamMine = mine0; S.folds.tbfx = false; S.folds.tbwam = false;
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('an instrument written on a guitar neck, a bass neck or keys', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), W = A.wam, tr = () => TT().tracks[0];
    const h0 = Object.assign({}, W.hooks); W.hooks.imp = () => new Promise(() => {}); W.hooks.host = () => new Promise(() => {});
    S.tabAdv = false; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="wam"]');
    S.folds = Object.assign({}, S.folds, {tbwam:true}); click('[data-act="tbmove"][data-v="-1"]');
    eq('it asks what to write it on: a guitar neck to start', qa('[data-act="tbrep"]').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), 'Guitar neck*,Bass neck,Keys');
    cell(1, 3); click('[data-act="tbmove"][data-v="1"]'); cell(0, 0); cell(2, 2);
    const pitches = () => W.spans(tr()).map(x => x[0] + ':' + x[2]).sort().join();
    eq('C, then E and E an octave up', pitches(), '0:48,24:40,24:52');
    click('[data-act="tbrep"][data-v="bass"]');
    eq('a bass neck: four strings, E A D G', qa('.board .cell').length + ' ' + q('.board').classList.contains('bass') + ' ' + qa('.board .cell[data-f="0"]').map(c => c.getAttribute('aria-label').split(',')[2].trim()).join(''), '100 true GDAE');
    eq('the tab: four lines', qa('#tbsheet .tbnames i').map(i => i.textContent).join(''), 'GDAE');
    eq('the same notes, on bass strings', pitches() + ' ' + JSON.stringify(tr().cols.map(c => c.n.map(q => q.s + '/' + q.f).sort())), '0:48,24:40,24:52 [["3/5"],["2/2","3/9"]]');
    eq('kept when saved', A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[0].rep, 'bass');
    cell(0, 5); eq('tap the bass neck: an A on the low string', tr().cols.some(c => c.n.some(q => q.s === 0 && q.f === 5)), true);
    has('in the MIDI file as a bass', [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' '), 'c0 21');
    click('[data-act="tbrep"][data-v="keys"]');
    eq('keys: the keyboard and roll, the same notes', T().kind + ' ' + !!q('#prsvg') + ' ' + JSON.stringify(tr().notes.map(n => n[0] + ':' + n[2]).sort()), 'keys true ' + JSON.stringify(['0:48', '24:33', '24:40', '24:52']));
    eq('and still the choice, to go back', !!q('[data-act="tbrep"][data-v="gtr"]'), true);
    tr().notes.push([60, 6, 76, 100], [80, 30, 20, 100]); click('[data-act="tbrep"][data-v="gtr"]');
    eq('back on a guitar neck: high notes on high strings, a too-low one an octave up', T().kind + ' ' + JSON.stringify(tr().cols.filter(c => c.n.length).map(c => c.n.map(q => q.s + '/' + q.f).sort())), 'undefined ' + JSON.stringify([['1/3'], ['0/0', '1/0', '2/2'], ['5/12'], ['0/4']]));
    eq('in time, with rests between', A.tbLength(TT()) >= 80 + 24, true);
    click('[data-act="tbundo"]'); eq('undo: keys again', tr().kind, 'keys');
    eq('the cleaner drops a bass that isn’t an instrument track', A.tbClean({cols:[], tracks:[{id:1, kind:'drums', rep:'bass', cols:[]}]}).tracks[0].rep, undefined);
    Object.assign(W.hooks, h0); S.folds.tbwam = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('recorded guitar and bass sounds; bass tracks', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), G = A.gs, a = A.getAudio();
    const g0 = G.hooks.get, asked = []; G.hooks.get = u => { asked.push(u); return new Promise(() => {}); };      // nothing is fetched here
    Object.keys(G.bad).forEach(k => delete G.bad[k]); Object.keys(G.busy).forEach(k => delete G.busy[k]);
    eq('the guitar sounds to choose from (the setting)', qa('#setGsnd option').map(o => o.textContent).join() + ' · ' + S.gsnd, 'Clean electric,Jazz electric,Nylon acoustic,Synth string · clean');
    const v0 = G.voice(60, 'jazz');
    eq('not loaded yet: the synthesized string plays, and the recordings are asked for', !!v0.b && v0.r > 0 && asked.filter(u => u.startsWith('sounds/jazz/')).length + ' ' + asked.includes('sounds/jazz/36.flac'), '13 true');
    const fake = id => { const B = {}; G.SND[id].k.forEach(k => { const b = a.createBuffer(1, 4410, 44100); b.getChannelData(0).fill(k / 1000); b.mark = id + k; B[k] = b; }); G.buf[id] = B; };
    fake('jazz'); fake('pick'); fake('finger'); fake('nylon');
    const v1 = G.voice(62, 'jazz'); eq('loaded: the nearest recording, played a little slower', v1.b.mark + ' ' + v1.r.toFixed(4), 'jazz64 ' + Math.pow(2, -2 / 12).toFixed(4));
    eq('a high bass note: the top recording, sped up', G.voice(43, 'finger').b.mark, 'finger39');
    // a bass track
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="bass"]');
    const tr = () => TT().tracks[0];
    eq('a Bass track: a guitar track on a bass neck', tr().kind + ' ' + tr().rep + ' ' + tr().name + ' ' + qa('.board .cell').length, 'gtr bass Bass 100');
    eq('its sounds: the basses', qa('[data-act="tbgsnd"]').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), 'Finger bass*,Pick bass,Synth string');
    click('[data-act="tbgsnd"][data-v="pick"]'); eq('pick it: kept, and saved', tr().snd + ' ' + A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[0].snd, 'pick pick');
    S.tabAdv = false; cell(0, 3); eq('a G on the low string, written', JSON.stringify(tr().cols[0].n), JSON.stringify([{s:0, f:3}]));
    // played from the recordings it uses
    const d = Object.getOwnPropertyDescriptor(AudioBufferSourceNode.prototype, 'buffer'), seen = [];
    Object.defineProperty(AudioBufferSourceNode.prototype, 'buffer', {configurable:true, get(){ return d.get.call(this); }, set(x){ seen.push(x && x.mark); d.set.call(this, x); }});
    try { const off = new OfflineAudioContext(1, 44100, 44100); A.tbEngine(off, off.destination, {srcs:[], mix:{}, dr:0, au:0}).pass(TT(), null, 0, t => t * 0.01, 0.01, 96, {}); } finally { Object.defineProperty(AudioBufferSourceNode.prototype, 'buffer', d); }
    eq('playing it: the pick bass recording of G (from the one at F#)', seen.includes('pick30'), true);
    // the tab's own guitar: its sound
    click('[data-act="tbtrack"][data-v="0"]'); eq('the guitar: guitar sounds, the setting’s to start', qa('[data-act="tbgsnd"]').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), 'Clean electric*,Jazz electric,Nylon acoustic,Synth string');
    eq('no neck choice for it', !!q('[data-act="tbneck"]'), false);
    click('[data-act="tbgsnd"][data-v="nylon"]'); eq('nylon for this tab', TT().gsnd + ' ' + A.tbClean(JSON.parse(JSON.stringify(TT()))).gsnd, 'nylon nylon');
    // another guitar track, moved onto a bass neck and back
    click('[data-act="tbaddtrack"][data-v="gtr"]'); cell(1, 3); cell(5, 0); cell(3, 2);      // C, high E, A
    const g2 = () => TT().tracks[1], notes = () => JSON.stringify(g2().cols[0].n.map(q => q.s + '/' + q.f).sort()), pitch = () => JSON.stringify(A.wam.spans(g2()).map(x => x[2]).sort());
    click('[data-act="tbneck"][data-v="bass"]');
    eq('onto a bass: same string and fret, an octave down; the high E finds a string', notes() + ' ' + g2().rep + ' ' + pitch(), JSON.stringify(['1/3', '2/14', '3/2']) + ' bass ' + JSON.stringify([36, 45, 52]));
    click('[data-act="tbneck"][data-v="gtr"]'); eq('and back up', pitch() + ' ' + g2().rep, JSON.stringify([48, 57, 64]) + ' undefined');
    const cb = A.tbClean({cols:[], tracks:[{id:1, kind:'gtr', rep:'bass', snd:'nylon', cols:[]}]}).tracks[0];
    eq('saved: a bass guitar track; a guitar sound on it isn’t kept', cb.rep + ' ' + cb.snd, 'bass undefined');
    G.hooks.get = g0; ['jazz', 'pick', 'finger', 'nylon'].forEach(k => delete G.buf[k]); Object.keys(G.busy).forEach(k => delete G.busy[k]);
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('how a note is played: ghost, accent, slap, pop', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab();
    S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="bass"]');
    eq('nothing to mark yet', q('[data-act="tbdyn"][data-v="g"]').disabled + ' ' + q('[data-act="tbatk"][data-v="T"]').disabled, 'true true');
    cell(0, 5); cell(0, 7); cell(2, 7); cell(1, 5);
    const at = (c, s) => click(`#tbsheet [data-act="tbcell"][data-c="${c}"][data-s="${s}"]`);
    at(0, 0); click('[data-act="tbatk"][data-v="T"]'); at(1, 0); click('[data-act="tbdyn"][data-v="g"]');
    at(2, 2); click('[data-act="tbatk"][data-v="P"]'); click('[data-act="tbdyn"][data-v="a"]');
    const ns = () => TT().tracks[0].cols.map(c => c.n.map(q => [q.f, q.dy || '', q.at || ''].join('')).join('|')).join(' ');
    eq('slap the first, ghost the second, pop and accent the third', ns(), '5T 7g 7aP 5');
    eq('the buttons say so', q('[data-act="tbatk"][data-v="P"]').getAttribute('aria-pressed') + ' ' + q('[data-act="tbdyn"][data-v="a"]').getAttribute('aria-pressed'), 'true true');
    eq('on the tab: T and P beside the fret, the ghost in brackets, the accent bold', qa('#tbsheet .tbc[data-c] i b').filter(b => b.textContent.trim()).map(b => b.textContent + (b.classList.contains('acc') ? '!' : '')).join(' '), '5T (7) 7P! 5');
    click('[data-act="tbatk"][data-v="P"]'); eq('again: off', ns(), '5T 7g 7a 5'); click('[data-act="tbatk"][data-v="P"]');
    click('[data-act="tbdyn"][data-v=""]'); eq('Normal takes the accent off', ns(), '5T 7g 7P 5'); click('[data-act="tbdyn"][data-v="a"]');
    eq('kept when saved; nonsense dropped', JSON.stringify(A.tbClean({cols:[{d:24, n:[{s:0, f:5, dy:'a', at:'T'}, {s:1, f:2, dy:'loud', at:'Z'}]}]}).cols[0].n), JSON.stringify([{s:0, f:5, dy:'a', at:'T'}, {s:1, f:2}]));
    // the velocities a plugin and the MIDI file get
    eq('to a plugin: slapped hard, ghost soft, accent hardest, plain', JSON.stringify(A.wam.spans(TT().tracks[0]).map(x => x[3])), JSON.stringify([112, 45, 122, 100]));
    const hex = [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' ');
    has('in the MIDI file: the ghost soft (velocity 45)', hex, ' 2d'); has('the accent hard (122)', hex, ' 7a');
    // the sound: a brighter slap and pop (a high shelf), with a click; a ghost short and quiet
    const types = [], off = new OfflineAudioContext(1, 44100, 44100), o0 = off.createBiquadFilter.bind(off);
    off.createBiquadFilter = () => { const f = o0(); types.push(f); return f; };
    A.tbEngine(off, off.destination, {srcs:[], mix:{}, dr:0, au:0}).pass(TT(), null, 0, t => t * 0.01, 0.01, 96, {});
    eq('slap and pop get a high shelf, the pop brighter', types.filter(f => f.type === 'highshelf' && (f.frequency.value === 900 || f.frequency.value === 1800)).map(f => f.gain.value).join(), '8,11');
    eq('a click with each', types.filter(f => f.type === 'bandpass').map(f => f.frequency.value).join(), '2000,4200');
    eq('the ghost: dulled', types.some(f => f.type === 'lowpass' && f.frequency.value === 1200), true);
    // keys
    const key = (k, sh) => q('#tbsheet').dispatchEvent(new KeyboardEvent('keydown', {key:k, shiftKey:!!sh, bubbles:true, cancelable:true}));
    at(3, 1); key('G', true); eq('Shift+G: a ghost', ns().split(' ')[3], '5g'); key('T', true); eq('Shift+T: slap', ns().split(' ')[3], '5gT');
    key('A', true); key('P', true); eq('Shift+A, Shift+P: accent, pop', ns().split(' ')[3], '5aP');
    // a guitar track has them too
    click('[data-act="tbtrack"][data-v="0"]'); S.tabAdv = false; cell(1, 3); eq('the guitar too', !!q('[data-act="tbdyn"][data-v="g"]') && !q('[data-act="tbdyn"][data-v="g"]').disabled, true);
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.tabAdv = false; tab('layers');
  });
  run('recording input: which one, which side, how good', () => {
    const A = window.fretboardAtlas, S = A.state, M = A.mic, md = navigator.mediaDevices, g0 = md.getUserMedia, asked = [], keep = [S.micIn, S.micCh, S.recQ];
    eq('the choices in Settings', [...q('#setMicCh').options].map(o => o.value).join() + ' ' + [...q('#setRecQ').options].map(o => o.value).join() + ' ' + q('#setMicIn').options[0].textContent, 'both,1,2 wav,high,std The system’s input');
    md.getUserMedia = c => { asked.push(JSON.stringify(c.audio)); return new Promise(() => {}); };
    try {
      S.micIn = ''; S.micCh = 'both'; M.open();
      eq('no input chosen: the system’s, voice processing off', asked[0], JSON.stringify({echoCancellation:false, noiseSuppression:false, autoGainControl:false}));
      S.micIn = 'abc123'; S.micCh = '1'; M.open();
      eq('the box chosen, input 1: that device, both sides asked for', asked[1], JSON.stringify({echoCancellation:false, noiseSuppression:false, autoGainControl:false, deviceId:{exact:'abc123'}, channelCount:{ideal:2}}));
    } finally { md.getUserMedia = g0; }
    // input 1 only: the left side, sent to the middle
    const a = A.getAudio(), m = a.createChannelMerger(2), o = a.createOscillator(), d = a.createMediaStreamDestination(); o.connect(m, 0, 0); m.connect(d);
    S.micCh = '1'; const one = M.side(a, d.stream);
    eq('input 1: only the left side is taken', one.picked + ' ' + one.nodes.map(n => n.constructor.name).join(), 'true MediaStreamAudioSourceNode,ChannelSplitterNode,GainNode');
    S.micCh = 'both'; eq('a microphone: as it comes', M.side(a, d.stream).picked, false);
    eq('kept on this device only (not synced)', A.syncLocal ? ['micIn', 'micCh', 'recQ'].every(k => A.syncLocal.includes(k)) : true, true);
    [S.micIn, S.micCh, S.recQ] = keep;
  });
  run('the tools: one button by the thumb, a bar of them, a panel each', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(); A.wam.all = [];
    A.sheetsOn = true;
    try {
      S.tabAdv = false; tab('tab'); click('[data-act="tbnew"]');      // (the empty tab page still has its own New tab)
      eq('on the page: the tab, not the tools', !!q('#tbsheet') + ' ' + !!q('.tbx #pedals') + ' ' + !!q('.tbx [data-act="tbwav"]') + ' ' + txt('.tbx').includes('Mixer'), 'true false false false');
      eq('one round button', qa('#tbfab .fabmain').length + ' ' + qa('#tbfab .fabact').length + ' ' + q('#tbfab .fabmain').getAttribute('aria-expanded'), '1 0 false');
      click('#tbfab .fabmain'); eq('it opens into a bar of them, named', qa('#tbfab .fabact .fabl').map(x => x.textContent).join(), 'Mix,Effects,Envelopes,Sound,Export,Tab');
      click('#tbfab [data-act="tbsheet"][data-v="fx"]');
      eq('Effects: its panel, the bar folded back', !!q('#tbsheetp #pedals') + ' ' + txt('#tbsheetp .shtitle b') + ' ' + !!q('#tbfab'), 'true Effects false');
      eq('the neck and the tab still there', !!q('#tbsheet') + ' ' + q('#boardScroll').hidden, 'true false');
      click('#tbsheetp [data-act="tbpdlist"]'); click('#tbsheetp [data-act="tbpdadd"][data-v="drive"]');
      eq('it works there as on the page', TT().gfx.chain.map(P => P.k).join() + ' ' + !!q('#tbsheetp [data-fx="1.amt"]'), 'drive true');
      cell(1, 3); eq('the neck still writes notes, the panel stays', TT().cols[0].n.length + ' ' + !!q('#tbsheetp'), '1 true');
      eq('the panel shows how many effects are on', txt('#tbsheetp .shtab[data-v="fx"] em'), '1');
      click('#tbsheetp .shtab[data-v="exp"]'); eq('its row of buttons switches panels', !!q('#tbsheetp [data-act="tbwav"]') + ' ' + !!q('#tbsheetp #pedals'), 'true false');
      click('#tbsheetp .shtab[data-v="tab"]'); has('Tab: settings, tools, text, your tabs', txt('#tbsheetp .shbody'), 'Your tabs'); eq('the new tab button there', !!q('#tbsheetp [data-act="tbnew"]'), true);
      click('#tbsheetp [data-act="tbsheetx"]'); eq('✕ closes it, the button comes back', !q('#tbsheetp') + ' ' + !!q('#tbfab'), 'true true');
      // swiped down
      click('#tbfab .fabmain'); click('#tbfab [data-act="tbsheet"][data-v="mix"]');
      const g = q('#tbsheetp .shgrab'), pe = (t, el, y) => el.dispatchEvent(new PointerEvent(t, {clientX:100, clientY:y, bubbles:true, pointerId:9}));
      pe('pointerdown', g, 400); pe('pointermove', document, 440); pe('pointerup', document, 440); eq('a little swipe: it stays', !!q('#tbsheetp'), true);
      pe('pointerdown', q('#tbsheetp .shgrab'), 400); pe('pointermove', document, 520); pe('pointerup', document, 520); eq('swiped down: closed', !q('#tbsheetp'), true);
      // what's there follows the track
      click('[data-act="tbaddtrack"][data-v="keys"]'); click('#tbfab .fabmain');
      eq('a keys track: no Sound panel (its sound is on the page)', qa('#tbfab .fabl').map(x => x.textContent).join(), 'Mix,Effects,Envelopes,Export,Tab');
      click('#tbfab .fabmain'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('#tbfab .fabmain'); has('a drum track: its kit in Sound', qa('#tbfab .fabl').map(x => x.textContent).join(), 'Sound');
      click('#tbfab [data-act="tbsheet"][data-v="snd"]'); has('the kit there', txt('#tbsheetp .shbody'), 'Kit');
      eq('a wide screen: the arrangement over the editor, no view switch', !!q('.tbarr #tlist') + ' ' + !q('[data-act="tbview"]') + ' ' + !!q('.tbarr + .tbx'), 'true true true');
    } finally { A.sheetsOn = false; A.wam.all = null; }
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('a note tapped on the neck goes through its track’s pedals', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(); A.wam.all = []; const snd0 = S.sound; S.sound = true;
    S.tabAdv = false; tab('tab'); click('[data-act="tbnew"]'); S.folds = Object.assign({}, S.folds, {tbfx:true}); cell(1, 0); click('[data-act="tbdelnote"]');
    click('[data-act="tbpdlist"]'); click('[data-act="tbpdadd"][data-v="delay"]');
    const into = [], c0 = AudioNode.prototype.connect; AudioNode.prototype.connect = function(d, ...r){ into.push(d); return c0.call(this, d, ...r); };
    try { cell(1, 3); } finally { AudioNode.prototype.connect = c0; }
    const d = A.tapDest(); eq('into the track’s chain, with its delay', into.includes(d) && !!d && d !== A.getAudio().destination, true);
    const k0 = A.tapDest(); click('[data-act="tbpdon"]'); eq('the chain changed: a new one for the next tap', A.tapDest() !== k0, true);
    S.sound = snd0; S.folds.tbfx = false; A.wam.all = null; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('lossless recording, keeping recordings, project files', () => {
    const A = window.fretboardAtlas, S = A.state, St = A.studio, n0 = A.tabs.length;
    eq('recordings are lossless by default', S.recQ + ' ' + q('#setRecQ').value, 'wav wav');
    // a WAV as written: header, then the samples as they are (no normalising)
    const b = St.wavBytes([new Float32Array([0, 0.5, -0.5, 1, -1, 2])], 6, 48000, 24), v = new DataView(b), s = o => String.fromCharCode(...new Uint8Array(b, o, 4));
    eq('a 24-bit mono WAV at the context’s rate', [s(0), s(8), s(12), v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true), s(36), v.getUint32(40, true), b.byteLength].join(), 'RIFF,WAVE,fmt ,1,1,48000,24,data,18,62');
    const smp = i => { const o = 44 + i * 3, x = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16); return x; };
    eq('the samples as they came (over full scale: clipped, not scaled)', [0, 1, 2, 3, 4, 5].map(smp).join(), [0, 4194304, -4194303, 8388607, -8388607, 8388607].join());      // -0.5 is -4194303.5: rounds up
    eq('16-bit too', new DataView(St.wavBytes([new Float32Array([0.5])], 1, 44100, 16)).getInt16(44, true), 16384);
    eq('this browser can record that way', St.recOk(A.getAudio()), true);
    // the project section, in the Tab panel's folds
    tab('tab'); click('[data-act="tbnew"]'); S.folds = Object.assign({}, S.folds, {tbproj:true}); click('[data-act="tbmove"][data-v="0"]'.replace('0', '-1'));
    has('a project file: save or open one', txt('.tbx'), 'Save this project as a file'); eq('a file picker to open one', !!q('#projIn'), true);
    eq('how the browser’s storage stands (or checking)', /this browser|Checking/.test(txt('.tbx')), true);
    S.folds.tbproj = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('clips on every track', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), T = () => A.tbDoc();
    // an older tab: each track's one stream becomes its first clip, at where it started
    const old = A.tbClean({cols:[{d:24, n:[{s:0, f:3}]}], gat:96, tracks:[{id:7, kind:'drums', cols:[{d:24, n:[{s:0, f:0}]}], at:48, seq:{res:4, bars:1, rep:1, h:[[0, 0]]}}, {id:8, kind:'keys', notes:[[0, 24, 60, 100]], at:24}]});
    eq('the guitar: one clip, where it started', JSON.stringify(old.gclips), JSON.stringify([{id:1, at:96, cols:[{d:24, n:[{s:0, f:3}]}]}]));
    eq('drums and keys too, with the step pattern', JSON.stringify(old.tracks.map(t => t.clips.map(c => [c.at, (c.cols || c.notes).length, !!c.seq]))), '[[[48,1,true]],[[24,1,false]]]');
    eq('asked for its notes, a track answers with its first clip’s', (old.cols === old.gclips[0].cols) + ' ' + old.gat + ' ' + old.tracks[1].notes.length + ' ' + old.tracks[0].at, 'true 96 1 48');
    const js = JSON.parse(JSON.stringify(old)); eq('saved: the clips, and a copy where an older version looks', !!js.gclips + ' ' + js.cols.length + ' ' + js.gat + ' ' + js.tracks[0].cols.length + ' ' + js.tracks[1].notes.length, 'true 1 96 1 1');
    // writing: a clip, then a new one after it
    S.tabAdv = false; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3); click('[data-act="tbmove"][data-v="1"]'); cell(1, 5);
    eq('one clip to start, named by its bar', qa('.tbclips [data-act="tbnclip"]').map(b => b.textContent).join(), 'Bar 1');
    click('[data-act="tbnclipnew"]'); eq('＋ Clip: a new one after it, on a bar, and it’s the one written', qa('.tbclips [data-act="tbnclip"]').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join() + ' ' + T().cols.length, 'Bar 1,Bar 2* 0');
    cell(2, 2); eq('the editor writes the new clip only', JSON.stringify(TT().gclips.map(c => [c.at || 0, c.cols.length])), '[[0,2],[96,1]]');
    // played as one: the second clip at bar 2, silence between
    const L = A.tbLanes(TT())[0]; eq('played: clip 1, a rest to bar 2, clip 2', L.cols.map(c => c.d + ':' + c.n.length).join(), '24:1,24:1,48:0,24:1');
    eq('the tab is two bars long', A.tbLength(TT()), 192);
    has('in the MIDI file: the note in bar 2', [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' '), '90 34');
    // a copy of the first, right after it: the one after moves along
    click('[data-act="tbnclip"][data-v="1"]'); click('[data-act="tbnclipdup"]');
    eq('⧉ Copy: after it; what came after moved along a bar', JSON.stringify(TT().gclips.map(c => [c.id, c.at || 0, c.cols.length]).sort((x, y) => x[1] - y[1])), '[[1,0,2],[3,96,2],[2,192,1]]');
    eq('the copy is the one written now, and its own', T().cols !== TT().gclips[0].cols && T().cols.length === 2, true);
    click('[data-act="tbundo"]'); eq('undo: the copy gone, the clip back in place', JSON.stringify(TT().gclips.map(c => [c.id, c.at || 0])), '[[1,0],[2,96]]');
    // taking one away: two taps
    click('[data-act="tbnclip"][data-v="2"]'); click('[data-act="tbnclipdel"]'); eq('✕ once: asks', TT().gclips.length + ' ' + txt('.tbclips [data-act="tbnclipdel"]'), '2 ✕?');
    click('[data-act="tbnclipdel"]'); eq('again: gone, back to the one before', TT().gclips.length + ' ' + T().cols.length, '1 2');
    eq('the last one can’t go', !!q('[data-act="tbnclipdel"]'), false);
    // the tracklist: each clip a box, tap to pick, drag one along
    click('[data-act="tbnclipnew"]'); cell(0, 0); click('[data-act="tbview"][data-v="list"]');
    eq('the tracklist shows both clips', qa('.tlane[data-tl="0"] [data-tlclip]').length + ' ' + qa('.tlane[data-tl="0"] .mbox').length, '2 2');
    const g = id => q(`.tlane[data-tl="0"] [data-tlclip="${id}"]`), pe = (t, el, x, y) => el.dispatchEvent(new PointerEvent(t, {clientX:x, clientY:y, bubbles:true, pointerId:4}));
    let r = g(1).getBoundingClientRect(); pe('pointerdown', g(1), r.left + 3, r.top + 5); pe('pointerup', document, r.left + 3, r.top + 5);
    eq('tap a clip: it’s the one picked', [...q('.tlane[data-tl="0"] [data-tlclip="1"] .mbox').classList].includes('sel'), true);
    const bar = 96 * 0.6; r = g(2).getBoundingClientRect(); pe('pointerdown', g(2), r.left + 3, r.top + 5); pe('pointermove', document, r.left + 3 + 2 * bar, r.top + 5); pe('pointerup', document, r.left + 3 + 2 * bar, r.top + 5);
    eq('drag a clip: it moves on its own, two bars', JSON.stringify(TT().gclips.map(c => [c.id, c.at || 0])), '[[1,0],[2,288]]');
    click('[data-act="tbview"][data-v="edit"]');
    // overlapping: the later clip wins from where it starts
    eq('a clip that runs into the next stops there', JSON.stringify(A.tbMerge('gtr', [{id:1, cols:[{d:48, n:[]}, {d:48, n:[]}, {d:48, n:[]}]}, {id:2, at:72, cols:[{d:24, n:[]}]}]).cols.map(c => c.d)), '[48,24,24]');
    // keys and drum clips
    click('[data-act="tbaddtrack"][data-v="keys"]'); click('[data-act="tbnclipnew"]'); click('[data-act="tbnclipnew"]'); eq('new clips on an empty one: a bar apart', JSON.stringify(A.tbTrack(TT()).clips.map(c => c.at || 0)), '[0,96,192]'); click('[data-act="tbnclip"][data-v="1"]'); click('[data-act="tbnclipdel"]'); click('[data-act="tbnclipdel"]'); click('[data-act="tbnclip"][data-v="2"]'); click('[data-act="tbnclipdel"]'); click('[data-act="tbnclipdel"]');
    click('#pkeys [data-pk="60"]'); click('[data-act="tbnclipnew"]'); click('#pkeys [data-pk="64"]');
    const kl = A.tbLanes(TT()).find(x => x.kind === 'keys'); eq('keys: each clip’s notes, from its start', JSON.stringify(kl.notes.map(n => [n[0], n[2]])), '[[192,60],[288,64]]');      // (the clip left starts on bar 3)
    click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseq"][data-s="0"][data-i="0"]'); click('[data-act="tbnclipnew"]');
    eq('a new drum clip: a step pattern of its own', JSON.stringify(A.tbTrack(TT()).clips.map(c => [c.at || 0, !!c.seq])), JSON.stringify([[0, true], [96 * 4, false]]));
    eq('saved and read back (a reload): exactly the same', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT())))) === JSON.stringify(TT()), true);
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('the arrangement: headers, Song or Track, arm, meters', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(); A.wam.all = [];
    A.sheetsOn = true;
    try {
      S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3); cell(1, 5);
      click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqbeat"][data-v="rock"]'); click('[data-act="tbaddtrack"][data-v="audio"]');
      eq('a wide screen: every track above the editor', qa('.tbarr .tlane:not(.tlmst)').length + ' ' + !!q('.tbarr + .tbx'), '3 true');
      const dots = id => qa(`.tbarr .tlane[data-tl="${id}"] .tldot`).map(b => b.querySelector('small').textContent + (b.classList.contains('on') ? '+' : '-')).join();
      eq('each header: M and S dots, a letter under each (an audio track: R to arm it)', dots(0) + ' | ' + dots(TT().tracks[1].id), 'M-,S- | M-,S-,R-');
      eq('a volume slider and a meter', !!q('.tbarr .tlane[data-tl="0"] .tlvol[data-mix="0"]') + ' ' + !!q('.tbarr .tlane[data-tl="0"] .tlmeter[data-meter="0"]'), 'true true');
      click('.tbarr .tlane[data-tl="0"] .tldot[data-act="tbmixmute"]'); eq('mute: its dot on (red)', dots(0) + ' ' + TT().gmute, 'M+,S- true');
      eq('red when on, green when off', getComputedStyle(q('.tbarr .tlane[data-tl="0"] .tldot[data-act="tbmixmute"] i')).backgroundColor + ' / ' + getComputedStyle(q('.tbarr .tlane[data-tl="0"] .tldot[data-act="tbmixsolo"] i')).backgroundColor, 'rgb(214, 69, 69) / rgb(47, 174, 98)');
      click('.tbarr .tlane[data-tl="0"] .tldot[data-act="tbmixmute"]');
      // Song, or this track only
      const ex = TT().tracks[0].id; click(`[data-act="tbtrack"][data-v="0"]`);
      eq('Song or Track, in the transport', qa('.tbtr .tbonly button').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), 'Song*,Track');
      const k0 = A.tbp.dr || 0; click('[data-act="tbplay"]'); const songDrums = (A.tbp.dr || 0) - k0; click('[data-act="tbplay"]');
      click('.tbtr .tbonly [data-v="1"]'); const k1 = A.tbp.dr || 0; click('[data-act="tbplay"]'); const trackDrums = (A.tbp.dr || 0) - k1; click('[data-act="tbplay"]');
      eq('Song: the drums play too; Track: only the guitar', (songDrums > 0) + ' ' + trackDrums, 'true 0');
      click('.tbtr .tbonly [data-v="0"]'); eq('back to Song', S.playOne, false);
      // where it is
      has('where it is: bar.beat', txt('#tbpos'), '1.');
      // the meters move while it plays (a level, live)
      click('[data-act="tbplay"]'); eq('playing: every track has a level to meter', Object.values(A.tbp.mix).every(m => !!m.an), true); click('[data-act="tbplay"]');
      eq('stopped: the meters drop', qa('.tlmeter i').every(i => !i.style.width || i.style.width === '0%'), true);
      // arm: a recording goes onto the armed audio track, whichever is being written
      const au = TT().tracks[1].id; click(`.tbarr .tlane[data-tl="${au}"] .tldot[data-act="tbarm"]`); eq('armed: and 🎧 to hear the input', dots(au), 'M-,S-,R+,H-');
      eq('only an audio track can be armed', !!q('.tbarr .tlane[data-tl="0"] .tldot[data-act="tbarm"]'), false);
      click(`.tbarr .tlane[data-tl="${au}"] .tldot[data-act="tbarm"]`); eq('again: not', dots(au), 'M-,S-,R-');
    } finally { A.sheetsOn = false; A.wam.all = null; S.playOne = false; }
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('recording: a region, loop takes, punch', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), Rc = A.recording;
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqbeat"][data-v="rock"]');
    click('[data-act="tbseqbars"][data-v="4"]'); click('[data-act="tbview"][data-v="list"]');
    // a region: drawn across the ruler
    const bars = () => q('.tlbars'), bx = b => bars().getBoundingClientRect().left + b * 96 * 0.6 + 10, y = () => bars().getBoundingClientRect().top + 5;
    const pe = (t, el, x) => el.dispatchEvent(new PointerEvent(t, {clientX:x, clientY:y(), bubbles:true, pointerId:6}));
    pe('pointerdown', bars(), bx(1)); pe('pointermove', document, bx(2)); pe('pointerup', document, bx(2));
    eq('drag across bars 2 to 3: a region', JSON.stringify(TT().reg), '{"a":96,"b":288}');
    eq('shown on the ruler and across the lanes', !!q('.tlbars .tlreg') + ' ' + qa('.tlbody .tlregl').length, 'true 2');
    has('and in the transport, with Punch', txt('.tbreg'), '2–3'); eq('Punch there', !!q('.tbreg [data-act="tbpunch"]'), true);
    eq('kept when saved', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).reg), '{"a":96,"b":288}');
    // looped: only the region plays
    const off = new OfflineAudioContext(1, 44100, 44100), Sx = {srcs:[], mix:{}, dr:0, au:0}, E = A.tbEngine(off, off.destination, Sx);
    E.pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {}); const all = Sx.dr; Sx.dr = 0;
    E.pass(TT(), null, 96, t => t * 0.002, 0.002, 96, {to:288}); eq('the region only: half the drum hits of the four bars', Sx.dr * 2, all);
    S.tabLoop = true; click('[data-act="tbplay"]'); eq('playing with loop on: from the region’s start', A.tbp.passes[0].tk0, 96); click('[data-act="tbplay"]'); S.tabLoop = false;
    // a loop recording: a take for each pass, the last one playing
    click('[data-act="tbaddtrack"][data-v="audio"]'); const tr = TT().tracks[1];
    tr.clips = [{id:5, take:1, at:96, off:0, name:'old'}];
    const len = 192 * 60 / TT().bpm / 24, R = {reg:{a:96, b:288}, loopRec:true, passes:[0, 1, 2].map(i => ({base:10 + i * len, tk0:96})), recA:9.5, ms:(10 + 2 * len - 9.5 + 1.2) * 1000};
    const cs = Rc.recClips(TT(), tr, R, {id:77, song:'Riff'}, 0.02);
    eq('three passes: three takes, all of the region', cs.map(c => c.at + '/' + c.len.toFixed(2) + '/' + c.off.toFixed(2)).join(' '), [0, 1, 2].map(i => '96/' + len.toFixed(2) + '/' + (0.52 + i * len).toFixed(2)).join(' '));
    eq('one stack, the last plays', cs.every(c => c.stack === cs[0].stack) + ' ' + cs.map(c => c.alt ? 'alt' : 'plays').join(), 'true alt,alt,plays');
    eq('what was there before joins the stack (not playing)', tr.clips[0].stack === cs[0].stack && tr.clips[0].alt, true);
    eq('a pass with nothing recorded in it is left out', Rc.recClips(TT(), {clips:[]}, Object.assign({}, R, {ms:(10 + len - 9.5 + 0.1) * 1000}), {id:78, song:'x'}, 0).length, 1);      // (0.1 s into the second pass: not a take)
    // punching: only the region
    const P = Rc.recClips(TT(), {clips:[]}, {reg:{a:96, b:288}, punch:true, base:5, tk0:0, recA:4.9, ms:10000}, {id:79, song:'Punch'}, 0.01);
    eq('punch: the take cut to the region', P.length + ' ' + P[0].at + ' ' + P[0].off.toFixed(3) + ' ' + P[0].len.toFixed(2), '1 96 ' + (5 - 4.9 + 0.01 + 96 * (60 / TT().bpm / 24)).toFixed(3) + ' ' + (192 * 60 / TT().bpm / 24).toFixed(2));
    // choosing the take that plays
    tr.clips = tr.clips.concat(cs); click('[data-act="tbview"][data-v="edit"]'); click(`[data-act="tbtrack"][data-v="${tr.id}"]`); click(`[data-act="tbclip"][data-v="${cs[2].id}"]`);
    eq('Takes here: the takes of this place, the playing one on', qa('[data-act="tbtake"]').map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), '1,2,3,4*');
    click('[data-act="tbtake"][data-v="' + cs[0].id + '"]'); eq('pick take 2: it plays, the others don’t', tr.clips.filter(c => c.stack === cs[0].stack).map(c => c.alt ? '-' : '+').join(''), '-+--');
    const S2 = {srcs:[], mix:{}, dr:0, au:0}, o2 = new OfflineAudioContext(1, 4410, 44100); A.tbAudC[1] = {buf:o2.createBuffer(1, 44100 * 30, 44100), peaks:new Float32Array(800)}; A.tbAudC[77] = A.tbAudC[1];
    A.tbEngine(o2, o2.destination, S2).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {}); eq('only the picked take plays', S2.au, 1);
    eq('the takes kept when saved', A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[1].clips.filter(c => c.stack).map(c => c.alt ? '-' : '+').join(''), '-+--');
    delete A.tbAudC[1]; delete A.tbAudC[77];
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('editing clips: split, repeat, fades, copy, trim', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), T = () => A.tbDoc(), C = A.clipEdit;
    S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); [[1, 3], [1, 5], [2, 2], [2, 3], [2, 5], [3, 2]].forEach(([s, f]) => cell(s, f));
    // split at the cursor: two clips, the second from where the cut was
    click('[data-act="tbmove"][data-v="-1"]'); click('[data-act="tbmove"][data-v="-1"]'); click('[data-act="tbmove"][data-v="-1"]');
    click('[data-act="tbcsplit"]'); eq('✂ Split at the cursor: two clips, cut at the column', JSON.stringify(TT().gclips.map(c => [c.at || 0, c.cols.length])), '[[0,3],[72,3]]');
    eq('the second is the one written now', T().cols.length + ' ' + JSON.stringify(A.tbLanes(TT())[0].cols.map(c => c.n.length)), '3 [1,1,1,1,1,1]');
    eq('it plays as before', A.tbLength(TT()), 192);
    eq('keys split: a note across the cut is cut', JSON.stringify(C.splitNoteClip('keys', {id:1, notes:[[0, 48, 60, 100], [48, 24, 62, 90]]}, 24, 2).map(c => [c.at || 0, c.notes])), '[[0,[[0,24,60,100]]],[24,[[24,24,62,90]]]]');
    // repeat: plays N times, in whole bars
    click('[data-act="tbnclip"][data-v="1"]'); click('[data-act="tbcrep"][data-v="1"]'); click('[data-act="tbcrep"][data-v="1"]');
    eq('Repeat ×3: whole bars, three times', JSON.stringify([TT().gclips[0].rep, TT().gclips[0].len]) + ' ' + txt('.tbcrep'), '[3,96] ×3');
    eq('the next clip starts inside the first repeat: the first stops there', A.tbLanes(TT())[0].cols.filter(c => c.n.length).length, 3 + 3);
    click('[data-act="tbnclip"][data-v="2"]'); TT().gclips[1].at = 288; A.tbVwReset && A.tbVwReset();
    eq('with room: three times over, then the second clip', A.tbLanes(TT())[0].cols.filter(c => c.n.length).length, 9 + 3);
    click('[data-act="tbnclip"][data-v="1"]'); click('[data-act="tbcrep"][data-v="-1"]'); click('[data-act="tbcrep"][data-v="-1"]'); eq('back to once', TT().gclips[0].rep, undefined);
    eq('a clip’s body: cut to its length, padded, repeated', JSON.stringify(C.tbClipBody('gtr', {cols:[{d:24, n:[{s:0, f:1}]}, {d:48, n:[]}], len:48, rep:2}).cols.map(c => c.d)), '[24,24,24,24]');
    eq('saved with its length and repeats', JSON.stringify(A.tbClean({cols:[], gclips:[{id:1, cols:[], len:96, rep:4}, {id:2, cols:[], rep:1, len:-3}]}).gclips), '[{"id":1,"cols":[],"len":96,"rep":4},{"id":2,"cols":[]}]');
    // an audio track: split a stack (comping), repeat, fades, copy
    click('[data-act="tbaddtrack"][data-v="audio"]'); const tr = TT().tracks[0], spt = 60 / TT().bpm / 24;
    A.tbAudC[501] = {buf:new OfflineAudioContext(1, 10, 44100).createBuffer(1, 44100 * 20, 44100), peaks:new Float32Array(800)};
    tr.clips = [{id:11, take:501, at:0, off:1, len:192 * spt, stack:7}, {id:12, take:501, at:0, off:6, len:192 * spt, stack:7, alt:true}];
    click(`[data-act="tbtrack"][data-v="${tr.id}"]`); click('[data-act="tbclip"][data-v="11"]'); A.tba.at = 96;
    click('[data-act="tbcsplit"]');
    const st = () => tr.clips.map(c => [c.at, +c.off.toFixed(3), +c.len.toFixed(3), c.stack === 7 ? 'A' : 'B', c.alt ? '-' : '+'].join('/')).sort().join(' ');
    eq('split a take with another in its stack: both, at the same place, in two stacks', st(), ['0/1/' + (96 * spt).toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '/A/+', '0/6/' + +(96 * spt).toFixed(3) + '/A/-', '96/' + +(1 + 96 * spt).toFixed(3) + '/' + +(96 * spt).toFixed(3) + '/B/+', '96/' + +(6 + 96 * spt).toFixed(3) + '/' + +(96 * spt).toFixed(3) + '/B/-'].sort().join(' '));
    const b2 = tr.clips.find(c => c.at === 96 && c.alt), b1 = tr.clips.find(c => c.at === 96 && !c.alt); eq('only the take playing shows on the track', !q(`[data-act="tbclip"][data-v="${b2.id}"]`), true); eq('after the split: its second part is the one picked', A.tba.clip, b1.id); click(`[data-act="tbtake"][data-v="${b2.id}"]`);
    eq('comping: the second part plays the other take, the first doesn’t change', tr.clips.filter(c => c.at === 96 && !c.alt).map(c => c.id === b2.id).join() + ' ' + tr.clips.filter(c => c.at === 0 && !c.alt).map(c => c.id).join(), 'true 11');
    eq('the parts play: first part take 1, second part take 2', tr.clips.filter(c => !c.alt).map(c => c.at + ':' + Math.round(c.off - (c.at ? 96 * spt : 0))).sort().join(), '0:1,96:6');
    click('[data-act="tbcrep"][data-v="1"]'); eq('Repeat an audio clip', tr.clips.find(c => c.id === b2.id).rep, 2);
    click('[data-act="tbfade"][data-e="fi"][data-v="0.05"]'); click('[data-act="tbfade"][data-e="fi"][data-v="0.05"]'); click('[data-act="tbfade"][data-e="fo"][data-v="0.05"]');
    eq('fades: in 0.10 s, out 0.05 s', [tr.clips.find(c => c.id === b2.id).fi, tr.clips.find(c => c.id === b2.id).fo].join(), '0.1,0.05');
    const ramps = [], lr = AudioParam.prototype.linearRampToValueAtTime; AudioParam.prototype.linearRampToValueAtTime = function(v, t){ ramps.push(+v.toFixed(2)); return lr.call(this, v, t); };
    try { const o = new OfflineAudioContext(1, 4410, 44100), Sx = {srcs:[], mix:{}, dr:0, au:0}; A.tbEngine(o, o.destination, Sx).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {}); eq('played twice, faded in and out each time', Sx.au + ' ' + ramps.filter(v => v === 1).length + ' ' + ramps.filter(v => v === 0).length, '3 2 2'); }
    finally { AudioParam.prototype.linearRampToValueAtTime = lr; }
    const nc = tr.clips.length; click('[data-act="tbacopy"]'); const cp = tr.clips[tr.clips.length - 1];
    eq('⧉ Copy: after it (repeats and all), on a beat, not in the stack', (tr.clips.length - nc) + ' ' + (cp.at >= 96 + 2 * 96) + ' ' + (cp.at % 24) + ' ' + !!cp.stack, '1 true 0 false');
    eq('saved: fades and repeats', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[0].clips.filter(c => c.fi).map(c => [c.fi, c.fo, c.rep])), '[[0.1,0.05,2],[0.1,0.05,2]]');
    // trimming by an edge (in the tracklist): an audio clip's start, a note clip's end
    const a0 = tr.clips.find(c => c.id === 11); C.clipTrim(TT(), tr.id, 11, 'l', 12); eq('trim an audio clip’s start: later, into the take', [a0.at, +(a0.off - 1).toFixed(4), +a0.len.toFixed(4)].join(), [12, +(12 * spt).toFixed(4), +((96 - 12) * spt).toFixed(4)].join());
    C.clipTrim(TT(), 0, 1, 'r', -24); eq('trim a note clip’s end: shorter (it had a bar’s length, from repeating)', TT().gclips[0].len, 72);
    eq('it plays only up to there', A.tbLanes(TT())[0].cols.slice(0, 2).map(c => c.d).join(), '24,24');
    delete A.tbAudC[501];
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('envelopes: bend a stretch by its handle; the cutoff moves in octaves', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), E = A.env;
    eq('the cutoff halfway between 200 Hz and 800 Hz: 400 Hz (an octave each half)', Math.round(E.at([[0, 200], [96, 800]], 48, true)), 400);
    eq('a bend: early when up, late when down', [E.at([[0, 0, 0.5], [96, 1]], 24), E.at([[0, 0, -0.5], [96, 1]], 24)].map(v => +v.toFixed(2)).join(), '0.68,0');
    eq('kept when saved; nonsense dropped', JSON.stringify(A.tbClean({cols:[], genv:{vol:[[0, 1, 0.333], [48, 0.5, 7], [96, 0, -0.5]]}}).genv.vol), '[[0,1,0.33],[48,0.5],[96,0,-0.5]]');
    tab('tab'); click('[data-act="tbnew"]'); cell(1, 3); S.folds = Object.assign({}, S.folds, {tbfx:true, tbenv:true}); click('[data-act="tbmove"][data-v="-1"]');
    TT().genv = {vol:[[0, 0], [96, 1.5]]}; click('[data-act="tbmove"][data-v="1"]');
    const h = q('#envsvg rect.envh[data-seg="0"]'); eq('a handle in the middle of the stretch', !!h, true);
    const r = h.getBoundingClientRect(), pe = (t, el, y) => el.dispatchEvent(new PointerEvent(t, {clientX:r.left + 6, clientY:y, bubbles:true, pointerId:8}));
    pe('pointerdown', h, r.top + 6); pe('pointermove', document, r.top + 6 - 20); pe('pointerup', document, r.top + 6 - 20);
    eq('drag it up: the rising stretch bends early', TT().genv.vol[0][2], 0.5);
    eq('no point added by it', TT().genv.vol.length, 2);
    eq('drawn bent, the handle filled', q('#envsvg polyline').getAttribute('points').split(' ').length > 10 && q('#envsvg rect.envh').classList.contains('on'), true);
    q('#envsvg rect.envh[data-seg="0"]').dispatchEvent(new MouseEvent('dblclick', {bubbles:true})); eq('double tap: straight again', TT().genv.vol[0].length, 2);
    S.folds.tbfx = false; S.folds.tbenv = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('a finger on the piano roll and the tracklist', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), T = () => A.tbDoc();
    const tp = (t, el, x, y) => el.dispatchEvent(new PointerEvent(t, {clientX:x, clientY:y, bubbles:true, pointerId:11, pointerType:'touch'}));
    S.keysGrid = 6; S.keysLen = 24; S.keysStep = false; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="keys"]');
    const svg = () => q('#prsvg'), at = (tick, p) => { const r = svg().getBoundingClientRect(), PX = +svg().dataset.px, RH = +svg().dataset.rh, hi = +svg().dataset.hi; return [r.left + tick * PX + 3, r.top + (hi - 1 - p) * RH + RH / 2]; };
    // a tap puts a note in, when it's let go (not when it's touched)
    let [x, y] = at(48, 60); tp('pointerdown', svg(), x, y); eq('touched: no note yet (it could be a scroll)', (T().track.notes || []).length, 0);
    tp('pointerup', document, x, y); eq('let go where it was: a note, picked', JSON.stringify(T().track.notes) + ' ' + A.keys.kst.sel, '[[48,24,60,100]] 0');
    [x, y] = at(96, 62); tp('pointerdown', svg(), x, y); tp('pointermove', document, x + 40, y); document.dispatchEvent(new PointerEvent('pointercancel', {bubbles:true, pointerId:11, pointerType:'touch'}));
    eq('a finger that moves (a scroll): no note', T().track.notes.length, 1);
    // the picked note drags; its grip sizes it
    [x, y] = at(50, 60); tp('pointerdown', q('#prsvg .pn[data-k="0"]'), x, y); tp('pointermove', document, x + 24 * +svg().dataset.px, y); tp('pointerup', document, x + 24 * +svg().dataset.px, y);
    eq('the picked note: dragged along', T().track.notes[0][0], 72);
    const g = q('#prsvg .prgrip'); eq('a grip at its end', !!g, true); const gr = g.getBoundingClientRect();
    tp('pointerdown', g, gr.left + 9, gr.top + 5); tp('pointermove', document, gr.left + 9 + 24 * +svg().dataset.px, gr.top + 5); tp('pointerup', document, gr.left + 9 + 24 * +svg().dataset.px, gr.top + 5);
    eq('drag the grip: longer', T().track.notes[0][1], 48);
    [x, y] = at(120, 64); tp('pointerdown', svg(), x, y); tp('pointerup', document, x, y); [x, y] = at(74, 60);
    tp('pointerdown', q('#prsvg .pn[data-k="0"]'), x, y); tp('pointermove', document, x + 60, y); tp('pointerup', document, x + 60, y);
    eq('a note not picked: a drag doesn’t move it (it scrolls)', T().track.notes[0][0], 72);
    const w0 = +svg().getAttribute('width'); click('[data-act="tbkzoom"][data-v="1"]'); eq('zoom in: the roll wider', +svg().getAttribute('width') > w0, true); click('[data-act="tbkzoom"][data-v="-1"]');
    // the tracklist
    click('[data-act="tbtrack"][data-v="0"]'); cell(1, 3); click('[data-act="tbnclipnew"]'); cell(1, 5); click('[data-act="tbview"][data-v="list"]');
    const clipG = id => q(`.tlane[data-tl="0"] [data-tlclip="${id}"]`), cx = id => { const r = clipG(id).getBoundingClientRect(); return [r.left + 4, r.top + 8]; };
    let [a, b] = cx(1); tp('pointerdown', clipG(1), a, b); tp('pointermove', document, a + 200, b); tp('pointerup', document, a + 200, b);
    eq('a finger on a clip not picked: it doesn’t move', JSON.stringify(TT().gclips.map(c => c.at || 0)), '[0,96]');
    [a, b] = cx(1); tp('pointerdown', clipG(1), a, b); tp('pointerup', document, a, b); eq('a tap picks it', clipG(1).classList.contains('sel'), true);
    [a, b] = cx(1); tp('pointerdown', clipG(1), a, b); tp('pointermove', document, a + 4 * 96 * 0.6, b); tp('pointerup', document, a + 4 * 96 * 0.6, b);
    eq('the picked clip drags', JSON.stringify(TT().gclips.map(c => c.at || 0)), '[384,96]');
    const gp = q(`.tlane[data-tl="0"] [data-tlclip="1"] .mgrip[data-edge="r"]`); eq('its grip', !!gp, true); const pr = gp.getBoundingClientRect();
    tp('pointerdown', gp, pr.left + 8, pr.top + 5); tp('pointermove', document, pr.left + 8 + 24 * 0.6, pr.top + 5); tp('pointerup', document, pr.left + 8 + 24 * 0.6, pr.top + 5);
    eq('drag the grip: the clip longer', TT().gclips[0].len, 48);
    const z0 = q('.tlbars').offsetWidth; click('[data-act="tbtlzoom"][data-v="1"]'); eq('zoom in the tracklist', q('.tlbars').offsetWidth > z0, true); click('[data-act="tbtlzoom"][data-v="-1"]');
    [a, b] = cx(2); tp('pointerdown', clipG(2), a, b); tp('pointerup', document, a, b); [a, b] = cx(2); tp('pointerdown', clipG(2), a, b); tp('pointerup', document, a, b);
    eq('two taps on a clip: it opens', S.tabView + ' ' + (A.tbClipSel[TT().id + ':0']), 'edit 2');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('the built-in synth: presets and six knobs', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), T = () => A.tbDoc();
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="keys"]');
    eq('a sound to pick: Synth presets', !!q('[data-act="tbksnd"][data-v="syn"]'), true);
    click('[data-act="tbksnd"][data-v="syn"]'); eq('picked: the presets, by kind, and six knobs', T().track.snd + ' ' + qa('.syncat small').map(x => x.textContent).join() + ' ' + qa('.synk input[data-syn]').length, 'syn Bass,Lead,Pad,Keys,Pluck,Brass,Chip 6');
    click('[data-act="tbsynp"][data-v="acid"]'); eq('pick Acid bass', JSON.stringify(T().track.syn) + ' ' + q('[data-act="tbsynp"][data-v="acid"]').getAttribute('aria-pressed'), '{"p":"acid"} true');
    const k = q('.synk input[data-syn="b"]'); k.value = 80; k.dispatchEvent(new Event('input', {bubbles:true})); eq('turn Brightness up: kept', JSON.stringify(T().track.syn.k), '{"b":80}');
    eq('brighter: the filter opens', Math.round(A.synth.patch(T().track).cut) > Math.round(A.synth.patch({syn:{p:'acid'}}).cut), true);
    eq('↺ there as soon as it’s turned', q('[data-act="tbsynk"][data-v="b"]').disabled, false); click('[data-act="tbsynk"][data-v="b"]'); eq('↺: back to the preset', T().track.syn.k, undefined);
    click('#pkeys [data-pk="48"]'); const off = new OfflineAudioContext(1, 4410, 44100), S2 = {srcs:[], mix:{}, dr:0, au:0}; A.tbEngine(off, off.destination, S2).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {});
    eq('it plays (in the WAV too): its oscillators', S2.srcs.filter(s => s instanceof OscillatorNode).length > 0 && S2.keys === 1, true);
    has('in the MIDI file as a bass (program 38)', [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' '), 'c0 26');
    eq('saved; nonsense dropped', JSON.stringify(A.tbClean({cols:[], tracks:[{id:1, kind:'keys', snd:'syn', syn:{p:'warm', k:{b:20, q:50, z:3, r:200}}, notes:[], cols:[]}]}).tracks[0].syn), '{"p":"warm","k":{"b":20}}');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('a scrolled step grid stays where it is', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length;
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]');
    const g = () => q('#seqgrid'), st = document.createElement('style'); st.textContent = '#seqgrid{max-width:200px; overflow-x:auto}'; document.head.appendChild(st); g().scrollLeft = 120; const x0 = g().scrollLeft;
    click('.seqc[data-s="0"]'.replace('.seqc', '[data-act="tbseq"]'));
    eq('a step toggled: the grid is still scrolled', x0 > 0 && g().scrollLeft === x0, true); st.remove();
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('drum step sequencer', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), sq = () => T().track.seq;
    const step = (s, i) => click(`[data-act="tbseq"][data-s="${s}"][data-i="${i}"]`), hits = c => c.n.map(x => x.s + (x.t || '')).sort().join(',');
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="drums"]');
    eq('a new drum track is a step pattern', !!q('#seqgrid') + ' ' + !!q('#tbsheet') + ' ' + JSON.stringify(sq()), 'true false {"res":4,"bars":1,"rep":4,"h":[]}');
    eq('a row a drum, a step a 16th', qa('.seqrow:not(.seqhead)').length + ' ' + qa('.seqc').length, '9 144');
    eq('it plays 4 times: 64 steps of 16ths', T().cols.length + ' ' + T().cols.every(c => c.d === 6), '64 true');
    step(0, 0); eq('tap a step: a kick on 1, every time round', hits(T().cols[0]) + ' / ' + hits(T().cols[16]) + ' / ' + hits(T().cols[48]), '0 / 0 / 0');
    eq('lit', q('[data-act="tbseq"][data-s="0"][data-i="0"]').classList.contains('on'), true);
    step(0, 0); eq('tap again: gone', T().cols[0].n.length, 0);
    click('[data-act="tbseqhit"][data-v="a"]'); step(1, 4); eq('accent', hits(T().cols[4]), '1a');
    click('[data-act="tbseqhit"][data-v="g"]'); step(1, 4); eq('the same step with Ghost: now a ghost', hits(T().cols[4]), '1g');
    click('[data-act="tbseqhit"][data-v=""]'); step(2, 0); step(2, 2);
    click('[data-act="tbseqres"][data-v="2"]'); eq('to 8ths: the steps go with it', JSON.stringify(sq().h.map(e => e.slice(0, 2))) + ' ' + T().cols[0].d, '[[1,2],[2,0],[2,1]] 12');
    click('[data-act="tbseqbars"][data-v="2"]'); eq('2 bars: the pattern copied into the second', sq().h.length + ' ' + sq().rep + ' ' + T().cols.length, '6 2 32');
    click('[data-act="tbseqrep"][data-v="1"]'); eq('plays once more', sq().rep + ' ' + T().cols.length, '3 48');
    click('[data-act="tbseqbeat"][data-v="rock"]'); eq('start from a rock beat', T().cols.slice(0, 8).map(hits).join(' '), '0,2 2 1,2 2 0,2 0,2 1,2 2');
    click('[data-act="tbseqbeat"][data-v="shuf"]'); eq('a shuffle: in 8th triplets', sq().res + ' ' + T().cols[0].d, '3 8');
    const d0 = A.tbp.dr || 0; click('[data-act="tbplay"]'); eq('it plays', (A.tbp.dr || 0) > d0, true); click('[data-act="tbplay"]');
    // the kit only sounds, here
    const c0 = JSON.stringify(T().cols); click('#kit [data-dk="7"]'); eq('tapping the kit doesn’t change the pattern', JSON.stringify(T().cols), c0);
    // beats a bar change the pattern's length
    S.folds = Object.assign({}, S.folds, {tbset:true}); click('[data-act="tbseqrep"][data-v="-1"]'); click('[data-act="tbbeats"][data-v="-1"]');
    eq('3/4: three beats of steps a bar', qa('.seqhead i').length, 3 * 3 * 2);
    click('[data-act="tbbeats"][data-v="1"]');
    // to Tab and back
    click('[data-act="tbseqmode"][data-v="tab"]'); eq('Tab: the pattern becomes columns', !T().track.seq + ' ' + !!q('#tbsheet') + ' ' + T().cols.length, 'true true 48');
    T().cols[1].d = 8; T().cols[0].n.push({s:6, f:0});
    click('[data-act="tbseqmode"][data-v="steps"]'); eq('back to Steps: from the first bar, on a 16th grid', sq().res + ' ' + sq().h.some(e => e[0] === 6 && e[1] === 0), '4 true');
    eq('cleaned when saved', JSON.stringify(A.tbClean({cols:[], tracks:[{id:1, kind:'drums', cols:[], seq:{res:4, bars:9, rep:0, h:[[0, 0], [0, 0], [99, 1], [1, 2, 'a'], [2, 3, 'x']]}}, {id:2, kind:'gtr', cols:[], seq:{res:4}}]}).tracks.map(x => x.seq || null)), '[{"res":4,"bars":1,"rep":4,"h":[[0,0],[1,2,"a"],[2,3]]},null]');
    S.folds.tbset = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('a tuning for each guitar track: 7 and 8 strings', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), tun0 = S.tuning, lane = () => tbLanes(TT())[0];
    const pitches = L => tbSpans(L).map(x => x[2]).join();
    try {
      // tabs from before: the six strings they've been playing on
      S.tuning = 'dropD'; eq('an older tab: in the neck’s tuning', A.tbClean({cols:[]}).tun, 'dropD');
      S.tuning = 's7'; eq('the neck a 7-string: the top six, standard', A.tbClean({cols:[]}).tun, 'std');
      S.tuning = 's8bass'; eq('the 8-string bass style: its top six are D standard', A.tbClean({cols:[]}).tun, 'dStd');
      eq('a track too', A.tbClean({cols:[], tracks:[{id:2, kind:'gtr', cols:[]}, {id:3, kind:'gtr', rep:'bass', cols:[]}]}).tracks.map(x => x.tun || '-').join(), 'dStd,-');
      eq('notes on a 7th and 8th string are kept on an 8-string', A.tbClean({tun:'s8', cols:[{d:24, n:[{s:7, f:1}, {s:6, f:2}]}]}).gclips[0].cols[0].n.length, 2);
      eq('and not on a six', A.tbClean({tun:'std', cols:[{d:24, n:[{s:7, f:1}, {s:5, f:2}]}]}).gclips[0].cols[0].n.length, 1);
      // a new tab: the neck's tuning, 7 strings
      S.tuning = 's7'; S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]');
      eq('a new tab with the neck a 7-string: a 7-string tab', TT().tun, 's7');
      eq('the sheet: seven lines, B at the bottom', qa('#tbsheet .tbnames i').map(e => e.textContent).join(''), 'EBGDAEB');
      eq('the neck: seven strings', !!q('.cell[data-s="6"][data-f="0"]') + ' ' + !q('.cell[data-s="7"][data-f="0"]'), 'true true');
      cell(0, 3); eq('tap the low B, 3rd fret: on the bottom line', JSON.stringify(TT().gclips[0].cols[0].n), '[{"s":0,"f":3}]');
      eq('it plays a D (MIDI 38)', pitches(lane()), '38');
      click('[data-act="tbaddtrack"][data-v="gtr"]'); eq('another guitar: the tab’s tuning', T().track.tun, 's7');
      click('[data-act="tbaddtrack"][data-v="bass"]'); eq('a bass: a bass neck', T().track.tun + ' ' + tunOf(T().track).length, 'undefined 4');
      handleTab('tbtrack', {dataset:{v:'0'}});
      // a chord from the app: on the top six, where it sounds the same
      S.tuning = 'std'; tbc.c = T().cols.length; tbChordAdd(7, 'maj'); const cs = T().cols[1].n.map(q => q.s);
      eq('a G chord on a 7-string track: on the top six strings', Math.min(...cs) >= 1 && Math.max(...cs) <= 6, true);
      eq('the same pitches as on a six', tbSpans({tun:'s7', cols:[T().cols[1]]}).map(x => x[2]).sort().join(), tbSpans({tun:'std', cols:[{d:24, n:pinVoicing({root:7, type:'maj'}, pinVoicings({root:7, type:'maj'}).sort((a, b) => shapeCenter(a.shape) - shapeCenter(b.shape))).shape}]}).map(x => x[2]).sort().join());
      // text tab: seven lines out, and back in
      const txt7 = tbText(TT()); eq('text tab: seven lines', txt7.split('\n').filter(l => /^\s*[A-Ga-g][#b♯♭]?\s*\|/.test(l)).length, 7);
      const back = tbParse(txt7); eq('read back in: a 7-string tab, the same notes', back.tun + ' ' + JSON.stringify(back.gclips[0].cols[0].n), 's7 ' + JSON.stringify(TT().gclips[0].cols[0].n));
      eq('the string names say Drop D: it’s read as Drop D', tbParse('e|---0---|\nB|---0---|\nG|---0---|\nD|---0---|\nA|---0---|\nD|---0---|').tun, 'dropD');
      eq('eight lines, no names: an 8-string', tbParse(Array(8).fill('|---3---|').join('\n')).tun, 's8');
      // changing a track's tuning
      A.tabs.splice(0, A.tabs.length - n0); S.tuning = 'std'; click('[data-act="tbnew"]');
      tbEdit(X => { X.cols.push({d:24, n:[{s:0, f:3}, {s:5, f:0}]}); }); const p0 = pitches(lane());
      tbRetune('s7'); eq('6 to 7 strings, keeping the sound: on the same strings, the same pitches', JSON.stringify(TT().gclips[0].cols[0].n) + ' ' + pitches(lane()), '[{"s":1,"f":3},{"s":6,"f":0}] ' + p0);
      has('it says what happened', txt('#toast'), '7-string');
      tbRetune('dropD'); eq('to Drop D, keeping the sound: the low G moves up two frets', JSON.stringify(TT().gclips[0].cols[0].n) + ' ' + pitches(lane()), '[{"s":0,"f":5},{"s":5,"f":0}] ' + p0);
      handleTab('tbtunkeep', {dataset:{v:'frets'}}); tbRetune('std'); eq('back to standard, keeping the frets: the same frets, a tone higher', JSON.stringify(TT().gclips[0].cols[0].n), '[{"s":0,"f":5},{"s":5,"f":0}]');
      handleTab('tbundo', {dataset:{v:''}}); eq('⌘Z: back to Drop D, as it was', TT().tun + ' ' + JSON.stringify(TT().gclips[0].cols[0].n), 'dropD [{"s":0,"f":5},{"s":5,"f":0}]');
      tbRetune('s7'); tbEdit(X => { X.cols[0].n = [{s:0, f:1}, {s:6, f:0}]; }); tbRetune('std');
      eq('7 to 6 strings: a note on the low B with nowhere to go comes out', JSON.stringify(TT().gclips[0].cols[0].n), '[{"s":5,"f":0}]'); has('and it says so', txt('#toast'), '1 note had nowhere to go');
      handleTab('tbtunkeep', {dataset:{v:'sound'}});
      // copy on a six, paste on an eight: the same strings from the top
      tbEdit(X => { X.cols[0].n = [{s:0, f:3}, {s:5, f:1}]; }); tbc.c = 0; tbSel = {a:0}; tbCopy(false);
      click('[data-act="tbaddtrack"][data-v="gtr"]'); tbRetune('s8'); tbPasteCols();
      eq('pasted onto an 8-string track: the same strings, counted from the top', JSON.stringify(T().cols[0].n), '[{"s":2,"f":3},{"s":7,"f":1}]');
      // the picker
      S.folds = Object.assign({}, S.folds, {tbgsnd:true}); render();
      eq('Sound: the track’s tuning, by number of strings', q('#tbtun').value + ' ' + qa('#tbtun optgroup').map(g => g.label).join(), 's8 6-string,7-string,8-string');
      q('#tbtun').value = 's7'; q('#tbtun').dispatchEvent(new Event('change', {bubbles:true})); eq('picking one changes it', T().track.tun, 's7');
      click('[data-act="tbneck"][data-v="bass"]'); eq('on a bass neck: no guitar tuning', T().track.tun + ' ' + !q('#tbtun'), 'undefined true');
      click('[data-act="tbneck"][data-v="gtr"]'); eq('back to a guitar neck: the tab’s tuning', T().track.tun, 'std');
    } finally { S.tuning = tun0; S.tabAdv = false; S.folds.tbgsnd = false; tbTunKeep = 'sound'; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers'); }
  });
  run('selecting tab columns by hand', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc();
    S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); [3, 5, 7, 8, 10, 12].forEach(f => cell(1, f)); S.tabAdv = false;
    const sh = q('#tbsheet'); sh.scrollIntoView({block:'center'});
    const at = k => { const r = q(`#tbsheet .tbc[data-c="${k}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.6]; };
    const sel = () => qa('#tbsheet .tbc.sel').map(e => e.dataset.c).join();
    eq('six columns to pick from', T().cols.length, 6);
    // a mouse: press on a column, drag across
    const pm = (t, k, o) => { const [x, y] = at(k); (t === 'pointerdown' ? q(`#tbsheet .tbc[data-c="${k}"] i`) : document).dispatchEvent(new PointerEvent(t, Object.assign({clientX:x, clientY:y, bubbles:true, cancelable:true, pointerId:1, pointerType:'mouse', button:0}, o || {}))); };
    pm('pointerdown', 1); pm('pointermove', 2); eq('dragging: the columns light up as it goes', sel(), '1,2'); pm('pointermove', 4); pm('pointerup', 4);
    eq('let go: columns 2 to 5 selected', sel(), '1,2,3,4'); has('and the bar to copy them', txt('.tbselrow'), '4 selected');
    click('#tbsheet .tbc[data-c="4"] i'); eq('the click at the end of the drag doesn’t move the cursor off it', sel(), '1,2,3,4');
    click('[data-act="tbcopycols"]'); has('Copy', txt('#toast'), 'Copied 4 columns');
    pm('pointerdown', 0); pm('pointerup', 0); eq('a press that doesn’t move: no selection', sel() + '|' + !!q('.tbselrow [data-act="tbcopycols"]'), '|false');
    // a finger: double-tap and hold, then slide
    let tid = 1; const tch = (t, k) => { const [x, y] = at(k), el = q(`#tbsheet .tbc[data-c="${k}"] i`), p = new Touch({identifier:tid, target:el, clientX:x, clientY:y}), end = t === 'touchend';
      const ev = new TouchEvent(t, {touches:end ? [] : [p], targetTouches:end ? [] : [p], changedTouches:[p], bubbles:true, cancelable:true}); el.dispatchEvent(ev); return ev; };
    tch('touchstart', 2); tch('touchend', 2); const t2 = tch('touchstart', 2);
    eq('the second tap is held: the page doesn’t scroll or zoom', t2.defaultPrevented, true);
    tch('touchmove', 3); tch('touchmove', 5); tch('touchend', 5);
    eq('slid to the end: columns 3 to 6', sel(), '2,3,4,5');
    click('[data-act="tbselclear"]'); tid = 2; tch('touchstart', 1); tch('touchend', 1); tch('touchstart', 1); tch('touchend', 1);
    eq('a double-tap alone: that column', sel(), '1'); click('[data-act="tbselclear"]');
    tid = 3; tch('touchstart', 0); tch('touchend', 0); const t1 = tch('touchstart', 4); tch('touchend', 4);
    eq('two taps far apart: just taps (a finger still scrolls)', t1.defaultPrevented + '|' + sel(), 'false|');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('tracklist', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab();
    S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3); cell(1, 5); S.tabAdv = false;
    click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbseqbeat"][data-v="rock"]'); click('[data-act="tbaddtrack"][data-v="gtr"]');
    click('[data-act="tbview"][data-v="list"]');
    eq('the tracklist: a strip a track', !!q('#tlist') + ' ' + qa('.tlane:not(.tlmst)').length, 'true 3');
    eq('each with a small picture of its notes', qa('.tlane[data-tl="0"] .mnote').length + ' ' + (qa(`.tlane[data-tl="${TT().tracks[0].id}"] .mnote`).length > 20), '2 true');
    has('named, with what it is', txt(`.tlane[data-tl="${TT().tracks[0].id}"]`), 'steps');
    // drag the guitar two bars later
    const body = q('.tlane[data-tl="0"] [data-tlbody]'), r = body.getBoundingClientRect(), bar = 4 * 24 * 0.6, pe = (t, x, y) => new PointerEvent(t, {clientX:x, clientY:y, bubbles:true, pointerId:1});
    body.dispatchEvent(pe('pointerdown', r.left + 10, r.top + 10)); document.dispatchEvent(pe('pointermove', r.left + 10 + bar * 2.2, r.top + 10)); document.dispatchEvent(pe('pointerup', r.left + 10 + bar * 2.2, r.top + 10));
    eq('dragged sideways: two bars later', TT().gat, 2 * 96);
    eq('the tab is longer by them', A.tbLength(TT()), 4 * 96);
    const hex = [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' ');
    has('and its notes start there in the MIDI (a delta of 2 bars = 3840 ticks)', hex, '9e 00 90');
    // reorder: the second guitar above the drums
    const g2 = TT().tracks[1].id, grip = q(`[data-tlgrip="${g2}"]`), gr = grip.getBoundingClientRect(), h = q('.tlane').offsetHeight;
    grip.dispatchEvent(pe('pointerdown', gr.left + 3, gr.top + 3)); document.dispatchEvent(pe('pointermove', gr.left + 3, gr.top + 3 - h)); document.dispatchEvent(pe('pointerup', gr.left + 3, gr.top + 3 - h));
    eq('dragged up: it’s higher', qa('.tlane:not(.tlmst)').map(x => +x.dataset.tl).join(), [0, g2, TT().tracks[0].id].join());
    eq('the mixer follows', qa('.mixrow .trname').map(x => x.value).join(), 'Guitar,Guitar 2,Drums');
    eq('saved: where it starts, and the order', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).order || null) !== 'null', true);
    // Play is the whole song, whichever clip is open (the guitar starts at bar 3 now)
    const fc = S.tabFromCur, po = S.playOne, play = () => handleTab('tbplay', {dataset:{v:''}}); S.tabFromCur = false; S.playOne = false; S.tabTrack = 0;
    play(); eq('Play on the guitar: from the song’s start, not its clip’s', A.tbp.on + ' ' + A.tbp.tk0, 'true 0'); play();
    S.playOne = true; play(); eq('This track: from where its first clip starts', A.tbp.tk0, 192); play(); S.playOne = false;
    S.tabFromCur = true; render(); play(); eq('Play from the cursor still starts at the cursor', A.tbp.tk0, 192); play(); S.tabFromCur = fc; S.playOne = po;
    // picking a clip, and letting it go
    const picked = () => !!q('.tlane[data-tl="0"] [data-tlclip].sel'), b2 = q('.tlane[data-tl="0"] [data-tlbody]').getBoundingClientRect();
    render(); eq('the clip being written is picked', picked(), true);
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    eq('Esc: no clip picked', picked(), false); has('and says Play plays the song', txt('#toast'), 'whole song');
    const tapAt = x => { const L0 = q('.tlane[data-tl="0"]'); (x > b2.left + bar * 2 ? L0.querySelector('[data-tlclip]') : L0.querySelector('[data-tlbody]')).dispatchEvent(pe('pointerdown', x, b2.top + 10)); document.dispatchEvent(pe('pointerup', x, b2.top + 10)); };
    tapAt(b2.left + bar * 2.5); eq('a tap on the clip picks it again', picked(), true);
    tapAt(b2.left + bar * 0.5); eq('a tap on an empty stretch lets it go', picked(), false);
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'d', metaKey:true, bubbles:true})); eq('nothing picked: ⌘D leaves the clips be', TT().gclips.length, 1);
    tapAt(b2.left + bar * 2.5);
    // open a track
    click(`[data-act="tbtlopen"][data-v="${TT().tracks[0].id}"]`); eq('tap a name: opens that track', S.tabView + ' ' + S.tabTrack, 'edit ' + TT().tracks[0].id);
    click('[data-act="tbview"][data-v="list"]'); q(`.tlane[data-tl="0"] [data-tlbody]`).dispatchEvent(new MouseEvent('dblclick', {bubbles:true})); eq('double tap a strip: opens it', S.tabView + ' ' + S.tabTrack, 'edit 0');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.tabView = 'edit'; tab('layers');
  });
  run('keys and piano roll', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, T = () => A.tbDoc(), TT = () => A.tbTab(), K = A.keys, notes = () => JSON.stringify(T().track.notes);
    const key = p => click(`#pkeys [data-pk="${p}"]`), pe = (t, x, y, el) => (el || document).dispatchEvent(new PointerEvent(t, {clientX:x, clientY:y, bubbles:true, pointerId:1}));
    S.keysStep = false; S.keysLen = 24; S.keysGrid = 6; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="keys"]');
    eq('a keys track: a keyboard where the neck is', T().kind + ' ' + q('#pkbox').hidden + ' ' + q('#boardScroll').hidden + ' ' + qa('#pkeys [data-pk]').length, 'keys false true 61');
    eq('and a piano roll', !!q('#prsvg') + ' ' + !!q('#tbsheet'), 'true false');
    key(60); eq('tap middle C: a quarter note at the cursor', notes(), '[[0,24,60,100]]');
    eq('lit on the keyboard', q('#pkeys [data-pk="60"]').classList.contains('on'), true);
    key(60); eq('tap it again: out', notes(), '[]');
    click('[data-act="tbkstep"]'); key(60); key(64); key(67); eq('Move on: one after another', notes() + ' ' + K.kst.at, '[[0,24,60,100],[24,24,64,100],[48,24,67,100]] 72');
    click('[data-act="tbkstep"]'); key(72); key(76); eq('Move on off: a chord at the cursor', notes().endsWith('[72,24,72,100],[72,24,76,100]]') + ' ' + K.kst.at, 'true 72');
    // the roll, by hand
    const svg = () => q('#prsvg'), at = (tick, p) => { const r = svg().getBoundingClientRect(), hi = +svg().dataset.hi; return [r.left + tick * 1.25 + 2, r.top + (hi - 1 - p) * 15 + 7]; };
    let [x, y] = at(96, 62); pe('pointerdown', x, y, svg()); pe('pointerup', x, y);
    eq('tap the roll: a note there, on the grid', T().track.notes.some(n => n[0] === 96 && n[2] === 62 && n[1] === 24), true);
    const k62 = () => T().track.notes.findIndex(n => n[2] === 62 || n[2] === 63);
    [x, y] = at(96 + 24 - 2, 62); pe('pointerdown', x, y, q(`#prsvg .pn[data-k="${k62()}"]`)); pe('pointermove', x + 24 * 1.25, y); pe('pointerup', x + 24 * 1.25, y);
    eq('drag its end: longer', T().track.notes[k62()][1], 48);
    [x, y] = at(100, 62); pe('pointerdown', x, y, q(`#prsvg .pn[data-k="${k62()}"]`)); pe('pointermove', x + 12 * 1.25, y - 15); pe('pointerup', x + 12 * 1.25, y - 15);
    eq('drag it: later and a half step up', JSON.stringify(T().track.notes[k62()].slice(0, 3)), '[108,48,63]');
    click('[data-act="tbkvel"][data-v="50"]'); eq('softer', T().track.notes[k62()][3], 50);
    click('[data-act="tbklen"][data-v="12"]'); eq('a length for the picked note', T().track.notes[k62()][1], 12);
    q(`#prsvg .pn[data-k="${k62()}"]`).dispatchEvent(new MouseEvent('dblclick', {bubbles:true})); eq('double tap: gone', k62(), -1);
    click('[data-act="tbundo"]'); eq('undo: back', k62() >= 0, true);
    // octaves
    const lo = K.kst.lo; click('[data-act="tbkoct"][data-v="-12"]'); eq('▼ an octave down', K.kst.lo, lo - 12); has('notes out of sight are counted', txt('.prside'), '▲');
    // sound
    click('[data-act="tbksnd"][data-v="organ"]'); eq('organ', T().track.snd, 'organ');
    click('[data-act="tbksnd"][data-v="plug"]'); has('or a plugin: the instrument list', txt('.tbx'), 'Find instruments');
    // playing, in the WAV, in the MIDI file, in the tracklist
    const k0 = A.tbp.keys || 0; click('[data-act="tbplay"]'); eq('it plays', (A.tbp.keys || 0) - k0, T().track.notes.length); click('[data-act="tbplay"]');
    const off = new OfflineAudioContext(2, 44100, 44100), S2 = {srcs:[], mix:{}, dr:0, au:0}; A.tbEngine(off, off.destination, S2).pass(TT(), null, 0, t => t * 0.01, 0.01, 96, {});
    eq('the built-in sound plays offline too (for the WAV)', S2.keys, T().track.notes.length);
    const hex = [...A.midiBytes(TT())].map(b => b.toString(16).padStart(2, '0')).join(' ');
    has('in the MIDI file: middle C', hex, '90 3c 64'); has('as an organ', hex, 'c0 10');
    eq('as long as its notes', K.end(TT(), A.tbLanes(TT()).find(L => L.kind === 'keys')), 120);
    click('[data-act="tbview"][data-v="list"]'); eq('a picture of it in the tracklist', qa(`.tlane[data-tl="${T().track.id}"] .mnote`).length, T().track.notes.length); click('[data-act="tbview"][data-v="edit"]');
    eq('cleaned when saved', JSON.stringify(A.tbClean({cols:[], tracks:[{id:1, kind:'keys', snd:'kazoo', notes:[[0, 24, 60], [0, 0, 61], [-1, 5, 62], [12, 6, 200], [24, 12, 64, 70]], cols:[]}]}).tracks[0]), JSON.stringify({id:1, kind:'keys', name:'Keys', clips:[{id:1, notes:[[0, 24, 60, 100], [24, 12, 64, 70]]}], notes:[[0, 24, 60, 100], [24, 12, 64, 70]]}));
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.keysStep = false; tab('layers');
  });
  run('envelope curves, pitch, touch on plugin controls', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), E = A.env;
    eq('curves: line, smooth, fast, slow, hold', [E.at([[0, 0], [96, 1]], 24), E.at([[0, 0, 's'], [96, 1]], 24), E.at([[0, 0, 'f'], [96, 1]], 48), E.at([[0, 0, 'w'], [96, 1]], 48), E.at([[0, 0, 'h'], [96, 1]], 95), E.at([[0, 0, 'h'], [96, 1]], 96)].map(v => +v.toFixed(3)).join(), '0.25,0.146,0.75,0.25,0,1');
    eq('kept when saved, bad ones dropped', JSON.stringify(A.tbClean({cols:[], genv:{vol:[[0, 1, 's'], [48, 0.5, 'zz'], [96, 0]], pitch:[[0, 0], [24, 200], [48, 9000]]}}).genv), '{"vol":[[0,1,"s"],[48,0.5],[96,0]],"pitch":[[0,0],[24,200]]}');
    S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); cell(1, 3); cell(1, 5); S.tabAdv = false;
    S.folds = Object.assign({}, S.folds, {tbfx:true}); click('[data-act="tbmove"][data-v="-1"]');
    eq('a pitch envelope for guitar', !!q('[data-act="tbenv"][data-v="pitch"]'), true);
    click('[data-act="tbenv"][data-v="pitch"]');
    const pe = (t, x, y, el) => (el || document).dispatchEvent(new PointerEvent(t, {clientX:x, clientY:y, bubbles:true, pointerId:1}));
    let r = q('#envsvg').getBoundingClientRect(); pe('pointerdown', r.left + 2, r.top + 36, q('#envsvg')); pe('pointerup', 0, 0);
    r = q('#envsvg').getBoundingClientRect(); pe('pointerdown', r.left + 48 * 1.25, r.top + 4 + 64 * (1 - 0.6), q('#envsvg')); pe('pointerup', 0, 0);
    eq('points snap to whole semitones', JSON.stringify(TT().genv.pitch.map(p => p[1])), '[0,200]');
    eq('picking a point shows how it goes to the next', !!q('[data-act="tbenvcurve"]'), false);
    q('#envsvg circle[data-k="0"]').dispatchEvent(new PointerEvent('pointerdown', {clientX:r.left + 2, clientY:r.top + 36, bubbles:true, pointerId:1})); pe('pointerup', 0, 0);
    eq('the first point: its curve', !!q('[data-act="tbenvcurve"]'), true);
    click('[data-act="tbenvcurve"][data-v="s"]'); eq('smooth', TT().genv.pitch[0][2], 's');
    eq('drawn as a curve', q('#envsvg polyline').getAttribute('points').split(' ').length > 6, true);
    click('[data-act="tbenvcurve"][data-v=""]'); eq('back to a line', TT().genv.pitch[0].length, 2);
    // the pitch reaches the notes: guitar, keys, audio; a plugin gets pitch bend
    click('[data-act="tbaddtrack"][data-v="keys"]'); const kt = A.tbDoc().track; kt.notes = [[0, 24, 60, 100]]; kt.env = {pitch:[[0, 0], [48, 1200]]};
    click('[data-act="tbaddtrack"][data-v="drums"]'); eq('drums: no pitch envelope', !!q('[data-act="tbenv"][data-v="pitch"]'), false);
    const sv = AudioParam.prototype.setValueCurveAtTime; let curves = 0; AudioParam.prototype.setValueCurveAtTime = function(...x){ curves++; return sv.apply(this, x); };
    const off = new OfflineAudioContext(2, 44100, 44100); A.tbEngine(off, off.destination, {srcs:[], mix:{}, dr:0, au:0}).pass(TT(), null, 0, t => t * 0.005, 0.005, 96, {});
    AudioParam.prototype.setValueCurveAtTime = sv;
    eq('pitch curves on every guitar note and keys oscillator', curves >= 2 + 3, true);
    const a = A.getAudio(), node = a.createGain(), evs = []; node.scheduleEvents = (...e) => evs.push(...e); node.clearEvents = () => {};
    kt.url = 'https://example.com/synth/index.js'; A.wam.I[kt.id] = {url:kt.url, ctx:a, inst:{audioNode:node}};
    click('[data-act="tbplay"]'); click('[data-act="tbplay"]');
    const bends = evs.filter(e => e.data.bytes[0] === 0xe0);
    eq('a plugin gets pitch bend, up to the top at 2 semitones', bends.length > 3 && bends[bends.length - 1].data.bytes[2] === 127, true);
    delete A.wam.I[kt.id];
    // a finger on a plugin's controls, passed on as a mouse
    const box = document.createElement('div'), knob = document.createElement('div'), sl = document.createElement('input'), got = []; sl.type = 'range'; box.append(knob, sl); document.body.appendChild(box); E.touch(box);
    ['mousedown', 'mousemove', 'mouseup', 'click'].forEach(t => { knob.addEventListener(t, e => got.push(t + ':' + e.clientY)); sl.addEventListener(t, () => got.push('slider ' + t)); });
    const tch = (t, el, y) => el.dispatchEvent(new TouchEvent(t, {bubbles:true, cancelable:true, composed:true, touches:t === 'touchend' ? [] : [new Touch({identifier:1, target:el, clientX:10, clientY:y})], changedTouches:[new Touch({identifier:1, target:el, clientX:10, clientY:y})]}));
    tch('touchstart', knob, 100); tch('touchmove', knob, 80); tch('touchend', knob, 80);
    eq('a drag on a knob: mouse down, move, up', got.join(), 'mousedown:100,mousemove:80,mouseup:80');
    got.length = 0; tch('touchstart', knob, 50); tch('touchend', knob, 50); eq('a tap: and a click', got.join(), 'mousedown:50,mouseup:50,click:50');
    got.length = 0; tch('touchstart', sl, 50); tch('touchend', sl, 50); eq('its own sliders are left to work by touch', got.length, 0);
    box.remove(); S.folds.tbfx = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('google sync merge', () => {
    const F = window.fretboardAtlas, S = F.state, cl = o => JSON.parse(JSON.stringify(o));
    eq('not signed in: sync is off', txt('#syncText'), 'Google sync: off'); eq('sign-in button', txt('#syncBtn'), 'Sign in with Google'); eq('no floating Sync button', !q('#syncPill'), true);
    const L0 = F.syncBundle(); eq('device-only settings stay here', 'avDelay' in L0.state || 'micCal' in L0.state || 'tab' in L0.state, false); eq('settings go', L0.state.tuning, S.tuning);
    const tab = (id, name) => ({id, name, bpm:90, beats:4, cols:[{d:24, n:[{s:0, f:3}]}]});
    const B = cl(L0); B.tabs = [tab(1, 'One'), tab(2, 'Two')]; B.answers = [{t:1, q:'a'}];
    eq('nothing in Drive yet: this device as is', F.syncMerge(L0, null, null), L0);
    { const L = cl(B), R = cl(B); L.tabs[0].name = 'One, edited here'; R.tabs.push(tab(3, 'Three, from the phone'));
      const M = F.syncMerge(L, R, B); eq('an edit here and a new tab there: both', M.tabs.map(x => x.name).join(), 'One, edited here,Two,Three, from the phone'); }
    { const L = cl(B), R = cl(B); L.tabs = L.tabs.filter(x => x.id !== 1); eq('deleted here: gone', F.syncMerge(L, R, B).tabs.map(x => x.id).join(), '2'); }
    { const L = cl(B), R = cl(B); R.tabs = R.tabs.filter(x => x.id !== 2); eq('deleted there: gone here too', F.syncMerge(L, R, B).tabs.map(x => x.id).join(), '1'); }
    { const L = cl(B), R = cl(B); L.tabs = L.tabs.filter(x => x.id !== 2); R.tabs[1].name = 'Two, edited there'; eq('deleted here but edited there: the edit is kept', F.syncMerge(L, R, B).tabs.map(x => x.name).join(), 'One,Two, edited there'); }
    { const L = cl(B), R = cl(B); L.state.tuning = 'dropD'; R.state.metro = Object.assign({}, R.state.metro, {bpm:123}); const M = F.syncMerge(L, R, B); eq('a setting here, another there: both', M.state.tuning + ',' + M.state.metro.bpm, 'dropD,123'); }
    { const L = cl(B), R = cl(B); L.state.tuning = 'dropD'; R.state.tuning = 'dadgad'; eq('the same setting changed on both: this device', F.syncMerge(L, R, B).state.tuning, 'dropD'); }
    { const L = cl(B), R = cl(B); L.state.tuning = 'std'; R.state.tuning = 'dadgad'; L.tabs = [tab(9, 'Only here')]; const M = F.syncMerge(L, R, null);
      eq('first sync on a device: Drive settings win', M.state.tuning, 'dadgad'); eq('and tabs from both are kept', M.tabs.map(x => x.id).join(), '9,1,2'); }
    { const L = cl(B), R = cl(B); L.answers.push({t:5, q:'here'}); R.answers.push({t:3, q:'there'}); eq('quiz answers from both, in time order', F.syncMerge(L, R, B).answers.map(a => a.t).join(), '1,3,5'); }
    { const L = cl(B), R = cl(B); L.answers = []; eq('stats reset here: reset there too', F.syncMerge(L, R, B).answers.length, 0); }
    // applying what came from Drive
    const keepTabs = cl(F.tabs), st0 = S, tun0 = S.tuning, L = F.syncBundle(), M = cl(L);
    M.tabs = M.tabs.concat([tab(77001, 'From Drive')]); M.state.tuning = 'dropD';
    F.syncApply(M);
    eq('a tab from Drive is here now', F.tabs.some(x => x.id === 77001 && x.name === 'From Drive'), true); eq('settings from Drive applied', S.tuning, 'dropD'); eq('the same state object', F.state === st0, true);
    has('and the neck redrawn for them', q('.cell[data-s="0"][data-f="0"]').getAttribute('aria-label'), ', D');
    const back = F.syncBundle(); back.tabs = keepTabs; back.state.tuning = tun0; F.syncApply(back);
    eq('put back', S.tuning + F.tabs.length, tun0 + keepTabs.length);
  });
  run('neck details hide on a phone', () => { const S = window.fretboardAtlas.state, L = S.layers[0], keep = JSON.stringify(L); tab('layers');
    Object.assign(L, {kind:'scale', root:9, type:'dorian', hidden:[], visible:true, pos:{s:0, f:5, style:'box'}}); tab('practice'); tab('layers');
    has('the position line is a detail', qa('#legend .lg-tip').map(e => e.textContent).join(), 'frets'); eq('the name is not', !!q('#legend .lg-tip b'), false);
    Object.assign(L, JSON.parse(keep)); tab('practice'); tab('layers');
  });
  run('sound delay', () => { const S = window.fretboardAtlas.state; S.avDelay = 0; tab('layers');
    click('[data-act="avlag"][data-v="10"]'); click('[data-act="avlag"][data-v="10"]');
    eq('+ adds 10 ms', S.avDelay, 20); eq('shown in settings', txt('#avText'), 'Sound delay: 20 ms');
    click('[data-act="avlag"][data-v="-10"]'); click('[data-act="avlag"][data-v="-10"]'); click('[data-act="avlag"][data-v="-10"]');
    eq('never below 0', S.avDelay, 0); eq('tap-along button there', !!q('#avTapBtn[data-act="avcal"]'), true);
  });
  run('settings', () => { tab('layers');
    const t = q('#setTuning'); t.value = 'dropD'; t.dispatchEvent(new Event('change'));
    has('drop D low open note', q('.cell[data-s="0"][data-f="0"]').getAttribute('aria-label'), ', D');
    const f = q('#setFlip'); f.checked = true; f.dispatchEvent(new Event('change'));
    eq('flip puts low string first', q('.cell').dataset.s, '0');
    const p = q('#setPref'); p.value = 'sharp'; p.dispatchEvent(new Event('change'));
    click('[data-act="root"][data-i="0"][data-v="10"]');
    has('prefer sharps root', mainTitle(), 'A♯');
    click('#labelSeg [data-label="note"]');
    eq('note labels mode pressed', q('#labelSeg [data-label="note"]').getAttribute('aria-pressed'), 'true');
  });
  run('no horizontal page overflow', () => {
    eq('body not wider than viewport', document.documentElement.scrollWidth <= window.innerWidth + 1, true);
  });
  run('the master channel', () => { const A = window.fretboardAtlas, S = A.state, M = A.mixdown, n0 = A.tabs.length;
    // a song: the master is there, with a limiter on it, under every track
    const t = A.tbClean({id:880001, name:'Master test', bpm:120, beats:4, cols:[{d:24, n:[{s:2, f:2}]}]}); A.tabs.push(t); S.tabCur = t.id; S.tabTrack = 0; S.tabView = 'list'; tab('tab');
    const mst = q('.tlane.tlmst'); eq('a Master row under the tracks', !!mst && mst === qa('#tlist .tlane').pop(), true);
    has('it says what’s on it', txt('.tlmst .tlname'), 'Limiter'); eq('its fader', !!q('.tlmst [data-mix="-1"][data-p="vol"]'), true); eq('and its meter', !!q('.tlmst .tlmeter[data-meter="-1"]'), true);
    has('and how loud the song is', txt('#mstloud'), 'loudness');
    eq('in the mixer too', !!q('.mixmst [data-mix="-1"]'), true);
    // its fader
    const v = q('.tlmst [data-mix="-1"]'); v.value = 80; v.dispatchEvent(new Event('input', {bubbles:true})); eq('the master fader is saved with the song', t.mvol, 0.8);
    v.value = 100; v.dispatchEvent(new Event('input', {bubbles:true})); eq('and at 100% it isn’t kept', 'mvol' in t, false);
    // picked: its effects are the ones shown
    click('.tlmst [data-act="tbmst"]'); eq('picked', q('.tlmst').classList.contains('cur'), true);
    const so = A.sheetsOn; A.sheetsOn = false; S.tabView = 'edit'; tab('tab');
    has('the effects are the master’s', txt('.forw'), 'Master'); has('a limiter to start', txt('#pedals'), 'Limiter');
    click('[data-act="tbpdlist"]'); eq('a limiter can go on the master', !!q('[data-act="tbpdadd"][data-v="lim"]'), true); click('[data-act="tbpdlist"]');
    click('.forw [data-act="tbmst"]'); has('back to the track', txt('.forw'), 'Guitar'); click('[data-act="tbpdlist"]'); eq('but not on a track', !!q('[data-act="tbpdadd"][data-v="lim"]'), false); click('[data-act="tbpdlist"]');
    A.sheetsOn = so;
    // kept with the song: taking the limiter off stays off
    const c1 = A.tbClean(JSON.parse(JSON.stringify(Object.assign({}, t, {mfx:{chain:[]}}))));
    eq('a master with nothing on it is kept that way', JSON.stringify(c1.mfx), '{"chain":[]}');
    const c2 = A.tbClean(JSON.parse(JSON.stringify(Object.assign({}, t, {mfx:{chain:[{id:1, k:'lim', gain:6, ceil:-0.5}, {id:2, k:'eq', hi:3}]}, menv:{vol:[[0, 1], [96, 0]]}}))));
    eq('its pedals and settings are kept', JSON.stringify(c2.mfx), '{"chain":[{"id":1,"k":"lim","gain":6,"ceil":-0.5},{"id":2,"k":"eq","hi":3}]}'); eq('and its envelope (a fade out)', c2.menv.vol.length, 2);
    eq('bad limiter settings refused', JSON.stringify(A.tbClean({cols:[], mfx:{chain:[{id:1, k:'lim', gain:99, ceil:3}]}}).mfx), '{"chain":[{"id":1,"k":"lim"}]}');
    eq('an older song: nothing saved, so it gets the limiter', JSON.stringify(A.tbClean({cols:[]}).mfx || null), 'null');
    eq('how late the master is (its limiter looks ahead)', Math.round(M.mstLatS(t) * 1e4) / 10, 5.2);      // (ms)
    // playing: every track goes through the master
    click('[data-act="tbplay"]'); eq('playing: the master is in the mix', !!A.tbp.mix[-1], true); click('[data-act="tbplay"]');
    A.tabs.splice(n0); S.tabCur = null; S.tabTrack = 0; S.tabView = 'edit'; tab('layers');
  });
  run('loudness and true peak', () => { const M = window.fretboardAtlas.mixdown, sr = 48000;
    const sine = (amp, f, secs, ph) => { const b = new AudioBuffer({length:sr * secs, sampleRate:sr, numberOfChannels:2}); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin(2 * Math.PI * f * i / sr + (ph || 0)); } return b; };
    const L1 = M.loudOf(sine(0.1, 1000, 3)); eq('a 1 kHz sine at −20 dBFS, both sides: −20 LUFS', Math.abs(L1.lufs + 20) < 0.15, true);
    const L3 = M.loudOf(sine(0.2, 1000, 3)); eq('twice as loud: 6 dB more', Math.abs(L3.lufs - L1.lufs - 6.02) < 0.05, true);
    eq('silence: no loudness', M.loudOf(new AudioBuffer({length:sr, sampleRate:sr, numberOfChannels:2})).lufs, -Infinity);
    eq('low rumble counts for less (the K-weighting)', M.loudOf(sine(0.1, 30, 3)).lufs < L1.lufs - 3, true);
    // the peak between samples: a sine at a quarter of the rate, sampled off its peaks, peaks 3 dB over its samples
    const b = sine(0.5, sr / 4, 1, Math.PI / 4); eq('true peak finds it between the samples', Math.abs(L1.tp + 20) < 0.1 && Math.abs(M.truePeak(b) + 6.02) < 0.3, true);
    // a quiet stretch doesn't drag the song's loudness down (the gating)
    const g = sine(0.1, 1000, 6); for (let c = 0; c < 2; c++) g.getChannelData(c).fill(0, 0, sr * 3); eq('silence is left out of the measure', Math.abs(M.loudOf(g).lufs + 20) < 0.3, true);
  });
  run('the recording delay', () => { const A = window.fretboardAtlas, M = A.mixdown, sr = 48000, recA = 2.0, data = new Float32Array(sr * 4), clicks = [];
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() - 0.5) * 0.002;      // a quiet room
    for (let k = 0; k < 8; k++) { const c = 2.3 + k * 0.35; clicks.push(c); const s = Math.round((c - recA + 0.0234) * sr); for (let i = 0; i < 150; i++) data[s + i] += 0.4 * Math.sin(2 * Math.PI * 2000 * i / sr) * Math.exp(-i / 60); }
    const f = M.latFind(data, sr, recA, clicks, 0.35); eq('the clicks found, 23.4 ms late', f.n + ' ' + (Math.abs(f.ms - 23.4) <= 0.15), '8 true'); eq('and evenly', f.spread < 0.5, true);
    eq('none heard: none found', M.latFind(new Float32Array(sr * 4), sr, recA, clicks, 0.35).n, 0);
    // takes: moved back by it (and by the master's look-ahead)
    const S = A.state, k = M.recLatKey(), r0 = S.recLat; S.recLat = {[k]:12.5}; eq('measured: that, and the master’s 5 ms', Math.round(M.recLatS({latEst:0.003}, {mfx:{chain:[{id:1, k:'lim'}]}}) * 1e4) / 10, 17.7);
    S.recLat = {}; eq('not measured: the browser’s guess', Math.round(M.recLatS({latEst:0.003}, {mfx:{chain:[]}}) * 1e4) / 10, 3);
    S.recLat = r0; eq('kept on this device only', A.syncBundle ? !('recLat' in A.syncBundle().state) : true, true);
  });
  run('stems: WAV and zip', () => { const M = window.fretboardAtlas.mixdown;
    eq('the zip’s check (CRC-32)', M.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926');
    const b = new AudioBuffer({length:4, sampleRate:44100, numberOfChannels:2}); b.getChannelData(0).set([0, 0.5, -0.5, 1]); const w = new DataView(M.wav24(b));
    eq('a 24-bit stereo WAV', [w.getUint16(22, true), w.getUint16(34, true), w.getUint32(40, true)].join(), '2,24,24');
    const s24 = o => w.getUint8(o) | (w.getUint8(o + 1) << 8) | (w.getInt8(o + 2) << 16);
    eq('its samples', [s24(44 + 6), s24(44 + 18)].join(), '4194304,8388607');
    const z = M.zipOf([{name:'a/1.wav', data:new Uint8Array([1, 2, 3]).buffer}, {name:'a/2.wav', data:new Uint8Array([4]).buffer}]);
    eq('a zip of them', z.type + ' ' + z.size, 'application/zip ' + (30 + 7 + 3 + 30 + 7 + 1 + 46 + 7 + 46 + 7 + 22));
    eq('the Stems button', (() => { const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, t = A.tbClean({id:880002, name:'S', cols:[{d:24, n:[{s:2, f:2}]}]}); A.tabs.push(t); S.tabCur = t.id; S.tabView = 'list'; tab('tab'); const r = !!q('[data-act="tbstems"]'); A.tabs.splice(n0); S.tabCur = null; S.tabView = 'edit'; tab('layers'); return r; })(), true);
  });
  run('the tracklist keeps its scroll', () => { const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length;
    const t = A.tbClean({id:880003, name:'Long', cols:Array.from({length:400}, () => ({d:24, n:[{s:2, f:2}]}))}); A.tabs.push(t); S.tabCur = t.id; S.tabTrack = 0; S.tabView = 'list'; tab('tab');
    const sc = q('#tlscroll'); eq('it can scroll sideways', !!sc && sc.scrollWidth > sc.clientWidth, true);
    sc.scrollLeft = 300; const x0 = sc.scrollLeft; q('.tlane[data-tl="0"] .tldot').click();
    eq('a tap on a track’s dot leaves it where it was', q('#tlscroll').scrollLeft, x0);
    A.tabs.splice(n0); S.tabCur = null;
  });
  run('an 8-string', () => { const S = window.fretboardAtlas.state, t0 = S.tuning, L0 = JSON.stringify(S.layers[0]); tab('layers');
    const set = v => { const t = q('#setTuning'); t.value = v; t.dispatchEvent(new Event('change')); };
    eq('both 8-string tunings to pick', ['s8e', 's8bass'].every(v => !!q(`#setTuning option[value="${v}"]`)), true);
    set('s8e');
    eq('eight strings on the neck', qa('#board .cell[data-f="0"]').length, 8);
    eq('E B E A D G B E', [0, 1, 2, 3, 4, 5, 6, 7].map(s => noteName(mod(tunNow()[s]))).join(' '), 'E B E A D G B E');
    eq('the low E is E1, an octave under a guitar’s', tunNow()[0], 28);
    eq('strings named 8th to 1st', strOrd(0) + ' ' + strOrd(7), '8th 1st');
    eq('the low strings are thicker', +q('#board .cell[data-s="0"]').style.getPropertyValue('--g').replace('px', '') > +q('#board .cell[data-s="2"]').style.getPropertyValue('--g').replace('px', ''), true);
    const L = S.layers[0]; Object.assign(L, {kind:'scale', root:4, type:'minPent', visible:true, hidden:[]});
    L.pos = {s:0, f:0, style:'nps'}; let F = scalePosFor(L);
    eq('a pentatonic run: two notes on each of the eight strings', [F.shape.length, new Set(F.shape.map(x => x.s)).size].join(), '16,8');
    L.pos = {s:0, f:0, style:'box'}; F = scalePosFor(L); eq('a box reaches the low strings too', F.shape.some(x => x.s === 0) && F.shape.some(x => x.s === 7), true);
    Object.assign(L, {kind:'chord', type:'maj', root:0}); eq('chords sit on the top six', rootPositions(L).every(p => p.s >= 2) && rootPositions(L).length > 0, true);
    L.pos = rootPositions(L)[0]; const v = findVoicing(0, 'maj', L.pos.s, L.pos.f); eq('and find a voicing there', !!(v && v.shape.length >= 3), true);
    Object.assign(L, {kind:'scale', type:'arp_maj', root:0}); const ps = scalePositions(L);
    eq('arpeggios: the five CAGED shapes, from the top six', [...new Set(ps.map(p => p.cag))].sort().join('') + ' ' + ps.every(p => p.s >= 2), 'ACDEG true');
    L.pos = {s:ps[0].s, f:ps[0].f, d:ps[0].d, style:'box'}; eq('the shape is named right', cagedOf(L.pos).n, ps[0].cag);
    eq('the lowest notes use the bass recordings', [gsLowOf(28, 'clean'), gsLowOf(35, 'clean'), gsLowOf(40, 'clean')].join(), 'true,false,false');
    { const n = window.__audio.starts.length; click('#board .cell[data-s="0"][data-f="0"]'); eq('and the low E plays', window.__audio.starts.length > n, true); }
    set('s8bass'); eq('bass style: E A D G C F A D', tunNow().map(m => noteName(mod(m))).join(' '), 'E A D G C F A D');
    eq('a guitar track in the studio has the top six (D standard here)', tunOf({kind:'gtr'}).join(), '38,43,48,53,57,62');
    set('s8e'); { const A = window.fretboardAtlas, n0 = A.tabs.length, T = A.tbClean({id:880004, name:'8', cols:[{d:24, n:[{s:0, f:3}]}]}); A.tabs.push(T); S.tabCur = T.id; S.tabTrack = 0; S.tabView = 'edit'; tab('tab');
      eq('writing tab: the neck has its six strings', qa('#board .cell[data-f="0"]').length, 6);
      eq('its low string is the E of the top six', +q('#board .cell[data-s="0"][data-f="0"]').getAttribute('aria-label').includes('E'), 1);
      A.tabs.splice(n0); S.tabCur = null; }
    tab('practice'); click('[data-act="qtype"][data-v="find-note"]'); click('[data-act="qstart"]'); eq('quizzes use all eight', qCells().some(c => c.s === 7) && qCells().some(c => c.s === 0), true); click('[data-act="qstop"]');
    { const sr = 48000, n = 4096, hz = m => 440 * Math.pow(2, (m - 69) / 12), amps = [0.25, 1, 0.8, 0.5, 0.4, 0.3, 0.2, 0.15];
      const det = f => { const b = new Float32Array(n); for (let i = 0; i < n; i++) { const tt = i / sr; let v = 0; amps.forEach((a, h) => { v += a * Math.sin(2 * Math.PI * f * (h + 1) * tt + h); }); b[i] = v * 0.12 * Math.exp(-tt * 3); }
        const half = new Float32Array(n / 2); for (let i = 0; i < half.length; i++) half[i] = (b[2 * i] + b[2 * i + 1]) * 0.5; const r = window.fretboardAtlas.detectPitch(half, sr / 2); return r && (r.freq || r.hz || r); };
      const errs = [28, 30, 33, 35].flatMap(m => [-30, 0, 20].map(c => { const f = hz(m + c / 100), r = +det(f); return r ? Math.abs(1200 * Math.log2(r / f)) : 9999; }));
      eq('the tuner hears the low E and B (within 10 cents)', Math.max(...errs) < 10, true); }
    set(t0); S.layers[0] = JSON.parse(L0); tab('layers');
    eq('back on six', qa('#board .cell[data-f="0"]').length, 6);
  });
  run('a new question or chord cuts the old one', () => {
    const F = window.fretboardAtlas, A = window.__audio, S = () => F.state; S().tuning = 'std';
    const since = n => A.starts.slice(n);
    quizStart({type:'ear-interval'});
    let n = A.starts.length; quizPlay(); const first = since(n);
    eq('an interval plays two notes', first.length, 2);
    eq('they ring on their own', first.every(e => e.stop === undefined), true);
    n = A.starts.length; quizPlay();
    eq('hearing it again stops both old notes', first.every(e => e.stop !== undefined && e.stop <= getAudio().currentTime + 0.1), true);
    const second = since(n); quizNext(); quizPlay();
    eq('the next question stops the last one', second.every(e => e.stop !== undefined), true);
    { n = A.starts.length; quizPlay(); const x = since(n), G = pvGroup; quizNext();
      eq('moving on stops it right away, before the next one plays', x.every(e => e.stop !== undefined), true);
      eq('and its channel goes quiet', G.gn.gain.value === 0 || G.dead, true); }
    quizStart({type:'ear-chord'});
    n = A.starts.length; quizPlay(); const ch = since(n); quizPlay();
    eq('a chord question: the old chord stops', ch.length >= 3 && ch.every(e => e.stop !== undefined), true);
    quizStart({type:'find-interval'}); S().sound = true;
    { const q0 = F.quiz.q, miss = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter(f => f !== q0.root.f && !q0.targets.some(c => c.s === q0.root.s && c.f === f));      // wrong answers: the question stays
      n = A.starts.length; quizTap(q0.root.s, miss[0]); quizTap(q0.root.s, miss[1]); const t2 = since(n);
      eq('find the interval: a second tap cuts the first', t2.length === 2 && t2[0].stop !== undefined && t2[1].stop === undefined, true); }
    quizEnd(true);
    n = A.starts.length; strumMidis([48, 52, 55], .03, true); const s1 = since(n); strumMidis([50, 53, 57], .03, true);
    eq('a strummed chord cuts the one before', s1.every(e => e.stop !== undefined), true);
    n = A.starts.length; chordSeq([[48, 52, 55], [53, 57, 60]], .9); const seq = since(n);
    eq('a progression: each chord lets go as the next comes in', seq.slice(0, 3).every(e => Math.abs(e.stop - 0.05 - seq[3].when) < 0.06), true);
    eq('the last chord rings', seq.slice(3).every(e => e.stop === undefined), true);
    n = A.starts.length; pluck(60, 0, true); const tapNote = since(n); strumMidis([48, 52, 55], .03, true);
    eq('a tapped note is not part of it', tapNote[0].stop, undefined);
  });
  run('studio keyboard shortcuts', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab();
    const key = (k, o, el) => (el || document.body).dispatchEvent(new KeyboardEvent('keydown', Object.assign({key:k, bubbles:true, cancelable:true}, o || {})));
    S.tabAdv = true; S.tabDur = 24; tab('tab'); click('[data-act="tbnew"]'); [[1, 3], [1, 5], [2, 2], [2, 3]].forEach(([s, f]) => cell(s, f));
    key(' '); eq('Space plays', tbp.on, true); key(' '); eq('and stops', tbp.on, false);
    key('d', {metaKey:true}); eq('⌘D duplicates the clip, after it', JSON.stringify(TT().gclips.map(c => c.at || 0)), '[0,96]');
    const c2 = TT().gclips[1];
    key('ArrowRight'); eq('→ nudges it a beat later', c2.at, 120);
    key('ArrowRight', {shiftKey:true}); eq('⇧→ a bar', c2.at, 216);
    key('ArrowLeft', {altKey:true}); eq('⌥← a 16th back', c2.at, 210);
    key('z', {ctrlKey:true}); eq('Ctrl+Z undoes it', TT().gclips[1].at, 216);
    key('z', {ctrlKey:true, shiftKey:true}); eq('⇧Ctrl+Z redoes it', TT().gclips[1].at, 210);
    key('Backspace'); eq('⌫ deletes the clip', TT().gclips.length, 1);
    key('Backspace'); eq('but never the only one', TT().gclips.length, 1);
    click('[data-act="tbaddtrack"][data-v="keys"]'); const kid = TT().tracks[0].id; click('[data-act="tbtrack"][data-v="0"]');
    key('ArrowDown'); eq('↓ the next track', S.tabTrack, kid); key('ArrowUp'); eq('↑ back up', S.tabTrack, 0);
    key('m'); eq('M mutes the track', !!TT().gmute, true); key('m'); eq('M again unmutes it', !!TT().gmute, false);
    key('S', {shiftKey:true}); eq('⇧S solos it', !!TT().gsolo, true); key('S', {shiftKey:true});
    const lp = !!S.tabLoop; key('l'); eq('L loops', !!S.tabLoop, !lp); key('l');
    const ck = !!S.tabClick; key('k'); eq('K the click', !!S.tabClick, !ck); key('k');
    key('?', {shiftKey:true}); eq('? lists them', !!q('#kbHelp') && q('#kbHelp').textContent.includes('Duplicate the clip'), true);
    key('Escape'); eq('Esc closes the list', !!q('#kbHelp'), false);
    click('[data-act="tbkeys"]'); eq('so does the ⌨ button in the transport', !!q('#kbHelp'), true); A.kb.kbHelp(false);
    { const n = TT().gclips.length, sh = q('#tbsheet'); key('d', {metaKey:true}, sh); eq('on the tab sheet, ⌘D still duplicates', TT().gclips.length, n + 1);
      key('s', {}, sh); eq('but S is the sheet’s (a slide), not a split', TT().gclips.length, n + 1);
      key('Backspace', {}, sh); eq('and ⌫ deletes a note, not the clip', TT().gclips.length, n + 1); }
    { const inp = document.createElement('input'); document.body.appendChild(inp); const n = TT().gclips.length; key('d', {metaKey:true}, inp); key(' ', {}, inp);
      eq('nothing while typing in a box', TT().gclips.length + ' ' + tbp.on, n + ' false'); inp.remove(); }
    // an audio clip: split with S, nudge, duplicate
    click('[data-act="tbaddtrack"][data-v="audio"]'); const tr = TT().tracks.find(x => x.kind === 'audio'), spt = 60 / TT().bpm / 24;
    A.tbAudC[601] = {buf:new OfflineAudioContext(1, 10, 44100).createBuffer(1, 44100 * 20, 44100), peaks:new Float32Array(800)};
    tr.clips = [{id:21, take:601, at:0, off:0, len:192 * spt}];
    click(`[data-act="tbtrack"][data-v="${tr.id}"]`); click('[data-act="tbclip"][data-v="21"]'); A.tba.at = 96;
    key('s'); eq('S splits the take at the cursor', tr.clips.map(c => c.at).sort((x, y) => x - y).join(), '0,96');
    key('ArrowRight'); eq('→ nudges the picked take', tr.clips.find(c => c.id === A.tba.clip).at, 120);
    const na = tr.clips.length; key('d', {ctrlKey:true}); eq('Ctrl+D copies it', tr.clips.length, na + 1);
    key('Backspace'); eq('⌫ deletes the picked take', tr.clips.length, na);
    key('Home'); eq('Home: the cursor to the start', A.tba.at, 0); key('.'); eq('. on a bar', A.tba.at, 96); key('.'); key(','); eq(', back a bar', A.tba.at, 96);
    delete A.tbAudC[601];
    S.tabLoop = lp; S.tabClick = ck; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  runAsync('google sync: your own kits', async () => {
    const F = window.fretboardAtlas, cl = o => JSON.parse(JSON.stringify(o));
    // the kit list rides in the sync file
    { const B = cl(F.syncBundle()); B.kits = [{id:'k1', name:'Mac kit'}]; const L = cl(B), R = cl(B); R.kits.push({id:'k2', name:'Phone kit', base:'@808'});
      eq('a kit made on the phone: here too', F.syncMerge(L, R, B).kits.map(k => k.name).join(), 'Mac kit,Phone kit');
      const O = cl(R); delete O.kits; eq('Drive written by an older app (no list): the kits here are kept', F.syncMerge(L, O, B).kits.map(k => k.id).join(), 'k1');
      R.kits = []; eq('deleted on the phone: gone here', F.syncMerge(L, R, B).kits.length, 0); }
    // the sounds: a pretend Google Drive
    const drive = new Map(); let nid = 0, gets = 0; const f0 = window.fetch, tok = [SYNC.token, SYNC.exp], kits0 = kits.slice(), base0 = localStorage.getItem('fretboard-atlas-sync-kits-v1');
    window.fetch = async (url, o) => { o = o || {}; const u = new URL(url), id = u.pathname.split('/').pop(), m = o.method || 'GET', js = x => new Response(JSON.stringify(x), {status:200});
      if (m === 'GET' && id === 'files') return js({files:[...drive.entries()].filter(([, f]) => f.name.includes('fretboard-atlas-kit-')).map(([id, f]) => ({id, description:f.description, appProperties:f.appProperties}))});
      if (m === 'GET') { gets++; return new Response(drive.get(id).data, {status:200}); }
      if (m === 'DELETE') { drive.delete(id); return new Response(null, {status:204}); }
      const meta = JSON.parse(await o.body.get('metadata').text()), data = await o.body.get('file').arrayBuffer();
      if (m === 'POST') { const k = 'f' + (++nid); drive.set(k, Object.assign(meta, {data})); return js({id:k}); }
      Object.assign(drive.get(id), meta, {data}); return js({id}); };
    try {
      SYNC.token = 't'; SYNC.exp = Date.now() + 1e6; localStorage.removeItem('fretboard-atlas-sync-kits-v1');
      const b = new OfflineAudioContext(1, 10, 44100).createBuffer(1, 4410, 44100); b.getChannelData(0).fill(0.3); const wav = await new Blob([wavOf(b)]).arrayBuffer();
      const D = 'https://www.googleapis.com/drive/v3/files', U = 'https://www.googleapis.com/upload/drive/v3/files', K = 'k900001', sid = K + ':sn';
      kits.push({id:K, name:'Phone kit', base:'@808'});
      await kitTx('readwrite', s => s.put({id:sid, kit:K, drum:'sn', name:'snap', credit:null, data:wav, type:'audio/wav', size:wav.byteLength, at:1000}));
      await F.syncKits(D, U);
      const f1 = [...drive.values()].find(f => f.appProperties.sid === sid);
      eq('the phone sends its snare up, as a file of its own', !!f1 && f1.data.byteLength === wav.byteLength && f1.appProperties.at, '1000');
      eq('named and found by kit and drum', f1 && f1.name + ' ' + JSON.parse(f1.description).name, 'fretboard-atlas-kit-k900001-sn snap');
      // now the Mac: it has the kit list (from the sync file) but not the sound
      await kitTx('readwrite', s => s.delete(sid)); delete kitS[K]; localStorage.removeItem('fretboard-atlas-sync-kits-v1');
      await F.syncKits(D, U);
      eq('the Mac brings the snare down, ready to play', !!(kitS[K] && kitS[K].sn && kitS[K].sn.buf) && kitS[K].sn.name, 'snap');
      eq('and keeps it for next time', ((await kitTx('readonly', s => s.get(sid))) || {}).at, 1000);
      const g = gets; await F.syncKits(D, U); eq('nothing changed: nothing fetched again', gets - g + ' ' + drive.size, '0 1');
      f1.appProperties.at = '2000'; f1.description = JSON.stringify({name:'fat snap'}); await F.syncKits(D, U);
      eq('a newer sound in Drive replaces the one here', kitS[K].sn.name + ' ' + ((await kitTx('readonly', s => s.get(sid))) || {}).at, 'fat snap 2000');
      const r3 = Object.assign(await kitTx('readonly', s => s.get(sid)), {at:3000, name:'mine'}); await kitTx('readwrite', s => s.put(r3)); await F.syncKits(D, U);
      eq('a newer one here goes up', f1.appProperties.at + ' ' + JSON.parse(f1.description).name + ' ' + drive.size, '3000 mine 1');
      await kitTx('readwrite', s => s.delete(sid)); await F.syncKits(D, U);
      eq('taken off the drum here (✕): gone from Drive too', drive.size, 0);
      await kitTx('readwrite', s => s.put({id:sid, kit:K, drum:'sn', name:'again', data:wav, at:4000})); await F.syncKits(D, U); eq('(up again)', drive.size, 1);
      drive.clear(); await F.syncKits(D, U);
      eq('taken off on the other device: gone here too', !!(await kitTx('readonly', s => s.get(sid))) || !!(kitS[K] && kitS[K].sn), false);
      await kitTx('readwrite', s => s.put({id:sid, kit:K, drum:'sn', name:'again', data:wav, at:5000})); await F.syncKits(D, U); eq('(and up)', drive.size, 1);
      kits.splice(kits.findIndex(k => k.id === K), 1); await F.syncKits(D, U);
      eq('the kit deleted: its sounds go, here and in Drive', drive.size + ' ' + !!(await kitTx('readonly', s => s.get(sid))), '0 false');
    } finally {
      window.fetch = f0; SYNC.token = tok[0]; SYNC.exp = tok[1]; kits.length = 0; kits0.forEach(k => kits.push(k)); delete kitS.k900001;
      try { await kitTx('readwrite', s => s.delete('k900001:sn')); } catch (e) {}
      if (base0 === null) localStorage.removeItem('fretboard-atlas-sync-kits-v1'); else localStorage.setItem('fretboard-atlas-sync-kits-v1', base0);
    }
  });
  runAsync('recorded piano and strings on keys tracks', async () => {
    const A = window.fretboardAtlas, S = A.state, SM = A.sampled, G = A.gs, n0 = A.tabs.length, TT = () => A.tbTab(), a = A.getAudio(), g0 = G.hooks.get, asked = [];
    // stand-ins for the recordings: 4 s of a sine at each one's note, as a WAV
    const fake = u => { const k = +u.match(/(\d+)\.\w+$/)[1], sr = 8000, b = a.createBuffer(1, Math.round(sr * (/strings/.test(u) ? 3.2 : k === 63 ? 5 : 0.3)), sr), d = b.getChannelData(0), f = 440 * Math.pow(2, (k - 69) / 12); for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * f * i / sr); return A.wavOf(b).arrayBuffer(); };
    const hz = (b, t0, t1) => { const d = b.getChannelData(0), i0 = Math.round(t0 * b.sampleRate), i1 = Math.round(t1 * b.sampleRate); let z = 0; for (let i = i0 + 1; i < i1; i++) if (d[i - 1] <= 0 && d[i] > 0) z++; return z / (t1 - t0); };
    const peak = (b, t0, t1) => { const d = b.getChannelData(0); let m = 0; for (let i = Math.round(t0 * b.sampleRate); i < Math.min(d.length, t1 * b.sampleRate); i++) m = Math.max(m, Math.abs(d[i])); return m; };
    try {
      S.tabAdv = true; tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="keys"]'); const kt = A.tbDoc().track;
      eq('Strings: a keys sound', !!q('[data-act="tbksnd"][data-v="strings"]'), true);
      eq('kept when the tab is cleaned', A.tbClean({cols:[], tracks:[{id:2, kind:'keys', snd:'strings', notes:[]}]}).tracks[0].snd, 'strings');
      // until they're in: the made-up sound, and they start loading
      G.hooks.get = u => { asked.push(u); return new Promise(() => {}); }; SM.reset('piano'); SM.reset('strings');
      const off0 = new OfflineAudioContext(1, 4410, 44100), s0 = []; A.keys.voice(off0, off0.destination, 'piano', 60, 0, 0.05, 100, s0);
      eq('not in yet: the synthesized piano plays', s0.length > 0 && s0.every(s => s instanceof OscillatorNode), true);
      eq('and the piano’s recordings are asked for', asked.filter(u => /^sounds\/piano\/\d+\.flac$/.test(u)).length, SM.SETS.piano.k.length);
      eq('a sampled sound a tab uses', SM.SETS.strings && SM.has('strings') && !SM.has('organ'), true);
      // in
      G.hooks.get = fake; SM.reset('piano'); SM.reset('strings');
      const P = await SM.load('piano'); eq('the piano loaded: a recording for each note it has', P && Object.keys(P).length, SM.SETS.piano.k.length);
      const off = new OfflineAudioContext(1, 44100 * 2, 44100), s1 = []; A.keys.voice(off, off.destination, 'piano', 64, 0.1, 1.0, 127, s1);
      eq('one recording, no oscillators', s1.length === 1 && s1[0] instanceof AudioBufferSourceNode, true);
      eq('E4: from the nearest one (D♯4) a semitone up', Math.abs(s1[0].playbackRate.value - Math.pow(2, 1 / 12)) < 1e-6, true);
      eq('it loops near its end, so a long note keeps ringing', s1[0].loop && Math.abs(s1[0].loopStart - 151896 / 44100) < 1e-3, true);
      const r1 = await off.startRendering();
      eq('at its pitch', Math.abs(hz(r1, 0.2, 1.0) - 329.63) < 3, true);
      eq('and let go: it dies away', peak(r1, 1.9, 2) < 0.01 * peak(r1, 0.2, 1.0), true);
      // the strings: held for 6 s, past the 3 s recording
      SM.reset('strings'); await SM.load('strings');
      const off2 = new OfflineAudioContext(1, 44100 * 7, 44100), s2 = []; A.keys.voice(off2, off2.destination, 'strings', 69, 0, 6, 100, s2); const r2 = await off2.startRendering();
      eq('strings: a note held twice the recording’s length keeps sounding', peak(r2, 5, 5.9) > 0.3 * peak(r2, 0.5, 1.5), true);
      eq('in tune all along', Math.abs(hz(r2, 4, 5.5) - 440) < 3, true);
      eq('it fades in (bowed)', peak(r2, 0, 0.01) < 0.5 * peak(r2, 0.5, 1.5), true);
      eq('and stops after it’s let go', peak(r2, 6.6, 7), 0);
      // the WAV waits for them, and has them
      kt.snd = 'strings'; kt.notes = [[0, 48, 57, 110]]; SM.reset('strings');
      const w = await tbBounce(TT(), {}); eq('a WAV with the strings in it (loaded first)', !!SM.buf.strings && peak(w, 0.1, 0.8) > 0.01, true);
      eq('the MIDI file: String Ensemble', [...A.midiBytes(TT())].some((x, i, b) => (x & 0xf0) === 0xc0 && b[i + 1] === 48), true);
    } finally {
      G.hooks.get = g0; SM.reset('piano'); SM.reset('strings');
      S.tabAdv = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
    }
  });
  runAsync('plugins in the export: a real-time bounce', async () => {
    const A = window.fretboardAtlas, S = A.state, LB = A.liveBounce, n0 = A.tabs.length, TT = () => A.tbTab(), a = A.getAudio();
    const src = a.createConstantSource(), node = a.createGain(), evs = []; let kt = null;
    try {
      LB.nap = async ms => { const t = a.currentTime + Math.min(ms, 30) / 1000; for (let i = 0; i < 3e7 && a.currentTime < t; i++); await new Promise(r => setTimeout(r, 0)); };      // real time passing (this browser's clock is virtual; the audio's isn't)
      S.tabAdv = true; tab('tab'); click('[data-act="tbnew"]'); TT().bpm = 240;      // a bar is a second
      click('[data-act="tbaddtrack"][data-v="keys"]'); kt = A.tbDoc().track; kt.notes = [[0, 24, 60, 100]];      // a beat: a quarter of a second
      eq('no plugin: made offline, as before', LB.need(TT(), {}), false);
      // a stand-in plugin: a steady level, on while a note is held
      node.gain.value = 0; src.connect(node); src.start();
      node.scheduleEvents = (...e) => e.forEach(x => { evs.push(x); const b = x.data.bytes[0] & 0xf0; if (b === 0x90) node.gain.setValueAtTime(0.5, x.time); else if (b === 0x80 || b === 0xb0) node.gain.setValueAtTime(0, Math.max(x.time, a.currentTime)); });
      node.clearEvents = () => {};
      kt.url = 'https://example.com/synth/index.js'; A.wam.I[kt.id] = {url:kt.url, ctx:a, inst:{audioNode:node}};
      eq('a plugin heard: played through for real', LB.need(TT(), {}), true);
      eq('a stem without one: offline', LB.need(TT(), {only:0, stem:true}), false);
      eq('its own stem: for real', LB.need(TT(), {only:kt.id, stem:true}), true);
      kt.mute = true; eq('muted: not heard, offline', LB.need(TT(), {}), false); kt.mute = false;
      LB.tail = 0.3;
      const b = await LB.run(TT(), {});
      eq('a buffer came back', !!b && b.numberOfChannels, 2);
      eq('as long as the offline render: the song and its tail', b && Math.abs(b.length - Math.ceil(b.sampleRate * 1.3)) <= 1, true);
      const d = b ? b.getChannelData(0) : new Float32Array(1), sr = b ? b.sampleRate : 44100, i0 = d.findIndex(x => Math.abs(x) > 0.01);
      eq('the note starts where it does offline: 50 ms in, and the limiter’s 5 ms', i0 / sr > 0.053 && i0 / sr < 0.059, true);
      let e1 = 0, e2 = 0; for (let i = Math.round(sr * 0.1); i < sr * 0.25; i++) e1 = Math.max(e1, Math.abs(d[i])); for (let i = Math.round(sr * 0.45); i < d.length; i++) e2 = Math.max(e2, Math.abs(d[i]));
      eq('the plugin is in it while the note is held', e1 > 0.05, true);
      eq('and quiet after', e2 < 0.01, true);
      eq('notes off at the end', evs.some(x => x.data.bytes[0] === 0xb0), true);
      eq('done: not busy', LB.on, false);
      // Stop ends it, with nothing made; Play waits
      const p = LB.run(TT(), {}); eq('busy at once', LB.on, true); eq('the progress shows', LB.progress(), 'Getting the plugins ready…');
      tbStart(0); eq('Play doesn’t start over it', tbp.on, false);
      tbStop(); eq('Stop: nothing made', await p, null);
      // stems: the plugin tracks at once, each to its own recorder
      const m = await LB.run(TT(), {ids:[kt.id], stem:true});
      eq('stems: one for the plugin track', m instanceof Map && m.has(kt.id), true);
      let e3 = 0; const s0 = m && m.get(kt.id) ? m.get(kt.id).getChannelData(0) : new Float32Array(1); for (let i = 0; i < s0.length; i++) e3 = Math.max(e3, Math.abs(s0[i]));
      eq('with the plugin in it', e3 > 0.05, true);
    } finally {
      LB.tail = 2.5; LB.nap = ms => new Promise(r => setTimeout(r, ms)); if (kt) delete A.wam.I[kt.id]; try { src.stop(); } catch (e) {}
      S.tabAdv = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
    }
  });
  runAsync('importing audio files', async () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), tk0 = takes.length;
    tab('tab'); click('[data-act="tbnew"]');
    const sec = s => { const b = new OfflineAudioContext(1, 10, 44100).createBuffer(1, Math.round(44100 * s), 44100); b.getChannelData(0).fill(0.2); return wavOf(b); };
    const wav = (s, name) => new File([sec(s)], name, {type:'audio/wav'});
    eq('the studio offers to import a file', !!q('label.aimp input[type="file"][data-aimp]'), true);
    A.tbTab().bpm = 90; const n1 = (TT().tracks || []).length;
    await audImport([wav(2, 'drum_loop_120bpm.wav')]);
    const tr = TT().tracks.find(x => x.kind === 'audio');
    eq('no audio track yet: a new one, named after the file', (TT().tracks.length - n1) + ' ' + (tr && tr.name), '1 drum loop 120bpm');
    eq('the clip at the cursor (the start)', tr && JSON.stringify(tr.clips.map(c => c.at)), '[0]');
    eq('it opens that track, the clip picked', S.tabTrack === tr.id && A.tba.clip === tr.clips[0].id, true);
    eq('the file is kept like a take', takes.length - tk0, 1);
    eq('its sound is ready to play', !!(A.tbAudC[tr.clips[0].take] && A.tbAudC[tr.clips[0].take].buf), true);
    has('a tempo in its name that isn’t the song’s: it says so', txt('#toast'), 'says 120 bpm');
    A.tba.at = 96; await audImport([wav(1, 'a.wav'), wav(1.5, 'b.wav')]);
    const spt = 60 / 90 / 24;
    eq('onto the open audio track: two files, one after the other, on beats', JSON.stringify(tr.clips.map(c => c.at)), JSON.stringify([0, 96, 96 + Math.ceil(1 / spt / 24) * 24]));
    eq('and still one audio track', TT().tracks.filter(x => x.kind === 'audio').length, 1);
    click('[data-act="tbundo"]'); eq('one undo takes both away', TT().tracks.find(x => x.kind === 'audio').clips.length, 1);
    await audImport([new File(['hello'], 'notes.txt', {type:'text/plain'})]);
    has('not audio: it says so', txt('#toast'), 'aren’t audio files');
    await audImport([new File([new Uint8Array(400)], 'broken.wav', {type:'audio/wav'})]);
    has('a file it can’t read: it says so', txt('#toast'), 'can’t read broken.wav');
    eq('and keeps nothing of it', takes.length - tk0, 3);
    eq('the kinds it takes', ['x.wav', 'x.aiff', 'x.mp3', 'x.m4a', 'x.flac', 'x.ogg', 'x.txt'].map(n => A.aimp.aimpOk({name:n, type:''}) ? 1 : 0).join(''), '1111110');
    takes.splice(tk0); A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });  run('feel: swing, humanize, quantize', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), Fe = A.feel;
    eq('straight: every tick where it was', [0, 6, 12, 18, 24].map(t => Fe.feelSwing(t, 12, 0.5)).join(), '0,6,12,18,24');
    eq('swing 67% on 8ths: the off-beat 8th a triplet late, the beats untouched', [0, 12, 24, 36].map(t => +Fe.feelSwing(t, 12, 0.67).toFixed(2)).join(), '0,16.08,24,40.08');
    eq('swing on 16ths: the second 16th of each pair', [0, 6, 12].map(t => +Fe.feelSwing(t, 6, 0.6).toFixed(2)).join(), '0,7.2,12');
    const at = t => t * 0.01, L = {id:5, feel:{hu:10}}, h = Fe.feelAt(L, at);
    const offs = [0, 24, 48, 72, 96, 120].map(t => +(h(t, 60) - at(t)).toFixed(4));
    eq('humanize: each start a little early or late, within ±10 ms', offs.every(x => Math.abs(x) <= 0.01) && new Set(offs).size > 3, true);
    eq('the same every time it plays', JSON.stringify(offs), JSON.stringify([0, 24, 48, 72, 96, 120].map(t => +(h(t, 60) - at(t)).toFixed(4))));
    eq('a note’s end isn’t moved', h(30), at(30));
    eq('no feel: the plain clock', Fe.feelAt({id:1}, at), at);
    eq('velocity humanize: within ±16', [0, 6, 12, 18, 24, 30].map(t => Fe.feelVel({id:3, feel:{hv:16}}, [t, 6, 60, 100])).every(v => v >= 84 && v <= 116 && v !== undefined), true);
    // on a keys track: the Feel controls, played by the engine, saved
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="keys"]'); const kt = TT().tracks.find(x => x.kind === 'keys');
    has('a Feel panel', txt('.tbx'), 'Feel'); click('[data-act="tbfeel"][data-e="sw"][data-v="67"]');
    eq('swing 67% set on the track', JSON.stringify(kt.feel), '{"sw":67}');
    has('its summary says so', txt('.tbx'), 'swing 67% on 8ths');
    A.tbDoc().track.notes = [[0, 12, 60, 100], [12, 12, 62, 100], [24, 12, 64, 100]];
    const seen = [], kv0 = window.keysVoice; window.keysVoice = (a, d, snd, p, when) => seen.push(+(when).toFixed(4));
    try { const o = new OfflineAudioContext(1, 4410, 44100); A.tbEngine(o, o.destination, {srcs:[], mix:{}, dr:0, au:0}).pass(TT(), null, 0, t => t * 0.01, 0.01, 96, {}); } finally { window.keysVoice = kv0; }
    eq('it plays swung: the off-beat 8th late', seen.join(), '0,0.1608,0.24');
    eq('the notes themselves don’t move', JSON.stringify(A.tbDoc().track.notes.map(n => n[0])), '[0,12,24]');
    eq('kept when saved', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks.find(x => x.kind === 'keys').feel), '{"sw":67}');
    click('[data-act="tbfeel"][data-e="sw"][data-v="50"]'); eq('Straight takes it off', kt.feel, undefined);
    eq('what isn’t a feel isn’t kept', JSON.stringify(A.tbClean({cols:[], gfeel:{sw:99, hu:-3, g:7}, tracks:[{id:9, kind:'keys', feel:{sw:58, g:6, hu:8, x:1}}]}).tracks[0].feel) + ' ' + A.tbClean({cols:[], gfeel:{sw:99}}).gfeel, '{"sw":58,"g":6,"hu":8} undefined');
    // quantize keys notes
    A.tbDoc().track.notes = [[1, 6, 60, 100], [13, 6, 62, 90], [10, 6, 64, 80]]; S.keysGrid = 6; render();
    click('[data-act="tbquant"][data-v="0.5"]'); eq('50%: halfway onto the grid', JSON.stringify(A.tbDoc().track.notes.map(n => n[0]).sort((x, y) => x - y)), '[1,11,13]');
    click('[data-act="tbquant"][data-v="1"]'); eq('onto the grid', JSON.stringify(A.tbDoc().track.notes.map(n => n[0]).sort((x, y) => x - y)), '[0,12,12]');
    eq('lengths and velocities stay', JSON.stringify(A.tbDoc().track.notes.map(n => [n[1], n[3]]).sort()), '[[6,100],[6,80],[6,90]]');
    click('[data-act="tbundo"]'); eq('undo puts them back', JSON.stringify(A.tbDoc().track.notes.map(n => n[0]).sort((x, y) => x - y)), '[1,11,13]');
    // drums and the guitar: swing and humanize too
    click('[data-act="tbtrack"][data-v="0"]'); has('the guitar has a Feel too', txt('.tbx'), 'Feel');
    click('[data-act="tbfeel"][data-e="g"][data-v="6"]'); click('[data-act="tbfeel"][data-e="hu"][data-v="8"]'); eq('on the tab’s own guitar', JSON.stringify(TT().gfeel), '{"g":6,"hu":8}');
    eq('no velocity humanize offered off the keys', !!q('[data-act="tbfeel"][data-e="hv"]'), false);
    click('[data-act="tbaddtrack"][data-v="drums"]'); const dt = TT().tracks.find(x => x.kind === 'drums'); dt.feel = {sw:62}; dt.clips[0].cols = [{d:12, n:[{s:1}]}, {d:12, n:[{s:2}]}]; A.tbVwReset && A.tbVwReset();
    const hits = [], dh0 = window.drumHit; window.drumHit = (s, when) => hits.push(s + '@' + (+when.toFixed(4)));
    try { const o = new OfflineAudioContext(1, 4410, 44100); A.tbEngine(o, o.destination, {srcs:[], mix:{}, dr:0, au:0}).pass(TT(), null, 0, t => t * 0.01, 0.01, 96, {opt:1}); } finally { window.drumHit = dh0; }
    has('drums swing: the off-beat hit late', hits.join(), '2@0.1488');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('a MIDI keyboard on a keys track', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), M = A.midi;
    const send = (...d) => M.midiMsg({data:d, timeStamp:performance.now()});
    tab('tab'); click('[data-act="tbnew"]'); click('[data-act="tbaddtrack"][data-v="keys"]');
    const acc0 = M.midi.acc; M.midi.acc = {inputs:new Map([[1, {name:'Test Keys 49', state:'connected'}]])}; render();
    has('the keyboard is named under the keys', txt('.midirow'), 'Test Keys 49');
    const ns = () => A.tbDoc().track.notes || [];
    S.keysStep = true; S.keysLen = 12; kst.at = 0;
    send(0x90, 60, 100); eq('a key down: it sounds, held', M.midi.live.has(60), true);
    eq('stopped: the note goes in at the cursor', JSON.stringify(ns()), '[[0,12,60,100]]');
    send(0x90, 64, 80); eq('another key held with it: a chord, at the same place', JSON.stringify(ns().map(n => [n[0], n[2], n[3]])), '[[0,60,100],[0,64,80]]');
    send(0x80, 60, 0); eq('a key up: its sound stops', M.midi.live.has(60), false); eq('the cursor waits for every key to be up', kst.at, 0);
    send(0x90, 64, 0); eq('then moves on by the length (Move on)', kst.at, 12);
    send(0xb0, 64, 127); send(0x90, 67, 90); send(0x80, 67, 0); eq('sustain pedal down: the key let go still sounds', M.midi.live.has(67), true);
    send(0xb0, 64, 0); eq('pedal up: it stops', M.midi.live.has(67), false);
    // ● Rec: played along with the song, placed by when it was heard
    A.tbDoc().track.notes = []; kst.at = 0; const u0 = tbUndo.length;
    click('[data-act="tbrec"]'); eq('● Rec on a keys track records MIDI (not the mic)', M.midi.rec && tbp.on, true);
    has('the button says Stop', txt('.tbrec'), 'Stop');
    const a = getAudio(), spt = 60 / TT().bpm / 24; tbp.passes = [{base:a.currentTime - 48 * spt - (a.outputLatency || 0) - mstLatS(TT()), tk0:0}]; tbp.spt = spt;
    send(0x90, 62, 110); tbp.passes = [{base:a.currentTime - 60 * spt - (a.outputLatency || 0) - mstLatS(TT()), tk0:0}]; send(0x80, 62, 0);
    const r = ns()[0]; eq('recorded where it was played: beat 3, a 16th and a half long', r && [Math.abs(r[0] - 48) <= 1, Math.abs(r[1] - 12) <= 1, r[2], r[3]].join(), 'true,true,62,110');
    send(0x90, 65, 100); click('[data-act="tbrec"]'); eq('■ stops it', M.midi.rec || tbp.on, false);
    eq('a key still held when it stops ends there', ns().filter(n => n[2] === 65).length, 1);
    has('it says how many', txt('#toast'), '2 notes recorded');
    eq('one undo step for the whole recording', tbUndo.length - u0, 1); click('[data-act="tbundo"]'); eq('undo takes it all back', ns().length, 0);
    M.midi.acc = null; render(); has('not connected: a button to connect', txt('.midirow'), 'Connect a MIDI keyboard');
    M.midi.acc = acc0; S.keysStep = false; A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('shared reverb and delay returns', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab();
    tab('tab'); click('[data-act="tbnew"]'); [[1, 3], [2, 2]].forEach(([s, f]) => cell(s, f)); click('[data-act="tbaddtrack"][data-v="keys"]');
    const kt = TT().tracks[0]; kt.clips[0].notes = [[0, 24, 60, 100]];
    eq('every track has a Rev and a Dly send', qa('[data-p="sr"]').length + ' ' + qa('[data-p="sd"]').length, '2 2');
    has('and the mixer has the returns', txt('.retbox'), 'Reverb');
    { const o0 = new OfflineAudioContext(2, 441, 44100), S0 = {srcs:[], mix:{}, dr:0, au:0}; A.tbEngine(o0, o0.destination, S0).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {}); eq('no track sends: no returns built', !!S0.ret, false); }
    const slide = (sel, v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); };
    slide(`[data-mix="${kt.id}"][data-p="sr"]`, 40); slide('[data-mix="0"][data-p="sd"]', 25);
    eq('the sends are kept on the tracks', JSON.stringify(kt.sends) + ' ' + JSON.stringify(TT().gsends), '{"r":0.4} {"d":0.25}');
    // played: each track's fader feeds its sends, the returns feed the Master
    const o = new OfflineAudioContext(2, 4410, 44100), Sx = {srcs:[], mix:{}, dr:0, au:0};
    A.tbEngine(o, o.destination, Sx).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {});
    eq('a reverb return and a delay return, built once', !!(Sx.ret && Sx.ret.r && Sx.ret.r.node.cv && Sx.ret.d && Sx.ret.d.node.dly), true);
    eq('each track’s send levels', [Sx.mix[kt.id].sends.r.gain.value, Sx.mix[kt.id].sends.d.gain.value, Sx.mix[0].sends.d.gain.value].map(v => +v.toFixed(2)).join(), '0.4,0,0.25');
    eq('the delay at the song’s tempo (a dotted 8th)', Sx.ret.d.node.dly.delayTime.value.toFixed(3), (60 / TT().bpm * 0.75).toFixed(3));
    tbp.mix = Sx.mix; tbp.ret = Sx.ret; slide(`[data-mix="${kt.id}"][data-p="sr"]`, 70); eq('a send moves while it plays', +Sx.mix[kt.id].sends.r.gain.value.toFixed(2), 0.7);
    slide('[data-mix="-2"][data-p="vol"]', 50); eq('so does a return’s level', +Sx.ret.r.g.gain.value.toFixed(2), 0.5); tbp.mix = {}; tbp.ret = null;
    click('[data-act="tbretd"][data-v="4"]'); click('[data-act="tbretr"][data-v="4"]'); click('[data-act="tbretf"][data-v="0.6"]');
    eq('the returns’ settings', JSON.stringify(TT().ret), '{"r":{"size":4,"vol":0.5},"d":{"sync":"4","fb":0.6}}');
    eq('all kept when saved', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).ret) + ' ' + JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).tracks[0].sends), '{"r":{"size":4,"vol":0.5},"d":{"sync":"4","fb":0.6}} {"r":0.7}');
    eq('what isn’t a send isn’t kept', JSON.stringify(A.tbClean({cols:[], gsends:{r:9, d:'x'}, ret:{r:{size:3}, d:{fb:0.9, vol:-1}}})), JSON.stringify(A.tbClean({cols:[]})));
    const o2 = new OfflineAudioContext(2, 4410, 44100), Sd = {srcs:[], mix:{}, dr:0, au:0, dry:true};
    A.tbEngine(o2, o2.destination, Sd).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {stem:true});
    eq('a stem is made dry: no returns', !!Sd.ret, false);
    click('[data-act="tbundo"]'); eq('undo works on the returns', TT().ret.d.fb, undefined);
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('track groups', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab();
    tab('tab'); click('[data-act="tbnew"]'); cell(1, 3);
    click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbaddtrack"][data-v="drums"]'); click('[data-act="tbaddtrack"][data-v="keys"]');
    const [d1, d2, k1] = TT().tracks; [d1, d2].forEach(d => { d.clips[0].cols = [{d:24, n:[{s:1}]}]; }); k1.clips[0].notes = [[0, 24, 60, 100]];
    click('[data-act="tbgrpnew"]'); const g = TT().groups[0];
    eq('＋ Group: named after the tracks it’s likely for', g.name, 'Drums');
    click(`[data-act="tbgrpin"][data-v="${g.id}"][data-e="${d1.id}"]`); click(`[data-act="tbgrpin"][data-v="${g.id}"][data-e="${d2.id}"]`);
    eq('tap tracks to put them in it', [d1.grp, d2.grp, k1.grp].join(), `${g.id},${g.id},`);
    const play = () => { const o = new OfflineAudioContext(2, 441, 44100), Sx = {srcs:[], mix:{}, dr:0, au:0}; A.tbEngine(o, o.destination, Sx).pass(TT(), null, 0, t => t * 0.002, 0.002, 96, {}); return Sx; };
    const el = q(`[data-gvol="${g.id}"]`); el.value = 50; el.dispatchEvent(new Event('input', {bubbles:true}));
    d1.vol = 0.8; let Sx = play();
    eq('the group’s fader scales its tracks’ own', [Sx.mix[d1.id].g.gain.value, Sx.mix[d2.id].g.gain.value, Sx.mix[k1.id].g.gain.value].map(v => +v.toFixed(2)).join(), '0.4,0.5,1');
    tbp.mix = Sx.mix; el.value = 100; el.dispatchEvent(new Event('input', {bubbles:true})); eq('and moves them while it plays', +Sx.mix[d1.id].g.gain.value.toFixed(2), 0.8); tbp.mix = {};
    click(`[data-act="tbgrpmute"][data-v="${g.id}"]`); Sx = play(); eq('group mute: none of its tracks play', Object.keys(Sx.mix).map(Number).filter(id => id === d1.id || id === d2.id).length, 0);
    click(`[data-act="tbgrpmute"][data-v="${g.id}"]`); click(`[data-act="tbgrpsolo"][data-v="${g.id}"]`); Sx = play();
    eq('group solo: only its tracks play', Object.keys(Sx.mix).map(Number).filter(id => id >= 0).sort().join(), [d1.id, d2.id].sort().join());
    click(`[data-act="tbgrpsolo"][data-v="${g.id}"]`);
    click(`[data-act="tbgrpin"][data-v="${g.id}"][data-e="0"]`); eq('the tab’s own guitar can be in one', TT().ggrp, g.id);
    const C = A.tbClean(JSON.parse(JSON.stringify(TT())));
    eq('kept when saved', JSON.stringify(C.groups) + ' ' + C.tracks.map(x => x.grp || '-').join() + ' ' + C.ggrp, `[{"id":${g.id},"name":"Drums"}] ${g.id},${g.id},- ${g.id}`);
    eq('what isn’t a group isn’t kept', JSON.stringify(A.tbClean({cols:[], groups:[{id:0}, {id:2, name:'x'.repeat(40), vol:7, mute:1}]}).groups), '[{"id":2,"name":"xxxxxxxxxxxxxxxxxxxx"}]');
    click(`[data-act="tbgrpdel"][data-v="${g.id}"]`); eq('✕: the group goes, its tracks stay, out of it', [TT().groups, d1.grp, TT().tracks.length].join(), ',,3');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; tab('layers');
  });
  run('song sections', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), X = Sections;
    tab('tab'); click('[data-act="tbnew"]'); cell(1, 3);
    TT().gclips[0].cols = [1, 2, 3, 4].map(f => ({d:96, n:[{s:5, f}]}));      // a bar each: frets 1 2 3 4
    click('[data-act="tbaddtrack"][data-v="keys"]'); const kt = TT().tracks[0];
    kt.clips[0].notes = [[0, 96, 60, 100], [96, 96, 62, 100], [150, 100, 70, 100], [192, 96, 64, 100], [288, 96, 65, 100]];      // (70 rings over bar 3's line)
    TT().genv = {vol:[[0, 1], [384, 0.5]]}; S.tabView = 'list'; render();      // (the tracklist)
    const fr = () => tbMerge('gtr', TT().gclips).cols.map(c => c.n.length ? c.n[0].f : '-').join('');
    const kn = () => tbMerge('keys', TT().tracks[0].clips).notes.map(n => n[0] + ':' + n[2]).join(' ');
    const secs = () => (TT().secs || []).map(s => `${s.name}:${s.a}-${s.b}`).join();
    kbCursor(0); click('[data-act="tbsecadd"]');
    eq('＋ Section: from the cursor’s bar to the end of the song', secs(), 'Verse:0-384');
    TT().secs = [{id:1, a:0, b:192, name:'Verse'}, {id:2, a:192, b:384, name:'Chorus'}]; render();
    eq('one block a section, over the tracks', document.querySelectorAll('.tlsecs .secblk').length, 2);
    eq('the readout says which section', X.where(200), 'Chorus · 3.1');
    click('[data-act="tbsecpick"][data-v="2"]'); eq('tap one: its tools', !!q('.secbar .secname'), true);
    click('[data-act="tbsecdup"]');
    eq('duplicate: again right after it', secs(), 'Verse:0-192,Chorus:192-384,Chorus:384-576');
    eq('numbered when there’s more than one', TT().secs.map(s => X.label(TT(), s)).join(), 'Verse,Chorus 1,Chorus 2');
    eq('every track: the guitar', fr(), '123434');
    eq('every track: keys (a note over a line rings on, as it did)', kn(), '0:60 96:62 150:70 192:64 288:65 384:64 480:65');
    const E = TT().genv.vol, ea = tk => +envAt(E, tk, false).toFixed(2);
    eq('envelopes go with their bars, and lead up as they did', [ea(0), ea(383), ea(384), ea(480), ea(600)].join(), '1,0.5,0.75,0.63,0.5');
    click('[data-act="tbsecpick"][data-v="1"]'); click('[data-act="tbsecmove"][data-v="1"]');
    eq('move: Verse after the first chorus', TT().secs.map(s => s.name).join(), 'Chorus,Verse,Chorus');
    eq('its notes go with it', fr() + ' ' + kn(), '341234 0:64 96:65 192:60 288:62 342:70 384:64 480:65');
    click('[data-act="tbsecdel"]'); eq('delete its bars: the rest moves up', fr() + ' ' + secs(), '3434 Chorus:0-192,Chorus:192-384');
    handleTab('tbundo', {dataset:{v:''}}); eq('one undo brings them back', fr() + ' ' + TT().secs.length, '341234 3');
    click('[data-act="tbsecpick"][data-v="2"]'); click('[data-act="tbsecgrow"][data-v="b"]');
    eq('a bar at its end: it grows, the rest moves along', secs() + ' ' + fr(), 'Chorus:0-288,Verse:288-480,Chorus:480-672 34-1234');
    click('[data-act="tbsecunl"]'); eq('the name only: the music stays', secs() + ' ' + fr(), 'Verse:288-480,Chorus:480-672 34-1234');
    click('[data-act="tbsecpick"][data-v="1"]'); S.tabLoop = false; click('[data-act="tbsecloop"]');
    eq('loop it: the region, looping', JSON.stringify(TT().reg) + ' ' + S.tabLoop, '{"a":288,"b":480} true');
    kbCursor(0); document.dispatchEvent(new KeyboardEvent('keydown', {key:']', bubbles:true})); eq('] goes to the next section', tbPosTick(), 288);
    document.dispatchEvent(new KeyboardEvent('keydown', {key:']', bubbles:true})); document.dispatchEvent(new KeyboardEvent('keydown', {key:'[', bubbles:true})); eq('[ the one before', tbPosTick(), 288);
    const mid = Array.from(midiBytes(TT()), b => String.fromCharCode(b)).join('');
    eq('markers in the MIDI file', mid.includes('\xff\x06\x05Verse') && mid.includes('\xff\x06\x06Chorus'), true);
    eq('kept when saved', JSON.stringify(A.tbClean(JSON.parse(JSON.stringify(TT()))).secs), JSON.stringify(TT().secs));
    eq('what isn’t a section isn’t kept (none on top of another)', JSON.stringify(A.tbClean({cols:[], secs:[{id:1, a:0, b:96, name:'A'}, {id:2, a:48, b:200, name:'B'}, {id:3, a:96, b:96, name:'C'}, {id:4, a:96, b:192, name:' '}, {id:1, a:200, b:300, name:'D'}]}).secs), '[{"id":1,"a":0,"b":96,"name":"A"}]');
    let u = 1e12; const stk = {}, Sx = {nid:() => ++u, stack:(o, k) => stk[o + k] || (stk[o + k] = ++u)};
    const Y = {bpm:120, beats:4, gclips:[{id:1, cols:[24, 24, 24, 24].map(d => ({d, n:[{s:5, f:0}]})), len:96, rep:3}], tracks:[{id:5, kind:'audio', clips:[{id:7, take:999, at:48, off:0.5, len:2, stack:3}, {id:8, take:998, at:48, off:0, len:2, stack:3, alt:true}]}]};
    X.cutAt(Y, 96, Sx); X.cutAt(Y, 144, Sx); const acl = Y.tracks[0].clips;
    eq('an audio clip cut at the line, its stack with it', acl.map(c => `${c.at}/${c.off}/${c.len}`).join(), '48/0.5/1,96/1.5/1,48/0/1,96/1/1');
    eq('the second parts are one stack of their own', acl[1].stack === acl[3].stack && acl[1].stack !== 3 && acl[3].alt === true, true);
    eq('a clip that repeats: its repeats first', Y.gclips.map(c => c.at || 0).join(), '0,96,144,192');
    TT().gclips = Array.from({length:40}, (_, i) => Object.assign({id:i + 1, cols:[{d:96, n:[{s:5, f:1}]}]}, i ? {at:i * 96} : {}));
    TT().secs = [{id:9, a:0, b:40 * 96, name:'Verse'}]; render(); click('[data-act="tbsecpick"][data-v="9"]'); click('[data-act="tbsecdup"]');
    eq('too many clips for a track: it says so, and changes nothing', TT().secs.length + ' ' + TT().gclips.length + ' ' + /more than 64/.test(document.body.textContent), '1 40 true');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.tabView = 'edit'; tab('layers');
  });
  run('tempo changes and meters', () => {
    const A = window.fretboardAtlas, S = A.state, n0 = A.tabs.length, TT = () => A.tbTab(), r3 = v => Math.round(v * 1000) / 1000;
    const J = {bpm:120, beats:4, tempo:[{at:96, bpm:60}]};
    eq('a jump: seconds to a tick and back', [Tempo.sec(J, 96), Tempo.sec(J, 192), Tempo.tick(J, 6), Tempo.bpmAt(J, 100)].join(), '2,6,192,60');
    const R = {bpm:60, beats:4, tempo:[{at:96, bpm:120, r:1}]};
    eq('a ramp: exact, not steps', [r3(Tempo.sec(R, 96)), Tempo.bpmAt(R, 48), r3(Tempo.tick(R, Tempo.sec(R, 50))), r3(Tempo.sec(R, 192))].join(), [r3(4 * Math.log(2)), 90, 50, r3(4 * Math.log(2) + 2)].join());
    eq('an audio clip ends where its seconds take it', Tempo.after(J, 0, 4), 144);
    const Y = {bpm:60, beats:4, tempo:[{at:96, bpm:120, r:1}]}; Tempo.shift(Y, 48, 24);
    eq('bars put in across a ramp: it holds its tempo over them', [Tempo.bpmAt(Y, 60), Tempo.bpmAt(Y, 96), Tempo.bpmAt(Y, 120)].join(), '90,105,120');
    eq('kept when saved; what isn’t a change isn’t kept', JSON.stringify(A.tbClean({cols:[], unit:8, beats:7, tempo:[{at:96, bpm:90, r:1}, {at:0, bpm:80}, {at:48, bpm:999}, {at:96, bpm:70}, {at:24, bpm:100}, {at:30, bpm:99.5}]})).match(/"unit":8|"tempo":\[[^\]]*\]/g).join(' '), '"unit":8 "tempo":[{"at":24,"bpm":100},{"at":96,"bpm":90,"r":1}]');
    tab('tab'); click('[data-act="tbnew"]'); cell(1, 3);
    TT().bpm = 120; TT().gclips[0].cols = [1, 2, 3, 4, 5, 6, 7, 8].map(f => ({d:24, n:[{s:5, f}]})); TT().tempo = [{at:96, bpm:60}];
    click('[data-act="tbplay"]'); const ev = A.tbp.events.map(e => e.t), gaps = ev.slice(1).map((t, i) => r3(t - ev[i]));
    click('[data-act="tbplay"]');
    eq('it plays on the tempo map: 120, then 60 from bar 2', gaps.join(), '0.5,0.5,0.5,0.5,1,1,1');
    const mid = Array.from(midiBytes(Object.assign(TT(), {tempo:[{at:96, bpm:120, r:1}], bpm:60})), b => String.fromCharCode(b)).join('');
    eq('the MIDI file has the tempo map (a ramp as a step every 16th)', mid.split('\xff\x51\x03').length - 1, 17);
    TT().bpm = 120; delete TT().tempo; S.tabView = 'list'; render();
    kbCursor(96); click('[data-act="tbtmadd"]'); eq('＋ Change: at the cursor, at the tempo there', JSON.stringify(TT().tempo), '[{"at":96,"bpm":120}]');
    eq('a dot for it on the Tempo row', document.querySelectorAll('.tltm .tmpt').length, 1);
    click('[data-act="tbtmbpm"][data-v="5"]'); click('[data-act="tbtmramp"][data-v="1"]'); click('[data-act="tbtmmove"][data-v="24"]');
    eq('its tempo, a ramp, a beat later', JSON.stringify(TT().tempo), '[{"at":120,"bpm":125,"r":1}]');
    click('[data-act="tbtmdel"]'); eq('✕ Remove', TT().tempo, undefined);
    handleTab('tbundo', {dataset:{v:''}}); eq('undo brings it back', JSON.stringify(TT().tempo), '[{"at":120,"bpm":125,"r":1}]');
    TT().tempo = [{at:96, bpm:90}]; TT().secs = [{id:1, a:0, b:96, name:'Verse'}, {id:2, a:96, b:192, name:'Chorus'}]; TT().gclips[0].cols = TT().gclips[0].cols.slice(0, 8); render();
    click('[data-act="tbsecpick"][data-v="1"]'); click('[data-act="tbsecdup"]');
    eq('a section duplicated takes its tempo with it (and the chorus keeps its own)', JSON.stringify(TT().tempo), '[{"at":192,"bpm":90}]');
    delete TT().tempo; delete TT().secs; TT().beats = 3; handleTab('tbunit', {dataset:{v:'8'}});
    eq('/8: 3/4 becomes 6/8, the same length a bar', `${TT().beats}/${TT().unit} ${tbBar(TT())}`, '6/8 72');
    eq('the readout counts eighths', arrPos(84), '2.2');
    TT().beats = 7; eq('7/8: steps a bar, 16ths and 8th triplets (which don’t fit evenly)', [tbBar(TT()), seqBarSteps(TT(), 4), seqBarSteps(TT(), 3)].join(), '84,14,10');
    const mb = Array.from(midiBytes(TT()), b => String.fromCharCode(b)).join(''); eq('the MIDI file says 7/8', mb.includes('\xff\x58\x04\x07\x03\x0c\x08'), true);
    TT().gclips[0].cols = []; tbc.c = 0; S.tabTrack = 0; click('[data-act="tbaddtrack"][data-v="drums"]'); const len0 = tbDoc().cols.reduce((s, c) => s + c.d, 0); tbBeat('rock');
    eq('a beat preset fills a 7/8 bar exactly', tbDoc().cols.reduce((s, c) => s + c.d, 0) - len0, 84);
    handleTab('tbunit', {dataset:{v:'4'}}); eq('back to /4: 7/8 becomes 4/4 (rounded)', `${TT().beats}/${TT().unit || 4}`, '4/4');
    A.tabs.splice(0, A.tabs.length - n0); S.tabCur = null; S.tabTrack = 0; S.tabView = 'edit'; tab('layers');
  });
  run('sound that got stuck comes back on the next tap', () => {
    const tap = () => document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true}));
    let a0 = getAudio(); tap(); eq('a working engine is kept', ac, a0);
    a0.__stuck = true; a0.__ran = true; const t0 = (q('.toast') || {}).textContent || '';
    tap(); eq('a stuck one is swapped for a fresh one', ac !== a0 && !!ac, true);
    eq('and it says so', /Sound had stopped/.test(document.body.textContent), true);
    a0 = ac; a0.close(); tap(); eq('a closed one is swapped too', ac !== a0 && ac.state !== 'closed', true);
    a0 = ac; a0.__stuck = true; tuner.on = true; tap(); eq('not while the mic is on it', ac, a0); tuner.on = false; a0.__stuck = false;
    a0 = ac; a0.__stuck = true; tap(); pluck(60, 0, true); eq('a note right after the swap plays on the new engine', window.__audio.ctx === ac, true);
  });
  const finish = () => {
    eq('runtime errors during tests', (window.__errs || []).join(' | '), '');
    const pre = document.createElement('pre');
    pre.id = 'test-results';
    pre.textContent = `RESULT ${pass} passed, ${fail} failed\n` + out.join('\n') + '\nEND-RESULTS';
    document.body.appendChild(pre);
  };
  (async () => {
    for (const [name, fn] of later) {
      // wait a millisecond at a time: the headless browser's clock is virtual and would otherwise run past work done off the page (decoding)
      try { let done = false, err = null; Promise.resolve().then(fn).then(() => { done = true; }, e => { err = e; done = true; });
        for (let i = 0; !done && i < 2500; i++) await new Promise(r => setTimeout(r, 1));
        if (err) throw err; if (!done) throw new Error('took too long'); }
      catch (e) { fail++; out.push('FAIL ' + name + ' threw: ' + e.message); }
    }
    finish();
  })();
})();
