import { createWorker } from 'tesseract.js';
import { lookupTeamDirectoryEntry, normalizeTeamDirName } from './sync';

function clampInt(val, min, max, fallback = 0) {
  const n = Math.trunc(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeIgnCore(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[Ł£]/g, 'L')
    .replace(/[Ø]/g, 'O')
    .replace(/[ÉÈÊË]/g, 'E')
    .replace(/[ÁÀÂÃ]/g, 'A')
    .replace(/[^A-Z0-9]/g, '');
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? dp[j - 1] : Math.min(dp[j - 1], prev, dp[j]) + 1;
      dp[j - 1] = prev;
      prev = cost;
    }
    dp[b.length] = prev;
  }
  return dp[b.length];
}

function ignSimilarity(rawA, rawB) {
  const a = normalizeIgnCore(rawA);
  const b = normalizeIgnCore(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    return 0.86;
  }
  const dist = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  return Math.max(0, 1 - dist / maxLen);
}

function inferTeamPrefixFromPlayers(players) {
  const cleaned = (players || []).map((p) => String(p || '').trim()).filter((p) => p.length >= 3);
  if (cleaned.length < 2) return '';
  // Look for repeated uppercase prefix (e.g. SEAL..., Sx..., DIY..., MBDK..., 6BS..., D2W...)
  const tokens = cleaned.map((p) => {
    const m = p.match(/^([A-Za-z0-9]{2,6})(?:[\s|._→-]+|(?=[A-Z][a-z]))/);
    if (m?.[1]) return m[1].toUpperCase();
    const caps = p.match(/^([A-Z0-9]{2,5})/);
    return caps?.[1] || '';
  });
  const counts = new Map();
  for (const t of tokens) {
    if (!t) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [tok, cnt] of counts.entries()) {
    if (cnt >= 2 && cnt > bestCount) {
      best = tok;
      bestCount = cnt;
    }
  }
  return best;
}

async function loadImageToCanvas(file) {
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  bmp.close?.();
  return { canvas, ctx, width: canvas.width, height: canvas.height };
}

/**
 * Crops a rectangle, upscales cleanly, and converts bright/colored text on dark HUD
 * into crisp black text on pure white background with padding so Tesseract reads reliably.
 */
function prepareOcrCropCanvas(sourceCanvas, sx, sy, sw, sh, { scale = 2.6, maxChannel = false, pad = 12, threshold = 85 } = {}) {
  const rx = Math.max(0, Math.round(sx));
  const ry = Math.max(0, Math.round(sy));
  const rw = Math.max(2, Math.min(sourceCanvas.width - rx, Math.round(sw)));
  const rh = Math.max(2, Math.min(sourceCanvas.height - ry, Math.round(sh)));

  const outW = Math.max(8, Math.round(rw * scale) + pad * 2);
  const outH = Math.max(8, Math.round(rh * scale) + pad * 2);
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d', { willReadFrequently: true });
  octx.fillStyle = '#FFFFFF';
  octx.fillRect(0, 0, outW, outH);

  const tmp = document.createElement('canvas');
  tmp.width = Math.round(rw * scale);
  tmp.height = Math.round(rh * scale);
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(sourceCanvas, rx, ry, rw, rh, 0, 0, tmp.width, tmp.height);

  const imgData = tctx.getImageData(0, 0, tmp.width, tmp.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const metric = maxChannel ? Math.max(r, g, b) : 0.299 * r + 0.587 * g + 0.114 * b;
    // Invert dark-bg white/colored HUD text -> black text on clean white canvas
    const boosted = metric <= threshold ? 255 : Math.max(0, 255 - Math.round((metric - threshold) * 2.1));
    data[i] = boosted;
    data[i + 1] = boosted;
    data[i + 2] = boosted;
    data[i + 3] = 255;
  }
  tctx.putImageData(imgData, 0, 0);
  octx.drawImage(tmp, pad, pad);
  return out;
}

/**
 * Slices a horizontal player-card region into up to 4 vertical row sub-bands using
 * pixel brightness so IGN and Eliminations stay 1-to-1 aligned per player line.
 */
