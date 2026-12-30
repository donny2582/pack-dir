//! Windows 內建的 ICU（icu.dll，Windows 10 1903 起內建）：漢字轉拼音、繁體轉簡體。
//!
//! 只從 System32 動態載入；找不到時搜尋照常運作，只是少了同音字與拼音比對。
//! 每個字只查一次，結果快取在整個程式的生命週期內。

use std::collections::{HashMap, HashSet};
use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::sync::{LazyLock, Mutex, MutexGuard, OnceLock};

// 載入 icu.dll 用的 Win32 函式（ICU 不是每台電腦都有，所以執行時才載入，不在編譯時連結）
#[link(name = "kernel32")]
unsafe extern "system" {
    /// 載入 DLL（flags 指定只在系統資料夾找，避免載入到假的同名 DLL）
    fn LoadLibraryExW(name: *const u16, file: *mut c_void, flags: u32) -> *mut c_void;
    /// 取得 DLL 裡某個函式的位址
    fn GetProcAddress(module: *mut c_void, name: *const u8) -> *mut c_void;
}

/// LoadLibraryExW 的旗標：只在 System32 找 DLL（防止有人在目前目錄放一個假的 icu.dll）
const LOAD_LIBRARY_SEARCH_SYSTEM32: u32 = 0x800;
/// ICU 的錯誤碼：輸出緩衝區不夠大
const U_BUFFER_OVERFLOW_ERROR: i32 = 15;
/// 一次交給 ICU 轉換的字數
const CHUNK: usize = 2000;

// ICU C API 的函式型別（呼叫慣例是 C）。參數依序見 ICU 文件的 utrans_openU／utrans_transUChars。
/// utrans_openU(轉換器 ID, ID 長度, 方向, 自訂規則, 規則長度, 解析錯誤, 錯誤碼) → 轉換器
type OpenU = unsafe extern "C" fn(*const u16, i32, i32, *const u16, i32, *mut c_void, *mut i32) -> *mut c_void;
/// utrans_transUChars(轉換器, 文字緩衝區, 文字長度, 緩衝區容量, 起點, 終點, 錯誤碼)：就地轉換
type TransUChars = unsafe extern "C" fn(*const c_void, *mut u16, *mut i32, i32, i32, *mut i32, *mut i32);
/// utrans_close(轉換器)
type Close = unsafe extern "C" fn(*mut c_void);

/// 從 icu.dll 取得的三個函式。
struct Api {
    open: OpenU,
    trans: TransUChars,
    close: Close,
}

/// 第一次呼叫時載入 icu.dll 並取得函式位址，之後重複使用；這台電腦沒有 ICU 時一律回傳 None。
fn api() -> Option<&'static Api> {
    // 只載入一次：之後的呼叫都拿同一份結果（包括「沒有 ICU」的 None）
    static API: OnceLock<Option<Api>> = OnceLock::new();
    API.get_or_init(|| unsafe {
        let name: Vec<u16> = "icu.dll\0".encode_utf16().collect();
        let m = LoadLibraryExW(name.as_ptr(), null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32);
        if m.is_null() {
            return None;
        }
        let open = GetProcAddress(m, b"utrans_openU\0".as_ptr());
        let trans = GetProcAddress(m, b"utrans_transUChars\0".as_ptr());
        let close = GetProcAddress(m, b"utrans_close\0".as_ptr());
        if open.is_null() || trans.is_null() || close.is_null() {
            return None;
        }
        Some(Api {
            open: std::mem::transmute::<*mut c_void, OpenU>(open),
            trans: std::mem::transmute::<*mut c_void, TransUChars>(trans),
            close: std::mem::transmute::<*mut c_void, Close>(close),
        })
    })
    .as_ref()
}

/// 這台電腦能不能做拼音比對。
pub fn available() -> bool {
    api().is_some()
}

/// 開好的轉換器。開一次要幾十毫秒，所以留著重複使用到程式結束；只在持有 OPENED 的鎖時使用。
struct Trans(*mut c_void);
// SAFETY：ICU 的轉換器可以在不同執行緒使用，只是不能同時使用；OPENED 的鎖保證一次只有一個人用。
unsafe impl Send for Trans {}

