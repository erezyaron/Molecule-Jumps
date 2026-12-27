// A flyer's body, in metres, seen from above. Local axes: x = right, y = forward, z = up.
// Shoulders sit at z = 0 in every orientation, because that is the level grips are taken on.

export const POSES = {
  belly: {
    label: 'Belly', family: 'flat', bond: 1.45,
    joints: { head: [0, .43, .06], sh: [.19, .2, 0], elbow: [.46, .24, .08], hand: [.44, .54, .14], hip: [.1, -.3, -.05], knee: [.21, -.68, -.02], foot: [.25, -.92, .3] },
  },
  back: {
    label: 'Back', family: 'flat', bond: 1.45,
    joints: { head: [0, .43, .04], sh: [.19, .2, 0], elbow: [.47, .22, .1], hand: [.46, .52, .18], hip: [.1, -.3, -.08], knee: [.2, -.66, .16], foot: [.24, -.94, .22] },
  },
  up: {
    label: 'Head-up', family: 'vertical', bond: 1.2,
    joints: { head: [0, .03, .3], sh: [.2, 0, 0], elbow: [.44, .06, -.06], hand: [.5, .32, .04], hip: [.1, -.06, -.52], knee: [.17, .36, -.5], foot: [.19, .3, -.95] },
  },
  down: {
    label: 'Head-down', family: 'vertical', bond: 1.2,
    joints: { head: [0, .03, -.3], sh: [.2, 0, 0], elbow: [.44, .06, .06], hand: [.5, .32, -.04], hip: [.1, -.05, .52], knee: [.21, -.02, .87], foot: [.27, -.27, 1.2] },
  },
};
export const POSE_KEYS = Object.keys(POSES);

export const ARM = .3;             // length of each half of the arm
export const REACH = ARM * 2 + .03; // shoulder to grip, arm almost straight

// Places a hand can hold. Codes are stored in saved jumps, so keep their order.
// 0,1 = left/right hand; 2,3 = left/right elbow; 4,5 = left/right leg; 6,7 = left/right foot (head-up and head-down only).
// Nothing here is on the rig or harness, and nothing should be: those are never grips.
export const PARTS = ['left hand', 'right hand', 'left elbow', 'right elbow', 'left leg', 'right leg', 'left foot', 'right foot'];

export const partsOf = pose => POSES[pose].family === 'flat' ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7];

/** Name a part from the flyer's own point of view. On your back or head-down, your left and right swap when seen from above. */
export const partName = (pose, part) => PARTS[pose === 'back' || pose === 'down' ? part ^ 1 : part];

export const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
// Heading 0 faces "up" the page (+y); positive turns are counter-clockwise.
export const toWorld = (f, [x, y]) => {
  const c = Math.cos(f.h), s = Math.sin(f.h);
  return [f.x + x * c - y * s, f.y + x * s + y * c];
};
export const toLocal = (f, [x, y]) => {
  const c = Math.cos(f.h), s = Math.sin(f.h), dx = x - f.x, dy = y - f.y;
  return [dx * c + dy * s, -dx * s + dy * c];
};
export const joint = (pose, name, side = 1) => {
  const [x, y, z] = POSES[pose].joints[name];
  return [x * side, y, z];
};
export const sideOf = part => (part % 2 ? 1 : -1);

export function partLocal(pose, part) {
  const side = sideOf(part), J = POSES[pose].joints;
  if (part < 2) return joint(pose, 'hand', side);
  if (part < 4) return joint(pose, 'elbow', side);
  if (POSES[pose].family === 'flat') return [side * J.knee[0], -.64, J.knee[2] + .06];
  if (part > 5) return joint(pose, 'foot', side);
  return joint(pose, 'knee', side).map((v, n) => v + (joint(pose, 'foot', side)[n] - v) * .3); // on the shin, just past the knee
}
export const shoulderWorld = (f, hand) => toWorld(f, joint(f.p, 'sh', sideOf(hand)));

/** Where flyer i's `hand` lands on `part` of flyer j, with j's arms at rest. The solver's estimate; see gripAt. */
export function gripPoint(fi, hand, fj, part) {
  if (part < 2) { // hand to hand: meet halfway between the two shoulders
    const a = shoulderWorld(fi, hand), b = shoulderWorld(fj, part);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }
  return toWorld(fj, partLocal(fj.p, part));
}
/** Elbow position (local) for a hand at local point `t`. */
export function elbowFor(pose, side, t) {
  const s = joint(pose, 'sh', side), dx = t[0] - s[0], dy = t[1] - s[1];
  const d = Math.max(1e-4, Math.hypot(dx, dy)), m = d / 2, k = Math.sqrt(Math.max(0, ARM * ARM - m * m));
  const nx = -dy / d, ny = dx / d, mx = s[0] + dx / 2, my = s[1] + dy / 2;
  // of the two bends, take the one further out from the body
  const a = [mx + nx * k, my + ny * k], b = [mx - nx * k, my - ny * k];
  return a[0] * side - a[1] * .3 > b[0] * side - b[1] * .3 ? a : b;
}

/**
 * One arm of flyer i as it really is, given everyone's grips: local [x, y, z] of the hand and elbow.
 * An elbow moves with its own hand, so a grip on an elbow has to follow it.
 */
