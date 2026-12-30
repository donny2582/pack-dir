//! 程式狀態：設定、掃描工作，以及開著的分頁（用來決定何時自動結束）。

use crate::cli::Initial;
use crate::config::{
    CLOSE_GRACE, DISPLAY_LIMIT, HARD_LIMIT, MAX_DEPTH, STARTUP_TIMEOUT, STARTUP_TIMEOUT_MANUAL, TAB_TIMEOUT,
    UPDATE_REPO,
};
use crate::scan::{self, Progress, ScanError, ScanOutput, ScanParams};
use crate::settings::Settings;
use crate::util::{lock, make_token, spawn};
use crate::{shell, win};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// 整個程式共用的狀態。以 `Arc<App>` 傳給每個處理請求的執行緒，內部可變的部分都用 Mutex 保護。
pub struct App {
    /// 每次啟動隨機產生的存取權杖；所有 /api/* 都必須帶上
    pub token: String,
    /// 伺服器的埠號（用來檢查 Host 標頭）
    pub port: u16,
    /// 啟動參數整理後的結果（設定畫面預填的路徑、錯誤訊息）
    pub initial: Initial,
    /// 以 --no-browser 啟動（更新後重新啟動時沿用）
    pub no_browser: bool,
    /// 要求立刻結束（更新後重新啟動時，新版已經開好）
    exit_now: AtomicBool,
    /// 讀寫設定檔時的鎖（同一個程式內的多個請求不會同時寫檔）
    settings_lock: Mutex<()>,
    /// 程式啟動的時間（判斷「啟動後都沒有頁面連進來」）
    started: Instant,
    /// 掃描工作的狀態與結果
    scan: Mutex<ScanSlot>,
    /// 開著的分頁（決定何時自動結束）
    life: Mutex<Life>,
}

/// 追蹤開著的分頁：tab ID → 最後一次心跳的時間。
struct Life {
    tabs: HashMap<String, Instant>,
    /// 是否曾經有分頁連進來
    ever: bool,
    /// 最後一個分頁關閉的時間
    empty_since: Option<Instant>,
    /// 啟動後等待第一個分頁連進來的時間（瀏覽器沒開成功時會拉長）
    startup_timeout: Duration,
}

/// 最近一次掃描的狀態（前端輪詢 /api/progress 時看到的 status）。
#[derive(Clone)]
enum ScanStatus {
    /// 還沒開始過任何掃描
    Idle,
    /// 掃描中
    Running,
    /// 完成，結果在 ScanSlot.output
    Done,
    /// 被使用者取消
    Cancelled,
    /// 失敗（例如資料夾讀不到），附上錯誤訊息
    Failed(String),
}

/// 掃描工作的狀態與結果（放在 `App.scan` 的 Mutex 裡）。
struct ScanSlot {
    /// 每次開始掃描就加 1；舊的掃描執行緒完成時發現號碼不符，就不寫入結果
    seq: u64,
    status: ScanStatus,
    /// 目前這次掃描的進度與取消旗標（背景執行緒與 API 共用）
    progress: Arc<Progress>,
    /// 最近一次成功的結果；新的掃描進行中仍保留，取消時可以回到原本的圖
    output: Option<Arc<ScanOutput>>,
}

impl App {
    /// 建立程式狀態，並產生這次啟動專用的隨機 token。
    pub fn new(port: u16, initial: Initial, no_browser: bool) -> Self {
        App {
            token: make_token(),
            port,
            initial,
            no_browser,
            exit_now: AtomicBool::new(false),
            settings_lock: Mutex::new(()),
            started: Instant::now(),
            scan: Mutex::new(ScanSlot {
                seq: 0,
                status: ScanStatus::Idle,
                progress: Arc::new(Progress::default()),
                output: None,
            }),
            life: Mutex::new(Life {
                tabs: HashMap::new(),
                ever: false,
                empty_since: None,
                startup_timeout: STARTUP_TIMEOUT,
            }),
        }
    }

    /// 自動開啟的網址（含存取 token）
    pub fn url(&self) -> String {
        format!("http://127.0.0.1:{}/?t={}", self.port, self.token)
    }

    // ───────── 分頁生命週期 ─────────

    /// 分頁每 5 秒送來的心跳：記下這個分頁「還開著」。
    pub fn heartbeat(&self, tab: &str) {
        let mut l = lock(&self.life);
        // 最多記 64 個分頁，避免被大量假的分頁 ID 塞爆記憶體
        if l.tabs.len() < 64 || l.tabs.contains_key(tab) {
            l.tabs.insert(tab.to_string(), Instant::now());
        }
        l.ever = true;
        l.empty_since = None;
    }

    /// 分頁關閉時（sendBeacon /api/shutdown）呼叫；最後一個分頁關掉就開始倒數結束。
    pub fn bye(&self, tab: &str) {
        let mut l = lock(&self.life);
        l.tabs.remove(tab);
        if l.tabs.is_empty() {
            l.empty_since = Some(Instant::now());
        }
    }

    /// 瀏覽器沒有自動開成功、要等使用者手動開網址時呼叫。
    pub fn extend_startup_timeout(&self) {
        lock(&self.life).startup_timeout = STARTUP_TIMEOUT_MANUAL;
    }

    /// 要求程式在下一輪檢查時結束（更新後重新啟動用）。
    pub fn request_exit(&self) {
        self.exit_now.store(true, Ordering::Relaxed);
    }

