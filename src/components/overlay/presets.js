import {
  PMGC_LAYER_SPEC_BY_TYPE,
  PMGC_NATIVE_LAYER_SPECS,
  mergeOverlayWidgets,
} from '../../broadcast/components/overlayWidgetsConfig';
import {
  OVERALL_RANKING_SOURCE_TYPE,
  mergeOverallRankingSource,
  normalizeManualStats,
  normalizePlayerPhotos,
} from './overallRankingConfig';
import {
  TODAYS_MATCHES_SOURCE_TYPE,
  mergeTodaysMatchesSource,
} from './todaysMatchesConfig';
import {
  IKLAN_BREAKTIME_SOURCE_TYPE,
  mergeIklanBreaktimeSource,
} from './iklanBreaktimeConfig';

const rykhorMediaLogo = '/overlay/rykhor-media.png';
const bbcCltvLogo = '/overlay/bbc-cltv.png';
export const diyStingerLogo = '/overlay/diy-stinger-logo.png';
export const defaultStartingSoonImage = '/overlay/starting-soon-bg.png';
export const diyIngameStandingsFrame = '/overlay/diy-ingame-standings-frame-v2.png';
export const diyStandingsMatchFrame = '/overlay/diy-standings-match-frame-v3.png';
const LEGACY_INGAME_FRAME_RE = /\/overlay\/diy-ingame-standings-frame\.png(?:\?.*)?$/i;
const LEGACY_MATCH_FRAME_RE = /\/overlay\/diy-standings-match-frame(?:-v2)?\.png(?:\?.*)?$/i;
export const diyEliminatedBanner = '/overlay/diy-eliminated-banner-v2.png';
const LEGACY_WAZE_MP4_RE =
  /\/scrim-assets\/overlay-videos\/diy_t3y39uyt\/(?:1795996451616_e27sld|1795993680220_5v4mrx|1795998009461_34er74|1795994397908_l12qdc|1795993718718_ponvw8|1795973972128_ue2xy0|1795974087317_6lr0j1)\.mp4$/i;
const LEGACY_STATIC_PRESET_IMAGES = new Set([
  'src-img-1795939921033',
  'src-img-1795939953746',
  'src-img-1795973966994',
  'src-img-1795974080355',
]);

export const ELIM_ANIM_PRESETS = [
  {
    id: 'pmgc-crimson',
    label: 'PMGC Official (Tukar Warna)',
    desc: 'Slam teks ELIMINATED → Banner berlogo → Glide X ELIMS & #Rank',
  },
  { id: 'pmgc-slam', label: 'Custom Banner · Split Slam', desc: 'Kilat putih kiri-kanan atas PNG custom' },
  { id: 'slide-drop', label: 'Custom Banner · Broadcast Drop', desc: 'Turun licin dari atas + naik keluar' },
  { id: 'kinetic-pop', label: 'Custom Banner · Kinetic Pop', desc: 'Lonjakan skala elastik + kilat neon' },
];

export const OVERLAY_STANDINGS_DEFAULT_MAPS = [
  'Erangel',
  'Erangel',
  'Miramar',
  'Miramar',
  'Rondo',
  'Sanhok',
];
export const OVERLAY_MAP_OPTIONS = ['Erangel', 'Miramar', 'Rondo', 'Sanhok', 'Vikendi'];

export const PLACEMENT_POINTS_TABLE = {
  1: 10,
  2: 6,
  3: 5,
  4: 4,
  5: 3,
  6: 2,
  7: 1,
  8: 1,
};

export function getPlacementPoints(rank) {
  const r = Number(rank);
  if (!Number.isFinite(r) || r <= 0) return 0;
  return PLACEMENT_POINTS_TABLE[Math.trunc(r)] || 0;
}

export const SCENE_KIND_OPTIONS = [
  { kind: 'starting-soon', label: 'Starting Soon', subtitle: 'BERSIAP SEDIA • LOBBY AKAN BERMULA' },
  { kind: 'in-game-flight', label: 'In game flight', subtitle: 'FLIGHT PATH • DROP ZONE PHASE' },
  { kind: 'caster', label: 'Caster Scene', subtitle: 'ANALISIS & ULASAN PENYIAR' },
  { kind: 'ingame-map', label: 'Ingame Map', subtitle: 'PAPARAN PETA & ZON SEMASA' },
  { kind: 'in-game-standings', label: 'In Game Standings', subtitle: 'PAPARAN STANDINGS DALAM GAME' },
  { kind: 'standings', label: 'Standings Match', subtitle: 'KEDUDUKAN MATA RASMI' },
  { kind: 'point-system', label: 'Point System', subtitle: 'FORMAT PEMARKAHAN PMGC' },
  { kind: 'intermission', label: 'Intermission', subtitle: 'REHAT SEBENTAR • MATCH SETERUSNYA' },
  { kind: 'custom', label: 'Custom Scene', subtitle: 'SIARAN LANGSUNG KEJOHANAN' },
];

