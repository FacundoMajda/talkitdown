use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use tid_storage::SessionStore;
use tid_transcribe::capture::{self, CaptureSource};
use tid_transcribe::parakeet::ParakeetModel;
use tid_transcribe::session::{LiveTranscriber, SessionSettings, SourceFeed};
use crate::settings::{self, SettingsError};

pub struct LiveHandle {
    pub session_id: String,
    pub started_unix: f64,
    pub transcriber: Mutex<Option<LiveTranscriber>>,
}

pub struct LlmRuntime {
    pub api_key: String,
    pub cancels: std::collections::BTreeMap<String, Arc<std::sync::atomic::AtomicBool>>,
}

impl LlmRuntime {
    fn new() -> LlmRuntime {
        LlmRuntime { api_key: String::new(), cancels: std::collections::BTreeMap::new() }
    }
}

pub struct EngineState {
    pub store: Mutex<SessionStore>,
    pub settings: Mutex<BTreeMap<String, Value>>,
    pub live: Mutex<Option<LiveHandle>>,
    pub llm: Mutex<LlmRuntime>,
    pub model: Mutex<Option<Arc<Mutex<ParakeetModel>>>>,
    pub emit: Arc<dyn Fn(&tid_protocol::Event) + Send + Sync>,
}

pub type StateRef = Arc<EngineState>;

