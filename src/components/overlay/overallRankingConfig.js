// Configuration, theme presets & row helpers for the transparent animated Overall Ranking source.

export const OVERALL_RANKING_SOURCE_TYPE = 'overall-ranking-animated';

export const OVERALL_STAT_MODES = [
  { id: 'auto', label: 'Auto (Place / Elims / Total)' },
  { id: 'manual', label: 'Manual (Damage / Knocks / Avg. Survival)' },
];

export const OVERALL_THEME_PRESETS = [
  {
    id: 'royal-blue',
    label: 'Royal Blue',
    titleColor: '#1836FF',
    pillBg: '#161B2B',
    pillAccentBg: '#1836FF',
    bannerColor1: '#1431EB',
    bannerColor2: '#091DB8',
    bannerBorderColor: '#3B5BFF',
    bannerTextColor: '#FFFFFF',
    bannerTagColor: '#F6D67B',
    rowBgColor: '#0E1320',
    rowRank1Bg: '#111A36',
    rowRank1Border: '#F6D67B',
    rowLogo1Bg: '#1836FF',
    rowTextColor: '#FFFFFF',
    rowMutedTextColor: '#5B647A',
    rowTotalColor: '#F6D67B',
    headerTextColor: '#98A4C4',
    diamondColor: '#D6BE76',
  },
  {
    id: 'pmgc-crimson',
    label: 'PMGC Crimson',
    titleColor: '#E11D48',
    pillBg: '#181016',
    pillAccentBg: '#CF1C27',
    bannerColor1: '#CF1C27',
    bannerColor2: '#7F0D18',
    bannerBorderColor: '#FB7185',
    bannerTextColor: '#FFFFFF',
    bannerTagColor: '#FDE68A',
    rowBgColor: '#121016',
    rowRank1Bg: '#271017',
    rowRank1Border: '#FDE68A',
    rowLogo1Bg: '#CF1C27',
    rowTextColor: '#FFFFFF',
    rowMutedTextColor: '#6E626A',
    rowTotalColor: '#FDE68A',
    headerTextColor: '#C9A8B0',
    diamondColor: '#FDE68A',
  },
  {
    id: 'emerald-volt',
    label: 'Emerald Volt',
    titleColor: '#10B981',
    pillBg: '#0E1916',
    pillAccentBg: '#059669',
    bannerColor1: '#059669',
    bannerColor2: '#065F46',
    bannerBorderColor: '#34D399',
    bannerTextColor: '#FFFFFF',
    bannerTagColor: '#D7FF00',
    rowBgColor: '#0D1514',
    rowRank1Bg: '#0D2620',
    rowRank1Border: '#D7FF00',
    rowLogo1Bg: '#059669',
    rowTextColor: '#FFFFFF',
    rowMutedTextColor: '#566A65',
    rowTotalColor: '#D7FF00',
    headerTextColor: '#94BEB2',
    diamondColor: '#D7FF00',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    titleColor: '#F5C451',
    pillBg: '#141418',
    pillAccentBg: '#B4831D',
    bannerColor1: '#D4A024',
    bannerColor2: '#8B6210',
    bannerBorderColor: '#FDE68A',
    bannerTextColor: '#FFFFFF',
    bannerTagColor: '#0F1117',
    rowBgColor: '#101116',
    rowRank1Bg: '#211B0F',
    rowRank1Border: '#F5C451',
    rowLogo1Bg: '#B4831D',
    rowTextColor: '#FFFFFF',
    rowMutedTextColor: '#66635B',
    rowTotalColor: '#F5C451',
    headerTextColor: '#C5B896',
    diamondColor: '#F5C451',
  },
];

