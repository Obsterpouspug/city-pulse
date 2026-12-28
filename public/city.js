// The city, blacklight style. 1 scene unit = 10 m; heights are exaggerated so low-rise Paris reads from the air.
import * as THREE from 'three';
export const LAT = 48.8589, LON = 2.3469, TALL = 1.8;
const MX = 111320 * Math.cos(LAT * Math.PI / 180), MY = 110574, V3 = THREE.Vector3;
export const toXZ = (lat, lon) => [(lon - LON) * MX / 10, -(lat - LAT) * MY / 10];
const EIFFEL = toXZ(48.85837, 2.29448);

// Shared by every shader, so one change moves the whole world.
export const U = {
  uTime: { value: 0 }, uKick: { value: 0 }, uWave: { value: 9 }, uBass: { value: 0 }, uAcid: { value: 0 }, uLead: { value: 0 }, uFold: { value: 0 }, uTrip: { value: 1 },
  uTraffic: { value: .5 }, uHaze: { value: .5 }, uDay: { value: 0 }, uFlow: { value: 0 }, uFocus: { value: new THREE.Vector2() }, uLit: { value: 1 }, uNear: { value: 0 }, uHit: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, -99, 0)) }, uHeat: { value: .4 },
  uC: { value: [new V3(1, .05, .55), new V3(.35, .05, 1), new V3(0, .75, 1), new V3(.1, 1, .55)] }, uSeg: { value: 6 }, uMan: { value: new THREE.Vector4(.09, .35, 1.5, 0) }, uSky: { value: new THREE.Vector4(.8, .5, 1, 0) },
};
export const COMMON = /* glsl */`
  uniform float uTime, uKick, uWave, uBass, uAcid, uLead, uFold, uTrip, uTraffic, uHaze, uDay, uFlow, uSeg, uHeat; uniform float uLit, uNear; uniform vec4 uHit[5]; uniform vec2 uFocus; uniform vec3 uC[4]; uniform vec4 uMan, uSky;
  vec3 pal(float t) { t = fract(t) * 4.; int i = int(t); return mix(uC[i], uC[(i + 1) % 4], smoothstep(.15, .85, fract(t))); }
  float ring(vec2 p) { float d = length(p - uFocus) - uWave * 430.; return exp(-d * d * .002) * exp(-uWave * 1.5); } // kick wave
  float puls(vec2 p) { float s = 0.; for (int i = 0; i < 5; i++) { float a = uTime - uHit[i].z; if (uHit[i].w <= 0. || a > 2.5) continue; float d = length(p - uHit[i].xy), f = d - a * 170.; s += uHit[i].w * (exp(-f * f * .006) * 1.3 * exp(-a * 1.6) + .7 * step(f, 0.) * exp(-a * 2.4 - d * .008)); } return s; } // light from the player's catches
  vec3 lamp(vec3 c, vec2 p) { float w = puls(p); return mix(dot(c, vec3(.3, .5, .2)) * vec3(.3, .36, .55), c, clamp(uLit + w, 0., 1.)) + pal(length(p - uFocus) * .004 + uTime * .05) * min(w, 1.2) * .13; }
  vec3 warp(vec3 p) {
    float d = length(p.xz); p.y *= 1. + ring(p.xz) * .8 * uTrip;
    p.y += (sin(d * .018 - uTime * .9) * 3.2 + sin(p.x * .021 + uTime * .5) * cos(p.z * .017 - uTime * .4) * 3.) * uTrip * smoothstep(20., 260., d) + uFold * pow(d / 640., 2.4) * 330.;
    float a = uFold * d * .0011; p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz; return p;
  }
  vec2 fold(vec2 p, float n) { float a = atan(p.y, p.x), k = 6.28318 / n; a = abs(mod(a, k) - k * .5); return length(p) * vec2(cos(a), sin(a)); }
  // Anti-aliased line on every whole number of f; fades to its average when too fine to draw.
  float iso(float f, float w) { float d = abs(fract(f - .5) - .5), fw = fwidth(f) + 1e-5; return mix(1. - smoothstep(w, w + fw * 1.4, d), w * 2., smoothstep(.25, .7, fw)); }
  // The rooftop mandala. x: band field, y: petal field.
  vec2 mandala(vec2 p) { vec2 q = fold(p, uSeg); float r = length(p); float petal = q.x * uMan.y + abs(q.y) * uMan.z; float f = mix(r, petal, .5 + .5 * sin(r * .012 - uTime * .13)) * uMan.x; f += .35 * sin(q.x * .09 + uTime * .4) + .35 * sin(q.y * .13 - uTime * .3); return vec2(f - uTime * .35, (q.x - q.y) * uMan.x * 1.3 + uTime * .12); }
  float fogK(float dist) { return exp(-dist * dist * mix(mix(1.6e-6, 4e-6, uHaze), 2.6e-5, uNear)); }
`;
// The same terrain bend in JS, so the camera rides over it instead of sinking underneath.
export function warp(p) {
  const t = U.uTime.value, k = U.uTrip.value, F = U.uFold.value, d = Math.hypot(p.x, p.z), s = Math.min(1, Math.max(0, (d - 20) / 240)), sm = s * s * (3 - 2 * s);
  p.y += (Math.sin(d * .018 - t * .9) * 3.2 + Math.sin(p.x * .021 + t * .5) * Math.cos(p.z * .017 - t * .4) * 3) * k * sm + F * (d / 640) ** 2.4 * 330;
  const a = F * d * .0011, c = Math.cos(a), q = Math.sin(a), x = p.x; p.x = c * x + q * p.z; p.z = -q * x + c * p.z; return p;
}
export const mat = (vert, frag, extra = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...extra.uniforms }, vertexShader: COMMON.replace(/float iso[\s\S]*?\n {2}\/\/ The roof[\s\S]*?\n.*\n/, '') + vert, fragmentShader: COMMON + frag, side: THREE.DoubleSide, ...extra.opts });
export const GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
export const whole = g => { g.boundingSphere = new THREE.Sphere(new V3(), 1e5); return g; };
const PROJ = 'gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);';

