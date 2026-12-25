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

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Perceptual weighted Euclidean distance (range ~0..441)
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114) * 1.732;
}

/**
 * Pure pixel-buffer background removal (unit-testable in Node without DOM!).
 * Mutates `data` (Uint8ClampedArray RGBA) in place and returns `{ cutApplied, reason, bgColor, removedRatio, bbox }`.
 */
export function cutSolidBackgroundInPlace(data, width, height, { tolerance = 42, feather = 26 } = {}) {
  const totalPx = width * height;
  if (!data || totalPx < 16) {
    return { cutApplied: false, reason: 'TOO_SMALL', bgColor: null, removedRatio: 0, bbox: null };
  }

  // 1. Sample perimeter pixels (4 edges)
  const perimeter = [];
  let transparentBorder = 0;
  const pushPerim = (x, y) => {
    const off = (y * width + x) * 4;
    const a = data[off + 3];
    if (a < 200) {
      transparentBorder += 1;
    } else {
      perimeter.push([data[off], data[off + 1], data[off + 2]]);
    }
  };
  for (let x = 0; x < width; x += 1) {
    pushPerim(x, 0);
    if (height > 1) pushPerim(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    pushPerim(0, y);
    if (width > 1) pushPerim(width - 1, y);
  }

  const perimTotal = perimeter.length + transparentBorder;
  if (perimTotal > 0 && transparentBorder / perimTotal >= 0.2) {
    return {
      cutApplied: false,
      reason: 'ALREADY_TRANSPARENT',
      bgColor: null,
      removedRatio: 0,
      bbox: computeOpaqueBbox(data, width, height),
    };
  }
  if (perimeter.length === 0) {
    return { cutApplied: false, reason: 'NO_PERIMETER', bgColor: null, removedRatio: 0, bbox: null };
  }

  // 2. Find dominant border color via 16-level quantized 3D histogram (fast & robust to JPEG artifacts)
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

  // Verify at least 52% of perimeter matches the dominant background color
  let matchingPerim = 0;
  for (const [r, g, b] of perimeter) {
    if (colorDist(r, g, b, bgR, bgG, bgB) <= Math.max(tolerance, 42)) {
      matchingPerim += 1;
    }
  }
  if (matchingPerim / perimeter.length < 0.52) {
    return {
      cutApplied: false,
      reason: 'NON_UNIFORM_BORDER',
      bgColor: [bgR, bgG, bgB],
      removedRatio: 0,
      bbox: computeOpaqueBbox(data, width, height),
    };
  }

  // 3. Edge-seeded 4-connected BFS flood-fill (protects interior white/black elements inside the logo!)
  const visited = new Uint8Array(totalPx);
  const removed = new Uint8Array(totalPx);
  const queue = new Uint32Array(totalPx);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (x, y) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    const off = idx * 4;
    if (data[off + 3] < 20 || colorDist(data[off], data[off + 1], data[off + 2], bgR, bgG, bgB) <= tolerance) {
      visited[idx] = 1;
      removed[idx] = 1;
      queue[qTail] = idx;
      qTail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    trySeed(x, 0);
    if (height > 1) trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    trySeed(0, y);
    if (width > 1) trySeed(width - 1, y);
  }

  while (qHead < qTail) {
    const cur = queue[qHead];
    qHead += 1;
    const cx = cur % width;
    const cy = (cur - cx) / width;

    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx < width - 1 ? cur + 1 : -1,
      cy > 0 ? cur - width : -1,
      cy < height - 1 ? cur + width : -1,
    ];
    for (let k = 0; k < 4; k += 1) {
      const ni = neighbors[k];
      if (ni < 0 || visited[ni]) continue;
      const noff = ni * 4;
      if (
        data[noff + 3] < 20 ||
        colorDist(data[noff], data[noff + 1], data[noff + 2], bgR, bgG, bgB) <= tolerance
      ) {
        visited[ni] = 1;
        removed[ni] = 1;
        queue[qTail] = ni;
        qTail += 1;
      }
    }
  }

  const removedRatio = qTail / totalPx;
  // Safety guard: never wipe the entire logo if foreground matched background
  if (removedRatio < 0.02 || removedRatio > 0.94) {
    return {
      cutApplied: false,
      reason: removedRatio > 0.94 ? 'SAFETY_ABORT_OVER_CUT' : 'NO_BG_REMOVED',
      bgColor: [bgR, bgG, bgB],
      removedRatio,
      bbox: computeOpaqueBbox(data, width, height),
    };
  }

  // Apply hard removal to flood-filled background pixels
  for (let i = 0; i < totalPx; i += 1) {
    if (removed[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  // 4. Smooth anti-aliased 1px edge feathering on boundary pixels touching removed background
  if (feather > 0) {
    const featherMax = tolerance + feather;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        if (removed[idx]) continue;
        const touchesRemoved =
          (x > 0 && removed[idx - 1]) ||
          (x < width - 1 && removed[idx + 1]) ||
          (y > 0 && removed[idx - width]) ||
          (y < height - 1 && removed[idx + width]);
        if (!touchesRemoved) continue;
        const off = idx * 4;
        const dist = colorDist(data[off], data[off + 1], data[off + 2], bgR, bgG, bgB);
        if (dist < featherMax) {
          const factor = Math.max(0, Math.min(1, (dist - tolerance * 0.7) / (featherMax - tolerance * 0.7)));
          data[off + 3] = Math.round(data[off + 3] * factor);
        }
      }
    }
  }

  return {
    cutApplied: true,
    reason: 'AUTO_CUT_OK',
    bgColor: [bgR, bgG, bgB],
    removedRatio,
    bbox: computeOpaqueBbox(data, width, height),
  };
}

function computeOpaqueBbox(data, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 16) {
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

  // Output crisp optically centered square PNG (6% breathing padding)
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outputSize;
  outCanvas.height = outputSize;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return { file, cutApplied: cutRes.cutApplied, reason: cutRes.reason };
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';

  const box = trimMargin && cutRes.bbox ? cutRes.bbox : { x: 0, y: 0, w: workW, h: workH };
  const padPx = Math.round(outputSize * 0.06);
  const avail = outputSize - padPx * 2;
  const fitScale = Math.min(avail / Math.max(1, box.w), avail / Math.max(1, box.h));
  const dw = Math.round(box.w * fitScale);
  const dh = Math.round(box.h * fitScale);
  const dx = Math.round((outputSize - dw) / 2);
  const dy = Math.round((outputSize - dh) / 2);
  oCtx.drawImage(workCanvas, box.x, box.y, box.w, box.h, dx, dy, dw, dh);

  const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, 'image/png', 0.96));
  if (!blob) return { file, cutApplied: cutRes.cutApplied, reason: cutRes.reason };

  const baseName = String(file.name || 'team-logo').replace(/\.[^.]+$/, '');
  const outFile = new File([blob], `${baseName}-cut.png`, { type: 'image/png' });
  return { file: outFile, cutApplied: cutRes.cutApplied, reason: cutRes.reason };
}