function detectHorizontalTextBands(ctx, sx, sy, sw, sh, expectedRows = 4) {
  const rx = Math.max(0, Math.round(sx));
  const ry = Math.max(0, Math.round(sy));
  const rw = Math.max(2, Math.round(sw));
  const rh = Math.max(4, Math.round(sh));
  const data = ctx.getImageData(rx, ry, rw, rh).data;

  const rowBright = new Float32Array(rh);
  for (let y = 0; y < rh; y += 1) {
    let bright = 0;
    const base = y * rw * 4;
    for (let x = 0; x < rw; x += 2) {
      const idx = base + x * 4;
      const lum = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      if (lum > 125) bright += 1;
    }
    rowBright[y] = bright;
  }

  // Always check 4 equal horizontal quarters and trim slightly; PUBG cards use fixed 4-row spacing
  const bands = [];
  const step = rh / expectedRows;
  for (let r = 0; r < expectedRows; r += 1) {
    const bTop = Math.round(ry + r * step);
    const bBot = Math.round(ry + (r + 1) * step);
    const localStart = Math.max(0, Math.round(r * step));
    const localEnd = Math.min(rh, Math.round((r + 1) * step));
    let totalBright = 0;
    for (let y = localStart; y < localEnd; y += 1) {
      totalBright += rowBright[y];
    }
    if (totalBright >= 2) {
      bands.push({ y: bTop, h: Math.max(4, bBot - bTop) });
    }
  }
  return bands;
}

