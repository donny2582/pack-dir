// 介面語言（中文／English）：右上角的地球按鈕切換，選擇記在設定檔（/api/display 的 lang）。
//
// 做法（gettext 風格）：
// - 程式裡的字串一律寫中文原文，用 t('中文 {參數}', { 參數 }) 取得目前語言的文字。
// - 英文版是下面的 EN 對照表：中文原文 → 英文（字串，或接收參數、回傳字串的函式，用來處理單複數）。
//   表裡沒有的字串直接顯示中文，並記在 missing 裡（開發時在主控台看 window.__i18nMissing）。
// - index.html 裡的固定文字不用另外標記：initI18n() 啟動時記下所有含中文的文字片段與
//   title／placeholder／aria-label 屬性，切換語言時逐一換掉（比對前先把連續空白縮成一個）。
// - 程式動態產生的內容：切換時發出 'langchange' 事件，各模組用 t() 重畫自己的部分。
// - 第一次啟動時跟著 Windows 的顯示語言（後端判斷，/api/init 的 lang），之後用使用者選的。
import { api } from './util.js';

/** 目前的介面語言：'zh' 或 'en' */
export let lang = 'zh';

/** 英文名詞的單複數：n 是格式化過的數字（可能有千分位逗號），1 用單數，其他用複數 */
const pl = (n, one, many = one + 's') => (String(n).replace(/,/g, '') === '1' ? one : many);

