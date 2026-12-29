/**
 * Pure Canvas 2D 3D Extruded Logo Stinger Transition Engine.
 * Turns ANY uploaded transparent PNG/SVG/JPG logo into a thick, metallic 3D
 * spinning broadcast stinger transition (zero WebGL / zero Three.js overhead).
 * Supports transparent alpha export directly into OBS Stinger Transitions.
 */

export const STINGER3D_WIDTH = 1920;
export const STINGER3D_HEIGHT = 1080;

export const DEFAULT_STINGER3D = {
  // Persisted optional logo (compressed data URL <= 420px)
  logoDataUrl: '',

  // Logo & 3D Extrusion
  logoFaceMode: 'tint', // 'tint' | 'original' | 'gradient'
  logoSize: 280, // Hero height px at 1080p
  extrusionDepth: 48, // 3D wall thickness (8..110)
  bevelThickness: 2, // Rim divider slices (0..5)
  specularIntensity: 78, // 0..100
  startAngleDeg: 84, // 25..88
  rotateDir: 'ltr', // 'ltr' | 'rtl'
  showLockup: true,
  splitSide: 'left', // 'left' | 'right' (where logo slides when text opens)
  splitOffsetX: 255, // px shift at 1080p (80..420)
  lockupGap: 48, // px between logo and text block (12..120)

  // Colors (14 granular designer controls)
  faceColor1: '#F7FAFB',
  faceColor2: '#CFE0E3',
  wallColor1: '#35D0D8',
  wallColor2: '#0E7B86',
  bevelColor: '#123840',
  bgColor1: '#072227',
  bgColor2: '#0E424A',
  bgAngle: 135,
  stripeColor: '#2DD4BF',
  watermarkColor: '#FFFFFF',
  chevronColor: '#38BDF8',
  titleColor: '#FFFFFF',
  badgeBgColor: '#FFFFFF',
  badgeTextColor: '#072227',

  // Lockup Texts & Typography
  line1: 'PUBG MOBILE',
  line2: 'GLOBAL OPEN',
  line3: 'GRAND FINALS',
  watermarkText: 'SCRIMHUB ESPORTS',
  fontFamily: 'Barlow Condensed',
  titleSize: 78,
  titleLineHeight: 1.02,
  badgeSize: 42,
  letterSpacing: 3,
  badgePadX: 28,
  badgePadY: 10,
  badgeRadius: 0,
  badgeSkew: 0,
  showBadge: true,

  // Background, Wipe & FX
  bgMode: 'textured', // 'textured' | 'gradient' | 'solid' | 'alpha'
  wipeStyle: 'center-doors', // 'center-doors' | 'angled-slash' | 'slide-left' | 'radial' | 'fade'
  fxStripes: true,
  stripeOpacity: 10,
  fxWatermark: true,
  watermarkOpacity: 9,
  fxChevrons: true,
  fxFaceSheen: true,
  fxWallSpecular: true,
  fxDropShadow: true,
  fxDepthBlur: true,
  depthBlurPx: 22, // Optical DoF blur strength (0..48px) when logo flies close to camera

  // Producer Timings (ms)
  inMs: 230, // Phase 1: fly-in & seal wipe (exact OBS cut point)
  spinMs: 310, // Phase 2: 3D zoom-back & spin settle
  splitMs: 210, // Phase 3: lockup slide & mask reveal
  holdMs: 420, // Phase 4: clean readable hold
  outMs: 450, // Phase 5: collapse & fly-through open
  speed: 1.0,
};

export const STINGER3D_PALETTES = [
  {
    name: 'PMGO Teal',
    dot: '#2DD4BF',
    patch: {
      faceColor1: '#F7FAFB',
      faceColor2: '#CFE0E3',
      wallColor1: '#35D0D8',
      wallColor2: '#0E7B86',
      bevelColor: '#123840',
      bgColor1: '#072227',
      bgColor2: '#0E424A',
      stripeColor: '#2DD4BF',
      watermarkColor: '#FFFFFF',
      chevronColor: '#38BDF8',
      titleColor: '#FFFFFF',
      badgeBgColor: '#FFFFFF',
      badgeTextColor: '#072227',
    },
  },
  {
    name: 'Crimson Pro',
    dot: '#E11D48',
    patch: {
      faceColor1: '#FFFFFF',
      faceColor2: '#E4E4E7',
      wallColor1: '#F43F5E',
      wallColor2: '#9F1239',
      bevelColor: '#450A0A',
      bgColor1: '#140507',
      bgColor2: '#3B0A14',
      stripeColor: '#FB7185',
      watermarkColor: '#FFFFFF',
      chevronColor: '#F43F5E',
      titleColor: '#FFFFFF',
      badgeBgColor: '#F43F5E',
      badgeTextColor: '#FFFFFF',
    },
  },
  {
    name: 'PMGC Gold',
    dot: '#F59E0B',
    patch: {
      faceColor1: '#FFFBEB',
      faceColor2: '#FDE68A',
      wallColor1: '#FBBF24',
      wallColor2: '#B45309',
      bevelColor: '#451A03',
      bgColor1: '#120C04',
      bgColor2: '#2E1E06',
      stripeColor: '#FCD34D',
      watermarkColor: '#FDE68A',
      chevronColor: '#F59E0B',
      titleColor: '#FFFFFF',
      badgeBgColor: '#F59E0B',
      badgeTextColor: '#0C0A09',
    },
  },
  {
    name: 'Scrim Volt',
    dot: '#D7FF00',
    patch: {
      faceColor1: '#FFFFFF',
      faceColor2: '#ECFCCB',
      wallColor1: '#D7FF00',
      wallColor2: '#65A30D',
      bevelColor: '#1A2E05',
      bgColor1: '#070A05',
      bgColor2: '#17220B',
      stripeColor: '#D7FF00',
      watermarkColor: '#ECFCCB',
      chevronColor: '#D7FF00',
      titleColor: '#FFFFFF',
      badgeBgColor: '#D7FF00',
      badgeTextColor: '#09090B',
    },
  },
  {
    name: 'Royal Violet',
    dot: '#A855F7',
    patch: {
      faceColor1: '#FAF5FF',
      faceColor2: '#E9D5FF',
      wallColor1: '#C084FC',
      wallColor2: '#6B21A8',
      bevelColor: '#2E1065',
      bgColor1: '#0E0518',
      bgColor2: '#251042',
      stripeColor: '#C084FC',
      watermarkColor: '#E9D5FF',
      chevronColor: '#A855F7',
      titleColor: '#FFFFFF',
      badgeBgColor: '#FFFFFF',
      badgeTextColor: '#2E1065',
    },
  },
  {
    name: 'Obsidian Mono',
    dot: '#E4E4E7',
    patch: {
      faceColor1: '#FFFFFF',
      faceColor2: '#A1A1AA',
      wallColor1: '#D4D4D8',
      wallColor2: '#52525B',
      bevelColor: '#18181B',
      bgColor1: '#09090B',
      bgColor2: '#18181B',
      stripeColor: '#FFFFFF',
      watermarkColor: '#FFFFFF',
      chevronColor: '#A1A1AA',
      titleColor: '#FFFFFF',
      badgeBgColor: '#FFFFFF',
      badgeTextColor: '#09090B',
    },
  },
];

