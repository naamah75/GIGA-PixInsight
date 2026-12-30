$ErrorActionPreference='Stop'
Push-Location (Resolve-Path "$PSScriptRoot/../..")
try {
    $out=Join-Path $PWD 'dist/GIGA/src/scripts/GIGAControlCenter'
    if(Test-Path $out){throw 'Use a fresh staging directory. Archive the previous dist/GIGA first.'}
    & "$PSScriptRoot/build-center.ps1" -Destination $out
    node scripts/windows/stage-giga.mjs $out
    if($LASTEXITCODE){throw 'Worker staging failed'}
    & "$PSScriptRoot/build-giga.ps1" -Destination (Join-Path $out 'GIGA Monitor.exe') -Portable
    Push-Location (Join-Path $out 'runtime')
    try {
        node --input-type=module -e 'import "./agents/osc/control.mjs";import {instrument} from "./agents/osc/trace.mjs";if(!instrument("p.executeOn(v)").includes("gigaExec"))throw Error("Trace dependency missing")'
        if($LASTEXITCODE){throw 'Worker import failed'}
    } finally {Pop-Location}
} finally {Pop-Location}
