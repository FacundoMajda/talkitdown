use std::fs::{self, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;

use serde::Deserialize;
use thiserror::Error;

pub const MODEL_REPO: &str = "istupakov/parakeet-tdt-0.6b-v3-onnx";

pub const REQUIRED_ARTIFACTS: [&str; 5] = [
    "config.json",
    "encoder-model.int8.onnx",
    "decoder_joint-model.int8.onnx",
    "nemo128.onnx",
    "vocab.txt",
];

#[derive(Debug, Error)]
pub enum ManagerError {
    #[error("download cancelled")]
    Cancelled,
    #[error("http failure: {0}")]
    Http(String),
    #[error("io failure: {0}")]
    Io(#[from] std::io::Error),
    #[error("artifact size mismatch for {name}: expected {expected}, got {actual}")]
    SizeMismatch {
        name: String,
        expected: u64,
        actual: u64,
    },
    #[error("manifest entry missing size for {0}")]
    UnknownSize(String),
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct RemoteArtifact {
    pub path: String,
    pub size: u64,
}

pub trait ArtifactFetcher: Send + Sync {
    fn manifest(&self, repo: &str) -> Result<Vec<RemoteArtifact>, ManagerError>;
    fn fetch(&self, repo: &str, path: &str, range_start: u64) -> Result<Box<dyn Read>, ManagerError>;
}

pub struct UreqFetcher;

impl ArtifactFetcher for UreqFetcher {
    fn manifest(&self, repo: &str) -> Result<Vec<RemoteArtifact>, ManagerError> {
        let agent = ureq::agent();
        let response = agent
            .get(&format!("https://huggingface.co/api/models/{repo}/tree/main?recursive=true"))
            .call()
            .map_err(|e| ManagerError::Http(e.to_string()))?;
        let parsed: Vec<RemoteArtifact> = response
            .into_json()
            .map_err(|e| ManagerError::Http(e.to_string()))?;
        Ok(parsed
            .into_iter()
            .filter(|entry| entry.size > 0)
            .collect())
    }

    fn fetch(&self, repo: &str, path: &str, range_start: u64) -> Result<Box<dyn Read>, ManagerError> {
        let url = format!("https://huggingface.co/{repo}/resolve/main/{path}");
        let response = if range_start > 0 {
            match ureq::get(&url).set("Range", &format!("bytes={range_start}-")).call() {
                Ok(response) => response,
                Err(ureq::Error::Status(416, _)) => {
                    return Err(ManagerError::SizeMismatch {
                        name: path.to_owned(),
                        expected: range_start,
                        actual: range_start,
                    })
                }
                Err(e) => return Err(ManagerError::Http(e.to_string())),
            }
        } else {
            ureq::get(&url)
                .call()
                .map_err(|e| ManagerError::Http(e.to_string()))?
        };
        Ok(Box::new(response.into_reader()))
    }
}

pub struct DownloadProgress {
    pub artifact: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
}

pub struct ModelManager {
    dir: PathBuf,
    fetcher: Box<dyn ArtifactFetcher + Send>,
    cancelled: Arc<AtomicBool>,
    downloaded_bytes: Arc<AtomicU64>,
}

impl ModelManager {
    pub fn new(dir: PathBuf) -> ModelManager {
        ModelManager::with_fetcher(dir, Box::new(UreqFetcher))
    }

    pub fn with_fetcher(dir: PathBuf, fetcher: Box<dyn ArtifactFetcher + Send>) -> ModelManager {
        ModelManager {
            dir,
            fetcher,
            cancelled: Arc::new(AtomicBool::new(false)),
            downloaded_bytes: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
    }

    pub fn progress_bytes(&self) -> u64 {
        self.downloaded_bytes.load(Ordering::SeqCst)
    }

    pub fn is_complete(&self) -> bool {
        REQUIRED_ARTIFACTS
            .iter()
            .all(|name| self.dir.join(name).is_file())
    }

    pub fn missing_artifacts(&self) -> Vec<String> {
        REQUIRED_ARTIFACTS
            .iter()
            .filter(|name| !self.dir.join(name).is_file())
            .map(|name| name.to_string())
            .collect()
    }

    pub fn ensure_downloaded(
        &self,
        mut on_progress: impl FnMut(DownloadProgress),
    ) -> Result<(), ManagerError> {
        fs::create_dir_all(&self.dir)?;
        let repo = MODEL_REPO;
        let manifest = self.fetcher.manifest(repo)?;
        for name in REQUIRED_ARTIFACTS {
            if self.cancelled.load(Ordering::SeqCst) {
                return Err(ManagerError::Cancelled);
            }
            let expected = manifest
                .iter()
                .find(|entry| entry.path == name)
                .map(|entry| entry.size)
                .ok_or_else(|| ManagerError::UnknownSize(name.to_owned()))?;
            let target = self.dir.join(name);
            let existing = validate_existing(&target, expected);
            match existing {
                Ok(true) => continue,
                Ok(false) | Err(_) => {
                    let _ = fs::remove_file(&target);
                }
            }
            self.download_artifact(repo, name, expected, &mut on_progress)?;
        }
        Ok(())
    }

    fn download_artifact(
        &self,
        repo: &str,
        name: &str,
        expected: u64,
        on_progress: &mut impl FnMut(DownloadProgress),
    ) -> Result<(), ManagerError> {
        let partial = self.dir.join(format!("{name}.part"));
        let mut resume_from = match fs::metadata(&partial) {
            Ok(meta) if meta.len() <= expected => meta.len(),
            _ => 0,
        };
        if resume_from == expected {
            fs::rename(&partial, self.dir.join(name))?;
            return Ok(0).map(|_| ()).map_err(|e: ManagerError| e);
        }
        let mut reader = self.fetcher.fetch(repo, name, resume_from)?;
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&partial)?;
        file.seek(SeekFrom::End(0))?;
        let mut chunk = [0u8; 64 * 1024];
        let mut last_emit = std::time::Instant::now();
        let mut last_percent: u64 = u64::MAX;
        loop {
            if self.cancelled.load(Ordering::SeqCst) {
                drop(file);
                let _ = fs::remove_file(&partial);
                return Err(ManagerError::Cancelled);
            }
            let read = reader.read(&mut chunk)?;
            if read == 0 {
                break;
            }
            file.write_all(&chunk[..read])?;
            resume_from += read as u64;
            self.downloaded_bytes.fetch_add(read as u64, Ordering::SeqCst);
            let capped_progress = resume_from.min(expected.saturating_sub(1));
            let percent = if expected > 0 {
                capped_progress * 100 / expected
            } else {
                0
            };
            let elapsed = last_emit.elapsed() >= std::time::Duration::from_millis(500);
            if percent != last_percent || elapsed {
                last_percent = percent;
                last_emit = std::time::Instant::now();
                on_progress(DownloadProgress {
                    artifact: name.to_owned(),
                    downloaded_bytes: capped_progress,
                    total_bytes: expected,
                });
            }
        }
        if resume_from != expected {
            return Err(ManagerError::SizeMismatch {
                name: name.to_owned(),
                expected,
                actual: resume_from,
            });
        }
        fs::rename(&partial, self.dir.join(name))?;
        on_progress(DownloadProgress {
            artifact: name.to_owned(),
            downloaded_bytes: expected,
            total_bytes: expected,
        });
        Ok(())
    }
}

fn validate_existing(path: &Path, expected: u64) -> Result<bool, std::io::Error> {
    match fs::metadata(path) {
        Ok(meta) => Ok(meta.len() == expected),
        Err(_) => Ok(false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    use std::sync::Mutex;

    struct FakeFetcher {
        manifest: Vec<RemoteArtifact>,
        payloads: Mutex<VecDeque<Vec<u8>>>,
        calls: Mutex<Vec<String>>,
    }

    impl FakeFetcher {
        fn new(payloads: Vec<(&str, Vec<u8>)>) -> FakeFetcher {
            let manifest = payloads
                .iter()
                .map(|(path, data)| RemoteArtifact { path: path.to_string(), size: data.len() as u64 })
                .collect();
            FakeFetcher {
                manifest,
                payloads: Mutex::new(payloads.into_iter().map(|(_, data)| data).collect()),
                calls: Mutex::new(Vec::new()),
            }
        }
    }

    impl ArtifactFetcher for FakeFetcher {
        fn manifest(&self, _repo: &str) -> Result<Vec<RemoteArtifact>, ManagerError> {
            Ok(self.manifest.clone())
        }

        fn fetch(&self, _repo: &str, path: &str, range_start: u64) -> Result<Box<dyn Read>, ManagerError> {
            self.calls.lock().unwrap().push(format!("{path}@{range_start}"));
            let mut payload = self
                .payloads
                .lock()
                .unwrap()
                .pop_front()
                .expect("unexpected fetch call");
            payload.drain(..range_start.min(payload.len() as u64) as usize);
            Ok(Box::new(std::io::Cursor::new(payload)))
        }
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tid-model-mgr-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn downloads_all_required_artifacts_and_reports_progress() {
        let dir = temp_dir("download");
        let fetcher = FakeFetcher::new(vec![
            ("config.json", b"{}".to_vec()),
            ("encoder-model.int8.onnx", b"ENCODER".to_vec()),
            ("decoder_joint-model.int8.onnx", b"DECODER".to_vec()),
            ("nemo128.onnx", b"MEL".to_vec()),
            ("vocab.txt", b"token 0\n".to_vec()),
        ]);
        let manager = ModelManager::with_fetcher(dir.clone(), Box::new(fetcher));
        let mut progress_events = Vec::new();
        manager.ensure_downloaded(|p| progress_events.push(p)).expect("download must succeed");
        assert!(manager.is_complete());
        for name in REQUIRED_ARTIFACTS {
            assert!(dir.join(name).is_file(), "{name} missing");
        }
        assert!(!dir.join("config.json.part").exists());
        assert!(progress_events.iter().all(|p| p.downloaded_bytes <= p.total_bytes));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn corrupt_existing_artifact_is_deleted_and_replaced() {
        let dir = temp_dir("corrupt");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("config.json"), b"truncated").unwrap();
        let fetcher = FakeFetcher::new(vec![
            ("config.json", b"{}".to_vec()),
            ("encoder-model.int8.onnx", b"ENCODER".to_vec()),
            ("decoder_joint-model.int8.onnx", b"DECODER".to_vec()),
            ("nemo128.onnx", b"MEL".to_vec()),
            ("vocab.txt", b"token 0\n".to_vec()),
        ]);
        let manager = ModelManager::with_fetcher(dir.clone(), Box::new(fetcher));
        manager.ensure_downloaded(|_| {}).expect("repair must succeed");
        assert_eq!(fs::read(dir.join("config.json")).unwrap(), b"{}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn partial_download_resumes_with_range_request() {
        let dir = temp_dir("resume");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("nemo128.onnx.part"), b"MEL").unwrap();
        let fetcher = FakeFetcher::new(vec![
            ("config.json", b"{}".to_vec()),
            ("encoder-model.int8.onnx", b"ENCODER".to_vec()),
            ("decoder_joint-model.int8.onnx", b"DECODER".to_vec()),
            ("nemo128.onnx", b"MELPART".to_vec()),
            ("vocab.txt", b"token 0\n".to_vec()),
        ]);
        let manager = ModelManager::with_fetcher(dir.clone(), Box::new(fetcher));
        manager.ensure_downloaded(|_| {}).expect("resume must succeed");
        assert_eq!(fs::read(dir.join("nemo128.onnx")).unwrap(), b"MELPART");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cancel_stops_midway_and_cleans_the_partial_file() {
        struct SlowFetcher;

        struct SlowReader {
            data: Vec<u8>,
            position: usize,
        }

        impl Read for SlowReader {
            fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
                std::thread::sleep(std::time::Duration::from_millis(5));
                let end = (self.position + 4096).min(self.data.len());
                let count = end - self.position;
                buf[..count].copy_from_slice(&self.data[self.position..end]);
                self.position = end;
                Ok(count)
            }
        }

        impl ArtifactFetcher for SlowFetcher {
            fn manifest(&self, _repo: &str) -> Result<Vec<RemoteArtifact>, ManagerError> {
                Ok(vec![
                    RemoteArtifact { path: "config.json".to_owned(), size: 2 },
                    RemoteArtifact { path: "encoder-model.int8.onnx".to_owned(), size: 10_000_000 },
                    RemoteArtifact { path: "decoder_joint-model.int8.onnx".to_owned(), size: 7 },
                    RemoteArtifact { path: "nemo128.onnx".to_owned(), size: 3 },
                    RemoteArtifact { path: "vocab.txt".to_owned(), size: 8 },
                ])
            }

            fn fetch(&self, _repo: &str, path: &str, range_start: u64) -> Result<Box<dyn Read>, ManagerError> {
                let data: Vec<u8> = match path {
                    "config.json" => b"{}".to_vec(),
                    "encoder-model.int8.onnx" => vec![7u8; 10_000_000],
                    "decoder_joint-model.int8.onnx" => b"DECODER".to_vec(),
                    "nemo128.onnx" => b"MEL".to_vec(),
                    _ => b"token 0\n".to_vec(),
                };
                let mut reader = SlowReader { data, position: range_start as usize };
                Ok(Box::new(reader))
            }
        }

        let dir = temp_dir("cancel");
        let manager = Arc::new(ModelManager::with_fetcher(dir.clone(), Box::new(SlowFetcher)));
        let manager_for_cancel = Arc::clone(&manager);
        std::thread::spawn(move || {
            while manager_for_cancel.progress_bytes() < 100_000 {
                std::thread::sleep(std::time::Duration::from_millis(1));
            }
            manager_for_cancel.cancel();
        });
        let result = manager.ensure_downloaded(|_| {});
        assert!(matches!(result, Err(ManagerError::Cancelled)));
        assert!(!dir.join("encoder-model.int8.onnx.part").exists());
        assert!(!manager.is_complete());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    #[ignore = "requires network access to huggingface.co"]
    fn real_huggingface_manifest_lists_every_required_artifact() {
        let fetcher = UreqFetcher;
        let manifest = fetcher.manifest(MODEL_REPO).expect("manifest must fetch");
        for name in REQUIRED_ARTIFACTS {
            assert!(
                manifest.iter().any(|entry| entry.path == name && entry.size > 0),
                "manifest missing {name}"
            );
        }
        let encoder = manifest.iter().find(|e| e.path == "encoder-model.int8.onnx").unwrap();
        assert!(encoder.size > 50_000_000, "int8 encoder should be tens of MB, got {}", encoder.size);
    }

    #[test]
    fn size_mismatch_after_download_is_reported() {
        let dir = temp_dir("mismatch");
        let manifest_artifact = RemoteArtifact { path: "vocab.txt".to_owned(), size: 100 };
        let mut manifest = vec![
            RemoteArtifact { path: "config.json".to_owned(), size: 2 },
            RemoteArtifact { path: "encoder-model.int8.onnx".to_owned(), size: 7 },
            RemoteArtifact { path: "decoder_joint-model.int8.onnx".to_owned(), size: 7 },
            RemoteArtifact { path: "nemo128.onnx".to_owned(), size: 3 },
            manifest_artifact,
        ];
        struct ShortFetcher {
            manifest: Vec<RemoteArtifact>,
        }
        impl ArtifactFetcher for ShortFetcher {
            fn manifest(&self, _repo: &str) -> Result<Vec<RemoteArtifact>, ManagerError> {
                Ok(self.manifest.clone())
            }
            fn fetch(&self, _repo: &str, path: &str, _range: u64) -> Result<Box<dyn Read>, ManagerError> {
                let data = match path {
                    "config.json" => b"{}".to_vec(),
                    "encoder-model.int8.onnx" | "decoder_joint-model.int8.onnx" => b"filled!".to_vec(),
                    "nemo128.onnx" => b"MEL".to_vec(),
                    _ => b"short".to_vec(),
                };
                Ok(Box::new(std::io::Cursor::new(data)))
            }
        }
        manifest[4].size = 100;
        let manager = ModelManager::with_fetcher(dir.clone(), Box::new(ShortFetcher { manifest }));
        let result = manager.ensure_downloaded(|_| {});
        assert!(matches!(result, Err(ManagerError::SizeMismatch { name, expected: 100, actual: 5 }) if name == "vocab.txt"));
        let _ = fs::remove_dir_all(&dir);
    }
}
