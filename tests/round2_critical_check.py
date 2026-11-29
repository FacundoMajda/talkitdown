"""Round-2 critical-bug Pilot harness for the TUI UX overhaul.

Drives ``TalkitdownApp`` headlessly via ``Pilot`` and asserts each of
the five round-2 fixes:

  1. EmptyState Space dismissal — overlay dismisses, capture starts.
  2. Notes word count — keystroke updates title (not transcript count).
  3. Dashboard elapsed reset — idle renders 0:00 after a listening run.
  4. Help `?` and `Q` dismissal — pop overlay instead of nested/random.
  5. (Out-of-band — handled in engram.)

Usage::

    .venv/Scripts/python.exe tests/round2_critical_check.py
"""

from __future__ import annotations

import asyncio
import sys
import time
import types
from pathlib import Path

# ---------------------------------------------------------------------------
# Path setup — allow running from repo root without installing the package.
# ---------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# Stub the LLM enhancer so ``action_enhance`` doesn't try to hit a model.
# ---------------------------------------------------------------------------

class _StubEnhanceResult:
    text = "stub-enhanced"


class _StubProvider:
    def enhance(self, transcript, notes):
        return _StubEnhanceResult()


def _install_enhancer_stub() -> None:
    import engine.summaries.enhancer as enhancer

    enhancer.get_provider = lambda: _StubProvider()  # type: ignore[assignment]


# ---------------------------------------------------------------------------
# Stub EngineAPI so we don't actually open audio.
# ---------------------------------------------------------------------------

class _StubEngineAPI:
    """Replacement for ``EngineAPI`` that never spawns threads.

    Exposes a real session_store/db (pointed at a throwaway temp dir) since
    TalkitdownApp reads self.engine.session_store/self.engine.db directly —
    faking those out entirely would silently skip exercising real session
    persistence during these Pilot checks.
    """

    def __init__(self):
        import tempfile
        from pathlib import Path

        from engine.storage.markdown_export import SessionStore

        self.error: str | None = None
        self.device_name: str = ""
        self._running = False
        self.session_store = SessionStore(session_dir=Path(tempfile.mkdtemp(prefix="talkitdown-test-")))

    @property
    def db(self):
        return self.session_store.db

    def start_transcription(self, **kwargs) -> bool:
        self._running = True
        self.error = None
        return True

    def stop_transcription(self) -> None:
        self._running = False

    @property
    def is_running(self) -> bool:
        return self._running


def _install_runner_stub() -> None:
    import apps.tui.tui as tui_mod

    tui_mod.EngineAPI = _StubEngineAPI  # type: ignore[assignment, misc]


# ---------------------------------------------------------------------------
# Test harness
# ---------------------------------------------------------------------------

async def _drive(pilot, duration: float = 0.2) -> None:
    """Pump the pilot event loop briefly to let watchers tick."""
    await pilot.pause(duration)


async def _test_fix1_emptystate_space_dismiss(passed: list[str], failed: list[str]) -> None:
    """Fix 1: Space on EmptyState dismisses overlay AND starts capture."""
    print("\n[Fix 1] EmptyState Space dismissal")
    from apps.tui.tui import TalkitdownApp
    from apps.tui.widgets import EmptyState

    app = TalkitdownApp()
    async with app.run_test(size=(100, 30)) as pilot:
        await pilot.pause(0.05)
        # Push the overlay directly — on_mount's first-launch heuristic may
        # have been suppressed by previous sessions on disk.
        app.push_screen(EmptyState())
        await pilot.pause(0.05)
        assert isinstance(app.screen, EmptyState), (
            f"expected EmptyState on top, got {type(app.screen).__name__}"
        )
        before_state = app.state
        before_stack = len(app.screen_stack)

        # Press Space — should dismiss the overlay AND start capture.
        await pilot.press("space")
        await _drive(pilot, 0.15)  # let the set_timer(0.05) for start fire

        after_state = app.state
        after_stack = len(app.screen_stack)
        overlay_cleared = not isinstance(app.screen, EmptyState)

        ok = (
            overlay_cleared
            and after_state in ("loading", "listening")
            and after_stack < before_stack
        )
        msg = (
            f"  overlay cleared={overlay_cleared} state={before_state}->{after_state} "
            f"stack={before_stack}->{after_stack}"
        )
        if ok:
            passed.append("Fix 1: EmptyState Space dismissal")
            print(f"  PASS  {msg}")
        else:
            failed.append("Fix 1: EmptyState Space dismissal")
            print(f"  FAIL  {msg}")

        # Clean shutdown — stop capture if we accidentally started it.
        if app.state in ("listening", "loading"):
            app._do_stop_capture()


