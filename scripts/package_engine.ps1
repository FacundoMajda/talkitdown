param([string]$OnnxruntimeDll)

$root = Split-Path -Parent $PSScriptRoot
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:USERPROFILE\AppData\Local\msys64\mingw64\bin;$env:Path"

cargo build --release --manifest-path "$root\engine-rs\Cargo.toml" -p tid-engine
if ($LASTEXITCODE -ne 0) { throw "cargo build failed (exit $LASTEXITCODE)" }

$exe = "$root\engine-rs\target\release\tid-engine.exe"
if (-not (Test-Path $exe)) { throw "tid-engine.exe not found at $exe" }

$dllSource = if ($OnnxruntimeDll -and (Test-Path $OnnxruntimeDll)) {
    $OnnxruntimeDll
} else {
    Get-ChildItem "$root\.venv\Lib\site-packages\onnxruntime\capi\onnxruntime.dll" -ErrorAction SilentlyContinue | Select-Object -First 1
}

if ($dllSource) {
    Copy-Item $dllSource "$root\engine-rs\target\release\onnxruntime.dll" -Force
    Write-Output "copied onnxruntime.dll next to the engine binary"
} else {
    Write-Warning "no onnxruntime.dll source found; the engine will need ORT_DYLIB_PATH at runtime"
}

$resourceDir = "$root\apps\desktop\resources\talkitdown-engine"
New-Item -ItemType Directory -Force -Path $resourceDir | Out-Null
Copy-Item $exe "$resourceDir\talkitdown-engine.exe" -Force
Copy-Item "$root\engine-rs\target\release\onnxruntime.dll" "$resourceDir\onnxruntime.dll" -Force

Write-Output "packaged rust engine -> $resourceDir"
