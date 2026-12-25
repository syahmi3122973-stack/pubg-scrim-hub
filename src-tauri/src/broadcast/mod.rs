pub mod adb;
pub mod capture;
pub mod db;
pub mod diagnostics;
pub mod forensic;
pub mod inference;
pub mod ota;
pub mod physics;
pub mod server;
pub mod sidecar;
pub mod state;
pub mod vision;
pub mod vision_identity;
pub mod vision_preprocess;

use std::path::PathBuf;

use serde_json::{json, Value};
use tauri::ipc::Response as IpcResponse;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use adb::{AdbSchedulerStatus, ScrollAnchor};
use capture::{encode_rgba_to_jpeg, list_windows, CaptureWindowInfo};
use diagnostics::DiagnosticReport;
use ota::{OtaApplyResult, OtaCheckResult};
use physics::{ObserveBatchRequest, ObserveBatchResponse};
use sidecar::SidecarStatus;
use db::{
    AdbScrollProfileRow, AppOtaStateRow, BroadcastDb, CalibrationProfileRow, DatasetExportSummary,
    DatasetStats, LobbyRosterEntry, MatchSettingsRow,
};
use server::{decode_training_items, BroadcastServerState, DatasetLabelPayloadItem};
use state::{now_epoch_ms, OfflineReplayReport};
use vision::{LuminanceSampleResult, ScoreboardRoiConfig};
use vision_preprocess::DatasetExtractionResult;

pub struct ManagedBroadcast(pub BroadcastServerState);

pub fn init_engine(app: &AppHandle) -> Result<BroadcastServerState, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let db = BroadcastDb::open_in_dir(&app_data_dir)?;
    let assets_dir = app_data_dir.join("assets");
    std::fs::create_dir_all(&assets_dir)
        .map_err(|e| format!("Failed creating assets dir {}: {e}", assets_dir.display()))?;

    let state = BroadcastServerState::new(db, assets_dir).with_app_handle(app.clone());
    let sidecar_state = state.sidecar.clone();
    let sidecar_data_dir = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        sidecar_state.start(&sidecar_data_dir);
    });
    let autoload_state = state.clone();
    tauri::async_runtime::spawn(async move {
        autoload_state.try_autoload_active_model().await;
    });
    let srv_state = state.clone();
    tauri::async_runtime::spawn(async move {
        server::start_server(srv_state).await;
    });
    Ok(state)
}

#[tauri::command]
pub async fn get_lan_urls(state: State<'_, ManagedBroadcast>) -> Result<Value, String> {
    Ok(state.0.status_payload().await)
}

#[tauri::command]
pub async fn emit_dummy_tick(state: State<'_, ManagedBroadcast>) -> Result<Value, String> {
    Ok(state.0.emit_dummy_tick().await)
}

#[tauri::command]
pub async fn list_capture_windows() -> Result<Vec<CaptureWindowInfo>, String> {
    tokio::task::spawn_blocking(list_windows)
        .await
        .map_err(|e| format!("Window enumeration task failed: {e}"))?
}

#[tauri::command]
pub async fn capture_window_preview(
    window_id: u32,
    state: State<'_, ManagedBroadcast>,
) -> Result<IpcResponse, String> {
    let bytes = state.0.capture_window_bytes(window_id).await?;
    Ok(IpcResponse::new(bytes))
}

#[tauri::command]
pub async fn get_active_frame_preview(state: State<'_, ManagedBroadcast>) -> Result<IpcResponse, String> {
    let frame_opt = state.0.active_frame.read().await.clone();
    let Some(frame) = frame_opt else {
        return Err("Tiada bingkai aktif".to_string());
    };
    let bytes = tokio::task::spawn_blocking(move || encode_rgba_to_jpeg(&frame, 88))
        .await
        .map_err(|e| format!("Encode task failed: {e}"))??;
    Ok(IpcResponse::new(bytes))
}

