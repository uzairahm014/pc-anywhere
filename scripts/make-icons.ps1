# Renders the PC ANYWHERE app icons with GDI+ so iOS gets real PNG artwork.
param([string]$OutDir = "pcanywhere/web/public")
Add-Type -AssemblyName System.Drawing

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Draw-Icon([int]$size, [string]$file, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  $pad = 0
  $radius = $size * 0.226
  if ($maskable) {
    $pad = 0
    $radius = 0
  }

  $bgPath = New-RoundedPath 0 0 $size $size $radius
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(255, 92, 176, 255), [System.Drawing.Color]::FromArgb(255, 255, 92, 138), 45)
  $blend = New-Object System.Drawing.Drawing2D.ColorBlend
  $blend.Colors = @(
    [System.Drawing.Color]::FromArgb(255, 92, 176, 255),
    [System.Drawing.Color]::FromArgb(255, 123, 92, 255),
    [System.Drawing.Color]::FromArgb(255, 255, 92, 138)
  )
  $blend.Positions = @(0.0, 0.55, 1.0)
  $brush.InterpolationColors = $blend
  $g.FillPath($brush, $bgPath)

  $s = 1.0
  $ox = 0.0
  if ($maskable) { $s = 0.74; $ox = $size * 0.13 }

  # screen
  $sw = 0.625 * $size * $s
  $sh = 0.40 * $size * $s
  $sx = ($size - $sw) / 2
  $sy = $size * 0.275 + ($size * 0.13 * ($s - 0.74) / 0.26) * 0
  $screenPath = New-RoundedPath $sx $sy $sw $sh ($size * 0.082 * $s)
  $screenBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle([int]$sx, [int]$sy, [int]$sw, [int]$sh)),
    [System.Drawing.Color]::FromArgb(246, 8, 19, 31),
    [System.Drawing.Color]::FromArgb(214, 8, 19, 31),
    90)
  $g.FillPath($screenBrush, $screenPath)
  $edge = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(70, 255, 255, 255), [float]([Math]::Max(1.5, $size * 0.004)))
  $g.DrawPath($edge, $screenPath)

  # prompt lines
  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(232, 201, 236, 255), [float]($size * 0.05 * $s))
  $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $x1 = $sx + $sw * 0.14
  $y1 = $sy + $sh * 0.32
  $g.DrawLine($linePen, [float]$x1, [float]$y1, [float]($x1 + $sw * 0.42), [float]$y1)
  $dimPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(205, 143, 212, 255), [float]($size * 0.05 * $s))
  $dimPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $dimPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($dimPen, [float]$x1, [float]($y1 + $sh * 0.27), [float]($x1 + $sw * 0.26), [float]($y1 + $sh * 0.27))

  # portal ring
  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 232, 246, 255), [float]($size * 0.036 * $s))
  $ringSize = $sw * 0.26
  $g.DrawEllipse($ringPen, [float]($sx + $sw * 0.64), [float]($sy + $sh * 0.22), [float]$ringSize, [float]$ringSize)

  # base
  $standPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(235, 255, 255, 255), [float]($size * 0.032 * $s))
  $standPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $standPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $cy = $sy + $sh + $size * 0.055 * $s
  $g.DrawLine($standPen, [float]($size / 2 - $sw * 0.13), [float]$cy, [float]($size / 2 + $sw * 0.13), [float]$cy)

  $g.Dispose()
  $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output "wrote $file"
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Draw-Icon 512 (Join-Path $OutDir "icon-512.png") $false
Draw-Icon 192 (Join-Path $OutDir "icon-192.png") $false
Draw-Icon 180 (Join-Path $OutDir "apple-touch-icon.png") $false
Draw-Icon 512 (Join-Path $OutDir "icon-512-maskable.png") $true
