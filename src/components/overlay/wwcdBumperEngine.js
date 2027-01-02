/**
 * Pure Canvas 2D WWCD (Winner Winner Chicken Dinner) Bumper Animation Engine.
 * Zero React/Stage dependencies — shared by Animation Studio now and ready for
 * future Stage / OBS activation without duplicating rendering code.
 */

import { WWCD_T2_FINAL_START_MS, createWwcdTemplate2Renderer } from './wwcdBumperTemplate2Renderer';

export const WWCD_BUMPER_WIDTH = 1280;
export const WWCD_BUMPER_HEIGHT = 720;
export const WWCD_BUMPER_FINAL_START_MS = 3660;
export const WWCD_BUMPER_DURATION_MS = 6060;

export function getWwcdBumperFinalStartMs(cfg) {
  return cfg?.templateId === 'gold-kinetic' ? WWCD_T2_FINAL_START_MS : WWCD_BUMPER_FINAL_START_MS;
}

export function getWwcdBumperTotalDurationMs(cfg) {
  const sec = Number(cfg?.finalHoldSec);
  const safeSec = Number.isFinite(sec) ? Math.max(1.0, Math.min(20.0, sec)) : 2.4;
  return getWwcdBumperFinalStartMs(cfg) + Math.round(safeSec * 1000);
}

export const DEFAULT_WWCD_BUMPER = {
  templateId: 'classic', // 'classic' | 'gold-kinetic' (Template 2 — EffectCraft)

  // Template 2 — Gold Kinetic (EffectCraft master colors & text)
  t2BgColor: '#120A04',
  t2GoldColor: '#E4BE84',
  t2SheenColor: '#D09D6C',
  t2ChickenColor: '#9D784B',
  t2CreamColor: '#F1EAE2',
  t2InkColor: '#1A1008',
  t2ShortText: 'WWCD',
  t2TopPhrase: 'WINNER WINNER',
  t2BottomPhrase: 'CHICKEN DINNER!',
  t2SquadPhotoDataUrl: '',

  // Colors (19 granular designer points)
  introBg: '#040406',
  crestColor: '#F2F2F2',
  ringInnerColor: '#F2F2F2',
  ringMidColor: '#D4D4D8',
  ringOuterColor: '#EFEFEF',
  centerSwapColor: '#E01420',
  marqueeBg1: '#DE1422',
  marqueeBg2: '#9E0B15',
  marqueeTextColor: '#0A0A0C',
  microHudColor: '#F4F4F5',
  flagStripeColor: '#D4101A',
  flagDarkColor: '#0A0A0C',
  watermarkTint: '#EBE7E7',
  topChevronsColor: '#E01420',
  hazardBandColor: '#060608',
  eyebrowColor: '#F2F2F2',
  heroNameColor1: '#FFFFFF',
  heroNameColor2: '#D4D4D8',
  logoGlowColor: '#E01420',

  // Logo & Cloth Watermark
  showLogo: true,
  logoSize: 290,
  logoY: 42,
  logoShadow: 42,
  logoGlow: false,
  logoGlowAmt: 45,
  introUseTeamLogo: false,
  teamBarOffsetX: 0,
  teamBarOffsetY: 0,
  watermarkEnabled: true,
  watermarkMode: 'mono', // 'mono' | 'color'
  watermarkScale: 88,
  watermarkOpacity: 42,
  watermarkAngle: -6,

  // Texts & Typography
  ringText1: 'WINNER WINNER',
  ringText2: 'CHICKEN DINNER',
  centerSwapText: '#1',
  marqueeA: 'WINNER',
  marqueeB: 'CHICKEN,DINNER',
  microTL: 'WINNER WINNER CHICKEN DINNER',
  eyebrowText: 'WINNER WINNER CHICKEN DINNER',
  teamNameOverride: '',
  matchMetaOverride: '',
  showMeta: true,
  strokeWeight: 28,
  tracking: 12,
  heroNameSize: 74,
  eyebrowSize: 28,
  nameGradAngle: 90,

  // FX & Motion
  fxIntro3D: true,
  fxRings: true,
  fxBurstIcons: true,
  fxCornerHud: true,
  fxTopChevrons: true,
  fxHazardBand: true,
  separatorIcon: 'burst', // 'burst' | 'crown' | 'diamond' | 'slash'
  speed: 1.0,
  finalHoldSec: 2.4,
  flagWaveSpeed: 3.2,
  flagWaveAmp: 100,
  flagStripes: 2.85,
  flagSheen: 46,
  hazardBandOpacity: 90,
  dustOpacity: 32,
  vignette: 38,
  dustFps: 12,
};

