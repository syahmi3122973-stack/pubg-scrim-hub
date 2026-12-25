use std::collections::BTreeMap;
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Cursor, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

pub const FORENSIC_DIR_NAME: &str = "forensic-logs";
pub const MAX_RETAINED_SESSIONS: usize = 12;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForensicRecordRequest {
    pub match_id: String,
    pub event: Value,
    pub frame_file: Option<String>,
    pub frame_jpeg_base64: Option<String>,
    pub crop_file: Option<String>,
    pub crop_jpeg_base64: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForensicSessionSummary {
    pub match_id: String,
    pub folder_path: String,
    pub event_count: usize,
    pub rejected_count: usize,
    pub frame_count: usize,
    pub crop_count: usize,
    pub size_bytes: u64,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForensicClearRequest {
    pub match_id: Option<String>,
}

pub fn sanitize_id(raw: &str, fallback: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches(|c| c == '.' || c == '_');
    if trimmed.is_empty() || trimmed.contains("..") {
        fallback.to_string()
    } else {
        trimmed.chars().take(72).collect()
    }
}

pub fn sanitize_filename(raw: &str) -> Option<String> {
    let name = Path::new(raw.trim()).file_name()?.to_str()?;
    let cleaned = sanitize_id(name, "");
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

pub fn forensic_root(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(FORENSIC_DIR_NAME)
}

fn decode_base64_image(raw: &str) -> Result<Vec<u8>, String> {
    let trimmed = raw.trim();
    let b64 = match trimmed.find(",") {
        Some(idx) if trimmed[..idx].contains("base64") => &trimmed[idx + 1..],
        _ => trimmed,
    };
    base64::engine::general_purpose::STANDARD
        .decode(b64.trim())
        .map_err(|e| format!("Invalid base64 image: {e}"))
}

fn dir_size_bytes(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total = total.saturating_add(dir_size_bytes(&p));
            } else if let Ok(meta) = entry.metadata() {
                total = total.saturating_add(meta.len());
            }
        }
    }
    total
}

fn count_files(path: &Path) -> usize {
    fs::read_dir(path)
        .map(|rd| rd.flatten().filter(|e| e.path().is_file()).count())
        .unwrap_or(0)
}

fn modified_epoch_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0)
        })
}

pub fn prune_old_sessions(root: &Path, keep: usize) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    let mut dirs: Vec<(u64, PathBuf)> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .map(|p| (modified_epoch_ms(&p), p))
        .collect();
    if dirs.len() <= keep {
        return;
    }
    dirs.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, old_dir) in dirs.into_iter().skip(keep) {
        let _ = fs::remove_dir_all(old_dir);
    }
}

