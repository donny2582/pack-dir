//! 模糊搜尋（容錯檢索）：容許錯字、同音字、拼音、縮寫、單複數、全形半形與繁簡體的差異。
//!
//! - `icu`：Windows 內建 ICU 的漢字轉拼音、繁轉簡
//! - `text`：把名稱轉成比對用的形式
//! - `algo`：子字串、容錯子字串（Myers）、縮寫（依序出現）
//!
//! 每個查詢詞依序嘗試：完全符合 → 拼音完全符合（同音字／輸入拼音）→ 錯字／近音／縮寫取最高分。
//! 查詢有多個詞（以空白分隔）時，每個詞都要符合，順序不拘。

mod algo;
pub mod icu;
mod text;
#[cfg(test)]
mod tests;

pub use text::{is_han, Forms};

use algo::Pattern;
use icu::CharMap;

/// 符合的方式（排序時越前面越好）
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum How {
    /// 完全符合（不分大小寫、全形半形、繁簡體與分隔符號）
    Exact,
    /// 用漢字查到讀音相同的字
    Homophone,
    /// 用拼音字母查到漢字
    Pinyin,
    /// 讀音相近（拼音差一兩個字母，例如 zh/z、in/ing）
    Near,
    /// 錯字、漏字、多打字
    Typo,
    /// 縮寫：每個字依序出現，例如 tbl → table、bylw → 表一欄位
    Abbr,
}

impl How {
    /// 給前端的代碼（JSON 的 how 欄位；frontend/js/search.js 依它顯示標籤）
    pub fn name(self) -> &'static str {
        match self {
            How::Exact => "exact",
            How::Homophone => "homophone",
            How::Pinyin => "pinyin",
            How::Near => "near",
            How::Typo => "typo",
            How::Abbr => "abbr",
        }
    }
}

/// 一個名稱的比對結果。
pub struct Hit {
    /// 分數（完全符合約 100～113，越高越前面）
    pub score: f32,
    /// 符合的方式（多個詞時取分數最低的那個詞）
    pub how: How,
    /// 是用單數／複數變化查到的
    pub plural: bool,
}

/// 低於這個分數的不算符合
pub const MIN_SCORE: f32 = 55.0;

/// 一個查詢詞的一種寫法（原本的，或單複數變化），以及預先算好的比對資料。
struct Variant {
    /// 這個寫法的比對形式
    f: Forms,
    /// 是單複數變化（分數打 97 折）
    plural: bool,
    /// 字元形式與拼音形式的錯字比對樣式
    pc: Option<Pattern>,
    pp: Option<Pattern>,
    /// 容許的錯字數
    kc: usize,
    kp: usize,
    /// 全部是英數字（可能是在輸入拼音或拼音縮寫）
    latin: bool,
}

/// 查詢中的一個詞（以空白或標點分開）。
struct Token {
    /// 各種寫法；比對時取分數最高的
    variants: Vec<Variant>,
}

/// 編譯好的查詢：建立一次，拿去比對所有名稱。
pub struct Query {
    /// 每個詞都要符合，順序不拘
    tokens: Vec<Token>,
}

/// 一個詞比對的結果：分數、方式、標示的位置（原字串的第幾個字；只在 want 時計算）
type Matched = (f32, How, Vec<u16>);

