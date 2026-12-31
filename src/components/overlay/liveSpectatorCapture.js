import { createWorker } from 'tesseract.js';
import {
  analyzeKillDigitStructure,
  clampInt,
  detectActiveRowBands,
  detectPostMatchResultScreen,
  extractPostMatchTopTwoFromCanvas,
  ignSimilarity,
  prepareOcrCropCanvas,
} from './pubgOcrEngine';
import {
  extractSobelTemplateFromCanvas,
  matchRowsBipartiteZncc,
} from './visualRowMatcher';

export async function createSpectatorWorker() {
  return createWorker('eng');
}

const rowKillHashCache = new Map();
const temporalCropMedianCache = new Map(); // key -> { w, h, frames: Uint8Array[] }
const MAX_TEMPORAL_CROPS = 180;

export function resetSpectatorKillCache() {
  rowKillHashCache.clear();
  temporalCropMedianCache.clear();
}

/**
 * Per-pixel 3-frame temporal median filter applied directly on small prepared grayscale OCR crops.
 * Strips moving smoke, flashes, explosions, and video compression artifacts while keeping static
 * HUD glyphs razor-sharp before Tesseract reads them (~0.15ms per crop).
 */
function applyTemporalCropMedian(key, crop) {
  if (!crop || crop.width < 12 || crop.height < 12) return;
  const ctx = crop.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = crop.width;
  const h = crop.height;
  const n = w * h;
  if (n > 85000) return; // safety cap against oversized crops
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const cur = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i += 1, p += 4) cur[i] = d[p];

  let entry = temporalCropMedianCache.get(key);
  if (!entry || entry.w !== w || entry.h !== h) {
    if (temporalCropMedianCache.size >= MAX_TEMPORAL_CROPS) {
      const oldest = temporalCropMedianCache.keys().next().value;
      if (oldest !== undefined) temporalCropMedianCache.delete(oldest);
    }
    entry = { w, h, frames: [cur] };
    temporalCropMedianCache.set(key, entry);
    return;
  }
  entry.frames.push(cur);
  if (entry.frames.length > 3) entry.frames.shift();
  if (entry.frames.length < 3) return;

  const [f0, f1, f2] = entry.frames;
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    const a = f0[i];
    const b = f1[i];
    const c = f2[i];
    const med = a > b ? (b > c ? b : a > c ? c : a) : a > c ? a : b > c ? c : b;
    d[p] = med;
    d[p + 1] = med;
    d[p + 2] = med;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Memoizes `worker.setParameters()` so Tesseract.js skips redundant WASM round-trips,
 * and disables English dictionaries on digit-only passes (faster & stops "11"->"ll" / "16"->"1G").
 */
async function setWorkerParamsCached(worker, { whitelist = '', psm = '7', noDawg = false } = {}) {
  const key = `${psm}|${whitelist}|${noDawg ? '0' : '1'}`;
  if (worker.__shParamKey === key) return;
  const params = {
    tessedit_char_whitelist: whitelist,
    tessedit_pageseg_mode: psm,
    user_defined_dpi: '300',
    load_system_dawg: noDawg ? '0' : '1',
    load_freq_dawg: noDawg ? '0' : '1',
  };
  await worker.setParameters(params);
  worker.__shParamKey = key;
}

function computeKillStripSignature(data, w, h) {
  // 80-point luminance signature focused on the digit column so thin '1' vs '0' never collide
  const cols = 16;
  const rows = 5;
  const sig = new Uint8Array(cols * rows);
  const scanW = Math.max(4, Math.round(w * 0.65));
  let k = 0;
  for (let r = 0; r < rows; r += 1) {
    const py = Math.min(h - 1, Math.floor(((r + 0.5) * h) / rows));
    for (let c = 0; c < cols; c += 1) {
      const px = Math.min(scanW - 1, Math.floor(((c + 0.5) * scanW) / cols));
      const idx = (py * w + px) * 4;
      sig[k] = Math.max(data[idx], data[idx + 1], data[idx + 2]);
      k += 1;
    }
  }
  return sig;
}

function isKillSigMatch(a, b, maxAvgDiff = 2.4) {
  if (!a || !b || a.length !== b.length) return false;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = Math.abs(a[i] - b[i]);
    if (d > 12) return false;
    sum += d;
  }
  return sum / a.length <= maxAvgDiff;
}

function filterCrossSlotDuplicateIgns(pixelCards) {
  const occ = pixelCards.filter((c) => c.isOccupied && c.slot && Array.isArray(c.players) && c.players.length >= 2);
  for (let i = 0; i < occ.length; i += 1) {
    for (let j = i + 1; j < occ.length; j += 1) {
      const a = occ[i];
      const b = occ[j];
      if (a.slot === b.slot) continue;
      const aNames = a.players.map((p) => String(p?.ign || '').trim()).filter((s) => s.length >= 4);
      const bNames = b.players.map((p) => String(p?.ign || '').trim()).filter((s) => s.length >= 4);
      let shared = 0;
      for (const na of aNames) {
        if (bNames.some((nb) => ignSimilarity(na, nb) >= 0.8)) shared += 1;
      }
      if (shared >= 2) {
        const scoreA = (Number(a.killConf) || 70) + (a.isDimmed ? -20 : 20);
        const scoreB = (Number(b.killConf) || 70) + (b.isDimmed ? -20 : 20);
        const weaker = scoreA >= scoreB ? b : a;
        weaker.duplicateIgnSuspect = true;
        weaker.players = weaker.players.map((p) => ({ ...p, ign: '' }));
      }
    }
  }
}

/**
 * Pool of parallel Tesseract `eng` workers sized to the local PC's CPU concurrency
 * so 9 spectator cards run ~3-4x faster without `setParameters()` cross-talk.
 */
export async function createSpectatorWorkerPool(size) {
  const hw = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  // Utilize full multi-core desktop CPUs (up to 12 workers, leaving 1 core for UI/OBS) for ~2x faster parallel OCR
  const poolSize = clampInt(size ?? Math.min(12, Math.max(4, hw - 1)), 2, 12, 6);
  const workers = await Promise.all(Array.from({ length: poolSize }, () => createWorker('eng')));
  const busy = new Array(poolSize).fill(false);
  const waiters = [];

  const acquire = () =>
    new Promise((resolve) => {
      const freeIdx = busy.indexOf(false);
      if (freeIdx >= 0) {
        busy[freeIdx] = true;
        resolve(freeIdx);
        return;
      }
      waiters.push(resolve);
    });

  const release = (idx) => {
    if (waiters.length > 0) {
      const next = waiters.shift();
      next(idx);
      return;
    }
    busy[idx] = false;
  };

  return {
    isPool: true,
    poolSize,
    async withWorker(fn) {
      const idx = await acquire();
      try {
        return await fn(workers[idx]);
      } finally {
        release(idx);
      }
    },
    async terminate() {
      await Promise.all(workers.map((w) => w.terminate().catch(() => {})));
    },
  };
}

function createSerializedWorkerExecutor(singleWorker) {
  let queue = Promise.resolve();
  return {
    isPool: false,
    poolSize: 1,
    withWorker(fn) {
      const run = queue.then(() => fn(singleWorker));
      queue = run.catch(() => {});
      return run;
    },
  };
}

export function sanitizeHudNoiseIgn(raw) {
  let clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (/(?:remain|maining|aining)\s*\d*\s*te(?:am)?/i.test(clean) || /^\d{1,2}\s*team$/i.test(clean)) {
    return '';
  }
  clean = clean.replace(/^(?:elims?|lims?|elms?)[\s|/:.-]+/i, '').trim();
  if (/^(?:elims?|lims?)$/i.test(clean)) return '';
  return clean;
}

export const EMULATOR_CROP_PRESETS = {
  auto: {
    id: 'auto',
    label: 'Auto-Fit Kotak (Disyorkan)',
    autoDetect: true,
    topPct: 0,
    bottomPct: 0,
    leftPct: 0,
    rightPct: 0,
  },
  gameloop_win: {
    id: 'gameloop_win',
    label: 'GameLoop Tingkap',
    topPct: 3.4,
    bottomPct: 0,
    leftPct: 0,
    rightPct: 0,
  },
  gameloop_taskbar: {
    id: 'gameloop_taskbar',
    label: 'GameLoop + Taskbar',
    topPct: 3.4,
    bottomPct: 4.5,
    leftPct: 0,
    rightPct: 0,
  },
  bluestacks_win: {
    id: 'bluestacks_win',
    label: 'BlueStacks / MSI Tingkap',
    topPct: 4.2,
    bottomPct: 0,
    leftPct: 0,
    rightPct: 3.8,
  },
  scrcpy_phone: {
    id: 'scrcpy_phone',
    label: 'Phone Ultrawide (scrcpy 20:9)',
    autoDetect: true,
    topPct: 0,
    bottomPct: 0,
    leftPct: 5.5,
    rightPct: 5.5,
  },
  fullscreen: {
    id: 'fullscreen',
    label: 'Fullscreen 16:9',
    topPct: 0,
    bottomPct: 0,
    leftPct: 0,
    rightPct: 0,
  },
  mediaplayer_win: {
    id: 'mediaplayer_win',
    label: 'Media Player (Video Test)',
    topPct: 4.0,
    bottomPct: 9.2,
    leftPct: 2.4,
    rightPct: 2.4,
  },
};

const COL_FRACS = [0.051, 0.333, 0.616];
const CARD_W_FRAC = 0.264;
const ROW_FRACS = [0.138, 0.415, 0.692];
const CARD_H_FRAC = 0.258;

/**
 * Dynamically locates the 3x3 Spectator squad card perimeter (`[x0, cW, gX]` & `[y0, rH, gY]`)
 * directly from the captured frame's dark-box edges and HUD text bands, so resizing windows,
 * opening GameLoop's right controller drawer, or Windows taskbars need zero manual tuning.
 */
export function autoDetectSpectatorGrid(ctx, width, height, crop = EMULATOR_CROP_PRESETS.auto) {
  const top = Math.max(0, Math.min(35, Number(crop?.topPct) || 0)) / 100;
  const bottom = Math.max(0, Math.min(35, Number(crop?.bottomPct) || 0)) / 100;
  const left = Math.max(0, Math.min(35, Number(crop?.leftPct) || 0)) / 100;
  const right = Math.max(0, Math.min(35, Number(crop?.rightPct) || 0)) / 100;

  const vx = Math.round(width * left);
  const vy = Math.round(height * top);
  const vw = Math.max(64, Math.round(width * Math.max(0.25, 1 - left - right)));
  const vh = Math.max(64, Math.round(height * Math.max(0.25, 1 - top - bottom)));

  const d = ctx.getImageData(vx, vy, vw, vh).data;

  // Step 1: Vertical scan (rows) across [6%..68%] of viewport width
  const rowLuma = new Float32Array(vh);
  const rowText = new Uint16Array(vh);
  const xStart = Math.round(vw * 0.06);
  const xEnd = Math.round(vw * 0.72);
  for (let y = 0; y < vh; y += 2) {
    let sum = 0;
    let cnt = 0;
    let txt = 0;
    for (let x = xStart; x < xEnd; x += 3) {
      const i = (y * vw + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      sum += l;
      cnt += 1;
      if (l > 90 && Math.max(r, g, b) - Math.min(r, g, b) < 35) txt += 1;
    }
    const avg = sum / Math.max(1, cnt);
    rowLuma[y] = avg;
    rowText[y] = txt;
    if (y + 1 < vh) {
      rowLuma[y + 1] = avg;
      rowText[y + 1] = txt;
    }
  }

  const isQuietGap = (y) => y >= 2 && y < vh - 2 && rowText[y] <= 4 && rowText[y - 1] <= 5 && rowText[y + 1] <= 5;
  let bestY = null;
  let bestYScore = -Infinity;

  // Covers 16:9 emulators (y0~0.14, rH~0.258) AND letterboxed PhoneCast/scrcpy iOS/Android 20:9-21.5:9 (y0~0.20-0.24, rH~0.18-0.22)
  for (let y0 = Math.round(vh * 0.122); y0 <= Math.round(vh * 0.26); y0 += 3) {
    for (let rH = Math.round(vh * 0.175); rH <= Math.round(vh * 0.275); rH += 3) {
      for (let gY = Math.max(3, Math.round(vh * 0.01)); gY <= Math.round(vh * 0.036); gY += 2) {
        const r2End = y0 + 3 * rH + 2 * gY;
        if (r2End > vh * 0.975) continue;
        const yGapTop = Math.max(1, y0 - Math.max(2, Math.round(gY * 0.5)));
        const yGap01 = y0 + rH + Math.round(gY * 0.5);
        const yGap12 = y0 + 2 * rH + gY + Math.round(gY * 0.5);
        const yGapBot = Math.min(vh - 2, r2End + Math.max(2, Math.round(gY * 0.5)));

        if (rowText[yGap01] > 6 || rowText[yGap12] > 6) continue;
        const gapQuietBonus =
          (isQuietGap(yGapTop) ? 1 : 0) +
          (isQuietGap(yGap01) ? 2 : 0) +
          (isQuietGap(yGap12) ? 2 : 0) +
          (isQuietGap(yGapBot) ? 1 : 0);

        const lGapTop = rowLuma[yGapTop];
        const lGap01 = rowLuma[yGap01];
        const lGap12 = rowLuma[yGap12];
        const lGapBot = rowLuma[yGapBot];

        let rowBgs = [];
        let rowHasText = 0;
        let edgeSharpness = 0;
        for (let r = 0; r < 3; r += 1) {
          const rs = y0 + r * (rH + gY);
          const qVals = [];
          let txtPeakRows = 0;
          for (let y = rs + 3; y < rs + rH - 3; y += 2) {
            if (rowText[y] <= 2) qVals.push(rowLuma[y]);
            if (rowText[y] >= 8) txtPeakRows += 1;
          }
          if (qVals.length >= 4) {
            qVals.sort((a, b) => a - b);
            const cBg = qVals[Math.floor(qVals.length * 0.45)];
            rowBgs.push(cBg);
            const aboveL = r === 0 ? lGapTop : r === 1 ? lGap01 : lGap12;
            const belowL = r === 0 ? lGap01 : r === 1 ? lGap12 : lGapBot;
            edgeSharpness += Math.min(25, Math.max(0, aboveL - cBg)) + Math.min(25, Math.max(0, belowL - cBg));
          }
          if (txtPeakRows >= 3) rowHasText += 1;
        }
        if (rowBgs.length < 3 || rowHasText < 2) continue;
        // Guard against absorbing bright bottom window seekbars/taskbars into Row 2, while allowing partial bottom pages (1-2 cards) over terrain
        if (Math.abs(rowBgs[2] - rowBgs[0]) > 28) continue;

        let remBanner = 0;
        for (let y = Math.max(0, y0 - Math.round(vh * 0.11)); y < Math.max(0, y0 - Math.round(vh * 0.02)); y += 2) {
          if (rowText[y] >= 12) remBanner += 1;
        }

        const topHeaderLeakPen = y0 < Math.round(vh * 0.138) && rowText[y0 + 2] >= 12 ? 45 : 0;
        const gapPen = (rowText[yGap01] + rowText[yGap12] + rowText[yGapTop] * 0.5) * 8;
        const score =
          edgeSharpness * 2.5 + gapQuietBonus * 14 + rowHasText * 20 + Math.min(40, remBanner * 6) - gapPen - topHeaderLeakPen;
        if (score > bestYScore) {
          bestYScore = score;
          bestY = { y0, rH, gY, r2End, score };
        }
      }
    }
  }

  if (!bestY || bestYScore < 40) return null;

  // Step 2: Horizontal scan (columns) inside detected [y0..r2End]
  const colBgLow = new Float32Array(vw);
  const colText = new Uint16Array(vw);
  const sy0 = bestY.y0 + 3;
  const sy1 = bestY.r2End - 3;
  for (let x = 0; x < vw; x += 2) {
    const vals = [];
    let txt = 0;
    for (let y = sy0; y < sy1; y += 3) {
      const i = (y * vw + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      vals.push(l);
      if (l > 95 && Math.max(r, g, b) - Math.min(r, g, b) < 35) txt += 1;
    }
    vals.sort((a, b) => a - b);
    const low = vals[Math.floor(vals.length * 0.35)] ?? 40;
    colBgLow[x] = low;
    colText[x] = txt;
    if (x + 1 < vw) {
      colBgLow[x + 1] = low;
      colText[x + 1] = txt;
    }
  }

  let bestX = null;
  let bestXScore = -Infinity;
  // Covers 16:9 emulators (x0~0.05) AND letterboxed PhoneCast/scrcpy iOS/Android 20:9-21.5:9 (x0~0.10-0.14)
  for (let x0 = Math.round(vw * 0.014); x0 <= Math.round(vw * 0.155); x0 += 3) {
    for (let cW = Math.round(vw * 0.19); cW <= Math.round(vw * 0.31); cW += 3) {
      for (let gX = Math.max(4, Math.round(vw * 0.01)); gX <= Math.round(vw * 0.028); gX += 2) {
        const c2End = x0 + 3 * cW + 2 * gX;
        if (c2End > vw * 0.96) continue;
        const gxL = Math.max(0, x0 - Math.max(2, Math.round(gX * 0.5)));
        const gx01 = x0 + cW + Math.round(gX * 0.5);
        const gx12 = x0 + 2 * cW + gX + Math.round(gX * 0.5);
        const gxR = Math.min(vw - 1, c2End + Math.max(2, Math.round(gX * 0.5)));

        if (colText[gx01] > 4 || colText[gx12] > 4) continue;
        const edgeL = colBgLow[gxL];
        const edge01 = colBgLow[gx01];
        const edge12 = colBgLow[gx12];
        const edgeR = colBgLow[gxR];

        let stepSharp = 0;
        let elimAligned = 0;
        let slotInBox = 0;
        for (let c = 0; c < 3; c += 1) {
          const cs = x0 + c * (cW + gX);
          let lowSum = 0;
          let lowN = 0;
          let elimTxt = 0;
          let midGapTxt = 0;
          let edgeOutL = 0;
          let edgeOutR = 0;
          for (let x = cs + 3; x < cs + cW - 3; x += 3) {
            lowSum += colBgLow[x];
            lowN += 1;
            if (x >= cs + cW * 0.72 && x <= cs + cW * 0.96) elimTxt += colText[x];
            if (x >= cs + cW * 0.52 && x <= cs + cW * 0.68) midGapTxt += colText[x];
          }
          // Measure brightness strictly at the inner edges so colored slot digits (left) & "Eliminations" (right) are never sliced off
          edgeOutL = (colBgLow[Math.min(vw - 1, cs + 4)] + colBgLow[Math.min(vw - 1, cs + 7)]) / 2;
          edgeOutR = (colBgLow[Math.max(0, cs + cW - 4)] + colBgLow[Math.max(0, cs + cW - 7)]) / 2;
          const cBg = lowN ? lowSum / lowN : 40;
          const leftE = c === 0 ? edgeL : c === 1 ? edge01 : edge12;
          const rightE = c === 0 ? edge01 : c === 1 ? edge12 : edgeR;
          stepSharp +=
            Math.min(22, Math.max(0, leftE - Math.max(cBg, edgeOutL))) +
            Math.min(22, Math.max(0, rightE - Math.max(cBg, edgeOutR)));
          if (elimTxt >= 6) elimAligned += 1;
          if (elimTxt > midGapTxt) slotInBox += 1;
        }
        const gapTextPen = (colText[gx01] + colText[gx12]) * 8 + (colText[gxL] + colText[gxR]) * 2;
        // Prefer tight real inter-card gaps (~1.4-1.8%) over shrunk boxes with bloated gaps
        const score = stepSharp * 3.0 + elimAligned * 30 + slotInBox * 10 - gapTextPen - gX * 1.1;
        if (score > bestXScore) {
          bestXScore = score;
          bestX = { x0, cW, gX, c2End };
        }
      }
    }
  }

  if (!bestX || bestXScore < 45) return null;

  const teamCounterRect = {
    x: Math.max(0, vx + bestX.x0 - Math.round(bestX.cW * 0.05)),
    y: Math.max(0, vy + bestY.y0 - Math.round(bestY.rH * 0.36)),
    w: Math.max(Math.round(vw * 0.28), Math.round(bestX.cW * 1.24)),
    h: Math.max(16, Math.round(bestY.rH * 0.32)),
  };

  const cards = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      cards.push({
        index: row * 3 + col,
        row,
        col,
        x: vx + bestX.x0 + col * (bestX.cW + bestX.gX),
        y: vy + bestY.y0 + row * (bestY.rH + bestY.gY),
        w: bestX.cW,
        h: bestY.rH,
      });
    }
  }

  return {
    autoFitted: true,
    viewport: { x: vx, y: vy, w: vw, h: vh },
    teamCounterRect,
    cards,
  };
}

