/**
 * Unified Canva-style configuration schema, deep-merge defaults, and real-time
 * cross-tab / OBS WebSocket sync helpers for all 8 PMGC Live Overlay widgets.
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
    label: 'Status Bar (Atas)',
    shortLabel: 'Status Bar',
    kind: 'hud',
    badge: 'LIVE STANDINGS',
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
    label: 'Top 4 Endgame',
    shortLabel: 'Top 4',
    kind: 'hud',
    badge: 'TOP 4 ENDGAME COMPARISON',
    eventType: null,
  },
  firstBlood: {
    key: 'firstBlood',
    label: 'First Blood',
    shortLabel: 'First Blood',
    kind: 'banner',
    badge: 'FIRST ELIMINATION',
    eventType: 'FIRST_BLOOD',
  },
  mostKillLeader: {
    key: 'mostKillLeader',
    label: 'Most Elims Leader',
    shortLabel: 'Most Elims',
    kind: 'banner',
    badge: 'MOST ELIMS',
    eventType: 'MOST_KILL',
  },
  throneCrown: {
    key: 'throneCrown',
    label: 'Throne Crown (Top 10)',
    shortLabel: 'Crown',
    kind: 'icon',
    badge: 'THRONE CROWN',
    eventType: null,
  },
  throneOvertake: {
    key: 'throneOvertake',
    label: 'Throne Overtake (Top 6)',
    shortLabel: 'Throne',
    kind: 'banner',
    badge: 'NEW THRONE LEADER',
    eventType: 'THRONE_OVERTAKE',
  },
  squadWipe: {
    key: 'squadWipe',
    label: 'Squad Wipe',
    shortLabel: 'Squad Wipe',
    kind: 'banner',
    badge: 'SQUAD ELIMINATED',
    eventType: 'SQUAD_WIPE',
  },
};

export const EVENT_TYPE_TO_WIDGET_KEY = {
  FIRST_BLOOD: 'firstBlood',
  MOST_KILL: 'mostKillLeader',
  KILL_LEADER: 'mostKillLeader',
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
  { type: 'pmgc-throne-crown', widgetKey: 'throneCrown', id: 'src-pmgc-throne-crown', label: 'Mahkota Throne (Top 10)' },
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

export const DEFAULT_OVERLAY_WIDGETS = {
  statusPill: {
    enabled: true,
    zIndex: 25,
    bgColor: '#0B0D12',
    bgOpacity: 0.86,
    textColor: '#FFFFFF',
    accentColor: '#250B3B',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 14,
    padY: 8,
    textAlign: 'left',
    displayFont: 'default',
    numberFont: 'default',
    fontSize: 18,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
  liveSidebar: {
    enabled: true,
    zIndex: 20,
    bgColor: '#0B0D12',
    bgOpacity: 0.78,
    textColor: '#FFFFFF',
    accentColor: '#250B3B',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 14,
    padY: 8,
    textAlign: 'left',
    displayFont: 'default',
    numberFont: 'default',
    fontSize: 13,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
  top4Endgame: {
    enabled: true,
    zIndex: 30,
    bgColor: '#0B0D12',
    bgOpacity: 0.86,
    textColor: '#FFFFFF',
    accentColor: '#250B3B',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 16,
    padY: 12,
    textAlign: 'left',
    headerBgColor: '#090B10',
    leaderBarColor: '#FFFFFF',
    lastManColor: '#FFFFFF',
    displayFont: 'default',
    numberFont: 'default',
    fontSize: 18,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
  firstBlood: {
    enabled: true,
    zIndex: 45,
    bgColor: '#0B0D12',
    bgOpacity: 0.88,
    textColor: '#FFFFFF',
    accentColor: '#250B3B',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 14,
    padY: 8,
    textAlign: 'left',
    fontFamily: 'default',
    fontSize: 22,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
  mostKillLeader: {
    enabled: true,
    zIndex: 42,
    bgColor: '#0B0D12',
    bgOpacity: 0.88,
    textColor: '#FFFFFF',
    accentColor: '#250B3B',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 14,
    padY: 8,
    textAlign: 'left',
    fontFamily: 'default',
    fontSize: 22,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
  throneCrown: {
    enabled: true,
    zIndex: 35,
    iconSize: 14,
    crownColor: '#FFFFFF',
    x: 0,
    y: 0,
  },
  throneOvertake: {
    enabled: true,
    zIndex: 48,
    bgColor: '#0B0D12',
    bgOpacity: 0.88,
    textColor: '#FFFFFF',
    accentColor: '#250B3B',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 14,
    padY: 8,
    textAlign: 'left',
    fontFamily: 'default',
    fontSize: 22,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
  squadWipe: {
    enabled: true,
    zIndex: 40,
    bgColor: '#0B0D12',
    bgOpacity: 0.88,
    textColor: '#FFFFFF',
    accentColor: '#7F1D1D',
    badgeBgColor: '',
    badgeTextColor: '',
    borderColor: '#FFFFFF',
    borderWidth: 1,
    borderOpacity: 0.11,
    padX: 14,
    padY: 8,
    textAlign: 'left',
    fontFamily: 'default',
    fontSize: 22,
    borderRadius: 0,
    scale: 1,
    x: 0,
    y: 0,
  },
};

export const WIDGET_SAMPLE_EVENTS = {
  firstBlood: {
    eventType: 'FIRST_BLOOD',
    slotNumber: 7,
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
  squadWipe: {
    eventType: 'SQUAD_WIPE',
    slotNumber: 14,
    teamTag: 'SLD',
    teamLogoPath: '',
    label: 'SLD ELIMINATED #14',
  },
};

export const SAMPLE_TOP4_TEAMS = [
  { slotNumber: 7, teamTag: 'MBDK', aliveCount: 4, aliveMask: [1, 1, 1, 1], teamKills: 9, overallPoints: 64, priorOverallPoints: 50, placementPoints: 5, isEliminated: false },
  { slotNumber: 9, teamTag: 'RC', aliveCount: 3, aliveMask: [1, 1, 1, 0], teamKills: 7, overallPoints: 61, priorOverallPoints: 49, placementPoints: 5, isEliminated: false },
  { slotNumber: 16, teamTag: 'STR', aliveCount: 2, aliveMask: [1, 1, 0, 0], teamKills: 5, overallPoints: 52, priorOverallPoints: 42, placementPoints: 5, isEliminated: false },
  { slotNumber: 12, teamTag: 'OBS', aliveCount: 1, aliveMask: [1, 0, 0, 0], teamKills: 6, overallPoints: 48, priorOverallPoints: 37, placementPoints: 5, isEliminated: false },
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

function normFont(val, fallback) {
  const s = String(val ?? '').trim();
  return s ? s.slice(0, 48) : fallback;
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

    if (key === 'throneCrown') {
      out[key] = {
        enabled: r.enabled !== false,
        zIndex: Math.round(clamp(r.zIndex, 0, 120, def.zIndex)),
        iconSize: Math.round(clamp(r.iconSize, 10, 48, def.iconSize)),
        crownColor: normHex(r.crownColor, def.crownColor),
        x: Math.round(clamp(r.x, -960, 960, 0)),
        y: Math.round(clamp(r.y, -540, 540, 0)),
      };
      continue;
    }

    const common = {
      enabled: r.enabled !== false,
      zIndex: Math.round(clamp(r.zIndex, 0, 120, def.zIndex)),
      bgColor: normHex(r.bgColor, def.bgColor),
      bgOpacity: Number(clamp(r.bgOpacity, 0, 1, def.bgOpacity).toFixed(2)),
      textColor: normHex(r.textColor, def.textColor),
      accentColor: normHex(r.accentColor, def.accentColor),
      badgeBgColor: HEX6_RE.test(String(r.badgeBgColor || '').trim())
        ? String(r.badgeBgColor).trim().toUpperCase()
        : '',
      badgeTextColor: HEX6_RE.test(String(r.badgeTextColor || '').trim())
        ? String(r.badgeTextColor).trim().toUpperCase()
        : '',
      borderColor: normHex(r.borderColor, '#FFFFFF'),
      borderWidth: Math.round(clamp(r.borderWidth, 0, 6, 1)),
      borderOpacity: Number(clamp(r.borderOpacity, 0, 1, 0.11).toFixed(2)),
      padX: Math.round(clamp(r.padX, 4, 48, key === 'top4Endgame' ? 16 : 14)),
      padY: Math.round(clamp(r.padY, 2, 32, key === 'top4Endgame' ? 12 : 8)),
      textAlign: ['left', 'center', 'right'].includes(r.textAlign) ? r.textAlign : 'left',
      fontSize: Math.round(clamp(r.fontSize, 10, 48, def.fontSize)),
      borderRadius: Math.round(clamp(r.borderRadius, 0, 28, def.borderRadius)),
      scale: Number(clamp(r.scale, 0.5, 1.8, def.scale).toFixed(2)),
      x: Math.round(clamp(r.x, -960, 960, def.x)),
      y: Math.round(clamp(r.y, -540, 540, def.y)),
    };

    if (key === 'top4Endgame') {
      out[key] = {
        ...common,
        headerBgColor: normHex(r.headerBgColor, '#090B10'),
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

  return out;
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
