// Configuration, map art lookup & theme presets for the transparent animated Today's Matches source.

export const TODAYS_MATCHES_SOURCE_TYPE = 'todays-matches';

export const MAP_ART_BY_NAME = {
  rondo: ['/overlay/maps/rondo.webp'],
  erangel: ['/overlay/maps/erangel.webp', '/overlay/maps/erangel-2.webp'],
  miramar: ['/overlay/maps/miramar.webp', '/overlay/maps/miramar-2.webp'],
  sanhok: ['/overlay/maps/rondo.webp'],
  vikendi: ['/overlay/maps/erangel-2.webp'],
};

export function resolveMapArtworkUrl(mapName = 'Erangel', occurrenceIdx = 0, customUrl = '') {
  if (customUrl && String(customUrl).trim()) return String(customUrl).trim();
  const key = String(mapName || 'erangel').trim().toLowerCase();
  const list = MAP_ART_BY_NAME[key] || MAP_ART_BY_NAME.erangel;
  return list[occurrenceIdx % list.length];
}

/**
 * Find the WWCD winner (`rank === 1`) for a given match index from `standings`.
 * Shared by both Today's Matches and Iklan Breaktime to dim completed matches & display the winner logo.
 */
export function getMatchWwcdWinner(standings, matchIdx) {
  const matches = Array.isArray(standings?.matches) ? standings.matches : [];
  const rows = Array.isArray(standings?.rows) ? standings.rows : [];
  const match = matches[matchIdx];
  if (!match || !match.scores || typeof match.scores !== 'object') return null;

  let winnerRowId = null;
  let winnerScore = null;
  for (const [rowId, sc] of Object.entries(match.scores)) {
    if (!sc || typeof sc !== 'object') continue;
    const rNum = Number(sc.rank);
    if (Number.isFinite(rNum) && rNum === 1) {
      winnerRowId = rowId;
      winnerScore = sc;
      break;
    }
  }
  if (!winnerRowId) return null;
  const row = rows.find((r) => r && r.id === winnerRowId) || null;
  if (!row) return null;
  const teamTag = String(row.teamTag || row.teamName || '').trim().toUpperCase();
  const logoUrl = row.logoUrl ? String(row.logoUrl).trim() : '';
  return {
    id: row.id,
    teamTag: teamTag || `SLOT ${row.slot || '?'}`,
    teamName: String(row.teamName || '').trim().toUpperCase(),
    logoUrl,
    kills: Math.max(0, Number(winnerScore?.kills) || 0),
  };
}

