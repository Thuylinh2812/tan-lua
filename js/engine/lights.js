// ÁNH SÁNG: mặt trời/trăng có bóng đổ, bán cầu trời đất, và kho đèn điểm. Mọi nguồn sáng đều tính cho lối chơi (levelAt), chỉ vài nguồn gần nhất có đèn GPU thật.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { clamp, damp } from '../core/util.js';
const c = new THREE.Color();
class L {
  constructor(o) { Object.assign(this, { x: 0, y: 1, z: 0, r: 8, color: 0xff9a4a, int: 1, flicker: .15, kind: 'fire', follow: null, life: 0, on: true, level: G.world?.id, ph: Math.random() * 99, slot: -1 }, o); }
  remove() { this.dead = true; }
}
const lights = G.register({
  id: 'lights', list: [], sunF: 1, ambient: 1,
  init() {
    const s = G.gfx.scene; this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; const cam = this.sun.shadow.camera; cam.near = 1; cam.far = 130; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .055; this.sun.shadow.radius = 2.2; s.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x8a7a55, 1.2); s.add(this.hemi); this.pool = []; this.apply(); G.bus.on('quality', () => this.apply());
  },
  apply() { // số đèn thật cố định theo chất lượng để shader không phải biên dịch lại giữa trận
    const n = G.gfx.q.lights; while (this.pool.length < n) { const p = new THREE.PointLight(0xffffff, 0, 10, 1.6); p.userData = { l: null, k: 0 }; this.pool.push(p); G.gfx.scene.add(p); } while (this.pool.length > n) { const p = this.pool.pop(); if (p.userData.l) p.userData.l.slot = -1; p.removeFromParent(); }
    this.sun.shadow.mapSize.set(G.gfx.q.shadow, G.gfx.q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    const sm = G.gfx.renderer.shadowMap; sm.autoUpdate = !(G.gfx.q.shadowSkip > 0); sm.needsUpdate = true; this.shF = 0;
  },
  add(o) { const l = new L(o); this.list.push(l); return l; },
  end() { this.list.length = 0; for (const p of this.pool) { p.userData.l = null; p.intensity = 0; } },
  levelIn() { for (const p of this.pool) { p.userData.l = null; p.userData.k = 0; p.intensity = 0; } this.shF = 0; if (G.gfx?.renderer) G.gfx.renderer.shadowMap.needsUpdate = true; },
  /** Độ sáng cho lối chơi: 0 tối đen, từ .3 là đứng trong ánh sáng. */
  levelAt(x, z) { let v = this.ambient; const id = G.world?.id; for (const l of this.list) { if (!l.on || l.dead || l.level !== id) continue; const d = Math.hypot(l.x - x, l.z - z); if (d < l.r) { const k = (1 - d / l.r) * Math.min(1.2, l.int); if (k > v) v = k; } } return clamp(v); },
  nearest(x, z, r = 20, kind) { let b = null, bd = r; const id = G.world?.id; for (const l of this.list) { if (!l.on || l.dead || l.level !== id || (kind && l.kind !== kind)) continue; const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; b = l; } } return b; },
  frame(rdt) {
    const f = G.cam.focus, id = G.world?.id, a = this.list; let w = 0;
    for (let i = 0; i < a.length; i++) { const l = a[i]; if (l.life > 0 && (l.life -= rdt) <= 0) l.dead = true; if (l.dead) { if (l.slot >= 0 && this.pool[l.slot]) this.pool[l.slot].userData.l = null; continue; } if (l.follow) { l.x = l.follow.x; l.y = (l.follow.y ?? 0) + (l.dy ?? 1.4); l.z = l.follow.z; } l.sc = l.on && l.level === id ? l.int * l.r / (4 + Math.hypot(l.x - f.x, l.z - f.z) * (l.prio ? .3 : 1)) : 0; a[w++] = l; }
    a.length = w;
    // gán đèn thật cho nguồn có điểm cao nhất, có độ trễ để không nhấp nháy
    for (const p of this.pool) { const u = p.userData; if (u.l && (u.l.dead || u.l.sc <= 0)) { u.l.slot = -1; u.l = null; } }
    for (let n = 0; n < 2; n++) { let best = null; for (const l of a) if (l.slot < 0 && l.sc > (best?.sc ?? .12)) best = l; if (!best) break; let s = -1, lo = 1e9; for (let i = 0; i < this.pool.length; i++) { const u = this.pool[i].userData; if (!u.l) { s = i; lo = 0; break; } if (u.l.sc < lo) { lo = u.l.sc; s = i; } } if (s < 0 || lo * 1.25 > best.sc) break; const u = this.pool[s].userData; if (u.l) u.l.slot = -1; u.l = best; u.k = 0; best.slot = s; }
    const gain = 1 - .55 * this.sunF * (G.world?.dark ? 0 : 1);
    for (const p of this.pool) { const u = p.userData, l = u.l; if (!l) { p.intensity = damp(p.intensity, 0, 12, rdt); continue; } u.k = Math.min(1, u.k + rdt * 4); const fl = 1 - l.flicker * (.5 + .5 * Math.sin(G.real * 11 + l.ph) * Math.sin(G.real * 6.3 + l.ph * 2) + .3 * Math.sin(G.real * 23 + l.ph)); if (l.follow) p.position.set(l.x + Math.sin(G.cam.yaw) * .9, l.y + .9, l.z + Math.cos(G.cam.yaw) * .9); else p.position.set(l.x, l.y, l.z); p.color.copy(c.set(l.color)); p.distance = l.r * 1.75; p.intensity = l.int * u.k * fl * (6 + l.r * 2.6) * gain; }
    // bóng mặt trời bám theo tiêu điểm, nhích theo ô lưới bóng cho khỏi rung; mức Thấp/Vừa giãn nhịp cập nhật để đỡ nóng GPU
    const skip = G.gfx.q.shadowSkip ?? 0;
    if (!skip || ++this.shF > skip) {
      this.shF = 0;
      const d = Math.max(18, G.cam.dist * .82 + 5), sc = this.sun.shadow.camera; if (Math.abs(sc.right - d) > .5) { sc.left = -d; sc.right = d; sc.top = d; sc.bottom = -d; sc.updateProjectionMatrix(); }
      const tx = 2 * d / G.gfx.q.shadow * 4; this.sun.target.position.set(Math.round(f.x / tx) * tx, f.y, Math.round((f.z - 3) / tx) * tx); this.sun.position.copy(this.sun.target.position).addScaledVector(G.mat.u.uSunW.value, 60); this.sun.target.updateMatrixWorld();
      if (skip) G.gfx.renderer.shadowMap.needsUpdate = true;
    }
  },
});
export default lights;
