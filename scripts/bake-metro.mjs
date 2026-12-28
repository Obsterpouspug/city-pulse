// Builds the metro map (stations, station-to-station curves, line colours) from Ile-de-France Mobilites open data.
import fs from 'node:fs';
const B = 'https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets/', LAT = 48.8589, LON = 2.3469, MX = 111320 * Math.cos(LAT * Math.PI / 180), MY = 110574;
const get = async (set, where) => { const r = await fetch(`${B}${set}/exports/json?${new URLSearchParams({ where })}`); if (!r.ok) throw Error(`${set}: HTTP ${r.status}`); return r.json(); };
const m = ([lo, la]) => [Math.round((lo - LON) * MX), Math.round(-(la - LAT) * MY)];
const [stops, traces] = await Promise.all([get('arrets-lignes', "mode='Metro'"), get('traces-du-reseau-ferre-idf', "mode='METRO'")]);
const lines = [], lineIx = {}, st = [], key = new Map(), stopIx = {};
for (const t of traces) if (!(t.idrefligc in lineIx)) { lineIx[t.idrefligc] = lines.length; lines.push([t.indice_lig, t.colourweb_hexa]); }
for (const s of stops) { const id = s.id.replace('IDFM:', ''), l = lineIx[id]; if (l === undefined) continue; const k = l + s.stop_name; if (!key.has(k)) { key.set(k, st.length); st.push([l, ...m([+s.stop_lon, +s.stop_lat]), s.stop_name]); } (stopIx[s.stop_id.split(':').at(-1)] ??= []).push(key.get(k)); }
const segs = [], nb = st.map(() => []); let lost = 0;
for (const t of traces) { const g = (t.geo_shape.geometry ?? t.geo_shape), l = lineIx[t.idrefligc]; for (const c of g.type === 'LineString' ? [g.coordinates] : g.coordinates) { const p = c.map(m), near = q => { let b = -1, d = 350; st.forEach((s, i) => { if (s[0] !== l) return; const e = Math.hypot(s[1] - q[0], s[2] - q[1]); if (e < d) { d = e; b = i; } }); return b; }, a = near(p[0]), z = near(p.at(-1));
  segs.push([l, a, z, ...p.flat()]); if (a < 0 || z < 0 || a === z) lost++; else { nb[a].push(z); nb[z].push(a); } } }
fs.writeFileSync(new URL('../public/data/metro.json', import.meta.url), JSON.stringify({ lines, st, segs })); fs.writeFileSync(new URL('../data/metro-stops.json', import.meta.url), JSON.stringify({ lineIx, stopIx, nb, st }));
console.log({ lines: lines.length, stations: st.length, stopIds: Object.keys(stopIx).length, segments: segs.length, notStationToStation: lost, unconnected: nb.filter(x => !x.length).length });
