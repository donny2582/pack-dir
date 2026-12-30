// 選取與資訊卡：按一下檔案只會選取它，並在圖的右上方顯示路徑、大小、修改日期與動作按鈕；
// 按兩下（或資訊卡的主要按鈕、Enter）才會開啟。這樣不會一不小心就打開檔案。
// 資訊卡夜間是「深海」、日間是「淺海」兩種版面（style.css 切換），兩種都要填的欄位這裡都會填。
import { state, KIND } from './state.js';
import { $, api, nf, fmtSize, fmtDateTime, toast, displayName, pathOf, reduceMotion } from './util.js';
import { t } from './i18n.js';
import { colorFor, extOf, RISKY } from './colors.js';
import { startScan } from './setup.js';
import { askConfirm } from './dialog.js';

let infoReq = 0;   // 資訊卡的請求序號：快速連點不同項目時，只採用最後一次的結果
let cardPath = ''; // 資訊卡上顯示的完整路徑（「複製路徑」用）
let cardSize = ''; // 資訊卡上的大小文字（日間版面把它和修改日期寫在名稱下面）

/** 目前選取的節點（沒有時是 null） */
export function selectedNode() {
  return state.selId == null ? null : state.byId.get(state.selId) || null;
}

/** 替節點的 <circle> 加上或移除「選取」外框 */
function setSelClass(id, on) {
  const el = id == null ? null : state.elById.get(id);
  if (el) el.classList.toggle('selected', on);
}

/** 選取節點並顯示資訊卡 */
export function select(n) {
  const changed = state.selId !== n.data.i;
  if (changed) setSelClass(state.selId, false);
  state.selId = n.data.i;
  setSelClass(n.data.i, true);
  showCard(n, changed);
}

/** 取消選取、關閉資訊卡 */
export function clearSelection() {
  setSelClass(state.selId, false);
  state.selId = null;
  infoReq++; // 還沒回來的資訊查詢不要再寫進卡片
  $('#info').classList.remove('show');
}

/** 主要動作：按兩下、資訊卡的主要按鈕、Enter 都是這個 */
export function primaryAction(n) {
  const k = n.data.k;
  if (k === KIND.FILE || k === KIND.DIR) return openNode(n); // 檔案用預設程式開啟；空資料夾用檔案總管開啟
  if (k === KIND.MERGED) return revealNode(n);                // 合併節點：開啟所在的資料夾
  return rescanHere(n);                                       // 略過／未展開／收合：以它為根目錄重新掃描
}

/**
 * 依節點種類決定資訊卡的文字與按鈕：
 * kind 種類、size 大小、badge 日間標籤上的字、primary 主要按鈕、reveal 是否顯示「在檔案總管中顯示」、hint 提示
 */
function describe(n) {
  const d = n.data, k = d.k;
  let kind, size = '', badge = t('資料夾'), primary, reveal = true, hint = '';
  if (k === KIND.FILE) {
    const ext = extOf(d.n);
    kind = ext ? t('.{ext} 檔案', { ext }) : t('檔案');
    size = fmtSize(d.s);
    badge = ext ? ext.slice(0, 5) : t('檔案');
    primary = t('開啟');
    hint = t('按兩下圓圈也可以開啟');
  } else if (k === KIND.DIR) {
    kind = t('空資料夾');
    primary = t('在檔案總管中開啟');
    reveal = false;
  } else if (k === KIND.MERGED) {
    kind = t('合併了 {m} 個較小的項目（含 {f} 個檔案）', { m: nf.format(d.m || 0), f: nf.format(d.f || 0) });
    size = t('共 {size}', { size: fmtSize(d.s) });
    badge = t('合併');
    primary = t('開啟所在的資料夾');
    reveal = false;
    hint = t('這些項目太小，沒有在圖上個別顯示');
  } else {
    kind = k === KIND.SKIPPED ? t('資料夾 · 在略過清單中，沒有掃描')
      : k === KIND.LIMIT ? t('資料夾 · 已達掃描深度上限，沒有展開')
      : t('資料夾（項目過多，已收合）· {f} 個檔案', { f: nf.format(d.f || 0) });
    if (k === KIND.COLLAPSED) size = fmtSize(d.s);
    primary = t('以這裡重新掃描');
    hint = t('按兩下圓圈也可以重新掃描');
  }
  if (d.x) kind += t(' · 部分內容無法讀取');
  const meta = [kind, size].filter(Boolean).join(' · ');
  return { kind, size, meta, badge, primary, reveal, hint };
}

