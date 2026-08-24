# Changelog

## v0.5.5 (2026-08-24) — LLM Pipeline Stabilization

Follow-up to v0.5.4: a security audit pass, three live-API bugs that were
silently breaking chat/summarize for every non-local provider, a rewrite of
the chat transport onto Vercel AI SDK v7, and a stream deadlock + render
crash found while integrating it.

### Security fixes
- `will-navigate` and `setWindowOpenHandler` now route external links through
  `shell.openExternal` instead of loading them in the app's own
  `BrowserWindow` — closes an XSS pivot into the IPC bridge (TDK-002).
- `sandbox: true` added to `BrowserWindow` webPreferences, layering OS-level
  sandboxing on top of `contextIsolation` (TDK-007).
- `OPEN_FOLDER` / `REVEAL_IN_FOLDER` now validate the target path against
  known-safe directories (`userData` + home) and reject anything else
  (TDK-006).
- `delete_session` now removes the session's `.srt` file alongside its
  `.md`, so transcript exports don't linger on disk after deletion (TDK-004).

### LLM / BYOK fixes
- Fixed the root cause of persistent 401s against routed providers: an
  empty `llm_api_key` in `settings.json` (empty by design) was shadowing the
  `TALKITDOWN_LLM_API_KEY` env var Electron injects at engine spawn, so
  every request went out keyless even with a valid key in `safeStorage`.
- Fixed a plaintext key leak (TDK-005): `set_settings()` wrote an empty key
  first, then a later `dict.update()` re-introduced the caller's plain key
  before it was stripped. The key is now stripped after the merge, so it
  never reaches disk.
- Fixed wrong provider model IDs (HTTP 400 `unsupported_model` on chat,
  summarize, and health checks) — IDs are namespaced and case-sensitive
  (e.g. `xiaomi/mimo-v2.5`, `moonshotai/Kimi-K3`, `zai-org/GLM-5.3`); the
  list is now rebuilt from `GET /provider/v1/models`.
- Fixed a `NameError` in `list_llm_models` (missing `os` import) that broke
  model listing outright since it shipped.
- Raised the health-check probe timeout from 6s to 12s — routed providers
  can have multi-second cold starts, and reasoning models spend hidden
  tokens even on a `max_tokens=1` probe, causing false-negative "Test
  Connection" results.

### Chat pipeline rewrite (Vercel AI SDK v7)
- Rewrote the chat/summarize pipeline onto Vercel AI SDK v7 contracts:
  `convertToModelMessages` + `toUIMessageStream` in the main process,
  `UIMessageChunk` streamed over IPC (replacing the old `{delta, done}`
  shape), and a proper `ChatTransport<UIMessage>` in the renderer.
- Added AI Elements components (`Conversation`, `PromptInput`, etc.) and
  rewrote `TranscriptChat` on top of `useElectronChat`.

### Chat transport stability
- Fixed a deadlock in `IpcChatTransport`: piping the response stream
  through `pipeTo()` locked it and blocked `useChat` from reading it. The
  stream now cleans up via its own `cancel()` and the terminal-chunk/abort
  handlers instead.
- The preload bridge and main-process handler now forward `trigger` and
  `messageId`, matching the AI SDK v7 transport contract.
- Renderer `console.error`/`console.warn` output and `render-process-gone`
  crashes are now logged to `renderer-errors.log` in the userData dir, so
  white-screen crashes can be diagnosed without attaching DevTools.

### SessionViewer stabilization
- `SessionViewer` is now mounted outside `SidebarProvider` and only while a
  session is open, instead of always-mounted — fixes an infinite render
  loop caused by an always-mounted Dialog conflicting with React 19 +
  Radix's Portal/Popover nesting.
- Added an `ErrorBoundary` around the transcript/summary/chat content pane,
  so a rendering crash there shows a fallback instead of taking down the
  whole window.
