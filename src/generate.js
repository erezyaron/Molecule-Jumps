// Jump ideas: pick molecules with the right number of atoms and chain them into a sequence.
import { MOLECULES } from '../data/molecules.js';
import { solve, rng, hash, FLOWS } from './solver.js';
import { isStretched, levelsOf } from './body.js';
import { fitAfter, transition } from './plan.js';

export { MOLECULES };
export const byId = new Map(MOLECULES.map(m => [m.id, m]));
export const SIZES = [2, 24];
export const KINDS = { simple: 'Small molecules', chain: 'Chains', branched: 'Branched', functional: 'Everyday', ring: 'Rings', cage: 'Stacked rings', aromatic: 'Aromatics', famous: 'Famous' };

export const ORIENTATIONS = {
  belly: { label: 'Belly', note: 'Flat, classic relative work' },
  back: { label: 'Back', note: 'Everyone on their back' },
  up: { label: 'Head-up', note: 'Sit or stand' },
  down: { label: 'Head-down', note: 'Vertical, head to earth' },
  mixflat: { label: 'Belly + back', note: 'Neighbours alternate' },
  mixvert: { label: 'Up + down', note: 'Neighbours alternate' },
};
/** One pose per atom. The mixes alternate along bonds, so every grip links two orientations where the shape allows. */
export function posesFor(mol, o, levels = 'auto') {
  // on two levels the head-up ring stands on the feet of the head-down flyers below
  if (o === 'mixvert' && (mol.tier || levels === 'ring')) { const t = tiersFor(mol, 'ring'); if (t) return t.map(v => v ? 'up' : 'down'); }
  if (ORIENTATIONS[o] && !o.startsWith('mix')) return mol.el.map(() => o);
  const [a, b] = o === 'mixflat' ? ['belly', 'back'] : ['down', 'up'], out = [];
  for (let s = 0; s < mol.n; s++) if (!out[s]) {
    out[s] = a; const q = [s];
    while (q.length) { const i = q.shift(); for (const [x, y] of mol.bonds) { const j = x === i ? y : y === i ? x : -1; if (j >= 0 && !out[j]) { out[j] = out[i] === a ? b : a; q.push(j); } } }
  }
  return out;
}

export const vertical = o => ['up', 'down', 'mixvert'].includes(o);
/** Stacked rings need people above each other, so they only work head-up or head-down. */
export const canFly = (mol, o) => !mol.tier || vertical(o);

export const LEVELS = { auto: 'As needed', feet: 'Docked on feet', ring: 'Ring on top' };
/** Level per atom for a style, or null when this molecule has no such shape. */
export function tiersFor(mol, style, poses = null) {
  if (mol.tier) return mol.tier;
  if (style === 'auto' || !style) return null;
  const nb = mol.el.map((_, i) => mol.bonds.flatMap(([a, b]) => a === i ? [b] : b === i ? [a] : []));
  if (style === 'feet') { // the ends of the molecule dock on the feet of whoever they are bonded to: above a head-down flyer, below a head-up one
    if (mol.n < 3) return mol.n === 2 ? [0, poses?.[0] === 'up' ? -1 : 1] : null;
    const t = nb.map(() => 0), room = nb.map(() => 2); // two feet each
    nb.forEach((l, i) => { if (l.length === 1 && room[l[0]]-- > 0) t[i] = poses?.[l[0]] === 'up' ? -1 : 1; });
    return t.some(Boolean) ? t : null;
  }
  // 'ring': the biggest ring system flies above everything attached to it
  const deg = nb.map(l => l.length), gone = new Set(), q = deg.flatMap((d, i) => d < 2 ? [i] : []);
  while (q.length) { const i = q.pop(); if (gone.has(i)) continue; gone.add(i); for (const j of nb[i]) if (!gone.has(j) && --deg[j] < 2) q.push(j); }
  const linked = ([a, b]) => !gone.has(a) && !gone.has(b) && onRing(nb, a, b), seen = new Set(); let core = [];
  for (let s = 0; s < mol.n; s++) if (!gone.has(s) && !seen.has(s)) {
    const part = [s]; seen.add(s);
    for (const i of part) for (const j of nb[i]) if (!seen.has(j) && linked([i, j])) { seen.add(j); part.push(j); }
    if (part.length > 2 && part.length > core.length) core = part;
  }
  if (!core.length || core.length === mol.n) return null;
  return mol.el.map((_, i) => core.includes(i) ? 1 : 0);
}
function onRing(nb, a, b) {
  const seen = new Set([a]), q = [a];
  while (q.length) { const i = q.pop(); for (const j of nb[i]) if (!(i === a && j === b) && !seen.has(j)) { seen.add(j); q.push(j); } }
  return seen.has(b);
}

