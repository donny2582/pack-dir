//! 掃描結果：輸出給前端的 JSON，並能用節點 ID 查回實際路徑。

use super::aggregate::aggregate;
use super::{Kind, Node, Tree};
use crate::config::{DISPLAY_LIMIT, MAX_DEPTH};
use crate::util::json_str;
use std::ffi::OsStr;
use std::fmt::Write as _;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Instant;

/// 掃描完成的結果：保留節點（用 ID 查路徑），並預先序列化好給前端的 JSON。
pub struct ScanOutput {
    pub seq: u64,
    pub json: String,
    root: PathBuf,
    pub(super) nodes: Vec<Node>,
    /// 所有名稱裡的漢字都已查好拼音（第一次搜尋時查，之後不必再掃一遍）
    pub(super) han_ready: AtomicBool,
}

impl ScanOutput {
    /// 掃描的根目錄（更新後重新啟動時，用來直接開啟同一個資料夾）。
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// 節點 ID → (實際路徑, 是否為合併節點)。合併節點沒有自己的路徑，改用所在的資料夾。
    pub fn resolve(&self, id: u32) -> Option<(PathBuf, bool)> {
        let node = self.nodes.get(id as usize)?;
        let merged = node.kind == Kind::Merged;
        let target = if merged { node.parent } else { id };
        Some((self.path_of(target)?, merged))
    }

    /// 沿 parent 往上收集名稱，接在根目錄後面組成完整路徑。鏈結異常（過長）時回傳 None。
    fn path_of(&self, id: u32) -> Option<PathBuf> {
        let mut names: Vec<&OsStr> = Vec::new();
        let mut cur = id;
        while cur != 0 {
            let n = self.nodes.get(cur as usize)?;
            names.push(&n.name);
            cur = n.parent;
            if names.len() > MAX_DEPTH + 2 {
                return None;
            }
        }
        let mut p = self.root.clone();
        for name in names.iter().rev() {
            p.push(name);
        }
        Some(p)
    }
}

/// 把掃描好的節點樹整理成 ScanOutput：必要時先合併，再一次產生 /api/result 的 JSON。
/// `started` 是掃描開始的時間，用來算出 elapsedMs。
pub fn build_output(seq: u64, root: &Path, mut tree: Tree, started: Instant) -> ScanOutput {
    // 整個掃描範圍的總大小與檔案數（根目錄就是所有子孫的總和）
    let (total, files) = (tree.nodes[0].size, tree.nodes[0].files);
    let aggregated = aggregate(&mut tree.nodes, DISPLAY_LIMIT);
    // 預先配置字串容量（每個節點的 JSON 大約 56 bytes），減少重新配置
    let mut tj = String::with_capacity(tree.nodes.len().min(DISPLAY_LIMIT * 2) * 56);
    write_node(&mut tj, &tree.nodes, 0);
    let json = format!(
        r#"{{"seq":{seq},"root":{},"truncated":{},"aggregated":{aggregated},"files":{files},"dirs":{},"total":{total},"elapsedMs":{},"tree":{tj}}}"#,
        json_str(&root.display().to_string()),
        tree.truncated,
        tree.dirs,
        started.elapsed().as_millis(),
    );
    ScanOutput { seq, json, root: root.to_path_buf(), nodes: tree.nodes, han_ready: AtomicBool::new(false) }
}

/// 精簡欄位：i=ID, n=名稱, k=種類, s=位元組, f=檔案數, m=合併的項目數, t=修改時間（Unix 秒）, x=無法讀取, c=子節點
fn write_node(out: &mut String, nodes: &[Node], id: u32) {
    let n = &nodes[id as usize];
    let _ = write!(out, r#"{{"i":{id},"n":{},"k":{},"s":{}"#, json_str(&n.name.to_string_lossy()), n.kind as u8, n.size);
    if n.mtime > 0 {
        let _ = write!(out, r#","t":{}"#, n.mtime);
    }
    if n.kind != Kind::File {
        let _ = write!(out, r#","f":{}"#, n.files);
    }
    if n.kind == Kind::Merged {
        let _ = write!(out, r#","m":{}"#, n.merged);
    }
    if n.denied {
        out.push_str(r#","x":1"#);
    }
    // 子節點（被合併掉的不輸出；收合的資料夾 children 已清空，自然不會輸出）
    let mut first = true;
    for &c in &n.children {
        if nodes[c as usize].removed {
            continue;
        }
        out.push_str(if first { r#","c":["# } else { "," });
        first = false;
        write_node(out, nodes, c);
    }
    if !first {
        out.push(']');
    }
    out.push('}');
}
