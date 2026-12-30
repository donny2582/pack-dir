// 外觀主題：日間、夜間、跟隨系統。
// 選擇存在後端的設定檔（/api/theme）；每次啟動網址的埠號都不同，瀏覽器的 localStorage 留不住。
// 實際的配色在 style.css 開頭的變數，這裡只負責切換 <html data-theme="light|dark">。
import { $, api, toast } from './util.js';

/** Windows 的「應用程式模式」是不是淺色 */
const lightQuery = matchMedia('(prefers-color-scheme: light)');
const ICON = { light: '☀', dark: '☾', system: '◐' };
const NAME = { light: '日間', dark: '夜間', system: '跟隨系統' };

let mode = 'system'; // 使用者的選擇：'light' | 'dark' | 'system'

/** 依目前的選擇（跟隨系統時看 Windows 的設定）套用配色，並更新按鈕與選單 */
function apply() {
  const actual = mode === 'system' ? (lightQuery.matches ? 'light' : 'dark') : mode;
  document.documentElement.dataset.theme = actual;
  const btn = $('#themeBtn');
  if (btn) {
    btn.textContent = ICON[mode];
    btn.title = `外觀：${NAME[mode]}${mode === 'system' ? `（目前是${NAME[actual]}）` : ''}`;
  }
  document.querySelectorAll('#themeMenu button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
}

/** 切換主題；save 為 true 時存到設定檔（使用者在選單上選的才存，載入時套用設定則不必） */
export function setTheme(m, save) {
  mode = NAME[m] ? m : 'system';
  apply();
  if (save) api('theme', { theme: mode }).catch(e => toast(e.message, true));
}

/** 選單是否開著（main.js 的 Esc 處理用） */
export function isThemeMenuOpen() { return $('#themeMenu').classList.contains('show'); }
export function closeThemeMenu() { $('#themeMenu').classList.remove('show'); }

/** 在按鈕下方打開選單 */
function openMenu() {
  const r = $('#themeBtn').getBoundingClientRect();
  const m = $('#themeMenu');
  m.classList.add('show');
  m.style.top = (r.bottom + 4) + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
}

/** 量右上角區塊的寬度，讓工具列右邊留出剛好的空間（文字內容改變後要重新量） */
export function measureCorner() {
  const w = $('#corner').offsetWidth;
  document.documentElement.style.setProperty('--corner-w', w + 'px');
}

/** 綁定主題按鈕與選單；Windows 切換深淺色時，「跟隨系統」會立刻跟著變 */
export function initTheme() {
  $('#themeBtn').onclick = e => { e.stopPropagation(); isThemeMenuOpen() ? closeThemeMenu() : openMenu(); };
  document.querySelectorAll('#themeMenu button').forEach(b => {
    b.onclick = () => { setTheme(b.dataset.mode, true); closeThemeMenu(); };
  });
  // 點選單以外的地方就關閉
  addEventListener('mousedown', e => {
    if (isThemeMenuOpen() && !e.target.closest('#themeMenu, #themeBtn')) closeThemeMenu();
  });
  lightQuery.addEventListener('change', () => { if (mode === 'system') apply(); });
  addEventListener('resize', measureCorner);
  apply();
  measureCorner();
}

// 載入時先依 Windows 的設定套用，避免設定檔讀進來之前閃一下不對的顏色
apply();