/**
 * Computes inner Spectator Team Details HUD bounding boxes (Team YY counter + 3x3 card grid)
 * inside any captured emulator video frame using the active crop preset percentages.
 */
export function computeSpectatorGridLayout(
  width,
  height,
  crop = EMULATOR_CROP_PRESETS.auto,
  colShiftX = 0
) {
  const top = Math.max(0, Math.min(35, Number(crop?.topPct) || 0)) / 100;
  const bottom = Math.max(0, Math.min(35, Number(crop?.bottomPct) || 0)) / 100;
  const left = Math.max(0, Math.min(35, Number(crop?.leftPct) || 0)) / 100;
  const right = Math.max(0, Math.min(35, Number(crop?.rightPct) || 0)) / 100;

  const vx = Math.round(width * left);
  const vy = Math.round(height * top);
  const vw = Math.max(64, Math.round(width * Math.max(0.25, 1 - left - right)));
  const vh = Math.max(64, Math.round(height * Math.max(0.25, 1 - top - bottom)));

  const teamCounterRect = {
    x: vx + Math.round(vw * (0.028 + colShiftX)),
    y: vy + Math.round(vh * 0.01),
    w: Math.round(vw * 0.295),
    h: Math.round(vh * 0.075),
  };

  const cards = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      cards.push({
        index: row * 3 + col,
        row,
        col,
        x: Math.max(vx, vx + Math.round(vw * (COL_FRACS[col] + colShiftX))),
        y: vy + Math.round(vh * ROW_FRACS[row]),
        w: Math.round(vw * CARD_W_FRAC),
        h: Math.round(vh * CARD_H_FRAC),
      });
    }
  }

  return { autoFitted: false, viewport: { x: vx, y: vy, w: vw, h: vh }, teamCounterRect, cards };
}

/**
 * Fast pixel-level analysis of one card cell (<0.2ms) to detect:
 * 1) whether a squad occupies the slot,
 * 2) whether the round "Elims" stamp + dimmed/tenggelam state indicates squad elimination.
 */
export function inspectSpectatorCardState(ctx, rect) {
  const { width: cw, height: ch } = ctx.canvas;
  const x0 = Math.max(0, rect.x);
  const y0 = Math.max(0, rect.y);
  const w = Math.max(8, Math.min(cw - x0, rect.w));
  const h = Math.max(8, Math.min(ch - y0, rect.h));
  const data = ctx.getImageData(x0, y0, w, h).data;

  // Sample background, IGN brightness (immune to right-edge Stage 4 timer popups), and /Eliminations column
  const bgLumas = [];
  const ignSamples = [];
  let darkCardPixels = 0;
  let totalSampled = 0;

  const yStart = Math.round(h * 0.06);
  const yEnd = Math.round(h * 0.94);
  const xStart = Math.round(w * 0.14);
  const xEnd = Math.round(w * 0.66);

  for (let y = yStart; y < yEnd; y += 2) {
    for (let x = xStart; x < xEnd; x += 3) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxC = Math.max(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      totalSampled += 1;
      if (luma < 56) darkCardPixels += 1;
      // Skip top-left badge overlap zone when sampling card IGN brightness
      // Dampen high-chroma background pixels (smoke/sky/fire/zone) so neutral white HUD text dominates
      if (y >= Math.round(h * 0.22) || x >= Math.round(w * 0.36)) {
        const minC = Math.min(r, g, b);
        const chroma = maxC - minC;
        const neutralScore = chroma > 55 ? Math.max(0, maxC - chroma * 0.65) : maxC;
        ignSamples.push(neutralScore);
      }
      if (bgLumas.length < 400 && (x % 6 === 0 || y % 6 === 0)) {
        bgLumas.push(luma);
      }
    }
  }

  bgLumas.sort((a, b) => a - b);
  const bgMedian = bgLumas[Math.floor(bgLumas.length * 0.35)] ?? 20;
  ignSamples.sort((a, b) => a - b);
  // Trimmed high quantile (p94) + local background subtraction resists 1% glare/noise/smoke spikes
  const p94IgnLuma = ignSamples[Math.min(ignSamples.length - 1, Math.floor(ignSamples.length * 0.94))] ?? 0;
  const p98IgnLuma = ignSamples[Math.min(ignSamples.length - 1, Math.floor(ignSamples.length * 0.992))] ?? 0;
  const ignContrast = p94IgnLuma - bgMedian;

  // Check right-hand "/X Eliminations" column specifically so empty 9th slots don't look occupied
  let elimColBright = 0;
  let elimColSamples = 0;
  let elimColPeak = 0;
  for (let y = Math.round(h * 0.08); y < Math.round(h * 0.92); y += 2) {
    for (let x = Math.round(w * 0.71); x < Math.round(w * 0.97); x += 2) {
      const idx = (y * w + x) * 4;
      const maxC = Math.max(data[idx], data[idx + 1], data[idx + 2]);
      elimColSamples += 1;
      if (maxC > bgMedian + 28) elimColBright += 1;
      if (maxC > elimColPeak) elimColPeak = maxC;
    }
  }
  const elimColDensity = elimColSamples ? elimColBright / elimColSamples : 0;
  const darkCoverage = totalSampled ? darkCardPixels / totalSampled : 0;

  // Check bottom-left round "Elims" stamp (present ONLY on eliminated squads)
  const bx0 = Math.round(w * 0.01);
  const bx1 = Math.round(w * 0.145);
  const by0 = Math.round(h * 0.60);
  const by1 = Math.round(h * 0.94);
  let badgeBright = 0;
  let badgeSamples = 0;
  let badgePeak = 0;
  for (let y = by0; y < by1; y += 1) {
    for (let x = bx0; x < bx1; x += 1) {
      const idx = (y * w + x) * 4;
      const maxC = Math.max(data[idx], data[idx + 1], data[idx + 2]);
      badgeSamples += 1;
      if (maxC - bgMedian > 34) badgeBright += 1;
      if (maxC > badgePeak) badgePeak = maxC;
    }
  }
  const badgeDensity = badgeSamples ? badgeBright / badgeSamples : 0;

  // Check top-left slot number brightness (slot present even when card dimmed)
  let slotBright = 0;
  let slotSamples = 0;
  for (let y = Math.round(h * 0.05); y < Math.round(h * 0.29); y += 2) {
    for (let x = Math.round(w * 0.012); x < Math.round(w * 0.12); x += 2) {
      const idx = (y * w + x) * 4;
      const maxC = Math.max(data[idx], data[idx + 1], data[idx + 2]);
      slotSamples += 1;
      if (maxC - bgMedian > 34) slotBright += 1;
    }
  }
  const slotDensity = slotSamples ? slotBright / slotSamples : 0;

  // Check whether card interior actually has horizontal HUD player text lines (eliminates empty background cell 8 false positives)
  let activeTextRows = 0;
  let inTextRow = false;
  let textRowHeight = 0;
  for (let y = Math.round(h * 0.06); y < Math.round(h * 0.92); y += 1) {
    let brightInRow = 0;
    for (let x = Math.round(w * 0.14); x < Math.round(w * 0.95); x += 3) {
      const idx = (y * w + x) * 4;
      const maxC = Math.max(data[idx], data[idx + 1], data[idx + 2]);
      if (maxC - bgMedian > 45) brightInRow += 1;
    }
    const hasInk = brightInRow >= 3;
    if (hasInk && !inTextRow) {
      inTextRow = true;
      textRowHeight = 1;
    } else if (hasInk && inTextRow) {
      textRowHeight += 1;
    } else if (!hasInk && inTextRow) {
      if (textRowHeight >= 2) activeTextRows += 1;
      inTextRow = false;
    }
  }
  if (inTextRow && textRowHeight >= 2) activeTextRows += 1;

  // Eliminated squads show circular "Elims" stamp at bottom-left AND genuinely dimmed text (p98 avoids short-IGN p94 hitting dark bg)
  const isDimmed = (ignContrast < 105 && p94IgnLuma < 178) || p98IgnLuma < 185;
  const hasElimsBadge = badgeDensity >= 0.07 && badgeDensity < 0.38 && badgePeak - bgMedian >= 45;
  const isEliminated = Boolean(hasElimsBadge && isDimmed && p98IgnLuma < 155 && activeTextRows >= 2);

  const isOccupied =
    isEliminated ||
    (darkCoverage > 0.36 &&
      activeTextRows >= 2 &&
      elimColDensity > 0.018 &&
      elimColPeak - bgMedian > 34 &&
      (slotDensity > 0.015 || activeTextRows >= 3));

  return {
    isOccupied,
    isEliminated,
    hasElimsBadge,
    isDimmed,
    p94IgnLuma: Math.round(p94IgnLuma),
    p98IgnLuma: Math.round(p98IgnLuma),
    ignContrast: Math.round(ignContrast),
    badgeDensity: Number(badgeDensity.toFixed(3)),
    elimColDensity: Number(elimColDensity.toFixed(3)),
    elimColPeak: Math.round(elimColPeak),
    bgMedian: Math.round(bgMedian),
  };
}

/**
 * Computes frame-level visual sanity metrics (black screen, freeze signature, HUD visibility).
 */
export function computeFrameDiagnostics(ctx, width, height) {
  const sampleStepX = Math.max(6, Math.round(width / 80));
  const sampleStepY = Math.max(6, Math.round(height / 45));
  const data = ctx.getImageData(0, 0, width, height).data;
  let sumLuma = 0;
  let sumSq = 0;
  let count = 0;
  let hashAcc = 2166136261;

  for (let y = 0; y < height; y += sampleStepY) {
    for (let x = 0; x < width; x += sampleStepX) {
      const idx = (y * width + x) * 4;
      const lum = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
      sumLuma += lum;
      sumSq += lum * lum;
      count += 1;
      // Quantize by 8 to ignore subtle JPEG/video compression shimmer while detecting true UI changes
      const q = lum >> 3;
      hashAcc ^= q;
      hashAcc = Math.imul(hashAcc, 16777619) >>> 0;
    }
  }

  const meanLuma = count ? sumLuma / count : 0;
  const variance = count ? Math.max(0, sumSq / count - meanLuma * meanLuma) : 0;
  return {
    meanLuma: Number(meanLuma.toFixed(1)),
    lumaStd: Number(Math.sqrt(variance).toFixed(1)),
    signature: hashAcc,
  };
}

async function readRemainingPlayersCrop(worker, canvas, rect, scale, teamCount) {
  // In "Remaining 60  Team 17", "Remaining" ends around ~41% of banner width and "60" sits in ~42%..58%.
  // Crop strictly right of "Remaining" and take the rightmost 2-3 digits so stray letters never poison it.
  for (const [xFrac, wFrac] of [[0.415, 0.175], [0.385, 0.205]]) {
    for (const remMargin of [18, 11]) {
      const remCrop = prepareOcrCropCanvas(
        canvas,
        rect.x + rect.w * xFrac,
        rect.y + rect.h * 0.12,
        rect.w * wFrac,
        rect.h * 0.86,
        {
          scale,
          mode: 'luma',
          adaptiveBg: true,
          autoStretch: true,
          bgMargin: remMargin,
          pad: 12,
        }
      );
      await setWorkerParamsCached(worker, {
        whitelist: '0123456789',
        psm: '7',
        noDawg: true,
      });
      const rRes = await worker.recognize(remCrop);
      const allDigits = String(rRes?.data?.text || '').replace(/\D/g, '');
      if (!allDigits) continue;
      const candidateStr =
        allDigits.length >= 3 && allDigits.slice(-3) === '100'
          ? '100'
          : allDigits.slice(-2);
      const rNum = clampInt(candidateStr, 1, 100, 0);
      if (rNum >= teamCount && rNum <= Math.min(100, teamCount * 4)) {
        return rNum;
      }
    }
  }
  return null;
}

async function readSpectatorTeamCounter(worker, canvas, rect) {
  // First pass: read full "Remaining XX Team YY" banner to anchor strictly after the word "Team"
  // so 'm' in "Team" can never bleed into "12"/"17" when only "2"/"7" teams remain.
  const fullScale = Math.max(2.2, Math.min(3.4, 88 / Math.max(18, rect.h)));
  for (const bgMargin of [18, 12]) {
    const fullCrop = prepareOcrCropCanvas(canvas, rect.x, rect.y + rect.h * 0.1, rect.w * 1.03, rect.h * 0.9, {
      scale: fullScale,
      mode: 'luma',
      adaptiveBg: true,
      autoStretch: true,
      bgMargin,
      pad: 14,
    });
    await setWorkerParamsCached(worker, {
      whitelist: '',
      psm: '7',
      noDawg: false,
    });
    const res = await worker.recognize(fullCrop);
    const text = String(res?.data?.text || '');
    const mRem = text.match(/rem[a-z]{3,8}\s*[:-]?\s*([|!/\\]?\s*[0-9lIoOS]{1,3})/i);
    const parsedRemPlayers = mRem
      ? clampInt(mRem[1].replace(/[|!lI]/g, '1').replace(/[Oo]/g, '0').replace(/S/g, '5').replace(/\D/g, '').slice(0, 3), 1, 100, 0)
      : 0;
    const mTeam = text.match(/t[ea]{1,2}[mn]s?\s*[:-]?\s*([|!/\\]?\s*[0-9lIoOS]{1,2}(?:\s*[0-9lIoOS])?)/i);
    if (mTeam) {
      const norm = mTeam[1].replace(/[|!lI]/g, '1').replace(/[Oo]/g, '0').replace(/S/g, '5').replace(/\D/g, '').slice(0, 2);
      const val = clampInt(norm, 1, 25, 0);
      if (val >= 1 && val <= 25) {
        // Physics invariant: remaining players can NEVER be less than remaining teams or > teams * 4
        let remPlayersVal =
          parsedRemPlayers >= val && parsedRemPlayers <= Math.min(100, val * 4)
            ? parsedRemPlayers
            : null;
        if (remPlayersVal === null) {
          remPlayersVal = await readRemainingPlayersCrop(worker, canvas, rect, fullScale, val);
        }
        return { raw: text.trim(), remainingTeams: val, remainingPlayers: remPlayersVal };
      }
    }
  }

  // Fallback pass: crop strictly right of "Team" (>= 70% width so '1' in '10'..'25' is never clipped, yet left of 'm')
  const scale = Math.max(2.4, Math.min(3.8, 96 / Math.max(18, rect.h)));
  let singleCandidate = null;
  for (const xStartFrac of [0.71, 0.68]) {
    const tx = rect.x + rect.w * xStartFrac;
    const tw = rect.w * (1.03 - xStartFrac);
    for (const bgMargin of [20, 14]) {
      const crop = prepareOcrCropCanvas(canvas, tx, rect.y + rect.h * 0.14, tw, rect.h * 0.86, {
        scale,
        mode: 'luma',
        adaptiveBg: true,
        autoStretch: true,
        bgMargin,
        pad: 16,
      });
      for (const psm of ['7', '8']) {
        await setWorkerParamsCached(worker, {
          whitelist: '0123456789',
          psm,
          noDawg: true,
        });
        const res = await worker.recognize(crop);
        const digits = String(res?.data?.text || '').replace(/\D/g, '');
        if (digits.length >= 2) {
          const val = Number.parseInt(digits.slice(-2), 10);
          if (val >= 10 && val <= 25) {
            const remP = await readRemainingPlayersCrop(worker, canvas, rect, fullScale, val);
            return { raw: digits, remainingTeams: val, remainingPlayers: remP };
          }
        } else if (digits.length === 1 && !singleCandidate) {
          const val = clampInt(digits, 1, 9, 0);
          if (val >= 1) singleCandidate = val;
        }
      }
    }
    if (singleCandidate) break;
  }
  const remP = singleCandidate
    ? await readRemainingPlayersCrop(worker, canvas, rect, fullScale, singleCandidate)
    : null;
  return { raw: String(singleCandidate || ''), remainingTeams: singleCandidate, remainingPlayers: remP };
}

/**
 * Removes the leftmost '/' slash run inside a scaled "/X Eliminations" crop ONLY when a
 * second ink component (the digit itself) immediately follows before "Eliminations",
 * so a bare "1" is never erased as a slash.
 */
function eraseLeadingSlashFromCrop(cropCanvas, isDimmed = false) {
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = cropCanvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const colInk = new Uint16Array(width);
  for (let x = 0; x < width; x += 1) {
    let dark = 0;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4] < 152) dark += 1;
    }
    colInk[x] = dark;
  }
  // Slightly lower ink threshold on dimmed OUT cards so a faint leading '/' slash is still detected & erased
  const minRunPx = Math.max(isDimmed ? 2 : 3, Math.round(height * (isDimmed ? 0.055 : 0.07)));
  // Collect connected horizontal ink runs in left 58% of crop
  const runs = [];
  let inRun = false;
  let rStart = 0;
  const scanLimit = Math.round(width * 0.58);
  for (let x = 0; x < scanLimit; x += 1) {
    if (colInk[x] >= minRunPx) {
      if (!inRun) {
        inRun = true;
        rStart = x;
      }
    } else if (inRun) {
      runs.push({ start: rStart, end: x - 1, w: x - rStart });
      inRun = false;
    }
  }
  if (inRun) runs.push({ start: rStart, end: scanLimit - 1, w: scanLimit - rStart });

  // Slash '/' followed by digit ('0'..'9') creates >= 2 compact runs in the numeric prefix before the word gap to "Eliminations"
  if (runs.length >= 2) {
    const first = runs[0];
    const second = runs[1];
    const gap12 = second.start - first.end;
    if (first.w <= Math.round(height * 0.44) && gap12 <= Math.round(height * 0.35)) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, second.start, height);
    }
  }
  return cropCanvas;
}

