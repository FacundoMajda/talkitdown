use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use tid_storage::SessionStore;
use tid_transcribe::capture::{self, CaptureSource};
use tid_transcribe::session::{LiveTranscriber, SessionSettings, SourceFeed};
use crate::settings::{self, SettingsError};

pub struct LiveHandle {
    pub session_id: String,
    pub started_unix: f64,
    pub transcriber: Mutex<Option<LiveTranscriber>>,
}

pub struct EngineState {
    pub store: Mutex<SessionStore>,
    pub settings: Mutex<BTreeMap<String, Value>>,
    pub live: Mutex<Option<LiveHandle>>,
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
}

impl EngineState {
    pub fn open(
        emit: Arc<dyn Fn(&tid_protocol::Event) + Send + Sync>,
    ) -> Result<EngineState, StateError> {
        let base = settings::app_data_dir()?;
        let store = SessionStore::open(&base.join("sessions").join("index.db"))?;
        let settings_map = settings::load()?;
        Ok(EngineState {
            store: Mutex::new(store),
            settings: Mutex::new(settings_map),
            live: Mutex::new(None),
            emit,
        })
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
        let model = tid_transcribe::parakeet::ParakeetModel::load(&model_paths)?;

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

        let started_unix = Self::unix_now();
        self.store
            .lock()
            .expect("store mutex poisoned")
            .create_session(&session_id, started_unix, Some("parakeet-tdt-0.6b-v3"), None)?;

        let transcriber = tid_transcribe::session::start(model, feeds, session_settings, {
            let emitter = Arc::clone(&self.emit);
            move |event| emitter(&event)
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
                        "id": hit.id,
                        "started_at": hit.started_at,
                        "ended_at": hit.ended_at,
                        "title": hit.title,
                        "word_count": hit.word_count,
                        "duration_sec": hit.duration_sec,
                        "preview": hit.first_line,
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
                        "id": session.id,
                        "started_at": session.started_at,
                        "ended_at": session.ended_at,
                        "title": session.title,
                        "word_count": session.word_count,
                        "duration_sec": session.duration_sec,
                        "preview": session.first_line,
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
            .get("settings")
            .and_then(Value::as_object)
            .ok_or_else(|| StateError::BadArgs("settings object required"))?;
        let mut map = self.settings.lock().expect("settings mutex poisoned");
        for (key, value) in incoming {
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
            .set_settings(&json!({"settings": {"transcription_language": "es"}}))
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
        assert_eq!(hits[0]["id"], "s-1");

        state
            .rename_session(&json!({"session_id": "s-1", "title": "Reunión importada"}))
            .expect("rename");
        let renamed = state.search(&json!({"query": "reunion"})).expect("search");
        assert_eq!(renamed[0]["title"], "Reunión importada");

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
            .map(|s| s["id"].as_str().unwrap())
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
}
