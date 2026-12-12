#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Draws the PNG icons of DriftKing from the SVG logo (scripts/logo.js writes them) with Playwright's headless shell: the PWA icons (192, 512, maskable 512),
    the apple-touch-icon (180), the favicon (32), docs/logo/driftking-mark-512.png, the hero picture (wwwroot/img/hero.png, 1200 x 630)
    and the Windows icon of the app (src/DriftKing.App/driftking.ico: 16, 24 and 32 px from the favicon, 48 to 256 px from the mark, PNG in ICO).
.EXAMPLE
    node scripts/logo.js; ./scripts/icons.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$logo = Join-Path $root 'src/DriftKing.Module/wwwroot/img/logo'
$img = Join-Path $root 'src/DriftKing.Module/wwwroot/img'
# Playwright's own headless shell, never Edge or Chrome: each of their starts with a fresh profile counts as a
# failed Windows sign-in (ten lock the account). Install it once with: npx playwright-core install chromium-headless-shell
$browsers = if ($env:PLAYWRIGHT_BROWSERS_PATH -and $env:PLAYWRIGHT_BROWSERS_PATH -ne '0') { $env:PLAYWRIGHT_BROWSERS_PATH } else { Join-Path $env:LOCALAPPDATA 'ms-playwright' }
$shell = Get-ChildItem $browsers -Directory -Filter 'chromium_headless_shell-*' -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Name -split '-')[1] } -Descending |
    ForEach-Object { Join-Path $_.FullName 'chrome-headless-shell-win64\chrome-headless-shell.exe' } | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $shell) { throw "No Playwright headless shell under $browsers (npx playwright-core install chromium-headless-shell)." }

$work = Join-Path ([IO.Path]::GetTempPath()) "driftking-icons-$([guid]::NewGuid().ToString('n'))"
New-Item -ItemType Directory -Force $work | Out-Null

function Draw([string]$svg, [int]$width, [string]$target, [int]$height = $width) {
    # an html page that shows the svg at exactly the size of the window, without a margin
    $html = Join-Path $work "icon-$width-$height.html"
    $source = Get-Content -Raw -Encoding utf8 (Join-Path $logo $svg)
    Set-Content -Encoding utf8 $html "<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}svg{display:block;width:${width}px;height:${height}px}</style></head><body>$source</body></html>"
    if (Test-Path $target) { Remove-Item -Force $target }
    # a profile of its own per picture; The headless shell sometimes stays alive after the screenshot, so it is stopped once the file is there
    $profile = Join-Path $work "shell-$width-$height"
    $arguments = "--headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --default-background-color=00000000 " +
        "`"--user-data-dir=$profile`" --window-size=$width,$height `"--screenshot=$target`" `"file:///$($html -replace '\\','/')`""
    $process = Start-Process -FilePath $shell -ArgumentList $arguments -WindowStyle Hidden -PassThru
    $deadline = (Get-Date).AddSeconds(30)
    while (-not (Test-Path $target) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
    if (-not $process.WaitForExit(5000)) {
        Get-CimInstance Win32_Process -Filter "Name='chrome-headless-shell.exe'" | Where-Object { $_.CommandLine -like "*$profile*" } |
            ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch { } }
    }
    if (-not (Test-Path $target)) { throw "The headless shell did not draw $target" }
    Write-Host "drew $target"
}

# an .ico with PNG images (Windows Vista and later): the header, one directory entry per image, then the PNG files
function Write-Ico([string[]]$pngs, [int[]]$sizes, [string]$target) {
    $images = @($pngs | ForEach-Object { , [IO.File]::ReadAllBytes($_) })
    $stream = [IO.File]::Create($target)
    $writer = New-Object IO.BinaryWriter($stream)
    try {
        $writer.Write([uint16]0)              # reserved
        $writer.Write([uint16]1)              # type: icon
        $writer.Write([uint16]$images.Count)
        $offset = 6 + 16 * $images.Count
        for ($i = 0; $i -lt $images.Count; $i++) {
            $size = $sizes[$i]
            $byte = if ($size -ge 256) { 0 } else { $size } # 0 means 256
            $writer.Write([byte]$byte)            # width
            $writer.Write([byte]$byte)            # height
            $writer.Write([byte]0)                # colours in the palette (none)
            $writer.Write([byte]0)                # reserved
            $writer.Write([uint16]1)              # colour planes
            $writer.Write([uint16]32)             # bits per pixel
            $writer.Write([uint32]$images[$i].Length)
            $writer.Write([uint32]$offset)
            $offset += $images[$i].Length
        }
        foreach ($image in $images) { $writer.Write($image) }
    }
    finally {
        $writer.Dispose()
    }
    Write-Host "wrote $target"
}

try {
    Draw 'driftking-mark.svg' 192 (Join-Path $img 'icon-192.png')
    Draw 'driftking-mark.svg' 512 (Join-Path $img 'icon-512.png')
    Draw 'driftking-maskable.svg' 512 (Join-Path $img 'icon-maskable-512.png')
    Draw 'driftking-maskable.svg' 180 (Join-Path $img 'apple-touch-icon.png')
    Draw 'driftking-favicon.svg' 32 (Join-Path $img 'favicon-32.png')
    Draw 'driftking-hero.svg' 1200 (Join-Path $img 'hero.png') 630
    Copy-Item (Join-Path $img 'hero.png') (Join-Path $img 'cover.png') -Force
    New-Item -ItemType Directory -Force (Join-Path $root 'docs/logo') | Out-Null
    Copy-Item (Join-Path $img 'icon-512.png') (Join-Path $root 'docs/logo/driftking-mark-512.png') -Force

    # the Windows icon: the small sizes from the favicon (thicker lines), the large ones from the mark
    $sizes = @(16, 24, 32, 48, 64, 128, 256)
    $pngs = foreach ($size in $sizes) {
        $svg = if ($size -le 32) { 'driftking-favicon.svg' } else { 'driftking-mark.svg' }
        $png = Join-Path $work "ico-$size.png"
        Draw $svg $size $png | Out-Null
        $png
    }
    $app = Join-Path $root 'src/DriftKing.App'
    New-Item -ItemType Directory -Force $app | Out-Null
    Write-Ico $pngs $sizes (Join-Path $app 'driftking.ico')
}
finally {
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
