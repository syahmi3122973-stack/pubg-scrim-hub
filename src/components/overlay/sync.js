import { supabase, supabaseAnonKey, supabaseUrl } from '../../supabaseClient';
import { uploadHybridMedia } from '../../utils/mediaStorage';
import { normalizePlayerPhotos } from './overallRankingConfig';
import {
  mergeCloudPresetLists,
  normalizeOverlayConfig,
  PRESETS,
} from './presets';

export const OVERLAY_STORAGE_KEY = 'scrimhub:overlay-motion:v2';
export const ROOM_BACKUP_KEY_PREFIX = 'scrimhub:overlay-room-backup:v1:';
const LEGACY_STORAGE_KEY = 'scrimhub:overlay-motion:v1';
const USER_PRESETS_STORAGE_KEY = 'scrimhub:overlay-user-presets:v1';
export const OVERLAY_ROOM_STORAGE_KEY = 'scrimhub:overlay-room-id';
export const LOCAL_SYNC_MODE_STORAGE_KEY = 'scrimhub:overlay-sync-mode';
export const LOCAL_BRIDGE_PORT = 4177;
export const PRIMARY_ADMIN_ROOM_ID = 'diy_t3y39uyt';

export function isDesktopOverlayApp() {
  if (typeof window === 'undefined') return false;
  if (window.__SCRIMHUB_DESKTOP__ === true) return true;
  try {
    return new URLSearchParams(window.location.search).get('desktop') === '1';
  } catch {
    return false;
  }
}

export function getOverlaySyncMode() {
  if (typeof window === 'undefined') return 'remote';
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('local') === '1') return 'local';
    if (!isDesktopOverlayApp()) return 'remote';
    const stored = localStorage.getItem(LOCAL_SYNC_MODE_STORAGE_KEY);
    return stored === 'remote' ? 'remote' : 'local';
  } catch {
    return 'remote';
  }
}

export function setOverlaySyncMode(mode) {
  const clean = mode === 'local' ? 'local' : 'remote';
  try {
    localStorage.setItem(LOCAL_SYNC_MODE_STORAGE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
  return clean;
}

export function buildLocalWsUrl(roomId) {
  if (!roomId) return null;
  return `ws://127.0.0.1:${LOCAL_BRIDGE_PORT}/ws?room=${encodeURIComponent(roomId)}`;
}
export const CLOUD_PROFILES_ROOM_ID = 'scrimhub_cloud_profiles';
export const PRODUCTION_ORIGIN = 'https://scrim.rykhor.my';
export const DEFAULT_CF_REALTIME_URL = 'https://scrimhub-realtime.syahmi3122973.workers.dev';
export const CF_REALTIME_URL = String(
  import.meta.env?.VITE_CF_REALTIME_URL || DEFAULT_CF_REALTIME_URL
)
  .trim()
  .replace(/\/+$/, '');
const CHANNEL_NAME = 'scrimhub-overlay-motion-v2';

export function isMasterOverlayOwner(ownerEmail = null) {
  return Boolean(ownerEmail && String(ownerEmail).trim().toLowerCase() === 'syahmi3122973@gmail.com');
}

export function isDerhakaMasterAccount(ownerEmail = null) {
  return Boolean(
    ownerEmail && String(ownerEmail).trim().toLowerCase() === 'scrimhubmaster1@gmail.com'
  );
}

function cleanUserScope(ownerUserId) {
  return String(ownerUserId || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 20);
}

export function getAccountCloudProfilesRoomId(ownerUserId = null, ownerEmail = null) {
  if (isMasterOverlayOwner(ownerEmail)) return CLOUD_PROFILES_ROOM_ID;
  const uid = cleanUserScope(ownerUserId);
  return uid ? `prof_${uid}` : null;
}

function getUserPresetsStorageKey(ownerUserId = null, ownerEmail = null) {
  if (isMasterOverlayOwner(ownerEmail)) return USER_PRESETS_STORAGE_KEY;
  const uid = cleanUserScope(ownerUserId);
  return uid ? `${USER_PRESETS_STORAGE_KEY}:u:${uid}` : `${USER_PRESETS_STORAGE_KEY}:guest`;
}

export function createIsolatedProfileRoomId(ownerUserId = null) {
  const uid = cleanUserScope(ownerUserId).slice(0, 6);
  const rand = Math.random().toString(36).slice(2, 8);
  return uid ? `p_${uid}_${rand}` : `p_${Date.now().toString(36).slice(-4)}${rand}`;
}

export function persistSyncRoomId(roomId) {
  if (!roomId || !/^[a-z0-9_-]{4,32}$/i.test(roomId)) return;
  try {
    localStorage.setItem(OVERLAY_ROOM_STORAGE_KEY, roomId);
  } catch {
    // Ignore storage restriction
  }
}

export function getOrCreateSyncRoomId(ownerEmail = null, ownerUserId = null) {
  if (isMasterOverlayOwner(ownerEmail)) {
    persistSyncRoomId(PRIMARY_ADMIN_ROOM_ID);
    return PRIMARY_ADMIN_ROOM_ID;
  }
  const uid = cleanUserScope(ownerUserId);
  if (uid) {
    return `u_${uid.slice(0, 14)}`;
  }
  try {
    const existing = localStorage.getItem(OVERLAY_ROOM_STORAGE_KEY);
    if (existing && /^[a-z0-9_-]{4,32}$/i.test(existing) && existing !== PRIMARY_ADMIN_ROOM_ID) {
      return existing;
    }
    const generated = `diy_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(OVERLAY_ROOM_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'diy_default';
  }
}

export function loadStoredConfig() {
  try {
    const raw = localStorage.getItem(OVERLAY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.sponsors && parsed.loop && parsed.stinger) {
        return normalizeOverlayConfig(parsed);
      }
    }
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const parsedLegacy = JSON.parse(legacyRaw);
      if (parsedLegacy && parsedLegacy.sponsors && parsedLegacy.loop && parsedLegacy.stinger) {
        return normalizeOverlayConfig({
          ...parsedLegacy,
          stinger: {
            ...parsedLegacy.stinger,
            emblemDataUrl: PRESETS.tournament.stinger.emblemDataUrl,
            brandTitle: '',
            primaryColor: '#FACC15',
          },
        });
      }
    }
  } catch {
    // Fallback below
  }
  return structuredClone(PRESETS.tournament);
}

export function saveStoredConfig(config) {
  try {
    localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(config));
    return { ok: true, savedAt: Date.now() };
  } catch (err) {
    return { ok: false, error: err?.message || 'Storan browser penuh' };
  }
}

export function saveRoomLocalBackup(roomId, config, { synced = false } = {}) {
  if (!roomId || !config) return false;
  try {
    localStorage.setItem(
      `${ROOM_BACKUP_KEY_PREFIX}${roomId}`,
      JSON.stringify({ updatedAt: Date.now(), synced: Boolean(synced), config })
    );
    return true;
  } catch {
    return false;
  }
}

export function loadRoomLocalBackup(roomId) {
  if (!roomId) return null;
  try {
    const raw = localStorage.getItem(`${ROOM_BACKUP_KEY_PREFIX}${roomId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.config?.sponsors) return null;
    return {
      updatedAt: Number(parsed.updatedAt) || 0,
      synced: Boolean(parsed.synced),
      config: normalizeOverlayConfig(parsed.config),
    };
  } catch {
    return null;
  }
}

export function loadUserPresets(ownerUserId = null, ownerEmail = null) {
  const includeDefaultDiy = isMasterOverlayOwner(ownerEmail);
  const scopeKey = cleanUserScope(ownerUserId);
  const key = getUserPresetsStorageKey(ownerUserId, ownerEmail);
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return mergeCloudPresetLists(parsed, { includeDefaultDiy, scopeKey });
  } catch {
    return mergeCloudPresetLists([], { includeDefaultDiy, scopeKey });
  }
}

export function saveUserPresets(presets, ownerUserId = null, ownerEmail = null) {
  const includeDefaultDiy = isMasterOverlayOwner(ownerEmail);
  const scopeKey = cleanUserScope(ownerUserId);
  const key = getUserPresetsStorageKey(ownerUserId, ownerEmail);
  const merged = mergeCloudPresetLists(presets, { includeDefaultDiy, scopeKey });
  try {
    localStorage.setItem(key, JSON.stringify(merged));
    return { ok: true, presets: merged };
  } catch (err) {
    try {
      const compactLocal = merged.map((p) =>
        p?.config ? { ...p, config: buildCompactConfigForTransport(p.config, 2000) } : p
      );
      localStorage.setItem(key, JSON.stringify(compactLocal));
      return { ok: true, presets: merged };
    } catch {
      return { ok: false, error: err?.message || 'Storan profile penuh', presets: merged };
    }
  }
}

export function createSyncChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  return new BroadcastChannel(CHANNEL_NAME);
}

