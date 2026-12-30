// Configuration & theme presets for the transparent animated Iklan Breaktime source.

export const IKLAN_BREAKTIME_SOURCE_TYPE = 'iklan-breaktime';

export const DEFAULT_SIDEBAR_ART = '/overlay/breaktime-sidebar.webp?v=3';

export const IKLAN_BREAKTIME_PRESETS = [
  {
    id: 'royal-blue',
    label: 'Royal Blue',
    tabMode: 'gradient',
    tabColor1: '#1836FF',
    tabColor2: '#0B21C2',
    tabTextColor: '#FFFFFF',
    tabBorderColor: '#D9C584',
    sidebarBgMode: 'solid',
    sidebarBgColor1: '#0A0E1C',
    sidebarBgColor2: '#131C3A',
    sidebarLineColor: '#3346FF',
    sidebarAccentLineColor: '#D9C584',
    sidebarTextColor: '#FFFFFF',
    cardHeaderBgMode: 'solid',
    cardHeaderBg1: '#090D18',
    cardHeaderBg2: '#141B30',
    cardHeaderTextColor: '#FFFFFF',
    badgeColor: '#D9C584',
    timeBoxBgMode: 'gradient',
    timeBoxColor1: '#1836FF',
    timeBoxColor2: '#0B21C2',
    timeBoxTextColor: '#FFFFFF',
    cardBorderColor: '#3346FF',
    cardActiveBorderColor: '#D9C584',
    wwcdBorderColor: '#F5C451',
  },
  {
    id: 'pmgc-crimson',
    label: 'PMGC Crimson',
    tabMode: 'gradient',
    tabColor1: '#E11D48',
    tabColor2: '#881337',
    tabTextColor: '#FFFFFF',
    tabBorderColor: '#FDE68A',
    sidebarBgMode: 'solid',
    sidebarBgColor1: '#140B10',
    sidebarBgColor2: '#2B121C',
    sidebarLineColor: '#E11D48',
    sidebarAccentLineColor: '#FDE68A',
    sidebarTextColor: '#FFFFFF',
    cardHeaderBgMode: 'solid',
    cardHeaderBg1: '#120A0E',
    cardHeaderBg2: '#28111A',
    cardHeaderTextColor: '#FFFFFF',
    badgeColor: '#FDE68A',
    timeBoxBgMode: 'gradient',
    timeBoxColor1: '#E11D48',
    timeBoxColor2: '#881337',
    timeBoxTextColor: '#FFFFFF',
    cardBorderColor: '#E11D48',
    cardActiveBorderColor: '#FDE68A',
    wwcdBorderColor: '#FDE68A',
  },
  {
    id: 'emerald-volt',
    label: 'Emerald Volt',
    tabMode: 'gradient',
    tabColor1: '#10B981',
    tabColor2: '#047857',
    tabTextColor: '#04120E',
    tabBorderColor: '#D7FF00',
    sidebarBgMode: 'solid',
    sidebarBgColor1: '#08120F',
    sidebarBgColor2: '#0F2721',
    sidebarLineColor: '#10B981',
    sidebarAccentLineColor: '#D7FF00',
    sidebarTextColor: '#FFFFFF',
    cardHeaderBgMode: 'solid',
    cardHeaderBg1: '#07110E',
    cardHeaderBg2: '#10241E',
    cardHeaderTextColor: '#FFFFFF',
    badgeColor: '#D7FF00',
    timeBoxBgMode: 'gradient',
    timeBoxColor1: '#10B981',
    timeBoxColor2: '#047857',
    timeBoxTextColor: '#04120E',
    cardBorderColor: '#10B981',
    cardActiveBorderColor: '#D7FF00',
    wwcdBorderColor: '#D7FF00',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    tabMode: 'gradient',
    tabColor1: '#EAB308',
    tabColor2: '#92400E',
    tabTextColor: '#111111',
    tabBorderColor: '#FDE68A',
    sidebarBgMode: 'solid',
    sidebarBgColor1: '#0E0E12',
    sidebarBgColor2: '#231D11',
    sidebarLineColor: '#D49A24',
    sidebarAccentLineColor: '#FDE68A',
    sidebarTextColor: '#FFE28A',
    cardHeaderBgMode: 'solid',
    cardHeaderBg1: '#0E0E12',
    cardHeaderBg2: '#221C11',
    cardHeaderTextColor: '#FFFFFF',
    badgeColor: '#F5C451',
    timeBoxBgMode: 'gradient',
    timeBoxColor1: '#D49A24',
    timeBoxColor2: '#78500B',
    timeBoxTextColor: '#111111',
    cardBorderColor: '#A17C2F',
    cardActiveBorderColor: '#FFE28A',
    wwcdBorderColor: '#FFE28A',
  },
];

