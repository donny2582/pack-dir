// 模糊搜尋：工具列的搜尋框、結果對話框、定位到圖上的項目。
// 比對在後端進行（src/fuzzy），連被合併或收合、圖上沒有單獨顯示的項目也找得到。
import { state, KIND } from './state.js';
import { $, api, nf, fmtSize, esc, tail, toast } from './util.js';
import { colorFor, extOf } from './colors.js';
import { zoomTo, setMark } from './viz.js';
import { t } from './i18n.js';

/** 符合方式（後端 fuzzy::How）→ [標籤（中文原文，顯示時用 t() 翻譯）, 樣式] */
const HOW = {
  exact: ['完全符合', 'ok'],
  homophone: ['同音字', 'py'],
  pinyin: ['拼音', 'py'],
  near: ['近音', 'py'],
  typo: ['錯字', 'fz'],
  abbr: ['縮寫', 'fz'],
};

let results = [];    // 目前顯示的搜尋結果（後端回傳的 results）
let sel = -1;        // 選取的是第幾筆（-1 = 沒有結果）
let lastQuery = '';  // 上一次搜尋的文字（切換「搜尋整個…」時重搜用）
let busy = false;    // 正在等後端回應，避免重複送出

/** 結果對話框是否開著（main.js 的鍵盤處理用） */
export function isSearchOpen() { return $('#searchDlg').classList.contains('show'); }
/** 關閉結果對話框 */
export function closeSearch() { $('#searchDlg').classList.remove('show'); }

/** 掃描根目錄的名稱（磁碟機根目錄沒有名稱時用完整路徑） */
const rootName = () => state.data.tree.n || state.data.root;

/** 搜尋 q：all 為 true 時搜尋整個掃描範圍，否則只搜尋目前放大的資料夾 */
async function runSearch(q, all) {
  if (!state.data || busy) return;
  q = q.trim();
  if (!q) { $('#q').focus(); return; }
  const focus = state.focus || state.root;
  const scope = all || focus === state.root ? 0 : focus.data.i;
  busy = true;
  $('#btnSearch').classList.add('busy'); // 按鈕上顯示小轉圈
  let r;
  try { r = await api('search', { seq: state.data.seq, q, scope }); }
  catch (e) { toast(e.message, true); return; }
  finally { busy = false; $('#btnSearch').classList.remove('busy'); }
  lastQuery = q;
  render(r, focus !== state.root);
}

/** 名稱中符合的部分用 <mark> 標出來（hl 是以「字」為單位的 [起點, 終點) 區段） */
function markName(name, hl) {
  const chars = Array.from(name);
  let out = '', k = 0;
  for (const [a, b] of hl) {
    if (a < k) continue;
    out += esc(chars.slice(k, a).join('')) + '<mark>' + esc(chars.slice(a, b).join('')) + '</mark>';
    k = b;
  }
  return out + esc(chars.slice(k).join(''));
}

/**
 * 顯示搜尋結果對話框。
 * r = 後端的回應；canWiden = 目前放大在子資料夾裡（才需要「搜尋整個…」的勾選框）
 */
function render(r, canWiden) {
  results = r.results || [];
  const scopeName = r.scope.i === 0 ? rootName() : r.scope.n;
  $('#sTitle').innerHTML = t('搜尋「{q}」', { q: `<b>${esc(r.q)}</b>` });
  let sum = t('在「{scope}」中找到 {n} 筆', { scope: esc(scopeName), n: nf.format(r.total) });
  if (r.total > results.length) sum += t('，顯示最相關的 {n} 筆', { n: nf.format(results.length) });
  $('#sSummary').innerHTML = sum + ` · ${nf.format(r.ms)} ms`;

  $('#sScope').style.display = canWiden ? '' : 'none';
  $('#sAll').checked = r.scope.i === 0;
  $('#sScopeText').textContent = t('搜尋整個「{name}」', { name: rootName() });
  $('#sNote').textContent = r.pinyin ? '' : t('這台電腦沒有 Windows 內建的 ICU，無法比對同音字與拼音（其他比對方式照常）。');

  const ul = $('#sList');
  ul.textContent = '';
  if (!results.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = t('找不到相符的項目。') +
      (r.scope.i !== 0 ? t('可以勾選右上角的「搜尋整個…」擴大範圍，或換個關鍵字。') : t('試試較短或不同的關鍵字。'));
    ul.appendChild(li);
  }
  // 每一筆結果：圖示（檔案用副檔名顏色、資料夾用 📁）、名稱（標示符合的字）、路徑、
  // 「圖上已合併」等提示、符合方式的標籤、大小。文字一律經過 esc() 再放進 innerHTML。
  const base = rootName();
  results.forEach((it, idx) => {
    const li = document.createElement('li');
    li.className = 'sr';
    const isFile = it.k === KIND.FILE;
    const icon = isFile
      ? `<span class="dot" style="background:${colorFor(extOf(it.n))}"></span>`
      : '<span class="ico">📁</span>';
    const [how, cls] = HOW[it.how] || ['', ''];
    const label = how ? t(how) : '';
    const where = base + (it.dir ? '\\' + it.dir : '');
    const full = state.data.root.replace(/\\$/, '') + (it.dir ? '\\' + it.dir : '');
    const hidden = it.hid === 'merged' ? `<span class="hidn" title="${t('和其他較小的項目合併成一顆灰色圓圈')}">${t('圖上已合併')}</span>`
      : it.hid === 'collapsed' ? `<span class="hidn" title="${t('所在的資料夾項目太多，沒有展開')}">${t('在收合的資料夾裡')}</span>` : '';
    const size = isFile ? fmtSize(it.s) : t('{n} 個檔案 · {size}', { n: nf.format(it.f || 0), size: fmtSize(it.s) });
    li.innerHTML = `${icon}<div class="main"><div class="nm">${markName(it.n, it.hl || [])}</div>` +
      `<div class="pth mono" title="${esc(full)}">${esc(tail(where, 90))}</div></div>` +
      `${hidden}<span class="badge ${cls}">${label}${it.pl ? t('・單複數') : ''}</span><span class="sz">${size}</span>`;
    li.onclick = () => select(idx);
    li.ondblclick = () => go(results[idx]);
    ul.appendChild(li);
  });

  $('#searchDlg').classList.add('show');
  select(results.length ? 0 : -1); // 預設選第一筆（最相關的）
  ul.focus();                      // 讓 ↑↓ 與 Enter 立刻可以用
}

