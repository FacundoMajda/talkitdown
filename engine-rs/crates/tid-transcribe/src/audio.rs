use std::path::Path;

use hound::{SampleFormat, WavReader};
use thiserror::Error;

pub const TARGET_RATE: u32 = 16_000;

#[derive(Debug, Error)]
pub enum AudioError {
    #[error("wav failure: {0}")]
    Wav(#[from] hound::Error),
    #[error("unsupported sample format: {0:?}")]
    UnsupportedFormat(SampleFormat),
    #[error("unsupported bits per sample: {0}")]
    UnsupportedBits(u16),
    #[error("invalid wav: {0}")]
    Invalid(&'static str),
}

pub fn decode_wav_16k(path: &Path) -> Result<Vec<f32>, AudioError> {
    let reader = WavReader::open(path)?;
    let spec = reader.spec();
    let channels = spec.channels as usize;
    let sample_rate = spec.sample_rate;
    if channels == 0 {
        return Err(AudioError::Invalid("zero channels"));
    }
    let mono: Vec<f32> = match spec.sample_format {
        SampleFormat::Float => match spec.bits_per_sample {
            32 => reader
                .into_samples::<f32>()
                .collect::<Result<Vec<f32>, _>>()?,
            b => return Err(AudioError::UnsupportedBits(b)),
        },
        SampleFormat::Int => match spec.bits_per_sample {
            16 => reader
                .into_samples::<i16>()
                .map(|s| s.map(|v| v as f32 / 32768.0))
                .collect::<Result<Vec<f32>, _>>()?,
            24 => reader
                .into_samples::<i32>()
                .map(|s| s.map(|v| v as f32 / 8_388_608.0))
                .collect::<Result<Vec<f32>, _>>()?,
            32 => reader
                .into_samples::<i32>()
                .map(|s| s.map(|v| v as f32 / 2_147_483_648.0))
                .collect::<Result<Vec<f32>, _>>()?,
            b => return Err(AudioError::UnsupportedBits(b)),
        },
    };
    let mono = if channels > 1 {
        mono.chunks(channels)
            .map(|frame| frame.iter().sum::<f32>() / channels as f32)
            .collect()
    } else {
        mono
    };
    Ok(resample_to_16k(&mono, sample_rate))
}

pub fn resample_to_16k(samples: &[f32], source_rate: u32) -> Vec<f32> {
    if source_rate == TARGET_RATE || samples.is_empty() {
        return samples.to_vec();
    }
    if source_rate > TARGET_RATE && source_rate % TARGET_RATE == 0 {
        let factor = (source_rate / TARGET_RATE) as usize;
        return samples
            .chunks(factor)
            .map(|block| block.iter().sum::<f32>() / factor as f32)
            .collect();
    }
    let source_rate = f64::from(source_rate);
    let target_rate = f64::from(TARGET_RATE);
    let out_len = ((samples.len() as f64) * target_rate / source_rate).ceil() as usize;
    let step = source_rate / target_rate;
    let mut out = Vec::with_capacity(out_len);
    let mut position = 0.0f64;
    for _ in 0..out_len {
        let index = position.floor() as usize;
        if index + 1 >= samples.len() {
            out.push(samples[samples.len() - 1]);
        } else {
            let frac = (position - index as f64) as f32;
            out.push(samples[index] * (1.0 - frac) + samples[index + 1] * frac);
        }
        position += step;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use hound::{WavSpec, WavWriter};

    fn sine(rate: u32, len: usize, freq: f32, amp: f32) -> Vec<f32> {
        (0..len)
            .map(|i| {
                let t = i as f32 / rate as f32;
                (2.0 * std::f32::consts::PI * freq * t).sin() * amp
            })
            .collect()
    }

    #[test]
    fn integer_ratio_downsample_averages_blocks() {
        let samples = vec![1.0, -1.0, 1.0, -1.0, 1.0, -1.0];
        let out = resample_to_16k(&samples, 48_000);
        assert_eq!(out.len(), 2);
        assert!((out[0] - (1.0 - 1.0 + 1.0) / 3.0).abs() < 1e-6);
    }

    #[test]
    fn sixteen_k_is_passthrough() {
        let samples = sine(16_000, 1_000, 440.0, 0.5);
        let out = resample_to_16k(&samples, 16_000);
        assert_eq!(out.len(), samples.len());
        assert_eq!(out[500], samples[500]);
    }

    #[test]
    fn arbitrary_ratio_preserves_duration_and_energy() {
        let rate = 44_100u32;
        let samples = sine(rate, rate as usize, 440.0, 0.5);
        let out = resample_to_16k(&samples, rate);
        let expected = ((samples.len() as f64) * 16_000.0 / 44_100.0).ceil() as usize;
        assert_eq!(out.len(), expected);
        let peak_in = samples.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        let peak_out = out.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        assert!((peak_in - peak_out).abs() < 0.05, "peak {peak_in} vs {peak_out}");
    }

    #[test]
    fn stereo_downmix_averages_channels() {
        let path = std::env::temp_dir().join("tid-stereo-test.wav");
        let spec = WavSpec { channels: 2, sample_rate: 16_000, bits_per_sample: 16, sample_format: SampleFormat::Int };
        let mut writer = WavWriter::create(&path, spec).unwrap();
        for i in 0..100 {
            writer.write_sample(16_000i16).unwrap();
            writer.write_sample(-16_000i16).unwrap();
            let _ = i;
        }
        drop(writer);
        let decoded = decode_wav_16k(&path).unwrap();
        std::fs::remove_file(&path).ok();
        assert_eq!(decoded.len(), 100);
        for s in decoded {
            assert!((s - 0.0).abs() < 1e-6, "L+R average must be silence");
        }
    }

    #[test]
    fn wav_16k_mono_roundtrip() {
        let path = std::env::temp_dir().join("tid-roundtrip-test.wav");
        let original = sine(16_000, 2_000, 220.0, 0.25);
        let spec = WavSpec { channels: 1, sample_rate: 16_000, bits_per_sample: 16, sample_format: SampleFormat::Int };
        let mut writer = WavWriter::create(&path, spec).unwrap();
        for s in &original {
            writer.write_sample((*s * 32767.0) as i16).unwrap();
        }
        drop(writer);
        let decoded = decode_wav_16k(&path).unwrap();
        std::fs::remove_file(&path).ok();
        assert_eq!(decoded.len(), original.len());
        let max_err = original
            .iter()
            .zip(&decoded)
            .map(|(a, b)| (a - b).abs())
            .fold(0.0f32, f32::max);
        assert!(max_err < 0.001, "quantization error {max_err}");
    }
}

