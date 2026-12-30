// 圓圈圖：版面計算（d3.pack）、繪製、縮放動畫、文字標籤。
import { state, KIND, LAYOUT, MIN_R, MAX_VISIBLE, EXTRA_DEPTH } from './state.js';
import { $, nf, fmtSize, displayName, reduceMotion } from './util.js';
import { colorFor, extOf } from './colors.js';
import { updateChrome, renderCrumbs } from './chrome.js';
import { setHover, hideTip, updateHover } from './interact.js';
import { selectedNode, clearSelection } from './info.js';
import { isHit, filtering, onFilterChange, resetFilter, tempOf } from './filter.js';
import { t } from './i18n.js';

/** 整張圖的 <svg>（interact.js 在它上面掛滑鼠事件） */
export const svg = d3.select('#svg');
/** 圓圈的群組；縮放動畫時只改這個群組的 transform */
const gC = svg.append('g').attr('class', 'circles');
/** 文字標籤與搜尋標示的群組（畫在圓圈上面；動畫期間清空，結束後重畫） */
const gL = svg.append('g').attr('class', 'labels');
/** 點擊的漣漪（最上層、不隨縮放移動，用螢幕座標畫） */
const gR = svg.append('g').attr('class', 'ripples');
/** 量文字寬度用的畫布（判斷名稱放不放得下、要不要截斷） */
const measureCtx = document.createElement('canvas').getContext('2d');
/** 標籤字型，要與 style.css 的字型一致，量出來的寬度才準 */
const FONT = '"Segoe UI","Microsoft JhengHei UI",sans-serif';

/** 重新計算畫布尺寸並重畫 */
export function onResize() {
  const r = $('#viz').getBoundingClientRect();
  state.W = Math.max(100, r.width);
  state.H = Math.max(100, r.height);
  state.S = Math.max(50, Math.min(state.W, state.H) - 28); // 焦點圓的直徑：取短邊，四周留一點邊
  svg.attr('viewBox', `0 0 ${state.W} ${state.H}`);
  if (state.root && !state.animating) {
    state.visible = computeVisible(state.focus, state.view);
    draw(state.visible, state.view);
    drawLabels();
    renderCrumbs(); // 寬度變了，路徑列要重新決定摺疊哪些層級
  }
}

/** 依目前的模式（大小／檔案數）建立階層並計算每個圓的位置與半徑 */
function buildHierarchy() {
  const data = state.data;
  const h = d3.hierarchy(data.tree, d => d.c); // 子節點在 JSON 的 "c" 欄位
  const floor = Math.max(1, data.tree.s || 0) / 50000; // 讓 0 byte 與未掃描的項目也看得到
  // 每個「葉節點」的值（圓面積與它成正比）；資料夾的值由 d3 自動加總子項目
  h.sum(d => {
    if (d.c && d.c.length) return 0;
    if (state.mode === 'count') {
      return (d.k === KIND.MERGED || d.k === KIND.COLLAPSED) ? Math.max(1, d.f || 0) : 1;
    }
    if (d.k === KIND.FILE || d.k === KIND.MERGED || d.k === KIND.COLLAPSED) return Math.max(d.s || 0, floor);
    return floor * 3; // 空資料夾、略過、未展開：沒有大小，給一個小小的固定值
  });
  h.sort((a, b) => b.value - a.value); // 大的排前面，d3.pack 會把大圓放在中間
  const rv = h.value || 1;
  // 間距依節點的預期半徑等比例縮放，深層的小資料夾放大後間距才不會過大
  d3.pack().size([LAYOUT, LAYOUT])
    .padding(d => Math.min(14, Math.sqrt(d.value / rv) * (LAYOUT / 2) * 0.03))(h);
  state.root = h;
  // 節點 ID → d3 節點（搜尋定位、切換模式後找回焦點都靠它）
  state.byId = new Map();
  h.each(n => state.byId.set(n.data.i, n));
}

/** 載入新的掃描結果並從根目錄開始顯示 */
export function loadData(data) {
  state.data = data;
  svg.interrupt(); // 停掉進行中的縮放動畫
  state.animating = false;
  // 清掉上一次掃描畫的所有東西
  gC.selectAll('circle').remove();
  gL.selectAll('*').remove();
  state.elById.clear();
  state.hoverNode = state.targetNode = null;
  state.markId = null;
  clearSelection(); // 新的掃描結果：之前選取的項目已經不存在
  resetFilter();    // 圖例篩選與時間範圍也清掉（重新掃描或換資料夾時）
  state.now = Math.floor(Date.now() / 1000); // 時間模式的「今天」：整個畫面用同一個基準
  buildHierarchy();
  state.focus = state.root;
  state.view = [state.root.x, state.root.y, state.root.r * 2];
  onResize();
  updateChrome();
}

