param([string]$OnnxruntimeDll)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:USERPROFILE\AppData\Local\msys64\mingw64\bin;$env:Path"
cargo build --release --manifest-path "$repo\engine-rs\Cargo.toml" -p tid-engine
if ($LASTEXITCODE -ne 0) { throw "cargo build failed" }
$exe = "$repo\engine-rs\target\release\tid-engine.exe"
if (-not (Test-Path $exe)) { throw "tid-engine.exe not found at $exe" }
$dllSource = if ($OnnxruntimeDll -and (Test-Path $OnnxruntimeDll)) {
    $OnnxruntimeDll
} else {
    Get-ChildItem "$repo\.venv\Lib\site-packages\onnxruntime\capi\onnxruntime.dll" -ErrorAction SilentlyContinue | Select-Object -First 1
}
if ($dllSource) {
    Copy-Item $dllSource "$repo\engine-rs\target\release\onnxruntime.dll" -Force
    Write-Output "copied onnxruntime.dll next to the engine binary"
} else {
    Write-Warning "no onnxruntime.dll source found; the engine will need ORT_DYLIB_PATH at runtime"
}
Write-Output "engine binary ready: $exe"
