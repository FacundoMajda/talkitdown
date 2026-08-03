# Compiles the Python engine into a standalone onedir build so the Electron
# installer never requires the end user to have Python installed.
#
# Output goes straight to apps/desktop/resources/talkitdown-engine -- forge
# .config.ts's packagerConfig.extraResource ships that folder as-is inside
# the packaged app's resources/ directory.
#
# --copy-metadata onnx-asr:
#   onnx_asr/__init__.py reads its own version via importlib.metadata at
#   import time. PyInstaller doesn't bundle a package's .dist-info by
#   default, so the frozen exe raised PackageNotFoundError on startup
#   without this -- found by actually running the compiled exe, not by
#   inspecting the build log (the build itself succeeds either way).
# --collect-data onnx_asr:
#   onnx_asr ships its preprocessor weights (fbanks.npz, resampler .onnx
#   files) as package data, not Python source. Without this the frozen exe
#   started, created a session, then failed model load with a bare
#   FileNotFoundError for fbanks.npz -- again only caught by exercising the
#   real stdin/stdout protocol against the compiled binary.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

& "$root\.venv\Scripts\python.exe" -m PyInstaller `
    --noconfirm --clean --onedir --console --name talkitdown-engine `
    --copy-metadata onnx-asr `
    --collect-data onnx_asr `
    --distpath apps/desktop/resources `
    --workpath .pyi-build `
    engine/main.py

if ($LASTEXITCODE -ne 0) {
    Write-Error "PyInstaller build failed (exit $LASTEXITCODE)"
    exit $LASTEXITCODE
}

Write-Host "Engine packaged: apps/desktop/resources/talkitdown-engine/talkitdown-engine.exe"
