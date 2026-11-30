use std::env;
use std::path::PathBuf;

use ort::session::{builder::GraphOptimizationLevel, Session};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ModelError {
    #[error("model directory not found: {0}")]
    DirNotFound(PathBuf),
    #[error("missing model file: {0}")]
    MissingFile(&'static str),
    #[error("ort failure: {0}")]
    Ort(#[from] ort::Error),
    #[error("io failure: {0}")]
    Io(#[from] std::io::Error),
    #[error("invalid model shape: {detail}")]
    InvalidShape { detail: String },
    #[error("unsupported language: {code}")]
    UnsupportedLanguage { code: String },
}

const ENCODER_FILE: &str = "encoder-model.int8.onnx";
const DECODER_FILE: &str = "decoder_joint-model.int8.onnx";
const MEL_FILE: &str = "nemo128.onnx";
const VOCAB_FILE: &str = "vocab.txt";

#[derive(Debug, Clone)]
pub struct ModelPaths {
    pub dir: PathBuf,
}

impl ModelPaths {
    pub fn resolve() -> Option<ModelPaths> {
        if let Some(dir) = env::var_os("TALKITDOWN_PARAKEET_DIR") {
            return Some(ModelPaths { dir: PathBuf::from(dir) });
        }
        let base = if cfg!(windows) {
            env::var_os("APPDATA").map(|d| PathBuf::from(d).join("talkitdown"))
        } else {
            env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
                .map(|d| d.join("talkitdown"))
        }?;
        let dir = base.join("models").join("parakeet-v3");
        Some(ModelPaths { dir })
    }

    pub fn validate(&self) -> Result<(), ModelError> {
        if !self.dir.is_dir() {
            return Err(ModelError::DirNotFound(self.dir.clone()));
        }
        for file in [ENCODER_FILE, DECODER_FILE, MEL_FILE, VOCAB_FILE] {
            if !self.dir.join(file).is_file() {
                return Err(ModelError::MissingFile(file));
            }
        }
        Ok(())
    }
}

pub struct ParakeetModel {
    pub mel: Session,
    pub encoder: Session,
    pub decoder_joint: Session,
    pub vocab: Vec<String>,
}

pub struct TensorIo {
    pub name: String,
    pub kind: String,
}

impl ParakeetModel {
    pub fn load(paths: &ModelPaths) -> Result<ParakeetModel, ModelError> {
        paths.validate()?;
        if std::env::var("ORT_INITIALIZED").is_err() {
            let dll_dir = std::env::current_exe()
                .ok()
                .and_then(|exe| exe.parent().map(|p| p.to_path_buf()))
                .unwrap_or_default();
            let dll_path = dll_dir.join("onnxruntime.dll");
            if dll_path.exists() {
                ort::environment::init_from(dll_path.to_string_lossy().to_string())
                    .commit()
                    .map_err(|e| ModelError::Ort(e))?;
            }
            std::env::set_var("ORT_INITIALIZED", "1");
        }
        let raw = std::fs::read_to_string(paths.dir.join(VOCAB_FILE))?;
        let mut vocab: Vec<Option<String>> = Vec::new();
        for line in raw.lines() {
            let Some((token, id)) = line.rsplit_once(' ') else {
                continue;
            };
            let Ok(index) = id.trim().parse::<usize>() else {
                continue;
            };
            if vocab.len() <= index {
                vocab.resize(index + 1, None);
            }
            vocab[index] = Some(token.to_owned());
        }
        let vocab: Vec<String> = vocab
            .into_iter()
            .map(|token| token.unwrap_or_default())
            .collect();
        let session = |file: &str| -> Result<Session, ModelError> {
            Ok(Session::builder()?
                .with_optimization_level(GraphOptimizationLevel::Level3)?
                .with_parallel_execution(true)?
                .with_intra_threads(2)?
                .commit_from_file(paths.dir.join(file))?)
        };
        Ok(ParakeetModel {
            mel: session(MEL_FILE)?,
            encoder: session(ENCODER_FILE)?,
            decoder_joint: session(DECODER_FILE)?,
            vocab,
        })
    }

    pub fn vocab_size(&self) -> usize {
        self.vocab.len()
    }

    fn io_of(session: &Session) -> Vec<TensorIo> {
        session
            .inputs
            .iter()
            .map(|i| TensorIo {
                name: i.name.to_owned(),
                kind: format!("{:?}", i.input_type),
            })
            .collect()
    }

    pub fn mel_io(&self) -> (Vec<TensorIo>, Vec<TensorIo>) {
        (Self::io_of(&self.mel), Self::outputs_of(&self.mel))
    }

    pub fn encoder_io(&self) -> (Vec<TensorIo>, Vec<TensorIo>) {
        (Self::io_of(&self.encoder), Self::outputs_of(&self.encoder))
    }

    pub fn decoder_io(&self) -> (Vec<TensorIo>, Vec<TensorIo>) {
        (Self::io_of(&self.decoder_joint), Self::outputs_of(&self.decoder_joint))
    }

    fn outputs_of(session: &Session) -> Vec<TensorIo> {
        session
            .outputs
            .iter()
            .map(|o| TensorIo {
                name: o.name.to_owned(),
                kind: format!("{:?}", o.output_type),
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn real_model() -> Option<ModelPaths> {
        let paths = ModelPaths::resolve()?;
        paths.validate().ok()?;
        Some(paths)
    }

    #[test]
    #[ignore = "requires the downloaded parakeet-v3 model and onnxruntime dylib"]
    fn loads_real_model_and_exposes_io_contract() {
        let paths = real_model().expect("model files must exist for the ignored smoke test");
        let model = ParakeetModel::load(&paths).expect("model must load");
        assert!(model.vocab_size() > 1000, "vocab must be a real BPE table");
        for (label, io) in [
            ("mel", model.mel_io()),
            ("encoder", model.encoder_io()),
            ("decoder_joint", model.decoder_io()),
        ] {
            println!("{label} inputs:");
            for i in io.0 {
                println!("  {} {}", i.name, i.kind);
            }
            println!("{label} outputs:");
            for o in io.1 {
                println!("  {} {}", o.name, o.kind);
            }
        }
        assert!(!model.mel_io().0.is_empty());
        assert!(!model.encoder_io().0.is_empty());
        assert!(!model.decoder_io().0.is_empty());
    }
}