/// 已經開好的轉換器：(轉換規則的名稱, 轉換器)，例如拼音、繁轉簡各一個
static OPENED: Mutex<Vec<(&'static str, Trans)>> = Mutex::new(Vec::new());

/// 用 ICU 轉換器（例如 "Han-Latin; Latin-ASCII"）轉換一段 UTF-16 文字；失敗時回傳 None。
fn transliterate(id: &'static str, text: &[u16]) -> Option<Vec<u16>> {
    let a = api()?;
    let mut opened = crate::util::lock(&OPENED);
    let t = match opened.iter().find(|(k, _)| *k == id) {
        Some((_, t)) => t.0,
        None => {
            let id_w: Vec<u16> = id.encode_utf16().collect();
            let mut parse_error = [0u8; 72]; // UParseError：兩個 int32 + 兩個 UChar[16]
            let mut status = 0i32;
            let t = unsafe {
                (a.open)(id_w.as_ptr(), id_w.len() as i32, 0, null(), 0, parse_error.as_mut_ptr().cast(), &mut status)
            };
            if t.is_null() {
                return None;
            }
            if status > 0 {
                unsafe { (a.close)(t) };
                return None;
            }
            opened.push((id, Trans(t)));
            t
        }
    };
    // 就地轉換：輸入放在緩衝區開頭，結果寫回同一個緩衝區。
    // 一個漢字變成最多 6 個拼音字母，先準備 8 倍的空間；不夠時 ICU 會回報，放大再試。
    let mut cap = text.len() * 8 + 64;
    loop {
        let mut buf = vec![0u16; cap];
        buf[..text.len()].copy_from_slice(text);
        let (mut len, mut limit, mut st) = (text.len() as i32, text.len() as i32, 0i32);
        unsafe { (a.trans)(t, buf.as_mut_ptr(), &mut len, cap as i32, 0, &mut limit, &mut st) };
        if st == U_BUFFER_OVERFLOW_ERROR && cap < text.len() * 64 + 4096 {
            cap *= 4;
            continue;
        }
        if st > 0 || len < 0 || len as usize > cap {
            return None;
        }
        buf.truncate(len as usize);
        return Some(buf);
    }
}

/// 一個漢字的比對資訊。
pub struct CharInfo {
    /// 簡體字（本來就是簡體或沒有對應時是原字）
    pub simp: char,
    /// 不含聲調的拼音（小寫英文字母）；查不到時是 None
    pub py: Option<Box<str>>,
}

/// 漢字 → 簡體字與拼音
pub type CharMap = HashMap<char, CharInfo>;

/// 整個程式共用的查詢結果快取（每個字只查一次）
static CACHE: LazyLock<Mutex<CharMap>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// 取得快取（搜尋期間一直持有，避免兩個搜尋同時呼叫 ICU）。
pub fn cache() -> MutexGuard<'static, CharMap> {
    crate::util::lock(&CACHE)
}

/// 把還沒查過的漢字一次查好放進快取。
pub fn fill(cache: &mut CharMap, chars: HashSet<char>) {
    let missing: Vec<char> = chars.into_iter().filter(|c| !cache.contains_key(c)).collect();
    for chunk in missing.chunks(CHUNK) {
        // 每個字一行，一次轉換一大批（一個字一個字呼叫太慢）
        let mut text: Vec<u16> = Vec::with_capacity(chunk.len() * 3);
        let mut buf = [0u16; 2];
        for &c in chunk {
            text.extend_from_slice(c.encode_utf16(&mut buf));
            text.push(u16::from(b'\n'));
        }
        let py = lines(transliterate("Han-Latin; Latin-ASCII", &text), chunk.len());
        let simp = lines(transliterate("Hant-Hans", &text), chunk.len());
        for (i, &c) in chunk.iter().enumerate() {
            let py = py.as_ref().and_then(|l| pinyin_of(&l[i]));
            let simp = simp.as_ref().and_then(|l| single_char(&l[i])).unwrap_or(c);
            cache.insert(c, CharInfo { simp, py });
        }
    }
}

/// 轉換結果拆成一行一行；行數對不上（轉換器吃掉或多出換行）時不採用。
fn lines(out: Option<Vec<u16>>, n: usize) -> Option<Vec<String>> {
    let s = String::from_utf16_lossy(&out?);
    let v: Vec<String> = s.split('\n').take(n + 1).map(|x| x.trim().to_string()).collect();
    (v.len() > n).then_some(v)
}

/// ICU 輸出的一行 → 只留英文字母的小寫拼音；不像拼音（空字串或太長）時回傳 None。
fn pinyin_of(s: &str) -> Option<Box<str>> {
    let py: String = s.chars().filter(|c| c.is_ascii_alphabetic()).map(|c| c.to_ascii_lowercase()).collect();
    // 查不到讀音時 ICU 會原樣傳回漢字，過濾後就是空字串
    (!py.is_empty() && py.len() <= 8).then(|| py.into_boxed_str())
}

/// 字串剛好是一個字時回傳那個字（繁轉簡的結果應該是單一字）。
fn single_char(s: &str) -> Option<char> {
    let mut it = s.chars();
    let c = it.next()?;
    it.next().is_none().then_some(c)
}
