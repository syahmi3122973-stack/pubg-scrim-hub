use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;
use tract_onnx::prelude::*;

use crate::broadcast::vision_preprocess::{
    build_continuous_tensor_16x24, BoxBounds, TENSOR_H, TENSOR_W,
};

pub const CLASS_NOISE: usize = 10;
const NUM_LOGITS: usize = 11;

type DigitPlan = Arc<TypedRunnableModel>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ModelDomain {
    #[serde(rename = "SPECTATOR_3X3")]
    Spectator3x3,
    #[serde(rename = "RESULT_GOLD")]
    ResultGold,
}

impl ModelDomain {
    pub fn as_str(&self) -> &'static str {
        match self {
            ModelDomain::Spectator3x3 => "SPECTATOR_3X3",
            ModelDomain::ResultGold => "RESULT_GOLD",
        }
    }

    pub fn from_opt_str(raw: Option<&str>) -> Self {
        match raw.map(|s| s.trim().to_ascii_uppercase()).as_deref() {
            Some("RESULT_GOLD") | Some("RESULT") => ModelDomain::ResultGold,
            _ => ModelDomain::Spectator3x3,
        }
    }
}

pub struct LoadedOnnxModel {
    pub version_tag: String,
    pub onnx_path: String,
    #[allow(dead_code)]
    pub domain: ModelDomain,
    pub plan: DigitPlan,
}

