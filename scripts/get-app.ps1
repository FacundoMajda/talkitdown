$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = "FacundoMajda/talkitdown"
$setup = Join-Path $env:TEMP "talkitdown-Setup.exe"

if (Test-Path $setup) { Remove-Item $setup -Force }

Write-Host "Downloading talkitdown (141 MB, may take a minute)..."
$webClient = New-Object System.Net.WebClient
$webClient.DownloadFile("https://github.com/$repo/releases/latest/download/talkitdown-Setup.exe", $setup)

$expectedSize = 147914752
$actualSize = (Get-Item $setup).Length
if ($actualSize -lt $expectedSize * 0.9) {
    throw "Download incomplete ($actualSize / $expectedSize bytes). Try again."
}

Write-Host "Installing..."
Start-Process $setup -ArgumentList "--silent" -Wait

Remove-Item $setup -Force -ErrorAction SilentlyContinue
Write-Host "talkitdown installed. Launch it from the Start menu."
