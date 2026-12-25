use std::net::SocketAddr;
use std::path::{Component, Path as StdPath, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::{Body, Bytes};
use axum::extract::ws::{Message, WebSocket};
use axum::extract::{Path, State, WebSocketUpgrade};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Json, Response};
use axum::routing::{delete, get, post};
use axum::Router;
use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use image::RgbaImage;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::AppHandle;
use tokio::net::TcpListener;
use tokio::sync::{broadcast, RwLock};
use tower_http::cors::CorsLayer;

use crate::broadcast::adb::{AdbController, AdbSchedulerStatus, ScrollAnchor};
use crate::broadcast::diagnostics;
use crate::broadcast::forensic::{
    clear_forensic_sessions, export_forensic_session_zip, forensic_root, list_forensic_sessions,
    record_forensic_event, ForensicClearRequest, ForensicRecordRequest,
};
use crate::broadcast::capture::{
    capture_window_rgba, encode_rgba_to_jpeg, list_windows, load_bytes_rgba, load_file_rgba,
};
use crate::broadcast::db::{
    AdbScrollProfileRow, BroadcastDb, DatasetExportSummary, LobbyRosterEntry, MatchSettingsRow,
    NewTrainingSample, PlayerVisualIdentityRow, ReplayBenchmarkRunRow,
};
use crate::broadcast::inference::OnnxDigitEngine;
use crate::broadcast::ota::OtaManager;
use crate::broadcast::physics::ObserveBatchRequest;
use crate::broadcast::sidecar::SidecarManager;
use crate::broadcast::state::{now_epoch_ms, run_offline_replay_dir, MatchState, OfflineReplayReport};
use crate::broadcast::vision::{
    sample_36_row_luminance, LuminanceSampleResult, ScoreboardRoiConfig,
};
use crate::broadcast::vision_preprocess::{segment_scoreboard_digits, DatasetExtractionResult};

pub const BROADCAST_PORT: u16 = 3030;

#[derive(Clone)]
pub struct BroadcastServerState {
    pub db: BroadcastDb,
    pub app_data_dir: PathBuf,
    pub assets_dir: PathBuf,
    pub dist_dir: Option<PathBuf>,
    pub app_handle: Option<AppHandle>,
    pub adb: AdbController,
    pub onnx: OnnxDigitEngine,
    pub ota: OtaManager,
    pub sidecar: SidecarManager,
    pub match_state: Arc<RwLock<MatchState>>,
    pub tx: broadcast::Sender<String>,
    pub latest_tick: Arc<RwLock<Option<Value>>>,
    pub active_frame: Arc<RwLock<Option<RgbaImage>>>,
    pub seq: Arc<AtomicU64>,
    pub listening: Arc<AtomicBool>,
    pub bind_error: Arc<RwLock<Option<String>>>,
}

fn resolve_dist_dir() -> Option<PathBuf> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join("dist");
            if candidate.join("index.html").is_file() {
                return Some(candidate);
            }
        }
    }
    let dev_dist = StdPath::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(|root| root.join("dist"));
    if let Some(cand) = dev_dist {
        if cand.join("index.html").is_file() {
            return Some(cand);
        }
    }
    None
}

const EMBEDDED_SPECTATOR_ONNX: &[u8] =
    include_bytes!("../../models/pubg_digits_v2.onnx");
const EMBEDDED_RESULT_ONNX: &[u8] =
    include_bytes!("../../models/pubg_digits_result_v1.onnx");

impl BroadcastServerState {
    pub fn new(db: BroadcastDb, assets_dir: PathBuf) -> Self {
        let initial_serial = db
            .load_adb_scroll_profile(None)
            .map(|p| p.adb_serial)
            .unwrap_or_else(|_| "127.0.0.1:5555".to_string());
        let initial_roi = db
            .list_calibration_profiles()
            .ok()
            .and_then(|mut list| list.drain(..).next())
            .and_then(|row| serde_json::from_str::<ScoreboardRoiConfig>(&row.roi_config_json).ok())
            .unwrap_or_default();
        let init_settings = db
            .load_match_settings("active-match")
            .unwrap_or_else(|_| MatchSettingsRow::default_for("active-match"));
        let init_roster = db
            .list_lobby_roster(&init_settings.match_id)
            .unwrap_or_default();
        let m_state = MatchState::new(init_settings, &init_roster);

        let app_data_dir = db
            .path()
            .parent()
            .map(PathBuf::from)
            .unwrap_or_else(|| assets_dir.parent().map(PathBuf::from).unwrap_or_else(|| PathBuf::from(".")));
        let (tx, _) = broadcast::channel(128);
        let ota = OtaManager::new(db.clone(), &app_data_dir, tx.clone());
        let sidecar = SidecarManager::new();
        Self {
            db,
            app_data_dir,
            assets_dir,
            dist_dir: resolve_dist_dir(),
            app_handle: None,
            adb: AdbController::new_with_roi(initial_serial, initial_roi),
            onnx: OnnxDigitEngine::new(),
            ota,
            sidecar,
            match_state: Arc::new(RwLock::new(m_state)),
            tx,
            latest_tick: Arc::new(RwLock::new(None)),
            active_frame: Arc::new(RwLock::new(None)),
            seq: Arc::new(AtomicU64::new(0)),
            listening: Arc::new(AtomicBool::new(false)),
            bind_error: Arc::new(RwLock::new(None)),
        }
    }

    pub fn with_app_handle(mut self, app_handle: AppHandle) -> Self {
        self.app_handle = Some(app_handle);
        self
    }

    pub fn resolve_embedded_asset(&self, path: &str) -> Option<Vec<u8>> {
        let app = self.app_handle.as_ref()?;
        let normalized = path.trim_start_matches('/');
        app.asset_resolver()
            .get(normalized.to_string())
            .or_else(|| app.asset_resolver().get(format!("/{normalized}")))
            .map(|a| a.bytes.to_vec())
    }

    pub async fn try_autoload_active_model(&self) {
        let embedded_dir = self
            .db
            .path()
            .parent()
            .unwrap_or_else(|| std::path::Path::new("."))
            .join("models");
        let _ = std::fs::create_dir_all(&embedded_dir);

        let specs = [
            (
                crate::broadcast::inference::ModelDomain::Spectator3x3,
                "v2-real",
                "pubg_digits_v2.onnx",
                EMBEDDED_SPECTATOR_ONNX,
                99.9f64,
                7700i64,
            ),
            (
                crate::broadcast::inference::ModelDomain::ResultGold,
                "result-v1",
                "pubg_digits_result_v1.onnx",
                EMBEDDED_RESULT_ONNX,
                99.69f64,
                7700i64,
            ),
        ];

        for (domain, default_tag, filename, bytes, default_acc, default_samples) in specs {
            let mut loaded_ok = false;
            if let Ok(Some(m)) = self.db.get_active_model_for_domain(domain.as_str()) {
                if std::path::Path::new(&m.onnx_file_path).is_file()
                    && self
                        .onnx
                        .hot_reload_domain(domain, &m.version_tag, &m.onnx_file_path)
                        .await
                        .is_ok()
                {
                    loaded_ok = true;
                }
            }
            if !loaded_ok {
                // Self-healing fallback: materialize embedded ONNX bytes so fresh installs / updates
                // NEVER start with "Model: tiada" even if %APPDATA% scrimhub.db was reset.
                let out_path = embedded_dir.join(filename);
                if std::fs::write(&out_path, bytes).is_ok() {
                    let path_str = out_path.display().to_string();
                    if self
                        .onnx
                        .hot_reload_domain(domain, default_tag, &path_str)
                        .await
                        .is_ok()
                    {
                        let _ = self.db.register_and_activate_model_for_domain(
                            default_tag,
                            &path_str,
                            Some(default_acc),
                            Some(default_samples),
                            domain.as_str(),
                            true,
                        );
                    }
                }
            }
        }
    }

    pub async fn process_live_frame_and_broadcast(
        &self,
        frame: &RgbaImage,
        roi: &ScoreboardRoiConfig,
        anchor: Option<ScrollAnchor>,
    ) {
        let Some(model) = self.onnx.get_loaded().await else {
            return;
        };
        let now_ms = now_epoch_ms();
        let report_res = {
            let mut ms = self.match_state.write().await;
            ms.ingest_frame(frame, roi, &model, anchor, now_ms, Some(&self.db))
        };
        let Ok(report) = report_res else {
            return;
        };

        for anom in report.anomalies {
            let _ = self.tx.send(anom.to_string());
        }

        if report.dirty || !report.events.is_empty() {
            let endgame_locked = self.adb.get_status().await.endgame_locked;
            let tick = {
                let mut ms = self.match_state.write().await;
                ms.build_broadcast_tick(report.events, endgame_locked, now_ms)
            };
            *self.latest_tick.write().await = Some(tick.clone());
            let _ = self.tx.send(tick.to_string());
            self.adb
                .update_live_teams_alive(report.teams_alive, false, self)
                .await;
        }
    }

