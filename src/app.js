import { POSES, POSE_KEYS, partName, partsOf, setLevels, levelsOf, gripAt, armOf, toWorld, isStretched, gripLength, REACH } from './body.js';
import { FLOWS, solve, relax, recentre, dockOne, heal } from './solver.js';
import { fitAfter, transition, tween, rotatePoint, mirrorPoint, freefall, minBreakoff, pointWarnings } from './plan.js';
import { MOLECULES, byId, SIZES, KINDS, ORIENTATIONS, EFFORT, LEVELS, tiersFor, vertical, canFly, makePoint, makeJump, posesFor, jumpName } from './generate.js';
import { pointSVG, bounds, SUITS, ELEMENTS, esc } from './render2d.js';
import { openStore, draft, encode, decode, clean } from './store.js';

const $ = id => document.getElementById(id), LOOKS = { sky: 'Sky', card: 'Dive card', model: 'Model kit' }, MAXP = 12;
const newId = () => 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const S = { jump: null, cur: 0, sel: -1, look: 'sky', dim: 2, T: 0, playing: false, loop: false, effort: 'any', kinds: [], undo: [], redo: [], drag: null, saved: [], synced: false };
let three = null, framed = '', store, autoName = '';

// ---------- jump edits ----------
const pt = () => S.jump.points[S.cur];
/** Run an edit as one undo step. */
function commit(fn) {
  const before = JSON.stringify(S.jump);
  fn(); S.jump.points.forEach(setLevels);
  if (JSON.stringify(S.jump) === before) return render();
  S.undo.push(before); if (S.undo.length > 80) S.undo.shift(); S.redo = [];
  retitle(); render();
}
function retitle() {
  if (S.jump.name === autoName || !S.jump.name) S.jump.name = autoName = jumpName(S.jump.points);
}
function travel(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(S.jump)); S.jump = JSON.parse(from.pop()); S.cur = Math.min(S.cur, S.jump.points.length - 1); S.T = S.cur; S.sel = -1; render();
}
/** Turn and re-slot everything after point k so people keep moving as little as possible. */
function refit(k) { const P = S.jump.points; for (let i = Math.max(1, k); i < P.length; i++) P[i] = fitAfter(P[i - 1], P[i]); }
function setPoint(k, p) { S.jump.points[k] = { ...p, keep: S.jump.points[k]?.keep }; refit(k); }

let genToken = 0;
async function generate({ n = S.jump?.n ?? 6, points = S.jump?.points.length ?? 3, orientation = S.jump?.orientation ?? 'belly' } = {}) {
  const token = ++genToken; stop(); $('busy').hidden = false;
  await new Promise(r => setTimeout(r, 40));
  if (token !== genToken) return;
  const old = S.jump, same = old?.n === n && old?.orientation === orientation;
  const keep = same ? old.points.map(p => p.keep ? p : null) : [];
  const g = makeJump({ n, orientation, points, effort: S.effort, kinds: S.kinds.length ? S.kinds : null, keep });
  // a kept point holds its slots; everything around it is re-slotted to suit
  const kept = keep.findIndex(Boolean); if (kept >= 0) for (let i = 1; i < g.points.length; i++) g.points[i] = fitAfter(g.points[i - 1], g.points[i]);
  const next = () => {
    S.jump = { v: 1, id: newId(), name: '', n, orientation, exit: old?.exit ?? 13500, deploy: old?.deploy ?? 3500, breakoff: old && old.breakoff !== minBreakoff(old.n, old.deploy) ? old.breakoff : minBreakoff(n, old?.deploy ?? 3500), roster: Array.from({ length: n }, (_, i) => old?.roster[i] ?? ''), notes: '', points: g.points };
    S.cur = 0; S.T = 0; S.sel = -1; autoName = '';
  };
  $('busy').hidden = true;
  if (old) commit(next); else { next(); retitle(); render(); }
}
function resolvePoint(p, { flow = p.flow, poses = p.atoms.map(a => a.p), seed = p.seed, levels = p.levels } = {}) {
  const mol = byId.get(p.mol); // a library molecule goes back to its true shape; an edited one is solved from where people are now
  if (mol) return { ...makePoint(mol, S.jump.orientation, flow, seed, levels, poses), keep: p.keep };
  const scale = p.atoms.reduce((s, a) => s + POSES[a.p].bond, 0) / p.atoms.length, shape = { xy: p.atoms.map(a => [a.x / scale, a.y / scale]), bonds: p.bonds };
  const r = solve(shape, poses, { flow, seed });
  return { ...p, flow, seed, grips: r.grips, missing: r.missing, atoms: r.atoms.map((a, i) => ({ ...a, el: p.atoms[i].el })) };
}
function resolveAt(k, opt) {
  const old = S.jump.points[k], p = resolvePoint(old, opt);
  S.jump.points[k] = byId.has(old.mol) ? fitAfter(k ? S.jump.points[k - 1] : old, p) : p;
  if (byId.has(old.mol) && k < S.jump.points.length - 1) refit(k + 1);
}
const edited = p => { if (byId.has(p.mol)) { p.name += ' (edited)'; p.mol = p.formula = ''; } };
const linked = (p, i, j) => p.grips.some(g => (g[0] === i && g[2] === j) || (g[0] === j && g[2] === i));

