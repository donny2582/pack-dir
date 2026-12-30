# DeepDive (circle_viz): see your folders as circles

[中文說明（README.md）](README.md)

A small, single-file Windows tool (about 1 MB) that runs entirely offline. It draws a folder as a circle-packing chart with D3.js: every circle is a folder or a file, its area shows the size (or file count), and a file's color shows its extension.
It never goes online on its own; it only connects to GitHub when you press "Check versions on GitHub" in the version window, or install a version from there.

The program is called "DeepDive" on screen. The exe name, the settings folder (`%APPDATA%\CircleViz`) and the repo name are still `circle_viz` / `pack-dir`.

Author: XiangYun · Source: <https://github.com/donny2582/pack-dir> · [Latest release](https://github.com/donny2582/pack-dir/releases/latest) · License: [PolyForm Noncommercial 1.0.0](#license) (no commercial use)

## <a id="toc"></a>Contents

- [Download, update and roll back](#download)
- [Usage](#usage)
  - [Mouse and keyboard](#controls)
  - [Fuzzy search](#search)
  - [Time mode](#time)
  - [Language](#language)
- [File Explorer right-click menu](#context-menu)
- [Build](#build)
- [Version number](#version)
- [License](#license)
- [Support the author](#support)
- [Architecture docs](#architecture)

## <a id="download"></a>Download, update and roll back

**Download**: get `circle_viz.exe` from [Releases](https://github.com/donny2582/pack-dir/releases) and put it in any folder (for example `C:\Tools\circle_viz\`). No installation is needed.
To open folders from their right-click menu, run `circle_viz.exe --install` once from the exe's folder (see [File Explorer right-click menu](#context-menu)).

**Update or roll back from inside the program** (v0.2.0 and later):

1. Click the version number at the top right (the line below it says "author: XiangYun") to open the version window.
2. Press "Check versions on GitHub". Every version on GitHub is listed, newest first, and the one you are using is marked.
3. Press "Update to this" on a newer version or "Roll back to this" on an older one. After you confirm, it downloads the exe, checks its SHA-256 and replaces the current exe.
   "View on GitHub" shows what changed in a version; the link at the top of the window lists all versions.
4. Press "Restart now" to switch to the new version (it opens the same folder), or close the tab later and the new version opens next time.

The old exe is first renamed to `circle_viz.old.exe` (a running exe cannot be overwritten) and is deleted the next time the program starts.
An exe in a place that needs administrator rights (such as Program Files) cannot be replaced, so keep it in a normal folder.

**Update or roll back with the script** (for v0.1.0, which has no version window, or if you prefer the command line): run `tools\update.cmd` (or `tools\update.ps1`). It lists every version on GitHub; type a number to download it and replace the current exe. Its prompts are in Chinese.

```powershell
.\tools\update.ps1                    # list versions and pick one (picking an older one rolls back)
.\tools\update.ps1 -List              # only list the versions
.\tools\update.ps1 -Version v0.1.0    # install a given version directly
.\tools\update.ps1 -Target C:\Tools\circle_viz\circle_viz.exe   # choose which exe to replace
```

- The script is separate from the exe: the exe itself still never goes online.
- After downloading, it compares the size and SHA-256 that GitHub reports. If they differ, it cancels and keeps your exe.
- A running program cannot be replaced. Close its browser tab first; the program exits about 5 seconds later.
- If PowerShell blocks the script (execution policy), use `update.cmd`, or run `powershell -ExecutionPolicy Bypass -File tools\update.ps1`.

[↑ Back to contents](#toc)

## <a id="usage"></a>Usage

| How you start it | What happens |
|---|---|
| `circle_viz.exe "C:\Some folder"`, or from the right-click menu | Scans that folder right away |
| Double-click `circle_viz.exe` | Shows the settings screen first (path, depth, folders to skip, hidden files) |
| `circle_viz.exe --version` | Shows the version number |
| `circle_viz.exe --help` | Shows the command-line options |

The program runs a tiny local web server on `127.0.0.1` and opens the chart in your default browser. It exits about 5 seconds after you close the tab. It also exits if the tab stops responding for 150 seconds, or if no page connects within 90 seconds of starting.

### <a id="controls"></a>Mouse and keyboard

| Action | Result |
|---|---|
| Hover a circle | After about 0.15 s a tooltip shows the name, size, modified time, full path, and what each mouse button does |
| Click a folder | Zoom into it |
| Click a file | Select it and show the info card at the top right: path, size, modified date, plus Open, Show in Explorer and Copy path |
| Double-click a file (or select it and press Enter) | Open it with the default Windows program. Types that may run directly (`.exe`, `.bat`, `.py`, `.js`…) ask first, with Cancel as the default |
| Double-click a gray or blue dashed circle (skipped / not expanded / collapsed) | Rescan with it as the root (a single click only selects it) |
| Right-click any circle | Show and highlight it in File Explorer |
| Click the background | Deselect first if something is selected; otherwise go up a level |
| ← → ↑ ↓ | Move the selection between circles in the same level (the nearest circle in that direction); with a filter on, only matching circles |
| Enter | Go into the selected folder, or open the selected file |
| Backspace | Go up a level and select the folder you came from |
| Esc | Deselect → clear the filter → go up a level |
| Click an extension in the legend (bottom right) | Filter: only that type keeps its color, with a thin bright outline; the rest fade but stay in place. Click several to combine them, click again to remove one, and hover a row to preview it |
| "…" in the path bar | A long path folds its middle levels into "…"; click it to jump to one of them |
| Globe at the top right | Switch the language (see [Language](#language)) |
| "?" at the top right (or press ?) | Help: page 1 explains the screen and what clicks do, page 2 lists the shortcuts, and page 3 (About) has the GitHub address and the [charity donation links](#support) |
| "Aa" at the top right | Display settings: Dark / Light / System theme and five text sizes (90% to 150%) |
| Ctrl + = / Ctrl + − / Ctrl + 0 | Larger text / smaller text / normal text |
| Ctrl + F | Go to the search box |
| Version number at the top right | Open the version window (update or roll back) |

Settings (depth, folders to skip, recent folders, theme, text size, time mode, language) are saved in `%APPDATA%\CircleViz\settings.json`.
When "Animation effects" is turned off in Windows (Settings → Accessibility → Visual effects), all animations are turned off too.

### <a id="search"></a>Fuzzy search

Type in the search box and press Enter. It searches the folder you are zoomed into; tick "Search all of…" in the results to search the whole scan.
Pick a result and press Enter, double-click it, or press "Locate on chart": a file is marked with a yellow ring in its folder, and a folder is opened.

| Label | Meaning | Example (finding `表一欄位.csv`) |
|---|---|---|
| Exact | Ignores case, full/half-width forms, Traditional/Simplified Chinese and separators | `表一欄位`, `栏位`, `ＣＳＶ`, `表一欄位csv` |
| Homophone | Chinese characters that sound the same | `表依欄未` |
| Pinyin | Pinyin letters for Chinese characters | `biaoyi`, `biao yi lan wei` |
| Abbreviation | The letters appear in order, with gaps allowed | `bylw`, `tbl` → table |
| Typo | One or two letters wrong, missing or extra | `kernal32` → kernel32 |
| Sounds alike | Several characters differ but sound close | |
| · plural | English singular/plural forms | `reports` → report, `category` → Categories |

- Words separated by spaces must all match, in any order (for example `age stat`).
- Pinyin and Traditional/Simplified conversion use the ICU library built into Windows 10 1903 and later (`icu.dll`). Nothing is downloaded.
- Items merged into "N other smaller items", or inside collapsed folders, can still be found.

### <a id="time"></a>Time mode

Press "Time" (the wave icon) in the legend title to turn on time mode. Its on/off state is saved.

- A seabed-like timeline appears below the chart: the height of the terrain is how many files were changed in each period. The oldest are on the left and today is on the right. Hover the terrain to see the number of files and their size for that period.
- Drag across the terrain to select a time range. Matching files light up and the rest fade; this combines with the extension filter. Click an empty spot to clear it.
- Quick ranges: past week, past month, past 6 months, untouched 1+ year, untouched 3+ years, all time. The scale can be "Recent zoom" (recent days get more room) or "Linear".
- Files changed in the last 3, 7, 14 or 30 days glow.
- Folders are colored by activity. With a range selected, a folder is warmer the larger the share of its files in that range; with no range, it depends on whether its newest file was changed within 7, 14 or 30 days.

### <a id="language"></a>Language

The globe at the top right switches the interface between 中文 (Chinese) and English. The small badge on the globe shows the current language ("中" or "EN").

- The text changes right away; the folder, selection, filters and time mode stay as they are.
- The choice is saved. Until you choose, the program follows the Windows display language: Chinese on Chinese Windows, English otherwise.
- The program's Windows message boxes (for example after `--install`) and the File Explorer right-click menu follow the same language.
- In English the program is called "DeepDive", and dates are written as 2024-03-02.
- File and folder names are never translated.

[↑ Back to contents](#toc)

## <a id="context-menu"></a>File Explorer right-click menu

Option 1 (recommended): run this from where the exe is. It writes the exe's own path to `HKEY_CURRENT_USER` (no administrator rights needed), and the menu item shows the exe's icon:

```powershell
.\circle_viz.exe --install      # add
.\circle_viz.exe --uninstall    # remove
```

The menu item is "View in DeepDive" in English and "以深潛檢視" in Chinese. If you switch the language in the program, or install a new version, the installed menu updates its text by itself the next time that exe starts; you do not need to install it again.

Option 2: open `install_context_menu.reg` in Notepad, change the example path `C:\\Tools\\circle_viz\\circle_viz.exe` to where the exe really is, and double-click the file. For an English menu, also change `@="以深潛檢視"` to `@="View in DeepDive"`. To remove it, double-click `uninstall_context_menu.reg`.

The new Windows 11 right-click menu does not show items like this; look under "Show more options" (or Shift + right-click).

[↑ Back to contents](#toc)

## <a id="build"></a>Build

You need Rust. The project uses the GNU toolchain (`stable-x86_64-pc-windows-gnu`), so Visual Studio Build Tools are not required.

```powershell
New-Item -ItemType Directory -Force assets
Invoke-WebRequest https://d3js.org/d3.v7.min.js -OutFile assets\d3.v7.min.js
cargo build --release
```

Output: `target\release\circle_viz.exe`, a single file. The web page, D3.js and the icon are embedded, and it depends only on DLLs that ship with Windows.

For a release build, `tools\build-release.ps1` also removes your user folder path from the exe, copies it to `dist`, and prints the SHA-256.

> `Cargo.lock` pins `windows-sys` to 0.59: version 0.61 and later need an extra `dlltool.exe` on the GNU toolchain.
> Do not run `cargo update` without arguments. If you did, run `cargo update -p windows-sys --precise 0.59.0`.

[↑ Back to contents](#toc)

## <a id="version"></a>Version number

Current version: **0.2.0**, following [Semantic Versioning](https://semver.org/) (major.minor.patch). The version is set only in `Cargo.toml` (`version`) and is copied into the exe's file properties, `--version`, and the top right of the screen.

Changes in each version are listed in [CHANGELOG.md](CHANGELOG.md) (in Chinese).

[↑ Back to contents](#toc)

## <a id="license"></a>License

This project is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). **Commercial use is not allowed.** The summary below is for convenience only; the [LICENSE](LICENSE) text is what counts.

| | |
|---|---|
| Allowed | Personal use, study, research, testing and hobby projects; use by schools, charities, public research organizations and government bodies (whatever their funding); changing the program and sharing the original or changed versions |
| When you share it, include | The license text (or its address, <https://polyformproject.org/licenses/noncommercial/1.0.0>) and the `Required Notice:` line below |
| Not allowed | Commercial use, such as a company using it for profit or building it into a product or service it sells |
| Commercial license | Open an issue on GitHub: <https://github.com/donny2582/pack-dir/issues> |
| Warranty | None. The software is provided as is, and the author is not liable for damages from using it |
| Applies to | All versions, including v0.1.0 and v0.2.0, which were published before the license file was added |

Required Notice: Copyright (c) 2026 XiangYun (https://github.com/donny2582/pack-dir)

The exe also includes components written by others: D3.js (ISC) and several Rust crates (MIT / Apache-2.0 and others). They keep their own permissive licenses and are not limited by the noncommercial terms above; see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for their notices.

[↑ Back to contents](#toc)

## <a id="support"></a>Support the author: do some good together

DeepDive is a free little tool. If it saves you time sorting out your files, then instead of buying the author a coffee, pass that kindness on to people who need it more. Each of the charities below takes online donations of any size. Every bit of support makes society a little better, and that is the best encouragement the author could ask for. Let's do some good together!

| Charity | What it does | Donation page |
|---|---|---|
| Taiwan Fund for Children and Families (家扶基金會) | Helps children and families in financial need | <https://www.ccf.org.tw/support/project> |
| Syin-Lu Social Welfare Foundation (心路基金會) | Services for people with intellectual disabilities | <https://www.syinlu.org.tw/donation/english/donate> |
| Modern Women's Foundation (現代婦女基金會) | Supports survivors of domestic and sexual violence, and works for women's and children's rights | <https://www.38.org.tw/donation/method> |
| Public Television Service, PTS Friends (公共電視) | Supports public broadcasting | <https://friends.pts.org.tw/donation?tab=%E7%B4%94%E6%8D%90%E6%AC%BE> |

Donations go straight to each charity. The same links are in the program under "?" → "About".

[↑ Back to contents](#toc)

## <a id="architecture"></a>Architecture docs

The detailed developer documentation (how each backend and frontend module works, the HTTP API, data formats, security measures and where to change things) is in the Chinese [README.md](README.md#arch).
