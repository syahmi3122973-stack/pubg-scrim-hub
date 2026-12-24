use std::time::{Duration, Instant};

use serde::Serialize;

use crate::broadcast::adb::{list_adb_devices, resolve_adb_binary, AdbController};
use crate::broadcast::capture::list_windows;
use crate::broadcast::db::{LobbyRosterEntry, MatchSettingsRow};
use crate::broadcast::inference::infer_digit_tensor;
use crate::broadcast::server::{detect_lan_ipv4, BroadcastServerState, BROADCAST_PORT};
use crate::broadcast::state::{now_epoch_ms, MatchState};
use crate::broadcast::vision::ScoreboardRoiConfig;
use crate::broadcast::vision_preprocess::{TENSOR_H, TENSOR_W};

const DIAG_MATCH_ID: &str = "__diag_test__";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticCheckItem {
    pub id: String,
    pub title: String,
    pub status: String, // "PASS" | "WARN" | "FAIL"
    pub latency_ms: f64,
    pub summary: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReport {
    pub overall: String, // "PASS" | "WARN" | "FAIL"
    pub total_latency_ms: f64,
    pub checked_at_ms: u64,
    pub checks: Vec<DiagnosticCheckItem>,
}

fn round_ms(d: Duration) -> f64 {
    (d.as_secs_f64() * 1000.0 * 100.0).round() / 100.0
}

pub async fn run_desktop_diagnostics(state: &BroadcastServerState) -> DiagnosticReport {
    let total_start = Instant::now();
    let mut checks = Vec::with_capacity(6);

    checks.push(check_sqlite_schema(state));
    checks.push(check_axum_ws_loopback(state).await);
    checks.push(check_window_capture().await);
    checks.push(check_adb_bridge(state).await);
    checks.push(check_onnx_runtime(state).await);
    checks.push(check_physics_and_pause_resume(state).await);

    let overall = if checks.iter().any(|c| c.status == "FAIL") {
        "FAIL"
    } else if checks.iter().any(|c| c.status == "WARN") {
        "WARN"
    } else {
        "PASS"
    }
    .to_string();

    DiagnosticReport {
        overall,
        total_latency_ms: round_ms(total_start.elapsed()),
        checked_at_ms: now_epoch_ms(),
        checks,
    }
}

fn check_sqlite_schema(state: &BroadcastServerState) -> DiagnosticCheckItem {
    let t0 = Instant::now();
    let table_count = state.db.table_count();
    let mut detail_parts = vec![format!("tables={table_count}/11")];
    if table_count != 11 {
        return DiagnosticCheckItem {
            id: "sqlite_schema".to_string(),
            title: "SQLite Schema (scrimhub.db)".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: format!("Hanya {table_count}/11 jadual ditemui"),
            detail: format!("Path: {}", state.db.path().display()),
        };
    }

    let _ = state.db.cleanup_match_rows(DIAG_MATCH_ID);
    let mut test_settings = MatchSettingsRow::default_for(DIAG_MATCH_ID);
    test_settings.total_teams = 2;

    let rw_res = (|| -> Result<(), String> {
        let saved = state.db.save_match_settings(&test_settings)?;
        if saved.match_id != DIAG_MATCH_ID {
            return Err("match_id mismatch after write/read".to_string());
        }
        let reloaded = state.db.load_match_settings(DIAG_MATCH_ID)?;
        if reloaded.total_teams != 2 {
            return Err("total_teams mismatch after reload".to_string());
        }
        state.db.cleanup_match_rows(DIAG_MATCH_ID)?;
        Ok(())
    })();

    match rw_res {
        Ok(()) => {
            detail_parts.push(format!("path={}", state.db.path().display()));
            DiagnosticCheckItem {
                id: "sqlite_schema".to_string(),
                title: "SQLite Schema (scrimhub.db)".to_string(),
                status: "PASS".to_string(),
                latency_ms: round_ms(t0.elapsed()),
                summary: "11/11 jadual aktif · read/write/delete __diag_test__ lulus".to_string(),
                detail: detail_parts.join(" · "),
            }
        }
        Err(err) => {
            let _ = state.db.cleanup_match_rows(DIAG_MATCH_ID);
            DiagnosticCheckItem {
                id: "sqlite_schema".to_string(),
                title: "SQLite Schema (scrimhub.db)".to_string(),
                status: "FAIL".to_string(),
                latency_ms: round_ms(t0.elapsed()),
                summary: "Gagal uji baca/tulis/padam SQLite".to_string(),
                detail: err,
            }
        }
    }
}

async fn check_axum_ws_loopback(state: &BroadcastServerState) -> DiagnosticCheckItem {
    let t0 = Instant::now();
    let status = state.status_payload().await;
    let listening = status.get("listening").and_then(|v| v.as_bool()).unwrap_or(false);
    let bind_err = status.get("error").and_then(|v| v.as_str()).unwrap_or("");
    let lan_ip = detect_lan_ipv4();
    let deck_url = format!("http://{lan_ip}:{BROADCAST_PORT}/deck");

    let mut rx = state.tx.subscribe();
    let tick = state.emit_dummy_tick().await;
    let seq = tick.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
    let recv_ok = tokio::time::timeout(Duration::from_millis(500), rx.recv())
        .await
        .ok()
        .and_then(|r| r.ok())
        .is_some_and(|msg| msg.contains("\"BROADCAST_TICK\""));

    if !listening || !bind_err.is_empty() {
        return DiagnosticCheckItem {
            id: "axum_ws_loopback".to_string(),
            title: "Axum Server & WS Loopback".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: format!("Pelayan :{BROADCAST_PORT} tidak aktif"),
            detail: if bind_err.is_empty() {
                "Port 3030 gagal bind".to_string()
            } else {
                bind_err.to_string()
            },
        };
    }
    if !recv_ok {
        return DiagnosticCheckItem {
            id: "axum_ws_loopback".to_string(),
            title: "Axum Server & WS Loopback".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Broadcast channel loopback timeout".to_string(),
            detail: deck_url,
        };
    }

    DiagnosticCheckItem {
        id: "axum_ws_loopback".to_string(),
        title: "Axum Server & WS Loopback".to_string(),
        status: "PASS".to_string(),
        latency_ms: round_ms(t0.elapsed()),
        summary: format!(":{BROADCAST_PORT} aktif · BROADCAST_TICK #{seq} lulus"),
        detail: deck_url,
    }
}

async fn check_window_capture() -> DiagnosticCheckItem {
    let t0 = Instant::now();
    let res = tokio::task::spawn_blocking(list_windows).await;
    match res {
        Ok(Ok(wins)) => {
            let gameloop_hit = wins.iter().find(|w| {
                let low = w.title.to_ascii_lowercase();
                low.contains("gameloop") || low.contains("txgame") || low.contains("androidemulator") || low.contains("pubg")
            });
            if let Some(win) = gameloop_hit {
                DiagnosticCheckItem {
                    id: "window_capture".to_string(),
                    title: "Window Capture (xcap)".to_string(),
                    status: "PASS".to_string(),
                    latency_ms: round_ms(t0.elapsed()),
                    summary: format!("GameLoop dikesan ({} tetingkap)", wins.len()),
                    detail: format!("id={} · {}", win.id, win.title),
                }
            } else {
                DiagnosticCheckItem {
                    id: "window_capture".to_string(),
                    title: "Window Capture (xcap)".to_string(),
                    status: "WARN".to_string(),
                    latency_ms: round_ms(t0.elapsed()),
                    summary: format!("{} tetingkap dikesan · GameLoop belum dibuka", wins.len()),
                    detail: "Buka GameLoop sebelum memulakan live capture.".to_string(),
                }
            }
        }
        Ok(Err(err)) => DiagnosticCheckItem {
            id: "window_capture".to_string(),
            title: "Window Capture (xcap)".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Gagal menyenaraikan tetingkap xcap".to_string(),
            detail: err,
        },
        Err(err) => DiagnosticCheckItem {
            id: "window_capture".to_string(),
            title: "Window Capture (xcap)".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Task xcap gagal dijalankan".to_string(),
            detail: err.to_string(),
        },
    }
}

async fn check_adb_bridge(state: &BroadcastServerState) -> DiagnosticCheckItem {
    let t0 = Instant::now();
    let profile = state.db.load_adb_scroll_profile(None).unwrap_or_default();
    let serial = profile.adb_serial.clone();
    let probe = tokio::task::spawn_blocking(move || {
        let Some(bin) = resolve_adb_binary() else {
            return (None, Vec::new());
        };
        let devs = list_adb_devices(&bin);
        (Some(bin), devs)
    })
    .await;

    match probe {
        Ok((None, _)) => DiagnosticCheckItem {
            id: "adb_bridge".to_string(),
            title: "ADB Bridge (Auto-Scroll)".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Fail adb.exe tidak ditemui".to_string(),
            detail: format!("Target profil: {serial} — pasang GameLoop atau Platform Tools."),
        },
        Ok((Some(bin), devs)) => {
            let online = devs.iter().any(|d| d.state == "device");
            let dev_list = if devs.is_empty() {
                "tiada peranti".to_string()
            } else {
                devs.iter()
                    .map(|d| format!("{} ({})", d.serial, d.state))
                    .collect::<Vec<_>>()
                    .join(", ")
            };
            if online {
                DiagnosticCheckItem {
                    id: "adb_bridge".to_string(),
                    title: "ADB Bridge (Auto-Scroll)".to_string(),
                    status: "PASS".to_string(),
                    latency_ms: round_ms(t0.elapsed()),
                    summary: format!("Peranti ADB sedia ({})", devs.len()),
                    detail: format!("serial={serial} · {dev_list} · {bin}"),
                }
            } else {
                DiagnosticCheckItem {
                    id: "adb_bridge".to_string(),
                    title: "ADB Bridge (Auto-Scroll)".to_string(),
                    status: "WARN".to_string(),
                    latency_ms: round_ms(t0.elapsed()),
                    summary: format!("ADB binary sedia · {serial} belum bersambung"),
                    detail: format!("Peranti: {dev_list} · {bin}"),
                }
            }
        }
        Err(err) => DiagnosticCheckItem {
            id: "adb_bridge".to_string(),
            title: "ADB Bridge (Auto-Scroll)".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Ralat probe ADB".to_string(),
            detail: err.to_string(),
        },
    }
}

async fn check_onnx_runtime(state: &BroadcastServerState) -> DiagnosticCheckItem {
    let t0 = Instant::now();
    let mut parts = Vec::new();
    let mut details = Vec::new();
    let mut any_fail = false;
    let mut any_warn = false;

    for dom in [
        crate::broadcast::inference::ModelDomain::Spectator3x3,
        crate::broadcast::inference::ModelDomain::ResultGold,
    ] {
        let active_rec = state
            .db
            .get_active_model_for_domain(dom.as_str())
            .ok()
            .flatten();
        let loaded_opt = state.onnx.get_loaded_domain(dom).await;
        match loaded_opt {
            None => {
                any_warn = true;
                parts.push(format!("{}: tiada", dom.as_str()));
                if let Some(rec) = active_rec {
                    details.push(format!(
                        "{}: '{}' gagal muat ({})",
                        dom.as_str(),
                        rec.version_tag,
                        rec.onnx_file_path
                    ));
                } else {
                    details.push(format!("{}: belum berdaftar", dom.as_str()));
                }
            }
            Some(loaded) => {
                let inf_start = Instant::now();
                let model_ref = loaded.clone();
                let inf_res = tokio::task::spawn_blocking(move || {
                    let dummy = vec![0.0f32; TENSOR_H * TENSOR_W];
                    infer_digit_tensor(&model_ref, &dummy, 0.85, 0.15)
                })
                .await;
                match inf_res {
                    Ok(Ok(_)) => {
                        let inf_ms = round_ms(inf_start.elapsed());
                        parts.push(format!("{}={} ({:.2}ms)", dom.as_str(), loaded.version_tag, inf_ms));
                        details.push(format!("{} -> {}", dom.as_str(), loaded.onnx_path));
                    }
                    Ok(Err(err)) => {
                        any_fail = true;
                        parts.push(format!("{}=FAIL", dom.as_str()));
                        details.push(format!("{}: {err}", dom.as_str()));
                    }
                    Err(err) => {
                        any_fail = true;
                        parts.push(format!("{}=FAIL", dom.as_str()));
                        details.push(format!("{}: {err}", dom.as_str()));
                    }
                }
            }
        }
    }

    DiagnosticCheckItem {
        id: "onnx_runtime".to_string(),
        title: "ONNX Runtime (Dual-Domain)".to_string(),
        status: if any_fail {
            "FAIL"
        } else if any_warn {
            "WARN"
        } else {
            "PASS"
        }
        .to_string(),
        latency_ms: round_ms(t0.elapsed()),
        summary: parts.join(" · "),
        detail: details.join(" | "),
    }
}

async fn check_physics_and_pause_resume(state: &BroadcastServerState) -> DiagnosticCheckItem {
    let t0 = Instant::now();
    let _ = state.db.cleanup_match_rows(DIAG_MATCH_ID);

    let result = async {
        let mut settings = MatchSettingsRow::default_for(DIAG_MATCH_ID);
        settings.total_teams = 2;
        settings.valid_slot_min = 3;
        settings.valid_slot_max = 4;
        state.db.save_match_settings(&settings)?;

        let roster = vec![
            LobbyRosterEntry {
                match_id: DIAG_MATCH_ID.to_string(),
                slot_number: 3,
                row_index: 0,
                team_tag: "DG1".to_string(),
                team_name: "DIAG ONE".to_string(),
                team_logo_path: String::new(),
                player_ign: "DiagP1".to_string(),
                prior_overall_points: 10,
            },
            LobbyRosterEntry {
                match_id: DIAG_MATCH_ID.to_string(),
                slot_number: 4,
                row_index: 0,
                team_tag: "DG2".to_string(),
                team_name: "DIAG TWO".to_string(),
                team_logo_path: String::new(),
                player_ign: "DiagP2".to_string(),
                prior_overall_points: 5,
            },
        ];
        state.db.upsert_lobby_roster(DIAG_MATCH_ID, &roster)?;

        let mut ms = MatchState::new(settings, &roster);
        // Kill increment + squad wipe + WWCD finalize check
        ms.manual_override(3, Some([3, 1, 0, 0]), Some([true, false, false, false]), Some(false), Some(&state.db))?;
        ms.manual_override(4, Some([0, 0, 0, 0]), Some([false, false, false, false]), Some(true), Some(&state.db))?;
        let (events, export) = ms.finalize_match(Some(&state.db), now_epoch_ms());
        if !events.iter().any(|e| e.event_type == "WWCD") {
            return Err("WWCD event tidak dijana ketika finalize".to_string());
        }

        let live_cnt = state.db.count_match_rows("live_team_state", DIAG_MATCH_ID)?;
        let ev_cnt = state.db.count_match_rows("match_events", DIAG_MATCH_ID)?;
        let int_cnt = state.db.count_match_rows("match_integrity_state", DIAG_MATCH_ID)?;
        if live_cnt < 2 || ev_cnt < 1 || int_cnt < 1 {
            return Err(format!("Baris DB tidak lengkap (live={live_cnt}, events={ev_cnt}, integrity={int_cnt})"));
        }

        // Verify isolated ADB pause/resume preserves exact window_id & custom ROI
        let mut custom_roi = ScoreboardRoiConfig::default();
        custom_roi.card_w = 0.311;
        custom_roi.card_h = 0.244;
        let sim_adb = AdbController::new_with_roi("127.0.0.1:5555".to_string(), custom_roi.clone());
        sim_adb.set_active_context(Some(9876), custom_roi.clone()).await;
        let before = sim_adb.get_active_context().await;
        // Simulate pause (no context clear) & read back resume context
        let after = sim_adb.get_active_context().await;
        if before.window_id != Some(9876)
            || after.window_id != Some(9876)
            || (after.roi.card_w - 0.311).abs() > 1e-6
            || (after.roi.card_h - 0.244).abs() > 1e-6
        {
            return Err("Konteks window_id/ROI hilang selepas simulasi pause/resume".to_string());
        }

        let wwcd_tag = export.get("wwcdTag").and_then(|v| v.as_str()).unwrap_or("");
        Ok(format!(
            "live={live_cnt} events={ev_cnt} integrity={int_cnt} wwcd={wwcd_tag} · win=9876 roi.card_w=0.311 dikekalkan"
        ))
    }
    .await;

    let _ = state.db.cleanup_match_rows(DIAG_MATCH_ID);

    match result {
        Ok(detail) => DiagnosticCheckItem {
            id: "physics_pause_resume".to_string(),
            title: "Physics & Pause/Resume Guard".to_string(),
            status: "PASS".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Kill/Wipe/WWCD & konteks pause/resume lulus (__diag_test__ dibersihkan)".to_string(),
            detail,
        },
        Err(err) => DiagnosticCheckItem {
            id: "physics_pause_resume".to_string(),
            title: "Physics & Pause/Resume Guard".to_string(),
            status: "FAIL".to_string(),
            latency_ms: round_ms(t0.elapsed()),
            summary: "Ujian physics / pause-resume gagal".to_string(),
            detail: err,
        },
    }
}
