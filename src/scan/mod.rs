//! 掃描資料夾：走訪檔案系統並建立節點樹（不追蹤符號連結，讀取錯誤靜默跳過）。
//!
//! - `aggregate`：節點太多時，依大小優先展開、合併或收合
//! - `output`：輸出給前端的 JSON，以及用節點 ID 查回實際路徑
//! - `search`：在掃描結果中模糊搜尋名稱

mod aggregate;
mod output;
mod search;

pub use output::{build_output, ScanOutput};

use crate::config::HARD_LIMIT;
use crate::util::lock;
use crate::win;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Mutex;
use walkdir::WalkDir;

/// 掃描進度（給進度畫面輪詢）與取消旗標。
#[derive(Default)]
pub struct Progress {
    /// 已掃描的項目數（檔案＋資料夾）
    pub count: AtomicUsize,
    /// 目前正在掃描的路徑（每 256 個項目更新一次，給進度畫面顯示）
    pub current: Mutex<String>,
    /// 設為 true 時掃描會儘快停止
    pub cancel: AtomicBool,
}

/// 掃描的參數（來自設定畫面或設定檔）。
pub struct ScanParams {
    /// 要掃描的資料夾
    pub root: PathBuf,
    /// 最大深度（根目錄的直接子項目是深度 1）
    pub depth: usize,
    /// 略過的資料夾名稱（比對時不分大小寫）
    pub excludes: Vec<String>,
    /// 是否包含隱藏與系統檔
    pub hidden: bool,
}

/// 掃描沒有產生結果的原因。
pub enum ScanError {
    /// 被使用者取消（或被新的掃描取代）
    Cancelled,
    /// 失敗，附上給使用者看的訊息
    Failed(String),
}

/// 前端也用同樣的數字代碼（JSON 欄位 "k"，見 frontend/js/state.js 的 KIND）。
#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    /// 一般資料夾
    Dir = 0,
    /// 檔案
    File = 1,
    /// 在略過清單中（node_modules 等），沒有掃描內容
    Skipped = 2,
    /// 已達深度上限、裡面還有東西但沒有展開
    DepthLimit = 3,
    /// 合併後的「其他 N 個較小的項目」
    Merged = 4,
    /// 因項目過多而收合的資料夾
    Collapsed = 5,
}

/// 一個檔案或資料夾。所有節點放在同一個陣列裡，彼此用索引（u32）互相指向，
/// 比起用指標串成的樹更省記憶體，也能直接把索引當成給前端的節點 ID。
struct Node {
    /// 名稱（不是完整路徑；完整路徑沿 parent 往上組出來）
    name: OsString,
    /// 父節點的索引；根目錄是 u32::MAX
    parent: u32,
    kind: Kind,
    /// 深度（根目錄 0）
    depth: u16,
    /// 內容無法讀取（權限不足等）
    denied: bool,
    /// 合併後不再輸出（連同子孫）
    removed: bool,
    /// 位元組；資料夾是所有子孫的總和
    size: u64,
    /// 檔案數；資料夾是所有子孫的總和
    files: u64,
    /// Merged 節點合併了幾個項目
    merged: u64,
    /// 修改時間（Unix 秒；0 = 不知道）。檔案是它自己的修改時間；
    /// 有內容的資料夾是裡面「最新」的那個（前端的時間軸、水溫用），沒掃描內容的資料夾用它自己的修改時間
    mtime: u64,
    /// 子節點的索引
    children: Vec<u32>,
}

impl Node {
    /// 建立一個大小、檔案數都是 0 的節點（深度超過 u16 上限時截斷，實際上不會發生）。
    fn new(name: OsString, parent: u32, kind: Kind, depth: usize) -> Self {
        Node {
            name,
            parent,
            kind,
            depth: depth.min(u16::MAX as usize) as u16,
            denied: false,
            removed: false,
            size: 0,
            files: 0,
            merged: 0,
            mtime: 0,
            children: Vec::new(),
        }
    }
}

/// 中繼資料裡的修改時間 → Unix 秒（讀不到或早於 1970 年時是 0）。
/// Windows 列出資料夾內容時就一起拿到這個時間，不必另外讀檔，掃描速度幾乎不受影響。
fn mtime_of(meta: Option<&std::fs::Metadata>) -> u64 {
    meta.and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs())
}

/// 掃描結果的節點樹（節點依先序排列，0 號是根目錄）。
pub struct Tree {
    nodes: Vec<Node>,
    /// 資料夾總數（含略過、未展開的）
    dirs: u64,
    /// 是否因為超過 HARD_LIMIT 而提早停止
    truncated: bool,
}

