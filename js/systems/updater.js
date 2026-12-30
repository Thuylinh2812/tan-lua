// KIỂM TRA CẬP NHẬT APK TUỲ CHỌN: đọc ./version.json (timeout ngắn, có cache, tách riêng khỏi 3 ô save & Firestore).
import { G } from '../core/g.js';

const CACHE_KEY = 'tanlua_upd_cache';
const SKIP_KEY = 'tanlua_upd_skip';
const CACHE_TTL = 15 * 60 * 1000; // 15 phút
const TIMEOUT_MS = 3500;
const FALLBACK_APK = location.hostname.endsWith('.github.io')
  ? `https://github.com/${location.hostname.split('.')[0]}/${location.pathname.split('/')[1]}/releases/download/apk/tan-lua-3d.apk`
  : null;

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };

const parse = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const code = Number(raw.versionCode);
  if (!Number.isFinite(code) || code <= 0) return null;
  const name = typeof raw.versionName === 'string' && raw.versionName.trim() ? raw.versionName.trim() : `2.0.${code}`;
  const url = typeof raw.apkUrl === 'string' && /^https?:\/\//i.test(raw.apkUrl) ? raw.apkUrl : FALLBACK_APK;
  if (!url) return null;
  const notes = Array.isArray(raw.notes) ? raw.notes.filter((x) => typeof x === 'string' && x.trim()).slice(0, 8) : [];
  return { versionCode: code, versionName: name, apkUrl: url, notes };
};

export const updater = {
  info: null,
  dismissed: false,
  expanded: false,
  busy: false,

  skippedCode() {
    const v = Number(lsGet(SKIP_KEY) ?? 0);
    return Number.isFinite(v) ? v : 0;
  },

  /** Trả về thông tin bản mới nếu đang chạy trong APK, có bản mới hơn, chưa bấm "Để sau" và chưa "Bỏ qua bản này". */
  available() {
    if (!(G.app > 0) || this.dismissed || !this.info) return null;
    if (this.info.versionCode <= G.appCode) return null;
    if (this.skippedCode() >= this.info.versionCode) return null;
    return this.info;
  },

  later() {
    this.dismissed = true;
    this.expanded = false;
  },

  skip() {
    if (this.info?.versionCode) lsSet(SKIP_KEY, this.info.versionCode);
    this.dismissed = true;
    this.expanded = false;
  },

  async check() {
    if (!(G.app > 0) || this.busy || this.dismissed) return;
    // Đọc cache cục bộ trước nếu còn hạn
    try {
      const c = JSON.parse(lsGet(CACHE_KEY) || 'null');
      if (c && Date.now() - c.at < CACHE_TTL && c.data) {
        this.info = parse(c.data);
        if (this.available()) G.bus.emit('updater');
        return;
      }
    } catch {}

    this.busy = true;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
    try {
      const res = await fetch('./version.json', { cache: 'no-store', signal: ctrl?.signal });
      if (!res.ok) return;
      const data = parse(await res.json());
      if (!data) return;
      this.info = data;
      lsSet(CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
      if (this.available()) G.bus.emit('updater');
    } catch {
      // Lỗi mạng / offline / timeout: bỏ qua im lặng, không chặn vào game
    } finally {
      if (timer) clearTimeout(timer);
      this.busy = false;
    }
  },
};