/** 切換圓圈大小的計算方式（保留目前的焦點） */
function setMode(m) {
  if (m === state.mode) return;
  state.mode = m;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  if (!state.data) return;
  const fid = state.focus ? state.focus.data.i : 0; // 記下焦點的 ID，重建後找回同一個資料夾
  svg.interrupt();
  state.animating = false;
  setHover(null, null);
  buildHierarchy(); // 依新的模式重算每個圓的位置與大小
  const f = state.byId.get(fid) || state.root;
  state.focus = f;
  state.view = [f.x, f.y, f.r * 2];
  state.visible = computeVisible(f, state.view);
  draw(state.visible, state.view);
  drawLabels();
  updateChrome();
}

/** 只畫焦點往下幾層、畫面上夠大的圓，數量有上限 */
function computeVisible(f, v) {
  const k = state.S / v[2]; // 版面座標 → 螢幕像素的比例
  const out = [f];
  const maxDepth = f.depth + EXTRA_DEPTH;
  // 一層一層往下（廣度優先），每層由大到小，這樣數量到上限時被捨棄的是最小、最深的圓
  let level = f.children || [];
  while (level.length && out.length < MAX_VISIBLE) {
    const next = [];
    for (const n of level) {
      if (n.r * k < MIN_R) continue;
      out.push(n);
      if (out.length >= MAX_VISIBLE) break;
      if (n.children && n.depth < maxDepth) for (const c of n.children) next.push(c);
    }
    if (next.length > 1) next.sort((a, b) => b.r - a.r);
    level = next;
  }
  // 搜尋定位的項目一定要畫出來（即使很小），連同它和焦點之間的資料夾
  const mark = markNode();
  if (mark && mark !== f && isUnder(mark, f)) {
    const have = new Set(out.map(n => n.data.i));
    for (let n = mark; n && n !== f; n = n.parent) if (!have.has(n.data.i)) out.push(n);
  }
  return out;
}

/** 搜尋定位的節點（沒有時是 null） */
function markNode() {
  return state.markId == null ? null : state.byId.get(state.markId) || null;
}

/** n 是否就是 f，或在 f 底下 */
function isUnder(n, f) {
  for (; n; n = n.parent) if (n === f) return true;
  return false;
}

/** 標示搜尋定位的節點（null = 取消標示） */
export function setMark(id) {
  state.markId = id;
  if (state.root && !state.animating) {
    state.visible = computeVisible(state.focus, state.view);
    draw(state.visible, state.view);
    drawLabels();
  }
}

/** 節點的 CSS class（決定圓的外觀，樣式在 style.css 的「圓圈圖」段落） */
function nodeClass(d) {
  const k = d.data.k;
  let c = k === KIND.FILE ? 'file'
    : k === KIND.SKIPPED ? 'skipped'
    : k === KIND.LIMIT ? 'limit'
    : k === KIND.MERGED ? 'merged'
    : k === KIND.COLLAPSED ? 'collapsed'
    : 'dir';
  if (d.data.x) c += ' denied';
  return c;
}

/** 以 vb 這個視角把圓畫在螢幕座標上（雙精度計算，深層放大也不會抖動） */
function draw(nodes, vb) {
  const { W, H, S, elById } = state;
  // 淺的先畫（在下面），同一層大的先畫，小圓才會疊在大圓上面
  nodes.sort((a, b) => a.depth - b.depth || b.r - a.r);
  // d3 的資料綁定：以節點 ID 為鍵，沿用已經存在的 <circle>，只新增或刪除有變化的
  const sel = gC.selectAll('circle').data(nodes, d => d.data.i);
  sel.exit().each(d => elById.delete(d.data.i)).remove();
  const en = sel.enter().append('circle')
    .attr('class', nodeClass)
    .attr('fill', d => d.data.k === KIND.FILE ? colorFor(extOf(d.data.n)) : null);
  const all = en.merge(sel).order(); // order()：讓 DOM 順序符合上面的排序
  const k = S / vb[2], cx = W / 2, cy = H / 2; // 版面座標 → 螢幕座標：(x - 視角中心) × k + 畫布中心
  all.attr('cx', d => (d.x - vb[0]) * k + cx)
    .attr('cy', d => (d.y - vb[1]) * k + cy)
    .attr('r', d => d.r * k)
    .classed('focus', d => d === state.focus)
    .classed('selected', d => d.data.i === state.selId)
    .each(function (d) { elById.set(d.data.i, this); });
  state.baseView = vb.slice();
  gC.attr('transform', null);
  state.visibleIds = new Set(nodes.map(n => n.data.i));
  applyFilter();
}

