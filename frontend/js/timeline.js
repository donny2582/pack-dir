// 時間模式：圖例上的「時間」開關，以及圖表下方的海底剖面時間軸。
//
// - 時間軸的地形 = 目前焦點底下各時期有幾個檔案（越高越多；高度用平方根，只有一兩個檔案也看得到）。
//   左邊是最舊的檔案，右邊是今天；前面一層是地形，後面一層較平滑的是遠處的山脊（裝飾）。
// - 在地形上拖拉框選一段時間：範圍像一道從上方照下來的光，兩端各有一顆浮標；
//   符合的檔案亮起來、其他變淡（和圖例的副檔名篩選同時生效，見 filter.js）。點一下空白處取消框選。
// - 滑鼠移到地形上：顯示那個時期有幾個檔案、多大。
// - 上方一列：快速選項（一週內…超過三年沒動、全部時間）、這段時間有幾個檔案、水溫說明、
//   尺度切換（近期放大＝最近的日子拉寬、等比例＝每一年一樣寬）、發光天數、收起成一條細線。
// - 時間模式打開時，最近改過的檔案會發光（viz.js 的 drawGlow），資料夾依水溫上色（filter.js 的 tempOf）。
import { state, KIND } from './state.js';
import { $, nf, fmtSize, fmtDate, esc, api } from './util.js';
import { setTimeRange, refreshFilter, tempLabels, onFilterChange } from './filter.js';
import { refreshOverlay } from './viz.js';
import { t } from './i18n.js';

const DAY = 86400;
/** 快速選項：[名稱（中文原文，顯示時用 t() 翻譯）, 較新的一端距今幾天, 較舊的一端距今幾天]（Infinity = 不限多舊） */
const PRESETS = [
  ['一週內', 0, 7], ['一個月內', 0, 30], ['半年內', 0, 180],
  ['超過一年沒動', 365, Infinity], ['超過三年沒動', 1095, Infinity],
];
/** 刻度：[距今幾天, 文字（中文原文）]；放不下時（和右邊的刻度太近）略過 */
const TICKS = [[0, '今天'], [1, '1 天'], [3, '3 天'], [7, '1 週'], [14, '2 週'], [30, '1 個月'], [90, '3 個月'],
  [180, '半年'], [365, '1 年'], [730, '2 年'], [1095, '3 年'], [1825, '5 年'], [3650, '10 年'], [7300, '20 年']];
/** 地形區的高度（px）；下方刻度文字的高度跟著「Aa」的文字大小放大 */
const PH = 66;
/** 下方刻度文字的高度（px），跟著「Aa」的文字大小放大 */
const LH = () => Math.round(16 * (state.fontScale || 1));

let W = 600;          // 時間軸的寬度（px）
let maxAge = 1;       // 時間軸左端距今幾天（焦點底下最舊的檔案，再多留一點邊）
let files = [];       // 焦點底下有修改時間的檔案：{ a: 距今幾天, t: 修改時間, s: 位元組 }
let bins = [];        // 地形的每一格：{ x0, x1, c: 檔案數, s: 位元組 }
let folded = false;   // 收成一條細線（只剩上方那一列）
let dragging = false; // 正在拖拉框選
let rafPending = false, pendingSel = null; // 拖拉時每個畫面只更新一次

// 時間軸的 SVG 圖層（由下往上疊）：遠處的山脊、光束、地形、被照亮的地形、滑鼠所在那一格、浮標、刻度、拖拉框選
const svg = d3.select('#tsvg');
const back = svg.append('path').attr('class', 'tback');    // 遠處的山脊
const beam = svg.append('rect').attr('class', 'tbeam');    // 框選範圍：從上方照下來的光
const front = svg.append('path').attr('class', 'tfront');  // 地形
const clip = svg.append('clipPath').attr('id', 'tclip').append('rect');
const lit = svg.append('path').attr('class', 'tlit').attr('clip-path', 'url(#tclip)'); // 被光照到的地形
const hoverBar = svg.append('rect').attr('class', 'thover');
const buoys = svg.append('g').attr('class', 'tbuoys');     // 框選範圍兩端的浮標
const ticks = svg.append('g').attr('class', 'tticks');
const gBrush = svg.append('g').attr('class', 'tbrush');   // d3.brushX：拖拉框選（最上層，接收滑鼠）
/** 拖拉框選（d3.brushX）：範圍先用預設寬度，drawPlot 會依實際寬度更新 */
const brush = d3.brushX().extent([[0, 0], [W, PH]]).on('start brush end', onBrush);
gBrush.call(brush); // 先裝上去：時間模式在載入資料前就打開時，drawSelection 也能呼叫 brush.move
/** 滑鼠移到地形上時的提示框 */
const tip = $('#tTip');

