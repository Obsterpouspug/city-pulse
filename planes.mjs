// Planes within 30 nautical miles of Paris. adsb.lol allows 500 calls a day; `quota` holds what is left.
export const quota = { left: 500, reset: 86400 }, num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
export async function loadPlanes() {
  const r = await fetch('https://api.adsb.lol/v2/point/48.8589/2.3469/30', { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'city-pulse/0.1' } }); quota.left = num(r.headers.get('x-ratelimit-remaining') ?? undefined, quota.left); quota.reset = num(r.headers.get('x-ratelimit-reset') ?? undefined, quota.reset); if (!r.ok) throw Error(`HTTP ${r.status}`);
  return ((await r.json()).ac || []).filter(a => a.lat && a.alt_baro !== 'ground' && num(a.gs) > 40 && num(a.seen_pos) < 60).map(a => ({ id: a.hex, flight: (a.flight || '').trim(), type: a.t || '', lat: a.lat, lon: a.lon, alt: num(a.alt_baro) * .3048, gs: num(a.gs) * .5144, track: num(a.track), vr: num(a.baro_rate) * .00508, seen: num(a.seen_pos) }));
}
