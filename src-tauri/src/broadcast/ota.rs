use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::{broadcast, RwLock};
use zip::ZipArchive;

use crate::broadcast::db::{AppOtaStateRow, BroadcastDb};

pub const WEB_OTA_MANIFEST_URL: &str =
    "https://github.com/syahmi3122973-stack/pubg-scrim-hub-releases/releases/download/web-ota-latest/web-manifest.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebOtaManifest {
    pub version: String,
    #[serde(default)]
    pub commit: String,
    pub sha256: String,
    pub zip_url: String,
    #[serde(default = "default_min_rust")]
    pub min_rust_version: String,
}

fn default_min_rust() -> String {
    "0.0.0".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OtaCheckResult {
    pub update_available: bool,
    pub current_exe_version: String,
    pub active_bundle_version: String,
    pub compatible: bool,
    pub manifest: Option<WebOtaManifest>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OtaApplyResult {
    pub ok: bool,
    pub active_bundle_version: String,
    pub active_bundle_path: String,
    pub watchdog_seconds: u64,
    pub message: String,
}

#[derive(Clone)]
pub struct OtaManager {
    db: BroadcastDb,
    bundles_root: PathBuf,
    tx: broadcast::Sender<String>,
    active_bundle_dir: Arc<RwLock<Option<PathBuf>>>,
    watchdog_gen: Arc<AtomicU64>,
    awaiting_confirm_gen: Arc<AtomicU64>,
    current_exe_version: String,
}

impl OtaManager {
    pub fn new(db: BroadcastDb, app_data_dir: &Path, tx: broadcast::Sender<String>) -> Self {
        let bundles_root = app_data_dir.join("web-bundles");
        let _ = fs::create_dir_all(&bundles_root);

        let initial_state = db.get_app_ota_state().ok();
        let initial_dir = initial_state
            .as_ref()
            .and_then(|st| st.active_bundle_path.clone())
            .map(PathBuf::from)
            .filter(|p| p.join("index.html").is_file());
        if let Some(st) = &initial_state {
            prune_old_bundles(
                &bundles_root,
                st.active_bundle_path.as_deref(),
                st.last_known_good_path.as_deref(),
            );
        }

        Self {
            db,
            bundles_root,
            tx,
            active_bundle_dir: Arc::new(RwLock::new(initial_dir)),
            watchdog_gen: Arc::new(AtomicU64::new(0)),
            awaiting_confirm_gen: Arc::new(AtomicU64::new(0)),
            current_exe_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }

    pub async fn active_bundle_dir(&self) -> Option<PathBuf> {
        let guard = self.active_bundle_dir.read().await;
        guard.clone().filter(|p| p.join("index.html").is_file())
    }

    pub fn current_state(&self) -> Result<AppOtaStateRow, String> {
        self.db.get_app_ota_state()
    }

    fn build_http_client() -> Result<reqwest::Client, String> {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent(format!("ScrimHub-Overlay-Station/{}", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| format!("Gagal bina HTTP client OTA: {e}"))
    }

    pub async fn check_update(&self) -> Result<OtaCheckResult, String> {
        let state = self.db.get_app_ota_state()?;
        let _ = self.db.touch_app_ota_checked();
        let client = Self::build_http_client()?;
        let resp = client
            .get(WEB_OTA_MANIFEST_URL)
            .header("Cache-Control", "no-cache")
            .send()
            .await
            .map_err(|e| format!("Gagal hubungi manifest Web OTA: {e}"))?;

        if !resp.status().is_success() {
            return Ok(OtaCheckResult {
                update_available: false,
                current_exe_version: self.current_exe_version.clone(),
                active_bundle_version: state.active_bundle_version,
                compatible: true,
                manifest: None,
                message: format!("Tiada release web-ota-latest lagi (HTTP {})", resp.status().as_u16()),
            });
        }

        let manifest: WebOtaManifest = resp
            .json()
            .await
            .map_err(|e| format!("Manifest web-manifest.json tidak sah: {e}"))?;

        let compatible = semver_gte(&self.current_exe_version, &manifest.min_rust_version);
        let differs = manifest.version.trim() != state.active_bundle_version.trim();
        let update_available = compatible && differs && !manifest.version.trim().is_empty();

        let message = if !compatible {
            format!(
                "Web OTA {} perlukan app desktop v{} (semasa v{})",
                manifest.version, manifest.min_rust_version, self.current_exe_version
            )
        } else if update_available {
            format!("Kemaskini Web OTA {} tersedia!", manifest.version)
        } else {
            format!("Web UI sudah terkini ({})", state.active_bundle_version)
        };

        Ok(OtaCheckResult {
            update_available,
            current_exe_version: self.current_exe_version.clone(),
            active_bundle_version: state.active_bundle_version,
            compatible,
            manifest: Some(manifest),
            message,
        })
    }

    pub async fn apply_update(&self) -> Result<OtaApplyResult, String> {
        let check = self.check_update().await?;
        let Some(manifest) = check.manifest else {
            return Err(check.message);
        };
        if !check.compatible {
            return Err(check.message);
        }
        if !is_allowed_download_url(&manifest.zip_url) {
            return Err("URL web-dist.zip bukan domain GitHub Releases yang dibenarkan.".to_string());
        }

        let safe_ver = sanitize_version_segment(&manifest.version)?;
        let client = Self::build_http_client()?;
        let resp = client
            .get(&manifest.zip_url)
            .send()
            .await
            .map_err(|e| format!("Gagal muat turun web-dist.zip: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Muat turun web-dist.zip gagal (HTTP {})", resp.status().as_u16()));
        }
        let zip_bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Gagal baca kandungan web-dist.zip: {e}"))?;

        verify_sha256_hex(&zip_bytes, &manifest.sha256)?;

        let bundles_root = self.bundles_root.clone();
        let ver_clone = safe_ver.clone();
        let target_dir = tokio::task::spawn_blocking(move || {
            extract_bundle_atomic(&bundles_root, &ver_clone, &zip_bytes)
        })
        .await
        .map_err(|e| format!("Ralat task ekstrak OTA: {e}"))??;

        let path_str = target_dir.to_string_lossy().to_string();
        self.db.set_app_ota_active(&safe_ver, Some(&path_str))?;
        *self.active_bundle_dir.write().await = Some(target_dir);

        // Arm 10-second boot watchdog; frontend must call ota_confirm_healthy() on clean mount
        let gen = self.watchdog_gen.fetch_add(1, Ordering::SeqCst) + 1;
        self.awaiting_confirm_gen.store(gen, Ordering::SeqCst);
        let mgr = self.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(10)).await;
            if mgr.awaiting_confirm_gen.load(Ordering::SeqCst) == gen {
                eprintln!("[Web-OTA] Boot watchdog expired after 10s — rolling back bundle!");
                let _ = mgr.rollback("BOOT_WATCHDOG_TIMEOUT").await;
            }
        });

        let _ = self.tx.send(
            serde_json::json!({
                "type": "FORCE_RELOAD",
                "version": safe_ver,
                "reason": "WEB_OTA_APPLIED",
            })
            .to_string(),
        );

        Ok(OtaApplyResult {
            ok: true,
            active_bundle_version: safe_ver,
            active_bundle_path: path_str,
            watchdog_seconds: 10,
            message: "Web OTA dipasang — memuat semula Studio, OBS & Tablet.".to_string(),
        })
    }

    pub async fn confirm_healthy(&self) -> Result<AppOtaStateRow, String> {
        self.awaiting_confirm_gen.store(0, Ordering::SeqCst);
        self.db.confirm_app_ota_healthy()
    }

    pub async fn rollback(&self, reason: &str) -> Result<AppOtaStateRow, String> {
        self.awaiting_confirm_gen.store(0, Ordering::SeqCst);
        let rolled = self.db.rollback_app_ota_state()?;
        let new_dir = rolled
            .active_bundle_path
            .as_deref()
            .map(PathBuf::from)
            .filter(|p| p.join("index.html").is_file());
        *self.active_bundle_dir.write().await = new_dir;

        let _ = self.tx.send(
            serde_json::json!({
                "type": "FORCE_RELOAD",
                "version": rolled.active_bundle_version,
                "reason": reason,
            })
            .to_string(),
        );
        Ok(rolled)
    }
}

