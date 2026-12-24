use std::io::{BufRead, BufReader, Write};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use image::RgbaImage;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::{Mutex, RwLock};
use tokio::task::JoinHandle;

use crate::broadcast::capture::capture_window_rgba;
use crate::broadcast::db::AdbScrollProfileRow;
use crate::broadcast::server::BroadcastServerState;
use crate::broadcast::vision::{
    apply_y_autosnap_to_roi, compute_border_diff_pct, detect_mid_y_autosnap, ScoreboardRoiConfig,
    YAutoSnapResult,
};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SweepState {
    Idle,
    Scrolling,
    WaitingSettle,
    CheckFreeze,
    Capturing,
    Merging,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ScrollAnchor {
    Top,
    Mid,
    Bottom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SchedulerGear {
    Gear1FullSweep,
    Gear2SplitEndgame,
    Gear3ZoneLock,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdbDeviceItem {
    pub serial: String,
    pub state: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdbSchedulerStatus {
    pub adb_available: bool,
    pub adb_path: String,
    pub target_serial: String,
    pub connected: bool,
    pub persistent_shell_alive: bool,
    pub devices: Vec<AdbDeviceItem>,
    pub sweep_state: SweepState,
    pub current_anchor: Option<ScrollAnchor>,
    pub scheduler_running: bool,
    pub active_window_id: Option<u32>,
    pub teams_alive: i32,
    pub endgame_locked: bool,
    pub bottom_dip_pending: bool,
    pub border_diff_pct: f32,
    pub sweep_count: u64,
    pub last_auto_snap: Option<YAutoSnapResult>,
    pub last_scroll_correction_px: Option<i32>,
    pub learned_mid_drag_y_end: i32,
    pub active_gear: SchedulerGear,
    pub zone_radar: Option<crate::broadcast::state::ZoneRadarSnapshot>,
    pub last_error: Option<String>,
}

impl Default for AdbSchedulerStatus {
    fn default() -> Self {
        Self {
            adb_available: false,
            adb_path: String::new(),
            target_serial: "127.0.0.1:5555".to_string(),
            connected: false,
            persistent_shell_alive: false,
            devices: Vec::new(),
            sweep_state: SweepState::Idle,
            current_anchor: None,
            scheduler_running: false,
            active_window_id: None,
            teams_alive: 20,
            endgame_locked: false,
            bottom_dip_pending: false,
            border_diff_pct: 0.0,
            sweep_count: 0,
            last_auto_snap: None,
            last_scroll_correction_px: None,
            learned_mid_drag_y_end: 240,
            active_gear: SchedulerGear::Gear1FullSweep,
            zone_radar: None,
            last_error: None,
        }
    }
}

pub fn resolve_adb_binary() -> Option<String> {
    let local_app = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let mut candidates = Vec::new();
    if !local_app.is_empty() {
        candidates.push(format!("{local_app}\\Android\\Sdk\\platform-tools\\adb.exe"));
    }
    candidates.extend(
        [
            r"D:\TxGameAssistant\ui\adb.exe",
            r"D:\Program Files\TxGameAssistant\ui\adb.exe",
            r"C:\Program Files\TxGameAssistant\ui\adb.exe",
            r"C:\Program Files (x86)\TxGameAssistant\ui\adb.exe",
            r"C:\TxGameAssistant\ui\adb.exe",
            r"C:\Program Files\BlueStacks_nxt\HD-Adb.exe",
            r"C:\Program Files (x86)\BlueStacks_nxt\HD-Adb.exe",
            r"C:\ProgramData\BlueStacks_nxt\HD-Adb.exe",
            r"D:\Program Files\BlueStacks_nxt\HD-Adb.exe",
        ]
        .iter()
        .map(|s| (*s).to_string()),
    );
    for p in candidates {
        if Path::new(&p).exists() {
            return Some(p);
        }
    }
    if run_oneshot_adb("adb", &["version"]).0 == 0 {
        return Some("adb".to_string());
    }
    None
}

fn run_oneshot_adb(adb_bin: &str, args: &[&str]) -> (i32, String) {
    let mut cmd = Command::new(adb_bin);
    cmd.args(args);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    match cmd.output() {
        Ok(out) => {
            let code = out.status.code().unwrap_or(1);
            let txt = format!(
                "{}\n{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            )
            .trim()
            .to_string();
            (code, txt)
        }
        Err(e) => (1, e.to_string()),
    }
}

pub fn list_adb_devices(adb_bin: &str) -> Vec<AdbDeviceItem> {
    let (code, text) = run_oneshot_adb(adb_bin, &["devices"]);
    if code != 0 {
        return Vec::new();
    }
    let mut out = Vec::new();
    for line in text.lines().skip(1) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if let (Some(serial), Some(state)) = (parts.next(), parts.next()) {
            out.push(AdbDeviceItem {
                serial: serial.to_string(),
                state: state.to_string(),
            });
        }
    }
    out
}

pub struct PersistentAdbShell {
    adb_bin: String,
    serial: String,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
}

impl PersistentAdbShell {
    pub fn new() -> Self {
        Self {
            adb_bin: resolve_adb_binary().unwrap_or_default(),
            serial: "127.0.0.1:5555".to_string(),
            child: None,
            stdin: None,
        }
    }

    pub fn adb_bin(&self) -> &str {
        &self.adb_bin
    }

    pub fn serial(&self) -> &str {
        &self.serial
    }

    pub fn is_shell_alive(&mut self) -> bool {
        let Some(child) = self.child.as_mut() else {
            return false;
        };
        match child.try_wait() {
            Ok(None) => self.stdin.is_some(),
            _ => {
                self.close_shell();
                false
            }
        }
    }

    pub fn close_shell(&mut self) {
        self.stdin = None;
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    pub fn connect_and_open_shell(&mut self, target_serial: &str) -> Result<Vec<AdbDeviceItem>, String> {
        if self.adb_bin.is_empty() {
            self.adb_bin = resolve_adb_binary().unwrap_or_default();
        }
        if self.adb_bin.is_empty() {
            return Err("adb.exe tidak ditemui (hidupkan GameLoop atau pasang Platform Tools).".to_string());
        }

        let clean_target = if target_serial.trim().is_empty() {
            "127.0.0.1:5555"
        } else {
            target_serial.trim()
        };
        if clean_target.contains(':') {
            let _ = run_oneshot_adb(&self.adb_bin, &["connect", clean_target]);
        }

        let devices = list_adb_devices(&self.adb_bin);
        let online_serial = devices
            .iter()
            .find(|d| d.state == "device" && d.serial == clean_target)
            .or_else(|| devices.iter().find(|d| d.state == "device"))
            .map(|d| d.serial.clone())
            .ok_or_else(|| {
                format!(
                    "Peranti ADB '{clean_target}' belum berstatus 'device'. Semak tetapan ADB Debugging di GameLoop."
                )
            })?;

        self.spawn_persistent_shell(&online_serial)?;
        Ok(devices)
    }

    fn spawn_persistent_shell(&mut self, serial: &str) -> Result<(), String> {
        if self.adb_bin.is_empty() {
            self.adb_bin = resolve_adb_binary().unwrap_or_default();
        }
        if self.adb_bin.is_empty() {
            return Err("ADB binary tiada".to_string());
        }

        self.close_shell();
        self.serial = serial.to_string();

        let mut cmd = Command::new(&self.adb_bin);
        cmd.args(["-s", serial, "shell"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Gagal memulakan shell ADB kekal: {e}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Gagal mengambil stdin shell ADB".to_string())?;

        // Drain stdout/stderr on detached reader threads so OS pipe buffers never block swipes
        if let Some(stdout) = child.stdout.take() {
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for _ in reader.lines() {}
            });
        }
        if let Some(stderr) = child.stderr.take() {
            std::thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for _ in reader.lines() {}
            });
        }

        self.child = Some(child);
        self.stdin = Some(stdin);
        Ok(())
    }

    pub fn drop_and_recover_stale_socket(&mut self, target_serial: &str) -> Result<Vec<AdbDeviceItem>, String> {
        if self.adb_bin.is_empty() {
            self.adb_bin = resolve_adb_binary().unwrap_or_default();
        }
        if self.adb_bin.is_empty() {
            return Err("adb.exe tidak ditemui".to_string());
        }
        let clean_target = if target_serial.trim().is_empty() {
            self.serial.clone()
        } else {
            target_serial.trim().to_string()
        };
        self.close_shell();
        if clean_target.contains(':') {
            let _ = run_oneshot_adb(&self.adb_bin, &["disconnect", &clean_target]);
        }
        self.connect_and_open_shell(&clean_target)
    }

    pub fn send_swipe(
        &mut self,
        x: i32,
        y1: i32,
        x2: i32,
        y2: i32,
        duration_ms: i32,
    ) -> Result<(), String> {
        if !self.is_shell_alive() {
            let target = self.serial.clone();
            self.connect_and_open_shell(&target)?;
        }
        let line = format!(
            "input swipe {} {} {} {} {}\n",
            x,
            y1,
            x2,
            y2,
            duration_ms.clamp(80, 2500)
        );
        if let Some(stdin) = self.stdin.as_mut() {
            if stdin.write_all(line.as_bytes()).is_ok() && stdin.flush().is_ok() {
                return Ok(());
            }
        }
        // Broken pipe / stale socket recovery: disconnect -> reconnect persistent shell once and retry
        let target = self.serial.clone();
        self.drop_and_recover_stale_socket(&target)?;
        let stdin = self
            .stdin
            .as_mut()
            .ok_or_else(|| "Stdin shell ADB tiada selepas cubaan sambung semula".to_string())?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.flush())
            .map_err(|e| format!("Gagal tulis arahan swipe ke shell ADB kekal: {e}"))
    }
}

impl Drop for PersistentAdbShell {
    fn drop(&mut self) {
        self.close_shell();
    }
}

/// Modular scroll transport abstraction allowing ScrimHub to swap between
/// `PersistentAdbDriver` (default) and a future `ScrcpyControlDriver`
/// (control-only TCP socket: `video=false, audio=false, control=true`)
/// without changing the Adaptive Sweep Scheduler or Endgame Lock.
#[allow(dead_code)]
pub trait ScrollDriver: Send + Sync {
    fn driver_name(&self) -> &'static str;
    fn go_top(&mut self, profile: &AdbScrollProfileRow) -> Result<(), String>;
    fn go_mid(
        &mut self,
        profile: &AdbScrollProfileRow,
        y_start: i32,
        y_end: i32,
        duration_ms: i32,
    ) -> Result<(), String>;
    fn go_bottom(&mut self, profile: &AdbScrollProfileRow) -> Result<(), String>;
    fn health_check(&mut self, serial: &str) -> bool;
    fn reconnect(&mut self, serial: &str) -> Result<(), String>;
}

/// Default production scroll driver backed by a single persistent `adb -s <serial> shell`
/// process with automatic stale-socket self-recovery (`adb disconnect -> connect`).
#[allow(dead_code)]
pub struct PersistentAdbDriver {
    shell: Arc<Mutex<PersistentAdbShell>>,
}

#[allow(dead_code)]
impl PersistentAdbDriver {
    pub fn new(shell: Arc<Mutex<PersistentAdbShell>>) -> Self {
        Self { shell }
    }
}

impl ScrollDriver for PersistentAdbDriver {
    fn driver_name(&self) -> &'static str {
        "ADB"
    }

    fn go_top(&mut self, profile: &AdbScrollProfileRow) -> Result<(), String> {
        let mut sh = self.shell.blocking_lock();
        if !self.health_check_inner(&mut sh, &profile.adb_serial) {
            sh.drop_and_recover_stale_socket(&profile.adb_serial)?;
        }
        sh.send_swipe(
            profile.swipe_x,
            profile.top_fling_y_start,
            profile.swipe_x,
            profile.top_fling_y_end,
            140,
        )
    }

    fn go_mid(
        &mut self,
        profile: &AdbScrollProfileRow,
        y_start: i32,
        y_end: i32,
        duration_ms: i32,
    ) -> Result<(), String> {
        let mut sh = self.shell.blocking_lock();
        if !self.health_check_inner(&mut sh, &profile.adb_serial) {
            sh.drop_and_recover_stale_socket(&profile.adb_serial)?;
        }
        sh.send_swipe(
            profile.swipe_x,
            y_start,
            profile.swipe_x,
            y_end,
            duration_ms.clamp(250, 1800),
        )
    }

    fn go_bottom(&mut self, profile: &AdbScrollProfileRow) -> Result<(), String> {
        let mut sh = self.shell.blocking_lock();
        if !self.health_check_inner(&mut sh, &profile.adb_serial) {
            sh.drop_and_recover_stale_socket(&profile.adb_serial)?;
        }
        sh.send_swipe(
            profile.swipe_x,
            profile.bottom_fling_y_start,
            profile.swipe_x,
            profile.bottom_fling_y_end,
            140,
        )
    }

    fn health_check(&mut self, serial: &str) -> bool {
        let mut sh = self.shell.blocking_lock();
        self.health_check_inner(&mut sh, serial)
    }

    fn reconnect(&mut self, serial: &str) -> Result<(), String> {
        let mut sh = self.shell.blocking_lock();
        sh.drop_and_recover_stale_socket(serial).map(|_| ())
    }
}

#[allow(dead_code)]
impl PersistentAdbDriver {
    fn health_check_inner(&self, sh: &mut PersistentAdbShell, serial: &str) -> bool {
        if !sh.is_shell_alive() {
            return false;
        }
        let bin = sh.adb_bin();
        if bin.is_empty() {
            return false;
        }
        let target = if serial.trim().is_empty() {
            sh.serial()
        } else {
            serial.trim()
        };
        list_adb_devices(bin)
            .iter()
            .any(|d| d.state == "device" && (d.serial == target || target.is_empty()))
    }
}

/// Future zero-inertia control-only `scrcpy` TCP socket driver (`video=false, audio=false, control=true`).
///
/// Protocol notes for drop-in enablement later:
/// - Forward port: `adb forward tcp:27183 localabstract:scrcpy_<scid>`
/// - Server launch: `CLASSPATH=/data/local/tmp/scrcpy-server.jar app_process / com.genymobile.scrcpy.Server <ver> video=false audio=false control=true`
/// - Control messages:
///   - `TYPE_INJECT_SCROLL_EVENT (3)` for deterministic `vscroll` ticks
///   - `TYPE_INJECT_TOUCH_EVENT (2)` (ACTION_DOWN/MOVE/UP) for zero-inertia drag to `MID`
#[allow(dead_code)]
pub struct ScrcpyControlDriver {
    pub tcp_addr: String,
    pub connected: bool,
}

#[allow(dead_code)]
impl ScrcpyControlDriver {
    pub fn new(tcp_addr: impl Into<String>) -> Self {
        Self {
            tcp_addr: tcp_addr.into(),
            connected: false,
        }
    }
}

impl ScrollDriver for ScrcpyControlDriver {
    fn driver_name(&self) -> &'static str {
        "SCRCPY"
    }

    fn go_top(&mut self, _profile: &AdbScrollProfileRow) -> Result<(), String> {
        Err(format!(
            "ScrcpyControlDriver ({}) ialah stub control-only — guna scrollDriver='ADB' buat masa ini.",
            self.tcp_addr
        ))
    }

    fn go_mid(
        &mut self,
        _profile: &AdbScrollProfileRow,
        _y_start: i32,
        _y_end: i32,
        _duration_ms: i32,
    ) -> Result<(), String> {
        Err(format!(
            "ScrcpyControlDriver ({}) ialah stub control-only — guna scrollDriver='ADB' buat masa ini.",
            self.tcp_addr
        ))
    }

    fn go_bottom(&mut self, _profile: &AdbScrollProfileRow) -> Result<(), String> {
        Err(format!(
            "ScrcpyControlDriver ({}) ialah stub control-only — guna scrollDriver='ADB' buat masa ini.",
            self.tcp_addr
        ))
    }

    fn health_check(&mut self, _serial: &str) -> bool {
        self.connected
    }

    fn reconnect(&mut self, _serial: &str) -> Result<(), String> {
        Err("ScrcpyControlDriver TCP handshake belum diaktifkan (video=false, audio=false, control=true).".to_string())
    }
}

