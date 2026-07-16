"""Pipeline thread lifecycle, emit_jsonl monkey-patch, queue dispatch."""
import queue
import threading

import core.core
from core.transcriber import load_model


class PipelineRunner:
    """Manages the pipeline daemon thread and JSONL interception.

    The design uses a monkey-patch on ``core.core.emit_jsonl`` to redirect
    JSONL output from stdout into a thread-safe ``queue.Queue``.  A second
    daemon thread reads from that queue and dispatches records to the asyncio
    event loop via a user-supplied callback (the Textual app's
    ``call_from_thread`` bridge).

    Thread architecture::

        Main (asyncio) ──► start() ──► worker (run_pipeline) ──► emit_jsonl → Queue
                                            │
                        dispatch thread ──► Queue.get() ──► callback(record)
    """

    def __init__(self, dispatch_callback=None):
        self.jsonl_queue: queue.Queue = queue.Queue(maxsize=500)
        self.shutdown_event = threading.Event()
        self.error: str | None = None

        self._thread: threading.Thread | None = None
        self._dispatch_thread: threading.Thread | None = None
        self._dispatch_callback = dispatch_callback
        self._original_emit = None

    # ------------------------------------------------------------------
    # Monkey-patched emit
    # ------------------------------------------------------------------

    def _patched_emit(self, type_, text, start, end, level=0.0):
        """Replacement for ``core.core.emit_jsonl`` — push to queue."""
        record = {
            "type": type_,
            "text": text,
            "start": round(start, 2),
            "end": round(end, 2),
            "level": round(float(level), 3),
        }
        try:
            self.jsonl_queue.put(record, timeout=1.0)
        except queue.Full:
            pass  # silently drop oldest if backlog is extreme

    # ------------------------------------------------------------------
    # Dispatch loop (daemon thread)
    # ------------------------------------------------------------------

    def _dispatch_loop(self):
        """Pull from ``jsonl_queue`` and dispatch via callback.

        Each record is passed to the user-provided callback, which the
        Textual app wires to ``app.call_from_thread(asyncio_queue.put)``.
        """
        while not self.shutdown_event.is_set():
            try:
                record = self.jsonl_queue.get(timeout=0.5)
            except queue.Empty:
                continue

            if self._dispatch_callback is not None:
                self._dispatch_callback(record)

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def start(self, args) -> bool:
        """Validate model, patch ``emit_jsonl``, spawn threads.

        Returns ``True`` on success, ``False`` if model loading failed
        (``self.error`` will be set with the reason).
        """
        # Validate model synchronously — fail-fast before any thread
        try:
            model_dir = getattr(args, "model_dir", None)
            load_model(model_dir)
        except (SystemExit, Exception) as exc:
            self.error = f"Failed to load model: {exc}"
            return False

        # Patch emit_jsonl at module level
        self._original_emit = core.core.emit_jsonl
        core.core.emit_jsonl = self._patched_emit

        # Reset
        self.shutdown_event.clear()
        self.error = None

        # Spawn pipeline worker thread (daemon so exit is safe)
        self._thread = threading.Thread(
            target=core.core.run_pipeline,
            args=(args,),
            kwargs={"shutdown_event": self.shutdown_event},
            daemon=True,
        )
        self._thread.start()

        # Spawn dispatch thread (daemon)
        self._dispatch_thread = threading.Thread(
            target=self._dispatch_loop,
            daemon=True,
        )
        self._dispatch_thread.start()

        return True

    def stop(self):
        """Signal shutdown, join threads, restore original ``emit_jsonl``."""
        self.shutdown_event.set()

        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=5.0)

        if self._dispatch_thread is not None and self._dispatch_thread.is_alive():
            self._dispatch_thread.join(timeout=2.0)

        # Restore original (idempotent)
        if self._original_emit is not None:
            core.core.emit_jsonl = self._original_emit
            self._original_emit = None

    @property
    def is_running(self) -> bool:
        """Whether the pipeline thread is currently alive."""
        return self._thread is not None and self._thread.is_alive()
