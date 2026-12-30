//! Win32 API 宣告與薄包裝（ShellExecute、MessageBox、Known Folder、磁碟機、登錄檔）。

use std::ffi::{c_void, OsStr, OsString};
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::fs::MetadataExt;
use std::path::PathBuf;
use std::ptr::{null, null_mut};

/// 登錄機碼的控制代碼（HKEY）
type Hkey = *mut c_void;

/// 檔案屬性：隱藏
const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
/// 檔案屬性：系統
const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;

/// Windows 的 GUID 結構（記憶體配置與 C 相同），用來指定 Known Folder。
#[repr(C)]
pub struct Guid {
    d1: u32,
    d2: u16,
    d3: u16,
    d4: [u8; 8],
}

// Known Folder 的 ID（定義在 Windows SDK 的 KnownFolders.h）
/// 桌面
pub const FOLDERID_DESKTOP: Guid =
    Guid { d1: 0xB4BF_CC3A, d2: 0xDB2C, d3: 0x424C, d4: [0xB0, 0x29, 0x7F, 0xE9, 0x9A, 0x87, 0xC6, 0x41] };
/// 文件
pub const FOLDERID_DOCUMENTS: Guid =
    Guid { d1: 0xFDD3_9AD0, d2: 0x238F, d3: 0x46AF, d4: [0xAD, 0xB4, 0x6C, 0x85, 0x48, 0x03, 0x69, 0xC7] };
/// 下載
pub const FOLDERID_DOWNLOADS: Guid =
    Guid { d1: 0x374D_E290, d2: 0x123F, d3: 0x4565, d4: [0x91, 0x64, 0x39, 0xC4, 0x92, 0x5E, 0x46, 0x7B] };

// 以下是用到的 Win32 函式宣告（"system" = Windows API 的呼叫慣例；字串一律是 UTF-16 的 *W 版本）。
// 這些 DLL 都是 Windows 內建的，exe 不需要額外附帶任何 DLL。

#[link(name = "shell32")]
unsafe extern "system" {
    /// 用預設程式開啟檔案、資料夾或網址
    fn ShellExecuteW(hwnd: *mut c_void, op: *const u16, file: *const u16, params: *const u16, dir: *const u16, show: i32) -> *mut c_void;
    /// 取得桌面、文件、下載等特殊資料夾的實際位置
    fn SHGetKnownFolderPath(id: *const Guid, flags: u32, token: *mut c_void, path: *mut *mut u16) -> i32;
}
#[link(name = "ole32")]
unsafe extern "system" {
    /// 初始化 COM（ShellExecute 開某些檔案類型時需要）
    fn CoInitializeEx(reserved: *mut c_void, coinit: u32) -> i32;
    /// 釋放 SHGetKnownFolderPath 配置的字串
    fn CoTaskMemFree(pv: *mut c_void);
}
#[link(name = "user32")]
unsafe extern "system" {
    /// 顯示訊息對話框
    fn MessageBoxW(hwnd: *mut c_void, text: *const u16, caption: *const u16, kind: u32) -> i32;
}
#[link(name = "kernel32")]
unsafe extern "system" {
    /// 目前有哪些磁碟機（每個位元代表一個磁碟機代號）
    fn GetLogicalDrives() -> u32;
    /// 使用者的 Windows 顯示語言（LANGID）
    fn GetUserDefaultUILanguage() -> u16;
}
#[link(name = "advapi32")]
unsafe extern "system" {
    /// 開啟登錄機碼，不存在時建立
    fn RegCreateKeyExW(key: Hkey, sub: *const u16, reserved: u32, class: *const u16, options: u32, sam: u32, sa: *const c_void, out: *mut Hkey, disposition: *mut u32) -> i32;
    /// 寫入登錄值
    fn RegSetValueExW(key: Hkey, name: *const u16, reserved: u32, kind: u32, data: *const u8, len: u32) -> i32;
    /// 關閉登錄機碼
    fn RegCloseKey(key: Hkey) -> i32;
    /// 刪除機碼底下的所有子機碼與值
    fn RegDeleteTreeW(key: Hkey, sub: *const u16) -> i32;
    /// 刪除機碼本身
    fn RegDeleteKeyW(key: Hkey, sub: *const u16) -> i32;
    /// 讀取登錄值（可以限定只接受字串）
    fn RegGetValueW(key: Hkey, sub: *const u16, value: *const u16, flags: u32, kind: *mut u32, data: *mut c_void, len: *mut u32) -> i32;
}

