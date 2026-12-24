use std::collections::HashSet;

pub const TEMPLATE_W: usize = 64;
pub const TEMPLATE_H: usize = 16;
pub const TEMPLATE_LEN: usize = TEMPLATE_W * TEMPLATE_H; // 1024 bytes

/// Extracts a 64x16 Sobel edge-magnitude template (0..255) from a grayscale row crop.
/// Edge magnitude + ZNCC makes matching invariant to alive-white -> dead-grey dimming
/// and constant background brightness shifts.
pub fn extract_sobel_template_64x16(gray: &[u8], src_w: usize, src_h: usize) -> [u8; TEMPLATE_LEN] {
    if src_w < 2 || src_h < 2 || gray.len() < src_w * src_h {
        return [0u8; TEMPLATE_LEN];
    }

    // 1. Bilinear downsample to 64x16 float grayscale
    let mut small = [0.0f32; TEMPLATE_LEN];
    for ty in 0..TEMPLATE_H {
        let sy = (ty as f32 + 0.5) * (src_h as f32 / TEMPLATE_H as f32) - 0.5;
        let y0 = sy.floor().clamp(0.0, (src_h - 1) as f32) as usize;
        let y1 = (y0 + 1).min(src_h - 1);
        let fy = (sy - y0 as f32).clamp(0.0, 1.0);
        for tx in 0..TEMPLATE_W {
            let sx = (tx as f32 + 0.5) * (src_w as f32 / TEMPLATE_W as f32) - 0.5;
            let x0 = sx.floor().clamp(0.0, (src_w - 1) as f32) as usize;
            let x1 = (x0 + 1).min(src_w - 1);
            let fx = (sx - x0 as f32).clamp(0.0, 1.0);
            let p00 = gray[y0 * src_w + x0] as f32;
            let p10 = gray[y0 * src_w + x1] as f32;
            let p01 = gray[y1 * src_w + x0] as f32;
            let p11 = gray[y1 * src_w + x1] as f32;
            let top = p00 + (p10 - p00) * fx;
            let bot = p01 + (p11 - p01) * fx;
            small[ty * TEMPLATE_W + tx] = top + (bot - top) * fy;
        }
    }

    // 2. 3x3 Sobel edge magnitude normalized to [0..255]
    let mut mag = [0.0f32; TEMPLATE_LEN];
    let mut max_mag = 1e-4f32;
    let at = |x: isize, y: isize| -> f32 {
        let cx = x.clamp(0, (TEMPLATE_W - 1) as isize) as usize;
        let cy = y.clamp(0, (TEMPLATE_H - 1) as isize) as usize;
        small[cy * TEMPLATE_W + cx]
    };
    for y in 0..TEMPLATE_H as isize {
        for x in 0..TEMPLATE_W as isize {
            let gx = -at(x - 1, y - 1) + at(x + 1, y - 1)
                - 2.0 * at(x - 1, y)
                + 2.0 * at(x + 1, y)
                - at(x - 1, y + 1)
                + at(x + 1, y + 1);
            let gy = -at(x - 1, y - 1) - 2.0 * at(x, y - 1) - at(x + 1, y - 1)
                + at(x - 1, y + 1)
                + 2.0 * at(x, y + 1)
                + at(x + 1, y + 1);
            let m = (gx * gx + gy * gy).sqrt();
            mag[y as usize * TEMPLATE_W + x as usize] = m;
            if m > max_mag {
                max_mag = m;
            }
        }
    }

    let mut out = [0u8; TEMPLATE_LEN];
    let scale = 255.0 / max_mag;
    for i in 0..TEMPLATE_LEN {
        out[i] = (mag[i] * scale).round().clamp(0.0, 255.0) as u8;
    }
    out
}

/// Zero-Mean Normalized Cross-Correlation (ZNCC) in [-1.0, 1.0].
pub fn zncc_score(a: &[u8], b: &[u8]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return -1.0;
    }
    let n = a.len() as f32;
    let mut sum_a = 0.0f32;
    let mut sum_b = 0.0f32;
    for i in 0..a.len() {
        sum_a += a[i] as f32;
        sum_b += b[i] as f32;
    }
    let mean_a = sum_a / n;
    let mean_b = sum_b / n;

    let mut num = 0.0f32;
    let mut den_a = 0.0f32;
    let mut den_b = 0.0f32;
    for i in 0..a.len() {
        let da = a[i] as f32 - mean_a;
        let db = b[i] as f32 - mean_b;
        num += da * db;
        den_a += da * da;
        den_b += db * db;
    }
    let denom = (den_a * den_b).sqrt();
    if denom < 1e-6 {
        return 0.0;
    }
    (num / denom).clamp(-1.0, 1.0)
}

