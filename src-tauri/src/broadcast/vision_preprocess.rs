use std::io::Cursor;

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use image::{GrayImage, ImageFormat, Luma, RgbaImage};
use serde::Serialize;

use crate::broadcast::vision::{sample_36_row_luminance, NormRect, ScoreboardRoiConfig};

pub const TENSOR_W: usize = 16;
pub const TENSOR_H: usize = 24;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedDigitCrop {
    pub temp_id: String,
    pub region_type: String, // "SLOT" | "KILL_HEADER"
    pub card_index: usize,
    pub row_index: Option<usize>,
    pub digit_index: usize,
    pub is_dimmed_row: bool,
    pub src_x: u32,
    pub src_y: u32,
    pub src_w: u32,
    pub src_h: u32,
    pub bg_luma: f32,
    pub max_luma: f32,
    pub slash_x: Option<u32>,
    pub e_anchor_x: Option<u32>,
    pub raw_crop_base64: String,
    pub norm_16x24_base64: String,
    pub tensor_f32: Vec<f32>, // NCHW [1, 1, 24, 16] row-major length 384, range 0.0..=1.0
    #[serde(skip_serializing_if = "Option::is_none")]
    pub split_alt_tensors: Option<[Vec<f32>; 2]>, // Midpoint 2-digit fallback when single blob w/h > 0.85
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetExtractionResult {
    pub frame_width: u32,
    pub frame_height: u32,
    pub row_max_luma: Vec<f32>, // 36 entries: card_idx * 4 + row_idx
    pub slot_crops: Vec<ExtractedDigitCrop>,
    pub kill_crops: Vec<ExtractedDigitCrop>,
}

#[derive(Debug, Clone, Copy)]
pub struct BoxBounds {
    pub x0: u32,
    pub y0: u32,
    pub x1: u32,
    pub y1: u32,
}

fn encode_png_rgba(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    let mut cursor = Cursor::new(&mut buf);
    img.write_to(&mut cursor, ImageFormat::Png)
        .map_err(|e| format!("Gagal enkod PNG RGB crop: {e}"))?;
    Ok(buf)
}

fn encode_tensor_preview_png(tensor: &[f32]) -> Result<Vec<u8>, String> {
    let mut gray = GrayImage::new(TENSOR_W as u32, TENSOR_H as u32);
    for y in 0..TENSOR_H {
        for x in 0..TENSOR_W {
            let v = (tensor[y * TENSOR_W + x].clamp(0.0, 1.0) * 255.0).round() as u8;
            gray.put_pixel(x as u32, y as u32, Luma([v]));
        }
    }
    let mut buf = Vec::new();
    let mut cursor = Cursor::new(&mut buf);
    gray.write_to(&mut cursor, ImageFormat::Png)
        .map_err(|e| format!("Gagal enkod PNG 16x24 preview: {e}"))?;
    Ok(buf)
}

fn percentile_sorted(sorted: &[f32], q: f32) -> f32 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len().saturating_sub(1) as f32) * q.clamp(0.0, 1.0)).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

#[inline]
fn max_channel_val(r: u8, g: u8, b: u8) -> f32 {
    r.max(g).max(b) as f32
}

#[inline]
fn luma_val(r: u8, g: u8, b: u8) -> f32 {
    0.299 * (r as f32) + 0.587 * (g as f32) + 0.114 * (b as f32)
}

