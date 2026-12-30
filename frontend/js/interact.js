// 滑鼠互動：命中測試、提示框、左鍵（按一下選取或進入資料夾、按兩下開啟）與右鍵（在檔案總管中顯示）。
import { state, KIND } from './state.js';
import { $, nf, fmtSize, fmtDate, esc, displayName, pathOf } from './util.js';
import { extOf } from './colors.js';
import { svg, zoomTo, zoomOut, ripple } from './viz.js';
import { select, selectedNode, clearSelection, primaryAction, revealNode } from './info.js';
import { filtering, isHit } from './filter.js';
import { t } from './i18n.js';

/**
 * 找出螢幕座標底下的節點：
 * deep  = 最深的那一個（提示框與右鍵用）
 * child = 目前焦點的直接子項（左鍵用；點到子資料夾裡的檔案時，是進入該子資料夾）
 */
function hitTest(px, py) {
  const { focus, view, S, W, H, visibleIds } = state;
  if (!focus) return { deep: null, child: null };
  // 螢幕座標 → 版面座標（draw() 的反向換算）
  const s = view[2] / S;
  const x = (px - W / 2) * s + view[0], y = (py - H / 2) * s + view[1];
  const inside = n => { const dx = x - n.x, dy = y - n.y; return dx * dx + dy * dy <= n.r * n.r; };
  if (!inside(focus)) return { deep: null, child: null }; // 點在焦點圓外面 = 背景
  // 從焦點一路往下找包含這個點的子圓（同一層的圓不會重疊，所以每層最多一個）；
  // 沒畫出來的圓不算，避免點到看不見的東西
  let deep = focus, child = null;
  while (deep.children) {
    let found = null;
    for (const c of deep.children) {
      if (visibleIds.has(c.data.i) && inside(c)) { found = c; break; }
    }
    if (!found) break;
    deep = found;
    if (!child) child = found;
  }
  return { deep: deep === focus ? null : deep, child };
}

/** 替節點的 <circle> 加上或移除 class（節點沒畫出來時什麼都不做） */
function setClass(n, c, on) {
  const el = n && state.elById.get(n.data.i);
  if (el) el.classList.toggle(c, on);
}

/** 更新滑鼠指到的節點（白框）與左鍵會作用的節點（藍框） */
export function setHover(deep, child) {
  if (state.hoverNode !== deep) {
    setClass(state.hoverNode, 'hover', false);
    state.hoverNode = deep;
    setClass(deep, 'hover', true);
  }
  const t = child && child !== deep ? child : null;
  if (state.targetNode !== t) {
    setClass(state.targetNode, 'target', false);
    state.targetNode = t;
    setClass(t, 'target', true);
  }
}

// ───────── 提示框 ─────────

/** 可以放大進入的資料夾（有畫出子項目） */
const zoomable = n => n.data.k === KIND.DIR && !!n.children;

/** 提示框裡左鍵的說明，對應 click／dblclick 的行為 */
function leftAction(c) {
  const k = c.data.k, n = c.data.n;
  if (zoomable(c)) return t('按一下：進入「{name}」', { name: n });
  if (k === KIND.FILE) return t('按一下：選取並顯示資訊　按兩下：用預設程式開啟');
  if (k === KIND.DIR) return t('按一下：選取（空資料夾）');
  if (k === KIND.MERGED) return t('按一下：選取並顯示資訊');
  return t('按一下：選取　按兩下：以「{name}」為根目錄重新掃描', { name: n });
}

/**
 * 在滑鼠旁顯示提示框：名稱、種類與大小、完整路徑、左右鍵會做什麼。
 * d = 滑鼠指到的節點；child = 左鍵會作用的節點；(mx, my) = 滑鼠在視窗中的位置
 */
