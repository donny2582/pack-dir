# 深潛 DeepDive（circle_viz）：資料夾圓圈架構圖

Windows 專用、離線運作的單檔工具（約 1 MB）。以 D3.js Circle Packing 把資料夾畫成圓圈圖，依副檔名配色。
畫面上的名稱是「深潛 DeepDive」；exe 檔名、設定檔位置（`%APPDATA%\CircleViz`）與 repo 名稱仍是原本的 `circle_viz`／`pack-dir`。
平常完全不連網路；只有在版本視窗按下「檢查 GitHub 上的版本」或安裝某個版本時，才會連到 GitHub。

[English README（README.en.md）](README.en.md)

作者：XiangYun · 原始碼：<https://github.com/donny2582/pack-dir> · [下載最新版](https://github.com/donny2582/pack-dir/releases/latest) · 授權：[PolyForm Noncommercial 1.0.0](#license)（非商業）

## <a id="toc"></a>目錄

- [下載、更新與退版](#download)
- [編譯](#build)
- [專案結構](#structure)
- [更換 exe 圖示](#icon)
- [使用](#usage)
  - [模糊搜尋](#search)
- [檔案總管右鍵選單](#context-menu)
- [版本號](#version)
- [授權](#license)
- [支持作者，一起來做公益](#support)
- [程式架構與資料結構](#arch)
  - [1. 整體運作流程](#flow)
  - [2. 後端模組（src/）](#backend)：
    [main](#be-main) · [config](#be-config) · [cli](#be-cli) · [settings](#be-settings) · [app](#be-app) ·
    [scan](#be-scan) · [fuzzy](#be-fuzzy) · [server](#be-server) · [api](#be-api) · [web](#be-web) ·
    [shell](#be-shell) · [win](#be-win) · [util](#be-util) · [build.rs 與圖示](#be-build) · [更新與發佈腳本](#be-tools) · [版本視窗](#be-update) · [i18n](#be-i18n)
  - [3. HTTP API](#api)
  - [4. 資料格式](#formats)：
    [掃描結果](#fmt-result) · [節點種類](#fmt-kind) · [設定檔](#fmt-settings) · [搜尋結果](#fmt-search)
  - [5. 前端模組（frontend/）](#frontend)：
    [state.js](#fe-state) · [各模組的函式](#fe-modules) · [畫面圖層](#fe-layers)
  - [6. 安全機制](#security)
  - [7. 自動結束的規則](#lifecycle)
  - [8. 常見修改要動哪裡](#howto)

## <a id="download"></a>下載、更新與退版

**下載**：到 [Releases](https://github.com/donny2582/pack-dir/releases) 下載 `circle_viz.exe`，放到任何資料夾（例如 `C:\Tools\circle_viz\`）就能用，不需要安裝。
想在資料夾上按右鍵開啟，在 exe 所在的位置執行一次 `circle_viz.exe --install`（見〈[檔案總管右鍵選單](#context-menu)〉）。

**更新或退回舊版（程式內，v0.2.0 起）**：

1. 點畫面右上角的版本號（下面一行是「author: XiangYun」），開啟版本視窗。
2. 按「檢查 GitHub 上的版本」，列出 GitHub 上的所有版本（最新的在最上面，目前使用的版本會標示出來）。
3. 比目前新的版本按「更新到這版」，比較舊的按「退回這版」；確認後會下載、驗證 SHA-256，並取代目前的 exe。
   想先看某一版改了什麼，按「在 GitHub 查看」；視窗上方也有「在 GitHub 上查看所有版本」的連結。
4. 按「立即重新啟動」改用新安裝的版本（會開啟同一個資料夾）；或之後關掉分頁，下次開啟時就是新版本。

被取代的舊 exe 會先改名成 `circle_viz.old.exe`（正在執行的 exe 無法直接覆蓋），下次啟動時自動刪除。
exe 放在需要系統管理員權限的位置（例如 Program Files）時無法替換，請放在一般資料夾。

**用腳本更新或退回舊版**（v0.1.0 沒有版本視窗時，或想用命令列）：執行 `tools\update.cmd`（或 `tools\update.ps1`）。它會列出 GitHub 上所有版本，輸入編號就會下載並取代目前的 exe：

```
目前安裝：v0.1.0　位置：C:\...\dist\circle_viz.exe
可用的版本：
  [1] v0.2.0     2027-01-15 （最新）
  [2] v0.1.0     2026-12-30 （目前安裝）
輸入要安裝的版本編號（Enter = 最新版，q = 取消）:
```

```powershell
.\tools\update.ps1                    # 顯示清單、輸入編號（選比較舊的版本就是退版）
.\tools\update.ps1 -List              # 只列出版本
.\tools\update.ps1 -Version v0.1.0    # 直接安裝指定版本
.\tools\update.ps1 -Target C:\Tools\circle_viz\circle_viz.exe   # 指定要更新哪一個 exe
```

- 這個腳本與 exe 是分開的：用腳本時 exe 本身不會連網路。
- 下載後會比對 GitHub 提供的檔案大小與 SHA-256，不符就取消，不會換掉原本的 exe。
- 程式正在執行時無法取代，請先關掉它的瀏覽器分頁（約 5 秒後程式會自動結束）。
- 沒有指定 `-Target` 時，依序找「和腳本同一個資料夾的 circle_viz.exe」、「`..\dist\circle_viz.exe`」。
- 如果 PowerShell 擋下腳本（執行原則），用 `update.cmd`，或執行 `powershell -ExecutionPolicy Bypass -File tools\update.ps1`。

[↑ 回到目錄](#toc)

## <a id="build"></a>編譯

需要 Rust（目前使用 GNU 工具鏈 `stable-x86_64-pc-windows-gnu`，不需要 Visual Studio Build Tools）。

```powershell
New-Item -ItemType Directory -Force assets
Invoke-WebRequest https://d3js.org/d3.v7.min.js -OutFile assets\d3.v7.min.js
cargo build --release
```

產出：`target\release\circle_viz.exe`（單一檔案；前端、D3.js 與圖示都已內嵌，只依賴 Windows 內建的 DLL）。

> `Cargo.lock` 把 `windows-sys` 固定在 0.59：0.61 起在 GNU 工具鏈上需要額外的 `dlltool.exe`。
> 請不要執行不帶參數的 `cargo update`；若不小心更新了，執行 `cargo update -p windows-sys --precise 0.59.0`。

[↑ 回到目錄](#toc)

## <a id="structure"></a>專案結構

各模組的資料結構、函式與資料格式，詳見文末的〈[程式架構與資料結構](#arch)〉。

```
src/
  main.rs          進入點：解析參數、啟動伺服器、開瀏覽器
  config.rs        可調整的常數（預設深度、節點上限、逾時秒數…）
  cli.rs           命令列參數與路徑整理（處理 "C:\資料夾\" 這類引號問題）
  settings.rs      使用者設定（%APPDATA%\CircleViz\settings.json）
  i18n.rs          後端訊息、訊息視窗與右鍵選單的語言（tr()、trf!；跟著網頁的介面語言）
  app.rs           程式狀態：掃描工作、分頁心跳與自動結束
  scan/mod.rs      走訪資料夾、建立節點樹
  scan/aggregate.rs  節點太多時依大小優先展開、合併、收合
  scan/output.rs   輸出前端用的 JSON、用節點 ID 查回路徑
  scan/search.rs   在掃描結果中搜尋（含合併／收合、圖上沒有單獨顯示的項目）
  update.rs        版本視窗：列出 GitHub 上的版本、下載驗證、替換 exe、重新啟動
  net.rs           版本視窗用的 HTTPS 下載（WinHTTP）與 SHA-256（CNG）
  fuzzy/mod.rs     模糊比對：各種比對方式與評分
  fuzzy/text.rs    名稱正規化（大小寫、全形半形、繁轉簡、拼音形式）
  fuzzy/algo.rs    子字串、容錯子字串（Myers 演算法）、縮寫
  fuzzy/icu.rs     呼叫 Windows 內建的 ICU：漢字轉拼音、繁轉簡
  fuzzy/tests.rs   模糊比對的測試（cargo test）
  server.rs        HTTP：Host／token 檢查與路由
  api.rs           各個 /api/* 的處理函式
  web.rs           內嵌的前端檔案清單（新增前端檔案時要在這裡登記）
  shell.rs         檔案總管整合：反白顯示、右鍵選單、常用資料夾
  win.rs           Win32 API 宣告
  util.rs          共用小工具
frontend/
  index.html  style.css
  js/main.js       進入點與事件綁定
  js/state.js      全域狀態與常數
  js/util.js       DOM／格式化／API／提示訊息
  js/colors.js     副檔名配色、開啟前確認的副檔名
  js/lifecycle.js  心跳與關閉分頁通知
  js/setup.js      設定畫面與掃描進度
  js/browser.js    資料夾瀏覽器對話框
  js/viz.js        圓圈圖版面、繪製、縮放、標籤
  js/interact.js   滑鼠命中測試、提示框、左右鍵動作
  js/chrome.js     路徑列、統計、圖例
  js/filter.js     篩選：圖例的副檔名＋時間範圍、滑鼠預覽、哪些圓符合、資料夾水溫
  js/timeline.js   時間模式：圖例上的「時間」開關、下方的海底剖面時間軸
  js/search.js     搜尋框、結果對話框、定位標示
  js/version.js    版本視窗：更新或退回舊版
  js/info.js       按一下選取、資訊卡（開啟／在檔案總管中顯示／複製路徑）
  js/display.js    「Aa」顯示設定：外觀主題、文字大小
  js/dialog.js     確認框（取代瀏覽器的 confirm()）
  js/help.js       操作說明（右上角的「?」或按 ?）：畫面與滑鼠、快捷鍵兩頁
  js/i18n.js       介面語言（中文／English）：t() 翻譯與英文對照表、右上角的地球按鈕
assets/
  d3.v7.min.js     D3.js（下載）
  icon-source.webp 圖示原圖
  app.ico          由 tools\make_icon.ps1 產生
build.rs           編譯前把圖示（assets\app.ico）與版本資訊嵌進 exe
CHANGELOG.md       各版本的變更紀錄
README.en.md       英文版說明（下載、使用、右鍵選單、編譯、授權；架構文件只有中文版）
LICENSE            授權條款：PolyForm Noncommercial License 1.0.0（見〈授權〉）
THIRD_PARTY_LICENSES.md  exe 裡包含的第三方元件（D3.js、Rust 套件）與它們的授權
tools/
  make_icon.ps1    把圖片轉成多尺寸 .ico
  update.ps1       從 GitHub Releases 選版本更新或退版（update.cmd 是雙擊用的捷徑）
  build-release.ps1  編譯發佈用的 exe（去掉 exe 裡的使用者路徑）、複製到 dist、印出 SHA-256
test-data/         手動測試用的範例資料夾（中文與空白檔名、略過清單、深層資料夾、搜尋範例等）
```

> `test-data\範例 專案\.git` 是用來測試「略過清單」的假資料夾。git 不會把名為 `.git` 的資料夾收進版本庫，這是正常的。

[↑ 回到目錄](#toc)

## <a id="icon"></a>更換 exe 圖示

```powershell
.\tools\make_icon.ps1 -Source C:\路徑\新圖片.png
cargo build --release
```

支援 png / jpg / webp / bmp；非正方形的圖會置中並以透明補邊。檔案總管若還顯示舊圖示，按 F5 重新整理即可。
圖示怎麼嵌進 exe，見〈[build.rs 與圖示](#be-build)〉。

[↑ 回到目錄](#toc)

## <a id="usage"></a>使用

| 啟動方式 | 行為 |
|---|---|
| `circle_viz.exe "C:\某個資料夾"` 或從右鍵選單 | 直接掃描該資料夾 |
| 直接雙擊 `circle_viz.exe` | 先顯示設定畫面（路徑、深度、略過清單、隱藏檔） |
| `circle_viz.exe --version` | 顯示版本號（見〈[版本號](#version)〉） |

| 操作 | 效果 |
|---|---|
| 右上角「換資料夾」 | 回到設定畫面，可直接輸入或貼上路徑；「瀏覽…」對話框的路徑列也能輸入 |
| 滑鼠停在圓上 | 停留約 0.15 秒後淡入提示框：名稱、大小、完整路徑；圓圈稍微變亮。游標：資料夾是「放大鏡＋」（會進入）、檔案是手形（會選取）、背景是「放大鏡－」（回上一層） |
| 左鍵按一下資料夾 | 放大進入（點擊處會擴散一圈圈漣漪；按下去時圓圈微縮、放開彈回） |
| 左鍵按一下檔案 | 選取它（藍色粗框），右上方顯示資訊卡：路徑、大小、修改日期，以及「開啟／在檔案總管中顯示／複製路徑」。夜間是「深海」版面（深藍底、左邊一條檔案顏色的線、背景往上冒的氣泡），日間是「淺海」版面（名稱寫在上方的水面、路徑放在框裡、三個大按鈕）；按「開啟」時會冒出一串氣泡 |
| 方向鍵 ←→↑↓ | 在同一層（目前資料夾的直接子項）的圓圈之間移動選取，選到的顯示資訊卡：往那個方向找最近的一顆，還沒選取時先選最大的；有篩選時只在符合的圓之間移動 |
| Enter | 選取的是資料夾就進入（和按一下一樣），檔案就開啟（和按兩下一樣） |
| 左鍵按兩下檔案（或選取後按 Enter） | 用 Windows 預設程式開啟（`.exe` `.bat` `.py` `.js` 等可能直接執行的類型會先跳出確認框，預設焦點在「取消」）；等待程式打開時圓圈外框一明一暗 |
| 左鍵按兩下灰色圓（略過／未展開／收合） | 以它為根目錄重新掃描（按一下只會選取） |
| 右鍵點任何圓 | 開啟檔案總管並反白選取 |
| 點右下角圖例的副檔名 | 篩選：只突顯那種檔案（原色加細亮邊），其他的變淡、名稱藏起來，位置不變；含有符合檔案的資料夾不變淡。可以同時選好幾種（再點一次取消），「其他 N 種」一次選那幾種；滑鼠移到圖例的某一列會先預覽。篩選中時圖例標題是「篩選中：N 種」並有「全部顯示 ✕」，左下多一行篩選了哪些、幾個檔案、佔這層多少。進入子資料夾時保留，那一層沒有的副檔名列成「這層沒有」；重新掃描或換資料夾時清掉 |
| 圖例標題上的「時間」（海浪圖示） | 時間模式：圖表下方出現海底剖面時間軸（地形的高低是各時期有幾個檔案，左邊最舊、右邊今天），最近改過的檔案外面有一圈會呼吸的光，資料夾依「水溫」上色；再按一次關閉並取消框選。開或關會記在設定檔 |
| 在時間軸的地形上拖拉 | 框選一段時間：範圍像一道從上方照下來的光、兩端有浮標；符合的檔案亮起來、其他變淡（和副檔名篩選要同時符合），左下統計寫出篩選了哪段時間。點一下空白處取消。滑鼠移到地形上會顯示那個時期有幾個檔案、多大 |
| 時間軸上方那一列 | 快速選項（一週內、一個月內、半年內、超過一年沒動、超過三年沒動、全部時間）；尺度「近期放大」（最近的日子拉寬）／「等比例」；發光的天數（3／7／14／30 天）；⌄ 收成一條細線（發光與水溫保留）。尺度與天數會記在設定檔 |
| 資料夾水溫 | 有框選時：資料夾裡落在範圍內的檔案佔一半以上最暖、兩成以上次之、有一些是微溫、沒有是冷；沒有框選時：裡面最新的檔案在 7 天內最暖、14 天內次之、30 天內微溫、更久是冷 |
| Esc | 有選取時先取消選取，再按一次取消篩選（圖例的副檔名與時間軸的框選），再按一次才回上一層 |
| 點背景 | 回上一層（有選取時，點背景先取消選取） |
| Backspace | 回上一層，並選取剛才所在的資料夾（接著按方向鍵就能從它繼續移動） |
| 路徑列的「…」 | 路徑太長時中間的層級會摺疊起來，按「…」列出被摺疊的層級，點一下跳到那一層 |
| 右上角的地球圖示 | 切換介面語言：中文或 English（小選單裡選；地球右下角的小標籤寫目前的語言「中」或「EN」）。畫面上的文字當場換掉，目前的資料夾、選取與篩選都保留；英文介面的名稱是「DeepDive」，日期寫成 2024-03-02。選擇記在設定檔；還沒選過時跟著 Windows 的顯示語言（中文 Windows 是中文，其他是英文）。檔案與資料夾名稱不會翻譯。exe 的 Windows 訊息視窗（例如 `--install` 之後跳出的）與檔案總管右鍵選單也跟著這個語言 |
| 右上角的「?」（或按 ?） | 操作說明，三頁：第 1 頁「畫面與滑鼠」是畫面示意圖（編號對應各區域的說明）、滑鼠點擊的差異（資料夾、檔案、虛線圓分別會怎樣）、圓圈的樣子；第 2 頁「快捷鍵」；第 3 頁「關於」是 GitHub 原始碼的網址，以及〈[支持作者，一起來做公益](#support)〉的捐款連結（在瀏覽器的新分頁開啟各團體官方的捐款頁面）。用上方的分頁、下方的上一頁／下一頁或圓點、鍵盤 ←→ 換頁；Esc、再按一次 ?、✕ 或點外面關閉，再打開時停在上次看的那一頁。在搜尋框裡打 ? 不會打開 |
| 右上角的「Aa」 | 顯示設定：上半部是外觀（夜間、日間、系統；「系統」跟隨 Windows 的深淺色設定，切換時立刻跟著變），下半部是文字大小（按 A−／A＋ 一次一段，或直接點中間的 5 個圓點：小 90%、標準 100%、大 115%、特大 130%、超大 150%，圖上的標籤也跟著放大），附預覽與「還原預設」；選擇會記在設定檔 |
| Ctrl＋＝／Ctrl＋－／Ctrl＋0 | 放大一段／縮小一段／還原標準文字大小（取代瀏覽器的縮放：瀏覽器的縮放每次啟動都會重設） |
| 上方搜尋框輸入後按 Enter 或「查詢」（Ctrl+F 移到搜尋框） | 在目前放大的資料夾中模糊搜尋，跳出結果視窗確認是哪一個（見[模糊搜尋](#search)） |
| 點右上角的版本號與作者 | 開啟版本視窗：檢查 GitHub 上的版本、更新或退回舊版（見[下載、更新與退版](#download)） |

- 設定（深度、略過清單、最近使用、外觀主題、文字大小、時間模式、時間軸尺度、發光天數）存在 `%APPDATA%\CircleViz\settings.json`，每次存檔都會先讀最新內容，同時開好幾個視窗也不會互相覆蓋。
- 海洋風格：夜間偏深藍（深海）、日間偏淺藍（淺海）；上方工具列的下緣有兩層慢慢漂動的海浪。切換主題時，新主題的畫面像海浪一樣掃過整個視窗（換成夜間由左往右、換成日間由右往左；用瀏覽器的 View Transitions，不支援時直接切換）。
- 掃描時顯示水流環：外圈的水流一直轉、中間的漣漪往外擴散，下方是已掃描的項目數、已用時間與每秒掃描數；重新掃描同一個資料夾時，用上次的項目數估計進度（中間顯示百分比，下方是剩餘時間）。
- 提示訊息從畫面下方滑上來，分成成功（✓）、錯誤（✕）、一般（ℹ）三種，越長的訊息停留越久，也可以按 ✕ 關閉；對話框淡入並從 96% 放大到 100%。
- Windows 的「動畫效果」關閉時（設定 → 協助工具 → 視覺效果），所有動畫都會停用，縮放直接跳到目標。
- 關閉分頁約 5 秒後程式自動結束；分頁閒置超過 150 秒沒有回應，或啟動後 90 秒都沒有頁面連進來，也會自動結束。

### <a id="search"></a>模糊搜尋

搜尋在目前放大的資料夾底下進行；結果視窗右上角可以勾選「搜尋整個…」擴大到整個掃描範圍。
選好結果後按 Enter、按兩下或「定位到圖上」：檔案會放大到它所在的資料夾並用黃框標示，資料夾則直接進入。

| 標籤 | 意思 | 例子（找「表一欄位.csv」） |
|---|---|---|
| 完全符合 | 不分大小寫、全形半形、繁簡體與分隔符號 | `表一欄位`、`栏位`、`ＣＳＶ`、`表一欄位csv` |
| 同音字 | 用讀音相同的字查 | `表依欄未`、`表一攔位` |
| 拼音 | 用拼音字母查漢字 | `biaoyi`、`biao yi lan wei` |
| 縮寫 | 每個字依序出現、中間可以跳過 | `bylw`（拼音字首）、`表欄`、`tbl` → table |
| 錯字 | 打錯、漏打或多打一兩個字 | `表二欄位` 也會列出、`kernal32` → kernel32 |
| 近音 | 好幾個字不同但讀音接近（zh/z、in/ing…） | 例如 `張三風` 找到「臧三分」 |
| ・單複數 | 英文單複數變化 | `reports` → report、`category` → Categories |

- 用空白或標點分成多個詞時，每個詞都要符合、順序不拘（例如 `age stat`）。
- 拼音與繁簡轉換使用 Windows 10 1903 起內建的 ICU（`icu.dll`），不需要網路也不用額外的字典檔；破音字只用最常見的讀音（例如「銀行」的「行」當成 xing）。
- 被合併成「其他 N 個較小的項目」或在收合資料夾裡的項目也找得到：定位時會標示代表它的那顆圓，結果視窗的「在檔案總管中顯示」可以直接找到檔案本身。
- 只搜尋掃描過的範圍；超過掃描深度的內容沒有掃描，所以找不到。
- 比對與評分的細節見〈[fuzzy/：模糊比對](#be-fuzzy)〉，回應格式見〈[搜尋結果](#fmt-search)〉。

[↑ 回到目錄](#toc)

## <a id="context-menu"></a>檔案總管右鍵選單

方法一（建議）：在 exe 目前的位置執行，會用 exe 自己的路徑寫入 `HKEY_CURRENT_USER`（選單項目會顯示 exe 的圖示）：

```powershell
.\circle_viz.exe --install      # 加入
.\circle_viz.exe --uninstall    # 移除
```

選單上的文字跟著介面語言：中文是「以深潛檢視」，英文是「View in DeepDive」。舊版裝的選單（「以圓圈架構圖檢視」）或切換語言之後都不用重裝：選單指向的 exe 啟動時、以及在程式裡切換語言時，會自己把文字更新成目前的名稱與語言（`shell::refresh_menu_text()`，只改自己的那幾筆）。

方法二：先用記事本把 `install_context_menu.reg` 裡的範例路徑 `C:\\Tools\\circle_viz\\circle_viz.exe` 改成 exe 實際的位置，再雙擊它（要英文選單時，把 `@="以深潛檢視"` 改成 `@="View in DeepDive"`）；移除時雙擊 `uninstall_context_menu.reg`。

Windows 11 的新式右鍵選單不會顯示這類項目，請在「顯示其他選項」（或 Shift+右鍵）裡找。
寫入哪些登錄機碼，見〈[shell.rs：檔案總管整合](#be-shell)〉。

[↑ 回到目錄](#toc)

## <a id="version"></a>版本號

目前版本：**0.3.0**，採用[語意化版本](https://semver.org/lang/zh-TW/)（主版號.次版號.修訂號）：

- **修訂號**：修正錯誤，例如 0.1.0 → 0.1.1。
- **次版號**：新增功能、但原本的用法不變，例如 0.1.0 → 0.2.0。
- **主版號**：用法有不相容的改變，例如 1.0.0 → 2.0.0。0.x 代表還在開發中。

版本號只寫在 `Cargo.toml` 的 `version` 一個地方，編譯時會自動帶到：

| 位置 | 怎麼看 |
|---|---|
| exe 的檔案資訊 | 在 `circle_viz.exe` 上按右鍵 →「內容」→「詳細資料」：檔案版本、產品版本、產品名稱 |
| 命令列 | `circle_viz.exe --version` |
| 畫面 | 右上角兩行：上面是版本號、下面是「author: XiangYun」（作者來自 `Cargo.toml` 的 `authors`；按一下開啟版本視窗）；滑鼠停在左上角「深潛 DeepDive」上 |
| API | `/api/init` 回應的 `version`、`author` 欄位 |

發佈新版本的步驟（需要已登入的 [GitHub CLI](https://cli.github.com/)）：

```powershell
# 1. 修改 Cargo.toml 的 version（例如改成 0.3.0），並在 CHANGELOG.md 記下這版的變更
# 2. 編譯發佈用的 exe（會去掉 exe 裡的使用者路徑），並放到 dist
.\tools\build-release.ps1
# 3. commit、加上版本標籤、推上 GitHub
git commit -am "Release v0.3.0"
git tag -a v0.3.0 -m "v0.3.0"
git push origin main --tags
# 4. 建立 GitHub Release 並附上 exe（之後 update.ps1 就看得到這個版本）
gh release create v0.3.0 target\release\circle_viz.exe --title "v0.3.0" --notes "（這版的變更）"
```

各版本的變更見 [CHANGELOG.md](CHANGELOG.md)。

[↑ 回到目錄](#toc)

## <a id="license"></a>授權

本專案以 [PolyForm Noncommercial License 1.0.0](LICENSE) 授權，**禁止商業用途**。下面是白話摘要，實際權利義務以英文的 [LICENSE](LICENSE) 條文為準：

| | 說明 |
|---|---|
| 可以 | 個人使用、學習、研究、測試、興趣專案；學校、慈善團體、公共研究機構、政府機關使用（不論經費來源）；修改程式、散布原版或修改後的版本 |
| 散布時要附上 | 授權條文（或它的網址 <https://polyformproject.org/licenses/noncommercial/1.0.0>），以及下面那一行 `Required Notice:` |
| 不可以 | 商業用途，例如公司拿來營利、包進要販售的產品或服務 |
| 商業授權 | 需要商業使用，請在 GitHub 開 issue 聯絡：<https://github.com/donny2582/pack-dir/issues> |
| 保證 | 程式照現狀提供，沒有任何保證；作者不負擔使用造成的損害 |
| 適用範圍 | 所有版本，包括加入授權檔之前發佈的 v0.1.0、v0.2.0 |

Required Notice: Copyright (c) 2026 XiangYun (https://github.com/donny2582/pack-dir)

exe 裡也包含別人寫的元件：D3.js（ISC）與數個 Rust 套件（MIT／Apache-2.0 等）。它們各有自己的寬鬆授權，不受上面的非商業條款限制；著作權聲明與條文見 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。更新相依套件或 D3.js 時，請一併更新這份清單。

[↑ 回到目錄](#toc)

## <a id="support"></a>支持作者，一起來做公益

深潛是一個免費的小工具。如果它幫你省下了整理檔案的時間，與其請作者喝杯咖啡，不如把這份心意送給更需要幫助的人。下面這幾個公益團體都可以線上捐款，金額多少都好，你的每一份支持都會讓社會變得更好一點，這也是對作者最好的鼓勵。一起來做公益吧！

| 團體 | 做什麼 | 捐款頁面 |
|---|---|---|
| 家扶基金會 | 扶助經濟弱勢的兒童與家庭 | <https://www.ccf.org.tw/support/project> |
| 心路基金會 | 為智能障礙者提供服務 | <https://www.syinlu.org.tw/donation/english/donate> |
| 現代婦女基金會 | 協助家暴與性暴力的受害者，推動婦女與兒童人權 | <https://www.38.org.tw/donation/method> |
| 公共電視（公視之友） | 支持公共媒體 | <https://friends.pts.org.tw/donation?tab=%E7%B4%94%E6%8D%90%E6%AC%BE> |

捐款直接交給各團體；程式裡「?」→「關於」也有同樣的連結。

[↑ 回到目錄](#toc)

---

## <a id="arch"></a>程式架構與資料結構

這一節給要修改程式的人看：先說明整體流程，再依序列出後端（Rust）每個模組的資料結構與函式、HTTP API 與 JSON 格式，最後是前端（JavaScript）各模組。

- [1. 整體運作流程](#flow)
- [2. 後端模組（src/）](#backend)
- [3. HTTP API](#api)
- [4. 資料格式](#formats)
- [5. 前端模組（frontend/）](#frontend)
- [6. 安全機制](#security)
- [7. 自動結束的規則](#lifecycle)
- [8. 常見修改要動哪裡](#howto)

### <a id="flow"></a>1. 整體運作流程

程式本身是一個只綁定 `127.0.0.1` 的小型 HTTP 伺服器，畫面是瀏覽器裡的網頁。網頁檔案和 D3.js 在編譯時就嵌進 exe，執行時不需要網路。

```
circle_viz.exe [路徑]
 │
 ├─ cli::parse()                 解析參數（修正 "C:\資料夾\" 的引號問題）
 ├─ i18n::set()                  訊息的語言：設定檔裡選過的，或 Windows 的顯示語言（--help 等的訊息視窗也用它）
 ├─ --help / --version       →  顯示用法或版本號後結束
 ├─ --install / --uninstall  →  shell::install_menu() / uninstall_menu()，顯示結果後結束
 ├─ update::init()               記下 exe 位置，刪掉上次更新留下的舊版 exe
 ├─ shell::refresh_menu_text()   右鍵選單已裝好、而且指向這個 exe 時，把選單文字更新成新的名稱
 ├─ Server::http("127.0.0.1:0")  綁定隨機埠
 ├─ App::new()                   產生隨機 token，建立程式狀態
 ├─ 有給路徑 → App::start_scan()  在背景執行緒開始掃描（不等瀏覽器）
 ├─ win::shell_open(網址)         用預設瀏覽器開 http://127.0.0.1:埠/?t=token
 └─ server::run()                每個請求開一條執行緒處理；每 400 ms 問一次 App::should_exit()
                                  ├─ 網頁檔案 → web::asset()
                                  └─ /api/*  → api::dispatch()

瀏覽器（frontend/js/main.js）
 boot() → GET /api/init
   ├─ 已經在掃描或掃描完 → 進度畫面
   └─ 否則             → 設定畫面 → POST /api/scan
 pollProgress()：每 250 ms GET /api/progress → 完成後 GET /api/result → viz.loadData() → 圓圈圖
 lifecycle：每 5 秒 POST /api/heartbeat；關閉分頁時 sendBeacon /api/shutdown
```

[↑ 回到目錄](#toc)

### <a id="backend"></a>2. 後端模組（src/）

[main](#be-main) · [config](#be-config) · [cli](#be-cli) · [settings](#be-settings) · [app](#be-app) ·
[scan](#be-scan) · [fuzzy](#be-fuzzy) · [server](#be-server) · [api](#be-api) · [web](#be-web) ·
[shell](#be-shell) · [win](#be-win) · [util](#be-util) · [build.rs 與圖示](#be-build) · [版本視窗](#be-update) · [更新與發佈腳本](#be-tools) · [i18n](#be-i18n)

#### <a id="be-main"></a>2.1 `main.rs`：進入點

`main()` 的步驟就是上面的流程圖。結束前會呼叫 `App::cancel_scan()`，等 150 ms 讓最後幾個回應送完，再 `process::exit(0)`。Release 版用 `windows_subsystem = "windows"`，不會跳出主控台視窗；訊息改用對話框顯示（見 `util::notify`）。

#### <a id="be-config"></a>2.2 `config.rs`：可調整的常數

| 常數 | 值 | 用途 |
|---|---|---|
| `DEFAULT_DEPTH` | 6 | 預設掃描深度 |
| `MAX_DEPTH` | 30 | 允許的最大深度 |
| `DEFAULT_EXCLUDES` | `.git` `node_modules` `.venv` `venv` `__pycache__` `target` | 預設略過的資料夾 |
| `DISPLAY_LIMIT` | 30,000 | 節點超過這個數量就合併，避免瀏覽器卡住 |
| `PER_DIR_MAX` | 2,000 | 合併時，單一資料夾最多直接顯示幾個子項目 |
| `HARD_LIMIT` | 300,000 | 掃描硬上限，超過就停止並標示「結果不完整」 |
| `TAB_TIMEOUT` | 150 秒 | 分頁多久沒心跳就視為已關閉 |
| `CLOSE_GRACE` | 5 秒 | 最後一個分頁關閉後等多久才結束（涵蓋按 F5 重新整理） |
| `STARTUP_TIMEOUT` | 90 秒 | 啟動後都沒有頁面連進來就結束 |
| `STARTUP_TIMEOUT_MANUAL` | 600 秒 | 自動開瀏覽器失敗、要使用者手動開網址時的等待時間 |
| `UPDATE_REPO` | `donny2582/pack-dir` | 版本視窗查詢與下載的 GitHub repo |
| `UPDATE_ASSET` | `circle_viz.exe` | GitHub Release 裡附的 exe 檔名 |
| `USAGE` `USAGE_EN` | 文字 | `--help` 的說明（中文、英文；依介面語言挑一個） |

#### <a id="be-cli"></a>2.3 `cli.rs`：命令列參數

| 型別 | 欄位 | 說明 |
|---|---|---|
| `Cli` | `paths: Vec<OsString>` | 路徑參數（可能被空白拆成好幾段） |
| | `install` `uninstall` `help` `version` `no_browser: bool` | 對應 `--install` `--uninstall` `--help`/`-h`/`/?` `--version` `--no-browser` |
| `Initial` | `path_text: String` | 預填在設定畫面的路徑 |
| | `root: Option<PathBuf>` | 有值代表啟動後直接掃描 |
| | `error: Option<String>` | 路徑找不到時的錯誤訊息 |

| 函式 | 功能 |
|---|---|
| `parse() -> Cli` | 讀 `args_os()`。檔案總管傳 `"C:\資料夾\"` 時結尾的 `\"` 會被當成跳脫引號，所以把引號之後的內容當成其他參數 |
| `resolve_initial(&[OsString]) -> Initial` | 沒給路徑時用目前目錄、不直接掃描；給了就先試「全部用空白接回去」，再試第一段 |
| `normalize_input(&OsStr) -> PathBuf` | 去掉引號與空白、`C:` 補成 `C:\`、轉成絕對路徑（不用 `canonicalize`，避免 `\\?\` 前綴） |
| `to_dir(&OsStr) -> Option<PathBuf>` | 資料夾就用它，檔案就用它所在的資料夾，不存在回傳 `None` |

#### <a id="be-settings"></a>2.4 `settings.rs`：使用者設定

`Settings`（`#[serde(default)]`，欄位缺少時用預設值）存在 `%APPDATA%\CircleViz\settings.json`（範例見〈[設定檔](#fmt-settings)〉）：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `depth` | `usize` | 掃描深度，讀取時限制在 1～`MAX_DEPTH` |
| `excludes` | `Vec<String>` | 略過的資料夾名稱（不分大小寫） |
| `hidden` | `bool` | 是否包含隱藏與系統檔 |
| `recent` | `Vec<String>` | 最近使用的路徑，最多 8 筆（`RECENT_MAX`） |
| `theme` | `String` | 外觀主題：`light`、`dark`、`system`（預設；其他值讀取時改回 `system`） |
| `text_size` | `String` | 文字大小：`s`、`m`（預設）、`l`、`xl`、`xxl`（倍率見 `display.js`；其他值讀取時改回 `m`） |
| `time_mode` | `bool` | 時間模式是否打開（預設關閉） |
| `time_scale` | `String` | 時間軸尺度：`log` 近期放大（預設）、`lin` 等比例 |
| `glow_days` | `u32` | 幾天內改過的檔案會發光：3、7（預設）、14、30 |
| `lang` | `String` | 介面語言：`zh`、`en`；空字串（預設）＝還沒選過，跟著 Windows 的顯示語言（`effective_lang()`） |

| 函式 | 功能 |
|---|---|
| `Settings::load()` | 讀檔，失敗用預設值；整理深度、略過清單、筆數 |
| `Settings::save()` | 寫回檔案，失敗靜默忽略 |
| `Settings::remember(path)` | 把路徑放到「最近使用」最前面（不分大小寫去重複） |
| `clean_excludes(Vec<String>)` | 去空白與前後斜線、去重複、最多 64 筆 |

#### <a id="be-app"></a>2.5 `app.rs`：程式狀態

```
App（以 Arc<App> 在各執行緒間共用）
├─ token: String            每次啟動隨機產生的 128 位元存取權杖
├─ port: u16
├─ initial: Initial          啟動參數整理後的結果
├─ no_browser: bool          以 --no-browser 啟動（更新後重新啟動時沿用）
├─ exit_now: AtomicBool      要求立刻結束（更新後重新啟動，新版已經開好）
├─ settings_lock: Mutex<()>  讀寫設定檔時的鎖
├─ started: Instant
├─ scan: Mutex<ScanSlot>
│    ├─ seq: u64                    每次開始掃描加 1；舊執行緒完成時號碼不符就丟棄結果
│    ├─ status: ScanStatus          Idle / Running / Done / Cancelled / Failed(訊息)
│    ├─ progress: Arc<Progress>     目前這次掃描的進度與取消旗標
│    └─ output: Option<Arc<ScanOutput>>  最近一次成功的結果（新掃描進行中仍保留）
└─ life: Mutex<Life>
     ├─ tabs: HashMap<String, Instant>   分頁 ID → 最後一次心跳時間（最多 64 個）
     ├─ ever: bool                       是否曾經有分頁連進來
     ├─ empty_since: Option<Instant>     最後一個分頁關閉的時間
     └─ startup_timeout: Duration
```

| 方法 | 功能 |
|---|---|
| `new(port, initial)` | 建立狀態並產生 token |
| `url()` | 自動開啟的網址 `http://127.0.0.1:埠/?t=token` |
| `heartbeat(tab)` / `bye(tab)` | 記錄分頁心跳／分頁關閉 |
| `extend_startup_timeout()` | 瀏覽器沒開成功時，把啟動等待時間拉長到 600 秒 |
| `should_exit()` | 判斷是否該結束（規則見[第 7 節](#lifecycle)） |
| `request_exit()` | 要求下一輪就結束（`/api/restart` 開好新版之後呼叫） |
| `settings()` | 從檔案讀取最新設定 |
| `update_settings(change)` | 讀檔 → 修改 → 存檔 → 回傳；每次都重讀，多個視窗不會互相覆蓋 |
| `start_scan(params)` | 取消前一次掃描、`seq + 1`，在背景執行緒執行 `scan_tree` + `build_output`（用 `catch_unwind` 包住，不讓 panic 拖垮程式） |
| `cancel_scan()` | 設定取消旗標 |
| `output()` | 目前的掃描結果 |
| `init_json()` / `progress_json()` | 產生 `/api/init`、`/api/progress` 的回應 |

#### <a id="be-scan"></a>2.6 `scan/`：掃描、合併、輸出、搜尋

**`scan/mod.rs`：走訪資料夾**

| 型別 | 內容 |
|---|---|
| `Progress` | `count: AtomicUsize`（已掃描項目數）、`current: Mutex<String>`（目前路徑，每 256 項更新一次）、`cancel: AtomicBool` |
| `ScanParams` | `root`、`depth`、`excludes`、`hidden` |
| `ScanError` | `Cancelled`、`Failed(String)` |
| `Kind`（`u8`） | 節點種類，數字與前端 `KIND` 相同，見[第 4.2 節](#fmt-kind) |
| `Node` | 一個檔案或資料夾，見下表 |
| `Tree` | `nodes: Vec<Node>`（0 號是根目錄）、`dirs: u64`、`truncated: bool` |

`Node` 的欄位：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `name` | `OsString` | 名稱（不是完整路徑；路徑沿 `parent` 往上組） |
| `parent` | `u32` | 父節點的索引（根目錄是 `u32::MAX`） |
| `kind` | `Kind` | 種類 |
| `depth` | `u16` | 深度（根目錄 0） |
| `denied` | `bool` | 內容無法讀取（權限不足等） |
| `removed` | `bool` | 合併後不再輸出（連同子孫） |
| `size` | `u64` | 位元組；資料夾是子孫的總和 |
| `files` | `u64` | 檔案數；資料夾是子孫的總和 |
| `merged` | `u64` | `Merged` 節點合併了幾個項目 |
| `mtime` | `u64` | 修改時間（Unix 秒；0 = 不知道）。檔案是它自己的；有內容的資料夾在由下往上加總時改成裡面最新的那個；沒掃描內容的資料夾用它自己的（`mtime_of()` 從列目錄時拿到的中繼資料讀出，不另外讀檔） |
| `children` | `Vec<u32>` | 子節點的索引 |

`scan_tree(params, progress)`：用 walkdir（`follow_links(false)`、`max_depth`）依先序走訪，以堆疊記住每一層「目前的資料夾」，把每個項目接到父節點底下。所以**陣列是先序排列的，一個資料夾的所有子孫在陣列中是連續的一段**，搜尋時就是靠這點快速取出範圍。規則如下：

- 符號連結與 junction 跳過，不追蹤。
- 在略過清單裡的資料夾記為 `Skipped`，不進去。
- 隱藏或系統檔在沒勾選時跳過。
- 剛好在深度上限、裡面還有東西的資料夾記為 `DepthLimit`。
- 讀取錯誤靜默跳過；讀不到內容的資料夾標上 `denied`。
- 超過 `HARD_LIMIT` 就停止並設定 `truncated`。

最後由陣列尾端往前，把大小與檔案數加到父節點。

**`scan/aggregate.rs`：節點太多時合併**

`aggregate(nodes, limit) -> bool`：節點數超過 `DISPLAY_LIMIT` 時才執行。用優先佇列（`BinaryHeap`，依大小）由大到小展開資料夾，直到用完節點預算：

1. 每次取出目前最大的資料夾展開，大的分支看得比較深。
2. 子項目超過 `PER_DIR_MAX`（或超過剩下的預算）時，只保留最大的幾個，其餘標記 `removed`，合併成一個新的 `Merged` 節點「其他 N 個較小的項目」（接在陣列最後面）。
3. 預算用完時還沒展開、但有內容的資料夾改成 `Collapsed`，並清空 `children`。子孫節點仍留在陣列裡，搜尋時還找得到。

**`scan/output.rs`：輸出 JSON、用 ID 查路徑**

`ScanOutput`（掃描完成後放進 `ScanSlot.output`）：

| 欄位 | 說明 |
|---|---|
| `seq: u64` | 這次掃描的序號；前端呼叫開啟、搜尋時要帶上，舊頁面會收到 409 |
| `json: String` | 預先序列化好的 `/api/result` 回應 |
| `root: PathBuf` | 掃描的根目錄 |
| `nodes: Vec<Node>` | 完整的節點陣列（含被合併或收合的） |
| `han_ready: AtomicBool` | 名稱裡的漢字是否都已查過拼音（第一次搜尋時查） |

| 函式 | 功能 |
|---|---|
| `build_output(seq, root, tree, started)` | 執行 `aggregate`，用 `write_node` 遞迴寫出精簡 JSON |
| `ScanOutput::resolve(id)` | 節點 ID → (實際路徑, 是否為合併節點)；合併節點回傳所在資料夾 |
| `path_of(id)` | 沿 `parent` 往上組出完整路徑 |

**`scan/search.rs`：在掃描結果中搜尋**

| 函式 | 功能 |
|---|---|
| `ScanOutput::search(q, scope)` | 在 `scope` 資料夾底下（不含自己）搜尋名稱，回傳 JSON（格式見[第 4.4 節](#fmt-search)） |
| `subtree(nodes, scope)` | 利用先序排列，從 `scope` 往後掃到深度不再更深為止，得到子孫的索引範圍 |
| `score_all` / `score_range` | 範圍內超過 2 萬項（`PARALLEL_MIN`）時，分給最多 8 條執行緒，每條負責連續的一段 |
| `anchor(id)` | 圖上代表這個項目的節點：通常是自己；被合併時是那顆 `Merged`，在收合資料夾裡時是那個 `Collapsed` |
| `rel_dir(id)` | 所在資料夾相對於根目錄的路徑 |
| `ranges(pos)` | 符合的字位置 → 連續的 `[起點, 終點)` 區段（給前端標示） |

搜尋流程：

1. 第一次搜尋時，把所有名稱裡的漢字一次交給 ICU 查拼音與簡體字，之後跳過這一步。
2. 建立 `Query`，平行比對每個名稱。
3. 依「分數 → 符合方式 → 名稱長度 → 大小」排序，取前 60 筆（`MAX_RESULTS`）。
4. 為這 60 筆計算標示位置、相對路徑與 `anchor`。

#### <a id="be-fuzzy"></a>2.7 `fuzzy/`：模糊比對

使用方式與例子見〈[模糊搜尋](#search)〉。

**`fuzzy/text.rs`：名稱的比對形式**

`Forms` 把一段文字轉成兩種形式。每種形式都附帶「每個字來自原字串的第幾個字」，用來標示符合的部分：

| 欄位 | 說明 | 「表一欄位.csv」的內容 |
|---|---|---|
| `c` `c_pos` `c_start` | 字元形式：小寫、全形轉半形、繁轉簡、去掉非英數字的字元 | `表一栏位csv` |
| `p` `p_pos` `p_start` | 拼音形式：漢字換成不含聲調的拼音，其他同上 | `biaoyilanweicsv` |
| `han` | 是否含有漢字 | `true` |

`is_han(c)` 判斷是不是漢字（含擴充 A～H 區與相容表意文字），`halfwidth(c)` 把全形英數字與符號轉成半形。`*_start` 標記「詞首」：每個漢字（拼音的第一個字母）、分隔符號後的第一個字、駝峰式的大寫字母、數字與文字的交界。`Forms::build()` 會重複使用同一份記憶體，不必每個名稱都重新配置。

**`fuzzy/algo.rs`：比對演算法**

| 函式／型別 | 功能 | 複雜度 |
|---|---|---|
| `find(text, starts, pat, only_start)` | 子字串搜尋，優先選從詞首開始的位置 | O(n·m) |
| `Pattern::new(pat)` + `distance(text, k)` + `len()` | Myers／Hyyrö 位元平行演算法：樣式與 text 中任一子字串的最小編輯距離，超過 k 回傳 `None`（樣式最多 64 字） | O(n) |
| `align(text, pat)` | 一般動態規劃加回溯，找出對齊時「相同的字」的位置；只對最後顯示的結果執行 | O(n·m) |
| `subsequence(text, starts, pat)` | 每個字依序出現（縮寫）：先由後往前算出每個字最晚可以落在哪裡，再找最短範圍並優先選詞首；回傳 0～1 的緊湊分數與位置 | O(n) |

**`fuzzy/icu.rs`：Windows 內建 ICU**

| 項目 | 說明 |
|---|---|
| `api()` | 只從 System32 動態載入 `icu.dll`（`LOAD_LIBRARY_SEARCH_SYSTEM32`），取得 `utrans_openU` `utrans_transUChars` `utrans_close`；找不到就回傳 `None`，搜尋照常運作，只是少了拼音比對 |
| `OPENED` | 已開啟的轉換器（`"Han-Latin; Latin-ASCII"` 轉拼音、`"Hant-Hans"` 轉簡體）；開一次要幾十毫秒，所以留著重複使用 |
| `CharInfo` | `simp: char`（簡體字）、`py: Option<Box<str>>`（拼音） |
| `CACHE: Mutex<CharMap>` | 漢字 → `CharInfo` 的快取，整個程式共用；搜尋期間持有這個鎖 |
| `available()` | 這台電腦能不能做拼音比對（ICU 載入成功）；`/api/search` 的 `pinyin` 欄位 |
| `fill(cache, chars)` | 把沒查過的字每 2,000 個一批、一行一個字交給 ICU 轉換，一次查好 |

**`fuzzy/mod.rs`：評分**

```
Query
└─ tokens: Vec<Token>          查詢以空白與標點分成多個詞，每個詞都要符合、順序不拘
     └─ variants: Vec<Variant> 原本的寫法 + 英文單複數變化（ies↔y、es、s）
          ├─ f: Forms
          ├─ pc / pp: Option<Pattern>   字元形式／拼音形式的錯字比對樣式
          ├─ kc / kp: usize             容許的錯字數
          ├─ plural: bool               是單複數變化
          └─ latin: bool                全部是英數字（可能在輸入拼音）
```

每個詞依序嘗試以下比對方式（`How`，排序時越前面越好）。前兩種一符合就不再往下試，後三種都會算，取最高分：

| `How` | 標籤 | 條件 | 分數 |
|---|---|---|---|
| `Exact` | 完全符合 | 字元形式的子字串 | 100（從詞首開始 +3） |
| `Homophone` / `Pinyin` | 同音字／拼音 | 拼音形式的子字串，必須從一個字的讀音開頭開始。查詢有漢字是同音字，查詢是英數字是拼音 | 90 |
| `Typo` | 錯字 | 字元形式的編輯距離 d ≤ k | 80 − 40·d／長度 |
| `Near`（或 `Pinyin`） | 近音 | 拼音形式的編輯距離 d ≤ k | 74 − 40·d／長度 |
| `Abbr` | 縮寫 | 依序出現，緊湊分數 ≥ 0.5；英數字查詢也會對漢字拼音的字首比對 | 50 + 32·緊湊分數 |

- 容許的錯字數：漢字查詢長度 ≤2 為 0、3～5 為 1、≥6 為 2；英數字查詢 ≤3 為 0、4～5 為 1、6～9 為 2、≥10 為 3；拼音形式 ≤3 為 0、4～7 為 1、8～13 為 2、≥14 為 3。
- 單複數變化的分數 × 0.97。
- 總分 = 各詞分數的平均 + 10 × 覆蓋率（查詢長度占名稱長度的比例）。低於 55（`MIN_SCORE`）不算符合。整體的符合方式取分數最低的那個詞。
- `Query::han_chars(q)` 列出查詢字串裡的漢字（建立 `Query` 前先查好它們的拼音）。
- `Query::highlight()` 重新跑一次最佳的比對方式，取得要標示的字的位置。
- 測試在 `fuzzy/tests.rs`，執行 `cargo test`。

#### <a id="be-server"></a>2.8 `server.rs`：HTTP

| 函式 | 功能 |
|---|---|
| `run(server, app)` | `recv_timeout(400 ms)` 迴圈；每個請求開一條執行緒；每輪問 `should_exit()` |
| `handle(app, req)` | 檢查 Host；非 POST 先找網頁檔案；`/api/*` 必須帶正確 token；整理分頁 ID（英數字、最多 64 字）；POST 內容最多讀 1 MB；交給 `api::dispatch` |
| `reply(...)` / `reply_json(...)` | 加上 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`；HTML 另外加 CSP 與 `X-Frame-Options: DENY` |
| `host_ok(req, port)` | Host 必須是 `127.0.0.1:埠` 或 `localhost:埠` |
| `query_param(query, key)` | 取出網址參數 |

#### <a id="be-api"></a>2.9 `api.rs`：各個 API

`Reply` 有兩種：`Json(狀態碼, Value)`，以及 `RawJson(String)`（已經序列化好的掃描結果，直接送出）。`dispatch()` 依路徑分派；只有 `init`、`progress`、`result` 可以用 GET，其他都要 POST。請求內容的型別有 `ScanReq`、`LsReq`、`SearchReq`、`NodeReq`，完整列表見[第 3 節](#api)。

#### <a id="be-web"></a>2.10 `web.rs`：內嵌的網頁檔案

`asset(path) -> Option<Asset>` 把網址對應到用 `include_str!` 嵌進 exe 的檔案。`Asset` 有 `content_type`、`body`、`is_html`。`CSP` 常數只允許同源的腳本與樣式。**新增前端檔案時要在 `asset()` 登記。**

#### <a id="be-shell"></a>2.11 `shell.rs`：檔案總管整合

安裝方式見〈[檔案總管右鍵選單](#context-menu)〉。

| 項目 | 說明 |
|---|---|
| `menu_text()` | 選單文字，跟著介面語言：「以深潛檢視」或「View in DeepDive」 |
| `MENU_KEYS` | `HKCU\Software\Classes\` 底下的 `Directory\shell\CircleViz`（`%1`）、`Directory\Background\shell\CircleViz`（`%V`）、`Drive\shell\CircleViz`（`%1`） |
| `reveal_in_explorer(path)` | 用 `explorer /select,"路徑"` 開啟並反白（用 `raw_arg` 自己組引號）；磁碟機根目錄直接開啟 |
| `install_menu()` | 在三個機碼寫入選單文字、`Icon`（exe 路徑）與 `command`（`"exe" "%1"`） |
| `uninstall_menu()` | 刪除三個機碼 |
| `refresh_menu_text()` | 啟動時與切換語言時（`/api/display` 的 `lang`）呼叫：三個機碼的 `command` 指向目前這個 exe 時，把選單文字改成 `menu_text()`（改名或換語言後不必重新安裝）；沒裝或指向別的 exe 時不動 |
| `shortcuts()` | 資料夾瀏覽器的捷徑：桌面、文件、下載（Known Folder API，支援 OneDrive 重新導向）與使用者資料夾 |

#### <a id="be-win"></a>2.12 `win.rs`：Win32 API

直接用 `extern "system"` 宣告，不依賴額外的套件。

| 函式 | 使用的 API | 功能 |
|---|---|---|
| `is_hidden(meta)` | 檔案屬性 | 隱藏或系統檔 |
| `shell_open(target)` | `CoInitializeEx` + `ShellExecuteW` | 用預設程式開啟；沒有關聯程式時改用「開啟方式」（`openas`） |
| `message_box(text, error)` | `MessageBoxW` | Release 版的訊息對話框（標題列是「深潛 DeepDive」，英文是「DeepDive」） |
| `ui_lang_is_chinese()` | `GetUserDefaultUILanguage` | Windows 的顯示語言是不是中文（還沒選過介面語言時用來決定預設值） |
| `known_folder(id)` | `SHGetKnownFolderPath` + `CoTaskMemFree` | 取得桌面、文件、下載的實際位置 |
| `logical_drives()` | `GetLogicalDrives` | 所有磁碟機，例如 `["C:\", "D:\"]` |
| `reg_set(sub, name, value)` | `RegCreateKeyExW` + `RegSetValueExW` | 在 `HKEY_CURRENT_USER` 寫入字串值 |
| `reg_get(sub, name)` | `RegGetValueW`（`RRF_RT_REG_SZ`） | 讀取 `HKEY_CURRENT_USER` 底下的字串值；不存在時是 `None` |
| `reg_delete_tree(sub)` | `RegDeleteTreeW` + `RegDeleteKeyW` | 刪除機碼（不存在視為成功） |

#### <a id="be-util"></a>2.13 `util.rs`：共用小工具

| 函式 | 功能 |
|---|---|
| `spawn(f)` | 開執行緒；系統資源不足時放棄，而不是 panic |
| `lock(m)` | 取得 Mutex；其他執行緒曾經 panic 也照常使用 |
| `notify(msg, error)` | Debug 版印到主控台，Release 版顯示對話框 |
| `make_token()` | 128 位元隨機權杖（`RandomState` 的金鑰來自作業系統亂數） |
| `json_str(s)` | 轉成 JSON 字串字面值 |

#### <a id="be-build"></a>2.14 `build.rs` 與 `tools/make_icon.ps1`：exe 圖示與版本資訊

操作步驟見〈[更換 exe 圖示](#icon)〉與〈[版本號](#version)〉。

- `tools/make_icon.ps1 -Source 圖片 [-Out assets\app.ico] [-Sizes 256,128,64,48,32,24,16]`：用 WPF 解碼圖片（png/jpg/webp/bmp），置中補透明邊，以高品質縮放成各種尺寸，存成內含 PNG 的 `.ico`。
- `build.rs`：GNU 工具鏈沒有資源編譯器，所以直接產生含 `.rsrc` 區段的 COFF 物件檔，交給連結器。
  - 資源：`RT_ICON`(3) 各尺寸的圖示、`RT_GROUP_ICON`(14) 圖示群組、`RT_VERSION`(16) 版本資訊。
  - 結構：根目錄 → 類型 → ID → 語言 → 資料項目；資料位址用 ADDR32NB 重定位。`build_coff()` 接受任意的資源清單（`Res`）。
  - 版本資訊（`version_info()`）是 `VS_VERSIONINFO` 結構：
    - 數字版本 `VS_FIXEDFILEINFO`（major.minor.patch.0）
    - 文字表格 `040404B0`（中文-台灣、UTF-16）：FileDescription、FileVersion、ProductName、ProductVersion 等；FileDescription（工作管理員顯示的名稱）與 ProductName 都是「深潛 DeepDive」
    - 版本號與說明取自 cargo 提供的 `CARGO_PKG_VERSION*`、`CARGO_PKG_DESCRIPTION`
  - 只在 Windows + GNU 目標時執行；讀不到 ico 時只顯示警告，exe 用預設圖示，版本資訊照樣嵌入。

#### <a id="be-update"></a>2.15 `update.rs` 與 `net.rs`：版本視窗

使用方式見〈[下載、更新與退版](#download)〉。只有使用者在版本視窗按下按鈕時才會連網路。

| 函式 | 功能 |
|---|---|
| `update::init()` | 啟動時記下 exe 的位置（替換時正在執行的 exe 會被改名，之後再查詢可能拿到改名後的路徑），並刪掉上次留下的 `circle_viz.old*.exe`、`circle_viz.new.exe` |
| `update::list()` | `/api/releases`：呼叫 GitHub API 取得版本清單；每一版附上 `cmp`（1 比目前新、-1 比較舊、0 目前使用）與 `installable`（有附 exe 且 GitHub 提供了 SHA-256） |
| `update::install(tag)` | `/api/update`：前端只給版本標籤，下載網址與 SHA-256 由後端重新向 GitHub 查詢 → 下載 → 比對大小、SHA-256、`MZ` 檔頭 → `replace_exe()` |
| `replace_exe(data)` | 寫成 `.new.exe` → 把正在執行的 exe 改名成 `.old.exe`（執行中的 exe 不能覆蓋，但可以改名）→ 把 `.new.exe` 改成原本的名字；任何一步失敗都會還原 |
| `update::restart(root, no_browser)` | `/api/restart`：用同一個資料夾與 `--no-browser` 設定啟動新的 exe，接著目前的程式結束 |
| `compare(a, b)` | 依數字逐段比較版本號（1.10.0 比 1.9.0 新） |
| `net::get(url, accept, max)` | WinHTTP 的 HTTPS GET：自動套用系統 Proxy 設定、跟隨轉址、逾時、大小上限；常見錯誤碼轉成中文說明 |
| `net::sha256_hex(data)` | 用 Windows CNG 的 `BCryptHash` 計算 SHA-256 |

前端是 `frontend/js/version.js`：點右上角的版本號開啟視窗 → 檢查 → 每一版有「在 GitHub 查看」連結與「更新到這版／退回這版」按鈕 → 確認框（`dialog.js`）→ 安裝 → 「立即重新啟動」。

#### <a id="be-tools"></a>2.16 `tools/update.ps1`、`tools/build-release.ps1`：更新與發佈

使用方式見〈[下載、更新與退版](#download)〉與〈[版本號](#version)〉。

| 腳本 | 做什麼 |
|---|---|
| `update.ps1` | 呼叫 GitHub API（`/repos/donny2582/pack-dir/releases`）取得版本清單 → 以 exe 的「產品版本」判斷目前安裝的版本 → 下載選定版本的 `circle_viz.exe` 到暫存檔 → 比對大小與 SHA-256（API 的 `digest` 欄位）→ 取代目標 exe。`Compare-Ver` 依數字比較版本，判斷是更新還是退版 |
| `update.cmd` | 用 `-ExecutionPolicy Bypass` 執行 `update.ps1`，雙擊就能用 |
| `build-release.ps1` | 設定 `CARGO_ENCODED_RUSTFLAGS=--remap-path-prefix=<使用者資料夾>=~` 後編譯：Rust 會把相依套件原始碼的完整路徑寫進 exe，這樣發佈的 exe 才不會帶有 Windows 帳號名稱。編譯完再掃一次確認，接著複製到 `dist`、印出 SHA-256 |

兩個 `.ps1` 都存成 UTF-8 含 BOM，Windows PowerShell 5.1 才能正確讀取中文。

[↑ 回到目錄](#toc)

#### <a id="be-i18n"></a>2.17 `i18n.rs`：訊息的語言

網頁上的文字由前端的 `i18n.js` 翻譯；後端自己產生、會顯示給使用者看的文字（API 的錯誤、掃描失敗、GitHub 連線、Windows 訊息視窗、右鍵選單）都寫成中英兩句，依目前的語言挑一句。

| 項目 | 說明 |
|---|---|
| `LANGS` | 允許的語言代碼：`zh`、`en`（設定檔與 `/api/display` 用） |
| `set(lang)` `en()` | 設定／查詢目前是不是英文（`AtomicBool`，各執行緒共用）。`main()` 一開始依 `Settings::effective_lang()` 設定；`/api/display` 收到 `lang` 時立刻切換 |
| `tr(zh, en)` | 依目前的語言挑一句固定字串 |
| `trf!(zh, en, 參數…)` | 依目前的語言挑一個格式字串再 `format!`；格式字串裡也可以直接寫變數名稱（`{e}`） |
| `system_lang()` | Windows 的顯示語言對應的介面語言（`win::ui_lang_is_chinese()`：中文是 `zh`，其他是 `en`）；設定檔還沒選過語言時用它 |

資料夾瀏覽器的捷徑名稱（桌面、文件…）例外：後端一律給中文，由網頁翻譯（`/api/init` 只在載入時拿一次，切換語言後也要能換）。

### <a id="api"></a>3. HTTP API

網頁檔案（`/`、`/index.html`、`/style.css`、`/d3.v7.min.js`、`/js/*.js`）不含任何資料，不需要 token。所有 `/api/*` 都要帶網址參數 `t=token`，並建議帶 `tab=分頁ID`。

| 路徑 | 方法 | 請求內容 | 回應 |
|---|---|---|---|
| `/api/init` | GET | — | `path` `error` `lang`（實際使用的介面語言） `settings{depth,excludes,hidden,theme,textSize,timeMode,timeScale,glowDays}` `recent` `shortcuts[{name,path}]` `drives` `displayLimit` `hardLimit` `maxDepth` `status` `version` `author` `releasesPage` |
| `/api/progress` | GET | — | `seq` `status`（idle/running/done/cancelled/error）`error` `count` `current` |
| `/api/result` | GET | — | 掃描結果（[第 4.1 節](#fmt-result)） |
| `/api/heartbeat` | POST | — | `{ok:true}`；記錄這個分頁還開著 |
| `/api/shutdown` | POST | — | `{ok:true}`；分頁關閉（sendBeacon） |
| `/api/scan` | POST | `{path, depth?, excludes?, hidden?}` | `{ok, path, recent}`；同時存設定並開始掃描 |
| `/api/cancel` | POST | `{}` | `{ok:true}` |
| `/api/ls` | POST | `{path, hidden}`（path 空字串 = 列出磁碟機） | `{path, parent, dirs:[{name,path}]}`；只列子資料夾 |
| `/api/search` | POST | `{seq, q, scope}`（scope 0 = 整個掃描範圍；q 最多 100 字） | 搜尋結果（[第 4.4 節](#fmt-search)） |
| `/api/open` | POST | `{seq, id}` | 用預設程式開啟節點 |
| `/api/reveal` | POST | `{seq, id}` | 在檔案總管中反白；合併節點改開所在資料夾 |
| `/api/info` | POST | `{seq, id}` | 資訊卡用：`{path, exists, mtime, merged}`；`mtime` 是 1970 年起的毫秒數（掃描結果的 `t` 是掃描當時的時間，資訊卡在點選時再查一次最新的） |
| `/api/display` | POST | `{theme?, textSize?, timeMode?, timeScale?, glowDays?, lang?}`（`light`／`dark`／`system`；`s`／`m`／`l`／`xl`／`xxl`；`true`／`false`；`log`／`lin`；3／7／14／30；`zh`／`en`） | 記住外觀主題、文字大小、時間模式與介面語言（只改有給的欄位）；`lang` 也會立刻切換後端訊息的語言，並更新裝好的右鍵選單文字 |
| `/api/releases` | POST | `{}` | 連到 GitHub 取得版本清單：`current` `repo` `releasesPage` `exe` `releases[{tag,date,pre,notes,page,size,installable,cmp}]`；連不上時 502 |
| `/api/update` | POST | `{tag}` | 下載、驗證並安裝該版本（更新或退版）；失敗時 502 |
| `/api/restart` | POST | `{}` | 以新安裝的版本重新啟動，接著目前的程式結束 |

錯誤回應的格式是 `{error: "訊息"}`：

| 狀態碼 | 意思 |
|---|---|
| 400 | 參數錯誤 |
| 403 | Host 不對或 token 錯誤 |
| 404 | 找不到 API、節點或掃描結果 |
| 405 | 該用 POST |
| 409 | `seq` 不符，掃描結果已更新 |
| 410 | 檔案已經不存在 |
| 500 | 開啟失敗 |

[↑ 回到目錄](#toc)

### <a id="formats"></a>4. 資料格式

#### <a id="fmt-result"></a>4.1 掃描結果（`/api/result`）

```json
{
  "seq": 3, "root": "C:\\專案", "truncated": false, "aggregated": false,
  "files": 29, "dirs": 20, "total": 6853120, "elapsedMs": 12,
  "tree": { "i": 0, "n": "專案", "k": 0, "s": 6853120, "f": 29, "c": [
    { "i": 1, "n": "表一欄位.csv", "k": 1, "s": 40000 },
    { "i": 2, "n": "node_modules", "k": 2, "s": 0, "f": 0 }
  ]}
}
```

節點欄位刻意縮短，大型資料夾的 JSON 才不會太大：

| 欄位 | 意思 | 出現時機 |
|---|---|---|
| `i` | 節點 ID（= 後端陣列索引，開啟、搜尋都用它） | 一定有 |
| `n` | 名稱 | 一定有 |
| `k` | 種類（見 [4.2](#fmt-kind)） | 一定有 |
| `s` | 位元組 | 一定有 |
| `f` | 檔案數 | 不是檔案時 |
| `m` | 合併了幾個項目 | `k = 4` 時 |
| `t` | 修改時間（1970 年起的秒數）：檔案是它自己的；有內容的資料夾是裡面最新的那個；合併節點是合併的項目裡最新的；沒掃描內容的資料夾用它自己的 | 讀得到時間時 |
| `x` | 內容無法讀取（值為 1） | 有權限問題時 |
| `c` | 子節點陣列 | 有子節點時 |

#### <a id="fmt-kind"></a>4.2 節點種類（Kind）

| `k` | 後端 `Kind` | 前端 `KIND` | 意思 | 圖上的樣子 |
|---|---|---|---|---|
| 0 | `Dir` | `DIR` | 一般資料夾 | 淡灰色圓框 |
| 1 | `File` | `FILE` | 檔案 | 依副檔名上色 |
| 2 | `Skipped` | `SKIPPED` | 在略過清單中 | 灰色虛線 |
| 3 | `DepthLimit` | `LIMIT` | 已達深度上限、沒有展開 | 灰色點線 |
| 4 | `Merged` | `MERGED` | 「其他 N 個較小的項目」 | 深灰色 |
| 5 | `Collapsed` | `COLLAPSED` | 項目太多而收合的資料夾 | 藍色虛線 |

#### <a id="fmt-settings"></a>4.3 設定檔（`%APPDATA%\CircleViz\settings.json`）

欄位說明見〈[settings.rs](#be-settings)〉。

```json
{ "depth": 6, "excludes": [".git", "node_modules"], "hidden": false, "recent": ["C:\\專案"], "theme": "system", "text_size": "m",
  "time_mode": false, "time_scale": "log", "glow_days": 7, "lang": "" }
```

#### <a id="fmt-search"></a>4.4 搜尋結果（`/api/search`）

`how` 各值的意思見〈[模糊搜尋](#search)〉，評分方式見〈[fuzzy/](#be-fuzzy)〉。

```json
{
  "q": "表一欄位.csv", "scope": { "i": 0, "n": "專案" }, "total": 3, "pinyin": true, "ms": 2,
  "results": [
    { "i": 31, "n": "表一欄位.csv", "k": 1, "s": 40000, "f": 1, "dir": "專案資料\\統計資料2026-09",
      "score": 113.0, "how": "exact", "pl": false, "hl": [[0, 4], [5, 8]], "vis": 31, "hid": null }
  ]
}
```

| 欄位 | 意思 |
|---|---|
| `total` | 符合的總筆數（`results` 最多 60 筆） |
| `pinyin` | 這台電腦能不能做拼音比對（有沒有 ICU） |
| `dir` | 所在資料夾，相對於掃描根目錄 |
| `how` | `exact` `homophone` `pinyin` `near` `typo` `abbr` |
| `pl` | 是用單複數變化找到的 |
| `hl` | 要標示的字，以「字」（Unicode 字元）為單位的 `[起點, 終點)` |
| `vis` | 圖上代表它的節點 ID；`hid` 是 `"merged"`（被合併）、`"collapsed"`（在收合資料夾裡）或 `null` |

[↑ 回到目錄](#toc)

### <a id="frontend"></a>5. 前端模組（frontend/）

前端是原生 ES 模組，沒有編譯步驟；`index.html` 載入 `d3.v7.min.js` 與 `js/main.js`。

#### <a id="fe-state"></a>5.1 `state.js`：常數與全域狀態

| 常數 | 值 | 用途 |
|---|---|---|
| `KIND` | `{DIR:0, FILE:1, SKIPPED:2, LIMIT:3, MERGED:4, COLLAPSED:5}` | 對應後端 `Kind`（見 [4.2](#fmt-kind)） |
| `LAYOUT` | 1000 | d3.pack 的版面大小（版面座標） |
| `MIN_R` | 1.2 | 螢幕上半徑小於這個值（像素）就不畫 |
| `MAX_VISIBLE` | 6000 | 同時畫在畫面上的圓圈上限 |
| `EXTRA_DEPTH` | 4 | 從目前焦點往下畫幾層 |
| `TOKEN` `TAB` `QS` | | 網址裡的 token、隨機分頁 ID、API 共用的查詢字串 |

`state` 物件：

| 欄位 | 說明 |
|---|---|
| `init` | `/api/init` 的回應 |
| `data` | 目前的掃描結果（`/api/result`） |
| `root` | d3 階層的根節點（`d3.hierarchy` + `d3.pack` 計算後，每個節點有 `x` `y` `r` `depth` `parent` `children` `data`） |
| `focus` | 目前放大檢視的節點 |
| `byId` | 節點 ID → d3 節點 |
| `mode` | `'size'` 依大小／`'count'` 依檔案數 |
| `screen` | `'setup'` `'scanning'` `'viz'` |
| `dead` | 後端已結束 |
| `W` `H` `S` | 畫布寬高；`S` = 焦點圓在螢幕上的直徑 |
| `view` | 目前視角 `[中心 x, 中心 y, 直徑]`（版面座標） |
| `baseView` | 圓圈螢幕座標所依據的視角（動畫時只改群組的 transform） |
| `visible` `visibleIds` | 目前畫出來的節點 |
| `elById` | 節點 ID → `<circle>` 元素 |
| `animating` | 正在縮放動畫 |
| `hoverNode` `targetNode` | 滑鼠指到的節點（白框）、左鍵會作用的節點（藍框） |
| `lastMouse` | `{px, py, mx, my}`：SVG 座標與視窗座標 |
| `markId` | 搜尋定位、用黃框標示的節點 ID |
| `selId` | 按一下選取、資訊卡顯示的節點 ID |
| `fontScale` | 文字大小的倍率（圖上標籤的字級與顯示門檻跟著放大） |
| `filter` | 圖例篩選選取的副檔名（`Set`，小寫、不含點；`''` 是沒有副檔名） |
| `timeOn` `timeScale` `glowDays` | 時間模式是否打開、時間軸尺度（`log`／`lin`）、發光天數（記在設定檔） |
| `timeRange` `timePreset` | 時間軸框選的範圍 `[較舊, 較新]`（Unix 秒；`Infinity` 代表一直到現在）、快速選項的名稱 |
| `now` | 「今天」（載入掃描結果時記下的 Unix 秒，時間軸、發光、水溫都用它） |

#### <a id="fe-modules"></a>5.2 各模組的函式

| 模組 | 函式 | 功能 |
|---|---|---|
| （各模組共通） | `initI18n()` `initLangMenu()` `initDisplay()` `initDialog()` `initSetup()` `initBrowser()` `initViz()` `initInteractions()` `initSearch()` `initVersion()` `initInfo()` `initLegend()` `initTimeline()` `initHelp()` | 啟動時由 `main.js` 依這個順序呼叫，各自綁定按鈕與事件（`initI18n()` 要最先：先記下 index.html 的固定文字） |
| （各模組共通） | `isBrowserOpen()` `isVersionOpen()` `isSearchOpen()` `isConfirmOpen()` `isHelpOpen()` `isDispMenuOpen()` `isCrumbMenuOpen()` `isTimeMenuOpen()` `isLangMenuOpen()`；`closeBrowser()` `closeVersion()` `closeSearch()` `closeHelp()` `closeDispMenu()` `closeCrumbMenu()` `closeTimeMenu()` `closeLangMenu()` | 給 `main.js` 的鍵盤處理：判斷對話框或小選單是否開著、Esc 時關閉 |
| `main.js` | `boot()` | 取得 `/api/init`，決定顯示設定畫面或進度畫面 |
| | 鍵盤事件 | 依序交給確認框 → Ctrl＋＝／－／0（文字大小）→ 操作說明（開著時只處理 Esc／?／←→）→ 小選單 → 資料夾瀏覽器 → 版本視窗 → 搜尋結果視窗 → ?（打開操作說明）→ Ctrl+F → 方向鍵（`arrowMove`）→ Esc（取消選取 → 取消篩選 → 回上一層）→ Backspace（`backOut`）→ Enter（`enterNode`）；焦點在輸入框或下拉選單、或按著 Ctrl／Alt 時不處理 |
| `util.js` | `$` `nf` `fmtSize` `esc` `tail` | DOM 選取、數字格式、大小換算、HTML 跳脫、只保留結尾 |
| | `fmtDate(sec, month)` `fmtDateTime(ms)` | 日期（中文 2024/03/02、英文 2024-03-02；`month` 時只到月份）與日期加時間 |
| | `api(name, body)` | 呼叫 `/api/name`；body 為 `undefined` 時用 GET，失敗時丟出帶後端訊息的 Error |
| | `toast(msg, kind)` `hideToast()` | 畫面下方的提示：`'ok'` 成功、`'err'`（或 `true`）錯誤、其他是一般訊息；停留時間依長度 |
| | `reduceMotion()` | Windows 是否關閉了動畫效果（漣漪等裝飾動畫就不播放） |
| | `displayName(d)` `pathOf(d)` | 節點的顯示名稱、完整路徑 |
| `colors.js` | `EXT_COLORS` `colorFor(ext)` | 副檔名配色；不在清單的副檔名用雜湊產生固定顏色 |
| | `RISKY` `extOf(name)` | 開啟前要確認的副檔名、取出小寫副檔名 |
| `lifecycle.js` | `startLifecycle()` | 每 5 秒心跳；`beforeunload`／`pagehide` 送出 shutdown；切回分頁時立刻心跳 |
| | `markDead(msg, info)` | 心跳連續失敗兩次時顯示「程式已經結束」的橫幅；`info` 時用一般訊息的顏色（例如更新後重新啟動） |
| `setup.js` | `showScreen(name)` | 切換設定畫面、進度畫面、圖表 |
| | `fillSetup()` `renderRecent()` `gatherOptions()` | 填入與讀取設定畫面的欄位 |
| | `startScan(path)` `setupErr(msg)` | `POST /api/scan`，切到進度畫面；設定畫面的錯誤訊息 |
| | `pollProgress()` | 輪詢進度；完成後檢查 `seq` 並 `loadData()` |
| | `showScanStats(count)` | 進度畫面的已用時間、每秒掃描數；重新掃描同一個資料夾時顯示預估百分比與剩餘時間 |
| `browser.js` | `openDir(path)` `showBrowser()` `closeBrowser()` | 「瀏覽…」對話框：列出子資料夾，路徑列可以直接輸入 |
| `viz.js` | `buildHierarchy()` | 依模式計算每個節點的值，`d3.pack` 算出位置與半徑；間距依節點大小等比例縮放 |
| | `onResize()` | 量圖表區的大小並重畫（視窗大小改變、時間軸出現或收起時，由 `ResizeObserver` 觸發） |
| | `loadData(data)` `setMode(m)` | 載入新結果／切換依大小、依檔案數（保留焦點） |
| | `computeVisible(f, v)` | 從焦點往下最多 `EXTRA_DEPTH` 層、半徑 ≥ `MIN_R`、最多 `MAX_VISIBLE` 個；搜尋標示的項目和它的上層一定畫出 |
| | `draw(nodes, vb)` | 以視角 vb 把圓畫在螢幕座標上（用雙精度計算，深層放大也不會抖動） |
| | `zoomTo(target)` `zoomOut()` | 縮放動畫：先同時畫新舊兩組節點，動畫期間只改群組 transform，結束後重畫 |
| | `drawLabels()` `drawMarker()` | 資料夾名稱沿圓的上緣（和外層標籤太近時略過）、檔案名稱置中（放不下時略過）；搜尋標示的黃框與動畫 |
| | `setMark(id)` | 設定或取消搜尋標示 |
| | `applyFilter()` | 圖例篩選：`<svg>` 加上 `filtering`，符合的圓加上 `hit`、不符合的標籤加上 `lhide`；時間模式時資料夾加上 `data-tmp`（水溫）。只換 class，不重畫 |
| | `drawGlow()` `refreshOverlay()` | 時間模式：最近改過的檔案外面一圈會呼吸的光（畫在標籤層，最多 300 個）；開關或天數改變時重畫標籤層 |
| | `ripple(px, py)` | 點擊處的小水滴＋三圈同心漣漪（`g.ripples`，約 0.9 秒後移除） |
| `interact.js` | `hitTest(px, py)` | 自己計算座標底下的節點：`deep` 是最深的（提示框與右鍵用），`child` 是焦點的直接子項（左鍵用） |
| | `updateHover()` `showTip()` `setHover()` `hideTip()` | 白框、藍框、游標與提示框（停留 150 ms 才顯示）、藏起提示框 |
| | mousedown／mouseup | 按壓回饋：左鍵會作用的圓微縮、放開彈回 |
| | `clickNode(n)` | 左鍵按一下：有內容的資料夾放大進入，其他（檔案、空資料夾、合併、略過、收合）選取並顯示資訊卡 |
| | `arrowMove(key)` | 方向鍵：在焦點的直接子項（畫面上看得到的）之間移動選取；分數＝往那個方向前進的距離＋兩倍的偏離距離，偏離超過約 65° 的不算；有篩選時只看符合的 |
| | `enterNode(n)` `backOut()` | Enter：資料夾放大進入、其他用 `primaryAction`；Backspace：回上一層並選取剛才的資料夾 |
| | click／dblclick 事件 | 按兩下呼叫 `primaryAction()`；縮放動畫期間的點擊不理會；點背景時有選取就先取消選取 |
| `info.js` | `select(n)` `clearSelection()` `selectedNode()` | 選取（藍色粗框）與取消選取、顯示或關閉資訊卡 |
| | `showCard(n)` `loadInfo(n)` | 填入資訊卡（深海、淺海兩種版面要用的欄位都填）；向 `/api/info` 查詢完整路徑與修改日期 |
| | `makeBubbles(box, n, r)` `burst(btn)` | 產生背景往上冒的氣泡（之後只靠 CSS 動畫）；按「開啟」時從按鈕冒出一串氣泡 |
| | `primaryAction(n)` | 按兩下／Enter／資訊卡主要按鈕：檔案開啟、空資料夾用檔案總管開啟、合併節點開啟所在資料夾、略過／收合的資料夾確認後重新掃描 |
| | `openNode(n)` `revealNode(n)` | 用預設程式開啟（危險類型先跳確認框；等待時圓圈加上 `opening`）；在檔案總管中顯示（右鍵也用這個） |
| `display.js` | `setTheme(mode, save)` | 切換 `<html data-theme>`；跟隨系統時依 `prefers-color-scheme`，Windows 切換深淺色時立刻跟著變；`save` 時存到 `/api/display` 並播放海浪轉場 |
| | `applyTheme(animate)` | 海浪轉場：`<html data-sweep="ltr\|rtl">` 加上 `document.startViewTransition()`，`style.css` 用邊緣是浪的遮罩把新畫面掃過去 |
| | `setTextSize(key, save)` `stepTextSize(d)` | 設定 CSS 變數 `--fs`（文字倍率）並發出 `textsizechange` 讓圖表重排標籤；快速鍵用 `stepTextSize` |
| | `initDisplay()` `measureCorner()` | 「Aa」按鈕與選單；量右上角區塊的寬度，讓工具列右邊留出空間 |
| `i18n.js` | `t(zh, params)` | 目前語言的文字：程式裡一律寫中文原文（可含 `{參數}`），英文版查 `EN` 對照表（字串，或處理單複數的函式）；查不到時顯示中文並記在 `window.__i18nMissing` |
| | `initI18n()` `setLang(l, save)` | 啟動時記下 index.html 裡所有含中文的文字片段與 `title`／`placeholder`／`aria-label`（`data-i18n-js` 的元素除外：那些由程式自己設定）；切換時逐一換掉、更新 `<html lang>`、發出 `langchange` 讓各模組重畫動態內容，`save` 時存到 `/api/display` |
| | `initLangMenu()` | 右上角的地球按鈕與選單（中文、English；目前的語言打勾） |
| `help.js` | `openHelp()` `closeHelp()` `toggleHelp()` | 操作說明的開關（停在上次看的那一頁；關閉時焦點還給「?」） |
| | `show(p, dir)` `helpKey(e)` | 換頁（三頁疊在同一格裡，高度不跳；新的一頁從左或右滑進來）；開著時的鍵盤：Esc／? 關閉、←→ 換頁 |
| `dialog.js` | `askConfirm(opts)` | 確認框，回傳 `Promise<boolean>`；可設定標題、內容、按鈕文字、紅色按鈕、預設焦點在「取消」 |
| | `isConfirmOpen()` `confirmKey(e)` | 給 `main.js` 的鍵盤處理：Esc 取消 |
| `chrome.js` | `updateChrome()` | 上方路徑列、左下統計 |
| | `renderCrumbs()` | 路徑列：放不下時從根目錄之後開始把中間的層級摺疊成「…」，按「…」列出被摺疊的層級；視窗大小改變時重新計算 |
| | `updateLegend()` | 右下副檔名圖例（目前焦點底下，前 12 名，其餘合併成「其他 N 種」）；每一列是按鈕，有篩選時標題改成「篩選中」、選取的列打勾、這層沒有的副檔名列在最後 |
| | `renderFilterNote()` `initLegend()` | 左下統計的篩選那一行（副檔名＋時間範圍，兩個都符合的檔案數與佔比）；圖例標題上的「時間」開關；圖例的點擊、滑鼠預覽（事件委派；剛點過的那一列在滑鼠移開前不再預覽） |
| `filter.js` | `toggleExts(exts)` `previewExts(exts)` `setTimeRange(r, name)` `clearExtFilter()` `clearFilter()` | 加入或移除副檔名、預覽、設定時間範圍、只取消副檔名、全部取消；改變時通知 `onFilterChange` 註冊的函式（選取變了才重畫圖例，只有預覽變了時只換圓圈的 class） |
| | `hasFilter()` `refreshFilter()` | 有沒有任何篩選（Esc 用）；時間模式開關後重新計算 |
| | `computeHits(exts, range)` `isHit(id)` `filtering()` `inTime(t)` | 符合的節點：副檔名與修改時間都相符的檔案和它們的每一層上層資料夾（整棵樹走一次，依條件快取）；新的掃描結果時 `resetFilter()` 清空 |
| | `tempOf(id)` `tempLabels()` | 資料夾水溫 0～3：有框選時看落在範圍內的檔案佔多少（倒著走先序排列的節點，把檔案數加到上層），沒有框選時看最新的檔案是不是 7／14／30 天內；水溫說明文字 |
| `timeline.js` | `toggleTimeMode()` `applyTimeSettings(s)` | 圖例上的「時間」開關（存到 `/api/display`）；套用設定檔裡的時間模式、尺度、發光天數 |
| | `updateTimeline()` `collect()` `drawPlot()` | 焦點改變時收集底下有修改時間的檔案（整個子樹），分成約 10 px 一格，用抹平過的數量畫地形（高度用平方根），後面再畫一層更平滑的山脊 |
| | `X(age)` `AGE(x)` | 距今幾天 ↔ x 座標：近期放大用 `log(1 + 天數)`，等比例用天數 |
| | `onBrush(ev)` `drawSelection()` `showTip(x)` | `d3.brushX` 框選（拖到最左邊＝不限多舊、最右邊＝到現在；拖拉時每個畫面只重新篩選一次）；光束、被照亮的地形與浮標；滑鼠移到地形上的提示 |
| | `openTimeMenu()` `applyPreset(p)` | 快速選項選單（往上開）與套用 |
| | `timeLabel()` | 目前框選範圍的名稱（快速選項的名稱或日期範圍；左下統計的篩選那一行用） |
| `search.js` | `runSearch(q, all)` | `POST /api/search`；範圍是目前焦點，`all` 時是整個掃描範圍 |
| | `render()` `markName()` `select()` | 結果視窗、標示符合的字、↑↓ 選擇 |
| | `go(it)` | 定位：資料夾直接進入；其他放大到所在資料夾並 `setMark()` |
| | `reveal(it)` `searchKey(e)` `focusSearch()` | 在檔案總管中顯示、對話框鍵盤操作、Ctrl+F |
| `version.js` | `openVersion()` `check()` `render()` | 點右上角版本號開啟視窗、向後端要 GitHub 版本清單、列出每一版與按鈕 |
| | `install(rel, r)` `restart()` | 確認後安裝（更新或退版）、以新版重新啟動 |

#### <a id="fe-layers"></a>5.3 畫面圖層

- `#app`（最底層）：`#topbar`（路徑列、模式切換、搜尋框、按鈕）與 `#viz`。
  - `#viz` 裡的 `<svg>` 有三個群組：`g.circles` 放圓圈，`g.labels` 放文字與搜尋標示，`g.ripples` 放點擊的漣漪。
  - `#viz` 另外還有左下統計 `#stats` 與右下圖例 `#legend`。
  - `#tdock`（`#viz` 下面）：時間模式的海底剖面時間軸，打開時圖表會縮短讓出位置（`#viz` 用 `ResizeObserver` 偵測大小改變並重畫）。
- `#setup`、`#scanning`：蓋在圖表上的全螢幕畫面。
- `#browser`、`#searchDlg`、`#verDlg`、`#confirmDlg`、`#helpDlg`：對話框（`.modal`，加上 `.show` 時淡入）。
- `#corner`：固定在畫面右上角的地球按鈕 `#langBtn`（語言）、`#helpBtn`（操作說明）、「Aa」按鈕 `#dispBtn` 與版本號／作者 `#about`（按一下開啟版本視窗）；圖表畫面時落在工具列右端（工具列右邊用 `--corner-w` 留出空間），設定與掃描畫面時也看得到。
- `#info`：`#viz` 右上方的資訊卡（選取時才顯示）。同一份 HTML 有兩種版面：夜間（深海）用 `.isea` 裡的海底浪 `.ibed` 與氣泡 `.ibub.bn`；日間（淺海）把 `.ihead` 變成水面，用 `.isurf` 與氣泡 `.ibub.bd`；切換只靠 `:root[data-theme="light"] #info …` 的 CSS。
- `#dispMenu`、`#crumbMenu`、`#langMenu`、`#tMenu`：「Aa」顯示設定選單（主題按鈕 `#dTheme`、文字大小 `#dDown` `#dDots` `#dUp`）、路徑列「…」的選單、語言選單、時間軸的快速選項選單（`.menu`）。
- 配色：`style.css` 開頭的 CSS 變數，`:root[data-theme="light"]` 是日間、其他是夜間；要調整配色只改這兩組變數。工具列是 `--tb` `--tb-wave`，資訊卡是 `--i-*`；海浪的形狀是 `--wave-tile`（一格浪的 SVG，當遮罩橫向重複）。
- 文字大小：`--fs` 是倍率，字級用 `--f12`～`--f20`（`calc(12px * var(--fs))` 等）；動畫時間用 `--d-fast` `--d-base`。
- `#tooltip`、`#toast`、`#dead`：提示框、提示訊息（`.ok` `.err` `.info`）、「程式已結束」橫幅。

[↑ 回到目錄](#toc)

### <a id="security"></a>6. 安全機制

| 威脅 | 對策 |
|---|---|
| 其他程式或網頁呼叫 API | 只綁定 `127.0.0.1`；每次啟動產生 128 位元隨機 token，只放在自動開啟的網址裡；所有 `/api/*` 都要帶 |
| DNS rebinding | 檢查 Host 標頭只能是 `127.0.0.1:埠` 或 `localhost:埠` |
| 開啟任意檔案 | 開啟與顯示只接受「掃描結果的節點 ID」，由後端自己查路徑，不接受任意路徑；`seq` 不符就拒絕 |
| 跨站請求偽造（CSRF） | 會改變狀態的 API 一律要 POST |
| 點擊劫持、注入腳本 | CSP 只允許同源腳本（不允許內嵌腳本）、`X-Frame-Options: DENY`；放進 innerHTML 的文字一律經過 `esc()` |
| 誤開可執行檔 | `.exe` `.bat` `.ps1` `.py` `.js` `.lnk` 等類型開啟前先確認 |
| DLL 劫持 | `icu.dll` 只從 System32 載入 |
| 不必要的連網 | 只有在版本視窗按下「檢查」或「安裝」時才連到 GitHub；平常完全不連網路 |
| 下載到被竄改的 exe | 前端只能指定版本標籤；下載網址與 SHA-256 由後端向 GitHub API 查詢，下載後比對大小、SHA-256 與 `MZ` 檔頭，不符就取消；沒有 SHA-256 的版本不允許安裝 |

[↑ 回到目錄](#toc)

### <a id="lifecycle"></a>7. 自動結束的規則

[`App::should_exit()`](#be-app) 每 400 ms 檢查一次：

- 有分頁在 150 秒內送過心跳 → 繼續執行。
- 從來沒有分頁連進來 → 啟動 90 秒後結束；瀏覽器沒開成功時延長到 600 秒。
- 曾經有分頁、現在一個都沒有 → 等 5 秒後結束，讓按 F5 重新整理的分頁有時間重新連上。
- 分頁關閉時，前端用 `sendBeacon` 送出 `/api/shutdown`，所以通常關閉約 5 秒後就結束；沒送成功也會在心跳逾時後結束。
- 在版本視窗按「立即重新啟動」時，新版開好後呼叫 `request_exit()`，目前的程式立刻結束。

[↑ 回到目錄](#toc)

### <a id="howto"></a>8. 常見修改要動哪裡

| 想改的東西 | 位置 | 說明 |
|---|---|---|
| 預設深度、節點上限、逾時秒數 | `src/config.rs` | [2.2](#be-config) |
| 掃描規則（略過、隱藏檔、深度、符號連結） | `src/scan/mod.rs` 的 `scan_tree` | [2.6](#be-scan) |
| 項目太多時怎麼合併 | `src/scan/aggregate.rs` | [2.6](#be-scan) |
| 搜尋的分數、容許的錯字數 | `src/fuzzy/mod.rs` 的 `make_variant`、`match_variant` | [2.7](#be-fuzzy) |
| 搜尋最多回傳幾筆 | `src/scan/search.rs` 的 `MAX_RESULTS` | [2.6](#be-scan) |
| 新增 API | `src/api.rs` 的 `dispatch`，前端用 `util.js` 的 `api()` 呼叫 | [2.9](#be-api)、[3](#api) |
| 新增前端檔案 | 放進 `frontend/`，並在 `src/web.rs` 的 `asset()` 登記 | [2.10](#be-web) |
| 副檔名配色、開啟前要確認的副檔名 | `frontend/js/colors.js` | [5.2](#fe-modules) |
| 圓圈大小、間距、可見數量 | `frontend/js/viz.js` 的 `buildHierarchy`、`frontend/js/state.js` 的常數 | [5.1](#fe-state)、[5.2](#fe-modules) |
| 左鍵／右鍵動作、提示框內容 | `frontend/js/interact.js` | [5.2](#fe-modules) |
| 右鍵選單的文字或位置 | `src/shell.rs` 的 `menu_text()`、`MENU_KEYS` | [2.11](#be-shell) |
| 介面文字或英文翻譯 | 程式裡寫中文原文並用 `t()` 包起來，再到 `frontend/js/i18n.js` 的 `EN` 加上「中文 → 英文」；index.html 的固定文字只要加 `EN`。後端訊息用 `src/i18n.rs` 的 `tr()`／`trf!` 寫中英兩句。切到英文後，主控台的 `window.__i18nMissing` 會列出還沒翻譯的字串 | [5.2](#fe-modules) |
| exe 圖示 | `tools/make_icon.ps1` 產生 `assets/app.ico`，再重新編譯 | [2.14](#be-build)、[更換 exe 圖示](#icon) |
| 版本號、作者 | `Cargo.toml` 的 `version`、`authors` | [版本號](#version) |
| 發佈新版本、更新腳本 | `tools/build-release.ps1`、`tools/update.ps1` | [2.16](#be-tools)、[下載、更新與退版](#download) |
| 版本視窗連到哪個 GitHub repo | `src/config.rs` 的 `UPDATE_REPO`（`tools/update.ps1` 的 `-Repo` 預設值也要一起改） | [2.15](#be-update) |

[↑ 回到目錄](#toc)