async def _test_fix2_notes_word_count(passed: list[str], failed: list[str]) -> None:
    """Fix 2: Notes title tracks note keystrokes, not transcript count."""
    print("\n[Fix 2] Notes word count from TextArea")
    from apps.tui.tui import TalkitdownApp
    from apps.tui.widgets import NotesPanel

    app = TalkitdownApp()
    async with app.run_test(size=(100, 30)) as pilot:
        await pilot.pause(0.05)

        # Simulate a transcript that already has 3 words so we can detect
        # a stale binding to ``word_count``.
        app.word_count = 3
        await _drive(pilot, 0.05)

        notes = app.query_one(NotesPanel)
        title_widget = notes.query_one("#notes-title")

        baseline = str(title_widget.content)

        # Type a 2-word note. Use ``insert`` to mimic user input rather
        # than poking the reactive directly.
        text_area = notes.query_one("#notes-area")
        text_area.insert("one two")
        await _drive(pilot, 0.1)

        after = str(title_widget.content)
        notes_count = app.notes_word_count
        transcript_count = app.word_count

        # Title should read "Notes — 2 words" (not 3).
        ok = "2 word" in after and notes_count == 2 and transcript_count == 3
        msg = (
            f"  title={after!r} notes_count={notes_count} transcript_count={transcript_count} "
            f"baseline={baseline!r}"
        )
        if ok:
            passed.append("Fix 2: Notes word count")
            print(f"  PASS  {msg}")
        else:
            failed.append("Fix 2: Notes word count")
            print(f"  FAIL  {msg}")


async def _test_fix3_dashboard_elapsed_reset(passed: list[str], failed: list[str]) -> None:
    """Fix 3: DashboardHeader elapsed shows 0:00 when idle (after listening)."""
    print("\n[Fix 3] Dashboard elapsed reset")
    from apps.tui.tui import TalkitdownApp
    from apps.tui.widgets import DashboardHeader

    def _ascii(s: object) -> str:
        """Render to plain ASCII for cp1252 consoles (Windows quirk)."""
        try:
            from rich.text import Text

            if isinstance(s, Text):
                return s.plain
        except Exception:
            pass
        return str(s).encode("ascii", "backslashreplace").decode("ascii")

    app = TalkitdownApp()
    async with app.run_test(size=(100, 30)) as pilot:
        await pilot.pause(0.05)

        header = app.query_one(DashboardHeader)
        # Pretend we just finished a 61-second session.
        app._session_start_time = time.time() - 61
        app.state = "listening"
        await _drive(pilot, 0.05)
        listening_render = _ascii(header.render())

        # Now stop capture. _do_stop_capture must clear _session_start_time
        # and DashboardHeader must render 0:00 in idle.
        app._do_stop_capture()
        await _drive(pilot, 0.05)
        idle_render = _ascii(header.render())

        start_time_cleared = app._session_start_time is None
        # Look for "0:00" in the idle render and not the stale listening value.
        ok = start_time_cleared and "0:00" in idle_render and "1:01" not in idle_render
        msg = f"  start_time_cleared={start_time_cleared} listening={listening_render!r} idle={idle_render!r}"
        if ok:
            passed.append("Fix 3: Dashboard elapsed reset")
            print(f"  PASS  {msg}")
        else:
            failed.append("Fix 3: Dashboard elapsed reset")
            print(f"  FAIL  {msg}")


