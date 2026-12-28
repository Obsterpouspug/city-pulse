// Psytrance engine: composer + synthesiser, one sample at a time. No samples, no Web Audio nodes.
// Runs inside the AudioWorklet in the browser and in Node for offline rendering (scripts/render.mjs).
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mtof = m => 440 * 2 ** ((m - 69) / 12);
const sat = x => x > 3 ? 1 : x < -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x);
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const hash = str => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const blep = (p, d) => { if (p < d) { p /= d; return p + p - p * p - 1; } if (p > 1 - d) { p = (p - 1) / d; return p * p + p + p + 1; } return 0; };

// Four-pole ladder low-pass, zero-delay feedback, saturating input. k: 0 (open) to ~4 (self-oscillation).
class Ladder {
  constructor() { this.a = this.b = this.c = this.d = 0; this.g = .1; }
  set(fc, sr) { this.g = Math.tan(Math.PI * clamp(fc, 20, sr * .42) / sr); }
  run(x, k) {
    const g = this.g, G = g / (1 + g), h = 1 / (1 + g), S = h * (G * G * G * this.a + G * G * this.b + G * this.c + this.d);
    let u = sat((x * (1 + k * .45) - k * S) / (1 + k * G * G * G * G)), v, y;
    v = (u - this.a) * G; y = v + this.a; this.a = y + v; v = (y - this.b) * G; y = v + this.b; this.b = y + v;
    v = (y - this.c) * G; y = v + this.c; this.c = y + v; v = (y - this.d) * G; y = v + this.d; this.d = y + v; return y;
  }
}
class SVF { // two-pole; read .lp .bp .hp after run()
  constructor() { this.x = this.y = 0; this.g = .1; this.r = 1; this.lp = this.bp = this.hp = 0; }
  set(fc, q, sr) { this.g = Math.tan(Math.PI * clamp(fc, 20, sr * .45) / sr); this.r = 1 / q; return this; }
  run(i) { const { g, r } = this; this.hp = (i - (r + g) * this.x - this.y) / (1 + g * (g + r)); this.bp = g * this.hp + this.x; this.x = g * this.hp + this.bp; this.lp = g * this.bp + this.y; this.y = g * this.bp + this.lp; return this; }
}

const SCALES = { 'Phrygian dominant': [0, 1, 4, 5, 7, 8, 10], 'natural minor': [0, 2, 3, 5, 7, 8, 10], Phrygian: [0, 1, 3, 5, 7, 8, 10], 'harmonic minor': [0, 2, 3, 5, 7, 8, 11] };
export const ORDER = ['intro', 'groove', 'acid', 'break', 'build', 'peak'];
const BARS = { intro: 4, groove: 16, acid: 16, break: 8, build: 8, peak: 32 };
// Written percussion loops, one bar each: 0 rest, higher is louder.
const HAT = [0, 3, 9, 4, 0, 3, 9, 5, 0, 3, 9, 4, 0, 4, 9, 6], TOMS = [[0, 0, 0, 5, 0, 0, 3, 0, 0, 4, 0, 0, 0, 0, 6, 3], [0, 0, 4, 0, 0, 0, 0, 6, 0, 0, 3, 0, 0, 5, 0, 4], [0, 3, 0, 0, 0, 5, 0, 0, 0, 3, 0, 6, 0, 0, 4, 0]];

