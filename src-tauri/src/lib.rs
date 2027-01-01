mod asr;
mod audio;
mod config;
mod history;
mod hotkey;
mod llm;
mod notify;
mod paste;
mod permissions;
mod pipeline;
mod types;

use std::path::PathBuf;
use std::sync::Arc;

use serde_json::Value;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, State, WindowEvent};

use crate::asr::TinyAsrEngine;
use crate::config::ConfigStore;
use crate::history::HistoryStore;
use crate::hotkey::HotkeyManager;
use crate::pipeline::PipelineController;
use crate::types::{AppConfig, HistoryEntry, LlmModelsResult, PermissionsStatus, TinyAsrStatus};

struct AppState {
    config: Arc<ConfigStore>,
    history: Arc<HistoryStore>,
    asr: Arc<TinyAsrEngine>,
    hotkey: Arc<HotkeyManager>,
}

#[tauri::command]
fn config_get(state: State<AppState>) -> AppConfig {
    state.config.get()
}

#[tauri::command]
fn config_set(state: State<AppState>, partial: Value) -> AppConfig {
    state.config.update(partial)
}

#[tauri::command]
fn history_list(state: State<AppState>) -> Vec<HistoryEntry> {
    state.history.list()
}

#[tauri::command]
fn history_delete(state: State<AppState>, id: String) -> Vec<HistoryEntry> {
    state.history.delete(&id)
}

#[tauri::command]
fn history_clear(state: State<AppState>) -> Vec<HistoryEntry> {
    state.history.clear()
}

#[tauri::command]
fn permissions_check() -> PermissionsStatus {
    permissions::check_permissions()
}

#[tauri::command]
fn permissions_request_accessibility() -> PermissionsStatus {
    permissions::request_accessibility_access()
}

#[tauri::command]
fn permissions_request_microphone() -> PermissionsStatus {
    permissions::request_microphone_access()
}

#[tauri::command]
fn app_relaunch(app: AppHandle) {
    app.restart();
}

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
async fn llm_list_models(api_base: String, api_key: String) -> LlmModelsResult {
    llm::list_models(&api_base, &api_key).await
}

#[tauri::command]
fn hotkey_pause(state: State<AppState>) {
    state.hotkey.pause();
}

#[tauri::command]
fn hotkey_resume(state: State<AppState>) {
    state.hotkey.resume();
}

#[tauri::command]
async fn paste_text(text: String) -> bool {
    tokio::task::spawn_blocking(move || paste::paste_to_cursor(&text))
        .await
        .unwrap_or(false)
}

#[tauri::command]
fn tinyasr_status(state: State<AppState>) -> TinyAsrStatus {
    state.asr.status()
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn resolve_model_paths(app: &AppHandle) -> (PathBuf, PathBuf) {
    if let Ok(res_dir) = app.path().resource_dir() {
        let model = res_dir.join("models").join("zh.tzf");
        let vad = res_dir.join("models").join("silero_vad.onnx");
        if model.exists() && vad.exists() {
            return (model, vad);
        }
    }
    // Dev fallback to repo vendor/tinyasr/models/
    let dev_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("vendor")
        .join("tinyasr")
        .join("models");
    (dev_dir.join("zh.tzf"), dev_dir.join("silero_vad.onnx"))
}

fn position_caption_window(app: &AppHandle) {
    let Some(win) = app.get_webview_window("caption") else {
        return;
    };
    let _ = win.set_ignore_cursor_events(true);
    let _ = win.set_always_on_top(true);

    if let Ok(Some(monitor)) = win.primary_monitor() {
        let scale = monitor.scale_factor();
        let size = monitor.size();
        let width_logical = size.width as f64 / scale;
        let height_logical = size.height as f64 / scale;
        let cap_w = (width_logical * 0.7).round().max(460.0);
        let cap_h = 88.0;
        let x = ((width_logical - cap_w) / 2.0).round();
        let y = (height_logical - cap_h - 104.0).round();
        let _ = win.set_size(LogicalSize::new(cap_w, cap_h));
        let _ = win.set_position(LogicalPosition::new(x, y));
    }
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "打开设置", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出飞鸟速记", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("飞鸟速记")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Ok(res_dir) = app.path().resource_dir() {
        let icon_dir = res_dir.join("icons");
        let icon_path = [
            icon_dir.join("trayIconTemplate@2x.png"),
            icon_dir.join("trayIconTemplate.png"),
        ]
        .into_iter()
        .find(|p| p.exists());
        if let Some(path) = icon_path {
            if let Ok(img) = tauri::image::Image::from_path(path) {
                builder = builder.icon(img).icon_as_template(true);
            }
        }
    }

    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            permissions::capture_launch_permissions();

            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let config = Arc::new(ConfigStore::load(data_dir.clone()));
            let history = Arc::new(HistoryStore::load(data_dir));
            let asr = TinyAsrEngine::new();
            let hotkey = HotkeyManager::new();
            let pipeline =
                PipelineController::new(Arc::clone(&asr), Arc::clone(&config), Arc::clone(&history));

            let (model_path, vad_path) = resolve_model_paths(app.handle());
            asr.load_models(model_path, vad_path);

            position_caption_window(app.handle());
            let _ = setup_tray(app.handle());

            if permissions::is_accessibility_trusted() {
                hotkey.start(app.handle().clone(), Arc::clone(&config), pipeline);
            }

            if let Some(main_win) = app.get_webview_window("main") {
                let win_clone = main_win.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                });
            }

            app.manage(AppState {
                config,
                history,
                asr,
                hotkey,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            config_get,
            config_set,
            history_list,
            history_delete,
            history_clear,
            permissions_check,
            permissions_request_accessibility,
            permissions_request_microphone,
            app_relaunch,
            app_version,
            llm_list_models,
            hotkey_pause,
            hotkey_resume,
            paste_text,
            tinyasr_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
