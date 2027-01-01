use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

use crate::asr::TinyAsrEngine;
use crate::audio::AudioRecorder;
use crate::config::ConfigStore;
use crate::history::HistoryStore;
use crate::llm::process_with_llm;
use crate::notify::{notify, play_cue};
use crate::paste::paste_to_cursor;
use crate::types::{
    PipelineErrorPayload, PipelineResultPayload, PipelineStatusPayload, StreamingTranscriptPayload,
};

const BASE_PARTIAL_INTERVAL_MS: u64 = 300;
const PARTIAL_BACKOFF_FACTOR: f64 = 1.2;
const MIN_PARTIAL_SAMPLES: usize = 16_000 / 4; // 250ms @ 16 kHz mono

pub struct PipelineController {
    recording: AtomicBool,
    round_active: AtomicBool,
    cancelled: AtomicBool,
    session_gen: AtomicU64,
    recorder: Arc<AudioRecorder>,
    asr: Arc<TinyAsrEngine>,
    config: Arc<ConfigStore>,
    history: Arc<HistoryStore>,
}

impl PipelineController {
    pub fn new(
        asr: Arc<TinyAsrEngine>,
        config: Arc<ConfigStore>,
        history: Arc<HistoryStore>,
    ) -> Arc<Self> {
        Arc::new(Self {
            recording: AtomicBool::new(false),
            round_active: AtomicBool::new(false),
            cancelled: AtomicBool::new(false),
            session_gen: AtomicU64::new(0),
            recorder: Arc::new(AudioRecorder::new()),
            asr,
            config,
            history,
        })
    }

    pub fn is_recording(&self) -> bool {
        self.recording.load(Ordering::SeqCst)
    }

    pub fn is_round_active(&self) -> bool {
        self.round_active.load(Ordering::SeqCst)
    }

    pub fn begin_recording(self: &Arc<Self>, app: AppHandle) {
        if self.recording.swap(true, Ordering::SeqCst) {
            return;
        }
        let session_id = self.session_gen.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancelled.store(false, Ordering::SeqCst);
        self.round_active.store(true, Ordering::SeqCst);

        let notif_cfg = self.config.get().notification;
        play_cue(&notif_cfg, "start");
        show_caption(&app);
        let _ = app.emit(
            "pipeline:status",
            PipelineStatusPayload {
                stage: "recording".to_string(),
                provider: Some("tinyasr".to_string()),
            },
        );

        self.recorder.start();

        // Adaptive streaming preview loop running on a background thread.
        let pipeline = Arc::clone(self);
        std::thread::spawn(move || {
            let mut last_partial = String::new();
            loop {
                if !pipeline.is_recording()
                    || pipeline.cancelled.load(Ordering::SeqCst)
                    || pipeline.session_gen.load(Ordering::SeqCst) != session_id
                {
                    break;
                }
                let snapshot = pipeline.recorder.snapshot();
                if snapshot.len() < MIN_PARTIAL_SAMPLES {
                    std::thread::sleep(Duration::from_millis(80));
                    continue;
                }

                let mut infer_ms = 0.0;
                if let Ok((text, infer_sec)) = pipeline.asr.transcribe_f32(&snapshot) {
                    infer_ms = infer_sec * 1000.0;
                    if pipeline.is_recording()
                        && !pipeline.cancelled.load(Ordering::SeqCst)
                        && pipeline.session_gen.load(Ordering::SeqCst) == session_id
                        && !text.is_empty()
                        && text != last_partial
                    {
                        last_partial = text.clone();
                        let _ = app.emit(
                            "streaming:transcript",
                            StreamingTranscriptPayload {
                                text,
                                is_final: false,
                            },
                        );
                    }
                }

                let delay_ms = (BASE_PARTIAL_INTERVAL_MS as f64)
                    .max(infer_ms * PARTIAL_BACKOFF_FACTOR)
                    .round() as u64;
                let mut slept = 0u64;
                while slept < delay_ms {
                    if !pipeline.is_recording()
                        || pipeline.cancelled.load(Ordering::SeqCst)
                        || pipeline.session_gen.load(Ordering::SeqCst) != session_id
                    {
                        return;
                    }
                    let step = (delay_ms - slept).min(50);
                    std::thread::sleep(Duration::from_millis(step));
                    slept += step;
                }
            }
        });
    }

