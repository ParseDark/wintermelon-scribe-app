use std::sync::OnceLock;

use crate::types::PermissionsStatus;

static ACCESSIBILITY_AT_LAUNCH: OnceLock<bool> = OnceLock::new();

#[cfg(target_os = "macos")]
mod macos {
    use std::ffi::c_void;
    use std::ptr;

    #[link(name = "ApplicationServices", kind = "framework")]
    unsafe extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn AXIsProcessTrustedWithOptions(options: *const c_void) -> bool;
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
            c_str: *const std::ffi::c_char,
            encoding: u32,
        ) -> *const c_void;
        fn CFRelease(cf: *const c_void);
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

pub fn check_permissions() -> PermissionsStatus {
    let accessibility = is_accessibility_trusted();
    let launched = ACCESSIBILITY_AT_LAUNCH.get().copied().unwrap_or(accessibility);
    PermissionsStatus {
        microphone: "granted".to_string(),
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
        let _ = std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone")
            .spawn();
    }
    check_permissions()
}
