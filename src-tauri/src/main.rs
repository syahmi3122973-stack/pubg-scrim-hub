#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod broadcast;

use std::collections::HashMap;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, Mutex};
use tokio_tungstenite::accept_hdr_async;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::Message;

const BRIDGE_ADDR: &str = "127.0.0.1:4177";
const STUDIO_URL: &str = "https://scrim.rykhor.my/overlay-studio?desktop=1";
const MAX_PAYLOAD_BYTES: usize = 262_144; // 256 KiB safety limit

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn run_adb_cmd(adb_bin: &str, args: &[&str]) -> (i32, String) {
    let mut cmd = Command::new(adb_bin);
    cmd.args(args);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    match cmd.output() {
        Ok(out) => {
            let code = out.status.code().unwrap_or(1);
            let stdout = String::from_utf8_lossy(&out.stdout);
            let stderr = String::from_utf8_lossy(&out.stderr);
            (code, format!("{stdout}\n{stderr}").trim().to_string())
        }
        Err(err) => (1, err.to_string()),
    }
}

fn resolve_adb_binary() -> Option<String> {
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
    if run_adb_cmd("adb", &["version"]).0 == 0 {
        return Some("adb".to_string());
    }
    None
}

fn parse_adb_devices(adb_bin: &str) -> (Vec<Value>, String, String) {
    let (code, text) = run_adb_cmd(adb_bin, &["devices"]);
    if code != 0 {
        return (Vec::new(), String::new(), text);
    }
    let mut list = Vec::new();
    let mut preferred = String::new();
    for line in text.lines().skip(1) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if let (Some(serial), Some(state)) = (parts.next(), parts.next()) {
            if state == "device" && preferred.is_empty() {
                preferred = serial.to_string();
            }
            list.push(json!({ "serial": serial, "state": state }));
        }
    }
    (list, preferred, String::new())
}

static WM_SIZE_CACHE: OnceLock<std::sync::Mutex<HashMap<String, (u32, u32)>>> = OnceLock::new();

fn get_cached_wm_size(adb_bin: &str, serial: &str) -> ((u32, u32), bool) {
    let cache = WM_SIZE_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(&dims) = guard.get(serial) {
            return (dims, true);
        }
    }
    let (_, wm_out) = run_adb_cmd(adb_bin, &["-s", serial, "shell", "wm", "size"]);
    let dims = parse_wm_size(&wm_out);
    if !wm_out.trim().is_empty() {
        if let Ok(mut guard) = cache.lock() {
            guard.insert(serial.to_string(), dims);
        }
    }
    (dims, false)
}

fn parse_wm_size(text: &str) -> (u32, u32) {
    let (mut w, mut h) = (1920u32, 1080u32);
    for line in text.lines() {
        if let Some(pos) = line.rfind(':') {
            let dim = line[pos + 1..].trim();
            if let Some((a, b)) = dim.split_once('x') {
                if let (Ok(na), Ok(nb)) = (a.trim().parse::<u32>(), b.trim().parse::<u32>()) {
                    w = na.max(nb);
                    h = na.min(nb);
                }
            }
        }
    }
    (w, h)
}

