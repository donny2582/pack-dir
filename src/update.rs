//! 版本更新與退版：列出 GitHub Releases 的版本、下載並驗證選定的版本、替換 exe、重新啟動。
//!
//! 安全上的設計：
//! - 只在使用者於版本視窗操作時才連網路。
//! - 前端只傳「版本標籤」；下載網址與 SHA-256 一律由後端重新向 GitHub API 查詢，不接受前端給的網址。
//! - 下載後比對檔案大小、SHA-256（GitHub 為每個附件計算的 digest），並確認是 Windows 程式，才會替換。

use crate::config::{UPDATE_ASSET, UPDATE_REPO};
use crate::net;
use serde_json::{json, Value};
use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

/// GitHub API 回應的大小上限
const API_MAX: usize = 5 << 20;
/// 下載 exe 的大小上限
const EXE_MAX: usize = 64 << 20;

/// 啟動時記下的 exe 位置。替換時會把正在執行的 exe 改名，之後再查詢可能拿到改名後的路徑，所以一開始就記住。
static EXE: OnceLock<Option<PathBuf>> = OnceLock::new();
/// 同一時間只允許一個安裝動作
static INSTALLING: Mutex<()> = Mutex::new(());

/// 一個 GitHub Release。
struct Release {
    /// 標籤，例如 v0.2.0
    tag: String,
    /// 發佈日期（YYYY-MM-DD）
    date: String,
    /// 是否為預覽版
    pre: bool,
    /// 發佈說明（Markdown）
    notes: String,
    /// GitHub 上的發佈頁面
    page: String,
    /// 附件裡的 circle_viz.exe（沒有附 exe 時是 None）
    asset: Option<Asset>,
}

/// Release 附件。
struct Asset {
    /// 下載網址
    url: String,
    /// 檔案大小（bytes）
    size: u64,
    /// SHA-256（小寫十六進位）；GitHub 沒有提供時是 None
    sha256: Option<String>,
}

