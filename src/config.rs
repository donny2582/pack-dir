//! 可調整的常數。

use std::time::Duration;

/// 預設掃描深度
pub const DEFAULT_DEPTH: usize = 6;
/// 設定畫面允許的最大深度
pub const MAX_DEPTH: usize = 30;
/// 預設略過的資料夾（會顯示成灰色、不展開）
pub const DEFAULT_EXCLUDES: [&str; 6] = [".git", "node_modules", ".venv", "venv", "__pycache__", "target"];

/// 節點超過這個數量時，依大小優先展開、合併較小的項目，避免瀏覽器卡住
pub const DISPLAY_LIMIT: usize = 30_000;
/// 單一資料夾最多直接顯示幾個子項目（像 WinSxS 這種有上萬個子資料夾的情況）
pub const PER_DIR_MAX: usize = 2_000;
/// 掃描的硬上限（保護記憶體與時間）；超過就停止，並標示「結果不完整」
pub const HARD_LIMIT: usize = 300_000;

/// 分頁多久沒有心跳就視為已關閉（瀏覽器可能把背景分頁的計時器降到每分鐘一次）
pub const TAB_TIMEOUT: Duration = Duration::from_secs(150);
/// 最後一個分頁關閉後等多久才結束（涵蓋按 F5 重新整理的空檔）
pub const CLOSE_GRACE: Duration = Duration::from_secs(5);
/// 啟動後多久都沒有頁面連進來就結束（例如瀏覽器沒有開成功）
pub const STARTUP_TIMEOUT: Duration = Duration::from_secs(90);
/// 無法自動開啟瀏覽器、需要使用者手動開網址時，等久一點
pub const STARTUP_TIMEOUT_MANUAL: Duration = Duration::from_secs(600);

/// 版本視窗查詢與下載的 GitHub repo（擁有者/名稱）
pub const UPDATE_REPO: &str = "donny2582/pack-dir";
/// GitHub Release 裡附的 exe 檔名
pub const UPDATE_ASSET: &str = "circle_viz.exe";

/// `--help` 顯示的說明（Release 版以對話框顯示）；英文版是 USAGE_EN
pub const USAGE: &str = "用法：
  circle_viz.exe [資料夾路徑]
      開啟深潛 DeepDive，以圓圈圖檢視資料夾。帶路徑時直接掃描；不帶路徑時先顯示設定畫面。

  circle_viz.exe --install
      加入檔案總管右鍵選單（只影響目前使用者，不需要系統管理員權限）。

  circle_viz.exe --uninstall
      移除右鍵選單。

  circle_viz.exe --no-browser
      不自動開啟瀏覽器，只輸出網址（除錯用）。

  circle_viz.exe --version
      顯示版本號。";

/// `--help` 的英文版
pub const USAGE_EN: &str = "Usage:
  circle_viz.exe [folder path]
      Open DeepDive to view a folder as circles. With a path it scans right away; without one it shows the settings screen first.

  circle_viz.exe --install
      Add the File Explorer right-click menu (current user only; no administrator rights needed).

  circle_viz.exe --uninstall
      Remove the right-click menu.

  circle_viz.exe --no-browser
      Do not open the browser; only print the address (for debugging).

  circle_viz.exe --version
      Show the version number.";
