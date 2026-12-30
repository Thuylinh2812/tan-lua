// VẼ HÀNG LOẠT: gom mọi vật dùng chung một mô hình vào một lượt vẽ, chỉ nạp những vật nằm trong khung nhìn.
//  Vật it = {m: mô hình, x, y, z, yaw, s (tỉ lệ), sy (cao riêng), col: [r, g, b] màu lá, ph, snow, shake, dis, hide, q: Quaternion thay cho yaw}
import * as THREE from 'three';
import { G } from '../core/g.js';
const CELL = 8, M4 = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), v = new THREE.Vector3();
/** Khung chữ nhật mặt đất mà máy quay đang nhìn thấy (tính một lần mỗi khung hình). */
const rect = { x0: 0, z0: 0, x1: 0, z1: 0, f: -1 };
export function viewRect() {
  if (rect.f === G.real) return rect; rect.f = G.real; const c = G.gfx.camera, o = c.position, f = G.cam.focus, y = f.y - 1, maxT = (G.gfx?.quality ?? 1) <= 1 ? 50 : 66;
  rect.x0 = f.x - 18; rect.x1 = f.x + 18; rect.z0 = f.z - 18; rect.z1 = f.z + 18;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { v.set(a, b, .5).unproject(c).sub(o); const l = v.length(); v.multiplyScalar(1 / l); const t = v.y < -.06 ? Math.min(maxT, (o.y - y) / -v.y) : maxT, x = o.x + v.x * t, z = o.z + v.z * t; rect.x0 = Math.min(rect.x0, x); rect.x1 = Math.max(rect.x1, x); rect.z0 = Math.min(rect.z0, z); rect.z1 = Math.max(rect.z1, z); }
  return rect;
}
class Model {
  constructor(id, group, it) {
    this.id = id; this.cap = 0; this.n = 0; this.group = group; this.noShadow = !!(it?.def?.noShadow ?? it?.noShadow); const g = G.assets.geo(id), h = this.g = new THREE.BufferGeometry(); h.index = g.index; for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox; this.grow(8);
  }
  grow(n) {
    const c = Math.max(n, this.cap * 2), t = new Float32Array(c * 3), d = new Float32Array(c * 4), old = this.im, im = new THREE.InstancedMesh(this.g, G.mat.prop, c); if (this.t) { t.set(this.t); d.set(this.d); im.instanceMatrix.array.set(old.instanceMatrix.array); } this.t = t; this.d = d; this.cap = c;
    this.at = new THREE.InstancedBufferAttribute(t, 3); this.ad = new THREE.InstancedBufferAttribute(d, 4); for (const a of [this.at, this.ad, im.instanceMatrix]) a.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute('iTint', this.at); this.g.setAttribute('iData', this.ad); im.castShadow = !this.noShadow; im.receiveShadow = true; im.frustumCulled = false; im.matrixAutoUpdate = false; im.name = this.id; im.count = this.n; if (old) { old.removeFromParent(); old.dispose(); } this.im = im; this.mx = im.instanceMatrix; this.group.add(im);
  }
  write(k, it) {
    const a = this.mx.array, o = k * 16, s = it.s * (it.g ?? 1), sy = s * (it.sy ?? 1); if (it.q) { M4.compose(P.set(it.x, it.y, it.z), it.q, S.set(s, sy, s)); M4.toArray(a, o); } else { const c = Math.cos(it.yaw) * s, n = Math.sin(it.yaw) * s; a[o] = c; a[o + 1] = 0; a[o + 2] = -n; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = n; a[o + 9] = 0; a[o + 10] = c; a[o + 11] = 0; a[o + 12] = it.x; a[o + 13] = it.y; a[o + 14] = it.z; a[o + 15] = 1; }
    const t = this.t, d = this.d, c = it.col, i = k * 3, j = k * 4; if (c) { t[i] = c[0]; t[i + 1] = c[1]; t[i + 2] = c[2]; } else t[i] = t[i + 1] = t[i + 2] = 0; d[j] = it.ph ?? 0; d[j + 1] = it.snow ?? 0; d[j + 2] = it.shake ?? 0; d[j + 3] = it.dis ?? 0;
  }
}
export class Batch {
  constructor(level) { this.level = level; this.group = new THREE.Group(); this.group.name = 'batch'; level.group.add(this.group); this.cells = new Map(); this.models = new Map(); this.key = ''; this.dirty = true; this.live = []; this.shown = new Set(); }
  ck(x, z) { return (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512; }
  add(it) { const k = it.ck = this.ck(it.x, it.z); (this.cells.get(k) ?? this.cells.set(k, []).get(k)).push(it); it.b = null; it.k = -1; this.dirty = true; return it; }
  remove(it) { const c = this.cells.get(it.ck), i = c ? c.indexOf(it) : -1; if (i >= 0) { c[i] = c[c.length - 1]; c.pop(); } it.b = null; this.dirty = true; }
  /** Vật vừa đổi dáng (rung, đổ, lớn lên): ghi lại riêng chỗ của nó. */
  touch(it) { const b = it.b; if (!b || b.im.count <= it.k) return; b.write(it.k, it); b.hot = true; }
  update() {
    const r = viewRect(), m = 6, i0 = Math.floor((r.x0 - m) / CELL), i1 = Math.floor((r.x1 + m) / CELL), j0 = Math.floor((r.z0 - m) / CELL), j1 = Math.floor((r.z1 + m + 2) / CELL), key = i0 + ',' + i1 + ',' + j0 + ',' + j1;
    if (key !== this.key || this.dirty) {
      this.key = key; this.dirty = false; for (const b of this.models.values()) b.n = 0; this.shown.clear();
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = (i + 512) * 1024 + j + 512, c = this.cells.get(k); if (!c) continue; this.shown.add(k); for (const it of c) { if (it.hide) { it.b = null; continue; } let b = this.models.get(it.m); if (!b) this.models.set(it.m, b = new Model(it.m, this.group, it)); if (b.n >= b.cap) b.grow(b.n + 1); it.b = b; it.k = b.n; b.write(b.n++, it); } }
      for (const b of this.models.values()) { b.im.count = b.n; b.im.visible = b.n > 0; if (b.n) b.hot = true; } this.changed = true;
    } else this.changed = false;
    for (const b of this.models.values()) if (b.hot) { b.hot = false; for (const [a, z] of [[b.mx, 16], [b.at, 3], [b.ad, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * z); a.needsUpdate = true; } }
  }
  dispose() { for (const b of this.models.values()) { b.im.dispose(); b.g.dispose(); } this.group.removeFromParent(); }
}
