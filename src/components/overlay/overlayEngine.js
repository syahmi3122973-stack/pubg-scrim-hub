import { diyEliminatedBanner, diyIngameStandingsFrame, getPlacementPoints } from './presets';
import { getCountryFlagDataUrl } from './countryFlags';

/**
 * Returns true if a Sheets row holds a customized team (not an empty placeholder like "TEAM 1" / "SQUAD 22").
 */
export function isSheetRowActiveTeam(row) {
  if (!row || row.hidden || row.disqualified) return false;
  const name = String(row.teamName || '').trim();
  const tag = String(row.teamTag || '').trim();
  const players = String(row.players || '').trim();
  const logo = String(row.logoUrl || '').trim();
  const genericName = /^(TEAM|SQUAD|SLOT)\s*\d*$/i.test(name);
  return Boolean((name && !genericName) || tag || players || logo);
}

/**
 * Resolves active participating rows in Sheets, ignoring empty placeholder slots when at least 2 real teams are configured.
 */
export function getActiveSheetRows(rows = []) {
  const visible = (Array.isArray(rows) ? rows : []).filter((r) => r && !r.hidden);
  const configured = visible.filter(isSheetRowActiveTeam);
  return {
    rows: configured.length >= 2 ? configured : visible,
    hasConfiguredRoster: configured.length >= 2,
    visible,
  };
}

/**
 * Aggregates individual player kills across all matches (M1..M6) from saved match playerStats.
 */
export function computeOverallPlayerMvpList(matches = [], rows = []) {
  const rowById = new Map((Array.isArray(rows) ? rows : []).map((r) => [r?.id, r]));
  const playersMap = new Map();
  for (let mIdx = 0; mIdx < (Array.isArray(matches) ? matches.length : 0); mIdx += 1) {
    const scores = matches[mIdx]?.scores;
    if (!scores || typeof scores !== 'object') continue;
    for (const [rowId, sc] of Object.entries(scores)) {
      const pStats = Array.isArray(sc?.playerStats) ? sc.playerStats : [];
      if (pStats.length === 0) continue;
      const row = rowById.get(rowId);
      const teamLabel = String(row?.teamName || row?.teamTag || '').trim();
      for (const p of pStats) {
        const ign = String(p?.ign || '').trim();
        const key = ign.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!ign || !key) continue;
        const k = Math.max(0, Math.floor(Number(p?.kills) || 0));
        const cur = playersMap.get(key) || {
          key,
          ign,
          teamName: teamLabel,
          slot: Number(row?.slot) || 0,
          totalKills: 0,
          matchesPlayed: 0,
        };
        cur.totalKills += k;
        cur.matchesPlayed += 1;
        if (ign.length > cur.ign.length) cur.ign = ign;
        if (teamLabel && !cur.teamName) cur.teamName = teamLabel;
        playersMap.set(key, cur);
      }
    }
  }
  return Array.from(playersMap.values()).sort(
    (a, b) => b.totalKills - a.totalKills || b.matchesPlayed - a.matchesPlayed || a.ign.localeCompare(b.ign)
  );
}

export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

export const ELEMENT_BOXES = {
  'logo-only': { width: 360, height: 180 },
  corner: { width: 472, height: 148 },
  ticker: { width: 1832, height: 84 },
  podium: { width: 736, height: 304 },
  stinger: { width: STAGE_WIDTH, height: STAGE_HEIGHT },
  scene: { width: STAGE_WIDTH, height: STAGE_HEIGHT },
  all: { width: STAGE_WIDTH, height: STAGE_HEIGHT },
};

export function getLogoTransformBox(config) {
  const scale = clamp(config?.loop?.logoStageScale ?? 0.9, 0.25, 2.5);
  const cx = STAGE_WIDTH * (clamp(config?.loop?.logoStageX ?? 16, 4, 96) / 100);
  const cy = STAGE_HEIGHT * (clamp(config?.loop?.logoStageY ?? 14, 4, 96) / 100);
  const halfW = (320 * scale) / 2;
  const halfH = (144 * scale) / 2;
  return { cx, cy, halfW, halfH, scale };
}

export function getSponsorImageTransformBox(config, sponsor) {
  const logoBox = getLogoTransformBox(config);
  const showBox = config?.loop?.logoBoxEnabled !== false;
  const baseW = showBox ? 250 : 320;
  const baseH = showBox ? 96 : 144;
  const imgScale = clamp(sponsor?.imgScale ?? 1, 0.25, 3.0);
  const imgOffsetX = Number.isFinite(Number(sponsor?.imgOffsetX)) ? Number(sponsor.imgOffsetX) : 0;
  const imgOffsetY = Number.isFinite(Number(sponsor?.imgOffsetY)) ? Number(sponsor.imgOffsetY) : 0;
  const cx = logoBox.cx + imgOffsetX * logoBox.scale;
  const cy = logoBox.cy + imgOffsetY * logoBox.scale;
  const scale = logoBox.scale * imgScale;
  return {
    cx,
    cy,
    halfW: (baseW * scale) / 2,
    halfH: (baseH * scale) / 2,
    scale,
    imgScale,
    imgOffsetX,
    imgOffsetY,
    boxScale: logoBox.scale,
  };
}

export function getCornerStageRect(config) {
  const baseW = 436;
  const baseH = 114;
  const scale = clamp(config?.loop?.cornerScale ?? 1, 0.35, 2.2);
  const w = baseW * scale;
  const h = baseH * scale;
  if (
    Number.isFinite(Number(config?.loop?.cornerStageX)) &&
    config?.loop?.cornerStageX !== null &&
    Number.isFinite(Number(config?.loop?.cornerStageY)) &&
    config?.loop?.cornerStageY !== null
  ) {
    const cx = STAGE_WIDTH * (clamp(Number(config.loop.cornerStageX), 4, 96) / 100);
    const cy = STAGE_HEIGHT * (clamp(Number(config.loop.cornerStageY), 4, 96) / 100);
    return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, scale };
  }
  const pos = config?.loop?.cornerPosition || 'top-right';
  const isRight = pos === 'top-right' || pos === 'bottom-right';
  const isBottom = pos === 'bottom-left' || pos === 'bottom-right';
  const marginX = 56;
  const marginY = config?.loop?.tickerEnabled ? 116 : 52;
  const x = isRight ? STAGE_WIDTH - marginX - w : marginX;
  const y = isBottom ? STAGE_HEIGHT - marginY - h : 52;
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, scale };
}

export function getTickerStageRect(config) {
  const baseW = 1808;
  const baseH = 56;
  const scale = clamp(config?.loop?.tickerScale ?? 1, 0.35, 1.5);
  const w = baseW * scale;
  const h = baseH * scale;
  const hasCustom =
    Number.isFinite(Number(config?.loop?.tickerStageX)) &&
    config?.loop?.tickerStageX !== null &&
    Number.isFinite(Number(config?.loop?.tickerStageY)) &&
    config?.loop?.tickerStageY !== null;
  const cx = hasCustom
    ? STAGE_WIDTH * (clamp(Number(config.loop.tickerStageX), 4, 96) / 100)
    : 56 + baseW / 2;
  const cy = hasCustom
    ? STAGE_HEIGHT * (clamp(Number(config.loop.tickerStageY), 4, 96) / 100)
    : STAGE_HEIGHT - baseH - 28 + baseH / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, scale };
}

export function getPodiumStageRect(config) {
  const baseW = 688;
  const baseH = 252;
  const scale = clamp(config?.loop?.podiumScale ?? 1, 0.35, 2.2);
  const w = baseW * scale;
  const h = baseH * scale;
  const hasCustom =
    Number.isFinite(Number(config?.loop?.podiumStageX)) &&
    config?.loop?.podiumStageX !== null &&
    Number.isFinite(Number(config?.loop?.podiumStageY)) &&
    config?.loop?.podiumStageY !== null;
  const cx = hasCustom
    ? STAGE_WIDTH * (clamp(Number(config.loop.podiumStageX), 4, 96) / 100)
    : STAGE_WIDTH / 2;
  const cy = hasCustom
    ? STAGE_HEIGHT * (clamp(Number(config.loop.podiumStageY), 4, 96) / 100)
    : STAGE_HEIGHT * 0.56;
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, scale };
}

export function getImageSourceRect(src) {
  const scale = clamp(src?.scale ?? 1, 0.05, 5);
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, -50, 150) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 50, -50, 150) / 100);
  const baseW = Number(src?.baseW) || (src?.isFrame ? STAGE_WIDTH : 380);
  const baseH = Number(src?.baseH) || (src?.isFrame ? STAGE_HEIGHT : 380);
  const w = baseW * scale;
  const h = baseH * scale;
  return { cx, cy, w, h, halfW: w / 2, halfH: h / 2, scale, opacity: clamp(src?.opacity ?? 1, 0.05, 1) };
}

export function getTextSourceRect(src, fallbackText = 'TEKS SIARAN') {
  const scale = clamp(src?.scale ?? 1, 0.25, 4);
  const fontSize = clamp(src?.fontSize ?? 52, 14, 180);
  const text = String(src?.text || fallbackText);
  const fontPx = fontSize * scale;
  const padX = src?.bgEnabled !== false ? 36 * scale : 16 * scale;
  const padY = src?.bgEnabled !== false ? 18 * scale : 10 * scale;
  const estCharW = fontPx * 0.62;
  const w = Math.max(160 * scale, text.length * estCharW + padX * 2);
  const h = Math.max(48 * scale, fontPx * 1.25 + padY * 2);
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, 2, 98) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 16, 2, 98) / 100);
  return { cx, cy, w, h, halfW: w / 2, halfH: h / 2, scale, fontPx, opacity: clamp(src?.opacity ?? 1, 0.05, 1) };
}

export function getInGameStandingsRect(config, src = {}) {
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, -60, 160) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 50, -60, 160) / 100);
  const scale = clamp(src?.scale ?? 1, 0.25, 2.5);
  const opacity = clamp(src?.opacity ?? 1, 0.05, 1);
  if (config?.standings?.ingameHudVariant === 'master1') {
    const st = config?.standings || {};
    const count = Math.min(22, Math.max(1, computeStandingsSorted(st).length || 1));
    const layout = getMaster1HudLayout(st, count);
    const boxCx = cx + (layout.tblLeft + layout.tblW / 2 - STAGE_WIDTH / 2) * scale;
    const boxCy = cy + (layout.hdrTop + layout.totalH / 2 - STAGE_HEIGHT / 2) * scale;
    const w = layout.tblW * scale;
    const h = layout.totalH * scale;
    return { cx: boxCx, cy: boxCy, w, h, halfW: w / 2, halfH: h / 2, scale, opacity };
  }
  const w = 268 * scale;
  const h = 714 * scale;
  const boxCx = cx + (1786 - STAGE_WIDTH / 2) * scale;
  const boxCy = cy + (713 - STAGE_HEIGHT / 2) * scale;
  return { cx: boxCx, cy: boxCy, w, h, halfW: w / 2, halfH: h / 2, scale, opacity };
}

export function getStandingsSourceRect(src) {
  const scale = clamp(src?.scale ?? 0.85, 0.2, 2);
  const w = 1540 * scale;
  const h = 740 * scale;
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, 4, 96) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 52, 4, 96) / 100);
  return { cx, cy, w, h, halfW: w / 2, halfH: h / 2, scale, opacity: clamp(src?.opacity ?? 1, 0.1, 1) };
}

const imageCache = new Map();
const failedImages = new Set();

