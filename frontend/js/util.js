// 共用小工具：DOM、格式化、API 呼叫、提示訊息、節點名稱與路徑。
import { state, KIND, QS } from './state.js';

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
/** 畫面下方的短暫提示 */
export function toast(msg, isErr) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = isErr ? 'err' : '';
  t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.display = 'none'; }, isErr ? 5000 : 2600);
}

/** 節點的顯示名稱（合併節點顯示「其他 N 個較小的項目」） */
export function displayName(d) {
  return d.data.k === KIND.MERGED ? `其他 ${nf.format(d.data.m || 0)} 個較小的項目` : d.data.n;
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
