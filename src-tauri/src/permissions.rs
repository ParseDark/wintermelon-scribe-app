use std::sync::OnceLock;

use crate::types::PermissionsStatus;

static ACCESSIBILITY_AT_LAUNCH: OnceLock<bool> = OnceLock::new();

#[cfg(target_os = "macos")]
mod macos {
    use std::ffi::{c_char, c_void};
    use std::mem;
    use std::ptr;

    #[link(name = "ApplicationServices", kind = "framework")]
    unsafe extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn AXIsProcessTrustedWithOptions(options: *const c_void) -> bool;
    }

    #[link(name = "AVFoundation", kind = "framework")]
    unsafe extern "C" {
        static AVMediaTypeAudio: *const c_void;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        static kCFBooleanTrue: *const c_void;
        static kCFTypeDictionaryKeyCallBacks: c_void;
        static kCFTypeDictionaryValueCallBacks: c_void;
        fn CFDictionaryCreate(
            allocator: *const c_void,
            keys: *const *const c_void,
            values: *const *const c_void,
            num_values: isize,
            key_callbacks: *const c_void,
            value_callbacks: *const c_void,
        ) -> *const c_void;
        fn CFStringCreateWithCString(
            alloc: *const c_void,
            c_str: *const c_char,
            encoding: u32,
        ) -> *const c_void;
        fn CFRelease(cf: *const c_void);
    }

    #[link(name = "objc", kind = "dylib")]
    unsafe extern "C" {
        fn objc_getClass(name: *const c_char) -> *mut c_void;
        fn sel_registerName(name: *const c_char) -> *mut c_void;
        fn objc_msgSend();
    }

    unsafe extern "C" {
        static _NSConcreteGlobalBlock: c_void;
    }

    #[repr(C)]
    struct BlockDescriptor {
        reserved: usize,
        size: usize,
    }

    #[repr(C)]
    struct GlobalBlock {
        isa: *const c_void,
        flags: i32,
        reserved: i32,
        invoke: unsafe extern "C" fn(*const c_void, bool),
        descriptor: *const BlockDescriptor,
    }

    // Global blocks are immutable and have no captured state, so Sync is safe.
    unsafe impl Sync for BlockDescriptor {}
    unsafe impl Sync for GlobalBlock {}

    unsafe extern "C" fn noop_mic_completion(_block: *const c_void, _granted: bool) {}

    static MIC_BLOCK_DESCRIPTOR: BlockDescriptor = BlockDescriptor {
        reserved: 0,
        size: mem::size_of::<GlobalBlock>(),
    };

    const BLOCK_IS_GLOBAL: i32 = 1 << 28;

    static MIC_COMPLETION_BLOCK: GlobalBlock = GlobalBlock {
        isa: unsafe { &_NSConcreteGlobalBlock },
        flags: BLOCK_IS_GLOBAL,
        reserved: 0,
        invoke: noop_mic_completion,
        descriptor: &MIC_BLOCK_DESCRIPTOR,
    };

    pub fn microphone_authorization_status() -> &'static str {
        unsafe {
            let cls = objc_getClass(c"AVCaptureDevice".as_ptr());
            if cls.is_null() || AVMediaTypeAudio.is_null() {
                return "unknown";
            }
            let sel = sel_registerName(c"authorizationStatusForMediaType:".as_ptr());
            let msg_send: unsafe extern "C" fn(*mut c_void, *mut c_void, *const c_void) -> isize =
                mem::transmute(objc_msgSend as *const c_void);
            match msg_send(cls, sel, AVMediaTypeAudio) {
                0 => "not-determined",
                1 => "restricted",
                2 => "denied",
                3 => "granted",
                _ => "unknown",
            }
        }
    }

    pub fn request_microphone_prompt() {
        unsafe {
            let cls = objc_getClass(c"AVCaptureDevice".as_ptr());
            if cls.is_null() || AVMediaTypeAudio.is_null() {
                return;
            }
            let sel = sel_registerName(c"requestAccessForMediaType:completionHandler:".as_ptr());
            let msg_send: unsafe extern "C" fn(
                *mut c_void,
                *mut c_void,
                *const c_void,
                *const GlobalBlock,
            ) = mem::transmute(objc_msgSend as *const c_void);
            msg_send(cls, sel, AVMediaTypeAudio, &MIC_COMPLETION_BLOCK);
        }
    }

    pub fn is_accessibility_trusted() -> bool {
        unsafe { AXIsProcessTrusted() }
    }

    pub fn request_accessibility() -> bool {
        const UTF8: u32 = 0x0800_0100;
        unsafe {
            let key = CFStringCreateWithCString(
                ptr::null(),
                c"AXTrustedCheckOptionPrompt".as_ptr(),
                UTF8,
            );
            if key.is_null() {
                return AXIsProcessTrusted();
            }
            let keys = [key];
            let values = [kCFBooleanTrue];
            let opts = CFDictionaryCreate(
                ptr::null(),
                keys.as_ptr(),
                values.as_ptr(),
                1,
                &kCFTypeDictionaryKeyCallBacks,
                &kCFTypeDictionaryValueCallBacks,
            );
            let trusted = if opts.is_null() {
                AXIsProcessTrusted()
            } else {
                let res = AXIsProcessTrustedWithOptions(opts);
                CFRelease(opts);
                res
            };
            CFRelease(key);
            trusted
        }
    }
}

pub fn capture_launch_permissions() {
    let _ = ACCESSIBILITY_AT_LAUNCH.set(is_accessibility_trusted());
}

pub fn is_accessibility_trusted() -> bool {
    #[cfg(target_os = "macos")]
    {
        macos::is_accessibility_trusted()
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

pub fn microphone_status() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        macos::microphone_authorization_status()
    }
    #[cfg(not(target_os = "macos"))]
    {
        "granted"
    }
}

pub fn check_permissions() -> PermissionsStatus {
    let accessibility = is_accessibility_trusted();
    let launched = ACCESSIBILITY_AT_LAUNCH.get().copied().unwrap_or(accessibility);
    PermissionsStatus {
        microphone: microphone_status().to_string(),
        accessibility,
        needs_restart: accessibility && !launched,
    }
}

pub fn request_accessibility_access() -> PermissionsStatus {
    #[cfg(target_os = "macos")]
    {
        let _ = macos::request_accessibility();
    }
    check_permissions()
}

pub fn request_microphone_access() -> PermissionsStatus {
    #[cfg(target_os = "macos")]
    {
        match macos::microphone_authorization_status() {
            "not-determined" => macos::request_microphone_prompt(),
            "denied" | "restricted" => {
                let _ = std::process::Command::new("open")
                    .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone")
                    .spawn();
            }
            _ => {}
        }
    }
    check_permissions()
}