// The city ships gzipped; the browser unpacks it while it downloads.
async function unpack(url, tell) {
  const r = await fetch(url); if (!r.ok) throw Error('Could not load ' + url); const all = +r.headers.get('content-length') || 11.3e6; let got = 0;
  const count = new TransformStream({ transform(c, q) { got += c.length; tell?.(Math.min(1, got / all)); q.enqueue(c); } }); return new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadCity(scene, tell) {
  const [bin, roads] = await Promise.all([unpack('data/city.bin.gz', tell), fetch('data/roads.json').then(r => { if (!r.ok) throw Error('Could not load the roads'); return r.json(); })]);
  const [nc, nv, ni, nw, nwi] = new Uint32Array(bin, 0, 5); let o = 20; const pad = n => n + (4 - n % 4) % 4;
  const ci = new Int32Array(bin, o, nc * 5); o += nc * 20; const v = new Int16Array(bin, o, nv); o += pad(nv * 2); const ix = new Uint32Array(bin, o, ni); o += ni * 4; const w = new Int16Array(bin, o, nw); o += pad(nw * 2); const wx = new Uint32Array(bin, o, nwi);

  const inter = new THREE.InterleavedBuffer(v, 4), aP = new THREE.InterleavedBufferAttribute(inter, 3, 0), aS = new THREE.InterleavedBufferAttribute(inter, 1, 3);
  const bv = /* glsl */`in float aSeed; out vec3 vP, vW; flat out float vSeed; void main() { vSeed = aSeed / 32767.; vP = vec3(position.x / 30., position.z * .01 * ${TALL.toFixed(1)}, position.y / 30.); vW = warp(vP); ${PROJ} }`;
  const face = mat(bv, /* glsl */`
    in vec3 vP, vW; flat in float vSeed;
    void main() {
      vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); float dist = length(vW - cameraPosition), wave = ring(vP.xz); vec3 col;
      if (abs(n.y) > .7) { // roofs: one mandala across the whole city
        vec2 m = mandala(vP.xz - uFocus); float id = floor(m.x), ln = iso(m.x, .05), p2 = iso(m.y, .03), fw = fwidth(m.x), band = mix(smoothstep(-fw, fw, abs(fract(m.x) - .5) - .25), .5, smoothstep(.3, .8, fw));
        vec3 c = pal(id * .045 + vSeed * .05 + uTime * .02); col = c * band * (.04 + .2 * uHeat * uHeat + .26 * uBass * uHeat) + pal(id * .045 + .3) * (ln * (.35 + .75 * uHeat) + p2 * .16) + mix(vec3(.034, .038, .06), c * .05, .35) * (.75 + .5 * vSeed); // slate roofs under the light
      } else { // walls: black with lit windows and an uplight from the street
        float f = vP.y * 1.85, u = dot(vP.xz, vec2(n.z, -n.x)) * 2.2, fw = max(fwidth(f), fwidth(u)), k = 1. - smoothstep(.3, .9, fw), h = fract(sin(floor(f) * 12.98 + floor(u) * 78.2 + vSeed * 437.) * 43758.5);
        vec2 q = abs(fract(vec2(u, f)) - .5); float win = (1. - smoothstep(.24, .24 + fw, q.x)) * (1. - smoothstep(.3, .3 + fw, q.y)), on = step(.62 - .25 * uTraffic, h);
        vec3 c = pal(vSeed * .18 + length(vP.xz - uFocus) * .0022 - uTime * .04); float key = max(0., n.x * .8 + n.z * .45), low = 1. - exp(-vP.y * .55); col = (c * .035 + vec3(.05, .055, .085) * key) * low + c * .13 * exp(-vP.y * 1.1) + mix(pal(h * .5 + uTime * .03), vec3(1., .75, .4), .25) * mix(.16, win * on, k) * (.5 + .9 * uBass * step(.8, h)) * (.55 + .45 * abs(n.x));
      }
      col += pal(.5 + uTime * .05) * wave * .3 * uTrip; col = lamp(col, vP.xz); float g = fogK(dist); gl_FragColor = vec4(col * g + mix(vec3(.03, .02, .07), pal(.62 + uTime * .02), .3 * uLit) * .16 * (1. - g), 1.); // haze gives distance
    }`, { opts: { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 } });
  const edge = mat(bv, /* glsl */`in vec3 vP, vW; flat in float vSeed; void main() { float d = length(vW - cameraPosition), h = clamp(vP.y / 4., 0., 1.); vec3 c = pal(vSeed * .18 + length(vP.xz - uFocus) * .0022 - uTime * .04 + .12);
    gl_FragColor = vec4(lamp(c, vP.xz) * h * h * (.25 + .75 * uLit + .7 * min(puls(vP.xz), 1.2)) * (.6 + .7 * uKick * uTrip + 1.1 * ring(vP.xz)) * (1. - smoothstep(60., 210., d)), 1.); }`, { opts: GLOW });
  const cells = []; let nl = 0; const lines = new Uint32Array(ni); // roof outlines and corners, derived from the wall triangles
  for (let c = 0; c < nc; c++) {
    const [cx, cz, s, n, mh] = ci.subarray(c * 5, c * 5 + 5), ls = nl; for (let i = s; i < s + n; i += 3) { const a = ix[i], b = ix[i + 1]; if (!(a & 1) && !(b & 1)) { lines[nl++] = a + 1; lines[nl++] = b + 1; lines[nl++] = a; lines[nl++] = a + 1; } }
    const mk = (src, from, cnt, m, T) => { const g = whole(new THREE.BufferGeometry()); g.setAttribute('position', aP); g.setAttribute('aSeed', aS); g.setIndex(new THREE.BufferAttribute(src.subarray(from, from + cnt), 1)); const x = new T(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; scene.add(x); return x; };
    cells.push({ c: new V3(cx / 10, mh * .1, cz / 10), n, f: mk(ix, s, n, face, THREE.Mesh), ln: nl - ls, e: mk(lines, ls, nl - ls, edge, THREE.LineSegments) });
  }

  const wp = new Float32Array(nw / 2 * 3); for (let i = 0; i < nw / 2; i++) { wp[i * 3] = w[i * 2] / 10; wp[i * 3 + 1] = -.25; wp[i * 3 + 2] = w[i * 2 + 1] / 10; }
  const wg = whole(new THREE.BufferGeometry()); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setIndex(new THREE.BufferAttribute(wx, 1));
  scene.add(new THREE.Mesh(wg, mat(`out vec3 vP, vW; void main() { vP = position; vW = warp(position); ${PROJ} }`, /* glsl */`
    in vec3 vP, vW; void main() { vec2 p = vP.xz * .09; float t = uTime * .35; for (int i = 0; i < 4; i++) p += vec2(sin(p.y * 1.7 + t), cos(p.x * 1.5 - t * .8)) * .55; // liquid marbling
      float f = (p.x + p.y) * 1.2 + sin(p.x * 2.) * .6; vec3 c = pal(floor(f) * .21 + uTime * .04) * (.05 + .2 * smoothstep(.2, .9, fract(f)) + .25 * uAcid * fract(f)) + pal(f * .2 + .45) * iso(f, .06) * .95; gl_FragColor = vec4(lamp(c, vP.xz) * fogK(length(vW - cameraPosition)), 1.); }`)));

  // Streets: a thin bright line with pulses of traffic running both ways.
  const rp = [], ra = [], ri = []; for (const r of roads) { const n = (r.length - 1) / 2, base = rp.length / 3, rnd = Math.random(); let len = 0;
    for (let i = 0; i < n; i++) { const x = r[1 + i * 2] / 10, z = r[2 + i * 2] / 10, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = r[1 + b * 2] - r[1 + a * 2], dz = r[2 + b * 2] - r[2 + a * 2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i) len += Math.hypot(x - r[i * 2 - 1] / 10, z - r[i * 2] / 10); const h = .4 + r[0] * .3; rp.push(x - dz * h, .12, z + dx * h, x + dz * h, .12, z - dx * h); ra.push(len, -1, r[0], rnd, len, 1, r[0], rnd); if (i) { const k = base + i * 2; ri.push(k - 2, k - 1, k, k - 1, k + 1, k); } } }
  const rg = whole(new THREE.BufferGeometry()); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('aR', new THREE.Float32BufferAttribute(ra, 4)); rg.setIndex(ri);
  scene.add(new THREE.Mesh(rg, mat(`in vec4 aR; out vec4 vR; out vec3 vW, vP; void main() { vR = aR; vP = position; vW = warp(position); ${PROJ} }`, /* glsl */`
    in vec4 vR; in vec3 vW, vP; void main() { float dir = vR.y > 0. ? 1. : -1., s = vR.x * .06 + vR.w * 9. - dir * uFlow * (.7 + .2 * vR.z), k = pow(fract(s * dir), 9.) * step(vR.w * .5, .15 + uTraffic), lane = 1. - smoothstep(.12, .3, abs(abs(vR.y) - .5)), rim = smoothstep(.82, .95, abs(vR.y));
      vec3 c = (dir > 0. ? vec3(1., .12, .05) : vec3(1., .8, .45)) * k * lane * 3. + pal(vR.w * .3 + uTime * .03) * (rim * (.35 + .5 * uKick) + .05) + pal(.2) * ring(vP.xz); gl_FragColor = vec4(lamp(c, vP.xz) * (.4 + .6 * uLit) * fogK(length(vW - cameraPosition)) * (.35 + .16 * vR.z), 1.); }`, { opts: GLOW })));

  scene.add(eiffel(), sky(), creature());
  // Skip cells outside the view; thin out small buildings with distance.
  const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), sp = new THREE.Sphere(new V3(), 1), stats = { drawn: 0 };
  // A few fixed detail steps, so buildings do not flicker in and out one by one.
  const STEPS = [1, .65, .4, .22, .12], step = k => STEPS.reduce((a, b) => Math.abs(b - k) < Math.abs(a - k) ? b : a), range = (c, k, ek) => { c.f.geometry.setDrawRange(0, Math.floor(c.n * k / 3) * 3); c.e.geometry.setDrawRange(0, Math.floor(c.ln * ek / 4) * 4); };
  return { stats, cull(cam, lod, close) { cam.updateMatrixWorld(); fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); stats.drawn = 0;
    for (const c of cells) { sp.center.copy(c.c); warp(sp.center); sp.radius = 74 + 45 * U.uFold.value; const d = sp.center.distanceTo(cam.position), vis = fr.intersectsSphere(sp) && !(close && d > 360); c.f.visible = vis; c.e.visible = vis && d < (close ? 150 : 270); if (!vis) continue; const k = close ? step((1.15 - d / 230) * (.6 + .4 * lod)) : step((1.25 - d / 620) * lod); range(c, k, Math.min(k, step(1.35 - d / 300))); stats.drawn += c.n * k / 3; } } };
}

