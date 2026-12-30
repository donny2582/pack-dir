//! /api/* 的處理函式（Host 與 token 已在 server 檢查過）。

use crate::app::App;
use crate::cli::{normalize_input, to_dir};
use crate::config::MAX_DEPTH;
use crate::scan::ScanParams;
use crate::settings::{clean_excludes, GLOW_DAYS, TEXT_SIZES, THEMES, TIME_SCALES};
use crate::{shell, update, win};
use serde::Deserialize;
use serde_json::{json, Value};
use std::ffi::OsStr;
use std::sync::Arc;

/// API 的回應。
pub enum Reply {
    /// (HTTP 狀態碼, JSON 內容)
    Json(u16, Value),
    /// 已經序列化好的 JSON（掃描結果，避免再轉一次）
    RawJson(String),
}

/// 依路徑分派到各個處理函式。
/// - `tab`：發出請求的分頁 ID（心跳與關閉通知用）
/// - `body`：POST 的 JSON 內容（GET 時是空字串）
pub fn dispatch(app: &Arc<App>, path: &str, is_post: bool, tab: &str, body: &str) -> Reply {
    // 只讀的 API 可以用 GET，會改變狀態的一律要用 POST
    let read_only = matches!(path, "/api/init" | "/api/progress" | "/api/result");
    if !read_only && !is_post {
        return Reply::Json(405, json!({ "error": crate::i18n::tr("請使用 POST", "Use POST") }));
    }
    let (status, value) = match path {
        "/api/result" => {
            return match app.output() {
                Some(out) => Reply::RawJson(out.json.clone()),
                None => Reply::Json(404, json!({ "error": crate::i18n::tr("目前沒有掃描結果", "There is no scan result yet") })),
            }
        }
        "/api/init" => (200, app.init_json()),
        "/api/progress" => (200, app.progress_json()),
        "/api/heartbeat" => {
            app.heartbeat(tab);
            ok()
        }
        "/api/shutdown" => {
            app.bye(tab);
            ok()
        }
        "/api/scan" => scan(app, body),
        "/api/cancel" => {
            app.cancel_scan();
            ok()
        }
        "/api/ls" => list_dirs(body),
        "/api/search" => search(app, body),
        "/api/open" => node_action(app, body, false),
        "/api/reveal" => node_action(app, body, true),
        "/api/info" => node_info(app, body),
        "/api/display" => set_display(app, body),
        // 版本視窗（只有使用者按下按鈕時才會呼叫，才會連到 GitHub）
        "/api/releases" => match update::list() {
            Ok(v) => (200, v),
            Err(msg) => (502, json!({ "error": msg })),
        },
        "/api/update" => install_version(body),
        "/api/restart" => restart(app),
        _ => (404, json!({ "error": crate::i18n::tr("未知的 API", "Unknown API") })),
    };
    Reply::Json(status, value)
}

/// 成功、沒有其他內容的回應
fn ok() -> (u16, Value) {
    (200, json!({ "ok": true }))
}

/// 請求內容不是預期的 JSON 格式
fn bad_request() -> (u16, Value) {
    (400, json!({ "error": crate::i18n::tr("參數格式錯誤", "Bad request") }))
}

// ───────── 開始掃描 ─────────

/// POST /api/scan 的內容。選項沒給就沿用設定檔裡的值。
#[derive(Deserialize)]
struct ScanReq {
    /// 要掃描的資料夾（給檔案就用它所在的資料夾）
    path: String,
    depth: Option<usize>,
    excludes: Option<Vec<String>>,
    hidden: Option<bool>,
}

/// 開始掃描：檢查路徑、存下畫面上的選項與「最近使用」，然後在背景開始掃描。
fn scan(app: &Arc<App>, body: &str) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<ScanReq>(body) else { return bad_request() };
    let Some(root) = to_dir(OsStr::new(&r.path)) else {
        return (400, json!({ "error": crate::trf!("找不到資料夾：{}", "Folder not found: {}", r.path.trim()) }));
    };
    // 套用畫面上的選項、加到「最近使用」並存檔
    let s = app.update_settings(|s| {
        if let Some(d) = r.depth {
            s.depth = d.clamp(1, MAX_DEPTH);
        }
        if let Some(ex) = r.excludes {
            s.excludes = clean_excludes(ex);
        }
        if let Some(h) = r.hidden {
            s.hidden = h;
        }
        s.remember(root.display().to_string());
    });
    app.start_scan(ScanParams { root: root.clone(), depth: s.depth, excludes: s.excludes, hidden: s.hidden });
    (200, json!({ "ok": true, "path": root.display().to_string(), "recent": s.recent }))
}

// ───────── 資料夾瀏覽器 ─────────

/// POST /api/ls 的內容。
#[derive(Deserialize)]
struct LsReq {
    /// 要列出的資料夾；空字串代表列出所有磁碟機
    #[serde(default)]
    path: String,
    /// 是否也列出隱藏資料夾（跟著設定畫面的勾選框）
    #[serde(default)]
    hidden: bool,
}