export const TODAYS_MATCHES_PRESETS = [
  {
    id: 'royal-gold',
    label: 'Royal Gold',
    titleLeftMode: 'solid',
    titleLeftColor1: '#FFFFFF',
    titleLeftColor2: '#CBD5E1',
    titleRightMode: 'gradient',
    titleRightColor1: '#E5D399',
    titleRightColor2: '#B89B4B',
    dividerLeftColor: '#D9C584',
    dividerRightColor: '#2544FF',
    cardBorderColor: '#3B5BFF',
    cardActiveBorderColor: '#E5D399',
    badgeBgMode: 'solid',
    badgeBgColor1: '#0B1020',
    badgeBgColor2: '#1C2847',
    badgeTextColor: '#FFFFFF',
    badgeBorderColor: '#D9C584',
    dashColor: '#3B5BFF',
    mapTextMode: 'solid',
    mapTextColor: '#E5D399',
    mapTextColor2: '#FFFFFF',
    ribbonMode: 'gradient',
    ribbonColor1: '#090C16',
    ribbonColor2: '#112174',
    ribbonStripeColor: '#D9C584',
  },
  {
    id: 'pmgc-crimson',
    label: 'PMGC Crimson',
    titleLeftMode: 'solid',
    titleLeftColor1: '#FFFFFF',
    titleLeftColor2: '#E5E7EB',
    titleRightMode: 'gradient',
    titleRightColor1: '#FB3656',
    titleRightColor2: '#9F1239',
    dividerLeftColor: '#FDE68A',
    dividerRightColor: '#E11D48',
    cardBorderColor: '#E11D48',
    cardActiveBorderColor: '#FDE68A',
    badgeBgMode: 'solid',
    badgeBgColor1: '#180B10',
    badgeBgColor2: '#3B1220',
    badgeTextColor: '#FFFFFF',
    badgeBorderColor: '#FDE68A',
    dashColor: '#FB3656',
    mapTextMode: 'gradient',
    mapTextColor: '#FDE68A',
    mapTextColor2: '#F59E0B',
    ribbonMode: 'gradient',
    ribbonColor1: '#14090D',
    ribbonColor2: '#7F0D18',
    ribbonStripeColor: '#FDE68A',
  },
  {
    id: 'emerald-volt',
    label: 'Emerald Volt',
    titleLeftMode: 'solid',
    titleLeftColor1: '#FFFFFF',
    titleLeftColor2: '#A7F3D0',
    titleRightMode: 'gradient',
    titleRightColor1: '#D7FF00',
    titleRightColor2: '#10B981',
    dividerLeftColor: '#D7FF00',
    dividerRightColor: '#059669',
    cardBorderColor: '#10B981',
    cardActiveBorderColor: '#D7FF00',
    badgeBgMode: 'solid',
    badgeBgColor1: '#0A1613',
    badgeBgColor2: '#133128',
    badgeTextColor: '#FFFFFF',
    badgeBorderColor: '#D7FF00',
    dashColor: '#D7FF00',
    mapTextMode: 'solid',
    mapTextColor: '#D7FF00',
    mapTextColor2: '#FFFFFF',
    ribbonMode: 'gradient',
    ribbonColor1: '#08110F',
    ribbonColor2: '#065F46',
    ribbonStripeColor: '#D7FF00',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    titleLeftMode: 'solid',
    titleLeftColor1: '#FFFFFF',
    titleLeftColor2: '#D1D5DB',
    titleRightMode: 'gradient',
    titleRightColor1: '#FFE28A',
    titleRightColor2: '#D49A24',
    dividerLeftColor: '#F5C451',
    dividerRightColor: '#524429',
    cardBorderColor: '#A17C2F',
    cardActiveBorderColor: '#FFE28A',
    badgeBgMode: 'solid',
    badgeBgColor1: '#121216',
    badgeBgColor2: '#272318',
    badgeTextColor: '#FFE28A',
    badgeBorderColor: '#F5C451',
    dashColor: '#F5C451',
    mapTextMode: 'gradient',
    mapTextColor: '#FFE28A',
    mapTextColor2: '#D49A24',
    ribbonMode: 'gradient',
    ribbonColor1: '#0D0D11',
    ribbonColor2: '#4A3813',
    ribbonStripeColor: '#F5C451',
  },
];