// The hook: eight bars of question, answer, climb and resolution, grown from one short motif.
// Notes are scale degrees from the root, kept as one continuous line. Many are drafted; the best-shaped one wins.
const CELLS = [[[0, 3], [3, 3], [6, 4], [10, 2], [12, 4]], [[0, 3], [3, 3], [6, 2], [8, 4], [12, 2], [14, 2]], [[0, 6], [6, 2], [8, 3], [11, 3], [14, 2]], [[0, 3], [3, 1], [4, 2], [6, 4], [10, 6]], [[0, 2], [2, 2], [4, 3], [7, 3], [10, 4], [14, 2]], [[0, 4], [4, 2], [6, 6], [12, 2], [14, 2]]];
const flat = bars => bars.flat().map(n => n.deg);
export function composeHook(r, chords) {
  const pick = a => a[r() * a.length | 0];
  const snap = (deg, c) => { for (const o of [0, -1, 1, -2, 2]) if ([0, 2, 4].includes((((deg + o - c) % 7) + 7) % 7)) return deg + o; return deg; };
  const walk = (cell, from, c, dir) => { let d = from, leap = 0; return cell.map(([at, len], k) => { if (k) { const x = r(); let st = leap ? -Math.sign(leap) : (r() < .5 + .22 * dir ? 1 : -1) * (x < .66 ? 1 : x < .9 ? 2 : 4); leap = Math.abs(st) > 2 ? st : 0; d += st; } if (len >= 3) d = snap(d, c); return { at, len, deg: d }; }); };
  const shift = (bar, n) => bar.map(x => ({ ...x, deg: x.deg + n })), endOn = (bar, deg) => bar.map((x, k) => k === bar.length - 1 ? { ...x, deg } : k === bar.length - 2 ? { ...x, deg: deg + (deg === 0 ? 1 : pick([1, -1])) } : x);
  let best = null, top = -1e9;
  for (let n = 0; n < 120; n++) {
    const A = walk(pick(CELLS), pick([4, 4, 2, 7]), 0, pick([-1, 0, 1])), last = A.at(-1).deg, cellB = pick(CELLS), B = endOn(walk(cellB, last + pick([-1, 1]), 0, -1), pick([1, 4])), B2 = endOn(B, 0), up = chords[2] === 1 ? 1 : 2;
    const climb = endOn(shift(B, up), 4), C = walk(pick(CELLS), 6, 0, 1), D = [{ at: 0, len: 3, deg: pick([5, 7]) }, { at: 3, len: 3, deg: 4 }, { at: 6, len: 2, deg: 2 }, { at: 8, len: 2, deg: 1 }, { at: 10, len: 6, deg: 0 }];
    const bars = [A, B, A, B2, shift(A, up), climb, C, D], all = flat(bars), hi = Math.max(...all), lo = Math.min(...all); let q = 0;
    for (let i = 1; i < all.length; i++) { const j = Math.abs(all[i] - all[i - 1]); q -= j > 4 ? 6 : j > 2 ? .8 : 0; if (!j) q -= .7; } // singable: mostly steps
    const a = A.map(x => x.deg), span = Math.max(...a) - Math.min(...a); q -= span < 2 ? 8 : span > 5 ? 4 : 0; q += Math.min(4, new Set(a).size) * 1.5; if (a[0] === a.at(-1)) q -= 1;
    q -= Math.max(0, hi - 9) * 8 + Math.max(0, -1 - lo) * 8; if (Math.max(...C.map(x => x.deg)) === hi && hi > Math.max(...flat(bars.slice(0, 4)))) q += 6; // one climax, near the end
    if (a.some((x, i) => i && Math.abs(x - a[i - 1]) >= 3)) q += 1.5; q += r() * 2; // one characteristic leap, and some variety between tracks
    if (q > top) { top = q; best = bars; }
  }
  let prev = null; return best.map(bar => { const out = Array(16).fill(null); for (const x of bar) { out[x.at] = { deg: x.deg, len: x.len, acc: x.at === 0 || x.len >= 4, slide: prev !== null && x.at % 4 !== 0 && Math.abs(x.deg - prev) === 1 }; prev = x.deg; } return out; });
}

export class Engine {
  constructor(sr, seed = 1) {
    this.sr = sr; this.rand = rng(seed); this.events = []; this.frame = 0; this.toStep = Math.round(sr * .1); this.n = 0; this.solo = null; this.levels = {};
    this.data = { energy: .5, planes: [], rain: 0, wind: 10, cloud: 50, day: 1, grit: .3 }; this.bikes = []; this.trains = []; this.play = 0; this.hot = 1; this.hotS = 1; this.lastTrain = -1e9;
    this.section = null; this.bar0 = 0; this.bars = 4; this.bpm = 145; this.stepLen = sr * 60 / 145 / 4; this.cycle = 0; this.queue = null;
    this.nz = 1234567; this.duck = 1; this.duckT = 1e9;
    this.k = { t: 1e9, p: 0, v: 0, f: 46 }; this.b = { t: 1e9, p: 0, p2: 0, f: 46, len: 1, v: 0, lad: new Ladder(), open: .5, hp: new SVF().set(70, .7, sr), gr: new SVF().set(520, 1.6, sr) };
    this.ac = { p: 0, f: 100, ft: 100, amp: 0, gate: 0, env: 0, acc: 0, acE: 0, lad: new Ladder(), slide: 0, vol: 0, volT: 0, pan: 0, hp: new SVF().set(140, .7, sr), sqr: 0 };
    this.ld = { p: new Float64Array(6), f: 220, ft: 220, env: 0, amp: 0, gate: 0, lads: [new Ladder(), new Ladder()], vol: 0, volT: 0, vib: 0, bright: .5, h: 1, age: 0, left: 0, v: 1, sl: false, acc: 0 };
    this.pad = { p: Float64Array.from({ length: 16 }, () => this.rand()), f: new Float64Array(8), ft: new Float64Array(8), vol: 0, volT: 0, fl: [new SVF(), new SVF()], lfo: this.rand() * TAU, gate: 1 };
    this.pl = Array.from({ length: 8 }, () => ({ t: 1e9, p: 0, f: 200, v: 0, pan: 0, lad: new Ladder(), bright: 1 })); this.pli = 0;
    this.hat = { t: 1e9, v: 0, dec: .02, hp: new SVF().set(7200, .8, sr), hp2: new SVF().set(6200, .7, sr), p: new Float64Array(6) }; this.clap = { t: 1e9, v: 0, bp: new SVF().set(1500, 1.1, sr) }; this.shk = new SVF().set(5200, 1.2, sr);
    this.tom = Array.from({ length: 4 }, () => ({ t: 1e9, p: 0, f: 100, v: 0, pan: 0 })); this.tomi = 0;
    this.fx = { rise: 0, riseLen: 1, riseOn: 0, fall: 1e9, boom: 1e9, bp: new SVF(), p: 0, wind: new SVF(), rainF: new SVF().set(3800, 1.5, sr), rainE: 0, sq: 1e9, sqp: 0, sqm: 0, sqf: 200, sqPan: 0 };
    // Dotted-eighth ping-pong delay and an eight-line feedback reverb.
    this.dl = [new Float32Array(sr | 0), new Float32Array(sr | 0)]; this.di = 0; this.dlp = [0, 0]; this.dhp = [0, 0];
    this.rv = [1123, 1327, 1559, 1787, 2011, 2293, 2557, 2851].map(n => ({ b: new Float32Array(n * sr / 44100 | 0), i: 0, lp: 0 })); this.rvo = new Float64Array(8); this.pre = new Float32Array(sr * .03 | 0); this.pi = 0; this.rhp = [new SVF().set(240, .7, sr), new SVF().set(240, .7, sr)];
    this.mhp = [new SVF().set(24, .7, sr), new SVF().set(24, .7, sr)]; this.comp = 0; this.master = 1; this.padGate = null; this.cut = 400; this.res = 3; this.prog = 0;
    this.compose(); this.enter('intro');
  }
  noise() { let x = this.nz; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.nz = x; return x / 2147483648; }
  emit(type, o) { this.events.push({ t: this.frame / this.sr, type, ...o }); }
  semi(deg) { const s = this.scale, n = s.length; return 12 * Math.floor(deg / n) + s[((deg % n) + n) % n]; }
  // Every melodic part is folded into a range above the root, so nothing drifts shrill or muddy.
  pitch(deg, lo, hi) { let m = this.semi(deg); while (m < lo) m += 12; while (m > hi) m -= 12; return mtof(this.root + m); }

