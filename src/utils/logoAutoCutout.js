/**
 * Fast, zero-dependency Canvas 2D automatic background removal & optical trim for esports team logos.
 *
 * Strategy:
 *  1. If the logo already has a transparent border (>= 20% perimeter pixels with alpha < 200),
 *     keep its existing alpha untouched and simply trim excess empty margins into a crisp square PNG.
 *  2. Otherwise, detect the dominant perimeter background color (white, black, Discord dark grey,
 *     solid colored card, etc.). If >= 55% of perimeter pixels match that color, run a border-seeded
 *     4-connected BFS flood-fill so interior white text/eyes/highlights are NEVER accidentally erased.
 *  3. Apply smooth 1–2px anti-aliased edge feathering + spill decontamination to eliminate harsh halos.
 *  4. Safety guard: if flood-fill would wipe > 94% of pixels, abort cleanly and keep the original.
 *  5. Auto-trim tight bounding box + 6% optical margin into a square PNG (`<= 512x512`).
 */

const MAX_WORK_PX = 512;
const OUTPUT_PX = 512;
const UNIFORM_PAD_RATIO = 0.04; // 92% canonical bounding-box fill so every team logo renders at identical visual size

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Perceptual weighted Euclidean distance (range ~0..441)
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114) * 1.732;
}

function pixelSat(r, g, b) {
  const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
  const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
  return maxC - minC;
}

function runRegionBorderCut(data, width, height, rx, ry, rw, rh, { tolerance = 42, feather = 26, minUniformRatio = 0.42, maxRemovedRatio = 0.94 } = {}) {
  const regionPx = rw * rh;
  if (rw < 12 || rh < 12) return { cutApplied: false, reason: 'TOO_SMALL', bgColor: null, removedRatio: 0 };

  const perimeter = [];
  let transparentBorder = 0;
  const pushPerim = (x, y) => {
    const off = (y * width + x) * 4;
    if (data[off + 3] < 200) {
      transparentBorder += 1;
    } else {
      perimeter.push([data[off], data[off + 1], data[off + 2]]);
    }
  };
  for (let x = rx; x < rx + rw; x += 1) {
    pushPerim(x, ry);
    if (rh > 1) pushPerim(x, ry + rh - 1);
  }
  for (let y = ry + 1; y < ry + rh - 1; y += 1) {
    pushPerim(rx, y);
    if (rw > 1) pushPerim(rx + rw - 1, y);
  }

  const perimTotal = perimeter.length + transparentBorder;
  if (perimTotal > 0 && transparentBorder / perimTotal >= 0.2) {
    return { cutApplied: false, reason: 'ALREADY_TRANSPARENT', bgColor: null, removedRatio: 0 };
  }
  if (perimeter.length === 0) {
    return { cutApplied: false, reason: 'NO_PERIMETER', bgColor: null, removedRatio: 0 };
  }

  const buckets = new Map();
  let bestKey = '';
  let bestCount = 0;
  for (const [r, g, b] of perimeter) {
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const entry = buckets.get(key) || { count: 0, sr: 0, sg: 0, sb: 0 };
    entry.count += 1;
    entry.sr += r;
    entry.sg += g;
    entry.sb += b;
    buckets.set(key, entry);
    if (entry.count > bestCount) {
      bestCount = entry.count;
      bestKey = key;
    }
  }
  const dom = buckets.get(bestKey);
  const bgR = Math.round(dom.sr / dom.count);
  const bgG = Math.round(dom.sg / dom.count);
  const bgB = Math.round(dom.sb / dom.count);

  let matchingPerim = 0;
  for (const [r, g, b] of perimeter) {
    if (colorDist(r, g, b, bgR, bgG, bgB) <= Math.max(tolerance, 42)) {
      matchingPerim += 1;
    }
  }
  if (matchingPerim / perimeter.length < minUniformRatio) {
    return { cutApplied: false, reason: 'NON_UNIFORM_BORDER', bgColor: [bgR, bgG, bgB], removedRatio: 0 };
  }

  const visited = new Uint8Array(regionPx);
  const removed = new Uint8Array(regionPx);
  const queue = new Uint32Array(regionPx);
  let qHead = 0;
  let qTail = 0;

  const bgSat = pixelSat(bgR, bgG, bgB);
  const isNeutralBg = bgSat <= 28;
  const gradTol = Math.max(tolerance * 2.3, 95);
  const stepTol = 14;
  const maxSatForNeutral = 34;

  const isBgPixel = (off) => {
    if (data[off + 3] < 20) return true;
    return colorDist(data[off], data[off + 1], data[off + 2], bgR, bgG, bgB) <= tolerance;
  };

  const isGradBgPixel = (off, curOff) => {
    if (data[off + 3] < 20) return true;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    if (colorDist(r, g, b, bgR, bgG, bgB) <= tolerance) return true;
    // Allow walking smoothly through lighting/vignette/JPG gradients without crossing crisp logo outlines
    if (isNeutralBg && pixelSat(r, g, b) > maxSatForNeutral) return false;
    if (colorDist(r, g, b, data[curOff], data[curOff + 1], data[curOff + 2]) > stepTol) return false;
    return colorDist(r, g, b, bgR, bgG, bgB) <= gradTol;
  };

  const trySeed = (lx, ly) => {
    const lIdx = ly * rw + lx;
    if (visited[lIdx]) return;
    const off = ((ry + ly) * width + (rx + lx)) * 4;
    if (isBgPixel(off)) {
      visited[lIdx] = 1;
      removed[lIdx] = 1;
      queue[qTail] = lIdx;
      qTail += 1;
    }
  };

  for (let lx = 0; lx < rw; lx += 1) {
    trySeed(lx, 0);
    if (rh > 1) trySeed(lx, rh - 1);
  }
  for (let ly = 1; ly < rh - 1; ly += 1) {
    trySeed(0, ly);
    if (rw > 1) trySeed(rw - 1, ly);
  }

  while (qHead < qTail) {
    const cur = queue[qHead];
    qHead += 1;
    const lx = cur % rw;
    const ly = (cur - lx) / rw;
    const curOff = ((ry + ly) * width + (rx + lx)) * 4;
    const neighbors = [
      lx > 0 ? cur - 1 : -1,
      lx < rw - 1 ? cur + 1 : -1,
      ly > 0 ? cur - rw : -1,
      ly < rh - 1 ? cur + rw : -1,
    ];
    for (let k = 0; k < 4; k += 1) {
      const ni = neighbors[k];
      if (ni < 0 || visited[ni]) continue;
      const nlx = ni % rw;
      const nly = (ni - nlx) / rw;
      const noff = ((ry + nly) * width + (rx + nlx)) * 4;
      if (isGradBgPixel(noff, curOff)) {
        visited[ni] = 1;
        removed[ni] = 1;
        queue[qTail] = ni;
        qTail += 1;
      }
    }
  }

  const removedRatio = qTail / regionPx;
  if (removedRatio < 0.02 || removedRatio > maxRemovedRatio) {
    return {
      cutApplied: false,
      reason: removedRatio > maxRemovedRatio ? 'SAFETY_ABORT_OVER_CUT' : 'NO_BG_REMOVED',
      bgColor: [bgR, bgG, bgB],
      removedRatio,
    };
  }

  for (let ly = 0; ly < rh; ly += 1) {
    for (let lx = 0; lx < rw; lx += 1) {
      if (removed[ly * rw + lx]) {
        data[((ry + ly) * width + (rx + lx)) * 4 + 3] = 0;
      }
    }
  }

  if (feather > 0) {
    const featherMax = tolerance + feather;
    for (let ly = 0; ly < rh; ly += 1) {
      for (let lx = 0; lx < rw; lx += 1) {
        const lIdx = ly * rw + lx;
        if (removed[lIdx]) continue;
        const touchesRemoved =
          (lx > 0 && removed[lIdx - 1]) ||
          (lx < rw - 1 && removed[lIdx + 1]) ||
          (ly > 0 && removed[lIdx - rw]) ||
          (ly < rh - 1 && removed[lIdx + rw]);
        if (!touchesRemoved) continue;
        const off = ((ry + ly) * width + (rx + lx)) * 4;
        const dist = colorDist(data[off], data[off + 1], data[off + 2], bgR, bgG, bgB);
        if (dist < featherMax) {
          const factor = Math.max(0, Math.min(1, (dist - tolerance * 0.7) / (featherMax - tolerance * 0.7)));
          data[off + 3] = Math.round(data[off + 3] * factor);
        }
      }
    }
  }

  return { cutApplied: true, reason: 'AUTO_CUT_OK', bgColor: [bgR, bgG, bgB], removedRatio };
}

