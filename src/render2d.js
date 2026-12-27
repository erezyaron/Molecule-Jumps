// Draws a point as SVG, seen from above. One geometry, three looks: sky, card, model.
import { POSES, joint, toWorld, toLocal, gripPoint, elbowFor, isStretched, sideOf } from './body.js';

export const SUITS = ['#e8432d', '#1f6fe0', '#ffc21a', '#12a08a', '#f0559a', '#ff8a1f', '#7b4fd0', '#43b9ea', '#8a1f3c', '#5f8f1f', '#1b2f6b', '#c98a4b',
  '#e88a8a', '#0f6b5c', '#b9d63a', '#a13fb0', '#3a3f4a', '#e0b8d8', '#a84a10', '#6fd0b8', '#5a78a8', '#d8b400', '#7a5a48', '#b0c4d8'];
export const ELEMENTS = { H: ['#f4f4f0', '#1b1b1b', .36], C: ['#3d4347', '#fff', .52], N: ['#2f62e0', '#fff', .5], O: ['#e2342b', '#fff', .5], S: ['#f2c521', '#1b1b1b', .56], P: ['#f08a24', '#1b1b1b', .56], F: ['#7fd13b', '#1b1b1b', .46], Cl: ['#2fb34a', '#fff', .56], B: ['#f0a8a0', '#1b1b1b', .5] };
const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return (v[0] * .3 + v[1] * .59 + v[2] * .11) / 255; };
const mixc = (h, k, to) => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
const f = x => +x.toFixed(3);
export const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

/** Local arm positions for one flyer, blended between free-flying and gripping by the grip's strength. */
export function armsOf(pt, i) {
  const a = pt.atoms[i], out = [];
  for (let hand = 0; hand < 2; hand++) {
    const side = sideOf(hand), rest = joint(a.p, 'hand', side), restE = joint(a.p, 'elbow', side);
    let target = null, k = 0, bad = false, hold = false;
    for (const g of pt.grips) {
      const mine = g[0] === i && g[1] === hand, met = g[3] < 2 && g[2] === i && g[3] === hand;
      if (mine || met) { target = toLocal(a, gripPoint(pt.atoms[g[0]], g[1], pt.atoms[g[2]], g[3])); k = g[4] ?? 1; bad = isStretched(pt.atoms, g); hold = true; break; }
    }
    const h = target ? [rest[0] + (target[0] - rest[0]) * k, rest[1] + (target[1] - rest[1]) * k] : rest.slice(0, 2);
    let e = target ? elbowFor(a.p, side, h) : restE.slice(0, 2);
    if (target && k < 1) e = [restE[0] + (e[0] - restE[0]) * k, restE[1] + (e[1] - restE[1]) * k];
    out.push({ sh: joint(a.p, 'sh', side), elbow: e, hand: h, bad, hold: hold && k > .6 });
  }
  return out;
}

export function bounds(points, pad = 1) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of points) for (const a of p.atoms) {
    const r = POSES[a.p].family === 'flat' ? .95 : .6;
    x0 = Math.min(x0, a.x - r); x1 = Math.max(x1, a.x + r); y0 = Math.min(y0, a.y - r); y1 = Math.max(y1, a.y + r);
  }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

