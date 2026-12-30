//! 內嵌的前端檔案：編譯時把 frontend/ 底下的檔案與 assets/d3.v7.min.js 放進 exe，
//! 執行時完全不需要網路。新增前端檔案時，記得在 `asset()` 加上對應的路徑。

/// 只允許載入同源的腳本與樣式（不允許內嵌腳本），並禁止被其他網站嵌入。
/// style-src 保留 'unsafe-inline'：圖例等元件會用 style 屬性設定顏色。
pub const CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
                       img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// 各類檔案的 Content-Type（ES 模組必須是 JavaScript 類型，瀏覽器才肯執行）
/// 網頁
const HTML: &str = "text/html; charset=utf-8";
/// 樣式表
const CSS: &str = "text/css; charset=utf-8";
/// JavaScript（ES 模組）
const JS: &str = "application/javascript; charset=utf-8";

/// 一個內嵌的網頁檔案。
pub struct Asset {
    pub content_type: &'static str,
    /// 檔案內容（編譯時用 include_str! 放進 exe）
    pub body: &'static str,
    /// 是否為 HTML（要加上 CSP 等標頭）
    pub is_html: bool,
}

/// 網址路徑 → 內嵌的檔案；不是前端檔案就回傳 None（交給 API 或回 404）。
pub fn asset(path: &str) -> Option<Asset> {
    let (content_type, body) = match path {
        "/" | "/index.html" => (HTML, include_str!("../frontend/index.html")),
        "/style.css" => (CSS, include_str!("../frontend/style.css")),
        "/d3.v7.min.js" => (JS, include_str!("../assets/d3.v7.min.js")),
        "/js/main.js" => (JS, include_str!("../frontend/js/main.js")),
        "/js/state.js" => (JS, include_str!("../frontend/js/state.js")),
        "/js/util.js" => (JS, include_str!("../frontend/js/util.js")),
        "/js/colors.js" => (JS, include_str!("../frontend/js/colors.js")),
        "/js/lifecycle.js" => (JS, include_str!("../frontend/js/lifecycle.js")),
        "/js/setup.js" => (JS, include_str!("../frontend/js/setup.js")),
        "/js/browser.js" => (JS, include_str!("../frontend/js/browser.js")),
        "/js/viz.js" => (JS, include_str!("../frontend/js/viz.js")),
        "/js/interact.js" => (JS, include_str!("../frontend/js/interact.js")),
        "/js/chrome.js" => (JS, include_str!("../frontend/js/chrome.js")),
        "/js/filter.js" => (JS, include_str!("../frontend/js/filter.js")),
        "/js/timeline.js" => (JS, include_str!("../frontend/js/timeline.js")),
        "/js/search.js" => (JS, include_str!("../frontend/js/search.js")),
        "/js/version.js" => (JS, include_str!("../frontend/js/version.js")),
        "/js/info.js" => (JS, include_str!("../frontend/js/info.js")),
        "/js/display.js" => (JS, include_str!("../frontend/js/display.js")),
        "/js/dialog.js" => (JS, include_str!("../frontend/js/dialog.js")),
        "/js/help.js" => (JS, include_str!("../frontend/js/help.js")),
        "/js/i18n.js" => (JS, include_str!("../frontend/js/i18n.js")),
        _ => return None,
    };
    Some(Asset { content_type, body, is_html: content_type == HTML })
}
