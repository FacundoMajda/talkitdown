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
# A session's auto-suggested title was written to the DB. Payload:
# {"session_id": str, "title": str}. Renderer refreshes history + the
# currentSessionTitle in the live store so the user sees the new title in
# the History list immediately, no manual refresh.
TITLE_UPDATED = "TitleUpdated"
# Fired once after the transcription model is loaded, reporting the real
# ONNX execution provider that ended up running (DmlExecutionProvider on
# Windows with onnxruntime-directml, CPU otherwise) and a rough
# real-time factor if available. Payload: {"backend": "dml"|"cuda"|"cpu",
# "rt_factor": float|None}.
BACKEND_REPORTED = "BackendReported"
# Streaming summary chunk. Payload: {"session_id": str, "template_id":
# str, "delta": str, "done": bool}. Final chunk has done=True.
SUMMARIZE_STREAM = "SummarizeStream"
