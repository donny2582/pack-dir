// 圖表周邊的資訊：上方路徑列、左下統計、右下副檔名圖例（點圖例可以篩選，見 filter.js）。
import { state, KIND } from './state.js';
import { $, nf, fmtSize, esc, pathOf } from './util.js';
import { colorFor, extOf } from './colors.js';
import { zoomTo } from './viz.js';
import { toggleExts, previewExts, clearExtFilter, onFilterChange, inTime, hasFilter } from './filter.js';
import { toggleTimeMode, timeLabel, updateTimeline } from './timeline.js';
import { t } from './i18n.js';

/** 圖例標題上的「時間」開關（海浪圖示＋文字，和「Aa」選單的膠囊按鈕同一種樣子） */
const timeToggle = () =>
  `<button class="ttgl" aria-pressed="${state.timeOn}" title="${t('時間模式：下方的時間軸、最近改過的檔案發光、資料夾水溫')}">` +
  `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12q2.5-4 5 0t5 0t5 0t5 0"/></svg>${t('時間')}</button>`;

/**
 * 路徑列：根目錄 › … › 目前的資料夾，每一段都可以點回那一層（根目錄只顯示名稱，完整路徑在滑鼠提示裡）。
 * 放不下時，從根目錄之後開始把中間的層級摺疊成「…」，直到放得下為止；按「…」會列出被摺疊的層級。
 * 永遠看得到根目錄與目前的資料夾。
 */
export function renderCrumbs() {
  const { focus, data } = state;
  if (!focus || !data) return;
  closeCrumbMenu();
  const nav = $('#crumbs');
  const chain = focus.ancestors().reverse(); // [根目錄, …, 目前的資料夾]
  const sep = () => {
    const s = document.createElement('span');
    s.className = 'sep';
    s.textContent = '›';
    nav.appendChild(s);
  };
  // hidden = 摺疊的層數（第 1 層到第 hidden 層，根目錄是第 0 層）
  const build = hidden => {
    nav.textContent = '';
    chain.forEach((n, i) => {
      if (i >= 1 && i <= hidden) {
        if (i === 1) {
          sep();
          const folded = chain.slice(1, hidden + 1);
          const b = document.createElement('button');
          b.className = 'more';
          b.textContent = '…';
          b.title = t('摺疊的層級：') + folded.map(x => x.data.n).join(' › ');
          b.onclick = e => { e.stopPropagation(); openCrumbMenu(b, folded); };
          nav.appendChild(b);
        }
        return;
      }
      if (i) sep();
      const a = document.createElement('a');
      a.textContent = i === 0 ? (data.tree.n || data.root) : n.data.n;
      a.title = pathOf(n);
      if (n === focus) a.className = 'cur';
      a.onclick = () => zoomTo(n);
      nav.appendChild(a);
    });
  };
  // 量的時候先不讓「目前的資料夾」縮短，才會優先摺疊中間的層級
  nav.classList.add('measuring');
  let hidden = 0;
  build(0);
  while (nav.scrollWidth > nav.clientWidth + 1 && hidden < chain.length - 2) build(++hidden);
  nav.classList.remove('measuring');
  nav.scrollLeft = nav.scrollWidth;
}

/** 「…」展開的選單是否開著（main.js 的 Esc 處理用） */
export function isCrumbMenuOpen() { return $('#crumbMenu').classList.contains('show'); }
/** 關閉「…」的選單 */
export function closeCrumbMenu() { $('#crumbMenu').classList.remove('show'); }

/** 在「…」下方列出被摺疊的層級，按一下就跳到那一層 */
function openCrumbMenu(anchor, nodes) {
  const m = $('#crumbMenu');
  m.textContent = '';
  for (const n of nodes) {
    const b = document.createElement('button');
    b.textContent = n.data.n;
    b.title = pathOf(n);
    b.onclick = () => { closeCrumbMenu(); zoomTo(n); };
    m.appendChild(b);
  }
  const r = anchor.getBoundingClientRect();
  m.classList.add('show');
  m.style.top = (r.bottom + 4) + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px';
}

// 點選單以外的地方就關閉
addEventListener('mousedown', e => {
  if (isCrumbMenuOpen() && !e.target.closest('#crumbMenu, #crumbs .more')) closeCrumbMenu();
});