/// Computes continuous 0.0..1.0 intensity normalized into exact NCHW [1, 1, 24, 16] (H=24, W=16)
/// using aspect-preserving bilinear resize into padded 16x24 canvas. Zero binary thresholding!
pub fn build_continuous_tensor_16x24(
    frame: &RgbaImage,
    bounds: BoxBounds,
    use_max_channel: bool,
    bg_ref: f32,
    max_ref: f32,
) -> Vec<f32> {
    let cw = bounds.x1.saturating_sub(bounds.x0);
    let ch = bounds.y1.saturating_sub(bounds.y0);
    let mut out = vec![0.0f32; TENSOR_W * TENSOR_H];
    if cw == 0 || ch == 0 {
        return out;
    }

    // Read continuous crop intensities
    let denom = (max_ref - bg_ref).max(20.0);
    let mut src = vec![0.0f32; (cw * ch) as usize];
    for sy in 0..ch {
        for sx in 0..cw {
            let p = frame.get_pixel(bounds.x0 + sx, bounds.y0 + sy);
            let raw_v = if use_max_channel {
                max_channel_val(p[0], p[1], p[2])
            } else {
                luma_val(p[0], p[1], p[2])
            };
            src[(sy * cw + sx) as usize] = ((raw_v - bg_ref) / denom).clamp(0.0, 1.0);
        }
    }

    // Aspect-preserving fit inside 14x22 centered in 16x24 so edges preserve 1px stroke padding
    let inner_w = 14.0f32;
    let inner_h = 22.0f32;
    let scale = (inner_w / (cw as f32)).min(inner_h / (ch as f32));
    let dst_w = ((cw as f32) * scale).round().clamp(1.0, TENSOR_W as f32) as usize;
    let dst_h = ((ch as f32) * scale).round().clamp(1.0, TENSOR_H as f32) as usize;
    let pad_x = (TENSOR_W - dst_w) / 2;
    let pad_y = (TENSOR_H - dst_h) / 2;

    for dy in 0..dst_h {
        let fy = if dst_h <= 1 {
            0.0
        } else {
            (dy as f32) * ((ch.saturating_sub(1)) as f32) / ((dst_h - 1) as f32)
        };
        let y0 = (fy.floor() as u32).min(ch - 1);
        let y1 = (y0 + 1).min(ch - 1);
        let wy = fy - (y0 as f32);

        for dx in 0..dst_w {
            let fx = if dst_w <= 1 {
                0.0
            } else {
                (dx as f32) * ((cw.saturating_sub(1)) as f32) / ((dst_w - 1) as f32)
            };
            let x0 = (fx.floor() as u32).min(cw - 1);
            let x1 = (x0 + 1).min(cw - 1);
            let wx = fx - (x0 as f32);

            let v00 = src[(y0 * cw + x0) as usize];
            let v10 = src[(y0 * cw + x1) as usize];
            let v01 = src[(y1 * cw + x0) as usize];
            let v11 = src[(y1 * cw + x1) as usize];
            let interp = (v00 * (1.0 - wx) + v10 * wx) * (1.0 - wy)
                + (v01 * (1.0 - wx) + v11 * wx) * wy;

            out[(pad_y + dy) * TENSOR_W + (pad_x + dx)] = interp.clamp(0.0, 1.0);
        }
    }

    out
}

/// Finds horizontal blobs inside `x_range` using an adaptive temporary mask (`threshold`).
fn find_horizontal_blobs(
    intensity_map: &[f32],
    w: usize,
    _h: usize,
    x_start: usize,
    x_end: usize,
    y_start: usize,
    y_end: usize,
    threshold: f32,
) -> Vec<(usize, usize)> {
    if x_end <= x_start || y_end <= y_start {
        return Vec::new();
    }
    let mut active_cols = vec![false; w];
    for x in x_start..x_end {
        let mut fg = 0usize;
        for y in y_start..y_end {
            if intensity_map[y * w + x] >= threshold {
                fg += 1;
            }
        }
        if fg >= 2 || (y_end - y_start <= 6 && fg >= 1) {
            active_cols[x] = true;
        }
    }

    let mut blobs = Vec::new();
    let mut in_blob = false;
    let mut bs = 0usize;
    for x in x_start..x_end {
        if active_cols[x] && !in_blob {
            in_blob = true;
            bs = x;
        } else if !active_cols[x] && in_blob {
            in_blob = false;
            if x - bs >= 1 {
                blobs.push((bs, x));
            }
        }
    }
    if in_blob && x_end - bs >= 1 {
        blobs.push((bs, x_end));
    }
    blobs
}