/**
 * 套用圖例篩選與時間模式：
 * - <svg> 加上 "filtering"，符合的圓加上 "hit"（檔案有細亮邊、資料夾不變淡），
 *   不符合的圓上的標籤與發光加上 "lhide"（隱藏）。變淡的效果寫在 style.css 的「圖例篩選」。
 * - 時間模式時，資料夾加上 data-tmp="0"～"3"（水溫：冷～暖，filter.js 的 tempOf），樣式在「時間模式」。
 */
function applyFilter() {
  const f = filtering();
  svg.classed('filtering', f);
  gC.selectAll('circle')
    .classed('hit', d => f && isHit(d.data.i))
    .attr('data-tmp', d => {
      if (!state.timeOn || d === state.focus) return null;
      const t = tempOf(d.data.i);
      return t < 0 ? null : t;
    });
  gL.selectAll('[data-i]').classed('lhide', function () { return f && !isHit(+this.dataset.i); });
}

/** 時間模式或發光天數改變：重畫標籤層（發光畫在標籤層，見 drawGlow）。動畫期間不用，結束時會重畫 */
export function refreshOverlay() {
  if (state.root && !state.animating) drawLabels();
}

/** 動畫期間只改整個群組的 transform（從 baseView 映射到目前的 view），效能好 */
function applyTransform(vb, v) {
  const { W, H, S } = state;
  const s = vb[2] / v[2];
  const tx = W / 2 + (vb[0] - v[0]) * S / v[2];
  const ty = H / 2 + (vb[1] - v[1]) * S / v[2];
  gC.attr('transform', `translate(${tx},${ty}) scale(${s}) translate(${-W / 2},${-H / 2})`);
}

/** 平滑縮放到指定的節點 */
export function zoomTo(target) {
  if (!target || !state.root) return;
  if (target === state.focus && !state.animating) return;
  hideTip();
  setHover(null, null);
  // 進入不包含標示項目的資料夾時取消標示（往上層退時保留，看得出它在哪裡）
  const mark = markNode();
  if (mark && !isUnder(mark, target)) state.markId = null;
  // 選取的項目也一樣：不在新的資料夾裡就取消選取、關閉資訊卡
  const sel = selectedNode();
  if (sel && !isUnder(sel, target)) clearSelection();
  const v1 = [target.x, target.y, target.r * 2];
  const next = computeVisible(target, v1);
  // 動畫期間同時畫出新舊兩組節點，結束後只保留新的
  const union = state.visible.slice();
  const ids = new Set(union.map(n => n.data.i));
  for (const n of next) if (!ids.has(n.data.i)) union.push(n);
  state.focus = target;
  svg.interrupt();
  draw(union, state.view);
  state.visible = union;
  gL.selectAll('*').remove();
  updateChrome();
  const vb = state.baseView;
  // d3.interpolateZoom：平滑的「拉遠再拉近」路徑，跨越很多層時也不會暈
  const interp = d3.interpolateZoom(state.view, v1);
  state.animating = true;
  svg.transition()
    // 距離越遠動畫越久，限制在 0.35～0.9 秒；Windows 關閉動畫效果時直接跳過去
    .duration(reduceMotion() ? 1 : Math.max(350, Math.min(900, interp.duration * 0.55)))
    .ease(d3.easeCubicInOut)
    .tween('zoom', () => t => { state.view = interp(t); applyTransform(vb, state.view); })
    .on('end', () => {
      // 動畫結束：只保留新視角要畫的節點，重新以螢幕座標畫一次，再畫標籤
      state.animating = false;
      state.view = v1;
      state.visible = next;
      draw(next, v1);
      drawLabels();
      if (state.lastMouse) requestAnimationFrame(updateHover); // 滑鼠沒動也要更新提示框
    });
}

/** 回到上一層（已經在根目錄就不動） */
export function zoomOut() {
  if (state.focus && state.focus.parent) zoomTo(state.focus.parent);
}

