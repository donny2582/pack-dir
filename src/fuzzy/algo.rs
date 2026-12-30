//! 比對演算法：子字串、容許錯字的子字串（Myers 位元平行演算法）、依序出現（縮寫）。

/// 在 text 中找 pat，優先選從「詞首」開始的位置；only_start 時只接受詞首。回傳起點。
pub fn find(text: &[char], starts: &[bool], pat: &[char], only_start: bool) -> Option<usize> {
    let (n, m) = (text.len(), pat.len());
    if m == 0 || m > n {
        return None;
    }
    let mut first = None;
    for i in 0..=n - m {
        if text[i..i + m] == *pat {
            if starts[i] {
                return Some(i);
            }
            if !only_start {
                first.get_or_insert(i);
            }
        }
    }
    first
}

/// 編譯好的樣式，用來快速算出「樣式與 text 中最接近的子字串」的編輯距離。
pub struct Pattern {
    /// 樣式長度（≤ 64，剛好放進一個 u64 的位元）
    m: usize,
    /// 每個 ASCII 字元在樣式中出現位置的位元遮罩（第 i 位元 = 樣式第 i 個字是它）
    ascii: [u64; 128],
    /// 非 ASCII 字元（例如漢字）的位元遮罩，依字元排序以便二分搜尋
    other: Vec<(char, u64)>,
}

impl Pattern {
    /// 樣式最多 64 個字（超過的部分不列入錯字比對）。
    pub fn new(pat: &[char]) -> Option<Self> {
        let pat = &pat[..pat.len().min(64)];
        if pat.is_empty() {
            return None;
        }
        let mut p = Pattern { m: pat.len(), ascii: [0; 128], other: Vec::new() };
        for (i, &c) in pat.iter().enumerate() {
            let bit = 1u64 << i;
            if (c as u32) < 128 {
                p.ascii[c as usize] |= bit;
            } else if let Some(e) = p.other.iter_mut().find(|e| e.0 == c) {
                e.1 |= bit;
            } else {
                p.other.push((c, bit));
            }
        }
        p.other.sort_unstable_by_key(|e| e.0);
        Some(p)
    }

    /// 樣式長度（計算分數時用：錯字數 ÷ 長度）
    pub fn len(&self) -> usize {
        self.m
    }

    /// 字元 c 在樣式中出現位置的位元遮罩；沒出現過是 0。
    fn eq(&self, c: char) -> u64 {
        if (c as u32) < 128 {
            self.ascii[c as usize]
        } else {
            self.other.binary_search_by_key(&c, |e| e.0).map_or(0, |i| self.other[i].1)
        }
    }

    /// text 中任一子字串與樣式的最小編輯距離（插入、刪除、替換各算 1）；大於 k 時回傳 None。
    /// Myers (1999) / Hyyrö 的位元平行演算法，每個字元只要幾個位元運算。
    pub fn distance(&self, text: &[char], k: usize) -> Option<usize> {
        let m = self.m;
        if m > text.len() + k {
            return None; // text 太短，光是補字就超過 k
        }
        // 把動態規劃表的一整欄壓進位元：pv／mv 的第 i 位元代表第 i 列和上一列的差是 +1／-1。
        // score 追蹤最後一列（整個樣式）的編輯距離，best 是掃過的所有位置中最小的。
        let hi = 1u64 << (m - 1);
        let (mut pv, mut mv) = (!0u64, 0u64);
        let (mut score, mut best) = (m, m);
        for &c in text {
            let eq = self.eq(c);
            let xv = eq | mv;
            let xh = ((eq & pv).wrapping_add(pv) ^ pv) | eq;
            let mut ph = mv | !(xh | pv);
            let mut mh = pv & xh;
            if ph & hi != 0 {
                score += 1;
            } else if mh & hi != 0 {
                score -= 1;
            }
            // 搜尋子字串：text 的起點不計成本，所以移位後最低位元補 0
            ph <<= 1;
            mh <<= 1;
            pv = mh | !(xv | ph);
            mv = ph & xv;
            best = best.min(score);
        }
        (best <= k).then_some(best)
    }
}

