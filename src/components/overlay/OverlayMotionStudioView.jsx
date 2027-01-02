import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import UmSlider from './UmSlider';
import {
  Activity,
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Copy,
  Cpu,
  Crosshair,
  Crown,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Film,
  Flame,
  FolderArchive,
  Grid3X3,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  LogIn,
  Minimize2,
  Minus,
  Monitor,
  Moon,
  MoreHorizontal,
  Palette,
  Pause,
  Pencil,
  PictureInPicture2,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  ScanText,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Trophy,
  Tv,
  Type,
  Undo2,
  Unlock,
  Upload,
  Users,
  Video,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { getWwcdBumperTotalDurationMs } from './wwcdBumperEngine';
import OverlayStage from './OverlayStage';
import LiveCaptureRightMonitor from './LiveCaptureRightMonitor';
import { recordGlobalForensicEvent } from './liveForensicRecorder';
import PmgcWidgetsEditorPanel from './PmgcWidgetsEditorPanel';
import PlayerCutoutModal from './PlayerCutoutModal';
import OverallRankingEditorPanel from './OverallRankingEditorPanel';
import TodaysMatchesEditorPanel from './TodaysMatchesEditorPanel';
import IklanBreaktimeEditorPanel from './IklanBreaktimeEditorPanel';
import {
  OVERALL_RANKING_SOURCE_TYPE,
  mergeOverallRankingSource,
} from './overallRankingConfig';
import {
  TODAYS_MATCHES_SOURCE_TYPE,
  mergeTodaysMatchesSource,
} from './todaysMatchesConfig';
import {
  IKLAN_BREAKTIME_SOURCE_TYPE,
  mergeIklanBreaktimeSource,
} from './iklanBreaktimeConfig';
import { PmgcWidgetPreviewLayer } from '../../broadcast/components/ObsOverlayCanvas';
import RemotePmgcOverlayLayer from '../../broadcast/components/RemotePmgcOverlayLayer';
import {
  PMGC_LAYER_SPEC_BY_TYPE,
  PMGC_NATIVE_LAYER_SPECS,
  SOURCE_TYPE_TO_WIDGET_KEY,
  broadcastOverlayWidgetsMsg,
  computeWidgetZIndicesFromSources,
  isPmgcWidgetSourceType,
  mergeOverlayWidgets,
  saveOverlayWidgetsLocal,
  subscribeOverlayWidgetsControl,
} from '../../broadcast/components/overlayWidgetsConfig';
import BroadcastServerWidget from '../../broadcast/components/BroadcastServerWidget';
const RoiCalibratorPage = React.lazy(() => import('../../broadcast/components/RoiCalibratorPage'));
const AdbScrollCalibratorPanel = React.lazy(() => import('../../broadcast/components/AdbScrollCalibratorPanel'));
const DatasetLabelerTab = React.lazy(() => import('../../broadcast/components/DatasetLabelerTab'));
const MatchRosterAndEngineTab = React.lazy(() => import('../../broadcast/components/MatchRosterAndEngineTab'));
const AiVisionModelManagerTab = React.lazy(() => import('../../broadcast/components/AiVisionModelManagerTab'));
import DesktopOtaSidecarPills from '../../broadcast/components/DesktopOtaSidecarPills';
const DiagnosticsPanel = React.lazy(() => import('../../broadcast/components/DiagnosticsPanel'));
import { parseWhatsAppTeamImport } from '../../utils/waImport';
import { COUNTRY_FLAG_PRESETS, getCountryFlagDataUrl } from './countryFlags';
import {
  ELEMENT_BOXES,
  OVERLAY_FONT_PRESETS,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  buildElimBannerGuideDataUrl,
  buildSideRankingGuideDataUrl,
  computeStandingsSorted,
  fileToOptimizedDataUrl,
  getActiveSheetRows,
  getInGameStandingsRect,
  getMaster1HudStyle,
} from './overlayEngine';
import {
  ELIM_ANIM_PRESETS,
  OVERLAY_MAP_OPTIONS,
  OVERLAY_STANDINGS_DEFAULT_MAPS,
  PRESETS,
  SCENE_KIND_OPTIONS,
  createDefaultSceneLoop,
  diyEliminatedBanner,
  diyIngameStandingsFrame,
  diyStingerLogo,
  getPlacementPoints,
  getStageOutputSize,
  mergeCloudPresetLists,
  normalizeOverlayConfig,
  normalizeSceneSource,
  normalizeStandingsMatches,
  resolveConfigForScene,
} from './presets';
import {
  buildClientPackZip,
  generateStandaloneHtml,
  inlineConfigAssets,
} from './standaloneHtml';
import {
  PRODUCTION_ORIGIN,
  ROOM_BACKUP_KEY_PREFIX,
  buildObsUrl,
  buildPhoneStudioUrl,
  buildCasterMonitorUrl,
  buildStandingsAdminUrl,
  createAdminLinkToken,
  createIsolatedProfileRoomId,
  createRemoteSyncChannel,
  createSyncChannel,
  fetchCloudProfilesStateFromDb,
  fetchCloudTeamDirectory,
  fetchOverlayRoomFromDb,
  getAccountCloudProfilesRoomId,
  getOrCreateSyncRoomId,
  getOverlaySyncMode,
  isDerhakaMasterAccount,
  isDesktopOverlayApp,
  isMasterOverlayOwner,
  loadLocalTeamDirectory,
  loadRoomLocalBackup,
  loadUserPresets,
  lookupTeamDirectoryEntry,
  mergeTeamDirectoryEntries,
  normalizeTeamDirName,
  parseObsRouteParams,
  persistOverlayImageUrl,
  persistSyncRoomId,
  postSyncMessage,
  saveCloudProfilesToDb,
  saveCloudTeamDirectory,
  saveOverlayRoomKeepalive,
  saveOverlayRoomToDb,
  saveRoomLocalBackup,
  saveStoredConfig,
  saveUserPresets,
  sendRemoteSyncMessage,
  setOverlaySyncMode,
  uploadOverlayFontToStorage,
  uploadOverlayVideoToStorage,
  uploadTeamLogoToStorage,
} from './sync';
import { exportOverlayWebm, getSupportedWebmMimeType } from './webmExporter';
import { extractImagesFromDropEvent } from '../../utils/extractDroppedImages';
import { processTeamLogoAutoCut } from '../../utils/logoAutoCutout';
import { loadImagePreviewBlob } from '../../broadcast/api/localSocket';

import { ScrimOcrAutoPanel, TeamDataManagerPanel } from './StudioExtrasPanel';

const DerhakaOverallPoster = React.lazy(() => import('./DerhakaOverallPoster'));
const ElimAnimationStudioPanel = React.lazy(() => import('./ElimAnimationStudioPanel'));
const TeamLogoCropper = React.lazy(() => import('../TeamLogoCropper'));
const LiveCapturePanel = React.lazy(() => import('./LiveCapturePanel'));

class PanelErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(err) {
    return { hasError: true, message: err?.message || 'Ralat paparan komponen.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-rose-500/35 bg-[#111116] p-5 space-y-2.5 text-xs text-zinc-200">
          <div className="font-black text-rose-300">
            Gagal memuatkan {this.props.title || 'panel'}
          </div>
          <p className="text-zinc-400 font-mono text-[11px]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded-lg bg-[#D7FF00] text-zinc-950 font-bold cursor-pointer"
          >
            Muat Semula Halaman
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : null;

function isNewerBuildId(candidate, current) {
  if (!candidate || !current || candidate === current) return false;
  const candTs = parseInt(String(candidate), 36);
  const currTs = parseInt(String(current), 36);
  if (!Number.isFinite(candTs) || !Number.isFinite(currTs)) return false;
  return candTs > currTs;
}

function safeObsReloadOnce(targetBuildId) {
  if (typeof window === 'undefined' || !targetBuildId) return;
  try {
    const guardKey = 'scrimhub_obs_reload_guard_v1';
    const raw = window.sessionStorage.getItem(guardKey);
    if (raw) {
      const prev = JSON.parse(raw);
      if (prev?.buildId === targetBuildId || Date.now() - (Number(prev?.at) || 0) < 60000) {
        return;
      }
    }
    window.sessionStorage.setItem(
      guardKey,
      JSON.stringify({ buildId: targetBuildId, at: Date.now() })
    );
  } catch {
    // Ignore storage errors in restricted embedded browser contexts
  }
  window.location.reload();
}

/** Patch Master-owned standings permission, revoke & HUD variant flags onto a local config safely. */
function patchMasterStandingsFlags(targetConfig, masterStandings) {
  if (!targetConfig?.standings || !masterStandings) return targetConfig;
  const curSt = targetConfig.standings;
  const changed =
    Boolean(curSt.allowAdminLogoEdit) !== Boolean(masterStandings.allowAdminLogoEdit) ||
    Boolean(curSt.allowAdminStatusEdit) !== Boolean(masterStandings.allowAdminStatusEdit) ||
    Boolean(curSt.allowAdminWwcdEdit) !== Boolean(masterStandings.allowAdminWwcdEdit) ||
    (curSt.allowAdminPosterView !== false) !== (masterStandings.allowAdminPosterView !== false) ||
    Boolean(curSt.allowAdminMvpEdit) !== Boolean(masterStandings.allowAdminMvpEdit) ||
    Boolean(curSt.allowAdminDataManager) !== Boolean(masterStandings.allowAdminDataManager) ||
    String(curSt.adminLinkToken || '') !== String(masterStandings.adminLinkToken || '') ||
    Boolean(curSt.adminLinkRevoked) !== Boolean(masterStandings.adminLinkRevoked) ||
    String(curSt.ingameHudVariant || '') !== String(masterStandings.ingameHudVariant || '');
  if (!changed) return targetConfig;
  return {
    ...targetConfig,
    standings: {
      ...curSt,
      allowAdminLogoEdit: Boolean(masterStandings.allowAdminLogoEdit),
      allowAdminStatusEdit: Boolean(masterStandings.allowAdminStatusEdit),
      allowAdminWwcdEdit: Boolean(masterStandings.allowAdminWwcdEdit),
      allowAdminPosterView: masterStandings.allowAdminPosterView !== false,
      allowAdminMvpEdit: Boolean(masterStandings.allowAdminMvpEdit),
      allowAdminDataManager: Boolean(masterStandings.allowAdminDataManager),
      adminLinkToken: masterStandings.adminLinkToken ? String(masterStandings.adminLinkToken) : '',
      adminLinkRevoked: Boolean(masterStandings.adminLinkRevoked),
      ...(masterStandings.ingameHudVariant
        ? { ingameHudVariant: masterStandings.ingameHudVariant }
        : {}),
    },
  };
}

/** Merge only Link Admin's standings edits onto the latest Master room config so Master flags/design are never overwritten. */
function mergeLinkAdminStandingsIntoMasterConfig(masterConfig, adminConfig) {
  if (!masterConfig?.sponsors) return adminConfig;
  if (!adminConfig?.standings) return masterConfig;
  const masterSt = masterConfig.standings || {};
  const adminSt = adminConfig.standings || {};
  return {
    ...masterConfig,
    standings: {
      ...masterSt,
      rows: adminSt.rows,
      matches: adminSt.matches,
      activeMatchIdx: adminSt.activeMatchIdx,
      matchLabel: adminSt.matchLabel,
      posterDate: adminSt.posterDate,
      lastElimNotice: adminSt.lastElimNotice,
      ...(typeof adminSt.showTeamIgns === 'boolean' ? { showTeamIgns: adminSt.showTeamIgns } : {}),
    },
  };
}

const TOOL_TABS = [
  { id: 'roi-calibrator', label: 'ROI Calibrator', Icon: Crosshair },
  { id: 'adb-calibrator', label: 'ADB Scroll', Icon: Smartphone },
  { id: 'dataset-labeler', label: 'Dataset Labeler', Icon: Tag },
  { id: 'engine-roster', label: 'ONNX Engine & Roster', Icon: Cpu },
  { id: 'vision-manager', label: 'AI Vision & Model', Icon: Eye },
  { id: 'self-test', label: 'Engine Self-Test', Icon: Activity },
  { id: 'data-manager', label: 'Data Manager · Storage', Icon: Database },
  { id: 'analytics', label: 'Analytics & Rekod', Icon: BarChart3 },
  { id: 'logs', label: 'Logs & Diagnostics', Icon: FileCode2 },
];
const TOOL_TAB_ID_SET = new Set(TOOL_TABS.map((t) => t.id));

const TABS = [
  { id: 'profiles', label: 'Overview & Profiles', Icon: LayoutGrid },
  { id: 'properties', label: 'OBS Studio & Stage', Icon: Monitor },
  { id: 'standings', label: 'Standings Live', Icon: Trophy },
  { id: 'live-capture', label: 'Live Capture (Dual Emulator)', Icon: Video },
  { id: 'ocr-scanner', label: 'OCR Scanner (SS1–SS7)', Icon: ScanText },
  { id: 'poster-editor', label: 'Poster Editor', Icon: Palette },
  { id: 'anim-studio', label: 'Animation Studio', Icon: Film },
  { id: 'caster-deck', label: 'Caster Deck', Icon: Tv },
  { id: 'tools', label: 'Tools (AI, Calibrator, Data & Logs)', Icon: Wrench, dividerBefore: true },
  { id: 'sponsors', label: 'Sponsor & Loop', Icon: Sparkles },
  { id: 'obs', label: 'Settings & OBS Export', Icon: Settings },
];

const MASTER1_ACCENT_PRESETS = [
  { label: 'Ungu', hex: '#250B3B' },
  { label: 'Biru Gelap', hex: '#0F172A' },
  { label: 'Merah', hex: '#7F1D1D' },
  { label: 'Hijau', hex: '#064E3B' },
  { label: 'Emas Gelap', hex: '#78350F' },
  { label: 'Hitam', hex: '#18181B' },
];

const MASTER1_COLUMN_SLOTS = [
  { label: 'Rank', textKey: 'ingameRankTextColor', bgKey: 'ingameRankBgColor', hdrBgKey: 'ingameHeaderRankBgColor', widthKey: 'ingameRankW', fontKey: 'ingameRankFontPx', opacityKey: 'ingameRankBgOpacity', alignKey: 'ingameRankTextAlign', defAlign: 'center', minW: 24, maxW: 100, defW: 34 },
  { label: 'Team', textKey: 'ingameTeamTextColor', bgKey: 'ingameTeamBgColor', hdrBgKey: 'ingameHeaderTeamBgColor', widthKey: 'ingameTeamW', fontKey: 'ingameTeamFontPx', opacityKey: 'ingameTeamBgOpacity', alignKey: 'ingameTeamTextAlign', defAlign: 'left', minW: 90, maxW: 360, defW: 170 },
  { label: 'ELM', textKey: 'ingameElmTextColor', bgKey: 'ingameElmBgColor', hdrBgKey: 'ingameHeaderElmBgColor', widthKey: 'ingameElmW', fontKey: 'ingameElmFontPx', opacityKey: 'ingameElmBgOpacity', alignKey: 'ingameElmTextAlign', defAlign: 'center', minW: 36, maxW: 130, defW: 64 },
  { label: 'PTS', textKey: 'ingamePtsTextColor', bgKey: 'ingamePtsBgColor', hdrBgKey: 'ingameHeaderPtsBgColor', widthKey: 'ingamePtsW', fontKey: 'ingamePtsFontPx', opacityKey: 'ingamePtsBgOpacity', alignKey: 'ingamePtsTextAlign', defAlign: 'center', minW: 36, maxW: 130, defW: 64 },
];

const MASTER1_FONT_PRESETS = OVERLAY_FONT_PRESETS;

function computeMasterStatsTintHex(accentHex) {
  const m = String(accentHex || '').trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return '#221032';
  const n = parseInt(m[1], 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * 0.72 + 8));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * 0.72 + 8));
  const b = Math.min(255, Math.round((n & 255) * 0.72 + 12));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const PMGC_ELIM_COLOR_PRESETS = [
  { label: 'Merah PMGC', hex: '#CF1C27' },
  { label: 'Ungu', hex: '#6D28D9' },
  { label: 'Biru', hex: '#1D4ED8' },
  { label: 'Hijau', hex: '#059669' },
  { label: 'Emas / Oren', hex: '#D97706' },
  { label: 'Pink', hex: '#DB2777' },
  { label: 'Hitam', hex: '#27272A' },
];

const STINGER_STYLES = [
  {
    value: 'pmgc-diy',
    name: 'PMGC Kinetic DIY',
    desc: 'Animasi bilah pepenjuru split ala PMGC dengan halftone & warna DIY Esports',
  },
  {
    value: 'waze-wave',
    name: 'Ombak Waze Halftone',
    desc: 'Gelombang cecair melengkung ungu, hijau & kuning halftone mengalir lembut',
  },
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

function syncScaledSizer(sizerEl, contentEl, zoom) {
  if (!sizerEl || !contentEl) return;
  const bw = contentEl.offsetWidth;
  const bh = contentEl.offsetHeight;
  if (bw > 0 && bh > 0) {
    sizerEl.style.width = `${Math.ceil(bw * zoom)}px`;
    sizerEl.style.height = `${Math.ceil(bh * zoom)}px`;
  }
}

/** Attach 60fps focal-point pinch-to-zoom (touch + Safari gesture + Ctrl/Cmd+Scroll) cleanly onto any scrollable container. */
function attachPinchWheelZoom(
  scrollEl,
  zoomRef,
  pinchRef,
  updateFn,
  { min = 0.35, max = 2.5, getContentEl, getSizerEl, wheelZoomDirect = false, onMetricsChange } = {}
) {
  if (!scrollEl) return undefined;
  const clampZoom = (v) => Math.max(min, Math.min(max, Math.round(Number(v) * 100) / 100));
  const getPinchInfo = (touches) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return {
      dist: Math.max(10, Math.hypot(dx, dy)),
      clientX: (touches[0].clientX + touches[1].clientX) / 2,
      clientY: (touches[0].clientY + touches[1].clientY) / 2,
    };
  };

  let rafId = 0;
  let pendingFrame = null;

  const applyZoomWithAnchor = (nextZ, focalClientX, focalClientY, anchorX, anchorY) => {
    const sizerEl = getSizerEl?.() || scrollEl.firstElementChild;
    const contentEl = getContentEl?.() || sizerEl?.firstElementChild || scrollEl.firstElementChild;
    zoomRef.current = nextZ;
    if (contentEl) {
      contentEl.style.transformOrigin = '0 0';
      contentEl.style.transform = `scale(${nextZ})`;
      syncScaledSizer(sizerEl, contentEl, nextZ);
    }
    if (typeof anchorX === 'number' && typeof anchorY === 'number') {
      const rect = scrollEl.getBoundingClientRect();
      const midX = focalClientX - rect.left;
      const midY = focalClientY - rect.top;
      scrollEl.scrollLeft = Math.max(0, anchorX * nextZ - midX);
      scrollEl.scrollTop = Math.max(0, anchorY * nextZ - midY);
    }
    onMetricsChange?.();
  };

  syncScaledSizer(getSizerEl?.(), getContentEl?.(), zoomRef.current || 1);
  onMetricsChange?.();
  let ro = null;
  const contentAtMount = getContentEl?.();
  if (contentAtMount && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      syncScaledSizer(getSizerEl?.(), contentAtMount, zoomRef.current || 1);
      onMetricsChange?.();
    });
    ro.observe(contentAtMount);
    ro.observe(scrollEl);
  }

  const schedulePinchFrame = (nextZ, focalClientX, focalClientY, anchorX, anchorY) => {
    pendingFrame = { nextZ, focalClientX, focalClientY, anchorX, anchorY };
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!pendingFrame) return;
      const f = pendingFrame;
      pendingFrame = null;
      applyZoomWithAnchor(f.nextZ, f.focalClientX, f.focalClientY, f.anchorX, f.anchorY);
    });
  };

  const onWheel = (e) => {
    const isPcDesktop =
      wheelZoomDirect &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 768 &&
      (!window.matchMedia || window.matchMedia('(pointer: fine)').matches);
    const isDirectVerticalWheel =
      isPcDesktop && Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0;
    if (!e.ctrlKey && !e.metaKey && !isDirectVerticalWheel) return;
    e.preventDefault();
    const curZ = zoomRef.current || 1;
    const rect = scrollEl.getBoundingClientRect();
    const midX = e.clientX - rect.left;
    const midY = e.clientY - rect.top;
    const anchorX = (scrollEl.scrollLeft + midX) / curZ;
    const anchorY = (scrollEl.scrollTop + midY) / curZ;
    const nextZ = clampZoom(curZ * (e.deltaY < 0 ? 1.08 : 0.92));
    applyZoomWithAnchor(nextZ, e.clientX, e.clientY, anchorX, anchorY);
    updateFn(nextZ);
  };

  const onTouchStart = (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      scrollEl.style.touchAction = 'none';
      const info = getPinchInfo(e.touches);
      const startZoom = zoomRef.current || 1;
      const rect = scrollEl.getBoundingClientRect();
      pinchRef.current = {
        startDist: info.dist,
        startZoom,
        anchorX: (scrollEl.scrollLeft + (info.clientX - rect.left)) / startZoom,
        anchorY: (scrollEl.scrollTop + (info.clientY - rect.top)) / startZoom,
      };
    }
  };

  const onTouchMove = (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const info = getPinchInfo(e.touches);
      if (!pinchRef.current) {
        const startZoom = zoomRef.current || 1;
        const rect = scrollEl.getBoundingClientRect();
        pinchRef.current = {
          startDist: info.dist,
          startZoom,
          anchorX: (scrollEl.scrollLeft + (info.clientX - rect.left)) / startZoom,
          anchorY: (scrollEl.scrollTop + (info.clientY - rect.top)) / startZoom,
        };
      }
      const nextZ = clampZoom(pinchRef.current.startZoom * (info.dist / pinchRef.current.startDist));
      schedulePinchFrame(nextZ, info.clientX, info.clientY, pinchRef.current.anchorX, pinchRef.current.anchorY);
    }
  };

  const finishPinch = (e) => {
    if (e?.touches && e.touches.length >= 2) return;
    if (pinchRef.current) {
      scrollEl.style.touchAction = 'pan-x pan-y';
      pinchRef.current = null;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pendingFrame) {
        const f = pendingFrame;
        pendingFrame = null;
        applyZoomWithAnchor(f.nextZ, f.focalClientX, f.focalClientY, f.anchorX, f.anchorY);
      }
      updateFn(zoomRef.current);
    }
  };

  // iOS Safari WebKit native gesture fallback
  let gestureStartZoom = null;
  const onGestureStart = (e) => {
    e.preventDefault();
    gestureStartZoom = zoomRef.current || 1;
  };
  const onGestureChange = (e) => {
    if (gestureStartZoom == null) return;
    e.preventDefault();
    const nextZ = clampZoom(gestureStartZoom * (Number(e.scale) || 1));
    schedulePinchFrame(nextZ, 0, 0, null, null);
  };
  const onGestureEnd = (e) => {
    if (gestureStartZoom == null) return;
    e.preventDefault();
    gestureStartZoom = null;
    updateFn(zoomRef.current);
  };

  scrollEl.style.touchAction = 'pan-x pan-y';
  const preventDocPinch = (e) => {
    if (pinchRef.current && e.touches && e.touches.length >= 2) {
      e.preventDefault();
    }
  };
  scrollEl.addEventListener('wheel', onWheel, { passive: false });
  scrollEl.addEventListener('touchstart', onTouchStart, { passive: false });
  scrollEl.addEventListener('touchmove', onTouchMove, { passive: false });
  scrollEl.addEventListener('touchend', finishPinch, { passive: true });
  scrollEl.addEventListener('touchcancel', finishPinch, { passive: true });
  document.addEventListener('touchmove', preventDocPinch, { passive: false });
  scrollEl.addEventListener('gesturestart', onGestureStart, { passive: false });
  scrollEl.addEventListener('gesturechange', onGestureChange, { passive: false });
  scrollEl.addEventListener('gestureend', onGestureEnd, { passive: false });
  return () => {
    scrollEl.style.touchAction = 'pan-x pan-y';
    if (ro) ro.disconnect();
    if (rafId) cancelAnimationFrame(rafId);
    scrollEl.removeEventListener('wheel', onWheel);
    scrollEl.removeEventListener('touchstart', onTouchStart);
    scrollEl.removeEventListener('touchmove', onTouchMove);
    scrollEl.removeEventListener('touchend', finishPinch);
    scrollEl.removeEventListener('touchcancel', finishPinch);
    document.removeEventListener('touchmove', preventDocPinch);
    scrollEl.removeEventListener('gesturestart', onGestureStart);
    scrollEl.removeEventListener('gesturechange', onGestureChange);
    scrollEl.removeEventListener('gestureend', onGestureEnd);
  };
}

function handleZoomShortcutKeyDown(e, updateFn, resetVal = 1) {
  if (!e.ctrlKey && !e.metaKey) return;
  if (e.key === '=' || e.key === '+') {
    e.preventDefault();
    updateFn((prev) => Math.round((prev + 0.1) * 10) / 10);
  } else if (e.key === '-') {
    e.preventDefault();
    updateFn((prev) => Math.round((prev - 0.1) * 10) / 10);
  } else if (e.key === '0') {
    e.preventDefault();
    updateFn(resetVal);
  }
}

function DraftNumberInput({ value, min = 0, max = 999, onCommit, className = '', ...rest }) {
  const [focused, setFocused] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(String(value ?? 0));

  const commitRaw = (rawText) => {
    if (!dirty) return;
    setDirty(false);
    const parsed = Number(rawText);
    const finalVal =
      String(rawText).trim() === '' || !Number.isFinite(parsed)
        ? min
        : Math.max(min, Math.min(max, Math.trunc(parsed)));
    setDraft(String(finalVal));
    if (finalVal !== Number(value)) {
      onCommit(finalVal);
    }
  };

  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={focused && dirty ? draft : String(value ?? 0)}
      onFocus={(e) => {
        setDirty(false);
        setFocused(true);
        setDraft(String(value ?? 0));
        rest.onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDirty(true);
        setDraft(raw);
        if (raw === '' || raw === '-') return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          onCommit(Math.max(min, Math.min(max, Math.trunc(parsed))));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitRaw(draft);
          e.currentTarget.blur();
        }
        rest.onKeyDown?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        commitRaw(draft);
        rest.onBlur?.(e);
      }}
      className={className}
    />
  );
}

/** Spreadsheet cell with full Google Sheets keyboard navigation (Arrows, Enter/Shift+Enter, Tab/Shift+Tab, Esc). */
function SheetCellInput({
  cellRef,
  kind = 'text',
  value,
  maxRank = 25,
  takenValues = null,
  disabled = false,
  selected = false,
  onCommit,
  onNavigate,
  onCellMouseDown,
  onCellMouseEnter,
  className = '',
  placeholder = '',
  maxLength,
  'aria-label': ariaLabel,
}) {
  const formatDisplay = (v) => {
    if (kind === 'rank') {
      if (v === '' || v === null || v === undefined) return '';
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 ? String(Math.trunc(n)).padStart(2, '0') : '';
    }
    if (kind === 'kills') {
      if (v === '' || v === null || v === undefined) return '';
      const n = Number(v);
      return Number.isFinite(n) ? String(Math.max(0, Math.trunc(n))) : '';
    }
    if (kind === 'signed') {
      const n = Number(v);
      if (v === '' || v === null || v === undefined || !Number.isFinite(n) || Math.trunc(n) === 0) {
        return '';
      }
      return String(Math.trunc(n));
    }
    return String(v ?? '');
  };

  const formatEditable = (v) => {
    if (kind === 'rank') {
      if (v === '' || v === null || v === undefined) return '';
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 ? String(Math.trunc(n)) : '';
    }
    if (kind === 'kills') {
      if (v === '' || v === null || v === undefined) return '';
      const n = Number(v);
      return Number.isFinite(n) ? String(Math.max(0, Math.trunc(n))) : '';
    }
    if (kind === 'signed') {
      const n = Number(v);
      if (v === '' || v === null || v === undefined || !Number.isFinite(n) || Math.trunc(n) === 0) {
        return '';
      }
      return String(Math.trunc(n));
    }
    return String(v ?? '');
  };

  const [focused, setFocused] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(() => formatEditable(value));
  const dirtyRef = useRef(false);

  const commitIfDirty = () => {
    if (!dirty && !dirtyRef.current) return;
    dirtyRef.current = false;
    setDirty(false);
    if (kind === 'rank') {
      const clean = String(draft).replace(/[^0-9]/g, '');
      const parsed = Number(clean);
      const nextVal =
        clean === '' || !Number.isFinite(parsed) || parsed < 1
          ? ''
          : Math.min(maxRank, Math.trunc(parsed));
      setDraft(formatEditable(nextVal));
      if (nextVal !== (value === '' || value == null ? '' : Number(value))) {
        const ok = onCommit(nextVal);
        if (ok === false) {
          setDraft(formatEditable(value));
        }
      }
      return;
    }
    if (kind === 'kills') {
      const clean = String(draft).replace(/[^0-9]/g, '');
      const parsed = Number(clean);
      const nextVal = clean === '' || !Number.isFinite(parsed) ? '' : Math.min(999, Math.max(0, Math.trunc(parsed)));
      setDraft(nextVal === '' ? '' : String(nextVal));
      const curNorm = value === '' || value === null || value === undefined ? '' : Math.max(0, Number(value) || 0);
      if (nextVal !== curNorm) {
        onCommit(nextVal);
      }
      return;
    }
    if (kind === 'signed') {
      const clean = String(draft).trim();
      const parsed = Number(clean);
      const nextVal =
        clean === '' || clean === '-' || clean === '+' || !Number.isFinite(parsed)
          ? 0
          : Math.max(-999, Math.min(999, Math.trunc(parsed)));
      setDraft(nextVal === 0 ? '' : String(nextVal));
      if (nextVal !== (Number(value) || 0)) {
        onCommit(nextVal);
      }
      return;
    }
    const rawText = kind === 'tag' || kind === 'upperText' ? String(draft).toUpperCase() : String(draft);
    const nextText = typeof maxLength === 'number' ? rawText.slice(0, maxLength) : rawText;
    if (nextText !== String(value ?? '')) {
      onCommit(nextText);
    }
  };

  return (
    <input
      ref={cellRef}
      type="text"
      inputMode={kind === 'rank' || kind === 'kills' ? 'numeric' : 'text'}
      disabled={disabled}
      maxLength={kind === 'rank' ? 2 : kind === 'kills' ? 3 : kind === 'signed' ? 4 : maxLength}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={focused ? (dirty ? draft : formatEditable(value)) : formatDisplay(value)}
      onMouseDown={(e) => {
        onCellMouseDown?.(e);
      }}
      onMouseEnter={(e) => {
        onCellMouseEnter?.(e);
      }}
      onFocus={(e) => {
        dirtyRef.current = false;
        setDirty(false);
        setFocused(true);
        setDraft(formatEditable(value));
        // Select synchronously (NEVER in requestAnimationFrame!) so typing "15"
        // never gets interrupted by a delayed select() turning "15" into "5".
        try {
          if (e.currentTarget.value.length > 0) {
            e.currentTarget.select();
          }
        } catch {
          // Ignore selection errors on unmounted inputs
        }
      }}
      onChange={(e) => {
        const raw = e.target.value;
        dirtyRef.current = true;
        setDirty(true);
        if (kind === 'rank') {
          const clean = raw.replace(/[^0-9]/g, '').slice(0, 2);
          setDraft(clean);
          if (clean === '') {
            onCommit('');
          } else {
            const parsed = Number(clean);
            if (Number.isFinite(parsed) && parsed >= 1 && parsed <= maxRank) {
              const n = Math.trunc(parsed);
              // Allow typing multi-digit ranks like "18" when #1 is already occupied
              if (clean.length === 1 && n * 10 <= maxRank && takenValues?.has(n)) {
                return;
              }
              const ok = onCommit(n);
              if (ok === false) {
                setDraft(formatEditable(value));
                dirtyRef.current = false;
                setDirty(false);
              }
            }
          }
          return;
        }
        if (kind === 'kills') {
          const clean = raw.replace(/[^0-9]/g, '').slice(0, 3);
          setDraft(clean);
          if (clean === '') {
            onCommit('');
          } else {
            onCommit(Math.min(999, Math.max(0, Math.trunc(Number(clean)))));
          }
          return;
        }
        if (kind === 'signed') {
          const trimmed = raw.trim();
          const rawSign = trimmed.startsWith('-') ? '-' : trimmed.startsWith('+') ? '+' : '';
          const digits = trimmed.replace(/[^0-9]/g, '').slice(0, 3);
          const nextDraft = `${rawSign}${digits}`;
          setDraft(nextDraft);
          if (nextDraft === '') {
            onCommit(0);
          } else if (digits !== '') {
            const parsed = Number(nextDraft);
            if (Number.isFinite(parsed)) {
              onCommit(Math.max(-999, Math.min(999, Math.trunc(parsed))));
            }
          }
          return;
        }
        const nextStr = kind === 'tag' || kind === 'upperText' ? raw.toUpperCase() : raw;
        setDraft(nextStr);
        onCommit(typeof maxLength === 'number' ? nextStr.slice(0, maxLength) : nextStr);
      }}
      onKeyDown={(e) => {
        const el = e.currentTarget;
        const valLen = el.value.length;
        const allSelected = el.selectionStart === 0 && el.selectionEnd === valLen;
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          commitIfDirty();
          onNavigate?.('up');
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          commitIfDirty();
          onNavigate?.('down');
        } else if (e.key === 'Enter') {
          e.preventDefault();
          commitIfDirty();
          onNavigate?.(e.shiftKey ? 'up' : 'down');
        } else if (e.key === 'Tab') {
          e.preventDefault();
          commitIfDirty();
          onNavigate?.(e.shiftKey ? 'prev' : 'next');
        } else if (e.key === 'ArrowLeft' && (allSelected || (el.selectionStart === 0 && el.selectionEnd === 0))) {
          e.preventDefault();
          commitIfDirty();
          onNavigate?.('left');
        } else if (e.key === 'ArrowRight' && (allSelected || (el.selectionStart === valLen && el.selectionEnd === valLen))) {
          e.preventDefault();
          commitIfDirty();
          onNavigate?.('right');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          dirtyRef.current = false;
          setDirty(false);
          setDraft(formatEditable(value));
          el.blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitIfDirty();
      }}
      data-sheet-selected={selected ? 'true' : undefined}
      className={`${className}${selected ? ' !bg-sky-500/20 !ring-1 !ring-inset !ring-sky-400/80' : ''}`}
    />
  );
}

export default function OverlayMotionStudioView({
  ownerEmail = null,
  ownerUserId = null,
  mode = 'studio',
  onOpenAuth = null,
  hasAppUpdate = false,
  isRefreshingApp = false,
  onRefreshApp = null,
}) {
  const route = useMemo(() => parseObsRouteParams(), []);
  const isStandingsOnly = !route.isObs && mode === 'standings';
  const isCasterOnly = !route.isObs && mode === 'caster';
  const isExternalRoomMode = isStandingsOnly || isCasterOnly;
  const isOwnerAdmin = isMasterOverlayOwner(ownerEmail);
  const isDerhakaMaster = isDerhakaMasterAccount(ownerEmail);
  const visibleTabs = useMemo(
    () =>
      isDerhakaMaster
        ? TABS.filter((t) => t.id !== 'sponsors').map((t) =>
            t.id === 'obs' ? { ...t, label: 'OBS Link' } : t
          )
        : TABS,
    [isDerhakaMaster]
  );
  const accountScopeKey = String(ownerUserId || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 20);
  const accountProfilesRoomId = getAccountCloudProfilesRoomId(ownerUserId, ownerEmail);
  const [selectedProfileRoomId, setSelectedProfileRoomId] = useState(null);
  const roomId = useMemo(() => {
    if (isExternalRoomMode) {
      return route.roomId || (isOwnerAdmin ? getOrCreateSyncRoomId(ownerEmail, ownerUserId) : null);
    }
    if (route.isObs) {
      return route.roomId || getOrCreateSyncRoomId(ownerEmail, ownerUserId);
    }
    return selectedProfileRoomId || route.roomId || getOrCreateSyncRoomId(ownerEmail, ownerUserId);
  }, [
    isExternalRoomMode,
    route.isObs,
    route.roomId,
    isOwnerAdmin,
    ownerEmail,
    ownerUserId,
    selectedProfileRoomId,
  ]);
  const [standingsReady, setStandingsReady] = useState(!isExternalRoomMode);
  const [config, setConfig] = useState(() => {
    if (!route.isObs && !isExternalRoomMode && route.roomId) {
      const roomBackup = loadRoomLocalBackup(route.roomId);
      if (roomBackup?.config?.sponsors) return roomBackup.config;
    }
    return route.initialConfig;
  });
  const [umTheme, setUmTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      return window.localStorage.getItem('scrimhub_um_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const toggleUmTheme = useCallback(() => {
    setUmTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try {
        window.localStorage.setItem('scrimhub_um_theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [activeTab, setActiveTab] = useState(() => {
    if (!route.isObs && mode !== 'standings' && !route.roomId) return 'profiles';
    return isDerhakaMaster ? 'standings' : 'properties';
  });
  const [studioRightDockTab, setStudioRightDockTab] = useState('properties');
  const [studioDockWidth, setStudioDockWidth] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('scrimhub_studio_dock_width_v1'));
      return Number.isFinite(saved) && saved >= 300 && saved <= 860 ? saved : 390;
    } catch {
      return 390;
    }
  });
  const studioSplitContainerRef = useRef(null);
  const updateStudioDockWidth = useCallback((nextOrUpdater) => {
    setStudioDockWidth((prev) => {
      const raw = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      const containerW = studioSplitContainerRef.current?.clientWidth || 1360;
      const maxAllowed = Math.min(860, Math.max(420, containerW - 360));
      const clamped = Math.max(300, Math.min(maxAllowed, Math.round(Number(raw) || 390)));
      try {
        window.localStorage.setItem('scrimhub_studio_dock_width_v1', String(clamped));
      } catch {
        // Ignore storage failures
      }
      return clamped;
    });
  }, []);
  const handleDockResizeStart = useCallback(
    (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      const onMove = (ev) => {
        const rect = studioSplitContainerRef.current?.getBoundingClientRect();
        if (!rect) return;
        updateStudioDockWidth(rect.right - ev.clientX);
      };
      const onUp = () => {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [updateStudioDockWidth]
  );
  const [casterFreeNote, setCasterFreeNote] = useState('');
  const [casterNotesList, setCasterNotesList] = useState([]);
  const [casterNoteDraft, setCasterNoteDraft] = useState('');
  const [casterAlertInput, setCasterAlertInput] = useState('');
  const [localCasterAlert, setLocalCasterAlert] = useState(null);
  const DEFAULT_CASTER_FLOATS = useMemo(
    () => ({
      standings: { open: false, x: 64, y: 64, w: 540, h: 560, z: 62, fontScale: 1 },
      kills: { open: false, x: 620, y: 64, w: 360, h: 220, z: 63, fontScale: 1 },
      alerts: { open: false, x: 620, y: 298, w: 360, h: 165, z: 64, fontScale: 1 },
      notes: { open: false, x: 620, y: 478, w: 360, h: 320, z: 65, fontScale: 1 },
    }),
    []
  );
  const [casterFloats, setCasterFloats] = useState(DEFAULT_CASTER_FLOATS);
  const persistCasterFloats = useCallback(
    (nextOrUpdater) => {
      setCasterFloats((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        const scope = roomId || 'default';
        try {
          window.localStorage.setItem(`scrimhub_caster_floats_v1_${scope}`, JSON.stringify(next));
        } catch {
          // Ignore storage failure
        }
        return next;
      });
    },
    [roomId]
  );
  const bringFloatToFront = useCallback(
    (panelId) => {
      persistCasterFloats((prev) => {
        const maxZ = Math.max(62, ...Object.values(prev).map((p) => Number(p?.z) || 62));
        return {
          ...prev,
          [panelId]: { ...prev[panelId], z: Math.min(84, maxZ + 1) },
        };
      });
    },
    [persistCasterFloats]
  );
  const toggleFloatPanel = useCallback(
    (panelId, forceOpen) => {
      persistCasterFloats((prev) => {
        const cur = prev[panelId] || DEFAULT_CASTER_FLOATS[panelId];
        const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !cur.open;
        const maxZ = Math.max(62, ...Object.values(prev).map((p) => Number(p?.z) || 62));
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        return {
          ...prev,
          [panelId]: {
            ...cur,
            open: nextOpen,
            x: Math.max(8, Math.min(vw - 260, cur.x)),
            y: Math.max(8, Math.min(vh - 140, cur.y)),
            z: Math.min(84, maxZ + 1),
          },
        };
      });
    },
    [DEFAULT_CASTER_FLOATS, persistCasterFloats]
  );
  const startFloatDrag = useCallback(
    (panelId, e) => {
      if (e.button !== 0) return;
      if (e.target?.closest?.('button,input,textarea,a,select')) return;
      e.preventDefault();
      bringFloatToFront(panelId);
      const cur = casterFloats[panelId];
      if (!cur) return;
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = cur.x;
      const origY = cur.y;
      const onMove = (ev) => {
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const nx = Math.max(6, Math.min(vw - 140, Math.round(origX + (ev.clientX - startX))));
        const ny = Math.max(6, Math.min(vh - 48, Math.round(origY + (ev.clientY - startY))));
        persistCasterFloats((prev) => ({
          ...prev,
          [panelId]: { ...prev[panelId], x: nx, y: ny },
        }));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [bringFloatToFront, casterFloats, persistCasterFloats]
  );
  const startFloatResize = useCallback(
    (panelId, axes, e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      bringFloatToFront(panelId);
      const cur = casterFloats[panelId];
      if (!cur) return;
      const startX = e.clientX;
      const startY = e.clientY;
      const origW = cur.w;
      const origH = cur.h;
      const onMove = (ev) => {
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const nw = axes.includes('x')
          ? Math.max(250, Math.min(vw - cur.x - 8, Math.round(origW + (ev.clientX - startX))))
          : origW;
        const nh = axes.includes('y')
          ? Math.max(135, Math.min(vh - cur.y - 8, Math.round(origH + (ev.clientY - startY))))
          : origH;
        persistCasterFloats((prev) => ({
          ...prev,
          [panelId]: { ...prev[panelId], w: nw, h: nh },
        }));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [bringFloatToFront, casterFloats, persistCasterFloats]
  );
  const [standingsAccessMenuOpen, setStandingsAccessMenuOpen] = useState(false);
  const [standingsMoreMenuOpen, setStandingsMoreMenuOpen] = useState(false);
  const standingsAccessMenuRef = useRef(null);
  const standingsMoreMenuRef = useRef(null);
  const [syncLogEntries, setSyncLogEntries] = useState(() => [
    {
      id: `boot-${Date.now()}`,
      ts: Date.now(),
      source: 'STATION',
      level: 'info',
      text: 'Overlay Station sedia digunakan.',
    },
  ]);
  const appendSyncLog = useCallback((source, text, level = 'info') => {
    setSyncLogEntries((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ts: Date.now(), source, level, text },
      ...prev.slice(0, 39),
    ]);
  }, []);
  const [profileSearch, setProfileSearch] = useState('');
  const [showCreateProfileForm, setShowCreateProfileForm] = useState(false);
  const [renamingPresetId, setRenamingPresetId] = useState(null);
  const [renamingPresetName, setRenamingPresetName] = useState('');

  useEffect(() => {
    if (isDerhakaMaster && activeTab === 'sponsors') {
      setActiveTab('standings');
    }
  }, [isDerhakaMaster, activeTab]);

  useEffect(() => {
    setStandingsAccessMenuOpen(false);
    setStandingsMoreMenuOpen(false);
  }, [activeTab]);

  useEffect(() => {
    if (!standingsAccessMenuOpen && !standingsMoreMenuOpen) return undefined;
    const onDown = (e) => {
      if (
        standingsAccessMenuOpen &&
        standingsAccessMenuRef.current &&
        !standingsAccessMenuRef.current.contains(e.target)
      ) {
        setStandingsAccessMenuOpen(false);
      }
      if (
        standingsMoreMenuOpen &&
        standingsMoreMenuRef.current &&
        !standingsMoreMenuRef.current.contains(e.target)
      ) {
        setStandingsMoreMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setStandingsAccessMenuOpen(false);
        setStandingsMoreMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [standingsAccessMenuOpen, standingsMoreMenuOpen]);
  const [inspectorFocus, setInspectorFocus] = useState('source');
  const [backdrop, setBackdrop] = useState('erangel');
  const [customBackdropUrl, setCustomBackdropUrl] = useState(null);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [selectedSourceId, setSelectedSourceId] = useState(() => {
    const sc =
      (route.initialConfig.scenes || []).find(
        (s) => s.id === route.initialConfig.activeSceneId
      ) || route.initialConfig.scenes?.[0];
    return sc?.sources?.[0]?.id || null;
  });
  const [editingSponsorImgId, setEditingSponsorImgId] = useState(null);
  const [addSourceMenuOpen, setAddSourceMenuOpen] = useState(false);
  const [draggingSourceId, setDraggingSourceId] = useState(null);
  const [dragOverSource, setDragOverSource] = useState(null);
  const [saveState, setSaveState] = useState({ ok: true, savedAt: Date.now(), error: null });
  const [dbSyncState, setDbSyncState] = useState({ status: 'syncing', error: null });
  const [userPresets, setUserPresets] = useState(() => loadUserPresets(ownerUserId, ownerEmail));
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [copiedCardLinkKey, setCopiedCardLinkKey] = useState(null);
  const [gateHydrating, setGateHydrating] = useState(
    () => !route.isObs && mode !== 'standings' && !route.roomId
  );
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetSavedFlash, setPresetSavedFlash] = useState(false);
  const [pmgcPinnedWidgetKey, setPmgcPinnedWidgetKey] = useState(null);
  const [pmgcTestEvent, setPmgcTestEvent] = useState(null);
  const [wwcdBumperEvent, setWwcdBumperEvent] = useState(null);
  const [overallReplaySignal, setOverallReplaySignal] = useState(0);
  const [todaysMatchesReplaySignal, setTodaysMatchesReplaySignal] = useState(0);
  const [iklanBreaktimeReplaySignal, setIklanBreaktimeReplaySignal] = useState(0);
  const [craftSyncBusy, setCraftSyncBusy] = useState(false);
  const [craftSyncMsg, setCraftSyncMsg] = useState('');
  const [craftSyncKind, setCraftSyncKind] = useState('info'); // 'info' | 'ok' | 'warn' | 'error'
  const [craftHealth, setCraftHealth] = useState('idle'); // 'idle' | 'ready' | 'no-pc' | 'no-bridge'
  const [selectedOverallBlock, setSelectedOverallBlock] = useState('all');
  const [playerCutoutOpen, setPlayerCutoutOpen] = useState(false);
  const [playerCutoutRowId, setPlayerCutoutRowId] = useState(null);
  const [pmgcResetSignal, setPmgcResetSignal] = useState(0);
  const [newPresetName, setNewPresetName] = useState('');
  const [newProfileGateName, setNewProfileGateName] = useState('');
  const [newProfileGateBase, setNewProfileGateBase] = useState('blank');
  const [loopPaused, setLoopPaused] = useState(false);
  const [stingerRunKey, setStingerRunKey] = useState(0);
  const [stingerActive, setStingerActive] = useState(false);
  const [activeSponsorIdx, setActiveSponsorIdx] = useState(0);
  const [copiedTopUrl, setCopiedTopUrl] = useState(false);
  const [copiedPhoneUrl, setCopiedPhoneUrl] = useState(false);
  const [copiedStandingsUrl, setCopiedStandingsUrl] = useState(false);
  const [copiedCasterUrl, setCopiedCasterUrl] = useState(false);
  const [standingsLinkNotice, setStandingsLinkNotice] = useState('');
  const [copiedSceneId, setCopiedSceneId] = useState(null);

  // Scene switcher local states
  const [addingScene, setAddingScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [newSceneKind, setNewSceneKind] = useState('custom');

  // Sponsor panel local states
  const [dragOverId, setDragOverId] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [videoUploading, setVideoUploading] = useState(false);
  const [standingsSearch, setStandingsSearch] = useState('');
  const standingsInputMode = 'sheets';
  const [sheetsViewScope, setSheetsViewScope] = useState('match'); // 'match' | 'all'
  const [sheetsZoom, setSheetsZoom] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('scrimhub_sheets_zoom_v1'));
      return Number.isFinite(saved) && saved >= 0.35 && saved <= 2.5 ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [sheetsPan, setSheetsPan] = useState({ x: 0, maxX: 0, y: 0, maxY: 0 });
  const [casterShowFullName, setCasterShowFullName] = useState(false);
  const [casterShowIgn, setCasterShowIgn] = useState(false);
  const [casterScale, setCasterScale] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('scrimhub_caster_scale_v1'));
      return Number.isFinite(saved) && saved >= 0.35 && saved <= 2.5 ? saved : 0.9;
    } catch {
      return 0.9;
    }
  });
  const [showStandingsIgn, setShowStandingsIgn] = useState(true);
  const [showStandingsLogo, setShowStandingsLogo] = useState(true);
  const [showStandingsFlag, setShowStandingsFlag] = useState(true);
  const isDesktopApp = useMemo(() => isDesktopOverlayApp(), []);
  const [syncMode, setSyncMode] = useState(() => getOverlaySyncMode());
  const [obsDomainMode, setObsDomainMode] = useState(() =>
    getOverlaySyncMode() === 'local' ? 'local' : 'production'
  );
  const obsForceLocal = obsDomainMode === 'local';
  const isLocalOnlyMode = (isDesktopApp || Boolean(route.isLocal)) && syncMode === 'local';
  const handleToggleSyncMode = useCallback((nextMode) => {
    const clean = setOverlaySyncMode(nextMode);
    setSyncMode(clean);
    setObsDomainMode(clean === 'local' ? 'local' : 'production');
  }, []);

  const prevLoggedSyncRef = useRef('');
  useEffect(() => {
    const key = `${roomId}:${dbSyncState.status}:${dbSyncState.error || ''}`;
    if (prevLoggedSyncRef.current === key) return;
    prevLoggedSyncRef.current = key;
    if (dbSyncState.status === 'synced') {
      appendSyncLog(isLocalOnlyMode ? 'LOCAL' : 'CLOUD', `Room ${roomId} disegerakkan.`, 'ok');
    } else if (dbSyncState.status === 'error') {
      appendSyncLog('SYNC', dbSyncState.error || 'Ralat segerak pangkalan data.', 'error');
    }
  }, [dbSyncState.status, dbSyncState.error, roomId, isLocalOnlyMode, appendSyncLog]);

  // Hydrate persistent Caster Deck notes & floating panel layout per roomId
  useEffect(() => {
    const scope = roomId || 'default';
    try {
      setCasterFreeNote(window.localStorage.getItem(`scrimhub_caster_scratch_v1_${scope}`) || '');
      const rawList = window.localStorage.getItem(`scrimhub_caster_notes_v1_${scope}`);
      const parsed = rawList ? JSON.parse(rawList) : [];
      setCasterNotesList(Array.isArray(parsed) ? parsed : []);
      const rawFloats = window.localStorage.getItem(`scrimhub_caster_floats_v1_${scope}`);
      if (rawFloats) {
        const pf = JSON.parse(rawFloats);
        setCasterFloats({
          standings: { ...DEFAULT_CASTER_FLOATS.standings, ...(pf?.standings || {}) },
          kills: { ...DEFAULT_CASTER_FLOATS.kills, ...(pf?.kills || {}) },
          alerts: { ...DEFAULT_CASTER_FLOATS.alerts, ...(pf?.alerts || {}) },
          notes: { ...DEFAULT_CASTER_FLOATS.notes, ...(pf?.notes || {}) },
        });
      } else {
        setCasterFloats(DEFAULT_CASTER_FLOATS);
      }
    } catch {
      setCasterFreeNote('');
      setCasterNotesList([]);
      setCasterFloats(DEFAULT_CASTER_FLOATS);
    }
  }, [roomId, DEFAULT_CASTER_FLOATS]);

  const handleChangeCasterFreeNote = useCallback(
    (val) => {
      setCasterFreeNote(val);
      const scope = roomId || 'default';
      try {
        window.localStorage.setItem(`scrimhub_caster_scratch_v1_${scope}`, val);
      } catch {
        // Ignore storage failure
      }
    },
    [roomId]
  );

  const persistCasterNotesList = useCallback(
    (nextList) => {
      setCasterNotesList(nextList);
      const scope = roomId || 'default';
      try {
        window.localStorage.setItem(`scrimhub_caster_notes_v1_${scope}`, JSON.stringify(nextList));
      } catch {
        // Ignore storage failure
      }
    },
    [roomId]
  );
  const [standingsSubView, setStandingsSubView] = useState(() => {
    try {
      const view = new URLSearchParams(window.location.search).get('view');
      if (view === 'ocr') return 'ocr-scanner';
      if (view === 'manager') return 'data-manager';
    } catch {
      // Ignore query parse error
    }
    return 'standings';
  });
  useEffect(() => {
    if (!isStandingsOnly) return;
    if (
      (standingsSubView === 'poster' && config.standings?.allowAdminPosterView === false) ||
      (standingsSubView === 'mvp' && !config.standings?.allowAdminMvpEdit) ||
      (standingsSubView === 'data-manager' && !config.standings?.allowAdminDataManager)
    ) {
      setStandingsSubView('standings');
    }
  }, [
    isStandingsOnly,
    standingsSubView,
    config.standings?.allowAdminPosterView,
    config.standings?.allowAdminMvpEdit,
    config.standings?.allowAdminDataManager,
  ]);
  const [teamDirectory, setTeamDirectory] = useState(() =>
    loadLocalTeamDirectory(ownerUserId, ownerEmail)
  );
  const teamDirectoryRef = useRef(teamDirectory);
  const teamDirSaveTimerRef = useRef(null);
  const [logoCropTarget, setLogoCropTarget] = useState(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState('');
  const [autoCutLogoBg, setAutoCutLogoBg] = useState(() => {
    try {
      const saved = localStorage.getItem('scrimhub_auto_cut_logo_bg_v1');
      return saved == null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [dragOverLogoRowId, setDragOverLogoRowId] = useState(null);
  const dragOverLogoRowIdRef = useRef(null);
  const autoCutLogoBgRef = useRef(autoCutLogoBg);
  const standingsRowsRef = useRef([]);
  const [uploadingLogoRowId, setUploadingLogoRowId] = useState(null);
  const [logoQuickStatus, setLogoQuickStatus] = useState('');
  const logoQuickTimerRef = useRef(null);
  const [fontUploading, setFontUploading] = useState(false);
  const [fontUploadError, setFontUploadError] = useState('');
  const [selectedTeamFontRowId, setSelectedTeamFontRowId] = useState('__ALL__');
  const [isImportWaModalOpen, setIsImportWaModalOpen] = useState(false);
  const [importWaText, setImportWaText] = useState('');
  const [importWaError, setImportWaError] = useState('');
  const [elimNotice, setElimNotice] = useState([]);
  const [liveCaptureMounted, setLiveCaptureMounted] = useState(false);
  const [lastToolTab, setLastToolTab] = useState('roi-calibrator');
  const [liveCaptureSensor, setLiveCaptureSensor] = useState({
    isRunning: false,
    overall: 'ready',
    canRun: false,
    activeStreams: 0,
  });
  useEffect(() => {
    if (activeTab === 'live-capture') setLiveCaptureMounted(true);
    if (TOOL_TAB_ID_SET.has(activeTab)) setLastToolTab(activeTab);
  }, [activeTab]);
  const lastElimTriggeredAtRef = useRef(0);
  const enqueueElimNotice = useCallback((notice) => {
    if (!notice || !notice.triggeredAt) {
      setElimNotice([]);
      return;
    }
    const evKey = `${notice.teamId || notice.id || notice.teamName || 't'}:${notice.triggeredAt}`;
    setElimNotice((prev) => {
      const list = Array.isArray(prev) ? prev : prev ? [prev] : [];
      if (list.some((x) => `${x?.teamId || x?.id || x?.teamName || 't'}:${x?.triggeredAt}` === evKey)) {
        recordGlobalForensicEvent({
          category: 'OVERLAY_EVENT',
          action: 'OVERLAY_BLOCKED',
          reasonCode: 'ELIM_DEDUP_SKIPPED',
          priority: 'low',
          slot: notice.slot ?? null,
          teamName: notice.teamName || '',
          message: `Notifikasi Eliminated (${notice.teamName || '-'}) disekat (duplikat ${evKey})`,
          details: { evKey, rank: notice.rank ?? null, kills: notice.kills ?? null },
        });
        return list;
      }
      recordGlobalForensicEvent({
        category: 'OVERLAY_EVENT',
        action: 'OVERLAY_SHOWN',
        reasonCode: 'SHOWN_ELIM_NOTIFY',
        priority: 'normal',
        slot: notice.slot ?? null,
        teamName: notice.teamName || '',
        after: notice.rank ? `#${notice.rank} (${notice.kills ?? 0}K)` : `${notice.kills ?? 0}K`,
        message: `Notifikasi Eliminated MUNCUL di STAGE/OBS: ${notice.teamName || '-'} (#${notice.rank ?? '-'}, ${notice.kills ?? 0}K)`,
        details: { rank: notice.rank ?? null, kills: notice.kills ?? null, teamId: notice.teamId || '' },
      });
      return [...list.slice(-11), notice];
    });
  }, []);
  const [rankConflictNotice, setRankConflictNotice] = useState(null);
  const rankConflictTimerRef = useRef(null);
  const [undoCount, setUndoCount] = useState(0);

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
  const dbTimerRef = useRef(null);
  const dbRetryTimerRef = useRef(null);
  const saveSeqRef = useRef(0);
  const flushConfigToDbRef = useRef(null);
  const hasPendingDbSaveRef = useRef(false);
  const hasHydratedRef = useRef(false);
  const lastRemoteBroadcastAtRef = useRef(0);
  const lastLocalEditAtRef = useRef(0);
  const retryHydrateRef = useRef(null);
  const lastSavedJsonRef = useRef('');
  const latestConfigRef = useRef(config);
  const hasPickedInitialProfileRef = useRef(false);
  const undoStackRef = useRef([]);
  const lastUndoPushAtRef = useRef(0);
  const userPresetsRef = useRef(userPresets);
  const deletedPresetIdsRef = useRef([]);
  const tabRefs = useRef([]);
  const abortRef = useRef(null);
  const frameUploadInputRef = useRef(null);
  const imageUploadInputRef = useRef(null);
  const videoUploadInputRef = useRef(null);
  const teamLogoInputRef = useRef(null);
  const fontUploadInputRef = useRef(null);
  const pendingLogoRowRef = useRef(null);
  const addSourceMenuRef = useRef(null);
  const sheetCellRefs = useRef(new Map());
  const sheetDraggingRef = useRef(false);
  const [sheetRange, setSheetRange] = useState(null);
  const [sheetClipboardFlash, setSheetClipboardFlash] = useState('');
  useEffect(() => {
    const endDrag = () => {
      sheetDraggingRef.current = false;
    };
    window.addEventListener('mouseup', endDrag);
    return () => window.removeEventListener('mouseup', endDrag);
  }, []);
  useEffect(() => {
    setSheetRange(null);
  }, [sheetsViewScope]);
  const flashSheetClip = useCallback((msg) => {
    setSheetClipboardFlash(msg);
    window.setTimeout(() => setSheetClipboardFlash(''), 1800);
  }, []);
  const sheetsScrollContainerRef = useRef(null);
  const sheetsSizerRef = useRef(null);
  const sheetsTableRef = useRef(null);
  const sheetsZoomRef = useRef(sheetsZoom);
  const sheetsPinchRef = useRef(null);
  const casterViewportRef = useRef(null);
  const casterSizerRef = useRef(null);
  const casterBoardRef = useRef(null);
  const casterScaleRef = useRef(casterScale);
  const casterPinchRef = useRef(null);
  const standingsTopScrollRef = useRef(null);
  const standingsTableScrollRef = useRef(null);
  const standingsScrollSourceRef = useRef(null);
  const [standingsScrollUi, setStandingsScrollUi] = useState({
    overflows: false,
    canLeft: false,
    canRight: false,
    scrollWidth: 0,
  });

  const measureStandingsScroll = useCallback(() => {
    const el = standingsTableScrollRef.current;
    if (!el) return;
    if (standingsTopScrollRef.current && Math.abs(standingsTopScrollRef.current.scrollLeft - el.scrollLeft) > 1) {
      standingsTopScrollRef.current.scrollLeft = el.scrollLeft;
    }
    const overflows = el.scrollWidth - el.clientWidth > 4;
    const canLeft = el.scrollLeft > 4;
    const canRight = el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
    setStandingsScrollUi((prev) =>
      prev.overflows === overflows &&
      prev.canLeft === canLeft &&
      prev.canRight === canRight &&
      prev.scrollWidth === el.scrollWidth
        ? prev
        : { overflows, canLeft, canRight, scrollWidth: el.scrollWidth }
    );
  }, []);

  const syncStandingsScroll = useCallback(
    (source) => {
      const topEl = standingsTopScrollRef.current;
      const tableEl = standingsTableScrollRef.current;
      if (!tableEl) return;
      if (standingsScrollSourceRef.current && standingsScrollSourceRef.current !== source) {
        return;
      }
      standingsScrollSourceRef.current = source;
      if (source === 'top' && topEl) {
        tableEl.scrollLeft = topEl.scrollLeft;
      } else if (source === 'table' && topEl) {
        topEl.scrollLeft = tableEl.scrollLeft;
      }
      measureStandingsScroll();
      requestAnimationFrame(() => {
        if (standingsScrollSourceRef.current === source) {
          standingsScrollSourceRef.current = null;
        }
      });
    },
    [measureStandingsScroll]
  );

  const jumpStandingsHorizontal = useCallback((dir) => {
    const el = standingsTableScrollRef.current;
    if (!el) return;
    const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollTo({ left: dir === 'left' ? 0 : maxLeft, behavior: 'smooth' });
  }, []);

  const updateSheetsZoom = useCallback((nextOrUpdater) => {
    setSheetsZoom((prev) => {
      const raw = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      const clamped = Math.max(0.35, Math.min(2.5, Math.round(Number(raw) * 100) / 100));
      sheetsZoomRef.current = clamped;
      try {
        window.localStorage.setItem('scrimhub_sheets_zoom_v1', String(clamped));
      } catch {
        // Ignore storage errors
      }
      return clamped;
    });
  }, []);

  const updateCasterScale = useCallback((nextOrUpdater) => {
    setCasterScale((prev) => {
      const raw = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      const clamped = Math.max(0.35, Math.min(2.5, Math.round(Number(raw) * 100) / 100));
      casterScaleRef.current = clamped;
      try {
        window.localStorage.setItem('scrimhub_caster_scale_v1', String(clamped));
      } catch {
        // Ignore storage errors
      }
      return clamped;
    });
  }, []);

  const syncSheetsPanMetrics = useCallback(() => {
    const el = sheetsScrollContainerRef.current;
    if (!el) return;
    const maxX = Math.max(0, Math.round(el.scrollWidth - el.clientWidth));
    const maxY = Math.max(0, Math.round(el.scrollHeight - el.clientHeight));
    const x = Math.min(maxX, Math.max(0, Math.round(el.scrollLeft)));
    const y = Math.min(maxY, Math.max(0, Math.round(el.scrollTop)));
    setSheetsPan((prev) =>
      prev.x === x && prev.maxX === maxX && prev.y === y && prev.maxY === maxY
        ? prev
        : { x, maxX, y, maxY }
    );
  }, []);

  const handleSheetsPanChange = useCallback(
    (axis, nextPos) => {
      const el = sheetsScrollContainerRef.current;
      if (!el) return;
      const maxVal =
        axis === 'x'
          ? Math.max(0, Math.round(el.scrollWidth - el.clientWidth))
          : Math.max(0, Math.round(el.scrollHeight - el.clientHeight));
      const clamped = Math.min(maxVal, Math.max(0, Math.round(Number(nextPos) || 0)));
      if (axis === 'x') el.scrollLeft = clamped;
      else el.scrollTop = clamped;
      syncSheetsPanMetrics();
    },
    [syncSheetsPanMetrics]
  );

  const matchesCountForPan = Array.isArray(config?.standings?.matches)
    ? config.standings.matches.length
    : 1;
  useEffect(() => {
    sheetsZoomRef.current = sheetsZoom;
    syncScaledSizer(sheetsSizerRef.current, sheetsTableRef.current, sheetsZoom);
    const id = requestAnimationFrame(syncSheetsPanMetrics);
    return () => cancelAnimationFrame(id);
  }, [sheetsZoom, standingsInputMode, sheetsViewScope, matchesCountForPan, showStandingsIgn, showStandingsLogo, showStandingsFlag, syncSheetsPanMetrics]);

  useEffect(() => {
    casterScaleRef.current = casterScale;
    syncScaledSizer(casterSizerRef.current, casterBoardRef.current, casterScale);
  }, [casterScale]);

  const isAdminLinkLocked =
    isStandingsOnly &&
    (Boolean(config.standings?.adminLinkRevoked) ||
      (Boolean(String(config.standings?.adminLinkToken || '').trim()) &&
        route.adminToken !== String(config.standings?.adminLinkToken || '').trim()));

  useEffect(() => {
    teamDirectoryRef.current = teamDirectory;
  }, [teamDirectory]);

  const persistTeamDirectory = useCallback(
    (nextEntries, { immediate = false } = {}) => {
      teamDirectoryRef.current = nextEntries;
      setTeamDirectory(nextEntries);
      if (teamDirSaveTimerRef.current) {
        clearTimeout(teamDirSaveTimerRef.current);
        teamDirSaveTimerRef.current = null;
      }
      if (immediate) {
        saveCloudTeamDirectory(nextEntries, ownerUserId, ownerEmail).catch(() => {});
      } else {
        teamDirSaveTimerRef.current = setTimeout(() => {
          saveCloudTeamDirectory(teamDirectoryRef.current, ownerUserId, ownerEmail).catch(() => {});
        }, 1200);
      }
    },
    [ownerUserId, ownerEmail]
  );

  useEffect(() => {
    let active = true;
    const initialLocal = loadLocalTeamDirectory(ownerUserId, ownerEmail);
    teamDirectoryRef.current = initialLocal;
    setTeamDirectory(initialLocal);
    fetchCloudTeamDirectory(ownerUserId, ownerEmail)
      .then((cloudList) => {
        if (!active) return;
        const { list: merged, changed } = mergeTeamDirectoryEntries(
          cloudList,
          latestConfigRef.current?.standings?.rows || []
        );
        teamDirectoryRef.current = merged;
        setTeamDirectory(merged);
        if (changed) {
          saveCloudTeamDirectory(merged, ownerUserId, ownerEmail).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ownerUserId, ownerEmail]);

  useEffect(() => {
    if (standingsInputMode !== 'sheets' || !standingsReady || standingsSubView !== 'standings' || isAdminLinkLocked) {
      return undefined;
    }
    return attachPinchWheelZoom(
      sheetsScrollContainerRef.current,
      sheetsZoomRef,
      sheetsPinchRef,
      updateSheetsZoom,
      {
        min: 0.35,
        max: 2.5,
        getContentEl: () => sheetsTableRef.current,
        getSizerEl: () => sheetsSizerRef.current,
        wheelZoomDirect: true,
        onMetricsChange: syncSheetsPanMetrics,
      }
    );
  }, [
    standingsInputMode,
    activeTab,
    standingsReady,
    standingsSubView,
    isAdminLinkLocked,
    updateSheetsZoom,
    syncSheetsPanMetrics,
  ]);

  useEffect(() => {
    if (!isCasterOnly || !standingsReady) return undefined;
    return attachPinchWheelZoom(
      casterViewportRef.current,
      casterScaleRef,
      casterPinchRef,
      updateCasterScale,
      {
        min: 0.35,
        max: 2.5,
        getContentEl: () => casterBoardRef.current,
        getSizerEl: () => casterSizerRef.current,
      }
    );
  }, [isCasterOnly, standingsReady, updateCasterScale]);

  useEffect(() => {
    const el = standingsTableScrollRef.current;
    measureStandingsScroll();
    window.addEventListener('resize', measureStandingsScroll);
    let ro = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureStandingsScroll);
      ro.observe(el);
    }
    return () => {
      window.removeEventListener('resize', measureStandingsScroll);
      if (ro) ro.disconnect();
    };
  }, [activeTab, standingsSearch, isDerhakaMaster, measureStandingsScroll]);

  const ensureMaster1IngameConfig = useCallback(
    (cfg) => {
      if (!isDerhakaMaster || !cfg || typeof cfg !== 'object') return cfg;
      const nextStageRes = cfg.stageResolution || '2560x1440';
      const nextStandings =
        cfg.standings?.ingameHudVariant === 'master1'
          ? cfg.standings
          : { ...cfg.standings, ingameHudVariant: 'master1' };
      const hasIngame = (cfg.scenes || []).some((sc) =>
        (sc.sources || []).some((s) => s?.type === 'ingame-standings')
      );
      let scenesChanged = false;
      const baseScenes = hasIngame
        ? cfg.scenes || []
        : (cfg.scenes || []).map((sc) => {
            if (sc.id === 'in-game-standings' || sc.kind === 'in-game-standings') {
              scenesChanged = true;
              return {
                ...sc,
                sources: [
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
                  ...(sc.sources || []),
                ],
              };
            }
            return sc;
          });
      const nextScenes = baseScenes.map((sc) => {
        if (!Array.isArray(sc?.sources)) return sc;
        let srcChanged = false;
        const nextSources = sc.sources.map((s) => {
          if (s?.type === 'elim-notification' && !s.pmgcCrimsonSeeded) {
            srcChanged = true;
            return {
              ...s,
              animPreset: 'pmgc-crimson',
              yPct: s.yPct === 11.3 || s.yPct === undefined ? 18.5 : s.yPct,
              pmgcCrimsonSeeded: true,
            };
          }
          return s;
        });
        if (!srcChanged) return sc;
        scenesChanged = true;
        return { ...sc, sources: nextSources };
      });
      if (
        nextStageRes === cfg.stageResolution &&
        nextStandings === cfg.standings &&
        !scenesChanged
      ) {
        return cfg;
      }
      return {
        ...cfg,
        stageResolution: nextStageRes,
        standings: nextStandings,
        scenes: nextScenes,
      };
    },
    [isDerhakaMaster]
  );

  useEffect(() => {
    latestConfigRef.current = config;
  }, [config]);

  useEffect(() => {
    userPresetsRef.current = userPresets;
  }, [userPresets]);

  useEffect(() => {
    if (!route.isObs) return undefined;
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-obs-transparent', 'true');
    styleEl.textContent = `
      html, body, #root {
        background: transparent !important;
        background-color: transparent !important;
        overflow: hidden !important;
        scrollbar-gutter: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: 100% !important;
      }
      html::-webkit-scrollbar, body::-webkit-scrollbar {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
      }
    `;
    document.head.appendChild(styleEl);
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlGutter = document.documentElement.style.scrollbarGutter;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.scrollbarGutter = 'auto';
    return () => {
      styleEl.remove();
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.scrollbarGutter = prevHtmlGutter;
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
        if (active && isNewerBuildId(data?.buildId, CURRENT_BUILD_ID)) {
          safeObsReloadOnce(data.buildId);
        }
      } catch {
        // Ignore network check glitches
      }
    };
    const timer = setInterval(checkVersion, 90000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [route.isObs]);

  const flushConfigToDb = useCallback(
    async (cfg, presetsArg = undefined, { force = false } = {}) => {
      if (!roomId || !cfg) return { ok: false };
      if (dbTimerRef.current) {
        clearTimeout(dbTimerRef.current);
        dbTimerRef.current = null;
      }
      if (dbRetryTimerRef.current) {
        clearTimeout(dbRetryTimerRef.current);
        dbRetryTimerRef.current = null;
      }
      const hashPayload = JSON.stringify(presetsArg ? [cfg, presetsArg] : cfg);
      if (!force && hashPayload === lastSavedJsonRef.current) {
        if (latestConfigRef.current === cfg) {
          hasPendingDbSaveRef.current = false;
          saveRoomLocalBackup(roomId, cfg, { synced: true });
          setDbSyncState({ status: 'synced', error: null });
        }
        return { ok: true };
      }
      if (isLocalOnlyMode && !presetsArg && !force && !isStandingsOnly) {
        saveRoomLocalBackup(roomId, cfg, { synced: false });
        if (latestConfigRef.current === cfg) {
          hasPendingDbSaveRef.current = false;
        }
        setDbSyncState({ status: 'synced', error: null });
        return { ok: true };
      }
      const seq = ++saveSeqRef.current;
      hasPendingDbSaveRef.current = true;
      setDbSyncState({ status: 'syncing', error: null });

      let cfgToSave = cfg;
      if (isStandingsOnly && !route.isObs) {
        const latestDb = await fetchOverlayRoomFromDb(roomId, { includePresets: false });
        if (seq !== saveSeqRef.current) {
          return { ok: false, stale: true };
        }
        if (!latestDb?._fetchError && latestDb?.config?.sponsors) {
          const masterCfg = normalizeOverlayConfig(latestDb.config);
          const masterSt = masterCfg.standings || {};
          const activeToken = String(masterSt.adminLinkToken || '').trim();
          const linkBlocked =
            Boolean(masterSt.adminLinkRevoked) ||
            (Boolean(activeToken) && route.adminToken !== activeToken);

          if (latestConfigRef.current) {
            const syncedLocal = patchMasterStandingsFlags(latestConfigRef.current, masterSt);
            if (syncedLocal !== latestConfigRef.current) {
              latestConfigRef.current = syncedLocal;
              setConfig(syncedLocal);
            }
          }

          if (linkBlocked) {
            hasPendingDbSaveRef.current = false;
            setDbSyncState({ status: 'error', error: 'Akses Link Admin telah ditutup.' });
            return { ok: false, error: 'Akses Link Admin telah ditutup.' };
          }
          cfgToSave = mergeLinkAdminStandingsIntoMasterConfig(masterCfg, cfg);
        }
      }

      const res = await saveOverlayRoomToDb(roomId, cfgToSave, presetsArg);
      if (seq !== saveSeqRef.current) {
        return { ok: Boolean(res.ok), stale: true };
      }
      if (res.ok) {
        lastSavedJsonRef.current = hashPayload;
        saveRoomLocalBackup(roomId, cfgToSave, { synced: true });
        hasPendingDbSaveRef.current = false;
        setDbSyncState({ status: 'synced', error: null });
      } else {
        saveRoomLocalBackup(roomId, cfg, { synced: false });
        hasPendingDbSaveRef.current = true;
        setDbSyncState({ status: 'error', error: res.error || 'Ralat DB' });
        dbRetryTimerRef.current = setTimeout(() => {
          dbRetryTimerRef.current = null;
          if (hasPendingDbSaveRef.current && latestConfigRef.current) {
            flushConfigToDbRef.current?.(latestConfigRef.current);
          }
        }, 3500);
      }
      return res;
    },
    [roomId, isStandingsOnly, route.isObs, route.adminToken, isLocalOnlyMode]
  );

  useEffect(() => {
    flushConfigToDbRef.current = flushConfigToDb;
  }, [flushConfigToDb]);

  useEffect(() => {
    if (route.isObs) return undefined;
    const flushIfPending = () => {
      if (hasPendingDbSaveRef.current && latestConfigRef.current) {
        saveRoomLocalBackup(roomId, latestConfigRef.current, { synced: false });
        if (!isExternalRoomMode && !isLocalOnlyMode) {
          saveOverlayRoomKeepalive(roomId, latestConfigRef.current);
        }
        flushConfigToDb(latestConfigRef.current);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushIfPending();
    };
    window.addEventListener('pagehide', flushIfPending);
    window.addEventListener('beforeunload', flushIfPending);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushIfPending);
      window.removeEventListener('beforeunload', flushIfPending);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [route.isObs, isExternalRoomMode, isLocalOnlyMode, roomId, flushConfigToDb]);

  useEffect(() => {
    if (route.isObs || isExternalRoomMode) return;
    deletedPresetIdsRef.current = [];
    const loaded = loadUserPresets(ownerUserId, ownerEmail);
    userPresetsRef.current = loaded;
    setUserPresets(loaded);
  }, [ownerUserId, ownerEmail, route.isObs, isExternalRoomMode]);

  useEffect(() => {
    if (!roomId) return undefined;
    let cancelled = false;
    hasHydratedRef.current = false;

    const applyIncomingMsg = (msg) => {
      if (!msg || !msg.type) return;
      // Ignore cross-room BroadcastChannel / localStorage traffic from other open tabs
      if (msg.source !== 'db' && msg.roomId !== roomId) return;
      if (route.isObs && isNewerBuildId(msg.buildId, CURRENT_BUILD_ID)) {
        safeObsReloadOnce(msg.buildId);
      }
      if (msg.type === 'REQUEST_STATE' && !route.isObs) {
        if (!hasHydratedRef.current) return;
        const syncMsg = {
          type: 'CONFIG_UPDATE',
          roomId,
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
        // Ignore Postgres Changes self-echo or stale DB snapshots while user is actively editing,
        // EXCEPT in Link Admin (isStandingsOnly): still pull Master permission & revoke flags immediately!
        if (
          !route.isObs &&
          msg.source === 'db' &&
          (hasPendingDbSaveRef.current || Date.now() - lastLocalEditAtRef.current < 4500)
        ) {
          if (isStandingsOnly && latestConfigRef.current?.standings && normalized?.standings) {
            const patchedCfg = patchMasterStandingsFlags(latestConfigRef.current, normalized.standings);
            if (patchedCfg !== latestConfigRef.current) {
              latestConfigRef.current = patchedCfg;
              setConfig(patchedCfg);
            }
          }
          return;
        }
        if (msg.source !== 'db') {
          lastRemoteBroadcastAtRef.current = Date.now();
        }
        if (route.isObs && route.lockedSceneId) {
          normalized.activeSceneId = route.lockedSceneId;
        }
        const nextJson = JSON.stringify(normalized);
        if (nextJson === JSON.stringify(latestConfigRef.current)) {
          if (!route.isObs) {
            saveRoomLocalBackup(roomId, normalized, { synced: true });
          }
          if (route.isObs || isStandingsOnly) {
            setDbSyncState({ status: 'synced', error: null });
          }
          return;
        }
        latestConfigRef.current = normalized;
        setConfig(normalized);
        if (!route.isObs && msg.source !== 'storage') {
          saveRoomLocalBackup(roomId, normalized, { synced: true });
          lastSavedJsonRef.current = nextJson;
          if (!isExternalRoomMode) {
            saveStoredConfig(normalized);
          }
        } else if (isStandingsOnly) {
          lastSavedJsonRef.current = nextJson;
        }
        if (route.isObs || isExternalRoomMode) {
          setDbSyncState({ status: 'synced', error: null });
        }
      } else if (msg.type === 'STANDINGS_SYNC_PATCH' && msg.payload && latestConfigRef.current) {
        if (
          !isStandingsOnly ||
          (!hasPendingDbSaveRef.current && Date.now() - lastLocalEditAtRef.current > 2000)
        ) {
          lastRemoteBroadcastAtRef.current = Date.now();
          const prevById = new Map(
            (latestConfigRef.current.standings?.rows || []).map((r) => [r?.id, r])
          );
          const mergedRows = Array.isArray(msg.payload.rows)
            ? msg.payload.rows.map((r) => {
                if (!r || 'logoUrl' in r) return r;
                const prevLogo = prevById.get(r.id)?.logoUrl;
                return prevLogo ? { ...r, logoUrl: prevLogo } : r;
              })
            : latestConfigRef.current.standings?.rows;
          const mergedStandingsCfg = normalizeOverlayConfig({
            ...latestConfigRef.current,
            standings: {
              ...latestConfigRef.current.standings,
              ...msg.payload,
              rows: mergedRows,
            },
          });
          const finalCfg = isStandingsOnly
            ? patchMasterStandingsFlags(mergedStandingsCfg, latestConfigRef.current.standings || {})
            : mergedStandingsCfg;
          latestConfigRef.current = finalCfg;
          setConfig(finalCfg);
          if (route.isObs || isCasterOnly || isStandingsOnly) {
            setDbSyncState({ status: 'synced', error: null });
          }
        }
      } else if (msg.type === 'LIVE_SCORE_DELTA' && msg.payload && latestConfigRef.current?.standings) {
        // Ultra-tiny (~0.5 KB) live kill/aliveCount/OUT fast path for remote OBS (Salad) over WS/Supabase
        if (
          !isStandingsOnly ||
          (!hasPendingDbSaveRef.current && Date.now() - lastLocalEditAtRef.current > 2000)
        ) {
          lastRemoteBroadcastAtRef.current = Date.now();
          const curSt = latestConfigRef.current.standings;
          const { matches: dMatches, activeIdx: dActiveIdx } = getStandingsMatchState(curSt);
          const targetIdx = Number.isFinite(Number(msg.payload.activeIdx)) ? Number(msg.payload.activeIdx) : dActiveIdx;
          const patchList = Array.isArray(msg.payload.rows) ? msg.payload.rows : [];
          if (patchList.length > 0 && targetIdx === dActiveIdx) {
            const pMap = new Map(patchList.filter((p) => p?.id).map((p) => [p.id, p]));
            const nextRows = (curSt.rows || []).map((r) => {
              const p = pMap.get(r?.id);
              if (!p) return r;
              const elim = Boolean(p.eliminated);
              const alv = elim ? 0 : Math.max(0, Math.min(4, Math.round(Number(p.aliveCount ?? r.aliveCount ?? 4))));
              return {
                ...r,
                rank: p.rank ?? r.rank,
                kills: Math.max(0, Number(p.kills) || 0),
                eliminated: elim,
                aliveCount: alv,
                aliveMask: [0, 1, 2, 3].map((k) => k < alv),
              };
            });
            const nextMatches = dMatches.map((m, i) => {
              if (i !== dActiveIdx) return m;
              const nextScores = { ...(m.scores || {}) };
              for (const [rid, p] of pMap.entries()) {
                const prevS = nextScores[rid] || {};
                const elim = Boolean(p.eliminated);
                const alv = elim ? 0 : Math.max(0, Math.min(4, Math.round(Number(p.aliveCount ?? prevS.aliveCount ?? 4))));
                nextScores[rid] = {
                  ...prevS,
                  rank: p.rank ?? prevS.rank ?? '',
                  kills: Math.max(0, Number(p.kills) || 0),
                  eliminated: elim,
                  aliveCount: alv,
                  aliveMask: [0, 1, 2, 3].map((k) => k < alv),
                };
              }
              const mv = msg.payload.mvp;
              const applyMvp =
                mv && mv.ign && Number(mv.kills) >= 1
                  ? { mvpIgn: String(mv.ign).slice(0, 32), mvpKills: Math.max(0, Number(mv.kills) || 0) }
                  : {};
              return { ...m, scores: nextScores, ...applyMvp };
            });
            const nextCfg = {
              ...latestConfigRef.current,
              standings: {
                ...curSt,
                rows: nextRows,
                matches: nextMatches,
                ...(msg.payload.lastElimNotice ? { lastElimNotice: msg.payload.lastElimNotice } : {}),
              },
            };
            latestConfigRef.current = nextCfg;
            setConfig(nextCfg);
            if (route.isObs || isCasterOnly || isStandingsOnly) {
              setDbSyncState({ status: 'synced', error: null });
            }
          }
        }
      } else if (msg.type === 'MASTER_FLAGS_PATCH' && msg.payload && isStandingsOnly) {
        lastRemoteBroadcastAtRef.current = Date.now();
        if (latestConfigRef.current?.standings) {
          const patchedCfg = patchMasterStandingsFlags(latestConfigRef.current, msg.payload);
          if (patchedCfg !== latestConfigRef.current) {
            latestConfigRef.current = patchedCfg;
            setConfig(patchedCfg);
            saveRoomLocalBackup(roomId, patchedCfg, {
              synced: !hasPendingDbSaveRef.current,
            });
          }
        }
      } else if (msg.type === 'TRIGGER_STINGER') {
        setStingerRunKey((k) => k + 1);
      } else if (msg.type === 'ELIM_NOTIFY' && msg.payload) {
        enqueueElimNotice(msg.payload);
      } else if (msg.type === 'PMGC_WIDGET_PIN') {
        setPmgcPinnedWidgetKey(msg.widgetKey || null);
      } else if (msg.type === 'PMGC_WIDGET_TEST' && msg.event) {
        setPmgcTestEvent({ ...msg.event, _ts: Date.now() });
      } else if (msg.type === 'TRIGGER_WWCD_BUMPER' && msg.event) {
        lastRemoteBroadcastAtRef.current = Date.now();
        setWwcdBumperEvent({
          ...msg.event,
          _overrideConfig: msg.wwcdBumper || null,
          _ts: Date.now(),
        });
      } else if (msg.type === 'STOP_WWCD_BUMPER') {
        lastRemoteBroadcastAtRef.current = Date.now();
        setWwcdBumperEvent(null);
      } else if (msg.type === 'TRIGGER_OVERALL_REVEAL') {
        lastRemoteBroadcastAtRef.current = Date.now();
        setOverallReplaySignal((n) => n + 1);
      } else if (msg.type === 'TRIGGER_TODAYS_MATCHES_REVEAL') {
        lastRemoteBroadcastAtRef.current = Date.now();
        setTodaysMatchesReplaySignal((n) => n + 1);
      } else if (msg.type === 'TRIGGER_IKLAN_BREAKTIME_REVEAL') {
        lastRemoteBroadcastAtRef.current = Date.now();
        setIklanBreaktimeReplaySignal((n) => n + 1);
      } else if (msg.type === 'PMGC_RESET_TRACKERS') {
        setPmgcResetSignal((n) => n + 1);
      } else if (
        msg.type === 'TOGGLE_LOOP' &&
        msg.payload &&
        typeof msg.payload.paused === 'boolean'
      ) {
        setLoopPaused(msg.payload.paused);
      }
    };

    const countSources = (cfg) =>
      (cfg?.scenes || []).reduce(
        (acc, sc) => acc + (Array.isArray(sc?.sources) ? sc.sources.length : 0),
        0
      );

    let lastHydrateAt = 0;
    let lastDbUpdatedAt = null;
    let hydrateRetryTimer = null;
    const hydrateFromDb = async ({
      pushLocalIfEmpty = false,
      allowRetry = true,
      checkTimestampFirst = false,
    } = {}) => {
      if (route.roomId && !route.isObs && !isExternalRoomMode) {
        persistSyncRoomId(route.roomId);
      }

      const hydrateStartedAt = Date.now();
      lastHydrateAt = hydrateStartedAt;
      const includeRoomPresets = !route.isObs && !isExternalRoomMode && !hasHydratedRef.current;
      const includeCloudProfiles = includeRoomPresets && Boolean(accountProfilesRoomId);
      const [row, cloudState] = await Promise.all([
        fetchOverlayRoomFromDb(roomId, {
          includePresets: includeRoomPresets,
          ifChangedSince:
            checkTimestampFirst && hasHydratedRef.current && !includeRoomPresets
              ? lastDbUpdatedAt
              : null,
        }),
        includeCloudProfiles
          ? fetchCloudProfilesStateFromDb(ownerUserId, ownerEmail)
          : Promise.resolve(null),
      ]);
      if (cancelled) return;

      if (row?._unchanged) {
        setDbSyncState({ status: 'synced', error: null });
        return;
      }

      const fetchError = row?._fetchError || null;
      const validRow = fetchError ? null : row;
      if (validRow?.updated_at) {
        lastDbUpdatedAt = validRow.updated_at;
      }

      if (route.isObs || isCasterOnly) {
        if (validRow?.config?.sponsors && lastRemoteBroadcastAtRef.current < hydrateStartedAt) {
          applyIncomingMsg({
            type: 'CONFIG_UPDATE',
            payload: validRow.config,
            source: 'db',
          });
        } else {
          setDbSyncState(
            fetchError ? { status: 'error', error: fetchError } : { status: 'synced', error: null }
          );
        }
        hasHydratedRef.current = true;
        if (isCasterOnly) setStandingsReady(true);
        return;
      }

      if (isStandingsOnly) {
        const localStandingsBackup = loadRoomLocalBackup(roomId);
        const hasDirtyStandingsBackup = Boolean(
          localStandingsBackup && !localStandingsBackup.synced && localStandingsBackup.config?.sponsors
        );
        const dbCfg = validRow?.config?.sponsors ? normalizeOverlayConfig(validRow.config) : null;
        const dbUpdatedAt = validRow?.updated_at ? Date.parse(validRow.updated_at) || 0 : 0;
        const localUpdatedAt = Number(localStandingsBackup?.updatedAt) || 0;
        const localIsNewer = Boolean(
          hasDirtyStandingsBackup && (!dbCfg || !dbUpdatedAt || localUpdatedAt > dbUpdatedAt)
        );
        if (localIsNewer) {
          const initialMergedLocal = dbCfg?.standings
            ? patchMasterStandingsFlags(localStandingsBackup.config, dbCfg.standings)
            : localStandingsBackup.config;
          latestConfigRef.current = initialMergedLocal;
          lastSavedJsonRef.current = '';
          hasPendingDbSaveRef.current = true;
          setConfig(initialMergedLocal);
          await flushConfigToDb(initialMergedLocal, undefined, { force: true });
        } else if (
          dbCfg &&
          !hasPendingDbSaveRef.current &&
          Date.now() - lastLocalEditAtRef.current > 4500 &&
          lastRemoteBroadcastAtRef.current < hydrateStartedAt
        ) {
          latestConfigRef.current = dbCfg;
          lastSavedJsonRef.current = JSON.stringify(dbCfg);
          saveRoomLocalBackup(roomId, dbCfg, { synced: true });
          setConfig(dbCfg);
          setDbSyncState({ status: 'synced', error: null });
        } else if (!dbCfg) {
          const errLabel = fetchError || `Bilik ${roomId} tidak dijumpai`;
          setDbSyncState({ status: 'error', error: errLabel });
          if (allowRetry && !hydrateRetryTimer) {
            hydrateRetryTimer = setTimeout(() => {
              hydrateRetryTimer = null;
              if (!cancelled) hydrateFromDb({ pushLocalIfEmpty: false, allowRetry: false });
            }, 1800);
          }
        } else if (dbCfg && isStandingsOnly) {
          // Even during active score edits, merge Master permission & link revoke flags immediately
          if (latestConfigRef.current) {
            const patchedCfg = patchMasterStandingsFlags(latestConfigRef.current, dbCfg.standings);
            if (patchedCfg !== latestConfigRef.current) {
              latestConfigRef.current = patchedCfg;
              setConfig(patchedCfg);
            }
          }
          setDbSyncState({ status: 'synced', error: null });
        } else {
          setDbSyncState({ status: 'synced', error: null });
        }
        hasHydratedRef.current = true;
        setStandingsReady(true);
        return;
      }

      if (cloudState?.ok || (Array.isArray(validRow?.presets) && validRow.presets.length > 0)) {
        const cloudPresets = cloudState?.ok ? cloudState.presets : [];
        const deletedIds = Array.from(
          new Set([
            ...(deletedPresetIdsRef.current || []),
            ...(cloudState?.deletedIds || []),
          ])
        ).slice(-60);
        deletedPresetIdsRef.current = deletedIds;
        const mergedPresets = mergeCloudPresetLists(
          cloudPresets,
          validRow?.presets || [],
          userPresetsRef.current,
          { includeDefaultDiy: isOwnerAdmin, scopeKey: accountScopeKey, deletedIds }
        );
        saveUserPresets(mergedPresets, ownerUserId, ownerEmail);
        userPresetsRef.current = mergedPresets;
        setUserPresets(mergedPresets);
        if (roomId) {
          const matched = mergedPresets.find((p) => p.roomId === roomId);
          if (matched?.id) {
            setSelectedPresetId((prev) => prev || matched.id);
          }
        }
        if (
          accountProfilesRoomId &&
          cloudState?.ok &&
          mergedPresets.some(
            (mp) =>
              !cloudPresets.some(
                (cp) => cp.id === mp.id && (Number(cp.updatedAt) || 0) >= (Number(mp.updatedAt) || 0)
              )
          )
        ) {
          saveCloudProfilesToDb(mergedPresets, ownerUserId, ownerEmail, deletedIds);
        }
      }

      const localRoomBackup = !route.isObs && !isExternalRoomMode ? loadRoomLocalBackup(roomId) : null;
      const hasDirtyLocalBackup = Boolean(localRoomBackup && !localRoomBackup.synced && localRoomBackup.config?.sponsors);
      const dbUpdatedAt = validRow?.updated_at ? Date.parse(validRow.updated_at) || 0 : 0;
      const localUpdatedAt = Number(localRoomBackup?.updatedAt) || 0;
      const rawDbCfg = validRow?.config?.sponsors ? normalizeOverlayConfig(validRow.config) : null;
      const dbCfg = rawDbCfg ? ensureMaster1IngameConfig(rawDbCfg) : null;
      const dbCount = countSources(dbCfg);
      // Never overwrite newer DB edits (e.g. from Phone or another device) with an older dirty local backup
      const localBackupIsNewer = Boolean(
        hasDirtyLocalBackup && (!dbCfg || !dbUpdatedAt || localUpdatedAt > dbUpdatedAt)
      );
      const localCfg = ensureMaster1IngameConfig(
        localBackupIsNewer ? localRoomBackup.config : latestConfigRef.current
      );
      const localCount = countSources(localCfg);

      const wasHydrated = hasHydratedRef.current;
      if (localBackupIsNewer) {
        latestConfigRef.current = localCfg;
        lastSavedJsonRef.current = '';
        hasPendingDbSaveRef.current = true;
        setConfig(localCfg);
        saveStoredConfig(localCfg);
        setDbSyncState({ status: 'syncing', error: null });
        await flushConfigToDb(localCfg, undefined, { force: true });
      } else if (
        dbCfg &&
        !hasPickedInitialProfileRef.current &&
        !hasPendingDbSaveRef.current &&
        (!wasHydrated || Date.now() - lastLocalEditAtRef.current > 4500) &&
        lastRemoteBroadcastAtRef.current < hydrateStartedAt &&
        (dbCount > 0 || localCount === 0 || Boolean(route.roomId) || Boolean(selectedProfileRoomId))
      ) {
        latestConfigRef.current = dbCfg;
        lastSavedJsonRef.current = JSON.stringify(dbCfg);
        setConfig(dbCfg);
        saveStoredConfig(dbCfg);
        saveRoomLocalBackup(roomId, dbCfg, { synced: true });
        setDbSyncState({ status: 'synced', error: null });
        if (rawDbCfg !== dbCfg) {
          flushConfigToDb(dbCfg);
        }
      } else if (pushLocalIfEmpty && !dbCfg && !fetchError && !route.roomId && !selectedProfileRoomId) {
        await flushConfigToDb(localCfg);
      } else if (fetchError && !hasHydratedRef.current) {
        setDbSyncState({ status: 'error', error: fetchError });
      } else if (!hasPendingDbSaveRef.current) {
        setDbSyncState({ status: 'synced', error: null });
      }
      hasHydratedRef.current = true;
      setGateHydrating(false);
    };

    retryHydrateRef.current = () => hydrateFromDb({ pushLocalIfEmpty: false, allowRetry: false });
    hydrateFromDb({ pushLocalIfEmpty: !isExternalRoomMode });

    const channel = createSyncChannel();
    channelRef.current = channel;
    const handleMsg = (ev) => applyIncomingMsg(ev.data);
    channel?.addEventListener('message', handleMsg);
    if (route.isObs) {
      postSyncMessage(channel, { type: 'REQUEST_STATE', roomId, timestamp: Date.now() });
    }

    const remoteChannel = createRemoteSyncChannel(
      roomId,
      applyIncomingMsg,
      (ch) => {
        if (route.isObs) {
          if (hasHydratedRef.current && Date.now() - lastHydrateAt > 30000) {
            hydrateFromDb();
          }
          sendRemoteSyncMessage(ch, {
            type: 'REQUEST_STATE',
            roomId,
            timestamp: Date.now(),
          });
        } else if (isExternalRoomMode && hasHydratedRef.current) {
          hydrateFromDb({ pushLocalIfEmpty: false, allowRetry: false });
        }
      },
      { includePresets: false, syncMode }
    );
    remoteChannelRef.current = remoteChannel;

    const cloudProfilesChannel =
      !route.isObs && !isExternalRoomMode && accountProfilesRoomId
        ? createRemoteSyncChannel(accountProfilesRoomId, (msg) => {
            if (Array.isArray(msg?.presets)) {
              const nextDeletedIds = Array.isArray(msg.deletedIds)
                ? msg.deletedIds.slice(-60)
                : deletedPresetIdsRef.current;
              deletedPresetIdsRef.current = nextDeletedIds;
              const merged = mergeCloudPresetLists(msg.presets, userPresetsRef.current, {
                includeDefaultDiy: isOwnerAdmin,
                scopeKey: accountScopeKey,
                deletedIds: nextDeletedIds,
              });
              saveUserPresets(merged, ownerUserId, ownerEmail);
              userPresetsRef.current = merged;
              setUserPresets(merged);
            }
          })
        : null;

    const ensureConnectedAndSync = () => {
      if (cancelled) return;
      const ch = remoteChannelRef.current;
      const isJoined = ch?.state === 'joined';
      if (ch && (ch.state === 'closed' || ch.state === 'errored')) {
        ch.subscribe();
      }
      if (document.visibilityState === 'hidden') return;
      const minCooldownMs = isJoined ? 30000 : 5000;
      if (route.isObs) {
        if (Date.now() - lastHydrateAt > minCooldownMs) {
          hydrateFromDb();
        }
      } else if (
        !hasPendingDbSaveRef.current &&
        Date.now() - lastLocalEditAtRef.current > 4500 &&
        Date.now() - lastHydrateAt > minCooldownMs
      ) {
        hydrateFromDb({ pushLocalIfEmpty: false });
      }
    };
    window.addEventListener('online', ensureConnectedAndSync);
    document.addEventListener('visibilitychange', ensureConnectedAndSync);

    const handleStorage = (ev) => {
      if (roomId && ev.key === `${ROOM_BACKUP_KEY_PREFIX}${roomId}` && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue);
          if (parsed?.config?.sponsors) {
            applyIncomingMsg({
              type: 'CONFIG_UPDATE',
              roomId,
              payload: parsed.config,
              source: 'storage',
            });
          }
        } catch {
          // Ignore malformed room storage payload
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    // Smart fallback DB sync: when WS is healthy & receiving traffic, check DB every 12s;
    // when OBS WS goes silent (>4s) or drops, recover via 2.5s DB polling instead of waiting 12-24s.
    const standingsPollTimer =
      isExternalRoomMode || route.isObs
        ? setInterval(() => {
            if (cancelled) return;
            if (!route.isObs && document.visibilityState === 'hidden') return;
            const wsActive = remoteChannelRef.current?.state === 'joined';
            const wsSilent = (route.isObs || isCasterOnly) && Date.now() - lastRemoteBroadcastAtRef.current > 4000;
            const minPollGapMs = wsSilent ? 2500 : 12000;
            if (wsActive && Date.now() - lastHydrateAt < minPollGapMs) return;
            if (!hasPendingDbSaveRef.current) {
              hydrateFromDb({
                pushLocalIfEmpty: false,
                allowRetry: false,
                checkTimestampFirst: true,
              });
            }
          }, 1200)
        : null;

    return () => {
      if (standingsPollTimer) clearInterval(standingsPollTimer);
      if (hasPendingDbSaveRef.current && latestConfigRef.current && roomId) {
        saveRoomLocalBackup(roomId, latestConfigRef.current, { synced: false });
        if (!isExternalRoomMode && !isLocalOnlyMode) {
          saveOverlayRoomKeepalive(roomId, latestConfigRef.current);
        }
      }
      cancelled = true;
      retryHydrateRef.current = null;
      if (hydrateRetryTimer) clearTimeout(hydrateRetryTimer);
      if (remoteTimerRef.current) clearTimeout(remoteTimerRef.current);
      if (dbTimerRef.current) clearTimeout(dbTimerRef.current);
      if (dbRetryTimerRef.current) clearTimeout(dbRetryTimerRef.current);
      channel?.removeEventListener('message', handleMsg);
      channel?.close();
      remoteChannel?.unsubscribe?.();
      cloudProfilesChannel?.unsubscribe?.();
      window.removeEventListener('online', ensureConnectedAndSync);
      document.removeEventListener('visibilitychange', ensureConnectedAndSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, [
    roomId,
    route.isObs,
    route.lockedSceneId,
    route.roomId,
    isStandingsOnly,
    isCasterOnly,
    isExternalRoomMode,
    selectedProfileRoomId,
    isOwnerAdmin,
    ownerUserId,
    ownerEmail,
    accountScopeKey,
    accountProfilesRoomId,
    flushConfigToDb,
    ensureMaster1IngameConfig,
    enqueueElimNotice,
    syncMode,
    isLocalOnlyMode,
  ]);

  const updateConfig = useCallback(
    (nextOrUpdater, { immediateRemote = true, recordHistory = true, flushNow = false } = {}) => {
      if (route.isObs || isCasterOnly) return;
      const prevCfg = latestConfigRef.current;
      if (isStandingsOnly && prevCfg?.standings) {
        const activeToken = String(prevCfg.standings.adminLinkToken || '').trim();
        if (
          prevCfg.standings.adminLinkRevoked ||
          (Boolean(activeToken) && route.adminToken !== activeToken)
        ) {
          return;
        }
      }
      const rawNext = typeof nextOrUpdater === 'function' ? nextOrUpdater(prevCfg) : nextOrUpdater;
      const next = ensureMaster1IngameConfig(rawNext);
      if (!next) return;

      lastLocalEditAtRef.current = Date.now();

      if (recordHistory && prevCfg && next !== prevCfg) {
        const nowTs = Date.now();
        const isRapidDrag =
          !immediateRemote &&
          undoStackRef.current.length > 0 &&
          nowTs - lastUndoPushAtRef.current < 700;
        if (!isRapidDrag) {
          undoStackRef.current.push(structuredClone(prevCfg));
          if (undoStackRef.current.length > 35) {
            undoStackRef.current.shift();
          }
          setUndoCount(undoStackRef.current.length);
        }
        lastUndoPushAtRef.current = nowTs;
      }

      latestConfigRef.current = next;
      setConfig(next);
      saveRoomLocalBackup(roomId, next, { synced: false });
      if (!isExternalRoomMode) {
        const saved = saveStoredConfig(next);
        setSaveState({
          ok: Boolean(saved?.ok),
          savedAt: saved?.savedAt || Date.now(),
          error: saved?.error || null,
        });
      } else {
        setSaveState({ ok: true, savedAt: Date.now(), error: null });
      }
      const msg = {
        type: 'CONFIG_UPDATE',
        roomId,
        payload: next,
        buildId: CURRENT_BUILD_ID,
        timestamp: Date.now(),
      };
      postSyncMessage(channelRef.current, msg);

      // Avoid overwriting newer Supabase DB data if user clicked before initial hydration finished
      if (!hasHydratedRef.current && (route.roomId || isStandingsOnly)) {
        return;
      }

      if (remoteTimerRef.current) {
        clearTimeout(remoteTimerRef.current);
        remoteTimerRef.current = null;
      }

      const slimStandingsPayload = (st) => {
        if (!st || typeof st !== 'object') return st;
        let out = st;
        const bgUrl = typeof out.posterCustomBgUrl === 'string' ? out.posterCustomBgUrl : '';
        if (bgUrl.startsWith('data:') && bgUrl.length > 2000) {
          out = { ...out };
          delete out.posterCustomBgUrl;
        }
        // Strip heavy inline data: logos above 80 KiB (receiver preserves prevLogo) so live aliveCount/OUT patches never stall or drop on WS/Supabase
        if (Array.isArray(out.rows) && JSON.stringify(out).length > 80000) {
          out = {
            ...out,
            rows: out.rows.map((r) => {
              if (typeof r?.logoUrl === 'string' && r.logoUrl.startsWith('data:') && r.logoUrl.length > 2000) {
                const { logoUrl: _omitLogo, ...restRow } = r;
                return restRow;
              }
              return r;
            }),
          };
        }
        return out;
      };
      const isStandingsOnlyDelta = Boolean(
        prevCfg &&
          next?.standings &&
          prevCfg.scenes === next.scenes &&
          prevCfg.sponsors === next.sponsors &&
          prevCfg.loop === next.loop &&
          prevCfg.stinger === next.stinger
      );
      const remoteDeltaMsg = isStandingsOnlyDelta
        ? {
            type: 'STANDINGS_SYNC_PATCH',
            roomId,
            payload: slimStandingsPayload(next.standings),
            timestamp: Date.now(),
          }
        : msg;

      const sendBroadcastOrStandingsPatch = (targetMsg) => {
        const sent = sendRemoteSyncMessage(remoteChannelRef.current, targetMsg);
        if (!sent && targetMsg?.type !== 'STANDINGS_SYNC_PATCH' && targetMsg?.payload?.standings) {
          return sendRemoteSyncMessage(remoteChannelRef.current, {
            type: 'STANDINGS_SYNC_PATCH',
            roomId,
            payload: slimStandingsPayload(targetMsg.payload.standings),
            timestamp: Date.now(),
          });
        }
        return sent;
      };

      const scheduleDbPersist = (broadcastDelivered) => {
        hasPendingDbSaveRef.current = true;
        setDbSyncState({ status: 'syncing', error: null });
        if (dbTimerRef.current) {
          clearTimeout(dbTimerRef.current);
        }
        dbTimerRef.current = setTimeout(
          () => flushConfigToDb(latestConfigRef.current),
          broadcastDelivered ? 500 : 150
        );
      };

      if (flushNow) {
        hasPendingDbSaveRef.current = true;
        setDbSyncState({ status: 'syncing', error: null });
        if (!isStandingsOnly && next?.standings) {
          sendRemoteSyncMessage(remoteChannelRef.current, {
            type: 'MASTER_FLAGS_PATCH',
            roomId,
            payload: {
              allowAdminLogoEdit: Boolean(next.standings.allowAdminLogoEdit),
              allowAdminStatusEdit: Boolean(next.standings.allowAdminStatusEdit),
              allowAdminWwcdEdit: Boolean(next.standings.allowAdminWwcdEdit),
              allowAdminPosterView: next.standings.allowAdminPosterView !== false,
              allowAdminMvpEdit: Boolean(next.standings.allowAdminMvpEdit),
              allowAdminDataManager: Boolean(next.standings.allowAdminDataManager),
              adminLinkToken: next.standings.adminLinkToken || '',
              adminLinkRevoked: Boolean(next.standings.adminLinkRevoked),
              ...(next.standings.ingameHudVariant
                ? { ingameHudVariant: next.standings.ingameHudVariant }
                : {}),
            },
            timestamp: Date.now(),
          });
        }
        sendBroadcastOrStandingsPatch(remoteDeltaMsg);
        flushConfigToDb(next, undefined, { force: true });
      } else if (immediateRemote) {
        const sent = sendBroadcastOrStandingsPatch(remoteDeltaMsg);
        if (!sent && (remoteChannelRef.current?.state === 'closed' || remoteChannelRef.current?.state === 'errored')) {
          remoteChannelRef.current.subscribe();
        }
        scheduleDbPersist(sent);
      } else {
        scheduleDbPersist(true);
        remoteTimerRef.current = setTimeout(() => {
          const curCfg = latestConfigRef.current;
          const sent = sendBroadcastOrStandingsPatch(
            isStandingsOnlyDelta && curCfg?.standings
              ? {
                  type: 'STANDINGS_SYNC_PATCH',
                  roomId,
                  payload: slimStandingsPayload(curCfg.standings),
                  timestamp: Date.now(),
                }
              : {
                  type: 'CONFIG_UPDATE',
                  roomId,
                  payload: curCfg,
                  buildId: CURRENT_BUILD_ID,
                  timestamp: Date.now(),
                }
          );
          if (!sent && (remoteChannelRef.current?.state === 'closed' || remoteChannelRef.current?.state === 'errored')) {
            remoteChannelRef.current.subscribe();
          }
          if (!sent) {
            scheduleDbPersist(false);
          }
        }, 90);
      }
    },
    [
      flushConfigToDb,
      isStandingsOnly,
      isCasterOnly,
      isExternalRoomMode,
      ensureMaster1IngameConfig,
      roomId,
      route.isObs,
      route.roomId,
      route.adminToken,
    ]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prevCfg = undoStackRef.current.pop();
    setUndoCount(undoStackRef.current.length);
    lastUndoPushAtRef.current = 0;
    if (prevCfg) {
      updateConfig(prevCfg, { immediateRemote: true, recordHistory: false });
    }
  }, [updateConfig]);

  const triggerStinger = useCallback(() => {
    setStingerRunKey((k) => k + 1);
    const msg = {
      type: 'TRIGGER_STINGER',
      roomId,
      timestamp: Date.now(),
    };
    postSyncMessage(channelRef.current, msg);
    sendRemoteSyncMessage(remoteChannelRef.current, msg);
  }, [roomId]);

  const toggleLoopPaused = useCallback(() => {
    setLoopPaused((prev) => {
      const next = !prev;
      const msg = {
        type: 'TOGGLE_LOOP',
        roomId,
        payload: { paused: next },
        timestamp: Date.now(),
      };
      postSyncMessage(channelRef.current, msg);
      sendRemoteSyncMessage(remoteChannelRef.current, msg);
      return next;
    });
  }, [roomId]);

  useEffect(() => {
    if (route.isObs) return undefined;
    const onKeyDown = (e) => {
      if (e.code === 'Escape') {
        setAddSourceMenuOpen(false);
        setAddingScene(false);
        setSavingPreset(false);
        return;
      }
      const tag = e.target?.tagName;
      const isTextInput =
        e.target?.isContentEditable ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !isTextInput) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (isStandingsOnly) return;
      if (e.code !== 'Space') return;
      if (isTextInput || tag === 'BUTTON') {
        return;
      }
      e.preventDefault();
      triggerStinger();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [route.isObs, isStandingsOnly, triggerStinger, handleUndo]);

  useEffect(() => {
    if (!addSourceMenuOpen) return undefined;
    const onPointerDownOutside = (e) => {
      if (addSourceMenuRef.current && !addSourceMenuRef.current.contains(e.target)) {
        setAddSourceMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [addSourceMenuOpen]);

  const obsUrl = useMemo(
    () => buildObsUrl(config, obsLayer, obsOrigin, config.activeSceneId, roomId, obsForceLocal),
    [config, obsLayer, obsOrigin, roomId, obsForceLocal]
  );

  // Sync unified PMGC overlayWidgets to localStorage + OBS /overlay (throttled BroadcastChannel & WS relay)
  const overlayWidgetsJson = useMemo(
    () => JSON.stringify(mergeOverlayWidgets(config?.overlayWidgets)),
    [config?.overlayWidgets]
  );
  useEffect(() => {
    if (route.isObs) return;
    let parsed;
    try {
      parsed = JSON.parse(overlayWidgetsJson);
    } catch {
      parsed = undefined;
    }
    const merged = mergeOverlayWidgets(parsed);
    saveOverlayWidgetsLocal(merged);
    broadcastOverlayWidgetsMsg('OVERLAY_WIDGETS_SYNC', { overlayWidgets: merged });
  }, [overlayWidgetsJson, route.isObs]);

  // Reply to OBS CEF cold-start OVERLAY_WIDGETS_REQUEST handshakes & honor auto-unpin signals
  useEffect(() => {
    if (route.isObs) return undefined;
    return subscribeOverlayWidgetsControl((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'DECK_ACK' && msg.command === 'OVERLAY_WIDGETS_REQUEST') {
        const latest = mergeOverlayWidgets(latestConfigRef.current?.overlayWidgets);
        broadcastOverlayWidgetsMsg(
          'OVERLAY_WIDGETS_SYNC',
          { overlayWidgets: latest },
          { immediate: true }
        );
      } else if (
        msg.type === 'DECK_ACK' &&
        msg.command === 'OVERLAY_WIDGETS_PIN' &&
        msg.payload?.widgetKey === null &&
        msg.payload?.reason === 'LIVE_ACTIVITY'
      ) {
        setPmgcPinnedWidgetKey(null);
      } else if (
        msg.type === 'OVERLAY_WIDGETS_PIN' &&
        msg.widgetKey === null &&
        msg.reason === 'LIVE_ACTIVITY'
      ) {
        setPmgcPinnedWidgetKey(null);
      }
    });
  }, [route.isObs]);

  const handleChangePmgcWidgets = useCallback(
    (nextWidgets, immediateRemote = true) => {
      const merged = mergeOverlayWidgets(nextWidgets);
      updateConfig(
        (cur) => ({
          ...(cur || config),
          overlayWidgets: merged,
        }),
        { immediateRemote }
      );
    },
    [config, updateConfig]
  );

  const handleUpdatePmgcWidgetOffset = useCallback(
    (widgetKey, offsetPatch) => {
      updateConfig(
        (cur) => {
          const base = cur || config;
          const prevW = mergeOverlayWidgets(base.overlayWidgets);
          return {
            ...base,
            overlayWidgets: mergeOverlayWidgets({
              ...prevW,
              [widgetKey]: { ...prevW[widgetKey], ...offsetPatch },
            }),
          };
        },
        { immediateRemote: false }
      );
    },
    [config, updateConfig]
  );

  const handleTogglePinPmgcWidget = useCallback((widgetKey) => {
    const nextKey = widgetKey || null;
    setPmgcPinnedWidgetKey(nextKey);
    broadcastOverlayWidgetsMsg('OVERLAY_WIDGETS_PIN', { widgetKey: nextKey });
    sendRemoteSyncMessage(remoteChannelRef.current, {
      type: 'PMGC_WIDGET_PIN',
      widgetKey: nextKey,
    });
  }, []);

  const handleTestTriggerPmgcWidget = useCallback((ev) => {
    if (!ev) return;
    setPmgcTestEvent({ ...ev, _ts: Date.now() });
    broadcastOverlayWidgetsMsg('OVERLAY_WIDGETS_TEST', { event: ev });
    sendRemoteSyncMessage(remoteChannelRef.current, {
      type: 'PMGC_WIDGET_TEST',
      event: ev,
    });
  }, []);

  const handleTriggerWwcdBumper = useCallback(
    (payload) => {
      if (!payload) return;
      const rawLogo = String(payload.logoUrl || '').trim();
      // Keep remote WS trigger payload compact (<1KB) when logo is a large base64 DataURL already in config.standings.rows
      const wireLogo = rawLogo.length <= 2048 ? rawLogo : '';
      const bumperCfg = latestConfigRef.current?.overlayWidgets?.wwcdBumper || null;
      const ev = {
        eventType: 'WWCD_BUMPER',
        teamId: String(payload.teamId || payload.id || ''),
        slot: String(payload.slot ?? '01').padStart(2, '0'),
        tag: String(payload.tag || payload.teamTag || 'WWCD')
          .trim()
          .toUpperCase()
          .slice(0, 8),
        name: String(payload.name || payload.teamName || 'WINNER').trim().slice(0, 36),
        kills: Math.max(0, Number(payload.kills) || 0),
        match: String(payload.match || 'MATCH 1').trim().toUpperCase().slice(0, 24),
        logoUrl: wireLogo,
        _ts: Date.now(),
      };
      setWwcdBumperEvent({ ...ev, logoUrl: rawLogo, _overrideConfig: bumperCfg });
      broadcastOverlayWidgetsMsg(
        'OVERLAY_WWCD_BUMPER',
        { event: ev, wwcdBumper: bumperCfg },
        { immediate: true }
      );
      const syncMsg = {
        type: 'TRIGGER_WWCD_BUMPER',
        roomId,
        event: ev,
        wwcdBumper: bumperCfg,
        timestamp: Date.now(),
      };
      postSyncMessage(channelRef.current, syncMsg);
      sendRemoteSyncMessage(remoteChannelRef.current, syncMsg);
    },
    [roomId]
  );

  const handleStopWwcdBumper = useCallback(() => {
    setWwcdBumperEvent(null);
    broadcastOverlayWidgetsMsg('OVERLAY_WWCD_BUMPER_STOP', {}, { immediate: true });
    const stopMsg = { type: 'STOP_WWCD_BUMPER', roomId, timestamp: Date.now() };
    postSyncMessage(channelRef.current, stopMsg);
    sendRemoteSyncMessage(remoteChannelRef.current, stopMsg);
  }, [roomId]);

  const handleTriggerOverallReveal = useCallback(() => {
    setOverallReplaySignal((n) => n + 1);
    const replayMsg = { type: 'TRIGGER_OVERALL_REVEAL', roomId, timestamp: Date.now() };
    postSyncMessage(channelRef.current, replayMsg);
    sendRemoteSyncMessage(remoteChannelRef.current, replayMsg);
  }, [roomId]);

  const handleTriggerTodaysMatchesReveal = useCallback(() => {
    setTodaysMatchesReplaySignal((n) => n + 1);
    const replayMsg = { type: 'TRIGGER_TODAYS_MATCHES_REVEAL', roomId, timestamp: Date.now() };
    postSyncMessage(channelRef.current, replayMsg);
    sendRemoteSyncMessage(remoteChannelRef.current, replayMsg);
  }, [roomId]);

  const handleUpdateTodaysMatchesSource = useCallback(
    (patch) => {
      updateConfig(
        (cur) => {
          const base = cur || config;
          return {
            ...base,
            todaysMatchesSource: mergeTodaysMatchesSource({
              ...(base.todaysMatchesSource || {}),
              ...(patch || {}),
            }),
          };
        },
        { immediateRemote: true }
      );
    },
    [config, updateConfig]
  );

  const handleTriggerIklanBreaktimeReveal = useCallback(() => {
    setIklanBreaktimeReplaySignal((n) => n + 1);
    const replayMsg = { type: 'TRIGGER_IKLAN_BREAKTIME_REVEAL', roomId, timestamp: Date.now() };
    postSyncMessage(channelRef.current, replayMsg);
    sendRemoteSyncMessage(remoteChannelRef.current, replayMsg);
  }, [roomId]);

  const handleUpdateIklanBreaktimeSource = useCallback(
    (patch) => {
      updateConfig(
        (cur) => {
          const base = cur || config;
          return {
            ...base,
            iklanBreaktimeSource: mergeIklanBreaktimeSource({
              ...(base.iklanBreaktimeSource || {}),
              ...(patch || {}),
            }),
          };
        },
        { immediateRemote: true }
      );
    },
    [config, updateConfig]
  );

  // Per-profile PhotoCraft sync (OFF by default so Salad's or other profiles' edits are never overwritten!).
  // Routes `Iklan Breaktime` -> `Artboard 4 - Broadcast Overlay` sidebar art + divider ONLY, keeping ALL
  // ScrimHub editing tools (RECAP tab, fonts, colors, gradients, Kotak Masa, times, WWCD dim) live & editable.
  const craftSyncCfg = config?.craftSync || {
    enabled: false,
    artboard: 'Artboard 4 - Broadcast Overlay',
    target: 'iklan-breaktime',
    syncMode: 'art+text',
    lastSyncedAt: 0,
  };

  // Gentle health probe (only when Craft Sync is ON on this profile) with clear disconnect notifications
  useEffect(() => {
    if (!craftSyncCfg.enabled) {
      setCraftHealth('idle');
      return undefined;
    }
    let cancelled = false;
    let prevState = 'idle';
    const checkHealth = async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 1600);
        const res = await fetch('http://127.0.0.1:4179/health', { signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error('bad status');
        const json = await res.json();
        const next = json?.photocraftOnline ? 'ready' : 'no-pc';
        if (cancelled) return;
        setCraftHealth(next);
        if (prevState === 'ready' && next === 'no-pc') {
          setCraftSyncKind('warn');
          setCraftSyncMsg('PhotoCraft Live MCP terputus — buka semula shortcut di Desktop.');
          setTimeout(() => setCraftSyncMsg(''), 5500);
        }
        prevState = next;
      } catch {
        if (cancelled) return;
        setCraftHealth('no-bridge');
        if (prevState === 'ready' || prevState === 'no-pc') {
          setCraftSyncKind('error');
          setCraftSyncMsg('Craft Bridge terputus — klik "ScrimHub Craft Bridge" di Desktop.');
          setTimeout(() => setCraftSyncMsg(''), 6000);
        }
        prevState = 'no-bridge';
      }
    };
    checkHealth();
    const timer = setInterval(checkHealth, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [craftSyncCfg.enabled]);

  const handleToggleCraftSync = useCallback(() => {
    updateConfig(
      (cur) => {
        const base = cur || config;
        const prev = base?.craftSync || {};
        return {
          ...base,
          craftSync: {
            enabled: !prev.enabled,
            artboard: prev.artboard || 'Artboard 4 - Broadcast Overlay',
            target: 'iklan-breaktime',
            syncMode: prev.syncMode || 'art+text',
            lastSyncedAt: Number(prev.lastSyncedAt) || 0,
          },
        };
      },
      { immediateRemote: true }
    );
  }, [config, updateConfig]);

  const handleToggleCraftSyncMode = useCallback(() => {
    updateConfig(
      (cur) => {
        const base = cur || config;
        const prev = base?.craftSync || {};
        const nextMode = (prev.syncMode || 'art+text') === 'art+text' ? 'sidebar' : 'art+text';
        return {
          ...base,
          craftSync: {
            enabled: Boolean(prev.enabled),
            artboard: prev.artboard || 'Artboard 4 - Broadcast Overlay',
            target: 'iklan-breaktime',
            syncMode: nextMode,
            lastSyncedAt: Number(prev.lastSyncedAt) || 0,
          },
        };
      },
      { immediateRemote: true }
    );
  }, [config, updateConfig]);

  const handleUpdateFromCraft = useCallback(async () => {
    if (craftSyncBusy) return;
    const curCfgSnap = latestConfigRef.current || config;
    const curCraft = curCfgSnap?.craftSync || {};
    if (!curCraft.enabled) {
      setCraftSyncKind('warn');
      setCraftSyncMsg('Craft Sync OFF untuk profile ini — hidupkan suis dahulu.');
      setTimeout(() => setCraftSyncMsg(''), 4000);
      return;
    }
    const targetArtboard = curCraft.artboard || 'Artboard 4 - Broadcast Overlay';
    const syncMode = curCraft.syncMode === 'sidebar' ? 'sidebar' : 'art+text';
    setCraftSyncBusy(true);
    setCraftSyncKind('info');
    setCraftSyncMsg(`Menarik "${targetArtboard}" (${syncMode === 'art+text' ? 'Art+Teks' : 'Art'})...`);
    try {
      const res = await fetch('http://127.0.0.1:4179/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artboard: targetArtboard, mode: syncMode }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson?.error || 'PhotoCraft bridge offline. Klik shortcut "ScrimHub Craft Bridge" di Desktop.'
        );
      }
      const abName = decodeURIComponent(res.headers.get('X-Craft-Artboard-Name') || targetArtboard);
      const sidebarWidthPx = Math.max(180, Math.min(560, Number(res.headers.get('X-Craft-Sidebar-Width-Px')) || 359));
      const rawDividerHex = String(res.headers.get('X-Craft-Divider-Hex') || '').trim();
      const dividerHex = /^#[0-9a-f]{6}$/i.test(rawDividerHex) ? rawDividerHex : null;
      let craftMeta = null;
      const rawMetaHdr = res.headers.get('X-Craft-Meta-Json');
      if (rawMetaHdr) {
        try {
          craftMeta = JSON.parse(decodeURIComponent(rawMetaHdr));
        } catch {
          craftMeta = null;
        }
      }
      const blob = await res.blob();
      const ext = blob.type.includes('webp') ? 'webp' : 'png';
      setCraftSyncMsg('Memuat naik ke Cloud (R2)...');
      const { uploadPlayerCutoutToStorage } = await import('./sync');
      const cloudUrl = await uploadPlayerCutoutToStorage(
        new File([blob], `artboard4-sidebar-${Date.now()}.${ext}`, { type: blob.type || 'image/webp' }),
        roomId
      );

      // In 'sidebar' (Art Sahaja), only sidebar artwork + divider update.
      // In 'art+text', also sync RECAP text/visibility, badge color & M1..M5 times while keeping GSAP + Sheets + WWCD!
      updateConfig(
        (cur) => {
          const base = cur || config;
          const prevIb = mergeIklanBreaktimeSource(base?.iklanBreaktimeSource);
          const nextIb = {
            ...prevIb,
            sidebarArtUrl: cloudUrl,
            sidebarArtHeightPct: 100,
            sidebarWidthPx,
            ...(dividerHex ? { sidebarLineColor: dividerHex } : {}),
          };
          if (syncMode === 'art+text' && craftMeta) {
            if (typeof craftMeta.showTab === 'boolean') nextIb.showTab = craftMeta.showTab;
            if (typeof craftMeta.tabText === 'string') nextIb.tabText = craftMeta.tabText;
            if (typeof craftMeta.tabFont === 'string' && craftMeta.tabFont.trim()) {
              nextIb.tabFont = craftMeta.tabFont.trim();
            }
            if (
              typeof craftMeta.tabColor1 === 'string' &&
              /^#[0-9a-f]{6}$/i.test(craftMeta.tabColor1)
            ) {
              nextIb.tabColor1 = craftMeta.tabColor1;
            }
            if (craftMeta.matchTimes && typeof craftMeta.matchTimes === 'object') {
              nextIb.matchTimes = { ...prevIb.matchTimes, ...craftMeta.matchTimes };
            }
          }
          return {
            ...base,
            iklanBreaktimeSource: mergeIklanBreaktimeSource(nextIb),
            craftSync: {
              enabled: true,
              artboard: abName,
              target: 'iklan-breaktime',
              syncMode,
              lastSyncedAt: Date.now(),
            },
          };
        },
        { immediateRemote: true, flushNow: true }
      );
      setCraftSyncKind('ok');
      setCraftHealth('ready');
      const recapNote =
        syncMode === 'art+text' && craftMeta && typeof craftMeta.tabText === 'string'
          ? ` (RECAP: ${craftMeta.tabText ? `"${craftMeta.tabText}"` : 'kosong'})`
          : '';
      setCraftSyncMsg(`Siap! "${abName}" → Iklan Breaktime${recapNote}.`);
      setTimeout(() => setCraftSyncMsg(''), 5000);
    } catch (err) {
      const msg = String(err?.message || '');
      const isOffline = /failed to fetch|network|abort/i.test(msg);
      if (isOffline) setCraftHealth('no-bridge');
      else if (/offline|7878/i.test(msg)) setCraftHealth('no-pc');
      setCraftSyncKind('error');
      setCraftSyncMsg(
        isOffline
          ? 'Bridge belum jalan — klik "ScrimHub Craft Bridge" di Desktop.'
          : msg
      );
      setTimeout(() => setCraftSyncMsg(''), 6500);
    } finally {
      setCraftSyncBusy(false);
    }
  }, [craftSyncBusy, config, roomId, updateConfig]);

  const handleUpdateOverallRankingSource = useCallback(
    (patch) => {
      updateConfig(
        (cur) => {
          const base = cur || config;
          return {
            ...base,
            overallRankingSource: mergeOverallRankingSource({
              ...(base.overallRankingSource || {}),
              ...(patch || {}),
            }),
          };
        },
        { immediateRemote: true }
      );
    },
    [config, updateConfig]
  );

  const openPlayerCutoutForTop1 = useCallback((preferredRowId = null) => {
    const targetId = typeof preferredRowId === 'string' && preferredRowId.trim() ? preferredRowId : null;
    if (targetId) {
      setPlayerCutoutRowId(targetId);
      setPlayerCutoutOpen(true);
      return;
    }
    const sorted = computeStandingsSorted(config?.standings);
    setPlayerCutoutRowId(sorted[0]?.id || config?.standings?.rows?.[0]?.id || null);
    setPlayerCutoutOpen(true);
  }, [config?.standings]);

  // Safety auto-clear so the Sheets LIVE badge always resets even if Mini Stage is collapsed
  useEffect(() => {
    if (!wwcdBumperEvent?._ts) return undefined;
    const effectiveCfg = wwcdBumperEvent._overrideConfig || config?.overlayWidgets?.wwcdBumper;
    const speed = Math.max(0.5, Number(effectiveCfg?.speed) || 1);
    const totalMs = getWwcdBumperTotalDurationMs(effectiveCfg);
    const timeoutMs = Math.ceil(totalMs / speed) + 450;
    const ts = wwcdBumperEvent._ts;
    const timer = setTimeout(() => {
      setWwcdBumperEvent((cur) => (cur?._ts === ts ? null : cur));
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [wwcdBumperEvent, config?.overlayWidgets?.wwcdBumper]);
  const supportedMime = useMemo(() => getSupportedWebmMimeType(), []);
  const activeSceneConfig = useMemo(
    () => resolveConfigForScene(config, config.activeSceneId),
    [config]
  );

  useEffect(() => {
    dragOverLogoRowIdRef.current = dragOverLogoRowId;
  }, [dragOverLogoRowId]);

  useEffect(() => {
    autoCutLogoBgRef.current = autoCutLogoBg;
  }, [autoCutLogoBg]);

  useEffect(() => {
    standingsRowsRef.current = Array.isArray(config.standings?.rows) ? config.standings.rows : [];
  }, [config.standings?.rows]);

  // Prevent browser/WebView2 from navigating away when a user drags & drops an image slightly outside a row
  useEffect(() => {
    if (route.isObs) return undefined;
    const preventNav = (e) => {
      if (e.defaultPrevented) return;
      const types = Array.from(e?.dataTransfer?.types || []);
      if (types.some((t) => /file|uri|html|image|url/i.test(String(t)))) {
        e.preventDefault();
      }
    };
    window.addEventListener('dragover', preventNav);
    window.addEventListener('drop', preventNav);
    return () => {
      window.removeEventListener('dragover', preventNav);
      window.removeEventListener('drop', preventNav);
    };
  }, [route.isObs]);

  // Tauri v2 Desktop intercepts OS file drag-and-drop (File Explorer, Discord Desktop, WhatsApp Desktop)
  // via webview-scoped events (emit_to_webview -> getCurrentWebview().onDragDropEvent) instead of HTML5 ondrop.
  useEffect(() => {
    if (route.isObs || (isStandingsOnly && !config.standings?.allowAdminLogoEdit)) return undefined;
    const tauriApi = typeof window !== 'undefined' ? window.__TAURI__ : null;
    const getCurWebview = tauriApi?.webview?.getCurrentWebview;
    const eventListen = tauriApi?.event?.listen;
    if (typeof getCurWebview !== 'function' && typeof eventListen !== 'function') return undefined;

    const findSheetRowAtPoint = (pos) => {
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
      const dpr = window.devicePixelRatio || 1;
      const points = dpr !== 1 ? [[pos.x / dpr, pos.y / dpr], [pos.x, pos.y]] : [[pos.x, pos.y]];
      for (const [cx, cy] of points) {
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
        const els = document.elementsFromPoint(cx, cy);
        for (const el of els) {
          const hit = el?.closest?.('[data-sheet-logo-row-id]');
          if (hit) {
            return {
              rowId: hit.getAttribute('data-sheet-logo-row-id') || '',
              slotNum: Number(hit.getAttribute('data-sheet-logo-slot')) || 0,
            };
          }
        }
        // Fallback rect scan (handles CSS zoom / transformed Sheets containers accurately)
        const nodes = document.querySelectorAll('[data-sheet-logo-row-id]');
        for (const node of nodes) {
          const rect = node.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom) {
            return {
              rowId: node.getAttribute('data-sheet-logo-row-id') || '',
              slotNum: Number(node.getAttribute('data-sheet-logo-slot')) || 0,
            };
          }
        }
      }
      return null;
    };

    const handleNativeDropPath = async (targetRowId, targetSlotNum, filePath) => {
      const rowsList = standingsRowsRef.current || [];
      const targetRow = rowsList.find((r) => r?.id === targetRowId);
      if (!targetRow || targetRow.locked) return;
      const resolvedSlot = Number(targetSlotNum) || Number(targetRow.slot) || 0;
      setLogoUploadError('');
      setUploadingLogoRowId(targetRow.id);
      setLogoUploading(true);
      try {
        const blob = await loadImagePreviewBlob(filePath);
        const fileName = String(filePath).split(/[\\/]/).pop() || `logo_${Date.now()}.jpg`;
        const droppedFile = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
        const processed = await processTeamLogoAutoCut(droppedFile, {
          autoCut: autoCutLogoBgRef.current,
          tolerance: 42,
        });
        const publicUrl = await uploadTeamLogoToStorage(processed.file, roomId);
        updateConfig(
          (cur) => {
            const base = cur || {};
            const prevRows = base.standings?.rows || [];
            return {
              ...base,
              standings: {
                ...base.standings,
                rows: prevRows.map((r) => (r.id === targetRow.id ? { ...r, logoUrl: publicUrl } : r)),
              },
            };
          },
          { immediateRemote: true }
        );
        const slotTag = `Slot #${String(resolvedSlot).padStart(2, '0')}`;
        if (logoQuickTimerRef.current) clearTimeout(logoQuickTimerRef.current);
        setLogoQuickStatus(
          processed.cutApplied
            ? `${slotTag} • Logo disimpan (BG dibuang auto • Saiz seragam)`
            : `${slotTag} • Logo disimpan (Saiz seragam)`
        );
        logoQuickTimerRef.current = setTimeout(() => setLogoQuickStatus(''), 4500);
      } catch (err) {
        setLogoUploadError(
          `${err?.message || 'Gagal membaca fail logo yang diseret.'} (Tip: jika format WebP/Discord, klik kanan gambar → Copy Image → klik baris slot & tekan Ctrl+V.)`
        );
      } finally {
        setUploadingLogoRowId(null);
        setLogoUploading(false);
      }
    };

    const handleDragPayload = (type, payload) => {
      if (type === 'enter' || type === 'over') {
        const hit = findSheetRowAtPoint(payload?.position);
        setDragOverLogoRowId(hit?.rowId || null);
      } else if (type === 'leave') {
        setDragOverLogoRowId(null);
      } else if (type === 'drop') {
        const paths = Array.isArray(payload?.paths) ? payload.paths : [];
        const hit = findSheetRowAtPoint(payload?.position);
        const targetRowId = hit?.rowId || dragOverLogoRowIdRef.current || '';
        setDragOverLogoRowId(null);
        if (paths.length === 0) return;
        if (!targetRowId) {
          setLogoUploadError('Lepaskan gambar tepat di atas baris team atau kotak LOGO pada Sheets.');
          return;
        }
        const imgPath = paths.find((p) => /\.(png|jpe?g|webp|gif|bmp)$/i.test(String(p || '')));
        if (!imgPath) {
          setLogoUploadError('Fail yang diseret bukan gambar PNG/JPG/WebP.');
          return;
        }
        handleNativeDropPath(targetRowId, hit?.slotNum || 0, String(imgPath));
      }
    };

    let active = true;
    const unlisteners = [];
    const bindTauriDrag = async () => {
      try {
        if (typeof getCurWebview === 'function') {
          const webview = getCurWebview();
          if (webview && typeof webview.onDragDropEvent === 'function') {
            const un = await webview.onDragDropEvent((ev) => {
              if (!active) return;
              const p = ev?.payload || {};
              handleDragPayload(p.type, p);
            });
            unlisteners.push(un);
            return;
          }
        }
        if (typeof eventListen === 'function') {
          const opts = { target: { kind: 'Webview', label: 'main' } };
          const uEnter = await eventListen('tauri://drag-enter', (ev) => active && handleDragPayload('enter', ev?.payload), opts);
          const uOver = await eventListen('tauri://drag-over', (ev) => active && handleDragPayload('over', ev?.payload), opts);
          const uLeave = await eventListen('tauri://drag-leave', () => active && handleDragPayload('leave', {}), opts);
          const uDrop = await eventListen('tauri://drag-drop', (ev) => active && handleDragPayload('drop', ev?.payload), opts);
          unlisteners.push(uEnter, uOver, uLeave, uDrop);
        }
      } catch {
        // Ignore outside Tauri runtime
      }
    };
    bindTauriDrag();
    return () => {
      active = false;
      unlisteners.forEach((fn) => {
        try {
          fn?.();
        } catch {
          // Ignore cleanup errors
        }
      });
    };
  }, [route.isObs, isStandingsOnly, config.standings?.allowAdminLogoEdit, roomId, updateConfig]);

  // Pure OBS Browser Source view (also renders PMGC live overlays remotely via CF/Supabase)
  if (route.isObs) {
    return (
      <>
        <OverlayStage
          config={config}
          backdrop="alpha"
          showSafeZones={false}
          loopPaused={loopPaused}
          stingerRunKey={stingerRunKey}
          layer={route.layer}
          activeSceneId={route.lockedSceneId || config.activeSceneId}
          elimNoticeEvent={elimNotice}
          isObs
        />
        <RemotePmgcOverlayLayer
          config={config}
          activeSceneId={route.lockedSceneId || config.activeSceneId}
          pinnedWidgetKey={pmgcPinnedWidgetKey}
          testEvent={pmgcTestEvent}
          resetSignal={pmgcResetSignal}
          onClearPin={() => setPmgcPinnedWidgetKey(null)}
          onClearTestEvent={() => setPmgcTestEvent(null)}
          wwcdBumperEvent={wwcdBumperEvent}
          onClearWwcdBumper={() => setWwcdBumperEvent(null)}
          overallReplaySignal={overallReplaySignal}
          todaysMatchesReplaySignal={todaysMatchesReplaySignal}
          iklanBreaktimeReplaySignal={iklanBreaktimeReplaySignal}
        />
      </>
    );
  }

  const activeSponsors = activeSceneConfig.sponsors.filter((s) => s.active);
  const currentSponsor = activeSponsors[activeSponsorIdx % Math.max(1, activeSponsors.length)];
  const cutPointMs = Math.round(config.stinger.durationMs * config.stinger.cutPointRatio);
  const activeSceneObj =
    (config.scenes || []).find((s) => s.id === config.activeSceneId) ||
    (config.scenes || [])[0] ||
    null;
  const activeSources = Array.isArray(activeSceneObj?.sources) ? activeSceneObj.sources : [];
  const selectedSourceObj = activeSources.find((s) => s.id === selectedSourceId) || null;

  const measureDataUrlBox = (dataUrl, maxBox = 380) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const nw = img.naturalWidth || maxBox;
        const nh = img.naturalHeight || maxBox;
        const ratio = Math.min(maxBox / nw, maxBox / nh);
        resolve({ baseW: Math.round(nw * ratio), baseH: Math.round(nh * ratio) });
      };
      img.onerror = () => resolve({ baseW: maxBox, baseH: maxBox });
      img.src = dataUrl;
    });

  const handleResetWorkspace = () => {
    if (!window.confirm('Reset semua scene & source kepada paparan kosong asal?')) return;
    const blank = ensureMaster1IngameConfig(
      normalizeOverlayConfig(structuredClone(PRESETS.tournament))
    );
    setSelectedPresetId('');
    setSelectedSourceId(null);
    setEditingSponsorImgId(null);
    updateConfig(blank);
  };

  const handleSelectLivePreset = (presetId) => {
    setSelectedPresetId(presetId);
    if (!presetId) {
      hasPickedInitialProfileRef.current = true;
      return;
    }
    const found = userPresets.find((p) => p.id === presetId);
    if (!found?.config) return;
    const nextCfg = ensureMaster1IngameConfig(
      normalizeOverlayConfig(structuredClone(found.config))
    );
    const nextScene =
      (nextCfg.scenes || []).find((s) => s.id === nextCfg.activeSceneId) || nextCfg.scenes?.[0];
    setEditingSponsorImgId(null);
    setSelectedSourceId(nextScene?.sources?.[0]?.id || null);

    const targetRoomId = found.roomId || roomId;
    if (targetRoomId && typeof window !== 'undefined' && !route.isObs && !isStandingsOnly) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('room', targetRoomId);
        window.history.replaceState({}, '', url.pathname + url.search);
      } catch {
        // Ignore history update failure
      }
    }
    if (targetRoomId && targetRoomId !== roomId) {
      // Allow the new room's useEffect([roomId]) to pull fresher live scores if present in DB,
      // or use unsynced local backup for that room without overwriting live DB with stale preset snapshot.
      const roomBackup = loadRoomLocalBackup(targetRoomId);
      const bootCfg = roomBackup?.config?.sponsors
        ? ensureMaster1IngameConfig(roomBackup.config)
        : nextCfg;
      hasPickedInitialProfileRef.current = false;
      latestConfigRef.current = bootCfg;
      lastSavedJsonRef.current = '';
      setConfig(bootCfg);
      setSelectedProfileRoomId(targetRoomId);
    } else if (hasHydratedRef.current) {
      // Already live in this exact room — never overwrite newer DB/live edits with an older preset snapshot
      hasPickedInitialProfileRef.current = true;
    } else {
      hasPickedInitialProfileRef.current = true;
      updateConfig(nextCfg);
    }
    setActiveTab(isDerhakaMaster ? 'standings' : 'properties');
  };

  const handleCreateProfileFromGate = (e) => {
    e?.preventDefault?.();
    const trimmed = newProfileGateName.trim();
    if (!trimmed) return;
    hasPickedInitialProfileRef.current = true;
    const rawBaseCfg =
      newProfileGateBase === 'current'
        ? normalizeOverlayConfig(structuredClone(latestConfigRef.current))
        : normalizeOverlayConfig(structuredClone(PRESETS.tournament));
    const baseCfg = ensureMaster1IngameConfig(rawBaseCfg);
    const id = `preset-${Date.now()}`;
    const newRoomId = createIsolatedProfileRoomId(ownerUserId);
    const entry = {
      id,
      roomId: newRoomId,
      name: trimmed.slice(0, 32),
      updatedAt: Date.now(),
      config: structuredClone(baseCfg),
    };
    const nextList = [entry, ...userPresets];
    const res = saveUserPresets(nextList, ownerUserId, ownerEmail);
    if (!res.ok) {
      setUploadError(res.error || 'Storan lokal profile penuh; mencipta profile terus ke awan.');
    }
    const syncedList = res.presets || nextList;
    setUserPresets(syncedList);
    setSelectedPresetId(id);
    setNewProfileGateName('');
    setEditingSponsorImgId(null);
    const nextScene =
      (baseCfg.scenes || []).find((s) => s.id === baseCfg.activeSceneId) || baseCfg.scenes?.[0];
    setSelectedSourceId(nextScene?.sources?.[0]?.id || null);
    latestConfigRef.current = baseCfg;
    lastSavedJsonRef.current = JSON.stringify(baseCfg);
    setConfig(baseCfg);
    saveRoomLocalBackup(newRoomId, baseCfg, { synced: true });
    if (typeof window !== 'undefined' && !route.isObs && !isStandingsOnly) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('room', newRoomId);
        window.history.replaceState({}, '', url.pathname + url.search);
      } catch {
        // Ignore history update failure
      }
    }
    setSelectedProfileRoomId(newRoomId);
    saveOverlayRoomToDb(newRoomId, baseCfg);
    deletedPresetIdsRef.current = deletedPresetIdsRef.current.filter((d) => d !== id);
    saveCloudProfilesToDb(syncedList, ownerUserId, ownerEmail, deletedPresetIdsRef.current);
    setShowCreateProfileForm(false);
    setActiveTab(isDerhakaMaster ? 'standings' : 'properties');
  };

  const handleSaveUserPreset = async (e) => {
    e?.preventDefault?.();
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const existingIdx = userPresets.findIndex(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase()
    );
    const id = existingIdx >= 0 ? userPresets[existingIdx].id : `preset-${Date.now()}`;
    const targetRoomId =
      existingIdx >= 0
        ? userPresets[existingIdx].roomId || roomId
        : createIsolatedProfileRoomId(ownerUserId);
    const snapshotCfg = structuredClone(latestConfigRef.current);
    const entry = {
      id,
      roomId: targetRoomId,
      name: trimmed.slice(0, 32),
      updatedAt: Date.now(),
      config: snapshotCfg,
    };
    const nextList =
      existingIdx >= 0
        ? userPresets.map((p, i) => (i === existingIdx ? entry : p))
        : [entry, ...userPresets];
    const res = saveUserPresets(nextList, ownerUserId, ownerEmail);
    if (!res.ok) {
      setUploadError(res.error || 'Gagal menyimpan salinan lokal profile; tetap menyegerak ke awan.');
    }
    const syncedList = res.presets || nextList;
    setUserPresets(syncedList);
    setSelectedPresetId(id);
    setNewPresetName('');
    setSavingPreset(false);
    deletedPresetIdsRef.current = deletedPresetIdsRef.current.filter((d) => d !== id);
    if (targetRoomId && targetRoomId !== roomId) {
      hasPickedInitialProfileRef.current = true;
      saveRoomLocalBackup(targetRoomId, snapshotCfg, { synced: false });
      if (typeof window !== 'undefined' && !route.isObs && !isStandingsOnly) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('room', targetRoomId);
          window.history.replaceState({}, '', url.pathname + url.search);
        } catch {
          // Ignore history update failure
        }
      }
      setSelectedProfileRoomId(targetRoomId);
      setDbSyncState({ status: 'syncing', error: null });
      const [saveRes, cloudRes] = await Promise.all([
        saveOverlayRoomToDb(targetRoomId, snapshotCfg),
        saveCloudProfilesToDb(syncedList, ownerUserId, ownerEmail, deletedPresetIdsRef.current),
      ]);
      if (saveRes?.ok && cloudRes?.ok) {
        saveRoomLocalBackup(targetRoomId, snapshotCfg, { synced: true });
        setDbSyncState({ status: 'synced', error: null });
        setPresetSavedFlash(true);
        setTimeout(() => setPresetSavedFlash(false), 2200);
      } else {
        setDbSyncState({
          status: 'error',
          error: saveRes?.error || cloudRes?.error || 'Gagal simpan Profile ke awan',
        });
      }
    } else {
      saveRoomLocalBackup(roomId, snapshotCfg, { synced: false });
      const [roomRes, cloudRes] = await Promise.all([
        flushConfigToDb(snapshotCfg, undefined, { force: true }),
        saveCloudProfilesToDb(syncedList, ownerUserId, ownerEmail, deletedPresetIdsRef.current),
      ]);
      if (roomRes?.ok && cloudRes?.ok) {
        setPresetSavedFlash(true);
        setTimeout(() => setPresetSavedFlash(false), 2200);
      } else if (!cloudRes?.ok) {
        setDbSyncState({
          status: 'error',
          error: cloudRes?.error || 'Gagal simpan salinan Profile ke awan',
        });
      }
    }
  };

  const handleDeleteUserPreset = (id) => {
    const filtered = userPresets.filter((p) => p.id !== id);
    const res = saveUserPresets(filtered, ownerUserId, ownerEmail);
    const nextList = res.presets || filtered;
    setUserPresets(nextList);
    if (selectedPresetId === id) {
      setSelectedPresetId('');
      setSelectedProfileRoomId(null);
    }
    const nextDeleted = Array.from(new Set([...deletedPresetIdsRef.current, id])).slice(-60);
    deletedPresetIdsRef.current = nextDeleted;
    saveCloudProfilesToDb(nextList, ownerUserId, ownerEmail, nextDeleted);
  };

  const handleRenameUserPreset = (id, rawNextName) => {
    const cleanName = String(rawNextName || '').trim().slice(0, 48);
    if (!id || !cleanName) {
      setRenamingPresetId(null);
      return;
    }
    const existing = userPresets.find((p) => p.id === id);
    if (!existing || existing.name === cleanName) {
      setRenamingPresetId(null);
      return;
    }
    const nextList = userPresets.map((p) =>
      p.id === id ? { ...p, name: cleanName, updatedAt: Date.now() } : p
    );
    const res = saveUserPresets(nextList, ownerUserId, ownerEmail);
    const syncedList = res.presets || nextList;
    setUserPresets(syncedList);
    setRenamingPresetId(null);
    saveCloudProfilesToDb(syncedList, ownerUserId, ownerEmail, deletedPresetIdsRef.current);
  };

  const handleDuplicateUserPreset = async (sourcePreset) => {
    if (!sourcePreset) return;
    let baseRaw = sourcePreset.roomId === roomId ? latestConfigRef.current : sourcePreset.config;
    if (sourcePreset.roomId && sourcePreset.roomId !== roomId) {
      const remoteRow = await fetchOverlayRoomFromDb(sourcePreset.roomId, {
        includePresets: false,
      });
      if (remoteRow && !remoteRow._fetchError && remoteRow.config?.sponsors) {
        baseRaw = remoteRow.config;
      }
    }
    const clonedCfg = normalizeOverlayConfig(structuredClone(baseRaw || PRESETS.tournament));
    if (clonedCfg.standings) {
      clonedCfg.standings = {
        ...clonedCfg.standings,
        adminLinkToken: createAdminLinkToken(),
        adminLinkRevoked: false,
      };
    }
    const id = `preset-${Date.now()}`;
    const newRoomId = createIsolatedProfileRoomId(ownerUserId);
    const copyName = `${String(sourcePreset.name || 'Profile').trim()} Copy`.slice(0, 32);
    const entry = {
      id,
      roomId: newRoomId,
      name: copyName,
      updatedAt: Date.now(),
      config: clonedCfg,
    };
    const nextList = [entry, ...userPresets];
    const res = saveUserPresets(nextList, ownerUserId, ownerEmail);
    const syncedList = res.presets || nextList;
    setUserPresets(syncedList);
    saveRoomLocalBackup(newRoomId, clonedCfg, { synced: false });
    deletedPresetIdsRef.current = deletedPresetIdsRef.current.filter((d) => d !== id);
    const [roomSaveRes] = await Promise.all([
      saveOverlayRoomToDb(newRoomId, clonedCfg),
      saveCloudProfilesToDb(syncedList, ownerUserId, ownerEmail, deletedPresetIdsRef.current),
    ]);
    if (roomSaveRes?.ok) {
      saveRoomLocalBackup(newRoomId, clonedCfg, { synced: true });
    }
  };

  const handleCopyProfileCardLink = async (key, url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCardLinkKey(key);
      setTimeout(() => setCopiedCardLinkKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const updateActiveSceneLoop = (patch, opts = { immediateRemote: true }) => {
    const cur = latestConfigRef.current;
    const targetId = cur.activeSceneId || cur.scenes?.[0]?.id;
    const nextScenes = (cur.scenes || []).map((sc) => {
      if (sc.id !== targetId) return sc;
      const baseLoop = sc.loop || createDefaultSceneLoop();
      return { ...sc, loop: { ...baseLoop, ...patch } };
    });
    updateConfig({ ...cur, scenes: nextScenes }, opts);
  };

  const applySourceOrderAndWidgets = (cur, targetId, nextSources, extraWidgetEnabled = null) => {
    const nextScenes = (cur.scenes || []).map((sc) => {
      if (sc.id !== targetId) return sc;
      return { ...sc, sources: nextSources };
    });
    const zMap = computeWidgetZIndicesFromSources(nextSources);
    const prevW = mergeOverlayWidgets(cur.overlayWidgets);
    const patchedW = { ...prevW };
    for (const [wk, z] of Object.entries(zMap)) {
      patchedW[wk] = { ...patchedW[wk], zIndex: z };
    }
    if (extraWidgetEnabled && typeof extraWidgetEnabled === 'object') {
      for (const [wk, en] of Object.entries(extraWidgetEnabled)) {
        if (patchedW[wk]) {
          patchedW[wk] = { ...patchedW[wk], enabled: Boolean(en) };
        }
      }
    }
    return {
      ...cur,
      scenes: nextScenes,
      overlayWidgets: mergeOverlayWidgets(patchedW),
    };
  };

  const updateActiveSceneSources = (
    updater,
    opts = { immediateRemote: true },
    extraWidgetEnabled = null
  ) => {
    const cur = latestConfigRef.current;
    const targetId = cur.activeSceneId || cur.scenes?.[0]?.id;
    const targetSc = (cur.scenes || []).find((sc) => sc.id === targetId);
    const prev = Array.isArray(targetSc?.sources) ? targetSc.sources : [];
    const nextSources = updater(prev);
    updateConfig(applySourceOrderAndWidgets(cur, targetId, nextSources, extraWidgetEnabled), opts);
  };

  const handleUpdateSceneSource = (
    sceneId,
    sourceId,
    patch,
    opts = { immediateRemote: true }
  ) => {
    const cur = latestConfigRef.current;
    let mirroredWidgetEnable = null;
    const nextScenes = (cur.scenes || []).map((sc) => {
      if (sc.id !== sceneId) return sc;
      const prev = Array.isArray(sc.sources) ? sc.sources : [];
      const exists = prev.some((src) => src.id === sourceId);
      const nextSources = exists
        ? prev.map((src) => {
            if (src.id !== sourceId) return src;
            const merged = { ...src, ...patch };
            if (typeof patch.visible === 'boolean') {
              const wk = SOURCE_TYPE_TO_WIDGET_KEY[merged.type];
              if (wk) mirroredWidgetEnable = { [wk]: patch.visible };
            }
            return merged;
          })
        : [normalizeSceneSource({ id: sourceId, ...patch }), ...prev];
      return {
        ...sc,
        sources: nextSources,
      };
    });
    if (mirroredWidgetEnable) {
      const prevW = mergeOverlayWidgets(cur.overlayWidgets);
      const patchedW = { ...prevW };
      for (const [wk, en] of Object.entries(mirroredWidgetEnable)) {
        patchedW[wk] = { ...patchedW[wk], enabled: Boolean(en) };
      }
      updateConfig(
        { ...cur, scenes: nextScenes, overlayWidgets: mergeOverlayWidgets(patchedW) },
        opts
      );
      return;
    }
    updateConfig({ ...cur, scenes: nextScenes }, opts);
  };

  const handleUpdateSource = (sourceId, patch, opts = { immediateRemote: true }) => {
    const cur = latestConfigRef.current;
    const targetId = cur.activeSceneId || cur.scenes?.[0]?.id;
    handleUpdateSceneSource(targetId, sourceId, patch, opts);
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
    setAddSourceMenuOpen(false);
    const targetScene = (config.scenes || []).find((s) => s.id === sceneId);
    setSelectedSourceId(targetScene?.sources?.[0]?.id || null);
    setInspectorFocus('source');
    updateConfig({ ...config, activeSceneId: sceneId });
  };

  const focusSceneProperties = (sceneId) => {
    setEditingSponsorImgId(null);
    setAddSourceMenuOpen(false);
    if (sceneId && sceneId !== config.activeSceneId) {
      const targetScene = (config.scenes || []).find((s) => s.id === sceneId);
      setSelectedSourceId(targetScene?.sources?.[0]?.id || null);
      updateConfig({ ...config, activeSceneId: sceneId });
    }
    setInspectorFocus('scene');
    setActiveTab('properties');
  };

  const focusSourceById = (sourceId, sponsorId = null) => {
    setAddSourceMenuOpen(false);
    setSelectedSourceId(sourceId);
    setEditingSponsorImgId(sponsorId);
    setInspectorFocus('source');
    setActiveTab('properties');
  };

  const handleStageSelectLayer = (layerKey, sourceId = null) => {
    if (sourceId) setSelectedSourceId(sourceId);
    if (layerKey !== 'sponsor-img') setEditingSponsorImgId(null);
    setInspectorFocus('source');
    setActiveTab('properties');
  };

  const handleAddSourceType = (type) => {
    setAddSourceMenuOpen(false);
    const widgetLabels = {
      text: 'Teks / Tajuk',
      'match-label': 'Label Match Live',
      'elim-notification': 'Notifikasi Eliminated',
      'logo-loop': 'Kotak Logo Sponsor',
      corner: 'Corner Badge',
      ticker: 'Ticker Bar',
      podium: 'Podium Card',
      standings: 'Jadual Standings Live',
      'ingame-standings': 'Teks Live · In-Game Standings',
      'standings-frame-hud': 'Teks Live · Standings Match',
      'pmgc-wwcd-bumper': 'Animasi WWCD (Bumper)',
      [OVERALL_RANKING_SOURCE_TYPE]: 'Animasi Overall Ranking',
      [TODAYS_MATCHES_SOURCE_TYPE]: "Today's Matches",
      [IKLAN_BREAKTIME_SOURCE_TYPE]: 'Iklan Breaktime',
      ...Object.fromEntries(PMGC_NATIVE_LAYER_SPECS.map((s) => [s.type, s.label])),
    };
    const pmgcSpec = PMGC_LAYER_SPEC_BY_TYPE[type];
    const mappedWidgetKey = SOURCE_TYPE_TO_WIDGET_KEY[type];
    const isSingleWidget =
      Boolean(pmgcSpec) ||
      type === 'pmgc-wwcd-bumper' ||
      type === OVERALL_RANKING_SOURCE_TYPE ||
      type === TODAYS_MATCHES_SOURCE_TYPE ||
      type === IKLAN_BREAKTIME_SOURCE_TYPE ||
      type === 'match-label' ||
      type === 'elim-notification' ||
      type === 'logo-loop' ||
      type === 'corner' ||
      type === 'ticker' ||
      type === 'podium' ||
      type === 'standings' ||
      type === 'ingame-standings' ||
      type === 'standings-frame-hud';
    const existing = isSingleWidget ? activeSources.find((s) => s.type === type) : null;
    if (existing) {
      handleUpdateSource(existing.id, { visible: true });
      focusSourceById(existing.id, null);
      return;
    }
    const newSrc = normalizeSceneSource({
      id: pmgcSpec
        ? pmgcSpec.id
        : type === 'pmgc-wwcd-bumper'
        ? 'src-pmgc-wwcd-bumper'
        : type === OVERALL_RANKING_SOURCE_TYPE
        ? 'src-overall-ranking-animated'
        : type === TODAYS_MATCHES_SOURCE_TYPE
        ? 'src-todays-matches'
        : type === IKLAN_BREAKTIME_SOURCE_TYPE
        ? 'src-iklan-breaktime'
        : `src-${type}-${Date.now()}`,
      type,
      name: widgetLabels[type] || 'Source',
      visible: true,
    });
    updateActiveSceneSources(
      (prev) => [newSrc, ...prev],
      { immediateRemote: true },
      mappedWidgetKey ? { [mappedWidgetKey]: true } : null
    );
    focusSourceById(newSrc.id, null);
  };

  const handleUploadImageSource = async (file, isFrame = false) => {
    setUploadError(null);
    setAddSourceMenuOpen(false);
    if (!file || !file.type.startsWith('image/')) {
      setUploadError('Fail mestilah PNG, SVG, WebP, atau JPG.');
      return;
    }
    try {
      const rawDataUrl = await fileToOptimizedDataUrl(file, isFrame ? 1400 : 640);
      const dataUrl = await persistOverlayImageUrl(rawDataUrl, roomId);
      const dims = isFrame ? { baseW: 1920, baseH: 1080 } : await measureDataUrlBox(dataUrl, 380);
      const cleanName =
        file.name.replace(/\.[^.]+$/, '').slice(0, 24) || (isFrame ? 'Frame Scene' : 'Imej');
      const newSrc = normalizeSceneSource({
        id: `src-img-${Date.now()}`,
        type: 'image',
        name: isFrame ? `Frame · ${cleanName}` : cleanName,
        visible: true,
        dataUrl,
        isFrame,
        baseW: dims.baseW,
        baseH: dims.baseH,
        xPct: 50,
        yPct: 50,
        scale: 1,
        opacity: 1,
      });
      updateActiveSceneSources((prev) => {
        if (!isFrame) return [newSrc, ...prev];
        const firstVideoIdx = prev.findIndex((s) => s?.type === 'video');
        if (firstVideoIdx === -1) return [...prev, newSrc];
        const next = [...prev];
        next.splice(firstVideoIdx, 0, newSrc);
        return next;
      });
      focusSourceById(newSrc.id, null);
    } catch {
      setUploadError('Gagal memproses fail imej.');
    }
  };

  const handleReplaceSourceImage = async (sourceId, file) => {
    setUploadError(null);
    if (!file || !file.type.startsWith('image/')) {
      setUploadError('Fail mestilah PNG, SVG, WebP, atau JPG.');
      return;
    }
    const target = activeSources.find((s) => s.id === sourceId);
    const isElimBanner = target?.type === 'elim-notification';
    const isFrame = Boolean(target?.isFrame);
    try {
      const rawDataUrl = await fileToOptimizedDataUrl(
        file,
        isFrame ? 1400 : isElimBanner ? 960 : 640
      );
      const dataUrl = await persistOverlayImageUrl(rawDataUrl, roomId);
      if (isElimBanner) {
        handleUpdateSource(sourceId, { dataUrl });
        return;
      }
      const dims = isFrame ? { baseW: 1920, baseH: 1080 } : await measureDataUrlBox(dataUrl, 380);
      handleUpdateSource(sourceId, { dataUrl, baseW: dims.baseW, baseH: dims.baseH });
    } catch {
      setUploadError('Gagal membaca imej ganti.');
    }
  };

  const resolveVideoFile = async (file) => {
    setVideoUploading(true);
    try {
      return await uploadOverlayVideoToStorage(file, roomId);
    } catch (err) {
      if (err?.code === 'AUTH_REQUIRED') {
        setUploadError(
          'Mod pratonton tempatan: log masuk ScrimHub untuk sinkron MP4 terus ke OBS (atau tampal URL .mp4).'
        );
        return { url: URL.createObjectURL(file), localOnly: true };
      }
      throw err;
    } finally {
      setVideoUploading(false);
    }
  };

  const handleUploadVideoSource = async (file) => {
    setUploadError(null);
    setAddSourceMenuOpen(false);
    if (!file) return;
    try {
      const { url } = await resolveVideoFile(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Video Latar';
      const newSrc = normalizeSceneSource({
        id: `src-video-${Date.now()}`,
        type: 'video',
        name: `Video · ${cleanName}`,
        visible: true,
        videoUrl: url,
        isFrame: true,
        baseW: 1920,
        baseH: 1080,
        xPct: 50,
        yPct: 50,
        scale: 1,
        opacity: 1,
        loop: true,
        muted: true,
      });
      // Append video to bottom of stack so it renders behind transparent frame layers
      updateActiveSceneSources((prev) => [...prev, newSrc]);
      focusSourceById(newSrc.id, null);
    } catch (err) {
      setUploadError(err?.message || 'Gagal memuat naik fail video MP4/WebM.');
    }
  };

  const handleReplaceSourceVideo = async (sourceId, file) => {
    setUploadError(null);
    if (!file) return;
    try {
      const { url } = await resolveVideoFile(file);
      handleUpdateSource(sourceId, { videoUrl: url });
    } catch (err) {
      setUploadError(err?.message || 'Gagal mengganti fail video.');
    }
  };

  const sendSourceToBack = (sourceId) => {
    updateActiveSceneSources((prev) => {
      const idx = prev.findIndex((s) => s.id === sourceId);
      if (idx < 0 || idx === prev.length - 1) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.push(item);
      return copy;
    });
  };

  const moveActiveSceneSource = (sourceId, delta) => {
    updateActiveSceneSources((prev) => {
      const idx = prev.findIndex((s) => s.id === sourceId);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const reorderActiveSceneSource = (dragId, targetId, position = 'above') => {
    if (!dragId || !targetId || dragId === targetId) return;
    updateActiveSceneSources((prev) => {
      const fromIdx = prev.findIndex((s) => s.id === dragId);
      const toIdx = prev.findIndex((s) => s.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const copy = [...prev];
      const [dragged] = copy.splice(fromIdx, 1);
      const adjustedTarget = copy.findIndex((s) => s.id === targetId);
      const insertAt = position === 'below' ? adjustedTarget + 1 : adjustedTarget;
      copy.splice(Math.max(0, insertAt), 0, dragged);
      return copy;
    });
  };

  const removeActiveSceneSource = (sourceId) => {
    const removed = activeSources.find((s) => s.id === sourceId);
    const removedWidgetKey = removed ? SOURCE_TYPE_TO_WIDGET_KEY[removed.type] : null;
    const remaining = activeSources.filter((s) => s.id !== sourceId);
    updateActiveSceneSources(
      () => remaining,
      { immediateRemote: true },
      removedWidgetKey ? { [removedWidgetKey]: false } : null
    );
    if (removedWidgetKey && pmgcPinnedWidgetKey === removedWidgetKey) {
      handleTogglePinPmgcWidget(null);
    }
    if (selectedSourceId === sourceId) {
      setSelectedSourceId(remaining[0]?.id || null);
      setEditingSponsorImgId(null);
    }
  };

  const updateSceneProps = (sceneId, patch) => {
    updateConfig({
      ...config,
      scenes: (config.scenes || []).map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    });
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
      loop: createDefaultSceneLoop(),
      sponsorTransforms: {},
      sources: [],
      builtIn: false,
    };
    updateConfig({
      ...config,
      scenes: [...(config.scenes || []), newScene],
      activeSceneId: id,
    });
    setSelectedSourceId(null);
    setEditingSponsorImgId(null);
    setNewSceneName('');
    setNewSceneKind('custom');
    setAddingScene(false);
  };

  const removeCustomScene = (sceneId) => {
    const remaining = (config.scenes || []).filter((s) => s.id !== sceneId);
    if (remaining.length === 0) return;
    const nextActive =
      config.activeSceneId === sceneId ? remaining[0].id : config.activeSceneId;
    const nextSceneObj = remaining.find((s) => s.id === nextActive) || remaining[0];
    setSelectedSourceId(nextSceneObj?.sources?.[0]?.id || null);
    setEditingSponsorImgId(null);
    updateConfig({
      ...config,
      scenes: remaining,
      activeSceneId: nextActive,
    });
  };

  const getStandingsMatchState = (standingsObj) => {
    const rows = standingsObj?.rows || [];
    const matches = normalizeStandingsMatches(standingsObj, rows);
    const activeIdx = Math.max(
      0,
      Math.min(matches.length - 1, Math.floor(Number(standingsObj?.activeMatchIdx) || 0))
    );
    return { matches, activeIdx };
  };

  const syncRowsIntoMatches = (matches, targetIdx, rows) =>
    matches.map((m, i) => {
      if (i !== targetIdx) return m;
      const nextScores = { ...(m.scores || {}) };
      for (const r of rows) {
        if (!r?.id) continue;
        const prevScore = nextScores[r.id] || {};
        const prevPs = prevScore.playerStats;
        const aliveCount = Boolean(r.eliminated)
          ? 0
          : Number.isFinite(Number(r.aliveCount))
          ? Math.max(0, Math.min(4, Math.round(Number(r.aliveCount))))
          : Number.isFinite(Number(prevScore.aliveCount))
          ? Math.max(0, Math.min(4, Math.round(Number(prevScore.aliveCount))))
          : undefined;
        const aliveMask =
          aliveCount !== undefined
            ? [0, 1, 2, 3].map((k) => k < aliveCount)
            : Array.isArray(r.aliveMask)
            ? r.aliveMask
            : prevScore.aliveMask;
        nextScores[r.id] = {
          rank: r.rank ?? '',
          kills: Math.max(0, Number(r.kills) || 0),
          bonusPts: Number(r.bonusPts) || 0,
          eliminated: Boolean(r.eliminated),
          ...(aliveCount !== undefined ? { aliveCount } : {}),
          ...(Array.isArray(aliveMask) && aliveMask.length === 4 ? { aliveMask } : {}),
          ...(Array.isArray(prevPs) && prevPs.length > 0 ? { playerStats: prevPs } : {}),
        };
      }
      return { ...m, scores: nextScores };
    });

  const formatDynamicMatchLabel = (curLabelRaw, activeIdx, totalMatches) => {
    const curLabel = String(curLabelRaw || '').trim();
    const hasSpacedSlash = /\s\/\s/.test(curLabel);
    if (!curLabel || /^match\s+\d+\s*\/\s*\d+$/i.test(curLabel)) {
      return hasSpacedSlash
        ? `Match ${activeIdx + 1} / ${totalMatches}`
        : `Match ${activeIdx + 1}/${totalMatches}`;
    }
    return curLabel;
  };

  const selectStandingsMatch = (nextIdx) => {
    setElimNotice([]);
    updateConfig(
      (cur) => {
        const base = cur || config;
        const { matches, activeIdx: prevActiveIdx } = getStandingsMatchState(base.standings);
        const idx = Math.max(0, Math.min(matches.length - 1, nextIdx));
        const currentRows = base.standings?.rows || [];
        const syncedMatches = syncRowsIntoMatches(matches, prevActiveIdx, currentRows);
        const targetScores = syncedMatches[idx]?.scores || {};
        const nextLabel = formatDynamicMatchLabel(
          base.standings?.matchLabel,
          idx,
          syncedMatches.length
        );
        return {
          ...base,
          standings: {
            ...base.standings,
            activeMatchIdx: idx,
            matchLabel: nextLabel,
            lastElimNotice: null,
            matches: syncedMatches,
            rows: currentRows.map((row) => ({
              id: row.id,
              slot: row.slot,
              teamName: row.teamName,
              ...(row.teamTag ? { teamTag: row.teamTag } : {}),
              ...(row.players ? { players: row.players } : {}),
              ...(row.hidden ? { hidden: true } : {}),
              ...(row.locked ? { locked: true } : {}),
              ...(row.disqualified ? { disqualified: true } : {}),
              ...(Number(row.tagFontPx) >= 8 ? { tagFontPx: Number(row.tagFontPx) } : {}),
              ...(row.logoUrl ? { logoUrl: row.logoUrl } : {}),
              ...(row.countryFlag ? { countryFlag: row.countryFlag } : {}),
              ...(row.countryCode ? { countryCode: row.countryCode } : {}),
              ...(targetScores[row.id]
                ? {
                    rank: targetScores[row.id].rank ?? '',
                    kills: Math.max(0, Number(targetScores[row.id].kills) || 0),
                    bonusPts: Number(targetScores[row.id].bonusPts) || 0,
                    eliminated: Boolean(targetScores[row.id].eliminated),
                  }
                : { rank: '', kills: 0, bonusPts: 0, eliminated: false }),
            })),
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
  };

  const addStandingsMatch = () => {
    updateConfig((cur) => {
      const base = cur || config;
      const { matches, activeIdx } = getStandingsMatchState(base.standings);
      if (matches.length >= 12) return base;
      const currentRows = base.standings?.rows || [];
      const syncedMatches = syncRowsIntoMatches(matches, activeIdx, currentRows);
      const nextIdx = syncedMatches.length;
      const nextMatches = [
        ...syncedMatches,
        {
          matchNo: nextIdx + 1,
          map:
            OVERLAY_STANDINGS_DEFAULT_MAPS[nextIdx % OVERLAY_STANDINGS_DEFAULT_MAPS.length] ||
            'Erangel',
          scores: {},
        },
      ];
      const nextLabel = formatDynamicMatchLabel(
        base.standings?.matchLabel,
        activeIdx,
        nextMatches.length
      );
      return {
        ...base,
        standings: {
          ...base.standings,
          activeMatchIdx: activeIdx,
          matchLabel: nextLabel,
          matches: nextMatches,
        },
      };
    });
  };

  const removeLastStandingsMatch = () => {
    setElimNotice([]);
    updateConfig(
      (cur) => {
        const base = cur || config;
        const { matches, activeIdx } = getStandingsMatchState(base.standings);
        if (matches.length <= 1) return base;
        const currentRows = base.standings?.rows || [];
        const syncedMatches = syncRowsIntoMatches(matches, activeIdx, currentRows);
        const nextMatches = syncedMatches.slice(0, -1);
        const nextActiveIdx = Math.min(activeIdx, nextMatches.length - 1);
        const targetScores = nextMatches[nextActiveIdx]?.scores || {};
        const nextLabel = formatDynamicMatchLabel(
          base.standings?.matchLabel,
          nextActiveIdx,
          nextMatches.length
        );
        return {
          ...base,
          standings: {
            ...base.standings,
            activeMatchIdx: nextActiveIdx,
            matchLabel: nextLabel,
            ...(nextActiveIdx !== activeIdx ? { lastElimNotice: null } : {}),
            matches: nextMatches,
            rows:
              nextActiveIdx !== activeIdx
                ? currentRows.map((row) => ({
                    id: row.id,
                    slot: row.slot,
                    teamName: row.teamName,
                    ...(row.teamTag ? { teamTag: row.teamTag } : {}),
                    ...(row.players ? { players: row.players } : {}),
                    ...(row.hidden ? { hidden: true } : {}),
                    ...(row.locked ? { locked: true } : {}),
                    ...(row.disqualified ? { disqualified: true } : {}),
                    ...(Number(row.tagFontPx) >= 8 ? { tagFontPx: Number(row.tagFontPx) } : {}),
                    ...(row.logoUrl ? { logoUrl: row.logoUrl } : {}),
                    ...(row.countryFlag ? { countryFlag: row.countryFlag } : {}),
                    ...(row.countryCode ? { countryCode: row.countryCode } : {}),
                    ...(targetScores[row.id]
                      ? {
                          rank: targetScores[row.id].rank ?? '',
                          kills: Math.max(0, Number(targetScores[row.id].kills) || 0),
                          bonusPts: Number(targetScores[row.id].bonusPts) || 0,
                          eliminated: Boolean(targetScores[row.id].eliminated),
                        }
                      : { rank: '', kills: 0, bonusPts: 0, eliminated: false }),
                  }))
                : currentRows,
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
  };

  const updateStandingsMatchMap = (nextMap) => {
    updateConfig((cur) => {
      const base = cur || config;
      const { matches, activeIdx } = getStandingsMatchState(base.standings);
      const nextMatches = matches.map((m, i) => (i === activeIdx ? { ...m, map: nextMap } : m));
      return {
        ...base,
        standings: {
          ...base.standings,
          activeMatchIdx: activeIdx,
          matches: nextMatches,
        },
      };
    });
  };

  const updateStandingsRow = (
    rowId,
    patch,
    { immediateRemote = true, flushNow = false, extraStandingsPatch = null, forceTakeRank = false } = {}
  ) => {
    const nextRankVal =
      'rank' in patch && patch.rank !== '' && patch.rank !== null && patch.rank !== undefined
        ? Math.trunc(Number(patch.rank))
        : 0;
    if ('rank' in patch && nextRankVal >= 1 && !forceTakeRank) {
      const curRows = latestConfigRef.current?.standings?.rows || config.standings?.rows || [];
      const targetRow = curRows.find((r) => r.id === rowId);
      const conflictRow = curRows.find(
        (r) => r.id !== rowId && !r.hidden && Number(r.rank) === nextRankVal
      );
      if (conflictRow && targetRow && !targetRow.locked) {
        const ownerLabel =
          [conflictRow.teamTag, conflictRow.teamName].filter(Boolean).join(' • ') ||
          `Slot #${conflictRow.slot || '?'}`;
        const targetLabel =
          [targetRow.teamTag, targetRow.teamName].filter(Boolean).join(' • ') ||
          `Slot #${targetRow.slot || '?'}`;
        if (rankConflictTimerRef.current) clearTimeout(rankConflictTimerRef.current);
        setRankConflictNotice({
          rank: nextRankVal,
          ownerRowId: conflictRow.id,
          ownerLabel,
          targetRowId: rowId,
          targetLabel,
          eliminated: patch.eliminated,
        });
        rankConflictTimerRef.current = setTimeout(() => {
          setRankConflictNotice(null);
        }, 6500);
        return false;
      }
    }

    const normalizedPatch = { ...patch };
    if ('teamName' in normalizedPatch) {
      normalizedPatch.teamName = String(normalizedPatch.teamName || '').toUpperCase();
    }
    if ('teamTag' in normalizedPatch) {
      normalizedPatch.teamTag = String(normalizedPatch.teamTag || '').toUpperCase();
    }
    if ('countryCode' in normalizedPatch) {
      normalizedPatch.countryCode = String(normalizedPatch.countryCode || '').toUpperCase().slice(0, 4);
    }
    if ('countryFlag' in normalizedPatch) {
      normalizedPatch.countryFlag = String(normalizedPatch.countryFlag || '').trim().slice(0, 12);
    }

    let recalledDirRow = null;
    updateConfig(
      (cur) => {
        const base = cur || config;
        const { matches, activeIdx } = getStandingsMatchState(base.standings);
        const hasScorePatch =
          'rank' in normalizedPatch ||
          'kills' in normalizedPatch ||
          'bonusPts' in normalizedPatch ||
          'eliminated' in normalizedPatch ||
          'aliveCount' in normalizedPatch ||
          'aliveMask' in normalizedPatch;
        const clearedRowIds = new Set();
        const nextRows = (base.standings?.rows || []).map((row) => {
          if (row.id !== rowId) {
            if (forceTakeRank && nextRankVal >= 1 && Number(row.rank) === nextRankVal && !row.locked) {
              clearedRowIds.add(row.id);
              return { ...row, rank: '' };
            }
            return row;
          }
          if (row.locked && !('locked' in normalizedPatch)) return row;
          const rowPatch = { ...normalizedPatch };
          if ('teamName' in rowPatch && rowPatch.teamName) {
            const matchEntry = lookupTeamDirectoryEntry(teamDirectoryRef.current, rowPatch.teamName);
            if (matchEntry) {
              if (!('logoUrl' in rowPatch) && !row.logoUrl && matchEntry.logoUrl) {
                rowPatch.logoUrl = matchEntry.logoUrl;
              }
              if (!('teamTag' in rowPatch) && !String(row.teamTag || '').trim() && matchEntry.teamTag) {
                rowPatch.teamTag = matchEntry.teamTag;
              }
              if (!('players' in rowPatch) && !String(row.players || '').trim() && matchEntry.players) {
                rowPatch.players = matchEntry.players;
              }
              if (
                !('playerPhotos' in rowPatch) &&
                (!Array.isArray(row.playerPhotos) || row.playerPhotos.length === 0) &&
                Array.isArray(matchEntry.playerPhotos) &&
                matchEntry.playerPhotos.length > 0
              ) {
                rowPatch.playerPhotos = matchEntry.playerPhotos;
              }
            }
          }
          if ('kills' in rowPatch) {
            rowPatch.killsSet =
              rowPatch.kills !== '' && rowPatch.kills !== null && rowPatch.kills !== undefined;
          }
          if ('eliminated' in rowPatch) {
            if (rowPatch.eliminated) {
              rowPatch.aliveCount = 0;
              rowPatch.aliveMask = [false, false, false, false];
            } else if (!('aliveCount' in rowPatch) && Number(row.aliveCount) === 0) {
              rowPatch.aliveCount = 4;
              rowPatch.aliveMask = [true, true, true, true];
            }
          }
          const updated = { ...row, ...rowPatch };
          if (
            ('teamName' in rowPatch ||
              'teamTag' in rowPatch ||
              'logoUrl' in rowPatch ||
              'players' in rowPatch ||
              'playerPhotos' in rowPatch) &&
            String(updated.teamName || '').trim() &&
            (updated.logoUrl ||
              String(updated.teamTag || '').trim() ||
              String(updated.players || '').trim() ||
              (Array.isArray(updated.playerPhotos) && updated.playerPhotos.length > 0))
          ) {
            recalledDirRow = updated;
          }
          return updated;
        });
        let nextMatches = matches;
        if (hasScorePatch) {
          const updatedRow = nextRows.find((r) => r.id === rowId);
          if (updatedRow) {
            nextMatches = matches.map((m, i) => {
              if (i !== activeIdx) return m;
              const prevEntry = m.scores?.[rowId] || {};
              const nextScores = {
                ...(m.scores || {}),
                [rowId]: {
                  ...prevEntry,
                  rank: updatedRow.rank ?? '',
                  kills:
                    updatedRow.kills === '' || updatedRow.kills === null || updatedRow.kills === undefined
                      ? ''
                      : Math.max(0, Number(updatedRow.kills) || 0),
                  killsSet: Boolean(updatedRow.killsSet),
                  bonusPts: Number(updatedRow.bonusPts) || 0,
                  eliminated: Boolean(updatedRow.eliminated),
                  ...(updatedRow.eliminated
                    ? { aliveCount: 0, aliveMask: [false, false, false, false] }
                    : Number.isFinite(Number(updatedRow.aliveCount)) && !('eliminated' in normalizedPatch && Number(updatedRow.aliveCount) === 0)
                    ? {
                        aliveCount: Math.max(0, Math.min(4, Math.round(Number(updatedRow.aliveCount)))),
                        aliveMask: [0, 1, 2, 3].map(
                          (k) => k < Math.max(0, Math.min(4, Math.round(Number(updatedRow.aliveCount))))
                        ),
                      }
                    : 'eliminated' in normalizedPatch
                    ? { aliveCount: 4, aliveMask: [true, true, true, true] }
                    : {}),
                },
              };
              for (const cid of clearedRowIds) {
                const prevScore = nextScores[cid];
                if (prevScore) nextScores[cid] = { ...prevScore, rank: '' };
              }
              return { ...m, scores: nextScores };
            });
            // Instant ~0.5 KB LIVE_SCORE_DELTA fast-path so manual edits in Live Capture Sheets / Standings
            // sync straight to Stage + Salad's Remote OBS & Caster Deck in ~100-250ms.
            if (immediateRemote) {
              const deltaIds = new Set([rowId, ...clearedRowIds]);
              const deltaRows = nextRows
                .filter((r) => deltaIds.has(r.id))
                .map((r) => ({
                  id: r.id,
                  rank: r.rank ?? '',
                  kills: Math.max(0, Number(r.kills) || 0),
                  aliveCount: Boolean(r.eliminated)
                    ? 0
                    : Math.max(0, Math.min(4, Math.round(Number(r.aliveCount ?? 4)))),
                  eliminated: Boolean(r.eliminated),
                }));
              if (deltaRows.length > 0) {
                const deltaMsg = {
                  type: 'LIVE_SCORE_DELTA',
                  roomId,
                  payload: { activeIdx, rows: deltaRows },
                  timestamp: Date.now(),
                };
                postSyncMessage(channelRef.current, deltaMsg);
                sendRemoteSyncMessage(remoteChannelRef.current, deltaMsg);
              }
            }
          }
        }

        return {
          ...base,
          standings: {
            ...base.standings,
            activeMatchIdx: activeIdx,
            matches: nextMatches,
            rows: nextRows,
            ...(extraStandingsPatch || {}),
          },
        };
      },
      { immediateRemote, flushNow }
    );
    if (recalledDirRow) {
      const { list, changed } = mergeTeamDirectoryEntries(teamDirectoryRef.current, [recalledDirRow]);
      if (changed) {
        persistTeamDirectory(list);
      }
    }
    return true;
  };

  const updateStandingsMatchScore = (matchIdx, rowId, patch) => {
    const { activeIdx: curActiveIdx } = getStandingsMatchState(config.standings);
    if (matchIdx === curActiveIdx) {
      return updateStandingsRow(rowId, patch);
    }
    const normalizedRank =
      'rank' in patch
        ? patch.rank === '' || patch.rank === null || patch.rank === undefined
          ? ''
          : Math.trunc(Number(patch.rank))
        : undefined;
    updateConfig(
      (cur) => {
        const base = cur || config;
        const st = base.standings || {};
        const { matches, activeIdx } = getStandingsMatchState(st);
        if (matchIdx < 0 || matchIdx >= matches.length) return base;
        if (matchIdx === activeIdx) return base;
        const rows = st.rows || [];
        const targetRow = rows.find((r) => r.id === rowId);
        if (!targetRow || targetRow.locked) return base;

        const nextMatches = matches.map((m, i) => {
          if (i !== matchIdx) return m;
          const prevScores = { ...(m.scores || {}) };
          const curSc = prevScores[rowId] || {
            rank: '',
            kills: 0,
            bonusPts: 0,
            eliminated: false,
          };
          const nextRank = normalizedRank !== undefined ? normalizedRank : curSc.rank ?? '';
          if (typeof nextRank === 'number' && nextRank >= 1) {
            for (const r of rows) {
              if (!r?.id || r.id === rowId || r.locked || r.hidden) continue;
              const otherSc = prevScores[r.id];
              if (otherSc && Number(otherSc.rank) === nextRank) {
                prevScores[r.id] = { ...otherSc, rank: '' };
              }
            }
          }
          prevScores[rowId] = {
            ...curSc,
            rank: nextRank,
            kills:
              'kills' in patch
                ? patch.kills === '' || patch.kills === null || patch.kills === undefined
                  ? ''
                  : Math.max(0, Number(patch.kills) || 0)
                : curSc.kills === '' || curSc.kills === null || curSc.kills === undefined
                ? ''
                : Math.max(0, Number(curSc.kills) || 0),
            killsSet:
              'kills' in patch
                ? patch.kills !== '' && patch.kills !== null && patch.kills !== undefined
                : Boolean(curSc.killsSet),
            bonusPts: 'bonusPts' in patch ? Number(patch.bonusPts) || 0 : Number(curSc.bonusPts) || 0,
          };
          return { ...m, scores: prevScores };
        });

        return {
          ...base,
          standings: {
            ...st,
            matches: nextMatches,
          },
        };
      },
      { immediateRemote: false }
    );
    return true;
  };

  const addStandingsTeam = () => {
    const rows = config.standings?.rows || [];
    const maxSlot = rows.reduce((mx, r, idx) => Math.max(mx, Number(r?.slot) || idx + 1), 0);
    const nextNum = maxSlot + 1;
    const existingIds = new Set(rows.map((r) => r?.id).filter(Boolean));
    let newRowId = `st-slot-${Date.now()}-${nextNum}`;
    let dupGuard = 1;
    while (existingIds.has(newRowId)) {
      newRowId = `st-slot-${Date.now()}-${nextNum}-${dupGuard++}`;
    }
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        rows: [
          ...rows,
          {
            id: newRowId,
            slot: nextNum,
            teamName: '',
            rank: '',
            kills: 0,
            bonusPts: 0,
            eliminated: false,
          },
        ],
      },
    });
  };

  const handleParseAndImportStandingsWa = () => {
    if (!importWaText.trim()) return;
    const parsed = parseWhatsAppTeamImport(importWaText);
    if (!parsed.teamCount) {
      setImportWaError('Tak jumpa nama team dalam teks ni. Pastikan ada senarai pasukan atau nombor slot.');
      return;
    }

    const { mode, slotMap, rosterMap, maxSlot } = parsed;
    const isExplicitRooms = mode === 'EXPLICIT_SLOTS';
    const hasImportedIgn = Boolean(rosterMap && rosterMap.size > 0);
    const currentRows = config.standings?.rows || [];
    const bySlot = new Map();
    currentRows.forEach((r, idx) => {
      const sNum = Number(r?.slot) || idx + 1;
      bySlot.set(sNum, r);
    });
    const targetCount = Math.min(25, Math.max(currentRows.length || 19, maxSlot || 19));
    const { matches, activeIdx } = getStandingsMatchState(config.standings);
    const resetIds = new Set();

    const usedRowIds = new Set();
    const nextRows = Array.from({ length: targetCount }, (_, idx) => {
      const slotNo = idx + 1;
      const existing = bySlot.get(slotNo) || null;
      let rowId = existing?.id || `st-diy-${slotNo}`;
      if (usedRowIds.has(rowId)) {
        rowId = `st-diy-${slotNo}`;
        let suffix = 1;
        while (usedRowIds.has(rowId)) {
          rowId = `st-diy-${slotNo}-${suffix}`;
          suffix += 1;
        }
      }
      usedRowIds.add(rowId);
      const importedName = slotMap.get(slotNo);
      const importedPlayers = rosterMap?.get(slotNo) || '';
      const nextTeamName = isExplicitRooms
        ? importedName || ''
        : importedName || existing?.teamName || '';
      const shouldResetEmpty = isExplicitRooms && !importedName;
      if (shouldResetEmpty) resetIds.add(rowId);
      const existingTag = shouldResetEmpty ? '' : String(existing?.teamTag || '').trim();
      const existingTagFont = Number(existing?.tagFontPx) >= 8 ? Number(existing.tagFontPx) : 0;
      const existingLogoUrl = shouldResetEmpty ? '' : existing?.logoUrl || '';
      const existingFlag = shouldResetEmpty ? '' : String(existing?.countryFlag || '').trim();
      const existingCode = shouldResetEmpty ? '' : String(existing?.countryCode || '').trim();
      const nextPlayers = shouldResetEmpty
        ? ''
        : importedPlayers || String(existing?.players || '').trim();

      return {
        id: rowId,
        slot: slotNo,
        teamName: nextTeamName.slice(0, 32),
        ...(existingTag ? { teamTag: existingTag } : {}),
        ...(nextPlayers ? { players: nextPlayers.slice(0, 160) } : {}),
        ...(existingTagFont >= 8 ? { tagFontPx: existingTagFont } : {}),
        ...(existingLogoUrl ? { logoUrl: existingLogoUrl } : {}),
        ...(existingFlag ? { countryFlag: existingFlag } : {}),
        ...(existingCode ? { countryCode: existingCode } : {}),
        rank: shouldResetEmpty ? '' : existing?.rank ?? '',
        kills: shouldResetEmpty ? 0 : Math.max(0, Number(existing?.kills) || 0),
        bonusPts: shouldResetEmpty ? 0 : Number(existing?.bonusPts) || 0,
        eliminated: shouldResetEmpty ? false : Boolean(existing?.eliminated),
      };
    });

    if (hasImportedIgn) {
      setShowStandingsIgn(true);
    }

    const nextMatches =
      resetIds.size > 0
        ? matches.map((m) => {
            if (!m?.scores) return m;
            const nextScores = { ...m.scores };
            for (const rid of resetIds) delete nextScores[rid];
            return { ...m, scores: nextScores };
          })
        : matches;

    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        activeMatchIdx: activeIdx,
        matches: nextMatches,
        rows: nextRows,
      },
    });
    setImportWaError('');
    setImportWaText('');
    setIsImportWaModalOpen(false);
  };

  const removeStandingsTeam = (rowId) => {
    const rows = config.standings?.rows || [];
    if (rows.length <= 1) return;
    const target = rows.find((r) => r.id === rowId);
    if (target?.locked) return;
    const { matches, activeIdx } = getStandingsMatchState(config.standings);
    const nextMatches = matches.map((m) => {
      if (!m?.scores?.[rowId]) return m;
      const { [rowId]: _removed, ...restScores } = m.scores;
      return { ...m, scores: restScores };
    });
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        activeMatchIdx: activeIdx,
        matches: nextMatches,
        rows: rows
          .filter((r) => r.id !== rowId)
          .map((r, idx) => ({ ...r, slot: idx + 1 })),
      },
    });
  };

  const triggerEliminatedNotice = (row, elimRank) => {
    const nowTs = Date.now();
    const triggeredAt = Math.max(nowTs, lastElimTriggeredAtRef.current + 1);
    lastElimTriggeredAtRef.current = triggeredAt;
    const notice = {
      id: row.id,
      teamId: row.id,
      teamName: row.teamName || `SQUAD ${row.slot}`,
      logoUrl: row?.logoUrl ? String(row.logoUrl) : '',
      rank: elimRank,
      kills: Math.max(0, Number(row?.kills) || 0),
      triggeredAt,
    };
    enqueueElimNotice(notice);
    const msg = {
      type: 'ELIM_NOTIFY',
      roomId,
      payload: notice,
      timestamp: Date.now(),
    };
    postSyncMessage(channelRef.current, msg);
    if (
      remoteChannelRef.current?.state === 'closed' ||
      remoteChannelRef.current?.state === 'errored'
    ) {
      remoteChannelRef.current.subscribe?.();
    }
    sendRemoteSyncMessage(remoteChannelRef.current, msg);
    return notice;
  };

  const isImageDragEvent = (e) => {
    const dt = e?.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length > 0) return true;
    const types = Array.from(dt.types || []);
    return types.some((t) => /file|uri|html|image|url|text\/plain/i.test(String(t)));
  };

  const flashLogoStatus = (msg) => {
    if (logoQuickTimerRef.current) clearTimeout(logoQuickTimerRef.current);
    setLogoQuickStatus(msg);
    logoQuickTimerRef.current = setTimeout(() => {
      setLogoQuickStatus('');
    }, 4500);
  };

  const toggleAutoCutLogoBg = () => {
    setAutoCutLogoBg((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('scrimhub_auto_cut_logo_bg_v1', next ? '1' : '0');
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleQuickLogoForRow = async (row, slotNum, { dataTransfer = null, file = null } = {}) => {
    if (isStandingsOnly && !config.standings?.allowAdminLogoEdit) return;
    if (!row?.id || row.locked || uploadingLogoRowId) return;
    setDragOverLogoRowId(null);
    setLogoUploadError('');

    let sourceFile = file;
    if (!sourceFile && dataTransfer) {
      const { files, error } = await extractImagesFromDropEvent(dataTransfer);
      if (!files.length) {
        setLogoUploadError(
          error && error.includes('CORS')
            ? 'Discord/WhatsApp Web sekat seret terus (CORS). Klik kanan gambar → Copy Image, klik kotak LOGO slot ini & tekan Ctrl+V.'
            : error || 'Tiada gambar dikesan. Seret fail PNG/JPG/WebP dari File Manager, Discord atau WhatsApp.'
        );
        return;
      }
      sourceFile = files[0];
    }
    if (!sourceFile) return;

    setUploadingLogoRowId(row.id);
    setLogoUploading(true);
    try {
      const processed = await processTeamLogoAutoCut(sourceFile, {
        autoCut: autoCutLogoBg,
        tolerance: 42,
      });
      const publicUrl = await uploadTeamLogoToStorage(processed.file, roomId);
      updateStandingsRow(row.id, { logoUrl: publicUrl });
      const slotTag = `Slot #${String(slotNum).padStart(2, '0')}`;
      if (processed.cutApplied) {
        flashLogoStatus(`${slotTag} • Logo disimpan (BG dibuang auto • Saiz seragam)`);
      } else if (
        processed.reason === 'ALREADY_TRANSPARENT' ||
        processed.reason === 'SVG_PRESERVED'
      ) {
        flashLogoStatus(`${slotTag} • Logo lutsinar disimpan (Saiz seragam)`);
      } else {
        flashLogoStatus(`${slotTag} • Logo disimpan (Saiz seragam)`);
      }
    } catch (err) {
      setLogoUploadError(err?.message || 'Gagal memuat naik logo pasukan.');
    } finally {
      setUploadingLogoRowId(null);
      setLogoUploading(false);
    }
  };

  const handleOpenTeamLogoPicker = (row) => {
    if (isStandingsOnly && !config.standings?.allowAdminLogoEdit) return;
    if (!row?.id || row.locked || logoUploading) return;
    setLogoUploadError('');
    pendingLogoRowRef.current = {
      rowId: row.id,
      teamName: row.teamName || `Slot ${row.slot || ''}`.trim(),
    };
    teamLogoInputRef.current?.click();
  };

  const handleTeamLogoFileSelected = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (isStandingsOnly && !config.standings?.allowAdminLogoEdit) return;
    const target = pendingLogoRowRef.current;
    if (!file || !target?.rowId) return;
    if (!file.type.startsWith('image/')) {
      setLogoUploadError('Fail logo mestilah format PNG, JPG, WebP atau SVG.');
      return;
    }
    if (logoCropTarget?.imageSrc?.startsWith('blob:')) {
      URL.revokeObjectURL(logoCropTarget.imageSrc);
    }
    const objectUrl = URL.createObjectURL(file);
    setLogoCropTarget({
      rowId: target.rowId,
      teamName: target.teamName,
      imageSrc: objectUrl,
    });
  };

  const closeLogoCropModal = () => {
    if (logoCropTarget?.imageSrc?.startsWith('blob:')) {
      URL.revokeObjectURL(logoCropTarget.imageSrc);
    }
    setLogoCropTarget(null);
  };

  const handleConfirmTeamLogoCrop = async (croppedFile) => {
    if (isStandingsOnly && !config.standings?.allowAdminLogoEdit) return;
    if (!logoCropTarget?.rowId || !croppedFile) return;
    setLogoUploading(true);
    setLogoUploadError('');
    try {
      const publicUrl = await uploadTeamLogoToStorage(croppedFile, roomId);
      updateStandingsRow(logoCropTarget.rowId, { logoUrl: publicUrl });
      closeLogoCropModal();
    } catch (err) {
      setLogoUploadError(err?.message || 'Gagal memuat naik logo pasukan.');
    } finally {
      setLogoUploading(false);
    }
  };

  const updateMatchMvp = (matchIdx, patch) => {
    updateConfig(
      (cur) => {
        const base = cur || config;
        const { matches, activeIdx } = getStandingsMatchState(base.standings);
        const nextMatches = matches.map((m, i) => (i === matchIdx ? { ...m, ...patch } : m));
        return {
          ...base,
          standings: {
            ...base.standings,
            activeMatchIdx: activeIdx,
            matches: nextMatches,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const setMatchWwcdTeam = (matchIdx, targetRowId) => {
    updateConfig(
      (cur) => {
        const base = cur || config;
        const { matches, activeIdx } = getStandingsMatchState(base.standings);
        const curRows = base.standings?.rows || [];
        const cleanId = String(targetRowId || '').trim();
        const nextMatches = matches.map((m, i) => {
          if (i !== matchIdx) return m;
          const nextScores = { ...(m.scores || {}) };
          for (const [rid, sc] of Object.entries(nextScores)) {
            if (Number(sc?.rank) === 1 && rid !== cleanId) {
              nextScores[rid] = { ...sc, rank: '' };
            }
          }
          if (cleanId) {
            const prev = nextScores[cleanId] || { kills: 0, bonusPts: 0 };
            nextScores[cleanId] = {
              ...prev,
              rank: 1,
              eliminated: false,
            };
          }
          return { ...m, scores: nextScores };
        });
        const nextRows =
          matchIdx === activeIdx
            ? curRows.map((row) => {
                if (cleanId && row.id === cleanId) {
                  return { ...row, rank: 1, eliminated: false };
                }
                if (Number(row.rank) === 1 && row.id !== cleanId) {
                  return { ...row, rank: '' };
                }
                return row;
              })
            : curRows;
        return {
          ...base,
          standings: {
            ...base.standings,
            activeMatchIdx: activeIdx,
            matches: nextMatches,
            rows: nextRows,
          },
        };
      },
      { immediateRemote: true }
    );
  };

  const updatePosterDate = (nextDate) => {
    const cleaned = String(nextDate || '').slice(0, 28);
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            posterDate: cleaned,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterTemplate = (nextTemplate) => {
    const templateId = nextTemplate === 'gempur' ? 'gempur' : 'derhaka';
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            posterTemplate: templateId,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterScaleField = (field, nextScale, min = 0.75, max = 1.6) => {
    const n = Number(nextScale);
    const clamped = Number.isFinite(n)
      ? Math.max(min, Math.min(max, Math.round(n * 100) / 100))
      : 1;
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            [field]: clamped,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterFontScale = (nextScale) =>
    updatePosterScaleField('posterFontScale', nextScale, 0.75, 1.6);

  const updatePosterTeamFontScale = (nextScale) =>
    updatePosterScaleField('posterTeamFontScale', nextScale, 0.65, 1.8);

  const updatePosterStatsFontScale = (nextScale) =>
    updatePosterScaleField('posterStatsFontScale', nextScale, 0.65, 1.8);

  const updatePosterCustomBgUrl = (nextUrl) => {
    const cleaned = String(nextUrl || '').trim();
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            posterCustomBgUrl: cleaned,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterUniformTeamFont = (enabled) => {
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            posterUniformTeamFont: Boolean(enabled),
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterStyle = (nextStyle) => {
    const safeStyle =
      nextStyle && typeof nextStyle === 'object' && !Array.isArray(nextStyle) ? nextStyle : {};
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            posterStyle: safeStyle,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterLayout = (nextLayout) => {
    const safeLayout =
      nextLayout && typeof nextLayout === 'object' && !Array.isArray(nextLayout) ? nextLayout : {};
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            posterLayout: safeLayout,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const updatePosterCustomFont = ({ url, name } = {}) => {
    const cleanUrl = String(url || '').trim();
    const cleanName = String(name || 'Font Custom').trim().slice(0, 64);
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            ingameCustomFontUrl: cleanUrl,
            ingameCustomFontName: cleanName,
          },
        };
      },
      { immediateRemote: false }
    );
  };

  const resetStandingsScores = () => {
    setElimNotice([]);
    const { matches, activeIdx } = getStandingsMatchState(config.standings);
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        activeMatchIdx: activeIdx,
        lastElimNotice: null,
        matches: matches.map((m) => ({ ...m, scores: {}, mvpIgn: '', mvpKills: '' })),
        rows: (config.standings?.rows || []).map((r) => ({
          ...r,
          rank: '',
          kills: 0,
          bonusPts: 0,
          eliminated: false,
          locked: false,
          disqualified: false,
        })),
      },
    });
  };

  const resetFullStandingsSheets = () => {
    if (
      !window.confirm(
        'Reset SEMUA data Sheets (Tag, Logo, Nama Team, IGN Player, Rank, Kill, Merit, Status, WWCD, Pts & Aksi)? Logo & Tag yang telah disimpan masih kekal dalam Data Manager.'
      )
    ) {
      return;
    }
    const { list, changed } = mergeTeamDirectoryEntries(
      teamDirectoryRef.current,
      config.standings?.rows || []
    );
    if (changed) {
      persistTeamDirectory(list, { immediate: true });
    }
    setElimNotice([]);
    const { matches, activeIdx } = getStandingsMatchState(config.standings);
    updateConfig({
      ...config,
      standings: {
        ...config.standings,
        activeMatchIdx: activeIdx,
        lastElimNotice: null,
        matches: matches.map((m) => ({ ...m, scores: {}, mvpIgn: '', mvpKills: '' })),
        rows: (config.standings?.rows || []).map((r) => ({
          ...r,
          teamTag: '',
          teamName: '',
          logoUrl: '',
          players: '',
          rank: '',
          kills: 0,
          bonusPts: 0,
          eliminated: false,
          aliveCount: 4,
          aliveMask: [true, true, true, true],
          hidden: false,
          locked: false,
          disqualified: false,
        })),
      },
    });
  };

  const resetStandingsAliveStatus = () => {
    setElimNotice([]);
    updateConfig(
      (cur) => {
        const base = cur || config;
        const st = base.standings || {};
        const { matches, activeIdx } = getStandingsMatchState(st);
        const nextRows = (st.rows || []).map((r) => ({
          ...r,
          eliminated: false,
          aliveCount: 4,
          aliveMask: [true, true, true, true],
        }));
        const nextMatches = matches.map((m, idx) => {
          if (idx !== activeIdx) return m;
          const nextScores = { ...(m.scores || {}) };
          for (const [rid, sc] of Object.entries(nextScores)) {
            if (sc && typeof sc === 'object') {
              nextScores[rid] = {
                ...sc,
                eliminated: false,
                aliveCount: 4,
                aliveMask: [true, true, true, true],
              };
            }
          }
          return { ...m, scores: nextScores };
        });
        return {
          ...base,
          standings: {
            ...st,
            lastElimNotice: null,
            matches: nextMatches,
            rows: nextRows,
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
  };

  const handleApplyDirectoryTeamToSlot = (entry) => {
    if (!entry) return;
    const rows = config.standings?.rows || [];
    const target = rows.find((r) => !String(r?.teamName || '').trim() && !r.locked);
    if (!target) {
      window.alert('Semua slot dalam Sheets sudah penuh. Tambah slot atau kosongkan satu baris dahulu.');
      return;
    }
    updateStandingsRow(target.id, {
      teamName: entry.teamName,
      teamTag: entry.teamTag || '',
      logoUrl: entry.logoUrl || '',
    });
    setStandingsSubView('standings');
  };

  const handleApplyOcrAttendance = (detectedRoster = []) => {
    const cleanRoster = Array.isArray(detectedRoster) ? detectedRoster : [];
    if (cleanRoster.length === 0) return;
    const maxSlot = cleanRoster.reduce((mx, item) => Math.max(mx, Number(item?.slot) || 0), 0);
    updateConfig((cur) => {
      const base = cur || config;
      const curRows = base.standings?.rows || [];
      const targetCount = Math.min(25, Math.max(curRows.length || 19, maxSlot || 19));
      const bySlot = new Map(cleanRoster.map((item) => [Number(item.slot), item]));
      const nextRows = Array.from({ length: targetCount }, (_, idx) => {
        const slotNum = idx + 1;
        const existing = curRows[idx] || {
          id: `st-slot-${slotNum}`,
          slot: slotNum,
          teamName: '',
          rank: '',
          kills: 0,
          bonusPts: 0,
          eliminated: false,
        };
        const hit = bySlot.get(slotNum);
        if (!hit || existing.locked) return { ...existing, slot: slotNum };
        const upperName = normalizeTeamDirName(hit.teamName) || existing.teamName || '';
        const dir = lookupTeamDirectoryEntry(teamDirectoryRef.current, upperName);
        return {
          ...existing,
          slot: slotNum,
          teamName: upperName,
          teamTag: String(hit.teamTag || dir?.teamTag || existing.teamTag || '').toUpperCase(),
          logoUrl: String(hit.logoUrl || dir?.logoUrl || existing.logoUrl || ''),
          players: (hit.players || []).join(', '),
        };
      });
      return {
        ...base,
        standings: {
          ...base.standings,
          rows: nextRows,
        },
      };
    });
    const { list, changed } = mergeTeamDirectoryEntries(teamDirectoryRef.current, cleanRoster);
    if (changed) {
      persistTeamDirectory(list);
    }
  };

  const handleApplyOcrMatchResults = (targetMatchIdx, scanOut) => {
    if (!scanOut?.results?.length) return;
    updateConfig((cur) => {
      const base = cur || config;
        const { matches } = getStandingsMatchState(base.standings);
        const safeTargetIdx = Math.max(0, Math.min(matches.length - 1, Number(targetMatchIdx) || 0));
        const curRows = base.standings?.rows || [];
        const { rows: activeRows, hasConfiguredRoster } = getActiveSheetRows(curRows);
        const activeIdSet = new Set(activeRows.map((r) => r.id));
        const rowBySlot = new Map(
          activeRows.map((r, idx) => [Number(r?.slot) || idx + 1, r])
        );

        const nextScores = { ...(matches[safeTargetIdx]?.scores || {}) };
        const playersByRowId = new Map();
        const claimedRanks = new Map();
        for (const resRow of scanOut.results) {
          if (!resRow?.slot) continue;
          const targetRow = rowBySlot.get(Number(resRow.slot));
          if (!targetRow) continue;
          const existingScore = nextScores[targetRow.id] || {};
          const cleanPlayerStats = Array.isArray(resRow.players)
            ? resRow.players
                .slice(0, 4)
                .map((p) => ({ ign: String(p?.ign || '').trim().slice(0, 32), kills: Math.max(0, Number(p?.kills) || 0) }))
                .filter((p) => p.ign)
            : [];
          if (cleanPlayerStats.length > 0) {
            playersByRowId.set(targetRow.id, cleanPlayerStats.map((p) => p.ign).join(', '));
          }
          const rankNum = Number(resRow.rank) || '';
          if (rankNum) claimedRanks.set(rankNum, targetRow.id);
          nextScores[targetRow.id] = {
            rank: rankNum,
            kills: Math.max(0, Number(resRow.totalKills) || 0),
            bonusPts: Number(existingScore.bonusPts) || 0,
            eliminated: Number(resRow.rank) > 1,
            ...(cleanPlayerStats.length > 0 ? { playerStats: cleanPlayerStats } : {}),
          };
        }
        // Unique Rank Guard: clear stale duplicate ranks on any OTHER row holding the same confirmed rank
        for (const [rid, sc] of Object.entries(nextScores)) {
          const rNum = Number(sc?.rank) || 0;
          if (rNum && claimedRanks.has(rNum) && claimedRanks.get(rNum) !== rid) {
            nextScores[rid] = { ...sc, rank: '' };
          }
        }

        const nextMatches = matches.map((m, i) =>
          i !== safeTargetIdx
            ? m
            : {
                ...m,
                scores: nextScores,
                mvpIgn: scanOut.mvp?.ign ? String(scanOut.mvp.ign).slice(0, 32) : m.mvpIgn || '',
                mvpKills:
                  scanOut.mvp && scanOut.mvp.kills !== undefined
                    ? Math.max(0, Number(scanOut.mvp.kills) || 0)
                    : m.mvpKills ?? '',
              }
        );

        const nextRows = curRows.map((row) => {
          if (row.locked) return row;
          if (hasConfiguredRoster && !activeIdSet.has(row.id)) {
            return { ...row, rank: '', kills: 0, bonusPts: 0, eliminated: false };
          }
          const sc = nextScores[row.id];
          if (!sc) {
            return {
              ...row,
              rank: '',
              kills: 0,
              bonusPts: 0,
              eliminated: false,
            };
          }
          const guessedPlayers = playersByRowId.get(row.id) || '';
          const rawKeepPlayers = String(row.players || '').trim();
          const hasRealSheetIgn = rawKeepPlayers
            .split(',')
            .map((p) => p.trim())
            .some((p) => p && !/^player\s*\d+$/i.test(p));
          return {
            ...row,
            ...(!hasRealSheetIgn && guessedPlayers ? { players: guessedPlayers } : {}),
            rank: sc.rank ?? '',
            kills: Math.max(0, Number(sc.kills) || 0),
            bonusPts: Number(sc.bonusPts) || 0,
            eliminated: Boolean(sc.eliminated),
          };
        });

        return {
          ...base,
          standings: {
            ...base.standings,
            activeMatchIdx: safeTargetIdx,
            matches: nextMatches,
            rows: nextRows,
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
  };

  const handleApplyLiveCaptureUpdate = (updates, expectedMatchIdx = undefined, matchMvp = null) => {
    if (!Array.isArray(updates) || updates.length === 0) return;
    const latestStandings = latestConfigRef.current?.standings || config.standings;
    const { activeIdx: curActiveIdx } = getStandingsMatchState(latestStandings);
    if (expectedMatchIdx !== undefined && expectedMatchIdx !== curActiveIdx) return;
    const curRows = latestStandings?.rows || [];
    const { rows: activeCurRows } = getActiveSheetRows(curRows);
    const rowBySlot = new Map(
      activeCurRows.map((r, idx) => [Number(r?.slot) || idx + 1, r])
    );

    const elimNotices = [];
    for (const upd of updates) {
      const targetRow = rowBySlot.get(Number(upd.slot));
      if (!targetRow || targetRow.locked) continue;
      if (upd.newlyEliminated && Number(upd.elimRank) >= 2) {
        elimNotices.push(
          triggerEliminatedNotice({ ...targetRow, kills: upd.kills }, upd.elimRank)
        );
      }
    }

    updateConfig(
      (cur) => {
        const base = cur || config;
        const { matches, activeIdx } = getStandingsMatchState(base.standings);
        if (expectedMatchIdx !== undefined && expectedMatchIdx !== activeIdx) {
          return base;
        }
        const { rows: activeBaseRows, hasConfiguredRoster } = getActiveSheetRows(base.standings?.rows || []);
        const bySlot = new Map(
          activeBaseRows.map((r, idx) => [Number(r?.slot) || idx + 1, r.id])
        );
        const patchByRowId = new Map();
        const officialRankOwners = new Map();
        for (const upd of updates) {
          const rid = bySlot.get(Number(upd.slot)) || (!hasConfiguredRoster ? upd.rowId : null);
          if (rid) {
            patchByRowId.set(rid, upd);
            if (upd.officialFinal) {
              if (Number(upd.wwcdRank) === 1) officialRankOwners.set(1, rid);
              if (Boolean(upd.eliminated) && Number(upd.elimRank) === 2) officialRankOwners.set(2, rid);
            }
          } else {
            recordGlobalForensicEvent({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_BLOCKED',
              reasonCode: 'UNLISTED_SLOT_BLOCKED',
              priority: 'high',
              slot: Number(upd.slot) || null,
              after: upd.kills ?? null,
              message: `Kemas kini Side Ranking Slot #${upd.slot} DITOLAK (tiada baris pasukan sepadan dalam Sheets)`,
              details: { kills: upd.kills ?? null, aliveCount: upd.aliveCount ?? null, eliminated: Boolean(upd.eliminated || upd.newlyEliminated) },
            });
          }
        }
        const officialRanksClaimed = new Set();
        for (const row of base.standings?.rows || []) {
          const rk = Number(row.rank);
          if (rk >= 1 && rk <= activeBaseRows.length) {
            const p = patchByRowId.get(row.id);
            if (!(p?.officialFinal)) officialRanksClaimed.add(rk);
          }
        }
        for (const rk of officialRankOwners.keys()) officialRanksClaimed.add(rk);
        let nextFreeFallbackRank = 3;
        const allocateFallbackRank = () => {
          while (officialRanksClaimed.has(nextFreeFallbackRank) && nextFreeFallbackRank <= activeBaseRows.length) {
            nextFreeFallbackRank += 1;
          }
          if (nextFreeFallbackRank <= activeBaseRows.length) {
            officialRanksClaimed.add(nextFreeFallbackRank);
            return nextFreeFallbackRank;
          }
          return '';
        };

        const sideRankingApplied = [];
        const nextRows = (base.standings?.rows || []).map((row) => {
          const patch = patchByRowId.get(row.id);
          if (row.locked) {
            if (patch) {
              recordGlobalForensicEvent({
                category: 'SIDE_RANKING',
                action: 'SIDE_RANKING_BLOCKED',
                reasonCode: 'ROW_LOCKED_BLOCKED',
                priority: 'high',
                slot: Number(patch.slot) || Number(row.slot) || null,
                teamName: row.teamName || '',
                before: Number(row.kills) || 0,
                after: Number(patch.kills) || 0,
                message: `Kemas kini Side Ranking Slot #${patch.slot || row.slot} (${row.teamName || '-'}) DITOLAK kerana baris dikunci manual (locked=true)`,
                details: { patchKills: patch.kills ?? null, patchElim: Boolean(patch.eliminated || patch.newlyEliminated) },
              });
            }
            return row;
          }
          if (!patch) {
            // If an official Post-Match #1/#2 lock arrived, clear/relocate any earlier noisy duplicate Rank 1/2
            const curRank = Number(row.rank);
            if (officialRankOwners.has(1) && curRank === 1 && officialRankOwners.get(1) !== row.id) {
              recordGlobalForensicEvent({
                category: 'SIDE_RANKING',
                action: 'SIDE_RANKING_SELF_CORRECT',
                reasonCode: 'RANK_CONFLICT_RELOCATED',
                priority: 'normal',
                slot: Number(row.slot) || null,
                teamName: row.teamName || '',
                before: '#1',
                after: '-',
                message: `Pembetulan sendiri Side Ranking: kosongkan Rank #1 duplikat pada ${row.teamName || '-'} selepas WWCD rasmi`,
              });
              return { ...row, rank: '' };
            }
            if (officialRankOwners.has(2) && curRank === 2 && officialRankOwners.get(2) !== row.id) {
              const nextFb = row.eliminated ? allocateFallbackRank() : '';
              recordGlobalForensicEvent({
                category: 'SIDE_RANKING',
                action: 'SIDE_RANKING_SELF_CORRECT',
                reasonCode: 'RANK_CONFLICT_RELOCATED',
                priority: 'normal',
                slot: Number(row.slot) || null,
                teamName: row.teamName || '',
                before: '#2',
                after: nextFb ? `#${nextFb}` : '-',
                message: `Pembetulan sendiri Side Ranking: alih Rank #2 duplikat pada ${row.teamName || '-'} ke ${nextFb ? `#${nextFb}` : 'kosong'}`,
              });
              return { ...row, rank: nextFb };
            }
            return row;
          }
          const patchElim = Boolean(patch.newlyEliminated || patch.eliminated);
          // Eliminated teams in live capture must never receive Rank #1 (WWCD is reserved for the final match winner)
          const nextRank =
            patchElim && Number(patch.elimRank) >= 2
              ? Number(patch.elimRank)
              : !patchElim && Number(patch.wwcdRank) === 1
              ? 1
              : patch.reviveAlive && !patchElim
              ? ''
              : patchElim && Number(row.rank) === 1
              ? 2
              : row.rank || '';
          const prevKills = Math.max(0, Number(row.kills) || 0);
          const nextKills = Math.max(0, Number(patch.kills) || 0);
          if (nextKills < prevKills) {
            recordGlobalForensicEvent({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_SELF_CORRECT',
              reasonCode: 'KILL_DOWNWARD_CORRECTION',
              priority: 'normal',
              slot: Number(patch.slot) || Number(row.slot) || null,
              teamName: row.teamName || '',
              before: prevKills,
              after: nextKills,
              message: `Pembetulan sendiri Side Ranking Slot #${patch.slot || row.slot} (${row.teamName || '-'}): kill diturunkan ${prevKills} -> ${nextKills}K`,
            });
          }
          if (row.eliminated && patch.reviveAlive && !patchElim) {
            recordGlobalForensicEvent({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_SELF_CORRECT',
              reasonCode: 'ALIVE_REVIVE_CORRECTION',
              priority: 'normal',
              slot: Number(patch.slot) || Number(row.slot) || null,
              teamName: row.teamName || '',
              before: 'OUT',
              after: 'ALIVE',
              message: `Pembetulan sendiri Side Ranking Slot #${patch.slot || row.slot} (${row.teamName || '-'}): dipulihkan OUT -> ALIVE`,
            });
          }
          if (patchElim && Number(row.rank) === 1 && nextRank === 2) {
            recordGlobalForensicEvent({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_SELF_CORRECT',
              reasonCode: 'ELIM_RANK1_CLAMPED',
              priority: 'normal',
              slot: Number(patch.slot) || Number(row.slot) || null,
              teamName: row.teamName || '',
              before: '#1',
              after: '#2',
              message: `Pembetulan sendiri Side Ranking Slot #${patch.slot || row.slot}: pasukan OUT dihalang dapat #1 (ditolak ke #2)`,
            });
          }
          const keepPlayers = String(row.players || '').trim();
          const patchPlayers = typeof patch.players === 'string' ? patch.players.trim() : '';
          const hasAliveCount = Number.isFinite(Number(patch.aliveCount));
          const safeAliveCount = patchElim
            ? 0
            : hasAliveCount
            ? Math.max(0, Math.min(4, Math.round(Number(patch.aliveCount))))
            : undefined;
          const prevAlive = Number.isFinite(Number(row.aliveCount)) ? Number(row.aliveCount) : (row.eliminated ? 0 : 4);
          const nextAlive = safeAliveCount !== undefined ? safeAliveCount : prevAlive;
          if (
            nextKills !== prevKills ||
            nextAlive !== prevAlive ||
            Boolean(patchElim) !== Boolean(row.eliminated) ||
            String(nextRank) !== String(row.rank || '')
          ) {
            sideRankingApplied.push({
              slot: Number(patch.slot) || Number(row.slot) || null,
              team: row.teamName || '',
              kills: `${prevKills}->${nextKills}`,
              alive: `${prevAlive}->${nextAlive}`,
              elim: Boolean(patchElim),
              rank: nextRank || null,
            });
          }
          const safeAliveMask =
            safeAliveCount !== undefined
              ? [0, 1, 2, 3].map((k) => k < safeAliveCount)
              : Array.isArray(patch.aliveMask) && patch.aliveMask.length === 4
              ? [0, 1, 2, 3].map((k) => k < patch.aliveMask.filter(Boolean).length)
              : undefined;
          return {
            ...row,
            ...((!keepPlayers || patch.forcePlayers) && patchPlayers ? { players: patchPlayers.slice(0, 160) } : {}),
            kills: Math.max(0, Number(patch.kills) || 0),
            ...(safeAliveCount !== undefined ? { aliveCount: safeAliveCount } : {}),
            ...(safeAliveMask ? { aliveMask: safeAliveMask } : {}),
            ...(patchElim
              ? {
                  eliminated: true,
                  rank: nextRank,
                }
              : Number(patch.wwcdRank) === 1
              ? {
                  eliminated: false,
                  rank: 1,
                }
              : patch.reviveAlive
              ? {
                  eliminated: false,
                  rank: '',
                }
              : {}),
          };
        });
        const nextMatches = matches.map((m, i) => {
          if (i !== activeIdx) return m;
          const nextScores = { ...(m.scores || {}) };
          for (const row of nextRows) {
            const patch = patchByRowId.get(row.id);
            if (!patch) continue;
            const prevPs = nextScores[row.id]?.playerStats;
            const nextPs =
              Array.isArray(patch.playerStats) && patch.playerStats.length > 0
                ? patch.playerStats
                : prevPs;
            const prevAliveCount = nextScores[row.id]?.aliveCount;
            const prevAliveMask = nextScores[row.id]?.aliveMask;
            const nextAliveCount = Boolean(row.eliminated)
              ? 0
              : Number.isFinite(Number(patch.aliveCount))
              ? Math.max(0, Math.min(4, Math.round(Number(patch.aliveCount))))
              : prevAliveCount;
            const nextAliveMask =
              nextAliveCount !== undefined
                ? [0, 1, 2, 3].map((k) => k < nextAliveCount)
                : prevAliveMask;
            nextScores[row.id] = {
              rank: row.rank ?? '',
              kills: Math.max(0, Number(row.kills) || 0),
              bonusPts: Number(row.bonusPts) || 0,
              eliminated: Boolean(row.eliminated),
              ...(nextAliveCount !== undefined ? { aliveCount: nextAliveCount } : {}),
              ...(Array.isArray(nextAliveMask) && nextAliveMask.length === 4 ? { aliveMask: nextAliveMask } : {}),
              ...(Array.isArray(nextPs) && nextPs.length > 0 ? { playerStats: nextPs } : {}),
            };
          }
          const applyMvp =
            matchMvp && matchMvp.ign && Number(matchMvp.kills) >= 1
              ? {
                  mvpIgn: String(matchMvp.ign).slice(0, 32),
                  mvpKills: Math.max(0, Number(matchMvp.kills) || 0),
                }
              : {};
          return { ...m, scores: nextScores, ...applyMvp };
        });
        if (sideRankingApplied.length > 0) {
          recordGlobalForensicEvent({
            category: 'SIDE_RANKING',
            action: 'SIDE_RANKING_APPLIED',
            reasonCode: 'LIVE_RANK_UPDATED',
            priority: 'low',
            message: `Side Ranking & OBS dikemas kini (${sideRankingApplied.length} pasukan): ${sideRankingApplied.map((s) => `S${s.slot}(${s.kills}K,alive:${s.alive}${s.elim ? ',OUT' : ''})`).join(', ')}`,
            details: { applied: sideRankingApplied, mvp: matchMvp || null },
          });
          // Send ultra-tiny (~0.5 KB) delta immediately so remote OBS (Salad) updates in ~100-300ms
          const deltaRows = nextRows
            .filter((r) => patchByRowId.has(r.id))
            .map((r) => ({
              id: r.id,
              rank: r.rank ?? '',
              kills: Math.max(0, Number(r.kills) || 0),
              aliveCount: Boolean(r.eliminated) ? 0 : Math.max(0, Math.min(4, Math.round(Number(r.aliveCount ?? 4)))),
              eliminated: Boolean(r.eliminated),
            }));
          if (deltaRows.length > 0) {
            sendRemoteSyncMessage(remoteChannelRef.current, {
              type: 'LIVE_SCORE_DELTA',
              roomId,
              payload: {
                activeIdx,
                rows: deltaRows,
                ...(matchMvp && matchMvp.ign && Number(matchMvp.kills) >= 1
                  ? { mvp: { ign: String(matchMvp.ign).slice(0, 32), kills: Math.max(0, Number(matchMvp.kills) || 0) } }
                  : {}),
                ...(elimNotices.length > 0 ? { lastElimNotice: elimNotices[elimNotices.length - 1] } : {}),
              },
              timestamp: Date.now(),
            });
          }
        }
        return {
          ...base,
          standings: {
            ...base.standings,
            matches: nextMatches,
            rows: nextRows,
            ...(elimNotices.length > 0 ? { lastElimNotice: elimNotices[elimNotices.length - 1] } : {}),
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
  };

  const handleCopySceneObsUrl = async (sceneId) => {
    try {
      const url = buildObsUrl(config, 'all', obsOrigin, sceneId, roomId, obsForceLocal);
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
        buildObsUrl(config, 'all', obsOrigin, config.activeSceneId, roomId, obsForceLocal)
      );
      setCopiedTopUrl(true);
      setTimeout(() => setCopiedTopUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyPhoneUrl = async () => {
    try {
      await navigator.clipboard.writeText(buildPhoneStudioUrl(roomId, obsOrigin));
      setCopiedPhoneUrl(true);
      setTimeout(() => setCopiedPhoneUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyStandingsAdminUrl = async () => {
    let token = String(latestConfigRef.current?.standings?.adminLinkToken || '').trim();
    const wasRevoked = Boolean(latestConfigRef.current?.standings?.adminLinkRevoked);
    if (!token || wasRevoked) {
      token = createAdminLinkToken();
      updateConfig(
        (cur) => {
          const base = cur || config;
          return {
            ...base,
            standings: {
              ...base.standings,
              adminLinkToken: token,
              adminLinkRevoked: false,
            },
          };
        },
        { immediateRemote: true, flushNow: true }
      );
    }
    try {
      await navigator.clipboard.writeText(buildStandingsAdminUrl(roomId, obsOrigin, token));
      setCopiedStandingsUrl(true);
      setStandingsLinkNotice('');
      setTimeout(() => setCopiedStandingsUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleGenerateNewStandingsAdminUrl = async () => {
    const nextToken = createAdminLinkToken();
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            adminLinkToken: nextToken,
            adminLinkRevoked: false,
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
    try {
      await navigator.clipboard.writeText(buildStandingsAdminUrl(roomId, obsOrigin, nextToken));
    } catch {
      // Ignore clipboard failures
    }
    setStandingsLinkNotice('rotated');
    setTimeout(() => setStandingsLinkNotice(''), 2200);
  };

  const handleRevokeStandingsAdminUrl = () => {
    updateConfig(
      (cur) => {
        const base = cur || config;
        return {
          ...base,
          standings: {
            ...base.standings,
            adminLinkToken: '',
            adminLinkRevoked: true,
          },
        };
      },
      { immediateRemote: true, flushNow: true }
    );
    setCopiedStandingsUrl(false);
    setStandingsLinkNotice('revoked');
    setTimeout(() => setStandingsLinkNotice(''), 2200);
  };

  const handleCopyCasterUrl = async () => {
    try {
      await navigator.clipboard.writeText(buildCasterMonitorUrl(roomId, obsOrigin));
      setCopiedCasterUrl(true);
      setTimeout(() => setCopiedCasterUrl(false), 1800);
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
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleTabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = visibleTabs.length - 1;
    else return;
    e.preventDefault();
    const targetId = visibleTabs[nextIdx].id;
    setActiveTab(targetId === 'tools' ? lastToolTab : targetId);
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
      const rawDataUrl = await fileToOptimizedDataUrl(file);
      const dataUrl = await persistOverlayImageUrl(rawDataUrl, roomId);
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
        const rawDataUrl = await fileToOptimizedDataUrl(file);
        logoDataUrl = await persistOverlayImageUrl(rawDataUrl, roomId);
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
    const rawDataUrl = await fileToOptimizedDataUrl(file);
    const dataUrl = await persistOverlayImageUrl(rawDataUrl, roomId);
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

  const renderMaster1AccentColorCard = () => {
    const st = config.standings || {};
    const accentHex = /^#[0-9a-f]{6}$/i.test(String(st.ingameAccentColor || ''))
      ? String(st.ingameAccentColor)
      : '#250B3B';
    const curHex = accentHex.toLowerCase();
    const defaultStatsHex = computeMasterStatsTintHex(accentHex);
    const defaultBoxColors = {
      ingameRankBgColor: accentHex,
      ingameTeamBgColor: '#0B0D12',
      ingameElmBgColor: defaultStatsHex,
      ingamePtsBgColor: defaultStatsHex,
    };
    const showLogo = st.ingameShowLogo !== false;
    const showFlag = Boolean(st.ingameShowFlag);
    const logoFlagSlideshow = Boolean(st.ingameLogoFlagSlideshow);
    const slideIntervalSec = Math.max(2, Math.min(10, Number(st.ingameLogoFlagIntervalSec) || 4));
    const showTeam = st.ingameShowTeam !== false;
    const showAlive = st.ingameShowAlive !== false;
    const showPts = st.ingameShowPts !== false;
    const showTotalElm = st.ingameShowTotalElm !== false;
    const showMatchElm = Boolean(st.ingameShowMatchElm);
    const showLegend = st.ingameShowLegend !== false;
    const showLiveBox = Boolean(st.ingameShowLiveBox);
    const liveBoxMode = st.ingameLiveBoxColorMode === 'solid' ? 'solid' : 'gradient';
    const liveBoxHVal = Number(st.ingameLiveBoxH) >= 16 ? Math.round(Number(st.ingameLiveBoxH)) : 84;
    const liveBoxWVal = Number(st.ingameLiveBoxW) >= 120 ? Math.round(Number(st.ingameLiveBoxW)) : 0;
    const liveBoxGapVal =
      st.ingameLiveBoxGap !== null && st.ingameLiveBoxGap !== undefined && st.ingameLiveBoxGap !== ''
        ? Math.max(0, Math.min(36, Math.round(Number(st.ingameLiveBoxGap) || 0)))
        : 0;
    const liveBoxRadiusVal =
      st.ingameLiveBoxRadius !== null && st.ingameLiveBoxRadius !== undefined && st.ingameLiveBoxRadius !== ''
        ? Math.max(0, Math.min(40, Math.round(Number(st.ingameLiveBoxRadius) || 0)))
        : 0;
    const liveBoxAngleVal =
      st.ingameLiveBoxGradAngle !== null && st.ingameLiveBoxGradAngle !== undefined && st.ingameLiveBoxGradAngle !== ''
        ? Math.max(0, Math.min(360, Math.round(Number(st.ingameLiveBoxGradAngle) || 0)))
        : 180;
    const liveBoxBorderPxVal =
      st.ingameLiveBoxBorderPx !== null && st.ingameLiveBoxBorderPx !== undefined && st.ingameLiveBoxBorderPx !== ''
        ? Math.max(0, Math.min(6, Number(st.ingameLiveBoxBorderPx) || 0))
        : 0;
    const liveBoxColor1 = /^#[0-9a-f]{6}$/i.test(String(st.ingameLiveBoxBgColor || ''))
      ? String(st.ingameLiveBoxBgColor)
      : '#112A52';
    const liveBoxColor2 = /^#[0-9a-f]{6}$/i.test(String(st.ingameLiveBoxBgColor2 || ''))
      ? String(st.ingameLiveBoxBgColor2)
      : '#09172E';
    const liveBoxBorderColor = /^#[0-9a-f]{6}$/i.test(String(st.ingameLiveBoxBorderColor || ''))
      ? String(st.ingameLiveBoxBorderColor)
      : '#38BDF8';
    const rawOp = st.ingameBgOpacity;
    const bgOpacity =
      rawOp !== null && rawOp !== undefined && rawOp !== '' && Number.isFinite(Number(rawOp))
        ? Math.max(0, Math.min(1, Number(rawOp)))
        : 0.78;
    const resolveColOp = (key, fallbackVal) => {
      const rv = st[key];
      return rv !== null && rv !== undefined && rv !== '' && Number.isFinite(Number(rv))
        ? Math.max(0, Math.min(1, Number(rv)))
        : fallbackVal;
    };
    const defaultColOp = {
      ingameRankBgOpacity: bgOpacity > 0.04 ? Math.min(1, bgOpacity + 0.16) : bgOpacity,
      ingameTeamBgOpacity: bgOpacity,
      ingameElmBgOpacity: bgOpacity > 0.04 ? Math.min(1, bgOpacity * 1.04) : bgOpacity,
      ingamePtsBgOpacity: bgOpacity > 0.04 ? Math.min(1, bgOpacity * 1.04) : bgOpacity,
    };
    const hdrOpVal = resolveColOp(
      'ingameHeaderBgOpacity',
      bgOpacity > 0.04 ? Math.min(1, bgOpacity + 0.14) : bgOpacity
    );
    const legOpVal = resolveColOp('ingameLegendBgOpacity', Math.max(0.75, hdrOpVal));
    const liveBoxOpVal = resolveColOp('ingameLiveBoxOpacity', 0.95);
    const activeFontFamily = st.ingameFontFamily || 'default';
    const customFontUrl = st.ingameCustomFontUrl || '';
    const customFontName = st.ingameCustomFontName || 'Custom Font';
    const rowHVal = Number(st.ingameRowH) > 0 ? Math.round(Number(st.ingameRowH)) : 0;
    const hdrHVal = Number(st.ingameHeaderH) >= 16 ? Math.round(Number(st.ingameHeaderH)) : 0;
    const hdrFontVal = Number(st.ingameHeaderFontPx) >= 8 ? Math.round(Number(st.ingameHeaderFontPx)) : 0;
    const rawDivPx = st.ingameDividerPx;
    const dividerPxVal =
      rawDivPx !== null && rawDivPx !== undefined && rawDivPx !== '' && Number.isFinite(Number(rawDivPx))
        ? Math.max(0, Math.min(4, Number(rawDivPx)))
        : 1;
    const dividerOpVal = resolveColOp('ingameDividerOpacity', 0.11);
    const patchStandings = (patch, immediateRemote = true) =>
      updateConfig(
        (cur) => ({
          ...(cur || config),
          standings: { ...(cur || config).standings, ...patch },
        }),
        { immediateRemote }
      );
    const handleCustomFontSelected = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || fontUploading) return;
      setFontUploadError('');
      setFontUploading(true);
      try {
        const url = await uploadOverlayFontToStorage(file, roomId);
        const cleanName = String(file.name || 'Custom Font').replace(/\.[^.]+$/, '').slice(0, 40);
        patchStandings({
          ingameFontFamily: 'custom',
          ingameCustomFontUrl: url,
          ingameCustomFontName: cleanName || 'Custom Font',
        });
      } catch (err) {
        setFontUploadError(err?.message || 'Gagal memuat naik fail font.');
      } finally {
        setFontUploading(false);
      }
    };
    const aliveBarHex = String(st.ingameAliveBarColor || '').trim() || '#38BDF8';
    const alivePresets = [
      { hex: '#38BDF8', label: 'Biru' },
      { hex: '#2DD4A0', label: 'Mint' },
      { hex: '#CCFF00', label: 'Lime' },
      { hex: '#F59E0B', label: 'Emas' },
      { hex: '#EF4444', label: 'Merah' },
      { hex: '#FFFFFF', label: 'Putih' },
    ];
    const allRowsCount = (st.rows || []).filter((r) => r && !r.hidden).length;
    const flaggedCount = (st.rows || []).filter(
      (r) => r && !r.hidden && (String(r.countryCode || '').trim() || String(r.countryFlag || '').trim())
    ).length;
    const rawLeftGap = st.ingameRankTeamGap;
    const leftGapVal =
      rawLeftGap !== null && rawLeftGap !== undefined && rawLeftGap !== '' && Number.isFinite(Number(rawLeftGap))
        ? Math.max(0, Math.min(36, Math.round(Number(rawLeftGap))))
        : 10;
    const rawRightGap = st.ingameTeamAliveGap;
    const rightGapVal =
      rawRightGap !== null && rawRightGap !== undefined && rawRightGap !== '' && Number.isFinite(Number(rawRightGap))
        ? Math.max(0, Math.min(36, Math.round(Number(rawRightGap))))
        : 12;
    const hasCustomGap =
      (rawLeftGap !== null && rawLeftGap !== undefined && rawLeftGap !== '') ||
      (rawRightGap !== null && rawRightGap !== undefined && rawRightGap !== '');
    const defaultHdrAlign =
      showLogo || showFlag ? 'center' : st.ingameTeamTextAlign || 'left';
    const curHdrAlign = st.ingameHeaderTeamAlign || defaultHdrAlign;
    const teamRows = [...(st.rows || [])]
      .map((r, idx) => ({ r, slotNum: Number(r?.slot) || idx + 1 }))
      .sort((a, b) => a.slotNum - b.slotNum);
    const globalTeamFont =
      Number(st.ingameTeamFontPx) >= 8
        ? Math.max(8, Math.min(28, Math.round(Number(st.ingameTeamFontPx))))
        : 0;
    const matchedTarget = teamRows.find((it) => it.r.id === selectedTeamFontRowId) || null;
    const isAllTeams = !matchedTarget;
    const targetRow = matchedTarget?.r || null;
    const curFontPx = isAllTeams
      ? globalTeamFont
      : Number(targetRow?.tagFontPx) >= 8
      ? Math.max(8, Math.min(28, Math.round(Number(targetRow.tagFontPx))))
      : 0;
    const customCount = teamRows.filter((it) => Number(it.r?.tagFontPx) >= 8).length;
    const activeColsSummary = [
      'RANK',
      showFlag || showLogo || showTeam ? 'TEAM' : null,
      showAlive ? 'ALIVE' : null,
      showMatchElm ? (showTotalElm ? 'M.ELM' : 'ELIMS') : null,
      showTotalElm ? (showMatchElm ? 'T.ELM' : 'ELIMS') : null,
      showPts ? 'PTS' : null,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <div className="space-y-4">
        {/* 1. PAPARAN & KOLUM (Suis ON/OFF) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              1 · Paparan &amp; Kolum
            </span>
            <span className="font-mono text-[9px] text-zinc-500 truncate max-w-[180px]">
              {activeColsSummary}
            </span>
          </div>
          <div className="divide-y divide-white/[0.045]">
            {[
              { label: 'Logo Team', key: 'ingameShowLogo', value: showLogo },
              {
                label: `Logo Negara (Flag) · ${flaggedCount}/${allRowsCount}`,
                key: 'ingameShowFlag',
                value: showFlag,
              },
              {
                label: 'Slideshow Logo & Negara',
                key: 'ingameLogoFlagSlideshow',
                value: logoFlagSlideshow,
                disabled: !(showLogo && showFlag),
              },
              { label: 'Team (Nama / Tag)', key: 'ingameShowTeam', value: showTeam },
              { label: 'Alive (4 Mini Bar)', key: 'ingameShowAlive', value: showAlive },
              { label: 'PTS (Mata)', key: 'ingameShowPts', value: showPts },
              { label: 'ELM Total (Semua Match)', key: 'ingameShowTotalElm', value: showTotalElm },
              { label: 'ELM Current (Match Ini)', key: 'ingameShowMatchElm', value: showMatchElm },
              {
                label: 'Legend Bawah (Alive / Dead)',
                key: 'ingameShowLegend',
                value: showLegend,
                disabled: !showAlive,
              },
              {
                label: 'LIVE BOX (Banner Atas Ranking)',
                key: 'ingameShowLiveBox',
                value: showLiveBox,
              },
            ].map((item) => (
              <div
                key={item.key}
                className={`flex items-center justify-between gap-2 py-1.5 ${
                  item.disabled ? 'opacity-40' : ''
                }`}
              >
                <span className="text-[11px] text-zinc-200">{item.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.value}
                  disabled={item.disabled}
                  onClick={() => patchStandings({ [item.key]: !item.value }, true)}
                  className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider transition cursor-pointer disabled:cursor-not-allowed shrink-0 ${
                    item.value
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-white/[0.06] text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {item.value ? 'ON' : 'OFF'}
                </button>
              </div>
            ))}
          </div>
          {logoFlagSlideshow && showLogo && showFlag && (
            <div className="pt-1">
              <UmSlider
                label="Giliran Slideshow"
                valueText={`${slideIntervalSec}s`}
                min={2}
                max={10}
                step={0.5}
                value={slideIntervalSec}
                onChange={(e) =>
                  patchStandings({ ingameLogoFlagIntervalSec: Number(e.target.value) }, false)
                }
              />
            </div>
          )}
        </section>

        {/* 2. SAIZ, JARAK & GARIS (Semua Slider Dimensi) */}
        <section className="pt-3 border-t border-white/[0.06] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              2 · Saiz, Jarak &amp; Garis
            </span>
            <button
              type="button"
              onClick={() =>
                patchStandings({
                  ingameRankW: 0,
                  ingameTeamW: 0,
                  ingameAliveW: 0,
                  ingameAliveBarW: 0,
                  ingameAliveBarH: 0,
                  ingameRankTeamGap: null,
                  ingameTeamAliveGap: null,
                  ingameElmW: 0,
                  ingamePtsW: 0,
                  ingameRowH: 0,
                  ingameHeaderH: 0,
                  ingameLegendH: 0,
                  ingameDividerPx: 1,
                  ingameDividerOpacity: 0.11,
                })
              }
              className="px-2 py-0.5 rounded-full hover:bg-white/[0.08] text-[10px] font-medium text-zinc-400 hover:text-white cursor-pointer"
              title="Reset semua saiz, jarak & garis ke asal"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
            {MASTER1_COLUMN_SLOTS.map((slot) => {
              const curW =
                Number(st[slot.widthKey]) > 0
                  ? Math.max(slot.minW, Math.min(slot.maxW, Math.round(Number(st[slot.widthKey]))))
                  : slot.defW;
              return (
                <UmSlider
                  key={slot.widthKey}
                  label={`Lebar ${slot.label}`}
                  valueText={`${curW}px`}
                  min={slot.minW}
                  max={slot.maxW}
                  step={2}
                  value={curW}
                  onChange={(e) => patchStandings({ [slot.widthKey]: Number(e.target.value) }, false)}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
            <UmSlider
              label="Tinggi Baris"
              valueText={rowHVal >= 22 ? `${rowHVal}px` : 'Auto'}
              min={20}
              max={54}
              step={1}
              value={rowHVal >= 22 ? rowHVal : 20}
              onChange={(e) => {
                const v = Number(e.target.value);
                patchStandings({ ingameRowH: v <= 21 ? 0 : v }, false);
              }}
            />
            <UmSlider
              label="Tinggi Header"
              valueText={hdrHVal >= 16 ? `${hdrHVal}px` : 'Auto'}
              min={15}
              max={56}
              step={1}
              value={hdrHVal >= 16 ? hdrHVal : 15}
              onChange={(e) => {
                const v = Number(e.target.value);
                patchStandings({ ingameHeaderH: v <= 15 ? 0 : v }, false);
              }}
            />
          </div>

          {showAlive && (
            <div className="space-y-2 pt-2 border-t border-white/[0.045]">
              <UmSlider
                label="Lebar Kotak ALIVE"
                valueText={Number(st.ingameAliveW) >= 34 ? `${Math.round(Number(st.ingameAliveW))}px` : '50px'}
                min={34}
                max={120}
                step={2}
                value={Number(st.ingameAliveW) >= 34 ? Math.min(120, Math.round(Number(st.ingameAliveW))) : 50}
                accentColor={aliveBarHex}
                onChange={(e) => patchStandings({ ingameAliveW: Number(e.target.value) }, false)}
              />
              <div className="grid grid-cols-2 gap-x-2.5">
                <UmSlider
                  label="Lebar Bar"
                  valueText={Number(st.ingameAliveBarW) >= 4 ? `${Math.round(Number(st.ingameAliveBarW))}px` : 'Auto'}
                  min={3}
                  max={16}
                  step={1}
                  value={Number(st.ingameAliveBarW) >= 4 ? Math.min(16, Math.round(Number(st.ingameAliveBarW))) : 3}
                  accentColor={aliveBarHex}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    patchStandings({ ingameAliveBarW: v <= 3 ? 0 : v }, false);
                  }}
                />
                <UmSlider
                  label="Tinggi Bar"
                  valueText={Number(st.ingameAliveBarH) >= 6 ? `${Math.round(Number(st.ingameAliveBarH))}px` : 'Auto'}
                  min={5}
                  max={28}
                  step={1}
                  value={Number(st.ingameAliveBarH) >= 6 ? Math.min(28, Math.round(Number(st.ingameAliveBarH))) : 5}
                  accentColor={aliveBarHex}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    patchStandings({ ingameAliveBarH: v <= 5 ? 0 : v }, false);
                  }}
                />
              </div>
              {showLegend && (
                <UmSlider
                  label="Tinggi Legend"
                  valueText={Number(st.ingameLegendH) >= 16 ? `${Math.round(Number(st.ingameLegendH))}px` : 'Auto'}
                  min={15}
                  max={44}
                  step={1}
                  value={Number(st.ingameLegendH) >= 16 ? Math.min(44, Math.round(Number(st.ingameLegendH))) : 15}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    patchStandings({ ingameLegendH: v <= 15 ? 0 : v }, false);
                  }}
                />
              )}
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-white/[0.045]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-zinc-300">Jarak Ruang PMGC</span>
              {hasCustomGap && (
                <button
                  type="button"
                  onClick={() => patchStandings({ ingameRankTeamGap: null, ingameTeamAliveGap: null }, true)}
                  className="px-2 py-0.5 rounded-full hover:bg-white/[0.08] text-[9px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                  title="Reset jarak ruang ke default PMGC (10px • 12px)"
                >
                  PMGC Default
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-2.5">
              <UmSlider
                label="RANK → Flag"
                valueText={`${leftGapVal}px`}
                min={0}
                max={36}
                step={1}
                value={leftGapVal}
                onChange={(e) => patchStandings({ ingameRankTeamGap: Number(e.target.value) }, false)}
              />
              <UmSlider
                label="Team → ALIVE"
                valueText={`${rightGapVal}px`}
                min={0}
                max={36}
                step={1}
                value={rightGapVal}
                onChange={(e) => patchStandings({ ingameTeamAliveGap: Number(e.target.value) }, false)}
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/[0.045]">
            <span className="text-[10px] font-medium text-zinc-300">Garis Pemisah Melintang</span>
            <div className="grid grid-cols-2 gap-x-2.5">
              <UmSlider
                label="Ketebalan"
                valueText={dividerPxVal === 0 ? 'Tiada' : `${dividerPxVal}px`}
                min={0}
                max={4}
                step={0.5}
                value={dividerPxVal}
                onChange={(e) => patchStandings({ ingameDividerPx: Number(e.target.value) }, false)}
              />
              <UmSlider
                label="Kecerahan"
                valueText={`${Math.round(dividerOpVal * 100)}%`}
                min={0}
                max={1}
                step={0.02}
                value={dividerOpVal}
                onChange={(e) => patchStandings({ ingameDividerOpacity: Number(e.target.value) }, false)}
              />
            </div>
          </div>
        </section>

        {/* 3. WARNA & TRANSPARENCY */}
        <section className="pt-3 border-t border-white/[0.06] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              3 · Warna &amp; Transparency
            </span>
            <span className="font-mono text-[10px] uppercase text-zinc-500">{accentHex}</span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-300">Tema Utama</span>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              <input
                type="color"
                aria-label="Pilih warna utama Side Ranking"
                value={accentHex}
                onChange={(e) =>
                  patchStandings(
                    {
                      ingameAccentColor: e.target.value,
                      ingameRankBgColor: '',
                      ingameElmBgColor: '',
                      ingamePtsBgColor: '',
                    },
                    false
                  )
                }
                className="w-6 h-5 cursor-pointer shrink-0"
              />
              {MASTER1_ACCENT_PRESETS.map((p) => {
                const active = curHex === p.hex.toLowerCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.label}
                    aria-label={`Warna ${p.label}`}
                    onClick={() =>
                      patchStandings(
                        {
                          ingameAccentColor: p.hex,
                          ingameRankBgColor: '',
                          ingameElmBgColor: '',
                          ingamePtsBgColor: '',
                        },
                        true
                      )
                    }
                    className={`w-4 h-4 rounded-full transition cursor-pointer ${
                      active ? 'ring-2 ring-[#D7FF00] scale-110' : 'ring-1 ring-white/20 hover:ring-white/60'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Flat Swatch Rows: Kotak Baris, Header, Teks */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-zinc-400">Kotak Baris</span>
              <button
                type="button"
                onClick={() =>
                  patchStandings({
                    ingameRankBgColor: '',
                    ingameTeamBgColor: '',
                    ingameElmBgColor: '',
                    ingamePtsBgColor: '',
                  })
                }
                className="text-[9px] font-medium text-zinc-500 hover:text-white cursor-pointer"
                title="Reset warna kotak ke tema utama"
              >
                Reset
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {MASTER1_COLUMN_SLOTS.map((slot) => {
                const rawVal = st[slot.bgKey];
                const colorVal = /^#[0-9a-f]{6}$/i.test(String(rawVal || ''))
                  ? String(rawVal)
                  : defaultBoxColors[slot.bgKey];
                return (
                  <label key={slot.bgKey} className="flex flex-col items-center gap-1 cursor-pointer group">
                    <input
                      type="color"
                      aria-label={`Warna kotak ${slot.label}`}
                      value={colorVal}
                      onChange={(e) => patchStandings({ [slot.bgKey]: e.target.value }, false)}
                      className="w-full h-6 cursor-pointer"
                    />
                    <span className="text-[10px] text-zinc-400 group-hover:text-zinc-200">{slot.label}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[10px] font-medium text-zinc-400">Kotak Header</span>
              <div className="flex items-center gap-2">
                <label title="Warna Teks Header" className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="color"
                    aria-label="Warna teks header Side Ranking"
                    value={/^#[0-9a-f]{6}$/i.test(String(st.ingameHeaderTextColor || '')) ? st.ingameHeaderTextColor : '#FFFFFF'}
                    onChange={(e) => patchStandings({ ingameHeaderTextColor: e.target.value }, false)}
                    className="w-4 h-4 cursor-pointer"
                  />
                  <span className="text-[9px] text-zinc-400">Teks</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    patchStandings({
                      ingameHeaderRankBgColor: '',
                      ingameHeaderTeamBgColor: '',
                      ingameHeaderElmBgColor: '',
                      ingameHeaderPtsBgColor: '',
                      ingameHeaderTextColor: '',
                    })
                  }
                  className="text-[9px] font-medium text-zinc-500 hover:text-white cursor-pointer"
                  title="Reset warna kotak & teks header ke hitam asal"
                >
                  Reset
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {MASTER1_COLUMN_SLOTS.map((slot) => {
                const rawVal = st[slot.hdrBgKey];
                const colorVal = /^#[0-9a-f]{6}$/i.test(String(rawVal || ''))
                  ? String(rawVal)
                  : '#090B10';
                return (
                  <label key={slot.hdrBgKey} className="flex flex-col items-center gap-1 cursor-pointer group">
                    <input
                      type="color"
                      aria-label={`Warna kotak header ${slot.label}`}
                      value={colorVal}
                      onChange={(e) => patchStandings({ [slot.hdrBgKey]: e.target.value }, false)}
                      className="w-full h-6 cursor-pointer"
                    />
                    <span className="text-[10px] text-zinc-400 group-hover:text-zinc-200">{slot.label}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[10px] font-medium text-zinc-400">Warna Teks</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    patchStandings({
                      ingameRankTextColor: '#FFFFFF',
                      ingameTeamTextColor: '#FFFFFF',
                      ingameElmTextColor: '#FFFFFF',
                      ingamePtsTextColor: '#FFFFFF',
                    })
                  }
                  className="text-[9px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                  title="Set semua teks ke Putih"
                >
                  Putih
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchStandings({
                      ingameRankTextColor: '#09090B',
                      ingameElmTextColor: '#09090B',
                      ingamePtsTextColor: '#09090B',
                    })
                  }
                  className="text-[9px] font-medium text-amber-300/90 hover:text-amber-200 cursor-pointer"
                  title="Set teks Rank, ELM & PTS ke Hitam (sesuai kotak cerah)"
                >
                  Hitam
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {MASTER1_COLUMN_SLOTS.map((slot) => {
                const colorVal = st[slot.textKey] || '#FFFFFF';
                return (
                  <label key={slot.textKey} className="flex flex-col items-center gap-1 cursor-pointer group">
                    <input
                      type="color"
                      aria-label={`Warna teks ${slot.label}`}
                      value={colorVal}
                      onChange={(e) => patchStandings({ [slot.textKey]: e.target.value }, false)}
                      className="w-full h-6 cursor-pointer"
                    />
                    <span className="text-[10px] text-zinc-400 group-hover:text-zinc-200">{slot.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {showAlive && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.045]">
              <span className="text-[11px] text-zinc-300">Alive Bar</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="Alive Color"
                  value={/^#[0-9a-fA-F]{6}$/.test(aliveBarHex) ? aliveBarHex : '#38BDF8'}
                  onChange={(e) => patchStandings({ ingameAliveBarColor: e.target.value }, false)}
                  className="w-6 h-5 cursor-pointer"
                />
                {alivePresets.map((p) => {
                  const active = aliveBarHex.toUpperCase() === p.hex;
                  return (
                    <button
                      key={p.hex}
                      type="button"
                      aria-label={`Alive Color ${p.label}`}
                      title={`${p.label} (${p.hex})`}
                      onClick={() => patchStandings({ ingameAliveBarColor: p.hex }, true)}
                      className={`w-4 h-4 rounded-full transition cursor-pointer ${
                        active ? 'ring-2 ring-white scale-110' : 'ring-1 ring-white/20 hover:ring-white/60'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    />
                  );
                })}
                {st.ingameAliveBarColor ? (
                  <button
                    type="button"
                    onClick={() => patchStandings({ ingameAliveBarColor: '' }, true)}
                    className="text-[9px] text-zinc-400 hover:text-white cursor-pointer ml-0.5"
                    title="Reset Alive Color ke biru asal (#38BDF8)"
                  >
                    Auto
                  </button>
                ) : null}
              </div>
            </div>
          )}

          {showAlive && showLegend && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-300">Kotak Legend</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="Warna kotak legend bawah"
                  value={
                    /^#[0-9a-f]{6}$/i.test(String(st.ingameLegendBgColor || ''))
                      ? String(st.ingameLegendBgColor)
                      : /^#[0-9a-f]{6}$/i.test(String(st.ingameHeaderTeamBgColor || ''))
                      ? String(st.ingameHeaderTeamBgColor)
                      : '#090B10'
                  }
                  onChange={(e) => patchStandings({ ingameLegendBgColor: e.target.value }, false)}
                  className="w-6 h-5 cursor-pointer"
                />
                <span className="font-mono text-[10px] uppercase text-zinc-500">
                  {/^#[0-9a-f]{6}$/i.test(String(st.ingameLegendBgColor || ''))
                    ? String(st.ingameLegendBgColor)
                    : 'Auto'}
                </span>
                {st.ingameLegendBgColor ? (
                  <button
                    type="button"
                    onClick={() => patchStandings({ ingameLegendBgColor: '' }, true)}
                    className="text-[9px] text-zinc-400 hover:text-white cursor-pointer"
                    title="Reset warna kotak legend ikut header"
                  >
                    Auto
                  </button>
                ) : null}
              </div>
            </div>
          )}

          {/* Transparency Sliders */}
          <div className="space-y-2 pt-2 border-t border-white/[0.045]">
            <UmSlider
              label="Transparency Semua"
              valueText={`${Math.round(bgOpacity * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={bgOpacity}
              onChange={(e) =>
                patchStandings(
                  {
                    ingameBgOpacity: Number(e.target.value),
                    ingameRankBgOpacity: null,
                    ingameTeamBgOpacity: null,
                    ingameElmBgOpacity: null,
                    ingamePtsBgOpacity: null,
                    ingameHeaderBgOpacity: null,
                    ingameLegendBgOpacity: null,
                  },
                  false
                )
              }
            />
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
              {MASTER1_COLUMN_SLOTS.map((slot) => {
                const colOp = resolveColOp(slot.opacityKey, defaultColOp[slot.opacityKey]);
                return (
                  <UmSlider
                    key={slot.opacityKey}
                    label={slot.label}
                    valueText={`${Math.round(colOp * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={colOp}
                    onChange={(e) => patchStandings({ [slot.opacityKey]: Number(e.target.value) }, false)}
                  />
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-x-2.5">
              <UmSlider
                label="Header"
                valueText={`${Math.round(hdrOpVal * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={hdrOpVal}
                onChange={(e) => patchStandings({ ingameHeaderBgOpacity: Number(e.target.value) }, false)}
              />
              {showAlive && showLegend && (
                <UmSlider
                  label="Legend"
                  valueText={`${Math.round(legOpVal * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={legOpVal}
                  onChange={(e) => patchStandings({ ingameLegendBgOpacity: Number(e.target.value) }, false)}
                />
              )}
            </div>
          </div>
        </section>

        {/* 3B. LIVE BOX (Banner Atas Live Rank — Designer Studio) */}
        {showLiveBox && (
          <section className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                LIVE BOX · Banner Atas Ranking
              </span>
              <button
                type="button"
                onClick={() =>
                  patchStandings({
                    ingameLiveBoxH: 84,
                    ingameLiveBoxW: 0,
                    ingameLiveBoxGap: 0,
                    ingameLiveBoxRadius: 0,
                    ingameLiveBoxColorMode: 'gradient',
                    ingameLiveBoxBgColor: '#112A52',
                    ingameLiveBoxBgColor2: '#09172E',
                    ingameLiveBoxGradAngle: 180,
                    ingameLiveBoxOpacity: 0.95,
                    ingameLiveBoxBorderPx: 0,
                    ingameLiveBoxBorderColor: '#38BDF8',
                  })
                }
                className="px-2 py-0.5 rounded-full hover:bg-white/[0.08] text-[10px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                title="Reset gaya LIVE BOX ke asal"
              >
                Reset
              </button>
            </div>

            {/* Live Mini Preview Bar */}
            <div
              className="h-7 rounded-md border border-white/10"
              style={{
                background:
                  liveBoxMode === 'gradient'
                    ? `linear-gradient(${liveBoxAngleVal}deg, ${liveBoxColor1}, ${liveBoxColor2})`
                    : liveBoxColor1,
                opacity: liveBoxOpVal,
                borderColor: liveBoxBorderPxVal > 0 ? liveBoxBorderColor : 'rgba(255,255,255,0.1)',
                borderWidth: liveBoxBorderPxVal > 0 ? `${Math.min(3, liveBoxBorderPxVal)}px` : '1px',
                borderTopLeftRadius: `${Math.min(14, liveBoxRadiusVal)}px`,
                borderTopRightRadius: `${Math.min(14, liveBoxRadiusVal)}px`,
              }}
            />

            {/* Quick Designer Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'Navy', mode: 'gradient', c1: '#112A52', c2: '#09172E' },
                { label: 'Obsidian', mode: 'gradient', c1: '#18181B', c2: '#09090B' },
                { label: 'Crimson', mode: 'gradient', c1: '#991B1B', c2: '#450A0A' },
                { label: 'Cyan', mode: 'gradient', c1: '#0E7490', c2: '#082F49' },
                { label: 'Gold', mode: 'gradient', c1: '#B45309', c2: '#451A03' },
                { label: 'Volt', mode: 'gradient', c1: '#84CC16', c2: '#365314' },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    patchStandings(
                      {
                        ingameLiveBoxColorMode: p.mode,
                        ingameLiveBoxBgColor: p.c1,
                        ingameLiveBoxBgColor2: p.c2,
                      },
                      true
                    )
                  }
                  className="h-6 px-2 rounded-full border border-white/15 hover:border-white/50 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer transition"
                  style={{ background: `linear-gradient(135deg, ${p.c1}, ${p.c2})` }}
                >
                  <span>{p.label}</span>
                </button>
              ))}
            </div>

            {/* Solid vs Gradient Toggle */}
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-black/50 border border-white/[0.08]">
              {[
                { id: 'solid', label: 'Solid' },
                { id: 'gradient', label: 'Gradient' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => patchStandings({ ingameLiveBoxColorMode: m.id }, true)}
                  className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider transition cursor-pointer ${
                    liveBoxMode === m.id
                      ? 'bg-[#D7FF00] text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Color Pickers */}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                <span>{liveBoxMode === 'gradient' ? 'Warna 1' : 'Warna'}</span>
                <span className="inline-flex items-center gap-1">
                  <input
                    type="color"
                    aria-label="Warna utama LIVE BOX"
                    value={liveBoxColor1}
                    onChange={(e) => patchStandings({ ingameLiveBoxBgColor: e.target.value }, false)}
                    className="w-6 h-5 cursor-pointer"
                  />
                  <span className="font-mono text-[9px] uppercase text-zinc-500">{liveBoxColor1}</span>
                </span>
              </label>
              {liveBoxMode === 'gradient' && (
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>Warna 2</span>
                  <span className="inline-flex items-center gap-1">
                    <input
                      type="color"
                      aria-label="Warna kedua gradient LIVE BOX"
                      value={liveBoxColor2}
                      onChange={(e) => patchStandings({ ingameLiveBoxBgColor2: e.target.value }, false)}
                      className="w-6 h-5 cursor-pointer"
                    />
                    <span className="font-mono text-[9px] uppercase text-zinc-500">{liveBoxColor2}</span>
                  </span>
                </label>
              )}
            </div>

            {liveBoxMode === 'gradient' && (
              <UmSlider
                label="Sudut Gradient"
                valueText={`${liveBoxAngleVal}°`}
                min={0}
                max={360}
                step={5}
                value={liveBoxAngleVal}
                onChange={(e) => patchStandings({ ingameLiveBoxGradAngle: Number(e.target.value) }, false)}
              />
            )}

            {/* Sizing & Spacing */}
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
              <UmSlider
                label="Tinggi"
                valueText={`${liveBoxHVal}px`}
                min={16}
                max={260}
                step={2}
                value={liveBoxHVal}
                onChange={(e) => patchStandings({ ingameLiveBoxH: Number(e.target.value) }, false)}
              />
              <UmSlider
                label="Lebar"
                valueText={liveBoxWVal >= 120 ? `${liveBoxWVal}px` : 'Auto'}
                min={118}
                max={720}
                step={2}
                value={liveBoxWVal >= 120 ? liveBoxWVal : 118}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  patchStandings({ ingameLiveBoxW: v <= 118 ? 0 : v }, false);
                }}
              />
              <UmSlider
                label="Jarak Bawah"
                valueText={`${liveBoxGapVal}px`}
                min={0}
                max={36}
                step={1}
                value={liveBoxGapVal}
                onChange={(e) => patchStandings({ ingameLiveBoxGap: Number(e.target.value) }, false)}
              />
              <UmSlider
                label="Bucu Atas"
                valueText={`${liveBoxRadiusVal}px`}
                min={0}
                max={40}
                step={1}
                value={liveBoxRadiusVal}
                onChange={(e) => patchStandings({ ingameLiveBoxRadius: Number(e.target.value) }, false)}
              />
              <UmSlider
                label="Opacity"
                valueText={`${Math.round(liveBoxOpVal * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={liveBoxOpVal}
                onChange={(e) => patchStandings({ ingameLiveBoxOpacity: Number(e.target.value) }, false)}
              />
              <UmSlider
                label="Border"
                valueText={liveBoxBorderPxVal > 0 ? `${liveBoxBorderPxVal}px` : 'Tiada'}
                min={0}
                max={6}
                step={1}
                value={liveBoxBorderPxVal}
                onChange={(e) => patchStandings({ ingameLiveBoxBorderPx: Number(e.target.value) }, false)}
              />
            </div>

            {liveBoxBorderPxVal > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Warna Border</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Warna border LIVE BOX"
                    value={liveBoxBorderColor}
                    onChange={(e) => patchStandings({ ingameLiveBoxBorderColor: e.target.value }, false)}
                    className="w-6 h-5 cursor-pointer"
                  />
                  <span className="font-mono text-[10px] uppercase text-zinc-500">{liveBoxBorderColor}</span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. TEKS & FONT */}
        <section className="pt-3 border-t border-white/[0.06] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              4 · Teks &amp; Font
            </span>
            <button
              type="button"
              onClick={() =>
                patchStandings({
                  ingameRankTextAlign: 'center',
                  ingameTeamTextAlign: 'left',
                  ingameHeaderTeamAlign: '',
                  ingameElmTextAlign: 'center',
                  ingamePtsTextAlign: 'center',
                  ingameRankFontPx: 0,
                  ingameTeamFontPx: 0,
                  ingameElmFontPx: 0,
                  ingamePtsFontPx: 0,
                  ingameHeaderFontPx: 0,
                  ingameLegendFontPx: 0,
                })
              }
              className="px-2 py-0.5 rounded-full hover:bg-white/[0.08] text-[10px] font-medium text-zinc-400 hover:text-white cursor-pointer"
              title="Reset susunan & saiz font ke asal"
            >
              Reset
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-zinc-400">Jenis Font</span>
              {customFontUrl && (
                <button
                  type="button"
                  onClick={() =>
                    patchStandings({
                      ingameFontFamily: activeFontFamily === 'custom' ? 'default' : activeFontFamily,
                      ingameCustomFontUrl: '',
                      ingameCustomFontName: '',
                    })
                  }
                  className="text-[9px] font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                  title="Buang fail font custom"
                >
                  Buang Custom
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Pilih jenis font Side Ranking"
                value={activeFontFamily}
                onChange={(e) => patchStandings({ ingameFontFamily: e.target.value })}
                className="flex-1 min-w-0 bg-[#101012] border border-white/[0.06] rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
              >
                {customFontUrl && (
                  <option value="custom" className="bg-zinc-950 text-[#D7FF00]">
                    ★ Custom: {customFontName}
                  </option>
                )}
                {MASTER1_FONT_PRESETS.map((f) => (
                  <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                    {f.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={fontUploading}
                onClick={() => fontUploadInputRef.current?.click()}
                title="Muat naik fail font sendiri (.ttf, .otf, .woff, .woff2)"
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-semibold text-zinc-100 transition cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Upload className="w-3 h-3" />
                <span>{fontUploading ? '…' : 'Upload'}</span>
              </button>
              <input
                ref={fontUploadInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                hidden
                onChange={handleCustomFontSelected}
              />
            </div>
            {fontUploadError && (
              <p className="text-[10px] text-rose-300 font-medium">{fontUploadError}</p>
            )}
          </div>

          <div className="space-y-1.5 pt-1">
            <span className="text-[10px] font-medium text-zinc-400">Susunan Teks</span>
            <div className="divide-y divide-white/[0.045]">
              {MASTER1_COLUMN_SLOTS.map((slot) => {
                const curAlign = st[slot.alignKey] || slot.defAlign;
                return (
                  <div key={slot.alignKey} className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[11px] text-zinc-300">{slot.label}</span>
                    <div role="group" className="inline-flex items-center gap-0.5 p-0.5">
                      {[
                        { val: 'left', Icon: AlignLeft, title: 'Kiri' },
                        { val: 'center', Icon: AlignCenter, title: 'Tengah' },
                        { val: 'right', Icon: AlignRight, title: 'Kanan' },
                      ].map(({ val, Icon: AlignIcon, title }) => {
                        const active = curAlign === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            title={`${slot.label}: ${title}`}
                            aria-label={`Susunan ${slot.label} ${title}`}
                            aria-pressed={active}
                            onClick={() => patchStandings({ [slot.alignKey]: val })}
                            className={`p-1 rounded-md transition cursor-pointer ${
                              active
                                ? 'bg-[#D7FF00] text-zinc-950'
                                : 'text-zinc-500 hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            <AlignIcon className="w-3 h-3" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-[11px] text-zinc-300">Header TEAM</span>
                <div role="group" className="inline-flex items-center gap-0.5 p-0.5 shrink-0">
                  {[
                    { val: 'left', Icon: AlignLeft, title: 'Kiri' },
                    { val: 'center', Icon: AlignCenter, title: 'Tengah' },
                    { val: 'right', Icon: AlignRight, title: 'Kanan' },
                  ].map(({ val, Icon: AlignIcon, title }) => {
                    const active = curHdrAlign === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        title={`Header TEAM: ${title}`}
                        aria-label={`Susunan Header TEAM ${title}`}
                        aria-pressed={active}
                        onClick={() => patchStandings({ ingameHeaderTeamAlign: val })}
                        className={`p-1 rounded-md transition cursor-pointer ${
                          active
                            ? 'bg-[#D7FF00] text-zinc-950'
                            : 'text-zinc-500 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <AlignIcon className="w-3 h-3" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/[0.045]">
            <span className="text-[10px] font-medium text-zinc-400">Saiz Font</span>
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
              {MASTER1_COLUMN_SLOTS.map((slot) => {
                const curFont =
                  Number(st[slot.fontKey]) >= 8
                    ? Math.max(8, Math.min(28, Math.round(Number(st[slot.fontKey]))))
                    : 0;
                return (
                  <UmSlider
                    key={slot.fontKey}
                    label={slot.label}
                    valueText={curFont >= 8 ? `${curFont}px` : 'Auto'}
                    min={7}
                    max={28}
                    step={1}
                    value={curFont >= 8 ? curFont : 7}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      patchStandings({ [slot.fontKey]: v <= 7 ? 0 : v }, false);
                    }}
                  />
                );
              })}
              <UmSlider
                label="Header"
                valueText={hdrFontVal >= 8 ? `${hdrFontVal}px` : 'Auto'}
                min={7}
                max={24}
                step={1}
                value={hdrFontVal >= 8 ? hdrFontVal : 7}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  patchStandings({ ingameHeaderFontPx: v <= 7 ? 0 : v }, false);
                }}
              />
              {showAlive && showLegend && (
                <UmSlider
                  label="Legend"
                  valueText={Number(st.ingameLegendFontPx) >= 8 ? `${Math.round(Number(st.ingameLegendFontPx))}px` : 'Auto'}
                  min={7}
                  max={20}
                  step={1}
                  value={Number(st.ingameLegendFontPx) >= 8 ? Math.min(20, Math.round(Number(st.ingameLegendFontPx))) : 7}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    patchStandings({ ingameLegendFontPx: v <= 7 ? 0 : v }, false);
                  }}
                />
              )}
            </div>
          </div>

          {teamRows.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-white/[0.045]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-zinc-400">
                  Override Font Nama Team{' '}
                  {customCount > 0 && (
                    <span className="text-[#D7FF00] font-mono">({customCount})</span>
                  )}
                </span>
                {(customCount > 0 || globalTeamFont >= 8) && (
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((cur) => {
                        const base = cur || config;
                        return {
                          ...base,
                          standings: {
                            ...base.standings,
                            ingameTeamFontPx: 0,
                            rows: (base.standings?.rows || []).map(({ tagFontPx: _drop, ...rest }) => rest),
                          },
                        };
                      })
                    }
                    className="text-[9px] text-zinc-400 hover:text-white cursor-pointer"
                    title="Reset saiz font semua team kepada Auto"
                  >
                    Reset Semua
                  </button>
                )}
              </div>
              <select
                aria-label="Pilih semua atau satu team untuk ubah saiz font"
                value={isAllTeams ? '__ALL__' : targetRow.id}
                onChange={(e) => setSelectedTeamFontRowId(e.target.value)}
                className="w-full bg-[#101012] border border-white/[0.06] rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
              >
                <option value="__ALL__" className="bg-zinc-950 text-[#D7FF00]">
                  ★ Semua Team ({globalTeamFont >= 8 ? `${globalTeamFont}px` : 'Auto'})
                </option>
                {teamRows.map(({ r, slotNum }) => {
                  const tag = String(r?.teamTag || '').trim();
                  const full = String(r?.teamName || '').trim();
                  if (!tag && !full) return null;
                  const labelName =
                    tag && full && tag.toUpperCase() !== full.toUpperCase()
                      ? `${tag.toUpperCase()} — ${full}`
                      : full || tag.toUpperCase();
                  const customPx = Number(r?.tagFontPx) >= 8 ? ` (${Math.round(Number(r.tagFontPx))}px)` : '';
                  return (
                    <option key={r.id} value={r.id} className="bg-zinc-950 text-white">
                      #{String(slotNum).padStart(2, '0')} {labelName}
                      {customPx}
                    </option>
                  );
                })}
              </select>
              <UmSlider
                label={
                  isAllTeams
                    ? 'Semua Nama Team'
                    : String(targetRow.teamTag || targetRow.teamName || `Slot ${matchedTarget.slotNum}`).toUpperCase()
                }
                ariaLabel={
                  isAllTeams
                    ? 'Saiz font semua nama team'
                    : `Saiz font ${targetRow.teamName || `Slot ${matchedTarget.slotNum}`}`
                }
                valueText={curFontPx >= 8 ? `${curFontPx}px` : 'Auto'}
                min={7}
                max={28}
                step={1}
                value={curFontPx >= 8 ? curFontPx : 7}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  const nextPx = v <= 7 ? 0 : v;
                  if (isAllTeams) {
                    updateConfig(
                      (cur) => {
                        const base = cur || config;
                        return {
                          ...base,
                          standings: {
                            ...base.standings,
                            ingameTeamFontPx: nextPx,
                            rows: (base.standings?.rows || []).map(
                              ({ tagFontPx: _drop, ...rest }) => rest
                            ),
                          },
                        };
                      },
                      { immediateRemote: false }
                    );
                  } else {
                    updateStandingsRow(
                      targetRow.id,
                      { tagFontPx: nextPx },
                      { immediateRemote: false }
                    );
                  }
                }}
              />
            </div>
          )}
        </section>
      </div>
    );
  };

  const inputClass =
    'w-full bg-[#101012] border border-white/[0.06] hover:border-white/[0.14] focus:border-[#D7FF00]/65 focus:ring-2 focus:ring-[#D7FF00]/15 focus:outline-none rounded-[12px] px-3 py-1.5 text-xs font-medium text-zinc-100 shadow-[inset_0_1px_2px_rgba(0,0,0,0.55),0_1px_0_rgba(255,255,255,0.03)] transition';

  const { matches: standingsMatches, activeIdx: activeMatchIdx } = getStandingsMatchState(
    config.standings
  );

  const renderStandingsPanel = ({ allowSceneSwitch = true, compactDock = false } = {}) => {
    const standingsMatchScene = allowSceneSwitch
      ? (config.scenes || []).find((s) => s.id === 'standings' || s.kind === 'standings') || null
      : null;
    const inGameStandingsScene = allowSceneSwitch
      ? (config.scenes || []).find(
          (s) =>
            s.id === 'in-game-standings' ||
            s.kind === 'in-game-standings' ||
            /in\s*game\s*standings/i.test(s.name || '')
        ) || null
      : null;
    const activeMapName = standingsMatches[activeMatchIdx]?.map || 'Erangel';

    const allRows = config.standings?.rows || [];
    const rankOwnerByNum = new Map();
    for (const r of allRows) {
      if (r?.hidden) continue;
      const rn = Number(r?.rank);
      if (Number.isFinite(rn) && rn >= 1 && !rankOwnerByNum.has(rn)) {
        rankOwnerByNum.set(rn, {
          id: r.id,
          label: r.teamTag || r.teamName || `Slot #${r.slot || '?'}`,
        });
      }
    }
    const slotSortedRows = [...allRows]
      .map((row, idx) => ({ row, slotNum: Number(row?.slot) || idx + 1 }))
      .sort((a, b) => a.slotNum - b.slotNum);
    const lastSlotRow = slotSortedRows[slotSortedRows.length - 1]?.row || null;
    const liveSorted = computeStandingsSorted(config.standings);
    const liveRankById = new Map(liveSorted.map((item, idx) => [item.id, idx + 1]));
    const overallTotalById = new Map(liveSorted.map((item) => [item.id, item.totalPts]));
    const q = standingsSearch.trim().toLowerCase();
    const ignFilledCount = allRows.filter((r) => Boolean(r?.players && r.players.trim())).length;
    const isAdminLinkMode = !allowSceneSwitch;
    const allowAdminLogoEdit = Boolean(config.standings?.allowAdminLogoEdit);
    const allowAdminStatusEdit = Boolean(config.standings?.allowAdminStatusEdit);
    const allowAdminWwcdEdit = Boolean(config.standings?.allowAdminWwcdEdit);
    const allowAdminPosterView = config.standings?.allowAdminPosterView !== false;
    const allowAdminMvpEdit = Boolean(config.standings?.allowAdminMvpEdit);
    const allowAdminDataManager = Boolean(config.standings?.allowAdminDataManager);
    const canEditTeamLogo = allowSceneSwitch ? isDerhakaMaster : allowAdminLogoEdit;
    const showStatusControl = allowSceneSwitch || allowAdminStatusEdit;
    const showWwcdControl = allowSceneSwitch || allowAdminWwcdEdit;
    const showMvpTabControl = allowSceneSwitch || allowAdminMvpEdit;
    const showAdminDataManagerControl = !allowSceneSwitch && isStandingsOnly && allowAdminDataManager;
    const canUseDerhakaPoster =
      isDerhakaMaster || config.standings?.ingameHudVariant === 'master1';
    const showPosterControlInStandings =
      allowSceneSwitch || (canUseDerhakaPoster && allowAdminPosterView);
    const tableColCount = 7 + (showStatusControl ? 1 : 0) + (showWwcdControl ? 1 : 0);
    const filteredRows = q
      ? slotSortedRows.filter(
          ({ row, slotNum }) =>
            String(slotNum).includes(q) ||
            String(row.teamName || '').toLowerCase().includes(q) ||
            String(row.teamTag || '').toLowerCase().includes(q) ||
            String(row.players || '').toLowerCase().includes(q)
        )
      : slotSortedRows;

    const renderTeamLogoBox = (row, slotNum, isLocked) => {
      const isDragTarget = dragOverLogoRowId === row.id;
      const isRowUploading = uploadingLogoRowId === row.id;
      return (
        <div
          data-sheet-logo-row-id={row.id}
          data-sheet-logo-slot={slotNum}
          className="relative shrink-0"
          onDragEnter={(e) => {
            if (isLocked || !isImageDragEvent(e)) return;
            e.preventDefault();
            e.stopPropagation();
            if (dragOverLogoRowId !== row.id) setDragOverLogoRowId(row.id);
          }}
          onDragOver={(e) => {
            if (isLocked || !isImageDragEvent(e)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
            if (dragOverLogoRowId !== row.id) setDragOverLogoRowId(row.id);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setDragOverLogoRowId((cur) => (cur === row.id ? null : cur));
            }
          }}
          onDrop={(e) => {
            if (isLocked || !isImageDragEvent(e)) return;
            e.preventDefault();
            e.stopPropagation();
            handleQuickLogoForRow(row, slotNum, { dataTransfer: e.dataTransfer });
          }}
          onPaste={(e) => {
            if (isLocked) return;
            const items = Array.from(e.clipboardData?.items || []);
            const imgItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'));
            const pastedFile = imgItem?.getAsFile?.();
            if (!pastedFile) return;
            e.preventDefault();
            e.stopPropagation();
            handleQuickLogoForRow(row, slotNum, { file: pastedFile });
          }}
        >
          <button
            type="button"
            disabled={isLocked || isRowUploading}
            onClick={() => handleOpenTeamLogoPicker(row)}
            title={
              isLocked
                ? 'Baris dikunci'
                : `${row.logoUrl ? 'Tukar' : 'Tambah'} logo ${row.teamName || `Slot ${slotNum}`} • Klik untuk crop, seret dari File/Discord/WhatsApp, atau Ctrl+V`
            }
            aria-label={`Logo pasukan slot ${slotNum}`}
            className={`w-8 h-8 rounded-lg flex items-center justify-center overflow-hidden transition cursor-pointer disabled:cursor-not-allowed ${
              isDragTarget
                ? 'bg-[#D7FF00]/20 border-2 border-dashed border-[#D7FF00] scale-110 shadow-[0_0_12px_rgba(215,255,0,0.4)]'
                : 'bg-[#141418] border border-white/[0.12] hover:border-[#D7FF00] disabled:opacity-50 disabled:hover:border-white/[0.12]'
            }`}
          >
            {isRowUploading ? (
              <RefreshCw className="w-3.5 h-3.5 text-[#D7FF00] animate-spin" />
            ) : row.logoUrl ? (
              <img
                src={row.logoUrl}
                alt={row.teamName || `Slot ${slotNum}`}
                className="w-full h-full object-contain p-0.5 bg-[radial-gradient(#26262f_1px,transparent_1px)] [background-size:6px_6px] bg-[#141418]"
              />
            ) : (
              <ImagePlus className={`w-3.5 h-3.5 ${isDragTarget ? 'text-[#D7FF00]' : 'text-zinc-400'}`} />
            )}
          </button>
          {row.logoUrl && !isLocked && !isRowUploading && (
            <button
              type="button"
              aria-label={`Buang logo slot ${slotNum}`}
              title="Buang logo pasukan"
              onClick={(e) => {
                e.stopPropagation();
                updateStandingsRow(row.id, { logoUrl: '' });
              }}
              className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-zinc-900 border border-white/20 text-zinc-300 hover:bg-rose-600 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      );
    };

    const renderTeamInputs = (
      row,
      slotNum,
      { isEliminated, isLocked, shouldShowIgnField, total, carryPts }
    ) => (
      <div className="space-y-1.5 min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {canEditTeamLogo && renderTeamLogoBox(row, slotNum, isLocked)}
          <input
            type="text"
            disabled={isLocked}
            value={row.countryFlag || ''}
            maxLength={12}
            aria-label={`Emoji bendera slot ${slotNum}`}
            title="Emoji bendera negara (cth: Win+. atau paste emoji 🇲🇾)"
            placeholder="🏳"
            onChange={(e) =>
              updateStandingsRow(
                row.id,
                { countryFlag: e.target.value },
                { immediateRemote: false }
              )
            }
            className="w-[34px] shrink-0 bg-[#141418] border border-white/[0.08] rounded-lg px-0.5 py-1.5 text-[13px] text-center focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:opacity-40 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <input
            type="text"
            disabled={isLocked}
            value={row.countryCode || ''}
            maxLength={4}
            aria-label={`Kod negara slot ${slotNum}`}
            title="Kod negara 3 huruf di bawah bendera (cth: MAS, INA, TUR)"
            placeholder="MAS"
            onChange={(e) =>
              updateStandingsRow(
                row.id,
                { countryCode: e.target.value.toUpperCase() },
                { immediateRemote: false }
              )
            }
            className="w-[42px] shrink-0 bg-[#141418] border border-white/[0.08] rounded-lg px-1 py-1.5 text-[10px] font-mono font-bold uppercase text-center text-zinc-200 focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <input
            type="text"
            disabled={isLocked}
            value={row.teamTag || ''}
            maxLength={12}
            aria-label={`Tag pasukan slot ${slotNum}`}
            title="Tag pendek untuk Side Ranking (kosong = guna Full Name)"
            placeholder="TAG"
            onChange={(e) =>
              updateStandingsRow(
                row.id,
                { teamTag: e.target.value.toUpperCase() },
                { immediateRemote: false }
              )
            }
            className={`${isAdminLinkMode ? 'w-[50px]' : 'w-[58px]'} shrink-0 bg-[#141418] border border-white/[0.08] rounded-lg px-1.5 py-1.5 text-[11px] font-mono font-bold uppercase text-center focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed ${
              isEliminated ? 'text-zinc-400 line-through' : 'text-[#D7FF00]'
            }`}
          />
          <input
            type="text"
            list="scrimhub-team-dir-list"
            disabled={isLocked}
            value={row.teamName}
            maxLength={32}
            aria-label={`Nama penuh pasukan slot ${slotNum}`}
            title="Nama penuh pasukan untuk Poster (Huruf Besar)"
            placeholder={`Squad ${slotNum}...`}
            onChange={(e) =>
              updateStandingsRow(
                row.id,
                { teamName: e.target.value.toUpperCase() },
                { immediateRemote: false }
              )
            }
            className={`flex-1 ${
              isAdminLinkMode ? 'min-w-0' : 'min-w-[96px]'
            } bg-[#19191E] rounded-lg px-2 py-1.5 text-xs font-semibold uppercase focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed ${
              isEliminated ? 'text-zinc-400 line-through' : 'text-white'
            }`}
          />
          {carryPts !== 0 && (
            <span
              title={`Carry-on: ${carryPts} PTS • Match ${activeMatchIdx + 1}: ${
                total >= 0 ? `+${total}` : total
              } PTS`}
              className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[9px] font-mono font-bold text-zinc-300 shrink-0 tabular-nums"
            >
              {total === 0 ? `B${carryPts}` : `+${total}`}
            </span>
          )}
        </div>
        {shouldShowIgnField && (
          <input
            type="text"
            disabled={isLocked}
            value={row.players || ''}
            maxLength={160}
            aria-label={`IGN player slot ${slotNum}`}
            title="Senarai IGN player bagi pasukan ini (asingkan dengan koma)"
            placeholder="IGN: player1, player2, player3, player4"
            onChange={(e) =>
              updateStandingsRow(
                row.id,
                { players: e.target.value },
                { immediateRemote: false }
              )
            }
            className={`w-full bg-[#121216] border border-white/[0.06] focus:border-[#D7FF00]/50 rounded-lg px-2 py-1 text-[11px] font-mono focus:outline-none placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed ${
              isEliminated ? 'text-zinc-400 line-through' : 'text-zinc-300 focus:text-white'
            }`}
          />
        )}
      </div>
    );

    const renderPlacementSelect = (row, { compact = false, isLocked = false } = {}) => (
      <select
        disabled={isLocked}
        value={row.rank ?? ''}
        aria-label={`Placement ${row.teamName}`}
        onChange={(e) => {
          const val = e.target.value === '' ? '' : Number(e.target.value);
          updateStandingsRow(row.id, { rank: val });
        }}
        className={`w-full bg-[#19191E] rounded-lg ${
          compact ? 'py-1.5 px-1' : 'py-1.5 px-1'
        } font-bold tabular-nums text-white focus:outline-none focus:ring-1 focus:ring-[#D7FF00] text-xs text-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <option value="" className="bg-zinc-950 text-white">
          --
        </option>
        {Array.from({ length: Math.max(19, allRows.length) }, (_, i) => i + 1).map((num) => {
          const holder = rankOwnerByNum.get(num);
          const takenByOther = holder && holder.id !== row.id;
          return (
            <option key={num} value={num} className="bg-zinc-950 text-white">
              {takenByOther ? `#${num} (${holder.label})` : `#${num}`}
            </option>
          );
        })}
      </select>
    );

    const renderElimsStepper = (row, kills, isLocked = false) => (
      <div className="flex items-center justify-center gap-1">
        <button
          type="button"
          disabled={isLocked}
          aria-label={`Kurangkan kill ${row.teamName}`}
          onClick={() => updateStandingsRow(row.id, { kills: Math.max(0, kills - 1) })}
          className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-200 flex items-center justify-center font-black text-xs transition active:scale-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
        >
          -
        </button>
        <DraftNumberInput
          min={0}
          max={999}
          disabled={isLocked}
          value={kills}
          aria-label={`Bilangan kill ${row.teamName}`}
          onCommit={(nextKills) => updateStandingsRow(row.id, { kills: nextKills })}
          className="w-9 bg-[#19191E] rounded-lg text-center py-1 text-xs font-bold tabular-nums text-white focus:outline-none focus:ring-1 focus:ring-[#D7FF00] font-mono [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none disabled:opacity-55 disabled:cursor-not-allowed"
        />
        <button
          type="button"
          disabled={isLocked}
          aria-label={`Tambah kill ${row.teamName}`}
          onClick={() => updateStandingsRow(row.id, { kills: kills + 1 })}
          className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-100 flex items-center justify-center font-black text-xs transition active:scale-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
        >
          +
        </button>
      </div>
    );

    const renderMeritInput = (row, bonusPts, isLocked = false, compact = false) => (
      <SheetCellInput
        kind="signed"
        disabled={isLocked}
        value={bonusPts}
        placeholder=""
        aria-label={`Merit ${row.teamName || 'pasukan'}`}
        onCommit={(val) => updateStandingsRow(row.id, { bonusPts: val })}
        className={`${
          compact ? 'w-20 py-1.5' : 'w-12 py-1'
        } rounded-lg text-center text-xs font-bold tabular-nums font-mono border focus:outline-none focus:ring-1 focus:ring-[#D7FF00] disabled:opacity-55 disabled:cursor-not-allowed ${
          bonusPts < 0
            ? 'bg-rose-500/12 border-rose-500/45 text-rose-300'
            : bonusPts > 0
            ? 'bg-emerald-500/12 border-emerald-500/45 text-emerald-300'
            : 'bg-[#19191E] border-white/[0.08] text-white'
        }`}
      />
    );

    const renderStatusButton = (row, rankNum, liveRank, isEliminated, isLocked = false) => (
      <button
        type="button"
        disabled={isLocked}
        aria-pressed={!isEliminated}
        title={
          isLocked
            ? 'Baris dikunci'
            : isEliminated
            ? 'Status OUT (Eliminated) — klik untuk tukar semula ke IN (Alive)'
            : 'Status IN (Alive) — klik untuk tukar ke OUT (Eliminated) & paparkan notifikasi'
        }
        onClick={() => {
          if (isEliminated) {
            updateStandingsRow(row.id, { eliminated: false }, { immediateRemote: true, flushNow: true });
            return;
          }
          const elimRank = rankNum > 0 ? rankNum : liveRank;
          const notice = triggerEliminatedNotice(row, elimRank);
          updateStandingsRow(
            row.id,
            { eliminated: true },
            { immediateRemote: true, flushNow: true, extraStandingsPatch: { lastElimNotice: notice } }
          );
        }}
        className={`min-w-[44px] px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border ${
          isEliminated
            ? 'bg-rose-500/20 border-rose-500/60 text-rose-300 hover:bg-rose-500/35'
            : 'bg-emerald-500/20 border-emerald-500/55 text-emerald-300 hover:bg-emerald-500/35'
        }`}
      >
        {isEliminated ? 'OUT' : 'IN'}
      </button>
    );

    const renderWwcdButton = (row, isWWCD, isLocked = false) => (
      <button
        type="button"
        disabled={isLocked}
        title={isLocked ? 'Baris dikunci' : 'Togol WWCD (#1) + Animasi WWCD ke Stage & OBS'}
        onClick={() => {
          const applied = updateStandingsRow(
            row.id,
            {
              rank: isWWCD ? '' : 1,
              ...(isWWCD ? {} : { eliminated: false }),
            },
            { immediateRemote: true, flushNow: true }
          );
          if (applied === false) return;
          if (!isWWCD) {
            const wwcdSrc = activeSources.find((s) => s?.type === 'pmgc-wwcd-bumper');
            if (!wwcdSrc || wwcdSrc.visible !== false) {
              const slotNum = Number(row.slot) || 1;
              handleTriggerWwcdBumper({
                teamId: row.id,
                slot: slotNum,
                tag: row.teamTag || row.teamName || `SLOT ${slotNum}`,
                name: row.teamName || row.teamTag || `SLOT ${slotNum}`,
                kills: Math.max(0, Number(row.kills) || 0),
                match: `MATCH ${activeMatchIdx + 1}`,
                logoUrl: row.logoUrl || '',
              });
            }
          } else {
            handleStopWwcdBumper();
          }
        }}
        className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isWWCD
            ? 'bg-[#D7FF00] text-zinc-950 shadow-xs font-bold'
            : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
        }`}
      >
        {isWWCD ? 'WWCD' : 'Normal'}
      </button>
    );

    const renderTotalPtsReadonly = (row, slotNum, total, carryPts, overallTotal, isEliminated) => {
      if (row?.disqualified) {
        return (
          <span
            title={`${row.teamName || `Slot ${slotNum}`} — DISQ (Disqualified / 0 markah, rank bawah)`}
            aria-label={`DISQ ${row.teamName || `Slot ${slotNum}`}`}
            className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/45 text-rose-300 font-black tabular-nums text-[10px] tracking-wider select-none"
          >
            DISQ
          </span>
        );
      }
      return (
        <span
          title={`Jumlah PTS dikira automatik (${
            carryPts ? `Bawa ${carryPts} + ` : ''
          }Match ${activeMatchIdx + 1}: ${total}) — dikunci`}
          aria-label={`Jumlah PTS ${row.teamName || `Slot ${slotNum}`}: ${overallTotal}`}
          className={`inline-flex items-center justify-center min-w-[2.25rem] py-1 font-black tabular-nums text-sm select-none ${
            isEliminated ? 'text-rose-300/70' : 'text-[#D7FF00]'
          }`}
        >
          {overallTotal}
        </span>
      );
    };

    const renderEyeToggle = (row, slotNum, { isHidden, isLocked }) => (
      <button
        type="button"
        disabled={isLocked}
        aria-pressed={isHidden}
        onClick={() => updateStandingsRow(row.id, { hidden: !isHidden })}
        title={
          isLocked
            ? 'Buka kunci dahulu untuk ubah Hide'
            : isHidden
            ? 'Team disembunyikan daripada Side Ranking & Overlay — klik untuk papar semula'
            : 'Sembunyikan team daripada Side Ranking & Overlay'
        }
        aria-label={isHidden ? `Papar slot ${slotNum}` : `Sembunyi slot ${slotNum}`}
        className={`w-6 h-6 rounded-md border flex items-center justify-center transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
          isHidden
            ? 'bg-amber-500/20 border-amber-400/60 text-amber-300 hover:bg-amber-500/30'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
        }`}
      >
        {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    );

    const renderRowActions = (row, slotNum, { isHidden, isLocked, showEye = true }) => {
      const isDisqualified = Boolean(row?.disqualified);
      return (
      <div className="flex items-center justify-center gap-1 shrink-0">
        <button
          type="button"
          disabled={isLocked}
          aria-pressed={isDisqualified}
          onClick={() => updateStandingsRow(row.id, { disqualified: !isDisqualified })}
          title={
            isLocked
              ? 'Buka kunci dahulu untuk ubah DISQ'
              : isDisqualified
              ? 'Team berstatus DISQ (tiada markah & duduk rank bawah) — klik untuk batal'
              : 'Tanda team ini sebagai DISQ (Disqualified — D I S Q, tiada markah, rank bawah)'
          }
          aria-label={isDisqualified ? `Batal DISQ slot ${slotNum}` : `DISQ slot ${slotNum}`}
          className={`px-1.5 h-6 rounded-md border text-[9px] font-black uppercase tracking-wider flex items-center justify-center transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            isDisqualified
              ? 'bg-rose-500 text-white border-rose-400 shadow-xs'
              : 'bg-[#19191E] border-white/[0.06] text-zinc-400 hover:text-rose-300 hover:border-rose-500/40'
          }`}
        >
          DISQ
        </button>

        {showEye && renderEyeToggle(row, slotNum, { isHidden, isLocked })}

        <button
          type="button"
          aria-pressed={isLocked}
          onClick={() => updateStandingsRow(row.id, { locked: !isLocked })}
          title={
            isLocked
              ? 'Baris dikunci supaya tidak tersalah tekan — klik untuk buka kunci'
              : 'Kunci baris team supaya tidak tersalah tekan'
          }
          aria-label={isLocked ? `Buka kunci slot ${slotNum}` : `Kunci slot ${slotNum}`}
          className={`w-6 h-6 rounded-md border flex items-center justify-center transition cursor-pointer ${
            isLocked
              ? 'bg-amber-500/20 border-amber-500/45 text-amber-300 hover:bg-amber-500/30'
              : 'bg-[#19191E] border-transparent text-zinc-500 hover:text-amber-300 hover:border-amber-500/30'
          }`}
        >
          {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
        </button>

        <button
          type="button"
          disabled={isLocked || allRows.length <= 1}
          onClick={() => removeStandingsTeam(row.id)}
          title={isLocked ? 'Baris dikunci' : `Padam ${row.teamName || `Slot #${slotNum}`}`}
          aria-label={`Padam pasukan slot ${slotNum}`}
          className="w-6 h-6 rounded-md bg-[#19191E] hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 disabled:opacity-30 flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
      );
    };

    return (
      <div
        className={`bg-[#1c1c1f] rounded-[24px] ${
          compactDock ? 'p-3 space-y-2.5' : 'p-4 sm:p-5 space-y-3'
        } border border-white/[0.055]`}
      >
        {/* Header (Ultramock flat single-card bar — zero nested boxes) */}
        <div className="flex items-center justify-between gap-2 flex-wrap pb-2.5 border-b border-white/[0.06]">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-sm sm:text-[15px] font-bold tracking-tight text-white whitespace-nowrap">
              Isi Markah Match
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              M{activeMatchIdx + 1}/{standingsMatches.length} · {activeMapName} · {allRows.length} Team
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setStandingsSubView('standings')}
              aria-pressed={standingsSubView === 'standings'}
              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                standingsSubView === 'standings'
                  ? 'bg-white text-zinc-950 font-bold'
                  : 'hover:bg-white/[0.06] text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Sheets</span>
            </button>

            {showMvpTabControl && (
              <button
                type="button"
                onClick={() =>
                  setStandingsSubView((prev) => (prev === 'mvp' ? 'standings' : 'mvp'))
                }
                aria-pressed={standingsSubView === 'mvp'}
                title="Isi WWCD Team & Match MVP (IGN / Kills) bagi setiap match"
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  standingsSubView === 'mvp'
                    ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                    : 'hover:bg-white/[0.06] text-zinc-300 hover:text-white'
                }`}
              >
                <Crown className={`w-3.5 h-3.5 ${standingsSubView === 'mvp' ? 'text-zinc-950' : 'text-[#D7FF00]'}`} />
                <span>WWCD &amp; MVP</span>
              </button>
            )}

            {showPosterControlInStandings && (
              <button
                type="button"
                onClick={() => {
                  if (allowSceneSwitch) {
                    setStandingsSubView('standings');
                    setActiveTab('poster-editor');
                    return;
                  }
                  setStandingsSubView((prev) => (prev === 'poster' ? 'standings' : 'poster'));
                }}
                aria-pressed={!allowSceneSwitch && standingsSubView === 'poster'}
                title={
                  allowSceneSwitch
                    ? 'Buka halaman khas Poster Editor (warna, gradient, font & muat turun)'
                    : standingsSubView === 'poster'
                      ? 'Kembali ke senarai isi markah Standings'
                      : 'Buka paparan Poster Overall Result & WWCD Match MVP'
                }
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  !allowSceneSwitch && standingsSubView === 'poster'
                    ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                    : 'hover:bg-white/[0.06] text-zinc-300 hover:text-white'
                }`}
              >
                {!allowSceneSwitch && standingsSubView === 'poster' ? (
                  <ArrowLeft className="w-3.5 h-3.5" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
                )}
                <span>
                  {allowSceneSwitch
                    ? 'Poster'
                    : standingsSubView === 'poster'
                      ? 'Isi Markah'
                      : 'Lihat Poster'}
                </span>
              </button>
            )}

            {!allowSceneSwitch && isStandingsOnly && (
              <>
                {showAdminDataManagerControl && (
                  <button
                    type="button"
                    onClick={() =>
                      setStandingsSubView((prev) =>
                        prev === 'data-manager' ? 'standings' : 'data-manager'
                      )
                    }
                    aria-pressed={standingsSubView === 'data-manager'}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer border ${
                      standingsSubView === 'data-manager'
                        ? 'bg-cyan-400 text-zinc-950 border-cyan-400 font-bold'
                        : 'bg-[#141418] hover:bg-[#1C1C22] text-zinc-200 border-white/[0.08]'
                    }`}
                  >
                    <Database className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Data Manager</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setStandingsSubView((prev) =>
                      prev === 'ocr-scanner' ? 'standings' : 'ocr-scanner'
                    )
                  }
                  aria-pressed={standingsSubView === 'ocr-scanner'}
                  className={`h-8 px-2.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer border ${
                    standingsSubView === 'ocr-scanner'
                      ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold'
                      : 'bg-[#141418] hover:bg-[#1C1C22] text-zinc-200 border-white/[0.08]'
                  }`}
                >
                  <ScanText className="w-3.5 h-3.5 text-amber-400" />
                  <span>Scan OCR</span>
                </button>
              </>
            )}

            {!allowSceneSwitch && !isStandingsOnly && (
              <a
                href={buildStandingsAdminUrl(
                  roomId,
                  typeof window !== 'undefined' ? window.location.origin : obsOrigin,
                  config.standings?.adminLinkToken || null,
                  'ocr'
                )}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (config.standings?.adminLinkRevoked) {
                    e.preventDefault();
                    if (
                      window.confirm(
                        'Link Admin sedang ditutup (Revoked). Jana token baharu & buka tab Scan OCR sekarang?'
                      )
                    ) {
                      const nextToken = createAdminLinkToken();
                      updateConfig(
                        (cur) => {
                          const base = cur || config;
                          return {
                            ...base,
                            standings: {
                              ...base.standings,
                              adminLinkToken: nextToken,
                              adminLinkRevoked: false,
                            },
                          };
                        },
                        { immediateRemote: true, flushNow: true }
                      );
                      const nextUrl = buildStandingsAdminUrl(
                        roomId,
                        window.location.origin,
                        nextToken,
                        'ocr'
                      );
                      window.open(nextUrl, '_blank', 'noopener,noreferrer');
                    }
                  }
                }}
                title="Buka halaman khas Scan OCR (SS1–SS7) & Isi Point dalam tab baru yang luas"
                className="h-8 px-2.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer border bg-[#141418] hover:bg-[#1C1C22] text-amber-300 border-amber-500/30 no-underline"
              >
                <ScanText className="w-3.5 h-3.5" />
                <span>Scan OCR</span>
                <ExternalLink className="w-3 h-3 opacity-80" />
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setImportWaError('');
                setIsImportWaModalOpen(true);
              }}
              title="Paste list team dari WhatsApp / Discord"
              className="h-7 px-2.5 hover:bg-white/[0.06] text-zinc-300 hover:text-white rounded-full text-[11px] font-medium transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-400" />
              <span>Import WA</span>
            </button>

            {allowSceneSwitch && (
              <div ref={standingsAccessMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={standingsAccessMenuOpen}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setStandingsMoreMenuOpen(false);
                    setStandingsAccessMenuOpen((v) => !v);
                  }}
                  className="h-7 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      config.standings?.adminLinkRevoked ? 'bg-rose-400' : 'bg-emerald-400'
                    }`}
                  />
                  <Share2 className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Share</span>
                  <ChevronDown className="w-3 h-3 text-zinc-500" />
                </button>

                {standingsAccessMenuOpen && (
                  <div
                    role="dialog"
                    aria-label="Kongsi Link & Kebenaran Admin"
                    className="absolute right-0 top-full mt-1.5 w-[290px] rounded-xl bg-[#0F0F13] border border-white/[0.14] shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-3 z-50 space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                        <span>Pautan Admin &amp; Caster</span>
                        <span
                          className={
                            config.standings?.adminLinkRevoked ? 'text-rose-400' : 'text-emerald-400'
                          }
                        >
                          {config.standings?.adminLinkRevoked ? 'Revoked' : 'Aktif'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyStandingsAdminUrl}
                          className="h-8 px-2.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedStandingsUrl ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedStandingsUrl
                              ? 'Disalin!'
                              : standingsLinkNotice === 'rotated'
                              ? 'Link Baru!'
                              : config.standings?.adminLinkRevoked
                              ? 'Jana & Salin'
                              : 'Link Admin'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyCasterUrl}
                          className="h-8 px-2.5 rounded-lg bg-[#18181E] hover:bg-[#22222A] border border-white/[0.10] text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedCasterUrl ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Tv className="w-3.5 h-3.5 text-sky-400" />
                          )}
                          <span>{copiedCasterUrl ? 'Disalin!' : 'Caster Deck'}</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleGenerateNewStandingsAdminUrl}
                          className="flex-1 h-7 px-2 rounded-lg bg-[#16161C] hover:bg-[#202028] border border-white/[0.08] text-[11px] font-medium text-zinc-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Jana Link Baru</span>
                        </button>
                        {!config.standings?.adminLinkRevoked && (
                          <button
                            type="button"
                            onClick={handleRevokeStandingsAdminUrl}
                            className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-semibold text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Revoke</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                        Kebenaran Admin Phone
                      </div>
                      {[
                        ...(isDerhakaMaster
                          ? [
                              {
                                key: 'allowAdminLogoEdit',
                                label: 'Edit Logo Team',
                                enabled: allowAdminLogoEdit,
                              },
                            ]
                          : []),
                        {
                          key: 'allowAdminStatusEdit',
                          label: 'Butang Status IN/OUT',
                          enabled: allowAdminStatusEdit,
                        },
                        {
                          key: 'allowAdminWwcdEdit',
                          label: 'Butang WWCD',
                          enabled: allowAdminWwcdEdit,
                          defaultVal: false,
                        },
                        {
                          key: 'allowAdminPosterView',
                          label: 'Lihat Poster Result',
                          enabled: allowAdminPosterView,
                          defaultVal: true,
                        },
                        {
                          key: 'allowAdminMvpEdit',
                          label: 'WWCD & MVP',
                          enabled: allowAdminMvpEdit,
                          defaultVal: false,
                        },
                        {
                          key: 'allowAdminDataManager',
                          label: 'Data Manager',
                          enabled: allowAdminDataManager,
                          defaultVal: false,
                        },
                      ].map(({ key, label, enabled, defaultVal }) => (
                        <button
                          key={key}
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() =>
                            updateConfig(
                              (cur) => {
                                const base = cur || config;
                                const curVal = base.standings?.[key] ?? Boolean(defaultVal);
                                return {
                                  ...base,
                                  standings: {
                                    ...base.standings,
                                    [key]: !curVal,
                                  },
                                };
                              },
                              { immediateRemote: true, flushNow: true }
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#141418] hover:bg-[#1A1A20] border border-white/[0.06] flex items-center justify-between gap-2 text-xs text-zinc-200 cursor-pointer"
                        >
                          <span>{label}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              enabled
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-white/[0.06] text-zinc-500'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div ref={standingsMoreMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={standingsMoreMenuOpen}
                aria-haspopup="menu"
                aria-label="Tindakan lain Standings"
                onClick={() => {
                  setStandingsAccessMenuOpen(false);
                  setStandingsMoreMenuOpen((v) => !v);
                }}
                className="w-7 h-7 rounded-full hover:bg-white/[0.06] text-zinc-400 hover:text-white inline-flex items-center justify-center transition cursor-pointer"
                title="Clear, Reset Sheets & alat pantas"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {standingsMoreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-[#0F0F13] border border-white/[0.14] shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-1.5 z-50 space-y-0.5 text-xs"
                >
                  {allowSceneSwitch && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setStandingsMoreMenuOpen(false);
                          setActiveTab('data-manager');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-left text-zinc-200 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                      >
                        <Database className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Buka Data Manager</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setStandingsMoreMenuOpen(false);
                          setActiveTab('ocr-scanner');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-left text-zinc-200 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                      >
                        <ScanText className="w-3.5 h-3.5 text-amber-400" />
                        <span>Buka OCR Scanner</span>
                      </button>
                      <div className="my-1 border-t border-white/[0.08]" />
                    </>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStandingsMoreMenuOpen(false);
                      resetStandingsScores();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-zinc-200 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Clear Markah (Rank/Kill)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStandingsMoreMenuOpen(false);
                      resetFullStandingsSheets();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-rose-300 hover:bg-rose-500/15 flex items-center gap-2 font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Sheets Penuh</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {teamDirectory.length > 0 && (
          <datalist id="scrimhub-team-dir-list">
            {teamDirectory.map((item) => (
              <option key={item.key} value={item.teamName}>
                {item.teamTag ? `[${item.teamTag}] ${item.teamName}` : item.teamName}
              </option>
            ))}
          </datalist>
        )}

        {showMvpTabControl && standingsSubView === 'mvp' ? (
          <React.Suspense
            fallback={
              <div className="h-32 rounded-2xl bg-[#0A0A0C] border border-white/[0.08] animate-pulse" />
            }
          >
            <DerhakaOverallPoster
              mvpOnly
              standings={config.standings}
              matches={standingsMatches}
              roomId={roomId}
              onUpdateMatchMvp={updateMatchMvp}
              onSelectMatchWwcd={setMatchWwcdTeam}
              onUpdatePosterDate={updatePosterDate}
            />
          </React.Suspense>
        ) : showPosterControlInStandings && canUseDerhakaPoster && standingsSubView === 'poster' ? (
          <React.Suspense
            fallback={
              <div className="h-32 rounded-2xl bg-[#0A0A0C] border border-white/[0.08] animate-pulse" />
            }
          >
            <DerhakaOverallPoster
              standings={config.standings}
              matches={standingsMatches}
              roomId={roomId}
              onUpdateMatchMvp={updateMatchMvp}
              onUpdatePosterDate={updatePosterDate}
              onUpdatePosterTemplate={updatePosterTemplate}
              onUpdatePosterFontScale={updatePosterFontScale}
              onUpdatePosterTeamFontScale={updatePosterTeamFontScale}
              onUpdatePosterStatsFontScale={updatePosterStatsFontScale}
              onUpdatePosterUniformTeamFont={updatePosterUniformTeamFont}
              onUpdatePosterCustomBgUrl={updatePosterCustomBgUrl}
              onUpdatePosterStyle={updatePosterStyle}
              onUpdatePosterLayout={updatePosterLayout}
              onUpdatePosterCustomFont={updatePosterCustomFont}
            />
          </React.Suspense>
        ) : (allowSceneSwitch || allowAdminDataManager) && standingsSubView === 'data-manager' ? (
          <PanelErrorBoundary key={`sub-dm-${roomId}`} title="Data Manager">
            <TeamDataManagerPanel
              entries={teamDirectory}
              currentRows={allRows}
              roomId={roomId}
              onSaveEntries={(nextList) => persistTeamDirectory(nextList, { immediate: true })}
              onApplyTeamToSlot={handleApplyDirectoryTeamToSlot}
            />
          </PanelErrorBoundary>
        ) : standingsSubView === 'ocr-scanner' ? (
          <PanelErrorBoundary key={`sub-ocr-${roomId}`} title="OCR Scanner">
            <ScrimOcrAutoPanel
              matches={standingsMatches}
              activeMatchIdx={activeMatchIdx}
              currentRows={allRows}
              directoryEntries={teamDirectory}
              onSelectMatch={selectStandingsMatch}
              onApplyAttendanceToSheets={handleApplyOcrAttendance}
              onApplyMatchResultsToSheets={handleApplyOcrMatchResults}
            />
          </PanelErrorBoundary>
        ) : (
          <>
        {/* Flat Match Strip (no outer box wrapper, wraps cleanly on narrow dock) */}
        <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {standingsMatches.map((m, mIdx) => {
              const isSelected = activeMatchIdx === mIdx;
              const scoreVals = Object.values(m.scores || {});
              const hasSaved = scoreVals.some(
                (sc) =>
                  Number(sc?.kills) > 0 ||
                  Number(sc?.bonusPts) !== 0 ||
                  (sc?.rank !== '' && sc?.rank !== null && sc?.rank !== undefined) ||
                  Boolean(sc?.eliminated)
              );
              return (
                <button
                  key={m.matchNo || mIdx + 1}
                  type="button"
                  onClick={() => selectStandingsMatch(mIdx)}
                  className={`py-1 px-2.5 rounded-full text-xs font-semibold transition inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-white text-zinc-950 font-bold'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="text-[11px]">M{mIdx + 1}</span>
                  <span
                    className={`text-[9px] font-mono uppercase ${
                      isSelected ? 'text-zinc-700' : 'text-zinc-500'
                    }`}
                  >
                    {m.map || 'Erangel'}
                  </span>
                  {hasSaved && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-emerald-600' : 'bg-[#D7FF00]'
                      }`}
                      title="Markah diisi"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {standingsMatches.length > 1 && (
              <button
                type="button"
                onClick={removeLastStandingsMatch}
                className="w-7 h-7 rounded-full hover:bg-rose-500/20 hover:text-rose-400 text-zinc-400 flex items-center justify-center transition cursor-pointer"
                title="Kurangkan match terakhir"
                aria-label="Kurangkan match terakhir"
              >
                <Minus className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={addStandingsMatch}
              disabled={standingsMatches.length >= 12}
              className="h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 font-semibold text-[11px] transition inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer whitespace-nowrap"
              title="Tambah match baru (maks 12)"
            >
              <Plus className="w-3 h-3 text-[#D7FF00]" />
              <span>Match</span>
            </button>
            {activeMatchIdx < standingsMatches.length - 1 && (
              <button
                type="button"
                onClick={() => selectStandingsMatch(activeMatchIdx + 1)}
                title={`Terus ke Match ${activeMatchIdx + 2} (Carry PTS • Kosong Kill & Place)`}
                className="h-7 px-2.5 rounded-full bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 text-[11px] font-bold text-[#D7FF00] transition cursor-pointer shrink-0 whitespace-nowrap"
              >
                M{activeMatchIdx + 2} →
              </button>
            )}
          </div>
        </div>

        {/* Flat Search + Match Controls (no nested outer box wrapper) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative flex-1 min-w-[150px]">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              enterKeyHint="search"
              value={standingsSearch}
              onChange={(e) => setStandingsSearch(e.target.value)}
              placeholder="Cari team, tag, IGN…"
              aria-label="Cari pasukan atau IGN dalam Standings Live"
              className="w-full h-8 bg-[#101012] border border-white/[0.06] focus:border-white/25 rounded-full pl-8 pr-12 text-xs text-white placeholder:text-zinc-500 focus:outline-none transition [&::-webkit-search-cancel-button]:hidden"
            />
            {q && (
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                <span className="text-[10px] font-mono text-[#D7FF00] px-1 tabular-nums">
                  {filteredRows.length}
                </span>
                <button
                  type="button"
                  onClick={() => setStandingsSearch('')}
                  aria-label="Clear carian team"
                  className="w-5 h-5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <select
            value={activeMapName}
            aria-label={`Pilih Map Match ${activeMatchIdx + 1}`}
            onChange={(e) => updateStandingsMatchMap(e.target.value)}
            className="h-8 bg-[#101012] border border-white/[0.06] rounded-full px-2.5 text-xs font-medium text-zinc-100 focus:outline-none focus:border-white/25 cursor-pointer"
          >
            {OVERLAY_MAP_OPTIONS.map((mp) => (
              <option key={mp} value={mp} className="bg-zinc-950 text-white">
                {mp}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={config.standings?.matchLabel || ''}
            maxLength={32}
            aria-label="Label Match"
            placeholder={`M${activeMatchIdx + 1}/${standingsMatches.length}`}
            onChange={(e) => {
              const val = e.target.value;
              updateConfig(
                (cur) => ({
                  ...(cur || config),
                  standings: { ...(cur || config).standings, matchLabel: val },
                }),
                { immediateRemote: false }
              );
            }}
            className="w-24 h-8 bg-[#101012] border border-white/[0.06] rounded-full px-2.5 text-xs font-medium text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
          />

          <button
            type="button"
            onClick={() => setShowStandingsIgn((prev) => !prev)}
            aria-pressed={showStandingsIgn}
            title="Tunjuk atau sembunyi ruangan IGN player"
            className={`h-8 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
              showStandingsIgn
                ? 'bg-white/[0.10] text-white'
                : 'hover:bg-white/[0.06] text-zinc-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>IGN</span>
            {ignFilledCount > 0 && (
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">{ignFilledCount}</span>
            )}
          </button>

          <div className="h-8 flex items-center gap-1 bg-[#101012] px-1.5 rounded-full shrink-0">
            <button
              type="button"
              onClick={() => lastSlotRow && removeStandingsTeam(lastSlotRow.id)}
              disabled={allRows.length <= 1}
              className="w-5 h-5 rounded-full hover:bg-rose-500/20 hover:text-rose-300 text-zinc-400 flex items-center justify-center disabled:opacity-30 transition cursor-pointer"
              title="Buang slot terakhir"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="font-mono font-semibold text-[11px] text-zinc-200 px-1 tabular-nums whitespace-nowrap">
              {allRows.length} Slot
            </span>
            <button
              type="button"
              onClick={addStandingsTeam}
              disabled={allRows.length >= 25}
              className="w-5 h-5 rounded-full bg-[#D7FF00] hover:bg-[#c2e600] text-black flex items-center justify-center disabled:opacity-30 transition cursor-pointer"
              title="Tambah slot (maks 25)"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {allowSceneSwitch && (standingsMatchScene || inGameStandingsScene) && (
            <div className="h-8 inline-flex items-center rounded-full bg-[#101012] p-0.5 shrink-0">
              {standingsMatchScene && (
                <button
                  type="button"
                  onClick={() => selectScene(standingsMatchScene.id)}
                  title="Tukar Stage OBS ke Standings Match"
                  className={`px-2.5 h-7 rounded-full text-[11px] font-medium transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
                    config.activeSceneId === standingsMatchScene.id
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {config.activeSceneId === standingsMatchScene.id && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                  <span>Standings</span>
                </button>
              )}
              {inGameStandingsScene && (
                <button
                  type="button"
                  onClick={() => selectScene(inGameStandingsScene.id)}
                  title="Tukar Stage OBS ke In Game Standings"
                  className={`px-2.5 h-7 rounded-full text-[11px] font-medium transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
                    config.activeSceneId === inGameStandingsScene.id
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {config.activeSceneId === inGameStandingsScene.id && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                  <span>In-Game</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Quick Score OR Google Sheets Input Grid */}
        {standingsInputMode === 'sheets' ? (
          (() => {
            const sheetRows = filteredRows.map(({ row, slotNum }, rowIdx) => ({
              row,
              slotNum,
              rowIdx,
            }));
            const isAllMatchesView = sheetsViewScope === 'all';
            const rankColBase = showStandingsIgn ? 3 : 2;
            const maxSheetCol = isAllMatchesView
              ? 1 + standingsMatches.length * 2
              : showStandingsIgn
              ? 5
              : 4;
            const normRange = sheetRange
              ? {
                  rMin: Math.min(sheetRange.r1, sheetRange.r2),
                  rMax: Math.max(sheetRange.r1, sheetRange.r2),
                  cMin: Math.min(sheetRange.c1, sheetRange.c2),
                  cMax: Math.max(sheetRange.c1, sheetRange.c2),
                }
              : null;
            const isMultiRange = Boolean(normRange && (normRange.rMax > normRange.rMin || normRange.cMax > normRange.cMin));
            const isCellSelected = (r, c) =>
              Boolean(isMultiRange && normRange && r >= normRange.rMin && r <= normRange.rMax && c >= normRange.cMin && c <= normRange.cMax);
            const handleCellMouseDown = (e, r, c) => {
              if (e.button !== 0) return;
              if (e.shiftKey && sheetRange) {
                e.preventDefault();
                setSheetRange({ r1: sheetRange.r1, c1: sheetRange.c1, r2: r, c2: c });
                return;
              }
              sheetDraggingRef.current = true;
              setSheetRange({ r1: r, c1: c, r2: r, c2: c });
            };
            const handleCellMouseEnter = (_e, r, c) => {
              if (!sheetDraggingRef.current) return;
              setSheetRange((prev) => {
                if (prev && (prev.r1 !== r || prev.c1 !== c)) {
                  try {
                    window.getSelection?.()?.removeAllRanges?.();
                  } catch {
                    // ignore
                  }
                }
                return prev ? { ...prev, r2: r, c2: c } : { r1: r, c1: c, r2: r, c2: c };
              });
            };
            const getCellSpec = (cIdx) => {
              if (cIdx === 0) return { field: 'teamTag', matchIdx: null };
              if (cIdx === 1) return { field: 'teamName', matchIdx: null };
              if (isAllMatchesView) {
                const rel = cIdx - 2;
                if (rel < 0) return null;
                const mIdx = Math.floor(rel / 2);
                if (mIdx >= standingsMatches.length) return null;
                return { field: rel % 2 === 0 ? 'rank' : 'kills', matchIdx: mIdx };
              }
              if (showStandingsIgn && cIdx === 2) return { field: 'players', matchIdx: null };
              if (cIdx === rankColBase) return { field: 'rank', matchIdx: activeMatchIdx };
              if (cIdx === rankColBase + 1) return { field: 'kills', matchIdx: activeMatchIdx };
              if (cIdx === rankColBase + 2) return { field: 'bonusPts', matchIdx: activeMatchIdx };
              return null;
            };
            const readCellExportValue = (rowObj, cIdx) => {
              const spec = getCellSpec(cIdx);
              if (!spec) return '';
              if (spec.matchIdx === null) return String(rowObj[spec.field] ?? '');
              const sc =
                spec.matchIdx === activeMatchIdx
                  ? rowObj
                  : standingsMatches[spec.matchIdx]?.scores?.[rowObj.id] || {};
              if (spec.field === 'rank') return sc.rank === '' || sc.rank == null ? '' : String(sc.rank);
              if (spec.field === 'kills') {
                if (sc.kills === '' || sc.kills == null) return '';
                if ((sc.rank === '' || sc.rank == null) && Number(sc.kills) === 0 && !sc.killsSet) return '';
                return String(Math.max(0, Number(sc.kills) || 0));
              }
              if (spec.field === 'bonusPts') {
                const bv = Number(sc.bonusPts) || 0;
                return bv === 0 ? '' : String(bv);
              }
              return '';
            };
            const applyBatchGridValues = (startR, startC, grid) => {
              const maxRankVal = Math.max(19, allRows.length);
              const targetCount = grid.reduce((acc, r) => acc + r.length, 0);
              if (!targetCount) return 0;
              let applied = 0;
              updateConfig(
                (cur) => {
                  const base = cur || config;
                  const st = base.standings || {};
                  const { matches, activeIdx: curActive } = getStandingsMatchState(st);
                  const nextRows = (st.rows || []).map((r) => ({ ...r }));
                  const nextMatches = matches.map((m) => ({
                    ...m,
                    scores: { ...(m.scores || {}) },
                  }));
                  const rowById = new Map(nextRows.map((r) => [r.id, r]));

                  for (let dr = 0; dr < grid.length; dr += 1) {
                    const visEntry = sheetRows[startR + dr];
                    if (!visEntry) continue;
                    const rowObj = rowById.get(visEntry.row.id);
                    if (!rowObj || rowObj.locked) continue;
                    const cells = grid[dr];
                    for (let dc = 0; dc < cells.length; dc += 1) {
                      const cIdx = startC + dc;
                      const spec = getCellSpec(cIdx);
                      if (!spec) continue;
                      const raw = String(cells[dc] ?? '').trim();
                      if (spec.matchIdx === null) {
                        if (spec.field === 'teamTag') rowObj.teamTag = raw.toUpperCase().slice(0, 12);
                        else if (spec.field === 'teamName') rowObj.teamName = raw.toUpperCase().slice(0, 32);
                        else if (spec.field === 'players') rowObj.players = raw.slice(0, 160);
                        applied += 1;
                      } else if (spec.matchIdx === curActive) {
                        if (spec.field === 'rank') {
                          const clean = raw.replace(/[^0-9]/g, '');
                          const n = Number(clean);
                          rowObj.rank = clean === '' || !Number.isFinite(n) || n < 1 ? '' : Math.min(maxRankVal, Math.trunc(n));
                        } else if (spec.field === 'kills') {
                          const clean = raw.replace(/[^0-9]/g, '');
                          const n = Number(clean);
                          rowObj.kills = clean === '' || !Number.isFinite(n) ? '' : Math.min(999, Math.max(0, Math.trunc(n)));
                          rowObj.killsSet = rowObj.kills !== '';
                        } else if (spec.field === 'bonusPts') {
                          const n = Number(raw);
                          rowObj.bonusPts = raw === '' || !Number.isFinite(n) ? 0 : Math.max(-999, Math.min(999, Math.trunc(n)));
                        }
                        if (nextMatches[curActive]) {
                          const prevSc = nextMatches[curActive].scores[rowObj.id] || { rank: '', kills: 0, bonusPts: 0, eliminated: false };
                          nextMatches[curActive].scores[rowObj.id] = {
                            ...prevSc,
                            rank: rowObj.rank,
                            kills: rowObj.kills,
                            killsSet: Boolean(rowObj.killsSet),
                            bonusPts: rowObj.bonusPts,
                          };
                        }
                        applied += 1;
                      } else if (nextMatches[spec.matchIdx]) {
                        const prevSc = nextMatches[spec.matchIdx].scores[rowObj.id] || { rank: '', kills: 0, bonusPts: 0, eliminated: false };
                        const upd = { ...prevSc };
                        if (spec.field === 'rank') {
                          const clean = raw.replace(/[^0-9]/g, '');
                          const n = Number(clean);
                          upd.rank = clean === '' || !Number.isFinite(n) || n < 1 ? '' : Math.min(maxRankVal, Math.trunc(n));
                        } else if (spec.field === 'kills') {
                          const clean = raw.replace(/[^0-9]/g, '');
                          const n = Number(clean);
                          upd.kills = clean === '' || !Number.isFinite(n) ? '' : Math.min(999, Math.max(0, Math.trunc(n)));
                          upd.killsSet = upd.kills !== '';
                        } else if (spec.field === 'bonusPts') {
                          const n = Number(raw);
                          upd.bonusPts = raw === '' || !Number.isFinite(n) ? 0 : Math.max(-999, Math.min(999, Math.trunc(n)));
                        }
                        nextMatches[spec.matchIdx].scores[rowObj.id] = upd;
                        applied += 1;
                      }
                    }
                  }
                  return {
                    ...base,
                    standings: {
                      ...st,
                      rows: nextRows,
                      matches: nextMatches,
                    },
                  };
                },
                { immediateRemote: true }
              );
              return applied;
            };
            const buildRangeTsv = () => {
              if (!normRange) return '';
              const lines = [];
              for (let r = normRange.rMin; r <= normRange.rMax; r += 1) {
                const visEntry = sheetRows[r];
                if (!visEntry) continue;
                const cols = [];
                for (let c = normRange.cMin; c <= normRange.cMax; c += 1) {
                  cols.push(readCellExportValue(visEntry.row, c));
                }
                lines.push(cols.join('\t'));
              }
              return lines.join('\n');
            };
            const clearSelectedRange = () => {
              if (!normRange) return;
              const rowsN = normRange.rMax - normRange.rMin + 1;
              const colsN = normRange.cMax - normRange.cMin + 1;
              const emptyGrid = Array.from({ length: rowsN }, () => Array(colsN).fill(''));
              const n = applyBatchGridValues(normRange.rMin, normRange.cMin, emptyGrid);
              flashSheetClip(`Kosongkan ${n} sel`);
            };
            const handleSheetsCopy = (e) => {
              if (!isMultiRange || !normRange) return;
              const tsv = buildRangeTsv();
              if (!tsv) return;
              e.preventDefault();
              e.clipboardData?.setData('text/plain', tsv);
              const count = (normRange.rMax - normRange.rMin + 1) * (normRange.cMax - normRange.cMin + 1);
              flashSheetClip(`Disalin ${count} sel (TSV)`);
            };
            const handleSheetsCut = (e) => {
              if (!isMultiRange || !normRange) return;
              const tsv = buildRangeTsv();
              if (!tsv) return;
              e.preventDefault();
              e.clipboardData?.setData('text/plain', tsv);
              clearSelectedRange();
            };
            const handleSheetsPaste = (e) => {
              const rawText = e.clipboardData?.getData('text/plain') || '';
              if (!rawText) return;
              const lines = rawText.replace(/\r/g, '').split('\n');
              while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
              const grid = lines.map((line) => line.split('\t'));
              const isMultiPaste = grid.length > 1 || (grid[0]?.length || 0) > 1;
              if (!isMultiPaste && !isMultiRange) return;
              e.preventDefault();
              const startR = normRange ? normRange.rMin : 0;
              const startC = normRange ? normRange.cMin : isAllMatchesView ? 2 : rankColBase;
              const n = applyBatchGridValues(startR, startC, grid);
              setSheetRange({
                r1: startR,
                c1: startC,
                r2: Math.min(sheetRows.length - 1, startR + grid.length - 1),
                c2: Math.min(maxSheetCol, startC + Math.max(...grid.map((g) => g.length)) - 1),
              });
              flashSheetClip(`Tampal ${n} sel`);
            };
            const focusSheetCell = (rIdx, cIdx) => {
              const el = sheetCellRefs.current.get(`${rIdx}:${cIdx}`);
              if (el && !el.disabled) {
                el.focus();
                return true;
              }
              return false;
            };
            const moveSheetFocus = (fromRow, fromCol, dir) => {
              if (!sheetRows.length) return;
              if (dir === 'up' || dir === 'down') {
                const step = dir === 'up' ? -1 : 1;
                for (let r = fromRow + step; r >= 0 && r < sheetRows.length; r += step) {
                  if (focusSheetCell(r, fromCol)) return;
                }
                return;
              }
              if (dir === 'left' || dir === 'right') {
                const c = fromCol + (dir === 'left' ? -1 : 1);
                if (c >= 0 && c <= maxSheetCol) {
                  focusSheetCell(fromRow, c);
                }
                return;
              }
              if (dir === 'next' || dir === 'prev') {
                const step = dir === 'prev' ? -1 : 1;
                let r = fromRow;
                let c = fromCol + step;
                while (r >= 0 && r < sheetRows.length) {
                  while (c >= 0 && c <= maxSheetCol) {
                    if (focusSheetCell(r, c)) return;
                    c += step;
                  }
                  r += step;
                  c = step > 0 ? 0 : maxSheetCol;
                }
              }
            };
            const maxRankLimit = Math.max(19, allRows.length);

            return (
              <div
                onCopy={handleSheetsCopy}
                onCut={handleSheetsCut}
                onPaste={handleSheetsPaste}
                onKeyDown={(e) => {
                  if (isMultiRange && (e.key === 'Delete' || e.key === 'Backspace')) {
                    e.preventDefault();
                    clearSelectedRange();
                    return;
                  }
                  if (e.key === 'Escape' && isMultiRange) {
                    setSheetRange(null);
                    return;
                  }
                  handleZoomShortcutKeyDown(e, updateSheetsZoom, 1);
                }}
                className="border border-white/[0.06] rounded-[16px] bg-[#101012] overflow-hidden"
              >
                <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 flex-wrap">
                  <span className="truncate">
                    Drag/Shift+Klik · Ctrl+C/X/V/Del
                    {isMultiRange && normRange
                      ? ` · ${normRange.rMax - normRange.rMin + 1}×${normRange.cMax - normRange.cMin + 1} sel`
                      : ''}
                    {sheetClipboardFlash ? ` · ${sheetClipboardFlash}` : ''}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div
                      role="group"
                      aria-label="Zoom jadual Sheets"
                      className="inline-flex items-center rounded-full bg-white/[0.04]"
                    >
                      <button
                        type="button"
                        disabled={sheetsZoom <= 0.35}
                        onClick={() => updateSheetsZoom((prev) => Math.round((prev - 0.1) * 10) / 10)}
                        title="Zoom out Sheets (Ctrl + -)"
                        aria-label="Zoom out Sheets"
                        className="px-1.5 py-0.5 text-[11px] font-bold text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSheetsZoom(1)}
                        title="Set semula zoom ke 100% (Ctrl + 0)"
                        className="px-1 text-[10px] font-mono font-semibold text-[#D7FF00] tabular-nums cursor-pointer"
                      >
                        {Math.round(sheetsZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        disabled={sheetsZoom >= 2.5}
                        onClick={() => updateSheetsZoom((prev) => Math.round((prev + 0.1) * 10) / 10)}
                        title="Zoom in Sheets (Ctrl + +)"
                        aria-label="Zoom in Sheets"
                        className="px-1.5 py-0.5 text-[11px] font-bold text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      >
                        +
                      </button>
                    </div>
                    <div
                      role="group"
                      aria-label="Mod paparan Sheets"
                      className="inline-flex items-center rounded-full bg-white/[0.04] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSheetsViewScope('match')}
                        aria-pressed={!isAllMatchesView}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer whitespace-nowrap ${
                          !isAllMatchesView
                            ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        M{activeMatchIdx + 1}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSheetsViewScope('all')}
                        aria-pressed={isAllMatchesView}
                        title="Papar jadual lengkap semua match (Slot, Nama, Rank, Kill, Merit, Total Kill, Total Placement & Total Pts)"
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer whitespace-nowrap ${
                          isAllMatchesView
                            ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        All ({standingsMatches.length})
                      </button>
                    </div>
                      <button
                        type="button"
                        onClick={() => setShowStandingsFlag((p) => !p)}
                        aria-pressed={showStandingsFlag}
                        title={showStandingsFlag ? 'Sembunyi lajur Flag' : 'Papar lajur Flag'}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                          showStandingsFlag ? 'bg-white/[0.08] text-zinc-200' : 'text-zinc-500 hover:bg-white/[0.06]'
                        }`}
                      >
                        {showStandingsFlag ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                        <span>Flag</span>
                      </button>
                    {canEditTeamLogo && (
                      <button
                        type="button"
                        onClick={() => setShowStandingsLogo((p) => !p)}
                        aria-pressed={showStandingsLogo}
                        title={showStandingsLogo ? 'Sembunyi lajur Logo' : 'Papar lajur Logo'}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                          showStandingsLogo ? 'bg-white/[0.08] text-zinc-200' : 'text-zinc-500 hover:bg-white/[0.06]'
                        }`}
                      >
                        {showStandingsLogo ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                        <span>Logo</span>
                      </button>
                    )}
                      <button
                        type="button"
                        onClick={() => setShowStandingsIgn((p) => !p)}
                        aria-pressed={showStandingsIgn}
                        title={showStandingsIgn ? 'Sembunyi lajur IGN' : 'Papar lajur IGN'}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                          showStandingsIgn ? 'bg-white/[0.08] text-zinc-200' : 'text-zinc-500 hover:bg-white/[0.06]'
                        }`}
                      >
                        {showStandingsIgn ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                        <span>IGN</span>
                      </button>
                    {canEditTeamLogo && (
                      <button
                        type="button"
                        onClick={toggleAutoCutLogoBg}
                        aria-pressed={autoCutLogoBg}
                        title="Buang latar belakang solid (putih/hitam/warna) secara automatik apabila seret atau muat naik logo dari File Manager, Discord atau WhatsApp"
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                          autoCutLogoBg
                            ? 'bg-[#D7FF00]/15 text-[#D7FF00]'
                            : 'hover:bg-white/[0.06] text-zinc-400'
                        }`}
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>Auto BG {autoCutLogoBg ? 'ON' : 'OFF'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openPlayerCutoutForTop1}
                      title="Muat naik, potong latar (Auto + AI fallback) & susun 4 foto player untuk Hero Banner Top 1"
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-400/25"
                    >
                      <ImagePlus className="w-2.5 h-2.5" />
                      <span>Foto Top 1</span>
                    </button>
                    {showStatusControl && (
                      <button
                        type="button"
                        onClick={resetStandingsAliveStatus}
                        title="Reset semua status IN/OUT kembali ke Alive (IN) tanpa membuang nama team atau markah"
                        className="px-2 py-0.5 rounded-full hover:bg-emerald-500/15 text-emerald-400 text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Alive</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetFullStandingsSheets}
                      title="Reset semua data Sheets (Tag, Logo, Nama Team, IGN, Rank, Kill, Merit, Status, WWCD, Pts & Aksi)"
                      className="px-2 py-0.5 rounded-full hover:bg-rose-500/15 text-rose-400 text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
                {/* PC Top Pan Slide Bars (thin scrollbar-style sliders, never collide with labels) */}
                <div className="hidden md:flex items-center gap-4 px-3 py-1.5 border-b border-white/[0.06] text-[10px] font-mono text-zinc-500">
                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0 whitespace-nowrap">
                      X
                    </span>
                    <button
                      type="button"
                      disabled={sheetsPan.maxX <= 0 || sheetsPan.x <= 0}
                      onClick={() => handleSheetsPanChange('x', sheetsPan.x - 140)}
                      aria-label="Gerak Sheets ke kiri"
                      title="Gerak ke kiri"
                      className="w-5 h-5 rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, sheetsPan.maxX)}
                      value={sheetsPan.maxX > 0 ? Math.min(sheetsPan.x, sheetsPan.maxX) : 0}
                      disabled={sheetsPan.maxX <= 0}
                      aria-label="Slide bar gerak kiri dan kanan Sheets"
                      onChange={(e) => handleSheetsPanChange('x', Number(e.target.value))}
                      className="um-pan-slider flex-1 min-w-0 disabled:opacity-35 disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      disabled={sheetsPan.maxX <= 0 || sheetsPan.x >= sheetsPan.maxX}
                      onClick={() => handleSheetsPanChange('x', sheetsPan.x + 140)}
                      aria-label="Gerak Sheets ke kanan"
                      title="Gerak ke kanan"
                      className="w-5 h-5 rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0 whitespace-nowrap">
                      Y
                    </span>
                    <button
                      type="button"
                      disabled={sheetsPan.maxY <= 0 || sheetsPan.y <= 0}
                      onClick={() => handleSheetsPanChange('y', sheetsPan.y - 110)}
                      aria-label="Gerak Sheets ke atas"
                      title="Gerak ke atas"
                      className="w-5 h-5 rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, sheetsPan.maxY)}
                      value={sheetsPan.maxY > 0 ? Math.min(sheetsPan.y, sheetsPan.maxY) : 0}
                      disabled={sheetsPan.maxY <= 0}
                      aria-label="Slide bar gerak atas dan bawah Sheets"
                      onChange={(e) => handleSheetsPanChange('y', Number(e.target.value))}
                      className="um-pan-slider flex-1 min-w-0 disabled:opacity-35 disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      disabled={sheetsPan.maxY <= 0 || sheetsPan.y >= sheetsPan.maxY}
                      onClick={() => handleSheetsPanChange('y', sheetsPan.y + 110)}
                      aria-label="Gerak Sheets ke bawah"
                      title="Gerak ke bawah"
                      className="w-5 h-5 rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div
                  ref={sheetsScrollContainerRef}
                  onScroll={syncSheetsPanMetrics}
                  style={{ touchAction: 'pan-x pan-y' }}
                  className="overflow-auto h-[68vh] sm:h-[72vh] bg-[#050507] p-2 sm:p-3 [&_input]:[touch-action:pan-x_pan-y]"
                >
                  <div ref={sheetsSizerRef} className="mx-auto relative shrink-0">
                    <div
                      ref={sheetsTableRef}
                      style={{
                        transform: `scale(${sheetsZoom})`,
                        transformOrigin: '0 0',
                        touchAction: 'pan-x pan-y',
                      }}
                      className="w-max bg-[#0B0B0F] border border-white/[0.14] shadow-xl"
                    >
                      <table
                        style={{ touchAction: 'pan-x pan-y' }}
                        className="min-w-[540px] border-collapse text-xs font-mono"
                      >
                      {isAllMatchesView ? (
                        <>
                          <thead>
                            <tr className="bg-[#15151C] text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-300 border-b border-white/[0.10]">
                              <th rowSpan={2} className="w-9 py-1.5 px-1.5 text-center border-r border-white/[0.08] bg-[#15151C]">
                                Slot
                              </th>
                              <th rowSpan={2} className="w-8 py-1.5 px-1 text-center border-r border-white/[0.08] bg-[#15151C]" title="On / Off (Hide) team dari Side Ranking & Overlay">
                                <Eye className="w-3.5 h-3.5 mx-auto text-zinc-400" />
                              </th>
                              <th rowSpan={2} className="w-[62px] py-1.5 px-1.5 text-center border-r border-white/[0.08]">
                                Tag
                              </th>
                              <th rowSpan={2} className="min-w-[160px] py-1.5 px-2 text-left border-r border-white/[0.12]">
                                Team Name
                              </th>
                              {standingsMatches.map((m, mIdx) => {
                                const isActiveM = mIdx === activeMatchIdx;
                                const mapLabel = String(m?.map || 'Erangel').slice(0, 4).toUpperCase();
                                return (
                                  <th
                                    key={m.id || `hdr-m-${mIdx}`}
                                    colSpan={2}
                                    className={`py-1 px-1.5 text-center border-b border-r border-white/[0.12] ${
                                      isActiveM
                                        ? 'bg-emerald-950/70 text-[#D7FF00]'
                                        : 'bg-[#171720] text-zinc-300'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => selectStandingsMatch(mIdx)}
                                      title={`Pilih Match ${mIdx + 1} (${m?.map || 'Erangel'})`}
                                      className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                                    >
                                      <span>M{mIdx + 1} · {mapLabel}</span>
                                    </button>
                                  </th>
                                );
                              })}
                              <th rowSpan={2} className="w-[58px] py-1.5 px-1.5 text-center bg-[#181822] text-zinc-200 border-r border-white/[0.08]">
                                Merit
                              </th>
                              <th rowSpan={2} className="w-[62px] py-1.5 px-1.5 text-center bg-[#181822] text-sky-300 border-r border-white/[0.08]">
                                Total Kill
                              </th>
                              <th rowSpan={2} className="w-[68px] py-1.5 px-1.5 text-center bg-[#181822] text-emerald-300 border-r border-white/[0.08]">
                                Total Place
                              </th>
                              <th rowSpan={2} className="w-[64px] py-1.5 px-1.5 text-center bg-[#1C1E14] text-[#D7FF00]">
                                Total Pts
                              </th>
                            </tr>
                            <tr className="bg-[#181820] text-[10px] font-sans font-bold uppercase tracking-wider border-b border-white/[0.12]">
                              {standingsMatches.map((m, mIdx) => {
                                const isActiveM = mIdx === activeMatchIdx;
                                return (
                                  <React.Fragment key={m.id || `sub-m-${mIdx}`}>
                                    <th
                                      className={`w-[44px] py-1 px-1 text-center border-r border-white/[0.07] ${
                                        isActiveM ? 'bg-[#D7FF00]/15 text-[#D7FF00]' : 'text-zinc-300'
                                      }`}
                                    >
                                      Rank
                                    </th>
                                    <th
                                      className={`w-[44px] py-1 px-1 text-center border-r border-white/[0.12] ${
                                        isActiveM ? 'bg-[#D7FF00]/15 text-[#D7FF00]' : 'text-zinc-300'
                                      }`}
                                    >
                                      Kill
                                    </th>
                                  </React.Fragment>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody>
                            {sheetRows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={8 + standingsMatches.length * 2}
                                  className="py-8 px-4 text-center font-sans text-xs text-zinc-400"
                                >
                                  Tiada team padan dengan &ldquo;{standingsSearch}&rdquo;.
                                </td>
                              </tr>
                            ) : (
                              sheetRows.map(({ row, slotNum, rowIdx }) => {
                                const isEliminated = Boolean(row.eliminated);
                                const isHidden = Boolean(row.hidden);
                                const isLocked = Boolean(row.locked);
                                const isDisq = Boolean(row.disqualified);
                                let totalKillsAll = 0;
                                let totalPlaceAll = 0;
                                let totalMeritAll = 0;
                                const meritDetails = [];
                                for (let mIdx = 0; mIdx < standingsMatches.length; mIdx++) {
                                  const sc =
                                    mIdx === activeMatchIdx
                                      ? {
                                          rank: row.rank ?? '',
                                          kills: row.kills ?? 0,
                                          bonusPts: row.bonusPts ?? 0,
                                        }
                                      : standingsMatches[mIdx]?.scores?.[row.id] || {
                                          rank: '',
                                          kills: 0,
                                          bonusPts: 0,
                                        };
                                  const mRank =
                                    sc.rank === '' || sc.rank === null || sc.rank === undefined
                                      ? 0
                                      : Number(sc.rank);
                                  const mKills = Math.max(0, Number(sc.kills) || 0);
                                  const mMerit = Number(sc.bonusPts) || 0;
                                  totalKillsAll += mKills;
                                  totalPlaceAll += getPlacementPoints(mRank);
                                  totalMeritAll += mMerit;
                                  if (mMerit !== 0) {
                                    meritDetails.push(`M${mIdx + 1}: ${mMerit > 0 ? `+${mMerit}` : mMerit}`);
                                  }
                                }
                                const totalPtsAll = isDisq
                                  ? 0
                                  : totalPlaceAll + totalKillsAll + totalMeritAll;
                                const liveRank = liveRankById.get(row.id) || slotNum;

                                return (
                                  <tr
                                    key={row.id}
                                    className={`border-b border-white/[0.07] transition-colors ${
                                      isHidden
                                        ? 'bg-zinc-900/40 opacity-55'
                                        : isEliminated
                                        ? 'bg-rose-950/15'
                                        : rowIdx % 2 === 1
                                        ? 'bg-white/[0.015]'
                                        : 'bg-[#0B0B0F]'
                                    }`}
                                  >
                                    <td
                                      title={`Slot #${slotNum} • Live #${liveRank}`}
                                      className="py-0 px-1.5 text-center text-[11px] font-bold text-zinc-400 tabular-nums border-r border-white/[0.07] bg-[#101016]"
                                    >
                                      {String(slotNum).padStart(2, '0')}
                                    </td>
                                    <td className="p-0 border-r border-white/[0.07] bg-[#101016]">
                                      <div className="flex items-center justify-center h-8">
                                        {renderEyeToggle(row, slotNum, { isHidden, isLocked })}
                                      </div>
                                    </td>
                                    <td className="p-0 border-r border-white/[0.07]">
                                      <SheetCellInput
                                        cellRef={(el) => {
                                          if (el) sheetCellRefs.current.set(`${rowIdx}:0`, el);
                                          else sheetCellRefs.current.delete(`${rowIdx}:0`);
                                        }}
                                        kind="tag"
                                        disabled={isLocked}
                                        maxLength={12}
                                        value={row.teamTag || ''}
                                        placeholder="TAG"
                                        aria-label={`Tag slot ${slotNum}`}
                                        selected={isCellSelected(rowIdx, 0)}
                                        onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, 0)}
                                        onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, 0)}
                                        onCommit={(val) =>
                                          updateStandingsRow(row.id, { teamTag: val }, { immediateRemote: false })
                                        }
                                        onNavigate={(dir) => moveSheetFocus(rowIdx, 0, dir)}
                                        className={`w-full h-8 px-1 bg-transparent text-center text-[11px] font-bold uppercase focus:outline-none focus:bg-[#D7FF00]/10 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50 ${
                                          isEliminated ? 'text-zinc-400 line-through' : 'text-[#D7FF00]'
                                        }`}
                                      />
                                    </td>
                                    <td className="p-0 border-r border-white/[0.12] font-sans">
                                      <SheetCellInput
                                        cellRef={(el) => {
                                          if (el) sheetCellRefs.current.set(`${rowIdx}:1`, el);
                                          else sheetCellRefs.current.delete(`${rowIdx}:1`);
                                        }}
                                        kind="upperText"
                                        disabled={isLocked}
                                        maxLength={32}
                                        value={row.teamName || ''}
                                        placeholder={`Team ${slotNum}`}
                                        aria-label={`Nama team slot ${slotNum}`}
                                        selected={isCellSelected(rowIdx, 1)}
                                        onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, 1)}
                                        onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, 1)}
                                        onCommit={(val) =>
                                          updateStandingsRow(row.id, { teamName: val }, { immediateRemote: false })
                                        }
                                        onNavigate={(dir) => moveSheetFocus(rowIdx, 1, dir)}
                                        className={`w-full h-8 px-2 bg-transparent text-xs font-semibold uppercase focus:outline-none focus:bg-[#D7FF00]/10 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50 ${
                                          isEliminated ? 'text-zinc-400 line-through' : 'text-white'
                                        }`}
                                      />
                                    </td>
                                    {standingsMatches.map((m, mIdx) => {
                                      const sc =
                                        mIdx === activeMatchIdx
                                          ? { rank: row.rank ?? '', kills: row.kills ?? '' }
                                          : m?.scores?.[row.id] || { rank: '', kills: '' };
                                      const rCol = 2 + mIdx * 2;
                                      const kCol = rCol + 1;
                                      const isActiveM = mIdx === activeMatchIdx;
                                      const mRankNum =
                                        sc.rank === '' || sc.rank === null || sc.rank === undefined
                                          ? 0
                                          : Number(sc.rank);
                                      const takenInMatch = new Set();
                                      for (const other of allRows) {
                                        if (!other?.id || other.id === row.id || other.hidden) continue;
                                        const otherRank =
                                          mIdx === activeMatchIdx
                                            ? other.rank
                                            : m?.scores?.[other.id]?.rank;
                                        const rn = Number(otherRank);
                                        if (Number.isFinite(rn) && rn >= 1) takenInMatch.add(rn);
                                      }
                                      return (
                                        <React.Fragment key={m.id || `cell-m-${mIdx}-${row.id}`}>
                                          <td
                                            className={`p-0 border-r border-white/[0.07] ${
                                              mRankNum === 1
                                                ? 'bg-[#D7FF00]/12'
                                                : isActiveM
                                                ? 'bg-emerald-950/20'
                                                : 'bg-white/[0.015]'
                                            }`}
                                          >
                                            <SheetCellInput
                                              cellRef={(el) => {
                                                if (el) sheetCellRefs.current.set(`${rowIdx}:${rCol}`, el);
                                                else sheetCellRefs.current.delete(`${rowIdx}:${rCol}`);
                                              }}
                                              kind="rank"
                                              maxRank={maxRankLimit}
                                              takenValues={takenInMatch}
                                              disabled={isLocked}
                                              value={sc.rank ?? ''}
                                              placeholder=""
                                              aria-label={`Rank M${mIdx + 1} ${row.teamName || `Slot ${slotNum}`}`}
                                              selected={isCellSelected(rowIdx, rCol)}
                                              onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, rCol)}
                                              onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, rCol)}
                                              onCommit={(val) =>
                                                updateStandingsMatchScore(mIdx, row.id, { rank: val })
                                              }
                                              onNavigate={(dir) => moveSheetFocus(rowIdx, rCol, dir)}
                                              className={`w-full h-8 px-1 bg-transparent text-center text-xs font-bold tabular-nums placeholder:text-zinc-600 focus:outline-none focus:bg-[#D7FF00]/15 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50 ${
                                                mRankNum === 1 ? 'text-[#D7FF00]' : 'text-white'
                                              }`}
                                            />
                                          </td>
                                          <td
                                            className={`p-0 border-r border-white/[0.12] ${
                                              isActiveM ? 'bg-emerald-950/20' : 'bg-white/[0.015]'
                                            }`}
                                          >
                                            <SheetCellInput
                                              cellRef={(el) => {
                                                if (el) sheetCellRefs.current.set(`${rowIdx}:${kCol}`, el);
                                                else sheetCellRefs.current.delete(`${rowIdx}:${kCol}`);
                                              }}
                                              kind="kills"
                                              disabled={isLocked}
                                              value={
                                                sc.kills === '' || sc.kills === null || sc.kills === undefined
                                                  ? ''
                                                  : (sc.rank === '' || sc.rank == null) && Number(sc.kills) === 0 && !sc.killsSet
                                                  ? ''
                                                  : Math.max(0, Number(sc.kills) || 0)
                                              }
                                              placeholder=""
                                              aria-label={`Kill M${mIdx + 1} ${row.teamName || `Slot ${slotNum}`}`}
                                              selected={isCellSelected(rowIdx, kCol)}
                                              onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, kCol)}
                                              onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, kCol)}
                                              onCommit={(val) =>
                                                updateStandingsMatchScore(mIdx, row.id, { kills: val })
                                              }
                                              onNavigate={(dir) => moveSheetFocus(rowIdx, kCol, dir)}
                                              className="w-full h-8 px-1 bg-transparent text-center text-xs font-bold tabular-nums text-white focus:outline-none focus:bg-[#D7FF00]/15 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50"
                                            />
                                          </td>
                                        </React.Fragment>
                                      );
                                    })}
                                    <td
                                      title={
                                        meritDetails.length > 0
                                          ? `Pecahan Merit: ${meritDetails.join(', ')}`
                                          : 'Jumlah Merit semua match'
                                      }
                                      className={`py-1 px-1.5 text-center text-xs font-bold tabular-nums border-r border-white/[0.08] bg-[#101118] ${
                                        totalMeritAll < 0
                                          ? 'text-rose-400'
                                          : totalMeritAll > 0
                                          ? 'text-emerald-400'
                                          : 'text-zinc-400'
                                      }`}
                                    >
                                      {totalMeritAll > 0 ? `+${totalMeritAll}` : totalMeritAll}
                                    </td>
                                    <td className="py-1 px-1.5 text-center text-xs font-bold tabular-nums text-sky-300 border-r border-white/[0.08] bg-[#101118]">
                                      {isDisq ? 0 : totalKillsAll}
                                    </td>
                                    <td className="py-1 px-1.5 text-center text-xs font-bold tabular-nums text-emerald-300 border-r border-white/[0.08] bg-[#101118]">
                                      {isDisq ? 0 : totalPlaceAll}
                                    </td>
                                    <td className="py-1 px-1.5 text-center bg-[#14160F]">
                                      {isDisq ? (
                                        <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/45 text-rose-300 font-black tabular-nums text-[10px] tracking-wider select-none">
                                          DISQ
                                        </span>
                                      ) : (
                                        <span className="font-black tabular-nums text-sm text-[#D7FF00]">
                                          {totalPtsAll}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </>
                      ) : (
                        <>
                      <thead>
                        <tr className="bg-[#15151C] text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-300 border-b border-white/[0.10]">
                          <th rowSpan={2} className="w-8 py-1.5 px-1.5 text-center border-r border-white/[0.08] bg-[#15151C]">
                            #
                          </th>
                          <th rowSpan={2} className="w-8 py-1.5 px-1 text-center border-r border-white/[0.08] bg-[#15151C]" title="On / Off (Hide) team dari Side Ranking & Overlay">
                            <Eye className="w-3.5 h-3.5 mx-auto text-zinc-400" />
                          </th>
                        <th rowSpan={2} className="w-[68px] py-1.5 px-1.5 text-center border-r border-white/[0.08]">
                          Tag
                        </th>
                        {canEditTeamLogo && showStandingsLogo && (
                          <th rowSpan={2} className="w-9 py-1.5 px-1 text-center border-r border-white/[0.08]">
                            Logo
                          </th>
                        )}
                        {showStandingsFlag && (
                          <th rowSpan={2} className="w-[88px] py-1.5 px-1 text-center border-r border-white/[0.08]">
                            Flag
                          </th>
                        )}
                        <th rowSpan={2} className="min-w-[155px] py-1.5 px-2 text-left border-r border-white/[0.08]">
                          Name Team
                        </th>
                        {showStandingsIgn && (
                          <th rowSpan={2} className="min-w-[150px] py-1.5 px-2 text-left border-r border-white/[0.08]">
                            IGN Player
                          </th>
                        )}
                        <th colSpan={3} className="py-1 px-2 text-center bg-emerald-950/60 text-emerald-300 border-b border-r border-white/[0.10]">
                          MATCH {activeMatchIdx + 1}
                        </th>
                        {showStatusControl && (
                          <th rowSpan={2} className="w-[54px] py-1.5 px-1 text-center border-r border-white/[0.08]">
                            Status
                          </th>
                        )}
                        {showWwcdControl && (
                          <th rowSpan={2} className="w-[62px] py-1.5 px-1 text-center border-r border-white/[0.08]">
                            WWCD
                          </th>
                        )}
                        <th rowSpan={2} className="w-[50px] py-1.5 px-1.5 text-center text-[#D7FF00] border-r border-white/[0.08]">
                          PTS
                        </th>
                        <th rowSpan={2} className="w-[92px] py-1.5 px-1 text-center">
                          Aksi
                        </th>
                      </tr>
                      <tr className="bg-[#181820] text-[10px] font-sans font-bold uppercase tracking-wider border-b border-white/[0.12]">
                        <th className="w-[56px] py-1 px-1 text-center bg-[#D7FF00]/15 text-[#D7FF00] border-r border-white/[0.08]">
                          Rank
                        </th>
                        <th className="w-[56px] py-1 px-1 text-center bg-[#D7FF00]/15 text-[#D7FF00] border-r border-white/[0.10]">
                          Kill
                        </th>
                        <th className="w-[56px] py-1 px-1 text-center bg-white/[0.04] text-zinc-200 border-r border-white/[0.10]">
                          Merit
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheetRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={10 + (showStandingsFlag ? 1 : 0) + (canEditTeamLogo && showStandingsLogo ? 1 : 0) + (showStandingsIgn ? 1 : 0) + (showStatusControl ? 1 : 0) + (showWwcdControl ? 1 : 0)}
                            className="py-8 px-4 text-center font-sans text-xs text-zinc-400"
                          >
                            Tiada team padan dengan &ldquo;{standingsSearch}&rdquo;.
                          </td>
                        </tr>
                      ) : (
                        sheetRows.map(({ row, slotNum, rowIdx }) => {
                          const rankNum = row.rank === '' || row.rank === null ? 0 : Number(row.rank);
                          const placePts = getPlacementPoints(rankNum);
                          const kills = Math.max(0, Number(row.kills) || 0);
                          const bonusPts = Number(row.bonusPts) || 0;
                          const total = placePts + kills + bonusPts;
                          const overallTotal = overallTotalById.get(row.id) ?? total;
                          const carryPts = overallTotal - total;
                          const liveRank = liveRankById.get(row.id) || slotNum;
                          const isWWCD = rankNum === 1;
                          const isEliminated = Boolean(row.eliminated);
                          const isHidden = Boolean(row.hidden);
                          const isLocked = Boolean(row.locked);
                          const rankColIdx = showStandingsIgn ? 3 : 2;
                          const killsColIdx = rankColIdx + 1;
                          const meritColIdx = rankColIdx + 2;

                          return (
                            <tr
                              key={row.id}
                              data-sheet-logo-row-id={row.id}
                              data-sheet-logo-slot={slotNum}
                              onDragEnter={(e) => {
                                if (!canEditTeamLogo || isLocked || !isImageDragEvent(e)) return;
                                e.preventDefault();
                                if (dragOverLogoRowId !== row.id) setDragOverLogoRowId(row.id);
                              }}
                              onDragOver={(e) => {
                                if (!canEditTeamLogo || isLocked || !isImageDragEvent(e)) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'copy';
                                if (dragOverLogoRowId !== row.id) setDragOverLogoRowId(row.id);
                              }}
                              onDragLeave={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget)) {
                                  setDragOverLogoRowId((cur) => (cur === row.id ? null : cur));
                                }
                              }}
                              onDrop={(e) => {
                                if (!canEditTeamLogo || isLocked || !isImageDragEvent(e)) return;
                                e.preventDefault();
                                handleQuickLogoForRow(row, slotNum, { dataTransfer: e.dataTransfer });
                              }}
                              onPaste={(e) => {
                                if (!canEditTeamLogo || isLocked) return;
                                const items = Array.from(e.clipboardData?.items || []);
                                const imgItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'));
                                const pastedFile = imgItem?.getAsFile?.();
                                if (!pastedFile) return;
                                e.preventDefault();
                                e.stopPropagation();
                                handleQuickLogoForRow(row, slotNum, { file: pastedFile });
                              }}
                              className={`border-b border-white/[0.07] transition-colors ${
                                dragOverLogoRowId === row.id
                                  ? 'bg-[#D7FF00]/[0.12] ring-1 ring-inset ring-[#D7FF00]/70'
                                  : isHidden
                                  ? 'bg-zinc-900/40 opacity-55'
                                  : isEliminated
                                  ? 'bg-rose-950/15 opacity-75'
                                  : isWWCD
                                  ? 'bg-[#D7FF00]/[0.07]'
                                  : rowIdx % 2 === 1
                                  ? 'bg-white/[0.015]'
                                  : 'bg-[#0B0B0F]'
                              }`}
                            >
                              <td
                                title={`Slot #${slotNum} • Live #${liveRank}`}
                                className="py-0 px-1.5 text-center text-[11px] font-bold text-zinc-400 tabular-nums border-r border-white/[0.07] bg-[#101016]"
                              >
                                {String(slotNum).padStart(2, '0')}
                              </td>
                              <td className="p-0 border-r border-white/[0.07] bg-[#101016]">
                                <div className="flex items-center justify-center h-8">
                                  {renderEyeToggle(row, slotNum, { isHidden, isLocked })}
                                </div>
                              </td>
                              <td className="p-0 border-r border-white/[0.07]">
                                <SheetCellInput
                                  cellRef={(el) => {
                                    if (el) sheetCellRefs.current.set(`${rowIdx}:0`, el);
                                    else sheetCellRefs.current.delete(`${rowIdx}:0`);
                                  }}
                                  kind="tag"
                                  disabled={isLocked}
                                  maxLength={12}
                                  value={row.teamTag || ''}
                                  placeholder="TAG"
                                  aria-label={`Tag slot ${slotNum}`}
                                  selected={isCellSelected(rowIdx, 0)}
                                  onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, 0)}
                                  onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, 0)}
                                  onCommit={(val) =>
                                    updateStandingsRow(row.id, { teamTag: val }, { immediateRemote: false })
                                  }
                                  onNavigate={(dir) => moveSheetFocus(rowIdx, 0, dir)}
                                  className={`w-full h-8 px-1.5 bg-transparent text-center text-[11px] font-bold uppercase focus:outline-none focus:bg-[#D7FF00]/10 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50 ${
                                    isEliminated ? 'text-zinc-400 line-through' : 'text-[#D7FF00]'
                                  }`}
                                />
                              </td>
                              {canEditTeamLogo && showStandingsLogo && (
                                <td className="p-0.5 border-r border-white/[0.07] text-center">
                                  <div className="flex justify-center">
                                    {renderTeamLogoBox(row, slotNum, isLocked)}
                                  </div>
                                </td>
                              )}
                              {showStandingsFlag && (
                              <td className="p-0 border-r border-white/[0.07] text-center">
                                {(() => {
                                  const curCode = String(row.countryCode || '').trim().toUpperCase();
                                  const curFlag = String(row.countryFlag || '').trim();
                                  const flagSvgUrl = getCountryFlagDataUrl(curCode, curFlag);
                                  const matchedPreset = COUNTRY_FLAG_PRESETS.find(
                                    (p) => (curCode && p.code === curCode) || (!curCode && curFlag && p.flag === curFlag)
                                  );
                                  const selectVal = matchedPreset
                                    ? matchedPreset.code
                                    : curCode || curFlag
                                    ? '__CUSTOM__'
                                    : '';
                                  return (
                                    <div className="flex items-center justify-center gap-1 px-1 h-8">
                                      {flagSvgUrl ? (
                                        <img
                                          src={flagSvgUrl}
                                          alt={curCode || 'Flag'}
                                          className="w-[18px] h-[12px] rounded-[1px] shrink-0 object-cover border border-white/20"
                                        />
                                      ) : null}
                                      <select
                                        disabled={isLocked}
                                        aria-label={`Pilih negara slot ${slotNum}`}
                                        title={
                                          matchedPreset
                                            ? `${matchedPreset.label} (${matchedPreset.code})`
                                            : curFlag || curCode
                                            ? `${curFlag} ${curCode}`.trim()
                                            : 'Pilih bendera & kod negara'
                                        }
                                        value={selectVal}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          if (!val) {
                                            updateStandingsRow(
                                              row.id,
                                              { countryFlag: '', countryCode: '' },
                                              { immediateRemote: true }
                                            );
                                            return;
                                          }
                                          const preset = COUNTRY_FLAG_PRESETS.find((p) => p.code === val);
                                          if (preset) {
                                            updateStandingsRow(
                                              row.id,
                                              { countryFlag: preset.flag, countryCode: preset.code },
                                              {
                                                immediateRemote: true,
                                                flushNow: true,
                                                extraStandingsPatch: { ingameShowFlag: true },
                                              }
                                            );
                                          }
                                        }}
                                        className="min-w-0 flex-1 h-full bg-transparent text-[10px] font-mono font-bold text-center text-zinc-200 focus:outline-none focus:bg-[#D7FF00]/10 disabled:opacity-50 cursor-pointer"
                                      >
                                        <option value="" className="bg-zinc-950 text-zinc-400">
                                          —
                                        </option>
                                        {selectVal === '__CUSTOM__' && (
                                          <option value="__CUSTOM__" className="bg-zinc-950 text-[#D7FF00]">
                                            {curCode || curFlag}
                                          </option>
                                        )}
                                        {COUNTRY_FLAG_PRESETS.map((p) => (
                                          <option key={p.code} value={p.code} className="bg-zinc-950 text-white">
                                            {`${p.code} · ${p.label}`}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  );
                                })()}
                              </td>
                              )}
                              <td className="p-0 border-r border-white/[0.07] font-sans">
                                <SheetCellInput
                                  cellRef={(el) => {
                                    if (el) sheetCellRefs.current.set(`${rowIdx}:1`, el);
                                    else sheetCellRefs.current.delete(`${rowIdx}:1`);
                                  }}
                                  kind="upperText"
                                  disabled={isLocked}
                                  maxLength={32}
                                  value={row.teamName || ''}
                                  placeholder={`Team ${slotNum}`}
                                  aria-label={`Nama team slot ${slotNum}`}
                                  selected={isCellSelected(rowIdx, 1)}
                                  onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, 1)}
                                  onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, 1)}
                                  onCommit={(val) =>
                                    updateStandingsRow(row.id, { teamName: val }, { immediateRemote: false })
                                  }
                                  onNavigate={(dir) => moveSheetFocus(rowIdx, 1, dir)}
                                  className={`w-full h-8 px-2 bg-transparent text-xs font-semibold uppercase focus:outline-none focus:bg-[#D7FF00]/10 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50 ${
                                    isEliminated ? 'text-zinc-400 line-through' : 'text-white'
                                  }`}
                                />
                              </td>
                              {showStandingsIgn && (
                                <td className="p-0 border-r border-white/[0.07]">
                                  <SheetCellInput
                                    cellRef={(el) => {
                                      if (el) sheetCellRefs.current.set(`${rowIdx}:2`, el);
                                      else sheetCellRefs.current.delete(`${rowIdx}:2`);
                                    }}
                                    kind="text"
                                    disabled={isLocked}
                                    maxLength={160}
                                    value={row.players || ''}
                                    placeholder="player1, player2..."
                                    aria-label={`IGN slot ${slotNum}`}
                                    selected={isCellSelected(rowIdx, 2)}
                                    onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, 2)}
                                    onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, 2)}
                                    onCommit={(val) =>
                                      updateStandingsRow(row.id, { players: val }, { immediateRemote: false })
                                    }
                                    onNavigate={(dir) => moveSheetFocus(rowIdx, 2, dir)}
                                    className="w-full h-8 px-2 bg-transparent text-[11px] text-zinc-300 focus:text-white focus:outline-none focus:bg-[#D7FF00]/10 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50"
                                  />
                                </td>
                              )}
                              <td className="p-0 border-r border-white/[0.07] bg-white/[0.02]">
                                {(() => {
                                  const takenForOther = new Set();
                                  for (const [rn, holder] of rankOwnerByNum.entries()) {
                                    if (holder.id !== row.id) takenForOther.add(rn);
                                  }
                                  return (
                                    <SheetCellInput
                                      cellRef={(el) => {
                                        if (el) sheetCellRefs.current.set(`${rowIdx}:${rankColIdx}`, el);
                                        else sheetCellRefs.current.delete(`${rowIdx}:${rankColIdx}`);
                                      }}
                                      kind="rank"
                                      maxRank={maxRankLimit}
                                      takenValues={takenForOther}
                                      disabled={isLocked}
                                      value={row.rank ?? ''}
                                      placeholder=""
                                      aria-label={`Rank Match ${activeMatchIdx + 1} ${row.teamName}`}
                                      selected={isCellSelected(rowIdx, rankColIdx)}
                                      onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, rankColIdx)}
                                      onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, rankColIdx)}
                                      onCommit={(val) => updateStandingsRow(row.id, { rank: val })}
                                      onNavigate={(dir) => moveSheetFocus(rowIdx, rankColIdx, dir)}
                                      className="w-full h-8 px-1 bg-transparent text-center text-xs font-bold tabular-nums text-white placeholder:text-zinc-600 focus:outline-none focus:bg-[#D7FF00]/15 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50"
                                    />
                                  );
                                })()}
                              </td>
                              <td className="p-0 border-r border-white/[0.09] bg-white/[0.02]">
                                <SheetCellInput
                                  cellRef={(el) => {
                                    if (el) sheetCellRefs.current.set(`${rowIdx}:${killsColIdx}`, el);
                                    else sheetCellRefs.current.delete(`${rowIdx}:${killsColIdx}`);
                                  }}
                                  kind="kills"
                                  disabled={isLocked}
                                  value={
                                    row.kills === '' || row.kills === null || row.kills === undefined
                                      ? ''
                                      : (row.rank === '' || row.rank == null) && Number(row.kills) === 0 && !row.killsSet
                                      ? ''
                                      : kills
                                  }
                                  placeholder=""
                                  aria-label={`Kill Match ${activeMatchIdx + 1} ${row.teamName}`}
                                  selected={isCellSelected(rowIdx, killsColIdx)}
                                  onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, killsColIdx)}
                                  onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, killsColIdx)}
                                  onCommit={(val) => updateStandingsRow(row.id, { kills: val })}
                                  onNavigate={(dir) => moveSheetFocus(rowIdx, killsColIdx, dir)}
                                  className="w-full h-8 px-1 bg-transparent text-center text-xs font-bold tabular-nums text-white focus:outline-none focus:bg-[#D7FF00]/15 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50"
                                />
                              </td>
                              <td className="p-0 border-r border-white/[0.09] bg-white/[0.015]">
                                <SheetCellInput
                                  cellRef={(el) => {
                                    if (el) sheetCellRefs.current.set(`${rowIdx}:${meritColIdx}`, el);
                                    else sheetCellRefs.current.delete(`${rowIdx}:${meritColIdx}`);
                                  }}
                                  kind="signed"
                                  disabled={isLocked}
                                  value={bonusPts}
                                  placeholder=""
                                  aria-label={`Merit Match ${activeMatchIdx + 1} ${row.teamName}`}
                                  selected={isCellSelected(rowIdx, meritColIdx)}
                                  onCellMouseDown={(e) => handleCellMouseDown(e, rowIdx, meritColIdx)}
                                  onCellMouseEnter={(e) => handleCellMouseEnter(e, rowIdx, meritColIdx)}
                                  onCommit={(val) => updateStandingsRow(row.id, { bonusPts: val })}
                                  onNavigate={(dir) => moveSheetFocus(rowIdx, meritColIdx, dir)}
                                  className={`w-full h-8 px-1 bg-transparent text-center text-xs font-bold tabular-nums focus:outline-none focus:bg-[#D7FF00]/15 focus:ring-2 focus:ring-inset focus:ring-[#D7FF00] disabled:opacity-50 ${
                                    bonusPts < 0
                                      ? 'text-rose-400'
                                      : bonusPts > 0
                                      ? 'text-emerald-400'
                                      : 'text-white'
                                  }`}
                                />
                              </td>
                              {showStatusControl && (
                                <td className="p-1 border-r border-white/[0.07] text-center">
                                  {renderStatusButton(row, rankNum, liveRank, isEliminated, isLocked)}
                                </td>
                              )}
                              {showWwcdControl && (
                                <td className="p-1 border-r border-white/[0.07] text-center">
                                  {renderWwcdButton(row, isWWCD, isLocked)}
                                </td>
                              )}
                              <td className="py-1 px-1 text-center border-r border-white/[0.07]">
                                {renderTotalPtsReadonly(row, slotNum, total, carryPts, overallTotal, isEliminated)}
                              </td>
                              <td className="py-1 px-1 text-center">
                                {renderRowActions(row, slotNum, { isHidden, isLocked, showEye: false })}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                        </>
                      )}
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
        <div className="relative rounded-2xl border border-white/[0.06] bg-[#0D0D10] overflow-x-clip">
          {!isAdminLinkMode && standingsScrollUi.overflows && (
            <div className="sticky top-0 z-20 flex items-center gap-1.5 px-2 py-1.5 bg-[#121216]/95 backdrop-blur-sm border-b border-white/[0.08]">
              <button
                type="button"
                onClick={() => jumpStandingsHorizontal('left')}
                disabled={!standingsScrollUi.canLeft}
                aria-label="Skrol jadual ke kiri"
                className="inline-flex items-center gap-0.5 px-2.5 min-h-[36px] rounded-lg bg-[#1C1C22] hover:bg-[#26262F] text-[11px] font-bold text-zinc-200 disabled:opacity-35 transition cursor-pointer disabled:cursor-default shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Kiri</span>
              </button>
              <div
                ref={standingsTopScrollRef}
                onScroll={() => syncStandingsScroll('top')}
                aria-hidden="true"
                title="Seret untuk skrol kiri/kanan"
                className="flex-1 min-w-0 overflow-x-auto studio-h-scroll py-1 cursor-ew-resize"
              >
                <div
                  style={{
                    width: standingsScrollUi.scrollWidth
                      ? `${standingsScrollUi.scrollWidth}px`
                      : '100%',
                    height: '1px',
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => jumpStandingsHorizontal('right')}
                disabled={!standingsScrollUi.canRight}
                aria-label="Skrol jadual ke kanan"
                className="inline-flex items-center gap-0.5 px-2.5 min-h-[36px] rounded-lg bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/35 text-[11px] font-bold text-[#D7FF00] disabled:opacity-35 disabled:bg-[#1C1C22] disabled:border-transparent disabled:text-zinc-400 transition cursor-pointer disabled:cursor-default shrink-0"
              >
                <span>Kanan</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Mobile / Narrow Fit-to-Screen Layout for Link Admin or Studio Right Dock */}
          {(isAdminLinkMode || compactDock) && (
            <div className={compactDock ? '' : 'md:hidden'}>
              <div className="bg-[#16161B] px-3 py-2 border-b border-white/[0.06] flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                <span>Slot • Tag • Nama Team</span>
                <span>Pts • Hide / Lock / Padam</span>
              </div>
              {filteredRows.length === 0 ? (
                <div className="py-8 px-4 text-center font-sans text-xs text-zinc-400">
                  Tiada team padan dengan &ldquo;{standingsSearch}&rdquo;.
                </div>
              ) : (
                <div className="p-2.5 space-y-2.5">
                  {filteredRows.map(({ row, slotNum }) => {
                    const rankNum = row.rank === '' || row.rank === null ? 0 : Number(row.rank);
                    const placePts = getPlacementPoints(rankNum);
                    const kills = Math.max(0, Number(row.kills) || 0);
                    const bonusPts = Number(row.bonusPts) || 0;
                    const total = placePts + kills + bonusPts;
                    const overallTotal = overallTotalById.get(row.id) ?? total;
                    const carryPts = overallTotal - total;
                    const liveRank = liveRankById.get(row.id) || slotNum;
                    const isWWCD = rankNum === 1;
                    const isEliminated = Boolean(row.eliminated);
                    const isHidden = Boolean(row.hidden);
                    const isLocked = Boolean(row.locked);
                    const shouldShowIgnField = showStandingsIgn || Boolean(q && row.players);

                    return (
                      <div
                        key={row.id}
                        className={`rounded-2xl border p-3 space-y-2 transition ${
                          isHidden
                            ? 'bg-[#121216]/70 border-white/[0.05] opacity-60'
                            : isEliminated
                            ? 'bg-rose-950/15 border-rose-500/20 opacity-80'
                            : isWWCD
                            ? 'bg-[#D7FF00]/[0.07] border-[#D7FF00]/30'
                            : 'bg-[#131318] border-white/[0.07]'
                        }`}
                      >
                        {/* Baris 1: Slot • Tag • Carry/Hide | Total Pts • Hide/Lock/Padam */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              title={`Slot #${slotNum} • Ranking Live: #${liveRank}`}
                              className="text-xs font-mono font-bold tabular-nums text-zinc-400 shrink-0"
                            >
                              #{String(slotNum).padStart(2, '0')}
                            </span>
                            <input
                              type="text"
                              disabled={isLocked}
                              value={row.teamTag || ''}
                              maxLength={12}
                              aria-label={`Tag pasukan slot ${slotNum}`}
                              placeholder="TAG"
                              onChange={(e) =>
                                updateStandingsRow(
                                  row.id,
                                  { teamTag: e.target.value.toUpperCase() },
                                  { immediateRemote: false }
                                )
                              }
                              className={`w-[54px] shrink-0 bg-[#1A1A22] border border-white/[0.08] rounded-lg px-1.5 py-1 text-[11px] font-mono font-bold uppercase text-center focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed ${
                                isEliminated ? 'text-zinc-400 line-through' : 'text-[#D7FF00]'
                              }`}
                            />
                            {carryPts !== 0 && (
                              <span
                                title={`Carry-on: ${carryPts} PTS • Match ${activeMatchIdx + 1}: ${
                                  total >= 0 ? `+${total}` : total
                                } PTS`}
                                className="px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[9px] font-mono font-bold text-zinc-300 shrink-0 tabular-nums"
                              >
                                {total === 0 ? `B${carryPts}` : `+${total}`}
                              </span>
                            )}
                            {isHidden && (
                              <span className="px-1.5 py-0.5 rounded-md bg-zinc-800 text-[9px] font-mono uppercase text-zinc-300 shrink-0">
                                Hide
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {row.disqualified ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-500/45 text-[10px] font-black font-mono tracking-wider text-rose-300">
                                DISQ
                              </span>
                            ) : (
                            <div
                              title={`Jumlah PTS dikira automatik (${
                                carryPts ? `Bawa ${carryPts} + ` : ''
                              }Match ${activeMatchIdx + 1}: ${total}) — dikunci`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D7FF00]/10 border border-[#D7FF00]/25"
                            >
                              <span
                                className={`font-black font-mono tabular-nums text-xs ${
                                  isEliminated ? 'text-rose-300/80' : 'text-[#D7FF00]'
                                }`}
                              >
                                {overallTotal}
                              </span>
                              <span className="text-[8px] font-sans font-bold uppercase text-zinc-400">
                                PTS
                              </span>
                            </div>
                            )}
                            <div className="p-0.5 rounded-lg bg-[#0D0D11] border border-white/[0.06]">
                              {renderRowActions(row, slotNum, { isHidden, isLocked })}
                            </div>
                          </div>
                        </div>

                        {/* Baris 2: Nama Penuh Team (Lebar Penuh) */}
                        <div className="flex items-center gap-2">
                          {canEditTeamLogo && renderTeamLogoBox(row, slotNum, isLocked)}
                          <input
                            type="text"
                            list="scrimhub-team-dir-list"
                            disabled={isLocked}
                            value={row.teamName}
                            maxLength={32}
                            aria-label={`Nama penuh pasukan slot ${slotNum}`}
                            placeholder={`Nama Team Slot ${slotNum}...`}
                            onChange={(e) =>
                              updateStandingsRow(
                                row.id,
                                { teamName: e.target.value.toUpperCase() },
                                { immediateRemote: false }
                              )
                            }
                            className={`w-full min-w-0 bg-[#1B1B22] rounded-xl px-3 py-1.5 text-[13px] font-semibold uppercase focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed ${
                              isEliminated ? 'text-zinc-400 line-through' : 'text-white'
                            }`}
                          />
                        </div>

                        {/* Baris 3: IGN Player */}
                        {shouldShowIgnField && (
                          <input
                            type="text"
                            disabled={isLocked}
                            value={row.players || ''}
                            maxLength={160}
                            aria-label={`IGN player slot ${slotNum}`}
                            title="Senarai IGN player bagi pasukan ini (asingkan dengan koma)"
                            placeholder="IGN: player1, player2, player3, player4"
                            onChange={(e) =>
                              updateStandingsRow(
                                row.id,
                                { players: e.target.value },
                                { immediateRemote: false }
                              )
                            }
                            className={`w-full bg-[#0E0E13] border border-white/[0.06] focus:border-[#D7FF00]/50 rounded-xl px-3 py-1.5 text-[11px] font-mono focus:outline-none placeholder:text-zinc-600 disabled:opacity-60 disabled:cursor-not-allowed ${
                              isEliminated
                                ? 'text-zinc-400 line-through'
                                : 'text-zinc-300 focus:text-white'
                            }`}
                          />
                        )}

                        {/* Baris 4: Kawalan Placement & Elims 50/50 Kemas */}
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <div className="bg-[#18181F] border border-white/[0.06] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-400 shrink-0">
                              Place
                            </span>
                            <div className="flex-1 min-w-0">
                              {renderPlacementSelect(row, { compact: true, isLocked })}
                            </div>
                          </div>
                          <div className="bg-[#18181F] border border-white/[0.06] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-400 shrink-0">
                              Elims
                            </span>
                            {renderElimsStepper(row, kills, isLocked)}
                          </div>
                        </div>

                        {/* Baris 5: Merit (Kotak Kosong untuk penalti/bonus seperti -10) */}
                        <div className="bg-[#18181F] border border-white/[0.06] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-400 shrink-0">
                            Merit
                          </span>
                          {renderMeritInput(row, bonusPts, isLocked, true)}
                        </div>

                        {/* Baris 5 (Hanya papar jika Master ON Status / WWCD Admin) */}
                        {(showStatusControl || showWwcdControl) && (
                          <div
                            className={`grid gap-2 ${
                              showStatusControl && showWwcdControl ? 'grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            {showStatusControl && (
                              <div className="bg-[#18181F] border border-white/[0.06] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-400">
                                  Status
                                </span>
                                {renderStatusButton(row, rankNum, liveRank, isEliminated, isLocked)}
                              </div>
                            )}
                            {showWwcdControl && (
                              <div className="bg-[#18181F] border border-white/[0.06] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-zinc-400">
                                  WWCD
                                </span>
                                {renderWwcdButton(row, isWWCD, isLocked)}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className={`relative ${compactDock ? 'hidden' : isAdminLinkMode ? 'hidden md:block' : ''}`}>
            {!isAdminLinkMode && standingsScrollUi.canLeft && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-4 z-10 bg-gradient-to-r from-[#0D0D10]/90 to-transparent"
              />
            )}
            {!isAdminLinkMode && standingsScrollUi.canRight && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-5 z-10 bg-gradient-to-l from-[#0D0D10]/95 to-transparent"
              />
            )}
            <div
              ref={standingsTableScrollRef}
              tabIndex={0}
              role="region"
              aria-label="Jadual Standings Live"
              onScroll={isAdminLinkMode ? undefined : () => syncStandingsScroll('table')}
              className={`${
                isAdminLinkMode ? 'overflow-x-visible' : 'overflow-x-auto studio-h-scroll'
              } touch-pan-x touch-pan-y focus:outline-none focus-visible:ring-1 focus-visible:ring-[#D7FF00]/60`}
            >
              <table
                className={`w-full text-left text-xs ${isAdminLinkMode ? '' : 'min-w-[600px]'}`}
              >
                <thead className="bg-[#16161B] text-zinc-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-2.5 px-1.5 w-9 text-center">Slot</th>
                    <th className={`py-2.5 px-2 ${isAdminLinkMode ? '' : 'min-w-[184px]'}`}>
                      Tag • Full Name{showStandingsIgn ? ' • IGN' : ''}
                    </th>
                    <th className="py-2.5 px-1 w-[62px] text-center">Placement</th>
                    <th className="py-2.5 px-1 w-[92px] text-center">Elims</th>
                    <th className="py-2.5 px-1 w-[58px] text-center">Merit</th>
                    {showStatusControl && (
                      <th className="py-2.5 px-1 w-[52px] text-center">Status</th>
                    )}
                    {showWwcdControl && (
                      <th className="py-2.5 px-1 w-[60px] text-center">WWCD</th>
                    )}
                    <th className="py-2.5 px-1 w-[54px] text-center text-[#D7FF00]">Total Pts</th>
                    <th className="py-2.5 px-1 w-[118px] text-center">Aksi</th>
                  </tr>
                </thead>
              <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={tableColCount}
                      className="py-8 px-4 text-center font-sans text-xs text-zinc-400"
                    >
                      Tiada team padan dengan &ldquo;{standingsSearch}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(({ row, slotNum }) => {
                    const rankNum = row.rank === '' || row.rank === null ? 0 : Number(row.rank);
                    const placePts = getPlacementPoints(rankNum);
                    const kills = Math.max(0, Number(row.kills) || 0);
                    const bonusPts = Number(row.bonusPts) || 0;
                    const total = placePts + kills + bonusPts;
                    const overallTotal = overallTotalById.get(row.id) ?? total;
                    const carryPts = overallTotal - total;
                    const liveRank = liveRankById.get(row.id) || slotNum;
                    const isWWCD = rankNum === 1;
                    const isEliminated = Boolean(row.eliminated);
                    const isHidden = Boolean(row.hidden);
                    const isLocked = Boolean(row.locked);
                    const shouldShowIgnField = showStandingsIgn || Boolean(q && row.players);

                    return (
                      <tr
                        key={row.id}
                        className={`transition ${
                          isHidden
                            ? 'bg-zinc-900/40 opacity-55'
                            : isEliminated
                            ? 'bg-rose-950/15 opacity-75'
                            : isWWCD
                            ? 'bg-[#D7FF00]/[0.06] hover:bg-[#D7FF00]/[0.1]'
                            : 'hover:bg-zinc-800/40'
                        }`}
                      >
                        {/* Slot # */}
                        <td
                          title={`Slot #${slotNum} • Ranking Live: #${liveRank}`}
                          className={`py-2 px-1.5 text-center text-zinc-500 font-bold tabular-nums ${
                            shouldShowIgnField ? 'align-top pt-3.5' : ''
                          }`}
                        >
                          #{String(slotNum).padStart(2, '0')}
                        </td>

                        {/* Team Name + Logo Picker + Player IGN */}
                        <td className="py-2 px-2 font-sans">
                          {renderTeamInputs(row, slotNum, {
                            isEliminated,
                            isLocked,
                            shouldShowIgnField,
                            total,
                            carryPts,
                          })}
                        </td>

                        {/* Placement Dropdown */}
                        <td className="py-2 px-1 text-center">
                          {renderPlacementSelect(row, { isLocked })}
                        </td>

                        {/* Elims Stepper */}
                        <td className="py-2 px-1 text-center">
                          {renderElimsStepper(row, kills, isLocked)}
                        </td>

                        {/* Merit (Empty Signed Input Box for penalties/bonuses like -10) */}
                        <td className="py-2 px-1 text-center">
                          {renderMeritInput(row, bonusPts, isLocked)}
                        </td>

                        {/* IN / OUT Status Toggle */}
                        {showStatusControl && (
                          <td className="py-2 px-1 text-center font-sans">
                            {renderStatusButton(row, rankNum, liveRank, isEliminated, isLocked)}
                          </td>
                        )}

                        {/* WWCD Button */}
                        {showWwcdControl && (
                          <td className="py-2 px-1 text-center font-sans">
                            {renderWwcdButton(row, isWWCD, isLocked)}
                          </td>
                        )}

                        {/* Total Pts (Locked Auto-Calculated) */}
                        <td className="py-2 px-1 text-center">
                          {renderTotalPtsReadonly(
                            row,
                            slotNum,
                            total,
                            carryPts,
                            overallTotal,
                            isEliminated
                          )}
                        </td>

                        {/* Row Actions: Hide / Lock / Delete */}
                        <td className="py-2 px-1 text-center">
                          {renderRowActions(row, slotNum, { isHidden, isLocked })}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </div>
        </div>
        )}

        {/* PMGC Standard Scoring Micro Note */}
        <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono px-1">
          <span>PMGC: WWCD=10pts • Elim=1pt</span>
          <span>Live OBS • Status IN (Hijau) / OUT (Merah)</span>
        </div>

        {canEditTeamLogo && logoQuickStatus && !logoUploadError && (
          <div
            role="status"
            className="px-3 py-1.5 rounded-xl bg-[#D7FF00]/12 border border-[#D7FF00]/35 text-xs text-[#D7FF00] font-medium flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{logoQuickStatus}</span>
            </span>
            <button
              type="button"
              onClick={() => setLogoQuickStatus('')}
              className="text-[#D7FF00]/80 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {canEditTeamLogo && logoUploadError && (
          <div
            role="alert"
            className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-2"
          >
            <span>{logoUploadError}</span>
            <button
              type="button"
              onClick={() => setLogoUploadError('')}
              className="text-rose-200 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {canEditTeamLogo && (
          <input
            ref={teamLogoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            hidden
            onChange={handleTeamLogoFileSelected}
          />
        )}
          </>
        )}
      </div>
    );
  };

  const importWaModal = isImportWaModalOpen ? (
    <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <div
        className="fixed inset-0"
        onClick={() => setIsImportWaModalOpen(false)}
      />
      <div className="relative w-full max-w-lg rounded-3xl bg-[#111115] border border-white/[0.12] p-5 sm:p-6 space-y-4 z-10 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-black flex items-center justify-center font-black shadow-sm shrink-0">
              <Copy className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                Import Pasukan (WhatsApp / Teks)
              </h3>
              <p className="text-[11px] text-zinc-400">
                Paste list team dari WhatsApp atau Discord terus ke Live Standings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsImportWaModalOpen(false)}
            aria-label="Tutup modal Import WA"
            className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="p-3 bg-zinc-900/60 border border-emerald-500/20 rounded-2xl text-[11px] text-emerald-400 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Format Yang Boleh Masuk:</span>
            </div>
            <p className="text-zinc-300 leading-relaxed font-mono text-[10px]">
              1. DIY VITALITY
              <br />
              2. DIY REVENANT
              <br />
              ...
              <br />
              19. SSE x DIY ESPORT
            </p>
            <p className="text-[10px] text-zinc-400">
              Nombor slot (#1–#25) &amp; IGN player (cth:{' '}
              <span className="font-mono text-zinc-300">1. DIY VITALITY - IGN: Afiq, Dani</span>)
              dikesan automatik — tidak akan padam{' '}
              <span className="text-[#D7FF00] font-semibold">TAG</span> yang sudah diisi.
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-zinc-300 uppercase mb-1">
              Tampal Senarai Pasukan Di Sini:
            </label>
            <textarea
              rows={6}
              value={importWaText}
              onChange={(e) => {
                setImportWaText(e.target.value);
                if (importWaError) setImportWaError('');
              }}
              placeholder={`1. DIY VITALITY\n2. DIY REVENANT\n3. DIY NORTH\n...\n19. SSE x DIY ESPORT`}
              className="w-full bg-zinc-900/90 border border-white/10 rounded-2xl p-3 text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition resize-none"
            />
            {importWaError && (
              <p className="mt-1.5 text-xs text-rose-400 font-medium">{importWaError}</p>
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-zinc-400 font-medium">
              {importWaText.trim()
                ? `${importWaText.trim().split(/\r?\n/).filter((l) => l.trim().length > 0).length} baris`
                : 'Tunggu input...'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsImportWaModalOpen(false);
                  setImportWaText('');
                  setImportWaError('');
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-zinc-300 hover:bg-zinc-900 border border-white/10 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleParseAndImportStandingsWa}
                disabled={!importWaText.trim()}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-black rounded-xl text-xs transition shadow-md shadow-emerald-500/20 active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Masuk Ke Slot</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const teamLogoCropModal = logoCropTarget ? (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="fixed inset-0" onClick={() => !logoUploading && closeLogoCropModal()} />
      <div className="relative w-full max-w-md rounded-3xl bg-[#111115] border border-white/[0.12] p-5 z-10 shadow-2xl max-h-[92vh] flex flex-col">
        <React.Suspense
          fallback={
            <div className="py-12 text-center text-xs font-mono text-zinc-400">
              Memuatkan editor crop logo…
            </div>
          }
        >
          <TeamLogoCropper
            imageSrc={logoCropTarget.imageSrc}
            teamName={logoCropTarget.teamName}
            defaultAutoCut={autoCutLogoBg}
            isSubmitting={logoUploading}
            onCancel={closeLogoCropModal}
            onConfirm={handleConfirmTeamLogoCrop}
          />
        </React.Suspense>
      </div>
    </div>
  ) : null;

  const renderCasterDeck = ({ standalone = false, floatsOnly = false } = {}) => {
    const st = config.standings || {};
    const sortedCasterRows = computeStandingsSorted(st);
    const aliveCount = sortedCasterRows.filter((r) => !r.eliminated).length;
    const totalCount = sortedCasterRows.length;
    const casterMatches = normalizeStandingsMatches(st, st.rows || []);
    const casterMatchIdx = Math.max(
      0,
      Math.min(casterMatches.length - 1, Math.floor(Number(st.activeMatchIdx) || 0))
    );
    const casterMapName = casterMatches[casterMatchIdx]?.map || 'Erangel';
    const casterMatchLabel =
      st.matchLabel || `Match ${casterMatchIdx + 1} / ${casterMatches.length}`;
    const playersById = new Map((st.rows || []).map((r) => [r?.id, r?.players || '']));
    const hudStyle = getMaster1HudStyle(st, Math.max(1, sortedCasterRows.length));
    const z = Math.max(0.35, Math.min(2.5, Number(casterScale) || 0.9));
    const aliveBarHex = String(st.ingameAliveBarColor || '').trim() || '#38BDF8';
    const colTemplate = `${Math.max(36, Math.round(hudStyle.layout.rankW))}px minmax(0, 1fr) 44px 54px 62px ${Math.max(44, Math.round(hudStyle.layout.ptsW * 0.9))}px`;
    const justifyFromAlign = (al) =>
      al === 'left'
        ? 'justify-start text-left'
        : al === 'right'
        ? 'justify-end text-right'
        : 'justify-center text-center';

    const killsRanking = [...sortedCasterRows].sort(
      (a, b) =>
        (Number(b.kills) || 0) - (Number(a.kills) || 0) ||
        (Number(b.totalPts) || 0) - (Number(a.totalPts) || 0)
    );
    const killRankById = new Map(killsRanking.map((r, idx) => [r.id, idx + 1]));
    const top1Pts = Math.round(Number(sortedCasterRows[0]?.totalPts) || 0);
    const casterRowsList = Array.isArray(st.rows) ? st.rows : [];
    const matchWinnersList = casterMatches.map((m, mIdx) => {
      const scores = m?.scores || {};
      let wwcdRow = null;
      let bestPlayerIgn = '';
      let bestPlayerKills = 0;
      for (const r of casterRowsList) {
        if (!r?.id) continue;
        const sc = scores[r.id];
        if (sc && Number(sc.rank) === 1 && !wwcdRow) {
          wwcdRow = r;
        }
        if (Array.isArray(sc?.playerStats)) {
          for (const ps of sc.playerStats) {
            const pk = Math.max(0, Number(ps?.kills) || 0);
            const pName = String(ps?.ign || '').trim();
            if (pName && pk > bestPlayerKills) {
              bestPlayerIgn = pName;
              bestPlayerKills = pk;
            }
          }
        }
      }
      const wwcdLabel = wwcdRow
        ? casterShowFullName
          ? wwcdRow.teamName || wwcdRow.teamTag || `Slot ${wwcdRow.slot || '?'}`
          : wwcdRow.teamTag || wwcdRow.teamName || `Slot ${wwcdRow.slot || '?'}`
        : '';
      const mvpIgn = String(m?.mvpIgn || '').trim() || bestPlayerIgn;
      const mvpKillsRaw =
        m?.mvpKills !== '' && m?.mvpKills !== undefined ? Number(m.mvpKills) : bestPlayerKills;
      const mvpKills =
        Number.isFinite(mvpKillsRaw) && mvpKillsRaw > 0 ? Math.round(mvpKillsRaw) : 0;
      return {
        matchNo: mIdx + 1,
        mapName: m?.map || 'Erangel',
        wwcdLabel,
        mvpIgn,
        mvpKills,
      };
    });

    const remoteAlert = st.casterAlert || null;
    const activeAlert = localCasterAlert?.dismissed
      ? remoteAlert && Number(remoteAlert.at) > Number(localCasterAlert.at)
        ? remoteAlert
        : null
      : localCasterAlert || remoteAlert || null;

    const triggerCasterAlert = (title, tone = 'hype') => {
      const clean = String(title || '').trim();
      if (!clean) return;
      const payload = {
        id: `al-${Date.now()}`,
        title: clean.slice(0, 80),
        tone,
        at: Date.now(),
      };
      setLocalCasterAlert(payload);
      if (!standalone) {
        updateConfig(
          (cur) => ({
            ...(cur || config),
            standings: { ...(cur || config).standings, casterAlert: payload },
          }),
          { immediateRemote: true }
        );
      }
      setCasterAlertInput('');
    };

    const dismissCasterAlert = () => {
      setLocalCasterAlert({ dismissed: true, at: Date.now() });
      if (!standalone && st.casterAlert) {
        updateConfig(
          (cur) => ({
            ...(cur || config),
            standings: { ...(cur || config).standings, casterAlert: null },
          }),
          { immediateRemote: true }
        );
      }
    };

    const addCasterNote = (e) => {
      e?.preventDefault?.();
      const txt = casterNoteDraft.trim();
      if (!txt) return;
      const nowStr = new Date().toLocaleTimeString('ms-MY', {
        hour: '2-digit',
        minute: '2-digit',
      });
      persistCasterNotesList([
        { id: `cn-${Date.now()}`, matchNo: casterMatchIdx + 1, time: nowStr, text: txt },
        ...casterNotesList.slice(0, 49),
      ]);
      setCasterNoteDraft('');
    };

    const casterBrowserUrl = buildCasterMonitorUrl(roomId, obsOrigin);
    const alertToneClasses =
      activeAlert?.tone === 'wwcd'
        ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
        : activeAlert?.tone === 'kills'
        ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
        : activeAlert?.tone === 'warn'
        ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
        : 'bg-amber-500/15 border-amber-400/50 text-amber-200';

    const renderDeckBoardRows = (compactDensity = true) =>
      sortedCasterRows.length === 0 ? (
        <div className="py-8 text-center text-xs font-sans text-zinc-500">
          Belum ada pasukan aktif dalam bilik ini.
        </div>
      ) : (
        <div>
          {sortedCasterRows.map((row, idx) => {
            const rankNo = idx + 1;
            const isDimmed = Boolean(row.eliminated);
            const ignText = playersById.get(row.id) || '';
            const primaryLabel = casterShowFullName
              ? row.teamName || row.teamTag
              : row.teamTag || row.teamName;
            const dividerStyle =
              hudStyle.dividerPx > 0.05 && hudStyle.dividerOpacity > 0.005
                ? `${Math.max(1, Math.round(hudStyle.dividerPx))}px solid ${hudStyle.css.divider}`
                : 'none';
            const killsNum = Math.max(0, Math.round(Number(row.kills) || 0));
            const killRank = killRankById.get(row.id) || rankNo;
            const ptsNum = Math.round(Number(row.totalPts) || 0);
            const gapTo1 = Math.max(0, top1Pts - ptsNum);

            return (
              <div
                key={row.id}
                style={{
                  gridTemplateColumns: colTemplate,
                  borderBottom: idx < sortedCasterRows.length - 1 ? dividerStyle : 'none',
                }}
                className={`grid items-stretch leading-tight ${
                  compactDensity ? 'min-h-[26px] text-[12px]' : 'min-h-[34px] text-[13.5px]'
                }`}
              >
                <div
                  style={{
                    backgroundColor: isDimmed ? hudStyle.css.rankBgDim : hudStyle.css.rankBg,
                    color: isDimmed ? 'rgba(212, 212, 216, 0.45)' : hudStyle.text.rank,
                  }}
                  className={`px-1 py-0.5 flex items-center font-bold tabular-nums ${justifyFromAlign(hudStyle.align.rank)}`}
                >
                  {rankNo}
                </div>

                <div
                  style={{
                    backgroundColor: isDimmed ? hudStyle.css.teamBgDim : hudStyle.css.teamBg,
                  }}
                  className={`min-w-0 flex items-center gap-1.5 ${hudStyle.showLogo ? 'px-1.5' : 'px-2'} py-0.5`}
                >
                  {hudStyle.showLogo && row.logoUrl && (
                    <img
                      src={row.logoUrl}
                      alt=""
                      className={`w-4 h-4 object-contain shrink-0 ${isDimmed ? 'opacity-45' : ''}`}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      style={{
                        color: isDimmed ? 'rgba(161, 161, 170, 0.58)' : hudStyle.text.team,
                      }}
                      className={`font-bold uppercase truncate ${justifyFromAlign(hudStyle.align.team)}`}
                    >
                      {primaryLabel}
                    </div>
                    {casterShowIgn && ignText && (
                      <p className="text-[9px] font-mono text-zinc-400/90 truncate leading-tight">
                        {ignText}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: isDimmed ? hudStyle.css.teamBgDim : hudStyle.css.teamBg,
                  }}
                  className="px-1 py-0.5 flex items-center justify-center border-l border-white/[0.04]"
                  title={
                    row.disqualified
                      ? 'DISQ'
                      : isDimmed
                      ? 'Eliminated (0/4)'
                      : `${Math.max(0, Math.min(4, Math.round(Number(row.aliveCount) || 0)))}/4 hidup`
                  }
                  aria-label={
                    row.disqualified
                      ? 'DISQ'
                      : `${isDimmed ? 0 : Math.max(0, Math.min(4, Math.round(Number(row.aliveCount) || 0)))} daripada 4 hidup`
                  }
                >
                  <div className="inline-flex items-center gap-[2.5px]">
                    {[0, 1, 2, 3].map((k) => {
                      const aliveMask =
                        Array.isArray(row.aliveMask) && row.aliveMask.length === 4
                          ? row.aliveMask
                          : null;
                      const isAliveSlot =
                        !isDimmed &&
                        !row.disqualified &&
                        (aliveMask ? Boolean(aliveMask[k]) : k < (Number(row.aliveCount) || 0));
                      return (
                        <span
                          key={k}
                          style={{
                            backgroundColor: isAliveSlot
                              ? aliveBarHex
                              : isDimmed
                              ? 'rgba(255,255,255,0.10)'
                              : 'rgba(255,255,255,0.18)',
                          }}
                          className="w-[4px] h-[12px] rounded-[1px] shrink-0 transition-colors duration-200"
                        />
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: isDimmed ? hudStyle.css.elmBgDim : hudStyle.css.elmBg,
                    color: row.disqualified
                      ? 'rgba(251, 113, 133, 0.78)'
                      : isDimmed
                      ? 'rgba(161, 161, 170, 0.58)'
                      : hudStyle.text.elm,
                  }}
                  className="px-1 py-0.5 flex items-center justify-center gap-1 font-bold tabular-nums"
                >
                  <span>{row.disqualified ? '-' : String(killsNum).padStart(2, '0')}</span>
                  {!row.disqualified && killsNum > 0 && killRank <= 3 && (
                    <span className="px-1 rounded bg-sky-500/25 text-sky-300 text-[9px] font-mono">
                      K{killRank}
                    </span>
                  )}
                </div>

                <div className="px-1 py-0.5 flex items-center justify-center bg-[#090B10] border-l border-white/[0.05] font-mono text-[10px] tabular-nums leading-none whitespace-nowrap">
                  {row.disqualified ? (
                    <span className="text-rose-400">DISQ</span>
                  ) : rankNo === 1 ? (
                    <span className="text-[#D7FF00] font-bold">0</span>
                  ) : (
                    <span className="text-zinc-200">-{gapTo1}</span>
                  )}
                </div>

                <div
                  style={{
                    backgroundColor: isDimmed ? hudStyle.css.ptsBgDim : hudStyle.css.ptsBg,
                    color: row.disqualified
                      ? 'rgba(251, 113, 133, 0.92)'
                      : isDimmed
                      ? 'rgba(161, 161, 170, 0.58)'
                      : hudStyle.text.pts,
                  }}
                  className={`px-1 py-0.5 flex items-center font-bold tabular-nums ${justifyFromAlign(hudStyle.align.pts)} ${
                    row.disqualified ? 'text-[10px] tracking-wider' : ''
                  }`}
                >
                  {row.disqualified ? 'DISQ' : String(ptsNum).padStart(2, '0')}
                </div>
              </div>
            );
          })}
        </div>
      );

    const renderMatchWinnersFooter = () => (
      <div className="border-t border-white/[0.10] bg-[#0B0D14] px-2.5 py-2 shrink-0 max-h-[155px] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            <Crown className="w-3 h-3 text-[#D7FF00]" />
            <span>WWCD &amp; MVP Setiap Match</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">
            {matchWinnersList.length} Match
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {matchWinnersList.map((mw) => (
            <div
              key={`caster-mw-${mw.matchNo}`}
              className="px-2 py-1 rounded-lg bg-[#12141C] border border-white/[0.07] flex items-center justify-between gap-2 text-[10px] font-mono"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-1 py-0.5 rounded bg-white/[0.07] text-zinc-200 font-bold shrink-0">
                  M{mw.matchNo}
                </span>
                <span className="text-zinc-500 text-[9px] uppercase shrink-0">
                  {String(mw.mapName || '').slice(0, 3)}
                </span>
                <span className="font-sans font-bold uppercase truncate text-[#D7FF00]">
                  {mw.wwcdLabel || '—'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0 text-right">
                <span className="text-[9px] text-zinc-500 uppercase">MVP</span>
                <span className="font-sans font-semibold text-sky-300 truncate max-w-[92px]">
                  {mw.mvpIgn || '—'}
                </span>
                {mw.mvpIgn && mw.mvpKills > 0 && (
                  <span className="text-amber-300 font-bold tabular-nums">{mw.mvpKills}K</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );

    const renderStandingsBoardBlock = (isFloating = false) =>
      standalone && !isFloating ? (
        <div
          ref={casterViewportRef}
          style={{ touchAction: 'pan-x pan-y' }}
          className="flex-1 w-full border border-white/[0.12] bg-[#050507] overflow-auto p-1.5"
        >
          {!standingsReady ? (
            <div className="py-12 flex items-center justify-center">
              <div className="inline-flex items-center gap-2.5 text-xs font-mono text-zinc-400">
                <progress
                  aria-label="Memuatkan Caster Deck"
                  className="loading-spinner"
                  style={{ '--size': '14px', '--thickness': '2px' }}
                />
                <span>Memuatkan Caster Deck…</span>
              </div>
            </div>
          ) : (
            <div ref={casterSizerRef} className="mx-auto relative shrink-0">
              <div
                ref={casterBoardRef}
                style={{
                  fontFamily: hudStyle.fontFamily,
                  transform: `scale(${z})`,
                  transformOrigin: '0 0',
                  touchAction: 'pan-x pan-y',
                }}
                className="w-[460px] sm:w-[540px] overflow-hidden border border-white/[0.12] bg-[#07080C] shadow-2xl"
              >
                <div
                  style={{
                    gridTemplateColumns: colTemplate,
                    color: hudStyle.text.hasExplicitHdr ? hudStyle.text.hdr : 'rgba(255, 255, 255, 0.92)',
                  }}
                  className="grid items-stretch text-[11px] font-bold tracking-wide uppercase leading-none"
                >
                  <div style={{ backgroundColor: hudStyle.css.hdrRank }} className={`py-1.5 px-1 flex items-center ${justifyFromAlign(hudStyle.align.rank)}`}>RANK</div>
                  <div style={{ backgroundColor: hudStyle.css.hdrTeam }} className={`py-1.5 px-2 flex items-center ${justifyFromAlign(hudStyle.align.team)}`}>TEAM</div>
                  <div style={{ backgroundColor: hudStyle.css.hdrTeam }} className="py-1.5 px-1 flex items-center justify-center border-l border-white/[0.06]">ALIVE</div>
                  <div style={{ backgroundColor: hudStyle.css.hdrElm }} className="py-1.5 px-1 flex items-center justify-center">ELM</div>
                  <div className="py-1.5 px-1 flex items-center justify-center bg-[#12151E]">GAP PTS</div>
                  <div style={{ backgroundColor: hudStyle.css.hdrPts }} className={`py-1.5 px-1 flex items-center ${justifyFromAlign(hudStyle.align.pts)}`}>PTS</div>
                </div>
                {renderDeckBoardRows(true)}
                {renderMatchWinnersFooter()}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col bg-[#07080C]">
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div
              style={{
                gridTemplateColumns: colTemplate,
                fontFamily: hudStyle.fontFamily,
                color: hudStyle.text.hasExplicitHdr ? hudStyle.text.hdr : 'rgba(255, 255, 255, 0.92)',
              }}
              className="sticky top-0 z-10 grid items-stretch text-[11px] font-bold tracking-wide uppercase leading-none border-b border-white/[0.10]"
            >
              <div style={{ backgroundColor: hudStyle.css.hdrRank }} className={`py-1.5 px-1 flex items-center ${justifyFromAlign(hudStyle.align.rank)}`}>RANK</div>
              <div style={{ backgroundColor: hudStyle.css.hdrTeam }} className={`py-1.5 px-2 flex items-center ${justifyFromAlign(hudStyle.align.team)}`}>TEAM</div>
              <div style={{ backgroundColor: hudStyle.css.hdrTeam }} className="py-1.5 px-1 flex items-center justify-center border-l border-white/[0.06]">ALIVE</div>
              <div style={{ backgroundColor: hudStyle.css.hdrElm }} className="py-1.5 px-1 flex items-center justify-center">ELM</div>
              <div className="py-1.5 px-1 flex items-center justify-center bg-[#12151E]">GAP PTS</div>
              <div style={{ backgroundColor: hudStyle.css.hdrPts }} className={`py-1.5 px-1 flex items-center ${justifyFromAlign(hudStyle.align.pts)}`}>PTS</div>
            </div>
            <div style={{ fontFamily: hudStyle.fontFamily }}>{renderDeckBoardRows(true)}</div>
          </div>
          {renderMatchWinnersFooter()}
        </div>
      );

    const renderKillsBlock = () => (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {killsRanking.slice(0, 6).map((kr, kIdx) => (
          <div
            key={kr.id}
            className={`px-2 py-1 rounded-lg border flex items-center justify-between gap-1.5 ${
              kIdx === 0
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                : 'bg-[#131318] border-white/[0.07] text-zinc-300'
            }`}
          >
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[10px] font-mono font-bold opacity-80 shrink-0">#{kIdx + 1}</span>
              <span className="text-[11px] font-bold uppercase truncate">
                {kr.teamTag || kr.teamName || `S${kr.slot || '?'}`}
              </span>
            </div>
            <span className="text-[11px] font-mono font-black text-[#D7FF00] tabular-nums shrink-0">
              {Math.max(0, Math.round(Number(kr.kills) || 0))}K
            </span>
          </div>
        ))}
      </div>
    );

    const renderAlertsBlock = () => (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1 flex-wrap">
          {[
            { label: 'Clutch / Fight', tone: 'hype' },
            { label: 'WWCD Alert!', tone: 'wwcd' },
            { label: 'Kills Leader!', tone: 'kills' },
            { label: 'Rapat Top 8!', tone: 'warn' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => triggerCasterAlert(preset.label, preset.tone)}
              className="px-2 py-1 rounded-md bg-[#16161C] hover:bg-[#23232D] border border-white/[0.10] text-[10px] font-bold text-zinc-200 transition cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            triggerCasterAlert(casterAlertInput, 'hype');
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={casterAlertInput}
            onChange={(e) => setCasterAlertInput(e.target.value)}
            maxLength={80}
            placeholder="Mesej alert khas…"
            className="flex-1 min-w-0 h-7 bg-[#121217] border border-white/[0.08] focus:border-amber-400 rounded-md px-2 text-[11px] text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!casterAlertInput.trim()}
            className="h-7 px-2.5 rounded-md bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-zinc-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Bell className="w-3 h-3" />
            <span>Alert</span>
          </button>
        </form>
      </div>
    );

    const renderNotesBlock = () => (
      <div className="flex-1 min-h-0 flex flex-col gap-2">
        <form onSubmit={addCasterNote} className="flex gap-1.5 shrink-0">
          <input
            type="text"
            value={casterNoteDraft}
            onChange={(e) => setCasterNoteDraft(e.target.value)}
            maxLength={140}
            placeholder={`Tulis nota M${casterMatchIdx + 1}…`}
            className="flex-1 min-w-0 h-7 bg-[#121217] border border-white/[0.10] focus:border-[#D7FF00] rounded-md px-2 text-[11px] text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!casterNoteDraft.trim()}
            className="h-7 px-2.5 rounded-md bg-[#D7FF00] hover:bg-[#e5ff47] disabled:opacity-40 text-zinc-950 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            Simpan
          </button>
        </form>

        {casterNotesList.length > 0 && (
          <div className="space-y-1 max-h-[120px] overflow-y-auto shrink-0">
            {casterNotesList.map((n) => (
              <div
                key={n.id}
                className="rounded-md bg-[#111116] border border-white/[0.07] px-2 py-1 flex items-center justify-between gap-1.5"
              >
                <div className="min-w-0 flex-1">
                  <span className="text-[9px] font-mono text-[#D7FF00] mr-1.5">
                    M{n.matchNo}·{n.time}
                  </span>
                  <span className="text-[11px] text-zinc-100 break-words">{n.text}</span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => triggerCasterAlert(n.text, 'hype')}
                    title="Pin nota ini sebagai Banner Alert"
                    className="px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[9px] font-bold cursor-pointer"
                  >
                    Alert
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      persistCasterNotesList(casterNotesList.filter((item) => item.id !== n.id))
                    }
                    aria-label="Padam nota"
                    className="p-0.5 rounded text-zinc-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <textarea
          value={casterFreeNote}
          onChange={(e) => handleChangeCasterFreeNote(e.target.value)}
          placeholder="Nota bebas caster (auto-simpan)…"
          className="flex-1 min-h-[72px] w-full bg-[#111116] border border-white/[0.09] focus:border-[#D7FF00] rounded-lg p-2 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none leading-snug resize-none"
        />
      </div>
    );

    const anyFloatingOpen = Object.values(casterFloats).some((p) => p?.open);
    const panelMeta = [
      { id: 'standings', label: 'Standings & GAP PTS' },
      { id: 'kills', label: 'Kedudukan Kills Semasa' },
      { id: 'alerts', label: 'Butang Alert Pantas' },
      { id: 'notes', label: 'Nota Caster' },
    ];

    const renderFloatingShells = () => (
      <>
        {panelMeta.map(({ id, label }) => {
          const f = casterFloats[id];
          if (!f?.open) return null;
          const fScale = Number(f.fontScale) || 1;
          return (
            <section
              key={id}
              aria-label={`Panel Terapung ${label}`}
              onPointerDown={() => bringFloatToFront(id)}
              style={{
                left: `${f.x}px`,
                top: `${f.y}px`,
                width: `${f.w}px`,
                height: `${f.h}px`,
                zIndex: f.z || 65,
              }}
              className="fixed rounded-xl bg-[#0A0A0E]/96 backdrop-blur-md border border-white/[0.18] shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
            >
              {/* Draggable Window Title Bar */}
              <div
                onPointerDown={(e) => startFloatDrag(id, e)}
                title="Seret untuk alihkan posisi dalam window ScrimHub"
                className="px-2.5 py-1.5 bg-[#13131A] border-b border-white/[0.08] flex items-center justify-between gap-2 cursor-move select-none shrink-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <GripVertical className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span className="text-[11px] font-bold text-white truncate">{label}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      persistCasterFloats((prev) => ({
                        ...prev,
                        [id]: { ...prev[id], fontScale: Math.max(0.8, Math.round((fScale - 0.1) * 10) / 10) },
                      }))
                    }
                    title="Kecilkan teks panel"
                    className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[10px] font-mono font-bold text-zinc-300 cursor-pointer"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      persistCasterFloats((prev) => ({
                        ...prev,
                        [id]: { ...prev[id], fontScale: Math.min(1.45, Math.round((fScale + 0.1) * 10) / 10) },
                      }))
                    }
                    title="Besarkan teks panel"
                    className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[10px] font-mono font-bold text-[#D7FF00] cursor-pointer"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFloatPanel(id, false)}
                    title="Dock semula ke grid 1 skrin"
                    className="px-2 py-0.5 rounded bg-white/[0.08] hover:bg-[#D7FF00] hover:text-zinc-950 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <Minimize2 className="w-3 h-3" />
                    <span>Dock</span>
                  </button>
                </div>
              </div>

              {/* Scaled Floating Panel Body */}
              <div
                style={{ fontSize: `${Math.round(fScale * 100)}%`, zoom: fScale }}
                className={`flex-1 min-h-0 flex flex-col ${
                  id === 'standings' ? 'overflow-hidden' : 'p-2.5 overflow-y-auto'
                }`}
              >
                {id === 'standings' && renderStandingsBoardBlock(true)}
                {id === 'kills' && renderKillsBlock()}
                {id === 'alerts' && renderAlertsBlock()}
                {id === 'notes' && renderNotesBlock()}
              </div>

              {/* Edge & Corner Resize Handles */}
              <div
                onPointerDown={(e) => startFloatResize(id, 'x', e)}
                aria-hidden="true"
                className="absolute top-7 right-0 bottom-3 w-1.5 cursor-ew-resize hover:bg-[#D7FF00]/40"
              />
              <div
                onPointerDown={(e) => startFloatResize(id, 'y', e)}
                aria-hidden="true"
                className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize hover:bg-[#D7FF00]/40"
              />
              <div
                onPointerDown={(e) => startFloatResize(id, 'xy', e)}
                title="Seret bucu ini untuk ubah saiz lebar & tinggi"
                aria-label={`Ubah saiz panel ${label}`}
                className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-0.5"
              >
                <span className="w-2 h-2 border-r-2 border-b-2 border-zinc-400/70" />
              </div>
            </section>
          );
        })}
      </>
    );

    const renderDockedHeader = (id, title, badge = null) => (
      <div className="px-2.5 py-1.5 bg-[#121217] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-bold text-white truncate">{title}</span>
          {badge}
        </div>
        <button
          type="button"
          onClick={() => toggleFloatPanel(id, true)}
          title={`Bawa keluar "${title}" sebagai panel terapung dalam window ScrimHub`}
          className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1 transition cursor-pointer shrink-0"
        >
          <PictureInPicture2 className="w-3 h-3 text-[#D7FF00]" />
          <span>Bawa Keluar</span>
        </button>
      </div>
    );

    if (floatsOnly) {
      return anyFloatingOpen ? renderFloatingShells() : null;
    }

    return (
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Top Caster Deck Toolbar */}
        <div
          className={`${
            standalone ? 'px-2.5 sm:px-4 py-1.5 bg-[#0A0A0E] border-b border-white/[0.08]' : 'pb-2 border-b border-white/[0.08]'
          } flex flex-wrap items-center justify-between gap-2 shrink-0`}
        >
          <div className="flex items-center gap-2 flex-wrap">
            {!standalone && (
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">Caster Deck</h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/30 text-emerald-300">
                  {aliveCount}/{totalCount} Hidup · {casterMatchLabel} ({casterMapName.toUpperCase()})
                </span>
              </div>
            )}
            {anyFloatingOpen && (
              <div className="inline-flex items-center gap-1 flex-wrap">
                {panelMeta
                  .filter((p) => casterFloats[p.id]?.open)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleFloatPanel(p.id, false)}
                      className="h-6 px-2 rounded-full bg-[#D7FF00]/15 border border-[#D7FF00]/40 text-[10px] font-bold text-[#D7FF00] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{p.label.split(' ')[0]} Terapung</span>
                      <X className="w-2.5 h-2.5" />
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() =>
                persistCasterFloats((prev) => ({
                  standings: { ...prev.standings, open: !anyFloatingOpen },
                  kills: { ...prev.kills, open: !anyFloatingOpen },
                  alerts: { ...prev.alerts, open: !anyFloatingOpen },
                  notes: { ...prev.notes, open: !anyFloatingOpen },
                }))
              }
              title="Bawa keluar semua panel sebagai tetingkap bebas dalam ScrimHub (atau dock semula semua)"
              className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                anyFloatingOpen
                  ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950 font-bold'
                  : 'bg-[#141418] hover:bg-[#1E1E24] border-white/[0.10] text-zinc-200'
              }`}
            >
              {anyFloatingOpen ? <Minimize2 className="w-3.5 h-3.5" /> : <PictureInPicture2 className="w-3.5 h-3.5 text-[#D7FF00]" />}
              <span>{anyFloatingOpen ? 'Dock Semua' : 'Bawa Keluar Semua'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCasterShowFullName((prev) => !prev)}
              aria-pressed={casterShowFullName}
              className={`h-7 px-2 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                casterShowFullName
                  ? 'bg-[#D7FF00]/15 border-[#D7FF00]/40 text-[#D7FF00]'
                  : 'bg-[#15151C] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {casterShowFullName ? 'Nama' : 'Tag'}
            </button>
            <button
              type="button"
              onClick={() => setCasterShowIgn((prev) => !prev)}
              aria-pressed={casterShowIgn}
              className={`h-7 px-2 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                casterShowIgn
                  ? 'bg-[#D7FF00]/15 border-[#D7FF00]/40 text-[#D7FF00]'
                  : 'bg-[#15151C] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              IGN
            </button>
            {!standalone && (
              <>
                <button
                  type="button"
                  onClick={resetStandingsAliveStatus}
                  title="Reset semua status IN/OUT kembali ke Alive (IN) tanpa membuang nama team atau markah"
                  className="h-7 px-2.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Alive</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCasterUrl}
                  className="h-7 px-2.5 rounded-md bg-[#141418] hover:bg-[#1E1E24] border border-white/[0.10] text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  {copiedCasterUrl ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                  <span>{copiedCasterUrl ? 'Disalin!' : 'Copy Link'}</span>
                </button>
                <a
                  href={casterBrowserUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-7 px-2.5 rounded-md bg-white hover:bg-zinc-200 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1.5 transition no-underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka di Browser</span>
                </a>
              </>
            )}
          </div>
        </div>

        {/* Active Live Alert Banner */}
        {activeAlert?.title && (
          <div
            role="status"
            className={`mt-2 ${standalone ? 'mx-2.5 sm:mx-4' : ''} rounded-lg border px-3 py-1.5 flex items-center justify-between gap-2 animate-pulse shrink-0 ${alertToneClasses}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="text-xs font-black uppercase tracking-wide truncate">
                {activeAlert.title}
              </span>
              {activeAlert.at && (
                <span className="text-[10px] font-mono opacity-80 shrink-0">
                  {new Date(activeAlert.at).toLocaleTimeString('ms-MY', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={dismissCasterAlert}
              aria-label="Tutup Alert Caster"
              className="p-0.5 rounded hover:bg-black/25 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* All-In-One-Screen Modular Grid (Standings + Kills + Alerts + Note visible together) */}
        {(() => {
          const showLeftStandings = !casterFloats.standings?.open;
          const showRightCol =
            !casterFloats.kills?.open || !casterFloats.alerts?.open || !casterFloats.notes?.open;
          if (!showLeftStandings && !showRightCol) {
            return (
              <div className="flex-1 flex items-center justify-center p-6">
                <div className="rounded-xl border border-dashed border-white/[0.14] bg-[#0B0B0F] p-6 text-center space-y-2.5 max-w-md">
                  <div className="text-xs font-bold text-white">
                    Semua panel Caster Deck sedang terapung bebas dalam window ScrimHub
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Seret bar tajuk untuk susun kedudukan, tarik bucu untuk besarkan/kecilkan saiz, atau klik Dock Semua di bawah.
                  </p>
                  <button
                    type="button"
                    onClick={() => persistCasterFloats(DEFAULT_CASTER_FLOATS)}
                    className="px-3 py-1.5 rounded-lg bg-[#D7FF00] text-zinc-950 text-xs font-bold cursor-pointer"
                  >
                    Dock &amp; Reset Semua Susunan
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div
              className={`flex-1 min-h-0 ${standalone ? 'p-2 sm:p-3' : 'pt-2.5'} grid gap-2.5 ${
                showLeftStandings && showRightCol
                  ? 'grid-cols-1 lg:grid-cols-[1.4fr_380px] xl:grid-cols-[1.45fr_410px]'
                  : 'grid-cols-1'
              }`}
            >
              {showLeftStandings && (
                <div className="rounded-[24px] border border-white/[0.055] bg-[#1c1c1f] flex flex-col min-h-0 overflow-hidden">
                  {renderDockedHeader(
                    'standings',
                    'Standings & GAP PTS',
                    <span className="text-[10px] font-mono text-zinc-400">{totalCount} Team</span>
                  )}
                  <div data-um-dark="1">{renderStandingsBoardBlock(false)}</div>
                </div>
              )}

              {showRightCol && (
                <div className="flex flex-col gap-2.5 min-h-0 overflow-y-auto">
                  {!casterFloats.kills?.open && (
                    <div className="rounded-[24px] border border-white/[0.055] bg-[#1c1c1f] flex flex-col shrink-0 overflow-hidden">
                      {renderDockedHeader(
                        'kills',
                        'Kedudukan Kills Semasa',
                        <span className="text-[10px] font-mono text-sky-400">Live Elims</span>
                      )}
                      <div className="p-2">{renderKillsBlock()}</div>
                    </div>
                  )}

                  {!casterFloats.alerts?.open && (
                    <div className="rounded-[24px] border border-white/[0.055] bg-[#1c1c1f] flex flex-col shrink-0 overflow-hidden">
                      {renderDockedHeader(
                        'alerts',
                        'Butang Alert Pantas',
                        <Flame className="w-3 h-3 text-amber-400" />
                      )}
                      <div className="p-2">{renderAlertsBlock()}</div>
                    </div>
                  )}

                  {!casterFloats.notes?.open && (
                    <div className="rounded-[24px] border border-white/[0.055] bg-[#1c1c1f] flex flex-col flex-1 min-h-[190px] overflow-hidden">
                      {renderDockedHeader(
                        'notes',
                        'Nota Caster',
                        <span className="text-[10px] font-mono text-emerald-400">Auto-simpan</span>
                      )}
                      <div className="p-2 flex-1 min-h-0 flex flex-col">{renderNotesBlock()}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
        {standalone && renderFloatingShells()}
      </div>
    );
  };

  // Dedicated read-only Caster Deck Live Monitor (/overlay-caster?room=...)
  if (isCasterOnly) {
    if (!roomId) {
      return (
        <div className="min-h-screen bg-[#050506] text-zinc-100 flex items-center justify-center p-4">
          <div className="rounded-3xl bg-[#0A0A0C] border border-white/[0.10] max-w-md w-full p-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/12 border border-sky-500/30 flex items-center justify-center text-sky-300">
              <Tv className="w-5 h-5" />
            </div>
            <h1 className="text-base font-black text-white">Pautan Caster Deck Tidak Lengkap</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sila buka pautan Caster Deck penuh yang dikongsi oleh penganjur
              (mengandungi <span className="font-mono text-zinc-300">?room=...</span>).
            </p>
          </div>
        </div>
      );
    }

    const st = config.standings || {};
    const sortedCasterRows = computeStandingsSorted(st);
    const aliveCount = sortedCasterRows.filter((r) => !r.eliminated).length;
    const totalCount = sortedCasterRows.length;
    const casterMatches = normalizeStandingsMatches(st, st.rows || []);
    const casterMatchIdx = Math.max(
      0,
      Math.min(casterMatches.length - 1, Math.floor(Number(st.activeMatchIdx) || 0))
    );
    const casterMapName = casterMatches[casterMatchIdx]?.map || 'Erangel';
    const casterMatchLabel =
      st.matchLabel || `Match ${casterMatchIdx + 1} / ${casterMatches.length}`;
    const z = Math.max(0.35, Math.min(2.5, Number(casterScale) || 0.9));

    return (
      <div
        tabIndex={-1}
        onKeyDown={(e) => handleZoomShortcutKeyDown(e, updateCasterScale, 0.9)}
        className="h-screen overflow-hidden bg-[#050609] text-zinc-100 flex flex-col font-sans antialiased focus:outline-none"
      >
        <header className="sticky top-0 z-20 bg-[#0A0A0E]/95 backdrop-blur-md border-b border-white/[0.08] px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <img
              src="/logo.png"
              alt="SCRIMHUB"
              className="w-5 h-5 rounded border border-white/10 object-cover shrink-0"
            />
            <span className="hidden sm:inline text-xs font-bold tracking-tight text-white truncate">
              Caster Deck
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full border shrink-0 ${
                dbSyncState.status === 'error'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  dbSyncState.status === 'error' ? 'bg-rose-400' : 'bg-emerald-400 animate-pulse'
                }`}
              />
              {casterMatchLabel} • {casterMapName.toUpperCase()}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-300 tabular-nums">
              {aliveCount}/{totalCount}
            </span>
            <div
              role="group"
              aria-label="Saiz paparan Caster"
              className="inline-flex items-center rounded-md bg-[#15151C] border border-white/[0.08]"
            >
              <button
                type="button"
                disabled={z <= 0.35}
                onClick={() => updateCasterScale((prev) => Math.round((prev - 0.1) * 10) / 10)}
                title="Kecilkan paparan Caster (min 35%, Ctrl + -)"
                aria-label="Kecilkan saiz Caster"
                className="px-1.5 py-0.5 text-[11px] font-black text-zinc-200 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => updateCasterScale(0.9)}
                title="Set semula saiz lalai (90%, Ctrl + 0)"
                className="px-1 py-0.5 text-[10px] font-mono font-bold text-[#D7FF00] tabular-nums cursor-pointer"
              >
                {Math.round(z * 100)}%
              </button>
              <button
                type="button"
                disabled={z >= 2.5}
                onClick={() => updateCasterScale((prev) => Math.round((prev + 0.1) * 10) / 10)}
                title="Besarkan paparan Caster (maks 250%, Ctrl + +)"
                aria-label="Besarkan saiz Caster"
                className="px-1.5 py-0.5 text-[11px] font-black text-zinc-200 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                +
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full flex flex-col min-h-0">
          {renderCasterDeck({ standalone: true })}
        </main>
      </div>
    );
  }

  const rankConflictToast = rankConflictNotice ? (
    <div
      role="alert"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[85] w-[calc(100%-1.5rem)] max-w-md rounded-2xl bg-[#18130D]/95 backdrop-blur-md border border-amber-400/50 shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0 mt-0.5">
          <Bell className="w-3.5 h-3.5 text-amber-300" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-black text-amber-200 leading-snug">
            Rank #{rankConflictNotice.rank} sudah dimasukkan!
          </p>
          <p className="text-[11px] text-zinc-300 truncate">
            Sudah diisi pada <span className="font-bold text-white">{rankConflictNotice.ownerLabel}</span>
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            const { rank, targetRowId, eliminated } = rankConflictNotice;
            if (rankConflictTimerRef.current) clearTimeout(rankConflictTimerRef.current);
            setRankConflictNotice(null);
            updateStandingsRow(
              targetRowId,
              {
                rank,
                ...(eliminated !== undefined ? { eliminated } : {}),
              },
              { forceTakeRank: true }
            );
          }}
          className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-black transition cursor-pointer active:scale-95"
        >
          Pindah
        </button>
        <button
          type="button"
          onClick={() => {
            if (rankConflictTimerRef.current) clearTimeout(rankConflictTimerRef.current);
            setRankConflictNotice(null);
          }}
          aria-label="Tutup amaran rank"
          className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  ) : null;

  // Dedicated standalone Standings Scorer page (/overlay-standings?room=...)
  if (isStandingsOnly) {
    if (!roomId) {
      return (
        <div className="min-h-screen bg-[#050506] text-zinc-100 flex items-center justify-center p-4">
          <div className="rounded-3xl bg-[#0A0A0C] border border-white/[0.10] max-w-md w-full p-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/12 border border-rose-500/30 flex items-center justify-center text-rose-300">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-base font-black text-white">Pautan Standings Tidak Lengkap</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sila buka pautan Standings Admin penuh yang dikongsi oleh penganjur
              (mengandungi <span className="font-mono text-zinc-300">?room=...</span>).
            </p>
          </div>
        </div>
      );
    }

    const activeAdminToken = String(config.standings?.adminLinkToken || '').trim();
    const isAdminLinkRevoked = Boolean(config.standings?.adminLinkRevoked);
    const isAdminLinkUnauthorized =
      standingsReady &&
      (isAdminLinkRevoked || (Boolean(activeAdminToken) && route.adminToken !== activeAdminToken));

    if (isAdminLinkUnauthorized) {
      return (
        <div className="min-h-screen bg-[#050506] text-zinc-100 flex items-center justify-center p-4 font-sans antialiased">
          <div className="rounded-3xl bg-[#0A0A0C] border border-rose-500/25 max-w-md w-full p-6 text-center space-y-3 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-base font-black text-white">
              {isAdminLinkRevoked
                ? 'Akses Link Admin Telah Ditutup'
                : 'Link Admin Tidak Sah atau Sudah Diganti'}
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Pautan Standings Admin ini telah dibatalkan oleh Master selepas perlawanan atau
              digantikan dengan pautan baharu. Sila minta Link Admin terkini daripada Master jika
              masih perlu mengisi markah.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-black text-zinc-100 flex flex-col font-sans antialiased selection:bg-[#D7FF00] selection:text-black">
        <header className="sticky top-0 z-20 bg-[#0A0A0A]/95 backdrop-blur-md border-b border-white/[0.08] px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/logo.png"
              alt="SCRIMHUB"
              className="w-6 h-6 rounded-md border border-white/10 object-cover shrink-0"
            />
            <span className="text-[13px] font-bold tracking-tight text-white truncate">
              Standings Admin
            </span>
            <button
              type="button"
              onClick={() => {
                if (hasPendingDbSaveRef.current || dbSyncState.status === 'error') {
                  if (lastLocalEditAtRef.current > 0 && latestConfigRef.current) {
                    flushConfigToDb(latestConfigRef.current);
                  } else {
                    retryHydrateRef.current?.();
                  }
                }
              }}
              title={
                dbSyncState.status === 'error'
                  ? `Ralat DB: ${dbSyncState.error || 'Gagal capai pelayan'} (Tekan untuk cuba semula)`
                  : `Room ${roomId} • Realtime DB aktif`
              }
              className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border shrink-0 transition cursor-pointer ${
                dbSyncState.status === 'error'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                  : dbSyncState.status === 'syncing'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  dbSyncState.status === 'error'
                    ? 'bg-rose-400'
                    : dbSyncState.status === 'syncing'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-emerald-400'
                }`}
              />
              {dbSyncState.status === 'error'
                ? 'Ralat DB'
                : dbSyncState.status === 'syncing'
                ? 'Sync DB…'
                : `Live · ${roomId}`}
            </button>
          </div>

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoCount === 0}
            title="Undo perubahan terakhir (Ctrl+Z)"
            aria-label="Undo perubahan terakhir"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.12] hover:border-[#D7FF00]/50 bg-white/[0.02] hover:bg-white/[0.06] disabled:opacity-35 text-xs font-medium text-zinc-200 transition cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
            {undoCount > 0 && (
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">{undoCount}</span>
            )}
          </button>
        </header>

        <main
          className={`flex-1 w-full ${
            standingsSubView === 'ocr-scanner' ||
            standingsSubView === 'data-manager' ||
            standingsInputMode === 'sheets'
              ? 'max-w-none px-2.5 sm:px-6 lg:px-8'
              : 'max-w-5xl px-2.5 sm:px-5'
          } mx-auto py-3 sm:py-5 space-y-3 overflow-x-hidden`}
        >
          {dbSyncState.status === 'error' && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-200">
              <span className="truncate">
                Sync DB tergendala{dbSyncState.error ? `: ${dbSyncState.error}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (lastLocalEditAtRef.current > 0 && latestConfigRef.current) {
                    flushConfigToDb(latestConfigRef.current);
                  } else {
                    retryHydrateRef.current?.();
                  }
                }}
                className="px-2.5 py-1 rounded-md bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Cuba Semula
              </button>
            </div>
          )}
          {!standingsReady ? (
            <div className="py-16 flex items-center justify-center">
              <div className="inline-flex items-center gap-2.5 text-xs font-mono text-zinc-400">
                <progress
                  aria-label="Memuatkan Standings Live"
                  className="loading-spinner"
                  style={{ '--size': '14px', '--thickness': '2px' }}
                />
                <span>Memuatkan Standings Live…</span>
              </div>
            </div>
          ) : (
            renderStandingsPanel({ allowSceneSwitch: false })
          )}
        </main>
        {importWaModal}
        {teamLogoCropModal}
        {rankConflictToast}
      </div>
    );
  }

  return (
    <div className={`um-station ${umTheme === 'light' ? 'um-light' : ''} min-h-screen lg:h-screen lg:overflow-hidden text-zinc-100 flex flex-col font-sans antialiased selection:bg-[#D7FF00] selection:text-black`}>
      {/* Top Ultramock Floating Pill Header Bar (Simplified ghost controls + 2 keycaps) */}
      <header className="um-topbar flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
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
            title="Kembali ke portal utama SCRIMHUB"
            aria-label="Kembali ke ScrimHub"
            className="w-7 h-7 rounded-full hover:bg-white/[0.07] text-zinc-400 hover:text-white inline-flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <img
            src="/logo.png"
            alt="SCRIMHUB"
            className="w-5 h-5 rounded object-cover shrink-0"
          />
          <button
            type="button"
            onClick={() => setActiveTab('profiles')}
            title={`Pilih atau urus Profile Overlay (${isLocalOnlyMode ? 'LOCAL' : 'LIVE'})`}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-full text-xs font-semibold transition cursor-pointer min-w-0 hover:bg-white/[0.06] ${
              activeTab === 'profiles' ? 'text-[#D7FF00] bg-[#D7FF00]/10' : 'text-zinc-100'
            }`}
          >
            <span className="truncate max-w-[130px] sm:max-w-[180px]">
              {(userPresets.find((p) => p.id === selectedPresetId)?.name) || 'Sesi Semasa'}
            </span>
            <ChevronsUpDown className="w-3 h-3 text-zinc-500 shrink-0" />
          </button>

          <span
            title={
              !saveState.ok
                ? saveState.error || 'Storan browser penuh'
                : dbSyncState.status === 'error'
                ? `Autosave lokal aktif, ralat DB: ${dbSyncState.error} (Room ${roomId})`
                : dbSyncState.status === 'syncing'
                ? `Menyimpan source ke Realtime Database (${roomId}) untuk OBS…`
                : `Room ${roomId} • Autosave & Sync aktif (${new Date(saveState.savedAt).toLocaleTimeString()})`
            }
            className={`hidden sm:inline-flex items-center gap-1.5 px-2 h-7 text-[11px] font-medium shrink-0 whitespace-nowrap ${
              !saveState.ok || dbSyncState.status === 'error'
                ? 'text-rose-400'
                : dbSyncState.status === 'syncing'
                ? 'text-amber-300'
                : 'text-zinc-400'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                !saveState.ok || dbSyncState.status === 'error'
                  ? 'bg-rose-400'
                  : dbSyncState.status === 'syncing'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-emerald-400'
              }`}
            />
            {!saveState.ok
              ? 'Penuh'
              : isLocalOnlyMode
              ? 'Local'
              : dbSyncState.status === 'error'
              ? 'Ralat DB'
              : dbSyncState.status === 'syncing'
              ? 'Sync…'
              : 'Live'}
          </span>
          {isDesktopApp && (
            <div
              role="group"
              aria-label="Mod Sync Overlay Station"
              className="hidden md:inline-flex items-center p-0.5 rounded-full shrink-0"
            >
              <button
                type="button"
                aria-pressed={syncMode === 'local'}
                onClick={() => handleToggleSyncMode('local')}
                title="Mode 1 PC: Sync terus ke OBS melalui WebSocket local (127.0.0.1:4177) — 0 cloud usage"
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  syncMode === 'local'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                Local
              </button>
              <button
                type="button"
                aria-pressed={syncMode === 'remote'}
                onClick={() => handleToggleSyncMode('remote')}
                title="Mode Remote: Benarkan Admin phone/iOS (Link Admin) sync melalui Cloudflare ke OBS local"
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  syncMode === 'remote'
                    ? 'bg-sky-400/90 text-zinc-950 font-bold'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                Remote
              </button>
            </div>
          )}
          <BroadcastServerWidget
            alwaysVisible={isDesktopApp}
            onOpenCalibrator={() => setActiveTab('roi-calibrator')}
            onOpenAdbCalibrator={() => setActiveTab('adb-calibrator')}
            onOpenDatasetLabeler={() => setActiveTab('dataset-labeler')}
            onOpenEngineRoster={() => setActiveTab('engine-roster')}
            onOpenVisionManager={() => setActiveTab('vision-manager')}
            onOpenDiagnostics={() => setActiveTab('self-test')}
          />
          {(liveCaptureSensor.isRunning || liveCaptureSensor.activeStreams > 0) && (
            <button
              type="button"
              onClick={() => setActiveTab('live-capture')}
              title="Status Sensor Live Dual Capture — klik untuk buka Live Capture"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 h-7 rounded-full hover:bg-white/[0.06] text-[11px] font-medium cursor-pointer transition whitespace-nowrap ${
                liveCaptureSensor.overall === 'blocked'
                  ? 'text-rose-400 animate-pulse'
                  : liveCaptureSensor.isRunning
                  ? 'text-emerald-400'
                  : 'text-sky-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveCaptureSensor.overall === 'blocked'
                    ? 'bg-rose-400'
                    : liveCaptureSensor.isRunning
                    ? 'bg-emerald-400'
                    : 'bg-sky-400'
                }`}
              />
              <span>
                {liveCaptureSensor.overall === 'blocked'
                  ? 'Ralat'
                  : liveCaptureSensor.isRunning
                  ? 'Rec'
                  : 'Standby'}
              </span>
            </button>
          )}
        </div>

        {/* Right Quick Controls — ghost icons + 2 tactile keycaps only */}
        <div className="flex items-center gap-1 shrink-0">
          <DesktopOtaSidecarPills />
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoCount === 0}
            title="Undo perubahan terakhir (Ctrl+Z)"
            aria-label="Undo perubahan terakhir"
            className="hidden sm:inline-flex items-center gap-0.5 h-7 px-1.5 rounded-full hover:bg-white/[0.07] text-zinc-400 hover:text-white disabled:opacity-30 transition cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
            {undoCount > 0 && (
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">{undoCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleUmTheme}
            title={umTheme === 'light' ? 'Tukar ke Dark Mode' : 'Tukar ke Light Mode'}
            aria-label={umTheme === 'light' ? 'Tukar ke Dark Mode' : 'Tukar ke Light Mode'}
            aria-pressed={umTheme === 'light'}
            className="w-7 h-7 rounded-full hover:bg-white/[0.07] text-zinc-400 hover:text-white inline-flex items-center justify-center transition cursor-pointer shrink-0"
          >
            {umTheme === 'light' ? (
              <Moon className="w-3.5 h-3.5 stroke-[1.9]" />
            ) : (
              <Sun className="w-3.5 h-3.5 stroke-[1.9]" />
            )}
          </button>
          {onRefreshApp && (
            <button
              type="button"
              disabled={isRefreshingApp}
              onClick={onRefreshApp}
              title={
                hasAppUpdate
                  ? 'Versi baharu sudah tersedia — klik untuk muat semula'
                  : 'Muat semula app untuk semak & tarik kemas kini terkini'
              }
              aria-label="Muat semula Studio"
              className={`inline-flex items-center gap-1 h-7 px-2 rounded-full text-[11px] font-medium transition cursor-pointer disabled:opacity-60 ${
                hasAppUpdate
                  ? 'bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 font-bold px-2.5'
                  : 'hover:bg-white/[0.07] text-zinc-400 hover:text-white'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingApp ? 'animate-spin' : ''}`} />
              {hasAppUpdate && <span className="hidden sm:inline">Update</span>}
            </button>
          )}
          <div className="hidden sm:block w-px h-4 bg-white/[0.08] mx-1" aria-hidden="true" />
          {savingPreset ? (
            <form onSubmit={handleSaveUserPreset} className="inline-flex items-center gap-1">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Nama profile…"
                maxLength={32}
                autoFocus
                className="bg-[#101012] border border-[#D7FF00]/50 rounded-full px-2.5 py-1 text-xs text-white focus:outline-none w-32"
              />
              <button
                type="submit"
                className="h-7 px-2.5 rounded-full bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-bold cursor-pointer"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setSavingPreset(false)}
                className="h-7 px-2 rounded-full text-zinc-400 hover:text-white text-xs cursor-pointer"
              >
                ×
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                const currentPreset = userPresets.find((p) => p.id === selectedPresetId);
                setNewPresetName(currentPreset ? currentPreset.name : '');
                setSavingPreset(true);
              }}
              title="Simpan perubahan semasa ke Profile & awan"
              className={`um-keycap inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                presetSavedFlash ? '!border-emerald-500/60 !text-emerald-300' : ''
              }`}
            >
              {presetSavedFlash ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5 text-zinc-400" />}
              <span className="hidden sm:inline">
                {presetSavedFlash ? 'Tersimpan' : 'Save'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyTopObsUrl}
            title="Salin pautan OBS Browser Source"
            className="um-keycap-primary inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ml-0.5"
          >
            {copiedTopUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copiedTopUrl ? 'Disalin' : 'Salin OBS'}</span>
          </button>
          {!ownerEmail && onOpenAuth ? (
            <button
              type="button"
              onClick={onOpenAuth}
              title="Log masuk akaun (contoh: Master1) untuk tarik Profile, Preset & Data Manager dari awan"
              className="ml-1 h-7 px-2.5 rounded-full hover:bg-white/[0.08] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Log Masuk</span>
            </button>
          ) : (
            ownerEmail && (
              <button
                type="button"
                onClick={() => setActiveTab('profiles')}
                title={`Log masuk sebagai ${ownerEmail} — klik untuk buka senarai Profile`}
                className="ml-1 w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-emerald-300 text-[11px] font-bold uppercase flex items-center justify-center cursor-pointer transition"
              >
                {String(ownerEmail).charAt(0)}
              </button>
            )
          )}
        </div>
      </header>

      {/* Main Ultramock Floating-Island Workspace */}
      <div className="um-workspace flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* Left Navigation Icon Rail (Desktop: vertical icons only + hover label; Mobile: compact top strip) */}
        <nav
          aria-label="Navigasi Overlay Station"
          role="tablist"
          className="um-rail bg-[#0B0B0E] border-b md:border-b-0 md:border-r border-white/[0.08] px-2 py-1.5 md:py-3 md:px-1.5 md:w-12 flex md:flex-col items-center justify-between gap-2 shrink-0 z-40 overflow-x-auto md:overflow-visible no-scrollbar"
        >
          <div className="flex md:flex-col items-center gap-1.5">
            {visibleTabs.map((tab, idx) => {
              const selected =
                tab.id === 'tools'
                  ? TOOL_TAB_ID_SET.has(activeTab)
                  : activeTab === tab.id;
              return (
                <React.Fragment key={tab.id}>
                  {tab.dividerBefore && (
                    <div
                      aria-hidden="true"
                      className="w-px h-5 md:w-6 md:h-px bg-white/[0.10] my-0.5 shrink-0"
                    />
                  )}
                  <div className="relative group shrink-0">
                    <button
                      ref={(el) => {
                        tabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`scrim-overlay-tab-${tab.id}`}
                      aria-selected={selected}
                      aria-label={tab.label}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTab(tab.id === 'tools' ? lastToolTab : tab.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer border ${
                        selected
                          ? 'bg-white/[0.10] border-white/[0.14] text-[#D7FF00] shadow-xs'
                          : 'bg-transparent border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                      }`}
                    >
                      <tab.Icon className="w-[18px] h-[18px]" />
                    </button>
                    <span
                      role="tooltip"
                      className="hidden md:block pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-hover:delay-150 transition-all duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-lg bg-[#18181E] border border-white/[0.14] text-white text-xs font-semibold shadow-2xl whitespace-nowrap z-50"
                    >
                      {tab.label}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          <div className="flex md:flex-col items-center gap-1.5 md:pt-2 md:border-t md:border-white/[0.07] shrink-0">
            <div className="relative group">
              <button
                type="button"
                onClick={handleCopyPhoneUrl}
                aria-label="Salin Link Studio Phone"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  copiedPhoneUrl
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-400 hover:text-[#D7FF00] hover:bg-white/[0.05]'
                }`}
              >
                {copiedPhoneUrl ? (
                  <Check className="w-[18px] h-[18px]" />
                ) : (
                  <Smartphone className="w-[18px] h-[18px]" />
                )}
              </button>
              <span
                role="tooltip"
                className="hidden md:block pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-lg bg-[#18181E] border border-white/[0.14] text-white text-xs font-semibold shadow-2xl whitespace-nowrap z-50"
              >
                {copiedPhoneUrl ? 'Link Phone Disalin!' : 'Salin Link Studio Phone'}
              </span>
            </div>

            <div className="relative group">
              <button
                type="button"
                onClick={handleResetWorkspace}
                aria-label="Reset Paparan Overlay"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
              >
                <RotateCcw className="w-[18px] h-[18px]" />
              </button>
              <span
                role="tooltip"
                className="hidden md:block pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-lg bg-[#18181E] border border-white/[0.14] text-white text-xs font-semibold shadow-2xl whitespace-nowrap z-50"
              >
                Reset Paparan Asal
              </span>
            </div>
          </div>
        </nav>

        {/* Right Feature Content Area (Floating Island) */}
        <div className="um-content-island flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {/* Unified Tools Sub-Tab Bar (Ultramock flat ghost strip) */}
          {TOOL_TAB_ID_SET.has(activeTab) && (
            <div
              role="tablist"
              aria-label="ScrimHub Tools"
              className="px-4 py-2 border-b border-white/[0.06] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0"
            >
              <span className="inline-flex items-center gap-1 pr-2 mr-1 border-r border-white/[0.08] text-[10px] font-bold uppercase tracking-wider text-[#D7FF00] shrink-0">
                <Wrench className="w-3 h-3" />
                <span>Tools</span>
              </span>
              {TOOL_TABS.map((t) => {
                const isCur = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={isCur}
                    onClick={() => setActiveTab(t.id)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap ${
                      isCur
                        ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                        : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <t.Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* FEATURE 2: OBS STUDIO & STAGE (2-Column: Stage + Context Properties) */}
          <div
            ref={studioSplitContainerRef}
            role="tabpanel"
            aria-labelledby="scrim-overlay-tab-properties"
            hidden={activeTab !== 'properties'}
            className={
              activeTab === 'properties'
                ? 'flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden'
                : 'hidden'
            }
          >
        {/* Left: 16:9 Program Stage + Classic OBS 3-Dock Strip */}
        <section
          aria-label="Paparan Stage & Dock OBS Studio"
          className="bg-[#050506] p-3 lg:p-4 flex flex-col gap-3 overflow-y-auto flex-1 min-w-0"
        >
          {/* Stage Wrapper */}
          <div className="relative z-0 w-full max-w-[960px] mx-auto flex flex-col gap-2">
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
                {pmgcPinnedWidgetKey && (
                  <button
                    type="button"
                    onClick={() => handleTogglePinPmgcWidget(null)}
                    title="Klik untuk unpin dari OBS sekarang"
                    className="inline-flex items-center px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 transition cursor-pointer"
                  >
                    Dipin ke OBS · Unpin
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPmgcResetSignal((n) => n + 1);
                    broadcastOverlayWidgetsMsg('OVERLAY_RESET_TRACKERS', {});
                    sendRemoteSyncMessage(remoteChannelRef.current, { type: 'PMGC_RESET_TRACKERS' });
                  }}
                  title="Reset semula trigger First Blood, UNSTOPPABLE, Most Kill Leader & Throne Overtake tanpa memadam skor Sheets"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A0A0C] border border-white/[0.12] hover:border-[#D7FF00]/60 text-[10px] font-bold text-zinc-300 hover:text-white transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Trackers
                </button>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSafeZones}
                    onChange={(e) => setShowSafeZones(e.target.checked)}
                    className="accent-[#D7FF00] rounded cursor-pointer"
                  />
                  Safe Zones (90% / 93%)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const nextRes =
                      getStageOutputSize(config).id === '2560x1440' ? '1920x1080' : '2560x1440';
                    updateConfig((cur) => ({ ...(cur || config), stageResolution: nextRes }));
                  }}
                  title="Tukar resolusi kanvas utama & OBS Browser Source (1080p / 1440p)"
                  className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded bg-[#0A0A0C] border border-white/[0.12] hover:border-[#D7FF00]/60 text-zinc-200 transition cursor-pointer"
                >
                  {getStageOutputSize(config).label} • 60FPS
                </button>
              </div>
            </div>

            {/* 16:9 Program Canvas */}
            <div data-um-dark="1" className="relative w-full">
              <OverlayStage
                config={config}
                backdrop={backdrop}
                customBackdropUrl={customBackdropUrl}
                showSafeZones={showSafeZones}
                loopPaused={loopPaused}
                stingerRunKey={stingerRunKey}
                activeSceneId={config.activeSceneId}
                selectedLayerKey={editingSponsorImgId ? 'sponsor-img' : selectedSourceId || ''}
                previewSponsorId={editingSponsorImgId}
                onSelectLayer={handleStageSelectLayer}
                onActiveSponsorChange={setActiveSponsorIdx}
                onStingerActiveChange={setStingerActive}
                onUpdateLoopTransform={handleUpdateLogoTransform}
                onUpdateSponsorTransform={handleUpdateSponsorTransform}
                onUpdateSource={handleUpdateSource}
                elimNoticeEvent={elimNotice}
              />
              {(() => {
                const studioSelectedPmgcKey =
                  inspectorFocus === 'source' && !editingSponsorImgId && selectedSourceObj
                    ? isPmgcWidgetSourceType(selectedSourceObj.type)
                      ? PMGC_LAYER_SPEC_BY_TYPE[selectedSourceObj.type].widgetKey
                      : null
                    : null;
                const activeEditWidgetKey = pmgcPinnedWidgetKey || studioSelectedPmgcKey || null;
                const suppressLiveBanner = Boolean(
                  pmgcTestEvent ||
                    (activeEditWidgetKey &&
                      activeEditWidgetKey !== 'statusPill' &&
                      activeEditWidgetKey !== 'liveSidebar' &&
                      activeEditWidgetKey !== 'top4Endgame')
                );
                return (
                  <>
                    <RemotePmgcOverlayLayer
                      mode="stage"
                      config={config}
                      activeSceneId={config.activeSceneId}
                      pinnedWidgetKey={pmgcPinnedWidgetKey}
                      suppressedWidgetKey={activeEditWidgetKey}
                      suppressBanner={suppressLiveBanner}
                      resetSignal={pmgcResetSignal}
                      onClearPin={() => handleTogglePinPmgcWidget(null)}
                      wwcdBumperEvent={wwcdBumperEvent}
                      onClearWwcdBumper={() => setWwcdBumperEvent(null)}
                      overallReplaySignal={overallReplaySignal}
                      overallInteractiveEdit={
                        inspectorFocus === 'source' &&
                        !editingSponsorImgId &&
                        selectedSourceObj?.type === OVERALL_RANKING_SOURCE_TYPE
                      }
                      selectedOverallBlock={selectedOverallBlock}
                      onSelectOverallBlock={(blk) => {
                        setSelectedOverallBlock(blk);
                        const ovSrc = activeSources.find((s) => s?.type === OVERALL_RANKING_SOURCE_TYPE);
                        if (ovSrc) focusSourceById(ovSrc.id, null);
                      }}
                      onChangeOverallStyle={handleUpdateOverallRankingSource}
                      todaysMatchesReplaySignal={todaysMatchesReplaySignal}
                      todaysMatchesInteractiveEdit={
                        inspectorFocus === 'source' &&
                        !editingSponsorImgId &&
                        selectedSourceObj?.type === TODAYS_MATCHES_SOURCE_TYPE
                      }
                      onChangeTodaysMatchesStyle={handleUpdateTodaysMatchesSource}
                      iklanBreaktimeReplaySignal={iklanBreaktimeReplaySignal}
                      iklanBreaktimeInteractiveEdit={
                        inspectorFocus === 'source' &&
                        !editingSponsorImgId &&
                        selectedSourceObj?.type === IKLAN_BREAKTIME_SOURCE_TYPE
                      }
                      onChangeIklanBreaktimeStyle={handleUpdateIklanBreaktimeSource}
                    />
                    <PmgcWidgetPreviewLayer
                      widgets={config.overlayWidgets}
                      pinnedWidgetKey={pmgcPinnedWidgetKey}
                      studioSelectedWidgetKey={studioSelectedPmgcKey}
                      testEvent={pmgcTestEvent}
                      onUpdateWidgetOffset={handleUpdatePmgcWidgetOffset}
                      onCloseTestEvent={() => setPmgcTestEvent(null)}
                    />
                  </>
                );
              })()}
            </div>
          </div>

          {/* OBS Studio Classic Dock Bar: Scenes | Sources | Controls */}
          <div
            className={`relative z-30 w-full max-w-[960px] mx-auto grid grid-cols-1 ${
              isDerhakaMaster ? 'md:grid-cols-[1fr_1.35fr]' : 'md:grid-cols-[1fr_1.35fr_0.95fr]'
            } gap-2.5`}
          >
            {/* DOCK 1: SCENES (Ultramock flat list inside single 24px card) */}
            <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[24px] flex flex-col min-h-[210px] max-h-[250px] overflow-hidden">
              <div className="border-b border-white/[0.06] px-4 py-2 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    Scenes
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {(config.scenes || []).length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingScene((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full hover:bg-white/[0.07] text-[11px] font-medium text-zinc-300 hover:text-white transition cursor-pointer"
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

              <div className="p-2 min-h-0 overflow-y-auto space-y-0.5 flex-1">
                {(config.scenes || []).map((scene) => {
                  const isCurrent = config.activeSceneId === scene.id;
                  const isCopied = copiedSceneId === scene.id;
                  return (
                    <div
                      key={scene.id}
                      onClick={() => selectScene(scene.id)}
                      className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                        isCurrent
                          ? 'bg-[#D7FF00]/12 text-white font-semibold'
                          : 'hover:bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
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

            {/* DOCK 2: SOURCES (Ultramock flat layer stack inside single 24px card) */}
            <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[24px] flex flex-col min-h-[210px] max-h-[250px] overflow-visible relative">
              <div className="border-b border-white/[0.06] px-4 py-2 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 truncate">
                    Sources · {activeSceneObj?.name || 'Scene'}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                    {activeSources.length}
                  </span>
                </div>

                <div ref={addSourceMenuRef} className="relative flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleCraftSync}
                    title={
                      !craftSyncCfg.enabled
                        ? 'ON/OFF PhotoCraft Sync khusus untuk profile ini (lindungi design profile Salad)'
                        : craftHealth === 'ready'
                        ? 'PhotoCraft & Bridge bersambung — sedia Update Craft'
                        : craftHealth === 'no-pc'
                        ? 'Bridge aktif tetapi PhotoCraft Live MCP belum dibuka'
                        : craftHealth === 'no-bridge'
                        ? 'Craft Bridge terputus — klik "ScrimHub Craft Bridge" di Desktop'
                        : 'Menyemak sambungan PhotoCraft...'
                    }
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold transition cursor-pointer ${
                      craftSyncCfg.enabled
                        ? craftHealth === 'ready'
                          ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                          : craftHealth === 'no-pc'
                          ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                          : craftHealth === 'no-bridge'
                          ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                          : 'bg-zinc-800 border-white/15 text-zinc-200'
                        : 'bg-zinc-900 border-white/10 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {craftSyncCfg.enabled && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          craftHealth === 'ready'
                            ? 'bg-emerald-400'
                            : craftHealth === 'no-pc'
                            ? 'bg-amber-400'
                            : craftHealth === 'no-bridge'
                            ? 'bg-rose-400'
                            : 'bg-zinc-400 animate-pulse'
                        }`}
                      />
                    )}
                    Craft: {craftSyncCfg.enabled ? 'ON' : 'OFF'}
                  </button>
                  {craftSyncCfg.enabled && (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleCraftSyncMode}
                        title="Tukar mod sync: Art+Teks (sync sidebar + RECAP + masa M1-M5 + warna) atau Art sahaja"
                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold transition cursor-pointer ${
                          (craftSyncCfg.syncMode || 'art+text') === 'art+text'
                            ? 'bg-violet-500/20 border-violet-400/45 text-violet-200 hover:bg-violet-500/30'
                            : 'bg-zinc-900 border-white/15 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {(craftSyncCfg.syncMode || 'art+text') === 'art+text' ? 'Art+Teks' : 'Art'}
                      </button>
                      <button
                        type="button"
                        disabled={craftSyncBusy}
                        onClick={handleUpdateFromCraft}
                        title="Tarik Artboard 4 (Broadcast Overlay) -> Iklan Breaktime (kekal animasi GSAP, Sheets & WWCD)"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-[11px] font-bold text-sky-200 transition cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className={`w-3 h-3 ${craftSyncBusy ? 'animate-spin' : ''}`} />
                        {craftSyncBusy ? 'Sync...' : 'Update Craft'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-expanded={addSourceMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setAddSourceMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#D7FF00] hover:bg-[#e5ff47] text-[11px] font-bold text-zinc-950 transition cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Source
                  </button>
                  {craftSyncMsg && (
                    <div
                      role="status"
                      className={`absolute right-0 -bottom-8 z-50 px-2.5 py-1 rounded-lg border text-[10px] font-bold whitespace-nowrap shadow-2xl pointer-events-none ${
                        craftSyncKind === 'error'
                          ? 'bg-rose-950/95 border-rose-400/60 text-rose-200'
                          : craftSyncKind === 'warn'
                          ? 'bg-amber-950/95 border-amber-400/60 text-amber-200'
                          : craftSyncKind === 'ok'
                          ? 'bg-emerald-950/95 border-emerald-400/60 text-emerald-200'
                          : 'bg-zinc-950/95 border-sky-400/50 text-sky-200'
                      }`}
                    >
                      {craftSyncMsg}
                    </div>
                  )}

                  <input
                    ref={frameUploadInputRef}
                    type="file"
                    accept="image/png,image/svg+xml,image/webp,image/jpeg"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadImageSource(f, true);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={imageUploadInputRef}
                    type="file"
                    accept="image/png,image/svg+xml,image/webp,image/jpeg"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadImageSource(f, false);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={videoUploadInputRef}
                    type="file"
                    accept="video/mp4,video/webm"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadVideoSource(f);
                      e.target.value = '';
                    }}
                  />

                  {addSourceMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Tambah Source ke Scene Ini"
                      className="absolute right-0 bottom-full mb-1.5 w-60 max-h-[320px] overflow-y-auto rounded-xl bg-[#141418] border border-white/[0.16] shadow-[0_18px_48px_rgba(0,0,0,0.85)] p-1.5 z-[80] space-y-0.5"
                    >
                      <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                        Tambah Source ke Scene Ini
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAddSourceMenuOpen(false);
                          frameUploadInputRef.current?.click();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                        <span>Imej / Frame Scene (16:9)</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAddSourceMenuOpen(false);
                          videoUploadInputRef.current?.click();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        <span>Video Latar (MP4 / WebM)</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAddSourceMenuOpen(false);
                          imageUploadInputRef.current?.click();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                        <span>Imej / Logo Bebas</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('text')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Type className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>Teks / Tajuk Siaran</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('match-label')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Type className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                        <span>Label Match Live (Match 1/6)</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('elim-notification')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Bell className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>Notifikasi Eliminated</span>
                      </button>
                      <div className="my-1 border-t border-white/[0.08]" />
                      <div className="px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                        PMGC Live Overlays (/overlay)
                      </div>
                      {PMGC_NATIVE_LAYER_SPECS.map((spec) => (
                        <button
                          key={spec.type}
                          type="button"
                          role="menuitem"
                          onClick={() => handleAddSourceType(spec.type)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          {spec.type === 'pmgc-first-blood' ? (
                            <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          ) : spec.type === 'pmgc-most-kill' ? (
                            <Crosshair className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                          ) : spec.type === 'pmgc-throne-overtake' ? (
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : spec.type === 'pmgc-throne-crown' ? (
                            <Zap className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          ) : spec.type === 'pmgc-top4-endgame' ? (
                            <Trophy className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                          ) : (
                            <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          <span className="truncate">{spec.label}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('pmgc-wwcd-bumper')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">Animasi WWCD (Bumper)</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType(OVERALL_RANKING_SOURCE_TYPE)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-blue-200 hover:bg-blue-500/15 cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">Animasi Overall Ranking</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType(TODAYS_MATCHES_SOURCE_TYPE)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">Today&apos;s Matches</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType(IKLAN_BREAKTIME_SOURCE_TYPE)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-sky-200 hover:bg-sky-500/15 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="truncate">Iklan Breaktime</span>
                      </button>
                      {!isDerhakaMaster && (
                        <>
                          <div className="my-1 border-t border-white/[0.08]" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleAddSourceType('logo-loop')}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                            <span>Kotak Logo Sponsor Loop</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('standings')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Jadual Standings Live</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('ingame-standings')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                        <span>Teks Live · In-Game Standings</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('standings-frame-hud')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                        <span>Teks Live · Standings Match</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('corner')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span>Corner Badge Sponsor</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('ticker')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Ticker Bar Bawah</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSourceType('podium')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span>Podium Card Sponsor</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-2 min-h-0 overflow-y-auto space-y-0.5 flex-1 rounded-b-[24px]">
                {activeSources.length === 0 ? (
                  <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center px-4 gap-2 text-zinc-500">
                    <p className="text-xs leading-relaxed">
                      Tiada source dalam scene ini. Tekan{' '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAddSourceMenuOpen(true);
                        }}
                        className="text-[#D7FF00] font-semibold hover:underline cursor-pointer"
                      >
                        + Source
                      </button>{' '}
                      untuk tambah imej, frame scene, teks, atau overlay.
                    </p>
                  </div>
                ) : (
                  activeSources.map((src, idx) => {
                    const isSelected =
                      inspectorFocus === 'source' &&
                      selectedSourceId === src.id &&
                      !editingSponsorImgId;
                    const isOverTop =
                      dragOverSource?.id === src.id && dragOverSource.position === 'above';
                    const isOverBottom =
                      dragOverSource?.id === src.id && dragOverSource.position === 'below';
                    const pmgcSpecRow = PMGC_LAYER_SPEC_BY_TYPE[src.type];
                    const pmgcWidgetStyle = pmgcSpecRow
                      ? mergeOverlayWidgets(config.overlayWidgets)[pmgcSpecRow.widgetKey]
                      : null;
                    const scaleLabel = pmgcWidgetStyle
                      ? `${Math.round((pmgcWidgetStyle.scale ?? 1) * 100)}%`
                      : src.type === 'image' ||
                        src.type === 'video' ||
                        src.type === 'text' ||
                        src.type === 'match-label' ||
                        src.type === 'elim-notification' ||
                        src.type === 'standings'
                      ? `${Math.round((src.scale ?? 1) * 100)}%`
                      : null;

                    return (
                      <React.Fragment key={src.id}>
                        <div
                          draggable
                          onDragStart={(e) => {
                            setDraggingSourceId(src.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', src.id);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (!draggingSourceId || draggingSourceId === src.id) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos = e.clientY - rect.top < rect.height / 2 ? 'above' : 'below';
                            setDragOverSource({ id: src.id, position: pos });
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const draggedId =
                              draggingSourceId || e.dataTransfer?.getData('text/plain');
                            if (draggedId && draggedId !== src.id) {
                              reorderActiveSceneSource(
                                draggedId,
                                src.id,
                                dragOverSource?.position || 'above'
                              );
                            }
                            setDraggingSourceId(null);
                            setDragOverSource(null);
                          }}
                          onDragEnd={() => {
                            setDraggingSourceId(null);
                            setDragOverSource(null);
                          }}
                          onClick={() => focusSourceById(src.id, null)}
                          className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                            draggingSourceId === src.id ? 'opacity-40' : ''
                          } ${isOverTop ? 'border-t-2 border-t-[#D7FF00]' : ''} ${
                            isOverBottom ? 'border-b-2 border-b-[#D7FF00]' : ''
                          } ${
                            isSelected
                              ? 'bg-[#D7FF00]/12 text-white font-semibold'
                              : 'hover:bg-white/[0.04] text-zinc-300'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <GripVertical
                              className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 cursor-grab shrink-0"
                              title="Seret atas/bawah untuk susun layer"
                            />
                            {src.type === 'image' && src.dataUrl ? (
                              <img
                                src={src.dataUrl}
                                alt=""
                                className="w-5 h-5 rounded object-contain bg-black/50 border border-white/10 shrink-0"
                              />
                            ) : src.type === 'video' ? (
                              <Film className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                            ) : src.type === 'text' || src.type === 'match-label' ? (
                              <Type
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  src.type === 'match-label' ? 'text-[#D7FF00]' : 'text-sky-400'
                                }`}
                              />
                            ) : src.type === 'elim-notification' ? (
                              <Bell className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            ) : src.type === 'pmgc-first-blood' ? (
                              <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                            ) : src.type === 'pmgc-most-kill' ? (
                              <Crosshair className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                            ) : src.type === 'pmgc-throne-overtake' ? (
                              <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : src.type === 'pmgc-throne-crown' ? (
                              <Zap className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            ) : src.type === 'pmgc-top4-endgame' ? (
                              <Trophy className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                            ) : src.type === 'pmgc-status-pill' ? (
                              <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : src.type === 'pmgc-wwcd-bumper' ? (
                              <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : src.type === OVERALL_RANKING_SOURCE_TYPE ? (
                              <Trophy className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            ) : src.type === TODAYS_MATCHES_SOURCE_TYPE ? (
                              <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : src.type === IKLAN_BREAKTIME_SOURCE_TYPE ? (
                              <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            ) : src.type === 'standings' ||
                              src.type === 'ingame-standings' ||
                              src.type === 'standings-frame-hud' ? (
                              <Trophy
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  src.type === 'standings' ? 'text-amber-400' : 'text-[#D7FF00]'
                                }`}
                              />
                            ) : src.type === 'logo-loop' ? (
                              <Layers className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                            ) : (
                              <Sliders className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            )}
                            <span className="truncate">{src.name}</span>
                            {scaleLabel && (
                              <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                                {scaleLabel}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveActiveSceneSource(src.id, -1);
                              }}
                              aria-label={`Naikkan layer ${src.name}`}
                              title="Naikkan layer ke depan"
                              className="p-0.5 rounded text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeSources.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveActiveSceneSource(src.id, 1);
                              }}
                              aria-label={`Turunkan layer ${src.name}`}
                              title="Turunkan layer ke belakang"
                              className="p-0.5 rounded text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateSource(src.id, { visible: src.visible === false });
                              }}
                              aria-label={
                                src.visible === false
                                  ? `Tunjuk ${src.name}`
                                  : `Sembunyi ${src.name}`
                              }
                              className={`p-1 rounded transition cursor-pointer ${
                                src.visible !== false
                                  ? 'text-[#D7FF00] hover:bg-white/[0.08]'
                                  : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.08]'
                              }`}
                            >
                              {src.visible !== false ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeActiveSceneSource(src.id);
                              }}
                              aria-label={`Padam ${src.name}`}
                              className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Sub-layers sponsor jika Kotak Logo Sponsor wujud */}
                        {src.type === 'logo-loop' &&
                          (activeSceneConfig.sponsors || []).map((sp) => {
                            const isEditingThis =
                              inspectorFocus === 'source' && editingSponsorImgId === sp.id;
                            return (
                              <div
                                key={`${src.id}-${sp.id}`}
                                onClick={() => focusSourceById(src.id, sp.id)}
                                className={`ml-4 pl-2.5 pr-2 py-1 rounded-lg border flex items-center justify-between gap-1.5 text-[11px] transition cursor-pointer ${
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
                              </div>
                            );
                          })}
                      </React.Fragment>
                    );
                  })
                )}
              </div>
            </div>

            {/* DOCK 3: CONTROLS */}
            {!isDerhakaMaster && (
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

                <div className="p-2.5 min-h-0 overflow-y-auto flex flex-col justify-between gap-2 flex-1">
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

                    {(activeSceneObj?.kind === 'standings' ||
                      activeSceneObj?.kind === 'in-game-standings') && (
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
            )}
          </div>
        </section>

        {/* Horizontal Splitter Handle for Right Side Panel (Left/Right cursor resize) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar panel kanan Properties dan Standings"
          aria-valuemin={300}
          aria-valuemax={860}
          aria-valuenow={studioDockWidth}
          tabIndex={0}
          title="Seret kiri/kanan untuk ubah lebar panel • Double-click untuk reset (390px)"
          onPointerDown={handleDockResizeStart}
          onDoubleClick={() => updateStudioDockWidth(390)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              updateStudioDockWidth((w) => w + 24);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              updateStudioDockWidth((w) => w - 24);
            }
          }}
          className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize bg-[#0E0E12] hover:bg-[#D7FF00]/55 active:bg-[#D7FF00] transition-colors items-center justify-center select-none group focus:outline-none focus:bg-[#D7FF00]/55"
        >
          <span className="w-0.5 h-8 rounded-full bg-white/20 group-hover:bg-black/80 transition-colors" />
        </div>

        {/* Right: Context-Sensitive OBS Properties Inspector OR Compact Standings Dock */}
        <aside
          aria-label="Konfigurasi Overlay Studio"
          style={{ '--studio-dock-w': `${studioDockWidth}px` }}
          className="um-inspector flex flex-col min-h-0 shrink-0 w-full lg:w-[var(--studio-dock-w)] p-2 lg:pl-2.5"
        >
          <div className="um-inspector-header px-2.5 py-2 flex items-center justify-between gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Dock Kanan Studio"
              className="inline-flex flex-1 items-center"
            >
              <button
                type="button"
                role="tab"
                aria-selected={studioRightDockTab === 'properties'}
                onClick={() => setStudioRightDockTab('properties')}
                className={`flex-1 justify-center h-7 px-2.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5 transition cursor-pointer ${
                  studioRightDockTab === 'properties'
                    ? 'bg-gradient-to-b from-[#2c2c31] to-[#232327] text-white'
                    : 'text-white/40 hover:text-white/80'
                }`}
              >
                <Sliders className="w-3 h-3" />
                <span>Properties</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioRightDockTab === 'standings'}
                onClick={() => setStudioRightDockTab('standings')}
                className={`flex-1 justify-center h-7 px-2.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5 transition cursor-pointer ${
                  studioRightDockTab === 'standings'
                    ? 'bg-gradient-to-b from-[#2c2c31] to-[#232327] text-[#D7FF00]'
                    : 'text-white/40 hover:text-white/80'
                }`}
              >
                <Trophy className="w-3 h-3" />
                <span>Standings</span>
              </button>
            </div>
            <span className="hidden xl:inline text-[9px] font-mono uppercase tracking-wider text-white/40 truncate max-w-[82px]">
              {studioRightDockTab === 'standings'
                ? `${config.standings?.rows?.length || 0} TEAM`
                : activeSceneObj?.name || config.activeSceneId}
            </span>
          </div>

          {studioRightDockTab === 'standings' ? (
            <div className="um-card p-2.5 overflow-y-auto flex-1">
              <PanelErrorBoundary key={`dock-standings-${roomId}`} title="Standings Dock">
                {renderStandingsPanel({ allowSceneSwitch: true, compactDock: true })}
              </PanelErrorBoundary>
            </div>
          ) : (
            <div className="um-inspector-scroll py-0.5 pr-0.5 overflow-y-auto flex-1 space-y-2.5">
            {videoUploading && (
              <div className="rounded-lg bg-purple-500/15 border border-purple-500/35 px-3 py-2 text-xs text-purple-200 flex items-center justify-between gap-2">
                <span>Memuat naik video MP4/WebM ke awan OBS…</span>
              </div>
            )}
            {uploadError && (
              <div
                role="alert"
                className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-200 flex items-center justify-between gap-2"
              >
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  className="text-rose-300 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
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
                    : selectedSourceObj
                    ? `Source · ${selectedSourceObj.name}`
                    : 'Tiada Source Dipilih'}
                </div>
              </div>
              {editingSponsorImgId ? (
                <button
                  type="button"
                  onClick={() => focusSourceById(selectedSourceObj?.id || null, null)}
                  className="px-2 py-1 rounded bg-[#D7FF00]/15 border border-[#D7FF00]/40 text-[10px] font-bold text-[#D7FF00] shrink-0 cursor-pointer"
                >
                  Auto Loop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    inspectorFocus === 'scene'
                      ? focusSourceById(activeSources[0]?.id || null, null)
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
                {isDerhakaMaster &&
                  (activeSceneObj.id === 'in-game-standings' ||
                    activeSceneObj.kind === 'in-game-standings' ||
                    activeSources.some((s) => s.type === 'ingame-standings')) &&
                  renderMaster1AccentColorCard()}
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Klik mana-mana layer <strong>PMGC / Side Ranking</strong> di dock{' '}
                  <strong className="text-[#D7FF00]">SOURCES</strong> untuk edit warna, font, posisi &amp; Pin ke OBS.
                </p>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Untuk masukkan <strong>Frame Scene / Gambar / Logo</strong> buatan sendiri,
                  tekan <strong className="text-[#D7FF00]">+ Source</strong> di dock{' '}
                  <strong>Sources</strong>.
                </p>
                <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                  <a
                    href={buildObsUrl(config, 'all', obsOrigin, activeSceneObj.id, roomId, obsForceLocal)}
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
                            Seret di skrin atau guna slider bawah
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

                    <UmSlider
                      label="Saiz Imej Logo"
                      valueText={`${scalePct}%`}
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
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <UmSlider
                        label="Offset X"
                        valueText={`${sp.imgOffsetX || 0}px`}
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
                      />
                      <UmSlider
                        label="Offset Y"
                        valueText={`${sp.imgOffsetY || 0}px`}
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
                      />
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
                      {!isDerhakaMaster && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('sponsors')}
                          className="px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                        >
                          Urus Semua
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : !selectedSourceObj ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-4 text-center space-y-2.5">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Belum ada source dipilih dalam scene <strong>{activeSceneObj?.name}</strong>.
                  Tekan <strong>+ Source</strong> di dock <strong>Sources</strong> untuk tambah
                  frame scene, gambar/logo, atau teks.
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => frameUploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.12] hover:border-white/[0.24] text-xs font-semibold text-zinc-200 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Upload Frame Scene
                  </button>
                  <button
                    type="button"
                    onClick={() => videoUploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141418] border border-purple-500/40 hover:border-purple-400 text-xs font-semibold text-purple-200 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-purple-400" />
                    Upload Video MP4
                  </button>
                  <button
                    type="button"
                    onClick={() => imageUploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D7FF00] text-zinc-950 text-xs font-bold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload Imej/Logo
                  </button>
                </div>
              </div>
            ) : selectedSourceObj.type === 'image' || selectedSourceObj.type === 'video' ? (
              (() => {
                const isVideoSource = selectedSourceObj.type === 'video';
                return (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-11 h-11 rounded-lg bg-[#070709] border border-white/[0.12] flex items-center justify-center overflow-hidden shrink-0">
                    {isVideoSource ? (
                      <Film className="w-5 h-5 text-purple-400" />
                    ) : selectedSourceObj.dataUrl ? (
                      <img
                        src={selectedSourceObj.dataUrl}
                        alt={selectedSourceObj.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <ImagePlus className="w-4 h-4 text-zinc-500" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="block text-[10px] font-mono uppercase text-zinc-500 mb-0.5">
                      Nama Layer
                    </label>
                    <input
                      type="text"
                      value={selectedSourceObj.name}
                      maxLength={32}
                      onChange={(e) =>
                        handleUpdateSource(selectedSourceObj.id, { name: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSource(selectedSourceObj.id, {
                        isFrame: true,
                        baseW: 1920,
                        baseH: 1080,
                        xPct: 50,
                        yPct: 50,
                        scale: 1,
                      })
                    }
                    className="px-2.5 py-1 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-200 cursor-pointer"
                  >
                    Penuh 16:9
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSource(selectedSourceObj.id, { xPct: 50, yPct: 50 })
                    }
                    className="px-2.5 py-1 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-200 cursor-pointer"
                  >
                    Tengah Canvas
                  </button>
                  <button
                    type="button"
                    onClick={() => sendSourceToBack(selectedSourceObj.id)}
                    className="px-2.5 py-1 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-200 cursor-pointer"
                  >
                    Hantar Belakang
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSource(selectedSourceObj.id, {
                        scale: 1,
                        opacity: 1,
                        xPct: 50,
                        yPct: 50,
                      })
                    }
                    className="px-2.5 py-1 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Reset 100%
                  </button>
                </div>

                {isVideoSource && (
                  <div className="space-y-2 rounded-lg bg-[#070709] border border-white/[0.08] p-2.5">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-zinc-500 mb-1">
                        URL Video (.mp4 / .webm)
                      </label>
                      <input
                        type="url"
                        value={
                          selectedSourceObj.videoUrl &&
                          !selectedSourceObj.videoUrl.startsWith('blob:')
                            ? selectedSourceObj.videoUrl
                            : ''
                        }
                        placeholder="https://...mp4 (automatik diisi bila upload)"
                        onChange={(e) =>
                          handleUpdateSource(selectedSourceObj.id, {
                            videoUrl: e.target.value.trim() || null,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedSourceObj.loop !== false}
                          onChange={(e) =>
                            handleUpdateSource(selectedSourceObj.id, { loop: e.target.checked })
                          }
                          className="accent-[#D7FF00] cursor-pointer"
                        />
                        Loop Berulang
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedSourceObj.isFrame !== false}
                          onChange={(e) =>
                            handleUpdateSource(selectedSourceObj.id, { isFrame: e.target.checked })
                          }
                          className="accent-[#D7FF00] cursor-pointer"
                        />
                        Isi Penuh 16:9
                      </label>
                    </div>
                  </div>
                )}

                <UmSlider
                  label="Saiz"
                  valueText={`${Math.round((selectedSourceObj.scale ?? 1) * 100)}%`}
                  min={0.1}
                  max={4.0}
                  step={0.02}
                  value={selectedSourceObj.scale ?? 1}
                  onChange={(e) =>
                    handleUpdateSource(
                      selectedSourceObj.id,
                      { scale: Number(e.target.value) },
                      { immediateRemote: false }
                    )
                  }
                />

                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Posisi X"
                    valueText={`${Math.round((selectedSourceObj.xPct ?? 50) * 10) / 10}%`}
                    min={-10}
                    max={110}
                    step={0.5}
                    value={selectedSourceObj.xPct ?? 50}
                    onChange={(e) =>
                      handleUpdateSource(
                        selectedSourceObj.id,
                        { xPct: Number(e.target.value) },
                        { immediateRemote: false }
                      )
                    }
                  />
                  <UmSlider
                    label="Posisi Y"
                    valueText={`${Math.round((selectedSourceObj.yPct ?? 50) * 10) / 10}%`}
                    min={-10}
                    max={110}
                    step={0.5}
                    value={selectedSourceObj.yPct ?? 50}
                    onChange={(e) =>
                      handleUpdateSource(
                        selectedSourceObj.id,
                        { yPct: Number(e.target.value) },
                        { immediateRemote: false }
                      )
                    }
                  />
                </div>

                <UmSlider
                  label="Opacity"
                  valueText={`${Math.round((selectedSourceObj.opacity ?? 1) * 100)}%`}
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={selectedSourceObj.opacity ?? 1}
                  onChange={(e) =>
                    handleUpdateSource(
                      selectedSourceObj.id,
                      { opacity: Number(e.target.value) },
                      { immediateRemote: false }
                    )
                  }
                />

                <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                  <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-xs font-medium text-zinc-200 cursor-pointer">
                    {isVideoSource ? (
                      <Film className="w-3.5 h-3.5 text-purple-400" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-[#D7FF00]" />
                    )}
                    {isVideoSource ? 'Ganti Video MP4' : 'Ganti Imej'}
                    <input
                      type="file"
                      accept={
                        isVideoSource
                          ? 'video/mp4,video/webm'
                          : 'image/png,image/svg+xml,image/webp,image/jpeg'
                      }
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          if (isVideoSource) {
                            handleReplaceSourceVideo(selectedSourceObj.id, f);
                          } else {
                            handleReplaceSourceImage(selectedSourceObj.id, f);
                          }
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removeActiveSceneSource(selectedSourceObj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Padam
                  </button>
                </div>
              </div>
                );
              })()
            ) : selectedSourceObj.type === 'elim-notification' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-white truncate">
                      Notifikasi Eliminated
                    </span>
                    <span className="block text-[11px] text-zinc-400">
                      Pratonton panduan aktif di Stage semasa layer dipilih
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('anim-studio')}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/40 text-[#D7FF00] text-[11px] font-bold transition cursor-pointer"
                      title="Buka halaman khas Animation Studio untuk edit bentuk, warna & timing"
                    >
                      <Film className="w-3 h-3" />
                      <span>Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const sampleRow = (config.standings?.rows || []).find((r) => r?.logoUrl) || {
                          id: 'preview-elim',
                          slot: 7,
                          teamName: 'MENA #1',
                          kills: 11,
                        };
                        triggerEliminatedNotice(
                          { ...sampleRow, kills: Math.max(11, Number(sampleRow.kills) || 11) },
                          7
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold transition cursor-pointer shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      Uji Animasi
                    </button>
                  </div>
                </div>

                {/* Preset Animasi */}
                <div>
                  <span className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                    Preset Animasi
                  </span>
                  <div className="space-y-1.5">
                    {ELIM_ANIM_PRESETS.map((preset) => {
                      const active = (selectedSourceObj.animPreset || 'pmgc-crimson') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            const sampleRow = (config.standings?.rows || []).find(
                              (r) => r?.logoUrl
                            ) || {
                              id: 'preview-elim',
                              slot: 7,
                              teamName: 'MENA #1',
                              kills: 11,
                            };
                            handleUpdateSource(selectedSourceObj.id, {
                              animPreset: preset.id,
                              pmgcCrimsonSeeded: true,
                              ...(preset.id === 'pmgc-crimson' && selectedSourceObj.yPct === 11.3
                                ? { yPct: 18.5 }
                                : {}),
                            });
                            triggerEliminatedNotice(
                              { ...sampleRow, kills: Math.max(11, Number(sampleRow.kills) || 11) },
                              7
                            );
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border transition cursor-pointer ${
                            active
                              ? 'bg-[#D7FF00]/12 border-[#D7FF00]/60 text-white'
                              : 'bg-[#121216] border-white/[0.08] hover:border-white/[0.18] text-zinc-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{preset.label}</span>
                            {active && (
                              <span className="text-[10px] font-mono font-bold text-[#D7FF00]">
                                AKTIF
                              </span>
                            )}
                          </div>
                          <span className="block text-[10px] text-zinc-400 mt-0.5">
                            {preset.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Picker for PMGC Official + Custom PNG Banner Upload for Custom Presets */}
                {(selectedSourceObj.animPreset || 'pmgc-crimson') === 'pmgc-crimson' ? (
                  <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-zinc-200">
                        Warna Banner Notifikasi
                      </span>
                      <span className="font-mono text-[10px] uppercase text-zinc-400">
                        {selectedSourceObj.primaryColor || '#CF1C27'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <input
                        type="color"
                        aria-label="Pilih warna banner notifikasi"
                        value={selectedSourceObj.primaryColor || '#CF1C27'}
                        onChange={(e) =>
                          handleUpdateSource(
                            selectedSourceObj.id,
                            { primaryColor: e.target.value },
                            { immediateRemote: false }
                          )
                        }
                        className="w-8 h-7 rounded bg-transparent border border-white/15 cursor-pointer shrink-0"
                      />
                      {PMGC_ELIM_COLOR_PRESETS.map((p) => {
                        const curHex = String(
                          selectedSourceObj.primaryColor || '#CF1C27'
                        ).toLowerCase();
                        const active = curHex === p.hex.toLowerCase();
                        return (
                          <button
                            key={p.hex}
                            type="button"
                            title={p.label}
                            aria-label={`Warna notifikasi ${p.label}`}
                            onClick={() =>
                              handleUpdateSource(selectedSourceObj.id, { primaryColor: p.hex })
                            }
                            className={`w-6 h-6 rounded-md border transition cursor-pointer ${
                              active
                                ? 'border-[#D7FF00] scale-110'
                                : 'border-white/20 hover:border-white/60'
                            }`}
                            style={{ backgroundColor: p.hex }}
                          />
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                      Menarik <strong>Logo Pasukan</strong>, <strong>Nama Team</strong>,{' '}
                      <strong>Kills</strong> &amp; <strong>#Rank</strong> secara automatik dari
                      jadual Standings apabila status ditukar ke <strong>OUT</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-300">
                      Design Banner (718×214 PNG)
                    </span>
                    {selectedSourceObj.dataUrl &&
                      selectedSourceObj.dataUrl !== diyEliminatedBanner && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateSource(selectedSourceObj.id, {
                              dataUrl: diyEliminatedBanner,
                            })
                          }
                          className="text-[10px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Reset Asal
                        </button>
                      )}
                  </div>

                  {/* Mini Visual Guide showing exact text slot positions over current banner */}
                  <div
                    className="relative w-full aspect-[718/214] rounded-lg overflow-hidden bg-[#070709] border border-white/[0.10]"
                    title="Kedudukan zon teks kekal di atas banner 718×214"
                  >
                    <img
                      src={selectedSourceObj.dataUrl || diyEliminatedBanner}
                      alt="Banner Eliminated"
                      className="w-full h-full object-fill"
                    />
                    {/* Zone 1: Eliminated / X ELIMS (68..428, 18..78) */}
                    <div
                      className="absolute border border-dashed border-[#D7FF00] bg-[#D7FF00]/15 flex items-center justify-center pointer-events-none"
                      style={{ left: '9.5%', top: '8.4%', width: '50.1%', height: '28%' }}
                    >
                      <span className="text-[8px] font-mono font-bold text-[#D7FF00] bg-black/80 px-1 rounded leading-tight">
                        Eliminated / ELIMS
                      </span>
                    </div>
                    {/* Zone 2: #Rank (78..206, 111..187) */}
                    <div
                      className="absolute border border-dashed border-sky-400 bg-sky-400/15 flex items-center justify-center pointer-events-none"
                      style={{ left: '10.9%', top: '51.9%', width: '17.8%', height: '35.5%' }}
                    >
                      <span className="text-[8px] font-mono font-bold text-sky-300 bg-black/80 px-1 rounded leading-tight">
                        #8
                      </span>
                    </div>
                    {/* Zone 3: Nama Team (342..667, 75..177) */}
                    <div
                      className="absolute border border-dashed border-rose-400 bg-rose-400/15 flex items-center justify-center pointer-events-none"
                      style={{ left: '47.6%', top: '35%', width: '45.3%', height: '47.7%' }}
                    >
                      <span className="text-[8px] font-mono font-bold text-rose-300 bg-black/80 px-1 rounded leading-tight">
                        NAMA TEAM
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-semibold text-zinc-100 transition cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                      <span>Upload Design</span>
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg,image/svg+xml"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleReplaceSourceImage(selectedSourceObj.id, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const dataUrl = buildElimBannerGuideDataUrl();
                        if (!dataUrl) return;
                        const a = document.createElement('a');
                        a.href = dataUrl;
                        a.download = 'elim-banner-guide-718x214.png';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                      }}
                      title="Muat turun fail PNG transparent 718×214 dengan zon posisi teks untuk designer"
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#D7FF00]/10 hover:bg-[#D7FF00]/20 border border-[#D7FF00]/35 text-xs font-semibold text-[#D7FF00] transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Guide PNG</span>
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-zinc-400">
                    Bagi fail <span className="font-mono text-zinc-300">Guide PNG (718×214)</span>{' '}
                    kepada designer — susun design ikut 3 kotak zon teks, sorok layer guide &amp;
                    export PNG transparent.
                  </p>
                  </div>
                )}

                {/* Transform Controls */}
                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Saiz"
                    valueText={`${Math.round((selectedSourceObj.scale ?? 1) * 100)}%`}
                    min={0.35}
                    max={2.5}
                    step={0.05}
                    value={selectedSourceObj.scale ?? 1}
                    onChange={(e) =>
                      handleUpdateSource(
                        selectedSourceObj.id,
                        { scale: Number(e.target.value) },
                        { immediateRemote: false }
                      )
                    }
                  />
                  <UmSlider
                    label="Opacity"
                    valueText={`${Math.round((selectedSourceObj.opacity ?? 1) * 100)}%`}
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={selectedSourceObj.opacity ?? 1}
                    onChange={(e) =>
                      handleUpdateSource(
                        selectedSourceObj.id,
                        { opacity: Number(e.target.value) },
                        { immediateRemote: false }
                      )
                    }
                  />
                  <UmSlider
                    label="Posisi X"
                    valueText={`${Math.round((selectedSourceObj.xPct ?? 50) * 10) / 10}%`}
                    min={4}
                    max={96}
                    step={0.5}
                    value={selectedSourceObj.xPct ?? 50}
                    onChange={(e) =>
                      handleUpdateSource(
                        selectedSourceObj.id,
                        { xPct: Number(e.target.value) },
                        { immediateRemote: false }
                      )
                    }
                  />
                  <UmSlider
                    label="Posisi Y"
                    valueText={`${Math.round((selectedSourceObj.yPct ?? 11.3) * 10) / 10}%`}
                    min={4}
                    max={96}
                    step={0.5}
                    value={selectedSourceObj.yPct ?? 11.3}
                    onChange={(e) =>
                      handleUpdateSource(
                        selectedSourceObj.id,
                        { yPct: Number(e.target.value) },
                        { immediateRemote: false }
                      )
                    }
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSource(selectedSourceObj.id, {
                        xPct: 50,
                        yPct:
                          (selectedSourceObj.animPreset || 'pmgc-crimson') === 'pmgc-crimson'
                            ? 18.5
                            : 11.3,
                        scale: 1,
                        opacity: 1,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    Tengah Atas (Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => removeActiveSceneSource(selectedSourceObj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Padam
                  </button>
                </div>
              </div>
            ) : selectedSourceObj.type === 'pmgc-wwcd-bumper' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-amber-400/25 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-xs font-black uppercase tracking-wider text-amber-300">
                      Animasi WWCD (Bumper)
                    </span>
                    <span className="block text-[11px] text-zinc-400 mt-0.5">
                      Dipacu automatik ke Stage, OBS &amp; Salad apabila tekan WIN / WWCD di Sheets.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUpdateSource(selectedSourceObj.id, { visible: selectedSourceObj.visible === false })}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border cursor-pointer shrink-0 ${
                      selectedSourceObj.visible !== false
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : 'bg-zinc-900 border-white/10 text-zinc-400'
                    }`}
                  >
                    {selectedSourceObj.visible !== false ? 'Aktif' : 'Sembunyi'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const rows = Array.isArray(config.standings?.rows) ? config.standings.rows : [];
                      const winner =
                        rows.find((r) => !r.hidden && Number(r.rank) === 1) ||
                        rows.find((r) => !r.hidden && (r.teamName || r.teamTag)) ||
                        null;
                      handleTriggerWwcdBumper({
                        teamId: winner?.id || 'wwcd-test',
                        slot: Number(winner?.slot) || 1,
                        tag: winner?.teamTag || winner?.teamName || 'WWCD',
                        name: winner?.teamName || winner?.teamTag || 'WINNER',
                        kills: Math.max(0, Number(winner?.kills) || 12),
                        match: `MATCH ${activeMatchIdx + 1}`,
                        logoUrl: winner?.logoUrl || '',
                      });
                    }}
                    className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Uji Animasi WWCD</span>
                  </button>
                  {wwcdBumperEvent && (
                    <button
                      type="button"
                      onClick={handleStopWwcdBumper}
                      className="h-8 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-xs font-bold cursor-pointer transition"
                    >
                      Henti
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('anim-studio')}
                    className="h-8 px-3 rounded-lg bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/40 text-[#D7FF00] text-xs font-bold cursor-pointer transition"
                  >
                    Edit Gaya WWCD →
                  </button>
                </div>
                <div className="flex justify-end pt-1 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => removeActiveSceneSource(selectedSourceObj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Padam Layer
                  </button>
                </div>
              </div>
            ) : selectedSourceObj.type === OVERALL_RANKING_SOURCE_TYPE ? (
              <OverallRankingEditorPanel
                config={config}
                sourceObj={selectedSourceObj}
                selectedBlock={selectedOverallBlock}
                onSelectBlock={setSelectedOverallBlock}
                onUpdateSource={(patch) => handleUpdateSource(selectedSourceObj.id, patch)}
                onRemoveSource={() => removeActiveSceneSource(selectedSourceObj.id)}
                onUpdateStyle={handleUpdateOverallRankingSource}
                onReplayReveal={handleTriggerOverallReveal}
                onOpenPlayerCutout={openPlayerCutoutForTop1}
                onUpdateStandingsRow={updateStandingsRow}
              />
            ) : selectedSourceObj.type === TODAYS_MATCHES_SOURCE_TYPE ? (
              <TodaysMatchesEditorPanel
                config={config}
                sourceObj={selectedSourceObj}
                roomId={roomId}
                onUpdateSource={(patch) => handleUpdateSource(selectedSourceObj.id, patch)}
                onRemoveSource={() => removeActiveSceneSource(selectedSourceObj.id)}
                onUpdateStyle={handleUpdateTodaysMatchesSource}
                onReplayReveal={handleTriggerTodaysMatchesReveal}
              />
            ) : selectedSourceObj.type === IKLAN_BREAKTIME_SOURCE_TYPE ? (
              <IklanBreaktimeEditorPanel
                config={config}
                sourceObj={selectedSourceObj}
                roomId={roomId}
                onUpdateSource={(patch) => handleUpdateSource(selectedSourceObj.id, patch)}
                onRemoveSource={() => removeActiveSceneSource(selectedSourceObj.id)}
                onUpdateStyle={handleUpdateIklanBreaktimeSource}
                onReplayReveal={handleTriggerIklanBreaktimeReveal}
              />
            ) : isPmgcWidgetSourceType(selectedSourceObj.type) ? (
              <div className="space-y-2.5">
                <PmgcWidgetsEditorPanel
                  singleLayerMode
                  titleOverride={PMGC_LAYER_SPEC_BY_TYPE[selectedSourceObj.type].label}
                  overlayWidgets={config.overlayWidgets}
                  standings={config.standings}
                  selectedWidgetKey={PMGC_LAYER_SPEC_BY_TYPE[selectedSourceObj.type].widgetKey}
                  pinnedWidgetKey={pmgcPinnedWidgetKey}
                  onTogglePinWidget={handleTogglePinPmgcWidget}
                  onTestTrigger={handleTestTriggerPmgcWidget}
                  onChangeWidgets={handleChangePmgcWidgets}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeActiveSceneSource(selectedSourceObj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Padam Layer
                  </button>
                </div>
              </div>
            ) : selectedSourceObj.type === 'text' || selectedSourceObj.type === 'match-label' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                {selectedSourceObj.type === 'match-label' ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-[11px] text-zinc-400">Label Match Live</span>
                      <span className="block text-sm font-bold text-white truncate">
                        {config.standings?.matchLabel || 'Match 1 / 6'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('standings')}
                      className="px-2.5 py-1 rounded bg-[#D7FF00] text-zinc-950 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Edit Match →
                    </button>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Teks Siaran</label>
                    <input
                      type="text"
                      value={selectedSourceObj.text || ''}
                      maxLength={80}
                      onChange={(e) =>
                        handleUpdateSource(selectedSourceObj.id, {
                          text: e.target.value,
                          name: e.target.value.slice(0, 22) || 'Teks',
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <UmSlider
                    label="Saiz"
                    valueText={`${Math.round((selectedSourceObj.scale ?? 1) * 100)}%`}
                    min={0.3}
                    max={3.5}
                    step={0.05}
                    value={selectedSourceObj.scale ?? 1}
                    onChange={(e) =>
                      handleUpdateSource(selectedSourceObj.id, { scale: Number(e.target.value) })
                    }
                  />
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Warna Teks</span>
                      <span className="font-mono">{selectedSourceObj.color || '#FFFFFF'}</span>
                    </div>
                    <input
                      type="color"
                      value={selectedSourceObj.color || '#FFFFFF'}
                      onChange={(e) =>
                        handleUpdateSource(selectedSourceObj.id, { color: e.target.value })
                      }
                      className="w-full h-8 rounded bg-[#141418] border border-white/[0.10] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSourceObj.bgEnabled !== false}
                      onChange={(e) =>
                        handleUpdateSource(selectedSourceObj.id, { bgEnabled: e.target.checked })
                      }
                      className="accent-[#D7FF00]"
                    />
                    Latar Kotak
                  </label>
                  {selectedSourceObj.bgEnabled !== false && (
                    <input
                      type="color"
                      value={selectedSourceObj.bgColor || '#0A0A0C'}
                      onChange={(e) =>
                        handleUpdateSource(selectedSourceObj.id, { bgColor: e.target.value })
                      }
                      className="w-16 h-7 rounded bg-[#141418] border border-white/[0.10] cursor-pointer"
                    />
                  )}
                </div>

                <div className="flex justify-end pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => removeActiveSceneSource(selectedSourceObj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Padam Teks
                  </button>
                </div>
              </div>
            ) : selectedSourceObj.type === 'standings' ||
              selectedSourceObj.type === 'ingame-standings' ||
              selectedSourceObj.type === 'standings-frame-hud' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">
                    {selectedSourceObj.type === 'ingame-standings'
                      ? 'Teks Live · In-Game Standings'
                      : selectedSourceObj.type === 'standings-frame-hud'
                      ? 'Teks Live · Standings Match'
                      : 'Jadual Standings Live'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('standings')}
                    className="px-2.5 py-1 rounded bg-[#D7FF00] text-zinc-950 text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    Edit Mata →
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Saiz"
                    valueText={`${Math.round(
                      (selectedSourceObj.scale ??
                        (selectedSourceObj.type === 'standings' ? 0.85 : 1)) * 100
                    )}%`}
                    min={0.25}
                    max={selectedSourceObj.type === 'ingame-standings' ? 2.5 : 1.5}
                    step={0.05}
                    value={
                      selectedSourceObj.scale ??
                      (selectedSourceObj.type === 'standings' ? 0.85 : 1)
                    }
                    onChange={(e) =>
                      handleUpdateSource(selectedSourceObj.id, { scale: Number(e.target.value) })
                    }
                  />
                  <UmSlider
                    label="Opacity"
                    valueText={`${Math.round((selectedSourceObj.opacity ?? 1) * 100)}%`}
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={selectedSourceObj.opacity ?? 1}
                    onChange={(e) =>
                      handleUpdateSource(selectedSourceObj.id, { opacity: Number(e.target.value) })
                    }
                  />
                </div>

                {selectedSourceObj.type === 'ingame-standings' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <UmSlider
                        label="Posisi X"
                        ariaLabel="Posisi X In-Game Standings"
                        valueText={`${Math.round((selectedSourceObj.xPct ?? 50) * 100) / 100}%`}
                        min={-60}
                        max={160}
                        step={0.1}
                        value={selectedSourceObj.xPct ?? 50}
                        onChange={(e) =>
                          handleUpdateSource(
                            selectedSourceObj.id,
                            { xPct: Number(e.target.value) },
                            { immediateRemote: false }
                          )
                        }
                      />
                      <UmSlider
                        label="Posisi Y"
                        ariaLabel="Posisi Y In-Game Standings"
                        valueText={`${Math.round((selectedSourceObj.yPct ?? 50) * 100) / 100}%`}
                        min={-60}
                        max={160}
                        step={0.1}
                        value={selectedSourceObj.yPct ?? 50}
                        onChange={(e) =>
                          handleUpdateSource(
                            selectedSourceObj.id,
                            { yPct: Number(e.target.value) },
                            { immediateRemote: false }
                          )
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] text-zinc-400">
                        Seret di Stage atau tekan butang Rapat untuk 0px gap
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const rect = getInGameStandingsRect(config, { ...selectedSourceObj, xPct: 50, yPct: 50 });
                            const dxPct = ((STAGE_WIDTH - (rect.cx + rect.halfW)) / STAGE_WIDTH) * 100;
                            const dyPct = ((STAGE_HEIGHT - (rect.cy + rect.halfH)) / STAGE_HEIGHT) * 100;
                            handleUpdateSource(
                              selectedSourceObj.id,
                              {
                                xPct: Math.round((50 + dxPct) * 100) / 100,
                                yPct: Math.round((50 + dyPct) * 100) / 100,
                              },
                              { immediateRemote: true, flushNow: true }
                            );
                          }}
                          title="Rapatkan tepi kanan & bawah Side Ranking tepat ke 0px (selaras 1080p/1440p)"
                          className="px-2 py-0.5 rounded bg-[#D7FF00] hover:bg-[#c5ea00] text-[10px] font-bold text-zinc-950 cursor-pointer shrink-0"
                        >
                          Rapat Kanan-Bawah
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateSource(selectedSourceObj.id, {
                              xPct: 50,
                              yPct: 50,
                              scale: 1,
                              opacity: 1,
                            })
                          }
                          className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-zinc-200 cursor-pointer shrink-0"
                        >
                          Reset Posisi
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {selectedSourceObj.type === 'ingame-standings' &&
                  isDerhakaMaster &&
                  renderMaster1AccentColorCard()}

                {selectedSourceObj.type === 'ingame-standings' &&
                  !isDerhakaMaster &&
                  (() => {
                    const linkedFrameSrc =
                      activeSources.find((s) => s.id === 'src-frame-ingame-standings') ||
                      activeSources.find((s) => s.type === 'image' && s.isFrame) ||
                      null;
                    const framePreviewUrl = linkedFrameSrc?.dataUrl || diyIngameStandingsFrame;
                    const isCustomFrame =
                      linkedFrameSrc?.dataUrl &&
                      linkedFrameSrc.dataUrl !== diyIngameStandingsFrame;
                    return (
                      <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-zinc-300">
                            Design Frame Side Ranking (1920×1080)
                          </span>
                          {isCustomFrame && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSource(linkedFrameSrc.id, {
                                  dataUrl: diyIngameStandingsFrame,
                                })
                              }
                              className="text-[10px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                            >
                              Reset Asal
                            </button>
                          )}
                        </div>

                        {/* Cropped visual mini-guide showing right sidebar 3 columns (#1-#19) */}
                        <div className="flex items-stretch gap-2.5">
                          <div
                            className="relative w-[96px] shrink-0 aspect-[267/757] rounded-lg overflow-hidden bg-[#070709] border border-white/[0.10]"
                            title="Zon kolum Side Ranking (#1–#19): RANK, NAMA TEAM, PTS"
                          >
                            <img
                              src={framePreviewUrl}
                              alt="Frame Side Ranking"
                              className="absolute max-w-none pointer-events-none"
                              style={{
                                width: '719.1%',
                                height: '142.5%',
                                right: 0,
                                top: '-41%',
                              }}
                            />
                            {/* Header zone (y: 313..396 of 313..1070) */}
                            <div
                              className="absolute border border-dashed border-amber-400/80 bg-amber-400/10 flex items-center justify-center pointer-events-none"
                              style={{ left: '0.5%', top: '0%', width: '99%', height: '11%' }}
                            >
                              <span className="text-[7px] font-mono font-bold text-amber-300 bg-black/80 px-1 rounded">
                                HEADER
                              </span>
                            </div>
                            {/* RANK col */}
                            <div
                              className="absolute border border-dashed border-[#D7FF00] bg-[#D7FF00]/12 flex items-center justify-center pointer-events-none"
                              style={{ left: '0.5%', top: '11.2%', width: '25.5%', height: '88%' }}
                            >
                              <span className="text-[7px] font-mono font-bold text-[#D7FF00] bg-black/80 px-0.5 rounded -rotate-90 whitespace-nowrap">
                                #1–#19
                              </span>
                            </div>
                            {/* TEAM col */}
                            <div
                              className="absolute border border-dashed border-sky-400 bg-sky-400/12 flex items-center justify-center pointer-events-none"
                              style={{ left: '27%', top: '11.2%', width: '48%', height: '88%' }}
                            >
                              <span className="text-[7px] font-mono font-bold text-sky-300 bg-black/80 px-0.5 rounded -rotate-90 whitespace-nowrap">
                                NAMA TEAM
                              </span>
                            </div>
                            {/* PTS col */}
                            <div
                              className="absolute border border-dashed border-rose-400 bg-rose-400/12 flex items-center justify-center pointer-events-none"
                              style={{ left: '76%', top: '11.2%', width: '23%', height: '88%' }}
                            >
                              <span className="text-[7px] font-mono font-bold text-rose-300 bg-black/80 px-0.5 rounded -rotate-90 whitespace-nowrap">
                                PTS
                              </span>
                            </div>
                          </div>

                          <div className="flex-1 flex flex-col justify-between gap-2 min-w-0">
                            <div className="space-y-1 text-[10px] leading-relaxed text-zinc-400">
                              <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-sm bg-[#D7FF00] shrink-0" />
                                <span>
                                  <strong className="text-zinc-200">RANK</strong>: #1–#19 dalam
                                  design
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-sm bg-sky-400 shrink-0" />
                                <span>
                                  <strong className="text-zinc-200">TEAM</strong>: Teks live (kiri)
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-sm bg-rose-400 shrink-0" />
                                <span>
                                  <strong className="text-zinc-200">PTS</strong>: Mata live (tengah)
                                </span>
                              </div>
                              <p className="text-zinc-500 pt-1">
                                19 baris pada kanvas{' '}
                                <span className="font-mono text-zinc-300">1920×1080</span> PNG
                                transparent.
                              </p>
                            </div>

                            <div className="space-y-1.5">
                              <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-semibold text-zinc-100 transition cursor-pointer">
                                <Upload className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
                                <span>Upload Frame</span>
                                <input
                                  type="file"
                                  accept="image/png,image/webp,image/jpeg,image/svg+xml"
                                  className="sr-only"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      if (linkedFrameSrc) {
                                        handleReplaceSourceImage(linkedFrameSrc.id, file);
                                      } else {
                                        handleUploadImageSource(file, true);
                                      }
                                    }
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const dataUrl = buildSideRankingGuideDataUrl();
                                  if (!dataUrl) return;
                                  const a = document.createElement('a');
                                  a.href = dataUrl;
                                  a.download = 'side-ranking-guide-1920x1080.png';
                                  document.body.appendChild(a);
                                  a.click();
                                  document.body.removeChild(a);
                                }}
                                title="Muat turun fail PNG transparent 1920×1080 dengan 19 baris & zon kolum untuk designer"
                                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#D7FF00]/10 hover:bg-[#D7FF00]/20 border border-[#D7FF00]/35 text-xs font-semibold text-[#D7FF00] transition cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5 shrink-0" />
                                <span>Guide PNG (1920×1080)</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
              </div>
            ) : selectedSourceObj.type === 'corner' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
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

                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Hold"
                    valueText={`${activeSceneConfig.loop.cornerDurationSec}s`}
                    min={2}
                    max={15}
                    step={0.5}
                    value={activeSceneConfig.loop.cornerDurationSec}
                    onChange={(e) =>
                      updateActiveSceneLoop({ cornerDurationSec: Number(e.target.value) })
                    }
                  />
                  <UmSlider
                    label="Saiz"
                    valueText={`${Math.round((activeSceneConfig.loop.cornerScale ?? 1) * 100)}%`}
                    min={0.35}
                    max={2.2}
                    step={0.05}
                    value={activeSceneConfig.loop.cornerScale ?? 1}
                    onChange={(e) =>
                      updateActiveSceneLoop({ cornerScale: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            ) : selectedSourceObj.type === 'ticker' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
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

                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Kelajuan"
                    valueText={`${activeSceneConfig.loop.tickerSpeed} px/s`}
                    min={50}
                    max={220}
                    step={10}
                    value={activeSceneConfig.loop.tickerSpeed}
                    onChange={(e) =>
                      updateActiveSceneLoop({ tickerSpeed: Number(e.target.value) })
                    }
                  />
                  <UmSlider
                    label="Saiz"
                    valueText={`${Math.round((activeSceneConfig.loop.tickerScale ?? 1) * 100)}%`}
                    min={0.35}
                    max={1.5}
                    step={0.05}
                    value={activeSceneConfig.loop.tickerScale ?? 1}
                    onChange={(e) =>
                      updateActiveSceneLoop({ tickerScale: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            ) : selectedSourceObj.type === 'podium' ? (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-2.5">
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

                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Hold"
                    valueText={`${activeSceneConfig.loop.podiumDurationSec}s`}
                    min={3}
                    max={15}
                    step={0.5}
                    value={activeSceneConfig.loop.podiumDurationSec}
                    onChange={(e) =>
                      updateActiveSceneLoop({ podiumDurationSec: Number(e.target.value) })
                    }
                  />
                  <UmSlider
                    label="Saiz"
                    valueText={`${Math.round((activeSceneConfig.loop.podiumScale ?? 1) * 100)}%`}
                    min={0.35}
                    max={2.2}
                    step={0.05}
                    value={activeSceneConfig.loop.podiumScale ?? 1}
                    onChange={(e) =>
                      updateActiveSceneLoop({ podiumScale: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Kotak Logo Loop
                  </span>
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

                <div className="grid grid-cols-2 gap-2">
                  <UmSlider
                    label="Hold"
                    valueText={`${activeSceneConfig.loop.logoDurationSec ?? 3.2}s`}
                    min={1.5}
                    max={12}
                    step={0.5}
                    value={activeSceneConfig.loop.logoDurationSec ?? 3.2}
                    onChange={(e) =>
                      updateActiveSceneLoop({ logoDurationSec: Number(e.target.value) })
                    }
                  />
                  <UmSlider
                    label="Saiz Kotak"
                    valueText={`${Math.round((activeSceneConfig.loop.logoStageScale ?? 0.88) * 100)}%`}
                    min={0.25}
                    max={2.5}
                    step={0.05}
                    value={activeSceneConfig.loop.logoStageScale ?? 0.88}
                    onChange={(e) =>
                      updateActiveSceneLoop({ logoStageScale: Number(e.target.value) })
                    }
                  />
                  <UmSlider
                    label="Posisi X"
                    valueText={`${activeSceneConfig.loop.logoStageX ?? 54}%`}
                    min={4}
                    max={96}
                    step={1}
                    value={activeSceneConfig.loop.logoStageX ?? 54}
                    onChange={(e) => updateActiveSceneLoop({ logoStageX: Number(e.target.value) })}
                  />
                  <UmSlider
                    label="Posisi Y"
                    valueText={`${activeSceneConfig.loop.logoStageY ?? 89}%`}
                    min={4}
                    max={96}
                    step={1}
                    value={activeSceneConfig.loop.logoStageY ?? 89}
                    onChange={(e) => updateActiveSceneLoop({ logoStageY: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
          </div>
          )}
        </aside>
          </div>

          {/* FEATURE 1: OVERVIEW & PROFILES (Vercel Overview + Projects Dashboard) */}
          {activeTab === 'profiles' && (() => {
            const liveSorted = computeStandingsSorted(config.standings);
            const leader = liveSorted[0] || null;
            const totalKillsAll = liveSorted.reduce((s, r) => s + (Number(r.kills) || 0), 0);
            const totalTeams = (config.standings?.rows || []).length;
            const filledMatchCount = standingsMatches.filter((m) =>
              Object.values(m.scores || {}).some(
                (sc) =>
                  Number(sc?.kills) > 0 ||
                  Number(sc?.bonusPts) !== 0 ||
                  (sc?.rank !== '' && sc?.rank !== null && sc?.rank !== undefined) ||
                  Boolean(sc?.eliminated)
              )
            ).length;
            return (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-profiles"
              className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6"
            >
              <div className="max-w-6xl mx-auto space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                      Overview &amp; Profiles
                    </h1>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Ringkasan sesi siaran semasa, status segerak OBS dan pengurus profile overlay.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-mono px-2.5 py-1 rounded-full border ${
                        gateHydrating
                          ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                          : 'border-white/[0.10] bg-[#111115] text-zinc-300'
                      }`}
                    >
                      {gateHydrating ? 'Sync Profile…' : `${userPresets.length} Profile`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCreateProfileForm((v) => !v)}
                      className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Profile Baru</span>
                    </button>
                  </div>
                </div>

                {/* Vercel-Style Active Production / Live Room Card */}
                <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.10] overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0F0F13]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          dbSyncState.status === 'error'
                            ? 'bg-rose-400'
                            : isLocalOnlyMode
                            ? 'bg-[#D7FF00]'
                            : 'bg-emerald-400'
                        }`}
                      />
                      <span className="text-xs font-bold text-white truncate">
                        {(userPresets.find((p) => p.id === selectedPresetId)?.name) || 'Sesi Semasa'}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-500 truncate">
                        {roomId}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          hasPickedInitialProfileRef.current = true;
                          setActiveTab('properties');
                        }}
                        className="h-7 px-2.5 rounded-md bg-white hover:bg-zinc-200 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Monitor className="w-3 h-3" />
                        <span>Buka Stage</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          hasPickedInitialProfileRef.current = true;
                          setActiveTab('standings');
                        }}
                        className="h-7 px-2.5 rounded-md bg-[#16161C] hover:bg-[#202028] border border-white/[0.10] text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trophy className="w-3 h-3 text-[#D7FF00]" />
                        <span>Isi Markah</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyTopObsUrl}
                        className="h-7 px-2.5 rounded-md bg-[#16161C] hover:bg-[#202028] border border-white/[0.10] text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedTopUrl ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3 text-zinc-400" />
                        )}
                        <span>{copiedTopUrl ? 'Disalin' : 'Salin OBS'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="text-[11px] text-zinc-500">Mod Broadcast</div>
                      <div className="font-mono font-semibold text-zinc-100">
                        {isLocalOnlyMode ? 'Local 1 PC (4177)' : 'Cloud Sync (Live)'}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-zinc-500">Scene Aktif</div>
                      <div className="font-semibold text-zinc-100 truncate">
                        {activeSceneObj?.name || 'Standings Match'} ({(config.scenes || []).length} Scene)
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-zinc-500">Match &amp; Pasukan</div>
                      <div className="font-mono font-semibold text-zinc-100 tabular-nums">
                        M{activeMatchIdx + 1}/{standingsMatches.length} · {totalTeams} Team
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] text-zinc-500">Pendahulu &amp; Elims</div>
                      <div className="font-mono font-semibold text-[#D7FF00] truncate tabular-nums">
                        {leader && leader.totalPts > 0
                          ? `${leader.teamTag || leader.teamName} (${leader.totalPts} PTS)`
                          : `${totalKillsAll} Total Elims`}
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#070709] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span>
                      Resolusi Stage: <strong className="text-zinc-200 font-mono">{getStageOutputSize(config).label}</strong> · Data Manager: <strong className="text-zinc-200 font-mono">{teamDirectory.length} Team</strong> · Match Diisi: <strong className="text-zinc-200 font-mono">{filledMatchCount}/{standingsMatches.length}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('analytics')}
                        className="text-zinc-300 hover:text-white font-medium cursor-pointer"
                      >
                        Analytics →
                      </button>
                      <span className="text-zinc-700">·</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('logs')}
                        className="text-zinc-300 hover:text-white font-medium cursor-pointer"
                      >
                        Logs →
                      </button>
                    </div>
                  </div>
                </div>

                {/* Quick Access Feature Cards (Vercel Pages inside Overlay Station) */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      tab: 'data-manager',
                      title: 'Storage · Data Manager',
                      desc: `${teamDirectory.length} logo & tag team tersimpan`,
                      Icon: Database,
                    },
                    {
                      tab: 'ocr-scanner',
                      title: 'OCR Auto Scanner',
                      desc: 'Imbas Attendance & SS1–SS7',
                      Icon: ScanText,
                    },
                    {
                      tab: 'analytics',
                      title: 'Analytics & Rekod',
                      desc: `${filledMatchCount}/${standingsMatches.length} match · ${totalKillsAll} elims`,
                      Icon: BarChart3,
                    },
                    {
                      tab: 'logs',
                      title: 'Logs & Deployments',
                      desc: `${syncLogEntries.length} log · ${undoCount} undo`,
                      Icon: Activity,
                    },
                  ].map((item) => (
                    <button
                      key={item.tab}
                      type="button"
                      onClick={() => setActiveTab(item.tab)}
                      className="rounded-xl bg-[#0A0A0D] hover:bg-[#111116] border border-white/[0.08] hover:border-white/[0.18] p-3.5 text-left transition cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <item.Icon className="w-4 h-4 text-zinc-400 group-hover:text-[#D7FF00] transition" />
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition" />
                      </div>
                      <div className="text-xs font-bold text-white mt-2.5 truncate">{item.title}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5 truncate">{item.desc}</div>
                    </button>
                  ))}
                </div>

                {/* Search + Continue Current Session */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={profileSearch}
                      onChange={(e) => setProfileSearch(e.target.value)}
                      placeholder="Cari nama profile atau room…"
                      className="w-full bg-[#111115] border border-white/[0.10] rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00]/60"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      hasPickedInitialProfileRef.current = true;
                      setActiveTab(isDerhakaMaster ? 'standings' : 'properties');
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#141419] hover:bg-[#1C1C23] border border-white/[0.10] hover:border-[#D7FF00]/50 text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 transition cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Teruskan Sesi Semasa ({roomId}) →</span>
                  </button>
                </div>

                {showCreateProfileForm && (
                  <form
                    onSubmit={handleCreateProfileFromGate}
                    className="rounded-xl bg-[#111115] border border-[#D7FF00]/35 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5 text-[#D7FF00]" />
                        Cipta Profile Baharu
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setNewProfileGateBase('blank')}
                          className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                            newProfileGateBase === 'blank'
                              ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00] font-bold'
                              : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                          }`}
                        >
                          Layout Asas Kosong
                        </button>
                        <button
                          type="button"
                          onClick={() => setNewProfileGateBase('current')}
                          className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                            newProfileGateBase === 'current'
                              ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00] font-bold'
                              : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                          }`}
                        >
                          Salin Sesi Semasa
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={newProfileGateName}
                        onChange={(e) => setNewProfileGateName(e.target.value)}
                        placeholder="Nama profile baharu (cth: PMGC Grand Finals)…"
                        maxLength={32}
                        className="flex-1 min-w-[200px] bg-[#16161C] border border-white/[0.12] focus:border-[#D7FF00] rounded-lg px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newProfileGateName.trim()}
                        className="min-h-[36px] px-4 py-2 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] disabled:opacity-40 text-zinc-950 text-xs font-black transition cursor-pointer shrink-0"
                      >
                        Cipta &amp; Buka
                      </button>
                    </div>
                  </form>
                )}

                {userPresets.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.10] bg-[#0B0B0E] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-zinc-100">
                          {!ownerEmail
                            ? 'Log masuk untuk tarik Profile & Preset dari awan'
                            : 'Belum ada Profile tersimpan'}
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {!ownerEmail
                            ? 'Tekan Log Masuk di penjuru atas kanan (contoh: akaun Master1), atau mula terus dengan sesi tempatan di bawah.'
                            : 'Klik butang Profile Baru di atas atau pilih templat pantas untuk mula membina overlay.'}
                        </p>
                      </div>
                      {!ownerEmail && onOpenAuth && (
                        <button
                          type="button"
                          onClick={onOpenAuth}
                          className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Log Masuk Sekarang</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/[0.06]">
                      {[
                        {
                          title: 'OBS Studio & Stage',
                          sub: 'Susun frame scene, logo & safe zones 16:9',
                          tab: 'properties',
                          Icon: Monitor,
                        },
                        {
                          title: 'Isi Markah Live',
                          sub: 'Quick Score, Sheets & Link Admin Phone',
                          tab: 'standings',
                          Icon: Trophy,
                        },
                        {
                          title: 'Imbas OCR (SS1–SS7)',
                          sub: 'Auto-kira Placement, Kills & MVP percuma',
                          tab: 'ocr-scanner',
                          Icon: ScanText,
                        },
                      ].map((tpl) => (
                        <button
                          key={tpl.tab}
                          type="button"
                          onClick={() => {
                            hasPickedInitialProfileRef.current = true;
                            setActiveTab(tpl.tab);
                          }}
                          className="rounded-lg bg-[#121217] hover:bg-[#191920] border border-white/[0.08] p-3 text-left transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2 text-xs font-bold text-white">
                            <tpl.Icon className="w-3.5 h-3.5 text-[#D7FF00]" />
                            <span>{tpl.title}</span>
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-1">{tpl.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {userPresets
                      .filter((pr) => {
                        const q = profileSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          String(pr?.name || '').toLowerCase().includes(q) ||
                          String(pr?.roomId || '').toLowerCase().includes(q)
                        );
                      })
                      .map((pr) => {
                        const isActive = selectedPresetId === pr.id;
                        const sceneCount = Array.isArray(pr.config?.scenes) ? pr.config.scenes.length : 0;
                        const teamCount = Array.isArray(pr.config?.standings?.rows)
                          ? pr.config.standings.rows.length
                          : 0;
                        const updatedStr = pr.updatedAt
                          ? new Date(pr.updatedAt).toLocaleDateString('ms-MY', {
                              day: '2-digit',
                              month: 'short',
                            })
                          : '';
                        return (
                          <div
                            key={pr.id}
                            className={`rounded-xl border p-4 transition flex flex-col justify-between gap-3 ${
                              isActive
                                ? 'bg-[#D7FF00]/[0.07] border-[#D7FF00]/55'
                                : 'bg-[#0F0F13] border-white/[0.08] hover:border-white/[0.20] hover:bg-[#14141A]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              {renamingPresetId === pr.id ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    handleRenameUserPreset(pr.id, renamingPresetName);
                                  }}
                                  className="flex-1 min-w-0 flex items-center gap-1.5"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    maxLength={48}
                                    aria-label={`Nama baru untuk profile ${pr.name}`}
                                    value={renamingPresetName}
                                    onChange={(e) => setRenamingPresetName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setRenamingPresetId(null);
                                      }
                                    }}
                                    placeholder="Nama profile..."
                                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#09090B] border border-[#D7FF00]/60 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-[#D7FF00]"
                                  />
                                  <button
                                    type="submit"
                                    aria-label="Simpan nama profile"
                                    title="Simpan nama baru"
                                    className="w-8 h-8 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 flex items-center justify-center transition cursor-pointer shrink-0"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Batal tukar nama"
                                    title="Batal"
                                    onClick={() => setRenamingPresetId(null)}
                                    className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center transition cursor-pointer shrink-0"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </form>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectLivePreset(pr.id)}
                                    className="flex-1 min-w-0 text-left cursor-pointer group"
                                  >
                                    <div className="text-sm font-black text-white group-hover:text-[#D7FF00] transition truncate">
                                      {pr.name}
                                    </div>
                                    <div className="text-[11px] font-mono text-zinc-400 mt-1 tabular-nums truncate">
                                      {sceneCount} Scene • {teamCount} Team
                                      {updatedStr ? ` • ${updatedStr}` : ''}
                                    </div>
                                    {pr.roomId && (
                                      <div className="inline-block mt-2 px-1.5 py-0.5 rounded bg-white/[0.05] text-[10px] font-mono text-zinc-400 truncate max-w-full">
                                        {pr.roomId}
                                      </div>
                                    )}
                                  </button>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingPresetId(pr.id);
                                        setRenamingPresetName(pr.name || '');
                                      }}
                                      aria-label={`Tukar nama profile ${pr.name}`}
                                      title={`Rename "${pr.name}"`}
                                      className="p-1.5 rounded-lg text-zinc-500 hover:text-cyan-300 hover:bg-cyan-400/10 transition cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateUserPreset(pr)}
                                      aria-label={`Duplicate profile ${pr.name}`}
                                      title={`Duplicate "${pr.name}"`}
                                      className="p-1.5 rounded-lg text-zinc-500 hover:text-[#D7FF00] hover:bg-[#D7FF00]/10 transition cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (window.confirm(`Padam profile "${pr.name}"?`)) {
                                          handleDeleteUserPreset(pr.id);
                                        }
                                      }}
                                      aria-label={`Padam profile ${pr.name}`}
                                      title={`Padam "${pr.name}"`}
                                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSelectLivePreset(pr.id)}
                                className="flex-1 h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-[#D7FF00] hover:text-zinc-950 text-xs font-bold text-zinc-200 transition cursor-pointer"
                              >
                                {isActive ? 'Aktif — Edit →' : 'Buka Profile →'}
                              </button>
                              {pr.roomId && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyProfileCardLink(
                                        `obs-${pr.id}`,
                                        buildObsUrl(pr.config, 'all', obsOrigin, null, pr.roomId, obsForceLocal)
                                      )
                                    }
                                    title={`Salin URL OBS (${pr.name})`}
                                    className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.12] border border-white/[0.08] text-[10px] font-mono font-bold text-zinc-300 hover:text-[#D7FF00] transition cursor-pointer shrink-0"
                                  >
                                    {copiedCardLinkKey === `obs-${pr.id}` ? 'OBS ✓' : 'OBS'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={Boolean(pr.config?.standings?.adminLinkRevoked)}
                                    onClick={() => {
                                      const tok =
                                        pr.roomId === roomId
                                          ? config.standings?.adminLinkToken
                                          : pr.config?.standings?.adminLinkToken;
                                      handleCopyProfileCardLink(
                                        `st-${pr.id}`,
                                        buildStandingsAdminUrl(
                                          pr.roomId,
                                          typeof window !== 'undefined'
                                            ? window.location.origin
                                            : PRODUCTION_ORIGIN,
                                          tok || null
                                        )
                                      );
                                    }}
                                    title={
                                      pr.config?.standings?.adminLinkRevoked
                                        ? 'Link Admin sedang ditutup (Revoked)'
                                        : `Salin Link Admin (${pr.name})`
                                    }
                                    className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.12] disabled:opacity-40 border border-white/[0.08] text-[10px] font-mono font-bold text-zinc-300 hover:text-emerald-300 transition cursor-pointer disabled:cursor-not-allowed shrink-0"
                                  >
                                    {pr.config?.standings?.adminLinkRevoked
                                      ? 'Revoked'
                                      : copiedCardLinkKey === `st-${pr.id}`
                                      ? 'Admin ✓'
                                      : 'Admin'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
            );
          })()}

          {/* FEATURE 3: STANDINGS LIVE EDITOR (Roomy Full View) */}
          <div
            role="tabpanel"
            aria-labelledby="scrim-overlay-tab-standings"
            hidden={activeTab !== 'standings'}
            className="p-3 sm:p-6 overflow-y-auto flex-1"
          >
            <div className="max-w-6xl mx-auto w-full space-y-3">
              <PanelErrorBoundary key={`tab-standings-${roomId}`} title="Standings Live">
                {renderStandingsPanel({ allowSceneSwitch: true })}
              </PanelErrorBoundary>
            </div>
          </div>

          {/* FEATURE 3B: CASTER DECK (All-In-One-Screen + In-Window Pop-Out Floating Panels) */}
          {activeTab === 'caster-deck' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-caster-deck"
              className="p-3 sm:p-4 overflow-hidden flex-1 flex flex-col min-h-0"
            >
              <div className="max-w-7xl mx-auto w-full flex-1 min-h-0 flex flex-col">
                <PanelErrorBoundary key={`tab-caster-deck-${roomId}`} title="Caster Deck">
                  {renderCasterDeck({ standalone: false })}
                </PanelErrorBoundary>
              </div>
            </div>
          )}

          {/* FEATURE 4: ANALYTICS & REKOD (Vercel Analytics Style) */}
          {activeTab === 'analytics' && (() => {
            const sortedOverall = computeStandingsSorted(config.standings);
            const topPts = Math.max(1, sortedOverall[0]?.totalPts || 1);
            const totalKills = sortedOverall.reduce((acc, r) => acc + (Number(r.kills) || 0), 0);
            const totalWwcd = sortedOverall.reduce((acc, r) => acc + (Number(r.wwcd) || 0), 0);
            const filledMatches = standingsMatches.filter((m) =>
              Object.values(m.scores || {}).some(
                (sc) =>
                  Number(sc?.kills) > 0 ||
                  Number(sc?.bonusPts) !== 0 ||
                  (sc?.rank !== '' && sc?.rank !== null && sc?.rank !== undefined) ||
                  Boolean(sc?.eliminated)
              )
            ).length;
            return (
              <div
                role="tabpanel"
                aria-labelledby="scrim-overlay-tab-analytics"
                className="p-4 sm:p-6 overflow-y-auto flex-1"
              >
                <div className="max-w-6xl mx-auto space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                        Analytics &amp; Rekod Kejohanan
                      </h1>
                      <p className="text-xs text-zinc-400">
                        Kedudukan keseluruhan live, agihan markah Match 1–{standingsMatches.length} dan prestasi elims pasukan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('standings')}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Edit Standings</span>
                    </button>
                  </div>

                  {/* Vercel-Style 4-Tab KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-white/[0.08] bg-[#0A0A0D] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08] overflow-hidden">
                    <div className="p-4">
                      <div className="text-[11px] font-medium text-zinc-400">Pendahulu Semasa</div>
                      <div className="text-base sm:text-lg font-bold text-white mt-1 truncate">
                        {sortedOverall[0]
                          ? sortedOverall[0].teamTag || sortedOverall[0].teamName || 'Slot #1'
                          : '—'}
                      </div>
                      <div className="text-[11px] font-mono text-[#D7FF00] mt-0.5 tabular-nums">
                        {sortedOverall[0]?.totalPts ?? 0} PTS
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-medium text-zinc-400">Match Diisi</div>
                      <div className="text-base sm:text-lg font-bold text-white mt-1 tabular-nums">
                        {filledMatches} / {standingsMatches.length}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        Aktif: Match {activeMatchIdx + 1}
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-medium text-zinc-400">Jumlah Elims</div>
                      <div className="text-base sm:text-lg font-bold text-white mt-1 tabular-nums">
                        {totalKills}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        Merentas semua match
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="text-[11px] font-medium text-zinc-400">Pasukan &amp; WWCD</div>
                      <div className="text-base sm:text-lg font-bold text-white mt-1 tabular-nums">
                        {sortedOverall.length} Team
                      </div>
                      <div className="text-[11px] text-emerald-400 mt-0.5 font-mono tabular-nums">
                        {totalWwcd} WWCD direkodkan
                      </div>
                    </div>
                  </div>

                  {/* Per-Match Progress Strip */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#0A0A0D] p-4 space-y-3">
                    <div className="text-xs font-bold text-white">Status Setiap Match</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {standingsMatches.map((m, idx) => {
                        const entriesCount = Object.values(m.scores || {}).filter(
                          (sc) =>
                            Number(sc?.kills) > 0 ||
                            (sc?.rank !== '' && sc?.rank !== null && sc?.rank !== undefined)
                        ).length;
                        return (
                          <button
                            key={m.matchNo || idx + 1}
                            type="button"
                            onClick={() => {
                              selectStandingsMatch(idx);
                              setActiveTab('standings');
                            }}
                            className={`rounded-lg border p-2.5 text-left transition cursor-pointer ${
                              idx === activeMatchIdx
                                ? 'bg-white/[0.06] border-white/25'
                                : 'bg-[#101014] border-white/[0.07] hover:border-white/[0.16]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs font-bold text-white">
                              <span>Match {idx + 1}</span>
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  entriesCount > 0 ? 'bg-emerald-400' : 'bg-zinc-600'
                                }`}
                              />
                            </div>
                            <div className="text-[10px] font-mono text-zinc-400 mt-1">
                              {m.map || 'Erangel'} · {entriesCount} rekod
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Overall Leaderboard Table */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#0A0A0D] overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Kedudukan Keseluruhan Live</span>
                      <span className="text-[11px] font-mono text-zinc-500">
                        Place + Elims + Merit
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-mono tabular-nums">
                        <thead className="bg-[#111116] text-[10px] font-sans uppercase tracking-wider text-zinc-400 border-b border-white/[0.08]">
                          <tr>
                            <th className="py-2.5 px-3 w-12 text-center">#</th>
                            <th className="py-2.5 px-3">Team</th>
                            <th className="py-2.5 px-3 text-center">WWCD</th>
                            <th className="py-2.5 px-3 text-center">Place</th>
                            <th className="py-2.5 px-3 text-center">Elims</th>
                            <th className="py-2.5 px-3 text-center">Merit</th>
                            <th className="py-2.5 px-3 text-right text-[#D7FF00]">Total PTS</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {sortedOverall.map((item, idx) => {
                            const barPct = Math.max(4, Math.round(((item.totalPts || 0) / topPts) * 100));
                            return (
                              <tr key={item.id} className="hover:bg-white/[0.02]">
                                <td className="py-2 px-3 text-center text-zinc-400 font-bold">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3 font-sans">
                                  <div className="flex items-center gap-2">
                                    {item.teamTag && (
                                      <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono font-bold text-[#D7FF00]">
                                        {item.teamTag}
                                      </span>
                                    )}
                                    <span className="font-semibold text-white truncate max-w-[220px]">
                                      {item.teamName || `Slot #${item.slot || idx + 1}`}
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[200px] rounded-full bg-white/[0.05] overflow-hidden">
                                    <div
                                      className="h-full bg-white/50 rounded-full"
                                      style={{ width: `${barPct}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-center text-amber-300">
                                  {item.wwcd || 0}
                                </td>
                                <td className="py-2 px-3 text-center text-zinc-300">
                                  {item.placePts || 0}
                                </td>
                                <td className="py-2 px-3 text-center text-zinc-300">
                                  {item.kills || 0}
                                </td>
                                <td className="py-2 px-3 text-center text-zinc-400">
                                  {item.bonusPts || 0}
                                </td>
                                <td className="py-2 px-3 text-right font-black text-[#D7FF00]">
                                  {item.disqualified ? 'DISQ' : item.totalPts || 0}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* FEATURE 5: DATA MANAGER (Dedicated Full Supabase-Style View — No Blank Crash) */}
          {activeTab === 'data-manager' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-data-manager"
              className="p-3 sm:p-6 overflow-y-auto flex-1"
            >
              <div className="max-w-6xl mx-auto w-full">
                <PanelErrorBoundary key={`tab-dm-${roomId}`} title="Data Manager">
                  <TeamDataManagerPanel
                    entries={teamDirectory}
                    currentRows={config.standings?.rows || []}
                    roomId={roomId}
                    onSaveEntries={(nextList) => persistTeamDirectory(nextList, { immediate: true })}
                    onApplyTeamToSlot={handleApplyDirectoryTeamToSlot}
                  />
                </PanelErrorBoundary>
              </div>
            </div>
          )}

          {/* FEATURE 5: OCR SCANNER (SS1–SS7 Auto-Calculate) */}
          {activeTab === 'ocr-scanner' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-ocr-scanner"
              className="p-3 sm:p-6 overflow-y-auto flex-1"
            >
              <div className="max-w-7xl mx-auto w-full">
                <PanelErrorBoundary key={`tab-ocr-${roomId}`} title="OCR Scanner">
                  <ScrimOcrAutoPanel
                    matches={standingsMatches}
                    activeMatchIdx={activeMatchIdx}
                    currentRows={config.standings?.rows || []}
                    directoryEntries={teamDirectory}
                    onSelectMatch={selectStandingsMatch}
                    onApplyAttendanceToSheets={handleApplyOcrAttendance}
                    onApplyMatchResultsToSheets={handleApplyOcrMatchResults}
                  />
                </PanelErrorBoundary>
              </div>
            </div>
          )}

          {/* FEATURE 5B: LIVE DUAL EMULATOR CAPTURE (Kept mounted once opened so streams run across tabs) */}
          {liveCaptureMounted && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-live-capture"
              hidden={activeTab !== 'live-capture'}
              className="p-3 sm:p-4 overflow-y-auto flex-1"
            >
              <div className="max-w-[1920px] mx-auto w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_430px] 2xl:grid-cols-[minmax(0,1fr)_480px] gap-4 items-start">
                <div className="min-w-0">
                  <PanelErrorBoundary key={`tab-livecap-${roomId}`} title="Live Capture">
                    <React.Suspense
                      fallback={
                        <div className="p-6 text-xs font-mono text-zinc-400">
                          Memuatkan modul Live Dual Capture…
                        </div>
                      }
                    >
                      <LiveCapturePanel
                        roomId={roomId}
                        standings={config.standings}
                        matches={standingsMatches}
                        activeMatchIdx={activeMatchIdx}
                        onSelectMatch={selectStandingsMatch}
                        mapOptions={OVERLAY_MAP_OPTIONS}
                        onChangeMatchMap={updateStandingsMatchMap}
                        rows={config.standings?.rows || []}
                        bridgeConnected={Boolean(roomId && (isLocalOnlyMode || dbSyncState.status !== 'error'))}
                        onApplyLiveCaptureUpdate={handleApplyLiveCaptureUpdate}
                        onApplyMatchResultsToSheets={handleApplyOcrMatchResults}
                        onSensorSummaryChange={setLiveCaptureSensor}
                      />
                    </React.Suspense>
                  </PanelErrorBoundary>
                </div>

                {activeTab === 'live-capture' && (
                  <div className="min-w-0 xl:sticky xl:top-0">
                    <PanelErrorBoundary key={`tab-livecap-right-${roomId}`} title="Monitor Kanan Live Capture">
                      <LiveCaptureRightMonitor
                        config={config}
                        matches={standingsMatches}
                        activeMatchIdx={activeMatchIdx}
                        backdrop={backdrop}
                        customBackdropUrl={customBackdropUrl}
                        loopPaused={loopPaused}
                        stingerRunKey={stingerRunKey}
                        elimNotice={elimNotice}
                        pmgcPinnedWidgetKey={pmgcPinnedWidgetKey}
                        pmgcTestEvent={pmgcTestEvent}
                        pmgcResetSignal={pmgcResetSignal}
                        wwcdBumperEvent={wwcdBumperEvent}
                        onClearWwcdBumper={() => setWwcdBumperEvent(null)}
                        onTriggerWwcdBumper={handleTriggerWwcdBumper}
                        onStopWwcdBumper={handleStopWwcdBumper}
                        onUpdateRow={updateStandingsRow}
                      />
                    </PanelErrorBoundary>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* FEATURE 5C: LOCAL AI VISUAL ROI CALIBRATOR (Phase 2) */}
          {activeTab === 'roi-calibrator' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-roi-calibrator"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key="tab-roi-cal" title="Visual ROI Calibrator">
                <React.Suspense
                  fallback={
                    <div className="p-6 text-xs font-mono text-zinc-400">
                      Memuatkan Visual ROI Calibrator…
                    </div>
                  }
                >
                  <RoiCalibratorPage />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 5D: PERSISTENT ADB AUTO-SCROLL CALIBRATOR (Phase 3) */}
          {activeTab === 'adb-calibrator' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-adb-calibrator"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key="tab-adb-cal" title="ADB Scroll Calibrator">
                <React.Suspense
                  fallback={
                    <div className="p-6 text-xs font-mono text-zinc-400">
                      Memuatkan ADB Scroll Calibrator…
                    </div>
                  }
                >
                  <AdbScrollCalibratorPanel />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 5E: 30-SECOND AI DATASET LABELER (Phase 4) */}
          {activeTab === 'dataset-labeler' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-dataset-labeler"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key="tab-ds-labeler" title="AI Dataset Labeler">
                <React.Suspense
                  fallback={
                    <div className="p-6 text-xs font-mono text-zinc-400">
                      Memuatkan AI Dataset Labeler…
                    </div>
                  }
                >
                  <DatasetLabelerTab />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 5F: ONNX ENGINE, ROSTER & REPLAY (Phase 6) */}
          {activeTab === 'engine-roster' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-engine-roster"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key="tab-engine-roster" title="ONNX Engine & Roster">
                <React.Suspense
                  fallback={
                    <div className="p-6 text-xs font-mono text-zinc-400">
                      Memuatkan ONNX Engine &amp; Roster…
                    </div>
                  }
                >
                  <MatchRosterAndEngineTab />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 5G: AI VISION REVIEW & MODEL MANAGER (Phase 8) */}
          {activeTab === 'vision-manager' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-vision-manager"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key="tab-vision-manager" title="AI Vision & Model Manager">
                <React.Suspense
                  fallback={
                    <div className="p-6 text-xs font-mono text-zinc-400">
                      Memuatkan AI Vision &amp; Model Manager…
                    </div>
                  }
                >
                  <AiVisionModelManagerTab />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 5H: BROADCAST ENGINE SELF-TEST */}
          {activeTab === 'self-test' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-self-test"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key="tab-self-test" title="Engine Self-Test">
                <React.Suspense
                  fallback={
                    <div className="p-6 text-xs font-mono text-zinc-400">
                      Memuatkan Engine Self-Test…
                    </div>
                  }
                >
                  <DiagnosticsPanel />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 7: SPONSORS & LOOP (2-Column Balanced Vercel/OBS Split) */}
          {!isDerhakaMaster && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-sponsors"
              hidden={activeTab !== 'sponsors'}
              className="p-4 sm:p-6 overflow-y-auto flex-1"
            >
              <div className="max-w-6xl mx-auto w-full grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 items-start">
                <div className="space-y-3 min-w-0">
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
              onDrop={async (e) => {
                e.preventDefault();
                const { files, error } = await extractImagesFromDropEvent(e.dataTransfer);
                if (files[0]) handleAddSponsor(files[0]);
                else if (error) setUploadError(error);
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
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    const { files, error } = await extractImagesFromDropEvent(e.dataTransfer);
                    if (files[0]) handleFileForSponsor(sp.id, files[0]);
                    else if (error) setUploadError(error);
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

                {/* Right Column: Live Loop Playback & Timing Dock */}
                <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.10] p-4 space-y-3.5 xl:sticky xl:top-0">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                    <div>
                      <h3 className="text-xs font-bold text-white">Kawalan Loop Siaran</h3>
                      <p className="text-[11px] text-zinc-400">
                        On Air: <strong className="text-[#D7FF00]">{currentSponsor ? currentSponsor.name : 'TIADA'}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={toggleLoopPaused}
                      className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                        loopPaused
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-[#141418] border-white/[0.10] text-zinc-200 hover:bg-[#1C1C22]'
                      }`}
                    >
                      {loopPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      <span>{loopPaused ? 'Play' : 'Pause'}</span>
                    </button>
                  </div>

                  <div className="space-y-2 text-xs">
                    <UmSlider
                      label="Hold Logo Box"
                      valueText={`${activeSceneConfig.loop.logoDurationSec ?? 3.2}s`}
                      min={1.5}
                      max={12}
                      step={0.5}
                      value={activeSceneConfig.loop.logoDurationSec ?? 3.2}
                      onChange={(e) => updateActiveSceneLoop({ logoDurationSec: Number(e.target.value) })}
                    />
                    <UmSlider
                      label="Hold Sponsor Corner"
                      valueText={`${activeSceneConfig.loop.cornerDurationSec}s`}
                      min={2}
                      max={15}
                      step={0.5}
                      value={activeSceneConfig.loop.cornerDurationSec}
                      onChange={(e) => updateActiveSceneLoop({ cornerDurationSec: Number(e.target.value) })}
                    />
                    <UmSlider
                      label="Hold Podium"
                      valueText={`${activeSceneConfig.loop.podiumDurationSec}s`}
                      min={3}
                      max={15}
                      step={0.5}
                      value={activeSceneConfig.loop.podiumDurationSec}
                      onChange={(e) => updateActiveSceneLoop({ podiumDurationSec: Number(e.target.value) })}
                    />
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-zinc-500">
                      {activeSponsors.length} aktif / {config.sponsors.length} jumlah
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('properties')}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Uji di Stage →</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DEDICATED POSTER EDITOR PAGE */}
          {activeTab === 'poster-editor' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-poster-editor"
              className="p-4 sm:p-6 overflow-y-auto flex-1"
            >
              <div className="max-w-7xl mx-auto space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                      Poster Editor · Overall Results
                    </h1>
                    <p className="text-xs text-zinc-400">
                      Ubah warna solid/gradient &amp; jenis font setiap kotak poster secara langsung tanpa mengganggu jadual markah.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('standings')}
                    className="h-8 px-3 rounded-lg bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.10] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#D7FF00]" />
                    <span>Buka Standings Live</span>
                  </button>
                </div>

                <PanelErrorBoundary key={`poster-editor-${roomId}`} title="Poster Editor">
                  <React.Suspense
                    fallback={
                      <div className="h-64 rounded-3xl bg-[#0A0A0C] border border-white/[0.08] animate-pulse" />
                    }
                  >
                    <DerhakaOverallPoster
                      editorLayout
                      standings={config.standings}
                      matches={standingsMatches}
                      roomId={roomId}
                      onUpdateMatchMvp={updateMatchMvp}
                      onUpdatePosterDate={updatePosterDate}
                      onUpdatePosterTemplate={updatePosterTemplate}
                      onUpdatePosterFontScale={updatePosterFontScale}
                      onUpdatePosterTeamFontScale={updatePosterTeamFontScale}
                      onUpdatePosterStatsFontScale={updatePosterStatsFontScale}
                      onUpdatePosterUniformTeamFont={updatePosterUniformTeamFont}
                      onUpdatePosterCustomBgUrl={updatePosterCustomBgUrl}
                      onUpdatePosterStyle={updatePosterStyle}
                      onUpdatePosterLayout={updatePosterLayout}
                      onUpdatePosterCustomFont={updatePosterCustomFont}
                    />
                  </React.Suspense>
                </PanelErrorBoundary>
              </div>
            </div>
          )}

          {/* DEDICATED ANIMATION STUDIO PAGE */}
          {activeTab === 'anim-studio' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-anim-studio"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PanelErrorBoundary key={`anim-studio-${roomId}`} title="Animation Studio">
                <React.Suspense
                  fallback={
                    <div className="m-6 h-64 rounded-3xl bg-[#0A0A0C] border border-white/[0.08] animate-pulse" />
                  }
                >
                  <ElimAnimationStudioPanel
                    config={config}
                    backdrop={backdrop}
                    customBackdropUrl={customBackdropUrl}
                    onSetBackdrop={setBackdrop}
                    onUpdateSceneSource={handleUpdateSceneSource}
                    onSwitchToStage={() => setActiveTab('properties')}
                    pinnedWidgetKey={pmgcPinnedWidgetKey}
                    onChangeOverlayWidgets={handleChangePmgcWidgets}
                    onTogglePinWidget={handleTogglePinPmgcWidget}
                    onTestTriggerWidget={handleTestTriggerPmgcWidget}
                    onTriggerWwcdBumper={handleTriggerWwcdBumper}
                    onStopWwcdBumper={handleStopWwcdBumper}
                    wwcdBumperEvent={wwcdBumperEvent}
                    overallReplaySignal={overallReplaySignal}
                    onReplayOverallReveal={handleTriggerOverallReveal}
                    onChangeOverallStyle={handleUpdateOverallRankingSource}
                    onOpenPlayerCutout={openPlayerCutoutForTop1}
                    onUpdateStandingsRow={updateStandingsRow}
                    onTriggerRealNotice={(sample) => {
                      const rowObj = {
                        id: sample?.id || 'anim-studio-test',
                        slot: Number(sample?.rank) || 7,
                        teamName: sample?.teamName || 'DIY REVENANT',
                        kills: Math.max(0, Number(sample?.kills) || 11),
                        logoUrl: sample?.logoUrl || '',
                      };
                      triggerEliminatedNotice(rowObj, Number(sample?.rank) || 7);
                      setActiveTab('properties');
                    }}
                  />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          )}

          {/* FEATURE 8: LOGS & DEPLOYMENTS (Vercel Logs + Snapshot Rollback Style) */}
          {activeTab === 'logs' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-logs"
              className="p-4 sm:p-6 overflow-y-auto flex-1"
            >
              <div className="max-w-6xl mx-auto space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                      Logs &amp; Deployments
                    </h1>
                    <p className="text-xs text-zinc-400">
                      Pantau segerak Local WebSocket, Cloud DB dan rekod snapshot Undo sesi ini.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={undoCount === 0}
                      className="h-8 px-3 rounded-lg bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.10] text-xs font-semibold text-zinc-200 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Rollback Undo ({undoCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        appendSyncLog('MANUAL', 'Segerak manual dicetuskan ke awan/OBS.', 'info');
                        flushConfigToDbRef.current?.(latestConfigRef.current, undefined, { force: true });
                      }}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Sync Sekarang</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.08] p-3.5 space-y-1">
                    <div className="text-[11px] text-zinc-400">Broadcast Transport</div>
                    <div className="text-xs font-mono font-bold text-white">
                      {isLocalOnlyMode ? 'Local Bridge ws://127.0.0.1:4177' : 'Cloud Realtime + OBS'}
                    </div>
                    <div className="text-[11px] text-emerald-400 font-mono">● Sedia ({roomId})</div>
                  </div>
                  <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.08] p-3.5 space-y-1">
                    <div className="text-[11px] text-zinc-400">Status Simpanan</div>
                    <div className="text-xs font-mono font-bold text-white uppercase">
                      {dbSyncState.status}
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      Simpan terakhir: {new Date(saveState.savedAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.08] p-3.5 space-y-1">
                    <div className="text-[11px] text-zinc-400">Versi Aplikasi</div>
                    <div className="text-xs font-mono font-bold text-white">
                      {isDesktopApp ? 'ScrimHub Desktop Station' : 'Web Studio'} · {obsDomainMode}
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      {userPresets.length} Profile · {teamDirectory.length} Team Dir
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.08] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0F0F13]">
                    <span className="text-xs font-bold text-white">Log Aktiviti &amp; Segerak ({syncLogEntries.length})</span>
                    <button
                      type="button"
                      onClick={() => setSyncLogEntries([])}
                      className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Kosongkan Log
                    </button>
                  </div>
                  {syncLogEntries.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-500">
                      Tiada log aktiviti baharu.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.05] max-h-[420px] overflow-y-auto font-mono text-[11px]">
                      {syncLogEntries.map((log) => (
                        <div key={log.id} className="px-4 py-2 flex items-center gap-3 hover:bg-white/[0.02]">
                          <span className="text-zinc-500 shrink-0 tabular-nums">
                            {new Date(log.ts).toLocaleTimeString()}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              log.level === 'error'
                                ? 'bg-rose-500/15 text-rose-300'
                                : log.level === 'ok'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-white/[0.06] text-zinc-300'
                            }`}
                          >
                            {log.source}
                          </span>
                          <span className="text-zinc-200 truncate">{log.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* FEATURE 9: SETTINGS & OBS EXPORT (Vercel Settings 2-Column Layout) */}
          {activeTab === 'obs' && (
            <div
              role="tabpanel"
              aria-labelledby="scrim-overlay-tab-obs"
              className="p-4 sm:p-6 overflow-y-auto flex-1"
            >
            <div
              className={`mx-auto w-full grid grid-cols-1 gap-4 items-start ${
                isDerhakaMaster ? 'max-w-3xl' : 'max-w-6xl lg:grid-cols-2'
              }`}
            >
            {!isDerhakaMaster && (
              <div className="space-y-4 min-w-0">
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

              <div className="grid grid-cols-2 gap-2">
                <UmSlider
                  label="Durasi"
                  valueText={`${config.stinger.durationMs}ms`}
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
                />
                <UmSlider
                  label="Cut Point"
                  valueText={`${Math.round(config.stinger.cutPointRatio * 100)}%`}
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
                />
              </div>
              </div>
            </div>
            )}
            <div className="space-y-4 min-w-0">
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
                    aria-label="Pilih Domain OBS"
                    value={obsDomainMode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setObsDomainMode(val);
                      setObsOrigin(val === 'current' ? window.location.origin : PRODUCTION_ORIGIN);
                    }}
                    className={inputClass}
                  >
                    <option value="production">scrim.rykhor.my (Production Jauh)</option>
                    <option value="local">Local Browser (127.0.0.1 • Jimat Usage)</option>
                    {window.location.origin !== PRODUCTION_ORIGIN && (
                      <option value="current">Origin Semasa ({window.location.host})</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Filter Layer OBS</label>
                  <select
                    value={obsLayer}
                    onChange={(e) => setObsLayer(e.target.value)}
                    className={inputClass}
                  >
                    <option value="all">Semua Overlay ({getStageOutputSize(config).label})</option>
                    {!isDerhakaMaster && (
                      <>
                        <option value="loop">Semua Sponsor Loop (1920×1080)</option>
                        <option value="logo-only">Kotak Logo Loop Sahaja (1920×1080 • Ikut Drag)</option>
                        <option value="corner">Sponsor Corner Sahaja (1920×1080 • Ikut Drag)</option>
                        <option value="ticker">Sponsor Ticker Sahaja (1920×1080 • Ikut Drag)</option>
                        <option value="podium">Sponsor Podium Sahaja (1920×1080 • Ikut Drag)</option>
                        <option value="stinger">Stinger Sahaja (1920×1080)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400 px-0.5">
                <span>
                  {obsDomainMode === 'local'
                    ? 'Local Browser: OBS sync terus melalui ws://127.0.0.1:4177 (jimat usage, khas 1 PC).'
                    : obsDomainMode === 'current'
                    ? `Menggunakan origin semasa: ${window.location.host}.`
                    : 'Production Jauh: URL awam scrim.rykhor.my — selamat dikongsi ke PC/OBS jauh.'}
                </span>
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

              {/* Dedicated OBS Browser Source Link Per Scene */}
              <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.10] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Pautan Browser Source Setiap Scene (OBS)
                  </h3>
                  <span className="text-[10px] font-mono text-emerald-300">
                    ROOM {roomId}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Setiap scene mempunyai pautan OBS sendiri ({getStageOutputSize(config).label} transparan).
                </p>

                <div className="space-y-1.5">
                  {(config.scenes || []).map((scene) => {
                    const perSceneUrl = buildObsUrl(config, 'all', obsOrigin, scene.id, roomId, obsForceLocal);
                    const maskedUrl = `${perSceneUrl.split('?')[0]}?obs=1&room=${roomId}&scene=${scene.id}`;
                    const isCopied = copiedSceneId === scene.id;
                    return (
                      <div
                        key={scene.id}
                        className="rounded-lg bg-[#070709] border border-white/[0.08] px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{scene.name}</div>
                          <div className="text-[10px] font-mono text-zinc-500 truncate">
                            {maskedUrl}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopySceneObsUrl(scene.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                              isCopied
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-white hover:bg-zinc-200 text-zinc-950'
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

              {!isDerhakaMaster && (
                <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.10] p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Client Delivery Pack (.ZIP)
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Muat turun semua fail HTML berasingan (Corner, Ticker, Podium, Stinger) + panduan saiz
                    OBS.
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
              )}

              {!isDerhakaMaster && (
                <div className="rounded-xl bg-[#0A0A0D] border border-white/[0.10] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                      Fail Berasingan (.HTML / .WebM)
                    </h3>
                    <span className="text-[10px] font-mono font-bold text-[#D7FF00] whitespace-nowrap">
                      BEBAS SUSUN POSISI
                    </span>
                  </div>

                  <UmSlider
                    label="Durasi Export Loop (.webm)"
                    valueText={`${loopExportSec}s`}
                    min={4}
                    max={40}
                    step={1}
                    value={loopExportSec}
                    onChange={(e) => setLoopExportSec(Number(e.target.value))}
                  />

                  {!supportedMime && (
                    <div
                      role="alert"
                      className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs"
                    >
                      MediaRecorder WebM tidak disokong pada browser ini. Gunakan fail{' '}
                      <span className="font-mono">.html</span> atau <span className="font-mono">.zip</span>.
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                            className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-100 transition cursor-pointer"
                          >
                            <FileCode2 className="w-3 h-3 text-[#D7FF00]" />
                            .HTML
                          </button>
                          <button
                            type="button"
                            disabled={!supportedMime || exportState.running}
                            onClick={() => handleExportWebm(item.id)}
                            className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-[#141418] border border-white/[0.10] hover:border-white/[0.24] text-[11px] font-semibold text-zinc-100 transition cursor-pointer disabled:opacity-45"
                          >
                            <Film className="w-3 h-3 text-emerald-300" />
                            .WebM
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
              )}
            </div>
            </div>
            </div>
          )}
        </div>
      </div>
      {importWaModal}
      {teamLogoCropModal}
      <PlayerCutoutModal
        open={playerCutoutOpen}
        onClose={() => setPlayerCutoutOpen(false)}
        rows={config?.standings?.rows || []}
        initialRowId={playerCutoutRowId}
        overallStyle={config?.overallRankingSource}
        roomId={roomId}
        onSaveRow={updateStandingsRow}
      />
      {rankConflictToast}
      {renderCasterDeck({ standalone: false, floatsOnly: true })}
    </div>
  );
}
