use crate::LlmError;

pub const KNOWN_BASE_URLS: [(&str, &str); 14] = [
    ("openai", "https://api.openai.com/v1"),
    ("anthropic", "https://api.anthropic.com/v1"),
    ("groq", "https://api.groq.com/openai/v1"),
    ("minimax", "https://api.minimax.io/v1"),
    ("openrouter", "https://openrouter.ai/api/v1"),
    ("deepseek", "https://api.deepseek.com/v1"),
    ("together", "https://api.together.xyz/v1"),
    ("mistral", "https://api.mistral.ai/v1"),
    ("google", "https://generativelanguage.googleapis.com/v1beta"),
    ("cohere", "https://api.cohere.com/v1"),
    ("xai", "https://api.x.ai/v1"),
    ("ollama", ""),
    ("anyscale", "https://api.endpoints.anyscale.com/v1"),
    ("openai_compat", ""),
];

pub fn known_base_url(name: &str) -> Option<&'static str> {
    KNOWN_BASE_URLS
        .iter()
        .find(|(candidate, _)| *candidate == name)
        .map(|(_, base)| *base)
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProviderConfig {
    pub provider: String,
    pub model: String,
    pub base_url: String,
    pub api_key: String,
    pub timeout_secs: u64,
}

impl ProviderConfig {
    pub fn resolve(
        provider: &str,
        model: &str,
        base_url_override: &str,
        api_key: &str,
        timeout_secs: u64,
    ) -> Result<Self, LlmError> {
        let name = provider.trim().to_lowercase();
        let raw_base_url = if name == "ollama" {
            if !base_url_override.is_empty() {
                base_url_override.to_string()
            } else {
                std::env::var("OLLAMA_HOST")
                    .ok()
                    .filter(|host| !host.trim().is_empty())
                    .unwrap_or_else(|| "http://localhost:11434".to_string())
            }
        } else if !base_url_override.is_empty() {
            base_url_override.to_string()
        } else {
            known_base_url(&name).unwrap_or_default().to_string()
        };
        let base_url = raw_base_url.trim_end_matches('/').to_string();
        if model.is_empty() && name != "ollama" {
            return Err(LlmError::Config(format!(
                "TALKITDOWN_LLM_MODEL is required for provider '{name}' (e.g. 'gpt-4o-mini', 'llama-3.3-70b-versatile', ...)"
            )));
        }
        if base_url.is_empty() {
            let aliases = KNOWN_BASE_URLS
                .iter()
                .map(|(name, _)| *name)
                .collect::<Vec<_>>()
                .join(", ");
            return Err(LlmError::Config(format!(
                "Unknown provider '{name}' and no TALKITDOWN_LLM_BASE_URL set. Known aliases: {aliases}, or use 'openai_compat' with TALKITDOWN_LLM_BASE_URL for a custom endpoint."
            )));
        }
        Ok(Self {
            provider: name,
            model: model.to_string(),
            base_url,
            api_key: api_key.to_string(),
            timeout_secs,
        })
    }

    pub fn is_ollama_host(&self) -> bool {
        url_port(&self.base_url) == Some(11434)
    }
}

fn url_port(url: &str) -> Option<u16> {
    let after_scheme = match url.split_once("://") {
        Some((_, rest)) => rest,
        None => url,
    };
    let host_port = after_scheme.split(['/', '?', '#']).next()?;
    if let Some(rest) = host_port.strip_prefix('[') {
        let bracket_end = rest.find(']')?;
        let after_bracket = rest.get(bracket_end + 1..)?.strip_prefix(':')?;
        return after_bracket.parse().ok();
    }
    let (_, port) = host_port.rsplit_once(':')?;
    port.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    static ENV_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn every_known_provider_resolves_its_base_url() {
        let expected = [
            ("openai", "https://api.openai.com/v1"),
            ("anthropic", "https://api.anthropic.com/v1"),
            ("groq", "https://api.groq.com/openai/v1"),
            ("minimax", "https://api.minimax.io/v1"),
            ("openrouter", "https://openrouter.ai/api/v1"),
            ("deepseek", "https://api.deepseek.com/v1"),
            ("together", "https://api.together.xyz/v1"),
            ("mistral", "https://api.mistral.ai/v1"),
            ("google", "https://generativelanguage.googleapis.com/v1beta"),
            ("cohere", "https://api.cohere.com/v1"),
            ("xai", "https://api.x.ai/v1"),
            ("anyscale", "https://api.endpoints.anyscale.com/v1"),
        ];
        for (name, base) in expected {
            let config = ProviderConfig::resolve(name, "m", "", "key", 10).unwrap();
            assert_eq!(config.base_url, base);
            assert!(!config.is_ollama_host());
        }
    }

    #[test]
    fn openai_compat_requires_and_uses_the_override() {
        assert!(ProviderConfig::resolve("openai_compat", "m", "", "", 10).is_err());
        let config =
            ProviderConfig::resolve("openai_compat", "m", "http://127.0.0.1:8080/v1/", "", 10)
                .unwrap();
        assert_eq!(config.base_url, "http://127.0.0.1:8080/v1");
    }

    #[test]
    fn ollama_resolves_from_env_default_and_override() {
        let _guard = ENV_LOCK.lock().unwrap();
        std::env::remove_var("OLLAMA_HOST");
        let config = ProviderConfig::resolve("ollama", "llama3", "", "", 10).unwrap();
        assert_eq!(config.base_url, "http://localhost:11434");
        assert!(config.is_ollama_host());
        std::env::set_var("OLLAMA_HOST", "http://192.168.1.5:11434");
        let config = ProviderConfig::resolve("ollama", "llama3", "", "", 10).unwrap();
        assert_eq!(config.base_url, "http://192.168.1.5:11434");
        assert!(config.is_ollama_host());
        let config =
            ProviderConfig::resolve("ollama", "llama3", "http://127.0.0.1:9999", "", 10).unwrap();
        assert_eq!(config.base_url, "http://127.0.0.1:9999");
        assert!(!config.is_ollama_host());
        std::env::remove_var("OLLAMA_HOST");
    }

    #[test]
    fn unknown_provider_and_missing_model_error() {
        let _guard = ENV_LOCK.lock().unwrap();
        std::env::remove_var("OLLAMA_HOST");
        let err = ProviderConfig::resolve("not_a_provider", "m", "", "", 10).unwrap_err();
        assert!(err.to_string().contains("not_a_provider"));
        assert!(ProviderConfig::resolve("openai", "", "", "", 10).is_err());
    }
}