    pub async fn engine_snapshot(&self, match_id: &str) -> Result<Value, String> {
        let mid = if match_id.trim().is_empty() {
            "active-match"
        } else {
            match_id.trim()
        };
        let settings = self.db.load_match_settings(mid)?;
        let roster = self.db.list_lobby_roster(mid)?;
        let models = self.db.list_models().unwrap_or_default();
        let anomalies = self.db.list_pending_anomalies(mid).unwrap_or_default();
        let recent_anomalies = self.db.list_recent_anomalies(mid, 60).unwrap_or_default();
        let dataset_stats = self.db.get_dataset_stats().ok();
        let onnx_status = self.onnx.status().await;
        let adb_status = self.adb.get_status().await;
        let ms = self.match_state.read().await;
        let leaderboard = ms.sorted_leaderboard();
        let map_anom = |a: crate::broadcast::db::VisionAnomalyRow| {
            let team_info = a.slot_number.and_then(|sn| leaderboard.iter().find(|t| t.slot_number == sn));
            let team_tag = team_info.map(|t| t.team_tag.clone()).unwrap_or_default();
            let player_ign = match (team_info, a.row_index) {
                (Some(t), Some(ri)) if (0..4).contains(&ri) => t.player_igns[ri as usize].clone(),
                _ => String::new(),
            };
            json!({
                "id": a.id,
                "matchId": a.match_id,
                "slotNumber": a.slot_number,
                "rowIndex": a.row_index,
                "teamTag": team_tag,
                "playerIgn": player_ign,
                "previousValue": a.previous_value,
                "candidate1Val": a.candidate_1_val,
                "candidate1Score": a.candidate_1_score,
                "candidate2Val": a.candidate_2_val,
                "candidate2Score": a.candidate_2_score,
                "rejectionReason": a.rejection_reason,
                "croppedRoiBase64": BASE64_STD.encode(&a.cropped_roi_png),
                "resolvedValue": a.resolved_value,
                "promotedToDataset": a.promoted_to_dataset,
                "createdAt": a.created_at,
            })
        };
        Ok(json!({
            "settings": settings,
            "roster": roster,
            "leaderboard": leaderboard,
            "teamsAlive": ms.active_teams_alive(),
            "playersRemaining": ms.last_verified_remaining,
            "totalConfirmedKills": ms.total_confirmed_kills,
            "matchFinalized": ms.finalized,
            "cardSlots": ms.card_last_slot(),
            "onnxStatus": onnx_status,
            "adbStatus": adb_status,
            "datasetStats": dataset_stats,
            "models": models,
            "anomalies": anomalies.into_iter().map(&map_anom).collect::<Vec<_>>(),
            "recentAnomalies": recent_anomalies.into_iter().map(map_anom).collect::<Vec<_>>(),
        }))
    }

    pub async fn apply_anomaly_resolution(
        &self,
        anomaly_id: Option<i64>,
        slot_number: Option<i32>,
        row_index: Option<i32>,
        resolved_value: i32,
        promote_to_dataset: bool,
        dismiss: bool,
        source: &str,
    ) -> Result<Value, String> {
        if let Some(id) = anomaly_id {
            if dismiss {
                self.db.dismiss_vision_anomaly(id)?;
            } else {
                self.db.resolve_vision_anomaly_with_source(
                    id,
                    resolved_value,
                    promote_to_dataset,
                    source,
                )?;
            }
        }
        let mut tick_out = None;
        if !dismiss && (0..=9).contains(&resolved_value) {
            if let (Some(sn), Some(ri)) = (slot_number, row_index) {
                let endgame = self.adb.get_status().await.endgame_locked;
                let tick_res = {
                    let mut ms = self.match_state.write().await;
                    ms.resolve_anomaly_kill_override(sn, ri, resolved_value, Some(&self.db))
                        .map(|_| ms.build_broadcast_tick(Vec::new(), endgame, now_epoch_ms()))
                };
                if let Ok(tick) = tick_res {
                    *self.latest_tick.write().await = Some(tick.clone());
                    let _ = self.tx.send(tick.to_string());
                    tick_out = Some(tick);
                }
            }
        }
        let ack = json!({
            "type": "ANOMALY_RESOLVED",
            "anomalyId": anomaly_id,
            "resolvedValue": if dismiss { -1 } else { resolved_value },
            "dismissed": dismiss,
            "promotedToDataset": !dismiss && promote_to_dataset,
            "source": source,
            "timestampMs": now_epoch_ms(),
        });
        let _ = self.tx.send(ack.to_string());
        Ok(json!({ "ok": true, "ack": ack, "tick": tick_out }))
    }

    pub async fn finalize_match_and_broadcast(&self) -> Value {
        self.adb.stop_scheduler(self).await;
        let now_ms = now_epoch_ms();
        let (tick, export) = {
            let mut ms = self.match_state.write().await;
            let (events, export) = ms.finalize_match(Some(&self.db), now_ms);
            let tick = ms.build_broadcast_tick(events, true, now_ms);
            (tick, export)
        };
        *self.latest_tick.write().await = Some(tick.clone());
        let _ = self.tx.send(tick.to_string());
        let msg = json!({
            "type": "MATCH_FINALIZED",
            "export": export,
            "timestampMs": now_ms,
        });
        let _ = self.tx.send(msg.to_string());
        json!({ "ok": true, "export": export, "tick": tick })
    }

    pub async fn run_replay_benchmark(
        &self,
        folder_path: String,
        match_id: String,
        roi: ScoreboardRoiConfig,
    ) -> Result<OfflineReplayReport, String> {
        let loaded = self.onnx.get_loaded().await.ok_or_else(|| {
            "Tiada model .onnx aktif dimuatkan. Sila daftar & hot-reload model terlebih dahulu."
                .to_string()
        })?;
        let db = self.db.clone();
        tokio::task::spawn_blocking(move || {
            run_offline_replay_dir(&folder_path, &match_id, &roi, loaded, &db)
        })
        .await
        .map_err(|e| format!("Replay task failed: {e}"))?
    }

    pub async fn cache_and_encode_frame(&self, img: RgbaImage) -> Result<Vec<u8>, String> {
        let preview = tokio::task::spawn_blocking({
            let cloned = img.clone();
            move || encode_rgba_to_jpeg(&cloned, 88)
        })
        .await
        .map_err(|e| format!("Encode task failed: {e}"))??;
        *self.active_frame.write().await = Some(img);
        Ok(preview)
    }

    pub async fn toggle_adb_pause(&self) -> AdbSchedulerStatus {
        let st = self.adb.get_status().await;
        if st.scheduler_running {
            self.adb.stop_scheduler(self).await;
        } else {
            let ctx = self.adb.get_active_context().await;
            let teams_alive = self.match_state.read().await.active_teams_alive();
            let _ = self
                .adb
                .start_scheduler(ctx.window_id, teams_alive.max(1), ctx.roi, self.clone())
                .await;
        }
        self.adb.get_status().await
    }

    pub async fn capture_window_bytes(&self, window_id: u32) -> Result<Vec<u8>, String> {
        self.adb.set_active_window_id(Some(window_id)).await;
        let img = tokio::task::spawn_blocking(move || capture_window_rgba(window_id))
            .await
            .map_err(|e| format!("Capture task failed: {e}"))??;
        self.cache_and_encode_frame(img).await
    }

    pub async fn load_image_path_bytes(&self, file_path: String) -> Result<Vec<u8>, String> {
        let img = tokio::task::spawn_blocking(move || load_file_rgba(&file_path))
            .await
            .map_err(|e| format!("Image open task failed: {e}"))??;
        self.cache_and_encode_frame(img).await
    }

    pub async fn load_image_raw_bytes(&self, raw_bytes: Vec<u8>) -> Result<Vec<u8>, String> {
        let img = tokio::task::spawn_blocking(move || load_bytes_rgba(&raw_bytes))
            .await
            .map_err(|e| format!("Image decode task failed: {e}"))??;
        self.cache_and_encode_frame(img).await
    }

    pub async fn sample_active_luminance(
        &self,
        roi: ScoreboardRoiConfig,
    ) -> Result<LuminanceSampleResult, String> {
        let frame_opt = self.active_frame.read().await.clone();
        let Some(frame) = frame_opt else {
            return Err("Tiada bingkai aktif — tangkap tetingkap atau muat turun screenshot dahulu.".to_string());
        };
        tokio::task::spawn_blocking(move || sample_36_row_luminance(&frame, &roi))
            .await
            .map_err(|e| format!("Luminance sample task failed: {e}"))
    }

    pub async fn extract_active_dataset_crops(
        &self,
        roi: ScoreboardRoiConfig,
    ) -> Result<DatasetExtractionResult, String> {
        let frame_opt = self.active_frame.read().await.clone();
        let Some(frame) = frame_opt else {
            return Err("Tiada bingkai aktif — muat screenshot atau tangkap tetingkap dahulu.".to_string());
        };
        tokio::task::spawn_blocking(move || segment_scoreboard_digits(&frame, &roi))
            .await
            .map_err(|e| format!("Digit segmentation task failed: {e}"))?
    }

    pub fn export_python_dataset(&self) -> Result<DatasetExportSummary, String> {
        let dev_ml_dir = StdPath::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .map(|root| root.join("ml-trainer"));
        let export_dir = match dev_ml_dir {
            Some(p) if p.parent().is_some_and(|r| r.exists()) => p.join("raw_dataset"),
            _ => self
                .db
                .path()
                .parent()
                .unwrap_or_else(|| StdPath::new("."))
                .join("ml-trainer")
                .join("raw_dataset"),
        };
        self.db.export_dataset_to_dir(&export_dir)
    }