export function postSyncMessage(channel, msg) {
  if (!channel) return;
  try {
    channel.postMessage(msg);
  } catch {
    // Ignore closed channel
  }
}

async function fetchOverlayRoomAnonRest(roomId, cols) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/overlay_rooms?room_id=eq.${encodeURIComponent(roomId)}&select=${encodeURIComponent(cols)}`,
      {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          Accept: 'application/vnd.pgrst.object+json',
        },
        signal: controller?.signal,
      }
    );
    if (res.status === 406) return { data: null, error: null };
    if (!res.ok) return { data: null, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { data, error: null };
  } catch (err) {
    return { data: null, error: err?.message || 'Ralat rangkaian' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function upsertOverlayRoomAnonRest(row, { keepalive = false } = {}) {
  const controller =
    !keepalive && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/overlay_rooms?on_conflict=room_id`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(row),
      ...(keepalive ? { keepalive: true } : {}),
      signal: controller?.signal,
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Ralat sambungan DB' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function saveOverlayRoomKeepalive(roomId, config) {
  if (!roomId || !config || typeof fetch !== 'function') return false;
  try {
    const body = JSON.stringify({
      room_id: roomId,
      config,
      updated_at: new Date().toISOString(),
    });
    // Browser fetch keepalive enforces a 64 KiB body limit; fall back to normal fetch when larger
    fetch(`${supabaseUrl}/rest/v1/overlay_rooms?on_conflict=room_id`, {
      method: 'POST',
      ...(body.length <= 60000 ? { keepalive: true } : {}),
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body,
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetch persisted overlay room config (and optionally presets) from Supabase Postgres.
 */
export async function fetchOverlayRoomFromDb(
  roomId,
  { includePresets = true, ifChangedSince = null } = {}
) {
  if (!supabase || !roomId) return null;
  if (ifChangedSince) {
    try {
      const { data: head, error: headErr } = await supabase
        .from('overlay_rooms')
        .select('updated_at')
        .eq('room_id', roomId)
        .maybeSingle();
      let latestTs = !headErr && head ? head.updated_at : null;
      if (!latestTs && headErr) {
        const restHead = await fetchOverlayRoomAnonRest(roomId, 'updated_at');
        latestTs = restHead.data?.updated_at || null;
      }
      if (latestTs && latestTs === ifChangedSince) {
        return { _unchanged: true, updated_at: latestTs };
      }
    } catch {
      // Fall through to full fetch on transient head-check error
    }
  }
  const cols = includePresets ? 'config,presets,updated_at' : 'config,updated_at';
  try {
    const { data, error } = await supabase
      .from('overlay_rooms')
      .select(cols)
      .eq('room_id', roomId)
      .maybeSingle();
    if (!error && data) return data;
    // Fallback to clean anon REST fetch in case cached JWT expired or mobile auth lock stalled
    const restRes = await fetchOverlayRoomAnonRest(roomId, cols);
    if (restRes.data) return restRes.data;
    if (restRes.error || error) {
      return { _fetchError: restRes.error || error?.message || 'Gagal capai DB' };
    }
    return null;
  } catch (err) {
    const restRes = await fetchOverlayRoomAnonRest(roomId, cols);
    if (restRes.data) return restRes.data;
    return { _fetchError: restRes.error || err?.message || 'Ralat sambungan DB' };
  }
}

/**
 * Upsert full overlay room config (and optional user presets) to Supabase Postgres,
 * triggering Realtime `postgres_changes` to any connected OBS Browser Source.
 */
export async function saveOverlayRoomToDb(roomId, config, presets = undefined) {
  if (!supabase || !roomId || !config) {
    return { ok: false, error: 'Supabase tidak tersedia' };
  }
  const nowIso = new Date().toISOString();
  const row = {
    room_id: roomId,
    config,
    updated_at: nowIso,
  };
  if (Array.isArray(presets)) {
    row.presets = presets;
  }
  try {
    const { error } = await supabase
      .from('overlay_rooms')
      .upsert(row, { onConflict: 'room_id' });
    if (!error) {
      return { ok: true, savedAt: Date.now(), updatedAt: nowIso };
    }
    // Retry once cleanly with anon key if browser holds a stale/expired JWT
    const fallback = await upsertOverlayRoomAnonRest(row);
    if (fallback.ok) {
      return { ok: true, savedAt: Date.now(), updatedAt: nowIso };
    }
    return { ok: false, error: error.message || fallback.error || 'Ralat simpan DB' };
  } catch (err) {
    const fallback = await upsertOverlayRoomAnonRest(row);
    if (fallback.ok) {
      return { ok: true, savedAt: Date.now(), updatedAt: nowIso };
    }
    return { ok: false, error: fallback.error || err?.message || 'Ralat sambungan DB' };
  }
}

/**
 * Subscribe to BOTH Supabase Realtime Postgres Changes (persistent DB source of truth)
 * and Broadcast (instant triggers like stinger & loop pause).
 */
export async function fetchCloudProfilesStateFromDb(ownerUserId = null, ownerEmail = null) {
  const profilesRoom = getAccountCloudProfilesRoomId(ownerUserId, ownerEmail);
  const includeDefaultDiy = isMasterOverlayOwner(ownerEmail);
  const scopeKey = cleanUserScope(ownerUserId);
  if (!profilesRoom) {
    return {
      presets: mergeCloudPresetLists([], { includeDefaultDiy: false, scopeKey }),
      deletedIds: [],
      ok: false,
    };
  }
  const row = await fetchOverlayRoomFromDb(profilesRoom, { includePresets: true });
  const ok = Boolean(row && !row._fetchError);
  const deletedIds = ok && Array.isArray(row?.config?.deletedIds) ? row.config.deletedIds.slice(-60) : [];
  return {
    presets: mergeCloudPresetLists(ok && Array.isArray(row?.presets) ? row.presets : [], {
      includeDefaultDiy,
      scopeKey,
      deletedIds,
    }),
    deletedIds,
    ok,
  };
}

export async function fetchCloudProfilesFromDb(ownerUserId = null, ownerEmail = null) {
  const state = await fetchCloudProfilesStateFromDb(ownerUserId, ownerEmail);
  return state.presets;
}

export async function saveCloudProfilesToDb(
  presets,
  ownerUserId = null,
  ownerEmail = null,
  extraDeletedIds = []
) {
  const profilesRoom = getAccountCloudProfilesRoomId(ownerUserId, ownerEmail);
  const includeDefaultDiy = isMasterOverlayOwner(ownerEmail);
  const scopeKey = cleanUserScope(ownerUserId);
  if (!supabase || !profilesRoom || !Array.isArray(presets)) return { ok: false };
  try {
    const remote = await fetchOverlayRoomFromDb(profilesRoom, { includePresets: true });
    const remoteDeleted =
      remote && !remote._fetchError && Array.isArray(remote?.config?.deletedIds)
        ? remote.config.deletedIds
        : [];
    const deletedSet = new Set([...remoteDeleted, ...(extraDeletedIds || [])]);
    for (const item of presets) {
      if (item?.id && !extraDeletedIds?.includes(item.id)) {
        deletedSet.delete(item.id);
      }
    }
    const deletedIds = Array.from(deletedSet).slice(-60);
    const merged = mergeCloudPresetLists(
      presets,
      remote && !remote._fetchError && Array.isArray(remote?.presets) ? remote.presets : [],
      { includeDefaultDiy, scopeKey, deletedIds }
    );
    const saveRes = await saveOverlayRoomToDb(profilesRoom, { deletedIds }, merged);
    if (!saveRes.ok) return saveRes;
    return { ...saveRes, presets: merged, deletedIds };
  } catch (err) {
    return { ok: false, error: err?.message || 'Ralat sync profile awan' };
  }
}

export function buildPhoneStudioUrl(roomId, baseOrigin = PRODUCTION_ORIGIN) {
  const url = new URL('/overlay-studio', baseOrigin || window.location.origin);
  if (roomId) url.searchParams.set('room', roomId);
  return url.toString();
}

export function createAdminLinkToken() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function buildStandingsAdminUrl(
  roomId,
  baseOrigin = PRODUCTION_ORIGIN,
  adminToken = null,
  view = null
) {
  const url = new URL('/overlay-standings', baseOrigin || window.location.origin);
  if (roomId) url.searchParams.set('room', roomId);
  if (adminToken) url.searchParams.set('token', adminToken);
  if (view === 'ocr' || view === 'manager') url.searchParams.set('view', view);
  return url.toString();
}

export function buildCasterMonitorUrl(roomId, baseOrigin = PRODUCTION_ORIGIN) {
  const url = new URL('/overlay-caster', baseOrigin || window.location.origin);
  if (roomId) url.searchParams.set('room', roomId);
  return url.toString();
}

function buildCfWsUrl(roomId) {
  if (!CF_REALTIME_URL || !roomId) return null;
  try {
    const base = /^wss?:\/\//i.test(CF_REALTIME_URL)
      ? CF_REALTIME_URL
      : /^https?:\/\//i.test(CF_REALTIME_URL)
        ? CF_REALTIME_URL.replace(/^http/i, 'ws')
        : `wss://${CF_REALTIME_URL}`;
    const url = new URL(base);
    url.pathname = '/ws';
    url.searchParams.set('room', roomId);
    return url.toString();
  } catch {
    return null;
  }
}

function createWebSocketSyncChannel(
  wsUrl,
  onMessage,
  onSubscribed,
  { isCloudflare = false, isLocal = false } = {}
) {
  if (!wsUrl || typeof WebSocket === 'undefined') return null;

  let ws = null;
  let disposed = false;
  let retryAttempt = 0;
  let retryTimer = null;
  let pingTimer = null;

  const clearTimers = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const connect = () => {
    if (disposed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    channel.state = 'connecting';
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      channel.state = 'errored';
      return;
    }

    ws.onopen = () => {
      if (disposed) {
        ws.close();
        return;
      }
      channel.state = 'joined';
      retryAttempt = 0;
      clearTimers();
      pingTimer = setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) {
          try {
            ws.send('{"type":"PING"}');
          } catch {
            // Ignore transient ping error
          }
        }
      }, 18000);
      onSubscribed?.(channel);
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string' || !ev.data || ev.data === '{"type":"PONG"}') return;
      try {
        const parsed = JSON.parse(ev.data);
        const msg = parsed?.payload && parsed?.event === 'overlay-sync' ? parsed.payload : parsed;
        if (msg && typeof msg === 'object' && msg.type && msg.type !== 'PONG') {
          onMessage?.(msg);
        }
      } catch {
        // Ignore malformed socket message
      }
    };

    ws.onerror = () => {
      if (!disposed) channel.state = 'errored';
    };

    ws.onclose = () => {
      clearTimers();
      if (disposed) {
        channel.state = 'closed';
        return;
      }
      channel.state = 'closed';
      const delayMs = Math.min(isLocal ? 2000 : 3000, 500 * Math.pow(2, retryAttempt));
      retryAttempt = Math.min(4, retryAttempt + 1);
      retryTimer = setTimeout(connect, delayMs);
    };
  };

  const channel = {
    state: 'connecting',
    isCloudflare,
    isLocal,
    subscribe() {
      if (!disposed) connect();
      return channel;
    },
    send(packet) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      const body =
        packet?.event === 'overlay-sync' && packet?.payload ? packet.payload : packet;
      const serialized = JSON.stringify(body);
      // Cloudflare Durable Object worker ceiling is 262,144 bytes; return false above 240 KiB so caller
      // immediately falls back to slim STANDINGS_SYNC_PATCH instead of Cloudflare silently dropping the packet.
      const maxBytes = isCloudflare ? 240000 : 512000;
      if (serialized.length > maxBytes) return false;
      ws.send(serialized);
      return true;
    },
    unsubscribe() {
      disposed = true;
      channel.state = 'closed';
      clearTimers();
      if (ws) {
        try {
          ws.close(1000, 'Unsubscribed');
        } catch {
          // Ignore close error
        }
        ws = null;
      }
    },
  };

  connect();
  return channel;
}