/** 填入資訊卡並顯示；修改日期另外向後端查詢 */
function showCard(n, changed) {
  const info = describe(n);
  // 卡片已經開著、改選另一個項目：內容用淡入替換（重新觸發 swap 動畫）；再點同一個項目則不重播
  const card = $('#info');
  if (changed && card.classList.contains('show')) {
    card.classList.remove('swap');
    void card.offsetWidth;
    card.classList.add('swap');
  }
  const color = n.data.k === KIND.FILE ? colorFor(extOf(n.data.n)) : 'var(--c-gray)';
  $('#iDot').style.background = color;
  card.style.setProperty('--i-color', color);  // 夜間版面左邊那條線
  $('#iExt').textContent = info.badge;          // 日間版面的圓角標籤
  $('#iName').textContent = displayName(n);
  $('#iMeta').textContent = info.meta;
  cardSize = info.size;
  $('#iSub').textContent = info.size;           // 修改日期查到後再補上
  const depth = t('第 {n} 層', { n: n.depth });
  $('#iDepth').textContent = depth;
  $('#iKind').textContent = info.kind + ' · ' + depth;
  cardPath = pathOf(n);
  $('#iPath').textContent = cardPath;
  $('#iOpenL').textContent = info.primary;
  $('#iReveal').style.display = info.reveal ? '' : 'none';
  $('#iHint').textContent = info.hint;
  card.classList.add('show');
  loadInfo(n);
}

/** 日間版面名稱下面那行：大小 · 修改日期 */
function setSub(mtime) {
  $('#iSub').textContent = [cardSize, mtime].filter(t => t && t !== '—').join(' · ');
}


/** 向後端查詢完整路徑與修改日期（掃描結果裡沒有存修改日期） */
async function loadInfo(n) {
  const my = ++infoReq;
  $('#iMtime').textContent = t('讀取中…');
  try {
    const r = await api('info', { seq: state.data.seq, id: n.data.i });
    if (my !== infoReq) return;
    cardPath = r.path;
    $('#iPath').textContent = r.path;
    const when = !r.exists ? t('已經不存在') : (r.merged || !r.mtime) ? '—' : fmtDateTime(r.mtime);
    $('#iMtime').textContent = when;
    setSub(when);
  } catch (e) {
    if (my === infoReq) $('#iMtime').textContent = t('無法讀取（{msg}）', { msg: e.message });
  }
}

/**
 * 用 Windows 預設程式開啟；可能直接執行的類型（.exe、.bat…）先跳確認（預設焦點在「取消」）。
 * 等待程式打開的期間，圓圈外框一明一暗，表示「正在開啟」。
 */
export async function openNode(n) {
  const ext = extOf(n.data.n);
  if (n.data.k === KIND.FILE && RISKY.has(ext)) {
    const yes = await askConfirm({
      title: t('要開啟「{name}」嗎？', { name: n.data.n }),
      message: t('這是 .{ext} 檔案。用預設程式開啟這類檔案時，可能會直接「執行」它。', { ext }),
      ok: t('開啟'), danger: true, focusCancel: true,
    });
    if (!yes) return;
  }
  const el = state.elById.get(n.data.i);
  if (el) el.classList.add('opening');
  toast(t('正在開啟：{name}', { name: n.data.n }));
  try {
    await api('open', { seq: state.data.seq, id: n.data.i });
    toast(t('已開啟：{name}', { name: n.data.n }), 'ok');
  } catch (e) {
    toast(e.message, true);
  } finally {
    const el2 = state.elById.get(n.data.i); // 期間可能重畫過，重新取一次
    if (el2) el2.classList.remove('opening');
  }
}

