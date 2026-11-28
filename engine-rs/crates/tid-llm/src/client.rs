use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use ureq::Agent;

use crate::provider::ProviderConfig;
use crate::LlmError;

const STREAM_POLL_INTERVAL: Duration = Duration::from_millis(250);
const STREAM_STALL_TIMEOUT: Duration = Duration::from_secs(60);
const THINK_OPEN: &str = "\u{3c}think\u{3e}";
const THINK_CLOSE: &str = "\u{3c}/think\u{3e}";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Message {
    pub role: String,
    pub content: String,
}

impl Message {
    pub fn new(role: &str, content: impl Into<String>) -> Self {
        Self {
            role: role.to_string(),
            content: content.into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ChatOutput {
    pub text: String,
    pub reasoning_stripped: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum StreamItem {
    Delta(String),
    Stalled,
}

enum StreamEvent {
    Delta(String),
    Error(LlmError),
    Done,
}

pub struct ChatClient {
    agent: Agent,
    config: ProviderConfig,
    ollama_host: bool,
}

impl ChatClient {
    pub fn new(config: ProviderConfig) -> Result<Self, LlmError> {
        let ollama_host = config.is_ollama_host();
        Self::with_ollama_flag(config, ollama_host)
    }

    fn with_ollama_flag(config: ProviderConfig, ollama_host: bool) -> Result<Self, LlmError> {
        if config.model.is_empty() {
            return Err(LlmError::Config("model is required".to_string()));
        }
        if config.base_url.is_empty() {
            return Err(LlmError::Config("base_url is required".to_string()));
        }
        let timeout = Duration::from_secs(config.timeout_secs.max(1));
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(timeout)
            .timeout_read(timeout)
            .build();
        Ok(Self {
            agent,
            config,
            ollama_host,
        })
    }

    fn url(&self) -> String {
        format!("{}/chat/completions", self.config.base_url)
    }

    fn post(&self, url: &str, payload: &Value) -> Result<ureq::Response, LlmError> {
        let mut request = self.agent.post(url);
        if !self.config.api_key.is_empty() {
            request = request.set("Authorization", &format!("Bearer {}", self.config.api_key));
        }
        match request.send_json(payload) {
            Ok(response) => Ok(response),
            Err(ureq::Error::Status(status, _)) => Err(LlmError::Http {
                status,
                url: url.to_string(),
            }),
            Err(ureq::Error::Transport(transport)) => Err(LlmError::Transport {
                url: url.to_string(),
                kind: transport.kind().to_string(),
            }),
        }
    }

    pub fn chat_raw(
        &self,
        messages: &[Message],
        max_tokens: u32,
        temperature: f64,
    ) -> Result<ChatOutput, LlmError> {
        let url = self.url();
        let mut payload = json!({
            "model": self.config.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        });
        if self.ollama_host {
            payload["reasoning_effort"] = json!("none");
        }
        let mut response = self.post(&url, &payload);
        if response.is_err() && self.ollama_host && payload.get("reasoning_effort").is_some() {
            let mut retry_payload = payload.clone();
            if let Some(object) = retry_payload.as_object_mut() {
                object.remove("reasoning_effort");
            }
            response = self.post(&url, &retry_payload);
        }
        let response = response?;
        let data: Value = match response.into_json() {
            Ok(data) => data,
            Err(_) => {
                return Ok(ChatOutput {
                    text: String::new(),
                    reasoning_stripped: false,
                })
            }
        };
        let content = data
            .get("choices")
            .and_then(|choices| choices.get(0))
            .and_then(|choice| choice.get("message"))
            .and_then(|message| message.get("content"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let (text, stripped) = strip_reasoning(content);
        Ok(ChatOutput {
            text,
            reasoning_stripped: stripped,
        })
    }

    pub fn stream(
        &self,
        messages: &[Message],
        max_tokens: u32,
        temperature: f64,
        cancel: Arc<AtomicBool>,
    ) -> Result<StreamGuard, LlmError> {
        self.stream_with_stall(messages, max_tokens, temperature, cancel, STREAM_STALL_TIMEOUT)
    }

    pub fn stream_with_stall(
        &self,
        messages: &[Message],
        max_tokens: u32,
        temperature: f64,
        cancel: Arc<AtomicBool>,
        stall_timeout: Duration,
    ) -> Result<StreamGuard, LlmError> {
        let url = self.url();
        let payload = json!({
            "model": self.config.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": true,
        });
        let response = self.post(&url, &payload)?;
        let reader = response.into_reader();
        let (sender, receiver) = mpsc::channel();
        std::thread::spawn(move || {
            let mut stripper = StreamStripper::new();
            let mut reader = BufReader::new(reader);
            loop {
                let mut line = String::new();
                match reader.read_line(&mut line) {
                    Ok(0) => break,
                    Ok(_) => {
                        let trimmed = line.trim();
                        if trimmed.is_empty() {
                            continue;
                        }
                        let Some(payload_text) = trimmed.strip_prefix("data:") else {
                            continue;
                        };
                        let payload_text = payload_text.trim();
                        if payload_text.is_empty() {
                            continue;
                        }
                        if payload_text == "[DONE]" {
                            break;
                        }
                        let Ok(object) = serde_json::from_str::<Value>(payload_text) else {
                            continue;
                        };
                        let delta = object
                            .get("choices")
                            .and_then(|choices| choices.get(0))
                            .and_then(|choice| choice.get("delta"))
                            .and_then(|delta| delta.get("content"))
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        if delta.is_empty() {
                            continue;
                        }
                        let piece = stripper.push(delta);
                        if !piece.is_empty()
                            && sender.send(StreamEvent::Delta(piece)).is_err()
                        {
                            return;
                        }
                    }
                    Err(_) => {
                        let _ = sender.send(StreamEvent::Error(LlmError::Transport {
                            url: url.clone(),
                            kind: "stream read failed".to_string(),
                        }));
                        return;
                    }
                }
            }
            let tail = stripper.finish();
            if !tail.is_empty() {
                let _ = sender.send(StreamEvent::Delta(tail));
            }
            let _ = sender.send(StreamEvent::Done);
        });
        Ok(StreamGuard {
            receiver,
            cancel,
            poll: STREAM_POLL_INTERVAL,
            stall: stall_timeout,
            last_activity: Instant::now(),
            finished: false,
        })
    }
}

pub struct StreamGuard {
    receiver: Receiver<StreamEvent>,
    cancel: Arc<AtomicBool>,
    poll: Duration,
    stall: Duration,
    last_activity: Instant,
    finished: bool,
}

impl StreamGuard {
    pub fn next_chunk(&mut self) -> Result<Option<StreamItem>, LlmError> {
        if self.finished {
            return Ok(None);
        }
        if self.cancel.load(Ordering::Relaxed) {
            self.finished = true;
            return Err(LlmError::Cancelled);
        }
        loop {
            match self.receiver.recv_timeout(self.poll) {
                Ok(StreamEvent::Delta(piece)) => {
                    self.last_activity = Instant::now();
                    return Ok(Some(StreamItem::Delta(piece)));
                }
                Ok(StreamEvent::Error(error)) => {
                    self.finished = true;
                    return Err(error);
                }
                Ok(StreamEvent::Done) => {
                    self.finished = true;
                    return Ok(None);
                }
                Err(RecvTimeoutError::Timeout) => {
                    if self.cancel.load(Ordering::Relaxed) {
                        self.finished = true;
                        return Err(LlmError::Cancelled);
                    }
                    if self.last_activity.elapsed() >= self.stall {
                        self.finished = true;
                        return Ok(Some(StreamItem::Stalled));
                    }
                }
                Err(RecvTimeoutError::Disconnected) => {
                    self.finished = true;
                    return Ok(None);
                }
            }
        }
    }
}

impl Drop for StreamGuard {
    fn drop(&mut self) {
        self.cancel.store(true, Ordering::Relaxed);
    }
}

fn strip_reasoning(text: &str) -> (String, bool) {
    if text.is_empty() {
        return (String::new(), false);
    }
    let lowered = text.to_ascii_lowercase();
    let mut out = String::new();
    let mut pos = 0usize;
    let mut count = 0usize;
    while let Some(offset) = lowered[pos..].find(THINK_OPEN) {
        let start = pos + offset;
        match lowered[start + THINK_OPEN.len()..].find(THINK_CLOSE) {
            Some(close_offset) => {
                out.push_str(&text[pos..start]);
                pos = start + THINK_OPEN.len() + close_offset + THINK_CLOSE.len();
                count += 1;
            }
            None => break,
        }
    }
    if count == 0 {
        return (text.to_string(), false);
    }
    out.push_str(&text[pos..]);
    (out.trim().to_string(), true)
}

struct StreamStripper {
    inside: bool,
    tail: String,
}

impl StreamStripper {
    fn new() -> Self {
        Self {
            inside: false,
            tail: String::new(),
        }
    }

    fn push(&mut self, delta: &str) -> String {
        let mut pending = std::mem::take(&mut self.tail);
        pending.push_str(delta);
        let mut out = String::new();
        loop {
            if self.inside {
                match find_case_insensitive(&pending, THINK_CLOSE) {
                    Some(index) => {
                        pending = pending[index + THINK_CLOSE.len()..].to_string();
                        self.inside = false;
                    }
                    None => {
                        self.tail = pending;
                        return out;
                    }
                }
            }
            match find_case_insensitive(&pending, THINK_OPEN) {
                Some(index) => {
                    out.push_str(&pending[..index]);
                    match find_case_insensitive(&pending[index + THINK_OPEN.len()..], THINK_CLOSE) {
                        Some(close_offset) => {
                            pending = pending
                                [index + THINK_OPEN.len() + close_offset + THINK_CLOSE.len()..]
                                .to_string();
                        }
                        None => {
                            self.inside = true;
                            self.tail = pending[index + THINK_OPEN.len()..].to_string();
                            return out;
                        }
                    }
                }
                None => {
                    let keep = partial_marker_suffix_len(&pending);
                    let emit_len = pending.len() - keep;
                    out.push_str(&pending[..emit_len]);
                    self.tail = pending[emit_len..].to_string();
                    return out;
                }
            }
        }
    }

    fn finish(&mut self) -> String {
        std::mem::take(&mut self.tail)
    }
}

fn find_case_insensitive(haystack: &str, needle: &str) -> Option<usize> {
    haystack
        .to_ascii_lowercase()
        .find(&needle.to_ascii_lowercase())
}

fn partial_marker_suffix_len(pending: &str) -> usize {
    let marker = THINK_OPEN.as_bytes();
    let bytes = pending.as_bytes();
    for len in (1..marker.len()).rev() {
        if bytes.len() < len {
            continue;
        }
        let suffix = &bytes[bytes.len() - len..];
        if suffix
            .iter()
            .zip(marker.iter())
            .all(|(byte, expected)| byte.to_ascii_lowercase() == expected.to_ascii_lowercase())
        {
            return len;
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::sync::Mutex;

    fn compat_config(port: u16) -> ProviderConfig {
        ProviderConfig {
            provider: "openai_compat".to_string(),
            model: "test-model".to_string(),
            base_url: format!("http://127.0.0.1:{port}"),
            api_key: String::new(),
            timeout_secs: 5,
        }
    }

    fn read_request(stream: &mut TcpStream) -> String {
        let mut head = Vec::new();
        let mut byte = [0u8; 1];
        loop {
            match stream.read(&mut byte) {
                Ok(0) => break,
                Ok(_) => {
                    head.push(byte[0]);
                    if head.ends_with(b"\r\n\r\n") {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
        let head_text = String::from_utf8_lossy(&head).to_string();
        let mut length = 0usize;
        for line in head_text.lines() {
            if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                if let Ok(parsed) = value.trim().parse::<usize>() {
                    length = parsed;
                }
            }
        }
        let mut body = vec![0u8; length];
        if length > 0 {
            let _ = stream.read_exact(&mut body);
        }
        format!("{head_text}{}", String::from_utf8_lossy(&body))
    }

    fn serve(responses: Vec<String>, collector: Option<Arc<Mutex<Vec<String>>>>) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for response in responses {
                let Ok((mut stream, _)) = listener.accept() else {
                    return;
                };
                let request = read_request(&mut stream);
                if let Some(collector) = &collector {
                    collector.lock().unwrap().push(request);
                }
                let _ = stream.write_all(response.as_bytes());
                let _ = stream.flush();
            }
        });
        port
    }

    fn json_response(status_line: &str, body: &str) -> String {
        format!(
            "{status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    }

    const SSE_HEADERS: &str = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n";

    fn sse_event(content: &str) -> String {
        format!(
            "data: {}\n\n",
            json!({"choices": [{"delta": {"content": content}}]})
        )
    }

    fn serve_stream(frames: Vec<String>, hold_open: bool) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let Ok((mut stream, _)) = listener.accept() else {
                return;
            };
            let request = read_request(&mut stream);
            let _ = stream.write_all(SSE_HEADERS.as_bytes());
            for (index, frame) in frames.iter().enumerate() {
                let chunk = format!("{:x}\r\n{}\r\n", frame.len(), frame);
                let _ = stream.write_all(chunk.as_bytes());
                let _ = stream.flush();
            }
            if hold_open {
                std::thread::sleep(Duration::from_secs(30));
            } else {
                let _ = stream.write_all(b"0\r\n\r\n");
                let _ = stream.flush();
            }
        });
        port
    }

    #[test]
    fn chat_raw_parses_content_and_strips_reasoning() {
        let body = json!({"choices": [{"message": {"content": "Pre \u{3c}think\u{3e} hidden chain \u{3c}/think\u{3e} Post"}}]})
            .to_string();
        let port = serve(vec![json_response("HTTP/1.1 200 OK", &body)], None);
        let client = ChatClient::new(compat_config(port)).unwrap();
        let out = client
            .chat_raw(&[Message::new("user", "hi")], 64, 0.1)
            .unwrap();
        assert_eq!(out.text, "Pre  Post");
        assert!(out.reasoning_stripped);
    }

    #[test]
    fn chat_raw_error_hides_response_body() {
        let port = serve(
            vec![json_response(
                "HTTP/1.1 500 Internal Server Error",
                "SECRET-INTERNAL-ERROR-BODY",
            )],
            None,
        );
        let client = ChatClient::new(compat_config(port)).unwrap();
        let error = client
            .chat_raw(&[Message::new("user", "hi")], 64, 0.1)
            .unwrap_err();
        let message = error.to_string();
        assert!(message.contains("500"));
        assert!(message.contains(&format!("http://127.0.0.1:{port}/chat/completions")));
        assert!(!message.contains("SECRET-INTERNAL-ERROR-BODY"));
    }

    #[test]
    fn ollama_retries_once_without_reasoning_effort() {
        let bodies = Arc::new(Mutex::new(Vec::new()));
        let ok_body = json!({"choices": [{"message": {"content": "retry ok"}}]}).to_string();
        let port = serve(
            vec![
                json_response("HTTP/1.1 400 Bad Request", "{\"error\": \"nope\"}"),
                json_response("HTTP/1.1 200 OK", &ok_body),
            ],
            Some(bodies.clone()),
        );
        let config = ProviderConfig {
            provider: "ollama".to_string(),
            model: "llama3".to_string(),
            base_url: format!("http://127.0.0.1:{port}"),
            api_key: String::new(),
            timeout_secs: 5,
        };
        let client = ChatClient::with_ollama_flag(config, true).unwrap();
        let out = client
            .chat_raw(&[Message::new("user", "hi")], 64, 0.1)
            .unwrap();
        assert_eq!(out.text, "retry ok");
        let requests = bodies.lock().unwrap();
        assert_eq!(requests.len(), 2);
        assert!(requests[0].contains("\"reasoning_effort\":\"none\""));
        assert!(!requests[1].contains("reasoning_effort"));
    }

    #[test]
    fn stream_joins_deltas_until_done() {
        let port = serve_stream(
            vec![
                sse_event("Hello"),
                sse_event(" world"),
                sse_event("!"),
                "data: [DONE]\n\n".to_string(),
            ],
            false,
        );
        let client = ChatClient::new(compat_config(port)).unwrap();
        let cancel = Arc::new(AtomicBool::new(false));
        let mut guard = client
            .stream(&[Message::new("user", "hi")], 64, 0.1, cancel)
            .unwrap();
        let mut text = String::new();
        loop {
            match guard.next_chunk().unwrap() {
                Some(StreamItem::Delta(piece)) => text.push_str(&piece),
                Some(StreamItem::Stalled) => panic!("unexpected stall"),
                None => break,
            }
        }
        assert_eq!(text, "Hello world!");
    }

    #[test]
    fn stream_cancel_returns_error_mid_stream() {
        let port = serve_stream(vec![sse_event("Hello")], true);
        let client = ChatClient::new(compat_config(port)).unwrap();
        let cancel = Arc::new(AtomicBool::new(false));
        let mut guard = client
            .stream(&[Message::new("user", "hi")], 64, 0.1, cancel.clone())
            .unwrap();
        assert_eq!(
            guard.next_chunk().unwrap(),
            Some(StreamItem::Delta("Hello".to_string()))
        );
        cancel.store(true, Ordering::Relaxed);
        assert!(matches!(guard.next_chunk(), Err(LlmError::Cancelled)));
    }

    #[test]
    fn stream_stall_returns_stalled_after_timeout() {
        let port = serve_stream(vec![sse_event("Hello")], true);
        let client = ChatClient::new(compat_config(port)).unwrap();
        let cancel = Arc::new(AtomicBool::new(false));
        let mut guard = client
            .stream_with_stall(
                &[Message::new("user", "hi")],
                64,
                0.1,
                cancel,
                Duration::from_millis(300),
            )
            .unwrap();
        assert!(matches!(
            guard.next_chunk().unwrap(),
            Some(StreamItem::Delta(_))
        ));
        assert!(matches!(guard.next_chunk().unwrap(), Some(StreamItem::Stalled)));
        assert_eq!(guard.next_chunk().unwrap(), None);
    }
}
