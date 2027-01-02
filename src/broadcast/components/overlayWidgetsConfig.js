import { mergeWwcdBumper } from '../../components/overlay/wwcdBumperEngine';
import { mergeStinger3d } from '../../components/overlay/stinger3dConfig';

/**
 * Unified Canva-style & Animation Studio configuration schema, deep-merge defaults,
 * and real-time cross-tab / OBS WebSocket sync helpers for all 8 PMGC Live Overlay widgets.
 * Pure JS (zero DOM/framework imports required for math/merge helpers).
 */

export const OVERLAY_WIDGET_KEYS = [
  'statusPill',
  'liveSidebar',
  'top4Endgame',
  'firstBlood',
  'mostKillLeader',
  'throneCrown',
  'throneOvertake',
  'squadWipe',
];

export const OVERLAY_WIDGET_META = {
  statusPill: {
    key: 'statusPill',
    label: 'Status Bar Live (Alive/Teams)',
    shortLabel: 'Status Bar',
    kind: 'hud',
    badge: 'LIVE',
    eventType: null,
  },
  liveSidebar: {
    key: 'liveSidebar',
    label: 'Sidebar Standings',
    shortLabel: 'Sidebar',
    kind: 'hud',
    badge: 'OVERALL STANDINGS',
    eventType: null,
  },
  top4Endgame: {
    key: 'top4Endgame',
    label: 'HUD Top 4 Survival %',
    shortLabel: 'Top 4',
    kind: 'hud',
    badge: 'TOP 4 ENDGAME',
    eventType: null,
  },
  firstBlood: {
    key: 'firstBlood',
    label: 'Banner First Blood',
    shortLabel: 'First Blood',
    kind: 'banner',
    badge: 'FIRST BLOOD',
    eventType: 'FIRST_BLOOD',
  },
  mostKillLeader: {
    key: 'mostKillLeader',
    label: 'Kad Most Kill Leader',
    shortLabel: 'Most Elims',
    kind: 'banner',
    badge: 'KILL LEADER',
    eventType: 'MOST_KILL',
  },
  throneCrown: {
    key: 'throneCrown',
    label: 'UNSTOPPABLE (15 Team)',
    shortLabel: 'Unstoppable',
    kind: 'banner',
    badge: 'UNSTOPPABLE',
    eventType: 'UNSTOPPABLE',
  },
  throneOvertake: {
    key: 'throneOvertake',
    label: 'Banner Throne Overtake (Top 6)',
    shortLabel: 'Throne',
    kind: 'banner',
    badge: 'NEW LEADER',
    eventType: 'THRONE_OVERTAKE',
  },
  squadWipe: {
    key: 'squadWipe',
    label: 'Squad Wipe (OBS /overlay)',
    shortLabel: 'Squad Wipe',
    kind: 'banner',
    badge: 'SQUAD WIPE',
    eventType: 'SQUAD_WIPE',
  },
};

export const EVENT_TYPE_TO_WIDGET_KEY = {
  FIRST_BLOOD: 'firstBlood',
  MOST_KILL: 'mostKillLeader',
  KILL_LEADER: 'mostKillLeader',
  UNSTOPPABLE: 'throneCrown',
  THRONE_OVERTAKE: 'throneOvertake',
  SQUAD_WIPE: 'squadWipe',
};

/** 1-to-1 binding between Studio `SOURCES` layer types and `config.overlayWidgets` keys. */
export const SOURCE_TYPE_TO_WIDGET_KEY = {
  'elim-notification': 'squadWipe',
  'pmgc-first-blood': 'firstBlood',
  'pmgc-most-kill': 'mostKillLeader',
  'pmgc-throne-overtake': 'throneOvertake',
  'pmgc-top4-endgame': 'top4Endgame',
  'pmgc-throne-crown': 'throneCrown',
  'pmgc-status-pill': 'statusPill',
  'ingame-standings': 'liveSidebar',
};

/** 6 native PMGC individual layers seeded inside `INGAME RANKING` & `+ Source`. */
export const PMGC_NATIVE_LAYER_SPECS = [
  { type: 'pmgc-first-blood', widgetKey: 'firstBlood', id: 'src-pmgc-first-blood', label: 'Banner First Blood' },
  { type: 'pmgc-most-kill', widgetKey: 'mostKillLeader', id: 'src-pmgc-most-kill', label: 'Kad Most Kill Leader' },
  { type: 'pmgc-throne-overtake', widgetKey: 'throneOvertake', id: 'src-pmgc-throne-overtake', label: 'Banner Throne Overtake (Top 6)' },
  { type: 'pmgc-top4-endgame', widgetKey: 'top4Endgame', id: 'src-pmgc-top4-endgame', label: 'HUD Top 4 Survival %' },
  { type: 'pmgc-throne-crown', widgetKey: 'throneCrown', id: 'src-pmgc-throne-crown', label: 'UNSTOPPABLE (15 Team)' },
  { type: 'pmgc-status-pill', widgetKey: 'statusPill', id: 'src-pmgc-status-pill', label: 'Status Bar Live (Alive/Teams)' },
];

