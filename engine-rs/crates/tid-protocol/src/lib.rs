//! Wire types for talkitdown's engine stdio JSON IPC contract.
//!
//! Mirrors `engine/main.py` exactly so the Rust engine is a drop-in
//! replacement for the Python one:
//!
//! - Requests arrive on stdin, one JSON object per line:
//!   `{"cmd": "...", "args": {...}, "id": <any JSON>}` — `args` and `id`
//!   are optional (`args` defaults to `{}`).
//! - Replies go to stdout, one JSON object per line:
//!   `{"id": ..., "result": ...}` on success, `{"id": ..., "error": "..."}`
//!   on failure. Replies are only emitted when the request carried an `id`.
//! - Events go to stdout, one JSON object per line:
//!   `{"event": "<EventName>", "data": {...}}`.
//!
//! Bytes in, bytes out: no length prefixes, no framing beyond the newline,
//! and every write must be flushed immediately (the Python side uses
//! `print(..., flush=True)`).

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// One request line from a client. `args` defaults to an empty object,
/// matching Python's `msg.get("args") or {}`.
#[derive(Debug, Clone, PartialEq)]
pub struct Request {
    pub cmd: String,
    pub args: Value,
    pub id: Option<Value>,
}

/// Parse failure modes for a request line.
#[derive(Debug, thiserror::Error, PartialEq)]
pub enum RequestError {
    /// The line is not valid JSON at all — no `id` can be recovered, so the
    /// caller may only emit an ERROR event (never an error reply).
    #[error("invalid JSON")]
    InvalidJson,
    /// Valid JSON but not shaped like a request (missing `cmd`, not an
    /// object, ...). The raw `id` is preserved for an error reply when
    /// present, matching `dispatch_line`'s behavior.
    #[error("not a request: {0:?}")]
    Malformed(Option<Value>),
}

impl Request {
    pub fn parse(line: &str) -> Result<Request, RequestError> {
        let value: Value =
            serde_json::from_str(line).map_err(|_| RequestError::InvalidJson)?;
        let id = value.get("id").cloned().filter(|v| !v.is_null());
        let cmd = value
            .get("cmd")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .ok_or_else(|| RequestError::Malformed(id.clone()))?;
        let args = value.get("args").cloned().unwrap_or_else(|| Value::Object(Default::default()));
        if !args.is_object() {
            return Err(RequestError::Malformed(id));
        }
        Ok(Request { cmd, args, id })
    }
}

/// One reply line to stdout. Only emitted for requests that carried an `id`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Reply {
    Result { id: Value, result: Value },
    Error { id: Value, error: String },
}

impl Reply {
    pub fn to_line(&self) -> String {
        serde_json::to_string(self).expect("reply serialization cannot fail")
    }
}

/// Bus event names, mirroring `engine/events/event_types.py` verbatim.
/// The wire spelling is what clients subscribe to; do not reword these.
pub mod event_names {
    pub const AUDIO_STARTED: &str = "AudioStarted";
    pub const PARTIAL_TRANSCRIPT: &str = "PartialTranscript";
    pub const FINAL_TRANSCRIPT: &str = "FinalTranscript";
    pub const RECORDING_STOPPED: &str = "RecordingStopped";
    pub const DICTATION_TOGGLE: &str = "DictationToggle";
    pub const ERROR: &str = "Error";
    pub const MODEL_DOWNLOADING: &str = "ModelDownloading";
    pub const MODEL_DOWNLOADED: &str = "ModelDownloaded";
    pub const SETTINGS_CHANGED: &str = "SettingsChanged";
    pub const TITLE_UPDATED: &str = "TitleUpdated";
    pub const BACKEND_REPORTED: &str = "BackendReported";
    pub const SUMMARIZE_STREAM: &str = "SummarizeStream";
}

/// One event line to stdout: `{"event": name, "data": {...}}`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Event {
    pub event: String,
    #[serde(default)]
    pub data: Value,
}

impl Event {
    pub fn new(event: &str, data: Value) -> Event {
        Event { event: event.to_owned(), data }
    }

    pub fn error(message: &str) -> Event {
        Event::new(
            event_names::ERROR,
            serde_json::json!({ "message": message }),
        )
    }

    pub fn to_line(&self) -> String {
        serde_json::to_string(self).expect("event serialization cannot fail")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_request_with_args_and_id() {
        let req = Request::parse(r#"{"cmd":"get_settings","args":{"a":1},"id":42}"#).unwrap();
        assert_eq!(req.cmd, "get_settings");
        assert_eq!(req.args, json!({"a": 1}));
        assert_eq!(req.id, Some(json!(42)));
    }

    #[test]
    fn args_defaults_to_empty_object_and_id_to_none() {
        let req = Request::parse(r#"{"cmd":"stop_transcription"}"#).unwrap();
        assert_eq!(req.args, json!({}));
        assert_eq!(req.id, None);
    }

    #[test]
    fn null_id_is_treated_as_no_id() {
        let req = Request::parse(r#"{"cmd":"x","id":null}"#).unwrap();
        assert_eq!(req.id, None);
    }

    #[test]
    fn invalid_json_reports_invalid_json() {
        assert_eq!(Request::parse("not json"), Err(RequestError::InvalidJson));
    }

    #[test]
    fn valid_json_without_cmd_is_malformed_with_recoverable_id() {
        let err = Request::parse(r#"{"id":7}"#).unwrap_err();
        assert_eq!(err, RequestError::Malformed(Some(json!(7))));
    }

    #[test]
    fn non_object_args_is_malformed() {
        let err = Request::parse(r#"{"cmd":"x","args":[1]}"#).unwrap_err();
        assert_eq!(err, RequestError::Malformed(None));
    }

    #[test]
    fn reply_result_serializes_like_python() {
        let reply = Reply::Result { id: json!(1), result: json!({"ok": true}) };
        assert_eq!(reply.to_line(), r#"{"id":1,"result":{"ok":true}}"#);
    }

    #[test]
    fn reply_error_serializes_like_python() {
        let reply = Reply::Error { id: json!("req-9"), error: "boom".into() };
        assert_eq!(reply.to_line(), r#"{"id":"req-9","error":"boom"}"#);
    }

    #[test]
    fn event_serializes_like_python_emitter() {
        let event = Event::new(event_names::FINAL_TRANSCRIPT, json!({"text": "hola"}));
        assert_eq!(
            event.to_line(),
            r#"{"event":"FinalTranscript","data":{"text":"hola"}}"#
        );
    }

    #[test]
    fn error_event_carries_message_key() {
        let event = Event::error("boom");
        assert_eq!(event.data, json!({"message": "boom"}));
    }
}
