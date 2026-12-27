import test from 'node:test';
import assert from 'node:assert/strict';
import { MOLECULES, byId, SIZES, ORIENTATIONS, makePoint, makeJump, posesFor, canFly } from '../src/generate.js';
import { isStretched, gripAt, armOf, partsOf, levelsOf, toWorld, POSES, bodyGap, clearance, partName } from '../src/body.js';
import { symmetries, heal } from '../src/solver.js';
import { hungarian, fitAfter, transition, tween, mirrorPoint, minBreakoff, freefall } from '../src/plan.js';
import { encode, decode, clean } from '../src/store.js';

const dup = p => { const u = p.grips.flatMap(([i, h, j, q]) => [i * 8 + h, j * 8 + q]); return u.length !== new Set(u).size; };

test('every group size has at least one molecule', () => { for (let n = SIZES[0]; n <= SIZES[1]; n++) assert.ok(MOLECULES.some(m => m.n === n), `${n}-way`); });
test('molecule data is sound', () => {
  assert.equal(byId.size, MOLECULES.length);
  for (const m of MOLECULES) { assert.equal(m.el.length, m.n); assert.equal(m.xy.length, m.n); for (const [a, b] of m.bonds) assert.ok(a !== b && a < m.n && b < m.n); }
});
for (const o of Object.keys(ORIENTATIONS)) test(`every bond is held, one hand per grip: ${o}`, () => {
  let far = 0, close = 0, grips = 0;
  for (const m of MOLECULES.filter((x, i) => canFly(x, o) && (x.n < 13 || i % 5 === 0))) {
    const p = makePoint(m, o); assert.equal(p.missing, 0, `${m.id} ${o}`); assert.ok(!dup(p), `${m.id} ${o} reuses a hand`);
    grips += p.grips.length; far += p.grips.filter(g => isStretched(p, g)).length;
    p.atoms.forEach((a, i) => p.atoms.slice(0, i).forEach(b => { if (bodyGap(a, b) < clearance(a, b) * .5) close++; }));
  }
  assert.ok(far / grips < .015, `${far} of ${grips} grips out of reach`); assert.ok(close / grips < .01, `${close} body overlaps`);
});
test('benzene facing in is a symmetric 6-way star', () => {
  const p = makePoint(byId.get('benzene'), 'belly', 'in'); assert.equal(symmetries(byId.get('benzene').xy, byId.get('benzene').bonds)[0].k, 6);
  for (const a of p.atoms) assert.ok(-Math.sin(a.h) * -a.x + Math.cos(a.h) * -a.y > .95 * Math.hypot(a.x, a.y));
});
test('mixed orientations alternate along bonds in even rings', () => { const m = byId.get('benzene'), p = posesFor(m, 'mixvert'); for (const [a, b] of m.bonds) assert.notEqual(p[a], p[b]); });
test('assignment finds the cheapest pairing', () => assert.deepEqual(hungarian([[4, 1, 3], [2, 0, 5], [3, 2, 2]]), [1, 0, 2]));
test('fitting a turned copy needs no movement', () => { const p = makePoint(byId.get('isooctane'), 'belly'), q = fitAfter(p, mirrorPoint(p)); assert.ok(transition(p, q).max < 1e-6); });
test('tween starts and ends on the points', () => {
  const a = makePoint(byId.get('butane'), 'belly'), b = fitAfter(a, makePoint(byId.get('isobutane'), 'belly'));
  for (const [t, p] of [[0, a], [1, b]]) tween(a, b, t).atoms.forEach((q, i) => assert.ok(Math.hypot(q.x - p.atoms[i].x, q.y - p.atoms[i].y) < 1e-6));
});
test('generator gives the asked size, points and orientation, and honours kept points', () => {
  for (const n of [2, 3, 4, 8, 16, 19, 24]) for (const o of ['belly', 'mixvert']) {
    const { points } = makeJump({ n, orientation: o, points: 3, seed: n }); assert.equal(points.length, 3);
    for (const p of points) { assert.equal(p.atoms.length, n); assert.ok(!dup(p)); }
  }
  const keep = [null, makePoint(byId.get('benzene'), 'belly')]; assert.equal(makeJump({ n: 6, orientation: 'belly', points: 3, keep }).points[1], keep[1]);
});
test('back and head-down flyers have left and right swapped seen from above', () => { assert.equal(partName('belly', 0), 'left hand'); assert.equal(partName('back', 0), 'right hand'); assert.equal(partName('down', 5), 'left leg'); });
test('altitudes', () => { assert.equal(minBreakoff(5, 3500), 5000); assert.equal(minBreakoff(6, 3500), 5500); assert.ok(freefall({ exit: 13500, breakoff: 5500, family: 'flat' }) > freefall({ exit: 13500, breakoff: 5500, family: 'vertical' })); });
test('jump codes round-trip and bad ones are refused', async () => {
  const { points } = makeJump({ n: 5, orientation: 'back', points: 2, seed: 3 });
  const j = clean({ id: 'jtest1', name: '<b>x</b>', n: 5, orientation: 'back', points, roster: ['Al'] });
  assert.deepEqual(await decode('see: ' + await encode(j)), j);
  await assert.rejects(decode('hello')); assert.throws(() => clean({ points: [{ atoms: [{ x: 'a' }, {}], bonds: [], grips: [] }] }));
});
test('grips are on hands, elbows, legs or feet, and never on the rig', () => {
  for (const o of Object.keys(ORIENTATIONS)) for (const id of ['methanol-h', 'methane-h', 'isooctane', 'caffeine']) for (const flow of ['auto', 'in', 'out', 'same', 'spin']) {
    const p = makePoint(byId.get(id), o, flow);
    for (const g of p.grips) {
      const t = p.atoms[g[2]]; assert.ok(partsOf(t.p).includes(g[3]), `${id} ${o}`);
      if (g[3] > 3 && POSES[t.p].family === 'vertical') assert.ok(Math.abs(p.atoms[g[0]].z - t.z) > .4, 'a leg grip needs a height difference');
      if (g[3] === 2 || g[3] === 3) { // the hand sits on the elbow as drawn
        const e = toWorld(t, armOf(p, g[2], g[3] - 2).elbow), w = gripAt(p, g); assert.ok(Math.hypot(e[0] - w[0], e[1] - w[1]) < .02);
      }
const w = gripAt(p, g); assert.ok(Math.hypot(w[0] - t.x, w[1] - t.y, w[2] - t.z) > .28, `${id} ${o} ${flow} grip on the torso`);
    }
  }
});
test('sulfur hexafluoride needs feet: six people on one head-down flyer, all in reach', () => {
  const p = makePoint(byId.get('sulfur-hexafluoride'), 'down'); assert.equal(p.missing, 0);
  assert.ok(p.grips.some(g => g[3] > 3)); assert.ok(p.grips.every(g => !isStretched(p, g)));
});
test('grips someone cannot give are repaired', () => {
  const p = makePoint(byId.get('benzene'), 'down', 'in'); p.grips[0][3] = 6 + p.grips[0][3] % 2; const n = p.grips.length; heal(p);
  assert.equal(p.grips.length, n); assert.ok(p.grips.every(g => !isStretched(p, g)));
});
test('a leg grip on someone turned flat is moved to a part they offer', () => {
  const p = makePoint(byId.get('butane'), 'belly', 'in'); p.grips[0][3] = 7; heal(p); assert.ok(p.grips.every(g => partsOf(p.atoms[g[2]].p).includes(g[3]))); assert.equal(p.grips.length, 3);
});
const top = p => Math.max(...levelsOf(p));
test('hard vertical jumps use more than one level, easy and flat ones do not', () => {
  for (const n of [4, 7, 10, 12, 16, 20]) for (const o of ['down', 'up', 'mixvert']) {
    const { points } = makeJump({ n, orientation: o, points: 3, effort: 'hard', seed: n * 7 });
    assert.ok(points.some(top), `${n} ${o}`); for (const p of points) { assert.equal(p.missing, 0, p.mol); assert.ok(!dup(p)); }
  }
  for (const p of makeJump({ n: 12, orientation: 'belly', points: 3, effort: 'hard', seed: 5 }).points) { assert.equal(top(p), 0); assert.ok(!byId.get(p.mol).tier); }
});
test('stacked rings: the upper ring is closed and every link between levels is a foot', () => {
  for (const id of ['prismane', 'cubane', 'pentaprismane', 'hexaprismane', 'octaprismane']) for (const o of ['down', 'up', 'mixvert']) {
    const m = byId.get(id), p = makePoint(m, o), lev = levelsOf(p); assert.equal(p.missing, 0, `${id} ${o}`);
    assert.deepEqual(lev, m.tier, `${id} ${o}`); for (const g of p.grips) assert.equal(g[3] > 5, lev[g[0]] !== lev[g[2]]);
  }
});