export const PMGC_LAYER_SPEC_BY_TYPE = Object.fromEntries(
  PMGC_NATIVE_LAYER_SPECS.map((spec) => [spec.type, spec])
);

export function isPmgcWidgetSourceType(type) {
  return Boolean(PMGC_LAYER_SPEC_BY_TYPE[type]);
}

/**
 * Compute OBS stacking z-index values from Studio `sources[]` order
 * (index 0 = top-most front layer, last index = back layer).
 */
export function computeWidgetZIndicesFromSources(sources = []) {
  const list = Array.isArray(sources) ? sources : [];
  const updates = {};
  for (let i = 0; i < list.length; i += 1) {
    const widgetKey = SOURCE_TYPE_TO_WIDGET_KEY[list[i]?.type];
    if (!widgetKey) continue;
    updates[widgetKey] = 20 + (list.length - 1 - i);
  }
  return updates;
}

const COMMON_VISUAL_DEFAULTS = {
  bgColor: '#0B0D12',
  bgColor2: '#161B26',
  bgOpacity: 0.9,
  textColor: '#FFFFFF',
  accentColor: '#250B3B',
  badgeBgColor: '',
  badgeTextColor: '',
  wingBgColor: '',
  barBgColor: '#090B10',
  borderColor: '#FFFFFF',
  borderWidth: 1,
  borderOpacity: 0.14,
  padX: 16,
  padY: 10,
  textAlign: 'left',
  borderRadius: 0,
  bannerShape: 'skewed',
  bannerSkewPx: 18,
  surfaceStyle: 'faceted',
  gradType: 'linear',
  gradAngle: 115,
  gradTarget: 'body',
  gradStops: [],
  fontWeightStyle: 'italic',
  showWing: true,
  showTeamBar: true,
  showLogo: true,
  logoSize: 0,
  rankWinGap: 2,
  rankTextColor: '',
  winTextColor: '',
  showSheen: true,
  showSlamFlash: true,
  showShutterBars: true,
  durationMs: 6000,
  slamMs: 620,
  morphStartMs: 2750,
  morphDurationMs: 750,
  exitMs: 550,
  animStyle: 'auto',
  numberFont: 'default',
  subFontFamily: 'default',
  numberFontSize: 0,
  subFontSize: 0,
  stage2Text: '',
  barSubText: '',
  scale: 1,
  x: 0,
  y: 0,
};

export const DEFAULT_OVERLAY_WIDGETS = {
  statusPill: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 25,
    bgOpacity: 0.88,
    bannerShape: 'rect',
    bannerSkewPx: 0,
    surfaceStyle: 'solid',
    gradTarget: 'left',
    fontWeightStyle: 'normal',
    padX: 14,
    padY: 8,
    displayFont: 'default',
    numberFont: 'default',
    fontSize: 18,
    stage1Text: 'LIVE',
    wingBottomText: '',
  },
  liveSidebar: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 20,
    bgOpacity: 0.78,
    bannerShape: 'rect',
    bannerSkewPx: 0,
    surfaceStyle: 'solid',
    gradTarget: 'left',
    fontWeightStyle: 'normal',
    padX: 14,
    padY: 8,
    displayFont: 'default',
    numberFont: 'default',
    fontSize: 13,
    stage1Text: 'OVERALL STANDINGS',
    wingBottomText: '',
  },
  top4Endgame: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 30,
    bgOpacity: 0.88,
    bannerShape: 'rect',
    bannerSkewPx: 0,
    surfaceStyle: 'faceted',
    gradType: 'linear',
    gradAngle: 115,
    gradTarget: 'left',
    gradStops: [],
    fontWeightStyle: 'normal',
    layoutPreset: 'preset1', // preset1 default | preset2 legacy | crimson/forest/ember/teal/slate stock
    showFlag: false,
    flagSize: 0,
    helmetSize: 0,
    padX: 16,
    padY: 12,
    headerBgColor: '#090B10',
    leaderBarColor: '#FFFFFF',
    lastManColor: '#FFFFFF',
    displayFont: 'default',
    numberFont: 'default',
    fontSize: 18,
    stage1Text: 'TOP 4 ENDGAME',
    wingBottomText: 'ENDGAME',
  },
  firstBlood: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 45,
    accentColor: '#CF1C27',
    fontFamily: 'default',
    fontSize: 28,
    stage1Text: 'FIRST BLOOD',
    wingBottomText: 'FIRST',
  },
  mostKillLeader: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 42,
    accentColor: '#250B3B',
    fontFamily: 'default',
    fontSize: 28,
    stage1Text: 'KILL LEADER',
    wingBottomText: 'MVP',
  },
  throneCrown: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 44,
    accentColor: '#E61919',
    bgColor: '#0D0505',
    bgColor2: '#4A0808',
    barBgColor: '#FF6B00',
    gradTarget: 'wing',
    bgOpacity: 0.98,
    fontFamily: 'default',
    fontSize: 30,
    stage1Text: 'UNSTOPPABLE',
    wingBottomText: 'UNSTOPPABLE',
    iconSize: 14,
    crownColor: '#E61919',
    scale: 1,
    opacity: 0.98,
    x: 0,
    y: 0,
  },
  throneOvertake: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 48,
    accentColor: '#78350F',
    fontFamily: 'default',
    fontSize: 28,
    stage1Text: 'NEW LEADER',
    wingBottomText: 'THRONE',
  },
  squadWipe: {
    ...COMMON_VISUAL_DEFAULTS,
    enabled: true,
    zIndex: 40,
    accentColor: '#7F1D1D',
    fontFamily: 'default',
    fontSize: 28,
    stage1Text: 'SQUAD WIPE',
    wingBottomText: 'OUT',
  },
};

