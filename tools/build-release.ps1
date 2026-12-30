<#
.SYNOPSIS
  編譯發佈用的 release 版，複製到 dist\circle_viz.exe，並印出版本與 SHA-256。

.DESCRIPTION
  Rust 會把相依套件原始碼的完整路徑（例如 C:\Users\<帳號>\.cargo\registry\...）寫進 exe 的錯誤訊息裡。
  這裡用 --remap-path-prefix 把使用者資料夾換成 ~，發佈到 GitHub 的 exe 才不會帶有 Windows 帳號名稱。
  編譯完會再掃一次 exe，確認沒有殘留。

.EXAMPLE
  .\tools\build-release.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot                     # 專案根目錄（tools 的上一層）
Set-Location $root
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"   # rustup 安裝的 cargo

# CARGO_ENCODED_RUSTFLAGS 以 0x1F 分隔參數，路徑裡有空白也不會被拆開
$env:CARGO_ENCODED_RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=~"
cargo build --release
if ($LASTEXITCODE -ne 0) { throw '編譯失敗。' }

$exe = Join-Path $root 'target\release\circle_viz.exe'
$text = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($exe))
if ($text.Contains($env:USERPROFILE) -or $text.Contains("\$env:USERNAME\")) {
  throw 'exe 裡還有使用者資料夾的路徑，請檢查 CARGO_ENCODED_RUSTFLAGS。'
}

# 複製到 dist（右鍵選單指向這裡）；正在執行時無法覆蓋
$dist = Join-Path $root 'dist\circle_viz.exe'
$running = @(Get-Process circle_viz -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $dist })
if ($running.Count) {
  Write-Warning "dist\circle_viz.exe 正在執行（PID $($running.Id -join ', ')），沒有複製。關閉後再執行一次即可。"
} else {
  New-Item -ItemType Directory -Force (Split-Path $dist) | Out-Null
  Copy-Item $exe $dist -Force
}

$info = (Get-Item $exe).VersionInfo
$hash = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLower()
"版本：v$($info.ProductVersion)"
"大小：{0:N0} bytes" -f (Get-Item $exe).Length
"SHA-256：$hash"
"檔案：$exe"
