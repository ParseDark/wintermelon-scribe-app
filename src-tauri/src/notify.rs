#[cfg(target_os = "macos")]
use std::process::Command;

use crate::types::NotificationConfig;

pub fn play_cue(cfg: &NotificationConfig, kind: &str) {
    if !cfg.sound_enabled {
        return;
    }
    #[cfg(target_os = "macos")]
    {
        let file = if kind == "start" {
            "/System/Library/Sounds/Tink.aiff"
        } else {
            "/System/Library/Sounds/Pop.aiff"
        };
        let _ = Command::new("afplay").arg(file).spawn();
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = kind;
    }
}

pub fn notify(cfg: &NotificationConfig, title: &str, body: &str) {
    if !cfg.enabled {
        return;
    }
    #[cfg(target_os = "macos")]
    {
        let esc_title = title.replace('\\', "\\\\").replace('"', "\\\"");
        let esc_body = body.replace('\\', "\\\\").replace('"', "\\\"");
        let sound = if cfg.sound_enabled {
            " sound name \"Glass\""
        } else {
            ""
        };
        let script = format!("display notification \"{esc_body}\" with title \"{esc_title}\"{sound}");
        let _ = Command::new("osascript").args(["-e", &script]).spawn();
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (title, body);
    }
}