impl Query {
    /// 查詢字串裡的漢字（先查好拼音再建立 Query）。
    pub fn han_chars(q: &str) -> impl Iterator<Item = char> + '_ {
        q.chars().filter(|&c| is_han(c))
    }

    /// 建立查詢；沒有可以比對的字（例如只有標點符號）時回傳 None。
    /// 以空白與標點符號分成多個詞，例如「表一欄位.csv」→「表一欄位」「csv」，
    /// 這樣「表一欄位_舊版備份.csv」也算兩個詞都完全符合。
    pub fn new(q: &str, chars: &CharMap) -> Option<Query> {
        let mut tokens = Vec::new();
        for word in q.split(|c: char| !text::halfwidth(c).is_alphanumeric()) {
            let variants = variants(word, chars);
            if !variants.is_empty() {
                tokens.push(Token { variants });
            }
        }
        (!tokens.is_empty()).then_some(Query { tokens })
    }

    /// 名稱與查詢的符合程度；任何一個詞不符合就回傳 None。
    pub fn score(&self, n: &Forms) -> Option<Hit> {
        let mut total = 0.0;
        let mut cover = 0usize;
        let mut worst: Option<(f32, How)> = None;
        let mut plural = false;
        for t in &self.tokens {
            let (s, how, v) = t.best(n)?;
            total += s;
            cover += v.f.c.len();
            plural |= v.plural;
            if worst.map_or(true, |w| s < w.0) {
                worst = Some((s, how));
            }
        }
        let avg = total / self.tokens.len() as f32;
        // 查詢占名稱的比例越高越前面（「表一欄位.csv」排在「表一欄位_舊版備份.csv」前面）
        let coverage = (cover as f32 / n.c.len().max(1) as f32).min(1.0);
        let score = avg + 10.0 * coverage;
        (score >= MIN_SCORE).then(|| Hit { score, how: worst.map_or(How::Exact, |w| w.1), plural })
    }

    /// 名稱中符合的字的位置（原字串的第幾個字，已排序、不重複）。
    pub fn highlight(&self, n: &Forms) -> Vec<u16> {
        let mut out: Vec<u16> = Vec::new();
        for t in &self.tokens {
            if let Some((_, _, v)) = t.best(n) {
                if let Some((_, _, pos)) = match_variant(v, n, true) {
                    out.extend(pos);
                }
            }
        }
        out.sort_unstable();
        out.dedup();
        out
    }
}

impl Token {
    /// 各種寫法中分數最高的（單複數變化稍微扣分）。
    fn best<'a>(&'a self, n: &Forms) -> Option<(f32, How, &'a Variant)> {
        let mut best: Option<(f32, How, &Variant)> = None;
        for v in &self.variants {
            if let Some((mut s, how, _)) = match_variant(v, n, false) {
                if v.plural {
                    s *= 0.97;
                }
                if best.as_ref().map_or(true, |b| s > b.0) {
                    best = Some((s, how, v));
                }
            }
        }
        best
    }
}

/// 一個查詢詞的各種寫法：原本的，加上英文的單複數變化。
fn variants(word: &str, chars: &CharMap) -> Vec<Variant> {
    let mut out = Vec::new();
    let mut f = Forms::default();
    f.build(word, chars);
    if f.c.is_empty() {
        return out;
    }
    let lower: String = f.c.iter().collect();
    out.push(make_variant(f, false));

    // 只有 4 個字母以上的英文單字才做單複數變化（太短的字變化後容易配到不相干的名稱）
    if lower.len() >= 4 && lower.bytes().all(|b| b.is_ascii_lowercase()) {
        let mut alt: Vec<String> = Vec::new();
        if let Some(stem) = lower.strip_suffix("ies") {
            alt.push(format!("{stem}y"));
        } else if ["ses", "xes", "zes", "ches", "shes"].iter().any(|s| lower.ends_with(s)) {
            alt.push(lower[..lower.len() - 2].to_string());
        }
        if lower.ends_with('s') && !lower.ends_with("ss") {
            alt.push(lower[..lower.len() - 1].to_string());
        }
        if let Some(stem) = lower.strip_suffix('y') {
            alt.push(format!("{stem}ies"));
        }
        alt.dedup();
        for a in alt {
            let mut f = Forms::default();
            f.build(&a, chars);
            out.push(make_variant(f, true));
        }
    }
    out
}

/// 依寫法的長度決定容許的錯字數，並預先編譯錯字比對要用的樣式。
fn make_variant(f: Forms, plural: bool) -> Variant {
    let latin = f.c.iter().all(|c| c.is_ascii_alphanumeric());
    let lc = f.c.len();
    // 容許的錯字數：漢字一個字的資訊量比英文字母多，所以同樣長度容許得比較少
    let kc = if f.han {
        match lc { 0..=2 => 0, 3..=5 => 1, _ => 2 }
    } else {
        match lc { 0..=3 => 0, 4..=5 => 1, 6..=9 => 2, _ => 3 }
    };
    let kp = match f.p.len() { 0..=3 => 0, 4..=7 => 1, 8..=13 => 2, _ => 3 };
    let pc = if kc > 0 { Pattern::new(&f.c) } else { None };
    let pp = if kp > 0 && (f.han || latin) { Pattern::new(&f.p) } else { None };
    Variant { f, plural, pc, pp, kc, kp, latin }
}

