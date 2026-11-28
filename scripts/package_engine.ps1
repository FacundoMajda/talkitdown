param([string]$OnnxruntimeDll)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

& powershell -ExecutionPolicy Bypass -File "$root\scripts\build_engine_rs.ps1" -OnnxruntimeDll $OnnxruntimeDll
if ($LASTEXITCODE -ne 0) { throw "rust engine build failed" }

$releaseDir = "$root\engine-rs\target\release"
$resourceDir = "$root\apps\desktop\resources\talkitdown-engine"
New-Item -ItemType Directory -Force -Path $resourceDir | Out-Null

Copy-Item "$releaseDir\tid-engine.exe" "$resourceDir\talkitdown-engine.exe" -Force
Copy-Item "$releaseDir\onnxruntime.dll" "$resourceDir\onnxruntime.dll" -Force

Write-Output "packaged rust engine -> $resourceDir"
