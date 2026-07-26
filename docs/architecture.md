# Architecture

talkitdown is split into a UI-agnostic **engine** (`engine/`) and thin **client** apps (`apps/`) that talk to it over a stable public API + event bus. The engine never imports Textual, Electron, or anything UI-specific — `python -m engine` runs it standalone with no GUI. See `shared/protocol/README.md` for the exact command/event contract.

```mermaid
flowchart TB
    subgraph OS["Windows OS"]
        WASAPI["WASAPI Loopback\n(system audio)"]
        HOTKEY["Global hotkey\n(Ctrl+Shift+Space)"]
    end

    subgraph Engine["engine/ — UI-agnostic core"]
        Capture["audio/capture.py\nThread 1: Capture\nmono 16kHz → deque(200)"]
        Buffer["audio/buffer.py\nThread 2: Buffer/VAD\n5s sliding window\nenergy VAD (threshold 0.0005)\nprefix dedup"]
        Inference["transcription/pipeline.py\nThread 3: Inference\nParakeet-TDT ONNX INT8 (CPU)"]
        Bus["events/bus.py\nin-process pub/sub"]
        API["api/engine_api.py\nEngineAPI — the one public class\nevery client talks to"]
        Storage["storage/\nsqlite.py (WAL+FTS5) +\nmarkdown_export.py"]
        Summaries["summaries/enhancer.py\nLLM enhancement\nOpenAI-compat / Ollama"]
        Settings["settings/config.py\nsettings.json + env vars"]
        Dictation["dictation/shortcuts.py\nglobal hotkey listener"]
        Main["main.py / __main__.py\nstdin commands → stdout events\n(python -m engine)"]
    end

    subgraph TUI["apps/tui/ — Textual client"]
        TuiApp["tui.py\nTalkitdownApp"]
    end

    subgraph Electron["apps/desktop/electron/ — skeleton client"]
        ElectronMain["src/main/index.js\nspawns `python -m engine`"]
        Renderer["src/renderer/App.js\nStart/Stop + live transcript"]
    end

    WASAPI --> Capture
    HOTKEY --> Dictation
    Capture --> Buffer --> Inference
    Inference -->|publish| Bus
    Dictation -->|publish| Bus
    API --> Storage
    API --> Summaries
    API --> Settings
    API -->|spawns/joins pipeline thread| Inference
    Bus -.->|in-process subscribe| TuiApp
    TuiApp --> API
    Main --> API
    Bus -.->|stdout JSON lines| Main
    Main -->|stdio JSON| ElectronMain --> Renderer

    Storage -->|.md files| Disk1[(%APPDATA%/talkitdown/sessions/)]
    Storage -->|index.db| Disk2[(SQLite WAL + FTS5)]
```

## Threading model (inside `engine/`)

| Thread | Module | Role | Input | Output |
|--------|--------|------|-------|--------|
| Capture | `engine/audio/capture.py` | WASAPI loopback → mono 16 kHz float32 | System audio | `deque(200)` |
| Buffer/VAD | `engine/audio/buffer.py` | 5s sliding window + energy VAD | `deque(200)` | `Queue(2)` |
| Inference | `engine/transcription/pipeline.py` | Parakeet-TDT ONNX INT8 + prefix dedup | `Queue(2)` | `events.bus.publish(...)` |

`EngineAPI.start_transcription()` spawns `engine.transcription.pipeline.run_pipeline` as one more daemon thread and returns immediately; `stop_transcription()` signals a `threading.Event` and joins it. There is no monkey-patching anywhere in this path — `pipeline.py` publishes directly to the event bus.

Each client subscribes to the bus in its own way:
- `apps/tui` is in-process (same Python interpreter) — it calls `EngineAPI` methods directly and subscribes bus callbacks that hop onto Textual's asyncio loop via `call_from_thread` (bus callbacks fire synchronously on the publishing thread, same as before).
- `engine/main.py` (`python -m engine`) is the standalone entrypoint for out-of-process clients: it subscribes stdout-printing callbacks to every event and reads one JSON command per stdin line. `apps/desktop/electron` talks to this over a spawned child process's stdio.

## Data flow

1. WASAPI Loopback captures system audio (whatever your speakers are playing).
2. The buffer thread accumulates 5-second windows, applies energy-based VAD, and pushes to a bounded inference queue.
3. The inference thread runs Parakeet-TDT ONNX INT8 on CPU (~27× real-time, ~4 GB RAM) and publishes `PartialTranscript`/`FinalTranscript` events.
4. Every client reacts to the same events: the TUI updates its live preview/transcript in place; a stdio client (Electron) receives one JSON line per event on the engine subprocess's stdout.
5. Every 3 seconds (TUI-driven policy, not an engine concern), incremental transcript is flushed to SQLite via `engine.storage.sqlite`. On `Ctrl+S` or exit, a full Markdown export is written via `engine.storage.markdown_export`.
6. Optional: `EngineAPI.summarize()` sends the transcript to an LLM (Ollama / OpenAI-compatible, configured via `engine.settings.config`) for cleanup of filler words and disfluencies.

## Directory layout

```
talkitdown/
├── engine/                        # UI-agnostic core — zero Textual/Electron imports
│   ├── main.py, __main__.py       # `python -m engine`: stdin commands, stdout events
│   ├── locations.py               # Portable paths (%APPDATA%/talkitdown)
│   ├── api/engine_api.py          # EngineAPI — the public capability surface
│   ├── events/                    # bus.py (pub/sub), event_types.py
│   ├── audio/                     # capture.py, buffer.py
│   ├── transcription/             # pipeline.py, providers/{base,parakeet}.py
│   ├── storage/                   # sqlite.py, markdown_export.py
│   ├── summaries/                 # enhancer.py
│   ├── settings/                  # config.py
│   └── dictation/                 # shortcuts.py (global hotkey; text-injection itself: not built yet)
├── apps/
│   ├── tui/                       # Textual client — a consumer of engine.api, not the product itself
│   │   ├── tui.py, overlay.py, command_provider.py
│   │   └── widgets/
│   ├── cli/__main__.py            # talkitdown / tid / doctor / stats / talkitdown-devices
│   └── desktop/electron/          # Minimal Electron+React skeleton
├── shared/protocol/README.md      # Command/event contract, hand-written source of truth
├── scripts/
│   └── install.ps1                # One-command Windows install
├── docs/
│   ├── architecture.md            # This file
│   └── screenshot.svg             # TUI mockup
└── pyproject.toml
```
