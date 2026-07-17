"""Talkitdown TUI — Textual application with live transcript, notes, and LLM enhancement.

The TUI orchestrates four concerns:

- A pipeline daemon that streams JSONL records from the audio capture thread.
- A single ``session_state`` dict — the canonical in-memory session.
- Reactive attributes that drive the new widget tree
  (``audio_level``, ``word_count``, ``capture_active``, plus ``state``).
- A small set of ``action_*`` methods bound to keyboard shortcuts.

All presentation lives in ``app.widgets``. This module is pure
composition, plumbing, and persistence.
"""
# pylint: disable=no-member  # self.app is resolved dynamically by Textual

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

from app.command_provider import SessionCommandProvider

logger = logging.getLogger(__name__)
from textual.binding import Binding
from textual.command import Provider, Hit
from textual.containers import Horizontal, Vertical
from textual.reactive import reactive
from textual.widgets import TextArea

from app.db import SessionDB
from app.enhancer import get_provider
from app.pipeline_runner import PipelineRunner
from app.session import SessionData, SessionStore
from app.widgets import (
    ActionFooter,
    CaptureButton,
    DashboardHeader,
    EmptyState,
    HelpScreen,
    LevelMeter,
    NotesPanel,
    SessionBrowserScreen,
    TranscriptPanel,
)


