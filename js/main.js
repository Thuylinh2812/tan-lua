// Khởi động, vòng lặp khung hình và máy trạng thái của game.
import { G } from './core/g.js';
import { hashSeed } from './core/rng.js';
import { makeRules } from './data/modes.js';
import './systems/settings.js';
import './engine/renderer.js';
import './engine/assets.js';
import './engine/input.js';
import './systems/stats.js';
import './systems/time.js';
import './world/levels.js';
import './world/props.js';
import './systems/build.js';
import './entities/player.js';
import './entities/entities.js';
import './systems/combat.js';
import './systems/skills.js';
import './systems/roles.js';
import './systems/inventory.js';
import './systems/drops.js';
import './systems/craft.js';
import './systems/farm.js';
import './systems/fishing.js';
import './systems/survival.js';
import './entities/pets.js';
import './systems/interact.js';
import './systems/perks.js';
import './entities/bosses.js';
import './systems/beacons.js';
import './systems/chests.js';
import './systems/landmarks.js';
import './systems/spawner.js';
import './systems/raids.js';
import './systems/events.js';
import './systems/siege.js';
import './systems/depths.js';
import './systems/portals.js';
import './systems/warn.js';
import './systems/quests.js';
import './systems/achievements.js';
import './systems/guide.js';
import './entities/spirit.js';
import './systems/merchant.js';
import './systems/settlers.js';
import './systems/save.js';
import './systems/cloud.js';
import './engine/lights.js';
import './engine/fx.js';
import './engine/audio.js';
import './engine/camera.js';
import './world/sky.js';
import './ui/ui.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const boot = (k, text) => { const b = $('boot-b'), t = $('boot-t'); if (b) b.style.width = Math.max(3, k * 100) + '%'; if (t && text) t.textContent = text; };
// Màn hình báo lỗi khởi động, kèm cách sửa khi trình duyệt không cho dùng đồ họa 3D
const bootFail = (e) => {
  const t = $('boot-t'), b = $('boot'); b?.classList.add('err'); if (!t) return;
  const fix = ['Chrome hoặc Edge: vào Cài đặt, mục Hệ thống, bật tăng tốc đồ họa (Use graphics acceleration when available), rồi bấm Khởi chạy lại.', 'Đóng hẳn trình duyệt rồi mở lại: card đồ họa có thể vừa bị treo.', 'Vẫn lỗi: gõ chrome://gpu (Edge: edge://gpu) vào thanh địa chỉ. Dòng WebGL2 phải ghi Hardware accelerated; nếu ghi Unavailable hoặc Disabled, hãy cập nhật driver card đồ họa.', 'Đang dùng Remote Desktop hoặc máy ảo: mở game trên máy thật hoặc trên điện thoại.'];
  t.textContent = !e?.webgl ? 'Không khởi động được: ' + (e?.message ?? e) : e.gl1 ? 'Trình duyệt hoặc card đồ họa chỉ có WebGL 1, còn game cần WebGL 2.' : 'Trình duyệt đang tắt đồ họa 3D (WebGL) nên game chưa vẽ được.';
  const L = !e?.webgl ? ['Tải lại trang. Nếu vẫn lỗi, chụp màn hình này gửi người làm game.'] : e.gl1 ? ['Cập nhật trình duyệt lên bản mới nhất.', 'Cập nhật driver card đồ họa.', fix[3]] : fix;
  const ol = document.createElement('ol'), bt = document.createElement('button'); ol.className = 'boot-help'; for (const s of L) { const li = document.createElement('li'); li.textContent = s; ol.append(li); }
  bt.className = 'boot-retry'; bt.type = 'button'; bt.textContent = 'Tải lại trang'; bt.onclick = () => { try { location.reload(); } catch { /* khung xem chặn thì người chơi tự tải lại */ } }; t.after(ol, bt);
};
const bootShow = (on) => $('boot')?.classList.toggle('off', !on);
export const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
const errSeen = new Map();
function guard(s, fn, arg, arg2) {
  if (!s[fn]) return;
  try { return s[fn](arg, arg2); } catch (e) { const k = s.id + '.' + fn + e.message, n = (errSeen.get(k) ?? 0) + 1; errSeen.set(k, n); if (n <= 2) console.error(`[${s.id}.${fn}]`, e); }
}
G.each = (fn, a, b) => { for (const s of G.systems) guard(s, fn, a, b); };
G.setPaused = (v) => { G.paused = !!v; };
G.hit = 0; // giây khựng hình còn lại khi trúng đòn mạnh