const HEX6_RE = /^#[0-9a-f]{6}$/i;

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normHex(v, fallback) {
  const s = String(v ?? '').trim();
  return HEX6_RE.test(s) ? s.toUpperCase() : fallback;
}

function normStr(v, fallback, maxLen = 48) {
  if (v === undefined || v === null) return fallback;
  return String(v).slice(0, maxLen);
}

function hexToRgb(hex) {
  const m = String(hex || '#FFFFFF')
    .replace('#', '')
    .match(/^([0-9a-f]{6})$/i);
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t) => t * t * t;
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function mergeStinger3d(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_STINGER3D;
  const rawLogo = String(r.logoDataUrl || '').trim();
  return {
    logoDataUrl: rawLogo.length <= 220000 ? rawLogo : '',

    logoFaceMode: ['tint', 'original', 'gradient'].includes(r.logoFaceMode)
      ? r.logoFaceMode
      : d.logoFaceMode,
    logoSize: Math.round(clampNum(r.logoSize, 120, 480, d.logoSize)),
    extrusionDepth: Math.round(clampNum(r.extrusionDepth, 8, 120, d.extrusionDepth)),
    bevelThickness: Math.round(clampNum(r.bevelThickness, 0, 5, d.bevelThickness)),
    specularIntensity: Math.round(clampNum(r.specularIntensity, 0, 100, d.specularIntensity)),
    startAngleDeg: Math.round(clampNum(r.startAngleDeg, 25, 88, d.startAngleDeg)),
    rotateDir: r.rotateDir === 'rtl' ? 'rtl' : 'ltr',
    showLockup: r.showLockup !== false,
    splitSide: r.splitSide === 'right' ? 'right' : 'left',
    splitOffsetX: Math.round(clampNum(r.splitOffsetX, 80, 460, d.splitOffsetX)),
    lockupGap: Math.round(clampNum(r.lockupGap, 16, 130, d.lockupGap)),

    faceColor1: normHex(r.faceColor1, d.faceColor1),
    faceColor2: normHex(r.faceColor2, d.faceColor2),
    wallColor1: normHex(r.wallColor1, d.wallColor1),
    wallColor2: normHex(r.wallColor2, d.wallColor2),
    bevelColor: normHex(r.bevelColor, d.bevelColor),
    bgColor1: normHex(r.bgColor1, d.bgColor1),
    bgColor2: normHex(r.bgColor2, d.bgColor2),
    bgAngle: Math.round(clampNum(r.bgAngle, 0, 360, d.bgAngle)),
    stripeColor: normHex(r.stripeColor, d.stripeColor),
    watermarkColor: normHex(r.watermarkColor, d.watermarkColor),
    chevronColor: normHex(r.chevronColor, d.chevronColor),
    titleColor: normHex(r.titleColor, d.titleColor),
    badgeBgColor: normHex(r.badgeBgColor, d.badgeBgColor),
    badgeTextColor: normHex(r.badgeTextColor, d.badgeTextColor),

    line1: normStr(r.line1, d.line1, 32),
    line2: normStr(r.line2, d.line2, 32),
    line3: normStr(r.line3, d.line3, 32),
    watermarkText: normStr(r.watermarkText, d.watermarkText, 36),
    fontFamily: normStr(r.fontFamily, d.fontFamily, 40) || d.fontFamily,
    titleSize: Math.round(clampNum(r.titleSize, 36, 128, d.titleSize)),
    titleLineHeight: Number(clampNum(r.titleLineHeight, 0.85, 1.35, d.titleLineHeight).toFixed(2)),
    badgeSize: Math.round(clampNum(r.badgeSize, 20, 72, d.badgeSize)),
    letterSpacing: Math.round(clampNum(r.letterSpacing, -2, 16, d.letterSpacing)),
    badgePadX: Math.round(clampNum(r.badgePadX, 10, 64, d.badgePadX)),
    badgePadY: Math.round(clampNum(r.badgePadY, 4, 28, d.badgePadY)),
    badgeRadius: Math.round(clampNum(r.badgeRadius, 0, 32, d.badgeRadius)),
    badgeSkew: Math.round(clampNum(r.badgeSkew, -20, 20, d.badgeSkew)),
    showBadge: r.showBadge !== false,

    bgMode: ['textured', 'gradient', 'solid', 'alpha'].includes(r.bgMode) ? r.bgMode : d.bgMode,
    wipeStyle: ['center-doors', 'angled-slash', 'slide-left', 'radial', 'fade'].includes(r.wipeStyle)
      ? r.wipeStyle
      : d.wipeStyle,
    fxStripes: r.fxStripes !== false,
    stripeOpacity: Math.round(clampNum(r.stripeOpacity, 0, 35, d.stripeOpacity)),
    fxWatermark: r.fxWatermark !== false,
    watermarkOpacity: Math.round(clampNum(r.watermarkOpacity, 0, 30, d.watermarkOpacity)),
    fxChevrons: r.fxChevrons !== false,
    fxFaceSheen: r.fxFaceSheen !== false,
    fxWallSpecular: r.fxWallSpecular !== false,
    fxDropShadow: r.fxDropShadow !== false,
    fxDepthBlur: r.fxDepthBlur !== false,
    depthBlurPx: Math.round(clampNum(r.depthBlurPx, 0, 48, d.depthBlurPx)),

    inMs: Math.round(clampNum(r.inMs, 100, 900, d.inMs)),
    spinMs: Math.round(clampNum(r.spinMs, 140, 1100, d.spinMs)),
    splitMs: Math.round(clampNum(r.splitMs, 100, 700, d.splitMs)),
    holdMs: Math.round(clampNum(r.holdMs, 0, 3000, d.holdMs)),
    outMs: Math.round(clampNum(r.outMs, 180, 1100, d.outMs)),
    speed: Number(clampNum(r.speed, 0.5, 1.8, d.speed).toFixed(2)),
  };
}

