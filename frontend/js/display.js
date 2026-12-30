// 「Aa」顯示設定：外觀主題（夜間、日間、跟隨系統）與文字大小（5 段）。
// 選擇存在後端的設定檔（/api/display）：每次啟動網址的埠號都不同，瀏覽器的 localStorage 和縮放都留不住。
// 配色在 style.css 開頭的變數（<html data-theme>），文字大小是 CSS 變數 --fs 的倍率。
// 使用者切換主題時，新主題的畫面像海浪一樣掃過去（View Transitions；換成夜間由左往右、換成日間由右往左）。
import { state } from './state.js';
import { $, api, toast, reduceMotion } from './util.js';
import { t } from './i18n.js';

/** Windows 的「應用程式模式」是不是淺色 */
const lightQuery = matchMedia('(prefers-color-scheme: light)');
/** 主題的名稱（中文原文，顯示時用 t() 翻譯） */
const THEME_NAME = { light: '日間', dark: '夜間', system: '跟隨系統' };
/** 文字大小的 5 段：代碼 → [名稱（中文原文）, 倍率]（代碼與後端 settings.rs 的 TEXT_SIZES 相同） */
const SIZES = { s: ['小', 0.9], m: ['標準', 1], l: ['大', 1.15], xl: ['特大', 1.3], xxl: ['超大', 1.5] };
/** 文字大小由小到大的順序（A−／A＋ 一次移一格） */
const SIZE_ORDER = ['s', 'm', 'l', 'xl', 'xxl'];

let theme = 'system'; // 使用者選的主題
let size = 'm';       // 使用者選的文字大小
let sweepId = 0;      // 最近一次海浪轉場的編號（連續切換時，只讓最後一次清掉標記）

/** 目前實際顯示的主題（跟隨系統時看 Windows 的設定） */
const actualTheme = () => theme === 'system' ? (lightQuery.matches ? 'light' : 'dark') : theme;

/**
 * 套用主題。animate 為 true 且主題真的改變時播放海浪轉場：
 * 瀏覽器先拍下舊畫面，換好主題後，style.css 用「邊緣是浪」的遮罩把新畫面掃過去。
 */
function applyTheme(animate) {
  const root = document.documentElement;
  const actual = actualTheme();
  const set = () => { root.dataset.theme = actual; };
  if (animate && root.dataset.theme && root.dataset.theme !== actual && document.startViewTransition && !reduceMotion()) {
    const my = ++sweepId;
    root.dataset.sweep = actual === 'dark' ? 'ltr' : 'rtl';
    const t = document.startViewTransition(set);
    t.finished.finally(() => { if (my === sweepId) delete root.dataset.sweep; });
  } else {
    set();
  }
  updateUi();
}

/** 更新選單上的選取狀態、文字大小的名稱與圓點、按鈕的提示文字 */
function updateUi() {
  document.querySelectorAll('#dTheme button').forEach(b => {
    const on = b.dataset.theme === theme;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  const i = SIZE_ORDER.indexOf(size);
  const name = t(SIZES[size][0]), scale = SIZES[size][1];
  const label = $('#dSizeName');
  if (label) label.textContent = `${name} ${Math.round(scale * 100)}%`;
  document.querySelectorAll('#dDots button').forEach((b, k) => {
    b.classList.toggle('fill', k <= i);
    b.setAttribute('aria-pressed', k === i);
    const [n, sc] = SIZES[SIZE_ORDER[k]];
    b.title = `${t(n)} ${Math.round(sc * 100)}%`;
    b.setAttribute('aria-label', t('文字{name}', { name: t(n) }));
  });
  $('#dDown')?.classList.toggle('end', i === 0);
  $('#dUp')?.classList.toggle('end', i === SIZE_ORDER.length - 1);
  const btn = $('#dispBtn');
  if (btn) {
    const actual = actualTheme();
    btn.title = theme === 'system'
      ? t('顯示設定：跟隨系統（目前是{actual}）、文字{size}', { actual: t(THEME_NAME[actual]), size: name })
      : t('顯示設定：{theme}、文字{size}', { theme: t(THEME_NAME[theme]), size: name });
  }
}

/** 套用文字大小：設定 --fs，重新量右上角的寬度，並通知圖表重畫標籤（viz.js 監聽 textsizechange） */
function applySize() {
  const scale = SIZES[size][1];
  document.documentElement.style.setProperty('--fs', String(scale));
  state.fontScale = scale;
  updateUi();
  measureCorner();
  dispatchEvent(new Event('textsizechange'));
}

/** 切換主題；save 為 true 時是使用者自己選的：播放海浪轉場並存到設定檔（載入時套用設定則不必） */
export function setTheme(m, save) {
  theme = THEME_NAME[m] ? m : 'system';
  applyTheme(save);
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

/** A−／A＋ 按鈕與快速鍵用：+1 放大一段、-1 縮小一段、0 還原標準；toastIt 時短暫顯示目前的大小 */
export function stepTextSize(delta, toastIt = true) {
  const i = SIZE_ORDER.indexOf(size);
  const next = delta === 0 ? 'm' : SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, i + delta))];
  setTextSize(next, true);
  if (toastIt) toast(t('文字大小：{name}（{pct}%）', { name: t(SIZES[next][0]), pct: Math.round(SIZES[next][1] * 100) }));
}

/** 選單是否開著（main.js 的 Esc 處理用） */
export function isDispMenuOpen() { return $('#dispMenu').classList.contains('show'); }
/** 關閉「Aa」選單 */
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

/** 綁定「Aa」按鈕與選單；Windows 切換深淺色時，「跟隨系統」會立刻跟著變（也有海浪轉場） */
export function initDisplay() {
  $('#dispBtn').onclick = e => { e.stopPropagation(); isDispMenuOpen() ? closeDispMenu() : openMenu(); };
  document.querySelectorAll('#dTheme button').forEach(b => { b.onclick = () => setTheme(b.dataset.theme, true); });
  // 文字大小：A−／A＋ 一次一段；中間的 5 個圓點可以直接點選
  $('#dDown').onclick = () => stepTextSize(-1, false);
  $('#dUp').onclick = () => stepTextSize(1, false);
  $('#dDots').innerHTML = SIZE_ORDER.map(k => `<button data-size="${k}"></button>`).join(''); // 提示文字在 updateUi 填
  document.querySelectorAll('#dDots button').forEach(b => { b.onclick = () => setTextSize(b.dataset.size, true); });
  $('#dReset').onclick = () => { setTheme('system', true); setTextSize('m', true); };
  // 點選單以外的地方就關閉
  addEventListener('mousedown', e => {
    if (isDispMenuOpen() && !e.target.closest('#dispMenu, #dispBtn')) closeDispMenu();
  });
  lightQuery.addEventListener('change', () => { if (theme === 'system') applyTheme(true); });
  // 視窗大小改變：重新量右上角，開著的選單也跟著移到「Aa」按鈕下方，不會被切掉
  addEventListener('resize', () => { measureCorner(); if (isDispMenuOpen()) openMenu(); });
  // 切換語言：選單上的文字大小名稱、圓點與「Aa」的提示跟著換；右上角的寬度也重新量
  addEventListener('langchange', () => { updateUi(); measureCorner(); });
  applyTheme(false);
  applySize();
}

// 載入時先依 Windows 的設定套用主題，避免設定檔讀進來之前閃一下不對的顏色
applyTheme(false);