#[derive(Debug, Clone)]
pub struct ActiveSchedulerContext {
    pub window_id: Option<u32>,
    pub roi: ScoreboardRoiConfig,
}

#[derive(Clone)]
pub struct AdbController {
    shell: Arc<Mutex<PersistentAdbShell>>,
    status: Arc<RwLock<AdbSchedulerStatus>>,
    active_ctx: Arc<RwLock<ActiveSchedulerContext>>,
    running_flag: Arc<AtomicBool>,
    endgame_locked_flag: Arc<AtomicBool>,
    teams_alive_atomic: Arc<AtomicI32>,
    bottom_dip_flag: Arc<AtomicBool>,
    sweep_counter: Arc<AtomicU64>,
    scheduler_handle: Arc<Mutex<Option<JoinHandle<()>>>>,
}

impl AdbController {
    pub fn new_with_roi(initial_serial: String, initial_roi: ScoreboardRoiConfig) -> Self {
        let adb_bin = resolve_adb_binary().unwrap_or_default();
        let status = AdbSchedulerStatus {
            adb_available: !adb_bin.is_empty(),
            adb_path: adb_bin,
            target_serial: if initial_serial.trim().is_empty() {
                "127.0.0.1:5555".to_string()
            } else {
                initial_serial
            },
            ..AdbSchedulerStatus::default()
        };
        Self {
            shell: Arc::new(Mutex::new(PersistentAdbShell::new())),
            status: Arc::new(RwLock::new(status)),
            active_ctx: Arc::new(RwLock::new(ActiveSchedulerContext {
                window_id: None,
                roi: initial_roi,
            })),
            running_flag: Arc::new(AtomicBool::new(false)),
            endgame_locked_flag: Arc::new(AtomicBool::new(false)),
            teams_alive_atomic: Arc::new(AtomicI32::new(20)),
            bottom_dip_flag: Arc::new(AtomicBool::new(false)),
            sweep_counter: Arc::new(AtomicU64::new(0)),
            scheduler_handle: Arc::new(Mutex::new(None)),
        }
    }

