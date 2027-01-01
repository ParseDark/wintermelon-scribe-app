use std::time::Duration;

pub fn paste_to_cursor(text: &str) -> bool {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text.to_string());
    } else {
        eprintln!("[paste] failed to open clipboard");
        return false;
    }

    #[cfg(target_os = "macos")]
    {
        return macos_paste();
    }

    #[cfg(target_os = "windows")]
    {
        return windows_paste();
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        std::thread::sleep(Duration::from_millis(80));
        false
    }
}

#[cfg(target_os = "macos")]
fn macos_paste() -> bool {
    use std::process::Command;

    use crate::permissions::is_accessibility_trusted;

    const PASTE_SCRIPT: &str = r#"
tell application "System Events"
  delay 0.15
  keystroke "v" using command down
  delay 0.08
end tell
"#;

    if !is_accessibility_trusted() {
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

#[cfg(target_os = "windows")]
fn windows_paste() -> bool {
    use std::mem;

    const INPUT_KEYBOARD: u32 = 1;
    const KEYEVENTF_KEYUP: u32 = 0x0002;
    const VK_CONTROL: u16 = 0x11;
    const VK_V: u16 = 0x56;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct KeybdInput {
        w_vk: u16,
        w_scan: u16,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    union InputUnion {
        ki: KeybdInput,
        // Ensure union matches Win32 INPUT size (MOUSEINPUT is 32 bytes on x64).
        _pad: [u8; 32],
    }

    #[repr(C)]
    struct Input {
        input_type: u32,
        union: InputUnion,
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SendInput(c_inputs: u32, p_inputs: *const Input, cb_size: i32) -> u32;
    }

    fn key_input(vk: u16, flags: u32) -> Input {
        Input {
            input_type: INPUT_KEYBOARD,
            union: InputUnion {
                ki: KeybdInput {
                    w_vk: vk,
                    w_scan: 0,
                    dw_flags: flags,
                    time: 0,
                    dw_extra_info: 0,
                },
            },
        }
    }

    // Give the clipboard and foreground window a brief moment to settle.
    std::thread::sleep(Duration::from_millis(120));

    let inputs = [
        key_input(VK_CONTROL, 0),
        key_input(VK_V, 0),
        key_input(VK_V, KEYEVENTF_KEYUP),
        key_input(VK_CONTROL, KEYEVENTF_KEYUP),
    ];

    let sent = unsafe {
        SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            mem::size_of::<Input>() as i32,
        )
    };
    if sent != inputs.len() as u32 {
        eprintln!("[paste] SendInput sent {sent}/{} events", inputs.len());
        return false;
    }

    std::thread::sleep(Duration::from_millis(80));
    true
}
