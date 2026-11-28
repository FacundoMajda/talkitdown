"""EngineAPI — the one public class every client (TUI, CLI, Electron) talks to.

Thin orchestration wrapper over existing engine.* modules; no new business
logic beyond wiring.
"""
from __future__ import annotations

import asyncio
import logging
import os
import threading
import time
from pathlib import Path
from types import SimpleNamespace

from engine.api.engine_state import EngineState
from engine.locations import sessions_dir
from engine.storage.markdown_export import SessionData, SessionStore
from engine.storage.srt_export import generate_srt, sanitize_filename

logger = logging.getLogger(__name__)

# Shared defaults for start_transcription/start_dictation's buffer/overlap
# params -- not settings.json-backed (no one's asked to tune the windowing
# latency/accuracy tradeoff, and exposing it risks footguns like duplicate or
# dropped words on a too-short overlap), but the same literal was previously
# duplicated across both methods' signatures independently.
DEFAULT_BUFFER_DURATION = 5.0
DEFAULT_OVERLAP_DURATION = 2.0

# LLM stream lifecycle guards. Poll interval: how often the emitter
# re-checks the cancel event even when the provider has not produced a
# chunk. Stall timeout: how long a stream may go without ANY provider data
# before it self-terminates -- previously cancel was only checked between
# chunks, so a provider that hung mid-response wedged the stream forever,
# and daemon-killed runner threads at shutdown left the historical
# `Task was destroyed but it is pending!` spam in engine.log.
STREAM_POLL_INTERVAL = 0.25
STREAM_STALL_TIMEOUT = 60.0


class StreamCancelled(Exception):
    """Raised by _guarded_stream when the user cancelled the stream."""


class StreamStalled(Exception):
    """Raised by _guarded_stream when the provider stops producing data."""


async def _guarded_stream(agen, cancel_event, *, poll_interval=None, stall_timeout=None):
    """Iterate ``agen`` while staying responsive to ``cancel_event`` even
    when the provider never yields again, and self-terminating when the
    provider stalls longer than ``stall_timeout`` seconds.

    The provider is consumed by a dedicated task feeding an asyncio.Queue;
    the polling loop waits on that queue with a short timeout, so a hung
    provider cannot wedge the stream. Cancellation unwinds the provider
    generator properly (its cleanup runs) instead of leaving the task
    pending.
    """
    poll = STREAM_POLL_INTERVAL if poll_interval is None else poll_interval
    stall = STREAM_STALL_TIMEOUT if stall_timeout is None else stall_timeout
    q: asyncio.Queue = asyncio.Queue()

    async def _consume():
        try:
            async for chunk in agen:
                await q.put(("chunk", chunk))
            q.put_nowait(("done", None))
        except asyncio.CancelledError:
            raise
        except Exception as e:  # noqa: BLE001 -- forwarded to the polling loop
            q.put_nowait(("error", e))

    consumer = asyncio.create_task(_consume())
    loop = asyncio.get_running_loop()
    last_activity = loop.time()
    try:
        while True:
            try:
                kind, payload = await asyncio.wait_for(q.get(), timeout=poll)
            except asyncio.TimeoutError:
                if cancel_event.is_set():
                    raise StreamCancelled() from None
                if loop.time() - last_activity >= stall:
                    raise StreamStalled(f"no provider data for {stall:.0f}s")
                continue
            if kind == "error":
                raise payload
            if kind == "done":
                return
            last_activity = loop.time()
            yield payload
            if cancel_event.is_set():
                raise StreamCancelled() from None
    finally:
        if not consumer.done():
            consumer.cancel()
        try:
            await consumer
        except BaseException:  # noqa: BLE001 -- cancellation / provider cleanup races
            pass