// ───────── 座標換算 ─────────

/** 修改時間 → 距今幾天 */
const ageOf = t => Math.max(0, (state.now - t) / DAY);
/** 距今幾天 → x 座標（右邊是今天）。近期放大用 log(1 + 天數)，等比例用天數 */
function X(a) {
  a = Math.max(0, Math.min(maxAge, a));
  return state.timeScale === 'lin' ? W * (1 - a / maxAge) : W * (1 - Math.log1p(a) / Math.log1p(maxAge));
}
/** x 座標 → 距今幾天（X 的反函數） */
function AGE(x) {
  const r = 1 - Math.max(0, Math.min(W, x)) / W;
  return state.timeScale === 'lin' ? r * maxAge : Math.expm1(r * Math.log1p(maxAge));
}

/** 時間範圍的文字：「2023/03/02 ～ 2023/09/18」（不限多舊是「最早」，一直到現在是「今天」） */
function rangeText(r) {
  return t('{a} ～ {b}', { a: r[0] > 0 ? fmtDate(r[0]) : t('最早'), b: r[1] === Infinity ? t('今天') : fmtDate(r[1]) });
}

/** 目前框選範圍的名稱（快速選項的名稱或日期範圍；左下統計的篩選那一行用） */
export function timeLabel() {
  return state.timeRange ? state.timePreset || rangeText(state.timeRange) : '';
}

// ───────── 資料與繪製 ─────────

/** 收集焦點底下有修改時間的檔案（整個子樹，不只畫面上看得到的），並決定時間軸左端 */
function collect() {
  files = [];
  let oldest = 1;
  if (state.focus) {
    state.focus.each(n => {
      if (n.children || n.data.k !== KIND.FILE || !n.data.t) return;
      const a = ageOf(n.data.t);
      files.push({ a, t: n.data.t, s: n.data.s });
      if (a > oldest) oldest = a;
    });
  }
  maxAge = Math.max(1, oldest * 1.03);
}

/** 依目前的尺度把檔案分到每一格（格子在螢幕上等寬，大約 10 px 一格） */
function computeBins() {
  const n = Math.max(16, Math.min(140, Math.round(W / 10)));
  const bw = W / n;
  bins = Array.from({ length: n }, (_, i) => ({ x0: i * bw, x1: (i + 1) * bw, c: 0, s: 0 }));
  for (const f of files) {
    const b = bins[Math.min(n - 1, Math.max(0, Math.floor(X(f.a) / bw)))];
    b.c++;
    b.s += f.s;
  }
}

/** 把每一格的數量依權重 w（w[0] 是自己、w[1] 是左右各一格…）分給鄰居 */
function smooth(vals, w) {
  return vals.map((_, i) => {
    let s = 0;
    for (let d = -(w.length - 1); d < w.length; d++) {
      const v = vals[i + d];
      if (v) s += v * w[Math.abs(d)];
    }
    return s;
  });
}

