use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{SampleFormat, StreamConfig};

const TARGET_SAMPLE_RATE: u32 = 16_000;

enum AudioCmd {
    Start,
    Stop(Sender<Vec<f32>>),
}

pub struct AudioRecorder {
    cmd_tx: Sender<AudioCmd>,
    samples: Arc<Mutex<Vec<f32>>>,
}

impl AudioRecorder {
    pub fn new() -> Self {
        let samples: Arc<Mutex<Vec<f32>>> = Arc::new(Mutex::new(Vec::new()));
        let (cmd_tx, cmd_rx) = mpsc::channel::<AudioCmd>();
        let thread_samples = Arc::clone(&samples);

        std::thread::spawn(move || {
            let mut _active_stream: Option<cpal::Stream> = None;

            while let Ok(cmd) = cmd_rx.recv() {
                match cmd {
                    AudioCmd::Start => {
                        _active_stream = None;
                        thread_samples.lock().unwrap().clear();
                        match start_input_stream(Arc::clone(&thread_samples)) {
                            Ok(stream) => {
                                if let Err(err) = stream.play() {
                                    eprintln!("[audio] stream.play() failed: {err}");
                                } else {
                                    _active_stream = Some(stream);
                                }
                            }
                            Err(err) => {
                                eprintln!("[audio] failed to start input stream: {err}");
                            }
                        }
                    }
                    AudioCmd::Stop(reply) => {
                        _active_stream = None;
                        let out = std::mem::take(&mut *thread_samples.lock().unwrap());
                        let _ = reply.send(out);
                    }
                }
            }
        });

        Self { cmd_tx, samples }
    }

    pub fn start(&self) {
        let _ = self.cmd_tx.send(AudioCmd::Start);
    }

    pub fn snapshot(&self) -> Vec<f32> {
        self.samples.lock().unwrap().clone()
    }

    pub fn stop(&self) -> Vec<f32> {
        let (tx, rx) = mpsc::channel();
        if self.cmd_tx.send(AudioCmd::Stop(tx)).is_err() {
            return Vec::new();
        }
        rx.recv().unwrap_or_default()
    }
}

fn push_resampled_mono(
    mono: &[f32],
    src_rate: u32,
    out: &mut Vec<f32>,
    phase: &mut f64,
) {
    if mono.is_empty() {
        return;
    }
    if src_rate == TARGET_SAMPLE_RATE {
        out.extend_from_slice(mono);
        return;
    }
    let step = src_rate as f64 / TARGET_SAMPLE_RATE as f64;
    let mut pos = *phase;
    let len = mono.len();
    while (pos as usize) < len {
        let idx = pos as usize;
        let frac = (pos - idx as f64) as f32;
        let s0 = mono[idx];
        let s1 = mono.get(idx + 1).copied().unwrap_or(s0);
        out.push(s0 + (s1 - s0) * frac);
        pos += step;
    }
    *phase = pos - len as f64;
}

fn start_input_stream(samples: Arc<Mutex<Vec<f32>>>) -> Result<cpal::Stream, String> {
    let host = cpal::default_host();
    let device = host
        .default_input_device()
        .ok_or_else(|| "未找到默认麦克风设备".to_string())?;
    let supported = device
        .default_input_config()
        .map_err(|e| format!("读取麦克风配置失败: {e}"))?;

    let sample_rate = supported.sample_rate().0;
    let channels = supported.channels() as usize;
    let format = supported.sample_format();
    let config: StreamConfig = supported.into();

    eprintln!("[audio] recording with input {sample_rate}Hz ch={channels} format={format:?}");

    let err_fn = |err| eprintln!("[audio] stream error: {err}");
    let mut phase = 0.0_f64;

    let stream = match format {
        SampleFormat::F32 => {
            let buf = Arc::clone(&samples);
            device.build_input_stream(
                &config,
                move |data: &[f32], _| {
                    let mono: Vec<f32> = data
                        .chunks(channels)
                        .map(|frame| frame.iter().copied().sum::<f32>() / channels as f32)
                        .collect();
                    let mut guard = buf.lock().unwrap();
                    push_resampled_mono(&mono, sample_rate, &mut guard, &mut phase);
                },
                err_fn,
                None,
            )
        }
        SampleFormat::I16 => {
            let buf = Arc::clone(&samples);
            device.build_input_stream(
                &config,
                move |data: &[i16], _| {
                    let mono: Vec<f32> = data
                        .chunks(channels)
                        .map(|frame| {
                            frame.iter().map(|&s| s as f32 / 32768.0).sum::<f32>()
                                / channels as f32
                        })
                        .collect();
                    let mut guard = buf.lock().unwrap();
                    push_resampled_mono(&mono, sample_rate, &mut guard, &mut phase);
                },
                err_fn,
                None,
            )
        }
        SampleFormat::U16 => {
            let buf = Arc::clone(&samples);
            device.build_input_stream(
                &config,
                move |data: &[u16], _| {
                    let mono: Vec<f32> = data
                        .chunks(channels)
                        .map(|frame| {
                            frame
                                .iter()
                                .map(|&s| (s as f32 - 32768.0) / 32768.0)
                                .sum::<f32>()
                                / channels as f32
                        })
                        .collect();
                    let mut guard = buf.lock().unwrap();
                    push_resampled_mono(&mono, sample_rate, &mut guard, &mut phase);
                },
                err_fn,
                None,
            )
        }
        other => return Err(format!("不支持的采样格式: {other:?}")),
    }
    .map_err(|e| format!("创建录音流失败: {e}"))?;

    Ok(stream)
}