pub fn record_forensic_event(
    app_data_dir: &Path,
    req: &ForensicRecordRequest,
) -> Result<Value, String> {
    let root = forensic_root(app_data_dir);
    let safe_match = sanitize_id(&req.match_id, "match-session");
    let session_dir = root.join(&safe_match);
    let is_new_session = !session_dir.exists();
    fs::create_dir_all(&session_dir)
        .map_err(|e| format!("Failed creating forensic dir {}: {e}", session_dir.display()))?;

    let mut saved_frame = false;
    if let (Some(fname_raw), Some(b64)) = (&req.frame_file, &req.frame_jpeg_base64) {
        if let Some(fname) = sanitize_filename(fname_raw) {
            let frames_dir = session_dir.join("frames");
            fs::create_dir_all(&frames_dir)
                .map_err(|e| format!("Failed creating frames dir: {e}"))?;
            let target = frames_dir.join(&fname);
            if !target.exists() {
                let bytes = decode_base64_image(b64)?;
                fs::write(&target, bytes)
                    .map_err(|e| format!("Failed writing frame {}: {e}", target.display()))?;
                saved_frame = true;
            }
        }
    }

    let mut saved_crop = false;
    if let (Some(cname_raw), Some(b64)) = (&req.crop_file, &req.crop_jpeg_base64) {
        if let Some(cname) = sanitize_filename(cname_raw) {
            let crops_dir = session_dir.join("crops");
            fs::create_dir_all(&crops_dir)
                .map_err(|e| format!("Failed creating crops dir: {e}"))?;
            let target = crops_dir.join(&cname);
            if !target.exists() {
                let bytes = decode_base64_image(b64)?;
                fs::write(&target, bytes)
                    .map_err(|e| format!("Failed writing crop {}: {e}", target.display()))?;
                saved_crop = true;
            }
        }
    }

    let events_path = session_dir.join("events.jsonl");
    let line = serde_json::to_string(&req.event)
        .map_err(|e| format!("Failed serializing forensic event: {e}"))?;
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&events_path)
        .map_err(|e| format!("Failed opening {}: {e}", events_path.display()))?;
    writeln!(file, "{line}")
        .map_err(|e| format!("Failed appending forensic event: {e}"))?;

    if is_new_session {
        prune_old_sessions(&root, MAX_RETAINED_SESSIONS);
    }

    Ok(json!({
        "ok": true,
        "matchId": safe_match,
        "folderPath": session_dir.to_string_lossy(),
        "savedFrame": saved_frame,
        "savedCrop": saved_crop,
    }))
}

pub fn list_forensic_sessions(app_data_dir: &Path) -> Result<Vec<ForensicSessionSummary>, String> {
    let root = forensic_root(app_data_dir);
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    let entries = fs::read_dir(&root)
        .map_err(|e| format!("Failed reading forensic root {}: {e}", root.display()))?;
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let match_id = match dir.file_name().and_then(|n| n.to_str()) {
            Some(s) => s.to_string(),
            None => continue,
        };
        let events_path = dir.join("events.jsonl");
        let mut event_count = 0usize;
        let mut rejected_count = 0usize;
        if let Ok(f) = fs::File::open(&events_path) {
            for line in BufReader::new(f).lines().map_while(Result::ok) {
                if line.trim().is_empty() {
                    continue;
                }
                event_count += 1;
                if line.contains("\"KILL_REJECTED\"")
                    || line.contains("\"ANOMALY\"")
                    || line.contains("\"TESS_ONNX_DISAGREE\"")
                {
                    rejected_count += 1;
                }
            }
        }
        let updated_at_ms = if events_path.exists() {
            modified_epoch_ms(&events_path)
        } else {
            modified_epoch_ms(&dir)
        };
        out.push(ForensicSessionSummary {
            match_id,
            folder_path: dir.to_string_lossy().to_string(),
            event_count,
            rejected_count,
            frame_count: count_files(&dir.join("frames")),
            crop_count: count_files(&dir.join("crops")),
            size_bytes: dir_size_bytes(&dir),
            updated_at_ms,
        });
    }
    out.sort_by(|a, b| b.updated_at_ms.cmp(&a.updated_at_ms));
    Ok(out)
}

