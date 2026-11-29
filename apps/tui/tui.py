"""Talkitdown TUI — Textual application for live transcription, notes, and LLM enhancement."""

# pylint: disable=no-member

from __future__ import annotations

import asyncio
import logging
import os
import subprocess
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.command import Provider
from textual.containers import Horizontal, Vertical
from textual.reactive import reactive
from textual.widgets import ProgressBar, Static, Switch, TextArea

from apps.tui.command_provider import SessionCommandProvider
from engine.storage.sqlite import SessionDB
from engine.summaries.enhancer import get_provider
from engine.dictation.shortcuts import start_hotkey_listener
from apps.tui.overlay import OverlayWindow
from engine.api.engine_api import EngineAPI
from engine.storage.markdown_export import SessionData
from engine.events import bus, event_types
from apps.tui.widgets import (
    ActionFooter,
    CaptureButton,
    DashboardHeader,
    DeviceSelector,
    EmptyState,
    HelpScreen,
    LevelMeter,
    NotesPanel,
    SessionBrowserScreen,
    StatsScreen,
    TranscriptPanel,
)

logger = logging.getLogger(__name__)


class TalkitdownApp(App):
    """Textual TUI for real-time system-audio transcription."""

    CSS = """
    #capture-block { layout: horizontal; height: auto; min-height: 4; }
    CaptureButton { width: 28%; min-width: 22; }
    LevelMeter { width: 1fr; }

    #device-row { layout: horizontal; height: auto; }
    DeviceSelector { width: 1fr; }
    #mic-label { width: auto; content-align: center middle; margin: 1 1 0 1; }
    #mic-switch { margin: 1 1 0 0; }
    #model-progress { display: none; height: 3; margin: 1 1 0 0; }

    #body { layout: horizontal; height: 1fr; }
    #body > TranscriptPanel { width: 3fr; }
    #body > NotesPanel { width: 2fr; }

    DashboardHeader { dock: top; }
    ActionFooter { dock: bottom; }

    HelpScreen, EmptyState, StatsScreen { align: center middle; }
    """

    BINDINGS = [
        Binding("space", "toggle_capture", "Start/Stop", priority=True),
        Binding("ctrl+s", "save_session", "Save", priority=True),
        Binding("q", "quit", "Quit", priority=False),
        Binding("n", "focus_notes", "Notes", priority=True),
        Binding("e", "enhance", "Enhance", priority=True),
        Binding("tab", "focus_next", "Next", priority=False),
        Binding("ctrl+t", "new_session", "New session", priority=True),
        Binding("ctrl+l", "list_sessions", "Sessions", priority=True),
        Binding("ctrl+i", "show_stats", "Stats", priority=True),
        Binding("ctrl+r", "resume_last", "Resume", priority=True),
        Binding("ctrl+k", "command_palette", "Palette", priority=True),
        Binding("f2", "rename_session", "Rename", priority=True),
        Binding("ctrl+f", "search_transcript", "Find", priority=True),
        Binding("ctrl+o", "open_sessions_folder", "Open folder", priority=True),
        Binding("ctrl+shift+c", "copy_transcript", "Copy", priority=True),
        Binding("ctrl+shift+o", "toggle_overlay", "Overlay", priority=True),
        Binding("?", "help", "Help", priority=False),
    ]

    COMMANDS: type[Provider] = SessionCommandProvider

    state: reactive[str] = reactive("idle")
    audio_level: reactive[float] = reactive(0.0)
    word_count: reactive[int] = reactive(0)
    wpm: reactive[float] = reactive(0.0)
    notes_word_count: reactive[int] = reactive(0)
    capture_active: reactive[bool] = reactive(False)

    def __init__(self, args=None, **kwargs):
        super().__init__(**kwargs)
        self.args = args
        self.session_state: dict = {
            "transcript": [],
            "notes": "",
            "capture_active": False,
            "start_time": None,
            "enhanced": None,
            "session_id": self._new_session_id(),
        }
        self.engine = EngineAPI()
        # Single shared storage owner — do not open a second SessionStore/
        # SessionDB here. See EngineAPI's docstring for why.
        self.session_store = self.engine.session_store
        self.session_db: SessionDB = self.engine.db
        self.overlay = OverlayWindow()
        self._hotkey_shutdown = threading.Event()

        self._asyncio_queue: asyncio.Queue = asyncio.Queue()
        self._current_partial: str = ""
        self._enhancing: bool = False
        self._elapsed: int = 0
        self._session_start_time: float | None = None
        self._draining = False
        self._last_flushed_idx: int = 0

    _session_id_counter: int = 0

    @classmethod
    def _new_session_id(cls) -> str:
        """Readable, sortable ID: YYYY-MM-DD_HH-MM-SS (with counter on collision)."""
        cls._session_id_counter += 1
        stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        if cls._session_id_counter > 1:
            return f"{stamp}_{cls._session_id_counter}"
        return stamp

    @property
    def _sessions_dir(self) -> Path:
        from engine.locations import sessions_dir
        return sessions_dir()

    def _on_bus_event(self, event_name: str):
        """Translate a bus event into the flat-dict shape _on_jsonl_record expects.

        The bus calls subscribers synchronously on the publishing (inference)
        thread, so _on_jsonl_record's existing call_from_thread hop is what
        actually gets us back onto the asyncio loop — this wrapper must not
        bypass it.
        """
        def _handler(data: dict | None) -> None:
            data = data or {}
            record = {
                "type": "partial" if event_name == event_types.PARTIAL_TRANSCRIPT else "final",
                **data,
            }
            self._on_jsonl_record(record)
        return _handler

    def _on_error_event(self, _data: dict | None) -> None:
        """Bus ERROR handler — reuses the existing `record is None` branch in
        _handle_record (today dead code, since nothing ever dispatched None),
        which is the closest equivalent to "the pipeline reported a failure".
        """
        self._on_jsonl_record(None)

    def on_mount(self) -> None:
        self.set_interval(0.05, self._drain_queue)
        self.set_interval(3.0, self._sync_resume_state)
        self._maybe_backfill_index()
        self._maybe_vacuum()
        self._spawn_session_row()
        if not self._has_prior_sessions():
            self.push_screen(EmptyState())
        bus.subscribe(event_types.PARTIAL_TRANSCRIPT, self._on_bus_event(event_types.PARTIAL_TRANSCRIPT))
        bus.subscribe(event_types.FINAL_TRANSCRIPT, self._on_bus_event(event_types.FINAL_TRANSCRIPT))
        bus.subscribe(event_types.ERROR, self._on_error_event)
        start_hotkey_listener(
            callback=lambda: self.call_from_thread(self.action_toggle_capture),
            shutdown_event=self._hotkey_shutdown,
        )

    def _spawn_session_row(self, *, title: str | None = None) -> None:
        model = getattr(self.args, "model_dir", None) if self.args else None
        device = getattr(self.args, "device", None) if self.args else None
        sid = self.session_state["session_id"]
        try:
            self.session_db.create_session(
                session_id=sid,
                model=str(model) if model else None,
                device=str(device) if device is not None else None,
                title=title,
            )
        except Exception as exc:
            logger.warning("Could not spawn session row %s: %s", sid, exc)

    def _sync_resume_state(self) -> None:
        """Persist elapsed time, notes, enhanced, and incremental transcript every 3s."""
        try:
            sid = self.session_state["session_id"]
            notes = self.session_state.get("notes") or ""
            try:
                notes_widget = self.query_one("#notes-area", TextArea)
                notes = notes_widget.text or ""
                self.session_state["notes"] = notes
            except Exception:
                pass
            meta_update: dict = {
                "elapsed_sec": float(self._elapsed),
                "capture_active": self.state == "listening",
            }
            if notes:
                meta_update["notes"] = notes
            enhanced = self.session_state.get("enhanced")
            if enhanced:
                meta_update["enhanced"] = enhanced
            self.session_db.update_session_meta(sid, **meta_update)
        except Exception:
            pass

        transcript = self.session_state.get("transcript") or []
        if not transcript or self._last_flushed_idx >= len(transcript):
            return
        if self.state != "listening":
            return
        new_lines = transcript[self._last_flushed_idx:]
        try:
            payload = [
                {
                    "start": e.get("start"),
                    "end": None,
                    "text": e.get("text", ""),
                    "type": e.get("type", "final"),
                }
                for e in new_lines
                if e.get("text")
            ]
            if payload:
                self.session_db.append_lines(sid, payload)
                word_count = sum(
                    len(e["text"].split()) for e in transcript
                )
                self.session_db.update_session_meta(
                    sid, word_count=word_count
                )
            self._last_flushed_idx = len(transcript)
        except Exception as exc:
            logger.debug("Incremental transcript flush failed: %s", exc)

    def _maybe_backfill_index(self) -> None:
        """Rebuild SQLite index from MD files if DB is empty."""
        try:
            stats = self.session_db.stats()
        except Exception as exc:
            logger.warning("Could not read DB stats: %s", exc)
            return
        if stats.get("sessions", 0) > 0:
            return
        try:
            count = self.session_store.rebuild_index()
            if count > 0:
                self.notify(f"Indexed {count} existing session(s) from MD files")
        except Exception as exc:
            logger.warning("Backfill failed: %s", exc)

    def _maybe_vacuum(self) -> None:
        """Run VACUUM weekly to reclaim space after session deletes."""
        try:
            self.session_db.maybe_vacuum()
        except Exception:
            pass

    def _has_prior_sessions(self) -> bool:
        try:
            stats = self.session_db.stats()
            if stats.get("sessions", 0) > 0:
                return True
        except Exception:
            pass
        try:
            if not self._sessions_dir.exists():
                return False
            for entry in self._sessions_dir.iterdir():
                if entry.name.startswith("."):
                    continue
                return True
        except OSError:
            return False
        return False

    def watch_state(self, new_state: str) -> None:
        self.capture_active = new_state == "listening"
        if new_state != "listening":
            self.audio_level = 0.0

    def compose(self) -> ComposeResult:
        yield DashboardHeader()
        with Vertical(id="capture-block"):
            yield CaptureButton()
            yield LevelMeter()
        with Horizontal(id="device-row"):
            yield DeviceSelector(id="device-select")
            yield Static("Mic", id="mic-label")
            yield Switch(id="mic-switch", value=False)
            yield ProgressBar(id="model-progress", total=100, show_eta=False)
        with Horizontal(id="body"):
            yield TranscriptPanel()
            yield NotesPanel()
        yield ActionFooter()

    # -- JSONL dispatch: thread → asyncio bridge

    def _on_jsonl_record(self, record: dict | None) -> None:
        try:
            self.call_from_thread(self._queue_from_thread, record)
        except RuntimeError:
            pass

    def _queue_from_thread(self, record: dict | None) -> None:
        self._asyncio_queue.put_nowait(record)

    async def _drain_queue(self) -> None:
        if self._draining:
            return
        self._draining = True
        try:
            while True:
                record = self._asyncio_queue.get_nowait()
                await self._handle_record(record)
                if record is None:
                    break
        except asyncio.QueueEmpty:
            pass
        finally:
            self._draining = False

    async def _handle_record(self, record: dict | None) -> None:
        if record is None:
            self.state = "error"
            self._auto_save()
            return

        if "level" in record:
            try:
                self.audio_level = float(record["level"])
            except (TypeError, ValueError):
                pass

        ts = self._format_timestamp(record.get("start"))

        if record["type"] == "partial":
            self._current_partial = f"{ts} {record['text']}"

        elif record["type"] == "final":
            text = record["text"].strip()
            if not text:
                return
            history = [e["text"] for e in self.session_state["transcript"]]
            clean = self._dedupe_against_history(text, history)
            if not clean:
                self._current_partial = ""
                return
            self.session_state["transcript"].append({
                "time": ts,
                "text": clean,
                "start": record.get("start"),
                "type": "final",
            })
            self._current_partial = ""
            self.word_count = sum(
                len(e["text"].split()) for e in self.session_state["transcript"]
            )
            if self.word_count >= 8 and self._session_start_time is not None:
                elapsed_min = max((time.time() - self._session_start_time) / 60.0, 1 / 60.0)
                self.wpm = round(self.word_count / elapsed_min, 1)
            if self.word_count >= 6:
                self._maybe_auto_title()

        self._render_transcript()
        if self.overlay.running:
            overlay_text = self._current_partial
            if not overlay_text and self.session_state["transcript"]:
                overlay_text = self.session_state["transcript"][-1]["text"]
            self.overlay.push(overlay_text)

    def _maybe_auto_title(self) -> None:
        """Auto-title from first ~8 words — idempotent, won't overwrite custom titles."""
        try:
            row = self.session_db.get_session(self.session_state["session_id"])
        except Exception:
            return
        if row is None:
            return
        if row.title and not row.is_auto_title:
            return
        head = " ".join(
            e["text"] for e in self.session_state["transcript"][:3]
        ).strip()
        head = head.split()
        title = " ".join(head[:8])
        if not title:
            return
        try:
            self.session_db.update_session_meta(
                self.session_state["session_id"], title=title
            )
        except Exception as exc:
            logger.debug("Auto-title update failed: %s", exc)

    def _render_transcript(self) -> None:
        try:
            panel = self.query_one(TranscriptPanel)
        except Exception:
            return
        panel.update_transcript(
            list(self.session_state["transcript"]),
            self._current_partial,
        )

    def on_capture_button_clicked(self, _event: CaptureButton.Clicked) -> None:
        self.action_toggle_capture()

    def on_device_selector_changed(self, event: DeviceSelector.Changed) -> None:
        """Update device index when user picks a different loopback."""
        idx = self.query_one(DeviceSelector).device_index
        if self.args and hasattr(self.args, "device"):
            self.args.device = idx
        if idx is not None:
            self.notify(f"Device set to #{idx}")
        else:
            self.notify("Device set to auto-detect")

    def on_switch_changed(self, event: Switch.Changed) -> None:
        """Mic on/off — only takes effect on next Start press."""
        if self.args is not None:
            self.args.mic = event.value

    # -- Actions

    def action_toggle_capture(self) -> None:
        """Start/stop capture. Dismisses overlay screens first."""
        self._dismiss_overlay_screens()
        if self._enhancing:
            return
        if self.state in ("idle", "error"):
            self.state = "loading"
            self.set_timer(0.05, self._do_start_capture)
        elif self.state == "listening":
            self._do_stop_capture()

    def _dismiss_overlay_screens(self) -> None:
        while len(self.screen_stack) > 1:
            self.pop_screen()

    def _do_start_capture(self) -> None:
        from pathlib import Path
        from engine.locations import model_dir

        bar = self.query_one("#model-progress", ProgressBar)
        model_path = Path(model_dir())
        model_cached = model_path.exists() and any(model_path.glob("*.onnx"))
        if not model_cached:
            bar.total = None  # indeterminate while model downloads
            bar.display = True
            self.notify(
                "Downloading Parakeet-TDT model (~670 MB, ~60s, only on first run)…",
                timeout=8,
            )

        success = self.engine.start_transcription(
            device=getattr(self.args, "device", None),
            mic=getattr(self.args, "mic", False),
            model_dir=getattr(self.args, "model_dir", None),
            buffer_duration=getattr(self.args, "buffer_duration", 5.0),
            overlap_duration=getattr(self.args, "overlap_duration", 2.0),
        )
        bar.display = False

        if not success:
            self.state = "error"
            err = self.engine.error or "Unknown error"
            self.notify(f"Model load failed: {err}", severity="error")
            return
        self.state = "listening"
        self._session_start_time = time.time()
        self._elapsed = 0
        self.session_state["capture_active"] = True

    def _do_stop_capture(self) -> None:
        self.engine.stop_transcription()
        self.state = "idle"
        self.audio_level = 0.0
        self._session_start_time = None
        self.session_state["capture_active"] = False

    def action_save_session(self) -> None:
        if self._enhancing:
            return
        self._save_session()

    def action_quit(self) -> None:
        if self._enhancing:
            return
        if self.state == "listening":
            self.engine.stop_transcription()
        self._hotkey_shutdown.set()
        self.overlay.shutdown()
        self._auto_save()
        try:
            self.session_db.close_all()
        except Exception:
            pass
        self.exit()

    def action_toggle_overlay(self) -> None:
        """Toggle the floating always-on-top transcript overlay."""
        if self.overlay.running:
            self.overlay.stop()
            self.notify("Overlay closed")
        else:
            self.overlay.start()
            self.notify("Overlay opened")

    def action_focus_notes(self) -> None:
        if self._enhancing:
            return
        try:
            self.query_one("#notes-area", TextArea).focus()
        except Exception:
            pass

    def action_new_session(self) -> None:
        """Discard in-flight transcript + notes, start a fresh session."""
        if self._enhancing:
            return
        if self.state == "listening":
            self._do_stop_capture()
        if self.session_state.get("transcript") or self.session_state.get("notes"):
            self._save_session(end=True)

        self.session_state["transcript"] = []
        self.session_state["notes"] = ""
        self.session_state["enhanced"] = None
        self.session_state["capture_active"] = False
        self.session_state["session_id"] = self._new_session_id()
        self._current_partial = ""
        self._elapsed = 0
        self._session_start_time = None
        self.word_count = 0
        self.wpm = 0.0
        self.notes_word_count = 0
        self._last_flushed_idx = 0
        try:
            self.query_one("#notes-area", TextArea).text = ""
        except Exception:
            pass
        self._render_transcript()
        self._spawn_session_row()
        self.notify(f"New session: {self.session_state['session_id']}")

    def action_show_stats(self) -> None:
        self.push_screen(StatsScreen(self.session_db))

    def action_list_sessions(self) -> None:
        if self._enhancing:
            self.notify("Wait for enhancement to finish first", severity="warning")
            return

        def _on_select(session_id: str | None) -> None:
            if session_id:
                self._load_session_into_memory(session_id)

        self.push_screen(
            SessionBrowserScreen(self.session_db, self.session_store),
            _on_select,
        )

    def action_resume_last(self) -> None:
        most_recent = self.session_db.most_recent()
        if most_recent is None:
            self.notify("No previous sessions")
            return
        if most_recent.id == self.session_state["session_id"]:
            self.notify("Already in the most recent session", severity="information")
            return
        self._load_session_into_memory(most_recent.id)
        self.notify(f"Resumed {most_recent.title or most_recent.id}")

    def action_rename_session(self) -> None:
        try:
            header = self.query_one(DashboardHeader)
            header.start_edit()
        except Exception:
            self.notify("Header not ready", severity="warning")

    def action_search_transcript(self) -> None:
        try:
            panel = self.query_one(TranscriptPanel)
            panel.start_search()
        except Exception:
            self.notify("Transcript not ready", severity="warning")

    def _load_session_into_memory(self, session_id: str) -> None:
        """Replace current state with a stored session (stops capture if running)."""
        if self.state == "listening":
            self._do_stop_capture()

        row = self.session_db.get_session(session_id)
        if row is None:
            self.notify(f"Session {session_id} not found", severity="error")
            return
        lines = self.session_db.get_transcript(session_id)
        transcript = []
        for line in lines:
            ts = self._format_timestamp(line.get("start_sec"))
            transcript.append({
                "time": ts,
                "text": line.get("text", ""),
                "start": line.get("start_sec"),
                "type": line.get("type", "final"),
            })

        notes = row.notes or ""
        if not notes and row.md_path and Path(row.md_path).exists():
            try:
                data = self.session_store.load(Path(row.md_path))
                notes = data.notes or ""
            except Exception:
                notes = ""

        enhanced = row.enhanced
        if not enhanced and row.md_path and Path(row.md_path).exists():
            try:
                data = self.session_store.load(Path(row.md_path))
                enhanced = data.enhanced
            except Exception:
                enhanced = None

        self.session_state["transcript"] = transcript
        self.session_state["notes"] = notes
        self.session_state["session_id"] = session_id
        self.session_state["enhanced"] = enhanced
        self.word_count = sum(len(t["text"].split()) for t in transcript)
        self.notes_word_count = len(notes.split()) if notes else 0
        self._last_flushed_idx = len(transcript)

        try:
            notes_widget = self.query_one("#notes-area", TextArea)
            notes_widget.text = notes
        except Exception:
            pass

        self._current_partial = ""
        self._elapsed = int(row.elapsed_sec or row.duration_sec or 0)
        self._render_transcript()
        self.notify(f"Loaded session {session_id}")

    def action_focus_next(self) -> None:
        """Toggle focus between Notes TextArea and App-level keybindings."""
        if self._enhancing:
            return
        try:
            focused = self.focused
        except Exception:
            focused = None
        try:
            notes = self.query_one("#notes-area", TextArea)
        except Exception:
            notes = None
        if notes is not None and focused is not None and (
            focused is notes or notes in focused.walk_children(False) or focused in notes.ancestors
        ):
            self.screen.set_focus(None)
        else:
            if notes is not None:
                notes.focus()

    def action_enhance(self) -> None:
        """Enhance transcript with LLM (runs in daemon thread)."""
        if self._enhancing:
            return
        if not self.session_state["transcript"]:
            self.notify("Nothing to enhance — transcript is empty", severity="warning")
            return

        self._enhancing = True
        self.notify("Enhancing…")

        transcript_text = "\n".join(
            f"{e['time']} {e['text']}" for e in self.session_state["transcript"]
        )
        notes = self.session_state["notes"]

        def _run_llm():
            try:
                provider = get_provider()
                result = provider.enhance(transcript_text, notes)
                self.call_from_thread(self._on_enhance_done, result)
            except Exception as exc:
                self.call_from_thread(self._on_enhance_error, str(exc))

        threading.Thread(target=_run_llm, daemon=True).start()

    def _on_enhance_done(self, result: str) -> None:
        self.session_state["enhanced"] = result
        self._enhancing = False
        self.notify("Enhancement complete")
        self._save_session()

    def _on_enhance_error(self, error: str) -> None:
        self._enhancing = False
        self.notify(f"Enhancement failed: {error}", severity="error")

    def action_open_sessions_folder(self) -> None:
        """Reveal sessions directory in the OS file manager."""
        if self._enhancing:
            return
        from engine.locations import sessions_dir
        path = str(sessions_dir())
        try:
            if sys.platform == "win32":
                os.startfile(path)
            elif sys.platform == "darwin":
                subprocess.Popen(["open", path])
            else:
                subprocess.Popen(["xdg-open", path])
            self.notify(f"\\[FOLDER\\] {path}", title="Sessions folder", timeout=4)
        except Exception as exc:
            self.notify(f"Could not open folder: {exc}", severity="error")

    def action_copy_transcript(self) -> None:
        """Copy transcript to clipboard via pyperclip or OSC 52."""
        if self._enhancing:
            return
        text = "\n".join(
            f"[{e['time']}] {e['text']}" for e in self.session_state["transcript"]
        )
        if not text.strip():
            self.notify("Nothing to copy yet — transcript is empty", severity="warning")
            return
        copied_via: str
        try:
            import pyperclip
            pyperclip.copy(text)
            copied_via = "system clipboard"
        except Exception:
            self.copy_to_clipboard(text)
            copied_via = "terminal clipboard"
        wc = len(text.split())
        self.notify(
            f"\\[COPY\\] Copied {wc} words via {copied_via}",
            title="Transcript",
            timeout=2,
        )

    def action_help(self) -> None:
        if isinstance(self.screen, HelpScreen):
            self.pop_screen()
            return
        self.push_screen(HelpScreen())

    # -- Session persistence

    def _save_session(self, *, end: bool = False) -> None:
        if not self.session_state["transcript"]:
            self.notify("Nothing to save — transcript is empty", severity="warning")
            return

        sid = self.session_state["session_id"]
        title = sid
        try:
            row = self.session_db.get_session(sid)
            if row and row.title and not row.is_auto_title:
                title = row.title
        except Exception:
            pass

        transcript = list(self.session_state["transcript"])
        started_at = (
            datetime.fromtimestamp(self._session_start_time).isoformat(timespec="seconds")
            if self._session_start_time else ""
        )
        ended_at = datetime.now().isoformat(timespec="seconds")

        device_idx = getattr(self.args, "device", None)
        device_name = ""
        if device_idx is not None:
            try:
                from engine.audio.capture import list_loopback_devices
                for d in list_loopback_devices():
                    if d["index"] == device_idx:
                        device_name = d["name"]
                        break
            except Exception:
                pass

        data = SessionData(
            date=ended_at,
            started_at=started_at,
            ended_at=ended_at,
            duration_sec=self._elapsed,
            word_count=sum(len(t["text"].split()) for t in transcript),
            line_count=len(transcript),
            model="parakeet-tdt-0.6b-v3",
            model_quantization="int8",
            device_index=device_idx,
            device_name=device_name,
            app_version="0.1.0",
            transcript=transcript,
            notes=self.session_state["notes"],
            enhanced=self.session_state.get("enhanced"),
        )

        try:
            path = self.session_store.save(data, session_id=sid, end=end)
            try:
                self.session_db.update_session_meta(
                    sid,
                    title=title,
                    notes=self.session_state["notes"],
                    enhanced=self.session_state.get("enhanced"),
                    elapsed_sec=float(self._elapsed),
                    capture_active=self.state == "listening",
                )
            except Exception:
                pass
            self.notify(f"Session saved: {path.name}")
        except OSError as exc:
            self.notify(f"Could not save session — {exc}", severity="error")

    def _auto_save(self) -> None:
        if self.session_state["transcript"]:
            self._save_session(end=True)

    # -- Utility

    @staticmethod
    def _format_timestamp(start: float | None) -> str:
        if start is None:
            return ""
        secs = int(float(start))
        h = secs // 3600
        m = (secs % 3600) // 60
        s = secs % 60
        return f"[{h:02d}:{m:02d}:{s:02d}]"

    @staticmethod
    def _dedupe_against_history(new_text: str, history: list[str], *, max_lookback: int = 8) -> str:
        """Strip leading overlap against recent transcript using difflib."""
        from engine.audio.buffer import _strip_prefix

        if not history:
            return new_text.strip()
        recent = " ".join(history[-max_lookback:]).strip()
        if not recent:
            return new_text.strip()

        deduped = _strip_prefix(recent, new_text)
        return deduped.strip()