/** 在檔案總管中反白顯示（合併節點沒有單一檔案，改開所在的資料夾） */
export async function revealNode(n) {
  if (!n || !state.data) return;
  try {
    await api('reveal', { seq: state.data.seq, id: n.data.i });
    toast(n.data.k === KIND.MERGED ? t('已開啟所在的資料夾') : t('已在檔案總管中顯示：{name}', { name: displayName(n) }), 'ok');
  } catch (e) { toast(e.message, true); }
}

/** 略過／未展開／收合的資料夾：確認後以它為根目錄重新掃描 */
async function rescanHere(n) {
  const k = n.data.k;
  const reason = k === KIND.SKIPPED ? t('在略過清單中，沒有掃描')
    : k === KIND.LIMIT ? t('已達掃描深度上限，沒有展開')
    : t('因為項目過多而收合');
  const yes = await askConfirm({
    title: t('要以「{name}」重新掃描嗎？', { name: n.data.n }),
    message: t('這個資料夾{reason}。重新掃描後，圖會改成以它為根目錄。', { reason }),
    ok: t('重新掃描'),
  });
  if (yes) {
    const p = pathOf(n);
    $('#inPath').value = p;
    startScan(p);
  }
}

/** 複製資訊卡上的完整路徑 */
async function copyPath() {
  if (!cardPath) return;
  try {
    await navigator.clipboard.writeText(cardPath);
  } catch (_) {
    // 剪貼簿 API 不能用時（例如頁面沒有焦點），改用隱藏的文字框複製
    const ta = document.createElement('textarea');
    ta.value = cardPath;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(t('已複製路徑：{path}', { path: cardPath }), 'ok');
}

/**
 * 產生往上冒的氣泡：每顆的位置、大小、速度、左右晃動都不同，之後只靠 CSS 動畫重複播放。
 * count 顆數、maxR 最大半徑（px）
 */
function makeBubbles(box, count, maxR) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  let html = '';
  for (let i = 0; i < count; i++) {
    const r = rnd(1.5, maxR).toFixed(1);
    html += `<i style="left:${rnd(4, 94).toFixed(0)}%;width:${r * 2}px;height:${r * 2}px;` +
      `--d:${rnd(4, 9).toFixed(1)}s;--dl:${(-rnd(0, 9)).toFixed(1)}s;--x:${rnd(-8, 8).toFixed(0)}px"></i>`;
  }
  box.innerHTML = html;
}

/** 按「開啟」時，從按鈕上緣冒出一串氣泡（Windows 關閉動畫效果時不播放） */
function burst(btn) {
  if (reduceMotion()) return;
  const card = $('#info');
  const cr = card.getBoundingClientRect(), br = btn.getBoundingClientRect();
  const x = br.left - cr.left + card.scrollLeft + br.width / 2, y = br.top - cr.top + card.scrollTop;
  for (let i = 0; i < 12; i++) {
    const r = 2 + Math.random() * 4;
    const b = document.createElement('i');
    b.className = 'burst';
    b.style.cssText = `left:${x - r}px;top:${y - r}px;width:${r * 2}px;height:${r * 2}px;` +
      `--bx:${(Math.random() * 60 - 30).toFixed(0)}px;--by:${(-40 - Math.random() * 70).toFixed(0)}px`;
    card.appendChild(b);
    setTimeout(() => b.remove(), 950);
  }
}

/** 綁定資訊卡的按鈕，產生兩種版面的氣泡 */
export function initInfo() {
  makeBubbles($('#info .bn'), 14, 4); // 夜間：整張卡片的背景
  makeBubbles($('#info .bd'), 6, 3);  // 日間：上方的水面
  $('#iClose').onclick = clearSelection;
  $('#iOpen').onclick = () => {
    const n = selectedNode();
    if (!n) return;
    if (n.data.k === KIND.FILE) burst($('#iOpen'));
    primaryAction(n);
  };
  $('#iReveal').onclick = () => { const n = selectedNode(); if (n) revealNode(n); };
  $('#iCopy').onclick = copyPath;
  // 切換語言：開著的資訊卡用新的語言重填一次
  addEventListener('langchange', () => {
    const n = selectedNode();
    if (n && $('#info').classList.contains('show')) showCard(n, false);
  });
}