#[derive(Clone, Default)]
pub struct OnnxDigitEngine {
    inner: Arc<RwLock<HashMap<ModelDomain, Arc<LoadedOnnxModel>>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DigitCandidate {
    pub top1_class: usize,
    pub top1_prob: f32,
    pub top2_class: usize,
    pub top2_prob: f32,
}

#[derive(Debug, Clone)]
pub enum DigitGateOutcome {
    Accepted(usize, DigitCandidate),
    #[allow(dead_code)]
    Noise(DigitCandidate),
    Rejected {
        reason: String,
        cand: DigitCandidate,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DomainModelStatus {
    pub loaded: bool,
    pub version_tag: String,
    pub onnx_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnnxEngineStatus {
    pub loaded: bool,
    pub version_tag: String,
    pub onnx_path: String,
    pub domains: HashMap<String, DomainModelStatus>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KillBatchPrediction {
    pub kills: Option<u8>,
    pub conf: f32,
}

fn resize_luma_to_tensor(luma: &[u8], w: usize, h: usize) -> Vec<f32> {
    let mut tensor = vec![0.0f32; TENSOR_H * TENSOR_W];
    if w == 0 || h == 0 || luma.len() < w * h {
        return tensor;
    }
    for ty in 0..TENSOR_H {
        let sy = (ty as f32 + 0.5) * (h as f32 / TENSOR_H as f32) - 0.5;
        let y0 = sy.floor().clamp(0.0, (h - 1) as f32) as usize;
        let y1 = (y0 + 1).min(h - 1);
        let fy = (sy - y0 as f32).clamp(0.0, 1.0);
        for tx in 0..TENSOR_W {
            let sx = (tx as f32 + 0.5) * (w as f32 / TENSOR_W as f32) - 0.5;
            let x0 = sx.floor().clamp(0.0, (w - 1) as f32) as usize;
            let x1 = (x0 + 1).min(w - 1);
            let fx = (sx - x0 as f32).clamp(0.0, 1.0);
            let p00 = luma[y0 * w + x0] as f32;
            let p10 = luma[y0 * w + x1] as f32;
            let p01 = luma[y1 * w + x0] as f32;
            let p11 = luma[y1 * w + x1] as f32;
            let top = p00 + (p10 - p00) * fx;
            let bot = p01 + (p11 - p01) * fx;
            tensor[ty * TENSOR_W + tx] = ((top + (bot - top) * fy) / 255.0).clamp(0.0, 1.0);
        }
    }
    tensor
}

fn crop_luma_subrect(luma: &[u8], w: usize, h: usize, x0: usize, x1: usize) -> (Vec<u8>, usize) {
    let cw = x1.saturating_sub(x0).max(1);
    let mut out = vec![0u8; cw * h];
    for y in 0..h {
        for x in 0..cw {
            out[y * cw + x] = luma[y * w + (x0 + x).min(w - 1)];
        }
    }
    (out, cw)
}

pub fn decode_kill_batch_packet(payload: &[u8]) -> Result<Vec<(u8, u8, usize, usize, &[u8])>, String> {
    if payload.is_empty() {
        return Err("Binary kill-batch kosong".to_string());
    }
    let count = payload[0] as usize;
    let mut pos = 1usize;
    let mut items = Vec::with_capacity(count.min(96));
    for _ in 0..count {
        if pos + 6 > payload.len() {
            return Err("Header binary kill-batch terpotong".to_string());
        }
        let slot = payload[pos];
        let row = payload[pos + 1];
        let w = u16::from_le_bytes([payload[pos + 2], payload[pos + 3]]) as usize;
        let h = u16::from_le_bytes([payload[pos + 4], payload[pos + 5]]) as usize;
        pos += 6;
        let byte_len = w
            .checked_mul(h)
            .ok_or_else(|| "Dimensi kill-batch overflow".to_string())?;
        if w == 0 || h == 0 || w > 512 || h > 256 || pos + byte_len > payload.len() {
            return Err("Data piksel kill-batch tidak sah/terpotong".to_string());
        }
        items.push((slot, row, w, h, &payload[pos..pos + byte_len]));
        pos += byte_len;
    }
    Ok(items)
}

impl OnnxDigitEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn infer_kill_batch_binary(
        &self,
        payload: &[u8],
    ) -> Result<HashMap<String, KillBatchPrediction>, String> {
        let model = {
            let guard = self.inner.read().await;
            guard
                .get(&ModelDomain::Spectator3x3)
                .cloned()
                .ok_or_else(|| "Model SPECTATOR_3X3 belum dimuatkan".to_string())?
        };
        let parsed = decode_kill_batch_packet(payload)?;
        let mut out = HashMap::with_capacity(parsed.len());
        for (slot, row, w, h, luma) in parsed {
            let key = format!("{slot}:{row}");
            let single_t = resize_luma_to_tensor(luma, w, h);
            let single_res = infer_digit_tensor(&model, &single_t, 0.55, 0.08)?;
            let mut best: KillBatchPrediction = match single_res {
                DigitGateOutcome::Accepted(cls, c) if cls <= 9 => KillBatchPrediction {
                    kills: Some(cls as u8),
                    conf: c.top1_prob,
                },
                DigitGateOutcome::Noise(c) => KillBatchPrediction {
                    kills: None,
                    conf: c.top1_prob,
                },
                DigitGateOutcome::Rejected { cand, .. } => KillBatchPrediction {
                    kills: if cand.top1_class <= 9 {
                        Some(cand.top1_class as u8)
                    } else {
                        None
                    },
                    conf: cand.top1_prob,
                },
                _ => KillBatchPrediction {
                    kills: None,
                    conf: 0.0,
                },
            };

            // Wide crop (> 0.85 aspect): try midpoint 2-digit split (e.g., 10, 11, 12, 21)
            if (w as f32) / (h as f32) > 0.85 && w >= 8 {
                let mid = w / 2;
                let (left_b, lw) = crop_luma_subrect(luma, w, h, 0, mid);
                let (right_b, rw) = crop_luma_subrect(luma, w, h, mid, w);
                let lt = resize_luma_to_tensor(&left_b, lw, h);
                let rt = resize_luma_to_tensor(&right_b, rw, h);
                if let (Ok(lr), Ok(rr)) = (
                    infer_digit_tensor(&model, &lt, 0.55, 0.08),
                    infer_digit_tensor(&model, &rt, 0.55, 0.08),
                ) {
                    if let (
                        DigitGateOutcome::Accepted(d1, c1),
                        DigitGateOutcome::Accepted(d2, c2),
                    ) = (lr, rr)
                    {
                        if d1 >= 1 && d1 <= 4 && d2 <= 9 {
                            let combined_conf = c1.top1_prob.min(c2.top1_prob);
                            if combined_conf >= best.conf * 0.9 || best.kills.is_none() {
                                best = KillBatchPrediction {
                                    kills: Some((d1 * 10 + d2) as u8),
                                    conf: combined_conf,
                                };
                            }
                        }
                    }
                }
            }
            out.insert(key, best);
        }
        Ok(out)
    }

    pub async fn status(&self) -> OnnxEngineStatus {
        let guard = self.inner.read().await;
        let mut domains = HashMap::new();
        for dom in [ModelDomain::Spectator3x3, ModelDomain::ResultGold] {
            let st = match guard.get(&dom) {
                Some(m) => DomainModelStatus {
                    loaded: true,
                    version_tag: m.version_tag.clone(),
                    onnx_path: m.onnx_path.clone(),
                },
                None => DomainModelStatus {
                    loaded: false,
                    version_tag: String::new(),
                    onnx_path: String::new(),
                },
            };
            domains.insert(dom.as_str().to_string(), st);
        }
        let spec = domains
            .get(ModelDomain::Spectator3x3.as_str())
            .cloned()
            .unwrap_or(DomainModelStatus {
                loaded: false,
                version_tag: String::new(),
                onnx_path: String::new(),
            });
        OnnxEngineStatus {
            loaded: spec.loaded,
            version_tag: spec.version_tag,
            onnx_path: spec.onnx_path,
            domains,
        }
    }

    pub async fn get_loaded(&self) -> Option<Arc<LoadedOnnxModel>> {
        self.get_loaded_domain(ModelDomain::Spectator3x3).await
    }

    pub async fn get_loaded_domain(&self, domain: ModelDomain) -> Option<Arc<LoadedOnnxModel>> {
        self.inner.read().await.get(&domain).cloned()
    }

    #[allow(dead_code)]
    pub async fn hot_reload_from_path(
        &self,
        version_tag: &str,
        onnx_path: &str,
    ) -> Result<OnnxEngineStatus, String> {
        self.hot_reload_domain(ModelDomain::Spectator3x3, version_tag, onnx_path)
            .await
    }

    pub async fn hot_reload_domain(
        &self,
        domain: ModelDomain,
        version_tag: &str,
        onnx_path: &str,
    ) -> Result<OnnxEngineStatus, String> {
        let tag = version_tag.trim().to_string();
        let path_str = onnx_path.trim().to_string();
        let loaded = tokio::task::spawn_blocking(move || load_onnx_plan_for_domain(domain, &tag, &path_str))
            .await
            .map_err(|e| format!("ONNX load task failed: {e}"))??;
        let arc_model = Arc::new(loaded);
        self.inner.write().await.insert(domain, arc_model);
        Ok(self.status().await)
    }
}

#[allow(dead_code)]
pub fn load_onnx_plan(version_tag: &str, onnx_path: &str) -> Result<LoadedOnnxModel, String> {
    load_onnx_plan_for_domain(ModelDomain::Spectator3x3, version_tag, onnx_path)
}

pub fn load_onnx_plan_for_domain(
    domain: ModelDomain,
    version_tag: &str,
    onnx_path: &str,
) -> Result<LoadedOnnxModel, String> {
    let p = Path::new(onnx_path);
    if !p.is_file() {
        return Err(format!("Fail model ONNX tidak ditemui: {}", p.display()));
    }
    let model = tract_onnx::onnx()
        .model_for_path(p)
        .map_err(|e| format!("Gagal baca ONNX {}: {e}", p.display()))?
        .with_input_fact(
            0,
            InferenceFact::dt_shape(f32::datum_type(), tvec!(1, 1, TENSOR_H, TENSOR_W)),
        )
        .map_err(|e| format!("Gagal tetapkan kontrak input [1,1,24,16]: {e}"))?
        .into_optimized()
        .map_err(|e| format!("Gagal optimumkan graf ONNX: {e}"))?
        .into_runnable()
        .map_err(|e| format!("Gagal sediakan pelan inferens tract-onnx: {e}"))?;

    Ok(LoadedOnnxModel {
        version_tag: version_tag.to_string(),
        onnx_path: onnx_path.to_string(),
        domain,
        plan: model,
    })
}

pub fn softmax_top2(logits: &[f32]) -> Result<DigitCandidate, String> {
    if logits.len() < NUM_LOGITS {
        return Err(format!(
            "Bilangan logits model ({}) kurang daripada 11 kelas.",
            logits.len()
        ));
    }
    let slice = &logits[..NUM_LOGITS];
    let max_l = slice.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let mut exps = [0.0f32; NUM_LOGITS];
    let mut sum_exp = 0.0f32;
    for (i, &val) in slice.iter().enumerate() {
        let e = (val - max_l).exp();
        exps[i] = e;
        sum_exp += e;
    }
    let inv_sum = if sum_exp > 0.0 { 1.0 / sum_exp } else { 1.0 };

    let mut top1_c = 0usize;
    let mut top1_p = -1.0f32;
    let mut top2_c = 0usize;
    let mut top2_p = -1.0f32;
    for (i, &e) in exps.iter().enumerate() {
        let prob = e * inv_sum;
        if prob > top1_p {
            top2_p = top1_p;
            top2_c = top1_c;
            top1_p = prob;
            top1_c = i;
        } else if prob > top2_p {
            top2_p = prob;
            top2_c = i;
        }
    }

    Ok(DigitCandidate {
        top1_class: top1_c,
        top1_prob: top1_p,
        top2_class: top2_c,
        top2_prob: top2_p.max(0.0),
    })
}

pub fn evaluate_digit_gate(
    cand: DigitCandidate,
    min_confidence: f32,
    min_margin: f32,
) -> DigitGateOutcome {
    if cand.top1_class == CLASS_NOISE {
        return DigitGateOutcome::Noise(cand);
    }
    let margin = cand.top1_prob - cand.top2_prob;
    if cand.top1_prob < min_confidence {
        return DigitGateOutcome::Rejected {
            reason: format!(
                "LOW_CONFIDENCE ({:.2} < {:.2})",
                cand.top1_prob, min_confidence
            ),
            cand,
        };
    }
    if margin < min_margin {
        return DigitGateOutcome::Rejected {
            reason: format!("LOW_MARGIN ({:.2} < {:.2})", margin, min_margin),
            cand,
        };
    }
    DigitGateOutcome::Accepted(cand.top1_class, cand)
}

pub fn infer_digit_tensor(
    model: &LoadedOnnxModel,
    tensor_384: &[f32],
    min_confidence: f32,
    min_margin: f32,
) -> Result<DigitGateOutcome, String> {
    if tensor_384.len() != TENSOR_H * TENSOR_W {
        return Err(format!(
            "Panjang tensor tidak sah ({} vs {})",
            tensor_384.len(),
            TENSOR_H * TENSOR_W
        ));
    }
    let input = Tensor::from_shape(&[1, 1, TENSOR_H, TENSOR_W], tensor_384)
        .map_err(|e| format!("Gagal bentuk tensor input: {e}"))?;
    let outputs = model
        .plan
        .run(tvec!(input.into()))
        .map_err(|e| format!("Inferens ONNX gagal: {e}"))?;
    let view = outputs[0]
        .to_plain_array_view::<f32>()
        .map_err(|e| format!("Output logits bukan f32: {e}"))?;
    let logits: Vec<f32> = view.iter().copied().collect();
    let cand = softmax_top2(&logits)?;
    Ok(evaluate_digit_gate(cand, min_confidence, min_margin))
}

#[derive(Debug, Clone)]
pub enum MultiDigitOutcome {
    Empty,
    Value(u32, DigitCandidate),
    Rejected {
        reason: String,
        cand: DigitCandidate,
        crop_png_base64: String,
    },
}

pub fn infer_number_from_tensors(
    model: &LoadedOnnxModel,
    crops: &[(Vec<f32>, String)], // (tensor_384, raw_png_base64)
    min_confidence: f32,
    min_margin: f32,
) -> Result<MultiDigitOutcome, String> {
    let mut digits = Vec::new();
    let mut min_prob_cand: Option<DigitCandidate> = None;

    for (tensor, png_b64) in crops {
        match infer_digit_tensor(model, tensor, min_confidence, min_margin)? {
            DigitGateOutcome::Noise(_) => continue,
            DigitGateOutcome::Rejected { reason, cand } => {
                return Ok(MultiDigitOutcome::Rejected {
                    reason,
                    cand,
                    crop_png_base64: png_b64.clone(),
                });
            }
            DigitGateOutcome::Accepted(d, cand) => {
                if d <= 9 {
                    digits.push(d as u32);
                    if min_prob_cand
                        .as_ref()
                        .is_none_or(|c| cand.top1_prob < c.top1_prob)
                    {
                        min_prob_cand = Some(cand);
                    }
                }
            }
        }
    }

    if digits.is_empty() {
        return Ok(MultiDigitOutcome::Empty);
    }
    let mut val = 0u32;
    for d in digits {
        val = val.saturating_mul(10).saturating_add(d);
    }
    Ok(MultiDigitOutcome::Value(
        val,
        min_prob_cand.unwrap_or(DigitCandidate {
            top1_class: 0,
            top1_prob: 1.0,
            top2_class: 0,
            top2_prob: 0.0,
        }),
    ))
}

/// Evaluates kill-strip digits with an aspect-ratio midpoint split fallback:
/// when a single blob carries `split_alt_tensors` (`w / h > 0.85`), compares combined
/// 2-digit ONNX confidence against the unsplit single-digit read.
pub fn infer_number_with_split_fallback(
    model: &LoadedOnnxModel,
    crops: &[(Vec<f32>, String, Option<[Vec<f32>; 2]>)],
    min_confidence: f32,
    min_margin: f32,
) -> Result<MultiDigitOutcome, String> {
    let mut digits = Vec::new();
    let mut min_prob_cand: Option<DigitCandidate> = None;

    for (tensor, png_b64, split_alt) in crops {
        let single_res = infer_digit_tensor(model, tensor, min_confidence, min_margin)?;
        let mut chosen_pair: Option<[(usize, DigitCandidate); 2]> = None;

        if let Some([left_t, right_t]) = split_alt {
            let l_res = infer_digit_tensor(model, left_t, min_confidence, min_margin)?;
            let r_res = infer_digit_tensor(model, right_t, min_confidence, min_margin)?;
            if let (DigitGateOutcome::Accepted(ld, lc), DigitGateOutcome::Accepted(rd, rc)) =
                (l_res, r_res)
            {
                let split_score = lc.top1_prob.min(rc.top1_prob);
                let single_score = match &single_res {
                    DigitGateOutcome::Accepted(_, c) => c.top1_prob,
                    _ => 0.0,
                };
                if ld <= 9 && rd <= 9 && split_score > single_score {
                    chosen_pair = Some([(ld, lc), (rd, rc)]);
                }
            }
        }

        if let Some([(ld, lc), (rd, rc)]) = chosen_pair {
            digits.push(ld as u32);
            digits.push(rd as u32);
            for cand in [lc, rc] {
                if min_prob_cand
                    .as_ref()
                    .is_none_or(|c| cand.top1_prob < c.top1_prob)
                {
                    min_prob_cand = Some(cand);
                }
            }
            continue;
        }

        match single_res {
            DigitGateOutcome::Noise(_) => continue,
            DigitGateOutcome::Rejected { reason, cand } => {
                return Ok(MultiDigitOutcome::Rejected {
                    reason,
                    cand,
                    crop_png_base64: png_b64.clone(),
                });
            }
            DigitGateOutcome::Accepted(d, cand) => {
                if d <= 9 {
                    digits.push(d as u32);
                    if min_prob_cand
                        .as_ref()
                        .is_none_or(|c| cand.top1_prob < c.top1_prob)
                    {
                        min_prob_cand = Some(cand);
                    }
                }
            }
        }
    }

    if digits.is_empty() {
        return Ok(MultiDigitOutcome::Empty);
    }
    let mut val = 0u32;
    for d in digits {
        val = val.saturating_mul(10).saturating_add(d);
    }
    Ok(MultiDigitOutcome::Value(
        val,
        min_prob_cand.unwrap_or(DigitCandidate {
            top1_class: 0,
            top1_prob: 1.0,
            top2_class: 0,
            top2_prob: 0.0,
        }),
    ))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultCropInference {
    pub value: Option<u32>,
    pub confidence: f32,
    pub digits_detected: usize,
    pub model_tag: String,
    pub domain: String,
    pub rejected_reason: Option<String>,
}

/// Decodes a base64 PNG/JPEG Result rank/kill strip crop, isolates 1..N digits via vertical
/// projection, normalizes each to `NCHW [1, 1, 24, 16]`, and runs `RESULT_GOLD` ONNX inference.
pub fn infer_result_crop_base64(
    model: &LoadedOnnxModel,
    image_base64: &str,
    min_confidence: f32,
    min_margin: f32,
) -> Result<ResultCropInference, String> {
    let clean_b64 = image_base64
        .trim()
        .split_once(',')
        .map(|(_, rest)| rest)
        .unwrap_or_else(|| image_base64.trim());
    let bytes = BASE64_STD
        .decode(clean_b64)
        .map_err(|e| format!("Base64 crop Result tidak sah: {e}"))?;
    let dyn_img = image::load_from_memory(&bytes)
        .map_err(|e| format!("Gagal nyahkod imej crop Result: {e}"))?;
    let rgba = dyn_img.to_rgba8();
    let w = rgba.width() as usize;
    let h = rgba.height() as usize;
    if w < 4 || h < 6 {
        return Ok(ResultCropInference {
            value: None,
            confidence: 0.0,
            digits_detected: 0,
            model_tag: model.version_tag.clone(),
            domain: model.domain.as_str().to_string(),
            rejected_reason: Some("CROP_TOO_SMALL".to_string()),
        });
    }

    let mut lumas = vec![0.0f32; w * h];
    let mut sorted = Vec::with_capacity(w * h);
    for y in 0..h {
        for x in 0..w {
            let p = rgba.get_pixel(x as u32, y as u32);
            let lv = 0.299 * (p[0] as f32) + 0.587 * (p[1] as f32) + 0.114 * (p[2] as f32);
            lumas[y * w + x] = lv;
            sorted.push(lv);
        }
    }
    sorted.sort_by(|a, b| a.total_cmp(b));
    let bg = sorted[(sorted.len().saturating_sub(1) as f32 * 0.25).round() as usize];
    let mx = sorted[(sorted.len().saturating_sub(1) as f32 * 0.99).round() as usize];
    if mx - bg < 14.0 {
        return Ok(ResultCropInference {
            value: None,
            confidence: 0.0,
            digits_detected: 0,
            model_tag: model.version_tag.clone(),
            domain: model.domain.as_str().to_string(),
            rejected_reason: Some("LOW_CONTRAST".to_string()),
        });
    }

    let thresh = bg + (mx - bg) * 0.48;
    let mut active = vec![false; w];
    for x in 0..w {
        let mut fg = 0usize;
        for y in 0..h {
            if lumas[y * w + x] >= thresh {
                fg += 1;
            }
        }
        if fg >= 2 {
            active[x] = true;
        }
    }
    let mut spans = Vec::new();
    let mut in_run = false;
    let mut start = 0usize;
    for (x, &on) in active.iter().enumerate() {
        if on && !in_run {
            in_run = true;
            start = x;
        } else if !on && in_run {
            in_run = false;
            if x - start >= 2 {
                spans.push((start, x));
            }
        }
    }
    if in_run && w - start >= 2 {
        spans.push((start, w));
    }

    let mut inputs: Vec<(Vec<f32>, String)> = Vec::new();
    for (x0, x1) in spans {
        let mut y_min = h;
        let mut y_max = 0usize;
        for y in 0..h {
            for x in x0..x1 {
                if lumas[y * w + x] >= thresh {
                    y_min = y_min.min(y);
                    y_max = y_max.max(y + 1);
                }
            }
        }
        if y_max <= y_min + 2 {
            continue;
        }
        let bounds = BoxBounds {
            x0: x0.saturating_sub(1) as u32,
            y0: y_min.saturating_sub(1) as u32,
            x1: (x1 + 1).min(w) as u32,
            y1: (y_max + 1).min(h) as u32,
        };
        let tensor = build_continuous_tensor_16x24(&rgba, bounds, false, bg, mx);
        inputs.push((tensor, String::new()));
    }

    let digits_detected = inputs.len();
    if inputs.is_empty() {
        return Ok(ResultCropInference {
            value: None,
            confidence: 0.0,
            digits_detected: 0,
            model_tag: model.version_tag.clone(),
            domain: model.domain.as_str().to_string(),
            rejected_reason: Some("NO_DIGITS".to_string()),
        });
    }

    match infer_number_from_tensors(model, &inputs, min_confidence, min_margin)? {
        MultiDigitOutcome::Value(v, c) => Ok(ResultCropInference {
            value: Some(v),
            confidence: c.top1_prob,
            digits_detected,
            model_tag: model.version_tag.clone(),
            domain: model.domain.as_str().to_string(),
            rejected_reason: None,
        }),
        MultiDigitOutcome::Rejected { reason, cand, .. } => Ok(ResultCropInference {
            value: None,
            confidence: cand.top1_prob,
            digits_detected,
            model_tag: model.version_tag.clone(),
            domain: model.domain.as_str().to_string(),
            rejected_reason: Some(reason),
        }),
        MultiDigitOutcome::Empty => Ok(ResultCropInference {
            value: None,
            confidence: 0.0,
            digits_detected,
            model_tag: model.version_tag.clone(),
            domain: model.domain.as_str().to_string(),
            rejected_reason: Some("NOISE_ONLY".to_string()),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn confidence_and_margin_gate_rejects_noise_and_ambiguity() {
        let mut logits_noise = [-2.0f32; 11];
        logits_noise[10] = 6.0;
        let c_noise = softmax_top2(&logits_noise).unwrap();
        assert!(matches!(
            evaluate_digit_gate(c_noise, 0.85, 0.15),
            DigitGateOutcome::Noise(_)
        ));

        let mut logits_ambig = [-2.0f32; 11];
        logits_ambig[3] = 2.1;
        logits_ambig[8] = 1.95;
        let c_ambig = softmax_top2(&logits_ambig).unwrap();
        assert!(matches!(
            evaluate_digit_gate(c_ambig, 0.85, 0.15),
            DigitGateOutcome::Rejected { .. }
        ));

        let mut logits_clear = [-3.0f32; 11];
        logits_clear[7] = 5.0;
        let c_clear = softmax_top2(&logits_clear).unwrap();
        assert!(matches!(
            evaluate_digit_gate(c_clear, 0.85, 0.15),
            DigitGateOutcome::Accepted(7, _)
        ));
    }

    #[tokio::test]
    async fn dual_domain_hot_reload_loads_both_models_when_present() {
        let spec_path = r"..\ml-trainer\output\pubg_digits_v2.onnx";
        let res_path = r"..\ml-trainer\output\pubg_digits_result_v1.onnx";
        if !Path::new(spec_path).is_file() || !Path::new(res_path).is_file() {
            return;
        }
        let engine = OnnxDigitEngine::new();
        engine
            .hot_reload_domain(ModelDomain::Spectator3x3, "v2-real", spec_path)
            .await
            .expect("tract-onnx loads SPECTATOR_3X3");
        let st = engine
            .hot_reload_domain(ModelDomain::ResultGold, "result-v1", res_path)
            .await
            .expect("tract-onnx loads RESULT_GOLD");

        assert!(st.domains["SPECTATOR_3X3"].loaded);
        assert_eq!(st.domains["SPECTATOR_3X3"].version_tag, "v2-real");
        assert!(st.domains["RESULT_GOLD"].loaded);
        assert_eq!(st.domains["RESULT_GOLD"].version_tag, "result-v1");

        let spec_m = engine.get_loaded_domain(ModelDomain::Spectator3x3).await.unwrap();
        let res_m = engine.get_loaded_domain(ModelDomain::ResultGold).await.unwrap();
        let dummy = vec![0.0f32; TENSOR_H * TENSOR_W];
        let _ = infer_digit_tensor(&spec_m, &dummy, 0.85, 0.15).expect("spec dummy runs");
        let _ = infer_digit_tensor(&res_m, &dummy, 0.85, 0.15).expect("result dummy runs");
    }

    #[test]
    fn test_kill_batch_binary_decode_and_bounds() {
        let mut pkt = vec![2u8];
        // item 1: slot 3, row 1, 2x3 = 6 bytes
        pkt.extend_from_slice(&[3u8, 1u8, 2u8, 0u8, 3u8, 0u8]);
        pkt.extend_from_slice(&[10, 20, 30, 40, 50, 60]);
        // item 2: slot 19, row 0, 2x2 = 4 bytes
        pkt.extend_from_slice(&[19u8, 0u8, 2u8, 0u8, 2u8, 0u8]);
        pkt.extend_from_slice(&[1, 2, 3, 4]);
        let decoded = decode_kill_batch_packet(&pkt).expect("valid packet");
        assert_eq!(decoded.len(), 2);
        assert_eq!((decoded[0].0, decoded[0].1, decoded[0].2, decoded[0].3), (3, 1, 2, 3));
        assert_eq!(decoded[0].4.len(), 6);
        assert_eq!((decoded[1].0, decoded[1].1, decoded[1].2, decoded[1].3), (19, 0, 2, 2));
        // truncated fails cleanly
        assert!(decode_kill_batch_packet(&pkt[..pkt.len() - 2]).is_err());
        assert!(decode_kill_batch_packet(&[]).is_err());
    }
}