/// 掃描 `p.root`，建立節點樹。進度寫進 `prog`，`prog.cancel` 被設定時回傳 Cancelled。
/// 根目錄本身讀不到時回傳 Failed；其他讀取錯誤都靜默跳過。
pub fn scan_tree(p: &ScanParams, prog: &Progress) -> Result<Tree, ScanError> {
    // 先確認根目錄讀得到，才能給使用者明確的錯誤訊息
    if let Err(e) = std::fs::read_dir(&p.root) {
        return Err(ScanError::Failed(crate::trf!("無法讀取資料夾：{}\n（{e}）", "Cannot read the folder: {}\n({e})", p.root.display())));
    }
    let excludes: Vec<String> = p.excludes.iter().map(|x| x.to_lowercase()).collect();
    // 根目錄的名稱；磁碟機根目錄（C:\）沒有 file_name，就用整個路徑
    let root_name = p.root.file_name().map(OsStr::to_os_string).unwrap_or_else(|| p.root.as_os_str().to_os_string());
    let mut nodes = vec![Node::new(root_name, u32::MAX, Kind::Dir, 0)];
    // stack[d] = 深度 d 的「目前資料夾」(節點 ID, 路徑)；walkdir 一定先給資料夾，再給它的內容。
    let mut stack: Vec<(u32, PathBuf)> = vec![(0, p.root.clone())];
    let (mut dirs, mut truncated) = (0u64, false);
    nodes[0].mtime = mtime_of(std::fs::metadata(&p.root).ok().as_ref()); // 根目錄是空的時候才會用到
    let mut it = WalkDir::new(&p.root).follow_links(false).max_depth(p.depth).into_iter();

    loop {
        if prog.cancel.load(Ordering::Relaxed) {
            return Err(ScanError::Cancelled);
        }
        let entry = match it.next() {
            None => break,
            Some(Ok(e)) => e,
            Some(Err(err)) => {
                // 無權限或讀取失敗：靜默跳過。若是「目前資料夾的內容讀不到」，在該資料夾上做記號。
                if let (Some(path), Some((id, last))) = (err.path(), stack.last()) {
                    if path == last.as_path() {
                        nodes[*id as usize].denied = true;
                    }
                }
                continue;
            }
        };
        let depth = entry.depth();
        if depth == 0 {
            continue; // 根目錄本身，已經建立過了
        }
        if nodes.len() >= HARD_LIMIT {
            truncated = true;
            break;
        }
        if stack.len() < depth {
            continue; // 理論上不會發生（父資料夾一定先出現）
        }
        // 回到這個項目所在的那一層：堆疊只保留它的祖先
        stack.truncate(depth);
        let parent = stack[depth - 1].0;

        let ft = entry.file_type();
        if ft.is_symlink() {
            continue; // 不追蹤符號連結；Rust 也把 junction 視為符號連結
        }
        let meta = entry.metadata().ok();
        let hidden = meta.as_ref().map_or(false, win::is_hidden);
        let name = entry.file_name().to_os_string();
        let id = nodes.len() as u32; // 新節點的 ID = 它在陣列中的位置

        let mut node = if ft.is_dir() {
            // 資料夾：依序判斷 略過清單 → 隱藏 → 深度上限 → 一般資料夾（進去繼續掃）
            if excludes.contains(&name.to_string_lossy().to_lowercase()) {
                it.skip_current_dir();
                Node::new(name, parent, Kind::Skipped, depth)
            } else if hidden && !p.hidden {
                it.skip_current_dir();
                continue;
            } else if depth >= p.depth {
                let kind = if dir_has_entries(entry.path()) { Kind::DepthLimit } else { Kind::Dir };
                Node::new(name, parent, kind, depth)
            } else {
                stack.push((id, entry.path().to_path_buf()));
                Node::new(name, parent, Kind::Dir, depth)
            }
        } else {
            if hidden && !p.hidden {
                continue;
            }
            let mut n = Node::new(name, parent, Kind::File, depth);
            n.size = meta.as_ref().map_or(0, |m| m.len());
            n.files = 1;
            n
        };
        if node.kind != Kind::File {
            dirs += 1;
        }
        node.mtime = mtime_of(meta.as_ref());
        nodes.push(node);
        nodes[parent as usize].children.push(id);

        // 更新進度；路徑字串的鎖比較貴，每 256 個項目才更新一次
        let count = prog.count.fetch_add(1, Ordering::Relaxed) + 1;
        if count % 256 == 1 {
            *lock(&prog.current) = entry.path().display().to_string();
        }
    }

    // 由下往上加總大小與檔案數，並找出每個資料夾裡最新的修改時間
    // （節點依先序排列，子孫的索引一定比較大：倒著走到某個節點時，它的子孫都已經算完了）
    let mut newest = vec![0u64; nodes.len()]; // newest[i] = 第 i 個節點底下最新的修改時間
    for i in (1..nodes.len()).rev() {
        if !nodes[i].children.is_empty() {
            nodes[i].mtime = newest[i]; // 有內容的資料夾：用裡面最新的，不用資料夾自己的時間
        }
        let (size, files, mtime, parent) = (nodes[i].size, nodes[i].files, nodes[i].mtime, nodes[i].parent as usize);
        nodes[parent].size = nodes[parent].size.saturating_add(size);
        nodes[parent].files += files;
        newest[parent] = newest[parent].max(mtime);
    }
    if !nodes[0].children.is_empty() {
        nodes[0].mtime = newest[0];
    }
    Ok(Tree { nodes, dirs, truncated })
}

/// 資料夾裡是否至少有一個項目（只讀第一筆，不會整個列出）。讀不到時當成空的。
fn dir_has_entries(path: &Path) -> bool {
    std::fs::read_dir(path).map(|mut r| r.next().is_some()).unwrap_or(false)
}
