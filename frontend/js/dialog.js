// 確認框：取代瀏覽器內建的 confirm()，樣式跟著日間／夜間主題，按鈕文字也可以寫清楚（例如「開啟」「重新掃描」）。
import { $ } from './util.js';
import { t } from './i18n.js';

let resolver = null; // 目前開著的確認框要回報結果的函式

/** 確認框是否開著（main.js 的鍵盤處理用） */
export function isConfirmOpen() { return $('#confirmDlg').classList.contains('show'); }

/** 關閉確認框並回報結果 */
function finish(ok) {
  if (!resolver) return;
  const done = resolver;
  resolver = null;
  $('#confirmDlg').classList.remove('show');
  done(ok);
}

/**
 * 顯示確認框，回傳 Promise<boolean>（按確定是 true）。
 * opts：title 標題、message 內容、ok／cancel 按鈕文字、danger 確定按鈕用紅色、
 *       focusCancel 預設焦點放在「取消」（可能有風險的動作，按 Enter 不會直接執行）
 */
export function askConfirm(opts) {
  finish(false); // 已經有一個開著：先當成取消
  const { title = t('確認'), message = '', ok = t('確定'), cancel = t('取消'), danger = false, focusCancel = false } = opts || {};
  $('#cTitle').textContent = title;
  $('#cMsg').textContent = message;
  $('#cOk').textContent = ok;
  $('#cOk').className = danger ? 'danger' : 'primary';
  $('#cCancel').textContent = cancel;
  $('#confirmDlg').classList.add('show');
  (focusCancel ? $('#cCancel') : $('#cOk')).focus();
  return new Promise(resolve => { resolver = resolve; });
}

/** 鍵盤：Esc 取消；Enter 交給目前有焦點的按鈕 */
export function confirmKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); finish(false); }
}

/** 綁定確認框的按鈕；按視窗外面的暗色區域等於取消 */
export function initDialog() {
  $('#cOk').onclick = () => finish(true);
  $('#cCancel').onclick = () => finish(false);
  $('#confirmDlg').addEventListener('mousedown', e => { if (e.target.id === 'confirmDlg') finish(false); });
}
