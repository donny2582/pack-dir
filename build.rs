//! 編譯前產生 Windows 資源，連結進 exe：
//! - 程式圖示（assets/app.ico）
//! - 版本資訊（Cargo.toml 的 version 與 description）：檔案總管「內容 → 詳細資料」看到的檔案版本、產品名稱
//!
//! GNU 工具鏈沒有資源編譯器（windres），所以這裡直接產生含 `.rsrc` 區段的 COFF 物件檔：
//!   根目錄 ─┬─ RT_ICON(3)        ─ ID 1..n ─ 語言 ─ 資料項目 → 各尺寸的圖片資料（PNG）
//!           ├─ RT_GROUP_ICON(14) ─ ID 1    ─ 語言 ─ 資料項目 → 圖示群組（各尺寸的索引）
//!           └─ RT_VERSION(16)    ─ ID 1    ─ 語言 ─ 資料項目 → VS_VERSIONINFO（版本資訊）
//! 資料項目裡的位址用 ADDR32NB 重定位，由連結器填成最終的 RVA。
//! 換圖示：執行 tools\make_icon.ps1 重新產生 assets\app.ico，再重新編譯。
//! 改版本：修改 Cargo.toml 的 version，再重新編譯。

use std::env;
use std::fs;
use std::path::PathBuf;

/// 要嵌進 exe 的圖示（由 tools\make_icon.ps1 產生）
const ICO_PATH: &str = "assets/app.ico";
/// 資源類型：單一尺寸的圖示圖片
const RT_ICON: u32 = 3;
/// 資源類型：圖示群組（列出所有尺寸；檔案總管顯示 exe 圖示時讀的是這個）
const RT_GROUP_ICON: u32 = 14;
/// 資源類型：版本資訊
const RT_VERSION: u32 = 16;
/// 資源的語言：英文（美國）。圖示與語言無關，用哪個都可以
const LANG_EN_US: u32 = 0x0409;
/// 資源的語言：中文（台灣）。版本資訊的字串是繁體中文
const LANG_ZH_TW: u32 = 0x0404;
/// 字碼頁 1200 = UTF-16（版本資訊的字串一律用 UTF-16 儲存）
const CODEPAGE_UNICODE: u32 = 1200;
/// 資源目錄項目的最高位元：代表指向「下一層目錄」而不是資料
const SUBDIR: u32 = 0x8000_0000;

/// .ico 裡的一張圖片（一種尺寸）。
struct IcoImage {
    /// 寬、高（像素；256 記成 0）
    width: u8,
    height: u8,
    /// 調色盤色數（全彩是 0）
    colors: u8,
    /// 色彩平面數（固定 1）
    planes: u16,
    /// 每像素位元數（32 = 含透明度）
    bit_count: u16,
    /// 圖片資料（PNG 或 BMP）
    data: Vec<u8>,
}

/// 一筆要嵌進 exe 的資源。
struct Res {
    /// 資源類型（RT_ICON 等）
    ty: u32,
    /// 資源 ID
    id: u32,
    /// 語言
    lang: u32,
    /// 內容
    data: Vec<u8>,
}

/// cargo 在編譯主程式前執行：產生資源物件檔，並告訴連結器把它連進 exe。
fn main() {
    println!("cargo:rerun-if-changed={ICO_PATH}");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=Cargo.toml"); // 版本號改了要重新產生版本資訊

    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    if env::var("CARGO_CFG_TARGET_ENV").as_deref() != Ok("gnu") {
        println!("cargo:warning=目前只在 GNU 工具鏈嵌入圖示與版本資訊；其他工具鏈請改用 winres 等工具");
        return;
    }
    let (machine, reloc_type) = match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
        Ok("x86_64") => (0x8664u16, 0x0003u16),  // IMAGE_REL_AMD64_ADDR32NB
        Ok("x86") => (0x014C, 0x0007),           // IMAGE_REL_I386_DIR32NB
        Ok("aarch64") => (0xAA64, 0x0002),       // IMAGE_REL_ARM64_ADDR32NB
        _ => return,
    };

    // 資源清單必須依 (類型, ID) 由小到大排列：圖示 → 圖示群組 → 版本資訊
    let mut res: Vec<Res> = Vec::new();
    match fs::read(ICO_PATH).map_err(|e| e.to_string()).and_then(|b| parse_ico(&b)) {
        Ok(images) => {
            for (i, img) in images.iter().enumerate() {
                res.push(Res { ty: RT_ICON, id: i as u32 + 1, lang: LANG_EN_US, data: img.data.clone() });
            }
            res.push(Res { ty: RT_GROUP_ICON, id: 1, lang: LANG_EN_US, data: group_icon(&images) });
        }
        // 讀不到圖示不影響編譯，只是 exe 用預設圖示；版本資訊照樣嵌入
        Err(e) => println!("cargo:warning=無法讀取 {ICO_PATH}（{e}），exe 將使用預設圖示"),
    }
    res.push(Res { ty: RT_VERSION, id: 1, lang: LANG_ZH_TW, data: version_info() });

    let obj = build_coff(&res, machine, reloc_type);
    let Ok(out_dir) = env::var("OUT_DIR") else { return };
    let out = PathBuf::from(out_dir).join("app_res.o");
    if let Err(e) = fs::write(&out, obj) {
        println!("cargo:warning=無法寫入資源檔（{e}），exe 將沒有圖示與版本資訊");
        return;
    }
    println!("cargo:rustc-link-arg-bins={}", out.display());
}

