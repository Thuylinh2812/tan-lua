// ĐIỀU KHIỂN: bàn phím, chuột, chạm và tay cầm ảo gộp thành các hành động chung.
import { G } from '../core/g.js';
import { clamp } from '../core/util.js';
const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'dn', ArrowDown: 'dn', KeyA: 'lf', ArrowLeft: 'lf', KeyD: 'rt', ArrowRight: 'rt', Space: 'dodge', KeyV: 'jump', KeyE: 'interact', KeyF: 'torch', KeyR: 'skill', KeyQ: 'rotL', KeyZ: 'rotR', KeyT: 'camMode', ShiftLeft: 'sprint', ShiftRight: 'sprint', Tab: 'bag', KeyI: 'bag', KeyC: 'craft', KeyB: 'build', KeyM: 'map', KeyJ: 'journal', KeyK: 'perks', KeyN: 'career', KeyX: 'use', Escape: 'pause', Digit1: 'hot1', Digit2: 'hot2', Digit3: 'hot3', Digit4: 'hot4', Digit5: 'hot5', Digit6: 'hot6', Digit7: 'hot7', Digit8: 'hot8' };
// Chữ Telex → phím vừa bấm: dấu thanh là phím s f r x j, ư ơ ă là w, đ là d, â ê ô là a e o; chữ thường không dấu là chính nó.
const TONE = { '\u0301': 'KeyS', '\u0300': 'KeyF', '\u0309': 'KeyR', '\u0303': 'KeyX', '\u0323': 'KeyJ' }, VNK = { 'ư': 'KeyW', 'ơ': 'KeyW', 'ă': 'KeyW', 'đ': 'KeyD', 'â': 'KeyA', 'ê': 'KeyE', 'ô': 'KeyO' };
export const telex = (k) => { if (typeof k !== 'string' || [...k].length !== 1) return null; const c = k.toLowerCase(); if (/^[a-z]$/.test(c)) return 'Key' + c.toUpperCase(); for (const m of c.normalize('NFD').slice(1)) if (TONE[m]) return TONE[m]; return VNK[c] ?? null; };
const UI_OK = new Set(['bag', 'craft', 'build', 'map', 'journal', 'perks', 'career', 'pause']);
const input = G.register({
  id: 'input', device: 'mouse', move: { x: 0, y: 0 }, aim: { x: 0, z: 0, on: false }, px: 0, py: 0, held: new Set(), edge: new Set(), rel: new Set(), lock: false, cineLock: false, st: null, keys: new Set(), wheel: 0,
  init() {
    const cv = G.gfx.canvas, typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName ?? '') || e.target?.isContentEditable;
    addEventListener('keydown', (e) => { if (typing(e)) return; const a = KEYS[e.code]; if (!a) return this.vn(e); if (e.ctrlKey || e.metaKey || e.altKey) return; if (G.state === 'play' || a === 'pause') e.preventDefault(); clearTimeout(this.soft[a]); if (e.repeat) return; this.device = 'mouse'; this.keys.add(a); this.press(a); });
    addEventListener('keyup', (e) => { const a = KEYS[e.code]; if (a) { clearTimeout(this.soft[a]); this.keys.delete(a); this.release(a); } }); addEventListener('blur', () => this.reset());
    cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { this.device = 'mouse'; this.px = e.clientX; this.py = e.clientY; this.aim.on = true; } });
    cv.addEventListener('pointerdown', (e) => { G.audio?.unlock?.(); if (e.pointerType !== 'mouse') { this.device = 'touch'; this.touchDown(e, cv); return; } this.device = 'mouse'; this.px = e.clientX; this.py = e.clientY; this.aim.on = true; this.press(e.button === 2 ? 'block' : e.button === 1 ? 'skill' : 'attack'); });
    addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.release(e.button === 2 ? 'block' : e.button === 1 ? 'skill' : 'attack'); });
    cv.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('contextmenu', (e) => { if (!typing(e)) e.preventDefault(); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey || e.altKey || e.shiftKey) G.cam.zoom(Math.sign(e.deltaY || e.deltaX)); else { this.wheel += e.deltaY; if (Math.abs(this.wheel) > 40) { this.press(this.wheel > 0 ? 'hotNext' : 'hotPrev'); this.release(this.wheel > 0 ? 'hotNext' : 'hotPrev'); this.wheel = 0; } } }, { passive: false });
  },
  /** Ngón tay trên khung hình (ngoài cần và nút): chạm nhanh để khoá mục tiêu, kéo 1 ngón để xoay góc nhìn 360° & chỉnh cao/thấp, hai ngón chụm/xoè để phóng to/thu nhỏ. */
  tp: new Map(), peek: null,
  touchDown(e, cv) { try { cv.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ } this.tp.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }); this.pd = 0; if (this.tp.size > 1) { const [a, b] = [...this.tp.values()]; this.pd = Math.hypot(a.x - b.x, a.y - b.y) || 1; } const mv = (v) => { const q = this.tp.get(v.pointerId); if (!q) return; const dx = v.clientX - q.x, dy = v.clientY - q.y; q.x = v.clientX; q.y = v.clientY; if (this.tp.size >= 2) { const [a, b] = [...this.tp.values()], d = Math.hypot(a.x - b.x, a.y - b.y); a.moved = b.moved = true; this.pd ||= d; if (d > this.pd * 1.28) { G.cam.zoom(-1); this.pd = d; } else if (d < this.pd * .78) { G.cam.zoom(1); this.pd = d; } return; } if (Math.hypot(q.x - q.x0, q.y - q.y0) > 8) q.moved = true; if (q.moved && G.state === 'play' && !G.paused) G.cam.orbit(dx, dy); };
    const up = (v) => { const q = this.tp.get(v.pointerId); if (!q) return; cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); this.tp.delete(v.pointerId); if (!q.moved && v.type === 'pointerup' && performance.now() - q.t < 450 && !this.tp.size) this.tapLock(q.x, q.y); }; cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); },
  /** Chạm vào quái trên màn hình để khoá mục tiêu (chạm lại để bỏ). Mọi đòn đánh sẽ quay về phía nó cho tới khi nó chết hoặc ra xa. */
  tapLock(x, y) { const p = G.player; if (!p?.alive || G.state !== 'play' || G.paused || !G.world) return; const o = G.cam.ground(x, y, {}), t = G.ents.nearest(o.x, o.z, 2.2, (e) => e !== p && e.alive && !e.hid && e.level === G.world.id && !G.combat.friendly(e) && e.team !== 'wild' || e.team === 'wild' && e.hp < e.maxHp); if (t && p.lock !== t) { p.lock = t; navigator.vibrate?.(10); G.audio.play('ui_click'); } else p.lock = null; },
  soft: {}, vnT: 0, vnK: null,
  /** Bộ gõ tiếng Việt (Unikey, EVKey kiểu Telex) chặn phím vừa bấm rồi gửi chữ có dấu thay vào, mất mã phím (w thành ư, as thành á).
   *  Đoán lại phím thật từ chữ cuối của loạt ký tự nó gửi. Không có keyup thì tự nhả sau 0,6 giây, trừ khi phím còn đang lặp. */
  vn(e) {
    if (e.code && e.code !== 'Unidentified' || e.ctrlKey || e.metaKey || e.altKey) return; const c = telex(e.key); if (!c) return; if (G.state === 'play') { e.preventDefault(); if (/[^\x00-\x7f]/.test(e.key)) G.ui?.hint?.('unikey', 'Bộ gõ tiếng Việt đang bật nên phím lúc ăn lúc không. Khi chơi hãy chuyển bộ gõ sang chữ E (gõ tiếng Anh).'); }
    this.vnK = c; clearTimeout(this.vnT); this.vnT = setTimeout(() => { const a = KEYS[this.vnK]; this.vnK = null; if (!a) return; this.device = 'mouse'; if (!this.keys.has(a)) { this.keys.add(a); this.press(a); } clearTimeout(this.soft[a]); this.soft[a] = setTimeout(() => { if (this.keys.delete(a)) this.release(a); }, 600); }, 12);
  },
  reset() { for (const a of [...this.held]) this.release(a); this.keys.clear(); this.st = null; },
  press(a) { this.held.add(a); this.edge.add(a); }, release(a) { if (this.held.delete(a)) this.rel.add(a); },
  virtual(a, on) { this.device = 'touch'; if (on) this.press(a); else this.release(a); }, stick(x, y) { this.device = 'touch'; const l = Math.hypot(x, y); this.st = l > .2 ? { x: x / l, y: y / l } : null; /* tốc độ cố định: chỉ lấy hướng */ }, aimStick(x, y) { this.as = Math.hypot(x, y) > .2 ? { x, y } : null; },
  ok(a) { return !((this.lock || this.cineLock) && !UI_OK.has(a)) && !(this.cineLock && a !== 'pause'); },
  down(a) { return this.ok(a) && this.held.has(a); }, pressed(a) { return this.ok(a) && this.edge.has(a); }, released(a) { return this.rel.has(a); }, eat(a) { this.edge.delete(a); },
  begin() {
    let x = 0, y = 0; if (this.st) { x = this.st.x; y = this.st.y; } else { const k = this.keys; x = (k.has('rt') ? 1 : 0) - (k.has('lf') ? 1 : 0); y = (k.has('up') ? 1 : 0) - (k.has('dn') ? 1 : 0); } if (this.lock || this.cineLock) x = y = 0; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.move.x = clamp(x, -1, 1); this.move.y = clamp(y, -1, 1);
    if (this.device === 'mouse') { if (this.aim.on && G.world) G.cam.ground(this.px, this.py, this.aim); } else if (this.as && G.player) { const a = Math.atan2(this.as.x, -this.as.y) , yaw = G.cam.yaw; const wx = Math.sin(a) , wy = Math.cos(a); this.aim.on = true; this.aim.x = G.player.x + (Math.cos(yaw) * wx - Math.sin(yaw) * wy) * 8; this.aim.z = G.player.z + (-Math.sin(yaw) * wx - Math.cos(yaw) * wy) * 8; } else this.aim.on = false;
    if (this.pressed('rotL')) G.cam.rotate(-1); if (this.pressed('rotR')) G.cam.rotate(1); if (this.pressed('camMode') && G.state === 'play' && !G.paused) G.cam.cycleMode();
  },
  /** Hướng di chuyển trong thế giới theo góc máy quay. */
  worldMove(out) { const { x, y } = this.move, a = G.cam.yaw; out.x = Math.cos(a) * x - Math.sin(a) * y; out.z = -Math.sin(a) * x - Math.cos(a) * y; return out; },

});
input.end = function () { this.edge.clear(); this.rel.clear(); };
export default input;
