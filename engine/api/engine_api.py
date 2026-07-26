"""EngineAPI — the one public class every client (TUI, CLI, Electron) talks to.

Thin orchestration wrapper over existing engine.* modules; no new business
logic beyond wiring.
"""
from __future__ import annotations

import threading
import time
from pathlib import Path
from types import SimpleNamespace

from engine.locations import sessions_dir
from engine.storage.markdown_export import SessionData, SessionStore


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
        self._dictation_session_id: str | None = None
        self._dictation_handler = None

    @property
    def db(self):
        """The single shared SessionDB instance — search()'s own backing store."""
        return self.session_store.db

    @property
    def error(self) -> str | None:
        """Public read of the last start_transcription() failure, if any."""
        return self._error

    @property
    def is_running(self) -> bool:
        """Whether a transcription pipeline thread is currently alive."""
        return self._pipeline_thread is not None and self._pipeline_thread.is_alive()

    def start_transcription(
        self,
        device=None,
        mic=False,
        model_dir=None,
        buffer_duration=5.0,
        overlap_duration=2.0,
    ) -> bool:
        """Load the model synchronously, then run the pipeline in a daemon thread."""
        from engine.transcription.pipeline import run_pipeline
        from engine.transcription.providers.parakeet import load_model

        try:
            model = load_model(model_dir)
        except Exception as exc:
            self._error = f"Failed to load model: {exc}"
            return False

        args = SimpleNamespace(
            device=device,
            mic=mic,
            model_dir=model_dir,
            buffer_duration=buffer_duration,
            overlap_duration=overlap_duration,
        )
        self._shutdown_event = threading.Event()
        self._error = None
        self._pipeline_thread = threading.Thread(
            target=run_pipeline,
            args=(args,),
            # Pass the model already loaded above — run_pipeline previously
            # reloaded it a second time on every single start_transcription
            # call (~4s wasted per Space press), despite a stale docstring
            # claiming the load was reused.
            kwargs={"shutdown_event": self._shutdown_event, "model": model},
            daemon=True,
        )
        self._pipeline_thread.start()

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

    def stop_transcription(self) -> None:
        """Signal shutdown and join the pipeline thread (no-op if none is running)."""
        if self._shutdown_event is not None:
            self._shutdown_event.set()
        if self._pipeline_thread is not None and self._pipeline_thread.is_alive():
            self._pipeline_thread.join(timeout=5.0)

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
            {"start": line.get("start_sec"), "text": line.get("text", "")}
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
        return str(path)

    def summarize(self, transcript: str, notes: str = "") -> str:
        """Clean up a transcript through the configured LLM provider."""
        from engine.summaries.enhancer import get_provider

        return get_provider().enhance(transcript, notes)

    def get_settings(self) -> dict:
        """Return the resolved LLM settings (settings.json > env > defaults)."""
        from engine.settings.config import get_settings

        return get_settings()

    def set_settings(self, **kwargs) -> dict:
        """Persist LLM setting overrides to settings.json."""
        from engine.settings.config import set_settings

        return set_settings(**kwargs)

    def list_devices(self) -> list[dict]:
        """List available WASAPI loopback devices (index/name/channels/sample_rate)."""
        from engine.audio.capture import list_loopback_devices

        return list_loopback_devices()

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
        mic=False,
        model_dir=None,
        buffer_duration=5.0,
        overlap_duration=2.0,
    ) -> bool:
        """Start transcription; type each finalized segment at the cursor and
        auto-save it to a new session — this is the "speak, text appears
        where your cursor is, it's saved automatically" product flow.

        No-op (returns True) if dictation is already running.
        """
        from engine.dictation import injector
        from engine.events import bus, event_types

        if self._dictation_handler is not None:
            return True

        session_id = f"dictation_{int(time.time())}"
        try:
            self.session_store.db.create_session(session_id=session_id)
        except Exception as exc:
            self._error = f"Could not create dictation session: {exc}"
            return False

        def _on_final(data: dict | None) -> None:
            text = (data or {}).get("text", "").strip()
            if not text:
                return
            try:
                injector.type_text(text + " ")
            except Exception as exc:
                self._error = f"Text injection failed: {exc}"
                bus.publish(event_types.ERROR, {"message": self._error})
            try:
                self.session_store.db.append_lines(
                    session_id,
                    [{"start": data.get("start"), "end": data.get("end"), "text": text, "type": "final"}],
                )
            except Exception:
                pass  # storage hiccup shouldn't interrupt live dictation

        ok = self.start_transcription(
            device=device, mic=mic, model_dir=model_dir,
            buffer_duration=buffer_duration, overlap_duration=overlap_duration,
        )
        if not ok:
            return False

        self._dictation_session_id = session_id
        self._dictation_handler = _on_final
        bus.subscribe(event_types.FINAL_TRANSCRIPT, _on_final)
        return True

    def stop_dictation(self) -> None:
        """Stop transcription, unsubscribe the injector, and close out the session."""
        from engine.events import bus, event_types

        if self._dictation_handler is not None:
            bus.unsubscribe(event_types.FINAL_TRANSCRIPT, self._dictation_handler)
            self._dictation_handler = None

        self.stop_transcription()

        if self._dictation_session_id is not None:
            try:
                self.session_store.db.end_session(self._dictation_session_id)
            except Exception:
                pass
            self._dictation_session_id = None

    def transcribe_file(self, path):
        """Not implemented yet — batch file transcription is future work (migration plan 'out of scope')."""
        raise NotImplementedError(
            "transcribe_file is not implemented yet — see the architecture "
            "migration plan's 'out of scope' section (batch transcription is "
            "future work, not a regression)"
        )
