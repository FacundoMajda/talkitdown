$exe = (Resolve-Path "engine-rs\target\release\tid-engine.exe").Path
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.UseShellExecute = $false
$proc = [System.Diagnostics.Process]::Start($psi)

$stdoutLines = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()
$stderrLines = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()

$stdoutTask = [System.Threading.Tasks.Task]::Run([Func[string]] {
    while (-not $proc.StandardOutput.EndOfStream) {
        $line = $proc.StandardOutput.ReadLine()
        if ($line) { $stdoutLines.Enqueue($line) }
    }
    "stdout-done"
})

$stderrTask = [System.Threading.Tasks.Task]::Run([Func[string]] {
    while (-not $proc.StandardError.EndOfStream) {
        $line = $proc.StandardError.ReadLine()
        if ($line) { $stderrLines.Enqueue($line) }
    }
    "stderr-done"
})

$proc.StandardInput.WriteLine('{"cmd":"start_transcription","args":{"loopback":true,"mic":false},"id":1}')

# Play audio through speakers for 15 seconds
Add-Type -AssemblyName System.Speech
$speech = New-Object System.Speech.Synthesis.SpeechSynthesizer
$speech.SelectVoice("Microsoft Zira Desktop")
$speech.SetOutputToDefaultAudioDevice()
$speech.SpeakAsync("Hello, this is a test of the talkitdown transcription engine. The weather is sunny and warm today. Please transcribe this message correctly.")

Start-Sleep -Seconds 18

$proc.StandardInput.WriteLine('{"cmd":"stop_transcription","id":2}')
Start-Sleep -Seconds 8
$proc.StandardInput.Close()
Start-Sleep -Seconds 3
if (-not $proc.HasExited) { $proc.Kill() }

Write-Output "=== STDOUT ($($stdoutLines.Count) lines) ==="
foreach ($line in $stdoutLines) {
    Write-Output $line.Substring(0, [Math]::Min(200, $line.Length))
}
Write-Output "=== STDERR ($($stderrLines.Count) lines) ==="
$debugLines = @()
foreach ($line in $stderrLines) {
    if ($line -match "DEBUG_PIPELINE") { $debugLines += $line }
}
Write-Output "DEBUG_PIPELINE lines: $($debugLines.Count)"
foreach ($line in $debugLines | Select-Object -First 15) {
    Write-Output $line.Substring(0, [Math]::Min(140, $line.Length))
}
