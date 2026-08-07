# talkitdown

> Real-time offline speech-to-text for Windows. System audio → local transcription → Textual TUI.

Capture any audio playing through your speakers (USB, Bluetooth, onboard) via **WASAPI Loopback** and transcribe it locally with **NVIDIA Parakeet-TDT ONNX INT8** — entirely on CPU, no GPU required, no data leaves your machine.

![Python](https://img.shields.io/badge/python-3.12+-blue?logo=python&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows-blue?logo=windows&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
![Offline](https://img.shields.io/badge/inference-offline-brightgreen)
![CPU](https://img.shields.io/badge/runtime-CPU%20only-orange)
![Model](https://img.shields.io/badge/model-Parakeet--TDT%200.6B%20INT8-success)
![Status](https://img.shields.io/badge/status-beta-yellow)
![PRs](https://img.shields.io/badge/PRs-welcome-brightgreen)

---

## Why talkitdown?

| Feature | talkitdown |
|---------|-----------|
| ✓ **100% offline transcription** | Runs locally, no internet needed after model download |
| ✓ **CPU only — no GPU required** | Runs on any Windows laptop or desktop with ONNX Runtime |
| ✓ **Real-time streaming** | Partial updates while speaking, final text in ~5s |
| ✓ **WASAPI Loopback capture** | Captures ANY system audio — meetings, videos, calls |
| ✓ **Auto device detection** | Scans loopback devices, picks the active speaker |
| ✓ **Persistent session history** | SQLite + Markdown export, FTS5 full-text search |
| ✓ **Optional LLM enhancement** | Clean filler words via Ollama or OpenAI-compatible APIs |
| ✓ **Markdown export** | Readable session files with YAML frontmatter |
| ✓ **One-command install** | `powershell -File scripts\install.ps1` and you're done |

## Comparison

| Tool | Offline | CPU-only | Real-time | Windows | System Audio | Sessions |
|------|---------|----------|-----------|---------|-------------|----------|
| **talkitdown** | ✅ | ✅ | ✅ | ✅ | ✅ (WASAPI) | ✅ SQLite + MD |
| Whisper Desktop | ❌ (cloud) | ❌ | ⚠️ | ✅ | ❌ | ❌ |
| Whisper.cpp | ✅ | ✅ | ⚠️ (batched) | ✅ | ❌ | ❌ |
| Windows Live Captions | ✅ | ✅ | ✅ | ✅ | ❌ (mic) | ❌ |
| Otter.ai | ❌ (cloud) | ❌ | ⚠️ | ✅ | ❌ | ✅ |
| Deepgram | ❌ (cloud) | ❌ | ✅ | ✅ | ❌ | ❌ |

---

## Quick Start

```powershell
# One-command install (PowerShell 5.1+)
git clone https://github.com/FacundoMajda/talkitdown.git
cd talkitdown
powershell -ExecutionPolicy Bypass -File scripts\install.ps1

# Launch the TUI
talkitdown
```

Press **Space** to start transcribing. The model downloads automatically on first run (~670 MB, ~60s). After that it loads in ~4s.

### Requirements

- **Windows** 10/11 (64-bit)
- **Python** 3.10+
- **Visual C++ Redistributable** (auto-detected by `talkitdown doctor`)
- **~4 GB RAM** while the model is loaded
- **~1 GB disk** for the model + sessions

### CLI Commands

| Command | Description |
|---------|-------------|
| `talkitdown` | Launch the TUI |
| `tid` | Short alias |
| `talkitdown-devices` | List all WASAPI loopback devices |
| `tid-devices` | Short alias |
| `talkitdown doctor` | Run diagnostic checks (Python, VC++, WASAPI, model) |
| `talkitdown stats` | Show session statistics |
| `talkitdown --device N` | Force a specific loopback device by index |

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Start / Stop transcription |
| `Ctrl+S` | Save session to disk |
| `Ctrl+O` | Open sessions folder in Explorer |
| `Ctrl+Shift+C` | Copy transcript to clipboard |
| `Ctrl+L` | Browse and search past sessions |
| `Ctrl+R` | Resume last session |
| `Ctrl+N` | Start a new empty session |
| `Ctrl+F` | Search within transcript |
| `E` | Enhance transcript with LLM |
| `N` | Focus notes panel |
| `F2` | Rename session |
| `?` | Show full help |
| `Q` | Quit (auto-saves) |

## How It Works

### Pipeline Architecture

```
WASAPI Loopback → deque(200) → BufferMgr (VAD + ring) → Queue(2) → Parakeet ONNX → stdout JSONL
   Thread 1          Thread 2                                Thread 3
```

Three dedicated threads process audio:

1. **Capture Thread** (`audio_capture.py`) — Reads raw audio from WASAPI loopback at 16 kHz mono int16. Auto-detects the active speaker by measuring RMS across all loopback devices. Pushes to a bounded deque of 200 chunks (~5s).

2. **Buffer/VAD Thread** (`audio_buffer.py`) — Accumulates a 5-second sliding window, applies energy-based Voice Activity Detection (threshold 0.0005). Drops silent windows, deduplicates overlapping prefixes using longest-common-suffix matching. Pushes to a bounded Queue(2).

3. **Inference Thread** (`transcriber.py`) — Runs NVIDIA Parakeet-TDT 0.6B in INT8 quantization via ONNX Runtime on CPU. Returns partial results during decoding and final text on completion. Deduplicates prefix overlap against recent output.

The TUI (`apps/tui/tui.py`) subscribes to the engine's event bus (in-process) and dispatches records across an `asyncio.Queue`, updating the Textual widgets in real time.

### Voice Activity Detection

Energy-based VAD with configurable threshold (default: 0.0005). Computes RMS of each 5s window against the noise floor estimated during the first 500ms of silence. Windows below threshold are dropped as silence.

### Auto-Device Detection

On startup, talkitdown samples 500ms from every WASAPI loopback device, computes RMS, and selects the loudest one. Priority: USB > Bluetooth > onboard (ties broken by RMS). Manual override via `talkitdown --device N`.

### Session Persistence

- Every **3 seconds**, incremental transcript flushes to SQLite (WAL mode + FTS5 for full-text search).
- **Ctrl+S** or quit triggers a full Markdown export with YAML frontmatter (duration, word count, WPM, device, model).
- Sessions live under `%APPDATA%/talkitdown/sessions/` — never in the install directory.
- SQLite `index.db` is the source of truth; Markdown files are human-readable exports.

## Data Storage

```
%APPDATA%/talkitdown/
├── config.yaml                    # User configuration
├── models/parakeet-v3/            # Model cache (~670 MB)
│   ├── config.json
│   ├── vocab.txt
│   ├── encoder-model.int8.onnx
│   ├── decoder_joint-model.int8.onnx
│   └── nemo128.onnx
└── sessions/                      # Session files
    ├── 2026-07-16_22-04.md        # Markdown with YAML frontmatter
    └── index.db                   # SQLite (WAL + FTS5, source of truth)
```

Delete `%APPDATA%/talkitdown/models/parakeet-v3` to force re-download on next launch.

### Session Format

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
(editable notes from the notes panel)

## Enhanced Transcript
(optional LLM-cleaned version)
```

## LLM Enhancement (Optional)

Press **E** to clean filler words and disfluencies from the current transcript. Supports Ollama natively and any OpenAI-compatible endpoint.

| Env Variable | Default | Description |
|-------------|---------|-------------|
| `TALKITDOWN_LLM_PROVIDER` | `ollama` | Provider: `ollama`, `openai`, `groq`, `together`, `openrouter`, `deepseek`, `anyscale`, `minimax`, `openai_compat` |
| `TALKITDOWN_LLM_MODEL` | `llama3.2` | Model name |
| `TALKITDOWN_LLM_BASE_URL` | — | Custom endpoint URL (for `openai_compat`) |
| `TALKITDOWN_LLM_API_KEY` | `$OPENAI_API_KEY` | API key (not needed for Ollama) |
| `TALKITDOWN_LLM_TIMEOUT` | `15.0` | Request timeout in seconds |

```powershell
# Local Ollama (default — no config needed)
$env:TALKITDOWN_LLM_PROVIDER = "ollama"
$env:TALKITDOWN_LLM_MODEL = "llama3.2"

# OpenAI — falls back to $env:OPENAI_API_KEY if TALKITDOWN_LLM_API_KEY is unset
$env:TALKITDOWN_LLM_PROVIDER = "openai"
$env:TALKITDOWN_LLM_API_KEY = "sk-..."
$env:TALKITDOWN_LLM_MODEL = "gpt-4o-mini"

# Groq (fast, free tier available)
$env:TALKITDOWN_LLM_PROVIDER = "groq"
$env:TALKITDOWN_LLM_API_KEY = "gsk_..."
$env:TALKITDOWN_LLM_MODEL = "llama-3.3-70b-versatile"

# Custom endpoint (any OpenAI-compatible API)
$env:TALKITDOWN_LLM_PROVIDER = "openai_compat"
$env:TALKITDOWN_LLM_BASE_URL = "http://localhost:1234/v1"
$env:TALKITDOWN_LLM_API_KEY = "not-needed"
$env:TALKITDOWN_LLM_MODEL = "local-model"
```

On failure (timeout, connection error, empty response) the app falls back to the original transcript without interrupting capture.

## Obsidian Export (Optional)

Under Settings → **Advanced** in the desktop client, you can point talkitdown at a folder inside an Obsidian vault. Every time a session is exported, the exact same Markdown file talkitdown already writes locally gets copied there too — no new format, no plugin, no vault API involved.

| Setting | Default | Description |
|---------|---------|-------------|
| Export sessions to Obsidian | off | Master toggle |
| Vault folder | — | Root of your Obsidian vault (pick via the native folder browser) |
| Output folder | `Inbox/talkitdown` | Subfolder under the vault, created automatically if missing |

This is a one-way, best-effort copy: SQLite stays the source of truth, and a failed export (vault moved, permission error) never touches the locally-saved session — it just shows a non-blocking warning.

**What this does *not* guarantee:** dropping a file into a vault folder isn't the same as Obsidian *displaying* it instantly. Obsidian watches its vault folder for external changes and normally picks up a single new file without a restart on a local Windows drive, but this isn't airtight — Obsidian's own forum has reports of the Files pane missing external changes on Windows in some cases, and network-drive/synced vaults are documented as less reliable (community plugins like [Vault File Refresh](https://community.obsidian.md/plugins/vault-file-refresh) exist specifically because of this). If a session doesn't show up, check the configured output folder directly in Explorer — the file is there regardless of what Obsidian's UI has caught up to.

## Architecture

talkitdown is split into a UI-agnostic **engine** and thin **client** apps over a stable public API + event bus (`shared/protocol/README.md`). See [docs/architecture.md](docs/architecture.md) for the full threading model.

```
talkitdown/
├── engine/                        # UI-agnostic core — no Textual/Electron imports
│   ├── main.py, __main__.py       # Standalone entrypoint (`python -m engine`): stdin commands, stdout events
│   ├── locations.py               # Portable paths (%APPDATA%/talkitdown)
│   ├── api/engine_api.py          # EngineAPI — the one public class every client talks to
│   ├── events/                    # bus.py (pub/sub) + event_types.py
│   ├── audio/                     # capture.py (WASAPI loopback), buffer.py (VAD + sliding window)
│   ├── transcription/             # pipeline.py (3-thread orchestration) + providers/parakeet.py
│   ├── storage/                   # sqlite.py (WAL+FTS5 index), markdown_export.py
│   ├── summaries/enhancer.py      # LLM enhancement (Ollama / OpenAI-compat)
│   ├── settings/config.py         # env vars + settings.json
│   └── dictation/shortcuts.py     # global hotkey (text-injection itself is not built yet)
├── apps/
│   ├── tui/                       # Textual TUI — a client of engine.api, not the product itself
│   │   ├── tui.py, overlay.py, command_provider.py
│   │   └── widgets/
│   ├── cli/__main__.py            # talkitdown / tid / doctor / stats / talkitdown-devices
│   └── desktop/                   # Electron + React desktop client (Dictate, Transcribe, sessions, settings)
│       ├── src/main/              # window/tray/overlay, engine.ts (spawns the engine child process)
│       ├── src/renderer/          # React UI
│       ├── resources/             # scripts/package_engine.ps1's compiled engine output (gitignored)
│       └── forge.config.ts        # Electron Forge + Squirrel.Windows packaging
├── shared/protocol/README.md      # Command/event contract engine + clients both follow
├── scripts/                       # install.ps1, run_tui.ps1, talkitdown.cmd, package_engine.ps1, generate_icon.py
├── build/                         # icon.ico / icon.png (committed — see scripts/generate_icon.py)
├── docs/                          # architecture.md, screenshot.svg
└── pyproject.toml                 # Entry points: talkitdown, tid, talkitdown-devices
```

## Limitations

- **Windows only** — requires `pyaudiowpatch` for WASAPI Loopback. No macOS/Linux support.
- **CPU only** — ONNX Runtime with `CPUExecutionProvider`. Real-time factor ~27×.
- **~4 GB RAM** while model is loaded (Parakeet-TDT 0.6B INT8).
- **English ASR model** — the Parakeet-TDT model is trained for English. Other languages will not produce meaningful results.

## Troubleshooting

**"Model load failed: File 'encoder-model.int8.onnx' not found"**
→ Run `talkitdown doctor`. Delete `%APPDATA%/talkitdown/models/parakeet-v3/` and relaunch. The download retries automatically.

**"Says recording but nothing appears in the transcript"**
→ Check available devices with `talkitdown-devices`. If system volume is too low, the VAD filters it as silence. Raise volume or use `talkitdown --device N`.

**"No module named 'onnx_asr'" after install**
→ The global tool uses its own venv. Reinstall with `uv tool install . --force`.

**TUI crashes with a traceback**
→ Ensure you have the latest version: `uv tool install . --force`.

**Header shows [MUTE] but audio is playing**
→ VAD threshold is 0.0005. If your speaker volume is very low, it won't trigger. Raise volume or switch devices with `--device`.

---

## Development

One official way to develop, from the repo root:

```powershell
uv venv --python 3.12
.venv\Scripts\activate
uv pip install -e .
npm --prefix apps/desktop install

npm run dev            # Electron -- also spawns the real Python engine as its child process
```

`npm run dev` is all you need for the primary (Electron) client -- it starts the desktop app, which spawns `python -m engine` itself. Don't also run `npm run dev:engine` alongside it; that would start a second, competing engine process (duplicate WASAPI capture, duplicate global-hotkey registration).

| Command | What it does |
|---|---|
| `npm run dev` | Electron desktop client (spawns the engine itself) -- the primary way to develop |
| `npm run dev:tui` | Textual TUI client instead (secondary client; own in-process engine, no separate process) |
| `npm run dev:engine` | Engine standalone, no client attached -- for testing the stdio protocol directly |
| `npm test` | Full test suite: `pytest` (engine) + TypeScript typecheck (desktop) |
| `npm run check` | Typecheck + lint (desktop) |
| `npm run package:engine` | Compile `engine/` into a standalone exe with PyInstaller (`scripts/package_engine.ps1`) |
| `npm run build` | Package the desktop client into a Windows installer (`electron-forge make`) |
| `npm run ci` | Everything `ci` needs: `test` + `check` |

Changes to the engine take effect immediately (editable install). To update the globally-installed `talkitdown` CLI:

```powershell
uv tool install . --force
```

### Building the Windows installer

The desktop client ships as a single `talkitdown-x.y.z Setup.exe` (Electron Forge + Squirrel.Windows) with the Python engine compiled in via PyInstaller, so the end user never installs Python, Node, or any dependency themselves.

```powershell
# 1. Compile the engine (onedir build -- see scripts/package_engine.ps1)
npm run package:engine

# 2. Build the installer (bundles the compiled engine as an extraResource)
npm run build
```

The installer lands in `apps/desktop/out/make/squirrel.windows/x64/` as `talkitdown-x.y.z Setup.exe`, alongside `RELEASES` and a `.nupkg` (Squirrel's update feed format -- see `update-electron-app` wiring in `src/main/updater.ts`).

**Why Electron Forge + Squirrel, not Electron Builder + NSIS:** the repo already had Forge wired with `MakerSquirrel` and a working GitHub-Releases-based auto-updater (`update-electron-app`) before this packaging pass started. Squirrel.Windows already satisfies every installer requirement (desktop shortcut, Start Menu entry, clean uninstall, in-place updates) via its own `Update.exe --createShortcut` mechanism (see `node_modules/electron-squirrel-startup`). Switching to Electron Builder + NSIS would mean rewriting the already-working updater against `electron-updater` instead, for no capability Forge/Squirrel doesn't already have — so Forge stays, per KISS.

**What `scripts/package_engine.ps1` actually does:** runs PyInstaller in `--onedir` mode (not `--onefile` -- a single-exe build re-extracts to a temp dir on every launch, and this engine's model files, audio DLLs, and ONNX runtime binaries make that both slow and fragile) with two flags that only surfaced by *running* the compiled exe, not from the build log:

- `--copy-metadata onnx-asr` -- `onnx_asr` reads its own version via `importlib.metadata` at import time; PyInstaller doesn't bundle `.dist-info` by default, so the frozen exe raised `PackageNotFoundError` on its very first command without this.
- `--collect-data onnx_asr` -- `onnx_asr` ships its preprocessor weights (`fbanks.npz`, resampler `.onnx` files) as package data, not Python source; without this the exe started fine but failed model load with `FileNotFoundError` the moment a real transcription was attempted.

`tests/test_packaged_engine_smoke.py` is the regression test for both: it spawns the actual compiled exe and talks the real stdin/stdout protocol to it (skipped automatically if the exe hasn't been built yet).

**Data vs. code:** user data (`talkitdown.db`, `settings.json`, sessions, logs, the downloaded model) all live under `%APPDATA%/talkitdown/` (`engine/locations.py`), never inside the install directory -- an app update replaces the installed code without touching any of it.

**Known limitations, not silently glossed over:**
- **Unsigned binary.** `talkitdown Setup.exe` isn't code-signed, so Windows SmartScreen will show "Windows protected your PC" on first run. Acceptable for a private/testers beta; a code-signing certificate is a real prerequisite before any public distribution -- this repo does not fabricate one.
- **First-run model download isn't cancellable.** The engine's stdin command loop dispatches one command at a time on its main thread (see `engine/main.py`'s `_warm_up_transcription_imports` docstring for why that's deliberate); a first-run ~670MB model download blocks that loop for its full duration. The UI now shows a "Preparing your local speech engine" banner instead of looking frozen (`ModelDownloading`/`ModelDownloaded` events), but a Stop click during that window queues instead of cancelling. Fixing this needs the dispatch loop to run commands concurrently, which is a larger, separate change from this packaging pass.
- **No byte-level download progress.** The banner above is indeterminate, not a percentage bar -- wiring one needs vendoring into `huggingface_hub.snapshot_download`'s internals, out of scope for what this needed to fix (an unexplained frozen UI).

### Release Checklist

```powershell
# Tag and push
git tag v0.4.0
git push origin v0.4.0

# Build and publish to PyPI
uv build
uv publish
```

---

## Español

> Transcripción de audio del sistema en tiempo real para Windows.

**talkitdown** captura cualquier audio que salga por tus parlantes (USB, Bluetooth, onboard) vía **WASAPI Loopback**, lo transcribe con **Parakeet-TDT ONNX INT8** en CPU y lo muestra en una **TUI interactiva** (Textual). Todo local, sin GPU, sin enviar datos a la nube.

### Instalación

```powershell
git clone https://github.com/FacundoMajda/talkitdown.git
cd talkitdown
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

El script verifica Python, instala `uv`, y ejecuta `uv tool install . --force`. El modelo se descarga solo la primera vez que apretás Space (~670 MB, ~60s).

### Comandos

| Comando | Qué hace |
|---------|----------|
| `talkitdown` | Abre la TUI |
| `tid` | Alias corto |
| `talkitdown-devices` | Lista dispositivos WASAPI loopback |
| `talkitdown doctor` | Diagnóstico (Python, VC++, WASAPI, modelo) |
| `talkitdown stats` | Estadísticas de sesiones |
| `talkitdown --device N` | Forzar un dispositivo específico |

### Cómo funciona

Tres hilos dedicados:

1. **Capture** — Lee audio del loopback WASAPI a 16 kHz mono. Detecta automáticamente el parlante activo midiendo RMS.
2. **Buffer/VAD** — Ventana deslizante de 5s con detección de actividad de voz (threshold 0.0005). Deduplica prefijos solapados.
3. **Inference** — Parakeet-TDT 0.6B INT8 vía ONNX Runtime en CPU. Devuelve resultados parciales durante la decodificación.

La TUI actualiza en vivo, guarda sesiones cada 3s a SQLite y exporta a Markdown con `Ctrl+S`.

### LLM Enhancement (opcional)

Presioná `E` para limpiar muletillas con Ollama local o cualquier API compatible con OpenAI. Configuración vía variables de entorno (ver sección en inglés arriba).

### Dónde guarda los datos

```
%APPDATA%/talkitdown/
├── config.yaml
├── models/parakeet-v3/          # Cache del modelo (~670 MB)
└── sessions/
    ├── 2026-07-16_22-04.md      # Export Markdown
    └── index.db                 # SQLite con búsqueda FTS5
```

### Limitaciones

- **Solo Windows** — requiere WASAPI Loopback.
- **Solo CPU** — ~27× tiempo real, ~4 GB RAM.
- **Modelo en inglés** — el ASR es Parakeet-TDT entrenado para inglés.

---

## License

MIT

## Contributing

PRs welcome! The project is in early beta. Architecture docs in `docs/` cover the threading model and data flow. Open an issue or discussion for major changes first.

**Keywords:** speech-to-text, offline transcription, real-time speech recognition, ASR, automatic speech recognition, Windows transcription, WASAPI loopback, system audio capture, NVIDIA Parakeet, ONNX, CPU inference, desktop transcription, live captions, meeting transcription, voice transcription, audio transcription, speech recognition, local transcription, Ollama.