- Summary streaming now goes through the `useAiSummarize` hook (AI SDK v7
  transport) instead of the old AI Elements reasoning/sources/citation
  rendering.

### Housekeeping
- `build/` and `dist/` (PyInstaller output, ~100MB+, machine-specific) are
  now gitignored; artifacts that had been accidentally committed were
  removed from the tree.

## v0.5.4 (2026-08-21) — The AI Update

Streaming summaries, template-aware summaries, BYOK with safe key storage,
a reworked AI settings tab, and a critical GPU→CPU decode fallback for
hardware where DirectML breaks NeMo Conformer INT8 inference.

### Streaming summaries
- Summaries now stream token-by-token when `llm_stream` is on (default).
  The engine publishes `SUMMARIZE_STREAM` events as the LLM generates text;
  the renderer renders them live with `<MessageResponse>` from AI Elements.
- A shimmer placeholder shows while waiting for the first chunk.
- `cancel_summarize` command lets the UI abort a running stream (e.g. when
  the user closes the SessionViewer mid-stream).
- `useStreamingSummary` hook manages the lifecycle for future consumers.

### Template-aware summaries
- 4 built-in templates: Clean transcript (default), Meeting notes, Action
  items only, Standup notes. Each has its own system prompt and output format.
- Custom templates: users can create, edit, and delete their own via the new
  AITemplatesPanel in Settings → AI. Persisted in `settings.json` under
  `llm_templates`. Built-in templates are read-only but can be cloned with
  "Edit copy".
- `summarize_structured` command returns `{text, json, format, template_id}`;
  `summarize_stream` streams the same shape incrementally.

### BYOK (Bring Your Own Key) with safeStorage
- API keys are encrypted with Electron's `safeStorage` (DPAPI on Windows,
  Keychain on macOS) and stored in `llm-key.enc.json` — never in plaintext.
- `llmSetKey` / `llmHasKey` / `llmClearKey` IPC methods for the renderer.
- Engine receives the key via `set_llm_api_key` command on startup and keeps
  it in memory only. `settings.json` never contains a plain API key.
- Eye toggle on the API key field in Settings to show/hide the value.

### AI settings tab (replaces "AI Summaries")
- Provider picker with curated list: Ollama (local), OpenAI, Groq, Together,
  OpenRouter, DeepSeek, MiniMax, Anyscale, custom OpenAI-compatible endpoint.
- Model selector with popular model suggestions per provider (autocomplete
  from `PROVIDER_MODELS`). Users can always type a custom model name.
- Base URL (auto-filled per provider, editable for self-hosted).
- Behavior toggles: "Suggest titles with AI" (on by default), "Stream
  responses" (on by default).
- Test Connection button that probes the provider and reports reachability
  with HTTP status and hints (401 = key rejected, 429 = rate limited, etc.).
- Privacy footer with category badge (Local / Self-hosted / Third-party)
  and a note about what leaves the device.

### Auto-title with AI
- After each recording, if `llm_suggest_titles` is on, the engine calls
  `title_suggester.suggest_title()` with the first ~30 lines.
- Publishes `TITLE_UPDATED` event → renderer refreshes history and live title.
- Silent failure: if the LLM is down or times out, the title stays as-is.

### GPU backend badge
- `BACKEND_REPORTED` event published when the Parakeet model loads (DML,
  CUDA, or CPU) with optional real-time factor.