function showTip(d, child, mx, my) {
  const k = d.data.k;
  let meta; // 第二行：種類與大小
  if (k === KIND.FILE) {
    const ext = extOf(d.data.n);
    meta = (ext ? t('.{ext} 檔案', { ext }) : t('檔案')) + ' · ' + fmtSize(d.data.s);
  } else if (k === KIND.MERGED) {
    meta = t('合併了 {m} 個較小的項目（含 {f} 個檔案）', { m: nf.format(d.data.m || 0), f: nf.format(d.data.f || 0) }) +
      ' · ' + t('共 {size}', { size: fmtSize(d.data.s) });
  } else if (k === KIND.SKIPPED) {
    meta = t('資料夾 · 在略過清單中，沒有掃描');
  } else if (k === KIND.LIMIT) {
    meta = t('資料夾 · 已達掃描深度上限，沒有展開');
  } else {
    meta = (k === KIND.COLLAPSED ? t('資料夾（項目過多，已收合）') : t('資料夾')) +
      t(' · {f} 個檔案 · {size}', { f: nf.format(d.data.f || 0), size: fmtSize(d.data.s) });
  }
  if (d.data.x) meta += t(' · 部分內容無法讀取');
  // 修改時間（掃描時記下的）：檔案是它自己的，資料夾是裡面最新的那個
  if (d.data.t && k !== KIND.SKIPPED && k !== KIND.LIMIT) {
    meta += t(k === KIND.FILE ? ' · 修改 {date}' : ' · 最近修改 {date}', { date: fmtDate(d.data.t) });
  }
  const right = k === KIND.MERGED ? t('開啟所在的資料夾') : t('在檔案總管中顯示');
  const t = $('#tooltip');
  t.innerHTML = `<div class="t">${esc(displayName(d))}</div><div class="m">${esc(meta)}</div>` +
    `<div class="p mono">${esc(pathOf(d))}</div>` +
    `<div class="h">${esc(child ? leftAction(child) : t('按一下：回上一層'))}<br>${esc(t('右鍵：{action}', { action: right }))}</div>`;
  t.classList.add('show'); // 第一次加上 show 時播放淡入動畫；已經顯示時只更新內容與位置
  tipShown = true;
  // 預設放在滑鼠右下方；超出視窗時改放左邊或上面
  const pad = 14, rect = t.getBoundingClientRect();
  let x = mx + pad, y = my + pad;
  if (x + rect.width > innerWidth - 4) x = mx - rect.width - pad;
  if (y + rect.height > innerHeight - 4) y = my - rect.height - pad;
  t.style.left = Math.max(4, x) + 'px';
  t.style.top = Math.max(4, y) + 'px';
}

/** 提示框延遲多久才出現：快速掃過一堆小圓時才不會一直閃 */
const TIP_DELAY = 150;
let tipFor = null;   // 提示框正在等著顯示（或正在顯示）的節點
let tipTimer = 0;    // 延遲顯示的計時器
let tipShown = false;

/** 隱藏提示框 */
export function hideTip() {
  clearTimeout(tipTimer);
  tipFor = null;
  tipShown = false;
  $('#tooltip').classList.remove('show');
}

let rafPending = false; // 已經排了下一個畫面更新（滑鼠移動很頻繁，每個畫面只處理一次）
/** 依最後的滑鼠位置更新白框／藍框、游標與提示框 */
export function updateHover() {
  rafPending = false;
  const m = state.lastMouse;
  if (!m || !state.root || state.animating || state.screen !== 'viz') { hideTip(); return; }
  const { deep, child } = hitTest(m.px, m.py);
  setHover(deep, child);
  // 游標：資料夾「放大鏡＋」（會進入）、其他「手形」（會選取）、背景「放大鏡－」（回上一層）
  svg.style('cursor', child ? (zoomable(child) ? 'zoom-in' : 'pointer')
    : (state.focus && state.focus.parent ? 'zoom-out' : 'default'));
  if (!deep) { hideTip(); return; }
  if (deep !== tipFor) {
    // 指到新的圓：先藏起來，停留一下才顯示
    hideTip();
    tipFor = deep;
    tipTimer = setTimeout(() => {
      const lm = state.lastMouse;
      if (tipFor === deep && lm) showTip(deep, child, lm.mx, lm.my);
    }, TIP_DELAY);
  } else if (tipShown) {
    showTip(deep, child, m.mx, m.my); // 同一顆圓：只跟著滑鼠移動
  }
}

// ───────── 按壓的回饋 ─────────

let pressedEl = null; // 目前按下去、微縮中的 <circle>

/** 放開滑鼠（或移出圖外）：圓圈彈回原本的大小 */
function release() {
  if (pressedEl) pressedEl.classList.remove('pressed');
  pressedEl = null;
}

// ───────── 點擊動作 ─────────

/**
 * 左鍵按一下焦點的直接子項 n：
 * 有內容的資料夾 → 放大進入；其他（檔案、空資料夾、合併、略過、收合）→ 選取並顯示資訊卡
 */
function clickNode(n) {
  if (zoomable(n)) zoomTo(n);
  else select(n);
}

// ───────── 鍵盤：方向鍵、Enter ─────────

