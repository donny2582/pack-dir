<#
.SYNOPSIS
  把圖片（png / jpg / webp / bmp …）轉成多尺寸的 Windows 圖示 assets\app.ico。
  重新執行 cargo build --release 後，exe 就會換成新圖示。

.PARAMETER Source
  原圖路徑。預設是 assets\icon-source.webp。

.PARAMETER Out
  輸出的 .ico 路徑。預設是 assets\app.ico（build.rs 讀的就是這個檔案）。

.PARAMETER Sizes
  要產生的尺寸（像素）。檔案總管、工作列、Alt+Tab 會依顯示大小挑最接近的尺寸。

.EXAMPLE
  .\tools\make_icon.ps1
  .\tools\make_icon.ps1 -Source C:\圖片\new.png
#>
param(
  [string]$Source = (Join-Path $PSScriptRoot '..\assets\icon-source.webp'),
  [string]$Out = (Join-Path $PSScriptRoot '..\assets\app.ico'),
  [int[]]$Sizes = @(256, 128, 64, 48, 32, 24, 16)
)
$ErrorActionPreference = 'Stop'                         # 任何錯誤都直接中止，不產生壞掉的 ico
Add-Type -AssemblyName PresentationCore, WindowsBase    # 載入 WPF 的影像處理類別

# 轉成完整路徑（輸出檔可能還不存在，所以不能用 Resolve-Path）
$Source = (Resolve-Path $Source).Path
$Out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)

# 用 Windows 內建的影像元件（WIC）讀取原圖，支援 webp
$fs = [IO.File]::OpenRead($Source)
try {
  $decoder = [System.Windows.Media.Imaging.BitmapDecoder]::Create(
    $fs, [System.Windows.Media.Imaging.BitmapCreateOptions]::None, [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
  $src = $decoder.Frames[0]
} finally { $fs.Dispose() }

# 非正方形的圖置中，四周留透明
$side = [Math]::Max($src.PixelWidth, $src.PixelHeight)   # 以長邊為準縮放，整張圖都放得下
$images = New-Object System.Collections.Generic.List[object]
foreach ($size in $Sizes) {
  # 在 size × size 的透明畫布上，以高品質縮放把原圖畫在正中央
  $visual = New-Object System.Windows.Media.DrawingVisual
  [System.Windows.Media.RenderOptions]::SetBitmapScalingMode($visual, [System.Windows.Media.BitmapScalingMode]::HighQuality)
  $dc = $visual.RenderOpen()
  $scale = $size / $side
  $w = $src.PixelWidth * $scale
  $h = $src.PixelHeight * $scale
  $dc.DrawImage($src, (New-Object System.Windows.Rect((($size - $w) / 2), (($size - $h) / 2), $w, $h)))
  $dc.Close()
  # 轉成 32 位元含透明度的點陣圖（96 DPI），再壓成 PNG
  $bitmap = New-Object System.Windows.Media.Imaging.RenderTargetBitmap($size, $size, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($visual)
  $encoder = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $ms = New-Object IO.MemoryStream
  $encoder.Save($ms)
  $images.Add([pscustomobject]@{ Size = $size; Data = $ms.ToArray() })
}

# 組成 .ico：檔頭 + 每個尺寸一筆目錄 + PNG 資料（Windows Vista 起支援 PNG 壓縮的圖示）
$ico = New-Object IO.MemoryStream
$bw = New-Object IO.BinaryWriter($ico)              # BinaryWriter 一律寫小端序，正是 ico 的格式
# ICONDIR 檔頭（6 bytes）：保留欄位 0、類型 1（=圖示）、圖片數量
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$images.Count)
$offset = 6 + 16 * $images.Count                    # 第一張圖片資料緊接在所有目錄之後
foreach ($img in $images) {
  # ICONDIRENTRY（16 bytes）：寬、高、調色盤色數、保留、色彩平面數、每像素位元數、資料長度、資料位移
  $dim = if ($img.Size -ge 256) { 0 } else { $img.Size }   # 256 在 ico 裡記成 0
  $bw.Write([byte]$dim); $bw.Write([byte]$dim); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$img.Data.Length); $bw.Write([uint32]$offset)
  $offset += $img.Data.Length
}
foreach ($img in $images) { $bw.Write([byte[]]$img.Data) }   # 依目錄的順序接上各張 PNG
$bw.Flush()
[IO.File]::WriteAllBytes($Out, $ico.ToArray())

"已產生 $Out（$($images.Count) 種尺寸：$($Sizes -join ', ')；{0:N0} bytes）" -f $ico.Length