    pub async fn get_active_context(&self) -> ActiveSchedulerContext {
        self.active_ctx.read().await.clone()
    }

    pub async fn set_active_context(&self, window_id: Option<u32>, roi: ScoreboardRoiConfig) {
        {
            let mut ctx = self.active_ctx.write().await;
            ctx.window_id = window_id;
            ctx.roi = roi;
        }
        self.status.write().await.active_window_id = window_id;
    }

    pub async fn set_active_window_id(&self, window_id: Option<u32>) {
        self.active_ctx.write().await.window_id = window_id;
        self.status.write().await.active_window_id = window_id;
    }

    pub async fn set_active_roi(&self, roi: ScoreboardRoiConfig) {
        self.active_ctx.write().await.roi = roi;
    }

    async fn emit_telemetry(&self, server_state: &BroadcastServerState) {
        let snap = self.status.read().await.clone();
        let msg = json!({
            "type": "ADB_SCHEDULER_STATUS",
            "status": snap,
        })
        .to_string();
        let _ = server_state.tx.send(msg);
    }

    async fn set_sweep_state(&self, next: SweepState, server_state: &BroadcastServerState) {
        {
            let mut st = self.status.write().await;
            st.sweep_state = next;
        }
        self.emit_telemetry(server_state).await;
    }