G.startGame = async (o) => {
  const opts = { mode: 'journey', diff: 'normal', cls: 'warrior', name: 'Lữ Khách', seed: Math.floor(Math.random() * 1e9), slot: 0, data: null, ...o };
  opts.seedNum = typeof opts.seed === 'number' ? opts.seed : hashSeed(opts.seed);
  if (G.state === 'play' || G.state === 'dead' || G.state === 'win') endGame();
  G.state = 'loading'; G.opts = opts; G.rules = makeRules(opts.mode, opts.diff); G.now = 0; G.timeScale = 1; G.paused = false;
  boot(.05, opts.data ? 'Đang trở lại hòn đảo…' : 'Đang tạo thế giới…'); bootShow(true); await breathe(); await breathe();
  G.stats.clear(); G.each('newGame', opts); await breathe();
  await G.levels.first(opts, (k, t) => boot(.1 + k * .75, t)); await breathe();
  if (opts.data) G.each('load', opts.data, opts);
  boot(.92, 'Đánh thức muông thú…'); await breathe();
  G.each('start'); G.each('levelIn', G.world);
  G.state = 'play'; G.bus.emit('game:start', { opts }); G.bus.emit('level:enter', { level: G.world });
  await G.gfx.warm(); boot(1, 'Sẵn sàng'); bootShow(false);
};
function endGame() { G.bus.emit('game:end', {}); for (const s of [...G.systems].reverse()) guard(s, 'end'); G.world = null; G.player = null; }
G.quitToTitle = () => { if (['play', 'dead', 'win'].includes(G.state)) { if (G.state === 'play') G.save?.write?.(G.opts.slot); endGame(); } G.paused = false; G.state = 'title'; G.ui?.open?.('title'); G.bus.emit('title', {}); };

function step(dt) { G.dt = dt; G.now += dt; for (const s of G.systems) if (s.update) guard(s, 'update', dt); }
const mobile = matchMedia('(pointer:coarse)').matches;
G.fpsLimit = () => { const v = G.settings?.fpsCap ?? 'auto'; const base = v === 'auto' ? (mobile ? 60 : 0) : (+v > 0 ? +v : 0); if (mobile && (G.paused || G.state === 'title')) return Math.min(base || 24, 24); return base; };
let last = 0, acc = 0, nf = 0; G.fps = 60; G.jsMs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = ts; return; }
  const cap = G.fpsLimit(); if (cap > 0 && last > 0 && (ts - last) < (1000 / cap - 1.5)) return;
  const rdt = last > 0 ? Math.min(.12, Math.max(0, (ts - last) / 1000)) : 0; last = ts;
  acc += rdt; if (++nf >= 20) { G.fps = nf / Math.max(.001, acc); nf = acc = 0; }
  G.real += rdt; const t0 = performance.now();
  G.input.begin(rdt);
  let scale = G.timeScale; if (G.hit > 0) { G.hit -= rdt; scale *= .06; }
  if ((G.state === 'play' || G.state === 'dead') && !G.paused) { const n = Math.min(3, Math.ceil(rdt / .05)); for (let i = 0; i < n; i++) step(Math.min(.05, rdt / n) * scale); } else G.dt = 0;
  for (const s of G.systems) if (s.frame) guard(s, 'frame', rdt);
  G.input.end(); G.jsMs += (performance.now() - t0 - G.jsMs) * .05;
  G.gfx.render(rdt);
}

G.debug = {
  sim(sec, st = 1 / 30) { for (let t = 0; t < sec; t += st) { if (G.state !== 'play') break; G.input.begin(st); step(st); G.input.end(); } return G.now; },
  give: (id, n = 1) => G.inv.add(id, n), tp(x, z) { const p = G.player; p.x = x; p.z = z; p.y = G.world.height(x, z); G.cam.snap?.(); },
  spawn(type, n = 1, d = 5) { const out = [], p = G.player; for (let i = 0; i < n; i++) { const a = i / n * 6.283; out.push(G.ents.spawn(type, p.x + Math.sin(a) * d, p.z + Math.cos(a) * d)); } return out; },
  hour(h) { G.time.skipTo(h); G.sky.jump = true; }, god(v = true) { G.player.invul = v; }, killAll() { for (const e of [...G.ents.list]) if (e !== G.player && e.team === 'monster') G.combat.damage(e, { dmg: 1e6, by: G.player, noMods: true }); },
  level(n) { for (let i = 0; i < n; i++) G.xp?.(1e4); }, quest: (id) => G.quests?.debugStart?.(id), lm: (id) => { const l = G.world.landmark?.(id) ?? G.world.landmarks.find((x) => x.type === id); if (l) G.debug.tp(l.x, l.z + 4); return l; },
};
window.__game = G;
window.tanluaBack = () => { if (G.state === 'title' && document.querySelector('.ttl.v-home') && G.ui.panel === 'title') return false; for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'Escape', key: 'Escape' })); return true; };

(async () => {
  try {
    boot(.03, 'Đang nhóm lửa…'); G.gfx.setup($('view'), Q);
    await G.assets.boot((k, t) => boot(.05 + k * .8, t));
    for (const s of G.systems) { try { await s.init?.(); } catch (e) { console.error(`[${s.id}.init]`, e); } }
    boot(.95, 'Sắp xong…'); G.state = 'title'; requestAnimationFrame(frame);
    window.claude?.hot?.snapshot?.(() => (G.state === 'play' ? { save: G.save?.pack?.() ?? null } : {}));
    const auto = Q.get('auto');
    if (auto) await G.startGame({ mode: auto, cls: Q.get('cls') ?? 'warrior', diff: Q.get('diff') ?? 'normal', seed: Q.has('seed') ? +Q.get('seed') : 7, slot: -1 });
    else { G.ui?.open?.('title'); G.bus.emit('title', {}); bootShow(false); }
  } catch (e) { console.error(e); bootFail(e); }
})();
