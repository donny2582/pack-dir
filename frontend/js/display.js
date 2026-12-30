// 「Aa」顯示設定：外觀主題（日間、夜間、跟隨系統）與文字大小（5 段）。
// 選擇存在後端的設定檔（/api/display）：每次啟動網址的埠號都不同，瀏覽器的 localStorage 和縮放都留不住。
// 配色在 style.css 開頭的變數（<html data-theme>），文字大小是 CSS 變數 --fs 的倍率。
import { state } from './state.js';
import { $, api, toast } from './util.js';

/** Windows 的「應用程式模式」是不是淺色 */
const lightQuery = matchMedia('(prefers-color-scheme: light)');
const THEME_NAME = { light: '日間', dark: '夜間', system: '跟隨系統' };
/** 文字大小的 5 段：代碼 → [名稱, 倍率]（代碼與後端 settings.rs 的 TEXT_SIZES 相同） */
const SIZES = { s: ['小', 0.9], m: ['標準', 1], l: ['大', 1.15], xl: ['特大', 1.3], xxl: ['超大', 1.5] };
const SIZE_ORDER = ['s', 'm', 'l', 'xl', 'xxl'];

let theme = 'system'; // 使用者選的主題
let size = 'm';       // 使用者選的文字大小

/** 套用主題（跟隨系統時看 Windows 的設定），並更新選單上的選取狀態 */
function applyTheme() {
  const actual = theme === 'system' ? (lightQuery.matches ? 'light' : 'dark') : theme;
  document.documentElement.dataset.theme = actual;
  document.querySelectorAll('#dTheme button').forEach(b => b.classList.toggle('on', b.dataset.theme === theme));
  const btn = $('#dispBtn');
  if (btn) btn.title = `顯示設定：${THEME_NAME[theme]}${theme === 'system' ? `（目前是${THEME_NAME[actual]}）` : ''}、文字${SIZES[size][0]}`;
}

/** 套用文字大小：設定 --fs，重新量右上角的寬度，並通知圖表重畫標籤（viz.js 監聽 textsizechange） */
function applySize() {
  const scale = SIZES[size][1];
  document.documentElement.style.setProperty('--fs', String(scale));
  state.fontScale = scale;
  document.querySelectorAll('#dSize button').forEach(b => b.classList.toggle('on', b.dataset.size === size));
  applyTheme(); // 按鈕的提示文字裡有文字大小
  measureCorner();
  dispatchEvent(new Event('textsizechange'));
}

/** 切換主題；save 為 true 時存到設定檔（使用者自己選的才存，載入時套用設定則不必） */
export function setTheme(m, save) {
  theme = THEME_NAME[m] ? m : 'system';
  applyTheme();
  if (save) api('display', { theme }).catch(e => toast(e.message, true));
}

/** 切換文字大小（代碼見 SIZES） */
export function setTextSize(key, save) {
  if (!SIZES[key]) key = 'm';
  const changed = key !== size;
  size = key;
  applySize();
  if (save && changed) api('display', { textSize: size }).catch(e => toast(e.message, true));
}

/** 快速鍵用：+1 放大一段、-1 縮小一段、0 還原標準；並短暫顯示目前的大小 */
export function stepTextSize(delta) {
  const i = SIZE_ORDER.indexOf(size);
  const next = delta === 0 ? 'm' : SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, i + delta))];
  setTextSize(next, true);
  toast(`文字大小：${SIZES[next][0]}（${Math.round(SIZES[next][1] * 100)}%）`);
}

/** 選單是否開著（main.js 的 Esc 處理用） */
export function isDispMenuOpen() { return $('#dispMenu').classList.contains('show'); }
export function closeDispMenu() { $('#dispMenu').classList.remove('show'); }

/** 在「Aa」按鈕下方打開選單（靠右對齊，不超出視窗） */
function openMenu() {
  const r = $('#dispBtn').getBoundingClientRect();
  const m = $('#dispMenu');
  m.style.top = (r.bottom + 6) + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
  m.classList.add('show');
}

/** 量右上角區塊的寬度，讓工具列右邊留出剛好的空間（文字內容或大小改變後要重新量） */
export function measureCorner() {
  const c = $('#corner');
  if (c) document.documentElement.style.setProperty('--corner-w', c.offsetWidth + 'px');
}

/** 綁定「Aa」按鈕與選單；Windows 切換深淺色時，「跟隨系統」會立刻跟著變 */
export function initDisplay() {
  $('#dispBtn').onclick = e => { e.stopPropagation(); isDispMenuOpen() ? closeDispMenu() : openMenu(); };
  document.querySelectorAll('#dTheme button').forEach(b => { b.onclick = () => setTheme(b.dataset.theme, true); });
  document.querySelectorAll('#dSize button').forEach(b => { b.onclick = () => setTextSize(b.dataset.size, true); });
  $('#dReset').onclick = () => { setTheme('system', true); setTextSize('m', true); };
  // 點選單以外的地方就關閉
  addEventListener('mousedown', e => {
    if (isDispMenuOpen() && !e.target.closest('#dispMenu, #dispBtn')) closeDispMenu();
  });
  lightQuery.addEventListener('change', () => { if (theme === 'system') applyTheme(); });
  addEventListener('resize', measureCorner);
  applyTheme();
  applySize();
}

// 載入時先依 Windows 的設定套用主題，避免設定檔讀進來之前閃一下不對的顏色
applyTheme();
