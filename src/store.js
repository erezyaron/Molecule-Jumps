// Saved jumps. On claude.ai they live in the page's private database and follow you between devices;
// anywhere else (localhost, your own host) they live in this browser.
const KEY = 'molecule-skydives.jumps', DRAFT = 'molecule-skydives.draft';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const draft = { get: () => read(DRAFT, null), set: v => write(DRAFT, v) };

export function openStore(onChange) {
  let db = null, rows = read(KEY, []);
  const tell = () => onChange(rows.slice().sort((a, b) => b.at - a.at), !!db);
  tell();
  const ready = window.claude?.use ? Promise.resolve(window.claude.use('db')).then(d => {
    if (!d) return;
    const local = rows; let first = true;
    db = d;
    db.collection('jumps').onSnapshot(s => {
      rows = s.docs.map(x => { try { const v = x.data(); return { id: x.id, at: v.at, jump: JSON.parse(v.json) }; } catch { return null; } }).filter(Boolean);
      if (first && !s.metadata?.fromCache) { // jumps saved before the database answered move across once
        first = false; const have = new Set(rows.map(r => r.id));
        Promise.all(local.filter(r => !have.has(r.id)).map(r => db.doc('jumps/' + r.id).set({ at: r.at, json: JSON.stringify(r.jump) }))).then(() => write(KEY, []), () => {});
      }
      tell();
    }, () => { db = null; tell(); });
  }).catch(() => {}) : Promise.resolve();
  return {
    ready,
    async save(jump) {
      const r = { id: jump.id, at: Date.now(), jump: structuredClone(jump) };
      if (db) return void await db.doc('jumps/' + r.id).set({ at: r.at, json: JSON.stringify(r.jump) });
      rows = [r, ...rows.filter(x => x.id !== r.id)];
      if (!write(KEY, rows)) throw new Error('storage');
      tell();
    },
    async remove(id) {
      if (db) return void await db.doc('jumps/' + id).delete();
      rows = rows.filter(x => x.id !== id); write(KEY, rows); tell();
    },
  };
}

// A jump as one line of text, to paste into a message or another device.
export async function encode(jump) {
  const s = new Blob([JSON.stringify(jump)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const b = new Uint8Array(await new Response(s).arrayBuffer()); let t = ''; for (const x of b) t += String.fromCharCode(x);
  return 'MSD1.' + btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function decode(code) {
  const m = code.trim().match(/MSD1\.([\w-]+)/); if (!m) throw new Error('That is not a jump code.');
  const b = Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  return clean(JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()));
}

/** Pasted jumps are untrusted: rebuild them field by field. */
export function clean(j) {
  const num = (v, lo, hi) => { v = +v; if (!Number.isFinite(v)) throw new Error('This jump code is damaged.'); return Math.min(hi, Math.max(lo, v)); };
  const str = (v, n) => String(v ?? '').slice(0, n), int = (v, hi) => num(v, 0, hi) | 0;
  if (!Array.isArray(j?.points) || !j.points.length || j.points.length > 30) throw new Error('This jump code is damaged.');
  const n = j.points[0].atoms.length; if (n < 1 || n > 40) throw new Error('This jump code is damaged.');
  return {
    v: 1, id: /^[\w-]{4,40}$/.test(j.id) ? j.id : 'j' + Math.random().toString(36).slice(2, 10), name: str(j.name, 80), n, orientation: str(j.orientation, 12),
    exit: num(j.exit ?? 13500, 2000, 30000), deploy: num(j.deploy ?? 3500, 2000, 15000), breakoff: num(j.breakoff ?? 0, 0, 20000), roster: Array.from({ length: n }, (_, i) => str(j.roster?.[i], 24)),
    notes: str(j.notes, 2000),
    points: j.points.map(p => {
      if (p.atoms.length !== n) throw new Error('This jump code is damaged.');
      return { mol: str(p.mol, 60), name: str(p.name, 60), formula: str(p.formula, 30), flow: str(p.flow, 8), levels: str(p.levels || 'auto', 8), seed: int(p.seed ?? 1, 1e9), keep: !!p.keep, missing: int(p.missing ?? 0, 99),
        atoms: p.atoms.map(a => ({ x: num(a.x, -60, 60), y: num(a.y, -60, 60), h: num(a.h, -7, 7), z: num(a.z ?? 0, -20, 20), p: ['belly', 'back', 'up', 'down'].includes(a.p) ? a.p : 'belly', el: /^[A-Z][a-z]?$/.test(a.el) ? a.el : 'C' })),
        bonds: p.bonds.map(b => [int(b[0], n - 1), int(b[1], n - 1), Math.max(1, int(b[2], 3))]), grips: p.grips.map(g => [int(g[0], n - 1), int(g[1], 1), int(g[2], n - 1), int(g[3], 7)]) };
    }),
  };
}
