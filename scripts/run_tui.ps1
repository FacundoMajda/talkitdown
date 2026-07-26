$ErrorActionPreference = "Stop"
try {
    Write-Host "Starting Talkitdown TUI..." -ForegroundColor Cyan
    $projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
    & "$projectRoot\.venv\Scripts\python.exe" -m apps.cli 2>&1
} catch {
    Write-Host "ERROR: $_" -ForegroundColor Red
    Write-Host "Press Enter to exit..."
    [Console]::ReadLine() | Out-Null
}