#[tauri::command]
pub async fn load_image_preview(
    file_path: String,
    state: State<'_, ManagedBroadcast>,
) -> Result<IpcResponse, String> {
    let bytes = state.0.load_image_path_bytes(file_path).await?;
    Ok(IpcResponse::new(bytes))
}

#[tauri::command]
pub async fn load_image_bytes_preview(
    bytes: Vec<u8>,
    state: State<'_, ManagedBroadcast>,
) -> Result<IpcResponse, String> {
    let out = state.0.load_image_raw_bytes(bytes).await?;
    Ok(IpcResponse::new(out))
}

#[tauri::command]
pub async fn pick_screenshot_file(app: AppHandle) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .add_filter("Screenshot Imej", &["png", "jpg", "jpeg", "webp"])
            .blocking_pick_file();
        Ok(picked.map(|fp| fp.to_string()))
    })
    .await
    .map_err(|e| format!("File dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn sample_roi_luminance(
    roi_config: ScoreboardRoiConfig,
    state: State<'_, ManagedBroadcast>,
) -> Result<LuminanceSampleResult, String> {
    state.0.sample_active_luminance(roi_config).await
}

#[tauri::command]
pub async fn list_calibration_profiles(
    state: State<'_, ManagedBroadcast>,
) -> Result<Vec<CalibrationProfileRow>, String> {
    state.0.db.list_calibration_profiles()
}

#[tauri::command]
pub async fn save_calibration_profile(
    profile_name: String,
    roi_config: ScoreboardRoiConfig,
    state: State<'_, ManagedBroadcast>,
) -> Result<CalibrationProfileRow, String> {
    let json_str = serde_json::to_string(&roi_config)
        .map_err(|e| format!("Gagal serialisasi ROI config: {e}"))?;
    let row = state.0.db.save_calibration_profile(&profile_name, &json_str)?;
    state.0.adb.set_active_roi(roi_config).await;
    Ok(row)
}

#[tauri::command]
pub async fn delete_calibration_profile(
    profile_name: String,
    state: State<'_, ManagedBroadcast>,
) -> Result<bool, String> {
    state.0.db.delete_calibration_profile(&profile_name)
}

#[tauri::command]
pub async fn adb_get_status(state: State<'_, ManagedBroadcast>) -> Result<Value, String> {
    let status = state.0.adb.get_status().await;
    let profile = state.0.db.load_adb_scroll_profile(None).unwrap_or_default();
    Ok(json!({ "status": status, "profile": profile }))
}

#[tauri::command]
pub async fn adb_connect(
    target: String,
    state: State<'_, ManagedBroadcast>,
) -> Result<AdbSchedulerStatus, String> {
    state.0.adb.connect(&target).await
}

#[tauri::command]
pub async fn adb_save_profile(
    profile: AdbScrollProfileRow,
    state: State<'_, ManagedBroadcast>,
) -> Result<AdbScrollProfileRow, String> {
    state.0.db.save_adb_scroll_profile(&profile)
}

#[tauri::command]
pub async fn adb_manual_scroll(
    anchor: ScrollAnchor,
    window_id: Option<u32>,
    roi_config: Option<ScoreboardRoiConfig>,
    profile: Option<AdbScrollProfileRow>,
    state: State<'_, ManagedBroadcast>,
) -> Result<AdbSchedulerStatus, String> {
    let prof = profile
        .unwrap_or_else(|| state.0.db.load_adb_scroll_profile(None).unwrap_or_default());
    let stored = state.0.adb.get_active_context().await;
    let win = window_id.or(stored.window_id);
    let roi = roi_config.unwrap_or(stored.roi);
    state.0.adb.set_active_context(win, roi.clone()).await;
    state
        .0
        .adb
        .execute_anchor_step(anchor, &prof, win, &roi, &state.0)
        .await?;
    Ok(state.0.adb.get_status().await)
}

#[tauri::command]
pub async fn adb_start_scheduler(
    window_id: Option<u32>,
    teams_alive: i32,
    roi_config: Option<ScoreboardRoiConfig>,
    state: State<'_, ManagedBroadcast>,
) -> Result<AdbSchedulerStatus, String> {
    let stored = state.0.adb.get_active_context().await;
    let win = window_id.or(stored.window_id);
    let roi = roi_config.unwrap_or(stored.roi);
    state
        .0
        .adb
        .start_scheduler(win, teams_alive, roi, state.0.clone())
        .await
}

#[tauri::command]
pub async fn adb_stop_scheduler(
    state: State<'_, ManagedBroadcast>,
) -> Result<AdbSchedulerStatus, String> {
    state.0.adb.stop_scheduler(&state.0).await;
    Ok(state.0.adb.get_status().await)
}

#[tauri::command]
pub async fn adb_update_live_teams(
    teams_alive: i32,
    slot_disappeared: Option<bool>,
    state: State<'_, ManagedBroadcast>,
) -> Result<AdbSchedulerStatus, String> {
    state
        .0
        .adb
        .update_live_teams_alive(teams_alive, slot_disappeared.unwrap_or(false), &state.0)
        .await;
    Ok(state.0.adb.get_status().await)
}

#[tauri::command]
pub async fn extract_dataset_crops(
    roi_config: ScoreboardRoiConfig,
    state: State<'_, ManagedBroadcast>,
) -> Result<DatasetExtractionResult, String> {
    state.0.extract_active_dataset_crops(roi_config).await
}

#[tauri::command]
pub async fn save_dataset_labels(
    items: Vec<DatasetLabelPayloadItem>,
    state: State<'_, ManagedBroadcast>,
) -> Result<DatasetStats, String> {
    let decoded = decode_training_items(items)?;
    state.0.db.insert_training_samples(&decoded)?;
    state.0.db.get_dataset_stats()
}

#[tauri::command]
pub async fn get_dataset_stats(state: State<'_, ManagedBroadcast>) -> Result<DatasetStats, String> {
    state.0.db.get_dataset_stats()
}

#[tauri::command]
pub async fn export_dataset_for_python(
    state: State<'_, ManagedBroadcast>,
) -> Result<DatasetExportSummary, String> {
    state.0.export_python_dataset()
}

#[tauri::command]
pub async fn pick_onnx_model_file(app: AppHandle) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .add_filter("ONNX Model", &["onnx"])
            .blocking_pick_file();
        Ok(picked.map(|fp| fp.to_string()))
    })
    .await
    .map_err(|e| format!("ONNX dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn pick_replay_folder(app: AppHandle) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        let picked = app.dialog().file().blocking_pick_folder();
        Ok(picked.map(|fp| fp.to_string()))
    })
    .await
    .map_err(|e| format!("Folder dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn get_match_engine_snapshot(
    match_id: Option<String>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    let mid = match_id.unwrap_or_else(|| "active-match".to_string());
    state.0.engine_snapshot(&mid).await
}

#[tauri::command]
pub async fn save_match_settings(
    settings: MatchSettingsRow,
    state: State<'_, ManagedBroadcast>,
) -> Result<MatchSettingsRow, String> {
    let saved = state.0.db.save_match_settings(&settings)?;
    let roster = state.0.db.list_lobby_roster(&saved.match_id).unwrap_or_default();
    state
        .0
        .match_state
        .write()
        .await
        .reload_settings_and_roster(saved.clone(), &roster);
    Ok(saved)
}

#[tauri::command]
pub async fn save_lobby_roster(
    match_id: String,
    entries: Vec<LobbyRosterEntry>,
    state: State<'_, ManagedBroadcast>,
) -> Result<usize, String> {
    let count = state.0.db.upsert_lobby_roster(&match_id, &entries)?;
    let settings = state
        .0
        .db
        .load_match_settings(&match_id)
        .unwrap_or_else(|_| MatchSettingsRow::default_for(&match_id));
    let roster = state.0.db.list_lobby_roster(&match_id).unwrap_or_default();
    state
        .0
        .match_state
        .write()
        .await
        .reload_settings_and_roster(settings, &roster);
    Ok(count)
}

#[tauri::command]
pub async fn register_and_load_model(
    version_tag: String,
    onnx_file_path: String,
    validation_accuracy: Option<f64>,
    training_samples_count: Option<i64>,
    domain: Option<String>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    let dom = inference::ModelDomain::from_opt_str(domain.as_deref());
    let onnx_status = state
        .0
        .onnx
        .hot_reload_domain(dom, &version_tag, &onnx_file_path)
        .await?;
    let rec = state.0.db.register_and_activate_model_for_domain(
        &version_tag,
        &onnx_file_path,
        validation_accuracy,
        training_samples_count,
        dom.as_str(),
        true,
    )?;
    Ok(json!({ "model": rec, "onnxStatus": onnx_status }))
}

#[tauri::command]
pub async fn resolve_vision_anomaly(
    anomaly_id: i64,
    resolved_value: i32,
    promote_to_dataset: Option<bool>,
    slot_number: Option<i32>,
    row_index: Option<i32>,
    source: Option<String>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    state
        .0
        .apply_anomaly_resolution(
            Some(anomaly_id),
            slot_number,
            row_index,
            resolved_value,
            promote_to_dataset.unwrap_or(true),
            false,
            source.as_deref().unwrap_or("ANOMALY_RESOLVER"),
        )
        .await
}

#[tauri::command]
pub async fn dismiss_vision_anomaly(
    anomaly_id: i64,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    state
        .0
        .apply_anomaly_resolution(Some(anomaly_id), None, None, -1, false, true, "DISMISSED")
        .await
}

#[tauri::command]
pub async fn activate_registered_model(
    model_id: Option<i64>,
    version_tag: Option<String>,
    domain: Option<String>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    let rec = state
        .0
        .db
        .set_active_model_for_domain(model_id, version_tag.as_deref(), domain.as_deref())?;
    let dom = inference::ModelDomain::from_opt_str(Some(&rec.domain));
    let onnx_status = state
        .0
        .onnx
        .hot_reload_domain(dom, &rec.version_tag, &rec.onnx_file_path)
        .await?;
    Ok(json!({ "model": rec, "onnxStatus": onnx_status }))
}

#[tauri::command]
pub async fn infer_result_crop(
    image_base64: String,
    min_confidence: Option<f32>,
    min_margin: Option<f32>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    let Some(model) = state
        .0
        .onnx
        .get_loaded_domain(inference::ModelDomain::ResultGold)
        .await
    else {
        return Err("Tiada model aktif RESULT_GOLD dimuatkan.".to_string());
    };
    let min_c = min_confidence.unwrap_or(0.80).clamp(0.30, 0.99);
    let min_m = min_margin.unwrap_or(0.12).clamp(0.01, 0.90);
    let res = tokio::task::spawn_blocking(move || {
        inference::infer_result_crop_base64(&model, &image_base64, min_c, min_m)
    })
    .await
    .map_err(|e| format!("Result crop task failed: {e}"))??;
    Ok(json!(res))
}

#[tauri::command]
pub async fn list_recent_anomalies(
    match_id: Option<String>,
    limit: Option<usize>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    let mid = match_id.unwrap_or_else(|| "active-match".to_string());
    let snap = state.0.engine_snapshot(&mid).await?;
    let all = snap
        .get("recentAnomalies")
        .cloned()
        .unwrap_or_else(|| json!([]));
    if let Some(lim) = limit {
        if let Some(arr) = all.as_array() {
            return Ok(json!(arr.iter().take(lim).cloned().collect::<Vec<_>>()));
        }
    }
    Ok(all)
}

#[tauri::command]
pub async fn finalize_match_and_export(state: State<'_, ManagedBroadcast>) -> Result<Value, String> {
    Ok(state.0.finalize_match_and_broadcast().await)
}

#[tauri::command]
pub async fn run_desktop_diagnostics(
    state: State<'_, ManagedBroadcast>,
) -> Result<DiagnosticReport, String> {
    Ok(diagnostics::run_desktop_diagnostics(&state.0).await)
}

#[tauri::command]
pub async fn manual_override_team(
    slot_number: i32,
    player_kills: Option<[u32; 4]>,
    alive_mask: Option<[bool; 4]>,
    is_eliminated: Option<bool>,
    state: State<'_, ManagedBroadcast>,
) -> Result<Value, String> {
    let endgame = state.0.adb.get_status().await.endgame_locked;
    let tick = {
        let mut ms = state.0.match_state.write().await;
        ms.manual_override(
            slot_number,
            player_kills,
            alive_mask,
            is_eliminated,
            Some(&state.0.db),
        )?;
        ms.build_broadcast_tick(Vec::new(), endgame, now_epoch_ms())
    };
    *state.0.latest_tick.write().await = Some(tick.clone());
    let _ = state.0.tx.send(tick.to_string());
    Ok(tick)
}

#[tauri::command]
pub async fn run_offline_replay_benchmark(
    folder_path: String,
    match_id: Option<String>,
    roi_config: Option<ScoreboardRoiConfig>,
    state: State<'_, ManagedBroadcast>,
) -> Result<OfflineReplayReport, String> {
    let mid = match_id.unwrap_or_else(|| "active-match".to_string());
    state
        .0
        .run_replay_benchmark(folder_path, mid, roi_config.unwrap_or_default())
        .await
}

#[tauri::command]
pub async fn ota_get_state(state: State<'_, ManagedBroadcast>) -> Result<AppOtaStateRow, String> {
    state.0.ota.current_state()
}

#[tauri::command]
pub async fn ota_check_web_update(
    state: State<'_, ManagedBroadcast>,
) -> Result<OtaCheckResult, String> {
    state.0.ota.check_update().await
}

#[tauri::command]
pub async fn ota_apply_web_update(
    state: State<'_, ManagedBroadcast>,
) -> Result<OtaApplyResult, String> {
    state.0.ota.apply_update().await
}

#[tauri::command]
pub async fn ota_confirm_healthy(
    state: State<'_, ManagedBroadcast>,
) -> Result<AppOtaStateRow, String> {
    state.0.ota.confirm_healthy().await
}

#[tauri::command]
pub async fn ota_rollback_web_update(
    reason: Option<String>,
    state: State<'_, ManagedBroadcast>,
) -> Result<AppOtaStateRow, String> {
    state
        .0
        .ota
        .rollback(reason.as_deref().unwrap_or("CLIENT_ERROR_BOUNDARY"))
        .await
}

#[tauri::command]
pub async fn get_sidecar_status(
    state: State<'_, ManagedBroadcast>,
) -> Result<SidecarStatus, String> {
    Ok(state.0.sidecar.status().await)
}

#[tauri::command]
pub async fn restart_sidecar(
    state: State<'_, ManagedBroadcast>,
) -> Result<SidecarStatus, String> {
    let mgr = state.0.sidecar.clone();
    let dir = state.0.app_data_dir.clone();
    tokio::task::spawn_blocking(move || mgr.restart(&dir))
        .await
        .map_err(|e| format!("Gagal restart sidecar task: {e}"))?;
    tokio::time::sleep(std::time::Duration::from_millis(600)).await;
    Ok(state.0.sidecar.status().await)
}

#[tauri::command]
pub async fn observe_engine_batch(
    req: ObserveBatchRequest,
    state: State<'_, ManagedBroadcast>,
) -> Result<ObserveBatchResponse, String> {
    let mut ms = state.0.match_state.write().await;
    let resp = ms.physics.process_observe(&req, now_epoch_ms(), Some(&state.0.db));
    if !resp.committed_slots.is_empty() {
        ms.state_rev += 1;
    }
    Ok(resp)
}
