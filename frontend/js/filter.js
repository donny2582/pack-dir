// 篩選：圖例的副檔名（點選、滑鼠預覽）加上時間模式的時間範圍（timeline.js 框選），兩個條件要同時符合。
// 另外也算時間模式的「資料夾水溫」。
//
// - 點一下加入或移除一種副檔名，可以同時選好幾種；「其他 N 種」那一列一次加入或移除那幾種。
// - 滑鼠移到圖例的某一列時先預覽（還沒點，只是暫時突顯），移開就恢復。
// - 進入子資料夾時篩選保留；重新掃描或換資料夾時才清掉。
// - 符合的檔案加上 class "hit"（細亮邊），含有符合檔案的資料夾也是 "hit"（不變淡）；
//   <svg> 加上 class "filtering" 時，沒有 "hit" 的圓與標籤變淡或隱藏（樣式在 style.css 的「圖例篩選」）。
// - 水溫（tempOf）：有框選時間範圍時，看資料夾裡「落在範圍內的檔案」佔多少（越多越暖）；
//   沒有框選時，看資料夾裡最新的檔案是不是 7／14／30 天內改過的。
import { state, KIND } from './state.js';
import { extOf } from './colors.js';
import { t } from './i18n.js';

const DAY = 86400;
/** 預覽中的副檔名（滑鼠停在圖例的某一列；沒有時是 null） */
let preview = null;
/** 已經算過的命中結果：副檔名組合＋時間範圍 → 符合的節點 ID（檔案與它們的上層資料夾）。新的掃描結果時清空 */
const hitCache = new Map();
/** 目前生效的命中結果（null = 沒有篩選） */
let hits = null;
/** 資料夾水溫：節點 ID → 0（冷）～3（暖）；null = 還沒算（用到時才算） */
let temps = null;
/** 算水溫時用的是哪一棵樹（切換「依大小／依檔案數」會重建 d3 節點，要重算） */
let tempsRoot = null;
/** 篩選改變時要呼叫的函式（viz.js 重新套用圓圈的 class、chrome.js 更新圖例與統計） */
const listeners = [];

/**
 * 篩選改變時通知 fn(selChanged)：selChanged = 選取的副檔名或時間範圍有變（圖例與統計要重畫）；
 * false 代表只有預覽變了（圖例不重畫，滑鼠底下的那一列才不會一直被換掉）。
 */
export function onFilterChange(fn) { listeners.push(fn); }

/** 時間範圍是否生效（時間模式打開，而且有框選） */
const timeActive = () => state.timeOn && !!state.timeRange;

/** 修改時間 t（Unix 秒）是否在框選的時間範圍內（沒有框選時一律算在內） */
export function inTime(t) {
  if (!timeActive()) return true;
  const [a, b] = state.timeRange;
  return (t || 0) >= a && (t || 0) <= b;
}

/** 是否有任何篩選（副檔名或時間範圍；不含預覽）。Esc 用 */
export function hasFilter() { return state.filter.size > 0 || timeActive(); }

/** 現在是否正在篩選或預覽（圖上要不要變淡） */
export function filtering() { return hits !== null; }

/** 節點 ID 是否符合目前的篩選（沒有篩選時一律算符合） */
export function isHit(id) { return hits === null || hits.has(id); }

/** 實際生效的副檔名：選取的加上預覽中的 */
function activeExts() {
  if (!preview || !preview.length) return state.filter;
  const s = new Set(state.filter);
  for (const e of preview) s.add(e);
  return s;
}

/**
 * 算出符合的節點：副檔名在 exts 裡（exts 是空的就不限）、修改時間在 range 裡（null 就不限）的檔案，
 * 以及它們的每一層上層資料夾。整棵樹只走一次（往上找上層時，遇到已經標過的就停），結果快取起來。
 */
function computeHits(exts, range) {
  const key = [...exts].sort().join('\n') + '|' + (range ? range.join('-') : '');
  let s = hitCache.get(key);
  if (s) return s;
  s = new Set();
  if (state.root) {
    state.root.each(n => {
      if (n.children || n.data.k !== KIND.FILE) return;
      if (exts.size && !exts.has(extOf(n.data.n))) return;
      if (range) { const t = n.data.t || 0; if (t < range[0] || t > range[1]) return; }
      for (let p = n; p && !s.has(p.data.i); p = p.parent) s.add(p.data.i);
    });
  }
  if (hitCache.size > 24) hitCache.clear(); // 拖拉時間範圍時每一步都不一樣，不要無限累積
  hitCache.set(key, s);
  return s;
}

