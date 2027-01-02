// Configuration, theme presets & designer helpers for the transparent animated Overall Ranking source.

export const OVERALL_RANKING_SOURCE_TYPE = 'overall-ranking-animated';

/** Two table columns, split evenly. 16 teams = 8/8, 18 teams = 9/9. No empty filler rows. */
export function splitOverallRankingColumns(rows = []) {
  const list = Array.isArray(rows) ? rows.slice(0, 20) : [];
  const splitAt = Math.ceil(list.length / 2);
  return { left: list.slice(0, splitAt), right: list.slice(splitAt) };
}

export const OVERALL_STAT_MODES = [
  { id: 'auto', label: 'Auto (Place / Elims / Total)' },
  { id: 'manual', label: 'Manual (Damage / Knocks / Avg. Survival)' },
];

export const OVERALL_BLOCKS = [
  { id: 'title', label: 'Tajuk' },
  { id: 'pill', label: 'Event & Match' },
  { id: 'banner', label: 'Banner Top 1' },
  { id: 'table', label: 'Jadual #1–#20' },
];

export const DEFAULT_OVERALL_LAYOUT = {
  title: { x: 460, y: 28, scale: 1 },
  pill: { x: 1188, y: 78, scale: 1 },
  banner: { x: 96, y: 162, scale: 1 },
  table: { x: 96, y: 472, scale: 1 },
};

export const OVERALL_THEME_PRESETS = [
  {
    id: 'royal-blue',
    label: 'Royal Blue',
    titleColorMode: 'solid',
    titleColor: '#1836FF',
    titleColor2: '#4F7CFF',
    pillEventMode: 'solid',
    pillBg: '#161B2B',
    pillBg2: '#232B42',
    pillEventTextColor: '#FFFFFF',
    pillMatchMode: 'gradient',
    pillAccentBg: '#1836FF',
    pillAccentBg2: '#0B21C2',
    pillMatchTextColor: '#FFFFFF',
    bannerMode: 'gradient',
    bannerColor1: '#1431EB',
    bannerColor2: '#091DB8',
    bannerBorderColor: '#3B5BFF',
    bannerTextColor: '#FFFFFF',
    bannerLabelColor: '#C5D2FF',
    bannerTagColor: '#F6D67B',
    rowMode: 'solid',
    rowBgColor: '#0E1320',
    rowBgColor2: '#182138',
    rowRank1Mode: 'gradient',
    rowRank1Bg: '#15234A',
    rowRank1Bg2: '#0B1226',
    rowRank1Border: '#F6D67B',
    rowBorderColor: '#25304A',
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
    titleColorMode: 'gradient',
    titleColor: '#FB3656',
    titleColor2: '#9F1239',
    pillEventMode: 'solid',
    pillBg: '#181016',
    pillBg2: '#2B1721',
    pillEventTextColor: '#FFFFFF',
    pillMatchMode: 'gradient',
    pillAccentBg: '#CF1C27',
    pillAccentBg2: '#7F0D18',
    pillMatchTextColor: '#FFFFFF',
    bannerMode: 'gradient',
    bannerColor1: '#CF1C27',
    bannerColor2: '#7F0D18',
    bannerBorderColor: '#FB7185',
    bannerTextColor: '#FFFFFF',
    bannerLabelColor: '#FFD5DD',
    bannerTagColor: '#FDE68A',
    rowMode: 'solid',
    rowBgColor: '#121016',
    rowBgColor2: '#221720',
    rowRank1Mode: 'gradient',
    rowRank1Bg: '#3A111D',
    rowRank1Bg2: '#170910',
    rowRank1Border: '#FDE68A',
    rowBorderColor: '#36222B',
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
    titleColorMode: 'gradient',
    titleColor: '#D7FF00',
    titleColor2: '#10B981',
    pillEventMode: 'solid',
    pillBg: '#0E1916',
    pillBg2: '#162C25',
    pillEventTextColor: '#FFFFFF',
    pillMatchMode: 'gradient',
    pillAccentBg: '#10B981',
    pillAccentBg2: '#047857',
    pillMatchTextColor: '#04120E',
    bannerMode: 'gradient',
    bannerColor1: '#059669',
    bannerColor2: '#064E3B',
    bannerBorderColor: '#34D399',
    bannerTextColor: '#FFFFFF',
    bannerLabelColor: '#B8F5DF',
    bannerTagColor: '#D7FF00',
    rowMode: 'solid',
    rowBgColor: '#0D1514',
    rowBgColor2: '#152522',
    rowRank1Mode: 'gradient',
    rowRank1Bg: '#0D3329',
    rowRank1Bg2: '#071713',
    rowRank1Border: '#D7FF00',
    rowBorderColor: '#1D332E',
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
    titleColorMode: 'gradient',
    titleColor: '#FFE28A',
    titleColor2: '#D49A24',
    pillEventMode: 'solid',
    pillBg: '#141418',
    pillBg2: '#23201B',
    pillEventTextColor: '#FDE68A',
    pillMatchMode: 'gradient',
    pillAccentBg: '#EAB308',
    pillAccentBg2: '#A16207',
    pillMatchTextColor: '#111111',
    bannerMode: 'gradient',
    bannerColor1: '#C7921E',
    bannerColor2: '#6B4809',
    bannerBorderColor: '#FDE68A',
    bannerTextColor: '#FFFFFF',
    bannerLabelColor: '#FEF3C7',
    bannerTagColor: '#111318',
    rowMode: 'solid',
    rowBgColor: '#101116',
    rowBgColor2: '#1E1D19',
    rowRank1Mode: 'gradient',
    rowRank1Bg: '#32260F',
    rowRank1Bg2: '#141008',
    rowRank1Border: '#F5C451',
    rowBorderColor: '#363022',
    rowLogo1Bg: '#B4831D',
    rowTextColor: '#FFFFFF',
    rowMutedTextColor: '#66635B',
    rowTotalColor: '#F5C451',
    headerTextColor: '#C5B896',
    diamondColor: '#F5C451',
  },
];