    pub async fn get_status(&self) -> AdbSchedulerStatus {
        let (adb_path, shell_alive, devices, serial) = {
            let mut sh = self.shell.lock().await;
            let alive = sh.is_shell_alive();
            let bin = if sh.adb_bin().is_empty() {
                resolve_adb_binary().unwrap_or_default()
            } else {
                sh.adb_bin().to_string()
            };
            let devs = if bin.is_empty() {
                Vec::new()
            } else {
                list_adb_devices(&bin)
            };
            let cur_serial = sh.serial().to_string();
            (bin, alive, devs, cur_serial)
        };

        let mut st = self.status.write().await;
        st.adb_available = !adb_path.is_empty();
        st.adb_path = adb_path;
        st.persistent_shell_alive = shell_alive;
        st.connected = shell_alive || devices.iter().any(|d| d.state == "device");
        st.devices = devices;
        if !serial.is_empty() {
            st.target_serial = serial;
        }
        st.scheduler_running = self.running_flag.load(Ordering::Relaxed);
        st.teams_alive = self.teams_alive_atomic.load(Ordering::Relaxed);
        st.endgame_locked = self.endgame_locked_flag.load(Ordering::Relaxed);
        st.bottom_dip_pending = self.bottom_dip_flag.load(Ordering::Relaxed);
        st.sweep_count = self.sweep_counter.load(Ordering::Relaxed);
        st.clone()
    }

    pub async fn connect(&self, target: &str) -> Result<AdbSchedulerStatus, String> {
        let target_owned = target.trim().to_string();
        let res = {
            let mut sh = self.shell.lock().await;
            sh.connect_and_open_shell(&target_owned)
        };
        match res {
            Ok(_) => {
                {
                    let mut st = self.status.write().await;
                    st.last_error = None;
                }
                Ok(self.get_status().await)
            }
            Err(err) => {
                {
                    let mut st = self.status.write().await;
                    st.last_error = Some(err.clone());
                }
                Err(err)
            }
        }
    }

