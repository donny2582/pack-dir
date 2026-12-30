//! 在掃描結果中模糊搜尋，包括被合併或收合、圖上沒有單獨顯示的項目。

use super::output::ScanOutput;
use super::{Kind, Node};
use crate::config::MAX_DEPTH;
use crate::fuzzy::icu::{self, CharMap};
use crate::fuzzy::{is_han, Forms, How, Query};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::ops::Range;
use std::sync::atomic::Ordering;
use std::time::Instant;

/// 最多回傳幾筆（依符合程度排序）
pub const MAX_RESULTS: usize = 60;

impl ScanOutput {
    /// 在 scope 這個資料夾底下（不含它自己）搜尋檔案與資料夾的名稱。
    pub fn search(&self, q: &str, scope: u32) -> Result<Value, String> {
        let started = Instant::now();
        let nodes = &self.nodes;
        let scope = match nodes.get(scope as usize) {
            Some(n) if n.kind != Kind::File && n.kind != Kind::Merged => scope,
            _ => 0,
        };
        let range = subtree(nodes, scope);

        // 先把會用到的漢字一次查好拼音與簡體字（名稱裡的漢字只在第一次搜尋時查）
        let mut chars = icu::cache();
        if icu::available() {
            let mut need: HashSet<char> = Query::han_chars(q).filter(|c| !chars.contains_key(c)).collect();
            if !self.han_ready.load(Ordering::Relaxed) {
                for n in nodes.iter().filter(|n| n.kind != Kind::Merged) {
                    need.extend(n.name.to_string_lossy().chars().filter(|c| is_han(*c) && !chars.contains_key(c)));
                }
            }
            if !need.is_empty() {
                icu::fill(&mut chars, need);
            }
            self.han_ready.store(true, Ordering::Relaxed);
        }
        let query = Query::new(q, &chars).ok_or(crate::i18n::tr("請輸入要搜尋的文字（標點符號不列入比對）", "Enter something to search for (punctuation is ignored)"))?;

        let mut hits = score_all(nodes, range, &query, &chars);
        let total = hits.len();
        hits.sort_by(|a, b| {
            let (na, nb) = (&nodes[a.3 as usize], &nodes[b.3 as usize]);
            b.0.total_cmp(&a.0)
                .then(a.1.cmp(&b.1))
                .then(na.name.len().cmp(&nb.name.len()))
                .then(nb.size.cmp(&na.size))
        });
        hits.truncate(MAX_RESULTS);

        let mut forms = Forms::default();
        let results: Vec<Value> = hits
            .iter()
            .map(|&(score, how, plural, id)| {
                let n = &nodes[id as usize];
                let name = n.name.to_string_lossy();
                forms.build(&name, &chars);
                let (vis, hid) = self.anchor(id);
                json!({
                    "i": id,
                    "n": name,
                    "k": n.kind as u8,
                    "s": n.size,
                    "f": n.files,
                    "dir": self.rel_dir(id),
                    "score": (score * 10.0).round() / 10.0,
                    "how": how.name(),
                    "pl": plural,
                    "hl": ranges(&query.highlight(&forms)),
                    "vis": vis,
                    "hid": hid,
                })
            })
            .collect();
        drop(chars);

        Ok(json!({
            "q": q,
            "scope": { "i": scope, "n": nodes[scope as usize].name.to_string_lossy() },
            "total": total,
            "results": results,
            "pinyin": icu::available(),
            "ms": started.elapsed().as_millis() as u64,
        }))
    }

    /// 圖上代表這個項目的節點：通常是自己；被合併時是那顆「其他 N 個較小的項目」，
    /// 在收合的資料夾裡時是那個資料夾。第二個值說明原因。
    fn anchor(&self, id: u32) -> (u32, Option<&'static str>) {
        let nodes = &self.nodes;
        let mut chain = Vec::new();
        let mut cur = id;
        while cur != 0 && (cur as usize) < nodes.len() && chain.len() <= MAX_DEPTH + 2 {
            chain.push(cur);
            cur = nodes[cur as usize].parent;
        }
        // 從根往下找第一個沒有畫出來的祖先
        for &c in chain.iter().rev() {
            let n = &nodes[c as usize];
            if n.removed {
                let parent = &nodes[n.parent as usize];
                let merged = parent.children.iter().copied().find(|&k| nodes[k as usize].kind == Kind::Merged);
                return (merged.unwrap_or(n.parent), Some("merged"));
            }
            if c != id && n.kind == Kind::Collapsed {
                return (c, Some("collapsed"));
            }
        }
        (id, None)
    }

