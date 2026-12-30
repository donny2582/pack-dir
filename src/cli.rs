//! 命令列參數與路徑整理。

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

/// 解析後的命令列參數。
#[derive(Default)]
pub struct Cli {
    /// 不是選項的參數（路徑）。沒加引號、含空白的路徑會被拆成好幾段，之後再接回去。
    pub paths: Vec<OsString>,
    /// `--install`：加入右鍵選單
    pub install: bool,
    /// `--uninstall`：移除右鍵選單
    pub uninstall: bool,
    /// `--help`、`-h`、`/?`：顯示用法
    pub help: bool,
    /// `--version`：顯示版本號
    pub version: bool,
    /// `--no-browser`：不自動開瀏覽器，只印出網址（除錯用）
    pub no_browser: bool,
}

/// 讀取命令列參數（`args_os`，非 Unicode 的路徑也不會出錯）。選項不分大小寫。
pub fn parse() -> Cli {
    // 先把每個參數拆成「記號」，處理引號跑掉的情況
    let mut tokens: Vec<OsString> = Vec::new();
    for arg in std::env::args_os().skip(1) {
        let Some(s) = arg.to_str() else {
            tokens.push(arg); // 非 Unicode 的路徑原樣保留
            continue;
        };
        // 檔案總管傳入 "C:\資料夾\" 時，Windows 會把結尾的 \" 當成跳脫的引號，
        // 程式收到的是 `C:\資料夾"`，甚至把後面的參數也黏在一起。
        // 合法的 Windows 路徑不會含有引號，所以引號之後的內容一律當成其他參數。
        let s = s.trim().trim_start_matches('"');
        let (head, rest) = s.split_once('"').unwrap_or((s, ""));
        if !head.trim().is_empty() {
            tokens.push(OsString::from(head.trim()));
        }
        for t in rest.split_whitespace() {
            let t = t.trim_matches('"');
            if !t.is_empty() {
                tokens.push(OsString::from(t));
            }
        }
    }

    // 再把記號分成選項與路徑
    let mut cli = Cli::default();
    for t in tokens {
        match t.to_str().map(str::to_ascii_lowercase).as_deref() {
            Some("--install") => cli.install = true,
            Some("--uninstall") => cli.uninstall = true,
            Some("--help") | Some("-h") | Some("/?") => cli.help = true,
            Some("--version") => cli.version = true,
            Some("--no-browser") => cli.no_browser = true,
            _ => cli.paths.push(t),
        }
    }
    cli
}

/// 啟動參數整理後的結果：要不要直接掃描、設定畫面要預填什麼。
pub struct Initial {
    /// 預填在設定畫面的路徑
    pub path_text: String,
    /// 有值代表啟動後直接掃描
    pub root: Option<PathBuf>,
    /// 給了路徑但找不到時的錯誤訊息（顯示在設定畫面）
    pub error: Option<String>,
}

/// 決定啟動後的初始狀態：
/// - 沒給路徑 → 預填目前目錄，先顯示設定畫面；
/// - 給了存在的資料夾（或檔案）→ 直接掃描；
/// - 給了但找不到 → 顯示設定畫面與錯誤訊息。
pub fn resolve_initial(paths: &[OsString]) -> Initial {
    if paths.is_empty() {
        let cwd = std::env::current_dir().unwrap_or_default();
        return Initial { path_text: cwd.display().to_string(), root: None, error: None };
    }
    // 沒加引號的含空白路徑會被拆成多個參數，先試著接回去。
    let mut joined = OsString::new();
    for (i, p) in paths.iter().enumerate() {
        if i > 0 {
            joined.push(" ");
        }
        joined.push(p);
    }
    // 依序嘗試：全部接起來的路徑 → 只取第一段（後面可能是多餘的參數）
    let mut candidates = vec![joined.clone()];
    if paths.len() > 1 {
        candidates.push(paths[0].clone());
    }
    for c in &candidates {
        if let Some(dir) = to_dir(c) {
            return Initial { path_text: dir.display().to_string(), root: Some(dir), error: None };
        }
    }
    let shown = normalize_input(&joined).display().to_string();
    Initial { path_text: shown.clone(), root: None, error: Some(crate::trf!("找不到資料夾：{shown}", "Folder not found: {shown}")) }
}

/// 修剪引號與空白、補上磁碟機根目錄的反斜線，再轉成絕對路徑。
/// 不用 fs::canonicalize：它在 Windows 會產生 `\\?\C:\...`，顯示難看，explorer 也吃不了。
pub fn normalize_input(raw: &OsStr) -> PathBuf {
    let os = match raw.to_str() {
        Some(s) => {
            let mut s = s.trim().trim_matches('"').trim().to_string();
            let b = s.as_bytes();
            if b.len() == 2 && b[0].is_ascii_alphabetic() && b[1] == b':' {
                s.push('\\'); // `C:` 代表「C 槽的目前目錄」，這裡要的是根目錄
            }
            OsString::from(s)
        }
        None => raw.to_os_string(),
    };
    let p = PathBuf::from(os);
    if p.as_os_str().is_empty() {
        return p;
    }
    std::path::absolute(&p).unwrap_or(p)
}

/// 轉成要掃描的資料夾；給的是檔案就用它所在的資料夾。
pub fn to_dir(raw: &OsStr) -> Option<PathBuf> {
    let p = normalize_input(raw);
    if p.as_os_str().is_empty() {
        None
    } else if p.is_dir() {
        Some(p)
    } else if p.is_file() {
        p.parent().map(Path::to_path_buf)
    } else {
        None
    }
}