export function createDefaultSceneLoop() {
  return {
    logoOnlyEnabled: false,
    logoBoxEnabled: true,
    logoDurationSec: 3.2,
    logoTransition: 'crossfade',
    logoStageX: 54,
    logoStageY: 89,
    logoStageScale: 0.88,
    cornerEnabled: false,
    cornerPosition: 'top-right',
    cornerStageX: null,
    cornerStageY: null,
    cornerDurationSec: 5,
    cornerScale: 1,
    tickerEnabled: false,
    tickerLabel: 'OFFICIAL PARTNERS',
    tickerMessage: 'ERANGEL • MATCH 1 • LIVE BROADCAST',
    tickerSpeed: 105,
    tickerStageX: null,
    tickerStageY: null,
    tickerScale: 1,
    podiumEnabled: false,
    podiumTitle: 'BROUGHT TO YOU BY',
    podiumDurationSec: 6,
    podiumStageX: null,
    podiumStageY: null,
    podiumScale: 1,
  };
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeSceneSource(src, idx = 0) {
  const type = src?.type || 'image';
  const id = String(src?.id || `src-${type}-${idx}-${Date.now()}`);
  const base = {
    id,
    type,
    name: String(src?.name || 'Source'),
    visible: src?.visible !== false,
  };
  if (type === 'image') {
    const rawDataUrl = src?.dataUrl || null;
    let dataUrl =
      rawDataUrl &&
      rawDataUrl.startsWith('data:') &&
      LEGACY_STATIC_PRESET_IMAGES.has(id)
        ? `/overlay/presets/${id}.webp`
        : rawDataUrl;
    if (dataUrl && LEGACY_INGAME_FRAME_RE.test(dataUrl)) {
      dataUrl = diyIngameStandingsFrame;
    } else if (dataUrl && LEGACY_MATCH_FRAME_RE.test(dataUrl)) {
      dataUrl = diyStandingsMatchFrame;
    }
    return {
      ...base,
      dataUrl,
      isFrame: Boolean(src?.isFrame),
      baseW: clampNum(src?.baseW, 32, 3840, src?.isFrame ? 1920 : 380),
      baseH: clampNum(src?.baseH, 32, 2160, src?.isFrame ? 1080 : 380),
      xPct: clampNum(src?.xPct, -50, 150, 50),
      yPct: clampNum(src?.yPct, -50, 150, 50),
      scale: clampNum(src?.scale, 0.05, 5, 1),
      opacity: clampNum(src?.opacity, 0.05, 1, 1),
    };
  }
  if (type === 'video') {
    const rawVideoUrl = src?.videoUrl || src?.dataUrl || null;
    const videoUrl =
      rawVideoUrl && LEGACY_WAZE_MP4_RE.test(rawVideoUrl)
        ? '/overlay/diy-waze-loop.mp4'
        : rawVideoUrl;
    return {
      ...base,
      videoUrl,
      isFrame: src?.isFrame !== false,
      baseW: clampNum(src?.baseW, 32, 3840, 1920),
      baseH: clampNum(src?.baseH, 32, 2160, 1080),
      xPct: clampNum(src?.xPct, -50, 150, 50),
      yPct: clampNum(src?.yPct, -50, 150, 50),
      scale: clampNum(src?.scale, 0.05, 5, 1),
      opacity: clampNum(src?.opacity, 0.05, 1, 1),
      loop: src?.loop !== false,
      muted: src?.muted !== false,
    };
  }
  if (type === 'text' || type === 'match-label') {
    const isMatchLabel = type === 'match-label';
    return {
      ...base,
      ...(isMatchLabel ? {} : { text: String(src?.text ?? 'TEKS SIARAN') }),
      fontSize: clampNum(src?.fontSize, 14, 180, isMatchLabel ? 34 : 52),
      color: String(src?.color || '#FFFFFF'),
      bgEnabled: isMatchLabel ? Boolean(src?.bgEnabled) : src?.bgEnabled !== false,
      bgColor: String(src?.bgColor || '#0A0A0C'),
      xPct: clampNum(src?.xPct, 2, 98, isMatchLabel ? 18.6 : 50),
      yPct: clampNum(src?.yPct, 2, 98, isMatchLabel ? 97.2 : 16),
      scale: clampNum(src?.scale, 0.25, 4, 1),
      opacity: clampNum(src?.opacity, 0.05, 1, 1),
    };
  }
  if (type === 'standings') {
    return {
      ...base,
      xPct: clampNum(src?.xPct, 4, 96, 50),
      yPct: clampNum(src?.yPct, 4, 96, 52),
      scale: clampNum(src?.scale, 0.2, 2, 0.85),
      opacity: clampNum(src?.opacity, 0.1, 1, 1),
    };
  }
  if (type === 'ingame-standings' || type === 'standings-frame-hud') {
    return {
      ...base,
      xPct: clampNum(src?.xPct, -60, 160, 50),
      yPct: clampNum(src?.yPct, -60, 160, 50),
      scale: clampNum(src?.scale, 0.25, 2.5, 1),
      opacity: clampNum(src?.opacity, 0.1, 1, 1),
    };
  }
  if (type === OVERALL_RANKING_SOURCE_TYPE) {
    return {
      ...base,
      name: String(src?.name || 'Animasi Overall Ranking').slice(0, 40),
    };
  }
  if (type === TODAYS_MATCHES_SOURCE_TYPE) {
    return {
      ...base,
      name: String(src?.name || "Today's Matches").slice(0, 40),
    };
  }
  if (type === IKLAN_BREAKTIME_SOURCE_TYPE) {
    return {
      ...base,
      name: String(src?.name || 'Iklan Breaktime').slice(0, 40),
    };
  }
  if (PMGC_LAYER_SPEC_BY_TYPE[type]) {
    const spec = PMGC_LAYER_SPEC_BY_TYPE[type];
    const rawName = String(src?.name || '').trim();
    const migratedName =
      type === 'pmgc-throne-crown' && (!rawName || /mahkota\s*throne/i.test(rawName))
        ? spec.label
        : rawName || spec.label;
    return {
      ...base,
      name: migratedName.slice(0, 40),
    };
  }
  if (type === 'elim-notification') {
    const animPreset = ELIM_ANIM_PRESETS.some((p) => p.id === src?.animPreset)
      ? src.animPreset
      : 'pmgc-crimson';
    const defaultYPct = animPreset === 'pmgc-crimson' ? 18.5 : 11.3;
    const optHex = (val) => (/^#[0-9a-f]{6}$/i.test(String(val || '').trim()) ? String(val).trim() : '');
    const primaryColor = optHex(src?.primaryColor) || '#CF1C27';
    const badgeShape = ['rect', 'rounded', 'circle', 'hex', 'none'].includes(src?.badgeShape)
      ? src.badgeShape
      : 'rect';
    const bannerShape = ['skewed', 'rect', 'rounded'].includes(src?.bannerShape)
      ? src.bannerShape
      : 'skewed';
    const surfaceStyle = ['faceted', 'gradient', 'solid'].includes(src?.surfaceStyle)
      ? src.surfaceStyle
      : 'faceted';
    return {
      ...base,
      dataUrl: src?.dataUrl || diyEliminatedBanner,
      animPreset,
      primaryColor,
      ...(optHex(src?.primaryColor2) ? { primaryColor2: optHex(src.primaryColor2) } : {}),
      ...(optHex(src?.wingColor) ? { wingColor: optHex(src.wingColor) } : {}),
      ...(optHex(src?.teamBarBgColor) ? { teamBarBgColor: optHex(src.teamBarBgColor) } : {}),
      ...(optHex(src?.mainTextColor) ? { mainTextColor: optHex(src.mainTextColor) } : {}),
      ...(optHex(src?.rankTextColor) ? { rankTextColor: optHex(src.rankTextColor) } : {}),
      ...(optHex(src?.teamBarTextColor) ? { teamBarTextColor: optHex(src.teamBarTextColor) } : {}),
      ...(optHex(src?.badgeBgColor) ? { badgeBgColor: optHex(src.badgeBgColor) } : {}),
      ...(optHex(src?.badgeTextColor) ? { badgeTextColor: optHex(src.badgeTextColor) } : {}),
      ...(optHex(src?.badgeBorderColor) ? { badgeBorderColor: optHex(src.badgeBorderColor) } : {}),
      badgeShape,
      badgeBorderEnabled: Boolean(src?.badgeBorderEnabled),
      ...(src?.badgeBorderWidth !== undefined
        ? { badgeBorderWidth: clampNum(src.badgeBorderWidth, 0, 6, 2) }
        : {}),
      badgeBackplateOnLogo: Boolean(src?.badgeBackplateOnLogo),
      bannerShape,
      ...(src?.bannerSkewPx !== undefined
        ? { bannerSkewPx: Math.round(clampNum(src.bannerSkewPx, 0, 36, 22)) }
        : {}),
      surfaceStyle,
      showWing: src?.showWing !== false,
      showTeamBar: src?.showTeamBar !== false,
      showSheen: src?.showSheen !== false,
      showSlamFlash: src?.showSlamFlash !== false,
      durationMs: Math.round(clampNum(src?.durationMs, 2500, 12000, 6000)),
      slamMs: Math.round(clampNum(src?.slamMs, 250, 1500, 620)),
      morphStartMs: Math.round(clampNum(src?.morphStartMs, 800, 9500, 2750)),
      morphDurationMs: Math.round(clampNum(src?.morphDurationMs, 200, 2500, 750)),
      exitMs: Math.round(clampNum(src?.exitMs, 180, 1500, 550)),
      ...(src?.fontFamily ? { fontFamily: String(src.fontFamily).slice(0, 64) } : {}),
      ...(src?.fontWeightStyle === 'normal' || src?.fontWeightStyle === 'italic'
        ? { fontWeightStyle: src.fontWeightStyle }
        : {}),
      ...(src?.pmgcCrimsonSeeded ? { pmgcCrimsonSeeded: true } : {}),
      xPct: clampNum(src?.xPct, 4, 96, 50),
      yPct: clampNum(src?.yPct, 4, 96, defaultYPct),
      scale: clampNum(src?.scale, 0.35, 2.5, 1),
      opacity: clampNum(src?.opacity, 0.1, 1, 1),
    };
  }
  return base;
}

export function resolveConfigForScene(config, sceneId = null) {
  if (!config) return config;
  const scenes = config.scenes || [];
  const targetId = sceneId || config.activeSceneId;
  const scene = scenes.find((s) => s.id === targetId) || scenes[0] || null;
  const resolvedLoop = {
    ...(config.loop || {}),
    ...(scene?.loop || {}),
  };
  const txMap = scene?.sponsorTransforms || {};
  const resolvedSponsors = (config.sponsors || []).map((sp) => {
    const tx = txMap[sp.id];
    if (!tx) return sp;
    return {
      ...sp,
      active: typeof tx.active === 'boolean' ? tx.active : sp.active,
      imgOffsetX: Number.isFinite(Number(tx.imgOffsetX))
        ? Number(tx.imgOffsetX)
        : sp.imgOffsetX || 0,
      imgOffsetY: Number.isFinite(Number(tx.imgOffsetY))
        ? Number(tx.imgOffsetY)
        : sp.imgOffsetY || 0,
      imgScale: Number.isFinite(Number(tx.imgScale)) ? Number(tx.imgScale) : sp.imgScale ?? 1,
    };
  });
  return {
    ...config,
    activeSceneId: scene ? scene.id : targetId,
    loop: resolvedLoop,
    sponsors: resolvedSponsors,
  };
}

export function createDefaultScenes() {
  return [
    {
      id: 'starting-soon',
      name: 'Starting Soon',
      kind: 'starting-soon',
      subtitle: 'BERSIAP SEDIA • LOBBY AKAN BERMULA',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
    {
      id: 'in-game-flight',
      name: 'In game flight',
      kind: 'in-game-flight',
      subtitle: 'FLIGHT PATH • DROP ZONE PHASE',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
    {
      id: 'caster',
      name: 'Caster Scene',
      kind: 'caster',
      subtitle: 'ANALISIS & ULASAN PENYIAR',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
    {
      id: 'ingame-map',
      name: 'Ingame Map',
      kind: 'ingame-map',
      subtitle: 'PAPARAN PETA & ZON SEMASA',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
    {
      id: 'standings',
      name: 'Standings Match',
      kind: 'standings',
      subtitle: 'KEDUDUKAN MATA RASMI',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
    {
      id: 'point-system',
      name: 'Point System',
      kind: 'point-system',
      subtitle: 'FORMAT PEMARKAHAN PMGC',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
    {
      id: 'intermission',
      name: 'Intermission',
      kind: 'intermission',
      subtitle: 'REHAT SEBENTAR • MATCH SETERUSNYA',
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: true,
    },
  ];
}

function normalizeMatchScore(raw) {
  const playerStats = Array.isArray(raw?.playerStats)
    ? raw.playerStats
        .slice(0, 4)
        .map((p) => ({
          ign: String(p?.ign || '').trim().slice(0, 32),
          kills: Math.max(0, Math.min(99, Math.floor(Number(p?.kills) || 0))),
          ...(p?.alive === false ? { alive: false } : p?.alive === true ? { alive: true } : {}),
        }))
        .filter((p) => p.ign)
    : null;
  const eliminated = Boolean(raw?.eliminated);
  const hasRawAliveCount =
    raw?.aliveCount !== '' && raw?.aliveCount !== null && raw?.aliveCount !== undefined && Number.isFinite(Number(raw.aliveCount));
  const rawMask = Array.isArray(raw?.aliveMask) && raw.aliveMask.length > 0 ? raw.aliveMask.slice(0, 4) : null;
  const aliveCount = eliminated
    ? 0
    : hasRawAliveCount
    ? Math.max(0, Math.min(4, Math.round(Number(raw.aliveCount))))
    : rawMask
    ? Math.max(0, Math.min(4, rawMask.filter(Boolean).length))
    : undefined;
  const aliveMask =
    aliveCount !== undefined ? [0, 1, 2, 3].map((k) => k < aliveCount) : undefined;
  return {
    rank: raw?.rank === '' || raw?.rank === null || raw?.rank === undefined ? '' : Number(raw.rank),
    kills: Math.max(0, Number(raw?.kills) || 0),
    bonusPts: Number(raw?.bonusPts) || 0,
    eliminated,
    ...(aliveCount !== undefined ? { aliveCount } : {}),
    ...(aliveMask ? { aliveMask } : {}),
    ...(playerStats && playerStats.length > 0 ? { playerStats } : {}),
  };
}

export function normalizeStandingsMatches(rawStandings, rows) {
  const rawMatches = Array.isArray(rawStandings?.matches) ? rawStandings.matches : null;
  const matchCount =
    rawMatches && rawMatches.length > 0 ? Math.min(12, Math.max(1, rawMatches.length)) : 6;
  return Array.from({ length: matchCount }, (_, mIdx) => {
    const srcMatch = rawMatches?.[mIdx];
    const map = String(
      srcMatch?.map ||
        OVERLAY_STANDINGS_DEFAULT_MAPS[mIdx % OVERLAY_STANDINGS_DEFAULT_MAPS.length] ||
        'Erangel'
    );
    const scores = {};
    if (srcMatch?.scores && typeof srcMatch.scores === 'object') {
      for (const [id, val] of Object.entries(srcMatch.scores)) {
        if (val && typeof val === 'object') scores[id] = normalizeMatchScore(val);
      }
    } else if (!rawMatches && mIdx === 0 && Array.isArray(rows)) {
      // Seed Match 1 from legacy flat standings rows so existing scores carry over cleanly
      for (const r of rows) {
        if (!r?.id) continue;
        const sc = normalizeMatchScore(r);
        if (sc.rank !== '' || sc.kills > 0 || sc.bonusPts !== 0 || sc.eliminated) {
          scores[r.id] = sc;
        }
      }
    }
    return {
      matchNo: mIdx + 1,
      map,
      scores,
      ...(srcMatch?.mvpIgn ? { mvpIgn: String(srcMatch.mvpIgn).slice(0, 32) } : {}),
      ...(srcMatch?.mvpKills !== '' &&
      srcMatch?.mvpKills !== null &&
      srcMatch?.mvpKills !== undefined
        ? { mvpKills: Math.max(0, Math.min(99, Math.floor(Number(srcMatch.mvpKills) || 0))) }
        : {}),
    };
  });
}

export function getStageOutputSize(config) {
  if (config?.stageResolution === '2560x1440') {
    return {
      id: '2560x1440',
      width: 2560,
      height: 1440,
      scale: 2560 / 1920,
      label: '2560×1440',
    };
  }
  return {
    id: '1920x1080',
    width: 1920,
    height: 1080,
    scale: 1,
    label: '1920×1080',
  };
}

export function createDefaultStandings() {
  const sampleTeams = [
    { name: 'RY.KHOR ESPORTS', rank: 1, kills: 12 },
    { name: 'VOLT UNITED', rank: 2, kills: 9 },
    { name: 'KESTREL PRO', rank: 3, kills: 8 },
    { name: 'HYPERNET SQUAD', rank: 4, kills: 6 },
    { name: 'AEGIS ZERO', rank: 5, kills: 5 },
    { name: 'APEX LEGION', rank: 6, kills: 4 },
    { name: 'PULSE GAMING', rank: 7, kills: 4 },
    { name: 'CRATE HUNTERS', rank: 8, kills: 3 },
  ];

  const rows = Array.from({ length: 19 }, (_, idx) => {
    const sample = sampleTeams[idx];
    return {
      id: `st-slot-${idx + 1}`,
      slot: idx + 1,
      teamName: sample ? sample.name : `SQUAD ${idx + 1}`,
      rank: sample ? sample.rank : idx + 1,
      kills: sample ? sample.kills : 0,
      bonusPts: 0,
      eliminated: false,
    };
  });

  return {
    matchLabel: 'Match 1 / 6',
    activeMatchIdx: 0,
    matches: normalizeStandingsMatches(null, rows),
    rows,
  };
}

export function normalizeOverlayConfig(raw) {
  const base = structuredClone(PRESETS.tournament);
  if (!raw || typeof raw !== 'object') return base;

  const rawSponsors = Array.isArray(raw.sponsors) && raw.sponsors.length > 0 ? raw.sponsors : base.sponsors;
  const legacyPlaceholderIds = new Set(['sp-diy-main', 'sp-kestrel', 'sp-hypernet', 'sp-aegis']);
  let sponsors = rawSponsors;
  if (!raw.loop?.startingSoonSponsorsSeeded) {
    const customSponsors = rawSponsors.filter((sp) => !legacyPlaceholderIds.has(sp?.id));
    const hasRk = customSponsors.some((sp) => sp?.id === 'sp-rykhor-media');
    const hasBbc = customSponsors.some((sp) => sp?.id === 'sp-bbc-cltv');
    const seededDefaults = [
      ...(hasRk ? [] : [base.sponsors[0]]),
      ...(hasBbc ? [] : [base.sponsors[1]]),
    ];
    sponsors = [...seededDefaults, ...customSponsors];
  }
  sponsors = sponsors.map((sp) => ({
    ...sp,
    imgOffsetX: Number.isFinite(Number(sp?.imgOffsetX)) ? Number(sp.imgOffsetX) : 0,
    imgOffsetY: Number.isFinite(Number(sp?.imgOffsetY)) ? Number(sp.imgOffsetY) : 0,
    imgScale: Number.isFinite(Number(sp?.imgScale)) ? Number(sp.imgScale) : 1,
  }));
  const rawScenes = Array.isArray(raw.scenes) && raw.scenes.length > 0 ? raw.scenes : createDefaultScenes();
  const scenes = rawScenes.map((sc) => {
    const baseLoop = createDefaultSceneLoop();
    let sceneLoop = sc?.loop;
    let sceneSponsorTx = sc?.sponsorTransforms;

    if (!sceneLoop) {
      sceneLoop = baseLoop;
    } else {
      sceneLoop = { ...baseLoop, ...sceneLoop };
    }

    let sources;
    if (Array.isArray(sc?.sources)) {
      sources = sc.sources.map((src, i) => normalizeSceneSource(src, i));
    } else {
      sources = [];
      if (sceneLoop.cornerEnabled) {
        sources.push({ id: `src-corner-${sc?.id || 'sc'}`, type: 'corner', name: 'Corner Badge', visible: true });
      }
      if (sceneLoop.tickerEnabled) {
        sources.push({ id: `src-ticker-${sc?.id || 'sc'}`, type: 'ticker', name: 'Ticker Bar', visible: true });
      }
      if (sceneLoop.podiumEnabled) {
        sources.push({ id: `src-podium-${sc?.id || 'sc'}`, type: 'podium', name: 'Podium Card', visible: true });
      }
      if (sceneLoop.logoOnlyEnabled) {
        sources.push({
          id: `src-logo-loop-${sc?.id || 'sc'}`,
          type: 'logo-loop',
          name: 'Kotak Logo Sponsor',
          visible: true,
        });
      }
      if (sc?.imageDataUrl && sc.imageDataUrl !== defaultStartingSoonImage) {
        sources.push(
          normalizeSceneSource({
            id: `src-frame-${sc?.id || 'sc'}`,
            type: 'image',
            name: 'Frame Scene',
            visible: true,
            dataUrl: sc.imageDataUrl,
            isFrame: true,
            baseW: 1920,
            baseH: 1080,
            xPct: 50,
            yPct: 50,
            scale: 1,
            opacity: 1,
          })
        );
      }
    }

    const shouldSeedMatchLabel =
      !sc?.matchLabelSeeded &&
      sources.some((s) => s?.type === 'ingame-standings') &&
      !sources.some((s) => s?.type === 'match-label');
    if (shouldSeedMatchLabel) {
      sources.unshift(
        normalizeSceneSource({
          id: 'src-match-label-live',
          type: 'match-label',
          name: 'Label Match Live',
          visible: true,
        })
      );
    }

    const shouldSeedElimNotice =
      !sc?.elimNotificationSeeded &&
      (sc?.id === 'in-game-standings' || sources.some((s) => s?.type === 'ingame-standings')) &&
      !sources.some((s) => s?.type === 'elim-notification');
    if (shouldSeedElimNotice) {
      sources.unshift(
        normalizeSceneSource({
          id: 'src-elim-notification',
          type: 'elim-notification',
          name: 'Notifikasi Eliminated',
          visible: true,
        })
      );
    }

    const isIngameScene =
      sc?.id === 'in-game-standings' ||
      sc?.kind === 'in-game-standings' ||
      sources.some((s) => s?.type === 'ingame-standings');
    const shouldSeedPmgcLayers = !sc?.pmgcLayersSeeded && isIngameScene;
    if (shouldSeedPmgcLayers) {
      for (let i = PMGC_NATIVE_LAYER_SPECS.length - 1; i >= 0; i -= 1) {
        const spec = PMGC_NATIVE_LAYER_SPECS[i];
        if (!sources.some((s) => s?.type === spec.type)) {
          sources.unshift(
            normalizeSceneSource({
              id: spec.id,
              type: spec.type,
              name: spec.label,
              visible: true,
            })
          );
        }
      }
    }

    return {
      ...sc,
      ...(shouldSeedMatchLabel || sc?.matchLabelSeeded ? { matchLabelSeeded: true } : {}),
      ...(shouldSeedElimNotice || sc?.elimNotificationSeeded
        ? { elimNotificationSeeded: true }
        : {}),
      ...(shouldSeedPmgcLayers || sc?.pmgcLayersSeeded ? { pmgcLayersSeeded: true } : {}),
      loop: sceneLoop,
      sponsorTransforms: sceneSponsorTx || {},
      sources,
    };
  });
  const activeSceneId =
    raw.activeSceneId && scenes.some((sc) => sc.id === raw.activeSceneId)
      ? raw.activeSceneId
      : scenes[0].id;

  let standings;
  if (raw.standings && Array.isArray(raw.standings.rows) && raw.standings.rows.length > 0) {
    const seenRowIds = new Set();
    const dedupedOriginIds = new Map();
    const baseRows = raw.standings.rows.map((r, i) => {
      const cleanTag = String(r?.teamTag ?? '').trim().slice(0, 12);
      const cleanPlayers = String(r?.players ?? '').trim().slice(0, 160);
      const rawTagFont = Number(r?.tagFontPx);
      const tagFontPx = Number.isFinite(rawTagFont) && rawTagFont >= 8
        ? Math.round(clampNum(rawTagFont, 8, 28, 16))
        : 0;
      const slotNum = Number(r?.slot) || i + 1;
      const origId = String(r?.id || `st-slot-${i + 1}`).trim() || `st-slot-${i + 1}`;
      let rowId = origId;
      if (seenRowIds.has(rowId)) {
        let suffix = i + 1;
        rowId = `st-slot-${slotNum}-${suffix}`;
        while (seenRowIds.has(rowId)) {
          suffix += 1;
          rowId = `st-slot-${slotNum}-${suffix}`;
        }
        dedupedOriginIds.set(rowId, origId);
      }
      seenRowIds.add(rowId);
      return {
        id: rowId,
        slot: slotNum,
        teamName: String(r?.teamName ?? '').trim().slice(0, 32),
        ...(cleanTag ? { teamTag: cleanTag } : {}),
        ...(cleanPlayers ? { players: cleanPlayers } : {}),
        ...(r?.hidden ? { hidden: true } : {}),
        ...(r?.locked ? { locked: true } : {}),
        ...(r?.disqualified ? { disqualified: true } : {}),
        ...(tagFontPx >= 8 ? { tagFontPx } : {}),
        ...(r?.logoUrl ? { logoUrl: String(r.logoUrl) } : {}),
        ...(r?.countryFlag ? { countryFlag: String(r.countryFlag).trim().slice(0, 12) } : {}),
        ...(r?.countryCode ? { countryCode: String(r.countryCode).trim().toUpperCase().slice(0, 4) } : {}),
        ...(() => {
          const pp = normalizePlayerPhotos(r?.playerPhotos);
          return pp.length > 0 ? { playerPhotos: pp } : {};
        })(),
        ...(() => {
          const ms = normalizeManualStats(r?.manualStats);
          return ms ? { manualStats: ms } : {};
        })(),
        ...normalizeMatchScore(r),
      };
    });
    const matches = normalizeStandingsMatches(raw.standings, baseRows);
    const activeMatchIdx = Math.max(
      0,
      Math.min(matches.length - 1, Math.floor(Number(raw.standings.activeMatchIdx) || 0))
    );
    if (dedupedOriginIds.size > 0) {
      const baseById = new Map(baseRows.map((row) => [row.id, row]));
      matches.forEach((m, mIdx) => {
        if (!m?.scores) return;
        for (const [newId, origId] of dedupedOriginIds.entries()) {
          if (m.scores[newId]) continue;
          if (mIdx === activeMatchIdx) {
            const rScore = baseById.get(newId);
            if (rScore) m.scores[newId] = normalizeMatchScore(rScore);
          } else if (m.scores[origId]) {
            m.scores[newId] = { ...m.scores[origId] };
          }
        }
      });
    }
    const activeScores = matches[activeMatchIdx]?.scores || {};
    standings = {
      matchLabel: String(
        raw.standings.matchLabel || `Match ${activeMatchIdx + 1} / ${matches.length}`
      ),
      activeMatchIdx,
      matches,
      ...(raw.standings.ingameHudVariant
        ? { ingameHudVariant: String(raw.standings.ingameHudVariant).slice(0, 24) }
        : {}),
      ...(raw.standings.ingameAccentColor
        ? { ingameAccentColor: String(raw.standings.ingameAccentColor).slice(0, 16) }
        : {}),
      ...[
        'ingameRankTextColor',
        'ingameTeamTextColor',
        'ingameElmTextColor',
        'ingamePtsTextColor',
        'ingameRankBgColor',
        'ingameTeamBgColor',
        'ingameElmBgColor',
        'ingamePtsBgColor',
        'ingameHeaderRankBgColor',
        'ingameHeaderTeamBgColor',
        'ingameHeaderElmBgColor',
        'ingameHeaderPtsBgColor',
        'ingameHeaderTextColor',
        'ingameAliveBarColor',
        'ingameLegendBgColor',
        'ingameLiveBoxBgColor',
        'ingameLiveBoxBgColor2',
        'ingameLiveBoxBorderColor',
      ].reduce((acc, key) => {
        if (raw.standings[key]) acc[key] = String(raw.standings[key]).slice(0, 16);
        return acc;
      }, {}),
      ...[
        ['ingameRankW', 24, 100, 34],
        ['ingameTeamW', 90, 360, 170],
        ['ingameAliveW', 34, 120, 50],
        ['ingameAliveBarW', 0, 16, 0],
        ['ingameAliveBarH', 0, 28, 0],
        ['ingameElmW', 36, 130, 64],
        ['ingamePtsW', 36, 130, 64],
        ['ingameLogoFlagIntervalSec', 2, 10, 4],
        ['ingameRowH', 0, 54, 0],
        ['ingameHeaderH', 0, 56, 0],
        ['ingameLegendH', 0, 44, 0],
        ['ingameLiveBoxH', 16, 260, 84],
        ['ingameLiveBoxW', 0, 720, 0],
        ['ingameLegendFontPx', 0, 20, 0],
        ['ingameRankFontPx', 0, 28, 0],
        ['ingameTeamFontPx', 0, 28, 0],
        ['ingameElmFontPx', 0, 28, 0],
        ['ingamePtsFontPx', 0, 28, 0],
        ['ingameHeaderFontPx', 0, 24, 0],
      ].reduce((acc, [key, min, max, fallback]) => {
        const val = Number(raw.standings[key]);
        if (Number.isFinite(val) && val > 0) {
          acc[key] = Math.round(clampNum(val, min, max, fallback));
        }
        return acc;
      }, {}),
      ...[
        ['ingameRankTeamGap', 0, 36, 10],
        ['ingameTeamAliveGap', 0, 36, 12],
        ['ingameLiveBoxGap', 0, 36, 0],
        ['ingameLiveBoxRadius', 0, 40, 0],
        ['ingameLiveBoxGradAngle', 0, 360, 180],
        ['ingameLiveBoxBorderPx', 0, 6, 0],
      ].reduce((acc, [key, min, max, fallback]) => {
        const rv = raw.standings[key];
        if (rv !== null && rv !== undefined && rv !== '') {
          const num = Number(rv);
          if (Number.isFinite(num)) acc[key] = Math.round(clampNum(num, min, max, fallback));
        }
        return acc;
      }, {}),
      ...[
        'ingameRankTextAlign',
        'ingameTeamTextAlign',
        'ingameHeaderTeamAlign',
        'ingameElmTextAlign',
        'ingamePtsTextAlign',
      ].reduce((acc, key) => {
        const v = raw.standings[key];
        if (v === 'left' || v === 'center' || v === 'right') acc[key] = v;
        return acc;
      }, {}),
      ...(typeof raw.standings.ingameShowLogo === 'boolean'
        ? { ingameShowLogo: raw.standings.ingameShowLogo }
        : {}),
      ...(typeof raw.standings.ingameShowFlag === 'boolean'
        ? { ingameShowFlag: raw.standings.ingameShowFlag }
        : {}),
      ...(typeof raw.standings.ingameLogoFlagSlideshow === 'boolean'
        ? { ingameLogoFlagSlideshow: raw.standings.ingameLogoFlagSlideshow }
        : {}),
      ...(typeof raw.standings.ingameShowTeam === 'boolean'
        ? { ingameShowTeam: raw.standings.ingameShowTeam }
        : {}),
      ...(typeof raw.standings.ingameShowAlive === 'boolean'
        ? { ingameShowAlive: raw.standings.ingameShowAlive }
        : {}),
      ...(typeof raw.standings.ingameShowPts === 'boolean'
        ? { ingameShowPts: raw.standings.ingameShowPts }
        : {}),
      ...(typeof raw.standings.ingameShowTotalElm === 'boolean'
        ? { ingameShowTotalElm: raw.standings.ingameShowTotalElm }
        : {}),
      ...(typeof raw.standings.ingameShowMatchElm === 'boolean'
        ? { ingameShowMatchElm: raw.standings.ingameShowMatchElm }
        : {}),
      ...(typeof raw.standings.ingameShowLegend === 'boolean'
        ? { ingameShowLegend: raw.standings.ingameShowLegend }
        : {}),
      ...(typeof raw.standings.ingameShowLiveBox === 'boolean'
        ? { ingameShowLiveBox: raw.standings.ingameShowLiveBox }
        : {}),
      ...(raw.standings.ingameLiveBoxColorMode === 'solid' ||
      raw.standings.ingameLiveBoxColorMode === 'gradient'
        ? { ingameLiveBoxColorMode: raw.standings.ingameLiveBoxColorMode }
        : {}),
      ...(typeof raw.standings.allowAdminLogoEdit === 'boolean'
        ? { allowAdminLogoEdit: raw.standings.allowAdminLogoEdit }
        : {}),
      ...(typeof raw.standings.allowAdminStatusEdit === 'boolean'
        ? { allowAdminStatusEdit: raw.standings.allowAdminStatusEdit }
        : {}),
      ...(typeof raw.standings.allowAdminWwcdEdit === 'boolean'
        ? { allowAdminWwcdEdit: raw.standings.allowAdminWwcdEdit }
        : {}),
      ...(typeof raw.standings.allowAdminPosterView === 'boolean'
        ? { allowAdminPosterView: raw.standings.allowAdminPosterView }
        : {}),
      ...(typeof raw.standings.allowAdminMvpEdit === 'boolean'
        ? { allowAdminMvpEdit: raw.standings.allowAdminMvpEdit }
        : {}),
      ...(typeof raw.standings.allowAdminDataManager === 'boolean'
        ? { allowAdminDataManager: raw.standings.allowAdminDataManager }
        : {}),
      ...(raw.standings.adminLinkToken
        ? {
            adminLinkToken: String(raw.standings.adminLinkToken)
              .replace(/[^a-zA-Z0-9_-]/g, '')
              .slice(0, 32),
          }
        : {}),
      ...(typeof raw.standings.adminLinkRevoked === 'boolean'
        ? { adminLinkRevoked: raw.standings.adminLinkRevoked }
        : {}),
      ...[
        'ingameBgOpacity',
        'ingameRankBgOpacity',
        'ingameTeamBgOpacity',
        'ingameElmBgOpacity',
        'ingamePtsBgOpacity',
        'ingameHeaderBgOpacity',
        'ingameLegendBgOpacity',
        'ingameLiveBoxOpacity',
        'ingameDividerOpacity',
      ].reduce((acc, key) => {
        const rv = raw.standings[key];
        if (rv !== null && rv !== undefined && rv !== '') {
          const num = Number(rv);
          if (Number.isFinite(num)) acc[key] = clampNum(num, 0, 1, key === 'ingameDividerOpacity' ? 0.11 : 0.78);
        }
        return acc;
      }, {}),
      ...(() => {
        const rv = raw.standings.ingameDividerPx;
        if (rv === null || rv === undefined || rv === '') return {};
        const num = Number(rv);
        return Number.isFinite(num) ? { ingameDividerPx: clampNum(num, 0, 6, 1) } : {};
      })(),
      ...(raw.standings.ingameFontFamily
        ? { ingameFontFamily: String(raw.standings.ingameFontFamily).slice(0, 64) }
        : {}),
      ...(raw.standings.ingameCustomFontUrl
        ? { ingameCustomFontUrl: String(raw.standings.ingameCustomFontUrl).slice(0, 400) }
        : {}),
      ...(raw.standings.ingameCustomFontName
        ? { ingameCustomFontName: String(raw.standings.ingameCustomFontName).slice(0, 64) }
        : {}),
      ...(raw.standings.posterDate
        ? { posterDate: String(raw.standings.posterDate).slice(0, 28) }
        : {}),
      ...(raw.standings.posterTemplate === 'gempur' || raw.standings.posterTemplate === 'derhaka'
        ? { posterTemplate: raw.standings.posterTemplate }
        : {}),
      ...(typeof raw.standings.posterUniformTeamFont === 'boolean'
        ? { posterUniformTeamFont: raw.standings.posterUniformTeamFont }
        : {}),
      ...(raw.standings.posterCustomBgUrl
        ? { posterCustomBgUrl: String(raw.standings.posterCustomBgUrl).slice(0, 600000) }
        : {}),
      ...(() => {
        const ps = raw.standings.posterStyle;
        if (!ps || typeof ps !== 'object' || Array.isArray(ps)) return {};
        const validBoxes = ['header', 'rank', 'table', 'mvpHeader', 'mvpBody', 'date'];
        const nextStyle = {};
        for (const boxKey of validBoxes) {
          const bx = ps[boxKey];
          if (!bx || typeof bx !== 'object' || Array.isArray(bx)) continue;
          const clean = {};
          if (bx.bgType === 'solid' || bx.bgType === 'gradient' || bx.bgType === 'transparent') {
            clean.bgType = bx.bgType;
          }
          if (bx.gradientDir === '90deg' || bx.gradientDir === '135deg' || bx.gradientDir === '180deg') {
            clean.gradientDir = bx.gradientDir;
          }
          for (const fk of ['color1', 'color2', 'textColor', 'subTextColor', 'borderColor', 'rowBorder']) {
            if (typeof bx[fk] === 'string' && bx[fk].trim()) {
              clean[fk] = bx[fk].trim().slice(0, 48);
            }
          }
          if (typeof bx.fontFamily === 'string' && bx.fontFamily.trim()) {
            clean.fontFamily = bx.fontFamily.trim().slice(0, 64);
          }
          if (boxKey === 'header') {
            const hfs = Number(bx.fontSizePx);
            if (Number.isFinite(hfs) && hfs >= 7) {
              clean.fontSizePx = Math.round(clampNum(hfs, 7, 18, 10.5) * 10) / 10;
            }
            if (bx.teamAlign === 'left' || bx.teamAlign === 'center' || bx.teamAlign === 'right') {
              clean.teamAlign = bx.teamAlign;
            }
            if (bx.teamOffsetX !== null && bx.teamOffsetX !== undefined && bx.teamOffsetX !== '') {
              const ox = Number(bx.teamOffsetX);
              if (Number.isFinite(ox)) clean.teamOffsetX = Math.round(clampNum(ox, -60, 60, 0));
            }
            for (const lk of ['colRank', 'colTeam', 'colElims', 'colPlace', 'colTotal']) {
              if (typeof bx[lk] === 'string' && bx[lk].trim()) {
                clean[lk] = bx[lk].trim().slice(0, 18);
              }
            }
          }
          if (boxKey === 'table') {
            const lsz = Number(bx.logoSizePx);
            if (Number.isFinite(lsz) && lsz >= 16) {
              clean.logoSizePx = Math.round(clampNum(lsz, 16, 48, 38));
            }
            if (bx.teamAlign === 'left' || bx.teamAlign === 'center' || bx.teamAlign === 'right') {
              clean.teamAlign = bx.teamAlign;
            }
            if (bx.teamOffsetX !== null && bx.teamOffsetX !== undefined && bx.teamOffsetX !== '') {
              const ox = Number(bx.teamOffsetX);
              if (Number.isFinite(ox)) clean.teamOffsetX = Math.round(clampNum(ox, -60, 60, 0));
            }
            if (bx.teamFontOverrides && typeof bx.teamFontOverrides === 'object' && !Array.isArray(bx.teamFontOverrides)) {
              const cleanMap = {};
              for (const [rid, rawPx] of Object.entries(bx.teamFontOverrides).slice(0, 32)) {
                const px = Number(rawPx);
                if (rid && Number.isFinite(px) && px >= 7.5) {
                  cleanMap[String(rid).slice(0, 48)] = Math.round(clampNum(px, 7.5, 26, 13) * 10) / 10;
                }
              }
              if (Object.keys(cleanMap).length > 0) clean.teamFontOverrides = cleanMap;
            }
          }
          if (Object.keys(clean).length > 0) nextStyle[boxKey] = clean;
        }
        return Object.keys(nextStyle).length > 0 ? { posterStyle: nextStyle } : {};
      })(),
      ...(() => {
        const pl = raw.standings.posterLayout;
        if (!pl || typeof pl !== 'object' || Array.isArray(pl)) return {};
        const nextLayout = {};
        for (const boxKey of ['table', 'mvp']) {
          const item = pl[boxKey];
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
          const clean = {};
          if (item.x !== null && item.x !== undefined && item.x !== '') {
            const nx = Number(item.x);
            if (Number.isFinite(nx)) clean.x = Math.round(clampNum(nx, -200, 760, 25));
          }
          if (item.y !== null && item.y !== undefined && item.y !== '') {
            const ny = Number(item.y);
            if (Number.isFinite(ny)) clean.y = Math.round(clampNum(ny, -80, 980, 256));
          }
          if (item.scale !== null && item.scale !== undefined && item.scale !== '') {
            const ns = Number(item.scale);
            if (Number.isFinite(ns)) clean.scale = Math.round(clampNum(ns, 0.65, 1.35, 1) * 100) / 100;
          }
          if (Object.keys(clean).length > 0) nextLayout[boxKey] = clean;
        }
        return Object.keys(nextLayout).length > 0 ? { posterLayout: nextLayout } : {};
      })(),
      ...(() => {
        const rv = raw.standings.posterFontScale;
        if (rv === null || rv === undefined || rv === '') return {};
        const num = Number(rv);
        return Number.isFinite(num) ? { posterFontScale: clampNum(num, 0.75, 1.6, 1) } : {};
      })(),
      ...(() => {
        const out = {};
        for (const key of ['posterTeamFontScale', 'posterStatsFontScale']) {
          const rv = raw.standings[key];
          if (rv !== null && rv !== undefined && rv !== '') {
            const num = Number(rv);
            if (Number.isFinite(num)) out[key] = Math.round(clampNum(num, 0.65, 1.8, 1) * 100) / 100;
          }
        }
        return out;
      })(),
      ...(raw.standings.lastElimNotice ? { lastElimNotice: raw.standings.lastElimNotice } : {}),
      rows: baseRows.map((r) => ({
        ...r,
        ...(activeScores[r.id] || { rank: '', kills: 0, bonusPts: 0, eliminated: false }),
      })),
    };
  } else {
    standings = createDefaultStandings();
  }

  const mergedLoop = {
    ...base.loop,
    ...(raw.loop || {}),
    logoBoxEnabled: raw.loop?.logoBoxEnabled ?? true,
    startingSoonSponsorsSeeded: true,
  };
  if (!raw.loop?.startingSoonSponsorsSeeded && mergedLoop.logoStageX === 16 && mergedLoop.logoStageY === 14) {
    mergedLoop.logoStageX = 54;
    mergedLoop.logoStageY = 89;
    mergedLoop.logoStageScale = 0.88;
  }

  return {
    ...base,
    ...raw,
    ...(raw.stageResolution === '2560x1440' || raw.stageResolution === '1920x1080'
      ? { stageResolution: raw.stageResolution }
      : {}),
    sponsors,
    scenes,
    activeSceneId,
    standings,
    overlayWidgets: mergeOverlayWidgets(raw.overlayWidgets),
    overallRankingSource: mergeOverallRankingSource(raw.overallRankingSource),
    todaysMatchesSource: mergeTodaysMatchesSource(raw.todaysMatchesSource),
    iklanBreaktimeSource: mergeIklanBreaktimeSource(raw.iklanBreaktimeSource),
    craftSync: {
      enabled: Boolean(raw.craftSync?.enabled),
      artboard: String(raw.craftSync?.artboard || 'Artboard 4 - Broadcast Overlay').slice(0, 80),
      target: 'iklan-breaktime',
      lastSyncedAt: Number(raw.craftSync?.lastSyncedAt) || 0,
    },
    loop: mergedLoop,
    stinger: {
      ...base.stinger,
      ...(raw.stinger || {}),
      emblemDataUrl: raw.stinger?.emblemDataUrl || diyStingerLogo,
    },
  };
}

export const DIY_ESPORTS_PRESET_ID = 'preset-diy-esports';

/** Build the default cloud profile "DIY ESPORTS" featuring editable "In Game Standings". */
export function createDiyEsportsProfilePreset() {
  const cfg = structuredClone(PRESETS.tournament);
  cfg.eventTitle = 'DIY ESPORTS // GRAND FINALS';
  cfg.stinger = {
    ...cfg.stinger,
    style: 'pmgc-diy',
    durationMs: 1350,
    cutPointRatio: 0.48,
    primaryColor: '#FACC15',
    secondaryColor: '#070709',
    brandSubtitle: 'DO IT YOURSELF',
    emblemDataUrl: diyStingerLogo,
  };
  const diyRows = Array.from({ length: 19 }, (_, idx) => ({
    id: `st-diy-${idx + 1}`,
    slot: idx + 1,
    teamName:
      idx === 0 ? 'DIY REVENANT' : idx === 18 ? 'SSE x DIY ESPORT' : `DIY SQUAD ${idx + 1}`,
    rank: '',
    kills: 0,
    bonusPts: Math.max(0, 89 - idx * 4),
    eliminated: false,
  }));
  cfg.standings = {
    matchLabel: 'Match 1 / 6',
    activeMatchIdx: 0,
    matches: normalizeStandingsMatches(null, diyRows),
    rows: diyRows,
  };

  const inGameStandingsScene = {
    id: 'in-game-standings',
    name: 'In Game Standings',
    kind: 'in-game-standings',
    subtitle: 'GRAND FINALS • LIVE STANDINGS',
    matchLabelSeeded: true,
    elimNotificationSeeded: true,
    loop: createDefaultSceneLoop(),
    sponsorTransforms: {},
    sources: [
      normalizeSceneSource({
        id: 'src-elim-notification',
        type: 'elim-notification',
        name: 'Notifikasi Eliminated',
        visible: true,
      }),
      normalizeSceneSource({
        id: 'src-match-label-live',
        type: 'match-label',
        name: 'Label Match Live',
        visible: true,
      }),
      normalizeSceneSource({
        id: 'src-ingame-standings-live',
        type: 'ingame-standings',
        name: 'Teks Live · In-Game Standings',
        visible: true,
        xPct: 50,
        yPct: 50,
        scale: 1,
        opacity: 1,
      }),
      normalizeSceneSource({
        id: 'src-frame-ingame-standings',
        type: 'image',
        name: 'Frame · In Game Standings',
        visible: true,
        dataUrl: diyIngameStandingsFrame,
        isFrame: true,
        baseW: 1920,
        baseH: 1080,
        xPct: 50,
        yPct: 50,
        scale: 1,
        opacity: 1,
      }),
    ],
    builtIn: false,
  };

  const scenes = cfg.scenes.map((sc) =>
    sc.id === 'standings'
      ? {
          ...sc,
          sources: [
            normalizeSceneSource({
              id: 'src-standings-frame-live',
              type: 'standings-frame-hud',
              name: 'Teks Live · Standings Match',
              visible: true,
              xPct: 50,
              yPct: 50,
              scale: 1,
              opacity: 1,
            }),
            normalizeSceneSource({
              id: 'src-frame-standings-match',
              type: 'image',
              name: 'Frame · Standings Match',
              visible: true,
              dataUrl: diyStandingsMatchFrame,
              isFrame: true,
              baseW: 1920,
              baseH: 1080,
              xPct: 50,
              yPct: 50,
              scale: 1,
              opacity: 1,
            }),
          ],
        }
      : sc
  );
  scenes.push(inGameStandingsScene);

  return {
    id: DIY_ESPORTS_PRESET_ID,
    name: 'DIY ESPORTS',
    updatedAt: 1795986000000,
    config: {
      ...cfg,
      activeSceneId: 'in-game-standings',
      scenes,
    },
  };
}

export function deriveProfileRoomId(profileId, scopeKey = '') {
  const seed = `${scopeKey}:${String(profileId || 'default')}`;
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ (ch + i), 2246822519);
  }
  return `p_${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`.slice(0, 18);
}

/** Merge cloud, room, local, and optional built-in DIY ESPORTS profiles by id cleanly. */
export function mergeCloudPresetLists(...args) {
  const lastArg = args[args.length - 1];
  const hasOpts = lastArg && !Array.isArray(lastArg) && typeof lastArg === 'object';
  const lists = hasOpts ? args.slice(0, -1) : args;
  const includeDefaultDiy = hasOpts ? lastArg.includeDefaultDiy !== false : true;
  const scopeKey = hasOpts && typeof lastArg.scopeKey === 'string' ? lastArg.scopeKey : '';
  const deletedSet =
    hasOpts && Array.isArray(lastArg.deletedIds) && lastArg.deletedIds.length > 0
      ? new Set(lastArg.deletedIds)
      : null;

  const byId = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (
        !item ||
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        !item.config ||
        deletedSet?.has(item.id)
      ) {
        continue;
      }
      const prev = byId.get(item.id);
      if (!prev || (Number(item.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
        const validRoom =
          item.roomId && /^[a-z0-9_-]{4,32}$/i.test(String(item.roomId))
            ? String(item.roomId)
            : prev?.roomId && /^[a-z0-9_-]{4,32}$/i.test(String(prev.roomId))
            ? String(prev.roomId)
            : item.id === DIY_ESPORTS_PRESET_ID
            ? 'diy_t3y39uyt'
            : deriveProfileRoomId(item.id, scopeKey);
        byId.set(item.id, {
          ...item,
          roomId: validRoom,
          config: normalizeOverlayConfig(item.config),
        });
      }
    }
  }
  if (includeDefaultDiy && !byId.has(DIY_ESPORTS_PRESET_ID) && !deletedSet?.has(DIY_ESPORTS_PRESET_ID)) {
    byId.set(DIY_ESPORTS_PRESET_ID, {
      ...createDiyEsportsProfilePreset(),
      roomId: 'diy_t3y39uyt',
    });
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)
  );
}

export const PRESETS = {
  tournament: {
    presetMode: 'tournament',
    eventTitle: 'DIY TOURNAMENT // BROADCAST',
    primaryAccent: '#FACC15',
    activeSceneId: 'starting-soon',
    scenes: createDefaultScenes(),
    standings: createDefaultStandings(),
    sponsors: [
      {
        id: 'sp-rykhor-media',
        name: 'RY.KHOR MEDIA',
        tier: 'OFFICIAL MEDIA',
        tagline: 'CREW VS CREW • SEASON 10',
        accentColor: '#76B900',
        logoDataUrl: rykhorMediaLogo,
        monogram: 'RK',
        active: true,
        isSample: false,
      },
      {
        id: 'sp-bbc-cltv',
        name: 'BBC CLTV',
        tier: 'OFFICIAL PARTNER',
        tagline: 'CLOTHING & APPAREL PARTNER',
        accentColor: '#FACC15',
        logoDataUrl: bbcCltvLogo,
        monogram: 'BBC',
        active: true,
        isSample: false,
      },
    ],
    loop: {
      cornerEnabled: false,
      cornerPosition: 'top-right',
      cornerStageX: null,
      cornerStageY: null,
      cornerDurationSec: 5,
      cornerScale: 1,
      tickerEnabled: false,
      tickerLabel: 'OFFICIAL PARTNERS',
      tickerMessage: 'ERANGEL • MATCH 1 • LIVE BROADCAST',
      tickerSpeed: 105,
      podiumEnabled: false,
      podiumTitle: 'BROUGHT TO YOU BY',
      podiumDurationSec: 6,
      logoOnlyEnabled: false,
      logoBoxEnabled: true,
      logoDurationSec: 3.2,
      logoTransition: 'crossfade',
      logoStageX: 54,
      logoStageY: 89,
      logoStageScale: 0.88,
      startingSoonSponsorsSeeded: true,
    },
    stinger: {
      style: 'volt-slash',
      durationMs: 1200,
      cutPointRatio: 0.48,
      brandTitle: '',
      brandSubtitle: 'DO IT YOURSELF',
      emblemDataUrl: diyStingerLogo,
      primaryColor: '#FACC15',
      secondaryColor: '#0A0A0C',
    },
  },
  streamer: {
    presetMode: 'streamer',
    eventTitle: 'LIVE RANKED // BROADCAST',
    primaryAccent: '#FACC15',
    activeSceneId: 'in-game-flight',
    scenes: createDefaultScenes(),
    standings: createDefaultStandings(),
    sponsors: [
      {
        id: 'sp-diy-stream',
        name: 'DIY',
        tier: 'PRESENTING PARTNER',
        tagline: 'DO IT YOURSELF',
        accentColor: '#FACC15',
        logoDataUrl: diyStingerLogo,
        monogram: 'DIY',
        active: true,
        isSample: false,
      },
      {
        id: 'sp-pulse-audio',
        name: 'PULSE IEM',
        tier: 'AUDIO PARTNER',
        tagline: 'PINPOINT FOOTSTEP IMAGING',
        accentColor: '#8CC4FF',
        logoDataUrl: null,
        monogram: 'PI',
        active: true,
        isSample: true,
      },
      {
        id: 'sp-lootbox',
        name: 'CRATE DROP',
        tier: 'SPONSORED BY',
        tagline: 'UC & SKIN BUNDLES DAILY',
        accentColor: '#34D399',
        logoDataUrl: null,
        monogram: 'CD',
        active: true,
        isSample: true,
      },
    ],
    loop: {
      cornerEnabled: true,
      cornerPosition: 'bottom-left',
      cornerStageX: null,
      cornerStageY: null,
      cornerDurationSec: 6,
      cornerScale: 0.94,
      tickerEnabled: false,
      tickerLabel: 'SPONSORS',
      tickerMessage: 'LIVE MATCH STREAM',
      tickerSpeed: 95,
      podiumEnabled: false,
      podiumTitle: 'STREAM PARTNER',
      podiumDurationSec: 6,
      logoOnlyEnabled: true,
      logoDurationSec: 3.5,
      logoTransition: 'crossfade',
      logoStageX: 16,
      logoStageY: 14,
      logoStageScale: 0.85,
    },
    stinger: {
      style: 'volt-slash',
      durationMs: 1150,
      cutPointRatio: 0.5,
      brandTitle: '',
      brandSubtitle: 'DO IT YOURSELF',
      emblemDataUrl: diyStingerLogo,
      primaryColor: '#FACC15',
      secondaryColor: '#0A0A0C',
    },
  },
  'logo-only': {
    presetMode: 'logo-only',
    eventTitle: 'STARTING SOON // CUSTOM SCENE',
    primaryAccent: '#FACC15',
    activeSceneId: 'starting-soon',
    scenes: createDefaultScenes(),
    standings: createDefaultStandings(),
    sponsors: [
      {
        id: 'sp-diy-only',
        name: 'DIY',
        tier: 'OFFICIAL PARTNER',
        tagline: 'DO IT YOURSELF',
        accentColor: '#FACC15',
        logoDataUrl: diyStingerLogo,
        monogram: 'DIY',
        active: true,
        isSample: false,
      },
      {
        id: 'sp-rykhor-media',
        name: 'RY.KHOR MEDIA',
        tier: 'PRODUCTION',
        tagline: 'CREW VS CREW',
        accentColor: '#76B900',
        logoDataUrl: rykhorMediaLogo,
        monogram: 'RK',
        active: true,
        isSample: false,
      },
      {
        id: 'sp-bbc-cltv',
        name: 'BBC CLTV',
        tier: 'PARTNER',
        tagline: 'APPAREL PARTNER',
        accentColor: '#FFFFFF',
        logoDataUrl: bbcCltvLogo,
        monogram: 'BBC',
        active: true,
        isSample: false,
      },
    ],
    loop: {
      cornerEnabled: false,
      cornerPosition: 'top-left',
      cornerStageX: null,
      cornerStageY: null,
      cornerDurationSec: 5,
      cornerScale: 1,
      tickerEnabled: false,
      tickerLabel: 'OFFICIAL PARTNERS',
      tickerMessage: 'CREW VS CREW • STARTING SOON',
      tickerSpeed: 105,
      podiumEnabled: false,
      podiumTitle: 'BROUGHT TO YOU BY',
      podiumDurationSec: 6,
      logoOnlyEnabled: true,
      logoDurationSec: 3.5,
      logoTransition: 'crossfade',
      logoStageX: 50,
      logoStageY: 22,
      logoStageScale: 1.0,
    },
    stinger: {
      style: 'matrix-wipe',
      durationMs: 1200,
      cutPointRatio: 0.48,
      brandTitle: '',
      brandSubtitle: 'DO IT YOURSELF',
      emblemDataUrl: diyStingerLogo,
      primaryColor: '#FACC15',
      secondaryColor: '#0A0A0C',
    },
  },
};
