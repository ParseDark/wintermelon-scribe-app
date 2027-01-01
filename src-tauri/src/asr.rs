use std::path::PathBuf;
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

use tinyasr::{DEFAULT_BEAM, Files, Models, Transcription, Word};

use crate::types::TinyAsrStatus;

#[cfg(target_os = "macos")]
mod t2s_macos {
    use std::ffi::{CString, c_char, c_void};
    use std::ptr;

    type CFTypeRef = *const c_void;
    type CFStringRef = *const c_void;
    type CFMutableStringRef = *mut c_void;
    type CFAllocatorRef = *const c_void;
    type CFIndex = isize;
    type CFStringEncoding = u32;

    const K_CF_STRING_ENCODING_UTF8: CFStringEncoding = 0x0800_0100;

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFStringCreateWithCString(
            alloc: CFAllocatorRef,
            c_str: *const c_char,
            encoding: CFStringEncoding,
        ) -> CFStringRef;
        fn CFStringCreateMutableCopy(
            alloc: CFAllocatorRef,
            max_length: CFIndex,
            the_string: CFStringRef,
        ) -> CFMutableStringRef;
        fn CFStringTransform(
            string: CFMutableStringRef,
            range: *mut c_void,
            transform: CFStringRef,
            reverse: bool,
        ) -> bool;
        fn CFStringGetLength(the_string: CFStringRef) -> CFIndex;
        fn CFStringGetMaximumSizeForEncoding(
            length: CFIndex,
            encoding: CFStringEncoding,
        ) -> CFIndex;
        fn CFStringGetCString(
            the_string: CFStringRef,
            buffer: *mut c_char,
            buffer_size: CFIndex,
            encoding: CFStringEncoding,
        ) -> bool;
        fn CFRelease(cf: CFTypeRef);
    }

    pub fn traditional_to_simplified(input: &str) -> String {
        if input.is_empty() {
            return String::new();
        }
        let Ok(c_input) = CString::new(input) else {
            return input.to_string();
        };
        let Ok(c_transform) = CString::new("Traditional-Simplified") else {
            return input.to_string();
        };

        unsafe {
            let src =
                CFStringCreateWithCString(ptr::null(), c_input.as_ptr(), K_CF_STRING_ENCODING_UTF8);
            if src.is_null() {
                return input.to_string();
            }
            let mutable = CFStringCreateMutableCopy(ptr::null(), 0, src);
            CFRelease(src);
            if mutable.is_null() {
                return input.to_string();
            }
            let transform = CFStringCreateWithCString(
                ptr::null(),
                c_transform.as_ptr(),
                K_CF_STRING_ENCODING_UTF8,
            );
            if transform.is_null() {
                CFRelease(mutable);
                return input.to_string();
            }
            let ok = CFStringTransform(mutable, ptr::null_mut(), transform, false);
            CFRelease(transform);
            if !ok {
                CFRelease(mutable);
                return input.to_string();
            }
            let len = CFStringGetLength(mutable);
            let max_bytes = CFStringGetMaximumSizeForEncoding(len, K_CF_STRING_ENCODING_UTF8) + 1;
            if max_bytes <= 1 {
                CFRelease(mutable);
                return String::new();
            }
            let mut buf = vec![0u8; max_bytes as usize];
            let got = CFStringGetCString(
                mutable,
                buf.as_mut_ptr() as *mut c_char,
                max_bytes,
                K_CF_STRING_ENCODING_UTF8,
            );
            CFRelease(mutable);
            if !got {
                return input.to_string();
            }
            let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
            String::from_utf8_lossy(&buf[..end]).into_owned()
        }
    }
}

fn traditional_to_simplified(input: &str) -> String {
    #[cfg(target_os = "macos")]
    {
        t2s_macos::traditional_to_simplified(input)
    }
    #[cfg(not(target_os = "macos"))]
    {
        input.to_string()
    }
}

fn join_words(words: &[Word]) -> String {
    let mut out = String::new();
    for w in words {
        out.push_str(&w.text);
    }
    out.trim().to_string()
}

pub struct TinyAsrEngine {
    models: Mutex<Option<Models>>,
    status: RwLock<TinyAsrStatus>,
}