export const WIDGET_SAMPLE_EVENTS = {
  firstBlood: {
    eventType: 'FIRST_BLOOD',
    slotNumber: 7,
    killCount: 1,
    teamTag: 'MBDK',
    teamLogoPath: '',
    label: 'MBDK · MBDK | jinbei',
  },
  mostKillLeader: {
    eventType: 'MOST_KILL',
    slotNumber: 18,
    teamTag: 'FLW',
    teamLogoPath: '',
    label: 'FLW Donk · FLW · 7 ELIMS',
  },
  throneOvertake: {
    eventType: 'THRONE_OVERTAKE',
    slotNumber: 9,
    teamTag: 'RC',
    teamLogoPath: '',
    label: 'RC OVERTAKES MBDK (+3 PTS)',
  },
  throneCrown: {
    eventType: 'UNSTOPPABLE',
    slotNumber: 9,
    killCount: 10,
    teamTag: 'RC',
    teamMeta: '#9',
    teamLogoPath: '',
    label: 'RC · 10 ELIMS',
  },
  squadWipe: {
    eventType: 'SQUAD_WIPE',
    slotNumber: 14,
    teamTag: 'SLD',
    teamLogoPath: '',
    label: 'SLD ELIMINATED #14',
  },
};

export const SAMPLE_TOP4_TEAMS = [
  { slotNumber: 7, teamTag: 'MBDK', countryCode: 'MAS', countryFlag: '🇲🇾', aliveCount: 4, aliveMask: [1, 1, 1, 1], teamKills: 9, overallPoints: 64, priorOverallPoints: 50, placementPoints: 5, isEliminated: false },
  { slotNumber: 9, teamTag: 'RC', countryCode: 'INA', countryFlag: '🇮🇩', aliveCount: 3, aliveMask: [1, 1, 1, 0], teamKills: 7, overallPoints: 61, priorOverallPoints: 49, placementPoints: 5, isEliminated: false },
  { slotNumber: 16, teamTag: 'STR', countryCode: 'THA', countryFlag: '🇹🇭', aliveCount: 2, aliveMask: [1, 1, 0, 0], teamKills: 5, overallPoints: 52, priorOverallPoints: 42, placementPoints: 5, isEliminated: false },
  { slotNumber: 12, teamTag: 'OBS', countryCode: 'SGP', countryFlag: '🇸🇬', aliveCount: 1, aliveMask: [1, 0, 0, 0], teamKills: 6, overallPoints: 48, priorOverallPoints: 37, placementPoints: 5, isEliminated: false },
];

export const TOP4_LAYOUT_IDS = new Set(['preset1', 'preset2', 'crimson', 'forest', 'ember', 'teal', 'slate']);