/// 讀取位置 i 的 2 bytes 小端序整數。
fn u16_at(b: &[u8], i: usize) -> u16 {
    u16::from_le_bytes([b[i], b[i + 1]])
}

/// 讀取位置 i 的 4 bytes 小端序整數。
fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])
}

/// 解析 .ico：檔頭（6 bytes）+ 每張圖一筆目錄（16 bytes）+ 圖片資料。
fn parse_ico(b: &[u8]) -> Result<Vec<IcoImage>, String> {
    if b.len() < 6 || u16_at(b, 0) != 0 || u16_at(b, 2) != 1 {
        return Err("不是有效的 .ico 檔".into());
    }
    let count = u16_at(b, 4) as usize;
    if count == 0 || b.len() < 6 + 16 * count {
        return Err(".ico 目錄不完整".into());
    }
    let mut images = Vec::with_capacity(count);
    for i in 0..count {
        let e = 6 + 16 * i;
        let size = u32_at(b, e + 8) as usize;
        let offset = u32_at(b, e + 12) as usize;
        let data = b.get(offset..offset + size).ok_or(".ico 圖片資料超出檔案範圍")?;
        images.push(IcoImage {
            width: b[e],
            height: b[e + 1],
            colors: b[e + 2],
            planes: u16_at(b, e + 4),
            bit_count: u16_at(b, e + 6),
            data: data.to_vec(),
        });
    }
    Ok(images)
}

/// RT_GROUP_ICON 的內容：與 .ico 目錄相同，但最後 4 bytes 的檔案位移改成 2 bytes 的 RT_ICON ID。
fn group_icon(images: &[IcoImage]) -> Vec<u8> {
    let mut g = Vec::new();
    g.extend(0u16.to_le_bytes());
    g.extend(1u16.to_le_bytes());
    g.extend((images.len() as u16).to_le_bytes());
    for (i, img) in images.iter().enumerate() {
        g.extend([img.width, img.height, img.colors, 0]);
        g.extend(img.planes.to_le_bytes());
        g.extend(img.bit_count.to_le_bytes());
        g.extend((img.data.len() as u32).to_le_bytes());
        g.extend((i as u16 + 1).to_le_bytes());
    }
    g
}

// ───────── 版本資訊（VS_VERSIONINFO） ─────────

/// 補 0 到 4 bytes 的倍數（版本資訊的每個區塊都要 32 位元對齊）。
fn pad4(b: &mut Vec<u8>) {
    while b.len() % 4 != 0 {
        b.push(0);
    }
}

/// 轉成 UTF-16 小端序的位元組，結尾補 0。
fn utf16z(s: &str) -> Vec<u8> {
    s.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect()
}

/// 版本資訊的一個區塊：
/// wLength（整個區塊含子區塊的長度）、wValueLength、wType（0 = 二進位、1 = 文字）、
/// szKey（UTF-16 名稱）、對齊、Value、再接上各個子區塊（每個都先對齊）。
/// 文字值的 wValueLength 以「字」計算（含結尾的 0），二進位值以 bytes 計算。
fn ver_block(key: &str, text: bool, value: &[u8], value_len: u16, children: &[Vec<u8>]) -> Vec<u8> {
    let mut b = vec![0u8; 6];
    b[2..4].copy_from_slice(&value_len.to_le_bytes());
    b[4..6].copy_from_slice(&u16::from(text).to_le_bytes());
    b.extend(utf16z(key));
    pad4(&mut b);
    b.extend(value);
    for c in children {
        pad4(&mut b);
        b.extend(c);
    }
    let len = b.len() as u16;
    b[0..2].copy_from_slice(&len.to_le_bytes());
    b
}

/// 一個字串項目，例如 FileVersion = "0.1.0"。
fn ver_string(key: &str, value: &str) -> Vec<u8> {
    let v = utf16z(value);
    ver_block(key, true, &v, (v.len() / 2) as u16, &[])
}