function addPoint() {
  const P = S.jump.points; if (P.length >= MAXP) return;
  commit(() => {
    const pool = MOLECULES.filter(m => m.n === S.jump.n && canFly(m, S.jump.orientation)), used = new Set(P.map(p => p.mol)), at = S.jump.points.length;
    const g = makeJump({ n: S.jump.n, orientation: S.jump.orientation, points: at + 1, effort: S.effort, kinds: S.kinds.length ? S.kinds : null, keep: P });
    if (pool.length) P.push(g.points[at]); else P.push(structuredClone(P[at - 1]));
    S.cur = at; S.T = at; S.sel = -1;
  });
}
function addFlyer() {
  const J = S.jump; if (J.n >= 40) return;
  commit(() => {
    J.points.forEach((p, k) => {
      const parents = k === S.cur && S.sel >= 0 ? [S.sel] : p.atoms.map((_, i) => i); let best = null;
      for (const i of parents) for (let a = 0; a < 24; a++) {
        const L = POSES[p.atoms[i].p].bond, t = a * Math.PI / 12, x = p.atoms[i].x + Math.cos(t) * L, y = p.atoms[i].y + Math.sin(t) * L;
        const gap = Math.min(3, ...p.atoms.map((q, j) => j === i ? 3 : Math.hypot(q.x - x, q.y - y))) - p.bonds.filter(b => b[0] === i || b[1] === i).length * .3;
        if (!best || gap > best.gap) best = { gap, i, x, y };
      }
      edited(p); const j = p.atoms.length;
      p.atoms.push({ x: best.x, y: best.y, h: 0, p: p.atoms[best.i].p, el: 'C' }); p.bonds.push([best.i, j, 1]);
      if (!dockOne(p.atoms, p.grips, j, best.i)) p.missing++;
      relax(p.atoms, p.grips, 40); recentre(p.atoms);
    });
    J.n++; J.roster.push(''); S.sel = J.n - 1;
  });
}
function removeFlyer(i) {
  if (S.jump.n <= 2) return;
  commit(() => {
    const m = x => x > i ? x - 1 : x;
    for (const p of S.jump.points) {
      edited(p); p.atoms.splice(i, 1);
      p.bonds = p.bonds.filter(b => b[0] !== i && b[1] !== i).map(([a, b, o]) => [m(a), m(b), o]);
      p.grips = p.grips.filter(g => g[0] !== i && g[2] !== i).map(([a, h, b, q]) => [m(a), h, m(b), q]); recentre(p.atoms);
    }
    S.jump.n--; S.jump.roster.splice(i, 1); S.sel = -1;
  });
}
function release(k) {
  commit(() => { const p = pt(), [g] = p.grips.splice(k, 1); edited(p); if (!linked(p, g[0], g[2])) p.bonds = p.bonds.filter(b => !((b[0] === g[0] && b[1] === g[2]) || (b[0] === g[2] && b[1] === g[0]))); });
}
const freeHand = (p, i, h) => p.grips.filter(g => !((g[0] === i && g[1] === h) || (g[2] === i && g[3] === h)));

// ---------- drawing ----------
const steady = () => S.playing || Math.abs(S.T - Math.round(S.T)) > .004;
const count = () => S.jump.points.length - (S.loop && S.jump.points.length > 1 ? 0 : 1);
function frame() {
  const P = S.jump.points, k = Math.floor(S.T + .0001), t = S.T - k;
  if (t < .004) return { p: P[k % P.length], view: bounds([P[k % P.length]], .3) };
  const a = P[k % P.length], b = P[(k + 1) % P.length], u = bounds([a], .3), v = bounds([b], .3), e = t * t * (3 - 2 * t);
  const swell = Math.sin(Math.PI * e) * .8;
  return { p: tween(a, b, t), view: u.map((x, i) => x + (v[i] - x) * e + (i < 2 ? -swell : swell)) };
}
function drawStage() {
  const { p, view } = frame(), moving = steady();
  if (S.dim === 3) {
    three?.update(p); const all = S.jump.points, key = S.jump.orientation + all.map(q => q.mol + q.atoms.length + q.levels).join();
    if (three && key !== framed) { framed = key; three.frame(all); } // a different jump may need more room
    return;
  }
  const D = S.drag;
  $('top').innerHTML = pointSVG(p, { look: S.look, view: D ? D.view : view, roster: S.jump.roster, names: true, sel: moving ? -1 : S.sel, edit: !moving, targets: D?.targets, rubber: D?.rubber });
}
const mini = (p, look = S.look) => pointSVG(p, { look, view: bounds([p], .1), tags: false });
const hop = tr => `<div class="hop ${tr.level}" title="Average move ${tr.mean.toFixed(1)} m">${tr.level}<svg viewBox="0 0 26 12"><path d="M1 6h22M18 1l6 5-6 5"/></svg>${tr.mean.toFixed(1)} m</div>`;

function render() {
  const J = S.jump, P = J.points; S.cur = Math.min(S.cur, P.length - 1);
  if (S.sel >= J.n) S.sel = -1;
  document.documentElement.dataset.look = S.look;
  if ($('name') !== document.activeElement) $('name').value = J.name;
  $('undo').disabled = !S.undo.length; $('redo').disabled = !S.redo.length;
  $('n-out').value = J.n; $('p-out').value = P.length;
  press('orient', J.orientation); press('effort', S.effort); press('looks', S.look);
  for (const b of $('kinds').children) b.setAttribute('aria-pressed', S.kinds.includes(b.dataset.v));
  for (const b of $('dims').children) b.setAttribute('aria-pressed', +b.dataset.dim === S.dim);
  $('scrub').max = Math.max(.01, count()); $('scrub').disabled = P.length < 2; $('play').disabled = P.length < 2;
  drawStrip(); drawStage(); drawTitle(); drawPanel(); drawTime(); drawRoster();
  if ($('notes') !== document.activeElement) $('notes').value = J.notes;
  draft.set({ jump: J, cur: S.cur, look: S.look, effort: S.effort, kinds: S.kinds, loop: S.loop, autoName });
}
function press(id, v) { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === v); }
function drawStrip() {
  const P = S.jump.points, left = $('strip').scrollLeft;
  $('strip').innerHTML = P.map((p, i) => (i ? hop(transition(P[i - 1], p)) : '') + `<button class="pt" data-k="${i}" aria-current="${i === S.cur}">${mini(p)}<b>${esc(p.name)}</b>Point ${i + 1}${p.keep ? '<i>Kept</i>' : ''}</button>`).join('')
    + (P.length > 1 && S.loop ? hop(transition(P[P.length - 1], P[0])) : '') + (P.length < MAXP ? '<button id="add" aria-label="Add a point">+</button>' : '');
  $('strip').scrollLeft = left;
}
function drawTitle() {
  const p = S.jump.points[Math.round(S.T) % S.jump.points.length], full = byId.get(p.mol)?.full;
  $('mol-name').textContent = p.name; $('mol-sub').textContent = `Point ${S.jump.points.indexOf(p) + 1} of ${S.jump.points.length}` + (p.formula ? `, ${sub(p.formula)}${full ? ' with hydrogens' : ''}` : '') + (Math.max(...levelsOf(p)) ? `. Dark numbers fly ${Math.max(...levelsOf(p)) > 1 ? 'on higher levels' : 'a level higher'}` : '');
  $('hint').textContent = S.dim === 3 ? 'Drag to look around' : S.playing ? '' : S.sel >= 0 ? 'Drag a yellow or green hand onto someone to take a grip' : 'Drag a flyer to move them, tap to edit';
  $('scrub').value = S.T;
}
const sub = f => f.replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d]);
const who = i => S.jump.roster[i] || `Flyer ${i + 1}`;
const dot = i => `<span class="dot" style="border-color:${SUITS[i % 24]}">${i + 1}</span>`;
const opts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('');

