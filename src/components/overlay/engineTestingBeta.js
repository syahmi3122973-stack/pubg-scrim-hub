/**
 * Engine Testing Beta — Isolated Hybrid Task-Router (Phase 4 active).
 *
 * Production (`legacy_ocr`) and `rust_onnx` NEVER depend on this module.
 * Division of labor when `engineSource === 'beta_hybrid'`:
 *   - Phase 1 IGN text:       RapidOCR (:4178) -> Tesseract fallback
 *   - Kill digits (0..25):    ONNX (primary when conf >= 0.85) <-> Tesseract (tie-breaker/fallback)
 *   - Slot digits (#03..#22): Tesseract + monotonic ascending repair
 *   - Elims circular stamp:   16x16 linear luma+|dx|+edgeRatio+sat95 detector (5-fold CV: TP 49/53, TN 228/236)
 *   - Alive 4-bar state:      EMA probability smoother
 */

import { ELIMS_DETECTOR_V1 } from './elimsDetectorWeights';

export const BETA_ENGINE_KEY = 'beta_hybrid';

export const BETA_ENGINE_META = {
  id: BETA_ENGINE_KEY,
  label: 'Engine Testing Beta',
  shortLabel: 'Testing Beta',
  subtitle: 'Hybrid Task-Router (ONNX + Tesseract + Elims ML + EMA) · Fasa 4 Aktif',
  onnxPrimaryConf: 0.85,
  onnxRescueConf: 0.88,
  elimsThreshold: ELIMS_DETECTOR_V1.threshold || 0.65,
};

let cachedElimsCanvas = null;
let cachedElimsCtx = null;
const _gray = new Float32Array(256);
const _gx = new Float32Array(256);
const _sat = new Float32Array(256);

function getElimsCanvas() {
  if (typeof document === 'undefined') return null;
  if (!cachedElimsCanvas) {
    cachedElimsCanvas = document.createElement('canvas');
    cachedElimsCanvas.width = 16;
    cachedElimsCanvas.height = 16;
    cachedElimsCtx = cachedElimsCanvas.getContext('2d', { willReadFrequently: true });
    if (cachedElimsCtx) cachedElimsCtx.imageSmoothingEnabled = true;
  }
  return cachedElimsCtx;
}

/**
 * Scores the bottom-left circular "Elims" stamp ROI using the 4KB L2 linear detector.
 * Returns `{ prob: 0..1, detected: boolean } | null` if canvas context/rect unavailable.
 */
export function scoreElimsBadgeBeta(srcCtx, cardRect) {
  if (!srcCtx || !cardRect || !(cardRect.w > 20) || !(cardRect.h > 20)) return null;
  const dstCtx = getElimsCanvas();
  if (!dstCtx) return null;

  const rx = Math.max(0, Math.round(cardRect.x));
  const ry = Math.max(0, Math.round(cardRect.y + cardRect.h * 0.56));
  const rw = Math.max(8, Math.round(cardRect.w * 0.16));
  const rh = Math.max(8, Math.round(cardRect.h * 0.4));

  try {
    dstCtx.clearRect(0, 0, 16, 16);
    dstCtx.drawImage(srcCtx.canvas, rx, ry, rw, rh, 0, 0, 16, 16);
    const data = dstCtx.getImageData(0, 0, 16, 16).data;

    let gSum = 0;
    for (let i = 0; i < 256; i += 1) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      _gray[i] = l;
      gSum += l;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      _sat[i] = maxC > 0 ? ((maxC - minC) / maxC) * 255 : 0;
    }

    const gMean = gSum / 256;
    let gVar = 0;
    let gxSum = 0;
    let gySum = 0;
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const i = y * 16 + x;
        const dg = _gray[i] - gMean;
        gVar += dg * dg;
        const dx = x > 0 ? Math.abs(_gray[i] - _gray[i - 1]) : 0;
        const dy = y > 0 ? Math.abs(_gray[i] - _gray[i - 16]) : 0;
        _gx[i] = dx;
        gxSum += dx;
        gySum += dy;
      }
    }
    const gStd = Math.max(Math.sqrt(gVar / 256), 4.0);
    const gxMean = gxSum / 256;
    let gxVar = 0;
    for (let i = 0; i < 256; i += 1) {
      const dx = _gx[i] - gxMean;
      gxVar += dx * dx;
    }
    const gxStd = Math.max(Math.sqrt(gxVar / 256), 2.0);
    const edgeRatio = gxSum / Math.max(gySum, 1e-3);

    const satSorted = Array.from(_sat).sort((a, b) => a - b);
    const sat95 = satSorted[Math.min(255, Math.round(255 * 0.95))] / 255;

    const { weights, bias } = ELIMS_DETECTOR_V1;
    let logit = bias;
    for (let i = 0; i < 256; i += 1) {
      logit += weights[i] * ((_gray[i] - gMean) / gStd);
      logit += weights[256 + i] * ((_gx[i] - gxMean) / gxStd);
    }
    logit += weights[512] * edgeRatio + weights[513] * sat95;
    const prob = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, logit))));
    return {
      prob: Number(prob.toFixed(3)),
      detected: prob >= BETA_ENGINE_META.elimsThreshold,
    };
  } catch {
    return null;
  }
}

