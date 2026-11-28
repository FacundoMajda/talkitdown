use std::collections::VecDeque;

use serde_json::json;
use tid_protocol::{event_names, Event};

use crate::decode::Transcript;

pub const TARGET_SR: u32 = 16_000;
pub const DEFAULT_VAD_THRESHOLD: f32 = 0.0015;
const LEVEL_SCALE: f32 = 50.0;

#[derive(Debug, Clone, PartialEq)]
pub struct Window {
    pub samples: Vec<f32>,
    pub start_time: f64,
    pub end_time: f64,
}

pub struct BufferManager {
    buffer_samples: usize,
    overlap_samples: usize,
    buffer: VecDeque<f32>,
    start_time: f64,
    started: bool,
}

impl BufferManager {
    pub fn new(buffer_duration: f64, overlap_duration: f64) -> BufferManager {
        BufferManager {
            buffer_samples: (buffer_duration * f64::from(TARGET_SR)) as usize,
            overlap_samples: (overlap_duration * f64::from(TARGET_SR)) as usize,
            buffer: VecDeque::new(),
            start_time: 0.0,
            started: false,
        }
    }

    pub fn add(&mut self, samples: &[f32], timestamp: f64) -> Option<Window> {
        if !self.started {
            self.start_time = timestamp;
            self.started = true;
        }
        self.buffer.extend(samples.iter().copied());
        if self.buffer.len() < self.buffer_samples {
            return None;
        }
        let window: Vec<f32> = self.buffer.iter().take(self.buffer_samples).copied().collect();
        let start = self.start_time;
        let end = start + self.buffer_samples as f64 / f64::from(TARGET_SR);
        if self.overlap_samples > 0 {
            let keep_from = self.buffer.len() - self.overlap_samples;
            self.buffer.drain(..keep_from);
            self.start_time = end - self.overlap_samples as f64 / f64::from(TARGET_SR);
        } else {
            self.buffer.clear();
            self.started = false;
        }
        Some(Window { samples: window, start_time: start, end_time: end })
    }
}

pub fn has_speech(samples: &[f32], threshold: f32) -> bool {
    if samples.is_empty() {
        return false;
    }
    rms(samples) >= threshold
}

