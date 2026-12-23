use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, RgbaImage};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureWindowInfo {
    pub id: u32,
    pub title: String,
    pub app_name: String,
    pub width: u32,
    pub height: u32,
    pub is_minimized: bool,
    pub is_gameloop_hint: bool,
}

fn is_emulator_hint(title: &str, app_name: &str) -> bool {
    let hay = format!("{} {}", title.to_ascii_lowercase(), app_name.to_ascii_lowercase());
    hay.contains("gameloop")
        || hay.contains("txgameassistant")
        || hay.contains("androidemulator")
        || hay.contains("pubg")
        || hay.contains("bluestacks")
}

pub fn list_windows() -> Result<Vec<CaptureWindowInfo>, String> {
    let windows = xcap::Window::all().map_err(|e| format!("xcap::Window::all failed: {e}"))?;
    let mut items = Vec::with_capacity(windows.len());
    for w in windows {
        let id = w.id().unwrap_or(0);
        let title = w.title().unwrap_or_default();
        let app_name = w.app_name().unwrap_or_default();
        if title.trim().is_empty() && app_name.trim().is_empty() {
            continue;
        }
        let width = w.width().unwrap_or(0);
        let height = w.height().unwrap_or(0);
        let is_minimized = w.is_minimized().unwrap_or(false);
        if width < 120 || height < 120 {
            continue;
        }
        let is_gameloop_hint = is_emulator_hint(&title, &app_name);
        items.push(CaptureWindowInfo {
            id,
            title,
            app_name,
            width,
            height,
            is_minimized,
            is_gameloop_hint,
        });
    }

    items.sort_by(|a, b| {
        b.is_gameloop_hint
            .cmp(&a.is_gameloop_hint)
            .then_with(|| a.is_minimized.cmp(&b.is_minimized))
            .then_with(|| (b.width * b.height).cmp(&(a.width * a.height)))
    });
    Ok(items)
}

pub fn capture_window_rgba(window_id: u32) -> Result<RgbaImage, String> {
    let windows = xcap::Window::all().map_err(|e| format!("xcap::Window::all failed: {e}"))?;
    let target = windows
        .into_iter()
        .find(|w| w.id().ok() == Some(window_id))
        .ok_or_else(|| format!("Window ID {window_id} tidak ditemui (mungkin sudah ditutup)"))?;

    if target.is_minimized().unwrap_or(false) {
        return Err("Tetingkap sasaran sedang diminimize — sila buka semula GameLoop.".to_string());
    }

    let xcap_img = target
        .capture_image()
        .map_err(|e| format!("Gagal tangkap skrin tetingkap {window_id}: {e}"))?;
    let (w, h) = (xcap_img.width(), xcap_img.height());
    RgbaImage::from_raw(w, h, xcap_img.into_raw())
        .ok_or_else(|| "Gagal tukar penimbal xcap ke RgbaImage".to_string())
}

pub fn load_file_rgba(file_path: &str) -> Result<RgbaImage, String> {
    let path = Path::new(file_path.trim());
    if !path.is_file() {
        return Err(format!("Fail imej tidak ditemui: {}", path.display()));
    }
    let dyn_img =
        image::open(path).map_err(|e| format!("Gagal buka imej {}: {e}", path.display()))?;
    Ok(dyn_img.to_rgba8())
}

pub fn load_bytes_rgba(bytes: &[u8]) -> Result<RgbaImage, String> {
    let dyn_img = image::load_from_memory(bytes)
        .map_err(|e| format!("Gagal baca bait imej dari memori: {e}"))?;
    Ok(dyn_img.to_rgba8())
}

pub fn encode_rgba_to_jpeg(img: &RgbaImage, quality: u8) -> Result<Vec<u8>, String> {
    let rgb = DynamicImage::ImageRgba8(img.clone()).to_rgb8();
    let mut out = Vec::with_capacity((rgb.width() * rgb.height() / 4) as usize);
    let mut encoder = JpegEncoder::new_with_quality(&mut out, quality.clamp(50, 98));
    encoder
        .encode_image(&rgb)
        .map_err(|e| format!("Gagal enkod JPEG pratinjau: {e}"))?;
    Ok(out)
}