function createHybridSyncChannel(roomId, onMessage, onSubscribed) {
  let localCh = null;
  let cfCh = null;
  const syncState = () => {
    channel.state =
      localCh?.state === 'joined' || cfCh?.state === 'joined'
        ? 'joined'
        : localCh?.state === 'connecting' || cfCh?.state === 'connecting'
          ? 'connecting'
          : 'closed';
  };
  const channel = {
    state: 'connecting',
    isCloudflare: true,
    isHybrid: true,
    subscribe() {
      localCh?.subscribe();
      cfCh?.subscribe();
      return channel;
    },
    send(packet) {
      const okLocal = localCh ? localCh.send(packet) : false;
      const okCf = cfCh ? cfCh.send(packet) : false;
      if (cfCh && !okCf && cfCh.state !== 'connecting') {
        cfCh.subscribe();
      }
      syncState();
      // In Remote/Hybrid mode, report Cloudflare delivery truth (not localhost alone) so DB fast-fallback & reconnect trigger immediately for remote OBS/Caster (Salad).
      return cfCh ? okCf : okLocal;
    },
    unsubscribe() {
      localCh?.unsubscribe();
      cfCh?.unsubscribe();
      channel.state = 'closed';
    },
  };

  const localUrl = buildLocalWsUrl(roomId);
  const cfUrl = buildCfWsUrl(roomId);

  localCh = localUrl
    ? createWebSocketSyncChannel(
        localUrl,
        (msg) => {
          onMessage?.(msg);
          cfCh?.send(msg);
        },
        () => {
          syncState();
          onSubscribed?.(channel);
        },
        { isLocal: true }
      )
    : null;

  cfCh = cfUrl
    ? createWebSocketSyncChannel(
        cfUrl,
        (msg) => {
          onMessage?.(msg);
          localCh?.send(msg);
        },
        () => {
          syncState();
          onSubscribed?.(channel);
        },
        { isCloudflare: true }
      )
    : null;

  return localCh || cfCh ? channel : null;
}