/// 一個查詢詞（的某種寫法）與名稱比對。
fn match_variant(v: &Variant, n: &Forms, want: bool) -> Option<Matched> {
    let q = &v.f;
    let (lc, lp) = (q.c.len(), q.p.len()); // 字元形式、拼音形式的長度
    // 只有要標示時才複製位置（掃描所有名稱時 want = false，省下配置記憶體）
    let pick = |pos: &[u16]| if want { pos.to_vec() } else { Vec::new() };

    // 1. 完全符合
    if let Some(i) = algo::find(&n.c, &n.c_start, &q.c, false) {
        let bonus = if n.c_start[i] { 3.0 } else { 0.0 };
        return Some((100.0 + bonus, How::Exact, pick(&n.c_pos[i..i + lc])));
    }

    // 名稱有漢字，而查詢是漢字（比讀音）或英數字（輸入拼音）時，才比對拼音形式
    let pinyin = n.han && (q.han || (v.latin && lp >= 2));
    let py_how = if q.han { How::Homophone } else { How::Pinyin };

    // 2. 拼音完全符合（必須從一個字的讀音開頭開始）
    if pinyin {
        if let Some(i) = algo::find(&n.p, &n.p_start, &q.p, true) {
            return Some((90.0, py_how, pick(&dedup(&n.p_pos[i..i + lp]))));
        }
    }

    // 3. 錯字、近音、縮寫：都算一次取最高分
    // best = (分數, 方式, 哪一種比對)；第三個值決定之後怎麼算標示位置（0 錯字、1 近音、2 縮寫、3 拼音縮寫）
    let mut best: Option<(f32, How, u8)> = None;
    let mut consider = |s: f32, how: How, which: u8| {
        if best.map_or(true, |b| s > b.0) {
            best = Some((s, how, which));
        }
    };
    if let Some(pc) = &v.pc {
        if let Some(d) = pc.distance(&n.c, v.kc) {
            consider(80.0 - 40.0 * d.max(1) as f32 / pc.len() as f32, How::Typo, 0);
        }
    }
    if pinyin {
        if let Some(pp) = &v.pp {
            if let Some(d) = pp.distance(&n.p, v.kp) {
                let how = if q.han { How::Near } else { How::Pinyin };
                // 基礎分比錯字低：兩者都符合時（例如「表一」對「表二」）標成錯字比較貼切
                consider(74.0 - 40.0 * d.max(1) as f32 / pp.len() as f32, how, 1);
            }
        }
    }
    // 縮寫：每個字都在、只是中間夾了別的字，通常比打錯字更像使用者要找的（explr → explorer）
    let abbr = |norm: f32| 50.0 + 32.0 * norm;
    let mut sub_c = None;
    if lc >= 2 {
        if let Some((norm, pos)) = algo::subsequence(&n.c, &n.c_start, &q.c) {
            if norm >= 0.5 {
                consider(abbr(norm), How::Abbr, 2);
                sub_c = Some(pos);
            }
        }
    }
    // 英文字母對漢字讀音的開頭，例如 bylw → 表一欄位
    let mut sub_p = None;
    if n.han && v.latin && lc >= 2 {
        if let Some((norm, pos)) = algo::subsequence(&n.p, &n.p_start, &q.c) {
            if norm >= 0.5 {
                consider(abbr(norm), How::Abbr, 3);
                sub_p = Some(pos);
            }
        }
    }

    let (s, how, which) = best?;
    let pos = if !want {
        Vec::new()
    } else {
        match which {
            0 => map(&algo::align(&n.c, &q.c), &n.c_pos),
            1 => dedup(&map(&algo::align(&n.p, &q.p), &n.p_pos)),
            2 => map(&sub_c.unwrap_or_default(), &n.c_pos),
            _ => dedup(&map(&sub_p.unwrap_or_default(), &n.p_pos)),
        }
    };
    Some((s, how, pos))
}

/// 比對形式中的索引 → 原字串的第幾個字（透過 c_pos 或 p_pos）。
fn map(idx: &[usize], pos: &[u16]) -> Vec<u16> {
    idx.iter().filter_map(|&i| pos.get(i).copied()).collect()
}

/// 去掉連續重複的位置（拼音形式中，同一個漢字的好幾個字母都指向同一個位置）。
fn dedup(pos: &[u16]) -> Vec<u16> {
    let mut v = pos.to_vec();
    v.dedup();
    v
}
