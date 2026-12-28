import * as THREE from 'three';
import { hash } from './dsp.js';
import { U, COMMON, loadCity, gates, warp, Velib, Planes, makeRain, toXZ } from './city.js';
import { Metro } from './metro.js';
import { Game, route, RIDES } from './game.js';
import * as live from './live.js';
import { today, drawCard, SITE, W as CW, H as CH } from './card.js';

const $ = id => document.getElementById(id), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const extras = new THREE.Group(), scene = new THREE.Scene().add(extras), cam = new THREE.PerspectiveCamera(62, 1, .8, 6000);

// ---- Post. The city stays at full sharpness; only its brightest light feeds the trails and glow.
const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
const sceneRT = rt({ depthBuffer: true, samples: 4 }), mips = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }; let trA = rt(mips), trB = rt(mips);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), quadScene = new THREE.Scene().add(quad); quad.frustumCulled = false;
const pass = (uniforms, frag) => new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, depthTest: false, depthWrite: false, vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: COMMON + 'in vec2 vUv; uniform sampler2D tNew, tOld; uniform vec2 uRes;' + frag });
const P = { tNew: { value: null }, tOld: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTrail: { value: .5 }, uZoom: { value: new THREE.Vector2(.01, .002) }, uKal: { value: 0 }, uMelt: { value: 0 }, uFade: { value: 1 }, uTrailMix: { value: .2 }, uSmooth: { value: 1 }, uPlain: { value: 0 } };
const trailMat = pass(P, /* glsl */`uniform float uTrail; uniform vec2 uZoom; void main() {
  vec2 p = vUv - .5; float asp = uRes.x / uRes.y; p.x *= asp; float a = uZoom.y; p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p * (1. - uZoom.x); p.x /= asp;
  vec3 o = max(texture(tOld, p + .5).rgb, 0.), n = max(texture(tNew, vUv).rgb, 0.); float l = max(n.r, max(n.g, n.b)); n *= smoothstep(.8, 1.7, l); // bright light only
  o = mix(o, o.gbr, .04 * uTrip) * uTrail; gl_FragColor = vec4(min(max(n, o - .002), vec3(5.)), 1.); }`);
const outMat = pass(P, /* glsl */`uniform float uKal, uMelt, uFade, uTrailMix, uSmooth, uPlain;
  vec3 tap(vec2 p) { vec3 c = max(texture(tNew, p).rgb, 0.); return c / (1. + max(c.r, max(c.g, c.b))); } float lum(vec3 c) { return dot(c, vec3(.35, .5, .15)); }
  // Smooths jagged edges along their direction, then restores fine contrast.
  vec3 crisp(vec2 p) { vec2 t = 1. / uRes; vec3 m = tap(p), a = tap(p + t * vec2(-.5, -.5)), b = tap(p + t * vec2(.5, -.5)), c = tap(p + t * vec2(-.5, .5)), d = tap(p + t * vec2(.5, .5)); float la = lum(a), lb = lum(b), lc = lum(c), ld = lum(d), lm = lum(m), lo = min(lm, min(min(la, lb), min(lc, ld))), hi = max(lm, max(max(la, lb), max(lc, ld))); vec3 r = m;
    if (uSmooth > .5 && hi - lo > .025) { vec2 g = vec2(-((la + lb) - (lc + ld)), (la + lc) - (lb + ld)); g = clamp(g / (min(abs(g.x), abs(g.y)) + max((la + lb + lc + ld) * .03, .004)), -6., 6.) * t; vec3 x = .5 * (tap(p - g / 6.) + tap(p + g / 6.)), y = x * .5 + .25 * (tap(p - g * .5) + tap(p + g * .5)); float ly = lum(y); r = ly < lo || ly > hi ? x : y; }
    r = clamp(r + (r - (a + b + c + d) * .25) * .55, min(m, min(min(a, b), min(c, d))) * .9, max(m, max(max(a, b), max(c, d))) * 1.1); return r / max(1. - max(r.r, max(r.g, r.b)), .02); }
  void main() {
  vec2 p = vUv - .5; float asp = uRes.x / uRes.y; p.x *= asp; p *= 1. - .014 * uKick * uTrip; p += uMelt * .012 * vec2(sin(p.y * 9. + uTime * .9), cos(p.x * 8. - uTime * .7)); float r = length(p), a = atan(p.y, p.x) + uTime * .06, k = 6.28318 / uSeg; a = abs(mod(a, k) - k * .5) + 1.5708 - k * .25;
  vec2 q = mix(p, r * vec2(cos(a), sin(a)), uKal); q.x /= asp; vec2 uv = 1. - abs(1. - abs(q + .5)), ca = (uv - .5) * r * r * .008 * uKick * uTrip;
  vec3 c = crisp(uv), b = vec3(0.); if (uKick > .05) { vec3 m0 = texture(tNew, uv).rgb; c.r += texture(tNew, uv + ca).r - m0.r; c.b += texture(tNew, uv - ca).b - m0.b; c = max(c, 0.); } if (uPlain < .5) { for (int i = 1; i < 6; i++) b += textureLod(tOld, uv, float(i)).rgb; c += texture(tOld, uv).rgb * uTrailMix + b * .1; }
  float m = max(c.r, max(c.g, c.b)); c *= (1. + .06 * m) / (1. + .55 * m); c = mix(vec3(dot(c, vec3(.3, .5, .2))), c, 1.12); // compress by peak channel, so neon stays saturated
  c = pow(max(c, 0.), vec3(1. / 2.1)); c = mix(c, c * c * (3. - 2. * min(c, 1.)), .5) * (1. - .45 * r * r); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5) / 255.; gl_FragColor = vec4(c * uFade, 1.); }`);
const draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };

// The page is always drawn at the screen's own resolution. Slower machines lose multisampling first, then a little scene detail, and get it back.
const TIERS = [[1, 4], [1, 0], [.85, 0], [.72, 0]], gpu = (() => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; })();
let tier = /intel|swiftshader|basic render|mali|adreno/i.test(gpu) ? 1 : 0, scale = 1, lod = 1;
function resize() { const w = innerWidth, h = innerHeight; if (!w || !h) return; const nat = Math.min(devicePixelRatio, 2, Math.sqrt(3.7e6 / (w * h))), [k, ms] = TIERS[tier]; scale = nat * k; renderer.setPixelRatio(nat); renderer.setSize(w, h, false); const x = Math.max(2, w * scale | 0), y = Math.max(2, h * scale | 0); if (sceneRT.samples !== ms) { sceneRT.dispose(); sceneRT.samples = ms; } P.uSmooth.value = ms ? 0 : 1; sceneRT.setSize(x, y); for (const t of [trA, trB]) t.setSize(x >> 1, y >> 1); P.uRes.value.set(x, y); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---- Look: blacklight palettes plus a small genome that can be mutated and stepped back
const PALS = [[[1, .03, .5], [.3, .03, 1], [0, .6, 1], [.05, 1, .5]], [[.6, 1, 0], [0, .85, .5], [.45, 0, 1], [1, .18, 0]], [[1, .28, 0], [1, 0, .38], [.28, 0, 1], [0, .5, 1]], [[.05, 1, .15], [0, .5, 1], [1, 0, .6], [1, .6, 0]], [[0, 1, .9], [0, .2, 1], [.8, 0, 1], [1, .1, .3]], [[1, .75, .05], [1, .12, .05], [.7, 0, .7], [0, .75, .65]]];
const START = { pal: 0, seg: 6, man: [.075, .8, 1.5], sky: [.8, .5, 1], zoom: .016, spin: .004, trail: .86 };
let look = structuredClone(START), past = []; const now = { man: [...START.man], sky: [...START.sky], zoom: .016, spin: .004, trail: .86 };
function mutate() {
  past.push(look); if (past.length > 40) past.shift(); const j = (v, s, a, b) => clamp(v + (Math.random() * 2 - 1) * s, a, b), l = look, pick = a => a[Math.random() * a.length | 0];
  look = { pal: (l.pal + 1 + (Math.random() * (PALS.length - 1) | 0)) % PALS.length, seg: pick([3, 4, 5, 6, 8, 10, 12].filter(x => x !== l.seg)), man: [j(l.man[0], .04, .035, .14), j(l.man[1], .6, -.4, 1.6), j(l.man[2], .8, .2, 2.6)], sky: [j(l.sky[0], .3, .45, 1.2), j(l.sky[1], .3, .15, 1), 1], zoom: j(l.zoom, .02, -.022, .034), spin: j(l.spin, .012, -.018, .018), trail: j(l.trail, .07, .75, .92) }; $('undo').disabled = false;
}
function undo() { if (past.length) look = past.pop(); $('undo').disabled = !past.length; }

// ---- State
let metro, lastTrain = ''; let calm = matchMedia('(prefers-reduced-motion: reduce)').matches, ctx, synth, out, city, velib, planes, rain, stations = [], state = null, seq = 0, running = false, prog = 0, shot = 0, lastBell = '', yaw = 0, pitch = 0, zoom = 1, follow = null;
const song = { section: 'intro', bpm: 0, key: '' }, city2 = { energy: .5, rain: 0, wind: 10, cloud: 50, day: 1, grit: .3 }, heard = [], pending = [], lamp = { metro: 0, planes: 0, velib: 0, traffic: 0, weather: 0, air: 0 };
const WMO = c => c === 0 ? 'clear' : c < 3 ? 'some cloud' : c === 3 ? 'overcast' : c < 50 ? 'fog' : c < 58 ? 'drizzle' : c < 70 ? 'rain' : c < 80 ? 'snow' : c < 83 ? 'showers' : c < 90 ? 'snow showers' : 'storm';
const line = (id, big, small, err) => { const li = $('m-' + id), s = li.lastElementChild; li.classList.toggle('off', !!err); s.textContent = big; const x = document.createElement('small'); x.textContent = small; s.append(x); };

async function poll() { try { state = await live.state(); apply(); } catch (e) { console.warn('state', e); $('song').dataset.err = '1'; } finally { setTimeout(poll, 5000); } }
function apply() {
  delete $('song').dataset.err; const { weather: w, air: a, traffic: t, velib: v, planes: p } = state, d = city2;
  if (w.data) { const x = w.data, wet = x.rain > 0 || (x.code >= 51 && x.code < 70) || x.code >= 80; U.uDay.value = x.day; U.uHaze.value = clamp(x.cloud / 100 * .5 + (wet ? .2 : 0)); rain.visible = wet; Object.assign(d, { rain: wet ? Math.max(.1, x.rain) : 0, wind: x.wind, cloud: x.cloud, day: x.day }); line('weather', `${Math.round(x.temp)}°, ${WMO(x.code)}`, `sets the key; wind ${Math.round(x.wind)} km/h`, w.error); } else line('weather', 'No weather right now', 'using a neutral sky', true);
  if (a.data) { d.grit = clamp(a.data.no2 / 90); line('air', `NO₂ ${Math.round(a.data.no2)} µg/m³`, `air quality index ${Math.round(a.data.aqi)}, sets acid distortion`, a.error); } else line('air', 'No air data right now', 'using a middle setting', true);
  if (t.data) { const e = clamp((t.data.k - 1.5) / 10); U.uTraffic.value = d.energy = e; line('traffic', `Traffic at ${Math.round(e * 100)}%`, `same hour ${t.data.weeksAgo === 1 ? 'last week' : t.data.weeksAgo + ' weeks ago'}, ${t.data.sensors} road sensors`, t.error); } else line('traffic', 'No traffic data right now', 'using medium energy', true);
  if (p.data && planes.at !== p.at) { planes.at = p.at; const age = (Date.now() - p.at) / 1000; planes.late = age > 120; planes.update(p.data, planes.late ? 0 : Math.max(0, age)); } // an older snapshot plays on from where the planes were seen
  if (state.metro?.data && metro && state.metro.at !== metro.at) { metro.at = state.metro.at; metro.update(state.metro.data, Date.now()); }
  if (v.data) { if (!velib) { stations = live.getStations(); velib = new Velib(extras, stations); } velib.setBikes(v.data.bikes);
    if (v.data.seq !== seq && running) { // spread the last minute's moves over the coming minute
      const m = v.data.moves.flatMap(([i, n]) => Array.from({ length: Math.min(3, Math.abs(n)) }, () => [i, Math.sign(n)])); for (let i = m.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [m[i], m[j]] = [m[j], m[i]]; }
      const at = performance.now(); pending.push(...m.map((x, i) => ({ at: at + i / m.length * 58000, x }))); seq = v.data.seq; } }
  hud();
}
const clock = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
function hud() {
  if (!state) return; $('when').textContent = 'Paris, ' + new Date().toLocaleString('en-GB', { timeZone: 'Europe/Paris', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  if (running) $('song').textContent = $('song').dataset.err ? 'Lost contact with the server. Playing from the last data.' : `${song.section[0].toUpperCase() + song.section.slice(1)}, ${song.bpm} BPM, ${song.key}`;
  const v = state.velib, p = state.planes, n = planes.nearest()[0];
  if (p.data) line('planes', `${planes.map.size} planes ${planes.late ? 'seen at ' + clock(p.at) : 'in the sky'}`, n ? `riff: ${n.p.flight || 'unnamed'} ${n.p.type}, ${Math.round(n.alt / 100) * 100} m, ${(n.dist / 100).toFixed(0)} km away` : 'empty sky, so a quiet default riff', p.error); else line('planes', 'No plane data right now', 'playing a quiet default riff', true);
  const mt = state.metro; if (mt?.data?.missing) line('metro', 'Metro not connected', 'waiting for a token in the .env file', true); else if (mt?.data) line('metro', `${metro?.running ?? 0} ${mt.data.simulated ? 'simulated ' : ''}metro trains moving`, lastTrain || 'waiting for the next arrival', mt.error); else line('metro', mt?.error ? 'No metro data right now' : 'Connecting to the metro…', mt?.error || 'the first load can take a while', !!mt?.error);
  if (v.data) line('velib', `${v.data.total.toLocaleString('en-GB')} bikes docked`, lastBell || 'listening for the first bike', v.error); else line('velib', 'No bike data right now', 'plucks are resting', true);
}

// ---- Camera: a new shot every eight bars; dragging leans, the wheel zooms
const river = new THREE.CatmullRomCurve3([[48.829, 2.386], [48.8385, 2.3745], [48.8455, 2.3655], [48.8517, 2.3565], [48.8567, 2.3475], [48.8585, 2.337], [48.861, 2.3265], [48.8635, 2.315], [48.8632, 2.302], [48.859, 2.29], [48.8515, 2.281], [48.844, 2.2745]].map(([a, b]) => { const [x, z] = toXZ(a, b); return new THREE.Vector3(x, 0, z); }));
const E = new THREE.Vector3(toXZ(48.85837, 2.29448)[0], 27, toXZ(48.85837, 2.29448)[1]), eye = new THREE.Vector3(0, 150, 420), aim = new THREE.Vector3(), wantEye = new THREE.Vector3(), wantAim = new THREE.Vector3(), tmp = new THREE.Vector3(), sph = new THREE.Spherical(); let shotT = 0, cut = true;
const shots = [
  t => { const a = t * .09 + 1; wantEye.set(E.x + Math.cos(a) * 74, 26 + 16 * Math.sin(t * .13), E.z + Math.sin(a) * 74); wantAim.copy(E); warp(wantEye); warp(wantAim); },
  t => { const k = clamp(.03 + t * .017, 0, .93); river.getPointAt(k, wantEye); river.getPointAt(Math.min(1, k + .045), wantAim); wantEye.y = 15; wantAim.y = 13; warp(wantEye); warp(wantAim); },
  t => { const a = t * .05; wantEye.set(Math.cos(a) * 190, 175 + 30 * Math.sin(t * .1), Math.sin(a) * 190); wantAim.set(0, 45, 0); },
  t => { const n = follow && planes.map.get(follow.p.id) === follow ? follow : follow = planes.nearest()[0]; if (!n) return shots[2](t); const r = n.p.track * Math.PI / 180; wantEye.copy(n.g.position).add(tmp.set(-Math.sin(r) * 58 + Math.cos(r) * 26, 24, Math.cos(r) * 58 + Math.sin(r) * 26)); wantAim.copy(n.g.position).multiplyScalar(.85); wantAim.y = n.g.position.y * .72; },
  t => { const [x, z] = toXZ(48.8867, 2.3431), a = 1.6 + t * .05; wantEye.set(x + Math.cos(a) * 60, 40, z + Math.sin(a) * 60 - 10); wantAim.set(0, 62, 0); warp(wantEye); },
  t => { const a = t * .07; wantEye.set(Math.cos(a) * 30, 330 - 12 * Math.sin(t * .2), Math.sin(a) * 30 + 1); wantAim.set(Math.sin(t * .05) * 40, 0, 0); }, // straight down: the whole rooftop mandala
  t => { const a = t * .11; wantEye.set(Math.cos(a) * 66, 88 + 10 * Math.sin(t * .17), Math.sin(a) * 66); wantAim.set(0, 118, 0); }, // under the creature
];
const PREFER = { intro: [2, 0], groove: [1, 0, 4], acid: [3, 1, 5, 0], break: [6, 4], build: [6, 2], peak: [5, 1, 2, 6, 3] };
function nextShot() { if (game?.on) return; const o = PREFER[song.section].filter(x => x !== shot); shot = o[Math.random() * o.length | 0]; shotT = 0; cut = true; follow = null; }
function moveCamera(dt) {
  shotT += dt * (calm ? .5 : 1); shots[shot](shotT); const e = cut ? 1 : 1 - Math.exp(-dt * 2.2); cut = false; eye.lerp(wantEye, e); aim.lerp(wantAim, e); U.uFocus.value.lerp(tmp.set(aim.x, aim.z, 0), 1 - Math.exp(-dt * .8));
  tmp.copy(eye).sub(aim); sph.setFromVector3(tmp); sph.theta += yaw; sph.phi = clamp(sph.phi + pitch, .02, 2.6); sph.radius *= zoom; tmp.setFromSpherical(sph).add(aim); const floor = warp(new THREE.Vector3(tmp.x, 6, tmp.z)).y; tmp.y = Math.max(floor, tmp.y);
  cam.position.copy(tmp); cam.up.set(calm ? 0 : Math.sin(U.uTime.value * .13) * .16, 1, .001).normalize(); cam.lookAt(aim); if (!dragging) { yaw *= Math.exp(-dt * .08); pitch *= Math.exp(-dt * .08); }
}
// In the game a mouse points at a lane. A finger slides from wherever it lands, so it never covers the ship; a quick tap on the left or right moves one lane.
let dragging = false, thumb = null; const lift = e => { dragging = false; if (thumb?.id !== e.pointerId) return; const t = thumb; thumb = null; game.release(); if (playing && e.type === 'pointerup' && !t.moved && performance.now() - t.at < 220) game.steer(e.clientX < innerWidth / 2 ? -1 : 1); };
const steer = e => { if (e.pointerType === 'mouse') { if (game.on) game.point2lane(e.clientX / innerWidth * 2 - 1, cam); } else if (thumb?.id === e.pointerId) { if (Math.abs(e.clientX - thumb.x) > 9) thumb.moved = true; game.drag(e.clientX, innerWidth); } };
canvas.onpointerdown = e => { if (playing) { if (e.pointerType !== 'mouse') { thumb = { id: e.pointerId, x: e.clientX, at: performance.now(), moved: false }; game.grab(e.clientX); } steer(e); return; } dragging = true; canvas.setPointerCapture(e.pointerId); }; canvas.onpointerup = canvas.onpointercancel = lift;
canvas.onpointermove = e => { if (playing) { steer(e); return; } if (dragging) { yaw -= e.movementX * .004; pitch = clamp(pitch - e.movementY * .003, -1.4, 1.4); } }; canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = clamp(zoom * Math.exp(e.deltaY * .0008), .35, 2.6); }, { passive: false });

// ---- Frame
function hear() {
  if (!running) return; const t = ctx.currentTime - (ctx.outputLatency || 0);
  while (heard.length && heard[0].t <= t) { const e = heard.shift(); if (t - e.t > .4 && e.type !== 'section') continue;
    if (e.type === 'run') { if (playing) { game.start({ at: e.t + e.wait, step: e.step, theme: e.theme }); } } else if (e.type === 'kick') { if (!game.on) { U.uKick.value = e.v; U.uWave.value = 0; } lamp.traffic = 1; } else if (e.type === 'bass') U.uBass.value = 1; else if (e.type === 'lead') U.uLead.value = Math.max(U.uLead.value, e.v); else if (e.type === 'acid') { U.uAcid.value = Math.max(U.uAcid.value, e.v); planes.pulse(e.id, e.v); lamp.planes = 1; lamp.air = e.v; }
    else if (e.type === 'train') { lamp.metro = 1; lastTrain = `line ${metro.lines[e.l][0]} arriving at ${e.name}`; } else if (e.type === 'bell') { velib?.flare(e.i, e.dir); lamp.velib = 1; lastBell = `${e.dir > 0 ? 'returned at' : 'taken from'} ${stations[e.i]?.[3] ?? 'a station'}`; } else if (e.type === 'bar') { prog = e.prog; lamp.weather = 1; if (e.bar && e.bar % 8 === 0) nextShot(); } else if (e.type === 'section') { Object.assign(song, { section: e.name, bpm: e.bpm, key: e.key }); prog = 0; if (game?.on && e.name !== 'build' && e.name !== 'peak') finish(); nextShot(); hud(); } }
}
let game, last = performance.now(), slow = 0, good = 0, wait = 14, times = [], hudAt = 0, sent = 0; const perf = { fps: 0, acc: 0 };
function frame(ts) {
  requestAnimationFrame(frame); const raw = (ts - last) / 1000, dt = clamp(raw, .001, .1); last = ts; const paused = running && ctx.state !== 'running', v = paused ? 0 : dt;
  if (document.visibilityState === 'visible' && document.hasFocus()) times.push(raw); if (times.length === 60) { perf.fps = 1 / times.sort((a, b) => a - b)[30]; times = []; // typical frame, so one hiccup changes nothing
    if (perf.fps < (tier < 1 || (game.on && tier < 3) ? 45 : tier < 2 ? 25 : 18)) { good = 0; if (++slow > 1) { slow = 0; if (tier < 1) tier++; else if (lod > .75) lod -= .25; else if (tier < 3) tier++; wait *= 1.6; resize(); } } else { slow = 0; if (perf.fps > 50 && !playing && ++good > wait) { good = 0; if (lod < 1) lod += .25; else if (tier > 0) { tier--; resize(); } } } }
  hear(); const s = song.section, peak = s === 'peak', brk = s === 'break', bld = s === 'build', ease = 1 - Math.exp(-v * .9), beat = peak ? prog * 32 % 8 : 0;
  U.uTime.value += v * (calm ? .5 : 1); U.uFlow.value += v * (.4 + U.uTraffic.value); U.uKick.value *= Math.exp(-v * 7); U.uBass.value *= Math.exp(-v * 11); U.uAcid.value *= Math.exp(-v * 5); U.uLead.value *= Math.exp(-v * 5); U.uWave.value += v;
  U.uTrip.value += ((calm ? .25 : 1) - U.uTrip.value) * ease; U.uHeat.value += ({ intro: .2, groove: .4, acid: .65, break: .25, build: .3 + .6 * prog, peak: 1 }[s] * (calm ? .6 : 1) - U.uHeat.value) * ease * 2; U.uFold.value += ((calm ? 0 : peak ? .6 : bld ? prog * .45 : brk ? .2 : .04) - U.uFold.value) * ease * .7;
  P.uKal.value += ((!calm && running && peak && beat >= 4 ? 1 : 0) - P.uKal.value) * (1 - Math.exp(-v * 5)); P.uMelt.value += ((calm ? 0 : brk ? 1 : peak ? .35 : .12) - P.uMelt.value) * ease; // kaleidoscope: second half of every eight peak bars
  for (const k of ['man', 'sky']) look[k].forEach((x, i) => { now[k][i] = mix(now[k][i], x, ease); }); for (const k of ['zoom', 'spin', 'trail']) now[k] = mix(now[k], look[k], ease); PALS[look.pal].forEach((c, i) => U.uC.value[i].lerp(tmp.fromArray(c), ease * 1.5));
  U.uSeg.value = look.seg; U.uMan.value.set(...now.man, 0); U.uSky.value.set(...now.sky, 0); const f = dt * 60; P.uTrail.value = (calm ? .6 : now.trail) ** f; P.uZoom.value.set(calm ? 0 : now.zoom * f * (1 + U.uKick.value * .7), calm ? 0 : now.spin * f); P.uTrailMix.value = calm ? .1 : s === 'peak' || s === 'break' ? .3 : .16;
  if (running && !paused) { const t = performance.now(); while (pending.length && pending[0].at <= t) { const { x: [i, dir] } = pending.shift(), q = velib?.xz[i]; if (q && !playing) synth.port.postMessage({ bike: { i, dir, pan: clamp(q[0] / 550, -1, 1) } }); }
    if (ts - sent > 250) { sent = ts; synth.port.postMessage({ data: { ...city2, planes: planes.nearest().slice(0, 2).map(o => ({ id: o.p.id, alt: o.alt, vr: o.p.vr, pan: o.pan })) } }); } }
  planes.tick(v); metro?.tick(v, (l, s) => { if (running && !paused && !playing) synth.port.postMessage({ train: { l, pan: clamp(s[1] / 5500, -1, 1), name: s[3] } }); }); if (running) for (const k in lamp) { lamp[k] *= Math.exp(-dt * 7); $('m-' + k).firstElementChild.style.setProperty('--on', lamp[k].toFixed(2)); } if (ts - hudAt > 1000) { hudAt = ts; hud(); }
  if (game.on) { extras.visible = false; U.uTrip.value = U.uFold.value = U.uBass.value = U.uAcid.value = U.uLead.value = 0; U.uWave.value = 9; P.uKal.value = P.uMelt.value = P.uTrailMix.value = 0; P.uTrail.value = .55 ** (dt * 60); P.uZoom.value.set(0, 0); U.uHeat.value = .3; U.uFocus.value.set(0, 0); playFrame(v); } else moveCamera(v || .0001);
  U.uNear.value = game.on ? 1 : 0; city.cull(cam, lod, game.on); P.uFade.value = running ? 1 : .8;
  renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, cam); P.tNew.value = sceneRT.texture; P.uPlain.value = game.on ? 1 : 0; if (!game.on) { P.tOld.value = trA.texture; draw(trailMat, trB); [trA, trB] = [trB, trA]; } P.tOld.value = trA.texture; draw(outMat, null);
}

