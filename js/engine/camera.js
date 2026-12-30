// MÁY QUAY: góc nghiêng từ trên xuống, bám người chơi mềm, xoay, phóng to, rung, và cảnh phim ngắn.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { clamp, damp, dampAngle, easeInOut, lerp } from '../core/util.js';
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), R = new THREE.Raycaster();
const ZL = [.6, .8, 1, 1.22, 1.45];
export const CAM_MODES = {
  top: { name: 'Trên cao', pitch: .87, minP: .36, maxP: 1.28, dist: 27, inDist: 24, fov: 32, eye: 1.0, near: .8 },
  angle: { name: 'Nghiêng 3D', pitch: .52, minP: .16, maxP: 1.18, dist: 16.5, inDist: 13.5, fov: 42, eye: 1.2, near: .6 },
  third: { name: 'Sau lưng', pitch: .24, minP: -.08, maxP: 1.05, dist: 8.2, inDist: 6.4, fov: 54, eye: 1.5, near: .4 },
  first: { name: 'Thứ nhất', pitch: .03, minP: -.68, maxP: .78, dist: 0, inDist: 0, fov: 64, eye: 1.66, near: .22 },
};
export const CAM_ORDER = ['top', 'angle', 'third', 'first'];
const cam = G.register({
  id: 'cam', mode: 'top', yaw: 0, yawT: 0, pitch: .87, pitchT: .87, dist: 27, distT: 27, zoomK: 1, eyeY: 1, dragT: 0, pk: { x: 0, z: 0 }, focus: new THREE.Vector3(), look: new THREE.Vector3(), focusV: .5, target: null, sh: 0, shD: 1, kx: 0, kz: 0, cineS: null,
  get forwardYaw() { return this.yaw + Math.PI; },
  get isFirst() { return this.mode === 'first' && G.state === 'play' && !this.cineS && !this.over; },
  cfg() { return CAM_MODES[this.mode] ?? CAM_MODES.top; },
  init() {
    const m = G.settings.camMode; this.mode = CAM_MODES[m] ? m : 'top'; this.pitch = this.pitchT = this.cfg().pitch; this.eyeY = this.cfg().eye;
    G.bus.on('resize', () => {});
    G.bus.on('settings', ({ k, val }) => { if (k === 'camMode' && CAM_MODES[val] && val !== this.mode) this.setMode(val, { quiet: true, save: false }); });
  },
  newGame() { this.yaw = this.yawT = 0; this.zoomK = ZL[this.lv()]; this.mode = CAM_MODES[G.settings.camMode] ? G.settings.camMode : 'top'; this.pitch = this.pitchT = this.cfg().pitch; this.eyeY = this.cfg().eye; this.pk.x = this.pk.z = 0; this.cineS = null; this.sh = 0; this.dragT = 0; },
  start() { this.target = G.player; this.snap(); }, levelIn() { this.snap(); },
  follow(o) { this.target = o; }, snap() { const t = this.target ?? G.player; if (t) { this.focus.set(t.x, t.y ?? 0, t.z); this.look.set(0, 0, 0); } },
  shake(a = .3, dur = .3) { if (!G.settings.shake) return; if (a >= this.sh) { this.sh = a; this.shD = dur; } }, kick(x, z) { this.kx += x; this.kz += z; },
  rotate(d) { this.yawT += d * Math.PI / 4; this.dragT = 1.6; },
  orbit(dx, dy) {
    if (this.cineS || this.over) return;
    const c = this.cfg(), sens = this.mode === 'first' ? .0054 : .0062;
    this.yawT -= dx * sens;
    this.pitchT = clamp(this.pitchT + dy * sens * .82, c.minP, c.maxP);
    this.dragT = 1.8;
  },
  setMode(m, o = {}) {
    if (!CAM_MODES[m]) return;
    this.mode = m; const c = CAM_MODES[m]; this.pitchT = c.pitch;
    if (o.save !== false) G.setSetting('camMode', m);
    if (!o.quiet) G.ui?.toast?.(`Góc nhìn: ${c.name}`, { icon: 'camera' });
  },
  cycleMode() { const i = CAM_ORDER.indexOf(this.mode); this.setMode(CAM_ORDER[(i + 1) % CAM_ORDER.length]); },
  /** 5 mức khoảng cách góc nhìn: 1 gần nhất, 3 là mặc định, 5 xa và cao nhất. */
  lv() { return clamp(Math.round(G.settings.zoomLv ?? 3), 1, 5) - 1; },
  zoom(d, abs) {
    if (!abs && this.mode === 'first' && d > 0) { this.setMode('third'); return; }
    const n = abs ? clamp(abs, 1, 5) : clamp(this.lv() + 1 + Math.sign(d), 1, 5);
    G.setSetting('zoomLv', n); this.zoomK = ZL[n - 1];
    G.ui?.toast?.(`Khoảng cách ${n}/5`, { icon: 'camera' });
  },
  /** Cảnh phim: bay tới điểm, dừng, rồi trả về người chơi. */
  cine(o) { return new Promise((ok) => { this.cineS = { ...o, t: 0, dur: o.dur ?? 1.2, hold: o.hold ?? 1.5, back: o.back ?? 1, from: this.focus.clone(), d0: this.dist, ok }; G.input.cineLock = true; }); },
  base() {
    const c = this.cfg(); if (c.dist === 0) return 0;
    const a = G.gfx.camera.aspect, b = G.world?.indoor ? c.inDist : c.dist;
    if (this.mode === 'top') { const need = 6.8 / (Math.tan(G.gfx.camera.fov * Math.PI / 360) * a); return Math.max(b, Math.min(need, G.gfx.q.dist ?? 44)) * this.zoomK; }
    return b * (this.mode === 'third' ? (.72 + .35 * this.zoomK) : this.zoomK);
  },
  frame(rdt) {
    const c = G.gfx.camera, t = this.target, cfg = this.over ? CAM_MODES.top : this.cfg(), fp = this.isFirst;
    this.dragT = Math.max(0, (this.dragT ?? 0) - rdt);
    // Tự xoay nhẹ theo hướng đi khi người chơi bật 'Góc nhìn tự xoay theo hướng đi' và không đang kéo xoay tay
    if (!this.over && !this.cineS && !fp && t && G.settings.camAuto && G.state === 'play' && !G.paused && this.dragT <= 0) {
      const v = Math.hypot(t.vx ?? 0, t.vz ?? 0);
      if (v > 1.4 && !t.act && !t.blocking) this.yawT = dampAngle(this.yawT, Math.atan2(t.vx, t.vz) + Math.PI, 2.2, rdt);
    }
    this.yaw = dampAngle(this.yaw, this.yawT, fp ? 18 : 10, rdt);
    let pitchT = this.over ? this.pitch : clamp(this.pitchT, cfg.minP, cfg.maxP), dist = this.base(), fovT = this.over ? 32 : cfg.fov, nearT = this.over ? 1 : cfg.near;
    if (this.cineS) {
      const s = this.cineS; s.t += rdt; const k = s.t < s.dur ? easeInOut(s.t / s.dur) : s.t < s.dur + s.hold ? 1 : 1 - easeInOut(Math.min(1, (s.t - s.dur - s.hold) / s.back)); const tx = t?.x ?? s.from.x, ty = t?.y ?? s.from.y, tz = t?.z ?? s.from.z;
      this.focus.set(lerp(tx, s.x, k), lerp(ty, s.y ?? G.world?.height(s.x, s.z) ?? 0, k), lerp(tz, s.z, k)); this.dist = lerp(Math.max(12, this.base()), s.dist ?? 22, k); pitchT = lerp(.87, s.pitch ?? .7, k); fovT = 34; nearT = .8; if (s.yaw != null) this.yaw = lerp(this.yawT, s.yaw, k);
      if (s.t >= s.dur + s.hold + s.back) { this.cineS = null; G.input.cineLock = false; s.ok(); }
    } else if (t) {
      const aim = G.input.aim, mv = Math.hypot(t.vx ?? 0, t.vz ?? 0);
      let lx = fp ? 0 : (t.vx ?? 0) * (this.mode === 'third' ? .12 : .22), lz = fp ? 0 : (t.vz ?? 0) * (this.mode === 'third' ? .12 : .22);
      if (!fp && this.mode === 'top' && aim.on && G.input.device === 'mouse' && G.state === 'play') { lx += clamp((aim.x - t.x) * .13, -2.4, 2.4); lz += clamp((aim.z - t.z) * .13, -2.4, 2.4); }
      this.look.x = damp(this.look.x, lx, 3, rdt); this.look.z = damp(this.look.z, lz, 3, rdt);
      const fy = (t.y ?? 0) + (fp ? (t.air ?? 0) : (t.air ?? 0) * .5);
      this.focus.x = damp(this.focus.x, t.x + this.look.x, fp ? 28 : 11, rdt); this.focus.z = damp(this.focus.z, t.z + this.look.z, fp ? 28 : 11, rdt); this.focus.y = damp(this.focus.y, fy, fp ? 22 : 7, rdt);
      this.dist = damp(this.dist, dist + (fp ? 0 : mv * .08), fp ? 12 : 5, rdt);
    } else this.dist = damp(this.dist, dist, 3, rdt);
    this.eyeY = damp(this.eyeY, (this.over ? 1 : cfg.eye) - (fp && t?.swim ? .5 : 0), 8, rdt);
    if (this.over) this.over(this, rdt); // màn hình chính tự lái máy quay
    else this.pitch = damp(this.pitch, pitchT, fp ? 20 : 10, rdt);
    if (Math.abs(c.fov - fovT) > .05 || Math.abs(c.near - nearT) > .02) { c.fov = damp(c.fov, fovT, 8, rdt); c.near = nearT; c.updateProjectionMatrix(); }
    this.sh = Math.max(0, this.sh - rdt * this.sh / Math.max(.05, this.shD) * 1.6 - rdt * .02); this.kx = damp(this.kx, 0, 12, rdt); this.kz = damp(this.kz, 0, 12, rdt);
    const s = this.sh, n = G.real * 34, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    v.set(this.focus.x + this.kx, this.focus.y + this.eyeY, this.focus.z + this.kz);
    if (fp && this.dist < .4) {
      c.position.set(v.x + Math.sin(n * 1.7) * s * .15, v.y + Math.cos(n * 1.1) * s * .15, v.z);
      v2.set(v.x - sy * cp * 10 + Math.sin(n) * s * .3, v.y - sp * 10 + Math.sin(n * 1.31 + 2) * s * .25, v.z - cy * cp * 10 + Math.cos(n * .87) * s * .3);
      c.lookAt(v2);
    } else {
      let cx = v.x + sy * cp * this.dist, cyPos = v.y + sp * this.dist, cz = v.z + cy * cp * this.dist;
      // Chống camera tụt xuyên đất khi xoay góc thấp gần đồi/vách đá
      if (!this.over && G.world?.height) {
        const g1 = G.world.height(cx, cz), g2 = G.world.height(lerp(v.x, cx, .65), lerp(v.z, cz, .65));
        const minY = Math.max(g1, g2, G.world.indoor ? 0 : -.02) + .68;
        if (cyPos < minY) cyPos = minY;
      }
      c.position.set(cx + Math.sin(n * 1.7) * s * .3, cyPos + Math.cos(n * 1.1) * s * .3, cz);
      v.x += Math.sin(n) * s * .5; v.y += Math.sin(n * 1.31 + 2) * s * .4; v.z += Math.cos(n * .87) * s * .5;
      c.lookAt(v);
    }
    c.updateMatrixWorld();
    if (t) { v2.set(t.x, (t.y ?? 0) + 1, t.z).project(c); this.focusV = clamp(v2.y * .5 + .5, .25, .75); }
    const o = G.mat.u.uOcc.value; if (t && G.state !== 'title' && !fp && G.settings.occlude !== false) o.set(t.x, t.y ?? 0, t.z, 2.5); else o.w = 0;
  },
  project(x, y, z) { v2.set(x, y, z).project(G.gfx.camera); const s = G.gfx.size; return { x: (v2.x * .5 + .5) * s.w, y: (-v2.y * .5 + .5) * s.h, ok: v2.z > -1 && v2.z < 1 && Math.abs(v2.x) < 1.15 && Math.abs(v2.y) < 1.15 }; },
  ground(px, py, out = { x: 0, z: 0 }) { const s = G.gfx.size; R.setFromCamera(v2.set(px / s.w * 2 - 1, -(py / s.h) * 2 + 1, .5), G.gfx.camera); const o = R.ray.origin, d = R.ray.direction; let y = (this.target?.y ?? this.focus.y) + .3; for (let i = 0; i < 4; i++) { const k = d.y < -.04 ? clamp((y - o.y) / d.y, 0, 48) : 24; out.x = o.x + d.x * k; out.z = o.z + d.z * k; if (!G.world?.height) break; y = Math.max(0, G.world.height(out.x, out.z)) + .3; } return out; },
});
export default cam;