/** 畫地形、刻度與框選範圍 */
function drawPlot() {
  W = Math.max(120, $('#tsvg').getBoundingClientRect().width || W);
  svg.attr('viewBox', `0 0 ${W} ${PH + LH()}`).style('height', (PH + LH()) + 'px');
  computeBins();
  // 地形的高度用「抹平」過的數量（每一格分一些給左右鄰居），檔案少時才不會變成一根根尖刺；
  // 滑鼠提示仍然用每一格實際的數量
  const front2 = smooth(bins.map(b => b.c), [1, 0.75, 0.45, 0.2]);
  const ridge2 = smooth(bins.map(b => b.c), [1, 0.9, 0.75, 0.6, 0.45, 0.3, 0.15]);
  const maxF = d3.max(front2) || 1, maxR = d3.max(ridge2) || 1;
  const yOf = (v, m) => PH - 3 - Math.sqrt(v / m) * (PH - 16);
  const area = d3.area().x(d => d[0]).y0(PH).y1(d => d[1]).curve(d3.curveMonotoneX);
  const line = (vals, m, lift) => {
    const pts = vals.map((v, i) => [(bins[i].x0 + bins[i].x1) / 2, Math.max(4, yOf(v, m) - lift)]);
    pts.unshift([0, PH - 3 - lift]);
    pts.push([W, PH - 3 - lift]);
    return pts;
  };
  const pts = line(front2, maxF, 0);
  front.attr('d', area(pts));
  lit.attr('d', area(pts));
  back.attr('d', area(line(ridge2, maxR, 7))); // 遠處的山脊：抹得更平、往上抬一點
  drawTicks();
  brush.extent([[0, 0], [W, PH]]);
  gBrush.call(brush);
  drawSelection();
}

/** 下方的刻度：從右邊（今天）往左放，和上一個太近就略過；左端寫最舊的年月 */
function drawTicks() {
  ticks.selectAll('*').remove();
  let last = Infinity;
  const add = (x, text, anchor) => {
    ticks.append('line').attr('x1', x).attr('x2', x).attr('y1', PH).attr('y2', PH + 4);
    ticks.append('text').attr('x', x).attr('y', PH + LH() - 3).attr('text-anchor', anchor).text(text);
  };
  for (const [a, label] of TICKS) {
    if (a > maxAge) break;
    const x = X(a);
    if (last - x < 46) continue;
    add(x, t(label), a === 0 ? 'end' : 'middle');
    last = x;
  }
  if (last > 80) add(0, fmtDate(state.now - maxAge * DAY, true), 'start');
}

/** 框選範圍 → x 座標 [左, 右]（沒有框選時是 null） */
function selX() {
  const r = state.timeRange;
  if (!r) return null;
  const x0 = r[0] <= 0 ? 0 : X(ageOf(r[0]));
  const x1 = r[1] >= state.now ? W : X(ageOf(r[1]));
  return [Math.min(x0, x1), Math.max(x0, x1)];
}

/** 畫框選範圍（光束、被照亮的地形、浮標）；moveBrush = 讓 d3.brush 的框也移過去（拖拉中不用） */
function drawSelection(moveBrush = true) {
  const s = selX();
  if (!s || s[1] - s[0] < 1) {
    beam.attr('width', 0);
    clip.attr('width', 0);
    buoys.selectAll('*').remove();
    if (moveBrush) gBrush.call(brush.move, null);
  } else {
    beam.attr('x', s[0]).attr('y', 0).attr('width', s[1] - s[0]).attr('height', PH);
    clip.attr('x', s[0]).attr('y', 0).attr('width', s[1] - s[0]).attr('height', PH);
    buoys.selectAll('g').data(s).join(en => { const g = en.append('g'); g.append('line'); g.append('circle'); return g; })
      .each(function (x) {
        const g = d3.select(this);
        g.select('line').attr('x1', x).attr('x2', x).attr('y1', 6).attr('y2', PH);
        g.select('circle').attr('cx', x).attr('cy', 6).attr('r', 4.5);
      });
    if (moveBrush) gBrush.call(brush.move, s);
  }
  updateBar();
}

/** 上方那一列：快速選項的文字、這段時間的檔案數、水溫說明、尺度、發光天數 */
function updateBar() {
  const r = state.timeRange;
  $('#tPreset').textContent = (r ? (state.timePreset ? t(state.timePreset) : rangeText(r)) : t('全部時間')) + ' ▾';
  if (r) {
    let c = 0, s = 0;
    for (const f of files) if (f.t >= r[0] && f.t <= r[1]) { c++; s += f.s; }
    $('#tSum').textContent = t('這段時間 {n} 個檔案 · {size}', { n: nf.format(c), size: fmtSize(s) });
  } else {
    $('#tSum').textContent = t('在地形上拖拉，框選一段時間');
  }
  $('#tKey').innerHTML = `<span class="tkl">${t('水溫')}</span>` +
    tempLabels().map((l, i) => `<span class="tki"><i class="tk${3 - i}"></i>${esc(l)}</span>`).join('');
  $('#tScale').textContent = (state.timeScale === 'lin' ? t('等比例') : t('近期放大')) + ' ⇄';
  $('#tGlow').value = String(state.glowDays);
}

