#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use futures_util::{SinkExt, StreamExt};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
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
        let mut drain = [0u8; 2048];
        let _ = stream.read(&mut drain).await;
        let body = r#"{"ok":true,"service":"scrimhub-local-bridge","port":4177}"#;
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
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

    let version = update.version.clone();
    let confirm = app
        .dialog()
        .message(format!(
            "Kemaskini ScrimHub Overlay Station v{version} tersedia!\n\nTekan Yes untuk muat turun & pasang automatik sekarang (app akan restart sendiri)."
        ))
        .title("Kemaskini ScrimHub Overlay Station")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::YesNo)
        .blocking_show();

    if !confirm {
        return;
    }

    if let Err(err) = update.download_and_install(|_, _| {}, || {}).await {
        app.dialog()
            .message(format!("Gagal memasang kemaskini automatik: {err}"))
            .title("Kemaskini ScrimHub Overlay Station")
            .kind(MessageDialogKind::Error)
            .blocking_show();
        return;
    }

    app.restart();
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Spawn embedded local WebSocket room relay for 0-egress 1 PC <-> OBS sync
            tauri::async_runtime::spawn(run_local_bridge());

            let opener_handle = app.handle().clone();
            let studio_url: tauri::Url = STUDIO_URL.parse().expect("valid studio URL");

            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(studio_url))
                .title("ScrimHub Overlay Station")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 680.0)
                .resizable(true)
                .center()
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
        .run(tauri::generate_context!())
        .expect("error while running ScrimHub Overlay Station");
}
