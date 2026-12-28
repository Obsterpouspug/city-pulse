// Bakes real Paris (OpenStreetMap via OpenFreeMap) into compact files for the browser.
import zlib from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import * as PbfNS from 'pbf';
import earcut from 'earcut';
import fs from 'node:fs';
const Pbf = PbfNS.default ?? PbfNS.PbfReader ?? PbfNS.Pbf;
export const C = { lat: 48.8589, lon: 2.3469 };
const MX = 111320 * Math.cos(C.lat * Math.PI / 180), MY = 110574, Z = 14, N = 2 ** Z, Q = 3; // Q: units per metre
const OUT = new URL('../public/data/', import.meta.url);
const get = async (u, k) => { for (let i = 0; ; i++) { try { const r = await fetch(u); if (!r.ok) throw Error(r.status + ' ' + u); return await r[k](); } catch (e) { if (i > 2) throw e; } } };
const tx = lon => (lon + 180) / 360 * N;
const ty = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N;
const proj = (X, Y) => [(X / N * 360 - 180 - C.lon) * MX, -(Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / N))) * 180 / Math.PI - C.lat) * MY];
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const area = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };

const arr = await get('https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/arrondissements/exports/geojson', 'json');
const paris = arr.features.flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p[0].map(([lo, la]) => [(lo - C.lon) * MX, -(la - C.lat) * MY])));
const inParis = (x, y) => paris.some(r => inRing(x, y, r));
const tj = await get('https://tiles.openfreemap.org/planet', 'json');
const x0 = Math.floor(tx(2.222)), x1 = Math.floor(tx(2.472)), y0 = Math.floor(ty(48.908)), y1 = Math.floor(ty(48.81));
const jobs = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
const blds = [], verts = [], idx = [], wv = [], wi = [], roads = []; let count = 0;
const eiffel = [(2.29448 - C.lon) * MX, -(48.85837 - C.lat) * MY];
// thin out near-collinear / tiny edges
const simp = r => { const o = []; for (const p of r) { const q = o.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) o.push(p); } while (o.length > 3 && Math.hypot(o[0][0] - o.at(-1)[0], o[0][1] - o.at(-1)[1]) < 1.5) o.pop();
  return o.length < 4 ? o : o.filter((p, i) => { const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length]; return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) + .01) > .5; }); };
const polys = rings => { const out = []; let s = 0; for (const r of rings) { const a = area(r); if (!s) s = Math.sign(a); if (Math.sign(a) === s) out.push([r]); else out.at(-1)?.push(r); } return out; };
async function tile([x, y]) {
  const t = new VectorTile(new Pbf(new Uint8Array(await get(tj.tiles[0].replace('{z}', Z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'))));
  const each = (name, fn) => { const l = t.layers[name]; if (l) for (let i = 0; i < l.length; i++) { const f = l.feature(i); fn(f.properties, f.loadGeometry().map(r => r.map(p => proj(x + p.x / l.extent, y + p.y / l.extent)))); } };
  const [ax, ay] = proj(x, y), [bx, by] = proj(x + 1, y + 1);
  each('building', (p, g) => {
    if (p.hide_3d) return;
    const h = Math.min(330, p.render_height || 12);
    for (let rings of polys(g.map(r => r.slice(0, -1)))) {
      rings = rings.map(simp).filter(r => r.length > 2); const o = rings[0];
      if (!o || Math.abs(area(o)) < 45) continue;
      let cx = 0, cy = 0; for (const q of o) { cx += q[0] / o.length; cy += q[1] / o.length; }
      if (cx < ax || cx >= bx || cy < ay || cy >= by || !inParis(cx, cy)) continue;
      if (Math.hypot(cx - eiffel[0], cy - eiffel[1]) < 90) continue; // drawn by hand
      const seed = Math.random() * 32767 | 0, bv = [], bi = [], flat = [], holes = []; let n = 0;
      for (const r of rings) { if (n) holes.push(n); const s = n * 2;
        r.forEach((q, i) => { flat.push(...q); const X = Math.round(q[0] * Q), Y = Math.round(q[1] * Q); bv.push(X, Y, 0, seed, X, Y, Math.round(h * 10), seed);
          const a = s + i * 2, b = s + (i + 1) % r.length * 2; bi.push(a, b, a + 1, b, b + 1, a + 1); }); n += r.length; }
      for (const k of earcut(flat, holes)) bi.push(k * 2 + 1);
      blds.push({ cx, cy, h, w: Math.abs(area(o)) * h, bv, bi }); count++;
    }
  });
  each('water', (p, g) => { for (const rings of polys(g.map(r => r.slice(0, -1)))) { const base = wv.length / 2, flat = [], holes = []; let n = 0;
    for (const r of rings) { if (n) holes.push(n); for (const q of r) { flat.push(...q); wv.push(Math.round(q[0]), Math.round(q[1])); n++; } }
    for (const k of earcut(flat, holes)) wi.push(base + k); } });
  const W = { motorway: 4, trunk: 3, primary: 3, secondary: 2, tertiary: 1 };
  each('transportation', (p, g) => { const w = W[p.class]; if (!w || p.brunnel === 'tunnel') return;
    for (const r of g) { const s = r.filter((q, i) => !i || i === r.length - 1 || Math.hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) > 4);
      if (s.length > 1 && s.some(q => inParis(...q))) roads.push([w, ...s.flat().map(v => Math.round(v))]); } });
}
let k = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (k < jobs.length) await tile(jobs[k++]); }));
// Group into 800 m cells, biggest buildings first, so the browser can skip what is out of view and thin out the distance.
const cells = new Map(); for (const b of blds) { const k = Math.floor(b.cx / 800) + ',' + Math.floor(b.cy / 800); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); }
const cellInfo = []; for (const list of cells.values()) { list.sort((a, b) => b.w - a.w); const start = idx.length; let mh = 0; for (const b of list) { const base = verts.length / 4; for (const v of b.bv) verts.push(v); for (const i of b.bi) idx.push(base + i); mh = Math.max(mh, b.h); }
  cellInfo.push(Math.round((Math.floor(list[0].cx / 800) + .5) * 800), Math.round((Math.floor(list[0].cy / 800) + .5) * 800), start, idx.length - start, Math.round(mh)); }
const pad = b => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
const u8 = a => pad(Buffer.from(a.buffer));
const parts = [u8(Int32Array.from(cellInfo)), u8(Int16Array.from(verts)), u8(Uint32Array.from(idx)), u8(Int16Array.from(wv)), u8(Uint32Array.from(wi))];
const lim = wv.concat(verts).reduce((m, v) => Math.max(m, Math.abs(v)), 0); if (lim > 32767) console.warn('coordinate overflow', lim);
fs.writeFileSync(new URL('city.bin.gz', OUT), zlib.gzipSync(Buffer.concat([Buffer.from(Uint32Array.of(cellInfo.length / 5, verts.length, idx.length, wv.length, wi.length).buffer), ...parts]), { level: 9 }));
fs.writeFileSync(new URL('roads.json', OUT), JSON.stringify(roads));
console.log({ tiles: jobs.length, buildings: count, cells: cellInfo.length / 5, vertices: verts.length / 4, triangles: idx.length / 3, waterTris: wi.length / 3, roads: roads.length, MB: (fs.statSync(new URL('city.bin.gz', OUT)).size / 1e6).toFixed(1), maxH: Math.max(...verts.filter((_, i) => i % 4 === 2).reduce((m, v) => v > m[0] ? [v] : m, [0])) / 10 });
