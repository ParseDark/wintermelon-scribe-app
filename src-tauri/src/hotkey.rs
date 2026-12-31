use std::ffi::c_void;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};

use tauri::AppHandle;

use crate::config::ConfigStore;
use crate::pipeline::PipelineController;
use crate::types::HotkeyModifier;

pub struct HotkeyManager {
    paused: AtomicBool,
    hotkey_active: AtomicBool,
}

struct ListenerContext {
    mgr: Arc<HotkeyManager>,
    app: AppHandle,
    config: Arc<ConfigStore>,
    pipeline: Arc<PipelineController>,
}

static LISTENER_CTX: OnceLock<ListenerContext> = OnceLock::new();

impl HotkeyManager {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            paused: AtomicBool::new(false),
            hotkey_active: AtomicBool::new(false),
        })
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
        self.hotkey_active.store(false, Ordering::SeqCst);
    }

    pub fn resume(&self) {
        self.paused.store(false, Ordering::SeqCst);
    }

    pub fn start(
        self: &Arc<Self>,
        app: AppHandle,
        config: Arc<ConfigStore>,
        pipeline: Arc<PipelineController>,
    ) {
        if LISTENER_CTX
            .set(ListenerContext {
                mgr: Arc::clone(self),
                app,
                config,
                pipeline,
            })
            .is_err()
        {
            return;
        }

        #[cfg(target_os = "macos")]
        std::thread::spawn(macos::run_event_tap);
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;

    type CGEventTapProxy = *const c_void;
    type CGEventRef = *mut c_void;
    type CFMachPortRef = *mut c_void;
    type CFRunLoopSourceRef = *mut c_void;
    type CFRunLoopRef = *mut c_void;
    type CFStringRef = *const c_void;

    type CGEventType = u32;
    type CGEventMask = u64;
    type CGEventFlags = u64;
    type CGEventField = u32;

    const K_CG_SESSION_EVENT_TAP: u32 = 1;
    const K_CG_HEAD_INSERT_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: u32 = 1;

    const K_CG_EVENT_KEY_DOWN: CGEventType = 10;
    const K_CG_EVENT_KEY_UP: CGEventType = 11;
    const K_CG_EVENT_FLAGS_CHANGED: CGEventType = 12;
    const K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT: CGEventType = 0xFFFF_FFFE;
    const K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT: CGEventType = 0xFFFF_FFFF;

    const K_CG_KEYBOARD_EVENT_AUTOREPEAT: CGEventField = 8;
    const K_CG_KEYBOARD_EVENT_KEYCODE: CGEventField = 9;

    const K_CG_EVENT_FLAG_MASK_SHIFT: CGEventFlags = 0x0002_0000;
    const K_CG_EVENT_FLAG_MASK_CONTROL: CGEventFlags = 0x0004_0000;
    const K_CG_EVENT_FLAG_MASK_ALTERNATE: CGEventFlags = 0x0008_0000;
    const K_CG_EVENT_FLAG_MASK_COMMAND: CGEventFlags = 0x0010_0000;

    const KEYCODE_ESCAPE: i64 = 53;

    static mut TAP_REF: CFMachPortRef = ptr::null_mut();

    #[link(name = "ApplicationServices", kind = "framework")]
    unsafe extern "C" {
        fn CGEventTapCreate(
            tap: u32,
            place: u32,
            options: u32,
            events_of_interest: CGEventMask,
            callback: extern "C" fn(CGEventTapProxy, CGEventType, CGEventRef, *mut c_void) -> CGEventRef,
            user_info: *mut c_void,
        ) -> CFMachPortRef;
        fn CGEventTapEnable(tap: CFMachPortRef, enable: bool);
        fn CGEventGetIntegerValueField(event: CGEventRef, field: CGEventField) -> i64;
        fn CGEventGetFlags(event: CGEventRef) -> CGEventFlags;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        static kCFRunLoopCommonModes: CFStringRef;
        fn CFMachPortCreateRunLoopSource(
            allocator: *const c_void,
            port: CFMachPortRef,
            order: isize,
        ) -> CFRunLoopSourceRef;
        fn CFRunLoopGetCurrent() -> CFRunLoopRef;
        fn CFRunLoopAddSource(rl: CFRunLoopRef, source: CFRunLoopSourceRef, mode: CFStringRef);
        fn CFRunLoopRun();
    }

    fn required_flags(modifiers: &[HotkeyModifier]) -> CGEventFlags {
        let mut mask = 0u64;
        for m in modifiers {
            mask |= match m {
                HotkeyModifier::Ctrl => K_CG_EVENT_FLAG_MASK_CONTROL,
                HotkeyModifier::Alt => K_CG_EVENT_FLAG_MASK_ALTERNATE,
                HotkeyModifier::Shift => K_CG_EVENT_FLAG_MASK_SHIFT,
                HotkeyModifier::Meta => K_CG_EVENT_FLAG_MASK_COMMAND,
            };
        }
        mask
    }

    fn relevant_flags(flags: CGEventFlags) -> CGEventFlags {
        flags
            & (K_CG_EVENT_FLAG_MASK_CONTROL
                | K_CG_EVENT_FLAG_MASK_ALTERNATE
                | K_CG_EVENT_FLAG_MASK_SHIFT
                | K_CG_EVENT_FLAG_MASK_COMMAND)
    }

    extern "C" fn event_callback(
        _proxy: CGEventTapProxy,
        event_type: CGEventType,
        event: CGEventRef,
        _user_info: *mut c_void,
    ) -> CGEventRef {
        if event_type == K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT
            || event_type == K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT
        {
            unsafe {
                if !TAP_REF.is_null() {
                    CGEventTapEnable(TAP_REF, true);
                }
            }
            return event;
        }

        let Some(ctx) = LISTENER_CTX.get() else {
            return event;
        };
        if ctx.mgr.paused.load(Ordering::SeqCst) {
            return event;
        }

        let hk = ctx.config.get().hotkey;
        let expected_flags = required_flags(&hk.modifiers);
        let expected_keycode = macos_keycode_for_name(&hk.key);

        match event_type {
            K_CG_EVENT_KEY_DOWN => {
                let is_repeat = unsafe { CGEventGetIntegerValueField(event, K_CG_KEYBOARD_EVENT_AUTOREPEAT) } != 0;
                if is_repeat {
                    return event;
                }
                let keycode = unsafe { CGEventGetIntegerValueField(event, K_CG_KEYBOARD_EVENT_KEYCODE) };
                if keycode == KEYCODE_ESCAPE {
                    if ctx.pipeline.is_round_active() {
                        ctx.mgr.hotkey_active.store(false, Ordering::SeqCst);
                        ctx.pipeline.cancel_current_round(ctx.app.clone());
                    }
                    return event;
                }
                if let Some(target_code) = expected_keycode {
                    let flags = relevant_flags(unsafe { CGEventGetFlags(event) });
                    if keycode == target_code
                        && expected_flags != 0
                        && flags == expected_flags
                        && !ctx.mgr.hotkey_active.swap(true, Ordering::SeqCst)
                    {
                        ctx.pipeline.begin_recording(ctx.app.clone());
                    }
                }
            }
            K_CG_EVENT_KEY_UP => {
                let keycode = unsafe { CGEventGetIntegerValueField(event, K_CG_KEYBOARD_EVENT_KEYCODE) };
                if let Some(target_code) = expected_keycode {
                    if keycode == target_code && ctx.mgr.hotkey_active.swap(false, Ordering::SeqCst) {
                        ctx.pipeline.end_recording_and_process(ctx.app.clone());
                    }
                }
            }
            K_CG_EVENT_FLAGS_CHANGED => {
                if ctx.mgr.hotkey_active.load(Ordering::SeqCst) {
                    let flags = relevant_flags(unsafe { CGEventGetFlags(event) });
                    if (flags & expected_flags) != expected_flags
                        && ctx.mgr.hotkey_active.swap(false, Ordering::SeqCst)
                    {
                        ctx.pipeline.end_recording_and_process(ctx.app.clone());
                    }
                }
            }
            _ => {}
        }

        event
    }

    pub fn run_event_tap() {
        let mask: CGEventMask = (1u64 << K_CG_EVENT_KEY_DOWN)
            | (1u64 << K_CG_EVENT_KEY_UP)
            | (1u64 << K_CG_EVENT_FLAGS_CHANGED);

        unsafe {
            let tap = CGEventTapCreate(
                K_CG_SESSION_EVENT_TAP,
                K_CG_HEAD_INSERT_EVENT_TAP,
                K_CG_EVENT_TAP_OPTION_LISTEN_ONLY,
                mask,
                event_callback,
                ptr::null_mut(),
            );
            if tap.is_null() {
                eprintln!("[hotkey] CGEventTapCreate failed (check Accessibility permission)");
                return;
            }
            TAP_REF = tap;

            let source = CFMachPortCreateRunLoopSource(ptr::null(), tap, 0);
            if source.is_null() {
                eprintln!("[hotkey] CFMachPortCreateRunLoopSource failed");
                return;
            }

            let run_loop = CFRunLoopGetCurrent();
            CFRunLoopAddSource(run_loop, source, kCFRunLoopCommonModes);
            CGEventTapEnable(tap, true);
            eprintln!("[hotkey] macOS CGEventTap listener started (zero-TIS safe mode)");
            CFRunLoopRun();
        }
    }

    // macOS Carbon virtual keycodes (ANSI US layout, never calls TIS/UCKeyTranslate)
    fn macos_keycode_for_name(name: &str) -> Option<i64> {
        Some(match name {
            "A" | "KeyA" => 0,
            "S" | "KeyS" => 1,
            "D" | "KeyD" => 2,
            "F" | "KeyF" => 3,
            "H" | "KeyH" => 4,
            "G" | "KeyG" => 5,
            "Z" | "KeyZ" => 6,
            "X" | "KeyX" => 7,
            "C" | "KeyC" => 8,
            "V" | "KeyV" => 9,
            "B" | "KeyB" => 11,
            "Q" | "KeyQ" => 12,
            "W" | "KeyW" => 13,
            "E" | "KeyE" => 14,
            "R" | "KeyR" => 15,
            "Y" | "KeyY" => 16,
            "T" | "KeyT" => 17,
            "1" | "Digit1" => 18,
            "2" | "Digit2" => 19,
            "3" | "Digit3" => 20,
            "4" | "Digit4" => 21,
            "6" | "Digit6" => 22,
            "5" | "Digit5" => 23,
            "Equal" => 24,
            "9" | "Digit9" => 25,
            "7" | "Digit7" => 26,
            "Minus" => 27,
            "8" | "Digit8" => 28,
            "0" | "Digit0" => 29,
            "BracketRight" => 30,
            "O" | "KeyO" => 31,
            "U" | "KeyU" => 32,
            "BracketLeft" => 33,
            "I" | "KeyI" => 34,
            "P" | "KeyP" => 35,
            "L" | "KeyL" => 37,
            "J" | "KeyJ" => 38,
            "Quote" => 39,
            "K" | "KeyK" => 40,
            "Semicolon" => 41,
            "Backslash" => 42,
            "Comma" => 43,
            "Slash" => 44,
            "N" | "KeyN" => 45,
            "M" | "KeyM" => 46,
            "Period" => 47,
            "Space" => 49,
            "Backquote" => 50,
            "F1" => 122,
            "F2" => 120,
            "F3" => 99,
            "F4" => 118,
            "F5" => 96,
            "F6" => 97,
            "F7" => 98,
            "F8" => 100,
            "F9" => 101,
            "F10" => 109,
            "F11" => 103,
            "F12" => 111,
            _ => return None,
        })
    }
}