async def _test_fix4_help_dismissal(passed: list[str], failed: list[str]) -> None:
    """Fix 4: HelpScreen dismisses with `?` and `Q`."""
    print("\n[Fix 4] Help `?` and `Q` dismissal")
    from apps.tui.tui import TalkitdownApp
    from apps.tui.widgets import HelpScreen

    app = TalkitdownApp()
    async with app.run_test(size=(100, 30)) as pilot:
        await pilot.pause(0.05)

        # ---- `?` dismissal ----
        app.action_help()
        await _drive(pilot, 0.05)
        before_help = isinstance(app.screen, HelpScreen)
        before_stack = len(app.screen_stack)

        await pilot.press("?")
        await _drive(pilot, 0.1)
        after_question = isinstance(app.screen, HelpScreen)
        after_stack_q = len(app.screen_stack)

        question_ok = before_help and not after_question and after_stack_q == before_stack - 1

        # ---- `Q` dismissal ----
        # Reset: open help again.
        if not isinstance(app.screen, HelpScreen):
            app.action_help()
            await _drive(pilot, 0.05)
        before_help = isinstance(app.screen, HelpScreen)
        before_stack = len(app.screen_stack)

        await pilot.press("q")
        await _drive(pilot, 0.1)
        after_q = isinstance(app.screen, HelpScreen)
        # The app should NOT have exited — pressing Q on HelpScreen should
        # only close the overlay.
        app_exited = app._exit

        q_ok = before_help and not after_q and not app_exited

        msg = (
            f"  ?: before_help={before_help} after_help={after_question} "
            f"stack {before_stack}->{after_stack_q}; "
            f"Q: before_help={before_help} after_help={after_q} app_exited={app_exited}"
        )
        if question_ok and q_ok:
            passed.append("Fix 4: Help `?` and `Q` dismissal")
            print(f"  PASS  {msg}")
        else:
            failed.append("Fix 4: Help `?` and `Q` dismissal")
            print(f"  FAIL  {msg}")

        # Best-effort cleanup — don't quit the app since Q was the test.
        try:
            app.exit()
        except Exception:
            pass


async def _test_existing_bindings_intact(passed: list[str], failed: list[str]) -> None:
    """Smoke check: other keybindings still work after the priority reshuffle."""
    print("\n[Regression] Other bindings intact (Ctrl+S, N, E, ?, Tab, Q)")
    from apps.tui.tui import TalkitdownApp
    from apps.tui.widgets import HelpScreen

    app = TalkitdownApp()
    async with app.run_test(size=(100, 30)) as pilot:
        await pilot.pause(0.05)

        # Ctrl+S — should not raise even with empty transcript.
        await pilot.press("ctrl+s")
        await _drive(pilot, 0.05)

        # `?` — should open help.
        await pilot.press("?")
        await _drive(pilot, 0.05)
        help_opened = isinstance(app.screen, HelpScreen)

        # Escape — closes help.
        await pilot.press("escape")
        await _drive(pilot, 0.05)
        help_closed = not isinstance(app.screen, HelpScreen)

        # N — focuses notes TextArea (we don't assert the focused widget,
        # just that no exception escaped).
        await pilot.press("n")
        await _drive(pilot, 0.05)

        # Tab — cycles focus.
        await pilot.press("tab")
        await _drive(pilot, 0.05)

        # E — no transcript, should notify and not crash.
        await pilot.press("e")
        await _drive(pilot, 0.05)

        ok = help_opened and help_closed
        msg = f"  help_opened={help_opened} help_closed={help_closed}"
        if ok:
            passed.append("Regression: bindings intact")
            print(f"  PASS  {msg}")
        else:
            failed.append("Regression: bindings intact")
            print(f"  FAIL  {msg}")

        try:
            app.exit()
        except Exception:
            pass


async def main() -> int:
    _install_enhancer_stub()
    _install_runner_stub()

    passed: list[str] = []
    failed: list[str] = []

    await _test_fix1_emptystate_space_dismiss(passed, failed)
    await _test_fix2_notes_word_count(passed, failed)
    await _test_fix3_dashboard_elapsed_reset(passed, failed)
    await _test_fix4_help_dismissal(passed, failed)
    await _test_existing_bindings_intact(passed, failed)

    print("\n" + "=" * 60)
    print(f"PASSED: {len(passed)}")
    for name in passed:
        print(f"  - {name}")
    if failed:
        print(f"FAILED: {len(failed)}")
        for name in failed:
            print(f"  - {name}")
        return 1
    print("All critical-bug fixes verified.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
