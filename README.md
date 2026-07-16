# talkitdown

> Transcripción de audio del sistema en tiempo real para Windows.

Captura cualquier audio que salga por los parlantes (YouTube, llamadas, juegos) vía **WASAPI loopback**, lo transcribe con **Parakeet-TDT ONNX INT8** en CPU y lo muestra en una **TUI interactiva** (Textual) con sesiones persistentes y mejora opcional vía LLM.

![Python](https://img.shields.io/badge/python-3.12-blue?logo=python)
![Platform](https://img.shields.io/badge/platform-Windows-lightgrey?logo=windows)
![Runtime](https://img.shields.io/badge/runtime-CPU%20only-orange)
![Model](https://img.shields.io/badge/model-Parakeet--TDT%200.6B%20INT8-green)

---

## Requisitos previos

- Windows 10/11
- Python 3.12
- [`uv`](https://github.com/astral-sh/uv) (recomendado) o `pip`
- Dispositivo de audio con loopback WASAPI habilitado

---

## Instalación

```powershell
uv venv --python 3.12
.venv\Scripts\activate
uv pip install -r requirements.txt
```

### Descargar el modelo

El modelo (~670 MB) no se incluye en el repo. Descargalo una vez:

```powershell
.venv\Scripts\activate
huggingface-cli download nvidia/parakeet-tdt-0.6b-v3 --local-dir models/parakeet-v3
```

Estructura esperada después de la descarga:

```
models/parakeet-v3/
├── config.json
├── vocab.txt
├── encoder-model.int8.onnx
└── decoder_joint-model.int8.onnx
```

---

## Uso

### TUI (modo principal)

```powershell
.\run_tui.ps1        # o: python -m app
```

También podés agregar `talkitdown.cmd` al PATH y ejecutar `talkitdown` desde cualquier directorio.

**Keybindings:**

| Tecla    | Acción                          |
|----------|---------------------------------|
| `Space`  | Iniciar / detener captura       |
| `Ctrl+N` | Nueva sesión vacía              |
| `Ctrl+L` | Listar / abrir sesiones pasadas |
| `Ctrl+R` | Reanudar la última sesión       |
| `Ctrl+S` | Guardar sesión actual           |
| `E`      | Mejorar transcript con LLM      |
| `N`      | Alternar foco al panel de notas |
| `?`      | Mostrar keybindings             |
| `Q`      | Salir (auto-guarda)             |

`Ctrl+K` abre la paleta de comandos con fuzzy search.

### CLI / JSONL

```powershell
python -m app --list-devices          # listar dispositivos loopback
python -m core --device 2             # salida JSONL cruda a stdout
```

| Flag                | Default              | Descripción                           |
|---------------------|----------------------|---------------------------------------|
| `--device`          | dispositivo default  | Índice del dispositivo WASAPI loopback |
| `--list-devices`    | —                    | Lista dispositivos y sale             |
| `--buffer-duration` | `5.0`                | Ventana deslizante (seg)              |
| `--overlap-duration`| `2.0`                | Solapamiento entre ventanas (seg)     |
| `--model-dir`       | `models/parakeet-v3` | Ruta al directorio del modelo         |

Cada ventana produce dos líneas a stdout:

```json
{"type": "partial", "text": "texto parcial",    "start": 0.0, "end": 5.0}
{"type": "final",   "text": "texto confirmado", "start": 0.0, "end": 5.0}
```

Logs y errores van a stderr — stdout es JSONL válido para pipear.

---

## Mejora con LLM

El comando `Enhance` (`E`) limpia muletillas y disfluencias. Soporta cualquier endpoint OpenAI-compatible u Ollama nativo. Configurar con variables de entorno:

```powershell
# Ollama local
$env:TALKITDOWN_LLM_BASE_URL = "http://localhost:11434/v1"
$env:TALKITDOWN_LLM_MODEL    = "llama3.2"

# OpenAI-compatible
$env:TALKITDOWN_LLM_BASE_URL = "https://api.openai.com/v1"
$env:TALKITDOWN_LLM_API_KEY  = "sk-..."
$env:TALKITDOWN_LLM_MODEL    = "gpt-4o-mini"
```

Si el LLM falla, la app cae al transcript original sin interrumpir la captura.

---

## Persistencia de sesiones

Cada sesión se guarda en dos formatos:
- `sessions/*.md` — Markdown legible por humanos
- `sessions/index.db` — SQLite con WAL + FTS5 (fuente de verdad, soporta búsqueda tipo `/`)

---

## Arquitectura

```
WASAPI loopback → deque(200) → BufferMgr (VAD + ring) → Queue(2) → Parakeet ONNX → stdout JSONL
   Thread 1                      Thread 2                             Thread 3
```

| Hilo       | Rol                             | Cola entrada | Cola salida   |
|------------|---------------------------------|--------------|---------------|
| Capture    | WASAPI loopback → mono → 16 kHz | —            | `deque(200)`  |
| Buffer/VAD | Ventana 5s + energy VAD         | `deque(200)` | `Queue(2)`    |
| Inference  | Parakeet TDT + prefix dedup     | `Queue(2)`   | stdout JSONL  |

La capa `app/` es una TUI Textual que orquesta el pipeline, maneja sesiones, notas, paleta de comandos y el enhancer LLM.

---

## Estructura del proyecto

```
talkitdown/
├── core/                     # Pipeline de transcripción (3 hilos)
│   ├── __main__.py           # CLI entrypoint (JSONL a stdout)
│   ├── core.py               # Orquestación de hilos
│   ├── audio_capture.py      # WASAPI loopback (pyaudiowpatch)
│   ├── audio_buffer.py       # Sliding buffer, energy VAD, prefix dedup
│   └── transcriber.py        # Carga + inferencia Parakeet ONNX INT8
├── app/                      # TUI Textual + capa de aplicación
│   ├── __main__.py           # Entrypoint TUI
│   ├── tui.py                # App principal (Textual)
│   ├── session.py            # Estado de sesión
│   ├── pipeline_runner.py    # Puente TUI ↔ core
│   ├── db.py                 # Índice SQLite (WAL + FTS5)
│   ├── enhancer.py           # Mejora LLM (OpenAI-compatible / Ollama)
│   ├── command_provider.py   # Paleta de comandos
│   └── widgets/              # Widgets de la UI
├── models/parakeet-v3/       # Modelo ONNX INT8 (no commiteado, ver arriba)
├── sessions/                 # .md de sesiones + index.db
├── tests/
├── run_tui.ps1
├── talkitdown.cmd
├── requirements.txt
└── pyproject.toml
```

---

## Limitaciones

- **Windows only** — depende de `pyaudiowpatch` para WASAPI loopback
- **CPU only** — ONNX Runtime con `CPUExecutionProvider`, ~27× real-time
- Los binarios ONNX y las sesiones están en `.gitignore`