/** Stock Top 4 looks. Applying one writes editable widget fields; later edits stay live. */
export const TOP4_STOCK_TEMPLATES = [
  {
    id: 'preset1',
    label: 'Default',
    hint: 'Asal',
    patch: {
      layoutPreset: 'preset1',
      showFlag: false,
      bgColor: '#0B0D12',
      bgColor2: '#161B26',
      accentColor: '#250B3B',
      textColor: '#FFFFFF',
      headerBgColor: '#090B10',
      leaderBarColor: '#FFFFFF',
      badgeTextColor: '',
      winTextColor: '',
      surfaceStyle: 'faceted',
      borderRadius: 0,
      bgOpacity: 0.88,
      stage2Text: '',
    },
  },
  {
    id: 'crimson',
    label: 'Crimson',
    hint: 'Merah',
    patch: {
      layoutPreset: 'crimson',
      showFlag: true,
      showLogo: true,
      bgColor: '#F4F4F5',
      bgColor2: '#FFFFFF',
      accentColor: '#E10600',
      textColor: '#FFFFFF',
      headerBgColor: '#E10600',
      leaderBarColor: '#16A34A',
      badgeTextColor: '#FFFFFF',
      winTextColor: '#FFFFFF',
      rankTextColor: '#111111',
      surfaceStyle: 'solid',
      borderRadius: 0,
      borderWidth: 0,
      bgOpacity: 0.96,
      stage2Text: 'WWCD',
      fontSize: 16,
    },
  },
  {
    id: 'forest',
    label: 'Forest',
    hint: 'Hijau',
    patch: {
      layoutPreset: 'forest',
      showFlag: true,
      showLogo: true,
      bgColor: '#F7F7F8',
      bgColor2: '#FFFFFF',
      accentColor: '#1F8A3B',
      textColor: '#111111',
      headerBgColor: '#F7F7F8',
      leaderBarColor: '#22C55E',
      badgeTextColor: '#14532D',
      winTextColor: '#14532D',
      rankTextColor: '#14532D',
      surfaceStyle: 'solid',
      borderRadius: 0,
      borderWidth: 0,
      bgOpacity: 0.96,
      stage2Text: 'WWCD',
      fontSize: 16,
    },
  },
  {
    id: 'ember',
    label: 'Ember',
    hint: 'Oren',
    patch: {
      layoutPreset: 'ember',
      showFlag: true,
      showLogo: true,
      bgColor: '#F5F5F5',
      bgColor2: '#111111',
      accentColor: '#F15A22',
      textColor: '#FFFFFF',
      headerBgColor: '#F15A22',
      leaderBarColor: '#22C55E',
      badgeTextColor: '#FFFFFF',
      winTextColor: '#FFFFFF',
      rankTextColor: '#111111',
      surfaceStyle: 'solid',
      borderRadius: 0,
      borderWidth: 0,
      bgOpacity: 0.96,
      stage2Text: 'WWCD',
      fontSize: 16,
    },
  },
  {
    id: 'teal',
    label: 'Teal',
    hint: 'Bar hidup',
    patch: {
      layoutPreset: 'teal',
      showFlag: true,
      showLogo: true,
      bgColor: '#1A2330',
      bgColor2: '#111827',
      accentColor: '#2EE6D6',
      textColor: '#FFFFFF',
      headerBgColor: '#1A2330',
      leaderBarColor: '#22C55E',
      badgeTextColor: '#0A0A0C',
      winTextColor: '#0A0A0C',
      surfaceStyle: 'solid',
      borderRadius: 0,
      borderWidth: 0,
      bgOpacity: 0.96,
      stage2Text: 'WWCD',
      fontSize: 16,
    },
  },
  {
    id: 'slate',
    label: 'Slate',
    hint: 'Gelap',
    patch: {
      layoutPreset: 'slate',
      showFlag: true,
      showLogo: true,
      bgColor: '#1C1C1F',
      bgColor2: '#111113',
      accentColor: '#F97316',
      textColor: '#FFFFFF',
      headerBgColor: '#1C1C1F',
      leaderBarColor: '#22C55E',
      badgeTextColor: '#FFFFFF',
      winTextColor: '#FFFFFF',
      surfaceStyle: 'solid',
      borderRadius: 0,
      borderWidth: 0,
      bgOpacity: 0.96,
      stage2Text: 'WWCD',
      fontSize: 16,
    },
  },
];

export const OVERLAY_WIDGETS_STORAGE_KEY = 'scrimhub:overlay-widgets:v1';
export const OVERLAY_WIDGETS_CHANNEL = 'scrimhub:overlay-widgets:v1';

const HEX6_RE = /^#[0-9a-f]{6}$/i;

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function normHex(val, fallback) {
  const s = String(val ?? '').trim();
  return HEX6_RE.test(s) ? s.toUpperCase() : fallback;
}

function normOptHex(val) {
  const s = String(val ?? '').trim();
  return HEX6_RE.test(s) ? s.toUpperCase() : '';
}

function normFont(val, fallback) {
  const s = String(val ?? '').trim();
  return s ? s.slice(0, 48) : fallback;
}

function normText(val, fallback, maxLen = 40) {
  if (val === undefined || val === null) return fallback;
  return String(val).slice(0, maxLen);
}

