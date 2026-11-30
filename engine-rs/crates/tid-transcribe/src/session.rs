use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

use tid_protocol::Event;

use crate::capture::{CaptureSession, CaptureSource};
use crate::decode::DecodeError;
use crate::parakeet::ParakeetModel;
use crate::pipeline::{finish_window, transcript_events, BufferManager, DedupState, Window};
use crate::{ChunkQueue, LossAudit};

pub struct SessionSettings {
    pub buffer_duration: f64,
    pub overlap_duration: f64,
    pub vad_threshold: f32,
    pub language_hint: Option<String>,
}

impl Default for SessionSettings {
    fn default() -> Self {
        SessionSettings {
            buffer_duration: 5.0,
            overlap_duration: 2.0,
            vad_threshold: 0.0015,
            language_hint: None,
        }
    }
}

pub struct SourceFeed {
    pub name: &'static str,
    pub source: CaptureSource,
}

pub struct LiveTranscriber {
    queue: ChunkQueue<(String, Window)>,
    worker: Option<JoinHandle<()>>,
    sessions: Vec<CaptureSession>,
    stop_flag: Arc<AtomicBool>,
}

pub fn start(
    model: Arc<Mutex<ParakeetModel>>,
    feeds: Vec<SourceFeed>,
    settings: SessionSettings,
    emit: impl Fn(Event) + Send + 'static,
) -> Result<LiveTranscriber, SessionError> {
    if feeds.is_empty() {
        return Err(SessionError::NoSources);
    }
    let queue: ChunkQueue<(String, Window)> = ChunkQueue::new();
    let stop_flag = Arc::new(AtomicBool::new(false));
    let worker_queue = queue.clone();
    let worker_stop = Arc::clone(&stop_flag);
    let language_hint = settings.language_hint.clone();
    let worker = std::thread::Builder::new()
        .name("transcribe-session-worker".to_owned())
        .spawn(move || {
            run_worker(model, worker_queue, worker_stop, language_hint, emit);
        })
        .map_err(|e| SessionError::Spawn(e.to_string()))?;

    let mut sessions = Vec::with_capacity(feeds.len());
    for feed in feeds {
        let queue_for_source = queue.clone();
        let stop_for_source = Arc::clone(&stop_flag);
        let mut buffer = BufferManager::new(settings.buffer_duration, settings.overlap_duration);
        let vad_threshold = settings.vad_threshold;
        let source_name = feed.name;
        let mut chunk_count: u64 = 0;
        let mut total_samples: u64 = 0;
        crate::debug_log(&format!("SESSION opening capture source={}", source_name));
        let session = crate::capture::open(
            feed.source,
            move |samples_16k: Vec<f32>| {
                if stop_for_source.load(Ordering::SeqCst) {
                    return;
                }
                if samples_16k.is_empty() {
                    crate::debug_log(&format!("SESSION empty chunk source={}", source_name));
                    return;
                }
                chunk_count += 1;
                total_samples += samples_16k.len() as u64;
                if chunk_count % 32 == 1 {
                    crate::debug_log(&format!("SESSION chunks={} total_samples={} source={}", chunk_count, total_samples, source_name));
                }
                let timestamp = total_samples as f64 / f64::from(crate::audio::TARGET_RATE);
                if let Some(window) = buffer.add(&samples_16k, timestamp) {
                    let rms = (window.samples.iter().map(|s| s * s).sum::<f32>() / window.samples.len() as f32).sqrt();
                    crate::debug_log(&format!("SESSION window source={} frames={} rms={:.6} threshold={}", source_name, window.samples.len(), rms, vad_threshold));
                    if crate::pipeline::has_speech(&window.samples, vad_threshold) {
                        crate::debug_log(&format!("SESSION VAD passed source={} pushing", source_name));
                        let pushed = queue_for_source.push((source_name.to_owned(), window));
                        if !pushed {
                            crate::debug_log(&format!("SESSION queue push rejected source={}", source_name));
                        }
                    }
                }
            },
        )
        .map_err(|e| {
            crate::debug_log(&format!("SESSION capture FAILED source={} error={}", feed.name, e));
            SessionError::Capture(e)
        })?;
        crate::debug_log(&format!("SESSION capture started source={}", source_name));
        sessions.push(session);
    }

    Ok(LiveTranscriber {
        queue,
        worker: Some(worker),
        sessions,
        stop_flag,
    })
}

fn run_worker(
    model: Arc<Mutex<ParakeetModel>>,
    queue: ChunkQueue<(String, Window)>,
    stop_flag: Arc<AtomicBool>,
    language_hint: Option<String>,
    mut emit: impl FnMut(Event),
) {
    let mut dedup_by_source: HashMap<String, DedupState> = HashMap::new();
    while let Some((source, window)) = queue.pop() {
        if stop_flag.load(Ordering::SeqCst) {
            break;
        }
        let hint = language_hint.as_deref();
        match model.lock().expect("model mutex poisoned").transcribe(&window.samples, hint) {
            Ok(transcript) => {
                crate::debug_log(&format!("WORKER transcribed source={} text_len={} lang={:?}", source, transcript.text.len(), transcript.detected_language));
                let dedup = dedup_by_source.entry(source.clone()).or_default();
                let result = finish_window(&window, dedup, &transcript);
                for event in transcript_events(&result, &source) {
                    emit(event);
                }
            }
            Err(error) => {
                eprintln!("DEBUG_PIPELINE transcribe error: {}", error);
                emit(Event::error(&format!("transcription window failed: {error}")));
            }
        }
    }
}

impl LiveTranscriber {
    pub fn stop(mut self) -> LossAudit {
        self.stop_flag.store(true, Ordering::SeqCst);
        for session in &mut self.sessions {
            session.stop();
        }
        self.queue.close();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
        self.queue.audit()
    }

    pub fn is_running(&self) -> bool {
        !self.stop_flag.load(Ordering::SeqCst)
    }
}

#[derive(Debug, thiserror::Error)]
pub enum SessionError {
    #[error("no capture sources provided")]
    NoSources,
    #[error("capture failure: {0}")]
    Capture(#[from] crate::capture::CaptureError),
    #[error("decode failure: {0}")]
    Decode(#[from] DecodeError),
    #[error("worker spawn failure: {0}")]
    Spawn(String),
}
