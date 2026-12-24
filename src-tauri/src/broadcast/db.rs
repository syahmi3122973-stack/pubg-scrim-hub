use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::json;

const EXPECTED_TABLES: [&str; 15] = [
    "calibration_profiles",
    "adb_scroll_profiles",
    "match_settings",
    "lobby_roster",
    "live_team_state",
    "match_events",
    "match_integrity_state",
    "vision_anomaly_queue",
    "ai_training_dataset",
    "model_registry",
    "kill_vote_window",
    "app_ota_state",
    "player_visual_identities",
    "player_kill_vote_window",
    "replay_benchmark_runs",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayBenchmarkRunRow {
    pub id: Option<i64>,
    pub match_id: String,
    pub video_filename: String,
    pub app_version: String,
    pub playback_speed: f64,
    pub total_frames_scanned: i64,
    pub anomalies_triggered: i64,
    pub final_total_kills: i64,
    pub final_non_kill_deaths: i64,
    pub notes: Option<String>,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerVisualIdentityRow {
    pub match_id: String,
    pub slot_number: i32,
    pub player_uid: String,
    pub canonical_ign: String,
    pub sobel_template_64x16: Vec<u8>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppOtaStateRow {
    pub id: i64,
    pub active_bundle_version: String,
    pub active_bundle_path: Option<String>,
    pub last_known_good_path: Option<String>,
    pub last_checked_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Clone)]
pub struct BroadcastDb {
    conn: Arc<Mutex<Connection>>,
    db_path: PathBuf,
}

impl BroadcastDb {
    pub fn open_in_dir(app_data_dir: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(app_data_dir)
            .map_err(|e| format!("Failed creating app_data_dir {}: {e}", app_data_dir.display()))?;
        let db_path = app_data_dir.join("scrimhub.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Failed opening {}: {e}", db_path.display()))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            ",
        )
        .map_err(|e| format!("SQLite pragma error: {e}"))?;

        run_migrations(&conn)?;

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            db_path,
        })
    }

    pub fn path(&self) -> &Path {
        &self.db_path
    }

    pub fn get_app_ota_state(&self) -> Result<AppOtaStateRow, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO app_ota_state (id, active_bundle_version) VALUES (1, 'embedded')",
                [],
            )?;
            conn.query_row(
                "SELECT id, active_bundle_version, active_bundle_path, last_known_good_path, last_checked_at, updated_at
                 FROM app_ota_state WHERE id = 1",
                [],
                |r| {
                    Ok(AppOtaStateRow {
                        id: r.get(0)?,
                        active_bundle_version: r.get(1)?,
                        active_bundle_path: r.get(2)?,
                        last_known_good_path: r.get(3)?,
                        last_checked_at: r.get(4)?,
                        updated_at: r.get(5)?,
                    })
                },
            )
        })
    }

    pub fn touch_app_ota_checked(&self) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO app_ota_state (id, active_bundle_version) VALUES (1, 'embedded')",
                [],
            )?;
            conn.execute(
                "UPDATE app_ota_state SET last_checked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = 1",
                [],
            )?;
            Ok(())
        })
    }

    pub fn set_app_ota_active(&self, version: &str, bundle_path: Option<&str>) -> Result<AppOtaStateRow, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO app_ota_state (id, active_bundle_version) VALUES (1, 'embedded')",
                [],
            )?;
            conn.execute(
                "UPDATE app_ota_state
                 SET active_bundle_version = ?1,
                     active_bundle_path = ?2,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = 1",
                params![version, bundle_path],
            )?;
            Ok(())
        })?;
        self.get_app_ota_state()
    }

    pub fn confirm_app_ota_healthy(&self) -> Result<AppOtaStateRow, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO app_ota_state (id, active_bundle_version) VALUES (1, 'embedded')",
                [],
            )?;
            conn.execute(
                "UPDATE app_ota_state
                 SET last_known_good_path = active_bundle_path,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = 1",
                [],
            )?;
            Ok(())
        })?;
        self.get_app_ota_state()
    }

    pub fn rollback_app_ota_state(&self) -> Result<AppOtaStateRow, String> {
        let cur = self.get_app_ota_state()?;
        let fallback_path = cur
            .last_known_good_path
            .as_deref()
            .filter(|p| !p.trim().is_empty() && Path::new(p).join("index.html").is_file() && Some(*p) != cur.active_bundle_path.as_deref())
            .map(|s| s.to_string());
        let fallback_version = fallback_path
            .as_deref()
            .and_then(|p| Path::new(p).file_name().and_then(|n| n.to_str()))
            .unwrap_or("embedded")
            .to_string();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE app_ota_state
                 SET active_bundle_version = ?1,
                     active_bundle_path = ?2,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = 1",
                params![fallback_version, fallback_path],
            )?;
            Ok(())
        })?;
        self.get_app_ota_state()
    }

    pub fn table_count(&self) -> usize {
        let Ok(guard) = self.conn.lock() else {
            return 0;
        };
        guard
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
                [],
                |row| row.get::<_, usize>(0),
            )
            .unwrap_or(0)
    }

    pub fn with_conn<F, T>(&self, f: F) -> Result<T, String>
    where
        F: FnOnce(&Connection) -> Result<T, rusqlite::Error>,
    {
        let guard = self
            .conn
            .lock()
            .map_err(|_| "SQLite connection mutex poisoned".to_string())?;
        f(&guard).map_err(|e| format!("SQLite query error: {e}"))
    }

    pub fn list_calibration_profiles(&self) -> Result<Vec<CalibrationProfileRow>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profile_name, roi_config_json, updated_at
                 FROM calibration_profiles
                 ORDER BY updated_at DESC, profile_name ASC",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(CalibrationProfileRow {
                    id: r.get(0)?,
                    profile_name: r.get(1)?,
                    roi_config_json: r.get(2)?,
                    updated_at: r.get(3)?,
                })
            })?;
            let mut out = Vec::new();
            for item in rows {
                out.push(item?);
            }
            Ok(out)
        })
    }

    pub fn save_calibration_profile(
        &self,
        profile_name: &str,
        roi_config_json: &str,
    ) -> Result<CalibrationProfileRow, String> {
        let clean_name = profile_name.trim();
        if clean_name.is_empty() {
            return Err("Nama profil kalibrasi tidak boleh kosong.".to_string());
        }
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO calibration_profiles (profile_name, roi_config_json, updated_at)
                 VALUES (?1, ?2, CURRENT_TIMESTAMP)
                 ON CONFLICT(profile_name) DO UPDATE SET
                   roi_config_json = excluded.roi_config_json,
                   updated_at = CURRENT_TIMESTAMP",
                params![clean_name, roi_config_json],
            )?;
            conn.query_row(
                "SELECT id, profile_name, roi_config_json, updated_at
                 FROM calibration_profiles WHERE profile_name = ?1",
                [clean_name],
                |r| {
                    Ok(CalibrationProfileRow {
                        id: r.get(0)?,
                        profile_name: r.get(1)?,
                        roi_config_json: r.get(2)?,
                        updated_at: r.get(3)?,
                    })
                },
            )
        })
    }

    pub fn delete_calibration_profile(&self, profile_name: &str) -> Result<bool, String> {
        let clean_name = profile_name.trim();
        if clean_name.is_empty() {
            return Ok(false);
        }
        self.with_conn(|conn| {
            let changed = conn.execute(
                "DELETE FROM calibration_profiles WHERE profile_name = ?1",
                [clean_name],
            )?;
            Ok(changed > 0)
        })
    }

    pub fn load_adb_scroll_profile(&self, profile_name: Option<&str>) -> Result<AdbScrollProfileRow, String> {
        self.with_conn(|conn| {
            let map_row = |r: &rusqlite::Row<'_>| {
                Ok(AdbScrollProfileRow {
                    id: r.get(0)?,
                    profile_name: r.get(1)?,
                    adb_serial: r.get(2)?,
                    swipe_x: r.get(3)?,
                    top_fling_y_start: r.get(4)?,
                    top_fling_y_end: r.get(5)?,
                    mid_drag_y_start: r.get(6)?,
                    mid_drag_y_end: r.get(7)?,
                    mid_drag_duration_ms: r.get(8)?,
                    bottom_fling_y_start: r.get(9)?,
                    bottom_fling_y_end: r.get(10)?,
                    settle_wait_ms: r.get(11)?,
                    enable_y_autosnap: r.get::<_, i64>(12)? != 0,
                    scroll_driver: r
                        .get::<_, Option<String>>(13)?
                        .unwrap_or_else(default_scroll_driver),
                    updated_at: r.get(14)?,
                })
            };
            if let Some(name) = profile_name.map(str::trim).filter(|s| !s.is_empty()) {
                let mut stmt = conn.prepare(
                    "SELECT id, profile_name, adb_serial, swipe_x, top_fling_y_start, top_fling_y_end,
                            mid_drag_y_start, mid_drag_y_end, mid_drag_duration_ms,
                            bottom_fling_y_start, bottom_fling_y_end, settle_wait_ms, enable_y_autosnap,
                            COALESCE(scroll_driver, 'ADB'), updated_at
                     FROM adb_scroll_profiles WHERE profile_name = ?1 LIMIT 1",
                )?;
                let mut rows = stmt.query_map([name], map_row)?;
                if let Some(res) = rows.next() {
                    return res;
                }
            }
            let mut stmt = conn.prepare(
                "SELECT id, profile_name, adb_serial, swipe_x, top_fling_y_start, top_fling_y_end,
                        mid_drag_y_start, mid_drag_y_end, mid_drag_duration_ms,
                        bottom_fling_y_start, bottom_fling_y_end, settle_wait_ms, enable_y_autosnap,
                        COALESCE(scroll_driver, 'ADB'), updated_at
                 FROM adb_scroll_profiles ORDER BY updated_at DESC, id ASC LIMIT 1",
            )?;
            let mut rows = stmt.query_map([], map_row)?;
            if let Some(res) = rows.next() {
                return res;
            }
            Ok(AdbScrollProfileRow::default())
        })
    }

    pub fn save_adb_scroll_profile(
        &self,
        prof: &AdbScrollProfileRow,
    ) -> Result<AdbScrollProfileRow, String> {
        let name = if prof.profile_name.trim().is_empty() {
            "GameLoop Default"
        } else {
            prof.profile_name.trim()
        };
        let serial = if prof.adb_serial.trim().is_empty() {
            "127.0.0.1:5555"
        } else {
            prof.adb_serial.trim()
        };
        self.with_conn(|conn| -> Result<(), rusqlite::Error> {
            let driver = if prof.scroll_driver.trim().eq_ignore_ascii_case("SCRCPY") {
                "SCRCPY"
            } else {
                "ADB"
            };
            conn.execute(
                "INSERT INTO adb_scroll_profiles (
                    profile_name, adb_serial, swipe_x,
                    top_fling_y_start, top_fling_y_end,
                    mid_drag_y_start, mid_drag_y_end, mid_drag_duration_ms,
                    bottom_fling_y_start, bottom_fling_y_end,
                    settle_wait_ms, enable_y_autosnap, scroll_driver, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, CURRENT_TIMESTAMP)
                 ON CONFLICT(profile_name) DO UPDATE SET
                    adb_serial = excluded.adb_serial,
                    swipe_x = excluded.swipe_x,
                    top_fling_y_start = excluded.top_fling_y_start,
                    top_fling_y_end = excluded.top_fling_y_end,
                    mid_drag_y_start = excluded.mid_drag_y_start,
                    mid_drag_y_end = excluded.mid_drag_y_end,
                    mid_drag_duration_ms = excluded.mid_drag_duration_ms,
                    bottom_fling_y_start = excluded.bottom_fling_y_start,
                    bottom_fling_y_end = excluded.bottom_fling_y_end,
                    settle_wait_ms = excluded.settle_wait_ms,
                    enable_y_autosnap = excluded.enable_y_autosnap,
                    scroll_driver = excluded.scroll_driver,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    name,
                    serial,
                    prof.swipe_x.clamp(50, 3840),
                    prof.top_fling_y_start.clamp(20, 2160),
                    prof.top_fling_y_end.clamp(20, 2160),
                    prof.mid_drag_y_start.clamp(20, 2160),
                    prof.mid_drag_y_end.clamp(20, 2160),
                    prof.mid_drag_duration_ms.clamp(250, 1800),
                    prof.bottom_fling_y_start.clamp(20, 2160),
                    prof.bottom_fling_y_end.clamp(20, 2160),
                    prof.settle_wait_ms.clamp(50, 1500),
                    if prof.enable_y_autosnap { 1i64 } else { 0i64 },
                    driver
                ],
            )?;
            Ok(())
        })?;
        self.load_adb_scroll_profile(Some(name))
    }

    pub fn insert_training_samples(
        &self,
        samples: &[NewTrainingSample],
    ) -> Result<usize, String> {
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            let mut inserted = 0usize;
            {
                let mut stmt = tx.prepare(
                    "INSERT INTO ai_training_dataset
                     (region_type, true_label, is_dimmed_row, raw_crop_png, source, exported_for_train)
                     VALUES (?1, ?2, ?3, ?4, ?5, 0)",
                )?;
                for s in samples {
                    let clean_label = normalize_dataset_label(&s.true_label);
                    if clean_label.is_empty() || s.raw_crop_png.is_empty() {
                        continue;
                    }
                    let clean_region = if s.region_type.trim().is_empty() {
                        "KILL_HEADER"
                    } else {
                        s.region_type.trim()
                    };
                    let clean_source = if s.source.trim().is_empty() {
                        "MANUAL_TRAINER"
                    } else {
                        s.source.trim()
                    };
                    stmt.execute(params![
                        clean_region,
                        clean_label,
                        if s.is_dimmed_row { 1i64 } else { 0i64 },
                        &s.raw_crop_png,
                        clean_source
                    ])?;
                    inserted += 1;
                }
            }
            tx.commit()?;
            Ok(inserted)
        })
    }

    pub fn get_dataset_stats(&self) -> Result<DatasetStats, String> {
        self.with_conn(|conn| {
            let mut by_label: BTreeMap<String, i64> = BTreeMap::new();
            for d in 0..=9 {
                by_label.insert(d.to_string(), 0);
            }
            by_label.insert("10_noise".to_string(), 0);

            let mut stmt = conn.prepare(
                "SELECT true_label, COUNT(*), SUM(CASE WHEN exported_for_train != 0 THEN 1 ELSE 0 END)
                 FROM ai_training_dataset
                 GROUP BY true_label",
            )?;
            let mut total = 0i64;
            let mut exported_count = 0i64;
            let rows = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                ))
            })?;
            for item in rows {
                let (lbl, cnt, exp) = item?;
                let key = normalize_dataset_label(&lbl);
                if !key.is_empty() {
                    *by_label.entry(key).or_insert(0) += cnt;
                }
                total += cnt;
                exported_count += exp;
            }
            Ok(DatasetStats {
                total,
                exported_count,
                by_label,
            })
        })
    }

    pub fn export_dataset_to_dir(&self, export_root: &Path) -> Result<DatasetExportSummary, String> {
        std::fs::create_dir_all(export_root)
            .map_err(|e| format!("Gagal cipta folder {}: {e}", export_root.display()))?;
        for d in 0..=9 {
            let sub = export_root.join(d.to_string());
            std::fs::create_dir_all(&sub)
                .map_err(|e| format!("Gagal cipta sub-folder {}: {e}", sub.display()))?;
        }
        let noise_dir = export_root.join("10_noise");
        std::fs::create_dir_all(&noise_dir)
            .map_err(|e| format!("Gagal cipta sub-folder {}: {e}", noise_dir.display()))?;

        #[derive(Clone)]
        struct ExportRow {
            id: i64,
            region_type: String,
            true_label: String,
            is_dimmed_row: bool,
            raw_crop_png: Vec<u8>,
            source: String,
            created_at: String,
        }

        let rows = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, region_type, true_label, is_dimmed_row, raw_crop_png, source, created_at
                 FROM ai_training_dataset
                 ORDER BY id ASC",
            )?;
            let mapped = stmt.query_map([], |r| {
                Ok(ExportRow {
                    id: r.get(0)?,
                    region_type: r.get(1)?,
                    true_label: r.get(2)?,
                    is_dimmed_row: r.get::<_, i64>(3)? != 0,
                    raw_crop_png: r.get(4)?,
                    source: r.get(5)?,
                    created_at: r.get(6)?,
                })
            })?;
            let mut out = Vec::new();
            for item in mapped {
                out.push(item?);
            }
            Ok(out)
        })?;

        let mut class_counts: BTreeMap<String, usize> = BTreeMap::new();
        for d in 0..=9 {
            class_counts.insert(d.to_string(), 0);
        }
        class_counts.insert("10_noise".to_string(), 0);

        let mut meta_samples = Vec::with_capacity(rows.len());
        for row in &rows {
            let folder_label = normalize_dataset_label(&row.true_label);
            if folder_label.is_empty() {
                continue;
            }
            let rel_path = format!("{}/crop_{:06}.png", folder_label, row.id);
            let dest_path = export_root.join(&rel_path);
            std::fs::write(&dest_path, &row.raw_crop_png)
                .map_err(|e| format!("Gagal tulis crop {}: {e}", dest_path.display()))?;
            *class_counts.entry(folder_label.clone()).or_insert(0) += 1;
            meta_samples.push(json!({
                "id": row.id,
                "file": rel_path,
                "regionType": row.region_type,
                "trueLabel": folder_label,
                "isDimmedRow": row.is_dimmed_row,
                "source": row.source,
                "createdAt": row.created_at,
            }));
        }

        let metadata_json = json!({
            "schemaVersion": 1,
            "tensorContract": "NCHW [1, 1, 24, 16] f32 0.0..1.0",
            "totalExported": meta_samples.len(),
            "classCounts": class_counts,
            "samples": meta_samples,
        });
        let meta_path = export_root.join("metadata.json");
        let meta_pretty = serde_json::to_string_pretty(&metadata_json)
            .map_err(|e| format!("Gagal serialisasi metadata.json: {e}"))?;
        std::fs::write(&meta_path, meta_pretty)
            .map_err(|e| format!("Gagal tulis metadata.json: {e}"))?;

        self.with_conn(|conn| {
            conn.execute("UPDATE ai_training_dataset SET exported_for_train = 1", [])?;
            Ok(())
        })?;

        Ok(DatasetExportSummary {
            export_dir: export_root.display().to_string(),
            metadata_path: meta_path.display().to_string(),
            total_exported: meta_samples.len(),
            class_counts,
        })
    }

    // --- Phase 6: match_settings, lobby_roster, live_team_state, match_events,
    // match_integrity_state, vision_anomaly_queue, model_registry ---

    pub fn load_match_settings(&self, match_id: &str) -> Result<MatchSettingsRow, String> {
        let mid = if match_id.trim().is_empty() {
            "active-match"
        } else {
            match_id.trim()
        };
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT match_id, total_teams, valid_slot_min, valid_slot_max, recall_enabled,
                        placement_pts_json, kill_point_value, debounce_frames, min_confidence, min_margin
                 FROM match_settings WHERE match_id = ?1 LIMIT 1",
            )?;
            let mut rows = stmt.query_map([mid], |r| {
                Ok(MatchSettingsRow {
                    match_id: r.get(0)?,
                    total_teams: r.get(1)?,
                    valid_slot_min: r.get(2)?,
                    valid_slot_max: r.get(3)?,
                    recall_enabled: r.get::<_, i64>(4)? != 0,
                    placement_pts_json: r
                        .get::<_, Option<String>>(5)?
                        .unwrap_or_else(|| default_pmgc_placement_json()),
                    kill_point_value: r.get(6)?,
                    debounce_frames: r.get(7)?,
                    min_confidence: r.get(8)?,
                    min_margin: r.get(9)?,
                })
            })?;
            if let Some(item) = rows.next() {
                return item;
            }
            Ok(MatchSettingsRow::default_for(mid))
        })
    }

    pub fn save_match_settings(&self, s: &MatchSettingsRow) -> Result<MatchSettingsRow, String> {
        let mid = if s.match_id.trim().is_empty() {
            "active-match"
        } else {
            s.match_id.trim()
        };
        let pts_json = if s.placement_pts_json.trim().is_empty() {
            default_pmgc_placement_json()
        } else {
            s.placement_pts_json.clone()
        };
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO match_settings (
                    match_id, total_teams, valid_slot_min, valid_slot_max, recall_enabled,
                    placement_pts_json, kill_point_value, debounce_frames, min_confidence, min_margin
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(match_id) DO UPDATE SET
                    total_teams = excluded.total_teams,
                    valid_slot_min = excluded.valid_slot_min,
                    valid_slot_max = excluded.valid_slot_max,
                    recall_enabled = excluded.recall_enabled,
                    placement_pts_json = excluded.placement_pts_json,
                    kill_point_value = excluded.kill_point_value,
                    debounce_frames = excluded.debounce_frames,
                    min_confidence = excluded.min_confidence,
                    min_margin = excluded.min_margin",
                params![
                    mid,
                    s.total_teams.clamp(1, 32),
                    s.valid_slot_min.clamp(1, 30),
                    s.valid_slot_max.clamp(s.valid_slot_min.max(1), 32),
                    if s.recall_enabled { 1i64 } else { 0i64 },
                    pts_json,
                    s.kill_point_value.clamp(0, 10),
                    s.debounce_frames.clamp(1, 10),
                    s.min_confidence.clamp(0.30, 0.999),
                    s.min_margin.clamp(0.01, 0.90),
                ],
            )?;
            Ok(())
        })?;
        self.load_match_settings(mid)
    }

    pub fn list_lobby_roster(&self, match_id: &str) -> Result<Vec<LobbyRosterEntry>, String> {
        let mid = match_id.trim();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT match_id, slot_number, row_index, team_tag, team_name, team_logo_path,
                        player_ign, prior_overall_points
                 FROM lobby_roster
                 WHERE match_id = ?1
                 ORDER BY slot_number ASC, row_index ASC",
            )?;
            let rows = stmt.query_map([mid], |r| {
                Ok(LobbyRosterEntry {
                    match_id: r.get(0)?,
                    slot_number: r.get(1)?,
                    row_index: r.get(2)?,
                    team_tag: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    team_name: r.get::<_, Option<String>>(4)?.unwrap_or_default(),
                    team_logo_path: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                    player_ign: r.get::<_, Option<String>>(6)?.unwrap_or_default(),
                    prior_overall_points: r.get(7)?,
                })
            })?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r?);
            }
            Ok(out)
        })
    }

    pub fn upsert_lobby_roster(
        &self,
        match_id: &str,
        entries: &[LobbyRosterEntry],
    ) -> Result<usize, String> {
        let mid = if match_id.trim().is_empty() {
            "active-match"
        } else {
            match_id.trim()
        };
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            let mut count = 0usize;
            {
                let mut stmt = tx.prepare(
                    "INSERT INTO lobby_roster (
                        match_id, slot_number, row_index, team_tag, team_name,
                        team_logo_path, player_ign, prior_overall_points
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                     ON CONFLICT(match_id, slot_number, row_index) DO UPDATE SET
                        team_tag = excluded.team_tag,
                        team_name = excluded.team_name,
                        team_logo_path = excluded.team_logo_path,
                        player_ign = excluded.player_ign,
                        prior_overall_points = excluded.prior_overall_points",
                )?;
                for e in entries {
                    stmt.execute(params![
                        mid,
                        e.slot_number,
                        e.row_index.clamp(0, 3),
                        e.team_tag.trim(),
                        e.team_name.trim(),
                        e.team_logo_path.trim(),
                        e.player_ign.trim(),
                        e.prior_overall_points,
                    ])?;
                    count += 1;
                }
            }
            tx.commit()?;
            Ok(count)
        })
    }

    pub fn save_live_team_state(&self, row: &LiveTeamStateDbRow) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO live_team_state (
                    match_id, slot_number, alive_mask, alive_count, player_kills_json,
                    team_kills, elim_queue_index, placement_rank, placement_points,
                    is_eliminated, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, CURRENT_TIMESTAMP)
                 ON CONFLICT(match_id, slot_number) DO UPDATE SET
                    alive_mask = excluded.alive_mask,
                    alive_count = excluded.alive_count,
                    player_kills_json = excluded.player_kills_json,
                    team_kills = excluded.team_kills,
                    elim_queue_index = excluded.elim_queue_index,
                    placement_rank = excluded.placement_rank,
                    placement_points = excluded.placement_points,
                    is_eliminated = excluded.is_eliminated,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    row.match_id,
                    row.slot_number,
                    row.alive_mask,
                    row.alive_count,
                    row.player_kills_json,
                    row.team_kills,
                    row.elim_queue_index,
                    row.placement_rank,
                    row.placement_points,
                    if row.is_eliminated { 1i64 } else { 0i64 },
                ],
            )?;
            Ok(())
        })
    }

    pub fn insert_match_event(
        &self,
        match_id: &str,
        event_type: &str,
        slot_number: Option<i32>,
        row_index: Option<i32>,
        payload_json: &str,
    ) -> Result<i64, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO match_events (match_id, event_type, slot_number, row_index, payload_json)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![match_id, event_type, slot_number, row_index, payload_json],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn record_player_kill_vote(
        &self,
        match_id: &str,
        slot_number: i32,
        player_uid: &str,
        sweep_seq: i64,
        tess_kills: Option<i32>,
        onnx_kills: Option<i32>,
        onnx_conf: Option<f64>,
        agreed: bool,
        row_max_luma: f64,
    ) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO player_kill_vote_window (
                    match_id, slot_number, player_uid, sweep_seq,
                    tess_kills, onnx_kills, onnx_conf, agreed, row_max_luma, created_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, CURRENT_TIMESTAMP)
                 ON CONFLICT(match_id, slot_number, player_uid, sweep_seq) DO UPDATE SET
                    tess_kills = excluded.tess_kills,
                    onnx_kills = excluded.onnx_kills,
                    onnx_conf = excluded.onnx_conf,
                    agreed = excluded.agreed,
                    row_max_luma = excluded.row_max_luma,
                    created_at = CURRENT_TIMESTAMP",
                params![
                    match_id,
                    slot_number,
                    player_uid,
                    sweep_seq,
                    tess_kills,
                    onnx_kills,
                    onnx_conf,
                    if agreed { 1 } else { 0 },
                    row_max_luma,
                ],
            )?;
            Ok(())
        })
    }

    pub fn save_integrity_state_ext(
        &self,
        match_id: &str,
        initial_players: i32,
        last_verified_remaining: i32,
        total_confirmed_kills: i32,
        non_kill_deaths: i32,
        unattributed_deaths: i32,
        pending_unattributed_deaths: i32,
        confirmed_non_kill_deaths: i32,
        last_full_sweep_seq: i64,
        afterlife_watch_json: &str,
    ) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO match_integrity_state (
                    match_id, initial_players, last_verified_remaining,
                    total_confirmed_kills, non_kill_deaths, unattributed_deaths,
                    pending_unattributed_deaths, confirmed_non_kill_deaths,
                    last_full_sweep_seq, afterlife_watch_json, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, CURRENT_TIMESTAMP)
                 ON CONFLICT(match_id) DO UPDATE SET
                    initial_players = excluded.initial_players,
                    last_verified_remaining = excluded.last_verified_remaining,
                    total_confirmed_kills = excluded.total_confirmed_kills,
                    non_kill_deaths = excluded.non_kill_deaths,
                    unattributed_deaths = excluded.unattributed_deaths,
                    pending_unattributed_deaths = excluded.pending_unattributed_deaths,
                    confirmed_non_kill_deaths = excluded.confirmed_non_kill_deaths,
                    last_full_sweep_seq = excluded.last_full_sweep_seq,
                    afterlife_watch_json = excluded.afterlife_watch_json,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    match_id,
                    initial_players,
                    last_verified_remaining,
                    total_confirmed_kills,
                    non_kill_deaths,
                    unattributed_deaths,
                    pending_unattributed_deaths,
                    confirmed_non_kill_deaths,
                    last_full_sweep_seq,
                    afterlife_watch_json,
                ],
            )?;
            Ok(())
        })
    }

    pub fn save_integrity_state(
        &self,
        match_id: &str,
        initial_players: i32,
        last_verified_remaining: i32,
        total_confirmed_kills: i32,
        non_kill_deaths: i32,
        unattributed_deaths: i32,
    ) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO match_integrity_state (
                    match_id, initial_players, last_verified_remaining,
                    total_confirmed_kills, non_kill_deaths, unattributed_deaths, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, CURRENT_TIMESTAMP)
                 ON CONFLICT(match_id) DO UPDATE SET
                    initial_players = excluded.initial_players,
                    last_verified_remaining = excluded.last_verified_remaining,
                    total_confirmed_kills = excluded.total_confirmed_kills,
                    non_kill_deaths = excluded.non_kill_deaths,
                    unattributed_deaths = excluded.unattributed_deaths,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    match_id,
                    initial_players,
                    last_verified_remaining,
                    total_confirmed_kills,
                    non_kill_deaths,
                    unattributed_deaths,
                ],
            )?;
            Ok(())
        })
    }

    pub fn record_kill_vote(&self, entry: &KillVoteEntry) -> Result<(), String> {
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            tx.execute(
                "INSERT INTO kill_vote_window (
                    match_id, slot_number, row_index, sweep_seq,
                    predicted_kills, onnx_confidence, row_max_luma, created_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, CURRENT_TIMESTAMP)
                 ON CONFLICT(match_id, slot_number, row_index, sweep_seq) DO UPDATE SET
                    predicted_kills = excluded.predicted_kills,
                    onnx_confidence = excluded.onnx_confidence,
                    row_max_luma = excluded.row_max_luma,
                    created_at = CURRENT_TIMESTAMP",
                params![
                    entry.match_id,
                    entry.slot_number,
                    entry.row_index,
                    entry.sweep_seq as i64,
                    entry.predicted_kills,
                    entry.onnx_confidence,
                    entry.row_max_luma,
                ],
            )?;
            // Keep only latest 5 sweeps per (match_id, slot_number, row_index)
            tx.execute(
                "DELETE FROM kill_vote_window
                 WHERE match_id = ?1 AND slot_number = ?2 AND row_index = ?3
                   AND sweep_seq NOT IN (
                       SELECT sweep_seq FROM kill_vote_window
                       WHERE match_id = ?1 AND slot_number = ?2 AND row_index = ?3
                       ORDER BY sweep_seq DESC LIMIT 5
                   )",
                params![entry.match_id, entry.slot_number, entry.row_index],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    #[allow(dead_code)]
    pub fn list_kill_votes_for_row(
        &self,
        match_id: &str,
        slot_number: i32,
        row_index: i32,
    ) -> Result<Vec<KillVoteEntry>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT match_id, slot_number, row_index, sweep_seq,
                        predicted_kills, onnx_confidence, row_max_luma
                 FROM kill_vote_window
                 WHERE match_id = ?1 AND slot_number = ?2 AND row_index = ?3
                 ORDER BY sweep_seq ASC",
            )?;
            let rows = stmt.query_map(params![match_id, slot_number, row_index], |r| {
                Ok(KillVoteEntry {
                    match_id: r.get(0)?,
                    slot_number: r.get(1)?,
                    row_index: r.get(2)?,
                    sweep_seq: r.get::<_, i64>(3)? as u64,
                    predicted_kills: r.get(4)?,
                    onnx_confidence: r.get(5)?,
                    row_max_luma: r.get(6)?,
                })
            })?;
            let mut out = Vec::new();
            for item in rows {
                out.push(item?);
            }
            Ok(out)
        })
    }

    pub fn enqueue_vision_anomaly(&self, item: &NewVisionAnomaly) -> Result<i64, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO vision_anomaly_queue (
                    match_id, slot_number, row_index, previous_value,
                    candidate_1_val, candidate_1_score, candidate_2_val, candidate_2_score,
                    rejection_reason, cropped_roi_png
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    item.match_id,
                    item.slot_number,
                    item.row_index,
                    item.previous_value,
                    item.candidate_1_val,
                    item.candidate_1_score,
                    item.candidate_2_val,
                    item.candidate_2_score,
                    item.rejection_reason,
                    &item.cropped_roi_png,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn list_pending_anomalies(&self, match_id: &str) -> Result<Vec<VisionAnomalyRow>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, match_id, slot_number, row_index, previous_value,
                        candidate_1_val, candidate_1_score, candidate_2_val, candidate_2_score,
                        rejection_reason, cropped_roi_png, resolved_value, promoted_to_dataset, created_at
                 FROM vision_anomaly_queue
                 WHERE match_id = ?1 AND resolved_value IS NULL
                 ORDER BY id DESC LIMIT 50",
            )?;
            let rows = stmt.query_map([match_id], |r| {
                Ok(VisionAnomalyRow {
                    id: r.get(0)?,
                    match_id: r.get(1)?,
                    slot_number: r.get(2)?,
                    row_index: r.get(3)?,
                    previous_value: r.get(4)?,
                    candidate_1_val: r.get(5)?,
                    candidate_1_score: r.get(6)?,
                    candidate_2_val: r.get(7)?,
                    candidate_2_score: r.get(8)?,
                    rejection_reason: r.get::<_, Option<String>>(9)?.unwrap_or_default(),
                    cropped_roi_png: r.get::<_, Option<Vec<u8>>>(10)?.unwrap_or_default(),
                    resolved_value: r.get(11)?,
                    promoted_to_dataset: r.get::<_, i64>(12)? != 0,
                    created_at: r.get(13)?,
                })
            })?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn list_recent_anomalies(&self, match_id: &str, limit: usize) -> Result<Vec<VisionAnomalyRow>, String> {
        let cap = limit.clamp(1, 200) as i64;
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, match_id, slot_number, row_index, previous_value,
                        candidate_1_val, candidate_1_score, candidate_2_val, candidate_2_score,
                        rejection_reason, cropped_roi_png, resolved_value, promoted_to_dataset, created_at
                 FROM vision_anomaly_queue
                 WHERE match_id = ?1
                 ORDER BY CASE WHEN resolved_value IS NULL THEN 0 ELSE 1 END, id DESC
                 LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![match_id, cap], |r| {
                Ok(VisionAnomalyRow {
                    id: r.get(0)?,
                    match_id: r.get(1)?,
                    slot_number: r.get(2)?,
                    row_index: r.get(3)?,
                    previous_value: r.get(4)?,
                    candidate_1_val: r.get(5)?,
                    candidate_1_score: r.get(6)?,
                    candidate_2_val: r.get(7)?,
                    candidate_2_score: r.get(8)?,
                    rejection_reason: r.get::<_, Option<String>>(9)?.unwrap_or_default(),
                    cropped_roi_png: r.get::<_, Option<Vec<u8>>>(10)?.unwrap_or_default(),
                    resolved_value: r.get(11)?,
                    promoted_to_dataset: r.get::<_, i64>(12)? != 0,
                    created_at: r.get(13)?,
                })
            })?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    pub fn resolve_vision_anomaly_with_source(
        &self,
        anomaly_id: i64,
        resolved_value: i32,
        promote_to_dataset: bool,
        source: &str,
    ) -> Result<(), String> {
        let should_promote = promote_to_dataset && (0..=10).contains(&resolved_value);
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE vision_anomaly_queue
                 SET resolved_value = ?2, promoted_to_dataset = ?3
                 WHERE id = ?1",
                params![anomaly_id, resolved_value, if should_promote { 1i64 } else { 0i64 }],
            )?;
            Ok(())
        })?;
        if should_promote {
            let blob_opt: Option<Vec<u8>> = self.with_conn(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT cropped_roi_png FROM vision_anomaly_queue WHERE id = ?1 LIMIT 1",
                )?;
                let mut rows = stmt.query_map([anomaly_id], |r| r.get::<_, Option<Vec<u8>>>(0))?;
                if let Some(res) = rows.next() {
                    return res;
                }
                Ok(None)
            })?;
            if let Some(png) = blob_opt.filter(|b| !b.is_empty()) {
                let label = if resolved_value == 10 {
                    "10_noise".to_string()
                } else {
                    resolved_value.to_string()
                };
                let _ = self.insert_training_samples(&[NewTrainingSample {
                    region_type: "KILL_HEADER".to_string(),
                    true_label: label,
                    is_dimmed_row: false,
                    raw_crop_png: png,
                    source: if source.trim().is_empty() {
                        "ANOMALY_RESOLVER".to_string()
                    } else {
                        source.trim().to_string()
                    },
                }]);
            }
        }
        Ok(())
    }

    pub fn dismiss_vision_anomaly(&self, anomaly_id: i64) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE vision_anomaly_queue
                 SET resolved_value = -1, promoted_to_dataset = 0
                 WHERE id = ?1",
                params![anomaly_id],
            )?;
            Ok(())
        })
    }

    pub fn list_models(&self) -> Result<Vec<ModelRegistryRow>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, version_tag, onnx_file_path, validation_accuracy, training_samples_count, is_active, created_at, domain
                 FROM model_registry
                 ORDER BY domain ASC, is_active DESC, id DESC",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(ModelRegistryRow {
                    id: r.get(0)?,
                    version_tag: r.get(1)?,
                    onnx_file_path: r.get(2)?,
                    validation_accuracy: r.get(3)?,
                    training_samples_count: r.get(4)?,
                    is_active: r.get::<_, i64>(5)? != 0,
                    created_at: r.get(6)?,
                    domain: r
                        .get::<_, Option<String>>(7)?
                        .unwrap_or_else(|| "SPECTATOR_3X3".to_string()),
                })
            })?;
            let mut out = Vec::new();
            for item in rows {
                out.push(item?);
            }
            Ok(out)
        })
    }

    pub fn register_and_activate_model(
        &self,
        version_tag: &str,
        onnx_file_path: &str,
        validation_accuracy: Option<f64>,
        training_samples_count: Option<i64>,
        set_active: bool,
    ) -> Result<ModelRegistryRow, String> {
        self.register_and_activate_model_for_domain(
            version_tag,
            onnx_file_path,
            validation_accuracy,
            training_samples_count,
            "SPECTATOR_3X3",
            set_active,
        )
    }

    pub fn register_and_activate_model_for_domain(
        &self,
        version_tag: &str,
        onnx_file_path: &str,
        validation_accuracy: Option<f64>,
        training_samples_count: Option<i64>,
        domain: &str,
        set_active: bool,
    ) -> Result<ModelRegistryRow, String> {
        let tag = version_tag.trim();
        let path = onnx_file_path.trim();
        let dom = normalize_model_domain(Some(domain));
        if tag.is_empty() || path.is_empty() {
            return Err("version_tag dan onnx_file_path wajib diisi.".to_string());
        }
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            if set_active {
                tx.execute(
                    "UPDATE model_registry SET is_active = 0 WHERE domain = ?1",
                    [dom],
                )?;
            }
            tx.execute(
                "INSERT INTO model_registry (
                    version_tag, onnx_file_path, validation_accuracy, training_samples_count, is_active, domain
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(version_tag) DO UPDATE SET
                    onnx_file_path = excluded.onnx_file_path,
                    validation_accuracy = COALESCE(excluded.validation_accuracy, model_registry.validation_accuracy),
                    training_samples_count = COALESCE(excluded.training_samples_count, model_registry.training_samples_count),
                    domain = excluded.domain,
                    is_active = excluded.is_active",
                params![
                    tag,
                    path,
                    validation_accuracy,
                    training_samples_count,
                    if set_active { 1i64 } else { 0i64 },
                    dom,
                ],
            )?;
            let row = tx.query_row(
                "SELECT id, version_tag, onnx_file_path, validation_accuracy, training_samples_count, is_active, created_at, domain
                 FROM model_registry WHERE version_tag = ?1 LIMIT 1",
                [tag],
                |r| {
                    Ok(ModelRegistryRow {
                        id: r.get(0)?,
                        version_tag: r.get(1)?,
                        onnx_file_path: r.get(2)?,
                        validation_accuracy: r.get(3)?,
                        training_samples_count: r.get(4)?,
                        is_active: r.get::<_, i64>(5)? != 0,
                        created_at: r.get(6)?,
                        domain: r
                            .get::<_, Option<String>>(7)?
                            .unwrap_or_else(|| "SPECTATOR_3X3".to_string()),
                    })
                },
            )?;
            tx.commit()?;
            Ok(row)
        })
    }

    pub fn get_active_model(&self) -> Result<Option<ModelRegistryRow>, String> {
        self.get_active_model_for_domain("SPECTATOR_3X3")
    }

    pub fn get_active_model_for_domain(
        &self,
        domain: &str,
    ) -> Result<Option<ModelRegistryRow>, String> {
        let dom = normalize_model_domain(Some(domain));
        let models = self.list_models()?;
        Ok(models
            .into_iter()
            .find(|m| m.is_active && normalize_model_domain(Some(&m.domain)) == dom))
    }

    pub fn insert_replay_benchmark_run(
        &self,
        row: &ReplayBenchmarkRunRow,
    ) -> Result<i64, String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO replay_benchmark_runs (
                    match_id, video_filename, app_version, playback_speed,
                    total_frames_scanned, anomalies_triggered, final_total_kills,
                    final_non_kill_deaths, notes, created_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, CURRENT_TIMESTAMP)",
                params![
                    row.match_id,
                    row.video_filename,
                    row.app_version,
                    row.playback_speed,
                    row.total_frames_scanned,
                    row.anomalies_triggered,
                    row.final_total_kills,
                    row.final_non_kill_deaths,
                    row.notes,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn list_replay_benchmark_runs(&self, limit: i64) -> Result<Vec<ReplayBenchmarkRunRow>, String> {
        let cap = limit.clamp(1, 200);
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, match_id, video_filename, app_version, playback_speed,
                        total_frames_scanned, anomalies_triggered, final_total_kills,
                        final_non_kill_deaths, notes, created_at
                 FROM replay_benchmark_runs
                 ORDER BY id DESC
                 LIMIT ?1",
            )?;
            let rows = stmt.query_map([cap], |r| {
                Ok(ReplayBenchmarkRunRow {
                    id: Some(r.get(0)?),
                    match_id: r.get(1)?,
                    video_filename: r.get(2)?,
                    app_version: r.get(3)?,
                    playback_speed: r.get(4)?,
                    total_frames_scanned: r.get(5)?,
                    anomalies_triggered: r.get(6)?,
                    final_total_kills: r.get(7)?,
                    final_non_kill_deaths: r.get(8)?,
                    notes: r.get(9)?,
                    created_at: r.get(10)?,
                })
            })?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    /// Removes all temporary replay_* rows from live state/event/vote tables while preserving
    /// replay_benchmark_runs and any promoted crops in ai_training_dataset.
    pub fn clean_replay_data(&self) -> Result<usize, String> {
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            let mut total = 0usize;
            for table in [
                "live_team_state",
                "match_events",
                "match_integrity_state",
                "kill_vote_window",
                "player_kill_vote_window",
                "player_visual_identities",
                "vision_anomaly_queue",
                "lobby_roster",
                "match_settings",
            ] {
                let sql = format!("DELETE FROM {table} WHERE match_id LIKE 'replay_%'");
                total += tx.execute(&sql, [])?;
            }
            tx.commit()?;
            Ok(total)
        })
    }

    pub fn upsert_player_visual_identities(
        &self,
        match_id: &str,
        entries: &[PlayerVisualIdentityRow],
    ) -> Result<usize, String> {
        let mid = match_id.trim();
        if mid.is_empty() || entries.is_empty() {
            return Ok(0);
        }
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            let mut saved = 0usize;
            for item in entries {
                if item.sobel_template_64x16.len() != 1024 {
                    continue;
                }
                let uid = item.player_uid.trim();
                let ign = item.canonical_ign.trim();
                if uid.is_empty() || ign.is_empty() {
                    continue;
                }
                tx.execute(
                    "INSERT INTO player_visual_identities
                       (match_id, slot_number, player_uid, canonical_ign, sobel_template_64x16, source, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, CURRENT_TIMESTAMP)
                     ON CONFLICT(match_id, slot_number, player_uid) DO UPDATE SET
                       canonical_ign = excluded.canonical_ign,
                       sobel_template_64x16 = excluded.sobel_template_64x16,
                       source = excluded.source",
                    params![
                        mid,
                        item.slot_number,
                        uid,
                        ign,
                        item.sobel_template_64x16,
                        item.source
                    ],
                )?;
                saved += 1;
            }
            tx.commit()?;
            Ok(saved)
        })
    }

    pub fn list_player_visual_identities(
        &self,
        match_id: &str,
        slot_filter: Option<i32>,
    ) -> Result<Vec<PlayerVisualIdentityRow>, String> {
        let mid = match_id.trim();
        self.with_conn(|conn| {
            let mut out = Vec::new();
            if let Some(slot) = slot_filter {
                let mut stmt = conn.prepare(
                    "SELECT match_id, slot_number, player_uid, canonical_ign, sobel_template_64x16, source
                     FROM player_visual_identities
                     WHERE match_id = ?1 AND slot_number = ?2
                     ORDER BY player_uid ASC",
                )?;
                let rows = stmt.query_map(params![mid, slot], |r| {
                    Ok(PlayerVisualIdentityRow {
                        match_id: r.get(0)?,
                        slot_number: r.get(1)?,
                        player_uid: r.get(2)?,
                        canonical_ign: r.get(3)?,
                        sobel_template_64x16: r.get(4)?,
                        source: r.get(5)?,
                    })
                })?;
                for row in rows {
                    out.push(row?);
                }
            } else {
                let mut stmt = conn.prepare(
                    "SELECT match_id, slot_number, player_uid, canonical_ign, sobel_template_64x16, source
                     FROM player_visual_identities
                     WHERE match_id = ?1
                     ORDER BY slot_number ASC, player_uid ASC",
                )?;
                let rows = stmt.query_map(params![mid], |r| {
                    Ok(PlayerVisualIdentityRow {
                        match_id: r.get(0)?,
                        slot_number: r.get(1)?,
                        player_uid: r.get(2)?,
                        canonical_ign: r.get(3)?,
                        sobel_template_64x16: r.get(4)?,
                        source: r.get(5)?,
                    })
                })?;
                for row in rows {
                    out.push(row?);
                }
            }
            Ok(out)
        })
    }

    pub fn cleanup_match_rows(&self, match_id: &str) -> Result<(), String> {
        let mid = match_id.trim();
        if mid.is_empty() {
            return Ok(());
        }
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            tx.execute("DELETE FROM live_team_state WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM match_events WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM match_integrity_state WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM kill_vote_window WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM player_kill_vote_window WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM player_visual_identities WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM vision_anomaly_queue WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM lobby_roster WHERE match_id = ?1", [mid])?;
            tx.execute("DELETE FROM match_settings WHERE match_id = ?1", [mid])?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn count_match_rows(&self, table: &str, match_id: &str) -> Result<i64, String> {
        let sql = match table {
            "live_team_state" => "SELECT COUNT(*) FROM live_team_state WHERE match_id = ?1",
            "match_events" => "SELECT COUNT(*) FROM match_events WHERE match_id = ?1",
            "match_integrity_state" => "SELECT COUNT(*) FROM match_integrity_state WHERE match_id = ?1",
            _ => return Err(format!("Unsupported table count check: {table}")),
        };
        self.with_conn(|conn| conn.query_row(sql, [match_id], |r| r.get::<_, i64>(0)))
    }

    #[allow(dead_code)]
    pub fn set_active_model(&self, version_tag: &str) -> Result<ModelRegistryRow, String> {
        self.set_active_model_for_domain(None, Some(version_tag), None)
    }

    pub fn set_active_model_for_domain(
        &self,
        model_id: Option<i64>,
        version_tag: Option<&str>,
        domain_override: Option<&str>,
    ) -> Result<ModelRegistryRow, String> {
        let tag_opt = version_tag.map(str::trim).filter(|s| !s.is_empty());
        if model_id.is_none() && tag_opt.is_none() {
            return Err("model_id atau version_tag wajib diisi.".to_string());
        }
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            let (id, row_domain): (i64, String) = if let Some(mid) = model_id {
                tx.query_row(
                    "SELECT id, COALESCE(domain, 'SPECTATOR_3X3') FROM model_registry WHERE id = ?1 LIMIT 1",
                    [mid],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?
            } else {
                tx.query_row(
                    "SELECT id, COALESCE(domain, 'SPECTATOR_3X3') FROM model_registry WHERE version_tag = ?1 LIMIT 1",
                    [tag_opt.unwrap()],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?
            };
            let target_domain = domain_override
                .map(|d| normalize_model_domain(Some(d)))
                .unwrap_or_else(|| normalize_model_domain(Some(&row_domain)));
            tx.execute(
                "UPDATE model_registry SET is_active = 0 WHERE domain = ?1",
                [target_domain],
            )?;
            tx.execute(
                "UPDATE model_registry SET is_active = 1, domain = ?2 WHERE id = ?1",
                params![id, target_domain],
            )?;
            let row = tx.query_row(
                "SELECT id, version_tag, onnx_file_path, validation_accuracy, training_samples_count, is_active, created_at, domain
                 FROM model_registry WHERE id = ?1 LIMIT 1",
                [id],
                |r| {
                    Ok(ModelRegistryRow {
                        id: r.get(0)?,
                        version_tag: r.get(1)?,
                        onnx_file_path: r.get(2)?,
                        validation_accuracy: r.get(3)?,
                        training_samples_count: r.get(4)?,
                        is_active: r.get::<_, i64>(5)? != 0,
                        created_at: r.get(6)?,
                        domain: r
                            .get::<_, Option<String>>(7)?
                            .unwrap_or_else(|| "SPECTATOR_3X3".to_string()),
                    })
                },
            )?;
            tx.commit()?;
            Ok(row)
        })
    }
}

