// DỰNG HÌNH: WebGL2, vẽ vào bộ đệm HDR rồi qua hậu kỳ (engine/post.js). Tự chọn chất lượng và tự giảm độ phân giải khi máy yếu.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { clamp, damp } from '../core/util.js';
import mat from './materials.js';
import { Post } from './post.js';
export const QUALITY = [
  { name: 'Thấp', dpr: 1, msaa: 0, post: false, fxaa: false, shadow: 512, shadowSkip: 3, shadowType: THREE.BasicShadowMap, lights: 2, grass: .16, grassArea: 32, grassFar: .20, waterLite: true, shaderLite: true, bloom: 0, bloomShift: 1, tilt: 0, dist: 32 },
  { name: 'Vừa', dpr: 1.1, msaa: 0, post: true, fxaa: false, shadow: 1024, shadowSkip: 2, shadowType: THREE.BasicShadowMap, lights: 3, grass: .28, grassArea: 38, grassFar: .25, waterLite: true, shaderLite: true, bloom: 2, bloomShift: 2, tilt: 0, dist: 36 },
  { name: 'Cao', dpr: 1.7, msaa: 4, post: true, fxaa: true, shadow: 2048, shadowSkip: 0, shadowType: THREE.PCFShadowMap, lights: 6, grass: .85, grassArea: 46, grassFar: 1, waterLite: false, shaderLite: false, bloom: 6, bloomShift: 1, tilt: 1, dist: 42 },
  { name: 'Rất cao', dpr: 2, msaa: 4, post: true, fxaa: true, shadow: 3072, shadowSkip: 0, shadowType: THREE.PCFShadowMap, lights: 8, grass: 1.25, grassArea: 46, grassFar: 1, waterLite: false, shaderLite: false, bloom: 6, bloomShift: 1, tilt: 1, dist: 46 },
];
const gfx = G.register({
  id: 'gfx', quality: 2, q: QUALITY[2], res: 1, size: { w: 1, h: 1, dpr: 1 }, stats: { calls: 0, tris: 0 },
  grade: { exposure: 1, sat: 1.06, contrast: 1.03, bloom: .11, vig: .34, tilt: .8, warm: 0, lift: new THREE.Color(0, 0, 0), gain: new THREE.Color(1, 1, 1), haze: 0, hurt: 0, dark: 0 },
  setup(canvas, Q) {
    const mobile = matchMedia('(pointer:coarse)').matches, prefs = mobile ? ['default', 'low-power', 'high-performance'] : ['high-performance', 'default', 'low-power'];
    let r = null, err = null; // trên điện thoại ưu tiên 'default' để tránh ép GPU giữ xung tối đa gây nóng máy
    for (const pp of prefs) { try { r = new THREE.WebGLRenderer({ canvas, antialias: false, depth: true, stencil: false, powerPreference: pp }); break; } catch (e) { err = e; const c = canvas.cloneNode(); canvas.replaceWith(c); canvas = c; } }
    if (!r) { const e = new Error(err?.message ?? 'WebGL'), t = document.createElement('canvas'); try { e.gl1 = !!t.getContext('webgl'); } catch { e.gl1 = false; } e.webgl = true; throw e; }
    this.canvas = canvas; this.renderer = r;
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.info.autoReset = false; r.setClearColor(0x0c1512, 1);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(32, 1, 1, 220);
    const want = Q?.has('q') ? +Q.get('q') : G.settings.quality; this.auto = want === 'auto' && !Q?.has('q'); this.fixed = Q?.has('q');
    this.quality = this.auto ? (mobile ? 1 : 2) : clamp(+want | 0, 0, 3); this.q = QUALITY[this.quality]; mat.setup(); r.shadowMap.type = this.q.shadowType ?? THREE.PCFShadowMap; this.post = new Post(this);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.resize(true); });
    addEventListener('resize', () => this.resize()); this.resize(true);
    G.bus.on('settings', ({ k, val }) => { if (k === 'quality') { this.auto = val === 'auto'; if (!this.auto) this.setQuality(+val); } });
  },
  setQuality(q) { q = clamp(q | 0, 0, 3); if (q === this.quality) return; this.quality = q; this.q = QUALITY[q]; this.renderer.shadowMap.type = this.q.shadowType ?? THREE.PCFShadowMap; this.res = 1; this.resize(true); G.bus.emit('quality', { q }); },
  resize(force) {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), dpr = Math.min(devicePixelRatio || 1, this.q.dpr) * this.res; if (!force && w === this.size.w && h === this.size.h && dpr === this.size.dpr) return;
    this.size = { w, h, dpr }; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.post.resize(Math.max(2, Math.round(w * dpr)), Math.max(2, Math.round(h * dpr)), this.q); G.bus.emit('resize', this.size);
  },
  add(o, opt = {}) { (opt.global || !G.world?.group ? this.scene : G.world.group).add(o); return o; },
  remove(o) { o?.removeFromParent?.(); },
  flash(color = 0xffffff, a = .6, dur = .25) { this.post.flash(color, a, dur); },
  fade(to, dur = .4) { return this.post.fadeTo(to, dur); },
  /** Biên dịch shader trước khi vào màn để không giật. */
  async warm() { try { await Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise((r) => setTimeout(r, 6000))]); } catch { /* bỏ qua */ } },
  adapt(rdt) { // tự chỉnh theo FPS thật (có tính giới hạn FPS): máy yếu hạ độ phân giải trước (đỡ nóng, đỡ giật), hạ mức chất lượng chỉ khi đã hạ hết cỡ mà vẫn chậm
    if (this.fixed || G.state !== 'play') return; this.tA = (this.tA ?? 0) + rdt; if (this.tA < 1.1) return; this.tA = 0; const f = G.fps, cap = G.fpsLimit?.() || 60, lo = Math.min(44, cap * .85), hi = Math.min(57, cap * .95);
    if (f < lo) { if (this.res > .6) { this.res = Math.max(.58, this.res - .1); this.resize(); } else if (this.auto && this.quality > 0 && f < lo - 2) this.setQuality(this.quality - 1); }
    else if (f > hi && this.res < 1) { this.good = (this.good ?? 0) + 1; if (this.good > 3) { this.good = 0; this.res = Math.min(1, this.res + .1); this.resize(); } } else this.good = 0;
  },
  render(rdt) {
    if (this.lost || !G.cam) return; const u = mat.u, r = this.renderer; u.uTime.value = (u.uTime.value + (G.paused ? rdt * .35 : rdt * (G.hit > 0 ? .1 : 1))) % 3600;
    const f = G.cam.focus, dry = G.world?.indoor || !!G.build?.roofAt?.(f.x, f.z); u.uFocus.value.set(f.x, f.y, f.z); u.uWet.value = damp(u.uWet.value, dry ? 0 : (G.weather?.wet ?? 0), 2.5, rdt); u.uWind.value.z = G.world?.indoor ? .05 : (G.weather?.wind ?? .25);
    this.adapt(rdt); r.info.reset(); this.post.render(this.scene, this.camera, rdt); this.stats.calls = r.info.render.calls; this.stats.tris = r.info.render.triangles;
  },
});
export default gfx;
