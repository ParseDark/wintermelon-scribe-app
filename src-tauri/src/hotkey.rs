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

        #[cfg(target_os = "windows")]
        std::thread::spawn(windows::run_keyboard_hook);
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

#[cfg(target_os = "windows")]
mod windows {
    use super::*;

    const WH_KEYBOARD_LL: i32 = 13;
    const WM_KEYDOWN: usize = 0x0100;
    const WM_KEYUP: usize = 0x0101;
    const WM_SYSKEYDOWN: usize = 0x0104;
    const WM_SYSKEYUP: usize = 0x0105;

    const VK_CONTROL: i32 = 0x11;
    const VK_LCONTROL: u32 = 0xA2;
    const VK_RCONTROL: u32 = 0xA3;
    const VK_MENU: i32 = 0x12; // Alt
    const VK_LMENU: u32 = 0xA4;
    const VK_RMENU: u32 = 0xA5;
    const VK_SHIFT: i32 = 0x10;
    const VK_LSHIFT: u32 = 0xA0;
    const VK_RSHIFT: u32 = 0xA1;
    const VK_LWIN: u32 = 0x5B;
    const VK_RWIN: u32 = 0x5C;
    const VK_ESCAPE: u32 = 0x1B;

    type HookProc = Option<unsafe extern "system" fn(i32, usize, isize) -> isize>;

    #[repr(C)]
    struct KbdLlHookStruct {
        vk_code: u32,
        scan_code: u32,
        flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    struct Msg {
        hwnd: *mut c_void,
        message: u32,
        w_param: usize,
        l_param: isize,
        time: u32,
        pt_x: i32,
        pt_y: i32,
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowsHookExW(
            id_hook: i32,
            lpfn: HookProc,
            h_mod: *mut c_void,
            dw_thread_id: u32,
        ) -> *mut c_void;
        fn CallNextHookEx(hhk: *mut c_void, n_code: i32, w_param: usize, l_param: isize) -> isize;
        fn UnhookWindowsHookEx(hhk: *mut c_void) -> i32;
        fn GetAsyncKeyState(v_key: i32) -> i16;
        fn GetMessageW(lp_msg: *mut Msg, h_wnd: *mut c_void, w_msg_filter_min: u32, w_msg_filter_max: u32) -> i32;
        fn TranslateMessage(lp_msg: *const Msg) -> i32;
        fn DispatchMessageW(lp_msg: *const Msg) -> isize;
    }

    fn key_down(vk: i32) -> bool {
        unsafe { (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 }
    }

    fn modifier_matches(modifiers: &[HotkeyModifier]) -> bool {
        let ctrl_down = key_down(VK_CONTROL) || key_down(VK_LCONTROL as i32) || key_down(VK_RCONTROL as i32);
        let alt_down = key_down(VK_MENU) || key_down(VK_LMENU as i32) || key_down(VK_RMENU as i32);
        let shift_down = key_down(VK_SHIFT) || key_down(VK_LSHIFT as i32) || key_down(VK_RSHIFT as i32);
        let meta_down = key_down(VK_LWIN as i32) || key_down(VK_RWIN as i32);

        let want_ctrl = modifiers.contains(&HotkeyModifier::Ctrl);
        let want_alt = modifiers.contains(&HotkeyModifier::Alt);
        let want_shift = modifiers.contains(&HotkeyModifier::Shift);
        let want_meta = modifiers.contains(&HotkeyModifier::Meta);

        ctrl_down == want_ctrl && alt_down == want_alt && shift_down == want_shift && meta_down == want_meta
    }

    fn is_required_modifier_vk(vk: u32, modifiers: &[HotkeyModifier]) -> bool {
        match vk {
            VK_LCONTROL | VK_RCONTROL | 0x11 => modifiers.contains(&HotkeyModifier::Ctrl),
            VK_LMENU | VK_RMENU | 0x12 => modifiers.contains(&HotkeyModifier::Alt),
            VK_LSHIFT | VK_RSHIFT | 0x10 => modifiers.contains(&HotkeyModifier::Shift),
            VK_LWIN | VK_RWIN => modifiers.contains(&HotkeyModifier::Meta),
            _ => false,
        }
    }

    unsafe extern "system" fn hook_proc(n_code: i32, w_param: usize, l_param: isize) -> isize {
        if n_code >= 0 {
            if let Some(ctx) = LISTENER_CTX.get() {
                if !ctx.mgr.paused.load(Ordering::SeqCst) {
                    let info = unsafe { &*(l_param as *const KbdLlHookStruct) };
                    let vk = info.vk_code;
                    let is_down = w_param == WM_KEYDOWN || w_param == WM_SYSKEYDOWN;
                    let is_up = w_param == WM_KEYUP || w_param == WM_SYSKEYUP;

                    let hk = ctx.config.get().hotkey;
                    let expected_vk = windows_vk_for_name(&hk.key);

                    if is_down {
                        if vk == VK_ESCAPE {
                            if ctx.pipeline.is_round_active() {
                                ctx.mgr.hotkey_active.store(false, Ordering::SeqCst);
                                ctx.pipeline.cancel_current_round(ctx.app.clone());
                            }
                        } else if let Some(target_vk) = expected_vk {
                            if vk == target_vk
                                && !hk.modifiers.is_empty()
                                && modifier_matches(&hk.modifiers)
                                && !ctx.mgr.hotkey_active.swap(true, Ordering::SeqCst)
                            {
                                ctx.pipeline.begin_recording(ctx.app.clone());
                            }
                        }
                    } else if is_up && ctx.mgr.hotkey_active.load(Ordering::SeqCst) {
                        let main_released = expected_vk == Some(vk);
                        let mod_released = is_required_modifier_vk(vk, &hk.modifiers);
                        if (main_released || mod_released)
                            && ctx.mgr.hotkey_active.swap(false, Ordering::SeqCst)
                        {
                            ctx.pipeline.end_recording_and_process(ctx.app.clone());
                        }
                    }
                }
            }
        }
        unsafe { CallNextHookEx(ptr::null_mut(), n_code, w_param, l_param) }
    }

    pub fn run_keyboard_hook() {
        unsafe {
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), ptr::null_mut(), 0);
            if hook.is_null() {
                eprintln!("[hotkey] SetWindowsHookExW failed");
                return;
            }
            eprintln!("[hotkey] Windows WH_KEYBOARD_LL listener started");
            let mut msg = Msg {
                hwnd: ptr::null_mut(),
                message: 0,
                w_param: 0,
                l_param: 0,
                time: 0,
                pt_x: 0,
                pt_y: 0,
            };
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            UnhookWindowsHookEx(hook);
        }
    }

