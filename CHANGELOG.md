# Changelog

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
