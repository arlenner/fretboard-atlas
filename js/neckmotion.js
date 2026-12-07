/* Fretboard Atlas · Motion on the neck: when the same kind of picture is redrawn (a new root, scale, position or shape),
   each note slides from where it was to where it is now, so you can see the pattern move.
   One of the app's scripts, loaded in order by index.html; they share one scope (see js/README.md). */
"use strict";
const NeckMotion = (() => {
  const MS = 280, EASE = 'cubic-bezier(.3,.7,.25,1)';
  let last = null;      // what the last redraw drew: {mode, dots}
  const api = {off:false};
  const calm = () => api.off || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof Element.prototype.animate !== 'function';

  /* the notes on the neck now, with where each one sits (from the board's corner) */
  function snap(board){
    const b = board.getBoundingClientRect(), out = [];
    board.querySelectorAll('.cell > .dot:not(.nm):not(.mute)').forEach(d => {
      const c = d.parentNode, r = d.getBoundingClientRect();
      out.push({el:d, s:+c.dataset.s, f:+c.dataset.f, key:d.className.replace(/\b(vc|alt|ctx)\b/g, '').replace(/\s+/g, ' ') + '|' + (d.getAttribute('style') || ''),
        x:r.left - b.left + r.width / 2, y:r.top - b.top + r.height / 2, w:r.width, html:d.outerHTML});
    });
    return out;
  }
  /* pair old notes with new ones: the nearest of the same kind on the same string first, then any note a fret or two away */
  function pair(old, now){
    const used = new Set(), got = new Map(), pairs = [];
    const pass = (ok, far) => {
      pairs.length = 0;
      now.forEach((n, i) => { if (got.has(i)) return; old.forEach((o, j) => { if (used.has(j) || o.s !== n.s) return; const d = Math.abs(o.f - n.f); if (d <= far && ok(o, n)) pairs.push([d, i, j]); }); });
      pairs.sort((a, b) => a[0] - b[0]).forEach(([, i, j]) => { if (got.has(i) || used.has(j)) return; got.set(i, j); used.add(j); });
    };
    pass((o, n) => o.key === n.key, 7);
    pass(() => true, 2);
    return {got, used};
  }

  /* before the board is rebuilt: remember it, if the next picture is the same kind */
  function before(board, mode){
    board.querySelectorAll('.nghost').forEach(g => g.remove());
    const keep = last && last.mode === mode && mode && !calm();
    return keep ? snap(board) : null;
  }
  /* after: slide each note in from where it was; new ones grow in, gone ones fade where they were */
  function after(board, mode, old){
    if (!mode || calm()) { last = {mode}; return; }
    last = {mode};
    if (!old) return;
    const now = snap(board), {got, used} = pair(old, now);
    let moved = 0;
    now.forEach((n, i) => {
      if (!got.has(i)) { n.el.animate([{opacity:0, transform:'scale(.55)'}, {opacity:1, transform:'none'}], {duration:MS, delay:MS * .35, easing:EASE, fill:'backwards'}); moved++; return; }
      const o = old[got.get(i)], dx = o.x - n.x, dy = o.y - n.y;
      if (Math.abs(dx) < .5 && Math.abs(dy) < .5) return;
      const c = n.el.parentNode; c.style.zIndex = 3;
      n.el.animate([{transform:`translate(${dx}px, ${dy}px)`}, {transform:'none'}], {duration:MS, easing:EASE}).onfinish = () => { c.style.zIndex = ''; };
      moved++;
    });
    old.forEach((o, j) => {
      if (used.has(j)) return;
      const g = document.createElement('div');
      g.className = 'nghost'; g.setAttribute('aria-hidden', 'true');
      g.style.left = o.x + 'px'; g.style.top = o.y + 'px';
      g.innerHTML = o.html;
      board.appendChild(g);
      g.animate([{opacity:1, transform:'translate(-50%, -50%)'}, {opacity:0, transform:'translate(-50%, -50%) scale(.55)'}], {duration:MS * .8, easing:'ease-in', fill:'forwards'}).onfinish = () => g.remove();
      moved++;
    });
    api.moved = moved;
  }
  return Object.assign(api, {before, after, pair});
})();