/** 中文原文 → 英文 */
const EN = {
  // ── index.html 的固定文字與屬性 ──
  '深潛 DeepDive': 'DeepDive',
  '深潛': '',
  '圓圈大小的計算方式': 'How circle size is measured',
  '依大小': 'By size',
  '依檔案數': 'By count',
  '搜尋檔案（可容錯）': 'Search files (typos OK)',
  '在目前的資料夾中搜尋檔案或資料夾名稱（Ctrl+F） 容許錯字、同音字、拼音、縮寫、單複數、繁簡體與全形半形的差異':
    'Search file and folder names in the current folder (Ctrl+F)\nTolerates typos, homophones, pinyin, abbreviations, singular/plural, Traditional/Simplified and full/half-width differences',
  '查詢（Enter）': 'Search (Enter)',
  '查詢': 'Search',
  '用目前的設定重新掃描同一個資料夾': 'Rescan the same folder with the current settings',
  '重新掃描': 'Rescan',
  '換資料夾': 'Change folder',
  '項目資訊': 'Item details',
  '取消選取（Esc）': 'Deselect (Esc)',
  '取消選取': 'Deselect',
  '路徑': 'Path',
  '修改日期': 'Modified',
  '層級': 'Level',
  '開啟': 'Open',
  '在檔案總管中顯示': 'Show in Explorer',
  '檔案總管': 'Explorer',
  '複製路徑': 'Copy path',
  '時間軸': 'Timeline',
  '快速選擇時間範圍': 'Quick time ranges',
  '全部 ▾': 'All ▾',
  '資料夾水溫：依資料夾裡的檔案修改時間上色': 'Folder activity: colored by when its files were changed',
  '切換時間軸的尺度': 'Switch the timeline scale',
  '幾天內改過的檔案會發光': 'Files changed within this many days glow',
  '發光': 'Glow',
  '天內': 'days',
  '收起時間軸': 'Collapse timeline',
  '展開時間軸': 'Expand timeline',
  '海底地形：各時期有多少檔案。拖拉可以框選一段時間': 'Seabed terrain: how many files per period. Drag to select a time range',
  '語言 Language': '語言 Language',
  '語言': 'Language',
  '中文': '中文',
  '中': 'EN', // 地球按鈕上的小標籤
  '操作說明與快捷鍵（?）': 'Help and shortcuts (?)',
  '操作說明': 'Help',
  '顯示設定：外觀、文字大小': 'Display: appearance, text size',
  '版本：更新或退回舊版': 'Version: update or roll back',
  '顯示設定': 'Display settings',
  '外觀': 'Appearance',
  '夜間': 'Dark',
  '日間': 'Light',
  '系統': 'System',
  '跟隨 Windows 的深淺色設定': 'Follow the Windows light/dark setting',
  '文字大小': 'Text size',
  '縮小文字（Ctrl＋－）': 'Smaller text (Ctrl + −)',
  '縮小文字': 'Smaller text',
  '放大文字（Ctrl＋＝）': 'Larger text (Ctrl + =)',
  '放大文字': 'Larger text',
  '標準 100%': 'Normal 100%',
  'A＋': 'A+',
  '範例檔案.csv': 'sample.csv',
  '.csv 檔案 · 39.1 KB · 2026/12/30 11:38': '.csv file · 39.1 KB · 2026-12-30 11:38',
  '還原預設': 'Reset',
  'Ctrl＋＝／－ 也能調整': 'Ctrl + = / − also works',
  '關閉訊息': 'Close message',
  '選擇要檢視的資料夾並設定掃描範圍。一切都在這台電腦上執行，不會連上網路。':
    'Choose a folder to view and set the scan range. Everything runs on this computer; nothing goes online.',
  '資料夾路徑': 'Folder path',
  '可直接貼上檔案總管網址列的路徑': 'Paste a path from the Explorer address bar',
  '瀏覽…': 'Browse…',
  '掃描深度': 'Scan depth',
  '包含隱藏與系統檔': 'Include hidden and system files',
  '略過的資料夾（以逗號分隔，不分大小寫；會顯示成灰色、不展開）': 'Folders to skip (comma-separated, case-insensitive; shown gray and not expanded)',
  '返回圖表': 'Back to chart',
  '開始掃描': 'Start scan',
  '最近使用（按一下填入，按兩下直接掃描）': 'Recent (click to fill in, double-click to scan)',
  '正在掃描…': 'Scanning…',
  '取消': 'Cancel',
  '↑ 上一層': '↑ Up',
  '輸入或貼上路徑後按 Enter 前往': 'Type or paste a path, then press Enter',
  '按一下資料夾進入下一層，或在上方直接輸入路徑': 'Click a folder to go into it, or type a path above',
  '選擇此資料夾': 'Choose this folder',
  '↑↓ 選擇 · Enter 或按兩下定位 · Esc 關閉': '↑↓ select · Enter or double-click to locate · Esc to close',
  '定位到圖上': 'Locate on chart',
  '版本': 'Version',
  '平常程式完全不連網路；按下「檢查 GitHub 上的版本」時才會連到 GitHub。 也可以':
    'The program never goes online on its own; it only connects to GitHub when you press "Check versions on GitHub". You can also',
  '在 GitHub 上查看所有版本': 'see all versions on GitHub',
  '。': '.',
  '關閉': 'Close',
  '立即重新啟動': 'Restart now',
  '檢查 GitHub 上的版本': 'Check versions on GitHub',
  '確定': 'OK',
  // 操作說明（第 1 頁）
  '頁面': 'Pages',
  '關閉（Esc）': 'Close (Esc)',
  '畫面與滑鼠': 'Screen & mouse',
  '快捷鍵': 'Shortcuts',
  '第 1 頁': 'Page 1',
  '第 2 頁': 'Page 2',
  '上方工具列': 'Toolbar',
  '：路徑列（點任一層跳回去，太長時中間摺成「…」）、依大小／依檔案數、搜尋、重新掃描、換資料夾':
    ': path bar (click any level to jump back; long paths fold into "…"), By size / By count, search, Rescan, Change folder',
  '右上角': 'Top right',
  '：地球圖示切換語言、「?」這份說明、「Aa」外觀與文字大小、版本號（點一下可以更新或退回舊版）':
    ': the globe switches language, "?" opens this help, "Aa" sets appearance and text size, and the version number lets you update or roll back',
  '圓圈圖': 'Circle chart',
  '：每個圓是一個資料夾或檔案；面積代表大小（或檔案數），檔案的顏色代表副檔名':
    ': each circle is a folder or a file; its area shows the size (or file count), and a file\'s color shows its extension',
  '資訊卡': 'Info card',
  '：選取後出現：路徑、大小、修改日期，以及開啟、在檔案總管中顯示、複製路徑':
    ': appears when you select something: path, size, modified date, plus Open, Show in Explorer and Copy path',
  '圖例': 'Legend',
  '：各副檔名有幾個、多大；點一下只突顯那一種；「時間」打開時間模式':
    ': how many files of each extension and how big; click one to highlight only that type; "Time" turns on time mode',
  '統計': 'Stats',
  '：這一層有幾個檔案、多大；篩選時多一行結果': ': how many files are in this level and how big; an extra line shows filter results',
  '（時間模式）：各時期有幾個檔案；拖拉框選一段時間，最近改過的檔案會發光、資料夾依水溫上色':
    ' (time mode): how many files per period; drag to select a range; recently changed files glow and folders are colored by activity',
  '滑鼠點擊的差異': 'What clicks do',
  '資料夾': 'Folder',
  '檔案': 'File',
  '灰色或藍色虛線圓': 'Gray or blue dashed circle',
  '（略過／未展開／收合）': ' (skipped / not expanded / collapsed)',
  '按一下': 'Click',
  '放大進入（空資料夾是選取）': 'Zoom in (empty folders are selected)',
  '選取，顯示資訊卡': 'Select and show the info card',
  '按兩下': 'Double-click',
  '和按一下一樣': 'Same as click',
  '用預設程式開啟': 'Open with the default program',
  '以它為根目錄重新掃描': 'Rescan with it as the root',
  '右鍵': 'Right-click',
  '在檔案總管中顯示並反白選取（點背景是目前的資料夾）': 'Show and highlight it in Explorer (on the background: the current folder)',
  '點背景': 'Click background',
  '有選取時先取消選取，再點一次回上一層': 'Deselects first if something is selected; click again to go up a level',
  '停在圓上': 'Hover a circle',
  '顯示名稱、大小、修改時間、完整路徑，以及左右鍵會做什麼': 'Shows the name, size, modified time, full path, and what each mouse button does',
  '圓圈的樣子': 'Circle styles',
  '檔案（顏色＝副檔名）': 'File (color = extension)',
  '略過或未展開': 'Skipped or not expanded',
  '項目太多，已收合': 'Too many items, collapsed',
  '合併的小項目': 'Merged small items',
  '部分內容無法讀取': 'Some contents unreadable',
  // 操作說明（第 2 頁）
  '正在搜尋框裡打字時，方向鍵、Backspace 與 ? 留給輸入框。': 'While you type in the search box, the arrow keys, Backspace and ? go to the box.',
  '移動與選取': 'Move & select',
  '在同一層的圓圈之間移動，選到的顯示資訊卡': 'Move between circles in the same level and show the info card',
  '進入資料夾／開啟檔案': 'Enter a folder / open a file',
  '回上一層，並選取剛才的資料夾': 'Go up a level and select the folder you came from',
  '取消選取 → 取消篩選 → 回上一層': 'Deselect → clear filter → go up a level',
  '搜尋與篩選': 'Search & filter',
  '移到搜尋框': 'Go to the search box',
  '（在搜尋框裡）查詢': '(in the search box) search',
  '（在搜尋結果裡）選擇，Enter 定位': '(in search results) choose; Enter to locate',
  '顯示': 'Display',
  '＝': '=',
  '－': '−',
  '還原標準文字大小': 'Reset text size',
  '這份說明': 'This help',
  '打開／關閉': 'Open / close',
  '換頁': 'Switch page',
  // 操作說明（第 3 頁：關於）
  '關於': 'About',
  '第 3 頁': 'Page 3',
  '原始碼': 'Source code',
  '作者：XiangYun。問題回報、建議與商業授權，請在 GitHub 開 issue。':
    'Author: XiangYun. For bug reports, suggestions or a commercial license, open an issue on GitHub.',
  '支持作者，一起來做公益': 'Support the author: do some good together',
  '深潛是一個免費的小工具。如果它幫你省下了整理檔案的時間，與其請作者喝杯咖啡，不如把這份心意送給更需要幫助的人。下面這幾個公益團體都可以線上捐款，金額多少都好，你的每一份支持都會讓社會變得更好一點，這也是對作者最好的鼓勵。一起來做公益吧！':
    'DeepDive is a free little tool. If it saves you time sorting out your files, then instead of buying the author a coffee, pass that kindness on to people who need it more. Each of the charities below takes online donations of any size. Every bit of support makes society a little better, and that is the best encouragement the author could ask for. Let\'s do some good together!',
  '家扶基金會': 'Taiwan Fund for Children and Families',
  '扶助經濟弱勢的兒童與家庭': 'Helps children and families in financial need',
  '心路基金會': 'Syin-Lu Social Welfare Foundation',
  '為智能障礙者提供服務': 'Services for people with intellectual disabilities',
  '現代婦女基金會': 'Modern Women\'s Foundation',
  '協助家暴與性暴力的受害者，推動婦女與兒童人權': 'Supports survivors of domestic and sexual violence, and works for women\'s and children\'s rights',
  '公共電視（公視之友）': 'Public Television Service (PTS Friends)',
  '支持公共媒體': 'Supports public broadcasting',
  '連結會用瀏覽器開啟各團體官方的捐款頁面；捐款直接交給該團體，本程式不會收集任何資料。':
    'The links open each charity\'s official donation page in your browser. Donations go straight to the charity; this program collects no data.',
  '‹ 上一頁': '‹ Back',
  '下一頁 ›': 'Next ›',
  '完成': 'Done',

  // ── chrome.js：路徑列、統計、圖例 ──
  '時間模式：下方的時間軸、最近改過的檔案發光、資料夾水溫': 'Time mode: timeline below, recently changed files glow, folders colored by activity',
  '時間': 'Time',
  '摺疊的層級：': 'Hidden levels: ',
  '共 {files} 個檔案 · {dirs} 個資料夾 · {size}': p => `${p.files} ${pl(p.files, 'file')} · ${p.dirs} ${pl(p.dirs, 'folder')} · ${p.size}`,
  '{name}：{files} 個檔案 · {size}　｜　全部：{all} 個檔案 · {total}':
    p => `${p.name}: ${p.files} ${pl(p.files, 'file')} · ${p.size}　|　All: ${p.all} ${pl(p.all, 'file')} · ${p.total}`,
  ' · 掃描 {sec} 秒': ' · scanned in {sec} s',
  '項目過多：已依大小優先展開，較小的項目已合併、未展開的資料夾已收合（點一下可單獨重新掃描）。':
    'Too many items: the largest were expanded first, smaller items were merged and the rest collapsed (click one to rescan it on its own).',
  '已達掃描上限 {n} 個項目，結果不完整。請縮小範圍或降低深度。': 'Reached the scan limit of {n} items, so the results are incomplete. Choose a smaller folder or a lower depth.',
  '（無副檔名）': '(no extension)',
  '按一下：取消篩選這一種': 'Click: stop filtering this type',
  '按一下：篩選，只突顯這一種': 'Click: filter to highlight only this type',
  '按一下收合／展開': 'Click to collapse / expand',
  '篩選中：{n} 種 ▾': p => `Filtering: ${p.n} ${pl(p.n, 'type')} ▾`,
  '取消副檔名的篩選': 'Clear the extension filter',
  '全部顯示 ✕': 'Show all ✕',
  '副檔名（依檔案數）▾': 'Extensions (by count) ▾',
  '副檔名（依大小）▾': 'Extensions (by size) ▾',
  '其他 {n} 種': p => `${p.n} other ${pl(p.n, 'type')}`,
  '這層沒有': 'Not in this level',
  '、': ', ',
  ' 等 {n} 種': ' and more ({n} types)',
  ' ＋ ': ' + ',
  '篩選：{parts} · 這層沒有符合的檔案': 'Filter: {parts} · no matching files in this level',
  '不到 1': 'under 1',
  '篩選：{parts} · {n} 個檔案 · {size}（佔這層 {p}%）': p => `Filter: ${p.parts} · ${p.n} ${pl(p.n, 'file')} · ${p.size} (${p.p}% of this level)`,

  // ── dialog.js ──
  '確認': 'Confirm',

  // ── display.js ──
  '跟隨系統': 'System',
  '小': 'Small',
  '標準': 'Normal',
  '大': 'Large',
  '特大': 'X-Large',
  '超大': 'XX-Large',
  '顯示設定：{theme}、文字{size}': 'Display: {theme} theme, {size} text',
  '顯示設定：跟隨系統（目前是{actual}）、文字{size}': 'Display: system theme (now {actual}), {size} text',
  '文字大小：{name}（{pct}%）': 'Text size: {name} ({pct}%)',
  '文字{name}': 'Text {name}',

  // ── filter.js：水溫說明 ──
  '一半以上在範圍內': 'Half or more in range',
  '兩成以上': '20% or more',
  '有一些': 'Some',
  '沒有': 'None',
  '7 天內有改': 'Changed ≤ 7 days',
  '14 天內': '≤ 14 days',
  '30 天內': '≤ 30 days',
  '更久': 'Older',

  // ── info.js：資訊卡 ──
  '.{ext} 檔案': '.{ext} file',
  '按兩下圓圈也可以開啟': 'You can also double-click the circle to open it',
  '空資料夾': 'Empty folder',
  '在檔案總管中開啟': 'Open in Explorer',
  '合併了 {m} 個較小的項目（含 {f} 個檔案）': p => `${p.m} smaller ${pl(p.m, 'item')} merged (${p.f} ${pl(p.f, 'file')})`,
  '共 {size}': 'Total {size}',
  '合併': 'Merged',
  '開啟所在的資料夾': 'Open containing folder',
  '這些項目太小，沒有在圖上個別顯示': 'These items are too small to show one by one',
  '資料夾 · 在略過清單中，沒有掃描': 'Folder · on the skip list, not scanned',
  '資料夾 · 已達掃描深度上限，沒有展開': 'Folder · depth limit reached, not expanded',
  '資料夾（項目過多，已收合）· {f} 個檔案': p => `Folder (too many items, collapsed) · ${p.f} ${pl(p.f, 'file')}`,
  '以這裡重新掃描': 'Rescan from here',
  '按兩下圓圈也可以重新掃描': 'You can also double-click the circle to rescan',
  ' · 部分內容無法讀取': ' · some contents unreadable',
  '第 {n} 層': 'Level {n}',
  '讀取中…': 'Loading…',
  '已經不存在': 'No longer exists',
  '無法讀取（{msg}）': 'Cannot read ({msg})',
  '要開啟「{name}」嗎？': 'Open "{name}"?',
  '這是 .{ext} 檔案。用預設程式開啟這類檔案時，可能會直接「執行」它。': 'This is a .{ext} file. Opening it with its default program may run it.',
  '正在開啟：{name}': 'Opening: {name}',
  '已開啟：{name}': 'Opened: {name}',
  '已開啟所在的資料夾': 'Opened the containing folder',
  '已在檔案總管中顯示：{name}': 'Shown in Explorer: {name}',
  '在略過清單中，沒有掃描': 'is on the skip list and was not scanned',
  '已達掃描深度上限，沒有展開': 'reached the depth limit and was not expanded',
  '因為項目過多而收合': 'was collapsed because it has too many items',
  '要以「{name}」重新掃描嗎？': 'Rescan with "{name}" as the root?',
  '這個資料夾{reason}。重新掃描後，圖會改成以它為根目錄。': 'This folder {reason}. After rescanning, the chart uses it as the root.',
  '已複製路徑：{path}': 'Copied path: {path}',

  // ── interact.js：滑鼠提示框 ──
  '按一下：進入「{name}」': 'Click: go into "{name}"',
  '按一下：選取並顯示資訊　按兩下：用預設程式開啟': 'Click: select and show details　Double-click: open with the default program',
  '按一下：選取（空資料夾）': 'Click: select (empty folder)',
  '按一下：選取並顯示資訊': 'Click: select and show details',
  '按一下：選取　按兩下：以「{name}」為根目錄重新掃描': 'Click: select　Double-click: rescan with "{name}" as the root',
  '資料夾（項目過多，已收合）': 'Folder (too many items, collapsed)',
  ' · {f} 個檔案 · {size}': p => ` · ${p.f} ${pl(p.f, 'file')} · ${p.size}`,
  ' · 修改 {date}': ' · modified {date}',
  ' · 最近修改 {date}': ' · last change {date}',
  '按一下：回上一層': 'Click: go up a level',
  '右鍵：{action}': 'Right-click: {action}',

  // ── lifecycle.js、main.js ──
  '程式已經結束（可能已閒置逾時，或已被關閉）。如需繼續使用，請重新執行 circle_viz.exe。':
    'The program has stopped (it may have timed out or been closed). To keep using it, run circle_viz.exe again.',
  '網址缺少存取權杖。請使用 circle_viz.exe 自動開啟的分頁，不要手動輸入網址。':
    'The address is missing its access token. Use the tab that circle_viz.exe opens for you instead of typing the address.',
  '無法連線到 circle_viz：{msg}': 'Cannot connect to circle_viz: {msg}',

  // ── search.js：搜尋結果 ──
  '完全符合': 'Exact',
  '同音字': 'Homophone',
  '拼音': 'Pinyin',
  '近音': 'Sounds alike',
  '錯字': 'Typo',
  '縮寫': 'Abbreviation',
  '搜尋「{q}」': 'Search "{q}"',
  '在「{scope}」中找到 {n} 筆': p => `Found ${p.n} ${pl(p.n, 'match', 'matches')} in "${p.scope}"`,
  '，顯示最相關的 {n} 筆': ', showing the {n} most relevant',
  '搜尋整個「{name}」': 'Search all of "{name}"',
  '這台電腦沒有 Windows 內建的 ICU，無法比對同音字與拼音（其他比對方式照常）。':
    'This computer lacks the Windows ICU library, so homophone and pinyin matching is off (other matching still works).',
  '找不到相符的項目。': 'No matches. ',
  '可以勾選右上角的「搜尋整個…」擴大範圍，或換個關鍵字。': 'Tick "Search all of…" at the top right to widen the search, or try other words.',
  '試試較短或不同的關鍵字。': 'Try shorter or different words.',
  '和其他較小的項目合併成一顆灰色圓圈': 'Merged with other small items into one gray circle',
  '圖上已合併': 'Merged on chart',
  '所在的資料夾項目太多，沒有展開': 'Its folder has too many items and was not expanded',
  '在收合的資料夾裡': 'In a collapsed folder',
  '{n} 個檔案 · {size}': p => `${p.n} ${pl(p.n, 'file')} · ${p.size}`,
  '・單複數': ' · plural',
  '進入這個資料夾': 'Go into this folder',
  '圖上找不到這個項目，請重新掃描後再試。': 'This item is not on the chart. Rescan and try again.',
  '已進入資料夾：{name}': 'Opened folder: {name}',
  '「{name}」和其他較小的項目合併成標示的灰色圓圈，圖上沒有單獨顯示。在搜尋結果按「在檔案總管中顯示」可以直接找到它。':
    '"{name}" is merged with other small items into the marked gray circle, so it has no circle of its own. Use "Show in Explorer" in the search results to find it directly.',
  '「{name}」在收合的資料夾「{dir}」裡（項目太多沒有展開）。點那個資料夾可以單獨重新掃描它。':
    '"{name}" is inside the collapsed folder "{dir}" (too many items to expand). Click that folder to rescan it on its own.',
  '已定位：{name}': 'Located: {name}',

  // ── setup.js：設定與掃描畫面 ──
  '深潛 DeepDive v{v}': 'DeepDive v{v}',
  '請輸入資料夾路徑。': 'Enter a folder path.',
  '已用 {sec} 秒': '{sec} s elapsed',
  '快完成了': 'Almost done',
  '還要約 {n} 秒': 'about {n} s left',
  '約 {pct}%': 'about {pct}%',
  ' · 每秒約 {n} 個': ' · about {n} items/s',
  '已掃描 {n} 個項目': p => `Scanned ${p.n} ${pl(p.n, 'item')}`,
  '項目很多（超過 {n} 個），完成後會自動合併較小的項目。也可以按「取消」，縮小範圍或降低深度。':
    'Lots of items (over {n}); smaller items will be merged when the scan finishes. You can also press Cancel and choose a smaller folder or lower depth.',
  '正在繪製…': 'Drawing…',
  '讀取掃描結果失敗：{msg}': 'Could not load the scan result: {msg}',
  '掃描失敗。': 'Scan failed.',

  // ── timeline.js：時間軸 ──
  '一週內': 'Past week',
  '一個月內': 'Past month',
  '半年內': 'Past 6 months',
  '超過一年沒動': 'Untouched 1+ year',
  '超過三年沒動': 'Untouched 3+ years',
  '今天': 'Today',
  '1 天': '1 d',
  '3 天': '3 d',
  '1 週': '1 wk',
  '2 週': '2 wk',
  '1 個月': '1 mo',
  '3 個月': '3 mo',
  '半年': '6 mo',
  '1 年': '1 y',
  '2 年': '2 y',
  '3 年': '3 y',
  '5 年': '5 y',
  '10 年': '10 y',
  '20 年': '20 y',
  '最早': 'Earliest',
  '{a} ～ {b}': '{a} – {b}',
  '全部時間': 'All time',
  '這段時間 {n} 個檔案 · {size}': p => `In range: ${p.n} ${pl(p.n, 'file')} · ${p.size}`,
  '在地形上拖拉，框選一段時間': 'Drag across the terrain to select a time range',
  '水溫': 'Activity',
  '等比例': 'Linear',
  '近期放大': 'Recent zoom',
  '{when} · {n} 個檔案 · {size}': p => `${p.when} · ${p.n} ${pl(p.n, 'file')} · ${p.size}`,
  '{when} · 沒有檔案': '{when} · no files',

  // ── util.js、viz.js ──
  '其他 {n} 個較小的項目': p => `${p.n} other smaller ${pl(p.n, 'item')}`,
  '已略過': 'Skipped',
  '未展開': 'Not expanded',
  '已收合 · {size}': 'Collapsed · {size}',
  '{n} 個檔案': p => `${p.n} ${pl(p.n, 'file')}`,
  '（這個資料夾是空的）': '(This folder is empty)',

  // ── browser.js（捷徑名稱由後端給中文） ──
  '桌面': 'Desktop',
  '文件': 'Documents',
  '下載': 'Downloads',
  '使用者資料夾': 'User folder',
  '本機（所有磁碟機）— 也可以輸入路徑後按 Enter': 'This PC (all drives) — or type a path and press Enter',
  '（沒有子資料夾）': '(No subfolders)',

  // ── version.js：版本視窗 ──
  '目前使用 v{v}': 'Using v{v}',
  '按下「檢查 GitHub 上的版本」，就會列出所有可以更新或退回的版本。': 'Press "Check versions on GitHub" to list every version you can update or roll back to.',
  '正在連線到 GitHub…': 'Connecting to GitHub…',
  'GitHub 上還沒有發佈任何版本。': 'No versions have been published on GitHub yet.',
  '最新': 'Latest',
  '目前使用': 'In use',
  '預覽版': 'Preview',
  '在 GitHub 查看': 'View on GitHub',
  '無法安裝': 'Can\'t install',
  '這個版本沒有附 exe，或 GitHub 沒有提供 SHA-256，無法安全地安裝': 'This version has no exe attached, or GitHub gives no SHA-256, so it cannot be installed safely',
  '更新到這版': 'Update to this',
  '退回這版': 'Roll back to this',
  '要更新到 {tag} 嗎？': 'Update to {tag}?',
  '要退回到 {tag} 嗎？': 'Roll back to {tag}?',
  '（{size}）': ' ({size})',
  '會從 GitHub 下載 {tag} 的 circle_viz.exe{size}，驗證 SHA-256 後取代：\n{exe}\n\n完成後按「立即重新啟動」就會使用 {tag}。':
    'This downloads circle_viz.exe for {tag}{size} from GitHub, checks its SHA-256 and replaces:\n{exe}\n\nThen press "Restart now" to use {tag}.',
  '更新': 'Update',
  '退回': 'Roll back',
  '正在下載並驗證 {tag}…': 'Downloading and verifying {tag}…',
  '已更新為 {tag}（SHA-256 驗證通過）。\n按「立即重新啟動」改用 {tag}；或之後關掉這個分頁，下次開啟時就會是 {tag}。':
    'Updated to {tag} (SHA-256 verified).\nPress "Restart now" to switch to {tag}, or close this tab later and {tag} will open next time.',
  '已退回為 {tag}（SHA-256 驗證通過）。\n按「立即重新啟動」改用 {tag}；或之後關掉這個分頁，下次開啟時就會是 {tag}。':
    'Rolled back to {tag} (SHA-256 verified).\nPress "Restart now" to switch to {tag}, or close this tab later and {tag} will open next time.',
  '正在以 {tag} 重新啟動：新的分頁會自動開啟，這個分頁可以關閉了。': 'Restarting with {tag}: a new tab will open by itself, and you can close this one.',
};

