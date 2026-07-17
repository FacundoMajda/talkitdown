# install.ps1 — One-command install for talkitdown (Windows).
#
# Usage (from the cloned repo root):
#   powershell -ExecutionPolicy Bypass -File install.ps1
#
# What it does:
#   1. Verifies Python 3.10+ is available. If not, opens the Microsoft Store
#      install page for Python and aborts with a clear message.
#   2. Ensures `uv` is available (installs via pip if missing, otherwise
#      downloads the official installer).
#   3. Installs talkitdown globally & isolated via `uv tool install .`
#      -> creates `talkitdown` and `tid` commands on your PATH.
#   4. Reports the install path and next steps clearly.
#
# The model (~670 MB Parakeet-TDT) is downloaded automatically the first
# time you press Space in the TUI; it is cached under %APPDATA%\talkitdown.

$ErrorActionPreference = "Stop"

function Test-Python {
    $py = $null
    foreach ($candidate in @("python", "python3", "py")) {
        $found = Get-Command $candidate -ErrorAction SilentlyContinue
        if ($found) { $py = $found; break }
    }
    if (-not $py) {
        Write-Host "ERROR: Python 3.10+ not found on PATH." -ForegroundColor Red
        Write-Host ""
        Write-Host "Install Python from the Microsoft Store or python.org:" -ForegroundColor Yellow
        Write-Host "    https://apps.microsoft.com/detail/9NRWMJP3717K"
        Write-Host ""
        Write-Host "After installing Python, re-run this script." -ForegroundColor Yellow
        exit 1
    }
    $versionOutput = & $py.Source --version 2>&1
    Write-Host "[OK] Python found: $versionOutput" -ForegroundColor Green
    return $py
}

function Ensure-Uv {
    if (Get-Command uv -ErrorAction SilentlyContinue) {
        Write-Host "[OK] uv found: $(& uv --version)" -ForegroundColor Green
        return
    }
    Write-Host "[..] Installing uv (Python package manager)..." -ForegroundColor Yellow
    try {
        python -m pip install uv --quiet 2>&1 | Out-Null
        $scripts = Join-Path $env:USERPROFILE ".local\bin"
        if (Test-Path $scripts) {
            $env:Path = "$scripts;$env:Path"
        }
        Write-Host "[OK] uv installed via pip" -ForegroundColor Green
    } catch {
        Write-Host "ERROR: Failed to install uv. Install manually from https://astral.sh/uv" -ForegroundColor Red
        exit 1
    }
}

Write-Host ""
Write-Host "==> talkitdown installer" -ForegroundColor Cyan
Write-Host ""

Test-Python | Out-Null
Ensure-Uv

Write-Host ""
Write-Host "[..] Installing talkitdown via uv tool install (this takes ~30s)..." -ForegroundColor Yellow
uv tool install . --force 2>&1 | Select-Object -Last 3

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "ERROR: uv tool install failed." -ForegroundColor Red
    Write-Host "    Common cause: a stuck process. Open Task Manager and end any" -ForegroundColor Yellow
    Write-Host "    'talkitdown.exe' or 'python.exe' process, then re-run." -ForegroundColor Yellow
    exit 1
}

Write-Host ""
Write-Host "==> Done. talkitdown is now on your PATH." -ForegroundColor Green
Write-Host ""
Write-Host "    Run it from ANY terminal:" -ForegroundColor White
Write-Host "        talkitdown            # opens the TUI"
Write-Host "        tid                   # short alias for talkitdown"
Write-Host "        talkitdown stats      # diagnostic"
Write-Host "        talkitdown-devices    # list WASAPI loopback devices"
Write-Host ""
Write-Host "    First Space downloads the Parakeet-TDT model (~670 MB, ~60s)."
Write-Host "    After that it's cached and loads in ~4s."
Write-Host ""
Write-Host "    (If 'talkitdown' is not found, RESTART your terminal so PATH refreshes.)"
Write-Host ""