// ───────── 框選與滑鼠提示 ─────────

/** d3.brush 的事件：使用者拖拉時換算成時間範圍（拖到最左邊 = 不限多舊，拖到最右邊 = 一直到現在） */
function onBrush(ev) {
  if (!ev.sourceEvent) return; // 程式呼叫 brush.move 時不處理
  hideTip();
  if (ev.type === 'start') dragging = true;
  if (ev.type === 'end') dragging = false;
  const s = ev.selection;
  if (!s || s[1] - s[0] < 2) {
    if (ev.type === 'end') { pendingSel = null; setTimeRange(null); drawSelection(false); }
    return;
  }
  const older = s[0] <= 1 ? 0 : Math.floor(state.now - AGE(s[0]) * DAY);
  const newer = s[1] >= W - 1 ? Infinity : Math.ceil(state.now - AGE(s[1]) * DAY);
  pendingSel = [older, newer];
  // 拖拉時的滑鼠事件很密集：每個畫面只重新篩選一次
  if (!rafPending) {
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      if (pendingSel) setTimeRange(pendingSel, null);
      drawSelection(false);
    });
  }
}

/** 滑鼠在地形上：顯示那一格的時期、檔案數與大小 */
function showTip(x) {
  const b = bins.find(b => x >= b.x0 && x < b.x1) || bins[bins.length - 1];
  if (!b) return;
  const older = state.now - AGE(b.x0) * DAY, newer = state.now - AGE(b.x1) * DAY;
  const month = (newer - older) / DAY > 45; // 一格超過一個半月時只寫到月份
  const a = fmtDate(older, month), z = b.x1 >= W - 0.5 ? t('今天') : fmtDate(newer, month);
  const when = a === z ? a : t('{a} ～ {b}', { a, b: z });
  tip.textContent = b.c ? t('{when} · {n} 個檔案 · {size}', { when, n: nf.format(b.c), size: fmtSize(b.s) }) : t('{when} · 沒有檔案', { when });
  tip.classList.add('show');
  const tw = tip.offsetWidth, cx = (b.x0 + b.x1) / 2;
  tip.style.left = Math.max(0, Math.min(W - tw, cx - tw / 2)) + 'px';
  hoverBar.attr('x', b.x0).attr('y', 0).attr('width', b.x1 - b.x0).attr('height', PH).classed('show', true);
}

/** 藏起地形上的提示框與那一格的反白 */
function hideTip() {
  tip.classList.remove('show');
  hoverBar.classed('show', false);
}

// ───────── 快速選項選單 ─────────

/** 套用快速選項（null = 全部時間，取消框選） */
function applyPreset(p) {
  if (!p) { setTimeRange(null); return; }
  const [name, near, far] = p;
  const older = far === Infinity ? 0 : Math.floor(state.now - far * DAY);
  const newer = near === 0 ? Infinity : Math.ceil(state.now - near * DAY);
  setTimeRange([older, newer], name);
}

/** 快速選項選單是否開著（main.js 的 Esc 處理用） */
export function isTimeMenuOpen() { return $('#tMenu').classList.contains('show'); }
/** 關閉快速選項選單 */
export function closeTimeMenu() { $('#tMenu').classList.remove('show'); }

/** 在「快速選項」按鈕的上方列出選項（時間軸在畫面最下面，選單往上開） */
function openTimeMenu() {
  const m = $('#tMenu');
  m.textContent = '';
  for (const p of [...PRESETS, null]) {
    const b = document.createElement('button');
    b.textContent = p ? t(p[0]) : t('全部時間');
    const cur = p ? state.timePreset === p[0] : !state.timeRange;
    if (cur) b.className = 'on';
    b.onclick = () => { closeTimeMenu(); applyPreset(p); };
    m.appendChild(b);
  }
  const r = $('#tPreset').getBoundingClientRect();
  m.classList.add('show');
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px';
  m.style.top = Math.max(8, r.top - m.offsetHeight - 6) + 'px';
}

