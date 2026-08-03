"""Explicit engine lifecycle state -- replaces a scattered is_running/error
combination with one authoritative value the UI's status can always be
derived from.

    IDLE -> STARTING -> RECORDING -> STOPPING -> IDLE          (normal stop)
    IDLE -> STARTING -> RECORDING -> RECOVERING -> IDLE        (pipeline died on its own)
    IDLE -> STARTING -> IDLE                                    (model/session-create failure)

There is no separate terminal ERROR state that requires an app restart —
a failure always routes through RECOVERING (or straight back to IDLE, for
failures caught before anything was actually started) and lands on IDLE,
ready for a new start(). `last_error` carries the most recent failure
message/detail for the UI even after the state itself has recovered.
"""
from __future__ import annotations

from enum import Enum


class EngineState(Enum):
    IDLE = "Idle"
    STARTING = "Starting"
    RECORDING = "Recording"
    STOPPING = "Stopping"
    RECOVERING = "Recovering"
