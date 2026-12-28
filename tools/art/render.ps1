# Renders art.html into the app's icons and art, using Microsoft Edge.
#   pwsh tools/art/render.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$icons = Resolve-Path "$PSScriptRoot/../../icons"
$page = ([Uri](Resolve-Path "$PSScriptRoot/art.html").Path).AbsoluteUri
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" |
  Where-Object { Test-Path $_ } | Select-Object -First 1
$temp = Join-Path ([IO.Path]::GetTempPath()) "back-track-art-$PID"
New-Item -ItemType Directory -Force $temp | Out-Null

function Edge([string[]]$options, [string]$out) {
  $common = '--headless=new', '--disable-gpu', "--user-data-dir=`"$temp\profile`"", '--hide-scrollbars', '--virtual-time-budget=8000'
  Start-Process -Wait -FilePath $edge -ArgumentList ($common + $options) -RedirectStandardOutput $out
}
function Shoot([string]$hash, [string]$size, [int]$scale, [string]$png) {
  Edge "--force-device-scale-factor=$scale", "--window-size=$size", "--screenshot=`"$png`"", "$page#$hash" "$temp\log.txt"
}

# Icons: drawn at double size, then scaled down
Shoot 'icon' '512,512' 2 "$temp\icon.png"
$big = [Drawing.Image]::FromFile("$temp\icon.png")
foreach ($icon in @{ 'icon-512' = 512; 'icon-192' = 192; 'apple-touch-icon' = 180 }.GetEnumerator()) {
  $small = New-Object Drawing.Bitmap $icon.Value, $icon.Value, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($small)
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode = 'HighQuality'
  # Repeat the edge pixels so the border doesn't pick up black when scaling
  $wrap = New-Object Drawing.Imaging.ImageAttributes
  $wrap.SetWrapMode('TileFlipXY')
  $g.DrawImage($big, (New-Object Drawing.Rectangle 0, 0, $icon.Value, $icon.Value), 0, 0, $big.Width, $big.Height, 'Pixel', $wrap)
  $small.Save("$icons\$($icon.Key).png", [Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $small.Dispose()
}
$big.Dispose()

# Art inside the app: drawn at triple size, then saved as WebP to keep the download small
foreach ($art in @{ start = '900,262'; win = '900,262'; disc = '112,112'; night = '560,176' }.GetEnumerator()) {
  Shoot $art.Key $art.Value 3 "$temp\art.png"
  $data = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$temp\art.png"))
  Set-Content "$temp\webp.html" @"
<body><script>
const img = new Image();
img.onload = () => {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  document.body.textContent = c.toDataURL('image/webp', 0.88);
};
img.src = 'data:image/png;base64,$data';
</script></body>
"@
  Edge '--dump-dom', ([Uri]"$temp\webp.html").AbsoluteUri "$temp\webp.txt"
  $webp = [regex]::Match((Get-Content -Raw "$temp\webp.txt"), 'data:image/webp;base64,([A-Za-z0-9+/=]+)').Groups[1].Value
  if (-not $webp) { throw "Edge did not return the WebP image for $($art.Key)" }
  [IO.File]::WriteAllBytes("$icons\$($art.Key).webp", [Convert]::FromBase64String($webp))
}

Remove-Item -Recurse -Force $temp -ErrorAction SilentlyContinue
Get-ChildItem $icons | Select-Object Name, Length