export function getCachedImage(dataUrl) {
  if (!dataUrl || failedImages.has(dataUrl)) return null;
  const existing = imageCache.get(dataUrl);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }
  const img = new Image();
  if (!/^data:|^blob:/i.test(dataUrl)) {
    img.crossOrigin = 'anonymous';
  }
  img.onerror = () => {
    failedImages.add(dataUrl);
    imageCache.delete(dataUrl);
  };
  img.src = dataUrl;
  imageCache.set(dataUrl, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Preload and decode image assets into cache before headless/offscreen export. */
export async function preloadOverlayImages(urls) {
  const unique = [...new Set((urls || []).filter(Boolean))];
  await Promise.all(
    unique.map(async (url) => {
      getCachedImage(url);
      const img = imageCache.get(url);
      if (!img) return;
      if (img.complete && img.naturalWidth > 0) return;
      await new Promise((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
      if (typeof img.decode === 'function' && img.naturalWidth > 0) {
        await img.decode().catch(() => {});
      }
    })
  );
}

const videoCache = new Map();
const videoPairCache = new Map();
const videoLastFrameCache = new Map();
const failedVideos = new Set();

function createVideoElement(videoUrl, muted, onFatal) {
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.loop = false; // Handled manually via seamless dual-buffer crossfade when looping
  video.muted = muted;
  if (!/^data:|^blob:/i.test(videoUrl)) {
    video.crossOrigin = 'anonymous';
  }
  video.onerror = () => {
    if (video.crossOrigin) {
      video.removeAttribute('crossorigin');
      video.crossOrigin = null;
      video.src = videoUrl;
      video.load();
      return;
    }
    onFatal?.();
  };
  video.src = videoUrl;
  return video;
}

const LOOP_CROSSFADE_SEC = 0.42;

function getVideoLoopState(videoUrl, opts = {}) {
  if (!videoUrl || failedVideos.has(videoUrl)) return null;
  const muted = opts.muted !== false;
  const wantLoop = opts.loop !== false;
  const paused = Boolean(opts.paused);

  let entry = videoPairCache.get(videoUrl);
  if (!entry) {
    const onFatal = () => {
      failedVideos.add(videoUrl);
      videoPairCache.delete(videoUrl);
      videoCache.delete(videoUrl);
      videoLastFrameCache.delete(videoUrl);
    };
    const primary = createVideoElement(videoUrl, muted, onFatal);
    const standby = createVideoElement(videoUrl, muted, () => {});
    primary.addEventListener('canplay', () => {
      if (!paused && entry?.active === 0) primary.play().catch(() => {});
    });
    entry = {
      videos: [primary, standby],
      active: 0,
      standbyArmed: false,
      fading: false,
      fadeAlpha: 0,
      paused,
    };
    videoPairCache.set(videoUrl, entry);
    videoCache.set(videoUrl, primary);
  }

  entry.paused = paused;
  const [a, b] = entry.videos;
  const activeV = entry.videos[entry.active];
  const standbyV = entry.videos[1 - entry.active];
  a.muted = muted;
  b.muted = muted;
  a.loop = !wantLoop;
  b.loop = false;

  if (paused) {
    if (!a.paused) a.pause();
    if (!b.paused) b.pause();
    return { primary: activeV, standby: null, fadeAlpha: 0, entry };
  }

  if (activeV.readyState >= 2 && activeV.paused && !activeV.ended) {
    activeV.play().catch(() => {});
  }

  if (wantLoop) {
    const dur = Number(activeV.duration);
    if (Number.isFinite(dur) && dur > LOOP_CROSSFADE_SEC * 2.2) {
      const rem = dur - activeV.currentTime;
      const fadeDur = Math.min(LOOP_CROSSFADE_SEC, dur * 0.12);
      // Pre-warm standby right before the loop tail so frame 0 is already decoded & rolling
      if (!entry.standbyArmed && rem <= fadeDur + 0.18 && standbyV.readyState >= 2) {
        entry.standbyArmed = true;
        standbyV.currentTime = 0;
        standbyV.play().catch(() => {});
      }
      if (entry.standbyArmed && rem <= fadeDur && standbyV.readyState >= 2 && !standbyV.seeking) {
        entry.fading = true;
        const progress = Math.max(0, Math.min(1, 1 - rem / Math.max(0.05, fadeDur)));
        // Swap seamlessly once crossfade completes or active video hits end
        if (progress >= 0.985 || activeV.ended) {
          activeV.pause();
          activeV.currentTime = 0;
          entry.active = 1 - entry.active;
          entry.standbyArmed = false;
          entry.fading = false;
          entry.fadeAlpha = 0;
          videoCache.set(videoUrl, standbyV);
          return { primary: standbyV, standby: null, fadeAlpha: 0, entry };
        }
        entry.fadeAlpha = progress;
        return { primary: activeV, standby: standbyV, fadeAlpha: progress, entry };
      }
      // Fallback: if browser hit ended before standby finished priming, swap safely without blank gap
      if (activeV.ended && standbyV.readyState >= 2) {
        activeV.currentTime = 0;
        standbyV.currentTime = 0;
        standbyV.play().catch(() => {});
        entry.active = 1 - entry.active;
        entry.standbyArmed = false;
        entry.fading = false;
        entry.fadeAlpha = 0;
        videoCache.set(videoUrl, standbyV);
        return { primary: standbyV, standby: null, fadeAlpha: 0, entry };
      }
    } else if (activeV.ended) {
      // Very short clips: native loop fallback
      activeV.currentTime = 0;
      activeV.play().catch(() => {});
    }
  } else {
    activeV.loop = false;
  }

  return { primary: activeV, standby: null, fadeAlpha: 0, entry };
}

export function getCachedVideo(videoUrl, opts = {}) {
  const st = getVideoLoopState(videoUrl, opts);
  const v = st?.primary;
  return v && v.readyState >= 2 && v.videoWidth > 0 ? v : null;
}

export function syncVideoPlayback(sources = [], loopPaused = false) {
  const activeUrls = new Set();
  for (const src of sources) {
    if (src?.type !== 'video' || !src.videoUrl || src.visible === false) continue;
    activeUrls.add(src.videoUrl);
    getVideoLoopState(src.videoUrl, {
      loop: src.loop !== false,
      muted: src.muted !== false,
      paused: loopPaused,
    });
  }
  for (const [url, entry] of videoPairCache.entries()) {
    if (!activeUrls.has(url)) {
      entry.videos.forEach((v) => {
        if (!v.paused) v.pause();
      });
    }
  }
}

export async function fileToOptimizedDataUrl(file, maxDim = 512) {
  if (file.type === 'image/svg+xml') {
    const text = await file.text();
    const blob = new Blob([text], { type: 'image/svg+xml' });
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca fail gambar.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context tidak tersedia.');
    ctx.drawImage(img, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp') && webp.length < 220000) {
      return webp;
    }
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

export function easeOutExpo(t) {
  const x = clamp(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeInExpo(t) {
  const x = clamp(t);
  return x === 0 ? 0 : Math.pow(2, 10 * x - 10);
}

export function easeInOutQuart(t) {
  const x = clamp(t);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

export function easeOutCubic(t) {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

export function drawRoundedRect(ctx, x, y, w, h, r = 12) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawSponsorMark(ctx, sponsor, cx, cy, size) {
  const img = getCachedImage(sponsor.logoDataUrl);
  const half = size / 2;

  ctx.save();
  drawRoundedRect(ctx, cx - half, cy - half, size, size, Math.max(6, size * 0.16));
  ctx.fillStyle = '#070709';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, size * 0.025);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  if (img) {
    const pad = size * 0.14;
    const maxW = size - pad * 2;
    const maxH = size - pad * 2;
    const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const drawW = img.naturalWidth * ratio;
    const drawH = img.naturalHeight * ratio;
    ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();
    return;
  }

  // ScrimHub-style crisp team/sponsor monogram tile
  ctx.fillStyle = sponsor.accentColor;
  ctx.fillRect(cx - half + size * 0.14, cy - half + size * 0.14, size * 0.24, Math.max(3, size * 0.06));

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(size * 0.36)}px "Geist", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((sponsor.monogram || 'SH').slice(0, 3).toUpperCase(), cx, cy + size * 0.04);
  ctx.restore();
}

export function getActiveSponsors(config) {
  const active = (config.sponsors || []).filter((s) => s.active);
  return active.length > 0 ? active : (config.sponsors || []).slice(0, 1);
}

export function drawErangelSimulation(ctx, w, h, timeMs) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#131a20');
  skyGrad.addColorStop(0.42, '#1d2724');
  skyGrad.addColorStop(0.46, '#141916');
  skyGrad.addColorStop(1, '#090b0a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0e1310';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.48);
  ctx.lineTo(w * 0.18, h * 0.39);
  ctx.lineTo(w * 0.34, h * 0.44);
  ctx.lineTo(w * 0.56, h * 0.36);
  ctx.lineTo(w * 0.77, h * 0.43);
  ctx.lineTo(w, h * 0.38);
  ctx.lineTo(w, h * 0.55);
  ctx.lineTo(0, h * 0.55);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  // Simulated PUBG HUD elements
  ctx.fillStyle = 'rgba(10, 10, 12, 0.55)';
  drawRoundedRect(ctx, w * 0.32, 22, w * 0.36, 30, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(244, 244, 245, 0.7)';
  ctx.font = '600 15px "Geist Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NW   315   N   15   NE   60   E', w * 0.5, 37);

  ctx.fillStyle = 'rgba(10, 10, 12, 0.72)';
  drawRoundedRect(ctx, 36, 36, 232, 42, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#D7FF00';
  ctx.font = '700 18px "Geist Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ALIVE 42 • PHASE 3', 52, 57);

  const mapSize = 230;
  const mx = w - mapSize - 36;
  const my = h - mapSize - 36;
  ctx.fillStyle = 'rgba(10, 14, 12, 0.8)';
  drawRoundedRect(ctx, mx, my, mapSize, mapSize, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const pulse = 0.5 + 0.5 * Math.sin(timeMs / 900);
  ctx.strokeStyle = `rgba(140, 196, 255, ${0.45 + pulse * 0.35})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mx + mapSize * 0.52, my + mapSize * 0.48, mapSize * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(215, 255, 0, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mx + mapSize * 0.48, my + mapSize * 0.5, mapSize * 0.21, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(161, 161, 170, 0.5)';
  ctx.font = '500 12px "Geist Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('SIMULATED PUBG GAMEPLAY (TIDAK DIEKSPORT)', w - 36, 26);
  ctx.restore();
}

export function drawSafeZones(ctx, w, h) {
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 1.5;

  const ax = w * 0.035;
  const ay = h * 0.035;
  ctx.strokeStyle = 'rgba(140, 196, 255, 0.42)';
  ctx.strokeRect(ax, ay, w - ax * 2, h - ay * 2);

  const tx = w * 0.05;
  const ty = h * 0.05;
  ctx.strokeStyle = 'rgba(215, 255, 0, 0.45)';
  ctx.strokeRect(tx, ty, w - tx * 2, h - ty * 2);

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(215, 255, 0, 0.8)';
  ctx.font = '600 12px "Geist Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TITLE SAFE 90%', tx + 8, ty + 18);
  ctx.fillStyle = 'rgba(140, 196, 255, 0.8)';
  ctx.fillText('ACTION SAFE 93%', ax + 8, ay - 6);
  ctx.restore();
}

// ============================================================================
// SPONSOR LOOP RENDERERS (ScrimHub Design Language)
// ============================================================================

export function renderSponsorLoops(ctx, config, timeMs, previewSponsorId = null) {
  const sponsors = getActiveSponsors(config);
  if (sponsors.length === 0) return;

  if (config.loop.logoOnlyEnabled) {
    renderLogoOnly(ctx, config, sponsors, timeMs, false, previewSponsorId);
  }
  if (config.loop.cornerEnabled) {
    renderCornerBadge(ctx, config, sponsors, timeMs, false);
  }
  if (config.loop.tickerEnabled) {
    renderTickerBar(ctx, config, sponsors, timeMs, false);
  }
  if (config.loop.podiumEnabled) {
    renderPodiumCard(ctx, config, sponsors, timeMs, false);
  }
}

export function renderSourceLayer(ctx, config, src, timeMs, previewSponsorId = null) {
  if (!src || src.visible === false) return;
  const sponsors = getActiveSponsors(config);

  switch (src.type) {
    case 'image': {
      const img = getCachedImage(src.dataUrl);
      if (!img) return;
      const rect = getImageSourceRect(src);
      ctx.save();
      ctx.globalAlpha = rect.opacity;
      if (src.isFrame) {
        ctx.drawImage(img, rect.cx - rect.halfW, rect.cy - rect.halfH, rect.w, rect.h);
      } else {
        const ratio = Math.min(rect.w / (img.naturalWidth || 1), rect.h / (img.naturalHeight || 1));
        const dw = img.naturalWidth * ratio;
        const dh = img.naturalHeight * ratio;
        ctx.drawImage(img, rect.cx - dw / 2, rect.cy - dh / 2, dw, dh);
      }
      ctx.restore();
      return;
    }

    case 'video': {
      const videoUrl = src.videoUrl || src.dataUrl;
      const st = getVideoLoopState(videoUrl, {
        loop: src.loop !== false,
        muted: src.muted !== false,
      });
      const primary = st?.primary;
      const primaryReady = Boolean(primary && primary.readyState >= 2 && primary.videoWidth > 0 && !primary.seeking);
      const lastFrame = videoLastFrameCache.get(videoUrl) || null;
      const drawTarget = primaryReady ? primary : lastFrame;
      if (!drawTarget) return;

      const rect = getImageSourceRect(src);
      const drawMedia = (media, alpha) => {
        const mw = media.videoWidth || media.width || 1;
        const mh = media.videoHeight || media.height || 1;
        ctx.globalAlpha = rect.opacity * alpha;
        if (src.isFrame !== false) {
          ctx.drawImage(media, rect.cx - rect.halfW, rect.cy - rect.halfH, rect.w, rect.h);
        } else {
          const ratio = Math.min(rect.w / mw, rect.h / mh);
          const dw = mw * ratio;
          const dh = mh * ratio;
          ctx.drawImage(media, rect.cx - dw / 2, rect.cy - dh / 2, dw, dh);
        }
      };

      ctx.save();
      drawMedia(drawTarget, 1);
      // Seamless dual-buffer crossfade into pre-warmed frame 0 (eliminates seek flicker)
      if (st?.standby && st.fadeAlpha > 0 && st.standby.readyState >= 2 && st.standby.videoWidth > 0) {
        drawMedia(st.standby, st.fadeAlpha);
      }
      ctx.restore();

      // Keep a tiny last-good decoded snapshot so even a mid-seek stall never flashes black
      if (primaryReady && typeof document !== 'undefined') {
        let snap = lastFrame;
        const maxSnapW = Math.min(primary.videoWidth, 1280);
        const maxSnapH = Math.round(maxSnapW * (primary.videoHeight / primary.videoWidth));
        if (!snap) {
          snap = document.createElement('canvas');
          snap.width = maxSnapW;
          snap.height = maxSnapH;
          videoLastFrameCache.set(videoUrl, snap);
        } else if (snap.width !== maxSnapW || snap.height !== maxSnapH) {
          snap.width = maxSnapW;
          snap.height = maxSnapH;
        }
        try {
          snap.getContext('2d')?.drawImage(primary, 0, 0, maxSnapW, maxSnapH);
        } catch {
          // Cross-origin tainted video without CORS headers — skip snapshot
        }
      }
      return;
    }

    case 'text':
    case 'match-label': {
      const text =
        src.type === 'match-label'
          ? String(config?.standings?.matchLabel || '').trim()
          : String(src.text || 'TEKS SIARAN');
      if (!text) return;
      const rect = getTextSourceRect(src, text);
      ctx.save();
      ctx.globalAlpha = rect.opacity;
      ctx.font = `900 ${Math.round(rect.fontPx)}px "Geist", system-ui, sans-serif`;
      const measuredW = ctx.measureText(text).width;
      const padX = (src.bgEnabled !== false ? 36 : 16) * rect.scale;
      const boxW = Math.max(120 * rect.scale, measuredW + padX * 2);
      const x = rect.cx - boxW / 2;
      const y = rect.cy - rect.halfH;

      if (src.bgEnabled !== false) {
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 24 * rect.scale;
        drawRoundedRect(ctx, x, y, boxW, rect.h, 14 * rect.scale);
        ctx.fillStyle = src.bgColor || 'rgba(10, 10, 14, 0.9)';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = Math.max(1.2, 1.5 * rect.scale);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.stroke();
      }

      ctx.fillStyle = src.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, rect.cx, rect.cy);
      ctx.restore();
      return;
    }

    case 'logo-loop': {
      if (sponsors.length > 0) {
        renderLogoOnly(ctx, config, sponsors, timeMs, false, previewSponsorId);
      }
      return;
    }

    case 'corner': {
      if (sponsors.length > 0) {
        renderCornerBadge(ctx, config, sponsors, timeMs, false);
      }
      return;
    }

    case 'ticker': {
      if (sponsors.length > 0) {
        renderTickerBar(ctx, config, sponsors, timeMs, false);
      }
      return;
    }

    case 'podium': {
      if (sponsors.length > 0) {
        renderPodiumCard(ctx, config, sponsors, timeMs, false);
      }
      return;
    }

    case 'standings': {
      const rect = getStandingsSourceRect(src);
      ctx.save();
      ctx.globalAlpha = rect.opacity;
      ctx.translate(rect.cx, rect.cy);
      ctx.scale(rect.scale, rect.scale);
      ctx.translate(-STAGE_WIDTH / 2, -160 - 370);
      renderActiveScene(
        ctx,
        config,
        { id: 'standings', name: config?.standings?.matchLabel || 'STANDINGS', kind: 'standings' },
        timeMs
      );
      ctx.restore();
      return;
    }

    case 'ingame-standings': {
      renderInGameStandingsHud(ctx, config, src);
      return;
    }

    case 'standings-frame-hud': {
      renderStandingsMatchFrameHud(ctx, config, src);
      return;
    }

    default:
      return;
  }
}

export function renderLogoOnlyStandalone(ctx, config, timeMs) {
  const sponsors = getActiveSponsors(config);
  if (sponsors.length === 0) return;
  renderLogoOnly(ctx, config, sponsors, timeMs, true);
}

function drawPureLogoMark(ctx, sponsor, maxW, maxH) {
  const img = getCachedImage(sponsor.logoDataUrl);
  if (img) {
    const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const drawW = img.naturalWidth * ratio;
    const drawH = img.naturalHeight * ratio;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    return;
  }

  ctx.fillStyle = sponsor.accentColor || '#FFFFFF';
  ctx.font = '800 54px "Geist", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((sponsor.name || sponsor.monogram || 'LOGO').toUpperCase(), 0, 2);
}

function renderLogoOnly(ctx, config, sponsors, timeMs, standalone, previewSponsorId = null) {
  const durMs = Math.max(1500, (config.loop.logoDurationSec ?? 3.5) * 1000);
  const totalCycle = durMs * sponsors.length;
  const wrappedMs = ((timeMs % totalCycle) + totalCycle) % totalCycle;
  const previewIdx = previewSponsorId
    ? sponsors.findIndex((s) => s.id === previewSponsorId)
    : -1;
  const idx = previewIdx >= 0 ? previewIdx : Math.floor(wrappedMs / durMs);
  const localMs = wrappedMs - idx * durMs;
  const sponsor = sponsors[idx];

  const transMs = Math.min(460, durMs * 0.24);
  let enterT = 1;
  let exitT = 0;

  if (previewIdx >= 0) {
    enterT = 1;
    exitT = 0;
  } else if (sponsors.length > 1) {
    if (localMs < transMs) enterT = easeOutExpo(localMs / transMs);
    if (localMs > durMs - transMs) {
      exitT = easeInExpo((localMs - (durMs - transMs)) / transMs);
    }
  } else {
    enterT = easeOutExpo(Math.min(1, timeMs / 460));
  }

  const transition = config.loop.logoTransition || 'crossfade';
  const alpha = clamp(enterT * (1 - exitT));
  let offsetX = 0;
  let offsetY = 0;
  let animScale = 1;

  if (previewIdx < 0) {
    if (transition === 'slide-up') {
      offsetY = (1 - enterT) * 26 - exitT * 26;
    } else if (transition === 'slide-left') {
      offsetX = (1 - enterT) * 44 - exitT * 44;
    } else if (transition === 'zoom') {
      animScale = 0.84 + 0.16 * enterT - 0.14 * exitT;
    }
  }

  const logoBox = getLogoTransformBox(config);
  const cx = standalone ? ELEMENT_BOXES['logo-only'].width / 2 : logoBox.cx;
  const cy = standalone ? ELEMENT_BOXES['logo-only'].height / 2 : logoBox.cy;
  const userScale = standalone ? clamp(logoBox.scale, 0.35, 1.15) : logoBox.scale;
  const showBox = config?.loop?.logoBoxEnabled !== false;
  const boxW = 320;
  const boxH = 144;
  const imgOffsetX = Number.isFinite(Number(sponsor?.imgOffsetX)) ? Number(sponsor.imgOffsetX) : 0;
  const imgOffsetY = Number.isFinite(Number(sponsor?.imgOffsetY)) ? Number(sponsor.imgOffsetY) : 0;
  const imgScale = clamp(sponsor?.imgScale ?? 1, 0.25, 3.0);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(userScale, userScale);

  if (showBox) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 16);
    ctx.fillStyle = 'rgba(10, 10, 14, 0.90)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // Accent bar on left inner edge + tiny slot dots on top-right
    ctx.fillStyle = sponsor.accentColor || config?.primaryAccent || '#FACC15';
    drawRoundedRect(ctx, -boxW / 2 + 12, -boxH / 2 + 16, 4, boxH - 32, 2);
    ctx.fill();

    if (sponsors.length > 1) {
      for (let i = 0; i < sponsors.length; i++) {
        const dx = boxW / 2 - 18 - (sponsors.length - 1 - i) * 11;
        ctx.fillStyle = i === idx ? (sponsor.accentColor || '#FACC15') : 'rgba(255,255,255,0.22)';
        drawRoundedRect(ctx, dx, -boxH / 2 + 14, i === idx ? 7 : 4, 4, 2);
        ctx.fill();
      }
    }

    if (
      previewIdx < 0 &&
      (transition === 'slide-up' || transition === 'slide-left') &&
      Math.abs(imgOffsetX) < 12 &&
      Math.abs(imgOffsetY) < 12 &&
      imgScale <= 1.08
    ) {
      drawRoundedRect(ctx, -boxW / 2 + 2, -boxH / 2 + 2, boxW - 4, boxH - 4, 14);
      ctx.clip();
    }
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(imgOffsetX + offsetX, imgOffsetY + offsetY);
  ctx.scale(imgScale * animScale, imgScale * animScale);
  drawPureLogoMark(ctx, sponsor, showBox ? 250 : 320, showBox ? 96 : 144);
  ctx.restore();

  ctx.restore();
}

export function renderCornerBadgeStandalone(ctx, config, timeMs) {
  const sponsors = getActiveSponsors(config);
  if (sponsors.length === 0) return;
  renderCornerBadge(ctx, config, sponsors, timeMs, true);
}

export function renderTickerBarStandalone(ctx, config, timeMs) {
  const sponsors = getActiveSponsors(config);
  if (sponsors.length === 0) return;
  renderTickerBar(ctx, config, sponsors, timeMs, true);
}

export function renderPodiumCardStandalone(ctx, config, timeMs) {
  const sponsors = getActiveSponsors(config);
  if (sponsors.length === 0) return;
  renderPodiumCard(ctx, config, sponsors, timeMs, true);
}

export function renderLayerOnStage(ctx, config, layer, timeMs, previewSponsorId = null) {
  const sponsors = getActiveSponsors(config);
  if (sponsors.length === 0) return;
  if (layer === 'logo-only') {
    renderLogoOnly(ctx, config, sponsors, timeMs, false, previewSponsorId);
  } else if (layer === 'corner') {
    renderCornerBadge(ctx, config, sponsors, timeMs, false);
  } else if (layer === 'ticker') {
    renderTickerBar(ctx, config, sponsors, timeMs, false);
  } else if (layer === 'podium') {
    renderPodiumCard(ctx, config, sponsors, timeMs, false);
  }
}

function renderCornerBadge(ctx, config, sponsors, timeMs, standalone) {
  const durMs = Math.max(2000, config.loop.cornerDurationSec * 1000);
  const totalCycle = durMs * sponsors.length;
  const wrappedMs = ((timeMs % totalCycle) + totalCycle) % totalCycle;
  const idx = Math.floor(wrappedMs / durMs);
  const localMs = wrappedMs - idx * durMs;
  const progress = clamp(localMs / durMs);
  const sponsor = sponsors[idx];

  const transInMs = Math.min(440, durMs * 0.18);
  const transOutMs = Math.min(380, durMs * 0.16);

  let enterT = 1;
  let exitT = 0;
  if (sponsors.length > 1) {
    if (localMs < transInMs) enterT = easeOutExpo(localMs / transInMs);
    if (localMs > durMs - transOutMs) {
      exitT = easeInExpo((localMs - (durMs - transOutMs)) / transOutMs);
    }
  } else {
    enterT = easeOutExpo(Math.min(1, timeMs / 460));
  }

  const baseW = 436;
  const baseH = 114;
  const cornerRect = getCornerStageRect(config);
  const scale = standalone ? 1 : cornerRect.scale;

  const pos = config.loop.cornerPosition;
  const isRight = pos === 'top-right' || pos === 'bottom-right';

  let targetX = 18;
  let targetY = 17;
  let slideOffset = (1 - enterT) * -32 + exitT * 32;

  if (!standalone) {
    targetX = cornerRect.x;
    targetY = cornerRect.y;
    slideOffset = (isRight ? 1 : -1) * ((1 - enterT) * 70 + exitT * 70);
  }

  ctx.save();
  ctx.globalAlpha = clamp(enterT * (1 - exitT));
  ctx.translate(targetX + slideOffset, targetY);
  ctx.scale(scale, scale);

  // ScrimHub obsidian elevated card (#0A0A0C + 1px hairline white/14 border)
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, 0, 0, baseW, baseH, 12);
  ctx.fillStyle = 'rgba(10, 10, 12, 0.95)';
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  // Left vertical rail bar (ScrimHub active rail style)
  drawRoundedRect(ctx, 8, 16, 4, baseH - 32, 2);
  ctx.fillStyle = sponsor.accentColor;
  ctx.fill();

  // Subtle single specular sweep
  if (progress > 0.2 && progress < 0.42) {
    const sheenT = (progress - 0.2) / 0.22;
    ctx.save();
    drawRoundedRect(ctx, 0, 0, baseW, baseH, 12);
    ctx.clip();
    const sx = -100 + sheenT * (baseW + 200);
    const sg = ctx.createLinearGradient(sx, 0, sx + 80, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.5, 'rgba(215,255,0,0.08)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sx, 0, 80, baseH);
    ctx.restore();
  }

  drawSponsorMark(ctx, sponsor, 62, baseH / 2, 72);

  // Tier pill badge (Geist Mono)
  const tierText = sponsor.tier.toUpperCase();
  ctx.font = '700 11px "Geist Mono", monospace';
  const tierW = Math.min(220, ctx.measureText(tierText).width + 16);
  drawRoundedRect(ctx, 114, 15, tierW, 20, 5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = sponsor.accentColor;
  ctx.stroke();

  ctx.fillStyle = sponsor.accentColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tierText, 122, 25.5);

  // Sponsor Name (Geist bold uppercase, tight tracking feel)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 26px "Geist", system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(sponsor.name.toUpperCase(), 114, 41);

  // Tagline
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 13px "Geist", system-ui, sans-serif';
  ctx.fillText(sponsor.tagline, 114, 72);

  // Bottom hairline progress track
  drawRoundedRect(ctx, 114, baseH - 15, baseW - 134, 4, 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fill();
  drawRoundedRect(ctx, 114, baseH - 15, Math.max(4, (baseW - 134) * (1 - progress)), 4, 2);
  ctx.fillStyle = sponsor.accentColor;
  ctx.fill();

  if (sponsors.length > 1) {
    for (let i = 0; i < sponsors.length; i++) {
      const dx = baseW - 22 - (sponsors.length - 1 - i) * 11;
      ctx.fillStyle = i === idx ? sponsor.accentColor : 'rgba(255, 255, 255, 0.22)';
      drawRoundedRect(ctx, dx, 20, i === idx ? 7 : 4, 4, 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function renderTickerBar(ctx, config, sponsors, timeMs, standalone) {
  const barH = 56;
  const barW = 1808;
  const barX = standalone ? 12 : 56;
  const barY = standalone ? 14 : STAGE_HEIGHT - barH - 28;
  const labelW = 248;

  ctx.save();
  if (!standalone) {
    const tRect = getTickerStageRect(config);
    ctx.translate(tRect.cx, tRect.cy);
    ctx.scale(tRect.scale, tRect.scale);
    ctx.translate(-(barX + barW / 2), -(barY + barH / 2));
  }
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;

  drawRoundedRect(ctx, barX, barY, barW, barH, 12);
  ctx.fillStyle = 'rgba(10, 10, 12, 0.95)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, barX, barY, barW, barH, 12);
  ctx.clip();

  // Left solid Electric Lime ScrimHub CTA pill block
  drawRoundedRect(ctx, barX + 6, barY + 6, labelW - 12, barH - 12, 8);
  ctx.fillStyle = config.primaryAccent || '#D7FF00';
  ctx.fill();

  // Live dark dot inside pill
  ctx.fillStyle = '#09090B';
  ctx.beginPath();
  ctx.arc(barX + 24, barY + barH / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#09090B';
  ctx.font = '800 15px "Geist", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(config.loop.tickerLabel.toUpperCase(), barX + 36, barY + barH / 2 + 0.5);

  const msgText = config.loop.tickerMessage.trim();
  let rightPromoW = 0;
  if (msgText) {
    ctx.font = '600 13px "Geist Mono", monospace';
    rightPromoW = Math.min(540, Math.max(240, Math.ceil(ctx.measureText(msgText).width + 44)));
  }

  const trackX = barX + labelW + 10;
  const trackW = Math.max(120, barW - labelW - rightPromoW - 26);

  ctx.save();
  ctx.beginPath();
  ctx.rect(trackX, barY, trackW, barH);
  ctx.clip();

  const segments = sponsors.map((sp) => {
    const nameStr = sp.name.toUpperCase();
    const tierStr = sp.tier.toUpperCase();
    ctx.font = '700 16px "Geist", system-ui, sans-serif';
    const nameW = ctx.measureText(nameStr).width;
    ctx.font = '600 12px "Geist Mono", monospace';
    const tierW = ctx.measureText(tierStr).width;
    return { sp, nameStr, tierStr, nameW, totalW: 48 + nameW + 12 + tierW + 52 };
  });

  const cycleWidth = Math.max(
    1,
    segments.reduce((s, x) => s + x.totalW, 0)
  );
  const speed = Math.max(40, config.loop.tickerSpeed);
  const offset = ((timeMs / 1000) * speed) % cycleWidth;
  const repeats = Math.ceil(trackW / cycleWidth) + 2;

  for (let r = 0; r < repeats; r++) {
    let cursorX = trackX + r * cycleWidth - offset;
    for (const seg of segments) {
      if (cursorX + seg.totalW >= trackX && cursorX <= trackX + trackW) {
        drawSponsorMark(ctx, seg.sp, cursorX + 20, barY + barH / 2, 32);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 16px "Geist", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(seg.nameStr, cursorX + 44, barY + barH / 2 + 0.5);

        ctx.fillStyle = seg.sp.accentColor;
        ctx.font = '600 12px "Geist Mono", monospace';
        ctx.fillText(`• ${seg.tierStr}`, cursorX + 54 + seg.nameW, barY + barH / 2 + 0.5);
      }
      cursorX += seg.totalW;
    }
  }
  ctx.restore();

  if (rightPromoW > 0) {
    const rx = barX + barW - rightPromoW;
    ctx.fillStyle = '#070709';
    ctx.fillRect(rx, barY, rightPromoW, barH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(rx, barY, 1, barH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(rx + 12, barY, rightPromoW - 20, barH);
    ctx.clip();
    ctx.fillStyle = config.primaryAccent || '#D7FF00';
    ctx.font = '600 13px "Geist Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(msgText, rx + 18, barY + barH / 2 + 0.5);
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

function renderPodiumCard(ctx, config, sponsors, timeMs, standalone) {
  const durMs = Math.max(2500, config.loop.podiumDurationSec * 1000);
  const totalCycle = durMs * sponsors.length;
  const wrappedMs = ((timeMs % totalCycle) + totalCycle) % totalCycle;
  const idx = Math.floor(wrappedMs / durMs);
  const localMs = wrappedMs - idx * durMs;
  const progress = clamp(localMs / durMs);
  const sponsor = sponsors[idx];

  const transInMs = Math.min(480, durMs * 0.2);
  const transOutMs = Math.min(400, durMs * 0.16);

  let enterT = 1;
  let exitT = 0;
  if (sponsors.length > 1) {
    if (localMs < transInMs) enterT = easeOutExpo(localMs / transInMs);
    if (localMs > durMs - transOutMs) {
      exitT = easeInExpo((localMs - (durMs - transOutMs)) / transOutMs);
    }
  } else {
    enterT = easeOutExpo(Math.min(1, timeMs / 460));
  }

  const cardW = 688;
  const cardH = 252;
  const pRect = getPodiumStageRect(config);
  const cx = standalone ? ELEMENT_BOXES.podium.width / 2 : pRect.cx;
  const baseY = standalone ? ELEMENT_BOXES.podium.height / 2 : pRect.cy;
  const scale = standalone ? 1 : pRect.scale;
  const cy = baseY + (1 - enterT) * 24 + exitT * -18;

  ctx.save();
  ctx.globalAlpha = clamp(enterT * (1 - exitT));
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cardW / 2, -cardH / 2);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 16);
  ctx.fillStyle = 'rgba(10, 10, 12, 0.96)';
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  // Top ScrimHub-style header bar
  ctx.save();
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 16);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
  ctx.fillRect(0, 0, cardW, 44);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, 44, cardW, 1);
  ctx.restore();

  // Header dot + label + scrim.rykhor.my tag
  ctx.fillStyle = sponsor.accentColor;
  ctx.beginPath();
  ctx.arc(24, 22, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "Geist", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(config.loop.podiumTitle.toUpperCase(), 38, 22.5);

  ctx.fillStyle = '#71717A';
  ctx.font = '600 12px "Geist Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('scrim.rykhor.my', cardW - 22, 22.5);

  // Large avatar badge
  drawSponsorMark(ctx, sponsor, 108, 146, 128);

  // Tier pill
  const tierText = sponsor.tier.toUpperCase();
  ctx.font = '700 12px "Geist Mono", monospace';
  const tierW = Math.min(300, ctx.measureText(tierText).width + 20);
  drawRoundedRect(ctx, 198, 78, tierW, 24, 6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = sponsor.accentColor;
  ctx.stroke();
  ctx.fillStyle = sponsor.accentColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tierText, 208, 90);

  // Display title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 46px "Geist", system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(sponsor.name.toUpperCase(), 198, 114);

  // Tagline
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 18px "Geist", system-ui, sans-serif';
  ctx.fillText(sponsor.tagline, 198, 170);

  // Bottom progress bar + pips
  drawRoundedRect(ctx, 198, cardH - 26, cardW - 224, 5, 2.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fill();
  drawRoundedRect(ctx, 198, cardH - 26, Math.max(5, (cardW - 224) * (1 - progress)), 5, 2.5);
  ctx.fillStyle = sponsor.accentColor;
  ctx.fill();

  if (sponsors.length > 1) {
    for (let i = 0; i < sponsors.length; i++) {
      const px = cardW - 34 - (sponsors.length - 1 - i) * 14;
      ctx.fillStyle = i === idx ? sponsor.accentColor : 'rgba(255, 255, 255, 0.2)';
      drawRoundedRect(ctx, px, cardH - 42, i === idx ? 10 : 5, 5, 2.5);
      ctx.fill();
    }
  }

  ctx.restore();
}

// ============================================================================
// STINGER TRANSITION RENDERER (ScrimHub Design Language)
// ============================================================================

function drawCenterCrest(ctx, stinger, scale, alpha) {
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.translate(STAGE_WIDTH / 2, STAGE_HEIGHT / 2);
  ctx.scale(scale, scale);

  const img = getCachedImage(stinger.emblemDataUrl);
  const titleText = String(stinger.brandTitle || '').trim();
  const subText = String(stinger.brandSubtitle || '').trim();

  if (img) {
    const glow = ctx.createRadialGradient(0, -18, 16, 0, -18, 220);
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.24)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -18, 220, 0, Math.PI * 2);
    ctx.fill();

    const ratio = Math.min(380 / img.naturalWidth, 230 / img.naturalHeight);
    const dw = img.naturalWidth * ratio;
    const dh = img.naturalHeight * ratio;
    const centerY = titleText ? -56 : -14;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 28;
    ctx.drawImage(img, -dw / 2, centerY - dh / 2, dw, dh);
    ctx.shadowColor = 'transparent';
  } else {
    drawRoundedRect(ctx, -72, -110, 144, 144, 22);
    ctx.fillStyle = '#070709';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    drawRoundedRect(ctx, -46, -84, 92, 92, 16);
    ctx.fillStyle = stinger.primaryColor;
    ctx.fill();

    const initials =
      (titleText || 'DIY')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase() || 'DIY';

    ctx.fillStyle = '#09090B';
    ctx.font = '900 44px "Geist", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, 0, -37);
  }

  let subY = img ? 132 : 70;
  if (titleText) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 56px "Geist", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(titleText.toUpperCase(), 0, img ? 74 : 56);
    subY = img ? 148 : 128;
  }

  if (subText) {
    const sub = subText.toUpperCase();
    ctx.font = '700 17px "Geist Mono", monospace';
    const subW = Math.min(720, ctx.measureText(sub).width + 40);
    drawRoundedRect(ctx, -subW / 2, subY, subW, 34, 17);
    ctx.fillStyle = 'rgba(10, 10, 12, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = stinger.primaryColor;
    ctx.stroke();

    ctx.fillStyle = stinger.primaryColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sub, 0, subY + 17);
  }

  ctx.restore();
}

let diyHalftonePatternCache = null;

function getDiyHalftonePattern(ctx) {
  if (diyHalftonePatternCache) return diyHalftonePatternCache;
  if (typeof document === 'undefined') return null;
  const tile = document.createElement('canvas');
  tile.width = 24;
  tile.height = 24;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = 'rgba(250, 204, 21, 0.11)';
  tctx.beginPath();
  tctx.arc(6, 6, 2.2, 0, Math.PI * 2);
  tctx.arc(18, 18, 2.2, 0, Math.PI * 2);
  tctx.fill();
  tctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
  tctx.beginPath();
  tctx.arc(18, 6, 1.5, 0, Math.PI * 2);
  tctx.arc(6, 18, 1.5, 0, Math.PI * 2);
  tctx.fill();
  diyHalftonePatternCache = ctx.createPattern(tile, 'repeat');
  return diyHalftonePatternCache;
}

function drawSlantedHalfPanel(ctx, xStart, xEnd, slantPx, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(xStart + slantPx, 0);
  ctx.lineTo(xEnd + slantPx, 0);
  ctx.lineTo(xEnd - slantPx, STAGE_HEIGHT);
  ctx.lineTo(xStart - slantPx, STAGE_HEIGHT);
  ctx.closePath();
  ctx.fill();
}

function renderPmgcDiyStinger(ctx, stinger, progress, enterEnd, exitStart, exitT, emblemAlpha) {
  const primary = stinger.primaryColor || '#FACC15';
  const baseBg = stinger.secondaryColor || '#070709';
  const accentGreen = '#22C55E';
  const accentPurple = '#7C3AED';
  const slant = 210;
  const midX = STAGE_WIDTH / 2;
  const pattern = getDiyHalftonePattern(ctx);

  ctx.save();

  if (progress <= exitStart) {
    // Phase 1: Twin PMGC diagonal kinetic ribbons & obsidian plates slamming inward
    const ribbons = [
      { delay: 0.0, color: accentPurple, span: 150 },
      { delay: 0.035, color: accentGreen, span: 120 },
      { delay: 0.065, color: '#FFFFFF', span: 44 },
      { delay: 0.085, color: primary, span: 96 },
    ];
    for (const r of ribbons) {
      const rt = easeOutExpo(clamp((progress - r.delay) / Math.max(0.14, enterEnd - r.delay)));
      if (rt <= 0.001) continue;
      const reach = rt * (midX + slant + r.span);
      drawSlantedHalfPanel(ctx, -slant - r.span, -slant - r.span + reach, slant, r.color);
      drawSlantedHalfPanel(ctx, STAGE_WIDTH + slant + r.span - reach, STAGE_WIDTH + slant + r.span, slant, r.color);
    }

    const plateT = easeOutExpo(clamp((progress - 0.095) / Math.max(0.14, enterEnd - 0.095)));
    const plateReach = plateT * (midX + slant + 16);
    if (plateT > 0.001) {
      drawSlantedHalfPanel(ctx, -slant - 120, -slant + plateReach, slant, baseBg);
      drawSlantedHalfPanel(ctx, STAGE_WIDTH + slant - plateReach, STAGE_WIDTH + slant + 120, slant, '#0B0D12');
    }

    if (progress >= enterEnd) {
      ctx.fillStyle = baseBg;
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    // Center white flash seam right at closure impact
    if (progress > enterEnd * 0.72 && progress < exitStart) {
      const impact = clamp(1 - Math.abs(progress - enterEnd) / 0.06);
      if (impact > 0.01) {
        ctx.save();
        ctx.globalAlpha = impact * 0.78;
        drawSlantedHalfPanel(ctx, midX - 28 * impact, midX + 28 * impact, slant, '#FFFFFF');
        ctx.restore();
      }
    }
  } else {
    // Phase 3: Reverse diagonal split-open reveal with trailing DIY Esports brand blades
    const splitShift = exitT * (midX + slant + 420);
    const leftEdge = midX - splitShift;
    const rightEdge = midX + splitShift;

    // Outer backing obsidian panels parting away from center seam
    drawSlantedHalfPanel(ctx, -slant - 500, leftEdge, slant, baseBg);
    drawSlantedHalfPanel(ctx, rightEdge, STAGE_WIDTH + slant + 500, slant, '#0B0D12');

    // Trailing diagonal kinetic brand ribbons on the parting edges
    const trail = [
      { offset: 0, width: 22, color: '#FFFFFF' },
      { offset: 18, width: 52, color: primary },
      { offset: 64, width: 34, color: accentGreen },
      { offset: 92, width: 28, color: accentPurple },
    ];
    for (const tr of trail) {
      drawSlantedHalfPanel(ctx, leftEdge - tr.offset - tr.width, leftEdge - tr.offset, slant, tr.color);
      drawSlantedHalfPanel(ctx, rightEdge + tr.offset, rightEdge + tr.offset + tr.width, slant, tr.color);
    }
  }

  // Signature DIY Esports halftone texture & corner diagonal stripes over active matte plates
  const plateVisibleAlpha =
    progress < enterEnd
      ? clamp((progress - 0.14) / Math.max(0.1, enterEnd - 0.14))
      : clamp(1 - exitT * 1.15);

  if (plateVisibleAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = plateVisibleAlpha;
    if (pattern) {
      ctx.fillStyle = pattern;
      if (progress <= exitStart) {
        ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      } else {
        const splitShift = exitT * (midX + slant + 420);
        drawSlantedHalfPanel(ctx, -slant - 500, midX - splitShift, slant, pattern);
        drawSlantedHalfPanel(ctx, midX + splitShift, STAGE_WIDTH + slant + 500, slant, pattern);
      }
    }

    // Corner kinetic speed accents (top-left Yellow/Green + bottom-right Violet/Yellow)
    if (progress <= exitStart + 0.08) {
      const cornerAlpha = plateVisibleAlpha * (progress > exitStart ? clamp(1 - (progress - exitStart) / 0.08) : 1);
      ctx.save();
      ctx.globalAlpha = cornerAlpha;
      drawSlantedHalfPanel(ctx, -180, 120, 140, primary);
      drawSlantedHalfPanel(ctx, 110, 175, 140, accentGreen);
      drawSlantedHalfPanel(ctx, STAGE_WIDTH - 175, STAGE_WIDTH - 110, 140, accentPurple);
      drawSlantedHalfPanel(ctx, STAGE_WIDTH - 120, STAGE_WIDTH + 180, 140, primary);
      ctx.restore();
    }
    ctx.restore();
  }

  // Hero DIY Logo Crest with PMGC kinetic overshoot, flanking bars & light glint
  if (emblemAlpha > 0.01) {
    const heroIn = clamp((progress - enterEnd * 0.48) / Math.max(0.12, enterEnd * 0.52));
    const slamEase = easeOutExpo(heroIn);
    const heroScale = progress <= exitStart ? 1.32 - 0.32 * slamEase : 1 - 0.12 * exitT;
    const heroSkew = progress <= exitStart ? -0.14 * (1 - slamEase) : 0.18 * exitT;

    // Flanking horizontal PMGC speed bars
    const barSpread = 290 + slamEase * 120 + exitT * 260;
    const barW = 190 * (1 - exitT * 0.7);
    ctx.save();
    ctx.globalAlpha = emblemAlpha * 0.9;
    ctx.fillStyle = primary;
    drawSkewedBlock(ctx, midX - barSpread - barW, STAGE_HEIGHT / 2 - 22, barW, 10, 18);
    ctx.fill();
    drawSkewedBlock(ctx, midX + barSpread, STAGE_HEIGHT / 2 + 12, barW, 10, 18);
    ctx.fill();
    ctx.fillStyle = accentGreen;
    drawSkewedBlock(ctx, midX - barSpread - barW * 0.65, STAGE_HEIGHT / 2 - 4, barW * 0.65, 5, 10);
    ctx.fill();
    drawSkewedBlock(ctx, midX + barSpread, STAGE_HEIGHT / 2 - 2, barW * 0.65, 5, 10);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(midX, STAGE_HEIGHT / 2);
    ctx.transform(1, 0, heroSkew, 1, 0, 0);
    ctx.translate(-midX, -STAGE_HEIGHT / 2);
    drawCenterCrest(ctx, stinger, heroScale, emblemAlpha);
    ctx.restore();
  }

  ctx.restore();
}

function traceOrganicWaveEdge(ctx, baseX, phase, amp, yStart, yEnd, reverse = false, steps = 24) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const y = yStart + (yEnd - yStart) * f;
    const ripple =
      Math.sin(f * Math.PI * 2.2 + phase) * amp +
      Math.cos(f * Math.PI * 4.1 - phase * 1.3) * (amp * 0.4) +
      Math.sin(f * Math.PI) * (amp * 0.5);
    pts.push([baseX + ripple, y]);
  }
  const ordered = reverse ? pts.reverse() : pts;
  if (!reverse) {
    ctx.moveTo(ordered[0][0], ordered[0][1]);
  } else {
    ctx.lineTo(ordered[0][0], ordered[0][1]);
  }
  for (let i = 0; i < ordered.length - 1; i++) {
    const [x0, y0] = ordered[i];
    const [x1, y1] = ordered[i + 1];
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  const last = ordered[ordered.length - 1];
  ctx.lineTo(last[0], last[1]);
}

function drawOrganicWaveBand(ctx, trailX, leadX, phase, amp, fillStyle) {
  if (leadX - trailX <= 1) return;
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  traceOrganicWaveEdge(ctx, leadX, phase, amp, -40, STAGE_HEIGHT + 40, false);
  traceOrganicWaveEdge(ctx, trailX, phase + 1.4, amp * 0.9, -40, STAGE_HEIGHT + 40, true);
  ctx.closePath();
  ctx.fill();
}

function drawWazeSwirlRibbons(ctx, progress, primary, alpha) {
  if (alpha <= 0.01) return;
  const cx = STAGE_WIDTH / 2;
  const cy = STAGE_HEIGHT / 2;
  const rot = progress * 1.45;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(rot);

  const arms = [
    { angle: 0, color: '#6D28D9', width: 220, reach: 1280 },
    { angle: Math.PI * 0.55, color: '#22C55E', width: 170, reach: 1240 },
    { angle: Math.PI * 1.05, color: primary, width: 155, reach: 1220 },
    { angle: Math.PI * 1.55, color: '#4338CA', width: 210, reach: 1260 },
  ];
  for (const arm of arms) {
    ctx.save();
    ctx.rotate(arm.angle);
    const waveOffset = Math.sin(progress * Math.PI * 3 + arm.angle) * 140;
    const grad = ctx.createLinearGradient(0, -arm.width, arm.reach, arm.width);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.28, arm.color);
    grad.addColorStop(1, arm.color);
    ctx.strokeStyle = grad;
    ctx.lineCap = 'round';
    ctx.lineWidth = arm.width;
    ctx.beginPath();
    ctx.moveTo(-40, 0);
    ctx.bezierCurveTo(
      arm.reach * 0.28,
      -260 + waveOffset,
      arm.reach * 0.68,
      280 - waveOffset,
      arm.reach,
      -90 + waveOffset * 0.5
    );
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function renderWazeWaveStinger(ctx, stinger, progress, enterEnd, exitStart, exitT, emblemAlpha) {
  const primary = stinger.primaryColor || '#FACC15';
  const swirlPhase = progress * 5.6;
  const pad = 420;
  const span = STAGE_WIDTH + pad * 2;
  const layers = [
    { delay: 0.0, exitDelay: 0.14, color: '#3B0764', amp: 195, phase: 0.0 },
    { delay: 0.04, exitDelay: 0.1, color: '#5B21B6', amp: 210, phase: 1.1 },
    { delay: 0.08, exitDelay: 0.06, color: '#22C55E', amp: 185, phase: 2.3 },
    { delay: 0.12, exitDelay: 0.025, color: primary, amp: 175, phase: 3.5 },
    { delay: 0.16, exitDelay: 0.0, color: '#1E1B4B', amp: 165, phase: 4.6 },
  ];

  ctx.save();

  const mainAlpha =
    progress < enterEnd
      ? clamp(progress / 0.12)
      : progress > exitStart
      ? clamp(1 - Math.max(0, exitT - 0.8) / 0.2)
      : 1;

  for (const l of layers) {
    const lIn = easeOutCubic(clamp((progress - l.delay) / Math.max(0.16, enterEnd - l.delay)));
    const lOut =
      progress > exitStart + l.exitDelay
        ? easeInExpo(
            clamp((progress - exitStart - l.exitDelay) / Math.max(0.14, 1 - exitStart - l.exitDelay))
          )
        : 0;
    if (lIn <= 0.001 || lOut >= 0.999) continue;

    const leadX = -pad + lIn * span;
    const trailX = -pad + lOut * span;
    drawOrganicWaveBand(ctx, trailX, leadX, swirlPhase + l.phase, l.amp, l.color);
  }

  // Flowing Waze-style curved vortex ribbons & DIY halftone dot layer clipped to active wave body
  const innermost = layers[layers.length - 1];
  const coreIn = easeOutCubic(
    clamp((progress - innermost.delay) / Math.max(0.16, enterEnd - innermost.delay))
  );
  const coreOut =
    progress > exitStart
      ? easeInExpo(clamp((progress - exitStart) / Math.max(0.14, 1 - exitStart)))
      : 0;

  if (coreIn > 0.05 && coreOut < 0.95) {
    ctx.save();
    ctx.beginPath();
    traceOrganicWaveEdge(
      ctx,
      -pad + coreIn * span,
      swirlPhase + innermost.phase,
      innermost.amp,
      -40,
      STAGE_HEIGHT + 40,
      false
    );
    traceOrganicWaveEdge(
      ctx,
      -pad + coreOut * span,
      swirlPhase + innermost.phase + 1.4,
      innermost.amp * 0.9,
      -40,
      STAGE_HEIGHT + 40,
      true
    );
    ctx.closePath();
    ctx.clip();

    const swirlAlpha = mainAlpha * clamp(coreIn * 1.15) * clamp(1 - coreOut * 1.1);
    drawWazeSwirlRibbons(ctx, progress, primary, swirlAlpha * 0.92);

    // Signature DIY Esports halftone texture overlay across the swirling liquid gradient
    const pattern = getDiyHalftonePattern(ctx);
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = swirlAlpha * 0.9;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      ctx.restore();
    }

    // Soft radial vignette center pocket so DIY logo stays crisp & readable
    const vig = ctx.createRadialGradient(
      STAGE_WIDTH / 2,
      STAGE_HEIGHT / 2,
      40,
      STAGE_WIDTH / 2,
      STAGE_HEIGHT / 2,
      540
    );
    vig.addColorStop(0, 'rgba(12, 10, 28, 0.76)');
    vig.addColorStop(0.58, 'rgba(18, 12, 42, 0.36)');
    vig.addColorStop(1, 'rgba(12, 10, 28, 0)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    ctx.restore();
  }

  // Smooth liquid crest scale & gentle wave float for hero DIY logo
  if (emblemAlpha > 0.01) {
    const floatY = Math.sin(progress * Math.PI * 3.5) * 10;
    const waveScale = 0.86 + 0.14 * easeOutCubic(clamp(progress / Math.max(0.2, enterEnd))) - 0.08 * exitT;
    ctx.save();
    ctx.translate(0, floatY);
    drawCenterCrest(ctx, stinger, waveScale, emblemAlpha);
    ctx.restore();
  }

  ctx.restore();
}

export function renderStingerFrame(ctx, stinger, t) {
  const progress = clamp(t);
  if (progress <= 0 || progress >= 1) return;

  const cut = clamp(stinger.cutPointRatio, 0.35, 0.65);
  const holdHalf = 0.08;
  const enterEnd = cut - holdHalf;
  const exitStart = cut + holdHalf;

  const enterT = progress < enterEnd ? easeOutExpo(progress / enterEnd) : 1;
  const exitT = progress > exitStart ? easeInExpo((progress - exitStart) / (1 - exitStart)) : 0;

  const emblemIn = clamp((progress - enterEnd * 0.55) / (enterEnd * 0.5));
  const emblemOut = progress > exitStart ? clamp(1 - (progress - exitStart) / 0.16) : 1;
  const emblemAlpha = clamp(emblemIn * emblemOut);
  const emblemScale = 0.9 + 0.1 * easeOutCubic(emblemIn) - 0.06 * exitT;

  switch (stinger.style) {
    case 'waze-wave': {
      renderWazeWaveStinger(ctx, stinger, progress, enterEnd, exitStart, exitT, emblemAlpha);
      break;
    }

    case 'pmgc-diy': {
      renderPmgcDiyStinger(ctx, stinger, progress, enterEnd, exitStart, exitT, emblemAlpha);
      break;
    }
    case 'matrix-wipe': {
      const skew = 180;
      const halfW = STAGE_WIDTH / 2 + skew;
      const slide = enterT * (1 - exitT);

      ctx.save();
      const lx = -halfW + slide * halfW;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx + STAGE_WIDTH / 2 + skew / 2, 0);
      ctx.lineTo(lx + STAGE_WIDTH / 2 - skew / 2, STAGE_HEIGHT);
      ctx.lineTo(lx, STAGE_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = stinger.secondaryColor;
      ctx.fill();

      ctx.strokeStyle = stinger.primaryColor;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(lx + STAGE_WIDTH / 2 + skew / 2, 0);
      ctx.lineTo(lx + STAGE_WIDTH / 2 - skew / 2, STAGE_HEIGHT);
      ctx.stroke();

      const rx = STAGE_WIDTH - slide * (STAGE_WIDTH / 2 + skew / 2);
      ctx.beginPath();
      ctx.moveTo(rx + skew, 0);
      ctx.lineTo(rx + STAGE_WIDTH + skew, 0);
      ctx.lineTo(rx + STAGE_WIDTH + skew, STAGE_HEIGHT);
      ctx.lineTo(rx, STAGE_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = '#000000';
      ctx.fill();

      if (progress >= enterEnd && progress <= exitStart) {
        ctx.fillStyle = stinger.secondaryColor;
        ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      }

      if (emblemAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = 0.08 * emblemAlpha;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        for (let gx = 160; gx < STAGE_WIDTH; gx += 160) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, STAGE_HEIGHT);
          ctx.stroke();
        }
        for (let gy = 180; gy < STAGE_HEIGHT; gy += 180) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(STAGE_WIDTH, gy);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();

      drawCenterCrest(ctx, stinger, emblemScale, emblemAlpha);
      break;
    }

    case 'volt-slash': {
      const layers = [
        { color: stinger.primaryColor, delay: 0 },
        { color: '#141418', delay: 0.06 },
        { color: stinger.secondaryColor, delay: 0.12 },
      ];

      ctx.save();
      for (const layer of layers) {
        const lIn = clamp((progress - layer.delay) / Math.max(0.15, enterEnd - layer.delay));
        const lOut =
          progress > exitStart + layer.delay * 0.6
            ? clamp(
                (progress - (exitStart + layer.delay * 0.6)) /
                  Math.max(0.15, 1 - exitStart - layer.delay * 0.6)
              )
            : 0;
        const eIn = easeOutExpo(lIn);
        const eOut = easeInExpo(lOut);
        if (eIn <= 0.001 || eOut >= 0.999) continue;

        const startX = -500 + eOut * (STAGE_WIDTH + 900);
        const endX = -500 + eIn * (STAGE_WIDTH + 900);
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        ctx.moveTo(startX + 340, 0);
        ctx.lineTo(endX + 340, 0);
        ctx.lineTo(endX, STAGE_HEIGHT);
        ctx.lineTo(startX, STAGE_HEIGHT);
        ctx.closePath();
        ctx.fill();
      }

      if (progress >= enterEnd && progress <= exitStart) {
        ctx.fillStyle = stinger.secondaryColor;
        ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      }
      ctx.restore();

      drawCenterCrest(ctx, stinger, emblemScale, emblemAlpha);
      break;
    }

    case 'radar-pulse': {
      const maxRadius = Math.hypot(STAGE_WIDTH / 2, STAGE_HEIGHT / 2) + 80;
      ctx.save();
      if (progress <= exitStart) {
        const radius = easeInOutQuart(enterT) * maxRadius;
        ctx.fillStyle = stinger.secondaryColor;
        ctx.beginPath();
        ctx.arc(STAGE_WIDTH / 2, STAGE_HEIGHT / 2, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = stinger.primaryColor;
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.arc(STAGE_WIDTH / 2, STAGE_HEIGHT / 2, Math.max(0, radius - 6), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const holeRadius = easeInOutQuart(exitT) * maxRadius;
        ctx.fillStyle = stinger.secondaryColor;
        ctx.beginPath();
        ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
        ctx.arc(STAGE_WIDTH / 2, STAGE_HEIGHT / 2, holeRadius, 0, Math.PI * 2, true);
        ctx.fill('evenodd');

        ctx.strokeStyle = stinger.primaryColor;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(STAGE_WIDTH / 2, STAGE_HEIGHT / 2, holeRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      drawCenterCrest(ctx, stinger, emblemScale, emblemAlpha);
      break;
    }

    case 'standings-shutter': {
      const bands = 8;
      const bandH = Math.ceil(STAGE_HEIGHT / bands);

      ctx.save();
      for (let i = 0; i < bands; i++) {
        const stagger = (i % 4) * 0.035;
        const bIn = easeOutExpo(clamp((progress - stagger) / Math.max(0.15, enterEnd - stagger)));
        const bOut =
          progress > exitStart
            ? easeInExpo(
                clamp((progress - exitStart - stagger * 0.5) / Math.max(0.15, 1 - exitStart - stagger * 0.5))
              )
            : 0;

        const dir = i % 2 === 0 ? 1 : -1;
        const x =
          dir === 1
            ? -STAGE_WIDTH + bIn * STAGE_WIDTH + bOut * STAGE_WIDTH
            : STAGE_WIDTH - bIn * STAGE_WIDTH - bOut * STAGE_WIDTH;

        const y = i * bandH;
        ctx.fillStyle = i % 2 === 0 ? stinger.secondaryColor : '#050507';
        ctx.fillRect(x, y, STAGE_WIDTH, bandH + 1);

        ctx.fillStyle = stinger.primaryColor;
        ctx.fillRect(dir === 1 ? x + STAGE_WIDTH - 8 : x, y, 8, bandH + 1);
      }

      if (progress >= enterEnd && progress <= exitStart) {
        ctx.fillStyle = stinger.secondaryColor;
        ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      }
      ctx.restore();

      drawCenterCrest(ctx, stinger, emblemScale, emblemAlpha);
      break;
    }
  }
}

// ============================================================================
// OBS BROADCAST SCENE RENDERERS (7 Preset Scenes + Custom Scene)
// ============================================================================

export function computeStandingsSorted(standings) {
  const rows = Array.isArray(standings?.rows) ? standings.rows : [];
  const matches =
    Array.isArray(standings?.matches) && standings.matches.length > 0 ? standings.matches : null;
  const activeIdx = matches
    ? Math.max(0, Math.min(matches.length - 1, Math.floor(Number(standings?.activeMatchIdx) || 0)))
    : 0;

  return rows
    .map((r, idx) => {
      const id = r?.id || `row-${idx + 1}`;
      let rankNum = r?.rank === '' || r?.rank === null || r?.rank === undefined ? 0 : Number(r.rank);
      let kills = 0;
      let matchKills = 0;
      let bonusPts = 0;
      let placePts = 0;
      let wwcd = 0;
      let eliminated = Boolean(r?.eliminated);
      let aliveCount = eliminated ? 0 : 4;
      let aliveMask = null;

      if (matches) {
        const activeScore = matches[activeIdx]?.scores?.[id];
        matchKills = Math.max(0, Number(activeScore?.kills) || 0);
        const activeRankRaw = activeScore?.rank;
        rankNum =
          activeRankRaw === '' || activeRankRaw === null || activeRankRaw === undefined
            ? 0
            : Number(activeRankRaw);
        eliminated = Boolean(activeScore?.eliminated);
        if (eliminated) {
          aliveCount = 0;
          aliveMask = [false, false, false, false];
        } else if (
          activeScore?.aliveCount !== null &&
          activeScore?.aliveCount !== undefined &&
          activeScore?.aliveCount !== '' &&
          Number.isFinite(Number(activeScore.aliveCount))
        ) {
          aliveCount = Math.max(0, Math.min(4, Math.round(Number(activeScore.aliveCount))));
          aliveMask = [0, 1, 2, 3].map((k) => k < aliveCount);
        } else if (Array.isArray(activeScore?.aliveMask) && activeScore.aliveMask.length > 0) {
          aliveCount = Math.max(0, Math.min(4, activeScore.aliveMask.slice(0, 4).filter(Boolean).length));
          aliveMask = [0, 1, 2, 3].map((k) => k < aliveCount);
        } else if (Array.isArray(activeScore?.playerStats) && activeScore.playerStats.length > 0) {
          aliveCount = Math.max(
            0,
            Math.min(
              4,
              activeScore.playerStats.slice(0, 4).filter((p) => p && p.alive !== false && !p.dead && !p.eliminated).length
            )
          );
          aliveMask = [0, 1, 2, 3].map((k) => k < aliveCount);
        } else {
          aliveCount = 4;
          aliveMask = [true, true, true, true];
        }
        for (let m = 0; m < matches.length; m++) {
          const ms = matches[m]?.scores?.[id];
          if (!ms) continue;
          const mRank = ms.rank === '' || ms.rank === null || ms.rank === undefined ? 0 : Number(ms.rank);
          kills += Math.max(0, Number(ms.kills) || 0);
          bonusPts += Number(ms.bonusPts) || 0;
          placePts += getPlacementPoints(mRank);
          if (mRank === 1) wwcd += 1;
        }
      } else {
        kills = Math.max(0, Number(r?.kills) || 0);
        matchKills = kills;
        bonusPts = Number(r?.bonusPts) || 0;
        placePts = getPlacementPoints(rankNum);
        wwcd = rankNum === 1 ? 1 : 0;
        if (eliminated) {
          aliveCount = 0;
          aliveMask = [false, false, false, false];
        } else if (Number.isFinite(Number(r?.aliveCount))) {
          aliveCount = Math.max(0, Math.min(4, Math.round(Number(r.aliveCount))));
          aliveMask = [0, 1, 2, 3].map((k) => k < aliveCount);
        } else if (Array.isArray(r?.aliveMask) && r.aliveMask.length > 0) {
          aliveCount = Math.max(0, Math.min(4, r.aliveMask.slice(0, 4).filter(Boolean).length));
          aliveMask = [0, 1, 2, 3].map((k) => k < aliveCount);
        } else {
          aliveCount = 4;
          aliveMask = [true, true, true, true];
        }
      }

      const isDisqualified = Boolean(r?.disqualified);
      const totalPts = isDisqualified ? 0 : placePts + kills + bonusPts;
      const teamName = String(r?.teamName ?? '').trim();
      const teamTag = r?.teamTag ? String(r.teamTag).trim() : '';
      return {
        id,
        slot: Number(r?.slot) || idx + 1,
        teamName,
        teamTag,
        tagFontPx: Number(r?.tagFontPx) >= 8 ? clamp(Math.round(Number(r.tagFontPx)), 8, 28) : 0,
        logoUrl: r?.logoUrl ? String(r.logoUrl) : '',
        countryFlag: r?.countryFlag ? String(r.countryFlag).trim() : '',
        countryCode: r?.countryCode ? String(r.countryCode).trim().toUpperCase() : '',
        rank: isDisqualified ? 0 : rankNum,
        wwcd: isDisqualified ? 0 : wwcd,
        placePts: isDisqualified ? 0 : placePts,
        kills: isDisqualified ? 0 : kills,
        matchKills: isDisqualified ? 0 : matchKills,
        bonusPts: isDisqualified ? 0 : bonusPts,
        totalPts,
        eliminated: isDisqualified ? true : eliminated,
        aliveCount: isDisqualified || eliminated ? 0 : aliveCount,
        aliveMask: isDisqualified || eliminated ? [false, false, false, false] : aliveMask,
        disqualified: isDisqualified,
        hidden: Boolean(r?.hidden),
      };
    })
    .filter((row) => !row.hidden && Boolean(row.teamName || row.teamTag))
    .sort((a, b) => {
      if (a.disqualified !== b.disqualified) return a.disqualified ? 1 : -1;
      if (a.disqualified && b.disqualified) return a.slot - b.slot;
      if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      if (b.wwcd !== a.wwcd) return b.wwcd - a.wwcd;
      if (b.placePts !== a.placePts) return b.placePts - a.placePts;
      if (b.kills !== a.kills) return b.kills - a.kills;
      const aRank = a.rank > 0 ? a.rank : 999;
      const bRank = b.rank > 0 ? b.rank : 999;
      if (aRank !== bRank) return aRank - bRank;
      return a.slot - b.slot;
    });
}

// Row center Y coordinates scaled cleanly from 1024x576 to 1920x1080 (x1.875) for 19 teams
const INGAME_STANDINGS_TOP_Y = 397;
const INGAME_STANDINGS_BOT_Y = 1070;
const INGAME_STANDINGS_ROW_CY = [
  414.8, 450.9, 486.1, 521.3, 556.4, 591.6, 627.2, 662.8, 698, 733.1, 768.3, 803.4, 839.1, 874.7,
  909.8, 945, 980.2, 1015.3, 1051.4,
];

const standingsMotionTracker = new WeakMap();
const RANK_FX_DURATION_MS = 2000;
const RANK_SLIDE_DURATION_MS = 220;
const ELIM_WIPE_DURATION_MS = 240;

/**
 * Track live ranking and score transitions per canvas so rows animate and glow
 * whenever points or rank positions update mid-match.
 */
function getStandingsMotionState(ctx, sorted) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const key = ctx?.canvas;
  if (!key) return { fx: new Map(), now };

  const curOrder = new Map();
  const curPts = new Map();
  const curKills = new Map();
  const curElim = new Map();
  const curAlive = new Map();
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    curOrder.set(r.id, i);
    curPts.set(r.id, r.totalPts);
    curKills.set(r.id, Math.max(0, Number(r.kills) || 0));
    curElim.set(r.id, Boolean(r.eliminated));
    const aNum = Number.isFinite(Number(r.aliveCount))
      ? Math.max(0, Math.min(4, Math.round(Number(r.aliveCount))))
      : Array.isArray(r.aliveMask)
      ? Math.max(0, Math.min(4, r.aliveMask.slice(0, 4).filter(Boolean).length))
      : r.eliminated
      ? 0
      : 4;
    curAlive.set(r.id, aNum);
  }

  let state = standingsMotionTracker.get(key);
  if (!state) {
    state = {
      prevOrder: curOrder,
      prevPts: curPts,
      prevKills: curKills,
      prevElim: curElim,
      prevAlive: curAlive,
      fx: new Map(),
    };
    standingsMotionTracker.set(key, state);
    return { fx: state.fx, now };
  }

  let hasChange = state.prevOrder.size !== curOrder.size;
  if (!hasChange) {
    for (const [id, idx] of curOrder.entries()) {
      if (
        state.prevOrder.get(id) !== idx ||
        state.prevPts.get(id) !== curPts.get(id) ||
        (state.prevKills?.get(id) ?? 0) !== curKills.get(id) ||
        state.prevElim.get(id) !== curElim.get(id)
      ) {
        hasChange = true;
        break;
      }
    }
  }

  if (hasChange) {
    const nextFx = new Map();
    for (let toIdx = 0; toIdx < sorted.length; toIdx++) {
      const row = sorted[toIdx];
      const oldFx = state.fx.get(row.id);
      let fromIdx = state.prevOrder.get(row.id) ?? toIdx;
      // Continue smoothly from live interpolated row position if another update arrives mid-slide
      if (oldFx && now - oldFx.changedAt < RANK_SLIDE_DURATION_MS) {
        const oldSlideT = clamp((now - oldFx.changedAt) / RANK_SLIDE_DURATION_MS);
        fromIdx = oldFx.fromIdx + (oldFx.toIdx - oldFx.fromIdx) * easeOutCubic(oldSlideT);
      }
      const oldPts = state.prevPts.get(row.id) ?? row.totalPts;
      const oldKills = state.prevKills?.get(row.id) ?? row.kills;
      const wasElim = Boolean(state.prevElim?.get(row.id));
      const rankDelta = fromIdx - toIdx;
      const ptsDelta = row.totalPts - oldPts;
      const killsDelta = (row.kills || 0) - oldKills;
      const elimFlipped = wasElim !== Boolean(row.eliminated);
      const isStillSliding = Math.abs(fromIdx - toIdx) > 0.02;
      if (isStillSliding || ptsDelta !== 0 || killsDelta !== 0 || elimFlipped) {
        nextFx.set(row.id, {
          fromIdx,
          toIdx,
          rankDelta:
            Math.abs(rankDelta) > 0.02
              ? rankDelta > 0
                ? 1
                : -1
              : oldFx && now - oldFx.changedAt < RANK_FX_DURATION_MS
              ? oldFx.rankDelta
              : 0,
          ptsDelta:
            ptsDelta !== 0 || killsDelta !== 0
              ? ptsDelta || killsDelta
              : oldFx && now - oldFx.changedAt < RANK_FX_DURATION_MS
              ? oldFx.ptsDelta
              : 0,
          justEliminated: !wasElim && Boolean(row.eliminated),
          preElimAliveCount: !wasElim && Boolean(row.eliminated) ? Math.max(1, state.prevAlive?.get(row.id) ?? 1) : 0,
          elimSlideDelayMs: !wasElim && Boolean(row.eliminated) && Math.abs(fromIdx - toIdx) > 0.02 ? RANK_SLIDE_DURATION_MS : 0,
          changedAt: now,
        });
      } else if (oldFx && now - oldFx.changedAt < RANK_FX_DURATION_MS) {
        nextFx.set(row.id, oldFx);
      }
    }
    state.fx = nextFx;
    state.prevOrder = curOrder;
    state.prevPts = curPts;
    state.prevKills = curKills;
    state.prevElim = curElim;
    state.prevAlive = curAlive;
  }

  for (const [id, entry] of state.fx.entries()) {
    if (now - entry.changedAt > RANK_FX_DURATION_MS) {
      state.fx.delete(id);
    }
  }

  return { fx: state.fx, now };
}

function drawRankChangeGlow(ctx, x, y, w, h, radius, motion, now) {
  if (!motion) return;
  // PMGC-style cyan/teal highlight strictly when points/kills increase (no thick left bar, no persistent idle glow)
  if ((motion.ptsDelta || 0) <= 0) return;
  const elapsed = now - motion.changedAt;
  if (elapsed < 0 || elapsed > RANK_FX_DURATION_MS) return;

  const fadeIn = clamp(elapsed / 100);
  const fadeOut = clamp(1 - Math.max(0, elapsed - 380) / (RANK_FX_DURATION_MS - 380));
  const env = fadeIn * fadeOut;
  if (env <= 0.01) return;

  ctx.save();
  if (radius > 0) {
    drawRoundedRect(ctx, x, y, w, h, radius);
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
  ctx.clip();

  // Soft cyan/teal inner wash strongest near top & bottom edges (PMGC style)
  const wash = ctx.createLinearGradient(x, y, x, y + h);
  wash.addColorStop(0, `rgba(46, 188, 164, ${0.28 * env})`);
  wash.addColorStop(0.5, `rgba(52, 112, 133, ${0.12 * env})`);
  wash.addColorStop(1, `rgba(46, 188, 164, ${0.28 * env})`);
  ctx.fillStyle = wash;
  ctx.fillRect(x, y, w, h);

  // Travelling pale cyan-white shimmer band across the row
  if (elapsed < 1500) {
    const cycle = (elapsed % 750) / 750;
    const beamW = Math.max(48, w * 0.44);
    const sweepX = x - beamW + cycle * (w + beamW * 2);
    const shimmer = ctx.createLinearGradient(sweepX, y, sweepX + beamW, y);
    shimmer.addColorStop(0, 'rgba(186, 245, 236, 0)');
    shimmer.addColorStop(0.5, `rgba(186, 245, 236, ${0.42 * env})`);
    shimmer.addColorStop(1, 'rgba(186, 245, 236, 0)');
    ctx.fillStyle = shimmer;
    ctx.fillRect(x, y, w, h);
  }

  // Crisp glowing horizontal TOP & BOTTOM cyan/teal border lines (no thick left bar)
  ctx.fillStyle = `rgba(46, 188, 164, ${0.95 * env})`;
  ctx.shadowColor = `rgba(46, 188, 164, ${0.85 * env})`;
  ctx.shadowBlur = 8;
  ctx.fillRect(x, y, w, 1.5);
  ctx.fillRect(x, y + h - 1.5, w, 1.5);
  ctx.restore();
}

function padMasterStat(val) {
  const n = Math.round(Number(val) || 0);
  if (n < 0) return `-${String(Math.abs(n)).padStart(2, '0')}`;
  return String(n).padStart(2, '0');
}

function parseMasterAccentRgb(hex) {
  const s = String(hex || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) {
    return [
      parseInt(s.slice(1, 3), 16),
      parseInt(s.slice(3, 5), 16),
      parseInt(s.slice(5, 7), 16),
    ];
  }
  return [37, 11, 59];
}

function resolveHexColor(val, fallback = '#FFFFFF') {
  const s = String(val || '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s : fallback;
}

function isDarkHexColor(hex) {
  const [r, g, b] = parseMasterAccentRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b < 72;
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}

function getMaster1HudLayout(st, rowCount) {
  const count = Math.max(1, rowCount);
  const rawRowH = Number(st?.ingameRowH);
  const rowH =
    Number.isFinite(rawRowH) && rawRowH >= 22
      ? clamp(Math.round(rawRowH), 22, 54)
      : count <= 18
      ? 36
      : Math.max(27, Math.floor(684 / count));

  const showLogo = st?.ingameShowLogo !== false;
  const showFlag = Boolean(st?.ingameShowFlag);
  const logoFlagSlideshow = Boolean(st?.ingameLogoFlagSlideshow) && showLogo && showFlag;
  const showTeam = st?.ingameShowTeam !== false;
  const showAlive = st?.ingameShowAlive !== false;
  const showPts = st?.ingameShowPts !== false;
  const showTotalElm = st?.ingameShowTotalElm !== false;
  const showMatchElm = Boolean(st?.ingameShowMatchElm);
  const showLegend = st?.ingameShowLegend !== false && showAlive;
  const showLiveBox = Boolean(st?.ingameShowLiveBox);

  const rawTeamW = clamp(Math.round(Number(st?.ingameTeamW) || 170), 90, 360);
  const logoSlotW = showLogo ? Math.max(22, Math.min(42, Math.round(rowH * 0.96), Math.round(rawTeamW * 0.3))) : 0;
  const flagSlotW = showFlag ? Math.max(26, Math.min(38, Math.round(rowH * 0.94))) : 0;
  const mediaW = logoFlagSlideshow ? Math.max(logoSlotW, flagSlotW) : logoSlotW + flagSlotW;

  const rankW = clamp(Math.round(Number(st?.ingameRankW) || 34), 24, 100);
  const rawRankTeamGap = st?.ingameRankTeamGap;
  const rankTeamGap =
    rawRankTeamGap !== null &&
    rawRankTeamGap !== undefined &&
    rawRankTeamGap !== '' &&
    Number.isFinite(Number(rawRankTeamGap))
      ? clamp(Math.round(Number(rawRankTeamGap)), 0, 36)
      : 10;
  const rawTeamAliveGap = st?.ingameTeamAliveGap;
  const teamAliveGap =
    rawTeamAliveGap !== null &&
    rawTeamAliveGap !== undefined &&
    rawTeamAliveGap !== '' &&
    Number.isFinite(Number(rawTeamAliveGap))
      ? clamp(Math.round(Number(rawTeamAliveGap)), 0, 36)
      : 12;
  const effectiveRightGap = showAlive ? teamAliveGap : 6;
  const teamBoxW = showTeam
    ? Math.max(rawTeamW, rankTeamGap + mediaW + 48 + effectiveRightGap)
    : mediaW > 0
    ? rankTeamGap + mediaW + effectiveRightGap
    : 0;
  const aliveW = showAlive ? clamp(Math.round(Number(st?.ingameAliveW) || 50), 34, 120) : 0;
  const ptsW = showPts ? clamp(Math.round(Number(st?.ingamePtsW) || 64), 36, 130) : 0;
  const singleElmW = clamp(Math.round(Number(st?.ingameElmW) || 64), 36, 130);
  const matchElmW = showMatchElm ? singleElmW : 0;
  const totalElmW = showTotalElm ? singleElmW : 0;
  const elmW = matchElmW + totalElmW;
  const tblW = rankW + teamBoxW + aliveW + ptsW + elmW;
  const tblLeft = STAGE_WIDTH - tblW;

  const rawHdrH = Number(st?.ingameHeaderH);
  const hdrH =
    Number.isFinite(rawHdrH) && rawHdrH >= 16
      ? clamp(Math.round(rawHdrH), 16, 56)
      : Math.max(22, Math.min(32, Math.round(rowH * 0.74)));
  const rawLegendH = Number(st?.ingameLegendH);
  const legendH = showLegend
    ? Number.isFinite(rawLegendH) && rawLegendH >= 16
      ? clamp(Math.round(rawLegendH), 16, 44)
      : Math.max(18, Math.min(24, Math.round(rowH * 0.58)))
    : 0;
  const rawLiveBoxH = Number(st?.ingameLiveBoxH);
  const liveBoxH = showLiveBox
    ? Number.isFinite(rawLiveBoxH) && rawLiveBoxH >= 16
      ? clamp(Math.round(rawLiveBoxH), 16, 260)
      : 84
    : 0;
  const rawLiveBoxGap = st?.ingameLiveBoxGap;
  const liveBoxGap =
    showLiveBox &&
    rawLiveBoxGap !== null &&
    rawLiveBoxGap !== undefined &&
    rawLiveBoxGap !== '' &&
    Number.isFinite(Number(rawLiveBoxGap))
      ? clamp(Math.round(Number(rawLiveBoxGap)), 0, 36)
      : 0;
  const rawLiveBoxW = Number(st?.ingameLiveBoxW);
  const liveBoxW = showLiveBox
    ? Number.isFinite(rawLiveBoxW) && rawLiveBoxW >= 120
      ? clamp(Math.round(rawLiveBoxW), 120, 720)
      : tblW
    : 0;
  const liveBoxTotal = showLiveBox ? liveBoxH + liveBoxGap : 0;
  const hdrTop = Math.min(
    244,
    Math.max(12 + liveBoxTotal, STAGE_HEIGHT - hdrH - count * rowH - legendH)
  );
  const liveBoxTop = hdrTop - liveBoxGap - liveBoxH;
  const rowsTop = hdrTop + hdrH;
  const rowsBot = rowsTop + count * rowH;
  const totalH = liveBoxTotal + hdrH + count * rowH + legendH;
  return {
    count,
    rankW,
    rankTeamGap,
    teamAliveGap,
    teamBoxW,
    logoSlotW,
    flagSlotW,
    mediaW,
    aliveW,
    ptsW,
    showLogo,
    showFlag,
    logoFlagSlideshow,
    showTeam,
    showAlive,
    showPts,
    showTotalElm,
    showMatchElm,
    showLegend,
    showLiveBox,
    matchElmW,
    totalElmW,
    elmW,
    tblW,
    tblLeft,
    rowH,
    hdrH,
    legendH,
    liveBoxW,
    liveBoxH,
    liveBoxGap,
    liveBoxTop,
    hdrTop,
    rowsTop,
    rowsBot,
    totalH,
  };
}

const loadedGoogleFonts = new Set();
const loadedCustomFonts = new Map();

export const OVERLAY_FONT_PRESETS = [
  { id: 'default', label: 'Default Condensed (PMGC)' },
  { id: 'Barlow Condensed', label: 'Barlow Condensed' },
  { id: 'Teko', label: 'Teko (Tinggi • Padat)' },
  { id: 'Rajdhani', label: 'Rajdhani (Esports)' },
  { id: 'Chakra Petch', label: 'Chakra Petch (Cyber)' },
  { id: 'Oswald', label: 'Oswald (Broadcast)' },
  { id: 'Bebas Neue', label: 'Bebas Neue (All Caps)' },
  { id: 'Russo One', label: 'Russo One (Tebal)' },
  { id: 'Geist', label: 'Geist (Moden)' },
  { id: 'Impact', label: 'Impact' },
];

const MASTER_GOOGLE_FONT_QUERIES = {
  'Barlow Condensed': 'Barlow+Condensed:wght@600;700;800',
  Teko: 'Teko:wght@500;600;700',
  Rajdhani: 'Rajdhani:wght@600;700',
  'Chakra Petch': 'Chakra+Petch:wght@600;700',
  Oswald: 'Oswald:wght@500;600;700',
  'Bebas Neue': 'Bebas+Neue',
  'Russo One': 'Russo+One',
};

function hashFontKey(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Resolve and inject a CSS font-family stack for a preset key or custom uploaded font URL.
 */
export function resolveFontFamilyByName(fontKey, customUrl = '') {
  const defaultStack =
    '"Bahnschrift Condensed", "DIN Condensed", "Barlow Condensed", "Arial Narrow", "Geist", sans-serif';
  const rawKey = String(fontKey || 'default').trim();
  const safeCustomUrl = String(customUrl || '').trim();

  if (typeof document !== 'undefined') {
    const query = MASTER_GOOGLE_FONT_QUERIES[rawKey];
    if (query && !loadedGoogleFonts.has(rawKey)) {
      loadedGoogleFonts.add(rawKey);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.crossOrigin = 'anonymous';
      link.href = `https://fonts.googleapis.com/css2?family=${query}&display=swap`;
      document.head.appendChild(link);
    }

    if (rawKey === 'custom' && safeCustomUrl) {
      let entry = loadedCustomFonts.get(safeCustomUrl);
      if (!entry) {
        const familyName = `MasterCustom_${hashFontKey(safeCustomUrl)}`;
        entry = { familyName, ready: false };
        loadedCustomFonts.set(safeCustomUrl, entry);
        const safeUrl = safeCustomUrl.replace(/"/g, '%22');
        if (!document.querySelector(`style[data-master-custom-font="${familyName}"]`)) {
          const styleEl = document.createElement('style');
          styleEl.setAttribute('data-master-custom-font', familyName);
          styleEl.textContent = `@font-face { font-family: "${familyName}"; src: url("${safeUrl}"); font-weight: 100 900; font-display: swap; }`;
          document.head.appendChild(styleEl);
        }
        if (typeof FontFace !== 'undefined') {
          try {
            const face = new FontFace(familyName, `url("${safeUrl}")`);
            face
              .load()
              .then((loaded) => {
                document.fonts.add(loaded);
                entry.ready = true;
              })
              .catch(() => {});
          } catch {
            // Ignore invalid FontFace load and keep fallback font
          }
        }
      }
      if (entry.ready) {
        return `"${entry.familyName}", ${defaultStack}`;
      }
      return defaultStack;
    }
  }

  if (!rawKey || rawKey === 'default' || rawKey === 'custom') {
    return defaultStack;
  }
  const safeFamily = rawKey.replace(/["\\;{}]/g, '').trim();
  return safeFamily ? `"${safeFamily}", ${defaultStack}` : defaultStack;
}

export function resolveMasterFontFamily(st) {
  return resolveFontFamilyByName(st?.ingameFontFamily, st?.ingameCustomFontUrl);
}

function resolveOpacityVal(val, fallback) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? clamp(n, 0, 1) : fallback;
}

const normalizedLogoCache = new WeakMap();

/**
 * Trim transparent padding and normalize logos with solid square backgrounds
 * so non-square uploads fill the logo box evenly without stretching or clipping.
 */
function getNormalizedLogoDrawable(logoImg) {
  if (!logoImg || !logoImg.naturalWidth || !logoImg.naturalHeight) return logoImg;
  const cached = normalizedLogoCache.get(logoImg);
  if (cached) return cached;

  try {
    const sampleSize = 96;
    const nw = logoImg.naturalWidth;
    const nh = logoImg.naturalHeight;
    const probe = document.createElement('canvas');
    probe.width = sampleSize;
    probe.height = sampleSize;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (!pctx) return logoImg;
    pctx.drawImage(logoImg, 0, 0, sampleSize, sampleSize);
    const { data } = pctx.getImageData(0, 0, sampleSize, sampleSize);

    let minX = sampleSize;
    let minY = sampleSize;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < sampleSize; y++) {
      for (let x = 0; x < sampleSize; x++) {
        const a = data[(y * sampleSize + x) * 4 + 3];
        if (a > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      normalizedLogoCache.set(logoImg, logoImg);
      return logoImg;
    }

    const sx = Math.max(0, Math.floor((minX / sampleSize) * nw));
    const sy = Math.max(0, Math.floor((minY / sampleSize) * nh));
    const sw = Math.max(1, Math.min(nw - sx, Math.ceil(((maxX + 1) / sampleSize) * nw) - sx));
    const sh = Math.max(1, Math.min(nh - sy, Math.ceil(((maxY + 1) / sampleSize) * nh) - sy));

    const outSize = 128;
    const pad = Math.round(outSize * 0.04); // Uniform 92% optical fill across all teams (zero clipping)
    const avail = outSize - pad * 2;
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const octx = out.getContext('2d');
    if (!octx) return logoImg;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';

    const fitScale = Math.min(avail / Math.max(1, sw), avail / Math.max(1, sh));
    const dw = sw * fitScale;
    const dh = sh * fitScale;
    octx.drawImage(logoImg, sx, sy, sw, sh, (outSize - dw) / 2, (outSize - dh) / 2, dw, dh);

    normalizedLogoCache.set(logoImg, out);
    return out;
  } catch {
    normalizedLogoCache.set(logoImg, logoImg);
    return logoImg;
  }
}

/** Compute shared Side Ranking (Master 1 HUD) colors, opacities, typography, dividers & column sizing. */
export function getMaster1HudStyle(st = {}, rowCount = 19) {
  const accentFill = resolveHexColor(st.ingameAccentColor, '#250B3B');
  const [ar, ag, ab] = parseMasterAccentRgb(accentFill);
  const defaultStatsHex = rgbToHex(ar * 0.72 + 8, ag * 0.72 + 8, ab * 0.72 + 12);

  const rankBgRgb = parseMasterAccentRgb(resolveHexColor(st.ingameRankBgColor, accentFill));
  const teamBgRgb = parseMasterAccentRgb(resolveHexColor(st.ingameTeamBgColor, '#0B0D12'));
  const elmBgRgb = parseMasterAccentRgb(resolveHexColor(st.ingameElmBgColor, defaultStatsHex));
  const ptsBgRgb = parseMasterAccentRgb(resolveHexColor(st.ingamePtsBgColor, defaultStatsHex));
  const hdrRankRgb = parseMasterAccentRgb(resolveHexColor(st.ingameHeaderRankBgColor, '#090B10'));
  const hdrTeamRgb = parseMasterAccentRgb(resolveHexColor(st.ingameHeaderTeamBgColor, '#090B10'));
  const hdrElmRgb = parseMasterAccentRgb(resolveHexColor(st.ingameHeaderElmBgColor, '#090B10'));
  const hdrPtsRgb = parseMasterAccentRgb(resolveHexColor(st.ingameHeaderPtsBgColor, '#090B10'));

  const bgOpacity = resolveOpacityVal(st.ingameBgOpacity, 0.78);
  const hdrAlpha = resolveOpacityVal(
    st.ingameHeaderBgOpacity,
    bgOpacity > 0.04 ? Math.min(1, bgOpacity + 0.14) : bgOpacity
  );
  const rankAlpha = resolveOpacityVal(
    st.ingameRankBgOpacity,
    bgOpacity > 0.04 ? Math.min(1, bgOpacity + 0.16) : bgOpacity
  );
  const teamAlpha = resolveOpacityVal(st.ingameTeamBgOpacity, bgOpacity);
  const elmAlpha = resolveOpacityVal(
    st.ingameElmBgOpacity,
    bgOpacity > 0.04 ? Math.min(1, bgOpacity * 1.04) : bgOpacity
  );
  const ptsAlpha = resolveOpacityVal(
    st.ingamePtsBgOpacity,
    bgOpacity > 0.04 ? Math.min(1, bgOpacity * 1.04) : bgOpacity
  );

  const rawDividerPx = st.ingameDividerPx;
  const dividerPx =
    rawDividerPx !== null && rawDividerPx !== undefined && rawDividerPx !== '' && Number.isFinite(Number(rawDividerPx))
      ? clamp(Number(rawDividerPx), 0, 6)
      : 1;
  const dividerOpacity = resolveOpacityVal(st.ingameDividerOpacity, 0.11);
  const resolveAlign = (val, fallback) =>
    val === 'left' || val === 'center' || val === 'right' ? val : fallback;
  const rgba = (rgb, a) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
  const dimRgba = (rgb, scale, a) =>
    `rgba(${Math.round(rgb[0] * scale)}, ${Math.round(rgb[1] * scale)}, ${Math.round(rgb[2] * scale)}, ${a})`;

  return {
    fontFamily: resolveMasterFontFamily(st),
    showLogo: st.ingameShowLogo !== false,
    layout: getMaster1HudLayout(st, rowCount),
    dividerPx,
    dividerOpacity,
    text: {
      hdr: resolveHexColor(st.ingameHeaderTextColor, '#FFFFFF'),
      hasExplicitHdr: Boolean(st.ingameHeaderTextColor),
      rank: resolveHexColor(st.ingameRankTextColor, '#FFFFFF'),
      team: resolveHexColor(st.ingameTeamTextColor, '#FFFFFF'),
      elm: resolveHexColor(st.ingameElmTextColor, '#FFFFFF'),
      pts: resolveHexColor(st.ingamePtsTextColor, '#FFFFFF'),
    },
    align: {
      rank: resolveAlign(st.ingameRankTextAlign, 'center'),
      team: resolveAlign(st.ingameTeamTextAlign, 'left'),
      headerTeam: resolveAlign(
        st.ingameHeaderTeamAlign,
        st.ingameShowLogo !== false || Boolean(st.ingameShowFlag)
          ? 'center'
          : resolveAlign(st.ingameTeamTextAlign, 'left')
      ),
      elm: resolveAlign(st.ingameElmTextAlign, 'center'),
      pts: resolveAlign(st.ingamePtsTextAlign, 'center'),
    },
    rgb: {
      rankBg: rankBgRgb,
      teamBg: teamBgRgb,
      elmBg: elmBgRgb,
      ptsBg: ptsBgRgb,
      hdrRank: hdrRankRgb,
      hdrTeam: hdrTeamRgb,
      hdrElm: hdrElmRgb,
      hdrPts: hdrPtsRgb,
    },
    alpha: {
      hdr: hdrAlpha,
      rank: rankAlpha,
      team: teamAlpha,
      elm: elmAlpha,
      pts: ptsAlpha,
    },
    css: {
      hdrRank: rgba(hdrRankRgb, Math.max(0.25, hdrAlpha)),
      hdrTeam: rgba(hdrTeamRgb, Math.max(0.25, hdrAlpha)),
      hdrElm: rgba(hdrElmRgb, Math.max(0.25, hdrAlpha)),
      hdrPts: rgba(hdrPtsRgb, Math.max(0.25, hdrAlpha)),
      rankBg: rgba(rankBgRgb, Math.max(0.2, rankAlpha)),
      rankBgDim: dimRgba(rankBgRgb, 0.45, Math.max(0.2, rankAlpha)),
      teamBg: rgba(teamBgRgb, Math.max(0.2, teamAlpha)),
      teamBgDim: dimRgba(teamBgRgb, 0.55, Math.max(0.28, Math.min(1, teamAlpha + 0.08))),
      elmBg: rgba(elmBgRgb, Math.max(0.2, elmAlpha)),
      elmBgDim: dimRgba(elmBgRgb, 0.45, Math.max(0.25, Math.min(1, elmAlpha + 0.06))),
      ptsBg: rgba(ptsBgRgb, Math.max(0.2, ptsAlpha)),
      ptsBgDim: dimRgba(ptsBgRgb, 0.45, Math.max(0.25, Math.min(1, ptsAlpha + 0.06))),
      divider: `rgba(255, 255, 255, ${dividerOpacity})`,
    },
  };
}

function renderMaster1InGameStandingsHud(ctx, config, src = {}) {
  const st = config?.standings || {};
  const allSorted = computeStandingsSorted(st);
  const rows = allSorted.slice(0, 22);
  const count = Math.max(1, rows.length);
  const { fx, now } = getStandingsMotionState(ctx, rows);
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, -60, 160) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 50, -60, 160) / 100);
  const scale = clamp(src?.scale ?? 1, 0.25, 2.5);
  const opacity = clamp(src?.opacity ?? 1, 0.05, 1);

  const hudStyle = getMaster1HudStyle(st, count);
  const [rankBgR, rankBgG, rankBgB] = hudStyle.rgb.rankBg;
  const [teamBgR, teamBgG, teamBgB] = hudStyle.rgb.teamBg;
  const [elmBgR, elmBgG, elmBgB] = hudStyle.rgb.elmBg;
  const [ptsBgR, ptsBgG, ptsBgB] = hudStyle.rgb.ptsBg;
  const [hdrRankR, hdrRankG, hdrRankB] = hudStyle.rgb.hdrRank;
  const [hdrTeamR, hdrTeamG, hdrTeamB] = hudStyle.rgb.hdrTeam;
  const [hdrElmR, hdrElmG, hdrElmB] = hudStyle.rgb.hdrElm;
  const [hdrPtsR, hdrPtsG, hdrPtsB] = hudStyle.rgb.hdrPts;
  const hdrTextColor = hudStyle.text.hdr;
  const rankTextColor = hudStyle.text.rank;
  const teamTextColor = hudStyle.text.team;
  const elmTextColor = hudStyle.text.elm;
  const ptsTextColor = hudStyle.text.pts;
  const showLogo = hudStyle.showLogo;
  const hdrAlpha = hudStyle.alpha.hdr;
  const rankAlpha = hudStyle.alpha.rank;
  const teamAlpha = hudStyle.alpha.team;
  const elmAlpha = hudStyle.alpha.elm;
  const ptsAlpha = hudStyle.alpha.pts;
  const { dividerPx, dividerOpacity, fontFamily } = hudStyle;
  const {
    rankW,
    rankTeamGap,
    teamAliveGap,
    teamBoxW,
    logoSlotW,
    flagSlotW,
    mediaW,
    aliveW,
    ptsW,
    showLogo: layoutShowLogo,
    showFlag,
    logoFlagSlideshow,
    showTeam,
    showAlive,
    showPts,
    showTotalElm,
    showMatchElm,
    showLegend,
    showLiveBox,
    matchElmW,
    totalElmW,
    tblW,
    tblLeft,
    rowH,
    hdrH,
    legendH,
    liveBoxW,
    liveBoxH,
    liveBoxTop,
    hdrTop,
    rowsTop,
    rowsBot,
  } = hudStyle.layout;
  const effectiveShowLogo = showLogo && layoutShowLogo;
  const aliveBarHex = resolveHexColor(st.ingameAliveBarColor, '#38BDF8');
  const [abR, abG, abB] = parseMasterAccentRgb(aliveBarHex);

  // Column order: RANK | [gap] [Flag] [Logo] [Tag] [gap] | ALIVE | [M.ELM] | [T.ELM] | PTS
  const teamX = tblLeft + rankW;
  const mediaStartX = teamX + rankTeamGap;
  const teamColX = mediaStartX + (logoFlagSlideshow ? mediaW : flagSlotW + logoSlotW);
  const teamRightPad = showAlive ? teamAliveGap : 6;
  const teamColW = showTeam ? Math.max(24, teamBoxW - (teamColX - teamX) - teamRightPad) : 0;
  const aliveX = teamX + teamBoxW;
  const matchElmX = aliveX + aliveW;
  const totalElmX = matchElmX + matchElmW;
  const ptsX = totalElmX + totalElmW;

  // Slideshow cross-fade between Team Logo and Country Flag (driven by frame clock, zero timers)
  const slideIntervalMs = clamp(Number(st.ingameLogoFlagIntervalSec) || 4, 2, 10) * 1000;
  const slideFadeMs = Math.min(450, slideIntervalMs * 0.22);
  let slideLogoAlpha = 1;
  let slideFlagAlpha = 1;
  if (logoFlagSlideshow) {
    const cyclePos = now % (slideIntervalMs * 2);
    if (cyclePos < slideIntervalMs - slideFadeMs) {
      slideLogoAlpha = 1;
      slideFlagAlpha = 0;
    } else if (cyclePos < slideIntervalMs) {
      const t = (cyclePos - (slideIntervalMs - slideFadeMs)) / slideFadeMs;
      slideLogoAlpha = 1 - t;
      slideFlagAlpha = t;
    } else if (cyclePos < slideIntervalMs * 2 - slideFadeMs) {
      slideLogoAlpha = 0;
      slideFlagAlpha = 1;
    } else {
      const t = (cyclePos - (slideIntervalMs * 2 - slideFadeMs)) / slideFadeMs;
      slideLogoAlpha = t;
      slideFlagAlpha = 1 - t;
    }
  }

  const resolveFontPx = (val, min, max, autoPx) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= min ? clamp(Math.round(n), min, max) : autoPx;
  };
  const headerFontPx = resolveFontPx(st.ingameHeaderFontPx, 8, 24, clamp(Math.round(hdrH * 0.48), 10, 15));
  const rankFontPx = resolveFontPx(st.ingameRankFontPx, 8, 28, clamp(Math.round(rowH * 0.43), 11, 20));
  const teamFontPx = resolveFontPx(st.ingameTeamFontPx, 8, 28, clamp(Math.round(rowH * 0.44), 11, 21));
  const elmFontPx = resolveFontPx(st.ingameElmFontPx, 8, 28, clamp(Math.round(rowH * 0.44), 11, 21));
  const ptsFontPx = resolveFontPx(st.ingamePtsFontPx, 8, 28, clamp(Math.round(rowH * 0.44), 11, 21));

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-STAGE_WIDTH / 2, -STAGE_HEIGHT / 2);

  // Snap cell boundaries to integer device pixels so adjacent translucent boxes
  // never produce subpixel anti-aliased vertical seams on 1440p or moved stages.
  const mat = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const canSnapDev = Boolean(mat && mat.b === 0 && mat.c === 0);
  const fillSnappedRect = (lx, ly, lw, lh, lockH = false) => {
    if (!canSnapDev) {
      ctx.fillRect(lx, ly, lw, lh);
      return;
    }
    const dx = Math.round(lx * mat.a + mat.e);
    const dy = Math.round(ly * mat.d + mat.f);
    const dx2 = Math.round((lx + lw) * mat.a + mat.e);
    const dh = lockH
      ? Math.max(1, Math.round(lh * mat.d))
      : Math.max(0, Math.round((ly + lh) * mat.d + mat.f) - dy);
    if (dx2 <= dx || dh <= 0) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillRect(dx, dy, dx2 - dx, dh);
    ctx.restore();
  };

  // LIVE BOX banner attached flush above the RANK | TEAM | ALIVE | ELIMS | PTS header bar
  if (showLiveBox && liveBoxH > 0 && liveBoxW > 0) {
    const lbX = tblLeft + tblW - liveBoxW;
    const lbY = liveBoxTop;
    const lbMode = st?.ingameLiveBoxColorMode === 'solid' ? 'solid' : 'gradient';
    const lbColor1 = resolveHexColor(st?.ingameLiveBoxBgColor, '#112A52');
    const lbColor2 = resolveHexColor(st?.ingameLiveBoxBgColor2, '#09172E');
    const [lbR1, lbG1, lbB1] = parseMasterAccentRgb(lbColor1);
    const [lbR2, lbG2, lbB2] = parseMasterAccentRgb(lbColor2);
    const lbAlpha = resolveOpacityVal(st?.ingameLiveBoxOpacity, 0.95);
    const lbAngleDeg = clamp(
      Number.isFinite(Number(st?.ingameLiveBoxGradAngle)) ? Number(st.ingameLiveBoxGradAngle) : 180,
      0,
      360
    );
    const lbRadius = clamp(
      Number.isFinite(Number(st?.ingameLiveBoxRadius)) ? Math.round(Number(st.ingameLiveBoxRadius)) : 0,
      0,
      Math.min(40, Math.floor(liveBoxH / 2), Math.floor(liveBoxW / 2))
    );
    const lbBorderPx = clamp(
      Number.isFinite(Number(st?.ingameLiveBoxBorderPx)) ? Number(st.ingameLiveBoxBorderPx) : 0,
      0,
      6
    );
    const lbBorderHex = resolveHexColor(st?.ingameLiveBoxBorderColor, '#38BDF8');

    const drawLbPath = (x, y, w, h, r) => {
      ctx.beginPath();
      if (r > 0) {
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
      } else {
        ctx.rect(x, y, w, h);
      }
      ctx.closePath();
    };

    const paintLiveBox = (x, y, w, h, r, strokeW) => {
      if (lbAlpha > 0.01) {
        if (lbMode === 'gradient') {
          const rad = ((lbAngleDeg - 90) * Math.PI) / 180;
          const cxB = x + w / 2;
          const cyB = y + h / 2;
          const halfLen = (Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * h) / 2;
          const gx0 = cxB - Math.cos(rad) * halfLen;
          const gy0 = cyB - Math.sin(rad) * halfLen;
          const gx1 = cxB + Math.cos(rad) * halfLen;
          const gy1 = cyB + Math.sin(rad) * halfLen;
          const grad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
          grad.addColorStop(0, `rgba(${lbR1}, ${lbG1}, ${lbB1}, ${lbAlpha})`);
          grad.addColorStop(1, `rgba(${lbR2}, ${lbG2}, ${lbB2}, ${lbAlpha})`);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = `rgba(${lbR1}, ${lbG1}, ${lbB1}, ${lbAlpha})`;
        }
        drawLbPath(x, y, w, h, r);
        ctx.fill();
      }
      if (strokeW > 0.05) {
        const [brR, brG, brB] = parseMasterAccentRgb(lbBorderHex);
        ctx.strokeStyle = `rgba(${brR}, ${brG}, ${brB}, ${Math.min(1, Math.max(0.25, lbAlpha))})`;
        ctx.lineWidth = strokeW;
        drawLbPath(x + strokeW / 2, y + strokeW / 2, Math.max(0, w - strokeW), Math.max(0, h - strokeW), Math.max(0, r - strokeW / 2));
        ctx.stroke();
      }
    };

    if (canSnapDev) {
      const dx1 = Math.round(lbX * mat.a + mat.e);
      const dy1 = Math.round(lbY * mat.d + mat.f);
      const dx2 = Math.round((lbX + liveBoxW) * mat.a + mat.e);
      const dy2 = Math.round((lbY + liveBoxH) * mat.d + mat.f);
      const dw = Math.max(0, dx2 - dx1);
      const dh = Math.max(0, dy2 - dy1);
      if (dw > 0 && dh > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        paintLiveBox(dx1, dy1, dw, dh, lbRadius * mat.a, lbBorderPx * mat.a);
        ctx.restore();
      }
    } else {
      paintLiveBox(lbX, lbY, liveBoxW, liveBoxH, lbRadius, lbBorderPx);
    }
  }

  // Header bar (RANK | TEAM | ALIVE | [M.ELM] | [T.ELM] | PTS)
  if (hdrAlpha > 0.01) {
    ctx.fillStyle = `rgba(${hdrRankR}, ${hdrRankG}, ${hdrRankB}, ${hdrAlpha})`;
    fillSnappedRect(tblLeft, hdrTop, rankW, hdrH);
    if (teamBoxW > 0) {
      ctx.fillStyle = `rgba(${hdrTeamR}, ${hdrTeamG}, ${hdrTeamB}, ${hdrAlpha})`;
      fillSnappedRect(teamX, hdrTop, teamBoxW, hdrH);
    }
    if (showAlive) {
      ctx.fillStyle = `rgba(${hdrTeamR}, ${hdrTeamG}, ${hdrTeamB}, ${hdrAlpha})`;
      fillSnappedRect(aliveX, hdrTop, aliveW, hdrH);
    }
    if (showPts) {
      ctx.fillStyle = `rgba(${hdrPtsR}, ${hdrPtsG}, ${hdrPtsB}, ${hdrAlpha})`;
      fillSnappedRect(ptsX, hdrTop, ptsW, hdrH);
    }
    if (showMatchElm) {
      ctx.fillStyle = `rgba(${hdrElmR}, ${hdrElmG}, ${hdrElmB}, ${hdrAlpha})`;
      fillSnappedRect(matchElmX, hdrTop, matchElmW, hdrH);
    }
    if (showTotalElm) {
      ctx.fillStyle = `rgba(${hdrElmR}, ${hdrElmG}, ${hdrElmB}, ${hdrAlpha})`;
      fillSnappedRect(totalElmX, hdrTop, totalElmW, hdrH);
    }
  }

  const resolveAlign = (val, fallback) =>
    val === 'left' || val === 'center' || val === 'right' ? val : fallback;
  const alignedTextPos = (boxX, boxW, align, padL = 6, padR = 6) => {
    const usableW = Math.max(16, boxW - padL - padR);
    if (align === 'left') return { x: boxX + padL, maxW: usableW, align: 'left' };
    if (align === 'right') return { x: boxX + boxW - padR, maxW: usableW, align: 'right' };
    return { x: boxX + boxW / 2, maxW: usableW, align: 'center' };
  };
  const teamPadLeft = effectiveShowLogo || showFlag ? 6 : 2;
  const elmAlign = resolveAlign(st.ingameElmTextAlign, 'center');
  const rankPos = alignedTextPos(tblLeft, rankW, resolveAlign(st.ingameRankTextAlign, 'center'), 4, 4);
  const teamPos = showTeam
    ? alignedTextPos(teamColX, teamColW, resolveAlign(st.ingameTeamTextAlign, 'left'), teamPadLeft, 2)
    : null;
  const alivePos = showAlive ? alignedTextPos(aliveX, aliveW, 'center', 2, 2) : null;
  const ptsPos = showPts ? alignedTextPos(ptsX, ptsW, resolveAlign(st.ingamePtsTextAlign, 'center'), 6, 6) : null;
  const matchElmPos = showMatchElm ? alignedTextPos(matchElmX, matchElmW, elmAlign, 4, 4) : null;
  const totalElmPos = showTotalElm ? alignedTextPos(totalElmX, totalElmW, elmAlign, 4, 4) : null;

  ctx.save();
  ctx.fillStyle = st.ingameHeaderTextColor ? hdrTextColor : 'rgba(255, 255, 255, 0.92)';
  ctx.shadowColor = isDarkHexColor(hdrTextColor) ? 'transparent' : 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = isDarkHexColor(hdrTextColor) ? 0 : 4;
  ctx.font = `700 ${headerFontPx}px ${fontFamily}`;
  ctx.textBaseline = 'middle';
  const hdrMidY = hdrTop + hdrH / 2;
  ctx.textAlign = rankPos.align;
  ctx.fillText('RANK', rankPos.x, hdrMidY, rankPos.maxW);
  if (teamBoxW > 0) {
    const defaultHdrTeamAlign =
      effectiveShowLogo || showFlag ? 'center' : resolveAlign(st.ingameTeamTextAlign, 'left');
    const hdrTeamAlign = resolveAlign(st.ingameHeaderTeamAlign, defaultHdrTeamAlign);
    const hdrContentW = Math.max(24, teamBoxW - rankTeamGap - (showAlive ? teamAliveGap : 0));
    const teamHdrPos = alignedTextPos(teamX + rankTeamGap, hdrContentW, hdrTeamAlign, 4, 4);
    ctx.textAlign = teamHdrPos.align;
    ctx.fillText('TEAM', teamHdrPos.x, hdrMidY, teamHdrPos.maxW);
  }
  if (alivePos) {
    ctx.textAlign = alivePos.align;
    ctx.fillText('ALIVE', alivePos.x, hdrMidY, alivePos.maxW);
  }
  if (ptsPos) {
    ctx.textAlign = ptsPos.align;
    ctx.fillText('PTS', ptsPos.x, hdrMidY, ptsPos.maxW);
  }
  if (matchElmPos) {
    ctx.textAlign = matchElmPos.align;
    ctx.fillText(showTotalElm ? 'M.ELM' : 'ELIMS', matchElmPos.x, hdrMidY, matchElmPos.maxW);
  }
  if (totalElmPos) {
    ctx.textAlign = totalElmPos.align;
    ctx.fillText(showMatchElm ? 'T.ELM' : 'ELIMS', totalElmPos.x, hdrMidY, totalElmPos.maxW);
  }
  ctx.restore();

  // Clip sliding rows cleanly within table body on exact snapped device pixels
  // so Row 1 / Row N never get shaved by subpixel AA against the header or ALIVE/DEAD legend bar.
  ctx.save();
  ctx.beginPath();
  if (canSnapDev) {
    const cx1 = Math.round(tblLeft * mat.a + mat.e);
    const cy1 = Math.round(rowsTop * mat.d + mat.f);
    const cx2 = Math.round((tblLeft + tblW) * mat.a + mat.e);
    const cy2 = Math.round(rowsBot * mat.d + mat.f);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.rect(cx1, cy1, Math.max(0, cx2 - cx1), Math.max(0, cy2 - cy1));
    ctx.clip();
    ctx.setTransform(mat.a, mat.b, mat.c, mat.d, mat.e, mat.f);
  } else {
    ctx.rect(tblLeft, rowsTop, tblW, rowsBot - rowsTop);
    ctx.clip();
  }

  const rankFont = `700 ${rankFontPx}px ${fontFamily}`;
  const teamFont = `700 ${teamFontPx}px ${fontFamily}`;
  const elmFont = `700 ${elmFontPx}px ${fontFamily}`;
  const ptsFont = `700 ${ptsFontPx}px ${fontFamily}`;

  const paintItems = rows.map((row, i) => {
    const motion = fx.get(row.id);
    const targetTop = rowsTop + i * rowH;
    let rowTop = targetTop;
    let isSliding = false;
    let isRising = false;

    if (motion) {
      const slideT = clamp((now - motion.changedAt) / RANK_SLIDE_DURATION_MS);
      if (slideT < 1 && Math.abs(motion.fromIdx - i) > 0.01) {
        const fromIdx = Math.max(0, Math.min(rows.length - 1, motion.fromIdx));
        const fromTop = rowsTop + fromIdx * rowH;
        rowTop = fromTop + (targetTop - fromTop) * easeOutCubic(slideT);
        isSliding = true;
        isRising = motion.fromIdx > i;
      }
    }
    return { i, row, motion, rowTop, isSliding, isRising };
  });

  // Two-pass Z-order: draw static/falling rows first so climbing teams glide cleanly on top
  paintItems.sort((a, b) => Number(a.isRising) - Number(b.isRising) || a.i - b.i);

  for (const { i, row, motion, rowTop, isSliding, isRising } of paintItems) {
    const ry = rowTop + rowH / 2 + 0.5;
    const isDimmedFinal = Boolean(row.eliminated);

    if (isRising) {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.fillRect(tblLeft, rowTop + 2, tblW, rowH + 2);
      ctx.restore();
    }

    const paintRowPass = (isDimmed, forcedAliveCount = null) => {
      // 1. Left Rank Strip
      if (rankAlpha > 0.01) {
        ctx.fillStyle = isDimmed
          ? `rgba(${Math.round(rankBgR * 0.45)}, ${Math.round(rankBgG * 0.45)}, ${Math.round(rankBgB * 0.45)}, ${rankAlpha})`
          : `rgba(${rankBgR}, ${rankBgG}, ${rankBgB}, ${rankAlpha})`;
        fillSnappedRect(tblLeft, rowTop, rankW, rowH, isSliding);
      }

      // 2. Center [Flag] + [Logo] + Team Name Box & 2b. ALIVE box
      if (teamAlpha > 0.01) {
        ctx.fillStyle = isDimmed
          ? `rgba(${Math.round(teamBgR * 0.55)}, ${Math.round(teamBgG * 0.55)}, ${Math.round(teamBgB * 0.55)}, ${Math.min(1, teamAlpha + 0.08)})`
          : `rgba(${teamBgR}, ${teamBgG}, ${teamBgB}, ${teamAlpha})`;
        if (teamBoxW > 0) fillSnappedRect(teamX, rowTop, teamBoxW, rowH, isSliding);
        if (showAlive) fillSnappedRect(aliveX, rowTop, aliveW, rowH, isSliding);
      }

      // 3. ELM Box(es): Current Match &/or Total Tournament (before PTS)
      if (elmAlpha > 0.01 && (showMatchElm || showTotalElm)) {
        ctx.fillStyle = isDimmed
          ? `rgba(${Math.round(elmBgR * 0.45)}, ${Math.round(elmBgG * 0.45)}, ${Math.round(elmBgB * 0.45)}, ${Math.min(1, elmAlpha + 0.06)})`
          : `rgba(${elmBgR}, ${elmBgG}, ${elmBgB}, ${elmAlpha})`;
        if (showMatchElm) fillSnappedRect(matchElmX, rowTop, matchElmW, rowH, isSliding);
        if (showTotalElm) fillSnappedRect(totalElmX, rowTop, totalElmW, rowH, isSliding);
      }

      // 4. PTS Box (last column)
      if (ptsAlpha > 0.01 && showPts) {
        ctx.fillStyle = isDimmed
          ? `rgba(${Math.round(ptsBgR * 0.45)}, ${Math.round(ptsBgG * 0.45)}, ${Math.round(ptsBgB * 0.45)}, ${Math.min(1, ptsAlpha + 0.06)})`
          : `rgba(${ptsBgR}, ${ptsBgG}, ${ptsBgB}, ${ptsAlpha})`;
        fillSnappedRect(ptsX, rowTop, ptsW, rowH, isSliding);
      }

      // Subtle crisp horizontal hairline border (dims in lockstep with PMGC wipe)
      if (
        Math.max(rankAlpha, teamAlpha, elmAlpha, ptsAlpha) > 0.04 &&
        dividerPx > 0.05 &&
        dividerOpacity > 0.005
      ) {
        ctx.fillStyle = `rgba(255, 255, 255, ${isDimmed ? dividerOpacity * 0.35 : dividerOpacity})`;
        ctx.fillRect(tblLeft, rowTop + rowH - dividerPx, tblW, dividerPx);
      }

      ctx.save();
      ctx.textBaseline = 'middle';
      const textShadowBlur = Math.min(rankAlpha, teamAlpha, elmAlpha, ptsAlpha) < 0.35 ? 6 : 3;

      // Rank digit (1..N)
      ctx.textAlign = rankPos.align;
      ctx.shadowColor = isDarkHexColor(rankTextColor) ? 'transparent' : 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = isDarkHexColor(rankTextColor) ? 0 : textShadowBlur;
      ctx.fillStyle = isDimmed ? 'rgba(212, 212, 216, 0.45)' : rankTextColor;
      ctx.font = rankFont;
      ctx.fillText(String(i + 1), rankPos.x, ry, rankPos.maxW);

      // Country Flag Emoji + Code & Optional Team Logo (side-by-side or cross-fade slideshow)
      {
        const flagEmoji = String(row.countryFlag || '').trim();
        const flagCode = String(row.countryCode || '').trim().toUpperCase();
        const hasFlag = showFlag && Boolean(flagEmoji || flagCode);
        const logoImg = effectiveShowLogo && row.logoUrl ? getCachedImage(row.logoUrl) : null;
        const hasLogo = Boolean(logoImg);
        const rowAlphaDim = isDimmed ? 0.45 : 1;

        const flagDrawAlpha = logoFlagSlideshow ? (hasLogo ? slideFlagAlpha : 1) : 1;
        const logoDrawAlpha = logoFlagSlideshow ? (hasFlag ? slideLogoAlpha : 1) : 1;

        const flagBoxX = mediaStartX + 2;
        const flagBoxW = logoFlagSlideshow ? Math.max(20, mediaW - 4) : Math.max(20, flagSlotW - 4);
        const logoBoxCx = logoFlagSlideshow ? mediaStartX + mediaW / 2 : mediaStartX + flagSlotW + logoSlotW / 2;
        const logoBoxMax = logoFlagSlideshow ? mediaW - 4 : logoSlotW - 2;

        if (hasFlag && flagDrawAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = opacity * rowAlphaDim * flagDrawAlpha;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const fcx = flagBoxX + flagBoxW / 2;
          const flagSvgUrl = getCountryFlagDataUrl(flagCode, flagEmoji);
          const flagImg = flagSvgUrl ? getCachedImage(flagSvgUrl) : null;
          if (flagImg && flagCode) {
            const fw = Math.max(16, Math.min(22, flagBoxW - 4));
            const fh = Math.round((fw * 2) / 3);
            const fxPos = fcx - fw / 2;
            const fyPos = rowTop + Math.max(2, Math.round(rowH * 0.17));
            ctx.shadowBlur = 0;
            ctx.drawImage(flagImg, fxPos, fyPos, fw, fh);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(fxPos, fyPos, fw, fh);
            const codePx = Math.max(8, Math.min(10, Math.round(rowH * 0.25)));
            ctx.fillStyle = isDimmed ? 'rgba(161, 161, 170, 0.7)' : 'rgba(255, 255, 255, 0.94)';
            ctx.font = `700 ${codePx}px ${fontFamily}`;
            ctx.fillText(flagCode, fcx, rowTop + rowH * 0.8, flagBoxW);
          } else if (flagImg) {
            const fw = Math.max(18, Math.min(24, flagBoxW - 2));
            const fh = Math.round((fw * 2) / 3);
            const fxPos = fcx - fw / 2;
            const fyPos = ry - fh / 2;
            ctx.shadowBlur = 0;
            ctx.drawImage(flagImg, fxPos, fyPos, fw, fh);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(fxPos, fyPos, fw, fh);
          } else if (flagEmoji && flagCode) {
            const emojiPx = Math.max(12, Math.min(18, Math.round(rowH * 0.42)));
            const codePx = Math.max(8, Math.min(10, Math.round(rowH * 0.25)));
            ctx.shadowBlur = 0;
            ctx.font = `400 ${emojiPx}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
            ctx.fillText(flagEmoji, fcx, rowTop + rowH * 0.36, flagBoxW);
            ctx.fillStyle = isDimmed ? 'rgba(161, 161, 170, 0.7)' : 'rgba(255, 255, 255, 0.92)';
            ctx.font = `700 ${codePx}px ${fontFamily}`;
            ctx.fillText(flagCode, fcx, rowTop + rowH * 0.78, flagBoxW);
          } else if (flagEmoji) {
            const emojiPx = Math.max(14, Math.min(24, Math.round(rowH * 0.56)));
            ctx.shadowBlur = 0;
            ctx.font = `400 ${emojiPx}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
            ctx.fillText(flagEmoji, fcx, ry, flagBoxW);
          } else {
            const codePx = Math.max(9, Math.min(13, Math.round(rowH * 0.32)));
            ctx.fillStyle = isDimmed ? 'rgba(161, 161, 170, 0.7)' : 'rgba(255, 255, 255, 0.92)';
            ctx.font = `700 ${codePx}px ${fontFamily}`;
            ctx.fillText(flagCode, fcx, ry, flagBoxW);
          }
          ctx.restore();
        }

        if (hasLogo && logoDrawAlpha > 0.02) {
          const drawable = getNormalizedLogoDrawable(logoImg);
          const srcW = drawable.naturalWidth || drawable.width || 1;
          const srcH = drawable.naturalHeight || drawable.height || 1;
          const pad = 2;
          const box = Math.max(14, Math.min(logoBoxMax, rowH - pad * 2));
          const aspect = srcW / Math.max(1, srcH);
          const dw = aspect >= 1 ? box : box * aspect;
          const dh = aspect >= 1 ? box / aspect : box;
          ctx.save();
          ctx.globalAlpha = opacity * rowAlphaDim * logoDrawAlpha;
          ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
          ctx.shadowBlur = 4;
          ctx.drawImage(drawable, logoBoxCx - dw / 2, rowTop + (rowH - dh) / 2, dw, dh);
          ctx.restore();
        }
      }

      // Team Name (condensed PMGC style, supporting custom alignment & per-team font size)
      if (teamPos) {
        ctx.textAlign = teamPos.align;
        ctx.shadowColor = isDarkHexColor(teamTextColor) ? 'transparent' : 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = isDarkHexColor(teamTextColor) ? 0 : textShadowBlur;
        ctx.fillStyle = isDimmed ? 'rgba(161, 161, 170, 0.58)' : teamTextColor;
        ctx.font = row.tagFontPx >= 8 ? `700 ${clamp(row.tagFontPx, 8, 28)}px ${fontFamily}` : teamFont;
        ctx.fillText(
          String(row.teamTag || row.teamName || '').trim().toUpperCase(),
          teamPos.x,
          ry,
          teamPos.maxW
        );
      }

      // ALIVE 4 mini bars (Alive & Dead only — no knocked state)
      if (showAlive) {
        const rawBarW = Number(st.ingameAliveBarW);
        const rawBarH = Number(st.ingameAliveBarH);
        const barGap = 3;
        const autoBarW = Math.max(4, Math.min(7, Math.floor((aliveW - 14 - barGap * 3) / 4)));
        const autoBarH = Math.max(10, Math.min(17, Math.round(rowH * 0.44)));
        const maxFitBarW = Math.max(3, Math.floor((aliveW - 8 - barGap * 3) / 4));
        const barW =
          Number.isFinite(rawBarW) && rawBarW >= 4
            ? clamp(Math.round(rawBarW), 4, Math.max(4, Math.min(16, maxFitBarW)))
            : autoBarW;
        const barH =
          Number.isFinite(rawBarH) && rawBarH >= 6
            ? clamp(Math.round(rawBarH), 6, Math.max(6, Math.min(28, rowH - 4)))
            : autoBarH;
        const totalBarsW = barW * 4 + barGap * 3;
        const startBarX = aliveX + (aliveW - totalBarsW) / 2;
        const barY = rowTop + (rowH - barH) / 2;
        const aliveNum =
          forcedAliveCount !== null
            ? clamp(forcedAliveCount, 0, 4)
            : isDimmed
            ? 0
            : Number.isFinite(Number(row.aliveCount))
            ? clamp(Math.round(Number(row.aliveCount)), 0, 4)
            : Array.isArray(row.aliveMask)
            ? Math.max(0, Math.min(4, row.aliveMask.slice(0, 4).filter(Boolean).length))
            : 4;

        ctx.save();
        for (let b = 0; b < 4; b++) {
          const bx = startBarX + b * (barW + barGap);
          if (b < aliveNum) {
            ctx.fillStyle = aliveBarHex;
            ctx.shadowColor = `rgba(${abR}, ${abG}, ${abB}, 0.55)`;
            ctx.shadowBlur = 4;
          } else {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
            ctx.shadowBlur = 0;
            ctx.shadowColor = 'transparent';
          }
          ctx.fillRect(bx, barY, barW, barH);
        }
        ctx.restore();
      }

      // PTS (last column, after ELIMS)
      if (ptsPos) {
        ctx.textAlign = ptsPos.align;
        ctx.font = ptsFont;
        ctx.shadowColor = isDarkHexColor(ptsTextColor) ? 'transparent' : 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = isDarkHexColor(ptsTextColor) ? 0 : textShadowBlur;
        ctx.fillStyle = row.disqualified
          ? 'rgba(251, 113, 133, 0.92)'
          : isDimmed
          ? 'rgba(161, 161, 170, 0.58)'
          : ptsTextColor;
        ctx.fillText(row.disqualified ? 'DISQ' : padMasterStat(row.totalPts), ptsPos.x, ry, ptsPos.maxW);
      }

      // ELM (Current Match &/or Total Tournament)
      if (matchElmPos || totalElmPos) {
        ctx.font = elmFont;
        ctx.shadowColor = isDarkHexColor(elmTextColor) ? 'transparent' : 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = isDarkHexColor(elmTextColor) ? 0 : textShadowBlur;
        ctx.fillStyle = row.disqualified
          ? 'rgba(251, 113, 133, 0.78)'
          : isDimmed
          ? 'rgba(161, 161, 170, 0.58)'
          : elmTextColor;
        if (matchElmPos) {
          ctx.textAlign = matchElmPos.align;
          ctx.fillText(row.disqualified ? '-' : padMasterStat(row.matchKills), matchElmPos.x, ry, matchElmPos.maxW);
        }
        if (totalElmPos) {
          ctx.textAlign = totalElmPos.align;
          ctx.fillText(row.disqualified ? '-' : padMasterStat(row.kills), totalElmPos.x, ry, totalElmPos.maxW);
        }
      }
      ctx.restore();
    };

    // PMGC crisp linear left-to-right dimming wipe (~240ms) after optional rank slide settles
    const wipeDelay = motion?.elimSlideDelayMs || 0;
    const wipeElapsed = motion?.justEliminated ? now - motion.changedAt - wipeDelay : -1;
    const inElimWipe = Boolean(isDimmedFinal && motion?.justEliminated && wipeElapsed < ELIM_WIPE_DURATION_MS);

    if (inElimWipe) {
      const wipeT = wipeElapsed <= 0 ? 0 : clamp(wipeElapsed / ELIM_WIPE_DURATION_MS);
      const splitX = tblLeft + tblW * wipeT;
      if (wipeT > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(tblLeft, rowTop, Math.max(0, splitX - tblLeft), rowH);
        ctx.clip();
        paintRowPass(true, 0);
        ctx.restore();
      }
      if (wipeT < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, rowTop, Math.max(0, tblLeft + tblW - splitX), rowH);
        ctx.clip();
        paintRowPass(false, motion.preElimAliveCount || 1);
        ctx.restore();
      }
    } else {
      paintRowPass(isDimmedFinal, null);
      if (!isDimmedFinal && motion && (motion.ptsDelta || 0) > 0) {
        drawRankChangeGlow(ctx, tblLeft, rowTop, tblW, rowH, 0, motion, now);
      }
    }
  }

  ctx.restore();

  // Footer Legend: ALIVE & DEAD only (matching PMGC footer bar)
  if (showLegend && legendH > 0) {
    const hasCustomLegBg = Boolean(String(st?.ingameLegendBgColor || '').trim());
    const legBgHex = hasCustomLegBg
      ? resolveHexColor(st.ingameLegendBgColor, '#090B10')
      : rgbToHex(hdrTeamR, hdrTeamG, hdrTeamB);
    const [lgR, lgG, lgB] = parseMasterAccentRgb(legBgHex);
    const legAlpha = resolveOpacityVal(st?.ingameLegendBgOpacity, Math.max(0.75, hdrAlpha));
    const legBgIsDark = legAlpha < 0.35 ? true : isDarkHexColor(legBgHex);
    if (legAlpha > 0.01) {
      ctx.fillStyle = `rgba(${lgR}, ${lgG}, ${lgB}, ${legAlpha})`;
      fillSnappedRect(tblLeft, rowsBot, tblW, legendH);
    }
    const legMidY = rowsBot + legendH / 2 + 0.5;
    const rawLegFont = Number(st?.ingameLegendFontPx);
    const legFontPx =
      Number.isFinite(rawLegFont) && rawLegFont >= 8
        ? clamp(Math.round(rawLegFont), 8, 20)
        : Math.max(8, Math.min(11, Math.round(legendH * 0.5)));
    const sq = Math.max(6, Math.min(Math.max(8, legendH - 6), Math.round(legFontPx * 0.92)));
    ctx.save();
    ctx.font = `700 ${legFontPx}px ${fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const aliveLbl = 'ALIVE';
    const deadLbl = 'DEAD';
    const gapItem = 14;
    const gapSq = 5;
    const totalLegW = sq + gapSq + ctx.measureText(aliveLbl).width + gapItem + sq + gapSq + ctx.measureText(deadLbl).width;
    let lx = tblLeft + Math.max(8, (tblW - totalLegW) / 2);
    ctx.fillStyle = aliveBarHex;
    ctx.fillRect(lx, legMidY - sq / 2, sq, sq);
    lx += sq + gapSq;
    ctx.fillStyle = legBgIsDark ? 'rgba(255, 255, 255, 0.92)' : 'rgba(9, 9, 11, 0.94)';
    ctx.fillText(aliveLbl, lx, legMidY);
    lx += ctx.measureText(aliveLbl).width + gapItem;
    ctx.fillStyle = legBgIsDark ? 'rgba(148, 163, 184, 0.4)' : 'rgba(63, 63, 70, 0.45)';
    ctx.fillRect(lx, legMidY - sq / 2, sq, sq);
    lx += sq + gapSq;
    ctx.fillStyle = legBgIsDark ? 'rgba(148, 163, 184, 0.85)' : 'rgba(39, 39, 42, 0.78)';
    ctx.fillText(deadLbl, lx, legMidY);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Render live editable team names and points (#1-#19 sidebar)
 * aligned cleanly over the DIY ESPORTS In Game Standings frame.
 */
export function renderInGameStandingsHud(ctx, config, src = {}) {
  if (config?.standings?.ingameHudVariant === 'master1') {
    renderMaster1InGameStandingsHud(ctx, config, src);
    return;
  }
  const sorted = computeStandingsSorted(config?.standings).slice(0, 19);
  const { fx, now } = getStandingsMotionState(ctx, sorted);
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, -60, 160) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 50, -60, 160) / 100);
  const scale = clamp(src?.scale ?? 1, 0.25, 2.5);
  const opacity = clamp(src?.opacity ?? 1, 0.05, 1);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-STAGE_WIDTH / 2, -STAGE_HEIGHT / 2);

  // Clip animated rows cleanly across full sidebar width (#1-#19 RANK + TEAM + PTS)
  ctx.save();
  ctx.beginPath();
  ctx.rect(1652, INGAME_STANDINGS_TOP_Y - 1, 268, INGAME_STANDINGS_BOT_Y - INGAME_STANDINGS_TOP_Y + 2);
  ctx.clip();

  const diyItems = Array.from(
    { length: Math.min(INGAME_STANDINGS_ROW_CY.length, sorted.length) },
    (_, i) => {
      const row = sorted[i];
      const motion = fx.get(row.id);
      const targetY = INGAME_STANDINGS_ROW_CY[i];
      const topBound =
        i === 0
          ? INGAME_STANDINGS_TOP_Y
          : (INGAME_STANDINGS_ROW_CY[i - 1] + INGAME_STANDINGS_ROW_CY[i]) / 2;
      const botBound =
        i === INGAME_STANDINGS_ROW_CY.length - 1
          ? INGAME_STANDINGS_BOT_Y
          : (INGAME_STANDINGS_ROW_CY[i] + INGAME_STANDINGS_ROW_CY[i + 1]) / 2;
      const rowH = botBound - topBound;
      let ry = targetY;
      let isRising = false;

      if (motion) {
        const slideT = clamp((now - motion.changedAt) / RANK_SLIDE_DURATION_MS);
        if (slideT < 1 && Math.abs(motion.fromIdx - i) > 0.01) {
          const fromIdx = Math.max(0, Math.min(INGAME_STANDINGS_ROW_CY.length - 1, motion.fromIdx));
          const fromY = INGAME_STANDINGS_ROW_CY[fromIdx];
          ry = fromY + (targetY - fromY) * easeOutCubic(slideT);
          isRising = motion.fromIdx > i;
        }
      }
      return { row, motion, ry, rowTop: ry - (targetY - topBound), rowH, isRising, i };
    }
  );
  diyItems.sort((a, b) => Number(a.isRising) - Number(b.isRising) || a.i - b.i);

  for (const { row, motion, ry, rowTop, rowH } of diyItems) {
    if (row.eliminated) {
      // Darken entire row including the left #1-#19 RANK halftone column just like PMGC
      ctx.fillStyle = 'rgba(7, 8, 12, 0.78)';
      ctx.fillRect(1652, rowTop, 268, rowH);
      if (motion?.justEliminated) {
        const elimFade = clamp(1 - (now - motion.changedAt) / 1400);
        if (elimFade > 0.01) {
          ctx.fillStyle = `rgba(244, 63, 94, ${0.42 * elimFade})`;
          ctx.fillRect(1652, rowTop, 4, rowH);
        }
      }
    } else if (motion && (motion.rankDelta !== 0 || motion.ptsDelta !== 0)) {
      drawRankChangeGlow(ctx, 1652, rowTop, 268, rowH, 0, motion, now);
    }

    const isClimber =
      !row.eliminated && motion && motion.rankDelta > 0 && now - motion.changedAt < 1800;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = row.eliminated
      ? 'rgba(212, 212, 216, 0.36)'
      : isClimber
      ? '#F7FEE7'
      : '#FFFFFF';
    ctx.font = '800 17px "Geist", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(row.teamTag || row.teamName || '').trim().toUpperCase(), 1728, ry, 124);

    ctx.fillStyle = row.disqualified
      ? 'rgba(251, 113, 133, 0.92)'
      : row.eliminated
      ? 'rgba(212, 212, 216, 0.38)'
      : isClimber
      ? '#D7FF00'
      : '#FFFFFF';
    ctx.font = '800 18px "Geist Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(row.disqualified ? 'DISQ' : String(row.totalPts), 1884, ry, 48);
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Generate a pixel-accurate 1920x1080 transparent PNG template guide
 * for the In-Game Side Ranking (#1-#19) sidebar so graphic designers can
 * align custom frames in Photoshop/Figma/Canva.
 */
export function buildSideRankingGuideDataUrl() {
  if (typeof document === 'undefined') return null;
  const w = STAGE_WIDTH;
  const h = STAGE_HEIGHT;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const drawGuideContent = (includeRefSilhouette) => {
    ctx.clearRect(0, 0, w, h);

    if (includeRefSilhouette) {
      const refImg = getCachedImage(diyIngameStandingsFrame);
      if (refImg && refImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.drawImage(refImg, 0, 0, w, h);
        ctx.restore();
      }
    }

    // Outer 1920x1080 artboard frame
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.restore();

    const drawZone = (x, y, zw, zh, stroke, fill, tag, tagInside = false) => {
      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, zw, zh);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, zw, zh);
      ctx.setLineDash([]);

      if (tag) {
        ctx.font = '700 12px "Geist Mono", monospace';
        const tw = ctx.measureText(tag).width + 12;
        const tagY = tagInside ? y + 6 : Math.max(4, y - 20);
        ctx.fillStyle = stroke;
        ctx.fillRect(x, tagY, tw, 18);
        ctx.fillStyle = '#070709';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, x + 6, tagY + 9.5);
      }
      ctx.restore();
    };

    // Header zone above #1-#19 rows
    drawZone(1652, 313, 267, 83, '#FACC15', 'rgba(250, 204, 21, 0.10)', 'HEADER / LOGO', true);

    // 3 exact live-data column zones across rows #1-#19 (y: 397..1070)
    const rowsH = INGAME_STANDINGS_BOT_Y - INGAME_STANDINGS_TOP_Y;
    drawZone(1652, INGAME_STANDINGS_TOP_Y, 68, rowsH, '#D7FF00', 'rgba(215, 255, 0, 0.12)', 'RANK');
    drawZone(1724, INGAME_STANDINGS_TOP_Y, 130, rowsH, '#38BDF8', 'rgba(56, 189, 248, 0.12)', 'NAMA TEAM');
    drawZone(1858, INGAME_STANDINGS_TOP_Y, 61, rowsH, '#FB7185', 'rgba(251, 113, 133, 0.12)', 'PTS');

    // Exact 19 row dividers & live text preview at INGAME_STANDINGS_ROW_CY
    ctx.save();
    for (let i = 0; i < INGAME_STANDINGS_ROW_CY.length; i++) {
      const ry = INGAME_STANDINGS_ROW_CY[i];
      const topBound =
        i === 0
          ? INGAME_STANDINGS_TOP_Y
          : (INGAME_STANDINGS_ROW_CY[i - 1] + INGAME_STANDINGS_ROW_CY[i]) / 2;

      if (i > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(1652, topBound);
        ctx.lineTo(1919, topBound);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const drawOutlined = (text, font, align, x, y, maxW, fill) => {
        ctx.font = font;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(7, 7, 9, 0.92)';
        ctx.lineJoin = 'round';
        ctx.strokeText(text, x, y, maxW);
        ctx.fillStyle = fill;
        ctx.fillText(text, x, y, maxW);
      };

      drawOutlined(`#${i + 1}`, '800 16px "Geist Mono", monospace', 'center', 1686, ry, 58, '#D7FF00');
      drawOutlined(
        i === 0 ? 'DIY REVENANT' : i === 18 ? 'SSE x DIY ESPORT' : `DIY SQUAD ${i + 1}`,
        '800 17px "Geist", system-ui, sans-serif',
        'left',
        1728,
        ry,
        124,
        '#FFFFFF'
      );
      drawOutlined(
        String(Math.max(12, 90 - i * 4)),
        '800 18px "Geist Mono", monospace',
        'center',
        1884,
        ry,
        48,
        '#FFFFFF'
      );
    }
    ctx.restore();

    // Spec card on the left side (never overlaps sidebar)
    const cx = 1090;
    const cy = 414;
    const cw = 524;
    const ch = 264;
    ctx.save();
    drawRoundedRect(ctx, cx, cy, cw, ch, 16);
    ctx.fillStyle = 'rgba(9, 9, 12, 0.90)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(215, 255, 0, 0.55)';
    ctx.stroke();

    ctx.fillStyle = '#D7FF00';
    ctx.font = '800 18px "Geist Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('TEMPLATE SIDE RANKING · 1920×1080 PX', cx + 22, cy + 20);

    const lines = [
      { color: '#E4E4E7', text: '• Zon 19 Baris: X 1652–1920 | Y 397–1070 (~35.4px / baris)' },
      { color: '#D7FF00', text: '• RANK (#1–#19): X 1652–1720 (lukis dalam design frame)' },
      { color: '#38BDF8', text: '• NAMA TEAM (Live): X 1728, Kiri, Max lebar 124px' },
      { color: '#FB7185', text: '• PTS (Live): X 1884, Tengah, Max lebar 48px' },
      { color: '#FACC15', text: '• HEADER / LOGO: Di atas Y 397 (cth. Y 313–396)' },
      { color: '#A1A1AA', text: '• Sorok layer guide ini sebelum export PNG transparent' },
    ];
    ctx.font = '600 14px "Geist", system-ui, sans-serif';
    lines.forEach((ln, idx) => {
      ctx.fillStyle = ln.color;
      ctx.fillText(ln.text, cx + 22, cy + 60 + idx * 31);
    });
    ctx.restore();
  };

  try {
    drawGuideContent(true);
    return canvas.toDataURL('image/png');
  } catch {
    drawGuideContent(false);
    return canvas.toDataURL('image/png');
  }
}

const STANDINGS_MATCH_SCALE = STAGE_WIDTH / 1024; // 1.875
const STANDINGS_MATCH_LEFT_ROWS = [
  { y1: 187, y2: 214, cy: 200.5 },
  { y1: 221, y2: 248, cy: 234.5 },
  { y1: 255, y2: 281, cy: 268 },
  { y1: 289, y2: 315, cy: 302 },
  { y1: 323, y2: 349, cy: 336 },
  { y1: 357, y2: 383, cy: 370 },
  { y1: 390, y2: 417, cy: 403.5 },
  { y1: 425, y2: 451, cy: 438 },
  { y1: 461, y2: 487, cy: 474 },
];
const STANDINGS_MATCH_RIGHT_ROWS = [
  { y1: 186, y2: 213, cy: 199.5 },
  { y1: 220, y2: 247, cy: 233.5 },
  { y1: 254, y2: 280, cy: 267 },
  { y1: 287, y2: 314, cy: 300.5 },
  { y1: 322, y2: 348, cy: 335 },
  { y1: 356, y2: 382, cy: 369 },
  { y1: 389, y2: 416, cy: 402.5 },
  { y1: 424, y2: 450, cy: 437 },
  { y1: 460, y2: 486, cy: 473 },
  { y1: 495, y2: 521, cy: 508 },
];
const STANDINGS_MATCH_COLS = [
  {
    clipX: 25,
    clipW: 476,
    clipH: 325,
    startIdx: 0,
    rows: STANDINGS_MATCH_LEFT_ROWS,
    rowX1: 29,
    rowW: 470,
    statX: 222,
    statW: 276,
    rankX: 55.5,
    teamX: 150,
    statCols: [319.5, 373.5, 427, 475.5],
  },
  {
    clipX: 519,
    clipW: 476,
    clipH: 360,
    startIdx: 9,
    rows: STANDINGS_MATCH_RIGHT_ROWS,
    rowX1: 523,
    rowW: 471,
    statX: 717,
    statW: 276,
    rankX: 550.5,
    teamX: 646,
    statCols: [814.5, 868.5, 921.5, 970.5],
  },
];

/**
 * Render live #1-#19 Standings Match columns (rank, team, WWCD, rank pts, elims, total pts)
 * with rank-change motion and glow over the DIY ESPORTS frame.
 */
export function renderStandingsMatchFrameHud(ctx, config, src = {}) {
  const sorted = computeStandingsSorted(config?.standings).slice(0, 19);
  const { fx, now } = getStandingsMotionState(ctx, sorted);
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, -60, 160) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 50, -60, 160) / 100);
  const scale = clamp(src?.scale ?? 1, 0.25, 2.5);
  const opacity = clamp(src?.opacity ?? 1, 0.05, 1);
  const s = STANDINGS_MATCH_SCALE;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-STAGE_WIDTH / 2, -STAGE_HEIGHT / 2);

  for (let side = 0; side < STANDINGS_MATCH_COLS.length; side++) {
    const col = STANDINGS_MATCH_COLS[side];
    const colRows = col.rows;
    ctx.save();
    ctx.beginPath();
    ctx.rect(col.clipX * s, 180 * s, col.clipW * s, col.clipH * s);
    ctx.clip();

    for (let rIdx = 0; rIdx < colRows.length; rIdx++) {
      const idx = col.startIdx + rIdx;
      const row = sorted[idx];
      if (!row) continue;

      const box = colRows[rIdx];
      const motion = fx.get(row.id);
      let ry1024 = box.cy;
      if (motion) {
        const slideT = clamp((now - motion.changedAt) / RANK_SLIDE_DURATION_MS);
        if (slideT < 1 && motion.fromIdx !== idx) {
          const fromSide = motion.fromIdx < 9 ? 0 : 1;
          const sameSide = fromSide === side;
          const fromRowIdx = sameSide
            ? Math.max(0, Math.min(colRows.length - 1, motion.fromIdx - col.startIdx))
            : side === 0
            ? colRows.length - 1
            : 0;
          const fromY = colRows[fromRowIdx].cy;
          ry1024 = fromY + (box.cy - fromY) * easeOutCubic(slideT);
        }
      }

      const ry = (ry1024 + 1) * s;
      const rowTop = (ry1024 - (box.cy - box.y1) - 1) * s;
      const rowH = (box.y2 - box.y1 + 2) * s;

      if (motion && (motion.rankDelta !== 0 || motion.ptsDelta !== 0)) {
        drawRankChangeGlow(ctx, col.statX * s, rowTop, col.statW * s, rowH, 0, motion, now);
      }

      const isClimber = motion && motion.rankDelta > 0 && now - motion.changedAt < 1800;

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      // #1-#19 rank label on grey left column
      ctx.fillStyle = isClimber ? '#D7FF00' : '#FFFFFF';
      ctx.font = `italic 900 ${Math.round(17 * s)}px "Geist", system-ui, sans-serif`;
      ctx.fillText(`#${idx + 1}`, col.rankX * s, ry, 52 * s);

      // Team name inside yellow-to-white gradient pill
      ctx.fillStyle = '#070709';
      ctx.font = `800 ${Math.round(11 * s)}px "Geist", system-ui, sans-serif`;
      ctx.fillText(
        String(row.teamTag || row.teamName || '').trim().toUpperCase(),
        col.teamX * s,
        ry,
        98 * s
      );

      // Stat bar: WWCD, RANK POINTS, ELIMS, TOTAL POINTS
      ctx.fillStyle = '#070709';
      ctx.font = `italic 900 ${Math.round(14 * s)}px "Geist", system-ui, sans-serif`;
      const stats = row.disqualified
        ? ['D', 'I', 'S', 'Q']
        : [row.wwcd, row.placePts, row.kills, row.totalPts];
      for (let c = 0; c < stats.length; c++) {
        ctx.fillText(String(stats[c]), col.statCols[c] * s, ry, 46 * s);
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

let elimBadgeCache = null;
let elimFxBuffer = null;

function drawBadgeWithCompositeTint(targetCtx, badgeCanvas, drawW, drawH, drawFx) {
  if (!drawFx) {
    targetCtx.drawImage(badgeCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
    return;
  }
  const fxCanvas = elimFxBuffer || document.createElement('canvas');
  fxCanvas.width = badgeCanvas.width;
  fxCanvas.height = badgeCanvas.height;
  elimFxBuffer = fxCanvas;
  const fctx = fxCanvas.getContext('2d');
  if (!fctx) {
    targetCtx.drawImage(badgeCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
    return;
  }
  fctx.globalCompositeOperation = 'source-over';
  fctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  fctx.drawImage(badgeCanvas, 0, 0);
  fctx.globalCompositeOperation = 'source-atop';
  drawFx(fctx, fxCanvas.width, fxCanvas.height);
  fctx.globalCompositeOperation = 'source-over';
  targetCtx.drawImage(fxCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
}

function drawElimHeaderText(ctx, label, x, y, maxW) {
  ctx.fillStyle = '#070709';
  ctx.font = 'italic 900 58px "Geist", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y, maxW);
}

function buildElimVariantCanvas(baseCanvas, headerLabel) {
  const canvas = document.createElement('canvas');
  canvas.width = baseCanvas.width;
  canvas.height = baseCanvas.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(baseCanvas, 0, 0);
    if (headerLabel) {
      drawElimHeaderText(ctx, headerLabel, 248, 48, 360);
    }
  }
  return canvas;
}

export function getElimNotificationRect(src = null) {
  const scale = clamp(src?.scale ?? 1, 0.35, 2.5);
  const w = 540 * scale;
  const h = 540 * (214 / 718) * scale;
  const cx = STAGE_WIDTH * (clamp(src?.xPct ?? 50, 4, 96) / 100);
  const cy = STAGE_HEIGHT * (clamp(src?.yPct ?? 11.3, 4, 96) / 100);
  const opacity = clamp(src?.opacity ?? 1, 0.1, 1);
  return { cx, cy, halfW: w / 2, halfH: h / 2, w, h, scale, opacity };
}

/**
 * Generate a pixel-accurate 718x214 transparent PNG template guide
 * showing exact text safe zones (Eliminated/X ELIMS, #Rank, Team Name)
 * so graphic designers can align custom banners in Photoshop/Figma/Canva.
 */
export function buildElimBannerGuideDataUrl() {
  if (typeof document === 'undefined') return null;
  const w = 718;
  const h = 214;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const drawGuideContent = (includeRefSilhouette) => {
    ctx.clearRect(0, 0, w, h);

    // Optional faint silhouette of default banner for shape/slant reference
    if (includeRefSilhouette) {
      const refImg = getCachedImage(diyEliminatedBanner);
      if (refImg && refImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.drawImage(refImg, 0, 0, w, h);
        ctx.restore();
      }
    }

    // Outer 718x214 artboard border
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.restore();

    const drawZone = (x, y, zw, zh, stroke, fill, tag) => {
      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, zw, zh);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, zw, zh);
      ctx.setLineDash([]);

      ctx.font = '700 10px "Geist Mono", monospace';
      const tw = ctx.measureText(tag).width + 10;
      const tagY = Math.max(3, y - 15);
      ctx.fillStyle = stroke;
      ctx.fillRect(x, tagY, tw, 14);
      ctx.fillStyle = '#070709';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, x + 5, tagY + 7.5);
      ctx.restore();
    };

    // Zone 1: Status header ("Eliminated" / "6 ELIMS") centered at (248, 48), maxW 360
    drawZone(68, 18, 360, 60, '#D7FF00', 'rgba(215, 255, 0, 0.14)', '1. STATUS: Eliminated / X ELIMS');
    // Zone 2: #Rank centered at (142, 149), maxW 128
    drawZone(78, 111, 128, 76, '#38BDF8', 'rgba(56, 189, 248, 0.14)', '2. #RANK');
    // Zone 3: Team Name centered at (504, 126), maxW 325 (1-line or 2-line)
    drawZone(342, 75, 325, 102, '#FB7185', 'rgba(251, 113, 133, 0.14)', '3. NAMA TEAM (1-2 BARIS)');

    // Render exact engine sample texts with crisp light outline so legible on any background
    const drawOutlinedText = (text, font, x, y, maxW) => {
      ctx.save();
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y, maxW);
      ctx.fillStyle = '#070709';
      ctx.fillText(text, x, y, maxW);
      ctx.restore();
    };

    drawOutlinedText('Eliminated', 'italic 900 58px "Geist", system-ui, sans-serif', 248, 48, 360);
    drawOutlinedText('#8', 'italic 900 70px "Geist", system-ui, sans-serif', 142, 149, 128);
    drawOutlinedText('DIY', 'italic 900 43px "Geist", system-ui, sans-serif', 504, 101, 325);
    drawOutlinedText('REVENANT', 'italic 900 43px "Geist", system-ui, sans-serif', 504, 149, 325);

    // Artboard dimension footer badge
    ctx.save();
    ctx.font = '700 11px "Geist Mono", monospace';
    const meta = 'TEMPLATE 718x214 PX (EXPORT PNG TRANSPARENT · SOROK LAYER INI)';
    const mw = ctx.measureText(meta).width + 14;
    ctx.fillStyle = 'rgba(7, 7, 9, 0.85)';
    ctx.fillRect(w - mw - 6, h - 22, mw, 17);
    ctx.fillStyle = '#E4E4E7';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta, w - 13, h - 13.5);
    ctx.restore();
  };

  try {
    drawGuideContent(true);
    return canvas.toDataURL('image/png');
  } catch {
    drawGuideContent(false);
    return canvas.toDataURL('image/png');
  }
}

