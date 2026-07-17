# Architecture

```mermaid
flowchart TB
    subgraph OS["Windows OS"]
        WASAPI["WASAPI Loopback\n(system audio)"]
    end

    subgraph Core["core/ — Pipeline (3 threads)"]
        Capture["audio_capture.py\nThread 1: Capture\nmono 16kHz → deque(200)"]
        Buffer["audio_buffer.py\nThread 2: Buffer/VAD\n5s sliding window\nenergy VAD (threshold 0.0005)\nprefix dedup"]
        Inference["transcriber.py\nThread 3: Inference\nParakeet-TDT ONNX INT8\nCPU (no GPU)"]
    end

    subgraph App["app/ — Textual TUI"]
        Runner["pipeline_runner.py\nJSONL dispatch\nthread → asyncio bridge"]
        TUI["tui.py\nTalkitdownApp\nTextual widgets\nstate management"]
        Session["session.py\nSessionData\nMarkdown export"]
        DB["db.py\nSQLite index\nFTS5 search"]
        Enhancer["enhancer.py\nLLM enhancement\nOpenAI-compat / Ollama"]
    end

    WASAPI --> Capture
    Capture --> Buffer
    Buffer --> Inference
    Inference -->|stdout JSONL| Runner
    Runner -->|asyncio.Queue| TUI

    TUI --> Session
    TUI --> DB
    TUI --> Enhancer

    Session -->|.md files| Disk1[(%APPDATA%/talkitdown/sessions/)]
    DB -->|index.db| Disk2[(SQLite WAL + FTS5)]
```

## Threading Model

| Thread | Module | Role | Input | Output |
|--------|--------|------|-------|--------|
| Capture | `audio_capture.py` | WASAPI loopback → mono 16 kHz int16 | System audio | `deque(200)` |
| Buffer/VAD | `audio_buffer.py` | 5s sliding window + energy VAD | `deque(200)` | `Queue(2)` |
| Inference | `transcriber.py` | Parakeet-TDT ONNX INT8 + prefix dedup | `Queue(2)` | stdout JSONL |

The TUI runs on the main asyncio event loop. A daemon thread polls the JSONL output and dispatches records to an `asyncio.Queue` via `call_from_thread`.

## Data Flow

1. WASAPI Loopback captures system audio (whatever your speakers are playing).
2. The buffer thread accumulates 5-second windows, applies energy-based VAD (voice activity detection), and pushes to a bounded inference queue.
3. The inference thread runs Parakeet-TDT ONNX INT8 on CPU (~27× real-time, ~4 GB RAM).
4. JSONL records flow to the TUI: partial results update the live preview, final results append to the transcript.
5. Every 3 seconds, incremental transcript is flushed to SQLite. On `Ctrl+S` or exit, a full Markdown export is written.
6. Optional: press `E` to send the transcript to an LLM (Ollama / OpenAI-compatible) for cleanup of filler words and disfluencies.

## Directory Layout

```
talkitdown/
├── core/                       # Pipeline (3 threads, no framework deps)
│   ├── audio_capture.py        # WASAPI loopback + auto-detect
│   ├── audio_buffer.py         # Sliding buffer + VAD + dedup
│   ├── transcriber.py          # Parakeet ONNX INT8 inference
│   ├── locations.py            # Portable paths (%APPDATA%/talkitdown)
│   └── core.py                 # Thread orchestration
├── app/                        # Textual TUI + application layer
│   ├── __main__.py             # CLI entrypoint (talkitdown, doctor, stats)
│   ├── tui.py                  # Main Textual App
│   ├── session.py              # Session state + Markdown export
│   ├── pipeline_runner.py      # TUI ↔ core bridge
│   ├── db.py                   # SQLite index (WAL + FTS5)
│   ├── enhancer.py             # LLM enhancement (OpenAI-compat / Ollama)
│   └── widgets/                # Textual widgets
│       ├── capture_button.py   # [START]/[STOP] with pulse
│       ├── dashboard_header.py # Header with device, WPM, [MIC]
│       ├── transcript_panel.py # Transcript with search
│       ├── notes_panel.py      # Notes textarea
│       ├── empty_state.py      # Welcome screen
│       ├── help_screen.py      # Keybindings overlay
│       └── action_footer.py    # Bottom status bar
├── scripts/
│   └── install.ps1             # One-command Windows install
├── docs/
│   ├── architecture.md         # This file
│   └── screenshot.svg          # TUI mockup
└── pyproject.toml
```
