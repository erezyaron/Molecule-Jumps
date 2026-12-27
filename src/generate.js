// Jump ideas: pick molecules with the right number of atoms and chain them into a sequence.
import { MOLECULES } from '../data/molecules.js';
import { solve, rng, hash, FLOWS } from './solver.js';
import { fitAfter, transition } from './plan.js';

export { MOLECULES };
export const byId = new Map(MOLECULES.map(m => [m.id, m]));
export const SIZES = [2, 24];
export const KINDS = { simple: 'Small molecules', chain: 'Chains', branched: 'Branched', functional: 'Everyday', ring: 'Rings', aromatic: 'Aromatics', famous: 'Famous' };

export const ORIENTATIONS = {
  belly: { label: 'Belly', note: 'Flat, classic relative work' },
  back: { label: 'Back', note: 'Everyone on their back' },
  up: { label: 'Head-up', note: 'Sit or stand' },
  down: { label: 'Head-down', note: 'Vertical, head to earth' },
  mixflat: { label: 'Belly + back', note: 'Neighbours alternate' },
  mixvert: { label: 'Up + down', note: 'Neighbours alternate' },
};
/** One pose per atom. The mixes alternate along bonds, so every grip links two orientations where the shape allows. */
export function posesFor(mol, o) {
  if (ORIENTATIONS[o] && !o.startsWith('mix')) return mol.el.map(() => o);
  const [a, b] = o === 'mixflat' ? ['belly', 'back'] : ['down', 'up'], out = [];
  for (let s = 0; s < mol.n; s++) if (!out[s]) {
    out[s] = a; const q = [s];
    while (q.length) { const i = q.shift(); for (const [x, y] of mol.bonds) { const j = x === i ? y : y === i ? x : -1; if (j >= 0 && !out[j]) { out[j] = out[i] === a ? b : a; q.push(j); } } }
  }
  return out;
}

const cache = new Map();
export function makePoint(mol, orientation, flow = 'auto', seed = 1) {
  const k = [mol.id, orientation, flow, seed].join('|');
  if (!cache.has(k)) {
    let r = null;
    for (let t = 0; t < (flow === 'auto' ? 6 : 1) && (!r || r.missing); t++) { const q = solve(mol, posesFor(mol, orientation), { flow, seed: hash(k) + t }); if (!r || q.missing < r.missing) r = q; }
    cache.set(k, { mol: mol.id, name: mol.name, formula: mol.formula, flow, seed, bonds: mol.bonds, grips: r.grips, missing: r.missing,
      atoms: r.atoms.map((a, i) => ({ ...a, el: mol.el[i] })) });
  }
  return structuredClone(cache.get(k));
}

export const EFFORT = { easy: 'Easy', medium: 'Medium', hard: 'Hard', any: 'Surprise me' };

export function makeJump({ n, orientation, points, effort = 'any', kinds = null, seed = Math.random() * 1e9 | 0, keep = [] }) {
  const R = rng(seed), pick = a => a[R() * a.length | 0];
  const all = MOLECULES.filter(m => m.n === n);
  let pool = all.filter(m => !kinds || kinds.includes(m.kind));
  if (!pool.length) pool = all;
  const flowPick = () => R() < .55 ? 'auto' : pick(['in', 'in', 'spin', 'out', 'same']);
  const good = (m, f) => { let p = makePoint(m, orientation, f); if (p.missing && f !== 'auto') p = makePoint(m, orientation, 'auto'); if (p.missing) p = makePoint(m, orientation, 'spin'); return p; };
  const out = [], tag = p => p.mol + p.flow, seen = new Set();
  for (let k = 0; k < points; k++) {
    if (keep[k]) { out.push(keep[k]); seen.add(tag(keep[k])); continue; }
    const prev = out[k - 1], opts = [], used = new Set(out.map(p => p.mol));
    const fresh = pool.filter(m => !used.has(m.id)), from = fresh.length ? fresh : pool;
    for (let t = 0; t < (prev ? (n > 14 ? 4 : 6) : 1); t++) {
      let p = good(pick(from), flowPick());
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
