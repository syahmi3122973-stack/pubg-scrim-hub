use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use tokio::sync::RwLock;
use tract_onnx::prelude::*;

use crate::broadcast::vision_preprocess::{TENSOR_H, TENSOR_W};

pub const CLASS_NOISE: usize = 10;
const NUM_LOGITS: usize = 11;

type DigitPlan = Arc<TypedRunnableModel>;

pub struct LoadedOnnxModel {
    pub version_tag: String,
    pub onnx_path: String,
    pub plan: DigitPlan,
}

#[derive(Clone, Default)]
pub struct OnnxDigitEngine {
    inner: Arc<RwLock<Option<Arc<LoadedOnnxModel>>>>,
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
pub struct OnnxEngineStatus {
    pub loaded: bool,
    pub version_tag: String,
    pub onnx_path: String,
}

impl OnnxDigitEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn status(&self) -> OnnxEngineStatus {
        match self.inner.read().await.as_ref() {
            Some(m) => OnnxEngineStatus {
                loaded: true,
                version_tag: m.version_tag.clone(),
                onnx_path: m.onnx_path.clone(),
            },
            None => OnnxEngineStatus {
                loaded: false,
                version_tag: String::new(),
                onnx_path: String::new(),
            },
        }
    }

    pub async fn get_loaded(&self) -> Option<Arc<LoadedOnnxModel>> {
        self.inner.read().await.clone()
    }

    pub async fn hot_reload_from_path(
        &self,
        version_tag: &str,
        onnx_path: &str,
    ) -> Result<OnnxEngineStatus, String> {
        let tag = version_tag.trim().to_string();
        let path_str = onnx_path.trim().to_string();
        let loaded = tokio::task::spawn_blocking(move || load_onnx_plan(&tag, &path_str))
            .await
            .map_err(|e| format!("ONNX load task failed: {e}"))??;
        let arc_model = Arc::new(loaded);
        *self.inner.write().await = Some(Arc::clone(&arc_model));
        Ok(OnnxEngineStatus {
            loaded: true,
            version_tag: arc_model.version_tag.clone(),
            onnx_path: arc_model.onnx_path.clone(),
        })
    }
}

pub fn load_onnx_plan(version_tag: &str, onnx_path: &str) -> Result<LoadedOnnxModel, String> {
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
}
