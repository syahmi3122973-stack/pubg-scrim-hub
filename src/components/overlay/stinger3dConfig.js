/**
 * Pure zero-dependency config defaults & timing math for the True 3D Logo Stinger.
 * Separated from `stinger3dEngine.js` so `three.js` stays 100% lazy-loaded inside
 * the `Stinger 3D` Studio tab (zero bundle weight added to OBS / main app).
 */

export const STINGER3D_WIDTH = 1920;
export const STINGER3D_HEIGHT = 1080;

export const DEFAULT_STINGER3D = {
  // Persisted optional logo (compressed PNG data URL <= 420px)
  logoDataUrl: '',

  // Logo & True 3D Extrusion
  logoFaceMode: 'tint', // 'tint' | 'original' | 'gradient'
  logoSize: 380, // Hero height px at 1080p (~35-42% frame height like PMGO)
  extrusionDepth: 56, // Real 3D mesh depth (10..120)
  bevelThickness: 3, // Smooth chamfer bevel amount (0..5)
  specularIntensity: 88, // Studio softbox reflection intensity (0..100)
  startAngleDeg: 62, // Sexy 3/4 hero reveal angle (25..82)
  rotateDir: 'ltr', // 'ltr' | 'rtl'
  showLockup: true,
  splitSide: 'left', // 'left' | 'right'
  splitOffsetX: 295, // px shift at 1080p (80..480)
  lockupGap: 56, // px between logo and text block (16..140)

  // Colors (14 granular designer controls)
  faceColor1: '#F8FBFC',
  faceColor2: '#CFE2E6',
  wallColor1: '#3CE0E8',
  wallColor2: '#0B6F7A',
  bevelColor: '#0E2E35',
  bgColor1: '#041418',
  bgColor2: '#0F464F',
  bgAngle: 132,
  stripeColor: '#5EEAD4',
  watermarkColor: '#E6FFFA',
  chevronColor: '#2DD4BF',
  titleColor: '#FFFFFF',
  badgeBgColor: '#FFFFFF',
  badgeTextColor: '#062026',

  // Lockup Texts & Typography
  line1: 'PUBG MOBILE',
  line2: 'GLOBAL OPEN',
  line3: 'GRAND FINALS',
  watermarkText: 'SCRIMHUB ESPORTS',
  fontFamily: 'Barlow Condensed',
  titleSize: 108,
  titleLineHeight: 0.94,
  badgeSize: 52,
  letterSpacing: 2,
  badgePadX: 34,
  badgePadY: 12,
  badgeRadius: 0,
  badgeSkew: 0,
  showBadge: true,

  // Background, Wipe & FX
  bgMode: 'textured', // 'textured' | 'gradient' | 'solid' | 'alpha'
  wipeStyle: 'angled-slash', // 'angled-slash' | 'center-doors' | 'slide-left' | 'radial' | 'fade'
  fxStripes: true,
  stripeOpacity: 5, // Subtle architectural hairline ribs (default 5%)
  fxWatermark: true,
  watermarkOpacity: 7,
  fxChevrons: true,
  fxFaceSheen: true,
  fxWallSpecular: true,
  fxDropShadow: true,

  // Producer Timings (ms) — tight Tier-1 esports pacing (~1.68s total)
  inMs: 260, // Phase 1: angled sweep close + giant 3/4 wall slam (exact OBS Cut Point)
  spinMs: 360, // Phase 2: 3/4 showcase pull-back & spin settle to 0°
  splitMs: 210, // Phase 3: logo glide & vertical mask wipe reveal
  holdMs: 420, // Phase 4: clean readable hold
  outMs: 430, // Phase 5: rapid collapse & opposite 3/4 fly-through exit
  speed: 1.0,
};

