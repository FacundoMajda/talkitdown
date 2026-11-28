pub mod dispatch;
pub mod engine_state;
pub mod settings;

use std::io::{BufRead, Write};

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
        let _ = self.writer.write_all(line.as_bytes());
        let _ = self.writer.write_all(b"\n");
        let _ = self.writer.flush();
    }
}

fn main() -> std::io::Result<()> {
    let emitter: std::sync::Arc<dyn Fn(&tid_protocol::Event) + Send + Sync> =
        std::sync::Arc::new(|event| {
            let mut out = std::io::stdout().lock();
            let _ = out.write_all(event.to_line().as_bytes());
            let _ = out.write_all(b"\n");
            let _ = out.flush();
        });
    let state = match crate::engine_state::EngineState::open(emitter) {
        Ok(state) => std::sync::Arc::new(state),
        Err(error) => {
            let mut out = std::io::stdout().lock();
            let _ = out.write_all(
                tid_protocol::Event::error(&format!("engine state failed: {error}"))
                    .to_line()
                    .as_bytes(),
            );
            let _ = out.write_all(b"\n");
            let _ = out.flush();
            return Ok(());
        }
    };
    let stdin = std::io::stdin().lock();
    let stdout = std::io::stdout().lock();
    run(stdin, stdout, &dispatch::Registry::production(state))
}
pub mod dictation;