export function createRemoteSyncChannel(
  roomId,
  onMessage,
  onSubscribed,
  { includePresets = true, syncMode = null, cloudOnly = false } = {}
) {
  if (!roomId) return null;

  const effectiveMode = cloudOnly ? 'remote' : syncMode || getOverlaySyncMode();
  if (effectiveMode === 'local') {
    const localUrl = buildLocalWsUrl(roomId);
    if (localUrl) {
      return createWebSocketSyncChannel(localUrl, onMessage, onSubscribed, { isLocal: true });
    }
  }

  if (!cloudOnly && isDesktopOverlayApp()) {
    const hybrid = createHybridSyncChannel(roomId, onMessage, onSubscribed);
    if (hybrid) return hybrid;
  }

  if (CF_REALTIME_URL) {
    const cfChannel = createWebSocketSyncChannel(buildCfWsUrl(roomId), onMessage, onSubscribed, {
      isCloudflare: true,
    });
    if (cfChannel) return cfChannel;
  }

  if (!supabase) return null;
  const channel = supabase.channel(`overlay-live-${roomId}`, {
    config: { broadcast: { self: false } },
  });
  channel.on('broadcast', { event: 'overlay-sync' }, ({ payload }) => {
    if (payload) onMessage?.(payload);
  });

  // Subscribe to DB changes only for account profile lists (not high-frequency match score clicks)
  if (includePresets) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'overlay_rooms',
        filter: `room_id=eq.${roomId}`,
      },
      async (pgPayload) => {
        const nextRow = pgPayload?.new;
        let nextConfig = nextRow?.config;
        let nextPresets = nextRow?.presets;
        if (!nextConfig && !Array.isArray(nextPresets)) {
          const fresh = await fetchOverlayRoomFromDb(roomId, { includePresets: true });
          nextConfig = fresh?.config;
          nextPresets = fresh?.presets;
        }
        if ((nextConfig && nextConfig.sponsors) || Array.isArray(nextPresets)) {
          onMessage?.({
            type: 'CONFIG_UPDATE',
            payload: nextConfig?.sponsors ? nextConfig : undefined,
            deletedIds: Array.isArray(nextConfig?.deletedIds) ? nextConfig.deletedIds : undefined,
            presets: Array.isArray(nextPresets) ? nextPresets : undefined,
            source: 'db',
            timestamp: Date.now(),
          });
        }
      }
    );
  }

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      onSubscribed?.(channel);
    }
  });
  return channel;
}

