@echo off
REM talkitdown.cmd — quick launcher. Opens the TUI in a new Windows Terminal tab.
REM Prefers the installed `talkitdown` entry point; falls back to the venv python.

setlocal
set "TALKITDOWN_DIR=%~dp0"

if exist "%TALKITDOWN_DIR%.venv\Scripts\python.exe" (
    set "PY=%TALKITDOWN_DIR%.venv\Scripts\python.exe"
) else (
    set "PY=python"
)

REM Launch in a new WT tab so the TUI owns its own terminal (interactive keys
REM only work in a real console, not the OpenCode host). `wt` is an app-exec
REM alias — enable it in Windows Settings if missing.
where.exe wt.exe >nul 2>nul
if %ERRORLEVEL%==0 (
    wt.exe new-tab --title "Talkitdown" cmd /k "%PY% -m apps.cli"
) else (
    REM No Windows Terminal — run inline.
    %PY% -m apps.cli
)
endlocal
