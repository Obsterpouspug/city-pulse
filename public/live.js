// Live feeds, fetched by the visitor's own browser. Metro and planes come from small files kept fresh elsewhere:
// by server.mjs on this computer, or by the scheduled GitHub job (.github/workflows/live.yml) when the site is on GitHub Pages.
const LAT = 48.8589, LON = 2.3469, num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
const pages = /^(.+)\.github\.io$/.exec(location.hostname), repo = location.pathname.split('/')[1];
const LIVE = pages ? `https://raw.githubusercontent.com/${pages[1]}/${repo && !repo.includes('.') ? repo : location.hostname}/live/` : 'live/';
const getJSON = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error(`HTTP ${r.status}`); return r.json(); };

let stations = [], index = new Map();
const feeds = {
  weather: { every: 600, load: async () => { const c = (await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,precipitation,wind_speed_10m,cloud_cover,is_day,weather_code&timezone=Europe%2FParis`)).current; return { temp: num(c.temperature_2m), rain: num(c.precipitation), wind: num(c.wind_speed_10m), cloud: num(c.cloud_cover), day: num(c.is_day), code: num(c.weather_code) }; } },
  air: { every: 1800, load: async () => { const c = (await getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=european_aqi,nitrogen_dioxide`)).current; return { aqi: num(c.european_aqi), no2: num(c.nitrogen_dioxide) }; } },
  // Road counts are published days late, so use the same hour one week ago (two or three weeks if that is missing).
  traffic: { every: 1200, load: async () => {
    for (const weeks of [1, 2, 3]) { const t = new Date(Math.floor(Date.now() / 3600e3) * 3600e3 - weeks * 7 * 86400e3).toISOString().slice(0, 19) + 'Z', q = new URLSearchParams({ select: 'avg(k) as k, count(*) as n', where: `t_1h=date'${t}' and k is not null` }), r = (await getJSON(`https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/comptages-routiers-permanents/records?${q}`)).results?.[0]; if (r?.n > 100) return { k: num(r.k), sensors: r.n, weeksAgo: weeks }; }
    throw Error('no recent counts'); } },
  velib: { every: 60, load: async prev => {
    const list = await getJSON('https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/velib-disponibilite-en-temps-reel/exports/json?select=stationcode,name,capacity,numbikesavailable,coordonnees_geo'), bikes = prev ? prev.bikes.slice() : [], moves = []; let total = 0;
    for (const s of list) { let i = index.get(s.stationcode); if (i === undefined) { if (prev || !s.coordonnees_geo) continue; index.set(s.stationcode, i = stations.length); stations.push([num(s.coordonnees_geo.lon), num(s.coordonnees_geo.lat), num(s.capacity), s.name]); } const n = num(s.numbikesavailable), d = n - (bikes[i] ?? n); if (d) moves.push([i, d]); bikes[i] = n; total += n; }
    if (!stations.length) throw Error('empty feed'); return { seq: (prev?.seq ?? 0) + 1, total, bikes, moves }; } },
  metro: { every: pages ? 120 : 30, file: 'metro.json' }, planes: { every: pages ? 120 : 15, file: 'planes.json' },
};
for (const f of Object.values(feeds)) Object.assign(f, { data: null, at: 0, next: 0, error: null, fails: 0 });
function refresh(f) {
  if (f.busy || Date.now() < f.next) return f.busy;
  return f.busy = (f.file ? getJSON(LIVE + f.file) : f.load(f.data)).then(d => { if (f.file) { if (d.data) { f.data = d.data; f.at = d.at; } f.error = d.error || null; } else { f.data = d; f.at = Date.now(); f.error = null; } f.fails = 0; f.next = Date.now() + f.every * 1000; },
    e => { f.error = String(e.message || e); f.fails++; f.next = Date.now() + Math.min(120, 5 * 2 ** f.fails) * 1000; }).finally(() => { f.busy = null; }); // keeps the last good data
}
// Refresh whatever is due, wait for it briefly, and return the latest of everything.
export async function state() { await Promise.race([Promise.allSettled(Object.values(feeds).map(refresh)), new Promise(r => setTimeout(r, 2500))]); return Object.fromEntries(Object.entries(feeds).map(([k, f]) => [k, { at: f.at, data: f.data, error: f.error }])); }
export const getStations = () => stations;
