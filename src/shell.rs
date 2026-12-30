//! 與 Windows 殼層（檔案總管）的整合：反白顯示項目、右鍵選單的安裝與移除、常用資料夾捷徑。

use crate::win;
use serde_json::{json, Value};
use std::ffi::{OsStr, OsString};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

/// 右鍵選單上顯示的文字，跟著介面語言（改了之後，已經裝好的選單會在下次啟動或切換語言時由 refresh_menu_text 更新）
pub fn menu_text() -> &'static str {
    crate::i18n::tr("以深潛檢視", "View in DeepDive")
}
/// (登錄機碼, 路徑參數)：對資料夾或磁碟機按右鍵用 %1，在資料夾空白處按右鍵用 %V。
const MENU_KEYS: [(&str, &str); 3] = [
    (r"Software\Classes\Directory\shell\CircleViz", "%1"),
    (r"Software\Classes\Directory\Background\shell\CircleViz", "%V"),
    (r"Software\Classes\Drive\shell\CircleViz", "%1"),
];

/// 開啟檔案總管並反白選取該項目。
pub fn reveal_in_explorer(path: &Path) -> Result<(), String> {
    if path.parent().is_none() {
        return win::shell_open(path.as_os_str()); // 磁碟機根目錄：直接開啟
    }
    let explorer = std::env::var_os("SystemRoot")
        .map(|r| PathBuf::from(r).join("explorer.exe"))
        .filter(|p| p.is_file())
        .unwrap_or_else(|| PathBuf::from("explorer.exe"));
    // explorer 的參數解析不標準：必須自己組成 /select,"完整路徑"，不能讓 Rust 自動加引號。
    // explorer 成功時也常回傳 1，所以不檢查結束代碼。
    let mut arg = OsString::from("/select,\"");
    arg.push(path.as_os_str());
    arg.push("\"");
    Command::new(explorer)
        .raw_arg(&arg)
        .spawn()
        .map(|_| ())
        .map_err(|e| crate::trf!("無法啟動檔案總管：{e}", "Cannot start File Explorer: {e}"))
}

/// 加入右鍵選單（寫入 HKEY_CURRENT_USER，指向 exe 目前的位置）。
pub fn install_menu() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| crate::trf!("無法取得程式路徑：{e}", "Cannot get the program's path: {e}"))?;
    let text = menu_text();
    for (key, placeholder) in MENU_KEYS {
        // 機碼的預設值 = 選單上顯示的文字
        win::reg_set(key, None, OsStr::new(text))?;
        win::reg_set(key, Some("Icon"), exe.as_os_str())?; // 選單項目旁顯示 exe 的圖示
        // command 子機碼 = 要執行的命令，例如 "C:\...\circle_viz.exe" "%1"（%1／%V 由檔案總管換成實際路徑）
        let mut cmd = OsString::from("\"");
        cmd.push(exe.as_os_str());
        cmd.push(format!("\" \"{placeholder}\""));
        win::reg_set(&format!(r"{key}\command"), None, &cmd)?;
    }
    Ok(crate::trf!(
        "已加入檔案總管右鍵選單：「{text}」。\n\n程式位置：{}\n之後若搬移 exe，請在新位置重新執行 --install。\n\nWindows 11 請在右鍵選單的「顯示其他選項」裡找到它。",
        "Added to the File Explorer right-click menu: \"{text}\".\n\nProgram location: {}\nIf you move the exe later, run --install again from the new location.\n\nOn Windows 11, look under \"Show more options\" in the right-click menu.",
        exe.display()
    ))
}

/// 啟動時與切換語言時呼叫：右鍵選單已經裝好、而且指向的就是這個 exe 時，把選單文字更新成目前的 menu_text()
/// （程式改名或換語言後不必重新執行 --install）。只動自己的那幾筆（HKCU，不需要系統管理員權限）；
/// 沒裝、或指向別的 exe（例如另一份 circle_viz.exe）時什麼都不做。失敗時靜默忽略。
pub fn refresh_menu_text() {
    let Ok(exe) = std::env::current_exe() else { return };
    let exe_l = exe.as_os_str().to_string_lossy().to_lowercase();
    for (key, _) in MENU_KEYS {
        let Some(cmd) = win::reg_get(&format!(r"{key}\command"), None) else { continue };
        if !cmd.to_string_lossy().to_lowercase().contains(&exe_l) {
            continue;
        }
        let text = menu_text();
        if win::reg_get(key, None).as_deref() != Some(OsStr::new(text)) {
            let _ = win::reg_set(key, None, OsStr::new(text));
        }
    }
}

/// 移除右鍵選單（刪除三個登錄機碼；本來就沒有時也算成功）。
pub fn uninstall_menu() -> Result<String, String> {
    for (key, _) in MENU_KEYS {
        win::reg_delete_tree(key)?;
    }
    Ok(crate::i18n::tr("已移除檔案總管右鍵選單。", "Removed the File Explorer right-click menu.").into())
}

/// 資料夾瀏覽器上方的捷徑：桌面、文件、下載、使用者資料夾。
pub fn shortcuts() -> Vec<Value> {
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let items = [
        // 名稱一律給中文，網頁依目前的語言翻譯（/api/init 只在載入時拿一次，切換語言後也要能換）
        ("桌面", &win::FOLDERID_DESKTOP, "Desktop"),
        ("文件", &win::FOLDERID_DOCUMENTS, "Documents"),
        ("下載", &win::FOLDERID_DOWNLOADS, "Downloads"),
    ];
    let mut v = Vec::new();
    for (name, id, fallback) in items {
        // 用 Known Folder API，桌面被 OneDrive 重新導向時也找得到
        let p = win::known_folder(id).or_else(|| home.as_ref().map(|h| h.join(fallback)));
        if let Some(p) = p.filter(|p| p.is_dir()) {
            v.push(json!({ "name": name, "path": p.display().to_string() }));
        }
    }
    if let Some(h) = home.filter(|h| h.is_dir()) {
        v.push(json!({ "name": "使用者資料夾", "path": h.display().to_string() }));
    }
    v
}