fn handle_adb_http(method: &str, path: &str, body: &str) -> (u16, String) {
    if path == "/adb/status" && method == "GET" {
        let Some(adb) = resolve_adb_binary() else {
            return (
                200,
                json!({
                    "ok": false,
                    "service": "scrimhub-adb-bridge",
                    "port": 4177,
                    "adbPath": "",
                    "devices": [],
                    "preferredSerial": "",
                    "error": "ADB binary tidak ditemui. Pasang GameLoop/BlueStacks atau Android Platform Tools."
                })
                .to_string(),
            );
        };
        let (devices, preferred, error) = parse_adb_devices(&adb);
        return (
            200,
            json!({
                "ok": error.is_empty(),
                "service": "scrimhub-adb-bridge",
                "port": 4177,
                "adbPath": adb,
                "devices": devices,
                "preferredSerial": preferred,
                "error": error
            })
            .to_string(),
        );
    }

    if path == "/adb/connect" && method == "POST" {
        let Some(adb) = resolve_adb_binary() else {
            return (400, json!({ "ok": false, "error": "ADB binary tidak ditemui" }).to_string());
        };
        let parsed: Value = serde_json::from_str(body).unwrap_or_else(|_| json!({}));
        let target = parsed
            .get("target")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("127.0.0.1:5555");
        let (code, msg) = run_adb_cmd(&adb, &["connect", target]);
        let (devices, preferred, _) = parse_adb_devices(&adb);
        let connected = msg.to_ascii_lowercase().contains("connected");
        return (
            200,
            json!({
                "ok": code == 0 && (connected || !devices.is_empty()),
                "message": msg,
                "devices": devices,
                "preferredSerial": preferred
            })
            .to_string(),
        );
    }

    if path == "/adb/swipe" && method == "POST" {
        let Some(adb) = resolve_adb_binary() else {
            return (400, json!({ "ok": false, "error": "ADB binary tidak ditemui" }).to_string());
        };
        let parsed: Value = serde_json::from_str(body).unwrap_or_else(|_| json!({}));
        let (_, mut preferred, _) = parse_adb_devices(&adb);
        let mut serial = parsed
            .get("serial")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if serial.is_empty() {
            serial = std::mem::take(&mut preferred);
        }
        if serial.is_empty() {
            let _ = run_adb_cmd(&adb, &["connect", "127.0.0.1:5555"]);
            let (_, pref2, _) = parse_adb_devices(&adb);
            serial = pref2;
        }
        if serial.is_empty() {
            return (
                400,
                json!({
                    "ok": false,
                    "error": "Tiada emulator ADB bersambung (hidupkan ADB Debugging di GameLoop/BlueStacks)."
                })
                .to_string(),
            );
        }

        let direction = parsed
            .get("direction")
            .and_then(|v| v.as_str())
            .unwrap_or("down");
        let dur_ms = parsed
            .get("durationMs")
            .and_then(|v| v.as_u64())
            .unwrap_or(1150)
            .clamp(120, 2200);

        let ((w, h), wm_cached) = get_cached_wm_size(&adb, &serial);
        let x_pct = parsed
            .get("xPct")
            .and_then(|v| v.as_f64())
            .unwrap_or(50.0)
            .clamp(15.0, 85.0)
            / 100.0;
        let cx = ((w as f64) * x_pct).round() as u32;
        let has_pcts = parsed.get("lowPct").is_some() || parsed.get("highPct").is_some();
        let (top_y, bot_y) = if has_pcts {
            let low_pct_raw = parsed
                .get("lowPct")
                .and_then(|v| v.as_f64())
                .unwrap_or(73.0)
                .clamp(40.0, 92.0);
            let high_pct_raw = parsed
                .get("highPct")
                .and_then(|v| v.as_f64())
                .unwrap_or(31.0)
                .clamp(12.0, (low_pct_raw - 4.0).max(12.0));
            let low_pct = low_pct_raw / 100.0;
            let high_pct = high_pct_raw / 100.0;
            (
                ((h as f64) * high_pct).round() as u32,
                ((h as f64) * low_pct).round() as u32,
            )
        } else {
            let dist_frac = parsed
                .get("distanceFrac")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.42)
                .clamp(0.15, 0.78);
            (
                ((h as f64) * 0.31).round() as u32,
                (((h as f64) * (0.31 + dist_frac)).round() as u32).min(h.saturating_sub(24)),
            )
        };
        let (y1, y2) = if direction == "up" {
            (top_y, bot_y)
        } else {
            (bot_y, top_y)
        };

        let sx = cx.to_string();
        let sy1 = y1.to_string();
        let sy2 = y2.to_string();
        let sd = dur_ms.to_string();
        let (mut code, mut msg) = run_adb_cmd(
            &adb,
            &["-s", &serial, "shell", "input", "swipe", &sx, &sy1, &sx, &sy2, &sd],
        );
        let mut retried = false;
        let low = msg.to_ascii_lowercase();
        if code != 0 && (low.contains("closed") || low.contains("offline") || low.contains("not found") || low.contains("device")) {
            retried = true;
            if serial.contains(':') {
                let _ = run_adb_cmd(&adb, &["connect", &serial]);
            }
            // Fallback seamlessly to whichever emulator serial is currently online (e.g. emulator-5554)
            let (_, live_pref) = {
                let (d, p, _) = parse_adb_devices(&adb);
                (d, p)
            };
            if !live_pref.is_empty() && live_pref != serial {
                serial = live_pref;
            }
            if let Some(cache) = WM_SIZE_CACHE.get() {
                if let Ok(mut guard) = cache.lock() {
                    guard.remove(&serial);
                }
            }
            let retry = run_adb_cmd(
                &adb,
                &["-s", &serial, "shell", "input", "swipe", &sx, &sy1, &sx, &sy2, &sd],
            );
            code = retry.0;
            msg = retry.1;
        }
        return (
            if code == 0 { 200 } else { 500 },
            json!({
                "ok": code == 0,
                "serial": serial,
                "direction": direction,
                "coords": { "cx": cx, "y1": y1, "y2": y2, "w": w, "h": h },
                "wmSizeCached": wm_cached,
                "durationMs": dur_ms,
                "retried": retried,
                "error": if code == 0 { "" } else { msg.as_str() }
            })
            .to_string(),
        );
    }

    (
        200,
        json!({
            "ok": true,
            "service": "scrimhub-local-bridge",
            "port": 4177,
            "adb": true
        })
        .to_string(),
    )
}