const cache = new Map();
/** poses: only when they differ from the orientation's usual ones. */
export function makePoint(mol, orientation, flow = 'auto', seed = 1, levels = 'auto', poses = posesFor(mol, orientation, levels)) {
  let tier = poses.every(p => ['up', 'down'].includes(p)) ? tiersFor(mol, levels, poses) : null;
  // every link between levels needs feet to hold: the upper flyer's if head-up, the lower one's if head-down
  if (tier && !mol.bonds.every(([a, b]) => { if (tier[a] === tier[b]) return true; const [hi, lo] = tier[a] > tier[b] ? [a, b] : [b, a]; return poses[hi] === 'up' || poses[lo] === 'down'; })) tier = null;
  const k = [mol.id, poses.join(), flow, seed, tier ? levels : ''].join('|');
  if (!cache.has(k)) {
    let r = null;
    for (let t = 0; t < (flow === 'auto' ? 6 : tier ? 2 : 1) && (!r || r.missing); t++) { const q = solve(mol, poses, { flow, seed: hash(k) + t, tier }); if (!r || q.missing < r.missing) r = q; }
    cache.set(k, { mol: mol.id, name: mol.name, formula: mol.formula, flow, seed, levels: tier ? levels : 'auto', bonds: mol.bonds, grips: r.grips, missing: r.missing,
      atoms: r.atoms.map((a, i) => ({ ...a, el: mol.el[i] })) });
  }
  return structuredClone(cache.get(k));
}

export const EFFORT = { easy: 'Easy', medium: 'Medium', hard: 'Hard', any: 'Surprise me' };

export function makeJump({ n, orientation, points, effort = 'any', kinds = null, seed = Math.random() * 1e9 | 0, keep = [] }) {
  const R = rng(seed), pick = a => a[R() * a.length | 0];
  const all = MOLECULES.filter(m => m.n === n && canFly(m, orientation));
  let pool = all.filter(m => !kinds || kinds.includes(m.kind));
  if (!pool.length) pool = all;
  const flowPick = () => R() < .55 ? 'auto' : pick(['in', 'in', 'spin', 'out', 'same']);
  const good = (m, f) => { let p = makePoint(m, orientation, f); if (p.missing && f !== 'auto') p = makePoint(m, orientation, 'auto'); if (p.missing) p = makePoint(m, orientation, 'spin'); return p; };
  // Hard vertical jumps are built on more than one level: feet docks, or a closed ring over the others from 10 people up.
  const stacked = () => {
    const styles = n >= 10 ? ['ring', 'ring', 'feet'] : ['feet', 'feet', 'ring'];
    for (let t = 0; t < 10; t++) {
      const m = pick(pool), style = pick(styles); if (!tiersFor(m, style)) continue;
      const p = makePoint(m, orientation, pick(['auto', 'in', 'spin']), 1, style);
      if (!p.missing && p.grips.every(g => !isStretched(p, g))) return p;
    }
    return null;
  };
  const chance = !vertical(orientation) ? 0 : effort === 'hard' ? .75 : effort === 'any' ? .25 : 0;
  const out = [], tag = p => p.mol + p.flow + p.levels, seen = new Set();
  for (let k = 0; k < points; k++) {
    if (keep[k]) { out.push(keep[k]); seen.add(tag(keep[k])); continue; }
    const prev = out[k - 1], up = R() < chance || (effort === 'hard' && chance && k === points - 1 && !out.some(p => Math.max(...levelsOf(p)))), opts = [], used = new Set(out.map(p => p.mol));
    const fresh = pool.filter(m => !used.has(m.id)), from = fresh.length ? fresh : pool;
    for (let t = 0; t < (prev ? (n > 14 ? 4 : 6) : 1); t++) {
      let p = (up && stacked()) || good(pick(from), flowPick());
      for (let tries = 0; seen.has(tag(p)) && tries < 8; tries++) p = good(pick(pool), pick(Object.keys(FLOWS)));
      if (prev) p = fitAfter(prev, p);
      opts.push([prev ? transition(prev, p).effort : 0, p]);
    }
    opts.sort((a, b) => a[0] - b[0]);
    const fair = opts.filter(o => o[0] > .25);
    const list = fair.length ? fair : opts;
    const at = { easy: 0, medium: list.length >> 1, hard: list.length - 1, any: R() * list.length | 0 }[effort];
    out.push(list[at][1]); seen.add(tag(list[at][1]));
  }
  return { points: out, seed };
}

export function jumpName(points) {
  const names = [...new Set(points.map(p => p.name))];
  return names.length === 1 ? names[0] : names[0] + ' to ' + names[names.length - 1].replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase());
}
