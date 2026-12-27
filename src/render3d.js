// 3D view. Loaded only when opened, because three.js is large.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { POSES } from './body.js';
import { armsOf, SUITS } from './render2d.js';

const V = ([x, y, z]) => new THREE.Vector3(x, z, -y);
const UP = new THREE.Vector3(0, 1, 0);

function ground() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'); let s = 7; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
  g.fillStyle = '#8fa873'; g.fillRect(0, 0, 1024, 1024);
  g.translate(512, 512); g.rotate(.3); g.translate(-760, -760);
  const tones = ['#a9b679', '#7f9c68', '#c7b67c', '#92a86c', '#b59b6b', '#6f8f63', '#d2c690'];
  for (let y = 0; y < 1500;) { const h = 60 + R() * 90; for (let x = 0; x < 1500;) { const w = 60 + R() * 150; g.fillStyle = tones[R() * 7 | 0]; g.fillRect(x, y, w - 4, h - 4); x += w; } y += h; }
  g.strokeStyle = '#e8e4d6'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 640); g.lineTo(1500, 700); g.moveTo(820, 0); g.lineTo(760, 1500); g.stroke();
  g.strokeStyle = '#5b91ac'; g.lineWidth = 22; g.beginPath(); g.moveTo(0, 300); g.bezierCurveTo(400, 100, 700, 560, 1500, 420); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ map: t })).rotateX(-Math.PI / 2).translateZ(-60);
}

function label(n) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.beginPath(); g.arc(32, 32, 29, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#1b2430'; g.stroke();
  g.fillStyle = '#111'; g.font = '700 36px Barlow, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 32, 35);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); s.scale.setScalar(.34); s.renderOrder = 9;
  return s;
}