export const WWCD_DESIGNER_PALETTES = [
  {
    name: 'Crimson',
    dot: '#E01420',
    patch: {
      introBg: '#040406',
      centerSwapColor: '#E01420',
      marqueeBg1: '#DE1422',
      marqueeBg2: '#9E0B15',
      marqueeTextColor: '#0A0A0C',
      microHudColor: '#F4F4F5',
      flagStripeColor: '#D4101A',
      flagDarkColor: '#0A0A0C',
      topChevronsColor: '#E01420',
      logoGlowColor: '#E01420',
      heroNameColor1: '#FFFFFF',
      heroNameColor2: '#D4D4D8',
    },
  },
  {
    name: 'PMGC Gold',
    dot: '#EAB308',
    patch: {
      introBg: '#070604',
      centerSwapColor: '#F59E0B',
      marqueeBg1: '#F5B400',
      marqueeBg2: '#B45309',
      marqueeTextColor: '#0B0A08',
      microHudColor: '#0B0A08',
      flagStripeColor: '#E5A00D',
      flagDarkColor: '#0C0B09',
      topChevronsColor: '#F59E0B',
      logoGlowColor: '#F59E0B',
      heroNameColor1: '#FFFBEB',
      heroNameColor2: '#FDE68A',
    },
  },
  {
    name: 'Scrim Volt',
    dot: '#D7FF00',
    patch: {
      introBg: '#050705',
      centerSwapColor: '#D7FF00',
      marqueeBg1: '#D7FF00',
      marqueeBg2: '#84CC16',
      marqueeTextColor: '#09090B',
      microHudColor: '#09090B',
      flagStripeColor: '#C6F200',
      flagDarkColor: '#090B0A',
      topChevronsColor: '#D7FF00',
      logoGlowColor: '#D7FF00',
      heroNameColor1: '#FFFFFF',
      heroNameColor2: '#ECFCCB',
    },
  },
  {
    name: 'Cyber Cyan',
    dot: '#06B6D4',
    patch: {
      introBg: '#03070D',
      centerSwapColor: '#06B6D4',
      marqueeBg1: '#06B6D4',
      marqueeBg2: '#0369A1',
      marqueeTextColor: '#040B14',
      microHudColor: '#ECFEFF',
      flagStripeColor: '#0891B2',
      flagDarkColor: '#050A12',
      topChevronsColor: '#22D3EE',
      logoGlowColor: '#06B6D4',
      heroNameColor1: '#FFFFFF',
      heroNameColor2: '#A5F3FC',
    },
  },
  {
    name: 'Royal Violet',
    dot: '#9333EA',
    patch: {
      introBg: '#07040D',
      centerSwapColor: '#A855F7',
      marqueeBg1: '#9333EA',
      marqueeBg2: '#4C1D95',
      marqueeTextColor: '#090510',
      microHudColor: '#FAF5FF',
      flagStripeColor: '#7E22CE',
      flagDarkColor: '#09060F',
      topChevronsColor: '#C084FC',
      logoGlowColor: '#A855F7',
      heroNameColor1: '#FFFFFF',
      heroNameColor2: '#E9D5FF',
    },
  },
  {
    name: 'Obsidian Ice',
    dot: '#E4E4E7',
    patch: {
      introBg: '#050507',
      centerSwapColor: '#FFFFFF',
      marqueeBg1: '#E4E4E7',
      marqueeBg2: '#71717A',
      marqueeTextColor: '#09090B',
      microHudColor: '#09090B',
      flagStripeColor: '#D4D4D8',
      flagDarkColor: '#09090B',
      topChevronsColor: '#FFFFFF',
      logoGlowColor: '#FFFFFF',
      heroNameColor1: '#FFFFFF',
      heroNameColor2: '#A1A1AA',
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

function normStr(v, fallback, maxLen = 64) {
  if (v === undefined || v === null) return fallback;
  return String(v).slice(0, maxLen);
}

/**
 * Safely normalizes any partial/saved WWCD bumper config against defaults.
 */
export function mergeWwcdBumper(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_WWCD_BUMPER;
  const rawPhoto = String(r.t2SquadPhotoDataUrl ?? '').trim();
  const safePhoto =
    rawPhoto.startsWith('data:image/') ||
    rawPhoto.startsWith('https://') ||
    rawPhoto.startsWith('http://') ||
    rawPhoto.startsWith('blob:')
      ? rawPhoto
      : '';
  return {
    templateId: r.templateId === 'gold-kinetic' ? 'gold-kinetic' : 'classic',
    t2BgColor: normHex(r.t2BgColor, d.t2BgColor),
    t2GoldColor: normHex(r.t2GoldColor, d.t2GoldColor),
    t2SheenColor: normHex(r.t2SheenColor, d.t2SheenColor),
    t2ChickenColor: normHex(r.t2ChickenColor, d.t2ChickenColor),
    t2CreamColor: normHex(r.t2CreamColor, d.t2CreamColor),
    t2InkColor: normHex(r.t2InkColor, d.t2InkColor),
    t2ShortText: normStr(r.t2ShortText, d.t2ShortText, 12),
    t2TopPhrase: normStr(r.t2TopPhrase, d.t2TopPhrase, 28),
    t2BottomPhrase: normStr(r.t2BottomPhrase, d.t2BottomPhrase, 28),
    t2SquadPhotoDataUrl: safePhoto,

    introBg: normHex(r.introBg, d.introBg),
    crestColor: normHex(r.crestColor, d.crestColor),
    ringInnerColor: normHex(r.ringInnerColor, d.ringInnerColor),
    ringMidColor: normHex(r.ringMidColor, d.ringMidColor),
    ringOuterColor: normHex(r.ringOuterColor, d.ringOuterColor),
    centerSwapColor: normHex(r.centerSwapColor, d.centerSwapColor),
    marqueeBg1: normHex(r.marqueeBg1, d.marqueeBg1),
    marqueeBg2: normHex(r.marqueeBg2, d.marqueeBg2),
    marqueeTextColor: normHex(r.marqueeTextColor, d.marqueeTextColor),
    microHudColor: normHex(r.microHudColor, d.microHudColor),
    flagStripeColor: normHex(r.flagStripeColor, d.flagStripeColor),
    flagDarkColor: normHex(r.flagDarkColor, d.flagDarkColor),
    watermarkTint: normHex(r.watermarkTint, d.watermarkTint),
    topChevronsColor: normHex(r.topChevronsColor, d.topChevronsColor),
    hazardBandColor: normHex(r.hazardBandColor, d.hazardBandColor),
    eyebrowColor: normHex(r.eyebrowColor, d.eyebrowColor),
    heroNameColor1: normHex(r.heroNameColor1, d.heroNameColor1),
    heroNameColor2: normHex(r.heroNameColor2, d.heroNameColor2),
    logoGlowColor: normHex(r.logoGlowColor, d.logoGlowColor),

    showLogo: r.showLogo !== false,
    logoSize: Math.round(clampNum(r.logoSize, 140, 420, d.logoSize)),
    logoY: Math.round(clampNum(r.logoY, 24, 62, d.logoY)),
    logoShadow: Math.round(clampNum(r.logoShadow, 0, 80, d.logoShadow)),
    logoGlow: Boolean(r.logoGlow),
    logoGlowAmt: Math.round(clampNum(r.logoGlowAmt, 0, 100, d.logoGlowAmt)),
    introUseTeamLogo: Boolean(r.introUseTeamLogo),
    teamBarOffsetX: Math.round(clampNum(r.teamBarOffsetX, -420, 420, d.teamBarOffsetX)),
    teamBarOffsetY: Math.round(clampNum(r.teamBarOffsetY, -420, 160, d.teamBarOffsetY)),
    watermarkEnabled: r.watermarkEnabled !== false,
    watermarkMode: r.watermarkMode === 'color' ? 'color' : 'mono',
    watermarkScale: Math.round(clampNum(r.watermarkScale, 45, 130, d.watermarkScale)),
    watermarkOpacity: Math.round(clampNum(r.watermarkOpacity, 0, 90, d.watermarkOpacity)),
    watermarkAngle: Math.round(clampNum(r.watermarkAngle, -25, 25, d.watermarkAngle)),

    ringText1: normStr(r.ringText1, d.ringText1, 36),
    ringText2: normStr(r.ringText2, d.ringText2, 36),
    centerSwapText: normStr(r.centerSwapText, d.centerSwapText, 12),
    marqueeA: normStr(r.marqueeA, d.marqueeA, 48),
    marqueeB: normStr(r.marqueeB, d.marqueeB, 48),
    microTL: normStr(r.microTL, d.microTL, 56),
    eyebrowText: normStr(r.eyebrowText, d.eyebrowText, 56),
    teamNameOverride: normStr(r.teamNameOverride, d.teamNameOverride, 36),
    matchMetaOverride: normStr(r.matchMetaOverride, d.matchMetaOverride, 48),
    showMeta: r.showMeta !== false,
    strokeWeight: Math.round(clampNum(r.strokeWeight, 20, 34, d.strokeWeight)),
    tracking: Math.round(clampNum(r.tracking, 4, 24, d.tracking)),
    heroNameSize: Math.round(clampNum(r.heroNameSize, 44, 104, d.heroNameSize)),
    eyebrowSize: Math.round(clampNum(r.eyebrowSize, 18, 42, d.eyebrowSize)),
    nameGradAngle: Math.round(clampNum(r.nameGradAngle, 0, 180, d.nameGradAngle)),

    fxIntro3D: r.fxIntro3D !== false,
    fxRings: r.fxRings !== false,
    fxBurstIcons: r.fxBurstIcons !== false,
    fxCornerHud: r.fxCornerHud !== false,
    fxTopChevrons: r.fxTopChevrons !== false,
    fxHazardBand: r.fxHazardBand !== false,
    separatorIcon: ['burst', 'crown', 'diamond', 'slash'].includes(r.separatorIcon)
      ? r.separatorIcon
      : d.separatorIcon,
    speed: Number(clampNum(r.speed, 0.5, 1.6, d.speed).toFixed(2)),
    finalHoldSec: Number(clampNum(r.finalHoldSec, 1.0, 20.0, d.finalHoldSec).toFixed(1)),
    flagWaveSpeed: Number(clampNum(r.flagWaveSpeed, 0.8, 6.5, d.flagWaveSpeed).toFixed(2)),
    flagWaveAmp: Math.round(clampNum(r.flagWaveAmp, 20, 160, d.flagWaveAmp)),
    flagStripes: Number(clampNum(r.flagStripes, 1.4, 5.0, d.flagStripes).toFixed(2)),
    flagSheen: Math.round(clampNum(r.flagSheen, 0, 90, d.flagSheen)),
    hazardBandOpacity: Math.round(clampNum(r.hazardBandOpacity, 0, 100, d.hazardBandOpacity)),
    dustOpacity: Math.round(clampNum(r.dustOpacity, 0, 85, d.dustOpacity)),
    vignette: Math.round(clampNum(r.vignette, 0, 85, d.vignette)),
    dustFps: [12, 24, 60].includes(Number(r.dustFps)) ? Number(r.dustFps) : d.dustFps,
  };
}

// =============================================================================
// CUSTOM GEOMETRIC ULTRA-WIDE VECTOR FONT (Optical Uniform Strokes)
// =============================================================================
const WIDE_GLYPHS = {
  A: {
    w: 1.55,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(w * 0.36, 0);
      c.lineTo(w * 0.64, 0);
      c.lineTo(w, h);
      c.lineTo(w - t * 1.12, h);
      c.lineTo(w * 0.79, h * 0.76);
      c.lineTo(w * 0.21, h * 0.76);
      c.lineTo(t * 1.12, h);
      c.lineTo(0, h);
      c.closePath();
      c.moveTo(w * 0.3, h * 0.54);
      c.lineTo(w * 0.7, h * 0.54);
      c.lineTo(w * 0.5, h * 0.18);
      c.closePath();
      c.fill('evenodd');
    },
  },
  B: {
    w: 1.52,
    draw(c, w, h, t) {
      const r1 = h * 0.24;
      const r2 = h * 0.26;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w - r1, 0);
      c.quadraticCurveTo(w * 0.97, 0, w * 0.97, r1);
      c.quadraticCurveTo(w * 0.97, h * 0.48, w - r1 * 1.1, h * 0.48);
      c.lineTo(w - r2 * 0.8, h * 0.48);
      c.quadraticCurveTo(w, h * 0.48, w, h * 0.74);
      c.quadraticCurveTo(w, h, w - r2, h);
      c.lineTo(0, h);
      c.closePath();
      c.rect(t * 1.05, t * 0.85, w - t * 2.25, h * 0.48 - t * 1.5);
      c.rect(t * 1.05, h * 0.48 + t * 0.65, w - t * 2.1, h * 0.52 - t * 1.5);
      c.fill('evenodd');
    },
  },
  C: {
    w: 1.5,
    cutout: true,
    draw(c, w, h, t) {
      const r = h * 0.24;
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fill();
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.roundRect(t * 1.08, t * 0.92, w - t * 2.16, h - t * 1.84, r * 0.45);
      c.rect(w * 0.56, t * 0.92, w * 0.5, h - t * 1.84);
      c.fill();
      c.restore();
    },
  },
  D: {
    w: 1.52,
    draw(c, w, h, t) {
      const r = h * 0.36;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w - r, 0);
      c.quadraticCurveTo(w, 0, w, h * 0.5);
      c.quadraticCurveTo(w, h, w - r, h);
      c.lineTo(0, h);
      c.closePath();
      c.moveTo(t * 1.08, t * 0.9);
      c.lineTo(w - r - t * 0.3, t * 0.9);
      c.quadraticCurveTo(w - t * 1.08, t * 0.9, w - t * 1.08, h * 0.5);
      c.quadraticCurveTo(w - t * 1.08, h - t * 0.9, w - r - t * 0.3, h - t * 0.9);
      c.lineTo(t * 1.08, h - t * 0.9);
      c.closePath();
      c.fill('evenodd');
    },
  },
  E: {
    w: 1.42,
    draw(c, w, h, t) {
      c.fillRect(0, 0, t * 1.08, h);
      c.fillRect(0, 0, w, t * 0.92);
      c.fillRect(0, h * 0.5 - t * 0.44, w * 0.88, t * 0.88);
      c.fillRect(0, h - t * 0.92, w, t * 0.92);
    },
  },
  F: {
    w: 1.38,
    draw(c, w, h, t) {
      c.fillRect(0, 0, t * 1.08, h);
      c.fillRect(0, 0, w, t * 0.92);
      c.fillRect(0, h * 0.5 - t * 0.44, w * 0.85, t * 0.88);
    },
  },
  G: {
    w: 1.56,
    cutout: true,
    draw(c, w, h, t) {
      const r = h * 0.24;
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fill();
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.roundRect(t * 1.08, t * 0.92, w - t * 2.16, h - t * 1.84, r * 0.45);
      c.rect(w * 0.52, t * 0.92, w * 0.55, h * 0.36);
      c.fill();
      c.restore();
      c.fillRect(w * 0.48, h * 0.46, w * 0.52, t * 0.88);
    },
  },
  H: {
    w: 1.5,
    draw(c, w, h, t) {
      c.fillRect(0, 0, t * 1.08, h);
      c.fillRect(w - t * 1.08, 0, t * 1.08, h);
      c.fillRect(0, h * 0.5 - t * 0.44, w, t * 0.88);
    },
  },
  I: {
    w: 0.42,
    draw(c, w, h, t) {
      c.fillRect((w - t * 1.08) / 2, 0, t * 1.08, h);
    },
  },
  J: {
    w: 1.35,
    draw(c, w, h, t) {
      const r = h * 0.24;
      c.beginPath();
      c.moveTo(w - t * 1.08, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h - r);
      c.quadraticCurveTo(w, h, w - r, h);
      c.lineTo(r, h);
      c.quadraticCurveTo(0, h, 0, h - r);
      c.lineTo(0, h * 0.58);
      c.lineTo(t * 1.08, h * 0.58);
      c.lineTo(t * 1.08, h - t * 0.92);
      c.lineTo(w - t * 1.08, h - t * 0.92);
      c.closePath();
      c.fill();
    },
  },
  K: {
    w: 1.52,
    draw(c, w, h, t) {
      c.fillRect(0, 0, t * 1.08, h);
      c.beginPath();
      c.moveTo(t * 0.9, h * 0.48);
      c.lineTo(w - t * 1.2, 0);
      c.lineTo(w, 0);
      c.lineTo(t * 1.8, h * 0.52);
      c.lineTo(w, h);
      c.lineTo(w - t * 1.2, h);
      c.lineTo(t * 0.9, h * 0.55);
      c.closePath();
      c.fill();
    },
  },
  L: {
    w: 1.38,
    draw(c, w, h, t) {
      c.fillRect(0, 0, t * 1.08, h);
      c.fillRect(0, h - t * 0.92, w, t * 0.92);
    },
  },
  M: {
    w: 1.78,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(0, 0);
      c.lineTo(t * 1.25, 0);
      c.lineTo(w * 0.5, h * 0.6);
      c.lineTo(w - t * 1.25, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h);
      c.lineTo(w - t * 1.05, h);
      c.lineTo(w - t * 1.05, h * 0.3);
      c.lineTo(w * 0.5, h * 0.92);
      c.lineTo(t * 1.05, h * 0.3);
      c.lineTo(t * 1.05, h);
      c.closePath();
      c.fill();
    },
  },
  N: {
    w: 1.54,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(0, 0);
      c.lineTo(t * 1.22, 0);
      c.lineTo(w - t * 1.05, h * 0.68);
      c.lineTo(w - t * 1.05, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h);
      c.lineTo(w - t * 1.22, h);
      c.lineTo(t * 1.05, h * 0.32);
      c.lineTo(t * 1.05, h);
      c.closePath();
      c.fill();
    },
  },
  O: {
    w: 1.58,
    draw(c, w, h, t) {
      const r = h * 0.24;
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.roundRect(t * 1.08, t * 0.92, w - t * 2.16, h - t * 1.84, r * 0.45);
      c.fill('evenodd');
    },
  },
  P: {
    w: 1.48,
    draw(c, w, h, t) {
      const r = h * 0.26;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w - r, 0);
      c.quadraticCurveTo(w, 0, w, h * 0.31);
      c.quadraticCurveTo(w, h * 0.62, w - r, h * 0.62);
      c.lineTo(t * 1.08, h * 0.62);
      c.lineTo(t * 1.08, h);
      c.lineTo(0, h);
      c.closePath();
      c.rect(t * 1.08, t * 0.9, w - t * 2.25, h * 0.62 - t * 1.8);
      c.fill('evenodd');
    },
  },
  Q: {
    w: 1.58,
    draw(c, w, h, t) {
      WIDE_GLYPHS.O.draw(c, w, h, t);
      c.beginPath();
      c.moveTo(w * 0.58, h * 0.66);
      c.lineTo(w * 0.8, h * 0.66);
      c.lineTo(w * 1.04, h * 1.06);
      c.lineTo(w * 0.82, h * 1.06);
      c.closePath();
      c.fill();
    },
  },
  R: {
    w: 1.52,
    draw(c, w, h, t) {
      const r = h * 0.24;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w - r, 0);
      c.quadraticCurveTo(w, 0, w, h * 0.29);
      c.quadraticCurveTo(w, h * 0.58, w - r, h * 0.58);
      c.lineTo(w * 0.76, h * 0.58);
      c.lineTo(w, h);
      c.lineTo(w - t * 1.2, h);
      c.lineTo(w * 0.54, h * 0.58);
      c.lineTo(t * 1.08, h * 0.58);
      c.lineTo(t * 1.08, h);
      c.lineTo(0, h);
      c.closePath();
      c.rect(t * 1.08, t * 0.88, w - t * 2.25, h * 0.58 - t * 1.74);
      c.fill('evenodd');
    },
  },
  S: {
    w: 1.48,
    draw(c, w, h, t) {
      const r = h * 0.2;
      c.beginPath();
      c.moveTo(w, 0);
      c.lineTo(r, 0);
      c.quadraticCurveTo(0, 0, 0, r);
      c.lineTo(0, h * 0.42);
      c.quadraticCurveTo(0, h * 0.58, r, h * 0.58);
      c.lineTo(w - t * 1.08, h * 0.58);
      c.lineTo(w - t * 1.08, h - t * 0.9);
      c.lineTo(0, h - t * 0.9);
      c.lineTo(0, h);
      c.lineTo(w - r, h);
      c.quadraticCurveTo(w, h, w, h - r);
      c.lineTo(w, h * 0.58);
      c.quadraticCurveTo(w, h * 0.42, w - r, h * 0.42);
      c.lineTo(t * 1.08, h * 0.42);
      c.lineTo(t * 1.08, t * 0.9);
      c.lineTo(w, t * 0.9);
      c.closePath();
      c.fill();
    },
  },
  T: {
    w: 1.46,
    draw(c, w, h, t) {
      c.fillRect(0, 0, w, t * 0.92);
      c.fillRect((w - t * 1.08) / 2, 0, t * 1.08, h);
    },
  },
  U: {
    w: 1.5,
    draw(c, w, h, t) {
      const r = h * 0.24;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(t * 1.08, 0);
      c.lineTo(t * 1.08, h - t * 0.92);
      c.lineTo(w - t * 1.08, h - t * 0.92);
      c.lineTo(w - t * 1.08, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h - r);
      c.quadraticCurveTo(w, h, w - r, h);
      c.lineTo(r, h);
      c.quadraticCurveTo(0, h, 0, h - r);
      c.closePath();
      c.fill();
    },
  },
  V: {
    w: 1.55,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(t * 1.2, 0);
      c.lineTo(w * 0.5, h * 0.76);
      c.lineTo(w - t * 1.2, 0);
      c.lineTo(w, 0);
      c.lineTo(w * 0.64, h);
      c.lineTo(w * 0.36, h);
      c.closePath();
      c.fill();
    },
  },
  W: {
    w: 1.96,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(t * 1.12, 0);
      c.lineTo(w * 0.26, h * 0.74);
      c.lineTo(w * 0.42, 0);
      c.lineTo(w * 0.58, 0);
      c.lineTo(w * 0.74, h * 0.74);
      c.lineTo(w - t * 1.12, 0);
      c.lineTo(w, 0);
      c.lineTo(w * 0.82, h);
      c.lineTo(w * 0.65, h);
      c.lineTo(w * 0.5, h * 0.34);
      c.lineTo(w * 0.35, h);
      c.lineTo(w * 0.18, h);
      c.closePath();
      c.fill();
    },
  },
  X: {
    w: 1.5,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(t * 1.3, 0);
      c.lineTo(w, h);
      c.lineTo(w - t * 1.3, h);
      c.closePath();
      c.moveTo(w, 0);
      c.lineTo(w - t * 1.3, 0);
      c.lineTo(0, h);
      c.lineTo(t * 1.3, h);
      c.closePath();
      c.fill();
    },
  },
  Y: {
    w: 1.5,
    draw(c, w, h, t) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(t * 1.25, 0);
      c.lineTo(w * 0.5, h * 0.48);
      c.lineTo(w - t * 1.25, 0);
      c.lineTo(w, 0);
      c.lineTo(w * 0.5 + t * 0.54, h * 0.58);
      c.lineTo(w * 0.5 + t * 0.54, h);
      c.lineTo(w * 0.5 - t * 0.54, h);
      c.lineTo(w * 0.5 - t * 0.54, h * 0.58);
      c.closePath();
      c.fill();
    },
  },
  Z: {
    w: 1.46,
    draw(c, w, h, t) {
      c.fillRect(0, 0, w, t * 0.9);
      c.fillRect(0, h - t * 0.9, w, t * 0.9);
      c.beginPath();
      c.moveTo(w - t * 1.25, t * 0.85);
      c.lineTo(w, t * 0.85);
      c.lineTo(t * 1.25, h - t * 0.85);
      c.lineTo(0, h - t * 0.85);
      c.closePath();
      c.fill();
    },
  },
  0: {
    w: 1.48,
    draw(c, w, h, t) {
      WIDE_GLYPHS.O.draw(c, w, h, t);
    },
  },
  1: {
    w: 0.95,
    draw(c, w, h, t) {
      c.fillRect(w * 0.1, 0, w * 0.55, t * 0.88);
      c.fillRect(w * 0.42, 0, t * 1.12, h);
      c.fillRect(0, h - t * 0.88, w, t * 0.88);
    },
  },
  2: {
    w: 1.48,
    draw(c, w, h, t) {
      const r = h * 0.2;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w - r, 0);
      c.quadraticCurveTo(w, 0, w, r);
      c.lineTo(w, h * 0.44);
      c.quadraticCurveTo(w, h * 0.58, w - r, h * 0.58);
      c.lineTo(t * 1.08, h * 0.58);
      c.lineTo(t * 1.08, h - t * 0.9);
      c.lineTo(w, h - t * 0.9);
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.lineTo(0, h * 0.56);
      c.quadraticCurveTo(0, h * 0.42, r, h * 0.42);
      c.lineTo(w - t * 1.08, h * 0.42);
      c.lineTo(w - t * 1.08, t * 0.9);
      c.lineTo(0, t * 0.9);
      c.closePath();
      c.fill();
    },
  },
  3: {
    w: 1.48,
    draw(c, w, h, t) {
      c.fillRect(0, 0, w, t * 0.9);
      c.fillRect(w * 0.2, h * 0.5 - t * 0.44, w * 0.8, t * 0.88);
      c.fillRect(0, h - t * 0.9, w, t * 0.9);
      c.fillRect(w - t * 1.08, 0, t * 1.08, h);
    },
  },
  4: {
    w: 1.48,
    draw(c, w, h, t) {
      c.fillRect(0, 0, t * 1.08, h * 0.6);
      c.fillRect(0, h * 0.6 - t * 0.88, w, t * 0.88);
      c.fillRect(w - t * 1.08, 0, t * 1.08, h);
    },
  },
  5: {
    w: 1.48,
    draw(c, w, h, t) {
      WIDE_GLYPHS.S.draw(c, w, h, t);
    },
  },
  6: {
    w: 1.48,
    cutout: true,
    draw(c, w, h, t) {
      const r = h * 0.2;
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fill();
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.fillRect(t * 1.08, t * 0.9, w, h * 0.36);
      c.fillRect(t * 1.08, h * 0.54, w - t * 2.16, h * 0.46 - t * 0.9);
      c.restore();
    },
  },
  7: {
    w: 1.42,
    draw(c, w, h, t) {
      c.fillRect(0, 0, w, t * 0.92);
      c.beginPath();
      c.moveTo(w - t * 1.3, t * 0.85);
      c.lineTo(w, t * 0.85);
      c.lineTo(w * 0.46, h);
      c.lineTo(w * 0.46 - t * 1.3, h);
      c.closePath();
      c.fill();
    },
  },
  8: {
    w: 1.48,
    cutout: true,
    draw(c, w, h, t) {
      const r = h * 0.2;
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fill();
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.fillRect(t * 1.08, t * 0.86, w - t * 2.16, h * 0.5 - t * 1.26);
      c.fillRect(t * 1.08, h * 0.5 + t * 0.4, w - t * 2.16, h * 0.5 - t * 1.26);
      c.restore();
    },
  },
  9: {
    w: 1.48,
    cutout: true,
    draw(c, w, h, t) {
      const r = h * 0.2;
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fill();
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.fillRect(t * 1.08, t * 0.9, w - t * 2.16, h * 0.46 - t * 0.9);
      c.fillRect(0, h * 0.54, w - t * 1.08, h * 0.46 - t * 0.9);
      c.restore();
    },
  },
  '#': {
    w: 1.25,
    draw(c, w, h, t) {
      const s = t * 0.76;
      c.fillRect(w * 0.22, 0, s, h);
      c.fillRect(w * 0.64, 0, s, h);
      c.fillRect(0, h * 0.26, w, s);
      c.fillRect(0, h * 0.62, w, s);
    },
  },
  '-': {
    w: 0.9,
    draw(c, w, h, t) {
      c.fillRect(0, h * 0.5 - t * 0.44, w, t * 0.88);
    },
  },
  '.': {
    w: 0.42,
    draw(c, w, h, t) {
      c.fillRect(0, h - t * 0.95, t * 0.95, t * 0.95);
    },
  },
  ' ': { w: 0.68, draw() {} },
};

