// Live metro: turns the regional "next departures" feed into trains between two stations.
import fs from 'node:fs';
const root = new URL('.', import.meta.url), { lineIx, stopIx, nb } = JSON.parse(fs.readFileSync(new URL('data/metro-stops.json', root)));
const list = x => Array.isArray(x) ? x : x ? [x] : [], val = x => Array.isArray(x) ? val(x[0]) : typeof x === 'object' && x ? x.value : x;
export function token() { if (process.env.PRIM_TOKEN) return process.env.PRIM_TOKEN.trim(); try { return /^\s*PRIM_TOKEN\s*=\s*["']?([^\s"'#]+)/m.exec(fs.readFileSync(new URL('.env', root), 'utf8'))?.[1] || ''; } catch { return ''; } }

// far: also keep the next hour, so trains keep running if the next update is late
export function parse(json, now = Date.now(), far = false) {
  const trains = [], seen = new Map(); let journeys = 0;
  for (const d of list(json?.Siri?.ServiceDelivery?.EstimatedTimetableDelivery)) for (const f of list(d.EstimatedJourneyVersionFrame)) for (const j of list(f.EstimatedVehicleJourney)) {
    const l = lineIx[/C\d{5}/.exec(val(j.LineRef) || '')?.[0]]; if (l === undefined) continue; journeys++;
    const calls = []; for (const c of list(j.EstimatedCalls?.EstimatedCall)) { if (/cancel/i.test(c.DepartureStatus || c.ArrivalStatus || '')) continue; const id = /(\d+):?$/.exec(val(c.StopPointRef) || '')?.[1], s = stopIx[id]?.find(i => nbLine(i) === l), a = Date.parse(c.ExpectedArrivalTime || c.ExpectedDepartureTime || c.AimedArrivalTime || c.AimedDepartureTime), b = Date.parse(c.ExpectedDepartureTime || c.ExpectedArrivalTime || c.AimedDepartureTime || c.AimedArrivalTime); if (s !== undefined && a) calls.push([s, a, Math.max(a, b || a)]); }
    calls.sort((x, y) => x[1] - y[1]); let k = calls.findIndex(c => c[2] >= now); if (k < 0) continue; const next = calls.slice(Math.max(0, k - 1), far ? undefined : k + 4).filter((c, i) => i < 2 || c[1] < now + 3600000);
    if (k === 0) { // the station it comes from is the neighbour that is not ahead
      const from = nb[calls[0][0]].filter(i => !calls.some(c => c[0] === i)); if (calls.length > 1 && from.length === 1) next.unshift([from[0], calls[0][1] - 95000, calls[0][1] - 80000]); }
    if (next[0][1] > now + (far ? 2700000 : 150000)) continue; // not under way yet
    const id = val(j.DatedVehicleJourneyRef) || val(j.FramedVehicleJourneyRef?.DatedVehicleJourneyRef) || `${l}-${calls[0].join()}`; if (seen.has(id)) continue; seen.set(id, 1); trains.push({ id: String(id), l, to: val(j.DestinationName) || val(j.DirectionName) || '', c: next });
  }
  return { trains, journeys };
}
const st = JSON.parse(fs.readFileSync(new URL('data/metro-stops.json', root))).st, nbLine = i => st[i][0];

let day = '', used = 0; // the feed allows 1,000 calls a day; stop short of it
export async function loadMetro(far = false) {
  if (process.env.METRO_SIM) return { ...parse((await import('./scripts/sim-metro.mjs')).default(st, nb, lineIx, stopIx), Date.now(), far), simulated: true };
  const t = token(); if (!t) return { trains: [], missing: true };
  const today = new Date().toISOString().slice(0, 10); if (day !== today) { day = today; used = 0; } if (used >= 950) throw Error('daily limit reached'); used++;
  const r = await fetch('https://prim.iledefrance-mobilites.fr/marketplace/estimated-timetable?LineRef=ALL', { headers: { apikey: t, accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
  if (r.status === 401 || r.status === 403) throw Error('token not accepted'); if (r.status === 429) throw Error('too many requests'); if (!r.ok) throw Error('HTTP ' + r.status);
  const out = parse(await r.json(), Date.now(), far); if (!out.journeys) throw Error('no metro data in the feed'); return out;
}
