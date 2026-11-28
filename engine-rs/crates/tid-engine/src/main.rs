//! talkitdown's Rust engine.
//!
//! This scaffold mirrors the Python engine's process shape (`engine/main.py`)
//! so it is a drop-in replacement at the IPC level: read request lines from
//! stdin, dispatch them to a command registry, write replies and bus events
//! to stdout, one JSON object per line, flushed immediately.
//!
//! Contract (see `tid-protocol`):
//! - stdin:  `{"cmd": "...", "args": {...}, "id": <any>}` per line
//! - stdout: `{"id": ..., "result": ...}` / `{"id": ..., "error": "..."}`
//!           and `{"event": "<Name>", "data": {...}}`
//!
//! Error behavior mirrors `dispatch_line`: failures always publish an ERROR
//! event, and additionally emit an `{"id", "error"}` reply when the request
//! carried an id. The raw line is never echoed back into events or logs —
//! args can carry `llm_api_key`.

pub mod dispatch;

use std::io::{BufRead, Write};

/// Reads stdin line-by-line and dispatches until EOF. Kept as a free
/// function over generic reader/writer so integration tests can drive the
/// whole loop in-memory.
pub fn run<R, W>(reader: R, writer: W, registry: &dispatch::Registry) -> std::io::Result<()>
where
    R: BufRead,
    W: Write,
{
    let mut writer = writer;
    for line in reader.lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let mut out = LineSink { writer: &mut writer };
        dispatch::dispatch_line(&line, registry, &mut out);
    }
    Ok(())
}

struct LineSink<'w, W: Write> {
    writer: &'w mut W,
}

impl<W: Write> dispatch::Sink for LineSink<'_, W> {
    fn emit(&mut self, line: &str) {
        // flush=True semantics: the client must see every reply/event the
        // moment it is produced; stdout is block-buffered by default.
        let _ = self.writer.write_all(line.as_bytes());
        let _ = self.writer.write_all(b"\n");
        let _ = self.writer.flush();
    }
}

/// The binary entrypoint: wire the real stdout/stdin and the production
/// registry. Later slices replace `Registry::scaffold()` with handlers that
/// bind audio capture, the ONNX session, and storage.
fn main() -> std::io::Result<()> {
    let stdin = std::io::stdin().lock();
    let stdout = std::io::stdout().lock();
    run(stdin, stdout, &dispatch::Registry::scaffold())
}