export function parseKillLineString(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^[/?\\+]+/, '')
    .trim();
  if (!cleaned) return null;
  // Reject PUBG orange Playzone countdown banners ("Playzone in!", "Plégzone in!", "Restricting...")
  if (/play\s*zone|pl[eéa]g?\s*zone|restricting|safe\s*zone/i.test(cleaned)) return null;

  // Match "[prefixToken] <Eliminations-like word (4+ letters)>" cleanly even when OCR garbles "Eliminations" -> "Himinstion"
  const mPair = cleaned.match(/^([^\s]+)\s+[A-Za-z]{4,}/);
  const rawPrefix = (mPair ? mPair[1] : cleaned).replace(/\(\)|\[\]|\{\}/g, '0');
  if (mPair && /^[{[]$/.test(rawPrefix)) {
    // Ambiguous dimmed bracket can be a broken '0' or '1' — force isolated digit verification instead of assuming 1
    return null;
  }
  const noBrackets = rawPrefix.replace(/[()[\]{}?]+/g, '');
  const hasSplitLoopSuffix = /[)\]}]$/.test(rawPrefix);
  // Broken '0' frequently reads as '[1]' or '1]' — never assume 1, force isolated digit verification!
  if (hasSplitLoopSuffix && /^[|!lI1]+$/.test(noBrackets)) {
    return null;
  }
  const numPart = /\d/.test(noBrackets)
    ? noBrackets.replace(/^[|!lI]+(?=\d)/, '').replace(/[OoQD]/g, '0')
    : !hasSplitLoopSuffix
    ? noBrackets.replace(/^[|!lI]+$/, '1').replace(/^[OoQD]+$/, '0')
    : noBrackets.replace(/^[OoQD]+$/, '0');

  const mDigits = numPart.match(/(\d{1,2})/);
  if (
    mDigits &&
    (mPair ||
      /^\d{1,2}$/.test(numPart) ||
      /^\d{1,2}\s+[A-Za-z]{2,}/.test(cleaned) ||
      /elim|minat|mnat|inat|instion|nians/i.test(cleaned))
  ) {
    return clampInt(mDigits[1], 0, 25, 0);
  }
  if (/^[BbGgSsZz]$/.test(numPart) && mPair) {
    return null;
  }
  return null;
}

function normalizeSlotLookalikeDigits(raw) {
  return String(raw || '')
    .trim()
    .replace(/[lI|!]/g, '1')
    .replace(/[oODQ]/g, '0')
    .replace(/[Ss]/g, '5')
    .replace(/[Zz]/g, '2')
    .replace(/[Gg]/g, '6')
    .replace(/[Bb]/g, '8')
    .replace(/\D/g, '');
}

function findSlotDigitVerticalBand(canvas, sx, sw, yTop, yBot, fallbackSy, fallbackSh) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rx = Math.max(0, Math.round(sx));
  const ry = Math.max(0, Math.round(yTop));
  const rw = Math.max(4, Math.min(canvas.width - rx, Math.round(sw)));
  const rh = Math.max(8, Math.min(canvas.height - ry, Math.round(yBot - yTop)));
  const data = ctx.getImageData(rx, ry, rw, rh).data;

  const samples = [];
  for (let y = 0; y < rh; y += 2) {
    for (let x = 0; x < rw; x += 3) {
      const idx = (y * rw + x) * 4;
      samples.push(Math.max(data[idx], data[idx + 1], data[idx + 2]));
    }
  }
  samples.sort((a, b) => a - b);
  const bgFloor = samples[Math.floor(samples.length * 0.3)] ?? 28;
  const thresh = bgFloor + 34;

  const segs = [];
  let inSeg = false;
  let segStart = 0;
  for (let y = 0; y < rh; y += 1) {
    let ink = 0;
    for (let x = 0; x < rw; x += 1) {
      const idx = (y * rw + x) * 4;
      if (Math.max(data[idx], data[idx + 1], data[idx + 2]) >= thresh) ink += 1;
    }
    if (ink >= 2 && !inSeg) {
      inSeg = true;
      segStart = y;
    } else if ((ink < 2 || y === rh - 1) && inSeg) {
      const end = ink >= 2 ? y + 1 : y;
      if (end - segStart >= 6) segs.push({ top: segStart, bot: end, h: end - segStart });
      inSeg = false;
    }
  }

  if (segs.length === 0) return { sy: fallbackSy, sh: fallbackSh };
  const best = segs[0];
  const padY = Math.max(4, Math.round(best.h * 0.25));
  const sy = Math.max(0, ry + best.top - padY);
  const sh = Math.min(canvas.height - sy, best.h + padY * 2);
  return { sy, sh };
}

export async function readSpectatorCardSlot(worker, canvas, rect) {
  const sx = rect.x + rect.w * 0.011;
  const sw = rect.w * 0.136;
  const { sy, sh } = findSlotDigitVerticalBand(
    canvas,
    sx,
    sw,
    rect.y - rect.h * 0.04,
    rect.y + rect.h * 0.56,
    rect.y + rect.h * 0.02,
    rect.h * 0.28
  );
  const scale = Math.max(2.4, Math.min(4.2, 74 / Math.max(10, sh)));

  let singleDigitCandidate = null;
  let singleDigitConf = 0;
  let lastRawText = '';
  for (const mode of ['max', 'luma']) {
    for (const bgMargin of mode === 'max' ? [6, 4] : [8, 4]) {
      const crop = prepareOcrCropCanvas(canvas, sx, sy, sw, sh, {
        scale,
        mode,
        adaptiveBg: true,
        autoStretch: true,
        bgMargin,
        pad: 18,
      });
      for (const psm of ['7', '8']) {
        await setWorkerParamsCached(worker, {
          whitelist: '0123456789',
          psm,
          noDawg: true,
        });
        const res = await worker.recognize(crop);
        const conf = Number(res?.data?.confidence) || 0;
        lastRawText = String(res?.data?.text || '').trim();
        const digits = lastRawText.replace(/\D/g, '');
        if (digits.length >= 2) {
          const parsed = Number.parseInt(digits.slice(0, 2), 10);
          if (parsed >= 1 && parsed <= 25 && (conf >= 50 || mode === 'luma')) return parsed;
        } else if (digits.length === 1) {
          const parsed = Number.parseInt(digits, 10);
          if (parsed >= 1 && parsed <= 9 && conf >= singleDigitConf) {
            singleDigitCandidate = parsed;
            singleDigitConf = conf;
            // Early-stop on ultra-crisp 1-digit badge read after checking both PSMs (saves up to 8 wasted WASM calls)
            if (parsed >= 3 && conf >= 88 && mode === 'max' && psm === '8') {
              return parsed;
            }
          }
        }
      }
    }
  }
  // Unconstrained pass for thin dimmed or 2-digit split digits (e.g. '11' as 'll', '16' as '1G', '18' as '1B') before accepting 1-digit fallback
  const softCrop = prepareOcrCropCanvas(canvas, sx, sy, sw, sh, {
    scale,
    mode: 'max',
    adaptiveBg: true,
    autoStretch: true,
    bgMargin: 4,
    pad: 18,
  });
  for (const psm of ['7', '6']) {
    await setWorkerParamsCached(worker, { whitelist: '', psm, noDawg: true });
    const res = await worker.recognize(softCrop);
    const normDigits = normalizeSlotLookalikeDigits(res?.data?.text);
    if (normDigits.length >= 2) {
      const parsed = Number.parseInt(normDigits.slice(0, 2), 10);
      if (parsed >= 1 && parsed <= 25) return parsed;
    }
  }
  if (singleDigitCandidate) return singleDigitCandidate;
  return null;
}

export async function readSpectatorCardIgnsByBands(worker, canvas, ctx, rect, bands = [], isDimmedCard = false) {
  const activeBands =
    Array.isArray(bands) && bands.length > 0
      ? bands
      : detectActiveRowBands(
          ctx,
          rect.x + rect.w * 0.15,
          rect.y + rect.h * 0.03,
          rect.w * 0.54,
          rect.h * 0.94,
          4,
          false,
          isDimmedCard ? 52 : 76
        );
  const ix = rect.x + rect.w * 0.132;
  const iw = rect.w * 0.565;
  const igns = [];
  for (let bIdx = 0; bIdx < activeBands.length; bIdx += 1) {
    const band = activeBands[bIdx];
    const scale = Math.max(1.8, Math.min(4.2, 48 / Math.max(8, band.h)));
    const crop = prepareOcrCropCanvas(canvas, ix, band.y - 1, iw, band.h + 2, {
      scale,
      mode: 'max',
      adaptiveBg: true,
      autoStretch: true,
      bgMargin: isDimmedCard ? 6 : 11,
      pad: 14,
    });
    const tKey = `ign|${Math.round(rect.x / 40)}|${Math.round(rect.y / 40)}|${bIdx}`;
    applyTemporalCropMedian(tKey, crop);
    await setWorkerParamsCached(worker, { whitelist: '', psm: '7', noDawg: false });
    const res = await worker.recognize(crop);
    igns.push(sanitizeHudNoiseIgn(res?.data?.text));
  }
  return igns;
}

function matchSlotByRosterIgns(ignList, sheetRows = []) {
  const candidates = (Array.isArray(ignList) ? ignList : [ignList])
    .map((s) => String(s || '').trim())
    .filter((s) => s.length >= 3);
  if (candidates.length === 0 || !Array.isArray(sheetRows) || sheetRows.length === 0) return null;
  let bestSlot = null;
  let bestSim = 0;
  for (let i = 0; i < sheetRows.length; i += 1) {
    const r = sheetRows[i];
    if (!r || r.hidden) continue;
    const slotNum = Number(r.slot) || i + 1;
    const players = String(r.players || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    for (const ign of candidates) {
      for (const p of players) {
        const sim = ignSimilarity(ign, p);
        if (sim > bestSim) {
          bestSim = sim;
          bestSlot = slotNum;
        }
      }
    }
  }
  return bestSim >= 0.72 ? bestSlot : null;
}

/**
 * Isolates strictly the leading kill digit(s) from a slash-stripped "/X Eliminations" crop
 * by stopping at the word gap before "Eliminations" so 'E' never bleeds in as '56'/'20'/'9'.
 */
function isolateKillDigitCrop(cropCanvas) {
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = cropCanvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const colInk = new Uint16Array(width);
  for (let x = 0; x < width; x += 1) {
    let dark = 0;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4] < 152) dark += 1;
    }
    colInk[x] = dark;
  }

  let dStart = -1;
  for (let x = 0; x < width; x += 1) {
    if (colInk[x] >= 2) {
      dStart = x;
      break;
    }
  }
  if (dStart < 0) return null;

  // First find horizontal extent [dStart..dEnd] strictly up to the word gap before "Eliminations"
  const approxGapCols = Math.max(4, Math.round(height * 0.07));
  const hardWidthCap = Math.round(height * 1.15);
  let dEnd = dStart;
  let gapCols = 0;
  for (let x = dStart; x < width; x += 1) {
    if (colInk[x] >= 2) {
      dEnd = x;
      gapCols = 0;
    } else {
      gapCols += 1;
      if (gapCols >= approxGapCols) break;
    }
    if (x - dStart >= hardWidthCap) break;
  }

  // Re-measure vertical ink bounds [yMin..yMax] STRICTLY inside [dStart..dEnd] so tall 'l'/'i' in "Eliminations" never shift yMin
  let yMin = height;
  let yMax = 0;
  for (let x = dStart; x <= dEnd; x += 1) {
    if (colInk[x] < 2) continue;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4] < 152) {
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
    }
  }
  const inkH = Math.max(10, yMax - yMin + 1);
  // Refine dEnd with exact inkH-based word gap (digit kerning <= 0.21*inkH; word space before 'Eliminations' >= 0.22*inkH; hard cap 1.24*inkH so 'E' never bleeds as '138')
  const wordGapCols = Math.max(4, Math.round(inkH * 0.22));
  const maxDigitWidth = Math.round(inkH * 1.24);
  dEnd = dStart;
  gapCols = 0;
  for (let x = dStart; x < width; x += 1) {
    if (colInk[x] >= 2) {
      dEnd = x;
      gapCols = 0;
    } else {
      gapCols += 1;
      if (gapCols >= wordGapCols) break;
    }
    if (x - dStart >= maxDigitWidth) break;
  }

  const sliceW = dEnd - dStart + 1;
  if (sliceW < 2) return null;

  const struct = analyzeKillDigitStructure(data, width, height, dStart, sliceW, yMin, inkH, 152, colInk);

  const numCanvas = document.createElement('canvas');
  numCanvas.width = sliceW + 32;
  numCanvas.height = height;
  const nctx = numCanvas.getContext('2d');
  nctx.fillStyle = '#FFFFFF';
  nctx.fillRect(0, 0, numCanvas.width, numCanvas.height);
  nctx.drawImage(cropCanvas, dStart, 0, sliceW, height, 16, 0, sliceW, height);

  return {
    canvas: numCanvas,
    singleDigitLikely: struct.singleDigitLikely,
    twoDigitLikely: struct.twoDigitLikely,
    looksLikeZero: struct.looksLikeZero,
    looksLikeOne: struct.looksLikeOne,
    looksLikeFive: struct.looksLikeFive,
    looksLikeSix: struct.looksLikeSix,
    sixStrict: struct.sixStrict,
    looksLikeNine: struct.looksLikeNine,
    looksLikeEleven: struct.looksLikeEleven,
  };
}

/**
 * Fast (~0.2ms) backward horizontal scan on dimmed Row 4 to locate the rightmost bright pixel
 * of the circular "Elims" stamp (+2px pad) across both 16:9 and 1604x720 aspect ratios.
 */
export function findElimsBadgeRightEdgeX(ctx, rect, band) {
  const fallback = rect.x + rect.w * 0.22;
  if (!ctx || !rect || !band) return fallback;
  const xMin = Math.max(0, Math.round(rect.x + rect.w * 0.08));
  const xMax = Math.min(ctx.canvas.width - 1, Math.round(rect.x + rect.w * 0.28));
  const y0 = Math.max(0, Math.round(band.y));
  const bh = Math.max(2, Math.min(ctx.canvas.height - y0, Math.round(band.h)));
  const bw = xMax - xMin;
  if (bw < 6 || bh < 4) return fallback;
  const data = ctx.getImageData(xMin, y0, bw, bh).data;
  // Scan backward from right edge; the white circle rim is consistently brighter than dimmed card bg
  for (let x = bw - 1; x >= 0; x -= 1) {
    let brightCount = 0;
    for (let y = 0; y < bh; y += 1) {
      const idx = (y * bw + x) * 4;
      const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (luma >= 145) brightCount += 1;
    }
    if (brightCount >= Math.max(2, Math.round(bh * 0.16))) {
      return Math.min(rect.x + rect.w * 0.29, xMin + x + 2);
    }
  }
  return fallback;
}

/**
 * Packs raw grayscale kill-digit crops from canvas into a single compact binary ArrayBuffer
 * matching Rust POST /api/engine/infer-kill-batch:
 *   [count: u8] repeated [slot: u8, row: u8, w: u16 LE, h: u16 LE, luma: w*h]
 */
export function packKillBatchBinary(ctx, cards = []) {
  const crops = [];
  for (const card of cards) {
    if (!card?.isOccupied || !card.slot || !Array.isArray(card.bands)) continue;
    // Dynamic wide band [60%..94%] supports 16:9 GameLoop/MSI (~68%) AND 20.3:9 scrcpy ultrawide (~78%-83%)
    const scanX = Math.max(0, Math.round(card.x + card.w * 0.60));
    const scanW = Math.max(16, Math.min(ctx.canvas.width - scanX, Math.round(card.w * 0.34)));
    for (let r = 0; r < Math.min(4, card.bands.length); r += 1) {
      const b = card.bands[r];
      const by = Math.max(0, Math.round(b.y - 1));
      const bh = Math.max(8, Math.min(ctx.canvas.height - by, Math.round(b.h + 2)));
      if (scanW <= 0 || bh <= 0 || crops.length >= 64) continue;
      const rgba = ctx.getImageData(scanX, by, scanW, bh).data;
      const fullLuma = new Uint8Array(scanW * bh);
      let minRowLuma = 255;
      let maxRowLuma = 0;
      for (let i = 0, p = 0; i < fullLuma.length; i += 1, p += 4) {
        const v = Math.round(rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114);
        fullLuma[i] = v;
        if (v < minRowLuma) minRowLuma = v;
        if (v > maxRowLuma) maxRowLuma = v;
      }
      // Find tight vertical ink bounds FIRST so padded band height (bh~28px) never inflates slash/2-digit gap checks
      const inkThresh = Math.max(minRowLuma + 22, Math.round(minRowLuma + (maxRowLuma - minRowLuma) * 0.42));
      let inkY0 = 0;
      let inkY1 = bh - 1;
      for (let y = 0; y < bh; y += 1) {
        let rInk = 0;
        for (let x = 0; x < scanW; x += 1) {
          if (fullLuma[y * scanW + x] >= inkThresh) rInk += 1;
        }
        if (rInk >= 3) {
          inkY0 = Math.max(0, y - 1);
          break;
        }
      }
      for (let y = bh - 1; y >= inkY0; y -= 1) {
        let rInk = 0;
        for (let x = 0; x < scanW; x += 1) {
          if (fullLuma[y * scanW + x] >= inkThresh) rInk += 1;
        }
        if (rInk >= 3) {
          inkY1 = Math.min(bh - 1, y + 1);
          break;
        }
      }
      const inkH = Math.max(8, inkY1 - inkY0 + 1);

      // Locate horizontal bright ink runs within tight inkY0..inkY1, then anchor right AFTER the IGN->"/X" gap
      const allRuns = [];
      let inRun = false;
      let rStart = 0;
      for (let x = 0; x < scanW; x += 1) {
        let cnt = 0;
        for (let y = inkY0; y <= inkY1; y += 1) {
          if (fullLuma[y * scanW + x] >= inkThresh) cnt += 1;
        }
        if (cnt >= 2) {
          if (!inRun) {
            inRun = true;
            rStart = x;
          }
        } else if (inRun) {
          allRuns.push({ s: rStart, e: x - 1, w: x - rStart });
          inRun = false;
        }
      }
      if (inRun) allRuns.push({ s: rStart, e: scanW - 1, w: scanW - rStart });

      // Wide gap separates left IGN tail from "/X Eliminations" (never mistake "1"->"Eliminations" ~12px gap)
      const minGapPx = Math.max(10, Math.round(card.w * 0.052));
      let anchorIdx = 0;
      for (let i = 1; i < allRuns.length; i += 1) {
        const gap = allRuns[i].s - allRuns[i - 1].e;
        if (gap >= minGapPx && allRuns[i].s <= Math.round(scanW * 0.72)) {
          anchorIdx = i;
        }
      }
      const runs = allRuns.slice(anchorIdx);

      // Pick the digit run using tight inkH (prevents padded bh from gluing "2"+"E" or failing to skip thick "/")
      const slashMaxW = Math.max(6, Math.round(inkH * 0.58));
      const twoDigGap = Math.max(2, Math.min(4, Math.round(inkH * 0.24)));
      let dx0 = Math.round(scanW * 0.31);
      let dx1 = Math.min(scanW - 1, Math.round(scanW * 0.65));
      if (runs.length >= 2 && runs[0].w <= slashMaxW) {
        dx0 = Math.max(0, runs[1].s - 2);
        let endIdx = runs[1].e;
        // Include second digit of a 2-digit number (e.g. "10", "11") only when tight (< 0.24*inkH)
        if (runs.length >= 3 && runs[2].s - runs[1].e <= twoDigGap && runs[2].e - runs[1].s <= Math.round(inkH * 1.15)) {
          endIdx = runs[2].e;
        }
        dx1 = Math.min(scanW - 1, endIdx + 2);
      } else if (runs.length === 1) {
        dx0 = Math.max(0, runs[0].s - 2);
        dx1 = Math.min(scanW - 1, Math.min(runs[0].e + 2, dx0 + Math.round(inkH * 1.15)));
      }
      let kw = Math.max(6, dx1 - dx0 + 1);
      // Trim excess vertical black margin inside inkY0..inkY1 around the selected digit column
      let ty0 = inkY0;
      let ty1 = inkY1;
      for (let y = inkY0; y <= inkY1; y += 1) {
        let rowInk = 0;
        for (let x = 0; x < kw; x += 1) {
          if (fullLuma[y * scanW + (dx0 + x)] >= inkThresh) rowInk += 1;
        }
        if (rowInk >= 1) {
          ty0 = Math.max(inkY0, y - 1);
          break;
        }
      }
      for (let y = inkY1; y >= ty0; y -= 1) {
        let rowInk = 0;
        for (let x = 0; x < kw; x += 1) {
          if (fullLuma[y * scanW + (dx0 + x)] >= inkThresh) rowInk += 1;
        }
        if (rowInk >= 1) {
          ty1 = Math.min(inkY1, y + 1);
          break;
        }
      }
      const kh = ty1 - ty0 + 1 >= 8 ? ty1 - ty0 + 1 : inkH;
      const ky0 = kh === inkH ? inkY0 : ty0;
      const luma = new Uint8Array(kw * kh);
      // Contrast-stretch raw luma [minRowLuma..maxRowLuma] -> [0..255] so dimmed/eliminated
      // cards aren't near-black (0.07..0.28) when evaluated by Rust ONNX.
      const dynRange = Math.max(20, maxRowLuma - minRowLuma);
      for (let y = 0; y < kh; y += 1) {
        for (let x = 0; x < kw; x += 1) {
          const rawV = fullLuma[(ky0 + y) * scanW + (dx0 + x)];
          luma[y * kw + x] = Math.max(0, Math.min(255, Math.round(((rawV - minRowLuma) * 255) / dynRange)));
        }
      }
      crops.push({ slot: Number(card.slot) & 0xff, row: r & 0xff, w: kw, h: kh, luma });
    }
  }
  if (crops.length === 0) return null;
  let totalBytes = 1;
  for (const c of crops) totalBytes += 6 + c.luma.length;
  const buf = new Uint8Array(totalBytes);
  const view = new DataView(buf.buffer);
  buf[0] = crops.length;
  let pos = 1;
  for (const c of crops) {
    buf[pos] = c.slot;
    buf[pos + 1] = c.row;
    view.setUint16(pos + 2, c.w, true);
    view.setUint16(pos + 4, c.h, true);
    pos += 6;
    buf.set(c.luma, pos);
    pos += c.luma.length;
  }
  return buf.buffer;
}

