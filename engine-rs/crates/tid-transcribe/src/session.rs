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
    model: ParakeetModel,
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
        let session = crate::capture::open(
            feed.source,
            move |samples_16k: Vec<f32>| {
                if stop_for_source.load(Ordering::SeqCst) {
                    return;
                }
                let timestamp = sample_count_to_seconds(&samples_16k);
                if let Some(window) = buffer.add(&samples_16k, timestamp) {
                    if crate::pipeline::has_speech(&window.samples, vad_threshold) {
                        queue_for_source.push((source_name.to_owned(), window));
                    }
                }
            },
        )
        .map_err(SessionError::Capture)?;
        sessions.push(session);
    }

    Ok(LiveTranscriber {
        queue,
        worker: Some(worker),
        sessions,
        stop_flag,
    })
}

fn sample_count_to_seconds(samples: &[f32]) -> f64 {
    samples.len() as f64 / f64::from(crate::audio::TARGET_RATE)
}

fn run_worker(
    mut model: ParakeetModel,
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
        match model.transcribe(&window.samples, hint) {
            Ok(transcript) => {
                let dedup = dedup_by_source.entry(source.clone()).or_default();
                let result = finish_window(&window, dedup, &transcript);
                for event in transcript_events(&result, &source) {
                    emit(event);
                }
            }
            Err(error) => {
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn real_model() -> Option<ParakeetModel> {
        let paths = crate::parakeet::ModelPaths::resolve()?;
        paths.validate().ok()?;
        Some(ParakeetModel::load(&paths).expect("model must load"))
    }

    fn speech_samples() -> Vec<f32> {
        let wav = std::env::var("TALKITDOWN_TEST_WAV").expect("set TALKITDOWN_TEST_WAV");
        crate::audio::decode_wav_16k(std::path::Path::new(&wav)).expect("wav must decode")
    }

    #[test]
    #[ignore = "requires model, dylib and TALKITDOWN_TEST_WAV"]
    fn worker_pipeline_transcribes_a_pushed_window() {
        let model = real_model().expect("model files must exist");
        let samples = speech_samples();
        let (tx, rx) = mpsc::channel::<Event>();
        let queue: ChunkQueue<(String, Window)> = ChunkQueue::new();
        let worker_queue = queue.clone();
        let stop_flag = Arc::new(AtomicBool::new(false));
        let worker_stop = Arc::clone(&stop_flag);
        let worker = std::thread::spawn(move || {
            run_worker(model, worker_queue, worker_stop, None, move |event| {
                tx.send(event).unwrap();
            });
        });

        let chunk_len = (crate::audio::TARGET_RATE * 5) as usize;
        for (index, chunk) in samples.chunks(chunk_len).enumerate() {
            queue.push((
                "microphone".to_owned(),
                Window {
                    samples: chunk.to_vec(),
                    start_time: index as f64 * 5.0,
                    end_time: (index + 1) as f64 * 5.0,
                },
            ));
        }
        queue.close();
        worker.join().unwrap();

        let events: Vec<Event> = rx.iter().collect();
        let finals: Vec<&Event> = events
            .iter()
            .filter(|e| e.event == tid_protocol::event_names::FINAL_TRANSCRIPT)
            .collect();
        assert!(!finals.is_empty(), "speech windows must produce final events");
        let joined: String = finals
            .iter()
            .filter_map(|e| e.data["text"].as_str())
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            joined.to_lowercase().contains("test") || joined.to_lowercase().contains("engine"),
            "expected recognizable speech, got: {joined}"
        );
    }
}
