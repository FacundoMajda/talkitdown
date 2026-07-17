# talkitdown

> Transcripción de audio del sistema en tiempo real para Windows.

Captura cualquier audio que salga por tus parlantes (USB, Bluetooth, onboard — el que esté sonando) vía **WASAPI loopback**, lo transcribe con **Parakeet-TDT ONNX INT8** en CPU y lo muestra en una **TUI interactiva** (Textual) con sesiones persistentes y mejora opcional vía LLM.

![Python](https://img.shields.io/badge/python-3.12-blue?logo=python)
![Platform](https://img.shields.io/badge/platform-Windows-lightgrey?logo=windows)
![Runtime](https://img.shields.io/badge/runtime-CPU%20only-orange)
![Model](https://img.shields.io/badge/model-Parakeet--TDT%200.6B%20INT8-green)

---

## Instalación (plug & play)

### Usuarios — un solo comando

Clonás, entrás y ejecutás el instalador desde **cualquier terminal** (PowerShell, CMD, Git Bash):

```powershell
git clone <url-del-repo> talkitdown
cd talkitdown
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

El script `scripts\install.ps1` hace todo automáticamente:

1. **Verifica Python 3.10+** — si no lo tenés, te abre la página de Microsoft Store para instalarlo.
2. **Instala `uv`** si no está presente (lo baja con `pip install uv`).
3. **Ejecuta `uv tool install . --force`** — compila e instala `talkitdown` como tool global aislada.
4. Te quedan disponibles en `~/.local/bin/` (agregado al PATH):

   | Comando | Qué hace |
   |---------|----------|
   | `talkitdown` | La TUI |
   | `tid` | Alias corto |
   | `talkitdown-devices` | Lista dispositivos WASAPI loopback |
   | `tid-devices` | Alias corto |

5. **El modelo se descarga solo** la primera vez que apretás Space (~670 MB, ~60s). Después carga en ~4s.

> Si al escribir `talkitdown` no lo encuentra, **reiniciá la terminal** para que refresque el PATH.

### Desarrollo — modo editable

Si vas a modificar código, usás un venv local:

```powershell
git clone <url-del-repo> talkitdown
cd talkitdown
uv venv --python 3.12
.venv\Scripts\activate
uv pip install -e .
```

Para correr la TUI en desarrollo:

```powershell
scripts\run_tui.ps1
```

Ese script busca el `.venv` local y ejecuta `python -m app`. Los cambios se reflejan al instante (modo editable `-e`).

Para volver a actualizar la instalación global después de cambios:

```powershell
uv tool install . --force
```

O simplemente corré `scripts\install.ps1` de nuevo.

---

## Uso rápido

```powershell
talkitdown          # abrir la TUI
tid                 # alias corto, hace lo mismo
talkitdown-devices  # listar dispositivos WASAPI loopback
tid-devices         # alias corto
```

La primera vez tarda **~60 segundos** descargando el modelo Parakeet (~670 MB). Después arranca en **~4 segundos**.

Dentro de la TUI:

| Tecla | Acción |
|-------|--------|
| **Space** | Iniciar / detener grabación |
| **Ctrl+S** | Guardar sesión a disco |
| **Ctrl+O** | Abrir carpeta de sesiones en Explorer |
| **Ctrl+Shift+C** | Copiar transcript al portapapeles |
| **Ctrl+L** | Buscar sesiones anteriores |
| **Ctrl+R** | Reanudar última sesión |
| **Ctrl+N** | Nueva sesión vacía |
| **E** | Mejorar transcript con LLM (requiere API key) |
| **?** | Ayuda completa de atajos |
| **Q** | Salir (auto-guarda) |

### Comandos extra

```powershell
talkitdown doctor          # Verificar que todo esté sano
talkitdown stats           # Estadísticas de sesiones
talkitdown --device 14     # Forzar dispositivo específico
talkitdown-devices         # Listar loopbacks disponibles
```

---

## Qué hace `talkitdown doctor`

Cinco chequeos rápidos para diagnosticar problemas:

1. **Python** — versión 3.12+
2. **onnxruntime** — DLLs nativas disponibles
3. **VC++ Redistributable** — necesario para onnxruntime en Windows
4. **WASAPI loopback** — al menos un device de captura disponible
5. **Modelo** — descargado o pendiente de descarga

```powershell
talkitdown doctor
# [OK]   Python 3.12.5
# [OK]   onnxruntime 1.27.0
# [OK]   VC++ Redist 14.40
# [OK]   WASAPI loopback: parlante (Realtek), auriculares (Bluetooth)
# [OK]   Modelo Parakeet v3 — presente (670 MB)
```

---

## Cómo funciona

### Pipeline

```
WASAPI loopback (auto-detect) → deque(200) → BufferMgr (VAD + ring) → Queue(2) → Parakeet ONNX → stdout JSONL
   Thread 1                       Thread 2                              Thread 3
```

| Hilo       | Rol                                          | Cola entrada | Cola salida   |
|------------|----------------------------------------------|--------------|---------------|
| Capture    | WASAPI loopback → mono → 16 kHz              | —            | `deque(200)`  |
| Buffer/VAD | Ventana 5s + energy VAD (threshold 0.0005)  | `deque(200)` | `Queue(2)`    |
| Inference  | Parakeet TDT + prefix dedup                  | `Queue(2)`   | stdout JSONL  |

La capa `app/` es una TUI Textual que orquesta el pipeline, maneja sesiones, notas, paleta de comandos y el enhancer LLM.

### Qué es automático y qué es manual

| Qué | Cómo |
|------|------|
| **Detección de parlantes** | Auto — al apretar Space, mide RMS de cada loopback durante ~0.5s y elige el que tiene audio (USB > Bluetooth > onboard). Sin diálogos. |
| **Descarga del modelo** | Auto — la primera vez tarda ~60s (670 MB). Después carga del caché en ~4s. Se baja del repo `istupakov/parakeet-tdt-0.6b-v3-onnx` en HuggingFace. |
| **Persistencia de sesiones** | Auto — cada 3s flushea las líneas nuevas a SQLite. Ctrl+S escribe el MD export. Cerrar sin guardar NO pierde el transcript. |
| **Búsqueda full-text** | Auto — FTS5 sobre el transcript, búsqueda tipo `/` desde `Ctrl+L`. |
| **Indicador de dispositivo** | Auto — el header muestra el nombre real del parlante/auricular activo. |
| **WPM en vivo** | Auto — se muestra en el header cuando hay actividad. |
| **Dispositivo explícito** | Manual — `talkitdown --device N` si querés forzar uno. |
| **Mejora con LLM** | Manual — `E` con API key de OpenAI/Groq/Ollama. Opcional. |

### Convenciones de la UI

En lugar de emojis, la interfaz usa marcadores textuales `[TXT]` para mantener un tono profesional:

| Marcador | Significado |
|----------|-------------|
| `[MIC]` / `[MUTE]` | El loopback está recibiendo audio o está en silencio |
| `[NOTE]` | Panel de notas en el header |
| `[STOP]` | Botón de detener grabación |
| `[START]` | Botón de iniciar grabación |
| `[X]` | Estado de error |
| `[○]` | Estado de carga / pulso de grabación |
| `[COPY]` | Notificación de copia al portapapeles |
| `[FOLDER]` | Notificación de apertura de carpeta |

---

## Dónde guarda los datos

Todo bajo `%APPDATA%\talkitdown\` (estable por usuario, no importa desde dónde instalaste):

```
%APPDATA%\talkitdown\
├── config.yaml                  # Configuración
├── models\parakeet-v3\          # Parakeet-TDT ONNX INT8 (~670 MB)
│   ├── config.json
│   ├── vocab.txt
│   ├── encoder-model.int8.onnx
│   ├── decoder_joint-model.int8.onnx
│   └── nemo128.onnx
└── sessions\                    # Sesiones guardadas
    ├── 2026-07-16_22-04.md      # Markdown legible con metadatos
    └── index.db                 # SQLite con WAL + FTS5 (fuente de verdad)
```

Borrar `%APPDATA%\talkitdown\models\parakeet-v3` fuerza re-descarga en la próxima corrida.

### Formato de sesión

Cada sesión se exporta como Markdown con metadatos completos:

```markdown
---
date: 2026-07-16 22:04
duration: 0:12:35
words: 1847
app_version: 0.1.0
device: parlante (Realtek Audio)
model: parakeet-tdt-0.6b-v3-int8
wpm: 87
lines: 94
---

## Transcript

[22:04:13] Hola a todos, estamos grabando la reunión de hoy
[22:04:42] Vamos a repasar los puntos de la sprint review

## Notes
(reducidas del panel de notas)
```

---

## Mejora con LLM (opcional)

El comando `Enhance` (`E`) limpia muletillas y disfluencias del transcript. Soporta Ollama nativo y endpoints OpenAI-compatibles. Se configura con variables de entorno — sin configuración, usa Ollama local con `llama3.2`.

| Variable | Default | Qué hace |
|----------|---------|----------|
| `TALKITDOWN_LLM_PROVIDER` | `ollama` | Proveedor: `ollama`, `openai`, `groq`, `together`, `openrouter`, `deepseek`, `anyscale`, `minimax`, `openai_compat` |
| `TALKITDOWN_LLM_MODEL` | `llama3.2` (o depende del provider) | Modelo |
| `TALKITDOWN_LLM_BASE_URL` | — | URL custom del endpoint (para `openai_compat`) |
| `TALKITDOWN_LLM_API_KEY` | `$OPENAI_API_KEY` | API key (no necesaria para Ollama) |
| `TALKITDOWN_LLM_TIMEOUT` | `15.0` | Timeout en segundos |

```powershell
# Ollama local (default — no requiere nada)
$env:TALKITDOWN_LLM_PROVIDER = "ollama"
$env:TALKITDOWN_LLM_MODEL = "llama3.2"

# OpenAI — usa TALKITDOWN_LLM_API_KEY o falla a $env:OPENAI_API_KEY
$env:TALKITDOWN_LLM_PROVIDER = "openai"
$env:TALKITDOWN_LLM_API_KEY = "sk-..."
$env:TALKITDOWN_LLM_MODEL = "gpt-4o-mini"

# Groq (rápido y gratis)
$env:TALKITDOWN_LLM_PROVIDER = "groq"
$env:TALKITDOWN_LLM_API_KEY = "gsk_..."
$env:TALKITDOWN_LLM_MODEL = "llama-3.3-70b-versatile"

# Endpoint custom (cualquier API compatible con chat/completions)
$env:TALKITDOWN_LLM_PROVIDER = "openai_compat"
$env:TALKITDOWN_LLM_BASE_URL = "http://localhost:1234/v1"
$env:TALKITDOWN_LLM_API_KEY = "not-needed"
$env:TALKITDOWN_LLM_MODEL = "local-model"
```

Si el LLM falla (timeout, error, response vacío), la app cae al transcript original sin interrumpir la captura ni perder datos.

---

## Troubleshooting

**"Model load failed: File 'encoder-model.int8.onnx' not found"**
→ Corré `talkitdown doctor` para confirmar. Borrá `%APPDATA%\talkitdown\models\parakeet-v3\` y volvé a ejecutar `talkitdown`. La descarga se reintenta automáticamente.

**"Dice grabando pero no transcribe"**
→ Verificá con `talkitdown-devices` que tu parlante aparece. Si tenés varios loopbacks, `talkitdown` auto-detecta — pero si el volumen del sistema está muy bajo, el VAD filtra como silencio. Subí el volumen del sistema o usá `talkitdown --device N`.

**"TUI explota con traceback al primer error"**
→ Asegurate de tener la última versión: `uv tool install . --force`.

**"No module named 'onnx_asr'" después de instalar**
→ El binario global usa su propio venv. Reinstalá con `uv tool install . --force`.

**El header muestra mute pero hay audio**
→ El VAD tiene threshold 0.0005. Si tu parlante está muy bajo, no llega. Subí el volumen o usá otro device con `--device`.

---

## Limitaciones

- **Windows only** — depende de `pyaudiowpatch` para WASAPI loopback.
- **CPU only** — ONNX Runtime con `CPUExecutionProvider`, ~27× real-time.
- **~4 GB de RAM** mientras el modelo está cargado.

---

## Desarrollo

Para modificar el código:

```powershell
uv venv --python 3.12
.venv\Scripts\activate
uv pip install -e .
# En Windows con PowerShell de usuarix normal (no Admin):
scripts\run_tui.ps1
```

Los cambios se reflejan al instante (modo editable). Para volver a la instalación global:

```powershell
uv tool install . --force
```

---

## Estructura del proyecto

```
talkitdown/
├── core/                       # Pipeline de transcripción (3 hilos)
│   ├── audio_capture.py        # WASAPI loopback + auto-detect
│   ├── audio_buffer.py         # Sliding buffer + energy VAD + prefix dedup
│   ├── transcriber.py          # Carga + inferencia Parakeet ONNX INT8
│   ├── locations.py            # Rutas portables (%APPDATA%/talkitdown)
│   └── core.py                 # Orquestación de hilos
├── app/                        # TUI Textual + capa de aplicación
│   ├── __main__.py             # Entrypoint CLI (talkitdown + doctor + stats)
│   ├── tui.py                  # App principal (Textual)
│   ├── session.py              # Estado de sesión + MD export
│   ├── pipeline_runner.py      # Puente TUI ↔ core
│   ├── db.py                   # Índice SQLite (WAL + FTS5)
│   ├── enhancer.py             # Mejora LLM (OpenAI-compatible / Ollama)
│   └── widgets/                # Widgets de la UI
│       ├── capture_button.py   # Botón [START]/[STOP] con pulso
│       ├── dashboard_header.py # Header con estado, device, WPM, [MIC]
│       ├── transcript_panel.py # Panel de transcript
│       ├── notes_panel.py      # Panel de notas
│       ├── empty_state.py      # Pantalla de bienvenida
│       ├── help_screen.py      # Overlay de atajos
│       └── action_footer.py    # Footer con bindings
├── scripts/
│   └── run_tui.ps1             # Lanzador rápido para desarrollo
├── install.ps1                 # One-command install (uv tool install)
├── pyproject.toml              # Entry points: talkitdown, talkitdown-devices
└── requirements.txt
```