/** 方向鍵 → 方向（版面座標的 y 往下是正） */
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * 方向鍵：在目前這一層（焦點的直接子項、畫面上看得到的）的圓圈之間移動選取，選到的顯示資訊卡。
 * - 還沒選取時，先選最大的那一顆。
 * - 往那個方向找：前進的距離加上兩倍的偏離距離最小的那一顆；偏離超過約 65° 的不算（那個方向沒有就不動）。
 * - 有篩選時只在符合的圓之間移動（都不符合時才用全部）。
 * 回傳 true 代表按鍵處理掉了（main.js 會擋掉瀏覽器的捲動）。
 */
export function arrowMove(key) {
  const d = DIRS[key];
  const f = state.focus;
  if (!d || !f || !f.children || state.animating) return false;
  const all = f.children.filter(c => state.visibleIds.has(c.data.i));
  if (!all.length) return false;
  const hits = filtering() ? all.filter(c => isHit(c.data.i)) : all;
  const cands = hits.length ? hits : all;
  const cur = selectedNode();
  let next = null;
  if (!cur || cur.parent !== f) {
    next = cands.reduce((a, b) => (b.r > a.r ? b : a));
  } else {
    let best = Infinity;
    for (const c of cands) {
      if (c === cur) continue;
      const vx = c.x - cur.x, vy = c.y - cur.y;
      const along = vx * d[0] + vy * d[1];            // 往這個方向前進多少
      if (along <= 1e-9) continue;
      const across = Math.abs(vx * d[1] - vy * d[0]); // 偏離這個方向多少
      if (across > along * 2.2) continue;
      const score = along + across * 2;
      if (score < best) { best = score; next = c; }
    }
  }
  if (next) { hideTip(); select(next); }
  return true;
}

/** Enter：選取的是有內容的資料夾就放大進入（和按一下一樣），其他用 primaryAction（和按兩下一樣） */
export function enterNode(n) {
  if (zoomable(n)) { clearSelection(); zoomTo(n); } else primaryAction(n);
}

/** Backspace：回上一層，並選取剛才所在的資料夾（接著按方向鍵就能從它繼續移動） */
export function backOut() {
  const from = state.focus;
  if (!from || !from.parent || state.animating) return;
  zoomOut();
  select(from);
}

/** 記下滑鼠位置：px/py 是相對於 SVG 的座標（命中測試用），mx/my 是視窗座標（擺提示框用） */
function trackMouse(ev) {
  const [px, py] = d3.pointer(ev);
  state.lastMouse = { px, py, mx: ev.clientX, my: ev.clientY };
  return state.lastMouse;
}

/** 綁定圖上的滑鼠事件：移動、離開、左鍵、右鍵 */
export function initInteractions() {
  // 移動時只記位置，實際的命中測試與提示框在下一個畫面才做
  svg.on('mousemove', ev => {
    trackMouse(ev);
    if (!rafPending) { rafPending = true; requestAnimationFrame(updateHover); }
  });
  svg.on('mouseleave', () => { state.lastMouse = null; setHover(null, null); hideTip(); release(); });
  // 按下去：左鍵會作用的那顆圓微縮；放開時彈回
  svg.on('mousedown', ev => {
    if (ev.button !== 0 || !state.root || state.screen !== 'viz' || state.animating) return;
    const m = trackMouse(ev);
    const { child } = hitTest(m.px, m.py);
    const el = child && state.elById.get(child.data.i);
    if (el) { pressedEl = el; el.classList.add('pressed'); }
  });
  addEventListener('mouseup', release);
  svg.on('click', ev => {
    // 縮放動畫期間不理會（連按兩下資料夾時，第二下才不會落在動畫中的畫面上）
    if (!state.root || state.screen !== 'viz' || state.animating) return;
    const m = trackMouse(ev);
    const { child } = hitTest(m.px, m.py);
    ripple(m.px, m.py); // 點擊處擴散漣漪
    if (child) clickNode(child);
    else if (selectedNode()) clearSelection(); // 點空白處：先取消選取，再點一次才回上一層
    else zoomOut();
  });
  // 按兩下：檔案用預設程式開啟；略過／收合的資料夾問要不要重新掃描（第一下已經選取了它）
  svg.on('dblclick', ev => {
    if (!state.root || state.screen !== 'viz' || state.animating) return;
    const m = trackMouse(ev);
    const { child } = hitTest(m.px, m.py);
    if (child && !zoomable(child)) primaryAction(child);
  });
  // 右鍵：取代瀏覽器的右鍵選單，改成在檔案總管中顯示（點到空白處就是目前的資料夾）
  svg.on('contextmenu', ev => {
    ev.preventDefault();
    if (!state.root || state.screen !== 'viz') return;
    const m = trackMouse(ev);
    const { deep } = hitTest(m.px, m.py);
    revealNode(deep || state.focus);
  });
}