/** 找不到英文翻譯的中文字串（開發時檢查用） */
const missing = new Set();
window.__i18nMissing = missing;

/** 把參數 {name} 換進字串 */
const fill = (s, p) => (p ? s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? p[k] : m)) : s);

/** 目前語言的文字：zh 是中文原文（可含 {參數}），p 是參數 */
export function t(zh, p) {
  if (lang !== 'en') return fill(zh, p);
  const v = EN[zh];
  if (v === undefined) { missing.add(zh); return fill(zh, p); }
  return typeof v === 'function' ? v(p || {}) : fill(v, p);
}

// ───────── index.html 的固定文字 ─────────

const CJK = /[\u3400-\u9fff\uff00-\uffef\u3000-\u303f]/;
/** 要跟著語言換掉的屬性 */
const ATTRS = ['title', 'placeholder', 'aria-label'];
let texts = []; // { node, zh }：含中文的文字片段
let attrs = []; // { el, name, zh }：含中文的屬性

/** 比對用的鍵：連續空白縮成一個、去掉頭尾空白 */
const norm = s => s.replace(/\s+/g, ' ').trim();

/** 啟動時記下 index.html 裡所有含中文的文字片段與屬性（要在各模組產生動態內容之前呼叫） */
export function initI18n() {
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const p = n.parentNode;
    if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE')) continue;
    if (CJK.test(n.nodeValue)) texts.push({ node: n, zh: n.nodeValue });
  }
  for (const el of document.querySelectorAll(ATTRS.map(a => `[${a}]`).join(','))) {
    if (el.hasAttribute('data-i18n-js')) continue; // 屬性由程式自己用 t() 設定（例如「Aa」的提示），不要記
    for (const name of ATTRS) {
      const v = el.getAttribute(name);
      if (v && CJK.test(v)) attrs.push({ el, name, zh: v });
    }
  }
}

