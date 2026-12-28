// The result card: a picture of Paris, lit as much as the player lit it, with the score on top. 1080 x 1350, a good size for phones and social posts.
export const SITE = 'https://obsterpouspug.github.io/city-pulse/', W = 1080, H = 1350;
const FONT = 'Bahnschrift, "DIN Alternate", "Avenir Next", system-ui, sans-serif';
// Today's ride: the same everywhere, changing at midnight in Paris. Ride 1 was 28 December 2026.
export function today(now = new Date()) {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now), t = Date.parse(date + 'T00:00:00Z');
  return { no: Math.max(1, Math.round((t - Date.parse('2026-12-28T00:00:00Z')) / 864e5) + 1), seed: 'city-pulse-' + date, label: new Date(t).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' }) };
}
const fit = (c, text, size, weight, max) => { do c.font = `${weight} ${size}px ${FONT}`; while (c.measureText(text).width > max && --size > 20); return size; };
// r: { score, lit, caught, streak, line, hex, ink, from, to, day }
export function drawCard(photo, r) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), M = 72, max = W - M * 2; c.fillStyle = '#07060d'; c.fillRect(0, 0, W, H); if (photo) c.drawImage(photo, 0, 0, W, H);
  let g = c.createLinearGradient(0, H * .42, 0, H * .74); g.addColorStop(0, 'rgba(7,6,13,0)'); g.addColorStop(1, 'rgba(7,6,13,.93)'); c.fillStyle = g; c.fillRect(0, H * .42, W, H); g = c.createLinearGradient(0, 0, 0, 260); g.addColorStop(0, 'rgba(7,6,13,.8)'); g.addColorStop(1, 'rgba(7,6,13,0)'); c.fillStyle = g; c.fillRect(0, 0, W, 260);
  c.textBaseline = 'alphabetic'; const put = (t, x, y, size, col, weight = 600, w = max) => { fit(c, t, size, weight, w); c.fillStyle = col; c.fillText(t, x, y); };
  put('City Pulse', M, 122, 64, '#f4efe4'); c.textAlign = 'right'; put(r.day ? `Ride ${r.day.no}, ${r.day.label}` : 'Paris', W - M, 118, 38, '#d8d2c6', 400, 480); c.textAlign = 'left';
  let x = M; const y = 862; if (r.line) { c.beginPath(); c.arc(M + 40, y, 40, 0, 7); c.fillStyle = r.hex; c.fill(); c.textAlign = 'center'; c.textBaseline = 'middle'; put(r.line, M + 40, y + 3, 46, r.ink, 600, 66); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; x += 104; }
  put(r.line ? `${r.from} to ${r.to}` : 'Vincennes to La Défense', x, y + 14, 40, '#f4efe4', 400, W - M - x);
  put(r.score.toLocaleString('en-GB'), M - 6, 1066, 190, '#ff6a45'); put(`${r.lit}% of Paris lit`, M, 1144, 56, '#f4efe4');
  put(`${r.caught}% of the beat caught, ${r.streak} in a row`, M, 1200, 36, '#d8d2c6', 400); put(SITE.replace('https://', '').replace(/\/$/, ''), M, 1284, 34, '#46e3ba', 600, 600); c.textAlign = 'right'; put('Map © OpenStreetMap contributors', W - M, 1282, 20, '#b9b3a8', 400, 400); c.textAlign = 'left'; return cv;
}