function getEliminatedBadgeSet(bannerImg, notice, bannerKey = '') {
  if (typeof document === 'undefined') return null;
  const killsCount = Math.max(0, Number(notice?.kills) || 0);
  const killsLabel = `${killsCount} ELIM${killsCount === 1 ? '' : 'S'}`;
  const key = `${notice.teamName || ''}|${notice.rank || ''}|${killsLabel}|${bannerKey}|${bannerImg ? '1' : '0'}`;
  if (elimBadgeCache && elimBadgeCache.key === key) {
    return elimBadgeCache;
  }

  const w = 718;
  const h = 214;
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = w;
  baseCanvas.height = h;
  const bctx = baseCanvas.getContext('2d');
  if (!bctx) return null;

  if (bannerImg) {
    bctx.drawImage(bannerImg, 0, 0, w, h);
  } else {
    drawRoundedRect(bctx, 0, 0, w, h, 28);
    bctx.fillStyle = '#FACC15';
    bctx.fill();
  }

  const rankLabel = `#${Math.max(1, Number(notice.rank) || 1)}`;
  bctx.fillStyle = '#070709';
  bctx.font = 'italic 900 70px "Geist", system-ui, sans-serif';
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  bctx.fillText(rankLabel, 142, 149, 128);

  const rawName = String(notice.teamName || 'TEAM').trim().toUpperCase();
  const words = rawName.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && rawName.length > 9) {
    const splitIdx = Math.ceil(words.length / 2);
    bctx.font = 'italic 900 43px "Geist", system-ui, sans-serif';
    bctx.fillText(words.slice(0, splitIdx).join(' '), 504, 101, 325);
    bctx.fillText(words.slice(splitIdx).join(' '), 504, 149, 325);
  } else {
    bctx.font = 'italic 900 52px "Geist", system-ui, sans-serif';
    bctx.fillText(rawName, 504, 126, 325);
  }

  elimBadgeCache = {
    key,
    killsLabel,
    baseCanvas,
    elimCanvas: buildElimVariantCanvas(baseCanvas, 'Eliminated'),
    killsCanvas: buildElimVariantCanvas(baseCanvas, killsLabel),
  };
  return elimBadgeCache;
}

