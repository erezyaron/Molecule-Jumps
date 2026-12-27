import test from 'node:test';
import assert from 'node:assert/strict';
import { MOLECULES, byId, SIZES, ORIENTATIONS, makePoint, makeJump, posesFor } from '../src/generate.js';
import { isStretched, bodyGap, clearance, partName } from '../src/body.js';
import { symmetries } from '../src/solver.js';
import { hungarian, fitAfter, transition, tween, mirrorPoint, minBreakoff, freefall } from '../src/plan.js';
import { encode, decode, clean } from '../src/store.js';

const dup = p => { const u = p.grips.flatMap(([i, h, j, q]) => [i * 6 + h, j * 6 + q]); return u.length !== new Set(u).size; };

test('every group size has at least one molecule', () => { for (let n = SIZES[0]; n <= SIZES[1]; n++) assert.ok(MOLECULES.some(m => m.n === n), `${n}-way`); });
test('molecule data is sound', () => {
  assert.equal(byId.size, MOLECULES.length);
  for (const m of MOLECULES) { assert.equal(m.el.length, m.n); assert.equal(m.xy.length, m.n); for (const [a, b] of m.bonds) assert.ok(a !== b && a < m.n && b < m.n); }
});
test('in every orientation every bond is held, one hand per grip', () => {
  let far = 0, close = 0, grips = 0;
  for (const o of Object.keys(ORIENTATIONS)) for (const m of MOLECULES.filter((x, i) => x.n < 13 || i % 5 === 0)) {
    const p = makePoint(m, o); assert.equal(p.missing, 0, `${m.id} ${o}`); assert.ok(!dup(p), `${m.id} ${o} reuses a hand`);
    grips += p.grips.length; far += p.grips.filter(g => isStretched(p.atoms, g)).length;
    p.atoms.forEach((a, i) => p.atoms.slice(0, i).forEach(b => { if (bodyGap(a, b) < clearance(a, b) * .5) close++; }));
  }
  assert.ok(far / grips < .01, `${far} of ${grips} grips out of reach`); assert.ok(close / grips < .01, `${close} body overlaps`);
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
