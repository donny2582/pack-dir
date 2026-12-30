// Release 版編成視窗程式：從檔案總管或右鍵選單啟動時不會跳出黑色主控台視窗。
// Debug 版保留主控台，方便看 --no-browser 印出的網址與錯誤訊息。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! circle_viz：Windows 專用、100% 離線運作的「資料夾圓圈架構圖」。
//!
//! 後端是只綁定 127.0.0.1 隨機埠的微型 HTTP 伺服器；前端（frontend/）與 D3.js 在編譯時內嵌進 exe。
//!
//! 模組
//! - `cli`      命令列參數與路徑整理
//! - `settings` 使用者設定（%APPDATA%\CircleViz\settings.json）
//! - `app`      程式狀態：掃描工作、分頁生命週期（自動結束）
//! - `scan`     掃描資料夾、合併過多的節點、輸出 JSON、搜尋
//! - `fuzzy`    模糊搜尋（錯字、同音字、拼音、縮寫、單複數）
//! - `update`   版本視窗：列出 GitHub 上的版本、更新或退版、重新啟動
//! - `net`      版本視窗用的 HTTPS 下載（WinHTTP）與 SHA-256
//! - `server`   HTTP 請求處理：Host／token 檢查與路由
//! - `api`      各個 /api/* 的處理函式
//! - `web`      內嵌的前端檔案
//! - `shell`    檔案總管整合：反白顯示、右鍵選單、常用資料夾
//! - `win`      Win32 API 宣告
//! - `config`   可調整的常數
//! - `util`     共用小工具
//!
//! 安全
//! - 每次啟動產生隨機 token，只放在自動開啟的網址裡；所有 /api/* 都必須帶 token。
//! - 開啟／顯示檔案只接受「掃描結果的節點 ID」，由後端自己查出路徑，不接受任意路徑。
//! - 檢查 Host 標頭（防 DNS rebinding），並禁止頁面被其他網站嵌入（防點擊劫持）。

// 用到大量 Win32 API 與 Windows 專屬的路徑處理，在其他平台編譯時直接報錯。
#[cfg(not(windows))]
compile_error!("circle_viz 只支援 Windows。");

mod api;
mod app;
mod cli;
mod config;
mod fuzzy;
mod i18n;
mod net;
mod scan;
mod server;
mod settings;
mod shell;
mod update;
mod util;
mod web;
mod win;

use app::App;
use scan::ScanParams;
use std::ffi::OsStr;
use std::io::Write as _;
use std::sync::Arc;
use std::time::Duration;
use tiny_http::Server;
use util::{notify, spawn};

/// 程式進入點：
/// 1. 解析命令列；`--help`、`--version`、`--install`、`--uninstall` 做完就結束。
/// 2. 在 127.0.0.1 的隨機埠啟動 HTTP 伺服器，建立程式狀態（含隨機 token）。
/// 3. 有給路徑就先開始掃描，再開啟瀏覽器。
/// 4. 處理請求直到所有分頁都關閉（或逾時），然後結束。
fn main() {
    let cli = cli::parse();
    // 訊息視窗、右鍵選單與後端訊息的語言：設定檔裡選過的，或第一次啟動時跟著 Windows 的顯示語言
    // （要在 --help、--install 等之前設定，它們的訊息視窗也要用這個語言）
    i18n::set(settings::Settings::load().effective_lang());
    if cli.help {
        notify(i18n::tr(config::USAGE, config::USAGE_EN), false);
        return;
    }
    if cli.version {
        // 版本號來自 Cargo.toml（編譯時由 cargo 提供）
        let v = env!("CARGO_PKG_VERSION");
        notify(&trf!("深潛 DeepDive v{v}（circle_viz.exe）", "DeepDive v{v} (circle_viz.exe)"), false);
        return;
    }
    // 安裝／移除右鍵選單：寫完登錄檔就結束，不啟動伺服器
    if cli.install || cli.uninstall {
        let result = if cli.install { shell::install_menu() } else { shell::uninstall_menu() };
        match result {
            Ok(msg) => notify(&msg, false),
            Err(msg) => notify(&msg, true),
        }
        return;
    }

    // 記下 exe 的位置，並刪掉上次更新或退版留下的舊版 exe
    update::init();
    // 右鍵選單已經裝好時，把選單文字更新成目前的名稱與語言（「以深潛檢視」或「View in DeepDive」）
    shell::refresh_menu_text();

    let initial = cli::resolve_initial(&cli.paths);
    // 埠號 0 = 由作業系統挑一個沒在用的埠；只綁 127.0.0.1，區網的其他電腦連不進來
    let server = match Server::http("127.0.0.1:0") {
        Ok(s) => s,
        Err(e) => {
            notify(&trf!("無法啟動本機伺服器：{e}", "Cannot start the local server: {e}"), true);
            return;
        }
    };
    let Some(port) = server.server_addr().to_ip().map(|a| a.port()) else {
        notify(i18n::tr("無法取得本機伺服器的埠號。", "Cannot get the local server's port."), true);
        return;
    };
    let app = Arc::new(App::new(port, initial, cli.no_browser));

    // 帶路徑啟動（例如從右鍵選單）時，不等瀏覽器開好就先開始掃描。
    if let Some(root) = app.initial.root.clone() {
        let s = app.update_settings(|s| s.remember(root.display().to_string()));
        app.start_scan(ScanParams { root, depth: s.depth, excludes: s.excludes, hidden: s.hidden });
    }

    let url = app.url();
    if cli.no_browser {
        // 除錯用：只印出網址，由使用者自己開
        let _ = writeln!(std::io::stdout(), "{url}");
        let _ = std::io::stdout().flush();
    } else {
        // 在另一條執行緒開瀏覽器：ShellExecute 有時要等一下，不要擋住伺服器開始收請求
        let app2 = Arc::clone(&app);
        spawn(move || {
            if let Err(e) = win::shell_open(OsStr::new(&url)) {
                app2.extend_startup_timeout();
                notify(
                    &trf!(
                        "無法自動開啟瀏覽器（{e}）。\n請手動在瀏覽器開啟這個網址：\n\n{url}",
                        "Cannot open the browser automatically ({e}).\nOpen this address in your browser yourself:\n\n{url}"
                    ),
                    true,
                );
            }
        });
    }

    // 一直處理請求，直到 App::should_exit() 判斷該結束
    server::run(&server, &app);

    app.cancel_scan(); // 還在掃描的話讓背景執行緒儘快停下
    std::thread::sleep(Duration::from_millis(150)); // 讓最後幾個回應送完
    std::process::exit(0); // 直接結束，不必等其他還沒結束的請求執行緒
}
