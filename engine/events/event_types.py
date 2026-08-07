"""Event name constants published on and subscribed to via bus.py."""

AUDIO_STARTED = "AudioStarted"
PARTIAL_TRANSCRIPT = "PartialTranscript"
FINAL_TRANSCRIPT = "FinalTranscript"
RECORDING_STOPPED = "RecordingStopped"
DICTATION_TOGGLE = "DictationToggle"
ERROR = "Error"
# First-run model download (~670MB from HuggingFace) -- fired once before the
# blocking download starts so the UI can show *something* other than a
# frozen "Starting..." for however long that takes.
MODEL_DOWNLOADING = "ModelDownloading"
MODEL_DOWNLOADED = "ModelDownloaded"
# Fired whenever set_settings() persists a change -- lets every open window
# (main + overlay, each its own renderer/store instance) converge on the same
# settings without polling, instead of only ever seeing them fresh on mount.
SETTINGS_CHANGED = "SettingsChanged"