pub fn sanitize_version_segment(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return Err("Versi OTA tidak sah.".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return Err("Versi OTA mengandungi aksara tidak dibenarkan.".to_string());
    }
    if trimmed.contains("..") {
        return Err("Versi OTA tidak boleh mengandungi '..'.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn is_allowed_download_url(url: &str) -> bool {
    let u = url.trim().to_ascii_lowercase();
    u.starts_with("https://github.com/")
        || u.starts_with("https://objects.githubusercontent.com/")
        || u.starts_with("https://release-assets.githubusercontent.com/")
}

pub fn parse_semver(raw: &str) -> (u64, u64, u64) {
    let clean = raw
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("0.0.0");
    let mut parts = clean.split('.').map(|s| s.parse::<u64>().unwrap_or(0));
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

pub fn semver_gte(current: &str, min_required: &str) -> bool {
    parse_semver(current) >= parse_semver(min_required)
}

pub fn compute_sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for b in digest {
        hex.push_str(&format!("{b:02x}"));
    }
    hex
}

pub fn verify_sha256_hex(bytes: &[u8], expected_hex: &str) -> Result<(), String> {
    let expected = expected_hex.trim().to_ascii_lowercase();
    if expected.len() != 64 {
        return Err("SHA-256 manifest tidak sah (mesti 64 aksara hex).".to_string());
    }
    let actual = compute_sha256_hex(bytes);
    if actual != expected {
        return Err(format!("SHA-256 mismatch! jangkaan={expected}, sebenar={actual}"));
    }
    Ok(())
}

pub fn extract_bundle_atomic(
    bundles_root: &Path,
    safe_version: &str,
    zip_bytes: &[u8],
) -> Result<PathBuf, String> {
    fs::create_dir_all(bundles_root)
        .map_err(|e| format!("Gagal cipta folder web-bundles: {e}"))?;

    let tmp_dir = bundles_root.join(format!(".tmp-{safe_version}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp_dir);
    fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("Gagal cipta folder tmp OTA: {e}"))?;

    let cursor = io::Cursor::new(zip_bytes);
    let mut archive = ZipArchive::new(cursor).map_err(|e| format!("Fail zip OTA rosak: {e}"))?;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Gagal baca entri zip #{i}: {e}"))?;
        let name = entry
            .name()
            .map_err(|e| format!("Nama entri zip #{i} tidak sah: {e}"))?
            .replace('\\', "/");
        let rel = Path::new(&name);
        if rel.is_absolute()
            || rel
                .components()
                .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
        {
            let _ = fs::remove_dir_all(&tmp_dir);
            return Err(format!("Entri zip tidak selamat disekat: {name}"));
        }
        let out_path = tmp_dir.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out_path)
                .map_err(|e| format!("Gagal cipta direktori {name}: {e}"))?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Gagal cipta folder induk {name}: {e}"))?;
        }
        let mut out_file =
            File::create(&out_path).map_err(|e| format!("Gagal tulis fail {name}: {e}"))?;
        let mut buf = Vec::new();
        entry
            .read_to_end(&mut buf)
            .map_err(|e| format!("Gagal ekstrak {name}: {e}"))?;
        io::Write::write_all(&mut out_file, &buf)
            .map_err(|e| format!("Gagal simpan {name}: {e}"))?;
    }

    // Handle optional top-level "dist/" wrapper inside zip
    let extract_root = if tmp_dir.join("index.html").is_file() {
        tmp_dir.clone()
    } else if tmp_dir.join("dist").join("index.html").is_file() {
        tmp_dir.join("dist")
    } else {
        let _ = fs::remove_dir_all(&tmp_dir);
        return Err("web-dist.zip tidak mengandungi index.html.".to_string());
    };

    // Zero-lock immutable folder: never delete or overwrite an already-served bundle folder on Windows
    let mut final_dir = bundles_root.join(safe_version);
    if final_dir.exists() {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        final_dir = bundles_root.join(format!("{safe_version}-{ts}"));
    }
    fs::rename(&extract_root, &final_dir)
        .map_err(|e| format!("Gagal aktifkan bundle OTA secara atomik: {e}"))?;
    if tmp_dir.exists() {
        let _ = fs::remove_dir_all(&tmp_dir);
    }

    if !final_dir.join("index.html").is_file() {
        return Err("Pengesahan index.html selepas ekstrak gagal.".to_string());
    }
    Ok(final_dir)
}