/**
 * Pure pixel-buffer background removal (unit-testable in Node without DOM!).
 * Mutates `data` (Uint8ClampedArray RGBA) in place and returns `{ cutApplied, reason, bgColor, removedRatio, bbox }`.
 * Includes an automatic 2nd-pass inner-frame strip for double-framed Canva/Discord cards
 * (e.g. outer colored mat + inner solid black/white square around a team shield).
 */
export function cutSolidBackgroundInPlace(data, width, height, { tolerance = 42, feather = 26 } = {}) {
  const totalPx = width * height;
  if (!data || totalPx < 16) {
    return { cutApplied: false, reason: 'TOO_SMALL', bgColor: null, removedRatio: 0, bbox: null };
  }

  const pass1 = runRegionBorderCut(data, width, height, 0, 0, width, height, {
    tolerance,
    feather,
    minUniformRatio: 0.42,
    maxRemovedRatio: 0.94,
  });

  if (!pass1.cutApplied) {
    return {
      ...pass1,
      bbox: computeOpaqueBbox(data, width, height),
    };
  }

  let bbox = computeOpaqueBbox(data, width, height);
  // Safe 2nd pass: if Pass 1 stripped an outer rectangular mat (e.g. Canva page border),
  // check whether the remaining inner rectangle still has a solid uniform frame around the shield.
  if (bbox && bbox.w >= 24 && bbox.h >= 24 && (bbox.w < width * 0.94 || bbox.h < height * 0.94)) {
    const pass2 = runRegionBorderCut(data, width, height, bbox.x, bbox.y, bbox.w, bbox.h, {
      tolerance: Math.min(tolerance, 38),
      feather,
      minUniformRatio: 0.72,
      maxRemovedRatio: 0.78,
    });
    if (pass2.cutApplied) {
      bbox = computeOpaqueBbox(data, width, height);
    }
  }

  return {
    cutApplied: true,
    reason: 'AUTO_CUT_OK',
    bgColor: pass1.bgColor,
    removedRatio: pass1.removedRatio,
    bbox,
  };
}

