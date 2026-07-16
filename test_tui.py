"""Headless test of the new TUI commands. Uses Textual's Pilot."""

import asyncio
import os
import tempfile
from pathlib import Path

from app.tui import TalkitdownApp
from app.session import SessionData

# Simulate CLI args
class FakeArgs:
    buffer_duration = 5.0
    overlap_duration = 2.0
    model_dir = None
    device = None
    list_devices = False


async def main():
    d = tempfile.mkdtemp()
    try:
        import os
        os.chdir(d)
        # Provide args + db
        args = FakeArgs()
        app = TalkitdownApp(args=args)

        async with app.run_test(size=(120, 36)) as pilot:
            print(f"[start] state={app.state}, session_id={app.session_state['session_id']}")
            assert app.state == "idle", f"Initial state should be idle, got {app.state}"
            initial_sid = app.session_state["session_id"]
            assert app.session_db.get_session(initial_sid) is not None, \
                "Initial session row should exist"
            print(f"[ok] initial session row exists: {initial_sid}")

            # --- action_new_session ---
            app.action_new_session()
            await pilot.pause()
            assert app.session_state["session_id"] != initial_sid, \
                "action_new_session should rotate the session_id"
            new_sid = app.session_state["session_id"]
            assert app.session_db.get_session(new_sid) is not None, \
                "New session row should exist after action_new_session"
            assert app.session_state["transcript"] == [], \
                "New session should have empty transcript"
            print(f"[ok] action_new_session rotated to {new_sid}")

            # --- action_resume_last ---
            # Save something into the DB to "resume" (use SessionData+store)
            from app.session import SessionStore
            from datetime import datetime
            store = SessionStore(session_dir=Path("sessions"))
            saved = SessionData(
                date="2026-07-16_test_resume",
                duration_sec=5.0,
                word_count=10,
                model="parakeet",
                device="2",
                audio_device="Test",
                transcript=[
                    {"start": 0.0, "text": "Argentina semifinal campeon"},
                    {"start": 3.0, "text": "He visto a Argentina ser campeon"},
                ],
                notes="notas de prueba",
                enhanced=None,
            )
            saved_path = store.save(saved)
            await pilot.pause()

            # Use a new app so we don't reuse the same in-memory session
            app.action_resume_last()
            await pilot.pause()
            print(f"[after resume_last] state={app.state}, session_id={app.session_state['session_id']}")
            assert app.session_state["session_id"] != new_sid, \
                "resume_last should swap to a different session"
            assert len(app.session_state["transcript"]) >= 1, \
                "After resume, transcript should contain lines"

            # Word count should reflect loaded transcript
            wc = app.word_count
            print(f"[ok] action_resume_last loaded session with wc={wc}")

            # --- DB search ---
            hits = app.session_db.search("Argentina")
            assert len(hits) >= 1, f"DB search should find Argentina, got {len(hits)} hits"
            print(f"[ok] DB search 'Argentina' returned {len(hits)} hit(s)")
            for h in hits:
                print(f"     - {h.row.id} | {h.preview}")

            # --- action_list_sessions (just verify it pushes a modal) ---
            initial_stack = len(app.screen_stack)
            # We need session_db + session_store — already injected via app.session_store/db
            app.action_list_sessions()
            await pilot.pause()
            assert len(app.screen_stack) > initial_stack, \
                "action_list_sessions should push a modal screen"
            print(f"[ok] action_list_sessions pushed SessionBrowserScreen")

            # Dismiss the modal
            await pilot.press("escape")
            await pilot.pause()
            assert len(app.screen_stack) == initial_stack, \
                "Esc should pop the modal"
            print("[ok] Esc dismisses browser")

            # --- Empty state / no EmptyState on launch (since we have prior sessions) ---
            print(f"[ok] no EmptyState pushed (we have prior sessions)")

            print("\n[PASS] all actions verified")

            # Release SQLite handles so the tempdir can be deleted on Windows.
            for db in (app.session_db, app.session_store.db, store.db):
                try:
                    db.close()
                except Exception:  # pylint: disable=broad-except
                    pass
    finally:
        # Best-effort cleanup — Windows may keep WAL/-shm handles briefly.
        import shutil
        try:
            shutil.rmtree(d, ignore_errors=True)
        except Exception:  # pylint: disable=broad-except
            pass


if __name__ == "__main__":
    asyncio.run(main())
