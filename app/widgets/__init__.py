"""UI widgets for the talkitdown TUI.

Each widget lives in its own module and is re-exported here so the
application code can simply ``from app.widgets import DashboardHeader``.
"""
from app.widgets.action_footer import ActionFooter
from app.widgets.capture_button import CaptureButton
from app.widgets.dashboard_header import DashboardHeader
from app.widgets.empty_state import EmptyState
from app.widgets.help_screen import HelpScreen
from app.widgets.level_meter import LevelMeter
from app.widgets.notes_panel import NotesPanel
from app.widgets.session_browser import SessionBrowserScreen
from app.widgets.transcript_panel import TranscriptPanel

__all__ = [
    "ActionFooter",
    "CaptureButton",
    "DashboardHeader",
    "EmptyState",
    "HelpScreen",
    "LevelMeter",
    "NotesPanel",
    "SessionBrowserScreen",
    "TranscriptPanel",
]
