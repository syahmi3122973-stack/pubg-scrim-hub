use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use serde::{Deserialize, Serialize};

pub const SIDECAR_URL: &str = "http://127.0.0.1:4178";

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SidecarStatus {
    pub running: bool,
    pub healthy: bool,
    pub url: String,
    pub pid: Option<u32>,
    pub python_path: Option<String>,
    pub script_path: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Clone, Default)]
pub struct SidecarManager {
    inner: Arc<Mutex<SidecarInner>>,
}

#[derive(Default)]
struct SidecarInner {
    child: Option<Child>,
    python_path: Option<String>,
    script_path: Option<String>,
    last_error: Option<String>,
}

impl SidecarManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn resolve_python_binary(app_data_dir: &Path) -> Option<String> {
        let mut candidates: Vec<PathBuf> = vec![app_data_dir.join("venv").join("Scripts").join("python.exe")];
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                candidates.push(dir.join("venv").join("Scripts").join("python.exe"));
                candidates.push(dir.join("python").join("python.exe"));
            }
        }
        for cand in candidates {
            if cand.is_file() {
                return Some(cand.to_string_lossy().to_string());
            }
        }

        for cmd_name in ["python", "py"] {
            let mut cmd = Command::new(cmd_name);
            cmd.arg("--version")
                .stdout(Stdio::null())
                .stderr(Stdio::null());
            #[cfg(target_os = "windows")]
            cmd.creation_flags(CREATE_NO_WINDOW);
            if let Ok(status) = cmd.status() {
                if status.success() {
                    return Some(cmd_name.to_string());
                }
            }
        }
        None
    }

    pub fn resolve_script_path() -> Option<PathBuf> {
        let mut candidates = Vec::new();
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                candidates.push(dir.join("scripts").join("ign-ocr-sidecar.py"));
                candidates.push(dir.join("resources").join("scripts").join("ign-ocr-sidecar.py"));
            }
        }
        if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
            candidates.push(root.join("scripts").join("ign-ocr-sidecar.py"));
        }
        candidates.into_iter().find(|p| p.is_file())
    }

    pub fn start(&self, app_data_dir: &Path) {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(_) => return,
        };

        // Already alive? Skip duplicate spawn
        if let Some(child) = guard.child.as_mut() {
            if let Ok(None) = child.try_wait() {
                return;
            }
            guard.child = None;
        }

        let Some(python_bin) = Self::resolve_python_binary(app_data_dir) else {
            guard.python_path = None;
            guard.last_error = Some("Python tidak ditemui (pasang Python 3 + rapidocr_onnxruntime)".to_string());
            return;
        };
        let Some(script) = Self::resolve_script_path() else {
            guard.python_path = Some(python_bin);
            guard.script_path = None;
            guard.last_error = Some("Fail scripts/ign-ocr-sidecar.py tidak ditemui".to_string());
            return;
        };

        guard.python_path = Some(python_bin.clone());
        guard.script_path = Some(script.to_string_lossy().to_string());

        let mut cmd = Command::new(&python_bin);
        cmd.arg(&script)
            .env("PYTHONUNBUFFERED", "1")
            .env("PYTHONIOENCODING", "utf-8")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        match cmd.spawn() {
            Ok(child) => {
                guard.child = Some(child);
                guard.last_error = None;
            }
            Err(err) => {
                guard.last_error = Some(format!("Gagal hidupkan sidecar RapidOCR: {err}"));
            }
        }
    }

    pub fn stop(&self) {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        if let Some(mut child) = guard.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    pub fn restart(&self, app_data_dir: &Path) {
        self.stop();
        self.start(app_data_dir);
    }

    pub async fn status(&self) -> SidecarStatus {
        let (running, pid, python_path, script_path, last_error) = {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(_) => {
                    return SidecarStatus {
                        running: false,
                        healthy: false,
                        url: SIDECAR_URL.to_string(),
                        pid: None,
                        python_path: None,
                        script_path: None,
                        last_error: Some("Sidecar mutex poisoned".to_string()),
                    };
                }
            };
            let mut alive_pid = None;
            if let Some(child) = guard.child.as_mut() {
                match child.try_wait() {
                    Ok(None) => alive_pid = Some(child.id()),
                    _ => {
                        guard.child = None;
                    }
                }
            }
            (
                alive_pid.is_some(),
                alive_pid,
                guard.python_path.clone(),
                guard.script_path.clone(),
                guard.last_error.clone(),
            )
        };

        let healthy = match reqwest::Client::builder()
            .timeout(Duration::from_millis(1200))
            .build()
        {
            Ok(client) => client
                .get(format!("{SIDECAR_URL}/health"))
                .send()
                .await
                .map(|r| r.status().is_success())
                .unwrap_or(false),
            Err(_) => false,
        };

        SidecarStatus {
            running: running || healthy,
            healthy,
            url: SIDECAR_URL.to_string(),
            pid,
            python_path,
            script_path,
            last_error,
        }
    }
}