function hexToRgb(hex) {
  const m = String(hex || '#E01420')
    .replace('#', '')
    .match(/^([0-9a-f]{6})$/i);
  if (!m) return [224, 20, 32];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutQuart = (t) =>
  t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;

export function measureWideText(text, h, tracking = 0.14) {
  const str = String(text || '').toUpperCase();
  let total = 0;
  for (let i = 0; i < str.length; i += 1) {
    const g = WIDE_GLYPHS[str[i]];
    total += (g ? g.w : 1.1) * h;
    if (i < str.length - 1) total += tracking * h;
  }
  return total;
}

function drawLogoContain(ctx, src, cx, cy, boxSize) {
  if (!src) return;
  const sw = src.naturalWidth || src.width || boxSize;
  const sh = src.naturalHeight || src.height || boxSize;
  if (!sw || !sh) return;
  const ratio = Math.min(boxSize / sw, boxSize / sh);
  const dw = sw * ratio;
  const dh = sh * ratio;
  ctx.drawImage(src, cx - dw / 2, cy - dh / 2, dw, dh);
}

function drawSeparatorIcon(ctx, type, cx, cy, r, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  if (type === 'crown') {
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.65);
    ctx.lineTo(-r, -r * 0.4);
    ctx.lineTo(-r * 0.4, r * 0.05);
    ctx.lineTo(0, -r * 0.78);
    ctx.lineTo(r * 0.4, r * 0.05);
    ctx.lineTo(r, -r * 0.4);
    ctx.lineTo(r, r * 0.65);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.82, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.82, 0);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'slash') {
    for (let k = -1; k <= 1; k += 1) {
      const ox = k * r * 0.56;
      ctx.beginPath();
      ctx.moveTo(ox + r * 0.22, -r * 0.85);
      ctx.lineTo(ox + r * 0.52, -r * 0.85);
      ctx.lineTo(ox - r * 0.18, r * 0.85);
      ctx.lineTo(ox - r * 0.48, r * 0.85);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    for (let i = 0; i < 16; i += 1) {
      const ang = (i * Math.PI) / 8 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.42;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawChevrons(ctx, x, y, count, h, color, gapRatio = 0.72) {
  ctx.save();
  ctx.fillStyle = color;
  const w = h * 0.56;
  const thick = h * 0.22;
  for (let i = 0; i < count; i += 1) {
    const ox = x + i * (h * gapRatio);
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + thick, y);
    ctx.lineTo(ox + w + thick, y + h / 2);
    ctx.lineTo(ox + thick, y + h);
    ctx.lineTo(ox, y + h);
    ctx.lineTo(ox + w, y + h / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function buildDustFrames() {
  if (typeof document === 'undefined') return [];
  const frames = [];
  for (let f = 0; f < 6; f += 1) {
    const dc = document.createElement('canvas');
    dc.width = 640;
    dc.height = 360;
    const dx = dc.getContext('2d');
    if (!dx) continue;
    let seed = 1337 + f * 919;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 360; i += 1) {
      const px = rand() * 640;
      const py = rand() * 360;
      const sz = 0.6 + Math.pow(rand(), 3) * 2.8;
      dx.fillStyle = `rgba(255,255,255,${(0.18 + rand() * 0.65).toFixed(2)})`;
      dx.fillRect(px, py, sz, sz);
    }
    for (let i = 0; i < 18; i += 1) {
      dx.strokeStyle = `rgba(255,255,255,${(0.12 + rand() * 0.25).toFixed(2)})`;
      dx.lineWidth = 0.6 + rand() * 0.8;
      dx.beginPath();
      const sx = rand() * 640;
      const sy = rand() * 360;
      dx.moveTo(sx, sy);
      dx.lineTo(sx + (rand() - 0.5) * 42, sy + (rand() - 0.5) * 28);
      dx.stroke();
    }
    frames.push(dc);
  }
  return frames;
}

let sharedDustFrames = null;
function getDustFrames() {
  if (!sharedDustFrames) sharedDustFrames = buildDustFrames();
  return sharedDustFrames;
}

/**
 * Generates a crisp fallback shield emblem when a team row has no logo PNG yet.
 */
export function makeFallbackCrestCanvas(tag = 'WWCD', c1 = '#F59E0B', c2 = '#DC2626') {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 400;
  const x = c.getContext('2d');
  if (!x) return c;
  const grad = x.createLinearGradient(50, 30, 350, 370);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  x.beginPath();
  x.moveTo(200, 18);
  x.lineTo(358, 86);
  x.lineTo(330, 272);
  x.lineTo(200, 382);
  x.lineTo(70, 272);
  x.lineTo(42, 86);
  x.closePath();
  x.fillStyle = '#0B0B0F';
  x.fill();
  x.lineWidth = 20;
  x.strokeStyle = grad;
  x.stroke();
  x.beginPath();
  x.moveTo(200, 56);
  x.lineTo(322, 110);
  x.lineTo(298, 256);
  x.lineTo(200, 340);
  x.lineTo(102, 256);
  x.lineTo(78, 110);
  x.closePath();
  x.fillStyle = grad;
  x.globalAlpha = 0.22;
  x.fill();
  x.globalAlpha = 1;
  x.fillStyle = grad;
  x.beginPath();
  x.moveTo(96, 154);
  x.lineTo(200, 108);
  x.lineTo(304, 154);
  x.lineTo(278, 238);
  x.lineTo(200, 274);
  x.lineTo(122, 238);
  x.closePath();
  x.fill();
  const cleanTag = String(tag || 'WWCD')
    .toUpperCase()
    .slice(0, 6);
  const th = cleanTag.length >= 5 ? 26 : cleanTag.length === 4 ? 32 : 40;
  const tw = measureWideText(cleanTag, th, 0.12);
  const renderer = createWwcdBumperRenderer();
  renderer.drawWideText(x, cleanTag, 200 - tw / 2, 194 - th / 2, th, '#0B0B0F', 0.12, 0.28);
  return c;
}

/**
 * Per-canvas WWCD renderer instance (isolated offscreen scratch buffers).
 */
export function createWwcdBumperRenderer() {
  const FW = 426;
  const FH = 240;

  const t2Renderer = createWwcdTemplate2Renderer(WWCD_BUMPER_WIDTH, WWCD_BUMPER_HEIGHT);
  const glyphScratch = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const gCtx = glyphScratch ? glyphScratch.getContext('2d') : null;

  const flagCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (flagCanvas) {
    flagCanvas.width = FW;
    flagCanvas.height = FH;
  }
  const fCtx = flagCanvas ? flagCanvas.getContext('2d') : null;
  const flagImg = fCtx ? fCtx.createImageData(FW, FH) : null;

  const wmCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (wmCanvas) {
    wmCanvas.width = FW;
    wmCanvas.height = FH;
  }
  const wmCtx = wmCanvas ? wmCanvas.getContext('2d') : null;

  let wmPixels = null;
  let wmFallbackTainted = false;
  let wmCacheKey = '';
  let cachedLogoRef = null;

  function drawWideText(ctx, text, x, y, h, fillStyle, tracking = 0.14, strokeRatio = 0.27) {
    const str = String(text || '').toUpperCase();
    const t = h * strokeRatio;
    let cursor = x;
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      const g = WIDE_GLYPHS[ch];
      if (!g) {
        ctx.save();
        ctx.fillStyle = fillStyle;
        ctx.font = `900 ${Math.round(h)}px "Arial Black", sans-serif`;
        ctx.textBaseline = 'top';
        ctx.fillText(ch, cursor, y);
        ctx.restore();
        cursor += (1.05 + tracking) * h;
        continue;
      }
      const gw = g.w * h;
      if (ch !== ' ') {
        if (g.cutout && glyphScratch && gCtx) {
          const pad = Math.ceil(h * 0.14);
          const sw = Math.ceil(gw) + pad * 2;
          const sh = Math.ceil(h) + pad * 2;
          if (glyphScratch.width < sw || glyphScratch.height < sh) {
            glyphScratch.width = Math.max(glyphScratch.width, sw);
            glyphScratch.height = Math.max(glyphScratch.height, sh);
          }
          gCtx.clearRect(0, 0, sw, sh);
          gCtx.save();
          gCtx.translate(pad, pad);
          gCtx.fillStyle = typeof fillStyle === 'string' ? fillStyle : '#F4F4F5';
          g.draw(gCtx, gw, h, t);
          if (typeof fillStyle !== 'string') {
            gCtx.globalCompositeOperation = 'source-in';
            gCtx.fillStyle = fillStyle;
            gCtx.fillRect(-pad, -pad, sw, sh);
          }
          gCtx.restore();
          ctx.drawImage(glyphScratch, 0, 0, sw, sh, cursor - pad, y - pad, sw, sh);
        } else {
          ctx.save();
          ctx.translate(cursor, y);
          ctx.fillStyle = fillStyle;
          g.draw(ctx, gw, h, t);
          ctx.restore();
        }
      }
      cursor += gw + tracking * h;
    }
    return cursor - x;
  }

  function drawWideArcText(
    ctx,
    text,
    cx,
    cy,
    radius,
    h,
    color,
    angleCenter,
    tracking = 0.2,
    strokeRatio = 0.25
  ) {
    const str = String(text || '').toUpperCase();
    const widths = [];
    let totalArc = 0;
    for (let i = 0; i < str.length; i += 1) {
      const gw = (WIDE_GLYPHS[str[i]]?.w ?? 1.0) * h;
      widths.push(gw);
      totalArc += gw + (i < str.length - 1 ? tracking * h : 0);
    }
    const totalAngle = totalArc / radius;
    let curAngle = angleCenter - totalAngle / 2;
    for (let i = 0; i < str.length; i += 1) {
      const gw = widths[i];
      const midA = curAngle + gw / 2 / radius;
      ctx.save();
      ctx.translate(cx + Math.cos(midA) * radius, cy + Math.sin(midA) * radius);
      ctx.rotate(midA + Math.PI / 2);
      drawWideText(ctx, str[i], -gw / 2, -h / 2, h, color, 0, strokeRatio);
      ctx.restore();
      curAngle += (gw + tracking * h) / radius;
    }
  }

  function drawSymmetricRing(
    ctx,
    topText,
    botText,
    cx,
    cy,
    radius,
    h,
    color,
    rotRad,
    alpha,
    tracking,
    strokeRatio
  ) {
    ctx.save();
    ctx.globalAlpha = alpha;
    drawWideArcText(ctx, topText, cx, cy, radius, h, color, -Math.PI / 2 + rotRad, tracking, strokeRatio);
    drawWideArcText(ctx, botText, cx, cy, radius, h, color, Math.PI / 2 + rotRad, tracking, strokeRatio);
    ctx.restore();
  }

  function drawVictoryCrest(ctx, cx, cy, size, fill = '#F2F2F2', cutColor = '#060608') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size / 140, size / 140);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.lineTo(18, -32);
    ctx.lineTo(48, -46);
    ctx.lineTo(42, -14);
    ctx.lineTo(66, -12);
    ctx.lineTo(50, 18);
    ctx.lineTo(54, 40);
    ctx.lineTo(22, 46);
    ctx.lineTo(0, 64);
    ctx.lineTo(-22, 46);
    ctx.lineTo(-54, 40);
    ctx.lineTo(-50, 18);
    ctx.lineTo(-66, -12);
    ctx.lineTo(-42, -14);
    ctx.lineTo(-48, -46);
    ctx.lineTo(-18, -32);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = cutColor;
    ctx.fillRect(-52, -14, 104, 24);
    drawWideText(ctx, 'WWCD', -41, -8, 12, fill, 0.16, 0.27);
    ctx.fillStyle = cutColor;
    ctx.beginPath();
    ctx.moveTo(-26, 22);
    ctx.lineTo(0, 38);
    ctx.lineTo(26, 22);
    ctx.lineTo(18, 16);
    ctx.lineTo(0, 27);
    ctx.lineTo(-18, 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function ensureWatermarkBuffer(logoSource, cfg) {
    const key = `${cfg.watermarkEnabled ? 1 : 0}|${cfg.watermarkScale}|${cfg.watermarkAngle}`;
    if (cachedLogoRef === logoSource && wmCacheKey === key) return;
    cachedLogoRef = logoSource;
    wmCacheKey = key;
    wmPixels = null;
    wmFallbackTainted = false;
    if (!wmCtx || !logoSource || !cfg.watermarkEnabled) return;

    wmCtx.clearRect(0, 0, FW, FH);
    const box = Math.round(FH * (cfg.watermarkScale / 100));
    wmCtx.save();
    wmCtx.translate(FW * 0.5, FH * 0.49);
    wmCtx.rotate((cfg.watermarkAngle * Math.PI) / 180);
    drawLogoContain(wmCtx, logoSource, 0, 0, box);
    wmCtx.restore();
    try {
      wmPixels = wmCtx.getImageData(0, 0, FW, FH).data;
    } catch {
      // External non-CORS image: render soft watermark directly on main canvas instead
      wmPixels = null;
      wmFallbackTainted = true;
    }
  }

  function renderClothFlag(timeSec, riseProgress, cfg) {
    if (!fCtx || !flagImg) return;
    const [sr, sg, sb] = hexToRgb(cfg.flagStripeColor);
    const [dr, dg, db] = hexToRgb(cfg.flagDarkColor);
    const [tr, tg, tb] = hexToRgb(cfg.watermarkTint);
    const data = flagImg.data;
    const phase = timeSec * cfg.flagWaveSpeed;
    const amp = cfg.flagWaveAmp / 100;
    const stripes = cfg.flagStripes;
    const sheenAmt = cfg.flagSheen;
    const wmAlphaMul = cfg.watermarkEnabled ? cfg.watermarkOpacity / 100 : 0;
    const wmColorMode = cfg.watermarkMode === 'color';

    for (let y = 0; y < FH; y += 1) {
      const ny = y / FH;
      for (let x = 0; x < FW; x += 1) {
        const nx = x / FW;
        const edgeWave =
          (1 - riseProgress) * 1.18 -
          0.14 * Math.sin(nx * 4.5 - phase * 0.7) -
          nx * 0.16 * (1 - riseProgress);
        const idx = (y * FW + x) * 4;
        if (ny < edgeWave) {
          const dist = Math.max(0, 1 - (edgeWave - ny) * 2.4);
          data[idx] = Math.round(sr * 0.24 * dist * nx);
          data[idx + 1] = Math.round(sg * 0.12 * dist * nx);
          data[idx + 2] = Math.round(sb * 0.12 * dist * nx);
          data[idx + 3] = 255;
          continue;
        }

        const w1 = Math.sin(nx * 7.6 + ny * 3.6 - phase) * amp;
        const w2 = Math.sin(nx * 14.0 - ny * 4.8 - phase * 1.25) * 0.38 * amp;
        const wave = w1 + w2;

        const u = ny * stripes + nx * (stripes * 0.36) + wave * 0.08;
        const blend = Math.max(0, Math.min(1, (Math.sin(u * Math.PI * 2.0) + 0.1) * 4.8));

        const foldSlope = Math.cos(nx * 7.6 + ny * 3.6 - phase + 0.55);
        const shade = 1 - 0.56 * amp + 0.56 * amp * (0.5 + 0.5 * foldSlope);
        const spec =
          Math.pow(Math.max(0, Math.sin(nx * 7.6 + ny * 3.6 - phase + 1.05)), 5) *
          sheenAmt *
          amp;

        let r = dr + (sr - dr) * blend;
        let g = dg + (sg - dg) * blend;
        let b = db + (sb - db) * blend;

        if (wmPixels && wmAlphaMul > 0.005) {
          const wx = Math.max(0, Math.min(FW - 1, Math.round(x + wave * 7)));
          const wy = Math.max(0, Math.min(FH - 1, Math.round(y + wave * 5)));
          const wi = (wy * FW + wx) * 4;
          const wa = (wmPixels[wi + 3] / 255) * wmAlphaMul;
          if (wa > 0.01) {
            if (wmColorMode) {
              r = r * (1 - wa) + wmPixels[wi] * wa;
              g = g * (1 - wa) + wmPixels[wi + 1] * wa;
              b = b * (1 - wa) + wmPixels[wi + 2] * wa;
            } else {
              const lum =
                (0.299 * wmPixels[wi] + 0.587 * wmPixels[wi + 1] + 0.114 * wmPixels[wi + 2]) / 255;
              const ink = 0.55 + 0.45 * lum;
              r = r * (1 - wa) + tr * ink * wa;
              g = g * (1 - wa) + tg * ink * wa;
              b = b * (1 - wa) + tb * ink * wa;
            }
          }
        }

        data[idx] = Math.min(255, r * shade + spec);
        data[idx + 1] = Math.min(255, g * shade + spec * 0.85);
        data[idx + 2] = Math.min(255, b * shade + spec * 0.85);
        data[idx + 3] = 255;
      }
    }
    fCtx.putImageData(flagImg, 0, 0);
  }

  function drawDustOverlay(ctx, t, cfg, scale = 1) {
    const a = (cfg.dustOpacity / 100) * scale;
    if (a <= 0.005) return;
    const frames = getDustFrames();
    if (!frames.length) return;
    const stepMs = Math.round(1000 / Math.max(1, cfg.dustFps));
    const fIdx = Math.floor(t / stepMs) % frames.length;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a);
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(frames[fIdx], 0, 0, WWCD_BUMPER_WIDTH, WWCD_BUMPER_HEIGHT);
    ctx.restore();
  }

  function drawVignette(ctx, cfg) {
    const v = cfg.vignette / 100;
    if (v <= 0.01) return;
    const W = WWCD_BUMPER_WIDTH;
    const H = WWCD_BUMPER_HEIGHT;
    const g = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.28, W * 0.5, H * 0.5, W * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${(v * 0.85).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function renderFrame(ctx, t, rawCfg, team = {}, opts = {}) {
    if (!ctx) return;
    const cfg = rawCfg || DEFAULT_WWCD_BUMPER;
    if (cfg.templateId === 'gold-kinetic') {
      ctx.clearRect(0, 0, WWCD_BUMPER_WIDTH, WWCD_BUMPER_HEIGHT);
      t2Renderer.renderTemplate2Frame(ctx, t, cfg, team, opts);
      return;
    }
    const W = WWCD_BUMPER_WIDTH;
    const H = WWCD_BUMPER_HEIGHT;
    const strokeR = cfg.strokeWeight / 100;
    const trackR = cfg.tracking / 100;
    const logoSource = team?.logoSource || null;
    const fadeOutAtEnd = opts.fadeOutAtEnd !== false;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = cfg.introBg;
    ctx.fillRect(0, 0, W, H);

    // PHASE 1: 0.00s – 0.28s | 3D Extruded Rotating Emblem
    if (t < 280 && cfg.fxIntro3D) {
      const p = clamp01(t / 280);
      drawDustOverlay(ctx, t, cfg, 1.35);
      const angleRad = (-84 + easeOutCubic(p) * 84) * (Math.PI / 180);
      const cosA = Math.cos(angleRad);
      const sinA = Math.sin(angleRad);
      const depth = 42;
      const slices = 14;
      const scale = 1.65 - easeOutCubic(p) * 0.42;
      const [cr, cg, cb] = hexToRgb(cfg.crestColor);
      for (let s = 0; s < slices; s += 1) {
        const z = (s / (slices - 1) - 0.5) * depth;
        const xOff = z * sinA;
        const isFront = s === slices - 1;
        const mul = isFront ? 1 : 0.36 + (s / slices) * 0.52;
        ctx.save();
        ctx.translate(W / 2 + xOff, H / 2);
        ctx.scale(Math.max(0.06, Math.abs(cosA)) * scale, scale);
        if (cfg.introUseTeamLogo && logoSource) {
          ctx.globalAlpha = isFront ? 1 : 0.45;
          drawLogoContain(ctx, logoSource, 0, 0, 155);
        } else {
          drawVictoryCrest(
            ctx,
            0,
            0,
            140,
            `rgb(${Math.round(cr * mul)},${Math.round(cg * mul)},${Math.round(cb * mul)})`,
            cfg.introBg
          );
        }
        ctx.restore();
      }
    }

    // PHASE 2: 0.24s – 1.66s | Outward-Zooming Counter-Rotating Rings + Center Swap
    if (t >= 240 && t < 1680) {
      const p = clamp01((t - 240) / 1420);
      const zoom = 1.0 + easeOutCubic(p) * 0.56;
      const rot = (t - 240) * 0.00058;

      if (cfg.fxRings) {
        const r1Txt = cfg.ringText1 || 'WINNER WINNER';
        const r2Txt = cfg.ringText2 || 'CHICKEN DINNER';
        drawSymmetricRing(
          ctx,
          r1Txt,
          r1Txt,
          W / 2,
          H / 2,
          165 * zoom,
          22 * Math.min(1.35, zoom),
          cfg.ringInnerColor,
          rot * 1.15,
          0.96,
          trackR + 0.08,
          strokeR * 0.92
        );
        if (t >= 340) {
          const a2 = easeOutCubic(clamp01((t - 340) / 180));
          drawSymmetricRing(
            ctx,
            r2Txt,
            r2Txt,
            W / 2,
            H / 2,
            280 * zoom,
            34 * Math.min(1.32, zoom),
            cfg.ringMidColor,
            -rot * 0.95,
            0.88 * a2,
            trackR + 0.08,
            strokeR * 0.92
          );
        }
        if (t >= 420) {
          const a3 = easeOutCubic(clamp01((t - 420) / 200));
          drawSymmetricRing(
            ctx,
            r1Txt,
            r2Txt,
            W / 2,
            H / 2,
            445 * zoom,
            64 * Math.min(1.28, zoom),
            cfg.ringOuterColor,
            rot * 0.62,
            0.82 * a3,
            trackR + 0.08,
            strokeR * 0.92
          );
        }
      }

      if (t < 720) {
        const cs = 136 * (1 - clamp01((t - 240) / 480) * 0.14);
        if (cfg.introUseTeamLogo && logoSource) {
          drawLogoContain(ctx, logoSource, W / 2, H / 2, cs * 1.25);
        } else {
          drawVictoryCrest(ctx, W / 2, H / 2, cs, cfg.crestColor, cfg.introBg);
        }
      } else {
        const sp = easeOutExpo(clamp01((t - 720) / 180));
        const sc = 0.86 + sp * 0.18;
        const swapTxt = cfg.centerSwapText || '#1';
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(sc, sc);
        ctx.transform(1, 0, -0.22, 1, 0, 0);
        const numH = swapTxt.length > 3 ? 58 : 88;
        const numW = measureWideText(swapTxt, numH, 0.1);
        drawWideText(ctx, swapTxt, -numW / 2, -numH / 2, numH, cfg.centerSwapColor, 0.1, strokeR);
        ctx.restore();
      }
      drawDustOverlay(ctx, t, cfg, 1.15);
      drawVignette(ctx, cfg);
    }

    // PHASE 3: 1.66s – 3.68s | 4-Row Brutalist Counter-Scrolling Marquee Wall
    if (t >= 1660 && t < 3700) {
      const mMs = t - 1660;
      const mSec = mMs / 1000;

      const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, 100, W * 0.5, H * 0.5, W * 0.78);
      bgGrad.addColorStop(0, cfg.marqueeBg1);
      bgGrad.addColorStop(1, cfg.marqueeBg2);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const enterP = easeOutExpo(clamp01(mMs / 340));
      const rowH = 56 + enterP * 68;
      const rowGap = 14 + enterP * 14;
      const startY = (H - (rowH * 4 + rowGap * 3)) / 2;

      const wordsA = (cfg.marqueeA || 'WINNER')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const wordsB = (cfg.marqueeB || 'CHICKEN,DINNER')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const rep = (arr) =>
        arr.length === 0
          ? ['WWCD', 'WWCD']
          : arr.length === 1
            ? [arr[0], arr[0], arr[0], arr[0]]
            : [...arr, ...arr];

      const rowDefs = [
        { words: rep(wordsA), dir: -1, baseOff: -120, fly: -520 },
        { words: rep(wordsB), dir: 1, baseOff: -680, fly: 520 },
        { words: rep(wordsA), dir: -1, baseOff: -260, fly: -460 },
        { words: rep(wordsB), dir: 1, baseOff: -540, fly: 460 },
      ];

      const iconR = cfg.fxBurstIcons ? rowH * 0.25 : 0;
      const iconPad = rowH * 0.4;

      rowDefs.forEach((rd, idx) => {
        const y = startY + idx * (rowH + rowGap);
        let unitW = 0;
        rd.words.forEach((word) => {
          unitW += measureWideText(word, rowH, trackR) + iconPad * 2 + iconR * 2;
        });
        if (unitW <= 1) return;
        const travel = mSec * 145 * rd.dir;
        const flyOff = (1 - enterP) * rd.fly;
        let drawX = ((rd.baseOff + travel) % unitW) - unitW + flyOff;

        while (drawX < W + unitW) {
          let cx = drawX;
          for (let wi = 0; wi < rd.words.length; wi += 1) {
            const word = rd.words[wi];
            const ww = measureWideText(word, rowH, trackR);
            if (cx + ww > -40 && cx < W + 40) {
              drawWideText(ctx, word, cx, y, rowH, cfg.marqueeTextColor, trackR, strokeR);
            }
            cx += ww + iconPad;
            if (cfg.fxBurstIcons && cx + iconR > -20 && cx - iconR < W + 20) {
              drawSeparatorIcon(
                ctx,
                cfg.separatorIcon,
                cx + iconR,
                y + rowH * 0.5,
                iconR,
                cfg.marqueeTextColor
              );
            }
            cx += iconR * 2 + iconPad;
          }
          drawX += unitW;
        }
      });

      if (cfg.fxCornerHud) {
        const chevCount = Math.min(7, Math.max(0, Math.floor((mMs - 220) / 110)));
        const microAlpha = clamp01((mMs - 140) / 180);
        if (microAlpha > 0) {
          ctx.save();
          ctx.globalAlpha = microAlpha;
          drawWideText(
            ctx,
            cfg.microTL || 'WINNER WINNER CHICKEN DINNER',
            36,
            26,
            11,
            cfg.microHudColor,
            0.18,
            0.26
          );
          if (chevCount > 0) {
            drawChevrons(ctx, W - 36 - chevCount * 11, 24, chevCount, 14, cfg.microHudColor, 0.78);
            drawChevrons(ctx, 36, H - 38, chevCount, 14, cfg.microHudColor, 0.78);
          }
          const brText = `${team.match || 'MATCH'}  ${team.tag || 'WWCD'}`;
          const brW = measureWideText(brText, 11, 0.18);
          drawWideText(ctx, brText, W - 36 - brW, H - 36, 11, cfg.microHudColor, 0.18, 0.26);
          ctx.restore();
        }
      }
      drawDustOverlay(ctx, t, cfg, 1.05);
      drawVignette(ctx, cfg);
    }

    // PHASE 4: 3.66s – 6.06s | 3D Waving Flag + Real Logo Pop-Up + Hazard Band + Nameplate
    if (t >= 3660) {
      const hMs = t - 3660;
      const hSec = hMs / 1000;
      const riseP = easeOutCubic(clamp01(hMs / 340));

      ensureWatermarkBuffer(logoSource, cfg);
      renderClothFlag(hSec, riseP, cfg);
      if (flagCanvas) {
        ctx.drawImage(flagCanvas, 0, 0, W, H);
      }

      // Graceful watermark fallback for non-CORS external logos
      if (wmFallbackTainted && cfg.watermarkEnabled && logoSource && cfg.watermarkOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = (cfg.watermarkOpacity / 100) * 0.65 * riseP;
        const driftX = Math.sin(hSec * cfg.flagWaveSpeed) * 14 * (cfg.flagWaveAmp / 100);
        ctx.translate(W * 0.5 + driftX, H * 0.49);
        ctx.rotate((cfg.watermarkAngle * Math.PI) / 180);
        drawLogoContain(ctx, logoSource, 0, 0, H * (cfg.watermarkScale / 100));
        ctx.restore();
      }

      // Upper-right 5 Accent Chevrons
      if (cfg.fxTopChevrons) {
        const topChevP = clamp01((hMs - 550) / 480);
        const topChevCount = Math.min(5, Math.ceil(topChevP * 5));
        if (topChevCount > 0) {
          ctx.save();
          ctx.globalAlpha = 0.94;
          drawChevrons(
            ctx,
            W * 0.56 + topChevP * 18,
            H * 0.045,
            topChevCount,
            40,
            cfg.topChevronsColor,
            0.72
          );
          ctx.restore();
        }
      }

      // Foreground Pop-Up: Real Team Logo
      if (cfg.showLogo !== false && hMs >= 210 && logoSource) {
        const popP = easeOutExpo(clamp01((hMs - 210) / 280));
        const logoBox = cfg.logoSize;
        const logoY = H * (cfg.logoY / 100) + (1 - popP) * 280;
        const alpha = clamp01((hMs - 210) / 110);

        if (cfg.logoGlow && cfg.logoGlowAmt > 0) {
          const [gr, gg, gb] = hexToRgb(cfg.logoGlowColor);
          const rad = logoBox * 0.72;
          const halo = ctx.createRadialGradient(W / 2, logoY, rad * 0.1, W / 2, logoY, rad);
          halo.addColorStop(
            0,
            `rgba(${gr},${gg},${gb},${((cfg.logoGlowAmt / 100) * 0.72 * alpha).toFixed(3)})`
          );
          halo.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
          ctx.fillStyle = halo;
          ctx.fillRect(W / 2 - rad, logoY - rad, rad * 2, rad * 2);
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.shadowColor = 'rgba(0,0,0,0.82)';
        ctx.shadowBlur = cfg.logoShadow;
        ctx.shadowOffsetY = Math.round(cfg.logoShadow * 0.42);
        drawLogoContain(ctx, logoSource, W / 2, logoY, logoBox);
        ctx.restore();
      }

      const barOffX = Number(cfg.teamBarOffsetX) || 0;
      const barOffY = Number(cfg.teamBarOffsetY) || 0;

      // Sliding Diagonal Hazard Chevron Band behind Lower-Third
      if (cfg.fxHazardBand && hMs >= 280) {
        const bandP = easeOutCubic(clamp01((hMs - 280) / 360));
        const drift = hSec * 28;
        ctx.save();
        ctx.globalAlpha = (cfg.hazardBandOpacity / 100) * bandP;
        ctx.fillStyle = cfg.hazardBandColor;
        const bandY = H * 0.715 + barOffY;
        const bandH = H * 0.21;
        const chevronStart = W * 0.54 + drift * 0.5 + barOffX;
        ctx.beginPath();
        ctx.moveTo(0, bandY);
        ctx.lineTo(chevronStart, bandY);
        ctx.lineTo(chevronStart + 58, bandY + bandH / 2);
        ctx.lineTo(chevronStart, bandY + bandH);
        ctx.lineTo(0, bandY + bandH);
        ctx.closePath();
        ctx.fill();
        drawChevrons(ctx, chevronStart + 22, bandY, 7, bandH, cfg.hazardBandColor, 0.44);
        ctx.restore();
      }

      // Lower-Third Stacked Nameplate
      if (hMs >= 290) {
        const ltP = easeOutExpo(clamp01((hMs - 290) / 320));
        const slideX = (1 - ltP) * -90 + barOffX;
        ctx.save();
        ctx.globalAlpha = ltP;

        const eyebrowY = H * 0.732 + barOffY;
        ctx.fillStyle = cfg.eyebrowColor;
        ctx.font = `300 ${cfg.eyebrowSize}px "Segoe UI", system-ui, -apple-system, sans-serif`;
        ctx.textBaseline = 'top';
        ctx.letterSpacing = '3.5px';
        ctx.fillText(cfg.eyebrowText || 'WINNER WINNER CHICKEN DINNER', 52 + slideX, eyebrowY);

        if (cfg.showMeta) {
          const metaStr =
            (cfg.matchMetaOverride || '').trim() ||
            `${team.match || 'MATCH 1'}  ·  ${team.kills ?? 0} ELIMS  ·  SLOT #${team.slot || '01'}`;
          ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
          ctx.letterSpacing = '2.4px';
          ctx.fillStyle = cfg.eyebrowColor;
          ctx.globalAlpha = ltP * 0.84;
          const mw = ctx.measureText(metaStr).width;
          ctx.fillText(metaStr, W - 52 - mw + barOffX, eyebrowY + Math.max(0, (cfg.eyebrowSize - 18) * 0.55));
          ctx.globalAlpha = ltP;
        }

        const teamName = (
          (cfg.teamNameOverride || '').trim() ||
          team.name ||
          'WINNER'
        ).toUpperCase();
        const maxNameW = W - 104;
        let nameH = cfg.heroNameSize;
        let curW = measureWideText(teamName, nameH, trackR);
        if (curW > maxNameW) {
          nameH = Math.max(32, Math.floor(nameH * (maxNameW / curW)));
          curW = measureWideText(teamName, nameH, trackR);
        }

        const ang = (cfg.nameGradAngle * Math.PI) / 180;
        const nameY = H * 0.798 + barOffY;
        const nameGrad = ctx.createLinearGradient(
          52 + slideX,
          nameY,
          52 + slideX + Math.cos(ang) * curW * 0.5,
          nameY + Math.sin(ang) * nameH
        );
        nameGrad.addColorStop(0, cfg.heroNameColor1);
        nameGrad.addColorStop(1, cfg.heroNameColor2);

        ctx.shadowColor = 'rgba(0,0,0,0.68)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        drawWideText(ctx, teamName, 52 + slideX, nameY, nameH, nameGrad, trackR, strokeR);
        ctx.restore();
      }

      drawDustOverlay(ctx, t, cfg, 0.45);
      drawVignette(ctx, cfg);

      const totalMs = getWwcdBumperTotalDurationMs(cfg);
      if (fadeOutAtEnd && t >= totalMs - 340) {
        const outP = easeInOutQuart(clamp01((t - (totalMs - 340)) / 340));
        ctx.fillStyle = `rgba(0,0,0,${outP.toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  return {
    drawWideText,
    renderFrame,
  };
}
