pub mod audio;
pub mod capture;
pub mod decode;
pub mod model_manager;
pub mod parakeet;
pub mod pipeline;
pub mod session;

use std::sync::OnceLock;

static DEBUG_FILE: OnceLock<std::path::PathBuf> = OnceLock::new();

pub fn init_debug_log() {
    let dir = std::env::temp_dir().join("talkitdown-debug");
    std::fs::create_dir_all(&dir).ok();
    DEBUG_FILE.set(dir.join("pipeline.log")).ok();
}

pub fn debug_log(message: &str) {
    let Some(path) = DEBUG_FILE.get() else { return };
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        use std::io::Write as _;
        let _ = writeln!(f, "{:.3} {}", ts, message);
    }
}

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;

use serde::{Deserialize, Serialize};
use tid_protocol::Event;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TranscriptUpdate {
    pub sequence_id: u64,
    pub is_partial: bool,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub confidence: Option<f32>,
    pub audio_start_ms: u64,
    pub audio_end_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LossAudit {
    pub queued: u64,
    pub completed: u64,
    pub lost: u64,
}

impl LossAudit {
    pub fn is_clean(&self) -> bool {
        self.lost == 0
    }
}

struct Shared<T> {
    items: Mutex<VecDeque<T>>,
    available: Condvar,
    queued: AtomicU64,
    completed: AtomicU64,
    in_flight: AtomicU64,
    closed: AtomicBool,
}

pub struct ChunkQueue<T> {
    shared: Arc<Shared<T>>,
}

impl<T> Clone for ChunkQueue<T> {
    fn clone(&self) -> Self {
        ChunkQueue { shared: Arc::clone(&self.shared) }
    }
}

impl<T> Default for ChunkQueue<T> {
    fn default() -> Self {
        Self::new()
    }
}

impl<T> ChunkQueue<T> {
    pub fn new() -> ChunkQueue<T> {
        ChunkQueue {
            shared: Arc::new(Shared {
                items: Mutex::new(VecDeque::new()),
                available: Condvar::new(),
                queued: AtomicU64::new(0),
                completed: AtomicU64::new(0),
                in_flight: AtomicU64::new(0),
                closed: AtomicBool::new(false),
            }),
        }
    }

    pub fn push(&self, item: T) -> bool {
        if self.shared.closed.load(Ordering::SeqCst) {
            return false;
        }
        self.shared.queued.fetch_add(1, Ordering::SeqCst);
        let mut items = self.shared.items.lock().expect("queue mutex poisoned");
        items.push_back(item);
        drop(items);
        self.shared.available.notify_all();
        true
    }

    fn pop(&self) -> Option<T> {
        let mut items = self.shared.items.lock().expect("queue mutex poisoned");
        loop {
            if let Some(item) = items.pop_front() {
                self.shared.in_flight.fetch_add(1, Ordering::SeqCst);
                return Some(item);
            }
            if self.shared.closed.load(Ordering::SeqCst) {
                return None;
            }
            items = self
                .shared
                .available
                .wait(items)
                .expect("queue mutex poisoned");
        }
    }

    fn mark_completed(&self) {
        self.shared.completed.fetch_add(1, Ordering::SeqCst);
        self.shared.in_flight.fetch_sub(1, Ordering::SeqCst);
    }

    fn mark_abandoned(&self) {
        self.shared.in_flight.fetch_sub(1, Ordering::SeqCst);
    }

    pub fn close(&self) {
        self.shared.closed.store(true, Ordering::SeqCst);
        self.shared.available.notify_all();
    }

    pub fn audit(&self) -> LossAudit {
        let queued = self.shared.queued.load(Ordering::SeqCst);
        let completed = self.shared.completed.load(Ordering::SeqCst);
        LossAudit {
            queued,
            completed,
            lost: queued.saturating_sub(completed),
        }
    }

    pub fn is_closed(&self) -> bool {
        self.shared.closed.load(Ordering::SeqCst)
    }
}

pub fn spawn_worker<T, F, E>(
    queue: ChunkQueue<T>,
    sequence_offset: u64,
    mut process: F,
    mut emit: E,
) -> JoinHandle<()>
where
    T: Send + 'static,
    F: FnMut(T, u64) -> Result<TranscriptUpdate, String> + Send + 'static,
    E: FnMut(Event) + Send + 'static,
{
    std::thread::Builder::new()
        .name("transcribe-worker".to_owned())
        .spawn(move || {
            let mut next_sequence = sequence_offset;
            loop {
                let Some(item) = queue.pop() else {
                    break;
                };
                match process(item, next_sequence) {
                    Ok(update) => {
                        queue.mark_completed();
                        next_sequence += 1;
                        emit(Event::new(
                            if update.is_partial {
                                tid_protocol::event_names::PARTIAL_TRANSCRIPT
                            } else {
                                tid_protocol::event_names::FINAL_TRANSCRIPT
                            },
                            serde_json::to_value(&update)
                                .expect("transcript update serialization cannot fail"),
                        ));
                    }
                    Err(error) => {
                        queue.mark_abandoned();
                        emit(Event::error(&format!("transcription chunk lost: {error}")));
                    }
                }
            }
        })
        .expect("failed to spawn transcribe worker")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn every_item_is_processed_in_order_with_no_loss() {
        let queue = ChunkQueue::<String>::new();
        let (tx, rx) = mpsc::channel::<Event>();
        let worker = spawn_worker(
            queue.clone(),
            0,
            |item, seq| {
                Ok(TranscriptUpdate {
                    sequence_id: seq,
                    is_partial: false,
                    text: item,
                    confidence: None,
                    audio_start_ms: 0,
                    audio_end_ms: 0,
                })
            },
            move |event| tx.send(event).unwrap(),
        );

        const N: u64 = 100;
        for i in 0..N {
            assert!(queue.push(format!("chunk-{i}")));
        }
        queue.close();
        worker.join().unwrap();
        let audit = queue.audit();

        assert_eq!(audit, LossAudit { queued: N, completed: N, lost: 0 });
        assert!(audit.is_clean());

        let mut texts = Vec::new();
        while let Ok(event) = rx.try_recv() {
            texts.push(event.data["text"].as_str().unwrap().to_owned());
        }
        assert_eq!(texts.len() as u64, N);
        for (i, text) in texts.iter().enumerate() {
            assert_eq!(text, &format!("chunk-{i}"));
        }
    }

    #[test]
    fn processor_failure_counts_as_lost_and_publishes_an_error_event() {
        let queue = ChunkQueue::<String>::new();
        let (tx, rx) = mpsc::channel::<Event>();
        let worker = spawn_worker(
            queue.clone(),
            0,
            |item: String, _seq| {
                if item == "chunk-5" {
                    Err(format!("inference failed for {item}"))
                } else {
                    Ok(TranscriptUpdate {
                        sequence_id: 0,
                        is_partial: false,
                        text: item,
                        confidence: None,
                        audio_start_ms: 0,
                        audio_end_ms: 0,
                    })
                }
            },
            move |event| tx.send(event).unwrap(),
        );

        for i in 0..10 {
            queue.push(format!("chunk-{i}"));
        }
        queue.close();
        worker.join().unwrap();
        let audit = queue.audit();

        assert_eq!(audit.queued, 10);
        assert_eq!(audit.completed, 9);
        assert_eq!(audit.lost, 1);
        assert!(!audit.is_clean());

        let events: Vec<Event> = rx.iter().collect();
        assert!(events
            .iter()
            .any(|e| e.event == tid_protocol::event_names::ERROR
                && e.data["message"]
                    .as_str()
                    .unwrap()
                    .contains("chunk-5")));
    }

    #[test]
    fn push_after_close_is_rejected_not_silently_dropped() {
        let queue = ChunkQueue::<String>::new();
        queue.close();
        assert!(queue.is_closed());
        assert!(!queue.push("late".to_owned()));
        assert_eq!(queue.audit(), LossAudit { queued: 0, completed: 0, lost: 0 });
    }

    #[test]
    fn worker_exits_once_closed_and_drained() {
        let queue = ChunkQueue::<String>::new();
        let worker = spawn_worker(
            queue.clone(),
            0,
            |item: String, seq| {
                Ok(TranscriptUpdate {
                    sequence_id: seq,
                    is_partial: false,
                    text: item,
                    confidence: None,
                    audio_start_ms: 0,
                    audio_end_ms: 0,
                })
            },
            |_| {},
        );
        assert!(queue.push("one".to_owned()));
        queue.close();
        worker.join().expect("worker must exit after close+drain");
        assert!(queue.audit().is_clean());
    }
}
