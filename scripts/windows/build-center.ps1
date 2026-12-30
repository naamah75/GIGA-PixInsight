param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$src = Join-Path $root 'pjsr\GIGA'
$dest = [IO.Directory]::CreateDirectory($Destination).FullName
$utf8 = [Text.UTF8Encoding]::new($false)
foreach($name in 'Inventory.jsh','Intake.jsh','Explorer.jsh','Preferences.jsh'){
    [IO.File]::WriteAllLines((Join-Path $dest $name),[IO.File]::ReadAllLines((Join-Path $src $name)),$utf8)
}
$probe = Join-Path $root 'agents\osc\vendor\probes.mjs'
& node --input-type=module -e 'import {pathToFileURL} from "node:url";import fs from "node:fs";const p=await import(pathToFileURL(process.argv[1]));const code=p.gaiaPjsr(0,0).replace("s.centerRA = 0; s.centerDec = 0;","s.centerRA = ra; s.centerDec = dec;");fs.writeFileSync(process.argv[2],("function gigaGaia(ra,dec){return "+code+";}\n").replaceAll("\n","\r\n"))' $probe (Join-Path $dest 'GigaGaia.jsh')
if($LASTEXITCODE){throw 'Gaia probe build failed'}
$script = [IO.File]::ReadAllLines((Join-Path $src 'GIGAControlCenter.js'))
[IO.File]::WriteAllLines((Join-Path $dest 'GIGAControlCenter.js'),$script,$utf8)
$project = $root.Replace('\','/')
$monitor = [IO.Path]::Combine([IO.Directory]::GetParent($dest).FullName,'GIGA Monitor.exe').Replace('\','/')
if(!(Test-Path -LiteralPath $monitor)){$monitor=$monitor.Replace('GIGA Monitor.exe','GIGA PixInsight.exe')}
[IO.File]::WriteAllLines((Join-Path $dest 'GigaInstall.jsh'),[string[]]@(('const GIGA_PROJECT = "' + $project + '";'),('const GIGA_MONITOR = "' + $monitor + '";')),$utf8)
Copy-Item -LiteralPath (Join-Path $src 'GIGA.png') -Destination (Join-Path $dest 'GIGA.png') -Force
Copy-Item -LiteralPath (Join-Path $src 'GIGA.svg') -Destination (Join-Path $dest 'GIGA.svg') -Force
Copy-Item -Path (Join-Path $root 'agents\osc\vendor\LICENSE-*.txt') -Destination $dest -Force
Write-Output $dest
