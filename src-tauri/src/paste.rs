use std::process::Command;
use std::time::Duration;

use crate::permissions::is_accessibility_trusted;

const PASTE_SCRIPT: &str = r#"
tell application "System Events"
  delay 0.15
  keystroke "v" using command down
  delay 0.08
end tell
"#;

pub fn paste_to_cursor(text: &str) -> bool {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text.to_string());
    } else {
        eprintln!("[paste] failed to open clipboard");
        return false;
    }

    if cfg!(target_os = "macos") && !is_accessibility_trusted() {
        eprintln!("[paste] 辅助功能权限未授予，已仅写入剪贴板");
        return false;
    }

    for attempt in 0..2 {
        let output = Command::new("osascript").args(["-e", PASTE_SCRIPT]).output();
        match output {
            Ok(out) if out.status.success() => {
                std::thread::sleep(Duration::from_millis(120));
                return true;
            }
            Ok(out) => {
                let stderr = String::from_utf8_lossy(&out.stderr);
                eprintln!("[paste] osascript failed: {stderr}");
                let lower = stderr.to_lowercase();
                if lower.contains("not allowed") || lower.contains("authorized") {
                    return false;
                }
            }
            Err(err) => {
                eprintln!("[paste] spawn osascript failed: {err}");
                return false;
            }
        }
        if attempt == 0 {
            std::thread::sleep(Duration::from_millis(300));
        }
    }

    false
}