fn rms(samples: &[f32]) -> f32 {
    (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt()
}

pub fn level_of(samples: &[f32]) -> f32 {
    (rms(samples) * LEVEL_SCALE).min(1.0)
}

fn norm_words(text: &str) -> Vec<String> {
    text.split_whitespace()
        .map(|word| {
            word.to_lowercase()
                .chars()
                .filter(|c| c.is_alphanumeric())
                .collect()
        })
        .filter(|word: &String| !word.is_empty())
        .collect()
}

pub fn strip_prefix(previous: &str, current: &str) -> String {
    if previous.is_empty() || current.is_empty() {
        return current.to_owned();
    }
    let prev = norm_words(previous);
    let curr = norm_words(current);
    if prev.is_empty() || curr.is_empty() {
        return current.to_owned();
    }
    let max_match = prev.len().min(curr.len()).min(20);
    for size in (3..=max_match).rev() {
        if prev[prev.len() - size..] == curr[..size] {
            let kept = current
                .split_whitespace()
                .skip(curr.len() - (curr.len() - size))
                .collect::<Vec<_>>()
                .join(" ");
            return kept;
        }
    }
    current.to_owned()
}

pub struct DedupState {
    pub last_text: String,
    pub time_base: Option<f64>,
}

impl DedupState {
    pub fn new() -> DedupState {
        DedupState { last_text: String::new(), time_base: None }
    }
}

impl Default for DedupState {
    fn default() -> Self {
        Self::new()
    }
}

pub struct IngestResult {
    pub partial_text: String,
    pub final_text: Option<String>,
    pub start: f64,
    pub end: f64,
    pub level: f32,
}

pub fn finish_window(
    window: &Window,
    dedup: &mut DedupState,
    transcript: &Transcript,
) -> IngestResult {
    if transcript.text.trim().is_empty() {
        dedup.last_text = String::new();
        return IngestResult {
            partial_text: String::new(),
            final_text: None,
            start: 0.0,
            end: 0.0,
            level: 0.0,
        };
    }
    let clean = transcript.text.trim().to_owned();
    let deduped = strip_prefix(&dedup.last_text, &clean);
    dedup.last_text = clean.clone();
    let base = *dedup.time_base.get_or_insert(window.start_time);
    IngestResult {
        partial_text: clean,
        final_text: if deduped.trim().is_empty() { None } else { Some(deduped) },
        start: window.start_time - base,
        end: window.end_time - base,
        level: level_of(&window.samples),
    }
}

pub fn transcript_events(result: &IngestResult, source: &str) -> Vec<Event> {
    let mut events = Vec::with_capacity(2);
    if result.partial_text.is_empty() {
        return events;
    }
    events.push(Event::new(
        event_names::PARTIAL_TRANSCRIPT,
        json!({
            "text": result.partial_text,
            "start": (result.start * 100.0).round() / 100.0,
            "end": (result.end * 100.0).round() / 100.0,
            "level": (f64::from(result.level) * 1000.0).round() / 1000.0,
            "source": source,
        }),
    ));
    if let Some(final_text) = &result.final_text {
        events.push(Event::new(
            event_names::FINAL_TRANSCRIPT,
            json!({
                "text": final_text,
                "start": (result.start * 100.0).round() / 100.0,
                "end": (result.end * 100.0).round() / 100.0,
                "level": (f64::from(result.level) * 1000.0).round() / 1000.0,
                "source": source,
            }),
        ));
    }
    events
}

#[cfg(test)]
mod tests {
    use super::*;

    fn constant(rate_seconds: f64, value: f32) -> Vec<f32> {
        vec![value; (rate_seconds * f64::from(TARGET_SR)) as usize]
    }

    #[test]
    fn buffer_emits_five_second_windows_with_two_second_overlap() {
        let mut buffer = BufferManager::new(5.0, 2.0);
        assert!(buffer.add(&constant(1.0, 0.1), 10.0).is_none());
        let window = buffer.add(&constant(4.5, 0.1), 11.0).expect("5.5s total must fill");
        assert_eq!(window.samples.len(), 80_000);
        assert!((window.start_time - 10.0).abs() < 1e-9);
        assert!((window.end_time - 15.0).abs() < 1e-9);
        assert_eq!(buffer.buffer.len(), 32_000);
        assert!((buffer.start_time - 13.0).abs() < 1e-9);
    }

    #[test]
    fn vad_threshold_gates_silence_and_speech() {
        assert!(!has_speech(&vec![0.0; 16_000], DEFAULT_VAD_THRESHOLD));
        assert!(has_speech(&vec![0.01; 16_000], DEFAULT_VAD_THRESHOLD));
        assert!(!has_speech(&[], DEFAULT_VAD_THRESHOLD));
    }

    #[test]
    fn level_maps_rms_times_fifty_clamped_to_one() {
        assert!((level_of(&vec![0.01; 100]) - 0.5).abs() < 1e-6);
        assert!((level_of(&vec![1.0; 100]) - 1.0).abs() < 1e-6);
    }

    #[test]
    fn strip_prefix_removes_the_overlapping_tail_words() {
        let previous = "welcome to the meeting everyone let us begin";
        let current = "let us begin with the agenda for today";
        assert_eq!(strip_prefix(previous, current), "with the agenda for today");
    }

    #[test]
    fn strip_prefix_strips_a_three_word_overlap() {
        let previous = "we start now and continue";
        let current = "now and continue tomorrow with more";
        assert_eq!(strip_prefix(previous, current), "tomorrow with more");
    }

    #[test]
    fn strip_prefix_handles_fuzzy_word_shapes() {
        let previous = "the quarterly revenue report shows";
        let current = "revenue report shows! strong growth this quarter";
        assert_eq!(strip_prefix(previous, current), "strong growth this quarter");
    }

    #[test]
    fn transcript_events_match_the_python_payload_shape() {
        let mut buffer = BufferManager::new(5.0, 2.0);
        buffer.add(&constant(5.0, 0.02), 100.0);
        let window = buffer.add(&constant(5.0, 0.02), 106.0).unwrap();
        let mut dedup = DedupState::new();
        let transcript = Transcript {
            text: "hola mundo".to_owned(),
            tokens: vec![(1, 0)],
            detected_language: Some("es".to_owned()),
        };
        let result = finish_window(&window, &mut DedupState::new(), &transcript);
        let events = transcript_events(&result, "system");
        assert_eq!(events.len(), 2);
        let partial: serde_json::Value = serde_json::from_str(&events[0].to_line()).unwrap();
        assert_eq!(partial["event"], "PartialTranscript");
        assert_eq!(partial["data"]["text"], "hola mundo");
        assert_eq!(partial["data"]["source"], "system");
        assert_eq!(partial["data"]["start"], 0.0);
        let final_event: serde_json::Value = serde_json::from_str(&events[1].to_line()).unwrap();
        assert_eq!(final_event["event"], "FinalTranscript");
        assert_eq!(final_event["data"]["text"], "hola mundo");
    }

    #[test]
    fn empty_transcript_resets_dedup_state_and_emits_nothing() {
        let mut dedup = DedupState { last_text: "previous words here".to_owned(), time_base: Some(1.0) };
        let window = Window { samples: vec![0.0; 1000], start_time: 2.0, end_time: 3.0 };
        let transcript = Transcript { text: String::new(), tokens: vec![], detected_language: None };
        let result = finish_window(&window, &mut dedup, &transcript);
        assert!(result.final_text.is_none());
        assert!(transcript_events(&result, "system").is_empty());
        assert!(dedup.last_text.is_empty());
    }
}