#[derive(Debug, Clone, PartialEq)]
pub struct RowAssignment {
    pub row_index: usize,
    pub identity_index: usize,
    pub zncc: f32,
}

/// Exact optimal 1-to-1 bipartite matching between up to 4 visible rows and up to 4 stored
/// Sobel templates by evaluating all permutations (4! = 24).
pub fn match_rows_bipartite_zncc(
    visible_templates: &[[u8; TEMPLATE_LEN]],
    stored_templates: &[[u8; TEMPLATE_LEN]],
) -> Vec<RowAssignment> {
    let n = visible_templates.len().min(4);
    let m = stored_templates.len().min(4);
    if n == 0 || m == 0 {
        return Vec::new();
    }

    let mut scores = [[0.0f32; 4]; 4];
    for r in 0..n {
        for c in 0..m {
            scores[r][c] = zncc_score(&visible_templates[r], &stored_templates[c]);
        }
    }

    let k = n.min(m);
    let mut used_col = [false; 4];
    let mut cur = [0usize; 4];
    let mut best_perm = [0usize; 4];
    let mut best_score = f32::NEG_INFINITY;

    #[allow(clippy::too_many_arguments)]
    fn dfs(
        row: usize,
        k: usize,
        m: usize,
        scores: &[[f32; 4]; 4],
        used_col: &mut [bool; 4],
        cur: &mut [usize; 4],
        acc: f32,
        best_score: &mut f32,
        best_perm: &mut [usize; 4],
    ) {
        if row == k {
            if acc > *best_score {
                *best_score = acc;
                *best_perm = *cur;
            }
            return;
        }
        for col in 0..m {
            if used_col[col] {
                continue;
            }
            used_col[col] = true;
            cur[row] = col;
            dfs(
                row + 1,
                k,
                m,
                scores,
                used_col,
                cur,
                acc + scores[row][col],
                best_score,
                best_perm,
            );
            used_col[col] = false;
        }
    }

    dfs(0, k, m, &scores, &mut used_col, &mut cur, 0.0, &mut best_score, &mut best_perm);

    (0..k)
        .map(|r| RowAssignment {
            row_index: r,
            identity_index: best_perm[r],
            zncc: scores[r][best_perm[r]],
        })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BootstrapPhase {
    Phase1Bootstrap,
    Phase2Live,
}

#[derive(Debug, Clone)]
pub struct BootstrapGate {
    pub expected_teams: usize,
    pub valid_slot_min: i32,
    pub valid_slot_max: i32,
    pub max_cycles: u32,
    pub timeout_ms: u64,
    pub started_at_ms: u64,
}

impl BootstrapGate {
    pub fn new(expected_teams: usize, valid_slot_min: i32, valid_slot_max: i32, started_at_ms: u64) -> Self {
        let max_slots = (valid_slot_max - valid_slot_min + 1).max(1) as usize;
        Self {
            expected_teams: expected_teams.clamp(1, max_slots),
            valid_slot_min,
            valid_slot_max,
            max_cycles: 2,
            timeout_ms: 25_000,
            started_at_ms,
        }
    }

    pub fn evaluate(
        &self,
        bootstrapped_slots: &HashSet<i32>,
        bottom_wall_hit: bool,
        sweep_cycles: u32,
        now_ms: u64,
    ) -> (BootstrapPhase, &'static str) {
        let valid_count = bootstrapped_slots
            .iter()
            .filter(|&&s| s >= self.valid_slot_min && s <= self.valid_slot_max)
            .count();
        if valid_count >= self.expected_teams && bottom_wall_hit {
            return (BootstrapPhase::Phase2Live, "FULL_COVERAGE");
        }
        if sweep_cycles >= self.max_cycles {
            return (BootstrapPhase::Phase2Live, "MAX_CYCLES_TIMEOUT");
        }
        if now_ms.saturating_sub(self.started_at_ms) >= self.timeout_ms {
            return (BootstrapPhase::Phase2Live, "TIME_SAFETY_TIMEOUT");
        }
        (BootstrapPhase::Phase1Bootstrap, "COLLECTING")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn synthetic_ign_row(seed: u8, dim_factor: f32, bg_offset: f32) -> Vec<u8> {
        let (w, h) = (128usize, 24usize);
        let mut img = vec![0u8; w * h];
        for y in 0..h {
            for x in 0..w {
                let mut val = 24.0 + bg_offset;
                // Place distinct glyph-like vertical/horizontal strokes per player seed
                let seg = ((x + seed as usize * 7) / 6) % 9;
                let bar_hit = match seed % 4 {
                    0 => (seg == 1 || seg == 2 || seg == 5) && (4..20).contains(&y),
                    1 => (seg == 0 || seg == 4 || seg == 7) && (5..19).contains(&y),
                    2 => ((seg == 2 || seg == 6) && (3..21).contains(&y)) || (y == 12 && (15..95).contains(&x)),
                    _ => (seg == 3 || seg == 8) && (4..18).contains(&y) || (y == 7 && (20..80).contains(&x)),
                };
                if bar_hit {
                    val = 240.0 * dim_factor + bg_offset;
                }
                // Mild translucent gameplay wave
                let wave = ((x as f32 * 0.08 + y as f32 * 0.15).sin() * 4.0);
                img[y * w + x] = (val + wave).round().clamp(0.0, 255.0) as u8;
            }
        }
        img
    }

    #[test]
    fn test_zncc_4x4_handles_row_shuffle_and_heavy_dimming() {
        let bright: Vec<[u8; TEMPLATE_LEN]> = (0..4)
            .map(|i| extract_sobel_template_64x16(&synthetic_ign_row(i, 1.0, 0.0), 128, 24))
            .collect();

        // Shuffle [0,1,2,3] -> [2,0,3,1] AND heavily dim (0.35x) + shift background (+20)
        let order = [2usize, 0, 3, 1];
        let dimmed_shuffled: Vec<[u8; TEMPLATE_LEN]> = order
            .iter()
            .map(|&orig_idx| {
                extract_sobel_template_64x16(
                    &synthetic_ign_row(orig_idx as u8, 0.35, 20.0),
                    128,
                    24,
                )
            })
            .collect();

        let assignments = match_rows_bipartite_zncc(&dimmed_shuffled, &bright);
        assert_eq!(assignments.len(), 4);
        for a in &assignments {
            assert_eq!(a.identity_index, order[a.row_index]);
            assert!(a.zncc > 0.85, "expected high ZNCC under dimming, got {}", a.zncc);
        }
    }

    #[test]
    fn test_phase1_bootstrap_coverage_gate() {
        let gate = BootstrapGate::new(20, 3, 22, 1_000);
        let mut slots: HashSet<i32> = (3..=11).collect();

        // Partial page 1 (9/20) -> stay in PHASE_1_BOOTSTRAP
        let (p1, r1) = gate.evaluate(&slots, false, 0, 2_000);
        assert_eq!(p1, BootstrapPhase::Phase1Bootstrap);
        assert_eq!(r1, "COLLECTING");

        // All 20 slots seen BUT bottom wall NOT hit yet -> still wait!
        slots.extend(12..=22);
        let (p2, r2) = gate.evaluate(&slots, false, 0, 5_000);
        assert_eq!(p2, BootstrapPhase::Phase1Bootstrap);
        assert_eq!(r2, "COLLECTING");

        // All 20 slots + bottom_wall_hit == true -> commit PHASE_2_LIVE
        let (p3, r3) = gate.evaluate(&slots, true, 0, 6_000);
        assert_eq!(p3, BootstrapPhase::Phase2Live);
        assert_eq!(r3, "FULL_COVERAGE");

        // 2-cycle safety timeout even when 1 slot is missing
        let partial: HashSet<i32> = (3..=21).collect();
        let (p4, r4) = gate.evaluate(&partial, false, 2, 10_000);
        assert_eq!(p4, BootstrapPhase::Phase2Live);
        assert_eq!(r4, "MAX_CYCLES_TIMEOUT");

        // 25s time safety timeout
        let (p5, r5) = gate.evaluate(&partial, false, 1, 26_500);
        assert_eq!(p5, BootstrapPhase::Phase2Live);
        assert_eq!(r5, "TIME_SAFETY_TIMEOUT");
    }
}