/** 焦點改變後更新路徑列、統計與圖例 */
export function updateChrome() {
  const { focus, root, data, init } = state;

  renderCrumbs();

  // 左下統計：在根目錄時顯示全部；放大到子資料夾時顯示「這個資料夾｜全部」
  const fd = focus.data;
  let html = focus === root
    ? t('共 {files} 個檔案 · {dirs} 個資料夾 · {size}', { files: nf.format(data.files), dirs: nf.format(data.dirs), size: fmtSize(data.total) })
    : t('{name}：{files} 個檔案 · {size}　｜　全部：{all} 個檔案 · {total}', {
      name: esc(fd.n), files: nf.format(fd.f || 0), size: fmtSize(fd.s), all: nf.format(data.files), total: fmtSize(data.total),
    });
  html += t(' · 掃描 {sec} 秒', { sec: (data.elapsedMs / 1000).toFixed(1) });
  if (data.aggregated) {
    html += '<br><span class="note">' + t('項目過多：已依大小優先展開，較小的項目已合併、未展開的資料夾已收合（點一下可單獨重新掃描）。') + '</span>';
  }
  if (data.truncated) {
    html += '<br><span class="note">' + t('已達掃描上限 {n} 個項目，結果不完整。請縮小範圍或降低深度。', { n: nf.format((init && init.hardLimit) || 300000) }) + '</span>';
  }
  $('#stats').innerHTML = html;

  updateLegend();
  updateTimeline(); // 時間模式：時間軸改成這一層的檔案
}

/** 圖例每一列代表的副檔名（列的 data-k → 副檔名陣列；「其他 N 種」那一列有好幾個） */
let legendExts = [];
/** 剛點過的那一列（副檔名用換行串起來）：滑鼠還停在上面時不要預覽它，點了取消才看得出效果 */
let suppressKey = null;

/** 副檔名在畫面上的寫法 */
const extLabel = e => e ? '.' + esc(e) : t('（無副檔名）');

/**
 * 右下角的圖例：目前焦點底下各副檔名的數量與大小（前 12 名，其餘合併成「其他 N 種」）。
 * 每一列都是按鈕，點一下加入或移除篩選；有篩選時，標題改成「篩選中：N 種」並多一個「全部顯示」。
 * 「其他」裡只有一部分被選取時，被選取的那幾種單獨列出來；選取了、但這一層沒有的副檔名列在最後（「這層沒有」）。
 */
function updateLegend() {
  // 統計焦點底下每種副檔名的檔案數與大小（只算圖上有的檔案；合併掉的不在裡面）
  const agg = new Map();
  state.focus.each(n => {
    if (n.children || n.data.k !== KIND.FILE) return;
    const e = extOf(n.data.n);
    const a = agg.get(e) || { c: 0, s: 0 };
    a.c++;
    a.s += n.data.s;
    agg.set(e, a);
  });
  const arr = [...agg.entries()].map(([e, a]) => ({ e, c: a.c, s: a.s }));
  arr.sort((a, b) => state.mode === 'count' ? (b.c - a.c || b.s - a.s) : (b.s - a.s || b.c - a.c));
  renderFilterNote();

  const lg = $('#legend');
  const flt = state.filter, on = flt.size > 0;
  if (!arr.length && !on) { lg.style.display = 'none'; return; } // 沒有檔案就不顯示圖例
  lg.style.display = '';
  let top = arr.slice(0, 12), rest = arr.slice(12);
  if (rest.length && !rest.every(a => flt.has(a.e))) {
    top = top.concat(rest.filter(a => flt.has(a.e)));
    rest = rest.filter(a => !flt.has(a.e));
  }
  const present = new Set(arr.map(a => a.e));
  legendExts = [];
  /** 圖例的一列：色塊、副檔名、數量與大小、已選取的勾勾 */
  const row = (exts, color, label, num, extra = '') => {
    const k = legendExts.push(exts) - 1;
    const sel = exts.every(e => flt.has(e));
    const cls = (sel ? ' on' : on ? ' off' : '') + extra;
    return `<button class="row${cls}" data-k="${k}" aria-pressed="${sel}" title="${sel ? t('按一下：取消篩選這一種') : t('按一下：篩選，只突顯這一種')}">` +
      `<span class="sw" style="background:${color}"></span><span class="ext">${label}</span>` +
      `<span class="num">${num}</span><span class="ck" aria-hidden="true">${sel ? '✓' : ''}</span></button>`;
  };
  const num = (c, s) => `${nf.format(c)} · ${fmtSize(s)}`;
  let html = on
    ? `<h4 title="${t('按一下收合／展開')}"><span>${t('篩選中：{n} 種 ▾', { n: nf.format(flt.size) })}</span><span class="hbtns">` +
      `<button class="fclear" title="${t('取消副檔名的篩選')}">${t('全部顯示 ✕')}</button>${timeToggle()}</span></h4>`
    : `<h4 title="${t('按一下收合／展開')}"><span>${state.mode === 'count' ? t('副檔名（依檔案數）▾') : t('副檔名（依大小）▾')}</span>` +
      `<span class="hbtns">${timeToggle()}</span></h4>`;
  for (const a of top) html += row([a.e], colorFor(a.e), extLabel(a.e), num(a.c, a.s));
  if (rest.length) {
    html += row(rest.map(a => a.e), '#484f58', t('其他 {n} 種', { n: rest.length }),
      num(rest.reduce((x, a) => x + a.c, 0), rest.reduce((x, a) => x + a.s, 0)));
  }
  for (const e of flt) if (!present.has(e)) html += row([e], colorFor(e), extLabel(e), t('這層沒有'), ' none');
  lg.innerHTML = html;
}