/// Lazily removes stale bundle folders on startup while keeping active and last_known_good intact.
pub fn prune_old_bundles(
    bundles_root: &Path,
    active_path: Option<&str>,
    last_good_path: Option<&str>,
) {
    let Ok(entries) = fs::read_dir(bundles_root) else {
        return;
    };
    let active_norm = active_path.map(|p| fs::canonicalize(p).unwrap_or_else(|_| PathBuf::from(p)));
    let good_norm = last_good_path.map(|p| fs::canonicalize(p).unwrap_or_else(|_| PathBuf::from(p)));
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let canon = fs::canonicalize(&path).unwrap_or_else(|_| path.clone());
        let keep = active_norm.as_ref() == Some(&canon) || good_norm.as_ref() == Some(&canon);
        if !keep {
            let _ = fs::remove_dir_all(&path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn make_test_zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buf = Vec::new();
        {
            let mut zw = ZipWriter::new(io::Cursor::new(&mut buf));
            for (name, data) in files {
                zw.start_file(*name, SimpleFileOptions::default()).unwrap();
                zw.write_all(data).unwrap();
            }
            zw.finish().unwrap();
        }
        buf
    }

    #[test]
    fn test_semver_and_sha256_and_url_guard() {
        assert!(semver_gte("1.1.17", "1.1.17"));
        assert!(semver_gte("1.2.0", "1.1.17"));
        assert!(!semver_gte("1.1.16", "1.1.17"));
        assert!(is_allowed_download_url(
            "https://github.com/syahmi3122973-stack/pubg-scrim-hub-releases/releases/download/web-ota-latest/web-dist.zip"
        ));
        assert!(!is_allowed_download_url("http://evil.example/web-dist.zip"));

        let data = b"scrimhub-ota-test";
        let digest = compute_sha256_hex(data);
        assert!(verify_sha256_hex(data, &digest).is_ok());
        assert!(verify_sha256_hex(b"tampered", &digest).is_err());
    }

    #[test]
    fn test_atomic_extract_and_zip_slip_block() {
        let tmp = std::env::temp_dir().join(format!("scrimhub_ota_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);

        let good_zip = make_test_zip(&[
            ("dist/index.html", b"<html>ok</html>"),
            ("dist/assets/app.js", b"console.log('ok')"),
        ]);
        let extracted = extract_bundle_atomic(&tmp, "commit-abc123", &good_zip).unwrap();
        assert!(extracted.join("index.html").is_file());
        assert!(extracted.join("assets").join("app.js").is_file());

        let evil_zip = make_test_zip(&[("../escape.txt", b"boom")]);
        assert!(extract_bundle_atomic(&tmp, "evil-1", &evil_zip).is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_db_ota_confirm_and_rollback() {
        let tmp = std::env::temp_dir().join(format!("scrimhub_ota_db_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let good_dir = tmp.join("web-bundles").join("v-good");
        fs::create_dir_all(&good_dir).unwrap();
        fs::write(good_dir.join("index.html"), "<html>good</html>").unwrap();

        let db = BroadcastDb::open_in_dir(&tmp).unwrap();
        db.set_app_ota_active("v-good", Some(good_dir.to_str().unwrap()))
            .unwrap();
        let confirmed = db.confirm_app_ota_healthy().unwrap();
        assert_eq!(confirmed.last_known_good_path.as_deref(), good_dir.to_str());

        let bad_dir = tmp.join("web-bundles").join("v-bad");
        db.set_app_ota_active("v-bad", Some(bad_dir.to_str().unwrap()))
            .unwrap();
        let rolled = db.rollback_app_ota_state().unwrap();
        assert_eq!(rolled.active_bundle_version, "v-good");
        assert_eq!(rolled.active_bundle_path.as_deref(), good_dir.to_str());

        // Verify immutable pruning keeps active & last_known_good while removing stale folders
        let stale_dir = tmp.join("web-bundles").join("v-stale");
        fs::create_dir_all(&stale_dir).unwrap();
        prune_old_bundles(
            &tmp.join("web-bundles"),
            Some(good_dir.to_str().unwrap()),
            Some(good_dir.to_str().unwrap()),
        );
        assert!(good_dir.is_dir());
        assert!(!stale_dir.exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
