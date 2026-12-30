// 程式生命週期：定期送心跳；關閉分頁時用 sendBeacon 通知後端；後端已結束時顯示提示。
import { state, TOKEN, QS } from './state.js';
import { $ } from './util.js';
import { t } from './i18n.js';

let hbFail = 0;       // 心跳連續失敗的次數
let byeSent = false;  // 已經送過關閉通知（beforeunload 與 pagehide 可能都會觸發，只送一次）

/** 顯示「程式已經結束」的橫幅；info 為 true 時用一般訊息的顏色（例如換成新版本，不是錯誤） */
export function markDead(msg, info) {
  if (state.dead) return;
  state.dead = true;
  const b = $('#dead');
  b.textContent = msg || t('程式已經結束（可能已閒置逾時，或已被關閉）。如需繼續使用，請重新執行 circle_viz.exe。');
  b.classList.toggle('info', !!info);
  b.classList.add('show');
}

/** 告訴後端「這個分頁還開著」；連續失敗兩次就當成後端已經結束 */
function heartbeat() {
  if (state.dead || !TOKEN) return;
  fetch('/api/heartbeat?' + QS, { method: 'POST', cache: 'no-store' })
    .then(r => { if (!r.ok) throw new Error(); hbFail = 0; })
    .catch(() => { if (++hbFail >= 2) markDead(); });
}

/** 分頁關閉時通知後端。sendBeacon 在頁面卸載時也能送出（一般的 fetch 可能被瀏覽器取消） */
function bye() {
  if (byeSent || state.dead || !TOKEN) return;
  byeSent = true;
  try { navigator.sendBeacon('/api/shutdown?' + QS); } catch (_) { }
}

/** 開始定期心跳，並監聽分頁關閉、從返回快取恢復、切回分頁等事件 */
export function startLifecycle() {
  addEventListener('beforeunload', bye);
  addEventListener('pagehide', bye);
  // 按「上一頁」又回來（從 bfcache 恢復）：分頁其實還在，重新開始心跳
  addEventListener('pageshow', e => { if (e.persisted) { byeSent = false; heartbeat(); } });
  // 背景分頁的計時器會被瀏覽器放慢，切回來時立刻補一次心跳
  document.addEventListener('visibilitychange', () => { if (!document.hidden) heartbeat(); });
  setInterval(heartbeat, 5000);
  heartbeat();
}
