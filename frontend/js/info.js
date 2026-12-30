// 選取與資訊卡：按一下檔案只會選取它，並在圖的右上方顯示路徑、大小、修改日期與動作按鈕；
// 按兩下（或資訊卡的主要按鈕、Enter）才會開啟。這樣不會一不小心就打開檔案。
import { state, KIND } from './state.js';
import { $, api, nf, fmtSize, toast, displayName, pathOf } from './util.js';
import { colorFor, extOf, RISKY } from './colors.js';
import { startScan } from './setup.js';

let infoReq = 0;   // 資訊卡的請求序號：快速連點不同項目時，只採用最後一次的結果
let cardPath = ''; // 資訊卡上顯示的完整路徑（「複製路徑」用）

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
  if (state.selId !== n.data.i) setSelClass(state.selId, false);
  state.selId = n.data.i;
  setSelClass(n.data.i, true);
  showCard(n);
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

/** 依節點種類決定資訊卡的說明文字與按鈕 */
function describe(n) {
  const d = n.data, k = d.k;
  let meta, primary, reveal = true, hint = '';
  if (k === KIND.FILE) {
    const ext = extOf(d.n);
    meta = (ext ? '.' + ext + ' 檔案' : '檔案') + ' · ' + fmtSize(d.s);
    primary = '開啟';
    hint = '按兩下圓圈也可以開啟';
  } else if (k === KIND.DIR) {
    meta = '空資料夾';
    primary = '在檔案總管中開啟';
    reveal = false;
  } else if (k === KIND.MERGED) {
    meta = `合併了 ${nf.format(d.m || 0)} 個較小的項目（含 ${nf.format(d.f || 0)} 個檔案）· 共 ${fmtSize(d.s)}`;
    primary = '開啟所在的資料夾';
    reveal = false;
    hint = '這些項目太小，沒有在圖上個別顯示';
  } else {
    meta = k === KIND.SKIPPED ? '資料夾 · 在略過清單中，沒有掃描'
      : k === KIND.LIMIT ? '資料夾 · 已達掃描深度上限，沒有展開'
      : `資料夾（項目過多，已收合）· ${nf.format(d.f || 0)} 個檔案 · ${fmtSize(d.s)}`;
    primary = '以這裡重新掃描';
    hint = '按兩下圓圈也可以重新掃描';
  }
  if (d.x) meta += ' · 部分內容無法讀取';
  return { meta, primary, reveal, hint };
}

/** 填入資訊卡並顯示；修改日期另外向後端查詢 */
function showCard(n) {
  const info = describe(n);
  $('#iDot').style.background = n.data.k === KIND.FILE ? colorFor(extOf(n.data.n)) : 'var(--c-gray)';
  $('#iName').textContent = displayName(n);
  $('#iMeta').textContent = info.meta;
  cardPath = pathOf(n);
  $('#iPath').textContent = cardPath;
  $('#iOpen').textContent = info.primary;
  $('#iReveal').style.display = info.reveal ? '' : 'none';
  $('#iHint').textContent = info.hint;
  $('#info').classList.add('show');
  loadInfo(n);
}

/** 毫秒時間 → 本地時間（例如 2026/12/30 16:21） */
function fmtTime(ms) {
  return new Date(ms).toLocaleString('zh-TW', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** 向後端查詢完整路徑與修改日期（掃描結果裡沒有存修改日期） */
async function loadInfo(n) {
  const my = ++infoReq;
  $('#iMtime').textContent = '讀取中…';
  try {
    const r = await api('info', { seq: state.data.seq, id: n.data.i });
    if (my !== infoReq) return;
    cardPath = r.path;
    $('#iPath').textContent = r.path;
    $('#iMtime').textContent = !r.exists ? '已經不存在' : (r.merged || !r.mtime) ? '—' : fmtTime(r.mtime);
  } catch (e) {
    if (my === infoReq) $('#iMtime').textContent = '無法讀取（' + e.message + '）';
  }
}

/** 用 Windows 預設程式開啟；可能直接執行的類型（.exe、.bat…）先跳確認 */
export async function openNode(n) {
  const ext = extOf(n.data.n);
  if (n.data.k === KIND.FILE && RISKY.has(ext) &&
      !confirm(`「${n.data.n}」是 .${ext} 檔案。\n用預設程式開啟這類檔案時，可能會直接「執行」它。\n\n確定要開啟嗎？`)) return;
  try {
    await api('open', { seq: state.data.seq, id: n.data.i });
    toast('已開啟：' + n.data.n);
  } catch (e) { toast(e.message, true); }
}

/** 在檔案總管中反白顯示（合併節點沒有單一檔案，改開所在的資料夾） */
export async function revealNode(n) {
  if (!n || !state.data) return;
  try {
    await api('reveal', { seq: state.data.seq, id: n.data.i });
    toast(n.data.k === KIND.MERGED ? '已開啟所在的資料夾' : '已在檔案總管中顯示：' + displayName(n));
  } catch (e) { toast(e.message, true); }
}

/** 略過／未展開／收合的資料夾：確認後以它為根目錄重新掃描 */
function rescanHere(n) {
  const k = n.data.k;
  const reason = k === KIND.SKIPPED ? '在略過清單中，沒有掃描'
    : k === KIND.LIMIT ? '已達掃描深度上限，沒有展開'
    : '因為項目過多而收合';
  if (confirm(`「${n.data.n}」${reason}。\n\n要以這個資料夾為根目錄重新掃描嗎？`)) {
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
  toast('已複製路徑：' + cardPath);
}

/** 綁定資訊卡的按鈕 */
export function initInfo() {
  $('#iClose').onclick = clearSelection;
  $('#iOpen').onclick = () => { const n = selectedNode(); if (n) primaryAction(n); };
  $('#iReveal').onclick = () => { const n = selectedNode(); if (n) revealNode(n); };
  $('#iCopy').onclick = copyPath;
}
