// 設定畫面（資料夾、深度、略過清單）與掃描進度畫面。
import { state } from './state.js';
import { $, api, nf, tail } from './util.js';
import { loadData } from './viz.js';
import { hideTip } from './interact.js';
import { setTheme, setTextSize, measureCorner } from './display.js';
import { applyTimeSettings } from './timeline.js';
import { t, setLang } from './i18n.js';

/** 切換畫面：'setup' | 'scanning' | 'viz'（圖表在最底層，另外兩個是蓋在上面的全螢幕層） */
export function showScreen(name) {
  state.screen = name;
  document.body.dataset.screen = name; // CSS 依這個決定右上角的作者與版本號要顯示在哪裡
  $('#setup').classList.toggle('show', name === 'setup');
  $('#scanning').classList.toggle('show', name === 'scanning');
  if (name === 'setup') $('#btnBack').style.display = state.data ? '' : 'none';
  hideTip();
}

/** 用 /api/init 的內容填入設定畫面 */
export function fillSetup() {
  const init = state.init;
  const s = init.settings || {};
  // 右上角：上面一行版本號、下面一行作者（來自 Cargo.toml）；左上角品牌名稱的滑鼠提示也顯示版本
  if (init.version) {
    $('#about .av').textContent = 'v' + init.version;
    $('#about .aa').textContent = init.author ? 'author: ' + init.author : '';
    document.querySelector('.brand').title = t('深潛 DeepDive v{v}', { v: init.version });
    measureCorner(); // 文字變了，重新量右上角的寬度
  }
  setLang(init.lang, false);               // 介面語言（設定檔裡記住的，或第一次啟動時跟著 Windows 的顯示語言）
  setTheme(s.theme || 'system', false);   // 套用設定檔裡記住的主題
  setTextSize(s.textSize || 'm', false);  // 與文字大小
  applyTimeSettings(s);                   // 時間模式、時間軸尺度、發光天數
  $('#inPath').value = init.path || '';
  $('#inDepth').value = s.depth || 6;
  $('#inDepth').max = init.maxDepth || 30;
  $('#inExcludes').value = (s.excludes || []).join(', ');
  $('#inHidden').checked = !!s.hidden;
  renderRecent(init.recent || []);
}

/** 「最近使用」清單：按一下填入路徑，按兩下直接掃描 */
function renderRecent(list) {
  const ul = $('#recent');
  ul.textContent = '';
  $('#recentWrap').style.display = list.length ? '' : 'none';
  for (const p of list) {
    const li = document.createElement('li');
    li.className = 'mono';
    li.textContent = p;
    li.title = p;
    li.onclick = () => { $('#inPath').value = p; };
    li.ondblclick = () => { $('#inPath').value = p; startScan(); };
    ul.appendChild(li);
  }
}

/** 在設定畫面顯示錯誤訊息（空字串 = 清除） */
export function setupErr(msg) { $('#setupErr').textContent = msg || ''; }

/** 讀取設定畫面上的選項（深度、略過清單、隱藏檔），不合理的值改成預設 */
function gatherOptions() {
  let depth = parseInt($('#inDepth').value, 10);
  if (!(depth >= 1)) depth = 6; // 空白或不是數字（NaN >= 1 為 false）
  depth = Math.min(depth, (state.init && state.init.maxDepth) || 30);
  // 略過清單可以用半形或全形的逗號、分號，或換行分隔
  const excludes = $('#inExcludes').value.split(/[,，;；\n]/).map(s => s.trim()).filter(Boolean);
  return { depth, excludes, hidden: $('#inHidden').checked };
}

/** 開始掃描（不給路徑時用輸入框的內容），然後切到進度畫面 */
export async function startScan(pathArg) {
  if (state.dead) return;
  const path = String(pathArg != null ? pathArg : $('#inPath').value).trim();
  if (!path) { setupErr(t('請輸入資料夾路徑。')); showScreen('setup'); return; }
  setupErr('');
  $('#btnStart').disabled = true; // 避免連按送出好幾次
  try {
    const r = await api('scan', Object.assign({ path }, gatherOptions()));
    $('#inPath').value = r.path; // 換成後端整理過的路徑（例如檔案 → 所在資料夾）
    // 重新掃描同一個資料夾時，用上次的項目數估計進度
    const same = state.data && String(state.data.root).toLowerCase() === String(r.path).toLowerCase();
    prevTotal = same ? (state.data.files || 0) + (state.data.dirs || 0) : 0;
    scanT0 = performance.now();
    if (r.recent) renderRecent(r.recent);
    $('#scanCount').textContent = t('正在掃描…');
    $('#scanCur').textContent = r.path;
    $('#scanWarn').textContent = '';
    showScreen('scanning');
    pollProgress();
  } catch (e) {
    setupErr(e.message);
    showScreen('setup');
  } finally {
    $('#btnStart').disabled = false;
  }
}