/**
 * Exact phase boundary calculator (also feeds OBS Transition Point readout).
 */
export function getStinger3dMetrics(rawCfg) {
  const cfg = rawCfg || DEFAULT_STINGER3D;
  const inMs = Math.max(100, Number(cfg.inMs) || 230);
  const spinMs = Math.max(140, Number(cfg.spinMs) || 310);
  const splitMs = Math.max(100, Number(cfg.splitMs) || 210);
  const holdMs = Math.max(0, Number(cfg.holdMs) || 0);
  const outMs = Math.max(180, Number(cfg.outMs) || 450);

  const cutMs = inMs;
  const settleMs = cutMs + spinMs;
  const holdStartMs = settleMs + splitMs;
  const collapseMs = holdStartMs + holdMs;
  const totalMs = collapseMs + outMs;
  const cutPointRatio = totalMs > 0 ? cutMs / totalMs : 0.15;

  return {
    inMs,
    spinMs,
    splitMs,
    holdMs,
    outMs,
    cutMs,
    settleMs,
    holdStartMs,
    collapseMs,
    totalMs,
    cutPointRatio,
    obsCutMsAtSpeed: Math.round(cutMs / Math.max(0.5, Number(cfg.speed) || 1)),
    obsTotalMsAtSpeed: Math.round(totalMs / Math.max(0.5, Number(cfg.speed) || 1)),
  };
}

/**
 * Sleek default geometric esports crest rendered when no org PNG is uploaded yet.
 * Inspired by sharp winged shield / monogram marks so any organization immediately
 * previews authentic 3D extrusion depth and bevels.
 */
export function makeDefaultStingerEmblem() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 400;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.translate(200, 200);
  ctx.fillStyle = '#FFFFFF';

  // Left sweeping wing blade
  ctx.beginPath();
  ctx.moveTo(-98, -74);
  ctx.quadraticCurveTo(-132, 34, -18, 152);
  ctx.lineTo(14, 122);
  ctx.quadraticCurveTo(-78, 36, -68, -42);
  ctx.closePath();
  ctx.fill();

  // Upper crest / helmet fin
  ctx.beginPath();
  ctx.moveTo(-58, -68);
  ctx.quadraticCurveTo(-30, -142, 46, -158);
  ctx.lineTo(54, -126);
  ctx.lineTo(30, -110);
  ctx.lineTo(42, -92);
  ctx.lineTo(-24, -44);
  ctx.closePath();
  ctx.fill();

  // Inner sharp geometric core (G / S esports blade)
  ctx.beginPath();
  ctx.moveTo(-36, 12);
  ctx.lineTo(38, -56);
  ctx.lineTo(86, -12);
  ctx.quadraticCurveTo(106, 48, 22, 120);
  ctx.lineTo(-8, 92);
  ctx.quadraticCurveTo(48, 42, 44, -2);
  ctx.lineTo(14, -24);
  ctx.lineTo(-18, 28);
  ctx.closePath();
  ctx.fill();

  // Right outer fang
  ctx.beginPath();
  ctx.moveTo(82, -32);
  ctx.quadraticCurveTo(142, 22, 92, 108);
  ctx.lineTo(74, 88);
  ctx.quadraticCurveTo(106, 26, 66, -10);
  ctx.closePath();
  ctx.fill();

  return c;
}