    async fn run_swipe(
        &self,
        serial: &str,
        x: i32,
        y1: i32,
        y2: i32,
        dur_ms: i32,
    ) -> Result<(), String> {
        let shell_arc = Arc::clone(&self.shell);
        let target = serial.to_string();
        tokio::task::spawn_blocking(move || {
            let mut guard = shell_arc.blocking_lock();
            if guard.serial() != target && !target.trim().is_empty() {
                let _ = guard.connect_and_open_shell(&target);
            }
            // Mid-match health check: recover stale offline socket automatically
            if !guard.adb_bin().is_empty() {
                let online = list_adb_devices(guard.adb_bin())
                    .iter()
                    .any(|d| d.state == "device" && (d.serial == target || target.is_empty()));
                if !online && !target.trim().is_empty() {
                    let _ = guard.drop_and_recover_stale_socket(&target);
                }
            }
            guard.send_swipe(x, y1, x, y2, dur_ms)
        })
        .await
        .map_err(|e| format!("ADB swipe task panicked: {e}"))?
    }

    async fn wait_settle_and_check_freeze(
        &self,
        settle_wait_ms: i32,
        window_id: Option<u32>,
        roi: &ScoreboardRoiConfig,
        server_state: &BroadcastServerState,
    ) -> Result<(Option<RgbaImage>, f32), String> {
        self.set_sweep_state(SweepState::WaitingSettle, server_state)
            .await;
        tokio::time::sleep(Duration::from_millis(settle_wait_ms.clamp(50, 1500) as u64)).await;

        self.set_sweep_state(SweepState::CheckFreeze, server_state)
            .await;

        let Some(win_id) = window_id else {
            // If offline/no live window attached yet, still pass settle cleanly without crash
            return Ok((None, 0.0));
        };

        let mut prev_frame = tokio::task::spawn_blocking(move || capture_window_rgba(win_id))
            .await
            .map_err(|e| format!("Capture freeze frame failed: {e}"))??;
        let mut last_diff = 100.0f32;

        for _attempt in 0..6 {
            tokio::time::sleep(Duration::from_millis(65)).await;
            let curr_frame = tokio::task::spawn_blocking(move || capture_window_rgba(win_id))
                .await
                .map_err(|e| format!("Capture freeze frame 2 failed: {e}"))??;
            last_diff = compute_border_diff_pct(&prev_frame, &curr_frame, roi);
            prev_frame = curr_frame;
            if last_diff < 1.0 {
                break;
            }
        }

        {
            let mut st = self.status.write().await;
            st.border_diff_pct = last_diff;
        }
        Ok((Some(prev_frame), last_diff))
    }

    /// Runs a synchronized step-and-shoot transition:
    /// IDLE -> SCROLLING -> WAITING_SETTLE -> CHECK_FREEZE -> CAPTURING -> MERGING.
    /// Guarantees `Mid` ALWAYS enters from `Top` using zero-fling slow drag + optional Dynamic Y Auto-Snap.
    pub async fn execute_anchor_step(
        &self,
        anchor: ScrollAnchor,
        profile: &AdbScrollProfileRow,
        window_id: Option<u32>,
        roi: &ScoreboardRoiConfig,
        server_state: &BroadcastServerState,
    ) -> Result<Option<Vec<u8>>, String> {
        let cur_anchor = self.status.read().await.current_anchor;
        let serial = if profile.adb_serial.trim().is_empty() {
            self.status.read().await.target_serial.clone()
        } else {
            profile.adb_serial.clone()
        };

        // Step 1: Ensure hard-wall ceiling TOP before executing slow MID drag
        if anchor == ScrollAnchor::Mid && cur_anchor != Some(ScrollAnchor::Top) {
            self.set_sweep_state(SweepState::Scrolling, server_state).await;
            self.run_swipe(
                &serial,
                profile.swipe_x,
                profile.top_fling_y_start,
                profile.top_fling_y_end,
                140,
            )
            .await?;
            tokio::time::sleep(Duration::from_millis(profile.settle_wait_ms.clamp(50, 1500) as u64)).await;
        }

        // Step 2: Issue target swipe via persistent stdin
        self.set_sweep_state(SweepState::Scrolling, server_state).await;
        match anchor {
            ScrollAnchor::Top => {
                self.run_swipe(
                    &serial,
                    profile.swipe_x,
                    profile.top_fling_y_start,
                    profile.top_fling_y_end,
                    140,
                )
                .await?;
            }
            ScrollAnchor::Mid => {
                self.run_swipe(
                    &serial,
                    profile.swipe_x,
                    profile.mid_drag_y_start,
                    profile.mid_drag_y_end,
                    profile.mid_drag_duration_ms.clamp(250, 1800),
                )
                .await?;
            }
            ScrollAnchor::Bottom => {
                self.run_swipe(
                    &serial,
                    profile.swipe_x,
                    profile.bottom_fling_y_start,
                    profile.bottom_fling_y_end,
                    140,
                )
                .await?;
            }
        }

        // Step 3: WAITING_SETTLE -> CHECK_FREEZE (<1% border diff gate)
        let (settled_frame, _) = self
            .wait_settle_and_check_freeze(profile.settle_wait_ms, window_id, roi, server_state)
            .await?;

        // Step 4: CAPTURING (+ MID Dynamic Y Auto-Snap)
        self.set_sweep_state(SweepState::Capturing, server_state).await;
        let (preview_bytes, maybe_frame, eff_roi) = if let Some(frame) = settled_frame {
            let eff_roi = if anchor == ScrollAnchor::Mid {
                let snap = detect_mid_y_autosnap(&frame, roi, profile.enable_y_autosnap);
                let mut learned_correction = None;
                let mut learned_y_end = profile.mid_drag_y_end;
                if snap.applied {
                    let mut updated_prof = profile.clone();
                    if let Some(corr_px) = learn_mid_drag_correction(&mut updated_prof, snap.delta_y, frame.height()) {
                        learned_correction = Some(corr_px);
                        learned_y_end = updated_prof.mid_drag_y_end;
                        let _ = server_state.db.save_adb_scroll_profile(&updated_prof);
                    }
                }
                let shifted = if snap.applied {
                    apply_y_autosnap_to_roi(roi, snap.delta_y)
                } else {
                    roi.clone()
                };
                {
                    let mut st = self.status.write().await;
                    st.last_auto_snap = Some(snap);
                    st.last_scroll_correction_px = learned_correction;
                    st.learned_mid_drag_y_end = learned_y_end;
                }
                shifted
            } else {
                roi.clone()
            };
            let bytes = server_state.cache_and_encode_frame(frame.clone()).await?;
            (Some(bytes), Some(frame), eff_roi)
        } else {
            (None, None, roi.clone())
        };

        // Step 5: MERGING -> run pure-Rust tract-onnx + PUBG Physics merge if model loaded
        self.set_sweep_state(SweepState::Merging, server_state).await;
        if let Some(frame) = maybe_frame {
            server_state
                .process_live_frame_and_broadcast(&frame, &eff_roi, Some(anchor))
                .await;
        }
        let next_cnt = self.sweep_counter.fetch_add(1, Ordering::Relaxed) + 1;
        {
            let mut st = self.status.write().await;
            st.current_anchor = Some(anchor);
            st.sweep_count = next_cnt;
            st.last_error = None;
        }
        self.set_sweep_state(SweepState::Idle, server_state).await;
        Ok(preview_bytes)
    }

