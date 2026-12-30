//! 使用者設定：存在 %APPDATA%\CircleViz\settings.json。
//! 每次啟動的埠號不同，瀏覽器的 localStorage 會對不上，所以由後端保存。

use crate::config::{DEFAULT_DEPTH, DEFAULT_EXCLUDES, MAX_DEPTH};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// 「最近使用」最多保留幾筆
const RECENT_MAX: usize = 8;

/// 使用者設定。`#[serde(default)]`：檔案裡缺少的欄位用預設值，舊版設定檔也讀得進來。
#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Settings {
    /// 掃描深度（1～MAX_DEPTH）
    pub depth: usize,
    /// 略過的資料夾名稱（不分大小寫），會畫成灰色、不展開
    pub excludes: Vec<String>,
    /// 是否包含隱藏與系統檔
    pub hidden: bool,
    /// 最近使用的資料夾，最新的在最前面
    pub recent: Vec<String>,
    /// 外觀主題："light" 日間、"dark" 夜間、"system" 跟隨 Windows 的設定
    pub theme: String,
    /// 文字大小："s" 小、"m" 標準、"l" 大、"xl" 特大、"xxl" 超大（倍率在 frontend/js/display.js）
    pub text_size: String,
    /// 時間模式（圖例上的「時間」開關）：下方的海底剖面時間軸、最近改過的檔案發光、資料夾水溫
    pub time_mode: bool,
    /// 時間軸的尺度："log" 近期放大、"lin" 等比例
    pub time_scale: String,
    /// 幾天內改過的檔案會發光
    pub glow_days: u32,
    /// 介面語言："zh" 中文、"en" English；空字串 = 還沒選過（跟著 Windows 的顯示語言）
    pub lang: String,
}

/// 允許的主題值
pub const THEMES: [&str; 3] = ["light", "dark", "system"];
/// 允許的文字大小
pub const TEXT_SIZES: [&str; 5] = ["s", "m", "l", "xl", "xxl"];
/// 允許的時間軸尺度
pub const TIME_SCALES: [&str; 2] = ["log", "lin"];
/// 允許的發光天數
pub const GLOW_DAYS: [u32; 4] = [3, 7, 14, 30];

impl Default for Settings {
    /// 第一次啟動（還沒有設定檔）時的預設值
    fn default() -> Self {
        Settings {
            depth: DEFAULT_DEPTH,
            excludes: DEFAULT_EXCLUDES.iter().map(|s| s.to_string()).collect(),
            hidden: false,
            recent: Vec::new(),
            theme: "system".into(),
            text_size: "m".into(),
            time_mode: false,
            time_scale: "log".into(),
            glow_days: 7,
            lang: String::new(),
        }
    }
}

impl Settings {
    /// 讀取設定；檔案不存在或格式錯誤時用預設值。
    pub fn load() -> Self {
        let mut s: Settings = file_path()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        s.depth = s.depth.clamp(1, MAX_DEPTH);
        s.excludes = clean_excludes(std::mem::take(&mut s.excludes));
        s.recent.truncate(RECENT_MAX);
        if !THEMES.contains(&s.theme.as_str()) {
            s.theme = "system".into();
        }
        if !TEXT_SIZES.contains(&s.text_size.as_str()) {
            s.text_size = "m".into();
        }
        if !TIME_SCALES.contains(&s.time_scale.as_str()) {
            s.time_scale = "log".into();
        }
        if !GLOW_DAYS.contains(&s.glow_days) {
            s.glow_days = 7;
        }
        if !crate::i18n::LANGS.contains(&s.lang.as_str()) {
            s.lang = String::new();
        }
        s
    }

    /// 寫回設定檔；失敗時靜默忽略（不影響使用）。
    pub fn save(&self) {
        let Some(p) = file_path() else { return };
        if let Some(dir) = p.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string_pretty(self) {
            let _ = std::fs::write(p, text);
        }
    }

    /// 實際使用的介面語言：選過的就用它，還沒選過時跟著 Windows 的顯示語言
    pub fn effective_lang(&self) -> &str {
        if self.lang.is_empty() {
            crate::i18n::system_lang()
        } else {
            &self.lang
        }
    }

    /// 把路徑加到「最近使用」的最前面（不分大小寫去除重複）。
    pub fn remember(&mut self, path: String) {
        self.recent.retain(|r| r.to_lowercase() != path.to_lowercase());
        self.recent.insert(0, path);
        self.recent.truncate(RECENT_MAX);
    }
}

/// 設定檔的位置：%APPDATA%\CircleViz\settings.json（找不到 APPDATA 時不存設定）。
fn file_path() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("CircleViz").join("settings.json"))
}

/// 整理略過清單：去掉空白與前後的斜線、不分大小寫去除重複、最多 64 筆。
pub fn clean_excludes(list: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for x in list {
        let x = x.trim().trim_matches(|c| c == '\\' || c == '/').trim().to_string();
        if !x.is_empty() && x.len() <= 255 && !out.iter().any(|o| o.to_lowercase() == x.to_lowercase()) {
            out.push(x);
        }
        if out.len() >= 64 {
            break;
        }
    }
    out
}
