"""Floating always-on-top overlay showing live transcript text, outside the terminal.

Runs as a separate OS process, not a thread: creating QApplication off the
main thread reliably segfaults on interpreter exit even when properly
quit()+joined (reproduced directly, independent of this app). A distinct
process gives Qt its own real main thread, avoiding the conflict with
Textual's asyncio loop in this process.
"""
import multiprocessing
import queue


def _overlay_main(text_queue, visible_event, shutdown_event):
    from PySide6.QtCore import Qt, QTimer
    from PySide6.QtGui import QColor
    from PySide6.QtWidgets import QApplication, QGraphicsDropShadowEffect, QLabel, QWidget

    margin = 32  # room around the card for the drop shadow to render into, unclipped
    card_width, card_height = 640, 90

    app = QApplication([])
    card = QWidget()
    card.setWindowFlags(Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool)
    card.setAttribute(Qt.WA_TranslucentBackground)
    card.resize(card_width + margin * 2, card_height + margin * 2)

    label = QLabel(card)
    label.setGeometry(margin, margin, card_width, card_height)
    label.setWordWrap(True)
    label.setAlignment(Qt.AlignVCenter | Qt.AlignLeft)
    label.setStyleSheet(
        "background-color: rgba(24, 24, 27, 235);"
        "color: white;"
        "border-radius: 18px;"
        "padding: 16px 22px;"
        "font-size: 15px;"
        "font-family: 'Segoe UI';"
    )
    shadow = QGraphicsDropShadowEffect(label)
    shadow.setBlurRadius(40)
    shadow.setOffset(0, 8)
    shadow.setColor(QColor(0, 0, 0, 160))
    label.setGraphicsEffect(shadow)

    screen = QApplication.primaryScreen().availableGeometry()
    card.move(
        screen.center().x() - card.width() // 2,
        screen.bottom() - card.height() - 60,
    )

    shown = False

    def _poll():
        nonlocal shown
        if shutdown_event.is_set():
            app.quit()
            return
        try:
            while True:
                label.setText(text_queue.get_nowait() or "")
        except queue.Empty:
            pass
        if visible_event.is_set() and not shown:
            card.show()
            shown = True
        elif not visible_event.is_set() and shown:
            card.hide()
            shown = False

    timer = QTimer()
    timer.timeout.connect(_poll)
    timer.start(100)
    app.exec()


class OverlayWindow:
    """Controls the overlay subprocess from the main app process."""

    def __init__(self):
        self._text_queue: multiprocessing.Queue = multiprocessing.Queue()
        self._visible_event = multiprocessing.Event()
        self._shutdown_event = multiprocessing.Event()
        self._process: multiprocessing.Process | None = None

    @property
    def running(self) -> bool:
        return self._visible_event.is_set()

    def start(self) -> None:
        self._visible_event.set()
        if self._process is None:
            self._process = multiprocessing.Process(
                target=_overlay_main,
                args=(self._text_queue, self._visible_event, self._shutdown_event),
                daemon=True,
            )
            self._process.start()

    def push(self, text: str) -> None:
        """Callable from any thread — queues text for the overlay to display."""
        self._text_queue.put_nowait(text)

    def stop(self) -> None:
        """Hide the overlay for the rest of the session (process keeps running)."""
        self._visible_event.clear()

    def shutdown(self) -> None:
        """Stop the overlay process — call before process exit."""
        if self._process is None:
            return
        self._shutdown_event.set()
        self._process.join(timeout=2.0)
        if self._process.is_alive():
            self._process.terminate()