    pub async fn emit_dummy_tick(&self) -> Value {
        let next_seq = self.seq.fetch_add(1, Ordering::Relaxed) + 1;
        let ts_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let total_teams = 20u32;
        let step = (next_seq % 19) as u32;
        let teams_alive = if step >= 15 {
            // Cycle cleanly through Top 4 Endgame & WWCD so /overlay transitions can be tested directly
            (19 - step).max(1)
        } else {
            total_teams.saturating_sub(step).max(1)
        };
        let players_alive = (teams_alive * 4).saturating_sub((next_seq % 3) as u32);
        let ui_mode = if teams_alive <= 4 {
            "TOP_4_ENDGAME"
        } else {
            "SIDEBAR"
        };

        let sample_tags = [
            ("RYK", "RYKHOR ESPORTS"),
            ("BTR", "BIGETRON RA"),
            ("VPE", "VAMPIRE ESPORTS"),
            ("SRG", "SELANGOR RED GIANTS"),
            ("AE", "ALTER EGO ARES"),
            ("DX", "D XAVIER"),
            ("4MV", "4MERICAL VIBES"),
            ("NV", "NOVA ESPORTS"),
            ("FA", "FALCONS WHITE"),
            ("BOOM", "BOOM ESPORTS"),
            ("A7", "ALPHA7 ESPORTS"),
            ("IHC", "IHC ESPORTS"),
            ("TL", "TEAM LIQUID"),
            ("RRQ", "RRQ RYU"),
            ("EVOS", "EVOS VIPER"),
            ("GEEK", "GEEK FAM"),
            ("HB", "HOMEBOIS"),
            ("TD", "TEAM SECRET"),
            ("SEM9", "SEM9"),
            ("YALL", "YALLAH"),
        ];

        let mut leaderboard = Vec::with_capacity(20);
        for i in 0..20usize {
            let slot = (i + 3) as i32;
            let (tag, name) = sample_tags[i];
            let eliminated = (i as u32) >= teams_alive;
            let alive_cnt = if eliminated { 0 } else { 4 - ((next_seq as usize + i) % 3) as i32 };
            let alive_mask = [
                alive_cnt >= 1,
                alive_cnt >= 2,
                alive_cnt >= 3,
                alive_cnt >= 4,
            ];
            // Shift top team kills on alternating ticks so GSAP Flip row overtaking triggers cleanly
            let boost = if (next_seq % 2 == 1 && i == 1) || (next_seq % 2 == 0 && i == 0) {
                4
            } else {
                0
            };
            let team_kills = ((20 - i) as u32 / 2) + ((next_seq as u32 + i as u32) % 3) + boost;
            let placement_pts = if teams_alive == 1 && i == 0 {
                10
            } else if eliminated {
                match 20 - i {
                    2 => 6,
                    3 => 5,
                    4 => 4,
                    5 => 3,
                    6 => 2,
                    7 | 8 => 1,
                    _ => 0,
                }
            } else {
                0
            };
            let match_pts = placement_pts + (team_kills as i32);
            let prior_pts = 18 - (i as i32 / 2);
            leaderboard.push(json!({
                "slotNumber": slot,
                "teamTag": tag,
                "teamName": name,
                "teamLogoPath": "",
                "playerIgns": ["Player1", "Player2", "Player3", "Player4"],
                "priorOverallPoints": prior_pts,
                "aliveMask": alive_mask,
                "aliveCount": alive_cnt,
                "playerKills": [team_kills / 2, team_kills - (team_kills / 2), 0, 0],
                "teamKills": team_kills,
                "elimQueueIndex": if eliminated { Some(20 - i) } else { None::<usize> },
                "placementRank": if teams_alive == 1 && i == 0 { Some(1) } else { None::<usize> },
                "placementPoints": placement_pts,
                "matchPoints": match_pts,
                "overallPoints": prior_pts + match_pts,
                "isEliminated": eliminated,
            }));
        }
        leaderboard.sort_by(|a, b| {
            let oa = a.get("overallPoints").and_then(|v| v.as_i64()).unwrap_or(0);
            let ob = b.get("overallPoints").and_then(|v| v.as_i64()).unwrap_or(0);
            ob.cmp(&oa)
        });

        let mut events = Vec::new();
        if next_seq % 4 == 1 {
            events.push(json!({
                "eventType": "FIRST_BLOOD",
                "matchId": "dummy-local-match-1",
                "slotNumber": 3,
                "label": "FIRST BLOOD · RYK Player1",
                "payload": { "kills": 1, "player": "Player1" },
                "timestampMs": ts_ms,
            }));
        } else if next_seq % 4 == 2 {
            events.push(json!({
                "eventType": "HOT_STREAK",
                "matchId": "dummy-local-match-1",
                "slotNumber": 4,
                "label": "6 ELIMS STREAK · BTR Ace",
                "payload": { "kills": 6, "tier": 6, "player": "Ace" },
                "timestampMs": ts_ms,
            }));
        } else if next_seq % 4 == 3 {
            events.push(json!({
                "eventType": "SQUAD_WIPE",
                "matchId": "dummy-local-match-1",
                "slotNumber": 8,
                "label": "SQUAD WIPED · DX (#8)",
                "payload": { "rank": 8, "placementPoints": 1 },
                "timestampMs": ts_ms,
            }));
        }
        if teams_alive == 1 {
            events.push(json!({
                "eventType": "WWCD",
                "matchId": "dummy-local-match-1",
                "slotNumber": 3,
                "label": "WINNER WINNER CHICKEN DINNER · RYK",
                "payload": { "rank": 1, "placementPoints": 10 },
                "timestampMs": ts_ms,
            }));
        }

        let tick = json!({
            "type": "BROADCAST_TICK",
            "seq": next_seq,
            "timestampMs": ts_ms,
            "matchId": "dummy-local-match-1",
            "phase": if teams_alive <= 9 { "ENDGAME_LOCKED" } else { "SCROLL_SCANNING" },
            "teamsAlive": teams_alive,
            "playersRemaining": players_alive,
            "totalConfirmedKills": leaderboard.iter().map(|t| t.get("teamKills").and_then(|v| v.as_u64()).unwrap_or(0)).sum::<u64>(),
            "endgameLocked": teams_alive <= 9,
            "uiMode": ui_mode,
            "events": events,
            "leaderboard": leaderboard,
        });

        let serialized = tick.to_string();
        *self.latest_tick.write().await = Some(tick.clone());
        let _ = self.tx.send(serialized);
        tick
    }

    pub async fn status_payload(&self) -> Value {
        let lan_ip = detect_lan_ipv4();
        let listening = self.listening.load(Ordering::Relaxed);
        let bind_err = self.bind_error.read().await.clone();
        json!({
            "ok": listening && bind_err.is_none(),
            "listening": listening,
            "port": BROADCAST_PORT,
            "error": bind_err,
            "lanIp": lan_ip,
            "localOverlayUrl": format!("http://localhost:{BROADCAST_PORT}/overlay"),
            "lanOverlayUrl": format!("http://{lan_ip}:{BROADCAST_PORT}/overlay"),
            "localDeckUrl": format!("http://localhost:{BROADCAST_PORT}/deck"),
            "lanDeckUrl": format!("http://{lan_ip}:{BROADCAST_PORT}/deck"),
            "wsUrl": format!("ws://{lan_ip}:{BROADCAST_PORT}/ws"),
            "assetsBaseUrl": format!("http://{lan_ip}:{BROADCAST_PORT}/assets/"),
            "dbPath": self.db.path().display().to_string(),
            "dbTables": self.db.table_count(),
            "seq": self.seq.load(Ordering::Relaxed),
        })
    }
}

pub fn detect_lan_ipv4() -> String {
    if let Ok(ifaces) = local_ip_address::list_afinet_netifas() {
        let mut fallback_private: Option<String> = None;
        for (name, ip) in ifaces {
            let std::net::IpAddr::V4(v4) = ip else {
                continue;
            };
            if v4.is_loopback() || v4.is_link_local() || !v4.is_private() {
                continue;
            }
            let lower = name.to_ascii_lowercase();
            let is_virtual = lower.contains("vethernet")
                || lower.contains("wsl")
                || lower.contains("hyper-v")
                || lower.contains("docker")
                || lower.contains("vmware")
                || lower.contains("virtualbox")
                || lower.contains("loopback");
            if is_virtual {
                continue;
            }
            let addr = v4.to_string();
            if lower.contains("wi-fi") || lower.contains("wifi") || lower.contains("wlan") {
                return addr;
            }
            if fallback_private.is_none() {
                fallback_private = Some(addr);
            }
        }
        if let Some(found) = fallback_private {
            return found;
        }
    }
    if let Ok(std::net::IpAddr::V4(v4)) = local_ip_address::local_ip() {
        if !v4.is_loopback() {
            return v4.to_string();
        }
    }
    "127.0.0.1".to_string()
}

pub async fn start_server(state: BroadcastServerState) {
    let router = Router::new()
        .route("/", get(serve_studio_page))
        .route("/overlay-studio", get(serve_studio_page))
        .route("/overlay", get(serve_overlay_page))
        .route("/deck", get(serve_deck_page))
        .route("/sw.js", get(|| async { (StatusCode::NOT_FOUND, "SW disabled") }))
        .route("/assets/{*path}", get(serve_asset_file))
        .route("/ws", get(ws_handler))
        .route("/api/ota/status", get(api_ota_status))
        .route("/api/ota/check", post(api_ota_check))
        .route("/api/ota/apply", post(api_ota_apply))
        .route("/api/ota/confirm", post(api_ota_confirm))
        .route("/api/ota/rollback", post(api_ota_rollback))
        .route("/api/sidecar/status", get(api_sidecar_status))
        .route("/api/sidecar/restart", post(api_sidecar_restart))
        .route("/api/lan-urls", get(api_lan_urls))
        .route("/api/dummy-tick", post(api_dummy_tick))
        .route("/api/capture/windows", get(api_capture_windows))
        .route("/api/capture/active", get(api_capture_active))
        .route("/api/capture/preview", post(api_capture_preview))
        .route("/api/capture/auto-roi", post(api_capture_auto_roi))
        .route("/api/capture/load-image", post(api_capture_load_image))
        .route("/api/capture/load-bytes", post(api_capture_load_bytes))
        .route("/api/capture/luminance", post(api_capture_luminance))
        .route(
            "/api/calibration/profiles",
            get(api_list_calibration_profiles).post(api_save_calibration_profile),
        )
        .route(
            "/api/calibration/profiles/{name}",
            delete(api_delete_calibration_profile),
        )
        .route("/api/adb/status", get(api_adb_status))
        .route("/api/adb/connect", post(api_adb_connect))
        .route(
            "/api/adb/profile",
            get(api_adb_get_profile).post(api_adb_save_profile),
        )
        .route("/api/adb/manual", post(api_adb_manual_scroll))
        .route("/api/adb/scheduler/start", post(api_adb_scheduler_start))
        .route("/api/adb/scheduler/stop", post(api_adb_scheduler_stop))
        .route("/api/adb/scheduler/teams", post(api_adb_scheduler_teams))
        .route("/api/dataset/extract", post(api_dataset_extract))
        .route("/api/dataset/labels", post(api_dataset_save_labels))
        .route("/api/dataset/stats", get(api_dataset_stats))
        .route("/api/dataset/export", post(api_dataset_export))
        .route("/api/engine/snapshot", get(api_engine_snapshot))
        .route("/api/engine/settings", post(api_engine_save_settings))
        .route("/api/engine/roster", post(api_engine_save_roster))
        .route(
            "/api/engine/visual-identities",
            get(api_engine_list_visual_identities).post(api_engine_save_visual_identities),
        )
        .route("/api/engine/model", post(api_engine_register_model))
        .route("/api/engine/model/activate", post(api_engine_activate_model))
        .route("/api/engine/infer-result-crop", post(api_engine_infer_result_crop))
        .route("/api/engine/anomalies", get(api_engine_recent_anomalies))
        .route("/api/engine/anomaly/resolve", post(api_engine_resolve_anomaly))
        .route("/api/engine/anomaly/dismiss", post(api_engine_dismiss_anomaly))
        .route("/api/engine/override", post(api_engine_manual_override))
        .route("/api/engine/observe", post(api_engine_observe))
        .route("/api/engine/infer-kill-batch", post(api_engine_infer_kill_batch))
        .route("/api/engine/finalize", post(api_engine_finalize_match))
        .route("/api/engine/diagnostics", post(api_engine_diagnostics))
        .route("/api/engine/replay", post(api_engine_replay))
        .route(
            "/api/replay/benchmarks",
            get(api_replay_list_benchmarks).post(api_replay_save_benchmark),
        )
        .route("/api/replay/clean", post(api_replay_clean_data))
        .route("/api/forensic/record", post(api_forensic_record))
        .route("/api/forensic/sessions", get(api_forensic_sessions))
        .route("/api/forensic/export/{match_id}", get(api_forensic_export))
        .route("/api/forensic/clear", post(api_forensic_clear))
        .route("/api/proxy-image", post(api_proxy_image))
        .fallback(serve_static_fallback)
        .layer(CorsLayer::permissive())
        .with_state(state.clone());

    let addr: SocketAddr = ([0, 0, 0, 0], BROADCAST_PORT).into();
    match TcpListener::bind(addr).await {
        Ok(listener) => {
            state.listening.store(true, Ordering::Relaxed);
            *state.bind_error.write().await = None;
            if let Err(err) = axum::serve(listener, router).await {
                state.listening.store(false, Ordering::Relaxed);
                *state.bind_error.write().await = Some(format!("Axum server stopped: {err}"));
            }
        }
        Err(err) => {
            state.listening.store(false, Ordering::Relaxed);
            *state.bind_error.write().await =
                Some(format!("Gagal bind 0.0.0.0:{BROADCAST_PORT}: {err}"));
        }
    }
}