/** 文字太長時截斷並加上「…」 */
function fitText(text, maxW, font) {
  measureCtx.font = font;
  if (measureCtx.measureText(text).width <= maxW) return text;
  // 二分搜尋最多能保留幾個字（Array.from 以字為單位切，不會切斷中文或表情符號）
  const chars = Array.from(text);
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measureCtx.measureText(chars.slice(0, mid).join('') + '…').width <= maxW) lo = mid; else hi = mid - 1;
  }
  return lo >= 2 ? chars.slice(0, lo).join('') + '…' : '';
}

/** 名稱下面那行小字：大小、檔案數或狀態 */
function subText(d) {
  const k = d.data.k;
  if (k === KIND.SKIPPED) return t('已略過');
  if (k === KIND.LIMIT) return t('未展開');
  if (k === KIND.COLLAPSED) return t('已收合 · {size}', { size: fmtSize(d.data.s) });
  if (state.mode === 'count' && k !== KIND.FILE) return t('{n} 個檔案', { n: nf.format(d.data.f || 0) });
  return fmtSize(d.data.s);
}

/** 畫文字標籤：資料夾名稱沿著圓的上緣，檔案名稱置中 */
function drawLabels() {
  gL.selectAll('*').remove();
  if (!state.root) return;
  const { view, focus, visible, W, H, S } = state;
  const k = S / view[2], cx = W / 2, cy = H / 2;
  drawGlow(k, cx, cy); // 時間模式：最近改過的檔案外面一圈光（畫在文字下面）
  // 文字大小的倍率（「Aa」選單）：字變大時，圓也要更大才放得下名稱，所以門檻一起放大
  const sc = state.fontScale || 1;
  if (!focus.children) {
    gL.append('text').attr('class', 'empty').attr('x', cx).attr('y', cy).attr('text-anchor', 'middle')
      .text(focus.data.k === KIND.DIR ? t('（這個資料夾是空的）') : '');
  }
  // 夠大的圓才畫標籤：有子項目的寫在上緣（弧形），沒有的寫在中間
  const cand = [];
  for (const d of visible) {
    if (d === focus) continue;
    const r = d.r * k;
    if (d.children && r >= 28 * sc) cand.push({ d, r, arc: true });
    else if (!d.children && r >= 22 * sc) cand.push({ d, r, arc: false });
  }
  cand.sort((a, b) => b.r - a.r); // 大的優先；最多 260 個，避免文字太多拖慢畫面
  let uid = 0;                    // 弧形路徑的流水號（textPath 用 id 參照路徑）
  const arcLabeled = new Set();   // 已經畫了弧形標籤的資料夾
  for (const c of cand.slice(0, 260)) {
    const d = c.d;
    const x = (d.x - view[0]) * k + cx, y = (d.y - view[1]) * k + cy;
    const name = displayName(d);
    if (c.arc) {
      const fs = (d.depth === focus.depth + 1 ? 13 : 12) * sc; // 最小 12px（標準大小時）
      // 只有一個子資料夾時內外圈幾乎重疊：和外層標籤的距離不夠就不畫，避免文字疊在一起
      const p = d.parent;
      if (p && arcLabeled.has(p.data.i) && (p.r - d.r) * k < fs + 3) continue;
      const rr = Math.max(4, c.r - fs * 0.8 - 3); // 文字沿著比圓稍小的半圓走，才不會壓到圓框
      const label = fitText(name, Math.PI * rr * 0.62, `600 ${fs}px ${FONT}`); // 最多用掉上半圓弧長的 62%
      if (!label) continue;
      // 從左到右的上半圓路徑，文字放在路徑中間
      const id = 'lp' + (uid++);
      gL.append('path').attr('id', id).attr('fill', 'none')
        .attr('d', `M${x - rr},${y}A${rr},${rr} 0 0 1 ${x + rr},${y}`);
      gL.append('text').attr('class', 'dirlabel').attr('data-i', d.data.i).style('font-size', fs + 'px')
        .append('textPath').attr('href', '#' + id).attr('startOffset', '50%').attr('text-anchor', 'middle').text(label);
      arcLabeled.add(d.data.i);
    } else {
      const fs = (c.r > 60 * sc ? 13 : 12) * sc;
      const label = fitText(name, c.r * 1.7, `${fs}px ${FONT}`); // 寬度不超過直徑的 85%
      if (!label) continue;
      const t = gL.append('text').attr('data-i', d.data.i).attr('x', x).attr('y', y).attr('text-anchor', 'middle').style('font-size', fs + 'px');
      // 夠大的圓寫兩行（名稱＋大小），小的只寫名稱
      if (c.r > 40 * sc) {
        t.append('tspan').attr('x', x).attr('dy', '-0.2em').text(label);
        t.append('tspan').attr('x', x).attr('dy', '1.3em').attr('class', 'sub').text(subText(d));
      } else {
        t.attr('dy', '0.35em').text(label);
      }
    }
  }
  drawMarker();
  applyFilter(); // 新畫的標籤也要依篩選隱藏
}

