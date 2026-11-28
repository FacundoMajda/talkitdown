$ErrorActionPreference = "Stop"
$repo = "FacundoMajda/talkitdown"
$setup = Join-Path $env:TEMP "talkitdown-Setup.exe"

Write-Host "Downloading talkitdown..."
Invoke-WebRequest "https://github.com/$repo/releases/latest/download/talkitdown-Setup.exe" -OutFile $setup

Write-Host "Installing (no admin needed)..."
Start-Process $setup -ArgumentList "--silent" -Wait

Remove-Item $setup -Force -ErrorAction SilentlyContinue
Write-Host "talkitdown installed. Launch it from the Start menu."