pub fn export_forensic_session_zip(
    app_data_dir: &Path,
    match_id_raw: &str,
) -> Result<(String, Vec<u8>), String> {
    let safe_match = sanitize_id(match_id_raw, "");
    if safe_match.is_empty() {
        return Err("Invalid match_id".to_string());
    }
    let session_dir = forensic_root(app_data_dir).join(&safe_match);
    if !session_dir.is_dir() {
        return Err(format!("Forensic session not found: {safe_match}"));
    }

    let mut events: Vec<Value> = Vec::new();
    let mut reason_counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut category_counts: BTreeMap<String, usize> = BTreeMap::new();
    let events_path = session_dir.join("events.jsonl");
    if let Ok(f) = fs::File::open(&events_path) {
        for line in BufReader::new(f).lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                if let Some(cat) = val.get("category").and_then(|v| v.as_str()) {
                    *category_counts.entry(cat.to_string()).or_insert(0) += 1;
                }
                if let Some(rc) = val.get("reasonCode").and_then(|v| v.as_str()) {
                    if !rc.is_empty() {
                        *reason_counts.entry(rc.to_string()).or_insert(0) += 1;
                    }
                }
                events.push(val);
            }
        }
    }

    let frame_count = count_files(&session_dir.join("frames"));
    let crop_count = count_files(&session_dir.join("crops"));

    let mut summary_txt = String::new();
    summary_txt.push_str(&format!(
        "SCRIMHUB LIVE CAPTURE FORENSIC ARCHIVE (DISK)\nMatch ID: {safe_match}\nFolder: {}\nTotal Events: {}\nFull Frames: {frame_count}\nCard Crops: {crop_count}\n\n",
        session_dir.display(),
        events.len()
    ));
    summary_txt.push_str("=== COUNTS BY CATEGORY ===\n");
    for (k, v) in &category_counts {
        summary_txt.push_str(&format!("  {k}: {v}\n"));
    }
    summary_txt.push_str("\n=== COUNTS BY REASON CODE ===\n");
    for (k, v) in &reason_counts {
        summary_txt.push_str(&format!("  {k}: {v}\n"));
    }

    let report_json = serde_json::to_vec_pretty(&json!({
        "matchId": safe_match,
        "folderPath": session_dir.to_string_lossy(),
        "totalEvents": events.len(),
        "frameCount": frame_count,
        "cropCount": crop_count,
        "categoryCounts": category_counts,
        "reasonCounts": reason_counts,
        "events": events,
    }))
    .map_err(|e| format!("Failed serializing report JSON: {e}"))?;

    let mut buf = Cursor::new(Vec::<u8>::new());
    {
        let mut zip = ZipWriter::new(&mut buf);
        let opts_deflate = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let opts_stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

        zip.start_file("summary.txt", opts_deflate)
            .map_err(|e| format!("Zip write summary failed: {e}"))?;
        zip.write_all(summary_txt.as_bytes())
            .map_err(|e| format!("Zip write summary bytes failed: {e}"))?;

        zip.start_file("forensic-report.json", opts_deflate)
            .map_err(|e| format!("Zip write report failed: {e}"))?;
        zip.write_all(&report_json)
            .map_err(|e| format!("Zip write report bytes failed: {e}"))?;

        if events_path.exists() {
            if let Ok(raw_jsonl) = fs::read(&events_path) {
                zip.start_file("events.jsonl", opts_deflate)
                    .map_err(|e| format!("Zip write jsonl failed: {e}"))?;
                zip.write_all(&raw_jsonl)
                    .map_err(|e| format!("Zip write jsonl bytes failed: {e}"))?;
            }
        }

        for sub in ["frames", "crops"] {
            let sub_dir = session_dir.join(sub);
            if !sub_dir.is_dir() {
                continue;
            }
            let mut files: Vec<PathBuf> = fs::read_dir(&sub_dir)
                .map(|rd| rd.flatten().map(|e| e.path()).filter(|p| p.is_file()).collect())
                .unwrap_or_default();
            files.sort();
            for fpath in files {
                let Some(fname) = fpath.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                if let Ok(bytes) = fs::read(&fpath) {
                    zip.start_file(format!("{sub}/{fname}"), opts_stored)
                        .map_err(|e| format!("Zip write {sub}/{fname} failed: {e}"))?;
                    zip.write_all(&bytes)
                        .map_err(|e| format!("Zip write {sub}/{fname} bytes failed: {e}"))?;
                }
            }
        }
        zip.finish().map_err(|e| format!("Zip finish failed: {e}"))?;
    }

    Ok((format!("scrimhub-forensic-{safe_match}.zip"), buf.into_inner()))
}