/// 轉成 Win32 API 要的 UTF-16 字串（結尾補 0）。
fn wide(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain(std::iter::once(0)).collect()
}

/// 是否為隱藏檔或系統檔。
pub fn is_hidden(meta: &std::fs::Metadata) -> bool {
    meta.file_attributes() & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM) != 0
}

/// 用 Windows 預設程式開啟檔案、資料夾或網址（ShellExecuteW，不經過 cmd，特殊字元不會出問題）。
pub fn shell_open(target: &OsStr) -> Result<(), String> {
    let file = wide(target);
    // 官方建議呼叫 ShellExecute 前先初始化 COM（部分殼層擴充功能需要）。
    // COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE
    unsafe { CoInitializeEx(null_mut(), 0x2 | 0x4) };
    // 動作用 null = 預設動作（通常是「開啟」）；1 = SW_SHOWNORMAL
    let code = unsafe { ShellExecuteW(null_mut(), null(), file.as_ptr(), null(), null(), 1) } as isize;
    if code > 32 {
        // ShellExecute 的慣例：回傳值大於 32 代表成功，否則是錯誤碼
        return Ok(());
    }
    if code == 31 {
        // SE_ERR_NOASSOC：沒有關聯的程式 → 改為顯示「開啟方式」對話框
        let verb = wide(OsStr::new("openas"));
        let code2 = unsafe { ShellExecuteW(null_mut(), verb.as_ptr(), file.as_ptr(), null(), null(), 1) } as isize;
        if code2 > 32 {
            return Ok(());
        }
    }
    Err(match code {
        2 => crate::i18n::tr("找不到檔案", "File not found").into(),
        3 => crate::i18n::tr("找不到路徑", "Path not found").into(),
        5 => crate::i18n::tr("存取被拒", "Access denied").into(),
        31 => crate::i18n::tr("沒有可以開啟這種檔案的程式", "No program is set to open this kind of file").into(),
        _ => crate::trf!("開啟失敗（錯誤碼 {code}）", "Could not open it (error {code})"),
    })
}

/// 顯示訊息對話框（Release 版沒有主控台，用它來顯示結果與錯誤）。會等使用者按「確定」才返回。
pub fn message_box(text: &str, error: bool) {
    let t = wide(OsStr::new(text));
    let c = wide(OsStr::new(crate::i18n::tr("深潛 DeepDive", "DeepDive"))); // 對話框標題列（程式在畫面上的名稱）
    let icon = if error { 0x10 } else { 0x40 }; // MB_ICONERROR / MB_ICONINFORMATION
    // MB_SETFOREGROUND | MB_TOPMOST
    unsafe { MessageBoxW(null_mut(), t.as_ptr(), c.as_ptr(), icon | 0x0001_0000 | 0x0004_0000) };
}

/// 取得 Known Folder 的實際位置（例如桌面被 OneDrive 重新導向時，回傳 OneDrive 裡的桌面）。
pub fn known_folder(id: &Guid) -> Option<PathBuf> {
    let mut p: *mut u16 = null_mut();
    let hr = unsafe { SHGetKnownFolderPath(id, 0, null_mut(), &mut p) };
    if p.is_null() {
        return None;
    }
    // hr >= 0 代表成功（HRESULT 慣例）；p 指向以 0 結尾的 UTF-16 字串
    let result = if hr >= 0 {
        let mut len = 0usize;
        while unsafe { *p.add(len) } != 0 {
            len += 1;
        }
        Some(PathBuf::from(OsString::from_wide(unsafe { std::slice::from_raw_parts(p, len) })))
    } else {
        None
    };
    unsafe { CoTaskMemFree(p.cast()) }; // 成功或失敗都要釋放
    result
}

/// 所有磁碟機的根目錄，例如 ["C:\", "D:\"]。
pub fn logical_drives() -> Vec<String> {
    // 位元遮罩：第 0 位元 = A:，第 1 位元 = B:，依此類推
    let mask = unsafe { GetLogicalDrives() };
    (0..26u32)
        .filter(|&i| mask & (1 << i) != 0)
        .map(|i| format!("{}:\\", char::from(b'A' + i as u8)))
        .collect()
}