/**
 * 時間模式：最近 glowDays 天內改過的檔案，外面加一圈會呼吸的光（像發光的浮游生物）。
 * 畫在標籤層（螢幕座標），縮放動畫期間和標籤一起清掉、結束後重畫；最多畫最大的 300 個，避免太花也太慢。
 */
function drawGlow(k, cx, cy) {
  if (!state.timeOn || !state.now) return;
  const since = state.now - state.glowDays * 86400;
  const { view, visible } = state;
  const list = visible.filter(d => !d.children && d.data.k === KIND.FILE && (d.data.t || 0) >= since && d.r * k >= 1.5);
  list.sort((a, b) => b.r - a.r);
  for (const d of list.slice(0, 300)) {
    const r = d.r * k;
    gL.append('circle').attr('class', 'glow').attr('data-i', d.data.i)
      .attr('cx', (d.x - view[0]) * k + cx).attr('cy', (d.y - view[1]) * k + cy)
      .attr('r', r + Math.max(2.5, Math.min(7, r * 0.22)));
  }
}

/** 搜尋定位的項目：黃色外框加上擴散的動畫；圓太小時在旁邊寫出名稱 */
function drawMarker() {
  const mark = markNode();
  const { view, focus, W, H, S } = state;
  if (!mark || mark === focus || !state.visibleIds.has(mark.data.i)) return;
  const k = S / view[2];
  const x = (mark.x - view[0]) * k + W / 2, y = (mark.y - view[1]) * k + H / 2;
  const r = mark.r * k, rr = Math.max(r + 3, 10);
  const g = gL.append('g').attr('class', 'marker');
  g.append('circle').attr('class', 'pulse').attr('cx', x).attr('cy', y).attr('r', rr);
  g.append('circle').attr('class', 'ring').attr('cx', x).attr('cy', y).attr('r', rr);
  const sc = state.fontScale || 1;
  if (r < 22 * sc) {
    const above = y - rr - 10 * sc > 14 * sc;
    g.append('text').attr('class', 'marklabel').attr('text-anchor', 'middle')
      .attr('x', Math.max(80, Math.min(W - 80, x)))
      .attr('y', above ? y - rr - 8 : y + rr + 16 * sc)
      .text(fitText(displayName(mark), 300 * sc, `600 ${12 * sc}px ${FONT}`));
  }
}

/**
 * 點擊的漣漪：在螢幕座標 (px, py) 先出現一顆小水滴，再擴散三圈同心圓，邊擴散邊變淡（約 0.9 秒）。
 * Windows 關閉動畫效果時不播放。
 */
export function ripple(px, py) {
  if (reduceMotion()) return;
  const g = gR.append('g');
  g.append('circle').attr('class', 'rd').attr('cx', px).attr('cy', py).attr('r', 4);
  [60, 48, 36].forEach((r, i) => {
    g.append('circle').attr('class', 'rw').attr('cx', px).attr('cy', py).attr('r', r)
      .style('animation-delay', (i * 0.14) + 's');
  });
  setTimeout(() => g.remove(), 1300);
}

/** 綁定視窗大小改變（停止拖拉 80 ms 後才重畫）與模式切換按鈕 */
export function initViz() {
  let resizeTimer = 0;
  const later = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(onResize, 80); };
  addEventListener('resize', later);
  // 圖表區本身的大小改變（例如時間模式的時間軸出現、收起）：也要重畫
  new ResizeObserver(later).observe($('#viz'));
  addEventListener('textsizechange', onResize); // 「Aa」選單改了文字大小：重新排標籤與路徑列
  onFilterChange(applyFilter);                  // 圖例篩選或預覽改變：只換 class，不重畫
  addEventListener('langchange', refreshOverlay); // 切換語言：圖上的標籤（「已略過」「N 個檔案」等）重畫
  document.querySelectorAll('#modeSeg button').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
}
