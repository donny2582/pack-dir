// 進入點：綁定按鈕與鍵盤事件，向後端取得初始資料後決定要顯示哪個畫面。
//
// 模組分工
//   state.js     全域狀態與常數
//   util.js      DOM／格式化／API／提示訊息／節點名稱與路徑
//   colors.js    副檔名配色與「開啟前確認」清單
//   lifecycle.js 心跳與關閉分頁通知
//   setup.js     設定畫面與掃描進度
//   browser.js   資料夾瀏覽器對話框
//   viz.js       圓圈圖的版面、繪製、縮放、標籤
//   interact.js  滑鼠命中測試、提示框、左右鍵動作
//   chrome.js    路徑列、統計、圖例
//   filter.js    篩選：圖例的副檔名＋時間範圍、滑鼠預覽、哪些圓符合、資料夾水溫
//   timeline.js  時間模式：圖例上的「時間」開關、下方的海底剖面時間軸
//   search.js    模糊搜尋：搜尋框、結果對話框、定位標示
//   version.js   版本視窗：列出 GitHub 上的版本、更新或退版
//   info.js      按一下選取、資訊卡、開啟／在檔案總管中顯示／複製路徑
//   display.js   「Aa」顯示設定：外觀主題（日間、夜間、跟隨系統）與文字大小
//   dialog.js    確認框（取代瀏覽器內建的 confirm()）
import { state, TOKEN } from './state.js';
import { $, api } from './util.js';
import { startLifecycle, markDead } from './lifecycle.js';
import { initSetup, fillSetup, setupErr, startScan, pollProgress, showScreen } from './setup.js';
import { initBrowser, isBrowserOpen, closeBrowser } from './browser.js';
import { initViz, onResize, zoomOut } from './viz.js';
import { initInteractions } from './interact.js';
import { initSearch, isSearchOpen, searchKey, focusSearch } from './search.js';
import { initVersion, isVersionOpen, closeVersion } from './version.js';
import { initInfo, selectedNode, clearSelection, primaryAction } from './info.js';
import { initDisplay, isDispMenuOpen, closeDispMenu, stepTextSize } from './display.js';
import { initDialog, isConfirmOpen, confirmKey } from './dialog.js';
import { isCrumbMenuOpen, closeCrumbMenu, initLegend } from './chrome.js';
import { hasFilter, clearFilter } from './filter.js';
import { initTimeline, isTimeMenuOpen, closeTimeMenu } from './timeline.js';

// 各模組綁定自己的按鈕與事件
initDisplay();
initDialog();
initSetup();
initBrowser();
initViz();
initInteractions();
initSearch();
initVersion();
initInfo();
initLegend();
initTimeline();

// 右上角「換資料夾」：回到設定畫面，路徑全選方便直接貼上新的
$('#btnChange').onclick = () => {
  showScreen('setup');
  $('#inPath').focus();
  $('#inPath').select();
};
// 「重新掃描」：用目前的設定再掃一次同一個資料夾
$('#btnRescan').onclick = () => { if (state.data) startScan(state.data.root); };

// 全域鍵盤：依序交給最上層的對話框處理，都沒開時才是圖表的快速鍵
addEventListener('keydown', e => {
  // 確認框在最上層：只處理它自己的按鍵
  if (isConfirmOpen()) { confirmKey(e); return; }
  // Ctrl＋＝（或 Ctrl＋＋）放大文字、Ctrl＋－ 縮小、Ctrl＋0 還原：取代瀏覽器的縮放（瀏覽器的縮放每次啟動都會重設）
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const d = e.key === '=' || e.key === '+' ? 1 : e.key === '-' || e.key === '_' ? -1 : e.key === '0' ? 0 : null;
    if (d !== null) { e.preventDefault(); stepTextSize(d); return; }
  }
  // 小選單（「Aa」顯示設定、路徑列的「…」、時間軸的快速選項）開著時，Esc 只關選單
  if (e.key === 'Escape' && (isDispMenuOpen() || isCrumbMenuOpen() || isTimeMenuOpen())) {
    closeDispMenu(); closeCrumbMenu(); closeTimeMenu(); return;
  }
  if (isBrowserOpen()) { if (e.key === 'Escape') closeBrowser(); return; }
  if (isVersionOpen()) { if (e.key === 'Escape') closeVersion(); return; }
  if (isSearchOpen()) { searchKey(e); return; }
  if (state.screen !== 'viz') return;
  // Ctrl+F：移到搜尋框（取代瀏覽器內建的「尋找」）
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); focusSearch(); return; }
  // 正在輸入文字時，Esc／Backspace 留給輸入框自己用
  const tag = document.activeElement ? document.activeElement.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const sel = selectedNode();
  // Esc：有選取時先取消選取，再按一次取消篩選（圖例的副檔名與時間軸的框選），再按一次才回上一層；Backspace 一律回上一層
  if (e.key === 'Escape' && sel) { e.preventDefault(); clearSelection(); return; }
  if (e.key === 'Escape' && hasFilter()) { e.preventDefault(); clearFilter(); return; }
  if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); zoomOut(); return; }
  // Enter：開啟選取的項目（和按兩下一樣）；焦點在按鈕上時讓按鈕自己處理
  if (e.key === 'Enter' && sel && tag !== 'BUTTON') { e.preventDefault(); primaryAction(sel); }
});

/** 頁面載入後：檢查 token → 開始心跳 → 取得初始資料 → 決定顯示哪個畫面 */
async function boot() {
  onResize();
  if (!TOKEN) {
    markDead('網址缺少存取權杖。請使用 circle_viz.exe 自動開啟的分頁，不要手動輸入網址。');
    return;
  }
  startLifecycle();
  try { state.init = await api('init'); }
  catch (e) { markDead('無法連線到 circle_viz：' + e.message); return; }
  fillSetup();
  if (state.init.error) setupErr(state.init.error); // 例如右鍵選單傳進來的路徑不存在
  // 從右鍵選單啟動時後端已經在掃描（或已掃完、或是按了 F5）：直接進進度畫面
  if (state.init.status === 'running' || state.init.status === 'done') {
    showScreen('scanning');
    pollProgress();
  } else {
    showScreen('setup');
    $('#inPath').focus();
  }
}

boot();
