"""SessionCommandProvider — fuzzy-searchable command palette entries.

Registers a small, opinionated set of actions so users don't need to
memorise keybindings. Implemented as a Textual :class:`~textual.command.Provider`
so the palette handles fuzzy matching, scoring, and keybinding.

The provider is *dynamic* — every :meth:`search` call reads from the
app's current state (transcript presence, capture state, etc.) so its
suggestions stay in sync with reality.

There is also a discover() implementation so the palette shows a
useful default set of hits even when the input is empty.
"""
from __future__ import annotations

from typing import TYPE_CHECKING

from textual.command import DiscoveryHit, Hit, Provider

if TYPE_CHECKING:
    from apps.tui.tui import TalkitdownApp


class SessionCommandProvider(Provider):
    """Fuzzy-searchable menu of session-level operations."""

    def _app(self) -> "TalkitdownApp":
        # self.app is set by Textual when the provider is mounted.
        from apps.tui.tui import TalkitdownApp  # local import avoids cycles
        assert isinstance(self.app, TalkitdownApp)
        return self.app

    async def discover(self) -> list[DiscoveryHit]:
        """Default hits shown when the palette input is empty."""
        app = self._app()
        hits: list[DiscoveryHit] = []

        # Always-available commands
        hits.append(DiscoveryHit(
            "New empty session",  # displayed text
            self.app.action_new_session,
            help="Start a fresh empty session (Ctrl+T)",
        ))
        hits.append(DiscoveryHit(
            "Browse & open sessions",
            self.app.action_list_sessions,
            help="Show a fuzzy-searchable list of past sessions (Ctrl+L)",
        ))
        hits.append(DiscoveryHit(
            "Rename current session",
            self.app.action_rename_session,
            help="Edit the session title inline (F2)",
        ))
        hits.append(DiscoveryHit(
            "Resume last session",
            self.app.action_resume_last,
            help="Open the most recently-created session (Ctrl+R)",
        ))
        hits.append(DiscoveryHit(
            "Save current session",
            self.app.action_save_session,
            help="Persist transcript + notes to MD and SQLite (Ctrl+S)",
        ))

        # Conditional commands
        if app.state == "listening":
            hits.append(DiscoveryHit(
                "Stop capture",
                self.app.action_toggle_capture,
                help="Stop the audio capture pipeline (Space)",
            ))
        elif app.state in ("idle", "error"):
            hits.append(DiscoveryHit(
                "Start capture",
                self.app.action_toggle_capture,
                help="Begin capturing system audio (Space)",
            ))

        if app.session_state.get("transcript"):
            hits.append(DiscoveryHit(
                "Enhance transcript with LLM",
                self.app.action_enhance,
                help="Run the configured LLM to clean filler words (E)",
            ))

        hits.append(DiscoveryHit(
            "Toggle notes panel focus",
            self.app.action_focus_notes,
            help="Move caret to the notes area (N)",
        ))
        hits.append(DiscoveryHit(
            "Toggle help",
            self.app.action_help,
            help="Show keybindings overlay (?)",
        ))
        hits.append(DiscoveryHit(
            "Quit talkitdown",
            self.app.action_quit,
            help="Auto-save and exit (Q)",
        ))
        return hits

    async def search(self, query: str) -> list[Hit]:
        """Fuzzy-match the user's query against static commands.

        We use Textual's :class:`Matcher` so the scoring is consistent
        with the rest of the palette (matches in display order, etc.).
        """
        matcher = self.matcher(query)
        app = self._app()

        candidates: list[tuple[str, str, object, str | None]] = []
        # tuple: (display_name, summary, callback, optional help)

        candidates.append(("New session", "start fresh", app.action_new_session, "Ctrl+T"))
        candidates.append(("Sessions", "browse past sessions", app.action_list_sessions, "Ctrl+L"))
        candidates.append(("Resume last", "open most-recent session", app.action_resume_last, "Ctrl+R"))
        candidates.append(("Save", "persist current", app.action_save_session, "Ctrl+S"))

        if app.state == "listening":
            candidates.append(("Stop capture", "stop recording", app.action_toggle_capture, "Space"))
        else:
            candidates.append(("Start capture", "begin recording", app.action_toggle_capture, "Space"))

        if app.session_state.get("transcript"):
            candidates.append(("Enhance", "clean transcript with LLM", app.action_enhance, "E"))

        candidates.append(("Notes", "focus notes area", app.action_focus_notes, "N"))
        candidates.append(("Help", "show keybindings", app.action_help, "?"))
        candidates.append(("Quit", "exit and auto-save", app.action_quit, "Q"))

        hits: list[Hit] = []
        for display, summary, callback, key in candidates:
            # Include the keybinding as part of the searchable string so
            # e.g. "ctrl+s" finds the Save command.
            score = matcher.match(display)
            if score <= 0:
                continue
            help_text = f"{summary} ({key})" if key else summary
            hits.append(Hit(
                score,
                display,           # match_display
                callback,
                text=display,      # the user's search target if Enter pressed
                help=help_text,
            ))
        return hits
