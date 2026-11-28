pub mod client;
pub mod provider;
pub mod templates;

pub use client::{ChatClient, ChatOutput, Message, StreamGuard, StreamItem};
pub use provider::ProviderConfig;
pub use templates::{BuiltinTemplate, CustomTemplate, Template, BUILTIN_TEMPLATES};

#[derive(Debug, thiserror::Error)]
pub enum LlmError {
    #[error("llm config error: {0}")]
    Config(String),
    #[error("HTTP {status} from {url}")]
    Http { status: u16, url: String },
    #[error("request to {url} failed: {kind}")]
    Transport { url: String, kind: String },
    #[error("unexpected response shape from {url}")]
    Shape { url: String },
    #[error("stream cancelled")]
    Cancelled,
}