export const DEFAULT_OVERALL_RANKING_SOURCE = {
  // Texts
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

  // Colors (solid + gradient per surface)
  ...OVERALL_THEME_PRESETS[0],
  titleGradAngle: 90,
  pillEventAngle: 90,
  pillMatchAngle: 90,
  bannerGradAngle: 90,
  rowGradAngle: 90,
  rowRank1Angle: 90,
  bannerBorderPx: 2,
  rowBorderPx: 1,
  pillRadiusPx: 0,
  bannerRadiusPx: 0,
  rowRadiusPx: 0,
  rowOpacity: 0.94,
  bannerOpacity: 1,
  titleShadow: true,

  // Fonts & Typography
  titleFont: 'Oswald',
  titleSizePx: 128,
  titleTrackingPx: -3,
  titleItalic: false,
  pillFont: 'Oswald',
  pillSizePx: 26,
  pillEventMaxW: 360,
  bannerFont: 'Oswald',
  bannerTagSizePx: 54,
  bannerStatSizePx: 62,
  bannerLabelSizePx: 17,
  tableFont: 'Oswald',
  tableRowSizePx: 21,
  tableHeaderSizePx: 13,
  tableRowHeightPx: 42,
  tableColGapPx: 28,
  rowGapPx: 6,

  // Global transform (kept for backward compatibility)
  scale: 1,
  offsetX: 0,
  offsetY: 0,

  // Freeform per-block layout (drag & snap on 1920x1080 canvas)
  layout: DEFAULT_OVERALL_LAYOUT,
  snapEnabled: true,

  // Toggles & animation
  showRankDiamonds: true,
  showTop1Flag: true,
  showTop1Logo: true,
  showTableFlag: true,
  showTableLogo: true,
  showRowLogoBg: true,
  rowLogoBgColor: '#FFFFFF',
  showPlayerCutouts: true,
  showTitle: true,
  showPill: true,
  showBanner: true,
  showTable: true,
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

export function hexToRgba(hex, alpha = 1) {
  const clean = cleanColor(hex, '#0E1320');
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, Number(alpha) || 0))})`;
}

export function buildSurfaceBg(mode, color1, color2, angle = 90, alpha = 1) {
  const c1 = alpha < 1 ? hexToRgba(color1, alpha) : color1;
  if (mode === 'gradient') {
    const c2 = alpha < 1 ? hexToRgba(color2, alpha) : color2;
    return `linear-gradient(${Math.round(Number(angle) || 90)}deg, ${c1}, ${c2})`;
  }
  return c1;
}

export function mergeOverallRankingSource(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_OVERALL_RANKING_SOURCE;
  const colorKeys = [
    'titleColor',
    'titleColor2',
    'pillBg',
    'pillBg2',
    'pillEventTextColor',
    'pillAccentBg',
    'pillAccentBg2',
    'pillMatchTextColor',
    'bannerColor1',
    'bannerColor2',
    'bannerBorderColor',
    'bannerTextColor',
    'bannerLabelColor',
    'bannerTagColor',
    'rowBgColor',
    'rowBgColor2',
    'rowRank1Bg',
    'rowRank1Bg2',
    'rowRank1Border',
    'rowBorderColor',
    'rowLogo1Bg',
    'rowLogoBgColor',
    'rowTextColor',
    'rowMutedTextColor',
    'rowTotalColor',
    'headerTextColor',
    'diamondColor',
  ];

  const rawLayout = src.layout && typeof src.layout === 'object' ? src.layout : {};
  const layout = {};
  for (const key of ['title', 'pill', 'banner', 'table']) {
    const def = DEFAULT_OVERALL_LAYOUT[key];
    const item = rawLayout[key] && typeof rawLayout[key] === 'object' ? rawLayout[key] : {};
    layout[key] = {
      x: Math.round(clampNum(item.x, -400, 1850, def.x)),
      y: Math.round(clampNum(item.y, -200, 1020, def.y)),
      scale: Math.round(clampNum(item.scale, 0.35, 2.2, def.scale) * 100) / 100,
    };
  }

  const merged = {
    ...d,
    titleText: cleanText(src.titleText, 32, d.titleText),
    eventText: cleanText(src.eventText, 40, d.eventText),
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

    titleColorMode: cleanMode(src.titleColorMode, d.titleColorMode),
    pillEventMode: cleanMode(src.pillEventMode, d.pillEventMode),
    pillMatchMode: cleanMode(src.pillMatchMode, d.pillMatchMode),
    bannerMode: cleanMode(src.bannerMode, d.bannerMode),
    rowMode: cleanMode(src.rowMode, d.rowMode),
    rowRank1Mode: cleanMode(src.rowRank1Mode, d.rowRank1Mode),

    titleGradAngle: Math.round(clampNum(src.titleGradAngle, 0, 360, d.titleGradAngle)),
    pillEventAngle: Math.round(clampNum(src.pillEventAngle, 0, 360, d.pillEventAngle)),
    pillMatchAngle: Math.round(clampNum(src.pillMatchAngle, 0, 360, d.pillMatchAngle)),
    bannerGradAngle: Math.round(clampNum(src.bannerGradAngle, 0, 360, d.bannerGradAngle)),
    rowGradAngle: Math.round(clampNum(src.rowGradAngle, 0, 360, d.rowGradAngle)),
    rowRank1Angle: Math.round(clampNum(src.rowRank1Angle, 0, 360, d.rowRank1Angle)),

    bannerBorderPx: Math.round(clampNum(src.bannerBorderPx, 0, 8, d.bannerBorderPx)),
    rowBorderPx: Math.round(clampNum(src.rowBorderPx, 0, 4, d.rowBorderPx)),
    pillRadiusPx: Math.round(clampNum(src.pillRadiusPx, 0, 32, d.pillRadiusPx)),
    bannerRadiusPx: Math.round(clampNum(src.bannerRadiusPx, 0, 32, d.bannerRadiusPx)),
    rowRadiusPx: Math.round(clampNum(src.rowRadiusPx, 0, 20, d.rowRadiusPx)),
    rowOpacity: clampNum(src.rowOpacity, 0.2, 1, d.rowOpacity),
    bannerOpacity: clampNum(src.bannerOpacity, 0.2, 1, d.bannerOpacity),
    titleShadow: src.titleShadow !== false,

    titleFont: cleanFont(src.titleFont, d.titleFont),
    titleSizePx: Math.round(clampNum(src.titleSizePx, 48, 220, d.titleSizePx)),
    titleTrackingPx: Math.round(clampNum(src.titleTrackingPx, -12, 24, d.titleTrackingPx)),
    titleItalic: Boolean(src.titleItalic),
    pillFont: cleanFont(src.pillFont, d.pillFont),
    pillSizePx: Math.round(clampNum(src.pillSizePx, 14, 48, d.pillSizePx)),
    pillEventMaxW: Math.round(clampNum(src.pillEventMaxW, 140, 720, d.pillEventMaxW)),
    bannerFont: cleanFont(src.bannerFont, d.bannerFont),
    bannerTagSizePx: Math.round(clampNum(src.bannerTagSizePx, 24, 96, d.bannerTagSizePx)),
    bannerStatSizePx: Math.round(clampNum(src.bannerStatSizePx, 28, 96, d.bannerStatSizePx)),
    bannerLabelSizePx: Math.round(clampNum(src.bannerLabelSizePx, 11, 28, d.bannerLabelSizePx)),
    tableFont: cleanFont(src.tableFont, d.tableFont),
    tableRowSizePx: Math.round(clampNum(src.tableRowSizePx, 13, 34, d.tableRowSizePx)),
    tableHeaderSizePx: Math.round(clampNum(src.tableHeaderSizePx, 10, 24, d.tableHeaderSizePx)),
    tableRowHeightPx: Math.round(clampNum(src.tableRowHeightPx, 28, 64, d.tableRowHeightPx)),
    tableColGapPx: Math.round(clampNum(src.tableColGapPx, 6, 80, d.tableColGapPx)),
    rowGapPx: Math.round(clampNum(src.rowGapPx, 0, 20, d.rowGapPx)),

    scale: clampNum(src.scale, 0.5, 1.4, d.scale),
    offsetX: Math.round(clampNum(src.offsetX, -400, 400, d.offsetX)),
    offsetY: Math.round(clampNum(src.offsetY, -240, 240, d.offsetY)),
    layout,
    snapEnabled: src.snapEnabled !== false,

    showRankDiamonds: src.showRankDiamonds !== false,
    showTop1Flag: src.showTop1Flag !== false,
    showTop1Logo: src.showTop1Logo !== false,
    showTableFlag: src.showTableFlag !== false,
    showTableLogo: src.showTableLogo !== false,
    showRowLogoBg: src.showRowLogoBg !== false,
    showPlayerCutouts: src.showPlayerCutouts !== false,
    showTitle: src.showTitle !== false,
    showPill: src.showPill !== false,
    showBanner: src.showBanner !== false,
    showTable: src.showTable !== false,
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

export function formatShortMatchLabel(rawLabel) {
  const s = String(rawLabel || '').trim().toUpperCase();
  if (!s) return 'MATCH 1';
  const m = s.match(/MATCH\s*(\d+)/i);
  if (m) return `MATCH ${m[1]}`;
  return s.slice(0, 16);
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
        x: Math.round(clampNum(item.x, -200, 1200, def.x)),
        y: Math.round(clampNum(item.y, -160, 260, def.y)),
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