export async function readSpectatorCardKills(
  worker,
  canvas,
  ctx,
  rect,
  isDimmedCard = false,
  bgMedian = 25,
  cacheSlotKey = null,
  visualIdentitiesForSlot = null
) {
  // Always detect dimmed dead-teammate rows dynamically above card background so faint rows aren't skipped
  const rowThresh = isDimmedCard ? Math.max(40, Math.min(54, Math.round(bgMedian + 24))) : 60;
  const bands = detectActiveRowBands(
    ctx,
    rect.x + rect.w * 0.63,
    rect.y + rect.h * 0.03,
    rect.w * 0.35,
    rect.h * 0.94,
    4,
    false,
    rowThresh
  );

  // Resolve true player_uid per visible row via 64x16 Sobel + 4x4 ZNCC bipartite matching
  // so row re-ordering inside PUBG cards NEVER replays one player's cached kill onto another.
  const matchedByRow = new Array(bands.length).fill(null);
  if (Array.isArray(visualIdentitiesForSlot) && visualIdentitiesForSlot.length > 0 && bands.length > 0) {
    const ix = rect.x + rect.w * 0.138;
    const visibleTemplates = bands.map((b, rIdx) => {
      const rx = isDimmedCard && rIdx === 3 ? findElimsBadgeRightEdgeX(ctx, rect, b) : ix;
      const rw = Math.max(12, rect.x + rect.w * 0.695 - rx);
      return extractSobelTemplateFromCanvas(ctx, rx, b.y - 1, rw, b.h + 2);
    });
    const assigns = matchRowsBipartiteZncc(visibleTemplates, visualIdentitiesForSlot);
    for (const a of assigns) {
      if (a.zncc >= 0.25) {
        matchedByRow[a.rowIndex] = a;
      }
    }
  }

  let sumKills = 0;
  const playerKills = [];
  const rawKillLines = [];
  const rowConfs = [];
  const rowDigitConfs = [];
  const rowMaxLumas = [];
  let hasFailedKillRow = false;
  let allRowsHaveElimWord = bands.length > 0;
  const kx = rect.x + rect.w * 0.708;
  // Extend slightly past card right border (up to 1.013*w) so the trailing 'ns' of "Eliminations" is never clipped
  const kw = Math.max(12, Math.min(canvas.width - kx, rect.w * 0.305));

  for (let bandIdx = 0; bandIdx < bands.length; bandIdx += 1) {
    const band = bands[bandIdx];
    // Sample real per-row brightness from the fixed-width "/X Eliminations" strip (0.71..0.98*w)
    // combined with the top-16 brightest pixels of the IGN strip so short names ("Kid", "DBest",
    // "VPZapan") NEVER fall below the 96th percentile into black background.
    const killX0 = Math.max(0, Math.round(rect.x + rect.w * 0.71));
    const killW0 = Math.max(8, Math.min(canvas.width - killX0, Math.round(rect.w * 0.275)));
    const ly0 = Math.max(0, Math.round(band.y));
    const lh0 = Math.max(2, Math.min(canvas.height - ly0, Math.round(band.h)));
    const kData = ctx.getImageData(killX0, ly0, killW0, lh0).data;
    const topKillLumas = [];
    for (let i = 0; i < kData.length; i += 4) {
      const lum = Math.max(kData[i], kData[i + 1], kData[i + 2]);
      if (topKillLumas.length < 24) {
        topKillLumas.push(lum);
        if (topKillLumas.length === 24) topKillLumas.sort((a, b) => a - b);
      } else if (lum > topKillLumas[0]) {
        topKillLumas[0] = lum;
        for (let k = 0; k < 23 && topKillLumas[k] > topKillLumas[k + 1]; k += 1) {
          const tmp = topKillLumas[k];
          topKillLumas[k] = topKillLumas[k + 1];
          topKillLumas[k + 1] = tmp;
        }
      }
    }
    const killMeanTop =
      topKillLumas.length > 0
        ? topKillLumas.reduce((s, v) => s + v, 0) / topKillLumas.length
        : isDimmedCard
        ? 90
        : 210;
    const ignX0 = Math.max(0, Math.round(rect.x + rect.w * (isDimmedCard && bandIdx === 3 ? 0.22 : 0.14)));
    const ignW0 = Math.max(6, Math.min(canvas.width - ignX0, Math.round(rect.w * 0.52)));
    const iData = ctx.getImageData(ignX0, ly0, ignW0, lh0).data;
    const topIgnLumas = [];
    for (let i = 0; i < iData.length; i += 8) {
      const lum = Math.max(iData[i], iData[i + 1], iData[i + 2]);
      if (topIgnLumas.length < 18) {
        topIgnLumas.push(lum);
        if (topIgnLumas.length === 18) topIgnLumas.sort((a, b) => a - b);
      } else if (lum > topIgnLumas[0]) {
        topIgnLumas[0] = lum;
        for (let k = 0; k < 17 && topIgnLumas[k] > topIgnLumas[k + 1]; k += 1) {
          const tmp = topIgnLumas[k];
          topIgnLumas[k] = topIgnLumas[k + 1];
          topIgnLumas[k + 1] = tmp;
        }
      }
    }
    const ignMeanTop =
      topIgnLumas.length > 0
        ? topIgnLumas.reduce((s, v) => s + v, 0) / topIgnLumas.length
        : killMeanTop;
    const rowPeakLuma = Math.max(killMeanTop, ignMeanTop);
    rowMaxLumas.push(Math.round(rowPeakLuma));

    const rowUid = matchedByRow[bandIdx]?.playerUid || `row_${bandIdx}`;
    // Measure per-row peak luma & 80-point digit-focused pixel signature keyed by stable player_uid
    const bx = Math.max(0, Math.round(kx));
    const by = Math.max(0, Math.round(band.y));
    const bw = Math.max(4, Math.min(canvas.width - bx, Math.round(kw * 0.45)));
    const bh = Math.max(2, Math.min(canvas.height - by, Math.round(band.h)));
    const bData = ctx.getImageData(bx, by, bw, bh).data;
    const rowSig = computeKillStripSignature(bData, bw, bh);
    const cacheKey = cacheSlotKey ? `${cacheSlotKey}:${rowUid}` : null;
    if (cacheKey) {
      const hit = rowKillHashCache.get(cacheKey);
      if (hit && hit.hasElimWord && hit.conf >= 72 && isKillSigMatch(hit.sig, rowSig)) {
        rawKillLines.push(`${hit.rawLine} [px-cache]`);
        playerKills.push(hit.kills);
        rowConfs.push(hit.conf);
        rowDigitConfs.push(hit.conf);
        if (!hit.cleanRow) allRowsHaveElimWord = false;
        sumKills += hit.kills;
        continue;
      }
    }
    let bandPeak = 0;
    for (let i = 0; i < bData.length; i += 8) {
      const m = Math.max(bData[i], bData[i + 1], bData[i + 2]);
      if (m > bandPeak) bandPeak = m;
    }
    const rowBgMargin = isDimmedCard || bandPeak < 175 ? 5 : 12;

    const scale = Math.max(2.0, Math.min(5.0, 56 / Math.max(8, band.h)));
    const crop = prepareOcrCropCanvas(canvas, kx, band.y - 1, kw, band.h + 2, {
      scale,
      mode: 'max',
      adaptiveBg: true,
      autoStretch: true,
      bgMargin: rowBgMargin,
      pad: 14,
    });
    eraseLeadingSlashFromCrop(crop, isDimmedCard);
    const killTKey = `kill|${Math.round(rect.x / 40)}|${Math.round(rect.y / 40)}|${bandIdx}`;
    applyTemporalCropMedian(killTKey, crop);
    await setWorkerParamsCached(worker, { whitelist: '', psm: '7', noDawg: false });
    const res = await worker.recognize(crop);
    let rowConf = Number(res?.data?.confidence) || 0;
    const rawLine = String(res?.data?.text || '').trim();
    const isZoneBanner = /play\s*zone|pl[eéa]g?\s*zone|restricting|safe\s*zone/i.test(rawLine);
    const rawLeadToken = rawLine.replace(/^[/?\\+\s]+/, '').split(/\s+/)[0] || '';
    const hasElimWord =
      !isZoneBanner && (/[A-Za-z}]{4,}/.test(rawLine) || /elim|imin|minat|natio|mos|mtr/i.test(rawLine));
    let kills = isZoneBanner ? null : parseKillLineString(rawLine);
    // Prefer Tesseract's confidence on the leading digit token itself so a slightly clipped "Eliminations"
    // suffix does not falsely drag a crisp "0" or "2" below LOW_CONFIDENCE.
    const firstWord = Array.isArray(res?.data?.words) ? res.data.words[0] : null;
    const firstWordConf =
      kills !== null &&
      hasElimWord &&
      firstWord &&
      /^\d{1,2}$/.test(String(firstWord.text || '').replace(/^[/?\\+\s]+/, '').trim())
        ? Number(firstWord.confidence) || 0
        : 0;
    let digitConf = Math.max(rowConf, firstWordConf);
    if (firstWordConf >= 75) rowConf = Math.max(rowConf, Math.round(firstWordConf * 0.92));
    let digitRaw = '';
    let digitVerifiedByIso = false;

    // Isolate the digit token strictly before "Eliminations" when OCR missed it, read ambiguous 5/9/6/3/1-slash, or hit brackets
    // Guard dimmed OUT cards: always re-verify kills === 1 on dimmed cards so a faint '/0' never slips in as '1'
    const suspiciousDigit =
      !isZoneBanner &&
      (hasElimWord || !isDimmedCard) &&
      (kills === null ||
        kills === 9 ||
        kills === 6 ||
        kills === 3 ||
        kills >= 15 ||
        (kills === 1 && /[|\]!lI]/.test(rawLeadToken)) ||
        /^[|!lI]+$/.test(rawLeadToken) ||
        /^[§?{}[\]()]/.test(rawLeadToken) ||
        /[§?{}[\]]/.test(rawLeadToken));
    const rawLooksLikeOneToken = kills === 1 || /^[|!lI1L][,.;:'`]*$/.test(rawLeadToken);
    if (suspiciousDigit) {
      const iso = isolateKillDigitCrop(crop);
      let resolvedDigit = null;
      if (iso) {
        if (iso.looksLikeZero) {
          resolvedDigit = 0;
          digitRaw = 'struct:0';
        } else if (iso.looksLikeFive) {
          resolvedDigit = 5;
          digitRaw = 'struct:5';
        } else if (iso.looksLikeNine && (kills === null || kills === 6 || kills === 9 || kills === 8)) {
          resolvedDigit = 9;
          digitRaw = 'struct:9';
        } else if (iso.looksLikeSix && !rawLooksLikeOneToken && (kills !== 9 || iso.sixStrict)) {
          resolvedDigit = 6;
          digitRaw = 'struct:6';
        } else {
          await setWorkerParamsCached(worker, {
            whitelist: '0123456789',
            psm: iso.singleDigitLikely ? '10' : '8',
            noDawg: true,
          });
          const numRes = await worker.recognize(iso.canvas);
          const isoConf = Number(numRes?.data?.confidence) || 0;
          rowConf = Math.max(rowConf, isoConf);
          digitConf = isoConf > 0 ? isoConf : digitConf;
          digitRaw = String(numRes?.data?.text || '').trim();
          let dMatch = digitRaw.replace(/\D/g, '').slice(0, 2);
          if (
            !iso.twoDigitLikely &&
            dMatch.length >= 2 &&
            (iso.singleDigitLikely || (rawLeadToken.length <= 1 && (dMatch[0] === '1' || dMatch[0] === '7')))
          ) {
            dMatch = iso.singleDigitLikely ? dMatch[0] : dMatch.slice(1);
          }
          if (dMatch.length === 1 && iso.looksLikeEleven && dMatch === '1') {
            dMatch = '11';
          } else if (!dMatch && iso.looksLikeEleven) {
            dMatch = '11';
          }
          if (dMatch) {
            resolvedDigit = clampInt(dMatch, 0, 25, 0);
          } else if (iso.looksLikeOne && /^[|!lI1]+$/.test(rawLeadToken)) {
            resolvedDigit = 1;
            digitRaw = 'struct:1';
          }
        }
      }

      // If primary crop still failed or returned empty (e.g. '§' thin stroke), retry softer luma isolated digit
      if (resolvedDigit === null) {
        const softCrop = prepareOcrCropCanvas(canvas, kx, band.y - 1, kw, band.h + 2, {
          scale: Math.max(2.6, Math.min(5.5, 64 / Math.max(8, band.h))),
          mode: 'luma',
          adaptiveBg: true,
          autoStretch: true,
          bgMargin: 4,
          pad: 14,
        });
        eraseLeadingSlashFromCrop(softCrop, isDimmedCard);
        const softIso = isolateKillDigitCrop(softCrop);
        if (softIso) {
          if (softIso.looksLikeZero) {
            resolvedDigit = 0;
            digitRaw = digitRaw ? `${digitRaw}/struct:0` : 'struct:0';
          } else if (softIso.looksLikeFive) {
            resolvedDigit = 5;
            digitRaw = digitRaw ? `${digitRaw}/struct:5` : 'struct:5';
          } else if (softIso.looksLikeNine && (kills === null || kills === 6 || kills === 9 || kills === 8)) {
            resolvedDigit = 9;
            digitRaw = digitRaw ? `${digitRaw}/struct:9` : 'struct:9';
          } else if (softIso.looksLikeSix && !rawLooksLikeOneToken && (kills !== 9 || softIso.sixStrict)) {
            resolvedDigit = 6;
            digitRaw = digitRaw ? `${digitRaw}/struct:6` : 'struct:6';
          } else {
            await setWorkerParamsCached(worker, {
              whitelist: '0123456789',
              psm: softIso.singleDigitLikely ? '10' : '8',
              noDawg: true,
            });
            const sRes = await worker.recognize(softIso.canvas);
            const softConf = Number(sRes?.data?.confidence) || 0;
            rowConf = Math.max(rowConf, softConf);
            digitConf = softConf > 0 ? Math.max(digitConf, softConf) : digitConf;
            const sDigits = String(sRes?.data?.text || '').replace(/\D/g, '');
            digitRaw = digitRaw ? `${digitRaw}|${sDigits}` : `s:${sDigits}`;
            if (sDigits) {
              let finalStr = softIso.singleDigitLikely ? sDigits[0] : sDigits.slice(0, 2);
              if (finalStr === '1' && softIso.looksLikeEleven) finalStr = '11';
              resolvedDigit = clampInt(finalStr, 0, 25, 0);
            } else if (softIso.looksLikeEleven) {
              resolvedDigit = 11;
            } else if (softIso.looksLikeOne && /^[|!lI1]+$/.test(rawLeadToken)) {
              resolvedDigit = 1;
              digitRaw = digitRaw ? `${digitRaw}/struct:1` : 'struct:1';
            }
          }
        }
      }

      const isShortBG =
        rawLeadToken.length <= 2 &&
        !/elim|imin|bimin|gimin/i.test(rawLeadToken) &&
        /^[BbGg]/.test(rawLeadToken);
      const isAmbiguousSlashOrBracketOne =
        kills === 1 && (/[|\][!lI{}()]/.test(rawLeadToken) || /^[|!lI]+$/.test(rawLeadToken));
      if (resolvedDigit !== null) {
        digitVerifiedByIso = true;
        // Structural verification (looksLikeZero/One/Five/Nine/Six) is immune to clipped "Eliminations" word noise
        if (digitRaw.startsWith('struct:') || digitRaw.includes('/struct:')) {
          digitConf = Math.max(digitConf, 84);
          rowConf = Math.max(rowConf, 80);
        }
        // PUBG condensed '6' often reads as 'B' on full-line OCR and '0' on isolated digits — never wipe 'B'/'G' down to 0
        kills = resolvedDigit === 0 && hasElimWord && isShortBG ? 6 : resolvedDigit;
      } else if (isAmbiguousSlashOrBracketOne) {
        // NEVER commit phantom +1 when '|' / '[1]' / '1]' failed isolated digit verification ([d:s:])!
        kills = null;
      } else if (kills === null) {
        kills = hasElimWord && isShortBG ? 6 : 0;
      }
    }
    const isBareElimWord = /^[A-Za-z]{4,}$/.test(rawLine);
    let rowFailed = false;
    if (isZoneBanner || kills === null || isBareElimWord || (kills >= 15 && !hasElimWord)) {
      kills = 0;
      rowFailed = true;
      hasFailedKillRow = true;
    }
    const hasBracketNoise = /^[§?{}[\]()]/.test(rawLeadToken) || /[§?{}[\]]/.test(rawLeadToken);
    const cleanRow = Boolean(hasElimWord && !isBareElimWord && !rowFailed && (!hasBracketNoise || digitVerifiedByIso));
    if (!cleanRow) allRowsHaveElimWord = false;
    const finalConf = rowFailed ? 35 : rowConf > 0 ? Math.min(100, Math.round(rowConf)) : 50;
    const finalDigitConf = rowFailed ? 35 : digitConf > 0 ? Math.min(100, Math.round(digitConf)) : finalConf;
    // Never poison px-cache with empty, bare-word, clipped, unanchored, structural fallback, or low-confidence reads
    const usedStructFallback = /struct:/i.test(digitRaw || '');
    if (cacheKey && rawLine && hasElimWord && !isBareElimWord && !rowFailed && cleanRow && !usedStructFallback && finalConf >= 72) {
      if (rowKillHashCache.size > 256) rowKillHashCache.clear();
      rowKillHashCache.set(cacheKey, { sig: rowSig, kills, conf: finalConf, rawLine, hasElimWord: true, cleanRow });
    }
    rawKillLines.push(digitRaw ? `${rawLine} [d:${digitRaw}]` : rawLine);
    playerKills.push(kills);
    rowConfs.push(finalConf);
    rowDigitConfs.push(finalDigitConf);
    sumKills += kills;
  }

  const avgConf = rowConfs.length > 0 ? Math.round(rowConfs.reduce((a, b) => a + b, 0) / rowConfs.length) : 85;
  const minDigitConf = rowDigitConfs.length > 0 ? Math.min(...rowDigitConfs) : avgConf;
  return {
    totalKills: sumKills,
    playerKills,
    bands,
    matchedByRow,
    rowMaxLumas,
    rawKillLines,
    avgConf,
    minDigitConf,
    rowBandCount: bands.length,
    hasFailedKillRow,
    allRowsHaveElimWord,
  };
}

