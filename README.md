# talkitdown — Real-time system audio transcription

Transcribe todo el audio del sistema en Windows (YouTube, llamadas, juegos) usando
**WASAPI loopback** + **Parakeet-TDT ONNX INT8** en CPU. Output JSONL a stdout.

## Quick Start

```powershell
uv venv --python 3.12
.venv\Scripts\activate
uv pip install -r requirements.txt

python -m core --list-devices   # ver dispositivos loopback
python -m core > transcript.jsonl   # transcribir y pipear
```

## CLI

| Flag                   | Default    | Description                               |
|------------------------|------------|-------------------------------------------|
| `--device`             | auto       | WASAPI loopback device index              |
| `--list-devices`       | —          | List available devices and exit           |
| `--buffer-duration`    | 5.0        | Sliding window length (seconds)           |
| `--overlap-duration`   | 2.0        | Overlap between windows (seconds)         |
| `--model-dir`          | local      | Path to local model directory             |

## Output

JSONL a stdout. Cada ventana produce dos líneas (`partial` + `final`), timestamps
relativos al inicio del pipeline:

```json
{"type": "partial", "text": "texto parcial", "start": 0.0, "end": 5.0}
{"type": "final",   "text": "texto confirmado", "start": 0.0, "end": 5.0}
```

Logs y errores van a stderr — stdout solo tiene JSONL válido para pipear.

## Arquitectura

```
WASAPI loopback  →  deque(200)  →  BufferMgr (VAD + ring)  →  Queue(2)  →  Parakeet ONNX  →  stdout JSONL
    Thread 1                    Thread 2                                Thread 3
```

| Hilo | Rol | Cola entrada | Cola salida |
|------|-----|-------------|-------------|
| Capture | WASAPI loopback → mono → 16 kHz | — | `deque(200)` |
| Buffer/VAD | Sliding window 5s + energy VAD | `deque(200)` | `Queue(2)` |
| Inference | Parakeet TDT + prefix dedup | `Queue(2)` | stdout JSONL |

## Proyecto

```
talkitdown/
├── core/              # Módulo principal — pipeline de transcripción
│   ├── __main__.py    # CLI entrypoint (argparse, signal handler)
│   ├── __init__.py
│   ├── core.py        # Orquestación 3 hilos
│   ├── audio_capture.py   # WASAPI loopback
│   ├── audio_buffer.py    # Sliding buffer, energy VAD, prefix dedup
│   └── transcriber.py     # Parakeet ONNX INT8 loader + inference
├── app/               # (vacío) lugar para futura UI/TUI
├── models/parakeet-v3/    # Modelo ONNX INT8 (~670 MB)
├── requirements.txt
└── README.md
```

## Notas

- **Windows only** — `pyaudiowpatch` (WASAPI loopback).
- **CPU only** — ONNX Runtime + CPUExecutionProvider. ~27× real-time.
- Prototipo KISS — sin GUI, sin diarización, sin guardar archivos.
