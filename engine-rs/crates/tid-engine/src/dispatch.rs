use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::Value;
use tid_protocol::{Event, Reply, Request, RequestError};

pub trait Sink {
    fn emit(&mut self, line: &str);
}

pub type Handler = Box<dyn Fn(&Value) -> Result<Value, String> + Send + Sync>;

pub const COMMAND_NAMES: &[&str] = &[
    "start_transcription",
    "stop_transcription",
    "search",
    "get_transcript",
    "export_session",
    "export_session_srt",
    "delete_session",
    "rename_session",
    "list_devices",
    "list_input_devices",
    "summarize",
    "summarize_structured",
    "summarize_stream",
    "cancel_summarize",
    "chat_stream",
    "list_templates",
    "list_llm_models",
    "set_llm_api_key",
    "check_llm_provider",
    "check_llm_health",
    "get_settings",
    "set_settings",
    "list_models",
    "download_model",
    "start_dictation",
    "stop_dictation",
    "transcribe_file",
];

pub struct Registry {
    handlers: BTreeMap<String, Handler>,
}

impl Registry {
    pub fn new() -> Registry {
        Registry { handlers: BTreeMap::new() }
    }

    pub fn with_handler(mut self, cmd: &str, handler: Handler) -> Registry {
        self.handlers.insert(cmd.to_owned(), handler);
        self
    }

    pub fn scaffold() -> Registry {
        let mut registry = Registry::new();
        for name in COMMAND_NAMES {
            let cmd = (*name).to_owned();
            registry.handlers.insert(
                cmd,
                Box::new(|_args| Err("not implemented in the rust engine yet".to_owned())),
            );
        }
        registry
    }

    pub fn production(state: crate::engine_state::StateRef) -> Registry {
        Registry::scaffold()
            .with_handler("start_transcription", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.start_transcription(args).map_err(|e| e.to_string()))
            })
            .with_handler("stop_transcription", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.stop_transcription().map_err(|e| e.to_string()))
            })
            .with_handler("search", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.search(args).map_err(|e| e.to_string()))
            })
            .with_handler("get_transcript", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.get_transcript(args).map_err(|e| e.to_string()))
            })
            .with_handler("delete_session", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.delete_session(args).map_err(|e| e.to_string()))
            })
            .with_handler("rename_session", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.rename_session(args).map_err(|e| e.to_string()))
            })
            .with_handler("list_devices", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.list_devices().map_err(|e| e.to_string()))
            })
            .with_handler("list_input_devices", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.list_input_devices().map_err(|e| e.to_string()))
            })
            .with_handler("get_settings", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.get_settings().map_err(|e| e.to_string()))
            })
            .with_handler("set_settings", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.set_settings(args).map_err(|e| e.to_string()))
            })
            .with_handler("summarize", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.summarize(args).map_err(|e| e.to_string()))
            })
            .with_handler("summarize_structured", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.summarize_structured(args).map_err(|e| e.to_string()))
            })
            .with_handler("summarize_stream", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.summarize_stream(args).map_err(|e| e.to_string()))
            })
            .with_handler("cancel_summarize", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.cancel_summarize(args).map_err(|e| e.to_string()))
            })
            .with_handler("chat_stream", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.chat_stream(args).map_err(|e| e.to_string()))
            })
            .with_handler("list_templates", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.list_templates().map_err(|e| e.to_string()))
            })
            .with_handler("list_llm_models", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.list_llm_models().map_err(|e| e.to_string()))
            })
            .with_handler("set_llm_api_key", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.set_llm_api_key(args).map_err(|e| e.to_string()))
            })
            .with_handler("check_llm_provider", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.check_llm_provider().map_err(|e| e.to_string()))
            })
            .with_handler("check_llm_health", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.check_llm_health().map_err(|e| e.to_string()))
            })
            .with_handler("export_session", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.export_session(args).map_err(|e| e.to_string()))
            })
            .with_handler("export_session_srt", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.export_session_srt(args).map_err(|e| e.to_string()))
            })
            .with_handler("start_dictation", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.start_dictation(args).map_err(|e| e.to_string()))
            })
            .with_handler("stop_dictation", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.stop_dictation().map_err(|e| e.to_string()))
            })
            .with_handler("list_models", {
                let state = Arc::clone(&state);
                Box::new(move |_args| state.list_models().map_err(|e| e.to_string()))
            })
            .with_handler("download_model", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.download_model(args).map_err(|e| e.to_string()))
            })
            .with_handler("transcribe_file", {
                let state = Arc::clone(&state);
                Box::new(move |args| state.transcribe_file(args).map_err(|e| e.to_string()))
            })
            .with_handler("_sleep", {
                Box::new(move |args| {
                    let secs = args.get("seconds").and_then(serde_json::Value::as_f64).unwrap_or(1.0);
                    std::thread::sleep(std::time::Duration::from_secs_f64(secs));
                    Ok(serde_json::json!({"slept": secs}))
                })
            })
    }

    fn handler(&self, cmd: &str) -> Option<&Handler> {
        self.handlers.get(cmd)
    }
}

impl Default for Registry {
    fn default() -> Self {
        Registry::new()
    }
}

