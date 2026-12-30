// 共用小工具：DOM、格式化、API 呼叫、提示訊息、節點名稱與路徑。
import { state, KIND, QS } from './state.js';
import { t, lang } from './i18n.js';

/** document.querySelector 的簡寫 */
export const $ = s => document.querySelector(s);
/** 數字加上千分位（例如 12,345） */
export const nf = new Intl.NumberFormat('zh-TW');

/** 位元組換算成 B / KB / MB / GB / TB */
export function fmtSize(b) {
  b = Number(b) || 0;
  if (b < 1024) return nf.format(b) + ' B';
  const u = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let i = -1;
  do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
  return (b < 10 ? b.toFixed(2) : b < 100 ? b.toFixed(1) : b.toFixed(0)) + ' ' + u[i];
}

/**
 * Unix 秒 → 日期：中文「2024/03/02」，英文「2024-03-02」（不會有月、日順序看不懂的問題）。
 * month = true 時只到月份：「2024/03」「2024-03」
 */
export function fmtDate(sec, month) {
  const d = new Date(sec * 1000), sep = lang === 'en' ? '-' : '/';
  const ym = d.getFullYear() + sep + String(d.getMonth() + 1).padStart(2, '0');
  return month ? ym : ym + sep + String(d.getDate()).padStart(2, '0');
}

/** 毫秒時間 → 日期加時間（例如 2026/12/30 16:21，英文是 2026-12-30 16:21） */
export function fmtDateTime(ms) {
  const d = new Date(ms);
  return fmtDate(ms / 1000) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/** HTML 跳脫：放進 innerHTML 的文字一定要經過這裡 */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 字串太長時只保留結尾 n 個字 */
export function tail(s, n) {
  const a = Array.from(s);
  return a.length > n ? '…' + a.slice(-n).join('') : s;
}

/** 呼叫後端 API：body 為 undefined 時用 GET，否則 POST JSON。失敗時丟出帶有後端錯誤訊息的 Error。 */
export async function api(name, body) {
  const opt = body === undefined
    ? { method: 'GET', cache: 'no-store' }
    : { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const r = await fetch('/api/' + name + '?' + QS, opt);
  let j = null;
  try { j = await r.json(); } catch (_) { } // 不是 JSON（例如 404 的純文字）就當成沒有內容
  if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
  return j;
}

let toastTimer = 0; // 自動隱藏的計時器；新的訊息會重新計時
/** 提示訊息的圖示：成功、錯誤、一般 */
const TOAST_ICON = { ok: '✓', err: '✕', info: 'ℹ' };

/**
 * 畫面下方的提示訊息（從下方滑上來）。
 * kind：'ok' 成功（✓ 綠）、'err' 或 true 錯誤（✕ 紅）、其他是一般訊息（ℹ）。
 * 越長的訊息停留越久（最多 9 秒），也可以按 ✕ 關閉。
 */
export function toast(msg, kind) {
  const k = kind === true || kind === 'err' ? 'err' : kind === 'ok' ? 'ok' : 'info';
  const t = $('#toast');
  t.querySelector('.ticon').textContent = TOAST_ICON[k];
  t.querySelector('.tmsg').textContent = msg;
  t.className = k + ' show';
  clearTimeout(toastTimer);
  const ms = Math.min(9000, (k === 'err' ? 5000 : 2600) + String(msg).length * 45);
  toastTimer = setTimeout(hideToast, ms);
}

/** 關閉提示訊息 */
export function hideToast() {
  clearTimeout(toastTimer);
  $('#toast').classList.remove('show');
}

// 提示訊息的 ✕ 按鈕（模組在頁面最後才載入，這時元素已經存在）
document.querySelector('#toast .tclose')?.addEventListener('click', hideToast);

/** 使用者是否在 Windows 關閉了「動畫效果」（漣漪等裝飾動畫就不播放） */
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 節點的顯示名稱（合併節點顯示「其他 N 個較小的項目」） */
export function displayName(d) {
  return d.data.k === KIND.MERGED ? t('其他 {n} 個較小的項目', { n: nf.format(d.data.m || 0) }) : d.data.n;
}

/** 節點的完整路徑（合併節點沒有自己的路徑，用所在的資料夾） */
export function pathOf(d) {
  if (d.data.k === KIND.MERGED && d.parent) d = d.parent;
  const names = [];
  for (let n = d; n && n.parent; n = n.parent) names.push(n.data.n);
  names.reverse();
  const base = state.data.root;
  if (!names.length) return base;
  return (base.endsWith('\\') ? base : base + '\\') + names.join('\\');
}
