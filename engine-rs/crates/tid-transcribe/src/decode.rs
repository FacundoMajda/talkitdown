use ort::inputs;
use ort::value::Tensor;
use thiserror::Error;

use crate::parakeet::{ModelError, ParakeetModel};

const BLANK_ID: i32 = 8192;
const TOKEN_COUNT: usize = 8193;
const DURATIONS: [i64; 5] = [0, 1, 2, 3, 4];
const MAX_TOKENS_PER_FRAME: usize = 5;
const FRAME_MS: u64 = 80;
const HIDDEN: usize = 1024;

#[derive(Debug, Clone, PartialEq)]
pub struct Transcript {
    pub text: String,
    pub tokens: Vec<(u32, u64)>,
    pub detected_language: Option<String>,
}

#[derive(Debug, Error)]
pub enum DecodeError {
    #[error("model failure: {0}")]
    Model(#[from] ModelError),
    #[error("ort failure: {0}")]
    Ort(#[from] ort::Error),
}

fn argmax(values: &[f32]) -> usize {
    let mut best = 0usize;
    for (i, v) in values.iter().enumerate() {
        if *v > values[best] {
            best = i;
        }
    }
    best
}

fn is_special(token: &str) -> bool {
    token.starts_with('<') && token.ends_with('>')
}

fn language_tag(token: &str) -> Option<String> {
    let inner = token.strip_prefix("<|")?.strip_suffix("|>")?;
    if inner.len() < 2 || inner.len() > 3 || !inner.chars().all(|c| c.is_ascii_lowercase()) {
        return None;
    }
    match inner {
        "pnc" | "itn" => None,
        _ => Some(inner.to_owned()),
    }
}

fn detokenize(vocab: &[String], tokens: &[(u32, u64)]) -> String {
    let mut text = String::new();
    for (id, _) in tokens {
        let Some(token) = vocab.get(*id as usize) else {
            continue;
        };
        if is_special(token) {
            continue;
        }
        text.push_str(token);
    }
    text.replace('\u{2581}', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

impl ParakeetModel {
    pub fn supported_language(&self, code: &str) -> bool {
        self.vocab.iter().any(|token| token == &format!("<|{code}|>"))
    }

    pub fn transcribe(
        &mut self,
        samples: &[f32],
        language_hint: Option<&str>,
    ) -> Result<Transcript, DecodeError> {
        if let Some(code) = language_hint {
            if !self.supported_language(code) {
                return Err(DecodeError::Model(ModelError::UnsupportedLanguage {
                    code: code.to_owned(),
                }));
            }
        }
        self.decode(samples)
    }

    fn decode(&mut self, samples: &[f32]) -> Result<Transcript, DecodeError> {
        if samples.is_empty() {
            return Ok(Transcript {
                text: String::new(),
                tokens: Vec::new(),
                detected_language: None,
            });
        }
        let wave = Tensor::from_array(([1i64, samples.len() as i64], samples.to_vec()))?;
        let wave_lens = Tensor::from_array(([1i64], vec![samples.len() as i64]))?;
        let mel_out = self.mel.run(inputs![
            "waveforms" => wave,
            "waveforms_lens" => wave_lens,
        ])?;
        let (mel_shape, mel_data): (&ort::tensor::Shape, &[f32]) =
            mel_out["features"].try_extract_tensor::<f32>()?;
        let bands = if mel_shape.len() > 1 { mel_shape[1] as usize } else { 128 };
        let (_, mel_lens) = mel_out["features_lens"].try_extract_tensor::<i64>()?;
        let feature_len = mel_lens.first().copied().unwrap_or(0) as usize;
        let features: Vec<f32> = mel_data
            .iter()
            .take(feature_len * bands)
            .copied()
            .collect();
        drop(mel_out);
        let enc_out = self.encoder.run(inputs![
            "audio_signal" => Tensor::from_array(([1i64, bands as i64, feature_len as i64], features))?,
            "length" => Tensor::from_array(([1i64], vec![feature_len as i64]))?,
        ])?;
        let (_, encoded): (&ort::tensor::Shape, &[f32]) =
            enc_out["outputs"].try_extract_tensor::<f32>()?;
        let (_, enc_lens) = enc_out["encoded_lengths"].try_extract_tensor::<i64>()?;
        let encoded_len = enc_lens.first().copied().unwrap_or(0) as usize;
        let encoded_len = encoded_len.min(encoded.len() / HIDDEN);
        let mut encoded_t: Vec<f32> = vec![0f32; encoded_len * HIDDEN];
        for h in 0..HIDDEN {
            for t in 0..encoded_len {
                encoded_t[t * HIDDEN + h] = encoded[h * encoded_len + t];
            }
        }
        drop(enc_out);

        let mut state1 = vec![0f32; 2 * 640];
        let mut state2 = vec![0f32; 2 * 640];
        let mut last_token = BLANK_ID;
        let mut tokens: Vec<(u32, u64)> = Vec::new();
        let mut detected_language: Option<String> = None;
        let mut frame = 0usize;
        let mut emitted_on_frame = 0usize;

        while frame < encoded_len {
            let column: Vec<f32> = encoded_t[frame * HIDDEN..(frame + 1) * HIDDEN].to_vec();
            let encoder_frame = Tensor::from_array(([1i64, HIDDEN as i64, 1i64], column))?;
            let targets_in = Tensor::from_array(([1i64, 1i64], vec![last_token]))?;
            let target_length = Tensor::from_array(([1i64], vec![1i32]))?;
            let states1 = Tensor::from_array(([2i64, 1i64, 640i64], state1.clone()))?;
            let states2 = Tensor::from_array(([2i64, 1i64, 640i64], state2.clone()))?;
            let joint_out = self.decoder_joint.run(inputs![
                "encoder_outputs" => encoder_frame,
                "targets" => targets_in,
                "target_length" => target_length,
                "input_states_1" => states1,
                "input_states_2" => states2,
            ])?;
            let (_, logits): (&ort::tensor::Shape, &[f32]) =
                joint_out["outputs"].try_extract_tensor::<f32>()?;
            let logits: Vec<f32> = logits.to_vec();
            let new_state1: Vec<f32> = joint_out["output_states_1"].try_extract_tensor::<f32>()?.1.to_vec();
            let new_state2: Vec<f32> = joint_out["output_states_2"].try_extract_tensor::<f32>()?.1.to_vec();
            drop(joint_out);

            if logits.len() < TOKEN_COUNT + DURATIONS.len() {
                return Err(DecodeError::Model(ModelError::InvalidShape {
                    detail: format!("joint logits len {}", logits.len()),
                }));
            }
            let (token_logits, duration_logits) = logits.split_at(TOKEN_COUNT);
            let token = argmax(token_logits) as i32;
            let duration = argmax(duration_logits);

            if token != BLANK_ID {
                state1 = new_state1;
                state2 = new_state2;
                last_token = token;
                tokens.push((token as u32, frame as u64 * FRAME_MS));
                emitted_on_frame += 1;
                if detected_language.is_none() {
                    let token_text = self.vocab.get(token as usize).map(String::as_str).unwrap_or("");
                    detected_language = language_tag(token_text);
                }
            }
            let step = DURATIONS[duration];
            if step > 0 {
                frame += step as usize;
                emitted_on_frame = 0;
            } else if token == BLANK_ID || emitted_on_frame >= MAX_TOKENS_PER_FRAME {
                frame += 1;
                emitted_on_frame = 0;
            }
        }

        Ok(Transcript { text: detokenize(&self.vocab, &tokens), tokens, detected_language })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn real_model() -> Option<crate::parakeet::ModelPaths> {
        let paths = crate::parakeet::ModelPaths::resolve()?;
        paths.validate().ok()?;
        Some(paths)
    }

    #[test]
    #[ignore = "requires model, dylib and a speech wav via TALKITDOWN_TEST_WAV"]
    fn transcribes_real_speech_from_wav() {
        let paths = real_model().expect("model files must exist");
        let wav = std::env::var("TALKITDOWN_TEST_WAV").expect("set TALKITDOWN_TEST_WAV");
        let samples =
            crate::audio::decode_wav_16k(std::path::Path::new(&wav)).expect("wav must decode");
        let mut model = ParakeetModel::load(&paths).expect("model must load");
        let transcript = model.transcribe(&samples, None).expect("decode must not fail");
        println!("TRANSCRIPT: {}", transcript.text);
        assert!(!transcript.text.is_empty(), "speech must produce text");
    }

    #[test]
    #[ignore = "requires the downloaded parakeet-v3 model and onnxruntime dylib"]
    fn silence_decodes_to_empty_transcript_without_crashing() {
        let paths = real_model().expect("model files must exist");
        let mut model = ParakeetModel::load(&paths).expect("model must load");
        let silence = vec![0f32; 16_000];
        let transcript = model.transcribe(&silence, None).expect("decode must not fail");
        assert!(
            transcript.text.is_empty(),
            "silence must not produce text: {:?}",
            transcript.text
        );
        assert!(transcript.tokens.is_empty());
    }
}