pub fn default_pmgc_placement_json() -> String {
    "[10,6,5,4,3,2,1,1,0,0,0,0,0,0,0,0,0,0,0,0]".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchSettingsRow {
    pub match_id: String,
    pub total_teams: i32,
    pub valid_slot_min: i32,
    pub valid_slot_max: i32,
    pub recall_enabled: bool,
    pub placement_pts_json: String,
    pub kill_point_value: i32,
    pub debounce_frames: i32,
    pub min_confidence: f32,
    pub min_margin: f32,
}

impl MatchSettingsRow {
    pub fn default_for(match_id: &str) -> Self {
        Self {
            match_id: match_id.to_string(),
            total_teams: 20,
            valid_slot_min: 3,
            valid_slot_max: 22,
            recall_enabled: false,
            placement_pts_json: default_pmgc_placement_json(),
            kill_point_value: 1,
            debounce_frames: 3,
            min_confidence: 0.85,
            min_margin: 0.15,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LobbyRosterEntry {
    pub match_id: String,
    pub slot_number: i32,
    pub row_index: i32,
    pub team_tag: String,
    pub team_name: String,
    pub team_logo_path: String,
    pub player_ign: String,
    pub prior_overall_points: i32,
}

#[derive(Debug, Clone)]
pub struct LiveTeamStateDbRow {
    pub match_id: String,
    pub slot_number: i32,
    pub alive_mask: String,
    pub alive_count: i32,
    pub player_kills_json: String,
    pub team_kills: i32,
    pub elim_queue_index: Option<i32>,
    pub placement_rank: Option<i32>,
    pub placement_points: i32,
    pub is_eliminated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KillVoteEntry {
    pub match_id: String,
    pub slot_number: i32,
    pub row_index: i32,
    pub sweep_seq: u64,
    pub predicted_kills: u32,
    pub onnx_confidence: f32,
    pub row_max_luma: f32,
}

pub struct NewVisionAnomaly {
    pub match_id: String,
    pub slot_number: Option<i32>,
    pub row_index: Option<i32>,
    pub previous_value: Option<i32>,
    pub candidate_1_val: Option<i32>,
    pub candidate_1_score: Option<f32>,
    pub candidate_2_val: Option<i32>,
    pub candidate_2_score: Option<f32>,
    pub rejection_reason: String,
    pub cropped_roi_png: Vec<u8>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VisionAnomalyRow {
    pub id: i64,
    pub match_id: String,
    pub slot_number: Option<i32>,
    pub row_index: Option<i32>,
    pub previous_value: Option<i32>,
    pub candidate_1_val: Option<i32>,
    pub candidate_1_score: Option<f32>,
    pub candidate_2_val: Option<i32>,
    pub candidate_2_score: Option<f32>,
    pub rejection_reason: String,
    pub cropped_roi_png: Vec<u8>,
    pub resolved_value: Option<i32>,
    pub promoted_to_dataset: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelRegistryRow {
    pub id: i64,
    pub version_tag: String,
    pub onnx_file_path: String,
    pub validation_accuracy: Option<f64>,
    pub training_samples_count: Option<i64>,
    pub is_active: bool,
    pub created_at: String,
    pub domain: String,
}

pub fn normalize_model_domain(raw: Option<&str>) -> &'static str {
    match raw
        .map(|s| s.trim().to_ascii_uppercase())
        .as_deref()
    {
        Some("RESULT_GOLD") | Some("RESULT") => "RESULT_GOLD",
        _ => "SPECTATOR_3X3",
    }
}

pub fn normalize_dataset_label(raw: &str) -> String {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.len() == 1 && trimmed.chars().all(|c| c.is_ascii_digit()) {
        return trimmed;
    }
    if trimmed == "x" || trimmed == "10" || trimmed == "noise" || trimmed == "10_noise" {
        return "10_noise".to_string();
    }
    String::new()
}

pub struct NewTrainingSample {
    pub region_type: String,
    pub true_label: String,
    pub is_dimmed_row: bool,
    pub raw_crop_png: Vec<u8>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetStats {
    pub total: i64,
    pub exported_count: i64,
    pub by_label: BTreeMap<String, i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetExportSummary {
    pub export_dir: String,
    pub metadata_path: String,
    pub total_exported: usize,
    pub class_counts: BTreeMap<String, usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalibrationProfileRow {
    pub id: i64,
    pub profile_name: String,
    pub roi_config_json: String,
    pub updated_at: String,
}

fn default_scroll_driver() -> String {
    "ADB".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdbScrollProfileRow {
    pub id: i64,
    pub profile_name: String,
    pub adb_serial: String,
    pub swipe_x: i32,
    pub top_fling_y_start: i32,
    pub top_fling_y_end: i32,
    pub mid_drag_y_start: i32,
    pub mid_drag_y_end: i32,
    pub mid_drag_duration_ms: i32,
    pub bottom_fling_y_start: i32,
    pub bottom_fling_y_end: i32,
    pub settle_wait_ms: i32,
    pub enable_y_autosnap: bool,
    #[serde(default = "default_scroll_driver")]
    pub scroll_driver: String, // "ADB" (default) | "SCRCPY" (control-only stub)
    pub updated_at: String,
}

impl Default for AdbScrollProfileRow {
    fn default() -> Self {
        Self {
            id: 0,
            profile_name: "GameLoop Default".to_string(),
            adb_serial: "127.0.0.1:5555".to_string(),
            swipe_x: 960,
            top_fling_y_start: 300,
            top_fling_y_end: 950,
            mid_drag_y_start: 820,
            mid_drag_y_end: 240,
            mid_drag_duration_ms: 700,
            bottom_fling_y_start: 900,
            bottom_fling_y_end: 200,
            settle_wait_ms: 250,
            enable_y_autosnap: true,
            scroll_driver: default_scroll_driver(),
            updated_at: String::new(),
        }
    }
}

fn run_migrations(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS calibration_profiles (
            id INTEGER PRIMARY KEY,
            profile_name TEXT UNIQUE,
            roi_config_json TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS adb_scroll_profiles (
            id INTEGER PRIMARY KEY,
            profile_name TEXT UNIQUE,
            adb_serial TEXT DEFAULT '127.0.0.1:5555',
            swipe_x INTEGER DEFAULT 960,
            top_fling_y_start INTEGER DEFAULT 300,
            top_fling_y_end INTEGER DEFAULT 950,
            mid_drag_y_start INTEGER DEFAULT 820,
            mid_drag_y_end INTEGER DEFAULT 240,
            mid_drag_duration_ms INTEGER DEFAULT 700,
            bottom_fling_y_start INTEGER DEFAULT 900,
            bottom_fling_y_end INTEGER DEFAULT 200,
            settle_wait_ms INTEGER DEFAULT 250,
            enable_y_autosnap INTEGER DEFAULT 1,
            scroll_driver TEXT NOT NULL DEFAULT 'ADB',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS match_settings (
            match_id TEXT PRIMARY KEY,
            total_teams INTEGER DEFAULT 20,
            valid_slot_min INTEGER DEFAULT 3,
            valid_slot_max INTEGER DEFAULT 22,
            recall_enabled INTEGER DEFAULT 0,
            placement_pts_json TEXT,
            kill_point_value INTEGER DEFAULT 1,
            debounce_frames INTEGER DEFAULT 3,
            min_confidence REAL DEFAULT 0.85,
            min_margin REAL DEFAULT 0.15
        );

        CREATE TABLE IF NOT EXISTS lobby_roster (
            match_id TEXT,
            slot_number INTEGER,
            row_index INTEGER,
            team_tag TEXT,
            team_name TEXT,
            team_logo_path TEXT,
            player_ign TEXT,
            prior_overall_points INTEGER DEFAULT 0,
            PRIMARY KEY (match_id, slot_number, row_index)
        );

        CREATE TABLE IF NOT EXISTS live_team_state (
            match_id TEXT,
            slot_number INTEGER,
            alive_mask TEXT DEFAULT '1111',
            alive_count INTEGER DEFAULT 4,
            player_kills_json TEXT DEFAULT '[0,0,0,0]',
            team_kills INTEGER DEFAULT 0,
            elim_queue_index INTEGER,
            placement_rank INTEGER,
            placement_points INTEGER DEFAULT 0,
            is_eliminated INTEGER DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (match_id, slot_number)
        );

        CREATE TABLE IF NOT EXISTS match_events (
            id INTEGER PRIMARY KEY,
            match_id TEXT,
            event_type TEXT,
            slot_number INTEGER,
            row_index INTEGER,
            payload_json TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_match_events_match_created
            ON match_events (match_id, created_at);

        CREATE TABLE IF NOT EXISTS match_integrity_state (
            match_id TEXT PRIMARY KEY,
            initial_players INTEGER,
            last_verified_remaining INTEGER,
            total_confirmed_kills INTEGER DEFAULT 0,
            non_kill_deaths INTEGER DEFAULT 0,
            unattributed_deaths INTEGER DEFAULT 0,
            pending_unattributed_deaths INTEGER DEFAULT 0,
            confirmed_non_kill_deaths INTEGER DEFAULT 0,
            last_full_sweep_seq INTEGER DEFAULT 0,
            afterlife_watch_json TEXT DEFAULT '[]',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS kill_vote_window (
            match_id TEXT,
            slot_number INTEGER,
            row_index INTEGER,
            sweep_seq INTEGER,
            predicted_kills INTEGER,
            onnx_confidence REAL,
            row_max_luma REAL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (match_id, slot_number, row_index, sweep_seq)
        );

        CREATE TABLE IF NOT EXISTS vision_anomaly_queue (
            id INTEGER PRIMARY KEY,
            match_id TEXT,
            slot_number INTEGER,
            row_index INTEGER,
            previous_value INTEGER,
            candidate_1_val INTEGER,
            candidate_1_score REAL,
            candidate_2_val INTEGER,
            candidate_2_score REAL,
            rejection_reason TEXT,
            cropped_roi_png BLOB,
            resolved_value INTEGER,
            promoted_to_dataset INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_anomaly_queue_pending
            ON vision_anomaly_queue (match_id, promoted_to_dataset, resolved_value);

        CREATE TABLE IF NOT EXISTS ai_training_dataset (
            id INTEGER PRIMARY KEY,
            region_type TEXT,
            true_label TEXT,
            is_dimmed_row INTEGER DEFAULT 0,
            raw_crop_png BLOB,
            source TEXT,
            exported_for_train INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS replay_benchmark_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id TEXT NOT NULL,
            video_filename TEXT NOT NULL,
            app_version TEXT NOT NULL,
            playback_speed REAL DEFAULT 1.0,
            total_frames_scanned INTEGER DEFAULT 0,
            anomalies_triggered INTEGER DEFAULT 0,
            final_total_kills INTEGER DEFAULT 0,
            final_non_kill_deaths INTEGER DEFAULT 0,
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS player_visual_identities (
            match_id TEXT NOT NULL,
            slot_number INTEGER NOT NULL,
            player_uid TEXT NOT NULL,
            canonical_ign TEXT NOT NULL,
            sobel_template_64x16 BLOB NOT NULL,
            source TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (match_id, slot_number, player_uid)
        );

        CREATE TABLE IF NOT EXISTS player_kill_vote_window (
            match_id TEXT NOT NULL,
            slot_number INTEGER NOT NULL,
            player_uid TEXT NOT NULL,
            sweep_seq INTEGER NOT NULL,
            tess_kills INTEGER,
            onnx_kills INTEGER,
            onnx_conf REAL,
            agreed INTEGER NOT NULL DEFAULT 0,
            row_max_luma REAL NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (match_id, slot_number, player_uid, sweep_seq)
        );

        CREATE TABLE IF NOT EXISTS app_ota_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            active_bundle_version TEXT NOT NULL DEFAULT 'embedded',
            active_bundle_path TEXT,
            last_known_good_path TEXT,
            last_checked_at DATETIME,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        INSERT OR IGNORE INTO app_ota_state (id, active_bundle_version) VALUES (1, 'embedded');

        CREATE TABLE IF NOT EXISTS model_registry (
            id INTEGER PRIMARY KEY,
            version_tag TEXT UNIQUE,
            onnx_file_path TEXT,
            validation_accuracy REAL,
            training_samples_count INTEGER,
            is_active INTEGER DEFAULT 0,
            domain TEXT NOT NULL DEFAULT 'SPECTATOR_3X3',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        ",
    )
    .map_err(|e| format!("Failed creating broadcast SQLite schema: {e}"))?;

    // Idempotent column migrations for existing scrimhub.db files
    let existing_integrity_cols: Vec<String> = {
        let mut stmt = conn
            .prepare("PRAGMA table_info(match_integrity_state)")
            .map_err(|e| format!("Failed inspecting match_integrity_state: {e}"))?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Failed reading match_integrity_state columns: {e}"))?
            .filter_map(Result::ok)
            .collect();
        cols
    };
    let integrity_migrations = [
        ("unattributed_deaths", "ALTER TABLE match_integrity_state ADD COLUMN unattributed_deaths INTEGER DEFAULT 0"),
        ("pending_unattributed_deaths", "ALTER TABLE match_integrity_state ADD COLUMN pending_unattributed_deaths INTEGER DEFAULT 0"),
        ("confirmed_non_kill_deaths", "ALTER TABLE match_integrity_state ADD COLUMN confirmed_non_kill_deaths INTEGER DEFAULT 0"),
        ("last_full_sweep_seq", "ALTER TABLE match_integrity_state ADD COLUMN last_full_sweep_seq INTEGER DEFAULT 0"),
        ("afterlife_watch_json", "ALTER TABLE match_integrity_state ADD COLUMN afterlife_watch_json TEXT DEFAULT '[]'"),
    ];
    for (col_name, alter_sql) in integrity_migrations {
        if !existing_integrity_cols.iter().any(|c| c == col_name) {
            conn.execute(alter_sql, [])
                .map_err(|e| format!("Failed adding {col_name} column: {e}"))?;
        }
    }

    // Idempotent column migration for existing scrimhub.db files lacking model_registry.domain
    let has_domain: bool = {
        let mut stmt = conn
            .prepare("PRAGMA table_info(model_registry)")
            .map_err(|e| format!("Failed inspecting model_registry: {e}"))?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Failed reading model_registry columns: {e}"))?
            .filter_map(Result::ok)
            .collect();
        cols.iter().any(|c| c == "domain")
    };
    if !has_domain {
        conn.execute(
            "ALTER TABLE model_registry ADD COLUMN domain TEXT NOT NULL DEFAULT 'SPECTATOR_3X3'",
            [],
        )
        .map_err(|e| format!("Failed adding model_registry.domain column: {e}"))?;
    }

    // Idempotent column migration for adb_scroll_profiles.scroll_driver ("ADB" | "SCRCPY")
    let has_scroll_driver: bool = {
        let mut stmt = conn
            .prepare("PRAGMA table_info(adb_scroll_profiles)")
            .map_err(|e| format!("Failed inspecting adb_scroll_profiles: {e}"))?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| format!("Failed reading adb_scroll_profiles columns: {e}"))?
            .filter_map(Result::ok)
            .collect();
        cols.iter().any(|c| c == "scroll_driver")
    };
    if !has_scroll_driver {
        conn.execute(
            "ALTER TABLE adb_scroll_profiles ADD COLUMN scroll_driver TEXT NOT NULL DEFAULT 'ADB'",
            [],
        )
        .map_err(|e| format!("Failed adding adb_scroll_profiles.scroll_driver column: {e}"))?;
    }

    for table in EXPECTED_TABLES {
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists == 0 {
            return Err(format!("Expected SQLite table missing after migration: {table}"));
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_and_migrates_all_ten_tables_idempotently() {
        let tmp = std::env::temp_dir().join(format!(
            "scrimhub_db_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let db1 = BroadcastDb::open_in_dir(&tmp).expect("first migration succeeds");
        assert_eq!(db1.table_count(), 15);
        let db2 = BroadcastDb::open_in_dir(&tmp).expect("second idempotent open succeeds");
        assert_eq!(db2.table_count(), 15);
        // Verify clean_replay_data removes replay_* live rows while keeping benchmarks & dataset crops
        let _ = db2
            .insert_replay_benchmark_run(&ReplayBenchmarkRunRow {
                id: None,
                match_id: "replay_20261225_0300".to_string(),
                video_filename: "test_match_day5.mp4".to_string(),
                app_version: "v1.1.18".to_string(),
                playback_speed: 1.5,
                total_frames_scanned: 420,
                anomalies_triggered: 2,
                final_total_kills: 72,
                final_non_kill_deaths: 5,
                notes: Some("smoke".to_string()),
                created_at: None,
            })
            .expect("insert benchmark");
        db2.upsert_player_visual_identities(
            "replay_20261225_0300",
            &[PlayerVisualIdentityRow {
                match_id: "replay_20261225_0300".to_string(),
                slot_number: 3,
                player_uid: "S03_P0".to_string(),
                canonical_ign: "Alpha".to_string(),
                sobel_template_64x16: vec![1u8; 1024],
                source: "RAPIDOCR_BOOTSTRAP".to_string(),
            }],
        )
        .unwrap();
        let deleted = db2.clean_replay_data().expect("clean replay data");
        assert!(deleted >= 1);
        assert!(db2
            .list_player_visual_identities("replay_20261225_0300", None)
            .unwrap()
            .is_empty());
        assert_eq!(db2.list_replay_benchmark_runs(10).unwrap().len(), 1);
        let saved_ids = db2
            .upsert_player_visual_identities(
                "m1",
                &[PlayerVisualIdentityRow {
                    match_id: "m1".to_string(),
                    slot_number: 10,
                    player_uid: "S10_P1".to_string(),
                    canonical_ign: "H2K路飞".to_string(),
                    sobel_template_64x16: vec![42u8; 1024],
                    source: "RAPIDOCR_BOOTSTRAP".to_string(),
                }],
            )
            .expect("upsert player visual identity");
        assert_eq!(saved_ids, 1);
        let loaded_ids = db2.list_player_visual_identities("m1", Some(10)).unwrap();
        assert_eq!(loaded_ids.len(), 1);
        assert_eq!(loaded_ids[0].canonical_ign, "H2K路飞");
        assert_eq!(loaded_ids[0].sobel_template_64x16.len(), 1024);
        let row_count: i64 = db2
            .with_conn(|conn| {
                conn.query_row("SELECT COUNT(*) FROM live_team_state", [], |r| r.get(0))
            })
            .expect("with_conn query succeeds");
        assert_eq!(row_count, 0);

        let saved = db2
            .save_calibration_profile("GameLoop 1080p", r#"{"cardW":0.28}"#)
            .expect("save profile succeeds");
        assert_eq!(saved.profile_name, "GameLoop 1080p");
        assert_eq!(db2.list_calibration_profiles().unwrap().len(), 1);
        assert!(db2.delete_calibration_profile("GameLoop 1080p").unwrap());
        assert_eq!(db2.list_calibration_profiles().unwrap().len(), 0);

        let mut adb_prof = AdbScrollProfileRow::default();
        adb_prof.mid_drag_duration_ms = 720;
        let saved_adb = db2.save_adb_scroll_profile(&adb_prof).expect("save adb profile");
        assert_eq!(saved_adb.mid_drag_duration_ms, 720);
        assert!(saved_adb.enable_y_autosnap);

        let inserted = db2
            .insert_training_samples(&[
                NewTrainingSample {
                    region_type: "SLOT".to_string(),
                    true_label: "4".to_string(),
                    is_dimmed_row: false,
                    raw_crop_png: vec![137, 80, 78, 71],
                    source: "MANUAL_TRAINER".to_string(),
                },
                NewTrainingSample {
                    region_type: "KILL_HEADER".to_string(),
                    true_label: "X".to_string(),
                    is_dimmed_row: true,
                    raw_crop_png: vec![137, 80, 78, 71],
                    source: "MANUAL_TRAINER".to_string(),
                },
            ])
            .expect("insert samples");
        assert_eq!(inserted, 2);
        let export_dir = tmp.join("raw_dataset");
        let summary = db2.export_dataset_to_dir(&export_dir).expect("export dataset");
        assert_eq!(summary.total_exported, 2);
        assert!(export_dir.join("metadata.json").is_file());
        assert!(export_dir.join("10_noise").join("crop_000002.png").is_file());

        // Phase 8: Anomaly resolution promotes with TABLET_CONFIRMED + model registry switching
        let anom_id = db2
            .enqueue_vision_anomaly(&NewVisionAnomaly {
                match_id: "m1".to_string(),
                slot_number: Some(3),
                row_index: Some(0),
                previous_value: Some(1),
                candidate_1_val: Some(5),
                candidate_1_score: Some(0.72),
                candidate_2_val: Some(6),
                candidate_2_score: Some(0.24),
                rejection_reason: "LOW_CONFIDENCE".to_string(),
                cropped_roi_png: vec![137, 80, 78, 71],
            })
            .expect("enqueue anomaly");
        db2.resolve_vision_anomaly_with_source(anom_id, 5, true, "TABLET_CONFIRMED")
            .expect("resolve tablet");
        let stats_after = db2.get_dataset_stats().unwrap();
        assert_eq!(stats_after.by_label.get("5").copied().unwrap_or(0), 1);

        db2.register_and_activate_model("v1", "v1.onnx", Some(98.2), Some(2000), true).unwrap();
        db2.register_and_activate_model("v2", "C:\\models\\v2.onnx", Some(99.4), Some(6000), false).unwrap();
        let activated = db2.set_active_model("v2").unwrap();
        assert!(activated.is_active && activated.version_tag == "v2");
        assert_eq!(db2.get_active_model().unwrap().unwrap().version_tag, "v2");

        // Verify re-running migrations preserves calibration, ADB, roster, and active model path
        db2.save_calibration_profile("KeepMe", r#"{"cardW":0.29}"#).unwrap();
        db2.upsert_lobby_roster(
            "keep-match",
            &[LobbyRosterEntry {
                match_id: "keep-match".to_string(),
                slot_number: 3,
                row_index: 0,
                team_tag: "RYK".to_string(),
                team_name: "RYKHOR".to_string(),
                team_logo_path: String::new(),
                player_ign: "Alpha".to_string(),
                prior_overall_points: 12,
            }],
        )
        .unwrap();
        drop(db2);
        drop(db1);

        let db3 = BroadcastDb::open_in_dir(&tmp).expect("third idempotent open preserves data");
        assert_eq!(db3.list_calibration_profiles().unwrap().len(), 1);
        assert_eq!(db3.list_calibration_profiles().unwrap()[0].profile_name, "KeepMe");
        assert_eq!(db3.load_adb_scroll_profile(None).unwrap().mid_drag_duration_ms, 720);
        assert_eq!(db3.list_lobby_roster("keep-match").unwrap().len(), 1);
        let active_after = db3.get_active_model().unwrap().unwrap();
        assert_eq!(active_after.version_tag, "v2");
        assert_eq!(active_after.onnx_file_path, "C:\\models\\v2.onnx");
        assert_eq!(active_after.domain, "SPECTATOR_3X3");

        // Verify dual-domain: activating RESULT_GOLD must NOT deactivate SPECTATOR_3X3
        let res_rec = db3
            .register_and_activate_model_for_domain(
                "result-v1",
                "C:\\models\\pubg_digits_result_v1.onnx",
                Some(99.1),
                Some(6600),
                "RESULT_GOLD",
                true,
            )
            .unwrap();
        assert_eq!(res_rec.domain, "RESULT_GOLD");
        assert!(res_rec.is_active);
        assert_eq!(
            db3.get_active_model_for_domain("SPECTATOR_3X3").unwrap().unwrap().version_tag,
            "v2"
        );
        assert_eq!(
            db3.get_active_model_for_domain("RESULT_GOLD").unwrap().unwrap().version_tag,
            "result-v1"
        );

        drop(db3);
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
