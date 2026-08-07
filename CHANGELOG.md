# Changelog

## v0.5.1 (2026-08-07)

First release built and published on the `gh-stack` workflow — every PR
below landed as a layer in one or more stacks, squash-merged into `main`.
Everything in this entry shipped after v0.4.0; the two mid-cycle names
"v0.5.0" (the Dictation Mode redesign) and beta-tester feedback rounds were
internal milestones, never tagged or released on their own.

### Architecture — Dictate and Transcribe as two real features

The two modes used to be one generic capture session with a `mic` flag
flipped by whichever button was clicked. Beta feedback ("Dictate mode also
captures speaker audio") traced back to `run_pipeline()` unconditionally
opening a WASAPI loopback stream and mixing it into the mic stream whenever
`mic=True` — so a real architectural fix, not a one-line patch:

- **Dictate is now always mic-only.** No loopback stream is opened, no
  device auto-detection runs, not even by accident — `EngineAPI.start_dictation`
  forces this regardless of what a caller passes.
- **Transcribe stays system-audio-only by default**, with an explicit,
  session-scoped **"Also capture my mic"** toggle (off by default, backed
  by a real `transcribe_include_microphone` setting — not a hardcoded
  `False` in some call site) for the meeting use case: hear the call, and
  optionally have your own voice in the same transcript.
- **Two independent capture → buffer → inference chains, not one mixed
  waveform.** When both sources are active, each gets its own thread trio
  and its own ASR calls; nothing is summed together before transcription
  anymore.
- **Per-source transcript attribution.** Every segment now carries
  `source: "system" | "microphone"`, threaded through the pipeline, the
  event bus, SQLite (`transcript_lines.source`, a new migration), and the
  Markdown export. The live transcript and any reopened session render a
  mixed recording as two visually distinct sides ("what you heard" /
  "what you said") — no speaker diarization, just the one distinction that
  actually matters for a meeting.
- **Real microphone device selection.** Dictate (and Transcribe+Mic) can
  now target a specific microphone (`list_input_devices()`, a
  `mic_device_index` setting) instead of always using whatever Windows
  currently calls its default recording device.

### Settings — an audit against "does changing this actually change behavior"

A dedicated pass through every setting asking: is this a real source of
truth, or does the code hardcode something that contradicts it?

- Found and fixed three real gaps: the loopback device choice never
  persisted across a restart, push-to-talk's key was hardcoded to Right
  Ctrl with no way to rebind it (unlike the toggle hotkey, which already
  had full rebind support), and the VAD silence threshold had no override
  anywhere despite every other engine setting having one.
- Deduplicated values that were hardcoded independently in more than one
  place instead of having a single source of truth: the 16kHz sample
  rate, the `llama3.2` Ollama default, and the buffer/overlap window
  defaults.
- Deliberately left alone: LLM temperature/prompt/retry count, and update-
  check interval — real settings nobody asked for would just be
  configuration for its own sake.

### Features

- **Real hotkey rebind** — the global toggle hotkey's actual key (not just
  which mode it starts) is now recorded live in Settings, any modifier +
  key combination, both on the Python side (`parse_hotkey`) and the
  matching TS capture UI (`HotkeyRecorder`).
- **Push-to-talk** — hold Right Ctrl to record, release to stop, via a
  narrowly-scoped `WH_KEYBOARD_LL` hook that only ever inspects one VK code
  and never blocks or swallows any other app's keystrokes.
- **Overlay redesign** — a draggable, liquid-capsule-shaped status pill
  (spring physics, no linear easing) with a persisted position, glass
  material, idle/preparing/listening/error states, and click-to-switch-mode
  / right-click-to-focus-main-window.
- **Settings redesigned as a real Dialog + Sidebar** (shadcn's `sidebar-13`
  pattern) instead of a single flat Sheet — a category rail on the left,
  with hierarchy, tooltips, and badges added to every field afterward.
- **LLM provider selection grouped by real privacy category** (local /
  self-hosted / third-party) with an explicit confirmation dialog before
  saving a third-party provider — dictation and transcription are 100%
  local regardless; this is the one setting that can send text elsewhere,
  and now says so before it does.
- **Obsidian export** — optional copy of every exported session's Markdown
  into a configured vault folder.
- Settings changes now live-sync across every open window (main + overlay)
  instead of only taking effect on next launch.

### Reliability fixes

- **Cross-window id collision causing a full app crash to black** — the
  main window and the overlay are separate renderer bundles, each with its
  own request-id counter starting at 1; since every engine reply is
  broadcast to every window, a same-numbered id from the *other* window
  could resolve *this* window's promise with the wrong payload. Fixed with
  `crypto.randomUUID()` instead of a per-module counter.