function repairGridAscendingSlots(pixelCards) {
  const occ = pixelCards.filter((c) => c.isOccupied);
  if (occ.length < 2) return;
  let bestIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < occ.length; i += 1) {
    const si = Number(occ[i].slot) || 0;
    if (si < 1 || si > 25) continue;
    let matches = 0;
    for (let j = 0; j < occ.length; j += 1) {
      const sj = Number(occ[j].slot) || 0;
      const diff = j - i;
      if (
        sj >= 1 &&
        ((diff >= 0 && sj >= si + diff && sj <= si + diff + 3) ||
          (diff < 0 && sj <= si + diff && sj >= si + diff - 3))
      ) {
        matches += 1;
      }
    }
    if (matches > bestScore) {
      bestScore = matches;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return;
  const anchorSlot = Number(occ[bestIdx].slot);
  // First clear any non-monotonic / duplicate / extreme-jump outliers relative to dominant ascending chain
  for (let i = 0; i < occ.length; i += 1) {
    const cur = Number(occ[i].slot) || 0;
    if (cur < 1) continue;
    const diff = i - bestIdx;
    const expected = anchorSlot + diff;
    const extremeJump = bestScore >= 3 && Math.abs(cur - expected) >= 4;
    // Only treat cur<=2 as impossible on Page 2/3 (anchorSlot >= 11), never on Page 1 where Slot #02 sits beside #04-#08
    const impossibleLow = bestScore >= 3 && anchorSlot >= 11 && cur <= 2;
    let breaksChainNeighbor = false;
    if (diff > 0 && i !== bestIdx) {
      for (let j = i + 1; j < occ.length; j += 1) {
        const sj = Number(occ[j].slot) || 0;
        const expJ = anchorSlot + (j - bestIdx);
        if (sj >= 1 && Math.abs(sj - expJ) <= 1 && cur >= sj) {
          breaksChainNeighbor = true;
          break;
        }
      }
    }
    if ((diff > 0 && cur < expected) || (diff < 0 && cur > expected) || extremeJump || impossibleLow || breaksChainNeighbor) {
      occ[i].slot = null;
    }
  }
  // Fill missing slots strictly sandwiched between two valid anchors matching exact step count (e.g. 16, ?, ?, 19 -> 17, 18)
  // Never blindly propagate prev+1 / next-1 onto unbracketed edge cards, which invents phantom DNS slots (e.g. [?, 04] -> 03 when 03 is absent!).
  for (let i = 0; i < occ.length; i += 1) {
    const prev = Number(occ[i].slot) || 0;
    if (prev < 1) continue;
    let nextIdx = -1;
    for (let j = i + 1; j < occ.length; j += 1) {
      if ((Number(occ[j].slot) || 0) >= 1) {
        nextIdx = j;
        break;
      }
    }
    if (nextIdx > i + 1) {
      const next = Number(occ[nextIdx].slot) || 0;
      const gapCards = nextIdx - i;
      if (next - prev === gapCards) {
        for (let k = 1; k < gapCards; k += 1) {
          occ[i + k].slot = prev + k;
        }
      }
    }
  }
  // Final duplicate & strict monotonic sanity guard so stale/noisy duplicates can never persist on the same screen
  const seenSlots = new Set();
  let lastValid = 0;
  for (let i = 0; i < occ.length; i += 1) {
    const cur = Number(occ[i].slot) || 0;
    if (cur < 1 || cur > 25) continue;
    if (cur <= lastValid || seenSlots.has(cur)) {
      occ[i].slot = null;
    } else {
      seenSlots.add(cur);
      lastValid = cur;
    }
  }
}

/**
 * Full single-frame extraction pass on one Spectator screenshot/video canvas.
 * Detects grid layout, health status, `Team YY` counter, occupied slots, kills, and eliminated flags.
 */
/**
 * Pixel-level cross-column guard against half-scrolled frames where cards are cut in half
 * (causing upper-row player kills to bleed into the lower card's crop box, e.g. #10 -> #13).
 * Clean cards never share a sharp quiet-row downward step >= 11.5 luma at the same interior Y across >= 2 columns.
 */
function detectHalfCutGrid(ctx, occupiedCards = []) {
  if (!ctx || !Array.isArray(occupiedCards) || occupiedCards.length < 2) {
    return { isHalfCut: false, row: -1, cutYPct: 0, matchedCols: 0, maxDrop: 0 };
  }
  const { width: cw, height: ch } = ctx.canvas;
  const rows = [[], [], []];
  for (const c of occupiedCards) {
    const r = Math.floor((Number(c?.index) || 0) / 3);
    if (r >= 0 && r < 3 && c.w >= 48 && c.h >= 48) rows[r].push(c);
  }

  const probeCard = (rect) => {
    const x0 = Math.max(0, Math.round(rect.x + rect.w * 0.08));
    const x1 = Math.min(cw, Math.round(rect.x + rect.w * 0.92));
    const y0 = Math.max(0, Math.round(rect.y));
    const y1 = Math.min(ch, Math.round(rect.y + rect.h));
    const rw = x1 - x0;
    const rh = y1 - y0;
    if (rw < 30 || rh < 48) return null;
    const data = ctx.getImageData(x0, y0, rw, rh).data;
    const rowMean = new Float32Array(rh);
    const rowP95 = new Float32Array(rh);
    const strideX = Math.max(2, Math.floor(rw / 64));
    const sampleBuf = [];
    for (let y = 0; y < rh; y += 1) {
      sampleBuf.length = 0;
      let sum = 0;
      const base = y * rw * 4;
      for (let x = 0; x < rw; x += strideX) {
        const i = base + x * 4;
        const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        sum += l;
        sampleBuf.push(l);
      }
      if (sampleBuf.length === 0) continue;
      rowMean[y] = sum / sampleBuf.length;
      sampleBuf.sort((a, b) => a - b);
      rowP95[y] = sampleBuf[Math.min(sampleBuf.length - 1, Math.floor(sampleBuf.length * 0.95))];
    }
    const quiet = [];
    for (let y = 0; y < rh; y += 1) {
      if (rowP95[y] < 85) quiet.push(rowMean[y]);
    }
    if (quiet.length < 6) return null;
    quiet.sort((a, b) => a - b);
    const cardBg = quiet[Math.floor(quiet.length * 0.2)];

    // Strictly interior scan [30%..78%] prevents MSI App Player's clean top card border (~24%-26%)
    // from triggering false HALF_CUT_GRID_SKIP. A real half-cut always splits populated rows above AND below.
    const s0 = Math.round(rh * 0.30);
    const s1 = Math.round(rh * 0.78) - 7;
    let bestDrop = 0;
    let bestY = -1;
    for (let y = s0; y < s1; y += 1) {
      const pMax = Math.max(rowP95[y], rowP95[y + 1], rowP95[y + 2]);
      if (pMax >= 90) continue;
      const topM = (rowMean[y] + rowMean[y + 1] + rowMean[y + 2]) / 3;
      const botM = (rowMean[y + 4] + rowMean[y + 5] + rowMean[y + 6]) / 3;
      const d = topM - botM;
      if (d > bestDrop && topM >= cardBg + 7.5 && botM <= cardBg + 5.5) {
        let hasAbove = false;
        for (let ay = 0; ay < y - 4; ay += 1) {
          if (rowP95[ay] >= 115) {
            hasAbove = true;
            break;
          }
        }
        if (!hasAbove) continue;
        let hasBelow = false;
        for (let by = y + 8; by < rh; by += 1) {
          if (rowP95[by] >= 115) {
            hasBelow = true;
            break;
          }
        }
        if (!hasBelow) continue;
        bestDrop = d;
        bestY = y;
      }
    }
    if (bestY < 0 || bestDrop < 11.5) return null;
    return { drop: bestDrop, yPct: (bestY / rh) * 100 };
  };

  for (let r = 0; r < 3; r += 1) {
    if (rows[r].length < 2) continue;
    const hits = rows[r].map(probeCard).filter(Boolean);
    if (hits.length < 2) continue;
    for (let i = 0; i < hits.length; i += 1) {
      const cluster = hits.filter((h) => Math.abs(h.yPct - hits[i].yPct) <= 3.5);
      if (cluster.length >= 2) {
        const avgYPct = cluster.reduce((a, b) => a + b.yPct, 0) / cluster.length;
        const maxDrop = Math.max(...cluster.map((h) => h.drop));
        return {
          isHalfCut: true,
          row: r,
          cutYPct: Number(avgYPct.toFixed(1)),
          matchedCols: cluster.length,
          maxDrop: Number(maxDrop.toFixed(1)),
        };
      }
    }
  }
  return { isHalfCut: false, row: -1, cutYPct: 0, matchedCols: 0, maxDrop: 0 };
}

export async function scanSpectatorCanvas(
  canvas,
  crop = EMULATOR_CROP_PRESETS.auto,
  worker = null,
  options = {}
) {
  const {
    slotCacheByCell = null,
    skipSlotOcrIfCached = false,
    sheetRows = null,
    ignCacheBySlot = null,
    visualIdentitiesBySlot = null,
    extractIgns = false,
    settledOutMap = null,
    skipSlotsSet = null,
    aliveSlotsSet = null,
    isScrollingSource = false,
  } = options;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const diag = computeFrameDiagnostics(ctx, width, height);
  const baseLayout = computeSpectatorGridLayout(width, height, crop, 0);

  if (diag.meanLuma < 8 || diag.lumaStd < 4) {
    return {
      ok: false,
      diag,
      layout: baseLayout,
      remainingTeams: null,
      remainingPlayers: null,
      cards: [],
      occupiedCount: 0,
      reason: 'BLACK_OR_MINIMIZED',
    };
  }

  // Check if the emulator transitioned from Spectator Grid into the official PUBG Post-Match Result screen first
  const postGeo = detectPostMatchResultScreen(ctx, width, height);
  if (postGeo) {
    const ownPostWorker = worker ? null : await createWorker('eng');
    const postExec =
      worker && typeof worker.withWorker === 'function'
        ? worker
        : createSerializedWorkerExecutor(worker || ownPostWorker);
    try {
      const postMatch = await extractPostMatchTopTwoFromCanvas(
        canvas,
        ctx,
        postExec,
        sheetRows || [],
        postGeo
      );
      return {
        ok: true,
        diag,
        layout: baseLayout,
        postGeo,
        isPostMatchResult: true,
        postMatch,
        remainingTeams: 1,
        remainingPlayers: null,
        cards: [],
        occupiedCount: 0,
        reason: 'POST_MATCH_RESULTS',
      };
    } finally {
      if (ownPostWorker) {
        await ownPostWorker.terminate().catch(() => {});
      }
    }
  }

  const autoLayout = crop?.autoDetect !== false ? autoDetectSpectatorGrid(ctx, width, height, crop) : null;
  let layout = autoLayout || baseLayout;

  let pixelCards = layout.cards.map((rect) => ({
    ...rect,
    ...inspectSpectatorCardState(ctx, rect),
    slot: null,
    totalKills: 0,
    playerKills: [0, 0, 0, 0],
    players: [],
  }));

  let occupiedCards = pixelCards.filter((c) => c.isOccupied);
  // Safety auto-heal: if a manual preset yields <3 cards on a resized window, run Auto-Fit before failing
  if (occupiedCards.length < 3 && !autoLayout) {
    const fallbackAuto = autoDetectSpectatorGrid(ctx, width, height, EMULATOR_CROP_PRESETS.auto);
    if (fallbackAuto) {
      layout = fallbackAuto;
      pixelCards = layout.cards.map((rect) => ({
        ...rect,
        ...inspectSpectatorCardState(ctx, rect),
        slot: null,
        totalKills: 0,
        playerKills: [0, 0, 0, 0],
        players: [],
      }));
      occupiedCards = pixelCards.filter((c) => c.isOccupied);
    }
  }

  if (occupiedCards.length < 2) {
    return {
      ok: false,
      diag,
      layout,
      remainingTeams: null,
      remainingPlayers: null,
      cards: pixelCards,
      occupiedCount: occupiedCards.length,
      reason: 'NO_SPECTATOR_GRID',
    };
  }

  // Reject half-scrolled frames BEFORE OCR/ONNX/Beta Elims so upper-row kills can never bleed into lower cards
  const halfCut = detectHalfCutGrid(ctx, occupiedCards);
  if (halfCut.isHalfCut) {
    return {
      ok: false,
      diag,
      layout,
      halfCut,
      remainingTeams: null,
      remainingPlayers: null,
      cards: pixelCards,
      occupiedCount: occupiedCards.length,
      reason: 'HALF_CUT_GRID_SKIP',
    };
  }

  const ownWorker = worker ? null : await createWorker('eng');
  const exec =
    worker && typeof worker.withWorker === 'function'
      ? worker
      : createSerializedWorkerExecutor(worker || ownWorker);
  let counter = { remainingTeams: null, remainingPlayers: null };
  const bandsByCard = new Map();
  try {
    const ignPrefetchByIndex = new Map();

    // PHASE 1: Read Team counter + raw slot numbers in parallel across worker pool
    const phase1Tasks = [
      exec.withWorker((w) => readSpectatorTeamCounter(w, canvas, layout.teamCounterRect)).then((res) => {
        counter = res;
      }),
      ...pixelCards
        .filter((card) => card.isOccupied)
        .map(async (card) => {
          const cachedSlot = slotCacheByCell ? slotCacheByCell.get(card.index) : null;
          if (skipSlotOcrIfCached && cachedSlot >= 1 && cachedSlot <= 25) {
            card.slot = cachedSlot;
          } else {
            card.slot = await exec.withWorker((w) => readSpectatorCardSlot(w, canvas, card));
          }
        }),
    ];
    await Promise.all(phase1Tasks);

    // PHASE 2: Repair ascending order across the grid BEFORE caching IGNs or reading kills
    repairGridAscendingSlots(pixelCards);

    // Rescue any remaining null outlier slot:
    // 1) On stationary screens, prefer cached cell slot if it fits strictly in ascending order between neighbors.
    // 2) Only use Sheet IGN lookup on dimmed/OUT cards (never guess a phantom DNS slot like #09 on a bright living card
    //    when Sheets IGNs may be stale/swapped; a bright living card's real slot digit will be read on the next frame).
    const fitsGridNeighbors = (targetCard, candidateSlot) => {
      if (!candidateSlot || candidateSlot < 1 || candidateSlot > 25) return false;
      if (pixelCards.some((c) => c !== targetCard && c.slot === candidateSlot)) return false;
      let prevSlot = 0;
      let nextSlot = 26;
      for (const c of pixelCards) {
        if (!c.isOccupied || !c.slot || c === targetCard) continue;
        if (c.index < targetCard.index && c.slot > prevSlot) prevSlot = c.slot;
        if (c.index > targetCard.index && c.slot < nextSlot) nextSlot = c.slot;
      }
      return candidateSlot > prevSlot && candidateSlot < nextSlot;
    };
    if (!isScrollingSource && slotCacheByCell) {
      for (const c of pixelCards) {
        if (!c.isOccupied || c.slot) continue;
        const cachedSlot = slotCacheByCell.get(c.index);
        if (cachedSlot && fitsGridNeighbors(c, cachedSlot)) {
          c.slot = cachedSlot;
        }
      }
    }
    if (sheetRows && sheetRows.length > 0) {
      const rescueCards = pixelCards.filter((c) => c.isOccupied && !c.slot && (c.isDimmed || c.isEliminated));
      if (rescueCards.length > 0) {
        await Promise.all(
          rescueCards.map(async (card) => {
            const bands = detectActiveRowBands(
              ctx,
              card.x + card.w * 0.2,
              card.y + card.h * 0.03,
              card.w * 0.5,
              card.h * 0.94,
              4,
              false,
              card.isDimmed ? Math.max(40, Math.min(54, Math.round(card.bgMedian + 24))) : 60
            );
            bandsByCard.set(card.index, bands);
            const igns = await exec.withWorker((w) =>
              readSpectatorCardIgnsByBands(w, canvas, ctx, card, bands, card.isDimmed)
            );
            ignPrefetchByIndex.set(card.index, igns);
            const matched = matchSlotByRosterIgns(igns, sheetRows);
            if (matched && fitsGridNeighbors(card, matched)) card.slot = matched;
          })
        );
        repairGridAscendingSlots(pixelCards);
      }
    }

    // PHASE 3: With verified repaired slot numbers, run settled-OUT skip or parallel Kill + IGN OCR across cards
    await Promise.all(
      pixelCards
        .filter((card) => card.isOccupied)
        .map(async (card) => {
          const detected = card.slot;

          // Fast-path: in Triple (A+B+C), skip Kill & IGN OCR on Sumber C for slots already covered by A/B
          if (detected && skipSlotsSet && skipSlotsSet.has(detected)) {
            if (slotCacheByCell) slotCacheByCell.set(card.index, detected);
            card.skippedOverlap = true;
            return;
          }

          // Fast-path: already-settled dead squad (OUT for >= 3 scans) skips both Kill and IGN Tesseract calls
          const settledInfo =
            card.isEliminated && detected && settledOutMap ? settledOutMap.get(detected) : null;
          if (settledInfo) {
            if (detected && slotCacheByCell) slotCacheByCell.set(card.index, detected);
            card.totalKills = settledInfo.kills;
            card.playerKills = (settledInfo.players || []).map((p) => Number(p?.kills) || 0);
            card.players = settledInfo.players || [];
            card.rawKillLines = ['[settled-out-cached]'];
            return;
          }

          const { killInfo, ignsRead, isNewlyElimSuspect } = await exec.withWorker(async (w) => {
            const slotVisualIds =
              visualIdentitiesBySlot && detected ? visualIdentitiesBySlot.get(detected) || null : null;
            const kInfo = await readSpectatorCardKills(
              w,
              canvas,
              ctx,
              card,
              card.isDimmed,
              card.bgMedian,
              detected || null,
              slotVisualIds
            );
            const cachedIgns = ignCacheBySlot && detected ? ignCacheBySlot.get(detected) || null : null;
            const hasGoodCachedIgn =
              Array.isArray(cachedIgns) && cachedIgns.filter((s) => String(s || '').trim().length >= 2).length >= 2;
            const prefetchedIgns = ignPrefetchByIndex.get(card.index) || null;
            // 1-shot IGN roster verification on any dimmed/eliminated card whose slot is still ALIVE:
            // prevents dead neighbor +/-1 slot misreads (e.g. dead #05 -> living #04) from wiping living squads.
            const isNewlyElimSuspect = Boolean(
              detected && (card.isEliminated || card.isDimmed) && aliveSlotsSet && aliveSlotsSet.has(detected)
            );
            const needIgnRead = !prefetchedIgns && (extractIgns || !detected || !hasGoodCachedIgn || isNewlyElimSuspect);
            const readList = needIgnRead
              ? await readSpectatorCardIgnsByBands(w, canvas, ctx, card, kInfo.bands, card.isDimmed)
              : null;
            return { killInfo: kInfo, ignsRead: readList, isNewlyElimSuspect };
          });

          bandsByCard.set(card.index, killInfo.bands);
          card.bands = killInfo.bands;
          card.rowMaxLumas = killInfo.rowMaxLumas || [];
          card.rowBandCount = killInfo.rowBandCount;
          card.totalKills = killInfo.totalKills;
          card.playerKills = killInfo.playerKills;
          card.rawKillLines = killInfo.rawKillLines;
          card.killConf = killInfo.avgConf;
          card.digitConf = killInfo.minDigitConf;
          card.hasFailedKillRow = Boolean(killInfo.hasFailedKillRow);
          card.allRowsHaveElimWord = Boolean(killInfo.allRowsHaveElimWord);

          let resolvedSlot = detected;
          const cachedIgns = ignCacheBySlot && resolvedSlot ? ignCacheBySlot.get(resolvedSlot) || null : null;
          const prefetchedIgns = ignPrefetchByIndex.get(card.index) || null;
          const ignList = prefetchedIgns || ignsRead || cachedIgns;
          if (!resolvedSlot && (card.isDimmed || card.isEliminated) && sheetRows && sheetRows.length > 0 && Array.isArray(ignList)) {
            const rosterSlot = matchSlotByRosterIgns(ignList, sheetRows);
            if (rosterSlot && fitsGridNeighbors(card, rosterSlot)) resolvedSlot = rosterSlot;
          }
          const isPlausibleIgn = (s) => {
            const t = String(s || '').trim();
            // Unicode-safe: keep Mandarin/Japanese/Korean/symbol IGNs while rejecting pure digits ("38","8","37") & 1-char noise
            return t.length >= 2 && /\p{L}/u.test(t) && !/^player\s*\d+$/i.test(t);
          };
          // For newly-eliminated suspect cards, NEVER mask a misread dead neighbor with stale cached IGNs of the living slot
          const verifyIgns = isNewlyElimSuspect ? prefetchedIgns || ignsRead || [] : ignList;
          const plausibleIgns = Array.isArray(verifyIgns) ? verifyIgns.filter(isPlausibleIgn) : [];
          // Cross-Slot Shift Guard only rejects during active ADB scroll or on dimmed/eliminated cards (prevents stale/swapped
          // Sheets IGNs from blocking stationary bright living squads like #02, #06, #11 when teams swap lobby slots).
          const enforceCrossSlotGuard = Boolean(
            isScrollingSource || isNewlyElimSuspect || card.isEliminated || card.isDimmed
          );
          let belongsToOtherSlot = false;
          if (
            enforceCrossSlotGuard &&
            resolvedSlot &&
            sheetRows &&
            sheetRows.length > 0 &&
            (plausibleIgns.length >= 2 || (isNewlyElimSuspect && plausibleIgns.length >= 1))
          ) {
            const countRosterHits = (sr, minSim = 0.58) => {
              const srIgns = String(sr?.players || '')
                .split(',')
                .map((p) => p.trim())
                .filter(isPlausibleIgn);
              if (srIgns.length < 2) return 0;
              return plausibleIgns.filter((pi) => srIgns.some((si) => ignSimilarity(pi, si) >= minSim)).length;
            };
            const ownRow = sheetRows.find((sr) => Number(sr?.slot) === resolvedSlot);
            const ownConfiguredCount = String(ownRow?.players || '')
              .split(',')
              .map((p) => p.trim())
              .filter(isPlausibleIgn).length;
            const ownHits = ownRow ? countRosterHits(ownRow, 0.58) : 0;
            for (const sr of sheetRows) {
              const sNum = Number(sr?.slot);
              if (!sNum || sNum === resolvedSlot) continue;
              // On stationary screens (not mid-ADB-scroll), a dead-neighbor OCR misread is always +/-1..2 slots away
              // (e.g. dead #05 -> #04, #14 -> #15, #19 -> #18). Never let a distant DNS slot (e.g. #10/#11 -> #06)
              // block a squad that legitimately swapped lobby slots and died.
              if (!isScrollingSource && Math.abs(sNum - resolvedSlot) > 2) continue;
              const hits = countRosterHits(sr, 0.58);
              const strongHits = isNewlyElimSuspect ? countRosterHits(sr, 0.72) : 0;
              // Reject as cross-slot shift when another slot strictly outmatches resolvedSlot's own roster,
              // OR on a newly-eliminated card where own roster got 0 hits and another slot has a crisp >=0.72 IGN match.
              if (
                (hits >= 2 && hits > ownHits) ||
                (isNewlyElimSuspect && ownHits === 0 && ownConfiguredCount >= 2 && strongHits >= 1)
              ) {
                belongsToOtherSlot = true;
                break;
              }
            }
          }
          if (belongsToOtherSlot) {
            card.shiftedFrameSuspect = true;
          } else if (resolvedSlot && ignCacheBySlot && plausibleIgns.length >= 2) {
            ignCacheBySlot.set(resolvedSlot, ignList);
          }
          card.slot = resolvedSlot;
          if (card.slot && slotCacheByCell) {
            slotCacheByCell.set(card.index, card.slot);
          }
          const matchedRows = Array.isArray(killInfo.matchedByRow) ? killInfo.matchedByRow : [];
          card.players = (ignList || []).map((ign, idx) => ({
            ign: matchedRows[idx]?.canonicalIgn || ign,
            playerUid: matchedRows[idx]?.playerUid || (card.slot ? `S${String(card.slot).padStart(2, '0')}_P${idx}` : undefined),
            zncc: matchedRows[idx]?.zncc,
            kills: killInfo.playerKills[idx] ?? 0,
          }));
          if (card.players.length === 0 && killInfo.playerKills.length > 0) {
            card.players = killInfo.playerKills.map((k, idx) => ({
              ign: matchedRows[idx]?.canonicalIgn || '',
              playerUid: matchedRows[idx]?.playerUid || (card.slot ? `S${String(card.slot).padStart(2, '0')}_P${idx}` : undefined),
              zncc: matchedRows[idx]?.zncc,
              kills: k,
            }));
          }
        })
    );
    filterCrossSlotDuplicateIgns(pixelCards);
    if (ignCacheBySlot) {
      for (const c of pixelCards) {
        if (c.duplicateIgnSuspect && c.slot) {
          ignCacheBySlot.delete(c.slot);
        }
      }
    }
  } finally {
    if (ownWorker) {
      await ownWorker.terminate().catch(() => {});
    }
  }

  return {
    ok: true,
    diag,
    layout,
    remainingTeams: counter.remainingTeams,
    remainingPlayers: counter.remainingPlayers,
    cards: pixelCards,
    occupiedCount: occupiedCards.length,
    reason: 'OK',
  };
}

/**
 * Evaluates live source + setup readiness for the Sensor notification bar so the admin
 * immediately knows BEFORE and DURING a match whether the setup can run safely or what failed.
 */
/**
 * Mathematical Per-Squad Alive State Machine (Anti Hidup-Mati Flicker):
 *  1) Relative + background-aware Schmitt trigger per player row (tahan awan/smoke di latar lutsinar):
 *     - Bright Alive : luma >= 150 && delta >= 72 && luma >= cardMaxLuma * 0.68
 *     - Dead         : luma <= 125 || delta <= 52 || luma <  cardMaxLuma * 0.56
 *     - Gray zone    : kekalkan status sedia ada (elak kelipan ambang tunggal)
 *  2) Missing-band scroll cutoff guard: jangan turunkan aliveCount jika baris terpotong semasa tatal.
 *  3) 2-frame consecutive death confirmation (`pendingDropFrames >= 2`; 3 frame jika jumlah pemain hidup
 *     global sudah <= header `Remaining` supaya awan tidak menyebabkan "over-kill").
 *  4) Monotonic Death Lock: pemain yang sudah sah mati TIDAK BOLEH hidup semula daripada 1–3 frame kabur.
 *     Pemulihan kecemasan (self-correct) hanya dibenarkan apabila >= 4 frame berturut-turut amat terang
 *     (luma >= 185 & delta >= 100) DAN fizik global (`sumAlive < Remaining`) mengesahkan kekurangan kiraan.
 */
export function stepSquadAliveState(
  prevState = {},
  {
    eliminated = false,
    reviveAlive = false,
    isDimmed = false,
    rowMaxLumas = null,
    bgMedian = 25,
    knownRosterCount = 0,
    stableRemainingPlayers = null,
    globalTrackedAliveSum = null,
    recallMode = false,
  } = {}
) {
  const lumas = Array.isArray(rowMaxLumas)
    ? rowMaxLumas.slice(0, 4).map((v) => Number(v)).filter((v) => Number.isFinite(v))
    : [];
  const prevMaxSquad = Number.isFinite(Number(prevState.maxSquadSize)) ? Number(prevState.maxSquadSize) : 0;
  // Lock squad size strictly from actual on-screen players in THIS match (e.g. Trio = 3 -> A1-D2,
  // Duo = 2 -> A1-D1). Only fall back to Sheets roster count if zero on-screen rows were ever seen.
  const observedSize = Math.max(prevMaxSquad, lumas.length);
  const maxSquadSize = Math.max(
    1,
    Math.min(4, observedSize > 0 ? observedSize : Math.min(4, Number(knownRosterCount) || 0) || 4)
  );

  const prevConfirmed = Number.isFinite(Number(prevState.confirmedAliveCount))
    ? Number(prevState.confirmedAliveCount)
    : null;
  const maxSquadRecalls = Math.max(0, maxSquadSize - 1);

  const baseState = {
    maxSquadSize,
    confirmedAliveCount: prevConfirmed,
    recallsUsed: Math.max(0, Number(prevState.recallsUsed) || 0),
    totalDeathsConfirmed: Math.max(0, Number(prevState.totalDeathsConfirmed) || 0),
    pendingAliveDropTarget: prevState.pendingAliveDropTarget ?? null,
    pendingAliveDropFrames: Number(prevState.pendingAliveDropFrames) || 0,
    pendingAliveRiseTarget: prevState.pendingAliveRiseTarget ?? null,
    pendingAliveRiseFrames: Number(prevState.pendingAliveRiseFrames) || 0,
  };

  // 1. Eliminated squad -> hard lock 0 alive
  if (eliminated) {
    const changed = prevConfirmed !== null && prevConfirmed !== 0;
    return {
      aliveCount: 0,
      changed,
      event: changed ? 'ALIVE_WIPE_ZERO' : null,
      reason: 'SQUAD_ELIMINATED',
      state: {
        ...baseState,
        confirmedAliveCount: 0,
        pendingAliveDropTarget: null,
        pendingAliveDropFrames: 0,
        pendingAliveRiseTarget: null,
        pendingAliveRiseFrames: 0,
      },
    };
  }

  // Classify each visible player row with background-aware + teammate-relative Schmitt thresholds
  const bg = Number.isFinite(Number(bgMedian)) ? Number(bgMedian) : 25;
  const cardMax = lumas.length > 0 ? Math.max(...lumas) : isDimmed ? 90 : 210;
  let clearAliveRows = 0;
  let clearDeadRows = 0;
  let recallBrightRows = 0;
  let ultraBrightRows = 0;
  let grayRows = 0;

  for (const lum of lumas) {
    const delta = lum - bg;
    const rel = cardMax > 0 ? lum / cardMax : 1;
    if (lum >= 185 && delta >= 100 && rel >= 0.74) {
      ultraBrightRows += 1;
      recallBrightRows += 1;
      clearAliveRows += 1;
    } else if (lum >= 165 && delta >= 80 && rel >= 0.7) {
      recallBrightRows += 1;
      clearAliveRows += 1;
    } else if (lum >= 150 && delta >= 72 && rel >= 0.68) {
      clearAliveRows += 1;
    } else if (lum <= 125 || delta <= 52 || rel < 0.56) {
      clearDeadRows += 1;
    } else {
      grayRows += 1;
    }
  }

  // Initial seed (first time seeing this slot, or recovering from false OUT -> ALIVE)
  if (prevConfirmed === null || reviveAlive || prevConfirmed === 0) {
    const initialAlive =
      lumas.length > 0
        ? Math.max(1, Math.min(maxSquadSize, clearAliveRows + grayRows || maxSquadSize))
        : isDimmed
        ? 1
        : maxSquadSize;
    return {
      aliveCount: initialAlive,
      changed: prevConfirmed !== null && prevConfirmed !== initialAlive,
      event: reviveAlive ? 'ALIVE_REVIVE_RESET' : null,
      reason: reviveAlive ? 'REVIVE_ALIVE_COMMIT' : 'INITIAL_SEED',
      state: {
        ...baseState,
        confirmedAliveCount: initialAlive,
        pendingAliveDropTarget: null,
        pendingAliveDropFrames: 0,
        pendingAliveRiseTarget: null,
        pendingAliveRiseFrames: 0,
      },
    };
  }

  // If no luma bands or visible rows are truncated mid-scroll, hold firm (never drop on partial card)
  if (lumas.length === 0 || lumas.length < Math.min(maxSquadSize, prevConfirmed)) {
    return {
      aliveCount: prevConfirmed,
      changed: false,
      event: null,
      reason: 'PARTIAL_BAND_HOLD',
      state: {
        ...baseState,
        pendingAliveDropTarget: null,
        pendingAliveDropFrames: 0,
        pendingAliveRiseTarget: null,
        pendingAliveRiseFrames: 0,
      },
    };
  }

  // Estimate candidate alive count:
  // - For downward drops, treat gray rows conservatively as still alive (must be CLEARLY dead to drop)
  // - For upward rises, require CLEARLY bright rows (never count gray rows as revived)
  const dropCandidate = Math.max(1, Math.min(maxSquadSize, lumas.length - clearDeadRows));
  const riseCandidate = Math.max(1, Math.min(maxSquadSize, clearAliveRows));

  // Case A: Potential player DEATH (dropCandidate < prevConfirmed)
  if (dropCandidate < prevConfirmed) {
    // Global Remaining Physics Guard: if our tracked alive sum is already <= header Remaining,
    // require 3 consecutive frames (instead of 2) before subtracting another player.
    const physicsTight =
      !recallMode &&
      Number.isFinite(Number(stableRemainingPlayers)) &&
      Number.isFinite(Number(globalTrackedAliveSum)) &&
      Number(stableRemainingPlayers) >= 2 &&
      Number(globalTrackedAliveSum) <= Number(stableRemainingPlayers);
    const neededDropFrames = physicsTight ? 3 : 2;

    const prevTarget = baseState.pendingAliveDropTarget;
    const nextFrames = prevTarget !== null ? baseState.pendingAliveDropFrames + 1 : 1;
    // Conservative confirmed target across consecutive frames (e.g. frame1=3, frame2=2 -> both agree <=3)
    const agreedTarget = prevTarget !== null ? Math.max(prevTarget, dropCandidate) : dropCandidate;

    if (nextFrames >= neededDropFrames) {
      const committed = Math.max(1, Math.min(prevConfirmed - 1, agreedTarget));
      const diedDelta = Math.max(0, prevConfirmed - committed);
      return {
        aliveCount: committed,
        changed: committed !== prevConfirmed,
        event: 'ALIVE_DROP_CONFIRMED',
        reason: physicsTight ? 'CONFIRMED_3F_PHYSICS_TIGHT' : 'CONFIRMED_2F_DEATH',
        state: {
          ...baseState,
          confirmedAliveCount: committed,
          totalDeathsConfirmed: baseState.totalDeathsConfirmed + diedDelta,
          pendingAliveDropTarget: null,
          pendingAliveDropFrames: 0,
          pendingAliveRiseTarget: null,
          pendingAliveRiseFrames: 0,
        },
      };
    }

    return {
      aliveCount: prevConfirmed,
      changed: false,
      event: 'ALIVE_DROP_PENDING',
      reason: `HOLD_${nextFrames}OF${neededDropFrames}`,
      state: {
        ...baseState,
        pendingAliveDropTarget: agreedTarget,
        pendingAliveDropFrames: nextFrames,
        pendingAliveRiseTarget: null,
        pendingAliveRiseFrames: 0,
      },
    };
  }

  // Case B: Potential dead -> alive RISE (riseCandidate > prevConfirmed)
  if (riseCandidate > prevConfirmed) {
    // Map Rondo Recall Law: each player can be recalled AT MOST ONCE (2nd death is permanent,
    // so a squad of size S has at most S - 1 total recalls while >= 1 teammate stays alive).
    const remainingRecallBudget = Math.max(0, maxSquadRecalls - baseState.recallsUsed);
    const maxRecallableLivesLeft = Math.max(0, 2 * maxSquadSize - 1 - baseState.totalDeathsConfirmed);
    if (
      recallMode &&
      prevConfirmed >= 1 &&
      recallBrightRows > prevConfirmed &&
      remainingRecallBudget > 0 &&
      maxRecallableLivesLeft > 0
    ) {
      const nextRecallFrames = baseState.pendingAliveRiseFrames + 1;
      const desiredDelta = Math.min(
        recallBrightRows - prevConfirmed,
        remainingRecallBudget,
        maxRecallableLivesLeft
      );
      const targetRecall = Math.min(maxSquadSize, prevConfirmed + Math.max(1, desiredDelta));
      if (nextRecallFrames >= 2) {
        const usedNow = Math.max(1, targetRecall - prevConfirmed);
        return {
          aliveCount: targetRecall,
          changed: targetRecall !== prevConfirmed,
          event: 'ALIVE_RECALL_CONFIRMED',
          reason: `RONDO_RECALL_${baseState.recallsUsed + usedNow}OF${maxSquadRecalls}`,
          state: {
            ...baseState,
            confirmedAliveCount: targetRecall,
            recallsUsed: baseState.recallsUsed + usedNow,
            pendingAliveDropTarget: null,
            pendingAliveDropFrames: 0,
            pendingAliveRiseTarget: null,
            pendingAliveRiseFrames: 0,
          },
        };
      }
      return {
        aliveCount: prevConfirmed,
        changed: false,
        event: 'ALIVE_RECALL_PENDING',
        reason: `RONDO_RECALL_HOLD_${nextRecallFrames}OF2`,
        state: {
          ...baseState,
          pendingAliveDropTarget: null,
          pendingAliveDropFrames: 0,
          pendingAliveRiseTarget: targetRecall,
          pendingAliveRiseFrames: nextRecallFrames,
        },
      };
    }

    // Non-recall maps (or Rondo after recall quota exhausted -> 2nd death is permanent!):
    // Strict Monotonic Death Lock against blurry noise, while allowing ultra-bright white rows (luma>=185, delta>=100)
    // to self-correct in 2 frames (3 if global sum looks tight/inflated by unseen slots) so live players never stay stuck dead.
    const hasUltraBrightEvidence = ultraBrightRows > prevConfirmed;
    const physicsAllowsRise =
      !Number.isFinite(Number(stableRemainingPlayers)) ||
      !Number.isFinite(Number(globalTrackedAliveSum)) ||
      Number(globalTrackedAliveSum) < Number(stableRemainingPlayers);
    const neededRiseFrames = physicsAllowsRise ? 2 : 3;

    if (hasUltraBrightEvidence) {
      const nextRiseFrames = baseState.pendingAliveRiseFrames + 1;
      const targetRise = Math.min(maxSquadSize, ultraBrightRows);
      if (nextRiseFrames >= neededRiseFrames) {
        return {
          aliveCount: targetRise,
          changed: targetRise !== prevConfirmed,
          event: 'ALIVE_SELF_CORRECT_RISE',
          reason: physicsAllowsRise ? 'ULTRA_BRIGHT_2F_PHYSICS_HEAL' : 'ULTRA_BRIGHT_3F_OVERRIDE',
          state: {
            ...baseState,
            confirmedAliveCount: targetRise,
            pendingAliveDropTarget: null,
            pendingAliveDropFrames: 0,
            pendingAliveRiseTarget: null,
            pendingAliveRiseFrames: 0,
          },
        };
      }
      return {
        aliveCount: prevConfirmed,
        changed: false,
        event: 'ALIVE_SPIKE_BLOCKED',
        reason:
          recallMode && remainingRecallBudget === 0
            ? `RONDO_RECALL_EXHAUSTED_HOLD_${nextRiseFrames}OF${neededRiseFrames}`
            : `MONOTONIC_HOLD_${nextRiseFrames}OF${neededRiseFrames}`,
        state: {
          ...baseState,
          pendingAliveDropTarget: null,
          pendingAliveDropFrames: 0,
          pendingAliveRiseTarget: targetRise,
          pendingAliveRiseFrames: nextRiseFrames,
        },
      };
    }

    return {
      aliveCount: prevConfirmed,
      changed: false,
      event: 'ALIVE_SPIKE_BLOCKED',
      reason:
        recallMode && remainingRecallBudget === 0
          ? 'RONDO_RECALL_EXHAUSTED'
          : physicsAllowsRise
          ? 'MONOTONIC_NOT_ULTRA_BRIGHT'
          : 'MONOTONIC_PHYSICS_CAP',
      state: {
        ...baseState,
        pendingAliveDropTarget: null,
        pendingAliveDropFrames: 0,
        pendingAliveRiseTarget: null,
        pendingAliveRiseFrames: 0,
      },
    };
  }

  // Case C: Stable (no change) — clear any 1-frame pending glitches
  const cancelledPending = baseState.pendingAliveDropFrames > 0;
  return {
    aliveCount: prevConfirmed,
    changed: false,
    event: cancelledPending ? 'ALIVE_GLITCH_CANCELLED' : null,
    reason: cancelledPending ? 'GLITCH_RECOVERED' : 'STABLE',
    state: {
      ...baseState,
      pendingAliveDropTarget: null,
      pendingAliveDropFrames: 0,
      pendingAliveRiseTarget: null,
      pendingAliveRiseFrames: 0,
    },
  };
}

export function evaluateCaptureSensorHealth({
  sourceA,
  sourceB,
  sourceC = null,
  rows = [],
  bridgeConnected = false,
  mode = 'dual',
  adbAutoScroll = null,
  isReplayMode = false,
  isReplayPaused = false,
}) {
  const issues = [];
  const checkSource = (src, label) => {
    if (!src?.streamActive) {
      return {
        level: 'error',
        code: 'DISCONNECTED',
        message: `${label}: Belum disambung atau tingkap ditutup. Klik Pilih Tingkap untuk sambung.`,
      };
    }
    if ((src.width || 0) < 640 || (src.height || 0) < 360) {
      return {
        level: 'error',
        code: 'LOW_RES',
        message: `${label}: Saiz tingkap terlalu kecil (${src.width || 0}×${src.height || 0}). Besarkan tingkap emulator >= 720p.`,
      };
    }
    if (src.lastScanReason === 'BLACK_OR_MINIMIZED') {
      return {
        level: 'error',
        code: 'MINIMIZED',
        message: `${label}: Skrin gelap / diminimize! Buka tingkap emulator di desktop (jangan minimize ke taskbar).`,
      };
    }
    if (src.lastScanReason === 'POST_MATCH_RESULTS') {
      return {
        level: 'ok',
        code: 'POST_MATCH_RESULTS',
        message: `${label}: Skrin Keputusan Match dikesan — membaca #1 WWCD & #2 Place secara automatik.`,
      };
    }
    if (src.lastScanReason === 'NO_SPECTATOR_GRID') {
      return {
        level: 'error',
        code: 'WRONG_SCREEN',
        message: `${label}: Kotak Team Details (3×3) tidak kelihatan — pastikan emulator sedang paparkan skrin Team Details, atau betulkan Preset Crop.`,
      };
    }
    if (isReplayMode && isReplayPaused) {
      return {
        level: 'info',
        code: 'REPLAY_PAUSED',
        message: `${label}: Video Replay Dijeda — tekan Play untuk sambung imbasan.`,
      };
    }
    if ((src.frozenSeconds || 0) >= 15) {
      return {
        level: 'warn',
        code: 'FROZEN',
        message: `${label}: Gambar tidak berubah selama ${src.frozenSeconds}s (mungkin emulator beku atau salah tingkap).`,
      };
    }
    if ((src.occupiedCount || 0) > 0) {
      const slotList = (src.detectedSlots || [])
        .map((s) => `#${String(s).padStart(2, '0')}`)
        .join(', ');
      const unresolved = Number(src.unresolvedSlots) || 0;
      const dups = Array.isArray(src.duplicateSlots) ? src.duplicateSlots : [];
      if (dups.length > 0 || unresolved >= Math.max(2, Math.ceil(src.occupiedCount * 0.4))) {
        return {
          level: 'warn',
          code: 'SLOT_PARTIAL',
          message: `${label}: ${src.occupiedCount} kad dikesan tetapi bacaan slot belum lengkap (${slotList || 'tiada'})${
            dups.length ? ` • duplikat #${dups.join(', #')}` : ''
          }${unresolved ? ` • ${unresolved} kad #?` : ''}. Pastikan Preset Crop = Auto-Fit Kotak.`,
        };
      }
      return {
        level: 'ok',
        code: 'OK',
        message: `${label}: Terkunci ${src.occupiedCount} kad • Slot: ${slotList || '-'}`,
      };
    }
    return {
      level: 'warn',
      code: 'WAITING_FRAME',
      message: `${label}: Menunggu imbasan frame pertama...`,
    };
  };

  const isTriple = mode === 'triple';
  const hasB = mode === 'dual' || isTriple;
  const aStatus = checkSource(sourceA, isTriple ? 'Sumber A (Atas)' : 'Sumber A (Atas)');
  const bStatus = hasB ? checkSource(sourceB, isTriple ? 'Sumber B (Tengah)' : 'Sumber B (Bawah)') : null;
  const cStatus = isTriple ? checkSource(sourceC, 'Sumber C (Bawah)') : null;

  if (aStatus.level === 'error' || aStatus.code === 'REPLAY_PAUSED') issues.push(aStatus);
  if (bStatus && bStatus.level === 'error') issues.push(bStatus);
  if (cStatus && cStatus.level === 'error') issues.push(cStatus);

  // Check overlapping slots across active sources (in Triple A+B+C, Page 3 overlap on C is unavoidable in 3x3 layout)
  const slotsA = new Set((sourceA?.detectedSlots || []).filter(Boolean));
  const slotsB = new Set((sourceB?.detectedSlots || []).filter(Boolean));
  const slotsC = new Set((sourceC?.detectedSlots || []).filter(Boolean));
  const overlapAB = hasB ? [...slotsA].filter((s) => slotsB.has(s)) : [];
  const overlapAC = isTriple ? [...slotsA].filter((s) => slotsC.has(s)) : [];
  const overlapBC = isTriple ? [...slotsB].filter((s) => slotsC.has(s)) : [];
  const newFromC = isTriple ? [...slotsC].filter((s) => !slotsA.has(s) && !slotsB.has(s)) : [];
  const overlap = isTriple
    ? newFromC.length === 0 && slotsC.size > 0
      ? [...new Set([...overlapAC, ...overlapBC])]
      : overlapAB.length >= 3
      ? overlapAB
      : []
    : [...new Set([...overlapAB, ...overlapAC, ...overlapBC])];
  if (overlap.length > 0 && hasB) {
    issues.push({
      level: 'warn',
      code: 'SLOT_OVERLAP',
      message: isTriple
        ? newFromC.length === 0
          ? 'Sumber C tiada slot baharu — skrol Sumber C ke Page 3 (Slot #20–#22).'
          : `Slot #${overlap.join(', #')} bertindih antara Sumber A & B. Skrol sedikit supaya baki #03–#22 lengkap.`
        : `Slot #${overlap.join(', #')} bertindih antara skrin (A & B). Laraskan halaman supaya liputan penuh #03–#22 tanpa bertindih.`,
    });
  }

  if (aStatus.level === 'warn') issues.push(aStatus);
  if (bStatus && bStatus.level === 'warn') issues.push(bStatus);
  if (cStatus && cStatus.level === 'warn') issues.push(cStatus);

  const activeSheetTeams = (rows || []).filter(
    (r) => !r?.hidden && String(r?.teamName || '').trim().length > 0
  ).length;
  if (activeSheetTeams === 0) {
    issues.push({
      level: 'warn',
      code: 'EMPTY_SHEETS',
      message: 'Sheets belum ada nama pasukan. Isi/Tarik Attendance dahulu supaya bacaan slot dipadankan ke pasukan.',
    });
  }

  if (!bridgeConnected) {
    issues.push({
      level: 'warn',
      code: 'OBS_BRIDGE_IDLE',
      message: 'Local OBS Bridge belum aktif — pastikan sekurang-kurangnya satu browser/OBS Link dibuka untuk menerima siaran langsung.',
    });
  }

  if (isReplayMode) {
    issues.push({
      level: 'info',
      code: 'ADB_PASSIVE_REPLAY',
      message: 'ADB: PASS (Passive Replay Mode — tiada sambungan emulator diperlukan).',
    });
  } else if (mode === 'single' && adbAutoScroll?.enabled) {
    if (!adbAutoScroll.bridgeOnline) {
      issues.push({
        level: 'error',
        code: 'ADB_BRIDGE_OFFLINE',
        message: 'ADB Bridge tidak aktif (Port 4177) — klik scripts\\Start-ADB-Bridge.bat atau jalankan "npm run adb-bridge" dahulu.',
      });
    } else if (!adbAutoScroll.serial) {
      issues.push({
        level: 'error',
        code: 'ADB_NO_DEVICE',
        message: 'Tiada emulator ADB ditemui — hidupkan ADB Debugging di BlueStacks/GameLoop atau klik Auto-Connect 5555.',
      });
    } else if (adbAutoScroll.lastError) {
      issues.push({
        level: 'error',
        code: 'ADB_SWIPE_FAILED',
        message: `ADB Auto-Scroll gagal (${adbAutoScroll.lastError}) — semak sama ada emulator masih dibuka.`,
      });
    }
  }

  const hasError = issues.some((x) => x.level === 'error');
  const hasWarn = issues.some((x) => x.level === 'warn');

  let overall = 'ready';
  if (hasError) overall = 'blocked';
  else if (hasWarn) overall = 'warn';

  const adbOk =
    isReplayMode ||
    mode === 'triple' ||
    mode !== 'single' ||
    !adbAutoScroll?.enabled ||
    (adbAutoScroll.bridgeOnline && Boolean(adbAutoScroll.serial) && !adbAutoScroll.lastError);
  const aReady =
    aStatus.level === 'ok' ||
    (isReplayMode && (aStatus.code === 'WAITING_FRAME' || aStatus.code === 'REPLAY_PAUSED'));
  // In dual/triple fallback while secondary source isn't connected yet, allow running with warning if A is OK
  const canRun =
    aReady &&
    adbOk &&
    (!hasB || bStatus?.level !== 'error' || !sourceB?.streamActive) &&
    (!isTriple || cStatus?.level !== 'error' || !sourceC?.streamActive);

  return {
    overall,
    canRun,
    aStatus,
    bStatus,
    cStatus,
    overlap,
    activeSheetTeams,
    issues,
  };
}

let lastWorkingAdbBase = null;

function getAdbBridgeEndpoints() {
  // Always try the last known working bridge first, then embedded Rust Tauri bridge (:4177) before Node fallback (:4178)
  const ordered = ['http://127.0.0.1:4177', 'http://127.0.0.1:4178'];
  if (lastWorkingAdbBase && ordered.includes(lastWorkingAdbBase)) {
    return [lastWorkingAdbBase, ...ordered.filter((u) => u !== lastWorkingAdbBase)];
  }
  return ordered;
}

async function fetchAdbEndpoint(path, init = undefined, timeoutMs = 3500) {
  for (const base of getAdbBridgeEndpoints()) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}${path}`, { ...init, signal: ctrl.signal, cache: 'no-store' });
      if (res.ok || res.status === 400 || res.status === 500) {
        const data = await res.json().catch(() => null);
        if (data && ('adbPath' in data || 'devices' in data || 'coords' in data || ('ok' in data && 'error' in data))) {
          lastWorkingAdbBase = base;
          return { base, status: res.status, data };
        }
      }
    } catch {
      if (lastWorkingAdbBase === base) {
        lastWorkingAdbBase = null;
      }
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

export async function probeAdbBridge() {
  const out = await fetchAdbEndpoint('/adb/status', undefined, 3500);
  if (!out?.data) {
    return { bridgeOnline: false, devices: [], preferredSerial: '', adbPath: '', error: 'Bridge tidak dikesan' };
  }
  return {
    bridgeOnline: true,
    baseUrl: out.base,
    devices: Array.isArray(out.data.devices) ? out.data.devices : [],
    preferredSerial: String(out.data.preferredSerial || ''),
    adbPath: String(out.data.adbPath || ''),
    error: String(out.data.error || ''),
  };
}

export async function connectAdbTarget(target = '127.0.0.1:5555') {
  const out = await fetchAdbEndpoint(
    '/adb/connect',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
    },
    6000
  );
  if (!out?.data) {
    return { ok: false, devices: [], preferredSerial: '', message: 'ADB Bridge tidak aktif' };
  }
  return out.data;
}

const ADB_SCROLL_MEMORY_PREFIX = 'scrimhub_adb_scroll_memory_v1:';

export function loadAdbScrollCalibration(resKey = 'default') {
  const defaults = {
    xPct: 50,
    midLowPct: 73,
    midHighPct: 31,
    midDurationMs: 1150,
    topLowPct: 88,
    topHighPct: 24,
    topDurationMs: 420,
    botLowPct: 86,
    botHighPct: 22,
    botDurationMs: 460,
    tunedCount: 0,
    lastDriftNote: '',
  };
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = window.localStorage.getItem(`${ADB_SCROLL_MEMORY_PREFIX}${resKey}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
      xPct: Math.max(38, Math.min(62, Number(parsed?.xPct) || defaults.xPct)),
      midLowPct: Math.max(60, Math.min(84, Number(parsed?.midLowPct) || defaults.midLowPct)),
      midHighPct: Math.max(16, Math.min(54, Number(parsed?.midHighPct) || defaults.midHighPct)),
      midDurationMs: Math.max(850, Math.min(1500, Number(parsed?.midDurationMs) || defaults.midDurationMs)),
    };
  } catch {
    return defaults;
  }
}

