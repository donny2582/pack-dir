// 版本視窗：點右上角的「author · 版本號」開啟。列出 GitHub 上的版本，可以更新或退回舊版。
// 只有按下「檢查 GitHub 上的版本」時才會連網路（由後端 src/update.rs 連到 GitHub）。
import { state } from './state.js';
import { $, api, esc, fmtSize } from './util.js';
import { markDead } from './lifecycle.js';
import { askConfirm } from './dialog.js';
import { t } from './i18n.js';

let busy = false;      // 正在檢查或安裝（期間不能關閉視窗，也不能再按其他按鈕）
let installed = null;  // 已經安裝好、等著重新啟動的版本標籤

/** 版本視窗是否開著（main.js 的鍵盤處理用） */
export function isVersionOpen() { return $('#verDlg').classList.contains('show'); }

/** 關閉版本視窗（安裝中不能關） */
export function closeVersion() { if (!busy) $('#verDlg').classList.remove('show'); }

/** 打開版本視窗；不會自動連網路，要按「檢查」 */
function openVersion() {
  const init = state.init || {};
  $('#vCurrent').textContent = init.version ? t('目前使用 v{v}', { v: init.version }) : '';
  if (init.releasesPage) $('#vPage').href = init.releasesPage;
  if (!$('#vList').children.length) {
    $('#vList').innerHTML = '<li class="empty">' + t('按下「檢查 GitHub 上的版本」，就會列出所有可以更新或退回的版本。') + '</li>';
  }
  $('#verDlg').classList.add('show');
  (installed ? $('#vRestart') : $('#vCheck')).focus();
}

/** 視窗下方的訊息；kind = 'err' 紅字、'ok' 綠字、'busy' 前面加上小轉圈（處理中） */
function setMsg(text, kind) {
  const m = $('#vMsg');
  m.textContent = text || '';
  m.className = 'vmsg' + (kind && kind !== 'busy' ? ' ' + kind : '');
  if (kind === 'busy') {
    const s = document.createElement('span');
    s.className = 'mini';
    m.prepend(s);
  }
}

/** 檢查或安裝期間停用按鈕（「目前使用」「無法安裝」這類本來就停用的按鈕不動） */
function setBusy(on) {
  busy = on;
  $('#vCheck').disabled = on;
  $('#vClose').disabled = on;
  $('#vRestart').disabled = on;
  document.querySelectorAll('#vList button').forEach(b => { if (!b.dataset.fixed) b.disabled = on || !!installed; });
}

/** 向後端要 GitHub 上的版本清單 */
async function check() {
  setMsg(t('正在連線到 GitHub…'), 'busy');
  setBusy(true);
  let r;
  try { r = await api('releases', {}); }
  catch (e) { setBusy(false); setMsg(e.message, 'err'); return; }
  setBusy(false);
  if (r.releasesPage) $('#vPage').href = r.releasesPage;
  render(r);
  setMsg(r.releases.length ? '' : t('GitHub 上還沒有發佈任何版本。'));
}