function drawSkewedBlock(ctx, x, y, w, h, skewPx) {
  ctx.beginPath();
  ctx.moveTo(x + skewPx, y);
  ctx.lineTo(x + w + skewPx, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function parseOptionalElimRgb(hex) {
  const s = String(hex || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) {
    return [
      parseInt(s.slice(1, 3), 16),
      parseInt(s.slice(3, 5), 16),
      parseInt(s.slice(5, 7), 16),
    ];
  }
  return null;
}

function parsePmgcElimRgb(hex) {
  return parseOptionalElimRgb(hex) || [207, 28, 39];
}

function rgbTone([r, g, b], mul, lift = 0, alpha = 1) {
  const cr = Math.max(0, Math.min(255, Math.round(r * mul + lift)));
  const cg = Math.max(0, Math.min(255, Math.round(g * mul + lift)));
  const cb = Math.max(0, Math.min(255, Math.round(b * mul + lift)));
  return alpha < 1 ? `rgba(${cr}, ${cg}, ${cb}, ${alpha})` : `rgb(${cr}, ${cg}, ${cb})`;
}

function drawPmgcShapePath(ctx, x, y, w, h, bannerShape = 'skewed', skewPx = 22) {
  if (bannerShape === 'rect') {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    return;
  }
  if (bannerShape === 'rounded') {
    drawRoundedRect(ctx, x, y, w, h, Math.min(14, h * 0.28));
    return;
  }
  drawSkewedBlock(ctx, x, y, w, h, skewPx);
}

function drawPmgcFacetedParallelogram(
  ctx,
  x,
  y,
  w,
  h,
  skewPx,
  variant = 'crimson',
  baseRgb = [207, 28, 39],
  opts = {}
) {
  const bannerShape = opts.bannerShape || 'skewed';
  const surfaceStyle = opts.surfaceStyle || 'faceted';
  const effSkew = bannerShape === 'skewed' ? skewPx : 0;

  ctx.save();
  drawPmgcShapePath(ctx, x, y, w, h, bannerShape, effSkew);
  ctx.clip();

  const bg = ctx.createLinearGradient(x, y, x + w + effSkew, y + h);
  if (variant === 'wing') {
    const wRgb = opts.wingRgb || baseRgb;
    if (opts.wingRgb) {
      bg.addColorStop(0, rgbTone(wRgb, 0.92, 0));
      bg.addColorStop(1, rgbTone(wRgb, 0.72, 0));
    } else {
      bg.addColorStop(0, rgbTone(baseRgb, 0.36, 4));
      bg.addColorStop(0.55, rgbTone(baseRgb, 0.52, 6));
      bg.addColorStop(1, rgbTone(baseRgb, 0.28, 2));
    }
  } else if (variant === 'dark-bar') {
    const bRgb = opts.barRgb;
    if (bRgb) {
      bg.addColorStop(0, rgbTone(bRgb, 0.95));
      bg.addColorStop(1, rgbTone(bRgb, 0.85));
    } else {
      bg.addColorStop(0, rgbTone(baseRgb, 0.11, 6));
      bg.addColorStop(1, rgbTone(baseRgb, 0.2, 8));
    }
  } else if (surfaceStyle === 'solid') {
    bg.addColorStop(0, rgbTone(baseRgb, 1));
    bg.addColorStop(1, rgbTone(baseRgb, 1));
  } else if (opts.color2Rgb) {
    bg.addColorStop(0, rgbTone(baseRgb, 1));
    bg.addColorStop(1, rgbTone(opts.color2Rgb, 1));
  } else {
    bg.addColorStop(0, rgbTone(baseRgb, 0.68));
    bg.addColorStop(0.48, rgbTone(baseRgb, 1, 8));
    bg.addColorStop(1, rgbTone(baseRgb, 0.74));
  }
  ctx.fillStyle = bg;
  ctx.fillRect(x - 4, y - 4, w + effSkew + 8, h + 8);

  if (variant === 'crimson' && surfaceStyle === 'faceted') {
    // Low-poly esports crystal facets inside the main body
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(x + effSkew, y);
    ctx.lineTo(x + w * 0.44 + effSkew, y);
    ctx.lineTo(x + w * 0.24, y + h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.44 + effSkew, y);
    ctx.lineTo(x + w * 0.78 + effSkew, y);
    ctx.lineTo(x + w * 0.58, y + h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 235, 180, 0.13)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.76 + effSkew, y);
    ctx.lineTo(x + w + effSkew, y);
    ctx.lineTo(x + w * 0.88, y + h * 0.65);
    ctx.closePath();
    ctx.fill();
  } else if (variant === 'wing' && surfaceStyle !== 'solid') {
    ctx.fillStyle = rgbTone(opts.wingRgb || baseRgb, 1.05, 18);
    ctx.fillRect(x, y, w + effSkew, 3);
  }

  // Subtle top bevel highlight (skipped in pure solid mode)
  if (surfaceStyle !== 'solid') {
    ctx.fillStyle =
      variant === 'dark-bar' ? rgbTone(baseRgb, 0.9, 60, 0.32) : 'rgba(255, 255, 255, 0.36)';
    ctx.fillRect(x, y, w + effSkew, 1.5);
  }
  ctx.restore();
}

function drawPmgcTeamCrest(ctx, logoUrl, teamName, cx, cy, size, src = null, fontStack = null) {
  const logoImg = logoUrl ? getCachedImage(logoUrl) : null;
  const badgeShape = src?.badgeShape || 'rect';
  const showBackplate = (!logoImg && badgeShape !== 'none') || (Boolean(logoImg) && Boolean(src?.badgeBackplateOnLogo) && badgeShape !== 'none');
  const badgeBgColor = src?.badgeBgColor || '#18090D';
  const badgeTextColor = src?.badgeTextColor || '#FFFFFF';
  const borderEnabled = Boolean(src?.badgeBorderEnabled);
  const borderW = Math.max(0, Math.min(6, Number(src?.badgeBorderWidth ?? 2)));
  const borderColor = src?.badgeBorderColor || '#F59E0B';

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;

  if (showBackplate) {
    const bw = size * 0.82;
    const bh = size * 0.72;
    if (badgeShape === 'circle') {
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.42, 0, Math.PI * 2);
    } else if (badgeShape === 'rounded') {
      drawRoundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 9);
    } else if (badgeShape === 'hex') {
      const r = size * 0.44;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 3;
        const px = cx + Math.cos(ang) * r;
        const py = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      // Default: clean simple rectangle without colored border
      ctx.beginPath();
      ctx.rect(cx - bw / 2, cy - bh / 2, bw, bh);
    }
    ctx.fillStyle = badgeBgColor;
    ctx.fill();
    if (borderEnabled && borderW > 0) {
      ctx.lineWidth = borderW;
      ctx.strokeStyle = borderColor;
      ctx.stroke();
    }
  }

  if (logoImg) {
    const drawSz = showBackplate ? size * 0.62 : size;
    const aspect = logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight);
    const dw = aspect >= 1 ? drawSz : drawSz * aspect;
    const dh = aspect >= 1 ? drawSz / aspect : drawSz;
    ctx.drawImage(logoImg, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const initials =
      String(teamName || 'TM')
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 3)
        .toUpperCase() || 'TM';
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = badgeTextColor;
    const stack = fontStack || '"Geist", "Arial Narrow", system-ui, sans-serif';
    ctx.font = `900 ${Math.round(size * 0.28)}px ${stack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy + 1, size * 0.68);
  }
  ctx.restore();
}

function renderPmgcCrimsonElimNotification(ctx, notice, elapsedMs, durationMs = 6000, src = null) {
  const rect = getElimNotificationRect(src);
  const baseRgb = parsePmgcElimRgb(src?.primaryColor);
  const color2Rgb = parseOptionalElimRgb(src?.primaryColor2);
  const wingRgb = parseOptionalElimRgb(src?.wingColor);
  const barRgb = parseOptionalElimRgb(src?.teamBarBgColor);
  const bannerShape = src?.bannerShape || 'skewed';
  const skewPx =
    bannerShape === 'skewed' ? Math.max(0, Math.min(36, Number(src?.bannerSkewPx ?? 22))) : 0;
  const barSkewPx = bannerShape === 'skewed' ? Math.round(skewPx * 0.36) : 0;
  const surfaceStyle = src?.surfaceStyle || 'faceted';
  const showWing = src?.showWing !== false;
  const showTeamBar = src?.showTeamBar !== false;
  const showSheen = src?.showSheen !== false;
  const showSlamFlash = src?.showSlamFlash !== false;
  const mainTextColor = src?.mainTextColor || '#FFFFFF';
  const rankTextColor = src?.rankTextColor || '#FFFFFF';
  const teamBarTextColor = src?.teamBarTextColor || '#FFFFFF';
  const fontStack = resolveFontFamilyByName(src?.fontFamily);
  const fontWeightPrefix = src?.fontWeightStyle === 'normal' ? '900' : 'italic 900';

  const killsCount = Math.max(0, Number(notice?.kills) || 0);
  const killsLabel = `${killsCount} ELIM${killsCount === 1 ? '' : 'S'}`;
  const rankLabel = `#${Math.max(1, Number(notice?.rank) || 1)}`;
  const teamLabel = String(notice?.teamName || 'TEAM').trim().toUpperCase();
  const logoUrl = notice?.logoUrl ? String(notice.logoUrl) : '';

  const dur = clamp(Number(src?.durationMs) || durationMs || 6000, 2000, 15000);
  const slamEnd = clamp(Number(src?.slamMs) || 620, 200, Math.min(1600, dur * 0.45));
  const morphStart = clamp(Number(src?.morphStartMs) || 2750, slamEnd + 150, dur - 800);
  const morphDur = clamp(Number(src?.morphDurationMs) || 750, 200, dur - morphStart - 250);
  const morphEnd = Math.min(dur - 350, morphStart + morphDur);
  const exitDur = clamp(Number(src?.exitMs) || 550, 180, Math.min(1600, dur - morphEnd));
  const exitStart = Math.max(morphEnd + 100, dur - exitDur);
  const facetOpts = { bannerShape, surfaceStyle, color2Rgb, wingRgb, barRgb };

  ctx.save();
  ctx.globalAlpha *= rect.opacity;
  ctx.translate(rect.cx, rect.cy);
  ctx.scale(rect.scale, rect.scale);

  // PHASE 1: Giant Kinetic Split-Text "ELIMINATED" Slam -> Snap into Banner
  if (elapsedMs < slamEnd) {
    const slamHalf = slamEnd * 0.58;
    const splitT = clamp(elapsedMs / Math.max(120, slamHalf));
    const splitEase = easeOutExpo(splitT);
    const snapStart = slamEnd * 0.5;
    const snapT = elapsedMs > snapStart ? clamp((elapsedMs - snapStart) / Math.max(100, slamEnd - snapStart)) : 0;
    const snapEase = easeOutExpo(snapT);

    // Reveal crimson banner expanding from center during snap
    if (elapsedMs >= slamEnd * 0.48) {
      const bt = clamp((elapsedMs - slamEnd * 0.48) / Math.max(100, slamEnd * 0.52));
      const be = easeOutExpo(bt);
      const revW = 432 * (0.25 + 0.75 * be);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      drawPmgcFacetedParallelogram(ctx, -revW / 2, -46, revW, 72, skewPx, 'crimson', baseRgb, facetOpts);
      if (showTeamBar && bt > 0.45) {
        ctx.globalAlpha *= (bt - 0.45) / 0.55;
        drawPmgcFacetedParallelogram(ctx, -224, 26, 432, 26, barSkewPx, 'dark-bar', baseRgb, facetOpts);
      }
      ctx.restore();
    }

    // Kinetic white shutter bars
    if (showSlamFlash && elapsedMs < slamHalf) {
      const barAlpha = elapsedMs < slamHalf * 0.45 ? elapsedMs / (slamHalf * 0.45) : 1 - (elapsedMs - slamHalf * 0.45) / Math.max(60, slamHalf * 0.55);
      ctx.save();
      ctx.globalAlpha *= clamp(barAlpha) * 0.9;
      ctx.fillStyle = '#FFFFFF';
      const slide = (1 - splitEase) * 240;
      drawPmgcShapePath(ctx, -340 + slide, -42, 680, 16, bannerShape, skewPx);
      ctx.fill();
      drawPmgcShapePath(ctx, -340 - slide, 10, 680, 14, bannerShape, skewPx);
      ctx.fill();
      ctx.restore();
    }

    // Giant split "ELIMINATED" text compressing from 1.78x -> 1.0x into banner
    const textScale = 1.78 - 0.78 * snapEase;
    const topSlideX = (1 - splitEase) * 230;
    const botSlideX = -(1 - splitEase) * 230;

    ctx.save();
    ctx.scale(textScale, textScale);
    ctx.font = `${fontWeightPrefix} 54px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = mainTextColor;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 14;

    ctx.save();
    ctx.beginPath();
    ctx.rect(-480, -70, 960, 62);
    ctx.clip();
    ctx.fillText('ELIMINATED', topSlideX - 6 * snapEase, -10);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(-480, -8, 960, 70);
    ctx.clip();
    ctx.fillText('ELIMINATED', botSlideX - 6 * snapEase, -10);
    ctx.restore();
    ctx.restore();

    // Impact white flash at lock-in
    if (showSlamFlash && elapsedMs >= snapStart && elapsedMs <= slamEnd * 0.94) {
      const fa = (1 - (elapsedMs - snapStart) / Math.max(80, slamEnd * 0.44)) * 0.55;
      ctx.save();
      drawPmgcShapePath(ctx, -216, -46, 432, 72, bannerShape, skewPx);
      ctx.fillStyle = `rgba(255, 255, 245, ${clamp(fa)})`;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  // Exit collapse envelope
  let exitWingT = 1;
  if (elapsedMs > exitStart) {
    const et = clamp((elapsedMs - exitStart) / Math.max(120, dur - exitStart));
    exitWingT = clamp(1 - et / 0.36);
    if (et > 0.28) {
      const ct = (et - 0.28) / 0.72;
      const ce = easeInExpo(ct);
      const sx = 1 + 0.24 * ce;
      const sy = Math.max(0.03, 1 - 0.97 * ce);
      ctx.globalAlpha *= clamp(1 - Math.max(0, ct - 0.45) / 0.55);
      ctx.scale(sx, sy);
    }
  }

  // Morph progress (0 = Stage 1 "ELIMINATED", 1 = Stage 2 "X ELIMS | #RANK ELIMINATED")
  const mt =
    elapsedMs < morphStart
      ? 0
      : elapsedMs >= morphEnd
      ? 1
      : clamp((elapsedMs - morphStart) / Math.max(100, morphEnd - morphStart));
  const me = easeInOutCubic(mt);

  const mainW = 432;
  const mainH = 72;
  const bodyX = -mainW / 2 - (showWing ? 54 : 0) * me;
  const bodyY = -46;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;

  // Right Rank Wing (#7 / ELIMINATED) unfolding behind right edge in Stage 2
  const wingOpenT = showWing && mt > 0.24 ? easeOutExpo(clamp((mt - 0.24) / 0.76)) * exitWingT : 0;
  if (wingOpenT > 0.01) {
    const wingW = 128;
    const wingFinalX = bodyX + mainW + 7;
    const wingHiddenX = bodyX + mainW - wingW - 8;
    const wingX = wingHiddenX + (wingFinalX - wingHiddenX) * wingOpenT;

    ctx.save();
    ctx.globalAlpha *= clamp(wingOpenT * 1.25);
    drawPmgcFacetedParallelogram(ctx, wingX, bodyY, wingW, mainH, skewPx, 'wing', baseRgb, facetOpts);

    ctx.shadowColor = 'transparent';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const wingCenterX = wingX + wingW / 2 + skewPx * 0.48;
    ctx.fillStyle = rankTextColor;
    ctx.font = `${fontWeightPrefix} 28px ${fontStack}`;
    ctx.fillText(rankLabel, wingCenterX, bodyY + 24, wingW - 14);

    ctx.fillStyle = rankTextColor;
    ctx.globalAlpha *= 0.92;
    ctx.font = `800 12px ${fontStack}`;
    ctx.fillText('ELIMINATED', wingCenterX - 2, bodyY + 52, wingW - 12);
    ctx.restore();
  }

  // Main Banner Body
  drawPmgcFacetedParallelogram(ctx, bodyX, bodyY, mainW, mainH, skewPx, 'crimson', baseRgb, facetOpts);

  // Lower Dark Team Nameplate Bar
  const barH = 26;
  if (showTeamBar) {
    const barX = bodyX - (bannerShape === 'skewed' ? 8 : 0);
    const barW = mainW - 178 * me;
    const barY = bodyY + mainH;
    drawPmgcFacetedParallelogram(ctx, barX, barY, barW, barH, barSkewPx, 'dark-bar', baseRgb, facetOpts);

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = teamBarTextColor;
    ctx.font = `800 14.5px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamLabel, barX + barW / 2 + (bannerShape === 'skewed' ? 4 : 0), barY + barH / 2 + 0.5, barW - 24);
  }

  // Stage 1 Left Rank Pill (fades out as wing unfolds on right)
  if (mt < 0.45) {
    const pillAlpha = 1 - mt / 0.45;
    ctx.save();
    ctx.globalAlpha *= pillAlpha;
    drawPmgcShapePath(ctx, bodyX + 14, bodyY + 14, 62, 44, bannerShape, Math.round(skewPx * 0.55));
    ctx.fillStyle = 'rgba(12, 4, 7, 0.42)';
    ctx.fill();
    ctx.fillStyle = rankTextColor;
    ctx.font = `${fontWeightPrefix} 22px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rankLabel, bodyX + 45 + (bannerShape === 'skewed' ? 6 : 0), bodyY + 37, 54);
    ctx.restore();
  }

  // Center Main Text: "ELIMINATED" (Stage 1) -> Cross-wipe to "{kills} ELIMS" (Stage 2)
  ctx.save();
  drawPmgcShapePath(ctx, bodyX, bodyY, mainW, mainH, bannerShape, skewPx);
  ctx.clip();

  if (mt < 0.46) {
    const outT = clamp(mt / 0.46);
    ctx.save();
    ctx.globalAlpha *= 1 - outT;
    ctx.translate(-outT * 42, 0);
    ctx.fillStyle = mainTextColor;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 8;
    ctx.font = `${fontWeightPrefix} 36px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ELIMINATED', bodyX + mainW * 0.48 + 4, bodyY + mainH / 2 + 1, 240);
    ctx.restore();
  }

  if (mt > 0.34) {
    const inT = easeOutExpo(clamp((mt - 0.34) / 0.66));
    const popS = 1.16 - 0.16 * inT;
    const killsX = bodyX + mainW * 0.58;
    const killsY = bodyY + mainH / 2 + 1;
    ctx.save();
    ctx.globalAlpha *= clamp(inT * 1.2);
    ctx.translate(killsX + (1 - inT) * 38, killsY);
    ctx.scale(popS, popS);
    ctx.fillStyle = mainTextColor;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 10;
    ctx.font = `${fontWeightPrefix} 41px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(killsLabel, 0, 0, 250);
    ctx.restore();
  }

  // Specular diagonal light glint across crimson body after Slam & after Morph
  let sheenT = -1;
  if (showSheen) {
    if (elapsedMs >= slamEnd + 20 && elapsedMs <= slamEnd + 540) {
      sheenT = (elapsedMs - (slamEnd + 20)) / 520;
    } else if (elapsedMs >= morphEnd + 20 && elapsedMs <= morphEnd + 620) {
      sheenT = (elapsedMs - (morphEnd + 20)) / 600;
    }
  }
  if (sheenT >= 0 && sheenT <= 1) {
    const sw = 130;
    const sx = bodyX - sw + sheenT * (mainW + sw * 2);
    const sg = ctx.createLinearGradient(sx, bodyY, sx + sw, bodyY + mainH);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.5, 'rgba(255,255,240,0.34)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(bodyX, bodyY, mainW + skewPx, mainH);
  }
  ctx.restore();

  // Floating Team Logo / Badge: Glides smoothly from Right in Stage 1 -> Left in Stage 2!
  const startLogoX = bodyX + mainW - 60;
  const endLogoX = bodyX + 66;
  const logoX = startLogoX + (endLogoX - startLogoX) * me;
  const logoY = bodyY + mainH / 2 - 2;
  const midFlightPop = 1 + 0.1 * Math.sin(mt * Math.PI);
  drawPmgcTeamCrest(ctx, logoUrl, teamLabel, logoX, logoY, 76 * midFlightPop, src, fontStack);

  ctx.restore();
  ctx.restore();
}

/**
 * Draw a crisp static alignment preview of the Eliminated banner in Studio
 * when the user selects the layer to reposition, resize, or check custom uploads.
 */
export function renderElimNotificationGuide(ctx, src, sampleNotice = null) {
  const notice = sampleNotice || { rank: 7, teamName: 'DIY REVENANT', kills: 11 };
  const preset = src?.animPreset || 'pmgc-crimson';
  if (preset === 'pmgc-crimson') {
    const dur = Math.max(2000, Number(src?.durationMs) || 6000);
    const morphEnd = clamp(Number(src?.morphStartMs) || 2750, 400, dur - 800) +
      clamp(Number(src?.morphDurationMs) || 750, 200, 2500);
    const sampleAt = Math.min(dur - 600, Math.max(morphEnd + 150, dur * 0.68));
    renderPmgcCrimsonElimNotification(ctx, notice, sampleAt, dur, src);
    return;
  }
  const bannerUrl = src?.dataUrl || diyEliminatedBanner;
  const bannerImg = getCachedImage(bannerUrl);
  const badgeSet = getEliminatedBadgeSet(bannerImg, notice, bannerUrl);
  if (!badgeSet) return;

  const rect = getElimNotificationRect(src);
  const drawW = 540;
  const drawH = drawW * (214 / 718);

  ctx.save();
  ctx.globalAlpha = rect.opacity;
  ctx.translate(rect.cx, rect.cy);
  ctx.scale(rect.scale, rect.scale);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.drawImage(badgeSet.elimCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

/**
 * Draw the 6-second kinetic Eliminated banner with selectable animation presets:
 * - pmgc-slam (default): split white-flash slam entry + diagonal shear-slice exit
 * - slide-drop: smooth vertical broadcast drop-in + lift-out
 * - kinetic-pop: elastic scale pop-in + zoom-out exit
 * All presets share the exact fixed text slot layout (Eliminated -> X ELIMS, #rank, TEAM NAME).
 */
export function renderEliminatedNotification(
  ctx,
  notice,
  elapsedMs,
  durationMs = 6000,
  src = null
) {
  if (!notice || elapsedMs < 0 || elapsedMs > durationMs) return;
  const preset = src?.animPreset || 'pmgc-crimson';
  if (preset === 'pmgc-crimson') {
    renderPmgcCrimsonElimNotification(ctx, notice, elapsedMs, durationMs, src);
    return;
  }
  const bannerUrl = src?.dataUrl || diyEliminatedBanner;
  const bannerImg = getCachedImage(bannerUrl);
  const badgeSet = getEliminatedBadgeSet(bannerImg, notice, bannerUrl);
  if (!badgeSet) return;

  const rect = getElimNotificationRect(src);
  const enterMs = 580;
  const exitMs = 540;
  const exitStart = Math.max(enterMs, durationMs - exitMs);
  const swapStart = 2650;
  const swapEnd = 3350;
  const drawW = 540;
  const drawH = drawW * (214 / 718);

  ctx.save();
  ctx.globalAlpha *= rect.opacity;
  ctx.translate(rect.cx, rect.cy);
  ctx.scale(rect.scale, rect.scale);

  // PHASE 1: Preset Entry (0..580ms)
  if (elapsedMs < enterMs) {
    if (preset === 'slide-drop') {
      const t = clamp(elapsedMs / enterMs);
      const e = easeOutExpo(t);
      const dy = -(1 - e) * 118;
      const alpha = easeOutCubic(clamp(t / 0.55));
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(0, dy);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 8;
      const flashOpacity = t < 0.55 ? (1 - t / 0.55) * 0.42 : 0;
      drawBadgeWithCompositeTint(
        ctx,
        badgeSet.elimCanvas,
        drawW,
        drawH,
        flashOpacity > 0.01
          ? (fctx, fw, fh) => {
              fctx.fillStyle = `rgba(255, 255, 240, ${flashOpacity})`;
              fctx.fillRect(0, 0, fw, fh);
            }
          : null
      );
      ctx.restore();
      ctx.restore();
      return;
    }

    if (preset === 'kinetic-pop') {
      const t = clamp(elapsedMs / enterMs);
      const e = easeOutExpo(t);
      const overshoot = Math.sin(clamp(t * 1.15) * Math.PI) * 0.12 * (1 - t);
      const s = 0.52 + 0.48 * e + overshoot;
      const alpha = easeOutCubic(clamp(t / 0.45));
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.scale(s, s);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 8;
      const flashOpacity = t < 0.6 ? (1 - t / 0.6) * 0.68 : 0;
      drawBadgeWithCompositeTint(
        ctx,
        badgeSet.elimCanvas,
        drawW,
        drawH,
        flashOpacity > 0.01
          ? (fctx, fw, fh) => {
              fctx.fillStyle = `rgba(215, 255, 0, ${flashOpacity * 0.6})`;
              fctx.fillRect(0, 0, fw, fh);
            }
          : null
      );
      ctx.restore();
      ctx.restore();
      return;
    }

    // Default: PMGC Split-Blade White-Flash Slam Entry
    // Stage 1a: Outer skewed white flash blocks slam inward (0..260ms)
    if (elapsedMs < 320) {
      const f = clamp(elapsedMs / 260);
      const easeF = easeOutExpo(f);
      const spread = (1 - easeF) * 210;
      const blockW = 70 + easeF * 210;
      const blockAlpha = elapsedMs < 140 ? easeOutCubic(elapsedMs / 140) : clamp(1 - (elapsedMs - 140) / 180);

      ctx.save();
      ctx.globalAlpha *= blockAlpha * 0.92;
      ctx.fillStyle = '#FFFFFF';
      drawSkewedBlock(ctx, -drawW / 2 - spread, -drawH / 2 + 12, blockW, drawH * 0.56, 26);
      ctx.fill();
      drawSkewedBlock(ctx, drawW / 2 + spread - blockW, -drawH / 2 + 28, blockW, drawH * 0.62, 26);
      ctx.fill();
      ctx.restore();
    }

    // Stage 1b: Badge horizontal kinetic wipe-in with horizontal stretch & shadow trail (90..580ms)
    if (elapsedMs >= 90) {
      const bt = clamp((elapsedMs - 90) / (enterMs - 90));
      const e = easeOutExpo(bt);
      const sx = 1.22 - 0.22 * e;
      const skew = -0.26 * (1 - e);

      if (bt < 0.78) {
        const echoAlpha = (1 - bt / 0.78) * 0.34;
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.globalAlpha *= echoAlpha;
          ctx.transform(sx * 1.05, 0, skew, 1, dir * (1 - e) * 46, 0);
          ctx.drawImage(badgeSet.elimCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
        }
      }

      ctx.save();
      ctx.transform(sx, 0, skew, 1, 0, 0);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 8;

      const revW = drawW * (0.28 + 0.72 * e);
      drawSkewedBlock(ctx, -revW / 2, -drawH / 2 - 4, revW, drawH + 8, 34);
      ctx.clip();

      const flashOpacity = bt < 0.68 ? (1 - bt / 0.68) * 0.78 : 0;
      drawBadgeWithCompositeTint(
        ctx,
        badgeSet.elimCanvas,
        drawW,
        drawH,
        flashOpacity > 0.01
          ? (fctx, fw, fh) => {
              fctx.fillStyle = `rgba(255, 255, 235, ${flashOpacity})`;
              fctx.fillRect(0, 0, fw, fh);
            }
          : null
      );
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  // PHASE 4: Preset Exit (5460..6000ms)
  if (elapsedMs > exitStart) {
    const t = clamp((elapsedMs - exitStart) / exitMs);
    const e = easeInExpo(t);

    if (preset === 'slide-drop') {
      const dy = -e * 110;
      const alpha = clamp(1 - t * 1.15);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(0, dy);
      ctx.drawImage(badgeSet.killsCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      ctx.restore();
      return;
    }

    if (preset === 'kinetic-pop') {
      const s = Math.max(0.08, 1 - 0.42 * e);
      const alpha = clamp(1 - t * 1.2);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.scale(s, s);
      ctx.drawImage(badgeSet.killsCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      ctx.restore();
      return;
    }

    // Default: PMGC Diagonal Shear-Slice Collapse Exit
    const shear = -0.78 * e;
    const sx = Math.max(0.02, 1 - 0.88 * e);
    const sy = Math.max(0.08, 1 - 0.82 * Math.max(0, t - 0.35) / 0.65);
    const slideX = e * 70;
    const alpha = clamp(1 - Math.max(0, t - 0.55) / 0.45);

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.transform(sx, 0, shear, sy, slideX, 0);

    if (t > 0.12 && t < 0.88) {
      ctx.save();
      ctx.globalAlpha *= 0.45;
      ctx.fillStyle = '#09090C';
      drawSkewedBlock(ctx, -drawW / 2 - 36, -drawH / 2 + 8, drawW * 0.7, drawH * 0.85, 32);
      ctx.fill();
      ctx.restore();
    }

    const exitFlash = t > 0.2 && t < 0.75 ? (t - 0.2) * 0.75 : 0;
    drawBadgeWithCompositeTint(
      ctx,
      badgeSet.killsCanvas,
      drawW,
      drawH,
      exitFlash > 0.01
        ? (fctx, fw, fh) => {
            fctx.fillStyle = `rgba(255, 255, 255, ${exitFlash})`;
            fctx.fillRect(0, 0, fw, fh);
          }
        : null
    );
    ctx.restore();
    ctx.restore();
    return;
  }

  // PHASE 2 & 3: Hold "Eliminated" -> Fade & Swap to Kill Count ("X ELIMS") -> Hold
  let punchScale = 1;
  let punchSkew = 0;
  let shineProgress = -1;

  if (elapsedMs >= 580 && elapsedMs <= 1100) {
    shineProgress = (elapsedMs - 580) / 520;
  } else if (elapsedMs >= swapStart && elapsedMs <= swapEnd) {
    const pt = (elapsedMs - swapStart) / (swapEnd - swapStart);
    const bell = Math.sin(pt * Math.PI);
    punchScale = 1 + 0.035 * bell;
    punchSkew = -0.07 * Math.sin(pt * Math.PI * 2) * (1 - pt);
    shineProgress = pt;
  }

  const inSwap = elapsedMs >= swapStart && elapsedMs < swapEnd;
  const activeCanvas = inSwap
    ? badgeSet.baseCanvas
    : elapsedMs < swapStart
    ? badgeSet.elimCanvas
    : badgeSet.killsCanvas;

  ctx.save();
  ctx.transform(punchScale, 0, punchSkew, punchScale, 0, 0);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  drawBadgeWithCompositeTint(
    ctx,
    activeCanvas,
    drawW,
    drawH,
    shineProgress >= 0 && shineProgress <= 1
      ? (fctx, fw, fh) => {
          const sw = 180;
          const sx = -sw + shineProgress * (fw + sw * 2);
          const grad = fctx.createLinearGradient(sx, 0, sx + sw, fh);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.5, 'rgba(255,255,235,0.45)');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          fctx.fillStyle = grad;
          fctx.fillRect(0, 0, fw, fh);
        }
      : null
  );

  // Morph top-left header text cleanly: fade out "Eliminated" then slide/fade in "X ELIMS"
  if (inSwap) {
    const uiScale = drawW / badgeSet.baseCanvas.width;
    const headerX = -drawW / 2 + 248 * uiScale;
    const headerY = -drawH / 2 + 48 * uiScale;
    const outProgress = clamp((elapsedMs - swapStart) / 300);
    const inProgress = clamp((elapsedMs - (swapStart + 320)) / 380);

    ctx.shadowColor = 'transparent';
    ctx.save();
    ctx.scale(uiScale, uiScale);
    const scaledX = headerX / uiScale;
    const scaledY = headerY / uiScale;

    if (outProgress < 1) {
      const eOut = easeOutCubic(outProgress);
      ctx.save();
      ctx.globalAlpha *= 1 - eOut;
      ctx.translate(-eOut * 10, -eOut * 14);
      drawElimHeaderText(ctx, 'Eliminated', scaledX, scaledY, 360);
      ctx.restore();
    }

    if (inProgress > 0) {
      const eIn = easeOutCubic(inProgress);
      const pop = 1 + 0.08 * (1 - eIn);
      ctx.save();
      ctx.globalAlpha *= eIn;
      ctx.translate(scaledX, scaledY + (1 - eIn) * 16);
      ctx.scale(pop, pop);
      drawElimHeaderText(ctx, badgeSet.killsLabel, 0, 0, 360);
      ctx.restore();
    }

    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

function drawBroadcastHeaderPill(ctx, accent, sceneName, subtitle, eventTitle, y = 44) {
  ctx.save();
  const titleStr = String(sceneName || 'LIVE').toUpperCase();
  const subStr = String(subtitle || eventTitle || '').toUpperCase();
  ctx.font = '800 20px "Geist", system-ui, sans-serif';
  const titleW = ctx.measureText(titleStr).width;
  ctx.font = '600 13px "Geist Mono", monospace';
  const subW = subStr ? ctx.measureText(subStr).width : 0;
  const pillW = Math.min(920, Math.max(360, titleW + subW + 110));
  const x = (STAGE_WIDTH - pillW) / 2;
  const h = 54;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 22;
  drawRoundedRect(ctx, x, y, pillW, h, 14);
  ctx.fillStyle = 'rgba(10, 10, 12, 0.92)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x + 24, y + h / 2, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 19px "Geist", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleStr, x + 40, y + h / 2 + 0.5);

  if (subStr) {
    ctx.fillStyle = accent;
    ctx.font = '600 13px "Geist Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(subStr, x + pillW - 22, y + h / 2 + 0.5);
  }
  ctx.restore();
}

export function renderActiveScene(ctx, config, scene, timeMs) {
  if (!scene) return;
  if (scene.imageDataUrl) {
    const sceneImg = getCachedImage(scene.imageDataUrl);
    if (sceneImg) {
      ctx.drawImage(sceneImg, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }
    return;
  }

  const accent = config?.primaryAccent || config?.stinger?.primaryColor || '#FACC15';
  const eventTitle = String(config?.eventTitle || 'TOURNAMENT BROADCAST').toUpperCase();
  const sceneName = String(scene.name || 'SCENE').toUpperCase();
  const subtitle = String(scene.subtitle || '').toUpperCase();
  const kind = scene.kind || 'custom';
  const emblemImg = getCachedImage(config?.stinger?.emblemDataUrl);
  const pulse = 0.5 + 0.5 * Math.sin(timeMs / 650);

  switch (kind) {
    case 'starting-soon': {
      const boxW = 920;
      const boxH = 350;
      const x = (STAGE_WIDTH - boxW) / 2;
      const y = 340;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.78)';
      ctx.shadowBlur = 40;
      drawRoundedRect(ctx, x, y, boxW, boxH, 24);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.90)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.stroke();

      // Top accent line
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, x + 28, y + 26, 86, 6, 3);
      ctx.fill();

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '700 14px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(eventTitle, x + 128, y + 29);

      if (emblemImg) {
        const ratio = Math.min(180 / emblemImg.naturalWidth, 110 / emblemImg.naturalHeight);
        const dw = emblemImg.naturalWidth * ratio;
        const dh = emblemImg.naturalHeight * ratio;
        ctx.drawImage(emblemImg, x + boxW - dw - 34, y + 24, dw, dh);
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 72px "Geist", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(sceneName, x + 36, y + 102);

      ctx.fillStyle = accent;
      ctx.font = '700 20px "Geist Mono", monospace';
      ctx.fillText(subtitle || 'BERSIAP SEDIA • LOBBY AKAN BERMULA', x + 38, y + 194);

      // Live status footer strip inside card
      drawRoundedRect(ctx, x + 36, y + boxH - 68, boxW - 72, 40, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.fillStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.45})`;
      ctx.beginPath();
      ctx.arc(x + 60, y + boxH - 48, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E4E4E7';
      ctx.font = '600 14px "Geist Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('STANDBY BROADCAST FEED • SILA KEKAL DI SALURAN INI', x + 78, y + boxH - 47.5);
      ctx.restore();
      break;
    }

    case 'in-game-flight': {
      drawBroadcastHeaderPill(
        ctx,
        accent,
        sceneName,
        `${config?.standings?.matchLabel || 'MATCH LIVE'} • ${subtitle || 'FLIGHT PATH'}`,
        eventTitle,
        42
      );
      break;
    }

    case 'caster': {
      drawBroadcastHeaderPill(ctx, accent, sceneName, subtitle || eventTitle, eventTitle, 38);
      // Dual transparent camera frame cutouts for OBS camera sources underneath
      const frameW = 790;
      const frameH = 540;
      const gap = 80;
      const startX = (STAGE_WIDTH - (frameW * 2 + gap)) / 2;
      const frameY = 180;
      ['CASTER 1', 'CASTER 2'].forEach((label, i) => {
        const fx = startX + i * (frameW + gap);
        ctx.save();
        drawRoundedRect(ctx, fx, frameY, frameW, frameH, 22);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.20)';
        ctx.stroke();

        // Top corner accent edge
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, fx + 24, frameY - 3, 120, 6, 3);
        ctx.fill();

        // Lower nameplate bar
        drawRoundedRect(ctx, fx + 24, frameY + frameH - 72, 290, 48, 12);
        ctx.fillStyle = 'rgba(10, 10, 12, 0.92)';
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = accent;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 18px "Geist", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, fx + 44, frameY + frameH - 48);
        ctx.restore();
      });
      break;
    }

    case 'ingame-map': {
      // Compact side & top tactical frame keeping center map transparent for OBS capture
      drawBroadcastHeaderPill(ctx, accent, sceneName, subtitle || 'TACTICAL ZONE FEED', eventTitle, 38);
      const panelW = 300;
      const panelH = 210;
      const px = 56;
      const py = STAGE_HEIGHT - panelH - 110;
      ctx.save();
      drawRoundedRect(ctx, px, py, panelW, panelH, 16);
      ctx.fillStyle = 'rgba(10, 10, 12, 0.88)';
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = '700 12px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('MAP TELEMETRY', px + 20, py + 18);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 22px "Geist", system-ui, sans-serif';
      ctx.fillText(config?.standings?.matchLabel || 'ERANGEL • LIVE', px + 20, py + 44);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '500 13px "Geist", system-ui, sans-serif';
      ctx.fillText('Letak Map Capture di bawah layer ini.', px + 20, py + 84);
      ctx.fillText('Safe zone & rotasi pasukan live.', px + 20, py + 106);

      if (emblemImg) {
        const ratio = Math.min(110 / emblemImg.naturalWidth, 44 / emblemImg.naturalHeight);
        ctx.drawImage(emblemImg, px + 20, py + panelH - 60, emblemImg.naturalWidth * ratio, emblemImg.naturalHeight * ratio);
      }
      ctx.restore();
      break;
    }

    case 'standings': {
      const sorted = computeStandingsSorted(config?.standings).slice(0, 16);
      const { fx, now } = getStandingsMotionState(ctx, sorted);
      const boardW = 1540;
      const boardH = 740;
      const bx = (STAGE_WIDTH - boardW) / 2;
      const by = 160;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 42;
      drawRoundedRect(ctx, bx, by, boardW, boardH, 22);
      ctx.fillStyle = 'rgba(9, 9, 12, 0.94)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.stroke();

      // Header bar
      ctx.save();
      drawRoundedRect(ctx, bx, by, boardW, boardH, 22);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(bx, by, boardW, 92);
      ctx.fillStyle = accent;
      ctx.fillRect(bx, by, 8, 92);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(bx, by + 92, boardW, 1);
      ctx.restore();

      ctx.fillStyle = accent;
      ctx.font = '700 13px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(config?.standings?.matchLabel || 'MATCH STANDINGS', bx + 28, by + 20);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 34px "Geist", system-ui, sans-serif';
      ctx.fillText(sceneName, bx + 28, by + 40);

      if (emblemImg) {
        const ratio = Math.min(140 / emblemImg.naturalWidth, 62 / emblemImg.naturalHeight);
        const dw = emblemImg.naturalWidth * ratio;
        const dh = emblemImg.naturalHeight * ratio;
        ctx.drawImage(emblemImg, bx + boardW - dw - 28, by + (92 - dh) / 2, dw, dh);
      }

      // Split into 2 clean columns (1-8 Left, 9-16 Right)
      const colW = (boardW - 76) / 2;
      const startY = by + 114;
      const rowH = 66;
      const gapY = 8;

      for (let c = 0; c < 2; c++) {
        const colX = bx + 24 + c * (colW + 28);
        // Column header
        ctx.fillStyle = '#71717A';
        ctx.font = '700 12px "Geist Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('#', colX + 18, startY + 12);
        ctx.fillText('SQUAD', colX + 66, startY + 12);
        ctx.textAlign = 'right';
        ctx.fillText('WWCD', colX + colW - 210, startY + 12);
        ctx.fillText('PLACE', colX + colW - 140, startY + 12);
        ctx.fillText('KILL', colX + colW - 76, startY + 12);
        ctx.fillText('PTS', colX + colW - 18, startY + 12);

        const slice = sorted.slice(c * 8, c * 8 + 8);
        slice.forEach((row, rIdx) => {
          const overallRank = c * 8 + rIdx + 1;
          const targetRy = startY + 28 + rIdx * (rowH + gapY);
          const motion = fx.get(row.id);
          let ry = targetRy;
          if (motion) {
            const slideT = clamp((now - motion.changedAt) / RANK_SLIDE_DURATION_MS);
            if (slideT < 1 && Math.floor(motion.fromIdx / 8) === c && motion.fromIdx < 16) {
              const fromLocal = motion.fromIdx % 8;
              const fromRy = startY + 28 + fromLocal * (rowH + gapY);
              ry = fromRy + (targetRy - fromRy) * easeOutCubic(slideT);
            }
          }

          const isTop1 = overallRank === 1;
          drawRoundedRect(ctx, colX, ry, colW, rowH, 12);
          ctx.fillStyle = isTop1 ? 'rgba(250, 204, 21, 0.14)' : 'rgba(255, 255, 255, 0.03)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = isTop1 ? accent : 'rgba(255, 255, 255, 0.08)';
          ctx.stroke();

          if (motion && (motion.rankDelta !== 0 || motion.ptsDelta !== 0)) {
            drawRankChangeGlow(ctx, colX, ry, colW, rowH, 12, motion, now);
          }

          ctx.fillStyle = isTop1 ? accent : overallRank <= 3 ? '#FFFFFF' : '#A1A1AA';
          ctx.font = '800 20px "Geist Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(String(overallRank).padStart(2, '0'), colX + 16, ry + rowH / 2 + 1);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 21px "Geist", system-ui, sans-serif';
          const name = row.teamName.toUpperCase().slice(0, 18);
          ctx.fillText(name, colX + 66, ry + rowH / 2 + 1);

          if (motion && motion.rankDelta !== 0 && now - motion.changedAt < RANK_FX_DURATION_MS) {
            const nameW = ctx.measureText(name).width;
            const up = motion.rankDelta > 0;
            ctx.fillStyle = up ? '#D7FF00' : '#FB7185';
            ctx.font = '800 13px "Geist Mono", monospace';
            ctx.fillText(
              `${up ? '▲' : '▼'}${Math.abs(motion.rankDelta)}`,
              Math.min(colX + colW - 258, colX + 76 + nameW),
              ry + rowH / 2 + 1
            );
          }

          ctx.font = '700 18px "Geist Mono", monospace';
          ctx.textAlign = 'right';
          ctx.fillStyle = row.wwcd > 0 ? accent : '#52525B';
          ctx.fillText(String(row.wwcd), colX + colW - 210, ry + rowH / 2 + 1);

          ctx.fillStyle = '#D4D4D8';
          ctx.fillText(String(row.placePts), colX + colW - 140, ry + rowH / 2 + 1);

          ctx.fillStyle = '#D4D4D8';
          ctx.fillText(String(row.kills), colX + colW - 76, ry + rowH / 2 + 1);

          ctx.fillStyle =
            motion && motion.rankDelta > 0 && now - motion.changedAt < 1800
              ? '#D7FF00'
              : isTop1
              ? accent
              : '#FFFFFF';
          ctx.font = '900 22px "Geist Mono", monospace';
          ctx.fillText(String(row.totalPts), colX + colW - 18, ry + rowH / 2 + 1);
        });
      }
      ctx.restore();
      break;
    }

    case 'point-system': {
      const cardW = 1220;
      const cardH = 600;
      const cx = (STAGE_WIDTH - cardW) / 2;
      const cy = 200;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 40;
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 24);
      ctx.fillStyle = 'rgba(9, 9, 12, 0.94)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = '700 14px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(eventTitle, cx + 40, cy + 32);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 40px "Geist", system-ui, sans-serif';
      ctx.fillText(sceneName, cx + 40, cy + 58);

      if (emblemImg) {
        const ratio = Math.min(150 / emblemImg.naturalWidth, 72 / emblemImg.naturalHeight);
        ctx.drawImage(emblemImg, cx + cardW - emblemImg.naturalWidth * ratio - 40, cy + 32, emblemImg.naturalWidth * ratio, emblemImg.naturalHeight * ratio);
      }

      const items = [
        { pos: '#1 WWCD', pts: '10 PTS', highlight: true },
        { pos: '#2 PLACE', pts: '6 PTS' },
        { pos: '#3 PLACE', pts: '5 PTS' },
        { pos: '#4 PLACE', pts: '4 PTS' },
        { pos: '#5 PLACE', pts: '3 PTS' },
        { pos: '#6 PLACE', pts: '2 PTS' },
        { pos: '#7 – #8', pts: '1 PT' },
        { pos: '#9 – #16+', pts: '0 PTS' },
      ];
      const tileW = (cardW - 120) / 4;
      const tileH = 112;
      items.forEach((it, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const tx = cx + 40 + col * (tileW + 13);
        const ty = cy + 134 + row * (tileH + 14);
        drawRoundedRect(ctx, tx, ty, tileW, tileH, 14);
        ctx.fillStyle = it.highlight ? 'rgba(250, 204, 21, 0.16)' : 'rgba(255,255,255,0.035)';
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = it.highlight ? accent : 'rgba(255,255,255,0.09)';
        ctx.stroke();

        ctx.fillStyle = it.highlight ? accent : '#A1A1AA';
        ctx.font = '700 14px "Geist Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(it.pos, tx + 20, ty + 20);

        ctx.fillStyle = it.highlight ? accent : '#FFFFFF';
        ctx.font = '900 34px "Geist Mono", monospace';
        ctx.fillText(it.pts, tx + 20, ty + 50);
      });

      // Elimination Point Banner + Tiebreaker note
      drawRoundedRect(ctx, cx + 40, cy + 394, cardW - 80, 92, 16);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.font = '900 30px "Geist", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('ELIMINATION = 1 POINT PER KILL', cx + 70, cy + 440);

      ctx.font = '700 16px "Geist Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText('OFFICIAL PMGC SCORING', cx + cardW - 70, cy + 440);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '600 15px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('TIEBREAKER: TOTAL PTS → PLACEMENT PTS → ELIMS → WWCD → BEST RANK', cx + 42, cy + 536);
      ctx.restore();
      break;
    }

    case 'intermission': {
      const cardW = 860;
      const cardH = 300;
      const x = (STAGE_WIDTH - cardW) / 2;
      const y = 170;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 36;
      drawRoundedRect(ctx, x, y, cardW, cardH, 22);
      ctx.fillStyle = 'rgba(9, 9, 12, 0.90)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.stroke();

      if (emblemImg) {
        const ratio = Math.min(180 / emblemImg.naturalWidth, 100 / emblemImg.naturalHeight);
        const dw = emblemImg.naturalWidth * ratio;
        const dh = emblemImg.naturalHeight * ratio;
        ctx.drawImage(emblemImg, x + cardW - dw - 34, y + 32, dw, dh);
      }

      ctx.fillStyle = accent;
      ctx.font = '700 14px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(eventTitle, x + 36, y + 34);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 60px "Geist", system-ui, sans-serif';
      ctx.fillText(sceneName, x + 36, y + 66);

      ctx.fillStyle = '#D4D4D8';
      ctx.font = '600 18px "Geist Mono", monospace';
      ctx.fillText(subtitle || 'REHAT SEBENTAR • MATCH SETERUSNYA AKAN BERMULA', x + 36, y + 148);

      drawRoundedRect(ctx, x + 36, y + 210, 310, 42, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.font = '700 15px "Geist Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(config?.standings?.matchLabel || 'UP NEXT • ERANGEL', x + 56, y + 231);
      ctx.restore();
      break;
    }

    default: {
      drawBroadcastHeaderPill(ctx, accent, sceneName, subtitle || eventTitle, eventTitle, 42);
      break;
    }
  }
}
