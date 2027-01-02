/**
 * Phase 1 Auto-Bootstrap Coverage Gate + Sobel 64x16 Edge-Magnitude & 4x4 ZNCC Row Matcher.
 *
 * Ensures PUBG Mobile row re-ordering (when players die inside a 3x3 card) NEVER scrambles
 * canonical IGNs or cached kill signatures.
 */

export const TEMPLATE_W = 64;
export const TEMPLATE_H = 16;
export const TEMPLATE_LEN = TEMPLATE_W * TEMPLATE_H; // 1024 bytes

/**
 * Extracts a 64x16 normalized Sobel edge-magnitude template (Uint8Array length 1024)
 * from a grayscale buffer (width * height).
 */
export function extractSobelTemplateFromGray(gray, srcW, srcH) {
  const out = new Uint8Array(TEMPLATE_LEN);
  if (!gray || srcW < 2 || srcH < 2 || gray.length < srcW * srcH) return out;

  const small = new Float32Array(TEMPLATE_LEN);
  for (let ty = 0; ty < TEMPLATE_H; ty += 1) {
    const sy = (ty + 0.5) * (srcH / TEMPLATE_H) - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = Math.max(0, Math.min(1, sy - y0));
    for (let tx = 0; tx < TEMPLATE_W; tx += 1) {
      const sx = (tx + 0.5) * (srcW / TEMPLATE_W) - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const p00 = gray[y0 * srcW + x0];
      const p10 = gray[y0 * srcW + x1];
      const p01 = gray[y1 * srcW + x0];
      const p11 = gray[y1 * srcW + x1];
      const top = p00 + (p10 - p00) * fx;
      const bot = p01 + (p11 - p01) * fx;
      small[ty * TEMPLATE_W + tx] = top + (bot - top) * fy;
    }
  }

  const mag = new Float32Array(TEMPLATE_LEN);
  let maxMag = 1e-4;
  const at = (x, y) => {
    const cx = Math.max(0, Math.min(TEMPLATE_W - 1, x));
    const cy = Math.max(0, Math.min(TEMPLATE_H - 1, y));
    return small[cy * TEMPLATE_W + cx];
  };
  for (let y = 0; y < TEMPLATE_H; y += 1) {
    for (let x = 0; x < TEMPLATE_W; x += 1) {
      const gx =
        -at(x - 1, y - 1) +
        at(x + 1, y - 1) -
        2 * at(x - 1, y) +
        2 * at(x + 1, y) -
        at(x - 1, y + 1) +
        at(x + 1, y + 1);
      const gy =
        -at(x - 1, y - 1) -
        2 * at(x, y - 1) -
        at(x + 1, y - 1) +
        at(x - 1, y + 1) +
        2 * at(x, y + 1) +
        at(x + 1, y + 1);
      const m = Math.hypot(gx, gy);
      mag[y * TEMPLATE_W + x] = m;
      if (m > maxMag) maxMag = m;
    }
  }

  const scale = 255 / maxMag;
  for (let i = 0; i < TEMPLATE_LEN; i += 1) {
    out[i] = Math.max(0, Math.min(255, Math.round(mag[i] * scale)));
  }
  return out;
}

/**
 * Extracts a 64x16 Sobel edge-magnitude template directly from a canvas RGBA row crop.
 */
export function extractSobelTemplateFromCanvas(ctx, x, y, w, h) {
  const bx = Math.max(0, Math.round(x));
  const by = Math.max(0, Math.round(y));
  const bw = Math.max(2, Math.min(ctx.canvas.width - bx, Math.round(w)));
  const bh = Math.max(2, Math.min(ctx.canvas.height - by, Math.round(h)));
  const imgData = ctx.getImageData(bx, by, bw, bh).data;
  const gray = new Uint8Array(bw * bh);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    gray[i] = Math.round(imgData[p] * 0.299 + imgData[p + 1] * 0.587 + imgData[p + 2] * 0.114);
  }
  return extractSobelTemplateFromGray(gray, bw, bh);
}

/**
 * Zero-Mean Normalized Cross-Correlation (ZNCC) between two equal-length templates.
 * Range: [-1.0, 1.0]. Linear dimming & constant background offsets cancel out mathematically.
 */
export function znccScore(a, b) {
  if (!a || !b || a.length === 0 || a.length !== b.length) return -1;
  const n = a.length;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i += 1) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  if (denom < 1e-6) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

/**
 * Exact optimal 1-to-1 assignment between up to 4 visible row templates and up to 4 stored
 * player visual identities by evaluating all permutations (4! = 24).
 */
export function matchRowsBipartiteZncc(visibleTemplates, storedIdentities) {
  const n = Math.min(4, Array.isArray(visibleTemplates) ? visibleTemplates.length : 0);
  const m = Math.min(4, Array.isArray(storedIdentities) ? storedIdentities.length : 0);
  if (n === 0 || m === 0) return [];

  const matrix = Array.from({ length: n }, (_, r) =>
    Array.from({ length: m }, (__, c) => znccScore(visibleTemplates[r], storedIdentities[c].sobelTemplate))
  );

  const k = Math.min(n, m);
  const used = new Array(m).fill(false);
  const cur = new Array(k).fill(0);
  let bestPerm = null;
  let bestScore = -Infinity;

  const dfs = (row, acc) => {
    if (row === k) {
      if (acc > bestScore) {
        bestScore = acc;
        bestPerm = cur.slice();
      }
      return;
    }
    for (let col = 0; col < m; col += 1) {
      if (used[col]) continue;
      used[col] = true;
      cur[row] = col;
      dfs(row + 1, acc + matrix[row][col]);
      used[col] = false;
    }
  };
  dfs(0, 0);

  return bestPerm.map((idIdx, rowIndex) => ({
    rowIndex,
    identityIndex: idIdx,
    playerUid: storedIdentities[idIdx].playerUid,
    canonicalIgn: storedIdentities[idIdx].canonicalIgn,
    zncc: matrix[rowIndex][idIdx],
  }));
}