function drawPanel() {
  const p = pt(), P = S.jump.points, k = S.cur, i = S.sel, lib = byId.get(p.mol);
  const loose = p.bonds.filter(([a, b]) => !linked(p, a, b)).length, far = p.grips.filter(g => isStretched(p, g)).length;
  let h = '';
  document.querySelector('main').classList.toggle('picked', i >= 0);
  if (i >= 0) {
    const a = p.atoms[i], mine = p.grips.map((g, q) => [g, q]).filter(([g]) => g[0] === i || g[2] === i);
    h += `<div class="sel-head">${dot(i)}<h2>${esc(who(i))}</h2><button data-act="deselect">Done</button></div>
      <label class="row"><span>Orientation</span><select id="f-pose">${opts(Object.fromEntries(POSE_KEYS.map(k => [k, POSES[k].label])), a.p)}</select></label>
      <label class="row"><span>Atom</span><select id="f-el">${opts(Object.fromEntries(Object.keys(ELEMENTS).map(e => [e, { H: 'Hydrogen', C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', S: 'Sulfur', P: 'Phosphorus', F: 'Fluorine', Cl: 'Chlorine', B: 'Boron' }[e]])), a.el)}</select></label>
      <div class="two"><button data-act="turn-l">Turn left</button><button data-act="turn-r">Turn right</button></div>
      <ul class="grips">${mine.map(([g, q]) => `<li>${gripText(g, i)}<button data-release="${q}">Let go</button></li>`).join('') || '<li>No grips yet</li>'}</ul>
      <div class="two"><button data-act="add-fly">Add flyer here</button><button data-act="del-fly"${S.jump.n <= 2 ? ' disabled' : ''}>Remove</button></div><p class="small">Adding or removing a flyer changes every point.</p>`;
  } else {
    h += `<h2>${esc(p.name)}</h2><div class="two"><button data-act="pick">Pick molecule</button><button data-act="shuffle">Try another</button></div>
      <h3>Facing</h3><div class="chips">${Object.entries(FLOWS).map(([f, l]) => `<button data-flow="${f}" aria-pressed="${p.flow === f}">${l}</button>`).join('')}</div>
      ${lib && vertical(S.jump.orientation) && p.atoms.every(a => POSES[a.p].family === 'vertical') && !lib.tier ? `<h3>Levels</h3><div class="chips">${Object.entries(LEVELS).filter(([l]) => l === 'auto' || tiersFor(lib, l)).map(([l, t]) => `<button data-levels="${l}" aria-pressed="${(p.levels || 'auto') === l}">${t}</button>`).join('')}</div>` : ''}
      <div class="two"><button data-act="rot-l">Rotate left</button><button data-act="rot-r">Rotate right</button><button data-act="mirror">Mirror</button><button data-act="solve">Redo grips</button><button data-act="add-fly">Add flyer</button><button data-act="keep" aria-pressed="${!!p.keep}">${p.keep ? 'Kept' : 'Keep point'}</button></div>`;
    if (loose) h += `<p class="warn">${loose} ${loose > 1 ? 'bonds have' : 'bond has'} no grip. Try another facing.</p>`;
    if (far) h += `<p class="warn">${far} ${far > 1 ? 'grips are' : 'grip is'} out of reach, shown in red.</p>`;
    if (pointWarnings(p).mixedSpeed) h += '<p class="warn">Flat and vertical flyers fall at very different speeds, so these grips would be hard to hold.</p>';
    if (k) { const t = transition(P[k - 1], p); h += `<h3>Getting here from point ${k}</h3><p><b class="${t.level}">${t.level}.</b> People move ${t.mean.toFixed(1)} m on average. ${esc(who(t.far))} goes furthest, ${t.max.toFixed(1)} m.${t.bigTurns ? ` ${t.bigTurns} ${t.bigTurns > 1 ? 'people turn' : 'person turns'} more than 90°.` : ''}${t.flips ? ` ${t.flips} change orientation.` : ''}</p>`; }
    h += `<div class="two"><button data-act="left"${k ? '' : ' disabled'}>Move earlier</button><button data-act="right"${k < P.length - 1 ? '' : ' disabled'}>Move later</button><button data-act="dup"${P.length < MAXP ? '' : ' disabled'}>Duplicate</button><button data-act="del"${P.length > 1 ? '' : ' disabled'}>Delete point</button></div>
      <details id="grip-list"${gripsOpen ? ' open' : ''}><summary>${p.grips.length} grips to brief</summary><ul class="grips">${p.grips.map(g => `<li>${gripText(g)}</li>`).join('')}</ul></details>`;
  }
  $('panel').innerHTML = h;
}
let gripsOpen = false;
function gripText([a, h, b, q], me = -1) {
  const n = x => `<b>${esc(S.jump.roster[x] || x + 1)}</b>`, P = pt().atoms, hand = partName(P[a].p, h), part = partName(P[b].p, q);
  if (me === b) return q < 2 ? `<span>Your ${part} with ${n(a)}'s ${hand}</span>` : `<span>${n(a)} holds your ${part}</span>`;
  return `<span>${me === a ? `Your ${hand}` : `${n(a)}'s ${hand}`} ${q < 2 ? 'with' : 'on'} ${n(b)}'s ${part}</span>`;
}
function drawTime() {
  const J = S.jump, fam = POSES[J.points[0].atoms[0].p].family, min = minBreakoff(J.n, J.deploy), sec = freefall({ exit: J.exit, breakoff: J.breakoff, family: fam });
  $('time-sum').textContent = `About ${sec} s of freefall, ${Math.floor(sec / J.points.length)} s a point`;
  for (const k of ['exit', 'deploy', 'breakoff']) if ($(k) !== document.activeElement) $(k).value = J[k];
  const low = J.breakoff < min; $('time-note').className = low ? 'warn' : 'small';
  $('time-note').textContent = low ? `USPA guidance puts break-off at ${min.toLocaleString('en-US')} ft or higher for ${J.n} people deploying at ${J.deploy.toLocaleString('en-US')} ft.` : 'A rough estimate from exit to break-off. Set your own altitudes with your organiser.';
}
function drawRoster() {
  const boxes = $('roster').querySelectorAll('input');
  if (boxes.length === S.jump.n) return boxes.forEach((b, i) => { if (b !== document.activeElement) b.value = S.jump.roster[i]; }); // never rebuild under someone's cursor
  $('roster').innerHTML = S.jump.roster.map((r, i) => `<label>${dot(i)}<input data-r="${i}" id="r${i}" value="${esc(r)}" maxlength="24" placeholder="Flyer ${i + 1}" aria-label="Name of flyer ${i + 1}" autocomplete="off"></label>`).join('');
}

// ---------- playback ----------
let last = 0, hold = 0;
const ICON = { play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' };
function play() {
  if (S.T >= count() - .01) S.T = 0;
  S.playing = true; S.sel = -1; hold = .5; last = performance.now(); $('play').innerHTML = ICON.pause; $('play').setAttribute('aria-label', 'Pause'); drawPanel(); requestAnimationFrame(tick);
}
function stop() { S.playing = false; $('play').innerHTML = ICON.play; $('play').setAttribute('aria-label', 'Play'); }
function tick(now) {
  if (!S.playing) return;
  const dt = Math.min(.05, (now - last) / 1000) * +$('speed').value; last = now;
  if (hold > 0) hold -= dt;
  else {
    const next = Math.floor(S.T + .0001) + 1; S.T += dt / 2.6;
    if (S.T >= next) {
      S.T = next; hold = 1.2;
      if (next >= count()) { if (S.loop) S.T = 0; else { settle(); return; } }
      S.cur = S.T % S.jump.points.length; drawStrip(); $('strip').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  drawStage(); drawTitle(); requestAnimationFrame(tick);
}
function settle() { stop(); S.T = Math.round(S.T); S.cur = S.T % S.jump.points.length; if (S.T === S.jump.points.length) S.T = 0; render(); }
function go(k) { stop(); S.cur = k; S.T = k; S.sel = -1; render(); }

// ---------- dragging on the stage ----------
const at = e => { const s = $('top').firstElementChild, m = s.getScreenCTM().inverse(), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [q.x, -q.y]; };
$('top').addEventListener('pointerdown', e => {
  if (e.button || steady()) return;
  const hand = e.target.closest('.hand'), turn = e.target.closest('.turn'), fly = e.target.closest('.fly'), view = bounds([pt()], .3), pos = at(e);
  const base = { view, before: JSON.stringify(S.jump), start: pos, moved: false, id: e.pointerId };
  if (hand) S.drag = { ...base, kind: 'hand', hand: +hand.dataset.hand };
  else if (turn) S.drag = { ...base, kind: 'turn' };
  else if (fly) { const i = +fly.dataset.i, a = pt().atoms[i]; S.drag = { ...base, kind: 'move', i, off: [a.x - pos[0], a.y - pos[1]] }; }
  else { if (S.sel >= 0) { S.sel = -1; render(); } return; }
  $('top').setPointerCapture(e.pointerId); e.preventDefault();
});
$('top').addEventListener('pointermove', e => {
  const D = S.drag; if (!D || e.pointerId !== D.id) return;
  const pos = at(e), p = pt();
  if (!D.moved && Math.hypot(pos[0] - D.start[0], pos[1] - D.start[1]) < .08) return;
  D.moved = true; $('stage').classList.add('moving');
  if (D.kind === 'move') { S.sel = D.i; const a = p.atoms[D.i]; a.x = pos[0] + D.off[0]; a.y = pos[1] + D.off[1]; }
  if (D.kind === 'turn') { const a = p.atoms[S.sel]; let h = Math.atan2(-(pos[0] - a.x), pos[1] - a.y); const s = Math.PI / 12; if (!e.shiftKey) h = Math.round(h / s) * s; a.h = h; }
  if (D.kind === 'hand') {
    const me = S.sel, busy = new Set(freeHand(p, me, D.hand).flatMap(g => [g[0] * 8 + g[1], g[2] * 8 + g[3]]));
    D.targets = []; let hot = null;
    p.atoms.forEach((a, j) => { if (j !== me) for (const q of partsOf(a.p)) if (!busy.has(j * 8 + q)) { const w = q < 2 ? toWorld(a, armOf(p, j, q).hand) : gripAt(p, [me, D.hand, j, q]), t = { j, q, at: w, d: Math.hypot(w[0] - pos[0], w[1] - pos[1]) }; D.targets.push(t); if (t.d < .38 && (!hot || t.d < hot.d)) hot = t; } });
    if (hot) hot.hot = true; D.hot = hot;
    D.rubber = [toWorld(p.atoms[me], [(D.hand ? 1 : -1) * .2, .15]), hot ? hot.at : pos];
  }
  drawStage();
});
const drop = e => {
  const D = S.drag; if (!D || e.pointerId !== D.id) return;
  S.drag = null; $('stage').classList.remove('moving');
  if (!D.moved) { if (D.kind === 'move') S.sel = S.sel === D.i ? -1 : D.i; return render(); }
  const p = pt();
  if (e.type === 'pointercancel') { S.jump = JSON.parse(D.before); return render(); }
  if (D.kind === 'hand') {
    const old = p.grips.length; p.grips = freeHand(p, S.sel, D.hand);
    if (D.hot) {
      p.grips.push([S.sel, D.hand, D.hot.j, D.hot.q]); setLevels(p);
      if (gripLength(p, p.grips.at(-1)) > REACH) relax(p.atoms, p.grips, 60);
    }
    if (!D.hot && old === p.grips.length) return render();
    // bonds follow grips
    p.bonds = p.bonds.filter(([a, b]) => linked(p, a, b)); if (D.hot && !p.bonds.some(b => b.includes(D.hot.j) && b.slice(0, 2).includes(S.sel) && b.slice(0, 2).includes(D.hot.j))) p.bonds.push([S.sel, D.hot.j, 1]);
  }
  edited(p); setLevels(p); S.undo.push(D.before); S.redo = []; retitle(); render();
};
// a finger on a flyer drags the flyer; anywhere else on the stage it scrolls the page
$('top').addEventListener('touchstart', e => { if (e.target.closest('.fly,.hand,.turn')) e.preventDefault(); }, { passive: false });
$('top').addEventListener('pointerup', drop); $('top').addEventListener('pointercancel', drop);

// ---------- panel actions ----------
const spin = s => commit(() => { const p = pt(); S.jump.points[S.cur] = rotatePoint(p, s * Math.PI / 12); });
const swap = d => commit(() => { const P = S.jump.points, a = S.cur, b = a + d; [P[a], P[b]] = [P[b], P[a]]; refit(Math.max(1, Math.min(a, b))); S.cur = b; S.T = b; });
const ACT = {
  deselect() { S.sel = -1; render(); }, 'rot-l': () => spin(1), 'rot-r': () => spin(-1), 'add-fly': addFlyer, 'del-fly': () => removeFlyer(S.sel),
  'turn-l': () => turn(1), 'turn-r': () => turn(-1), left: () => swap(-1), right: () => swap(1),
  mirror: () => commit(() => { S.jump.points[S.cur] = mirrorPoint(pt()); }),
  solve: () => commit(() => { const p = pt(); resolveAt(S.cur, { seed: (p.seed || 1) + 1 }); }),
  keep: () => commit(() => { pt().keep = !pt().keep; }),
  dup: () => commit(() => { S.jump.points.splice(S.cur + 1, 0, { ...structuredClone(pt()), keep: false }); S.cur++; S.T = S.cur; }),
  del: () => commit(() => { S.jump.points.splice(S.cur, 1); S.cur = Math.max(0, S.cur - 1); S.T = S.cur; refit(S.cur + 1); }),
  pick: gallery,
  shuffle() {
    const used = new Set(S.jump.points.map(p => p.mol)), all = MOLECULES.filter(m => m.n === S.jump.n && canFly(m, S.jump.orientation)), pool = all.filter(m => !S.kinds.length || S.kinds.includes(m.kind)), fresh = pool.filter(m => !used.has(m.id)), list = fresh.length ? fresh : pool.length ? pool : all;
    if (!list.length) return toast('No library molecules have this many atoms.');
    useMolecule(list[Math.random() * list.length | 0]);
  },
};
const turn = s => commit(() => { const p = pt(); p.atoms[S.sel].h += s * Math.PI / 12; edited(p); });
function useMolecule(m) { if (!canFly(m, S.jump.orientation)) return toast(`${m.name} flies on two levels. Switch to head-up or head-down first.`); commit(() => { const p = makePoint(m, S.jump.orientation), k = S.cur; setPoint(k, k ? fitAfter(S.jump.points[k - 1], p) : p); }); }

$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (steady()) settle();
  if (b.dataset.act) ACT[b.dataset.act](); else if (b.dataset.levels) commit(() => resolveAt(S.cur, { levels: b.dataset.levels, poses: posesFor(byId.get(pt().mol), S.jump.orientation, b.dataset.levels) })); else if (b.dataset.flow) commit(() => resolveAt(S.cur, { flow: b.dataset.flow })); else if (b.dataset.release) release(+b.dataset.release);
});
$('panel').addEventListener('change', e => {
  if (e.target.id === 'f-pose') commit(() => { const p = pt(); p.atoms[S.sel].p = e.target.value; edited(p); heal(p); relax(p.atoms, p.grips, 40); });
  if (e.target.id === 'f-el') commit(() => { const p = pt(); p.atoms[S.sel].el = e.target.value; edited(p); });
});
$('panel').addEventListener('toggle', e => { if (e.target.id === 'grip-list') gripsOpen = e.target.open; }, true);

// ---------- setup ----------
const chips = (id, o) => { $(id).innerHTML = Object.entries(o).map(([k, v]) => `<button data-v="${k}"${v.note ? ` title="${v.note}"` : ''}>${v.label || v}</button>`).join(''); };
chips('orient', ORIENTATIONS); chips('effort', EFFORT); chips('kinds', KINDS); chips('looks', LOOKS);
$('idea').onclick = () => generate();
let want = null, wait;
$('setup').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.step === 'n') { // several quick presses make one new jump
    want = Math.min(SIZES[1], Math.max(SIZES[0], (want ?? S.jump.n) + +b.dataset.d)); $('n-out').value = want; clearTimeout(wait);
    wait = setTimeout(() => { const n = want; want = null; if (n !== S.jump.n) generate({ n }); }, 450);
  }
  if (b.dataset.step === 'points') { stop(); if (+b.dataset.d > 0) addPoint(); else if (S.jump.points.length > 1) commit(() => { S.jump.points.pop(); S.cur = Math.min(S.cur, S.jump.points.length - 1); S.T = S.cur; }); }
});
$('orient').onclick = e => { const v = e.target.dataset.v; if (!v || v === S.jump.orientation) return; stop();
  commit(() => { S.jump.orientation = v; S.jump.points.forEach((p, k) => { let m = byId.get(p.mol);
    if (m && !canFly(m, v)) { const L = MOLECULES.filter(x => x.n === m.n && canFly(x, v)); m = L[Math.random() * L.length | 0]; S.jump.points[k] = { ...makePoint(m, v), keep: p.keep }; return void refit(k); } // stacked rings cannot fly flat
    resolveAt(k, { poses: posesFor(m || { n: S.jump.n, el: p.atoms.map(a => a.el), bonds: p.bonds }, v, p.levels) }); }); S.T = S.cur; }); };
$('effort').onclick = e => { if (e.target.dataset.v) { S.effort = e.target.dataset.v; generate(); } };
$('kinds').onclick = e => { const v = e.target.dataset.v; if (!v) return; S.kinds = S.kinds.includes(v) ? S.kinds.filter(x => x !== v) : [...S.kinds, v]; render();
  if (S.kinds.length && !MOLECULES.some(m => m.n === S.jump.n && S.kinds.includes(m.kind))) toast(`Nothing in that set has ${S.jump.n} atoms, so all molecules will be used.`); };
for (const k of ['exit', 'deploy', 'breakoff']) $(k).onchange = () => { const v = +$(k).value; if (!(v > 0)) return render(); commit(() => { const J = S.jump, auto = J.breakoff === minBreakoff(J.n, J.deploy); J[k] = v; if (k === 'deploy' && auto) J.breakoff = minBreakoff(J.n, v); }); };
$('roster').addEventListener('change', e => commit(() => { S.jump.roster[+e.target.dataset.r] = e.target.value.trim(); }));
$('notes').onchange = () => commit(() => { S.jump.notes = $('notes').value; });
$('name').onchange = () => commit(() => { S.jump.name = $('name').value.trim(); });

// ---------- timeline, views ----------
$('strip').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'add') { stop(); addPoint(); } else go(+b.dataset.k); };
$('play').onclick = () => S.playing ? settle() : play();
$('scrub').oninput = () => { stop(); S.sel = -1; S.T = +$('scrub').value; const k = Math.round(S.T) % S.jump.points.length; if (k !== S.cur) { S.cur = k; drawStrip(); drawPanel(); } drawStage(); drawTitle(); };
$('scrub').onchange = settle;
$('loop').onchange = () => { S.loop = $('loop').checked; if (S.T > count()) S.T = S.cur; render(); };
$('looks').onclick = e => { if (e.target.dataset.v) { S.look = e.target.dataset.v; if (S.dim === 3) setDim(2); render(); } };
async function setDim(d) {
  if (d === 3 && !three) {
    $('busy').textContent = 'Loading 3D'; $('busy').hidden = false;
    try { const { create3D } = await import('./render3d.js'); $('three').hidden = false; three = create3D($('three')); three.update(frame().p); }
    catch (err) { console.error(err); $('three').hidden = true; $('busy').hidden = true; return toast('3D could not start in this browser.'); }
    finally { $('busy').hidden = true; $('busy').textContent = 'Building formations'; }
  }
  const was = S.dim; S.dim = d; $('three').hidden = d !== 3; $('top').hidden = d === 3; $('cams').hidden = d !== 3; three?.show(d === 3); render(); if (d === 3 && was !== 3) three.frame(S.jump.points);
}
$('dims').onclick = e => { if (e.target.dataset.dim) setDim(+e.target.dataset.dim); };
$('cams').onclick = e => { if (e.target.dataset.cam) three.view(e.target.dataset.cam, S.jump.points); };
$('undo').onclick = () => { stop(); travel(S.undo, S.redo); }; $('redo').onclick = () => { stop(); travel(S.redo, S.undo); };
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('dlg').open) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); }
  else if (e.metaKey || e.ctrlKey || e.altKey) return;
  else if (e.key === ' ' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'SUMMARY') { e.preventDefault(); $('play').click(); }
  else if (e.key === 'ArrowRight') go(Math.min(S.jump.points.length - 1, S.cur + 1)); else if (e.key === 'ArrowLeft') go(Math.max(0, S.cur - 1));
  else if (e.key === 'Escape') ACT.deselect(); else if (e.key === 'n') generate();
});

// ---------- dialogs ----------
function dialog(title, html) { $('dlg-title').textContent = title; $('dlg-body').innerHTML = html; $('dlg-body').onclick = $('dlg-body').oninput = null; if (!$('dlg').open) $('dlg').showModal(); $('dlg-body').scrollTop = 0; }
$('dlg-x').onclick = () => $('dlg').close(); $('dlg').onclick = e => { if (e.target === $('dlg')) $('dlg').close(); };
let toastT; function toast(s) { $('toast').textContent = s; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3800); }

const molThumb = m => pointSVG({ atoms: m.xy.map(([x, y], i) => ({ x: x * 1.3, y: y * 1.3, h: 0, p: 'belly', el: m.el[i] })), bonds: m.bonds, grips: [] }, { look: 'model', view: thumbView(m), tags: false }).replace(/<g transform="rotate\([^)]*\)"><path[^>]*><\/g>/g, '');
const thumbView = m => { const X = m.xy.map(p => p[0] * 1.3), Y = m.xy.map(p => p[1] * 1.3); return [Math.min(...X) - .7, Math.min(...Y) - .7, Math.max(...X) + .7, Math.max(...Y) + .7]; };
function gallery() {
  dialog('Choose a molecule', `<div class="line"><input id="g-q" type="search" placeholder="Search by name or formula" aria-label="Search" autocomplete="off"><select id="g-n" aria-label="Group size" style="width:auto"><option value="">Every size</option>${Array.from({ length: 23 }, (_, i) => `<option${i + 2 === S.jump.n ? ' selected' : ''} value="${i + 2}">${i + 2}-way</option>`).join('')}</select><button id="g-loose">Loose flyers</button></div><p class="small" id="g-note"></p><div class="gal" id="g-list"></div>`);
  const list = () => {
    const q = $('g-q').value.trim().toLowerCase(), size = +$('g-n').value, hits = MOLECULES.filter(m => !q || [m.name, m.formula, m.aka || ''].some(t => t.toLowerCase().includes(q)));
    const here = hits.filter(m => !size || m.n === size), wide = q && !here.length && hits.length > 0, L = wide ? hits : here, n = wide ? 0 : size;
    $('g-list').innerHTML = L.map(m => `<button data-m="${m.id}">${molThumb(m)}${esc(m.name)}${m.aka ? ` (${esc(m.aka)})` : ''}<small>${m.n}-way, ${m.tier ? 'two levels, vertical only' : m.full ? 'with hydrogens' : 'skeleton'}</small></button>`).join('');
    $('g-note').textContent = L.length ? `${wide ? `None in ${size}-way, so here is every size. ` : ''}${L.length} ${L.length > 1 ? 'shapes' : 'shape'}. ${n === S.jump.n ? 'Picking one replaces this point.' : `Picking one that is not ${S.jump.n}-way starts a new jump.`}` : 'Nothing matches. Try another size or name.';
  };
  list(); $('dlg-body').oninput = list;
  $('dlg-body').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'g-loose') { $('dlg').close(); return commit(() => { const n = S.jump.n, p = pt(), w = Math.ceil(Math.sqrt(n)); S.jump.points[S.cur] = { mol: '', name: 'My formation', formula: '', flow: 'auto', seed: 1, missing: 0, keep: true, bonds: [], grips: [], atoms: p.atoms.map((a, i) => ({ ...a, el: 'C', h: 0, x: (i % w - (w - 1) / 2) * 1.6, y: (Math.floor(i / w) - (Math.ceil(n / w) - 1) / 2) * -2 })) }; }); }
    const m = byId.get(b.dataset.m); if (!m) return; $('dlg').close();
    if (m.n === S.jump.n) useMolecule(m); else startWith(m);
  };
}
async function startWith(m) {
  const points = S.jump.points.length, orientation = canFly(m, S.jump.orientation) ? S.jump.orientation : 'down'; await generate({ n: m.n, points, orientation });
  const before = S.undo.pop(); commit(() => { setPoint(0, makePoint(m, S.jump.orientation)); refit(1); }); S.undo.pop(); S.undo.push(before); S.jump.name = ''; retitle(); render();
}

$('save').onclick = async () => {
  try { await store.save(S.jump); toast(`Saved "${S.jump.name}"`); } catch (e) { console.error(e); toast('Not saved. Copy the jump code from Dive sheet to keep it.'); }
};
$('open-saved').onclick = savedList;
function savedList() {
  dialog('Saved jumps', `<form class="line" id="paste"><input id="code" placeholder="Paste a jump code" aria-label="Jump code" autocomplete="off"><button>Open code</button></form><p class="small">${S.synced ? 'Saved privately to your account, on every device.' : 'Saved in this browser only.'}</p><div class="saved" id="s-list"></div>`);
  fillSaved();
  $('paste').onsubmit = async e => { e.preventDefault(); try { load(await decode($('code').value)); } catch (err) { toast(err.message.startsWith('Th') ? err.message : 'This jump code is damaged.'); } };
  let sure = null;
  $('dlg-body').onclick = async e => {
    const b = e.target.closest('button[data-o],button[data-x]'); if (!b) return;
    if (b.dataset.o) return load(clean(S.saved.find(r => r.id === b.dataset.o).jump));
    if (sure !== b.dataset.x) { sure = b.dataset.x; b.textContent = 'Really delete?'; return; }
    try { await store.remove(b.dataset.x); fillSaved(); } catch { toast('Could not delete it. Try again.'); }
  };
}
function fillSaved() {
  if (!$('s-list')) return;
  $('s-list').innerHTML = S.saved.map(r => { let j; try { j = clean(r.jump); } catch { return ''; } return `<div>${mini(j.points[0])}<div><b>${esc(j.name)}</b><p class="small">${j.n}-way, ${esc(ORIENTATIONS[j.orientation]?.label ?? '')}, ${j.points.length} ${j.points.length > 1 ? 'points' : 'point'}</p></div><span><button data-o="${esc(r.id)}">Open</button><button data-x="${esc(r.id)}">Delete</button></span></div>`; }).join('') || '<p>No saved jumps yet. Press Save on one you like.</p>';
}
function load(j) { $('dlg').close(); stop(); commit(() => { j.points.forEach(heal); S.jump = j; S.cur = 0; S.T = 0; S.sel = -1; autoName = ''; }); }

function sheetSVG() {
  const J = S.jump, P = J.points, cols = P.length === 1 ? 1 : P.length === 2 || P.length === 4 ? 2 : 3, W = 1500, cw = (W - 80 - (cols - 1) * 24) / cols, ch = Math.min(cw * .92, 620), rows = Math.ceil(P.length / cols);
  const names = J.roster.map((r, i) => r && `${i + 1} ${r}`).filter(Boolean), lines = []; for (const n of names) { if (!lines.length || (lines.at(-1) + n).length > 105) lines.push(n); else lines.at(-1) !== undefined && (lines[lines.length - 1] += '   ' + n); }
  const top = 130 + lines.length * 34, H = top + rows * (ch + 84) + 50;
  const T = (x, y, s, t, w = 600, a = 'start') => `<text x="${x}" y="${y}" font-size="${s}" font-weight="${w}" text-anchor="${a}" fill="#111">${esc(t)}</text>`;
  return [W, H, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Barlow, 'Helvetica Neue', Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>${T(40, 72, 48, J.name, 700)}${T(40, 110, 26, `${J.n}-way, ${ORIENTATIONS[J.orientation]?.label ?? 'mixed'}. Exit ${J.exit.toLocaleString('en-US')} ft, break off ${J.breakoff.toLocaleString('en-US')} ft.`, 500)}${lines.map((l, i) => T(40, 148 + i * 34, 24, l)).join('')}`
    + P.map((p, i) => { const x = 40 + (i % cols) * (cw + 24), y = top + Math.floor(i / cols) * (ch + 84) + 20; return `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" fill="none" stroke="#111" stroke-width="2.5"/>${pointSVG(p, { look: 'card', view: bounds([p], .15), at: [x + 12, y + 12], size: [cw - 24, ch - 24] })}${T(x, y + ch + 36, 28, `${i + 1}. ${p.name}${Math.max(...levelsOf(p)) ? ' (dark = higher)' : ''}`, 700)}`; }).join('') + '</svg>'];
}
$('open-sheet').onclick = async () => {
  if (steady()) settle();
  const [W, H, svg] = sheetSVG(), dl = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(r, 1500, null))]).catch(() => null) : 'link';
  dialog('Dive sheet', `<div class="line">${dl ? '<button class="solid" id="d-png">Save picture</button>' : ''}<button id="d-code">Copy jump code</button></div><p class="small">The code opens this jump on another device, from Saved jumps.</p><img id="sheet-img" alt="Dive sheet for ${esc(S.jump.name)}">`);
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); $('sheet-img').src = src;
  $('d-code').onclick = async () => { const c = await encode(S.jump); try { await navigator.clipboard.writeText(c); toast('Jump code copied'); } catch { $('d-code').insertAdjacentHTML('afterend', '<input readonly aria-label="Jump code">'); const i = $('d-code').nextElementSibling; i.value = c; i.select(); } };
  if (dl) $('d-png').onclick = async () => {
    try {
      const im = $('sheet-img'); await im.decode(); const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(im, 0, 0, W, H);
      const blob = await new Promise(r => c.toBlob(r, 'image/png')), filename = S.jump.name.replace(/[^\w ,-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.png';
      if (dl === 'link') { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } else await dl.save({ filename, data: blob });
    } catch (e) { console.error(e); toast('The picture was not saved.'); }
  };
};

// ---------- the view down ----------
(function ground() {
  let s = 11; const R = () => (s = s * 16807 % 2147483647) / 2147483647, tone = ['#a9c4b4', '#9dbcae', '#b9cbb0', '#c6cfb2', '#95b6ad', '#b1c5bb', '#cbd0b8']; let o = '';
  for (let y = -300; y < 1500;) { const h = 90 + R() * 130; for (let x = -300; x < 2000;) { const w = 100 + R() * 220; o += `<path d="M${x | 0} ${y | 0}h${w - 5 | 0}v${h - 5 | 0}h-${w - 5 | 0}z" fill="${tone[R() * 7 | 0]}"/>`; if (R() < .3) for (let k = 14; k < h - 14; k += 13) o += `<path d="M${x + 8 | 0} ${y + k | 0}h${w - 22 | 0}" stroke="#8fb1a6" stroke-width="2"/>`; x += w; } y += h; }
  $('ground').innerHTML = `<svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice"><rect width="1200" height="800" fill="#c3d6cd"/><g transform="rotate(-14 600 400)">${o}<path d="M-300 610C100 500 300 760 700 640S1300 420 1900 560" fill="none" stroke="#7fb2cc" stroke-width="34"/><path d="M-300 190L1900 250M880 -300L820 1500" stroke="#e3e6dc" stroke-width="8"/><g transform="translate(930 330)"><path d="M0 0h250v30H0z" fill="#8d9da4"/><path d="M14 15h222" stroke="#eef2f0" stroke-width="3" stroke-dasharray="16 12"/></g></g><rect width="1200" height="800" fill="#7db4d6" opacity=".42"/></svg>`;
})();

// ---------- start ----------
stop();
store = openStore((rows, synced) => { S.saved = rows; S.synced = synced; fillSaved(); });
const boot = d => {
  let had = null; try { if (d?.jump) had = clean(d.jump); had.points.forEach(heal); } catch { /* start fresh */ }
  if (LOOKS[d?.look]) S.look = d.look; if (EFFORT[d?.effort]) S.effort = d.effort; if (Array.isArray(d?.kinds)) S.kinds = d.kinds.filter(k => KINDS[k]);
  S.loop = !!d?.loop; $('loop').checked = S.loop;
  if (had) { S.jump = had; autoName = d.autoName || ''; S.cur = S.T = Math.min(had.points.length - 1, Math.max(0, d.cur | 0)); }
  else { // first visit: a 6-way that shows what the site does
    const P = [makePoint(byId.get('benzene'), 'belly', 'in')]; for (const [m, f] of [['2-3-dimethylbutane', 'auto'], ['cyclohexane', 'spin']]) P.push(fitAfter(P.at(-1), makePoint(byId.get(m), 'belly', f)));
    S.jump = { v: 1, id: newId(), name: '', n: 6, orientation: 'belly', exit: 13500, deploy: 3500, breakoff: 5500, roster: Array(6).fill(''), notes: '', points: P }; retitle();
  }
  render();
};
const hot = window.claude?.hot, state = () => ({ jump: S.jump, cur: S.cur, look: S.look, effort: S.effort, kinds: S.kinds, loop: S.loop, autoName });
hot?.snapshot?.(state);
boot(hot?.data?.jump ? hot.data : draft.get());