/// 只列出子資料夾的名稱。path 為空字串時列出所有磁碟機。
fn list_dirs(body: &str) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<LsReq>(body) else { return bad_request() };
    if r.path.trim().is_empty() {
        let dirs: Vec<Value> = win::logical_drives().into_iter().map(|d| json!({ "name": d, "path": d })).collect();
        return (200, json!({ "path": "", "parent": null, "dirs": dirs }));
    }
    let p = normalize_input(OsStr::new(&r.path));
    let rd = match std::fs::read_dir(&p) {
        Ok(rd) => rd,
        Err(e) => return (400, json!({ "error": crate::trf!("無法讀取：{}（{e}）", "Cannot read: {} ({e})", p.display()) })),
    };
    // (名稱, 完整路徑)；最多看 2 萬個項目，避免超大資料夾讓對話框卡住
    let mut dirs: Vec<(String, String)> = Vec::new();
    for e in rd.flatten().take(20_000) {
        let Ok(ft) = e.file_type() else { continue };
        // 指向資料夾的捷徑（符號連結、junction）也列出來，方便瀏覽；掃描時則不會跟進去
        let is_dir = ft.is_dir() || (ft.is_symlink() && e.path().is_dir());
        if !is_dir {
            continue;
        }
        if !r.hidden && e.metadata().map_or(false, |m| win::is_hidden(&m)) {
            continue;
        }
        dirs.push((e.file_name().to_string_lossy().into_owned(), e.path().display().to_string()));
    }
    dirs.sort_by_cached_key(|(n, _)| n.to_lowercase());
    let list: Vec<Value> = dirs.into_iter().map(|(n, p)| json!({ "name": n, "path": p })).collect();
    let parent = p.parent().map(|x| x.display().to_string());
    (200, json!({ "path": p.display().to_string(), "parent": parent, "dirs": list }))
}

// ───────── 模糊搜尋 ─────────

/// POST /api/search 的內容。
#[derive(Deserialize)]
struct SearchReq {
    /// 前端手上掃描結果的序號；和目前的結果不同時回傳 409
    seq: u64,
    /// 搜尋文字
    q: String,
    /// 在哪個資料夾底下搜尋（節點 ID；0 = 整個掃描範圍）
    #[serde(default)]
    scope: u32,
}

/// 在掃描結果中模糊搜尋（實際比對在 scan/search.rs 與 fuzzy/）。
fn search(app: &Arc<App>, body: &str) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<SearchReq>(body) else { return bad_request() };
    let Some(out) = app.output() else {
        return (404, json!({ "error": crate::i18n::tr("目前沒有掃描結果", "There is no scan result yet") }));
    };
    if out.seq != r.seq {
        return (409, json!({ "error": crate::i18n::tr("掃描結果已經更新，請重新整理頁面。", "The scan result has changed. Reload the page.") }));
    }
    let q = r.q.trim();
    if q.chars().count() > 100 {
        return (400, json!({ "error": crate::i18n::tr("搜尋文字太長（最多 100 個字）", "The search text is too long (100 characters at most)") }));
    }
    match out.search(q, r.scope) {
        Ok(v) => (200, v),
        Err(msg) => (400, json!({ "error": msg })),
    }
}

// ───────── 顯示設定（主題、文字大小） ─────────

/// POST /api/display 的內容；只給要改的那一項
#[derive(Deserialize)]
struct DisplayReq {
    /// "light"、"dark" 或 "system"
    theme: Option<String>,
    /// "s"、"m"、"l"、"xl" 或 "xxl"
    #[serde(rename = "textSize")]
    text_size: Option<String>,
    /// 時間模式開或關
    #[serde(rename = "timeMode")]
    time_mode: Option<bool>,
    /// 時間軸尺度："log" 或 "lin"
    #[serde(rename = "timeScale")]
    time_scale: Option<String>,
    /// 發光天數：3、7、14 或 30
    #[serde(rename = "glowDays")]
    glow_days: Option<u32>,
    /// 介面語言："zh" 或 "en"（右上角的地球按鈕）
    lang: Option<String>,
}