/** 重新計算命中結果並通知其他模組 */
function refresh(selChanged) {
  const exts = activeExts();
  const range = timeActive() ? state.timeRange : null;
  hits = exts.size || range ? computeHits(exts, range) : null;
  temps = null; // 水溫跟著時間範圍變，用到時再重算
  for (const fn of listeners) fn(selChanged);
}

/** 點圖例的一列：exts 全部已經選取時就全部移除，否則全部加入 */
export function toggleExts(exts) {
  const all = exts.every(e => state.filter.has(e));
  for (const e of exts) all ? state.filter.delete(e) : state.filter.add(e);
  preview = null; // 剛點的那一列不要再被預覽蓋掉（滑鼠移到別列時才重新預覽）
  refresh(true);
}

/** 預覽 exts（null = 取消預覽）；和目前的預覽一樣時什麼都不做 */
export function previewExts(exts) {
  const same = exts === preview || (exts && preview && exts.length === preview.length && exts.every((e, i) => e === preview[i]));
  if (same) return;
  preview = exts;
  refresh(false);
}

/** 設定時間範圍（[較舊, 較新] 的 Unix 秒；null = 取消框選）。preset 是快速選項的名稱 */
export function setTimeRange(range, preset) {
  state.timeRange = range;
  state.timePreset = range ? preset || null : null;
  refresh(true);
}

/** 時間模式打開或關閉之後：重新計算（水溫、時間範圍是否生效） */
export function refreshFilter() { refresh(true); }

/** 只取消副檔名的篩選（圖例的「全部顯示」） */
export function clearExtFilter() {
  if (!state.filter.size && !preview) return;
  state.filter.clear();
  preview = null;
  refresh(true);
}

/** 取消所有篩選：副檔名與時間範圍（Esc） */
export function clearFilter() {
  if (!state.filter.size && !preview && !state.timeRange) return;
  state.filter.clear();
  preview = null;
  state.timeRange = state.timePreset = null;
  refresh(true);
}

/** 新的掃描結果：清掉篩選與快取（不通知，loadData 之後會整個重畫） */
export function resetFilter() {
  state.filter.clear();
  preview = null;
  hits = null;
  temps = null;
  state.timeRange = state.timePreset = null;
  hitCache.clear();
}

// ───────── 資料夾水溫 ─────────

/** 比例 → 水溫：一半以上在範圍內最暖、兩成以上次之、有一些是微溫、一個都沒有是冷 */
const tempByShare = r => r >= 0.5 ? 3 : r >= 0.2 ? 2 : r > 0 ? 1 : 0;
/** 最新的修改時間 → 水溫：7 天內最暖、14 天內次之、30 天內微溫、更久是冷 */
const tempByAge = t => {
  const days = (state.now - t) / DAY;
  return days <= 7 ? 3 : days <= 14 ? 2 : days <= 30 ? 1 : 0;
};

/**
 * 算出每個資料夾的水溫（整棵樹走一次）：
 * - 有框選時間範圍：倒著走先序排列的節點（子孫一定先走到），把「檔案數」與「落在範圍內的檔案數」加到上層；
 *   一個檔案都沒有（例如收合的資料夾）的不上色。
 * - 沒有框選：直接看資料夾的修改時間（後端算好的「裡面最新的檔案」）。
 */
function computeTemps() {
  temps = new Map();
  tempsRoot = state.root;
  if (!state.root) return;
  const order = state.root.descendants();
  const dirLike = n => n.data.k === KIND.DIR || n.data.k === KIND.COLLAPSED;
  if (!timeActive()) {
    for (const n of order) if (dirLike(n) && n.data.t) temps.set(n.data.i, tempByAge(n.data.t));
    return;
  }
  for (const n of order) { n._tc = 0; n._ti = 0; }
  for (let i = order.length - 1; i >= 0; i--) {
    const n = order[i];
    if (!n.children && n.data.k === KIND.FILE) { n._tc = 1; n._ti = inTime(n.data.t) ? 1 : 0; }
    if (n.parent) { n.parent._tc += n._tc; n.parent._ti += n._ti; }
    if (dirLike(n) && n._tc) temps.set(n.data.i, tempByShare(n._ti / n._tc));
  }
}

/** 資料夾的水溫 0～3（時間模式關閉、或沒有資料時是 -1） */
export function tempOf(id) {
  if (!state.timeOn) return -1;
  if (!temps || tempsRoot !== state.root) computeTemps();
  const v = temps.get(id);
  return v === undefined ? -1 : v;
}

/** 水溫的說明文字（由暖到冷），跟著有沒有框選時間範圍改變 */
export function tempLabels() {
  return (timeActive() ? ['一半以上在範圍內', '兩成以上', '有一些', '沒有'] : ['7 天內有改', '14 天內', '30 天內', '更久']).map(s => t(s));
}