/** 選取第 idx 筆：反白、捲到看得見的地方，並依種類更新「定位」按鈕的文字 */
function select(idx) {
  sel = idx;
  document.querySelectorAll('#sList li.sr').forEach((li, i) => li.classList.toggle('on', i === idx));
  const li = document.querySelectorAll('#sList li.sr')[idx];
  if (li) li.scrollIntoView({ block: 'nearest' });
  const it = results[idx];
  $('#sGo').disabled = $('#sReveal').disabled = !it;
  if (it) $('#sGo').textContent = it.k === KIND.DIR && it.vis === it.i ? t('進入這個資料夾') : t('定位到圖上');
}

/** 關閉對話框，放大到項目所在的資料夾並標示它 */
function go(it) {
  if (!it) return;
  closeSearch();
  const node = state.byId.get(it.vis);
  if (!node) { toast(t('圖上找不到這個項目，請重新掃描後再試。'), true); return; }
  // 有內容的資料夾：直接進入
  if (it.vis === it.i && it.k === KIND.DIR && node.children) {
    setMark(null);
    zoomTo(node);
    toast(t('已進入資料夾：{name}', { name: it.n }));
    return;
  }
  // 檔案（或沒有內容的資料夾、圖上被合併／收合的項目）：放大到所在的資料夾並用黃框標示
  setMark(it.vis);
  zoomTo(node.parent || node);
  if (it.hid === 'merged') {
    toast(t('「{name}」和其他較小的項目合併成標示的灰色圓圈，圖上沒有單獨顯示。在搜尋結果按「在檔案總管中顯示」可以直接找到它。', { name: it.n }));
  } else if (it.hid === 'collapsed') {
    toast(t('「{name}」在收合的資料夾「{dir}」裡（項目太多沒有展開）。點那個資料夾可以單獨重新掃描它。', { name: it.n, dir: node.data.n }));
  } else {
    toast(t('已定位：{name}', { name: it.n }));
  }
}

/** 在檔案總管中反白顯示（用真正的節點 ID，被合併的檔案也能直接找到） */
async function reveal(it) {
  if (!it || !state.data) return;
  try {
    await api('reveal', { seq: state.data.seq, id: it.i });
    toast(t('已在檔案總管中顯示：{name}', { name: it.n }));
  } catch (e) { toast(e.message, true); }
}

/** 對話框開著時的鍵盤操作（main.js 轉過來） */
export function searchKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); closeSearch(); $('#q').focus(); return; }
  const tag = document.activeElement ? document.activeElement.tagName : '';
  if (tag === 'BUTTON' || tag === 'INPUT') return; // 讓按鈕與勾選框照常運作
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!results.length) return;
    const d = e.key === 'ArrowDown' ? 1 : -1;
    select(Math.max(0, Math.min(results.length - 1, sel + d)));
  } else if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    go(results[sel]);
  }
}

/** 把游標移到搜尋框（Ctrl+F） */
export function focusSearch() {
  $('#q').focus();
  $('#q').select();
}

/** 綁定搜尋框、查詢按鈕與結果對話框的按鈕 */
export function initSearch() {
  // 注音選字時按的 Enter 不算
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); runSearch($('#q').value, false); }
  });
  $('#btnSearch').onclick = () => runSearch($('#q').value, false);
  $('#sAll').onchange = () => runSearch(lastQuery, $('#sAll').checked);
  $('#sCancel').onclick = closeSearch;
  $('#sGo').onclick = () => go(results[sel]);
  $('#sReveal').onclick = () => reveal(results[sel]);
  // 按對話框外面的暗色區域也可以關閉
  $('#searchDlg').addEventListener('mousedown', e => { if (e.target.id === 'searchDlg') closeSearch(); });
}
