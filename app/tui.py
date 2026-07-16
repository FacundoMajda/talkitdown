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
import threading
import time
from datetime import datetime
from pathlib import Path

from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.containers import Horizontal, Vertical
from textual.reactive import reactive
from textual.widgets import TextArea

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
        Binding("?", "help", "Help", priority=False),
    ]

    # ------------------------------------------------------------------
    # Reactives — the contract widgets read from
    # ------------------------------------------------------------------

    state: reactive[str] = reactive("idle")
    """idle | loading | listening | error"""
    audio_level: reactive[float] = reactive(0.0)
    """Normalized RMS (0.0–1.0) — consumed by :class:`LevelMeter`."""
    word_count: reactive[int] = reactive(0)
    """Word count of the live transcript — drives the dashboard header."""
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
        }

        # Pipeline integration
        self.runner = PipelineRunner(dispatch_callback=self._on_jsonl_record)
        self.session_store = SessionStore(session_dir=self._sessions_dir)

        # Internal
        self._asyncio_queue: asyncio.Queue = asyncio.Queue()
        self._current_partial: str = ""
        self._enhancing: bool = False
        self._elapsed: int = 0
        self._session_start_time: float | None = None
        self._draining = False

    @property
    def _sessions_dir(self) -> Path:
        return Path("sessions")

    # ------------------------------------------------------------------
    # Reactive wiring — keep derived values in sync
    # ------------------------------------------------------------------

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

    def on_mount(self) -> None:
        """Start draining the asyncio queue, optionally show EmptyState."""
        self.set_interval(0.05, self._drain_queue)

        # First-launch onboarding — only when there is no prior content.
        if not self._has_prior_sessions():
            self.push_screen(EmptyState())

    def _has_prior_sessions(self) -> bool:
        """True if there is at least one *real* session file.

        Ignores dotfiles like ``.gitkeep`` / ``.DS_Store`` so a fresh
        checkout still counts as "first launch".
        """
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
            self.session_state["transcript"].append({
                "time": ts,
                "text": record["text"],
                "start": record.get("start"),
                "type": "final",
            })
            self._current_partial = ""
            self.word_count = sum(
                len(e["text"].split()) for e in self.session_state["transcript"]
            )

        # Render the current state of the transcript
        self._render_transcript()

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
        """Synchronous start — model validation, thread spawn."""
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

        data = SessionData(
            date=datetime.now().isoformat(),
            duration_sec=self._elapsed,
            word_count=sum(len(t["text"].split()) for t in self.session_state["transcript"]),
            model=getattr(self.args, "model_dir", None) or "default",
            device=str(getattr(self.args, "device", "default")),
            audio_device="",
            transcript=list(self.session_state["transcript"]),
            notes=self.session_state["notes"],
            enhanced=self.session_state.get("enhanced"),
        )

        try:
            path = self.session_store.save(data)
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