/**
 * Creates a Phase 1 Auto-Bootstrap Coverage Gate.
 */
export function createBootstrapGate({
  expectedTeams = 20,
  validSlotMin = 3,
  validSlotMax = 22,
  maxCycles = 2,
  timeoutMs = 25000,
  startedAtMs = Date.now(),
} = {}) {
  const maxSlots = Math.max(1, validSlotMax - validSlotMin + 1);
  return {
    expectedTeams: Math.max(1, Math.min(maxSlots, Math.trunc(Number(expectedTeams) || 20))),
    validSlotMin,
    validSlotMax,
    maxCycles,
    timeoutMs,
    startedAtMs,
    bootstrappedSlots: new Set(),
    seenPhysicalSlots: new Set(),
    dnsReconciled: false,
    bottomWallHit: false,
    sweepCycles: 0,
    phase: 'PHASE_1_BOOTSTRAP',
  };
}

/**
 * Identifies registered Sheets slots that NEVER physically appeared in the game room
 * after a complete TOP -> MID -> BOT sweep (`bottomWallHit === true`).
 * Returns absent rows so Live Ranking marks them dead (`eliminated: true, aliveCount: 0`)
 * without firing fake Squad Wipe notifications.
 */
export function findAbsentDnsSlots(gate, activeRows = [], { extraSeenSlots = [], trackedSlots = {} } = {}) {
  if (!gate || !gate.bottomWallHit || gate.dnsReconciled) return [];
  const seen = new Set([
    ...(gate.seenPhysicalSlots || []),
    ...(gate.bootstrappedSlots || []),
    ...(extraSeenSlots || []),
  ]);
  // Safety floor: only mark absent slots after seeing a real multi-team lobby spanning both top & bottom halves
  if (seen.size < 4) return [];
  const activeSlots = (activeRows || [])
    .filter((r) => r && !r.hidden && !r.locked && String(r.teamName || '').trim())
    .map((r, i) => Number(r.slot) || i + 1)
    .sort((a, b) => a - b);
  if (activeSlots.length >= 12) {
    const sawTopHalf = [...seen].some((s) => s <= activeSlots[2]);
    const sawBottomHalf = [...seen].some((s) => s >= activeSlots[Math.floor(activeSlots.length / 2)]);
    if (!sawTopHalf || !sawBottomHalf) return [];
  }

  const absent = [];
  for (let i = 0; i < (activeRows || []).length; i += 1) {
    const r = activeRows[i];
    if (!r || r.hidden || r.locked || !String(r.teamName || '').trim()) continue;
    const slot = Number(r.slot) || i + 1;
    if (seen.has(slot)) continue;
    const tr = trackedSlots?.[slot];
    if (tr && !tr.absentDns && ((Number(tr.kills) || 0) > 0 || (tr.players || []).length > 0)) continue;
    if ((Number(r.kills) || 0) > 0) continue;
    absent.push({ slot, rowId: r.id, teamName: r.teamName });
  }
  return absent;
}

/**
 * Strict Phase 1 completion rule:
 * Stay in PHASE_1_BOOTSTRAP until (bootstrappedSlots >= expectedTeams && bottomWallHit)
 * OR safety timeout (maxCycles full sweeps OR timeoutMs elapsed).
 */
export function evaluateBootstrapGate(gate, { nowMs = Date.now() } = {}) {
  let validCount = 0;
  for (const s of gate.bootstrappedSlots) {
    if (s >= gate.validSlotMin && s <= gate.validSlotMax) validCount += 1;
  }
  const missingCount = Math.max(0, gate.expectedTeams - validCount);
  if (validCount >= gate.expectedTeams && gate.bottomWallHit) {
    gate.phase = 'PHASE_2_LIVE';
    return { phase: 'PHASE_2_LIVE', complete: true, reason: 'FULL_COVERAGE', validCount, missingCount };
  }
  if (gate.sweepCycles >= gate.maxCycles) {
    gate.phase = 'PHASE_2_LIVE';
    return { phase: 'PHASE_2_LIVE', complete: true, reason: 'MAX_CYCLES_TIMEOUT', validCount, missingCount };
  }
  if (Math.max(0, nowMs - gate.startedAtMs) >= gate.timeoutMs) {
    gate.phase = 'PHASE_2_LIVE';
    return { phase: 'PHASE_2_LIVE', complete: true, reason: 'TIME_SAFETY_TIMEOUT', validCount, missingCount };
  }
  gate.phase = 'PHASE_1_BOOTSTRAP';
  return { phase: 'PHASE_1_BOOTSTRAP', complete: false, reason: 'COLLECTING', validCount, missingCount };
}
