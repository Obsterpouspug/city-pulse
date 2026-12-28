// Drafts many hooks and checks their shape. node scripts/melodies.mjs [count]
import { composeHook, rng } from '../public/dsp.js';
const N = +process.argv[2] || 300, C = [[0, 0, 5, 0], [0, 0, 1, 0], [0, 0, 3, 0], [0, 0, 6, 0]]; let leaps = 0, notes = 0, steps = 0, ends = 0, climax = 0, lo = 99, hi = -99; const seen = new Set(), t = performance.now();
for (let s = 1; s <= N; s++) { const h = composeHook(rng(s), C[s % 4]), n = h.map(b => b.filter(Boolean).map(x => x.deg)), a = n.flat(); for (let i = 1; i < a.length; i++) { const j = Math.abs(a[i] - a[i - 1]); notes++; if (j > 4) leaps++; if (j === 1 || j === 2) steps++; }
  lo = Math.min(lo, ...a); hi = Math.max(hi, ...a); ends += a.at(-1) === 0; climax += Math.max(...n[6]) === Math.max(...a); seen.add(n[0].join() + h[0].map(x => x ? 'x' : '.').join('')); if (s <= 4) console.log(h.map(b => b.map(x => x ? x.deg : '·').join(' ')).join('\n'), '\n'); }
console.log({ hooks: N, differentMotifs: seen.size, stepwise: (100 * steps / notes).toFixed(0) + '%', bigLeaps: (100 * leaps / notes).toFixed(1) + '%', range: [lo, hi], resolvesHome: ends, climaxLate: climax, msEach: ((performance.now() - t) / N).toFixed(1) });
