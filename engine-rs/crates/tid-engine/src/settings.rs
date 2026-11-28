use std::collections::BTreeMap;
use std::path::PathBuf;

use serde_json::Value;

#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("cannot resolve app data dir")]
    NoAppDataDir,
    #[error("io failure: {0}")]
    Io(#[from] std::io::Error),
    #[error("json failure: {0}")]
    Json(#[from] serde_json::Error),
}

pub fn app_data_dir() -> Result<PathBuf, SettingsError> {
    if let Some(dir) = std::env::var_os("TALKITDOWN_APP_DATA") {
        return Ok(PathBuf::from(dir));
    }
    if cfg!(windows) {
        return std::env::var_os("APPDATA")
            .map(|dir| PathBuf::from(dir).join("talkitdown"))
            .ok_or(SettingsError::NoAppDataDir);
    }
    std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share")))
        .map(|dir| dir.join("talkitdown"))
        .ok_or(SettingsError::NoAppDataDir)
}

pub fn settings_path() -> Result<PathBuf, SettingsError> {
    Ok(app_data_dir()?.join("settings.json"))
}

pub fn load() -> Result<BTreeMap<String, Value>, SettingsError> {
    let path = settings_path()?;
    if !path.is_file() {
        return Ok(BTreeMap::new());
    }
    let raw = std::fs::read_to_string(&path)?;
    let value: Value = serde_json::from_str(&raw)?;
    let map = value
        .as_object()
        .map(|object| object.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
        .unwrap_or_default();
    Ok(map)
}

pub fn save(settings: &BTreeMap<String, Value>) -> Result<(), SettingsError> {
    let path = settings_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let value = Value::Object(settings.iter().map(|(k, v)| (k.clone(), v.clone())).collect());
    std::fs::write(&path, serde_json::to_string_pretty(&value)?)?;
    Ok(())
}

pub fn string_setting(settings: &BTreeMap<String, Value>, key: &str, default: &str) -> String {
    settings
        .get(key)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .unwrap_or_else(|| default.to_owned())
}

pub fn number_setting(settings: &BTreeMap<String, Value>, key: &str, default: f64) -> f64 {
    settings
        .get(key)
        .and_then(Value::as_f64)
        .unwrap_or(default)
}

pub(crate) fn test_env_lock() -> &'static std::sync::Mutex<()> {
    static LOCK: std::sync::OnceLock<std::sync::Mutex<()>> = std::sync::OnceLock::new();
    LOCK.get_or_init(|| std::sync::Mutex::new(()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_returns_empty_map_for_missing_file_and_roundtrips_save() {
        let _guard = test_env_lock().lock().unwrap();
        let dir = std::env::temp_dir().join(format!("tid-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::env::set_var("TALKITDOWN_APP_DATA", &dir);
        let loaded = load().unwrap();
        assert!(loaded.is_empty());

        let mut settings = BTreeMap::new();
        settings.insert("vad_energy_threshold".to_owned(), serde_json::json!(0.002));
        settings.insert("transcription_language".to_owned(), serde_json::json!("es"));
        save(&settings).unwrap();
        let reloaded = load().unwrap();
        assert_eq!(number_setting(&reloaded, "vad_energy_threshold", 0.0015), 0.002);
        assert_eq!(string_setting(&reloaded, "transcription_language", "auto"), "es");
        std::env::remove_var("TALKITDOWN_APP_DATA");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
