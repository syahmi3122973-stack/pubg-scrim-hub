import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Film,
  FolderArchive,
  Grid3X3,
  ImagePlus,
  Layers,
  Link2,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  Tv,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import OverlayStage from './OverlayStage';
import {
  ELEMENT_BOXES,
  fileToOptimizedDataUrl,
} from './overlayEngine';
import {
  PRESETS,
  SCENE_KIND_OPTIONS,
  createDefaultSceneLoop,
  defaultStartingSoonImage,
  diyStingerLogo,
  getPlacementPoints,
  normalizeOverlayConfig,
  resolveConfigForScene,
} from './presets';
import {
  buildClientPackZip,
  generateStandaloneHtml,
  inlineConfigAssets,
} from './standaloneHtml';
import {
  OVERLAY_STORAGE_KEY,
  PRODUCTION_ORIGIN,
  buildObsUrl,
  createRemoteSyncChannel,
  createSyncChannel,
  getOrCreateSyncRoomId,
  parseObsRouteParams,
  postSyncMessage,
  saveStoredConfig,
  sendRemoteSyncMessage,
} from './sync';
import { exportOverlayWebm, getSupportedWebmMimeType } from './webmExporter';

const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : null;

const TABS = [
  { id: 'properties', label: 'Properties', Icon: Sliders },
  { id: 'standings', label: 'Standings', Icon: Trophy },
  { id: 'sponsors', label: 'Sponsors', Icon: Layers },
  { id: 'obs', label: 'Stinger & OBS', Icon: Film },
];

const STINGER_STYLES = [
  {
    value: 'matrix-wipe',
    name: 'Matrix Grid Wipe',
    desc: 'Panel obsidian dengan grid ScrimHub & pinggir Electric Lime',
  },
  {
    value: 'volt-slash',
    name: 'Volt Lime Slash',
    desc: 'Potongan bilah diagonal pantas Electric Lime merentasi skrin',
  },
  {
    value: 'radar-pulse',
    name: 'Radar Pulse Iris',
    desc: 'Gelombang bulatan taktikal obsidian & iris reveal',
  },
  {
    value: 'standings-shutter',
    name: 'Standings Shutter',
    desc: '8 jalur mendatar gaya jadual standings menutup & membuka skrin',
  },
];

