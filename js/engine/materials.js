// VẬT LIỆU dùng chung: MeshLambert được vá thêm gió, rìa sáng, AO, tuyết, ướt, tan biến, mờ khi che người chơi, sương mù.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { RNG } from '../core/rng.js';

// Ảnh nhiễu lặp lại 256²: r mịn, g vừa, b thô, a ngẫu nhiên từng điểm.
function noiseTexture() {
  const N = 256, r = new RNG(9173), d = new Uint8Array(N * N * 4), oct = (cells) => { const g = Float32Array.from({ length: cells * cells }, () => r.next()); return (x, y) => { const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, s = f * f * (3 - 2 * f), t = h * h * (3 - 2 * h), at = (a, b) => g[((b % cells) * cells) + (a % cells)]; return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; }; };
  const a = [oct(4), oct(8), oct(16), oct(32), oct(64)], mix = (x, y, w) => { let s = 0, m = 0; w.forEach((k, i) => { s += k * a[i](x, y); m += k; }); return s / m; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; d[i] = 255 * mix(x, y, [1, .6, .35, .2, .1]); d[i + 1] = 255 * mix(x, y, [0, .4, 1, .7, .4]); d[i + 2] = 255 * mix(x, y, [0, 0, .2, .8, 1]); d[i + 3] = 255 * r.next(); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), V4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);
