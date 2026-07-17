"""Pipeline thread lifecycle, emit_jsonl monkey-patch, queue dispatch."""
import queue
import threading

import core.core
from core.transcriber import load_model


class PipelineRunner:
    """Manages the pipeline daemon thread and JSONL interception."""

    def __init__(self, dispatch_callback=None):
        self.jsonl_queue: queue.Queue = queue.Queue(maxsize=500)
        self.shutdown_event = threading.Event()
        self.error: str | None = None
        self.device_name: str = ""

        self._thread: threading.Thread | None = None
        self._dispatch_thread: threading.Thread | None = None
        self._dispatch_callback = dispatch_callback
        self._original_emit = None

    def _patched_emit(self, type_, text, start, end, level=0.0):
        """Replacement for core.core.emit_jsonl — push to queue instead of stdout."""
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
            pass

    def _dispatch_loop(self):
        """Pull from jsonl_queue and dispatch via callback."""
        while not self.shutdown_event.is_set():
            try:
                record = self.jsonl_queue.get(timeout=0.5)
            except queue.Empty:
                continue

            if self._dispatch_callback is not None:
                self._dispatch_callback(record)

    def start(self, args) -> bool:
        """Validate model, patch emit_jsonl, spawn threads. Returns True on success."""
        import argparse
        if not hasattr(args, "buffer_duration"):
            args = argparse.Namespace(
                device=getattr(args, "device", None),
                model_dir=getattr(args, "model_dir", None),
                buffer_duration=5.0,
                overlap_duration=2.0,
            )

        try:
            model_dir = getattr(args, "model_dir", None)
            load_model(model_dir)
        except (SystemExit, Exception) as exc:
            self.error = f"Failed to load model: {exc}"
            return False

        self._original_emit = core.core.emit_jsonl
        core.core.emit_jsonl = self._patched_emit

        self.shutdown_event.clear()
        self.error = None

        self._thread = threading.Thread(
            target=core.core.run_pipeline,
            args=(args,),
            kwargs={"shutdown_event": self.shutdown_event},
            daemon=True,
        )
        self._thread.start()

        def _pick_device_name() -> None:
            import time as _time
            for _ in range(50):
                _time.sleep(0.1)
                name = getattr(args, "device_name", "")
                if name:
                    self.device_name = name
                    return
        threading.Thread(target=_pick_device_name, daemon=True).start()

        self._dispatch_thread = threading.Thread(
            target=self._dispatch_loop,
            daemon=True,
        )
        self._dispatch_thread.start()

        return True

    def stop(self):
        """Signal shutdown, join threads, restore original emit_jsonl."""
        self.shutdown_event.set()

        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=5.0)

        if self._dispatch_thread is not None and self._dispatch_thread.is_alive():
            self._dispatch_thread.join(timeout=2.0)

        if self._original_emit is not None:
            core.core.emit_jsonl = self._original_emit
            self._original_emit = None

    @property
    def is_running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()
