import { createWorker } from 'tesseract.js';
import { clampInt, detectActiveRowBands, ignSimilarity, prepareOcrCropCanvas } from './pubgOcrEngine';

export async function createSpectatorWorker() {
  return createWorker('eng');
}

export const EMULATOR_CROP_PRESETS = {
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
    label: 'BlueStacks Tingkap',
    topPct: 4.2,
    bottomPct: 0,
    leftPct: 0,
    rightPct: 3.8,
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
const TIGHT_HUD_SHIFT_X = -0.026;

function cardWidthForShift(shiftX) {
  return shiftX < 0 ? 0.277 : CARD_W_FRAC;
}

/**
 * Detects whether this frame uses a tight zero-margin HUD (`col0 ≈ 0.025`, e.g. 1682x944 GameLoop Normal Screen)
 * vs standard safe-area HUD (`col0 ≈ 0.051`), without shifting `img 1..3` frames unnecessarily.
 */
function detectSpectatorColShift(ctx, viewport) {
  const { x: vx, y: vy, w: vw, h: vh } = viewport;
  if (vw < 120 || vh < 80) return 0;
  const data = ctx.getImageData(vx, vy, vw, vh).data;

  const sampleSatInk = (xFrac0, xFrac1) => {
    const x0 = Math.max(0, Math.round(vw * xFrac0));
    const x1 = Math.min(vw, Math.round(vw * xFrac1));
    let satHits = 0;
    for (let r = 0; r < 3; r += 1) {
      const y0 = Math.round(vh * (ROW_FRACS[r] + 0.015));
      const y1 = Math.min(vh, Math.round(vh * (ROW_FRACS[r] + 0.075)));
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const idx = (y * vw + x) * 4;
          const rC = data[idx];
          const gC = data[idx + 1];
          const bC = data[idx + 2];
          const sat = Math.max(rC, gC, bC) - Math.min(rC, gC, bC);
          if (sat > 42 && !(rC < 90 && gC > 130 && bC > 85)) satHits += 1;
        }
      }
    }
    return satHits;
  };

  // Standard HUD slots sit at [0.058..0.088] and [0.340..0.370]; tight HUD shifts left into [0.026..0.048] & [0.312..0.332]
  const tightLeftHits = sampleSatInk(0.026, 0.048);
  const tightMidGapHits = sampleSatInk(0.312, 0.330);
  const stdLeftHits = sampleSatInk(0.058, 0.088);

  if (tightLeftHits >= 12 && tightMidGapHits >= 10 && tightLeftHits >= stdLeftHits) {
    return TIGHT_HUD_SHIFT_X;
  }
  return 0;
}

/**
 * Computes inner Spectator Team Details HUD bounding boxes (Team YY counter + 3x3 card grid)
 * inside any captured emulator video frame using the active crop preset percentages.
 */
export function computeSpectatorGridLayout(
  width,
  height,
  crop = EMULATOR_CROP_PRESETS.gameloop_win,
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

  const cardWFrac = cardWidthForShift(colShiftX);
  const cards = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      cards.push({
        index: row * 3 + col,
        row,
        col,
        x: Math.max(vx, vx + Math.round(vw * (COL_FRACS[col] + colShiftX))),
        y: vy + Math.round(vh * ROW_FRACS[row]),
        w: Math.round(vw * cardWFrac),
        h: Math.round(vh * CARD_H_FRAC),
      });
    }
  }

  return { viewport: { x: vx, y: vy, w: vw, h: vh }, teamCounterRect, cards, colShiftX };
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
  let maxIgnLuma = 0;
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
      if (maxC > maxIgnLuma) maxIgnLuma = maxC;
      if (bgLumas.length < 400 && (x % 6 === 0 || y % 6 === 0)) {
        bgLumas.push(luma);
      }
    }
  }

  bgLumas.sort((a, b) => a - b);
  const bgMedian = bgLumas[Math.floor(bgLumas.length * 0.35)] ?? 20;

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
      if (maxC - bgMedian > 42) badgeBright += 1;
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

  // Eliminated squads show circular "Elims" stamp at bottom-left AND dimmed IGN column (< ~195 vs ~220-255 alive)
  const isDimmed = maxIgnLuma < 192;
  const hasElimsBadge = badgeDensity >= 0.06 && badgePeak - bgMedian >= 40;
  const isEliminated = Boolean(hasElimsBadge && isDimmed && activeTextRows >= 2);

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