/// Vertical Projection Digit Isolation: splits wide merged blobs (`19`, `12`, `04`) at deepest projection valley,
/// trims top/bottom tightly per digit using `threshold`, and returns pixel bounding boxes inside `frame`.
fn isolate_digits_by_projection(
    intensity_map: &[f32],
    strip_w: usize,
    strip_h: usize,
    offset_x: u32,
    offset_y: u32,
    slice_x0: usize,
    slice_x1: usize,
    threshold: f32,
    bg_ref: f32,
) -> Vec<BoxBounds> {
    let raw_blobs = find_horizontal_blobs(
        intensity_map,
        strip_w,
        strip_h,
        slice_x0,
        slice_x1,
        0,
        strip_h,
        threshold,
    );

    // Column projection energies and foreground counts for splitting touching digits
    let mut col_energy = vec![0.0f32; strip_w];
    let mut col_fg = vec![0usize; strip_w];
    for x in slice_x0..slice_x1 {
        let mut sum = 0.0f32;
        let mut fg = 0usize;
        for y in 0..strip_h {
            let val = intensity_map[y * strip_w + x];
            let ex = val - bg_ref;
            if ex > 0.0 {
                sum += ex;
            }
            if val >= threshold {
                fg += 1;
            }
        }
        col_energy[x] = sum;
        col_fg[x] = fg;
    }

    // Refine vertical bounds and split wide blobs or near-zero-gap tight pairs (`11`, `21`, `12`, `13`, `10`)
    let mut boxes = Vec::new();
    for (bx0, bx1) in raw_blobs {
        let (ty0, ty1) = tight_y_bounds(intensity_map, strip_w, strip_h, bx0, bx1, threshold);
        if ty1 <= ty0 {
            continue;
        }
        let bh = (ty1 - ty0).max(6);
        let bw = bx1 - bx0;
        // Single narrow noise speck guard
        if bw <= 1 && bh <= 3 {
            continue;
        }
        let wide_blob = (bw as f32) > (bh as f32) * 0.72 && bw >= 8;
        let tight_pair_candidate = (bw as f32) > (bh as f32) * 0.48 && bw >= 7;
        if wide_blob || tight_pair_candidate {
            let mid_lo = bx0 + ((bw as f32) * 0.30) as usize;
            let mid_hi = (bx0 + ((bw as f32) * 0.72) as usize).min(bx1.saturating_sub(1));
            if mid_hi > mid_lo {
                let mut best_x = (mid_lo + mid_hi) / 2;
                let mut best_e = f32::MAX;
                for x in mid_lo..=mid_hi {
                    if col_energy[x] < best_e {
                        best_e = col_energy[x];
                        best_x = x;
                    }
                }
                // Tight narrow blobs only split on a true near-zero ink valley (prevents splitting '0'/'8')
                if wide_blob || col_fg[best_x] <= 1 {
                    let mut pushed_any = false;
                    for (sub0, sub1) in [(bx0, best_x), (best_x, bx1)] {
                        let (sy0, sy1) =
                            tight_y_bounds(intensity_map, strip_w, strip_h, sub0, sub1, threshold);
                        if sub1 > sub0 + 1 && sy1 > sy0 + 2 {
                            boxes.push(BoxBounds {
                                x0: offset_x + (sub0.saturating_sub(1) as u32),
                                y0: offset_y + (sy0.saturating_sub(1) as u32),
                                x1: offset_x + ((sub1 + 1).min(strip_w) as u32),
                                y1: offset_y + ((sy1 + 1).min(strip_h) as u32),
                            });
                            pushed_any = true;
                        }
                    }
                    if pushed_any {
                        continue;
                    }
                }
            }
        }

        if ty1 > ty0 + 2 {
            boxes.push(BoxBounds {
                x0: offset_x + (bx0.saturating_sub(1) as u32),
                y0: offset_y + (ty0.saturating_sub(1) as u32),
                x1: offset_x + ((bx1 + 1).min(strip_w) as u32),
                y1: offset_y + ((ty1 + 1).min(strip_h) as u32),
            });
        }
    }
    boxes
}

fn tight_y_bounds(
    intensity_map: &[f32],
    w: usize,
    h: usize,
    x0: usize,
    x1: usize,
    threshold: f32,
) -> (usize, usize) {
    let mut min_y = h;
    let mut max_y = 0usize;
    for y in 0..h {
        let mut hit = false;
        for x in x0..x1 {
            if intensity_map[y * w + x] >= threshold {
                hit = true;
                break;
            }
        }
        if hit {
            min_y = min_y.min(y);
            max_y = max_y.max(y + 1);
        }
    }
    if min_y >= max_y {
        (0, 0)
    } else {
        (min_y, max_y)
    }
}

/// Detects `/` diagonal slash stroke vs regular digit in a narrow blob on the far left of kill strip.
fn looks_like_slash_blob(
    intensity_map: &[f32],
    w: usize,
    h: usize,
    bx0: usize,
    bx1: usize,
) -> bool {
    let (ty0, ty1) = {
        // Compute local mean to measure diagonal quadrant balance
        let mut sum = 0.0f32;
        let mut cnt = 0usize;
        for y in 0..h {
            for x in bx0..bx1 {
                sum += intensity_map[y * w + x];
                cnt += 1;
            }
        }
        let th = if cnt > 0 { sum / (cnt as f32) } else { 0.0 };
        tight_y_bounds(intensity_map, w, h, bx0, bx1, th)
    };
    let bw = bx1.saturating_sub(bx0);
    let bh = ty1.saturating_sub(ty0);
    if bw < 2 || bh < 6 || (bw as f32) > (bh as f32) * 0.85 {
        return false;
    }
    let mx = bx0 + bw / 2;
    let my = ty0 + bh / 2;
    let mut tr_bl = 0.0f32;
    let mut tl_br = 0.0f32;
    for y in ty0..ty1 {
        for x in bx0..bx1 {
            let v = intensity_map[y * w + x];
            let is_top = y < my;
            let is_left = x < mx;
            if (is_top && !is_left) || (!is_top && is_left) {
                tr_bl += v;
            } else {
                tl_br += v;
            }
        }
    }
    tr_bl > tl_br * 1.18
}