/**
 * Pure kill-digit router for A/B comparison between Tesseract and ONNX.
 * `tessConf` is 0..100, `onnxConf` is 0..1.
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
  // Never let a single ONNX read silently wipe a real Tesseract kill down to 0 (e.g. 11->0, 3->0, 1->0)
  // unless Tesseract is genuinely unreadable (< 40%) AND ONNX is overwhelmingly confident (>= 96%).
  const blocksZeroWipe = hasTess && tessKills >= 1 && onnxKills === 0 && !(tessConf < 40 && onnxConf >= 0.96);
  // High-confidence ONNX (>=90%) on a non-zero digit overrides Tesseract heuristics both up and down (e.g. struct:6 vs ONNX 1 @ 98%)
  if (hasOnnx && !blocksZeroWipe && onnxKills >= 1 && onnxConf >= 0.9) {
    return { kills: onnxKills, source: 'onnx_primary', agreed: false, held: false };
  }
  if (hasOnnx && onnxConf >= BETA_ENGINE_META.onnxRescueConf && (!hasTess || (tessConf < 60 && !blocksZeroWipe))) {
    return { kills: onnxKills, source: 'onnx_rescue', agreed: false, held: false };
  }
  if (hasOnnx && onnxConf >= BETA_ENGINE_META.onnxPrimaryConf && hasTess && tessConf < 75 && !blocksZeroWipe) {
    return { kills: onnxKills, source: 'onnx_primary', agreed: false, held: false };
  }
  if (blocksZeroWipe) {
    return { kills: tessKills, source: 'tess_hold_no_zero_wipe', agreed: false, held: true };
  }
  if (hasTess && hasOnnx && tessConf >= 75 && onnxConf >= 0.75 && tessKills !== onnxKills) {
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

/**
 * Beta-only post-processor executed on a single occupied card BEFORE commit.
 * Mutates only the Beta scan result copy — Production (`legacy_ocr`) never calls this.
 */
