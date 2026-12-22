use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Read, Write},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State};
#[derive(Default, Clone)]
pub struct Solver(Arc<Mutex<Option<Child>>>);
impl Solver {
    pub fn cancel(&self) -> bool {
        self.0
            .lock()
            .unwrap()
            .as_mut()
            .is_some_and(|child| child.kill().is_ok())
    }
}
#[tauri::command]
pub fn stop_solver(state: State<Solver>) -> bool {
    state.cancel()
}
#[tauri::command]
pub async fn solve(
    app: AppHandle,
    state: State<'_, Solver>,
    input: Value,
) -> Result<Value, String> {
    let solver = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || run(app, solver, input))
        .await
        .map_err(|e| e.to_string())?
}
fn run(app: AppHandle, solver: Solver, input: Value) -> Result<Value, String> {
    let executable = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("solver/timetable-solver.exe");
    let mut cmd = Command::new(executable);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut guard = solver.0.lock().unwrap();
    if guard.is_some() {
        return Err("กำลังจัดตารางอยู่".into());
    }
    let mut child = cmd
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let mut stdout = child.stdout.take().unwrap();
    *guard = Some(child);
    drop(guard);
    let progress = thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if let Ok(event) = serde_json::from_str::<Value>(&line) {
                if event["type"] == "progress" {
                    let _ = app.emit("solver-progress", event);
                }
            }
        }
    });
    let out = thread::spawn(move || {
        let mut bytes = vec![];
        stdout.read_to_end(&mut bytes).map(|_| bytes)
    });
    let request = stdin.write_all(input.to_string().as_bytes());
    drop(stdin);
    let status = loop {
        let mut slot = solver.0.lock().unwrap();
        match slot.as_mut().unwrap().try_wait() {
            Ok(Some(code)) => {
                slot.take();
                break code;
            }
            Err(e) => {
                if let Some(mut job) = slot.take() {
                    let _ = job.kill();
                    let _ = job.wait();
                }
                return Err(e.to_string());
            }
            Ok(None) => {}
        }
        drop(slot);
        thread::sleep(Duration::from_millis(50));
    };
    let _ = progress.join();
    let bytes = out
        .join()
        .map_err(|_| "Solver reader failed")?
        .map_err(|e| e.to_string())?;
    if status.code() == Some(1) && bytes.is_empty() {
        return Ok(json!({"status":"stopped","message":"หยุดการคำนวณแล้ว","solutions":[]}));
    }
    request.map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(|e| format!("Solver {status}: {e}"))
}
