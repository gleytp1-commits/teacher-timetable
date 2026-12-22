#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod solver;
mod storage;
use solver::*;
use storage::*;
use tauri::{Manager, WindowEvent};
use tauri_plugin_opener::OpenerExt;

struct Smoke(Option<tempfile::TempDir>);
#[tauri::command]
fn smoke_mode(state: tauri::State<Smoke>) -> bool {
    state.0.is_some()
}
#[tauri::command]
fn smoke_result(app: tauri::AppHandle, state: tauri::State<Smoke>, success: bool, detail: String) {
    if state.0.is_some() {
        println!("Tauri smoke: {detail}");
        app.exit(if success { 0 } else { 1 });
    }
}
#[tauri::command]
fn open_data_folder(app: tauri::AppHandle, store: tauri::State<Store>) -> Result<(), String> {
    app.opener()
        .open_path(store.0.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn signed_updates() -> bool {
    option_env!("TIMETABLE_PUBLIC_KEY").is_some_and(|s| !s.trim().is_empty())
}
fn main() {
    let smoke = std::env::args().any(|a| a == "--smoke-test-ui");
    let mut builder = tauri::Builder::default();
    if !smoke {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }));
    }
    if let Some(key) = option_env!("TIMETABLE_PUBLIC_KEY").filter(|s| !s.trim().is_empty()) {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().pubkey(key).build());
    }
    builder
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Solver::default())
        .setup(move |app| {
            let temp = if smoke {
                Some(tempfile::tempdir()?)
            } else {
                None
            };
            let root = match &temp {
                Some(t) => t.path().to_owned(),
                None => app.path().app_data_dir()?,
            };
            let store = Store::new(app.handle(), root, smoke).map_err(std::io::Error::other)?;
            app.manage(store);
            app.manage(Smoke(temp));
            if smoke {
                use tauri_plugin_fs::FsExt;
                app.fs_scope()
                    .allow_directory(&app.state::<Store>().0, true)?;
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(90));
                    handle.exit(2);
                });
            } else if let Some(win) = app.get_webview_window("main") {
                win.show()?;
            }
            Ok(())
        })
        .on_window_event(|win, event| {
            if let WindowEvent::Destroyed = event {
                win.state::<Solver>().cancel();
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            read_database,
            save_database,
            backups,
            create_backup,
            delete_backup,
            open_data_folder,
            solve,
            stop_solver,
            smoke_mode,
            smoke_result,
            signed_updates
        ])
        .run(tauri::generate_context!())
        .expect("Could not start Teacher Timetable");
}
