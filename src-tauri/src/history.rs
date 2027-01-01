use std::fs;
use std::path::PathBuf;
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

use uuid::Uuid;

use crate::types::HistoryEntry;

const MAX_ENTRIES: usize = 200;
const MAX_AGE_MS: u64 = 30 * 24 * 60 * 60 * 1000;

pub struct HistoryStore {
    path: PathBuf,
    entries: RwLock<Vec<HistoryEntry>>,
}

impl HistoryStore {
    pub fn load(app_data_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&app_data_dir);
        let path = app_data_dir.join("history.json");
        let entries = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<HistoryEntry>>(&s).ok())
            .unwrap_or_default();
        Self {
            path,
            entries: RwLock::new(entries),
        }
    }

    pub fn list(&self) -> Vec<HistoryEntry> {
        let mut list = self.entries.read().unwrap().clone();
        list.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));
        list
    }

    pub fn append_success(
        &self,
        raw_text: String,
        final_text: String,
        llm_applied: bool,
        paste_success: bool,
        record_time: f64,
        inference_time: f64,
        llm_time: f64,
    ) {
        self.push(HistoryEntry {
            id: Uuid::new_v4().to_string(),
            timestamp: now_ms(),
            raw_text,
            final_text,
            provider: Some("tinyasr".to_string()),
            llm_applied,
            paste_success,
            success: true,
            error_message: None,
            record_time: Some(record_time),
            inference_time: Some(inference_time),
            llm_time: (llm_time > 0.0).then_some(llm_time),
        });
    }

    pub fn append_error(&self, message: String) {
        self.push(HistoryEntry {
            id: Uuid::new_v4().to_string(),
            timestamp: now_ms(),
            raw_text: String::new(),
            final_text: String::new(),
            provider: Some("tinyasr".to_string()),
            llm_applied: false,
            paste_success: false,
            success: false,
            error_message: Some(message),
            record_time: None,
            inference_time: None,
            llm_time: None,
        });
    }

    pub fn delete(&self, id: &str) -> Vec<HistoryEntry> {
        {
            let mut guard = self.entries.write().unwrap();
            guard.retain(|e| e.id != id);
            self.persist(&mut guard);
        }
        self.list()
    }

    pub fn clear(&self) -> Vec<HistoryEntry> {
        {
            let mut guard = self.entries.write().unwrap();
            guard.clear();
            self.persist(&mut guard);
        }
        self.list()
    }

    fn push(&self, entry: HistoryEntry) {
        let mut guard = self.entries.write().unwrap();
        guard.push(entry);
        self.persist(&mut guard);
    }

    fn persist(&self, list: &mut Vec<HistoryEntry>) {
        let cutoff = now_ms().saturating_sub(MAX_AGE_MS);
        list.retain(|e| e.timestamp >= cutoff);
        if list.len() > MAX_ENTRIES {
            let drain_count = list.len() - MAX_ENTRIES;
            list.drain(0..drain_count);
        }
        if let Ok(json) = serde_json::to_string_pretty(list) {
            let _ = fs::write(&self.path, json);
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
