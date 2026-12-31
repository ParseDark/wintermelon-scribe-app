use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use rdev::{Event, EventType, Key};
use tauri::AppHandle;

use crate::config::ConfigStore;
use crate::pipeline::PipelineController;
use crate::types::HotkeyModifier;

pub struct HotkeyManager {
    paused: AtomicBool,
    state: Mutex<KeyState>,
}

struct KeyState {
    modifiers_down: HashSet<HotkeyModifier>,
    main_key_down: bool,
    hotkey_active: bool,
}

impl HotkeyManager {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            paused: AtomicBool::new(false),
            state: Mutex::new(KeyState {
                modifiers_down: HashSet::new(),
                main_key_down: false,
                hotkey_active: false,
            }),
        })
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
        let mut st = self.state.lock().unwrap();
        st.modifiers_down.clear();
        st.main_key_down = false;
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
        let mgr = Arc::clone(self);
        std::thread::spawn(move || {
            let callback = move |event: Event| {
                if mgr.paused.load(Ordering::SeqCst) {
                    return;
                }
                let hk = config.get().hotkey;
                match event.event_type {
                    EventType::KeyPress(key) => {
                        if key == Key::Escape {
                            if pipeline.is_round_active() {
                                let mut st = mgr.state.lock().unwrap();
                                st.hotkey_active = false;
                                st.modifiers_down.clear();
                                st.main_key_down = false;
                                drop(st);
                                pipeline.cancel_current_round(app.clone());
                            }
                            return;
                        }

                        let mut should_start = false;
                        {
                            let mut st = mgr.state.lock().unwrap();
                            if let Some(m) = modifier_for_key(key) {
                                st.modifiers_down.insert(m);
                            } else if key_matches_name(key, &hk.key) {
                                st.main_key_down = true;
                            } else {
                                if !st.hotkey_active {
                                    st.modifiers_down.clear();
                                    st.main_key_down = false;
                                }
                                return;
                            }

                            if is_satisfied(&st, &hk.modifiers)
                                && !st.hotkey_active
                                && !pipeline.is_recording()
                            {
                                st.hotkey_active = true;
                                should_start = true;
                            }
                        }

                        if should_start {
                            pipeline.begin_recording(app.clone());
                        }
                    }
                    EventType::KeyRelease(key) => {
                        let mut should_stop = false;
                        {
                            let mut st = mgr.state.lock().unwrap();
                            if let Some(m) = modifier_for_key(key) {
                                st.modifiers_down.remove(&m);
                            }
                            if key_matches_name(key, &hk.key) {
                                st.main_key_down = false;
                            }
                            if st.hotkey_active && !is_satisfied(&st, &hk.modifiers) {
                                st.hotkey_active = false;
                                st.modifiers_down.clear();
                                st.main_key_down = false;
                                should_stop = true;
                            }
                        }

                        if should_stop {
                            pipeline.end_recording_and_process(app.clone());
                        }
                    }
                    _ => {}
                }
            };

            if let Err(err) = rdev::listen(callback) {
                eprintln!("[hotkey] rdev::listen failed: {err:?}");
            }
        });
    }
}

fn is_satisfied(st: &KeyState, required: &[HotkeyModifier]) -> bool {
    if !st.main_key_down || st.modifiers_down.len() != required.len() {
        return false;
    }
    required.iter().all(|m| st.modifiers_down.contains(m))
}

fn modifier_for_key(key: Key) -> Option<HotkeyModifier> {
    match key {
        Key::ControlLeft | Key::ControlRight => Some(HotkeyModifier::Ctrl),
        Key::Alt | Key::AltGr => Some(HotkeyModifier::Alt),
        Key::ShiftLeft | Key::ShiftRight => Some(HotkeyModifier::Shift),
        Key::MetaLeft | Key::MetaRight => Some(HotkeyModifier::Meta),
        _ => None,
    }
}

fn key_matches_name(key: Key, name: &str) -> bool {
    match name {
        "Slash" => key == Key::Slash,
        "Backslash" => key == Key::BackSlash,
        "Semicolon" => key == Key::SemiColon,
        "Quote" => key == Key::Quote,
        "Comma" => key == Key::Comma,
        "Period" => key == Key::Dot,
        "Minus" => key == Key::Minus,
        "Equal" => key == Key::Equal,
        "Backquote" => key == Key::BackQuote,
        "BracketLeft" => key == Key::LeftBracket,
        "BracketRight" => key == Key::RightBracket,
        "Space" => key == Key::Space,
        "A" | "KeyA" => key == Key::KeyA,
        "B" | "KeyB" => key == Key::KeyB,
        "C" | "KeyC" => key == Key::KeyC,
        "D" | "KeyD" => key == Key::KeyD,
        "E" | "KeyE" => key == Key::KeyE,
        "F" | "KeyF" => key == Key::KeyF,
        "G" | "KeyG" => key == Key::KeyG,
        "H" | "KeyH" => key == Key::KeyH,
        "I" | "KeyI" => key == Key::KeyI,
        "J" | "KeyJ" => key == Key::KeyJ,
        "K" | "KeyK" => key == Key::KeyK,
        "L" | "KeyL" => key == Key::KeyL,
        "M" | "KeyM" => key == Key::KeyM,
        "N" | "KeyN" => key == Key::KeyN,
        "O" | "KeyO" => key == Key::KeyO,
        "P" | "KeyP" => key == Key::KeyP,
        "Q" | "KeyQ" => key == Key::KeyQ,
        "R" | "KeyR" => key == Key::KeyR,
        "S" | "KeyS" => key == Key::KeyS,
        "T" | "KeyT" => key == Key::KeyT,
        "U" | "KeyU" => key == Key::KeyU,
        "V" | "KeyV" => key == Key::KeyV,
        "W" | "KeyW" => key == Key::KeyW,
        "X" | "KeyX" => key == Key::KeyX,
        "Y" | "KeyY" => key == Key::KeyY,
        "Z" | "KeyZ" => key == Key::KeyZ,
        "0" | "Digit0" => key == Key::Num0,
        "1" | "Digit1" => key == Key::Num1,
        "2" | "Digit2" => key == Key::Num2,
        "3" | "Digit3" => key == Key::Num3,
        "4" | "Digit4" => key == Key::Num4,
        "5" | "Digit5" => key == Key::Num5,
        "6" | "Digit6" => key == Key::Num6,
        "7" | "Digit7" => key == Key::Num7,
        "8" | "Digit8" => key == Key::Num8,
        "9" | "Digit9" => key == Key::Num9,
        "F1" => key == Key::F1,
        "F2" => key == Key::F2,
        "F3" => key == Key::F3,
        "F4" => key == Key::F4,
        "F5" => key == Key::F5,
        "F6" => key == Key::F6,
        "F7" => key == Key::F7,
        "F8" => key == Key::F8,
        "F9" => key == Key::F9,
        "F10" => key == Key::F10,
        "F11" => key == Key::F11,
        "F12" => key == Key::F12,
        _ => false,
    }
}
