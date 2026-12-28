// Light up Paris. Five lanes along the city's historic axis, everything on the kick.
// Catch gold pads, stay off red blocks. Nothing on screen moves unless it is on the beat or the player did it.
import * as THREE from 'three';
import { U, mat, GLOW, whole, toXZ } from './city.js';
const V3 = THREE.Vector3, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), LANE = 2.7, HALF = LANE * 2.5, Y = 11, AHEAD = 7, MAX = 330, MAXP = 260;
const AXIS = [['Vincennes', 48.8443, 2.44], ['Place de la Nation', 48.8484, 2.3959], ['Bastille', 48.8532, 2.3692], ['Hôtel de Ville', 48.8572, 2.3522], ['The Louvre', 48.861, 2.3358], ['Place de la Concorde', 48.8656, 2.3212], ['Champs-Élysées', 48.8698, 2.3078], ['Arc de Triomphe', 48.8738, 2.295], ['Porte Maillot', 48.878, 2.2823], ['Neuilly', 48.8848, 2.2596], ['La Défense', 48.8925, 2.236]];
const N = 600, RIDE = 1500, WIN = 40, hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// n + 1 evenly spaced points along a polyline, from distance a to distance b. Runs straight on past either end.
function sample(pts, a, b, n) {
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + hyp(pts[i], pts[i - 1])); const len = at.at(-1), out = []; let j = 0;
  const past = (e, from, d) => { const w = hyp(e, from) || 1; return [e[0] + (e[0] - from[0]) / w * d, e[1] + (e[1] - from[1]) / w * d]; }, inner = d => { let i = 0; while (i < pts.length - 2 && at[i + 1] < d) i++; const k = (d - at[i]) / (at[i + 1] - at[i] || 1); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]; };
  const head = inner(Math.min(200, len)), tail = inner(Math.max(0, len - 200));
  for (let i = 0; i <= n; i++) { const d = a + (b - a) * i / n; if (d < 0) { out.push(past(pts[0], head, -d)); continue; } if (d > len) { out.push(past(pts.at(-1), tail, d - len)); continue; } while (j < pts.length - 2 && at[j + 1] < d) j++; const k = (d - at[j]) / (at[j + 1] - at[j] || 1); out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * k, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * k]); }
  return out;
}
// Every ride is equally long, so the road always moves at the same speed. Long lines are cut around the centre, short ones get a run-up.
const bend = p => { let m = 0; for (let i = 10; i < p.length - 10; i++) { const a = Math.atan2(p[i][1] - p[i - 10][1], p[i][0] - p[i - 10][0]), b = Math.atan2(p[i + 10][1] - p[i][1], p[i + 10][0] - p[i][0]), t = Math.abs(b - a); m = Math.max(m, t > Math.PI ? 2 * Math.PI - t : t); } return m * 57.3; }; // sharpest turn in degrees per second, over a one-minute ride
function ride(pts, stops, cut = RIDE, tries = 0, soft = 3) {
  let len = 0, mid = 0, bd = 1e9; pts.forEach((q, i) => { if (i) len += hyp(q, pts[i - 1]); const d = Math.hypot(...q); if (d < bd) { bd = d; mid = len; } });
  const a = len > cut ? clamp(mid - cut / 2, 0, len - cut) : (len - cut) * .6, pad = WIN * soft / N * cut; let p = sample(pts, a - pad, a + cut + pad, N + WIN * soft * 2);
  for (let r = 0; r < soft; r++) { const o = []; for (let i = WIN; i < p.length - WIN; i++) { let x = 0, z = 0; for (let j = i - WIN; j <= i + WIN; j++) { x += p[j][0]; z += p[j][1]; } o.push([x / (WIN * 2 + 1), z / (WIN * 2 + 1)]); } p = o; } // wide smoothing: the road never swings under the player
  len = 0; for (let i = 1; i < p.length; i++) len += hyp(p[i], p[i - 1]); if (tries < 4 && Math.abs(len - RIDE) > 8) return ride(pts, stops, cut * RIDE / len, tries + 1, soft); if (soft < 16 && bend(p) > 8) return ride(pts, stops, cut, 0, soft + 1); // winding lines get smoothed more p = sample(p, 0, len, N);
  const marks = stops.map(([n, q]) => { let k = 0, b = 1e9; p.forEach((s, i) => { const d = hyp(s, q); if (d < b) { b = d; k = i; } }); return [k / N * len, n, b, k]; }).filter(m => m[3] > 0 && m[3] < N), kept = []; for (const m of marks) if (!kept.length || m[0] - kept.at(-1)[0] > 46) kept.push(m); // about two seconds each, long enough to read
  return { p, len, marks: kept };
}
export const RIDES = ['1', '4', '6', '14', '2', '8', '12', '5', '3', '13', '7', '9', '10', '11'];
// A metro line as a road: its longest run of stations, along the real track.
export function route(map, name, back) {
  const l = map ? map.lines.findIndex(x => x[0] === name) : -1; if (l < 0) return { ...ride(AXIS.map(([, a, b]) => toXZ(a, b)), AXIS.map(([n, a, b]) => [n, toXZ(a, b)])), name: '', col: [1, .78, .42], l };
  const next = new Map(), seg = new Map(), link = (a, b, p) => { if (!next.has(a)) next.set(a, new Set()); next.get(a).add(b); let len = 0; for (let i = 1; i < p.length; i++) len += hyp(p[i], p[i - 1]); seg.set(a + '-' + b, { p, len }); };
  for (const [L, a, b, ...f] of map.segs) if (L === l && a >= 0 && b >= 0 && a !== b) { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); link(a, b, p); link(b, a, [...p].reverse()); }
  let best = 0, way = [], tries = 0; const walk = (a, seen, len) => { if (len > best) { best = len; way = [...seen]; } if (++tries < 2e4) for (const b of next.get(a)) if (!seen.includes(b)) { seen.push(b); walk(b, seen, len + seg.get(a + '-' + b).len); seen.pop(); } }; for (const [a, s] of next) if (s.size === 1) walk(a, [a], 0);
  if ((map.st[way[0]][1] < map.st[way.at(-1)][1]) !== !!back) way.reverse(); // east to west first, like the axis
  const pts = []; way.forEach((s, i) => { if (i) pts.push(...seg.get(way[i - 1] + '-' + s).p); }); const c = new THREE.Color('#' + map.lines[l][1]), m = Math.max(c.r, c.g, c.b, .01);
  return { ...ride(pts, way.map(s => [map.st[s][3], [map.st[s][1] / 10, map.st[s][2] / 10]])), name, l, hex: '#' + map.lines[l][1], to: map.st[way.at(-1)][3], col: [c.r / m, c.g / m, c.b / m] };
}
const laneX = l => (l - 2) * LANE;