- Badge shown in SessionViewer header: "DML · 2.3×" or "CUDA · 4.1×"
  (badge hidden for CPU — it's the default).

### Transcript Chat
- New `TranscriptChat` component in SessionViewer: ask questions about the
  transcript and get streaming answers from the LLM. Responses use the same
  `SUMMARIZE_STREAM` plumbing as summaries, with reasoning traces and source
  citations rendered via AI Elements.
- Three-tab view mode in SessionViewer: Transcript, Summary, Chat.

### Open in Chat
- "Open in chat" dropdown in SessionViewer sends the transcript to ChatGPT,
  Claude, T3 Chat, Scira AI, v0, or Cursor via deep links.

### GPU→CPU decode fallback (critical fix)
- On some hardware, DirectML (or other GPU EPs) corrupt the UTF-8 decoding
  of output tensors during NeMo Conformer INT8 inference — the session loads
  fine but every `.run()` call raises `UnicodeDecodeError`. Previously this
  crashed the app or, with a naive catch, silently returned empty transcripts
  for the entire session.
- New fallback logic in `parakeet.py`: tracks consecutive `UnicodeDecodeError`
  failures; after 3 in a row, loads a CPU-only copy of the model (cached
  separately so the GPU model stays in memory), swaps to it transparently,
  and publishes `BACKEND_REPORTED {"backend": "cpu"}` so the UI badge
  reflects the change. Thread-safe under `_fallback_lock` for Transcribe+Mic
  concurrent inference.
- Root cause: DirectML's C++ backend misinterprets raw tensor data as UTF-8
  during INT8 QDQ node processing (microsoft/DirectML#619,
  onnxruntime-genai#725). Not fixable in user code; the fallback is the
  correct mitigation.

### Engine changes
- `engine/summaries/templates.py`: new module with `BuiltinTemplate`,
  `CustomTemplate`, `resolve_template()`, `build_messages()`, and the 4
  built-in template definitions.
- `engine/summaries/title_suggester.py`: new module, `suggest_title(lines)`.
- `engine/summaries/enhancer.py`: extended with `enhance_structured()` and
  `enhance_stream()` / `enhance_stream_async()` for streaming.
- `engine/api/engine_api.py`: new commands `summarize_structured`,
  `summarize_stream`, `cancel_summarize`, `list_templates`, `set_llm_api_key`,
  `check_llm_health`. `_finalize()` auto-titles after recording.
- `engine/settings/config.py`: new settings `llm_templates`, `llm_suggest_titles`,
  `llm_stream`. Template validator in `set_settings()`.
- `engine/events/event_types.py`: new events `TITLE_UPDATED`,
  `BACKEND_REPORTED`, `SUMMARIZE_STREAM`.
- Critical fix: `engine/main.py` bus-to-stdout emitter loop now includes all
  3 new event types (was silently dropping them).
- `engine/transcription/providers/parakeet.py`: `load_model()` accepts
  `force_providers` override; GPU→CPU decode fallback with `_fallback_lock`,
  `_load_cpu_fallback()`, and `_publish_backend()` helpers.

### Renderer changes
- `protocol.ts`: `ENGINE_COMMANDS` extended with `SUMMARIZE_STRUCTURED`,
  `SUMMARIZE_STREAM`, `CANCEL_SUMMARIZE`, `LIST_TEMPLATES`, `SET_LLM_API_KEY`,
  `CHECK_LLM_HEALTH`. `EngineSettings` extended with `llm_templates`,
  `llm_suggest_titles`, `llm_stream`. `LlmProviderStatus` extended with
  `reachable`, `status_code`, `hint`, `model_tested`.
- `useEngineEvents.ts`: handles `SUMMARIZE_STREAM` (begin/append/finish),
  `TITLE_UPDATED`, `BACKEND_REPORTED`.
- `useEngineStore.ts`: new state `summaryStream`, `backend`; actions
  `beginSummaryStream`, `appendSummaryDelta`, `finishSummaryStream`,
  `applyTitleUpdate`, `setBackend`.
- New components: `TranscriptChat`, `ModelSelector`, `AITemplatesPanel`,
  `TestConnectionButton`, `command.tsx` (cmdk-based), `textarea.tsx`,
  `accordion.tsx`, `button-group.tsx`, `artifact.tsx`.
- AI Elements library: `Message`, `MessageContent`, `MessageResponse`,
  `Shimmer`, `OpenInChat`, `Reasoning`, `Sources`, `InlineCitation`.

### Security hardening (post-audit)
- **TDK-002 (HIGH)**: `will-navigate` + `setWindowOpenHandler` → `shell.openExternal`.
  Links clicked inside the renderer now open in the system browser, never
  inside the same BrowserWindow that holds the IPC bridge. Prevents
  confused-deputy / XSS pivot where a malicious link could access the
  engine bridge from within the renderer.
- **TDK-007 (MED)**: `sandbox: true` in BrowserWindow webPreferences.
  Adds an additional OS-level sandbox layer on top of the existing
  contextIsolation + nodeIntegration-off configuration.
- **TDK-006 (MED)**: `OPEN_FOLDER` / `REVEAL_IN_FOLDER` IPC handlers now
  validate the supplied path against known safe directories (app userData
  tree + user home). Arbitrary filesystem paths from the renderer are
  rejected, preventing an XSS in the renderer from opening system files.
- **TDK-004 (MED)**: `delete_session` now also removes orphaned `.srt` export
  files alongside `.md` files. Previously, SRT exports were left on disk
  after session deletion, accumulating PII in plaintext.
- **TDK-005 (completed)**: `set_settings()` no longer persists a plaintext
  `llm_api_key` to settings.json under any path. The old defense wrote ""
  first but was then overwritten by `current.update(kwargs)`, leaking the
  key at rest when a caller included it in kwargs. The key is now stripped
  AFTER merging, and `get_settings()` falls back to the injected
  `TALKITDOWN_LLM_API_KEY` env var when the file's explicit `""` would
  otherwise shadow it (this shadowing made every Command Code/MiniMax
  request go out keyless with HTTP 401 even though the app held a valid,
  safely-stored key).
- Command Code model IDs corrected: the curated suggestion list used
  invented IDs (`mimo-v2.5`, `kimi-k3`, `glm-5.3`, ...) while the provider
  API requires namespaced, case-sensitive IDs (`xiaomi/mimo-v2.5`,
  `moonshotai/Kimi-K3`, `zai-org/GLM-5.3`, ...). Verified against
  `GET /provider/v1/models`; wrong IDs returned HTTP 400
  `unsupported_model`, which broke chat/summarize AND made the health
  check report "connection broken" when the endpoint and key were fine.

## v0.5.3 (2026-08-19) — UX enhancements

Capa de pulido sobre las tres vertientes de 0.5.2. Nada de motor nuevo: todo es
renderer, IPC y un par de `command` que el engine ya soportaba. Idea: que la
0.5.2 **se sienta** terminada, no solo que funcione. 142 tests de renderer
verdes, `tsc --noEmit` limpio.

### Búsqueda de verdad (no más filtrado client-side de previews)
- El input del History ahora dispara `engineService.search()` (FTS5 de SQLite
  sobre el transcript completo, sanitizado: cada termino envuelto en quotes,
  `OR` entre ellos). Ya no dependemos del `preview` (primeros 8 palabras) para
  decidir si matcheó.
- Por cada hit se carga el transcript y se construye un **snippet de 2 líneas**
  centrado en el primer match (línea anterior + match + línea siguiente),
  con los términos resaltados en `<mark>`. El ojo va directo a la palabra que
  disparó el hit.
- Badge por fila: **"Title match"** si la query cayó en el título, **"Content
  match"** si cayó en el cuerpo. Decisión tomada client-side.
- Debounce 200ms + cancelation por request id, para que tipear rápido no
  apile round-trips. Spinner en el header mientras corre.

### Subtítulos accesibles desde la sesión en vivo
- Botón "Export subtitles (SRT)" en el header de la transcripción activa
  (icono `Subtitles`, tooltip explicativo). Antes había que abrir la sesión
  en History para llegar al SRT; ahora se exporta lo que se lleva grabado sin
  cambiar de pantalla. El engine valida timestamps igual que en el menú
  existente de SessionViewer.

### Delay post-stop: arreglado de verdad
- `AUDIO_STARTED` ahora también dispara `refreshHistory()`. La sesión se
  inserta en la DB al arrancar, así que el refresh al `start` la trae
  inmediatamente. Cuando hacés stop, la fila ya está en la lista — no hay
  el "tarda en aparecer" de antes. El refresh de `RECORDING_STOPPED` se
  mantiene para actualizar el `preview`/`word_count` finalizados.

### Settings → Storage (con cariño)
- Nueva categoría **Storage** (icono `HardDrive`) con un panel de filas para
  cada ubicación física que toca talkitdown: **App data**, **Sessions**
  (transcripts + exports Markdown), **Models** (Parakeet ~670 MB), **Logs**
  (`engine.log`, crash reports), **Config** (`config.yaml`).
- Cada fila: label, descripción corta, la ruta en monospace, y botón
  **Open** que la revela en Explorer (vía `shell.openPath`, que abre
  carpetas y resalta archivos). Click en la ruta → copy al portapapeles.
- Rutas computadas en el main process con `app.getPath('userData')` +
  `path.join`, nunca hardcodeadas en el renderer. Nuevo IPC
  `app:getPaths` (`StoragePaths` en `shared/protocol.ts`).

### Settings footer — attribution
- Footer del dialog ahora dice **"Developed by Facundo Majda"** como link
  a `https://github.com/facundomajda` (target blank + rel noopener). A la
  izquierda del botón **Save** que ya estaba. Sin estridencias, tipografía
  del mismo tamaño que el resto del footer.

## v0.5.2 (2026-08-19)

Tres vertientes: **(1)** exportar subtítulos SRT, **(2)** rework del historial y
el estado de sesiones, **(3)** aceleración GPU automática + optimizaciones de
consumo. Todo verde: 140 tests de renderer + 236 de engine; ruff/tsc/eslint limpios.
La vertiente 3 (GPU) fue validada en hardware AMD (DirectML activo).

### 1. Subtítulos SRT (export)
- Transcripciones y sesiones se pueden exportar a `.srt`
  (`engine/storage/srt_export.py` + wiring en renderer + `tests/test_srt_export.py`).

### 2. Historial y estado de sesiones (refactor B1-B5)
- Estado de sesiones unificado en un store Zustand (`useViewerStore`); el
  `SessionViewer` lee de ahí y el refresh del historial es race-safe en
  `RECORDING_STOPPED`.
- History rework de Sheet → **Dialog + sidebar** (igual que `settings-dialog.tsx`):
  mejor padding/jerarquía, multi-selección para borrar y renombrar.
- Overlay de transcripción en vivo con **word-wrap** (no corta líneas largas).
- Tests: `SessionViewer.test.tsx` (8), `HistorySheet.test.tsx` (8),
  `OverlayApp.test.tsx`, `useViewerStore.test.ts`, `history.test.ts`.

### 3. GPU automática + optimización (consumo)
- **GPU opt-in y automática**: Parakeet prefiere `DmlExecutionProvider` cuando
  `onnxruntime-directml` está instalado y cae a CPU si el load falla.
  `onnxruntime` (CPU) sigue siendo la dependencia base → corre en cualquier
  máquina y consume poco. El backend real se loguea al cargar.
- `language='es'` (con modo `auto`) + **Silero VAD** para mejor segmentación.
- **Dictation auto-pause** al perder foco la ventana; resume al volver.
- **Numeric normalizer** (números hablados → dígitos).
- **Validado en hardware** (dev box, AMD Radeon iGPU, Win, Python 3.14):
  `onnxruntime-directml` 1.24.4 → `DmlExecutionProvider` activo para el encoder
  int8 de 622 MB. Benchmark en esta máquina (audio sintético 10 s, 5 corridas):
  CPU ≈ 962 ms/transcribe (realtime 10.4x), DirectML ≈ 1123 ms/transcribe
  (realtime 8.9x). **Nota honesta:** en esta iGPU integrada débil el CPU es algo
  más rápido que DirectML (overhead de transferencia CPU↔GPU + bajo ancho de
  banda); en una GPU dedicada, DirectML debería ganar. El diseño
  "usa GPU solo si está disponible" se mantiene; el backend real se loguea al
  cargar. Ver `engine/scripts/benchmark_gpu.py`.

### Fixes / calidad
- El historial refresca de forma confiable al detener (sin carrera).
- Suite de renderer endurecida: `cleanup()` explícito en `afterEach` +
  interacciones Radix correctas (DropdownMenu abre con Enter, submenús con
  ArrowRight, items deshabilitados vía `aria-disabled`); sesiones legacy con
  timestamps nulos no crashean el transcript.
- ruff/tsc/eslint limpios; 140 renderer tests + 236 engine tests verdes.

## v0.5.1 (2026-08-07)

Everything in this entry shipped after v0.4.0 across 32 commits and 18 PRs
(#9–#26) — individual PRs early on, then `gh-stack`-managed layers for the
later rounds, all squash-merged into `main`. The mid-cycle name "v0.5.0"
(the Dictation Mode redesign) and the beta-tester feedback round that
followed it were internal milestones, never tagged or released on their
own — this is the first tag since v0.4.0.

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
  matching TS capture UI (`HotkeyRecorder`). Started as just a
  configurable *target mode* per press, then a fixed dropdown of trailing
  keys (Ctrl+Shift always), before landing here.
- **Push-to-talk** — hold Right Ctrl to record, release to stop, via a
  narrowly-scoped `WH_KEYBOARD_LL` hook that only ever inspects one VK code
  and never blocks or swallows any other app's keystrokes.
- **Overlay redesign**, in stages: draggable with a persisted position
  (clamped back onto the nearest display if a monitor is removed or its
  resolution changes) and a glass look; a liquid-capsule shape with spring
  physics (no linear easing) and idle/preparing/listening/error states;
  click-while-idle to switch Dictate/Transcribe, click-while-active to
  stop, right-click to show/focus the main window — all reading and
  writing the same `active_mode` setting the global hotkey and
  push-to-talk hold use, so switching it anywhere takes effect everywhere
  else on the next press.
- **Settings redesigned as a real Dialog + Sidebar** (shadcn's `sidebar-13`
  pattern) instead of a single flat Sheet — a category rail on the left,
  with hierarchy, tooltips, and badges added to every field afterward.
  Settings changes live-sync across every open window (main + overlay)
  instead of only taking effect on next launch.
- **LLM provider selection grouped by real privacy category** (local /
  self-hosted / third-party) with an explicit confirmation dialog before
  saving a third-party provider — dictation and transcription are 100%
  local regardless; this is the one setting that can send text elsewhere,
  and now says so before it does.
- **Obsidian export** — optional copy of every exported session's Markdown
  into a configured vault folder.
- **Dictation paste method as an explicit setting** — "auto" (try typing,
  fall back to clipboard if Windows blocks it) or "clipboard_only" for
  anyone dictating into elevated windows/terminals often enough that the
  typing attempt is pure wasted latency every time.
- **Audio feedback cue** on recording start/stop (two short Web Audio
  tones, no asset file) — on by default, toggleable in Settings, since a
  collapsed recording indicator has no other persistent "recording"
  signal.
- **Granola-style sidebar shell** with a real shadcn `sidebar.tsx` (fetched
  via the CLI, replacing a hand-rolled version that truncated labels when
  collapsed), a real light/dark theme toggle (`next-themes`, not a
  hardcoded dark class), and proper empty states instead of blank panels.
- **Session multi-select and bulk delete** in History — hover-reveal
  checkboxes, select-all, and a confirmed bulk delete that doesn't let one
  bad row block the rest of the batch.
- **Update availability is now visible** — `update-available`,
  `update-downloaded`, and `update-error` events reach the renderer as
  toasts; previously they were only ever emitted internally with nothing
  subscribed to show them.
- The model now **prewarms in the background at launch** instead of on
  the first Start click — that click dropped from ~5s to ~0.4s once the
  ~5s ONNX Runtime session load happens during launch instead.

### Reliability fixes

- **Cross-window id collision causing a full app crash to black** — the
  main window and the overlay are separate renderer bundles, each with its
  own request-id counter starting at 1; since every engine reply is
  broadcast to every window, a same-numbered id from the *other* window
  could resolve *this* window's promise with the wrong payload. Fixed with
  `crypto.randomUUID()` instead of a per-module counter.
- **UTF-8 mojibake** on non-ASCII input, traced to Python's stdin/stdout
  defaulting to the Windows ANSI codepage instead of UTF-8.
- **Crash on rapid stop/restart** (access violation) — `load_model()` was
  creating a brand-new ONNX Runtime session on every single
  `start_transcription()` call; repeatedly creating/destroying one in
  quick succession is a documented ONNX Runtime crash class on Windows.
  Fixed by caching the loaded model per `(dir, quantization)` for the
  process's lifetime, guarded with a lock so the prewarm thread and a real
  start landing at the same instant can't both load concurrently.
- **A blank white window with no error at all** — `preload.ts` importing
  from `updater.ts` pulled in `node:fs` via `backup.ts`'s dependency chain;
  Electron's sandboxed preload loader can't resolve the `node:` prefix, so
  the whole preload script threw at load time and `window.talkitdown` was
  never defined. Fixed by moving the shared constant it needed into a
  zero-dependency file.
- **Engine crash-loop protection and auto-respawn** — once the engine
  process died for any reason, the app previously just stayed dead until a
  manual restart. It now auto-respawns after an unexpected exit (1s
  backoff) and gives up loudly after 3 rapid crashes in a row.
- **8 UI/UX gaps surfaced by a shadcn-conventions audit**: silent failures
  on recording-toggle/resume/summarize now show an error toast; the device
  list had a loading skeleton and error toast instead of rendering nothing
  while resolving; the launch-at-login switch got the same
  flash-of-wrong-state fix the AI-summaries section already had; tooltips
  on two icon-only action buttons; the global hotkey is now discoverable
  in-app; a real heading for screen readers in the rename dialog; the
  empty History state is centered instead of top-left.
- **A batch of Copilot-review-driven hardening** across the first merged
  PR stack: a failed engine spawn no longer gets permanently stuck
  no-oping; a respawned child's stdout can't be corrupted by a crashed
  one's incomplete trailing line; only WASAPI's known "-9996" device-info
  flake is swallowed during device enumeration (any other `OSError`
  re-raises); the stdin dispatch error handler no longer logs the raw
  command line (it can carry a `set_settings` call's own `llm_api_key`);
  a push-to-talk press no longer marks itself "active" (and later
  incorrectly stops) a session that was actually started via the toggle
  hotkey; Obsidian export rejects an output folder that resolves outside
  the vault and copies byte-for-byte instead of through text mode (which
  silently normalized `\r\n` → `\n` on Windows); a non-`OperationalError`
  migration failure now rolls back its write lock instead of leaving it
  held for the connection's lifetime; a saved overlay position is clamped
  back onto the nearest display if a monitor is removed; a fixed
  `ctypes` field type in the push-to-talk hook (`ULONG_PTR` is an
  unsigned integer, not a pointer); `CRASH_DETECTED` now actually reaches
  the renderer that was always meant to receive it.
- Restored real tracebacks on stdio dispatch errors (the one place in the
  codebase that was catching and publishing an exception without also
  logging it — the costliest place to lose one, since every client
  command crosses it), and logged two previously-silent `except`/`pass`
  blocks in the device-name lookup.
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
