// NHÂN VẬT ĐỘNG (CharView): người ghép mảnh và sinh vật. Hợp đồng ở docs/CONTRACT.md §3.
//  Clip thiếu thì thay bằng chuyển động thủ tục: nhún bước, chồm tới, đổ xuống.
import * as THREE from 'three';
import { G } from '../core/g.js';
import { b64ToBytes } from './pack.js';
import { Rig, pose, worlds, palette, decodeSkin } from './anim.js';
import { clamp, damp } from '../core/util.js';
import { PAINTS } from '../data/paints.js';
let D = null, B = null, atlas = null; const rigs = new Map(), geos = new Map();
export async function loadChars(one, base) {
  const j = await one('chars.json'); D = j; B = b64ToBytes(j.data); delete j.data; atlas = new THREE.Texture(); atlas.colorSpace = THREE.SRGBColorSpace; atlas.flipY = false; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.anisotropy = 4;
  const im = new Image(); im.src = base + 'chars_atlas.webp'; await im.decode(); atlas.image = im; atlas.needsUpdate = true;
}
const rigOf = (id) => { let r = rigs.get(id); if (!r) rigs.set(id, r = new Rig(D.rigs[id], B)); return r; };
const geoOf = (id) => { let g = geos.get(id); if (g) return g; const [base, paint] = id.split('~'); if (paint) { const src = geoOf(base); if (src && PAINTS[paint]) g = repaint(src, PAINTS[paint]); } else if (D.parts[id]) g = decodeSkin(D.parts[id], B); if (g) geos.set(id, g); return g ?? null; };
/** Bản sao của mảnh với màu khác; đỉnh phát sáng giữ nguyên. Cùng cách tô như tools/build/chars/main.js. */
function repaint(src, P) {
  const g = src.clone(), c = g.getAttribute('color'), aux = g.getAttribute('aux'), k = new THREE.Color(), H = {};
  for (let i = 0; i < c.count; i++) {
    if (aux.getZ(i) > 0) continue; k.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHSL(H); const h = H.h * 360, skin = h > 14 && h < 40 && H.s > .45 && H.l > .56, q = skin ? P.skin : H.s < .2 ? P.steel : h > 14 && h < 40 ? P.leather : P.cloth;
    if (!q) continue; k.setHSL(q[0] / 360, q[1], Math.min(.94, q[2] + H.l * q[3])); c.setXYZ(i, k.r, k.g, k.b);
  }
  return g;
}
// Tên chung → clip khung người
const HUMAN = { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', attack: '1H_Melee_Attack_Chop', attack2: '1H_Melee_Attack_Slice_Diagonal', hit: 'Hit_A', death: 'Death_A', jump: 'Jump_Full_Short', fly: 'Jump_Idle', cast: 'Spellcast_Shoot', eat: 'Use_Item', spawn: 'Spawn_Ground', block: 'Blocking', dance: 'Cheer', sit: 'Sit_Floor_Idle', sleep: 'Lie_Idle' };
const LOOP = new Set(['idle', 'walk', 'run', 'fly', 'eat', 'block', 'sit', 'sleep', 'dance', 'Blocking', 'Idle', 'Lie_Idle', 'Sit_Floor_Idle', 'Sit_Chair_Idle', 'Walking_A', 'Running_A', 'Running_B', '2H_Melee_Attack_Spinning', 'Spellcasting', '1H_Ranged_Aiming', '2H_Ranged_Aiming', '2H_Melee_Idle', 'Unarmed_Idle', 'Idle_Combat', 'Cheer']);
const NEAR = { run: ['walk', 'idle'], walk: ['run', 'idle'], fly: ['idle'], attack2: ['attack'], cast: ['attack', 'attack2'], eat: ['graze', 'idle2', 'idle'], sit: ['idle'], sleep: ['idle'], dance: ['jump', 'idle'], jump: ['idle'], spawn: ['idle'], block: ['idle'], hit: ['idle'], death: ['idle'], attack: ['idle'] };
const DUR = { attack: .6, attack2: .7, hit: .4, death: 1, jump: .7, cast: .8, spawn: .8 };
class Skel { constructor(n) { const w = Math.max(4, Math.ceil(Math.sqrt(4 * n) / 4) * 4); this.bones = []; this.boneMatrices = new Float32Array(w * w * 4); this.boneTexture = new THREE.DataTexture(this.boneMatrices, w, w, THREE.RGBAFormat, THREE.FloatType); this.boneTexture.needsUpdate = true; this.frame = -1; } update() {} computeBoneTexture() {} dispose() { this.boneTexture.dispose(); } }
const M = new THREE.Matrix4(), col = new THREE.Color(), V = new THREE.Vector3(), ID = new THREE.Matrix4();

export class CharView {
  constructor(m, o) {
    this.human = typeof m !== 'string'; const id = this.human ? 'human' : m; this.rig = rigOf(id); const n = this.rig.n, bx = this.rig.m.box; this.o = o; this.p = this.rig.rp.slice(); this.q = this.rig.rq.slice(); this.s = new Float32Array(n * 3).fill(1); this.p2 = this.rig.rp.slice(); this.q2 = this.rig.rq.slice(); this.s2 = new Float32Array(n * 3).fill(1); this.W = new Float32Array(n * 12); this.touched = new Uint8Array(n);
    this.root = new THREE.Group(); this.inner = new THREE.Group(); this.root.add(this.inner); this.skel = new Skel(n); this.h = bx[1][1]; this.r = Math.min(.6, (bx[1][0] - bx[0][0]) / 2); this.ball = new THREE.Sphere(new THREE.Vector3(0, this.h * .5, 0), Math.hypot(bx[1][0] - bx[0][0], bx[1][1], bx[1][2] - bx[0][2]) * .8); this.meshes = {}; this.slots = {}; this.u = null;
    this.anims = new Set(this.human ? [...Object.keys(HUMAN), ...Object.keys(this.rig.m.c)] : Object.keys(this.rig.m.c)); this.a = null; this.b = null; this.up = null; this.upW = 0; this.cur = { full: null, upper: null }; this.t = Math.random() * 9; this.sq = 0; this.sqv = 0; this.proc = null; this.fl = 0; this.skip = 0; this.matOpts = { bright: o.bright, atlas: !this.human && D.parts[id]?.uv ? atlas : null }; this.mat = G.mat.charShared(this.matOpts); this.u = this.mat.userData.u; this.personal = false; this.shadowOk = o.shadow !== false; this.top = 0;
    if (this.human) this.setOutfit(m); else this.part('body', id); this.play('idle'); this.update(0, true);
  }
  part(slot, id) {
    const old = this.meshes[slot]; if (old) { old.removeFromParent(); delete this.meshes[slot]; } const g = id ? geoOf(id) : null; if (!g) return; const k = new THREE.SkinnedMesh(g, this.mat); k.bindMode = 'detached'; k.bindMatrix = ID; k.bindMatrixInverse = ID; k.skeleton = this.skel; k.castShadow = this.shadowOk; k.receiveShadow = true; k.boundingSphere = this.ball; this.inner.add(k); this.meshes[slot] = k;
  }
  setOutfit(m) { if (!this.human) return; this.outfit = { ...this.outfit, ...m }; const f = this.outfit; for (const k of ['body', 'head', 'hat', 'cape']) this.part(k, f[k] ? `${k}:${f[k]}` : null); if ('wr' in m) this.attach('r', m.wr); if ('wl' in m) this.attach('l', m.wl); if (m.tint != null) this.tint(m.tint, .32); if (m.headModel !== undefined) this.attach('head', m.headModel); }
  /** Gắn đồ vào tay ('r' | 'l') hoặc đầu ('head'). */
  attach(slot, id) {
    const old = this.slots[slot]; if (old?.id === (id ?? null)) return; if (old) { old.g.removeFromParent(); delete this.slots[slot]; } if (!id || !G.assets.has(id)) return; const j = this.human ? this.rig.idx(slot === 'head' ? 'head' : 'handslot' + slot) : this.rig.idx('head'); if (j < 0) return;
    const g = new THREE.Group(), k = G.assets.mesh(id); g.matrixAutoUpdate = false; g.add(k); this.inner.add(g); this.slots[slot] = { id, g, k, j }; if (slot === 'head') k.position.y = .42;
  }
  resolve(c) { if (this.human) { const n = HUMAN[c] ?? c; return this.rig.has(n) ? n : null; } if (this.rig.has(c)) return c; return null; }
  play(name, o = {}) {
    const layer = o.layer ?? 'full', loop = o.loop ?? LOOP.has(name), cur = layer === 'upper' ? this.up : this.a; if (loop && cur && cur.name === name && !cur.out) { cur.speed = o.speed ?? 1; return cur.dur; }
    let c = this.resolve(name), proc = null; if (!c && !this.human) { proc = name; c = (NEAR[name] ?? ['idle']).map((x) => this.resolve(x)).find(Boolean); if (name === 'run' && c === 'walk') proc = null; } if (!c) { c = this.human ? 'Idle' : [...this.rig.clips.keys(), ...Object.keys(this.rig.m.c)][0]; proc = name; }
    const clip = this.rig.clip(c), procD = proc && DUR[proc], act = { name, clip, t: o.from ?? 0, speed: (o.speed ?? 1) * (name === 'run' && c === 'walk' ? 1.6 : 1), loop, dur: procD || clip.dur, hold: !!o.hold || name === 'death', end: o.onEnd ?? null, w: 0, fade: Math.max(.001, o.fade ?? .14), proc, pt: 0, out: false };
    if (layer === 'upper' && this.human) { this.up = act; act.w = this.upW; this.cur.upper = name; } else { if (this.b == null || this.a?.w > .5) this.b = this.a; this.a = act; if (!this.b) act.w = 1; this.cur.full = name; } return act.dur / Math.max(.01, act.speed);
  }
  stop(layer = 'upper', fade = .15) { if (layer === 'upper') { if (this.up) { this.up.out = true; this.up.fade = fade; } this.cur.upper = null; } else this.play('idle', { fade }); }
  step(a, dt) {
    if (!a || a.done) return; a.t += dt * a.speed; const D2 = a.proc && DUR[a.proc] ? a.dur : a.clip.dur; if (a.t >= D2) { if (a.loop) a.t %= D2; else { a.t = D2; a.done = true; const f = a.end; a.end = null; if (!a.hold && a === this.a) { this.play('idle', { fade: .18 }); } if (!a.hold && a === this.up) this.stop('upper', .16); f?.(); } }
  }
  update(dt, visible = true) {
    this.t += dt; if (this.fl > 0 && (this.fl -= dt) <= 0) { if (this.flShared) { this.flShared = false; this.useMat(G.mat.charShared(this.matOpts)); } else if (this.personal) { this.u.uFlash.value.w = 0; this.release(); } } const a = this.a, b = this.b, up = this.up; this.step(a, dt); this.step(this.up, dt); if (!this.a) return; const A = this.a;
    A.w = Math.min(1, A.w + dt / A.fade); if (A.w >= 1) this.b = null; else if (this.b && !this.b.done) this.b.t = this.b.loop ? (this.b.t + dt * this.b.speed) % this.b.clip.dur : Math.min(this.b.clip.dur, this.b.t + dt * this.b.speed);
    if (up) { this.upW = clamp(this.upW + (up.out ? -dt / up.fade : dt / up.fade)); if (up.out && this.upW <= 0) this.up = null; } for (let q = Math.min(.12, dt); q > 0; q -= .02) { const h = Math.min(q, .02); this.sqv += (-this.sq * 260 - this.sqv * 16) * h; this.sq += this.sqv * h; } if (!visible) return; void a; void b;
    const { rig } = this, tt = (x) => (x.proc && DUR[x.proc] ? (this.t % x.clip.dur) : x.t); if (this.b) { pose(rig, this.b.clip, tt(this.b), this.p, this.q, this.s, 1, null, this.touched); pose(rig, A.clip, tt(A), this.p, this.q, this.s, A.w * A.w * (3 - 2 * A.w), null, this.touched); } else pose(rig, A.clip, tt(A), this.p, this.q, this.s, 1, null, this.touched);
    if (this.up && this.upW > .01) pose(rig, this.up.clip, this.up.t, this.p, this.q, this.s, this.upW, rig.upper, null);
    this.procedural(A); worlds(rig, this.p, this.q, this.s, this.W); palette(rig, this.W, this.skel.boneMatrices); this.skel.boneTexture.needsUpdate = true;
    for (const k in this.slots) { const { g, j } = this.slots[k], w = this.W, o = j * 12; g.matrix.set(w[o], w[o + 3], w[o + 6], w[o + 9], w[o + 1], w[o + 4], w[o + 7], w[o + 10], w[o + 2], w[o + 5], w[o + 8], w[o + 11], 0, 0, 0, 1); g.matrixWorldNeedsUpdate = true; }
  }
  /** Chuyển động thêm cho con không có clip: nhún, lắc, chồm, ngã. */
  procedural(A) {
    const I = this.inner, k = A.proc, h = this.h; let y = 0, z = 0, rx = 0, rz = 0, sy = 1; if (k && !this.human) {
      const u = clamp(A.t / A.dur); if (k === 'walk' || k === 'run') { const s = A.t * (k === 'run' ? 15 : 10); y = Math.abs(Math.sin(s)) * h * (k === 'run' ? .2 : .12); rz = Math.sin(s) * .13; rx = .06; sy = 1 + Math.cos(s * 2) * .05; } else if (/attack|cast/.test(k)) { const w = u < .45 ? -(u / .45) * .22 : Math.sin(clamp((u - .45) / .55) * Math.PI) * .55; z = w * h * .7; rx = w * .8; sy = u < .45 ? 1 - u * .25 : 1.08; } else if (k === 'death') { rz = Math.min(1, u * 1.6) ** 2 * 1.5; y = Math.sin(rz) * this.r * .5; } else if (k === 'jump') { y = Math.sin(u * Math.PI) * h * .6; } else if (k === 'hit') { rx = -Math.sin(u * Math.PI) * .3; } else if (k === 'spawn') sy = Math.max(.02, u * (2 - u)); else if (k === 'sleep') { sy = .86 + Math.sin(this.t * 1.6) * .03; rz = .1; } else if (k === 'eat') rx = .3 + Math.sin(this.t * 9) * .12; else if (k === 'dance') { y = Math.abs(Math.sin(this.t * 7)) * h * .25; rz = Math.sin(this.t * 7) * .25; }
    } sy *= 1 + clamp(this.sq, -.6, .6); I.position.set(0, y, z); I.rotation.set(rx, 0, rz); const q = 1 / Math.sqrt(Math.max(.2, sy)); I.scale.set(q, sy, q);
  }
  useMat(m) { this.mat = m; this.u = m.userData.u; for (const k in this.meshes) this.meshes[k].material = m; }
  /** Lần đầu cần hiệu ứng riêng (tint/glow/dissolve/look/fade): tách khỏi vật liệu dùng chung. */
  own() {
    if (this.personal) return; const prev = this.flShared ? this.u.uFlash.value : null;
    this.personal = true; this.flShared = false; this.useMat(G.mat.char(this.matOpts));
    if (prev && this.fl > 0) this.u.uFlash.value.copy(prev);
  }
  /** Trả về vật liệu dùng chung khi mọi hiệu ứng riêng đã tắt, tránh tăng số draw call khi đánh đông quái. */
  release() {
    if (!this.personal) return; const u = this.u;
    if (this.fl > 0 || u.uTintC.value.w > .001 || u.uEmit.value.w > .001 || u.uLook.value !== 0 || u.uDissolve.value > .001) return;
    const old = this.mat; this.personal = false; this.useMat(G.mat.charShared(this.matOpts)); old.dispose();
  }
  flash(c = 0xffffff, d = .12) {
    col.set(c);
    if (!this.personal) {
      const k = (this.matOpts.atlas ? 'A' : 'B') + ':' + (this.matOpts.bright ?? 1) + ':fl:' + col.getHexString();
      let m = G.mat.charPool.get(k);
      if (!m && G.mat.charPool.size < 24) { m = G.mat.char(this.matOpts); m.userData.u.uFlash.value.set(col.r, col.g, col.b, .9); G.mat.charPool.set(k, m); }
      if (m) { this.flShared = true; this.fl = d; this.useMat(m); return; }
    }
    this.own(); this.u.uFlash.value.set(col.r, col.g, col.b, .9); this.fl = d;
  }
  tint(c, k = .7) { if (c == null || k <= 0) { if (this.personal) { this.u.uTintC.value.w = 0; this.release(); } return; } this.own(); col.set(c); this.u.uTintC.value.set(col.r, col.g, col.b, k); }
  look(l) { const v = G.mat.LOOKS[l] ?? 0; if (!v) { if (this.personal) { this.u.uLook.value = 0; this.release(); } return; } this.own(); this.u.uLook.value = v; }
  glow(c, k = 0) { if (c == null || k <= 0) { if (this.personal) { this.u.uEmit.value.w = 0; this.release(); } return; } this.own(); col.set(c); this.u.uEmit.value.set(col.r, col.g, col.b, k); }
  dissolve(k) { if (k <= 0) { for (const s in this.slots) this.slots[s].g.visible = true; if (this.personal) { this.u.uDissolve.value = 0; this.release(); } return; } this.own(); if (!('DISSOLVE' in this.mat.defines)) { this.mat.defines.DISSOLVE = ''; this.mat.needsUpdate = true; } this.u.uDissolve.value = k; for (const s in this.slots) this.slots[s].g.visible = k < .4; }
  fade(k) { this.root.visible = k > .02; if (k >= 1) { if (this.personal) { this.u.uDissolve.value = 0; this.release(); } return; } this.own(); if (!('DISSOLVE' in this.mat.defines)) { this.mat.defines.DISSOLVE = ''; this.mat.needsUpdate = true; } this.u.uDissolve.value = 1 - k; }
  squash(k = .3) { this.sqv -= k * 9; }
  ghost(v) { for (const k in this.meshes) this.meshes[k].castShadow = !v && this.shadowOk; }
  /** Vị trí thế giới của một điểm gắn. */
  socket(s, out = V) {
    this.root.updateWorldMatrix(true, false); const I = this.inner; I.updateMatrix(); M.multiplyMatrices(this.root.matrixWorld, I.matrix); const j = s === 'chest' ? this.rig.idx('chest') : s === 'head' ? this.rig.idx('head') : this.rig.idx('handslot' + s);
    if (j >= 0) { const o = j * 12 + 9; out.set(this.W[o], this.W[o + 1] + (s === 'head' ? .5 : 0), this.W[o + 2]); } else out.set(0, this.h * (s === 'head' ? .95 : .6), this.r * (s === 'chest' ? .2 : .7)); return out.applyMatrix4(M);
  }
  dispose() { this.skel.dispose(); if (this.personal) this.mat.dispose(); this.root.removeFromParent(); }
}
void damp;
export function createChar(m, o = {}) {
  if (!D) throw new Error('Chưa tải gói nhân vật'); if (typeof m === 'string' && !D.rigs[m]) { console.warn('Thiếu nhân vật', m); m = 'c_slime'; } return new CharView(m, o);
}