// Turns the hook into a lane pattern: pads on the kick, then on the half beats too. The tune's rises and falls choose the lane.
export function pattern(theme) {
  const pads = [], reds = [], sung = []; for (let b = 0; b < 32; b++) theme[b % 8].forEach((x, i) => { if (x) sung.push([b * 16 + i, x.deg]); });
  const GRID = [[0, 8], [0, 4, 8, 12], [0, 4, 8, 12, 14], [0, 4, 6, 8, 12, 14], [0, 2, 4, 8, 10, 12, 14]]; let lane = 2, last = -8, same = 0, k = 0;
  for (let b = 0; b < 32; b++) for (const i of GRID[b < 4 ? 0 : 1 + (b >> 3)]) { const at = b * 16 + i; while (k < sung.length - 1 && sung[k + 1][0] <= at) k++; const want = clamp(Math.round((sung[k][1] + .5) / 2), 0, 4), room = at - last >= 4 ? 2 : 1; let next = lane + clamp(want - lane, -room, room);
    if (next === lane && ++same > 1) { next = lane + (lane < 2 || (lane === 2 && b % 2) ? 1 : -1); same = 0; } else if (next !== lane) same = 0;
    pads.push({ at, lane: next }); const redAt = b < 8 ? [] : b < 16 ? [8] : b < 24 ? [0, 8] : [0, 8, 12]; if (redAt.includes(i)) reds.push({ at, lane: next !== lane ? lane : next < 4 && b % 2 ? next + 1 : next > 0 ? next - 1 : 1 }); lane = next; last = at; }
  return { pads, reds };
}

