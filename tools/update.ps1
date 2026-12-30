<#
.SYNOPSIS
  從 GitHub Releases 下載指定版本的 circle_viz.exe，用來更新或退回舊版。

.DESCRIPTION
  列出 GitHub 上所有已發佈的版本，選一個就下載並取代目前的 exe。
  circle_viz.exe 本身完全不連網路，只有執行這個腳本時才會連到 GitHub。
  下載後會比對 GitHub 提供的檔案大小與 SHA-256，確認檔案完整、沒有被竄改才會取代。

.PARAMETER Version
  直接安裝這個版本（例如 v0.1.0 或 0.1.0），不顯示選單。

.PARAMETER List
  只列出可用的版本，不安裝。

.PARAMETER Target
  要取代的 exe。沒有指定時依序找：和這個腳本同一個資料夾的 circle_viz.exe、..\dist\circle_viz.exe。

.PARAMETER Repo
  GitHub 的 repo（擁有者/名稱）。

.EXAMPLE
  .\tools\update.ps1                    # 顯示版本清單，輸入編號選擇（Enter = 最新版）
  .\tools\update.ps1 -List              # 只列出版本
  .\tools\update.ps1 -Version v0.1.0    # 直接安裝（更新或退回）指定版本
#>
param(
  [string]$Version,
  [switch]$List,
  [string]$Target,
  [string]$Repo = 'donny2582/pack-dir'
)
$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 預設可能不啟用 TLS 1.2，而 GitHub 只接受 TLS 1.2 以上
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$AssetName = 'circle_viz.exe'                      # Release 裡附的 exe 檔名
$Headers = @{ 'User-Agent' = 'circle_viz-updater'; 'Accept' = 'application/vnd.github+json' }

# 版本字串 → 去掉開頭的 v（"v0.1.0" → "0.1.0"）
function Get-Ver([string]$Tag) { $Tag.Trim().TrimStart('v', 'V') }

# 比較兩個版本：a 比 b 舊回傳負數、相同回傳 0、比較新回傳正數（無法解析時用字串比較）
function Compare-Ver([string]$A, [string]$B) {
  try { return ([version](Get-Ver $A)).CompareTo([version](Get-Ver $B)) }
  catch { return [string]::CompareOrdinal((Get-Ver $A), (Get-Ver $B)) }
}

# ───────── 要更新哪一個 exe ─────────
if (-not $Target) {
  $candidates = @((Join-Path $PSScriptRoot $AssetName), (Join-Path $PSScriptRoot "..\dist\$AssetName"))
  $Target = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $Target) { $Target = $candidates[1] }   # 都還沒有：第一次安裝，放到 dist
}
$Target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Target)

# 目前安裝的版本：讀 exe 的檔案資訊（「內容 → 詳細資料」的產品版本）
$Current = $null
if (Test-Path $Target) {
  $pv = (Get-Item $Target).VersionInfo.ProductVersion
  if ($pv) { $Current = $pv.Trim() }
}

# ───────── 取得 GitHub 上的版本清單 ─────────
try {
  $releases = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases?per_page=100" -Headers $Headers
} catch {
  throw "無法連線到 GitHub 取得版本清單（$Repo）：$($_.Exception.Message)"
}
# 只留下有附 exe 的正式發佈（GitHub 依發佈時間由新到舊排列）
$Items = @($releases | Where-Object { -not $_.draft } | ForEach-Object {
  $asset = $_.assets | Where-Object { $_.name -eq $AssetName } | Select-Object -First 1
  if ($asset) {
    [pscustomobject]@{ Tag = $_.tag_name; Date = ([datetime]$_.published_at).ToLocalTime(); Pre = [bool]$_.prerelease; Asset = $asset }
  }
})
if ($Items.Count -eq 0) { throw "GitHub 上還沒有附帶 $AssetName 的版本。" }

# ───────── 顯示清單 ─────────
Write-Host ("目前安裝：{0}　位置：{1}" -f $(if ($Current) { "v$Current" } else { '（沒有）' }), $Target)
Write-Host '可用的版本：'
for ($i = 0; $i -lt $Items.Count; $i++) {
  $it = $Items[$i]
  $marks = @()
  if ($i -eq 0) { $marks += '最新' }
  if ($it.Pre) { $marks += '預覽版' }
  if ($Current -and (Compare-Ver $it.Tag $Current) -eq 0) { $marks += '目前安裝' }
  $note = if ($marks.Count) { '（' + ($marks -join '、') + '）' } else { '' }
  Write-Host ("  [{0}] {1,-10} {2:yyyy-MM-dd} {3}" -f ($i + 1), $it.Tag, $it.Date, $note)
}
if ($List) { return }

# ───────── 選擇版本 ─────────
if ($Version) {
  $Pick = $Items | Where-Object { (Compare-Ver $_.Tag $Version) -eq 0 } | Select-Object -First 1
  if (-not $Pick) { throw "GitHub 上沒有版本 $Version。" }
} else {
  $ans = Read-Host '輸入要安裝的版本編號（Enter = 最新版，q = 取消）'
  if ($ans -eq 'q') { return }
  if (-not $ans) { $ans = '1' }
  $n = 0
  if (-not [int]::TryParse($ans, [ref]$n) -or $n -lt 1 -or $n -gt $Items.Count) {
    throw "請輸入 1 到 $($Items.Count) 之間的編號。"
  }
  $Pick = $Items[$n - 1]
}
if ($Current -and (Compare-Ver $Pick.Tag $Current) -eq 0) { Write-Host "目前已經是 $($Pick.Tag)，不需要變更。"; return }

# 正在執行的 exe 無法覆蓋
$running = @(Get-Process circle_viz -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Target })
if ($running.Count) {
  throw "circle_viz 正在執行（PID $($running.Id -join ', ')）。請先關閉它的瀏覽器分頁，等程式自動結束後再試一次。"
}

# ───────── 下載、驗證、取代 ─────────
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('circle_viz_' + [guid]::NewGuid().ToString('N') + '.exe')
try {
  Write-Host "下載 $($Pick.Tag)…"
  Invoke-WebRequest -Uri $Pick.Asset.browser_download_url -OutFile $tmp -Headers @{ 'User-Agent' = 'circle_viz-updater' } -UseBasicParsing
  if ((Get-Item $tmp).Length -ne $Pick.Asset.size) { throw '下載的檔案大小不符，可能沒有下載完整，已取消。' }
  # GitHub 會替每個 Release 附件計算 SHA-256（API 的 digest 欄位，格式 "sha256:十六進位"）
  if ("$($Pick.Asset.digest)" -match '^sha256:([0-9a-fA-F]{64})$') {
    $hash = (Get-FileHash $tmp -Algorithm SHA256).Hash
    if ($hash -ne $Matches[1]) { throw 'SHA-256 不符，檔案可能損壞或被竄改，已取消。' }
    Write-Host 'SHA-256 檢查通過。'
  } else {
    Write-Warning 'GitHub 沒有提供這個檔案的 SHA-256，只檢查了檔案大小。'
  }
  $dir = Split-Path $Target
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
  Move-Item $tmp $Target -Force
} finally {
  if (Test-Path $tmp) { Remove-Item $tmp -Force }   # 失敗時清掉暫存檔
}

$verb = if (-not $Current) { '安裝' } elseif ((Compare-Ver $Pick.Tag $Current) -lt 0) { '退回' } else { '更新' }
Write-Host ("已{0}為 {1}：{2}" -f $verb, $Pick.Tag, $Target)