pub fn dispatch_line(line: &str, registry: &Registry, sink: &mut impl Sink) {
    let request = Request::parse(line);
    match request {
        Ok(Request { cmd, args, id }) => match registry.handler(&cmd) {
            Some(handler) => match handler(&args) {
                Ok(result) => {
                    if let Some(id) = id {
                        sink.emit(&Reply::Result { id, result }.to_line());
                    }
                }
                Err(error) => {
                    sink.emit(&Event::error(&error).to_line());
                    if let Some(id) = id {
                        sink.emit(&Reply::Error { id, error }.to_line());
                    }
                }
            },
            None => {
                let error = format!("unknown command: {cmd}");
                sink.emit(&Event::error(&error).to_line());
                if let Some(id) = id {
                    sink.emit(&Reply::Error { id, error }.to_line());
                }
            }
        },
        Err(RequestError::InvalidJson) => {
            sink.emit(&Event::error("invalid JSON on stdin").to_line());
        }
        Err(RequestError::Malformed(id)) => {
            let error = "request must be an object with a string \"cmd\"".to_owned();
            sink.emit(&Event::error(&error).to_line());
            if let Some(id) = id {
                sink.emit(&Reply::Error { id, error }.to_line());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::run;

    #[derive(Default)]
    struct VecSink {
        lines: Vec<String>,
    }

    impl Sink for VecSink {
        fn emit(&mut self, line: &str) {
            self.lines.push(line.to_owned());
        }
    }

    fn ok_handler(value: Value) -> Handler {
        Box::new(move |_args| Ok(value.clone()))
    }

    #[test]
    fn scaffold_registry_covers_every_contract_command() {
        let registry = Registry::scaffold();
        for name in COMMAND_NAMES {
            assert!(
                registry.handler(name).is_some(),
                "contract command missing from scaffold: {name}"
            );
        }
    }

    #[test]
    fn success_with_id_replies_result_only() {
        let registry = Registry::new().with_handler("ping", ok_handler(serde_json::json!({"pong": true})));
        let mut sink = VecSink::default();
        dispatch_line(r#"{"cmd":"ping","id":1}"#, &registry, &mut sink);
        assert_eq!(sink.lines, vec![r#"{"id":1,"result":{"pong":true}}"#]);
    }

    #[test]
    fn success_without_id_emits_nothing() {
        let registry = Registry::new().with_handler("ping", ok_handler(serde_json::json!(1)));
        let mut sink = VecSink::default();
        dispatch_line(r#"{"cmd":"ping"}"#, &registry, &mut sink);
        assert!(sink.lines.is_empty());
    }

    #[test]
    fn handler_error_publishes_error_event_then_error_reply() {
        let registry = Registry::new()
            .with_handler("boom", Box::new(|_a| Err("kaboom".to_owned())));
        let mut sink = VecSink::default();
        dispatch_line(r#"{"cmd":"boom","id":9}"#, &registry, &mut sink);
        assert_eq!(
            sink.lines,
            vec![
                r#"{"event":"Error","data":{"message":"kaboom"}}"#,
                r#"{"id":9,"error":"kaboom"}"#,
            ]
        );
    }

    #[test]
    fn scaffolded_command_errors_with_event_and_reply() {
        let registry = Registry::scaffold();
        let mut sink = VecSink::default();
        dispatch_line(r#"{"cmd":"start_transcription","id":2}"#, &registry, &mut sink);
        assert_eq!(sink.lines.len(), 2);
        assert!(sink.lines[0].starts_with(r#"{"event":"Error""#));
        assert!(sink.lines[1].starts_with(r#"{"id":2,"error":""#));
    }

    #[test]
    fn unknown_command_publishes_event_and_reply() {
        let registry = Registry::scaffold();
        let mut sink = VecSink::default();
        dispatch_line(r#"{"cmd":"nope","id":3}"#, &registry, &mut sink);
        assert!(sink.lines[0].contains("unknown command: nope"));
        assert!(sink.lines[1].contains(r#""id":3"#));
    }

    #[test]
    fn invalid_json_emits_error_event_without_reply() {
        let registry = Registry::scaffold();
        let mut sink = VecSink::default();
        dispatch_line("garbage", &registry, &mut sink);
        assert_eq!(sink.lines.len(), 1);
        assert!(sink.lines[0].starts_with(r#"{"event":"Error""#));
    }

    #[test]
    fn malformed_request_with_id_gets_event_and_reply() {
        let registry = Registry::scaffold();
        let mut sink = VecSink::default();
        dispatch_line(r#"{"id":5}"#, &registry, &mut sink);
        assert_eq!(sink.lines.len(), 2);
        assert!(sink.lines[0].starts_with(r#"{"event":"Error""#));
        assert!(sink.lines[1].contains(r#""id":5"#));
    }

    #[test]
    fn full_loop_round_trip_over_memory_pipe() {
        use std::io::BufReader;
        let registry = Registry::new()
            .with_handler("echo", Box::new(|args| Ok(args.clone())));
        let input = concat!(
            r#"{"cmd":"echo","args":{"x":1},"id":"a"}"#, "\n",
            "\n",
            "garbage\n",
        );
        let mut out: Vec<u8> = Vec::new();
        run(BufReader::new(input.as_bytes()), &mut out, &registry).unwrap();
        let text = String::from_utf8(out).unwrap();
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines, vec![
            r#"{"id":"a","result":{"x":1}}"#,
            r#"{"event":"Error","data":{"message":"invalid JSON on stdin"}}"#,
        ]);
    }
}
