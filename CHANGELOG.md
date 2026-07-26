# Changelog

## v0.3.0 (2026-07-25)

### Architecture

- Split the project into `talkitdown-engine` (UI-agnostic Python core: audio, transcription, dictation, storage, summaries, settings, events, public API) and thin clients (`apps/tui`, `apps/cli`, `apps/desktop`). The engine has zero Textual/Electron imports and runs standalone via `python -m engine`.
- New `EngineAPI` — the one public class every client talks to (start/stop transcription, dictation, search, summarize, settings, models).
- New in-process event bus (`engine/events`) replacing a stdout-JSONL/monkey-patch bridge.
- New stdio protocol (`shared/protocol/README.md`) — newline-delimited JSON commands/events, with optional request/response `id` correlation.

### Features

- Real dictation: speak, the finalized text is typed at the OS cursor (Win32 `SendInput` + `KEYEVENTF_UNICODE`), and the session auto-saves. Bound to the global hotkey standalone, independent of any client being open.
- Session history: full-transcript retrieval (`get_transcript`) and Markdown re-export (`export_session`) for any past session, not just previews.
- New Electron desktop client (`apps/desktop`) — Electron Forge, React, strict TypeScript, Vite, TailwindCSS, shadcn/ui, Zustand. Live transcript, session history (open/export/summarize), settings, a floating always-on-top status overlay, and a real Squirrel.Windows installer via `npm run make`.
- Real auto-update wiring (`update-electron-app`) pointed at this repo's public GitHub releases — inert until a release is published, not a mock.

### Fixes

- `SessionStore.load()` passed constructor kwargs (`device`/`audio_device`) that don't exist on `SessionData`, raising on every call — broke Markdown-based session recovery and index rebuild silently.
- `SessionDB.delete_session()` deleted `transcript_lines` before the FTS5 rows that depended on them still existing, leaving deleted sessions permanently searchable.
- The `pipx.run` entry point referenced a function that was never defined.
- The transcription model was loaded twice on every `start_transcription` call (~4s wasted per start) despite a docstring claiming the load was reused.

## v0.1.0 (2026-07-17)

Initial public beta release.

### Features

- Real-time system audio transcription via WASAPI Loopback + NVIDIA Parakeet-TDT ONNX INT8
- Three-thread pipeline: Capture → Buffer/VAD → Inference
- Energy-based Voice Activity Detection (VAD) with configurable threshold
- Auto device detection — scans loopback devices, picks the active speaker
- Textual TUI with live transcript, notes panel, and search
- Session persistence: SQLite index (FTS5) + Markdown export
- CLI commands: `talkitdown`, `tid`, `talkitdown-devices`, `talkitdown doctor`, `talkitdown stats`
- Optional LLM enhancement (Ollama / OpenAI-compatible)
- One-command Windows installer (`scripts/install.ps1`)
- Model auto-download on first run (Parakeet-TDT 0.6B, ~670 MB)
- Professional UI with `[TXT]` markers instead of emojis
- Full keyboard navigation with command palette

## v0.2.0 (2026-07-17)

### Widget Integrations

- **DeviceSelector** (`Select`) — pick WASAPI loopback from a dropdown without `--device N`. Defaults to auto-detect. Populated on mount with all available devices.
- **ProgressBar** — indeterminate bar shown during model download (first run). Hidden when model is cached or loaded.
- **StatsScreen** (`DataTable`) — modal screen showing all sessions with date, title, words, duration, WPM, and device. Opened via `Ctrl+I`. Zebra-striped rows with cursor navigation.
- **ActionFooter** — added `Ctrl+I` Stats binding.