/**
 * Safely deep-merge any partial/older overlayWidgets JSON onto defaults.
 */
export function mergeOverlayWidgets(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};

  for (const key of OVERLAY_WIDGET_KEYS) {
    const def = DEFAULT_OVERLAY_WIDGETS[key];
    const r = src[key] && typeof src[key] === 'object' ? src[key] : {};

    const common = {
      enabled: r.enabled !== false,
      zIndex: Math.round(clamp(r.zIndex, 0, 120, def.zIndex)),
      bgColor: normHex(r.bgColor, def.bgColor),
      bgColor2: normHex(r.bgColor2, def.bgColor2),
      bgOpacity: Number(clamp(r.bgOpacity, 0, 1, def.bgOpacity).toFixed(2)),
      textColor: normHex(r.textColor, def.textColor),
      accentColor: normHex(r.accentColor, def.accentColor),
      badgeBgColor: normOptHex(r.badgeBgColor),
      badgeTextColor: normOptHex(r.badgeTextColor),
      wingBgColor: normOptHex(r.wingBgColor),
      barBgColor: normHex(r.barBgColor, def.barBgColor),
      borderColor: normHex(r.borderColor, def.borderColor),
      borderWidth: Math.round(clamp(r.borderWidth, 0, 6, def.borderWidth)),
      borderOpacity: Number(clamp(r.borderOpacity, 0, 1, def.borderOpacity).toFixed(2)),
      padX: Math.round(clamp(r.padX, 4, 48, def.padX)),
      padY: Math.round(clamp(r.padY, 2, 32, def.padY)),
      textAlign: ['left', 'center', 'right'].includes(r.textAlign) ? r.textAlign : def.textAlign,
      bannerShape: ['skewed', 'rect', 'rounded'].includes(r.bannerShape)
        ? r.bannerShape
        : def.bannerShape,
      bannerSkewPx: Math.round(clamp(r.bannerSkewPx, 0, 36, def.bannerSkewPx)),
      surfaceStyle: ['faceted', 'gradient', 'solid'].includes(r.surfaceStyle)
        ? r.surfaceStyle
        : def.surfaceStyle,
      gradType: r.gradType === 'radial' ? 'radial' : 'linear',
      gradAngle: Math.round(clamp(r.gradAngle, 0, 360, def.gradAngle ?? 115)),
      gradTarget: ['left', 'right', 'both', 'body', 'wing', 'bar', 'all'].includes(r.gradTarget)
        ? r.gradTarget
        : def.gradTarget || 'body',
      gradStops: normalizeGradStops(r.gradStops),
      fontWeightStyle: ['normal', 'italic'].includes(r.fontWeightStyle)
        ? r.fontWeightStyle
        : def.fontWeightStyle,
      animStyle: ['auto', 'morph', 'flare', 'unstoppable'].includes(r.animStyle)
        ? r.animStyle
        : def.animStyle || 'auto',
      numberFont: normFont(r.numberFont, def.numberFont || 'default'),
      subFontFamily: normFont(r.subFontFamily, def.subFontFamily || 'default'),
      numberFontSize: Math.round(clamp(r.numberFontSize, 0, 96, def.numberFontSize || 0)),
      subFontSize: Math.round(clamp(r.subFontSize, 0, 36, def.subFontSize || 0)),
      showWing: r.showWing !== false,
      showTeamBar: r.showTeamBar !== false,
      showLogo: r.showLogo !== false,
      logoSize: Math.round(clamp(r.logoSize, 0, 64, def.logoSize || 0)),
      rankWinGap: Math.round(clamp(r.rankWinGap, 0, 12, def.rankWinGap ?? 2)),
      rankTextColor: normOptHex(r.rankTextColor),
      winTextColor: normOptHex(r.winTextColor),
      showSheen: r.showSheen !== false,
      showSlamFlash: r.showSlamFlash !== false,
      showShutterBars: r.showShutterBars !== false,
      durationMs: Math.round(clamp(r.durationMs, 2500, 12000, def.durationMs)),
      slamMs: Math.round(clamp(r.slamMs, 250, 1500, def.slamMs)),
      morphStartMs: Math.round(clamp(r.morphStartMs, 800, 9500, def.morphStartMs)),
      morphDurationMs: Math.round(clamp(r.morphDurationMs, 200, 2500, def.morphDurationMs)),
      exitMs: Math.round(clamp(r.exitMs, 180, 1500, def.exitMs)),
      stage1Text: normText(r.stage1Text, def.stage1Text, 32),
      stage2Text: normText(r.stage2Text, def.stage2Text, 36),
      wingBottomText: normText(r.wingBottomText, def.wingBottomText, 16),
      barSubText: normText(r.barSubText, def.barSubText, 36),
      fontSize: Math.round(clamp(r.fontSize, 10, 48, def.fontSize)),
      borderRadius: Math.round(clamp(r.borderRadius, 0, 28, def.borderRadius)),
      scale: Number(clamp(r.scale, 0.5, 1.8, def.scale).toFixed(2)),
      x: Math.round(clamp(r.x, -1920, 1920, def.x)),
      y: Math.round(clamp(r.y, -1080, 1080, def.y)),
    };

    if (key === 'throneCrown') {
      out[key] = {
        ...common,
        fontFamily: normFont(r.fontFamily, def.fontFamily),
        iconSize: Math.round(clamp(r.iconSize, 10, 48, def.iconSize)),
        crownColor: normHex(r.crownColor, def.crownColor),
        opacity: Number(clamp(r.opacity, 0.1, 1, def.opacity ?? 0.98).toFixed(2)),
      };
      continue;
    }

    if (key === 'top4Endgame') {
      out[key] = {
        ...common,
        layoutPreset: TOP4_LAYOUT_IDS.has(r.layoutPreset) ? r.layoutPreset : 'preset1',
        showFlag: r.showFlag === true || (r.showFlag !== false && def.showFlag === true),
        flagSize: Math.round(clamp(r.flagSize, 0, 48, def.flagSize || 0)),
        helmetSize: Math.round(clamp(r.helmetSize, 0, 40, def.helmetSize || 0)),
        headerBgColor: normHex(r.headerBgColor, def.headerBgColor),
        leaderBarColor: normHex(r.leaderBarColor, def.leaderBarColor),
        lastManColor: normHex(r.lastManColor, def.lastManColor),
        displayFont: normFont(r.displayFont, def.displayFont),
        numberFont: normFont(r.numberFont, def.numberFont),
      };
    } else if (key === 'statusPill' || key === 'liveSidebar') {
      out[key] = {
        ...common,
        displayFont: normFont(r.displayFont, def.displayFont),
        numberFont: normFont(r.numberFont, def.numberFont),
      };
    } else {
      out[key] = {
        ...common,
        fontFamily: normFont(r.fontFamily, def.fontFamily),
      };
    }
  }

  // Persisted Animation Studio configs (wwcdBumper live-triggered from Sheets; stinger3d exported as WebM Alpha)
  out.wwcdBumper = mergeWwcdBumper(src.wwcdBumper);
  out.stinger3d = mergeStinger3d(src.stinger3d);

  return out;
}