    fn windows_vk_for_name(name: &str) -> Option<u32> {
        Some(match name {
            "A" | "KeyA" => 0x41,
            "B" | "KeyB" => 0x42,
            "C" | "KeyC" => 0x43,
            "D" | "KeyD" => 0x44,
            "E" | "KeyE" => 0x45,
            "F" | "KeyF" => 0x46,
            "G" | "KeyG" => 0x47,
            "H" | "KeyH" => 0x48,
            "I" | "KeyI" => 0x49,
            "J" | "KeyJ" => 0x4A,
            "K" | "KeyK" => 0x4B,
            "L" | "KeyL" => 0x4C,
            "M" | "KeyM" => 0x4D,
            "N" | "KeyN" => 0x4E,
            "O" | "KeyO" => 0x4F,
            "P" | "KeyP" => 0x50,
            "Q" | "KeyQ" => 0x51,
            "R" | "KeyR" => 0x52,
            "S" | "KeyS" => 0x53,
            "T" | "KeyT" => 0x54,
            "U" | "KeyU" => 0x55,
            "V" | "KeyV" => 0x56,
            "W" | "KeyW" => 0x57,
            "X" | "KeyX" => 0x58,
            "Y" | "KeyY" => 0x59,
            "Z" | "KeyZ" => 0x5A,
            "0" | "Digit0" => 0x30,
            "1" | "Digit1" => 0x31,
            "2" | "Digit2" => 0x32,
            "3" | "Digit3" => 0x33,
            "4" | "Digit4" => 0x34,
            "5" | "Digit5" => 0x35,
            "6" | "Digit6" => 0x36,
            "7" | "Digit7" => 0x37,
            "8" | "Digit8" => 0x38,
            "9" | "Digit9" => 0x39,
            "Semicolon" => 0xBA,
            "Equal" => 0xBB,
            "Comma" => 0xBC,
            "Minus" => 0xBD,
            "Period" => 0xBE,
            "Slash" => 0xBF,
            "Backquote" => 0xC0,
            "BracketLeft" => 0xDB,
            "Backslash" => 0xDC,
            "BracketRight" => 0xDD,
            "Quote" => 0xDE,
            "Space" => 0x20,
            "F1" => 0x70,
            "F2" => 0x71,
            "F3" => 0x72,
            "F4" => 0x73,
            "F5" => 0x74,
            "F6" => 0x75,
            "F7" => 0x76,
            "F8" => 0x77,
            "F9" => 0x78,
            "F10" => 0x79,
            "F11" => 0x7A,
            "F12" => 0x7B,
            _ => return None,
        })
    }
}