    pub async fn update_live_teams_alive(
        &self,
        teams_alive: i32,
        slot_disappeared: bool,
        server_state: &BroadcastServerState,
    ) {
        let clamped = teams_alive.clamp(0, 32);
        let prev = self.teams_alive_atomic.swap(clamped, Ordering::Relaxed);
        if clamped <= 9 {
            self.endgame_locked_flag.store(true, Ordering::Relaxed);
        } else if (10..=18).contains(&clamped) && (clamped < prev || slot_disappeared) {
            self.bottom_dip_flag.store(true, Ordering::Relaxed);
        }
        {
            let mut st = self.status.write().await;
            st.teams_alive = clamped;
            st.endgame_locked = self.endgame_locked_flag.load(Ordering::Relaxed);
            st.bottom_dip_pending = self.bottom_dip_flag.load(Ordering::Relaxed);
        }
        self.emit_telemetry(server_state).await;
    }

    pub async fn stop_scheduler(&self, server_state: &BroadcastServerState) {
        self.running_flag.store(false, Ordering::Relaxed);
        if let Some(handle) = self.scheduler_handle.lock().await.take() {
            handle.abort();
        }
        {
            let mut st = self.status.write().await;
            st.scheduler_running = false;
            st.sweep_state = SweepState::Idle;
        }
        self.emit_telemetry(server_state).await;
    }