/// Runs full Phase 4 segmentation on an RGBA scoreboard frame:
/// - 9 `SLOT` boxes using Color-Safe Max-Channel (`max(R, G, B)`)
/// - 36 `KILL_HEADER` strips using Anchor-Based `/` .. `E` slicing (`bg_luma + (max_luma - bg_luma)*0.50`)
/// - Vertical projection isolation + standardized continuous-intensity `16x24` `NCHW [1,1,24,16]` tensors.
pub fn segment_scoreboard_digits(
    frame: &RgbaImage,
    roi: &ScoreboardRoiConfig,
) -> Result<DatasetExtractionResult, String> {
    let fw = frame.width();
    let fh = frame.height();
    if fw < 32 || fh < 32 {
        return Err("Bingkai terlalu kecil untuk segmentasi digit.".to_string());
    }

    let luma_sample = sample_36_row_luminance(frame, roi);
    let card_w = roi.card_w.clamp(0.02, 0.9);
    let card_h = roi.card_h.clamp(0.02, 0.9);

    let mut slot_crops = Vec::new();
    let mut kill_crops = Vec::new();

    for card_idx in 0..9usize {
        let gr = card_idx / 3;
        let gc = card_idx % 3;
        let card_x = roi.cols_x[gc].clamp(0.0, 1.0);
        let card_y = roi.rows_y[gr].clamp(0.0, 1.0);

        let card_dimmed = {
            let start = card_idx * 4;
            let slice = &luma_sample.rows[start..(start + 4).min(luma_sample.rows.len())];
            !slice.is_empty() && slice.iter().all(|r| !r.alive)
        };

        // 1. Color-Safe SLOT Digit Extraction (Max-Channel = max(R, G, B))
        let sx0 = ((card_x + card_w * roi.slot_number_box.x.clamp(0.0, 1.0)) * (fw as f32)).floor() as u32;
        let sy0 = ((card_y + card_h * roi.slot_number_box.y.clamp(0.0, 1.0)) * (fh as f32)).floor() as u32;
        let sx1 = ((card_x + card_w * (roi.slot_number_box.x + roi.slot_number_box.w).clamp(0.0, 1.0)) * (fw as f32)).ceil() as u32;
        let sy1 = ((card_y + card_h * (roi.slot_number_box.y + roi.slot_number_box.h).clamp(0.0, 1.0)) * (fh as f32)).ceil() as u32;
        let sx0 = sx0.min(fw.saturating_sub(1));
        let sy0 = sy0.min(fh.saturating_sub(1));
        let sx1 = sx1.clamp(sx0, fw);
        let sy1 = sy1.clamp(sy0, fh);
        let sw = (sx1 - sx0) as usize;
        let sh = (sy1 - sy0) as usize;

        if sw >= 6 && sh >= 8 {
            let mut max_ch = vec![0.0f32; sw * sh];
            let mut vals = Vec::with_capacity(sw * sh);
            for y in 0..sh {
                for x in 0..sw {
                    let p = frame.get_pixel(sx0 + (x as u32), sy0 + (y as u32));
                    let v = max_channel_val(p[0], p[1], p[2]);
                    max_ch[y * sw + x] = v;
                    vals.push(v);
                }
            }
            vals.sort_by(|a, b| a.total_cmp(b));
            let bg = percentile_sorted(&vals, 0.20);
            let mx = percentile_sorted(&vals, 0.98);
            if mx - bg >= 18.0 {
                let thresh = bg + (mx - bg) * 0.48;
                let boxes = isolate_digits_by_projection(
                    &max_ch, sw, sh, sx0, sy0, 0, sw, thresh, bg,
                );
                for (d_idx, b) in boxes.into_iter().enumerate() {
                    let bw = b.x1.saturating_sub(b.x0);
                    let bh = b.y1.saturating_sub(b.y0);
                    if bw < 2 || bh < 4 {
                        continue;
                    }
                    let rgb_crop = image::imageops::crop_imm(frame, b.x0, b.y0, bw, bh).to_image();
                    let raw_png = encode_png_rgba(&rgb_crop)?;
                    let tensor = build_continuous_tensor_16x24(frame, b, true, bg, mx);
                    let prev_png = encode_tensor_preview_png(&tensor)?;
                    slot_crops.push(ExtractedDigitCrop {
                        temp_id: format!("slot-{card_idx}-{d_idx}"),
                        region_type: "SLOT".to_string(),
                        card_index: card_idx,
                        row_index: None,
                        digit_index: d_idx,
                        is_dimmed_row: card_dimmed,
                        src_x: b.x0,
                        src_y: b.y0,
                        src_w: bw,
                        src_h: bh,
                        bg_luma: (bg * 10.0).round() / 10.0,
                        max_luma: (mx * 10.0).round() / 10.0,
                        slash_x: None,
                        e_anchor_x: None,
                        raw_crop_base64: BASE64_STD.encode(raw_png),
                        norm_16x24_base64: BASE64_STD.encode(prev_png),
                        tensor_f32: tensor,
                        split_alt_tensors: None,
                    });
                }
            }
        }

        // 2. Anchor-Based Kill Slicing (`KILL_HEADER`: /[digits] Eliminations)
        let kx0_norm = roi.kill_strip_x.start.min(roi.kill_strip_x.end).clamp(0.0, 1.0);
        let kx1_norm = roi.kill_strip_x.start.max(roi.kill_strip_x.end).clamp(0.0, 1.0);
        for row_idx in 0..4usize {
            let ry0_norm = roi.player_row_y[row_idx].start.min(roi.player_row_y[row_idx].end).clamp(0.0, 1.0);
            let ry1_norm = roi.player_row_y[row_idx].start.max(roi.player_row_y[row_idx].end).clamp(0.0, 1.0);

            let kx0 = ((card_x + card_w * kx0_norm) * (fw as f32)).floor() as u32;
            let kx1 = ((card_x + card_w * kx1_norm) * (fw as f32)).ceil() as u32;
            let ky0 = ((card_y + card_h * ry0_norm) * (fh as f32)).floor() as u32;
            let ky1 = ((card_y + card_h * ry1_norm) * (fh as f32)).ceil() as u32;
            let kx0 = kx0.min(fw.saturating_sub(1));
            let ky0 = ky0.min(fh.saturating_sub(1));
            let kx1 = kx1.clamp(kx0, fw);
            let ky1 = ky1.clamp(ky0, fh);
            let kw = (kx1 - kx0) as usize;
            let kh = (ky1 - ky0) as usize;
            if kw < 12 || kh < 6 {
                continue;
            }

            let mut lumas = vec![0.0f32; kw * kh];
            let mut margin_vals = Vec::with_capacity(kw * 4);
            let mut inner_vals = Vec::with_capacity(kw * kh);
            for y in 0..kh {
                let is_margin = y < 2 || y + 2 >= kh;
                for x in 0..kw {
                    let p = frame.get_pixel(kx0 + (x as u32), ky0 + (y as u32));
                    let lv = luma_val(p[0], p[1], p[2]);
                    lumas[y * kw + x] = lv;
                    if is_margin {
                        margin_vals.push(lv);
                    } else {
                        inner_vals.push(lv);
                    }
                }
            }

            margin_vals.sort_by(|a, b| a.total_cmp(b));
            inner_vals.sort_by(|a, b| a.total_cmp(b));
            let bg_luma = percentile_sorted(&margin_vals, 0.50);
            let max_luma = percentile_sorted(&inner_vals, 0.99);
            if max_luma - bg_luma < 14.0 {
                continue;
            }

            // Temporary adaptive mask ONLY for finding `/` and `E` anchors & digits
            let threshold = bg_luma + (max_luma - bg_luma) * 0.50;
            let blobs = find_horizontal_blobs(&lumas, kw, kh, 0, kw, 0, kh, threshold);
            if blobs.is_empty() {
                continue;
            }

            // Right anchor (`E` of "Eliminations"): detect largest word-gap separating digits from word tail
            let mut e_anchor_idx = kw;
            if blobs.len() >= 2 {
                let mut max_gap = 0usize;
                let mut max_gap_blob_i = blobs.len();
                for i in 1..blobs.len() {
                    let gap = blobs[i].0.saturating_sub(blobs[i - 1].1);
                    let tail_len = blobs[blobs.len() - 1].1.saturating_sub(blobs[i].0);
                    // Must leave a word tail on the right (>= 10px wide or multiple blobs)
                    if gap >= max_gap && (tail_len >= 10 || blobs.len() - i >= 2) {
                        max_gap = gap;
                        max_gap_blob_i = i;
                    }
                }
                if max_gap >= 3 && max_gap_blob_i < blobs.len() {
                    e_anchor_idx = blobs[max_gap_blob_i].0;
                }
            }

            // Left anchor (`/`): find leftmost slash blob before digits/E
            let mut slice_left_idx = 0usize;
            let mut detected_slash_x: Option<u32> = None;
            let left_blobs: Vec<(usize, usize)> = blobs
                .iter()
                .copied()
                .filter(|b| b.1 <= e_anchor_idx)
                .collect();

            if left_blobs.len() >= 2 {
                let first = left_blobs[0];
                if looks_like_slash_blob(&lumas, kw, kh, first.0, first.1)
                    || (left_blobs.len() >= 2
                        && (first.1 - first.0) <= ((kh as f32) * 0.55) as usize
                        && (left_blobs[1].0.saturating_sub(first.1)) <= 6
                        && left_blobs.len() <= 3)
                {
                    slice_left_idx = first.1;
                    detected_slash_x = Some(kx0 + (first.1 as u32));
                }
            }

            if e_anchor_idx <= slice_left_idx {
                continue;
            }

            let row_is_dimmed = luma_sample
                .rows
                .get(card_idx * 4 + row_idx)
                .map(|r| !r.alive)
                .unwrap_or(false);

            let digit_boxes = isolate_digits_by_projection(
                &lumas,
                kw,
                kh,
                kx0,
                ky0,
                slice_left_idx,
                e_anchor_idx,
                threshold,
                bg_luma,
            );

            for (d_idx, b) in digit_boxes.into_iter().enumerate() {
                let bw = b.x1.saturating_sub(b.x0);
                let bh = b.y1.saturating_sub(b.y0);
                if bw < 2 || bh < 4 {
                    continue;
                }
                let rgb_crop = image::imageops::crop_imm(frame, b.x0, b.y0, bw, bh).to_image();
                let raw_png = encode_png_rgba(&rgb_crop)?;
                let tensor = build_continuous_tensor_16x24(frame, b, false, bg_luma, max_luma);
                let prev_png = encode_tensor_preview_png(&tensor)?;
                let split_alt_tensors = if (bw as f32) / (bh.max(1) as f32) > 0.85 && bw >= 8 {
                    let mid = b.x0 + bw / 2;
                    let left_b = BoxBounds { x0: b.x0, y0: b.y0, x1: mid, y1: b.y1 };
                    let right_b = BoxBounds { x0: mid, y0: b.y0, x1: b.x1, y1: b.y1 };
                    Some([
                        build_continuous_tensor_16x24(frame, left_b, false, bg_luma, max_luma),
                        build_continuous_tensor_16x24(frame, right_b, false, bg_luma, max_luma),
                    ])
                } else {
                    None
                };
                kill_crops.push(ExtractedDigitCrop {
                    temp_id: format!("kill-{card_idx}-{row_idx}-{d_idx}"),
                    region_type: "KILL_HEADER".to_string(),
                    card_index: card_idx,
                    row_index: Some(row_idx),
                    digit_index: d_idx,
                    is_dimmed_row: row_is_dimmed,
                    src_x: b.x0,
                    src_y: b.y0,
                    src_w: bw,
                    src_h: bh,
                    bg_luma: (bg_luma * 10.0).round() / 10.0,
                    max_luma: (max_luma * 10.0).round() / 10.0,
                    slash_x: detected_slash_x,
                    e_anchor_x: if e_anchor_idx < kw {
                        Some(kx0 + (e_anchor_idx as u32))
                    } else {
                        None
                    },
                    raw_crop_base64: BASE64_STD.encode(raw_png),
                    norm_16x24_base64: BASE64_STD.encode(prev_png),
                    tensor_f32: tensor,
                    split_alt_tensors,
                });
            }
        }
    }

    let row_max_luma: Vec<f32> = luma_sample.rows.iter().map(|r| r.max_luma).collect();
    Ok(DatasetExtractionResult {
        frame_width: fw,
        frame_height: fh,
        row_max_luma,
        slot_crops,
        kill_crops,
    })
}

