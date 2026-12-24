use image::RgbaImage;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormRect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormRange {
    pub start: f32,
    pub end: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreboardRoiConfig {
    pub remaining_box: NormRect,
    pub team_count_box: NormRect,
    pub cols_x: [f32; 3],
    pub rows_y: [f32; 3],
    pub card_w: f32,
    pub card_h: f32,
    pub slot_number_box: NormRect,
    pub player_row_y: [NormRange; 4],
    pub ign_luma_x: NormRange,
    pub kill_strip_x: NormRange,
    #[serde(default = "default_luma_threshold")]
    pub luma_threshold: f32,
}

fn default_luma_threshold() -> f32 {
    85.0
}

impl Default for ScoreboardRoiConfig {
    fn default() -> Self {
        Self {
            remaining_box: NormRect {
                x: 0.055,
                y: 0.062,
                w: 0.115,
                h: 0.072,
            },
            team_count_box: NormRect {
                x: 0.178,
                y: 0.062,
                w: 0.105,
                h: 0.072,
            },
            cols_x: [0.044, 0.344, 0.644],
            rows_y: [0.155, 0.422, 0.689],
            card_w: 0.286,
            card_h: 0.244,
            slot_number_box: NormRect {
                x: 0.015,
                y: 0.05,
                w: 0.135,
                h: 0.32,
            },
            player_row_y: [
                NormRange { start: 0.05, end: 0.26 },
                NormRange { start: 0.27, end: 0.48 },
                NormRange { start: 0.49, end: 0.70 },
                NormRange { start: 0.71, end: 0.92 },
            ],
            ign_luma_x: NormRange {
                start: 0.155,
                end: 0.58,
            },
            kill_strip_x: NormRange {
                start: 0.67,
                end: 0.97,
            },
            luma_threshold: default_luma_threshold(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerRowLuma {
    pub card_index: usize,
    pub grid_row: usize,
    pub grid_col: usize,
    pub row_index: usize,
    pub avg_luma: f32,
    pub max_luma: f32,
    pub alive: bool,
    pub norm_x: f32,
    pub norm_y: f32,
    pub norm_w: f32,
    pub norm_h: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LuminanceSampleResult {
    pub frame_width: u32,
    pub frame_height: u32,
    pub threshold: f32,
    pub rows: Vec<PlayerRowLuma>,
}

/// Fast BT.601 integer-weighted average luminance sampler across all 36 player strips (9 cards x 4 rows).
pub fn sample_36_row_luminance(
    frame: &RgbaImage,
    roi: &ScoreboardRoiConfig,
) -> LuminanceSampleResult {
    let w = frame.width();
    let h = frame.height();
    let raw = frame.as_raw();
    let stride = (w as usize) * 4;
    let threshold = roi.luma_threshold.clamp(0.0, 255.0);

    let ign_x0 = roi.ign_luma_x.start.min(roi.ign_luma_x.end).clamp(0.0, 1.0);
    let ign_x1 = roi.ign_luma_x.start.max(roi.ign_luma_x.end).clamp(0.0, 1.0);
    let card_w = roi.card_w.clamp(0.02, 0.9);
    let card_h = roi.card_h.clamp(0.02, 0.9);

    let mut rows = Vec::with_capacity(36);

    for card_index in 0..9usize {
        let grid_row = card_index / 3;
        let grid_col = card_index % 3;
        let card_x = roi.cols_x[grid_col].clamp(0.0, 1.0);
        let card_y = roi.rows_y[grid_row].clamp(0.0, 1.0);

        for row_index in 0..4usize {
            let ry0 = roi.player_row_y[row_index]
                .start
                .min(roi.player_row_y[row_index].end)
                .clamp(0.0, 1.0);
            let ry1 = roi.player_row_y[row_index]
                .start
                .max(roi.player_row_y[row_index].end)
                .clamp(0.0, 1.0);

            let norm_x = (card_x + card_w * ign_x0).clamp(0.0, 1.0);
            let norm_x2 = (card_x + card_w * ign_x1).clamp(0.0, 1.0);
            let norm_y = (card_y + card_h * ry0).clamp(0.0, 1.0);
            let norm_y2 = (card_y + card_h * ry1).clamp(0.0, 1.0);

            let px0 = ((norm_x * w as f32).floor() as u32).min(w);
            let px1 = ((norm_x2 * w as f32).ceil() as u32).min(w);
            let py0 = ((norm_y * h as f32).floor() as u32).min(h);
            let py1 = ((norm_y2 * h as f32).ceil() as u32).min(h);

            let (avg_luma, max_luma) = if px1 > px0 && py1 > py0 {
                let mut sum: u64 = 0;
                let mut hist = [0u32; 256];
                let count = ((px1 - px0) as u64) * ((py1 - py0) as u64);
                for py in py0..py1 {
                    let row_off = (py as usize) * stride;
                    let start_byte = row_off + (px0 as usize) * 4;
                    let end_byte = row_off + (px1 as usize) * 4;
                    for px in raw[start_byte..end_byte].chunks_exact(4) {
                        // Fast BT.601 integer approximation: (77*R + 150*G + 29*B) >> 8
                        let y_val = (77u32 * (px[0] as u32)
                            + 150u32 * (px[1] as u32)
                            + 29u32 * (px[2] as u32))
                            >> 8;
                        let y_u8 = y_val.min(255) as usize;
                        hist[y_u8] += 1;
                        sum += y_val as u64;
                    }
                }
                if count > 0 {
                    // Use p99 (brightest 1% of IGN pixels) to detect short alive IGNs ("08") while ignoring stray 1px sparks
                    let target = if count < 100 {
                        count
                    } else {
                        ((count as f64) * 0.99).ceil() as u64
                    };
                    let mut acc = 0u64;
                    let mut p99 = 0u32;
                    for (val, &freq) in hist.iter().enumerate() {
                        acc += freq as u64;
                        if acc >= target {
                            p99 = val as u32;
                            break;
                        }
                    }
                    ((sum as f64 / count as f64) as f32, p99 as f32)
                } else {
                    (0.0, 0.0)
                }
            } else {
                (0.0, 0.0)
            };

            rows.push(PlayerRowLuma {
                card_index,
                grid_row,
                grid_col,
                row_index,
                avg_luma: (avg_luma * 10.0).round() / 10.0,
                max_luma: (max_luma * 10.0).round() / 10.0,
                alive: max_luma >= threshold,
                norm_x,
                norm_y,
                norm_w: (norm_x2 - norm_x).max(0.0),
                norm_h: (norm_y2 - norm_y).max(0.0),
            });
        }
    }

    LuminanceSampleResult {
        frame_width: w,
        frame_height: h,
        threshold,
        rows,
    }
}

/// Scroll-Freeze Gate: compares static top/left border strips of the 3x3 grid across consecutive frames.
/// Returns percentage of border strip pixels whose luminance drifted by > 14 (0.0..100.0).
pub fn compute_border_diff_pct(
    prev: &RgbaImage,
    curr: &RgbaImage,
    roi: &ScoreboardRoiConfig,
) -> f32 {
    if prev.width() != curr.width() || prev.height() != curr.height() {
        return 100.0;
    }
    let w = curr.width();
    let h = curr.height();
    if w == 0 || h == 0 {
        return 100.0;
    }
    let raw_a = prev.as_raw();
    let raw_b = curr.as_raw();
    let stride = (w as usize) * 4;

    let mut total_samples: u64 = 0;
    let mut changed_samples: u64 = 0;

    for card_idx in 0..9usize {
        let gr = card_idx / 3;
        let gc = card_idx % 3;
        let cx = ((roi.cols_x[gc].clamp(0.0, 0.99) * (w as f32)) as u32).min(w - 1);
        let cy = ((roi.rows_y[gr].clamp(0.0, 0.99) * (h as f32)) as u32).min(h - 1);
        let cw = ((roi.card_w.clamp(0.02, 0.9) * (w as f32)) as u32).max(4);
        let ch = ((roi.card_h.clamp(0.02, 0.9) * (h as f32)) as u32).max(4);

        // Top horizontal strip (3px tall) + left vertical strip (3px wide) on each card
        let x_end = (cx + cw).min(w);
        let top_y_end = (cy + 3).min(h);
        for py in cy..top_y_end {
            let row_off = (py as usize) * stride;
            for px in (cx..x_end).step_by(2) {
                let off = row_off + (px as usize) * 4;
                let la = (77i32 * (raw_a[off] as i32)
                    + 150i32 * (raw_a[off + 1] as i32)
                    + 29i32 * (raw_a[off + 2] as i32))
                    >> 8;
                let lb = (77i32 * (raw_b[off] as i32)
                    + 150i32 * (raw_b[off + 1] as i32)
                    + 29i32 * (raw_b[off + 2] as i32))
                    >> 8;
                total_samples += 1;
                if (la - lb).abs() > 14 {
                    changed_samples += 1;
                }
            }
        }

        let left_x_end = (cx + 3).min(w);
        let y_end = (cy + ch).min(h);
        for py in (cy..y_end).step_by(2) {
            let row_off = (py as usize) * stride;
            for px in cx..left_x_end {
                let off = row_off + (px as usize) * 4;
                let la = (77i32 * (raw_a[off] as i32)
                    + 150i32 * (raw_a[off + 1] as i32)
                    + 29i32 * (raw_a[off + 2] as i32))
                    >> 8;
                let lb = (77i32 * (raw_b[off] as i32)
                    + 150i32 * (raw_b[off + 1] as i32)
                    + 29i32 * (raw_b[off + 2] as i32))
                    >> 8;
                total_samples += 1;
                if (la - lb).abs() > 14 {
                    changed_samples += 1;
                }
            }
        }
    }

    if total_samples == 0 {
        return 100.0;
    }
    ((changed_samples as f64 / total_samples as f64) * 10000.0).round() as f32 / 100.0
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YAutoSnapResult {
    pub enabled: bool,
    pub applied: bool,
    pub expected_top_y: f32,
    pub detected_top_y: f32,
    pub delta_y: f32,
    pub scan_x_start: f32,
    pub scan_x_end: f32,
    pub search_y_start: f32,
    pub search_y_end: f32,
    pub edge_strength: f32,
}

/// Dynamic Y-Offset Auto-Snap (MID anchor):
/// Scans a narrow vertical strip along Column 1's left border near expected rows_y[0] to locate
/// the exact top edge of the first card and return `delta_y = detected_top_y - expected_top_y`.
pub fn detect_mid_y_autosnap(
    frame: &RgbaImage,
    roi: &ScoreboardRoiConfig,
    enabled: bool,
) -> YAutoSnapResult {
    let expected_top_y = roi.rows_y[0].clamp(0.02, 0.90);
    let scan_x_start = (roi.cols_x[0] + 0.002).clamp(0.0, 0.98);
    let scan_x_end = (scan_x_start + 0.010).clamp(scan_x_start + 0.002, 1.0);
    let search_y_start = (expected_top_y - 0.09).clamp(0.01, 0.95);
    let search_y_end = (expected_top_y + 0.09).clamp(search_y_start + 0.02, 0.98);

    let (w, h) = (frame.width(), frame.height());
    if w < 16 || h < 16 {
        return YAutoSnapResult {
            enabled,
            applied: false,
            expected_top_y,
            detected_top_y: expected_top_y,
            delta_y: 0.0,
            scan_x_start,
            scan_x_end,
            search_y_start,
            search_y_end,
            edge_strength: 0.0,
        };
    }

    let raw = frame.as_raw();
    let stride = (w as usize) * 4;
    let x0 = ((scan_x_start * (w as f32)).floor() as u32).min(w - 1);
    let x1 = ((scan_x_end * (w as f32)).ceil() as u32).clamp(x0 + 1, w);
    let y0 = ((search_y_start * (h as f32)).floor() as u32).clamp(2, h - 3);
    let y1 = ((search_y_end * (h as f32)).ceil() as u32).clamp(y0 + 4, h - 2);

    // Row-wise mean intensity along narrow Column 1 border strip
    let mut profile = Vec::with_capacity((y1 - y0) as usize);
    let col_count = (x1 - x0) as f32;
    for py in y0..y1 {
        let row_off = (py as usize) * stride;
        let mut acc: u32 = 0;
        for px in x0..x1 {
            let off = row_off + (px as usize) * 4;
            let luma = (77u32 * (raw[off] as u32)
                + 150u32 * (raw[off + 1] as u32)
                + 29u32 * (raw[off + 2] as u32))
                >> 8;
            acc += luma;
        }
        profile.push((acc as f32) / col_count);
    }

    // Score gradient step across a 3px vertical transition (top edge of card bar vs background above)
    let mut best_py = (expected_top_y * (h as f32)).round() as u32;
    let mut best_score = 0.0f32;
    let expected_px = expected_top_y * (h as f32);

    for i in 2..profile.len().saturating_sub(2) {
        let above = (profile[i - 2] + profile[i - 1]) * 0.5;
        let below = (profile[i] + profile[i + 1] + profile[i + 2]) / 3.0;
        let jump = (below - above).abs();
        let py = y0 + (i as u32);
        // Gentle proximity prior so equidistant tie favors nearest expected border
        let dist_penalty = ((py as f32 - expected_px).abs() / (h as f32)) * 25.0;
        let score = jump - dist_penalty;
        if jump > 16.0 && score > best_score {
            best_score = score;
            best_py = py;
        }
    }

    let raw_detected = if best_score > 0.0 {
        (best_py as f32) / (h as f32)
    } else {
        expected_top_y
    };
    let delta_y = (raw_detected - expected_top_y).clamp(-0.08, 0.08);
    let applied = enabled && best_score > 0.0 && delta_y.abs() >= 0.001;

    YAutoSnapResult {
        enabled,
        applied,
        expected_top_y,
        detected_top_y: raw_detected,
        delta_y,
        scan_x_start,
        scan_x_end,
        search_y_start,
        search_y_end,
        edge_strength: (best_score * 10.0).round() / 10.0,
    }
}

pub fn apply_y_autosnap_to_roi(roi: &ScoreboardRoiConfig, delta_y: f32) -> ScoreboardRoiConfig {
    let mut shifted = roi.clone();
    if delta_y.abs() < 0.0005 {
        return shifted;
    }
    for y in &mut shifted.rows_y {
        *y = (*y + delta_y).clamp(0.0, 1.0 - shifted.card_h.clamp(0.02, 0.9));
    }
    shifted
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoRoiResult {
    pub detected: bool,
    pub confidence: f32,
    pub frame_width: u32,
    pub frame_height: u32,
    pub cols_found: usize,
    pub rows_found: usize,
    pub roi_config: ScoreboardRoiConfig,
}

/// Groups contiguous boolean runs above a density threshold, returning `(start, end)` spans.
fn find_dense_spans(scores: &[f32], thresh: f32, min_len: usize) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut in_run = false;
    let mut start = 0usize;
    for (i, &v) in scores.iter().enumerate() {
        if v >= thresh {
            if !in_run {
                in_run = true;
                start = i;
            }
        } else if in_run {
            in_run = false;
            if i - start >= min_len {
                out.push((start, i));
            }
        }
    }
    if in_run && scores.len() - start >= min_len {
        out.push((start, scores.len()));
    }
    out
}

/// Dynamically detects the 3x3 dark semi-transparent PUBG Mobile spectator card grid
/// across any GameLoop window resolution (`1280x720`, `1280x760`, `1366x812`, `1920x1080`),
/// automatically compensating for GameLoop toolbar height and mild scroll shifts.
pub fn auto_detect_scoreboard_roi(frame: &RgbaImage) -> AutoRoiResult {
    let w = frame.width();
    let h = frame.height();
    let fallback = ScoreboardRoiConfig::default();
    if w < 160 || h < 120 {
        return AutoRoiResult {
            detected: false,
            confidence: 0.0,
            frame_width: w,
            frame_height: h,
            cols_found: 0,
            rows_found: 0,
            roi_config: fallback,
        };
    }

    let raw = frame.as_raw();
    let stride = (w as usize) * 4;
    let step_x = ((w / 320).max(1)) as usize;
    let step_y = ((h / 180).max(1)) as usize;

    // 1. Find 3 horizontal column card spans by dark-pixel density across vertical band 18%..94%
    let y_lo = (h as f32 * 0.16) as usize;
    let y_hi = (h as f32 * 0.94) as usize;
    let mut col_dark = vec![0.0f32; w as usize];
    for x in (0..w as usize).step_by(step_x) {
        let mut dark = 0u32;
        let mut total = 0u32;
        for y in (y_lo..y_hi).step_by(step_y) {
            let off = y * stride + x * 4;
            let luma = (77u32 * (raw[off] as u32)
                + 150u32 * (raw[off + 1] as u32)
                + 29u32 * (raw[off + 2] as u32))
                >> 8;
            // Spectator cards are dark semi-transparent (<48 luma) with bright gaps/borders
            if luma < 48 {
                dark += 1;
            }
            total += 1;
        }
        let val = if total > 0 { dark as f32 / total as f32 } else { 0.0 };
        for dx in 0..step_x {
            if x + dx < w as usize {
                col_dark[x + dx] = val;
            }
        }
    }

    let min_col_w = (w as f32 * 0.16) as usize;
    let mut x_spans = find_dense_spans(&col_dark, 0.42, min_col_w);
    if x_spans.len() < 3 {
        x_spans = find_dense_spans(&col_dark, 0.30, min_col_w);
    }
    x_spans.sort_by_key(|&(a, b)| std::cmp::Reverse(b - a));
    let mut top3_x: Vec<(usize, usize)> = x_spans.into_iter().take(3).collect();
    top3_x.sort_by_key(|&(a, _)| a);

    // 2. Find 3 vertical row card spans using detected X columns (or default 3 columns)
    let probe_x_ranges: Vec<(usize, usize)> = if top3_x.len() == 3 {
        top3_x.clone()
    } else {
        vec![
            ((w as f32 * 0.04) as usize, (w as f32 * 0.30) as usize),
            ((w as f32 * 0.34) as usize, (w as f32 * 0.61) as usize),
            ((w as f32 * 0.65) as usize, (w as f32 * 0.92) as usize),
        ]
    };

    let mut row_dark = vec![0.0f32; h as usize];
    for y in (0..h as usize).step_by(step_y) {
        let mut dark = 0u32;
        let mut total = 0u32;
        for &(xa, xb) in &probe_x_ranges {
            for x in (xa..xb.min(w as usize)).step_by(step_x * 2) {
                let off = y * stride + x * 4;
                let luma = (77u32 * (raw[off] as u32)
                    + 150u32 * (raw[off + 1] as u32)
                    + 29u32 * (raw[off + 2] as u32))
                    >> 8;
                if luma < 48 {
                    dark += 1;
                }
                total += 1;
            }
        }
        let val = if total > 0 { dark as f32 / total as f32 } else { 0.0 };
        for dy in 0..step_y {
            if y + dy < h as usize {
                row_dark[y + dy] = val;
            }
        }
    }

    // Ignore very top 9% (GameLoop toolbar + header bar)
    let min_row_y = (h as f32 * 0.09) as usize;
    let min_row_h = (h as f32 * 0.14) as usize;
    let row_slice = &row_dark[min_row_y..];
    let mut y_spans = find_dense_spans(row_slice, 0.50, min_row_h);
    if y_spans.len() < 3 {
        y_spans = find_dense_spans(row_slice, 0.36, min_row_h);
    }
    let mut y_spans_abs: Vec<(usize, usize)> = y_spans
        .into_iter()
        .map(|(a, b)| (a + min_row_y, b + min_row_y))
        .filter(|&(a, b)| b - a <= (h as f32 * 0.36) as usize)
        .collect();
    y_spans_abs.sort_by_key(|&(a, b)| std::cmp::Reverse(b - a));
    let mut top3_y: Vec<(usize, usize)> = y_spans_abs.into_iter().take(3).collect();
    top3_y.sort_by_key(|&(a, _)| a);

    let cols_found = top3_x.len();
    let rows_found = top3_y.len();
    if cols_found < 3 || rows_found < 2 {
        return AutoRoiResult {
            detected: false,
            confidence: ((cols_found + rows_found) as f32 / 6.0).clamp(0.0, 0.8),
            frame_width: w,
            frame_height: h,
            cols_found,
            rows_found,
            roi_config: fallback,
        };
    }

    let fw = w as f32;
    let fh = h as f32;
    let cols_x = [
        top3_x[0].0 as f32 / fw,
        top3_x[1].0 as f32 / fw,
        top3_x[2].0 as f32 / fw,
    ];
    let card_w = (top3_x.iter().map(|&(a, b)| b - a).sum::<usize>() as f32 / 3.0 / fw)
        .clamp(0.18, 0.33);

    let (rows_y, card_h) = if rows_found == 3 {
        let ch = (top3_y.iter().map(|&(a, b)| b - a).sum::<usize>() as f32 / 3.0 / fh)
            .clamp(0.16, 0.30);
        (
            [
                top3_y[0].0 as f32 / fh,
                top3_y[1].0 as f32 / fh,
                top3_y[2].0 as f32 / fh,
            ],
            ch,
        )
    } else {
        // Infer missing 3rd row from the 2 complete detected rows (handles mid-scroll clips!)
        let ch = ((top3_y[1].1 - top3_y[1].0).min(top3_y[0].1 - top3_y[0].0) as f32 / fh)
            .clamp(0.16, 0.30);
        let pitch = ((top3_y[1].0 - top3_y[0].0) as f32 / fh).max(ch + 0.01);
        let r0 = top3_y[0].0 as f32 / fh;
        let r1 = top3_y[1].0 as f32 / fh;
        let r2 = (r1 + pitch).min(1.0 - ch);
        ([r0, r1, r2], ch)
    };

    // Place header Remaining & Team boxes cleanly right above row 0
    let hdr_h = (card_h * 0.28).clamp(0.05, 0.09);
    let hdr_y = (rows_y[0] - hdr_h - 0.012).max(0.0);
    let remaining_box = NormRect {
        x: cols_x[0],
        y: hdr_y,
        w: (card_w * 0.42).clamp(0.09, 0.14),
        h: hdr_h,
    };
    let team_count_box = NormRect {
        x: (remaining_box.x + remaining_box.w + 0.012).min(0.40),
        y: hdr_y,
        w: (card_w * 0.36).clamp(0.08, 0.12),
        h: hdr_h,
    };

    let roi_config = ScoreboardRoiConfig {
        remaining_box,
        team_count_box,
        cols_x,
        rows_y,
        card_w,
        card_h,
        ..fallback
    };

    AutoRoiResult {
        detected: true,
        confidence: if rows_found == 3 { 0.96 } else { 0.80 },
        frame_width: w,
        frame_height: h,
        cols_found,
        rows_found,
        roi_config,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn luminance_sampler_distinguishes_bright_vs_dim_rows() {
        let mut img = RgbaImage::from_pixel(1000, 1000, Rgba([20, 20, 20, 255]));
        let roi = ScoreboardRoiConfig::default();
        // Paint row 0 of card 0 bright white across the full ign_luma_x band
        let cx = roi.cols_x[0] * 1000.0;
        let cy = roi.rows_y[0] * 1000.0;
        let cw = roi.card_w * 1000.0;
        let ch = roi.card_h * 1000.0;
        let x0 = (cx + cw * roi.ign_luma_x.start) as u32;
        let x1 = (cx + cw * roi.ign_luma_x.end) as u32;
        let y0 = (cy + ch * roi.player_row_y[0].start) as u32;
        let y1 = (cy + ch * roi.player_row_y[0].end) as u32;
        for y in y0..y1 {
            for x in x0..x1 {
                img.put_pixel(x, y, Rgba([230, 230, 230, 255]));
            }
        }

        let res = sample_36_row_luminance(&img, &roi);
        assert_eq!(res.rows.len(), 36);
        assert!(res.rows[0].avg_luma > 200.0);
        assert!(res.rows[0].alive);
        assert!(res.rows[1].avg_luma < 30.0);
        assert!(!res.rows[1].alive);
    }

    #[test]
    fn border_diff_is_zero_for_identical_frames_and_high_when_shifted() {
        let img_a = RgbaImage::from_pixel(1280, 720, Rgba([20, 20, 20, 255]));
        let mut img_b = img_a.clone();
        let roi = ScoreboardRoiConfig::default();
        assert_eq!(compute_border_diff_pct(&img_a, &img_b, &roi), 0.0);

        for px in img_b.pixels_mut() {
            *px = Rgba([220, 220, 220, 255]);
        }
        assert!(compute_border_diff_pct(&img_a, &img_b, &roi) > 90.0);
    }

    #[test]
    fn mid_y_autosnap_detects_shifted_column_one_card_edge() {
        let mut img = RgbaImage::from_pixel(1000, 1000, Rgba([20, 20, 20, 255]));
        let roi = ScoreboardRoiConfig::default();
        // Paint bright card border edge shifted +25px (+0.025) below expected rows_y[0] (155) -> 180..350
        let x0 = (roi.cols_x[0] * 1000.0) as u32;
        let x1 = x0 + 16;
        for y in 180..350u32 {
            for x in x0..x1 {
                img.put_pixel(x, y, Rgba([230, 195, 30, 255]));
            }
        }
        let snap = detect_mid_y_autosnap(&img, &roi, true);
        assert!(snap.applied);
        assert!((snap.detected_top_y - 0.180).abs() <= 0.005);
        assert!((snap.delta_y - 0.025).abs() <= 0.005);

        let shifted = apply_y_autosnap_to_roi(&roi, snap.delta_y);
        assert!((shifted.rows_y[0] - snap.detected_top_y).abs() <= 0.005);
    }

    #[test]
    fn auto_detect_scoreboard_roi_finds_3x3_dark_cards() {
        let mut img = RgbaImage::from_pixel(1280, 760, Rgba([110, 120, 105, 255]));
        let cols = [(24, 388), (416, 780), (808, 1172)];
        let rows = [(130, 310), (336, 516), (542, 722)];
        for &(xa, xb) in &cols {
            for &(ya, yb) in &rows {
                for y in ya..yb {
                    for x in xa..xb {
                        img.put_pixel(x, y, Rgba([18, 22, 24, 255]));
                    }
                }
            }
        }
        let res = auto_detect_scoreboard_roi(&img);
        assert!(res.detected);
        assert_eq!(res.cols_found, 3);
        assert_eq!(res.rows_found, 3);
        assert!((res.roi_config.cols_x[0] - 24.0 / 1280.0).abs() <= 0.02);
        assert!((res.roi_config.rows_y[0] - 130.0 / 760.0).abs() <= 0.02);
        assert!((res.roi_config.card_h - 180.0 / 760.0).abs() <= 0.025);
    }
}
