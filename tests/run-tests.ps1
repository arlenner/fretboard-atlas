# Runs tests.js inside the app in headless Edge and prints the results.
#   powershell -File tests\run-tests.ps1
$here = $PSScriptRoot
$out = Join-Path $here 'out'; New-Item -ItemType Directory -Force $out | Out-Null
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
. (Join-Path $here 'app-html.ps1'); $html = Get-AppHtml
$tests = [IO.File]::ReadAllText((Join-Path $here 'tests.js'))
$hook = "<script>window.__errs=[];addEventListener('error',function(e){window.__errs.push(e.message+' @line '+e.lineno)});</script>" + [IO.File]::ReadAllText((Join-Path $here 'audio-hook.html'))
$html = $html.Replace('<head>', "<head>`n$hook")
$html = $html.Replace('</body>', "<script>`n$tests`n</script>`n</body>")
$testFile = Join-Path $out 'test-page.html'
[IO.File]::WriteAllText($testFile, $html, (New-Object Text.UTF8Encoding $false))
$profile = Join-Path $out ("edge-profile-" + [guid]::NewGuid().ToString('N'))
$uri = ([Uri]$testFile).AbsoluteUri
$dom = & $edge --headless=new --disable-gpu --no-first-run --user-data-dir="$profile" --window-size=1280,900 --autoplay-policy=no-user-gesture-required --virtual-time-budget=15000 --dump-dom $uri | Out-String
Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue
$m = [regex]::Match($dom, '(?s)<pre id="test-results">(.*?)</pre>')
if ($m.Success) { [Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { "NO RESULTS FOUND. DOM length: $($dom.Length)"; $dom.Substring(0, [Math]::Min(3000, $dom.Length)) }