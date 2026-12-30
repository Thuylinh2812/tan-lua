// CỎ: hàng chục nghìn bụi cỏ dựng hoàn toàn trên GPU, cuộn theo tiêu điểm máy quay, ngả theo gió và rẽ ra khi có người đi qua.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { RNG } from '../core/rng.js';
import { patch } from '../engine/materials.js';
const PARS = 'attribute vec4 iOff; attribute float aT; uniform sampler2D tH, tMix, tCol, tTip; uniform vec4 uMap; uniform float uArea, uFarDen; uniform vec4 uPush[4]; varying vec3 vWPos, vG, vTip; varying float vT, vR, vH;\n';
const PROJ = /* glsl */`
vec2 q = uFocus.xz + mod(iOff.xy * uArea - uFocus.xz + uArea * .5, uArea) - uArea * .5; vec2 uv = (q - uMap.xy + .5) * uMap.z; vec4 mx = texture2D(tMix, uv); float den = mx.b;
float patchN = texture2D(tNoise, q * .024).g; den *= .45 + 1.1 * smoothstep(.34, .60, patchN); float e = distance(q, uFocus.xz) / (uArea * .5), lod = mix(1., uFarDen, smoothstep(.24, .82, e)), keep = step(iOff.z, den * lod) * smoothstep(1., .86, e) * step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
float hS = keep * (.55 + .75 * iOff.w) * (.75 + .55 * patchN) * mix(.65, 1., smoothstep(.1, .8, mx.b));
vec4 wPos = vec4(q.x, 0., q.y, 1.), mvPosition = vec4(0., 0., 0., 1.);
if (hS < .01) {
  vWPos = wPos.xyz; vT = 0.; vR = 0.; vH = 0.; vG = vec3(0.); vTip = vec3(0.); gl_Position = vec4(2., 2., 2., 1.);
} else {
  // xoay bụi cỏ lệch theo hướng máy quay (±1.4 rad ngẫu nhiên) thay vì góc ngẫu nhiên thuần, để FrontSide không bị ẩn nửa số bụi khi xoay camera
  float camA = atan(cameraPosition.x - q.x, cameraPosition.z - q.y), a = camA + (iOff.w - .5) * 2.8; mat2 rt = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec3 b = transformed; b.xz = rt * b.xz * (.6 + .4 * hS); b.y *= hS; float gy = texture2D(tH, uv).r; wPos = vec4(q.x + b.x, gy + b.y, q.y + b.z, 1.);
  vec3 w = windAt(vec3(q.x, gy, q.y), iOff.w) * aT * aT * hS * 1.15; vec2 ps = vec2(0.); for (int i = 0; i < 4; i++) { vec2 d = q - uPush[i].xz; float l = length(d), r = uPush[i].w; if (r > 0. && l < r) ps += d / max(l, .05) * (1. - l / r) * .75; }
  w.xz += ps * aT * hS; w.y -= dot(w.xz, w.xz) * .55 * aT; wPos.xyz += w; vWPos = wPos.xyz; vT = aT; vR = iOff.w; vH = smoothstep(.35, 1.05, hS); vG = texture2D(tCol, uv).rgb; vTip = texture2D(tTip, (q - uMap.xy) / uMap.w).rgb;
  mvPosition = viewMatrix * wPos; gl_Position = projectionMatrix * mvPosition;
}
`;
export class Grass {
  constructor(level, terrain) {
    this.level = level; this.u = { ...terrain.u, uArea: { value: 46 }, uFarDen: { value: 1 } }; this.mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.FrontSide }), { key: 'grass', wrap: .5, uniforms: this.u, vertPars: PARS, vertProj: PROJ, vertNormal: 'vec3 objectNormal = vec3(0., 1., 0.);',
      fragPars: 'varying vec3 vWPos, vG, vTip; varying float vT, vR, vH;\n', fragColor: 'vec3 gc = mix(vG * mix(.94, .64 + .1 * vR, vH), mix(vG * 1.12, vTip, .62) * (.86 + .3 * vR), vT * vT * .6 + vT * .4); diffuseColor.rgb = gc;', fragNormal: 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); diffuseColor.rgb *= 1. - uWet * .18;',
      fragOut: '{ vec3 vd = normalize(cameraPosition - vWPos); float tr = pow(saturate(dot(-vd, uSunW) * .5 + .5), 3.) * vT; float cs = cloudSh(vWPos); outgoingLight = reflectedLight.directDiffuse * cs * (.80 + .35 * vT) + reflectedLight.indirectDiffuse * (.55 + .5 * vT) + diffuseColor.rgb * uSunC * tr * .22 * cs; outgoingLight = fogApply(outgoingLight, vWPos); }\n#include <opaque_fragment>' });
    this.build(); this.off = G.bus.on('quality', () => this.build());
  }
  build() {
    this.mesh?.geometry.dispose(); this.mesh?.removeFromParent(); this.u.uArea.value = G.gfx.q.grassArea ?? 46; this.u.uFarDen.value = G.gfx.q.grassFar ?? 1; this.mat.defines = G.gfx.q.shaderLite ? { LITE_SHADER: '' } : {}; this.mat.needsUpdate = true;
    const r = new RNG(5), B = 4, wK = G.gfx.quality <= 1 ? 1.2 : 1, pos = [], T = [], idx = []; for (let i = 0; i < B; i++) { const a = i / B * 6.283 + r.range(-.5, .5), c = Math.cos(a), s = Math.sin(a), d = r.range(.05, .20), w = r.range(.045, .075) * wK, h = r.range(.38, .68), le = r.range(.08, .24), n = pos.length / 3; const P = (u, y, o, t) => { pos.push(c * (d + o) - s * u, y, s * (d + o) + c * u); T.push(t); }; P(-w, 0, 0, 0); P(w, 0, 0, 0); P(-w * .72, h * .55, le * .35, .55); P(w * .72, h * .55, le * .35, .55); P(0, h, le, 1); idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4); }
    const N = Math.round(21000 * G.gfx.q.grass), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); g.setIndex(idx); const o = new Float32Array(N * 4); for (let i = 0; i < N; i++) { o[i * 4] = r.next(); o[i * 4 + 1] = r.next(); o[i * 4 + 2] = r.next() * .97 + .03; o[i * 4 + 3] = r.next(); } g.setAttribute('iOff', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = N;
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = G.gfx.quality > 1; this.level.group.add(this.mesh);
  }
  dispose() { this.off(); this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}