- **UTF-8 mojibake** on non-ASCII input, traced to Python's stdin/stdout
  defaulting to the Windows ANSI codepage instead of UTF-8.
- Engine crash-loop protection (rapid-restart detection) and auto-respawn
  if the child process dies unexpectedly instead of leaving the app dead
  until a manual restart.
- Error banner now auto-dismisses instead of requiring a manual close, and
  a proactive "Ollama isn't reachable" check runs before Summarize instead
  of the UI silently waiting through the full retry budget.

### Packaging

- **First real installer build and release** on this workflow: the Python
  engine packaged with PyInstaller, the Electron app + engine bundled into
  a Squirrel.Windows installer via `electron-forge make`.
- The repo is currently private, so the wired-up auto-updater
  (Squirrel + Electron's `autoUpdater` against `update.electronjs.org`,
  which only serves public repos) is disabled behind a single flag rather
  than removed — every update this version onward is a manual
  install/reinstall until that's revisited.

## v0.4.0 (2026-08-02)

### Reliability

- Explicit engine state machine (`IDLE`/`STARTING`/`RECORDING`/`STOPPING`/`RECOVERING`) replacing scattered booleans — a pipeline thread dying on its own (mic error, exception mid-transcription, anything) now always recovers back to `IDLE` on its own, no restart required. A watchdog thread supervises every recording and is the sole caller of session teardown, eliminating a real race where `stop_transcription()` could return before its own session was actually finalized.
- `stop()`/cleanup is now idempotent — safe to call twice, safe to call after a failure, safe to call while starting.
- Persistent rotating file logs (`%APPDATA%/talkitdown/logs/engine.log`) with per-line timestamps, level, thread name, and full stack traces on every failure, correlated by `session_id`.
- Electron now surfaces a real `Error` event (shown in the existing error banner) when the engine binary fails to spawn or exits unexpectedly on its own — previously this failed completely silently.
- Fixed `_finalize()` calling `end_session()` with no `word_count`/`duration_sec` — every session, including ones with a full real transcript, was permanently stuck at `word_count=0` in history, indistinguishable from an empty test session.
- `SessionViewer` no longer gets stuck on an infinite loading skeleton if a transcript fails to load — shows an error with a retry button instead.

### Features

- **Resumable sessions** — a "Resume" affordance appears after stopping (and on any past session from History) to keep appending to that same session instead of always starting a new one. The session's own `dictate_`/`transcribe_` id prefix is the source of truth for which mode a resume continues, not whatever the caller passes.
- **Dictate/Transcribe separation** — the two modes get distinguishable session ids (`dictate_...` vs `transcribe_...`), a mode icon in history rows, and mode-specific UI copy. Every button press starts a genuinely new session; no more accidental cross-mode data sharing.
- **Renderer redesign** of `apps/desktop`: a single continuous surface (no Home/History tabs), overlay-based History/Settings sheets, a transcript-dominant active view with per-line timestamps and incremental reveal.
- **Copy full transcript** as structured Markdown (title, day/time, `**m:ss**` timestamped lines) from both the live view and any past session.
- Session actions (rename, export, delete, copy, resume) are available both in the History list and inside an opened session, not just one or the other.
- A `ModelDownloading`/`ModelDownloaded` event pair around the first-run ~670MB model fetch — the UI now shows "Preparing your local speech engine" instead of a frozen-looking `Starting...`.
- A clipboard fallback for dictation text injection when Windows UIPI blocks `SendInput` into an elevated window (the user's own `Ctrl+V` isn't blocked by UIPI, so this is a genuinely usable fallback, not a dead end).
- "Launch talkitdown when Windows starts" toggle in Settings (`app.setLoginItemSettings`).

### Packaging

- The Python engine compiles to a standalone binary via PyInstaller (`npm run package:engine`, `scripts/package_engine.ps1`), shipped inside the Electron installer as an `extraResource` — end users never install Python. Two real packaging bugs (missing `onnx-asr` package metadata, missing `onnx_asr` preprocessor data files) were only found by running the compiled binary against the real stdio protocol, not by reading the build log; `tests/test_packaged_engine_smoke.py` is the regression test for both.
- Electron resolves the engine path via `app.isPackaged` (compiled exe in production, `python -m engine` in development) — no hardcoded personal paths, no reliance on the current working directory.
- Kept Electron Forge + Squirrel.Windows (already had a working installer and GitHub-Releases-based auto-updater) rather than migrating to Electron Builder + NSIS, which would have meant rewriting an already-working updater for no new capability.
- A real multi-resolution app icon (16px–256px), wired into the installer, window, tray, and taskbar.
- Known, documented limitations: the installer isn't code-signed (Windows SmartScreen will warn on first run for a beta/testers distribution), and a first-run model download isn't cancellable mid-download since the engine's stdin command loop is intentionally single-threaded.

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
