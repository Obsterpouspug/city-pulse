// The metro as an X-ray under the city: official line colours, trains moving along their real curves.
import * as THREE from 'three';
import { U, mat, GLOW, whole } from './city.js';
const MAX = 900;
export class Metro {
  constructor(scene, map) {
    this.st = map.st; this.lines = map.lines; this.col = map.lines.map(l => new THREE.Color('#' + l[1])).map(c => { const m = Math.max(c.r, c.g, c.b, .01); return [c.r / m, c.g / m, c.b / m]; }); this.trains = []; this.fired = new Map(); this.seg = new Map(); this.running = 0; this.on = map.lines.map(() => 0);
    const pos = [], col = [], ix = [], al = [];
    for (const [l, a, b, ...f] of map.segs) {
      const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i] / 10, f[i + 1] / 10]); const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      if (a >= 0 && b >= 0 && a !== b) this.seg.set(a + '-' + b, { p, len });
      const base = pos.length / 3; p.forEach((q, i) => { const u = p[Math.max(0, i - 1)], v = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nx = -(v[1] - u[1]) / d, nz = (v[0] - u[0]) / d; for (const s of [-1, 1]) { pos.push(q[0] + nx * s * .8, .4, q[1] + nz * s * .8); col.push(...this.col[l]); al.push(s); } if (i) { const k = base + i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
    }
    const g = whole(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(al, 1)); g.setIndex(ix);
    const over = { ...GLOW, depthTest: false }; // seen through the buildings
    const net = new THREE.Mesh(g, mat(`in vec3 aCol; in float aS; out vec3 vC, vW; out float vS; void main() { vC = aCol; vS = aS; vW = warp(position); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`, `in vec3 vC, vW; in float vS; void main() { float d = length(vW - cameraPosition); gl_FragColor = vec4(vC * (1. - vS * vS * .6) * (.2 + .1 * uKick) * exp(-d * d * 1.2e-6) * smoothstep(10., 60., d), 1.); }`, { opts: over }));
    const box = new THREE.BoxGeometry(1, 1, 1), tg = whole(new THREE.InstancedBufferGeometry()); tg.index = box.index; tg.setAttribute('position', box.attributes.position);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.aC = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); tg.setAttribute('aP', this.aP); tg.setAttribute('aC', this.aC); tg.instanceCount = 0; this.tg = tg;
    const cars = new THREE.Mesh(tg, mat(/* glsl */`in vec4 aP, aC; out vec4 vC; out vec3 vQ, vW; void main() { vC = aC; vQ = position; vec3 b = warp(vec3(aP.x, .8, aP.y)); float s = 1. + aC.w * 1.2; vec2 d = aP.zw, q = d * position.z * 9. * s + vec2(-d.y, d.x) * position.x * 1.7 * s; vW = b + vec3(q.x, position.y * 1.5 * s, q.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`, /* glsl */`in vec4 vC; in vec3 vQ, vW; void main() { float near = smoothstep(25., 70., length(vW - cameraPosition)); float car = smoothstep(.08, .12, abs(fract((vQ.z + .5) * 5.) - .5)); gl_FragColor = vec4(mix(vC.rgb, vec3(1.), .3 + .5 * vC.w) * (.45 + 1.8 * vC.w) * near * mix(1., .4, car * step(.4, abs(vQ.y))), 1.); }`, { opts: over }));
    net.renderOrder = 2; cars.renderOrder = 3; net.frustumCulled = cars.frustumCulled = false; scene.add(net, cars);
  }
  update(data, serverNow) { this.off = serverNow - Date.now(); const flash = new Map(this.trains.map(t => [t.id, t.flash])); this.trains = data.trains.map(t => ({ ...t, flash: flash.get(t.id) || 0 })); }
  along(a, b, k) { let s = this.seg.get(a + '-' + b), rev = false; if (!s && (s = this.seg.get(b + '-' + a))) rev = true; if (!s) { const A = this.st[a], B = this.st[b], dx = B[1] - A[1], dz = B[2] - A[2], d = Math.hypot(dx, dz) || 1; return [(A[1] + dx * k) / 10, (A[2] + dz * k) / 10, dx / d, dz / d]; }
    const L = s.len.at(-1), x = (rev ? 1 - k : k) * L; let i = 1; while (i < s.len.length - 1 && s.len[i] < x) i++; const u = s.p[i - 1], v = s.p[i], w = s.len[i] - s.len[i - 1] || 1, f = Math.min(1, Math.max(0, (x - s.len[i - 1]) / w)); return [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, (v[0] - u[0]) / w, (v[1] - u[1]) / w]; }
  tick(dt, onArrive) {
    const now = Date.now() + (this.off || 0); let n = 0; this.on.fill(0);
    for (const t of this.trains) { if (n >= MAX) break;
      const c = t.c; let k = 0; while (k < c.length - 1 && c[k + 1][1] <= now) k++; // last station reached
      if (now < c[0][1] - 5000 || (k === c.length - 1 && now > c[k][2] + 60000)) continue;
      if (now >= c[k][1] && now - c[k][1] < 4000) { const f = t.id + '|' + c[k][0]; if (!this.fired.has(f)) { this.fired.set(f, now); t.flash = 1; onArrive(t.l, this.st[c[k][0]]); } }
      let p; if (k < c.length - 1 && now > c[k][2]) { const x = Math.min(1, (now - c[k][2]) / Math.max(1000, c[k + 1][1] - c[k][2])); p = this.along(c[k][0], c[k + 1][0], x * x * (3 - 2 * x)); } else p = c[k + 1] ? this.along(c[k][0], c[k + 1][0], 0) : [this.st[c[k][0]][1] / 10, this.st[c[k][0]][2] / 10, 1, 0];
      t.flash *= Math.exp(-dt * 1.8); this.aP.setXYZW(n, ...p); this.aC.setXYZW(n, ...this.col[t.l], t.flash); this.on[t.l]++; n++;
    }
    this.tg.instanceCount = this.running = n; this.aP.needsUpdate = this.aC.needsUpdate = true; if (this.fired.size > 3000) for (const [f, at] of this.fired) if (now - at > 600000) this.fired.delete(f);
  }
}