const CORNERS = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
];

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export default function OverlayMotionStudioView() {
  const route = useMemo(() => parseObsRouteParams(), []);
  const roomId = useMemo(() => route.roomId || getOrCreateSyncRoomId(), [route.roomId]);
  const [config, setConfig] = useState(route.initialConfig);
  const [activeTab, setActiveTab] = useState('properties');
  const [inspectorFocus, setInspectorFocus] = useState('source');
  const [backdrop, setBackdrop] = useState('erangel');
  const [customBackdropUrl, setCustomBackdropUrl] = useState(null);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [showSceneOverlay, setShowSceneOverlay] = useState(true);
  const [selectedLayerKey, setSelectedLayerKey] = useState('logo');
  const [editingSponsorImgId, setEditingSponsorImgId] = useState(null);
  const [loopPaused, setLoopPaused] = useState(false);
  const [stingerRunKey, setStingerRunKey] = useState(0);
  const [stingerActive, setStingerActive] = useState(false);
  const [activeSponsorIdx, setActiveSponsorIdx] = useState(0);
  const [copiedTopUrl, setCopiedTopUrl] = useState(false);
  const [copiedSceneId, setCopiedSceneId] = useState(null);

  // Scene switcher local states
  const [addingScene, setAddingScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [newSceneKind, setNewSceneKind] = useState('custom');

  // Sponsor panel local states
  const [dragOverId, setDragOverId] = useState(null);
  const [uploadError, setUploadError] = useState(null);

  // Export panel local states
  const [obsLayer, setObsLayer] = useState('all');
  const [obsOrigin, setObsOrigin] = useState(PRODUCTION_ORIGIN);
  const [copiedObsUrl, setCopiedObsUrl] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [loopExportSec, setLoopExportSec] = useState(() => {
    const count = Math.max(1, route.initialConfig.sponsors.filter((s) => s.active).length);
    return Math.min(40, Math.round(route.initialConfig.loop.cornerDurationSec * count));
  });
  const [exportState, setExportState] = useState({
    running: false,
    target: null,
    progress: 0,
    error: null,
    lastFile: null,
  });

  const channelRef = useRef(null);
  const remoteChannelRef = useRef(null);
  const remoteTimerRef = useRef(null);
  const latestConfigRef = useRef(config);
  const tabRefs = useRef([]);
  const abortRef = useRef(null);

  useEffect(() => {
    latestConfigRef.current = config;
  }, [config]);

  useEffect(() => {
    if (!route.isObs) return undefined;
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [route.isObs]);

  useEffect(() => {
    if (!route.isObs || !CURRENT_BUILD_ID) return undefined;
    let active = true;
    const checkVersion = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.buildId && data.buildId !== CURRENT_BUILD_ID) {
          window.location.reload();
        }
      } catch {
        // Ignore network check glitches
      }
    };
    const timer = setInterval(checkVersion, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [route.isObs]);

  useEffect(() => {
    const applyIncomingMsg = (msg) => {
      if (!msg || !msg.type) return;
      if (
        route.isObs &&
        msg.buildId &&
        CURRENT_BUILD_ID &&
        msg.buildId !== CURRENT_BUILD_ID
      ) {
        window.location.reload();
        return;
      }
      if (msg.type === 'REQUEST_STATE' && !route.isObs) {
        const syncMsg = {
          type: 'CONFIG_UPDATE',
          payload: latestConfigRef.current,
          buildId: CURRENT_BUILD_ID,
          timestamp: Date.now(),
        };
        postSyncMessage(channelRef.current, syncMsg);
        sendRemoteSyncMessage(remoteChannelRef.current, syncMsg);
        return;
      }
      if (msg.type === 'CONFIG_UPDATE' && msg.payload && msg.payload.sponsors) {
        const normalized = normalizeOverlayConfig(msg.payload);
        if (route.isObs && route.lockedSceneId) {
          normalized.activeSceneId = route.lockedSceneId;
        }
        latestConfigRef.current = normalized;
        setConfig(normalized);
      } else if (msg.type === 'TRIGGER_STINGER') {
        setStingerRunKey((k) => k + 1);
      } else if (
        msg.type === 'TOGGLE_LOOP' &&
        msg.payload &&
        typeof msg.payload.paused === 'boolean'
      ) {
        setLoopPaused(msg.payload.paused);
      }
    };

    const channel = createSyncChannel();
    channelRef.current = channel;
    const handleMsg = (ev) => applyIncomingMsg(ev.data);
    channel?.addEventListener('message', handleMsg);
    if (route.isObs) {
      postSyncMessage(channel, { type: 'REQUEST_STATE', timestamp: Date.now() });
    } else {
      postSyncMessage(channel, {
        type: 'CONFIG_UPDATE',
        payload: latestConfigRef.current,
        buildId: CURRENT_BUILD_ID,
        timestamp: Date.now(),
      });
    }

    const remoteChannel = createRemoteSyncChannel(roomId, applyIncomingMsg, (ch) => {
      if (route.isObs) {
        sendRemoteSyncMessage(ch, {
          type: 'REQUEST_STATE',
          timestamp: Date.now(),
        });
      } else {
        sendRemoteSyncMessage(ch, {
          type: 'CONFIG_UPDATE',
          payload: latestConfigRef.current,
          buildId: CURRENT_BUILD_ID,
          timestamp: Date.now(),
        });
      }
    });
    remoteChannelRef.current = remoteChannel;

    const handleStorage = (ev) => {
      if (ev.key === OVERLAY_STORAGE_KEY && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue);
          if (parsed?.sponsors) {
            const normalized = normalizeOverlayConfig(parsed);
            if (route.isObs && route.lockedSceneId) {
              normalized.activeSceneId = route.lockedSceneId;
            }
            latestConfigRef.current = normalized;
            setConfig(normalized);
          }
        } catch {
          // Ignore malformed storage payload
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      if (remoteTimerRef.current) clearTimeout(remoteTimerRef.current);
      channel?.removeEventListener('message', handleMsg);
      channel?.close();
      remoteChannel?.unsubscribe?.();
      window.removeEventListener('storage', handleStorage);
    };
  }, [roomId, route.isObs, route.lockedSceneId]);

  const updateConfig = useCallback((next, { immediateRemote = true } = {}) => {
    latestConfigRef.current = next;
    setConfig(next);
    saveStoredConfig(next);
    const msg = {
      type: 'CONFIG_UPDATE',
      payload: next,
      buildId: CURRENT_BUILD_ID,
      timestamp: Date.now(),
    };
    postSyncMessage(channelRef.current, msg);

    if (remoteTimerRef.current) {
      clearTimeout(remoteTimerRef.current);
      remoteTimerRef.current = null;
    }
    if (immediateRemote) {
      sendRemoteSyncMessage(remoteChannelRef.current, msg);
    } else {
      remoteTimerRef.current = setTimeout(() => {
        sendRemoteSyncMessage(remoteChannelRef.current, msg);
      }, 90);
    }
  }, []);

  const triggerStinger = useCallback(() => {
    setStingerRunKey((k) => k + 1);
    const msg = {
      type: 'TRIGGER_STINGER',
      timestamp: Date.now(),
    };
    postSyncMessage(channelRef.current, msg);
    sendRemoteSyncMessage(remoteChannelRef.current, msg);
  }, []);

  const toggleLoopPaused = useCallback(() => {
    setLoopPaused((prev) => {
      const next = !prev;
      const msg = {
        type: 'TOGGLE_LOOP',
        payload: { paused: next },
        timestamp: Date.now(),
      };
      postSyncMessage(channelRef.current, msg);
      sendRemoteSyncMessage(remoteChannelRef.current, msg);
      return next;
    });
  }, []);

  useEffect(() => {
    if (route.isObs) return undefined;
    const onKeyDown = (e) => {
      if (e.code !== 'Space') return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      triggerStinger();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [route.isObs, triggerStinger]);

  const obsUrl = useMemo(
    () => buildObsUrl(config, obsLayer, obsOrigin, config.activeSceneId, roomId),
    [config, obsLayer, obsOrigin, roomId]
  );
  const supportedMime = useMemo(() => getSupportedWebmMimeType(), []);
  const activeSceneConfig = useMemo(
    () => resolveConfigForScene(config, config.activeSceneId),
    [config]
  );

  // Pure OBS Browser Source view
  if (route.isObs) {
    return (
      <OverlayStage
        config={config}
        backdrop="alpha"
        showSafeZones={false}
        loopPaused={loopPaused}
        stingerRunKey={stingerRunKey}
        layer={route.layer}
        activeSceneId={route.lockedSceneId || config.activeSceneId}
        isObs
      />
    );
  }

  const activeSponsors = activeSceneConfig.sponsors.filter((s) => s.active);
  const currentSponsor = activeSponsors[activeSponsorIdx % Math.max(1, activeSponsors.length)];
  const cutPointMs = Math.round(config.stinger.durationMs * config.stinger.cutPointRatio);
  const activeSceneObj =
    (config.scenes || []).find((s) => s.id === config.activeSceneId) ||
    (config.scenes || [])[0] ||
    null;

  const switchPreset = (mode) => {
    updateConfig(normalizeOverlayConfig(structuredClone(PRESETS[mode])));
  };

  const updateActiveSceneLoop = (patch, opts = { immediateRemote: true }) => {
    const cur = latestConfigRef.current;
    const targetId = cur.activeSceneId || cur.scenes?.[0]?.id;
    const nextScenes = (cur.scenes || []).map((sc) => {
      if (sc.id !== targetId) return sc;
      const baseLoop = sc.loop || createDefaultSceneLoop(sc.id);
      return { ...sc, loop: { ...baseLoop, ...patch } };
    });
    updateConfig({ ...cur, scenes: nextScenes }, opts);
  };

  const updateActiveSceneSponsor = (sponsorId, patch, opts = { immediateRemote: true }) => {
    const cur = latestConfigRef.current;
    const targetId = cur.activeSceneId || cur.scenes?.[0]?.id;
    const nextScenes = (cur.scenes || []).map((sc) => {
      if (sc.id !== targetId) return sc;
      const prevMap = sc.sponsorTransforms || {};
      const prevTx = prevMap[sponsorId] || {};
      return {
        ...sc,
        sponsorTransforms: {
          ...prevMap,
          [sponsorId]: { ...prevTx, ...patch },
        },
      };
    });
    updateConfig({ ...cur, scenes: nextScenes }, opts);
  };

  const handleUpdateLogoTransform = (patch) => {
    updateActiveSceneLoop(patch, { immediateRemote: false });
  };

  const handleUpdateSponsorTransform = (sponsorId, patch) => {
    updateActiveSceneSponsor(sponsorId, patch, { immediateRemote: false });
  };

  const selectScene = (sceneId) => {
    setEditingSponsorImgId(null);
    updateConfig({ ...config, activeSceneId: sceneId });
  };

  const focusSceneProperties = (sceneId) => {
    setEditingSponsorImgId(null);
    if (sceneId && sceneId !== config.activeSceneId) {
      updateConfig({ ...config, activeSceneId: sceneId });
    }
    setInspectorFocus('scene');
    setActiveTab('properties');
  };

  const focusSourceForEdit = (layerKey, sponsorId = null) => {
    setSelectedLayerKey(layerKey);
    setEditingSponsorImgId(sponsorId);
    setInspectorFocus('source');
    setActiveTab('properties');
  };

  const handleStageSelectLayer = (layerKey) => {
    if (layerKey !== 'sponsor-img') {
      setSelectedLayerKey(layerKey);
    }
    setInspectorFocus('source');
    setActiveTab('properties');
  };

  const updateSceneProps = (sceneId, patch) => {
    updateConfig({
      ...config,
      scenes: (config.scenes || []).map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    });
  };

  const handleSceneImageUpload = async (sceneId, file) => {
    setUploadError(null);
    if (!file || !file.type.startsWith('image/')) {
      setUploadError('Fail imej scene mestilah PNG, WebP, atau JPG.');
      return;
    }
    try {
      const dataUrl = await fileToOptimizedDataUrl(file, 1600);
      updateSceneProps(sceneId, { imageDataUrl: dataUrl });
    } catch {
      setUploadError('Gagal membaca imej scene.');
    }
  };

  const handleCreateScene = (e) => {
    e.preventDefault();
    const trimmed = newSceneName.trim();
    if (!trimmed) return;
    const id = `scene-${Date.now()}`;
    const newScene = {
      id,
      name: trimmed.slice(0, 32),
      kind: newSceneKind || 'custom',
      subtitle: 'SIARAN LANGSUNG PUBG MOBILE',
      loop: createDefaultSceneLoop(id),
      sponsorTransforms: {},
      builtIn: false,
    };
    updateConfig({
      ...config,
      scenes: [...(config.scenes || []), newScene],
      activeSceneId: id,
    });
    setNewSceneName('');
    setNewSceneKind('custom');
    setAddingScene(false);
  };

  const removeCustomScene = (sceneId) => {
    const remaining = (config.scenes || []).filter((s) => s.id !== sceneId);
    if (remaining.length === 0) return;
    const nextActive =
      config.activeSceneId === sceneId ? remaining[0].id : config.activeSceneId;
    updateConfig({
      ...config,
      scenes: remaining,
      activeSceneId: nextActive,
    });
  };

  const updateStandingsRow = (rowId, patch, { immediateRemote = true } = {}) => {
    updateConfig(
      {
        ...config,
        standings: {
          ...config.standings,
          rows: (config.standings?.rows || []).map((row) =>
            row.id === rowId ? { ...row, ...patch } : row
          ),
        },
      },
      { immediateRemote }
    );
  };

  const addStandingsTeam = () => {
    const rows = config.standings?.rows || [];
    const nextNum = rows.length + 1;
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        rows: [
          ...rows,
          {
            id: `st-slot-${Date.now()}`,
            slot: nextNum,
            teamName: `TEAM ${nextNum}`,
            rank: '',
            kills: 0,
          },
        ],
      },
    });
  };

  const removeStandingsTeam = (rowId) => {
    const rows = config.standings?.rows || [];
    if (rows.length <= 1) return;
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        rows: rows.filter((r) => r.id !== rowId),
      },
    });
  };

  const resetStandingsScores = () => {
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        rows: (config.standings?.rows || []).map((r) => ({
          ...r,
          rank: '',
          kills: 0,
        })),
      },
    });
  };

  const handleCopySceneObsUrl = async (sceneId) => {
    try {
      const url = buildObsUrl(config, 'all', obsOrigin, sceneId, roomId);
      await navigator.clipboard.writeText(url);
      setCopiedSceneId(sceneId);
      setTimeout(() => setCopiedSceneId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyTopObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(
        buildObsUrl(config, 'all', obsOrigin, config.activeSceneId, roomId)
      );
      setCopiedTopUrl(true);
      setTimeout(() => setCopiedTopUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(obsUrl);
      setCopiedObsUrl(true);
      setTimeout(() => setCopiedObsUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    else return;
    e.preventDefault();
    setActiveTab(TABS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  // Sponsor handlers
  const updateSponsor = (id, patch) => {
    updateConfig({
      ...config,
      sponsors: config.sponsors.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const moveSponsor = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= config.sponsors.length) return;
    const copy = [...config.sponsors];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    updateConfig({ ...config, sponsors: copy });
  };

  const removeSponsor = (id) => {
    if (config.sponsors.length <= 1) return;
    updateConfig({ ...config, sponsors: config.sponsors.filter((s) => s.id !== id) });
  };

  const handleFileForSponsor = async (id, file) => {
    setUploadError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('Fail mestilah gambar PNG, SVG, atau WebP.');
      return;
    }
    try {
      const dataUrl = await fileToOptimizedDataUrl(file);
      updateSponsor(id, { logoDataUrl: dataUrl, isSample: false });
    } catch {
      setUploadError('Gagal membaca fail logo. Cuba format PNG/SVG lain.');
    }
  };

  const handleAddSponsor = async (file) => {
    setUploadError(null);
    const id = `sp-${Date.now()}`;
    let logoDataUrl = null;
    let name = `SPONSOR ${config.sponsors.length + 1}`;
    if (file) {
      if (!file.type.startsWith('image/')) {
        setUploadError('Fail mestilah gambar PNG, SVG, atau WebP.');
        return;
      }
      try {
        logoDataUrl = await fileToOptimizedDataUrl(file);
        name = file.name.replace(/\.[^.]+$/, '').slice(0, 20).toUpperCase();
      } catch {
        setUploadError('Gagal memproses fail logo.');
        return;
      }
    }

    const next = {
      id,
      name,
      tier: 'OFFICIAL PARTNER',
      tagline: 'SPONSORED SEGMENT',
      accentColor: '#D7FF00',
      logoDataUrl,
      monogram: name.slice(0, 2) || 'SP',
      active: true,
      isSample: !file,
    };
    updateConfig({ ...config, sponsors: [...config.sponsors, next] });
  };

  const handleEmblemUpload = async (file) => {
    if (!file.type.startsWith('image/')) return;
    const dataUrl = await fileToOptimizedDataUrl(file);
    updateConfig({ ...config, stinger: { ...config.stinger, emblemDataUrl: dataUrl } });
  };

  const handleCustomBackdropUpload = async (file) => {
    if (!file.type.startsWith('image/')) return;
    const dataUrl = await fileToOptimizedDataUrl(file, 1920);
    setCustomBackdropUrl(dataUrl);
    setBackdrop('custom');
  };

  // Client deliverable handlers
  const handleDownloadStandaloneHtml = async (target) => {
    const resolved = await inlineConfigAssets(config);
    const html = generateStandaloneHtml(resolved, target);
    const filenameMap = {
      'logo-only': '00-sponsor-logo-only.html',
      corner: '01-sponsor-corner-badge.html',
      ticker: '02-sponsor-ticker-bar.html',
      podium: '03-sponsor-podium-card.html',
      stinger: '04-stinger-transition.html',
    };
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerBlobDownload(blob, filenameMap[target]);
    setExportState((prev) => ({ ...prev, error: null, lastFile: filenameMap[target] }));
  };

  const handleDownloadClientZip = async () => {
    if (zipBusy) return;
    setZipBusy(true);
    try {
      const zipBlob = await buildClientPackZip(config);
      const filename = `scrimhub-overlay-client-pack-${config.presetMode}.zip`;
      triggerBlobDownload(zipBlob, filename);
      setExportState((prev) => ({ ...prev, error: null, lastFile: filename }));
    } catch (err) {
      setExportState((prev) => ({
        ...prev,
        error: err?.message || 'Gagal menjana fail ZIP.',
      }));
    } finally {
      setZipBusy(false);
    }
  };

  const handleExportWebm = async (target) => {
    if (exportState.running) return;
    const controller = new AbortController();
    abortRef.current = controller;

    const durationMs =
      target === 'stinger' ? config.stinger.durationMs : Math.max(2000, loopExportSec * 1000);

    setExportState({ running: true, target, progress: 0, error: null, lastFile: null });

    try {
      const blob = await exportOverlayWebm({
        target,
        config,
        durationMs,
        onProgress: (ratio) => setExportState((prev) => ({ ...prev, progress: ratio })),
        signal: controller.signal,
      });

      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
      const nameMap = {
        stinger: `scrimhub-stinger-${config.stinger.style}-cut${cutPointMs}ms-${stamp}.webm`,
        'logo-only': `scrimhub-logo-only-360x180-${stamp}.webm`,
        corner: `scrimhub-sponsor-corner-472x148-${stamp}.webm`,
        ticker: `scrimhub-sponsor-ticker-1832x84-${stamp}.webm`,
        podium: `scrimhub-sponsor-podium-736x304-${stamp}.webm`,
        loop: `scrimhub-sponsor-full-1920x1080-${stamp}.webm`,
      };
      const filename = nameMap[target];
      triggerBlobDownload(blob, filename);
      setExportState({ running: false, target: null, progress: 1, error: null, lastFile: filename });
    } catch (err) {
      if (err?.name === 'AbortError') {
        setExportState({
          running: false,
          target: null,
          progress: 0,
          error: 'Export dibatalkan.',
          lastFile: null,
        });
      } else {
        setExportState({
          running: false,
          target: null,
          progress: 0,
          error: err?.message || 'Export gagal.',
          lastFile: null,
        });
      }
    } finally {
      abortRef.current = null;
    }
  };

  const deliverables = [
    {
      id: 'logo-only',
      title: 'Pure Logo Loop (Starting Soon / Scene)',
      sizeLabel: `${ELEMENT_BOXES['logo-only'].width}×${ELEMENT_BOXES['logo-only'].height} (Logo Sahaja)`,
      note: 'Cuma seketul logo berputar tanpa kad atau teks — letak terus atas scene Starting Soon.',
    },
    {
      id: 'stinger',
      title: 'Stinger Transition',
      sizeLabel: `${ELEMENT_BOXES.stinger.width}×${ELEMENT_BOXES.stinger.height} • Cut ${cutPointMs}ms`,
      note: 'Fail transisi berasingan (alpha). Untuk OBS Stinger atau Browser Source.',
    },
    {
      id: 'corner',
      title: 'Sponsor Corner Badge',
      sizeLabel: `${ELEMENT_BOXES.corner.width}×${ELEMENT_BOXES.corner.height} (Cropped)`,
      note: 'Client bebas drag, resize & letak di mana-mana penjuru atau sebelah cam.',
    },
    {
      id: 'ticker',
      title: 'Sponsor Ticker Bar',
      sizeLabel: `${ELEMENT_BOXES.ticker.width}×${ELEMENT_BOXES.ticker.height} (Cropped)`,
      note: 'Marquee bar berasingan. Client boleh letak di bawah atau atas skrin.',
    },
    {
      id: 'podium',
      title: 'Sponsor Podium Card',
      sizeLabel: `${ELEMENT_BOXES.podium.width}×${ELEMENT_BOXES.podium.height} (Cropped)`,
      note: 'Kad showcase sponsor gaya ScrimHub untuk scene Lobby / Intermission.',
    },
  ];

  const inputClass =
    'w-full bg-[#070709] border border-white/[0.10] hover:border-white/[0.20] focus:border-[#D7FF00] focus:outline-none rounded-lg px-2.5 py-1.5 text-sm text-zinc-100 transition';

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-black text-zinc-100 flex flex-col font-sans antialiased selection:bg-[#D7FF00] selection:text-black">
      {/* Top ScrimHub Studio Bar */}
      <header className="bg-[#0A0A0A] border-b border-white/[0.08] px-4 py-2 flex items-center justify-between flex-wrap gap-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                window.history.pushState({}, '', '/');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-white/[0.10] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">ScrimHub</span>
          </button>
          <img
            src="/logo.png"
            alt="SCRIMHUB"
            className="w-6 h-6 rounded-md border border-white/10 object-cover"
          />
          <span className="text-[13px] font-semibold tracking-tight text-zinc-100">OBS Studio</span>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border border-[#D7FF00]/25 bg-[#D7FF00]/10 text-[#D7FF00]">
            Overlay
          </span>
        </div>

        {/* Preset Switcher (ScrimHub pill style) */}
        <div
          role="group"
          aria-label="Preset siaran"
          className="inline-flex items-center rounded-lg border border-white/[0.08] bg-white/[0.02] p-0.5 gap-0.5"
        >
          <button
            type="button"
            onClick={() => switchPreset('tournament')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              config.presetMode === 'tournament'
                ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            Tournament Scrim
          </button>
          <button
            type="button"
            onClick={() => switchPreset('streamer')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              config.presetMode === 'streamer'
                ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Streamer
          </button>
          <button
            type="button"
            onClick={() => switchPreset('logo-only')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              config.presetMode === 'logo-only'
                ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Logo Only
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => switchPreset(config.presetMode)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.12] hover:border-white/[0.26] bg-white/[0.02] hover:bg-white/[0.05] text-xs font-medium text-zinc-200 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleCopyTopObsUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold transition cursor-pointer"
          >
            {copiedTopUrl ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedTopUrl ? 'URL Disalin' : 'Salin URL OBS'}
          </button>
        </div>
      </header>

      {/* Main Workspace (OBS Studio Style) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_390px]">
        {/* Left: 16:9 Program Stage + Classic OBS 3-Dock Strip */}
        <section
          aria-label="Paparan Stage & Dock OBS Studio"
          className="bg-[#050506] p-3 lg:p-4 flex flex-col gap-3 overflow-y-auto"
        >
          {/* Stage Wrapper */}
          <div className="w-full max-w-[960px] mx-auto flex flex-col gap-2">
            {/* Stage Top Toolbar */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-zinc-400 mr-1">Latar Stage:</span>
                {[
                  { id: 'erangel', label: 'PUBG Sim', Icon: Eye },
                  { id: 'alpha', label: 'Alpha Grid', Icon: Grid3X3 },
                  { id: 'chroma', label: 'Transparent', Icon: ShieldCheck },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBackdrop(b.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                      backdrop === b.id
                        ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                        : 'bg-[#0A0A0C] border border-white/[0.10] text-zinc-300 hover:border-white/[0.24]'
                    }`}
                  >
                    <b.Icon className="w-3.5 h-3.5" />
                    {b.label}
                  </button>
                ))}
                <label
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                    backdrop === 'custom'
                      ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                      : 'bg-[#0A0A0C] border border-white/[0.10] text-zinc-300 hover:border-white/[0.24]'
                  }`}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  {customBackdropUrl ? 'Scene Sendiri' : 'Uji Atas Scene'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCustomBackdropUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSafeZones}
                    onChange={(e) => setShowSafeZones(e.target.checked)}
                    className="accent-[#D7FF00] rounded cursor-pointer"
                  />
                  Safe Zones (90% / 93%)
                </label>
                <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded bg-[#0A0A0C] border border-white/[0.10] text-zinc-400">
                  1920×1080 • 60FPS
                </span>
              </div>
            </div>

            {/* 16:9 Program Canvas */}
            <OverlayStage
              config={config}
              backdrop={backdrop}
              customBackdropUrl={customBackdropUrl}
              showSafeZones={showSafeZones}
              loopPaused={loopPaused}
              stingerRunKey={stingerRunKey}
              activeSceneId={config.activeSceneId}
              showSceneOverlay={showSceneOverlay}
              selectedLayerKey={editingSponsorImgId ? 'sponsor-img' : selectedLayerKey}
              previewSponsorId={editingSponsorImgId}
              onSelectLayer={handleStageSelectLayer}
              onActiveSponsorChange={setActiveSponsorIdx}
              onStingerActiveChange={setStingerActive}
              onUpdateLoopTransform={handleUpdateLogoTransform}
              onUpdateSponsorTransform={handleUpdateSponsorTransform}
            />
          </div>

          {/* OBS Studio Classic 3-Dock Bar: Scenes | Sources | Controls */}
          <div className="w-full max-w-[960px] mx-auto grid grid-cols-1 md:grid-cols-[1fr_1.35fr_0.95fr] gap-2.5">
            {/* DOCK 1: SCENES */}
            <div className="bg-[#0B0B0E] border border-white/[0.10] rounded-xl flex flex-col min-h-[210px] max-h-[250px] overflow-hidden">
              <div className="bg-[#121216] border-b border-white/[0.08] px-3 py-1.5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                    Scenes
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/[0.06] text-zinc-400">
                    {(config.scenes || []).length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingScene((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-zinc-200 transition cursor-pointer"
                  title="Tambah Scene Baru"
                >
                  <Plus className="w-3 h-3" />
                  Scene
                </button>
              </div>

              {addingScene && (
                <form
                  onSubmit={handleCreateScene}
                  className="p-2 border-b border-white/[0.08] bg-[#08080A] space-y-1.5 shrink-0"
                >
                  <input
                    type="text"
                    value={newSceneName}
                    onChange={(e) => setNewSceneName(e.target.value)}
                    placeholder="Nama scene (cth: Match 4)"
                    className="w-full bg-[#111115] border border-white/[0.12] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
                    autoFocus
                  />
                  <div className="flex items-center gap-1.5">
                    <select
                      value={newSceneKind}
                      onChange={(e) => setNewSceneKind(e.target.value)}
                      className="flex-1 bg-[#111115] border border-white/[0.12] rounded px-1.5 py-1 text-[11px] text-zinc-200 focus:outline-none"
                    >
                      {SCENE_KIND_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded bg-[#D7FF00] text-zinc-950 text-[11px] font-bold cursor-pointer"
                    >
                      Tambah
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingScene(false)}
                      className="px-2 py-1 rounded bg-white/[0.06] text-zinc-400 text-[11px] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </form>
              )}

              <div className="p-1.5 overflow-y-auto space-y-1 flex-1">
                {(config.scenes || []).map((scene) => {
                  const isCurrent = config.activeSceneId === scene.id;
                  const isCopied = copiedSceneId === scene.id;
                  return (
                    <div
                      key={scene.id}
                      onClick={() => selectScene(scene.id)}
                      className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                        isCurrent
                          ? 'bg-[#D7FF00]/12 border-[#D7FF00]/50 text-white font-semibold'
                          : 'bg-[#101014] border-transparent hover:border-white/[0.10] text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isCurrent ? 'bg-[#D7FF00]' : 'bg-zinc-600'
                          }`}
                        />
                        <span className="truncate">{scene.name}</span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopySceneObsUrl(scene.id);
                          }}
                          aria-label={`Salin URL OBS scene ${scene.name}`}
                          title="Salin URL OBS scene ini"
                          className="p-1 rounded text-zinc-400 hover:text-[#D7FF00] hover:bg-white/[0.08] transition cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            focusSceneProperties(scene.id);
                          }}
                          aria-label={`Properties scene ${scene.name}`}
                          title={`Properties scene ${scene.name}`}
                          className={`p-1 rounded transition cursor-pointer ${
                            isCurrent && inspectorFocus === 'scene' && activeTab === 'properties'
                              ? 'text-[#D7FF00] bg-[#D7FF00]/15'
                              : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </button>
                        {!scene.builtIn && (config.scenes || []).length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeCustomScene(scene.id);
                            }}
                            aria-label={`Padam scene ${scene.name}`}
                            title="Padam scene"
                            className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DOCK 2: SOURCES */}
            <div className="bg-[#0B0B0E] border border-white/[0.10] rounded-xl flex flex-col min-h-[210px] max-h-[250px] overflow-hidden">
              <div className="bg-[#121216] border-b border-white/[0.08] px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-200 truncate">
                  Sources · {activeSceneObj?.name || 'Scene'}
                </span>
                <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-zinc-200 transition cursor-pointer shrink-0">
                  <Plus className="w-3 h-3" />
                  Logo
                  <input
                    type="file"
                    accept="image/png,image/svg+xml,image/webp,image/jpeg"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAddSponsor(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="p-1.5 overflow-y-auto space-y-1 flex-1">
                {/* Frame Scene overlay toggle */}
                <div
                  onClick={() => focusSceneProperties(config.activeSceneId)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                    inspectorFocus === 'scene' && activeTab === 'properties'
                      ? 'bg-[#D7FF00]/12 border-[#D7FF00]/50 text-white font-semibold'
                      : 'bg-[#101014] border-transparent hover:border-white/[0.10] text-zinc-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">Frame Scene ({activeSceneObj?.name || 'Aktif'})</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowSceneOverlay((v) => !v);
                    }}
                    aria-label={showSceneOverlay ? 'Sembunyi Frame Scene' : 'Tunjuk Frame Scene'}
                    title={showSceneOverlay ? 'Sembunyi di Stage' : 'Tunjuk di Stage'}
                    className={`p-1 rounded transition cursor-pointer ${
                      showSceneOverlay
                        ? 'text-[#D7FF00] hover:bg-white/[0.08]'
                        : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {showSceneOverlay ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Kotak Logo Sponsor container */}
                <div
                  onClick={() => focusSourceForEdit('logo', null)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                    inspectorFocus === 'source' &&
                    selectedLayerKey === 'logo' &&
                    !editingSponsorImgId
                      ? 'bg-[#D7FF00]/12 border-[#D7FF00]/50 text-white font-semibold'
                      : 'bg-[#101014] border-transparent hover:border-white/[0.10] text-zinc-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                    <span className="truncate">Kotak Logo Sponsor</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateActiveSceneLoop({
                        logoOnlyEnabled: !activeSceneConfig.loop.logoOnlyEnabled,
                      });
                    }}
                    aria-label={
                      activeSceneConfig.loop.logoOnlyEnabled
                        ? 'Sembunyi Kotak Logo Sponsor'
                        : 'Aktifkan Kotak Logo Sponsor'
                    }
                    className={`p-1 rounded transition cursor-pointer ${
                      activeSceneConfig.loop.logoOnlyEnabled
                        ? 'text-[#D7FF00] hover:bg-white/[0.08]'
                        : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {activeSceneConfig.loop.logoOnlyEnabled ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Nested Individual Sponsor Image Sources */}
                {(activeSceneConfig.sponsors || []).map((sp) => {
                  const isEditingThis =
                    inspectorFocus === 'source' && editingSponsorImgId === sp.id;
                  return (
                    <div
                      key={sp.id}
                      onClick={() => focusSourceForEdit('sponsor-img', sp.id)}
                      className={`ml-3 pl-2.5 pr-2 py-1 rounded-lg border flex items-center justify-between gap-1.5 text-[11px] transition cursor-pointer ${
                        isEditingThis
                          ? 'bg-[#D7FF00]/12 border-[#D7FF00]/50 text-white font-semibold'
                          : 'bg-[#0E0E12] border-l-2 border-l-white/[0.14] border-y-transparent border-r-transparent hover:border-white/[0.10] text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: sp.accentColor || '#D7FF00' }}
                        />
                        <span className="truncate">{sp.name}</span>
                        <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                          {Math.round((sp.imgScale ?? 1) * 100)}%
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateSponsor(sp.id, { active: !sp.active });
                          }}
                          aria-label={sp.active ? `Sembunyi ${sp.name}` : `Tunjuk ${sp.name}`}
                          className={`p-1 rounded transition cursor-pointer ${
                            sp.active
                              ? 'text-[#D7FF00] hover:bg-white/[0.08]'
                              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          {sp.active ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                        </button>
                        {config.sponsors.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeSponsor(sp.id);
                            }}
                            aria-label={`Buang ${sp.name}`}
                            className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Additional HUD Overlay Sources */}
                {[
                  { layerKey: 'corner', loopKey: 'cornerEnabled', label: 'Corner Badge' },
                  { layerKey: 'ticker', loopKey: 'tickerEnabled', label: 'Ticker Bar' },
                  { layerKey: 'podium', loopKey: 'podiumEnabled', label: 'Podium Card' },
                ].map((src) => {
                  const enabled = activeSceneConfig.loop[src.loopKey];
                  const selected =
                    inspectorFocus === 'source' &&
                    selectedLayerKey === src.layerKey &&
                    !editingSponsorImgId;
                  return (
                    <div
                      key={src.layerKey}
                      onClick={() => focusSourceForEdit(src.layerKey, null)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                        selected
                          ? 'bg-[#D7FF00]/12 border-[#D7FF00]/50 text-white font-semibold'
                          : 'bg-[#101014] border-transparent hover:border-white/[0.10] text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Sliders className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span className="truncate">{src.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateActiveSceneLoop({ [src.loopKey]: !enabled });
                        }}
                        aria-label={enabled ? `Sembunyi ${src.label}` : `Aktifkan ${src.label}`}
                        className={`p-1 rounded transition cursor-pointer ${
                          enabled
                            ? 'text-[#D7FF00] hover:bg-white/[0.08]'
                            : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.08]'
                        }`}
                      >
                        {enabled ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DOCK 3: CONTROLS */}
            <div className="bg-[#0B0B0E] border border-white/[0.10] rounded-xl flex flex-col min-h-[210px] max-h-[250px] overflow-hidden">
              <div className="bg-[#121216] border-b border-white/[0.08] px-3 py-1.5 flex items-center justify-between shrink-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                  Controls
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Sedia OBS
                </span>
              </div>

              <div className="p-2.5 flex flex-col justify-between gap-2 flex-1">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={toggleLoopPaused}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#141418] hover:bg-[#1C1C22] text-xs font-semibold text-zinc-100 transition cursor-pointer"
                  >
                    {loopPaused ? (
                      <Play className="w-3.5 h-3.5" />
                    ) : (
                      <Pause className="w-3.5 h-3.5" />
                    )}
                    {loopPaused ? 'Play Animasi Loop' : 'Pause Animasi Loop'}
                  </button>

                  <button
                    type="button"
                    onClick={triggerStinger}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] active:scale-[0.99] text-zinc-950 text-xs font-extrabold transition cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {stingerActive ? 'Stinger Aktif…' : 'Uji Stinger [Space]'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopySceneObsUrl(config.activeSceneId)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#141418] hover:bg-[#1C1C22] text-xs font-semibold text-zinc-100 transition cursor-pointer truncate"
                  >
                    {copiedSceneId === config.activeSceneId ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">
                      {copiedSceneId === config.activeSceneId
                        ? 'Link Scene Disalin!'
                        : `Salin OBS: ${activeSceneObj?.name || 'Scene'}`}
                    </span>
                  </button>

                  {activeSceneObj?.kind === 'standings' && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('standings')}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 hover:bg-[#FACC15]/20 text-xs font-bold text-[#FDE047] transition cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      Standings Live →
                    </button>
                  )}
                </div>

                <div className="pt-1.5 border-t border-white/[0.08] flex items-center justify-between text-[11px] gap-2">
                  <span className="text-zinc-400 truncate">
                    On Air:{' '}
                    <strong className="text-[#D7FF00]">
                      {currentSponsor ? currentSponsor.name : 'TIADA'}
                    </strong>
                  </span>
                  <span className="font-mono tabular-nums text-emerald-300 shrink-0">
                    Cut {cutPointMs}ms
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Context-Sensitive OBS Properties Inspector */}
        <aside
          aria-label="Konfigurasi Overlay Studio"
          className="bg-[#0A0A0A] border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col min-h-0"
        >
          <div
            role="tablist"
            aria-label="Bahagian studio overlay"
            className="grid grid-cols-4 border-b border-white/[0.08] px-1.5 gap-1 shrink-0"
          >
            {TABS.map((tab, idx) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`scrim-overlay-tab-${tab.id}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`relative inline-flex items-center justify-center gap-1 px-1.5 py-2.5 text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                    selected ? 'text-[#D7FF00]' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <tab.Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-1.5 bottom-0 h-[2.5px] bg-[#D7FF00] rounded-t-full"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: CONTEXT PROPERTIES (Scene or Selected Source) */}
          <div
            role="tabpanel"
            aria-labelledby="scrim-overlay-tab-properties"
            hidden={activeTab !== 'properties'}
            className="p-4 overflow-y-auto flex-1 space-y-3"
          >
            <div className="rounded-xl bg-[#070709] border border-white/[0.10] p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                  Sedang Mengedit ({activeSceneObj?.name || 'Scene'})
                </div>
                <div className="text-xs font-bold text-[#D7FF00] truncate">
                  {inspectorFocus === 'scene'
                    ? `Properties Scene · ${activeSceneObj?.name}`
                    : editingSponsorImgId
                    ? `Logo Imej · ${
                        activeSceneConfig.sponsors.find((s) => s.id === editingSponsorImgId)?.name ||
                        'Logo'
                      }`
                    : selectedLayerKey === 'corner'
                    ? 'Source · Corner Badge'
                    : selectedLayerKey === 'ticker'
                    ? 'Source · Ticker Bar'
                    : selectedLayerKey === 'podium'
                    ? 'Source · Podium Card'
                    : 'Source · Kotak Logo Sponsor'}
                </div>
              </div>
              {editingSponsorImgId ? (
                <button
                  type="button"
                  onClick={() => focusSourceForEdit('logo', null)}
                  className="px-2 py-1 rounded bg-[#D7FF00]/15 border border-[#D7FF00]/40 text-[10px] font-bold text-[#D7FF00] shrink-0 cursor-pointer"
                >
                  Auto Loop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    inspectorFocus === 'scene'
                      ? focusSourceForEdit('logo', null)
                      : focusSceneProperties(config.activeSceneId)
                  }
                  className="px-2 py-1 rounded bg-[#141418] border border-white/[0.10] text-[10px] font-semibold text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                >
                  {inspectorFocus === 'scene' ? 'Edit Sources →' : 'Edit Scene →'}
                </button>
              )}
            </div>

            {inspectorFocus === 'scene' && activeSceneObj ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Nama Scene</label>
                  <input
                    type="text"
                    value={activeSceneObj.name}
                    maxLength={32}
                    onChange={(e) => updateSceneProps(activeSceneObj.id, { name: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Subtajuk Banner</label>
                  <input
                    type="text"
                    value={activeSceneObj.subtitle || ''}
                    maxLength={54}
                    onChange={(e) =>
                      updateSceneProps(activeSceneObj.id, { subtitle: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Imej Design Scene (16:9 PNG/WebP)
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-xs font-medium text-zinc-200 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-[#D7FF00]" />
                      {activeSceneObj.imageDataUrl ? 'Ganti Imej Scene' : 'Muat Naik Imej Scene'}
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSceneImageUpload(activeSceneObj.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {activeSceneObj.id === 'starting-soon' &&
                      activeSceneObj.imageDataUrl !== defaultStartingSoonImage && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSceneProps(activeSceneObj.id, {
                              imageDataUrl: defaultStartingSoonImage,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] text-[11px] text-zinc-300 cursor-pointer"
                        >
                          Design Asal DIY
                        </button>
                      )}
                    {activeSceneObj.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateSceneProps(activeSceneObj.id, { imageDataUrl: null })}
                        className="px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Guna Template GFX
                      </button>
                    )}
                  </div>
                </div>
                <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                  <a
                    href={buildObsUrl(config, 'all', obsOrigin, activeSceneObj.id, roomId)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D7FF00] hover:underline no-underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Tab OBS Scene Ini
                  </a>
                  {!activeSceneObj.builtIn && (
                    <button
                      type="button"
                      onClick={() => removeCustomScene(activeSceneObj.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Padam Scene
                    </button>
                  )}
                </div>
              </div>
            ) : editingSponsorImgId ? (
              (() => {
                const sp = activeSceneConfig.sponsors.find((s) => s.id === editingSponsorImgId);
                if (!sp) return null;
                const scalePct = Math.round((sp.imgScale ?? 1) * 100);
                return (
                  <div className="rounded-xl bg-[#0A0A0C] border border-[#FACC15]/35 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-[#070709] border border-white/[0.12] flex items-center justify-center overflow-hidden shrink-0">
                          {sp.logoDataUrl ? (
                            <img
                              src={sp.logoDataUrl}
                              alt={sp.name}
                              className="w-4/5 h-4/5 object-contain"
                            />
                          ) : (
                            <span className="text-xs font-bold text-white">{sp.monogram}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">{sp.name}</div>
                          <div className="text-[11px] text-zinc-400">
                            Drag terus di skrin utama atau guna slider bawah
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveSceneSponsor(sp.id, {
                            imgOffsetX: 0,
                            imgOffsetY: 0,
                            imgScale: 1,
                          })
                        }
                        className="px-2 py-1 rounded bg-[#141418] border border-white/[0.10] text-[11px] font-semibold text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                        <span>Saiz Imej Logo</span>
                        <span className="font-mono tabular-nums text-[#FACC15]">{scalePct}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={3.0}
                        step={0.05}
                        value={sp.imgScale ?? 1}
                        onChange={(e) =>
                          updateActiveSceneSponsor(
                            sp.id,
                            { imgScale: Number(e.target.value) },
                            { immediateRemote: false }
                          )
                        }
                        className="w-full accent-[#D7FF00]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                          <span>Offset X</span>
                          <span className="font-mono tabular-nums">{sp.imgOffsetX || 0}px</span>
                        </div>
                        <input
                          type="range"
                          min={-480}
                          max={480}
                          step={4}
                          value={sp.imgOffsetX || 0}
                          onChange={(e) =>
                            updateActiveSceneSponsor(
                              sp.id,
                              { imgOffsetX: Number(e.target.value) },
                              { immediateRemote: false }
                            )
                          }
                          className="w-full accent-[#D7FF00]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                          <span>Offset Y</span>
                          <span className="font-mono tabular-nums">{sp.imgOffsetY || 0}px</span>
                        </div>
                        <input
                          type="range"
                          min={-320}
                          max={320}
                          step={4}
                          value={sp.imgOffsetY || 0}
                          onChange={(e) =>
                            updateActiveSceneSponsor(
                              sp.id,
                              { imgOffsetY: Number(e.target.value) },
                              { immediateRemote: false }
                            )
                          }
                          className="w-full accent-[#D7FF00]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
                      <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-xs font-medium text-zinc-200 cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5 text-[#D7FF00]" />
                        Ganti Fail Logo
                        <input
                          type="file"
                          accept="image/png,image/svg+xml,image/webp,image/jpeg"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFileForSponsor(sp.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sponsors')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                      >
                        Urus Semua
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : selectedLayerKey === 'corner' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeSceneConfig.loop.cornerEnabled)}
                    onChange={(e) => updateActiveSceneLoop({ cornerEnabled: e.target.checked })}
                    className="accent-[#D7FF00]"
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Corner Badge Aktif
                  </span>
                </label>

                <div className="grid grid-cols-2 gap-1.5">
                  {CORNERS.map((c) => {
                    const active = activeSceneConfig.loop.cornerPosition === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() =>
                          updateActiveSceneLoop({
                            cornerPosition: c.value,
                            cornerStageX: null,
                            cornerStageY: null,
                          })
                        }
                        className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                            : 'bg-[#070709] border border-white/[0.08] text-zinc-300 hover:border-white/[0.20]'
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Hold / Sponsor</span>
                      <span className="font-mono tabular-nums">
                        {activeSceneConfig.loop.cornerDurationSec}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={15}
                      step={0.5}
                      value={activeSceneConfig.loop.cornerDurationSec}
                      onChange={(e) =>
                        updateActiveSceneLoop({ cornerDurationSec: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Saiz</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((activeSceneConfig.loop.cornerScale ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={2.2}
                      step={0.05}
                      value={activeSceneConfig.loop.cornerScale ?? 1}
                      onChange={(e) =>
                        updateActiveSceneLoop({ cornerScale: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                </div>
              </div>
            ) : selectedLayerKey === 'ticker' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeSceneConfig.loop.tickerEnabled)}
                    onChange={(e) => updateActiveSceneLoop({ tickerEnabled: e.target.checked })}
                    className="accent-[#D7FF00]"
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Broadcast Ticker Bar Aktif
                  </span>
                </label>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Label Pill Kiri</label>
                  <input
                    type="text"
                    value={activeSceneConfig.loop.tickerLabel}
                    maxLength={22}
                    className={inputClass}
                    onChange={(e) => updateActiveSceneLoop({ tickerLabel: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Teks Telemetri / Promo Kanan
                  </label>
                  <input
                    type="text"
                    value={activeSceneConfig.loop.tickerMessage}
                    maxLength={44}
                    className={inputClass}
                    onChange={(e) => updateActiveSceneLoop({ tickerMessage: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Kelajuan</span>
                      <span className="font-mono tabular-nums">
                        {activeSceneConfig.loop.tickerSpeed} px/s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={220}
                      step={10}
                      value={activeSceneConfig.loop.tickerSpeed}
                      onChange={(e) =>
                        updateActiveSceneLoop({ tickerSpeed: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Saiz</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((activeSceneConfig.loop.tickerScale ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={1.5}
                      step={0.05}
                      value={activeSceneConfig.loop.tickerScale ?? 1}
                      onChange={(e) =>
                        updateActiveSceneLoop({ tickerScale: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                </div>
              </div>
            ) : selectedLayerKey === 'podium' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeSceneConfig.loop.podiumEnabled)}
                    onChange={(e) => updateActiveSceneLoop({ podiumEnabled: e.target.checked })}
                    className="accent-[#D7FF00]"
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Podium Carousel Aktif
                  </span>
                </label>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Tajuk Header Kad</label>
                  <input
                    type="text"
                    value={activeSceneConfig.loop.podiumTitle}
                    maxLength={24}
                    className={inputClass}
                    onChange={(e) => updateActiveSceneLoop({ podiumTitle: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Hold / Kad</span>
                      <span className="font-mono tabular-nums">
                        {activeSceneConfig.loop.podiumDurationSec}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={15}
                      step={0.5}
                      value={activeSceneConfig.loop.podiumDurationSec}
                      onChange={(e) =>
                        updateActiveSceneLoop({ podiumDurationSec: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Saiz</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((activeSceneConfig.loop.podiumScale ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={2.2}
                      step={0.05}
                      value={activeSceneConfig.loop.podiumScale ?? 1}
                      onChange={(e) =>
                        updateActiveSceneLoop({ podiumScale: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeSceneConfig.loop.logoOnlyEnabled)}
                      onChange={(e) =>
                        updateActiveSceneLoop({ logoOnlyEnabled: e.target.checked })
                      }
                      className="accent-[#D7FF00]"
                    />
                    <span className="text-xs font-bold uppercase tracking-wider text-white">
                      Kotak Logo Loop
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeSceneConfig.loop.logoBoxEnabled !== false}
                      onChange={(e) =>
                        updateActiveSceneLoop({ logoBoxEnabled: e.target.checked })
                      }
                      className="accent-[#D7FF00]"
                    />
                    Bingkai Kotak
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { value: 'crossfade', label: 'Crossfade' },
                    { value: 'slide-up', label: 'Slide Up' },
                    { value: 'zoom', label: 'Zoom Pop' },
                    { value: 'slide-left', label: 'Slide Left' },
                  ].map((anim) => {
                    const active =
                      (activeSceneConfig.loop.logoTransition || 'crossfade') === anim.value;
                    return (
                      <button
                        key={anim.value}
                        type="button"
                        onClick={() => updateActiveSceneLoop({ logoTransition: anim.value })}
                        className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                            : 'bg-[#070709] border border-white/[0.08] text-zinc-300 hover:border-white/[0.20]'
                        }`}
                      >
                        {anim.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Hold / Logo</span>
                      <span className="font-mono tabular-nums">
                        {activeSceneConfig.loop.logoDurationSec ?? 3.2}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.5}
                      max={12}
                      step={0.5}
                      value={activeSceneConfig.loop.logoDurationSec ?? 3.2}
                      onChange={(e) =>
                        updateActiveSceneLoop({ logoDurationSec: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Saiz Kotak</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((activeSceneConfig.loop.logoStageScale ?? 0.88) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      value={activeSceneConfig.loop.logoStageScale ?? 0.88}
                      onChange={(e) =>
                        updateActiveSceneLoop({ logoStageScale: Number(e.target.value) })
                      }
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Posisi X</span>
                      <span className="font-mono tabular-nums">
                        {activeSceneConfig.loop.logoStageX ?? 54}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={96}
                      step={1}
                      value={activeSceneConfig.loop.logoStageX ?? 54}
                      onChange={(e) => updateActiveSceneLoop({ logoStageX: Number(e.target.value) })}
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Posisi Y</span>
                      <span className="font-mono tabular-nums">
                        {activeSceneConfig.loop.logoStageY ?? 89}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={96}
                      step={1}
                      value={activeSceneConfig.loop.logoStageY ?? 89}
                      onChange={(e) => updateActiveSceneLoop({ logoStageY: Number(e.target.value) })}
                      className="w-full accent-[#D7FF00]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                  <span className="text-[11px] text-zinc-400">
                    Klik mana-mana logo di <strong>Sources</strong> untuk resize individu
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveSceneLoop({
                        logoStageX: 54,
                        logoStageY: 89,
                        logoStageScale: 0.88,
                        cornerStageX: null,
                        cornerStageY: null,
                        cornerScale: 1,
                        tickerStageX: null,
                        tickerStageY: null,
                        tickerScale: 1,
                        podiumStageX: null,
                        podiumStageY: null,
                        podiumScale: 1,
                      })
                    }
                    className="px-2 py-1 rounded bg-[#141418] border border-white/[0.10] text-[11px] font-semibold text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                  >
                    Reset Posisi
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* TAB 0.5: STANDINGS LIVE EDITOR */}
          <div
            role="tabpanel"
            aria-labelledby="scrim-overlay-tab-standings"
            hidden={activeTab !== 'standings'}
            className="p-4 overflow-y-auto flex-1 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">
                  Standings Match Live
                </h2>
                <p className="text-xs text-zinc-400">
                  Isi Rank &amp; Kill sahaja — mata &amp; OBS overlay terus dikemas kini.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={resetStandingsScores}
                  className="px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-xs font-semibold text-zinc-300 cursor-pointer"
                >
                  Reset 0
                </button>
                <button
                  type="button"
                  onClick={addStandingsTeam}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Team
                </button>
              </div>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Label Match</label>
                <input
                  type="text"
                  value={config.standings?.matchLabel || ''}
                  maxLength={32}
                  onChange={(e) =>
                    updateConfig(
                      {
                        ...config,
                        standings: { ...config.standings, matchLabel: e.target.value },
                      },
                      { immediateRemote: false }
                    )
                  }
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                onClick={() => selectScene('standings')}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  config.activeSceneId === 'standings'
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                    : 'bg-[#141418] border border-white/[0.12] text-zinc-200 hover:border-[#D7FF00]'
                }`}
              >
                {config.activeSceneId === 'standings' ? 'Live di Stage' : 'Papar Standings'}
              </button>
            </div>

            <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] overflow-hidden">
              <div className="grid grid-cols-[1fr_64px_92px_54px_28px] gap-1.5 px-3 py-2 border-b border-white/[0.08] text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                <span>Pasukan</span>
                <span className="text-center">Rank</span>
                <span className="text-center">Kills</span>
                <span className="text-right">Total</span>
                <span />
              </div>

              <div className="divide-y divide-white/[0.06]">
                {(config.standings?.rows || []).map((row) => {
                  const rankNum = row.rank === '' || row.rank === null ? 0 : Number(row.rank);
                  const placePts = getPlacementPoints(rankNum);
                  const kills = Math.max(0, Number(row.kills) || 0);
                  const total = placePts + kills;
                  return (
                    <div
                      key={row.id}
                      className="grid grid-cols-[1fr_64px_92px_54px_28px] gap-1.5 px-2.5 py-2 items-center"
                    >
                      <input
                        type="text"
                        value={row.teamName}
                        maxLength={22}
                        aria-label={`Nama pasukan ${row.slot}`}
                        onChange={(e) =>
                          updateStandingsRow(
                            row.id,
                            { teamName: e.target.value },
                            { immediateRemote: false }
                          )
                        }
                        className="w-full px-2 py-1.5 bg-[#070709] border border-white/[0.10] rounded-md text-xs font-semibold text-white focus:outline-none focus:border-[#D7FF00]"
                      />

                      <div className="relative">
                        <input
                          type="number"
                          min={1}
                          max={25}
                          placeholder="—"
                          value={row.rank ?? ''}
                          aria-label={`Ranking ${row.teamName}`}
                          onChange={(e) => {
                            const val = e.target.value === '' ? '' : Math.max(1, Math.min(25, Number(e.target.value)));
                            updateStandingsRow(row.id, { rank: val });
                          }}
                          className="w-full px-1.5 py-1.5 bg-[#070709] border border-white/[0.10] rounded-md text-xs font-mono font-bold text-center text-white focus:outline-none focus:border-[#D7FF00]"
                        />
                        {placePts > 0 && (
                          <span className="block text-[9px] font-mono text-center text-emerald-400 leading-tight mt-0.5">
                            +{placePts}p
                          </span>
                        )}
                      </div>

                      <div className="flex items-center bg-[#070709] border border-white/[0.10] rounded-md overflow-hidden">
                        <button
                          type="button"
                          aria-label={`Kurangkan kill ${row.teamName}`}
                          onClick={() =>
                            updateStandingsRow(row.id, { kills: Math.max(0, kills - 1) })
                          }
                          className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={kills}
                          aria-label={`Bilangan kill ${row.teamName}`}
                          onChange={(e) =>
                            updateStandingsRow(row.id, {
                              kills: Math.max(0, Math.min(99, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-full bg-transparent text-xs font-mono font-bold text-center text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label={`Tambah kill ${row.teamName}`}
                          onClick={() => updateStandingsRow(row.id, { kills: kills + 1 })}
                          className="px-1.5 py-1.5 text-zinc-400 hover:text-[#D7FF00] hover:bg-white/[0.06] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-right font-mono font-black text-sm tabular-nums text-[#FACC15]">
                        {total}
                      </div>

                      <button
                        type="button"
                        aria-label={`Buang ${row.teamName}`}
                        disabled={(config.standings?.rows || []).length <= 1}
                        onClick={() => removeStandingsTeam(row.id)}
                        className="p-1 text-zinc-500 hover:text-rose-400 disabled:opacity-25 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* TAB 1: SPONSORS */}
          <div
            role="tabpanel"
            aria-labelledby="scrim-overlay-tab-sponsors"
            hidden={activeTab !== 'sponsors'}
            className="p-4 overflow-y-auto flex-1 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight">
                  Senarai Sponsor ({activeSponsors.length}/{config.sponsors.length})
                </h2>
                <p className="text-xs text-zinc-400">
                  Drag-and-drop logo PNG/SVG transparan atau tambah slot baru.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleAddSponsor()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-extrabold transition cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
              >
                {uploadError}
              </div>
            )}

            <label
              className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-white/[0.18] bg-[#0A0A0C] hover:border-[#D7FF00]/60 text-xs text-zinc-400 cursor-pointer transition"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleAddSponsor(f);
              }}
            >
              <Upload className="w-4 h-4 text-[#D7FF00]" />
              <span>Drop logo baru di sini atau klik untuk muat naik</span>
              <input
                type="file"
                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleAddSponsor(f);
                  e.target.value = '';
                }}
              />
            </label>

            {config.sponsors.map((sp, idx) => {
              const isCurrent = sp.id === currentSponsor?.id;
              const isDrag = dragOverId === sp.id;
              return (
                <div
                  key={sp.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverId(sp.id);
                  }}
                  onDragLeave={() => setDragOverId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleFileForSponsor(sp.id, f);
                  }}
                  className={`rounded-xl bg-[#0A0A0C] border p-3 space-y-2.5 transition ${
                    isDrag
                      ? 'border-[#D7FF00]'
                      : isCurrent
                      ? 'border-[#D7FF00]/45'
                      : 'border-white/[0.10]'
                  } ${sp.active ? 'opacity-100' : 'opacity-60'}`}
                >
                  <div className="flex items-start gap-2.5">
                    <label
                      title="Muat naik logo sponsor"
                      className="w-11 h-11 rounded-lg bg-[#070709] border flex items-center justify-center overflow-hidden cursor-pointer shrink-0"
                      style={{ borderColor: sp.accentColor }}
                    >
                      {sp.logoDataUrl ? (
                        <img
                          src={sp.logoDataUrl}
                          alt={`${sp.name} logo`}
                          className="w-4/5 h-4/5 object-contain"
                        />
                      ) : (
                        <span className="font-bold text-sm text-white">{sp.monogram}</span>
                      )}
                      <input
                        type="file"
                        accept="image/png,image/svg+xml,image/webp,image/jpeg"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleFileForSponsor(sp.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sp.active}
                          aria-label={`Aktifkan sponsor ${sp.name}`}
                          onChange={(e) => updateSponsor(sp.id, { active: e.target.checked })}
                          className="accent-[#D7FF00] cursor-pointer"
                        />
                        <span className="text-sm font-bold text-white truncate">{sp.name}</span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#141418] border border-white/[0.10] hover:border-white/[0.22] text-[11px] font-medium text-zinc-200 cursor-pointer">
                          <ImagePlus className="w-3 h-3" />
                          Logo
                          <input
                            type="file"
                            accept="image/png,image/svg+xml,image/webp,image/jpeg"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleFileForSponsor(sp.id, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {sp.logoDataUrl && (
                          <button
                            type="button"
                            onClick={() => updateSponsor(sp.id, { logoDataUrl: null })}
                            className="px-2 py-0.5 rounded bg-[#141418] border border-white/[0.10] text-[11px] text-zinc-300 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                        {sp.isSample && (
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono text-zinc-400">
                            Sample
                          </span>
                        )}
                        {isCurrent && sp.active && (
                          <span className="px-1.5 py-0.5 rounded bg-[#D7FF00]/15 text-[#D7FF00] text-[10px] font-mono font-bold">
                            ON AIR
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Naikkan ${sp.name}`}
                        disabled={idx === 0}
                        onClick={() => moveSponsor(idx, -1)}
                        className="p-1.5 rounded bg-[#141418] border border-white/[0.08] text-zinc-300 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Turunkan ${sp.name}`}
                        disabled={idx === config.sponsors.length - 1}
                        onClick={() => moveSponsor(idx, 1)}
                        className="p-1.5 rounded bg-[#141418] border border-white/[0.08] text-zinc-300 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Padam ${sp.name}`}
                        disabled={config.sponsors.length <= 1}
                        onClick={() => removeSponsor(sp.id)}
                        className="p-1.5 rounded bg-rose-500/10 border border-rose-500/25 text-rose-300 disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-[1fr_72px] gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Nama Brand</label>
                      <input
                        type="text"
                        value={sp.name}
                        maxLength={28}
                        className={inputClass}
                        onChange={(e) =>
                          updateSponsor(sp.id, { name: e.target.value, isSample: false })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Aksen</label>
                      <input
                        type="color"
                        value={sp.accentColor}
                        aria-label={`Warna aksen ${sp.name}`}
                        onChange={(e) => updateSponsor(sp.id, { accentColor: e.target.value })}
                        className="w-full h-[34px] p-0.5 bg-[#070709] border border-white/[0.10] rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Tier / Label</label>
                      <input
                        type="text"
                        value={sp.tier}
                        maxLength={32}
                        className={inputClass}
                        onChange={(e) => updateSponsor(sp.id, { tier: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Tagline</label>
                      <input
                        type="text"
                        value={sp.tagline}
                        maxLength={42}
                        className={inputClass}
                        onChange={(e) => updateSponsor(sp.id, { tagline: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* TAB 4: STINGER & OBS EXPORT */}
          <div
            role="tabpanel"
            aria-labelledby="scrim-overlay-tab-obs"
            hidden={activeTab !== 'obs'}
            className="p-4 overflow-y-auto flex-1 space-y-3"
          >
            {/* Stinger Quick Cue & Customize */}
            <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Stinger Transisi DIY
                  </h3>
                  <div className="text-[11px] text-emerald-300 font-mono">
                    Cut Point: {cutPointMs} ms
                  </div>
                </div>
                <button
                  type="button"
                  onClick={triggerStinger}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-extrabold transition cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Uji Stinger
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {STINGER_STYLES.map((item) => {
                  const selected = config.stinger.style === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() =>
                        updateConfig({
                          ...config,
                          stinger: { ...config.stinger, style: item.value },
                        })
                      }
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold text-left border transition cursor-pointer ${
                        selected
                          ? 'bg-[#D7FF00]/15 border-[#D7FF00] text-[#D7FF00]'
                          : 'bg-[#070709] border-white/[0.08] text-zinc-300 hover:border-white/[0.20]'
                      }`}
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Tajuk</label>
                  <input
                    type="text"
                    value={config.stinger.brandTitle}
                    maxLength={26}
                    className={inputClass}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        stinger: { ...config.stinger, brandTitle: e.target.value },
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Subtajuk</label>
                  <input
                    type="text"
                    value={config.stinger.brandSubtitle}
                    maxLength={36}
                    className={inputClass}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        stinger: { ...config.stinger, brandSubtitle: e.target.value },
                      })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.22] text-xs font-medium text-zinc-200 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {config.stinger.emblemDataUrl ? 'Ganti Logo Stinger' : 'Muat Naik Logo'}
                  <input
                    type="file"
                    accept="image/png,image/svg+xml,image/webp"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleEmblemUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {config.stinger.emblemDataUrl !== diyStingerLogo && (
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig({
                        ...config,
                        stinger: { ...config.stinger, emblemDataUrl: diyStingerLogo },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] text-xs text-zinc-300 cursor-pointer"
                  >
                    Logo DIY
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>Durasi</span>
                    <span className="font-mono tabular-nums">{config.stinger.durationMs}ms</span>
                  </div>
                  <input
                    type="range"
                    min={700}
                    max={2500}
                    step={50}
                    value={config.stinger.durationMs}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        stinger: { ...config.stinger, durationMs: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#D7FF00]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>Cut Point</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(config.stinger.cutPointRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={0.65}
                    step={0.01}
                    value={config.stinger.cutPointRatio}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        stinger: { ...config.stinger, cutPointRatio: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#D7FF00]"
                  />
                </div>
              </div>
            </div>
            {/* Dedicated OBS Browser Source Link Per Scene */}
            <div className="rounded-xl bg-[#0A0A0C] border border-[#D7FF00]/30 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Pautan Browser Source Setiap Scene (OBS)
                </h3>
                <span className="text-[10px] font-mono text-emerald-300">
                  ROOM {roomId}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Setiap scene di bawah mempunyai pautan OBS sendiri (1920×1080 transparan). Perubahan
                Standings, posisi logo &amp; rename akan terus disegerakkan secara live ke OBS.
              </p>

              <div className="space-y-1.5">
                {(config.scenes || []).map((scene) => {
                  const perSceneUrl = buildObsUrl(config, 'all', obsOrigin, scene.id, roomId);
                  const isCopied = copiedSceneId === scene.id;
                  return (
                    <div
                      key={scene.id}
                      className="rounded-lg bg-[#070709] border border-white/[0.08] px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{scene.name}</div>
                        <div className="text-[10px] font-mono text-zinc-500 truncate">
                          {perSceneUrl}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopySceneObsUrl(scene.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                            isCopied
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {isCopied ? 'Disalin' : 'Salin'}
                        </button>
                        <a
                          href={perSceneUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Buka OBS URL ${scene.name}`}
                          className="p-1.5 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-zinc-300"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Client Delivery Pack (.ZIP)
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Muat turun semua fail HTML berasingan (Corner, Ticker, Podium, Stinger) + panduan saiz
                OBS. Client buka terus melalui <span className="font-mono text-zinc-200">Local file</span>{' '}
                tanpa server.
              </p>
              <button
                type="button"
                disabled={zipBusy}
                onClick={handleDownloadClientZip}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
              >
                <FolderArchive className="w-4 h-4" />
                {zipBusy ? 'Membungkus Pack…' : 'Muat Turun Semua Fail Client (.zip)'}
              </button>
            </div>

            <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Fail Berasingan (.HTML / .WebM)
                </h3>
                <span className="text-[10px] font-mono font-bold text-[#D7FF00] whitespace-nowrap">
                  BEBAS SUSUN POSISI
                </span>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Durasi Export Video Sponsor Loop (.webm)</span>
                  <span className="font-mono tabular-nums">{loopExportSec}s</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={40}
                  step={1}
                  value={loopExportSec}
                  onChange={(e) => setLoopExportSec(Number(e.target.value))}
                  className="w-full accent-[#D7FF00]"
                />
              </div>

              {!supportedMime && (
                <div
                  role="alert"
                  className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs"
                >
                  MediaRecorder WebM tidak disokong pada browser ini. Gunakan fail{' '}
                  <span className="font-mono">.html</span> atau <span className="font-mono">.zip</span>.
                </div>
              )}

              <div className="space-y-2">
                {deliverables.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg bg-[#070709] border border-white/[0.08] p-2.5 space-y-2"
                  >
                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white">{item.title}</span>
                      <span className="text-[10px] font-mono tabular-nums text-emerald-300">
                        {item.sizeLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">{item.note}</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadStandaloneHtml(item.id)}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-100 transition cursor-pointer"
                      >
                        <FileCode2 className="w-3.5 h-3.5 text-[#D7FF00]" />
                        Local .HTML
                      </button>
                      <button
                        type="button"
                        disabled={!supportedMime || exportState.running}
                        onClick={() => handleExportWebm(item.id)}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-100 transition cursor-pointer disabled:opacity-45"
                      >
                        <Film className="w-3.5 h-3.5 text-emerald-300" />
                        Alpha .WebM
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {exportState.running && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs text-zinc-300">
                    <span>Merakam {exportState.target} WebM (60fps)…</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(exportState.progress * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <progress value={exportState.progress} max={1} className="flex-1 h-2" />
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-semibold cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      Batal
                    </button>
                  </div>
                </div>
              )}

              {exportState.lastFile && !exportState.running && (
                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
                  Fail dimuat turun: <span className="font-mono">{exportState.lastFile}</span>
                </div>
              )}

              {exportState.error && !exportState.running && (
                <div
                  role="alert"
                  className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
                >
                  {exportState.error}
                </div>
              )}
            </div>

            {/* Live Studio OBS URL */}
            <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  URL OBS Browser Source (Pilihan Live)
                </h3>
                <span className="text-[10px] font-mono text-emerald-300">SYNC REAL-TIME</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Domain OBS</label>
                  <select
                    value={obsOrigin}
                    onChange={(e) => setObsOrigin(e.target.value)}
                    className={inputClass}
                  >
                    <option value={PRODUCTION_ORIGIN}>scrim.rykhor.my (Live)</option>
                    <option value={window.location.origin}>Origin Semasa</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Filter Layer OBS</label>
                  <select
                    value={obsLayer}
                    onChange={(e) => setObsLayer(e.target.value)}
                    className={inputClass}
                  >
                    <option value="all">Semua Overlay (1920×1080)</option>
                    <option value="loop">Semua Sponsor Loop (1920×1080)</option>
                    <option value="logo-only">Kotak Logo Loop Sahaja (1920×1080 • Ikut Drag)</option>
                    <option value="corner">Sponsor Corner Sahaja (1920×1080 • Ikut Drag)</option>
                    <option value="ticker">Sponsor Ticker Sahaja (1920×1080 • Ikut Drag)</option>
                    <option value="podium">Sponsor Podium Sahaja (1920×1080 • Ikut Drag)</option>
                    <option value="stinger">Stinger Sahaja (1920×1080)</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={obsUrl}
                  aria-label="URL OBS Browser Source"
                  onFocus={(e) => e.currentTarget.select()}
                  className={`${inputClass} font-mono text-[11px]`}
                />
                <button
                  type="button"
                  onClick={handleCopyObsUrl}
                  className="px-3 py-1.5 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedObsUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedObsUrl ? 'Disalin' : 'Salin'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={obsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.22] text-xs font-semibold text-zinc-200 transition no-underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Paparan OBS
                </a>
                <button
                  type="button"
                  onClick={triggerStinger}
                  className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.22] text-xs font-semibold text-zinc-200 transition cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-rose-400" />
                  Cue Live Stinger
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