class TalkitdownApp(App):
    """Textual TUI for real-time transcription.

    Layout::

        ┌─ DashboardHeader ────────────────────────────────────┐
        │  ● LISTENING   01:23   42 words   device: #2         │
        ├──────────────────────────────────────────────────────┤
        │  [  ⏹ REC  ]   ← CaptureButton + pulsing REC         │
        │  ┤████████░░░░░├  ← LevelMeter                       │
        ├──────────────────────────┬───────────────────────────┤
        │  TranscriptPanel  (3fr)  │  NotesPanel (2fr)          │
        │  partial=dim/italic      │  "Notes — N words"         │
        │  final=bold              │  TextArea                  │
        │                          │  "Ctrl+S to save session"  │
        ├──────────────────────────┴───────────────────────────┤
        │  [Space] START  │  [Ctrl+S] Save  │  …  │  [?] Help │
        └──────────────────────────────────────────────────────┘
    """

    # ------------------------------------------------------------------
    # CSS
    # ------------------------------------------------------------------

    CSS = """
    #body {
        layout: horizontal;
        height: 1fr;
    }

    #capture-block {
        height: auto;
    }

    TranscriptPanel,
    NotesPanel {
        height: 1fr;
    }

    DashboardHeader {
        dock: top;
    }

    ActionFooter {
        dock: bottom;
    }

    HelpScreen,
    EmptyState {
        align: center middle;
    }
    """

    # ------------------------------------------------------------------
    # Keybindings (all actions defined; footer dynamically shows subset)
    # ------------------------------------------------------------------

    BINDINGS = [
        Binding("space", "toggle_capture", "Start/Stop", priority=True),
        Binding("ctrl+s", "save_session", "Save", priority=True),
        # NOTE: `?` and `Q` are intentionally NON-priority. HelpScreen and
        # EmptyState both publish priority bindings for these keys so they
        # can intercept the press while the overlay is on top. Leaving them
        # priority at the App level would shadow the screen-level bindings
        # and break dismissal.
        Binding("q", "quit", "Quit", priority=False),
        Binding("n", "focus_notes", "Notes", priority=True),
        Binding("e", "enhance", "Enhance", priority=True),
        Binding("tab", "focus_next", "Next", priority=False),
        Binding("ctrl+t", "new_session", "New session", priority=True),
        Binding("ctrl+l", "list_sessions", "Sessions", priority=True),
        Binding("ctrl+r", "resume_last", "Resume", priority=True),
        Binding("ctrl+k", "command_palette", "Palette", priority=True),
        Binding("f2", "rename_session", "Rename", priority=True),
        Binding("ctrl+f", "search_transcript", "Find", priority=True),
        Binding("ctrl+o", "open_sessions_folder", "Open folder", priority=True),
        Binding("ctrl+shift+c", "copy_transcript", "Copy", priority=True),
        Binding("?", "help", "Help", priority=False),
    ]

    # ------------------------------------------------------------------
    # Command palette provider — registers a fuzzy-searchable action menu
    # ------------------------------------------------------------------

    COMMANDS: type[Provider] = SessionCommandProvider

    # ------------------------------------------------------------------
    # Reactives — the contract widgets read from
    # ------------------------------------------------------------------

    state: reactive[str] = reactive("idle")
    """idle | loading | listening | error"""
    audio_level: reactive[float] = reactive(0.0)
    """Normalized RMS (0.0–1.0) — consumed by :class:`LevelMeter`."""
    word_count: reactive[int] = reactive(0)
    """Word count of the live transcript — drives the dashboard header."""
    wpm: reactive[float] = reactive(0.0)
    """Live words-per-minute computed over the active capture window.

    Zero while idle or before enough words have arrived to estimate
    (need >= 8 words AND >= 8 seconds elapsed). Shown in the header so
    the user can see if the session is flowing naturally.
    """
    notes_word_count: reactive[int] = reactive(0)
    """Word count of the notes TextArea — drives the notes title bar.

    Kept separate from :attr:`word_count` so notes edits don't move the
    transcript count and vice-versa.
    """
    capture_active: reactive[bool] = reactive(False)
    """Derived from ``state == 'listening'`` via :meth:`watch_state`."""

    # ------------------------------------------------------------------
    # Construction
    # ------------------------------------------------------------------

    def __init__(self, args=None, **kwargs):
        super().__init__(**kwargs)
        self.args = args

        # Session data — the single source of truth
        self.session_state: dict = {
            "transcript": [],   # list[dict] — finalised lines {"time", "text", "start"}
            "notes": "",        # raw notes text
            "capture_active": False,
            "start_time": None,
            "enhanced": None,
            "session_id": self._new_session_id(),  # unique ID, persists into DB
        }

        # Pipeline integration
        self.runner = PipelineRunner(dispatch_callback=self._on_jsonl_record)
        self.session_store = SessionStore(session_dir=self._sessions_dir)
        # SQLite index — created lazily on first use (see SessionDB).
        self.session_db: SessionDB = self.session_store.db

        # Internal
        self._asyncio_queue: asyncio.Queue = asyncio.Queue()
        self._current_partial: str = ""
        self._enhancing: bool = False
        self._elapsed: int = 0
        self._session_start_time: float | None = None
        self._draining = False
        # Index of the next transcript line to flush to SQLite. Persisted
        # incrementally every ~3s by ``_sync_resume_state`` so a hard quit
        # never loses what was already transcribed.
        self._last_flushed_idx: int = 0

    _session_id_counter: int = 0

    @classmethod
    def _new_session_id(cls) -> str:
        """Generate a session ID — readable, sortable, unique.

        Format: ``YYYY-MM-DD_HH-MM`` (e.g. ``2026-07-16_22-04``). Minute
        precision keeps it human-readable. Uniqueness within the same
        minute is guaranteed by a per-class monotonic counter appended
        as ``_N`` only when needed (rare).
        """
        cls._session_id_counter += 1
        stamp = datetime.now().strftime("%Y-%m-%d_%H-%M")
        # Only append the counter when we've generated >1 in this minute
        # to keep the common case clean (no trailing _1).
        sid = f"{stamp}_{cls._session_id_counter}"
        if cls._session_id_counter == 1:
            return stamp
        return sid

    @property
    def _sessions_dir(self) -> Path:
        from core.locations import sessions_dir

        return sessions_dir()

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def on_mount(self) -> None:
        """Start draining the asyncio queue, optionally show EmptyState.

        A session row is created in SQLite **immediately** so the user
        owns an open session from the moment the app launches — even
        before any audio is captured. Empty sessions are valid.
        """
        self.set_interval(0.05, self._drain_queue)
        # Periodic resume-state sync (every 3s): persists elapsed time and
        # capture flag so "retomar donde se dejó" works even without an
        # explicit save. Cheap UPSERT on the current row.
        self.set_interval(3.0, self._sync_resume_state)

        # First-launch: if the DB is empty but there are existing MD
        # files (e.g. from an older version), back-fill the index.
        self._maybe_backfill_index()

        # Create the empty session row up-front.
        self._spawn_session_row()

        # First-launch onboarding — only when there is no prior content.
        if not self._has_prior_sessions():
            self.push_screen(EmptyState())

    def _spawn_session_row(self, *, title: str | None = None) -> None:
        """Insert or refresh the current session_id row in SQLite."""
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
        except Exception as exc:  # pylint: disable=broad-except
            logger.warning("Could not spawn session row %s: %s", sid, exc)

    def _sync_resume_state(self) -> None:
        """Best-effort periodic persist of resume-critical state.

        Two responsibilities:

        - Keep ``elapsed_sec`` and ``capture_active`` current on the active
          row so a later resume (or crash recovery) continues from the right
          clock.
        - Flush any NEW transcript lines to SQLite incrementally. The MD
          export still happens only on Ctrl+S, but the transcript is
          recoverable from SQL even after a hard quit — every 3s the
          surviving slice lands in the index.

        Notes are persisted live from NotesPanel; the MD file is rebuilt
        on save. This is the missing link for "retomar donde se dejó"
        without requiring an explicit Ctrl+S.
        """
        try:
            sid = self.session_state["session_id"]
            self.session_db.update_session_meta(
                sid,
                elapsed_sec=float(self._elapsed),
                capture_active=self.state == "listening",
            )
        except Exception:  # pylint: disable=broad-except
            pass

        # Incremental transcript flush — only while capturing, so a manual
        # Ctrl+S (which flushes everything) can't be raced by this loop.
        transcript = self.session_state.get("transcript") or []
        if not transcript or self._last_flushed_idx >= len(transcript):
            return
        if self.state != "listening":
            return  # don't double-flush; the next save will handle it
        new_lines = transcript[self._last_flushed_idx :]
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
        except Exception as exc:  # pylint: disable=broad-except
            logger.debug("Incremental transcript flush failed: %s", exc)

    def _maybe_backfill_index(self) -> None:
        """If the SQLite index is empty but MD files exist, rebuild it.

        Idempotent — only walks the session directory when the index has
        no rows, so a healthy DB is left alone.
        """
        try:
            stats = self.session_db.stats()
        except Exception as exc:  # pylint: disable=broad-except
            logger.warning("Could not read DB stats: %s", exc)
            return
        if stats.get("sessions", 0) > 0:
            return
        # No DB rows yet — index anything we can find.
        try:
            count = self.session_store.rebuild_index()
            if count > 0:
                self.notify(f"Indexed {count} existing session(s) from MD files")
        except Exception as exc:  # pylint: disable=broad-except
            logger.warning("Backfill failed: %s", exc)

    def _has_prior_sessions(self) -> bool:
        """True if SQLite knows about any completed session, OR if there
        are MD files in ``sessions/``. Either condition means the user
        has used the app before.
        """
        try:
            stats = self.session_db.stats()
            if stats.get("sessions", 0) > 0:
                return True
        except Exception:  # pylint: disable=broad-except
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
        """Derive :attr:`capture_active` from :attr:`state`."""
        self.capture_active = new_state == "listening"
        # Reset transient values whenever capture stops / errors out.
        if new_state != "listening":
            self.audio_level = 0.0

    # ------------------------------------------------------------------
    # Composition
    # ------------------------------------------------------------------

    def compose(self) -> ComposeResult:
        yield DashboardHeader()
        with Vertical(id="capture-block"):
            yield CaptureButton()
            yield LevelMeter()
        with Horizontal(id="body"):
            yield TranscriptPanel()
            yield NotesPanel()
        yield ActionFooter()

    def _has_prior_sessions(self) -> bool:
        """True if SQLite knows about any completed session, OR if there
        are MD files in ``sessions/``. Either condition means the user
        has used the app before.
        """
        try:
            stats = self.session_db.stats()
            if stats.get("sessions", 0) > 0:
                return True
        except Exception:  # pylint: disable=broad-except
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

    # ------------------------------------------------------------------
    # JSONL dispatch — thread → asyncio bridge
    # ------------------------------------------------------------------

    def _on_jsonl_record(self, record: dict | None) -> None:
        """Called from PipelineRunner's dispatch thread (thread-safe)."""
        try:
            self.call_from_thread(self._queue_from_thread, record)
        except RuntimeError:
            pass  # app is shutting down

    def _queue_from_thread(self, record: dict | None) -> None:
        """Called in the asyncio thread by ``call_from_thread``."""
        self._asyncio_queue.put_nowait(record)

    async def _drain_queue(self) -> None:
        """Periodically consume all records from the asyncio queue."""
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
        """Process a single JSONL record — partial, final, or None-sentinel."""
        # ── Sentinel — pipeline crashed ──────────────────────────────
        if record is None:
            self.state = "error"
            self._auto_save()
            return

        # Pipe RMS level through to the meter — even on partials so the
        # bars animate while speech is still in flight.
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
            # De-overlap against the recent transcript. The pipeline already
            # strips immediate window overlap, but the ASR model can still
            # re-emit a phrase that landed across a line boundary or that
            # the model produced twice. Strip any leading run that is a
            # suffix of the last few lines.
            history = [e["text"] for e in self.session_state["transcript"]]
            clean = self._dedupe_against_history(text, history)
            if not clean:
                # Fully duplicated (e.g. model repeated the whole window) —
                # keep the existing transcript intact and just refresh the
                # partial preview so the screen stays live.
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
            # Live WPM: only meaningful once we have enough words AND
            # enough elapsed time. The elapsed clock is wall-clock from
            # the start of capture, not audio duration.
            if (
                self.word_count >= 8
                and self._session_start_time is not None
            ):
                elapsed_min = max((time.time() - self._session_start_time) / 60.0, 1 / 60.0)
                self.wpm = round(self.word_count / elapsed_min, 1)
            # Auto-title the session after ~6 finals so the SQLite list
            # shows a useful preview even before the user saves.
            if self.word_count >= 6:
                self._maybe_auto_title()

        # Render the current state of the transcript
        self._render_transcript()

    def _maybe_auto_title(self) -> None:
        """Set the session title from the first ~8 words of transcript.

        Idempotent — only fires when the existing title is unset or is a
        date string (the default id used as the display name).
        """
        try:
            row = self.session_db.get_session(self.session_state["session_id"])
        except Exception:  # pylint: disable=broad-except
            return
        if row is None:
            return
        # If there's a custom title already, don't overwrite.
        if row.title and not (
            row.title.startswith("20") and len(row.title) >= 10  # ISO date string
        ):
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
        except Exception as exc:  # pylint: disable=broad-except
            logger.debug("Auto-title update failed: %s", exc)

    def _render_transcript(self) -> None:
        """Push the latest transcript + partial into the TranscriptPanel."""
        try:
            panel = self.query_one(TranscriptPanel)
        except Exception:
            return
        panel.update_transcript(
            list(self.session_state["transcript"]),
            self._current_partial,
        )

    # ------------------------------------------------------------------
    # CaptureButton click → same action as Space
    # ------------------------------------------------------------------

    def on_capture_button_clicked(self, _event: CaptureButton.Clicked) -> None:
        self.action_toggle_capture()

    # ------------------------------------------------------------------
    # Actions
    # ------------------------------------------------------------------

    # -- Space: toggle capture -----------------------------------------

    def action_toggle_capture(self) -> None:
        """Start/stop audio capture.

        If an overlay screen (e.g. ``EmptyState``) is currently on top,
        pop it first so Space dismisses the overlay **and** starts
        capture in a single press. This is the screen-level binding can
        not preempt the App's priority Space binding, so we handle it
        here.

        Deferred via ``set_timer`` so the "Loading model…" status is
        visible before the blocking ``load_model()`` call.
        """
        # Pop any overlay screens sitting above the main UI. Without this
        # the App's priority Space binding would fire while the screen
        # stayed mounted, leaving the overlay visible over the listening
        # state.
        self._dismiss_overlay_screens()

        if self._enhancing:
            return

        if self.state in ("idle", "error"):
            self.state = "loading"
            self.set_timer(0.05, self._do_start_capture)

        elif self.state == "listening":
            self._do_stop_capture()

    def _dismiss_overlay_screens(self) -> None:
        """Pop any overlay screens stacked above the main screen.

        Used by ``action_toggle_capture`` so Space (which is a priority
        binding on the App and therefore can not be intercepted by the
        Screen) cleanly dismisses the onboarding overlay before the
        capture state transition runs.
        """
        # The main screen is always at the bottom of the stack. While it
        # is exposed, there is nothing to dismiss.
        if len(self.screen_stack) <= 1:
            return
        # Pop until the main screen is on top. Any screens above it are
        # overlay screens (EmptyState, HelpScreen) that should yield to
        # the underlying capture action.
        while len(self.screen_stack) > 1:
            self.pop_screen()

    def _do_start_capture(self) -> None:
        """Synchronous start — model validation, thread spawn.

        Device selection policy:
        - Explicit ``--device N`` (set on ``self.args``) wins outright.
        - Otherwise ``args.device`` stays ``None`` and ``core.run_pipeline``
          calls ``detect_active_loopback()`` to find whichever speaker is
          currently playing audio (USB, Bluetooth, onboard — whatever the
          user has plugged in). Zero friction, no prompts.

        First-run UX: if the model isn't cached yet, the user sees a
        toast explaining the ~60s download so they don't think the app
        is frozen.
        """
        # Heads-up if the model needs to download — it's a 60s stall the
        # first time, and silent stalls read as broken to most users.
        from pathlib import Path
        from core.locations import model_dir
        model_path = Path(model_dir())
        model_cached = model_path.exists() and any(model_path.glob("*.onnx"))
        if not model_cached:
            self.notify(
                "Downloading Parakeet-TDT model (~670 MB, ~60s, only on first run)…",
                timeout=8,
            )

        success = self.runner.start(self.args)
        if not success:
            self.state = "error"
            err = self.runner.error or "Unknown error"
            self.notify(f"Model load failed: {err}", severity="error")
            return

        self.state = "listening"
        self._session_start_time = time.time()
        self._elapsed = 0
        self.session_state["capture_active"] = True

    def _do_stop_capture(self) -> None:
        """Stop the pipeline and return to idle."""
        self.runner.stop()
        self.state = "idle"
        self.audio_level = 0.0
        # Clear the session start time so the dashboard elapsed counter
        # renders "0:00" instead of the frozen last-session value.
        self._session_start_time = None
        self.session_state["capture_active"] = False
        # Freeze the WPM at its last computed value so the header keeps
        # showing the user's pace after they stop recording.

    # -- Ctrl+S: save session ------------------------------------------

    def action_save_session(self) -> None:
        """Save the current session to disk."""
        if self._enhancing:
            return
        self._save_session()

    # -- Q: quit -------------------------------------------------------

    def action_quit(self) -> None:
        """Stop capture (if active), auto-save, and exit."""
        if self._enhancing:
            return
        if self.state == "listening":
            self.runner.stop()
        self._auto_save()
        try:
            self.session_db.close()
        except Exception:  # pylint: disable=broad-except
            pass
        self.exit()

    # -- N: focus notes ------------------------------------------------

    def action_focus_notes(self) -> None:
        """Focus the notes TextArea."""
        if self._enhancing:
            return
        try:
            self.query_one("#notes-area", TextArea).focus()
        except Exception:
            pass

    # -- Ctrl+N: start a new (empty) session -----------------------------

    def action_new_session(self) -> None:
        """Discard in-flight transcript + notes, start a fresh session.

        If capture is active we stop it first (so the current session
        ends gracefully and is marked completed in SQLite).

        Empty sessions count too — the row exists from the moment the
        app launches.
        """
        if self._enhancing:
            return

        # Capture current session before discarding it.
        if self.state == "listening":
            self._do_stop_capture()
        if self.session_state.get("transcript") or self.session_state.get("notes"):
            self._save_session()  # auto-save the just-finished session
            # If still running, mark ended in DB
            try:
                self.session_db.end_session(
                    self.session_state["session_id"],
                    duration_sec=self._elapsed,
                    word_count=sum(
                        len(t["text"].split())
                        for t in self.session_state["transcript"]
                    ),
                )
            except Exception:  # pylint: disable=broad-except
                pass

        # Reset in-memory state and start a new session row.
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
        # New session -> nothing to flush yet. The save just done above
        # already wrote the previous session's lines.
        self._last_flushed_idx = 0
        # Clear notes widget text
        try:
            self.query_one("#notes-area", TextArea).text = ""
        except Exception:  # pylint: disable=broad-except
            pass
        # Re-render the (now empty) transcript panel
        self._render_transcript()
        # Spawn the new DB row immediately — empty is valid.
        self._spawn_session_row()
        self.notify(f"New session: {self.session_state['session_id']}")

    # -- Ctrl+L: open the session browser modal --------------------------

    def action_list_sessions(self) -> None:
        """Open the SessionBrowserScreen modal for fuzzy-search browsing."""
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

    # -- Ctrl+R: resume the most recent session --------------------------

    def action_resume_last(self) -> None:
        most_recent = self.session_db.most_recent()
        if most_recent is None:
            self.notify("No previous sessions")
            return
        # Don't "resume" into the very session we just opened.
        if most_recent.id == self.session_state["session_id"]:
            self.notify("Already in the most recent session", severity="information")
            return
        self._load_session_into_memory(most_recent.id)
        self.notify(f"Resumed {most_recent.title or most_recent.id}")

    # -- Ctrl+K: open the command palette explicitly ---------------------

    def action_command_palette(self) -> None:
        """Open Textual's built-in command palette via the action."""
        # Textual 1.x ships action_command_palette; calling the action by
        # name avoids a hard import that varies between releases.
        self.run_action("command_palette")

    # -- F2: rename the current session (inline edit in the header) --------
    # -- Ctrl+F: search within the transcript ---------------------------------

    def action_rename_session(self) -> None:
        """Open the inline title editor in the dashboard header."""
        try:
            header = self.query_one(DashboardHeader)
            header.start_edit()
        except Exception:  # pylint: disable=broad-except
            self.notify("Header not ready", severity="warning")

    def action_search_transcript(self) -> None:
        """Open the transcript find-bar (filters visible lines)."""
        try:
            panel = self.query_one(TranscriptPanel)
            panel.start_search()
        except Exception:  # pylint: disable=broad-except
            self.notify("Transcript not ready", severity="warning")

    # ------------------------------------------------------------------
    # Session loading
    # ------------------------------------------------------------------

    def _load_session_into_memory(self, session_id: str) -> None:
        """Replace current in-memory state with the stored session_id.

        Stops capture if running, then loads transcript + notes back
        into the UI widgets.
        """
        if self.state == "listening":
            self._do_stop_capture()

        row = self.session_db.get_session(session_id)
        if row is None:
            self.notify(f"Session {session_id} not found", severity="error")
            return
        lines = self.session_db.get_transcript(session_id)
        # Project DB shape → in-memory transcript shape.
        transcript = []
        for line in lines:
            ts = self._format_timestamp(line.get("start_sec"))
            transcript.append({
                "time": ts,
                "text": line.get("text", ""),
                "start": line.get("start_sec"),
                "type": line.get("type", "final"),
            })

        # Source of truth is SQLite — notes/enhanced/elapsed live there.
        # Fall back to the MD file only if the DB columns are empty
        # (older sessions migrated without these fields).
        notes = row.notes or ""
        if not notes and row.md_path and Path(row.md_path).exists():
            try:
                data = self.session_store.load(Path(row.md_path))
                notes = data.notes or ""
            except Exception:  # pylint: disable=broad-except
                notes = ""

        enhanced = row.enhanced
        if not enhanced and row.md_path and Path(row.md_path).exists():
            try:
                data = self.session_store.load(Path(row.md_path))
                enhanced = data.enhanced
            except Exception:  # pylint: disable=broad-except
                enhanced = None

        self.session_state["transcript"] = transcript
        self.session_state["notes"] = notes
        self.session_state["session_id"] = session_id
        self.session_state["enhanced"] = enhanced
        self.word_count = sum(len(t["text"].split()) for t in transcript)
        self.notes_word_count = len(notes.split()) if notes else 0
        # Loaded session is already fully in SQL — nothing to re-flush.
        self._last_flushed_idx = len(transcript)

        # Update notes textarea text (TextArea keeps text in .text).
        try:
            notes_widget = self.query_one("#notes-area", TextArea)
            notes_widget.text = notes
        except Exception:  # pylint: disable=broad-except
            pass

        self._current_partial = ""
        # Resume the elapsed clock from where it was left.
        self._elapsed = int(row.elapsed_sec or row.duration_sec or 0)
        self._render_transcript()
        self.notify(f"Loaded session {session_id}")

    # -- Tab: cycle focus between App (keybindings) ↔ Notes (text input) ---

    def action_focus_next(self) -> None:
        """Toggle focus between the Notes TextArea and the App.

        Required because TextArea consumes Space/Enter when focused;
        the user must be able to *escape* back to the App to use bindings.
        """
        if self._enhancing:
            return
        try:
            focused = self.focused
        except Exception:
            focused = None
        # If the TextArea (or any descendant of NotesPanel) currently has
        # focus, drop focus entirely so App-level bindings can fire.
        try:
            notes = self.query_one("#notes-area", TextArea)
        except Exception:
            notes = None
        if notes is not None and focused is not None and (
            focused is notes or notes in focused.walk_children(False) or focused in notes.ancestors
        ):
            # Clearing focus is the correct way to "return focus to the
            # App" — Textual routes key events through the focused
            # widget, so dropping focus falls back to the App bindings.
            self.screen.set_focus(None)
        else:
            # Otherwise jump into the notes area so the user can type.
            if notes is not None:
                notes.focus()


    # -- E: enhance transcript -----------------------------------------

    def action_enhance(self) -> None:
        """Enhance transcript with an LLM (runs in daemon thread)."""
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
        """Called in the asyncio thread when LLM enhancement succeeds."""
        self.session_state["enhanced"] = result
        self._enhancing = False
        self.notify("Enhancement complete")
        self._save_session()

    def _on_enhance_error(self, error: str) -> None:
        """Called in the asyncio thread when LLM enhancement fails."""
        self._enhancing = False
        self.notify(f"Enhancement failed: {error}", severity="error")

    # -- Ctrl+O: open sessions folder ------------------------------------

    def action_open_sessions_folder(self) -> None:
        """Reveal the sessions directory in the OS file manager."""
        if self._enhancing:
            return
        from core.locations import sessions_dir
        path = str(sessions_dir())
        try:
            if sys.platform == "win32":
                os.startfile(path)  # noqa: S606
            elif sys.platform == "darwin":
                subprocess.Popen(["open", path])
            else:
                subprocess.Popen(["xdg-open", path])
            self.notify(f"\\[FOLDER\\] {path}", title="Sessions folder", timeout=4)
        except Exception as exc:  # pylint: disable=broad-except
            self.notify(f"Could not open folder: {exc}", severity="error")

    # -- Ctrl+Shift+C: copy transcript to clipboard --------------------

    def action_copy_transcript(self) -> None:
        """Copy the current transcript to the system clipboard.

        Tries ``pyperclip`` first (broad terminal support); falls back to
        Textual's OSC 52 ``copy_to_clipboard`` for terminal-only setups.
        """
        if self._enhancing:
            return
        text = "\n".join(
            f"[{e['time']}] {e['text']}" for e in self.session_state["transcript"]
        )
        if not text.strip():
            self.notify("Nothing to copy yet — transcript is empty",
                       severity="warning")
            return
        copied_via: str
        try:
            import pyperclip  # type: ignore[import-not-found]
            pyperclip.copy(text)
            copied_via = "system clipboard"
        except Exception:  # pylint: disable=broad-except
            self.copy_to_clipboard(text)
            copied_via = "terminal clipboard"
        wc = len(text.split())
        self.notify(
            f"\\[COPY\\] Copied {wc} words via {copied_via}",
            title="Transcript",
            timeout=2,
        )

    # -- ?: help overlay -----------------------------------------------

    def action_help(self) -> None:
        """Toggle the keybinding help overlay.

        If HelpScreen is already on top, pop it instead of stacking a
        duplicate. This protects against double-presses that could
        otherwise push the overlay twice.
        """
        if isinstance(self.screen, HelpScreen):
            self.pop_screen()
            return
        self.push_screen(HelpScreen())

    # ------------------------------------------------------------------
    # Session persistence helpers
    # ------------------------------------------------------------------

    def _save_session(self) -> None:
        """Build ``SessionData`` from ``session_state`` and persist."""
        if not self.session_state["transcript"]:
            self.notify("Nothing to save — transcript is empty", severity="warning")
            return

        sid = self.session_state["session_id"]
        # Use the existing auto-title if present, else fall back to date.
        title = sid
        try:
            row = self.session_db.get_session(sid)
            if row and row.title and not row.title.startswith("20"):
                title = row.title
        except Exception:  # pylint: disable=broad-except
            pass

        transcript = list(self.session_state["transcript"])
        started_at = (
            datetime.fromtimestamp(self._session_start_time).isoformat(timespec="seconds")
            if self._session_start_time else ""
        )
        ended_at = datetime.now().isoformat(timespec="seconds")

        # Resolve device name for the frontmatter
        device_idx = getattr(self.args, "device", None)
        device_name = ""
        if device_idx is not None:
            try:
                from core.audio_capture import list_loopback_devices
                for d in list_loopback_devices():
                    if d["index"] == device_idx:
                        device_name = d["name"]
                        break
            except Exception:  # pylint: disable=broad-except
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
            path = self.session_store.save(data, session_id=sid)
            # Persist rich state to SQLite so the session can be fully
            # resumed later — notes, enhanced text, and elapsed time are
            # the source of truth here (MD is just a human-readable export).
            try:
                self.session_db.update_session_meta(
                    sid,
                    title=title,
                    notes=self.session_state["notes"],
                    enhanced=self.session_state.get("enhanced"),
                    elapsed_sec=float(self._elapsed),
                    capture_active=self.state == "listening",
                )
            except Exception:  # pylint: disable=broad-except
                pass
            self.notify(f"Session saved: {path.name}")
        except OSError as exc:
            self.notify(f"Could not save session — {exc}", severity="error")

    def _auto_save(self) -> None:
        """Save only if there is transcript content (used on crash / quit)."""
        if self.session_state["transcript"]:
            self._save_session()

    # ------------------------------------------------------------------
    # Utility
    # ------------------------------------------------------------------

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
        """Strip any leading portion of ``new_text`` that already appears at
        the tail of the recent transcript (sliding-window overlap).

        Delegates to :func:`core.audio_buffer._strip_prefix`, which uses a
        difflib longest-matching-block comparison on normalized words — this
        tolerates the ASR model re-phrasing the overlap region mid-window
        (e.g. "conoces" → "conoce"), which naive suffix/prefix equality
        missed and caused duplicated lines on screen.

        Returns the de-overlapped text (may be empty if fully duplicated).
        """
        from core.audio_buffer import _strip_prefix

        if not history:
            return new_text.strip()
        recent = " ".join(history[-max_lookback:]).strip()
        if not recent:
            return new_text.strip()
        return _strip_prefix(recent, new_text)