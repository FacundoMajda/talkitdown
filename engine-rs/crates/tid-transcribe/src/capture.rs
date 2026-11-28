use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use thiserror::Error;

use crate::audio::{resample_to_16k, TARGET_RATE};

const CHUNK_FRAMES: usize = 512;
const POLL_INTERVAL: Duration = Duration::from_millis(10);
const BUFFER_DURATION_HNS: i64 = 1_000_000;

#[derive(Debug, Error)]
pub enum CaptureError {
    #[error("capture device not found")]
    DeviceNotFound,
    #[error("com failure: {0}")]
    Com(String),
    #[error("audio format failure: {0}")]
    Format(String),
    #[error("capture thread failure: {0}")]
    Thread(String),
    #[error("capture unavailable on this platform")]
    UnavailableOnPlatform,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CaptureSource {
    Output { index: usize },
    Input { index: usize },
}

#[derive(Debug, Clone)]
pub struct DeviceInfo {
    pub index: usize,
    pub name: String,
    pub channels: u16,
    pub sample_rate: u32,
}

pub struct CaptureSession {
    started: Instant,
    delivered: Arc<AtomicU64>,
    stop: Arc<AtomicBool>,
    reader: Option<JoinHandle<()>>,
}

impl CaptureSession {
    pub fn elapsed_seconds(&self) -> f64 {
        self.delivered.load(Ordering::SeqCst) as f64 / f64::from(TARGET_RATE)
    }

    pub fn wall_elapsed_seconds(&self) -> f64 {
        self.started.elapsed().as_secs_f64()
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
    }
}

impl Drop for CaptureSession {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn to_mono_16k(interleaved: &[f32], channels: u16, source_rate: u32) -> Vec<f32> {
    let mono = if channels <= 1 {
        interleaved.to_vec()
    } else {
        interleaved
            .chunks_exact(channels as usize)
            .map(|frame| frame.iter().sum::<f32>() / channels as f32)
            .collect()
    };
    resample_to_16k(&mono, source_rate)
}

#[cfg(target_os = "windows")]
pub fn list_output_devices() -> Result<Vec<DeviceInfo>, CaptureError> {
    windows_impl::list_devices(windows_impl::eRender)
}

#[cfg(target_os = "windows")]
pub fn list_input_devices() -> Result<Vec<DeviceInfo>, CaptureError> {
    windows_impl::list_devices(windows_impl::eCapture)
}

#[cfg(target_os = "windows")]
pub fn open(
    source: CaptureSource,
    sink: impl FnMut(Vec<f32>) + Send + 'static,
) -> Result<CaptureSession, CaptureError> {
    let started = Instant::now();
    let stop = Arc::new(AtomicBool::new(false));
    let delivered = Arc::new(AtomicU64::new(0));
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<(), CaptureError>>();
    let reader_stop = Arc::clone(&stop);
    let reader_delivered = Arc::clone(&delivered);
    let reader = std::thread::Builder::new()
        .name("tid-capture".to_owned())
        .spawn(move || {
            let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let result = windows_impl::capture_loop(
                    source,
                    sink,
                    &reader_stop,
                    &reader_delivered,
                    &ready_tx,
                );
                if let Err(error) = result {
                    let _ = ready_tx.send(Err(error));
                }
            }));
            if outcome.is_err() {
                let _ = ready_tx.send(Err(CaptureError::Thread(
                    "capture thread panicked".to_owned(),
                )));
            }
        })
        .map_err(|error| CaptureError::Thread(error.to_string()))?;
    match ready_rx.recv() {
        Ok(Ok(())) => Ok(CaptureSession {
            started,
            delivered,
            stop,
            reader: Some(reader),
        }),
        Ok(Err(error)) => {
            stop.store(true, Ordering::SeqCst);
            let _ = reader.join();
            Err(error)
        }
        Err(_) => {
            let _ = reader.join();
            Err(CaptureError::Thread(
                "capture thread exited without signaling".to_owned(),
            ))
        }
    }
}

#[cfg(target_os = "linux")]
pub fn list_output_devices() -> Result<Vec<DeviceInfo>, CaptureError> {
    linux_impl::list_sinks()
}