export function normalizeGradStops(raw) {
  if (!Array.isArray(raw) || raw.length < 2) return [];
  return raw
    .slice(0, 5)
    .map((s) => ({
      color: normHex(s?.color, '#2563EB'),
      pos: Math.round(clamp(s?.pos, 0, 100, 0)),
      opacity: Number(clamp(s?.opacity, 0, 1, 1).toFixed(2)),
    }))
    .sort((a, b) => a.pos - b.pos);
}

/**
 * Builds the exact CSS background for HUD Top 4 cards from designer gradient controls.
 * Falls back cleanly to `accentColor` -> `bgColor2` when `gradStops` is empty.
 */
export function buildTop4GradientCss(
  w,
  { forceGradientOnly = false, fallbackColor1 = '', fallbackColor2 = '', opacityOverride = null } = {}
) {
  const op = opacityOverride !== null ? clamp(opacityOverride, 0, 1, 0.88) : clamp(w?.bgOpacity, 0, 1, 0.88);
  const sStyle = w?.surfaceStyle || 'faceted';
  const rawStops = normalizeGradStops(w?.gradStops);
  const c1Fallback = normHex(fallbackColor1 || w?.accentColor, '#250B3B');
  const c2Fallback = normHex(fallbackColor2 || w?.bgColor2, shadeHex(c1Fallback, 0.55));
  const stops =
    rawStops.length >= 2
      ? rawStops
      : [
          { color: c1Fallback, pos: 0, opacity: 1 },
          { color: c2Fallback, pos: 100, opacity: 1 },
        ];
  const stopStr = stops
    .map((s) => `${hexToRgba(s.color, forceGradientOnly ? s.opacity : s.opacity * op)} ${s.pos}%`)
    .join(', ');

  if (!forceGradientOnly && sStyle === 'solid') {
    return hexToRgba(stops[0].color, stops[0].opacity * op);
  }
  const angle = Math.round(clamp(w?.gradAngle, 0, 360, 115));
  const core =
    w?.gradType === 'radial'
      ? `radial-gradient(circle at 50% 50%, ${stopStr})`
      : `linear-gradient(${angle}deg, ${stopStr})`;
  if (!forceGradientOnly && sStyle === 'faceted') {
    return `linear-gradient(125deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 36%), ${core}`;
  }
  return core;
}