let pollTimer = 0; // 下一次輪詢的計時器（重新開始輪詢前先清掉，避免同時有兩個在跑）
let scanT0 = 0;    // 這次掃描開始的時間（算已用時間與每秒掃描數）；0 = 還沒開始計時
let prevTotal = 0; // 同一個資料夾上次掃描的項目數；有的話就顯示預估進度

/** 載入畫面的數字：已用時間、每秒掃描數；重新掃描時加上預估進度（水流環中間顯示百分比） */
function showScanStats(count) {
  if (!scanT0) scanT0 = performance.now(); // 從右鍵選單啟動時，掃描在頁面開好之前就開始了
  const sec = (performance.now() - scanT0) / 1000;
  const used = t('已用 {sec} 秒', { sec: sec.toFixed(1) });
  if (prevTotal > 0 && count > 0) {
    const pct = Math.min(99, Math.round(count / prevTotal * 100));
    const left = Math.max(0, Math.round(sec * (prevTotal - count) / count));
    $('#scanPct').textContent = pct + '%';
    // 剛開始的 1 秒速度還不穩，先不估剩餘時間
    const rest = count >= prevTotal || (sec >= 1 && left < 1) ? t('快完成了') : sec >= 1 ? t('還要約 {n} 秒', { n: left }) : '';
    $('#scanStats').textContent = [t('約 {pct}%', { pct }), rest, used].filter(Boolean).join(' · ');
  } else {
    $('#scanPct').textContent = '';
    const rate = sec > 0.3 ? Math.round(count / sec / 10) * 10 : 0;
    $('#scanStats').textContent = used + (rate ? t(' · 每秒約 {n} 個', { n: nf.format(rate) }) : '');
  }
}

/** 掃描結束（完成、失敗、取消）：下次掃描重新計時 */
function resetScanStats() {
  scanT0 = 0;
  prevTotal = 0;
  $('#scanPct').textContent = '';
  $('#scanStats').textContent = '';
}
/** 輪詢掃描進度；完成後載入結果並切到圖表 */
export async function pollProgress() {
  clearTimeout(pollTimer);
  let p;
  try { p = await api('progress'); }
  catch (_) { if (!state.dead) pollTimer = setTimeout(pollProgress, 1000); return; }

  if (p.status === 'running') {
    $('#scanCount').textContent = t('已掃描 {n} 個項目', { n: nf.format(p.count) });
    showScanStats(p.count);
    if (p.current) $('#scanCur').textContent = tail(p.current, 80);
    const lim = (state.init && state.init.displayLimit) || 30000;
    $('#scanWarn').textContent = p.count > lim
      ? t('項目很多（超過 {n} 個），完成後會自動合併較小的項目。也可以按「取消」，縮小範圍或降低深度。', { n: nf.format(lim) })
      : '';
    pollTimer = setTimeout(pollProgress, 250);
  } else if (p.status === 'done') {
    $('#scanCount').textContent = t('正在繪製…');
    resetScanStats();
    try {
      const data = await api('result');
      // 拿到的結果和剛才的進度不是同一次掃描（中間又開始了新的掃描）：再等一下
      if (data.seq !== p.seq) { pollTimer = setTimeout(pollProgress, 200); return; }
      await new Promise(r => setTimeout(r, 20)); // 讓「正在繪製」先顯示出來
      loadData(data);
      showScreen('viz');
    } catch (e) {
      setupErr(t('讀取掃描結果失敗：{msg}', { msg: e.message }));
      showScreen('setup');
    }
  } else if (p.status === 'error') {
    resetScanStats();
    setupErr(p.error || t('掃描失敗。'));
    showScreen('setup');
  } else {
    resetScanStats();
    showScreen(state.data ? 'viz' : 'setup'); // 已取消
  }
}

/** 綁定設定畫面與進度畫面的按鈕 */
export function initSetup() {
  $('#btnStart').onclick = () => startScan();
  $('#inPath').addEventListener('keydown', e => {
    // 用注音等輸入法選字時按的 Enter 不算送出（isComposing / keyCode 229）
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) startScan();
  });
  $('#btnCancel').onclick = () => { api('cancel', {}).catch(() => { }); };
  $('#btnBack').onclick = () => showScreen('viz');
  // 切換語言：左上角品牌名稱的滑鼠提示（例如「深潛 DeepDive v0.3.0」）跟著換
  addEventListener('langchange', () => {
    if (state.init && state.init.version) document.querySelector('.brand').title = t('深潛 DeepDive v{v}', { v: state.init.version });
  });
}