async function readSpectatorTeamCounter(worker, canvas, rect) {
  // Crop strictly the numeric count after "Team" ("Remaining XX Team [YY]")
  const tx = rect.x + rect.w * 0.69;
  const tw = rect.w * 0.31;
  const crop = prepareOcrCropCanvas(canvas, tx, rect.y + rect.h * 0.22, tw, rect.h * 0.8, {
    scale: Math.max(2.0, Math.min(3.0, 90 / Math.max(18, rect.h))),
    mode: 'luma',
    adaptiveBg: true,
    autoStretch: true,
    bgMargin: 14,
    pad: 16,
  });
  for (const psm of ['7', '8']) {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: psm,
    });
    const res = await worker.recognize(crop);
    const digits = String(res?.data?.text || '').replace(/\D/g, '');
    if (digits) {
      const val = clampInt(digits.slice(-2), 1, 25, 0);
      if (val >= 1 && val <= 25) return { raw: digits, remainingTeams: val, remainingPlayers: null };
    }
  }
  return { raw: '', remainingTeams: null, remainingPlayers: null };
}

/**
 * Removes the leftmost '/' slash run inside a scaled "/X Eliminations" crop ONLY when a
 * second ink component (the digit itself) immediately follows before "Eliminations",
 * so a bare "1" is never erased as a slash.
 */
function eraseLeadingSlashFromCrop(cropCanvas) {
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = cropCanvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const colInk = new Uint16Array(width);
  for (let x = 0; x < width; x += 1) {
    let dark = 0;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4] < 175) dark += 1;
    }
    colInk[x] = dark;
  }
  // Collect connected horizontal ink runs in left 58% of crop
  const runs = [];
  let inRun = false;
  let rStart = 0;
  const scanLimit = Math.round(width * 0.58);
  for (let x = 0; x < scanLimit; x += 1) {
    if (colInk[x] >= 2) {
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

function parseKillLineString(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\|/g, '1')
    .replace(/!/g, '1');
  const mStart = cleaned.match(/^(\d{1,2})\s*(?:[Ee]|$)/);
  if (mStart) return clampInt(mStart[1], 0, 25, 0);
  const mBeforeElim = cleaned.match(/(\d{1,2})\s*[Ee][l1iI!][imn]/i);
  if (mBeforeElim) return clampInt(mBeforeElim[1], 0, 25, 0);
  const mAny = cleaned.match(/^(\d{1,2})\b/);
  if (mAny && /elim|mnat|inat|minat/i.test(cleaned)) {
    return clampInt(mAny[1], 0, 25, 0);
  }
  return 0;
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

async function readSpectatorCardSlot(worker, canvas, rect) {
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
  for (const mode of ['max', 'luma']) {
    const crop = prepareOcrCropCanvas(canvas, sx, sy, sw, sh, {
      scale,
      mode,
      adaptiveBg: true,
      autoStretch: true,
      bgMargin: mode === 'max' ? 6 : 8,
      pad: 18,
    });
    for (const psm of ['7', '8']) {
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: psm,
      });
      const res = await worker.recognize(crop);
      const digits = String(res?.data?.text || '').replace(/\D/g, '');
      if (digits.length >= 2) {
        const parsed = Number.parseInt(digits.slice(0, 2), 10);
        if (parsed >= 1 && parsed <= 25) return parsed;
      } else if (digits.length === 1 && !singleDigitCandidate) {
        const parsed = Number.parseInt(digits, 10);
        if (parsed >= 1 && parsed <= 9) singleDigitCandidate = parsed;
      }
    }
  }
  return singleDigitCandidate;
}

async function readCardFirstIgn(worker, canvas, rect) {
  const ix = rect.x + rect.w * 0.145;
  const iw = rect.w * 0.54;
  const iy = rect.y + rect.h * 0.04;
  const ih = (rect.h * 0.9) / 4;
  const scale = Math.max(1.8, Math.min(4.0, 48 / Math.max(10, ih)));
  const crop = prepareOcrCropCanvas(canvas, ix, iy, iw, ih, {
    scale,
    mode: 'max',
    adaptiveBg: true,
    autoStretch: true,
    bgMargin: 10,
    pad: 14,
  });
  await worker.setParameters({
    tessedit_char_whitelist: '',
    tessedit_pageseg_mode: '7',
  });
  const res = await worker.recognize(crop);
  return String(res?.data?.text || '').replace(/\s+/g, ' ').trim();
}

function matchSlotByRosterIgn(ignText, sheetRows = []) {
  if (!ignText || ignText.length < 3 || !Array.isArray(sheetRows) || sheetRows.length === 0) return null;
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
    for (const p of players) {
      const sim = ignSimilarity(ignText, p);
      if (sim > bestSim) {
        bestSim = sim;
        bestSlot = slotNum;
      }
    }
  }
  return bestSim >= 0.72 ? bestSlot : null;
}