/** 把固定文字換成目前的語言（保留原本的頭尾空白） */
function applyStatic() {
  for (const s of texts) {
    const key = norm(s.zh);
    let v = key;
    if (lang === 'en') {
      v = EN[key];
      if (v === undefined) { missing.add(key); v = key; }
    }
    const lead = s.zh.match(/^\s*/)[0], trail = s.zh.match(/\s*$/)[0];
    s.node.nodeValue = lang === 'en' ? lead + v + trail : s.zh;
  }
  for (const a of attrs) {
    if (lang !== 'en') { a.el.setAttribute(a.name, a.zh); continue; }
    const key = norm(a.zh);
    const v = EN[key];
    if (v === undefined) missing.add(key);
    a.el.setAttribute(a.name, v === undefined ? a.zh : v);
  }
}

// ───────── 右上角的地球按鈕 ─────────

/** 語言選單是否開著（main.js 的 Esc 處理用） */
export function isLangMenuOpen() { return document.querySelector('#langMenu').classList.contains('show'); }
/** 關閉語言選單 */
export function closeLangMenu() { document.querySelector('#langMenu').classList.remove('show'); }

/** 在地球按鈕下方打開選單（靠右對齊，不超出視窗） */
function openLangMenu() {
  const r = document.querySelector('#langBtn').getBoundingClientRect();
  const m = document.querySelector('#langMenu');
  m.style.top = (r.bottom + 6) + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
  m.classList.add('show');
  document.querySelector('#langBtn').setAttribute('aria-expanded', 'true');
}

