// Turns a molecule into a flyable formation: atoms -> flyers, bonds -> grips.
// 1. find the shape's symmetry   2. search headings (kept symmetric)
// 3. hand out grips              4. nudge bodies so every grip is in reach
import { POSES, partLocal, REACH, ARM, wrap, toLocal, joint, sideOf, shoulderWorld, gripPoint, gripAt, partsOf, setLevels, isStretched, bodyGap, clearance } from './body.js';

const STEPS = 24, D = 2 * Math.PI / STEPS;
export const FLOWS = {
  auto: 'Best grips', in: 'Facing in', out: 'Facing out', same: 'All one way', spin: 'Pinwheel',
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** Rotations and mirrors that map the bond graph onto itself. */
export function symmetries(xy, bonds) {
  const n = xy.length, edge = new Set(bonds.flatMap(([a, b]) => [a * n + b, b * n + a])), out = [];
  const test = map => {
    const perm = [];
    for (const p of xy) {
      const q = map(p), j = xy.findIndex(r => Math.hypot(r[0] - q[0], r[1] - q[1]) < .12);
      if (j < 0 || perm.includes(j)) return null;
      perm.push(j);
    }
    return bonds.every(([a, b]) => edge.has(perm[a] * n + perm[b])) ? perm : null;
  };
  for (const k of [6, 5, 8, 7, 12, 10, 4, 3, 2]) {
    const t = 2 * Math.PI / k, c = Math.cos(t), s = Math.sin(t);
    const perm = test(([x, y]) => [x * c - y * s, x * s + y * c]);
    if (perm) out.push({ type: 'rot', k, t, perm });
  }
  out.sort((a, b) => b.k - a.k);
  for (let i = 0; i < 90; i++) {
    const t = i * Math.PI / 90, c = Math.cos(2 * t), s = Math.sin(2 * t); // axis at angle t
    const perm = test(([x, y]) => [x * c + y * s, x * s - y * c]);
    if (perm && !out.some(o => o.type === 'mir' && o.perm.join() === perm.join())) out.push({ type: 'mir', k: 2, t, perm });
  }
  return out;
}
const spinHeading = (sym, h) => sym.type === 'rot' ? h + sym.t : 2 * sym.t - Math.PI - h; // heading is measured from +y

/** Every way i or j could hold the other, with a comfort cost. */
/** legs: may vertical legs and feet be held? d: levels i is meant to be above j; then only a foot will do. */
function candidates(i, j, fi, fj, legs = true, d = 0) {
  const out = [], open = (f, up) => partsOf(f.p).filter(p => up ? p > 5 && Math.sign(partLocal(f.p, p)[2]) === up : p < 4 || legs || POSES[f.p].family === 'flat');
  const one = (a, fa, b, fb, parts) => {
    for (let hand = 0; hand < 2; hand++) for (const part of parts) {
      const g = gripPoint(fa, hand, fb, part), high = part > 3 && POSES[fb.p].family === 'vertical', c = handCost(fa, hand, g, high ? .3 : 0) + (part < 2 ? handCost(fb, part, g) : part < 4 ? .22 : POSES[fb.p].family === 'flat' ? .18 : .5);
      if (c < 3) out.push([c, a, hand, b, part]);
    }
  };
  one(i, fi, j, fj, open(fj, Math.sign(d)));
  one(j, fj, i, fi, open(fi, -Math.sign(d)).filter(p => p > 1)); // hand to hand is already counted
  return out;
}
/** slack: how much closer these two will be pulled later. At different heights people can fly closer together. */
function handCost(f, hand, g, slack = 0) {
  const side = sideOf(hand), l = toLocal(f, g), s = joint(f.p, 'sh', side);
  const dx = (l[0] - s[0]) * side, dy = l[1] - s[1], r = Math.hypot(dx, dy) - slack;
  if (r > REACH + .3) return 9;
  const off = Math.abs(Math.atan2(dx, dy) - .7); // comfortable: forward and about 40 degrees out
  return Math.max(0, r - REACH) * 7 + Math.max(0, .22 - r) * 2 + Math.max(0, off - .9) ** 2 * 1.6 + off * .06;
}

function assign(bonds, cands, sym, swap = false) {
  const key = (i, part) => i * 8 + part, used = new Set(), done = new Set(), grips = [], held = [];
  const all = [];
  cands.forEach((list, b) => { for (const c of list) all.push([c[0], b, c]); });
  all.sort((p, q) => p[0] - q[0]);
  const bondAt = sym && new Map(bonds.flatMap(([a, c], b) => [[a + ',' + c, b], [c + ',' + a, b]]));
  let cost = 0;
  const take = (group, c0) => {
    const u = new Set(), d = new Set();
    for (const [b, i, hand, j, part] of group) {
      const p = key(i, hand), q = key(j, part);
      if (done.has(b) || d.has(b) || used.has(p) || used.has(q) || u.has(p) || u.has(q)) return;
      u.add(p); u.add(q); d.add(b);
    }
    u.forEach(x => used.add(x)); d.forEach(x => done.add(x));
    for (const [b, ...g] of group) { grips.push(g); held.push([b, c0]); cost += c0; }
  };
  if (sym) for (const [c0, b, [, i, hand, j, part]] of all) {
    if (done.has(b)) continue;
    const group = [], seen = new Set(), flip = sym.type === 'mir' ? 1 : 0;
    let g = [i, hand, j, part];
    for (let t = 0; t < sym.k; t++) {
      const bb = bondAt.get(g[0] + ',' + g[2]);
      const same = g[3] < 2 ? [g[0] * 8 + g[1], g[2] * 8 + g[3]].sort().join() : g.join();
      if (seen.has(same)) break;
      seen.add(same); group.push([bb, ...g]);
      g = [sym.perm[g[0]], g[1] ^ flip, sym.perm[g[2]], g[3] ^ flip];
    }
    take(group, c0);
  }
  for (const [c0, b, [, ...g]] of all) if (!done.has(b)) take([[b, ...g]], c0 + (sym ? .3 : 0));
  // Someone left out? See whether one other grip can move to make room.
  if (swap && bonds.length - done.size < 4) bonds.forEach((_, b) => {
    if (done.has(b)) return;
    let best = null;
    for (const [c0, i, hand, j, part] of cands[b]) {
      const need = [key(i, hand), key(j, part)], block = grips.flatMap((g, k) => need.includes(key(g[0], g[1])) || need.includes(key(g[2], g[3])) ? [k] : []);
      if (block.length !== 1) continue;
      const k = block[0], old = grips[k], freed = [key(old[0], old[1]), key(old[2], old[3])];
      for (const [c1, ...g] of cands[held[k][0]]) {
        const spots = [key(g[0], g[1]), key(g[2], g[3])], sum = c0 + c1 - held[k][1];
        if (spots.some(x => need.includes(x) || (used.has(x) && !freed.includes(x))) || (best && sum >= best.sum)) continue;
        best = { sum, k, freed, need, spots, moved: g, c1, added: [i, hand, j, part], c0 };
      }
    }
    if (!best) return;
    best.freed.forEach(x => used.delete(x)); [...best.need, ...best.spots].forEach(x => used.add(x));
    grips[best.k] = best.moved; held[best.k][1] = best.c1; grips.push(best.added); held.push([b, best.c0]); done.add(b); cost += best.sum;
  });
  return { grips, cost: cost + (bonds.length - done.size) * 7, used, missing: bonds.length - done.size };
}

/**
 * @param shape {xy, bonds} with bond length 1
 * @param poses one pose key per atom
 * @param tier optional level per atom; bonds between levels become foot grips
 * @returns {atoms:[{x,y,h,p}], grips, missing}
 */
export function solve(shape, poses, { flow = 'auto', seed = 1, tier = null } = {}) {
  const n = shape.xy.length, R = rng(seed), bonds = shape.bonds;
  const scale = poses.reduce((s, p) => s + POSES[p].bond, 0) / n;
  const atoms = shape.xy.map(([x, y], i) => ({ x: x * scale, y: y * scale, z: tier ? tier[i] * 1.1 : 0, h: 0, p: poses[i] }));
  const syms = symmetries(shape.xy, bonds).filter(s => s.perm.every((j, i) => poses[i] === poses[j] && (!tier || tier[i] === tier[j])));
  const rot = syms.find(s => s.type === 'rot' && s.k > 2), mir = syms.filter(s => s.type === 'mir'), c2 = syms.find(s => s.type === 'rot' && s.k === 2);
  const options = flow === 'same' ? [null] : flow === 'spin' ? [rot || c2 || null]
    : [rot, mir[0], mir[1], c2].filter(Boolean).slice(0, n > 9 ? 1 : 2);
  if (!options.length) options.push(null);

  const cen = atoms.reduce((c, a) => [c[0] + a.x / n, c[1] + a.y / n], [0, 0]);
  // On a ring or star "in" means the centre; on other shapes a flyer near the middle faces its own neighbours.
  const nb = atoms.map(() => []);
  for (const [a, b] of bonds) { nb[a].push(b); nb[b].push(a); }
  const inward = atoms.map((a, i) => {
    let dx = cen[0] - a.x, dy = cen[1] - a.y;
    if (Math.hypot(dx, dy) < .3 * scale) { const b = atoms[nb[i][0] ?? i]; dx = b.x - a.x; dy = b.y - a.y; }
    return Math.atan2(-dx, dy);
  });
  const sameAxis = flow === 'same' ? bestSameHeading(atoms, bonds) : 0;
  const goal = { in: i => inward[i], out: i => inward[i] + Math.PI, spin: i => inward[i] + Math.PI / 2, same: () => sameAxis }[flow];
  const near = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (Math.hypot(atoms[i].x - atoms[j].x, atoms[i].y - atoms[j].y) < 2.3) near.push([i, j]);

  // hands and elbows run out quickly on vertical flyers, so crowded shapes need grips shuffled to fit
  const tight = poses.some(p => POSES[p].family === 'vertical');
  // a leg or foot grip changes someone's height, which only works where it does not have to add up around a ring
  const free = bonds.map(b => !tier && isBridge(n, bonds, b)), gap = tier ? (i, j) => tier[i] - tier[j] : () => 0;
  let best = null;
  for (let o = 0; o < options.length; o++) {
    const sym = options[o];
    const { orbits, apply } = orbitsOf(n, sym);
    const cache = bonds.map(() => new Map()), clash = near.map(() => new Map());
    const evaluate = H => {
      const f = atoms.map((a, i) => ({ ...a, h: H[i] })), q = H.map(h => Math.round(h * 100));
      const cands = bonds.map(([i, j], b) => {
        const k = q[i] + '_' + q[j];
        let v = cache[b].get(k); if (!v) cache[b].set(k, v = candidates(i, j, f[i], f[j], free[b], gap(i, j)));
        return v;
      });
      const r = assign(bonds, cands, sym, tight);
      near.forEach(([i, j], b) => {
        const k = q[i] + '_' + q[j];
        let v = clash[b].get(k);
        if (v === undefined) { const m = clearance(f[i], f[j]) - bodyGap(f[i], f[j]); clash[b].set(k, v = m > 0 ? 1 + m * 9 : 0); }
        r.cost += v;
      });
      if (goal) for (let i = 0; i < n; i++) r.cost += (1 - Math.cos(H[i] - goal(i))) * (flow === 'same' ? 20 : 1.6);
      return r;
    };
    const starts = flow === 'auto' ? ['in', 'spin', 'out', 'rand'] : ['goal'];
    for (const kind of starts) {
      const H = new Array(n).fill(0);
      for (const o of orbits) {
        const i = o[0];
        apply(H, o, kind === 'goal' ? goal(i) : kind === 'rand' ? R() * 2 * Math.PI : inward[i] + { in: 0, out: Math.PI, spin: Math.PI / 2 }[kind]);
      }
      let cur = evaluate(H);
      const rounds = n > 14 ? 2 : 3;
      for (let round = 0; round < rounds && flow !== 'same'; round++) {
        let moved = false;
        for (const o of orbits.slice().sort(() => R() - .5)) {
          const keep = o.map(i => H[i]), base = H[o[0]];
          let bestH = null;
          const list = o.axis != null ? [o.axis, o.axis + Math.PI] : Array.from({ length: STEPS - 1 }, (_, k) => base + (k + 1) * D);
          for (const h of list) {
            apply(H, o, h);
            const r = evaluate(H);
            if (r.cost < cur.cost - 1e-6) { cur = r; bestH = H.slice(); }
          }
          if (bestH) { for (let i = 0; i < n; i++) H[i] = bestH[i]; moved = true; } else o.forEach((i, k) => H[i] = keep[k]);
        }
        if (!moved) break;
      }
      const score = cur.cost + R() * .4;
      if (!best || score < best.score) best = { score, H: H.slice(), grips: cur.grips, missing: cur.missing };
    }
    // a symmetric answer that leaves someone hanging: try again without symmetry
    if (o === options.length - 1 && sym && best.missing) options.push(null);
  }
  atoms.forEach((a, i) => a.h = wrap(best.H[i]));
  setLevels({ atoms, grips: best.grips }); relax(atoms, best.grips);
  let { grips } = best;
  const used = new Set(grips.flatMap(([i, h, j, p]) => [i * 8 + h, j * 8 + p]));
  // Whatever moved into comfortable reach while relaxing still gets its grip; double bonds get a second one.
  const linked = (i, j) => grips.filter(g => (g[0] === i && g[2] === j) || (g[0] === j && g[2] === i)).length;
  for (const pass of [0, 1]) for (const [i, j, order] of bonds) {
    const have = linked(i, j);
    if (pass ? (order < 2 || have !== 1) : have) continue;
    const free = candidates(i, j, atoms[i], atoms[j], !have && !tier && isBridge(n, bonds, bonds.find(b => b[0] === i && b[1] === j)), gap(i, j)).filter(c => c[0] < (pass ? .5 : 1.6) && !used.has(c[1] * 8 + c[2]) && !used.has(c[3] * 8 + c[4])).sort((a, b) => a[0] - b[0])[0];
    if (free) { const [, a, h, b, p] = free; grips.push([a, h, b, p]); used.add(a * 8 + h); used.add(b * 8 + p); }
  }
  setLevels({ atoms, grips }); recentre(atoms);
  return { atoms, grips, missing: bonds.filter(([i, j]) => !linked(i, j)).length };
}

/** Would cutting this bond split the molecule in two? */
function isBridge(n, bonds, bond) {
  const seen = new Set([bond[0]]), q = [bond[0]];
  while (q.length) { const i = q.pop(); for (const b of bonds) if (b !== bond) { const j = b[0] === i ? b[1] : b[1] === i ? b[0] : -1; if (j >= 0 && !seen.has(j)) { seen.add(j); q.push(j); } } }
  return !seen.has(bond[1]);
}

function bestSameHeading(atoms, bonds) {
  let best = [1e9, 0];
  for (let k = 0; k < STEPS; k++) {
    const h = k * D, f = atoms.map(a => ({ ...a, h })), c = assign(bonds, bonds.map(([i, j]) => candidates(i, j, f[i], f[j])), null).cost;
    if (c < best[0] - .01) best = [c, h];
  }
  return best[1];
}

function orbitsOf(n, sym) {
  const seen = new Set(), orbits = [];
  for (let i = 0; i < n; i++) if (!seen.has(i)) {
    const o = [i]; seen.add(i);
    if (sym) for (let j = sym.perm[i]; !seen.has(j); j = sym.perm[j]) { o.push(j); seen.add(j); }
    if (sym?.type === 'mir' && o.length === 1) o.axis = sym.t - Math.PI / 2; // on the mirror line: face along it
    orbits.push(o);
  }
  const apply = (H, o, h) => {
    if (o.axis != null && Math.abs(Math.sin(h - o.axis)) > .01) h = Math.cos(h - o.axis) >= 0 ? o.axis : o.axis + Math.PI;
    for (const i of o) { H[i] = h; h = sym ? spinHeading(sym, h) : h; }
  };
  return { orbits, apply };
}

/** Small position fixes: bring grips into reach, push overlapping bodies apart. */
export function relax(atoms, grips, rounds = 80) {
  const home = atoms.map(a => [a.x, a.y]);
  for (let r = 0; r < rounds; r++) {
    const d = atoms.map(() => [0, 0, 0]);
    const push = (i, x, y) => { d[i][0] += x; d[i][1] += y; d[i][2]++; };
    for (const [i, hand, j, part] of grips) {
      const g = gripAt({ atoms, grips }, [i, hand, j, part]), s = shoulderWorld(atoms[i], hand);
      const dx = g[0] - s[0], dy = g[1] - s[1], L = Math.hypot(dx, dy) || 1e-3;
      const e = L > ARM * 1.85 ? L - ARM * 1.85 : L < .2 ? L - .2 : 0;
      if (e) { const k = (part < 2 ? 1 : .5) * e / L; push(i, dx * k, dy * k); push(j, -dx * k, -dy * k); }
    }
    for (let i = 0; i < atoms.length; i++) for (let j = 0; j < i; j++) {
      const dx = atoms[i].x - atoms[j].x, dy = atoms[i].y - atoms[j].y, L = Math.hypot(dx, dy) || 1e-3;
      if (L > 2) continue;
      const m = clearance(atoms[i], atoms[j]) - bodyGap(atoms[i], atoms[j]);
      if (m > 0) { push(i, dx / L * m * .5, dy / L * m * .5); push(j, -dx / L * m * .5, -dy / L * m * .5); }
    }
    atoms.forEach((a, i) => {
      const c = Math.max(1, d[i][2] * .6);
      a.x += d[i][0] / c + (home[i][0] - a.x) * .015; a.y += d[i][1] / c + (home[i][1] - a.y) * .015;
    });
  }
}
export function recentre(atoms) {
  const n = atoms.length, x = atoms.reduce((s, a) => s + a.x, 0) / n, y = atoms.reduce((s, a) => s + a.y, 0) / n;
  for (const a of atoms) { a.x -= x; a.y -= y; }
}

/** Best heading and grip for linking flyer i to flyer j, leaving everyone else alone. turn = may i be turned? */
export function dockOne(atoms, grips, i, j, turn = true, legs = true) {
  const used = new Set(grips.flatMap(([a, h, b, p]) => [a * 8 + h, b * 8 + p]));
  let best = null;
  for (let k = 0; k < (turn ? STEPS : 1); k++) {
    const f = { ...atoms[i], h: atoms[i].h + k * D };
    let c0 = 0;
    atoms.forEach((a, q) => { if (q !== i) { const m = clearance(f, a) - bodyGap(f, a); if (m > 0) c0 += 1 + m * 9; } });
    for (const [c, ...g] of candidates(i, j, f, atoms[j], legs)) if (!used.has(g[0] * 8 + g[1]) && !used.has(g[2] * 8 + g[3]) && (!best || c + c0 < best.c)) best = { c: c + c0, h: wrap(f.h), g };
  }
  if (!best) return false;
  atoms[i].h = best.h; grips.push(best.g);
  return true;
}

/** Set heights, and repair grips that cannot be held: a part this flyer does not offer, or a leg out of reach. */
export function heal(pt) {
  setLevels(pt);
  const wrong = g => !partsOf(pt.atoms[g[2]].p).includes(g[3]) || (g[3] > 3 && POSES[pt.atoms[g[2]].p].family === 'vertical' && isStretched(pt, g));
  if (!pt.grips.some(wrong)) return pt;
  relax(pt.atoms, pt.grips, 60);
  const bad = pt.grips.filter(wrong);
  pt.grips = pt.grips.filter(g => !bad.includes(g));
  for (const [i, , j] of bad) {
    if (pt.grips.some(g => (g[0] === i && g[2] === j) || (g[0] === j && g[2] === i))) continue;
    dockOne(pt.atoms, pt.grips, i, j, !pt.grips.some(g => g[0] === i || g[2] === i), false); // only turn someone who holds nobody else
  }
  setLevels(pt); relax(pt.atoms, pt.grips, 60); recentre(pt.atoms);
  return pt;
}