/// 找出與 pat 最接近的子字串，回傳 text 中「與樣式相同的字」的位置（用來標示）。
/// 只對最後顯示的結果執行，所以用一般的動態規劃即可。
pub fn align(text: &[char], pat: &[char]) -> Vec<usize> {
    let (n, m) = (text.len(), pat.len().min(64));
    if n == 0 || m == 0 || n > 4096 {
        return Vec::new();
    }
    // d[i * w + j] = 樣式前 i 個字與「text 中結束在 j 的子字串」的最小編輯距離。
    // 第 0 列全是 0：子字串可以從 text 的任何位置開始，不算成本。
    let w = n + 1;
    let mut d = vec![0u16; (m + 1) * w];
    for i in 1..=m {
        d[i * w] = i as u16;
        for j in 1..=n {
            let sub = d[(i - 1) * w + j - 1] + u16::from(pat[i - 1] != text[j - 1]);
            let del = d[(i - 1) * w + j] + 1;
            let ins = d[i * w + j - 1] + 1;
            d[i * w + j] = sub.min(del).min(ins);
        }
    }
    // 從最後一列距離最小的位置往回走，記下「對角線且字相同」的位置
    let mut j = (1..=n).min_by_key(|&j| d[m * w + j]).unwrap_or(n);
    let mut i = m;
    let mut out = Vec::new();
    while i > 0 && j > 0 {
        let cur = d[i * w + j];
        let same = pat[i - 1] == text[j - 1];
        if cur == d[(i - 1) * w + j - 1] + u16::from(!same) {
            // 對角線：相同（記下來）或替換
            if same {
                out.push(j - 1);
            }
            i -= 1;
            j -= 1;
        } else if cur == d[(i - 1) * w + j] + 1 {
            i -= 1; // 樣式多出來的字（text 少打了）
        } else {
            j -= 1; // text 多出來的字
        }
    }
    out.reverse();
    out
}

/// pat 的每個字依序出現在 text 中（中間可以跳過字），例如「tbl」→「table」、「bylw」→「biao yi lan wei」。
/// 回傳 0～1 的緊湊程度分數（落在詞首、連續出現的分數高）與位置。
pub fn subsequence(text: &[char], starts: &[bool], pat: &[char]) -> Option<(f32, Vec<usize>)> {
    let (n, m) = (text.len(), pat.len());
    if m < 2 || m > n || m > 64 {
        return None;
    }
    // latest[k]：pat[k] 最晚可以落在哪裡（後面的字還排得下）。從後往前配對一次就知道；配不完代表不符合。
    let mut latest = [0usize; 64];
    let mut k = m;
    for j in (0..n).rev() {
        if text[j] == pat[k - 1] {
            k -= 1;
            latest[k] = j;
            if k == 0 {
                break;
            }
        }
    }
    if k > 0 {
        return None;
    }
    // 往前找到最早的結尾，再往回找最晚的起點，得到最短的範圍
    let mut pi = 0;
    let mut end = 0;
    for (j, &c) in text.iter().enumerate() {
        if c == pat[pi] {
            pi += 1;
            if pi == m {
                end = j;
                break;
            }
        }
    }
    let mut start = end;
    let mut pi = m;
    for j in (0..=end).rev() {
        if text[j] == pat[pi - 1] {
            pi -= 1;
            if pi == 0 {
                start = j;
                break;
            }
        }
    }
    // 由前往後配對；同一個字稍後若落在詞首（且剩下的字還排得下）就優先選詞首
    let mut pos: Vec<usize> = Vec::with_capacity(m);
    let mut j = start;
    for (k, &c) in pat.iter().enumerate() {
        let mut pick = None;
        let mut t = j;
        while t <= latest[k] {
            if text[t] == c {
                pick.get_or_insert(t);
                if starts[t] || (k > 0 && pos.last() == Some(&(t - 1))) {
                    pick = Some(t);
                    break;
                }
                if t > j + 12 {
                    break;
                }
            }
            t += 1;
        }
        let p = pick?;
        pos.push(p);
        j = p + 1;
    }
    // 計分：每個字 1 分；落在詞首 +1；緊接著上一個字 +0.8；
    // 不在詞首又跳過了字則扣分（跳越多扣越多，最多算 6 個字）。滿分是每個字 2 分。
    let mut s = 0.0f32;
    for (k, &p) in pos.iter().enumerate() {
        let mut v = 1.0;
        if starts[p] {
            v += 1.0;
        }
        if k > 0 {
            let q = pos[k - 1];
            if p == q + 1 {
                v += 0.8;
            } else if !starts[p] {
                let gap = (p - q - 1).min(6) as f32;
                v -= 0.3 + gap * 0.15;
            }
        }
        s += v;
    }
    Some(((s / (m as f32 * 2.0)).clamp(0.0, 1.0), pos))
}