export class Game {
  constructor(scene) {
    this.on = false; this.x = 0; this.lane = 2; this.lean = this.tilt = 0; this.g0 = null; this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); const uni = this.uni = { uHere: { value: 0 }, uShip: { value: 0 }, uBeat: { value: 10 }, uOff: { value: 0 }, uOk: { value: 1 }, uHurt: { value: 0 }, uLine: { value: new V3(1, .78, .42) } }, HEAD = 'uniform float uHere, uShip, uBeat, uOff, uOk, uHurt; uniform vec3 uLine;', OUT = 'gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);';
    const add = (g, v, f, order, opts = {}, T = THREE.Mesh) => { const m = new T(whole(g), mat(HEAD + v, HEAD + f, { uniforms: uni, opts })); m.frustumCulled = false; m.renderOrder = order; this.group.add(m); return m; }, SOLID = { transparent: true, depthWrite: true };
    // Road
    const ix = []; for (let k = 2; k <= N * 2; k += 2) ix.push(k - 2, k - 1, k, k - 1, k + 1, k); const g = new THREE.BufferGeometry(); this.rP = new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3); this.rU = new THREE.BufferAttribute(new Float32Array((N + 1) * 4), 2); g.setAttribute('position', this.rP); g.setAttribute('aUv', this.rU); g.setIndex(ix); this.N = N; this.take(route());
    const road = add(g, `in vec2 aUv; out vec2 vU; void main() { vU = aUv; vec3 vW = position; ${OUT} }`, /* glsl */`in vec2 vU; void main() { float d = vU.y - uHere, far = 1. - smoothstep(110., 190., d), near = smoothstep(-12., -6., d), lx = vU.x / ${LANE.toFixed(2)} + .5, fw = fwidth(lx), lane = 1. - smoothstep(.012, .012 + fw, abs(fract(lx + .5) - .5)), rail = smoothstep(${(HALF + .12).toFixed(2)}, ${(HALF + .2).toFixed(2)}, abs(vU.x));
      float b = (vU.y - uOff) / uBeat, fb = fwidth(b), beat = 1. - smoothstep(.012, .012 + fb, abs(fract(b + .5) - .5)), bar = 1. - step(.5, mod(floor(b + .5), 4.)), mine = (1. - smoothstep(${(LANE * .42).toFixed(2)}, ${(LANE * .5).toFixed(2)}, abs(vU.x - uShip))) * exp(-abs(d) * .045) * smoothstep(-8., 0., d);
      vec3 ink = mix(vec3(.45, .5, .62), vec3(1., .78, .42), uLit); vec3 c = vec3(.012, .013, .024) + ink * (lane * .1 + beat * (.1 + .32 * bar) * step(abs(vU.x), ${HALF.toFixed(2)}) ) + uLine * rail * (.6 + .5 * uKick) + mix(vec3(1., .12, .15), ink, uOk) * mine * .13; gl_FragColor = vec4(c, .9 * far * near); }`, 10, SOLID); road.onBeforeRender = r => r.clearDepth(); // the road always sits above the rooftops
    // Pads and blocks. aK: kind (0 gold, 1 red), state time, state (0 waiting, 1 caught, 2 missed)
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), ng = this.ng = new THREE.InstancedBufferGeometry(); ng.index = box.index; ng.setAttribute('position', box.attributes.position); ng.setAttribute('aN', box.attributes.normal); const inst = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k).setUsage(THREE.DynamicDrawUsage); ng.setAttribute(n, a); return a; }; this.aC = inst('aC', 4); this.aD = inst('aD', 2); this.aK = inst('aK', 3);
    add(ng, /* glsl */`in vec3 aN, aK; in vec4 aC; in vec2 aD; out vec3 vN, vQ; out vec2 vF; out float vR; void main() { float d = aC.w - uHere, age = aK.z > .5 ? uTime - aK.y : 0., hit = step(.5, aK.z) * step(aK.z, 1.5), miss = step(1.5, aK.z); vec3 s = aK.x > .5 ? vec3(2.1, 1.25, .8) : vec3(2.25, .3, 1.5); s.xz *= 1. + hit * .9 * (1. - exp(-age * 16.)); s.y *= mix(1., exp(-age * 14.) , hit);
      vec3 fwd = vec3(aD.x, 0., aD.y), side = vec3(-aD.y, 0., aD.x), vW = aC.xyz + side * position.x * s.x + fwd * position.z * s.z + vec3(0., position.y * s.y + .02, 0.); vN = aN; vQ = position; vR = aK.x; vF = vec2((1. - smoothstep(120., 170., d)) * mix(1., exp(-age * 9.), hit) * smoothstep(-9., -4., d), hit * exp(-age * 9.) - miss); ${OUT} }`, /* glsl */`in vec3 vN, vQ; in vec2 vF; in float vR; void main() { if (vF.x < .01) discard; vec3 c = mix(vec3(1., .62, .1), vec3(1., .07, .12), vR); if (vF.y < -.5) c = vec3(.16, .17, .22); vec2 q = abs(vN.y) > .5 ? abs(vQ.xz) : vec2(abs(vQ.x), abs(vQ.y - .5)); float e = smoothstep(.4, .43, max(q.x, q.y)); gl_FragColor = vec4((c * (vN.y > .5 ? .85 : .4) + mix(c, vec3(1.), .55) * e * .5) * (1. + .15 * uKick) + vec3(1., .9, .7) * max(vF.y, 0.) * 1.1, vF.x); }`, 12, SOLID);
    // One spark burst per catch
    const qg = new THREE.BufferGeometry(), dyn = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(MAXP * k), k).setUsage(THREE.DynamicDrawUsage); qg.setAttribute(n, a); return a; }; this.qP = dyn('position', 3); this.qV = dyn('aV', 3); this.qT = dyn('aT', 1); this.qC = dyn('aCol', 3); this.qT.array.fill(-99); this.qi = 0;
    add(qg, `in vec3 aV, aCol; in float aT; out vec4 vC; void main() { float a = uTime - aT, k = clamp(a / .34, 0., 1.); vec3 vW = position + aV * a - vec3(0., 16. * a * a, 0.); vC = vec4(aCol, (1. - k) * step(0., a) * step(a, .34)); ${OUT} gl_PointSize = vC.a > 0. ? clamp(150. / gl_Position.w, 2., 12.) * (1. - k * .5) : 0.; }`, `in vec4 vC; void main() { gl_FragColor = vec4(vC.rgb * vC.a * 1.6, 1.); }`, 14, { ...GLOW, depthTest: false }, THREE.Points);
    // Ship
    const s = [[0, .12, -1.7], [-1.15, .1, 1.1], [0, .62, .7], [0, .12, -1.7], [0, .62, .7], [1.15, .1, 1.1], [-1.15, .1, 1.1], [0, .1, .6], [0, .62, .7], [1.15, .1, 1.1], [0, .62, .7], [0, .1, .6]].flat(), hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
    this.ship = add(hg, 'out vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', 'in vec3 vP; void main() { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); float back = smoothstep(.45, .75, vP.z); vec3 c = mix(vec3(1., .2, .2), vec3(.92, .92, .95), uOk); gl_FragColor = vec4(c * (.3 + .65 * abs(n.y)) + vec3(1., .5, .15) * back * (.35 + .5 * uKick) * uOk + vec3(1., .1, .1) * uHurt, 1.); }', 13, SOLID);
  }
  // Lay the road along a route
  take(r) {
    this.route = r; this.len = r.len; this.marks = r.marks; this.uni.uLine.value.set(...r.col); const p = this.p = r.p.map(q => new V3(q[0], Y, q[1])); this.dir = p.map((_, i) => p[Math.min(N, i + 4)].clone().sub(p[Math.max(0, i - 4)]).normalize());
    p.forEach((c, i) => { const s = this.side(i); [-1, 1].forEach((u, k) => { const w = u * (HALF + .5); this.rP.setXYZ(i * 2 + k, c.x + s[0] * w, Y, c.z + s[1] * w); this.rU.setXY(i * 2 + k, w, i / N * this.len); }); }); this.rP.needsUpdate = this.rU.needsUpdate = true;
  }
  side(i) { const d = this.dir[i]; return [-d.z, d.x]; }
  point(d) { const f = clamp(d / this.len, 0, .99999) * this.N, i = f | 0, k = f - i; return [new V3().lerpVectors(this.p[i], this.p[i + 1], k), new V3().lerpVectors(this.dir[i], this.dir[i + 1], k).normalize()]; }
  world(d, x, y = 0) { const [c, f] = this.point(d); return c.set(c.x - f.z * x, c.y + y, c.z + f.x * x); }
  dist(t) { return 14 + (t + AHEAD) * this.speed; }
  // at: when the first kick of the hook sounds (audio clock). step: length of a sixteenth note.
  start({ at, step, theme }) {
    const { pads, reds } = pattern(theme); Object.assign(this, { at, step, end: 512 * step, clock: null, t: -99, on: true, score: 0, streak: 0, best: 0, hits: 0, crashes: 0, power: 0, level: 1, lane: 2, x: 0, place: '', litSum: 0, litTime: 0, shake: 0, beatNo: -99, lastCatch: -1, lean: 0, tilt: 0, g0: null }); this.speed = (this.len - 60) / (this.end + AHEAD + 1.5);
    this.things = [...pads.map(o => ({ ...o, red: 0 })), ...reds.map(o => ({ ...o, red: 1 }))].sort((a, b) => a.at - b.at || a.red - b.red); this.count = pads.length; this.reds = reds.length; this.next = 0;
    this.things.forEach((o, i) => { o.t = o.at * step; o.i = i; const d = this.dist(o.t), c = this.world(d, laneX(o.lane)), [, f] = this.point(d); this.aC.setXYZW(i, c.x, c.y, c.z, d); this.aD.setXY(i, f.x, f.z); this.aK.setXYZ(i, o.red, 0, 0); }); this.ng.instanceCount = this.things.length; for (const a of [this.aC, this.aD, this.aK]) a.needsUpdate = true; this.qT.array.fill(-99); this.qT.needsUpdate = true;
    this.uni.uBeat.value = this.speed * step * 4; this.uni.uOff.value = this.dist(0); this.uni.uOk.value = 1; this.group.visible = true;
  }
  // Touch: the ship moves with the finger, one lane for every small slide, and leans towards the next lane on the way.
  grab(x) { this.g0 = x; this.l0 = this.lane; }
  drag(x, w) {
    if (this.g0 === null) this.grab(x); const step = clamp(w * .12, 36, 60); let k = this.l0 + (x - this.g0) / step; if (k < 0 || k > 4) { k = clamp(k, 0, 4); this.g0 = x - (k - this.l0) * step; } // at the edge, turning back responds at once
    if (Math.abs(k - this.lane) > .55) this.lane = Math.round(k); this.lean = (k - this.lane) * LANE * .6;
  }
  release() { this.g0 = null; this.lean = 0; }
  steer(dir) { this.lane = clamp(this.lane + dir, 0, 4); }
  // The ship goes to the lane under the pointer: nx is -1..1 across the screen.
  point2lane(nx, cam) { const x = nx * Math.tan(cam.fov * Math.PI / 360) * 11 * cam.aspect / LANE + 2; if (Math.abs(x - this.lane) > .58) this.lane = clamp(Math.round(x), 0, 4); }
  burst(col, n, at) { const [, f] = this.point(this.dist(this.t)); for (let k = 0; k < n; k++) { const i = this.qi = (this.qi + 1) % MAXP, a = (k + Math.random()) / n * Math.PI, r = 6 + Math.random() * 5, sx = Math.cos(a) * r, v = this.speed * .8; this.qP.setXYZ(i, at.x, at.y + .4, at.z); this.qV.setXYZ(i, -f.z * sx + f.x * v, Math.sin(a) * r * .8, f.x * sx + f.z * v); this.qT.setX(i, U.uTime.value); this.qC.setXYZ(i, ...col); } for (const a of [this.qP, this.qV, this.qT, this.qC]) a.needsUpdate = true; }
  // now: audio clock at the moment this frame reaches the screen. Returns what happened.
  tick(dt, now, cam) {
    const out = { hit: 0, miss: 0, crash: 0, level: 0, beat: null }, raw = now - this.at; this.clock = this.clock === null || Math.abs(raw - this.clock) > .08 ? raw : this.clock + dt + (raw - this.clock - dt) * .1; const t = this.t = this.clock, was = this.level;
    if (this.auto) { const n = this.things.find(o => !o.red && !o.state && o.t > t - .01); if (n && n.t - t < .3) this.lane = n.lane; }
    const px = this.x, tx = laneX(this.lane); this.x += (tx - this.x) * (1 - Math.exp(-dt * 34)); if (Math.abs(tx - this.x) < .01) this.x = tx; const d = this.dist(t), here = this.world(d, this.x);
    while (this.next < this.things.length && this.things[this.next].t <= t) { const o = this.things[this.next++], lx = laneX(o.lane), near = Math.min(Math.abs(lx - this.x), Math.abs(lx - px), Math.abs(lx - tx)); // the chosen lane counts at once, even while the ship is still sliding into it
      if (o.red) { if (this.lastCatch !== o.at && Math.abs(lx - tx) < .1 && Math.abs(lx - this.x) < LANE * .6) { o.state = 1; this.crashes++; this.streak = 0; this.power -= 7; out.crash = 1; this.shake = 1; this.uni.uHurt.value = 1; this.burst([1, .1, .15], 14, here); this.mark(o, 1); } }
      else if (near < LANE * .5) { o.state = 1; this.lastCatch = o.at; this.hits++; this.streak++; this.best = Math.max(this.best, this.streak); this.score += 100 * this.level; this.power += .8; out.hit++; this.burst([1, .68, .2], 9, this.world(d, lx)); this.mark(o, 1); }
      else { o.state = 2; this.streak = 0; this.power -= 4; out.miss = 1; this.mark(o, 2); } }
    this.power = clamp(this.power, 0, 63.9); this.level = 1 + (this.power / 16 | 0); out.level = this.level - was; if (out.level > 0) { const h = U.uHit.value[0]; h.set(here.x, here.z, U.uTime.value, .8); }
    const beat = t / (this.step * 4), bn = Math.floor(beat); if (bn !== this.beatNo) { this.beatNo = bn; out.beat = bn; } U.uKick.value = t < -this.step * 32 ? 0 : Math.exp(-(beat - bn) * 3.2); // every pulse on screen comes from this one clock
    const u = this.uni, e = k => 1 - Math.exp(-dt * k); if (out.miss || out.crash) u.uOk.value = 0; else if (out.hit) u.uOk.value = 1; u.uHurt.value *= Math.exp(-dt * 7); u.uHere.value = d; u.uShip.value = this.x; U.uLit.value += (clamp(.05 + this.power / 58, 0, 1) - U.uLit.value) * e(4); if (t > 0) { this.litSum += U.uLit.value * dt; this.litTime += dt; }
    const pt = this.tilt; this.tilt += (this.lean - this.tilt) * e(40); const sx = this.x + this.tilt; this.ship.position.copy(this.world(d, sx)).y += .15; const back = this.world(d - 4, sx); this.ship.up.set(0, 1, 0); this.ship.lookAt(back.setY(this.ship.position.y)); this.ship.rotateZ(clamp((px + pt - sx) * .28, -.5, .5));
    // Camera: fixed to the road. It only moves when you crash.
    this.shake *= Math.exp(-dt * 9); const j = this.calm ? 0 : this.shake * .28 * Math.sin(t * 70); cam.up.set(0, 1, 0); cam.position.copy(this.world(d - 9.5, j, 6)); cam.lookAt(this.world(d + 13, 0, 0)); const fov = cam.aspect < 1 ? 84 : 62; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    let place = this.marks[0]?.[1] ?? ''; for (const [at, n] of this.marks) if (d > at - 12) place = n; this.place = place; return out;
  }
  mark(o, s) { this.aK.setXYZ(o.i, o.red, U.uTime.value, s); this.aK.needsUpdate = true; }
  stop(cam) { this.on = false; this.group.visible = false; U.uLit.value = 1; for (const h of U.uHit.value) h.w = 0; cam.fov = 62; cam.updateProjectionMatrix(); }
}
