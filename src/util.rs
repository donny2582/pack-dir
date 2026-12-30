//! 共用的小工具。

use std::fmt::Write as _;
use std::io::Write as _;
use std::sync::{Mutex, MutexGuard};
use std::thread;

/// 開新執行緒；系統資源不足時直接放棄，而不是 panic。
pub fn spawn<F: FnOnce() + Send + 'static>(f: F) {
    let _ = thread::Builder::new().spawn(f);
}

/// 取得 Mutex；即使其他執行緒曾經 panic 也照常使用，不讓整個程式跟著倒。
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Release 版沒有主控台，訊息改用對話框顯示；Debug 版印在主控台。
pub fn notify(msg: &str, error: bool) {
    if cfg!(debug_assertions) {
        if error {
            let _ = writeln!(std::io::stderr(), "{msg}");
        } else {
            let _ = writeln!(std::io::stdout(), "{msg}");
        }
    } else {
        crate::win::message_box(msg, error);
    }
}

/// 128 位元的隨機 token（RandomState 的金鑰來自作業系統的亂數產生器）。
pub fn make_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let mut out = String::with_capacity(32);
    for i in 0..2u64 {
        let mut h = RandomState::new().build_hasher();
        h.write_u64(i);
        h.write_u128(nanos);
        h.write_u32(std::process::id());
        let _ = write!(out, "{:016x}", h.finish());
    }
    out
}

/// 轉成 JSON 字串（含引號與跳脫字元）。
pub fn json_str(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into())
}