export function hexToRgba(hex, opacity = 0.95) {
  const clean = normHex(hex, '#0A0A0A').slice(1);
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const a = clamp(opacity, 0, 1, 0.95);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Darken/lighten a hex color by factor (0..2). */
export function shadeHex(hex, factor = 0.55) {
  const clean = normHex(hex, '#250B3B').slice(1);
  const n = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * factor)));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Choose readable dark or light text against a solid accent fill. */
export function getContrastTextColor(hex) {
  const clean = normHex(hex, '#CCFF00').slice(1);
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.62 ? '#0A0A0A' : '#FFFFFF';
}

/**
 * 1-Click "Sync Theme From Side Ranking": copies Side Ranking palette & display font
 * across all 8 /overlay widgets (including statusPill & liveSidebar) while preserving
 * per-widget sizes and positions.
 */
export function buildThemeFromSideRanking(standings = {}, currentWidgets = null) {
  const cur = mergeOverlayWidgets(currentWidgets);
  const st = standings && typeof standings === 'object' ? standings : {};
  const bgColor = normHex(st.ingameTeamBgColor || st.ingameHeaderTeamBgColor, '#0B0D12');
  const textColor = normHex(st.ingameTeamTextColor || st.ingameHeaderTextColor, '#FFFFFF');
  const accentColor = normHex(st.ingameAccentColor || st.ingameRankBgColor, '#250B3B');
  const rawFont = String(st.ingameFontFamily || '').trim();
  const displayFont = rawFont && rawFont !== 'custom' ? rawFont : 'default';

  return mergeOverlayWidgets({
    statusPill: {
      ...cur.statusPill,
      bgColor,
      textColor,
      accentColor,
      displayFont,
    },
    liveSidebar: {
      ...cur.liveSidebar,
      bgColor,
      textColor,
      accentColor,
      displayFont,
    },
    top4Endgame: {
      ...cur.top4Endgame,
      bgColor,
      textColor,
      accentColor,
      leaderBarColor: accentColor,
      displayFont,
    },
    firstBlood: {
      ...cur.firstBlood,
      bgColor,
      textColor,
      accentColor,
      fontFamily: displayFont,
    },
    mostKillLeader: {
      ...cur.mostKillLeader,
      bgColor,
      textColor,
      accentColor,
      fontFamily: displayFont,
    },
    throneCrown: {
      ...cur.throneCrown,
      crownColor: accentColor,
    },
    throneOvertake: {
      ...cur.throneOvertake,
      bgColor,
      textColor,
      accentColor,
      fontFamily: displayFont,
    },
    squadWipe: {
      ...cur.squadWipe,
      bgColor,
      textColor,
      accentColor,
      fontFamily: displayFont,
    },
    wwcdBumper: cur.wwcdBumper,
    stinger3d: cur.stinger3d,
  });
}

export function loadOverlayWidgetsLocal() {
  if (typeof window === 'undefined') return mergeOverlayWidgets(null);
  try {
    const raw = window.localStorage.getItem(OVERLAY_WIDGETS_STORAGE_KEY);
    if (!raw) return mergeOverlayWidgets(null);
    return mergeOverlayWidgets(JSON.parse(raw));
  } catch {
    return mergeOverlayWidgets(null);
  }
}

export function saveOverlayWidgetsLocal(widgets) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      OVERLAY_WIDGETS_STORAGE_KEY,
      JSON.stringify(mergeOverlayWidgets(widgets))
    );
  } catch {
    // Ignore storage quota errors
  }
}

let sharedBroadcastChannel = null;
let sharedWs = null;
let sharedWsConnecting = false;
let pendingWsPayloads = [];
let sharedWsListeners = new Set();

const WS_SYNC_THROTTLE_MS = 60;
const WS_SYNC_TRAILING_MS = 120;
let lastSyncSentAt = 0;
let pendingSyncPayload = null;
let pendingSyncTimer = null;

function getWsUrlForBroadcast() {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:3030/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.port === '3030' ? window.location.host : '127.0.0.1:3030';
  return `${proto}//${host}/ws`;
}