/// 產生 RT_VERSION 的內容。版本號與說明都來自 Cargo.toml（cargo 透過環境變數傳給 build.rs）。
fn version_info() -> Vec<u8> {
    let num = |k: &str| env::var(k).ok().and_then(|v| v.parse::<u32>().ok()).unwrap_or(0) & 0xFFFF;
    let (major, minor, patch) = (num("CARGO_PKG_VERSION_MAJOR"), num("CARGO_PKG_VERSION_MINOR"), num("CARGO_PKG_VERSION_PATCH"));
    let version = env::var("CARGO_PKG_VERSION").unwrap_or_else(|_| "0.0.0".into());
    let name = env::var("CARGO_PKG_NAME").unwrap_or_else(|_| "circle_viz".into());
    let description = env::var("CARGO_PKG_DESCRIPTION").unwrap_or_default();

    // VS_FIXEDFILEINFO（52 bytes）：數字版的版本號（major.minor.patch.0），以及檔案類型
    let mut fixed = Vec::with_capacity(52);
    for v in [
        0xFEEF_04BDu32,           // dwSignature（固定值）
        0x0001_0000,              // dwStrucVersion 1.0
        (major << 16) | minor,    // dwFileVersionMS
        patch << 16,              // dwFileVersionLS（第四碼固定 0）
        (major << 16) | minor,    // dwProductVersionMS
        patch << 16,              // dwProductVersionLS
        0x3F,                     // dwFileFlagsMask
        0,                        // dwFileFlags（不是除錯版、不是預覽版）
        0x0004_0004,              // dwFileOS = VOS_NT_WINDOWS32
        1,                        // dwFileType = VFT_APP（應用程式）
        0,                        // dwFileSubtype
        0,                        // dwFileDateMS
        0,                        // dwFileDateLS
    ] {
        fixed.extend(v.to_le_bytes());
    }

    // 文字資訊：表格名稱 "040404B0" = 語言 0x0404（中文-台灣）+ 字碼頁 0x04B0（UTF-16）
    let strings = [
        ver_string("FileDescription", "深潛 DeepDive"), // 工作管理員與「內容」顯示的說明（程式在畫面上的名稱）
        ver_string("FileVersion", &version),
        ver_string("InternalName", &name),
        ver_string("OriginalFilename", &format!("{name}.exe")),
        ver_string("ProductName", "深潛 DeepDive"),
        ver_string("ProductVersion", &version),
        ver_string("Comments", &description),
    ];
    let table_key = format!("{LANG_ZH_TW:04X}{CODEPAGE_UNICODE:04X}");
    let table = ver_block(&table_key, true, &[], 0, &strings);
    let string_file_info = ver_block("StringFileInfo", true, &[], 0, &[table]);

    // 支援的語言清單：一個 DWORD，低 16 位元是語言、高 16 位元是字碼頁
    let translation = (LANG_ZH_TW | (CODEPAGE_UNICODE << 16)).to_le_bytes();
    let var = ver_block("Translation", false, &translation, 4, &[]);
    let var_file_info = ver_block("VarFileInfo", true, &[], 0, &[var]);

    ver_block("VS_VERSION_INFO", false, &fixed, 52, &[string_file_info, var_file_info])
}

// ───────── COFF 物件檔 ─────────

/// IMAGE_RESOURCE_DIRECTORY（16 bytes）+ 每個 ID 項目 8 bytes。entries 必須依 ID 由小到大。
fn write_dir(d: &mut [u8], at: usize, entries: &[(u32, u32)]) {
    d[at + 14..at + 16].copy_from_slice(&(entries.len() as u16).to_le_bytes());
    for (k, (id, target)) in entries.iter().enumerate() {
        let e = at + 16 + 8 * k;
        d[e..e + 4].copy_from_slice(&id.to_le_bytes());
        d[e + 4..e + 8].copy_from_slice(&target.to_le_bytes());
    }
}

