# Feature: meetily-grade-rebuild

**Objective**: Rebuild talkitdown's engine layer to Meetily-grade stability: kill the generalized instability caused by the Python↔Electron IPC boundary, then adopt Meetily's proven patterns (single-runtime engine, zero-loss queue, model manager, audio hygiene) while keeping tid's UI advantages.
**Branch**: feat/meetily-grade-rebuild
**Delivery strategy**: ask-on-risk (default). Forecast > 400 changed lines across the full feature → chained PRs when publishing; local work-unit commits meanwhile.
**Test runner**: `.venv\Scripts\python.exe -m pytest tests/ -v` (`npm run test:engine`); renderer: `npm --prefix apps/desktop run test`.

## Specs

- **S1 — Generalized stability** (user: "esta super inestable no funciona bien lleno de errores, etc", "anda todo mal, generalizado es el problema"). Engine must not leak tasks, streams must cancel responsively even when the LLM provider stalls, settings must tolerate BOM'd JSON, title-suggester must not 400 on valid provider config. Acceptance: clean shutdown produces zero `Task was destroyed but it is pending!` entries; pytest green; a stalled provider stream is cancellable within ~2s.
- **S2 — Adopt Meetily patterns** (user: "ok abstrae todo lo mencionado nosotros haremos lo mismo"). Meetily research: Engram obs #1596. Concretely: single-runtime engine (Rust + `ort`, same parakeet-tdt-0.6b-v3 int8 model), zero-loss transcription queue with verification, model download manager with exact-byte validation + HTTP Range resume + corruption repair, loudness/noise capture chain, provider hygiene (Ollama `reasoning_effort` retry, never log LLM bodies).
- **S3 — Architecture decision** (user chose "Electron + motor Rust (Recomendado)"): Electron UI + main process stay; the Python engine is replaced by a Rust binary speaking the same stdio JSON IPC contract, then evolved.
- **S4 — Preserve tid advantages** (assumption marked as requirement: existing differentiators keep working): streaming summaries (Vercel AI SDK v7 + AI Elements), SRT export, FTS search, dictation overlay, BYOK. Regression-guarded across the engine swap.
- **S5 — Remove Command Code provider** (user: "quiero que quite es el command ocde y eso"). The Command Code gateway (api.commandcode.ai) is removed from the engine's base-URL map, the desktop main-process provider factory, the renderer provider registry and its curated model list, and its tests become removal guards. Root cause of the historical title-suggester 400 was this gateway.

## Tasks

- T1 (S1, inline, DONE): stream emitters (`summarize_stream`, `chat_stream`): per-chunk stall timeout + cancel event checked even when provider never yields + graceful loop/thread teardown on shutdown. Evidence: tests/test_stream_lifecycle.py RED→GREEN (3 passed); full engine suite 270 passed; `shutdown_streams()` wired into engine/main.py exit path.
- T2 (S1, inline, DONE): `engine/settings/config.py` reads settings with `utf-8-sig` (BOM-tolerant). Evidence: RED test `test_settings_file_with_utf8_bom_loads_cleanly` → GREEN; settings suite 52 passed. Live settings.json verified BOM-free (the historical BOM crash came from an external write on 2026-08-22).
- T3 (S1+S5, inline, DONE): title-suggester 400 root cause = Command Code gateway (log evidence `https://api.commandcode.ai/provider/v1/chat/completions`, 2026-10-16); provider removed everywhere (enhancer.py, providers.ts, llmProviders.ts + tests as removal guards). Evidence: desktop vitest 17 passed; typecheck clean.
- T4 (S2+S3, inline): Rust engine scaffold: cargo workspace, `ort` + parakeet int8 load, WASAPI loopback capture, stdio JSON protocol mirroring current engine command/event contract.
- T5 (S2, inline): zero-loss transcription queue (atomic queued/completed counters + loss-detected event) + playback-sync timestamps.
- T6 (S2, inline): model manager: exact-bytes artifact validation, HTTP Range resume, corruption detection/delete/repair, cancel-with-cleanup.
- T7 (S2, inline): capture chain loudness/noise treatment (ebur128-style normalization + noise suppression equivalent).
- T8 (S2, inline): provider hygiene: Ollama `reasoning_effort:none` retry-once, strip reasoning, never log response bodies.
- T9 (S2, inline): UX adoption: import audio + re-transcribe ("Enhance"), onboarding flow, crash recovery of in-flight sessions.
- T10 (S4, inline): regression suite pinning existing behavior (streaming summaries, SRT, FTS, overlay, BYOK) across the engine swap.
- T11 (discovered, pending): pre-existing ESLint debt — 13 errors in 6 desktop UI files (ipc.ts, HistorySheet.tsx, settings-dialog.tsx, message.tsx, prompt-input.tsx, artifact.tsx) untouched by this feature; clean them up in a separate pass.

## Log

- L1 (2026-11-28) — user request verbatim: "revisa el estado actual de tid" → "esta super mal super inestable quiero que quite es el command ocde y eso" → "esta super inestable no funciona bien lleno de errores, etc ademas quiero ivnestigr meetily" → "mucho de lo que nosotros queriamos hacer" → "asi que aprendamos de meetily y mejoremos tid" → "ok abstrae todo lo mencionado nosotros haremos lo mismo, pls, anda todo mal, generalizado es el problema".
- L2 (2026-11-28) — Evidence: `AppData\Roaming\talkitdown\logs\engine.log` has 516 error lines, dominated by `asyncio: Task was destroyed but it is pending!` on `summarize-stream-*` / `chat-stream-*` daemon threads (2026-08-22), plus `json.decoder.JSONDecodeError: Unexpected UTF-8 BOM` and a title-suggester `400 Bad Request` (2026-10-16). `renderer-errors.log` only shows dev-mode CSP warnings. Logs end 2026-10-16. Meetily architecture map: Engram obs #1596. Anti-lesson noted: Meetily stores API keys plaintext — tid must not copy that.
- L3 (2026-11-28) — Decision: user chose "Electron + motor Rust (Recomendado)" over full Tauri rewrite and Python-only stabilization. Root-cause analysis: stream tasks die pending because daemon threads are killed at interpreter shutdown with in-flight streams, and cancel events are only checked between provider chunks, so a stalled provider hangs the stream unkillably.
- L4 (2026-11-28) — user instruction verbatim: "trabaja autonomo no me pidas nada". Standing instruction: work autonomously, do not ask; proceed through the task list reporting progress.
- L5 (2026-11-28) — T3 root cause closed: the title-suggester 400 came from the Command Code gateway the user asked to remove earlier ("quiero que quite es el command ocde y eso"). Removed provider from engine + desktop; tests now guard the absence. Note: pre-existing lint debt (13 errors, 6 UI files) discovered during check — logged as T11, out of this feature's scope.
- L4 (2026-11-28) — user instruction verbatim: "trabaja autonomo no me pidas nada". Standing instruction: work autonomously, do not ask; proceed through the task list reporting progress.