export function sendRemoteSyncMessage(remoteChannel, msg) {
  if (!remoteChannel || !msg) return false;
  if (remoteChannel.state && remoteChannel.state !== 'joined') {
    return false;
  }
  try {
    if (remoteChannel.isCloudflare || remoteChannel.isLocal) {
      return remoteChannel.send(msg);
    }
    if (msg.type === 'CONFIG_UPDATE' && msg.payload) {
      // Skip ephemeral broadcast when payload exceeds safe size;
      // DB persistence / standings patch delivers oversized configs reliably.
      if (JSON.stringify(msg.payload).length > 120000) {
        return false;
      }
    }
    remoteChannel.send({
      type: 'broadcast',
      event: 'overlay-sync',
      payload: msg,
    });
    return true;
  } catch {
    return false;
  }
}

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function keepTransportUrl(url, maxInlineLen) {
  if (!url) return null;
  const s = String(url);
  if (s.startsWith('blob:')) return null;
  if (!s.startsWith('data:')) return url;
  return s.length <= maxInlineLen ? url : null;
}

export function buildCompactConfigForTransport(config, maxInlineLen = 4000) {
  return {
    ...config,
    scenes: (config.scenes || []).map((sc) => ({
      ...sc,
      imageDataUrl: sc.imageDataUrl === null ? null : keepTransportUrl(sc.imageDataUrl, maxInlineLen),
      sources: Array.isArray(sc.sources)
        ? sc.sources.map((src) => ({
            ...src,
            ...(src?.dataUrl ? { dataUrl: keepTransportUrl(src.dataUrl, maxInlineLen) } : {}),
            ...(src?.videoUrl ? { videoUrl: keepTransportUrl(src.videoUrl, maxInlineLen) } : {}),
          }))
        : [],
    })),
    sponsors: (config.sponsors || []).map((s) => ({
      ...s,
      logoDataUrl: keepTransportUrl(s.logoDataUrl, maxInlineLen),
    })),
    stinger: {
      ...config.stinger,
      emblemDataUrl:
        keepTransportUrl(config.stinger?.emblemDataUrl, maxInlineLen) ||
        PRESETS.tournament.stinger.emblemDataUrl,
    },
  };
}

async function hashBlobKey(blobOrFile) {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof blobOrFile?.arrayBuffer === 'function') {
      const buf = await blobOrFile.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .slice(0, 10)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback to timestamp key when subtle crypto is unavailable
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function uploadAssetToStorage(folder, fileOrBlob, ext, contentType, roomId = 'shared', requireAuth = true) {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.user) {
    if (requireAuth) {
      const err = new Error(
        'Log masuk ScrimHub dulu untuk simpan video ke awan OBS (atau tampal URL .mp4 terus).'
      );
      err.code = 'AUTH_REQUIRED';
      throw err;
    }
    return null;
  }

  const safeRoom = String(roomId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'shared';
  const fileKey = await hashBlobKey(fileOrBlob);
  const keyName = `${safeRoom}/${fileKey}`;

  return uploadHybridMedia({
    fileOrBlob,
    folder,
    ext,
    contentType,
    keyName,
    accessToken: sessionData.session.access_token,
    supabasePath: `${folder}/${keyName}.${ext}`,
  });
}

/**
 * Upload an optimized image dataUrl to Supabase Storage ('scrim-assets') when signed in
 * so JSONB config stays tiny; falls back cleanly to the inline dataUrl if offline/guest.
 */
export async function persistOverlayImageUrl(dataUrl, roomId = 'shared') {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return dataUrl;
  }
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const mime = blob.type || 'image/webp';
    const ext = mime.includes('png') ? 'png' : mime.includes('svg') ? 'svg' : 'webp';
    const publicUrl = await uploadAssetToStorage('overlay-images', blob, ext, mime, roomId, false);
    return publicUrl || dataUrl;
  } catch {
    return dataUrl;
  }
}