async fn api_lan_urls(State(state): State<BroadcastServerState>) -> Json<Value> {
    Json(state.status_payload().await)
}

async fn api_dummy_tick(State(state): State<BroadcastServerState>) -> Json<Value> {
    let tick = state.emit_dummy_tick().await;
    Json(json!({ "ok": true, "tick": tick }))
}

#[derive(Deserialize)]
struct ProxyImageRequest {
    url: String,
}

fn is_blocked_proxy_host(host: &str) -> bool {
    let h = host.trim().to_ascii_lowercase();
    if h.is_empty() || h == "localhost" || h.ends_with(".local") || h == "::1" || h == "[::1]" {
        return true;
    }
    if let Ok(ip) = h.trim_matches(|c| c == '[' || c == ']').parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
                    || v4.is_broadcast()
            }
            std::net::IpAddr::V6(v6) => v6.is_loopback() || v6.is_unspecified(),
        };
    }
    false
}

fn sniff_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
        return Some("image/png");
    }
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some("image/jpeg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a") {
        return Some("image/gif");
    }
    let head = std::str::from_utf8(&bytes[..bytes.len().min(256)]).unwrap_or("");
    if head.trim_start().starts_with("<svg") || head.contains("<svg") {
        return Some("image/svg+xml");
    }
    None
}