function eiffel() {
  const H = 33 * TALL, p = [], half = h => 6.25 * (1 - h) ** 2.3 + .18 * (1 - h) + .06, seg = (a, b) => p.push(...a, ...b), N = 34;
  for (let i = 0; i < N; i++) { const h0 = i / N, h1 = (i + 1) / N, w0 = half(h0), w1 = half(h1), t0 = w0 * (h0 < .36 ? .42 - h0 * .1 : 2), t1 = w1 * (h1 < .36 ? .42 - h1 * .1 : 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const c = (w, t, y) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => [sx * (w - a * Math.min(t, w)), y * H, sz * (w - b * Math.min(t, w))]), A = c(w0, t0, h0), B = c(w1, t1, h1);
      for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; seg(A[k], B[k]); seg(A[k], B[m]); seg(A[m], B[k]); if (i % 2) seg(B[k], B[m]); } } }
  for (const h of [.175, .35, .84]) for (let j = 0; j < 4; j++) { const w = half(h) * 1.15 + .1, q = [[-w, -w], [w, -w], [w, w], [-w, w]], a = q[j], b = q[(j + 1) % 4]; for (let y = 0; y < 4; y++) seg([a[0], h * H + y * .22, a[1]], [b[0], h * H + y * .22, b[1]]); }
  const [x, z] = EIFFEL, c = Math.SQRT1_2; for (let i = 0; i < p.length; i += 3) { const a = p[i], b = p[i + 2]; p[i] = (a - b) * c + x; p[i + 2] = (a + b) * c + z; }
  const g = whole(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.LineSegments(g, mat(/* glsl */`out float vH, vFar; out vec3 vP; void main() { vH = position.y / ${H.toFixed(1)}; vP = position; vec3 q = position; vec2 c = vec2(${x.toFixed(2)}, ${z.toFixed(2)}); float a = sin(uTime * .4 + vH * 3.) * vH * .5 * uTrip; q.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * (q.xz - c) + c; vec3 b = warp(vec3(c.x, 0., c.y)); q = b + vec3(q.x - c.x, q.y, q.z - c.y); vFar = min(1., 90. / length(q - cameraPosition)); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    /* glsl */`in float vH, vFar; in vec3 vP; void main() { float s = step(.988, fract(sin(dot(floor(vP * 3.), vec3(12.9, 78.2, 37.7)) + floor(uTime * 6.)) * 43758.5)), run = pow(fract(vH * 2. - uTime * .5), 6.); vec3 c = mix(vec3(1., .5, .1), pal(vH - uTime * .15), .5 * uTrip); gl_FragColor = vec4((c * (.3 + .35 * uKick * (1. - vH) + run * .9 * uTrip) + s * .9) * vFar * vFar * (1. - .5 * vH), 1.); }`, { opts: GLOW }));
}

function sky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 32), mat(`out vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww; }`, /* glsl */`
    in vec3 vD; void main() { vec3 d = normalize(vD); if (d.y < -.08) { gl_FragColor = vec4(mix(vec3(.03, .02, .07), pal(.62 + uTime * .02), .3 * uLit) * .16, 1.); return; }
      vec2 p = d.xz / (.3 + max(d.y, 0.)) * (1.05 + .1 * sin(uTime * .07)); float ca = cos(uTime * .02), sa = sin(uTime * .02); p = fold(mat2(ca, -sa, sa, ca) * p, uSeg); float r0 = length(p); // inversion fractal, drawn as crisp contours
      vec2 c = uSky.xy + .07 * vec2(sin(uTime * .11), cos(uTime * .09)); float tr = 9., s = 1.; for (int i = 0; i < 6; i++) { p = abs(p); float k = 1.25 / clamp(dot(p, p), .12, 1.6); p = p * k - c; s *= k; tr = min(tr, abs(p.x) + .25 * abs(p.y)); }
      float f = log(s) * .9 + tr * 2.2 - uTime * .18, ln = iso(f, .045), fw = fwidth(f), glow = exp(-tr * 9.) * (1. - smoothstep(.4, 1.6, fw)); vec3 col = pal(floor(f) * .17 + r0 * .06) * (.05 + .1 * uHeat) * smoothstep(1.2, .3, fw) + pal(f * .15 + .35) * (ln * (.4 + .5 * uAcid) + glow * (.5 + .9 * uLead)) * uSky.z;
      col = mix(dot(col, vec3(.33)) * vec3(.3, .36, .55), col, uLit) * (.35 + .65 * uLit); float hor = smoothstep(-.01, .32, d.y); gl_FragColor = vec4(col * hor * mix(.62, .4, uHaze) + pal(.62 + uTime * .02) * exp(-abs(d.y) * 20.) * (.07 + .04 * uDay + .06 * uKick) * (.15 + .85 * uLit), 1.); }`, { opts: { depthWrite: false, depthFunc: THREE.LessEqualDepth } }));
  m.frustumCulled = false; m.renderOrder = -1; return m;
}

// A living mandala over the centre of the city. The lead melody makes it bloom.
function creature() {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(1, 180, 120), mat(/* glsl */`out vec3 vN, vW; out float vD; void main() { vec3 n = normalize(position); float a = atan(n.z, n.x), l = asin(clamp(n.y, -1., 1.)), t = uTime * .6; float d = sin(a * uSeg + t) * cos(l * 5. - t * 1.3) * .22 + sin(l * 9. + a * uSeg * .5 - t * 2.) * .09 + abs(sin(a * uSeg * .5 - t * .5)) * cos(l) * .35 * (.4 + uLead); vD = d; vN = n;
      vW = vec3(0., 118., 0.) + n * (17. * (1. + d) * (1. + .1 * uKick)) * vec3(1., .8, 1.); ${PROJ} }`, /* glsl */`in vec3 vN, vW; in float vD; void main() { vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), e = normalize(cameraPosition - vW); float fr = pow(1. - abs(dot(n, e)), 2.5), f = vD * 13. + vN.y * 3. - uTime * .7; vec3 c = pal(floor(f) * .19) * (.06 + .22 * smoothstep(.3, .9, fract(f))) + pal(f * .1 + .4) * iso(f, .07) * (.9 + uLead) + pal(.1 + uTime * .05) * fr * .9; gl_FragColor = vec4(c, 1.); }`));
  const p = []; for (let k = 0; k < 9; k++) for (let i = 0; i < 144; i++) for (const j of [i, i + 1]) p.push(j / 144, k, 0); const lg = whole(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const halo = new THREE.LineSegments(lg, mat(/* glsl */`out float vK; void main() { float a = position.x * 6.28318, k = position.y, r = (27. + k * 4.2) * (1. + .16 * cos(a * uSeg * (mod(k, 3.) + 1.) + uTime * (.6 + k * .1)) * (1. + uLead)) * (1. + .07 * uKick); vec3 q = vec3(cos(a) * r, sin(a * 3. + uTime + k) * 1.5, sin(a) * r); float t = uTime * .13 * (mod(k, 2.) * 2. - 1.) + k * .5; q.yz = mat2(cos(t), -sin(t), sin(t), cos(t)) * q.yz; vK = k; vec3 vW = q + vec3(0., 118., 0.); ${PROJ} }`, `in float vK; void main() { gl_FragColor = vec4(pal(vK * .11 + uTime * .05) * (.45 + .8 * uLead), 1.); }`, { opts: GLOW }));
  body.frustumCulled = false; g.add(body, halo); return g;
}

// Neon gates over the Seine to fly through; light races along them on every kick.
export function gates(scene, curve, n = 46) {
  const p = [], id = [], S = 96; for (let i = 0; i < S; i++) for (const [a, b] of [[i, 0], [i, 1], [i + 1, 0], [i + 1, 0], [i, 1], [i + 1, 1]]) p.push(a / S, b, 0);
  const g = whole(new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const c = [], t = [], v = new V3(); for (let i = 0; i < n; i++) { const k = .02 + i / n * .96; curve.getPointAt(k, v); c.push(v.x, 15, v.z); curve.getTangentAt(k, v); t.push(v.x, v.z); id.push(i); }
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(c), 3)); g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(t), 2)); g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(id), 1)); g.instanceCount = n;
  scene.add(new THREE.Mesh(g, mat(/* glsl */`in vec3 aC; in vec2 aT; in float aI; out float vB, vI, vA; out vec3 vW; void main() { float a = position.x * 6.28318, k = 6.28318 / uSeg, tw = uTime * .25 * (mod(aI, 2.) * 2. - 1.) + aI * .12, poly = cos(k * .5) / cos(mod(a, k) - k * .5), r = mix(1., poly, .75) * (12.5 + 1.6 * sin(aI * .7 - uTime * 1.6) + 1.4 * uKick) + (position.y - .5) * 1.1 + .9 * sin(a * uSeg * 2. + uTime * 2.) * uLead;
      vec2 q = vec2(cos(a + tw), sin(a + tw)) * r; vec3 side = vec3(-aT.y, 0., aT.x); vW = warp(aC) + side * q.x + vec3(0., q.y, 0.); vB = position.y; vI = aI; vA = a; ${PROJ} }`, /* glsl */`in float vB, vI, vA; in vec3 vW; void main() { float e = abs(vB - .5) * 2., d = length(vW - cameraPosition), ch = pow(fract(vI / 9. - uFlow * .8), 5.); vec3 c = pal(vI * .07 - uTime * .08) * (smoothstep(.5, .9, e) * (.45 + 1.6 * ch + .5 * uKick) + .06); gl_FragColor = vec4(c * exp(-d * d * 1.1e-5) * smoothstep(2., 14., d), 1.); }`, { opts: GLOW })));
}

// One light column per Vélib station: height = bikes docked, flares when one leaves or arrives.
export class Velib {
  constructor(scene, stations) {
    const n = stations.length, box = new THREE.CylinderGeometry(.22, .22, 1, 5, 1, true).translate(0, .5, 0), g = whole(new THREE.InstancedBufferGeometry()); g.index = box.index; g.setAttribute('position', box.attributes.position);
    this.xz = stations.map(s => toXZ(s[1], s[0])); this.bikes = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.hit = new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(-99), 2);
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(this.xz.flat()), 2)); g.setAttribute('aBikes', this.bikes); g.setAttribute('aHit', this.hit); g.instanceCount = n;
    scene.add(new THREE.Mesh(g, mat(/* glsl */`in vec2 aPos, aHit; in float aBikes; out float vY, vPulse, vDir; void main() { float age = max(0., uTime - aHit.x); vPulse = exp(-age * 1.1); vDir = aHit.y; vY = position.y; vec3 b = warp(vec3(aPos.x, 0., aPos.y)), vW = b + vec3(position.x * (1. + vPulse * 2.5), position.y * (aBikes * .2 + vPulse * 60.), position.z * (1. + vPulse * 2.5)); ${PROJ} }`,
      /* glsl */`in float vY, vPulse, vDir; void main() { vec3 c = mix(pal(.4 + uTime * .02), vDir > 0. ? vec3(.1, 1., .6) : vec3(1., .15, .6), min(1., vPulse * 3.)); gl_FragColor = vec4(c * (1. - vY) * (.35 + vPulse * 3.), 1.); }`, { opts: GLOW })));
  }
  setBikes(b) { this.bikes.array.set(b.slice(0, this.bikes.count)); this.bikes.needsUpdate = true; }
  flare(i, dir) { this.hit.setXY(i, U.uTime.value, dir); this.hit.needsUpdate = true; }
}

// Planes glide along their real course between position reports, trailing a helix.
export class Planes {
  constructor(scene) {
    this.scene = scene; this.map = new Map();
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -5, -.6, 0, 3, .6, 0, 3, 0, 0, -1.5, -5, 0, 2, 0, 0, 1, 0, 0, -1.5, 0, 0, 1, 5, 0, 2, 0, 0, 2, -1.8, 0, 4, 1.8, 0, 4], 3)); this.body = whole(b);
    const p = []; for (let s = 0; s < 6; s++) for (let i = 0; i < 260; i++) for (const k of [i, i + 1]) p.push(k / 260, s / 6, 0); this.trail = whole(new THREE.BufferGeometry()); this.trail.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  }
  update(list, age) {
    const seen = new Set();
    for (const p of list) { seen.add(p.id); let o = this.map.get(p.id);
      if (!o) { const uP = { uPulse: { value: 0 }, uHue: { value: Math.random() } }; o = { uP, g: new THREE.Group(), lat: p.lat, lon: p.lon, alt: p.alt, first: true };
        o.g.add(new THREE.Mesh(this.body, mat(`void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `uniform float uPulse, uHue; void main() { gl_FragColor = vec4(mix(vec3(1.), pal(uHue), .4) * (.8 + uPulse), 1.); }`, { uniforms: uP, opts: GLOW })),
          new THREE.LineSegments(this.trail, mat(/* glsl */`uniform float uPulse; out float vK; void main() { float k = position.x, a = position.y * 6.28318 + k * 22. - uTime * 3., r = (.5 + k * 11.) * (1. + uPulse * .6) * (1. + .3 * sin(k * 70. + uTime * 4.)); vK = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(a) * r, sin(a) * r, 3. + k * 120., 1.); }`, `uniform float uPulse, uHue; in float vK; void main() { gl_FragColor = vec4(pal(uHue + vK * .9 - uTime * .1) * (1. - vK) * (.4 + uPulse * 1.2), 1.); }`, { uniforms: uP, opts: GLOW })));
        o.g.traverse(m => { m.frustumCulled = false; }); this.scene.add(o.g); this.map.set(p.id, o); }
      const dt = age + p.seen, r = p.track * Math.PI / 180; Object.assign(o, { p, tLat: p.lat + Math.cos(r) * p.gs * dt / MY, tLon: p.lon + Math.sin(r) * p.gs * dt / MX, tAlt: Math.max(0, p.alt + p.vr * Math.min(dt, 60)) }); if (o.first) { o.lat = o.tLat; o.lon = o.tLon; o.first = false; } }
    for (const [id, o] of this.map) if (!seen.has(id)) { this.scene.remove(o.g); o.g.children.forEach(m => m.material.dispose()); this.map.delete(id); }
  }
  tick(dt) {
    for (const o of this.map.values()) { const p = o.p, r = p.track * Math.PI / 180, dLat = Math.cos(r) * p.gs * dt / MY, dLon = Math.sin(r) * p.gs * dt / MX, e = 1 - Math.exp(-dt * .5);
      o.tLat += dLat; o.tLon += dLon; o.lat += dLat + (o.tLat - o.lat) * e; o.lon += dLon + (o.tLon - o.lon) * e; o.alt += (o.tAlt - o.alt) * e;
      const [x, z] = toXZ(o.lat, o.lon), d = o.dist = Math.hypot(x, z); if (d > 7000) { o.lat = o.tLat = p.lat; o.lon = o.tLon = p.lon; } const k = d > 500 ? (500 + (d - 500) * .22) / d : 1; o.pan = x / Math.max(300, d); // far traffic is pulled in so it stays visible
      o.g.position.set(x * k, 60 + o.alt * .016, z * k); o.g.rotation.y = -r; o.uP.uPulse.value *= Math.exp(-dt * 6); }
  }
  pulse(id, v) { const o = this.map.get(id); if (o) o.uP.uPulse.value = v; }
  nearest() { return [...this.map.values()].filter(o => o.dist !== undefined).sort((a, b) => a.dist - b.dist); }
}

export function makeRain(scene) {
  const n = 2600, p = new Float32Array(n * 6), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); s[i * 2 + 1] = 1; }
  const g = whole(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(s, 1));
  const m = new THREE.LineSegments(g, mat(`in float aEnd; out float vF; void main() { vec3 b = vec3(260., 150., 260.), q = position * b; q.y -= uTime * 95.; q = mod(q - cameraPosition, b) - b * .5 + cameraPosition; vF = smoothstep(8., 40., length(q - cameraPosition)); q.y += aEnd * 2.6; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`, `in float vF; void main() { gl_FragColor = vec4(pal(uTime * .05 + .5) * .16 * vF, 1.); }`, { opts: GLOW }));
  m.frustumCulled = false; m.visible = false; scene.add(m); return m;
}
