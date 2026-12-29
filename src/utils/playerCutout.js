/**
 * Player portrait background removal pipeline for Overall Ranking Top 1 Hero Banner.
 * 1. Fast zero-dependency Canvas 2D border-seeded BFS (reuses `logoAutoCutout.js`)
 *    for uniform/studio backgrounds (instant, 0 MB download).
 * 2. Automatic or manual fallback to lazy-loaded `@imgly/background-removal` AI segmentation
 *    for cluttered real-world backgrounds (room, crowd, jerseys, etc.).
 * Preserves natural portrait aspect ratio (up to 640px height) with bottom anchored neatly.
 */

import { computeOpaqueBbox, cutSolidBackgroundInPlace } from './logoAutoCutout';

const MAX_PORTRAIT_H = 640;
const MAX_WORK_SIDE = 960;

function loadImageSource(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let revokeUrl = null;
    img.onload = () => {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      resolve(img);
    };
    img.onerror = () => {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      reject(new Error('Gagal membaca imej player.'));
    };
    if (src instanceof Blob) {
      revokeUrl = URL.createObjectURL(src);
      img.src = revokeUrl;
    } else {
      img.src = String(src || '');
    }
  });
}

export async function trimCanvasToPortraitBlob(canvas, { maxH = MAX_PORTRAIT_H, padPx = 6 } = {}) {
  const sw = canvas.width;
  const sh = canvas.height;
  const sCtx = canvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx || !sw || !sh) return null;

  const imgData = sCtx.getImageData(0, 0, sw, sh);
  const tight = computeOpaqueBbox(imgData.data, sw, sh, 20);
  const box = tight && tight.w >= 8 && tight.h >= 8 ? tight : { x: 0, y: 0, w: sw, h: sh };

  const outScale = Math.min(1, maxH / Math.max(1, box.h));
  const outW = Math.max(24, Math.round(box.w * outScale) + padPx * 2);
  const outH = Math.max(24, Math.round(box.h * outScale) + padPx);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return null;
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  // Bottom-aligned with zero bottom padding so player torsos sit cleanly inside the Top 1 banner
  oCtx.drawImage(
    canvas,
    box.x,
    box.y,
    box.w,
    box.h,
    padPx,
    padPx,
    Math.round(box.w * outScale),
    Math.round(box.h * outScale)
  );
  return new Promise((resolve) => outCanvas.toBlob(resolve, 'image/webp', 0.9));
}

export async function cutPlayerBackgroundFast(
  fileOrBlob,
  { tolerance = 46, feather = 28 } = {}
) {
  const img = await loadImageSource(fileOrBlob);
  const natW = img.naturalWidth || img.width || 0;
  const natH = img.naturalHeight || img.height || 0;
  if (!natW || !natH) {
    return { blob: null, cutApplied: false, reason: 'INVALID_DIMS', canvas: null };
  }
  const scale = Math.min(1, MAX_WORK_SIDE / Math.max(natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { blob: null, cutApplied: false, reason: 'NO_CTX', canvas: null };
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const cutRes = cutSolidBackgroundInPlace(imgData.data, w, h, {
    tolerance,
    feather,
  });

  if (cutRes.cutApplied) {
    ctx.putImageData(imgData, 0, 0);
  }
  const blob = await trimCanvasToPortraitBlob(workCanvas);
  return {
    blob,
    cutApplied: cutRes.cutApplied,
    reason: cutRes.reason,
    removedRatio: cutRes.removedRatio || 0,
    canvas: workCanvas,
  };
}

let aiRemoveBgPromise = null;
async function getAiRemoveBackground() {
  if (!aiRemoveBgPromise) {
    aiRemoveBgPromise = import('@imgly/background-removal').then((mod) => mod.removeBackground || mod.default);
  }
  return aiRemoveBgPromise;
}

export async function cutPlayerBackgroundAI(fileOrBlob, { onProgress = null } = {}) {
  const removeBackground = await getAiRemoveBackground();
  if (typeof removeBackground !== 'function') {
    throw new Error('Modul AI background removal gagal dimuat.');
  }
  const resultBlob = await removeBackground(fileOrBlob, {
    output: { format: 'image/png', quality: 0.92 },
    progress: (key, current, total) => {
      if (typeof onProgress === 'function' && total > 0) {
        onProgress(Math.round((current / total) * 100), key);
      }
    },
  });
  const img = await loadImageSource(resultBlob);
  const w = Math.max(32, Math.min(MAX_WORK_SIDE, img.naturalWidth || 512));
  const h = Math.round(w * ((img.naturalHeight || 512) / Math.max(1, img.naturalWidth || 512)));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) ctx.drawImage(img, 0, 0, w, h);
  const trimmedBlob = (await trimCanvasToPortraitBlob(canvas)) || resultBlob;
  return {
    blob: trimmedBlob,
    cutApplied: true,
    reason: 'AI_CUT_OK',
    canvas,
  };
}

/**
 * Smart pipeline:
 * - If file already looks transparent, preserve existing alpha & trim cleanly.
 * - Otherwise try fast border-BFS (`cutPlayerBackgroundFast`).
 * - If border is non-uniform/cluttered (`NON_UNIFORM_BORDER` or <12% removed), automatically
 *   fall back to AI segmentation (`@imgly/background-removal`) when `allowAiFallback` is true.
 */
export async function processPlayerPortraitSmart(
  fileOrBlob,
  { tolerance = 46, feather = 28, allowAiFallback = true, onStatus = null, onProgress = null } = {}
) {
  onStatus?.('Memotong latar (Mod Pantas)...');
  const fast = await cutPlayerBackgroundFast(fileOrBlob, { tolerance, feather });
  if (fast.reason === 'ALREADY_TRANSPARENT') {
    return { ...fast, engine: 'transparent' };
  }
  if (fast.cutApplied && fast.removedRatio >= 0.12) {
    return { ...fast, engine: 'fast' };
  }
  if (!allowAiFallback) {
    return { ...fast, engine: 'fast' };
  }
  onStatus?.('Latar kompleks dikesan — menjalankan AI Cut (mungkin ambil masa kali pertama)...');
  try {
    const ai = await cutPlayerBackgroundAI(fileOrBlob, { onProgress });
    return { ...ai, engine: 'ai' };
  } catch (err) {
    // Graceful fallback: keep the fast result canvas so user can still use manual Erase/Restore brush
    return {
      ...fast,
      engine: 'fast-fallback',
      aiError: err?.message || 'AI background removal gagal.',
    };
  }
}

export async function fileToWorkingCanvas(fileOrUrl, maxSide = MAX_WORK_SIDE) {
  const img = await loadImageSource(fileOrUrl);
  const natW = img.naturalWidth || img.width || 512;
  const natH = img.naturalHeight || img.height || 512;
  const scale = Math.min(1, maxSide / Math.max(natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx?.drawImage(img, 0, 0, w, h);
  return canvas;
}