/// 產生 COFF 物件檔的完整內容。`res` 必須依 (類型, ID) 由小到大排列。
/// - `machine`：目標 CPU（COFF 檔頭的 Machine 欄位）
/// - `reloc_type`：該 CPU 的「相對於映像檔基底的 32 位元位址」重定位類型
fn build_coff(res: &[Res], machine: u16, reloc_type: u16) -> Vec<u8> {
    // 不重複的資源類型（res 已排序，相同類型一定相鄰）
    let mut types: Vec<u32> = res.iter().map(|r| r.ty).collect();
    types.dedup();

    // .rsrc 區段的版面：根目錄 → 各類型的目錄 → 每筆資源的語言目錄 → 資料項目 → 資料
    let dir_size = |entries: usize| 16 + 8 * entries;
    let mut end = dir_size(types.len());
    let mut type_dir_at = Vec::with_capacity(types.len());
    for &t in &types {
        type_dir_at.push(end);
        end += dir_size(res.iter().filter(|r| r.ty == t).count());
    }
    let mut lang_dir_at = Vec::with_capacity(res.len());
    for _ in res {
        lang_dir_at.push(end);
        end += dir_size(1);
    }
    let mut data_entry_at = Vec::with_capacity(res.len());
    for _ in res {
        data_entry_at.push(end);
        end += 16;
    }
    let mut blob_at = Vec::with_capacity(res.len());
    for r in res {
        end = (end + 7) & !7; // 資料 8 bytes 對齊
        blob_at.push(end);
        end += r.data.len();
    }
    let mut sec = vec![0u8; (end + 3) & !3];

    // 根目錄：每種類型一筆，指向該類型的目錄
    let root: Vec<(u32, u32)> = types.iter().zip(&type_dir_at).map(|(&t, &at)| (t, at as u32 | SUBDIR)).collect();
    write_dir(&mut sec, 0, &root);
    // 類型目錄：該類型的每個 ID 一筆，指向它的語言目錄
    for (&t, &at) in types.iter().zip(&type_dir_at) {
        let entries: Vec<(u32, u32)> = res
            .iter()
            .enumerate()
            .filter(|(_, r)| r.ty == t)
            .map(|(k, r)| (r.id, lang_dir_at[k] as u32 | SUBDIR))
            .collect();
        write_dir(&mut sec, at, &entries);
    }
    // 語言目錄 → 資料項目 → 資料
    let mut relocs = Vec::with_capacity(res.len());
    for (k, r) in res.iter().enumerate() {
        write_dir(&mut sec, lang_dir_at[k], &[(r.lang, data_entry_at[k] as u32)]);
        // IMAGE_RESOURCE_DATA_ENTRY：OffsetToData（先放區段內位移，連結時加上區段的 RVA）、Size、CodePage、Reserved
        let e = data_entry_at[k];
        sec[e..e + 4].copy_from_slice(&(blob_at[k] as u32).to_le_bytes());
        sec[e + 4..e + 8].copy_from_slice(&(r.data.len() as u32).to_le_bytes());
        relocs.push(e as u32);
        sec[blob_at[k]..blob_at[k] + r.data.len()].copy_from_slice(&r.data);
    }

    // COFF 物件檔：檔頭 → 區段表 → 區段資料 → 重定位 → 符號表（區段符號 + 輔助記錄）→ 字串表
    let raw_ptr = 20 + 40;
    let reloc_ptr = raw_ptr + sec.len();
    let sym_ptr = reloc_ptr + relocs.len() * 10;
    let mut o: Vec<u8> = Vec::with_capacity(sym_ptr + 40);
    o.extend(machine.to_le_bytes());
    o.extend(1u16.to_le_bytes()); // 區段數
    o.extend(0u32.to_le_bytes()); // 時間戳記
    o.extend((sym_ptr as u32).to_le_bytes());
    o.extend(2u32.to_le_bytes()); // 符號數（含輔助記錄）
    o.extend(0u16.to_le_bytes()); // 選用標頭大小
    o.extend(0u16.to_le_bytes()); // 特性

    o.extend(b".rsrc\0\0\0");
    o.extend(0u32.to_le_bytes()); // VirtualSize
    o.extend(0u32.to_le_bytes()); // VirtualAddress
    o.extend((sec.len() as u32).to_le_bytes());
    o.extend((raw_ptr as u32).to_le_bytes());
    o.extend((reloc_ptr as u32).to_le_bytes());
    o.extend(0u32.to_le_bytes()); // 行號
    o.extend((relocs.len() as u16).to_le_bytes());
    o.extend(0u16.to_le_bytes());
    o.extend(0x4030_0040u32.to_le_bytes()); // 已初始化資料 | 4 bytes 對齊 | 可讀

    o.extend(&sec);
    for r in &relocs {
        o.extend(r.to_le_bytes());
        o.extend(0u32.to_le_bytes()); // 符號索引 0 = .rsrc 區段符號
        o.extend(reloc_type.to_le_bytes());
    }

    o.extend(b".rsrc\0\0\0");
    o.extend(0u32.to_le_bytes()); // 值
    o.extend(1i16.to_le_bytes()); // 所在區段
    o.extend(0u16.to_le_bytes()); // 型別
    o.push(3); // IMAGE_SYM_CLASS_STATIC
    o.push(1); // 1 筆輔助記錄
    o.extend((sec.len() as u32).to_le_bytes()); // 輔助記錄：區段定義
    o.extend((relocs.len() as u16).to_le_bytes());
    o.extend(0u16.to_le_bytes());
    o.extend(0u32.to_le_bytes());
    o.extend(0u16.to_le_bytes());
    o.extend([0u8; 4]);

    o.extend(4u32.to_le_bytes()); // 空的字串表
    o
}