class EngineAPI:
    """Public capability surface over storage, transcription, and summaries.

    Owns the one SessionStore/SessionDB for the process — every client (in-
    process like apps/tui, or out-of-process via engine/main.py) must read
    it off this instance (``engine.session_store`` / ``engine.db``) rather
    than opening a second connection to the same index.db. Two independent
    connections previously existed here (a prior version had EngineAPI open
    its own SessionDB while apps/tui opened a separate one via its own
    SessionStore) — harmless under SQLite's WAL mode, but it meant storage
    had no single owner and one of the two connections was never closed.
    """

    def __init__(self):
        """Open the session store and reset pipeline-thread state."""
        self.session_store = SessionStore(session_dir=sessions_dir())
        self._shutdown_event: threading.Event | None = None
        self._pipeline_thread: threading.Thread | None = None
        self._error: str | None = None
        self.device_name: str = ""
        # The current recording's session — created and auto-saved by every
        # start_transcription call, not just dictation. Before this, plain
        # Transcribe-mode recordings (no text injection) were never saved
        # anywhere: only start_dictation created a session and appended
        # FINAL_TRANSCRIPT lines to it. start_dictation now layers injection
        # on top of this same session instead of duplicating it.
        self._session_id: str | None = None
        self._persist_handler = None
        self._inject_handler = None
        self._audio_started_handler = None
        self._finalized_event: threading.Event | None = None
        # Guards every read/write of the fields above plus _state -- start(),
        # stop(), and the watchdog thread that detects a pipeline dying on
        # its own can all touch this state from different threads.
        self._lock = threading.RLock()
        self._state = EngineState.IDLE
        # session_ids for which stop_transcription() has already been
        # called. Both the explicit stop and the watchdog decide `crashed`
        # by checking this set, rather than by "whichever of us reached
        # _finalize() first" -- an explicit stop() and the pipeline thread
        # actually exiting happen at almost the same instant (the thread
        # only exits *because* shutdown_event got set), so which of the two
        # racing callers wins is not reliable; this makes the crashed/clean
        # distinction correct regardless of who wins that race.
        self._stop_requested_ids: set[str] = set()
        # Active streaming summaries — keyed by stream_id, each has a
        # threading.Event that, when set, signals the async emitter to
        # stop yielding chunks. Cooperative cancellation; the generator
        # checks the event between chunks.
        self._stream_cancel_events: dict[str, threading.Event] = {}
        # Runner threads for in-flight LLM streams (summarize/chat), tracked
        # so shutdown can join them instead of daemon-killing pending
        # event-loop tasks at interpreter exit.
        self._stream_threads: set[threading.Thread] = set()
        self._stream_threads_lock = threading.Lock()

    @property
    def db(self):
        """The single shared SessionDB instance — search()'s own backing store."""
        return self.session_store.db

    @property
    def error(self) -> str | None:
        """Public read of the last failure's message, if any -- stays
        readable even after the engine has already recovered back to IDLE,
        so the UI can show what went wrong alongside the recovered state."""
        return self._error

    @property
    def state(self) -> EngineState:
        """The engine's one authoritative lifecycle state. The UI's status
        should always be derived from this (via the AudioStarted/Recovering/
        Error events), never inferred solely from "the last button I
        clicked" -- a pipeline can end on its own, independent of any
        click, and the UI has to reflect that."""
        with self._lock:
            return self._state

    @property
    def is_running(self) -> bool:
        """Whether a recording is starting or in progress. Kept for existing
        callers (e.g. the hotkey toggle); prefer `state` for anything that
        needs to distinguish Starting/Recording/Recovering."""
        return self.state in (EngineState.STARTING, EngineState.RECORDING)

    def start_transcription(
        self,
        device=None,
        mic=False,
        loopback=True,
        mic_device=None,
        model_dir=None,
        buffer_duration=DEFAULT_BUFFER_DURATION,
        overlap_duration=DEFAULT_OVERLAP_DURATION,
        resume_session_id=None,
    ) -> bool:
        """Load the model synchronously, then run the pipeline in a daemon thread.

        Creates a session up front and auto-saves every finalized segment to
        it — every recording (Dictate or plain Transcribe) is persisted and
        shows up in history, whether or not it also types at the cursor.

        `resume_session_id`, if given, continues an existing session instead
        of starting a new one: new lines append after whatever's already
        there, and word_count/duration_sec (recomputed in full on every
        _finalize()) naturally grow to cover the whole session. `mic` is
        derived from the id's own prefix when resuming (ignoring whatever
        the caller passed) so a `dictate_...` id can't accidentally continue
        as a Transcribe capture or vice versa -- the prefix is the source of
        truth for which mode a session belongs to.

        `loopback` controls whether system audio (speakers/meeting/video) is
        captured at all; `mic` controls whether the microphone is. Both True
        mixes them (Transcribe's opt-in "also capture my mic"); mic-only,
        no-loopback (`start_dictation`'s case) never opens a system-audio
        stream in the first place — see run_pipeline's branching.

        Idempotent while already starting/recording (returns True, doesn't
        touch the in-progress session). A watchdog thread is spawned
        alongside the pipeline so that if it ever dies on its own -- a
        capture-thread exception, a wedged inference loop, anything --
        _finalize() still runs and the engine still lands back on IDLE,
        instead of staying "stuck" until the app is restarted.
        """
        from engine.events import bus, event_types
        from engine.transcription.pipeline import run_pipeline
        from engine.transcription.providers.parakeet import load_model

        with self._lock:
            if self._state in (EngineState.STARTING, EngineState.RECORDING):
                return True
            if self._state in (EngineState.STOPPING, EngineState.RECOVERING):
                self._error = f"Cannot start while {self._state.value.lower()} — try again shortly."
                return False
            self._state = EngineState.STARTING

        if resume_session_id is not None:
            existing = self.session_store.db.get_session(resume_session_id)
            if existing is None:
                self._error = "That session no longer exists."
                with self._lock:
                    self._state = EngineState.IDLE
                return False
            if resume_session_id.startswith("dictate_"):
                mic = True
            elif resume_session_id.startswith("transcribe_"):
                mic = False
            session_id = resume_session_id
            logger.info("SESSION_RESUMED session_id=%s mic=%s device=%s", session_id, mic, device)
        else:
            # Nanosecond resolution, not whole seconds: a crash-and-immediately-
            # restart (or two rapid manual start/stop cycles) can easily land
            # in the same second, and int(time.time())'s 1s resolution would
            # collide -- create_session()'s INSERT OR IGNORE would then reuse
            # the first session's row instead of making a new one, silently
            # merging two unrelated recordings into one.
            #
            # Prefixed by capture source (mic vs loopback), not just "dictation_"
            # for both -- Dictate (mic=True, hears you) and Transcribe (mic=False,
            # hears your speakers) are two distinct, unrelated features and must
            # be tellable apart in history, not just two labels over identical
            # session ids that give no hint which mode produced which entry.
            session_id = f"{'dictate' if mic else 'transcribe'}_{time.time_ns()}"
            logger.info("SESSION_CREATED session_id=%s mic=%s device=%s", session_id, mic, device)

        try:
            model = load_model(model_dir)
        except Exception:
            logger.exception("ERROR_MODEL_LOAD session_id=%s", session_id)
            self._error = "Failed to load the transcription model."
            with self._lock:
                self._state = EngineState.IDLE
            return False

        try:
            self.session_store.db.create_session(session_id=session_id)
        except Exception:
            logger.exception("ERROR_SESSION_CREATE session_id=%s", session_id)
            self._error = "Could not create a session for this recording."
            with self._lock:
                self._state = EngineState.IDLE
            return False

        def _on_final(data: dict | None) -> None:
            text = (data or {}).get("text", "").strip()
            if not text:
                return
            try:
                self.session_store.db.append_lines(
                    session_id,
                    [{
                        "start": data.get("start"), "end": data.get("end"), "text": text,
                        "type": "final", "source": data.get("source"),
                    }],
                )
            except Exception:
                logger.exception("ERROR_PERSIST_LINE session_id=%s — storage hiccup, recording continues", session_id)

        args = SimpleNamespace(
            device=device,
            mic=mic,
            loopback=loopback,
            mic_device=mic_device,
            model_dir=model_dir,
            buffer_duration=buffer_duration,
            overlap_duration=overlap_duration,
            session_id=session_id,
        )
        shutdown_event = threading.Event()
        finalized_event = threading.Event()
        with self._lock:
            self._shutdown_event = shutdown_event
            self._finalized_event = finalized_event
            self._error = None
            self._session_id = session_id
            self._persist_handler = _on_final
        bus.subscribe(event_types.FINAL_TRANSCRIPT, _on_final)

        def _on_audio_started(data: dict | None) -> None:
            if (data or {}).get("session_id") != session_id:
                return
            with self._lock:
                if self._session_id == session_id and self._state == EngineState.STARTING:
                    self._state = EngineState.RECORDING
                self._audio_started_handler = None
            logger.info("CAPTURE_STARTED session_id=%s", session_id)
            bus.unsubscribe(event_types.AUDIO_STARTED, _on_audio_started)

        with self._lock:
            self._audio_started_handler = _on_audio_started
        bus.subscribe(event_types.AUDIO_STARTED, _on_audio_started)

        logger.info("CAPTURE_STARTING session_id=%s", session_id)
        pipeline_thread = threading.Thread(
            target=run_pipeline,
            args=(args,),
            # Pass the model already loaded above — run_pipeline previously
            # reloaded it a second time on every single start_transcription
            # call (~4s wasted per Space press), despite a stale docstring
            # claiming the load was reused.
            kwargs={"shutdown_event": shutdown_event, "model": model},
            daemon=True,
        )
        with self._lock:
            self._pipeline_thread = pipeline_thread
        pipeline_thread.start()

        threading.Thread(
            target=self._watch_pipeline, args=(pipeline_thread, session_id), daemon=True,
            name=f"pipeline-watchdog-{session_id}",
        ).start()

        def _pick_device_name() -> None:
            import time as _time
            for _ in range(50):
                _time.sleep(0.1)
                name = getattr(args, "device_name", "")
                if name:
                    self.device_name = name
                    return
        threading.Thread(target=_pick_device_name, daemon=True).start()

        return True

    def _watch_pipeline(self, pipeline_thread: threading.Thread, session_id: str) -> None:
        """Waits for the pipeline thread to end, however that happens, then
        runs _finalize() -- the *only* place that calls it, so there is no
        "whoever gets there first" race with stop_transcription() (an
        earlier version had stop_transcription() also call _finalize()
        directly, which could return to its own caller before this thread's
        _finalize() call had actually finished end_session() -- a real,
        reproduced race, not a hypothetical one). stop_transcription()
        instead just requests the stop and waits on _finalized_event for
        this to actually complete.
        """
        pipeline_thread.join()
        with self._lock:
            if self._session_id != session_id:
                return  # superseded by a newer session somehow; nothing to finalize
            was_requested = session_id in self._stop_requested_ids
            finalized_event = self._finalized_event
        if not was_requested:
            logger.warning(
                "SESSION_ENDED_WITHOUT_STOP session_id=%s — pipeline thread ended on its own, recovering",
                session_id,
            )
        try:
            self._finalize(session_id, crashed=not was_requested)
        finally:
            if finalized_event is not None:
                finalized_event.set()

    def _finalize(self, session_id: str, crashed: bool) -> None:
        """The one place a session's bookkeeping gets torn down — reachable
        both from an explicit stop_transcription() and from the watchdog
        noticing an unrequested end. Idempotent: whichever caller gets here
        first (checked-and-cleared under the lock) does the real work; a
        second call for the same session_id is a safe no-op, so calling
        stop()/cleanup() multiple times, or racing stop() against the
        watchdog, can never double-run this or raise."""
        from engine.events import bus, event_types

        with self._lock:
            if self._session_id != session_id:
                return
            self._state = EngineState.RECOVERING if crashed else EngineState.STOPPING
            persist_handler, inject_handler = self._persist_handler, self._inject_handler
            audio_started_handler = self._audio_started_handler
            self._persist_handler = None
            self._inject_handler = None
            self._audio_started_handler = None
            self._session_id = None
            self._pipeline_thread = None
            self._shutdown_event = None
            self._stop_requested_ids.discard(session_id)

        # Defensive: normally this already unsubscribed itself the moment
        # AUDIO_STARTED fired. Only still set here if that never happened
        # (a stub pipeline in tests, or a crash before the pipeline thread
        # got that far) -- without this, that handler would stay subscribed
        # forever, a real handler leak on every such case.
        if audio_started_handler is not None:
            bus.unsubscribe(event_types.AUDIO_STARTED, audio_started_handler)
        if persist_handler is not None:
            bus.unsubscribe(event_types.FINAL_TRANSCRIPT, persist_handler)
        if inject_handler is not None:
            bus.unsubscribe(event_types.FINAL_TRANSCRIPT, inject_handler)

        try:
            # end_session's word_count/duration_sec default to 0 -- without
            # computing real values here, every session (including ones with
            # a full real transcript) permanently shows word_count=0 in the
            # sessions table, indistinguishable from an empty test session.
            row = self.session_store.db.get_session(session_id)
            lines = self.session_store.db.get_transcript(session_id)
            word_count = sum(len(line["text"].split()) for line in lines)
            duration_sec = (time.time() - row.started_at) if row else 0.0
            self.session_store.db.end_session(
                session_id, duration_sec=duration_sec, word_count=word_count,
            )
            logger.info("RESOURCES_RELEASED session_id=%s", session_id)
        except Exception:
            logger.exception("ERROR_END_SESSION session_id=%s", session_id)
            lines = []

        # 0.5.4: auto-title via LLM (best-effort, never blocks RECORDING_STOPPED).
        # Runs on a worker thread so the watchdog returns to IDLE immediately;
        # the renderer refreshes history on TITLE_UPDATED, not on this call.
        # The title suggester is fully fault-tolerant: any failure (no
        # provider, no key, timeout, empty lines) returns None and we move on.
        if lines and not crashed:
            try:
                import threading
                from engine.summaries.title_suggester import suggest_title

                def _maybe_suggest_title() -> None:
                    try:
                        title = suggest_title(
                            (line.get("text", "") for line in lines),
                        )
                        if not title:
                            return
                        self.session_store.db.update_session_meta(
                            session_id, title=title, is_auto_title=True
                        )
                        bus.publish(
                            event_types.TITLE_UPDATED,
                            {"session_id": session_id, "title": title},
                        )
                        logger.info(
                            "AUTO_TITLE_APPLIED session_id=%s title=%r",
                            session_id, title,
                        )
                    except Exception:  # noqa: BLE001
                        logger.exception(
                            "AUTO_TITLE_FAILED session_id=%s", session_id
                        )

                threading.Thread(
                    target=_maybe_suggest_title,
                    name=f"title-suggester-{session_id}",
                    daemon=True,
                ).start()
            except Exception:  # noqa: BLE001
                logger.exception(
                    "AUTO_TITLE_LAUNCH_FAILED session_id=%s", session_id
                )

        if crashed:
            self._error = self._error or "Recording stopped unexpectedly."
            logger.error("SESSION_FAILED session_id=%s reason=%s", session_id, self._error)
            bus.publish(event_types.ERROR, {"message": self._error, "session_id": session_id})
        else:
            logger.info("SESSION_COMPLETED session_id=%s", session_id)

        with self._lock:
            self._state = EngineState.IDLE
        bus.publish(event_types.RECORDING_STOPPED, {"session_id": session_id})
        logger.info("ENGINE_READY session_id=%s", session_id)

    def stop_transcription(self) -> None:
        """Signal shutdown and wait for the watchdog thread to actually
        finish tearing the session down. Idempotent no-op if nothing is
        running or starting.

        Deliberately does *not* call _finalize() itself -- only the
        watchdog thread (_watch_pipeline) does, so there is exactly one
        caller and no race over who reaches it first. This just requests
        the stop and blocks on _finalized_event, so that by the time this
        returns, cleanup (end_session, unsubscribing handlers, state back
        to IDLE) has genuinely already happened, not just been requested.
        """
        with self._lock:
            if self._state == EngineState.IDLE:
                return
            session_id = self._session_id
            shutdown_event = self._shutdown_event
            finalized_event = self._finalized_event
            self._state = EngineState.STOPPING
            if session_id is not None:
                self._stop_requested_ids.add(session_id)

        logger.info("STOP_REQUESTED session_id=%s", session_id)
        if shutdown_event is not None:
            shutdown_event.set()

        if session_id is not None and finalized_event is not None:
            if not finalized_event.wait(timeout=10.0):
                logger.error(
                    "STOP_TIMEOUT session_id=%s — watchdog didn't finish within 10s", session_id,
                )
        else:
            # Failed during STARTING, before a session/thread/watchdog ever existed.
            with self._lock:
                self._state = EngineState.IDLE

    def search(self, query: str, limit: int = 50):
        """Full-text search across all sessions via the SQLite index."""
        return self.db.search(query, limit=limit)

    def get_transcript(self, session_id: str) -> list[dict]:
        """Full transcript lines for one session — what "open" a history
        entry needs, since search()/list_sessions() only return previews."""
        return self.db.get_transcript(session_id)

    def delete_session(self, session_id: str) -> None:
        """Permanently delete a session (transcript lines, FTS index, and
        its Markdown export file, if any)."""
        self.db.delete_session(session_id)

    def rename_session(self, session_id: str, title: str) -> None:
        """Set a session's display title."""
        self.db.update_session_meta(session_id, title=title)

    def export_session(self, session_id: str) -> str:
        """Write (or overwrite) the Markdown export for an existing session,
        returning the file path as a string. Raises ValueError if the
        session doesn't exist."""
        row = self.db.get_session(session_id)
        if row is None:
            raise ValueError(f"No such session: {session_id!r}")

        transcript = [
            {"start": line.get("start_sec"), "text": line.get("text", ""), "source": line.get("source")}
            for line in self.db.get_transcript(session_id)
        ]
        device_index = int(row.device) if row.device and row.device.isdigit() else None
        data = SessionData(
            date=row.started_iso,
            started_at=row.started_iso,
            ended_at=row.ended_iso or "",
            duration_sec=row.duration_sec,
            word_count=row.word_count,
            line_count=len(transcript),
            model=row.model or "",
            device_index=device_index,
            transcript=transcript,
            notes=row.notes or "",
            enhanced=row.enhanced,
        )
        path = self.session_store.save(data, session_id=session_id)
        self._maybe_export_to_obsidian(path)
        return str(path)

    def export_session_srt(self, session_id: str) -> str:
        """Write an SRT subtitle file for an existing session, returning the
        file path as a string. The file is written into the sessions dir,
        named after the session's title (sanitized, falling back to the
        session id when untitled).

        Raises ValueError if the session doesn't exist or contains no timed
        transcript segments -- SRT without timestamps is useless to an editor.
        """
        row = self.db.get_session(session_id)
        if row is None:
            raise ValueError(f"No such session: {session_id!r}")

        transcript = self.db.get_transcript(session_id)
        content = generate_srt(transcript)

        title = (row.title or "").strip()
        base = sanitize_filename(title) if title else sanitize_filename(row.id)
        srt_path = self.session_store.session_dir / f"{base}.srt"
        srt_path.write_text(content, encoding="utf-8")
        logger.info("SRT_EXPORTED session_id=%s path=%s", session_id, srt_path)
        return str(srt_path)

    def _maybe_export_to_obsidian(self, md_path: Path) -> None:
        """Best-effort copy of an already-written session export into the
        user's configured Obsidian vault. Obsidian is a secondary,
        optional destination -- a failure here (vault disconnected, bad
        path, permission error) must never raise, never touch the local
        session, and only ever surface as a non-blocking warning."""
        from engine.events import bus, event_types
        from engine.settings.config import get_settings
        from engine.storage.markdown_export import export_to_obsidian

        settings = get_settings()
        if not settings.get("obsidian_enabled") or not settings.get("obsidian_vault_path"):
            return
        try:
            export_to_obsidian(
                md_path,
                settings["obsidian_vault_path"],
                settings.get("obsidian_output_folder", "Inbox/talkitdown"),
            )
        except Exception:
            logger.exception("ERROR_OBSIDIAN_EXPORT md_path=%s", md_path)
            bus.publish(
                event_types.ERROR,
                {"message": "Session saved locally, but couldn't export to Obsidian."},
            )

    def summarize(self, transcript: str, notes: str = "") -> str:
        """Clean up a transcript through the configured LLM provider."""
        from engine.summaries.enhancer import get_provider

        return get_provider().enhance(transcript, notes)

    def summarize_structured(
        self,
        transcript: str,
        notes: str = "",
        template_id: str = "clean",
        custom_template: dict | None = None,
    ) -> dict:
        """Run a template-aware enhance and return a structured result.

        Output shape (always present):
          {"text": str, "json": dict|None, "format": "markdown"|"json",
           "template_id": str}

        Falls back to {"text": transcript, "json": None, "format":
        "markdown", "template_id": template_id} on any failure (missing
        key, timeout, parse error, etc) so the renderer can degrade
        gracefully.
        """
        from engine.summaries.enhancer import get_provider

        try:
            return get_provider().enhance_structured(
                transcript, notes, template_id, custom_template
            )
        except Exception as e:  # noqa: BLE001
            logger.exception("summarize_structured failed: %s", e)
            return {
                "text": transcript,
                "json": None,
                "format": "markdown",
                "template_id": template_id,
            }

    def list_templates(self) -> list[dict]:
        """Return the 4 built-in templates as a JSON-serializable list.
        Custom templates live in settings.json and are read separately by
        the renderer via get_settings()."""
        from engine.summaries.templates import BUILTIN_TEMPLATES

        return [
            {
                "id": t.id,
                "label": t.label,
                "description": t.description,
                "output_format": t.output_format,
                "system_prompt": t.system_prompt,
                "user_instructions": t.user_instructions,
                "max_output_tokens": t.max_output_tokens,
                "built_in": True,
            }
            for t in BUILTIN_TEMPLATES.values()
        ]

    def summarize_stream(
        self,
        stream_id: str,
        transcript: str,
        notes: str = "",
        template_id: str = "clean",
        custom_template: dict | None = None,
    ) -> dict:
        """Stream a template-aware enhance to the renderer. Publishes one or
        more SUMMARIZE_STREAM events with payload {stream_id, delta, done,
        template_id} as text arrives. Returns a final structured result once
        the stream completes. Cancellation is cooperative: a future cancel
        command could short-circuit the loop.

        The actual transport uses `bus.publish` which the main process
        forwards to the renderer as a normal EngineEvent. This keeps the
        IPC plumbing simple -- same channel, just a new event type.
        """
        import asyncio
        from engine.events import bus, event_types
        from engine.summaries.enhancer import get_provider

        template = __import__(
            "engine.summaries.templates", fromlist=["resolve_template"]
        ).resolve_template(template_id, custom_template)
        messages, max_tokens = __import__(
            "engine.summaries.templates", fromlist=["build_messages"]
        ).build_messages(template, transcript, notes)

        async def _emit() -> dict:
            try:
                provider = get_provider()
            except Exception as e:  # noqa: BLE001
                logger.warning("provider init failed in stream: %s", e)
                bus.publish(
                    event_types.SUMMARIZE_STREAM,
                    {
                        "stream_id": stream_id,
                        "delta": "",
                        "done": True,
                        "template_id": template.id,
                        "error": str(e),
                    },
                )
                return {"text": transcript, "json": None, "format": "markdown", "template_id": template.id}

            accumulated = ""
            # Register the cancel event for this stream
            cancel_event = threading.Event()
            self._stream_cancel_events[stream_id] = cancel_event
            try:
                if hasattr(provider, "enhance_stream_async"):
                    agen = provider.enhance_stream_async(messages, max_tokens=max_tokens)
                    try:
                        async for chunk in _guarded_stream(agen, cancel_event):
                            accumulated += chunk
                            bus.publish(
                                event_types.SUMMARIZE_STREAM,
                                {
                                    "stream_id": stream_id,
                                    "delta": chunk,
                                    "done": False,
                                    "template_id": template.id,
                                },
                            )
                    except StreamCancelled:
                        logger.info("stream %s cancelled by user", stream_id)
                        bus.publish(
                            event_types.SUMMARIZE_STREAM,
                            {
                                "stream_id": stream_id,
                                "delta": "",
                                "done": True,
                                "template_id": template.id,
                                "error": "cancelled",
                            },
                        )
                        provider.close()
                        return {"text": accumulated, "json": None, "format": "markdown", "template_id": template.id}
                    except StreamStalled as e:
                        logger.warning("stream %s stalled: %s", stream_id, e)
                        bus.publish(
                            event_types.SUMMARIZE_STREAM,
                            {
                                "stream_id": stream_id,
                                "delta": "",
                                "done": True,
                                "template_id": template.id,
                                "error": f"provider stalled ({e})",
                            },
                        )
                        provider.close()
                        return {"text": accumulated, "json": None, "format": "markdown", "template_id": template.id}
                else:
                    # Provider without async streaming (e.g. Ollama). Emit the
                    # full result as a single chunk so the renderer still
                    # animates from "thinking" to "done".
                    structured = provider.enhance_structured(
                        transcript, notes, template_id, custom_template
                    )
                    text = structured.get("text", transcript)
                    bus.publish(
                        event_types.SUMMARIZE_STREAM,
                        {
                            "stream_id": stream_id,
                            "delta": text,
                            "done": True,
                            "template_id": template.id,
                            "json": structured.get("json"),
                            "format": structured.get("format", "markdown"),
                        },
                    )
                    provider.close()
                    return structured

                # Final structured parse (best-effort)
                from engine.summaries.enhancer import _safe_parse_json

                final = {
                    "text": accumulated,
                    "json": _safe_parse_json(accumulated) if template.output_format == "json" else None,
                    "format": template.output_format,
                    "template_id": template.id,
                }
                bus.publish(
                    event_types.SUMMARIZE_STREAM,
                    {
                        "stream_id": stream_id,
                        "delta": "",
                        "done": True,
                        "template_id": template.id,
                        "json": final["json"],
                        "format": final["format"],
                    },
                )
                provider.close()
                return final
            except Exception as e:  # noqa: BLE001
                logger.warning("stream failed: %s", e)
                bus.publish(
                    event_types.SUMMARIZE_STREAM,
                    {
                        "stream_id": stream_id,
                        "delta": "",
                        "done": True,
                        "template_id": template.id,
                        "error": str(e),
                    },
                )
                return {"text": accumulated or transcript, "json": None, "format": "markdown", "template_id": template.id}
            finally:
                # Clean up the cancel event when the stream ends (normal or error)
                self._stream_cancel_events.pop(stream_id, None)

        # Run the async emitter in a worker thread; this method returns
        # immediately so the IPC channel can serve other commands.
        try:
            loop = asyncio.new_event_loop()
        except RuntimeError:
            loop = asyncio.new_event_loop()

        def _runner():
            try:
                loop.run_until_complete(_emit())
            finally:
                loop.close()
                with self._stream_threads_lock:
                    self._stream_threads.discard(runner)

        runner = threading.Thread(target=_runner, name=f"summarize-stream-{stream_id}", daemon=True)
        with self._stream_threads_lock:
            self._stream_threads.add(runner)
        runner.start()

        # Return an immediate ack so the renderer knows the stream started.
        return {"stream_id": stream_id, "started": True, "template_id": template.id}

    def cancel_summarize(self, stream_id: str) -> dict:
        """Cancel an in-flight streaming summary by setting its cancel event.

        The running async generator checks this event between chunks and
        stops early if set. Returns immediately; the stream will publish
        a final "done" event with error="cancelled" when it actually stops.
        """
        cancel = self._stream_cancel_events.get(stream_id)
        if cancel is None:
            return {"cancelled": False, "reason": "stream not found or already finished"}
        cancel.set()
        return {"cancelled": True, "stream_id": stream_id}

    def shutdown_streams(self, timeout: float = 3.0) -> int:
        """Cancel every in-flight LLM stream and wait for its runner thread
        to exit, so process shutdown never leaves pending event-loop tasks
        behind (the historical `Task was destroyed but it is pending!`
        engine.log spam). Returns how many runner threads exited in time.
        """
        for cancel in list(self._stream_cancel_events.values()):
            cancel.set()
        with self._stream_threads_lock:
            threads = list(self._stream_threads)
        deadline = time.monotonic() + timeout
        exited = 0
        for t in threads:
            t.join(max(0.05, deadline - time.monotonic()))
            if not t.is_alive():
                exited += 1
        return exited

    def chat_stream(
        self,
        stream_id: str,
        transcript: str,
        question: str,
        history: list[dict] | None = None,
    ) -> dict:
        """Chat about a transcript. Streams the answer via SUMMARIZE_STREAM
        events (reuses the same plumbing — stream_id distinguishes them).

        The question is answered in context of the transcript. Previous
        chat history can be passed to maintain conversation context.
        """
        import asyncio
        import threading
        from engine.events import bus, event_types
        from engine.summaries.enhancer import get_provider

        # Build messages with transcript as context
        messages = [
            {
                "role": "system",
                "content": (
                    "You are a helpful assistant that answers questions about a transcript. "
                    "The transcript is provided below. Answer the user's questions based "
                    "ONLY on the content of the transcript. If the transcript doesn't "
                    "contain enough information to answer, say so. Be concise and direct. "
                    "When you reference something from the transcript, quote the relevant "
                    "part.\n\n"
                    f"Transcript:\n{transcript}"
                ),
            },
        ]
        # Add chat history if provided
        if history:
            for msg in history:
                if isinstance(msg, dict) and "role" in msg and "content" in msg:
                    messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": question})

        async def _emit() -> dict:
            try:
                provider = get_provider()
            except Exception as e:  # noqa: BLE001
                logger.warning("provider init failed in chat: %s", e)
                bus.publish(
                    event_types.SUMMARIZE_STREAM,
                    {"stream_id": stream_id, "delta": "", "done": True, "error": str(e)},
                )
                return {"text": "", "error": str(e)}

            accumulated = ""
            cancel_event = threading.Event()
            self._stream_cancel_events[stream_id] = cancel_event
            try:
                if hasattr(provider, "enhance_stream_async"):
                    agen = provider.enhance_stream_async(messages, max_tokens=2000)
                    try:
                        async for chunk in _guarded_stream(agen, cancel_event):
                            accumulated += chunk
                            bus.publish(
                                event_types.SUMMARIZE_STREAM,
                                {"stream_id": stream_id, "delta": chunk, "done": False},
                            )
                    except StreamCancelled:
                        bus.publish(
                            event_types.SUMMARIZE_STREAM,
                            {"stream_id": stream_id, "delta": "", "done": True, "error": "cancelled"},
                        )
                        provider.close()
                        return {"text": accumulated, "cancelled": True}
                    except StreamStalled as e:
                        logger.warning("chat stream %s stalled: %s", stream_id, e)
                        bus.publish(
                            event_types.SUMMARIZE_STREAM,
                            {"stream_id": stream_id, "delta": "", "done": True, "error": f"provider stalled ({e})"},
                        )
                        provider.close()
                        return {"text": accumulated, "error": f"provider stalled ({e})"}
                else:
                    # Non-streaming provider
                    raw = provider._chat_raw(messages, max_tokens=2000, temperature=0.3)
                    accumulated = raw
                    bus.publish(
                        event_types.SUMMARIZE_STREAM,
                        {"stream_id": stream_id, "delta": raw, "done": True},
                    )
                    provider.close()
                    return {"text": raw}

                bus.publish(
                    event_types.SUMMARIZE_STREAM,
                    {"stream_id": stream_id, "delta": "", "done": True},
                )
                provider.close()
                return {"text": accumulated}
            except Exception as e:  # noqa: BLE001
                logger.warning("chat stream failed: %s", e)
                bus.publish(
                    event_types.SUMMARIZE_STREAM,
                    {"stream_id": stream_id, "delta": "", "done": True, "error": str(e)},
                )
                return {"text": accumulated or "", "error": str(e)}
            finally:
                self._stream_cancel_events.pop(stream_id, None)

        try:
            loop = asyncio.new_event_loop()
        except RuntimeError:
            loop = asyncio.new_event_loop()

        def _runner():
            try:
                loop.run_until_complete(_emit())
            finally:
                loop.close()
                with self._stream_threads_lock:
                    self._stream_threads.discard(runner)

        runner = threading.Thread(target=_runner, name=f"chat-stream-{stream_id}", daemon=True)
        with self._stream_threads_lock:
            self._stream_threads.add(runner)
        runner.start()
        return {"stream_id": stream_id, "started": True}

    def set_llm_api_key(self, key: str) -> dict:
        """Receive the plaintext API key from the desktop app. The key is
        set as an in-memory env var so subsequent get_settings() and
        get_provider() calls use it without persisting it to settings.json.

        IMPORTANT: this command travels over the local subprocess IPC
        channel (stdin/stdout) only. The desktop app decrypts from
        safeStorage and forwards the plaintext over this channel; it is
        never written to settings.json.
        """
        import os
        from engine.settings.config import get_settings

        os.environ["TALKITDOWN_LLM_API_KEY"] = key or ""
        # Also re-seed the OPENAI_API_KEY fallback for legacy code paths.
        os.environ["OPENAI_API_KEY"] = key or ""
        return get_settings()

    def check_llm_provider(self) -> dict:
        """Fast reachability check for the configured LLM provider -- see
        enhancer.check_provider_reachable's own docstring for why this is
        a separate, cheap call rather than just calling summarize()."""
        from engine.summaries.enhancer import check_provider_reachable

        return check_provider_reachable()

    def check_llm_health(self) -> dict:
        """Real health probe: distinguishes reachable+ok from
        reachable+bad-key, 404 endpoint, 429 rate-limited, etc."""
        from engine.summaries.enhancer import check_provider_health

        return check_provider_health()

    def get_settings(self) -> dict:
        """Return the resolved LLM settings (settings.json > env > defaults)."""
        from engine.settings.config import get_settings

        return get_settings()

    def set_settings(self, **kwargs) -> dict:
        """Persist LLM setting overrides to settings.json."""
        from engine.events import bus, event_types
        from engine.settings.config import set_settings

        settings = set_settings(**kwargs)
        bus.publish(event_types.SETTINGS_CHANGED, settings)
        return settings

    def list_devices(self) -> list[dict]:
        """List available WASAPI loopback devices (index/name/channels/sample_rate)."""
        from engine.audio.capture import list_loopback_devices

        return list_loopback_devices()

    def list_input_devices(self) -> list[dict]:
        """List available microphone (non-loopback) input devices — Dictate's
        device picker, the mic counterpart to list_devices()'s loopback list."""
        from engine.audio.capture import list_input_devices

        return list_input_devices()

    def list_llm_models(self) -> list[dict]:
        """Fetch available LLM models from the configured provider's /models
        endpoint (OpenAI-compatible). Returns a list of {id, name} dicts.
        Falls back to an empty list if the provider doesn't support /models
        or the request fails."""
        import httpx
        from engine.settings.config import get_settings

        settings = get_settings()
        name = (settings.get("llm_provider") or "").lower()
        base_url = settings.get("llm_base_url") or _KNOWN_BASE_URLS.get(name, "")
        api_key = os.environ.get("TALKITDOWN_LLM_API_KEY", "")

        if not base_url:
            return []

        # Ollama uses /api/tags instead of /v1/models
        if name == "ollama":
            try:
                resp = httpx.get(f"{base_url.rstrip('/')}/api/tags", timeout=5.0)
                resp.raise_for_status()
                data = resp.json()
                return [{"id": m["name"], "name": m["name"]} for m in data.get("models", [])]
            except Exception:
                return []

        # OpenAI-compatible providers: GET /v1/models
        models_url = f"{base_url.rstrip('/')}/models"
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        try:
            resp = httpx.get(models_url, headers=headers, timeout=5.0)
            resp.raise_for_status()
            data = resp.json()
            models = data.get("data", [])
            result = []
            for m in models:
                mid = m.get("id", "")
                if mid:
                    result.append({"id": mid, "name": mid})
            return result
        except Exception as e:
            logger.debug("list_llm_models failed for %s: %s", name, e)
            return []

    def list_models(self) -> list[dict]:
        """List known transcription models and whether each is already cached locally."""
        from engine.transcription.providers import parakeet

        mp = Path(parakeet.model_dir())
        cached = mp.exists() and any(mp.glob("*.onnx"))
        return [{"name": "parakeet-tdt-0.6b-v3", "provider": "parakeet", "cached": cached}]

    def download_model(self, name: str = "parakeet-tdt-0.6b-v3") -> None:
        """Download (if missing) and load the named model — only parakeet exists today."""
        if name != "parakeet-tdt-0.6b-v3":
            raise ValueError(f"Unknown model: {name!r}")

        from engine.transcription.providers.parakeet import load_model

        load_model()

    def start_dictation(
        self,
        device=None,
        mic=True,
        mic_device=None,
        model_dir=None,
        buffer_duration=DEFAULT_BUFFER_DURATION,
        overlap_duration=DEFAULT_OVERLAP_DURATION,
        resume_session_id=None,
    ) -> bool:
        """Start transcription and additionally type each finalized segment at
        the cursor — this is the "speak, text appears where your cursor is,
        it's saved automatically" product flow. Session creation and
        auto-save are already handled by start_transcription; this only
        layers the injection side effect on top of it.

        Dictate is always mic-only: `mic`/`device` are accepted (existing
        callers already pass them) but ignored — loopback is forced off
        unconditionally, so a system-audio stream is never opened for this
        mode, not even by mistake. `mic_device`, unlike those two, IS used —
        it picks which real microphone to record from (see
        engine.audio.capture.list_input_devices); None means whatever
        Windows' own default recording device currently is.

        No-op (returns True) if dictation is already running.
        """
        from engine.dictation import injector
        from engine.events import bus, event_types
        from engine.settings.config import get_settings

        if self._inject_handler is not None:
            return True

        # Resolved once per dictation session, not per finalized segment --
        # clipboard_only's whole point is cutting per-segment latency, so
        # re-reading and re-parsing settings.json from disk on every single
        # one defeats that. A mid-session change in Settings takes effect
        # on the next start, same as most other settings already require.
        clipboard_only = get_settings().get("dictation_paste_mode") == "clipboard_only"

        def _inject(data: dict | None) -> None:
            text = (data or {}).get("text", "").strip()
            if not text:
                return
            try:
                injector.type_text(text + " ", clipboard_only=clipboard_only)
            except injector.ClipboardFallbackUsed as exc:
                if clipboard_only:
                    # Deliberate, not a fallback -- the user chose "always
                    # copy to clipboard" in Settings, so this isn't an
                    # error condition worth interrupting them with on
                    # every single transcribed line.
                    logger.info("INJECT_CLIPBOARD_ONLY session_id=%s", self._session_id)
                else:
                    # Not a dead end: the text is on the clipboard and the
                    # user's own Ctrl+V still works even though our SendInput
                    # call didn't (typically an elevated foreground window).
                    logger.warning("INJECT_FELL_BACK_TO_CLIPBOARD session_id=%s detail=%s", self._session_id, exc)
                    self._error = str(exc)
                    bus.publish(event_types.ERROR, {"message": self._error, "session_id": self._session_id})
            except Exception as exc:
                logger.exception("ERROR_INJECT session_id=%s", self._session_id)
                self._error = f"Text injection failed: {exc}"
                bus.publish(event_types.ERROR, {"message": self._error, "session_id": self._session_id})

        ok = self.start_transcription(
            device=device, mic=True, loopback=False, mic_device=mic_device, model_dir=model_dir,
            buffer_duration=buffer_duration, overlap_duration=overlap_duration,
            resume_session_id=resume_session_id,
        )
        if not ok:
            return False

        self._inject_handler = _inject
        bus.subscribe(event_types.FINAL_TRANSCRIPT, _inject)
        return True

    def stop_dictation(self) -> None:
        """Unsubscribe the injector, then stop transcription (which closes
        out the session)."""
        from engine.events import bus, event_types

        if self._inject_handler is not None:
            bus.unsubscribe(event_types.FINAL_TRANSCRIPT, self._inject_handler)
            self._inject_handler = None

        self.stop_transcription()

    def transcribe_file(self, path):
        """Not implemented yet — batch file transcription is future work (migration plan 'out of scope')."""
        raise NotImplementedError(
            "transcribe_file is not implemented yet — see the architecture "
            "migration plan's 'out of scope' section (batch transcription is "
            "future work, not a regression)"
        )