/// Extracts digits from a header region (`Remaining X` or `Team Y`) by locating the rightmost
/// numeric cluster after the label word gap and normalizing each digit to `NCHW [1,1,24,16]`.
pub fn segment_header_number_tensors(
    frame: &RgbaImage,
    rect: NormRect,
) -> Result<Vec<(Vec<f32>, String)>, String> {
    let fw = frame.width();
    let fh = frame.height();
    let x0 = ((rect.x.clamp(0.0, 0.99)) * (fw as f32)).floor() as u32;
    let y0 = ((rect.y.clamp(0.0, 0.99)) * (fh as f32)).floor() as u32;
    let x1 = (((rect.x + rect.w).clamp(0.01, 1.0)) * (fw as f32)).ceil() as u32;
    let y1 = (((rect.y + rect.h).clamp(0.01, 1.0)) * (fh as f32)).ceil() as u32;
    let x0 = x0.min(fw.saturating_sub(1));
    let y0 = y0.min(fh.saturating_sub(1));
    let x1 = x1.clamp(x0, fw);
    let y1 = y1.clamp(y0, fh);
    let w = (x1 - x0) as usize;
    let h = (y1 - y0) as usize;
    if w < 8 || h < 6 {
        return Ok(Vec::new());
    }

    let mut lumas = vec![0.0f32; w * h];
    let mut sorted = Vec::with_capacity(w * h);
    for y in 0..h {
        for x in 0..w {
            let p = frame.get_pixel(x0 + (x as u32), y0 + (y as u32));
            let lv = luma_val(p[0], p[1], p[2]);
            lumas[y * w + x] = lv;
            sorted.push(lv);
        }
    }
    sorted.sort_by(|a, b| a.total_cmp(b));
    let bg = percentile_sorted(&sorted, 0.25);
    let mx = percentile_sorted(&sorted, 0.99);
    if mx - bg < 16.0 {
        return Ok(Vec::new());
    }
    let threshold = bg + (mx - bg) * 0.50;
    let blobs = find_horizontal_blobs(&lumas, w, h, 0, w, 0, h, threshold);
    if blobs.is_empty() {
        return Ok(Vec::new());
    }

    // Isolate the rightmost cluster separated by a wide word space gap (after "Remaining" / "Team")
    let mut slice_start = blobs[0].0;
    if blobs.len() >= 2 {
        let mut max_gap = 0usize;
        let mut split_idx = 0usize;
        for i in 1..blobs.len() {
            let gap = blobs[i].0.saturating_sub(blobs[i - 1].1);
            if gap >= max_gap {
                max_gap = gap;
                split_idx = i;
            }
        }
        if max_gap >= 3 {
            slice_start = blobs[split_idx].0;
        }
    }

    let digit_boxes =
        isolate_digits_by_projection(&lumas, w, h, x0, y0, slice_start, w, threshold, bg);
    let mut out = Vec::new();
    for b in digit_boxes {
        let bw = b.x1.saturating_sub(b.x0);
        let bh = b.y1.saturating_sub(b.y0);
        if bw < 2 || bh < 4 {
            continue;
        }
        let rgb = image::imageops::crop_imm(frame, b.x0, b.y0, bw, bh).to_image();
        let png = encode_png_rgba(&rgb)?;
        let tensor = build_continuous_tensor_16x24(frame, b, false, bg, mx);
        out.push((tensor, BASE64_STD.encode(png)));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn max_channel_keeps_colored_slot_and_anchor_kill_slices_cleanly() {
        let mut img = RgbaImage::from_pixel(1000, 1000, Rgba([22, 22, 26, 255]));
        let roi = ScoreboardRoiConfig::default();

        // Draw cyan colored slot digit "1" and "4" inside card 0 slot_number_box
        let cx = (roi.cols_x[0] * 1000.0) as u32;
        let cy = (roi.rows_y[0] * 1000.0) as u32;
        let cw = (roi.card_w * 1000.0) as u32;
        let ch = (roi.card_h * 1000.0) as u32;
        let sx0 = cx + (cw as f32 * roi.slot_number_box.x) as u32 + 4;
        let sy0 = cy + (ch as f32 * roi.slot_number_box.y) as u32 + 6;
        // Digit bar 1
        for y in sy0..(sy0 + 24) {
            for x in sx0..(sx0 + 4) {
                img.put_pixel(x, y, Rgba([0, 220, 255, 255]));
            }
        }
        // Digit bar 2
        for y in sy0..(sy0 + 24) {
            for x in (sx0 + 8)..(sx0 + 16) {
                img.put_pixel(x, y, Rgba([0, 220, 255, 255]));
            }
        }

        // Draw "/ 5  Eliminations" on Card 0 Row 0 kill_strip_x
        let kx0 = cx + (cw as f32 * roi.kill_strip_x.start) as u32 + 3;
        let ky0 = cy + (ch as f32 * roi.player_row_y[0].start) as u32 + 5;
        // Diagonal '/' slash
        for t in 0..16u32 {
            let px = kx0 + (t / 3);
            let py = ky0 + 15 - t;
            img.put_pixel(px, py, Rgba([225, 225, 225, 255]));
            img.put_pixel(px + 1, py, Rgba([225, 225, 225, 255]));
        }
        // Digit '5' cleanly after '/'
        for y in ky0..(ky0 + 16) {
            for x in (kx0 + 10)..(kx0 + 18) {
                img.put_pixel(x, y, Rgba([235, 235, 235, 255]));
            }
        }
        // Word "Eliminations" after a wide 8px gap
        for y in ky0..(ky0 + 16) {
            for x in (kx0 + 28)..(kx0 + 58) {
                img.put_pixel(x, y, Rgba([210, 210, 210, 255]));
            }
        }

        let res = segment_scoreboard_digits(&img, &roi).expect("segmentation runs");
        assert!(res.slot_crops.len() >= 2);
        assert_eq!(res.slot_crops[0].region_type, "SLOT");
        assert_eq!(res.slot_crops[0].tensor_f32.len(), 384);
        assert!(res.slot_crops[0].tensor_f32.iter().any(|&v| v > 0.7));

        assert_eq!(res.kill_crops.len(), 1);
        assert_eq!(res.kill_crops[0].region_type, "KILL_HEADER");
        assert_eq!(res.kill_crops[0].tensor_f32.len(), 384);
        assert!(res.kill_crops[0].slash_x.is_some());
        assert!(res.kill_crops[0].e_anchor_x.is_some());
    }

    fn paint_kill_strip_pair(
        frame: &mut RgbaImage,
        roi: &ScoreboardRoiConfig,
        card_idx: usize,
        row_idx: usize,
        d1_cols: &[u32],
        d2_cols: &[u32],
        gap_px: u32,
        include_bridge_row: Option<u32>,
    ) {
        let cx = (roi.cols_x[card_idx % 3] * 1000.0) as u32;
        let cy = (roi.rows_y[card_idx / 3] * 1000.0) as u32;
        let cw = (roi.card_w * 1000.0) as u32;
        let ch = (roi.card_h * 1000.0) as u32;
        let kx0 = cx + (cw as f32 * roi.kill_strip_x.start) as u32 + 3;
        let ky0 = cy + (ch as f32 * roi.player_row_y[row_idx].start) as u32 + 5;
        // Diagonal '/' slash
        for t in 0..16u32 {
            let px = kx0 + (t / 3);
            let py = ky0 + 15 - t;
            frame.put_pixel(px, py, Rgba([225, 225, 225, 255]));
            frame.put_pixel(px + 1, py, Rgba([225, 225, 225, 255]));
        }
        let d1_x = kx0 + 10;
        let d1_w = d1_cols.iter().copied().max().unwrap_or(0) + 1;
        for &c in d1_cols {
            for y in ky0..(ky0 + 16) {
                frame.put_pixel(d1_x + c, y, Rgba([238, 238, 238, 255]));
            }
        }
        let d2_x = d1_x + d1_w + gap_px;
        let d2_w = d2_cols.iter().copied().max().unwrap_or(0) + 1;
        for &c in d2_cols {
            for y in ky0..(ky0 + 16) {
                frame.put_pixel(d2_x + c, y, Rgba([238, 238, 238, 255]));
            }
        }
        // Optional single-pixel touching bridge simulating anti-aliased tight pair ("11" / "21")
        if let Some(br_y) = include_bridge_row {
            for x in (d1_x + d1_w)..d2_x {
                frame.put_pixel(x, ky0 + br_y, Rgba([235, 235, 235, 255]));
            }
        }
        // "Eliminations" tail after wide gap
        let e_x = d2_x + d2_w + 12;
        for y in ky0..(ky0 + 16) {
            for x in e_x..(e_x + 30) {
                frame.put_pixel(x, y, Rgba([210, 210, 210, 255]));
            }
        }
    }

    #[test]
    fn multi_digit_kill_slicer_splits_tight_10_11_12_13_21_cleanly() {
        let roi = ScoreboardRoiConfig::default();
        // (name, d1_cols, d2_cols, gap_px, bridge_row)
        let cases: &[(&str, &[u32], &[u32], u32, Option<u32>)] = &[
            ("10", &[0, 1, 2], &[0, 1, 2, 3, 4, 5], 2, None),
            ("11_separated", &[0, 1, 2], &[0, 1, 2], 2, None),
            ("11_tight_touching", &[0, 1, 2], &[0, 1, 2], 2, Some(8)),
            ("12", &[0, 1, 2], &[0, 1, 2, 3, 4, 5], 1, Some(15)),
            ("13", &[0, 1, 2], &[0, 1, 2, 3, 4, 5], 1, Some(7)),
            ("21_tight_touching", &[0, 1, 2, 3, 4, 5], &[0, 1, 2], 1, Some(15)),
        ];

        for &(label, d1, d2, gap, bridge) in cases {
            let mut img = RgbaImage::from_pixel(1000, 1000, Rgba([22, 22, 26, 255]));
            paint_kill_strip_pair(&mut img, &roi, 0, 0, d1, d2, gap, bridge);
            let res = segment_scoreboard_digits(&img, &roi).expect("segmentation runs");
            assert_eq!(
                res.kill_crops.len(),
                2,
                "case {label} expected exactly 2 digits, got {}",
                res.kill_crops.len()
            );
            assert!(res.kill_crops[0].slash_x.is_some(), "case {label} missing / anchor");
            assert!(res.kill_crops[0].e_anchor_x.is_some(), "case {label} missing E anchor");
            assert!(res.kill_crops[0].src_x >= res.kill_crops[0].slash_x.unwrap(), "case {label} bled into /");
            assert!(
                res.kill_crops[1].src_x + res.kill_crops[1].src_w <= res.kill_crops[1].e_anchor_x.unwrap() + 1,
                "case {label} bled into E"
            );
        }
    }

    #[test]
    fn wide_single_blob_exposes_midpoint_split_alt_tensors() {
        let mut img = RgbaImage::from_pixel(1000, 1000, Rgba([22, 22, 26, 255]));
        let roi = ScoreboardRoiConfig::default();
        let cx = (roi.cols_x[0] * 1000.0) as u32;
        let cy = (roi.rows_y[0] * 1000.0) as u32;
        let cw = (roi.card_w * 1000.0) as u32;
        let ch = (roi.card_h * 1000.0) as u32;
        let kx0 = cx + (cw as f32 * roi.kill_strip_x.start) as u32 + 3;
        let ky0 = cy + (ch as f32 * roi.player_row_y[0].start) as u32 + 5;
        // '/' slash
        for t in 0..16u32 {
            img.put_pixel(kx0 + (t / 3), ky0 + 15 - t, Rgba([225, 225, 225, 255]));
            img.put_pixel(kx0 + (t / 3) + 1, ky0 + 15 - t, Rgba([225, 225, 225, 255]));
        }
        // Solid wide connected block (w=18, h=16 => ratio 1.12 > 0.85) with no zero-fg valley
        for y in ky0..(ky0 + 16) {
            for x in (kx0 + 10)..(kx0 + 28) {
                img.put_pixel(x, y, Rgba([235, 235, 235, 255]));
            }
        }
        // "Eliminations" tail
        for y in ky0..(ky0 + 16) {
            for x in (kx0 + 38)..(kx0 + 68) {
                img.put_pixel(x, y, Rgba([210, 210, 210, 255]));
            }
        }
        let res = segment_scoreboard_digits(&img, &roi).expect("segmentation runs");
        assert!(
            res.kill_crops.iter().any(|c| c.split_alt_tensors.is_some()) || res.kill_crops.len() == 2,
            "expected midpoint split fallback or direct 2-digit split"
        );
    }
}