export function applyBetaCardPostProcess(card, srcCtx, onnxMap = {}, emaStateMap = null) {
  if (!card || !card.isOccupied || !card.slot) return null;
  const slotNum = Number(card.slot);
  const rect = card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null);
  const notes = [];

  // 1) Circular "Elims" linear ML stamp check (crushes gutters & colored slot false positives)
  const elimsRes = scoreElimsBadgeBeta(srcCtx, rect);
  let elimsVetoed = false;
  if (elimsRes) {
    const prevElims = Boolean(card.hasElimsBadge);
    const cardMaxRowLuma = Array.isArray(card.rowMaxLumas) && card.rowMaxLumas.length > 0
      ? Math.max(...card.rowMaxLumas.map((n) => Number(n) || 0))
      : Number(card.p98IgnLuma ?? 255);
    if (prevElims && !elimsRes.detected && Number(card.p98IgnLuma ?? 0) >= 135) {
      card.hasElimsBadge = false;
      card.isEliminated = false;
      card.mlElimsConfirmed = false;
      elimsVetoed = true;
      notes.push(`elims_veto:${elimsRes.prob}`);
    } else if (
      elimsRes.detected &&
      elimsRes.prob >= 0.9 &&
      Boolean(card.isDimmed) &&
      Number(card.p98IgnLuma ?? 255) < 160 &&
      cardMaxRowLuma < 175
    ) {
      // Actual circular "ELIMINATED" badge on a genuinely dimmed card (never bright alive rows p98~210-235)
      card.hasElimsBadge = true;
      card.isEliminated = true;
      card.mlElimsConfirmed = true;
      notes.push(`elims_confirm:${elimsRes.prob}`);
    }
  }

  // 2) Hybrid per-row kill decision (ONNX + Tesseract) when local :3030 ONNX responded
  const players = Array.isArray(card.players) ? card.players : [];
  const tessConf = Number.isFinite(Number(card.killConf)) ? Number(card.killConf) : 0;
  let agreed = 0;
  let rescued = 0;
  let onnxPrimary = 0;
  let held = 0;
  let sumKills = 0;
  let anyRowUpdated = false;

  for (let i = 0; i < players.length; i += 1) {
    const p = players[i];
    const tessK = Number.isFinite(Number(p?.kills)) ? Number(p.kills) : null;
    const oPred = onnxMap?.[`${slotNum}:${i}`];
    const onnxK = oPred && Number.isFinite(Number(oPred.kills)) ? Number(oPred.kills) : null;
    const onnxC = oPred && Number.isFinite(Number(oPred.conf)) ? Number(oPred.conf) : 0;
    const dec = fuseBetaKillDecision({ tessKills: tessK, tessConf, onnxKills: onnxK, onnxConf: onnxC });
    if (dec.source === 'hybrid_agree') agreed += 1;
    else if (dec.source === 'onnx_rescue') rescued += 1;
    else if (dec.source === 'onnx_primary') onnxPrimary += 1;
    else if (dec.held) held += 1;

    if (dec.kills !== null && (dec.source === 'onnx_rescue' || dec.source === 'onnx_primary') && !card.hasFailedKillRow) {
      p.kills = dec.kills;
      anyRowUpdated = true;
      notes.push(`r${i}:${dec.source}:${tessK}->${dec.kills}(${Math.round(onnxC * 100)}%)`);
    } else if (dec.source === 'hybrid_conflict_hold') {
      // Genuine high-confidence disagreement where ONNX < 90%: hold this card's kill vote instead of letting a wrong jump commit
      card.hasFailedKillRow = true;
      notes.push(`r${i}:conflict_hold:t${tessK}/o${onnxK}(${Math.round(onnxC * 100)}%)`);
    }
    sumKills += Number.isFinite(Number(p?.kills)) ? Number(p.kills) : 0;
  }

  if (anyRowUpdated && sumKills <= 45) {
    card.totalKills = sumKills;
    card.playerKills = players.map((p) => Number(p?.kills) || 0);
  }

  // 3) Per-row EMA alive stability smoother (dampens 1-frame smoke/flash dips)
  let emaProbs = null;
  if (emaStateMap && Array.isArray(card.rowMaxLumas) && card.rowMaxLumas.length > 0) {
    const bg = Number.isFinite(Number(card.bgMedian)) ? Number(card.bgMedian) : 20;
    const prevArr = emaStateMap.get(slotNum) || [1, 1, 1, 1];
    emaProbs = card.rowMaxLumas.slice(0, 4).map((luma, idx) =>
      stepBetaAliveEma(prevArr[idx] ?? 1, Number(luma) || 0, bg, 0.45)
    );
    emaStateMap.set(slotNum, emaProbs);
  }

  const betaMeta = {
    elimsProb: elimsRes ? elimsRes.prob : null,
    elimsVetoed,
    agreed,
    rescued,
    onnxPrimary,
    held,
    emaProbs,
    notes,
  };
  card.betaMeta = betaMeta;
  return betaMeta;
}