export const U = {
  uTime: { value: 0 }, uWind: { value: V4(.8, .6, .3, 0) }, uFocus: { value: V3() }, uOcc: { value: V4(0, 0, 0, 0) }, uWet: { value: 0 }, uFogCol: { value: new THREE.Color(.7, .8, .8) }, uFogP: { value: V4(.012, .5, 14, 0) }, uFogH: { value: 0 },
  uSunW: { value: V3(.4, .8, .3) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uRim: { value: new THREE.Color(.2, .25, .3) }, uHi: { value: V4(0, 0, 0, 0) }, tNoise: { value: null }, uPush: { value: [V4(), V4(), V4(), V4()] }, uNight: { value: 0 }, uCloud: { value: 0 },
};
export const COMMON = /* glsl */`
uniform float uTime, uWet, uFogH, uNight, uCloud; uniform vec4 uWind, uOcc, uFogP, uHi; uniform vec3 uFocus, uFogCol, uSunW, uSunC, uRim; uniform sampler2D tNoise;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 windAt(vec3 w, float ph){
  float g = texture2D(tNoise, w.xz * .013 - uWind.xy * uTime * .03).r;
  float s = sin(uTime * (1.5 + uWind.z) + ph * 6.283 + dot(w.xz, vec2(.33, .27)));
  float a = uWind.z * (g * 1.5 - .25) + .10;
  return vec3(uWind.x * a, 0., uWind.y * a) * (.72 + .28 * s) + vec3(s * .05, sin(uTime * 2.1 + w.x + ph * 4.) * .035, cos(uTime * 1.7 + w.z + ph * 9.) * .05) * (.5 + uWind.z);
}
float cloudSh(vec3 w){
#ifdef LITE_SHADER
  return 1. - uCloud * smoothstep(.40, .62, texture2D(tNoise, w.xz * .0045 + uWind.xy * uTime * .0035).r);
#else
  return 1. - uCloud * smoothstep(.40, .62, texture2D(tNoise, w.xz * .0042 + uWind.xy * uTime * .0035).r * .7 + texture2D(tNoise, w.xz * .011 + uTime * .004).g * .3);
#endif
}
vec3 fogApply(vec3 c, vec3 w){
  float d = max(0., distance(w.xz, uFocus.xz) - uFogP.z), f = 1. - exp(-pow(d * uFogP.x, 1.5));
  if (uFogH > .005) {
#ifdef LITE_SHADER
    float n = texture2D(tNoise, w.xz * .012 + vec2(uTime * .0045, uTime * .003)).r;
    f += uFogH * smoothstep(.25, .85, n) * exp(-max(0., w.y - uFogP.w) * uFogP.y);
#else
    float n = texture2D(tNoise, w.xz * .011 + vec2(uTime * .0045, uTime * .003)).r, m = texture2D(tNoise, w.xz * .031 - vec2(uTime * .006, 0.)).g;
    f += uFogH * smoothstep(.25, .85, n * .65 + m * .35) * exp(-max(0., w.y - uFogP.w) * uFogP.y);
#endif
  }
  return mix(c, uFogCol, clamp(f, 0., .96));
}
`;
// Bớt gắt: khuếch tán quấn quanh cho cảm giác mềm như đất nặn.
const LAMBERT = /* glsl */`
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
#define uWrapK WRAP
void RE_Direct_Lambert(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  float nl = saturate((dot(geometryNormal, directLight.direction) + uWrapK) / (1. + uWrapK)); nl *= mix(nl, 1., .55);
  reflectedLight.directDiffuse += nl * directLight.color * BRDF_Lambert(material.diffuseColor);
}
void RE_IndirectDiffuse_Lambert(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert(material.diffuseColor);
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
const OCC = /* glsl */`
#ifdef OCCLUDE
if (uOcc.w > 0. && vWPos.y > uOcc.y + .9) {
  vec3 ab = uOcc.xyz + vec3(0., 1.1, 0.) - cameraPosition, ap = vWPos - cameraPosition; float t = dot(ap, ab) / dot(ab, ab);
  if (t < .975) { float r = length(ap - ab * t), k = smoothstep(uOcc.w, uOcc.w * .45, r) * .86; vec2 p = mod(floor(gl_FragCoord.xy), 4.); float b = mod(p.x * 4. + p.y * 10. + mod(p.x * p.y, 4.) * 5., 16.) / 16. + .03; if (b < k) discard; }
}
#endif
`;
const VERT_PARS = /* glsl */`
attribute vec3 color; attribute vec4 aux; varying vec3 vCol, vWPos, vTintC; varying vec4 vAux, vFx; varying float vHi;
#ifdef USE_INSTANCING
attribute vec3 iTint; attribute vec4 iData;
#else
uniform vec3 uITint; uniform vec4 uIData;
#define iTint uITint
#define iData uIData
#endif
#ifdef ATLAS
attribute vec2 auv; varying vec2 vAuv;
#endif
`;
const VERT_PROJ = /* glsl */`
vec4 wPos = vec4(transformed, 1.); vec4 org = vec4(0., 0., 0., 1.);
#ifdef USE_INSTANCING
wPos = instanceMatrix * wPos; org = instanceMatrix * org;
#endif
wPos = modelMatrix * wPos; org = modelMatrix * org;
#ifndef USE_SKINNING
float ph = iData.x; vec3 sway = windAt(org.xyz, ph) * aux.x * aux.x; sway.y -= dot(sway.xz, sway.xz) * .25;
float sh = iData.z; sway += vec3(sin(uTime * 46. + ph * 20.), 0., cos(uTime * 41.)) * sh * .11 * (.25 + aux.x + max(0., wPos.y - org.y) * .12);
wPos.xyz += sway;
#ifndef DISSOLVE
if (iData.w > .001) wPos.xyz = mix(wPos.xyz, org.xyz, smoothstep(0., 1., iData.w));
#endif
#endif
#ifdef ATLAS
vAuv = auv;
#endif
vWPos = wPos.xyz; vAux = aux; vCol = pow(color, vec3(2.2)); vTintC = iTint; vFx = iData; vHi = (1. - step(.2, distance(org.xz, uHi.xz))) * uHi.w;
vec4 mvPosition = viewMatrix * wPos; gl_Position = projectionMatrix * mvPosition;
`;
const FRAG_PARS = /* glsl */`
varying vec3 vCol, vWPos, vTintC; varying vec4 vAux, vFx; varying float vHi; uniform vec3 uGlowC; uniform float uGlowI;
#ifdef CHAR
uniform vec4 uFlash; uniform vec4 uTintC; uniform vec4 uEmit; uniform float uDissolve, uLook, uFade; uniform float uBright;
#endif
#ifdef ATLAS
uniform sampler2D tAtlas; varying vec2 vAuv;
#endif
`;
const FRAG_COLOR = /* glsl */`
vec3 bc = vCol; float snowK = vFx.y;
#ifdef ATLAS
bc *= texture2D(tAtlas, vAuv).rgb;
#endif
{ float lum = dot(bc, vec3(.3, .59, .11)); if (vAux.z > .01 && vTintC.r + vTintC.g + vTintC.b > .001) { vec3 tc = vTintC * (.55 + lum * 2.4); bc = mix(bc, tc, vAux.z); } }
#ifdef CHAR
bc *= uBright; bc = mix(bc, uTintC.rgb * (.35 + dot(bc, vec3(.3, .59, .11)) * 1.5), uTintC.a);
#endif
#ifdef DISSOLVE
#ifdef CHAR
float dis = uDissolve;
#else
float dis = vFx.w;
#endif
float dn = 0.;
if (dis > .001) { vec3 q = vWPos * 2.3; dn = texture2D(tNoise, q.xy * .21 + q.z * .13).g * .6 + texture2D(tNoise, q.zy * .33).b * .4; dn = smoothstep(.18, .82, dn); if (dn < dis) discard; }
#endif
diffuseColor.rgb = bc;
`;
const FRAG_SNOW = /* glsl */`
vec3 wN = inverseTransformDirection(normal, viewMatrix);
if (snowK > .01) { float sn = smoothstep(.62 - snowK * .5, .86 - snowK * .42, wN.y + (texture2D(tNoise, vWPos.xz * .35).g - .5) * .35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .87, .94), sn * min(1., snowK * 1.4)); }
diffuseColor.rgb *= 1. - uWet * .24 * (1. - vAux.w);
`;
const FRAG_OUT = /* glsl */`
{
  float ao = vAux.y; vec3 vd = normalize(cameraPosition - vWPos); float fres = 1. - saturate(dot(wN, vd));
  outgoingLight = reflectedLight.directDiffuse * cloudSh(vWPos) * mix(.72, 1., ao) + reflectedLight.indirectDiffuse * ao + totalEmissiveRadiance;
  float rim = pow(fres, 3.2) * (.35 + .65 * saturate(wN.y + .35)); outgoingLight += uRim * rim * (.35 + diffuseColor.rgb);
  float gl = vAux.w; vec3 gc = mix(diffuseColor.rgb, uGlowC, step(.001, uGlowC.r + uGlowC.g + uGlowC.b) * .75); outgoingLight += gc * gl * uGlowI * (3.2 + .7 * sin(uTime * 2.6 + vFx.x * 40. + vWPos.x));
  if (uWet > .02) { vec3 h = normalize(vd + uSunW); outgoingLight += uSunC * pow(saturate(dot(wN, h)), 42.) * uWet * .35 + uRim * uWet * fres * fres * .6; }
  if (vHi > .01) outgoingLight += vec3(1., .78, .42) * (.10 + pow(fres, 1.6) * 1.1) * vHi * (.8 + .2 * sin(uTime * 6.));
#ifdef DISSOLVE
  if (dis > .001) { float e = 1. - smoothstep(dis, dis + .10, dn); outgoingLight += vec3(1., .42, .10) * e * 5.; }
#endif
#ifdef CHAR
  if (uLook > .5 && uLook < 1.5) { float sm = texture2D(tNoise, vec2(vWPos.x + vWPos.z, vWPos.y * .8 - uTime * .5) * .23).g; outgoingLight = vec3(.012, .010, .022) + vec3(.38, .22, .85) * pow(fres, 2.2) * (.55 + sm) * 1.15 + gc * gl * 5.; }
  else if (uLook > 1.5 && uLook < 2.5) outgoingLight = mix(outgoingLight, vec3(.45, .72, .95) * (.25 + dot(outgoingLight, vec3(.45))), .6) + vec3(.35, .65, 1.) * pow(fres, 2.) * .9;
  else if (uLook > 2.5 && uLook < 3.5) outgoingLight += vec3(1., .32, .06) * (pow(fres, 2.) * 1.5 + smoothstep(.55, .8, texture2D(tNoise, vWPos.xy * .4 + uTime * .06).g) * .9);
  else if (uLook > 3.5) outgoingLight += vec3(1., .72, .22) * pow(fres, 2.) * (1.1 + .4 * sin(uTime * 4.));
  outgoingLight += uEmit.rgb * uEmit.a * (.35 + pow(fres, 1.5) * 1.4); outgoingLight = mix(outgoingLight, uFlash.rgb * 1.9, uFlash.a);
#endif
  outgoingLight = fogApply(outgoingLight, vWPos);
}
#include <opaque_fragment>
`;
/** Vá một MeshLambertMaterial. o: {wrap, vertPars, vertBegin, vertProj, fragPars, fragColor, fragNormal, fragOut, uniforms, key} */
export function patch(mat, o) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms ?? {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COMMON + (o.vertPars ?? VERT_PARS)).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vertBegin ?? '')).replace('#include <project_vertex>', o.vertProj ?? VERT_PROJ).replace('#include <worldpos_vertex>', 'vec4 worldPosition = wPos;');
    if (o.vertNormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', o.vertNormal);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (o.fragPars ?? FRAG_PARS)).replace('#include <lights_lambert_pars_fragment>', LAMBERT.replace('WRAP', (o.wrap ?? .22).toFixed(3)))
      .replace('#include <color_fragment>', OCC + (o.fragColor ?? FRAG_COLOR)).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.fragNormal ?? FRAG_SNOW)).replace('#include <opaque_fragment>', o.fragOut ?? FRAG_OUT).replace('#include <fog_fragment>', '');
  };
  mat.customProgramCacheKey = () => o.key; return mat;
}
const singleU = () => ({ uITint: { value: V3() }, uIData: { value: V4() }, uGlowC: { value: new THREE.Color(0, 0, 0) }, uGlowI: { value: 1 } });
const LOOKS = { shadow: 1, frost: 2, ember: 3, elite: 4 };
const mat = {
  u: U, LOOKS,
  singles: new Set(),
  _defs(wantOcc, dissolve) { const d = {}; if (wantOcc && G.settings?.occlude !== false) d.OCCLUDE = ''; if (G.gfx?.q?.shaderLite) d.LITE_SHADER = ''; if (dissolve) d.DISSOLVE = ''; return d; },
  syncDefines() {
    if (this.prop) { this.prop.defines = this._defs(true, false); this.prop.needsUpdate = true; }
    for (const m of this.singles) { m.defines = this._defs(m.userData.wantOcc, m.userData.dissolve); m.needsUpdate = true; }
    const lite = !!G.gfx?.q?.shaderLite;
    for (const m of this.charPool.values()) { const has = 'LITE_SHADER' in (m.defines ?? {}); if (has !== lite) { if (lite) m.defines.LITE_SHADER = ''; else delete m.defines.LITE_SHADER; m.needsUpdate = true; } }
  },
  setup() {
    U.tNoise.value = noiseTexture();
    this.propU = singleU(); this.prop = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: 'prop', uniforms: this.propU }); this.prop.defines = this._defs(true, false);
    this.ghostOk = this.ghost(0x7dff9a); this.ghostBad = this.ghost(0xff6a5a);
    G.bus.on('quality', () => this.syncDefines());
    G.bus.on('settings', ({ k }) => { if (k === 'occlude') this.syncDefines(); });
  },
  /** Bản riêng cho một vật: tint, glow (màu), glowI, snow, ghost, occlude */
  single(o = {}) { const u = singleU(); if (o.tint != null) { const c = new THREE.Color(o.tint); u.uITint.value.set(c.r, c.g, c.b); } if (o.glow != null) u.uGlowC.value.set(o.glow); u.uGlowI.value = o.glowI ?? 1; u.uIData.value.set(o.phase ?? Math.random(), o.snow ?? 0, 0, o.dissolve ?? 0); const m = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side: o.double ? THREE.DoubleSide : THREE.FrontSide }), { key: 'prop1', uniforms: u }); m.userData.u = u; m.userData.wantOcc = o.occlude !== false; m.userData.dissolve = !!o.dissolve; m.defines = this._defs(m.userData.wantOcc, m.userData.dissolve); this.singles.add(m); const d = m.dispose.bind(m); m.dispose = () => { this.singles.delete(m); d(); }; return m; },
  ghost(col) { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, c: { value: new THREE.Color(col) } }, vertexShader: 'varying vec3 n,w;void main(){n=normalize(mat3(modelMatrix)*normal);vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'uniform vec3 c;uniform float uTime;varying vec3 n,w;void main(){vec3 v=normalize(cameraPosition-w);float f=pow(1.-abs(dot(n,v)),1.5);float s=.5+.5*sin(w.y*26.-uTime*5.);gl_FragColor=vec4(c*(.55+f*1.3),.34+f*.5+s*.08);}' }); return m; },
  char(o = {}) {
    const u = { ...singleU(), uFlash: { value: V4(1, 1, 1, 0) }, uTintC: { value: V4(1, 1, 1, 0) }, uEmit: { value: V4(0, 0, 0, 0) }, uDissolve: { value: 0 }, uLook: { value: 0 }, uFade: { value: 1 }, uBright: { value: o.bright ?? 1 } };
    const m = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: o.atlas ? 'charA' : 'char', uniforms: u, wrap: .3 }); const d = o.atlas ? { CHAR: '', ATLAS: '' } : { CHAR: '' }; if (G.gfx?.q?.shaderLite) d.LITE_SHADER = ''; m.defines = d; if (o.atlas) u.tAtlas = { value: o.atlas }; m.userData.u = u; return m;
  },
  /** Bản DÙNG CHUNG cho nhân vật chưa có hiệu ứng riêng (flash/tint/glow/dissolve/look) — giảm số vật liệu khi có nhiều nhân vật giống nhau. Không được sửa trực tiếp uniform của bản này. */
  charPool: new Map(),
  charShared(o = {}) { const k = (o.atlas ? 'A' : 'B') + ':' + (o.bright ?? 1); let m = this.charPool.get(k); if (!m) this.charPool.set(k, m = this.char(o)); return m; },
};
G.mat = mat; export default mat;
