"""DashboardHeader — composite top bar with session title, state, elapsed, word count, device."""

from __future__ import annotations

import time

from textual.app import ComposeResult
from textual.containers import Horizontal
from textual.reactive import reactive
from textual.widgets import Input, Static
from textual.widget import Widget


class DashboardHeader(Widget):
    """Top bar showing the current session title, capture state, elapsed
    time, word counts, and device.

    The session title is the most prominent element (sticky accent row,
    per opencode/VS Code inline-edit research): it shows which session
    you are in at a glance and is editable inline with ``F2`` (or click).
    """

    DEFAULT_CSS = """
    DashboardHeader {
        dock: top;
        height: 1;
        padding: 0 1;
        background: $surface;
        color: $text;
        layout: horizontal;
    }

    DashboardHeader.-idle { background: $success 20%; }
    DashboardHeader.-listening { background: $warning 30%; }
    DashboardHeader.-loading { background: $primary 30%; }
    DashboardHeader.-error { background: $error 40%; }

    #dh-title {
        color: $accent;
        text-style: bold;
        width: 1fr;
    }
    #dh-edit {
        width: 40%;
        max-width: 60;
    }
    #dh-edit.-hidden { display: none; }
    """

    state: reactive[str] = reactive("idle", init=False)
    title: reactive[str] = reactive("", init=False)

    _STATE_ICONS = {
        "idle": ("●", "green"),
        "listening": ("●", "yellow"),
        "loading": ("\\[○\\]", "blue"),
        "error": ("\\[X\\]", "red"),
    }

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self._editing = False

    def compose(self) -> ComposeResult:
        yield Static("", id="dh-title")
        yield Input(id="dh-edit", classes="-hidden")

    def on_mount(self) -> None:
        self.state = getattr(self.app, "state", "idle")
        self._refresh_title_from_db()
        self.set_interval(1.0, self._tick)
        self.watch(self.app, "state", self._on_state_change)
        self.watch(self.app, "session_state", self._on_session_change)

    # ------------------------------------------------------------------
    # Title sync
    # ------------------------------------------------------------------

    def _refresh_title_from_db(self) -> None:
        sid = getattr(self.app, "session_state", {}).get("session_id")
        if not sid:
            self.title = ""
            return
        try:
            row = self.app.session_db.get_session(sid)
            self.title = (row.title or sid) if row else sid
        except Exception:  # pylint: disable=broad-except
            self.title = sid
        self._update_title_widget()

    def _on_session_change(self, _value) -> None:
        if self._editing:
            return
        self._refresh_title_from_db()

    def _on_state_change(self, value: str) -> None:
        self.state = value
        for cls in ("-idle", "-listening", "-loading", "-error"):
            self.set_class(value in cls, cls)

    def _update_title_widget(self) -> None:
        try:
            self.query_one("#dh-title", Static).update(self._render_line())
        except Exception:  # pylint: disable=broad-except
            pass

    def _tick(self) -> None:
        if self._editing:
            return
        self._update_title_widget()

    # ------------------------------------------------------------------
    # Inline title editing (F2 / click) — Enter saves, Esc cancels, blur saves
    # ------------------------------------------------------------------

    def start_edit(self) -> None:
        if self._editing:
            return
        self._editing = True
        # Capture the current display title ONCE so the 1Hz _tick can't
        # overwrite it mid-edit (and so we restore the same text on cancel).
        self._edit_original = self.title or ""
        editor = self.query_one("#dh-edit", Input)
        editor.value = self._edit_original
        editor.remove_class("-hidden")
        try:
            self.query_one("#dh-title", Static).display = False
        except Exception:  # pylint: disable=broad-except
            pass
        # Focus + select-all must run AFTER the widget is shown, otherwise
        # Textual drops the selection (this was why the prior title didn't
        # appear selected / editable in the real terminal).
        editor.focus()
        self.call_after_refresh(editor.select_all)

    def _commit_edit(self) -> None:
        if not self._editing:
            return
        self._editing = False
        editor = self.query_one("#dh-edit", Input)
        new_title = editor.value.strip()
        editor.add_class("-hidden")
        editor.blur()
        try:
            self.query_one("#dh-title", Static).display = True
        except Exception:  # pylint: disable=broad-except
            pass
        if new_title and new_title != self.title:
            self.title = new_title
            sid = getattr(self.app, "session_state", {}).get("session_id")
            if sid:
                try:
                    self.app.session_db.update_session_meta(sid, title=new_title)
                    self.app.notify(f"Renamed session: {new_title}")
                except Exception:  # pylint: disable=broad-except
                    pass
        self._update_title_widget()

    def _cancel_edit(self) -> None:
        if not self._editing:
            return
        self._editing = False
        editor = self.query_one("#dh-edit", Input)
        editor.add_class("-hidden")
        editor.blur()
        try:
            self.query_one("#dh-title", Static).display = True
        except Exception:  # pylint: disable=broad-except
            pass
        self._update_title_widget()

    def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "dh-edit":
            self._commit_edit()

    def on_key(self, event) -> None:
        if self._editing and event.key == "escape":
            self._cancel_edit()
            event.stop()

    def on_click(self, _event) -> None:
        if not self._editing:
            self.start_edit()

    # ------------------------------------------------------------------
    # Rendering
    # ------------------------------------------------------------------

    def _elapsed_str(self) -> str:
        state = getattr(self.app, "state", "idle")
        start = getattr(self.app, "_session_start_time", None)
        if state == "listening" and start:
            elapsed = max(0, int(time.time() - start))
        else:
            elapsed = int(getattr(self.app, "_elapsed", 0) or 0)
        m, s = divmod(elapsed, 60)
        if elapsed >= 3600:
            h, rem = divmod(elapsed, 3600)
            m, s = divmod(rem, 60)
            return f"{h}:{m:02d}:{s:02d}"
        return f"{m}:{s:02d}"

    def _render_line(self) -> str:
        state = getattr(self.app, "state", "idle")
        icon, colour = self._STATE_ICONS.get(state, ("●", "green"))
        elapsed = self._elapsed_str()
        words = getattr(self.app, "word_count", 0)
        notes = getattr(self.app, "notes_word_count", 0)
        wpm = getattr(self.app, "wpm", 0.0)
        device = self._device_name()
        audio_level = float(getattr(self.app, "audio_level", 0.0) or 0.0)
        word_label = "1 word" if words == 1 else f"{words} words"
        notes_label = "1 note" if notes == 1 else f"{notes} notes"

        if state == "listening":
            left = f"[bold {colour}]LISTENING[/]"
        elif state == "loading":
            left = f"[bold {colour}]LOADING MODEL…[/]"
        elif state == "error":
            left = f"[bold {colour}]ERROR[/]"
        else:
            left = f"[bold {colour}]IDLE[/]"

        # Audio activity indicator: [MIC] when there's audio energy, [MUTE] on
        # silence. Cheap UX feedback that the loopback is live.
        mic = "\\[MIC\\]" if audio_level > 0.01 else "\\[MUTE\\]"

        # Show WPM only once it's meaningful (>= 8 words, > 0).
        wpm_str = f"  [accent]{wpm} wpm[/]" if wpm > 0 else ""

        right = (
            f"[dim]{elapsed}[/]   "
            f"[bold]{words}[/] [dim]{word_label}[/]{wpm_str}   "
            f"{mic} [dim]{device}[/]   "
            f"[dim]{notes} {notes_label}[/]"
        )
        title = self.title or "(untitled)"
        return f"{icon} {left}   [accent]\\[NOTE\\] {title}[/]   {right}"

    def _device_name(self) -> str:
        """Resolve a human-readable label for the capture device.

        Falls back to ``#<index>`` when the name can't be resolved
        (e.g. device disconnected, or running without permissions).
        """
        args = getattr(self.app, "args", None)
        device = getattr(args, "device", None) if args else None
        if device is None:
            # Auto-detected path: ask the pipeline runner which device
            # was actually chosen and surface its display name.
            runner = getattr(self.app, "runner", None)
            chosen = getattr(runner, "device_name", None) if runner else None
            return chosen or "default"
        try:
            from core.audio_capture import list_loopback_devices
            for d in list_loopback_devices():
                if d["index"] == device:
                    return d["name"]
        except Exception:  # pylint: disable=broad-except
            pass
        return f"#{device}"
