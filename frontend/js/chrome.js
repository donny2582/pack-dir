// 圖表周邊的資訊：上方路徑列、左下統計、右下副檔名圖例。
import { state, KIND } from './state.js';
import { $, nf, fmtSize, esc, pathOf } from './util.js';
import { colorFor, extOf } from './colors.js';
import { zoomTo } from './viz.js';

/** 焦點改變後更新路徑列、統計與圖例 */
export function updateChrome() {
  const { focus, root, data, init } = state;

  // 路徑列（根目錄只顯示名稱，完整路徑在滑鼠提示裡）
  const nav = $('#crumbs');
  nav.textContent = '';
  focus.ancestors().reverse().forEach((n, i) => {
    if (i) {
      const s = document.createElement('span');
      s.className = 'sep';
      s.textContent = '›';
      nav.appendChild(s);
    }
    const a = document.createElement('a');
    a.textContent = i === 0 ? (data.tree.n || data.root) : n.data.n;
    a.title = pathOf(n);
    if (n === focus) a.className = 'cur';
    a.onclick = () => zoomTo(n);
    nav.appendChild(a);
  });
  nav.scrollLeft = nav.scrollWidth;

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
