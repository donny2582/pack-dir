//! 把名稱轉成比對用的形式：小寫、全形轉半形、繁轉簡、去掉分隔符號，另外產生拼音形式。

use super::icu::CharMap;

/// 一段文字的比對形式。`*_pos` 記錄每個字元來自原字串的第幾個字（用來標示符合的部分）。
#[derive(Default)]
pub struct Forms {
    /// 字元形式，例如「表一欄位.csv」→「表一栏位csv」
    pub c: Vec<char>,
    pub c_pos: Vec<u16>,
    /// 是否為一個「詞」的開頭：每個漢字、英數字詞首、駝峰式的大寫字母、數字與文字的交界
    pub c_start: Vec<bool>,
    /// 拼音形式：漢字換成不含聲調的拼音，例如「表一欄位.csv」→「biaoyilanweicsv」
    pub p: Vec<char>,
    pub p_pos: Vec<u16>,
    pub p_start: Vec<bool>,
    /// 是否含有漢字
    pub han: bool,
}

/// 字元的種類，用來判斷「詞首」（例如小寫接大寫 = 駝峰式的新詞）。
#[derive(Clone, Copy, PartialEq, Eq)]
enum Class {
    /// 分隔符號（空白、標點等非英數字），或字串開頭
    Sep,
    /// 小寫字母
    Lower,
    /// 大寫字母
    Upper,
    /// 數字
    Digit,
    /// 漢字
    Han,
    /// 其他文字（例如日文假名、沒有大小寫的字母）
    Other,
}

/// 是否為漢字（中日韓統一表意文字，包含擴充 A～H 區與相容表意文字）。
pub fn is_han(c: char) -> bool {
    matches!(c as u32,
        0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0x20000..=0x2FA1F | 0x30000..=0x323AF)
}

/// 全形英數字與符號轉成半形，全形空白轉成一般空白。
pub fn halfwidth(c: char) -> char {
    match c as u32 {
        0xFF01..=0xFF5E => char::from_u32(c as u32 - 0xFEE0).unwrap_or(c),
        0x3000 => ' ',
        _ => c,
    }
}

impl Forms {
    /// 清空內容但保留已配置的記憶體。
    fn clear(&mut self) {
        self.c.clear();
        self.c_pos.clear();
        self.c_start.clear();
        self.p.clear();
        self.p_pos.clear();
        self.p_start.clear();
        self.han = false;
    }

    /// 重新填入 s 的比對形式（重複使用同一個 Forms，不必每個名稱都配置記憶體）。
    pub fn build(&mut self, s: &str, chars: &CharMap) {
        self.clear();
        let mut prev = Class::Sep;
        for (i, raw) in s.chars().enumerate() {
            let pos = i.min(u16::MAX as usize) as u16; // 這個字在原字串中是第幾個字
            let ch = halfwidth(raw);
            // 空白與標點不參與比對，但會讓下一個字成為詞首
            if !ch.is_alphanumeric() {
                prev = Class::Sep;
                continue;
            }
            let class = if is_han(ch) {
                Class::Han
            } else if ch.is_numeric() {
                Class::Digit
            } else if ch.is_lowercase() {
                Class::Lower
            } else if ch.is_uppercase() {
                Class::Upper
            } else {
                Class::Other
            };
            // 是否為詞首：分隔符號之後、每個漢字（及漢字之後的字）、小寫接大寫、數字與文字的交界
            let start = match (prev, class) {
                (Class::Sep, _) | (_, Class::Han) | (Class::Han, _) => true,
                (Class::Lower, Class::Upper) => true,
                (Class::Digit, c) => c != Class::Digit,
                (_, Class::Digit) => true,
                _ => false,
            };
            prev = class;

            if class == Class::Han {
                // 漢字：字元形式放簡體字；拼音形式放拼音（每個字母都指回同一個漢字的位置）
                self.han = true;
                let info = chars.get(&ch);
                let simp = info.map_or(ch, |x| x.simp);
                self.c.push(simp);
                self.c_pos.push(pos);
                self.c_start.push(true);
                match info.and_then(|x| x.py.as_deref()) {
                    Some(py) => {
                        for (k, b) in py.chars().enumerate() {
                            self.p.push(b);
                            self.p_pos.push(pos);
                            self.p_start.push(k == 0);
                        }
                    }
                    None => {
                        self.p.push(simp);
                        self.p_pos.push(pos);
                        self.p_start.push(true);
                    }
                }
            } else {
                // 其他字：轉小寫（少數字母會變成兩個字，例如 İ），兩種形式都一樣
                for (k, lc) in ch.to_lowercase().enumerate() {
                    let st = start && k == 0;
                    self.c.push(lc);
                    self.c_pos.push(pos);
                    self.c_start.push(st);
                    self.p.push(lc);
                    self.p_pos.push(pos);
                    self.p_start.push(st);
                }
            }
        }
    }
}