  // ---- Composition: a key, a chord path, one theme, one arpeggio, and a riff per aircraft
  compose() {
    const d = this.data, r = this.rand; this.root = d.day ? 30 : 28;
    this.scaleName = !d.day ? 'Phrygian dominant' : d.rain > 0 ? 'natural minor' : d.cloud < 40 ? 'harmonic minor' : 'Phrygian'; this.scale = SCALES[this.scaleName];
    this.chords = [[0, 0, 5, 0], [0, 0, 1, 0], [0, 0, 3, 0], [0, 0, 6, 0]][r() * 4 | 0];
    const pick = a => a[r() * a.length | 0]; this.theme = composeHook(r, this.chords);
    this.arp = pick([[0, 4, 7, 9, 7, 4, 2, 4], [0, 2, 4, 7, 4, 2, 7, 4], [7, 4, 2, 0, 4, 2, 4, 7]]); this.bassAlt = pick([[0, 0, 1], [0, 0, -1], [0, 2, 1], [0, 4, 0]]); this.tomSet = r() * 3 | 0; this.riffId = null;
  }
  riff(id) {
    const r = rng(hash(id)), deg = [0, 0, 0, 7, 1, 4, 2, -1], out = Array.from({ length: 16 }, (_, i) => r() < (i % 4 === 0 ? .08 : .24) ? null : { deg: deg[r() * 8 | 0], acc: i % 4 ? r() < .34 : r() < .2, slide: r() < .2 });
    this.riffId = id; this.riffA = out; this.riffB = out.map((x, i) => i < 10 ? x : r() < .25 ? null : { deg: [4, 7, 2, 8, 1, 0][r() * 6 | 0], acc: r() < .5, slide: r() < .35 }); this.ac.sqr = r() < .35 ? 1 : 0;
  }
  enter(name) {
    if (name === 'groove' && this.section === 'peak') { this.cycle++; this.compose(); }
    if (name === 'intro') this.compose();
    this.section = name; this.bar0 = this.n / 16; this.bars = BARS[name]; const e = this.data.energy, game = this.play && (name === 'build' || name === 'peak');
    if (!(game && name === 'peak')) this.bpm = this.fixed || Math.round(139 + 8 * e); this.stepLen = this.sr * 15 / this.bpm; if (name === 'peak' && e < .25 && !game) this.bars = 16; if (game && name === 'build') { this.bars = 4; this.emit('run', { wait: 64 * this.stepLen / this.sr, step: this.stepLen / this.sr, theme: this.theme }); }
    if (name === 'groove' || name === 'peak' || name === 'break') { this.fx.boom = 0; this.fx.fall = 0; }
    this.emit('section', { name, bpm: this.bpm, key: (this.root === 30 ? 'F♯ ' : 'E ') + this.scaleName });
  }
  jump(name) { this.queue = name; }
  // seed: for the daily ride. Melody, key and tempo then come from the seed alone, not from live data.
  game(on, seed) {
    this.play = on ? 1 : 0; this.hot = 1; this.fixed = 0; if (!on) return; this.queue = 'build'; if (!seed) { this.newMelody(); return; }
    const own = this.rand, r = this.rand = rng(hash(seed)); this.compose(); this.rand = own; const names = Object.keys(SCALES); this.root = r() < .5 ? 30 : 28; this.scaleName = names[r() * names.length | 0]; this.scale = SCALES[this.scaleName]; this.fixed = 140 + (r() * 7 | 0);
  } // a short build, then the full hook
  newMelody() { this.theme = composeHook(this.rand, this.chords); }
  chord(bar) { return this.chords[(bar >> 1) % 4]; }

