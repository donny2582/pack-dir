//! HTTP：接收請求、檢查 Host 與 token，再分派到內嵌的前端檔案或 API。

use crate::api::{self, Reply};
use crate::app::App;
use crate::util::spawn;
use crate::web;
use serde_json::{json, Value};
use std::io::Read;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

/// API 回應的 Content-Type
const JSON_TYPE: &str = "application/json; charset=utf-8";
/// 錯誤頁（403／404）的 Content-Type
const TEXT_TYPE: &str = "text/plain; charset=utf-8";

/// 持續處理請求（每個請求一條執行緒），直到 App 判斷該結束為止。
pub fn run(server: &Server, app: &Arc<App>) {
    loop {
        // 最多等 400 ms：沒有請求時也要定期醒來檢查是否該結束
        match server.recv_timeout(Duration::from_millis(400)) {
            Ok(Some(req)) => {
                let app = Arc::clone(app);
                spawn(move || handle(&app, req));
            }
            Ok(None) => {}                                    // 逾時，沒有新請求
            Err(_) => thread::sleep(Duration::from_millis(100)), // 暫時性的錯誤，稍等再試
        }
        if app.should_exit() {
            break;
        }
    }
}

/// 處理一個請求：檢查 Host → 網頁檔案 → 檢查 token → 讀取內容 → 交給 api::dispatch。
fn handle(app: &Arc<App>, mut req: Request) {
    if !host_ok(&req, app.port) {
        return reply(req, 403, TEXT_TYPE, b"Forbidden".to_vec(), false);
    }
    let url = req.url().to_string();
    let (path, query) = url.split_once('?').unwrap_or((url.as_str(), ""));
    let is_post = *req.method() == Method::Post;

    // 前端檔案（HTML/CSS/JS/D3）：不含任何資料，不需要 token
    if !is_post {
        if let Some(asset) = web::asset(path) {
            return reply(req, 200, asset.content_type, asset.body.as_bytes().to_vec(), asset.is_html);
        }
    }
    if !path.starts_with("/api/") {
        return reply(req, 404, TEXT_TYPE, b"Not Found".to_vec(), false);
    }

    // API：一律要帶 token
    if query_param(query, "t") != Some(app.token.as_str()) {
        return reply_json(req, 403, &json!({ "error": crate::i18n::tr("存取權杖無效，請從 circle_viz.exe 自動開啟的網址進入。", "Invalid access token. Open the address that circle_viz.exe opens for you.") }));
    }
    // 分頁 ID（前端隨機產生）：只接受英數字、最多 64 字，不合格就當成同一個預設分頁
    let tab = query_param(query, "tab")
        .filter(|t| !t.is_empty() && t.len() <= 64 && t.bytes().all(|b| b.is_ascii_alphanumeric()))
        .unwrap_or("default")
        .to_string();
    // POST 的內容最多讀 1 MB（所有 API 的請求都很小），超過的部分直接丟掉
    let mut body = String::new();
    if is_post {
        let _ = req.as_reader().take(1 << 20).read_to_string(&mut body);
    }
    match api::dispatch(app, path, is_post, &tab, &body) {
        Reply::Json(status, value) => reply_json(req, status, &value),
        Reply::RawJson(text) => reply(req, 200, JSON_TYPE, text.into_bytes(), false),
    }
}

/// 送出回應並加上安全相關的標頭。html 為 true 時另外加上 CSP 與禁止被嵌入框架。
fn reply(req: Request, status: u16, content_type: &str, body: Vec<u8>, html: bool) {
    let mut resp = Response::from_data(body).with_status_code(StatusCode(status));
    let mut headers: Vec<(&str, &str)> = vec![
        ("Content-Type", content_type),
        ("Cache-Control", "no-store"),            // 每次啟動 token 都不同，不要快取任何東西
        ("X-Content-Type-Options", "nosniff"),    // 不讓瀏覽器猜測檔案類型
        ("Referrer-Policy", "no-referrer"),       // 不把含 token 的網址透露給別的網站
    ];
    if html {
        headers.push(("Content-Security-Policy", web::CSP));
        headers.push(("X-Frame-Options", "DENY"));
    }
    for (k, v) in headers {
        if let Ok(h) = Header::from_bytes(k.as_bytes(), v.as_bytes()) {
            resp.add_header(h);
        }
    }
    let _ = req.respond(resp); // 分頁可能已經關掉，送不出去就算了
}

/// 把 JSON 值序列化後送出。
fn reply_json(req: Request, status: u16, v: &Value) {
    reply(req, status, JSON_TYPE, serde_json::to_vec(v).unwrap_or_default(), false);
}

/// 只接受 Host 為 127.0.0.1 / localhost 加上本程式的埠號（防 DNS rebinding）。
fn host_ok(req: &Request, port: u16) -> bool {
    req.headers().iter().find(|h| h.field.equiv("Host")).map_or(false, |h| {
        let v = h.value.as_str();
        v == format!("127.0.0.1:{port}") || v.eq_ignore_ascii_case(&format!("localhost:{port}"))
    })
}

/// 從查詢字串（`a=1&b=2`）取出 key 的值。值只會是 token 與分頁 ID（英數字），不必做 URL 解碼。
fn query_param<'a>(query: &'a str, key: &str) -> Option<&'a str> {
    query.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        (k == key).then_some(v)
    })
}