/// Windows 的顯示語言是不是中文（LANGID 的主要語言是 LANG_CHINESE = 0x04，繁體與簡體都算）
pub fn ui_lang_is_chinese() -> bool {
    let id = unsafe { GetUserDefaultUILanguage() };
    id & 0x3ff == 0x04
}

/// HKEY_CURRENT_USER 的預先定義控制代碼。只寫入目前使用者的設定，不需要系統管理員權限。
fn hkcu() -> Hkey {
    0x8000_0001u32 as i32 as isize as Hkey // HKEY_CURRENT_USER（需符號延伸）
}

/// 在 HKEY_CURRENT_USER 底下寫入字串值（name 為 None 代表「預設值」）。
pub fn reg_set(sub: &str, name: Option<&str>, value: &OsStr) -> Result<(), String> {
    let sub_w = wide(OsStr::new(sub));
    let mut key: Hkey = null_mut();
    // KEY_WRITE = 0x20006
    let rc = unsafe { RegCreateKeyExW(hkcu(), sub_w.as_ptr(), 0, null(), 0, 0x0002_0006, null(), &mut key, null_mut()) };
    if rc != 0 {
        return Err(crate::trf!("無法建立登錄機碼 HKCU\\{sub}（錯誤碼 {rc}）", "Cannot create the registry key HKCU\\{sub} (error {rc})"));
    }
    let name_w = name.map(|n| wide(OsStr::new(n)));
    let data = wide(value);
    // REG_SZ = 1；長度以位元組計，含結尾的 0
    let rc = unsafe {
        RegSetValueExW(key, name_w.as_ref().map_or(null(), |n| n.as_ptr()), 0, 1, data.as_ptr().cast(), (data.len() * 2) as u32)
    };
    unsafe { RegCloseKey(key) };
    if rc != 0 {
        return Err(crate::trf!("無法寫入登錄值 HKCU\\{sub}（錯誤碼 {rc}）", "Cannot write the registry value HKCU\\{sub} (error {rc})"));
    }
    Ok(())
}

/// 讀取 HKEY_CURRENT_USER 底下的字串值（name 為 None 代表「預設值」）；不存在或不是字串時回傳 None。
pub fn reg_get(sub: &str, name: Option<&str>) -> Option<OsString> {
    let sub_w = wide(OsStr::new(sub));
    let name_w = name.map(|n| wide(OsStr::new(n)));
    let np = name_w.as_ref().map_or(null(), |n| n.as_ptr());
    // RRF_RT_REG_SZ = 0x2：只接受字串。先問長度（位元組，含結尾的 0），再讀內容
    let mut len: u32 = 0;
    let rc = unsafe { RegGetValueW(hkcu(), sub_w.as_ptr(), np, 0x2, null_mut(), null_mut(), &mut len) };
    if rc != 0 || len < 2 {
        return None;
    }
    let mut buf = vec![0u16; (len as usize).div_ceil(2)];
    let rc = unsafe { RegGetValueW(hkcu(), sub_w.as_ptr(), np, 0x2, null_mut(), buf.as_mut_ptr().cast(), &mut len) };
    if rc != 0 {
        return None;
    }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(OsString::from_wide(&buf[..end]))
}

/// 刪除 HKEY_CURRENT_USER 底下的機碼（含所有子機碼）；本來就不存在時視為成功。
pub fn reg_delete_tree(sub: &str) -> Result<(), String> {
    let sub_w = wide(OsStr::new(sub));
    let rc = unsafe { RegDeleteTreeW(hkcu(), sub_w.as_ptr()) };
    unsafe { RegDeleteKeyW(hkcu(), sub_w.as_ptr()) }; // 確保機碼本身也刪掉；不存在時會失敗，忽略
    if rc != 0 && rc != 2 {
        // 2 = ERROR_FILE_NOT_FOUND
        return Err(crate::trf!("無法刪除登錄機碼 HKCU\\{sub}（錯誤碼 {rc}）", "Cannot delete the registry key HKCU\\{sub} (error {rc})"));
    }
    Ok(())
}