/** 發佈說明的第一行文字（去掉 Markdown 的標題、粗體等符號），當作摘要 */
function firstLine(md) {
  for (const line of String(md || '').split(/\r?\n/)) {
    const t = line.replace(/[#*`>_\[\]]/g, '').trim();
    if (t) return t;
  }
  return '';
}

/** 只接受 GitHub 的網址（避免把奇怪的網址放進連結） */
const isGitHub = url => /^https:\/\/github\.com\//.test(url || '');

/** 列出每個版本：標籤、日期、標記、摘要、「在 GitHub 查看」，以及更新／退版按鈕 */
function render(r) {
  const ul = $('#vList');
  ul.textContent = '';
  r.releases.forEach((rel, i) => {
    const li = document.createElement('li');
    if (rel.cmp === 0) li.className = 'cur';
    const badges = [];
    if (i === 0) badges.push(`<span class="badge ok">${t('最新')}</span>`);
    if (rel.cmp === 0) badges.push(`<span class="badge py">${t('目前使用')}</span>`);
    if (rel.pre) badges.push(`<span class="badge fz">${t('預覽版')}</span>`);
    const summary = firstLine(rel.notes);
    li.innerHTML =
      `<div class="vmain"><div><span class="vtag">${esc(rel.tag)}</span><span class="vdate">${esc(rel.date)}</span> ${badges.join(' ')}</div>` +
      (summary ? `<div class="vtxt" title="${esc(summary)}">${esc(summary)}</div>` : '') + '</div>';
    // 在 GitHub 上看這一版的說明與檔案（在新分頁開啟）
    if (isGitHub(rel.page)) {
      const a = document.createElement('a');
      a.textContent = t('在 GitHub 查看');
      a.href = rel.page;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      li.appendChild(a);
    }
    // 更新／退版按鈕
    const btn = document.createElement('button');
    if (rel.cmp === 0) {
      btn.textContent = t('目前使用');
      btn.disabled = true;
      btn.dataset.fixed = '1';
    } else if (!rel.installable) {
      btn.textContent = t('無法安裝');
      btn.title = t('這個版本沒有附 exe，或 GitHub 沒有提供 SHA-256，無法安全地安裝');
      btn.disabled = true;
      btn.dataset.fixed = '1';
    } else {
      btn.textContent = rel.cmp > 0 ? t('更新到這版') : t('退回這版');
      if (rel.cmp > 0) btn.className = 'primary';
      btn.disabled = !!installed;
      btn.onclick = () => install(rel, r);
    }
    li.appendChild(btn);
    ul.appendChild(li);
  });
}

/** 確認後下載並安裝選定的版本（更新或退版） */
async function install(rel, r) {
  const up = rel.cmp > 0; // 更新（新版）或退回（舊版）
  const tag = rel.tag;
  const size = rel.size ? t('（{size}）', { size: fmtSize(rel.size) }) : '';
  const yes = await askConfirm({
    title: up ? t('要更新到 {tag} 嗎？', { tag }) : t('要退回到 {tag} 嗎？', { tag }),
    message: t('會從 GitHub 下載 {tag} 的 circle_viz.exe{size}，驗證 SHA-256 後取代：\n{exe}\n\n完成後按「立即重新啟動」就會使用 {tag}。', { tag, size, exe: r.exe }),
    ok: up ? t('更新') : t('退回'),
  });
  if (!yes) return;
  setMsg(t('正在下載並驗證 {tag}…', { tag }), 'busy');
  setBusy(true);
  try { await api('update', { tag: rel.tag }); }
  catch (e) { setBusy(false); setMsg(e.message, 'err'); return; }
  installed = rel.tag;
  setBusy(false);
  setMsg(up
    ? t('已更新為 {tag}（SHA-256 驗證通過）。\n按「立即重新啟動」改用 {tag}；或之後關掉這個分頁，下次開啟時就會是 {tag}。', { tag })
    : t('已退回為 {tag}（SHA-256 驗證通過）。\n按「立即重新啟動」改用 {tag}；或之後關掉這個分頁，下次開啟時就會是 {tag}。', { tag }), 'ok');
  $('#vCheck').style.display = 'none';
  $('#vRestart').style.display = '';
  $('#vRestart').focus();
}

/** 以新安裝的版本重新啟動：後端開好新的程式後自己結束，新的分頁會自動開啟 */
async function restart() {
  setBusy(true);
  try { await api('restart', {}); }
  catch (e) { setBusy(false); setMsg(e.message, 'err'); return; }
  busy = false;
  closeVersion();
  markDead(t('正在以 {tag} 重新啟動：新的分頁會自動開啟，這個分頁可以關閉了。', { tag: installed }), true);
}

/** 綁定右上角的版本號與視窗裡的按鈕 */
export function initVersion() {
  $('#about').onclick = openVersion;
  $('#vClose').onclick = closeVersion;
  $('#vCheck').onclick = check;
  $('#vRestart').onclick = restart;
  // 按視窗外面的暗色區域也可以關閉
  $('#verDlg').addEventListener('mousedown', e => { if (e.target.id === 'verDlg') closeVersion(); });
}
