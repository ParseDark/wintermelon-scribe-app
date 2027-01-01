use std::fs;
use std::path::PathBuf;
use std::sync::RwLock;

use serde_json::Value;

use crate::types::{AppConfig, Hotkey, HotkeyModifier};

pub struct ConfigStore {
    path: PathBuf,
    current: RwLock<AppConfig>,
}

impl ConfigStore {
    pub fn load(app_data_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&app_data_dir);
        let path = app_data_dir.join("config.json");
        let current = read_config_from(&path);
        Self {
            path,
            current: RwLock::new(current),
        }
    }

    pub fn get(&self) -> AppConfig {
        self.current.read().unwrap().clone()
    }

    pub fn update(&self, partial: Value) -> AppConfig {
        let mut guard = self.current.write().unwrap();
        let mut next = guard.clone();

        if let Some(obj) = partial.as_object() {
            if let Some(audio) = obj.get("audio").and_then(Value::as_object) {
                if let Some(sr) = audio.get("sampleRate").and_then(Value::as_u64) {
                    next.audio.sample_rate = sr as u32;
                }
            }
            if let Some(llm) = obj.get("llm").and_then(Value::as_object) {
                if let Some(v) = llm.get("enabled").and_then(Value::as_bool) {
                    next.llm.enabled = v;
                }
                if let Some(v) = llm.get("apiKey").and_then(Value::as_str) {
                    next.llm.api_key = v.to_string();
                }
                if let Some(v) = llm.get("apiBase").and_then(Value::as_str) {
                    next.llm.api_base = v.to_string();
                }
                if let Some(v) = llm.get("model").and_then(Value::as_str) {
                    next.llm.model = v.to_string();
                }
                if let Some(v) = llm.get("customPrompt").and_then(Value::as_str) {
                    next.llm.custom_prompt = v.to_string();
                }
            }
            if let Some(notif) = obj.get("notification").and_then(Value::as_object) {
                if let Some(v) = notif.get("enabled").and_then(Value::as_bool) {
                    next.notification.enabled = v;
                }
                if let Some(v) = notif.get("soundEnabled").and_then(Value::as_bool) {
                    next.notification.sound_enabled = v;
                }
            }
            if let Some(hk) = obj.get("hotkey") {
                if let Some(parsed) = sanitize_hotkey(hk) {
                    next.hotkey = parsed;
                }
            }
            if let Some(onboarded) = obj.get("onboarded").and_then(Value::as_bool) {
                next.onboarded = onboarded;
            }
        }

        if let Ok(json) = serde_json::to_string_pretty(&next) {
            let _ = fs::write(&self.path, json);
        }
        *guard = next.clone();
        next
    }
}

fn sanitize_hotkey(val: &Value) -> Option<Hotkey> {
    let hk: Hotkey = serde_json::from_value(val.clone()).ok()?;
    if hk.key.is_empty() || hk.modifiers.is_empty() {
        return None;
    }
    let is_mod = matches!(hk.key.as_str(), "Ctrl" | "Alt" | "Shift" | "Meta");
    if is_mod {
        return None;
    }
    let mut mods = Vec::new();
    for m in hk.modifiers {
        if !mods.contains(&m) {
            mods.push(m);
        }
    }
    if mods.is_empty() {
        return None;
    }
    let _ = HotkeyModifier::Ctrl;
    Some(Hotkey {
        modifiers: mods,
        key: hk.key,
    })
}

fn read_config_from(path: &PathBuf) -> AppConfig {
    let defaults = AppConfig::default();
    let Ok(raw) = fs::read_to_string(path) else {
        return defaults;
    };
    let Ok(val) = serde_json::from_str::<Value>(&raw) else {
        return defaults;
    };

    let mut cfg = defaults;
    if let Some(obj) = val.as_object() {
        if let Some(audio) = obj.get("audio").and_then(Value::as_object) {
            if let Some(sr) = audio.get("sampleRate").and_then(Value::as_u64) {
                cfg.audio.sample_rate = sr as u32;
            }
        }
        if let Some(llm) = obj.get("llm").and_then(Value::as_object) {
            if let Some(v) = llm.get("enabled").and_then(Value::as_bool) {
                cfg.llm.enabled = v;
            }
            if let Some(v) = llm.get("apiKey").and_then(Value::as_str) {
                cfg.llm.api_key = v.to_string();
            }
            if let Some(v) = llm.get("apiBase").and_then(Value::as_str) {
                cfg.llm.api_base = v.to_string();
            }
            if let Some(v) = llm.get("model").and_then(Value::as_str) {
                cfg.llm.model = v.to_string();
            }
            if let Some(v) = llm.get("customPrompt").and_then(Value::as_str) {
                cfg.llm.custom_prompt = v.to_string();
            }
        }
        if let Some(notif) = obj.get("notification").and_then(Value::as_object) {
            if let Some(v) = notif.get("enabled").and_then(Value::as_bool) {
                cfg.notification.enabled = v;
            }
            if let Some(v) = notif.get("soundEnabled").and_then(Value::as_bool) {
                cfg.notification.sound_enabled = v;
            }
        }
        if let Some(hk) = obj.get("hotkey").and_then(sanitize_hotkey) {
            cfg.hotkey = hk;
        }
        if let Some(onboarded) = obj.get("onboarded").and_then(Value::as_bool) {
            cfg.onboarded = onboarded;
        }
    }
    cfg
}