export const DEFAULT_OVERALL_RANKING_SOURCE = {
  titleText: 'RANKING',
  eventText: '',
  matchTextOverride: '',
  emptyTeamText: 'TEAM NAME',
  statsMode: 'auto', // 'auto' | 'manual' (Option C)
  manualStatLabel1: 'DAMAGE',
  manualStatLabel2: 'KNOCKS',
  manualStatLabel3: 'AVG. SURVIVAL',
  autoStatLabel1: 'PLACE PTS.',
  autoStatLabel2: 'ELIMS',
  autoStatLabel3: 'TOTAL PTS.',
  colRankLabel: 'RANK',
  colTeamLabel: 'TEAMS',
  colPlaceLabel: 'PLACE PTS.',
  colElimsLabel: 'ELIMS',
  colTotalLabel: 'TOTAL PTS.',
  ...OVERALL_THEME_PRESETS[0],
  bannerGradAngle: 90,
  rowOpacity: 0.94,
  bannerOpacity: 1,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rowGapPx: 6,
  showRankDiamonds: true,
  showTop1Flag: true,
  showTop1Logo: true,
  showPlayerCutouts: true,
  enableSheen: true,
  enablePlayerPop: true,
  animDurationScale: 1,
  rowStaggerMs: 42,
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

function cleanText(val, maxLen, fallback) {
  if (val === null || val === undefined) return fallback;
  return String(val).slice(0, maxLen);
}

export function mergeOverallRankingSource(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_OVERALL_RANKING_SOURCE;
  const colorKeys = [
    'titleColor',
    'pillBg',
    'pillAccentBg',
    'bannerColor1',
    'bannerColor2',
    'bannerBorderColor',
    'bannerTextColor',
    'bannerTagColor',
    'rowBgColor',
    'rowRank1Bg',
    'rowRank1Border',
    'rowLogo1Bg',
    'rowTextColor',
    'rowMutedTextColor',
    'rowTotalColor',
    'headerTextColor',
    'diamondColor',
  ];
  const merged = {
    ...d,
    titleText: cleanText(src.titleText, 32, d.titleText),
    eventText: cleanText(src.eventText, 36, d.eventText),
    matchTextOverride: cleanText(src.matchTextOverride, 24, d.matchTextOverride),
    emptyTeamText: cleanText(src.emptyTeamText, 24, d.emptyTeamText),
    statsMode: src.statsMode === 'manual' ? 'manual' : 'auto',
    manualStatLabel1: cleanText(src.manualStatLabel1, 18, d.manualStatLabel1),
    manualStatLabel2: cleanText(src.manualStatLabel2, 18, d.manualStatLabel2),
    manualStatLabel3: cleanText(src.manualStatLabel3, 18, d.manualStatLabel3),
    autoStatLabel1: cleanText(src.autoStatLabel1, 18, d.autoStatLabel1),
    autoStatLabel2: cleanText(src.autoStatLabel2, 18, d.autoStatLabel2),
    autoStatLabel3: cleanText(src.autoStatLabel3, 18, d.autoStatLabel3),
    colRankLabel: cleanText(src.colRankLabel, 14, d.colRankLabel),
    colTeamLabel: cleanText(src.colTeamLabel, 16, d.colTeamLabel),
    colPlaceLabel: cleanText(src.colPlaceLabel, 16, d.colPlaceLabel),
    colElimsLabel: cleanText(src.colElimsLabel, 14, d.colElimsLabel),
    colTotalLabel: cleanText(src.colTotalLabel, 16, d.colTotalLabel),
    bannerGradAngle: Math.round(clampNum(src.bannerGradAngle, 0, 360, d.bannerGradAngle)),
    rowOpacity: clampNum(src.rowOpacity, 0.2, 1, d.rowOpacity),
    bannerOpacity: clampNum(src.bannerOpacity, 0.2, 1, d.bannerOpacity),
    scale: clampNum(src.scale, 0.5, 1.4, d.scale),
    offsetX: Math.round(clampNum(src.offsetX, -400, 400, d.offsetX)),
    offsetY: Math.round(clampNum(src.offsetY, -240, 240, d.offsetY)),
    rowGapPx: Math.round(clampNum(src.rowGapPx, 0, 20, d.rowGapPx)),
    showRankDiamonds: src.showRankDiamonds !== false,
    showTop1Flag: src.showTop1Flag !== false,
    showTop1Logo: src.showTop1Logo !== false,
    showPlayerCutouts: src.showPlayerCutouts !== false,
    enableSheen: src.enableSheen !== false,
    enablePlayerPop: src.enablePlayerPop !== false,
    animDurationScale: clampNum(src.animDurationScale, 0.4, 2.2, d.animDurationScale),
    rowStaggerMs: Math.round(clampNum(src.rowStaggerMs, 10, 120, d.rowStaggerMs)),
  };
  for (const key of colorKeys) {
    merged[key] = cleanColor(src[key], d[key]);
  }
  return merged;
}

// Tight overlapping V-formation presets matching the broadcast mockup (coordinates relative to 620x310 hero cutout zone).
export const PLAYER_LAYOUT_PRESETS = {
  tight4: [
    { x: 10, y: 12, scale: 0.94, zIndex: 1, flipX: false },
    { x: 142, y: 20, scale: 0.98, zIndex: 3, flipX: false },
    { x: 274, y: 18, scale: 0.96, zIndex: 2, flipX: false },
    { x: 400, y: 8, scale: 0.95, zIndex: 1, flipX: false },
  ],
  trio3: [
    { x: 55, y: 18, scale: 0.96, zIndex: 1, flipX: false },
    { x: 205, y: 8, scale: 1.04, zIndex: 3, flipX: false },
    { x: 355, y: 18, scale: 0.96, zIndex: 2, flipX: false },
  ],
  duo2: [
    { x: 118, y: 12, scale: 1.04, zIndex: 2, flipX: false },
    { x: 295, y: 12, scale: 1.04, zIndex: 1, flipX: false },
  ],
  spread4: [
    { x: 0, y: 18, scale: 0.88, zIndex: 1, flipX: false },
    { x: 148, y: 18, scale: 0.88, zIndex: 2, flipX: false },
    { x: 296, y: 18, scale: 0.88, zIndex: 3, flipX: false },
    { x: 444, y: 18, scale: 0.88, zIndex: 4, flipX: false },
  ],
};

export function getPresetPhotoLayout(countOrPreset = 'tight4') {
  if (typeof countOrPreset === 'string' && PLAYER_LAYOUT_PRESETS[countOrPreset]) {
    return PLAYER_LAYOUT_PRESETS[countOrPreset];
  }
  if (countOrPreset === 2) return PLAYER_LAYOUT_PRESETS.duo2;
  if (countOrPreset === 3) return PLAYER_LAYOUT_PRESETS.trio3;
  return PLAYER_LAYOUT_PRESETS.tight4;
}

export function normalizePlayerPhotos(rawPhotos) {
  if (!Array.isArray(rawPhotos)) return [];
  const defaults = PLAYER_LAYOUT_PRESETS.tight4;
  return rawPhotos
    .slice(0, 4)
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const url = String(item.url || '').trim();
      if (!url) return null;
      const slotIdx = Math.max(0, Math.min(3, Math.round(Number(item.slotIdx ?? idx) || 0)));
      const def = defaults[slotIdx] || defaults[0];
      return {
        id: String(item.id || `pp-${slotIdx}-${idx}`).slice(0, 48),
        slotIdx,
        ign: String(item.ign || '').trim().slice(0, 28),
        url: url.slice(0, 2000),
        x: Math.round(clampNum(item.x, -160, 620, def.x)),
        y: Math.round(clampNum(item.y, -120, 260, def.y)),
        scale: Math.round(clampNum(item.scale, 0.35, 2.2, def.scale) * 100) / 100,
        zIndex: Math.round(clampNum(item.zIndex, 1, 10, def.zIndex)),
        flipX: Boolean(item.flipX),
      };
    })
    .filter(Boolean);
}

export function normalizeManualStats(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const damage = raw.damage === '' || raw.damage === null || raw.damage === undefined
    ? ''
    : String(raw.damage).trim().slice(0, 10);
  const knocks = raw.knocks === '' || raw.knocks === null || raw.knocks === undefined
    ? ''
    : String(raw.knocks).trim().slice(0, 8);
  const avgSurvival = raw.avgSurvival === '' || raw.avgSurvival === null || raw.avgSurvival === undefined
    ? ''
    : String(raw.avgSurvival).trim().slice(0, 10);
  if (!damage && !knocks && !avgSurvival) return null;
  return { damage, knocks, avgSurvival };
}

export function hexToRgba(hex, alpha = 1) {
  const clean = cleanColor(hex, '#0E1320');
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, Number(alpha) || 0))})`;
}
