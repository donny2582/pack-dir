//! 後端訊息的語言：和網頁的介面語言一致（設定檔的 `lang`；還沒選過時看 Windows 的顯示語言）。
//!
//! 會顯示在網頁上的訊息（API 的錯誤、掃描失敗、GitHub 連線、資料夾瀏覽器的捷徑名稱等）都寫成中英兩句，
//! 用 `tr()`（固定字串）或 `trf!`（有參數的格式字串）依目前的語言挑一句。
//! Windows 的訊息視窗與右鍵選單還是中文（第二階段再做）。

use std::sync::atomic::{AtomicBool, Ordering};

/// 目前是不是英文
static ENGLISH: AtomicBool = AtomicBool::new(false);

/// 允許的語言代碼（設定檔與 /api/display 用）
pub const LANGS: [&str; 2] = ["zh", "en"];

/// 設定目前的語言（"en" 是英文，其他都當中文）
pub fn set(lang: &str) {
    ENGLISH.store(lang == "en", Ordering::Relaxed);
}

/// 目前是不是英文
pub fn en() -> bool {
    ENGLISH.load(Ordering::Relaxed)
}

/// 依目前的語言挑一句固定字串
pub fn tr(zh: &'static str, english: &'static str) -> &'static str {
    if en() {
        english
    } else {
        zh
    }
}

/// Windows 的顯示語言對應的介面語言：中文（繁體或簡體）是 "zh"，其他都是 "en"
pub fn system_lang() -> &'static str {
    if crate::win::ui_lang_is_chinese() {
        "zh"
    } else {
        "en"
    }
}

/// 依目前的語言挑一個格式字串並代入參數，例如
/// `trf!("找不到資料夾：{}", "Folder not found: {}", path)`；格式字串裡也可以直接寫變數名稱（`{e}`）。
#[macro_export]
macro_rules! trf {
    ($zh:literal, $en:literal $(, $arg:expr)* $(,)?) => {
        if $crate::i18n::en() { format!($en $(, $arg)*) } else { format!($zh $(, $arg)*) }
    };
}