/// 記住「Aa」選單與時間模式的選擇。存在設定檔：每次啟動網址的埠號不同，瀏覽器自己記不住（瀏覽器的縮放也一樣）。
fn set_display(app: &Arc<App>, body: &str) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<DisplayReq>(body) else { return bad_request() };
    if r.theme.as_deref().is_some_and(|t| !THEMES.contains(&t))
        || r.text_size.as_deref().is_some_and(|t| !TEXT_SIZES.contains(&t))
        || r.time_scale.as_deref().is_some_and(|t| !TIME_SCALES.contains(&t))
        || r.glow_days.is_some_and(|d| !GLOW_DAYS.contains(&d))
        || r.lang.as_deref().is_some_and(|l| !crate::i18n::LANGS.contains(&l))
    {
        return bad_request();
    }
    // 換語言時，之後的後端訊息（錯誤、掃描失敗等）也跟著換；裝好的右鍵選單文字也改成這個語言
    if let Some(l) = r.lang.as_deref() {
        crate::i18n::set(l);
        crate::shell::refresh_menu_text();
    }
    app.update_settings(|s| {
        if let Some(t) = r.theme {
            s.theme = t;
        }
        if let Some(t) = r.text_size {
            s.text_size = t;
        }
        if let Some(t) = r.time_mode {
            s.time_mode = t;
        }
        if let Some(t) = r.time_scale {
            s.time_scale = t;
        }
        if let Some(d) = r.glow_days {
            s.glow_days = d;
        }
        if let Some(l) = r.lang {
            s.lang = l;
        }
    });
    ok()
}

// ───────── 版本視窗：更新、退版、重新啟動 ─────────

/// POST /api/update 的內容：只給版本標籤，下載網址由後端自己向 GitHub 查詢。
#[derive(Deserialize)]
struct UpdateReq {
    /// 例如 "v0.1.0"
    tag: String,
}

/// 下載並安裝指定版本（更新或退版）。
fn install_version(body: &str) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<UpdateReq>(body) else { return bad_request() };
    let tag = r.tag.trim();
    if tag.is_empty() || tag.len() > 64 {
        return bad_request();
    }
    match update::install(tag) {
        Ok(v) => (200, v),
        Err(msg) => (502, json!({ "error": msg })),
    }
}

/// 以新版重新啟動（開啟同一個資料夾），然後讓目前的程式結束。
fn restart(app: &Arc<App>) -> (u16, Value) {
    let root = app.output().map(|o| o.root().to_path_buf());
    match update::restart(root.as_deref(), app.no_browser) {
        Ok(()) => {
            app.request_exit();
            ok()
        }
        Err(msg) => (500, json!({ "error": msg })),
    }
}

// ───────── 開啟／在檔案總管中顯示 ─────────

/// POST /api/open、/api/reveal 的內容：只給節點 ID，不接受路徑。
#[derive(Deserialize)]
struct NodeReq {
    /// 掃描結果的序號（防止用舊頁面的 ID 開到新掃描裡別的檔案）
    seq: u64,
    /// 節點 ID（JSON 裡的 "i"）
    id: u32,
}

/// 資訊卡要的資料：完整路徑與修改日期（掃描結果裡沒有存修改日期，點選時才查，掃描結果才不會變大）。
fn node_info(app: &Arc<App>, body: &str) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<NodeReq>(body) else { return bad_request() };
    let Some(out) = app.output() else {
        return (404, json!({ "error": crate::i18n::tr("目前沒有掃描結果", "There is no scan result yet") }));
    };
    if out.seq != r.seq {
        return (409, json!({ "error": crate::i18n::tr("掃描結果已經更新，請重新整理頁面。", "The scan result has changed. Reload the page.") }));
    }
    let Some((path, merged)) = out.resolve(r.id) else {
        return (404, json!({ "error": crate::i18n::tr("找不到這個項目", "Item not found") }));
    };
    let meta = std::fs::metadata(&path).ok();
    // 修改時間 → 1970 年起的毫秒數，由前端依本地時區格式化
    let mtime = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64);
    (200, json!({ "path": path.display().to_string(), "exists": meta.is_some(), "mtime": mtime, "merged": merged }))
}

/// 左鍵開啟（reveal = false）或右鍵在檔案總管中顯示（reveal = true）。只接受節點 ID，不接受路徑。
fn node_action(app: &Arc<App>, body: &str, reveal: bool) -> (u16, Value) {
    let Ok(r) = serde_json::from_str::<NodeReq>(body) else { return bad_request() };
    let Some(out) = app.output() else {
        return (404, json!({ "error": crate::i18n::tr("目前沒有掃描結果", "There is no scan result yet") }));
    };
    if out.seq != r.seq {
        return (409, json!({ "error": crate::i18n::tr("掃描結果已經更新，請重新整理頁面。", "The scan result has changed. Reload the page.") }));
    }
    let Some((path, merged)) = out.resolve(r.id) else {
        return (404, json!({ "error": crate::i18n::tr("找不到這個項目", "Item not found") }));
    };
    if !path.exists() {
        return (410, json!({ "error": crate::trf!("已經不存在：{}", "No longer exists: {}", path.display()) }));
    }
    // 合併節點沒有單一檔案可以反白，直接開啟所在的資料夾
    let result = if reveal && !merged { shell::reveal_in_explorer(&path) } else { win::shell_open(path.as_os_str()) };
    match result {
        Ok(()) => ok(),
        Err(e) => (500, json!({ "error": e })),
    }
}
