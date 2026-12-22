use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager, State};
use tempfile::NamedTempFile;

pub struct Store(pub PathBuf);

fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn validate(path: &Path) -> Result<(), String> {
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(error)?;
    db.execute_batch("PRAGMA trusted_schema=OFF;")
        .map_err(error)?;
    let ok: String = db
        .query_row("PRAGMA quick_check", [], |r| r.get(0))
        .map_err(error)?;
    if ok != "ok" {
        return Err(ok);
    }
    for table in [
        "teachers",
        "subjects",
        "classrooms",
        "timetable_entries",
        "academic_years",
        "semesters",
        "settings",
        "time_slots",
    ] {
        let found: bool = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1)",
                [table],
                |r| r.get(0),
            )
            .map_err(error)?;
        if !found {
            return Err(format!("Invalid timetable database: {table}"));
        }
    }
    Ok(())
}

fn atomic_db(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let dir = path.parent().ok_or("Invalid data directory")?;
    fs::create_dir_all(dir).map_err(error)?;
    let mut stage = NamedTempFile::new_in(dir).map_err(error)?;
    stage.write_all(bytes).map_err(error)?;
    stage.as_file().sync_all().map_err(error)?;
    validate(stage.path())?;
    stage.persist(path).map_err(error)?;
    Ok(())
}
impl Store {
    pub fn new(app: &AppHandle, root: PathBuf, smoke: bool) -> Result<Self, String> {
        let store = Self(root);
        fs::create_dir_all(store.dir()).map_err(error)?;
        if !smoke && !store.file().exists() {
            let roaming = app.path().data_dir().map_err(error)?;
            let mut candidates = Vec::new();
            for name in ["Teacher Timetable", "teacher-timetable"] {
                let file = roaming.join(name).join("data/teacher-timetable.db");
                if file.try_exists().map_err(error)? {
                    candidates.push(file);
                }
            }
            candidates.sort_by_key(|p| fs::metadata(p).and_then(|m| m.modified()).ok());
            if let Some(old) = candidates.last() {
                validate(old)?;
                let bytes = fs::read(old).map_err(error)?;
                atomic_db(&store.dir().join("migration-original.db"), &bytes)?;
                atomic_db(&store.file(), &bytes)?;
            }
        }
        Ok(store)
    }
    fn file(&self) -> PathBuf {
        self.0.join("data/teacher-timetable.db")
    }
    fn dir(&self) -> PathBuf {
        self.0.join("backups")
    }
    fn backup_path(&self, name: &str) -> Result<PathBuf, String> {
        if !name.ends_with(".db") || name.contains(['/', '\\', ':']) {
            return Err("Invalid backup".into());
        }
        let p = self.dir().join(name);
        if p.is_symlink() {
            return Err("Invalid backup link".into());
        }
        Ok(p)
    }
    fn list(&self) -> Result<Vec<Value>, String> {
        let mut rows = vec![];
        for item in fs::read_dir(self.dir()).map_err(error)? {
            let file = item.map_err(error)?;
            let name = file.file_name().to_string_lossy().into_owned();
            if !name.ends_with(".db") || !file.file_type().map_err(error)?.is_file() {
                continue;
            }
            let meta = file.metadata().map_err(error)?;
            let date: chrono::DateTime<chrono::Utc> = meta.modified().map_err(error)?.into();
            rows.push(json!({"fileName":name,"filePath":file.path(),"sizeBytes":meta.len(),"createdAt":date.to_rfc3339(),"reason":name.split('_').next().unwrap_or("manual")}));
        }
        rows.sort_by(|a, b| b["createdAt"].as_str().cmp(&a["createdAt"].as_str()));
        Ok(rows)
    }
}
#[tauri::command]
pub fn app_info(app: AppHandle, store: State<Store>) -> Value {
    json!({"dbPath":store.file(),"userDataPath":store.0,"platform":"win32","version":app.package_info().version.to_string()})
}
#[tauri::command]
pub fn read_database(
    store: State<Store>,
    name: Option<String>,
) -> Result<tauri::ipc::Response, String> {
    let file = match name {
        Some(n) => store.backup_path(&n)?,
        None => store.file(),
    };
    if file == store.file() && !file.try_exists().map_err(error)? {
        return Ok(tauri::ipc::Response::new(Vec::<u8>::new()));
    }
    validate(&file)?;
    Ok(tauri::ipc::Response::new(fs::read(file).map_err(error)?))
}
#[tauri::command]
pub fn save_database(store: State<Store>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => atomic_db(&store.file(), bytes),
        _ => Err("Expected SQLite bytes".into()),
    }
}
#[tauri::command]
pub fn backups(store: State<Store>) -> Result<Vec<Value>, String> {
    store.list()
}
#[tauri::command]
pub fn create_backup(store: State<Store>, reason: String, limit: usize) -> Result<Value, String> {
    let reason: String = reason
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(40)
        .collect();
    let name = format!(
        "{}_{}.db",
        reason,
        chrono::Utc::now().format("%Y%m%dT%H%M%S%f")
    );
    atomic_db(
        &store.backup_path(&name)?,
        &fs::read(store.file()).map_err(error)?,
    )?;
    let rows = store.list()?;
    let result = rows
        .iter()
        .find(|r| r["fileName"] == name)
        .ok_or("Missing backup")?
        .clone();
    for row in rows
        .iter()
        .filter(|r| r["fileName"] != "migration-original.db")
        .skip(limit.clamp(1, 100))
    {
        if let Some(old) = row["fileName"].as_str() {
            if old != name {
                let _ = fs::remove_file(store.backup_path(old)?);
            }
        }
    }
    Ok(result)
}
#[tauri::command]
pub fn delete_backup(store: State<Store>, name: String) -> Result<(), String> {
    fs::remove_file(store.backup_path(&name)?).map_err(error)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_database_cannot_replace_previous_file() {
        let d = tempfile::tempdir().unwrap();
        let store = Store(d.path().to_owned());
        let path = d.path().join("test.db");
        fs::write(&path, b"original").unwrap();
        assert!(atomic_db(&path, b"bad").is_err());
        assert_eq!(fs::read(path).unwrap(), b"original");
        assert!(store.backup_path("../out.db").is_err());
        assert!(store.backup_path("C:\\out.db").is_err());
    }
}
