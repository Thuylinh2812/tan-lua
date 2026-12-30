// BẦU TRỜI: hướng nắng, màu trời, sương, chỉnh màu theo giờ + vùng đất + thời tiết; và các hạt trong không khí (mưa, tuyết, lá, đom đóm…).
import * as THREE from 'three';
import { G } from '../core/g.js';
import { RNG } from '../core/rng.js';
import { clamp, damp, smooth } from '../core/util.js';
import { BIOMES } from '../data/biomes.js';
import { U } from '../engine/materials.js';
const K = [ // giờ, nắng, độ mạnh, trời, đất, độ mạnh trời, sương, phơi sáng
  [0, 0xa6c4ff, 1.12, 0x4666a6, 0x2b3350, .86, 0x182a4c, 1.1], [4.2, 0xa6c4ff, 1.0, 0x4a68a6, 0x2d3450, .88, 0x1e3154, 1.1], [5.4, 0xffae8a, .95, 0x8086b8, 0x5c4e60, 1.12, 0xa98f9c, 1.05], [6.6, 0xffcc9c, 2.5, 0xa4bbe2, 0x84745c, 1.42, 0xe2caae, 1.03], [9, 0xffecc8, 3.5, 0xbad6f8, 0x958a68, 1.6, 0xc8dfe2, 1.02], [12.5, 0xfff5e0, 3.85, 0xc4dfff, 0x9e926c, 1.66, 0xc6e2ec, 1.02],
  [16, 0xffe8bc, 3.55, 0xbad0f2, 0x978462, 1.56, 0xded6bc, 1.02], [17.7, 0xffbe80, 2.9, 0xa9a9d4, 0x87685a, 1.36, 0xf0bd92, 1.03], [18.8, 0xff9468, 1.45, 0x7b77aa, 0x57485c, 1.12, 0xab7c86, 1.06], [19.7, 0x9fb8f8, .82, 0x4a649e, 0x2f364e, .92, 0x2a3c66, 1.09], [24, 0xa6c4ff, 1.12, 0x4666a6, 0x2b3350, .86, 0x182a4c, 1.1],
].map(([h, a, i, b, c, j, f, e]) => ({ h, sun: new THREE.Color(a), si: i, sky: new THREE.Color(b), gnd: new THREE.Color(c), ai: j, fog: new THREE.Color(f), ex: e }));
const S = { sun: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), fog: new THREE.Color(), si: 1, ai: 1, ex: 1 }, bc = new THREE.Color(), t1 = new THREE.Color(), dir = new THREE.Vector3();
const TONE = { snow: [[.94, .99, 1.07], .98, .02], ash: [[1.07, .97, .90], 1.04, .02], swamp: [[.95, 1.03, .93], .95, .015], autumn: [[1.05, 1.0, .92], 1.08, .01], grave: [[.95, .98, 1.04], .84, .02], dunes: [[1.06, 1.0, .91], 1.04, .01], meadow: [[1.02, 1.02, .97], 1.12, .01], beach: [[1.02, 1.01, .98], 1.1, .005] };
// Hạt trong không khí: [số lượng, cỡ, tốc độ rơi, đung đưa, kéo dài, màu, phát sáng, hình (0 tròn mềm, 1 vệt, 2 lá), cao]
const AIR = {
  rain: [1700, .018, 17, .3, 26, 0xb8d4ec, 0, 1, 14], snow: [900, .055, 1.5, 1.1, 1, 0xffffff, 0, 0, 12], ash: [520, .06, .8, 1.2, 1, 0x9a8f8a, 0, 0, 11], sand: [800, .022, .6, .3, 20, 0xe8c890, 0, 1, 7], leaf: [46, .12, .75, 1.7, 1, 0xa8c860, 0, 2, 9], autumn: [120, .14, .95, 1.9, 1, 0xf08a3a, 0, 2, 10], petal: [90, .085, .6, 1.8, 1, 0xffc4d6, 0, 2, 8],
  firefly: [110, .06, 0, 1.6, 1, 0xd8ff7a, 6, 0, 3], ember: [150, .05, -1.1, 1.3, 1, 0xff7a2a, 7, 0, 8], dust: [130, .03, .03, .7, 1, 0xfff0cc, .9, 0, 6], mote: [90, .035, -.08, .9, 1, 0x9fd8ff, 2.2, 0, 5], shaft: [16, 1, 0, 0, 1, 0xffe6b0, .5, 3, 9],
};
const VS = /* glsl */`attribute vec4 iR; uniform float uTime, uArea, uH, uSize, uFall, uSway, uLen, uShape; uniform vec3 uFocus, uWindV, uSunW; varying vec2 vU; varying float vK, vS;
void main(){ vec3 b = vec3(iR.x, iR.y, iR.z) * vec3(uArea, uH, uArea); float sp = .75 + iR.w * .5; vec3 v = uWindV * (uShape > .5 && uShape < 1.5 ? 1. : .55) * sp; v.y = -uFall * sp; b += v * uTime; b.x += sin(uTime * (.6 + iR.w) + iR.y * 40.) * uSway * .6; b.z += cos(uTime * (.5 + iR.x) + iR.w * 40.) * uSway * .6; if (uFall == 0.) b.y += sin(uTime * (.7 + iR.z) + iR.x * 30.) * .5;
  vec3 a = vec3(uArea, uH, uArea), c = uFocus + vec3(0., uH * .5 - 1., -2.); vec3 p = c + mod(b - c + a * .5, a) - a * .5; vec3 q = (p - c) / (a * .5); vK = smoothstep(1., .72, max(abs(q.x), abs(q.z))) * smoothstep(1., .8, abs(q.y)); vU = uv; vS = iR.w;
  vec4 mv; if (uShape > 2.5) { p.y = uFocus.y; vec3 up = normalize(uSunW) * uH, r = normalize(cross(up, cameraPosition - p)); vec3 w = p + up * uv.y * 1.5 + r * (uv.x - .5) * (1. + iR.w * 1.6); mv = viewMatrix * vec4(w, 1.); vK = smoothstep(1., .5, max(abs(q.x), abs(q.z))) * (.35 + .65 * sin(uTime * .25 + iR.x * 20.) * sin(uTime * .17 + iR.z * 20.)); }
  else if (uShape > .5 && uShape < 1.5) { vec3 d = normalize(v), r = normalize(cross(d, cameraPosition - p)); vec3 w = p - d * position.y * uSize * uLen + r * position.x * uSize; mv = viewMatrix * vec4(w, 1.); }
  else { mv = viewMatrix * vec4(p, 1.); vec2 o = position.xy * uSize * (.7 + iR.w * .7); if (uShape > 1.5) { float g = uTime * (1.5 + iR.w * 2.) + iR.x * 40.; o.x *= .35 + .65 * abs(cos(g)); float s = sin(g * .6), k = cos(g * .6); o = mat2(k, s, -s, k) * o; } mv.xy += o; }
  gl_Position = projectionMatrix * mv; }`;