export function saveAdbScrollCalibration(resKey = 'default', cal = {}) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${ADB_SCROLL_MEMORY_PREFIX}${resKey}`, JSON.stringify(cal));
  } catch {
    // ignore quota errors
  }
}

export function createAdbScrollMemory(resKey = 'default') {
  return {
    resKey,
    cal: loadAdbScrollCalibration(resKey),
    pageSlots: { top: [], mid: [], bot: [] },
    lastTransition: null, // { fromZone, toZone, atMs }
    needsReanchorTop: false,
    activeRouteZones: ['top', 'mid', 'bot'],
  };
}

/**
 * Feeds the latest scanner result (detected slots + grid card coordinates) back into ADB Memory:
 *  1) Records exact slots visible on each zone (`top`, `mid`, `bot`) for minimum-page routing.
 *  2) Learns exact safe `xPct` from the scanned 3x3 card center column.
 *  3) Closed-loop auto-tunes `midHighPct` whenever a `top -> mid` swipe skips slots (overshoot),
 *     barely moves (undershoot), or lands half-cut / drifted.
 */
/**
 * Visually localizes which exact 3x3 page zone (`top` #03–#11, `mid` #12–#20, `bot` #21–#23)
 * is currently visible on screen from detected slot numbers. Returns null if inconclusive.
 */
export function inferAdbZoneFromSlots(slots = []) {
  const nums = (Array.isArray(slots) ? slots : [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n >= 1)
    .sort((a, b) => a - b);
  if (nums.length < 2) return null;
  const med = nums[Math.floor(nums.length / 2)];
  const maxS = nums[nums.length - 1];
  if (med <= 10 && maxS <= 13) return 'top';
  if (med >= 19 || (maxS >= 21 && nums[0] >= 14)) return 'bot';
  return 'mid';
}

export function learnFromAdbScan(mem, { zone = 'top', scan = null, canvasW = 0, canvasH = 0 } = {}) {
  if (!mem || !scan || !Array.isArray(scan.cards)) return { tuned: false, note: '' };
  // On a half-cut frame, never pollute pageSlots or wildly alter midHighPct — send a gentle alignment nudge
  // (capped at 2 consecutive nudges before re-anchoring cleanly to TOP wall to stop MSI/BS ping-pong loops!)
  if (scan.reason === 'HALF_CUT_GRID_SKIP' && scan.halfCut?.isHalfCut) {
    mem.halfCutStreak = (mem.halfCutStreak || 0) + 1;
    if (mem.halfCutStreak >= 3) {
      mem.halfCutStreak = 0;
      mem.needsReanchorTop = true;
      return {
        tuned: false,
        note: `Kad terpotong 3× berturut — re-anchor TOP untuk hentikan ping-pong`,
        microSwipe: {
          direction: 'up',
          durationMs: mem.cal.topDurationMs || 420,
          xPct: mem.cal.xPct,
          lowPct: mem.cal.topLowPct || 88,
          highPct: mem.cal.topHighPct || 24,
          targetZone: 'top',
          reason: `Re-anchor TOP selepas 3× half-cut berturut`,
        },
      };
    }
    const cutY = Number(scan.halfCut.cutYPct) || 50;
    const pitch = mem.cal.rowPitchPct || 26;
    const nudgeDir = cutY >= 50 ? 'down' : 'up';
    const frac = cutY >= 50 ? (100 - cutY) / 100 : cutY / 100;
    const stepDelta = Math.max(6, Math.min(14, Math.round(pitch * Math.max(0.22, Math.min(0.52, frac)))));
    return {
      tuned: false,
      note: `Kad terpotong di ${cutY}% (cubaan ${mem.halfCutStreak}/2): nudge halus ${nudgeDir}`,
      microSwipe: {
        direction: nudgeDir,
        durationMs: 380,
        xPct: mem.cal.xPct,
        lowPct: nudgeDir === 'down' ? 60 : 52,
        highPct: nudgeDir === 'down' ? Math.max(30, 60 - stepDelta) : Math.max(30, 52 - stepDelta),
        targetZone: zone === 'bot' ? 'bot' : zone === 'mid' ? 'mid' : 'top',
        reason: `Betulkan kad terpotong (${cutY}%) dengan nudge ${nudgeDir}`,
      },
    };
  }
  if (!scan.ok) return { tuned: false, note: '' };
  mem.halfCutStreak = 0;
  const occSlots = scan.cards
    .filter((c) => c.isOccupied && Number.isFinite(Number(c.slot)) && Number(c.slot) >= 1)
    .map((c) => Number(c.slot))
    .sort((a, b) => a - b);
  const uniqueSlots = [...new Set(occSlots)];
  // Visual localization overrides blind zone assumption so we never re-tag TOP as MID on undershoot
  const visualZone = inferAdbZoneFromSlots(uniqueSlots);
  const normZone =
    visualZone || (zone === 'bot' || zone === 'bottom' ? 'bot' : zone === 'mid' ? 'mid' : 'top');

  // Learn safe X coordinate & exact pixel-grid row pitch from the actual scanned 3x3 boxes
  if (canvasW > 0 && Array.isArray(scan.layout?.cards) && scan.layout.cards.length === 9) {
    const midCol = scan.layout.cards[1];
    const centerXPct = Math.round(((midCol.x + midCol.w * 0.5) / canvasW) * 100);
    if (centerXPct >= 40 && centerXPct <= 60) {
      mem.cal.xPct = centerXPct;
    }
    if (canvasH > 0) {
      const pitchPct = ((scan.layout.cards[3].y - scan.layout.cards[0].y) / canvasH) * 100;
      if (pitchPct >= 16 && pitchPct <= 36) {
        mem.cal.rowPitchPct = Number(pitchPct.toFixed(2));
      }
    }
  }

  const unresolvedCount = scan.cards.filter((c) => c.isOccupied && !c.slot).length;
  const shiftedCount = scan.cards.filter((c) => c.shiftedFrameSuspect).length;

  // Store clean slot membership for this visually confirmed page
  if (uniqueSlots.length >= 2 && unresolvedCount <= 2) {
    mem.pageSlots[normZone] = uniqueSlots;
  }

  // Closed-loop pixel-grid auto-calibration strictly on `top -> mid` landing
  let tuned = false;
  let note = '';
  let microSwipe = null;
  const tr = mem.lastTransition;
  if (tr && tr.fromZone === 'top' && tr.toZone === 'mid') {
    mem.lastTransition = null;
    const topSlots = mem.pageSlots.top || [3, 4, 5, 6, 7, 8, 9, 10, 11];
    const topMin = topSlots.length > 0 ? topSlots[0] : 3;
    const topMax = topSlots.length > 0 ? topSlots[topSlots.length - 1] : 11;
    const midMin = uniqueSlots.length > 0 ? uniqueSlots[0] : null;
    const curDelta = mem.cal.midLowPct - mem.cal.midHighPct;
    const rowStepPct = mem.cal.rowPitchPct || 26;

    if (midMin !== null && midMin > topMax + 1) {
      // OVERSHOOT: dampened ±2%..4% convergence (eliminates 73%->29%->39%->32% ping-pong)
      mem.cal.midGoodStreak = 0;
      const skippedRows = Math.max(1, Math.ceil((midMin - (topMax + 1)) / 3));
      const shrink = Math.min(4, Math.max(2, Math.round(skippedRows * rowStepPct * 0.12)));
      const nextDelta = Math.max(20, curDelta - shrink);
      mem.cal.midHighPct = Math.round(mem.cal.midLowPct - nextDelta);
      mem.cal.tunedCount += 1;
      tuned = true;
      note = `Overshoot (langkau #${topMax + 1}..#${midMin - 1}): pendekkan drag Y -${shrink}% (${mem.cal.midLowPct}%→${mem.cal.midHighPct}%)`;
      const nudgeDelta = Math.min(24, Math.max(10, Math.round(skippedRows * rowStepPct * 0.65)));
      microSwipe = {
        direction: 'up',
        durationMs: 650,
        xPct: mem.cal.xPct,
        lowPct: Math.min(72, 42 + Math.round(nudgeDelta / 2)),
        highPct: Math.max(24, 42 - Math.round(nudgeDelta / 2)),
        targetZone: 'mid',
        reason: `Undur halus +${skippedRows} baris (betulkan langkau #${topMax + 1}..#${midMin - 1})`,
      };
    } else if (midMin !== null && midMin <= topMin + 2 && uniqueSlots.length >= 6) {
      // UNDERSHOOT: lock against 1-frame blips once stable streak >= 2, otherwise gentle ±2%..4% nudge
      if ((mem.cal.midGoodStreak || 0) >= 2) {
        mem.cal.midGoodStreak = 1;
        note = `Undershoot sekali selepas stabil — kekalkan drag Y (${mem.cal.midLowPct}%→${mem.cal.midHighPct}%)`;
      } else {
        mem.cal.midGoodStreak = 0;
        const grow = Math.min(4, Math.max(2, Math.round(rowStepPct * 0.12)));
        const nextDelta = Math.min(58, curDelta + grow);
        mem.cal.midHighPct = Math.round(mem.cal.midLowPct - nextDelta);
        mem.cal.tunedCount += 1;
        tuned = true;
        note = `Undershoot (masih di #${midMin}): panjangkan drag Y +${grow}% (${mem.cal.midLowPct}%→${mem.cal.midHighPct}%)`;
      }
      microSwipe = {
        direction: 'down',
        durationMs: Math.max(900, mem.cal.midDurationMs),
        xPct: mem.cal.xPct,
        lowPct: mem.cal.midLowPct,
        highPct: mem.cal.midHighPct,
        targetZone: 'mid',
        reason: `Swipe semula ke P2 dengan drag Y baharu (${mem.cal.midLowPct}%→${mem.cal.midHighPct}%)`,
      };
    } else if (unresolvedCount >= 4 && shiftedCount >= 3) {
      // Only flag re-anchor on severe simultaneous blur+shift (never blindly shrink midHighPct on 1-frame smoke/blur!)
      mem.needsReanchorTop = true;
      tuned = true;
      note = `Kad kabur/berganjak teruk (unresolved=${unresolvedCount}, shifted=${shiftedCount}): re-anchor TOP tanpa ubah drag Y`;
    } else if (midMin !== null && midMin > topMin + 2 && midMin <= topMax + 1) {
      // Clean landing on P2: increment stability streak to lock drag Y
      mem.cal.midGoodStreak = Math.min(10, (mem.cal.midGoodStreak || 0) + 1);
    }

    if (tuned) {
      mem.cal.lastDriftNote = note;
      saveAdbScrollCalibration(mem.resKey, mem.cal);
    }
  } else if (normZone === 'top') {
    mem.needsReanchorTop = false;
  }

  return { tuned, note, visualZone: normZone, microSwipe };
}

