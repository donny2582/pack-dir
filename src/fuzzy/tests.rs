//! 模糊搜尋的測試（需要 Windows 內建的 ICU）。執行：cargo test

use super::*;
use std::collections::HashSet;

/// 用查詢 q 比對一個名稱，回傳 (分數, 方式, 是否為單複數變化, 標示的位置)；不符合時是 None。
fn run(q: &str, name: &str) -> Option<(f32, How, bool, Vec<u16>)> {
    let mut chars = icu::cache();
    let need: HashSet<char> = q.chars().chain(name.chars()).filter(|&c| is_han(c)).collect();
    icu::fill(&mut chars, need);
    let query = Query::new(q, &chars)?;
    let mut f = Forms::default();
    f.build(name, &chars);
    let h = query.score(&f)?;
    Some((h.score, h.how, h.plural, query.highlight(&f)))
}

/// 只看符合的方式。
fn how(q: &str, name: &str) -> Option<How> {
    run(q, name).map(|r| r.1)
}

#[test]
fn exact_ignores_case_width_separators_and_script() {
    assert_eq!(how("表一欄位.csv", "表一欄位.csv"), Some(How::Exact));
    assert_eq!(how("表一欄位csv", "表一欄位.csv"), Some(How::Exact));
    assert_eq!(how("ＣＳＶ", "表一欄位.csv"), Some(How::Exact));
    assert_eq!(how("栏位", "表一欄位.csv"), Some(How::Exact)); // 簡體查繁體
    assert_eq!(how("STAT", "Stat2601-2610T2_20261116_age.csv"), Some(How::Exact));
}

#[test]
fn homophones_and_pinyin() {
    assert_eq!(how("表依欄未", "表一欄位.csv"), Some(How::Homophone));
    assert_eq!(how("表一攔位", "表一欄位.csv"), Some(How::Homophone));
    assert_eq!(how("biaoyi", "表一欄位.csv"), Some(How::Pinyin));
    assert_eq!(how("biao yi lan wei", "表一欄位.csv"), Some(How::Pinyin));
    // 拼音要從一個字的讀音開頭開始，不能從中間（iao 是「表」的一部分）
    assert_ne!(how("iaoyi", "表一欄位.csv"), Some(How::Pinyin));
}

#[test]
fn abbreviations() {
    assert_eq!(how("bylw", "表一欄位.csv"), Some(How::Abbr));
    assert_eq!(how("tbl", "table_list.txt"), Some(How::Abbr));
    assert_eq!(how("表欄", "表一欄位.csv"), Some(How::Abbr));
    // 縮寫（字都在）應排在只差一個字的錯字前面
    let abbr = run("explr", "explorer.exe").unwrap();
    let typo = run("explr", "expsrv.dll").unwrap();
    assert!(abbr.0 > typo.0, "{} {}", abbr.0, typo.0);
}

#[test]
fn typos() {
    assert_eq!(how("monthy reprot", "monthly_report.xlsx"), Some(How::Typo));
    assert_eq!(how("accidnet", "Accident_2026.csv"), Some(How::Typo));
    assert_eq!(how("表一欄位", "表二欄位.csv"), Some(How::Typo));
    // 好幾個字不同、但讀音接近（zh/z、eng/en）
    assert_eq!(how("張三風", "臧三分.txt"), Some(How::Near));
}

#[test]
fn singular_plural() {
    let r = run("reports", "report_2024.pdf").expect("reports → report");
    assert!(r.2, "應標記為單複數變化");
    assert!(run("categories", "category_list.txt").is_some());
    assert!(run("category", "Categories.txt").is_some());
}

#[test]
fn no_false_matches() {
    assert_eq!(how("表三", "表一欄位.csv"), None);
    assert_eq!(how("xyz", "表一欄位.csv"), None);
    assert_eq!(how("csv", "README.md"), None);
}

#[test]
fn ranking() {
    for q in ["表一欄位", "表一欄位.csv"] {
        let exact = run(q, "表一欄位.csv").unwrap().0;
        let longer = run(q, "表一欄位_舊版備份.csv").unwrap().0;
        let typo = run(q, "表二欄位.csv").unwrap().0;
        assert!(exact > longer && longer > typo, "{q}: {exact} {longer} {typo}");
    }
    // 以標點分開的每個詞都完全符合
    assert_eq!(how("表一欄位.csv", "表一欄位_舊版備份.csv"), Some(How::Exact));
}

#[test]
fn highlight_positions() {
    assert_eq!(run("欄位", "表一欄位.csv").unwrap().3, vec![2, 3]);
    assert_eq!(run("bylw", "表一欄位.csv").unwrap().3, vec![0, 1, 2, 3]);
    assert_eq!(run("表依欄未", "表一欄位.csv").unwrap().3, vec![0, 1, 2, 3]);
}