function resolveFontFamily(name) {
  const clean = String(name || 'Barlow Condensed').trim();
  if (!clean || clean === 'default') {
    return '"Barlow Condensed", "Oswald", "Arial Narrow", sans-serif';
  }
  return `"${clean}", "Barlow Condensed", "Oswald", sans-serif`;
}

/**
 * Isolated per-canvas 3D logo stinger renderer with pre-baked logo slice buffers.
 */
export function createStinger3dRenderer() {
  const MASK_SIZE = 640;
  const BLUR_SCALE = 0.5;
  const frontCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const bevelCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const wallTintCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const sheenCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const silhouetteCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const logoPassCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;

  [frontCanvas, bevelCanvas, wallTintCanvas, sheenCanvas, silhouetteCanvas].forEach((c) => {
    if (c) {
      c.width = MASK_SIZE;
      c.height = MASK_SIZE;
    }
  });
  if (logoPassCanvas) {
    logoPassCanvas.width = Math.round(STINGER3D_WIDTH * BLUR_SCALE);
    logoPassCanvas.height = Math.round(STINGER3D_HEIGHT * BLUR_SCALE);
  }

  const fCtx = frontCanvas?.getContext('2d') || null;
  const bCtx = bevelCanvas?.getContext('2d') || null;
  const wCtx = wallTintCanvas?.getContext('2d') || null;
  const sCtx = sheenCanvas?.getContext('2d') || null;
  const silCtx = silhouetteCanvas?.getContext('2d') || null;
  const logoPassCtx = logoPassCanvas?.getContext('2d') || null;
  [fCtx, bCtx, wCtx, sCtx, silCtx, logoPassCtx].forEach((c) => {
    if (c) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
    }
  });

  let cachedLogoRef = null;
  let cachedBakeKey = '';
  let bakedOk = false;

  function ensureBakedMasks(logoSource, cfg) {
    const key = [
      cfg.logoFaceMode,
      cfg.faceColor1,
      cfg.faceColor2,
      cfg.bevelColor,
      cfg.wallColor1,
      cfg.wallColor2,
    ].join('|');
    if (cachedLogoRef === logoSource && cachedBakeKey === key) return bakedOk;

    cachedLogoRef = logoSource;
    cachedBakeKey = key;
    bakedOk = false;
    if (!logoSource || !silCtx || !fCtx || !bCtx || !wCtx) return false;

    const sw = logoSource.naturalWidth || logoSource.width || 0;
    const sh = logoSource.naturalHeight || logoSource.height || 0;
    if (!sw || !sh) return false;

    const pad = 16;
    const avail = MASK_SIZE - pad * 2;
    const ratio = Math.min(avail / sw, avail / sh);
    const dw = sw * ratio;
    const dh = sh * ratio;
    const dx = (MASK_SIZE - dw) / 2;
    const dy = (MASK_SIZE - dh) / 2;

    // 1. Clean silhouette buffer
    silCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    silCtx.drawImage(logoSource, dx, dy, dw, dh);

    // 2. Front face buffer
    fCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    if (cfg.logoFaceMode === 'original') {
      fCtx.drawImage(silhouetteCanvas, 0, 0);
    } else if (cfg.logoFaceMode === 'gradient') {
      const grad = fCtx.createLinearGradient(0, 0, 0, MASK_SIZE);
      grad.addColorStop(0, cfg.faceColor1);
      grad.addColorStop(1, cfg.faceColor2);
      fCtx.fillStyle = grad;
      fCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
      fCtx.globalCompositeOperation = 'destination-in';
      fCtx.drawImage(silhouetteCanvas, 0, 0);
      fCtx.globalCompositeOperation = 'source-over';
    } else {
      fCtx.fillStyle = cfg.faceColor1;
      fCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
      fCtx.globalCompositeOperation = 'destination-in';
      fCtx.drawImage(silhouetteCanvas, 0, 0);
      fCtx.globalCompositeOperation = 'source-over';
    }

    // 3. Bevel rim buffer
    bCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    bCtx.fillStyle = cfg.bevelColor;
    bCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
    bCtx.globalCompositeOperation = 'destination-in';
    bCtx.drawImage(silhouetteCanvas, 0, 0);
    bCtx.globalCompositeOperation = 'source-over';

    // 4. Base extrusion wall alpha buffer (re-tinted per slice with lighting)
    wCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    const wGrad = wCtx.createLinearGradient(0, 0, 0, MASK_SIZE);
    wGrad.addColorStop(0, cfg.wallColor1);
    wGrad.addColorStop(1, cfg.wallColor2);
    wCtx.fillStyle = wGrad;
    wCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
    wCtx.globalCompositeOperation = 'destination-in';
    wCtx.drawImage(silhouetteCanvas, 0, 0);
    wCtx.globalCompositeOperation = 'source-over';

    bakedOk = true;
    return true;
  }

  function applyWipeClip(ctx, cfg, closeProgress, openProgress) {
    const W = STINGER3D_WIDTH;
    const H = STINGER3D_HEIGHT;
    const amt = Math.max(0, Math.min(1, closeProgress * (1 - openProgress)));
    if (amt <= 0.001) return false;
    if (amt >= 0.999) {
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();
      return true;
    }

    ctx.beginPath();
    if (cfg.wipeStyle === 'angled-slash') {
      const slant = 280;
      if (openProgress <= 0) {
        const edge = (W + slant * 2) * closeProgress - slant;
        ctx.moveTo(0, 0);
        ctx.lineTo(edge + slant, 0);
        ctx.lineTo(edge, H);
        ctx.lineTo(0, H);
      } else {
        const edge = (W + slant * 2) * openProgress - slant;
        ctx.moveTo(edge + slant, 0);
        ctx.lineTo(W, 0);
        ctx.lineTo(W, H);
        ctx.lineTo(edge, H);
      }
      ctx.closePath();
      ctx.clip();
      return true;
    }

    if (cfg.wipeStyle === 'slide-left') {
      if (openProgress <= 0) {
        ctx.rect(0, 0, W * closeProgress, H);
      } else {
        const x = W * openProgress;
        ctx.rect(x, 0, W - x, H);
      }
      ctx.clip();
      return true;
    }

    if (cfg.wipeStyle === 'radial') {
      const maxR = Math.hypot(W, H) * 0.56;
      if (openProgress <= 0) {
        ctx.arc(W / 2, H / 2, maxR * closeProgress, 0, Math.PI * 2);
      } else {
        // Outer screen minus expanding inner cutout (evenodd)
        ctx.rect(0, 0, W, H);
        ctx.moveTo(W / 2 + maxR * openProgress, H / 2);
        ctx.arc(W / 2, H / 2, maxR * openProgress, 0, Math.PI * 2, true);
        ctx.clip('evenodd');
        return true;
      }
      ctx.clip();
      return true;
    }

    if (cfg.wipeStyle === 'fade') {
      ctx.rect(0, 0, W, H);
      ctx.clip();
      return true;
    }

    // Default: 'center-doors' (matches PMGO twin edge slam sealing smoothly!)
    if (openProgress <= 0) {
      const half = (W / 2) * closeProgress;
      const slant = 95 * (1 - closeProgress);
      // Left door
      ctx.moveTo(0, 0);
      ctx.lineTo(half + slant, 0);
      ctx.lineTo(half - slant, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      // Right door
      ctx.moveTo(W, 0);
      ctx.lineTo(W - half - slant, 0);
      ctx.lineTo(W - half + slant, H);
      ctx.lineTo(W, H);
      ctx.closePath();
    } else {
      const gap = (W / 2) * openProgress;
      const slant = 95 * (1 - openProgress);
      ctx.moveTo(0, 0);
      ctx.lineTo(W / 2 - gap + slant, 0);
      ctx.lineTo(W / 2 - gap - slant, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.moveTo(W, 0);
      ctx.lineTo(W / 2 + gap - slant, 0);
      ctx.lineTo(W / 2 + gap + slant, H);
      ctx.lineTo(W, H);
      ctx.closePath();
    }
    ctx.clip();
    return true;
  }

  function drawBackground(ctx, cfg, timeSec) {
    if (cfg.bgMode === 'alpha') return;
    const W = STINGER3D_WIDTH;
    const H = STINGER3D_HEIGHT;

    if (cfg.bgMode === 'solid') {
      ctx.fillStyle = cfg.bgColor1;
      ctx.fillRect(0, 0, W, H);
      return;
    }

    // Smooth directional gradient base
    const ang = (cfg.bgAngle * Math.PI) / 180;
    const dx = Math.cos(ang) * W * 0.5;
    const dy = Math.sin(ang) * H * 0.5;
    const g = ctx.createLinearGradient(W * 0.5 - dx, H * 0.5 - dy, W * 0.5 + dx, H * 0.5 + dy);
    g.addColorStop(0, cfg.bgColor1);
    g.addColorStop(0.52, cfg.bgColor2);
    g.addColorStop(1, cfg.bgColor1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial focus glow behind center emblem
    const rg = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.48);
    const [cr, cg, cb] = hexToRgb(cfg.wallColor1);
    rg.addColorStop(0, `rgba(${cr},${cg},${cb},0.20)`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    if (cfg.bgMode === 'gradient') return;

    // Textured broadcast background details
    if (cfg.fxStripes && cfg.stripeOpacity > 0) {
      const [sr, sg, sb] = hexToRgb(cfg.stripeColor);
      ctx.save();
      ctx.strokeStyle = `rgba(${sr},${sg},${sb},${(cfg.stripeOpacity / 100).toFixed(3)})`;
      ctx.lineWidth = 22;
      const drift = (timeSec * 48) % 64;
      for (let x = -H - 120; x < W + H + 120; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x + drift, H + 40);
        ctx.lineTo(x + drift + H * 0.92, -40);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (cfg.fxWatermark && cfg.watermarkOpacity > 0 && cfg.watermarkText) {
      const wmStr = `${String(cfg.watermarkText).toUpperCase()}   `;
      const [wr, wg, wb] = hexToRgb(cfg.watermarkColor);
      ctx.save();
      ctx.strokeStyle = `rgba(${wr},${wg},${wb},${(cfg.watermarkOpacity / 100).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.font = `900 132px ${resolveFontFamily(cfg.fontFamily)}`;
      ctx.textBaseline = 'middle';
      ctx.letterSpacing = '6px';
      const drift = timeSec * 36;

      // Top-left diagonal outline banner
      ctx.save();
      ctx.translate(-80, 290);
      ctx.rotate(-0.62);
      ctx.strokeText(wmStr.repeat(3), -drift, 0);
      ctx.restore();

      // Bottom-right diagonal outline banner
      ctx.save();
      ctx.translate(W - 640, H + 40);
      ctx.rotate(-0.62);
      ctx.strokeText(wmStr.repeat(3), drift * 0.8 - 120, 0);
      ctx.restore();
      ctx.restore();
    }

    if (cfg.fxChevrons) {
      const [chr, chg, chb] = hexToRgb(cfg.chevronColor);
      ctx.save();
      ctx.fillStyle = `rgba(${chr},${chg},${chb},0.16)`;
      const h = 48;
      const w = 28;
      const t = 12;
      for (let i = 0; i < 6; i += 1) {
        const ox = W - 260 + i * 38;
        const oy = H - 86;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + t, oy);
        ctx.lineTo(ox + w + t, oy + h / 2);
        ctx.lineTo(ox + t, oy + h);
        ctx.lineTo(ox, oy + h);
        ctx.lineTo(ox + w, oy + h / 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function draw3dExtrudedLogo(
    ctx,
    logoSource,
    cfg,
    cx,
    cy,
    displaySize,
    angleDeg,
    sheenProgress
  ) {
    if (!ensureBakedMasks(logoSource, cfg) || !frontCanvas || !bevelCanvas || !silhouetteCanvas) {
      return;
    }

    const rad = (angleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const absCos = Math.max(0.035, Math.abs(cosA));

    // Extrusion depth scaled proportionally to hero size; adapt slice count to projected depth so close-ups never stair-step
    const depthPx = cfg.extrusionDepth * (displaySize / 280);
    const projectedThickness = depthPx * Math.abs(sinA) * 1.45;
    const slices = Math.max(18, Math.min(72, Math.round(Math.max(18, projectedThickness * 0.72))));
    const bevelCount = Math.max(0, Math.min(5, cfg.bevelThickness));

    const w1 = hexToRgb(cfg.wallColor1);
    const w2 = hexToRgb(cfg.wallColor2);
    const specMul = cfg.fxWallSpecular ? cfg.specularIntensity / 100 : 0;

    // Perspective vertical scale boost as slices sit closer to camera
    const drawSlice = (canvasBuf, zNorm, alpha = 1, sliceScaleBoost = 1) => {
      const z = (zNorm - 0.5) * depthPx;
      const xOff = z * sinA * 1.45;
      const persp = (1 + (zNorm - 0.5) * 0.045 * (depthPx / 48)) * sliceScaleBoost;
      const drawW = displaySize * absCos * persp;
      const drawH = displaySize * persp;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(canvasBuf, cx + xOff - drawW / 2, cy - drawH / 2, drawW, drawH);
      ctx.restore();
    };

    // Subtle ground/depth shadow when facing camera
    if (cfg.fxDropShadow) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.48)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetX = -sinA * 22;
      ctx.shadowOffsetY = 16;
      drawSlice(bevelCanvas, 0.02, 0.42);
      ctx.restore();
    }

    // Back-to-front extrusion wall slices with cylindrical lighting + animated specular band
    for (let i = 0; i < slices; i += 1) {
      const zNorm = i / slices;
      // Moving specular highlight sweeps along the extruded thickness as the logo spins
      const specCenter = 0.52 + Math.sin(rad * 1.35) * 0.34;
      const dist = Math.abs(zNorm - specCenter);
      const specBand = Math.pow(Math.max(0, 1 - dist * 4.2), 3) * specMul;

      const shade = 0.42 + 0.58 * (0.35 + 0.65 * zNorm);
      let [r, g, b] = mixRgb(w2, w1, zNorm);
      r = Math.min(255, Math.round(r * shade + specBand * 185));
      g = Math.min(255, Math.round(g * shade + specBand * 205));
      b = Math.min(255, Math.round(b * shade + specBand * 210));

      if (sCtx && sheenCanvas) {
        sCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
        sCtx.globalCompositeOperation = 'destination-in';
        sCtx.drawImage(silhouetteCanvas, 0, 0);
        sCtx.globalCompositeOperation = 'source-over';
        drawSlice(sheenCanvas, zNorm, 1);
      } else {
        drawSlice(wallTintCanvas, zNorm, 1);
      }
    }

    // Thin dark metallic bevel dividing extrusion wall from bright front face
    if (bevelCount > 0) {
      for (let b = 0; b < bevelCount; b += 1) {
        const zn = 0.94 + (b / Math.max(1, bevelCount)) * 0.05;
        drawSlice(bevelCanvas, zn, 0.96);
      }
    }

    // Crisp Front Face (when facing viewer)
    if (cosA >= -0.05) {
      drawSlice(frontCanvas, 1.0, 1);

      // Diagonal specular sheen sweeping across the front face during hold
      if (cfg.fxFaceSheen && sheenProgress > 0 && sheenProgress < 1 && sCtx && sheenCanvas) {
        const sx = -MASK_SIZE * 0.5 + sheenProgress * MASK_SIZE * 2.0;
        sCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
        const sg = sCtx.createLinearGradient(sx - 60, 0, sx + 60, MASK_SIZE * 0.7);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, 'rgba(255,255,255,0.62)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        sCtx.fillStyle = sg;
        sCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
        sCtx.globalCompositeOperation = 'destination-in';
        sCtx.drawImage(silhouetteCanvas, 0, 0);
        sCtx.globalCompositeOperation = 'source-over';
        drawSlice(sheenCanvas, 1.005, 0.85);
      }
    }
  }

  function drawLockupText(ctx, cfg, logoCx, logoCy, revealP) {
    if (!cfg.showLockup || revealP <= 0.005) return;
    const isLeft = cfg.splitSide !== 'right';
    const fontStr = resolveFontFamily(cfg.fontFamily);
    const titleSz = cfg.titleSize;
    const lh = Math.round(titleSz * cfg.titleLineHeight);
    const badgeSz = cfg.badgeSize;

    const line1 = String(cfg.line1 || '').trim().toUpperCase();
    const line2 = String(cfg.line2 || '').trim().toUpperCase();
    const line3 = String(cfg.line3 || '').trim().toUpperCase();

    ctx.save();
    ctx.textBaseline = 'top';
    ctx.letterSpacing = `${cfg.letterSpacing}px`;

    // Measure text block width cleanly
    ctx.font = `800 ${titleSz}px ${fontStr}`;
    const w1 = line1 ? ctx.measureText(line1).width : 0;
    const w2 = line2 ? ctx.measureText(line2).width : 0;

    ctx.font = `800 ${badgeSz}px ${fontStr}`;
    const bTextW = line3 ? ctx.measureText(line3).width : 0;
    const badgeW = line3 ? bTextW + cfg.badgePadX * 2 : 0;
    const badgeH = badgeSz + cfg.badgePadY * 2;
    const blockW = Math.max(w1, w2, cfg.showBadge ? badgeW : 0, 120);

    const hasTop = Boolean(line1 || line2);
    const topH = (line1 ? lh : 0) + (line2 ? lh : 0);
    const gapBetween = hasTop && cfg.showBadge && line3 ? 16 : 0;
    const totalH = topH + gapBetween + (cfg.showBadge && line3 ? badgeH : 0);

    const halfLogo = cfg.logoSize * 0.44;
    const anchorX = isLeft
      ? logoCx + halfLogo + cfg.lockupGap
      : logoCx - halfLogo - cfg.lockupGap - blockW;
    const startY = logoCy - totalH / 2;

    // Sharp vertical mask-wipe clip (matches PMGO EECA Finals reveal!)
    const clipW = (blockW + 24) * revealP;
    ctx.beginPath();
    if (isLeft) {
      ctx.rect(anchorX - 10, startY - 24, clipW, totalH + 48);
    } else {
      ctx.rect(anchorX + blockW + 10 - clipW, startY - 24, clipW, totalH + 48);
    }
    ctx.clip();

    // Small smooth inner slide inside mask for premium kinetic inertia
    const slideOffset = (1 - revealP) * (isLeft ? -28 : 28);
    const drawX = anchorX + slideOffset;
    ctx.textAlign = isLeft ? 'left' : 'right';
    const textEdgeX = isLeft ? drawX : drawX + blockW;

    let curY = startY;
    ctx.fillStyle = cfg.titleColor;
    ctx.font = `800 ${titleSz}px ${fontStr}`;
    if (line1) {
      ctx.fillText(line1, textEdgeX, curY);
      curY += lh;
    }
    if (line2) {
      ctx.fillText(line2, textEdgeX, curY);
      curY += lh;
    }
    if (cfg.showBadge && line3) {
      curY += gapBetween;
      const bx = isLeft ? drawX : drawX + blockW - badgeW;
      ctx.save();
      if (cfg.badgeSkew !== 0) {
        const sk = Math.tan((cfg.badgeSkew * Math.PI) / 180);
        ctx.translate(bx + badgeW / 2, curY + badgeH / 2);
        ctx.transform(1, 0, sk, 1, 0, 0);
        ctx.translate(-(bx + badgeW / 2), -(curY + badgeH / 2));
      }
      ctx.fillStyle = cfg.badgeBgColor;
      ctx.beginPath();
      ctx.roundRect(bx, curY, badgeW, badgeH, cfg.badgeRadius);
      ctx.fill();

      ctx.fillStyle = cfg.badgeTextColor;
      ctx.font = `800 ${badgeSz}px ${fontStr}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(line3, bx + badgeW / 2, curY + badgeH / 2 + 1);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Renders a single stinger frame at timestamp `tMs` (0..totalMs).
   * Canvas is cleared to transparent alpha first so WebM export preserves exact alpha!
   */
  function renderFrame(ctx, tMs, rawCfg, logoSource = null) {
    if (!ctx) return;
    const cfg = rawCfg || DEFAULT_STINGER3D;
    const m = getStinger3dMetrics(cfg);
    const t = Math.max(0, Math.min(m.totalMs, tMs));
    const W = STINGER3D_WIDTH;
    const H = STINGER3D_HEIGHT;

    ctx.clearRect(0, 0, W, H);
    if (t <= 0 || t >= m.totalMs) return;

    const dirSign = cfg.rotateDir === 'rtl' ? -1 : 1;
    const splitSign = cfg.splitSide === 'right' ? 1 : -1;

    // 1. Background wipe close/open progress
    let closeP = 1;
    let openP = 0;
    let bgAlpha = 1;

    if (t < m.cutMs) {
      closeP = easeInOutCubic(clamp01(t / m.inMs));
      if (cfg.wipeStyle === 'fade') bgAlpha = closeP;
    } else if (t > m.collapseMs + m.outMs * 0.28) {
      const pOutBg = clamp01((t - (m.collapseMs + m.outMs * 0.28)) / (m.outMs * 0.72));
      openP = easeInCubic(pOutBg);
      if (cfg.wipeStyle === 'fade') bgAlpha = 1 - openP;
    }

    ctx.save();
    ctx.globalAlpha = bgAlpha;
    if (applyWipeClip(ctx, cfg, closeP, openP)) {
      drawBackground(ctx, cfg, t / 1000);
    }
    ctx.restore();

    // 2. Compute 3D logo transform + lockup reveal for exact phase
    let angleDeg = 0;
    let logoScale = 1;
    let logoCx = W / 2;
    let logoCy = H / 2;
    let revealP = 0;
    let sheenP = -1;
    let logoAlpha = 1;

    if (t < m.cutMs) {
      // Phase 1: Giant edge-on 3D logo flies in to seal the cut
      const p = easeOutCubic(clamp01(t / m.inMs));
      angleDeg = dirSign * cfg.startAngleDeg;
      logoScale = 4.6 - p * 2.25; // 4.6x -> 2.35x thick close-up
      logoAlpha = clamp01(p * 1.45);
    } else if (t < m.settleMs) {
      // Phase 2: Pull back from thick edge-on & snap face straight to camera
      const p = easeOutCubic(clamp01((t - m.cutMs) / m.spinMs));
      angleDeg = dirSign * cfg.startAngleDeg * (1 - p);
      logoScale = 2.35 - p * 1.35; // 2.35x -> 1.0x hero
    } else if (t < m.holdStartMs) {
      // Phase 3: Slide left/right + vertical mask wipe opens 3-line lockup
      const p = easeOutExpo(clamp01((t - m.settleMs) / m.splitMs));
      if (cfg.showLockup) {
        logoCx = W / 2 + splitSign * cfg.splitOffsetX * p;
        revealP = p;
      }
      logoScale = 1.0;
      angleDeg = 0;
    } else if (t < m.collapseMs) {
      // Phase 4: Crisp brand hold with subtle breathing + diagonal sheen pass
      const p = m.holdMs > 0 ? clamp01((t - m.holdStartMs) / m.holdMs) : 0;
      if (cfg.showLockup) {
        logoCx = W / 2 + splitSign * cfg.splitOffsetX;
        revealP = 1;
      }
      logoScale = 1.0 + Math.sin(p * Math.PI) * 0.025;
      angleDeg = 0;
      sheenP = p;
    } else {
      // Phase 5: Rapid text retract -> re-center -> opposite spin fly-through zoom
      const outP = clamp01((t - m.collapseMs) / m.outMs);
      if (outP < 0.34) {
        const tp = easeInCubic(outP / 0.34);
        if (cfg.showLockup) {
          logoCx = W / 2 + splitSign * cfg.splitOffsetX * (1 - tp);
          revealP = 1 - tp;
        }
        angleDeg = -dirSign * (tp * 14);
        logoScale = 1.0 + tp * 0.14;
      } else {
        const fp = easeInCubic((outP - 0.34) / 0.66);
        logoCx = W / 2;
        revealP = 0;
        angleDeg = -dirSign * (14 + fp * (cfg.startAngleDeg - 8));
        logoScale = 1.14 + fp * 4.4; // Fly straight past camera!
        logoAlpha = 1 - clamp01((fp - 0.55) / 0.45);
      }
    }

    // 3. Draw lockup behind logo edge for crisp layering
    if (revealP > 0.01 && logoAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logoAlpha;
      drawLockupText(ctx, cfg, logoCx, logoCy, revealP);
      ctx.restore();
    }

    // 4. Draw true 3D extruded emblem on top with optical camera Depth-of-Field blur:
    // heavily blurred when close to camera (logoScale >> 1.0), racking smoothly to crisp 0px at destination (1.0x).
    if (logoAlpha > 0.01) {
      const depthRatio = clamp01((logoScale - 1.05) / 2.25);
      const depthBlurPx =
        cfg.fxDepthBlur && cfg.depthBlurPx > 0
          ? Math.pow(depthRatio, 1.3) * cfg.depthBlurPx
          : 0;
      const useBlurPass = depthBlurPx >= 0.4 && logoPassCanvas && logoPassCtx && 'filter' in ctx;

      if (useBlurPass) {
        const bw = Math.round(W * BLUR_SCALE);
        const bh = Math.round(H * BLUR_SCALE);
        if (logoPassCanvas.width !== bw || logoPassCanvas.height !== bh) {
          logoPassCanvas.width = bw;
          logoPassCanvas.height = bh;
        }
        logoPassCtx.save();
        logoPassCtx.setTransform(1, 0, 0, 1, 0, 0);
        logoPassCtx.clearRect(0, 0, bw, bh);
        logoPassCtx.scale(BLUR_SCALE, BLUR_SCALE);
        logoPassCtx.imageSmoothingEnabled = true;
        logoPassCtx.imageSmoothingQuality = 'high';
        draw3dExtrudedLogo(
          logoPassCtx,
          logoSource,
          cfg,
          logoCx,
          logoCy,
          cfg.logoSize * logoScale,
          angleDeg,
          sheenP
        );
        logoPassCtx.restore();
        ctx.save();
        ctx.globalAlpha = logoAlpha;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.filter = `blur(${(depthBlurPx * BLUR_SCALE).toFixed(1)}px)`;
        try {
          ctx.drawImage(logoPassCanvas, 0, 0, bw, bh, 0, 0, W, H);
        } finally {
          ctx.filter = 'none';
          ctx.restore();
        }
      } else {
        ctx.save();
        ctx.globalAlpha = logoAlpha;
        draw3dExtrudedLogo(
          ctx,
          logoSource,
          cfg,
          logoCx,
          logoCy,
          cfg.logoSize * logoScale,
          angleDeg,
          sheenP
        );
        ctx.restore();
      }
    }
  }

  return {
    renderFrame,
  };
}