// ---- Game. While it runs, everything that is not the road, the city and the sky is hidden.
let playing = false, shown = '', cityDetail = null; const load = (k, d) => { try { return +(localStorage.getItem(k) ?? d) || 0; } catch { return d; } }, save = (k, v) => { try { localStorage.setItem(k, v); } catch {} }; let nudge = load('pulse-sync', 0), map = null, rides = load('pulse-ride', 0);
// Each run takes the next metro line. Once all are done they come round again the other way.
const line2 = n => map ? RIDES[n % RIDES.length] : '', inkOn = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return r * .3 + g * .59 + b * .11 > 125 ? '#111' : '#fff'; }, board = n => { const r = route(map, line2(n), (n / RIDES.length | 0) % 2 === 1), b = $('badge'), on = metro?.on[r.l] | 0; game.take(r); b.hidden = !r.name; if (r.name) { b.textContent = r.name; b.style.background = r.hex; b.style.color = inkOn(r.hex); }
  $('ride').textContent = (day ? `Today’s ride, no. ${day.no}. ` : '') + (r.name ? `Metro line ${r.name} to ${r.to}.${on ? ` ${on} ${state?.metro?.data?.simulated ? 'simulated ' : ''}trains on it right now.` : ''}` : ''); };
let day = null, card = null, cardFile = null, cardText = '';
const again = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }, pop = (text, kind = '') => { const p = $('pop'); p.textContent = text; p.className = kind; again(p, 'go'); }, buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };
function play(daily = false) { if (!running || playing) return; day = daily ? today() : null; if (ctx.state !== 'running') pause(); playing = true; cityDetail = [tier, lod]; if (matchMedia('(pointer: coarse)').matches) { tier = Math.max(tier, 2); lod = Math.min(lod, .75); resize(); } slow = good = 0; times = []; thumb = null; yaw = pitch = 0; zoom = 1; $('result').hidden = true; $('play').hidden = false; $('hint').hidden = false; $('score').textContent = '0'; board(day ? day.no - 1 : rides); $('streak').textContent = $('place').textContent = $('pop').textContent = ''; document.body.classList.add('playing'); document.body.classList.remove('clean'); document.activeElement?.blur(); synth.port.postMessage({ game: 1, seed: day?.seed }); }
function leave() { playing = false; if (cityDetail) { [tier, lod] = cityDetail; cityDetail = null; slow = good = 0; times = []; resize(); } game.stop(cam); extras.visible = true; cut = true; $('play').hidden = true; document.body.classList.remove('playing'); synth.port.postMessage({ hot: 1 }); synth.port.postMessage({ game: 0 }); }
function finish() {
  const g = game, pc = Math.round(100 * g.hits / Math.max(1, g.count)), lit = Math.round(100 * g.litSum / Math.max(.1, g.litTime)), old = day ? (load('pulse-day', 0) === day.no ? load('pulse-daybest', 0) : 0) : load('pulse-best3', 0), rec = g.score > old; if (day) { save('pulse-day', day.no); save('pulse-daybest', Math.max(old, g.score)); } else if (rec) save('pulse-best3', g.score); const was = g.route.name; if (!day) save('pulse-ride', ++rides); leave();
  $('again').textContent = day ? 'Ride it again' : map ? `Ride line ${line2(rides)}` : 'Play a new melody'; $('again').onclick = day ? () => play(true) : () => play(); $('other').hidden = !day; $('other').textContent = map ? `Ride line ${line2(rides)}` : 'Free ride'; makeCard(g, pc, lit);
  $('rTitle').textContent = lit >= 75 ? 'Paris is blazing' : lit >= 50 ? 'You lit the city up' : lit >= 25 ? 'Half the city danced' : lit >= 10 ? 'A few windows came on' : 'Paris slept through it';
  $('rText').textContent = `${day ? `Today’s ride, no. ${day.no}. ` : ''}${was ? `Line ${was}. ` : ''}Caught ${pc}% of the beat. Longest streak ${g.best}. ${g.crashes ? `Hit ${g.crashes} red ${g.crashes === 1 ? 'block' : 'blocks'}.` : 'No crashes.'} Paris was ${lit}% lit.`; $('rScore').textContent = g.score.toLocaleString('en-GB'); $('rBest').textContent = rec ? (old ? `New best${day ? ' today' : ''}. It was ${old.toLocaleString('en-GB')}.` : day ? 'Your first try today. A new ride comes at midnight, Paris time.' : 'That is your first score to beat.') : `Your best${day ? ' today' : ''} is ${old.toLocaleString('en-GB')}.`; showSync(); $('result').hidden = false; $('again').focus();
}
// A still of Paris from beside the Eiffel Tower, lit as much as the player managed. Drawn off to the side, just before the next frame.
function photo(lit, v = [-90, 34, 30, 30, 4, -10, 60]) {
  const keep = ['uLit', 'uTrip', 'uFold', 'uHeat', 'uKick', 'uBass', 'uAcid', 'uLead', 'uWave', 'uNear', 'uHaze'].map(k => [U[k], U[k].value]), post = ['uKal', 'uMelt', 'uTrailMix', 'uPlain', 'uFade'].map(k => [P[k], P[k].value]), foc = U.uFocus.value.clone(), was = extras.visible, cv = document.createElement('canvas');
  try {
    Object.entries({ uLit: lit / 100, uTrip: .2, uFold: 0, uHeat: .5, uKick: .5, uBass: 0, uAcid: 0, uLead: 0, uWave: 9, uNear: 0, uHaze: .3 }).forEach(([k, v]) => { U[k].value = v; }); P.uKal.value = P.uMelt.value = P.uTrailMix.value = 0; P.uPlain.value = P.uFade.value = 1; U.uFocus.value.set(0, 0); extras.visible = false;
    renderer.setPixelRatio(1); renderer.setSize(CW, CH, false); sceneRT.dispose(); sceneRT.samples = 4; sceneRT.setSize(CW, CH); P.uRes.value.set(CW, CH); P.uSmooth.value = 0; cam.aspect = CW / CH; cam.fov = v[6]; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0); cam.position.set(E.x + v[0], v[1], E.z + v[2]); cam.lookAt(E.x + v[3], v[4], E.z + v[5]); cam.updateMatrixWorld(); city.cull(cam, 1, false);
    renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, cam); P.tNew.value = sceneRT.texture; draw(outMat, null); cv.width = CW; cv.height = CH; cv.getContext('2d').drawImage(canvas, 0, 0);
  } finally { for (const [u, v] of [...keep, ...post]) u.value = v; U.uFocus.value.copy(foc); extras.visible = was; cam.fov = 62; resize(); cut = true; }
  return cv;
}
function makeCard(g, caught, lit) {
  card = cardFile = null; $('shot').hidden = true; $('share').hidden = true; const r = g.route, marks = r.marks;
  try { card = drawCard(photo(lit), { score: g.score, lit, caught, streak: g.best, line: r.name, hex: r.hex, ink: r.hex && inkOn(r.hex), from: marks[0]?.[1], to: marks.at(-1)?.[1], day }); } catch (e) { console.warn('card', e); return; }
  cardText = `City Pulse${day ? `, today’s ride (no. ${day.no})` : ''}: ${g.score.toLocaleString('en-GB')} points${r.name ? ` on metro line ${r.name}` : ''}, ${lit}% of Paris lit. Can you beat me?`; const mine = card, name = `city-pulse-${day ? 'ride-' + day.no : 'line-' + (r.name || 'axis')}.jpg`;
  card.toBlob(b => { if (!b || mine !== card) return; cardFile = new File([b], name, { type: 'image/jpeg' }); if ($('shot').src) URL.revokeObjectURL($('shot').src); $('shot').src = URL.createObjectURL(b); $('shot').hidden = $('share').hidden = false; $('share').textContent = canSend() ? 'Share' : 'Save the picture'; }, 'image/jpeg', .9);
}
const link = () => SITE + (day ? '#daily' : ''), canSend = () => { try { return matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [cardFile] }); } catch { return false; } };
async function share() {
  if (!cardFile) return; if (canSend()) { try { await navigator.share({ files: [cardFile], text: `${cardText} ${link()}` }); } catch (e) { if (e.name !== 'AbortError') console.warn('share', e); } return; }
  const a = document.createElement('a'); a.href = $('shot').src; a.download = cardFile.name; a.click(); let copied = false; try { await navigator.clipboard.writeText(`${cardText} ${link()}`); copied = true; } catch {} $('share').textContent = copied ? 'Saved, and message copied' : 'Picture saved';
}
const showSync = () => { $('sync').textContent = nudge ? `${nudge > 0 ? '+' : ''}${nudge} ms` : '0 ms'; }, setSync = d => { nudge = clamp(nudge + d, -200, 200); save('pulse-sync', nudge); showSync(); };
let frameTime = .02, lag = null;
function playFrame(v) {
  if (v) frameTime += (v - frameTime) * .1; game.calm = calm; const l = ctx.outputLatency || ctx.baseLatency || 0; lag = lag === null || Math.abs(l - lag) > .15 ? l : lag + (l - lag) * .02; // phones report a jumpy delay
  const r = game.tick(v, ctx.currentTime - lag + frameTime + nudge / 1000, cam); // aim for when this frame is seen, not when it is computed
  if (r.miss || r.crash) { synth.port.postMessage({ hot: 0 }); buzz(r.crash ? 60 : 20); } else if (r.hit) synth.port.postMessage({ hot: 1 }); if (r.hit) again($('score'), 'bump'); if (r.level > 0) again($('mult'), 'bump');
  if (r.beat !== null && r.beat >= -4 && r.beat < 0) pop(String(-r.beat), 'big'); $('hint').hidden = game.t > -game.step * 17;
  const s = game.score + '|' + game.streak + '|' + game.place + game.level; if (s !== shown) { shown = s; $('score').textContent = game.score.toLocaleString('en-GB'); $('streak').textContent = game.streak > 3 ? `${game.streak} in a row` : ''; $('place').textContent = game.place; $('mult').textContent = `×${game.level}`; } $('left').style.transform = `scaleX(${clamp(game.t / game.end)})`; $('power').style.transform = `scaleX(${game.power / 64})`;
}