async fn api_proxy_image(Json(req): Json<ProxyImageRequest>) -> Response {
    let raw_url = req.url.trim();
    let parsed = match reqwest::Url::parse(raw_url) {
        Ok(u) if u.scheme() == "https" || u.scheme() == "http" => u,
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": "URL imej tidak sah." })),
            )
                .into_response();
        }
    };
    let host = parsed.host_str().unwrap_or("");
    if is_blocked_proxy_host(host) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "ok": false, "error": "Host URL tidak dibenarkan." })),
        )
            .into_response();
    }

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36")
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": format!("HTTP client error: {err}") })),
            )
                .into_response();
        }
    };

    let resp = match client.get(parsed).send().await {
        Ok(r) => r,
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": format!("Gagal muat turun imej: {err}") })),
            )
                .into_response();
        }
    };
    if !resp.status().is_success() {
        return (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "ok": false, "error": format!("Pelayan imej balas HTTP {}", resp.status().as_u16()) })),
        )
            .into_response();
    }
    let header_mime = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.split(';').next().unwrap_or("").trim().to_ascii_lowercase())
        .unwrap_or_default();

    let bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(err) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": format!("Gagal baca bait imej: {err}") })),
            )
                .into_response();
        }
    };
    const MAX_IMAGE_BYTES: usize = 15 * 1024 * 1024;
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(json!({ "ok": false, "error": "Saiz imej kosong atau melebihi 15MB." })),
        )
            .into_response();
    }

    let mime = if header_mime.starts_with("image/") {
        header_mime
    } else if let Some(sniffed) = sniff_image_mime(&bytes) {
        sniffed.to_string()
    } else {
        return (
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            Json(json!({ "ok": false, "error": "Pautan bukan fail gambar yang sah." })),
        )
            .into_response();
    };

    let mut out = Response::new(Body::from(bytes));
    *out.status_mut() = StatusCode::OK;
    if let Ok(hv) = HeaderValue::from_str(&mime) {
        out.headers_mut().insert(header::CONTENT_TYPE, hv);
    }
    out.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    );
    out
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CapturePreviewReq {
    window_id: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LoadImageReq {
    file_path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveProfileReq {
    profile_name: String,
    roi_config: ScoreboardRoiConfig,
}

fn jpeg_response(bytes: Vec<u8>) -> Response {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, HeaderValue::from_static("image/jpeg"))
        .header(header::CACHE_CONTROL, HeaderValue::from_static("no-store"))
        .body(Body::from(bytes))
        .unwrap_or_else(|_| (StatusCode::INTERNAL_SERVER_ERROR, "JPEG response error").into_response())
}

async fn api_capture_windows() -> Response {
    match tokio::task::spawn_blocking(list_windows).await {
        Ok(Ok(wins)) => Json(json!({ "ok": true, "windows": wins })).into_response(),
        Ok(Err(err)) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_capture_preview(
    State(state): State<BroadcastServerState>,
    Json(body): Json<CapturePreviewReq>,
) -> Response {
    match state.capture_window_bytes(body.window_id).await {
        Ok(bytes) => jpeg_response(bytes),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_capture_auto_roi(
    State(state): State<BroadcastServerState>,
    Json(body): Json<CapturePreviewReq>,
) -> Response {
    match state.capture_window_bytes(body.window_id).await {
        Ok(_) => {
            let frame_opt = state.active_frame.read().await.clone();
            let Some(frame) = frame_opt else {
                return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": "Tiada bingkai aktif" }))).into_response();
            };
            let res = tokio::task::spawn_blocking(move || {
                crate::broadcast::vision::auto_detect_scoreboard_roi(&frame)
            })
            .await;
            match res {
                Ok(auto) => {
                    if auto.detected {
                        state.adb.set_active_roi(auto.roi_config.clone()).await;
                    }
                    Json(json!({ "ok": true, "result": auto })).into_response()
                }
                Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
            }
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_capture_active(State(state): State<BroadcastServerState>) -> Response {
    let frame_opt = state.active_frame.read().await.clone();
    let Some(frame) = frame_opt else {
        return (StatusCode::NOT_FOUND, Json(json!({ "ok": false, "error": "Tiada bingkai aktif" }))).into_response();
    };
    match tokio::task::spawn_blocking(move || encode_rgba_to_jpeg(&frame, 88)).await {
        Ok(Ok(bytes)) => jpeg_response(bytes),
        Ok(Err(err)) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_capture_load_image(
    State(state): State<BroadcastServerState>,
    Json(body): Json<LoadImageReq>,
) -> Response {
    match state.load_image_path_bytes(body.file_path).await {
        Ok(bytes) => jpeg_response(bytes),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_capture_load_bytes(
    State(state): State<BroadcastServerState>,
    body: Bytes,
) -> Response {
    match state.load_image_raw_bytes(body.to_vec()).await {
        Ok(bytes) => jpeg_response(bytes),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_capture_luminance(
    State(state): State<BroadcastServerState>,
    Json(roi): Json<ScoreboardRoiConfig>,
) -> Response {
    match state.sample_active_luminance(roi).await {
        Ok(res) => Json(res).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_list_calibration_profiles(State(state): State<BroadcastServerState>) -> Response {
    match state.db.list_calibration_profiles() {
        Ok(profiles) => Json(json!({ "ok": true, "profiles": profiles })).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_save_calibration_profile(
    State(state): State<BroadcastServerState>,
    Json(body): Json<SaveProfileReq>,
) -> Response {
    let serialized = match serde_json::to_string(&body.roi_config) {
        Ok(s) => s,
        Err(err) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    };
    match state.db.save_calibration_profile(&body.profile_name, &serialized) {
        Ok(profile) => {
            state.adb.set_active_roi(body.roi_config).await;
            Json(json!({ "ok": true, "profile": profile })).into_response()
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_delete_calibration_profile(
    Path(name): Path<String>,
    State(state): State<BroadcastServerState>,
) -> Response {
    match state.db.delete_calibration_profile(&name) {
        Ok(deleted) => Json(json!({ "ok": true, "deleted": deleted })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdbConnectReq {
    target: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdbManualReq {
    anchor: ScrollAnchor,
    window_id: Option<u32>,
    #[serde(default)]
    roi_config: ScoreboardRoiConfig,
    profile: Option<AdbScrollProfileRow>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdbSchedulerStartReq {
    window_id: Option<u32>,
    teams_alive: i32,
    #[serde(default)]
    roi_config: ScoreboardRoiConfig,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdbTeamsReq {
    teams_alive: i32,
    #[serde(default)]
    slot_disappeared: bool,
}

async fn api_adb_status(State(state): State<BroadcastServerState>) -> Json<Value> {
    let status = state.adb.get_status().await;
    let profile = state.db.load_adb_scroll_profile(None).unwrap_or_default();
    Json(json!({ "ok": true, "status": status, "profile": profile }))
}

async fn api_adb_connect(
    State(state): State<BroadcastServerState>,
    Json(body): Json<AdbConnectReq>,
) -> Response {
    match state.adb.connect(&body.target).await {
        Ok(status) => Json(json!({ "ok": true, "status": status })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_adb_get_profile(State(state): State<BroadcastServerState>) -> Response {
    match state.db.load_adb_scroll_profile(None) {
        Ok(profile) => Json(json!({ "ok": true, "profile": profile })).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_adb_save_profile(
    State(state): State<BroadcastServerState>,
    Json(profile): Json<AdbScrollProfileRow>,
) -> Response {
    match state.db.save_adb_scroll_profile(&profile) {
        Ok(saved) => Json(json!({ "ok": true, "profile": saved })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_adb_manual_scroll(
    State(state): State<BroadcastServerState>,
    Json(body): Json<AdbManualReq>,
) -> Response {
    let prof = body
        .profile
        .unwrap_or_else(|| state.db.load_adb_scroll_profile(None).unwrap_or_default());
    let stored = state.adb.get_active_context().await;
    let win = body.window_id.or(stored.window_id);
    state.adb.set_active_context(win, body.roi_config.clone()).await;
    match state
        .adb
        .execute_anchor_step(body.anchor, &prof, win, &body.roi_config, &state)
        .await
    {
        Ok(maybe_bytes) => {
            let status = state.adb.get_status().await;
            let has_frame = maybe_bytes.is_some();
            Json(json!({
                "ok": true,
                "hasPreview": has_frame,
                "status": status
            }))
            .into_response()
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_adb_scheduler_start(
    State(state): State<BroadcastServerState>,
    Json(body): Json<AdbSchedulerStartReq>,
) -> Response {
    match state
        .adb
        .start_scheduler(body.window_id, body.teams_alive, body.roi_config, state.clone())
        .await
    {
        Ok(status) => Json(json!({ "ok": true, "status": status })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_adb_scheduler_stop(State(state): State<BroadcastServerState>) -> Json<Value> {
    state.adb.stop_scheduler(&state).await;
    let status = state.adb.get_status().await;
    Json(json!({ "ok": true, "status": status }))
}

async fn api_adb_scheduler_teams(
    State(state): State<BroadcastServerState>,
    Json(body): Json<AdbTeamsReq>,
) -> Json<Value> {
    state
        .adb
        .update_live_teams_alive(body.teams_alive, body.slot_disappeared, &state)
        .await;
    let status = state.adb.get_status().await;
    Json(json!({ "ok": true, "status": status }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetLabelPayloadItem {
    pub region_type: String,
    pub true_label: String,
    #[serde(default)]
    pub is_dimmed_row: bool,
    pub raw_crop_base64: String,
    #[serde(default = "default_manual_source")]
    pub source: String,
}

fn default_manual_source() -> String {
    "MANUAL_TRAINER".to_string()
}

pub fn decode_training_items(items: Vec<DatasetLabelPayloadItem>) -> Result<Vec<NewTrainingSample>, String> {
    let mut out = Vec::with_capacity(items.len());
    for it in items {
        let bytes = BASE64_STD
            .decode(it.raw_crop_base64.trim())
            .map_err(|e| format!("Base64 crop tidak sah: {e}"))?;
        out.push(NewTrainingSample {
            region_type: it.region_type,
            true_label: it.true_label,
            is_dimmed_row: it.is_dimmed_row,
            raw_crop_png: bytes,
            source: it.source,
        });
    }
    Ok(out)
}

async fn api_dataset_extract(
    State(state): State<BroadcastServerState>,
    Json(roi): Json<ScoreboardRoiConfig>,
) -> Response {
    match state.extract_active_dataset_crops(roi).await {
        Ok(res) => Json(json!({ "ok": true, "result": res })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_dataset_save_labels(
    State(state): State<BroadcastServerState>,
    Json(items): Json<Vec<DatasetLabelPayloadItem>>,
) -> Response {
    let decoded = match decode_training_items(items) {
        Ok(v) => v,
        Err(err) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    };
    match state.db.insert_training_samples(&decoded) {
        Ok(inserted) => {
            let stats = state.db.get_dataset_stats().ok();
            Json(json!({ "ok": true, "inserted": inserted, "stats": stats })).into_response()
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_dataset_stats(State(state): State<BroadcastServerState>) -> Response {
    match state.db.get_dataset_stats() {
        Ok(stats) => Json(json!({ "ok": true, "stats": stats })).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_dataset_export(State(state): State<BroadcastServerState>) -> Response {
    match state.export_python_dataset() {
        Ok(summary) => Json(json!({ "ok": true, "summary": summary })).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveRosterReq {
    match_id: String,
    entries: Vec<LobbyRosterEntry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterModelReq {
    version_tag: String,
    onnx_file_path: String,
    validation_accuracy: Option<f64>,
    training_samples_count: Option<i64>,
    domain: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResolveAnomalyReq {
    anomaly_id: i64,
    resolved_value: i32,
    #[serde(default = "default_true_flag")]
    promote_to_dataset: bool,
    slot_number: Option<i32>,
    row_index: Option<i32>,
    source: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DismissAnomalyReq {
    anomaly_id: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActivateModelReq {
    model_id: Option<i64>,
    version_tag: Option<String>,
    domain: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InferResultCropReq {
    image_base64: String,
    min_confidence: Option<f32>,
    min_margin: Option<f32>,
}

fn default_true_flag() -> bool {
    true
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManualOverrideReq {
    match_id: Option<String>,
    slot_number: i32,
    player_kills: Option<[u32; 4]>,
    alive_mask: Option<[bool; 4]>,
    is_eliminated: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReplayReq {
    folder_path: String,
    match_id: Option<String>,
    #[serde(default)]
    roi_config: ScoreboardRoiConfig,
}

async fn api_engine_snapshot(State(state): State<BroadcastServerState>) -> Response {
    let mid = state.match_state.read().await.settings.match_id.clone();
    match state.engine_snapshot(&mid).await {
        Ok(snap) => Json(json!({ "ok": true, "snapshot": snap })).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_save_settings(
    State(state): State<BroadcastServerState>,
    Json(settings): Json<MatchSettingsRow>,
) -> Response {
    match state.db.save_match_settings(&settings) {
        Ok(saved) => {
            let roster = state.db.list_lobby_roster(&saved.match_id).unwrap_or_default();
            state
                .match_state
                .write()
                .await
                .reload_settings_and_roster(saved.clone(), &roster);
            Json(json!({ "ok": true, "settings": saved })).into_response()
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_save_roster(
    State(state): State<BroadcastServerState>,
    Json(body): Json<SaveRosterReq>,
) -> Response {
    match state.db.upsert_lobby_roster(&body.match_id, &body.entries) {
        Ok(count) => {
            let settings = state
                .db
                .load_match_settings(&body.match_id)
                .unwrap_or_else(|_| MatchSettingsRow::default_for(&body.match_id));
            let roster = state.db.list_lobby_roster(&body.match_id).unwrap_or_default();
            let tick = {
                let mut ms = state.match_state.write().await;
                ms.reload_settings_and_roster(settings, &roster);
                let endgame_locked = state.adb.get_status().await.endgame_locked;
                ms.build_broadcast_tick(Vec::new(), endgame_locked, now_epoch_ms())
            };
            *state.latest_tick.write().await = Some(tick.clone());
            let _ = state.tx.send(tick.to_string());
            Json(json!({ "ok": true, "saved": count })).into_response()
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_save_visual_identities(
    State(state): State<BroadcastServerState>,
    Json(body): Json<SaveVisualIdentitiesReq>,
) -> Response {
    let mid = body.match_id.unwrap_or_else(|| "active-match".to_string());
    let rows: Vec<PlayerVisualIdentityRow> = body
        .entries
        .into_iter()
        .filter(|e| e.sobel_template_64x16.len() == 1024)
        .map(|e| PlayerVisualIdentityRow {
            match_id: mid.clone(),
            slot_number: e.slot_number,
            player_uid: e.player_uid,
            canonical_ign: e.canonical_ign,
            sobel_template_64x16: e.sobel_template_64x16,
            source: e.source.unwrap_or_else(|| "RAPIDOCR_BOOTSTRAP".to_string()),
        })
        .collect();
    match state.db.upsert_player_visual_identities(&mid, &rows) {
        Ok(saved) => Json(json!({ "ok": true, "saved": saved })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_list_visual_identities(
    axum::extract::Query(params): axum::extract::Query<std::collections::HashMap<String, String>>,
    State(state): State<BroadcastServerState>,
) -> Response {
    let mid = params
        .get("matchId")
        .map(|s| s.as_str())
        .unwrap_or("active-match");
    let slot = params.get("slot").and_then(|s| s.parse::<i32>().ok());
    match state.db.list_player_visual_identities(mid, slot) {
        Ok(entries) => Json(json!({ "ok": true, "entries": entries })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveVisualIdentityItem {
    slot_number: i32,
    player_uid: String,
    canonical_ign: String,
    sobel_template_64x16: Vec<u8>,
    source: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveVisualIdentitiesReq {
    match_id: Option<String>,
    entries: Vec<SaveVisualIdentityItem>,
}

async fn api_engine_register_model(
    State(state): State<BroadcastServerState>,
    Json(body): Json<RegisterModelReq>,
) -> Response {
    let dom = crate::broadcast::inference::ModelDomain::from_opt_str(body.domain.as_deref());
    let onnx_status = match state
        .onnx
        .hot_reload_domain(dom, &body.version_tag, &body.onnx_file_path)
        .await
    {
        Ok(st) => st,
        Err(err) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    };
    match state.db.register_and_activate_model_for_domain(
        &body.version_tag,
        &body.onnx_file_path,
        body.validation_accuracy,
        body.training_samples_count,
        dom.as_str(),
        true,
    ) {
        Ok(rec) => Json(json!({ "ok": true, "model": rec, "onnxStatus": onnx_status })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_activate_model(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ActivateModelReq>,
) -> Response {
    let rec = match state.db.set_active_model_for_domain(
        body.model_id,
        body.version_tag.as_deref(),
        body.domain.as_deref(),
    ) {
        Ok(r) => r,
        Err(err) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    };
    let dom = crate::broadcast::inference::ModelDomain::from_opt_str(Some(&rec.domain));
    match state
        .onnx
        .hot_reload_domain(dom, &rec.version_tag, &rec.onnx_file_path)
        .await
    {
        Ok(onnx_status) => Json(json!({ "ok": true, "model": rec, "onnxStatus": onnx_status })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_infer_result_crop(
    State(state): State<BroadcastServerState>,
    Json(body): Json<InferResultCropReq>,
) -> Response {
    let dom = crate::broadcast::inference::ModelDomain::ResultGold;
    let Some(model) = state.onnx.get_loaded_domain(dom).await else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "ok": false, "error": "Tiada model aktif RESULT_GOLD dimuatkan." })),
        )
            .into_response();
    };
    let min_c = body.min_confidence.unwrap_or(0.80).clamp(0.30, 0.99);
    let min_m = body.min_margin.unwrap_or(0.12).clamp(0.01, 0.90);
    let img_b64 = body.image_base64;
    let res = tokio::task::spawn_blocking(move || {
        crate::broadcast::inference::infer_result_crop_base64(&model, &img_b64, min_c, min_m)
    })
    .await;
    match res {
        Ok(Ok(out)) => Json(json!({ "ok": true, "result": out })).into_response(),
        Ok(Err(err)) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_engine_recent_anomalies(State(state): State<BroadcastServerState>) -> Response {
    let mid = state.match_state.read().await.settings.match_id.clone();
    match state.db.list_recent_anomalies(&mid, 80) {
        Ok(rows) => {
            let list: Vec<Value> = rows
                .into_iter()
                .map(|a| {
                    json!({
                        "id": a.id,
                        "matchId": a.match_id,
                        "slotNumber": a.slot_number,
                        "rowIndex": a.row_index,
                        "previousValue": a.previous_value,
                        "candidate1Val": a.candidate_1_val,
                        "candidate1Score": a.candidate_1_score,
                        "candidate2Val": a.candidate_2_val,
                        "candidate2Score": a.candidate_2_score,
                        "rejectionReason": a.rejection_reason,
                        "croppedRoiBase64": BASE64_STD.encode(&a.cropped_roi_png),
                        "resolvedValue": a.resolved_value,
                        "promotedToDataset": a.promoted_to_dataset,
                        "createdAt": a.created_at,
                    })
                })
                .collect();
            Json(json!({ "ok": true, "anomalies": list })).into_response()
        }
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_resolve_anomaly(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ResolveAnomalyReq>,
) -> Response {
    let src = body.source.as_deref().unwrap_or("ANOMALY_RESOLVER");
    match state
        .apply_anomaly_resolution(
            Some(body.anomaly_id),
            body.slot_number,
            body.row_index,
            body.resolved_value,
            body.promote_to_dataset,
            false,
            src,
        )
        .await
    {
        Ok(res) => Json(res).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_dismiss_anomaly(
    State(state): State<BroadcastServerState>,
    Json(body): Json<DismissAnomalyReq>,
) -> Response {
    match state
        .apply_anomaly_resolution(Some(body.anomaly_id), None, None, -1, false, true, "DISMISSED")
        .await
    {
        Ok(res) => Json(res).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_infer_kill_batch(
    State(state): State<BroadcastServerState>,
    body: Bytes,
) -> Response {
    match state.onnx.infer_kill_batch_binary(&body).await {
        Ok(preds) => Json(json!(preds)).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_engine_observe(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ObserveBatchRequest>,
) -> Json<Value> {
    let endgame = state.adb.get_status().await.endgame_locked;
    let now = now_epoch_ms();
    let (resp, tick) = {
        let mut ms = state.match_state.write().await;
        let r = ms.physics.process_observe(&body, now, Some(&state.db));
        let mut t = None;
        if !r.committed_slots.is_empty() {
            ms.state_rev += 1;
            t = Some(ms.build_broadcast_tick(Vec::new(), endgame, body.sim_now_ms.unwrap_or(now)));
        }
        (r, t)
    };
    if let Some(t) = tick {
        *state.latest_tick.write().await = Some(t.clone());
        let _ = state.tx.send(t.to_string());
    }
    let watch_count = resp.afterlife_watch.len();
    if !resp.anomalies.is_empty() {
        for a in &resp.anomalies {
            let _ = state.tx.send(
                json!({
                    "type": "ANOMALY_ALERT",
                    "slot": a.slot,
                    "playerUid": a.player_uid,
                    "candidateKills": a.candidate_kills,
                    "rejectionReason": a.reason,
                })
                .to_string(),
            );
        }
    }
    let _ = state.tx.send(
        json!({
            "type": "PHYSICS_STATUS",
            "directive": resp.directive,
            "pendingUnattributedDeaths": resp.pending_unattributed_deaths,
            "confirmedNonKillDeaths": resp.confirmed_non_kill_deaths,
            "strictCeiling": resp.strict_ceiling,
            "afterlifeWatchCount": watch_count,
        })
        .to_string(),
    );
    Json(json!(resp))
}

async fn api_engine_finalize_match(State(state): State<BroadcastServerState>) -> Response {
    Json(state.finalize_match_and_broadcast().await).into_response()
}

async fn api_engine_diagnostics(State(state): State<BroadcastServerState>) -> Response {
    let report = diagnostics::run_desktop_diagnostics(&state).await;
    Json(json!({ "ok": true, "report": report })).into_response()
}

async fn api_engine_manual_override(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ManualOverrideReq>,
) -> Response {
    let endgame = state.adb.get_status().await.endgame_locked;
    let tick_res = {
        let mut ms = state.match_state.write().await;
        let _ = body.match_id;
        ms.manual_override(
            body.slot_number,
            body.player_kills,
            body.alive_mask,
            body.is_eliminated,
            Some(&state.db),
        )
        .map(|_| ms.build_broadcast_tick(Vec::new(), endgame, now_epoch_ms()))
    };
    match tick_res {
        Ok(tick) => {
            *state.latest_tick.write().await = Some(tick.clone());
            let _ = state.tx.send(tick.to_string());
            Json(json!({ "ok": true, "tick": tick })).into_response()
        }
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_replay_list_benchmarks(State(state): State<BroadcastServerState>) -> Response {
    match state.db.list_replay_benchmark_runs(50) {
        Ok(runs) => Json(json!({ "ok": true, "runs": runs })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_replay_save_benchmark(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ReplayBenchmarkRunRow>,
) -> Response {
    match state.db.insert_replay_benchmark_run(&body) {
        Ok(id) => Json(json!({ "ok": true, "id": id })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_replay_clean_data(State(state): State<BroadcastServerState>) -> Response {
    match state.db.clean_replay_data() {
        Ok(deleted) => Json(json!({ "ok": true, "deletedRows": deleted })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn api_forensic_record(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ForensicRecordRequest>,
) -> Response {
    let dir = state.app_data_dir.clone();
    match tokio::task::spawn_blocking(move || record_forensic_event(&dir, &body)).await {
        Ok(Ok(val)) => Json(val).into_response(),
        Ok(Err(err)) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_forensic_sessions(State(state): State<BroadcastServerState>) -> Response {
    let dir = state.app_data_dir.clone();
    let root_str = forensic_root(&state.app_data_dir).to_string_lossy().to_string();
    match tokio::task::spawn_blocking(move || list_forensic_sessions(&dir)).await {
        Ok(Ok(sessions)) => Json(json!({
            "ok": true,
            "rootDir": root_str,
            "sessions": sessions,
        }))
        .into_response(),
        Ok(Err(err)) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_forensic_export(
    State(state): State<BroadcastServerState>,
    Path(match_id): Path<String>,
) -> Response {
    let dir = state.app_data_dir.clone();
    match tokio::task::spawn_blocking(move || export_forensic_session_zip(&dir, &match_id)).await {
        Ok(Ok((filename, bytes))) => {
            let mut headers = axum::http::HeaderMap::new();
            headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/zip"),
            );
            if let Ok(disp) = HeaderValue::from_str(&format!(
                "attachment; filename=\"{filename}\""
            )) {
                headers.insert(header::CONTENT_DISPOSITION, disp);
            }
            (StatusCode::OK, headers, bytes).into_response()
        }
        Ok(Err(err)) => (StatusCode::NOT_FOUND, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_forensic_clear(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ForensicClearRequest>,
) -> Response {
    let dir = state.app_data_dir.clone();
    match tokio::task::spawn_blocking(move || clear_forensic_sessions(&dir, body.match_id.as_deref())).await {
        Ok(Ok(removed)) => Json(json!({ "ok": true, "removedSessions": removed })).into_response(),
        Ok(Err(err)) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "ok": false, "error": err.to_string() }))).into_response(),
    }
}

async fn api_engine_replay(
    State(state): State<BroadcastServerState>,
    Json(body): Json<ReplayReq>,
) -> Response {
    let mid = body.match_id.unwrap_or_else(|| "active-match".to_string());
    match state
        .run_replay_benchmark(body.folder_path, mid, body.roi_config)
        .await
    {
        Ok(report) => Json(json!({ "ok": true, "report": report })).into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": err }))).into_response(),
    }
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<BroadcastServerState>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_ws_client(socket, state))
}

async fn handle_ws_client(socket: WebSocket, state: BroadcastServerState) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let mut rx = state.tx.subscribe();

    if let Some(latest) = state.latest_tick.read().await.clone() {
        let _ = ws_tx.send(Message::Text(latest.to_string().into())).await;
    }

    let mut forward_task = tokio::spawn(async move {
        loop {
            match rx.recv().await {
                Ok(msg) => {
                    if ws_tx.send(Message::Text(msg.into())).await.is_err() {
                        break;
                    }
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => break,
            }
        }
    });

    while let Some(Ok(msg)) = ws_rx.next().await {
        match msg {
            Message::Text(txt) => {
                if let Ok(parsed) = serde_json::from_str::<Value>(&txt) {
                    let cmd_type = parsed.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    match cmd_type {
                        "TRIGGER_DUMMY_TICK" => {
                            let _ = state.emit_dummy_tick().await;
                        }
                        "PING" => {
                            let ack = json!({
                                "type": "PONG",
                                "seq": state.seq.load(Ordering::Relaxed)
                            });
                            let _ = state.tx.send(ack.to_string());
                        }
                        "HIDE_ALL_HUD" | "FORCE_SHOW_OVERALL" | "TRIGGER_KILL_LEADER" | "TOGGLE_SIDEBAR" => {
                            let mut cmd_msg = parsed.clone();
                            if cmd_type == "TRIGGER_KILL_LEADER" && cmd_msg.get("payload").is_none() {
                                let top_killer = {
                                    let ms = state.match_state.read().await;
                                    ms.sorted_leaderboard()
                                        .into_iter()
                                        .max_by_key(|t| t.team_kills)
                                };
                                if let Some(tk) = top_killer {
                                    cmd_msg["payload"] = json!({
                                        "slotNumber": tk.slot_number,
                                        "teamTag": tk.team_tag,
                                        "teamName": tk.team_name,
                                        "teamKills": tk.team_kills,
                                    });
                                }
                            }
                            let _ = state.tx.send(cmd_msg.to_string());
                        }
                        "RESOLVE_ANOMALY" => {
                            let anomaly_id = parsed.get("anomalyId").and_then(|v| v.as_i64());
                            let slot_number = parsed.get("slotNumber").and_then(|v| v.as_i64()).map(|n| n as i32);
                            let row_index = parsed.get("rowIndex").and_then(|v| v.as_i64()).map(|n| n as i32);
                            let resolved_value = parsed.get("resolvedValue").and_then(|v| v.as_i64()).unwrap_or(-1) as i32;
                            let promote = parsed.get("promoteToDataset").and_then(|v| v.as_bool()).unwrap_or(true);
                            let dismiss = parsed.get("dismiss").and_then(|v| v.as_bool()).unwrap_or(false);
                            let source = parsed.get("source").and_then(|v| v.as_str()).unwrap_or("TABLET_CONFIRMED");
                            let _ = state
                                .apply_anomaly_resolution(anomaly_id, slot_number, row_index, resolved_value, promote, dismiss, source)
                                .await;
                        }
                        "OVERRIDE_TEAM" => {
                            if let Some(slot) = parsed.get("slotNumber").and_then(|v| v.as_i64()).map(|n| n as i32) {
                                let player_kills = parsed.get("playerKills").and_then(|v| serde_json::from_value::<[u32; 4]>(v.clone()).ok());
                                let alive_mask = parsed.get("aliveMask").and_then(|v| serde_json::from_value::<[bool; 4]>(v.clone()).ok());
                                let is_eliminated = parsed.get("isEliminated").and_then(|v| v.as_bool());
                                let endgame = state.adb.get_status().await.endgame_locked;
                                let tick_res = {
                                    let mut ms = state.match_state.write().await;
                                    ms.manual_override(slot, player_kills, alive_mask, is_eliminated, Some(&state.db))
                                        .map(|_| ms.build_broadcast_tick(Vec::new(), endgame, now_epoch_ms()))
                                };
                                if let Ok(tick) = tick_res {
                                    *state.latest_tick.write().await = Some(tick.clone());
                                    let _ = state.tx.send(tick.to_string());
                                }
                            }
                        }
                        "ADB_TOGGLE_PAUSE" => {
                            let new_status = state.toggle_adb_pause().await;
                            let msg_out = json!({ "type": "ADB_STATUS", "status": new_status });
                            let _ = state.tx.send(msg_out.to_string());
                        }
                        "FINALIZE_MATCH" => {
                            let _ = state.finalize_match_and_broadcast().await;
                        }
                        _ => {
                            // Relay producer deck control acknowledgments cleanly for Phase 1 testing
                            if !cmd_type.is_empty() {
                                let ack = json!({
                                    "type": "DECK_ACK",
                                    "command": cmd_type,
                                    "payload": parsed
                                });
                                let _ = state.tx.send(ack.to_string());
                            }
                        }
                    }
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    forward_task.abort();
    let _ = (&mut forward_task).await;
}

async fn serve_asset_file(
    Path(raw_path): Path<String>,
    State(state): State<BroadcastServerState>,
) -> Response {
    let rel = StdPath::new(raw_path.trim_start_matches(['/', '\\']));
    if rel.as_os_str().is_empty()
        || rel.components().any(|c| {
            matches!(
                c,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return (StatusCode::BAD_REQUEST, "Invalid asset path").into_response();
    }

    // 1. Check <app_data_dir>/assets/{path} for local team logos first
    let mut found_canon: Option<PathBuf> = None;
    if let Ok(base_canon) = std::fs::canonicalize(&state.assets_dir) {
        let candidate = base_canon.join(rel);
        if let Ok(p) = std::fs::canonicalize(&candidate) {
            if p.starts_with(&base_canon) && p.is_file() {
                found_canon = Some(p);
            }
        }
    }

    // 2. Check validated active hot web-bundle in %APPDATA%/.../web-bundles/<version>/assets/
    if found_canon.is_none() {
        if let Some(ota_dir) = state.ota.active_bundle_dir().await {
            let ota_assets = ota_dir.join("assets");
            if let Ok(ota_canon) = std::fs::canonicalize(&ota_assets) {
                let candidate = ota_canon.join(rel);
                if let Ok(p) = std::fs::canonicalize(&candidate) {
                    if p.starts_with(&ota_canon) && p.is_file() {
                        found_canon = Some(p);
                    }
                }
            }
        }
    }

    // 3. Fallback to embedded Vite bundle inside the running executable
    let mut found_bytes: Option<(Vec<u8>, String)> = None;
    if found_canon.is_none() {
        let embedded_key = format!("assets/{}", rel.to_string_lossy().replace('\\', "/"));
        if let Some(bytes) = state.resolve_embedded_asset(&embedded_key) {
            found_bytes = Some((bytes, embedded_key));
        }
    }

    // 4. Fallback to <dist_dir>/assets/{path} for dev builds & unit tests
    if found_canon.is_none() && found_bytes.is_none() {
        if let Some(dist_dir) = &state.dist_dir {
            let dist_assets = dist_dir.join("assets");
            if let Ok(dist_canon) = std::fs::canonicalize(&dist_assets) {
                let candidate = dist_canon.join(rel);
                if let Ok(p) = std::fs::canonicalize(&candidate) {
                    if p.starts_with(&dist_canon) && p.is_file() {
                        found_canon = Some(p);
                    }
                }
            }
        }
    }

    let (bytes, ext_source) = if let Some((b, name)) = found_bytes {
        (b, name)
    } else if let Some(canon) = found_canon {
        let b = match tokio::fs::read(&canon).await {
            Ok(b) => b,
            Err(_) => return (StatusCode::NOT_FOUND, "Asset unreadable").into_response(),
        };
        (b, canon.to_string_lossy().to_string())
    } else {
        return (StatusCode::NOT_FOUND, "Asset not found").into_response();
    };

    let content_type = match StdPath::new(&ext_source)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("js") | Some("mjs") => "application/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("woff2") => "font/woff2",
        Some("json") => "application/json",
        _ => "application/octet-stream",
    };

    Response::builder()
        .status(StatusCode::OK)
        .header(
            header::CONTENT_TYPE,
            HeaderValue::from_static(content_type),
        )
        .header(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=300"),
        )
        .body(Body::from(bytes))
        .unwrap_or_else(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Asset response error").into_response())
}

async fn resolve_spa_index_html(state: &BroadcastServerState) -> Option<String> {
    // 1. Validated active hot web-bundle in %APPDATA%/.../web-bundles/<version>/index.html
    if let Some(ota_dir) = state.ota.active_bundle_dir().await {
        let index_path = ota_dir.join("index.html");
        if let Ok(html) = tokio::fs::read_to_string(&index_path).await {
            return Some(html);
        }
    }
    // 2. Embedded executable assets
    if let Some(bytes) = state.resolve_embedded_asset("index.html") {
        if let Ok(html) = String::from_utf8(bytes) {
            return Some(html);
        }
    }
    // 3. Dev / unit-test dist_dir fallback
    if let Some(dist_dir) = &state.dist_dir {
        let index_path = dist_dir.join("index.html");
        if let Ok(html) = tokio::fs::read_to_string(&index_path).await {
            return Some(html);
        }
    }
    None
}

async fn serve_studio_page(State(state): State<BroadcastServerState>) -> Response {
    if let Some(html) = resolve_spa_index_html(&state).await {
        return Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8"))
            .header(header::CACHE_CONTROL, HeaderValue::from_static("no-store"))
            .body(Body::from(html))
            .unwrap_or_else(|_| Html(OVERLAY_TEST_HTML).into_response());
    }
    Html(OVERLAY_TEST_HTML).into_response()
}

async fn serve_static_fallback(
    uri: axum::http::Uri,
    State(state): State<BroadcastServerState>,
) -> Response {
    let raw = uri.path().trim_start_matches(['/', '\\']);
    if raw.starts_with("api/") || raw == "ws" || raw == "sw.js" {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    }
    if !raw.is_empty() && raw.contains('.') {
        let rel = StdPath::new(raw);
        let safe = !rel.components().any(|c| {
            matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_))
        });
        if safe {
            // 1. Active OTA bundle
            if let Some(ota_dir) = state.ota.active_bundle_dir().await {
                if let Ok(base) = std::fs::canonicalize(&ota_dir) {
                    if let Ok(p) = std::fs::canonicalize(base.join(rel)) {
                        if p.starts_with(&base) && p.is_file() {
                            if let Ok(bytes) = tokio::fs::read(&p).await {
                                return static_bytes_response(bytes, raw);
                            }
                        }
                    }
                }
            }
            // 2. Embedded assets
            if let Some(bytes) = state.resolve_embedded_asset(raw) {
                return static_bytes_response(bytes, raw);
            }
            // 3. Dev dist_dir
            if let Some(dist_dir) = &state.dist_dir {
                if let Ok(base) = std::fs::canonicalize(dist_dir) {
                    if let Ok(p) = std::fs::canonicalize(base.join(rel)) {
                        if p.starts_with(&base) && p.is_file() {
                            if let Ok(bytes) = tokio::fs::read(&p).await {
                                return static_bytes_response(bytes, raw);
                            }
                        }
                    }
                }
            }
        }
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    }
    serve_studio_page(State(state)).await
}

fn static_bytes_response(bytes: Vec<u8>, path_hint: &str) -> Response {
    let ct = match StdPath::new(path_hint)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("js") | Some("mjs") => "application/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("json") | Some("webmanifest") => "application/json",
        _ => "application/octet-stream",
    };
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, HeaderValue::from_static(ct))
        .header(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"))
        .body(Body::from(bytes))
        .unwrap_or_else(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Response error").into_response())
}

async fn api_ota_status(State(state): State<BroadcastServerState>) -> Json<Value> {
    match state.ota.current_state() {
        Ok(st) => Json(json!({ "ok": true, "state": st, "currentExeVersion": env!("CARGO_PKG_VERSION") })),
        Err(e) => Json(json!({ "ok": false, "error": e })),
    }
}

async fn api_ota_check(State(state): State<BroadcastServerState>) -> Json<Value> {
    match state.ota.check_update().await {
        Ok(res) => Json(json!(res)),
        Err(e) => Json(json!({ "updateAvailable": false, "error": e, "message": e })),
    }
}

async fn api_ota_apply(State(state): State<BroadcastServerState>) -> (StatusCode, Json<Value>) {
    match state.ota.apply_update().await {
        Ok(res) => (StatusCode::OK, Json(json!(res))),
        Err(e) => (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": e }))),
    }
}

async fn api_ota_confirm(State(state): State<BroadcastServerState>) -> Json<Value> {
    match state.ota.confirm_healthy().await {
        Ok(st) => Json(json!({ "ok": true, "state": st })),
        Err(e) => Json(json!({ "ok": false, "error": e })),
    }
}

async fn api_ota_rollback(State(state): State<BroadcastServerState>) -> Json<Value> {
    match state.ota.rollback("MANUAL_OR_API_ROLLBACK").await {
        Ok(st) => Json(json!({ "ok": true, "state": st })),
        Err(e) => Json(json!({ "ok": false, "error": e })),
    }
}

async fn api_sidecar_status(State(state): State<BroadcastServerState>) -> Json<Value> {
    Json(json!(state.sidecar.status().await))
}

async fn api_sidecar_restart(State(state): State<BroadcastServerState>) -> Json<Value> {
    let mgr = state.sidecar.clone();
    let dir = state.app_data_dir.clone();
    let _ = tokio::task::spawn_blocking(move || mgr.restart(&dir)).await;
    tokio::time::sleep(std::time::Duration::from_millis(600)).await;
    Json(json!(state.sidecar.status().await))
}

async fn serve_overlay_page(State(state): State<BroadcastServerState>) -> Response {
    if let Some(html) = resolve_spa_index_html(&state).await {
        return Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8"))
            .header(header::CACHE_CONTROL, HeaderValue::from_static("no-store"))
            .body(Body::from(html))
            .unwrap_or_else(|_| Html(OVERLAY_TEST_HTML).into_response());
    }
    Html(OVERLAY_TEST_HTML).into_response()
}

async fn serve_deck_page(State(state): State<BroadcastServerState>) -> Response {
    if let Some(html) = resolve_spa_index_html(&state).await {
        return Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8"))
            .header(header::CACHE_CONTROL, HeaderValue::from_static("no-store"))
            .body(Body::from(html))
            .unwrap_or_else(|_| Html(DECK_TEST_HTML).into_response());
    }
    Html(DECK_TEST_HTML).into_response()
}

const OVERLAY_TEST_HTML: &str = r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>ScrimHub OBS Overlay Monitor</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 20px; background: rgba(7, 8, 12, 0.94); color: #f4f4f5;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .bar {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 14px; border-radius: 12px; background: #12141c;
      border: 1px solid rgba(255,255,255,0.1); margin-bottom: 14px;
    }
    .pill {
      display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700;
      padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(215,255,0,0.35);
      background: rgba(215,255,0,0.12); color: #d7ff00;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #d7ff00; }
    .pill.off { border-color: rgba(244,63,94,0.45); background: rgba(244,63,94,0.14); color: #fda4af; }
    .pill.off .dot { background: #fb7185; }
    .stats { display: flex; gap: 14px; font-size: 12px; color: #a1a1aa; font-variant-numeric: tabular-nums; }
    .stats b { color: #fafafa; }
    pre {
      margin: 0; padding: 14px; border-radius: 12px; background: #0b0c10;
      border: 1px solid rgba(255,255,255,0.09); overflow: auto; max-height: calc(100vh - 110px);
      font-size: 12px; line-height: 1.5; color: #e4e4e7;
    }
  </style>
</head>
<body>
  <div class="bar">
    <div id="statusPill" class="pill off"><span class="dot"></span><span id="statusText">CONNECTING WS...</span></div>
    <div class="stats">
      <span>Route: <b>/overlay</b></span>
      <span>Seq: <b id="seqVal">0</b></span>
      <span>Teams Alive: <b id="teamsVal">--</b></span>
      <span>Remaining: <b id="remVal">--</b></span>
    </div>
  </div>
  <pre id="jsonBox">Waiting for BROADCAST_TICK over ws://.../ws ...</pre>
  <script>
    const pill = document.getElementById('statusPill');
    const statusText = document.getElementById('statusText');
    const seqVal = document.getElementById('seqVal');
    const teamsVal = document.getElementById('teamsVal');
    const remVal = document.getElementById('remVal');
    const jsonBox = document.getElementById('jsonBox');

    function connect() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}/ws`);
      ws.onopen = () => {
        pill.className = 'pill';
        statusText.textContent = 'WS CONNECTED (OBS)';
      };
      ws.onclose = () => {
        pill.className = 'pill off';
        statusText.textContent = 'RECONNECTING...';
        setTimeout(connect, 1000);
      };
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === 'BROADCAST_TICK') {
            seqVal.textContent = data.seq ?? 0;
            teamsVal.textContent = data.teamsAlive ?? '--';
            remVal.textContent = data.playersRemaining ?? '--';
          }
          jsonBox.textContent = JSON.stringify(data, null, 2);
        } catch {
          jsonBox.textContent = ev.data;
        }
      };
    }
    connect();
  </script>
</body>
</html>
"#;

const DECK_TEST_HTML: &str = r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
  <title>ScrimHub LAN Producer Deck</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 16px; background: #07080b; color: #f4f4f5;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    }
    .card {
      background: #11131a; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px;
      padding: 14px; margin-bottom: 12px;
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .badge {
      padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 700;
      background: rgba(16,185,129,0.16); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.4);
    }
    .badge.off { background: rgba(244,63,94,0.16); color: #fda4af; border-color: rgba(244,63,94,0.4); }
    .btns { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
    button {
      min-height: 44px; padding: 0 16px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14);
      font-size: 13px; font-weight: 700; cursor: pointer; background: #1c1f2b; color: #f4f4f5;
    }
    button.primary { background: #d7ff00; color: #09090b; border-color: #d7ff00; }
    pre {
      margin: 0; padding: 12px; border-radius: 10px; background: #090a0e; color: #d4d4d8;
      font-family: ui-monospace, Consolas, monospace; font-size: 12px; overflow: auto; max-height: 60vh;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="row">
      <div>
        <div style="font-size:15px;font-weight:800;">ScrimHub Producer Deck (LAN)</div>
        <div style="font-size:12px;color:#a1a1aa;">Bidirectional WS Control &amp; Tick Monitor (/deck)</div>
      </div>
      <span id="connBadge" class="badge off">CONNECTING...</span>
    </div>
    <div class="btns">
      <button class="primary" onclick="sendCmd('TRIGGER_DUMMY_TICK')">Fire Dummy Tick (WS)</button>
      <button onclick="sendCmd('PING')">Send Ping</button>
    </div>
  </div>
  <div class="card">
    <pre id="out">Waiting for WS stream...</pre>
  </div>
  <script>
    let ws = null;
    const badge = document.getElementById('connBadge');
    const out = document.getElementById('out');
    function connect() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${location.host}/ws`);
      ws.onopen = () => { badge.className = 'badge'; badge.textContent = 'CONNECTED'; };
      ws.onclose = () => { badge.className = 'badge off'; badge.textContent = 'OFFLINE'; setTimeout(connect, 1000); };
      ws.onmessage = (ev) => {
        try { out.textContent = JSON.stringify(JSON.parse(ev.data), null, 2); }
        catch { out.textContent = ev.data; }
      };
    }
    function sendCmd(type) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type, at: Date.now() }));
      }
    }
    connect();
  </script>
</body>
</html>
"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn dummy_tick_broadcasts_and_status_reports_ten_tables() {
        let tmp = std::env::temp_dir().join(format!(
            "scrimhub_srv_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let db = BroadcastDb::open_in_dir(&tmp).expect("db open");
        let assets = tmp.join("assets");
        std::fs::create_dir_all(&assets).unwrap();
        let state = BroadcastServerState::new(db, assets);
        let mut rx = state.tx.subscribe();

        let tick = state.emit_dummy_tick().await;
        assert_eq!(tick.get("type").and_then(|v| v.as_str()), Some("BROADCAST_TICK"));
        assert_eq!(tick.get("seq").and_then(|v| v.as_u64()), Some(1));

        let msg = rx.recv().await.expect("broadcast receiver got tick");
        assert!(msg.contains("\"BROADCAST_TICK\""));

        let status = state.status_payload().await;
        assert_eq!(status.get("dbTables").and_then(|v| v.as_u64()), Some(15));
        assert!(!detect_lan_ipv4().is_empty());

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
