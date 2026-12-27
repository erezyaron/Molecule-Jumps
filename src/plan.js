// Everything about moving between points: who goes where, how far, and how long there is to do it.
import { POSES, wrap, levelsOf } from './body.js';

/** Hungarian assignment: returns row -> column with the least total cost. */
export function hungarian(C) {
  const n = C.length, u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const min = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) if (!used[j]) {
        const c = C[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < min[j]) { min[j] = c; way[j] = j0; }
        if (min[j] < d) { d = min[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else min[j] -= d;
      j0 = j1;
    } while (p[j0]);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = Array(n); for (let j = 1; j <= n; j++) out[p[j] - 1] = j - 1;
  return out;
}

export const rotatePoint = (pt, t) => {
  const c = Math.cos(t), s = Math.sin(t);
  return { ...pt, atoms: pt.atoms.map(a => ({ ...a, x: a.x * c - a.y * s, y: a.x * s + a.y * c, h: wrap(a.h + t) })) };
};
export const mirrorPoint = pt => ({
  ...pt, atoms: pt.atoms.map(a => ({ ...a, x: -a.x, h: wrap(-a.h) })),
  grips: pt.grips.map(([i, h, j, p]) => [i, h ^ 1, j, p ^ 1]),
});
/** perm[slot] = index in pt that this slot flies. */
export function permutePoint(pt, perm) {
  const inv = []; perm.forEach((o, s) => inv[o] = s);
  return {
    ...pt, atoms: perm.map(o => pt.atoms[o]),
    bonds: pt.bonds.map(([a, b, o]) => [inv[a], inv[b], o]), grips: pt.grips.map(([i, h, j, p]) => [inv[i], h, inv[j], p]),
  };
}

const moveCost = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + ((a.z || 0) - (b.z || 0)) ** 2 + .35 * wrap(a.h - b.h) ** 2 + (a.p === b.p ? 0 : 2);

/** Turn, flip and re-slot the next point so the group as a whole moves as little as possible. */
export function fitAfter(prev, next) {
  let best = null;
  for (const m of [next, mirrorPoint(next)]) for (let k = 0; k < 24; k++) {
    const r = rotatePoint(m, k * Math.PI / 12);
    const C = prev.atoms.map(a => r.atoms.map(b => moveCost(a, b))), perm = hungarian(C);
    const cost = perm.reduce((s, j, i) => s + C[i][j], 0);
    if (!best || cost < best.cost - 1e-6) best = { cost, r, perm };
  }
  return permutePoint(best.r, best.perm);
}

export function transition(a, b) {
  const moves = a.atoms.map((p, i) => Math.hypot(p.x - b.atoms[i].x, p.y - b.atoms[i].y, (p.z || 0) - (b.atoms[i].z || 0)));
  const turns = a.atoms.map((p, i) => Math.abs(wrap(p.h - b.atoms[i].h)));
  const flips = a.atoms.filter((p, i) => p.p !== b.atoms[i].p).length;
  const n = moves.length, mean = moves.reduce((s, x) => s + x, 0) / n, turn = turns.reduce((s, x) => s + x, 0) / n;
  const max = Math.max(...moves), effort = mean + turn * .45 + max * .25 + flips / n * 1.5 + Math.max(0, n - 4) * .03 + Math.max(...levelsOf(b)) * .5;
  return { moves, turns, mean, max, far: moves.indexOf(max), bigTurns: turns.filter(t => t > Math.PI / 2 + .1).length, flips, effort,
    level: effort < 1.35 ? 'Easy' : effort < 2.3 ? 'Medium' : 'Hard' };
}

const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
/** In-between frame: let go (0-.18), fly (.12-.88), take new grips (.82-1). */
export function tween(a, b, t) {
  const e = ease((t - .12) / .76), hold = a.grips.map(g => [...g, 1 - ease(t / .18)]), take = b.grips.map(g => [...g, ease((t - .82) / .18)]);
  const open = 1 + .14 * Math.sin(Math.PI * e); // breathe outwards so paths do not cut through people
  return {
    ...(t < .5 ? a : b), bonds: t < .15 ? a.bonds : t > .85 ? b.bonds : [],
    atoms: a.atoms.map((p, i) => { const q = b.atoms[i]; return { x: (p.x + (q.x - p.x) * e) * open, y: (p.y + (q.y - p.y) * e) * open, z: (p.z || 0) + ((q.z || 0) - (p.z || 0)) * e, h: p.h + wrap(q.h - p.h) * e, p: e < .5 ? p.p : q.p, from: p.p, to: q.p, mix: e, el: e < .5 ? p.el : q.el }; }),
    grips: (t < .5 ? hold : take).filter(g => g[4] > .01),
  };
}

/** Rough freefall time. First 10 s cover about 1,000 ft, then about 176 ft/s flat, 235 ft/s vertical. */
export function freefall({ exit, breakoff, family }) {
  const d = Math.max(0, exit - breakoff), v = family === 'vertical' ? 235 : 176;
  return Math.round(d <= 1000 ? Math.sqrt(d / 1000) * 10 : 10 + (d - 1000) / v);
}
/** USPA SIM: break off at least 1,500 ft above the highest planned deployment for groups up to 5, 2,000 ft for 6 or more. */
export const minBreakoff = (n, deploy) => deploy + (n >= 6 ? 2000 : 1500);

export function pointWarnings(pt) {
  const fam = new Set(pt.atoms.map(a => POSES[a.p].family));
  return { mixedSpeed: fam.size > 1 };
}