export const STINGER3D_PALETTES = [
  {
    name: 'PMGO Teal',
    dot: '#2DD4BF',
    patch: {
      faceColor1: '#F8FBFC',
      faceColor2: '#CFE2E6',
      wallColor1: '#3CE0E8',
      wallColor2: '#0B6F7A',
      bevelColor: '#0E2E35',
      bgColor1: '#041418',
      bgColor2: '#0F464F',
      stripeColor: '#5EEAD4',
      watermarkColor: '#E6FFFA',
      chevronColor: '#2DD4BF',
      titleColor: '#FFFFFF',
      badgeBgColor: '#FFFFFF',
      badgeTextColor: '#062026',
    },
  },
  {
    name: 'Crimson Pro',
    dot: '#E11D48',
    patch: {
      faceColor1: '#FFFFFF',
      faceColor2: '#E4E4E7',
      wallColor1: '#FB7185',
      wallColor2: '#9F1239',
      bevelColor: '#450A0A',
      bgColor1: '#120406',
      bgColor2: '#3A0A14',
      stripeColor: '#FDA4AF',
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
      wallColor1: '#FCD34D',
      wallColor2: '#B45309',
      bevelColor: '#451A03',
      bgColor1: '#100A03',
      bgColor2: '#2E1E06',
      stripeColor: '#FDE68A',
      watermarkColor: '#FEF3C7',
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
      wallColor2: '#4D7C0F',
      bevelColor: '#1A2E05',
      bgColor1: '#060904',
      bgColor2: '#17220A',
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
      bgColor1: '#0C0416',
      bgColor2: '#240E42',
      stripeColor: '#D8B4FE',
      watermarkColor: '#F3E8FF',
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
      wallColor1: '#E4E4E7',
      wallColor2: '#52525B',
      bevelColor: '#18181B',
      bgColor1: '#070709',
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

export function mergeStinger3d(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_STINGER3D;
  const rawLogo = String(r.logoDataUrl || '').trim();
  return {
    logoDataUrl: rawLogo.length <= 220000 ? rawLogo : '',

    logoFaceMode: ['tint', 'original', 'gradient'].includes(r.logoFaceMode)
      ? r.logoFaceMode
      : d.logoFaceMode,
    logoSize: Math.round(clampNum(r.logoSize, 160, 520, d.logoSize)),
    extrusionDepth: Math.round(clampNum(r.extrusionDepth, 10, 120, d.extrusionDepth)),
    bevelThickness: Math.round(clampNum(r.bevelThickness, 0, 5, d.bevelThickness)),
    specularIntensity: Math.round(clampNum(r.specularIntensity, 0, 100, d.specularIntensity)),
    startAngleDeg: Math.round(clampNum(r.startAngleDeg, 25, 84, d.startAngleDeg)),
    rotateDir: r.rotateDir === 'rtl' ? 'rtl' : 'ltr',
    showLockup: r.showLockup !== false,
    splitSide: r.splitSide === 'right' ? 'right' : 'left',
    splitOffsetX: Math.round(clampNum(r.splitOffsetX, 80, 480, d.splitOffsetX)),
    lockupGap: Math.round(clampNum(r.lockupGap, 16, 140, d.lockupGap)),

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
    titleSize: Math.round(clampNum(r.titleSize, 42, 148, d.titleSize)),
    titleLineHeight: Number(clampNum(r.titleLineHeight, 0.82, 1.32, d.titleLineHeight).toFixed(2)),
    badgeSize: Math.round(clampNum(r.badgeSize, 22, 84, d.badgeSize)),
    letterSpacing: Math.round(clampNum(r.letterSpacing, -2, 16, d.letterSpacing)),
    badgePadX: Math.round(clampNum(r.badgePadX, 10, 68, d.badgePadX)),
    badgePadY: Math.round(clampNum(r.badgePadY, 4, 28, d.badgePadY)),
    badgeRadius: Math.round(clampNum(r.badgeRadius, 0, 32, d.badgeRadius)),
    badgeSkew: Math.round(clampNum(r.badgeSkew, -20, 20, d.badgeSkew)),
    showBadge: r.showBadge !== false,

    bgMode: ['textured', 'gradient', 'solid', 'alpha'].includes(r.bgMode) ? r.bgMode : d.bgMode,
    wipeStyle: ['angled-slash', 'center-doors', 'slide-left', 'radial', 'fade'].includes(r.wipeStyle)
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

    inMs: Math.round(clampNum(r.inMs, 100, 900, d.inMs)),
    spinMs: Math.round(clampNum(r.spinMs, 140, 1100, d.spinMs)),
    splitMs: Math.round(clampNum(r.splitMs, 100, 700, d.splitMs)),
    holdMs: Math.round(clampNum(r.holdMs, 0, 3000, d.holdMs)),
    outMs: Math.round(clampNum(r.outMs, 180, 1100, d.outMs)),
    speed: Number(clampNum(r.speed, 0.5, 1.8, d.speed).toFixed(2)),
  };
}

export function getStinger3dMetrics(rawCfg) {
  const cfg = rawCfg || DEFAULT_STINGER3D;
  const inMs = Math.max(100, Number(cfg.inMs) || 260);
  const spinMs = Math.max(140, Number(cfg.spinMs) || 360);
  const splitMs = Math.max(100, Number(cfg.splitMs) || 210);
  const holdMs = Math.max(0, Number(cfg.holdMs) || 0);
  const outMs = Math.max(180, Number(cfg.outMs) || 430);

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