#[cfg(target_os = "linux")]
pub fn list_input_devices() -> Result<Vec<DeviceInfo>, CaptureError> {
    linux_impl::list_sources()
}

#[cfg(target_os = "linux")]
pub fn open(
    source: CaptureSource,
    sink: impl FnMut(Vec<f32>) + Send + 'static,
) -> Result<CaptureSession, CaptureError> {
    linux_impl::open(source, sink)
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn list_output_devices() -> Result<Vec<DeviceInfo>, CaptureError> {
    Err(CaptureError::UnavailableOnPlatform)
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn list_input_devices() -> Result<Vec<DeviceInfo>, CaptureError> {
    Err(CaptureError::UnavailableOnPlatform)
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn open(
    source: CaptureSource,
    sink: impl FnMut(Vec<f32>) + Send + 'static,
) -> Result<CaptureSession, CaptureError> {
    let _ = (source, sink);
    Err(CaptureError::UnavailableOnPlatform)
}

#[cfg(target_os = "windows")]
mod windows_impl {
    use super::{to_mono_16k, CaptureError, CaptureSource, DeviceInfo, BUFFER_DURATION_HNS, CHUNK_FRAMES, POLL_INTERVAL};
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::mpsc;
    use std::thread;

    use windows::core::Error as WindowsError;
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Media::Audio::{
        AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
        DEVICE_STATE_ACTIVE, EDataFlow, IAudioCaptureClient, IAudioClient, IMMDevice,
        IMMDeviceEnumerator, MMDeviceEnumerator, WAVEFORMATEX, WAVEFORMATEXTENSIBLE, WAVE_FORMAT_PCM,
    };
    pub(super) use windows::Win32::Media::Audio::{eCapture, eRender};
    use windows::Win32::Media::KernelStreaming::{KSDATAFORMAT_SUBTYPE_PCM, WAVE_FORMAT_EXTENSIBLE};
    use windows::Win32::Media::Multimedia::{KSDATAFORMAT_SUBTYPE_IEEE_FLOAT, WAVE_FORMAT_IEEE_FLOAT};
    use windows::Win32::System::Com::StructuredStorage::PropVariantToString;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED, STGM_READ,
    };
    use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;

    fn com_error(error: WindowsError) -> CaptureError {
        CaptureError::Com(error.to_string())
    }

    struct ComScope;

    impl ComScope {
        fn new() -> Result<Self, CaptureError> {
            unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }
                .ok()
                .map_err(|error| CaptureError::Com(error.to_string()))?;
            Ok(ComScope)
        }
    }

    impl Drop for ComScope {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }

    struct MixFormatGuard(*mut WAVEFORMATEX);

    impl Drop for MixFormatGuard {
        fn drop(&mut self) {
            unsafe { CoTaskMemFree(Some(self.0.cast())) };
        }
    }

    #[derive(Clone, Copy)]
    enum SampleKind {
        Float32,
        Int16,
    }

    struct MixInfo {
        channels: u16,
        sample_rate: u32,
        block_align: u16,
        kind: SampleKind,
    }

    pub(super) fn list_devices(flow: EDataFlow) -> Result<Vec<DeviceInfo>, CaptureError> {
        let _com = ComScope::new()?;
        let enumerator: IMMDeviceEnumerator =
            unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }.map_err(com_error)?;
        let collection =
            unsafe { enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) }.map_err(com_error)?;
        let count = unsafe { collection.GetCount() }.map_err(com_error)?;
        let mut devices = Vec::new();
        for ordinal in 0..count {
            let Ok(device) = (unsafe { collection.Item(ordinal) }) else {
                continue;
            };
            let Ok((format, info)) = mix_format_of(&device) else {
                continue;
            };
            drop(format);
            let Ok(name) = device_name(&device) else {
                continue;
            };
            devices.push(DeviceInfo {
                index: ordinal as usize,
                name,
                channels: info.channels,
                sample_rate: info.sample_rate,
            });
        }
        Ok(devices)
    }

    pub(super) fn capture_loop(
        source: CaptureSource,
        mut sink: impl FnMut(Vec<f32>),
        stop: &AtomicBool,
        delivered: &AtomicU64,
        ready: &mpsc::Sender<Result<(), CaptureError>>,
    ) -> Result<(), CaptureError> {
        let _com = ComScope::new()?;
        let enumerator: IMMDeviceEnumerator =
            unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }.map_err(com_error)?;
        let (flow, index) = match source {
            CaptureSource::Output { index } => (eRender, index),
            CaptureSource::Input { index } => (eCapture, index),
        };
        let collection =
            unsafe { enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) }.map_err(com_error)?;
        let device =
            unsafe { collection.Item(index as u32) }.map_err(|_| CaptureError::DeviceNotFound)?;
        let client: IAudioClient = unsafe { device.Activate(CLSCTX_ALL, None) }.map_err(com_error)?;
        let format = unsafe { client.GetMixFormat() }.map_err(com_error)?;
        let format_guard = MixFormatGuard(format);
        let info = parse_mix_format(unsafe { &*format })?;
        let stream_flags = match source {
            CaptureSource::Output { .. } => AUDCLNT_STREAMFLAGS_LOOPBACK,
            CaptureSource::Input { .. } => 0,
        };
        unsafe {
            client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                stream_flags,
                BUFFER_DURATION_HNS,
                0,
                format,
                None,
            )
        }
        .map_err(com_error)?;
        let capture_client: IAudioCaptureClient = unsafe { client.GetService() }.map_err(com_error)?;
        unsafe { client.Start() }.map_err(com_error)?;
        let _ = ready.send(Ok(()));
        let buffer_frames = unsafe { client.GetBufferSize() }.map_err(com_error)?;
        let mut carry: Vec<f32> = Vec::new();
        while !stop.load(Ordering::SeqCst) {
            let padding = unsafe { client.GetCurrentPadding() }.map_err(com_error)?;
            if buffer_frames.saturating_sub(padding) == 0 {
                thread::sleep(POLL_INTERVAL);
                continue;
            }
            let mut data: *mut u8 = core::ptr::null_mut();
            let mut frames: u32 = 0;
            let mut flags: u32 = 0;
            unsafe { capture_client.GetBuffer(&mut data, &mut frames, &mut flags, None, None) }
                .map_err(com_error)?;
            if frames > 0 {
                let silent = flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0;
                let interleaved: Vec<f32> = if silent {
                    vec![0.0; frames as usize * info.channels as usize]
                } else if data.is_null() {
                    Vec::new()
                } else {
                    interleaved_samples(
                        unsafe {
                            core::slice::from_raw_parts(data, frames as usize * info.block_align as usize)
                        },
                        info.kind,
                    )
                };
                let converted = to_mono_16k(&interleaved, info.channels, info.sample_rate);
                delivered.fetch_add(converted.len() as u64, Ordering::SeqCst);
                carry.extend(converted);
                while carry.len() >= CHUNK_FRAMES {
                    sink(carry.drain(..CHUNK_FRAMES).collect());
                }
            }
            unsafe { capture_client.ReleaseBuffer(frames) }.map_err(com_error)?;
        }
        unsafe { client.Stop() }.map_err(com_error)?;
        drop(format_guard);
        Ok(())
    }

    fn mix_format_of(device: &IMMDevice) -> Result<(MixFormatGuard, MixInfo), CaptureError> {
        let client: IAudioClient = unsafe { device.Activate(CLSCTX_ALL, None) }.map_err(com_error)?;
        let format = unsafe { client.GetMixFormat() }.map_err(com_error)?;
        let guard = MixFormatGuard(format);
        let info = parse_mix_format(unsafe { &*format })?;
        Ok((guard, info))
    }

    fn device_name(device: &IMMDevice) -> Result<String, CaptureError> {
        let store: IPropertyStore =
            unsafe { device.OpenPropertyStore(STGM_READ) }.map_err(com_error)?;
        let property =
            unsafe { store.GetValue(&PKEY_Device_FriendlyName) }.map_err(com_error)?;
        let mut text = [0u16; 512];
        unsafe { PropVariantToString(&property, &mut text) }.map_err(com_error)?;
        let length = text.iter().position(|&unit| unit == 0).unwrap_or(text.len());
        Ok(String::from_utf16_lossy(&text[..length]))
    }

    fn parse_mix_format(format: &WAVEFORMATEX) -> Result<MixInfo, CaptureError> {
        let channels = format.nChannels;
        let sample_rate = format.nSamplesPerSec;
        let block_align = format.nBlockAlign;
        let bits = format.wBitsPerSample;
        let tag = format.wFormatTag as u32;
        let kind = if tag == WAVE_FORMAT_IEEE_FLOAT {
            match bits {
                32 => SampleKind::Float32,
                _ => return Err(CaptureError::Format(format!("unsupported float width: {bits}"))),
            }
        } else if tag == WAVE_FORMAT_PCM {
            match bits {
                16 => SampleKind::Int16,
                _ => return Err(CaptureError::Format(format!("unsupported pcm width: {bits}"))),
            }
        } else if tag == WAVE_FORMAT_EXTENSIBLE {
            let extensible_extra =
                core::mem::size_of::<WAVEFORMATEXTENSIBLE>() - core::mem::size_of::<WAVEFORMATEX>();
            if (format.cbSize as usize) < extensible_extra {
                return Err(CaptureError::Format("truncated extensible format".to_owned()));
            }
            let extensible = unsafe { &*(format as *const WAVEFORMATEX as *const WAVEFORMATEXTENSIBLE) };
            let sub_format = extensible.SubFormat;
            if sub_format == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT {
                match bits {
                    32 => SampleKind::Float32,
                    _ => return Err(CaptureError::Format(format!("unsupported float width: {bits}"))),
                }
            } else if sub_format == KSDATAFORMAT_SUBTYPE_PCM {
                match bits {
                    16 => SampleKind::Int16,
                    _ => return Err(CaptureError::Format(format!("unsupported pcm width: {bits}"))),
                }
            } else {
                return Err(CaptureError::Format("unsupported extensible subformat".to_owned()));
            }
        } else {
            return Err(CaptureError::Format(format!("unsupported format tag: {tag}")));
        };
        let expected_align = channels * (bits / 8);
        if block_align != expected_align {
            return Err(CaptureError::Format(format!(
                "block align mismatch: {block_align} vs {expected_align}"
            )));
        }
        Ok(MixInfo {
            channels,
            sample_rate,
            block_align,
            kind,
        })
    }

    fn interleaved_samples(data: &[u8], kind: SampleKind) -> Vec<f32> {
        match kind {
            SampleKind::Float32 => data
                .chunks_exact(4)
                .map(|chunk| {
                    let mut bytes = [0u8; 4];
                    bytes.copy_from_slice(chunk);
                    f32::from_le_bytes(bytes)
                })
                .collect(),
            SampleKind::Int16 => data
                .chunks_exact(2)
                .map(|chunk| {
                    let mut bytes = [0u8; 2];
                    bytes.copy_from_slice(chunk);
                    i16::from_le_bytes(bytes) as f32 / 32768.0
                })
                .collect(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    #[test]
    fn list_output_devices_reports_named_endpoints() {
        #[cfg(target_os = "windows")]
        {
            let devices = list_output_devices().expect("output device enumeration");
            assert!(!devices.is_empty(), "at least one render endpoint");
            assert!(devices.iter().all(|d| !d.name.is_empty()));
            assert!(devices.iter().all(|d| d.channels >= 1));
            assert!(devices.iter().all(|d| d.sample_rate > 0));
        }
        #[cfg(target_os = "linux")]
        {
            let result = list_output_devices();
            match result {
                Ok(devices) => {
                    assert!(devices.iter().all(|d| !d.name.is_empty()));
                }
                Err(CaptureError::Format(message)) => {
                    assert!(
                        message.contains("not reachable") || message.contains("audio server refused"),
                        "unexpected error: {message}"
                    );
                }
                Err(other) => panic!("unexpected error: {other:?}"),
            }
        }
        #[cfg(not(any(target_os = "windows", target_os = "linux")))]
        assert!(matches!(
            list_output_devices(),
            Err(CaptureError::UnavailableOnPlatform)
        ));
    }

    #[test]
    fn list_input_devices_tolerates_missing_microphones() {
        #[cfg(target_os = "windows")]
        {
            let devices = list_input_devices().expect("input device enumeration");
            for device in devices {
                assert!(!device.name.is_empty());
            }
        }
        #[cfg(target_os = "linux")]
        {
            let result = list_input_devices();
            match result {
                Ok(devices) => {
                    assert!(devices.iter().all(|d| !d.name.is_empty()));
                }
                Err(CaptureError::Format(message)) => {
                    assert!(
                        message.contains("not reachable") || message.contains("audio server refused"),
                        "unexpected error: {message}"
                    );
                }
                Err(other) => panic!("unexpected error: {other:?}"),
            }
        }
        #[cfg(not(any(target_os = "windows", target_os = "linux")))]
        assert!(matches!(
            list_input_devices(),
            Err(CaptureError::UnavailableOnPlatform)
        ));
    }

    #[test]
    #[ignore]
    #[cfg(target_os = "windows")]
    fn loopback_smoke_streams_samples_to_sink() {
        let received = Arc::new(AtomicU64::new(0));
        let counter = Arc::clone(&received);
        let mut session = open(CaptureSource::Output { index: 0 }, move |chunk| {
            counter.fetch_add(chunk.len() as u64, Ordering::SeqCst);
        })
        .expect("loopback capture on output device 0");
        thread::sleep(Duration::from_millis(300));
        session.stop();
        assert!(
            received.load(Ordering::SeqCst) > 0,
            "loopback capture delivered no samples"
        );
    }

    #[test]
    fn stereo_48k_interleaved_becomes_mono_16k() {
        let interleaved: Vec<f32> = (0..6).flat_map(|_| [0.0f32, 1.0]).collect();
        let out = to_mono_16k(&interleaved, 2, 48_000);
        assert_eq!(out.len(), 2);
        for sample in &out {
            assert!(
                (sample - 0.5).abs() < 1e-6,
                "channel mean expected, got {sample}"
            );
        }
    }
}

#[cfg(target_os = "linux")]
mod linux_impl {
    use super::{to_mono_16k, CaptureError, CaptureSession, CaptureSource, DeviceInfo, CHUNK_FRAMES};
    use libpulse_binding::callbacks::ListResult;
    use libpulse_binding::context::{Context, FlagSet as ContextFlags, State as ContextState};
    use libpulse_binding::def::BufferAttr;
    use libpulse_binding::mainloop::standard::{IterateResult, Mainloop};
    use libpulse_binding::operation::{Operation, State as OperationState};
    use libpulse_binding::sample::{Format, Spec};
    use libpulse_binding::stream::{FlagSet, PeekResult, State as StreamState, Stream};
    use std::cell::RefCell;
    use std::rc::Rc;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::{mpsc, Arc};
    use std::time::{Duration, Instant};

    const CAPTURE_RATE: u32 = 48_000;
    const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
    const OP_TIMEOUT: Duration = Duration::from_secs(5);

    struct PulseEndpoint {
        select_name: String,
        display: String,
        channels: u16,
    }

    fn connect() -> Result<(Mainloop, Context), CaptureError> {
        let mut mainloop = Mainloop::new()
            .ok_or_else(|| CaptureError::Format("cannot create audio mainloop".to_owned()))?;
        let mut context = Context::new(&mainloop, "talkitdown")
            .ok_or_else(|| CaptureError::Format("cannot create audio context".to_owned()))?;
        context
            .connect(None, ContextFlags::NOAUTOSPAWN, None)
            .map_err(|error| {
                CaptureError::Format(format!("{error:?} audio server refused"))
            })?;
        let deadline = Instant::now() + CONNECT_TIMEOUT;
        while context.get_state() != ContextState::Ready {
            if matches!(
                context.get_state(),
                ContextState::Failed | ContextState::Terminated
            ) || Instant::now() >= deadline
            {
                return Err(CaptureError::Format(
                    "PulseAudio/PipeWire is not reachable".to_owned(),
                ));
            }
            pump(&mut mainloop)?;
        }
        Ok((mainloop, context))
    }

    fn pump(mainloop: &mut Mainloop) -> Result<(), CaptureError> {
        for _ in 0..32 {
            match mainloop.iterate(false) {
                IterateResult::Success(0) => {
                    std::thread::sleep(Duration::from_millis(10));
                    return Ok(());
                }
                IterateResult::Success(_) => {}
                IterateResult::Err(_) | IterateResult::Quit(_) => {
                    return Err(CaptureError::Format("audio mainloop stopped".to_owned()));
                }
            }
        }
        Ok(())
    }

    fn run_to_completion<T: ?Sized>(
        mainloop: &mut Mainloop,
        operation: &Operation<T>,
    ) -> Result<(), CaptureError> {
        let deadline = Instant::now() + OP_TIMEOUT;
        loop {
            if Instant::now() >= deadline {
                return Err(CaptureError::Format("audio query timed out".to_owned()));
            }
            match mainloop.iterate(true) {
                IterateResult::Quit(_) | IterateResult::Err(_) => {
                    return Err(CaptureError::Format("audio mainloop stopped".to_owned()));
                }
                IterateResult::Success(_) => {}
            }
            match operation.get_state() {
                OperationState::Done => return Ok(()),
                OperationState::Cancelled => {
                    return Err(CaptureError::Format("audio query cancelled".to_owned()));
                }
                OperationState::Running => continue,
            }
        }
    }

    fn with_introspection<T>(
        gather: impl FnOnce(&mut Mainloop, &mut Context) -> Result<T, CaptureError>,
    ) -> Result<T, CaptureError> {
        let (mut mainloop, mut context) = connect()?;
        let result = gather(&mut mainloop, &mut context);
        let _ = context.disconnect();
        result
    }

    fn collect_list<T, U>(
        result: ListResult<T>,
        entries: &mut Result<Vec<U>, ()>,
        map: impl FnOnce(T) -> Option<U>,
    ) {
        match result {
            ListResult::Item(value) => {
                if let Ok(list) = entries {
                    if let Some(entry) = map(value) {
                        list.push(entry);
                    }
                }
            }
            ListResult::Error => *entries = Err(()),
            ListResult::End => {}
        }
    }

    pub(super) fn list_sinks() -> Result<Vec<DeviceInfo>, CaptureError> {
        with_introspection(|mainloop, context| {
            let entries = Rc::new(RefCell::new(Ok(Vec::new())));
            let callback_entries = Rc::clone(&entries);
            let operation = context.introspect().get_sink_info_list(move |result| {
                collect_list(result, &mut callback_entries.borrow_mut(), |info| {
                    let monitor = info.monitor_source_name.as_deref().unwrap_or_default();
                    if monitor.is_empty() {
                        return None;
                    }
                    let display = info
                        .description
                        .as_deref()
                        .unwrap_or("Unknown output")
                        .to_owned();
                    Some(PulseEndpoint {
                        select_name: monitor.to_owned(),
                        display,
                        channels: 2,
                    })
                });
            });
            let status = run_to_completion(mainloop, &operation);
            drop(operation);
            let list = entries
                .replace(Ok(Vec::new()))
                .map_err(|_| CaptureError::Format("audio device listing failed".to_owned()))?;
            status?;
            Ok(list
                .into_iter()
                .enumerate()
                .map(|(index, endpoint)| DeviceInfo {
                    index,
                    name: endpoint.display,
                    channels: endpoint.channels,
                    sample_rate: CAPTURE_RATE,
                })
                .collect())
        })
    }

    pub(super) fn list_sources() -> Result<Vec<DeviceInfo>, CaptureError> {
        with_introspection(|mainloop, context| {
            let entries = Rc::new(RefCell::new(Ok(Vec::new())));
            let callback_entries = Rc::clone(&entries);
            let operation = context.introspect().get_source_info_list(move |result| {
                collect_list(result, &mut callback_entries.borrow_mut(), |info| {
                    let name = info.name.as_deref().unwrap_or_default();
                    if name.is_empty() || name.contains(".monitor") {
                        return None;
                    }
                    let display = info
                        .description
                        .as_deref()
                        .unwrap_or("Unknown input")
                        .to_owned();
                    Some(PulseEndpoint {
                        select_name: name.to_owned(),
                        display,
                        channels: 1,
                    })
                });
            });
            let status = run_to_completion(mainloop, &operation);
            drop(operation);
            let list = entries
                .replace(Ok(Vec::new()))
                .map_err(|_| CaptureError::Format("audio device listing failed".to_owned()))?;
            status?;
            Ok(list
                .into_iter()
                .enumerate()
                .map(|(index, endpoint)| DeviceInfo {
                    index,
                    name: endpoint.display,
                    channels: endpoint.channels,
                    sample_rate: CAPTURE_RATE,
                })
                .collect())
        })
    }

    fn resolve_capture_source(source: &CaptureSource) -> Result<(String, u16), CaptureError> {
        match source {
            CaptureSource::Output { index } => {
                let devices = list_sinks()?;
                let Some(device) = devices.iter().find(|device| device.index == *index) else {
                    return Err(CaptureError::DeviceNotFound);
                };
                let monitors = with_introspection(|mainloop, context| {
                    let entries = Rc::new(RefCell::new(Ok(Vec::new())));
                    let callback_entries = Rc::clone(&entries);
                    let operation = context.introspect().get_sink_info_list(move |result| {
                        collect_list(result, &mut callback_entries.borrow_mut(), |info| {
                            let display = info
                                .description
                                .as_deref()
                                .unwrap_or("Unknown output")
                                .to_owned();
                            let monitor = info.monitor_source_name.as_deref().unwrap_or_default();
                            if monitor.is_empty() {
                                return None;
                            }
                            Some((display, monitor.to_owned()))
                        });
                    });
                    let status = run_to_completion(mainloop, &operation);
                    drop(operation);
                    status?;
                    entries
                        .replace(Ok(Vec::new()))
                        .map_err(|_| {
                            CaptureError::Format("audio device listing failed".to_owned())
                        })
                })?;
                let matched = monitors
                    .iter()
                    .find(|(display, _)| display == &device.name)
                    .map(|(_, monitor)| monitor.clone())
                    .ok_or(CaptureError::DeviceNotFound)?;
                Ok((matched, 2))
            }
            CaptureSource::Input { index } => {
                let devices = list_sources()?;
                let Some(device) = devices.iter().find(|device| device.index == *index) else {
                    return Err(CaptureError::DeviceNotFound);
                };
                let names = with_introspection(|mainloop, context| {
                    let entries = Rc::new(RefCell::new(Ok(Vec::new())));
                    let callback_entries = Rc::clone(&entries);
                    let operation = context.introspect().get_source_info_list(move |result| {
                        collect_list(result, &mut callback_entries.borrow_mut(), |info| {
                            let name = info.name.as_deref().unwrap_or_default();
                            if name.is_empty() || name.contains(".monitor") {
                                return None;
                            }
                            let display = info
                                .description
                                .as_deref()
                                .unwrap_or("Unknown input")
                                .to_owned();
                            Some((display, name.to_owned()))
                        });
                    });
                    let status = run_to_completion(mainloop, &operation);
                    drop(operation);
                    status?;
                    entries
                        .replace(Ok(Vec::new()))
                        .map_err(|_| {
                            CaptureError::Format("audio device listing failed".to_owned())
                        })
                })?;
                let matched = names
                    .iter()
                    .find(|(display, _)| display == &device.name)
                    .map(|(_, name)| name.clone())
                    .ok_or(CaptureError::DeviceNotFound)?;
                Ok((matched, 1))
            }
        }
    }

    pub(super) fn open(
        source: CaptureSource,
        mut sink: impl FnMut(Vec<f32>) + Send + 'static,
    ) -> Result<CaptureSession, CaptureError> {
        let (select_name, channels) = resolve_capture_source(&source)?;
        let started = Instant::now();
        let stop = Arc::new(AtomicBool::new(false));
        let delivered = Arc::new(AtomicU64::new(0));
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), CaptureError>>();
        let reader_stop = Arc::clone(&stop);
        let reader_delivered = Arc::clone(&delivered);
        let reader = std::thread::Builder::new()
            .name("tid-capture".to_owned())
            .spawn(move || {
                let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    let result = capture_loop(
                        &select_name,
                        channels,
                        &mut sink,
                        &reader_stop,
                        &reader_delivered,
                        &ready_tx,
                    );
                    if let Err(error) = result {
                        let _ = ready_tx.send(Err(error));
                    }
                }));
                if outcome.is_err() {
                    let _ = ready_tx.send(Err(CaptureError::Thread(
                        "capture thread panicked".to_owned(),
                    )));
                }
            })
            .map_err(|error| CaptureError::Thread(error.to_string()))?;
        match ready_rx.recv() {
            Ok(Ok(())) => Ok(CaptureSession {
                started,
                delivered,
                stop,
                reader: Some(reader),
            }),
            Ok(Err(error)) => {
                stop.store(true, Ordering::SeqCst);
                let _ = reader.join();
                Err(error)
            }
            Err(_) => {
                let _ = reader.join();
                Err(CaptureError::Thread(
                    "capture thread exited without signaling".to_owned(),
                ))
            }
        }
    }

    fn capture_loop(
        select_name: &str,
        channels: u16,
        sink: &mut dyn FnMut(Vec<f32>),
        stop: &AtomicBool,
        delivered: &AtomicU64,
        ready: &mpsc::Sender<Result<(), CaptureError>>,
    ) -> Result<(), CaptureError> {
        let (mut mainloop, mut context) = connect()?;
        let spec = Spec {
            format: Format::FLOAT32NE,
            channels: channels as u8,
            rate: CAPTURE_RATE,
        };
        let mut stream = Stream::new(&mut context, "talkitdown-capture", &spec, None)
            .ok_or_else(|| CaptureError::Format("cannot create audio stream".to_owned()))?;
        let attributes = BufferAttr {
            maxlength: u32::MAX,
            tlength: u32::MAX,
            prebuf: u32::MAX,
            minreq: u32::MAX,
            fragsize: CAPTURE_RATE / 50 * u32::from(channels) * 4,
        };
        stream
            .connect_record(Some(select_name), Some(&attributes), FlagSet::DONT_MOVE)
            .map_err(|error| {
                CaptureError::Format(format!("{error:?} cannot open audio device"))
            })?;
        let deadline = Instant::now() + CONNECT_TIMEOUT;
        while stream.get_state() != StreamState::Ready {
            if matches!(
                stream.get_state(),
                StreamState::Failed | StreamState::Terminated
            ) || Instant::now() >= deadline
            {
                return Err(CaptureError::Format(
                    "audio device did not become ready".to_owned(),
                ));
            }
            pump(&mut mainloop)?;
        }
        let _ = ready.send(Ok(()));

        let mut pending: Vec<f32> = Vec::new();
        while !stop.load(Ordering::SeqCst) {
            pump(&mut mainloop)?;
            if context.get_state() != ContextState::Ready {
                return Err(CaptureError::Format(
                    "PulseAudio/PipeWire is not reachable".to_owned(),
                ));
            }
            if stream.get_state() != StreamState::Ready {
                return Err(CaptureError::Format(
                    "audio capture stopped unexpectedly".to_owned(),
                ));
            }
            let mut interleaved: Vec<f32> = Vec::new();
            loop {
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                match stream.peek().map_err(|error| CaptureError::Format(format!("{error:?}")))? {
                    PeekResult::Empty => break,
                    PeekResult::Hole(bytes) => {
                        interleaved.resize(bytes / 4, 0.0);
                        stream
                            .discard()
                            .map_err(|error| CaptureError::Format(format!("{error:?}")))?;
                    }
                    PeekResult::Data(bytes) => {
                        interleaved.extend(
                            bytes.chunks_exact(4).map(|b| f32::from_ne_bytes([b[0], b[1], b[2], b[3]])),
                        );
                        stream
                            .discard()
                            .map_err(|error| CaptureError::Format(format!("{error:?}")))?;
                    }
                }
            }
            if interleaved.is_empty() {
                continue;
            }
            let mono = to_mono_16k(&interleaved, channels, CAPTURE_RATE);
            pending.extend(mono);
            for chunk in pending.chunks(CHUNK_FRAMES) {
                sink(chunk.to_vec());
                delivered.fetch_add(chunk.len() as u64, Ordering::SeqCst);
            }
            pending = pending.split_off(pending.len() - pending.len() % CHUNK_FRAMES);
        }
        let _ = stream.disconnect();
        context.disconnect();
        Ok(())
    }
}