/**
 * Plans the next ADB swipe using:
 *  - Minimum-Page Set Cover over remembered `pageSlots` (skips any dead/eliminated page;
 *    e.g. only Slot #3 + #19 alive -> 2-page direct TOP <-> BOT, skipping MID completely;
 *    all alive on 1 page -> returns null to LOCK with zero scrolling!).
 *  - Always approaches MID cleanly from TOP wall (zero cumulative drift / zero half-cut cards).
 *  - Uses scanner-calibrated (xPct, lowPct, highPct, durationMs) from persistent ADB memory.
 */
export function planNextSmartAdbSwipe(
  mem,
  {
    pagesMode = 3,
    curZone = 'top',
    aliveSlots = [],
    forceAllPages = false,
  } = {}
) {
  const cal = mem?.cal || loadAdbScrollCalibration('default');
  const normCur = curZone === 'bot' || curZone === 'bottom' ? 'bot' : curZone === 'mid' ? 'mid' : 'top';
  const isDualB = pagesMode === 4;
  const allZones = isDualB ? ['mid', 'bot'] : pagesMode === 2 ? ['top', 'bot'] : ['top', 'mid', 'bot'];

  // Exact non-overlapping 3x3 slot coverage defaults (P1: #3–#11, P2: #12–#20, P3: #21–#23)
  const slotMap = {
    top: mem?.pageSlots?.top?.length ? mem.pageSlots.top : [3, 4, 5, 6, 7, 8, 9, 10, 11],
    mid: mem?.pageSlots?.mid?.length ? mem.pageSlots.mid : [12, 13, 14, 15, 16, 17, 18, 19, 20],
    bot: mem?.pageSlots?.bot?.length ? mem.pageSlots.bot : [21, 22, 23],
  };

  let neededZones = allZones;
  if (!forceAllPages && Array.isArray(aliveSlots) && aliveSlots.length > 0) {
    const aliveUnique = [...new Set(aliveSlots.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1))];
    // Candidate subsets ordered by fewest pages first, preferring wall-anchored (top/bot) over mid
    const candidates = isDualB
      ? [['mid'], ['bot'], ['mid', 'bot']]
      : pagesMode === 2
      ? [['top'], ['bot'], ['top', 'bot']]
      : [
          ['top'],
          ['bot'],
          ['mid'],
          ['top', 'bot'],
          ['top', 'mid'],
          ['mid', 'bot'],
          ['top', 'mid', 'bot'],
        ];
    // On equal page count & wall preference, prefer keeping current zone to avoid redundant jump
    let best = null;
    for (const subset of candidates) {
      const covered = new Set();
      for (const z of subset) {
        for (const s of slotMap[z] || []) covered.add(s);
      }
      const coversAll = aliveUnique.every((s) => covered.has(s));
      if (!coversAll) continue;
      if (!best) {
        best = subset;
        break;
      }
    }
    // Check if a same-size subset containing normCur also covers all (avoid jumping away from current lock)
    if (best && best.length === 1 && !best.includes(normCur)) {
      const curCovered = new Set(slotMap[normCur] || []);
      if (aliveUnique.every((s) => curCovered.has(s))) {
        best = [normCur];
      }
    }
    if (best && best.length > 0) neededZones = best;
  }

  if (mem) mem.activeRouteZones = neededZones;

  // If all alive teams fit on MID alone, stay locked without bouncing back to TOP
  if (neededZones.length === 1 && neededZones[0] === 'mid' && normCur === 'mid') {
    if (mem) mem.needsReanchorTop = false;
    return null;
  }

  // Re-anchor at TOP if MID landed severely crooked/cut on previous sweep (single mode only)
  if (!isDualB && mem?.needsReanchorTop && normCur !== 'top') {
    return {
      direction: 'up',
      durationMs: cal.topDurationMs,
      xPct: cal.xPct,
      lowPct: cal.topLowPct,
      highPct: cal.topHighPct,
      toZone: 'top',
      routeZones: neededZones,
      desc: `Re-Anchor Atas (#${slotMap.top[0] || 3}–#${slotMap.top[slotMap.top.length - 1] || 11})`,
    };
  }

  // Lock on current page when all alive squads fit on this single page (0 scrolls!)
  if (neededZones.length === 1 && normCur === neededZones[0]) {
    return null;
  }

  const idx = neededZones.indexOf(normCur);
  const targetZone = idx >= 0 ? neededZones[(idx + 1) % neededZones.length] : neededZones[0];

  const zoneLabel = (z) => {
    const arr = slotMap[z] || [];
    const span = arr.length > 0 ? `#${arr[0]}–#${arr[arr.length - 1]}` : z.toUpperCase();
    return z === 'top' ? `Atas (${span})` : z === 'mid' ? `Tengah (${span})` : `Bawah (${span})`;
  };

  // Direct wall-to-wall or calibrated TOP -> MID transitions (NEVER enter MID blind from BOT!)
  if (normCur === 'top' && targetZone === 'mid') {
    return {
      direction: 'down',
      durationMs: cal.midDurationMs,
      xPct: cal.xPct,
      lowPct: cal.midLowPct,
      highPct: cal.midHighPct,
      toZone: 'mid',
      routeZones: neededZones,
      desc: `Halaman ${zoneLabel('mid')} [Y ${cal.midLowPct}%→${cal.midHighPct}%]`,
    };
  }
  if (normCur === 'top' && targetZone === 'bot') {
    return {
      direction: 'down',
      durationMs: cal.botDurationMs,
      xPct: cal.xPct,
      lowPct: cal.botLowPct,
      highPct: cal.botHighPct,
      toZone: 'bot',
      routeZones: neededZones,
      desc: `Terus ke ${zoneLabel('bot')} (Langkau Tengah)`,
    };
  }
  // Dual-Emulator B mode: exact 1-row (or 2-row) pixel-grid nudge for #21-#22 (keeps #15-#20 visible!)
  if (isDualB && normCur === 'mid' && targetZone === 'bot') {
    const botRows = Math.max(1, Math.min(2, Math.ceil((slotMap.bot?.length || 2) / 3)));
    const pitch = cal.rowPitchPct || 26;
    const stepDelta = Math.min(46, Math.max(18, Math.round(botRows * pitch * 0.96)));
    const lowPct = Math.min(76, 62);
    const highPct = Math.max(20, lowPct - stepDelta);
    const durMs = botRows === 1 ? 420 : 560;
    return {
      direction: 'down',
      durationMs: durMs,
      xPct: cal.xPct,
      lowPct,
      highPct,
      toZone: 'bot',
      rowNudge: botRows,
      routeZones: neededZones,
      desc: `Nudge +${botRows} baris ke ${zoneLabel('bot')} [Y ${lowPct}%→${highPct}%]`,
    };
  }
  if (normCur === 'mid' && targetZone === 'bot') {
    return {
      direction: 'down',
      durationMs: cal.botDurationMs,
      xPct: cal.xPct,
      lowPct: cal.botLowPct,
      highPct: cal.botHighPct,
      toZone: 'bot',
      routeZones: neededZones,
      desc: `Halaman ${zoneLabel('bot')}`,
    };
  }
  // Dual-Emulator B mode: symmetric 1-row nudge back BOT (#21-#22) -> MID (#12-#20) (never bounce to TOP!)
  if (isDualB && normCur === 'bot' && targetZone === 'mid') {
    const botRows = Math.max(1, Math.min(2, Math.ceil((slotMap.bot?.length || 2) / 3)));
    const pitch = cal.rowPitchPct || 26;
    const stepDelta = Math.min(46, Math.max(18, Math.round(botRows * pitch * 0.96)));
    const lowPct = Math.min(76, 62);
    const highPct = Math.max(20, lowPct - stepDelta);
    const durMs = botRows === 1 ? 420 : 560;
    return {
      direction: 'up',
      durationMs: durMs,
      xPct: cal.xPct,
      lowPct,
      highPct,
      toZone: 'mid',
      rowNudge: botRows,
      routeZones: neededZones,
      desc: `Nudge -${botRows} baris ke ${zoneLabel('mid')} [Y ${highPct}%→${lowPct}%]`,
    };
  }
  // From BOT -> TOP or BOT -> MID (single mode always anchors TOP first so MID never lands half-cut!)
  return {
    direction: 'up',
    durationMs: cal.topDurationMs,
    xPct: cal.xPct,
    lowPct: cal.topLowPct,
    highPct: cal.topHighPct,
    toZone: 'top',
    routeZones: neededZones,
    desc: `Kembali ${zoneLabel('top')}`,
  };
}