const P = p => f(p[0]) + ' ' + f(-p[1]); // y points up in the model, down in SVG
const line = (pts, w, c, x = '') => `<path d="M${pts.map(P).join('L')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;

function flyer(pt, i, look, color) {
  const a = pt.atoms[i], J = n => [joint(a.p, n, -1), joint(a.p, n, 1)], arms = armsOf(pt, i);
  const card = look === 'card', ink = card ? '#111' : mixc(color, .62, 0), suit = card ? '#fff' : color, hi = card ? '#fff' : mixc(color, .28, 255), low = card ? '#fff' : mixc(color, .22, 0);
  const o = card ? .05 : .035, vertical = POSES[a.p].family === 'vertical';
  const limb = (pts, w, c) => line(pts, w + o * 2, ink) + line(pts, w, c);
  const shoe = card ? '#111' : '#20242c', glove = card ? '#fff' : '#f6e3cf';
  const legs = [0, 1].map(s => {
    const h = J('hip')[s], k = J('knee')[s], t = J('foot')[s];
    return limb([h, k, t], .15, low) + `<circle cx="${f(t[0])}" cy="${f(-t[1])}" r=".085" fill="${shoe}" stroke="${ink}" stroke-width="${o}"/>`;
  }).join('');
  const arm = arms.map(m => limb([m.sh, m.elbow, m.hand], .125, suit) + `<circle cx="${f(m.hand[0])}" cy="${f(-m.hand[1])}" r=".07" fill="${m.bad ? '#ff2d2d' : glove}" stroke="${ink}" stroke-width="${o}"/>`).join('');
  const head = joint(a.p, 'head'), hx = f(head[0]), hy = f(-head[1]), helmet = card ? '#fff' : hi;
  const face = a.p === 'back'
    ? `<circle cx="${hx}" cy="${hy}" r=".15" fill="${helmet}" stroke="${ink}" stroke-width="${o}"/><path d="M-.1 ${f(hy + .01)}a.1 .085 0 0 1 .2 0v.03a.1 .06 0 0 1-.2 0z" fill="${card ? '#111' : '#17324d'}"/>`
    : `<circle cx="${hx}" cy="${hy}" r=".15" fill="${helmet}" stroke="${ink}" stroke-width="${o}"/><path d="M-.105 ${f(hy - .055)}Q0 ${f(hy - .16)} .105 ${f(hy - .055)}Q0 ${f(hy - .1)} -.105 ${f(hy - .055)}z" fill="${card ? '#111' : '#17324d'}"/>`;
  let body;
  if (!vertical) {
    const torso = `<path d="M-.24 -.25Q0 -.36 .24 -.25L.18 .3Q0 .4 -.18 .3z" fill="${suit}" stroke="${ink}" stroke-width="${o}" stroke-linejoin="round"/>`;
    const rig = a.p === 'belly'
      ? `<path d="M-.14 -.23h.28l.02 .4q-.16 .07-.32 0z" fill="${card ? '#111' : '#262b35'}" stroke="${ink}" stroke-width="${o * .6}"/><path d="M-.12 -.02h.24" stroke="${card ? '#fff' : hi}" stroke-width=".03"/>`
      : `<path d="M-.15 -.27L-.12 .3M.15 -.27L.12 .3M-.14 -.08h.28" fill="none" stroke="${card ? '#111' : '#262b35'}" stroke-width=".055" stroke-linecap="round"/>`;
    body = legs + arm + torso + rig + face;
  } else {
    const torso = `<ellipse cx="0" cy=".02" rx=".27" ry=".16" fill="${suit}" stroke="${ink}" stroke-width="${o}"/>`;
    const rig = `<path d="M-.15 .05h.3v.11q-.15 .07-.3 0z" fill="${card ? '#111' : '#262b35'}" stroke="${ink}" stroke-width="${o * .6}"/>`;
    const nose = `<path d="M-.1 .0L0 -.13L.1 .0z" transform="translate(0 -.3)" fill="${card ? '#111' : '#fff'}" stroke="${ink}" stroke-width=".02" stroke-linejoin="round"/>`; // which way they face
    body = a.p === 'up' ? legs + arm + torso + rig + face + nose : face + arm + torso + rig + legs + nose;
  }
  return body;
}

/**
 * @param o.look sky|card|model  o.view [x0,y0,x1,y1]  o.roster names  o.sel selected slot  o.colorBy slot|element
 */
export function pointSVG(pt, o) {
  const { look = 'sky', sel = -1, roster = [], tags = true, edit = false } = o;
  const [x0, y0, x1, y1] = o.view, out = [];
  const colorOf = i => o.colorBy === 'element' ? (ELEMENTS[pt.atoms[i].el] || ELEMENTS.C)[0] : SUITS[i % SUITS.length];
  if (look === 'model') {
    for (const [a, b, order] of pt.bonds) {
      const p = pt.atoms[a], q = pt.atoms[b], dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      const off = order === 2 ? [-.1, .1] : order === 3 ? [-.16, 0, .16] : [0];
      for (const k of off) {
        const m = [[p.x + nx * k, p.y + ny * k], [q.x + nx * k, q.y + ny * k]];
        out.push(line(m, order === 1 ? .2 : .11, '#8b9a98'), line(m.map(([x, y]) => [x - .02, y + .025]), order === 1 ? .07 : .03, '#e4ece8'));
      }
    }
  }
  pt.atoms.forEach((a, i) => {
    const deg = f(-a.h * 180 / Math.PI), on = i === sel;
    if (look === 'model') {
      const [c, t, r] = ELEMENTS[a.el] || ELEMENTS.C, R = r * (POSES[a.p].family === 'flat' ? 1 : .86);
      const beak = `<path d="M${f(-R * .42)} ${f(-R * .86)}L0 ${f(-R * 1.42)}L${f(R * .42)} ${f(-R * .86)}z" fill="${SUITS[i % 24]}" stroke="#0b2a30" stroke-width=".03" stroke-linejoin="round"/>`;
      out.push(`<g class="fly${on ? ' on' : ''}" data-i="${i}" transform="translate(${f(a.x)} ${f(-a.y)})">${on ? `<circle r="${f(R + .2)}" fill="none" stroke="#ffd23f" stroke-width=".07"/>` : ''}<g transform="rotate(${deg})">${beak}</g><circle r="${R}" fill="${c}" stroke="#0b2a30" stroke-width=".035"/><path d="M${f(-R * .66)} ${f(-R * .2)}A${f(R * .7)} ${f(R * .7)} 0 0 1 ${f(R * .1)} ${f(-R * .7)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="${f(R * .16)}" stroke-linecap="round"/>${tags ? `<text y="${f(R * .3)}" text-anchor="middle" font-size="${f(R * .86)}" font-weight="700" fill="${t}">${esc(a.el)}</text><g transform="translate(${f(R * .8)} ${f(R * .8)})"><circle r=".19" fill="#fff"/><text y=".085" text-anchor="middle" font-size=".25" font-weight="700" fill="#111">${i + 1}</text></g>` : ''}</g>`);
      return;
    }
    const c = colorOf(i);
    out.push(`<g class="fly${on ? ' on' : ''}" data-i="${i}" transform="translate(${f(a.x)} ${f(-a.y)}) rotate(${deg})">${on ? `<circle r="1.02" fill="${look === 'card' ? '#ff4f9a' : '#fff'}" fill-opacity=".22" stroke="${look === 'card' ? '#ff4f9a' : '#fff'}" stroke-width=".03"/>` : ''}<circle r=".6" fill="transparent"/>${flyer(pt, i, look, c)}</g>`);
  });
  if (look !== 'model') {
    for (const g of pt.grips) if ((g[4] ?? 1) > .6) { // hands that hold on are drawn on top of the person they hold
      const p = gripPoint(pt.atoms[g[0]], g[1], pt.atoms[g[2]], g[3]), bad = isStretched(pt.atoms, g);
      out.push(`<circle cx="${f(p[0])}" cy="${f(-p[1])}" r="${look === 'card' ? .085 : .08}" fill="${bad ? '#ff2d2d' : look === 'card' ? '#111' : '#f6e3cf'}" stroke="${look === 'card' ? '#111' : '#3a2a20'}" stroke-width=".03" pointer-events="none"/>`);
    }
    if (tags) pt.atoms.forEach((a, i) => {
      const flat = POSES[a.p].family === 'flat', [x, y] = toWorld(a, flat ? [0, -.12] : [0, a.p === 'up' ? -.06 : -.04]), c = look === 'card' ? '#fff' : colorOf(i);
      out.push(`<g transform="translate(${f(x)} ${f(-y)})" pointer-events="none"><circle r=".155" fill="${look === 'card' ? '#fff' : '#fff'}" stroke="${look === 'card' ? '#111' : mixc(c, .5, 0)}" stroke-width=".03"/><text y=".075" text-anchor="middle" font-size="${i > 8 ? .19 : .22}" font-weight="700" fill="#111">${i + 1}</text></g>`);
    });
  }
  if (tags && o.names) pt.atoms.forEach((a, i) => {
    if (!roster[i]) return;
    const dark = look !== 'card';
    out.push(`<text x="${f(a.x)}" y="${f(-a.y + .95)}" text-anchor="middle" font-size=".26" font-weight="600" fill="${dark ? '#fff' : '#111'}" stroke="${dark ? '#0b2a30' : '#fff'}" stroke-width=".08" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${esc(roster[i])}</text>`);
  });
  if (edit && pt.atoms[sel]) {
    const a = pt.atoms[sel], [hx, hy] = toWorld(a, [0, 1.3]), [sx, sy] = toWorld(a, [0, 1.02]);
    const col = look === 'card' ? '#e0227a' : look === 'model' ? '#ffd23f' : '#fff';
    out.push(`<path d="M${P([sx, sy])}L${P([hx, hy])}" stroke="${col}" stroke-width=".04"/><g class="turn" transform="translate(${f(hx)} ${f(-hy)})"><circle r=".34" fill="transparent"/><circle r=".17" fill="${col}" stroke="#111" stroke-width=".03"/><path d="M-.07 .03A.075 .075 0 1 1 .05 .055M.05 .055l.045-.06M.05 .055l-.07-.02" fill="none" stroke="#111" stroke-width=".028"/></g>`);
    armsOf(pt, sel).forEach((m, h) => {
      const [x, y] = toWorld(a, m.hand);
      out.push(`<g class="hand" data-hand="${h}" transform="translate(${f(x)} ${f(-y)})"><circle r=".26" fill="transparent"/><circle r=".12" fill="${m.hold ? '#19b36b' : '#ffd23f'}" stroke="#111" stroke-width=".035"/></g>`);
    });
  }
  if (o.targets) for (const t of o.targets) out.push(`<circle cx="${f(t.at[0])}" cy="${f(-t.at[1])}" r="${t.hot ? .15 : .09}" fill="${t.hot ? '#19b36b' : '#ffd23f'}" stroke="#111" stroke-width=".03" pointer-events="none"/>`);
  if (o.rubber) out.push(line(o.rubber, .06, '#19b36b', 'stroke-dasharray=".02 .12" pointer-events="none"'));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x0)} ${f(-y1)} ${f(x1 - x0)} ${f(y1 - y0)}" ${o.at ? `x="${o.at[0]}" y="${o.at[1]}"` : ''} ${o.size ? `width="${o.size[0]}" height="${o.size[1]}"` : ''} preserveAspectRatio="xMidYMid meet" font-family="Barlow, 'Helvetica Neue', Arial, sans-serif">${o.under || ''}${out.join('')}</svg>`;
}
