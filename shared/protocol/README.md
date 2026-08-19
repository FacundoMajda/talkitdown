# Engine ↔ client protocol (v1)

Hand-written contract, not code-generated. Both `engine/api/engine_api.py` (Python, source of truth) and any client (`apps/tui`, `apps/desktop/electron`, future CLI/API clients) must stay in sync with this document by convention. Revisit code generation only if drift between languages becomes a real, recurring problem — not before.

## Transport

`engine/main.py` (run via `python -m engine`) speaks newline-delimited JSON over stdio:

- **stdin → engine**: one command per line, `{"cmd": "<name>", "args": {...}, "id": "<optional>"}`. `args` is optional (defaults to `{}`) and is splatted as keyword arguments into the matching `EngineAPI` method. `id` is optional and client-chosen (any JSON scalar); include it when you need to correlate a reply to this specific request.
- **engine → stdout**, two distinct line shapes on the same stream:
  - **Events**: `{"event": "<Name>", "data": {...}}`, emitted whenever the engine publishes to its internal event bus (`engine/events/bus.py`) — these have no `id` and are not replies to any specific command (e.g. `PartialTranscript` fires continuously while transcription runs, unprompted by any single stdin line).
  - **Command replies**: `{"id": "<the id you sent>", "result": <json-serializable return value>}` on success, or `{"id": "<the id you sent>", "error": "<message>"}` on failure — **only emitted if the stdin command included an `id`**. A command sent without an `id` gets no reply line at all (fire-and-forget), only whatever events it happens to trigger. Dataclass return values (e.g. `search()`'s `list[SessionSummary]`) are converted to plain dicts via `engine.main.to_jsonable` before being embedded in `result`.
  - A client distinguishes the two by checking for the `event` key vs. the `id` key.
- **stderr**: diagnostic/log output only; clients should not parse it.
- Any malformed line, unknown command, or exception raised by a handler (including the intentional `NotImplementedError`s below) is caught, always re-surfaced as an `Error` event, and additionally replied to directly as `{"id": ..., "error": ...}` if the failing command carried an `id` — the engine process never crashes on a bad command.

An in-process client (same Python interpreter, e.g. `apps/tui`) may skip the stdio transport entirely and call `EngineAPI` methods directly (getting the real return value with no serialization step), subscribing to `engine.events.bus` for the same event names.

## Standalone behavior

`python -m engine` is fully self-sufficient, including system integration — it registers the global hotkey (`engine/dictation/shortcuts.py`) itself and toggles **dictation** on/off when pressed (`engine.main.make_hotkey_toggle`): speak, the finalized text is typed at wherever the OS cursor currently is, and it's saved automatically to a new session. A client (Electron, or nothing at all — the engine alone is a usable product) does not need to re-wire the hotkey itself; it only needs to listen for `AudioStarted`/`PartialTranscript`/`FinalTranscript`/`RecordingStopped`/`DictationToggle` to reflect engine-driven state changes in its own UI.

`apps/tui`'s in-window `Space` key intentionally stays on plain `start_transcription`/`stop_transcription` (no injection) — injecting into whatever has OS focus makes no sense while the TUI's own terminal window is what's focused.

## Commands (`cmd` values, and `EngineAPI` methods of the same name)

| `cmd` | `args` (kwargs) | Returns (in-process only) | Notes |
|---|---|---|---|
| `start_transcription` | `device=None, mic=False, model_dir=None, buffer_duration=5.0, overlap_duration=2.0` | `bool` | Loads the model synchronously (blocking — see `EngineAPI.error` for the failure message), then runs the pipeline in a daemon thread. |
| `stop_transcription` | — | `None` | Safe no-op if nothing is running. |
| `search` | `query: str, limit=50` | `list[SessionSummary]` | Full-text (FTS5) search across session history. Empty query returns everything (list-all), same as `SessionDB.search`'s own behavior. |
| `get_transcript` | `session_id: str` | `list[dict]` (`id`, `start_sec`, `end_sec`, `text`, `type`) | Full transcript lines for one session — what "open" a history entry needs, since `search`/`list_sessions` only return short previews. |
| `export_session` | `session_id: str` | `str` (file path) | (Re-)writes the Markdown export for an existing session. Raises if the session doesn't exist. |
| `export_session_srt` | `session_id: str` | `str` (file path) | (Re-)writes an SRT subtitle file (UTF-8, `HH:MM:SS,mmm` timing, sequentially numbered cues) for an existing session, named after the session title. Raises `ValueError` if the session doesn't exist or has no timed transcript segments. |
| `delete_session` | `session_id: str` | `None` | Permanently deletes a session's transcript lines, FTS index entries, and Markdown file. |
| `rename_session` | `session_id: str, title: str` | `None` | Sets a session's display title. |
| `summarize` | `transcript: str, notes=""` | `str` | Runs the configured LLM provider; never raises — falls back to the original transcript on failure. |
| `get_settings` | — | `dict` (`llm_provider`, `llm_model`, `llm_base_url`, `llm_api_key`, `llm_timeout`) | Resolution order: `settings.json` > env vars > hardcoded defaults. |
| `set_settings` | any subset of the `get_settings` keys | `dict` (fresh merged view) | Persists to `settings.json` in the app-data dir. Unknown keys raise `ValueError`. |
| `list_devices` | — | `list[dict]` (`index`, `name`, `channels`, `sample_rate`) | WASAPI loopback devices. Pass an entry's `index` as `device` to `start_transcription`/`start_dictation`; omit for auto-detect. |
| `list_models` | — | `list[dict]` (`name`, `provider`, `cached`) | Today always returns exactly one entry (Parakeet). |
| `download_model` | `name="parakeet-tdt-0.6b-v3"` | `None` | Any other `name` raises `ValueError`. |
| `start_dictation` | `device=None, mic=False, model_dir=None, buffer_duration=5.0, overlap_duration=2.0` | `bool` | Like `start_transcription`, but each `FinalTranscript` segment is also typed at the OS cursor (`engine/dictation/injector.py`, real `SendInput`) and auto-saved to a new session. No-op (returns `True`) if dictation is already running. |
| `stop_dictation` | — | `None` | Stops transcription, unsubscribes the injector, closes out the dictation session. |
| `transcribe_file` | `path` | raises `NotImplementedError` | **Not implemented yet** — batch (non-live) transcription is future work. |

## Events (`event` values, from `engine/events/event_types.py`)

| Event | `data` shape | Fired when |
|---|---|---|
| `AudioStarted` | `{}` | Right after the capture/buffer/inference threads are spawned. |
| `PartialTranscript` | `{"text", "start", "end", "level"}` | An in-progress window's best-effort transcript (may be superseded by the next partial or a following `FinalTranscript`). |
| `FinalTranscript` | `{"text", "start", "end", "level"}` | A completed window's deduplicated transcript. |
| `RecordingStopped` | `{}` | The pipeline has fully shut down (after all its threads joined). |
| `DictationToggle` | `{}` | The global hotkey (`engine/dictation/shortcuts.py`) was pressed. Currently only used to invoke a caller-supplied callback in-process; not yet wired to any dictation behavior (see `start_dictation`/`stop_dictation` above). |
| `Error` | `{"message": str}` | Any exception encountered while dispatching a stdin command, or an engine-internal failure. |

`start`/`end` are seconds relative to the pipeline's own start time (`time_base` in `engine/transcription/pipeline.py`), not wall-clock timestamps. `level` is a normalized RMS value in `[0.0, 1.0]`.

## Not yet built (do not assume these exist)

- A second transport (WebSocket/gRPC) for clients that can't spawn a child process directly.
- Multi-client fan-out — the current engine process model assumes one client owns one engine subprocess; there is no broker for multiple simultaneous clients.
- Real text-injection (`start_dictation`/`stop_dictation`) and batch file transcription (`transcribe_file`) — both raise `NotImplementedError` today, by design (see the commands table above).
