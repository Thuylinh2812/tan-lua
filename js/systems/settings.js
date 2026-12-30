// Cài đặt người chơi, lưu trong trình duyệt.
import { G } from '../core/g.js';
const MOBILE = matchMedia('(pointer:coarse)').matches;
const KEY = 'tanlua.settings', DEF = { master: .8, music: .55, sfx: .9, quality: 'auto', fpsCap: 'auto', occlude: !MOBILE, camMode: 'top', shake: true, numbers: true, autoAim: true, uiScale: 1, camAuto: false, fps: false, leftHand: false, layout: {}, zoomLv: 3 };
let v = { ...DEF }; try { v = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* chế độ riêng tư */ }
G.settings = v;
G.setSetting = (k, val) => { G.settings[k] = val; try { localStorage.setItem(KEY, JSON.stringify(G.settings)); } catch { /* bỏ qua */ } G.bus.emit('settings', { k, val }); };