export async function sendAdbScrollSwipe({
  serial = '',
  direction = 'down',
  durationMs = 520,
  xPct = 50,
  lowPct = 74,
  highPct = 26,
}) {
  const timeoutMs = Math.max(9000, Number(durationMs || 520) + 7000);
  const reqInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serial, direction, durationMs, xPct, lowPct, highPct }),
  };

  let out = await fetchAdbEndpoint('/adb/swipe', reqInit, timeoutMs);
  if (!out?.data) {
    // Transient timeout/hiccup retry once before declaring bridge lost
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    out = await fetchAdbEndpoint('/adb/swipe', reqInit, timeoutMs);
  }
  if (!out?.data) {
    return { ok: false, error: 'ADB Bridge terputus (selepas cubaan semula)' };
  }
  return out.data;
}

let sharedAudioCtx = null;

/**
 * Generates a subtle synthesized alert tone when the Sensor detects mid-game disconnect/failure
 * or when a team elimination triggers cleanly, without requiring external audio assets.
 */
export function playSensorTone(kind = 'error') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = kind === 'error' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(kind === 'error' ? 420 : 740, now);
    if (kind === 'error') {
      osc.frequency.setValueAtTime(300, now + 0.14);
    }
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'error' ? 0.34 : 0.16));
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start(now);
    osc.stop(now + (kind === 'error' ? 0.36 : 0.18));
  } catch {
    // Audio playback blocked or unsupported
  }
}
