// 操作說明：右上角的「?」或按 ? 打開，樣式和其他對話框一樣（背後的畫面變暗、跟著日間／夜間主題）。
//
// - 三頁：第 1 頁「畫面與滑鼠」（畫面示意圖＋各區域的說明、滑鼠點擊的差異、圓圈的樣子），第 2 頁「快捷鍵」，
//   第 3 頁「關於」（GitHub 原始碼、支持作者一起做公益：各團體官方捐款頁的連結）。
// - 換頁：上方的分頁、下方的「上一頁／下一頁」與圓點、鍵盤 ←→；兩頁疊在同一格裡，卡片高度不會跳動。
// - 關閉：Esc、再按一次 ?、右上角 ✕、點卡片外面，或在最後一頁按「完成」。
// - 再打開時回到上次看的那一頁。
import { $ } from './util.js';
import { t } from './i18n.js';

const PAGES = 3;
let page = 0;

/** 說明是否開著（main.js 的鍵盤處理用） */
export function isHelpOpen() { return $('#helpDlg').classList.contains('show'); }

/** 打開說明（停在上次看的那一頁） */
export function openHelp() {
  show(page, 0);
  $('#helpDlg').classList.add('show');
  $('#hNext').focus();
}

/** 關閉說明，焦點還給右上角的「?」 */
export function closeHelp() {
  if (!isHelpOpen()) return;
  $('#helpDlg').classList.remove('show');
  $('#helpBtn').focus();
}

/** 打開或關閉（按 ? 用） */
export function toggleHelp() { isHelpOpen() ? closeHelp() : openHelp(); }

/** 切到第 p 頁；dir = 1 往後、-1 往前（新的一頁從那一側滑進來），0 = 不播動畫 */
function show(p, dir) {
  page = Math.max(0, Math.min(PAGES - 1, p));
  document.querySelectorAll('#helpDlg .hpage').forEach(s => {
    const on = +s.dataset.page === page;
    s.classList.toggle('on', on);
    s.classList.remove('from-l', 'from-r');
    if (on && dir) { void s.offsetWidth; s.classList.add(dir > 0 ? 'from-r' : 'from-l'); }
    s.setAttribute('aria-hidden', String(!on));
  });
  document.querySelectorAll('#helpDlg .htabs button, #hDots button').forEach(b => {
    const on = +b.dataset.page === page;
    b.classList.toggle('on', on);
    if (b.getAttribute('role') === 'tab') b.setAttribute('aria-selected', String(on));
  });
  $('#hNum').textContent = `${page + 1} / ${PAGES}`;
  $('#hPrev').style.visibility = page === 0 ? 'hidden' : '';
  $('#hNext').textContent = page === PAGES - 1 ? t('完成') : t('下一頁 ›');
}

/** 往前或往後翻一頁（最後一頁再往後 = 關閉） */
function step(d) {
  if (d > 0 && page === PAGES - 1) { closeHelp(); return; }
  if (page + d < 0 || page + d >= PAGES) return;
  show(page + d, d);
}

/** 說明開著時的鍵盤：Esc 或 ? 關閉，←→ 換頁；其他按鍵不往下傳 */
export function helpKey(e) {
  if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); closeHelp(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); if (page < PAGES - 1) show(page + 1, 1); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); if (page > 0) show(page - 1, -1); }
}

/** 綁定「?」按鈕、分頁、圓點、上一頁／下一頁、✕；點卡片外面的暗色區域也會關閉 */
export function initHelp() {
  $('#helpBtn').onclick = toggleHelp;
  $('#hClose').onclick = closeHelp;
  $('#hPrev').onclick = () => step(-1);
  $('#hNext').onclick = () => step(1);
  document.querySelectorAll('#helpDlg .htabs button, #hDots button').forEach(b => {
    b.onclick = () => { const p = +b.dataset.page; if (p !== page) show(p, p > page ? 1 : -1); };
  });
  $('#helpDlg').addEventListener('mousedown', e => { if (e.target.id === 'helpDlg') closeHelp(); });
  addEventListener('langchange', () => show(page, 0)); // 「下一頁／完成」跟著換語言
  show(0, 0);
}