pub fn clear_forensic_sessions(
    app_data_dir: &Path,
    match_id: Option<&str>,
) -> Result<usize, String> {
    let root = forensic_root(app_data_dir);
    if !root.exists() {
        return Ok(0);
    }
    if let Some(raw) = match_id {
        let safe = sanitize_id(raw, "");
        if safe.is_empty() {
            return Err("Invalid match_id".to_string());
        }
        let target = root.join(safe);
        if target.is_dir() {
            fs::remove_dir_all(&target)
                .map_err(|e| format!("Failed removing {}: {e}", target.display()))?;
            return Ok(1);
        }
        return Ok(0);
    }
    let mut removed = 0usize;
    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() && fs::remove_dir_all(&p).is_ok() {
                removed += 1;
            }
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "scrimhub_forensic_{tag}_{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sanitize_blocks_path_traversal() {
        assert_eq!(sanitize_id("../etc/passwd", "fallback"), "etc_passwd");
        assert_eq!(sanitize_id("....", "fallback"), "fallback");
        assert_eq!(sanitize_filename("../../evil.jpg"), Some("evil.jpg".to_string()));
    }

    #[test]
    fn record_list_export_zip_and_clear_roundtrip() {
        let tmp = temp_dir("roundtrip");
        let fake_jpg = base64::engine::general_purpose::STANDARD.encode(b"\xff\xd8\xff\xe0TESTJPG");
        let req = ForensicRecordRequest {
            match_id: "match_5_test".to_string(),
            event: json!({
                "seq": 1,
                "category": "KILL_REJECTED",
                "action": "REJECTED",
                "reasonCode": "GLOBAL_CEILING_BLOCK",
                "slot": 14,
                "before": 3,
                "after": 4,
            }),
            frame_file: Some("0001_s14_GLOBAL_CEILING_BLOCK.jpg".to_string()),
            frame_jpeg_base64: Some(format!("data:image/jpeg;base64,{fake_jpg}")),
            crop_file: Some("0001_s14_crop.jpg".to_string()),
            crop_jpeg_base64: Some(fake_jpg),
        };
        let res = record_forensic_event(&tmp, &req).expect("record ok");
        assert_eq!(res.get("savedFrame").and_then(|v| v.as_bool()), Some(true));
        assert_eq!(res.get("savedCrop").and_then(|v| v.as_bool()), Some(true));

        let sessions = list_forensic_sessions(&tmp).expect("list ok");
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].event_count, 1);
        assert_eq!(sessions[0].rejected_count, 1);
        assert_eq!(sessions[0].frame_count, 1);
        assert_eq!(sessions[0].crop_count, 1);

        let (zip_name, zip_bytes) =
            export_forensic_session_zip(&tmp, "match_5_test").expect("export ok");
        assert_eq!(zip_name, "scrimhub-forensic-match_5_test.zip");
        assert!(zip_bytes.len() > 100);

        let mut archive = zip::ZipArchive::new(Cursor::new(zip_bytes)).expect("valid zip");
        let names: Vec<String> = (0..archive.len())
            .map(|i| archive.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        assert!(names.contains(&"summary.txt".to_string()));
        assert!(names.contains(&"forensic-report.json".to_string()));
        assert!(names.contains(&"events.jsonl".to_string()));
        assert!(names.contains(&"frames/0001_s14_GLOBAL_CEILING_BLOCK.jpg".to_string()));
        assert!(names.contains(&"crops/0001_s14_crop.jpg".to_string()));

        let cleared = clear_forensic_sessions(&tmp, Some("match_5_test")).expect("clear ok");
        assert_eq!(cleared, 1);
        assert!(list_forensic_sessions(&tmp).unwrap().is_empty());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn prune_keeps_only_newest_sessions() {
        let tmp = temp_dir("prune");
        let root = forensic_root(&tmp);
        fs::create_dir_all(&root).unwrap();
        for i in 0..5 {
            let d = root.join(format!("session_{i}"));
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("events.jsonl"), "{}\n").unwrap();
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        prune_old_sessions(&root, 2);
        let remaining = fs::read_dir(&root).unwrap().count();
        assert_eq!(remaining, 2);
        let _ = fs::remove_dir_all(&tmp);
    }
}