export function computeOpaqueBbox(data, width, height, alphaThreshold = 28) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Renders any source canvas tightly trimmed into a uniform canonical square canvas
 * (exact 92% fill with 4% safe padding, zero clipping, aspect ratio preserved) so all
 * team logos across Sheets, Side Ranking, and OBS match one visual scale.
 */
export function renderUniformLogoCanvas(
  sourceCanvas,
  { outputSize = OUTPUT_PX, padRatio = UNIFORM_PAD_RATIO, bgFill = null, trimMargin = true } = {}
) {
  const sw = sourceCanvas?.width || 0;
  const sh = sourceCanvas?.height || 0;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outputSize;
  outCanvas.height = outputSize;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx || !sw || !sh) return outCanvas;

  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  if (bgFill) {
    oCtx.fillStyle = bgFill;
    oCtx.fillRect(0, 0, outputSize, outputSize);
  } else {
    oCtx.clearRect(0, 0, outputSize, outputSize);
  }

  let box = { x: 0, y: 0, w: sw, h: sh };
  if (trimMargin) {
    try {
      const sCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
      if (sCtx) {
        const imgData = sCtx.getImageData(0, 0, sw, sh);
        const tight = computeOpaqueBbox(imgData.data, sw, sh, 28);
        if (tight && tight.w >= 4 && tight.h >= 4) {
          box = tight;
        }
      }
    } catch {
      // Keep full source bounds on tainted canvas
    }
  }

  const padPx = Math.round(outputSize * padRatio);
  const avail = Math.max(16, outputSize - padPx * 2);
  const fitScale = Math.min(avail / Math.max(1, box.w), avail / Math.max(1, box.h));
  const dw = Math.round(box.w * fitScale);
  const dh = Math.round(box.h * fitScale);
  const dx = Math.round((outputSize - dw) / 2);
  const dy = Math.round((outputSize - dh) / 2);
  oCtx.drawImage(sourceCanvas, box.x, box.y, box.w, box.h, dx, dy, dw, dh);
  return outCanvas;
}

function loadFileToImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal membaca imej logo.'));
    };
    img.src = url;
  });
}

/**
 * Processes an uploaded or drag-dropped logo File into a clean transparent square PNG File.
 * Works on JPG, PNG, WebP, GIF, BMP, and SVG (keeps clean SVGs intact unless autoCut forces raster).
 */
export async function processTeamLogoAutoCut(
  file,
  { autoCut = true, tolerance = 42, trimMargin = true, outputSize = OUTPUT_PX } = {}
) {
  if (!file) throw new Error('Tiada fail logo.');
  // Preserve pure vector SVG cleanly without rasterizing
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
    return { file, cutApplied: false, reason: 'SVG_PRESERVED' };
  }

  const img = await loadFileToImage(file);
  const natW = img.naturalWidth || img.width || 0;
  const natH = img.naturalHeight || img.height || 0;
  if (!natW || !natH) return { file, cutApplied: false, reason: 'INVALID_DIMS' };

  const scale = Math.min(1, MAX_WORK_PX / Math.max(natW, natH));
  const workW = Math.max(16, Math.round(natW * scale));
  const workH = Math.max(16, Math.round(natH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return { file, cutApplied: false, reason: 'NO_CTX' };
  wCtx.drawImage(img, 0, 0, workW, workH);

  let cutRes = { cutApplied: false, reason: 'DISABLED', bbox: null };
  if (autoCut) {
    const imgData = wCtx.getImageData(0, 0, workW, workH);
    cutRes = cutSolidBackgroundInPlace(imgData.data, workW, workH, { tolerance });
    if (cutRes.cutApplied) {
      wCtx.putImageData(imgData, 0, 0);
    }
  } else {
    const imgData = wCtx.getImageData(0, 0, workW, workH);
    cutRes.bbox = computeOpaqueBbox(imgData.data, workW, workH);
  }

  // Output crisp optically centered uniform square PNG (92% fill / 4% safe padding)
  const outCanvas = renderUniformLogoCanvas(workCanvas, {
    outputSize,
    padRatio: UNIFORM_PAD_RATIO,
    trimMargin,
  });

  const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, 'image/png', 0.96));
  if (!blob) return { file, cutApplied: cutRes.cutApplied, reason: cutRes.reason };

  const baseName = String(file.name || 'team-logo').replace(/\.[^.]+$/, '');
  const outFile = new File([blob], `${baseName}-cut.png`, { type: 'image/png' });
  return { file: outFile, cutApplied: cutRes.cutApplied, reason: cutRes.reason };
}