export const DEFAULT_IKLAN_BREAKTIME_SOURCE = {
  // Texts & toggles
  tabText: 'RECAP',
  badgePrefix: 'M',
  wwcdLabel: 'WWCD',
  sidebarTextTop: '',
  sidebarTextBottom: '',
  showTab: true,
  showSidebar: true,
  showSidebarArt: true,
  showSidebarLogo: false,
  showDividerLines: true,
  showTimeBox: true, // Explicit ON/OFF button for the blue time box!
  showWwcdOverlay: true,
  dimCompletedMatches: true,
  completedDimOpacity: 0.62,

  // Assets
  sidebarArtUrl: DEFAULT_SIDEBAR_ART,
  sidebarLogoUrl: '',
  customMapArt: {},

  // Per-match schedule times (editable!)
  matchTimes: {
    0: '17:15',
    1: '18:00',
    2: '18:45',
    3: '19:30',
    4: '20:15',
    5: '21:00',
  },

  // Match sync
  activeMode: 'auto', // 'auto' | 'manual' | 'none'
  manualActiveIdx: 0,
  maxCards: 0, // 0 = follow standings.matches.length (up to 8)

  // Colors (solid & gradient)
  ...IKLAN_BREAKTIME_PRESETS[0],
  tabAngle: 90,
  sidebarBgAngle: 180,
  sidebarBgOpacity: 0,
  cardHeaderBgAngle: 90,
  timeBoxAngle: 90,

  // Sizing & Typography
  sidebarWidthPx: 359,
  sidebarArtHeightPct: 100,
  stripHeightPx: 205,
  cardHeaderH: 44,
  cardGapPx: 6,
  cardBorderPx: 2,
  tabFont: 'Oswald',
  tabSizePx: 44,
  tabSkewDeg: -14,
  cardFont: 'Oswald',
  badgeSizePx: 24,
  mapSizePx: 20,
  timeSizePx: 20,
  wwcdLogoSizePx: 74,

  // Layout & animation
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  snapEnabled: true,
  animDurationScale: 1,
  cardStaggerMs: 75,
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

export function mergeIklanBreaktimeSource(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_IKLAN_BREAKTIME_SOURCE;
  const colorKeys = [
    'tabColor1',
    'tabColor2',
    'tabTextColor',
    'tabBorderColor',
    'sidebarBgColor1',
    'sidebarBgColor2',
    'sidebarLineColor',
    'sidebarAccentLineColor',
    'sidebarTextColor',
    'cardHeaderBg1',
    'cardHeaderBg2',
    'cardHeaderTextColor',
    'badgeColor',
    'timeBoxColor1',
    'timeBoxColor2',
    'timeBoxTextColor',
    'cardBorderColor',
    'cardActiveBorderColor',
    'wwcdBorderColor',
  ];

  const customMapArt = {};
  if (src.customMapArt && typeof src.customMapArt === 'object' && !Array.isArray(src.customMapArt)) {
    for (const [k, v] of Object.entries(src.customMapArt).slice(0, 12)) {
      const url = String(v || '').trim();
      if (/^[0-9]+$/.test(k) && url) customMapArt[k] = url.slice(0, 2000);
    }
  }

  const matchTimes = { ...d.matchTimes };
  if (src.matchTimes && typeof src.matchTimes === 'object' && !Array.isArray(src.matchTimes)) {
    for (const [k, v] of Object.entries(src.matchTimes).slice(0, 12)) {
      if (/^[0-9]+$/.test(k)) matchTimes[k] = String(v ?? '').slice(0, 12);
    }
  }

  const merged = {
    ...d,
    tabText: cleanText(src.tabText, 24, d.tabText),
    badgePrefix: cleanText(src.badgePrefix, 8, d.badgePrefix),
    wwcdLabel: cleanText(src.wwcdLabel, 12, d.wwcdLabel),
    sidebarTextTop: cleanText(src.sidebarTextTop, 40, d.sidebarTextTop),
    sidebarTextBottom: cleanText(src.sidebarTextBottom, 48, d.sidebarTextBottom),
    showTab: src.showTab !== false,
    showSidebar: src.showSidebar !== false,
    showSidebarArt: src.showSidebarArt !== false,
    showSidebarLogo: Boolean(src.showSidebarLogo),
    showDividerLines: src.showDividerLines !== false,
    showTimeBox: src.showTimeBox !== false,
    showWwcdOverlay: src.showWwcdOverlay !== false,
    dimCompletedMatches: src.dimCompletedMatches !== false,
    completedDimOpacity: clampNum(src.completedDimOpacity, 0.25, 0.9, d.completedDimOpacity),

    sidebarArtUrl: (() => {
      const u = String(src.sidebarArtUrl || '').trim();
      if (
        !u ||
        u === '/overlay/breaktime-sidebar.webp' ||
        u === '/overlay/breaktime-sidebar.webp?v=2'
      ) {
        return d.sidebarArtUrl;
      }
      return u.slice(0, 2000);
    })(),
    sidebarLogoUrl: String(src.sidebarLogoUrl || '').trim().slice(0, 2000),
    customMapArt,
    matchTimes,

    activeMode: ['auto', 'manual', 'none'].includes(src.activeMode) ? src.activeMode : d.activeMode,
    manualActiveIdx: Math.round(clampNum(src.manualActiveIdx, 0, 11, d.manualActiveIdx)),
    maxCards: Math.round(clampNum(src.maxCards, 0, 8, d.maxCards)),

    tabMode: cleanMode(src.tabMode, d.tabMode),
    sidebarBgMode: cleanMode(src.sidebarBgMode, d.sidebarBgMode),
    cardHeaderBgMode: cleanMode(src.cardHeaderBgMode, d.cardHeaderBgMode),
    timeBoxBgMode: cleanMode(src.timeBoxBgMode, d.timeBoxBgMode),

    tabAngle: Math.round(clampNum(src.tabAngle, 0, 360, d.tabAngle)),
    sidebarBgAngle: Math.round(clampNum(src.sidebarBgAngle, 0, 360, d.sidebarBgAngle)),
    sidebarBgOpacity: clampNum(src.sidebarBgOpacity, 0, 1, d.sidebarBgOpacity),
    cardHeaderBgAngle: Math.round(clampNum(src.cardHeaderBgAngle, 0, 360, d.cardHeaderBgAngle)),
    timeBoxAngle: Math.round(clampNum(src.timeBoxAngle, 0, 360, d.timeBoxAngle)),

    sidebarWidthPx: Math.round(clampNum(src.sidebarWidthPx, 180, 560, d.sidebarWidthPx)),
    sidebarArtHeightPct: Math.round(clampNum(src.sidebarArtHeightPct, 35, 100, d.sidebarArtHeightPct)),
    stripHeightPx: Math.round(clampNum(src.stripHeightPx, 140, 340, d.stripHeightPx)),
    cardHeaderH: Math.round(clampNum(src.cardHeaderH, 28, 68, d.cardHeaderH)),
    cardGapPx: Math.round(clampNum(src.cardGapPx, 0, 24, d.cardGapPx)),
    cardBorderPx: Math.round(clampNum(src.cardBorderPx, 0, 8, d.cardBorderPx)),
    tabFont: cleanFont(src.tabFont, d.tabFont),
    tabSizePx: Math.round(clampNum(src.tabSizePx, 20, 72, d.tabSizePx)),
    tabSkewDeg: Math.round(clampNum(src.tabSkewDeg, -28, 28, d.tabSkewDeg)),
    cardFont: cleanFont(src.cardFont, d.cardFont),
    badgeSizePx: Math.round(clampNum(src.badgeSizePx, 14, 38, d.badgeSizePx)),
    mapSizePx: Math.round(clampNum(src.mapSizePx, 12, 34, d.mapSizePx)),
    timeSizePx: Math.round(clampNum(src.timeSizePx, 12, 32, d.timeSizePx)),
    wwcdLogoSizePx: Math.round(clampNum(src.wwcdLogoSizePx, 36, 130, d.wwcdLogoSizePx)),

    scale: clampNum(src.scale, 0.45, 1.35, d.scale),
    offsetX: Math.round(clampNum(src.offsetX, -600, 600, d.offsetX)),
    offsetY: Math.round(clampNum(src.offsetY, -400, 400, d.offsetY)),
    snapEnabled: src.snapEnabled !== false,
    animDurationScale: clampNum(src.animDurationScale, 0.4, 2.2, d.animDurationScale),
    cardStaggerMs: Math.round(clampNum(src.cardStaggerMs, 20, 200, d.cardStaggerMs)),
  };
  for (const k of colorKeys) merged[k] = cleanColor(src[k], d[k]);
  return merged;
}
