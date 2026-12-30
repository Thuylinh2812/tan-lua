// HẬU KỲ: bộ đệm HDR có khử răng cưa, toả sáng nhiều tầng, xoá phông kiểu mô hình thu nhỏ, chỉnh màu, viền tối.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { U } from './materials.js';
const VS = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const DOWN = `uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 k(vec2 o){ vec3 c = texture2D(t, v + o * px).rgb; if (first > .5) { c = min(c, vec3(24.)); c /= 1. + max(c.r, max(c.g, c.b)) * .12; } return c; }
void main(){ vec3 c = k(vec2(0.)) * 4. + k(vec2(-1.)) + k(vec2(1.)) + k(vec2(1., -1.)) + k(vec2(-1., 1.)); gl_FragColor = vec4(c / 8., 1.); }`;
const UP = `uniform sampler2D t, b; uniform vec2 px; uniform float w, bw;
void main(){ vec3 c = texture2D(t, v + vec2(-2., 0.) * px).rgb + texture2D(t, v + vec2(2., 0.) * px).rgb + texture2D(t, v + vec2(0., -2.) * px).rgb + texture2D(t, v + vec2(0., 2.) * px).rgb;
c += 2. * (texture2D(t, v + vec2(-1., 1.) * px).rgb + texture2D(t, v + vec2(1., 1.) * px).rgb + texture2D(t, v + vec2(1., -1.) * px).rgb + texture2D(t, v + vec2(-1., -1.) * px).rgb); gl_FragColor = vec4(c / 12. * w + (bw > 0. ? texture2D(b, v).rgb : vec3(0.)), 1.); }`;
const FINAL = `uniform sampler2D tS, tB, tD, tN; uniform vec4 uG, uV, uFl, uTi; uniform vec3 uLift, uGain; uniform float uFade, uT, uAsp, uHaze, uHurt, uDark, uFx; uniform vec2 uPx;
vec3 gt(vec3 x){ const float P = 1., a = 1.04, m = .24, l = .42, c = 1.22, b = 0.; float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1), CP = -C2 / P;
  vec3 w0 = 1. - smoothstep(0., m, x), w2 = step(m + l0, x), w1 = 1. - w0 - w2; vec3 T = m * pow(max(x, 0.) / m, vec3(c)) + b, S = P - (P - S1) * exp(CP * (x - S0)), L = m + a * (x - m); return T * w0 + L * w1 + S * w2; }
vec3 smp(vec2 u){
#ifdef FXAA
  vec3 m = texture2D(tS, u).rgb, a = texture2D(tS, u + uPx * vec2(-.5, -1.)).rgb, b = texture2D(tS, u + uPx * vec2(1., -.5)).rgb, c = texture2D(tS, u + uPx * vec2(.5, 1.)).rgb, d = texture2D(tS, u + uPx * vec2(-1., .5)).rgb;
  const vec3 L = vec3(.3, .59, .11); float lm = dot(m, L), la = dot(a, L), lb = dot(b, L), lc = dot(c, L), ld = dot(d, L), hi = max(lm, max(max(la, lb), max(lc, ld))), lo = min(lm, min(min(la, lb), min(lc, ld))); return hi - lo > max(.04, hi * .14) ? (m * 2. + a + b + c + d) / 6. : m;
#else
  return texture2D(tS, u).rgb;
#endif
}
void main(){
  vec2 u = v; if (uHaze > .001) { float n = texture2D(tN, v * vec2(1.4, 1.) + vec2(0., -uT * .05)).g - .5; u += vec2(n, n * .4) * .006 * uHaze * smoothstep(.0, .6, v.y); }
  vec3 c = smp(u); float d = abs(v.y - uTi.x) - uTi.y, bl = clamp(d / .34, 0., 1.) * uTi.z; if (bl > .003) c = mix(c, texture2D(tD, u).rgb, smoothstep(0., .8, bl));
  vec3 g = texture2D(tB, u).rgb * uV.y; c = mix(c, g, uG.w) + max(g - .7, 0.) * uG.w * 3.2;
  c *= uG.x * uGain; c = gt(c); float l = dot(c, vec3(.2126, .7152, .0722)); { float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), st = (hi - lo) / max(hi, .02); c = mix(vec3(l), c, uG.y * (1. - .22 * smoothstep(.55, 1., st))); } c = mix(c, (c - .5) * uG.z + .5, smoothstep(.02, .20, l)); c += uLift * (1. - smoothstep(0., .55, l));
  vec2 q = (v - .5) * vec2(mix(1., uAsp, .35), 1.); float vg = dot(q, q); c *= 1. - uV.x * smoothstep(.10, .62, vg);
  if (uDark > .002 || uHurt > .002) {
    float n1 = texture2D(tN, v * 1.3 + vec2(uT * .02, -uT * .03)).r;
    if (uDark > .002) { float e = smoothstep(.55 - uDark * .75, 1.05 - uDark * .62, length(q) * 1.35 + (n1 - .5) * .55); c = mix(c, vec3(.010, .006, .022), e * min(1., uDark * 1.6)); }
    if (uHurt > .002) { float e = smoothstep(.22, .72, length(q) + (n1 - .5) * .16); c = mix(c, vec3(.55, .03, .02), e * uHurt * .75); }
  }
  c = mix(c, uFl.rgb, uFl.a); c = pow(max(c, 0.), vec3(1. / 2.2)); c *= uFade; c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; gl_FragColor = vec4(c, 1.);
}`;
export class Post {
  constructor(gfx) {
    this.gfx = gfx; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.BufferGeometry(), null); this.quad.frustumCulled = false; const g = this.quad.geometry; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const r = gfx.renderer; this.type = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.down = pass(DOWN, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }); this.up = pass(UP, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, w: { value: 1 }, bw: { value: 1 } });
    this.fin = pass(FINAL, { tS: { value: null }, tB: { value: null }, tD: { value: null }, tN: U.tNoise, uG: { value: new THREE.Vector4() }, uV: { value: new THREE.Vector4() }, uFl: { value: new THREE.Vector4(1, 1, 1, 0) }, uTi: { value: new THREE.Vector4(.5, .16, .8, 0) }, uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) }, uFade: { value: 1 }, uT: U.uTime, uAsp: { value: 1 }, uHaze: { value: 0 }, uHurt: { value: 0 }, uDark: { value: 0 }, uPx: { value: new THREE.Vector2() } });
    this.fl = { a: 0, dur: 1, t: 1 }; this.fade = 1; this.fadeT = null;
  }
  rt(w, h, o = {}) { return new THREE.WebGLRenderTarget(w, h, { type: this.type, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...o }); }
  resize(w, h, q) {
    this.main?.dispose(); this.mips?.forEach((m) => m.dispose()); this.ups?.forEach((m) => m.dispose()); this.blur?.dispose();
    this.enabled = q.post !== false; const r = this.gfx.renderer;
    r.toneMapping = this.enabled ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1;
    if (!this.enabled) { this.main = this.blur = null; this.mips = []; this.ups = []; return; }
    this.main = this.rt(w, h, { depthBuffer: true, samples: q.msaa }); this.mips = []; this.ups = [];
    const sh = q.bloomShift ?? 1; let a = w, b = h;
    for (let i = 0; i < q.bloom; i++) { const k = i === 0 ? sh : 1; a = Math.max(4, a >> k); b = Math.max(4, b >> k); this.mips.push(this.rt(a, b)); if (i < q.bloom - 1) this.ups.push(this.rt(a, b)); }
    this.blur = q.tilt ? this.rt(Math.max(4, w >> 1), Math.max(4, h >> 1)) : null; this.fin.defines = (q.msaa || q.fxaa === false) ? {} : { FXAA: '' }; this.fin.needsUpdate = true; this.tilt = q.tilt; this.fin.uniforms.uPx.value.set(1 / w, 1 / h); this.fin.uniforms.uAsp.value = w / h;
  }
  flash(color, a, dur) { const c = new THREE.Color(color), f = this.fin.uniforms.uFl.value; f.set(c.r, c.g, c.b, a); this.fl = { a, dur, t: 0, hex: '#' + c.getHexString() }; }
  fadeTo(to, dur) { return new Promise((ok) => { this.fadeT?.ok(); this.fadeT = { from: this.fade, to, dur: Math.max(.01, dur), t: 0, ok }; }); }
  draw(m, target) { this.quad.material = m; this.gfx.renderer.setRenderTarget(target); this.gfx.renderer.render(this.quad, this.cam); }
  overlay(flA, dark, hurt = 0) {
    const fA = 1 - this.fade, on = fA > .005 || flA > .005 || dark > .02 || hurt > .02;
    if (!on) { if (this.ov && this.ovOn) { this.ov.style.display = 'none'; this.ovOn = false; } return; }
    if (!this.ov) { const d = this.ov = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2;display:none'; document.body.appendChild(d); }
    const s = this.ov.style; if (!this.ovOn) { s.display = 'block'; this.ovOn = true; }
    if (fA > .005) s.background = `rgba(0,0,0,${fA.toFixed(3)})`;
    else if (flA > .005) { const f = this.fin.uniforms.uFl.value; s.background = `rgba(${(f.x * 255) | 0},${(f.y * 255) | 0},${(f.z * 255) | 0},${Math.min(1, flA).toFixed(3)})`; }
    else {
      const bg = [];
      if (hurt > .02) bg.push(`radial-gradient(circle,rgba(140,8,5,0) 48%,rgba(140,8,5,${Math.min(.62, hurt * .72).toFixed(2)}) 100%)`);
      if (dark > .02) bg.push(`radial-gradient(circle,rgba(10,6,22,0) ${Math.max(12, 58 - dark * 48).toFixed(0)}%,rgba(10,6,22,${Math.min(.92, dark * 1.1).toFixed(2)}) 100%)`);
      s.background = bg.join(',');
    }
  }
  render(scene, camera, rdt) {
    const r = this.gfx.renderer, g = this.gfx.grade, u = this.fin.uniforms, M = this.mips, P = this.ups;
    if (this.fadeT) { const f = this.fadeT; f.t += rdt; const k = Math.min(1, f.t / f.dur); this.fade = f.from + (f.to - f.from) * k; if (k >= 1) { this.fadeT = null; f.ok(); } }
    this.fl.t += rdt; const flA = this.fl.a * Math.max(0, 1 - this.fl.t / this.fl.dur) ** 1.5; u.uFl.value.w = flA;
    if (!this.enabled) {
      r.toneMappingExposure = Math.max(.4, g.exposure * .92);
      r.setRenderTarget(null); r.clear(); r.render(scene, camera);
      this.overlay(flA, g.dark, g.hurt);
      return;
    }
    if (this.ovOn) { this.ov.style.display = 'none'; this.ovOn = false; }
    r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    let src = this.main; for (let i = 0; i < M.length; i++) { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(.5 / M[i].width * 1, .5 / M[i].height * 1); this.down.uniforms.first.value = i ? 0 : 1; this.draw(this.down, M[i]); src = M[i]; }
    for (let i = M.length - 2; i >= 0; i--) { this.up.uniforms.t.value = src.texture; this.up.uniforms.b.value = M[i].texture; this.up.uniforms.px.value.set(.5 / src.width, .5 / src.height); this.up.uniforms.w.value = i > 1 ? .92 : .8; this.draw(this.up, P[i]); src = P[i]; }
    const n = M.length; u.tS.value = this.main.texture; u.tB.value = P[0].texture; u.tD.value = M[Math.min(1, n - 1)].texture;
    if (this.blur) { const q = M[Math.min(1, n - 1)], z = this.up.uniforms; z.t.value = q.texture; z.b.value = null; z.bw.value = 0; z.w.value = 1; z.px.value.set(.8 / q.width, .8 / q.height); this.draw(this.up, this.blur); z.bw.value = 1; u.tD.value = this.blur.texture; }
    let sum = 1, k = .8; for (let i = 1; i < n; i++) { sum += k; k *= .92; } u.uG.value.set(g.exposure, g.sat, g.contrast, g.bloom); u.uV.value.set(g.vig, 1 / sum, 0, 0); u.uGain.value.copy(g.gain); u.uLift.value.copy(g.lift); u.uFade.value = this.fade; u.uHaze.value = g.haze; u.uHurt.value = g.hurt; u.uDark.value = g.dark; u.uTi.value.set(G.cam?.focusV ?? .5, .19, this.tilt ? g.tilt : 0, 0);
    this.draw(this.fin, null); r.shadowMap.autoUpdate = auto;
  }
}
