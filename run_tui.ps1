$ErrorActionPreference = "Stop"
try {
    Write-Host "Starting Talkitdown TUI..." -ForegroundColor Cyan
    & "$PSScriptRoot\.venv\Scripts\python.exe" -m app 2>&1
} catch {
    Write-Host "ERROR: $_" -ForegroundColor Red
    Write-Host "Press Enter to exit..."
    [Console]::ReadLine() | Out-Null
}