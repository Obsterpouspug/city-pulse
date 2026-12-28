// Offline render + measurements. node scripts/render.mjs [out.wav] [seed] [night]
import { Engine, ORDER } from '../public/dsp.js';
import fs from 'node:fs';
const [out, seed = '7', night] = process.argv.slice(2), sr = 44100;
const planes = [{ id: 'abc1', alt: 3000, vr: 6, pan: -.4 }, { id: 'def2', alt: 9000, vr: 0, pan: .5 }];
const e = new Engine(sr, +seed); Object.assign(e.data, night ? { energy: .1, planes: [], rain: 0, wind: 30, cloud: 10, day: 0, grit: .1 } : { energy: .8, planes, rain: .1, wind: 10, cloud: 90, day: 1, grit: .36 }); e.enter('intro'); e.events = [];
const L = [], R = []; let marks = [{ name: 'intro', at: 0, bpm: e.bpm, key: e.scaleName }], t0 = performance.now(), nextBike = 0;
const bufL = new Float32Array(128), bufR = new Float32Array(128); let stop = false;
while (!stop) { if (e.frame > nextBike) { e.bikes.push({ i: 0, dir: Math.random() < .5 ? 1 : -1, pan: Math.random() - .5 }); nextBike += sr * .8; } e.render(bufL, bufR); L.push(...bufL); R.push(...bufR);
  for (const x of e.events) if (x.type === 'section') { if (marks.length) Object.assign(marks.at(-1), { end: L.length, lv: e.levels }); e.levels = {}; if (marks.length === 6) stop = true; else marks.push({ name: x.name, at: L.length, bpm: x.bpm, key: x.key }); } e.events = []; }
const speed = L.length / sr / ((performance.now() - t0) / 1000);
const db = v => (10 * Math.log10(v + 1e-12)).toFixed(1);
function bands(a, b) { // average spectrum, 4096-point
  const N = 4096, P = new Float64Array(N / 2), c = Math.min(120, (b - a) / N | 0); for (let k = 0; k < c; k++) { const o = a + Math.floor(k * (b - a - N) / c), re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (L[o + i] + R[o + i]) / 2 * (.5 - .5 * Math.cos(2 * Math.PI * i / N));
    for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
    for (let s = 2; s <= N; s <<= 1) for (let i = 0; i < N; i += s) for (let j = 0; j < s / 2; j++) { const w = -2 * Math.PI * j / s, q = i + j + s / 2, x = re[q] * Math.cos(w) - im[q] * Math.sin(w), y = re[q] * Math.sin(w) + im[q] * Math.cos(w); re[q] = re[i + j] - x; im[q] = im[i + j] - y; re[i + j] += x; im[i + j] += y; } for (let i = 0; i < N / 2; i++) P[i] += re[i] ** 2 + im[i] ** 2; }
  const T = P.reduce((x, y) => x + y), g = (lo, hi) => (100 * P.slice(lo * N / sr | 0, hi * N / sr | 0).reduce((x, y) => x + y, 0) / T).toFixed(1); return `<120 ${g(20, 120)}% | -1k ${g(120, 1000)}% | -3k ${g(1000, 3000)}% | -8k ${g(3000, 8000)}% | 8k+ ${g(8000, 20000)}%`; }
console.log('speed', speed.toFixed(1) + 'x realtime,', (L.length / sr).toFixed(0) + 's');
for (const m of marks) { let s = 0, pk = 0, bad = 0, cr = 0, ll = 0, rr = 0; for (let i = m.at; i < m.end; i++) { s += L[i] ** 2; ll += L[i] ** 2; rr += R[i] ** 2; cr += L[i] * R[i]; pk = Math.max(pk, Math.abs(L[i])); if (!Number.isFinite(L[i])) bad++; }
  console.log(`\n${m.name.padEnd(7)} ${m.bpm} ${m.key}  rms ${db(s / (m.end - m.at))} peak ${pk.toFixed(2)} bad ${bad} corr ${(cr / Math.sqrt(ll * rr)).toFixed(2)}\n   ${bands(m.at, m.end)}\n   ` + Object.entries(m.lv).filter(([k]) => k !== 'n').map(([k, v]) => `${k} ${db(v / m.lv.n)}`).join('  ')); }
if (out) { const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF'); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i++) { b.writeInt16LE(clamp16(L[i]), 44 + i * 4); b.writeInt16LE(clamp16(R[i]), 46 + i * 4); } fs.writeFileSync(out, b); }
function clamp16(v) { return Math.max(-32768, Math.min(32767, Math.round(v * 32767))); }
