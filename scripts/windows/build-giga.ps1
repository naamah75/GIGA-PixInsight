param([string]$Destination = (Join-Path $PSScriptRoot '..\..\GIGA PixInsight.exe'),[switch]$Portable)
$ErrorActionPreference = 'Stop'
$watch = (Resolve-Path (Join-Path $PSScriptRoot '..\..\pjsr\pixinsight-mcp-watcher.js')).Path
$src = Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot 'Giga.cs')
if ($Portable) {
    $src = $src.Replace('@"__WATCHER__"','Path.Combine(AppDomain.CurrentDomain.BaseDirectory, @"runtime\pjsr\pixinsight-mcp-watcher.js")')
} else { $src = $src.Replace('__WATCHER__',$watch) }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString()+'.cs')
try {
    [IO.File]::WriteAllText($tmp,$src,[Text.Encoding]::UTF8)
    $out = [IO.Path]::GetFullPath($Destination)
    $icon = Join-Path $PSScriptRoot 'GIGA.ico'
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/win32icon:$icon" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll "/out:$out" $tmp (Join-Path $PSScriptRoot 'Monitor.cs') (Join-Path $PSScriptRoot 'JobPanel.cs')
    if ($LASTEXITCODE) {throw 'Compilation failed'}
    $test = Start-Process -FilePath $out -WindowStyle Hidden -ArgumentList '--test' -PassThru -Wait
    if ($test.ExitCode -ne 0) {throw "Launcher self-test failed ($($test.ExitCode))"}
    Write-Output "Launcher self-test OK ($out)"
} finally {
    if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp}
}