impl TinyAsrEngine {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            models: Mutex::new(None),
            status: RwLock::new(TinyAsrStatus {
                state: "starting".to_string(),
                port: None,
                error: None,
            }),
        })
    }

    pub fn status(&self) -> TinyAsrStatus {
        self.status.read().unwrap().clone()
    }

    pub fn load_models(self: &Arc<Self>, model_path: PathBuf, vad_path: PathBuf) {
        let engine = Arc::clone(self);
        std::thread::spawn(move || {
            let t0 = Instant::now();
            if !model_path.exists() {
                let err = format!("缺少内置语音识别模型: {}", model_path.display());
                eprintln!("[tinyasr] {err}");
                *engine.status.write().unwrap() = TinyAsrStatus {
                    state: "error".to_string(),
                    port: None,
                    error: Some(err),
                };
                return;
            }
            if !vad_path.exists() {
                let err = format!("缺少内置 VAD 模型: {}", vad_path.display());
                eprintln!("[tinyasr] {err}");
                *engine.status.write().unwrap() = TinyAsrStatus {
                    state: "error".to_string(),
                    port: None,
                    error: Some(err),
                };
                return;
            }

            let threads = std::thread::available_parallelism()
                .map(|n| n.get().clamp(2, 8))
                .unwrap_or(4);
            let asr_bytes = match std::fs::read(&model_path) {
                Ok(b) => b,
                Err(e) => {
                    let msg = format!("读取语音识别模型失败: {e}");
                    eprintln!("[tinyasr] {msg}");
                    *engine.status.write().unwrap() = TinyAsrStatus {
                        state: "error".to_string(),
                        port: None,
                        error: Some(msg),
                    };
                    return;
                }
            };
            let vad_bytes = match std::fs::read(&vad_path) {
                Ok(b) => b,
                Err(e) => {
                    let msg = format!("读取 VAD 模型失败: {e}");
                    eprintln!("[tinyasr] {msg}");
                    *engine.status.write().unwrap() = TinyAsrStatus {
                        state: "error".to_string(),
                        port: None,
                        error: Some(msg),
                    };
                    return;
                }
            };

            let files = Files {
                asr: &asr_bytes,
                vad: &vad_bytes,
            };

            match Models::load(files) {
                Ok(mut loaded) => {
                    loaded.set_threads(threads);
                    *engine.models.lock().unwrap() = Some(loaded);
                    *engine.status.write().unwrap() = TinyAsrStatus {
                        state: "ready".to_string(),
                        port: None,
                        error: None,
                    };
                    eprintln!(
                        "[tinyasr] in-process models loaded in {:.0}ms (threads={threads})",
                        t0.elapsed().as_secs_f64() * 1000.0
                    );
                }
                Err(err) => {
                    let msg = format!("加载内置模型失败: {err}");
                    eprintln!("[tinyasr] {msg}");
                    *engine.status.write().unwrap() = TinyAsrStatus {
                        state: "error".to_string(),
                        port: None,
                        error: Some(msg),
                    };
                }
            }
        });
    }

    pub fn transcribe_f32(&self, samples: &[f32]) -> Result<(String, f64), String> {
        if samples.is_empty() {
            return Ok((String::new(), 0.0));
        }

        let t0 = Instant::now();
        let guard = self
            .models
            .lock()
            .map_err(|_| "模型锁异常".to_string())?;
        let Some(models) = guard.as_ref() else {
            let status = self.status.read().unwrap().clone();
            return Err(status.error.unwrap_or_else(|| "本地语音引擎尚未就绪".to_string()));
        };

        let mut words: Vec<Word> = Vec::new();
        for piece in Transcription::new(models, samples, &["zh"], DEFAULT_BEAM) {
            words.extend(piece);
        }
        let raw = join_words(&words);
        let text = traditional_to_simplified(&raw);
        let infer_sec = t0.elapsed().as_secs_f64();
        eprintln!(
            "[tinyasr] audio_ms={:.0} infer_ms={:.1} chars={}",
            samples.len() as f64 / 16.0,
            infer_sec * 1000.0,
            text.chars().count()
        );
        Ok((text, infer_sec))
    }
}