    pub async fn start_scheduler(
        &self,
        window_id: Option<u32>,
        teams_alive: i32,
        roi: ScoreboardRoiConfig,
        server_state: BroadcastServerState,
    ) -> Result<AdbSchedulerStatus, String> {
        self.stop_scheduler(&server_state).await;

        // Preserve active window_id & calibrated ROI across pause/resume toggles
        self.set_active_context(window_id, roi.clone()).await;

        let clamped_teams = teams_alive.clamp(0, 32);
        self.teams_alive_atomic.store(clamped_teams, Ordering::Relaxed);
        // Reset match lock when explicitly starting scheduler at > 9 teams; lock immediately if <= 9
        self.endgame_locked_flag
            .store(clamped_teams <= 9, Ordering::Relaxed);
        self.bottom_dip_flag.store(false, Ordering::Relaxed);
        self.running_flag.store(true, Ordering::Relaxed);

        let ctrl = self.clone();
        let handle = tokio::spawn(async move {
            let mut cycle_idx: usize = 0;
            while ctrl.running_flag.load(Ordering::Relaxed) {
                let profile = server_state
                    .db
                    .load_adb_scroll_profile(None)
                    .unwrap_or_default();
                let alive = ctrl.teams_alive_atomic.load(Ordering::Relaxed);
                let now_ms = crate::broadcast::state::now_epoch_ms();
                let plan = server_state
                    .match_state
                    .read()
                    .await
                    .compute_alive_zone_plan(now_ms);
                let (gear, gear_cadence_ms) =
                    select_scheduler_gear(plan.locked_anchor, plan.radar.skipped_mid, alive);
                {
                    let mut st = ctrl.status.write().await;
                    st.zone_radar = Some(plan.radar.clone());
                    st.active_gear = gear;
                    st.endgame_locked = plan.locked_anchor.is_some();
                }

                // True Single-Zone Lock: when all living squads fit on 1 screen (TOP, MID, or BOTTOM),
                // anchor permanently on THAT exact zone, stop all ADB scrolling, and capture at 150ms–300ms.
                if let Some(lock_anchor) = plan.locked_anchor {
                    ctrl.endgame_locked_flag.store(true, Ordering::Relaxed);
                    let cur_anchor = ctrl.status.read().await.current_anchor;
                    if cur_anchor != Some(lock_anchor) {
                        if let Err(err) = ctrl
                            .execute_anchor_step(
                                lock_anchor,
                                &profile,
                                window_id,
                                &roi,
                                &server_state,
                            )
                            .await
                        {
                            ctrl.status.write().await.last_error = Some(err);
                            ctrl.emit_telemetry(&server_state).await;
                        }
                    }

                    ctrl.set_sweep_state(SweepState::Capturing, &server_state).await;
                    let captured_opt = if let Some(win_id) = window_id {
                        match tokio::task::spawn_blocking(move || capture_window_rgba(win_id)).await {
                            Ok(Ok(img)) => {
                                let _ = server_state.cache_and_encode_frame(img.clone()).await;
                                Some(img)
                            }
                            Ok(Err(err)) => {
                                ctrl.status.write().await.last_error = Some(err);
                                None
                            }
                            Err(err) => {
                                ctrl.status.write().await.last_error = Some(err.to_string());
                                None
                            }
                        }
                    } else {
                        None
                    };
                    ctrl.set_sweep_state(SweepState::Merging, &server_state).await;
                    if let Some(img) = captured_opt {
                        server_state
                            .process_live_frame_and_broadcast(&img, &roi, Some(lock_anchor))
                            .await;
                    }
                    let cnt = ctrl.sweep_counter.fetch_add(1, Ordering::Relaxed) + 1;
                    {
                        let mut st = ctrl.status.write().await;
                        st.sweep_count = cnt;
                        st.endgame_locked = true;
                        st.scheduler_running = true;
                    }
                    ctrl.set_sweep_state(SweepState::Idle, &server_state).await;
                    // Gear 3: True Single-Zone Lock -> 0.10s (100ms) zero-scroll realtime capture
                    tokio::time::sleep(Duration::from_millis(gear_cadence_ms)).await;
                    continue;
                }

                // Multi-Zone Alive-Only Smart Cycle (e.g. [TOP, BOTTOM] skips dead MID completely!)
                ctrl.endgame_locked_flag.store(false, Ordering::Relaxed);
                let anchors = if plan.active_anchors.is_empty() {
                    vec![ScrollAnchor::Top]
                } else {
                    plan.active_anchors
                };
                let next_anchor = if let Some(hot) = plan.hot_anchor {
                    if cycle_idx % 2 == 0 { hot } else { anchors[cycle_idx % anchors.len()] }
                } else {
                    anchors[cycle_idx % anchors.len()]
                };
                cycle_idx = cycle_idx.wrapping_add(1);
                if cycle_idx % anchors.len() == 0 {
                    // If a full alive-zone sweep finished with no new kills matching a header drop,
                    // fold pending drop into non_kill_deaths (blue zone / fall / DC).
                    server_state.match_state.write().await.record_non_kill_death_if_idle();
                }

                if let Err(err) = ctrl
                    .execute_anchor_step(next_anchor, &profile, window_id, &roi, &server_state)
                    .await
                {
                    {
                        let mut st = ctrl.status.write().await;
                        st.last_error = Some(err);
                        st.sweep_state = SweepState::Idle;
                    }
                    ctrl.emit_telemetry(&server_state).await;
                    tokio::time::sleep(Duration::from_millis(500)).await;
                } else {
                    // If Remaining dropped with 0 kills on this screen, jump immediately to next alive zone!
                    let interrupted = server_state
                        .match_state
                        .read()
                        .await
                        .compute_alive_zone_plan(now_ms)
                        .radar
                        .last_header_interrupt;
                    tokio::time::sleep(Duration::from_millis(if interrupted {
                        10
                    } else {
                        gear_cadence_ms
                    }))
                    .await;
                }
            }
        });

        *self.scheduler_handle.lock().await = Some(handle);
        Ok(self.get_status().await)
    }
}

pub fn select_scheduler_gear(
    locked_anchor: Option<ScrollAnchor>,
    skipped_mid: bool,
    teams_alive: i32,
) -> (SchedulerGear, u64) {
    if locked_anchor.is_some() {
        // Gear 3: Single-Zone Lock (0.10s = 100ms zero-scroll realtime capture)
        (SchedulerGear::Gear3ZoneLock, 100)
    } else if skipped_mid || teams_alive <= 9 {
        // Gear 2: Split Endgame TOP <-> BOTTOM hard-wall fling (~1.0s cycle, 120ms cadence)
        (SchedulerGear::Gear2SplitEndgame, 120)
    } else {
        // Gear 1: Full sweep incl. MID slow drag (calm 250ms cadence to keep GameLoop/OBS smooth)
        (SchedulerGear::Gear1FullSweep, 250)
    }
}

pub fn learn_mid_drag_correction(
    profile: &mut AdbScrollProfileRow,
    delta_y_norm: f32,
    frame_h: u32,
) -> Option<i32> {
    // Deadband prevents micro-jitter oscillation once cards are cleanly framed
    if delta_y_norm.abs() <= 0.015 || frame_h == 0 {
        return None;
    }
    let error_px = delta_y_norm * (frame_h as f32);
    // Damped proportional step (0.70 gain) clamped cleanly so drag never flips direction or overshoots
    let corr_px = (error_px * 0.70).round().clamp(-180.0, 180.0) as i32;
    if corr_px == 0 {
        return None;
    }
    let max_end = (profile.mid_drag_y_start - 120).max(160);
    let next_end = (profile.mid_drag_y_end + corr_px).clamp(80, max_end);
    if next_end == profile.mid_drag_y_end {
        return None;
    }
    profile.mid_drag_y_end = next_end;
    Some(corr_px)
}