export function create3D(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); host.append(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#a8cbe0'); scene.fog = new THREE.Fog('#a8cbe0', 40, 135);
  const cam = new THREE.PerspectiveCamera(42, 1, .1, 400), ctl = new OrbitControls(cam, renderer.domElement);
  ctl.enableDamping = false; ctl.minDistance = 2; ctl.maxDistance = 90; ctl.addEventListener('change', draw);
  scene.add(new THREE.HemisphereLight('#ffffff', '#93a58a', 2.1)); const sun = new THREE.DirectionalLight('#fff4dc', 2.4); sun.position.set(6, 14, 5); scene.add(sun, ground());
  const sphere = new THREE.SphereGeometry(1, 20, 14), dark = new THREE.MeshLambertMaterial({ color: '#262b35' }), skin = new THREE.MeshLambertMaterial({ color: '#f0d9c2' }), visor = new THREE.MeshLambertMaterial({ color: '#17324d' });
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 12), box = new THREE.BoxGeometry(1, 1, 1);
  let people = [], shown = true;

  function person(i) {
    const g = new THREE.Group(), suit = new THREE.MeshLambertMaterial({ color: SUITS[i % 24] }), low = new THREE.MeshLambertMaterial({ color: new THREE.Color(SUITS[i % 24]).multiplyScalar(.72) });
    const mk = (geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
    const limb = (m, r) => ({ r, c: mk(cyl, m), e: mk(sphere, m) });
    const p = { g, arms: [0, 1].map(() => ({ u: limb(suit, .065), f: limb(suit, .055), hand: mk(sphere, skin), s: mk(sphere, suit) })), legs: [0, 1].map(() => ({ t: limb(low, .085), s: limb(low, .07), foot: mk(sphere, dark) })),
      torso: mk(sphere, suit), chest: mk(sphere, suit), rig: mk(box, dark), head: mk(sphere, new THREE.MeshLambertMaterial({ color: new THREE.Color(SUITS[i % 24]).lerp(new THREE.Color('#fff'), .35) })), visor: mk(sphere, visor), tag: label(i + 1) };
    g.add(p.tag); scene.add(g); return p;
  }
  const span = (l, a, b) => { l.c.position.copy(a).lerp(b, .5); const d = b.clone().sub(a), L = d.length() || 1e-3; l.c.scale.set(l.r, L, l.r); l.c.quaternion.setFromUnitVectors(UP, d.divideScalar(L)); l.e.position.copy(b); l.e.scale.setScalar(l.r); };

  function update(pt, { tags = true } = {}) {
    while (people.length < pt.atoms.length) people.push(person(people.length));
    people.forEach((p, i) => p.g.visible = i < pt.atoms.length);
    pt.atoms.forEach((a, i) => {
      const p = people[i], A = POSES[a.from || a.p].joints, B = POSES[a.to || a.p].joints, k = a.mix ?? 0;
      const J = (n, side = 1) => { const u = A[n], v = B[n]; return V([(u[0] + (v[0] - u[0]) * k) * side, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k]); };
      p.g.position.set(a.x, a.z || 0, -a.y); p.g.rotation.y = a.h;
      const arms = armsOf(pt, i), shL = J('sh', -1), shR = J('sh', 1), hipL = J('hip', -1), hipR = J('hip', 1), neck = shL.clone().lerp(shR, .5), pel = hipL.clone().lerp(hipR, .5);
      arms.forEach((m, h) => {
        const s = J('sh', h ? 1 : -1), q = p.arms[h], hand = V(m.hand), elbow = V(m.elbow);
        span(q.u, s, elbow); span(q.f, elbow, hand); q.hand.position.copy(hand); q.hand.scale.setScalar(.07); q.s.position.copy(s); q.s.scale.setScalar(.085);
      });
      p.legs.forEach((q, h) => { const s = h ? 1 : -1, a0 = J('hip', s), b = J('knee', s), c = J('foot', s); span(q.t, a0, b); span(q.s, b, c); q.foot.position.copy(c); q.foot.scale.setScalar(.095); });
      const up = neck.clone().sub(pel).normalize(), kind = (k < .5 ? a.from : a.to) || a.p;
      const right = new THREE.Vector3(1, 0, 0), front = up.clone().cross(right).multiplyScalar(1).normalize(); // out of the chest or the back
      const face = { belly: new THREE.Vector3(0, -1, 0), back: UP.clone(), up: new THREE.Vector3(0, 0, -1), down: new THREE.Vector3(0, 0, -1) }[kind];
      if (front.dot(face) < 0) front.negate();
      const basis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, right.clone().cross(up)));
      p.torso.position.copy(neck).lerp(pel, .62); p.torso.scale.set(.19, .34, .13); p.torso.quaternion.copy(basis);
      p.chest.position.copy(neck).lerp(pel, .22); p.chest.scale.set(.23, .2, .14); p.chest.quaternion.copy(basis);
      p.rig.position.copy(neck).lerp(pel, .42).addScaledVector(front, -.15); p.rig.scale.set(.27, .42, .13); p.rig.quaternion.copy(basis);
      const look = POSES[kind].family === 'flat' ? new THREE.Vector3(0, kind === 'back' ? .8 : -.35, -1).normalize() : front;
      const hd = J('head'); p.head.position.copy(hd); p.head.scale.setScalar(.145); p.visor.position.copy(hd).addScaledVector(look, .06); p.visor.scale.setScalar(.108);
      p.tag.visible = tags; p.tag.position.set(0, POSES[kind].family === 'flat' ? .5 : kind === 'up' ? .75 : 1.55, 0);
    });
    draw();
  }
  // Back the camera off until everyone in these points fits between the buttons, whatever the screen shape.
  const DIRS = { angle: [.28, .62, .74], top: [0, 1, .001], side: [0, .06, 1], below: [.001, -1, .25] };
  let last = null, turned = false;
  ctl.addEventListener('start', () => { turned = true; });
  function view(kind, pts) {
    const lo = a => ({ up: 1, down: .4 }[a.p] ?? .3), hi = a => ({ up: .95, down: 1.75 }[a.p] ?? .7), dots = [];
    for (const pt of pts) for (const a of pt.atoms) for (let k = 0; k < 8; k++) for (const y of [-lo(a), hi(a)]) dots.push(new THREE.Vector3(a.x + .85 * Math.cos(k * Math.PI / 4), (a.z || 0) + y, -a.y + .85 * Math.sin(k * Math.PI / 4)));
    const ys = dots.map(d => d.y), mid = (Math.min(...ys) + Math.max(...ys)) / 2, dir = new THREE.Vector3(...DIRS[kind]).normalize(), H = host.clientHeight || 1, W = host.clientWidth || 1, q = new THREE.Vector3();
    const head = W >= 620 ? 64 : H < 400 ? 84 : 128, foot = Math.min(60, H * .2); // title and buttons
    cam.setViewOffset(W, H, 0, (foot - head) / 2, W, H); ctl.target.set(0, mid, 0);
    const fits = d => { cam.position.copy(dir).multiplyScalar(d); cam.position.y += mid; cam.lookAt(ctl.target); cam.updateMatrixWorld();
      return dots.every(p => { q.copy(p).project(cam); return q.z < 1 && Math.abs(q.x) < .97 && q.y < 1 - 2 * head / H && q.y > -1 + 2 * foot / H; }); };
    let near = 2.5, far = 88; for (let i = 0; i < 18; i++) { const m = (near + far) / 2; if (fits(m)) far = m; else near = m; }
    fits(far); ctl.update(); last = [kind, pts]; turned = false; draw();
  }
  const frame = pts => view('angle', pts);
  function draw() { if (shown) renderer.render(scene, cam); }
  const ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (last && !turned) view(...last); else { cam.clearViewOffset(); draw(); } });
  ro.observe(host);
  return { update, frame, view, show: v => { shown = v; if (v) draw(); } };
}
