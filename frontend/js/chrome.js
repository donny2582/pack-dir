// 圖表周邊的資訊：上方路徑列、左下統計、右下副檔名圖例。
import { state, KIND } from './state.js';
import { $, nf, fmtSize, esc, pathOf } from './util.js';
import { colorFor, extOf } from './colors.js';
import { zoomTo } from './viz.js';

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
          b.title = '摺疊的層級：' + folded.map(x => x.data.n).join(' › ');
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
    ? `共 ${nf.format(data.files)} 個檔案 · ${nf.format(data.dirs)} 個資料夾 · ${fmtSize(data.total)}`
    : `${esc(fd.n)}：${nf.format(fd.f || 0)} 個檔案 · ${fmtSize(fd.s)}　｜　全部：${nf.format(data.files)} 個檔案 · ${fmtSize(data.total)}`;
  html += ` · 掃描 ${(data.elapsedMs / 1000).toFixed(1)} 秒`;
  if (data.aggregated) {
    html += '<br><span class="note">項目過多：已依大小優先展開，較小的項目已合併、未展開的資料夾已收合（點一下可單獨重新掃描）。</span>';
  }
  if (data.truncated) {
    html += `<br><span class="note">已達掃描上限 ${nf.format((init && init.hardLimit) || 300000)} 個項目，結果不完整。請縮小範圍或降低深度。</span>`;
  }
  $('#stats').innerHTML = html;

  updateLegend();
}

/** 目前焦點底下各副檔名的數量與大小（前 12 名，其餘合併） */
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

  const lg = $('#legend');
  if (!arr.length) { lg.style.display = 'none'; return; } // 沒有檔案就不顯示圖例
  lg.style.display = '';
  /** 圖例的一列：色塊、副檔名、數量與大小 */
  const row = (color, label, c, s) =>
    `<div class="row"><span class="sw" style="background:${color}"></span><span class="ext">${label}</span>` +
    `<span class="num">${nf.format(c)} · ${fmtSize(s)}</span></div>`;
  let html = `<h4 title="按一下收合／展開">副檔名（${state.mode === 'count' ? '依檔案數' : '依大小'}）▾</h4>`;
  for (const a of arr.slice(0, 12)) html += row(colorFor(a.e), a.e ? '.' + esc(a.e) : '（無副檔名）', a.c, a.s);
  const rest = arr.slice(12);
  if (rest.length) {
    html += row('#484f58', `其他 ${rest.length} 種`, rest.reduce((x, a) => x + a.c, 0), rest.reduce((x, a) => x + a.s, 0));
  }
  lg.innerHTML = html;
  lg.querySelector('h4').onclick = () => lg.classList.toggle('min'); // 按標題收合／展開，避免擋住圖
}