function ensureSharedBroadcastWs() {
  if (typeof WebSocket === 'undefined') return null;
  if (sharedWs && sharedWs.readyState === WebSocket.OPEN) return sharedWs;
  if (sharedWsConnecting) return sharedWs;

  sharedWsConnecting = true;
  try {
    sharedWs = new WebSocket(getWsUrlForBroadcast());
    sharedWs.onopen = () => {
      sharedWsConnecting = false;
      const queued = pendingWsPayloads.splice(0, pendingWsPayloads.length);
      for (const payload of queued) {
        try {
          sharedWs?.send(payload);
        } catch {
          break;
        }
      }
    };
    sharedWs.onmessage = (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      for (const listener of sharedWsListeners) {
        try {
          listener(msg);
        } catch {
          // isolate listener errors
        }
      }
    };
    sharedWs.onclose = () => {
      sharedWsConnecting = false;
      sharedWs = null;
    };
    sharedWs.onerror = () => {
      sharedWsConnecting = false;
      try {
        sharedWs?.close();
      } catch {
        // noop
      }
      sharedWs = null;
    };
  } catch {
    sharedWsConnecting = false;
    sharedWs = null;
  }
  return sharedWs;
}

function sendViaBroadcastWs(msgObj) {
  if (typeof WebSocket === 'undefined') return;
  const serialized = JSON.stringify(msgObj);
  if (sharedWs && sharedWs.readyState === WebSocket.OPEN) {
    try {
      sharedWs.send(serialized);
    } catch {
      // Ignore send failure
    }
    return;
  }
  pendingWsPayloads.push(serialized);
  if (pendingWsPayloads.length > 6) {
    pendingWsPayloads = pendingWsPayloads.slice(-6);
  }
  ensureSharedBroadcastWs();
}

function postBroadcastRaw(msg) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      if (!sharedBroadcastChannel) {
        sharedBroadcastChannel = new BroadcastChannel(OVERLAY_WIDGETS_CHANNEL);
      }
      sharedBroadcastChannel.postMessage(msg);
    }
  } catch {
    // Ignore channel errors
  }
  sendViaBroadcastWs(msg);
}

/** Flush any queued OVERLAY_WIDGETS_SYNC message immediately (e.g. on slider pointerup). */
export function flushOverlayWidgetsSync() {
  if (pendingSyncTimer) {
    clearTimeout(pendingSyncTimer);
    pendingSyncTimer = null;
  }
  if (!pendingSyncPayload) return;
  const msg = pendingSyncPayload;
  pendingSyncPayload = null;
  lastSyncSentAt = Date.now();
  postBroadcastRaw(msg);
}

/**
 * Broadcast overlay widget updates (styles, pin preview, test trigger) to
 * same-origin tabs via BroadcastChannel AND external OBS Browser Sources via
 * Rust Axum's existing WS relay (`DECK_ACK` pass-through, zero Rust changes).
 * `OVERLAY_WIDGETS_SYNC` is throttled (~60ms / 16Hz) with a guaranteed trailing flush (120ms).
 */
export function broadcastOverlayWidgetsMsg(type, payload = {}, { immediate = false } = {}) {
  if (typeof window === 'undefined') return;
  const msg = { type, ...payload, sentAt: Date.now() };

  if (type !== 'OVERLAY_WIDGETS_SYNC' || immediate) {
    if (type === 'OVERLAY_WIDGETS_SYNC') {
      if (pendingSyncTimer) {
        clearTimeout(pendingSyncTimer);
        pendingSyncTimer = null;
      }
      pendingSyncPayload = null;
      lastSyncSentAt = Date.now();
    }
    postBroadcastRaw(msg);
    return;
  }

  const elapsed = Date.now() - lastSyncSentAt;
  if (elapsed >= WS_SYNC_THROTTLE_MS) {
    if (pendingSyncTimer) {
      clearTimeout(pendingSyncTimer);
      pendingSyncTimer = null;
    }
    pendingSyncPayload = null;
    lastSyncSentAt = Date.now();
    postBroadcastRaw(msg);
  } else {
    pendingSyncPayload = msg;
    if (!pendingSyncTimer) {
      pendingSyncTimer = setTimeout(() => {
        pendingSyncTimer = null;
        if (!pendingSyncPayload) return;
        const trailing = pendingSyncPayload;
        pendingSyncPayload = null;
        lastSyncSentAt = Date.now();
        postBroadcastRaw(trailing);
      }, WS_SYNC_TRAILING_MS);
    }
  }
}

/**
 * Subscribe Studio (non-OBS) to OBS cold-start `OVERLAY_WIDGETS_REQUEST` handshakes
 * and auto-unpin signals so both stay synchronized across Chromium processes.
 */
export function subscribeOverlayWidgetsControl(onMessage) {
  if (typeof window === 'undefined' || typeof onMessage !== 'function') return () => {};
  sharedWsListeners.add(onMessage);
  ensureSharedBroadcastWs();

  let channel = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(OVERLAY_WIDGETS_CHANNEL);
      channel.onmessage = (e) => onMessage(e.data);
    } catch {
      channel = null;
    }
  }

  return () => {
    sharedWsListeners.delete(onMessage);
    channel?.close();
  };
}