/**
 * 左下統計多一行：篩選了哪些副檔名與哪段時間、這一層有幾個符合的檔案、佔多少
 * （依大小模式算大小，依檔案數模式算數量）。副檔名與時間要同時符合。
 */
function renderFilterNote() {
  const st = $('#stats');
  const old = st.querySelector('.fnote');
  if (old) old.remove();
  if (!hasFilter()) return;
  const flt = state.filter;
  const parts = [];
  if (flt.size) parts.push([...flt].slice(0, 3).map(extLabel).join(t('、')) + (flt.size > 3 ? t(' 等 {n} 種', { n: nf.format(flt.size) }) : ''));
  const tl = state.timeOn ? timeLabel() : '';
  if (tl) parts.push(esc(tl));
  let c = 0, s = 0, tc = 0, ts = 0;
  state.focus.each(n => {
    if (n.children || n.data.k !== KIND.FILE) return;
    tc++; ts += n.data.s;
    if ((!flt.size || flt.has(extOf(n.data.n))) && inTime(n.data.t)) { c++; s += n.data.s; }
  });
  const el = document.createElement('span');
  el.className = 'fnote';
  if (!c) {
    el.innerHTML = t('篩選：{parts} · 這層沒有符合的檔案', { parts: parts.join(t(' ＋ ')) });
  } else {
    const pct = state.mode === 'count' ? c / (tc || 1) * 100 : s / (ts || 1) * 100;
    const p = pct >= 99.5 ? '100' : pct < 1 ? t('不到 1') : String(Math.round(pct));
    el.innerHTML = t('篩選：{parts} · {n} 個檔案 · {size}（佔這層 {p}%）', { parts: parts.join(t(' ＋ ')), n: nf.format(c), size: fmtSize(s), p });
  }
  st.appendChild(el);
}

/** 綁定圖例的點擊與滑鼠預覽（用事件委派：圖例的內容每次都會重畫） */
export function initLegend() {
  const lg = $('#legend');
  const keyOf = r => legendExts[+r.dataset.k].join('\n');
  lg.addEventListener('click', e => {
    if (e.target.closest('.ttgl')) { toggleTimeMode(); return; }
    if (e.target.closest('.fclear')) { clearExtFilter(); return; }
    const r = e.target.closest('.row');
    if (r) { suppressKey = keyOf(r); toggleExts(legendExts[+r.dataset.k]); return; }
    if (e.target.closest('h4')) lg.classList.toggle('min'); // 按標題收合／展開，避免擋住圖
  });
  // 滑鼠移到某一列：預覽那一種（移到標題或離開圖例就取消預覽）
  lg.addEventListener('mouseover', e => {
    const r = e.target.closest('.row');
    if (!r) { suppressKey = null; previewExts(null); return; }
    const key = keyOf(r);
    if (key === suppressKey) return;
    suppressKey = null;
    previewExts(legendExts[+r.dataset.k]);
  });
  lg.addEventListener('mouseleave', () => { suppressKey = null; previewExts(null); });
  // 選取的副檔名變了才重畫圖例與統計（只有預覽變了時不重畫）
  onFilterChange(selChanged => { if (selChanged && state.focus) updateLegend(); });
  // 切換語言：路徑列、統計、圖例、時間軸都重畫
  addEventListener('langchange', () => { if (state.focus && state.data) updateChrome(); });
}