async function readSpectatorCardKills(worker, canvas, ctx, rect, isDimmedCard = false) {
  // Always detect dimmed dead-teammate rows too (62 luma) so kills of dead teammates are never missed
  const bands = detectActiveRowBands(
    ctx,
    rect.x + rect.w * 0.715,
    rect.y + rect.h * 0.03,
    rect.w * 0.265,
    rect.h * 0.94,
    4,
    false,
    62
  );
  let sumKills = 0;
  const playerKills = [];
  const kx = rect.x + rect.w * 0.708;
  const kw = rect.w * 0.282;

  for (const band of bands) {
    const scale = Math.max(2.0, Math.min(5.0, 56 / Math.max(8, band.h)));
    const crop = prepareOcrCropCanvas(canvas, kx, band.y - 1, kw, band.h + 2, {
      scale,
      mode: 'max',
      adaptiveBg: true,
      autoStretch: true,
      bgMargin: isDimmedCard ? 7 : 12,
      pad: 14,
    });
    eraseLeadingSlashFromCrop(crop);
    await worker.setParameters({
      tessedit_char_whitelist: '',
      tessedit_pageseg_mode: '7',
    });
    const res = await worker.recognize(crop);
    const kills = parseKillLineString(res?.data?.text);
    playerKills.push(kills);
    sumKills += kills;
  }

  return { totalKills: sumKills, playerKills };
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
      if (sj >= 1 && ((diff >= 0 && sj >= si + diff && sj <= si + diff + 3) || (diff < 0 && sj <= si + diff))) {
        matches += 1;
      }
    }
    if (matches > bestScore) {
      bestScore = matches;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return;
  // Only fill a missing slot when strictly sandwiched between two valid anchors (e.g. 17, ?, 19 -> 18)
  for (let i = 1; i < occ.length - 1; i += 1) {
    const cur = Number(occ[i].slot) || 0;
    const prev = Number(occ[i - 1].slot) || 0;
    const next = Number(occ[i + 1].slot) || 0;
    if (prev >= 1 && next >= prev + 2 && next - prev === 2 && (cur <= prev || cur >= next)) {
      occ[i].slot = prev + 1;
    }
  }
}

/**
 * Full single-frame extraction pass on one Spectator screenshot/video canvas.
 * Detects grid layout, health status, `Team YY` counter, occupied slots, kills, and eliminated flags.
 */
