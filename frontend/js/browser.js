// 資料夾瀏覽器（「瀏覽…」開啟的對話框）：只列出子資料夾的名稱。
import { state } from './state.js';
import { $, api, toast } from './util.js';
import { t } from './i18n.js';

let cur = '';       // 目前列出的資料夾（空字串 = 「本機」，列出所有磁碟機）
let parent = null;  // 上一層的路徑；磁碟機根目錄的上一層是 null（回到「本機」）

/** 列出 path 底下的子資料夾（空字串 = 所有磁碟機）。quiet 為 true 時失敗不顯示錯誤。 */
async function openDir(path, quiet) {
  let r;
  try { r = await api('ls', { path, hidden: $('#inHidden').checked }); }
  catch (e) { if (!quiet) toast(e.message, true); return false; }
  cur = r.path || '';
  parent = r.parent;
  $('#bPath').value = cur;
  $('#bPath').placeholder = cur ? t('輸入或貼上路徑後按 Enter 前往') : t('本機（所有磁碟機）— 也可以輸入路徑後按 Enter');
  const ul = $('#bList');
  ul.textContent = '';
  if (!r.dirs.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = t('（沒有子資料夾）');
    ul.appendChild(li);
  }
  for (const d of r.dirs) {
    const li = document.createElement('li');
    const ic = document.createElement('span');
    ic.textContent = '📁';
    const nm = document.createElement('span');
    nm.textContent = d.name;
    li.append(ic, nm);
    li.title = d.path;
    li.onclick = () => openDir(d.path);
    ul.appendChild(li);
  }
  ul.scrollTop = 0;
  $('#bChoose').disabled = !cur;
  $('#bUp').disabled = !cur;
  return true;
}

/** 打開對話框：上方放常用資料夾與磁碟機的捷徑，再列出起始資料夾 */
async function showBrowser() {
  const init = state.init || {};
  const sc = $('#bShortcuts');
  sc.textContent = '';
  const add = (name, path) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.title = path;
    b.onclick = () => openDir(path);
    sc.appendChild(b);
  };
  for (const s of init.shortcuts || []) add(t(s.name), s.path); // 捷徑名稱（桌面、文件…）後端一律給中文，這裡翻譯
  for (const d of init.drives || []) add(d, d);
  $('#browser').classList.add('show');
  // 先試輸入框裡的路徑，不行就從第一個捷徑（通常是桌面）開始
  const start = $('#inPath').value.trim();
  if (!(start && await openDir(start, true))) await openDir(((init.shortcuts || [])[0] || {}).path || '');
}

/** 關閉對話框（不改變設定畫面的路徑） */
export function closeBrowser() { $('#browser').classList.remove('show'); }
/** 對話框是否開著（main.js 的鍵盤處理用） */
export function isBrowserOpen() { return $('#browser').classList.contains('show'); }

/** 綁定對話框的按鈕與路徑列 */
export function initBrowser() {
  $('#btnBrowse').onclick = showBrowser;
  $('#bUp').onclick = () => openDir(parent == null ? '' : parent);
  $('#bCancel').onclick = closeBrowser;
  // 「選擇此資料夾」：把目前的資料夾填回設定畫面（不會直接開始掃描）
  $('#bChoose').onclick = () => { if (cur) $('#inPath').value = cur; closeBrowser(); };
  // 路徑列可以直接輸入或貼上路徑（注音選字時按的 Enter 不算）
  $('#bPath').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) openDir($('#bPath').value.trim());
  });
}
