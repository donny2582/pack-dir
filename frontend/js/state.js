// 全域共用的狀態與常數：各模組都從這裡讀寫，避免散落的全域變數。

/** 後端節點種類（JSON 欄位 "k"），與 src/scan/mod.rs 的 Kind 對應 */
export const KIND = Object.freeze({ DIR: 0, FILE: 1, SKIPPED: 2, LIMIT: 3, MERGED: 4, COLLAPSED: 5 });

export const LAYOUT = 1000;      // d3.pack 的版面大小（版面座標）
export const MIN_R = 1.2;        // 螢幕上半徑小於這個值（像素）就不畫
export const MAX_VISIBLE = 6000; // 同時畫在畫面上的圓圈上限
export const EXTRA_DEPTH = 4;    // 從目前焦點往下畫幾層

export const TOKEN = new URLSearchParams(location.search).get('t') || '';
export const TAB = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const QS = 't=' + encodeURIComponent(TOKEN) + '&tab=' + TAB;

export const state = {
  init: null,            // /api/init 的回應
  data: null,            // 目前的掃描結果（/api/result）
  root: null,            // d3 階層的根節點
  focus: null,           // 目前放大檢視的節點
  byId: new Map(),       // 節點 ID → d3 節點
  mode: 'size',          // 圓圈大小：'size' 依大小、'count' 依檔案數
  screen: 'setup',       // 'setup' | 'scanning' | 'viz'
  dead: false,           // 後端已結束

  W: 800, H: 600, S: 560,         // 畫布寬高；S = 焦點圓在螢幕上的直徑
  view: [500, 500, 1000],         // 目前視角 [中心 x, 中心 y, 直徑]（版面座標）
  baseView: [500, 500, 1000],     // 圓圈螢幕座標所依據的視角（動畫時只改群組 transform）
  visible: [],                    // 目前畫在畫面上的節點
  visibleIds: new Set(),
  elById: new Map(),              // 節點 ID → <circle> 元素

  animating: false,
  hoverNode: null,                // 滑鼠指到的節點（白框）
  targetNode: null,               // 左鍵會作用的節點（藍框）
  lastMouse: null,                // { px, py, mx, my }
  markId: null,                   // 搜尋定位、用黃框標示的節點 ID
  selId: null,                    // 按一下選取、資訊卡顯示的節點 ID
  fontScale: 1,                   // 文字大小的倍率（「Aa」選單；圖上的標籤也跟著放大）
};