type PeerTx = mpsc::UnboundedSender<Message>;
type RoomMap = Arc<Mutex<HashMap<String, Vec<(u64, PeerTx)>>>>;
static NEXT_PEER_ID: AtomicU64 = AtomicU64::new(1);

fn is_valid_room(room: &str) -> bool {
    let len = room.len();
    (4..=64).contains(&len)
        && room
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn is_allowed_origin(origin: &str) -> bool {
    if origin.is_empty() {
        return true; // OBS Browser Source CEF or native clients without Origin
    }
    let o = origin.to_ascii_lowercase();
    o == "https://scrim.rykhor.my"
        || o == "https://www.scrim.rykhor.my"
        || o.starts_with("http://127.0.0.1")
        || o.starts_with("http://localhost")
        || o == "http://tauri.localhost"
        || o == "https://tauri.localhost"
        || o.ends_with(".vercel.app")
}

fn parse_room_from_uri(uri: &str) -> Option<String> {
    let (_, query) = uri.split_once('?')?;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == "room" && is_valid_room(v) {
                return Some(v.to_string());
            }
        }
    }
    None
}

async fn handle_connection(mut stream: TcpStream, rooms: RoomMap) {
    // Peek request line/headers so plain HTTP health checks don't hit WS handshake errors
    let mut peek_buf = [0u8; 1024];
    let n = match stream.peek(&mut peek_buf).await {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let head = String::from_utf8_lossy(&peek_buf[..n]).to_ascii_lowercase();
    if !head.contains("upgrade: websocket") {
        let mut req_buf = vec![0u8; 8192];
        let mut total = stream.read(&mut req_buf).await.unwrap_or(0);
        let raw_head = String::from_utf8_lossy(&req_buf[..total]).to_string();
        let (method, path_only, content_len, header_end) = {
            let hdr_end = raw_head.find("\r\n\r\n").map(|p| p + 4).unwrap_or(total);
            let hdr_slice = &raw_head[..hdr_end.min(raw_head.len())];
            let first_line = hdr_slice.lines().next().unwrap_or("");
            let mut parts = first_line.split_whitespace();
            let m = parts.next().unwrap_or("GET").to_string();
            let p = parts.next().unwrap_or("/").split('?').next().unwrap_or("/").to_string();
            let cl = hdr_slice
                .lines()
                .find_map(|l| {
                    let (k, v) = l.split_once(':')?;
                    if k.trim().eq_ignore_ascii_case("content-length") {
                        v.trim().parse::<usize>().ok()
                    } else {
                        None
                    }
                })
                .unwrap_or(0);
            (m, p, cl, hdr_end)
        };
        while total < header_end + content_len && total < 16_384 {
            let mut chunk = [0u8; 2048];
            let read_n = stream.read(&mut chunk).await.unwrap_or(0);
            if read_n == 0 {
                break;
            }
            req_buf.truncate(total);
            req_buf.extend_from_slice(&chunk[..read_n]);
            total += read_n;
        }
        if method == "OPTIONS" {
            let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n";
            let _ = stream.write_all(resp.as_bytes()).await;
            return;
        }
        let body_str = if header_end <= total {
            String::from_utf8_lossy(&req_buf[header_end..total.min(header_end + content_len)]).to_string()
        } else {
            String::new()
        };
        let (status, body) = tokio::task::spawn_blocking(move || handle_adb_http(&method, &path_only, &body_str))
            .await
            .unwrap_or_else(|_| (500, r#"{"ok":false,"error":"Internal ADB bridge error"}"#.to_string()));
        let status_line = match status {
            400 => "400 Bad Request",
            500 => "500 Internal Server Error",
            _ => "200 OK",
        };
        let resp = format!(
            "HTTP/1.1 {status_line}\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = stream.write_all(resp.as_bytes()).await;
        return;
    }

    let mut room_id: Option<String> = None;
    let ws_stream = match accept_hdr_async(stream, |req: &Request, response: Response| {
        let origin = req
            .headers()
            .get("Origin")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !is_allowed_origin(origin) {
            return Err(ErrorResponse::new(Some(format!(
                "Origin not allowed: {origin}"
            ))));
        }
        match parse_room_from_uri(&req.uri().to_string()) {
            Some(r) => {
                room_id = Some(r);
                Ok(response)
            }
            None => {
                let mut err = ErrorResponse::new(Some("Missing or invalid room param".to_string()));
                *err.status_mut() = StatusCode::BAD_REQUEST;
                Err(err)
            }
        }
    })
    .await
    {
        Ok(ws) => ws,
        Err(_) => return,
    };

    let Some(room) = room_id else { return };
    let peer_id = NEXT_PEER_ID.fetch_add(1, Ordering::Relaxed);
    let (mut ws_tx, mut ws_rx) = ws_stream.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();

    {
        let mut map = rooms.lock().await;
        map.entry(room.clone()).or_default().push((peer_id, tx));
    }

    let send_task = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_tx.send(msg).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = ws_rx.next().await {
        match msg {
            Message::Text(txt) => {
                if txt.len() > MAX_PAYLOAD_BYTES {
                    continue;
                }
                if txt.as_str() == r#"{"type":"PING"}"# || txt.as_str() == "ping" {
                    let map = rooms.lock().await;
                    if let Some(peers) = map.get(&room) {
                        if let Some((_, self_tx)) = peers.iter().find(|(id, _)| *id == peer_id) {
                            let _ = self_tx.send(Message::Text(r#"{"type":"PONG"}"#.into()));
                        }
                    }
                    continue;
                }
                let map = rooms.lock().await;
                if let Some(peers) = map.get(&room) {
                    for (id, peer_tx) in peers {
                        if *id != peer_id {
                            let _ = peer_tx.send(Message::Text(txt.clone()));
                        }
                    }
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    send_task.abort();
    let mut map = rooms.lock().await;
    if let Some(peers) = map.get_mut(&room) {
        peers.retain(|(id, _)| *id != peer_id);
        if peers.is_empty() {
            map.remove(&room);
        }
    }
}

async fn run_local_bridge() {
    let Ok(listener) = TcpListener::bind(BRIDGE_ADDR).await else {
        // Port already bound (e.g. another instance or external local bridge)
        return;
    };
    let rooms: RoomMap = Arc::new(Mutex::new(HashMap::new()));
    loop {
        if let Ok((stream, _)) = listener.accept().await {
            let rooms_clone = Arc::clone(&rooms);
            tokio::spawn(handle_connection(stream, rooms_clone));
        }
    }
}

async fn check_for_desktop_updates(app: AppHandle) {
    let Ok(updater) = app.updater() else {
        return;
    };
    let Ok(Some(update)) = updater.check().await else {
        return;
    };
    let _ = app.emit(
        "desktop-update-available",
        json!({
            "version": update.version,
            "body": update.body.unwrap_or_default(),
        }),
    );
}

#[tauri::command]
async fn desktop_check_update(app: AppHandle) -> Result<Option<Value>, String> {
    let updater = app
        .updater()
        .map_err(|e| format!("Updater tidak tersedia: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("Gagal menyemak kemaskini: {e}"))?
    else {
        return Ok(None);
    };
    Ok(Some(json!({
        "version": update.version,
        "body": update.body.unwrap_or_default(),
    })))
}

#[tauri::command]
async fn desktop_download_and_install_update(app: AppHandle) -> Result<String, String> {
    let updater = app
        .updater()
        .map_err(|e| format!("Updater tidak tersedia: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("Gagal menyemak kemaskini: {e}"))?
    else {
        return Err("Tiada kemaskini baharu ditemui.".to_string());
    };
    let version = update.version.clone();
    let app_for_prog = app.clone();
    let mut downloaded_total: u64 = 0;

    update
        .download_and_install(
            move |chunk_len, content_len| {
                downloaded_total += chunk_len as u64;
                let percent = content_len
                    .filter(|&t| t > 0)
                    .map(|total| ((downloaded_total as f64 / total as f64) * 100.0).min(100.0).round() as u32);
                let _ = app_for_prog.emit(
                    "desktop-update-progress",
                    json!({
                        "downloaded": downloaded_total,
                        "total": content_len,
                        "percent": percent,
                    }),
                );
            },
            || {},
        )
        .await
        .map_err(|e| format!("Gagal muat turun/pasang kemaskini: {e}"))?;

    Ok(version)
}

#[tauri::command]
fn desktop_restart_app(app: AppHandle) {
    app.restart();
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            desktop_check_update,
            desktop_download_and_install_update,
            desktop_restart_app,
            broadcast::get_lan_urls,
            broadcast::emit_dummy_tick,
            broadcast::list_capture_windows,
            broadcast::capture_window_preview,
            broadcast::get_active_frame_preview,
            broadcast::load_image_preview,
            broadcast::load_image_bytes_preview,
            broadcast::pick_screenshot_file,
            broadcast::sample_roi_luminance,
            broadcast::list_calibration_profiles,
            broadcast::save_calibration_profile,
            broadcast::delete_calibration_profile,
            broadcast::adb_get_status,
            broadcast::adb_connect,
            broadcast::adb_save_profile,
            broadcast::adb_manual_scroll,
            broadcast::adb_start_scheduler,
            broadcast::adb_stop_scheduler,
            broadcast::adb_update_live_teams,
            broadcast::extract_dataset_crops,
            broadcast::save_dataset_labels,
            broadcast::get_dataset_stats,
            broadcast::export_dataset_for_python,
            broadcast::pick_onnx_model_file,
            broadcast::pick_replay_folder,
            broadcast::get_match_engine_snapshot,
            broadcast::save_match_settings,
            broadcast::save_lobby_roster,
            broadcast::register_and_load_model,
            broadcast::activate_registered_model,
            broadcast::infer_result_crop,
            broadcast::resolve_vision_anomaly,
            broadcast::dismiss_vision_anomaly,
            broadcast::list_recent_anomalies,
            broadcast::finalize_match_and_export,
            broadcast::run_desktop_diagnostics,
            broadcast::manual_override_team,
            broadcast::run_offline_replay_benchmark,
            broadcast::ota_get_state,
            broadcast::ota_check_web_update,
            broadcast::ota_apply_web_update,
            broadcast::ota_confirm_healthy,
            broadcast::ota_rollback_web_update,
            broadcast::get_sidecar_status,
            broadcast::restart_sidecar,
            broadcast::observe_engine_batch,
        ])
        .setup(|app| {
            // Spawn embedded local WebSocket room relay for 0-egress 1 PC <-> OBS sync
            tauri::async_runtime::spawn(run_local_bridge());

            // Phase 1: Local SQLite (scrimhub.db) + Embedded Axum Broadcast Server (0.0.0.0:3030)
            let mut server_ready = false;
            match broadcast::init_engine(app.handle()) {
                Ok(bcast_state) => {
                    for _ in 0..40 {
                        if bcast_state.listening.load(std::sync::atomic::Ordering::Relaxed) {
                            server_ready = true;
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(40));
                    }
                    app.manage(broadcast::ManagedBroadcast(bcast_state));
                }
                Err(err) => {
                    eprintln!("[ScrimHub Broadcast] Engine init failed: {err}");
                }
            }

            let opener_handle = app.handle().clone();
            let use_remote_ui = std::env::var("SCRIMHUB_USE_REMOTE_UI")
                .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                .unwrap_or(false);
            let window_url = if use_remote_ui {
                let studio_url: tauri::Url = STUDIO_URL.parse().expect("valid studio URL");
                WebviewUrl::External(studio_url)
            } else if server_ready {
                let local_url: tauri::Url = "http://127.0.0.1:3030/overlay-studio"
                    .parse()
                    .expect("valid loopback studio URL");
                WebviewUrl::External(local_url)
            } else {
                WebviewUrl::App("index.html".into())
            };

            WebviewWindowBuilder::new(app, "main", window_url)
                .title("ScrimHub Overlay Station")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 680.0)
                .resizable(true)
                .center()
                .disable_drag_drop_handler()
                .initialization_script("window.__SCRIMHUB_DESKTOP__ = true;")
                .on_new_window(move |url, _features| {
                    // Open target="_blank" & window.open() links (e.g. Buka Paparan OBS, Scan OCR) in system browser
                    if matches!(url.scheme(), "http" | "https") {
                        let _ = opener_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;

            // Check GitHub Releases for signed in-app desktop updates without blocking startup
            tauri::async_runtime::spawn(check_for_desktop_updates(app.handle().clone()));

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building ScrimHub Overlay Station")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(managed) = app_handle.try_state::<broadcast::ManagedBroadcast>() {
                    managed.0.sidecar.stop();
                }
            }
        });
}