// ───────── 開關與設定 ─────────

/** 時間模式開或關（save = 使用者按的，要記在設定檔）。關掉時一併取消框選 */
function setTimeMode(on, save) {
  state.timeOn = on;
  if (!on) state.timeRange = state.timePreset = null;
  $('#tdock').hidden = !on;
  if (save) api('display', { timeMode: on }).catch(() => { });
  refreshFilter();  // 水溫、時間範圍是否生效、圖例上的開關
  refreshOverlay(); // 發光
  if (on) requestAnimationFrame(updateTimeline); // 等時間軸顯示出來、量得到寬度再畫
}

/** 圖例上的「時間」開關 */
export function toggleTimeMode() { setTimeMode(!state.timeOn, true); }

/** 套用設定檔裡記住的時間模式、尺度與發光天數（setup.js 在取得 /api/init 後呼叫） */
export function applyTimeSettings(s) {
  state.timeScale = s.timeScale === 'lin' ? 'lin' : 'log';
  state.glowDays = [3, 7, 14, 30].includes(s.glowDays) ? s.glowDays : 7;
  setTimeMode(!!s.timeMode, false);
}

/** 焦點或掃描結果改變時：重新收集檔案、重畫時間軸（chrome.js 的 updateChrome 呼叫） */
export function updateTimeline() {
  if (!state.timeOn || !state.focus) return;
  collect();
  if (folded) updateBar(); else drawPlot();
}

/** 綁定時間軸上的按鈕、滑鼠提示、寬度改變時重畫 */
export function initTimeline() {
  svg.on('mousemove', ev => { if (!dragging) showTip(d3.pointer(ev)[0]); });
  svg.on('mouseleave', hideTip);
  $('#tPreset').onclick = e => { e.stopPropagation(); isTimeMenuOpen() ? closeTimeMenu() : openTimeMenu(); };
  addEventListener('mousedown', e => {
    if (isTimeMenuOpen() && !e.target.closest('#tMenu, #tPreset')) closeTimeMenu();
  });
  $('#tScale').onclick = () => {
    state.timeScale = state.timeScale === 'lin' ? 'log' : 'lin';
    api('display', { timeScale: state.timeScale }).catch(() => { });
    drawPlot();
  };
  $('#tGlow').onchange = e => {
    state.glowDays = +e.target.value;
    api('display', { glowDays: state.glowDays }).catch(() => { });
    refreshOverlay();
  };
  $('#tFold').onclick = () => {
    folded = !folded;
    $('#tdock').classList.toggle('fold', folded);
    $('#tFold').textContent = folded ? '⌃' : '⌄';
    $('#tFold').title = folded ? t('展開時間軸') : t('收起時間軸');
    $('#tFold').setAttribute('aria-label', $('#tFold').title);
    $('#tFold').setAttribute('aria-expanded', String(!folded));
    if (!folded) requestAnimationFrame(updateTimeline);
  };
  addEventListener('textsizechange', updateTimeline); // 「Aa」改了文字大小：刻度文字的高度跟著變
  // 切換語言：上方那一列、刻度與收起按鈕的提示跟著換（時間軸本身由 chrome.js 的 updateChrome 重畫）
  addEventListener('langchange', () => {
    $('#tFold').title = folded ? t('展開時間軸') : t('收起時間軸');
    $('#tFold').setAttribute('aria-label', $('#tFold').title);
    if (state.timeOn && !state.focus) updateBar();
  });
  // 時間軸的寬度改變（視窗大小）：重畫
  let w0 = 0;
  new ResizeObserver(() => {
    const w = $('#tsvg').getBoundingClientRect().width;
    if (state.timeOn && !folded && w && Math.abs(w - w0) > 0.5) { w0 = w; updateTimeline(); }
  }).observe($('#tsvg'));
  // 篩選改變（例如 Esc 取消、圖例篩選）：框選範圍與上方那一列跟著更新（自己拖拉的期間不用）
  onFilterChange(selChanged => {
    if (!selChanged || !state.timeOn) return;
    if (!dragging && !folded && state.focus) drawSelection(); else updateBar();
  });
}
