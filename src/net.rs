//! 版本視窗用的網路功能：HTTPS 下載（Windows 內建的 WinHTTP）與 SHA-256（Windows 內建的 CNG）。
//!
//! 只有使用者在版本視窗按下「檢查」或「安裝」時才會呼叫；平常程式完全不連網路。
//! WinHTTP 會自動套用系統的 Proxy 設定（公司網路常見），也會自動跟隨 GitHub 下載網址的轉址。

use std::ffi::{c_void, OsStr};
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};

use crate::i18n::tr;

/// WinHTTP 的控制代碼
type HInternet = *mut c_void;

/// 使用系統的 Proxy 設定（含自動偵測與 PAC），Windows 8.1 起支援
const WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY: u32 = 4;
/// 使用 HTTPS
const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
/// 查詢 HTTP 狀態碼，並以數字傳回
const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
/// 和上面的查詢項目一起用：把結果轉成數字
const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;
/// SHA-256 演算法的虛擬控制代碼（Windows 10 起不必另外開啟演算法）
const BCRYPT_SHA256_ALG_HANDLE: usize = 0x41;

// 用到的 Win32 函式：WinHTTP（HTTPS 下載）、取得錯誤碼、CNG（SHA-256）。都是 Windows 內建的 DLL。
#[link(name = "winhttp")]
unsafe extern "system" {
    /// 建立連線工作階段（agent 就是 User-Agent）
    fn WinHttpOpen(agent: *const u16, access: u32, proxy: *const u16, bypass: *const u16, flags: u32) -> HInternet;
    /// 設定各階段的逾時（毫秒）
    fn WinHttpSetTimeouts(h: HInternet, resolve: i32, connect: i32, send: i32, receive: i32) -> i32;
    /// 指定要連的主機與連接埠
    fn WinHttpConnect(session: HInternet, server: *const u16, port: u16, reserved: u32) -> HInternet;
    /// 建立一個 HTTP 請求（GET、路徑、是否用 HTTPS）
    fn WinHttpOpenRequest(connect: HInternet, verb: *const u16, object: *const u16, version: *const u16, referrer: *const u16, accept: *const *const u16, flags: u32) -> HInternet;
    /// 送出請求（含額外的標頭）
    fn WinHttpSendRequest(req: HInternet, headers: *const u16, headers_len: u32, optional: *const c_void, optional_len: u32, total_len: u32, context: usize) -> i32;
    /// 等待伺服器回應
    fn WinHttpReceiveResponse(req: HInternet, reserved: *mut c_void) -> i32;
    /// 讀取回應標頭（這裡用來取 HTTP 狀態碼）
    fn WinHttpQueryHeaders(req: HInternet, info: u32, name: *const u16, buffer: *mut c_void, len: *mut u32, index: *mut u32) -> i32;
    /// 讀取一段回應內容
    fn WinHttpReadData(req: HInternet, buffer: *mut c_void, to_read: u32, read: *mut u32) -> i32;
    /// 關閉控制代碼
    fn WinHttpCloseHandle(h: HInternet) -> i32;
}
#[link(name = "kernel32")]
unsafe extern "system" {
    /// 剛失敗的 Win32 呼叫的錯誤碼
    fn GetLastError() -> u32;
}
#[link(name = "bcrypt")]
unsafe extern "system" {
    /// 一次算出整段資料的雜湊值（這裡用 SHA-256）
    fn BCryptHash(alg: *mut c_void, secret: *const u8, secret_len: u32, input: *const u8, input_len: u32, output: *mut u8, output_len: u32) -> i32;
}

/// 離開作用域時自動關閉的 WinHTTP 控制代碼。
struct Handle(HInternet);

impl Drop for Handle {
    /// 離開作用域時關閉（空的控制代碼不用關）
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}

/// 轉成 Win32 API 要的 UTF-16 字串（結尾補 0）。
fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

/// 剛失敗的 WinHTTP 呼叫 → 給使用者看的錯誤訊息（附上常見錯誤碼的說明）。
fn last_error(what: &str) -> String {
    let code = unsafe { GetLastError() };
    let hint = match code {
        12002 => tr("連線逾時", "The connection timed out"),
        12007 => tr("找不到伺服器（沒有網路，或 DNS 有問題）", "Server not found (no network, or a DNS problem)"),
        12029 | 12030 => tr("無法連線（可能被防火牆或 Proxy 擋住）", "Cannot connect (maybe blocked by a firewall or proxy)"),
        12157 | 12175 => tr("安全連線失敗（憑證或 TLS 的問題）", "Secure connection failed (certificate or TLS problem)"),
        _ => "",
    };
    if hint.is_empty() {
        crate::trf!("{what}（錯誤碼 {code}）", "{what} (error {code})")
    } else {
        crate::trf!("{what}：{hint}（錯誤碼 {code}）", "{what}: {hint} (error {code})")
    }
}

