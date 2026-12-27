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
// 0,1 = left/right hand; 2,3 = left/right upper arm; 4,5 = left/right leg.
export const PARTS = ['left hand', 'right hand', 'left arm', 'right arm', 'left leg', 'right leg'];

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
  if (part < 4) return POSES[pose].family === 'flat' ? [side * .35, .22, .04] : [side * .34, .04, 0];
  if (POSES[pose].family === 'flat') return [side * J.knee[0], -.64, J.knee[2]];
  return [side * .2, -.12, pose === 'up' ? -.3 : .3];
}
export const shoulderWorld = (f, hand) => toWorld(f, joint(f.p, 'sh', sideOf(hand)));

/** Where flyer i's `hand` ends up when it takes `part` of flyer j. */
export function gripPoint(fi, hand, fj, part) {
  if (part < 2) { // hand to hand: meet halfway between the two shoulders
    const a = shoulderWorld(fi, hand), b = shoulderWorld(fj, part);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }
  return toWorld(fj, partLocal(fj.p, part));
}
export const gripLength = (fi, hand, fj, part) => {
  const s = shoulderWorld(fi, hand), g = gripPoint(fi, hand, fj, part);
  return Math.hypot(s[0] - g[0], s[1] - g[1]);
};
export const isStretched = (atoms, [i, hand, j, part]) => gripLength(atoms[i], hand, atoms[j], part) > REACH + .04;

/** Elbow position (local) for a hand at local point `t`. */
export function elbowFor(pose, side, t) {
  const s = joint(pose, 'sh', side), dx = t[0] - s[0], dy = t[1] - s[1];
  const d = Math.max(1e-4, Math.hypot(dx, dy)), m = d / 2, k = Math.sqrt(Math.max(0, ARM * ARM - m * m));
  const nx = -dy / d, ny = dx / d, mx = s[0] + dx / 2, my = s[1] + dy / 2;
  // of the two bends, take the one further out from the body
  const a = [mx + nx * k, my + ny * k], b = [mx - nx * k, my - ny * k];
  return a[0] * side - a[1] * .3 > b[0] * side - b[1] * .3 ? a : b;
}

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
export const clearance = (f, g) => (CLEAR[POSES[f.p].family] + CLEAR[POSES[g.p].family]) / 2;