pub fn next_adaptive_anchor(
    teams_alive: i32,
    bottom_dip_triggered: bool,
    cycle_idx: &mut usize,
) -> ScrollAnchor {
    if teams_alive <= 9 {
        return ScrollAnchor::Top;
    }
    if teams_alive >= 19 {
        let seq = [ScrollAnchor::Top, ScrollAnchor::Mid, ScrollAnchor::Bottom];
        let a = seq[*cycle_idx % seq.len()];
        *cycle_idx = cycle_idx.wrapping_add(1);
        return a;
    }
    if bottom_dip_triggered {
        return ScrollAnchor::Bottom;
    }
    let seq = [ScrollAnchor::Top, ScrollAnchor::Mid];
    let a = seq[*cycle_idx % seq.len()];
    *cycle_idx = cycle_idx.wrapping_add(1);
    a
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adaptive_scheduler_cycles_match_alive_team_tiers() {
        let mut idx = 0;
        let full = [
            next_adaptive_anchor(20, false, &mut idx),
            next_adaptive_anchor(20, false, &mut idx),
            next_adaptive_anchor(20, false, &mut idx),
        ];
        assert_eq!(full, [ScrollAnchor::Top, ScrollAnchor::Mid, ScrollAnchor::Bottom]);

        let mut mid_idx = 0;
        assert_eq!(next_adaptive_anchor(14, false, &mut mid_idx), ScrollAnchor::Top);
        assert_eq!(next_adaptive_anchor(14, false, &mut mid_idx), ScrollAnchor::Mid);
        assert_eq!(next_adaptive_anchor(13, true, &mut mid_idx), ScrollAnchor::Bottom);
        assert_eq!(next_adaptive_anchor(13, false, &mut mid_idx), ScrollAnchor::Top);

        assert_eq!(next_adaptive_anchor(9, true, &mut mid_idx), ScrollAnchor::Top);
    }

    #[test]
    fn closed_loop_mid_drag_learner_adjusts_and_ignores_deadband() {
        let mut prof = AdbScrollProfileRow::default();
        prof.mid_drag_y_start = 820;
        prof.mid_drag_y_end = 240;

        // Inside deadband (<= 1.5% frame height) -> zero correction
        assert_eq!(learn_mid_drag_correction(&mut prof, 0.010, 1080), None);
        assert_eq!(prof.mid_drag_y_end, 240);

        // Overshoot/shifted UP (negative delta_y) -> relaxes drag end slightly toward start
        let corr = learn_mid_drag_correction(&mut prof, -0.06, 1080);
        assert!(corr.is_some_and(|c| c < 0));
        assert!(prof.mid_drag_y_end < 240);

        // Undershoot (positive delta_y) -> pulls drag end closer to start to scroll less next sweep
        let prev = prof.mid_drag_y_end;
        let corr2 = learn_mid_drag_correction(&mut prof, 0.08, 1080);
        assert!(corr2.is_some_and(|c| c > 0));
        assert!(prof.mid_drag_y_end > prev);
    }

    #[test]
    fn adaptive_three_gear_selects_expected_cadence() {
        assert_eq!(
            select_scheduler_gear(Some(ScrollAnchor::Bottom), true, 4),
            (SchedulerGear::Gear3ZoneLock, 100)
        );
        assert_eq!(
            select_scheduler_gear(None, true, 5),
            (SchedulerGear::Gear2SplitEndgame, 120)
        );
        assert_eq!(
            select_scheduler_gear(None, false, 18),
            (SchedulerGear::Gear1FullSweep, 250)
        );
    }

    #[tokio::test]
    async fn pause_and_resume_preserves_window_id_and_custom_roi() {
        let tmp = std::env::temp_dir().join(format!(
            "scrimhub_adb_ctx_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let db = crate::broadcast::db::BroadcastDb::open_in_dir(&tmp).expect("db open");
        let assets = tmp.join("assets");
        std::fs::create_dir_all(&assets).unwrap();
        let state = BroadcastServerState::new(db, assets);

        let mut custom_roi = ScoreboardRoiConfig::default();
        custom_roi.card_w = 0.3125;
        custom_roi.card_h = 0.2425;
        custom_roi.cols_x[0] = 0.045;

        // Persist active context with explicit window_id & custom ROI, then pause (stop_scheduler)
        state
            .adb
            .set_active_context(Some(4242), custom_roi.clone())
            .await;
        state.adb.stop_scheduler(&state).await;

        // Ensure context survives pause completely intact without falling back to None / default ROI
        let preserved = state.adb.get_active_context().await;
        assert_eq!(preserved.window_id, Some(4242));
        assert!((preserved.roi.card_w - 0.3125).abs() < 1e-6);
        assert!((preserved.roi.card_h - 0.2425).abs() < 1e-6);
        assert!((preserved.roi.cols_x[0] - 0.045).abs() < 1e-6);

        // Toggle resume through the shared server helper and confirm window_id + ROI stay preserved
        let resumed = state.toggle_adb_pause().await;
        assert!(resumed.scheduler_running);
        assert_eq!(resumed.active_window_id, Some(4242));
        let after_resume = state.adb.get_active_context().await;
        assert_eq!(after_resume.window_id, Some(4242));
        assert!((after_resume.roi.card_w - 0.3125).abs() < 1e-6);
        assert!((after_resume.roi.card_h - 0.2425).abs() < 1e-6);

        // Pause again and verify context is still untouched
        let paused = state.toggle_adb_pause().await;
        assert!(!paused.scheduler_running);
        assert_eq!(paused.active_window_id, Some(4242));

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