// ---- Controls
function setCalm(v) { calm = v; $('calm').setAttribute('aria-pressed', v); }
// Phones: everything that unlocks sound must happen inside the tap itself, before any waiting. 'playback' makes an iPhone play even in silent mode;
// older ones get the same effect from a silent looping sound.
let held = false, hush = null; const invited = location.hash === '#daily'; // arrived from a friend's card
function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; else if (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) { const n = 8000, b = new Uint8Array(44 + n).fill(128), d = new DataView(b.buffer), t = (o, s) => [...s].forEach((x, i) => { b[o + i] = x.charCodeAt(0); }); t(0, 'RIFF'); d.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); t(36, 'data'); d.setUint32(40, n, true); hush = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); hush.loop = true; hush.setAttribute('playsinline', ''); hush.play().catch(() => {}); } } catch (e) { console.warn('audio session', e); }
  ctx.resume(); const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start();
}
// A call, an alarm or switching apps can stop the sound: the next touch brings it back, unless the player paused.
for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, () => { if (running && !held && ctx.state !== 'running') { ctx.resume(); hush?.play().catch(() => {}); } }, { capture: true, passive: true });
async function begin(c) {
  if (running || ctx) return; if (c) setCalm(true); ctx = new AudioContext({ latencyHint: 'balanced' }); unlock();
  try { await ctx.audioWorklet.addModule('worklet.js'); } catch (e) { console.error(e); $('go').textContent = 'Audio could not start. Reload to try again.'; ctx = null; return; }
  if (state) apply(); synth = new AudioWorkletNode(ctx, 'psy', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { seed: hash('paris' + new Date().toISOString().slice(0, 16)), data: { ...city2, planes: [] } } }); synth.port.onmessage = e => heard.push(...e.data); synth.onprocessorerror = e => console.error('synth stopped', e);
  out = ctx.createGain(); synth.connect(out); out.connect(ctx.destination); await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1500))]); running = true; $('intro').hidden = true; $('hud').hidden = false; if (state) apply(); if (invited) { play(true); history.replaceState(null, '', location.pathname); }
}
async function pause() { if (!running) return; held = ctx.state === 'running'; if (held) { hush?.pause(); await ctx.suspend(); } else { hush?.play().catch(() => {}); await ctx.resume(); } $('pause').textContent = ctx.state === 'running' ? 'Pause' : 'Play'; }
const tune = () => synth?.port.postMessage({ melody: true, jump: song.section === 'peak' ? null : 'peak' }), hide = () => document.body.classList.toggle('clean'), skip = () => { const o = ['intro', 'groove', 'acid', 'break', 'build', 'peak']; synth?.port.postMessage({ jump: o[(o.indexOf(song.section) + 1) % 6 || 1] }); };
$('go').onclick = () => begin(false); $('goCalm').onclick = () => begin(true); $('mutate').onclick = mutate; $('undo').onclick = undo; $('calm').onclick = () => setCalm(!calm); $('pause').onclick = pause; $('hide').onclick = hide; $('skip').onclick = skip; $('tune').onclick = tune; $('start').onclick = $('again').onclick = $('other').onclick = () => play(); $('daily').onclick = () => play(true); $('share').onclick = share; $('quit').onclick = leave; $('early').onclick = () => setSync(-15); $('late').onclick = () => setSync(15); $('close').onclick = () => { $('result').hidden = true; };
addEventListener('keydown', e => { if (!running || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; const k = e.key.toLowerCase(); if (k === 'escape') { if (playing) leave(); else $('result').hidden = true; return; } if (playing) { const d = { arrowleft: -1, a: -1, q: -1, arrowright: 1, d: 1 }[k]; if (d) { e.preventDefault(); if (game.on) game.steer(d); return; } if (k !== 'p' && k !== ' ') return; } if (k === ' ') { if (e.target.tagName !== 'BUTTON') { e.preventDefault(); pause(); } } else ({ m: mutate, b: undo, c: () => setCalm(!calm), p: pause, g: () => play(), r: () => play(true), h: hide, n: skip, t: tune })[k]?.(); });

canvas.addEventListener('click', () => { if (document.body.classList.contains('clean') && Math.abs(yaw) < .001) hide(); });

try {
  setCalm(calm); game = new Game(scene); planes = new Planes(extras); rain = makeRain(extras); city = await loadCity(scene, k => { $('go').textContent = `Loading Paris… ${Math.round(k * 100)}%`; }); for (const m of scene.children.filter(m => m.isGroup && m !== extras && m !== game.group)) extras.add(m); gates(extras, river);
  try { const r = await fetch('data/metro.json'); if (!r.ok) throw Error(r.status); map = await r.json(); metro = new Metro(extras, map); } catch (e) { console.warn('metro', e); }
  poll(); requestAnimationFrame(frame); $('go').disabled = $('goCalm').disabled = false; if (invited) $('go').textContent = 'Play today’s ride'; else $('go').textContent = 'Play Paris';
} catch (e) { console.error(e); $('go').textContent = 'Could not load the city. Reload to try again.'; }
window.pulse = { photo, scene, cam, renderer, sceneRT, trailMat, outMat, draw, cull: l => city.cull(cam, l), get trail() { return [trA, trB]; }, U, P, perf, song, pending, look: () => look, get ctx() { return ctx; }, get out() { return out; }, get scale() { return scale; }, get lod() { return lod; }, get drawn() { return city.stats.drawn | 0; }, planes: () => planes, metro: () => metro, game: () => game, get tier() { return tier; }, setTier(t) { tier = t; resize(); }, jump: s => synth.port.postMessage({ jump: s }), shot: i => { shot = i; shotT = 0; cut = true; } };
