# talkitdown — Transcripción de audio del sistema en tiempo real

Transcribe el audio del sistema en Windows (YouTube, llamadas, juegos) usando
**WASAPI loopback** + **Parakeet-TDT ONNX INT8** en CPU. Incluye una **TUI
interactiva** (Textual) para capturar, navegar sesiones, tomar notas y mejorar
el texto con un LLM.

> **Windows only** · **CPU only** (ONNX Runtime + `CPUExecutionProvider`)

## Quick Start

```powershell
uv venv --python 3.12
.venv\Scripts\activate
uv pip install -r requirements.txt

# 1. Descargar el modelo (ver sección "Modelo" abajo)
python -m app --list-devices   # ver dispositivos loopback disponibles

# 2. Lanzar la TUI
.\run_tui.ps1                  # o: python -m app
```

También podés usar el launcher `talkitdown.cmd` (lo ponés en el PATH y ejecutás
`talkitdown` desde cualquier lado).

## Modelo

El modelo **no** se commitea al repo (pesa ~670 MB y GitHub limita archivos a
100 MB). Descargalo una vez con `huggingface-cli`:

```powershell
.venv\Scripts\activate
huggingface-cli download nvidia/parakeet-tdt-0.6b-v3 --local-dir models/parakeet-v3
```

El directorio resultante debe quedar así:

```
models/parakeet-v3/
├── config.json
├── vocab.txt
├── encoder-model.int8.onnx
└── decoder_joint-model.int8.onnx
```

Si no querés `huggingface-cli`, cualquier cliente HF sirve (ej. `hf download …`).
El flag `--model-dir` apunta por defecto a `models/parakeet-v3` en la raíz.

## CLI

`python -m app` (o `python -m core` para salida JSONL cruda a stdout):

| Flag                   | Default                        | Description                               |
|------------------------|--------------------------------|-------------------------------------------|
| `--device`             | dispositivo por defecto        | Índice del dispositivo WASAPI loopback    |
| `--list-devices`       | —                              | Lista dispositivos loopback y sale        |
| `--buffer-duration`    | 5.0                            | Largo de la ventana deslizante (seg)      |
| `--overlap-duration`   | 2.0                            | Solapamiento entre ventanas (seg)         |
| `--model-dir`          | `models/parakeet-v3`           | Ruta al directorio del modelo             |

## TUI (Textual)

La TUI es el modo principal de uso. Keybindings:

| Tecla     | Acción                                        |
|-----------|-----------------------------------------------|
| `Space`   | Iniciar / detener captura                     |
| `Ctrl+N`  | Nueva sesión vacía                            |
| `Ctrl+L`  | Listar / abrir sesiones pasadas               |
| `Ctrl+R`  | Reanudar la última sesión                     |
| `Ctrl+S`  | Guardar sesión actual                         |
| `E`       | Mejorar el transcript con LLM                 |
| `N`       | Alternar foco al panel de notas               |
| `?`       | Mostrar keybindings                           |
| `Q`       | Salir (auto-guarda)                           |

Escribiendo `Ctrl+K` abrís la paleta de comandos (fuzzy search).

### Mejora con LLM (enhancer)

El comando *Enhance* limpia muletillas y disfluencias vía cualquier endpoint
compatible con OpenAI, u Ollama nativo. Se configura con variables de entorno:

```powershell
$env:TALKITDOWN_LLM_BASE_URL = "http://localhost:11434/v1"   # Ollama
$env:TALKITDOWN_LLM_MODEL    = "llama3.2"
# o un endpoint OpenAI-compatible:
# $env:TALKITDOWN_LLM_API_KEY = "sk-..."
```

Si el LLM falla, cae al transcript original sin romper la app.

### Persistencia de sesiones

Cada sesión se guarda como Markdown legible en `sessions/` **y** como fila en
`index.db` (SQLite, WAL) que es la fuente de verdad. El DB tiene un índice
FTS5 para búsqueda tipo `/`.

## Output (modo JSONL)

`python -m core` imprime JSONL a stdout. Cada ventana produce dos líneas
(`partial` + `final`), con timestamps relativos al inicio del pipeline:

```json
{"type": "partial", "text": "texto parcial", "start": 0.0, "end": 5.0}
{"type": "final",   "text": "texto confirmado", "start": 0.0, "end": 5.0}
```

Logs y errores van a stderr — stdout solo tiene JSONL válido para pipear.

## Arquitectura

Pipeline de transcripción (`core/`):

```
WASAPI loopback  →  deque(200)  →  BufferMgr (VAD + ring)  →  Queue(2)  →  Parakeet ONNX  →  stdout JSONL
    Thread 1                    Thread 2                                Thread 3
```

| Hilo          | Rol                                | Cola entrada | Cola salida |
|---------------|------------------------------------|--------------|-------------|
| Capture       | WASAPI loopback → mono → 16 kHz    | —            | `deque(200)`|
| Buffer/VAD    | Ventana 5s + energy VAD            | `deque(200)` | `Queue(2)`  |
| Inference     | Parakeet TDT + prefix dedup        | `Queue(2)`   | stdout JSONL|

Capa de aplicación (`app/`): TUI Textual que orquesta el pipeline, maneja
sesiones (SQLite + Markdown), notas, paleta de comandos y el enhancer LLM.

## Estructura del proyecto

```
talkitdown/
├── core/                     # Pipeline de transcripción (3 hilos)
│   ├── __main__.py           # CLI entrypoint (argparse, JSONL a stdout)
│   ├── core.py               # Orquestación de hilos
│   ├── audio_capture.py      # WASAPI loopback (pyaudiowpatch)
│   ├── audio_buffer.py       # Sliding buffer, energy VAD, prefix dedup
│   └── transcriber.py        # Carga + inferencia Parakeet ONNX INT8
├── app/                      # TUI Textual + capa de aplicación
│   ├── __main__.py           # CLI que lanza la TUI
│   ├── tui.py                # App principal (Textual)
│   ├── session.py            # Estado de sesión
│   ├── pipeline_runner.py    # Puente TUI ↔ core
│   ├── db.py                 # Índice SQLite (WAL + FTS5)
│   ├── enhancer.py           # Mejora con LLM (OpenAI-compatible / Ollama)
│   ├── command_provider.py   # Paleta de comandos
│   ├── widgets/              # Widgets de la UI (paneles, header, etc.)
│   └── web/design.md         # Notas de diseño
├── models/parakeet-v3/       # Modelo ONNX INT8 (se descarga, ver arriba)
├── sessions/                 # .md de sesiones + index.db (SQLite)
├── tests/                    # Verificación / checks
├── run_tui.ps1               # Launcher TUI (PowerShell)
├── talkitdown.cmd            # Launcher portable para el PATH
├── test_tui.py               # Smoke test de la TUI
├── requirements.txt
├── pyproject.toml
└── README.md
```

## Notas

- **Windows only** — `pyaudiowpatch` (WASAPI loopback).
- **CPU only** — ONNX Runtime + `CPUExecutionProvider`, ~27× real-time.
- Los modelos ONNX están en `.gitignore` (binarios grandes); `sessions/`,
  `.venv/`, `__pycache__/` y `.atl/` también se ignoran.