  step() {
    if (this.n % 16 === 0) { if (this.queue) { this.enter(this.queue); this.queue = null; } else if (this.n / 16 - this.bar0 >= this.bars) this.enter(ORDER[(ORDER.indexOf(this.section) + 1) % 6 || 1]); }
    const s = this.section, i = this.n % 16, bar = (this.n / 16 | 0) - this.bar0, prog = this.prog = (this.n / 16 - this.bar0) / this.bars, left = this.bars - bar, d = this.data, e = d.energy, sl = this.stepLen, sr = this.sr;
    const on = s === 'groove' || s === 'acid' || s === 'peak', turn = bar % 8 === 7, last = left === 1, half = bar % 4 === 3;
    if (i === 0) {
      this.emit('bar', { bar, bars: this.bars, prog }); const id = d.planes[0]?.id ?? 'empty sky'; if (bar % 8 === 0 && id !== this.riffId) this.riff(id);
      this.pad.volT = { intro: .9, groove: .28, acid: .2, break: 1, build: .7, peak: .42 }[s] * (.8 + .3 * d.cloud / 100);
      if (bar % 2 === 0) { const c = this.chord(bar), v = [0, 2, 4, 7]; for (let j = 0; j < 4; j++) this.pad.ft[j] = this.pitch(c + v[j], 19 + (j > 2 ? 5 : 0), 32 + (j > 2 ? 4 : 0)); if (!this.pad.f[0]) this.pad.f.set(this.pad.ft); }
      if (s === 'build' && bar === 0) { this.fx.rise = 0; this.fx.riseLen = this.bars * 16 * sl; this.fx.riseOn = 1; }
      if (last && s !== 'build' && s !== 'intro') { this.fx.rise = 0; this.fx.riseLen = 16 * sl; this.fx.riseOn = .45; }
    }
    // Kick, with a gap before every eighth bar comes round
    const gap = turn && i >= 12 && (on || s === 'intro') || s === 'build' && left <= 1;
    if (i % 4 === 0 && !gap && (on || (s === 'intro' && bar >= 0) || (s === 'build' && bar >= this.bars / 2))) { const v = s === 'intro' ? .5 + .4 * prog : 1; this.k.t = 0; this.k.p = 0; this.k.v = v; this.k.f = mtof(this.root); this.duckT = 0; this.emit('kick', { v }); }
    // Bass: root pedal on the three sixteenths after each kick, moving only at phrase ends
    if ((on || (s === 'build' && bar >= this.bars / 2 && left > 1)) && i % 4 && !(gap && i > 13)) {
      const alt = turn && i > 8 ? this.bassAlt[2] : half && i > 11 ? this.bassAlt[1] : this.bassAlt[0], jump = s === 'peak' && bar % 4 === 1 && i === 15 ? 12 : 0, b = this.b;
      b.t = 0; b.p = 0; b.p2 = .25; b.f = mtof(this.root + this.semi(alt) + jump); if (b.f > 62) b.f /= jump ? 1 : 2; b.len = sl * .82 / sr; b.v = [0, .92, .86, 1][i % 4];
      b.open = (s === 'peak' ? .72 : s === 'acid' ? .5 : .3 + .25 * prog) + .15 * e + .16 * Math.sin(this.n / 256 * TAU); this.emit('bass');
    }
    // Drums arrive one at a time over the groove
    if (on || (s === 'build' && prog > .5 && !gap)) {
      const hv = HAT[i], full = s !== 'groove' || bar >= 8; if (hv && (hv === 9 || full) && !(s === 'groove' && bar < 4)) { this.hat.t = 0; this.hat.v = hv / 9 * (hv === 9 ? 1 : .55 + .3 * e); this.hat.dec = hv === 9 ? .055 : .014; }
      if (i % 8 === 4 && (s !== 'groove' || bar >= 8) && !gap) { this.clap.t = 0; this.clap.v = .8; }
      const tv = TOMS[(this.tomSet + (half ? 1 : 0)) % 3][i]; if (tv && this.n - this.lastTrain > 64 && s !== 'groove' && (e > .15 || s === 'peak')) this.hitTom([0, 7, 12, 5][(i * 5) % 4], tv / 8, (i % 3 - 1) * .55);
      if (turn && i >= 12) this.hitTom([12, 7, 5, 0][i - 12], .8, (i - 13.5) * .3);
    }
    if (s === 'build') { const ev = prog < .5 ? 4 : prog < .75 ? 2 : 1; if (i % ev === 0 && !(last && i > 11)) this.hitTom(prog * 14, .3 + .5 * prog, i % 2 ? .3 : -.3, .6); }
    // Metro arrivals play the hand percussion: the line picks the drum, the sixteenth-note grid keeps it dancing
    if (!this.play && this.trains.length && s !== 'build' && (i % 4 !== 0) && !(turn && i >= 12)) { const x = this.trains.shift(), strong = i % 4 === 2 || i === 3 || i === 11; this.lastTrain = this.n; this.hitTom([0, 7, 12, 3, 10, 5, 15, 8][x.l % 8] + (x.l > 7 ? 5 : 0), (strong ? .8 : .5) * (s === 'break' ? .5 : 1), x.pan * .7, x.l > 7 ? 1.5 : 1); this.emit('train', x); }
    // Acid: the nearest plane's riff. Altitude and climb open the filter on top of a slow 16-bar arc.
    const P = d.planes[0] ?? { id: '', alt: 1000, vr: 0, pan: 0 }, ac = this.ac; ac.volT = !this.riffId ? 0 : (d.planes[0] ? 1 : .6) * { intro: 0, groove: bar >= 8 ? .55 : 0, acid: 1, break: .12, build: .35 + .3 * prog, peak: .24 }[s];
    if (this.riffId) {
      const x = (half ? this.riffB : this.riffA)[i], arc = .5 - .5 * Math.cos((bar + i / 16) / 16 * TAU); this.cut = 280 * 2 ** (clamp((s === 'build' ? prog * 1.1 : s === 'break' ? .1 : .15 + .55 * arc) + .22 * clamp(P.alt / 9000) + .02 * clamp(P.vr, -8, 8)) * 3.1); this.res = 2.7 + .75 * d.grit + .35 * arc; ac.pan = clamp(P.pan * .45, -.45, .45);
      if (x) { ac.ft = this.pitch(x.deg, 12, 31); if (!ac.slide) ac.f = ac.ft; if (!ac.slide || x.acc) { ac.env = 1; ac.acc = x.acc ? 1 : 0; } if (x.acc) ac.acE = Math.min(1.6, ac.acE + .8); ac.gate = x.slide ? sl * 1.05 : sl * .55; ac.slide = x.slide; if (ac.volT) this.emit('acid', { id: P.id, v: x.acc ? 1 : .55 }); } else ac.slide = 0;
    }
    // Lead. Hinted at in the acid section, sung at half speed in the break, chopped up in the build, then the full hook at the peak.
    const ld = this.ld, T = this.theme, verse = s === 'peak' ? bar >> 3 : 0; let x = null, len = 1, v = 1, harm = 0;
    if (s === 'peak') { x = T[bar % 8][i]; if (x) { len = x.len; harm = verse === 2 || verse === 3 ? 2 : 0; } else if (verse % 2 && ld.left <= 0) { x = { deg: 0, acc: 0, slide: 0 }; v = .42; } } // odd verses fill the gaps with a root pedal
    else if (s === 'break') { const q = bar * 16 + i; if (q % 2 === 0) { x = [T[0], T[1], T[6], T[7]][q >> 5][(q >> 1) % 16]; if (x) len = x.len * 2; } }
    else if (s === 'build') { const win = prog < .5 ? 32 : prog < .75 ? 8 : 4, q = (bar * 16 + i) % win; x = T[q >> 4][q % 16]; if (x) len = Math.min(x.len, 3); if (last && i > 11) x = null; }
    else if (s === 'acid' && turn) { x = T[0][i]; if (x) len = x.len; v = .8; }
    ld.volT = { peak: 1, break: .62, build: .5 + .35 * prog, acid: turn ? .4 : 0 }[s] ?? 0; ld.bright = s === 'peak' ? .5 + .12 * verse + .12 * Math.sin(bar / 8 * TAU) : s === 'build' ? .25 + .65 * prog : s === 'break' ? .2 + .14 * prog : .22; ld.left--;
    if (x) { const m = k => mtof(this.root + 24 + this.semi(x.deg + k)); ld.ft = m(0); ld.h = harm && v === 1 ? m(harm) / ld.ft : 1; ld.sl = x.slide || s === 'break'; if (!ld.sl) ld.f = ld.ft; ld.env = 1; ld.age = 0; ld.left = len - 1; ld.gate = sl * (len - (x.slide ? 0 : s === 'break' ? .1 : .28)); ld.acc = x.acc; ld.v = v; if (v === 1 || v === .8) this.emit('lead', { v: x.acc ? 1 : .7, deg: x.deg, len }); }
    // Bikes: each one sounds the next note of a written arpeggio, only on the arpeggio's own slots
    if (!this.play && this.bikes.length && s !== 'build' && [2, 5, 8, 11, 14].includes(i)) { const b = this.bikes.shift(), c = this.chord(bar), p = this.pl[this.pli = (this.pli + 1) % 8]; p.t = 0; p.p = 0; p.f = this.pitch(c + this.arp[(this.n * 3 >> 2) % 8], b.dir > 0 ? 29 : 22, b.dir > 0 ? 41 : 34); p.v = .75 + .25 * this.rand(); p.pan = clamp(b.pan * .8, -.8, .8); p.bright = b.dir > 0 ? 1 : .6; this.emit('bell', b); }
    // The second plane is a rare liquid squelch at phrase ends
    if (!this.play && d.planes[1] && turn && i === 8 && s !== 'break') { const f = this.fx; f.sq = 0; f.sqp = f.sqm = 0; f.sqf = this.pitch(4, 12, 24); f.sqPan = clamp(d.planes[1].pan, -.7, .7); this.emit('acid', { id: d.planes[1].id, v: 1 }); }
    this.n++;
  }
  hitTom(semi, v, pan, tone = 1) { const t = this.tom[this.tomi = (this.tomi + 1) % 4]; t.t = 0; t.p = 0; t.f = mtof(this.root + 17 + semi) * tone; t.v = v; t.pan = pan; }