function cleanOcrIgnLine(rawText) {
  return String(rawText || '')
    .replace(/\r/g, '\n')
    .split('\n')[0]
    .replace(/\/?\s*\d+\s*eliminations?/gi, '')
    .replace(/^[^A-Za-z0-9\u4e00-\u9fff]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
}

function parseKillsFromText(rawText) {
  const txt = String(rawText || '')
    .replace(/O(?=\s*elim)/gi, '0')
    .replace(/[Il|](?=\s*elim)/g, '1');
  const m = txt.match(/(\d{1,2})\s*(?:e|elim|elims|elimination|eliminations)?/i);
  if (m?.[1]) {
    const val = clampInt(m[1], 0, 40, 0);
    return val;
  }
  return null;
}

/**
 * Detects the 16:9 HUD bounding area inside an Attendance screenshot (supports 16:9, 20:9, iPad 4:3).
 */
function detectAttendanceHudBounds(ctx, width, height) {
  // PUBG Attendance UI keeps a fixed 16:9 aspect layout inside centered viewport
  const idealHudW = Math.min(width, Math.round(height * 1.82));
  const idealHudLeft = Math.round((width - idealHudW) / 2);

  // Scan bright text columns in main card band y=[22%..90%] to refine left/right margins
  const yStart = Math.round(height * 0.22);
  const yEnd = Math.round(height * 0.9);
  const imgData = ctx.getImageData(0, yStart, width, Math.max(4, yEnd - yStart)).data;
  let minX = width;
  let maxX = 0;
  for (let y = 0; y < yEnd - yStart; y += 3) {
    const base = y * width * 4;
    for (let x = Math.round(width * 0.05); x < Math.round(width * 0.94); x += 3) {
      const idx = base + x * 4;
      const mx = Math.max(imgData[idx], imgData[idx + 1], imgData[idx + 2]);
      if (mx > 130) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  if (maxX - minX > width * 0.5 && maxX - minX < width * 0.92) {
    const span = maxX - minX;
    // Left text starts slightly inside card 1 (~3% of HUD width), right text ends ~90% of HUD width
    const hudW = Math.round(span / 0.87);
    const hudLeft = Math.max(0, Math.round(minX - hudW * 0.032));
    return {
      hudLeft: Math.round((hudLeft + idealHudLeft) / 2),
      hudW: Math.round((hudW + idealHudW) / 2),
      yTop: Math.round(height * 0.21),
      yBot: Math.round(height * 0.915),
    };
  }

  return {
    hudLeft: idealHudLeft,
    hudW: idealHudW,
    yTop: Math.round(height * 0.21),
    yBot: Math.round(height * 0.915),
  };
}

/**
 * Extracts Slot # (1-25) and up to 4 Player IGNs from PUBG Mobile Attendance screenshots.
 * Runs 100% client-side with Tesseract.js (free, zero API limits).
 */
export async function extractAttendanceFromFiles(files, { directoryEntries = [], existingRows = [], onProgress } = {}) {
  const fileList = Array.from(files || []).filter((f) => f && String(f.type || '').startsWith('image/'));
  if (fileList.length === 0) {
    throw new Error('Pilih sekurang-kurangnya 1 gambar screenshot Attendance.');
  }

  const worker = await createWorker('eng');
  const cardsBySlot = new Map();

  try {
    const totalCards = fileList.length * 9;
    let doneCards = 0;

    for (let fIdx = 0; fIdx < fileList.length; fIdx += 1) {
      const { canvas, ctx, width, height } = await loadImageToCanvas(fileList[fIdx]);
      const { hudLeft, hudW, yTop, yBot } = detectAttendanceHudBounds(ctx, width, height);
      const colRanges = [
        [hudLeft + hudW * 0.025, hudW * 0.295],
        [hudLeft + hudW * 0.34, hudW * 0.295],
        [hudLeft + hudW * 0.655, hudW * 0.295],
      ];
      const gridH = yBot - yTop;
      const rowH = gridH * 0.312;
      const rowGap = gridH * 0.032;

      for (let r = 0; r < 3; r += 1) {
        const cardY = yTop + r * (rowH + rowGap);
        for (let c = 0; c < 3; c += 1) {
          const [cardX, cardW] = colRanges[c];
          doneCards += 1;
          onProgress?.({
            phase: 'attendance',
            current: doneCards,
            total: totalCards,
            pct: Math.round((doneCards / totalCards) * 100),
            label: `Mengimbas Attendance ${fIdx + 1}/${fileList.length} • Kotak ${r * 3 + c + 1}/9`,
          });

          // 1. Read bright colored 2-digit Slot Number (top-left of card)
          const slotCrop = prepareOcrCropCanvas(
            canvas,
            cardX,
            cardY,
            cardW * 0.19,
            rowH * 0.36,
            { scale: 3, maxChannel: true, threshold: 92, pad: 14 }
          );
          await worker.setParameters({
            tessedit_char_whitelist: '0123456789',
            tessedit_pageseg_mode: '7',
          });
          const slotRes = await worker.recognize(slotCrop);
          const slotDigits = String(slotRes?.data?.text || '').replace(/\D/g, '');
          const slotNum = clampInt(slotDigits.slice(0, 2), 1, 25, 0);
          if (!slotNum) continue;

          // 2. Read middle IGN strip ONLY (skip '/0 Eliminations' on right side!)
          const bands = detectHorizontalTextBands(
            ctx,
            cardX + cardW * 0.16,
            cardY + rowH * 0.03,
            cardW * 0.47,
            rowH * 0.94,
            4
          );
          if (bands.length === 0) continue;

          await worker.setParameters({
            tessedit_char_whitelist: '',
            tessedit_pageseg_mode: '7',
          });
          const players = [];
          for (const band of bands) {
            const nameCrop = prepareOcrCropCanvas(
              canvas,
              cardX + cardW * 0.155,
              band.y,
              cardW * 0.48,
              band.h,
              { scale: 2.8, maxChannel: false, threshold: 92, pad: 10 }
            );
            const nameRes = await worker.recognize(nameCrop);
            const cleaned = cleanOcrIgnLine(nameRes?.data?.text);
            if (cleaned.length >= 2) {
              players.push(cleaned);
            }
          }
          if (players.length === 0) continue;

          const existingForSlot = existingRows.find((row, idx) => (Number(row?.slot) || idx + 1) === slotNum);
          const inferredPrefix = inferTeamPrefixFromPlayers(players);
          const candidateTeamName =
            normalizeTeamDirName(existingForSlot?.teamName) ||
            (inferredPrefix ? inferredPrefix : `TEAM SLOT ${String(slotNum).padStart(2, '0')}`);
          const dirMatch =
            lookupTeamDirectoryEntry(directoryEntries, candidateTeamName) ||
            (inferredPrefix ? lookupTeamDirectoryEntry(directoryEntries, inferredPrefix) : null);

          const prevCard = cardsBySlot.get(slotNum);
          if (!prevCard || players.length > prevCard.players.length) {
            cardsBySlot.set(slotNum, {
              slot: slotNum,
              teamName: normalizeTeamDirName(dirMatch?.teamName || candidateTeamName),
              teamTag: dirMatch?.teamTag || existingForSlot?.teamTag || inferredPrefix || '',
              logoUrl: dirMatch?.logoUrl || existingForSlot?.logoUrl || '',
              players,
            });
          }
        }
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  return Array.from(cardsBySlot.values()).sort((a, b) => a.slot - b.slot);
}

/**
 * Finds the gold vertical divider + left/right result table bounds in PUBG Match Result screenshots.
 */
function detectResultTableGeometry(ctx, width, height) {
  let bestSplitX = Math.round(width * 0.525);
  let bestGoldCount = 0;
  let splitTop = Math.round(height * 0.178);
  let splitBottom = Math.round(height * 0.86);

  const imgData = ctx.getImageData(0, 0, width, height).data;
  for (let x = Math.round(width * 0.44); x <= Math.round(width * 0.6); x += 1) {
    let count = 0;
    let firstY = height;
    let lastY = 0;
    for (let y = Math.round(height * 0.14); y <= Math.round(height * 0.91); y += 2) {
      const idx = (y * width + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r > 140 && g > 100 && b < 85 && r - b > 75) {
        count += 1;
        if (y < firstY) firstY = y;
        if (y > lastY) lastY = y;
      }
    }
    if (count > bestGoldCount) {
      bestGoldCount = count;
      bestSplitX = x;
      if (count > 20) {
        splitTop = firstY;
        splitBottom = lastY;
      }
    }
  }

  const panelH = Math.max(120, splitBottom - splitTop);
  const hudW = Math.min(width, Math.round(height * 1.88));
  const hudLeft = Math.round((width - hudW) / 2);
  const leftPanelX = Math.max(hudLeft, Math.round(bestSplitX - hudW * 0.435));
  const leftPanelW = Math.max(80, bestSplitX - leftPanelX - 4);
  const rightPanelX = bestSplitX + 2;
  const rightPanelW = Math.min(width - rightPanelX - 4, Math.round(hudW * 0.40));

  // Detect horizontal dark separator valleys on the right column to segment visible rank cards
  const rightTop = Math.max(0, splitTop - 4);
  const rightBottom = Math.min(height, splitBottom + 4);
  const rightScanH = rightBottom - rightTop;
  const rowMean = new Float32Array(rightScanH);
  for (let y = 0; y < rightScanH; y += 1) {
    let sum = 0;
    let cnt = 0;
    const absY = rightTop + y;
    for (let x = rightPanelX + Math.round(rightPanelW * 0.06); x < rightPanelX + Math.round(rightPanelW * 0.94); x += 3) {
      const idx = (absY * width + x) * 4;
      sum += (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
      cnt += 1;
    }
    rowMean[y] = cnt ? sum / cnt : 0;
  }

  // Cards have olive/gold fill (>28 mean); gaps between cards drop sharply (<22 or sudden local valley)
  const rawSegments = [];
  let inSeg = false;
  let segStart = 0;
  for (let y = 0; y < rightScanH; y += 1) {
    const isCard = rowMean[y] > 26;
    if (isCard && !inSeg) {
      inSeg = true;
      segStart = y;
    } else if (!isCard && inSeg) {
      if (y - segStart >= rightScanH * 0.22) {
        rawSegments.push({ top: rightTop + segStart, height: y - segStart });
      }
      inSeg = false;
    }
  }
  if (inSeg && rightScanH - segStart >= rightScanH * 0.22) {
    rawSegments.push({ top: rightTop + segStart, height: rightScanH - segStart });
  }

  // Fallback to clean 3 equal slots if dark valleys were faint on bright screenshots
  const rightBlocks =
    rawSegments.length >= 2 && rawSegments.length <= 4
      ? rawSegments
      : [0, 1, 2].map((i) => ({
          top: Math.round(splitTop + (i * panelH) / 3),
          height: Math.round(panelH / 3),
        }));

  return {
    leftPanelX,
    leftPanelW,
    leftTop: splitTop,
    leftCardH: Math.round(panelH * 0.435),
    rightPanelX,
    rightPanelW,
    rightBlocks,
  };
}

/**
 * Matches a parsed Rank Block (up to 4 player IGNs) against Attendance Roster slots.
 */
function matchBlockToAttendance(blockPlayers, attendanceRoster) {
  if (!Array.isArray(attendanceRoster) || attendanceRoster.length === 0) {
    return { slot: null, teamName: '', confidence: 0, matchedPlayers: [] };
  }

  let bestSlot = null;
  let bestScore = 0;
  let bestMatchedPairs = [];

  for (const team of attendanceRoster) {
    const rosterIgns = Array.isArray(team.players) ? team.players : [];
    if (rosterIgns.length === 0) continue;
    let totalSim = 0;
    let hits = 0;
    const pairs = [];
    for (const bp of blockPlayers) {
      let rowBestSim = 0;
      let rowBestIgn = '';
      for (const rIgn of rosterIgns) {
        const sim = ignSimilarity(bp.ign, rIgn);
        if (sim > rowBestSim) {
          rowBestSim = sim;
          rowBestIgn = rIgn;
        }
      }
      if (rowBestSim >= 0.56) {
        hits += 1;
        totalSim += rowBestSim;
        pairs.push({ rawIgn: bp.ign, canonicalIgn: rowBestIgn, kills: bp.kills, sim: rowBestSim });
      }
    }
    const combinedScore = hits * 1.5 + totalSim;
    if (hits > 0 && combinedScore > bestScore) {
      bestScore = combinedScore;
      bestSlot = team;
      bestMatchedPairs = pairs;
    }
  }

  if (!bestSlot) {
    return { slot: null, teamName: '', confidence: 0, matchedPlayers: [] };
  }

  const confidence = Math.min(1, bestMatchedPairs.reduce((s, p) => s + p.sim, 0) / Math.max(1, blockPlayers.length));
  return {
    slot: bestSlot.slot,
    teamName: bestSlot.teamName,
    teamTag: bestSlot.teamTag || '',
    logoUrl: bestSlot.logoUrl || '',
    confidence: Math.round(confidence * 100),
    matchedPlayers: bestMatchedPairs,
  };
}

async function readRankBlockFromRegion(worker, canvas, ctx, { x, y, w, h, fixedRank = null }) {
  let rank = fixedRank;
  if (!rank) {
    const rankCrop = prepareOcrCropCanvas(canvas, x, y + h * 0.14, w * 0.19, h * 0.72, {
      scale: 3,
      maxChannel: true,
      threshold: 95,
      pad: 14,
    });
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: '7',
    });
    const rRes = await worker.recognize(rankCrop);
    const digits = String(rRes?.data?.text || '').replace(/\D/g, '');
    rank = clampInt(digits.slice(0, 2), 1, 25, 0);
  }

  if (!rank) return null;

  const bands = detectHorizontalTextBands(ctx, x + w * 0.19, y + h * 0.04, w * 0.50, h * 0.92, 4);
  if (bands.length === 0) return null;

  const players = [];
  for (const band of bands) {
    const ignCrop = prepareOcrCropCanvas(canvas, x + w * 0.195, band.y, w * 0.49, band.h, {
      scale: 2.8,
      maxChannel: false,
      threshold: 90,
      pad: 10,
    });
    await worker.setParameters({
      tessedit_char_whitelist: '',
      tessedit_pageseg_mode: '7',
    });
    const ignRes = await worker.recognize(ignCrop);
    const ign = cleanOcrIgnLine(ignRes?.data?.text);

    const killsCrop = prepareOcrCropCanvas(canvas, x + w * 0.70, band.y, w * 0.28, band.h, {
      scale: 3,
      maxChannel: false,
      threshold: 88,
      pad: 12,
    });
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789eliminationsELIMINATIONS ',
      tessedit_pageseg_mode: '7',
    });
    const killsRes = await worker.recognize(killsCrop);
    const killsParsed = parseKillsFromText(killsRes?.data?.text);
    const kills = killsParsed === null ? 0 : killsParsed;

    if (ign.length >= 2 || kills > 0) {
      players.push({ ign: ign || `Player ${players.length + 1}`, kills });
    }
  }

  if (players.length === 0) return null;
  const totalKills = players.reduce((s, p) => s + (Number(p.kills) || 0), 0);
  return { rank, players, totalKills };
}

/**
 * Extracts Match Placement + Player Eliminations + MVP from SS1..SS7 PUBG End-of-Match screenshots,
 * deduplicates overlapping ranks, and maps each rank to the Attendance Roster.
 */
export async function extractMatchResultsFromFiles(files, attendanceRoster = [], onProgress) {
  const fileList = Array.from(files || []).filter((f) => f && String(f.type || '').startsWith('image/'));
  if (fileList.length === 0) {
    throw new Error('Pilih sekurang-kurangnya 1 screenshot Result (SS1-SS7).');
  }

  const worker = await createWorker('eng');
  const blocksByRank = new Map();

  try {
    for (let fIdx = 0; fIdx < fileList.length; fIdx += 1) {
      onProgress?.({
        phase: 'result',
        current: fIdx + 1,
        total: fileList.length,
        pct: Math.round(((fIdx + 0.2) / fileList.length) * 100),
        label: `Memproses Result ${fIdx + 1}/${fileList.length}…`,
      });

      const { canvas, ctx, width, height } = await loadImageToCanvas(fileList[fIdx]);
      const geo = detectResultTableGeometry(ctx, width, height);

      // Left Panel (#1 & #2) - scan on first image or whenever #1/#2 missing/fewer rows
      const candidates = [];
      if (!blocksByRank.has(1)) {
        const b1 = await readRankBlockFromRegion(worker, canvas, ctx, {
          x: geo.leftPanelX,
          y: geo.leftTop,
          w: geo.leftPanelW,
          h: geo.leftCardH,
          fixedRank: 1,
        });
        if (b1) candidates.push(b1);
      }
      if (!blocksByRank.has(2)) {
        const b2 = await readRankBlockFromRegion(worker, canvas, ctx, {
          x: geo.leftPanelX,
          y: geo.leftTop + geo.leftCardH + 4,
          w: geo.leftPanelW,
          h: geo.leftCardH,
          fixedRank: 2,
        });
        if (b2) candidates.push(b2);
      }

      // Right Panel (3..18+)
      for (const blk of geo.rightBlocks) {
        const parsed = await readRankBlockFromRegion(worker, canvas, ctx, {
          x: geo.rightPanelX,
          y: blk.top,
          w: geo.rightPanelW,
          h: blk.height,
        });
        if (parsed && parsed.rank >= 2 && parsed.rank <= 25) {
          candidates.push(parsed);
        }
      }

      for (const cand of candidates) {
        const prev = blocksByRank.get(cand.rank);
        if (
          !prev ||
          cand.players.length > prev.players.length ||
          (cand.players.length === prev.players.length && cand.totalKills > prev.totalKills)
        ) {
          blocksByRank.set(cand.rank, cand);
        }
      }

      onProgress?.({
        phase: 'result',
        current: fIdx + 1,
        total: fileList.length,
        pct: Math.round(((fIdx + 1) / fileList.length) * 100),
        label: `Result ${fIdx + 1}/${fileList.length} siap (${blocksByRank.size} rank dikesan)`,
      });
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  const sortedBlocks = Array.from(blocksByRank.values()).sort((a, b) => a.rank - b.rank);
  let topMvp = { ign: '', kills: -1, teamName: '', slot: null };

  const matchedResults = sortedBlocks.map((blk) => {
    const match = matchBlockToAttendance(blk.players, attendanceRoster);
    const resolvedPlayers = blk.players.map((bp) => {
      const pair = match.matchedPlayers.find((mp) => mp.rawIgn === bp.ign);
      const displayIgn = pair?.canonicalIgn || bp.ign;
      if (bp.kills > topMvp.kills) {
        topMvp = {
          ign: displayIgn,
          kills: bp.kills,
          teamName: match.teamName || `RANK #${blk.rank}`,
          slot: match.slot,
        };
      }
      return {
        ign: displayIgn,
        rawIgn: bp.ign,
        kills: bp.kills,
      };
    });

    return {
      rank: blk.rank,
      slot: match.slot,
      teamName: match.teamName,
      teamTag: match.teamTag || '',
      logoUrl: match.logoUrl || '',
      confidence: match.confidence,
      totalKills: blk.totalKills,
      players: resolvedPlayers,
    };
  });

  return {
    results: matchedResults,
    mvp: topMvp.kills >= 0 ? topMvp : null,
  };
}

/**
 * Aggregates cumulative kills per player across multiple scanned matches in a Scrim session.
 */
export function computeScrimMvpLeaderboard(scannedMatchesByIdx = {}) {
  const playerMap = new Map();
  for (const [mIdxStr, matchScan] of Object.entries(scannedMatchesByIdx || {})) {
    const matchNo = Number(mIdxStr) + 1;
    for (const row of matchScan?.results || []) {
      for (const p of row.players || []) {
        const ign = String(p?.ign || '').trim();
        const key = normalizeIgnCore(ign);
        if (!ign || !key) continue;
        const prev = playerMap.get(key) || {
          key,
          ign,
          teamName: row.teamName || '',
          totalKills: 0,
          matchesPlayed: 0,
          matchBreakdown: {},
        };
        prev.totalKills += Math.max(0, Number(p.kills) || 0);
        prev.matchesPlayed += 1;
        prev.matchBreakdown[matchNo] = Math.max(0, Number(p.kills) || 0);
        if (row.teamName && !prev.teamName) prev.teamName = row.teamName;
        playerMap.set(key, prev);
      }
    }
  }
  return Array.from(playerMap.values()).sort(
    (a, b) => b.totalKills - a.totalKills || b.matchesPlayed - a.matchesPlayed || a.ign.localeCompare(b.ign)
  );
}
