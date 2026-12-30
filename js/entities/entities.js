// SINH VẬT & NHÂN VẬT: sổ quản lý thực thể, vật lý cơ bản, đồng bộ mô hình, cái chết. Trí khôn nằm ở entities/ai.js (theo def.ai).
import * as THREE from 'three';
import { G } from '../core/g.js';
import { damp, dampAngle, rand, randInt } from '../core/util.js';
import { CREATURES } from '../data/creatures.js';
import { AI, hooks } from './ai.js';
/** Vật tĩnh giả làm nhân vật (nụ mầm, tim rễ…): cùng giao diện với CharView nhưng không có xương. */
class StaticView { constructor(id, o) { this.m = G.assets.mesh(id, { single: true, ...o }); this.root = new THREE.Group(); this.root.add(this.m); this.cur = {}; this.anims = new Set(); this.rig = { clip: () => null }; this.sqv = 0; this.sq = 0; this.k = 1; } play() { return .5; } stop() {} attach() {} setOutfit() {} look() {} glow() {} tint() {} ghost() {} flash() { this.sqv = 5; } squash(k) { this.sqv = k * 14; } dissolve(k) { this.k = 1 - k; } fade(k) { this.k = k; } socket(s, v) { return v.copy(this.root.position); } update(dt) { this.sqv += (-this.sq * 170 - this.sqv * 11) * dt; this.sq += this.sqv * dt; const s = 1 + this.sq * .35; this.m.scale.set(s * this.k, this.k / s, s * this.k); } dispose() { this.root.removeFromParent(); } }
const o = {}, FR = { player: 1, pet: 1, settler: 1, summon: 1 };
export class Entity {
  constructor(type, x, z, q) {
    const d = CREATURES[type], mon = q.team !== 'pet' && q.team !== 'settler' && q.team !== 'summon' && d.kind !== 'animal', lv = q.lvl ?? 0, k = (1 + lv * .16) * (q.elite ? 1.9 : 1);
    Object.assign(this, { id: ++ents.ids, type, def: d, name: q.name ?? d.name, kind: d.kind, team: q.team ?? (d.kind === 'animal' ? 'wild' : 'monster'), level: q.level ?? G.world.id, x, z, y: 0, fy: d.float ?? 0, vx: 0, vz: 0, kx: 0, kz: 0, vy: 0, air: 0, yaw: q.yaw ?? rand(-3.1, 3.1), r: d.r, h: d.h, dmg: d.dmg * (1 + lv * .1) * (q.elite ? 1.35 : 1), spd: d.spd, alive: true, invul: false, elite: !!q.elite, boss: !!d.boss, lvl: lv, st: new Map(), slow: 1, home: q.home ?? { x, z }, opts: q, t: 0, ai: { state: 'idle', t: rand(.2, 1.6), target: null, cd: {}, aggro: false } });
    this.maxHp = Math.round(d.hp * k * (mon ? G.rules.enemyHp : 1)); this.hp = this.maxHp; this.view = d.static ? new StaticView(d.static, {}) : G.assets.char(d.m, { shadow: d.shadow }); const s = d.scale * (q.elite ? 1.18 : 1); this.scale = s; if (q.elite) { this.r *= 1.12; this.h *= 1.18; }
    this.view.root.scale.setScalar(s); if (d.look || q.elite) this.view.look(d.look ?? 'elite'); if (d.glow) this.view.glow(d.glow, .5); if (d.tint != null) this.view.tint(d.tint, .55); this.y = G.world.height(x, z); (G.levels?.group?.(this.level) ?? G.world.group).add(this.view.root); hooks(this); this.sync();
  }
  get canAct() { return this.alive && !this.st.has('stun') && !this.st.has('freeze'); }
  get canMove() { return this.canAct && !this.st.has('root') && this.air <= 0; }
  push(dx, dz, f) { if (this.boss) f *= .12; const m = Math.max(.4, this.r * 2.2); this.kx += dx * f / m; this.kz += dz * f / m; }
  /** Đi về một hướng với tốc độ cho trước, quay mặt mềm. */
  go(dx, dz, sp, dt, turn = 9) { const l = Math.hypot(dx, dz); if (l < 1e-3 || !this.canMove) return this.halt(dt); const s = sp * this.slow; this.vx = damp(this.vx, dx / l * s, 10, dt); this.vz = damp(this.vz, dz / l * s, 10, dt); this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), turn, dt); }
  halt(dt) { this.vx = damp(this.vx, 0, 12, dt); this.vz = damp(this.vz, 0, 12, dt); }
  face(x, z, dt, k = 12) { this.yaw = dampAngle(this.yaw, Math.atan2(x - this.x, z - this.z), k, dt); }
  distTo(e) { return Math.hypot(e.x - this.x, e.z - this.z); }
  update(dt) {
    this.t += dt; if (this.canAct && this.type !== 'player') (this.brain ?? AI[this.team === 'pet' ? 'pet' : this.team === 'settler' ? 'settler' : this.def.ai] ?? AI.hunter)(this, dt); else if (!this.st.has('root')) this.halt(dt);
    if (this.air > 0) { this.vy -= 22 * dt; this.air += this.vy * dt; if (this.air <= 0) { this.air = 0; this.vy = 0; this.onLand?.(); } }
    if (this.ridden) { this.y = G.world.height(this.x, this.z); const v = Math.hypot(this.vx, this.vz); this.view.play(v > 4 ? 'run' : v > .4 ? 'walk' : 'idle', { speed: v > .4 ? Math.max(.7, v / (v > 4 ? 9 : 2)) : 1 }); return; } const mx = (this.vx + this.kx) * dt, mz = (this.vz + this.kz) * dt; this.kx = damp(this.kx, 0, 7, dt); this.kz = damp(this.kz, 0, 7, dt); if (mx || mz) { G.col.move(this.x, this.z, this.r * .9, mx, mz, { fly: this.fy > .5 || this.air > .8, phase: this.kind === 'shadow' && this.def.phase, swim: this.def.swim, gates: this.team === 'pet' || this.team === 'settler' || this.team === 'summon' }, o); this.blocked = o.hit ? o.ref ?? true : null; this.x = o.x; this.z = o.z; }
    this.y = damp(this.y, G.world.height(this.x, this.z) + this.fy, this.fy ? 5 : 18, dt); const v = Math.hypot(this.vx, this.vz); if (!this.anim && this.air <= 0 && this.def.hop) this.view.play('idle'); else if (!this.anim) this.view.play(v > this.spd[1] * .55 ? 'run' : v > .25 ? 'walk' : 'idle', { speed: v > .25 ? Math.max(.7, v / (v > this.spd[1] * .55 ? this.spd[1] : this.spd[0])) : 1 });
  }
  sync() { const r = this.view.root; r.position.set(this.x, this.y + this.air, this.z); r.rotation.y = this.yaw; }
}
const ents = G.register({
  id: 'ents', list: [], ids: 0, Entity,
  spawn(type, x, z, q = {}) { if (!CREATURES[type] || !G.world) { console.warn('Không có sinh vật', type); return null; } const e = new Entity(type, x, z, q); this.list.push(e); G.bus.emit('entity:spawn', { e }); return e; },
  near(x, z, r, out = [], f) { out.length = 0; const id = G.world?.id; for (const e of this.list) if (e.alive && e.level === id && Math.hypot(e.x - x, e.z - z) < r + e.r && (!f || f(e))) out.push(e); return out; },
  nearest(x, z, r, f) { let b = null, m = r; const id = G.world?.id; for (const e of this.list) { if (!e.alive || e.level !== id || (f && !f(e))) continue; const d = Math.hypot(e.x - x, e.z - z) - e.r; if (d < m) { m = d; b = e; } } return b; },
  count(f) { let n = 0; for (const e of this.list) if (e.alive && (!f || f(e))) n++; return n; },
  remove(e) { const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); e.alive = false; e.gone = true; e.onRemove?.(); if (e !== G.player) e.view?.dispose(); },
  /** Giết: diễn hoạt chết, rơi đồ, kinh nghiệm. */
  kill(e, by, el) {
    if (!e.alive) return; e.alive = false; e.hp = 0; e.dead = 0; e.vx = e.vz = 0; e.view.play('death', { hold: true, loop: false }); G.bus.emit('entity:death', { e, by, el }); if (e === G.player) return; const mine = by && FR[by.team];
    if (!e.opts.noDrop) { const m = (G.rules.drops ?? 1) * (e.elite ? 1.7 : 1), L = G.stats.get('luck'); for (const [id, a, b, p] of e.def.drops) if (Math.random() < p * (p < 1 ? 1 + L : 1)) G.drops.spawn(id, Math.max(1, Math.round(randInt(a, b) * m)), e.x, e.z, { from: { x: e.x, y: e.y + e.h * .5, z: e.z } }); }
    if (mine && e.def.xp) G.xp?.(e.def.xp * (1 + e.lvl * .12) * (e.elite ? 2.5 : 1), e.x, e.y + e.h, e.z); if (e.boss) G.audio.play('boss_die');
  },
  update(dt) {
    const id = G.world.id, L = this.list; for (let i = L.length - 1; i >= 0; i--) { const e = L[i]; if (e.level !== id || e === G.player) continue; if (e.alive) e.update(dt); else { e.dead += dt; if (e.dead > 1.3) e.view.dissolve(Math.min(1, (e.dead - 1.3) / 1.1)); if (e.dead > 2.5) this.remove(e); } }
    const cf = G.cam.focus, R = Math.max(30, (G.cam.dist ?? 27) * 1.25 + 6), near = this._near ??= []; for (let i = 0; i < L.length; i++) { const a = L[i]; near[i] = a.alive && Math.max(Math.abs(a.x - cf.x), Math.abs(a.z - cf.z)) < R + a.r; }
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a.alive || a.level !== id) continue; for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (!b.alive || b.level !== id) continue; if (!near[i] && !near[j]) continue; const dx = b.x - a.x, dz = b.z - a.z, m = (a.r + b.r) * .92, q = dx * dx + dz * dz; if (q > m * m || q < 1e-6 || Math.abs((a.fy ?? 0) - (b.fy ?? 0)) > 2 || a.air > 1 || b.air > 1 || a.ghost || b.ghost || a.ridden || b.ridden) continue; const d = Math.sqrt(q), f = (m - d) / d * Math.min(1, dt * 10), wa = a.boss ? 0 : a === G.player ? .35 : b.boss ? 1 : .5, wb = b.boss ? 0 : b === G.player ? .35 : a.boss ? 1 : .5; this.nudge(a, -dx * f * wa, -dz * f * wa); this.nudge(b, dx * f * wb, dz * f * wb); } }
  },
  nudge(e, dx, dz) { G.col.move(e.x, e.z, e.r * .9, dx, dz, { fly: e.fy > .5 }, o); e.x = o.x; e.z = o.z; },
  frame(rdt) { const id = G.world?.id, f = G.cam.focus, R = Math.max(30, G.cam.dist * 1.25 + 6), lite = G.gfx.quality <= 1, dtA = G.dt > 0 ? rdt * G.timeScale * (G.hit > 0 ? .06 : 1) : 0; for (const e of this.list) { if (e === G.player) continue; const on = e.level === id, d = Math.max(Math.abs(e.x - f.x), Math.abs(e.z - f.z)), v = on && d < R + e.r; e.view.root.visible = v; if (!on) continue; if (v) e.sync(); if (lite && v && !e.boss && d > 14) { e._sdt = (e._sdt ?? 0) + dtA; if (((e._sf = (e._sf ?? 0) + 1) & 1) === 0) { e.view.update(e._sdt, true); e._sdt = 0; } } else { if (e._sdt) { e.view.update(dtA + e._sdt, v); e._sdt = 0; } else e.view.update(dtA, v); } } },
  levelOut() { for (const e of this.list) if (e !== G.player) e.view.root.visible = false; },
  end() { for (const e of [...this.list]) this.remove(e); this.list.length = 0; },
});
export default ents;