    pub fn end_recording_and_process(self: &Arc<Self>, app: AppHandle) {
        if !self.recording.swap(false, Ordering::SeqCst) {
            return;
        }
        let session_id = self.session_gen.load(Ordering::SeqCst);
        let cfg = self.config.get();
        play_cue(&cfg.notification, "stop");

        let pipeline = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let started = Instant::now();
            let samples = pipeline.recorder.stop();

            if pipeline.cancelled.load(Ordering::SeqCst)
                || pipeline.session_gen.load(Ordering::SeqCst) != session_id
            {
                pipeline.round_active.store(false, Ordering::SeqCst);
                return;
            }
            if samples.is_empty() {
                pipeline.round_active.store(false, Ordering::SeqCst);
                return;
            }

            let record_time = samples.len() as f64 / 16_000.0;
            let mut peak = 0.0_f32;
            let mut sum_sq = 0.0_f64;
            for &s in &samples {
                let a = s.abs();
                if a > peak {
                    peak = a;
                }
                sum_sq += (s as f64) * (s as f64);
            }
            let rms = (sum_sq / samples.len() as f64).sqrt();
            eprintln!(
                "[pipeline] final audio samples={} dur={:.2}s peak={peak:.4} rms={rms:.5}",
                samples.len(),
                record_time
            );
            let _ = app.emit(
                "pipeline:status",
                PipelineStatusPayload {
                    stage: "transcribing".to_string(),
                    provider: Some("tinyasr".to_string()),
                },
            );

            let asr = Arc::clone(&pipeline.asr);
            let transcribe_res =
                tokio::task::spawn_blocking(move || asr.transcribe_f32(&samples)).await;

            let (raw_text, inference_time) = match transcribe_res {
                Ok(Ok(pair)) => pair,
                Ok(Err(msg)) => {
                    emit_error(&app, &pipeline.history, &cfg.notification, "transcribing", &msg);
                    pipeline.round_active.store(false, Ordering::SeqCst);
                    return;
                }
                Err(e) => {
                    let msg = format!("本地识别任务异常: {e}");
                    emit_error(&app, &pipeline.history, &cfg.notification, "transcribing", &msg);
                    pipeline.round_active.store(false, Ordering::SeqCst);
                    return;
                }
            };

            if pipeline.cancelled.load(Ordering::SeqCst)
                || pipeline.session_gen.load(Ordering::SeqCst) != session_id
            {
                pipeline.round_active.store(false, Ordering::SeqCst);
                return;
            }

            if raw_text.trim().is_empty() {
                emit_error(
                    &app,
                    &pipeline.history,
                    &cfg.notification,
                    "transcribing",
                    "未识别到语音内容",
                );
                pipeline.round_active.store(false, Ordering::SeqCst);
                return;
            }

            let mut final_text = raw_text.clone();
            let mut llm_time = 0.0;
            let mut llm_applied = cfg.llm.enabled && !cfg.llm.api_key.trim().is_empty();

            if cfg.llm.enabled && cfg.llm.api_key.trim().is_empty() {
                notify(
                    &cfg.notification,
                    "润色已跳过",
                    "润色 API Key 未设置，已直接粘贴原文",
                );
            }

            if llm_applied {
                let _ = app.emit(
                    "pipeline:status",
                    PipelineStatusPayload {
                        stage: "llm-processing".to_string(),
                        provider: Some("tinyasr".to_string()),
                    },
                );
                let app_for_delta = app.clone();
                match process_with_llm(&cfg.llm, &raw_text, |acc| {
                    let _ = app_for_delta.emit(
                        "streaming:transcript",
                        StreamingTranscriptPayload {
                            text: acc.to_string(),
                            is_final: false,
                        },
                    );
                })
                .await
                {
                    Ok((text, dt)) if !text.trim().is_empty() => {
                        final_text = text;
                        llm_time = dt;
                        let _ = app.emit(
                            "streaming:transcript",
                            StreamingTranscriptPayload {
                                text: final_text.clone(),
                                is_final: true,
                            },
                        );
                    }
                    Ok(_) => {
                        llm_applied = false;
                    }
                    Err(err) => {
                        llm_applied = false;
                        let _ = app.emit(
                            "pipeline:error",
                            PipelineErrorPayload {
                                stage: "llm-processing".to_string(),
                                message: err.clone(),
                            },
                        );
                        notify(&cfg.notification, "润色出错", &err);
                        let _ = app.emit(
                            "streaming:transcript",
                            StreamingTranscriptPayload {
                                text: raw_text.clone(),
                                is_final: true,
                            },
                        );
                    }
                }
            }

            if pipeline.cancelled.load(Ordering::SeqCst)
                || pipeline.session_gen.load(Ordering::SeqCst) != session_id
            {
                pipeline.round_active.store(false, Ordering::SeqCst);
                return;
            }

            let _ = app.emit(
                "pipeline:status",
                PipelineStatusPayload {
                    stage: "pasting".to_string(),
                    provider: Some("tinyasr".to_string()),
                },
            );

            let text_to_paste = final_text.clone();
            let paste_success =
                tokio::task::spawn_blocking(move || paste_to_cursor(&text_to_paste))
                    .await
                    .unwrap_or(false);

            pipeline.history.append_success(
                raw_text.clone(),
                final_text.clone(),
                llm_applied,
                paste_success,
                record_time,
                inference_time,
                llm_time,
            );

            let _ = app.emit(
                "pipeline:result",
                PipelineResultPayload {
                    raw_text,
                    final_text: final_text.clone(),
                    record_time,
                    inference_time,
                    llm_time,
                    llm_applied,
                    paste_success,
                },
            );
            notify(
                &cfg.notification,
                if paste_success {
                    "转写完成"
                } else {
                    "转写完成，但粘贴失败"
                },
                &final_text,
            );
            // 流式预览下用户已实时看到结果，完成后 550ms 迅速收起浮窗（比前端 450ms 略晚一点避免闪烁）。
            schedule_hide_caption(app.clone(), 550, session_id, Arc::clone(&pipeline));
            eprintln!(
                "[pipeline] done total={:.0}ms infer={:.0}ms audio={:.0}ms paste={paste_success}",
                started.elapsed().as_secs_f64() * 1000.0,
                inference_time * 1000.0,
                record_time * 1000.0
            );
            pipeline.round_active.store(false, Ordering::SeqCst);
        });
    }

    pub fn cancel_current_round(self: &Arc<Self>, app: AppHandle) {
        if !self.round_active.load(Ordering::SeqCst) {
            return;
        }
        self.cancelled.store(true, Ordering::SeqCst);
        self.session_gen.fetch_add(1, Ordering::SeqCst);
        let _ = app.emit("pipeline:cancelled", ());
        hide_caption(&app);
        if self.recording.swap(false, Ordering::SeqCst) {
            let _ = self.recorder.stop();
        }
        self.round_active.store(false, Ordering::SeqCst);
    }
}

fn show_caption(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("caption") {
        let _ = win.show();
    }
}

fn hide_caption(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("caption") {
        let _ = win.hide();
    }
}

fn schedule_hide_caption(
    app: AppHandle,
    delay_ms: u64,
    session_id: u64,
    pipeline: Arc<PipelineController>,
) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(delay_ms));
        if pipeline.session_gen.load(Ordering::SeqCst) == session_id && !pipeline.is_recording() {
            hide_caption(&app);
        }
    });
}

fn emit_error(
    app: &AppHandle,
    history: &HistoryStore,
    notif_cfg: &crate::types::NotificationConfig,
    stage: &str,
    message: &str,
) {
    show_caption(app);
    history.append_error(message.to_string());
    let _ = app.emit(
        "pipeline:error",
        PipelineErrorPayload {
            stage: stage.to_string(),
            message: message.to_string(),
        },
    );
    notify(notif_cfg, "转录出错", message);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(3600));
        hide_caption(&app_clone);
    });
}