const FS = /* glsl */`uniform vec3 uCol; uniform float uA, uGlow, uShape, uTime; varying vec2 vU; varying float vK, vS;
void main(){ vec2 q = vU * 2. - 1.; float a; if (uShape > 2.5) a = (1. - abs(q.x)) * (1. - abs(q.x)) * smoothstep(0., .25, vU.y) * smoothstep(1., .35, vU.y) * .16; else if (uShape > 1.5) a = step(abs(q.y), (1. - q.x * q.x) * .55); else if (uShape > .5) a = (1. - abs(q.x)) * smoothstep(1., .2, abs(q.y)) * .55; else { float r = dot(q, q); a = uGlow > 1.5 ? exp(-r * 5.) * (.35 + .65 * pow(.5 + .5 * sin(uTime * (1.2 + vS * 2.) + vS * 60.), 2.)) : smoothstep(1., .2, r); }
  a *= uA * max(vK, 0.); gl_FragColor = vec4(uCol * (1. + uGlow) * (uShape > 1.5 && uShape < 2.5 ? .75 + .5 * vS : 1.), a); }`;
class Air {
  constructor(id) {
    const [n, size, fall, sway, len, col, glow, shape, h] = AIR[id], g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); g.setIndex(q.getIndex()); const r = new RNG(id), a = new Float32Array(n * 4).map(() => r.next()); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); this.n = n; this.g = g; this.k = 0; this.to = 0; this.wind = new THREE.Vector3();
    this.u = { uTime: U.uTime, uFocus: U.uFocus, uSunW: U.uSunW, uWindV: { value: this.wind }, uArea: { value: shape === 3 ? 46 : 40 }, uH: { value: h }, uSize: { value: size }, uFall: { value: fall }, uSway: { value: sway }, uLen: { value: len }, uShape: { value: shape }, uCol: { value: new THREE.Color(col) }, uA: { value: 0 }, uGlow: { value: glow } };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: glow > .4 ? THREE.AdditiveBlending : THREE.NormalBlending })); this.m.frustumCulled = false; this.m.renderOrder = 6; this.m.visible = false; G.gfx.scene.add(this.m);
  }
  tick(rdt) { this.k = damp(this.k, this.to, 1.1, rdt); const on = this.k > .01; this.m.visible = on; if (!on) return; this.u.uA.value = Math.min(1, this.k * 1.2); this.g.instanceCount = Math.ceil(this.n * Math.min(1, this.k * 1.1) * [.35, .6, 1, 1.0][G.gfx.quality]); }
}
const SKY_VS = 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }';
const SKY_FS = `uniform vec3 uTop, uFog, uSunW, uSunC; uniform float uNight; varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir); float h = clamp(d.y, 0., 1.);
  vec3 c = mix(uFog, uTop, pow(h, .52));
  float sd = max(0., dot(d, normalize(uSunW)));
  c += uSunC * (pow(sd, 9.) * mix(.28, .12, uNight) + smoothstep(.996, .9992, sd) * mix(1.4, .65, uNight)) * smoothstep(-.02, .14, d.y);
  gl_FragColor = vec4(c, 1.);
}`;
const sky = G.register({
  id: 'sky', air: {}, biome: 'forest', push: 0, aurora: 0, auK: 0,
  init() {
    for (const k in AIR) this.air[k] = new Air(k); G.gfx.scene.background = null;
    this.domeU = { uTop: { value: new THREE.Color(0x5278b8) }, uFog: U.uFogCol, uSunW: U.uSunW, uSunC: { value: new THREE.Color(1, .95, .85) }, uNight: U.uNight };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(180, 14, 10), new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: this.domeU, side: THREE.BackSide, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, fog: false }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 1; G.gfx.scene.add(this.dome);
  },
  levelIn() { this.jump = true; },
  sample(h) { let i = 0; while (i < K.length - 2 && K[i + 1].h <= h) i++; const a = K[i], b = K[i + 1], t = clamp((h - a.h) / (b.h - a.h)); S.sun.lerpColors(a.sun, b.sun, t); S.sky.lerpColors(a.sky, b.sky, t); S.gnd.lerpColors(a.gnd, b.gnd, t); S.fog.lerpColors(a.fog, b.fog, t); S.si = a.si + (b.si - a.si) * t; S.ai = a.ai + (b.ai - a.ai) * t; S.ex = a.ex + (b.ex - a.ex) * t; return S; },
  frame(rdt) {
    const W = G.world, L = G.lights, g = G.gfx.grade, f = G.cam.focus, title = G.state === 'title' || !W, k = this.jump ? 1 : 1 - Math.exp(-1.6 * rdt); this.jump = false; const h = title ? this.titleHour ?? 19.2 : G.time.hour, wx = G.weather, s = this.sample(h);
    const id = W?.biomeAt ? W.biomeAt(f.x, f.z) : 'forest', b = BIOMES[id] ?? BIOMES.forest, night = title ? .8 : G.time.nightF, day = 1 - night, blood = !title && G.time.bloodMoon && night > .3 ? smooth(.3, .9, night) : 0, vis = wx?.vis ?? 1;
    // hướng nắng / trăng, luôn đủ cao để bóng không quá dài
    const sunUp = h > 5 && h < 19.2, a = sunUp ? (h - 5) / 14.2 : ((h + 24 - 19.2) % 24) / 9.8, el = (sunUp ? 28 + 32 * Math.sin(a * Math.PI) : 42 + 14 * Math.sin(a * Math.PI)) * Math.PI / 180, az = (sunUp ? -62 + 124 * a : 48 - 80 * a) * Math.PI / 180; dir.set(-Math.sin(az) * Math.cos(el), Math.sin(el), (sunUp ? -.62 : -.45) * Math.cos(el) * Math.cos(az)); if (sunUp) dir.z = -Math.abs(dir.z) * .8 + .12; dir.normalize(); U.uSunW.value.lerp(dir, k).normalize();
    let si = s.si * (.25 + .75 * vis), ai = s.ai * (.72 + .28 * vis); if (blood) { S.sun.lerp(t1.set(0xff4a3a), blood * .85); S.sky.lerp(t1.set(0x6a2440), blood * .7); S.fog.lerp(t1.set(0x3c121c), blood * .75); si *= 1 + blood * .5; }
    this.auK = damp(this.auK ?? 0, !title && !W?.indoor && this.aurora ? 1 : 0, 1.2, rdt);
    if (this.auK > .01) { const w = .5 + .5 * Math.sin(G.real * .45), kA = this.auK; t1.setHex(0x46f0b8).lerp(bc.setHex(0x8a6eff), w); S.sky.lerp(t1, kA * .65); S.fog.lerp(t1, kA * .28); S.sun.lerp(t1, kA * .22); ai *= 1 + kA * .35; }
    if (W?.indoor) { si = 0; ai = W.ambientInt ?? .55; S.sky.set(W.ambientSky ?? 0x52648f); S.gnd.set(W.ambientGnd ?? 0x2a2433); S.fog.set(W.fogCol ?? 0x07090f); } else if (W?.kind === 'abyss') { S.sky.lerp(t1.set(W.ambientSky ?? 0x5a3a8a), .7); S.fog.set(W.fogCol ?? 0x140c22); si *= .5; }
    L.sun.color.lerp(S.sun, k); L.sun.intensity += (si - L.sun.intensity) * k; L.hemi.color.lerp(S.sky, k); L.hemi.groundColor.lerp(S.gnd, k); L.hemi.intensity += (ai - L.hemi.intensity) * k; L.sun.castShadow = !W?.indoor;
    U.uSunC.value.copy(L.sun.color).multiplyScalar(L.sun.intensity * .33); U.uRim.value.copy(L.hemi.color).multiplyScalar(.30 + .22 * night + this.auK * .25); U.uNight.value = night; if (W?.water) W.water.sky.value.copy(L.hemi.color).multiplyScalar(.75 * L.hemi.intensity * .6);
    L.sunF = W?.dark || W?.indoor ? 0 : day * (.55 + .45 * vis); L.ambient = W?.indoor || W?.dark ? .06 : clamp(.10 + day * 1.1);
    // sương
    bc.set(b.fog.col); if (!W?.indoor && W?.kind !== 'abyss') S.fog.lerp(bc, .55 * day); if (title) S.fog.set(0x1a2438); U.uFogCol.value.lerp(S.fog, k);
    const cm = G.cam?.mode, lowCam = cm === 'first' ? 6 : cm === 'third' ? 4 : cm === 'angle' ? 2 : 0;
    const zHi = Math.max(0, (G.settings?.zoomLv ?? 3) - 3), F = U.uFogP.value, dens = (W?.indoor ? .034 : b.fog.dens * 1.35 * (wx?.fogK ?? 1)) * (1 + night * .35) * (1 - zHi * .08) * (lowCam >= 4 ? .86 : 1); F.x += (dens - F.x) * k; F.z += ((W?.indoor ? 9 : 13 + zHi * 3.5 + lowCam) - F.z) * k; F.y = .55; F.w = f.y - .4; const fh = W?.indoor ? .10 : clamp(({ swamp: .55, grave: .5, forest: .10, autumn: .16 }[id] ?? .04) * (.55 + night * .6) + ((wx?.fogK ?? 1) - 1) * .22 + smooth(4.5, 6, h) * (1 - smooth(6.5, 8.5, h)) * .18, 0, .8); U.uFogH.value += (fh - U.uFogH.value) * k; U.uCloud.value += (((W?.indoor || title ? 0 : day * .34 * vis)) - U.uCloud.value) * k;
    G.gfx.renderer.setClearColor(U.uFogCol.value, 1);
    if (this.dome) { this.dome.visible = !W?.indoor; if (this.dome.visible) { this.dome.position.copy(G.gfx.camera.position); this.domeU.uTop.value.copy(L.hemi.color).multiplyScalar(title ? .55 : W?.kind === 'abyss' ? .55 : .42 + day * .52); this.domeU.uSunC.value.copy(L.sun.color); } }
    // chỉnh màu
    const t = TONE[id], in_ = W?.indoor; g.exposure += ((s.ex * (in_ ? 1.12 : 1) * (1 + (G.stats?.get('nightsight') ? night * .5 + (in_ ? .35 : 0) : 0))) - g.exposure) * k; g.sat += (((t && !in_ ? t[1] : 1.05) - blood * .05 - (1 - vis) * .10) - g.sat) * k; const q = t && !in_ ? t[0] : [1, 1, 1]; g.gain.r += (q[0] - g.gain.r) * k; g.gain.g += (q[1] - g.gain.g) * k; g.gain.b += (q[2] - g.gain.b) * k; t1.setRGB(.006 + night * .004 + blood * .03, .008 + night * .006, .014 + night * .012); g.lift.lerp(t1, k); g.vig += ((.30 + night * .16 + (in_ ? .12 : 0)) - g.vig) * k; g.haze += (((id === 'ash' || id === 'dunes') && !in_ ? day * .8 + (id === 'ash' ? .4 : 0) : 0) - g.haze) * k; g.bloom += ((.10 + night * .05 + (in_ ? .04 : 0)) - g.bloom) * k;
    // hạt không khí
    const A = this.air, cur = in_ || title ? '' : wx.cur; for (const n in A) A[n].to = 0;
    if (cur === 'rain') A.rain.to = .6; if (cur === 'storm') A.rain.to = 1; if (cur === 'snow') A.snow.to = .7; if (cur === 'blizzard') A.snow.to = 1; if (cur === 'ash') A.ash.to = 1; if (cur === 'sand') A.sand.to = 1; if (G.player && G.build.roofAt?.(G.player.x, G.player.z)) { A.rain.to *= .15; A.snow.to *= .15; } const wet = cur === 'rain' || cur === 'storm';
    if (!in_ && !title) { if (b.fx === 'leaf') A.leaf.to = .8; if (b.fx === 'autumn') A.autumn.to = 1; if (b.fx === 'petal') A.petal.to = .9 * (wet ? .3 : 1); if (b.fx === 'ember') A.ember.to = .9; if (b.fx === 'snow' && !A.snow.to) A.snow.to = .16; if (b.fx === 'dust') A.dust.to = .8; if (b.fx === 'mist') A.mote.to = .4 + night * .6; if (this.auK > .2) A.mote.to = Math.max(A.mote.to, .85 * this.auK); if (!wet && night > .4 && (id === 'swamp' || id === 'forest' || id === 'meadow')) A.firefly.to = id === 'swamp' ? 1 : .55; if (b.fx === 'firefly' && !wet) A.firefly.to = Math.max(A.firefly.to, .3); if (!wet && day > .5 && (id === 'forest' || id === 'autumn' || id === 'swamp')) { A.shaft.to = vis > .9 ? .8 : .2; A.dust.to = Math.max(A.dust.to, .6); } } if (in_) { A.dust.to = .6; if (W.theme === 'fire') A.ember.to = .7; if (W.theme === 'ice') A.snow.to = .15; } if (title) A.firefly.to = .7;
    const wd = U.uWind.value, ws = wd.z; for (const n in A) { const p = A[n]; p.wind.set(wd.x, 0, wd.y).multiplyScalar(n === 'sand' ? 11 : n === 'rain' ? 1 + ws * 7 : n === 'firefly' || n === 'dust' || n === 'mote' ? .08 : .5 + ws * 3.2 * (cur === 'blizzard' ? 2.4 : 1)); p.tick(rdt); }
    const P = U.uPush.value, pl = G.player; for (let i = 0; i < 4; i++) P[i].w = 0; if (pl && W) { P[0].set(pl.x, 0, pl.z, 1.05); let i = 1; for (const e of G.ents?.list ?? []) { if (i > 3) break; if (e === pl || e.level !== W.id || !e.alive) continue; if (Math.abs(e.x - f.x) < 12 && Math.abs(e.z - f.z) < 12) P[i++].set(e.x, 0, e.z, .5 + e.r); } }
  },
});
export default sky;