    /// 所在資料夾相對於掃描根目錄的路徑（在根目錄底下時是空字串）。
    fn rel_dir(&self, id: u32) -> String {
        let nodes = &self.nodes;
        let mut names = Vec::new();
        let mut cur = nodes[id as usize].parent;
        while cur != 0 && (cur as usize) < nodes.len() && names.len() <= MAX_DEPTH + 2 {
            names.push(nodes[cur as usize].name.to_string_lossy());
            cur = nodes[cur as usize].parent;
        }
        names.reverse();
        names.join("\\")
    }
}

/// 一筆符合的項目：(分數, 方式, 是否為單複數變化, 節點 ID)
type ScoredHit = (f32, How, bool, u32);

/// 比對範圍內所有節點的名稱。項目多時分給多個執行緒（每個執行緒負責連續的一段）。
fn score_all(nodes: &[Node], range: Range<usize>, query: &Query, chars: &CharMap) -> Vec<ScoredHit> {
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get()).min(8);
    if threads <= 1 || range.len() < PARALLEL_MIN {
        return score_range(nodes, range, query, chars);
    }
    let step = range.len().div_ceil(threads);
    let parts: Vec<Range<usize>> =
        (0..threads).map(|t| range.start + t * step..(range.start + (t + 1) * step).min(range.end)).collect();
    std::thread::scope(|s| {
        let mut out = Vec::new();
        let mut handles = Vec::new();
        for part in parts {
            // 開不了執行緒（系統資源不足）就在目前的執行緒做
            match std::thread::Builder::new().spawn_scoped(s, {
                let part = part.clone();
                move || score_range(nodes, part, query, chars)
            }) {
                Ok(h) => handles.push(h),
                Err(_) => out.extend(score_range(nodes, part, query, chars)),
            }
        }
        for h in handles {
            out.extend(h.join().unwrap_or_default());
        }
        out
    })
}

/// 少於這個數量的項目就不分執行緒
const PARALLEL_MIN: usize = 20_000;

/// 比對 nodes 裡 range 這一段的每個節點，回傳符合的項目與分數（一條執行緒負責一段）
fn score_range(nodes: &[Node], range: Range<usize>, query: &Query, chars: &CharMap) -> Vec<ScoredHit> {
    let mut forms = Forms::default();
    let mut hits = Vec::new();
    for i in range {
        let n = &nodes[i];
        if n.kind == Kind::Merged {
            continue;
        }
        forms.build(&n.name.to_string_lossy(), chars);
        if let Some(h) = query.score(&forms) {
            hits.push((h.score, h.how, h.plural, i as u32));
        }
    }
    hits
}

/// scope 的所有子孫在陣列中的範圍。節點依先序排列，所以子孫是連續的一段；
/// 合併時新增的節點都接在陣列最後面，碰到就停。
fn subtree(nodes: &[Node], scope: u32) -> Range<usize> {
    let s = scope as usize;
    if s == 0 {
        return 1..nodes.len();
    }
    let depth = nodes[s].depth;
    let mut end = s + 1;
    while end < nodes.len() && nodes[end].kind != Kind::Merged && nodes[end].depth > depth {
        end += 1;
    }
    s + 1..end
}

/// 排序過的位置 → 連續的區段 [起點, 終點)。
fn ranges(pos: &[u16]) -> Vec<[u16; 2]> {
    let mut out: Vec<[u16; 2]> = Vec::new();
    for &p in pos {
        match out.last_mut() {
            Some(r) if r[1] == p => r[1] = p + 1,
            _ => out.push([p, p + 1]),
        }
    }
    out
}