    /// 伺服器迴圈每 400 ms 問一次：是否該結束程式。
    pub fn should_exit(&self) -> bool {
        if self.exit_now.load(Ordering::Relaxed) {
            return true;
        }
        let now = Instant::now();
        let mut l = lock(&self.life);
        // 太久沒心跳的分頁視為已關閉（瀏覽器當掉、電腦睡眠等，沒送出 shutdown 的情況）
        l.tabs.retain(|_, t| now.duration_since(*t) < TAB_TIMEOUT);
        if !l.tabs.is_empty() {
            l.empty_since = None;
            return false;
        }
        // 從來沒有分頁連進來：等到啟動逾時
        if !l.ever {
            return now.duration_since(self.started) > l.startup_timeout;
        }
        // 曾經有分頁、現在一個都沒有：再等一下，讓按 F5 重新整理的分頁有時間連回來
        let since = *l.empty_since.get_or_insert(now);
        now.duration_since(since) >= CLOSE_GRACE
    }

    // ───────── 設定 ─────────

    /// 讀取設定檔裡最新的設定。
    pub fn settings(&self) -> Settings {
        let _guard = lock(&self.settings_lock);
        Settings::load()
    }

    /// 讀取設定檔裡最新的設定、套用修改、存回，並回傳修改後的設定。
    /// 每次都從檔案重新讀取，同時開著好幾個視窗時才不會用舊資料互相覆蓋。
    pub fn update_settings(&self, change: impl FnOnce(&mut Settings)) -> Settings {
        let _guard = lock(&self.settings_lock);
        let mut s = Settings::load();
        change(&mut s);
        s.save();
        s
    }

    // ───────── 掃描 ─────────

    /// 在背景執行緒開始掃描（會取消前一次還沒完成的掃描）。
    pub fn start_scan(self: &Arc<Self>, params: ScanParams) {
        let progress = Arc::new(Progress::default());
        // 取消前一次掃描、換上新的進度物件，並取得這次的序號
        let seq = {
            let mut slot = lock(&self.scan);
            slot.progress.cancel.store(true, Ordering::Relaxed);
            slot.seq += 1;
            slot.status = ScanStatus::Running;
            slot.progress = Arc::clone(&progress);
            slot.seq
        };
        let app = Arc::clone(self);
        spawn(move || {
            let started = Instant::now();
            // 掃描 + 合併 + 產生 JSON；萬一 panic 也只當成「掃描失敗」，不讓整個程式倒下
            let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                scan::scan_tree(&params, &progress).map(|tree| scan::build_output(seq, &params.root, tree, started))
            }));
            let mut slot = lock(&app.scan);
            if slot.seq != seq {
                return; // 已經有更新的掃描
            }
            let status = match outcome {
                Ok(Ok(out)) => {
                    slot.output = Some(Arc::new(out));
                    ScanStatus::Done
                }
                Ok(Err(ScanError::Cancelled)) => ScanStatus::Cancelled,
                Ok(Err(ScanError::Failed(msg))) => ScanStatus::Failed(msg),
                Err(_) => ScanStatus::Failed(crate::i18n::tr("掃描時發生未預期的錯誤。", "An unexpected error occurred while scanning.").into()),
            };
            slot.status = status;
        });
    }

    /// 要求目前的掃描停止（掃描迴圈每處理一個項目就檢查一次旗標）。
    pub fn cancel_scan(&self) {
        lock(&self.scan).progress.cancel.store(true, Ordering::Relaxed);
    }

    /// 最近一次成功的掃描結果（`Arc` 複製很便宜，拿到後就不必再持有鎖）。
    pub fn output(&self) -> Option<Arc<ScanOutput>> {
        lock(&self.scan).output.clone()
    }

    // ───────── 給前端的狀態 ─────────

    /// /api/init：頁面載入時需要的一切（預填路徑、設定、最近使用、捷徑、磁碟機、上限、目前狀態）。
    pub fn init_json(&self) -> Value {
        let s = self.settings();
        let status = status_name(&lock(&self.scan).status).0;
        json!({
            "path": self.initial.path_text,
            "error": self.initial.error,
            "lang": s.effective_lang(),
            "settings": {
                "depth": s.depth, "excludes": s.excludes, "hidden": s.hidden, "theme": s.theme, "textSize": s.text_size,
                "timeMode": s.time_mode, "timeScale": s.time_scale, "glowDays": s.glow_days,
            },
            "recent": s.recent,
            "shortcuts": shell::shortcuts(),
            "drives": win::logical_drives(),
            "displayLimit": DISPLAY_LIMIT,
            "hardLimit": HARD_LIMIT,
            "maxDepth": MAX_DEPTH,
            "status": status,
            // 版本號與作者來自 Cargo.toml（編譯時由 cargo 提供），顯示在畫面右上角
            "version": env!("CARGO_PKG_VERSION"),
            "author": env!("CARGO_PKG_AUTHORS"),
            // 版本視窗裡「在 GitHub 上查看所有版本」的連結（不必連網路就能顯示）
            "releasesPage": format!("https://github.com/{UPDATE_REPO}/releases"),
        })
    }

    /// /api/progress：掃描狀態、已掃描的項目數與目前路徑（進度畫面每 250 ms 輪詢一次）。
    pub fn progress_json(&self) -> Value {
        let slot = lock(&self.scan);
        let (status, error) = status_name(&slot.status);
        let current = lock(&slot.progress.current).clone();
        json!({
            "seq": slot.seq,
            "status": status,
            "error": error,
            "count": slot.progress.count.load(Ordering::Relaxed),
            "current": current,
        })
    }
}

/// 掃描狀態 → (給前端的名稱, 錯誤訊息)。
fn status_name(s: &ScanStatus) -> (&'static str, Option<String>) {
    match s {
        ScanStatus::Idle => ("idle", None),
        ScanStatus::Running => ("running", None),
        ScanStatus::Done => ("done", None),
        ScanStatus::Cancelled => ("cancelled", None),
        ScanStatus::Failed(m) => ("error", Some(m.clone())),
    }
}
