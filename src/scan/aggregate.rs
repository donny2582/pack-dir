//! 節點太多時的合併策略。

use super::{Kind, Node};
use crate::config::PER_DIR_MAX;
use std::collections::BinaryHeap;
use std::ffi::OsString;

/// 在 `limit` 個節點的預算內「由大到小」展開資料夾：
/// - 每次展開目前最大（位元組最多）的資料夾，讓重要的分支看得比較深；
/// - 子項目太多的資料夾只保留最大的幾個，其餘合併成一顆「其他 N 個較小的項目」；
/// - 預算用完時仍未展開的資料夾，收合成一顆（保留總大小與檔案數）。
///
/// 回傳是否有做任何合併。
pub(super) fn aggregate(nodes: &mut Vec<Node>, limit: usize) -> bool {
    if nodes.len() <= limit {
        return false;
    }

    // expanded[i]：第 i 個資料夾是否已展開（子項目會輸出）
    let mut expanded = vec![false; nodes.len()];
    // 待展開的資料夾，依 (大小, 檔案數) 由大到小取出；第三個值是節點 ID
    let mut heap: BinaryHeap<(u64, u64, u32)> = BinaryHeap::new();
    heap.push((nodes[0].size, nodes[0].files, 0));
    let mut used = 1usize; // 已經用掉的節點預算（根目錄算 1 個）

    while let Some((_, _, id)) = heap.pop() {
        let remaining = limit.saturating_sub(used);
        if remaining < 2 {
            break; // 預算用完
        }
        let idx = id as usize;
        let kids = std::mem::take(&mut nodes[idx].children);
        if kids.is_empty() {
            continue;
        }
        expanded[idx] = true;
        // 這個資料夾最多能放幾個子項目：不超過剩下的預算，也不超過 PER_DIR_MAX
        let cap = remaining.min(PER_DIR_MAX);
        let kept: Vec<u32> = if kids.len() <= cap {
            // 放得下：全部保留
            nodes[idx].children = kids.clone();
            used += kids.len();
            kids
        } else {
            // 放不下：依大小排序，保留最大的 cap - 1 個，其餘合併成 1 個「其他 N 個較小的項目」
            let mut sorted = kids;
            sorted.sort_by(|a, b| nodes[*b as usize].size.cmp(&nodes[*a as usize].size));
            let rest = sorted.split_off(cap - 1);
            let mut m = Node::new(OsString::new(), id, Kind::Merged, nodes[idx].depth as usize + 1);
            for &r in &rest {
                let n = &mut nodes[r as usize];
                n.removed = true;
                m.size = m.size.saturating_add(n.size);
                m.files += n.files;
                m.merged += 1;
                m.mtime = m.mtime.max(n.mtime); // 合併的項目裡最新的修改時間
            }
            let mid = nodes.len() as u32;
            nodes.push(m);
            expanded.push(false);
            let mut children = sorted.clone();
            children.push(mid);
            nodes[idx].children = children;
            used += cap;
            sorted
        };
        // 保留下來、有內容的子資料夾放進佇列，等著依大小輪到它展開
        for c in kept {
            let n = &nodes[c as usize];
            if n.kind == Kind::Dir && !n.children.is_empty() {
                heap.push((n.size, n.files, c));
            }
        }
    }

    // 預算用完時還沒輪到的資料夾：收合成一顆圓（大小與檔案數仍是完整的總和）
    for (i, n) in nodes.iter_mut().enumerate() {
        if n.kind == Kind::Dir && !n.children.is_empty() && !expanded.get(i).copied().unwrap_or(false) {
            n.kind = Kind::Collapsed;
            n.children.clear();
        }
    }
    true
}