export const DEFAULT_TODAYS_MATCHES_SOURCE = {
  // Texts
  titleLeft: "TODAY'S",
  titleRight: 'MATCHES',
  badgePrefix: 'M',
  showTitleLeft: true,
  showTitleRight: true,
  showDivider: true,
  showBottomRibbon: false,
  showActiveBadgeTag: true,
  activeBadgeTagText: 'LIVE',

  // Match sync mode
  activeMode: 'auto', // 'auto' (follows Sheets activeMatchIdx) | 'manual' | 'none'
  manualActiveIdx: 0,
  dimInactiveCards: true,
  dimCompletedMatches: true,
  completedDimOpacity: 0.62,
  showWwcdOverlay: true,
  wwcdLabel: 'WWCD',
  wwcdBorderColor: '#F5C451',
  wwcdLogoSizePx: 112,
  inactiveOpacity: 0.56,
  maxCards: 0, // 0 = auto follow stands.matches.length (up to 8)

  // Colors (Solid & Gradient)
  ...TODAYS_MATCHES_PRESETS[0],
  titleLeftAngle: 90,
  titleRightAngle: 90,
  badgeBgAngle: 135,
  mapTextAngle: 90,
  ribbonAngle: 90,
  scrimOpacity: 0.72,
  cardActiveGlow: true,
  cardBorderPx: 3,
  cardRadiusPx: 0,
  cardGapPx: 22,
  cardHeightPx: 640,

  // Fonts & Typography
  titleLeftFont: 'Oswald',
  titleLeftSizePx: 108,
  titleLeftTrackingPx: 4,
  titleLeftItalic: false,
  titleRightFont: 'Oswald',
  titleRightSizePx: 108,
  titleRightTrackingPx: 4,
  titleRightItalic: false,
  titleGapPx: 26,
  titleShadow: true,
  badgeFont: 'Oswald',
  badgeSizePx: 26,
  mapFont: 'Oswald',
  mapSizePx: 44,

  // Layout & animation
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  snapEnabled: true,
  animDurationScale: 1,
  cardStaggerMs: 85,

  // Optional custom artwork URL per match index { "0": "https://..." }
  customMapArt: {},
};

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanColor(val, fallback) {
  const s = String(val || '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s : fallback;
}

function cleanMode(val, fallback = 'solid') {
  return val === 'gradient' || val === 'solid' ? val : fallback;
}

function cleanText(val, maxLen, fallback) {
  if (val === null || val === undefined) return fallback;
  return String(val).slice(0, maxLen);
}

function cleanFont(val, fallback = 'Oswald') {
  const s = String(val || '').trim().slice(0, 48);
  return s || fallback;
}

export function mergeTodaysMatchesSource(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_TODAYS_MATCHES_SOURCE;
  const colorKeys = [
    'titleLeftColor1',
    'titleLeftColor2',
    'titleRightColor1',
    'titleRightColor2',
    'dividerLeftColor',
    'dividerRightColor',
    'cardBorderColor',
    'cardActiveBorderColor',
    'wwcdBorderColor',
    'badgeBgColor1',
    'badgeBgColor2',
    'badgeTextColor',
    'badgeBorderColor',
    'dashColor',
    'mapTextColor',
    'mapTextColor2',
    'ribbonColor1',
    'ribbonColor2',
    'ribbonStripeColor',
  ];

  const customMapArt = {};
  if (src.customMapArt && typeof src.customMapArt === 'object' && !Array.isArray(src.customMapArt)) {
    for (const [k, v] of Object.entries(src.customMapArt).slice(0, 12)) {
      const url = String(v || '').trim();
      if (/^[0-9]+$/.test(k) && url) customMapArt[k] = url.slice(0, 2000);
    }
  }

  const merged = {
    ...d,
    titleLeft: cleanText(src.titleLeft, 28, d.titleLeft),
    titleRight: cleanText(src.titleRight, 28, d.titleRight),
    badgePrefix: cleanText(src.badgePrefix, 8, d.badgePrefix),
    activeBadgeTagText: cleanText(src.activeBadgeTagText, 12, d.activeBadgeTagText),
    showTitleLeft: src.showTitleLeft !== false,
    showTitleRight: src.showTitleRight !== false,
    showDivider: src.showDivider !== false,
    showBottomRibbon: src.showBottomRibbon !== false,
    showActiveBadgeTag: src.showActiveBadgeTag !== false,

    activeMode: ['auto', 'manual', 'none'].includes(src.activeMode) ? src.activeMode : d.activeMode,
    manualActiveIdx: Math.round(clampNum(src.manualActiveIdx, 0, 11, d.manualActiveIdx)),
    dimInactiveCards: src.dimInactiveCards !== false,
    dimCompletedMatches: src.dimCompletedMatches !== false,
    completedDimOpacity: clampNum(src.completedDimOpacity, 0.25, 0.9, d.completedDimOpacity),
    showWwcdOverlay: src.showWwcdOverlay !== false,
    wwcdLabel: cleanText(src.wwcdLabel, 12, d.wwcdLabel),
    wwcdLogoSizePx: Math.round(clampNum(src.wwcdLogoSizePx, 52, 180, d.wwcdLogoSizePx)),
    inactiveOpacity: clampNum(src.inactiveOpacity, 0.2, 1, d.inactiveOpacity),
    maxCards: Math.round(clampNum(src.maxCards, 0, 8, d.maxCards)),

    titleLeftMode: cleanMode(src.titleLeftMode, d.titleLeftMode),
    titleRightMode: cleanMode(src.titleRightMode, d.titleRightMode),
    badgeBgMode: cleanMode(src.badgeBgMode, d.badgeBgMode),
    mapTextMode: cleanMode(src.mapTextMode, d.mapTextMode),
    ribbonMode: cleanMode(src.ribbonMode, d.ribbonMode),

    titleLeftAngle: Math.round(clampNum(src.titleLeftAngle, 0, 360, d.titleLeftAngle)),
    titleRightAngle: Math.round(clampNum(src.titleRightAngle, 0, 360, d.titleRightAngle)),
    badgeBgAngle: Math.round(clampNum(src.badgeBgAngle, 0, 360, d.badgeBgAngle)),
    mapTextAngle: Math.round(clampNum(src.mapTextAngle, 0, 360, d.mapTextAngle)),
    ribbonAngle: Math.round(clampNum(src.ribbonAngle, 0, 360, d.ribbonAngle)),
    scrimOpacity: clampNum(src.scrimOpacity, 0, 1, d.scrimOpacity),
    cardActiveGlow: src.cardActiveGlow !== false,
    cardBorderPx: Math.round(clampNum(src.cardBorderPx, 0, 8, d.cardBorderPx)),
    cardRadiusPx: Math.round(clampNum(src.cardRadiusPx, 0, 28, d.cardRadiusPx)),
    cardGapPx: Math.round(clampNum(src.cardGapPx, 6, 48, d.cardGapPx)),
    cardHeightPx: Math.round(clampNum(src.cardHeightPx, 360, 740, d.cardHeightPx)),

    titleLeftFont: cleanFont(src.titleLeftFont, d.titleLeftFont),
    titleLeftSizePx: Math.round(clampNum(src.titleLeftSizePx, 36, 180, d.titleLeftSizePx)),
    titleLeftTrackingPx: Math.round(clampNum(src.titleLeftTrackingPx, -10, 28, d.titleLeftTrackingPx)),
    titleLeftItalic: Boolean(src.titleLeftItalic),
    titleRightFont: cleanFont(src.titleRightFont, d.titleRightFont),
    titleRightSizePx: Math.round(clampNum(src.titleRightSizePx, 36, 180, d.titleRightSizePx)),
    titleRightTrackingPx: Math.round(clampNum(src.titleRightTrackingPx, -10, 28, d.titleRightTrackingPx)),
    titleRightItalic: Boolean(src.titleRightItalic),
    titleGapPx: Math.round(clampNum(src.titleGapPx, 0, 80, d.titleGapPx)),
    titleShadow: src.titleShadow !== false,
    badgeFont: cleanFont(src.badgeFont, d.badgeFont),
    badgeSizePx: Math.round(clampNum(src.badgeSizePx, 14, 42, d.badgeSizePx)),
    mapFont: cleanFont(src.mapFont, d.mapFont),
    mapSizePx: Math.round(clampNum(src.mapSizePx, 20, 68, d.mapSizePx)),

    scale: clampNum(src.scale, 0.45, 1.35, d.scale),
    offsetX: Math.round(clampNum(src.offsetX, -600, 600, d.offsetX)),
    offsetY: Math.round(clampNum(src.offsetY, -400, 400, d.offsetY)),
    snapEnabled: src.snapEnabled !== false,
    animDurationScale: clampNum(src.animDurationScale, 0.4, 2.2, d.animDurationScale),
    cardStaggerMs: Math.round(clampNum(src.cardStaggerMs, 20, 200, d.cardStaggerMs)),
    customMapArt,
  };
  for (const k of colorKeys) merged[k] = cleanColor(src[k], d[k]);
  return merged;
}