#[derive(Debug, thiserror::Error)]
pub enum StateError {
    #[error("settings failure: {0}")]
    Settings(#[from] SettingsError),
    #[error("storage failure: {0}")]
    Storage(#[from] tid_storage::StorageError),
    #[error("session failure: {0}")]
    Session(#[from] tid_transcribe::session::SessionError),
    #[error("model failure: {0}")]
    Model(#[from] tid_transcribe::parakeet::ModelError),
    #[error("capture failure: {0}")]
    Capture(#[from] tid_transcribe::capture::CaptureError),
    #[error("transcription already running: {0}")]
    AlreadyRunning(String),
    #[error("no transcription running")]
    NotRunning,
    #[error("{0}")]
    BadArgs(&'static str),
    #[error("{0}")]
    Message(String),
}

impl EngineState {
    pub fn open(
        emit: Arc<dyn Fn(&tid_protocol::Event) + Send + Sync>,
    ) -> Result<EngineState, StateError> {
        let base = settings::app_data_dir()?;
        let store = SessionStore::open(&base.join("sessions").join("index.db"))?;
        let settings_map = settings::load()?;
        let state = EngineState {
            store: Mutex::new(store),
            settings: Mutex::new(settings_map),
            live: Mutex::new(None),
            llm: Mutex::new(LlmRuntime::new()),
            model: Mutex::new(None),
            emit,
        };
        Ok(state)
    }

    fn unix_now() -> f64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64())
            .unwrap_or(0.0)
    }

    pub fn start_transcription(&self, args: &Value) -> Result<Value, StateError> {
        let existing = self.live.lock().expect("live mutex poisoned");
        if let Some(handle) = existing.as_ref() {
            return Err(StateError::AlreadyRunning(handle.session_id.clone()));
        }
        drop(existing);

        let mic = args.get("mic").and_then(Value::as_bool).unwrap_or(false);
        let loopback = args.get("loopback").and_then(Value::as_bool).unwrap_or(true);
        let dictation = args.get("dictation").and_then(Value::as_bool).unwrap_or(false);
        let mut feeds = Vec::new();
        if loopback {
            feeds.push(SourceFeed { name: "system", source: CaptureSource::Output { index: 0 } });
        }
        if mic {
            feeds.push(SourceFeed { name: "microphone", source: CaptureSource::Input { index: 0 } });
        }
        if feeds.is_empty() {
            return Err(StateError::Session(
                tid_transcribe::session::SessionError::NoSources,
            ));
        }

        let session_id = format!(
            "{}_{}",
            if dictation { "dictation" } else { "transcribe" },
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        );

        let model_paths = tid_transcribe::parakeet::ModelPaths::resolve()
            .ok_or(tid_transcribe::parakeet::ModelError::DirNotFound(
                std::path::PathBuf::from("parakeet-v3"),
            ))?;

        let model = {
            let mut cached = self.model.lock().expect("model mutex poisoned");
            if let Some(model) = cached.as_ref() {
                Arc::clone(model)
            } else {
                let loaded = ParakeetModel::load(&model_paths)?;
                let arc = Arc::new(Mutex::new(loaded));
                *cached = Some(Arc::clone(&arc));
                arc
            }
        };

        let settings_map = self.settings.lock().expect("settings mutex poisoned").clone();
        let session_settings = SessionSettings {
            buffer_duration: 5.0,
            overlap_duration: 2.0,
            vad_threshold: settings::number_setting(
                &settings_map,
                "vad_energy_threshold",
                0.0015,
            ) as f32,
            language_hint: {
                let language =
                    settings::string_setting(&settings_map, "transcription_language", "auto");
                if language == "auto" {
                    None
                } else {
                    Some(language)
                }
            },
        };
        let paste_mode = crate::dictation::parse_paste_mode(&settings::string_setting(
            &settings_map,
            "dictation_paste_mode",
            "auto",
        ));

        let started_unix = Self::unix_now();
        self.store
            .lock()
            .expect("store mutex poisoned")
            .create_session(&session_id, started_unix, Some("parakeet-tdt-0.6b-v3"), None)?;

        let transcriber = tid_transcribe::session::start(model, feeds, session_settings, {
            let emitter = Arc::clone(&self.emit);
            let db_path = settings::app_data_dir().ok().map(|d| d.join("sessions").join("index.db"));
            let session_id_for_db = session_id.clone();
            move |event| {
                if event.event == tid_protocol::event_names::FINAL_TRANSCRIPT {
                    if let Some(text) = event.data["text"].as_str() {
                        if !text.trim().is_empty() {
                            let start = event.data["start"].as_f64();
                            let end = event.data["end"].as_f64();
                            let source = event.data["source"].as_str().unwrap_or("system");
                            if let Some(ref db_path) = db_path {
                                if let Ok(conn) = rusqlite::Connection::open(db_path) {
                                    let _ = conn.execute(
                                        "INSERT INTO transcript_lines (session_id, start_sec, end_sec, text, type, source) VALUES (?, ?, ?, ?, 'final', ?)",
                                        rusqlite::params![session_id_for_db, start, end, text, source],
                                    );
                                    let row_id = conn.last_insert_rowid();
                                    let _ = conn.execute(
                                        "INSERT INTO transcript_fts(rowid, text) VALUES (?, ?)",
                                        rusqlite::params![row_id, text],
                                    );
                                }
                            }
                        }
                        if dictation {
                            let _ = crate::dictation::inject_text(text, paste_mode);
                        }
                    }
                }
                emitter(&event);
            }
        })?;

        (self.emit)(&tid_protocol::Event::new(
            tid_protocol::event_names::AUDIO_STARTED,
            json!({ "session_id": session_id }),
        ));

        self.live
            .lock()
            .expect("live mutex poisoned")
            .replace(LiveHandle {
                session_id: session_id.clone(),
                started_unix,
                transcriber: Mutex::new(Some(transcriber)),
            });

        Ok(json!({ "started": true, "session_id": session_id }))
    }

    pub fn stop_transcription(&self) -> Result<Value, StateError> {
        let handle = self
            .live
            .lock()
            .expect("live mutex poisoned")
            .take()
            .ok_or(StateError::NotRunning)?;
        let transcriber = handle
            .transcriber
            .lock()
            .expect("transcriber mutex poisoned")
            .take()
            .ok_or(StateError::NotRunning)?;
        let audit = transcriber.stop();
        let ended_unix = Self::unix_now();
        let duration = ended_unix - handle.started_unix;
        let lines = self.store.lock().expect("store mutex poisoned").get_transcript(&handle.session_id)?;
        let word_count: usize = lines.iter().map(|line| line.text.split_whitespace().count()).sum();
        self.store.lock().expect("store mutex poisoned").end_session(
            &handle.session_id,
            ended_unix,
            duration,
            word_count as i64,
        )?;
        (self.emit)(&tid_protocol::Event::new(
            tid_protocol::event_names::RECORDING_STOPPED,
            json!({ "session_id": handle.session_id }),
        ));
        Ok(json!({
            "stopped": true,
            "session_id": handle.session_id,
            "word_count": word_count,
            "duration_sec": duration,
            "chunks_lost": audit.lost,
        }))
    }

    pub fn get_transcript(&self, args: &Value) -> Result<Value, StateError> {
        let session_id = args
            .get("session_id")
            .and_then(Value::as_str)
            .ok_or_else(|| StateError::BadArgs("session_id required"))?;
        let lines = self.store.lock().expect("store mutex poisoned").get_transcript(session_id)?;
        let items: Vec<Value> = lines
            .iter()
            .map(|line| {
                json!({
                    "id": line.id,
                    "start_sec": line.start_sec,
                    "end_sec": line.end_sec,
                    "text": line.text,
                    "type": line.line_type,
                    "source": line.source,
                })
            })
            .collect();
        Ok(Value::Array(items))
    }

    pub fn search(&self, args: &Value) -> Result<Value, StateError> {
        let query = args
            .get("query")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let limit = args.get("limit").and_then(Value::as_i64).unwrap_or(50);
        if query.trim().is_empty() {
            return self.list_sessions_json(limit);
        }
        let hits = self.store.lock().expect("store mutex poisoned").search(query, limit)?;
        Ok(Value::Array(
            hits
                .into_iter()
                .map(|hit| {
                    json!({
                        "row": {
                            "id": hit.row.id,
                            "started_at": hit.row.started_at,
                            "ended_at": hit.row.ended_at,
                            "title": hit.row.title,
                            "word_count": hit.row.word_count,
                            "duration_sec": hit.row.duration_sec,
                            "model": hit.row.model,
                            "device": hit.row.device,
                            "notes": hit.row.notes,
                        },
                        "preview": hit.preview,
                        "line_count": hit.line_count,
                    })
                })
                .collect(),
        ))
    }

    fn list_sessions_json(&self, limit: i64) -> Result<Value, StateError> {
        let sessions = self.store.lock().expect("store mutex poisoned").list_sessions(limit)?;
        Ok(Value::Array(
            sessions
                .into_iter()
                .map(|session| {
                    json!({
                        "row": {
                            "id": session.row.id,
                            "started_at": session.row.started_at,
                            "ended_at": session.row.ended_at,
                            "title": session.row.title,
                            "word_count": session.row.word_count,
                            "duration_sec": session.row.duration_sec,
                            "model": session.row.model,
                            "device": session.row.device,
                            "notes": session.row.notes,
                        },
                        "preview": session.preview,
                        "line_count": session.line_count,
                    })
                })
                .collect(),
        ))
    }

    pub fn list_devices(&self) -> Result<Value, StateError> {
        let devices = capture::list_output_devices()?;
        Ok(json_list_devices(devices))
    }

    pub fn list_input_devices(&self) -> Result<Value, StateError> {
        let devices = capture::list_input_devices()?;
        Ok(json_list_devices(devices))
    }

    pub fn get_settings(&self) -> Result<Value, StateError> {
        let map = self.settings.lock().expect("settings mutex poisoned").clone();
        Ok(Value::Object(
            map.iter().map(|(k, v)| (k.clone(), v.clone())).collect(),
        ))
    }

    pub fn set_settings(&self, args: &Value) -> Result<Value, StateError> {
        let incoming = args
            .as_object()
            .ok_or_else(|| StateError::BadArgs("settings object required"))?;
        let mut map = self.settings.lock().expect("settings mutex poisoned");
        for (key, value) in incoming {
            if key == "cmd" || key == "id" {
                continue;
            }
            map.insert(key.clone(), value.clone());
        }
        settings::save(&map)?;
        (self.emit)(&tid_protocol::Event::new(
            tid_protocol::event_names::SETTINGS_CHANGED,
            json!({}),
        ));
        Ok(json!({ "saved": true }))
    }

    pub fn delete_session(&self, args: &Value) -> Result<Value, StateError> {
        let session_id = args
            .get("session_id")
            .and_then(Value::as_str)
            .ok_or_else(|| StateError::BadArgs("session_id required"))?;
        self.store.lock().expect("store mutex poisoned").delete_session(session_id)?;
        Ok(json!({ "deleted": true }))
    }

    pub fn rename_session(&self, args: &Value) -> Result<Value, StateError> {
        let session_id = args
            .get("session_id")
            .and_then(Value::as_str)
            .ok_or_else(|| StateError::BadArgs("session_id required"))?;
        let title = args
            .get("title")
            .and_then(Value::as_str)
            .ok_or_else(|| StateError::BadArgs("title required"))?;
        self.store.lock().expect("store mutex poisoned").update_session_meta(session_id, Some(title), None, Some(false))?;
        Ok(json!({ "renamed": true }))
    }

    fn llm_config(&self) -> Result<tid_llm::provider::ProviderConfig, StateError> {
        let map = self.settings.lock().expect("settings mutex poisoned").clone();
        let runtime_key = self
            .llm
            .lock()
            .expect("llm mutex poisoned")
            .api_key
            .clone();
        let env_key = std::env::var("TALKITDOWN_LLM_API_KEY").unwrap_or_default();
        let key = if !runtime_key.is_empty() {
            runtime_key
        } else if !env_key.is_empty() {
            env_key
        } else {
            settings::string_setting(&map, "llm_api_key", "")
        };
        let timeout = settings::number_setting(&map, "llm_timeout", 15.0).max(1.0) as u64;
        tid_llm::provider::ProviderConfig::resolve(
            &settings::string_setting(&map, "llm_provider", "ollama"),
            &settings::string_setting(&map, "llm_model", ""),
            &settings::string_setting(&map, "llm_base_url", ""),
            &key,
            timeout,
        )
        .map_err(|error| StateError::Message(error.to_string()))
    }

    fn resolved_language(&self) -> Option<String> {
        let map = self.settings.lock().expect("settings mutex poisoned").clone();
        let language = settings::string_setting(&map, "transcription_language", "auto");
        if language == "auto" { None } else { Some(language) }
    }

    pub fn summarize(&self, args: &Value) -> Result<Value, StateError> {
        let transcript = string_arg(args, "transcript").unwrap_or_default();
        let notes = string_arg(args, "notes").unwrap_or_default();
        let language = self.resolved_language();
        let mut messages = tid_llm::templates::build_messages(&transcript, &notes, Some("clean"), None);
        if let Some(code) = &language {
            messages.push(tid_llm::client::Message::new(
                "system",
                format!("Respond in language code {code}."),
            ));
        }
        let client = tid_llm::client::ChatClient::new(self.llm_config()?)
            .map_err(|error| StateError::Message(error.to_string()))?;
        let output = client
            .chat_raw(&messages, 2000, 0.1)
            .map_err(|error| StateError::Message(error.to_string()))?;
        Ok(json!({ "text": if output.text.is_empty() { transcript } else { output.text } }))
    }

    pub fn summarize_structured(&self, args: &Value) -> Result<Value, StateError> {
        let transcript = string_arg(args, "transcript").unwrap_or_default();
        let notes = string_arg(args, "notes").unwrap_or_default();
        let template_id = string_arg(args, "template_id").unwrap_or_else(|| "clean".to_owned());
        let custom = args
            .get("custom_template")
            .and_then(tid_llm::templates::parse_custom_template);
        let template = tid_llm::templates::resolve_template(Some(&template_id), custom.as_ref());
        let output_format = template.output_format().to_owned();
        let max_tokens = template.max_output_tokens();
        let language = self.resolved_language();
        let fallback = || {
            json!({
                "text": transcript,
                "json": Value::Null,
                "format": "markdown",
                "template_id": template_id,
            })
        };
        let config = match self.llm_config() {
            Ok(config) => config,
            Err(_) => return Ok(fallback()),
        };
        let mut messages = tid_llm::templates::build_messages(&transcript, &notes, Some(&template_id), custom.as_ref());
        if let Some(code) = &language {
            messages.push(tid_llm::client::Message::new(
                "system",
                format!("Respond in language code {code}."),
            ));
        }
        let Ok(client) = tid_llm::client::ChatClient::new(config) else {
            return Ok(fallback());
        };
        let Ok(output) = client.chat_raw(&messages, max_tokens, 0.1) else {
            return Ok(fallback());
        };
        let raw = if output.text.is_empty() { transcript.clone() } else { output.text };
        if output_format == "json" {
            match serde_json::from_str::<Value>(&raw) {
                Ok(parsed) => {
                    return Ok(json!({
                        "text": raw,
                        "json": parsed,
                        "format": "json",
                        "template_id": template_id,
                    }));
                }
                Err(_) => return Ok(fallback()),
            }
        }
        Ok(json!({
            "text": raw,
            "json": Value::Null,
            "format": "markdown",
            "template_id": template_id,
        }))
    }

    pub fn list_templates(&self) -> Result<Value, StateError> {
        let templates: Vec<Value> = tid_llm::templates::BUILTIN_TEMPLATES
            .iter()
            .map(|template| {
                json!({
                    "id": template.id,
                    "label": template.label,
                    "description": template.description,
                    "output_format": template.output_format,
                    "system_prompt": template.system_prompt,
                    "user_instructions": template.user_instructions,
                    "max_output_tokens": template.max_output_tokens,
                    "built_in": true,
                })
            })
            .collect();
        Ok(Value::Array(templates))
    }

    pub fn set_llm_api_key(&self, args: &Value) -> Result<Value, StateError> {
        let key = string_arg(args, "key").unwrap_or_default();
        self.llm.lock().expect("llm mutex poisoned").api_key = key;
        Ok(json!({ "set": true }))
    }

    pub fn cancel_summarize(&self, args: &Value) -> Result<Value, StateError> {
        let stream_id = string_arg(args, "stream_id")
            .ok_or_else(|| StateError::BadArgs("stream_id required"))?;
        let flag = self
            .llm
            .lock()
            .expect("llm mutex poisoned")
            .cancels
            .get(&stream_id)
            .cloned();
        match flag {
            Some(flag) => {
                flag.store(true, std::sync::atomic::Ordering::SeqCst);
                Ok(json!({ "cancelled": true, "stream_id": stream_id }))
            }
            None => Ok(json!({
                "cancelled": false,
                "reason": "stream not found or already finished"
            })),
        }
    }

    pub fn summarize_stream(&self, args: &Value) -> Result<Value, StateError> {
        let transcript = string_arg(args, "transcript").unwrap_or_default();
        let notes = string_arg(args, "notes").unwrap_or_default();
        let template_id = string_arg(args, "template_id").unwrap_or_else(|| "clean".to_owned());
                let custom = args
            .get("custom_template")
            .and_then(tid_llm::templates::parse_custom_template);
                let template = tid_llm::templates::resolve_template(Some(&template_id), custom.as_ref());
        let output_format = template.output_format().to_owned();
        let max_tokens = template.max_output_tokens();
        let stream_id = format!("sv-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        let cancel = Arc::new(std::sync::atomic::AtomicBool::new(false));
        self.llm
            .lock()
            .expect("llm mutex poisoned")
            .cancels
            .insert(stream_id.clone(), Arc::clone(&cancel));

        let language = self.resolved_language();
        let mut messages = tid_llm::templates::build_messages(&transcript, &notes, Some(&template_id), custom.as_ref());
        if let Some(code) = &language {
            messages.push(tid_llm::client::Message {
                role: "system".to_owned(),
                content: format!("Respond in language code {code}."),
            });
        }
        let config = match self.llm_config() {
            Ok(config) => config,
            Err(error) => {
                self.llm.lock().expect("llm mutex poisoned").cancels.remove(&stream_id);
                self.emit_stream_done(&stream_id, &output_format.clone(), &error.to_string(), None);
                return Ok(json!({ "stream_id": stream_id, "started": true, "template_id": template_id, "error": error.to_string() }));
            }
        };

        let emitter = Arc::clone(&self.emit);
        let done_stream_id = stream_id.clone();
        let done_format = output_format.clone();
        let done_template_id = template_id.clone();
        let expects_json = output_format == "json";
        std::thread::Builder::new()
            .name(format!("summarize-stream-{stream_id}"))
            .spawn(move || {
                let run = || -> Result<String, String> {
                    let client = tid_llm::client::ChatClient::new(config.clone()).map_err(|e| e.to_string())?;
                    let mut guard = client.stream(&messages, max_tokens, 0.1, Arc::clone(&cancel)).map_err(|e| e.to_string())?;
                    let mut accumulated = String::new();
                    loop {
                        match guard.next_chunk() {
                            Ok(Some(tid_llm::client::StreamItem::Delta(delta))) => {
                                accumulated.push_str(&delta);
                                emitter(&tid_protocol::Event::new(
                                    tid_protocol::event_names::SUMMARIZE_STREAM,
                                    json!({ "stream_id": done_stream_id, "delta": delta, "done": false, "template_id": done_template_id }),
                                ));
                            }
                            Ok(Some(tid_llm::client::StreamItem::Stalled)) => {
                                return Err("provider stalled".to_owned());
                            }
                            Ok(None) => return Ok(accumulated),
                            Err(error) => return Err(error.to_string()),
                        }
                    }
                };
                match run() {
                    Ok(text) => {
                        let parsed = if expects_json {
                            serde_json::from_str::<Value>(&text).ok()
                        } else {
                            None
                        };
                        emitter(&tid_protocol::Event::new(
                            tid_protocol::event_names::SUMMARIZE_STREAM,
                            json!({
                                "stream_id": done_stream_id,
                                "delta": "",
                                "done": true,
                                "template_id": done_template_id,
                                "json": parsed,
                                "format": done_format,
                            }),
                        ));
                    }
                    Err(error) => {
                        emitter(&tid_protocol::Event::new(
                            tid_protocol::event_names::SUMMARIZE_STREAM,
                            json!({
                                "stream_id": done_stream_id,
                                "delta": "",
                                "done": true,
                                "template_id": done_template_id,
                                "format": done_format,
                                "error": error,
                            }),
                        ));
                    }
                }
            })
            .map_err(|error| StateError::Message(error.to_string()))?;

        Ok(json!({ "stream_id": stream_id, "started": true, "template_id": template_id }))
    }

    fn emit_stream_done(&self, stream_id: &str, format: &str, error: &str, template_id: Option<&str>) {
        (self.emit)(&tid_protocol::Event::new(
            tid_protocol::event_names::SUMMARIZE_STREAM,
            json!({
                "stream_id": stream_id,
                "delta": "",
                "done": true,
                "template_id": template_id,
                "format": format,
                "error": error,
            }),
        ));
    }

    pub fn chat_stream(&self, args: &Value) -> Result<Value, StateError> {
        let stream_id = string_arg(args, "stream_id").unwrap_or_else(|| format!("chat-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
        let transcript = string_arg(args, "transcript").unwrap_or_default();
        let question = string_arg(args, "question").unwrap_or_default();
        let mut messages = vec![tid_llm::client::Message {
            role: "system".to_owned(),
            content: format!(
                "You are a helpful assistant that answers questions about a transcript. The transcript is provided below. Answer the user's questions based ONLY on the content of the transcript. If the transcript doesn't contain enough information to answer, say so. Be concise and direct. When you reference something from the transcript, quote the relevant part.\n\nTranscript:\n{transcript}"
            ),
        }];
        if let Some(history) = args.get("history").and_then(Value::as_array) {
            for entry in history {
                let role = entry.get("role").and_then(Value::as_str).unwrap_or("user");
                let content = entry.get("content").and_then(Value::as_str).unwrap_or("");
                messages.push(tid_llm::client::Message { role: role.to_owned(), content: content.to_owned() });
            }
        }
        messages.push(tid_llm::client::Message { role: "user".to_owned(), content: question });

        let cancel = Arc::new(std::sync::atomic::AtomicBool::new(false));
        self.llm
            .lock()
            .expect("llm mutex poisoned")
            .cancels
            .insert(stream_id.clone(), Arc::clone(&cancel));

        let config = match self.llm_config() {
            Ok(config) => config,
            Err(error) => {
                self.llm.lock().expect("llm mutex poisoned").cancels.remove(&stream_id);
                self.emit_stream_done(&stream_id, "markdown", &error.to_string(), None);
                return Ok(json!({ "stream_id": stream_id, "started": true, "error": error.to_string() }));
            }
        };

        let emitter = Arc::clone(&self.emit);
        let done_stream_id = stream_id.clone();
        std::thread::Builder::new()
            .name(format!("chat-stream-{stream_id}"))
            .spawn(move || {
                let run = || -> Result<String, String> {
                    let client = tid_llm::client::ChatClient::new(config.clone()).map_err(|e| e.to_string())?;
                    let mut guard = client.stream(&messages, 2000, 0.3, Arc::clone(&cancel)).map_err(|e| e.to_string())?;
                    let mut accumulated = String::new();
                    loop {
                        match guard.next_chunk() {
                            Ok(Some(tid_llm::client::StreamItem::Delta(delta))) => {
                                accumulated.push_str(&delta);
                                emitter(&tid_protocol::Event::new(
                                    tid_protocol::event_names::SUMMARIZE_STREAM,
                                    json!({ "stream_id": done_stream_id, "delta": delta, "done": false }),
                                ));
                            }
                            Ok(Some(tid_llm::client::StreamItem::Stalled)) => {
                                return Err("provider stalled".to_owned());
                            }
                            Ok(None) => return Ok(accumulated),
                            Err(error) => return Err(error.to_string()),
                        }
                    }
                };
                match run() {
                    Ok(_) => {
                        emitter(&tid_protocol::Event::new(
                            tid_protocol::event_names::SUMMARIZE_STREAM,
                            json!({ "stream_id": done_stream_id, "delta": "", "done": true }),
                        ));
                    }
                    Err(error) => {
                        emitter(&tid_protocol::Event::new(
                            tid_protocol::event_names::SUMMARIZE_STREAM,
                            json!({ "stream_id": done_stream_id, "delta": "", "done": true, "error": error }),
                        ));
                    }
                }
            })
            .map_err(|error| StateError::Message(error.to_string()))?;

        Ok(json!({ "stream_id": stream_id, "started": true }))
    }

    pub fn list_llm_models(&self) -> Result<Value, StateError> {
        let config = match self.llm_config() {
            Ok(config) => config,
            Err(_) => return Ok(json!([])),
        };
        let url = format!("{}/models", config.base_url.trim_end_matches('/'));
        let mut request = ureq::get(&url);
        if !config.api_key.is_empty() {
            request = request.set("Authorization", &format!("Bearer {}", config.api_key));
        }
        let models: Vec<Value> = request
            .call()
            .ok()
            .and_then(|response| response.into_json::<Value>().ok())
            .and_then(|body| {
                body.get("data")
                    .and_then(Value::as_array)
                    .map(|items| {
                        items
                            .iter()
                            .filter_map(|item| {
                                let id = item.get("id").and_then(Value::as_str)?;
                                Some(json!({ "id": id, "name": id }))
                            })
                            .collect()
                    })
            })
            .unwrap_or_default();
        Ok(Value::Array(models))
    }

    pub fn check_llm_provider(&self) -> Result<Value, StateError> {
        let map = self.settings.lock().expect("settings mutex poisoned").clone();
        let name = settings::string_setting(&map, "llm_provider", "ollama");
        let base_url = {
            let explicit = settings::string_setting(&map, "llm_base_url", "");
            if !explicit.is_empty() {
                explicit
            } else {
                match tid_llm::provider::ProviderConfig::resolve(
                    &name,
                    "",
                    "",
                    "",
                    15,
                ) {
                    Ok(config) => config.base_url,
                    Err(_) => String::new(),
                }
            }
        };
        if base_url.is_empty() {
            return Ok(json!({ "available": false, "provider": name }));
        }
        let host_port = split_host_port(&base_url);
        match std::net::TcpStream::connect_timeout(
            &host_port,
            std::time::Duration::from_millis(1500),
        ) {
            Ok(_) => Ok(json!({ "available": true, "provider": name })),
            Err(_) => Ok(json!({ "available": false, "provider": name })),
        }
    }

    pub fn export_session(&self, args: &Value) -> Result<Value, StateError> {
        let session_id = string_arg(args, "session_id")
            .ok_or_else(|| StateError::BadArgs("session_id required"))?;
        let path = self
            .store
            .lock()
            .expect("store mutex poisoned")
            .export_session_markdown(&session_id)
            .map_err(|error| StateError::Message(error.to_string()))?;
        Ok(json!({ "path": path }))
    }

    pub fn export_session_srt(&self, args: &Value) -> Result<Value, StateError> {
        let session_id = string_arg(args, "session_id")
            .ok_or_else(|| StateError::BadArgs("session_id required"))?;
        let path = self
            .store
            .lock()
            .expect("store mutex poisoned")
            .export_session_srt(&session_id)
            .map_err(|error| StateError::Message(error.to_string()))?;
        Ok(json!({ "path": path }))
    }

    pub fn start_dictation(&self, args: &Value) -> Result<Value, StateError> {
        let mut dictation_args = args.clone();
        if let Some(object) = dictation_args.as_object_mut() {
            object.insert("dictation".to_owned(), json!(true));
            object.insert("mic".to_owned(), json!(true));
            object.insert("loopback".to_owned(), json!(false));
        }
        self.start_transcription(&dictation_args)
    }

    pub fn stop_dictation(&self) -> Result<Value, StateError> {
        self.stop_transcription()
    }

    pub fn list_models(&self) -> Result<Value, StateError> {
        let cached = tid_transcribe::parakeet::ModelPaths::resolve()
            .map(|paths| {
                let encoder = paths.dir.join("encoder-model.int8.onnx");
                encoder.is_file()
            })
            .unwrap_or(false);
        Ok(json!([{
            "name": "parakeet-tdt-0.6b-v3",
            "provider": "parakeet",
            "cached": cached,
        }]))
    }

    pub fn download_model(&self, args: &Value) -> Result<Value, StateError> {
        let name = string_arg(args, "name").unwrap_or_else(|| "parakeet-tdt-0.6b-v3".to_owned());
        if name != "parakeet-tdt-0.6b-v3" {
            return Err(StateError::Message(format!("Unknown model: {name:?}")));
        }
        let dir = tid_transcribe::parakeet::ModelPaths::resolve()
            .map(|paths| paths.dir)
            .ok_or_else(|| StateError::Message("cannot resolve model directory".to_owned()))?;
        let manager = tid_transcribe::model_manager::ModelManager::new(dir);
        let emitter = Arc::clone(&self.emit);
        manager
            .ensure_downloaded(|progress| {
                let percent = if progress.total_bytes > 0 {
                    (progress.downloaded_bytes as f64 / progress.total_bytes as f64 * 100.0).round() as u64
                } else {
                    0
                };
                emitter(&tid_protocol::Event::new(
                    tid_protocol::event_names::MODEL_DOWNLOADING,
                    json!({
                        "name": progress.artifact,
                        "percent": percent,
                    }),
                ));
            })
            .map_err(|error| StateError::Message(error.to_string()))?;
        (self.emit)(&tid_protocol::Event::new(
            tid_protocol::event_names::MODEL_DOWNLOADED,
            json!({ "name": "parakeet-tdt-0.6b-v3" }),
        ));
        Ok(json!({ "downloaded": true }))
    }

    pub fn transcribe_file(&self, _args: &Value) -> Result<Value, StateError> {
        Err(StateError::Message(
            "transcribe_file is not implemented yet \u{2014} see the architecture migration plan's 'out of scope' section (batch transcription is future work, not a regression)".to_owned(),
        ))
    }

    pub fn check_llm_health(&self) -> Result<Value, StateError> {
        let map = self.settings.lock().expect("settings mutex poisoned").clone();
        let name = settings::string_setting(&map, "llm_provider", "ollama");
        if name == "ollama" {
            let reachable = self.check_llm_provider()?;
            if reachable["available"].as_bool().unwrap_or(false) {
                return Ok(json!({ "available": true, "provider": "ollama", "status_code": 200, "hint": "Ollama is running" }));
            }
            return Ok(json!({ "available": false, "provider": "ollama", "status_code": Value::Null, "hint": "Ollama is not running" }));
        }
        let config = match self.llm_config() {
            Ok(config) => config,
            Err(_) => {
                return Ok(json!({
                    "available": false,
                    "provider": name,
                    "status_code": Value::Null,
                    "hint": "No base URL configured for this provider",
                }));
            }
        };
        let client = match tid_llm::client::ChatClient::new(config.clone()) {
            Ok(client) => client,
            Err(error) => {
                return Ok(json!({
                    "available": false,
                    "provider": name,
                    "status_code": Value::Null,
                    "hint": error.to_string(),
                }));
            }
        };
        let probe = vec![tid_llm::client::Message { role: "user".to_owned(), content: "hi".to_owned() }];
        match client.chat_raw(&probe, 1, 0.0) {
            Ok(_) => Ok(json!({ "available": true, "provider": name, "status_code": 200, "hint": "OK" })),
            Err(error) => {
                let text = error.to_string();
                let status = extract_status(&text);
                let hint = match status {
                    Some(401) => "API key rejected",
                    Some(403) => "Key lacks permission",
                    Some(404) => "Endpoint not found (check base URL)",
                    Some(429) => "Rate limited (provider is up)",
                    Some(code) if code >= 500 => "Provider server error",
                    _ => "Unreachable",
                };
                Ok(json!({
                    "available": status.map(|code| code == 429 || code >= 500).unwrap_or(false),
                    "provider": name,
                    "status_code": status,
                    "hint": hint,
                }))
            }
        }
    }
}

fn string_arg(args: &Value, key: &str) -> Option<String> {
    args.get(key).and_then(Value::as_str).map(str::to_owned)
}

fn split_host_port(base_url: &str) -> std::net::SocketAddr {
    let trimmed = base_url
        .trim_start_matches("http://")
        .trim_start_matches("https://");
    let host_part = trimmed.split('/').next().unwrap_or("localhost:80");
    let (host, port) = match host_part.rsplit_once(':') {
        Some((host, port)) => (host.to_owned(), port.parse().unwrap_or(80)),
        None => (host_part.to_owned(), if base_url.starts_with("https") { 443 } else { 80 }),
    };
    use std::net::ToSocketAddrs;
    (host.as_str(), port)
        .to_socket_addrs()
        .map(|mut addrs| addrs.next().unwrap_or_else(|| "127.0.0.1:80".parse().unwrap()))
        .unwrap_or_else(|_| "127.0.0.1:80".parse().unwrap())
}

fn extract_status(error_text: &str) -> Option<u16> {
    let marker = error_text.find("status ")?;
    let digits: String = error_text[marker + 7..]
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse().ok()
}

fn json_list_devices(devices: Vec<capture::DeviceInfo>) -> Value {
    Value::Array(
        devices
            .into_iter()
            .map(|device| {
                json!({
                    "index": device.index,
                    "name": device.name,
                    "channels": device.channels,
                    "sample_rate": device.sample_rate,
                })
            })
            .collect(),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::{Mutex as TestMutex, OnceLock};

    fn test_lock() -> &'static TestMutex<()> {
        crate::settings::test_env_lock()
    }

    struct TempAppData {
        dir: std::path::PathBuf,
    }

    impl TempAppData {
        fn new(tag: &str) -> TempAppData {
            let dir = std::env::temp_dir().join(format!("tid-engine-state-{tag}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            std::env::set_var("TALKITDOWN_APP_DATA", &dir);
            TempAppData { dir }
        }
    }

    impl Drop for TempAppData {
        fn drop(&mut self) {
            std::env::remove_var("TALKITDOWN_APP_DATA");
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn state_with_events() -> (StateRef, std::sync::mpsc::Receiver<tid_protocol::Event>) {
        let (tx, rx) = std::sync::mpsc::channel();
        let state = Arc::new(
            EngineState::open(Arc::new(move |event| {
                tx.send(event.clone()).unwrap();
            }))
            .expect("state must open"),
        );
        (state, rx)
    }

    #[test]
    fn settings_roundtrip_through_handlers() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("settings");
        let (state, _rx) = state_with_events();

        let saved = state
            .set_settings(&json!({"llm_provider": "groq", "transcription_language": "es"}))
            .expect("save must work");
        assert_eq!(saved["saved"], true);

        let loaded = state.get_settings().expect("load must work");
        assert_eq!(loaded["transcription_language"], "es");
    }

    #[test]
    fn transcript_search_delete_and_rename_through_handlers() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("storage");
        let (state, _rx) = state_with_events();

        state.store.lock().expect("store mutex poisoned").create_session("s-1", 100.0, Some("parakeet"), None).unwrap();
        state
            .store
            .lock()
            .expect("store mutex poisoned")
            .append_line("s-1", Some(0.0), Some(4.0), "hola desde la reunion rust", "final", Some("system"))
            .unwrap();

        let transcript = state
            .get_transcript(&json!({"session_id": "s-1"}))
            .expect("transcript");
        assert_eq!(transcript.as_array().unwrap().len(), 1);
        assert_eq!(transcript[0]["text"], "hola desde la reunion rust");
        assert_eq!(transcript[0]["source"], "system");

        let hits = state.search(&json!({"query": "reunion"})).expect("search");
        assert_eq!(hits.as_array().unwrap().len(), 1);
        assert_eq!(hits[0]["row"]["id"], "s-1");
        assert!(hits[0]["row"]["started_at"].is_number());
        assert!(hits[0]["preview"].is_string());
        assert!(hits[0]["line_count"].is_number());

        state
            .rename_session(&json!({"session_id": "s-1", "title": "Reunión importada"}))
            .expect("rename");
        let renamed = state.search(&json!({"query": "reunion"})).expect("search");
        assert_eq!(renamed[0]["row"]["title"], "Reunión importada");

        state.delete_session(&json!({"session_id": "s-1"})).expect("delete");
        let empty = state.search(&json!({"query": "reunion"})).expect("search");
        assert!(empty.as_array().unwrap().is_empty());
    }

    #[test]
    fn empty_query_falls_back_to_listing_sessions() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("list");
        let (state, _rx) = state_with_events();
        state.store.lock().expect("store mutex poisoned").create_session("a", 1.0, None, None).unwrap();
        state.store.lock().expect("store mutex poisoned").create_session("b", 2.0, None, None).unwrap();
        let listed = state.search(&json!({"query": ""})).expect("list");
        let ids: Vec<&str> = listed
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["row"]["id"].as_str().unwrap())
            .collect();
        assert_eq!(ids, vec!["b", "a"]);
    }

    #[test]
    fn stop_without_start_reports_not_running() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("stop");
        let (state, _rx) = state_with_events();
        let result = state.stop_transcription();
        assert!(matches!(result, Err(StateError::NotRunning)));
    }

    #[test]
    fn list_templates_matches_the_python_shape() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("templates");
        let (state, _rx) = state_with_events();
        let templates = state.list_templates().expect("templates");
        let list = templates.as_array().unwrap();
        assert_eq!(list.len(), 4);
        let first = &list[0];
        assert_eq!(first["id"], "clean");
        assert_eq!(first["built_in"], true);
        assert!(first["system_prompt"].as_str().unwrap().contains("filler words"));
        for template in list {
            assert!(template["max_output_tokens"].as_u64().unwrap() > 0);
        }
    }

    #[test]
    fn summarize_structured_falls_back_gracefully_without_a_provider() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("fallback");
        let (state, _rx) = state_with_events();
        let result = state
            .summarize_structured(&json!({
                "transcript": "palabras dichas en la reunion",
                "template_id": "clean",
            }))
            .expect("fallback shape");
        assert_eq!(result["text"], "palabras dichas en la reunion");
        assert_eq!(result["template_id"], "clean");
        assert!(result["json"].is_null());
    }

    #[test]
    fn cancel_summarize_reports_unknown_streams() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("cancel");
        let (state, _rx) = state_with_events();
        let result = state
            .cancel_summarize(&json!({"stream_id": "sv-nonexistent"}))
            .expect("cancel");
        assert_eq!(result["cancelled"], false);
    }

    #[test]
    fn summarize_stream_emits_done_event_through_the_real_path() {
        let _guard = test_lock().lock().unwrap();
        let _dir = TempAppData::new("stream");
        let (state, rx) = state_with_events();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (stream, _) = match listener.accept() {
                Ok(pair) => pair,
                Err(_) => return,
            };
            let mut reader = std::io::BufReader::new(&stream);
            use std::io::{BufRead, Read};
            let mut line = String::new();
            let mut content_length = 0usize;
            loop {
                line.clear();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        if line.trim().is_empty() {
                            break;
                        }
                        if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                            content_length = value.trim().parse().unwrap_or(0);
                        }
                    }
                }
            }
            let mut body = vec![0u8; content_length];
            let _ = reader.read_exact(&mut body);
            let mut writer = std::io::BufWriter::new(stream.try_clone().unwrap());
            use std::io::Write;
            let body = "data: {\"choices\":[{\"delta\":{\"content\":\"hola \"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"mundo\"}}]}\n\ndata: [DONE]\n\n";
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            writer.write_all(response.as_bytes()).unwrap();
            writer.flush().unwrap();
            std::thread::sleep(std::time::Duration::from_millis(200));
        });
        std::env::set_var("TALKITDOWN_LLM_BASE_URL", &format!("http://127.0.0.1:{port}/v1"));
        state
            .set_settings(&json!({"llm_provider": "openai_compat", "llm_base_url": format!("http://127.0.0.1:{port}/v1"), "llm_model": "test"}))
            .unwrap();

        let ack = state
            .summarize_stream(&json!({"transcript": "texto de prueba", "template_id": "clean"}))
            .expect("stream must start");
        assert_eq!(ack["started"], true);
        let stream_id = ack["stream_id"].as_str().unwrap().to_owned();

        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        let mut done = false;
        let mut deltas = String::new();
        while std::time::Instant::now() < deadline {
            match rx.recv_timeout(std::time::Duration::from_millis(100)) {
                Ok(event) if event.event == tid_protocol::event_names::SUMMARIZE_STREAM => {
                    if event.data["stream_id"].as_str() == Some(stream_id.as_str()) {
                        if let Some(delta) = event.data["delta"].as_str() {
                            deltas.push_str(delta);
                        }
                        if event.data["done"].as_bool().unwrap_or(false) {
                            done = true;
                            break;
                        }
                    }
                }
                Ok(_) => {}
                Err(_) => {}
            }
        }
        assert!(done, "stream never finished");
        assert!(deltas.contains("hola") && deltas.contains("mundo"), "deltas: {deltas}");
        std::env::remove_var("TALKITDOWN_LLM_BASE_URL");
    }
}
