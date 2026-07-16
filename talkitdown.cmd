@echo off
REM talkitdown.cmd — quick launcher for Windows users who don't want to pip install.
REM Just put this in your PATH (or use full path) and run: talkitdown

setlocal
set "TALKITDOWN_DIR=%~dp0"

REM Prefer the venv python if it exists, else fall back to system python3.
if exist "%TALKITDOWN_DIR%.venv\Scripts\python.exe" (
    set "PY="%TALKITDOWN_DIR%.venv\Scripts\python.exe""
) else (
    set "PY=python"
)

%PY% "%TALKITDOWN_DIR%app\__main__.py" %*
endlocal