export function armOf(pt, i, hand) {
  const a = pt.atoms[i], side = sideOf(hand), g = gripOf(pt, i, hand);
  if (!g) return { hand: joint(a.p, 'hand', side), elbow: joint(a.p, 'elbow', side), k: 0, grip: null };
  return { ...bend(a, side, gripAt(pt, g), g[4] ?? 1), k: g[4] ?? 1, grip: g };
}
const gripOf = (pt, i, hand) => pt.grips.find(g => (g[0] === i && g[1] === hand) || (g[2] === i && g[3] === hand));
function bend(a, side, w, k) {
  const rest = joint(a.p, 'hand', side), restE = joint(a.p, 'elbow', side), mix = (p, q) => p.map((v, n) => v + (q[n] - v) * k);
  const h = mix(rest, [...toLocal(a, w), w[2] - (a.z || 0)]), e = elbowFor(a.p, side, h);
  return { hand: h, elbow: mix(restE, [e[0], e[1], h[2] / 2]) };
}
const lift = (a, l) => [...toWorld(a, l), l[2] + (a.z || 0)];

/** World [x, y, z] of a grip. */
export function gripAt(pt, g) {
  const [i, hand, j, part] = g, A = pt.atoms;
  if (part < 2) return [...gripPoint(A[i], hand, A[j], part), ((A[i].z || 0) + (A[j].z || 0)) / 2];
  if (part > 3) return lift(A[j], partLocal(A[j].p, part));
  // Follow the chain of hands on elbows. In a pinwheel it can close into a loop, and then all of it is solved together.
  const chain = [[j, part - 2]];
  for (;;) {
    const [q, h] = chain.at(-1), n = gripOf(pt, q, h);
    if (!n || n[0] !== q || n[1] !== h || n[3] < 2 || n[3] > 3) return lift(A[j], armOf(pt, j, part - 2).elbow);
    const at = chain.findIndex(c => c[0] === n[2] && c[1] === n[3] - 2);
    if (at > 0) return lift(A[j], armOf(pt, j, part - 2).elbow);
    if (at === 0) break;
    chain.push([n[2], n[3] - 2]);
  }
  // start from the same member whoever asks, so everyone gets the same answer
  const first = chain.reduce((m, c, k) => c[0] * 2 + c[1] < chain[m][0] * 2 + chain[m][1] ? k : m, 0), loop = [...chain.slice(first), ...chain.slice(0, first)];
  let E = loop.map(([q, h]) => lift(A[q], joint(A[q].p, 'elbow', sideOf(h))));
  for (let t = 0; t < 60; t++) E = E.map((e, n) => { const [q, h] = loop[n], w = lift(A[q], bend(A[q], sideOf(h), E[(n + 1) % E.length], gripOf(pt, q, h)[4] ?? 1).elbow); return e.map((v, x) => v * .6 + w[x] * .4); });
  return E[loop.findIndex(c => c[0] === j && c[1] === part - 2)];
}
export const gripLength = (pt, g) => {
  const s = shoulderWorld(pt.atoms[g[0]], g[1]), w = gripAt(pt, g);
  return Math.hypot(s[0] - w[0], s[1] - w[1], (pt.atoms[g[0]].z || 0) - w[2]);
};
/** Set everyone's height. Holding a leg or foot of a vertical flyer means flying at the height of that leg or foot. */
export function setLevels(pt) {
  const A = pt.atoms, n = A.length, near = A.map(() => []);
  for (const [i, , j, part] of pt.grips) {
    const d = part > 3 && POSES[A[j].p].family === 'vertical' ? partLocal(A[j].p, part)[2] : 0; // how far i is above j
    near[i].push([j, d]); near[j].push([i, -d]);
  }
  const z = Array(n).fill(null);
  for (let s = 0; s < n; s++) if (z[s] === null) {
    z[s] = 0; const q = [s];
    while (q.length) { const i = q.shift(); for (const [j, d] of near[i]) if (z[j] === null) { z[j] = z[i] - d; q.push(j); } }
  }
  if (pt.grips.some(g => g[3] > 3)) for (let t = 0; t < 40; t++) for (let i = 0; i < n; i++) if (near[i].length) z[i] = near[i].reduce((s, [j, d]) => s + z[j] + d, 0) / near[i].length; // share out any disagreement in a ring
  const mid = z.reduce((s, v) => s + v, 0) / n; A.forEach((a, i) => a.z = z[i] - mid);
  return pt;
}
export const isStretched = (pt, g) => gripLength(pt, g) > REACH + .04;

// Body as a capsule (flat) or a disc (vertical), for collision checks.
const spine = f => POSES[f.p].family === 'flat' ? [toWorld(f, [0, .45]), toWorld(f, [0, -.82])] : [[f.x, f.y], [f.x, f.y]];
const ptSeg = (p, a, b) => {
  const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
};
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
export function bodyGap(f, g) {
  const [a, b] = spine(f), [c, d] = spine(g);
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
  return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
}
export const CLEAR = { flat: .5, vertical: .62 };
// people on different levels can fly closer together than people side by side
export const clearance = (f, g) => Math.abs((f.z || 0) - (g.z || 0)) > .8 && POSES[f.p].family === 'vertical' && POSES[g.p].family === 'vertical' ? .45 : (CLEAR[POSES[f.p].family] + CLEAR[POSES[g.p].family]) / 2;
/** Which level each flyer is on, 0 being the lowest. */
export function levelsOf(pt) {
  const z = pt.atoms.map(a => a.z || 0), out = z.map(() => 0); let level = 0, last = null;
  for (const i of z.map((_, i) => i).sort((a, b) => z[a] - z[b])) { if (last !== null && z[i] - last > .45) level++; out[i] = level; last = z[i]; }
  return out;
}
