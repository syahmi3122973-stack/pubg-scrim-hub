/**
 * Engine Testing Beta — Isolated Hybrid Task-Router (Fasa 1 scaffold).
 *
 * Production (`legacy_ocr`) and `rust_onnx` NEVER depend on this module.
 * Planned division of labor:
 *   - Phase 1 IGN text:       RapidOCR (:4178) -> Tesseract fallback
 *   - Kill digits (0..25):    ONNX v3 (primary when conf >= 0.85) <-> Tesseract (tie-breaker/fallback)
 *   - Slot digits (#03..#22): Tesseract + monotonic ascending repair
 *   - Elims circular stamp:   Template / CNN detector (Fasa 3/4)
 *   - Alive 4-bar state:      EMA probability smoother (Fasa 4)
 */

export const BETA_ENGINE_KEY = 'beta_hybrid';

export const BETA_ENGINE_META = {
  id: BETA_ENGINE_KEY,
  label: 'Engine Testing Beta',
  shortLabel: 'Testing Beta',
  subtitle: 'Hybrid Task-Router (ONNX + Tesseract + EMA) · Fasa 1 Duplikasi Selamat',
  onnxPrimaryConf: 0.85,
  onnxRescueConf: 0.88,
};

/**
 * Pure kill-digit router for A/B comparison between Tesseract and ONNX.
 * Returns `{ kills, source, agreed, held }` without mutating Production state.
 */
export function fuseBetaKillDecision({
  tessKills = null,
  tessConf = 0,
  onnxKills = null,
  onnxConf = 0,
} = {}) {
  const hasTess = Number.isFinite(tessKills) && tessKills >= 0;
  const hasOnnx = Number.isFinite(onnxKills) && onnxKills >= 0;

  if (hasTess && hasOnnx && tessKills === onnxKills) {
    return { kills: tessKills, source: 'hybrid_agree', agreed: true, held: false };
  }
  if (hasOnnx && onnxConf >= BETA_ENGINE_META.onnxRescueConf && (!hasTess || tessConf < 60)) {
    return { kills: onnxKills, source: 'onnx_rescue', agreed: false, held: false };
  }
  if (hasOnnx && onnxConf >= BETA_ENGINE_META.onnxPrimaryConf && hasTess && tessConf < 75) {
    return { kills: onnxKills, source: 'onnx_primary', agreed: false, held: false };
  }
  if (hasTess && hasOnnx && tessConf >= 75 && onnxConf >= 75 && tessKills !== onnxKills) {
    return { kills: tessKills, source: 'hybrid_conflict_hold', agreed: false, held: true };
  }
  if (hasTess) {
    return { kills: tessKills, source: 'tess_fallback', agreed: false, held: false };
  }
  if (hasOnnx && onnxConf >= 0.7) {
    return { kills: onnxKills, source: 'onnx_only', agreed: false, held: false };
  }
  return { kills: null, source: 'abstain', agreed: false, held: true };
}

/**
 * Lightweight EMA probability smoother (Kalman-lite) for per-row alive/dead stability.
 */
export function stepBetaAliveEma(prevProb = 1, rowLuma = 200, bgLuma = 20, alpha = 0.45) {
  const delta = rowLuma - bgLuma;
  const instProb =
    rowLuma >= 185 && delta >= 100
      ? 1.0
      : rowLuma >= 150 && delta >= 72
      ? 0.85
      : rowLuma <= 125 || delta <= 52
      ? 0.0
      : 0.5;
  return Number((prevProb * (1 - alpha) + instProb * alpha).toFixed(3));
}