/** 地球上的小標籤（中／EN）與選單上的勾勾 */
function updateLangUi() {
  const badge = document.querySelector('#langBadge');
  if (badge) badge.textContent = lang === 'en' ? 'EN' : '中';
  document.querySelectorAll('#langMenu button[data-lang]').forEach(b => {
    const on = b.dataset.lang === lang;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
}

/**
 * 切換語言：換掉固定文字、更新地球按鈕，再發出 'langchange' 讓各模組重畫動態內容。
 * save = 使用者自己選的（存到設定檔）；載入時套用設定則不必。
 */
export function setLang(l, save) {
  const next = l === 'en' ? 'en' : 'zh';
  const changed = next !== lang;
  lang = next;
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
  applyStatic();
  updateLangUi();
  if (changed) dispatchEvent(new Event('langchange'));
  if (save) api('display', { lang }).catch(() => { });
}

/** 綁定地球按鈕與選單 */
export function initLangMenu() {
  const btn = document.querySelector('#langBtn');
  btn.onclick = e => { e.stopPropagation(); isLangMenuOpen() ? closeLangMenu() : openLangMenu(); };
  document.querySelectorAll('#langMenu button[data-lang]').forEach(b => {
    b.onclick = () => { closeLangMenu(); btn.setAttribute('aria-expanded', 'false'); setLang(b.dataset.lang, true); };
  });
  addEventListener('mousedown', e => {
    if (isLangMenuOpen() && !e.target.closest('#langMenu, #langBtn')) { closeLangMenu(); btn.setAttribute('aria-expanded', 'false'); }
  });
  addEventListener('resize', () => { if (isLangMenuOpen()) openLangMenu(); });
  updateLangUi();
}