export async function scanSpectatorCanvas(
  canvas,
  crop = EMULATOR_CROP_PRESETS.gameloop_win,
  worker = null,
  options = {}
) {
  const { slotCacheByCell = null, skipSlotOcrIfCached = false, sheetRows = null } = options;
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

  const colShiftX = detectSpectatorColShift(ctx, baseLayout.viewport);
  const layout = computeSpectatorGridLayout(width, height, crop, colShiftX);

  const pixelCards = layout.cards.map((rect) => ({
    ...rect,
    ...inspectSpectatorCardState(ctx, rect),
    slot: null,
    totalKills: 0,
    playerKills: [0, 0, 0, 0],
  }));

  const occupiedCards = pixelCards.filter((c) => c.isOccupied);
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

  const ownWorker = worker || (await createWorker('eng'));
  let counter = { remainingTeams: null, remainingPlayers: null };
  try {
    counter = await readSpectatorTeamCounter(ownWorker, canvas, layout.teamCounterRect);
    for (const card of pixelCards) {
      if (!card.isOccupied) continue;
      const cachedSlot = slotCacheByCell ? slotCacheByCell.get(card.index) : null;
      if (skipSlotOcrIfCached && cachedSlot >= 1 && cachedSlot <= 25) {
        card.slot = cachedSlot;
      } else {
        let detected = await readSpectatorCardSlot(ownWorker, canvas, card);
        if (sheetRows && sheetRows.length > 0 && (!detected || detected > 12)) {
          const ign1 = await readCardFirstIgn(ownWorker, canvas, card);
          const rosterSlot = matchSlotByRosterIgn(ign1, sheetRows);
          if (rosterSlot) detected = rosterSlot;
        }
        card.slot = detected;
        if (card.slot && slotCacheByCell) {
          slotCacheByCell.set(card.index, card.slot);
        }
      }
      const killInfo = await readSpectatorCardKills(ownWorker, canvas, ctx, card, card.isDimmed);
      card.totalKills = killInfo.totalKills;
      card.playerKills = killInfo.playerKills;
    }
    repairGridAscendingSlots(pixelCards);
  } finally {
    if (!worker) {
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
export function evaluateCaptureSensorHealth({
  sourceA,
  sourceB,
  rows = [],
  bridgeConnected = false,
  mode = 'dual',
  adbAutoScroll = null,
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
    if (src.lastScanReason === 'NO_SPECTATOR_GRID') {
      return {
        level: 'error',
        code: 'WRONG_SCREEN',
        message: `${label}: Kotak Team Details (3×3) tidak kelihatan — pastikan emulator sedang paparkan skrin Team Details, atau betulkan Preset Crop.`,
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
      return {
        level: 'ok',
        code: 'OK',
        message: `${label}: Terkunci pada ${src.occupiedCount} kad slot.`,
      };
    }
    return {
      level: 'warn',
      code: 'WAITING_FRAME',
      message: `${label}: Menunggu imbasan frame pertama...`,
    };
  };

  const aStatus = checkSource(sourceA, 'Sumber A (Atas)');
  const bStatus = mode === 'dual' ? checkSource(sourceB, 'Sumber B (Bawah)') : null;

  if (aStatus.level === 'error') issues.push(aStatus);
  if (bStatus && bStatus.level === 'error') issues.push(bStatus);

  // Check overlapping slots between Source A and Source B
  const slotsA = new Set((sourceA?.detectedSlots || []).filter(Boolean));
  const slotsB = new Set((sourceB?.detectedSlots || []).filter(Boolean));
  const overlap = [...slotsA].filter((s) => slotsB.has(s));
  if (overlap.length > 0 && mode === 'dual') {
    issues.push({
      level: 'warn',
      code: 'SLOT_OVERLAP',
      message: `Slot #${overlap.join(', #')} kelihatan di KEDUA-DUA Sumber A & B. Skrol satu emulator ke atas/bawah supaya liputan penuh #03–#22 tanpa bertindih.`,
    });
  }

  if (aStatus.level === 'warn') issues.push(aStatus);
  if (bStatus && bStatus.level === 'warn') issues.push(bStatus);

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

  if (mode === 'single' && adbAutoScroll?.enabled) {
    if (!adbAutoScroll.bridgeOnline) {
      issues.push({
        level: 'error',
        code: 'ADB_BRIDGE_OFFLINE',
        message: 'ADB Bridge tidak aktif (Port 4178) — klik scripts\\Start-ADB-Bridge.bat atau jalankan "npm run adb-bridge" dahulu.',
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

  const adbOk = mode !== 'single' || !adbAutoScroll?.enabled || (adbAutoScroll.bridgeOnline && Boolean(adbAutoScroll.serial) && !adbAutoScroll.lastError);
  // In single-emulator fallback while B isn't connected yet, allow running with warning if A is OK and ADB (if enabled) is ready
  const canRun = aStatus.level === 'ok' && adbOk && (mode !== 'dual' || bStatus?.level !== 'error' || !sourceB?.streamActive);

  return {
    overall,
    canRun,
    aStatus,
    bStatus,
    overlap,
    activeSheetTeams,
    issues,
  };
}

const ADB_BRIDGE_ENDPOINTS = ['http://127.0.0.1:4178', 'http://127.0.0.1:4177'];

async function fetchAdbEndpoint(path, init = undefined, timeoutMs = 2500) {
  for (const base of ADB_BRIDGE_ENDPOINTS) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}${path}`, { ...init, signal: ctrl.signal, cache: 'no-store' });
      if (res.ok || res.status === 400 || res.status === 500) {
        const data = await res.json().catch(() => null);
        if (data && ('service' in data || 'devices' in data || 'coords' in data || 'error' in data)) {
          return { base, status: res.status, data };
        }
      }
    } catch {
      // Try next candidate bridge port
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

export async function probeAdbBridge() {
  const out = await fetchAdbEndpoint('/adb/status', undefined, 2500);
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
    4500
  );
  if (!out?.data) {
    return { ok: false, devices: [], preferredSerial: '', message: 'ADB Bridge tidak aktif' };
  }
  return out.data;
}

export async function sendAdbScrollSwipe({
  serial = '',
  direction = 'down',
  durationMs = 520,
  xPct = 50,
  lowPct = 74,
  highPct = 26,
}) {
  const out = await fetchAdbEndpoint(
    '/adb/swipe',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serial, direction, durationMs, xPct, lowPct, highPct }),
    },
    5000
  );
  if (!out?.data) {
    return { ok: false, error: 'ADB Bridge terputus' };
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