  render(L, R) {
    const { sr, k, b, ac, ld, pad, hat, clap, fx, dl, rv, rvo } = this, dt = 1 / sr, S = this.solo, d = this.data, on = n => !S || S === n, meter = this.levels;
    const dTime = Math.min(dl[0].length - 2, this.stepLen * 3 | 0), slew = 1 - Math.exp(-dt / .08), glide = 1 - Math.exp(-dt / .022), lglide = 1 - Math.exp(-dt / .034), acD = Math.exp(-dt / (.09 + .05 * (1 - d.grit))), accD = Math.exp(-dt / .11), ldD = Math.exp(-dt / .2);
    const oK = +on('kick'), oB = +on('bass'), oD = +on('drums'), oA = +on('acid'), oL = +on('lead'), oP = +on('pad'), oE = +on('bikes'), oF = +on('fx');
    let sk = 0, sb = 0, sd = 0, sa = 0, sL = 0, sp = 0, se = 0, sf = 0;
    for (let i = 0; i < L.length; i++) {
      if (--this.toStep <= 0) { this.step(); this.stepAcc = (this.stepAcc || 0) + this.stepLen; const w = this.stepAcc | 0; this.stepAcc -= w; this.toStep = w; }
      const ctl = (this.frame & 7) === 0; this.frame++;
      // -- Kick: fast three-stage pitch drop, tail gone before the second bass note
      let kick = 0; if (k.t < .16) { const t = k.t, len = this.stepLen * dt * 1.18; k.p += (k.f + 175 * Math.exp(-t / .026) + 1900 * Math.exp(-t / .0022)) * dt; const a = t < len ? Math.min(1, t / .0004) * (1 - (t / len) ** 3.2) : 0; kick = sat(Math.sin(k.p * TAU) * 1.7) / .82 * a * k.v + this.noise() * .13 * Math.exp(-t / .0016) * k.v; k.t += dt; }
      this.duckT += dt; const du = clamp(this.duckT / (this.stepLen * dt * 2.6)), duck = .3 + .7 * du * du * (3 - 2 * du);
      // -- Bass: clean sub + ladder-filtered saw + a little growl; same phase every note keeps it tight
      let bass = 0; if (b.t < b.len + .008) { const t = b.t, f = b.f; b.p += f * dt; if (b.p >= 1) b.p -= 1; if (ctl) b.lad.set(105 + (600 + 3600 * clamp(b.open)) * Math.exp(-t / .03) + 150 * b.open, sr);
        const saw = 2 * b.p - 1 - blep(b.p, f * dt), body = b.lad.run(saw * 1.15, 1.35), gr = b.gr.run(saw).bp, amp = Math.min(1, t / .0012) * (.62 + .38 * Math.exp(-t / .04)) * (t > b.len ? Math.max(0, 1 - (t - b.len) / .008) : 1);
        bass = sat((Math.sin(b.p * TAU) * .62 + b.hp.run(body).hp * 1.25 + gr * .16 * b.open) * 1.25) * amp * b.v; b.t += dt; }
      // -- Drums
      let dL = 0, dR = 0; if (hat.t < .3) { let m = 0; for (let j = 0; j < 6; j++) { hat.p[j] += [2050, 3040, 3690, 5220, 5400, 8000][j] * .81 * dt; if (hat.p[j] >= 1) hat.p[j] -= 1; m += hat.p[j] < .5 ? 1 : -1; } const x = hat.hp2.run(hat.hp.run(m * .07 + this.noise() * .55).hp).hp * Math.exp(-hat.t / hat.dec) * Math.min(1, hat.t / .0008) * hat.v * .46; dL += x * .9; dR += x; hat.t += dt; }
      if (clap.t < .3) { const t = clap.t, a = t < .024 ? Math.exp(-(t % .008) / .004) * .7 : Math.exp(-(t - .024) / .055); const x = clap.bp.run(this.noise()).bp * a * clap.v * .62; dL += x; dR += x * .85; clap.t += dt; }
      for (const t of this.tom) if (t.t < .3) { t.p += t.f * (1 + .9 * Math.exp(-t.t / .018)) * dt; const x = (Math.sin(t.p * TAU) + .25 * Math.sin(t.p * TAU * 1.59) * Math.exp(-t.t / .03)) * Math.exp(-t.t / .07) * Math.min(1, t.t / .001) * t.v * .5; dL += x * (1 - t.pan) * .7; dR += x * (1 + t.pan) * .7; t.t += dt; }
      // -- Acid: one voice, ladder near self-oscillation, accents push the filter, distortion after it (2x oversampled)
      let acid = 0; ac.vol += (ac.volT - ac.vol) * slew * .2; if (ac.vol > .001) { ac.f += (ac.ft - ac.f) * (ac.slide ? glide : 1); ac.env *= acD; ac.acE *= accD; const g = ac.gate > 0 ? 1 : 0; ac.gate--; ac.amp += (g - ac.amp) * (g ? .02 : .006); if (ctl) ac.lad.set(this.cut * 2 ** (ac.env * (2.1 + .7 * ac.acc) + ac.acE * .75), sr * 2); const inc = ac.f * dt * .5;
        for (let o = 0; o < 2; o++) { ac.p += inc; if (ac.p >= 1) ac.p -= 1; let w = 2 * ac.p - 1 - blep(ac.p, inc); if (ac.sqr) { const q = (ac.p + .52) % 1; w = (w - (2 * q - 1 - blep(q, inc))) * .75; } acid += ac.lad.run(w * .8, this.res); } acid = sat(ac.hp.run(acid * .5).hp * (2.2 + d.grit * 1.6)) * ac.amp * (.72 + .28 * ac.acc) * ac.vol; }
      // -- Lead: detuned saws with an octave shimmer; slides between neighbours, vibrato that grows on held notes
      let lL = 0, lR = 0; ld.vol += (ld.volT - ld.vol) * slew * .3; if (ld.vol > .001) { ld.f += (ld.ft - ld.f) * (ld.sl ? lglide : 1); ld.env *= ldD; ld.gate--; ld.age += dt; const g = ld.gate > 0 ? 1 : 0; ld.amp += (g - ld.amp) * (g ? .01 : .0016); ld.vib += dt * 5.6; const f = ld.f * (1 + .0085 * clamp((ld.age - .16) / .35) * Math.sin(ld.vib * TAU)); if (ctl) { const fc = 480 + 4300 * ld.bright * (.3 + .7 * ld.env) * (ld.acc ? 1.3 : 1); this.hotS += (this.hot - this.hotS) * .02; ld.lads[0].set(fc * (.3 + .7 * this.hotS), sr); ld.lads[1].set(fc * 1.07 * (.3 + .7 * this.hotS), sr); }
        for (let j = 0; j < 6; j++) { const inc = f * (1 + (j - 2.5) * .0032) * (j === 5 ? 2 : j === 1 || j === 2 ? ld.h : 1) * dt; let p = ld.p[j] + inc; if (p >= 1) p -= 1; ld.p[j] = p; const w = (2 * p - 1 - blep(p, inc)) * (j === 5 ? .35 : 1); if (j === 5) { lL += w; lR += w; } else if (j % 2) lL += w * 1.2; else lR += w; } const a = (.3 + .7 * this.hotS) * ld.amp * ld.vol * ld.v * (ld.acc ? 1 : .85); lL = sat(ld.lads[0].run(lL * .34, 2.1) * 1.5) * .8 * a; lR = sat(ld.lads[1].run(lR * .34, 2.1) * 1.5) * .8 * a; }
      // -- Pads: four-note chord, slow filter, gently pulsed once the drums are in
      let pL = 0, pR = 0; pad.vol += (pad.volT - pad.vol) * slew * .05; { if (ctl) { pad.lfo += 8 * dt * TAU / 11; const fc = 420 + 900 * (1 - d.cloud / 140) * (.6 + .4 * Math.sin(pad.lfo)) + (this.section === 'break' ? 700 * this.prog : 0); pad.fl[0].set(fc, .9, sr); pad.fl[1].set(fc * 1.12, .9, sr); for (let j = 0; j < 4; j++) pad.f[j] += (pad.ft[j] - pad.f[j]) * .004; }
        for (let j = 0; j < 4; j++) for (let c = 0; c < 4; c++) { const x = j * 4 + c; let p = pad.p[x] + pad.f[j] * (1 + (c - 1.5) * .0042) * dt; if (p >= 1) p -= 1; pad.p[x] = p; if (c & 1) pL += 2 * p - 1; else pR += 2 * p - 1; } pL = pad.fl[0].run(pL * .11).lp * pad.vol; pR = pad.fl[1].run(pR * .11).lp * pad.vol; }
      // -- Bike plucks: short filtered saw-triangle, wooden rather than bell-like
      let eL = 0, eR = 0; for (const p of this.pl) if (p.t < .45) { if (ctl) p.lad.set(260 + 3000 * p.bright * Math.exp(-p.t / .045), sr); const inc = p.f * dt; p.p += inc; if (p.p >= 1) p.p -= 1; const x = p.lad.run((2 * p.p - 1 - blep(p.p, inc)) * .5 + (Math.abs(p.p * 4 - 2) - 1) * .5, 1.1) * Math.exp(-p.t / .1) * Math.min(1, p.t / .0015) * p.v; eL += x * (1 - p.pan) * .7; eR += x * (1 + p.pan) * .7; p.t += dt; }
      // -- Transitions and weather
      let fL = 0, fR = 0; const nz = this.noise(); if (fx.riseOn) { const x = fx.rise / fx.riseLen; if (x >= 1) fx.riseOn = 0; else { if (ctl) fx.bp.set(260 * 2 ** (x * 4.2), 1.8, sr); fx.p += mtof(this.root + 24 + 12 * x) * dt; const y = (fx.bp.run(nz).bp * .5 + (2 * (fx.p % 1) - 1) * .035 * x) * x * x * fx.riseOn; fL += y; fR += y * .9; fx.rise++; } }
      if (fx.boom < 2) { const y = Math.sin(TAU * (34 * fx.boom + 6 * (1 - Math.exp(-fx.boom / .12)))) * Math.exp(-fx.boom / .4) * .45; fL += y; fR += y; fx.boom += dt; } if (fx.fall < 3) { const y = nz * Math.exp(-fx.fall / .75) * .075; fL += y; fR -= y * .4; fx.fall += dt; }
      if (fx.sq < .5) { const t = fx.sq; fx.sqm += fx.sqf * (1.5 + 2 * Math.exp(-t / .1)) * dt; fx.sqp += (fx.sqf * (1 + 1.5 * Math.exp(-t / .06))) * dt; const y = Math.sin(fx.sqp * TAU + 2.6 * Math.exp(-t / .12) * Math.sin(fx.sqm * TAU)) * Math.exp(-t / .13) * Math.min(1, t / .004) * .16; fL += y * (1 - fx.sqPan); fR += y * (1 + fx.sqPan); fx.sq += dt; }
      if (ctl) fx.wind.set(260 + d.wind * 9 + 160 * Math.sin(this.frame / sr * .5), 1.3, sr); const w = fx.wind.run(nz).bp * (.006 + .05 * clamp(d.wind / 70)); fL += w; fR += w * .8; if (d.rain > 0) { if (this.noise() > .9994) fx.rainE = .5 + .5 * Math.abs(nz); fx.rainE *= .9975; const y = fx.rainF.run(this.noise()).bp * (fx.rainE * .09 + .006); fL += y; fR += y * (nz > 0 ? 1 : .7); }
      // -- Mix. Levels follow the kick; everything melodic breathes with it.
      kick *= .74 * oK; bass *= .66 * oB; dL *= 1.05 * oD; dR *= 1.05 * oD; acid *= .4 * oA; lL *= .6 * oL; lR *= .6 * oL; pL *= .5 * oP; pR *= .5 * oP; eL *= .8 * oE; eR *= .8 * oE; fL *= .6 * oF; fR *= .6 * oF;
      const aL = acid * (1 - ac.pan), aR = acid * (1 + ac.pan), md = .35 + .65 * duck; sk += kick * kick; sb += bass * bass; sd += dL * dL; sa += acid * acid; sL += lL * lL; sp += pL * pL; se += eL * eL; sf += fL * fL;
      const di = this.di, dn = dl[0].length, ri = (di - dTime + dn) % dn, ri2 = (di - (dTime * 4 / 3 | 0) + dn) % dn, y0 = dl[0][ri], y1 = dl[1][Math.abs(ri2) % dn];
      this.dlp[0] += (y0 - this.dlp[0]) * .28; this.dlp[1] += (y1 - this.dlp[1]) * .28; this.dhp[0] += (this.dlp[0] - this.dhp[0]) * .04; this.dhp[1] += (this.dlp[1] - this.dhp[1]) * .04; const w0 = this.dlp[0] - this.dhp[0], w1 = this.dlp[1] - this.dhp[1];
      dl[0][di] = aL * .4 + lL * .5 + eL * .75 + w1 * .5; dl[1][di] = aR * .4 + lR * .5 + eR * .75 + w0 * .5; this.di = (di + 1) % dn;
      const send = (aL + aR) * .1 + (lL + lR) * .24 + (pL + pR) * .3 + (eL + eR) * .3 + (fL + fR) * .22 + (dL + dR) * .07 + (w0 + w1) * .18, pd = this.pre[this.pi]; this.pre[this.pi] = send; this.pi = (this.pi + 1) % this.pre.length; let sum = 0;
      for (let j = 0; j < 8; j++) { const q = rv[j]; q.lp += (q.b[q.i] - q.lp) * .42; rvo[j] = q.lp; sum += q.lp; } sum *= .25; let r0 = 0, r1 = 0; for (let j = 0; j < 8; j++) { const q = rv[j]; q.b[q.i] = pd * (j & 1 ? -.5 : .5) + (rvo[j] - sum) * .87; if (++q.i >= q.b.length) q.i = 0; if (j & 1) r0 += rvo[j]; else r1 += rvo[j]; }
      r0 = this.rhp[0].run(r0 * .5).hp; r1 = this.rhp[1].run(r1 * .5).hp;
      let xL = kick + bass + dL + (aL + lL + pL + eL + w0 * .8 + r0) * md + fL, xR = kick + bass + dR + (aR + lR + pR + eR + w1 * .8 + r1) * md + fR;
      // -- Master: rumble filter, gentle glue, soft ceiling
      xL = this.mhp[0].run(xL).hp; xR = this.mhp[1].run(xR).hp; const pk = Math.max(Math.abs(xL), Math.abs(xR)); this.comp += (pk - this.comp) * (pk > this.comp ? .004 : .00012); const gl = 1 / (1 + Math.max(0, this.comp - .5) * .5) * 1.12 * this.master; L[i] = sat(xL * gl) * .94; R[i] = sat(xR * gl) * .94;
    }
    const m = (o, v) => { meter[o] = (meter[o] || 0) + v; }; m('kick', sk); m('bass', sb); m('drums', sd); m('acid', sa); m('lead', sL); m('pad', sp); m('bikes', se); m('fx', sf); m('n', L.length);
  }
}