/// 啟動時呼叫：記下 exe 位置，並刪掉上次更新留下的舊版 exe（`circle_viz.old*.exe`、`circle_viz.new.exe`）。
/// 舊版還在執行（另一個視窗）時刪不掉，下次啟動再試。
pub fn init() {
    let exe = EXE.get_or_init(|| std::env::current_exe().ok()).clone();
    let Some(exe) = exe else { return };
    let (Some(dir), Some(stem)) = (exe.parent(), exe.file_stem()) else { return };
    let stem = stem.to_string_lossy().to_lowercase();
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_lowercase();
        let leftover = name == format!("{stem}.new.exe") || (name.starts_with(&format!("{stem}.old")) && name.ends_with(".exe"));
        if leftover {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

/// 目前執行中的 exe 的位置（啟動時記下的）。
fn exe_path() -> Result<PathBuf, String> {
    EXE.get_or_init(|| std::env::current_exe().ok()).clone().ok_or_else(|| crate::i18n::tr("無法取得程式的位置", "Cannot find where the program is").to_string())
}

/// 去掉版本標籤開頭的 v（"v0.2.0" → "0.2.0"）。
fn strip_v(tag: &str) -> &str {
    tag.trim().trim_start_matches(['v', 'V'])
}

/// 比較兩個版本號：依數字逐段比較（所以 1.10.0 比 1.9.0 新），缺少的段落當成 0（0.2 = 0.2.0）。
/// 不是數字的段落（例如 -beta）當成 0，不影響排序。
fn compare(a: &str, b: &str) -> Ordering {
    let parse = |s: &str| s.split(['.', '-', '+']).map(|p| p.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    let (pa, pb) = (parse(strip_v(a)), parse(strip_v(b)));
    for i in 0..pa.len().max(pb.len()) {
        let (x, y) = (pa.get(i).copied().unwrap_or(0), pb.get(i).copied().unwrap_or(0));
        if x != y {
            return x.cmp(&y);
        }
    }
    Ordering::Equal
}

/// 向 GitHub API 取得所有已發佈的版本（新的在前面；草稿不會出現在公開 API）。
fn fetch_releases() -> Result<Vec<Release>, String> {
    let url = format!("https://api.github.com/repos/{UPDATE_REPO}/releases?per_page=100");
    let body = net::get(&url, "application/vnd.github+json", API_MAX)?;
    let v: Value = serde_json::from_slice(&body).map_err(|_| crate::i18n::tr("GitHub 回傳的資料格式不對", "GitHub sent data in an unexpected format").to_string())?;
    let list = v.as_array().ok_or(crate::i18n::tr("GitHub 回傳的資料格式不對", "GitHub sent data in an unexpected format"))?;
    let text = |r: &Value, k: &str| r.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let mut out = Vec::new();
    for r in list {
        if r.get("draft").and_then(Value::as_bool).unwrap_or(false) {
            continue;
        }
        let asset = r
            .get("assets")
            .and_then(Value::as_array)
            .and_then(|a| a.iter().find(|x| x.get("name").and_then(Value::as_str) == Some(UPDATE_ASSET)))
            .map(|a| Asset {
                url: text(a, "browser_download_url"),
                size: a.get("size").and_then(Value::as_u64).unwrap_or(0),
                // digest 的格式是 "sha256:十六進位"
                sha256: a
                    .get("digest")
                    .and_then(Value::as_str)
                    .and_then(|d| d.strip_prefix("sha256:"))
                    .filter(|h| h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit()))
                    .map(str::to_ascii_lowercase),
            });
        out.push(Release {
            tag: text(r, "tag_name"),
            date: text(r, "published_at").chars().take(10).collect(),
            pre: r.get("prerelease").and_then(Value::as_bool).unwrap_or(false),
            notes: text(r, "body"),
            page: text(r, "html_url"),
            asset,
        });
    }
    Ok(out)
}

/// /api/releases：目前版本與 GitHub 上的所有版本。cmp = 1 比目前新（更新）、-1 比較舊（退版）、0 是目前的版本。
pub fn list() -> Result<Value, String> {
    let current = env!("CARGO_PKG_VERSION");
    let releases: Vec<Value> = fetch_releases()?
        .iter()
        .map(|r| {
            json!({
                "tag": r.tag,
                "date": r.date,
                "pre": r.pre,
                "notes": r.notes,
                "page": r.page,
                "size": r.asset.as_ref().map(|a| a.size),
                // 沒有附 exe、或 GitHub 沒提供 SHA-256（無法驗證）的版本不給安裝
                "installable": r.asset.as_ref().map_or(false, |a| a.sha256.is_some()),
                "cmp": compare(&r.tag, current) as i8,
            })
        })
        .collect();
    Ok(json!({
        "current": current,
        "repo": UPDATE_REPO,
        "releasesPage": format!("https://github.com/{UPDATE_REPO}/releases"),
        "exe": exe_path().map(|p| p.display().to_string()).unwrap_or_default(),
        "releases": releases,
    }))
}

/// /api/update：下載並安裝指定版本（比目前新就是更新，比較舊就是退版）。完成後要重新啟動才會用新的 exe。
pub fn install(tag: &str) -> Result<Value, String> {
    let Ok(_guard) = INSTALLING.try_lock() else {
        return Err(crate::i18n::tr("正在安裝另一個版本，請稍候。", "Another version is being installed. Please wait.").into());
    };
    // 重新向 GitHub 查詢這個標籤的下載網址與 SHA-256（不使用前端傳來的任何網址）
    let releases = fetch_releases()?;
    let r = releases.iter().find(|r| r.tag == tag).ok_or_else(|| crate::trf!("GitHub 上沒有版本 {tag}", "GitHub has no version {tag}"))?;
    let a = r.asset.as_ref().ok_or(crate::i18n::tr("這個版本沒有附 circle_viz.exe，無法安裝。", "This version has no circle_viz.exe attached, so it cannot be installed."))?;
    let want = a.sha256.as_deref().ok_or(crate::i18n::tr("GitHub 沒有提供這個檔案的 SHA-256，為了安全不安裝。", "GitHub gives no SHA-256 for this file, so it is not installed, to be safe."))?;

    let data = net::get(&a.url, "application/octet-stream", EXE_MAX)?;
    if data.len() as u64 != a.size {
        return Err(crate::i18n::tr("下載的檔案大小不符，可能沒有下載完整，已取消。", "The downloaded file has the wrong size and may be incomplete, so it was cancelled.").into());
    }
    let got = net::sha256_hex(&data).ok_or(crate::i18n::tr("無法計算 SHA-256", "Cannot compute the SHA-256"))?;
    if got != want {
        return Err(crate::i18n::tr("SHA-256 不符，檔案可能損壞或被竄改，已取消。", "The SHA-256 does not match; the file may be damaged or tampered with, so it was cancelled.").into());
    }
    if !data.starts_with(b"MZ") {
        return Err(crate::i18n::tr("下載的檔案不是 Windows 程式，已取消。", "The downloaded file is not a Windows program, so it was cancelled.").into());
    }
    let exe = replace_exe(&data)?;
    Ok(json!({ "ok": true, "tag": tag, "exe": exe.display().to_string() }))
}

/// 用新的內容取代正在執行的 exe。
/// 正在執行的 exe 不能覆蓋或刪除，但可以改名：先寫好 .new.exe → 把自己改名成 .old.exe → 把 .new.exe 改成原本的名字。
/// 任何一步失敗都會盡量還原，不會留下沒有 exe 的狀態。舊檔在下次啟動時由 init() 刪掉。
fn replace_exe(data: &[u8]) -> Result<PathBuf, String> {
    let exe = exe_path()?;
    let dir = exe.parent().ok_or(crate::i18n::tr("無法取得程式所在的資料夾", "Cannot find the program's folder"))?;
    let stem = exe.file_stem().map_or_else(|| "circle_viz".into(), |s| s.to_string_lossy().into_owned());

    let new_path = dir.join(format!("{stem}.new.exe"));
    std::fs::write(&new_path, data).map_err(|e| {
        crate::trf!("無法寫入 {}（{e}）。如果 exe 放在需要系統管理員權限的位置（例如 Program Files），請改放到其他資料夾。", "Cannot write {} ({e}). If the exe is in a place that needs administrator rights (such as Program Files), move it to another folder.", new_path.display())
    })?;

    let old_path = free_old_path(dir, &stem);
    if let Err(e) = std::fs::rename(&exe, &old_path) {
        let _ = std::fs::remove_file(&new_path);
        return Err(crate::trf!("無法替換程式（{e}）", "Cannot replace the program ({e})"));
    }
    if let Err(e) = std::fs::rename(&new_path, &exe) {
        let _ = std::fs::rename(&old_path, &exe); // 還原
        let _ = std::fs::remove_file(&new_path);
        return Err(crate::trf!("無法替換程式（{e}）", "Cannot replace the program ({e})"));
    }
    Ok(exe)
}

/// 舊版 exe 要改成的名字：通常是 circle_viz.old.exe；
/// 那個檔案還被另一個執行中的舊版占用（刪不掉）時，改用 circle_viz.old2.exe、old3…
fn free_old_path(dir: &Path, stem: &str) -> PathBuf {
    let first = dir.join(format!("{stem}.old.exe"));
    if !first.exists() || std::fs::remove_file(&first).is_ok() {
        return first;
    }
    (2..1000)
        .map(|i| dir.join(format!("{stem}.old{i}.exe")))
        .find(|p| !p.exists() || std::fs::remove_file(p).is_ok())
        .unwrap_or(first)
}

/// /api/restart：啟動（已經換成新版的）exe，沿用目前的資料夾與 --no-browser 設定。呼叫端接著讓這個程式結束。
pub fn restart(root: Option<&Path>, no_browser: bool) -> Result<(), String> {
    let exe = exe_path()?;
    let mut cmd = Command::new(&exe);
    if no_browser {
        cmd.arg("--no-browser");
    }
    if let Some(r) = root {
        cmd.arg(r);
    }
    cmd.spawn().map(|_| ()).map_err(|e| crate::trf!("無法啟動 {}（{e}）", "Cannot start {} ({e})", exe.display()))
}

#[cfg(test)]
mod tests {
    use super::compare;
    use std::cmp::Ordering::*;

    #[test]
    fn version_order() {
        assert_eq!(compare("v0.1.0", "0.2.0"), Less);
        assert_eq!(compare("v1.10.0", "v1.9.0"), Greater);
        assert_eq!(compare("v0.2.0", "0.2.0"), Equal);
        assert_eq!(compare("v0.2", "0.2.0"), Equal);
    }
}