/** Convert a small cropped File/Blob into a base64 Data URL fallback when unauthenticated. */
function blobToDataUrl(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca fail logo pasukan.'));
    reader.readAsDataURL(fileOrBlob);
  });
}

/** Upload a cropped team logo File/Blob to R2/Storage, falling back to guest upload / compact Data URL on Link Admin. */
export async function uploadTeamLogoToStorage(fileOrBlob, roomId = 'shared') {
  if (!fileOrBlob) throw new Error('Tiada fail logo dipilih.');
  const contentType = fileOrBlob.type || 'image/png';
  const ext = contentType.includes('webp')
    ? 'webp'
    : contentType.includes('jpeg') || contentType.includes('jpg')
    ? 'jpg'
    : 'png';
  try {
    const url = await uploadAssetToStorage('team-logos', fileOrBlob, ext, contentType, roomId, false);
    if (url) return url;
    const safeRoom = String(roomId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'shared';
    const fileKey = await hashBlobKey(fileOrBlob);
    const keyName = `${safeRoom}/${fileKey}`;
    const guestUrl = await uploadHybridMedia({
      fileOrBlob,
      folder: 'team-logos',
      ext,
      contentType,
      keyName,
      accessToken: null,
      supabasePath: `team-logos/${keyName}.${ext}`,
    });
    if (guestUrl) return guestUrl;
  } catch {
    // Fall through to compact inline Data URL when unauthenticated / bucket RLS blocks anon upload
  }
  if ((fileOrBlob.size || 0) <= 350 * 1024) {
    return blobToDataUrl(fileOrBlob);
  }
  throw new Error('Logo terlalu besar (>350KB) untuk dimuat naik tanpa log masuk.');
}

/** Upload a player portrait cutout (WebP/PNG) to R2/Storage (`player-cutouts` folder) so DB/WS only stores a tiny URL. */
export async function uploadPlayerCutoutToStorage(fileOrBlob, roomId = 'shared') {
  if (!fileOrBlob) throw new Error('Tiada fail gambar player dipilih.');
  const contentType = fileOrBlob.type || 'image/webp';
  const ext = contentType.includes('png') ? 'png' : contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : 'webp';
  const url = await uploadAssetToStorage('player-cutouts', fileOrBlob, ext, contentType, roomId, false);
  if (url) return url;
  const safeRoom = String(roomId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'shared';
  const fileKey = await hashBlobKey(fileOrBlob);
  const keyName = `${safeRoom}/${fileKey}`;
  const guestUrl = await uploadHybridMedia({
    fileOrBlob,
    folder: 'player-cutouts',
    ext,
    contentType,
    keyName,
    accessToken: null,
    supabasePath: `player-cutouts/${keyName}.${ext}`,
  });
  if (guestUrl) return guestUrl;
  throw new Error('Gagal muat naik cutout ke storan awan (R2/Supabase).');
}

const TEAM_DIR_STORAGE_KEY = 'scrimhub:team-directory:v1';

export function normalizeTeamDirName(rawName) {
  return String(rawName || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .slice(0, 32);
}

export function normalizeTeamDirKey(rawName) {
  return normalizeTeamDirName(rawName).replace(/[^A-Z0-9]/g, '');
}

export function getAccountTeamDirectoryRoomId(ownerUserId = null, ownerEmail = null) {
  if (isMasterOverlayOwner(ownerEmail)) return 'scrimhub_team_directory';
  const uid = cleanUserScope(ownerUserId);
  return uid ? `tdir_${uid}` : null;
}

function getTeamDirectoryStorageKey(ownerUserId = null, ownerEmail = null) {
  if (isMasterOverlayOwner(ownerEmail)) return `${TEAM_DIR_STORAGE_KEY}:master`;
  const uid = cleanUserScope(ownerUserId);
  return uid ? `${TEAM_DIR_STORAGE_KEY}:u:${uid}` : `${TEAM_DIR_STORAGE_KEY}:guest`;
}

export function sanitizeTeamDirectoryList(list) {
  if (!Array.isArray(list)) return [];
  const byKey = new Map();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const teamName = normalizeTeamDirName(item.teamName || item.name);
    const compactKey = normalizeTeamDirKey(teamName);
    if (!teamName || !compactKey) continue;
    const teamTag = String(item.teamTag || item.tag || '')
      .trim()
      .toUpperCase()
      .slice(0, 12);
    const logoUrl = String(item.logoUrl || item.logo_url || '').trim();
    const players = String(item.players || '').trim().slice(0, 160);
    const playerPhotos = normalizePlayerPhotos(item.playerPhotos);
    const updatedAt = Number(item.updatedAt) || Date.now();
    const prev = byKey.get(compactKey);
    if (!prev || updatedAt >= prev.updatedAt) {
      byKey.set(compactKey, {
        key: compactKey,
        teamName,
        teamTag: teamTag || prev?.teamTag || '',
        logoUrl: logoUrl || prev?.logoUrl || '',
        players: players || prev?.players || '',
        ...(playerPhotos.length > 0
          ? { playerPhotos }
          : prev?.playerPhotos?.length
          ? { playerPhotos: prev.playerPhotos }
          : {}),
        updatedAt,
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.teamName.localeCompare(b.teamName));
}

export function loadLocalTeamDirectory(ownerUserId = null, ownerEmail = null) {
  try {
    const raw = localStorage.getItem(getTeamDirectoryStorageKey(ownerUserId, ownerEmail));
    return raw ? sanitizeTeamDirectoryList(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveLocalTeamDirectory(entries, ownerUserId = null, ownerEmail = null) {
  const clean = sanitizeTeamDirectoryList(entries);
  try {
    localStorage.setItem(getTeamDirectoryStorageKey(ownerUserId, ownerEmail), JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function lookupTeamDirectoryEntry(entries, rawName) {
  const upperName = normalizeTeamDirName(rawName);
  const compactKey = normalizeTeamDirKey(upperName);
  if (!upperName || !compactKey || !Array.isArray(entries) || entries.length === 0) return null;
  const exact = entries.find((e) => e.teamName === upperName);
  if (exact) return exact;
  return entries.find((e) => e.key === compactKey) || null;
}

export function mergeTeamDirectoryEntries(existingList, incomingRows, { overwriteEmpty = false } = {}) {
  const byKey = new Map();
  for (const item of sanitizeTeamDirectoryList(existingList)) {
    byKey.set(item.key, item);
  }
  let changed = false;
  for (const row of Array.isArray(incomingRows) ? incomingRows : []) {
    const teamName = normalizeTeamDirName(row?.teamName || row?.name);
    const key = normalizeTeamDirKey(teamName);
    if (!teamName || !key) continue;
    const nextTag = String(row?.teamTag || row?.tag || '')
      .trim()
      .toUpperCase()
      .slice(0, 12);
    const nextLogo = String(row?.logoUrl || row?.logo_url || '').trim();
    const nextPlayers = Array.isArray(row?.players)
      ? row.players.map((p) => String(p || '').trim()).filter(Boolean).join(', ').slice(0, 160)
      : String(row?.players || '').trim().slice(0, 160);
    const nextPhotos = normalizePlayerPhotos(row?.playerPhotos);
    const hasExplicitPhotosKey = row && typeof row === 'object' && 'playerPhotos' in row;
    if (!nextTag && !nextLogo && !nextPlayers && nextPhotos.length === 0 && !overwriteEmpty) continue;
    const prev = byKey.get(key);
    const finalPhotos =
      nextPhotos.length > 0
        ? nextPhotos
        : hasExplicitPhotosKey && overwriteEmpty
        ? []
        : prev?.playerPhotos || [];
    const merged = {
      key,
      teamName,
      teamTag: nextTag || (overwriteEmpty ? '' : prev?.teamTag || ''),
      logoUrl: nextLogo || (overwriteEmpty ? '' : prev?.logoUrl || ''),
      players: nextPlayers || (overwriteEmpty ? '' : prev?.players || ''),
      ...(finalPhotos.length > 0 ? { playerPhotos: finalPhotos } : {}),
      updatedAt: Date.now(),
    };
    const prevPhotosJson = JSON.stringify(prev?.playerPhotos || []);
    const nextPhotosJson = JSON.stringify(finalPhotos);
    if (
      !prev ||
      prev.teamName !== merged.teamName ||
      prev.teamTag !== merged.teamTag ||
      prev.logoUrl !== merged.logoUrl ||
      prev.players !== merged.players ||
      prevPhotosJson !== nextPhotosJson
    ) {
      byKey.set(key, merged);
      changed = true;
    }
  }
  return {
    list: Array.from(byKey.values()).sort((a, b) => a.teamName.localeCompare(b.teamName)),
    changed,
  };
}

export async function fetchCloudTeamDirectory(ownerUserId = null, ownerEmail = null) {
  const local = loadLocalTeamDirectory(ownerUserId, ownerEmail);
  const dirRoom = getAccountTeamDirectoryRoomId(ownerUserId, ownerEmail);
  if (!dirRoom || !supabase) return local;
  try {
    const row = await fetchOverlayRoomFromDb(dirRoom, { includePresets: false });
    const cloudEntries = Array.isArray(row?.config?.entries)
      ? sanitizeTeamDirectoryList(row.config.entries)
      : [];
    if (cloudEntries.length === 0) return local;
    const { list: merged } = mergeTeamDirectoryEntries(local, cloudEntries);
    saveLocalTeamDirectory(merged, ownerUserId, ownerEmail);
    return merged;
  } catch {
    return local;
  }
}

export async function saveCloudTeamDirectory(entries, ownerUserId = null, ownerEmail = null) {
  const clean = saveLocalTeamDirectory(entries, ownerUserId, ownerEmail);
  const dirRoom = getAccountTeamDirectoryRoomId(ownerUserId, ownerEmail);
  if (!dirRoom || !supabase) return { ok: true, localOnly: true, entries: clean };
  const res = await saveOverlayRoomToDb(dirRoom, {
    kind: 'team_directory_v1',
    entries: clean,
    savedAt: Date.now(),
  });
  return { ...res, entries: clean };
}

/** Downscale & upload a custom Final Result poster background photo to R2/Storage. */
export async function uploadPosterBgToStorage(file, roomId = 'shared') {
  if (!file) throw new Error('Tiada fail gambar background dipilih.');
  if (!String(file.type || '').startsWith('image/')) {
    throw new Error('Fail mestilah format gambar (PNG, JPG, WebP).');
  }
  let uploadBlob = file;
  try {
    const bmp = await createImageBitmap(file);
    const maxW = 1638;
    const maxH = 2048;
    const ratio = Math.min(1, maxW / Math.max(1, bmp.width), maxH / Math.max(1, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * ratio));
    const h = Math.max(1, Math.round(bmp.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(bmp, 0, 0, w, h);
      const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
      if (outBlob && outBlob.size > 0) uploadBlob = outBlob;
    }
    bmp.close?.();
  } catch {
    // Fallback to raw file if createImageBitmap is unsupported
  }

  const contentType = uploadBlob.type || 'image/webp';
  const ext = contentType.includes('png') ? 'png' : contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : 'webp';
  try {
    const url = await uploadAssetToStorage('poster-bgs', uploadBlob, ext, contentType, roomId, false);
    if (url) return url;
  } catch {
    // Fall through to compact inline Data URL
  }
  if ((uploadBlob.size || 0) <= 450 * 1024) {
    return blobToDataUrl(uploadBlob);
  }
  throw new Error('Gagal memuat naik background. Pastikan anda sudah log masuk.');
}

/**
 * Upload an MP4/WebM overlay background video to public Supabase Storage ('scrim-assets')
 * so both Studio and OBS Browser Source stream it without exceeding DB/localStorage limits.
 */
export async function uploadOverlayVideoToStorage(file, roomId = 'shared') {
  if (!file) throw new Error('Tiada fail video dipilih.');
  const extMatch = String(file.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : file.type === 'video/webm' ? 'webm' : 'mp4';
  if (ext !== 'mp4' && ext !== 'webm') {
    throw new Error('Format video mestilah .MP4 atau .WebM.');
  }
  const sizeMb = file.size / (1024 * 1024);
  if (sizeMb > 45) {
    throw new Error('Saiz fail video melebihi had 45MB. Sila kecilkan atau guna pautan URL terus.');
  }

  const contentType = file.type || (ext === 'webm' ? 'video/webm' : 'video/mp4');
  const url = await uploadAssetToStorage('overlay-videos', file, ext, contentType, roomId, true);
  return { url, localOnly: false };
}

/** Upload a custom .ttf/.otf/.woff/.woff2 font file to R2/Storage for Side Ranking HUD. */
export async function uploadOverlayFontToStorage(file, roomId = 'shared') {
  if (!file) throw new Error('Tiada fail font dipilih.');
  const extMatch = String(file.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  if (!['ttf', 'otf', 'woff', 'woff2'].includes(ext)) {
    throw new Error('Format font mestilah .TTF, .OTF, .WOFF atau .WOFF2.');
  }
  const sizeMb = file.size / (1024 * 1024);
  if (sizeMb > 10) {
    throw new Error('Saiz fail font melebihi had 10MB.');
  }
  const mimeMap = {
    ttf: 'font/ttf',
    otf: 'font/otf',
    woff: 'font/woff',
    woff2: 'font/woff2',
  };
  const url = await uploadAssetToStorage('overlay-fonts', file, ext, mimeMap[ext], roomId, true);
  if (!url) throw new Error('Gagal memuat naik fail font.');
  return url;
}

export function buildObsUrl(
  config,
  layer = 'all',
  baseOrigin = PRODUCTION_ORIGIN,
  sceneId = null,
  roomId = null,
  forceLocal = null
) {
  const url = new URL('/overlay-studio', baseOrigin || window.location.origin);
  url.searchParams.set('obs', '1');
  url.searchParams.set('layer', layer);
  url.searchParams.set('preset', config.presetMode || 'tournament');
  if (sceneId) url.searchParams.set('scene', sceneId);
  if (roomId) url.searchParams.set('room', roomId);
  const useLocal = forceLocal === null ? getOverlaySyncMode() === 'local' : Boolean(forceLocal);
  if (useLocal) url.searchParams.set('local', '1');

  try {
    let encoded = toBase64Url(JSON.stringify(buildCompactConfigForTransport(config, 7500)));
    if (encoded.length >= 15000) {
      encoded = toBase64Url(JSON.stringify(buildCompactConfigForTransport(config, 0)));
    }
    if (encoded.length < 16000) {
      url.searchParams.set('cfg', encoded);
    }
  } catch {
    // Keep clean preset params
  }
  return url.toString();
}

export function parseObsRouteParams() {
  const params = new URLSearchParams(window.location.search);
  const isObs = params.get('obs') === '1';
  const rawLayer = params.get('layer');
  const layer =
    rawLayer === 'loop' ||
    rawLayer === 'stinger' ||
    rawLayer === 'logo-only' ||
    rawLayer === 'corner' ||
    rawLayer === 'ticker' ||
    rawLayer === 'podium' ||
    rawLayer === 'scene' ||
    rawLayer === 'all'
      ? rawLayer
      : 'all';

  const sceneParam = params.get('scene') || '';
  const roomParam = params.get('room') || '';
  const tokenParam = params.get('token') || '';
  const isLocal = params.get('local') === '1';
  const isDesktop = isDesktopOverlayApp();

  const cfgParam = params.get('cfg');
  if (cfgParam) {
    try {
      const parsed = JSON.parse(fromBase64Url(cfgParam));
      if (parsed && parsed.sponsors && parsed.loop && parsed.stinger) {
        const normalized = normalizeOverlayConfig(parsed);
        if (sceneParam && normalized.scenes.some((s) => s.id === sceneParam)) {
          normalized.activeSceneId = sceneParam;
        }
        return {
          isObs,
          layer,
          lockedSceneId: sceneParam || null,
          roomId: roomParam || null,
          adminToken: tokenParam || null,
          isLocal,
          isDesktop,
          initialConfig: normalized,
        };
      }
    } catch {
      // Fallback below
    }
  }

  const presetParam = params.get('preset');
  if (isObs && (presetParam === 'tournament' || presetParam === 'streamer' || presetParam === 'logo-only')) {
    const stored = loadStoredConfig();
    const resolved =
      stored.presetMode === presetParam ? stored : structuredClone(PRESETS[presetParam]);
    if (sceneParam && resolved.scenes.some((s) => s.id === sceneParam)) {
      resolved.activeSceneId = sceneParam;
    }
    return {
      isObs,
      layer,
      lockedSceneId: sceneParam || null,
      roomId: roomParam || null,
      adminToken: tokenParam || null,
      isLocal,
      isDesktop,
      initialConfig: resolved,
    };
  }

  const fallback = loadStoredConfig();
  if (sceneParam && fallback.scenes.some((s) => s.id === sceneParam)) {
    fallback.activeSceneId = sceneParam;
  }
  return {
    isObs,
    layer,
    lockedSceneId: isObs && sceneParam ? sceneParam : null,
    roomId: roomParam || null,
    adminToken: tokenParam || null,
    isLocal,
    isDesktop,
    initialConfig: fallback,
  };
}