/// 以 HTTPS GET 下載 `url` 的內容（最多 `max` bytes），只接受 HTTP 200。
/// `accept` 是 Accept 標頭（GitHub API 要 application/vnd.github+json）。
pub fn get(url: &str, accept: &str, max: usize) -> Result<Vec<u8>, String> {
    let rest = url.strip_prefix("https://").ok_or(tr("只支援 https 網址", "Only https addresses are supported"))?;
    let (host, path) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/"),
    };

    // GitHub API 要求一定要有 User-Agent；WinHttpOpen 的 agent 就是 User-Agent
    let agent = wide("circle_viz-updater");
    let session = Handle(unsafe { WinHttpOpen(agent.as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, null(), null(), 0) });
    if session.0.is_null() {
        return Err(last_error(tr("無法初始化網路連線", "Cannot start the network connection")));
    }
    // 逾時（毫秒）：解析網域、連線、送出、接收
    unsafe { WinHttpSetTimeouts(session.0, 10_000, 10_000, 30_000, 60_000) };

    let host_w = wide(host);
    let connect = Handle(unsafe { WinHttpConnect(session.0, host_w.as_ptr(), 443, 0) });
    if connect.0.is_null() {
        return Err(last_error(tr("無法連線到 GitHub", "Cannot connect to GitHub")));
    }
    let (verb, path_w) = (wide("GET"), wide(path));
    let req = Handle(unsafe {
        WinHttpOpenRequest(connect.0, verb.as_ptr(), path_w.as_ptr(), null(), null(), null(), WINHTTP_FLAG_SECURE)
    });
    if req.0.is_null() {
        return Err(last_error(tr("無法建立連線", "Cannot open the connection")));
    }
    // 標頭長度給 u32::MAX（= -1）代表「以 0 結尾的字串」
    let headers = wide(&format!("Accept: {accept}\r\n"));
    if unsafe { WinHttpSendRequest(req.0, headers.as_ptr(), u32::MAX, null(), 0, 0, 0) } == 0 {
        return Err(last_error(tr("無法連線到 GitHub", "Cannot connect to GitHub")));
    }
    if unsafe { WinHttpReceiveResponse(req.0, null_mut()) } == 0 {
        return Err(last_error(tr("GitHub 沒有回應", "GitHub did not respond")));
    }

    let mut status: u32 = 0;
    let mut len = std::mem::size_of::<u32>() as u32;
    unsafe {
        WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut status as *mut u32).cast(),
            &mut len,
            null_mut(),
        )
    };
    match status {
        200 => {}
        403 | 429 => {
            return Err(tr(
                "GitHub 暫時限制了查詢次數（未登入每小時 60 次），請稍後再試。",
                "GitHub is limiting requests for now (60 an hour without signing in). Try again later.",
            )
            .into())
        }
        404 => return Err(tr("GitHub 上找不到這個 repo 或檔案。", "GitHub has no such repo or file.").into()),
        407 => {
            return Err(tr("Proxy 需要帳號密碼驗證，無法連線到 GitHub。", "The proxy needs a user name and password, so GitHub cannot be reached.").into())
        }
        _ => return Err(crate::trf!("GitHub 回應錯誤（HTTP {status}）", "GitHub returned an error (HTTP {status})")),
    }

    // 一段一段讀到結束（讀到 0 bytes 代表結束）
    let mut out = Vec::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let mut read = 0u32;
        if unsafe { WinHttpReadData(req.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut read) } == 0 {
            return Err(last_error(tr("下載中斷", "The download was interrupted")));
        }
        if read == 0 {
            break;
        }
        out.extend_from_slice(&buf[..read as usize]);
        if out.len() > max {
            return Err(tr("下載的檔案超過大小上限，已取消。", "The download is over the size limit, so it was cancelled.").into());
        }
    }
    Ok(out)
}

/// 計算 SHA-256，回傳小寫十六進位字串；失敗時回傳 None。
pub fn sha256_hex(data: &[u8]) -> Option<String> {
    let mut out = [0u8; 32];
    let st = unsafe {
        BCryptHash(BCRYPT_SHA256_ALG_HANDLE as *mut c_void, null(), 0, data.as_ptr(), data.len() as u32, out.as_mut_ptr(), 32)
    };
    (st == 0).then(|| out.iter().map(|b| format!("{b:02x}")).collect())
}
