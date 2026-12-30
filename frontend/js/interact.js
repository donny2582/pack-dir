// 滑鼠互動：命中測試、提示框、左鍵（進入／開啟）與右鍵（在檔案總管中顯示）。
import { state, KIND } from './state.js';
import { $, api, nf, fmtSize, esc, toast, displayName, pathOf } from './util.js';
import { extOf, RISKY } from './colors.js';
import { svg, zoomTo, zoomOut } from './viz.js';
import { startScan } from './setup.js';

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

/** 提示框裡「左鍵：…」要寫的說明，對應 activate() 的行為 */
function leftAction(c) {
  const k = c.data.k, n = c.data.n;
  if (k === KIND.FILE) return `用預設程式開啟「${n}」`;
  if (k === KIND.DIR) return c.children ? `進入「${n}」` : '（空資料夾）';
  if (k === KIND.MERGED) return '查看說明';
  return `以「${n}」為根目錄重新掃描`;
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
    meta = (ext ? '.' + ext + ' 檔案' : '檔案') + ' · ' + fmtSize(d.data.s);
  } else if (k === KIND.MERGED) {
    meta = `合併了 ${nf.format(d.data.m || 0)} 個較小的項目（含 ${nf.format(d.data.f || 0)} 個檔案）· 共 ${fmtSize(d.data.s)}`;
  } else if (k === KIND.SKIPPED) {
    meta = '資料夾 · 在略過清單中，沒有掃描';
  } else if (k === KIND.LIMIT) {
    meta = '資料夾 · 已達掃描深度上限，沒有展開';
  } else {
    meta = (k === KIND.COLLAPSED ? '資料夾（項目過多，已收合）' : '資料夾') +
      ` · ${nf.format(d.data.f || 0)} 個檔案 · ${fmtSize(d.data.s)}`;
  }
  if (d.data.x) meta += ' · 部分內容無法讀取';
  const right = k === KIND.MERGED ? '開啟所在的資料夾' : '在檔案總管中顯示';
  const t = $('#tooltip');
  t.innerHTML = `<div class="t">${esc(displayName(d))}</div><div class="m">${esc(meta)}</div>` +
    `<div class="p mono">${esc(pathOf(d))}</div>` +
    `<div class="h">左鍵：${esc(child ? leftAction(child) : '回上一層')}<br>右鍵：${esc(right)}</div>`;
  t.style.display = 'block';
  // 預設放在滑鼠右下方；超出視窗時改放左邊或上面
  const pad = 14, rect = t.getBoundingClientRect();
  let x = mx + pad, y = my + pad;
  if (x + rect.width > innerWidth - 4) x = mx - rect.width - pad;
  if (y + rect.height > innerHeight - 4) y = my - rect.height - pad;
  t.style.left = Math.max(4, x) + 'px';
  t.style.top = Math.max(4, y) + 'px';
}

/** 隱藏提示框 */
export function hideTip() { $('#tooltip').style.display = 'none'; }

let rafPending = false; // 已經排了下一個畫面更新（滑鼠移動很頻繁，每個畫面只處理一次）
/** 依最後的滑鼠位置更新白框／藍框與提示框 */
export function updateHover() {
  rafPending = false;
  const m = state.lastMouse;
  if (!m || !state.root || state.animating || state.screen !== 'viz') { hideTip(); return; }
  const { deep, child } = hitTest(m.px, m.py);
  setHover(deep, child);
  svg.style('cursor', child ? 'pointer' : (state.focus && state.focus.parent ? 'zoom-out' : 'default'));
  if (deep) showTip(deep, child, m.mx, m.my); else hideTip();
}

// ───────── 點擊動作 ─────────

/** 左鍵點到節點 n（焦點的直接子項）時的動作 */
function activate(n) {
  const k = n.data.k;
  if (k === KIND.FILE) { openNode(n); return; }
  if (k === KIND.DIR) {
    if (n.children) zoomTo(n);
    else toast(`「${n.data.n}」是空資料夾。按右鍵可以在檔案總管中顯示。`);
    return;
  }
  if (k === KIND.MERGED) {
    toast(`這裡合併了 ${nf.format(n.data.m || 0)} 個較小的項目（共 ${fmtSize(n.data.s)}）。按右鍵可以開啟所在的資料夾。`);
    return;
  }
  // 略過／未展開／收合的資料夾：問要不要以它為根目錄重新掃描
  const reason = k === KIND.SKIPPED ? '在略過清單中，沒有掃描'
    : k === KIND.LIMIT ? '已達掃描深度上限，沒有展開'
    : '因為項目過多而收合';
  if (confirm(`「${n.data.n}」${reason}。\n\n要以這個資料夾為根目錄重新掃描嗎？`)) {
    const p = pathOf(n);
    $('#inPath').value = p;
    startScan(p);
  }
}

/** 用 Windows 預設程式開啟檔案；可能直接執行的類型（.exe、.bat…）先跳確認 */
async function openNode(n) {
  const ext = extOf(n.data.n);
  if (RISKY.has(ext) &&
      !confirm(`「${n.data.n}」是 .${ext} 檔案。\n用預設程式開啟這類檔案時，可能會直接「執行」它。\n\n確定要開啟嗎？`)) return;
  try {
    await api('open', { seq: state.data.seq, id: n.data.i });
    toast('已開啟：' + n.data.n);
  } catch (e) { toast(e.message, true); }
}

/** 在檔案總管中反白顯示節點（合併節點沒有單一檔案，改開所在的資料夾） */
async function revealNode(n) {
  if (!n || !state.data) return;
  try {
    await api('reveal', { seq: state.data.seq, id: n.data.i });
    toast(n.data.k === KIND.MERGED ? '已開啟所在的資料夾' : '已在檔案總管中顯示：' + displayName(n));
  } catch (e) { toast(e.message, true); }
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
  svg.on('mouseleave', () => { state.lastMouse = null; setHover(null, null); hideTip(); });
  svg.on('click', ev => {
    if (!state.root || state.screen !== 'viz') return;
    const m = trackMouse(ev);
    const { child } = hitTest(m.px, m.py);
    if (child) activate(child); else zoomOut(); // 點到背景或焦點圓的空白處 = 回上一層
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
