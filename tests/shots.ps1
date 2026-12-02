# Screenshots of the app in headless Edge. Each shot: @{name; w; h; js; dark}. PNGs land in tests\out\shots.
#   .\tests\shots.ps1 -Shots @(@{name='phone'; w=390; h=844; js=''})
param([hashtable[]]$Shots)
$scratch = Join-Path $PSScriptRoot 'out\shots'; New-Item -ItemType Directory -Force $scratch | Out-Null
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
. (Join-Path $PSScriptRoot 'app-html.ps1'); $src = Get-AppHtml
$helpers = "const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)],click=s=>{const e=typeof s==='string'?q(s):s;if(e)e.dispatchEvent(new MouseEvent('click',{bubbles:true}))},F=window.fretboardAtlas;"
foreach ($s in $Shots) {
  $pre = "<script>try{localStorage.clear()}catch(e){}</script><style>*{transition:none!important}</style>"
  $post = "<script>setTimeout(function(){ $helpers $($s.js) }, 300);</script>"
  $html = $src.Replace('<head>', "<head>`n$pre").Replace('</body>', "$post`n</body>")
  $f = Join-Path $scratch "sh-$($s.name).html"
  [IO.File]::WriteAllText($f, $html, (New-Object Text.UTF8Encoding $false))
  $wrap = Join-Path $scratch "shw-$($s.name).html"
  [IO.File]::WriteAllText($wrap, "<!doctype html><body style='margin:0;background:#888'><iframe src='$(([Uri]$f).AbsoluteUri)' style='width:$($s.w)px;height:$($s.h)px;border:0;display:block'></iframe></body>")
  $profile = Join-Path $scratch ("edge-profile-" + [guid]::NewGuid().ToString('N'))
  $png = Join-Path $scratch "sh-$($s.name).png"
  $scheme = if ($s.dark) { '--blink-settings=preferredColorScheme=0' } else { '--blink-settings=preferredColorScheme=1' }
  & $edge --headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$profile" --window-size="$([Math]::Max($s.w, 600)),$($s.h + 20)" --force-device-scale-factor=1 $scheme --autoplay-policy=no-user-gesture-required --virtual-time-budget=5000 --screenshot="$png" ([Uri]$wrap).AbsoluteUri 2>$null | Out-Null
  Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue
  if (Test-Path $png) { "ok  $png" } else { "MISSING $png" }
}
