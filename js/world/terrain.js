// ĐỊA HÌNH: lưới chia mảnh 32 m, tô màu theo vùng đất bằng ảnh dựng sẵn, cộng lớp phủ động (đường mòn, bóng dưới gốc cây, vết cháy).
import * as THREE from 'three';
import { G } from '../core/g.js';
import { Noise } from '../core/noise.js';
import { clamp } from '../core/util.js';
import { BIOMES, BIOME_LIST } from '../data/biomes.js';
import { patch } from '../engine/materials.js';
const CH = 32, hex = (v) => [v >> 16 & 255, v >> 8 & 255, v & 255];
const TPARS = 'uniform sampler2D tCol, tMix, tCliff, tPath; uniform vec4 uMap; varying vec3 vWPos;\n';
const FRAG = /* glsl */`
vec2 uv = (vWPos.xz - uMap.xy + .5) * uMap.z; vec3 bc = texture2D(tCol, uv).rgb; vec4 mx = texture2D(tMix, uv);
vec3 nA = texture2D(tNoise, vWPos.xz * .019).rgb, nB = texture2D(tNoise, vWPos.zx * .087 + .31).rgb;
#ifdef LITE_SHADER
vec3 nC = nB.gbr;
#else
vec3 nC = texture2D(tNoise, vWPos.xz * .41).rgb;
#endif
vec3 wN0 = inverseTransformDirection(normal, viewMatrix);
bc *= .91 + .17 * smoothstep(.40, .60, nA.g * .55 + nB.r * .45); bc *= .94 + .12 * smoothstep(.35, .65, nC.g);
float speck = smoothstep(.70, .80, nC.b) * .5 + smoothstep(.62, .74, nB.b) * .5; bc *= 1. + speck * .07;
float dirt = smoothstep(.34, .58, mx.r + (nB.g - .5) * .42 + (nC.g - .5) * .16); vec3 pc = texture2D(tPath, uv).rgb * (.90 + .20 * nC.r); pc *= 1. - smoothstep(.66, .78, nC.b) * .13; bc = mix(bc, pc, dirt * .94);
float sl = 1. - wN0.y; float cl = smoothstep(.20, .34, sl + (nB.r - .5) * .16); vec3 cc = texture2D(tCliff, uv).rgb;
#ifdef LITE_SHADER
float st = nA.b;
#else
float st = texture2D(tNoise, vec2(vWPos.x * .03 + vWPos.z * .03, vWPos.y * .16)).g;
#endif
cc *= .72 + .55 * smoothstep(.35, .65, st) + .10 * (nC.r - .5); bc = mix(bc, cc, cl);
float shore = 1. - smoothstep(-.05, .42, vWPos.y + (nB.g - .5) * .30); bc *= 1. - shore * .30; bc = mix(bc, bc * vec3(.55, .74, .80), clamp(-vWPos.y * .55, 0., .8));
bc = mix(bc, vec3(.022, .018, .016) + nC.g * .02, mx.a * .85);
diffuseColor.rgb = bc; float aoK = mx.g;
`;
const NORM = /* glsl */`diffuseColor.rgb *= 1. - uWet * .30 * (1. - cl * .4);`;
const OUT = /* glsl */`
{ vec3 vd = normalize(cameraPosition - vWPos); outgoingLight = reflectedLight.directDiffuse * cloudSh(vWPos) * mix(.55, 1., aoK) + reflectedLight.indirectDiffuse * mix(.42, 1., aoK);
  if (uWet > .02) { float pud = smoothstep(.55, .68, nA.r * .5 + nB.g * .5 - sl * 2.) * uWet; vec3 h = normalize(vd + uSunW); outgoingLight = mix(outgoingLight, uRim * 1.5 + uSunC * pow(saturate(dot(vec3(0., 1., 0.), h)), 120.) * 1.2, pud * .45); outgoingLight += uSunC * pow(saturate(dot(wN0, h)), 30.) * uWet * .10; }
  outgoingLight = fogApply(outgoingLight, vWPos); }
#include <opaque_fragment>`;
export class Terrain {
  constructor(level) {
    this.level = level; const { n } = level; this.noise = new Noise(77); this.build(); const map = new THREE.Vector4(level.x0, level.z0, 1 / n, level.size); this.u = { tCol: { value: this.tCol }, tMix: { value: this.tMix }, tCliff: { value: this.tCliff }, tPath: { value: this.tPath }, uMap: { value: map }, tTip: { value: this.tTip }, tWat: { value: this.tWat }, tH: { value: this.tH } };
    this.mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: 'terrain', wrap: .12, uniforms: this.u, vertPars: 'varying vec3 vWPos;\n', vertProj: 'vec4 wPos = modelMatrix * vec4(transformed, 1.); vWPos = wPos.xyz; vec4 mvPosition = viewMatrix * wPos; gl_Position = projectionMatrix * mvPosition;', fragPars: TPARS, fragColor: '', fragNormal: FRAG + NORM, fragOut: OUT });
    this.syncQ = () => { this.mat.defines = G.gfx.q.shaderLite ? { LITE_SHADER: '' } : {}; this.mat.needsUpdate = true; }; this.syncQ(); this.off = G.bus.on('quality', this.syncQ);
    this.group = new THREE.Group(); level.group.add(this.group); this.chunks();
  }
  tex(data, n, o = {}) { const t = new THREE.DataTexture(data, n, n, o.format ?? THREE.RGBAFormat, o.type ?? THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
  build() {
    const L = this.level, n = L.n, N = this.noise, col = new Uint8Array(n * n * 4), mix = this.mix = new Uint8Array(n * n * 4), B = BIOME_LIST.map((b) => BIOMES[b]), A = B.map((b) => hex(b.col.a)), Bc = B.map((b) => hex(b.col.b)), dens = B.map((b) => b.grass?.dens ?? 0), beach = BIOME_LIST.indexOf('beach'), snow = BIOME_LIST.indexOf('snow'), ash = BIOME_LIST.indexOf('ash');
    const at = (x, z) => L.bio[clamp(z | 0, 0, n - 1) * n + clamp(x | 0, 0, n - 1)], O = [[0, 0], [2.6, .7], [-2.2, 1.6], [.8, -2.7], [-1.3, -2], [4.6, -2.4], [-4.7, -1], [1.7, 4.8], [-2.4, 4.4]];
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const k = z * n + x, i = k * 4, w1 = N.s2(x * .06, z * .06) * 3, w2 = N.s2(x * .06 + 40, z * .06 - 9) * 3, v = clamp(.5 + N.fbm(x * .02, z * .02, 3) * .9); let r = 0, g = 0, b = 0, d = 0;
      for (const [ox, oz] of O) { const e = at(x + ox + w1, z + oz + w2), a = A[e], c = Bc[e]; r += a[0] + (c[0] - a[0]) * v; g += a[1] + (c[1] - a[1]) * v; b += a[2] + (c[2] - a[2]) * v; d += dens[e]; }
      const m = 1 / O.length; col[i] = r * m; col[i + 1] = g * m; col[i + 2] = b * m; col[i + 3] = 255; const h = L.h[k], e = L.bio[k];
      if (h < .55 && e !== snow && e !== ash && e !== beach) { const t = clamp((.55 - h) / .6) * .75, s = e === 5 ? [84, 82, 56] : [214, 190, 138]; for (let q = 0; q < 3; q++) col[i + q] += (s[q] - col[i + q]) * t; }
      const sl = x > 0 && z > 0 && x < n - 1 && z < n - 1 ? Math.hypot(L.h[k + 1] - L.h[k - 1], L.h[k + n] - L.h[k - n]) / 2 : 0; mix[i] = L.roads[k]; mix[i + 1] = 255; mix[i + 2] = 255 * clamp(d * m * (h > .28 ? 1 : h > .05 ? .35 : 0) * (1 - clamp(sl * 1.6 - .5)) * (1 - L.roads[k] / 200)); mix[i + 3] = 0;
    }
    this.tCol = this.tex(col, n, { srgb: true }); this.tMix = this.tex(mix, n); this.den = new Uint8Array(n * n); this.cutN = new Uint8Array(n * n); for (let k = 0; k < n * n; k++) this.den[k] = mix[k * 4 + 2];
    const M = 96, f = n / M, low = (pickCol, alpha) => { const d = new Uint8Array(M * M * 4); for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) { const e = at((x + .5) * f, (z + .5) * f), c = hex(pickCol(B[e], BIOME_LIST[e])), i = (z * M + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = alpha ? alpha(BIOME_LIST[e]) : 255; } return this.tex(d, M, { srgb: !alpha }); };
    this.tCliff = low((b) => b.col.cliff); this.tPath = low((b) => b.col.path); this.tTip = low((b) => b.grass?.tip ?? b.col.a);
    this.tWat = low((b, id) => ({ swamp: 0x3c4a2c, snow: 0x3f7f9f, ash: 0xff5a14, grave: 0x34505a, autumn: 0x2f6f74, dunes: 0x2a93a0, beach: 0x1f9fb0, sea: 0x1583a6 }[id] ?? 0x2a86a0), (id) => (id === 'ash' ? 255 : 0));
    const hf = new Uint16Array(n * n); for (let i = 0; i < hf.length; i++) hf[i] = THREE.DataUtils.toHalfFloat(L.h[i]); this.tH = this.tex(hf, n, { format: THREE.RedFormat, type: THREE.HalfFloatType });
  }
  chunks() {
    const L = this.level, n = L.n, h = L.h, V = CH + 1; for (let cz = 0; cz < n - 1; cz += CH) for (let cx = 0; cx < n - 1; cx += CH) {
      const pos = new Float32Array(V * V * 3), nor = new Int8Array(V * V * 4), idx = new Uint16Array(CH * CH * 6); let lo = 1e9, hi = -1e9, p = 0;
      for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) { const gx = Math.min(n - 1, cx + x), gz = Math.min(n - 1, cz + z), k = gz * n + gx, i = z * V + x, y = h[k]; pos[i * 3] = L.x0 + gx; pos[i * 3 + 1] = y; pos[i * 3 + 2] = L.z0 + gz; if (y < lo) lo = y; if (y > hi) hi = y; const dx = h[k + (gx < n - 1 ? 1 : 0)] - h[k - (gx > 0 ? 1 : 0)], dz = h[k + (gz < n - 1 ? n : 0)] - h[k - (gz > 0 ? n : 0)], l = 127 / Math.hypot(dx, 2, dz); nor[i * 4] = -dx * l; nor[i * 4 + 1] = 2 * l; nor[i * 4 + 2] = -dz * l; }
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) { const a = z * V + x, b = a + 1, c = a + V, d = c + 1, H = (q) => pos[q * 3 + 1]; if (Math.abs(H(a) - H(d)) <= Math.abs(H(b) - H(c))) { idx[p++] = a; idx[p++] = c; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = b; } else { idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d; } }
      if (hi < -3.2) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); const s = CH / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(L.x0 + cx + s, (lo + hi) / 2, L.z0 + cz + s), Math.hypot(s, s, (hi - lo) / 2)); g.boundingBox = new THREE.Box3(new THREE.Vector3(L.x0 + cx, lo, L.z0 + cz), new THREE.Vector3(L.x0 + cx + CH, hi, L.z0 + cz + CH));
      const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.castShadow = hi - lo > 2.5; m.matrixAutoUpdate = false; this.group.add(m);
    }
  }
  /** Tô lớp phủ: dirt/burn cộng dồn 0..1, ao 0..1 (1 = tối nhất), grass: false để dọn cỏ. */
  paint(x, z, r, o) {
    const L = this.level, n = L.n, d = this.mix, x0 = Math.max(0, Math.floor(x - L.x0 - r)), x1 = Math.min(n - 1, Math.ceil(x - L.x0 + r)), z0 = Math.max(0, Math.floor(z - L.z0 - r)), z1 = Math.min(n - 1, Math.ceil(z - L.z0 + r));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const q = Math.hypot(i + L.x0 - x, j + L.z0 - z) / r; if (q > 1) continue; const f = 1 - q * q, k = (j * n + i) * 4; if (o.dirt) d[k] = Math.max(d[k], 255 * o.dirt * f); if (o.ao) d[k + 1] = Math.min(d[k + 1], 255 * (1 - o.ao * f)); if (o.grass === false) { const kk = k >> 2; this.den[kk] = Math.min(this.den[kk], 255 * q * q); d[k + 2] = this.cutN[kk] ? 0 : this.den[kk]; } if (o.burn != null) d[k + 3] = clamp(o.burn > 0 ? Math.max(d[k + 3], 255 * o.burn * f) : d[k + 3] * (1 - f), 0, 255); }
    this.dirty = true;
  }
  /** Dọn cỏ dưới công trình (hình chữ nhật xoay, nửa cạnh hx hz); on=false trả cỏ lại. */
  cut(x, z, hx, hz, yaw, on) { const L = this.level, n = L.n, d = this.mix, c = Math.cos(yaw), s = Math.sin(yaw), mA = Math.abs(c * s) * .65 + .05, R = Math.hypot(hx, hz) + mA + .1, i0 = Math.max(0, Math.floor(x - R - L.x0)), i1 = Math.min(n - 1, Math.ceil(x + R - L.x0)), j0 = Math.max(0, Math.floor(z - R - L.z0)), j1 = Math.min(n - 1, Math.ceil(z + R - L.z0)); let m = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i + L.x0 - x, dz = j + L.z0 - z, a = dx * c - dz * s, b = dx * s + dz * c; if (Math.abs(a) > hx + mA || Math.abs(b) > hz + mA) continue; const k = j * n + i; this.cutN[k] = on ? Math.min(255, this.cutN[k] + 1) : Math.max(0, this.cutN[k] - 1); d[k * 4 + 2] = this.cutN[k] ? 0 : this.den[k]; m++; } if (m) this.dirty = true; return m; }
  update() { if (this.dirty) { this.dirty = false; this.tMix.needsUpdate = true; } }
  dispose() { this.off?.(); this.group.traverse((o) => o.geometry?.dispose()); this.mat.dispose(); for (const t of [this.tCol, this.tMix, this.tCliff, this.tPath, this.tTip, this.tWat, this.tH]) t.dispose(); this.group.removeFromParent(); }
}
