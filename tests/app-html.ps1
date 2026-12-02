# The app as one page (its stylesheet and scripts put inline), so the test page can live outside the app's folder.
function Get-AppHtml {
  $root = Split-Path $PSScriptRoot -Parent
  $h = [IO.File]::ReadAllText("$root\index.html", [Text.Encoding]::UTF8)
  $h = [regex]::Replace($h, '<link rel="stylesheet" href="(css/[^"]+)">', { param($m) "<style>`n" + [IO.File]::ReadAllText("$root\" + $m.Groups[1].Value.Replace('/', '\'), [Text.Encoding]::UTF8) + "</style>" })
  $h = [regex]::Replace($h, '<script src="(js/[^"]+)"></script>', { param($m) "<script>`n" + [IO.File]::ReadAllText("$root\" + $m.Groups[1].Value.Replace('/', '\'), [Text.Encoding]::UTF8) + "</script>" })
  return $h
}