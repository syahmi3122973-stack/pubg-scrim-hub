import {
  ELEMENT_BOXES,
  preloadOverlayImages,
  renderCornerBadgeStandalone,
  renderLogoOnlyStandalone,
  renderPodiumCardStandalone,
  renderSponsorLoops,
  renderStingerFrame,
  renderTickerBarStandalone,
} from './overlayEngine';

const EXPORT_FPS = 60;

export function getSupportedWebmMimeType() {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

export function getExportBox(target) {
  return ELEMENT_BOXES[target] || ELEMENT_BOXES.all;
}

function drawExportFrame(ctx, box, options, elapsedMs, ratio) {
  ctx.clearRect(0, 0, box.width, box.height);
  switch (options.target) {
    case 'stinger':
      renderStingerFrame(ctx, options.config.stinger, ratio);
      break;
    case 'logo-only':
      renderLogoOnlyStandalone(ctx, options.config, elapsedMs);
      break;
    case 'corner':
      renderCornerBadgeStandalone(ctx, options.config, elapsedMs);
      break;
    case 'ticker':
      renderTickerBarStandalone(ctx, options.config, elapsedMs);
      break;
    case 'podium':
      renderPodiumCardStandalone(ctx, options.config, elapsedMs);
      break;
    default:
      renderSponsorLoops(ctx, options.config, elapsedMs);
      break;
  }
}

function waitAbortable(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Export dibatalkan.', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Export dibatalkan.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function readEbmlId(view, pos) {
  const b = view.getUint8(pos);
  let len = 1;
  let mask = 0x80;
  while (mask && !(b & mask)) {
    len++;
    mask >>= 1;
  }
  if (len > 4 || pos + len > view.byteLength) return null;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + view.getUint8(pos + i);
  return { id, len };
}

function readEbmlSize(view, pos) {
  const b = view.getUint8(pos);
  let len = 1;
  let mask = 0x80;
  while (mask && !(b & mask)) {
    len++;
    mask >>= 1;
  }
  if (len > 8 || pos + len > view.byteLength) return null;
  const firstMask = (1 << (8 - len)) - 1;
  let size = b & firstMask;
  let allOnes = size === firstMask;
  for (let i = 1; i < len; i++) {
    const byte = view.getUint8(pos + i);
    if (byte !== 0xff) allOnes = false;
    size = size * 256 + byte;
  }
  return { size: allOnes ? -1 : size, len };
}

function writeUintBE(view, pos, len, val) {
  let v = Math.max(0, Math.round(val));
  for (let i = len - 1; i >= 0; i--) {
    view.setUint8(pos + i, v & 0xff);
    v = Math.floor(v / 256);
  }
}

/**
 * Rescale paced-capture WebM Cluster/Block timestamps back to target 60fps
 * timing in-place so MediaRecorder CPU pressure cannot drop or truncate frames.
 */
export function normalizeWebmTimestamps(arrayBuffer, frameTimesMs, totalDurationMs) {
  const view = new DataView(arrayBuffer);
  const len = view.byteLength;
  let pos = 0;
  let segEnd = len;

  while (pos + 4 < len) {
    const id = readEbmlId(view, pos);
    if (!id) return arrayBuffer;
    const sz = readEbmlSize(view, pos + id.len);
    if (!sz) return arrayBuffer;
    const dataStart = pos + id.len + sz.len;
    if (id.id === 0x18538067) {
      segEnd = sz.size >= 0 ? Math.min(len, dataStart + sz.size) : len;
      pos = dataStart;
      break;
    }
    if (sz.size < 0) return arrayBuffer;
    pos = dataStart + sz.size;
  }

  let timecodeScaleNs = 1_000_000;
  let durationField = null;
  const clusters = [];

  while (pos + 2 < segEnd) {
    const id = readEbmlId(view, pos);
    if (!id) break;
    const sz = readEbmlSize(view, pos + id.len);
    if (!sz) break;
    const dataStart = pos + id.len + sz.len;
    const elemEnd = sz.size >= 0 ? Math.min(segEnd, dataStart + sz.size) : segEnd;

    if (id.id === 0x1549a966) {
      let p = dataStart;
      while (p + 2 < elemEnd) {
        const cid = readEbmlId(view, p);
        if (!cid) break;
        const csz = readEbmlSize(view, p + cid.len);
        if (!csz || csz.size < 0) break;
        const cd = p + cid.len + csz.len;
        if (cid.id === 0x2ad7b1 && csz.size <= 8) {
          let sc = 0;
          for (let i = 0; i < csz.size; i++) sc = sc * 256 + view.getUint8(cd + i);
          if (sc > 0) timecodeScaleNs = sc;
        } else if (cid.id === 0x4489 && (csz.size === 4 || csz.size === 8)) {
          durationField = { pos: cd, size: csz.size };
        }
        p = cd + csz.size;
      }
    } else if (id.id === 0x1f43b675) {
      const cluster = { tcPos: -1, tcLen: 0, origTc: 0, blocks: [] };
      let p = dataStart;
      while (p + 2 < elemEnd) {
        const cid = readEbmlId(view, p);
        if (!cid) break;
        if (sz.size < 0 && (cid.id === 0x1f43b675 || cid.id === 0x1c53bb6b || cid.id === 0x1254c367)) {
          pos = p;
          break;
        }
        const csz = readEbmlSize(view, p + cid.len);
        if (!csz || csz.size < 0) break;
        const cd = p + cid.len + csz.len;
        if (cid.id === 0xe7 && csz.size >= 1 && csz.size <= 8) {
          cluster.tcPos = cd;
          cluster.tcLen = csz.size;
          let tc = 0;
          for (let i = 0; i < csz.size; i++) tc = tc * 256 + view.getUint8(cd + i);
          cluster.origTc = tc;
        } else if (cid.id === 0xa3 && csz.size >= 4) {
          const rel = view.getInt16(cd + 1, false);
          cluster.blocks.push({ relPos: cd + 1, origTime: cluster.origTc + rel });
        } else if (cid.id === 0xa0) {
          let gp = cd;
          const gEnd = Math.min(elemEnd, cd + csz.size);
          while (gp + 2 < gEnd) {
            const gid = readEbmlId(view, gp);
            if (!gid) break;
            const gsz = readEbmlSize(view, gp + gid.len);
            if (!gsz || gsz.size < 0) break;
            const gd = gp + gid.len + gsz.len;
            if (gid.id === 0xa1 && gsz.size >= 4) {
              const rel = view.getInt16(gd + 1, false);
              cluster.blocks.push({ relPos: gd + 1, origTime: cluster.origTc + rel });
            }
            gp = gd + gsz.size;
          }
        }
        p = cd + csz.size;
      }
      clusters.push(cluster);
      if (sz.size < 0 && pos === p) continue;
      if (sz.size < 0) break;
    }

    pos = elemEnd;
  }

  const allBlocks = clusters.flatMap((c) => c.blocks);
  if (!allBlocks.length) return arrayBuffer;

  const ticksPerMs = 1_000_000 / timecodeScaleNs;
  const origStart = allBlocks[0].origTime;
  const origSpan = Math.max(1, allBlocks[allBlocks.length - 1].origTime - origStart);

  for (let i = 0; i < allBlocks.length; i++) {
    const ms =
      allBlocks.length === frameTimesMs.length
        ? frameTimesMs[i]
        : ((allBlocks[i].origTime - origStart) / origSpan) * totalDurationMs;
    allBlocks[i].targetTick = Math.round(ms * ticksPerMs);
  }

  for (const cluster of clusters) {
    if (!cluster.blocks.length || cluster.tcPos < 0) continue;
    const maxTc = Math.pow(256, cluster.tcLen) - 1;
    const newTc = Math.min(maxTc, Math.max(0, cluster.blocks[0].targetTick));
    writeUintBE(view, cluster.tcPos, cluster.tcLen, newTc);
    for (const blk of cluster.blocks) {
      const rel = Math.max(-32768, Math.min(32767, blk.targetTick - newTc));
      view.setInt16(blk.relPos, rel, false);
    }
  }

  if (durationField) {
    const lastMs = frameTimesMs[frameTimesMs.length - 1] ?? totalDurationMs;
    const durTicks = Math.max(totalDurationMs, lastMs) * ticksPerMs;
    if (durationField.size === 4) view.setFloat32(durationField.pos, durTicks, false);
    else view.setFloat64(durationField.pos, durTicks, false);
  }

  return arrayBuffer;
}

export async function exportOverlayWebm(options) {
  const mimeType = getSupportedWebmMimeType();
  if (!mimeType) {
    throw new Error('Browser ini tidak menyokong MediaRecorder WebM export.');
  }

  await preloadOverlayImages([
    options.config?.stinger?.emblemDataUrl,
    ...(options.config?.sponsors || []).map((s) => s?.logoDataUrl),
  ]);
  await document.fonts?.ready?.catch(() => {});
  if (options.signal?.aborted) {
    throw new DOMException('Export dibatalkan.', 'AbortError');
  }

  const box = getExportBox(options.target);
  const canvas = document.createElement('canvas');
  canvas.width = box.width;
  canvas.height = box.height;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    throw new Error('Gagal memulakan Canvas 2D context.');
  }

  // Prefer deterministic frame-stepped captureStream(0) + requestFrame() so VP9 alpha
  // never drops fast stinger frames or stops before the transparent exit frame.
  const dummyProbe = typeof canvas.captureStream === 'function' ? canvas.captureStream(0) : null;
  const probeTrack = dummyProbe?.getVideoTracks?.()[0];
  const canStepFrame = typeof probeTrack?.requestFrame === 'function';
  probeTrack?.stop?.();

  const stream = canvas.captureStream(canStepFrame ? 0 : EXPORT_FPS);
  const track = stream.getVideoTracks()[0];
  const chunks = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond:
      options.target === 'stinger' || options.target === 'loop' ? 28_000_000 : 14_000_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Ralat semasa merakam video WebM.'));
  });

  const totalMs = Math.max(400, options.durationMs);

  try {
    if (canStepFrame) {
      const totalFrames = Math.max(24, Math.round((totalMs / 1000) * EXPORT_FPS));
      const guardFrames = options.target === 'stinger' ? 2 : 1;
      const frameDelayMs = box.width >= 1280 ? 42 : 28;
      const frameTimes = [];

      drawExportFrame(ctx, box, options, 0, 0);
      recorder.start();
      track.requestFrame();
      frameTimes.push(0);
      options.onProgress?.(0);
      await waitAbortable(frameDelayMs, options.signal);

      for (let i = 1; i <= totalFrames + guardFrames; i++) {
        const clampedIndex = Math.min(i, totalFrames);
        const ratio = clampedIndex / totalFrames;
        const elapsedMs = ratio * totalMs;
        drawExportFrame(ctx, box, options, elapsedMs, ratio);
        track.requestFrame();
        frameTimes.push(i <= totalFrames ? Math.round(elapsedMs) : totalMs + (i - totalFrames));
        options.onProgress?.(ratio);
        await waitAbortable(frameDelayMs, options.signal);
      }

      if (recorder.state !== 'inactive') recorder.stop();
      const rawBlob = await stopped;
      const normalized = normalizeWebmTimestamps(
        await rawBlob.arrayBuffer(),
        frameTimes,
        totalMs
      );
      return new Blob([normalized], { type: mimeType });
    }

    recorder.start(100);
    const startWall = performance.now();

    await new Promise((resolve, reject) => {
      let rafId = 0;

      const cleanup = () => {
        cancelAnimationFrame(rafId);
        options.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        cleanup();
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new DOMException('Export dibatalkan.', 'AbortError'));
      };

      if (options.signal) {
        if (options.signal.aborted) {
          onAbort();
          return;
        }
        options.signal.addEventListener('abort', onAbort, { once: true });
      }

      const tick = (now) => {
        const elapsed = now - startWall;
        const ratio = Math.min(1, elapsed / totalMs);
        drawExportFrame(ctx, box, options, elapsed, ratio);
        options.onProgress?.(ratio);

        if (elapsed >= totalMs) {
          cleanup();
          setTimeout(resolve, 90);
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    return await stopped;
  } catch (err) {
    if (recorder.state !== 'inactive') recorder.stop();
    throw err;
  } finally {
    track?.stop?.();
  }
}
