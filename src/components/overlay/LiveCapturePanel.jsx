import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import UmSlider from './UmSlider';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Eye,
  HelpCircle,
  Monitor,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Upload,
  Video,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  EMULATOR_CROP_PRESETS,
  computeSpectatorGridLayout,
  connectAdbTarget,
  createAdbScrollMemory,
  createSpectatorWorkerPool,
  evaluateCaptureSensorHealth,
  findElimsBadgeRightEdgeX,
  learnFromAdbScan,
  packKillBatchBinary,
  planNextSmartAdbSwipe,
  playSensorTone,
  probeAdbBridge,
  resetSpectatorKillCache,
  saveAdbScrollCalibration,
  scanSpectatorCanvas,
  sendAdbScrollSwipe,
  stepSquadAliveState,
} from './liveSpectatorCapture';
import { computeOverallPlayerMvpList, computeStandingsSorted, getActiveSheetRows } from './overlayEngine';
import RustOnnxEnginePanel from './RustOnnxEnginePanel';
import { BETA_ENGINE_KEY, BETA_ENGINE_META, applyBetaCardPostProcess } from './engineTestingBeta';
import {
  createBootstrapGate,
  evaluateBootstrapGate,
  extractSobelTemplateFromCanvas,
  findAbsentDnsSlots,
} from './visualRowMatcher';
import { extractImagesFromDropEvent } from '../../utils/extractDroppedImages';
import {
  auditResultCompleteness,
  computePostMatchRightSignature,
  detectPostMatchResultScreen,
  diffPostMatchSignatures,
  extractMatchResultsFromFiles,
  extractPostMatchPageBlocksFromCanvas,
  finalizeMatchResultBlocks,
  ignSimilarity,
} from './pubgOcrEngine';
import { LiveForensicRecorder, setActiveForensicRecorder } from './liveForensicRecorder';

const CROP_STORAGE_KEY = 'scrimhub_live_capture_crops_v3';
const ENGINE_SOURCE_STORAGE_KEY = 'scrimhub_capture_engine_source_v1';
const RECALL_OVERRIDE_STORAGE_KEY = 'scrimhub_live_recall_override_v1';
const COMMON_ADB_PORTS = [5555, 5556, 5565, 5575, 5585, 5595, 62001, 62025, 7555, 16384];
function formatAdbDeviceLabel(d) {
  const s = String(d?.serial || '');
  const portMatch = s.match(/^127\.0\.0\.1:(\d+)$/);
  let tag = 'USB';
  if (portMatch) {
    const p = Number(portMatch[1]);
    if (p === 5555) tag = 'GameLoop/BS';
    else if (p === 5556) tag = 'MSI/BS2';
    else if (p >= 5565 && p <= 5595) tag = `BS/LD :${p}`;
    else if (p === 62001 || p === 62025) tag = `Nox :${p}`;
    else if (p === 7555 || p === 16384) tag = `MuMu :${p}`;
    else tag = `Local :${p}`;
  } else if (s.includes(':')) {
    tag = 'WiFi';
  }
  return `${d?.model ? `${d.model} · ${tag} (${s})` : `${s} · ${tag}`} [${d?.state || '?'}]`;
}
const DEBUG_HISTORY_KEY = 'scrimhub_live_debug_history_v1';
const MATCH_STORE_PREFIX = 'scrimhub_live_match_store_v1:';

function sampleGridLuma(ctx, w, h) {
  const x0 = Math.round(w * 0.06);
  const x1 = Math.round(w * 0.9);
  const y0 = Math.round(h * 0.14);
  const y1 = Math.round(h * 0.92);
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = [];
  for (let y = y0; y < y1; y += 20) {
    const rowBase = y * w * 4;
    for (let x = x0; x < x1; x += 22) {
      const idx = rowBase + x * 4;
      out.push(Math.round(0.3 * d[idx] + 0.59 * d[idx + 1] + 0.11 * d[idx + 2]));
    }
  }
  return out;
}

function calcLumaDiffPct(a, b) {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let changed = 0;
  for (let i = 0; i < len; i += 1) {
    if (Math.abs(a[i] - b[i]) >= 18) changed += 1;
  }
  return Math.round((changed / len) * 1000) / 10;
}

async function captureSettledVideoFrame(video, wCanvas, wCtx) {
  wCtx.drawImage(video, 0, 0, wCanvas.width, wCanvas.height);
  const s0 = sampleGridLuma(wCtx, wCanvas.width, wCanvas.height);
  await new Promise((r) => window.setTimeout(r, 95));
  wCtx.drawImage(video, 0, 0, wCanvas.width, wCanvas.height);
  const s1 = sampleGridLuma(wCtx, wCanvas.width, wCanvas.height);
  let motionPct = calcLumaDiffPct(s0, s1);
  if (motionPct >= 2.5) {
    await new Promise((r) => window.setTimeout(r, 110));
    wCtx.drawImage(video, 0, 0, wCanvas.width, wCanvas.height);
    const s2 = sampleGridLuma(wCtx, wCanvas.width, wCanvas.height);
    motionPct = calcLumaDiffPct(s1, s2);
  }
  return { settled: motionPct < 2.5, motionPct };
}

function resolveCanonicalCardPlayers(cardPlayers = [], sheetPlayersRaw = '') {
  const canonical = String(sheetPlayersRaw || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  const cleaned = (Array.isArray(cardPlayers) ? cardPlayers : []).map((p) => ({
    ign: String(p?.ign || '').replace(/^[-–—|.:]+$/, '').trim(),
    kills: Math.max(0, Number(p?.kills) || 0),
  }));
  if (canonical.length === 0) return cleaned;

  const used = new Set();
  return cleaned.map((cp) => {
    if (!cp.ign) return cp;
    let bestSim = 0;
    let bestIgn = '';
    for (const sp of canonical) {
      if (used.has(sp)) continue;
      const sim = ignSimilarity(cp.ign, sp);
      if (sim > bestSim) {
        bestSim = sim;
        bestIgn = sp;
      }
    }
    if (bestSim >= 0.46 && bestIgn) {
      used.add(bestIgn);
      return { ign: bestIgn, kills: cp.kills };
    }
    return cp;
  });
}

function computeMatchMvpFromTracked(trackedMap = {}) {
  let best = null;
  for (const item of Object.values(trackedMap || {})) {
    for (const p of item?.players || []) {
      const ign = String(p?.ign || '').trim();
      const k = Math.max(0, Number(p?.kills) || 0);
      if (ign.length < 2 || k < 1) continue;
      if (!best || k > best.kills) {
        best = {
          ign,
          kills: k,
          teamName: item?.teamName || '',
          slot: Number(item?.slot) || 0,
        };
      }
    }
  }
  return best;
}

function loadPerMatchStore(roomId) {
  try {
    const raw = window.localStorage.getItem(`${MATCH_STORE_PREFIX}${roomId || 'local'}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function savePerMatchStore(roomId, store) {
  try {
    window.localStorage.setItem(`${MATCH_STORE_PREFIX}${roomId || 'local'}`, JSON.stringify(store || {}));
  } catch {
    // ignore storage quota errors
  }
}

function loadDebugHistory() {
  try {
    const raw = window.localStorage.getItem(DEBUG_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function loadSavedCrops() {
  try {
    const raw = window.localStorage.getItem(CROP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        A: parsed?.A || { ...EMULATOR_CROP_PRESETS.auto },
        B: parsed?.B || { ...EMULATOR_CROP_PRESETS.auto },
        C: parsed?.C || { ...EMULATOR_CROP_PRESETS.auto },
      };
    }
  } catch {
    // ignore storage read errors
  }
  return {
    A: { ...EMULATOR_CROP_PRESETS.auto },
    B: { ...EMULATOR_CROP_PRESETS.auto },
    C: { ...EMULATOR_CROP_PRESETS.auto },
  };
}

function drawCalibrationOverlay(overlayCanvas, crop, lastScan, trackedMap = null, stabilityMap = null) {
  if (!overlayCanvas) return;
  const ctx = overlayCanvas.getContext('2d');
  const { width, height } = overlayCanvas;
  ctx.clearRect(0, 0, width, height);
  if (!width || !height) return;

  if (lastScan?.isPostMatchResult && lastScan?.postGeo) {
    const pg = lastScan.postGeo;
    const drawPostCard = (y, rankLabel, summary, accent, bgFill) => {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(pg.leftPanelX, y, pg.leftPanelW, pg.leftCardH);
      const label = summary?.slot
        ? `#${String(summary.slot).padStart(2, '0')} • ${summary.totalKills}K • ${rankLabel}`
        : summary?.totalKills != null
        ? `${rankLabel} • ${summary.totalKills}K`
        : `MENGESAN ${rankLabel}...`;
      ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = bgFill;
      ctx.fillRect(pg.leftPanelX + 6, y + 6, tw, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, pg.leftPanelX + 13, y + 21);
    };
    drawPostCard(pg.leftTop, 'WWCD (#1)', lastScan.postMatch?.wwcd, 'rgba(250, 204, 21, 0.95)', 'rgba(133, 77, 14, 0.94)');
    drawPostCard(
      pg.leftTop + pg.leftCardH + 4,
      '2ND (#2)',
      lastScan.postMatch?.second,
      'rgba(226, 232, 240, 0.95)',
      'rgba(51, 65, 85, 0.94)'
    );
    const rightOverlayMeta = Array.isArray(lastScan.postMatch?.rightOverlayMeta)
      ? lastScan.postMatch.rightOverlayMeta
      : [];
    const rightSummaryList = Array.isArray(lastScan.postMatch?.rightBlocks)
      ? lastScan.postMatch.rightBlocks
      : [];
    (pg.rightBlocks || []).forEach((blk, idx) => {
      const meta = rightOverlayMeta[idx];
      const isClipped = Boolean(meta?.isClipped ?? blk?.isClipped);
      const rb = meta || rightSummaryList[idx];
      ctx.save();
      if (isClipped) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      } else {
        ctx.strokeStyle = rb?.rank ? 'rgba(215, 255, 0, 0.9)' : 'rgba(250, 204, 21, 0.5)';
      }
      ctx.lineWidth = 2;
      ctx.strokeRect(pg.rightPanelX, blk.top, pg.rightPanelW, blk.height);
      ctx.restore();
      const rLabel = isClipped
        ? 'TERPOTONG (LANGKAU)'
        : rb?.rank
        ? `RANK #${rb.rank} • ${rb.totalKills ?? 0}K`
        : 'SCANNING...';
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(rLabel).width + 12;
      ctx.fillStyle = isClipped ? 'rgba(120, 53, 15, 0.88)' : 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(pg.rightPanelX + 6, blk.top + 6, tw, 20);
      ctx.fillStyle = isClipped ? '#FDE68A' : rb?.rank ? '#D7FF00' : '#FDE68A';
      ctx.fillText(rLabel, pg.rightPanelX + 12, blk.top + 19);
    });
    return;
  }

  const layout =
    lastScan?.layout?.cards?.length === 9
      ? lastScan.layout
      : computeSpectatorGridLayout(width, height, crop, 0);

  // Subtle viewport frame
  ctx.strokeStyle = 'rgba(215, 255, 0, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(layout.viewport.x, layout.viewport.y, layout.viewport.w, layout.viewport.h);

  // Team counter badge box
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    layout.teamCounterRect.x,
    layout.teamCounterRect.y,
    layout.teamCounterRect.w,
    layout.teamCounterRect.h
  );

  const scanMap = new Map((lastScan?.cards || []).map((c) => [c.index, c]));
  for (const rect of layout.cards) {
    const card = scanMap.get(rect.index);
    const isOcc = card?.isOccupied;
    const isElim = card?.isEliminated;

    ctx.strokeStyle = !card
      ? 'rgba(255,255,255,0.22)'
      : !isOcc
      ? 'rgba(255,255,255,0.12)'
      : isElim
      ? 'rgba(244,63,94,0.9)'
      : 'rgba(16,185,129,0.9)';
    ctx.lineWidth = isOcc ? 2 : 1;
    ctx.setLineDash(isOcc ? [] : [4, 4]);
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
    ctx.setLineDash([]);

    if (card && isOcc) {
      const slotNum = Number(card.slot) || 0;
      const tr = slotNum && trackedMap ? trackedMap[slotNum] : null;
      const st = slotNum && stabilityMap ? stabilityMap[slotNum] : null;
      const rawLumas = Array.isArray(card.rowMaxLumas) ? card.rowMaxLumas.slice(0, 4) : [];
      const squadSize = Math.max(
        1,
        Math.min(
          4,
          Number(st?.maxSquadSize) ||
            (rawLumas.length > 0 ? rawLumas.length : 4)
        )
      );
      const aliveCount =
        isElim || tr?.eliminated
          ? 0
          : Number.isFinite(Number(st?.confirmedAliveCount))
          ? Math.max(0, Math.min(squadSize, Number(st.confirmedAliveCount)))
          : Number.isFinite(Number(tr?.aliveCount))
          ? Math.max(0, Math.min(squadSize, Number(tr.aliveCount)))
          : rawLumas.length > 0
          ? Math.max(0, Math.min(squadSize, rawLumas.filter((v) => Number(v) >= 150).length))
          : card.isDimmed
          ? 0
          : squadSize;
      const deadCount = Math.max(0, squadSize - aliveCount);
      const displayKills =
        tr && Number.isFinite(Number(tr.kills)) ? Number(tr.kills) : Number(card.totalKills) || 0;
      const label = `#${card.slot || '?'} • ${displayKills}K • A${aliveCount} - D${deadCount}${isElim ? ' • OUT' : ''}`;
      ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = isElim ? 'rgba(159, 18, 57, 0.94)' : 'rgba(6, 78, 59, 0.92)';
      ctx.fillRect(rect.x + 4, rect.y + 4, tw, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, rect.x + 11, rect.y + 18);
    }
  }
}

export default function LiveCapturePanel({
  roomId = '',
  standings = null,
  matches = [],
  activeMatchIdx = 0,
  onSelectMatch,
  mapOptions = ['Erangel', 'Miramar', 'Rondo', 'Sanhok', 'Vikendi'],
  onChangeMatchMap,
  rows = [],
  bridgeConnected = false,
  onApplyLiveCaptureUpdate,
  onApplyMatchResultsToSheets,
  onSensorSummaryChange,
}) {
  const [crops, setCrops] = useState(loadSavedCrops);
  const [showFineCrop, setShowFineCrop] = useState({ A: false, B: false, C: false });
  const [engineSource, setEngineSource] = useState(() => {
    try {
      const saved = window.localStorage.getItem(ENGINE_SOURCE_STORAGE_KEY);
      if (saved === 'legacy_ocr' || saved === 'rust_onnx' || saved === BETA_ENGINE_KEY) return saved;
    } catch {
      // ignore storage read error
    }
    return 'legacy_ocr';
  });
  const [captureMode, setCaptureMode] = useState('dual'); // 'dual' | 'single'
  const [syncMode, setSyncMode] = useState('live'); // 'preview' | 'live'
  const [isRunning, setIsRunning] = useState(false);
  const [autoPauseOnError, setAutoPauseOnError] = useState(true);
  const [audioAlerts, setAudioAlerts] = useState(true);
  const [intervalMs, setIntervalMs] = useState(1000);
  const [sensorAlertBanner, setSensorAlertBanner] = useState('');
  const [eventLog, setEventLog] = useState([]);
  const [showAdbGuide, setShowAdbGuide] = useState(false);
  const [debugCopied, setDebugCopied] = useState(false);
  const [matchSlotCounts, setMatchSlotCounts] = useState({});
  const [finalizingResultMsg, setFinalizingResultMsg] = useState('');
  const [resultDropActive, setResultDropActive] = useState(false);
  const [isSweepingResult, setIsSweepingResult] = useState(false);
  const [resultTargetSrc, setResultTargetSrc] = useState('B');
  const [manualResultRankCount, setManualResultRankCount] = useState(0);
  const [isSnappingResult, setIsSnappingResult] = useState(false);
  const manualResultBlocksRef = useRef({ matchIdx: -1, map: new Map() });
  const [endgameTurbo, setEndgameTurbo] = useState(false);
  const finalResultInputRef = useRef(null);
  const forensicStatsRef = useRef({ motionSkipped: 0, partialSkipped: 0, lastMotionPct: 0, lastScanMs: 0 });
  const forensicRecorderRef = useRef(null);
  if (!forensicRecorderRef.current) {
    forensicRecorderRef.current = new LiveForensicRecorder({
      apiOrigin: 'http://127.0.0.1:3030',
      matchNo: activeMatchIdx + 1,
    });
  }
  useEffect(() => {
    setActiveForensicRecorder(forensicRecorderRef.current);
    return () => setActiveForensicRecorder(null);
  }, []);
  const forensicUiTimerRef = useRef(null);
  const lastHeaderMathSigRef = useRef('');
  const [forensicEnabled, setForensicEnabled] = useState(true);
  const [forensicFilter, setForensicFilter] = useState('ALL'); // 'ALL' | 'REJECTED' | 'COMMIT' | 'STATUS' | 'ADB' | 'SIMPLE'
  const [forensicTick, setForensicTick] = useState(0);
  const [forensicPreviewEvt, setForensicPreviewEvt] = useState(null);
  const [showForensicDiskDrawer, setShowForensicDiskDrawer] = useState(false);
  const [forensicDiskInfo, setForensicDiskInfo] = useState({ rootDir: '', sessions: [] });

  const recordForensic = useCallback((opts = {}) => {
    const rec = forensicRecorderRef.current;
    if (!rec || !rec.enabled) return null;
    const srcKey = opts.source || 'A';
    const canvas = opts.canvas !== undefined ? opts.canvas : workCanvasRefs.current[srcKey] || workCanvasRefs.current.A || null;
    const simNowMs =
      opts.simNowMs !== undefined
        ? opts.simNowMs
        : replayActiveRef.current && replayMediaTimeRef.current > 0
          ? Math.round(replayMediaTimeRef.current * 1000)
          : null;
    const evt = rec.record({
      ...opts,
      canvas,
      simNowMs,
      sweepSeq: opts.sweepSeq !== undefined ? opts.sweepSeq : adbPageStepRef.current || 0,
    });
    if (evt && !forensicUiTimerRef.current) {
      forensicUiTimerRef.current = window.setTimeout(() => {
        forensicUiTimerRef.current = null;
        setForensicTick((n) => n + 1);
      }, 220);
    }
    return evt;
  }, []);

  const refreshForensicDiskSessions = useCallback(async () => {
    try {
      const res = await fetch('http://127.0.0.1:3030/api/forensic/sessions');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok) {
        setForensicDiskInfo({
          rootDir: data.rootDir || '',
          sessions: Array.isArray(data.sessions) ? data.sessions : [],
        });
      }
    } catch {
      // Desktop server unavailable in web-only mode
    }
  }, []);

  // ADB Auto-Scroll states (for 1 Emulator mode so 1 screen sweeps #03–#22)
  const [adbConfig, setAdbConfig] = useState({
    enabled: true,
    bridgeOnline: false,
    adbPath: '',
    devices: [],
    serial: '',
    pageHoldMs: 2800,
    swipeDurationMs: 1150,
    pagesMode: 3, // 3 = Top (#03–#11) -> Mid (#09–#17) -> Bottom (#15–#22) | 2 = Top <-> Bottom
    lastError: '',
  });
  const adbPageStepRef = useRef(0);
  const adbLastScrollAtRef = useRef(0);
  const adbSettlingUntilRef = useRef(0);
  const adbFailStreakRef = useRef(0);
  const trackedSlotsRef = useRef({});
  const runSingleCaptureCycleRef = useRef(null);
  const roomIdRef = useRef(roomId);
  const eventLogRef = useRef(eventLog);

  const [sourceMeta, setSourceMeta] = useState({
    A: {
      streamActive: false,
      width: 0,
      height: 0,
      occupiedCount: 0,
      detectedSlots: [],
      unresolvedSlots: 0,
      duplicateSlots: [],
      remainingTeams: null,
      lastScanReason: '',
      frozenSeconds: 0,
      lastScanAt: 0,
    },
    B: {
      streamActive: false,
      width: 0,
      height: 0,
      occupiedCount: 0,
      detectedSlots: [],
      unresolvedSlots: 0,
      duplicateSlots: [],
      remainingTeams: null,
      lastScanReason: '',
      frozenSeconds: 0,
      lastScanAt: 0,
    },
    C: {
      streamActive: false,
      width: 0,
      height: 0,
      occupiedCount: 0,
      detectedSlots: [],
      unresolvedSlots: 0,
      duplicateSlots: [],
      remainingTeams: null,
      lastScanReason: '',
      frozenSeconds: 0,
      lastScanAt: 0,
    },
  });

  const [trackedSlots, setTrackedSlots] = useState({});

  const videoRefs = useRef({ A: null, B: null, C: null });
  const overlayRefs = useRef({ A: null, B: null, C: null });
  const streamsRef = useRef({ A: null, B: null, C: null });
  const workCanvasRefs = useRef({ A: null, B: null, C: null });
  const workerRef = useRef(null);
  const slotCacheRefs = useRef({ A: new Map(), B: new Map(), C: new Map() });
  const ignCacheRef = useRef(new Map());
  const visualIdentitiesRef = useRef(new Map());
  const bootstrapGateRef = useRef(null);
  const bootstrapBusyRef = useRef(false);
  const runPhase1BootstrapRef = useRef(null);
  const reconcileAbsentDnsSlotsRef = useRef(null);
  const prevPageSlotsKeyRef = useRef('');
  const lastStateRevRef = useRef(0);
  const replayMediaTimeRef = useRef(0);
  const replayLastTickMediaRef = useRef(-1);
  const replayRvfcIdRef = useRef(0);
  const appVersionRef = useRef('1.1.21');
  const [replayHistoryOpen, setReplayHistoryOpen] = useState(false);
  const [replayHistory, setReplayHistory] = useState([]);
  const [bootstrapPhase, setBootstrapPhase] = useState('IDLE');
  const [bootstrapProgress, setBootstrapProgress] = useState({ done: 0, total: 0 });
  const debugHistoryRef = useRef(loadDebugHistory());
  const sigRefs = useRef({
    A: { sig: null, unchangedSince: 0 },
    B: { sig: null, unchangedSince: 0 },
    C: { sig: null, unchangedSince: 0 },
  });
  const lastScanRefs = useRef({ A: null, B: null, C: null });
  const perMatchStoreRef = useRef({});
  const hydratedMatchKeyRef = useRef('');
  const prevMatchIdxRef = useRef(activeMatchIdx);
  const stabilityRef = useRef({});
  const elimCountRef = useRef(0);
  const remConsensusRef = useRef({ candidate: null, count: 0, committed: null });
  const remPlayersConsensusRef = useRef({ candidate: null, count: 0, committed: null });
  const initialPlayersRef = useRef(null);
  const lobbyTeamsRef = useRef(null);
  const [isBootstrappingIgns, setIsBootstrappingIgns] = useState(false);
  const [replayState, setReplayState] = useState({
    active: false,
    filename: '',
    matchId: '',
    playing: false,
    currentTime: 0,
    duration: 0,
    speed: 1,
    sandbox: true,
  });
  const replayFileInputRef = useRef(null);
  const replayUrlRef = useRef('');
  const replayMatchIdRef = useRef('');
  const replaySandboxRef = useRef(true);
  const replayActiveRef = useRef(false);
  const replayStatsRef = useRef({ frames: 0, anomalies: 0, kills: 0, nonKillDeaths: 0, saved: false, lastDir: '' });
  const [replayCleaning, setReplayCleaning] = useState(false);
  useEffect(() => () => {
    if (replayUrlRef.current) {
      URL.revokeObjectURL(replayUrlRef.current);
      replayUrlRef.current = '';
    }
    if (killDripTimerRef.current) {
      window.clearInterval(killDripTimerRef.current);
      killDripTimerRef.current = null;
    }
    killDripRef.current.clear();
    cardTemporalBufRef.current.clear();
    betaEmaRef.current.clear();
    latestBetaOnnxRef.current = { ts: 0, map: {} };
    adbMicroAtRef.current = 0;
  }, []);
  const postMatchConsensusRef = useRef({ key: '', count: 0, committedMatchIdx: null });
  const postResultSweepRef = useRef({ active: false, cancel: false });
  const runPostMatchFullResultSweepRef = useRef(null);
  const prevHealthRef = useRef('ready');
  const scanningLockRef = useRef(false);
  const lastCycleMsRef = useRef(1500);
  const trainSnapAtRef = useRef(0);

  const cropsRef = useRef(crops);
  const rowsRef = useRef(rows);
  const activeMatchIdxRef = useRef(activeMatchIdx);
  const syncModeRef = useRef(syncMode);
  const isRunningRef = useRef(isRunning);
  const adbConfigRef = useRef(adbConfig);
  const captureModeRef = useRef(captureMode);
  const intervalMsRef = useRef(intervalMs);
  const [recallOverride, setRecallOverride] = useState(() => {
    try {
      const saved = localStorage.getItem(RECALL_OVERRIDE_STORAGE_KEY);
      return saved === 'on' || saved === 'off' ? saved : 'auto';
    } catch {
      return 'auto';
    }
  });
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [shotFlashSrc, setShotFlashSrc] = useState('');
  const [customAdbTarget, setCustomAdbTarget] = useState('');
  const activeMatchMapName = String(
    matches?.[activeMatchIdx]?.map || standings?.matches?.[activeMatchIdx]?.map || ''
  ).trim();
  const isMapRondo = /rondo/i.test(activeMatchMapName);
  const isRondoRecallMode =
    recallOverride === 'on' ? true : recallOverride === 'off' ? false : isMapRondo;
  const rondoRecallModeRef = useRef(isRondoRecallMode);
  const handleCycleRecallOverride = useCallback(() => {
    setRecallOverride((prev) => {
      const next = prev === 'auto' ? 'on' : prev === 'on' ? 'off' : 'auto';
      try {
        localStorage.setItem(RECALL_OVERRIDE_STORAGE_KEY, next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);
  const endgameTurboRef = useRef(false);
  const adbZoneRef = useRef('top');
  const adbScrollMemRef = useRef(createAdbScrollMemory('default'));
  // Smooth Kill Drip Queue (`+1 kill / 1.00s` with self-canceling correction on over-reads)
  const killDripRef = useRef(new Map()); // slot -> { targetKills, shownKills, meta, matchIdx }
  const killDripTimerRef = useRef(null);
  // Temporal 3-frame median ring buffer per slot (suppresses 1-frame flash/smoke/compression glitches)
  const betaEmaRef = useRef(new Map()); // slot -> [p0, p1, p2, p3] EMA alive probs (Beta only)
  const latestBetaOnnxRef = useRef({ ts: 0, map: {} });
  const engineSourceRef = useRef(engineSource);
  useEffect(() => {
    engineSourceRef.current = engineSource;
  }, [engineSource]);
  const cardTemporalBufRef = useRef(new Map()); // slot -> { rows: [[],[],[],[]], bg: [], p98: [], dim: [] }
  // Anti-loop guard for instant post-swipe ADB micro-correction (max 1 retry per 2.5s)
  const adbMicroAtRef = useRef(0);
  const adbMicroInFlightRef = useRef(false);
  const [adbMemoryUi, setAdbMemoryUi] = useState({
    routeText: 'TOP → MID → BOT',
    xPct: 50,
    midLowPct: 73,
    midHighPct: 31,
    tunedCount: 0,
    lastDriftNote: '',
  });

  useEffect(() => {
    roomIdRef.current = roomId;
    eventLogRef.current = eventLog;
    cropsRef.current = crops;
    rowsRef.current = rows;
    activeMatchIdxRef.current = activeMatchIdx;
    syncModeRef.current = syncMode;
    isRunningRef.current = isRunning;
    adbConfigRef.current = adbConfig;
    captureModeRef.current = captureMode;
    intervalMsRef.current = intervalMs;
    rondoRecallModeRef.current = isRondoRecallMode;
  }, [roomId, eventLog, crops, rows, activeMatchIdx, syncMode, isRunning, adbConfig, captureMode, intervalMs, isRondoRecallMode]);

  // Hydrate and isolate detection state per Match (M1, M2, M3...) without leaking between matches
  useEffect(() => {
    const storeKey = `${roomId || 'local'}:${activeMatchIdx}`;
    if (hydratedMatchKeyRef.current === storeKey) return;

    const loaded = loadPerMatchStore(roomId);
    const prevIdx = prevMatchIdxRef.current;
    const isInitialMount = hydratedMatchKeyRef.current === '';
    let nextStore = { ...loaded, ...perMatchStoreRef.current };

    if (!isInitialMount && prevIdx !== activeMatchIdx) {
      nextStore = {
        ...nextStore,
        [String(prevIdx)]: {
          stability: { ...stabilityRef.current },
          elimCount: elimCountRef.current,
          trackedSlots: { ...trackedSlotsRef.current },
          eventLog: (eventLogRef.current || []).slice(0, 35),
        },
      };
      savePerMatchStore(roomId, nextStore);
    }
    perMatchStoreRef.current = nextStore;
    hydratedMatchKeyRef.current = storeKey;
    prevMatchIdxRef.current = activeMatchIdx;

    const targetSnap = nextStore[String(activeMatchIdx)] || null;
    stabilityRef.current = targetSnap?.stability ? { ...targetSnap.stability } : {};
    elimCountRef.current = Number(targetSnap?.elimCount) || 0;
    remConsensusRef.current = { candidate: null, count: 0, committed: null };
    lobbyTeamsRef.current = null;
    postMatchConsensusRef.current = { key: '', count: 0, committedMatchIdx: null };
    postResultSweepRef.current.cancel = true;
    trackedSlotsRef.current = targetSnap?.trackedSlots ? { ...targetSnap.trackedSlots } : {};
    setTrackedSlots(trackedSlotsRef.current);

    const counts = {};
    for (const [k, v] of Object.entries(nextStore)) {
      counts[k] = Object.keys(v?.trackedSlots || {}).length;
    }
    setMatchSlotCounts(counts);

    if (Array.isArray(targetSnap?.eventLog) && targetSnap.eventLog.length > 0) {
      setEventLog(targetSnap.eventLog);
    } else if (!isInitialMount) {
      setEventLog([
        {
          id: `${Date.now()}-switch`,
          time: new Date().toLocaleTimeString('ms-MY', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          kind: 'info',
          msg: `Match ${activeMatchIdx + 1} diasingkan — sedia untuk bacaan Match ${activeMatchIdx + 1}.`,
        },
      ]);
    } else {
      setEventLog([]);
    }

    if (!isInitialMount) {
      slotCacheRefs.current.A.clear();
      slotCacheRefs.current.B.clear();
      slotCacheRefs.current.C.clear();
      ignCacheRef.current.clear();
      visualIdentitiesRef.current.clear();
      bootstrapGateRef.current = null;
      prevPageSlotsKeyRef.current = '';
      setBootstrapPhase('IDLE');
      setBootstrapProgress({ done: 0, total: 0 });
      resetSpectatorKillCache();
      remPlayersConsensusRef.current = { candidate: null, count: 0, committed: null };
      initialPlayersRef.current = null;
      forensicRecorderRef.current?.reset({ matchNo: activeMatchIdx + 1 });
      lastHeaderMathSigRef.current = '';
      adbPageStepRef.current = 0;
      adbLastScrollAtRef.current = 0;
      adbSettlingUntilRef.current = 0;
    if (killDripTimerRef.current) {
      window.clearInterval(killDripTimerRef.current);
      killDripTimerRef.current = null;
    }
    killDripRef.current.clear();
    cardTemporalBufRef.current.clear();
    betaEmaRef.current.clear();
    latestBetaOnnxRef.current = { ts: 0, map: {} };
    adbMicroAtRef.current = 0;
      adbZoneRef.current = 'top';
      adbScrollMemRef.current.pageSlots = { top: [], mid: [], bot: [] };
      adbScrollMemRef.current.lastTransition = null;
      adbScrollMemRef.current.needsReanchorTop = false;
      setSensorAlertBanner('');
    }
  }, [roomId, activeMatchIdx]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CROP_STORAGE_KEY, JSON.stringify(crops));
    } catch {
      // ignore storage errors
    }
    drawCalibrationOverlay(overlayRefs.current.A, crops.A, lastScanRefs.current.A, trackedSlotsRef.current, stabilityRef.current);
    drawCalibrationOverlay(overlayRefs.current.B, crops.B, lastScanRefs.current.B, trackedSlotsRef.current, stabilityRef.current);
    drawCalibrationOverlay(overlayRefs.current.C, crops.C, lastScanRefs.current.C, trackedSlotsRef.current, stabilityRef.current);
  }, [crops]);

  const appendLog = useCallback((kind, msg) => {
    const time = new Date().toLocaleTimeString('ms-MY', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setEventLog((prev) => [{ id: `${Date.now()}-${Math.random()}`, time, kind, msg }, ...prev].slice(0, 35));
  }, []);

  const health = useMemo(
    () =>
      evaluateCaptureSensorHealth({
        sourceA: sourceMeta.A,
        sourceB: sourceMeta.B,
        sourceC: sourceMeta.C,
        rows,
        bridgeConnected,
        mode: captureMode,
        adbAutoScroll: adbConfig,
        isReplayMode: replayState.active,
        isReplayPaused: Boolean(replayState.active && !replayState.playing),
      }),
    [sourceMeta, rows, bridgeConnected, captureMode, adbConfig, replayState.active, replayState.playing]
  );

  const preflightChecks = useMemo(() => {
    const activeSources = ['A', 'B', 'C']
      .map((k) => ({ key: k, meta: sourceMeta?.[k] }))
      .filter((s) => Boolean(s.meta?.streamActive));
    const lowResSrc = activeSources.filter(
      (s) => Number(s.meta?.width) > 0 && Number(s.meta?.height) > 0 && Number(s.meta.height) < 700
    );
    const activeTeamRows = getActiveSheetRows(rows).rows;
    const withIgn = activeTeamRows.filter(
      (r) => String(r?.players || '').split(',').map((p) => p.trim()).filter((p) => p.length >= 2).length >= 2
    ).length;
    const adbReady = Boolean(adbConfig?.bridgeOnline && adbConfig?.serial);
    return [
      {
        id: 'res',
        ok: activeSources.length > 0 && lowResSrc.length === 0,
        label: 'Resolusi Skrin',
        detail:
          activeSources.length === 0
            ? 'Belum ada sumber aktif (sambung A/B/C)'
            : lowResSrc.length > 0
            ? `${lowResSrc.map((s) => `${s.key}:${s.meta.width}×${s.meta.height}`).join(', ')} (<720p, elak wireless blur)`
            : activeSources.map((s) => `${s.key}:${s.meta.width}×${s.meta.height}`).join(' · '),
      },
      {
        id: 'sync',
        ok: syncMode === 'live',
        label: 'Mod Sync',
        detail: syncMode === 'live' ? 'Live Sync aktif → Cloud / OBS Salad' : 'Mod Preview (data belum masuk OBS)',
      },
      {
        id: 'roster',
        ok: activeTeamRows.length >= 2 && withIgn === activeTeamRows.length,
        label: 'Roster & IGN',
        detail:
          activeTeamRows.length < 2
            ? 'Isi sekurang-kurangnya 2 team dalam Sheets'
            : withIgn === activeTeamRows.length
            ? `${withIgn}/${activeTeamRows.length} team lengkap IGN`
            : `${withIgn}/${activeTeamRows.length} team ada IGN (risiko salah padan OCR Result)`,
      },
      {
        id: 'recall',
        ok: true,
        label: 'Recall Mode',
        detail: isRondoRecallMode
          ? recallOverride === 'on'
            ? 'ON (Manual) — siling kill statik dimatikan'
            : 'ON (Auto Rondo) — siling kill statik dimatikan'
          : recallOverride === 'off'
          ? 'OFF (Manual) — siling kill statik aktif'
          : `OFF (${activeMatchMapName || 'Classic'}) — klik Recall untuk Event Recall`,
      },
      {
        id: 'scroll',
        ok: true,
        label: 'Android / iOS Scroll',
        detail: adbReady
          ? `ADB Ready (${adbConfig.serial}) — auto-scroll aktif`
          : 'Tanpa ADB (iPhone/iPad atau scroll manual + OCR Result)',
      },
      {
        id: 'phone',
        ok: true,
        info: true,
        label: 'Tetapan Telefon',
        detail: 'Do Not Disturb ON · Bahasa Game: English · Tutup True Tone / Eye Comfort',
      },
    ];
  }, [sourceMeta, rows, syncMode, adbConfig, isRondoRecallMode, recallOverride, activeMatchMapName]);
  const preflightPassCount = preflightChecks.filter((c) => c.ok && !c.info).length;
  const preflightCoreTotal = preflightChecks.filter((c) => !c.info).length;
  const preflightHasWarn = preflightPassCount < preflightCoreTotal;

  const refreshAdbStatus = useCallback(async (autoConnectIfEmpty = false) => {
    let status = await probeAdbBridge();
    if (status.bridgeOnline && autoConnectIfEmpty) {
      const activeSet = new Set(
        status.devices.filter((d) => d.state === 'device').map((d) => d.serial)
      );
      const targets = COMMON_ADB_PORTS
        .map((p) => `127.0.0.1:${p}`)
        .filter((s) => !activeSet.has(s));
      if (targets.length > 0) {
        await Promise.allSettled(targets.map((t) => connectAdbTarget(t)));
        status = await probeAdbBridge();
      }
    }
    setAdbConfig((prev) => {
      const stillValid = status.devices.some((d) => d.serial === prev.serial && d.state === 'device');
      return {
        ...prev,
        bridgeOnline: status.bridgeOnline,
        adbPath: status.adbPath,
        devices: status.devices,
        serial: stillValid ? prev.serial : status.preferredSerial || prev.serial,
        lastError: status.bridgeOnline && !status.error ? '' : prev.lastError,
      };
    });
    return status;
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(ENGINE_SOURCE_STORAGE_KEY, engineSource);
    } catch {
      // ignore storage write error
    }
  }, [engineSource]);

  useEffect(() => {
    if (engineSource === 'rust_onnx') return undefined;
    if (captureMode !== 'single' || !adbConfig.enabled) return undefined;
    const t = window.setTimeout(() => {
      refreshAdbStatus(true);
    }, 50);
    if (adbConfig.bridgeOnline && adbConfig.serial) {
      return () => window.clearTimeout(t);
    }
    const poll = window.setInterval(() => {
      refreshAdbStatus(true);
    }, 3500);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(poll);
    };
  }, [engineSource, captureMode, adbConfig.enabled, adbConfig.bridgeOnline, adbConfig.serial, refreshAdbStatus]);

  useEffect(() => {
    if (engineSource === 'rust_onnx') return;
    onSensorSummaryChange?.({
      isRunning,
      overall: health.overall,
      canRun: health.canRun,
      activeStreams: (sourceMeta.A.streamActive ? 1 : 0) + (sourceMeta.B.streamActive ? 1 : 0),
    });
  }, [engineSource, isRunning, health.overall, health.canRun, sourceMeta.A.streamActive, sourceMeta.B.streamActive, onSensorSummaryChange]);

  // Mid-game failure detector: if health drops from ok -> blocked while running, alert admin cleanly
  useEffect(() => {
    if (engineSource === 'rust_onnx') return;
    const prev = prevHealthRef.current;
    prevHealthRef.current = health.overall;
    if (isRunning && health.overall === 'blocked' && prev !== 'blocked') {
      const topErr = health.issues.find((i) => i.level === 'error')?.message || 'Kerosakan sumber dikesan.';
      setSensorAlertBanner(topErr);
      appendLog('error', `SENSOR AMARAN: ${topErr}`);
      if (audioAlerts) playSensorTone('error');
      if (autoPauseOnError) {
        setIsRunning(false);
        appendLog('warn', 'Auto-Pause diaktifkan untuk elak data salah masuk ke OBS.');
      }
    }
  }, [engineSource, health, isRunning, autoPauseOnError, audioAlerts, appendLog]);

  const stopSourceStream = useCallback((slotKey, reasonMsg = '') => {
    const stream = streamsRef.current[slotKey];
    if (stream) {
      stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      streamsRef.current[slotKey] = null;
    }
    if (videoRefs.current[slotKey]) {
      videoRefs.current[slotKey].srcObject = null;
    }
    slotCacheRefs.current[slotKey].clear();
    lastScanRefs.current[slotKey] = null;
    sigRefs.current[slotKey] = { sig: null, unchangedSince: 0 };
    setSourceMeta((prev) => ({
      ...prev,
      [slotKey]: {
        streamActive: false,
        width: 0,
        height: 0,
        occupiedCount: 0,
        detectedSlots: [],
        remainingTeams: null,
        lastScanReason: reasonMsg ? 'DISCONNECTED' : '',
        frozenSeconds: 0,
        lastScanAt: 0,
      },
    }));
    if (reasonMsg) {
      setSensorAlertBanner(reasonMsg);
      appendLog('error', reasonMsg);
      if (audioAlerts) playSensorTone('error');
      if (autoPauseOnError && isRunningRef.current) {
        setIsRunning(false);
      }
    }
  }, [appendLog, audioAlerts, autoPauseOnError]);

  // Cleanup all streams & worker on unmount
  useEffect(() => {
    const streamsSnap = streamsRef.current;
    return () => {
      postResultSweepRef.current.cancel = true;
      streamsSnap.A?.getTracks().forEach((t) => t.stop());
      streamsSnap.B?.getTracks().forEach((t) => t.stop());
      workerRef.current?.terminate?.().catch(() => {});
      workerRef.current = null;
    };
  }, []);

  const ensureWorker = useCallback(async () => {
    if (!workerRef.current) {
      workerRef.current = await createSpectatorWorkerPool();
    }
    return workerRef.current;
  }, []);

  const processOneSource = useCallback(async (slotKey) => {
    const video = videoRefs.current[slotKey];
    const stream = streamsRef.current[slotKey];
    const isReplaySrc = slotKey === 'A' && replayActiveRef.current;
    if (!video || (!stream && !isReplaySrc) || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    if (!isReplaySrc) {
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') {
        stopSourceStream(slotKey, `Sumber ${slotKey} terputus (track stopped). Pilih semula tingkap emulator.`);
        return null;
      }
    } else {
      // Backfill real MP4 dimensions if still 0x0 on early frame
      setSourceMeta((prev) =>
        prev.A.width === video.videoWidth && prev.A.height === video.videoHeight
          ? prev
          : { ...prev, A: { ...prev.A, width: video.videoWidth, height: video.videoHeight, streamActive: true } }
      );
    }

    let wCanvas = workCanvasRefs.current[slotKey];
    if (!wCanvas) {
      wCanvas = document.createElement('canvas');
      workCanvasRefs.current[slotKey] = wCanvas;
    }
    // Keep standard 16:9 captures at 1280px for speed, but preserve 1600px on ultrawide scrcpy phones
    // (Infinix 20:9 inside 16:9 has narrower pillarboxed digits that lose Tesseract confidence at 1280px)
    const maxCapW = cropsRef.current?.[slotKey]?.id === 'scrcpy_phone' ? 1600 : 1280;
    const scale = video.videoWidth > maxCapW ? maxCapW / video.videoWidth : 1;
    wCanvas.width = Math.round(video.videoWidth * scale);
    wCanvas.height = Math.round(video.videoHeight * scale);
    const wCtx = wCanvas.getContext('2d', { willReadFrequently: true });

    // Penapis Frame Pegun: reject frames still moving from ADB scroll or fade transition before running OCR
    const motionRes = await captureSettledVideoFrame(video, wCanvas, wCtx);
    forensicStatsRef.current.lastMotionPct = motionRes.motionPct;
    if (!motionRes.settled) {
      forensicStatsRef.current.motionSkipped += 1;
      recordForensic({
        category: 'ADB_SENSOR',
        action: 'FRAME_SKIPPED',
        reasonCode: 'MOTION_SKIPPED',
        priority: 'low',
        source: slotKey,
        message: `Frame ${slotKey} dilangkau kerana gerakan skrin ${motionRes.motionPct}%`,
        details: { motionPct: motionRes.motionPct, source: slotKey },
        captureSnapshot: false,
      });
      setSourceMeta((prev) => ({
        ...prev,
        [slotKey]: {
          ...prev[slotKey],
          streamActive: true,
          lastScanReason: `MOTION_SKIPPED (${motionRes.motionPct}%)`,
          motionPct: motionRes.motionPct,
          lastScanAt: Date.now(),
        },
      }));
      return { slotKey, motionSkipped: true, motionPct: motionRes.motionPct, scanMs: 0, scan: null };
    }

    const scanT0 = performance.now();
    const worker = await ensureWorker();
    const crop = cropsRef.current[slotKey];
    // Keep slot cache active ONLY in stationary Dual mode? No — parallel 4-worker OCR reads all slots freshly (~150ms), preventing stale frozen slots
    const isSingleMode = captureModeRef.current === 'single';
    const hasCachedAll = false;
    const settledOutMap = new Map();
    for (const [sKey, stVal] of Object.entries(stabilityRef.current || {})) {
      const sNum = Number(sKey);
      const elimScans = stVal?.settledElimScans || 0;
      const cachedPlayers = trackedSlotsRef.current?.[sNum]?.players || [];
      const hasRealIgn = cachedPlayers.some((p) => {
        const name = String(p?.ign || '').trim();
        return name.length >= 2 && !/^player\s*\d+$/i.test(name);
      });
      // Periodically re-check OUT cards (every 12th scan), never freeze a slot lacking real IGNs,
      // and keep OCR open for 4 settled scans so kills finish double-confirming after instant OUT.
      const dueForRecheck = elimScans > 0 && elimScans % 12 === 0;
      const killSettled = !Array.isArray(stVal?.killVoteWindow) || stVal.killVoteWindow.length === 0;
      if (stVal?.eliminated && elimScans >= 4 && killSettled && !dueForRecheck && hasRealIgn && !(stVal.aliveHealFrames > 0) && trackedSlotsRef.current?.[sNum]) {
        settledOutMap.set(sNum, {
          kills: stVal.kills,
          players: cachedPlayers,
        });
      }
    }
    // In Triple (A+B+C), let B skip slots already read on A, and lock C strictly to Slots #21, #22, #23 (cuts ~70% OCR load on C)
    let skipSlotsSet = null;
    if (captureModeRef.current === 'triple' && slotKey === 'C') {
      const skipForC = new Set();
      for (let s = 1; s <= 30; s += 1) {
        if (s !== 21 && s !== 22 && s !== 23) skipForC.add(s);
      }
      skipSlotsSet = skipForC;
    } else if (captureModeRef.current === 'triple' && slotKey === 'B') {
      const covered = new Set();
      if (streamsRef.current.A) {
        const prevScan = lastScanRefs.current.A;
        if (prevScan?.ok && Array.isArray(prevScan.cards)) {
          for (const c of prevScan.cards) {
            if (c?.isOccupied && c.slot && !c.shiftedFrameSuspect) covered.add(Number(c.slot));
          }
        }
      }
      if (covered.size > 0) skipSlotsSet = covered;
    }
    const aliveSlotsSet = new Set();
    for (const r of rowsRef.current || []) {
      const sNum = Number(r?.slot);
      if (!sNum) continue;
      if (!stabilityRef.current?.[sNum]?.eliminated) aliveSlotsSet.add(sNum);
    }
    for (const [sKey, stVal] of Object.entries(stabilityRef.current || {})) {
      const sNum = Number(sKey);
      if (sNum && !stVal?.eliminated) aliveSlotsSet.add(sNum);
    }
    const adbScrollTarget =
      captureModeRef.current === 'dual' ? 'B' : captureModeRef.current === 'single' ? 'A' : null;
    const isScrollingSource = Boolean(
      adbConfigRef.current?.enabled &&
        adbScrollTarget === slotKey &&
        Date.now() - (adbLastScrollAtRef.current || 0) < 3500
    );
    const scan = await scanSpectatorCanvas(wCanvas, crop, worker, {
      slotCacheByCell: isSingleMode ? null : slotCacheRefs.current[slotKey],
      skipSlotOcrIfCached: hasCachedAll,
      sheetRows: rowsRef.current,
      ignCacheBySlot: ignCacheRef.current,
      visualIdentitiesBySlot: visualIdentitiesRef.current,
      extractIgns: !isRunningRef.current,
      settledOutMap,
      skipSlotsSet,
      aliveSlotsSet,
      isScrollingSource,
    });
    const scanMs = Math.round(performance.now() - scanT0);
    forensicStatsRef.current.lastScanMs = scanMs;
    lastScanRefs.current[slotKey] = scan;

    // Closed-loop ADB Scroll Memory: in single mode learn from A; in dual mode learn from B (#12–#20 <-> #21–#22)
    const adbLearnSlot = captureModeRef.current === 'dual' ? 'B' : 'A';
    if (scan?.reason === 'HALF_CUT_GRID_SKIP') {
      forensicStatsRef.current.partialSkipped += 1;
      recordForensic({
        category: 'ADB_SENSOR',
        action: 'FRAME_SKIPPED',
        reasonCode: 'HALF_CUT_GRID_SKIP',
        priority: 'high',
        source: slotKey,
        canvas: wCanvas,
        message: `Frame ${slotKey} ditolak — kad terpotong separuh di ${scan.halfCut?.cutYPct ?? '?'}% (baris ${(scan.halfCut?.row ?? 0) + 1}, ${scan.halfCut?.matchedCols ?? 0} lajur)`,
        details: { halfCut: scan.halfCut || null, source: slotKey },
        captureSnapshot: true,
      });
    }
    if (
      slotKey === adbLearnSlot &&
      (scan?.ok || scan?.reason === 'HALF_CUT_GRID_SKIP') &&
      Array.isArray(scan.cards) &&
      scan.cards.length > 0
    ) {
      const resKey = video.videoWidth && video.videoHeight ? `${video.videoWidth}x${video.videoHeight}` : 'default';
      if (adbScrollMemRef.current.resKey !== resKey) {
        const nextMem = createAdbScrollMemory(resKey);
        nextMem.pageSlots = adbScrollMemRef.current.pageSlots;
        adbScrollMemRef.current = nextMem;
      }
      const tuneRes = learnFromAdbScan(adbScrollMemRef.current, {
        zone: adbZoneRef.current || 'top',
        scan,
        canvasW: wCanvas.width,
        canvasH: wCanvas.height,
      });
      if (tuneRes.visualZone && tuneRes.visualZone !== adbZoneRef.current) {
        adbZoneRef.current = tuneRes.visualZone;
      }
      if (tuneRes.tuned) {
        const calNow = adbScrollMemRef.current.cal;
        setAdbMemoryUi((prev) => ({
          ...prev,
          xPct: calNow.xPct,
          midLowPct: calNow.midLowPct,
          midHighPct: calNow.midHighPct,
          tunedCount: calNow.tunedCount,
          lastDriftNote: tuneRes.note,
        }));
        appendLog('info', `🎯 Memori ADB Auto-Laras: ${tuneRes.note}`);
        recordForensic({
          category: 'ADB_SENSOR',
          action: 'ADB_MEMORY_TUNE',
          reasonCode: 'ADB_Y_AUTO_TUNE',
          priority: 'normal',
          source: 'A',
          canvas: wCanvas,
          message: `Memori ADB Auto-Laras (${resKey}): ${tuneRes.note}`,
          details: { resKey, cal: { ...calNow }, pageSlots: { ...adbScrollMemRef.current.pageSlots } },
          captureSnapshot: true,
        });
      }
      // Instant 1-shot ADB micro-correction on overshoot/undershoot (with 2.5s anti-loop guard)
      const adbNow = adbConfigRef.current;
      const adbMicroSlot = captureModeRef.current === 'dual' ? 'B' : 'A';
      if (
        tuneRes.microSwipe &&
        isRunningRef.current &&
        !replayActiveRef.current &&
        captureModeRef.current !== 'triple' &&
        (captureModeRef.current === 'single' || Boolean(streamsRef.current.B)) &&
        adbNow.enabled &&
        adbNow.bridgeOnline &&
        adbNow.serial &&
        !adbMicroInFlightRef.current &&
        Date.now() - adbMicroAtRef.current >= 3500
      ) {
        adbMicroAtRef.current = Date.now();
        adbMicroInFlightRef.current = true;
        const ms = tuneRes.microSwipe;
        sendAdbScrollSwipe({
          serial: adbNow.serial,
          direction: ms.direction,
          durationMs: ms.durationMs,
          xPct: ms.xPct,
          lowPct: ms.lowPct,
          highPct: ms.highPct,
        })
          .then((res) => {
            if (res?.ok) {
              slotCacheRefs.current[adbMicroSlot].clear();
              adbZoneRef.current = ms.targetZone || 'mid';
              const settleAt = Date.now() + 650;
              adbSettlingUntilRef.current = settleAt;
              adbLastScrollAtRef.current = settleAt;
              appendLog('info', `⚡ ADB Micro-Correct: ${ms.reason}`);
              recordForensic({
                category: 'ADB_SENSOR',
                action: 'ADB_MICRO_CORRECT',
                reasonCode: 'ADB_INSTANT_CORRECTION',
                priority: 'normal',
                source: adbMicroSlot,
                message: `ADB Micro-Correct: ${ms.reason}`,
                details: { ...ms },
                captureSnapshot: false,
              });
            }
          })
          .catch(() => {})
          .finally(() => {
            adbMicroInFlightRef.current = false;
          });
      }
    }

    // Auto Phase 1 -> Phase 2 IGN Bootstrap Gate: runs fresh for EVERY match (handles sub-players/roster swaps),
    // sweeps TOP -> MID -> BOTTOM with RapidOCR + Sobel 64x16, then stops RapidOCR cleanly in PHASE_2_LIVE.
    if (isRunningRef.current && slotKey === 'A' && scan?.ok && Array.isArray(scan.cards) && scan.cards.length > 0) {
      const curMatchIdx = activeMatchIdxRef.current;
      const needFreshPhase1 =
        !bootstrapGateRef.current || bootstrapGateRef.current.matchIdx !== curMatchIdx;
      if (needFreshPhase1) {
        visualIdentitiesRef.current.clear();
        ignCacheRef.current.clear();
        prevPageSlotsKeyRef.current = '';
        const activeRosterRows = (rowsRef.current || []).filter((r) => !r?.hidden && r?.teamName);
        const rosterSlotNums = activeRosterRows.map((r, i) => Number(r?.slot) || i + 1).filter((n) => n >= 1 && n <= 25);
        const slotMin = rosterSlotNums.length > 0 ? Math.min(...rosterSlotNums) : 3;
        const slotMax = rosterSlotNums.length > 0 ? Math.max(...rosterSlotNums) : 22;
        const expected = Math.max(
          4,
          Math.min(25, Number(scan.remainingTeams) || activeRosterRows.length || 20)
        );
        const newGate = createBootstrapGate({
          expectedTeams: expected,
          validSlotMin: slotMin,
          validSlotMax: slotMax,
          maxCycles: 2,
          timeoutMs: 25000,
          startedAtMs: Date.now(),
        });
        newGate.matchIdx = curMatchIdx;
        bootstrapGateRef.current = newGate;
        setBootstrapPhase('PHASE_1_BOOTSTRAP');
        setBootstrapProgress({ done: 0, total: newGate.expectedTeams });
        recordForensic({
          category: 'BOOTSTRAP_IGN',
          action: 'PHASE_1_START',
          reasonCode: 'PHASE_1_MATCH_INIT',
          priority: 'normal',
          message: `Match ${curMatchIdx + 1}: Mula Fasa 1 Ekstrak IGN (sasaran ${newGate.expectedTeams} pasukan, slot #${slotMin}..#${slotMax})`,
          details: { matchNo: curMatchIdx + 1, expectedTeams: newGate.expectedTeams, slotMin, slotMax },
          captureSnapshot: false,
        });
      }
      const gate = bootstrapGateRef.current;
      // Always record physically visible occupied slots for DNS/absent-team detection
      if (gate) {
        for (const c of scan.cards) {
          if (c.isOccupied && Number.isFinite(Number(c.slot)) && Number(c.slot) >= 1) {
            gate.seenPhysicalSlots.add(Number(c.slot));
          }
        }
      }
      if (gate && gate.phase === 'PHASE_1_BOOTSTRAP') {
        const occSlotsSorted = scan.cards
          .filter((c) => c.isOccupied && c.slot)
          .map((c) => Number(c.slot))
          .sort((a, b) => a - b);
        const slotsKey = occSlotsSorted.join(',');
        // Stagnation bottom-wall detection works for ANY lobby size (e.g. 16 teams ending at #18)
        if (
          slotsKey &&
          slotsKey === prevPageSlotsKeyRef.current &&
          (adbZoneRef.current === 'bot' || adbZoneRef.current === 'bottom') &&
          gate.seenPhysicalSlots.size >= Math.min(8, gate.expectedTeams)
        ) {
          gate.bottomWallHit = true;
        }
        if (slotsKey) prevPageSlotsKeyRef.current = slotsKey;
        const evalBefore = evaluateBootstrapGate(gate, { nowMs: Date.now() });
        if (evalBefore.complete) {
          setBootstrapPhase('PHASE_2_LIVE');
          recordForensic({
            category: 'BOOTSTRAP_IGN',
            action: 'PHASE_2_ENTER',
            reasonCode: `PHASE_1_${evalBefore.reason}`,
            priority: 'normal',
            message: `Match ${curMatchIdx + 1}: Fasa 1 tamat (${evalBefore.validCount}/${gate.expectedTeams} slot, ${evalBefore.reason}) → beralih ke Fasa 2 Live`,
            details: { matchNo: curMatchIdx + 1, validCount: evalBefore.validCount, expectedTeams: gate.expectedTeams, reason: evalBefore.reason },
            captureSnapshot: false,
          });
          if (evalBefore.reason !== 'TIME_SAFETY_TIMEOUT') {
            reconcileAbsentDnsSlotsRef.current?.(gate);
          }
        } else {
          runPhase1BootstrapRef.current?.(wCanvas, scan.cards, { silent: true });
        }
      } else if (gate && gate.phase === 'PHASE_2_LIVE' && gate.bottomWallHit && !gate.dnsReconciled) {
        // Also reconcile absent DNS slots once bottom wall is reached even if Phase 1 timed out earlier
        reconcileAbsentDnsSlotsRef.current?.(gate);
      }
    }

    // Sync overlay canvas dimensions & draw HUD grid box indicators
    const ov = overlayRefs.current[slotKey];
    if (ov) {
      if (ov.width !== wCanvas.width || ov.height !== wCanvas.height) {
        ov.width = wCanvas.width;
        ov.height = wCanvas.height;
      }
      drawCalibrationOverlay(ov, crop, scan, trackedSlotsRef.current, stabilityRef.current);
    }

    // Track freeze duration (pause counter when local MP4 Replay video is intentionally paused)
    const now = Date.now();
    const sigState = sigRefs.current[slotKey];
    let frozenSeconds = 0;
    if (isReplaySrc && video.paused) {
      sigState.sig = scan.diag?.signature;
      sigState.unchangedSince = now;
    } else if (sigState.sig === scan.diag?.signature) {
      if (!sigState.unchangedSince) sigState.unchangedSince = now;
      frozenSeconds = Math.round((now - sigState.unchangedSince) / 1000);
    } else {
      sigState.sig = scan.diag?.signature;
      sigState.unchangedSince = now;
    }

    const occCards = scan.cards.filter((c) => c.isOccupied);
    const detectedSlots = occCards.filter((c) => c.slot).map((c) => c.slot);
    const unresolvedSlots = occCards.filter((c) => !c.slot).length;
    const seen = new Set();
    const duplicateSlots = [];
    for (const s of detectedSlots) {
      if (seen.has(s) && !duplicateSlots.includes(s)) duplicateSlots.push(s);
      seen.add(s);
    }
    setSourceMeta((prev) => ({
      ...prev,
      [slotKey]: {
        streamActive: true,
        width: video.videoWidth,
        height: video.videoHeight,
        occupiedCount: scan.occupiedCount,
        detectedSlots,
        unresolvedSlots,
        duplicateSlots,
        remainingTeams: scan.remainingTeams,
        lastScanReason: scan.reason,
        motionPct: motionRes.motionPct,
        scanMs,
        frozenSeconds,
        lastScanAt: now,
      },
    }));

    return { slotKey, scan, motionPct: motionRes.motionPct, scanMs };
  }, [ensureWorker, stopSourceStream]);

  const applyStabilityAndSync = useCallback(
    (scanResults, targetMatchIdx = activeMatchIdxRef.current, prefetchedOnnxBySource = null) => {
      if (targetMatchIdx !== activeMatchIdxRef.current) return;
      const validResults = scanResults.filter((r) => r && r.scan?.ok);
      if (validResults.length === 0) return;

      const { rows: activeRows, hasConfiguredRoster } = getActiveSheetRows(rowsRef.current || []);
      const rowBySlot = new Map(
        activeRows.map((r, idx) => [Number(r?.slot) || idx + 1, r])
      );

      // Post-Match Result screen auto-finish: if ADB is connected in 1-emulator mode, sweep full #1–#22
      // Otherwise fall back cleanly to locking #1 (WWCD) & #2 Place with 2-frame consensus
      const postResult = validResults.find((r) => r.scan?.isPostMatchResult);
      if (postResult) {
        if (postResultSweepRef.current.active) return;
        const adbNow = adbConfigRef.current;
        const canFullSweepAdb =
          captureModeRef.current === 'single' &&
          adbNow.enabled &&
          adbNow.bridgeOnline &&
          Boolean(adbNow.serial) &&
          postMatchConsensusRef.current.committedMatchIdx !== targetMatchIdx;
        if (
          canFullSweepAdb &&
          isRunningRef.current &&
          syncModeRef.current === 'live' &&
          runPostMatchFullResultSweepRef.current
        ) {
          const cur = postMatchConsensusRef.current;
          const nextCount = cur.key === 'POST_SWEEP_READY' ? cur.count + 1 : 1;
          postMatchConsensusRef.current = {
            key: 'POST_SWEEP_READY',
            count: nextCount,
            committedMatchIdx: cur.committedMatchIdx,
          };
          if (nextCount >= 2) {
            postMatchConsensusRef.current.committedMatchIdx = targetMatchIdx;
            runPostMatchFullResultSweepRef.current(true);
          }
          return;
        }
        const pm = postResult.scan?.postMatch;
        if (
          pm?.ok &&
          pm.wwcd?.slot &&
          pm.second?.slot &&
          pm.wwcd.slot !== pm.second.slot &&
          postMatchConsensusRef.current.committedMatchIdx !== targetMatchIdx
        ) {
          const r1 = rowBySlot.get(Number(pm.wwcd.slot));
          const r2 = rowBySlot.get(Number(pm.second.slot));
          if (r1 && !r1.locked && r2 && !r2.locked) {
            const cKey = `${pm.wwcd.slot}:${pm.wwcd.totalKills}:${pm.second.slot}:${pm.second.totalKills}`;
            const cur = postMatchConsensusRef.current;
            const nextCount = cur.key === cKey ? cur.count + 1 : 1;
            postMatchConsensusRef.current = {
              key: cKey,
              count: nextCount,
              committedMatchIdx: cur.committedMatchIdx,
            };
            const neededPostFrames = isRunningRef.current && syncModeRef.current === 'live' ? 2 : 1;
            if (nextCount >= neededPostFrames && isRunningRef.current && syncModeRef.current === 'live') {
              postMatchConsensusRef.current.committedMatchIdx = targetMatchIdx;
              const nextStability = { ...(stabilityRef.current || {}) };
              const nextTracked = { ...(trackedSlotsRef.current || {}) };

              nextStability[pm.wwcd.slot] = {
                ...(nextStability[pm.wwcd.slot] || {}),
                kills: pm.wwcd.totalKills,
                eliminated: false,
                elimRank: 1,
                pendingElimFrames: 0,
              };
              nextTracked[pm.wwcd.slot] = {
                slot: pm.wwcd.slot,
                teamName: r1.teamName || pm.wwcd.teamName,
                players: pm.wwcd.players || [],
                source: postResult.slotKey,
                kills: pm.wwcd.totalKills,
                eliminated: false,
                elimRank: 1,
                matchedSheet: true,
              };

              nextStability[pm.second.slot] = {
                ...(nextStability[pm.second.slot] || {}),
                kills: pm.second.totalKills,
                eliminated: true,
                elimRank: 2,
                pendingElimFrames: 0,
              };
              nextTracked[pm.second.slot] = {
                slot: pm.second.slot,
                teamName: r2.teamName || pm.second.teamName,
                players: pm.second.players || [],
                source: postResult.slotKey,
                kills: pm.second.totalKills,
                eliminated: true,
                elimRank: 2,
                matchedSheet: true,
              };

              stabilityRef.current = nextStability;
              trackedSlotsRef.current = nextTracked;
              setTrackedSlots(nextTracked);
              const updatedStore = {
                ...perMatchStoreRef.current,
                [String(targetMatchIdx)]: {
                  stability: nextStability,
                  elimCount: elimCountRef.current,
                  trackedSlots: nextTracked,
                  eventLog: eventLogRef.current.slice(0, 35),
                },
              };
              perMatchStoreRef.current = updatedStore;
              savePerMatchStore(roomIdRef.current, updatedStore);

              const postUpdates = [
                {
                  slot: pm.wwcd.slot,
                  rowId: r1.id,
                  kills: pm.wwcd.totalKills,
                  newlyEliminated: false,
                  eliminated: false,
                  wwcdRank: 1,
                  officialFinal: true,
                  players: (pm.wwcd.players || []).map((p) => p.ign).filter(Boolean).join(', '),
                  playerStats: (pm.wwcd.players || []).map((p) => ({
                    ign: p.ign,
                    kills: Number(p.kills) || 0,
                  })),
                },
                {
                  slot: pm.second.slot,
                  rowId: r2.id,
                  kills: pm.second.totalKills,
                  newlyEliminated: false,
                  eliminated: true,
                  elimRank: 2,
                  officialFinal: true,
                  players: (pm.second.players || []).map((p) => p.ign).filter(Boolean).join(', '),
                  playerStats: (pm.second.players || []).map((p) => ({
                    ign: p.ign,
                    kills: Number(p.kills) || 0,
                  })),
                },
              ];
              const liveMatchMvp = computeMatchMvpFromTracked(nextTracked);
              onApplyLiveCaptureUpdate?.(postUpdates, targetMatchIdx, liveMatchMvp);
              appendLog(
                'elim',
                `🏆 AUTO-FINISH RESULT: #1 WWCD #${String(pm.wwcd.slot).padStart(2, '0')} (${r1.teamName} • ${pm.wwcd.totalKills}K) & #2 #${String(pm.second.slot).padStart(2, '0')} (${r2.teamName} • ${pm.second.totalKills}K) dikemaskini!`
              );
              if (audioAlerts) playSensorTone('elim');
              setIsRunning(false);
            }
          }
        }
        return;
      }
      postMatchConsensusRef.current.key = '';
      postMatchConsensusRef.current.count = 0;

      // Identify duplicate Sheet rosters (e.g. two slots carrying identical players) so Live OCR can auto-heal the mismatched slot
      const rosterSigCounts = new Map();
      for (const r of activeRows) {
        const sig = String(r?.players || '').toLowerCase().replace(/\s+/g, '').trim();
        if (sig.length >= 6) rosterSigCounts.set(sig, (rosterSigCounts.get(sig) || 0) + 1);
      }
      const dupRosterSlots = new Set();
      for (const r of activeRows) {
        const sig = String(r?.players || '').toLowerCase().replace(/\s+/g, '').trim();
        if (sig.length >= 6 && (rosterSigCounts.get(sig) || 0) >= 2) {
          dupRosterSlots.add(Number(r.slot));
        }
      }

      // Ignore empty/placeholder & absent DNS slots so a 16-team room in a 20-team Sheet never inflates totalSquads
      const absentDnsCount = Object.values(stabilityRef.current || {}).filter((s) => s?.absentDns).length;
      const nonDnsActiveRows = Math.max(4, activeRows.length - absentDnsCount);
      const observedActiveSlots = Object.keys(stabilityRef.current).filter(
        (s) => (!hasConfiguredRoster || rowBySlot.has(Number(s))) && !stabilityRef.current[s]?.absentDns
      ).length;
      const totalSquads =
        lobbyTeamsRef.current && lobbyTeamsRef.current >= 4 && lobbyTeamsRef.current <= activeRows.length
          ? lobbyTeamsRef.current
          : hasConfiguredRoster
          ? Math.max(nonDnsActiveRows, observedActiveSlots)
          : Math.max(rowBySlot.size || 20, Object.keys(stabilityRef.current).length);

      const curElimSquadCount = Object.values(stabilityRef.current || {}).filter(
        (s) => s?.eliminated && !s?.absentDns
      ).length;
      const maxRealisticRem = Math.max(1, totalSquads - Math.max(0, curElimSquadCount - 2));
      // PUBG Physics floor: header "Team Y" cannot be lower than unique bright alive cards across ALL active screens (A+B+C)
      const visibleAliveSlotSet = new Set();
      const collectAliveSlots = (cardsList) => {
        for (const c of cardsList || []) {
          if (
            c?.isOccupied &&
            c.slot &&
            !c.shiftedFrameSuspect &&
            !c.isEliminated &&
            !c.isDimmed &&
            !c.hasElimsBadge &&
            Number(c.p98IgnLuma ?? 200) >= 165
          ) {
            visibleAliveSlotSet.add(Number(c.slot));
          }
        }
      };
      for (const r of validResults) collectAliveSlots(r.scan?.cards);
      for (const sk of ['A', 'B', 'C']) {
        if (!streamsRef.current[sk]) continue;
        const prev = lastScanRefs.current[sk];
        if (prev?.ok && Array.isArray(prev.cards)) collectAliveSlots(prev.cards);
      }
      const visibleAliveCards = visibleAliveSlotSet.size;

      // Compute consensus remainingTeams: reject impossible spikes > maxRealisticRem, < visibleAliveCards, and upward jumps
      const rc = remConsensusRef.current;
      let stableRemainingTeams = rc.committed;
      const rawRemList = validResults
        .map((r) => r.scan?.remainingTeams)
        .filter((n) => {
          if (!Number.isFinite(n) || n < 1) return false;
          if (visibleAliveCards >= 2 && n < visibleAliveCards) return false;
          if (curElimSquadCount >= 4 && n > maxRealisticRem + 2) return false;
          return true;
        });
      // Auto-heal poisoned committed remT (e.g. stuck at 2 while 10+ bright cards are visibly alive on A+B)
      if (rc.committed !== null && visibleAliveCards >= 2 && rc.committed < visibleAliveCards) {
        const healedRem = rawRemList.length > 0 ? Math.max(...rawRemList) : visibleAliveCards;
        rc.committed = Math.max(visibleAliveCards, healedRem);
        rc.candidate = rc.committed;
        rc.count = 0;
      }
      if (rawRemList.length > 0) {
        // In Multi-Screen mode (A+B+C), use median; in Dual (2 screens) if they split sharply (e.g. 2 vs 15),
        // prefer the reading closer to committed/realistic count instead of blindly picking the smaller corrupted digit.
        const sortedRem = [...rawRemList].sort((a, b) => a - b);
        let rawRem;
        if (sortedRem.length >= 3) {
          rawRem = sortedRem[Math.floor(sortedRem.length / 2)];
        } else if (sortedRem.length === 2 && sortedRem[1] - sortedRem[0] >= 3) {
          const anchor = rc.committed ?? maxRealisticRem;
          rawRem =
            Math.abs(sortedRem[1] - anchor) <= Math.abs(sortedRem[0] - anchor)
              ? sortedRem[1]
              : sortedRem[0];
        } else {
          rawRem = sortedRem[0];
        }
        // Lock true match lobby size early so absent/AFK Sheet teams (e.g. 16 teams in a 20-team Sheet) never inflate placement math
        if (
          !lobbyTeamsRef.current &&
          curElimSquadCount <= 1 &&
          hasConfiguredRoster &&
          rawRem >= Math.max(4, activeRows.length - 8) &&
          rawRem <= activeRows.length
        ) {
          lobbyTeamsRef.current = rawRem;
        }
        const plausibleRem = rawRem;
        if (rc.committed === null) {
          rc.committed = plausibleRem;
          rc.candidate = plausibleRem;
          rc.count = 1;
        } else if (plausibleRem > rc.committed + 1 && rc.committed <= totalSquads - 3) {
          // Remaining teams in a match cannot climb back up (e.g. 2 -> 12/17 glitch)
          rc.candidate = rc.committed;
          rc.count = 0;
        } else if (Math.abs(plausibleRem - rc.committed) >= 4) {
          if (rc.candidate !== null && Math.abs(plausibleRem - rc.candidate) <= 1) {
            rc.count += 1;
            if (rc.count >= 2) {
              rc.committed = plausibleRem;
              rc.count = 0;
            }
          } else {
            rc.candidate = plausibleRem;
            rc.count = 1;
          }
        } else {
          rc.committed = plausibleRem;
          rc.candidate = plausibleRem;
          rc.count = 0;
        }
      }
      stableRemainingTeams =
        rc.committed !== null && visibleAliveCards >= 2
          ? Math.max(rc.committed, visibleAliveCards)
          : rc.committed;

      // Track Remaining Players (header "Remaining XX") for soft global kill ceiling
      let stableRemainingPlayers = remPlayersConsensusRef.current.committed;
      const rawRemPlayersList = validResults
        .map((r) => r.scan?.remainingPlayers)
        .filter((n) => {
          if (!Number.isFinite(n) || n < 1 || n > 100) return false;
          if (Number.isFinite(stableRemainingTeams) && stableRemainingTeams >= 2) {
            if (n < stableRemainingTeams || n > Math.min(100, stableRemainingTeams * 4)) return false;
          }
          return true;
        });
      if (
        Number.isFinite(stableRemainingPlayers) &&
        Number.isFinite(stableRemainingTeams) &&
        stableRemainingTeams >= 2 &&
        (stableRemainingPlayers < stableRemainingTeams || stableRemainingPlayers > Math.min(100, stableRemainingTeams * 4))
      ) {
        // Reject stale impossible committed value (e.g. "Remaining 1" while 17 teams are alive)
        remPlayersConsensusRef.current = { candidate: null, count: 0, committed: null };
        stableRemainingPlayers = null;
      }
      const saneRemPlayersList =
        Number.isFinite(stableRemainingTeams) && stableRemainingTeams >= 2
          ? rawRemPlayersList.filter(
              (v) => v >= stableRemainingTeams && v <= Math.min(100, stableRemainingTeams * 4)
            )
          : rawRemPlayersList;
      if (saneRemPlayersList.length > 0) {
        const rawRP = Math.min(...saneRemPlayersList);
        const rpc = remPlayersConsensusRef.current;
        const maxPossibleLobby = Math.min(100, Math.max(4, totalSquads) * 4);
        if (
          curElimSquadCount === 0 &&
          rawRP >= Math.max(12, totalSquads * 3) &&
          rawRP <= maxPossibleLobby &&
          (!initialPlayersRef.current || rawRP > initialPlayersRef.current)
        ) {
          initialPlayersRef.current = rawRP;
        }
        if (rpc.committed === null) {
          rpc.committed = rawRP;
          rpc.candidate = rawRP;
          rpc.count = 1;
        } else if (rawRP > rpc.committed + 2 && curElimSquadCount >= 2 && !rondoRecallModeRef.current) {
          // Non-recall maps: players alive cannot spike sharply upward mid-match (ignore 1-frame OCR glitch)
          rpc.candidate = rpc.committed;
          rpc.count = 0;
        } else if (rawRP > rpc.committed && rondoRecallModeRef.current) {
          // Map Rondo Recall: Remaining XX legitimately climbs when players recall (confirm over 2 frames)
          if (rpc.candidate !== null && Math.abs(rawRP - rpc.candidate) <= 1) {
            rpc.count += 1;
            if (rpc.count >= 2) {
              rpc.committed = rawRP;
              rpc.count = 0;
            }
          } else {
            rpc.candidate = rawRP;
            rpc.count = 1;
          }
        } else if (Math.abs(rawRP - rpc.committed) >= 8) {
          if (rpc.candidate !== null && Math.abs(rawRP - rpc.candidate) <= 2) {
            rpc.count += 1;
            if (rpc.count >= 2) {
              rpc.committed = rawRP;
              rpc.count = 0;
            }
          } else {
            rpc.candidate = rawRP;
            rpc.count = 1;
          }
        } else {
          rpc.committed = rawRP;
          rpc.candidate = rawRP;
          rpc.count = 0;
        }
        stableRemainingPlayers = rpc.committed;
      }
      // Map Rondo Recall lets players respawn repeatedly (real lobby kills can reach 90-120+),
      // so disable the static (initial - remaining + 4) ceiling while Rondo Recall is ON.
      const globalKillCeiling =
        !rondoRecallModeRef.current && initialPlayersRef.current && stableRemainingPlayers !== null
          ? Math.max(0, initialPlayersRef.current - stableRemainingPlayers + 4)
          : null;

      // Auto-purge stale cached match detection if Sheets was reset to zero (kills=0, no rank/OUT) and contradicts live screen
      const sheetsAreAllReset =
        hasConfiguredRoster &&
        activeRows.length >= 2 &&
        activeRows.every((r) => !r.eliminated && !r.rank && (Number(r.kills) || 0) === 0);
      const cachedElimSlots = Object.entries(stabilityRef.current || {})
        .filter(([, s]) => s?.eliminated)
        .map(([k]) => Number(k));
      const anyVisibleAliveContradictsCache = validResults.some((r) =>
        (r.scan?.cards || []).some(
          (c) =>
            c.isOccupied &&
            c.slot &&
            !c.isEliminated &&
            !c.isDimmed &&
            stabilityRef.current?.[Number(c.slot)]?.eliminated
        )
      );
      const isReadOnlyMode =
        replayActiveRef.current || replaySandboxRef.current || syncModeRef.current === 'preview';
      if (!isReadOnlyMode && sheetsAreAllReset && (cachedElimSlots.length >= 2 || anyVisibleAliveContradictsCache)) {
        stabilityRef.current = {};
        elimCountRef.current = 0;
        trackedSlotsRef.current = {};
        slotCacheRefs.current.A.clear();
        slotCacheRefs.current.B.clear();
        slotCacheRefs.current.C.clear();
        ignCacheRef.current.clear();
        remConsensusRef.current = {
          candidate: stableRemainingTeams,
          count: 0,
          committed: stableRemainingTeams,
        };
        remPlayersConsensusRef.current = {
          candidate: stableRemainingPlayers,
          count: 0,
          committed: stableRemainingPlayers,
        };
        initialPlayersRef.current = null;
        const cleanStore = { ...perMatchStoreRef.current };
        delete cleanStore[String(targetMatchIdx)];
        perMatchStoreRef.current = cleanStore;
        savePerMatchStore(roomIdRef.current, cleanStore);
        appendLog('info', `Memori Match ${targetMatchIdx + 1} disegar semula mengikut Sheets kosong.`);
      }

      const nextTracked = {};
      for (const [k, v] of Object.entries(trackedSlotsRef.current || {})) {
        if (!hasConfiguredRoster || rowBySlot.has(Number(k))) nextTracked[k] = v;
      }
      const nextStability = {};
      for (const [k, v] of Object.entries(stabilityRef.current || {})) {
        if (!hasConfiguredRoster || rowBySlot.has(Number(k))) nextStability[k] = v;
      }
      let nextElimTotal = elimCountRef.current;
      const batchUpdates = [];
      let didUpdate = false;

      // Engine Testing Beta (Phase 4): isolated hybrid router per source canvas using SAME-FRAME ONNX (never 1-frame stale!)
      if (engineSourceRef.current === BETA_ENGINE_KEY && validResults.length > 0) {
        const onnxFreshBySource =
          prefetchedOnnxBySource && Object.keys(prefetchedOnnxBySource).length > 0
            ? prefetchedOnnxBySource
            : Date.now() - latestBetaOnnxRef.current.ts <= 3500
              ? latestBetaOnnxRef.current.bySource || {}
              : {};
        for (const { slotKey: betaSlotKey, scan: betaScan } of validResults) {
          const onnxFresh = onnxFreshBySource[betaSlotKey] || {};
          const wCanvasBeta = workCanvasRefs.current[betaSlotKey] || workCanvasRefs.current.A;
          const ctxBeta = wCanvasBeta?.getContext?.('2d', { willReadFrequently: true });
          for (const c of betaScan?.cards || []) {
            if (!c.isOccupied || !c.slot) continue;
            const meta = applyBetaCardPostProcess(c, ctxBeta, onnxFresh, betaEmaRef.current);
            if (meta && meta.notes.length > 0) {
              recordForensic({
                category: 'KILL_COMMIT',
                action: 'BETA_HYBRID_ROUTED',
                reasonCode: meta.elimsVetoed ? 'BETA_ELIMS_VETO' : 'BETA_HYBRID_FUSED',
                priority: 'normal',
                slot: Number(c.slot),
                source: betaSlotKey,
                message: `Beta Hybrid Slot #${c.slot} (${betaSlotKey}): ${meta.notes.join(', ')}`,
                details: meta,
                captureSnapshot: false,
              });
            }
          }
        }
      }

      // In Triple (A+B+C), Sumber C acts as Page 3 tail reader (#20-#22 without ADB):
      // skip overlapping slots already claimed by A/B in this cycle so there's zero double-write conflict.
      const claimedSlotsInCycle = new Set();
      for (const { slotKey, scan } of validResults) {
        const occInFrame = scan.cards.filter((c) => c.isOccupied).length;
        const resolvedInFrame = scan.cards.filter((c) => c.isOccupied && c.slot).length;
        // Skip noisy half-scrolled frames where multiple card slots failed to resolve
        if (occInFrame >= 4 && resolvedInFrame < occInFrame - 1) {
          forensicStatsRef.current.partialSkipped += 1;
          recordForensic({
            category: 'ADB_SENSOR',
            action: 'FRAME_SKIPPED',
            reasonCode: 'PARTIAL_GRID_SKIP',
            priority: 'high',
            source: slotKey,
            message: `Frame ${slotKey} separa tatal ditolak (${resolvedInFrame}/${occInFrame} slot dikenal pasti)`,
            details: { occInFrame, resolvedInFrame, source: slotKey },
            captureSnapshot: true,
          });
          continue;
        }
        for (const card of scan.cards) {
          if (!card.isOccupied || card.skippedOverlap) continue;
          if (!card.slot) {
            recordForensic({
              category: 'KILL_REJECTED',
              action: 'CARD_REJECTED',
              reasonCode: 'UNRESOLVED_SLOT_DIGIT',
              priority: 'high',
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Kad #${card.index} aktif tetapi nombor slot gagal dibaca`,
              details: { cardIndex: card.index, rawKillLines: card.rawKillLines || [], players: card.players || [] },
              captureSnapshot: true,
            });
            continue;
          }
          if (card.shiftedFrameSuspect) {
            recordForensic({
              category: 'KILL_REJECTED',
              action: 'CARD_REJECTED',
              reasonCode: 'CROSS_SLOT_SHIFT',
              priority: 'high',
              slot: Number(card.slot),
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Slot #${card.slot} ditolak oleh Cross-Slot Shift Guard (frame berganjak)`,
              details: { players: card.players || [], totalKills: card.totalKills, rawKillLines: card.rawKillLines || [] },
              captureSnapshot: true,
            });
            continue;
          }
          if (captureModeRef.current === 'triple' && slotKey === 'C') {
            const cSlot = Number(card.slot);
            if (cSlot !== 21 && cSlot !== 22 && cSlot !== 23) continue;
            if (claimedSlotsInCycle.has(cSlot)) continue;
          }
          claimedSlotsInCycle.add(Number(card.slot));
          if ((card.badgeDensity ?? 0) >= 0.45) {
            recordForensic({
              category: 'STATUS_OUT',
              action: 'CARD_REJECTED',
              reasonCode: 'BADGE_DENSITY_BLOCKED',
              priority: 'high',
              slot: Number(card.slot),
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Slot #${card.slot} ditolak — badgeDensity=${Number(card.badgeDensity).toFixed(2)} >= 0.45 (skrin cerah/transisi)`,
              details: { badgeDensity: card.badgeDensity, p98IgnLuma: card.p98IgnLuma, totalKills: card.totalKills },
              captureSnapshot: true,
            });
            continue;
          }
          const slotNum = Number(card.slot);
          if (hasConfiguredRoster && !rowBySlot.has(slotNum)) {
            recordForensic({
              category: 'KILL_REJECTED',
              action: 'CARD_REJECTED',
              reasonCode: 'UNLISTED_SLOT',
              priority: 'low',
              slot: slotNum,
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Slot #${slotNum} tiada dalam roster Sheets aktif`,
              details: { totalKills: card.totalKills },
              captureSnapshot: false,
            });
            continue;
          }
          const sheetRow = rowBySlot.get(slotNum);
          const isReplaySandbox = Boolean(replayActiveRef.current && replaySandboxRef.current);
          const prevSt = {
            ...(nextStability[slotNum] || {
              kills: isReplaySandbox ? 0 : Number(sheetRow?.kills) || 0,
              pendingKills: null,
              pendingKillsCount: 0,
              pendingLowerKills: null,
              pendingLowerKillsCount: 0,
              eliminated: isReplaySandbox ? false : Boolean(sheetRow?.eliminated),
              elimRank: isReplaySandbox ? null : Number(sheetRow?.rank) || null,
              pendingElimFrames: 0,
              source: slotKey,
            }),
          };

          // Respect manual lock on a row
          if (sheetRow?.locked) {
            nextStability[slotNum] = { ...prevSt, source: slotKey };
            if (card.totalKills !== prevSt.kills) {
              recordForensic({
                category: 'KILL_REJECTED',
                action: 'LOCKED_ROW_SKIP',
                reasonCode: 'ROW_MANUAL_LOCKED',
                priority: 'low',
                slot: slotNum,
                teamName: sheetRow?.teamName || '',
                before: prevSt.kills,
                after: card.totalKills,
                source: slotKey,
                message: `Slot #${slotNum} dikunci manual (kekal ${prevSt.kills}K, skrin baca ${card.totalKills}K)`,
                captureSnapshot: false,
              });
            }
            continue;
          }

          const sheetKills = Number(sheetRow?.kills) || 0;
          const sheetPlayerCount = String(sheetRow?.players || '')
            .split(',')
            .map((p) => p.trim())
            .filter((p) => p.length >= 2).length;
          const knownRowCount = Math.max(prevSt.knownRowCount || 0, sheetPlayerCount, card.rowBandCount || 0);
          prevSt.knownRowCount = knownRowCount;
          // If admin manually corrected Sheets kills down and live screen also confirms lower kills, resync down cleanly
          let nextKills =
            !isReplaySandbox && sheetRow && sheetKills < prevSt.kills && card.totalKills <= sheetKills
              ? sheetKills
              : prevSt.kills;
          let killChanged = false;
          const adbNowVote = adbConfigRef.current;
          const adbCycling = Boolean(
            captureModeRef.current === 'single' && adbNowVote?.enabled && adbNowVote?.bridgeOnline && adbNowVote?.serial
          );
          // Gate 3-frame smoothing on ACTUAL measured cycle speed (<1.1s), not the dropdown label
          // (3-screen OCR cycles average ~2.5-3.0s; forcing 3 cycles would stall live ranking 6-9s!)
          const isSubSecond = !adbCycling && lastCycleMsRef.current < 1100;
          const baseNeededKillFrames =
            isRunningRef.current && syncModeRef.current === 'live'
              ? isSubSecond ? 3 : 2
              : 1;
          const jumpDelta = card.totalKills - nextKills;
          const avgConf = Number.isFinite(Number(card.killConf)) ? Number(card.killConf) : 85;
          // Use min(lineConf, digitConf) so bright word "Eliminations" never inflates a wrong kill digit to 91%
          const readConf = Number.isFinite(Number(card.digitConf))
            ? Math.min(avgConf, Number(card.digitConf))
            : avgConf;
          // Fast-confirm clean +1/+2 kills on ALIVE cards so live overlay updates on the very next scan
          const fastCleanPlusOne =
            !card.isEliminated &&
            !card.hasFailedKillRow &&
            ((jumpDelta === 1 && ((!card.isDimmed && readConf >= 68) || (Boolean(card.allRowsHaveElimWord) && readConf >= 75))) ||
              (jumpDelta === 2 && !card.isDimmed && Boolean(card.allRowsHaveElimWord) && readConf >= 78));
          const neededKillFrames =
            fastCleanPlusOne
              ? 1
              : jumpDelta >= 4 && !adbCycling
                ? Math.max(2, baseNeededKillFrames)
                : baseNeededKillFrames;
          const lowerDrop = nextKills - card.totalKills;
          const strongLowerConsensus = lowerDrop >= 1 && lowerDrop <= 3;
          const neededLowerFrames = lowerDrop >= 4 ? 3 : strongLowerConsensus ? 5 : isSubSecond ? 4 : 3;
          const voteWeight = readConf >= 82 ? 1.25 : readConf >= 65 ? 1 : 0.75;
          const allowKillVote = readConf >= 55;
          const isCompleteElimCard =
            Boolean(card.isEliminated && card.hasElimsBadge && card.allRowsHaveElimWord) &&
            !card.hasFailedKillRow &&
            readConf >= 75 &&
            (card.rowBandCount || 0) >= 2;
          const missingBandGuard =
            !isCompleteElimCard &&
            (card.rowBandCount || 0) > 0 &&
            (card.rowBandCount || 0) < knownRowCount;
          const currentLobbyKillsOther = Object.entries(nextStability).reduce(
            (sum, [sKey, st]) => (Number(sKey) === slotNum ? sum : sum + (Number(st?.kills) || 0)),
            0
          );
          const exceedsGlobalCeiling =
            globalKillCeiling !== null &&
            card.totalKills > nextKills &&
            currentLobbyKillsOther + card.totalKills > globalKillCeiling;

          // 5-sample sliding window vote so 1 blurry OCR frame never erases valid kill consensus
          const prevWindow = Array.isArray(prevSt.killVoteWindow) ? prevSt.killVoteWindow : [];
          if (allowKillVote && !card.hasFailedKillRow && card.totalKills <= 45) {
            const nextWindow = [...prevWindow, { k: card.totalKills, w: voteWeight }].slice(-5);
            prevSt.killVoteWindow = nextWindow;
            const candidateWeight = nextWindow.reduce((acc, v) => (v.k === card.totalKills ? acc + v.w : acc), 0);

            if (card.totalKills > nextKills) {
              if (exceedsGlobalCeiling) {
                recordForensic({
                  category: 'KILL_REJECTED',
                  action: 'KILL_BLOCKED',
                  reasonCode: 'GLOBAL_CEILING_BLOCK',
                  priority: 'high',
                  slot: slotNum,
                  teamName: sheetRow?.teamName || '',
                  before: nextKills,
                  after: card.totalKills,
                  source: slotKey,
                  cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                  message: `Siling global sekat Slot #${slotNum}: ${nextKills} -> ${card.totalKills}K (ceiling=${globalKillCeiling}, lobbyOther=${currentLobbyKillsOther})`,
                  details: {
                    readConf,
                    avgConf,
                    digitConf: card.digitConf ?? null,
                    globalKillCeiling,
                    initialPlayers: initialPlayersRef.current,
                    stableRemainingPlayers,
                    rawKillLines: card.rawKillLines || [],
                    playerKills: card.playerKills || [],
                    rowMaxLumas: card.rowMaxLumas || [],
                  },
                  captureSnapshot: true,
                });
                appendLog(
                  'warn',
                  `SILING GLOBAL: Slot #${String(slotNum).padStart(2, '0')} (${card.totalKills}K) ditahan — jumlah kill melebihi ${globalKillCeiling} (${initialPlayersRef.current}-${stableRemainingPlayers}+4).`
                );
              } else if (candidateWeight >= neededKillFrames) {
                const prevCommitted = nextKills;
                nextKills = card.totalKills;
                prevSt.killVoteWindow = [];
                prevSt.pendingKills = null;
                prevSt.pendingKillsCount = 0;
                killChanged = true;
                recordForensic({
                  category: 'KILL_COMMIT',
                  action: 'KILL_UP_COMMIT',
                  reasonCode: fastCleanPlusOne ? 'FAST_ALIVE_PLUS1' : 'VOTE_CONSENSUS',
                  priority: 'normal',
                  slot: slotNum,
                  teamName: sheetRow?.teamName || '',
                  before: prevCommitted,
                  after: nextKills,
                  source: slotKey,
                  cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                  message: `Kill disahkan Slot #${slotNum}: ${prevCommitted} -> ${nextKills}K (${readConf}% conf, w=${candidateWeight.toFixed(2)}/${neededKillFrames})`,
                  details: {
                    readConf,
                    avgConf,
                    digitConf: card.digitConf ?? null,
                    candidateWeight,
                    neededKillFrames,
                    fastCleanPlusOne,
                    rawKillLines: card.rawKillLines || [],
                    playerKills: card.playerKills || [],
                    rowMaxLumas: card.rowMaxLumas || [],
                    isDimmed: Boolean(card.isDimmed),
                  },
                  captureSnapshot: true,
                });
                appendLog(
                  'info',
                  `Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}): ${prevCommitted} → ${nextKills} Kills (${readConf}% conf)`
                );
              } else {
                recordForensic({
                  category: 'KILL_REJECTED',
                  action: 'KILL_HOLD',
                  reasonCode: 'VOTE_INSUFFICIENT',
                  priority: 'low',
                  slot: slotNum,
                  teamName: sheetRow?.teamName || '',
                  before: nextKills,
                  after: card.totalKills,
                  source: slotKey,
                  cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                  message: `Slot #${slotNum} tahan ${nextKills} -> ${card.totalKills}K (berat undi ${candidateWeight.toFixed(2)} < ${neededKillFrames})`,
                  details: {
                    readConf,
                    candidateWeight,
                    neededKillFrames,
                    voteWindow: nextWindow,
                    rawKillLines: card.rawKillLines || [],
                    playerKills: card.playerKills || [],
                  },
                  captureSnapshot: jumpDelta >= 3,
                });
              }
            } else if (card.totalKills < nextKills) {
              const cleanFullZeroCorrection =
                card.totalKills === 0 &&
                knownRowCount >= 2 &&
                (card.rowBandCount || 0) >= knownRowCount &&
                Boolean(card.allRowsHaveElimWord) &&
                readConf >= 75 &&
                candidateWeight >= 4;
              const lowerAllowed =
                !missingBandGuard &&
                Boolean(card.allRowsHaveElimWord) &&
                readConf >= 78 &&
                (lowerDrop >= 4 || (strongLowerConsensus && readConf >= 88 && candidateWeight >= 5)) &&
                (card.totalKills >= 1 || nextKills <= 2 || lowerDrop >= 4 || cleanFullZeroCorrection);
              if (lowerAllowed) {
                if (candidateWeight >= neededLowerFrames) {
                  const prevCommitted = nextKills;
                  nextKills = card.totalKills;
                  prevSt.killVoteWindow = [];
                  prevSt.pendingLowerKills = null;
                  prevSt.pendingLowerKillsCount = 0;
                  killChanged = true;
                  recordForensic({
                    category: 'KILL_COMMIT',
                    action: 'KILL_DOWN_AUTOCORRECT',
                    reasonCode: 'LOWER_VOTE_CONSENSUS',
                    priority: 'normal',
                    slot: slotNum,
                    teamName: sheetRow?.teamName || '',
                    before: prevCommitted,
                    after: nextKills,
                    source: slotKey,
                    cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                    message: `Pembetulan turun Slot #${slotNum}: ${prevCommitted} -> ${nextKills}K (${readConf}% conf)`,
                    details: {
                      readConf,
                      candidateWeight,
                      neededLowerFrames,
                      rawKillLines: card.rawKillLines || [],
                      playerKills: card.playerKills || [],
                      isEliminated: Boolean(card.isEliminated),
                    },
                    captureSnapshot: true,
                  });
                  appendLog(
                    'warn',
                    `Pembetulan automatik Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}): ${prevCommitted} → ${nextKills} Kills (${readConf}% conf)`
                  );
                } else {
                  recordForensic({
                    category: 'KILL_REJECTED',
                    action: 'LOWER_HOLD',
                    reasonCode: 'LOWER_VOTE_INSUFFICIENT',
                    priority: 'low',
                    slot: slotNum,
                    teamName: sheetRow?.teamName || '',
                    before: nextKills,
                    after: card.totalKills,
                    source: slotKey,
                    cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                    message: `Slot #${slotNum} tahan turun ${nextKills} -> ${card.totalKills}K (w=${candidateWeight.toFixed(2)}/${neededLowerFrames})`,
                    details: { readConf, candidateWeight, neededLowerFrames, rawKillLines: card.rawKillLines || [] },
                    captureSnapshot: false,
                  });
                }
              } else {
                const blockReason = missingBandGuard
                  ? 'MISSING_BAND_GUARD'
                  : !card.allRowsHaveElimWord
                    ? 'BARE_OR_MISSING_ELIM_WORD'
                    : readConf < 75
                      ? 'LOW_CONF_LOWER_DROP'
                      : 'LOWER_DROP_BLOCKED';
                recordForensic({
                  category: 'KILL_REJECTED',
                  action: 'LOWER_DROP_REJECTED',
                  reasonCode: blockReason,
                  priority: 'high',
                  slot: slotNum,
                  teamName: sheetRow?.teamName || '',
                  before: nextKills,
                  after: card.totalKills,
                  source: slotKey,
                  cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                  message: `Tolak turun kill Slot #${slotNum}: ${nextKills} -> ${card.totalKills}K (${blockReason}, bands=${card.rowBandCount}/${knownRowCount}, conf=${readConf}%)`,
                  details: {
                    readConf,
                    missingBandGuard,
                    rowBandCount: card.rowBandCount || 0,
                    knownRowCount,
                    allRowsHaveElimWord: Boolean(card.allRowsHaveElimWord),
                    lowerDrop,
                    isEliminated: Boolean(card.isEliminated),
                    rawKillLines: card.rawKillLines || [],
                    playerKills: card.playerKills || [],
                  },
                  captureSnapshot: true,
                });
              }
            }
          } else if (card.totalKills !== nextKills || card.hasFailedKillRow) {
            const rejCode = card.hasFailedKillRow
              ? 'FAILED_KILL_ROW'
              : card.totalKills > 45
                ? 'UNANCHORED_OVER_45'
                : 'LOW_CONFIDENCE';
            recordForensic({
              category: 'KILL_REJECTED',
              action: 'KILL_READ_REJECTED',
              reasonCode: rejCode,
              priority: 'high',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: nextKills,
              after: card.totalKills,
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Bacaan kill Slot #${slotNum} ditolak (${rejCode}, conf=${readConf}%, raw=${card.totalKills}K)`,
              details: {
                readConf,
                avgConf,
                digitConf: card.digitConf ?? null,
                hasFailedKillRow: Boolean(card.hasFailedKillRow),
                allRowsHaveElimWord: Boolean(card.allRowsHaveElimWord),
                rawKillLines: card.rawKillLines || [],
                playerKills: card.playerKills || [],
              },
              captureSnapshot: true,
            });
          }

          let nextEliminated = prevSt.eliminated;
          let nextElimRank =
            prevSt.eliminated && (Number(prevSt.elimRank) > totalSquads || Number(prevSt.elimRank) < 2)
              ? null
              : prevSt.elimRank;
          let newlyElimCommit = false;
          let reviveAliveCommit = false;

          const preLoopElimCount = Object.values(nextStability).filter((s) => s?.eliminated && !s?.absentDns).length;
          const estRemainingSquads = Math.max(0, totalSquads - preLoopElimCount);
          const neededElimFrames =
            isRunningRef.current && syncModeRef.current === 'live'
              ? estRemainingSquads <= 3 && totalSquads >= 6 && card.hasElimsBadge && card.isDimmed
                ? 1
                : 2
              : 1;
          const cardP94 = Number(card.p94IgnLuma ?? 0);
          const cardP98 = Number(card.p98IgnLuma ?? 0);
          const brightAliveRowCount = Array.isArray(card.rowMaxLumas)
            ? card.rowMaxLumas.filter((v) => Number(v) >= 185).length
            : 0;
          const cardHasBrightAliveSignal = cardP98 >= 155 || brightAliveRowCount >= 1;
          const wasAbsentDns = Boolean(prevSt.absentDns);
          const isRanklessGhostOut = Boolean(prevSt.eliminated && !prevSt.elimRank);
          const gainedKillWhileOut = Boolean(
            prevSt.eliminated &&
              killChanged &&
              nextKills > (Number(prevSt.kills) || 0) &&
              !card.isEliminated &&
              !card.hasElimsBadge &&
              cardHasBrightAliveSignal
          );
          const dnsVisibleAliveOnScreen =
            (wasAbsentDns || isRanklessGhostOut || gainedKillWhileOut) &&
            !card.isEliminated &&
            !card.isDimmed &&
            !card.hasElimsBadge &&
            cardHasBrightAliveSignal;
          // Clearly alive bright-white players (handles partial alive squads like 2/4 alive and shifted slot digits)
          const clearlyAliveOnScreen =
            !card.isEliminated && !card.isDimmed && !card.hasElimsBadge && cardP98 >= 175;
          const strongBrightAlive =
            !card.isEliminated &&
            ((cardP94 >= 182 && cardP98 >= 205) || (!card.hasElimsBadge && brightAliveRowCount >= 1 && cardP98 >= 195));
          const neededHealFrames = dnsVisibleAliveOnScreen ? 1 : clearlyAliveOnScreen ? 2 : 3;
          if (prevSt.eliminated && card.isEliminated && card.hasElimsBadge && card.isDimmed && cardP98 < 162) {
            prevSt.settledElimScans = (prevSt.settledElimScans || 0) + 1;
            prevSt.aliveHealFrames = 0;
          } else if (prevSt.eliminated && (dnsVisibleAliveOnScreen || clearlyAliveOnScreen || strongBrightAlive)) {
            prevSt.aliveHealFrames = (prevSt.aliveHealFrames || 0) + 1;
            prevSt.settledElimScans = 0;
            if (prevSt.aliveHealFrames >= neededHealFrames) {
              nextEliminated = false;
              prevSt.absentDns = false;
              nextElimRank = null;
              prevSt.pendingElimFrames = 0;
              prevSt.aliveHealFrames = 0;
              nextElimTotal = Math.max(0, nextElimTotal - 1);
              if (sheetRow?.eliminated && !sheetRow.locked) {
                reviveAliveCommit = true;
              }
              recordForensic({
                category: 'STATUS_OUT',
                action: dnsVisibleAliveOnScreen ? 'DNS_REVIVE_INSTANT' : 'ALIVE_REVIVE',
                reasonCode: gainedKillWhileOut
                  ? 'KILL_WHILE_OUT_REVIVE'
                  : wasAbsentDns
                    ? 'DNS_VISIBLE_ON_SCREEN'
                    : isRanklessGhostOut
                      ? 'RANKLESS_GHOST_OUT_REVIVE'
                      : strongBrightAlive && !clearlyAliveOnScreen
                        ? 'BRIGHT_ALIVE_OVERRIDE_BADGE'
                        : 'ALIVE_REVIVE_COMMIT',
                priority: 'high',
                slot: slotNum,
                teamName: sheetRow?.teamName || '',
                before: wasAbsentDns ? 'DNS_OUT' : 'OUT',
                after: 'ALIVE',
                source: slotKey,
                cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                message: gainedKillWhileOut
                  ? `Batal OUT Slot #${slotNum} — kill bertambah (${prevSt.kills} -> ${nextKills}K) & tiada cop Elims`
                  : dnsVisibleAliveOnScreen
                    ? `Batal OUT/DNS tanpa rank Slot #${slotNum} — pasukan hidup dikesan di skrin`
                    : `Pemulihan ALIVE Slot #${slotNum} (p94=${cardP94}, p98=${cardP98}, brightRows=${brightAliveRowCount})`,
                details: { p94IgnLuma: cardP94, p98IgnLuma: cardP98, brightAliveRowCount, rowMaxLumas: card.rowMaxLumas || [], badgeDensity: card.badgeDensity, wasAbsentDns, isRanklessGhostOut, gainedKillWhileOut, strongBrightAlive },
                captureSnapshot: true,
              });
              appendLog(
                'warn',
                gainedKillWhileOut
                  ? `BATAL OUT: Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}) mendapat kill baharu (${prevSt.kills}→${nextKills}K) — dipulihkan ke IN.`
                  : dnsVisibleAliveOnScreen
                    ? `BATAL OUT/DNS: Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}) dikesan hidup di skrin — status dipulihkan ke IN.`
                    : `PEMULIHAN ALIVE: Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}) masih aktif di skrin.`
              );
            }
          }
          // Physics invariant: never allow more OUT teams than (totalSquads - Team YY HUD)
          const curElimTotalNow = Object.values(nextStability).filter((s) => s?.eliminated && !s?.absentDns).length;
          const maxAllowedOutByHud =
            Number.isFinite(stableRemainingTeams) && stableRemainingTeams >= 1 && totalSquads >= stableRemainingTeams
              ? Math.max(0, totalSquads - stableRemainingTeams)
              : null;
          // Physics invariant: block ambiguous dimmed OUTs above (totalSquads - Team YY HUD),
          // BUT never block a physically confirmed circular "Elims" stamp + dimmed card (cardP98 < 155)
          // for 60s+ when header OCR lags or misreads Team YY by 1-2 teams.
          const rowLumasNow = Array.isArray(card.rowMaxLumas) ? card.rowMaxLumas.map((n) => Number(n) || 0) : [];
          const maxRowLumaNow = rowLumasNow.length > 0 ? Math.max(...rowLumasNow) : 0;
          const hasStrongAliveRow = maxRowLumaNow >= 180;
          const mlCircleElims = Boolean(card.mlElimsConfirmed && card.isDimmed && cardP98 < 162 && !hasStrongAliveRow);
          const hasConfirmedElimsStamp = mlCircleElims || Boolean(card.hasElimsBadge && card.isDimmed && cardP98 < 162 && !hasStrongAliveRow);
          // 1-scan instant OUT whenever circular ELIMINATED badge appears on a dimmed card (kill count keeps double-confirming separately)
          const instantElimProof = Boolean(hasConfirmedElimsStamp && maxRowLumaNow < 175);
          const hudAllowsAnotherOut =
            maxAllowedOutByHud === null ||
            curElimTotalNow < maxAllowedOutByHud ||
            hasConfirmedElimsStamp;
          const canAdvanceElim =
            !nextEliminated &&
            (card.isEliminated || instantElimProof) &&
            cardP98 < 162 &&
            !hasStrongAliveRow &&
            (hudAllowsAnotherOut || hasConfirmedElimsStamp);
          const effectiveNeededElimFrames = instantElimProof
            ? 1
            : hasConfirmedElimsStamp && maxAllowedOutByHud !== null && curElimTotalNow >= maxAllowedOutByHud
            ? Math.max(neededElimFrames, 2)
            : neededElimFrames;
          if (canAdvanceElim) {
            prevSt.aliveHealFrames = 0;
            prevSt.pendingElimFrames += 1;
            if (prevSt.pendingElimFrames >= effectiveNeededElimFrames) {
              nextEliminated = true;
              nextElimTotal += 1;

              // Calculate descending placement from Team YY HUD; an eliminated (OUT) team MUST be >= #2 (never #1 WWCD)
              const usedRanks = new Set(
                [
                  ...(hasConfiguredRoster ? activeRows : rowsRef.current || []).map((r) => Number(r?.rank)),
                  ...Object.values(nextTracked).map((t) => Number(t?.elimRank)),
                ].filter((n) => Number.isFinite(n) && n >= 2 && n <= totalSquads)
              );
              // If all 2..totalSquads ranks are ALREADY assigned AND GameLoop header is NOT showing >= 2 teams alive, this sole remaining squad is #1 WWCD
              const hudMultipleTeamsAlive = Number.isFinite(stableRemainingTeams) && stableRemainingTeams >= 2;
              if (usedRanks.size >= totalSquads - 1 && !hudMultipleTeamsAlive) {
                nextEliminated = false;
                nextElimRank = 1;
                prevSt.pendingElimFrames = 0;
                recordForensic({
                  category: 'RANK_EVENT',
                  action: 'WWCD_DETECTED',
                  reasonCode: 'WWCD_AUTO_DETECTED',
                  priority: 'normal',
                  slot: slotNum,
                  teamName: sheetRow?.teamName || '',
                  before: null,
                  after: 1,
                  source: slotKey,
                  cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                  message: `Slot #${slotNum} dikunci sebagai #1 WWCD (${usedRanks.size}/${totalSquads - 1} rank lain terisi)`,
                  captureSnapshot: true,
                });
              } else {
                const visibleAliveCount = scan.cards.filter((c) => c.isOccupied && !c.isEliminated).length;
                const isEndgameHud =
                  Number.isFinite(stableRemainingTeams) &&
                  stableRemainingTeams >= 1 &&
                  stableRemainingTeams <= 5 &&
                  visibleAliveCards <= 5;
                const saneFloor = isEndgameHud
                  ? Math.max(2, estRemainingSquads - 1, visibleAliveCount + 1)
                  : Math.max(2, estRemainingSquads - 2, visibleAliveCount + 1);
                const saneCeil =
                  usedRanks.size >= 4 && totalSquads >= 6
                    ? Math.min(totalSquads, Math.max(2, estRemainingSquads + 2))
                    : totalSquads;
                const rawCandidate =
                  stableRemainingTeams && stableRemainingTeams >= 1 && stableRemainingTeams < totalSquads
                    ? stableRemainingTeams + 1
                    : Math.max(2, totalSquads - nextElimTotal + 1);
                const targetRank =
                  rawCandidate < saneFloor
                    ? Math.max(2, estRemainingSquads)
                    : rawCandidate > saneCeil
                    ? Math.max(2, estRemainingSquads)
                    : Math.max(2, Math.min(totalSquads, rawCandidate));

                let candidateRank = targetRank;
                if (usedRanks.has(candidateRank)) {
                  // On collision, prefer higher rank number (+offset) first so an earlier wipe never steals top ranks (#2-#4)
                  const maxSearchOffset = estRemainingSquads <= 6 ? 4 : totalSquads;
                  let foundNear = false;
                  for (let offset = 1; offset <= maxSearchOffset; offset += 1) {
                    if (targetRank + offset <= totalSquads && !usedRanks.has(targetRank + offset)) {
                      candidateRank = targetRank + offset;
                      foundNear = true;
                      break;
                    }
                    if (targetRank - offset >= Math.max(2, saneFloor) && !usedRanks.has(targetRank - offset)) {
                      candidateRank = targetRank - offset;
                      foundNear = true;
                      break;
                    }
                  }
                  if (!foundNear) {
                    for (let offset = 1; offset <= totalSquads; offset += 1) {
                      if (targetRank + offset <= totalSquads && !usedRanks.has(targetRank + offset)) {
                        candidateRank = targetRank + offset;
                        break;
                      }
                      if (targetRank - offset >= 2 && !usedRanks.has(targetRank - offset)) {
                        candidateRank = targetRank - offset;
                        break;
                      }
                    }
                  }
                }
                nextElimRank = Math.max(2, Math.min(totalSquads, candidateRank));
                newlyElimCommit = true;
                recordForensic({
                  category: 'STATUS_OUT',
                  action: 'SQUAD_WIPE_COMMIT',
                  reasonCode: candidateRank !== targetRank ? 'RANK_COLLISION_REASSIGNED' : 'SQUAD_WIPE_COMMIT',
                  priority: 'normal',
                  slot: slotNum,
                  teamName: sheetRow?.teamName || '',
                  before: 'ALIVE',
                  after: `OUT #${nextElimRank} (${nextKills}K)`,
                  source: slotKey,
                  cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
                  message: `ELIMINATED Slot #${slotNum}: Rank #${nextElimRank} (target=#${targetRank}, raw=#${rawCandidate}) • ${nextKills}K`,
                  details: {
                    nextElimRank,
                    targetRank,
                    rawCandidate,
                    stableRemainingTeams,
                    p98IgnLuma: card.p98IgnLuma,
                    badgeDensity: card.badgeDensity,
                    rowMaxLumas: card.rowMaxLumas || [],
                  },
                  captureSnapshot: true,
                });
                appendLog(
                  'elim',
                  `ELIMINATED: Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}) • Rank #${nextElimRank} • ${nextKills} Kills`
                );
                if (audioAlerts) playSensorTone('elim');
              }
            }
          } else if (!nextEliminated && card.isEliminated && !hudAllowsAnotherOut && !hasConfirmedElimsStamp) {
            prevSt.pendingElimFrames = 0;
            recordForensic({
              category: 'STATUS_OUT',
              action: 'OUT_BLOCKED_BY_TEAM_HUD',
              reasonCode: 'TEAM_HUD_CAP_BLOCK',
              priority: 'high',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: 'ALIVE',
              after: 'ALIVE',
              source: slotKey,
              message: `Sekat OUT palsu Slot #${slotNum} — header masih Team ${stableRemainingTeams} (${curElimTotalNow}/${maxAllowedOutByHud} OUT maksimum)`,
              details: { stableRemainingTeams, curElimTotalNow, maxAllowedOutByHud, p94IgnLuma: cardP94, p98IgnLuma: cardP98 },
              captureSnapshot: false,
            });
          } else if (!card.isEliminated) {
            prevSt.pendingElimFrames = 0;
          }

          const updatedState = {
            ...prevSt,
            kills: nextKills,
            eliminated: nextEliminated,
            elimRank: nextElimRank,
            source: slotKey,
          };
          const cardPlayerSum = (card.players || []).reduce((acc, p) => acc + (Number(p?.kills) || 0), 0);
          const prevPlayers = nextTracked[slotNum]?.players;
          const rawResolvedPlayers =
            cardPlayerSum === nextKills || !Array.isArray(prevPlayers) || prevPlayers.length === 0
              ? card.players || []
              : prevPlayers;
          const resolvedPlayers = resolveCanonicalCardPlayers(rawResolvedPlayers, sheetRow?.players);
          const cleanIgns = resolvedPlayers.map((p) => p.ign).filter((s) => s.length >= 2);
          const sheetMissingIgns = Boolean(sheetRow && !sheetRow.locked && !String(sheetRow.players || '').trim());

          // Self-heal duplicated wrong Sheet rosters when Live OCR consistently reads >= 3 distinct IGNs with ~0% match
          let dupIgnMismatchHeal = false;
          if (sheetRow && !sheetRow.locked && !sheetMissingIgns && dupRosterSlots.has(slotNum) && cleanIgns.length >= 3) {
            const existingRoster = String(sheetRow.players || '')
              .split(',')
              .map((s) => s.trim())
              .filter((s) => s.length >= 2);
            let maxSim = 0;
            for (const cIgn of cleanIgns) {
              for (const sIgn of existingRoster) {
                const sim = ignSimilarity(cIgn, sIgn);
                if (sim > maxSim) maxSim = sim;
              }
            }
            if (maxSim < 0.25) {
              updatedState.pendingIgnHealCount = (prevSt.pendingIgnHealCount || 0) + 1;
              if (updatedState.pendingIgnHealCount >= 2) dupIgnMismatchHeal = true;
            } else {
              updatedState.pendingIgnHealCount = 0;
            }
          } else {
            updatedState.pendingIgnHealCount = 0;
          }
          nextStability[slotNum] = updatedState;
          const needsIgnSync = Boolean(
            isRunningRef.current &&
              syncModeRef.current === 'live' &&
              (sheetMissingIgns || dupIgnMismatchHeal) &&
              cleanIgns.length >= 2
          );

          const rawLumas = Array.isArray(card.rowMaxLumas) ? card.rowMaxLumas : null;
          // Temporal 3-frame median smoothing per slot/row to reject 1-frame flash, smoke or compression spikes
          const median3 = (arr) => {
            if (!arr.length) return 0;
            const sorted = [...arr].sort((a, b) => a - b);
            return sorted[Math.floor(sorted.length / 2)];
          };
          let tBuf = cardTemporalBufRef.current.get(slotNum);
          if (!tBuf) {
            tBuf = { rows: [[], [], [], []], bg: [], dim: [] };
            cardTemporalBufRef.current.set(slotNum, tBuf);
          }
          const pushCap = (list, val) => {
            list.push(val);
            if (list.length > 3) list.shift();
          };
          if (Number.isFinite(Number(card.bgMedian))) pushCap(tBuf.bg, Number(card.bgMedian));
          pushCap(tBuf.dim, card.isDimmed ? 1 : 0);
          let smoothLumas = rawLumas;
          if (rawLumas && rawLumas.length > 0) {
            smoothLumas = rawLumas.map((v, rIdx) => {
              if (rIdx < 4 && Number.isFinite(Number(v))) {
                pushCap(tBuf.rows[rIdx], Number(v));
                return tBuf.rows[rIdx].length >= 2 ? median3(tBuf.rows[rIdx]) : Number(v);
              }
              return v;
            });
          }
          const smoothBg = tBuf.bg.length >= 2 ? median3(tBuf.bg) : card.bgMedian;
          const smoothDim = tBuf.dim.length >= 2 ? median3(tBuf.dim) === 1 : Boolean(card.isDimmed);
          const prevAliveCount = Number.isFinite(Number(nextTracked[slotNum]?.aliveCount))
            ? Number(nextTracked[slotNum].aliveCount)
            : null;
          const globalTrackedAliveSum = Object.values(nextTracked).reduce((acc, item) => {
            if (!item || item.eliminated) return acc;
            const c = Number(item.aliveCount);
            return acc + (Number.isFinite(c) ? Math.max(0, Math.min(4, c)) : 0);
          }, 0);
          const knownRosterPlayers = String(sheetRow?.players || '')
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length >= 2).length;
          const aliveStep = stepSquadAliveState(updatedState, {
            eliminated: nextEliminated,
            reviveAlive: dnsVisibleAliveOnScreen || reviveAliveCommit,
            isDimmed: smoothDim,
            rowMaxLumas: smoothLumas,
            bgMedian: smoothBg,
            knownRosterCount: knownRosterPlayers,
            stableRemainingPlayers,
            globalTrackedAliveSum,
            recallMode: rondoRecallModeRef.current,
          });
          Object.assign(updatedState, aliveStep.state);
          nextStability[slotNum] = updatedState;
          const nextAliveCount = aliveStep.aliveCount;
          const nextAliveMask = [0, 1, 2, 3].map((k) => k < nextAliveCount);
          const sheetAliveCount = Number.isFinite(Number(sheetRow?.aliveCount))
            ? Math.max(0, Math.min(4, Math.round(Number(sheetRow.aliveCount))))
            : sheetRow?.eliminated
            ? 0
            : 4;
          const aliveChanged =
            (prevAliveCount !== null && prevAliveCount !== nextAliveCount) ||
            (Boolean(sheetRow && !sheetRow.locked) && sheetAliveCount !== nextAliveCount);

          if (aliveStep.event === 'ALIVE_RECALL_CONFIRMED') {
            recordForensic({
              category: 'STATUS_OUT',
              action: 'RONDO_RECALL_CONFIRMED',
              reasonCode: aliveStep.reason,
              priority: 'normal',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: prevAliveCount,
              after: nextAliveCount,
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Recall Map Rondo disahkan Slot #${slotNum}: ${prevAliveCount} -> ${nextAliveCount} hidup (${aliveStep.reason})`,
              details: { rowMaxLumas: rawLumas || [], recallsUsed: aliveStep.state.recallsUsed, maxSquadSize: aliveStep.state.maxSquadSize },
              captureSnapshot: true,
            });
            appendLog('info', `🔄 RONDO RECALL Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}): ${prevAliveCount} → ${nextAliveCount} hidup (${aliveStep.reason})`);
          } else if (aliveStep.event === 'ALIVE_DROP_CONFIRMED') {
            recordForensic({
              category: 'STATUS_OUT',
              action: 'PLAYER_DEATH_CONFIRMED',
              reasonCode: aliveStep.reason,
              priority: 'normal',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: prevAliveCount,
              after: nextAliveCount,
              source: slotKey,
              cardRect: card.rect || (Number.isFinite(card.x) ? { x: card.x, y: card.y, w: card.w, h: card.h } : null),
              message: `Pemain mati disahkan Slot #${slotNum}: ${prevAliveCount} -> ${nextAliveCount} hidup (${aliveStep.reason})`,
              details: { rowMaxLumas: rawLumas || [], bgMedian: card.bgMedian, stableRemainingPlayers, globalTrackedAliveSum },
              captureSnapshot: true,
            });
          } else if (aliveStep.event === 'ALIVE_SPIKE_BLOCKED') {
            recordForensic({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_BLOCKED',
              reasonCode: 'ALIVE_SPIKE_BLOCKED',
              priority: 'low',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: prevAliveCount,
              after: nextAliveCount,
              source: slotKey,
              message: `Kelipan hidup-mati disekat Slot #${slotNum} (kekal ${nextAliveCount} hidup, ${aliveStep.reason})`,
              details: { rowMaxLumas: rawLumas || [], bgMedian: card.bgMedian, reason: aliveStep.reason },
              captureSnapshot: false,
            });
          } else if (aliveStep.event === 'ALIVE_SELF_CORRECT_RISE') {
            recordForensic({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_SELF_CORRECT',
              reasonCode: 'ALIVE_SELF_CORRECT_RISE',
              priority: 'normal',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: prevAliveCount,
              after: nextAliveCount,
              source: slotKey,
              message: `Pembetulan sendiri Alive Slot #${slotNum}: ${prevAliveCount} -> ${nextAliveCount} hidup (4 frame sangat terang + fizik Remaining)`,
              details: { rowMaxLumas: rawLumas || [], bgMedian: card.bgMedian, stableRemainingPlayers, globalTrackedAliveSum },
              captureSnapshot: false,
            });
          } else if (aliveStep.event === 'ALIVE_GLITCH_CANCELLED') {
            recordForensic({
              category: 'SIDE_RANKING',
              action: 'SIDE_RANKING_SELF_CORRECT',
              reasonCode: 'ALIVE_GLITCH_CANCELLED',
              priority: 'low',
              slot: slotNum,
              teamName: sheetRow?.teamName || '',
              before: prevAliveCount,
              after: nextAliveCount,
              source: slotKey,
              message: `Amaran mati 1-frame dibatalkan sendiri Slot #${slotNum} (kembali cerah, kekal ${nextAliveCount} hidup)`,
              details: { rowMaxLumas: rawLumas || [], bgMedian: card.bgMedian },
              captureSnapshot: false,
            });
          }

          nextTracked[slotNum] = {
            slot: slotNum,
            teamName: sheetRow?.teamName || resolvedPlayers[0]?.ign || `SLOT #${String(slotNum).padStart(2, '0')}`,
            players: resolvedPlayers,
            aliveCount: nextAliveCount,
            aliveMask: nextAliveMask,
            source: slotKey,
            kills: nextKills,
            eliminated: nextEliminated,
            elimRank: nextElimRank,
            matchedSheet: Boolean(sheetRow),
          };

          const needsLiveReconcile =
            isRunningRef.current &&
            syncModeRef.current === 'live' &&
            sheetRow &&
            !sheetRow.locked &&
            ((nextKills !== sheetKills && killChanged) ||
              nextKills > sheetKills ||
              (nextEliminated && (!sheetRow.eliminated || (!sheetRow.rank && nextElimRank))) ||
              (!nextEliminated && sheetRow.eliminated && reviveAliveCommit) ||
              aliveChanged);

          if (killChanged || newlyElimCommit || reviveAliveCommit || aliveChanged || needsLiveReconcile || needsIgnSync) {
            didUpdate = true;
            batchUpdates.push({
              slot: slotNum,
              rowId: sheetRow?.id || null,
              kills: nextKills,
              newlyEliminated: newlyElimCommit,
              eliminated: nextEliminated,
              aliveCount: nextAliveCount,
              aliveMask: nextAliveMask,
              elimRank: nextElimRank,
              ...(reviveAliveCommit ? { reviveAlive: true } : {}),
              ...((sheetMissingIgns || dupIgnMismatchHeal) && cleanIgns.length > 0
                ? { players: cleanIgns.join(', '), forcePlayers: dupIgnMismatchHeal }
                : {}),
              playerStats: resolvedPlayers
                .filter((p) => p.ign.length >= 2)
                .map((p) => ({ ign: p.ign, kills: Number(p.kills) || 0 })),
            });
          }
        }
      }

      // Evaluate Endgame Turbo (<= 4 alive teams) & Auto-WWCD (#1) when 1 final team remains
      const activeTrackedList = hasConfiguredRoster
        ? activeRows.map((r, idx) => {
            const sn = Number(r?.slot) || idx + 1;
            return (
              nextTracked[sn] || {
                slot: sn,
                teamName: r.teamName,
                kills: Number(r.kills) || 0,
                eliminated: Boolean(r.eliminated),
              }
            );
          })
        : Object.values(nextTracked);
      const elimActive = activeTrackedList.filter((t) => t.eliminated);
      const aliveActive = activeTrackedList.filter((t) => !t.eliminated);
      const aliveCount = hasConfiguredRoster ? aliveActive.length : Math.max(0, totalSquads - elimActive.length);
      const nextTurbo = isRunningRef.current && elimActive.length >= 4 && aliveCount >= 1 && aliveCount <= 4;
      if (endgameTurboRef.current !== nextTurbo) {
        endgameTurboRef.current = nextTurbo;
        setEndgameTurbo(nextTurbo);
        if (nextTurbo) {
          appendLog(
            'info',
            `⚡ TURBO ENDGAME (${aliveCount} pasukan hidup): Imbasan 0.5s & langkau halaman OUT aktif.`
          );
        }
      }

      const lastRemainingHud = stableRemainingTeams === 1;
      const hudStillHasMultipleTeams = Number.isFinite(stableRemainingTeams) && stableRemainingTeams >= 2;
      if (
        isRunningRef.current &&
        syncModeRef.current === 'live' &&
        !hudStillHasMultipleTeams &&
        aliveActive.length === 1 &&
        elimActive.length >= Math.max(4, activeTrackedList.length - 1) &&
        (lastRemainingHud || elimActive.length >= totalSquads - 1)
      ) {
        const winner = aliveActive[0];
        const wSlot = Number(winner.slot);
        const wSheetRow = rowBySlot.get(wSlot);
        const wKills = Math.max(Number(nextTracked[wSlot]?.kills) || 0, Number(wSheetRow?.kills) || 0);
        if (wSheetRow && !wSheetRow.locked && Number(wSheetRow.rank) !== 1) {
          didUpdate = true;
          batchUpdates.push({
            slot: wSlot,
            rowId: wSheetRow.id,
            kills: wKills,
            newlyEliminated: false,
            eliminated: false,
            wwcdRank: 1,
          });
          nextTracked[wSlot] = {
            ...nextTracked[wSlot],
            elimRank: 1,
            eliminated: false,
          };
          appendLog(
            'elim',
            `🏆 AUTO-WWCD (#1): Slot #${String(wSlot).padStart(2, '0')} (${wSheetRow.teamName || 'Winner'}) • ${wKills} Kills!`
          );
        }
      }

      stabilityRef.current = nextStability;
      elimCountRef.current = nextElimTotal;
      trackedSlotsRef.current = nextTracked;
      setTrackedSlots(nextTracked);
      if (overlayRefs.current.A && lastScanRefs.current.A) {
        drawCalibrationOverlay(overlayRefs.current.A, cropsRef.current.A, lastScanRefs.current.A, nextTracked, nextStability);
      }
      if (overlayRefs.current.B && lastScanRefs.current.B) {
        drawCalibrationOverlay(overlayRefs.current.B, cropsRef.current.B, lastScanRefs.current.B, nextTracked, nextStability);
      }
      if (overlayRefs.current.C && lastScanRefs.current.C) {
        drawCalibrationOverlay(overlayRefs.current.C, cropsRef.current.C, lastScanRefs.current.C, nextTracked, nextStability);
      }
      const updatedStore = {
        ...perMatchStoreRef.current,
        [String(targetMatchIdx)]: {
          stability: nextStability,
          elimCount: nextElimTotal,
          trackedSlots: nextTracked,
          eventLog: eventLogRef.current.slice(0, 35),
        },
      };
      perMatchStoreRef.current = updatedStore;
      savePerMatchStore(roomIdRef.current, updatedStore);
      setMatchSlotCounts((prev) => ({
        ...prev,
        [String(targetMatchIdx)]: Object.keys(nextTracked).length,
      }));
      // Persist compact forensic telemetry (raw OCR, motion%, scan ms, slot metrics) for 1-click troubleshooting
      try {
        const snapshot = {
          ts: new Date().toISOString(),
          matchIdx: targetMatchIdx,
          mode: captureModeRef.current,
          syncMode: syncModeRef.current,
          endgameTurbo: endgameTurboRef.current,
          sources: scanResults
            .filter(Boolean)
            .map(({ slotKey, scan, motionPct = null, scanMs = null, motionSkipped = false }) => ({
              source: slotKey,
              ok: Boolean(scan?.ok),
              motionSkipped: Boolean(motionSkipped),
              motionPct,
              scanMs,
              reason: scan?.reason || (motionSkipped ? 'MOTION_SKIPPED' : ''),
              autoFitted: Boolean(scan?.layout?.autoFitted),
              remainingTeams: scan?.remainingTeams ?? null,
              occupiedCount: scan?.occupiedCount || 0,
              cards: (scan?.cards || []).map((c) => ({
                idx: c.index,
                slot: c.slot,
                occ: Boolean(c.isOccupied),
                dim: Boolean(c.isDimmed),
                p98Ign: c.p98IgnLuma ?? null,
                badge: Boolean(c.hasElimsBadge),
                bDens: c.badgeDensity ?? 0,
                elim: Boolean(c.isEliminated),
                kills: c.totalKills ?? 0,
                pk: c.playerKills || [],
                rawKills: c.rawKillLines || [],
                players: c.players || [],
              })),
            })),
        };
        const updated = [snapshot, ...debugHistoryRef.current].slice(0, 20);
        debugHistoryRef.current = updated;
        window.localStorage.setItem(DEBUG_HISTORY_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
      const liveMatchMvp = computeMatchMvpFromTracked(nextTracked);
      if (didUpdate && isRunningRef.current && batchUpdates.length > 0) {
        if (syncModeRef.current !== 'live') {
          recordForensic({
            category: 'SIDE_RANKING',
            action: 'SIDE_RANKING_BLOCKED',
            reasonCode: 'PREVIEW_MODE_BLOCKED',
            priority: 'high',
            message: `${batchUpdates.length} kemas kini Side Ranking & Overlay DITOLAK (mod Preview aktif — tukar ke Live Sync)`,
            details: {
              syncMode: syncModeRef.current,
              slots: batchUpdates.map((u) => ({ slot: u.slot, kills: u.kills, alive: u.aliveCount, elim: Boolean(u.eliminated || u.newlyEliminated) })),
            },
            captureSnapshot: false,
          });
        } else if (replayActiveRef.current && replaySandboxRef.current) {
          recordForensic({
            category: 'SIDE_RANKING',
            action: 'SIDE_RANKING_BLOCKED',
            reasonCode: 'SANDBOX_MODE_BLOCKED',
            priority: 'normal',
            message: `${batchUpdates.length} kemas kini Side Ranking DITOLAK (Sandbox Mode ON dalam Video Replay)`,
            details: {
              slots: batchUpdates.map((u) => ({ slot: u.slot, kills: u.kills, alive: u.aliveCount, elim: Boolean(u.eliminated || u.newlyEliminated) })),
            },
            captureSnapshot: false,
          });
        } else {
          const immediateBatch = [];
          const nowDripMap = killDripRef.current;
          for (const upd of batchUpdates) {
            const slotKey = Number(upd.slot);
            const targetK = Number(upd.kills);
            const sheetRowRef = rowBySlot.get(slotKey);
            const basePrevK = Math.max(0, Number(sheetRowRef?.kills) || 0);
            const existing = nowDripMap.get(slotKey);
            const curShownK = existing ? existing.shownKills : basePrevK;

            if (Number.isFinite(targetK) && targetK - curShownK >= 3 && !upd.newlyEliminated) {
              // Large jump (+3..+5+): push +1 immediately and drip remaining +1 every 220ms
              const firstStepK = curShownK + 1;
              nowDripMap.set(slotKey, {
                targetKills: targetK,
                shownKills: firstStepK,
                meta: upd,
                matchIdx: targetMatchIdx,
              });
              immediateBatch.push({ ...upd, kills: firstStepK });
            } else {
              // Self-cancel pending drip if engine corrects downward or normal +1 arrives
              if (existing) {
                if (Number.isFinite(targetK) && targetK <= existing.shownKills) {
                  nowDripMap.delete(slotKey);
                } else if (Number.isFinite(targetK)) {
                  existing.targetKills = targetK;
                  existing.meta = upd;
                }
              }
              immediateBatch.push(upd);
            }
          }
          if (immediateBatch.length > 0) {
            onApplyLiveCaptureUpdate?.(immediateBatch, targetMatchIdx, liveMatchMvp);
          }
          if (nowDripMap.size > 0 && !killDripTimerRef.current) {
            killDripTimerRef.current = window.setInterval(() => {
              const m = killDripRef.current;
              const tickUpdates = [];
              let tickMatchIdx = activeMatchIdxRef.current;
              for (const [sNum, entry] of m.entries()) {
                if (entry.shownKills >= entry.targetKills) {
                  m.delete(sNum);
                  continue;
                }
                entry.shownKills += 1;
                tickMatchIdx = entry.matchIdx;
                tickUpdates.push({ ...entry.meta, kills: entry.shownKills });
                if (entry.shownKills >= entry.targetKills) m.delete(sNum);
              }
              if (tickUpdates.length > 0 && syncModeRef.current === 'live') {
                onApplyLiveCaptureUpdate?.(
                  tickUpdates,
                  tickMatchIdx,
                  computeMatchMvpFromTracked(trackedSlotsRef.current)
                );
              }
              if (m.size === 0 && killDripTimerRef.current) {
                window.clearInterval(killDripTimerRef.current);
                killDripTimerRef.current = null;
              }
            }, 220);
          }
        }
      }

      // Periodic 3-screen training snapshot recorder (1 clean frame per active source A/B/C every 15s)
      if (isRunningRef.current && validResults.length > 0 && Date.now() - trainSnapAtRef.current >= 15000) {
        trainSnapAtRef.current = Date.now();
        for (const vr of validResults) {
          const vc = workCanvasRefs.current[vr.slotKey];
          if (!vc || !vc.width || !vc.height) continue;
          const dSlots = (vr.scan?.cards || [])
            .filter((c) => c?.isOccupied && c.slot)
            .map((c) => Number(c.slot));
          recordForensic({
            category: 'TRAIN_SAMPLE',
            action: 'TRAIN_FRAME',
            reasonCode: 'TRAIN_FRAME',
            priority: 'low',
            source: vr.slotKey,
            canvas: vc,
            captureSnapshot: true,
            cooldownMs: 0,
            message: `Snapshot training Sumber ${vr.slotKey} (${vc.width}x${vc.height} · ${dSlots.length} kad)`,
            details: {
              source: vr.slotKey,
              width: vc.width,
              height: vc.height,
              detectedSlots: dSlots,
              remainingTeams: vr.scan?.remainingTeams ?? null,
              remainingPlayers: vr.scan?.remainingPlayers ?? null,
              captureMode: captureModeRef.current,
              engineSource: engineSourceRef.current,
            },
          });
        }
      }

      // Feed structured per-player_uid observations + live batched binary 2-pass ONNX into Unified Rust Brain
      if (isRunningRef.current && validResults.length > 0) {
        const primaryScan = validResults[0].scan;
        const wCanvas = workCanvasRefs.current.A;
        const simNowMs =
          replayActiveRef.current && replayMediaTimeRef.current > 0
            ? Math.round(replayMediaTimeRef.current * 1000)
            : null;
        const baseCards = (primaryScan?.cards || []).filter((c) => c.isOccupied && c.slot);
        if (baseCards.length > 0 || validResults.length > 1 || stableRemainingPlayers !== null || stableRemainingTeams !== null) {
          const sendObserve = async () => {
            let onnxMap = {};
            const onnxBySource = prefetchedOnnxBySource ? { ...prefetchedOnnxBySource } : {};
            if (prefetchedOnnxBySource) {
              for (const part of Object.values(prefetchedOnnxBySource)) {
                if (part && typeof part === 'object') onnxMap = { ...onnxMap, ...part };
              }
            }
            try {
              // Run batched ONNX on EVERY active screen (A, B, C) not already prefetched for Beta same-frame fusion
              for (const vr of validResults) {
                if (onnxBySource[vr.slotKey]) continue;
                const vc = workCanvasRefs.current[vr.slotKey];
                const vctx = vc?.getContext?.('2d', { willReadFrequently: true });
                const vCards = (vr.scan?.cards || []).filter((c) => c.isOccupied && c.slot && !c.skippedOverlap);
                const bin = vctx && vCards.length > 0 ? packKillBatchBinary(vctx, vCards) : null;
                if (!bin) continue;
                const kr = await fetch('http://127.0.0.1:3030/api/engine/infer-kill-batch', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/octet-stream' },
                  body: bin,
                });
                if (kr.ok) {
                  const part = (await kr.json()) || {};
                  onnxBySource[vr.slotKey] = part;
                  onnxMap = { ...onnxMap, ...part };
                }
              }
              if (engineSourceRef.current === BETA_ENGINE_KEY && Object.keys(onnxMap).length > 0) {
                latestBetaOnnxRef.current = { ts: Date.now(), map: onnxMap, bySource: onnxBySource };
              }
            } catch {
              if (!prefetchedOnnxBySource) onnxMap = {};
            }
            // Log TESS_ONNX_DISAGREE across ALL active screens (A/B/C) with each screen's own canvas & ONNX slice
            for (const vr of validResults) {
              const vc = workCanvasRefs.current[vr.slotKey];
              const srcOnnx = onnxBySource[vr.slotKey] || {};
              const vCards = (vr.scan?.cards || []).filter((c) => c.isOccupied && c.slot && !c.skippedOverlap);
              for (const c of vCards) {
                (c.players || []).forEach((p, idx) => {
                  const oPred = srcOnnx[`${Number(c.slot)}:${idx}`];
                  const tessK = Number.isFinite(Number(p.kills)) ? Number(p.kills) : null;
                  const rawOnnxK = oPred && Number.isFinite(Number(oPred.kills)) ? Number(oPred.kills) : null;
                  const onnxC = oPred && Number.isFinite(Number(oPred.conf)) ? Number(oPred.conf) : null;
                  const onnxK = rawOnnxK !== null && onnxC !== null && onnxC >= 0.7 ? rawOnnxK : null;
                  if (tessK !== null && onnxK !== null && tessK !== onnxK) {
                    recordForensic({
                      category: 'KILL_REJECTED',
                      action: 'CROSS_CHECK_DISAGREE',
                      reasonCode: 'TESS_ONNX_DISAGREE',
                      priority: 'high',
                      slot: Number(c.slot),
                      teamName: p.ign || '',
                      before: tessK,
                      after: onnxK,
                      source: vr.slotKey,
                      canvas: vc,
                      cardRect: c.rect || (Number.isFinite(c.x) ? { x: c.x, y: c.y, w: c.w, h: c.h } : null),
                      simNowMs,
                      message: `[${vr.slotKey}] Tesseract (${tessK}K) vs ONNX (${onnxK}K, ${Math.round((onnxC || 0) * 100)}%) tak sepadan di Slot #${c.slot} baris ${idx + 1}`,
                      details: {
                        source: vr.slotKey,
                        rowIndex: idx,
                        playerUid: p.playerUid || `S${String(c.slot).padStart(2, '0')}_P${idx}`,
                        ign: p.ign || '',
                        tessKills: tessK,
                        onnxKills: onnxK,
                        onnxConf: onnxC,
                        rowMaxLuma: Array.isArray(c.rowMaxLumas) ? c.rowMaxLumas[idx] ?? null : null,
                        rawKillLine: Array.isArray(c.rawKillLines) ? c.rawKillLines[idx] ?? null : null,
                      },
                      cooldownMs: 15000,
                      captureSnapshot: false,
                    });
                  }
                });
              }
            }
            const obsCards = baseCards.map((c) => ({
              slot: Number(c.slot),
              isDimmed: Boolean(c.isDimmed),
              hasElimsBadge: Boolean(c.hasElimsBadge),
              shiftedFrameSuspect: Boolean(c.shiftedFrameSuspect),
              rows: (c.players || []).map((p, idx) => {
                const oPred = onnxMap[`${Number(c.slot)}:${idx}`];
                const tessK = Number.isFinite(Number(p.kills)) ? Number(p.kills) : null;
                const rawOnnxK = oPred && Number.isFinite(Number(oPred.kills)) ? Number(oPred.kills) : null;
                const onnxC = oPred && Number.isFinite(Number(oPred.conf)) ? Number(oPred.conf) : null;
                const onnxK = rawOnnxK !== null && onnxC !== null && onnxC >= 0.7 ? rawOnnxK : null;
                return {
                  playerUid: p.playerUid || `S${String(c.slot).padStart(2, '0')}_P${idx}`,
                  tessKills: tessK,
                  onnxKills: onnxK,
                  onnxConf: onnxC,
                  rowMaxLuma:
                    Array.isArray(c.rowMaxLumas) && Number.isFinite(Number(c.rowMaxLumas[idx]))
                      ? Number(c.rowMaxLumas[idx])
                      : c.isDimmed ? 90 : Number(c.p98IgnLuma) || 210,
                };
              }),
            }));
            const safeRemPlayers =
              Number.isFinite(stableRemainingPlayers) &&
              (!Number.isFinite(stableRemainingTeams) ||
                stableRemainingTeams < 2 ||
                (stableRemainingPlayers >= stableRemainingTeams &&
                  stableRemainingPlayers <= Math.min(100, stableRemainingTeams * 4)))
                ? stableRemainingPlayers
                : null;
            // Forward recall mode + detect late-join mid-match so existing desktop .exe Rust observer
            // never locks initial_players to a low mid-game Remaining count (e.g. Rem=13 -> ABOVE_CEILING_HARD spam).
            const isLateJoinMidMatch =
              !initialPlayersRef.current &&
              ((safeRemPlayers !== null && safeRemPlayers < Math.max(12, totalSquads * 3)) ||
                elimCountRef.current > 0 ||
                obsCards.some((c) => c.isDimmed && c.hasElimsBadge));
            const observeRecallEnabled = Boolean(rondoRecallModeRef.current || isLateJoinMidMatch);
            const observeMatchId =
              replayActiveRef.current && replayMatchIdRef.current
                ? replayMatchIdRef.current
                : forensicRecorderRef.current?.matchId || `match-${targetMatchIdx + 1}`;
            const r = await fetch('http://127.0.0.1:3030/api/engine/observe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                matchId: observeMatchId,
                zone: adbZoneRef.current || 'top',
                sweepSeq: adbPageStepRef.current || 0,
                simNowMs,
                fullSweepCompleted: adbZoneRef.current === 'bottom',
                phase1Complete: !bootstrapGateRef.current || bootstrapGateRef.current.phase === 'PHASE_2_LIVE',
                isPostMatchResult: Boolean(primaryScan?.isPostMatchResult),
                remainingPlayers: safeRemPlayers,
                remainingTeams: stableRemainingTeams,
                recallEnabled: observeRecallEnabled,
                cards: obsCards,
              }),
            });
            if (!r.ok) return;
            const phys = await r.json();
            if (!phys?.directive) return;
            const headerSig = `${stableRemainingTeams}|${stableRemainingPlayers}|${phys.strictCeiling}|${phys.confirmedNonKillDeaths}|${phys.pendingUnattributedDeaths}|${phys.directive}`;
            if (headerSig !== lastHeaderMathSigRef.current) {
              lastHeaderMathSigRef.current = headerSig;
              recordForensic({
                category: 'HEADER_MATH',
                action: 'PHYSICS_STATE',
                reasonCode: phys.directive,
                priority: phys.directive === 'HOLD_ON_DOUBT' ? 'normal' : 'low',
                source: 'A',
                canvas: wCanvas,
                simNowMs,
                message: `Fizik Rust: Rem=${stableRemainingPlayers ?? '?'} Team=${stableRemainingTeams ?? '?'} Siling=${phys.strictCeiling ?? '?'} U_locked=${phys.confirmedNonKillDeaths ?? 0} Arahan=${phys.directive}`,
                details: {
                  remainingPlayers: stableRemainingPlayers,
                  remainingTeams: stableRemainingTeams,
                  initialPlayers: phys.initialPlayers ?? initialPlayersRef.current,
                  strictCeiling: phys.strictCeiling,
                  totalConfirmedKills: phys.totalConfirmedKills,
                  confirmedNonKillDeaths: phys.confirmedNonKillDeaths,
                  pendingUnattributedDeaths: phys.pendingUnattributedDeaths,
                  directive: phys.directive,
                  holdMs: phys.holdMs || 0,
                },
                captureSnapshot: false,
              });
            }
            if (Array.isArray(phys.anomalies) && phys.anomalies.length > 0) {
              for (const anom of phys.anomalies) {
                recordForensic({
                  category: 'KILL_REJECTED',
                  action: 'RUST_PHYSICS_ANOMALY',
                  reasonCode: 'PHYSICS_ANOMALY',
                  priority: 'high',
                  slot: anom?.slot ?? null,
                  source: 'A',
                  canvas: wCanvas,
                  simNowMs,
                  message: `Anomali Fizik Rust: ${anom?.reason || anom?.message || JSON.stringify(anom)}`,
                  details: anom,
                  captureSnapshot: true,
                });
              }
            }
            if (replayActiveRef.current) {
              replayStatsRef.current.frames += 1;
              replayStatsRef.current.anomalies += Array.isArray(phys.anomalies) ? phys.anomalies.length : 0;
              replayStatsRef.current.kills = Number(phys.totalConfirmedKills) || replayStatsRef.current.kills;
              replayStatsRef.current.nonKillDeaths = Number(phys.confirmedNonKillDeaths) || replayStatsRef.current.nonKillDeaths;
              if (phys.directive !== replayStatsRef.current.lastDir) {
                replayStatsRef.current.lastDir = phys.directive;
                appendLog('info', `[REPLAY ADB] Arahan: ${phys.directive}${phys.holdMs ? ` (${phys.holdMs}ms)` : ''}`);
              }
            }
            if (phys.directive === 'HOLD_ON_DOUBT' && phys.holdMs > 0) {
              adbSettlingUntilRef.current = Math.max(adbSettlingUntilRef.current, Date.now() + phys.holdMs);
            } else if (
              phys.directive === 'URGENT_BOTTOM_DIP' ||
              phys.directive === 'AFTERLIFE_CHECK_DIP' ||
              phys.directive === 'REANCHOR_AND_CALIBRATE_MID'
            ) {
              adbZoneRef.current = phys.directive === 'REANCHOR_AND_CALIBRATE_MID' ? 'top' : 'bottom';
            }
          };
          sendObserve().catch(() => {});
        }
      }
    },
    [appendLog, audioAlerts, onApplyLiveCaptureUpdate]
  );

  const getNextSmartAdbSwipe = useCallback((pagesMode) => {
    const tracked = trackedSlotsRef.current || {};
    const { rows: activeRows, hasConfiguredRoster } = getActiveSheetRows(rowsRef.current || []);
    const trackedCount = Object.keys(tracked).length;
    const inPhase1 = Boolean(bootstrapGateRef.current && bootstrapGateRef.current.phase === 'PHASE_1_BOOTSTRAP');

    // Compute ALL non-eliminated slots (no <= 8 artificial cap!) so Minimum-Page Set Cover
    // skips ANY page whose squads are all eliminated (e.g. only Page 1 + Page 3 alive -> 2 scrolls TOP <-> BOT!)
    const isDualMode = captureModeRef.current === 'dual';
    const effectivePagesMode = isDualMode ? 4 : pagesMode;
    // In dual mode, Emulator A already watches #3-#11 live, so exclude those slots from B's scroll target
    const coveredByA = isDualMode
      ? new Set(
          (lastScanRefs.current.A?.cards || [])
            .filter((c) => c.isOccupied && Number.isFinite(Number(c.slot)))
            .map((c) => Number(c.slot))
        )
      : null;
    let aliveSlots = [];
    if (!inPhase1 && trackedCount >= 4) {
      aliveSlots = (hasConfiguredRoster
        ? activeRows.map((r, idx) => {
            const sn = Number(r?.slot) || idx + 1;
            const eliminated = Boolean(tracked[sn]?.eliminated ?? r.eliminated);
            return eliminated ? null : sn;
          })
        : Object.values(tracked).map((t) => (t.eliminated ? null : Number(t.slot)))
      ).filter((s) => Number.isFinite(s) && s >= 1 && (!coveredByA || !coveredByA.has(s)));
    }

    const mem = adbScrollMemRef.current;
    const plan = planNextSmartAdbSwipe(mem, {
      pagesMode: effectivePagesMode,
      curZone: adbZoneRef.current || (isDualMode ? 'mid' : 'top'),
      aliveSlots,
      forceAllPages: inPhase1 && trackedCount < 4,
    });
    const allZoneOrder = isDualMode ? ['mid', 'bot'] : pagesMode === 2 ? ['top', 'bot'] : ['top', 'mid', 'bot'];
    const routeList = mem?.activeRouteZones || allZoneOrder;
    const zoneTag = (z) => (z === 'top' ? 'P1' : z === 'mid' ? 'P2' : 'P3');
    const skippedZones = allZoneOrder.filter((z) => !routeList.includes(z));
    const routeText =
      routeList.length === 1
        ? `KUNCI ${zoneTag(routeList[0])} (0 scroll)`
        : `${routeList.map(zoneTag).join(' ↔ ')}${skippedZones.length ? ` · Skip ${skippedZones.map(zoneTag).join('/')}` : ''}`;
    setAdbMemoryUi((prev) =>
      prev.routeText === routeText &&
      prev.xPct === mem.cal.xPct &&
      prev.midLowPct === mem.cal.midLowPct &&
      prev.midHighPct === mem.cal.midHighPct
        ? prev
        : {
            routeText,
            xPct: mem.cal.xPct,
            midLowPct: mem.cal.midLowPct,
            midHighPct: mem.cal.midHighPct,
            tunedCount: mem.cal.tunedCount,
            lastDriftNote: mem.cal.lastDriftNote || '',
          }
    );
    return plan;
  }, []);

  const runSingleCaptureCycle = useCallback(async () => {
    if (scanningLockRef.current || adbMicroInFlightRef.current) return;
    if (Date.now() < adbSettlingUntilRef.current) return;
    const cycleMatchIdx = activeMatchIdxRef.current;
    const cycleStartAt = Date.now();
    scanningLockRef.current = true;
    try {
      const vidA = videoRefs.current.A;
      const hasActiveSourceA = Boolean(
        streamsRef.current.A ||
          (replayActiveRef.current && vidA && vidA.readyState >= 2 && vidA.videoWidth > 0)
      );
      const tasks = [];
      if (hasActiveSourceA) tasks.push(processOneSource('A'));
      if ((captureMode === 'dual' || captureMode === 'triple') && streamsRef.current.B) tasks.push(processOneSource('B'));
      if (captureMode === 'triple' && streamsRef.current.C) tasks.push(processOneSource('C'));
      if (tasks.length === 0) return;
      const results = await Promise.all(tasks);
      // Same-frame ONNX pre-fetch for Engine Testing Beta (~25-35ms Rust batch) so Beta NEVER fuses 1-cycle-stale kills
      let prefetchedOnnxBySource = null;
      if (engineSourceRef.current === BETA_ENGINE_KEY) {
        const okRes = results.filter((r) => r && r.scan?.ok && !r.scan?.isPostMatchResult);
        if (okRes.length > 0) {
          const mapBySrc = {};
          let mergedMap = {};
          await Promise.all(
            okRes.map(async (vr) => {
              try {
                const vc = workCanvasRefs.current[vr.slotKey];
                const vctx = vc?.getContext?.('2d', { willReadFrequently: true });
                const vCards = (vr.scan?.cards || []).filter((c) => c.isOccupied && c.slot && !c.skippedOverlap);
                const bin = vctx && vCards.length > 0 ? packKillBatchBinary(vctx, vCards) : null;
                if (!bin) return;
                const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const tid = ac ? window.setTimeout(() => ac.abort(), 350) : null;
                try {
                  const kr = await fetch('http://127.0.0.1:3030/api/engine/infer-kill-batch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/octet-stream' },
                    body: bin,
                    signal: ac?.signal,
                  });
                  if (kr.ok) {
                    const part = (await kr.json()) || {};
                    mapBySrc[vr.slotKey] = part;
                    mergedMap = { ...mergedMap, ...part };
                  }
                } finally {
                  if (tid !== null) window.clearTimeout(tid);
                }
              } catch {
                // Local :3030 optional; Beta gracefully falls back to Tesseract
              }
            })
          );
          if (Object.keys(mapBySrc).length > 0) {
            prefetchedOnnxBySource = mapBySrc;
            latestBetaOnnxRef.current = { ts: Date.now(), map: mergedMap, bySource: mapBySrc };
          }
        }
      }
      applyStabilityAndSync(results, cycleMatchIdx, prefetchedOnnxBySource);

      // Step ADB Auto-Scroll skipping dead OUT pages and tightening hold in Endgame Turbo
      // Single: scrolls Emulator A | Dual: scrolls ONLY Emulator B (#12–#20 <-> #21–#22) | Triple (A+B+C): NO ADB needed!
      const adb = adbConfigRef.current;
      const adbTargetSlot = captureMode === 'dual' ? 'B' : 'A';
      const adbTargetReady = captureMode === 'single' || (captureMode === 'dual' && Boolean(streamsRef.current.B));
      if (
        captureMode !== 'triple' &&
        isRunningRef.current &&
        !replayActiveRef.current &&
        adbTargetReady &&
        adb.enabled &&
        adb.bridgeOnline &&
        adb.serial &&
        !lastScanRefs.current[adbTargetSlot]?.isPostMatchResult
      ) {
        const now = Date.now();
        const turbo = endgameTurboRef.current;
        const isDualNudge = captureMode === 'dual';
        const effectiveHoldMs = turbo
          ? 1250
          : isDualNudge
            ? Math.max(1450, Math.min(adb.pageHoldMs, 2000))
            : Math.max(1600, adb.pageHoldMs, intervalMsRef.current * 2 + 250);
        if (!adbLastScrollAtRef.current) {
          adbLastScrollAtRef.current = now;
        } else if (now - adbLastScrollAtRef.current >= effectiveHoldMs) {
          const swipeCfg = getNextSmartAdbSwipe(adb.pagesMode);
          if (!swipeCfg) {
            adbLastScrollAtRef.current = now;
          } else {
            adbPageStepRef.current += 1;
            const prevZoneBeforeSwipe = adbZoneRef.current || 'top';
            const swipeRes = await sendAdbScrollSwipe({
              serial: adb.serial,
              direction: swipeCfg.direction,
              durationMs: swipeCfg.durationMs,
              xPct: swipeCfg.xPct ?? 50,
              lowPct: swipeCfg.lowPct,
              highPct: swipeCfg.highPct,
            });
            if (!swipeRes.ok) {
              adbFailStreakRef.current += 1;
              const streak = adbFailStreakRef.current;
              const errMsg = swipeRes.error || 'ADB Swipe gagal';
              // Tolerate up to 2 transient hiccups with silent re-probe before halting mid-game
              if (streak < 3) {
                appendLog('warn', `ADB hiccup #${streak}/3 (${errMsg}) — menyambung semula automatik...`);
                probeAdbBridge().then((info) => {
                  if (info.bridgeOnline) {
                    setAdbConfig((p) => ({
                      ...p,
                      bridgeOnline: true,
                      devices: info.devices,
                      serial: info.preferredSerial || p.serial,
                      lastError: '',
                    }));
                  }
                }).catch(() => {});
                adbLastScrollAtRef.current = Date.now();
              } else {
                setAdbConfig((p) => ({ ...p, lastError: errMsg }));
                setSensorAlertBanner(`ADB Auto-Scroll gagal mid-game: ${errMsg}`);
                appendLog('error', `ADB SWIPE GAGAL (${streak}× berturut-turut): ${errMsg}`);
                if (audioAlerts) playSensorTone('error');
                if (autoPauseOnError) setIsRunning(false);
              }
            } else {
              adbFailStreakRef.current = 0;
              if (swipeRes.serial && swipeRes.serial !== adb.serial) {
                setAdbConfig((p) => ({ ...p, serial: swipeRes.serial, lastError: '' }));
              }
              adbZoneRef.current = swipeCfg.toZone;
              adbScrollMemRef.current.lastTransition = {
                fromZone: prevZoneBeforeSwipe === 'bottom' ? 'bot' : prevZoneBeforeSwipe,
                toZone: swipeCfg.toZone === 'bottom' ? 'bot' : swipeCfg.toZone,
                atMs: Date.now(),
              };
              if (bootstrapGateRef.current && bootstrapGateRef.current.phase === 'PHASE_1_BOOTSTRAP') {
                if (swipeCfg.toZone === 'bot' || swipeCfg.toZone === 'bottom') {
                  bootstrapGateRef.current.bottomWallHit = true;
                } else if (swipeCfg.toZone === 'top') {
                  bootstrapGateRef.current.sweepCycles += 1;
                }
              }
              slotCacheRefs.current[adbTargetSlot].clear();
              // Motion-settled poll: return as soon as frame stops moving for 2 ticks (saves 500–850ms vs blind sleep)
              const maxSettleMs = swipeCfg.rowNudge ? 680 : turbo ? 820 : 1100;
              const initWaitMs = swipeCfg.rowNudge ? 180 : 240;
              const tSettle0 = Date.now();
              let settleMs = maxSettleMs;
              const vidTgt = videoRefs.current[adbTargetSlot];
              const cTgt = workCanvasRefs.current[adbTargetSlot];
              const ctxTgt = cTgt?.getContext?.('2d', { willReadFrequently: true });
              if (vidTgt && ctxTgt && cTgt.width > 0 && cTgt.height > 0 && vidTgt.readyState >= 2) {
                await new Promise((r) => window.setTimeout(r, initWaitMs));
                let prevL = null;
                let stillTicks = 0;
                while (Date.now() - tSettle0 < maxSettleMs) {
                  try {
                    ctxTgt.drawImage(vidTgt, 0, 0, cTgt.width, cTgt.height);
                    const curL = sampleGridLuma(ctxTgt, cTgt.width, cTgt.height);
                    if (prevL && calcLumaDiffPct(prevL, curL) < 2) {
                      stillTicks += 1;
                      if (stillTicks >= 2) break;
                    } else {
                      stillTicks = 0;
                    }
                    prevL = curL;
                  } catch {
                    break;
                  }
                  await new Promise((r) => window.setTimeout(r, 95));
                }
                settleMs = Date.now() - tSettle0;
                adbSettlingUntilRef.current = Date.now() + 30;
              } else {
                const settleDoneAt = Date.now() + maxSettleMs;
                adbSettlingUntilRef.current = settleDoneAt;
                settleMs = maxSettleMs;
              }
              adbLastScrollAtRef.current = Date.now();
              appendLog('info', `ADB Auto-Scroll → ${swipeCfg.desc}`);
              recordForensic({
                category: 'ADB_SENSOR',
                action: 'ADB_SWIPE',
                reasonCode: `ADB_${String(swipeCfg.toZone || 'SCROLL').toUpperCase()}`,
                priority: 'low',
                message: `ADB Auto-Scroll → ${swipeCfg.desc}`,
                details: {
                  fromZone: prevZoneBeforeSwipe,
                  toZone: swipeCfg.toZone,
                  xPct: swipeCfg.xPct,
                  lowPct: swipeCfg.lowPct,
                  highPct: swipeCfg.highPct,
                  durationMs: swipeCfg.durationMs,
                  routeZones: swipeCfg.routeZones || [],
                  settleMs,
                  turbo,
                },
                captureSnapshot: false,
              });
            }
          }
        }
      }
    } catch (err) {
      const msg = `Ralat kitaran imbasan: ${err?.message || 'Ralat tidak diketahui'}`;
      setSensorAlertBanner(msg);
      appendLog('error', msg);
    } finally {
      const elapsed = Date.now() - cycleStartAt;
      if (elapsed >= 50 && elapsed <= 15000) {
        lastCycleMsRef.current = elapsed;
      }
      scanningLockRef.current = false;
    }
  }, [captureMode, processOneSource, applyStabilityAndSync, getNextSmartAdbSwipe, appendLog, audioAlerts, autoPauseOnError]);

  useEffect(() => {
    runSingleCaptureCycleRef.current = runSingleCaptureCycle;
  }, [runSingleCaptureCycle]);

  useEffect(() => {
    if (!isRunning) {
      adbPageStepRef.current = 0;
      adbLastScrollAtRef.current = 0;
      adbSettlingUntilRef.current = 0;
    if (killDripTimerRef.current) {
      window.clearInterval(killDripTimerRef.current);
      killDripTimerRef.current = null;
    }
    killDripRef.current.clear();
    cardTemporalBufRef.current.clear();
    betaEmaRef.current.clear();
    latestBetaOnnxRef.current = { ts: 0, map: {} };
    adbMicroAtRef.current = 0;
      adbZoneRef.current = 'top';
      endgameTurboRef.current = false;
      setEndgameTurbo(false);
      return undefined;
    }
    return undefined;
  }, [isRunning]);

  const effectiveTimerMs = endgameTurbo ? 350 : Math.max(350, intervalMs);
  useEffect(() => {
    if (engineSource === 'rust_onnx' || !isRunning) return undefined;
    // Fair Replay Clock: gate ticks by video meta.mediaTime so 0.5x / 1x / 2x yield identical results
    const vid = videoRefs.current.A;
    if (replayActiveRef.current && vid && typeof vid.requestVideoFrameCallback === 'function') {
      let stopped = false;
      replayLastTickMediaRef.current = -1;
      const stepMs = Math.max(0.45, Math.min(1.0, effectiveTimerMs / 1000));
      const onFrame = (_now, meta) => {
        if (stopped) return;
        const mt = Number(meta?.mediaTime ?? vid.currentTime ?? 0);
        replayMediaTimeRef.current = mt;
        if (!vid.paused && (replayLastTickMediaRef.current < 0 || mt - replayLastTickMediaRef.current >= stepMs)) {
          replayLastTickMediaRef.current = mt;
          runSingleCaptureCycleRef.current?.();
        }
        replayRvfcIdRef.current = vid.requestVideoFrameCallback(onFrame);
      };
      replayRvfcIdRef.current = vid.requestVideoFrameCallback(onFrame);
      return () => {
        stopped = true;
        if (vid.cancelVideoFrameCallback && replayRvfcIdRef.current) {
          vid.cancelVideoFrameCallback(replayRvfcIdRef.current);
        }
      };
    }
    // Self-scheduling loop eliminates dead idle gaps when OCR takes longer than effectiveTimerMs
    let cancelled = false;
    let nextTimer = null;
    const loop = async () => {
      if (cancelled) return;
      const t0 = Date.now();
      await runSingleCaptureCycleRef.current?.();
      if (cancelled) return;
      const spent = Date.now() - t0;
      const waitMs = Math.max(100, effectiveTimerMs - spent);
      nextTimer = window.setTimeout(loop, waitMs);
    };
    loop();
    return () => {
      cancelled = true;
      if (nextTimer) window.clearTimeout(nextTimer);
    };
  }, [engineSource, isRunning, effectiveTimerMs]);

  const handleRustEngineTick = useCallback(
    (tick) => {
      if (!tick) return;
      const incomingRev = Number(tick.stateRev);
      if (Number.isFinite(incomingRev) && incomingRev > 0) {
        if (incomingRev <= lastStateRevRef.current) return;
        lastStateRevRef.current = incomingRev;
      }
      const lb = Array.isArray(tick?.leaderboard) ? tick.leaderboard : [];
      if (lb.length === 0) return;
      const { rows: activeRows } = getActiveSheetRows(rowsRef.current || []);
      const rowBySlot = new Map(activeRows.map((r, idx) => [Number(r?.slot) || idx + 1, r]));
      const nextTracked = {};
      const batchUpdates = [];
      for (const team of lb) {
        const slotNum = Number(team?.slotNumber);
        if (!Number.isFinite(slotNum) || slotNum < 1) continue;
        const sheetRow = rowBySlot.get(slotNum) || null;
        const pKills = Array.isArray(team.playerKills) ? team.playerKills : [0, 0, 0, 0];
        const pIgns = Array.isArray(team.playerIgns) ? team.playerIgns : [];
        const sheetIgns = String(sheetRow?.players || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const rawMask = Array.isArray(team.aliveMask) ? team.aliveMask : [true, true, true, true];
        const isElim = Boolean(team.isEliminated);
        const aliveCount = isElim
          ? 0
          : Number.isFinite(Number(team.aliveCount))
          ? Math.max(0, Math.min(4, Math.round(Number(team.aliveCount))))
          : Math.max(0, Math.min(4, rawMask.slice(0, 4).filter(Boolean).length));
        const aliveMask = [0, 1, 2, 3].map((i) => i < aliveCount);
        const players = [0, 1, 2, 3].map((i) => ({
          ign: String(pIgns[i] || '').trim() || sheetIgns[i] || '',
          kills: Math.max(0, Number(pKills[i]) || 0),
          alive: Boolean(aliveMask[i]),
        }));
        const teamKills = Math.max(0, Number(team.teamKills) || players.reduce((s, p) => s + p.kills, 0));
        const rankNum = Number(team.placementRank) || null;
        nextTracked[slotNum] = {
          slot: slotNum,
          teamName: sheetRow?.teamName || team.teamName || team.teamTag || `SLOT #${String(slotNum).padStart(2, '0')}`,
          players,
          aliveCount,
          aliveMask,
          source: 'ONNX',
          kills: teamKills,
          eliminated: isElim,
          elimRank: rankNum,
          matchedSheet: Boolean(sheetRow),
        };
        if (sheetRow && !sheetRow.locked) {
          batchUpdates.push({
            slot: slotNum,
            rowId: sheetRow.id,
            kills: teamKills,
            newlyEliminated: isElim && !sheetRow.eliminated,
            eliminated: isElim,
            aliveCount,
            aliveMask,
            reviveAlive: !isElim && Boolean(sheetRow.eliminated),
            elimRank: isElim && rankNum ? rankNum : undefined,
            wwcdRank: !isElim && rankNum === 1 ? 1 : undefined,
            players: players.map((p) => p.ign).filter(Boolean).join(', '),
            playerStats: players.filter((p) => p.ign).map((p) => ({ ign: p.ign, kills: p.kills })),
          });
        }
      }
      trackedSlotsRef.current = nextTracked;
      setTrackedSlots(nextTracked);
      if (syncModeRef.current === 'live' && batchUpdates.length > 0) {
        onApplyLiveCaptureUpdate?.(
          batchUpdates,
          activeMatchIdxRef.current,
          computeMatchMvpFromTracked(nextTracked)
        );
      }
    },
    [onApplyLiveCaptureUpdate]
  );

  const handleRustEngineAnomaly = useCallback(
    (alert) => {
      const slot = alert?.slotNumber ?? alert?.slot ?? '?';
      const reason = alert?.rejectionReason || alert?.reason || 'Keyakinan rendah';
      appendLog('warn', `ANOMALI ONNX Slot #${slot}: ${reason} (sahkan di /deck atau AI Vision Manager)`);
    },
    [appendLog]
  );

  const handleRustManualOverride = useCallback(
    async (item, { deltaKills = 0, toggleEliminated = false } = {}) => {
      const curKills = Array.isArray(item.players) && item.players.length === 4
        ? item.players.map((p) => Math.max(0, Number(p.kills) || 0))
        : [Math.max(0, Number(item.kills) || 0), 0, 0, 0];
      const nextKills = [...curKills];
      if (deltaKills > 0) {
        nextKills[0] = nextKills[0] + deltaKills;
      } else if (deltaKills < 0) {
        const idx = nextKills.findIndex((k) => k > 0);
        if (idx >= 0) nextKills[idx] = Math.max(0, nextKills[idx] - 1);
      }
      const nextElim = toggleEliminated ? !item.eliminated : Boolean(item.eliminated);
      const nextAliveMask = toggleEliminated
        ? nextElim
          ? [false, false, false, false]
          : [true, true, true, true]
        : Array.isArray(item.aliveMask) && item.aliveMask.length === 4
        ? item.aliveMask
        : undefined;
      try {
        const payload = { slotNumber: Number(item.slot) };
        if (deltaKills !== 0) payload.playerKills = nextKills;
        if (Array.isArray(nextAliveMask) && nextAliveMask.length === 4) payload.aliveMask = nextAliveMask;
        if (toggleEliminated) payload.isEliminated = nextElim;
        const res = await fetch('http://127.0.0.1:3030/api/engine/override', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).then((r) => r.json());
        if (!res?.ok) {
          appendLog('error', `Override Slot #${item.slot} gagal: ${res?.error || 'Ralat'}`);
        } else {
          appendLog(
            'info',
            `Override Rust Slot #${String(item.slot).padStart(2, '0')}: ${nextKills.reduce((a, b) => a + b, 0)}K • ${nextElim ? 'OUT' : 'ALIVE'}`
          );
        }
      } catch (err) {
        appendLog('error', `Override Rust gagal: ${err?.message || err}`);
      }
    },
    [appendLog]
  );

  const handlePickScreen = async (slotKey) => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      const msg = 'Pelayar / WebView ini tidak menyokong tangkapan tingkap (getDisplayMedia). Gunakan Chrome/Edge atau WebView2 terkini.';
      setSensorAlertBanner(msg);
      appendLog('error', msg);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 15, max: 20 },
          cursor: 'never',
        },
        audio: false,
      });
      stopSourceStream(slotKey);
      streamsRef.current[slotKey] = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopSourceStream(slotKey, `Sumber ${slotKey} ditutup oleh pengguna atau tetingkap emulator hilang!`);
        };
      }
      const vid = videoRefs.current[slotKey];
      if (vid) {
        vid.srcObject = stream;
        await vid.play().catch(() => {});
      }
      setSensorAlertBanner('');
      appendLog('info', `Sumber ${slotKey} disambungkan. Menjalankan semakan sensor 1 frame...`);
      // Run immediate single-frame sensor check so admin gets instant green/red readiness verdict
      window.setTimeout(() => {
        processOneSource(slotKey).then((res) => {
          if (res) applyStabilityAndSync([res]);
        });
      }, 350);
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        const msg = `Gagal membuka pemilihan tingkap Sumber ${slotKey}: ${err?.message || err?.name}`;
        setSensorAlertBanner(msg);
        appendLog('error', msg);
      }
    }
  };

  const handleSwapSources = () => {
    const streamA = streamsRef.current.A;
    const streamB = streamsRef.current.B;
    streamsRef.current.A = streamB;
    streamsRef.current.B = streamA;
    if (videoRefs.current.A) {
      videoRefs.current.A.srcObject = streamB || null;
      if (streamB) videoRefs.current.A.play().catch(() => {});
    }
    if (videoRefs.current.B) {
      videoRefs.current.B.srcObject = streamA || null;
      if (streamA) videoRefs.current.B.play().catch(() => {});
    }
    slotCacheRefs.current.A.clear();
    slotCacheRefs.current.B.clear();
    appendLog('info', 'Kedudukan Sumber A dan Sumber B ditukar.');
    window.setTimeout(() => {
      runSingleCaptureCycle();
    }, 250);
  };

  const runPhase1BootstrapForCards = useCallback(async (wCanvas, rawCards, { silent = false } = {}) => {
    if (!wCanvas || !wCanvas.width || !Array.isArray(rawCards) || bootstrapBusyRef.current) return;
    const unbootstrapped = rawCards.filter(
      (c) =>
        c.isOccupied &&
        c.slot &&
        !c.shiftedFrameSuspect &&
        (!silent || !visualIdentitiesRef.current.has(Number(c.slot)))
    );
    if (unbootstrapped.length === 0) return;

    const ctx = wCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const cardsPayload = unbootstrapped.map((c) => {
      const bands = (c.bands || []).map((b) => ({ y: b.y, h: b.h }));
      const row4StartX =
        c.isDimmed && bands[3] ? findElimsBadgeRightEdgeX(ctx, c, bands[3]) : null;
      return {
        slot: Number(c.slot),
        x: c.x,
        y: c.y,
        w: c.w,
        h: c.h,
        isDimmed: Boolean(c.isDimmed),
        row4StartX,
        bands,
      };
    });
    const cardBySlot = new Map(unbootstrapped.map((c) => [Number(c.slot), c]));

    bootstrapBusyRef.current = true;
    setIsBootstrappingIgns(true);
    try {
      const imageBase64 = wCanvas.toDataURL('image/jpeg', 0.92);
      const res = await fetch('http://127.0.0.1:4178/bootstrap-igns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64, cards: cardsPayload }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data.results)) throw new Error(data?.error || 'Respons sidecar tidak sah');

      const dbEntries = [];
      let updatedSlots = 0;
      const nextTracked = { ...(trackedSlotsRef.current || {}) };

      for (const item of data.results) {
        const sNum = Number(item.slot);
        const card = cardBySlot.get(sNum);
        if (!sNum || !card) continue;

        const sheetRow = (rowsRef.current || []).find((r) => Number(r?.slot) === sNum);
        const sheetRoster = String(sheetRow?.players || '')
          .split(',')
          .map((p) => p.trim())
          .filter((p) => p.length >= 2);

        const rowIdentities = [];
        const names = [];
        const usedSheetIgns = new Set();
        const bands = Array.isArray(card.bands) && card.bands.length > 0
          ? card.bands
          : Array.from({ length: 4 }, (_, i) => ({ y: card.y + (card.h / 4) * i, h: card.h / 4 }));

        for (let i = 0; i < (item.players || []).length; i += 1) {
          const p = item.players[i];
          const rIdx = Number.isFinite(Number(p?.rowIndex)) ? Number(p.rowIndex) : i;
          let ign = String(p?.ign || '').trim();
          if (ign.length < 2) continue;

          // Row 4 Elims Badge Occlusion Fallback: exclude IGNs already matched in rows 0..2
          if (p?.row4Occluded && sheetRoster.length > 0) {
            let bestSim = 0;
            let bestSheet = '';
            for (const cand of sheetRoster) {
              if (usedSheetIgns.has(cand)) continue;
              const sim = ignSimilarity(ign, cand);
              if (sim > bestSim) {
                bestSim = sim;
                bestSheet = cand;
              }
            }
            if (bestSim >= 0.45 && bestSheet) {
              ign = bestSheet;
            }
          }
          if (sheetRoster.includes(ign)) usedSheetIgns.add(ign);

          const band = bands[rIdx] || bands[i] || { y: card.y + (card.h / 4) * rIdx, h: card.h / 4 };
          const rx = card.isDimmed && rIdx === 3 ? findElimsBadgeRightEdgeX(ctx, card, band) : card.x + card.w * 0.138;
          const rw = Math.max(12, card.x + card.w * 0.695 - rx);
          const sobelTemplate = extractSobelTemplateFromCanvas(ctx, rx, band.y - 1, rw, band.h + 2);
          const playerUid = `S${String(sNum).padStart(2, '0')}_P${rIdx}`;

          rowIdentities.push({ playerUid, canonicalIgn: ign, sobelTemplate });
          names.push(ign);
          dbEntries.push({
            slotNumber: sNum,
            playerUid,
            canonicalIgn: ign,
            sobelTemplate64x16: Array.from(sobelTemplate),
            source: 'RAPIDOCR_BOOTSTRAP',
          });
        }

        if (rowIdentities.length > 0) {
          visualIdentitiesRef.current.set(sNum, rowIdentities);
          ignCacheRef.current.set(sNum, names);
          if (bootstrapGateRef.current) {
            bootstrapGateRef.current.bootstrappedSlots.add(sNum);
          }
          const prev = nextTracked[sNum] || { slot: sNum, kills: 0, eliminated: false, elimRank: null, players: [] };
          nextTracked[sNum] = {
            ...prev,
            players: rowIdentities.map((ri, idx) => ({
              ign: ri.canonicalIgn,
              playerUid: ri.playerUid,
              kills: prev.players?.[idx]?.kills ?? 0,
            })),
          };
          updatedSlots += 1;
        }
      }

      if (updatedSlots > 0) {
        trackedSlotsRef.current = nextTracked;
        setTrackedSlots(nextTracked);
        // Sync freshly extracted per-match IGNs to Sheets/Standings (protected from sandbox/locked rows)
        if (
          syncModeRef.current === 'live' &&
          !(replayActiveRef.current && replaySandboxRef.current)
        ) {
          const ignSheetBatch = [];
          const activeRowsNow = rowsRef.current || [];
          for (const item of data.results) {
            const sNum = Number(item.slot);
            const namesForSlot = ignCacheRef.current.get(sNum);
            if (!sNum || !Array.isArray(namesForSlot) || namesForSlot.length === 0) continue;
            const sr = activeRowsNow.find((r) => Number(r?.slot) === sNum);
            if (!sr || sr.locked) continue;
            const prevTr = nextTracked[sNum];
            ignSheetBatch.push({
              slot: sNum,
              rowId: sr.id,
              kills: Math.max(Number(sr.kills) || 0, Number(prevTr?.kills) || 0),
              eliminated: Boolean(sr.eliminated || prevTr?.eliminated),
              players: namesForSlot.join(', '),
              forcePlayers: true,
              playerStats: (prevTr?.players || []).map((p) => ({
                ign: p.ign,
                kills: Number(p.kills) || 0,
              })),
            });
          }
          if (ignSheetBatch.length > 0) {
            onApplyLiveCaptureUpdate?.(
              ignSheetBatch,
              activeMatchIdxRef.current,
              computeMatchMvpFromTracked(nextTracked)
            );
          }
        }
        recordForensic({
          category: 'BOOTSTRAP_IGN',
          action: 'RAPIDOCR_PAGE_COMMIT',
          reasonCode: 'PHASE_1_IGN_BOOTSTRAPPED',
          priority: 'normal',
          source: 'A',
          canvas: wCanvas,
          message: `Match ${activeMatchIdxRef.current + 1} Phase 1 RapidOCR: ${updatedSlots} slot + Sobel 64x16 dikunci (${data.totalMs} ms)`,
          details: { matchNo: activeMatchIdxRef.current + 1, updatedSlots, totalMs: data.totalMs, slots: dbEntries.map((e) => `${e.slotNumber}:${e.canonicalIgn}`) },
          captureSnapshot: true,
        });
        fetch('http://127.0.0.1:3030/api/engine/visual-identities', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchId:
              replayActiveRef.current && replayMatchIdRef.current
                ? replayMatchIdRef.current
                : forensicRecorderRef.current?.matchId || `match-${activeMatchIdxRef.current + 1}`,
            entries: dbEntries,
          }),
        }).catch(() => {});
        if (!silent) {
          setSensorAlertBanner('');
          appendLog(
            'info',
            `Match ${activeMatchIdxRef.current + 1} IGN Bootstrap (AI Lokal): ${updatedSlots} slot + Sobel 64×16 disimpan (${data.totalMs} ms).`
          );
        }
      }

      if (bootstrapGateRef.current && bootstrapGateRef.current.phase === 'PHASE_1_BOOTSTRAP') {
        const evalRes = evaluateBootstrapGate(bootstrapGateRef.current, { nowMs: Date.now() });
        setBootstrapProgress({
          done: evalRes.validCount,
          total: bootstrapGateRef.current.expectedTeams,
        });
        if (evalRes.complete) {
          setBootstrapPhase('PHASE_2_LIVE');
          recordForensic({
            category: 'BOOTSTRAP_IGN',
            action: 'PHASE_2_ENTER',
            reasonCode: `PHASE_1_${evalRes.reason}`,
            priority: 'normal',
            message: `Match ${activeMatchIdxRef.current + 1}: Fasa 1 tamat (${evalRes.validCount}/${bootstrapGateRef.current.expectedTeams} slot, ${evalRes.reason}) → Fasa 2 Live aktif (RapidOCR dihentikan)`,
            details: { matchNo: activeMatchIdxRef.current + 1, validCount: evalRes.validCount, expectedTeams: bootstrapGateRef.current.expectedTeams, reason: evalRes.reason },
            captureSnapshot: false,
          });
          appendLog(
            'info',
            `MATCH ${activeMatchIdxRef.current + 1} PHASE 1 TAMAT (${evalRes.reason}): ${evalRes.validCount}/${bootstrapGateRef.current.expectedTeams} slot dikunci — beralih ke PHASE 2 LIVE (RapidOCR dihentikan).`
          );
          if (evalRes.reason !== 'TIME_SAFETY_TIMEOUT') {
            reconcileAbsentDnsSlotsRef.current?.(bootstrapGateRef.current);
          }
        }
      }
    } catch (err) {
      if (!silent) {
        const msg = `Sidecar AI Lokal (:4178) belum aktif (${err?.message || err})`;
        setSensorAlertBanner(msg);
        appendLog('warn', msg);
      }
    } finally {
      bootstrapBusyRef.current = false;
      setIsBootstrappingIgns(false);
    }
  }, [appendLog]);

  useEffect(() => {
    runPhase1BootstrapRef.current = runPhase1BootstrapForCards;
  }, [runPhase1BootstrapForCards]);

  // After a full TOP -> MID -> BOT sweep, auto-mark any Sheets team slot absent from the game room as OUT (DNS)
  // so Side Ranking dims them (0/4 alive) and Top 4 / UNSTOPPABLE count only real teams in the match.
  const reconcileAbsentDnsSlots = useCallback(
    (gate) => {
      if (!gate || !gate.bottomWallHit || gate.dnsReconciled) return;
      const { rows: activeRows, hasConfiguredRoster } = getActiveSheetRows(rowsRef.current || []);
      if (!hasConfiguredRoster || activeRows.length === 0) return;
      const ps = adbScrollMemRef.current?.pageSlots || {};
      const extraSeen = [...(ps.top || []), ...(ps.mid || []), ...(ps.bot || [])];
      const absent = findAbsentDnsSlots(gate, activeRows, {
        extraSeenSlots: extraSeen,
        trackedSlots: trackedSlotsRef.current,
      });
      gate.dnsReconciled = true;
      if (absent.length === 0) return;

      const nextStability = { ...(stabilityRef.current || {}) };
      const nextTracked = { ...(trackedSlotsRef.current || {}) };
      const dnsBatch = [];
      for (const a of absent) {
        nextStability[a.slot] = {
          ...(nextStability[a.slot] || {}),
          kills: 0,
          eliminated: true,
          absentDns: true,
          elimRank: null,
          confirmedAliveCount: 0,
          maxSquadSize: 0,
          pendingElimFrames: 0,
        };
        nextTracked[a.slot] = {
          slot: a.slot,
          teamName: a.teamName || `SLOT #${String(a.slot).padStart(2, '0')}`,
          players: [],
          aliveCount: 0,
          aliveMask: [false, false, false, false],
          source: 'DNS',
          kills: 0,
          eliminated: true,
          absentDns: true,
          elimRank: null,
          matchedSheet: true,
        };
        dnsBatch.push({
          slot: a.slot,
          rowId: a.rowId,
          kills: 0,
          newlyEliminated: false, // Never trigger fake Squad Wipe banner for DNS teams
          eliminated: true,
          aliveCount: 0,
          aliveMask: [false, false, false, false],
          elimRank: null,
        });
      }
      stabilityRef.current = nextStability;
      trackedSlotsRef.current = nextTracked;
      setTrackedSlots(nextTracked);

      const labelList = absent.map((a) => `#${String(a.slot).padStart(2, '0')} (${a.teamName})`).join(', ');
      appendLog('warn', `👻 SLOT TIDAK MASUK ROOM (DNS): ${labelList} ditanda MATI (OUT) di Live Ranking.`);
      recordForensic({
        category: 'STATUS_OUT',
        action: 'DNS_ABSENT_AUTO_OUT',
        reasonCode: 'ABSENT_FROM_ROOM_DNS',
        priority: 'normal',
        message: `Match ${activeMatchIdxRef.current + 1}: ${absent.length} slot tiada dalam room ditanda MATI/DNS di Live Ranking: ${labelList}`,
        details: {
          matchNo: activeMatchIdxRef.current + 1,
          absentSlots: absent,
          seenCount: gate.seenPhysicalSlots?.size || 0,
        },
        captureSnapshot: false,
      });

      if (
        dnsBatch.length > 0 &&
        syncModeRef.current === 'live' &&
        !(replayActiveRef.current && replaySandboxRef.current)
      ) {
        onApplyLiveCaptureUpdate?.(
          dnsBatch,
          activeMatchIdxRef.current,
          computeMatchMvpFromTracked(nextTracked)
        );
      }
    },
    [appendLog, onApplyLiveCaptureUpdate, recordForensic]
  );

  useEffect(() => {
    reconcileAbsentDnsSlotsRef.current = reconcileAbsentDnsSlots;
  }, [reconcileAbsentDnsSlots]);

  const handleBootstrapIgnsLocalAi = async () => {
    const wCanvas = workCanvasRefs.current.A;
    const lastScan = lastScanRefs.current.A;
    if (!wCanvas || !wCanvas.width || !lastScan?.cards?.length) {
      setSensorAlertBanner('Sambung tingkap GameLoop & pastikan kad team kelihatan sebelum Bootstrap IGN.');
      return;
    }
    // Allow 1-click re-arm of Phase 1 for the current match if already in Phase 2
    if (bootstrapGateRef.current?.phase === 'PHASE_2_LIVE') {
      visualIdentitiesRef.current.clear();
      ignCacheRef.current.clear();
      bootstrapGateRef.current = null;
      setBootstrapPhase('IDLE');
      setBootstrapProgress({ done: 0, total: 0 });
    }
    await runPhase1BootstrapForCards(wCanvas, lastScan.cards, { silent: false });
  };

  useEffect(() => {
    const getVer = window.__TAURI__?.app?.getVersion;
    if (getVer) {
      getVer()
        .then((v) => { if (v) appVersionRef.current = String(v); })
        .catch(() => {});
    }
  }, []);

  const fetchReplayHistory = async () => {
    try {
      const r = await fetch('http://127.0.0.1:3030/api/replay/benchmarks');
      const d = await r.json();
      if (d?.ok && Array.isArray(d.runs)) setReplayHistory(d.runs);
    } catch {
      // ignore
    }
  };

  const saveReplayBenchmark = (statusLabel) => {
    if (replayStatsRef.current.saved || !replayMatchIdRef.current) return;
    replayStatsRef.current.saved = true;
    const st = replayStatsRef.current;
    const vid = videoRefs.current.A;
    fetch('http://127.0.0.1:3030/api/replay/benchmarks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId: replayMatchIdRef.current,
        videoFilename: replayState.filename || 'replay.mp4',
        appVersion: `v${appVersionRef.current}`,
        playbackSpeed: vid?.playbackRate || 1,
        totalFramesScanned: st.frames,
        anomaliesTriggered: st.anomalies,
        finalTotalKills: st.kills,
        finalNonKillDeaths: st.nonKillDeaths,
        notes: `${statusLabel}|${replaySandboxRef.current ? 'SANDBOX' : 'LIVE_SHEETS'}`,
      }),
    })
      .then(() => fetchReplayHistory())
      .catch(() => {});
  };

  const handleLoadReplayFile = (evt) => {
    const file = evt.target?.files?.[0];
    evt.target.value = '';
    if (!file) return;
    const vid = videoRefs.current.A;
    if (!vid) return;

    if (streamsRef.current.A) {
      streamsRef.current.A.getTracks().forEach((t) => t.stop());
      streamsRef.current.A = null;
    }
    if (replayUrlRef.current) {
      URL.revokeObjectURL(replayUrlRef.current);
      replayUrlRef.current = '';
    }
    const url = URL.createObjectURL(file);
    replayUrlRef.current = url;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const matchId = `replay_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    forensicRecorderRef.current?.reset({ matchNo: activeMatchIdxRef.current + 1, matchId });
    lastHeaderMathSigRef.current = '';
    setForensicTick((n) => n + 1);
    replayMatchIdRef.current = matchId;
    replayActiveRef.current = true;
    replaySandboxRef.current = true;
    replayStatsRef.current = { frames: 0, anomalies: 0, kills: 0, nonKillDeaths: 0, saved: false, lastDir: '' };
    // Start Replay Sandbox from a clean slate so old Sheets M1-M5 scores/OUT states never leak in
    stabilityRef.current = {};
    trackedSlotsRef.current = {};
    elimCountRef.current = 0;
    cardTemporalBufRef.current.clear();
    betaEmaRef.current.clear();
    latestBetaOnnxRef.current = { ts: 0, map: {} };
    remConsensusRef.current = { candidate: null, count: 0, committed: null };
    remPlayersConsensusRef.current = { candidate: null, count: 0, committed: null };
    initialPlayersRef.current = null;
    resetSpectatorKillCache();
    setTrackedSlots({});

    vid.srcObject = null;
    vid.src = url;
    vid.playbackRate = 1;
    let didInitialDetect = false;
    const syncReplayDims = (triggerDetect = false) => {
      const vw = Number(vid.videoWidth) || 0;
      const vh = Number(vid.videoHeight) || 0;
      if (vw > 0 && vh > 0) {
        setSourceMeta((prev) => ({
          ...prev,
          A: { ...prev.A, width: vw, height: vh, streamActive: true, label: `Replay: ${file.name}`, lastScanReason: 'REPLAY_READY' },
        }));
        if (vw >= 720) {
          setSensorAlertBanner('');
        }
      }
      setReplayState({
        active: true,
        filename: file.name,
        matchId,
        playing: !vid.paused,
        currentTime: vid.currentTime || 0,
        duration: Number.isFinite(vid.duration) ? vid.duration : 0,
        speed: vid.playbackRate || 1,
        sandbox: replaySandboxRef.current,
      });
      if (triggerDetect && !didInitialDetect && vw > 0 && vh > 0 && vid.readyState >= 2) {
        didInitialDetect = true;
        window.setTimeout(() => {
          runSingleCaptureCycleRef.current?.();
        }, 120);
      }
    };
    vid.onloadedmetadata = () => {
      syncReplayDims(false);
      vid.play().catch(() => {});
    };
    vid.onloadeddata = () => {
      syncReplayDims(true);
    };
    vid.oncanplay = () => {
      syncReplayDims(true);
    };
    vid.ontimeupdate = () => {
      setReplayState((p) => (p.active ? { ...p, currentTime: vid.currentTime || 0, playing: !vid.paused } : p));
    };
    vid.onplay = () => setReplayState((p) => (p.active ? { ...p, playing: true } : p));
    vid.onpause = () => setReplayState((p) => (p.active ? { ...p, playing: false } : p));
    vid.onended = () => {
      setReplayState((p) => (p.active ? { ...p, playing: false } : p));
      if (!replayStatsRef.current.saved && replayMatchIdRef.current) {
        const st = replayStatsRef.current;
        saveReplayBenchmark('COMPLETED');
        appendLog('info', `[REPLAY TAMAT] Benchmark ${replayMatchIdRef.current} disimpan (${st.frames} frame, ${st.kills}K, U_locked=${st.nonKillDeaths}).`);
      }
    };

    setSourceMeta((prev) => ({
      ...prev,
      A: { ...prev.A, streamActive: true, label: `Replay: ${file.name}`, lastScanReason: 'REPLAY_READY' },
    }));
    appendLog('info', `[REPLAY MODE] "${file.name}" dimuatkan (${matchId}) — ADB Pasif & Sandbox ON.`);
  };

  const handleCloseReplay = () => {
    if (replayStatsRef.current.frames > 0 && !replayStatsRef.current.saved) {
      saveReplayBenchmark('PARTIAL');
    }
    const vid = videoRefs.current.A;
    if (vid) {
      vid.pause();
      vid.removeAttribute('src');
      vid.onloadedmetadata = null;
      vid.onloadeddata = null;
      vid.oncanplay = null;
      vid.ontimeupdate = null;
      vid.onplay = null;
      vid.onpause = null;
      vid.onended = null;
      vid.load();
    }
    if (replayUrlRef.current) {
      URL.revokeObjectURL(replayUrlRef.current);
      replayUrlRef.current = '';
    }
    replayActiveRef.current = false;
    replayMatchIdRef.current = '';
    setIsRunning(false);
    setReplayState({ active: false, filename: '', matchId: '', playing: false, currentTime: 0, duration: 0, speed: 1, sandbox: true });
    setSourceMeta((prev) => ({ ...prev, A: { ...prev.A, streamActive: false, label: 'Sumber A', lastScanReason: '' } }));
  };

  const handleReplaySeek = (deltaOrAbs, isAbs = false) => {
    const vid = videoRefs.current.A;
    if (!vid || !replayActiveRef.current) return;
    const prevT = vid.currentTime || 0;
    const next = Math.max(0, Math.min(vid.duration || (isAbs ? Number(deltaOrAbs) : prevT + Number(deltaOrAbs)), isAbs ? Number(deltaOrAbs) : prevT + Number(deltaOrAbs)));
    vid.currentTime = next;
    // Reset temporal tracking when scrubbing backwards or jumping >= 15s so late-game state never leaks into earlier frames
    if (next < prevT - 1 || Math.abs(next - prevT) >= 15) {
      stabilityRef.current = {};
      trackedSlotsRef.current = {};
      elimCountRef.current = 0;
      cardTemporalBufRef.current.clear();
      betaEmaRef.current.clear();
      latestBetaOnnxRef.current = { ts: 0, map: {} };
      remConsensusRef.current = { candidate: null, count: 0, committed: null };
      remPlayersConsensusRef.current = { candidate: null, count: 0, committed: null };
      initialPlayersRef.current = null;
      resetSpectatorKillCache();
      setTrackedSlots({});
    }
  };

  const handleReplaySpeed = (spd) => {
    const vid = videoRefs.current.A;
    if (vid) vid.playbackRate = spd;
    setReplayState((p) => ({ ...p, speed: spd }));
  };

  const handleCleanReplayData = async () => {
    setReplayCleaning(true);
    try {
      const r = await fetch('http://127.0.0.1:3030/api/replay/clean', { method: 'POST' });
      const data = await r.json();
      if (data?.ok) {
        appendLog('info', `Data replay dibersihkan: ${data.deletedRows} baris replay_* dipadam (benchmark & dataset dikekalkan).`);
      }
    } catch (err) {
      appendLog('warn', `Gagal bersih data replay: ${err?.message || err}`);
    } finally {
      setReplayCleaning(false);
    }
  };

  const fmtReplayTime = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  const handleResetTracker = () => {
    remConsensusRef.current = { candidate: null, count: 0, committed: null };
    remPlayersConsensusRef.current = { candidate: null, count: 0, committed: null };
    initialPlayersRef.current = null;
    stabilityRef.current = {};
    elimCountRef.current = 0;
    adbPageStepRef.current = 0;
    adbLastScrollAtRef.current = 0;
    adbSettlingUntilRef.current = 0;
    if (killDripTimerRef.current) {
      window.clearInterval(killDripTimerRef.current);
      killDripTimerRef.current = null;
    }
    killDripRef.current.clear();
    cardTemporalBufRef.current.clear();
    betaEmaRef.current.clear();
    latestBetaOnnxRef.current = { ts: 0, map: {} };
    adbMicroAtRef.current = 0;
    slotCacheRefs.current.A.clear();
    slotCacheRefs.current.B.clear();
    slotCacheRefs.current.C.clear();
    ignCacheRef.current.clear();
    visualIdentitiesRef.current.clear();
    bootstrapGateRef.current = null;
    setBootstrapPhase('IDLE');
    setBootstrapProgress({ done: 0, total: 0 });
    resetSpectatorKillCache();
    forensicRecorderRef.current?.reset({ matchNo: activeMatchIdx + 1 });
    lastHeaderMathSigRef.current = '';
    setForensicTick((n) => n + 1);
    trackedSlotsRef.current = {};
    setTrackedSlots({});
    const clearedLog = [
      {
        id: `${Date.now()}-reset`,
        time: new Date().toLocaleTimeString('ms-MY', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        kind: 'warn',
        msg: `Tracker Match ${activeMatchIdx + 1} direset.`,
      },
    ];
    setEventLog(clearedLog);
    const updatedStore = {
      ...perMatchStoreRef.current,
      [String(activeMatchIdx)]: {
        stability: {},
        elimCount: 0,
        trackedSlots: {},
        eventLog: clearedLog,
      },
    };
    perMatchStoreRef.current = updatedStore;
    savePerMatchStore(roomIdRef.current, updatedStore);
    setMatchSlotCounts((prev) => ({ ...prev, [String(activeMatchIdx)]: 0 }));
    setSensorAlertBanner('');
  };

  const sortedTracked = useMemo(() => {
    const { rows: activeRows, hasConfiguredRoster } = getActiveSheetRows(rows);
    const activeSet = new Set(activeRows.map((r, idx) => Number(r?.slot) || idx + 1));
    return Object.values(trackedSlots)
      .filter((item) => !hasConfiguredRoster || activeSet.has(Number(item.slot)))
      .sort((a, b) => a.slot - b.slot);
  }, [trackedSlots, rows]);

  const stageStandings = useMemo(
    () => (standings ? computeStandingsSorted(standings) : []),
    [standings]
  );

  const liveMatchMvp = useMemo(() => {
    const trackedMvp = computeMatchMvpFromTracked(trackedSlots);
    const savedMatch = matches?.[activeMatchIdx];
    if (savedMatch?.mvpIgn && Number(savedMatch?.mvpKills) > (trackedMvp?.kills || 0)) {
      return { ign: savedMatch.mvpIgn, kills: Number(savedMatch.mvpKills), teamName: '' };
    }
    return trackedMvp;
  }, [trackedSlots, matches, activeMatchIdx]);

  const overallMvpList = useMemo(
    () => computeOverallPlayerMvpList(standings?.matches || matches, rows),
    [standings?.matches, matches, rows]
  );

  const pushTrackedToStandings = useCallback(
    (forceAll = false) => {
      const tracked = Object.values(trackedSlotsRef.current || {});
      if (tracked.length === 0) return;
      const { rows: activeRows, hasConfiguredRoster } = getActiveSheetRows(rowsRef.current || []);
      const rowBySlot = new Map(
        activeRows.map((r, idx) => [Number(r?.slot) || idx + 1, r])
      );
      const batch = [];
      for (const item of tracked) {
        if (hasConfiguredRoster && !rowBySlot.has(Number(item.slot))) continue;
        const sheetRow = rowBySlot.get(Number(item.slot));
        if (!sheetRow || sheetRow.locked) continue;
        const sheetKills = Number(sheetRow.kills) || 0;
        const itemKills = Math.max(0, Number(item.kills) || 0);
        const resolvedPlayers = resolveCanonicalCardPlayers(item.players || [], sheetRow?.players);
        const cleanIgns = resolvedPlayers.map((p) => p.ign).filter((s) => s.length >= 2);
        const needKill = forceAll ? itemKills !== sheetKills : itemKills > sheetKills;
        const needElim = Boolean(item.eliminated && (!sheetRow.eliminated || (!sheetRow.rank && item.elimRank)));
        const sheetAlive = Number.isFinite(Number(sheetRow.aliveCount)) ? Number(sheetRow.aliveCount) : (sheetRow.eliminated ? 0 : 4);
        const itemAlive = item.eliminated
          ? 0
          : Number.isFinite(Number(item.aliveCount))
          ? Math.max(0, Math.min(4, Number(item.aliveCount)))
          : sheetAlive;
        const needAlive = itemAlive !== sheetAlive;
        const needIgn = Boolean(!String(sheetRow.players || '').trim() && cleanIgns.length > 0);
        if (needKill || needElim || needAlive || needIgn || forceAll) {
          batch.push({
            slot: Number(item.slot),
            rowId: sheetRow.id,
            kills: Math.max(sheetKills, itemKills),
            newlyEliminated: Boolean(item.eliminated && !item.absentDns && !sheetRow.eliminated),
            eliminated: Boolean(item.eliminated),
            aliveCount: itemAlive,
            aliveMask: [0, 1, 2, 3].map((k) => k < itemAlive),
            elimRank: item.elimRank
              ? item.eliminated
                ? Math.max(2, Number(item.elimRank))
                : Number(item.elimRank)
              : Number(sheetRow.rank) || null,
            ...(needIgn ? { players: cleanIgns.join(', ') } : {}),
            playerStats: resolvedPlayers
              .filter((p) => p.ign.length >= 2)
              .map((p) => ({ ign: p.ign, kills: Number(p.kills) || 0 })),
          });
        }
      }
      if (batch.length > 0) {
        onApplyLiveCaptureUpdate?.(batch, activeMatchIdxRef.current, computeMatchMvpFromTracked(trackedSlotsRef.current));
        recordForensic({
          category: 'SYNC_OVERRIDE',
          action: 'SHEETS_SYNC_BATCH',
          reasonCode: forceAll ? 'FORCE_SYNC_ALL' : 'LIVE_SYNC_BATCH',
          priority: 'low',
          message: `Sync ${batch.length} pasukan ke Standings & OBS`,
          details: { slots: batch.map((b) => ({ slot: b.slot, kills: b.kills, elim: b.eliminated, rank: b.elimRank })) },
          captureSnapshot: false,
        });
        appendLog('info', `Sync ${batch.length} pasukan + IGN & MVP ke Standings & OBS.`);
      }
    },
    [onApplyLiveCaptureUpdate, appendLog]
  );

  const buildEffectiveResultRoster = useCallback(() => {
    const { rows: activeRows } = getActiveSheetRows(rowsRef.current || []);
    const liveTracked = trackedSlotsRef.current || {};
    const isRealIgn = (p) => p && !/^player\s*\d+$/i.test(p);
    return activeRows.map((r, idx) => {
      const slotNum = Number(r?.slot) || idx + 1;
      const sheetPlayers = String(r?.players || '')
        .split(',')
        .map((p) => p.trim())
        .filter(isRealIgn);
      const liveEntry = liveTracked[slotNum];
      const livePlayers = (liveEntry?.players || [])
        .map((p) => String(p?.ign || '').trim())
        .filter(isRealIgn);
      const isFreshLive = liveEntry?.source === 'A' || liveEntry?.source === 'B' || liveEntry?.source === 'C';
      let players = sheetPlayers.length > 0 ? sheetPlayers : livePlayers;
      if (isFreshLive && livePlayers.length >= 2) {
        if (sheetPlayers.length === 0) {
          players = livePlayers;
        } else {
          const overlap = livePlayers.some((lp) =>
            sheetPlayers.some((sp) => ignSimilarity(lp, sp) >= 0.46)
          );
          if (!overlap) {
            // Cross-Slot Sheet Steal Guard: only override stale Sheet IGNs if livePlayers doesn't belong to ANOTHER slot in Sheets
            const belongsToOtherSheetSlot = activeRows.some((other, otherIdx) => {
              const otherSlot = Number(other?.slot) || otherIdx + 1;
              if (otherSlot === slotNum) return false;
              const otherIgns = String(other?.players || '')
                .split(',')
                .map((p) => p.trim())
                .filter(isRealIgn);
              if (otherIgns.length < 2) return false;
              const hits = livePlayers.filter((lp) => otherIgns.some((op) => ignSimilarity(lp, op) >= 0.55)).length;
              return hits >= 2;
            });
            players = belongsToOtherSheetSlot ? sheetPlayers : livePlayers;
          } else {
            const extraLive = livePlayers.filter(
              (lp) => !sheetPlayers.some((sp) => ignSimilarity(lp, sp) >= 0.46)
            );
            players = extraLive.length > 0 ? [...sheetPlayers, ...extraLive] : sheetPlayers;
          }
        }
      }
      return {
        slot: slotNum,
        teamName: String(r?.teamName || liveEntry?.teamName || '').toUpperCase(),
        teamTag: String(r?.teamTag || '').toUpperCase(),
        logoUrl: String(r?.logoUrl || ''),
        players,
      };
    });
  }, []);

  const commitFinalMatchResults = useCallback(
    (scanOut, matchTargetIdx, { labelPrefix = 'FINAL RESULT', stopAfter = false } = {}) => {
      const nextTracked = { ...(trackedSlotsRef.current || {}) };
      const nextStability = { ...(stabilityRef.current || {}) };
      const claimedRanks = new Map();
      const suspectDrops = [];
      let matchedCount = 0;
      for (const res of scanOut.results || []) {
        if (!res.slot) continue;
        matchedCount += 1;
        const slotNum = Number(res.slot);
        const rankNum = Number(res.rank) || null;
        const prevEngKills = Number(nextStability[slotNum]?.kills ?? nextTracked[slotNum]?.kills) || 0;
        const newKills = Number(res.totalKills) || 0;
        if (prevEngKills >= 4 && newKills <= 1 && prevEngKills - newKills >= 3) {
          suspectDrops.push(`#${String(slotNum).padStart(2, '0')} (${prevEngKills}→${newKills}K)`);
        }
        if (rankNum) claimedRanks.set(rankNum, slotNum);
        nextTracked[slotNum] = {
          ...(nextTracked[slotNum] || {}),
          slot: slotNum,
          teamName:
            res.teamName || nextTracked[slotNum]?.teamName || `SLOT #${String(slotNum).padStart(2, '0')}`,
          players: res.players || nextTracked[slotNum]?.players || [],
          source: nextTracked[slotNum]?.source || 'OCR',
          kills: res.totalKills,
          eliminated: res.rank > 1,
          ...(res.rank > 1 ? { aliveCount: 0, aliveMask: [false, false, false, false] } : {}),
          elimRank: rankNum,
          matchedSheet: true,
        };
        nextStability[slotNum] = {
          ...(nextStability[slotNum] || {}),
          kills: res.totalKills,
          eliminated: res.rank > 1,
          ...(res.rank > 1 ? { confirmedAliveCount: 0 } : {}),
          elimRank: rankNum,
          pendingKills: null,
          pendingKillsCount: 0,
          pendingLowerKills: null,
          pendingLowerKillsCount: 0,
          pendingElimFrames: 0,
        };
      }
      // Unique Rank Guard: clear stale duplicate ranks on unmatched slots so 1 rank = 1 team strictly
      for (const [k, item] of Object.entries(nextTracked)) {
        const sn = Number(k);
        const er = Number(item?.elimRank) || null;
        if (er && claimedRanks.has(er) && claimedRanks.get(er) !== sn) {
          nextTracked[sn] = { ...item, elimRank: null };
          if (nextStability[sn]) {
            nextStability[sn] = { ...nextStability[sn], elimRank: null };
          }
        }
      }
      stabilityRef.current = nextStability;
      trackedSlotsRef.current = nextTracked;
      setTrackedSlots(nextTracked);
      const updatedStore = {
        ...perMatchStoreRef.current,
        [String(matchTargetIdx)]: {
          stability: nextStability,
          elimCount: elimCountRef.current,
          trackedSlots: nextTracked,
          eventLog: eventLogRef.current.slice(0, 35),
        },
      };
      perMatchStoreRef.current = updatedStore;
      savePerMatchStore(roomIdRef.current, updatedStore);
      onApplyMatchResultsToSheets?.(matchTargetIdx, scanOut);

      const totalFound = (scanOut.results || []).length;
      const mvpLabel = scanOut.mvp ? ` • MVP: ${scanOut.mvp.ign} (${scanOut.mvp.kills}K)` : '';
      recordForensic({
        category: 'POST_MATCH_RESULT',
        action: 'RESULT_COMMIT',
        reasonCode: suspectDrops.length > 0 ? 'RESULT_KILL_DROP_WARN' : 'RESULT_COMMITTED',
        priority: suspectDrops.length > 0 || matchedCount < totalFound ? 'high' : 'normal',
        source: resultTargetSrc || 'A',
        message: `${labelPrefix} MATCH ${matchTargetIdx + 1}: ${matchedCount}/${totalFound} Rank disahkan${mvpLabel}`,
        details: {
          matchNo: matchTargetIdx + 1,
          labelPrefix,
          matchedCount,
          totalFound,
          suspectDrops,
          mvp: scanOut.mvp || null,
          results: (scanOut.results || []).map((r) => ({
            rank: r.rank,
            slot: r.slot || null,
            teamName: r.teamName || '',
            totalKills: Number(r.totalKills) || 0,
            players: (r.players || []).map((p) => ({ ign: p.ign, kills: Number(p.kills) || 0 })),
          })),
        },
        cooldownMs: 0,
        captureSnapshot: false,
      });
      appendLog(
        matchedCount > 0 ? 'elim' : 'warn',
        `${labelPrefix} MATCH ${matchTargetIdx + 1}: ${matchedCount}/${totalFound} Rank disahkan & disync ke Sheets${mvpLabel}`
      );
      if (suspectDrops.length > 0) {
        const warnMsg = `AMARAN OCR RESULT: kill turun mendadak (${suspectDrops.join(', ')}) — semak screenshot sebelum guna untuk poster!`;
        setSensorAlertBanner(warnMsg);
        appendLog('warn', warnMsg);
      } else if (Array.isArray(scanOut.unmatchedTeams) && scanOut.unmatchedTeams.length > 0) {
        const missingList = scanOut.unmatchedTeams
          .map((t) => `#${String(t.slot).padStart(2, '0')} ${t.teamName || ''}`.trim())
          .join(', ');
        const warnMsg = `AMARAN OCR RESULT: ${scanOut.unmatchedTeams.length} pasukan tercicir (${missingList}) — semak screenshot sebelum guna untuk poster!`;
        setSensorAlertBanner(warnMsg);
        appendLog('warn', warnMsg);
      } else if (matchedCount < totalFound) {
        setSensorAlertBanner(
          `${matchedCount}/${totalFound} pasukan dipadankan dari Result Akhir. Semak IGN di Sheets/OCR Scanner untuk baki slot yang belum penuh.`
        );
      }
      if (audioAlerts && matchedCount > 0) playSensorTone('elim');
      if (stopAfter) setIsRunning(false);
    },
    [onApplyMatchResultsToSheets, appendLog, audioAlerts]
  );

  const runPostMatchFullResultSweep = useCallback(
    async (autoTriggered = false, preferredSrcKey = null) => {
      if (postResultSweepRef.current.active) return false;
      const pickOrder = [preferredSrcKey || resultTargetSrc, 'B', 'A', 'C'].filter(Boolean);
      const targetSrcKey =
        pickOrder.find((k) => streamsRef.current[k] && videoRefs.current[k]?.videoWidth) ||
        preferredSrcKey ||
        resultTargetSrc ||
        'B';
      const video = videoRefs.current[targetSrcKey];
      const stream = streamsRef.current[targetSrcKey];
      if (!video || !stream || video.readyState < 2 || !video.videoWidth) {
        const msg = `Sambung tingkap emulator (Sumber ${targetSrcKey}) dahulu untuk imbas Result 1–22.`;
        setSensorAlertBanner(msg);
        appendLog('warn', msg);
        return false;
      }
      const adb = adbConfigRef.current;
      const allowTripleResultAdb = captureModeRef.current === 'triple';
      if ((!allowTripleResultAdb && !adb.enabled) || !adb.bridgeOnline || !adb.serial) {
        const msg = `ADB belum bersambung — pilih peranti ADB (Sumber ${targetSrcKey}) dan sambung dahulu.`;
        setSensorAlertBanner(msg);
        appendLog('warn', msg);
        return false;
      }

      const matchTargetIdx = activeMatchIdxRef.current;
      postResultSweepRef.current = { active: true, cancel: false };
      setIsSweepingResult(true);
      setSensorAlertBanner('');
      setFinalizingResultMsg(`Menyedia imbasan Result 1–22 di Sumber ${targetSrcKey} (ADB)…`);
      appendLog('info', `Memulakan imbasan Result Akhir 1–22 pada Sumber ${targetSrcKey} via ADB (${adb.serial})…`);

      const captureFrame = () => {
        let wCanvas = workCanvasRefs.current[targetSrcKey];
        if (!wCanvas) {
          wCanvas = document.createElement('canvas');
          workCanvasRefs.current[targetSrcKey] = wCanvas;
        }
        const scale = video.videoWidth > 1920 ? 1920 / video.videoWidth : 1;
        wCanvas.width = Math.round(video.videoWidth * scale);
        wCanvas.height = Math.round(video.videoHeight * scale);
        const wCtx = wCanvas.getContext('2d', { willReadFrequently: true });
        wCtx.drawImage(video, 0, 0, wCanvas.width, wCanvas.height);
        return { canvas: wCanvas, ctx: wCtx };
      };

      const mergeBlocks = (targetMap, list) => {
        let added = 0;
        for (const cand of list || []) {
          if (!cand || !cand.rank || cand.rank < 1 || cand.rank > 25) continue;
          // Cross-Rank Duplicate Team Guard: never store a half-sliced/shifted team under two different ranks
          const candNames = (cand.players || [])
            .map((p) => String(p?.ign || '').trim().toLowerCase())
            .filter((s) => s.length >= 4);
          let dupOfOtherRank = false;
          if (candNames.length >= 2) {
            for (const [existingRank, existingBlk] of targetMap.entries()) {
              if (existingRank === cand.rank) continue;
              const exNames = (existingBlk?.players || [])
                .map((p) => String(p?.ign || '').trim().toLowerCase())
                .filter((s) => s.length >= 4);
              let shared = 0;
              for (const cn of candNames) {
                if (exNames.includes(cn)) shared += 1;
              }
              if (shared >= 2) {
                dupOfOtherRank = true;
                break;
              }
            }
          }
          if (dupOfOtherRank) continue;
          const prev = targetMap.get(cand.rank);
          if (!prev) {
            targetMap.set(cand.rank, cand);
            added += 1;
          } else if (
            cand.players.length > prev.players.length ||
            (cand.players.length === prev.players.length && cand.totalKills > prev.totalKills)
          ) {
            targetMap.set(cand.rank, cand);
          }
        }
        return added;
      };

      const drawSweepOverlay = (geo, wwcdBlk, secondBlk, rightBlocks = [], rightOverlayMeta = []) => {
        const oCanvas = overlayRefs.current[targetSrcKey];
        const wCanvas = workCanvasRefs.current[targetSrcKey];
        if (!oCanvas || !wCanvas || !geo) return;
        oCanvas.width = wCanvas.width;
        oCanvas.height = wCanvas.height;
        drawCalibrationOverlay(oCanvas, cropsRef.current[targetSrcKey], {
          isPostMatchResult: true,
          postGeo: geo,
          postMatch: {
            wwcd: wwcdBlk ? { totalKills: wwcdBlk.totalKills } : null,
            second: secondBlk ? { totalKills: secondBlk.totalKills } : null,
            rightBlocks,
            rightOverlayMeta,
          },
        });
      };

      const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

      // Multi-frame majority vote accumulator for pinned #1 WWCD & #2 2ND (read on every single scroll frame!)
      const topTwoVotes = { 1: new Map(), 2: new Map() };
      const voteTopTwo = (blk) => {
        if (!blk || (blk.rank !== 1 && blk.rank !== 2) || !blk.players?.length) return blk;
        const sig = `${blk.totalKills}|${blk.players.map((p) => p.kills).join(',')}`;
        const bucket = topTwoVotes[blk.rank];
        const prev = bucket.get(sig) || { count: 0, blk };
        prev.count += 1;
        if (blk.players.length >= (prev.blk.players?.length || 0)) prev.blk = blk;
        bucket.set(sig, prev);
        let best = prev;
        for (const entry of bucket.values()) {
          if (entry.count > best.count) best = entry;
        }
        return best.blk;
      };

      const reliableSwipe = async (opts) => {
        let res = await sendAdbScrollSwipe(opts);
        if (!res?.ok && !postResultSweepRef.current.cancel) {
          await sleep(450);
          res = await sendAdbScrollSwipe(opts);
        }
        return res;
      };

      const waitSettledFrame = async (initialWaitMs = 380) => {
        await sleep(initialWaitMs);
        let prevFrame = captureFrame();
        let prevGeo = detectPostMatchResultScreen(prevFrame.ctx, prevFrame.canvas.width, prevFrame.canvas.height);
        let prevSig = prevGeo ? computePostMatchRightSignature(prevFrame.ctx, prevGeo) : null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          await sleep(attempt === 0 ? 160 : 220);
          const nextFrame = captureFrame();
          const nextGeo =
            detectPostMatchResultScreen(nextFrame.ctx, nextFrame.canvas.width, nextFrame.canvas.height) || prevGeo;
          const nextSig = nextGeo ? computePostMatchRightSignature(nextFrame.ctx, nextGeo) : prevSig;
          const diff = prevSig && nextSig ? diffPostMatchSignatures(prevSig, nextSig) : 0;
          prevFrame = nextFrame;
          prevGeo = nextGeo;
          prevSig = nextSig;
          if (diff <= 1.8) break;
        }
        return { frame: prevFrame, geo: prevGeo, sig: prevSig };
      };

      try {
        const effectiveRoster = buildEffectiveResultRoster();
        const playingRoster = effectiveRoster.filter((t) => {
          const st = stabilityRef.current?.[Number(t.slot)];
          return !st?.absentDns;
        });
        const expectedTeams = playingRoster.filter(
          (t) =>
            (t.players && t.players.length > 0) ||
            t.teamTag ||
            (t.teamName && !/^(TEAM|SQUAD|SLOT)\s*\d*$/i.test(t.teamName))
        ).length;
        // Real lobby player ceiling from IGN count (handles 3-man squads & absent DNS slots strictly!)
        const expectedTotalPlayers = playingRoster.reduce(
          (sum, t) => sum + (Array.isArray(t.players) ? t.players.filter(Boolean).length : 0),
          0
        );

        const first = captureFrame();
        const geo = detectPostMatchResultScreen(first.ctx, first.canvas.width, first.canvas.height);
        if (!geo) {
          const msg = 'Skrin Result Akhir PUBG (#1/#2 & kolum kanan emas) tidak dikesan — pastikan GameLoop berada di page Result.';
          setSensorAlertBanner(msg);
          appendLog('warn', msg);
          return false;
        }

        const workerPool = await ensureWorker();
        const blocksByRank = new Map();
        let wwcdBlk = null;
        let secondBlk = null;

        const absorbPage = (page, activeGeo, sourceCanvas = null, sourceKey = targetSrcKey) => {
          for (const b of page.blocks || []) {
            if (b?.rank === 1) {
              wwcdBlk = voteTopTwo(b);
              blocksByRank.set(1, wwcdBlk);
            } else if (b?.rank === 2) {
              secondBlk = voteTopTwo(b);
              blocksByRank.set(2, secondBlk);
            }
          }
          const added = mergeBlocks(blocksByRank, page.rightBlocks);
          drawSweepOverlay(activeGeo, wwcdBlk, secondBlk, page.rightBlocks, page.rightOverlayMeta);
          setFinalizingResultMsg(
            `Imbas Result (${blocksByRank.size}${expectedTeams >= 2 ? `/${expectedTeams}` : ''} rank)…`
          );
          if (added > 0 || blocksByRank.size === 0) {
            recordForensic({
              category: 'POST_MATCH_RESULT',
              action: 'RESULT_PAGE_SCAN',
              reasonCode: added > 0 ? 'RESULT_RANKS_ADDED' : 'RESULT_PAGE_EMPTY',
              priority: added > 0 ? 'normal' : 'high',
              source: sourceKey,
              canvas: sourceCanvas,
              message: `Result Hitam Kuning [${sourceKey}]: +${added} rank (jumlah ${blocksByRank.size}${expectedTeams >= 2 ? `/${expectedTeams}` : ''})`,
              details: {
                added,
                totalCollected: blocksByRank.size,
                expectedTeams,
                geo: activeGeo
                  ? {
                      leftPanelX: activeGeo.leftPanelX,
                      leftPanelW: activeGeo.leftPanelW,
                      leftTop: activeGeo.leftTop,
                      leftCardH: activeGeo.leftCardH,
                      rightPanelX: activeGeo.rightPanelX,
                      rightPanelW: activeGeo.rightPanelW,
                      expectedCardH: activeGeo.expectedCardH,
                    }
                  : null,
                blocks: (page.blocks?.length ? page.blocks : page.rightBlocks || []).map((b) => ({
                  rank: b?.rank || 0,
                  totalKills: Number(b?.totalKills) || 0,
                  players: (b?.players || []).map((p) => ({ ign: p.ign, kills: Number(p.kills) || 0 })),
                })),
              },
              cooldownMs: 0,
              captureSnapshot: Boolean(sourceCanvas),
            });
          }
          return added;
        };

        // Step -1 (Instant zero-scroll bonus): read any OTHER active screen already showing Result Hitam Kuning (e.g. Sumber C showing #18-#20!)
        for (const extraKey of ['A', 'C']) {
          if (extraKey === targetSrcKey || !streamsRef.current[extraKey] || !videoRefs.current[extraKey]?.videoWidth) continue;
          const ev = videoRefs.current[extraKey];
          let ec = workCanvasRefs.current[extraKey];
          if (!ec) {
            ec = document.createElement('canvas');
            workCanvasRefs.current[extraKey] = ec;
          }
          const es = ev.videoWidth > 1920 ? 1920 / ev.videoWidth : 1;
          ec.width = Math.round(ev.videoWidth * es);
          ec.height = Math.round(ev.videoHeight * es);
          const ectx = ec.getContext('2d', { willReadFrequently: true });
          ectx.drawImage(ev, 0, 0, ec.width, ec.height);
          const eGeo = detectPostMatchResultScreen(ectx, ec.width, ec.height);
          if (eGeo) {
            const ep = await extractPostMatchPageBlocksFromCanvas(ec, ectx, workerPool, eGeo, {
              includeTopTwo: true,
              includeRight: true,
              skipClipped: false,
            });
            const got = absorbPage(ep, eGeo, ec, extraKey);
            if (got > 0) {
              appendLog('info', `Pre-seed ${got} rank daripada Sumber ${extraKey} (tanpa scroll).`);
            }
          }
        }

        // Step 0: Anchor cleanly at TOP (#3) so Pass 1 always sweeps 1 -> N without starting halfway
        let lastSig = computePostMatchRightSignature(first.ctx, geo);
        for (let up = 0; up < 5; up += 1) {
          if (postResultSweepRef.current.cancel) break;
          setFinalizingResultMsg(`Kembali ke atas senarai (#3)…`);
          const upRes = await reliableSwipe({
            serial: adb.serial,
            direction: 'up',
            durationMs: 300,
            xPct: 72,
            lowPct: 78,
            highPct: 24,
          });
          if (!upRes.ok) break;
          const settled = await waitSettledFrame(360);
          if (settled.sig && lastSig && diffPostMatchSignatures(lastSig, settled.sig) < 1.8) break;
          lastSig = settled.sig || lastSig;
        }

        // Capture top page (#1 WWCD, #2 2ND & first unclipped right cards)
        const topStart = captureFrame();
        const topGeo = detectPostMatchResultScreen(topStart.ctx, topStart.canvas.width, topStart.canvas.height) || geo;
        const p0 = await extractPostMatchPageBlocksFromCanvas(topStart.canvas, topStart.ctx, workerPool, topGeo, {
          includeTopTwo: true,
          includeRight: true,
          skipClipped: true,
        });
        absorbPage(p0, topGeo, topStart.canvas, targetSrcKey);
        lastSig = computePostMatchRightSignature(topStart.ctx, topGeo);

        // Step 1: Pass 1 (1 -> N) using ~2.0-card overlap steps (36% drag, 1 full card overlap!)
        // Skip re-OCRing pinned #1/#2 after step 2 to cut OCR time by ~40%.
        const MAX_SWIPES = 14;
        for (let step = 1; step <= MAX_SWIPES; step += 1) {
          if (postResultSweepRef.current.cancel) {
            appendLog('info', 'Imbasan Result 1–22 dibatalkan oleh pengguna.');
            break;
          }
          if (expectedTeams >= 2 && auditResultCompleteness(blocksByRank, expectedTeams, expectedTotalPlayers).complete) break;

          setFinalizingResultMsg(
            `Pass 1 (1→N) • Scroll ${step}/${MAX_SWIPES} • ${blocksByRank.size}${expectedTeams >= 2 ? `/${expectedTeams}` : ''} rank…`
          );
          const swipeRes = await reliableSwipe({
            serial: adb.serial,
            direction: 'down',
            durationMs: 480,
            xPct: 72,
            lowPct: 74,
            highPct: 38,
          });
          if (!swipeRes.ok) {
            appendLog('error', `ADB scroll Result gagal pada langkah #${step}: ${swipeRes.error || 'Terputus'}`);
            break;
          }

          const settled = await waitSettledFrame(380);
          const activeGeo = settled.geo || geo;
          if (settled.sig && lastSig && diffPostMatchSignatures(lastSig, settled.sig) < 1.8) {
            // Read bottom edge once with skipClipped: false in case last rank sits slightly short above footer
            const tailPage = await extractPostMatchPageBlocksFromCanvas(
              settled.frame.canvas,
              settled.frame.ctx,
              workerPool,
              activeGeo,
              { includeTopTwo: false, includeRight: true, skipClipped: false }
            );
            absorbPage(tailPage, activeGeo, settled.frame.canvas, targetSrcKey);
            appendLog('info', `Pass 1 tamat di hujung bawah selepas ${step} scroll.`);
            break;
          }
          lastSig = settled.sig || lastSig;

          const page = await extractPostMatchPageBlocksFromCanvas(
            settled.frame.canvas,
            settled.frame.ctx,
            workerPool,
            activeGeo,
            { includeTopTwo: step <= 2 || !wwcdBlk || !secondBlk, includeRight: true, skipClipped: true }
          );
          absorbPage(page, activeGeo, settled.frame.canvas, targetSrcKey);
        }

        // Step 2: Completeness Audit + Pass 2 (N -> 1 reverse overlap verification)
        let audit = auditResultCompleteness(blocksByRank, expectedTeams, expectedTotalPlayers);
        if (
          !postResultSweepRef.current.cancel &&
          (audit.missingRanks.length > 0 || audit.incompleteRanks.length > 0)
        ) {
          const needList = Array.from(new Set([...audit.missingRanks, ...audit.incompleteRanks])).sort((a, b) => a - b);
          appendLog(
            'warn',
            `Semakan tidak lengkap (${needList.map((r) => `#${r}`).join(', ')}) — memulakan Pass 2 (N→1) via ADB…`
          );
          const MAX_PASS2 = 12;
          for (let back = 1; back <= MAX_PASS2; back += 1) {
            if (postResultSweepRef.current.cancel) break;
            audit = auditResultCompleteness(blocksByRank, expectedTeams, expectedTotalPlayers);
            if (audit.missingRanks.length === 0 && audit.incompleteRanks.length === 0) break;

            setFinalizingResultMsg(
              `Pass 2 (N→1) • Cari ${audit.missingRanks.concat(audit.incompleteRanks).slice(0, 4).map((r) => `#${r}`).join(',')}…`
            );
            const upRes = await reliableSwipe({
              serial: adb.serial,
              direction: 'up',
              durationMs: 480,
              xPct: 72,
              lowPct: 72,
              highPct: 42,
            });
            if (!upRes.ok) break;
            const settled = await waitSettledFrame(380);
            const activeGeo = settled.geo || geo;
            if (settled.sig && lastSig && diffPostMatchSignatures(lastSig, settled.sig) < 1.8) {
              appendLog('info', `Pass 2 sampai semula di hujung atas selepas ${back} scroll.`);
              break;
            }
            lastSig = settled.sig || lastSig;
            const page = await extractPostMatchPageBlocksFromCanvas(
              settled.frame.canvas,
              settled.frame.ctx,
              workerPool,
              activeGeo,
              { includeTopTwo: !wwcdBlk || !secondBlk, includeRight: true, skipClipped: true }
            );
            absorbPage(page, activeGeo, settled.frame.canvas, targetSrcKey);
          }
        }

        // Step 3: Pass 3 — Ultra-fine targeted micro-scroll seek (11% step, ~0.55 card/step)
        // when ANY rank is STILL missing (e.g. #17 cut off between bigger steps)
        audit = auditResultCompleteness(blocksByRank, expectedTeams, expectedTotalPlayers);
        if (!postResultSweepRef.current.cancel && audit.missingRanks.length > 0) {
          const avgMissing =
            audit.missingRanks.reduce((acc, v) => acc + v, 0) / audit.missingRanks.length;
          const seekDir = avgMissing >= Math.max(4, expectedTeams / 2) ? 'down' : 'up';
          const anchorDir = seekDir === 'down' ? 'up' : 'down';
          appendLog(
            'warn',
            `Pass 3 Micro-Seek (${seekDir === 'down' ? '1→N' : 'N→1'}) via ADB untuk cari baki: ${audit.missingRanks.map((r) => `#${r}`).join(', ')}…`
          );
          // Re-anchor cleanly at the closer edge before micro-stepping
          for (let a = 0; a < 5; a += 1) {
            if (postResultSweepRef.current.cancel) break;
            const aRes = await reliableSwipe({
              serial: adb.serial,
              direction: anchorDir,
              durationMs: 360,
              xPct: 72,
              lowPct: 78,
              highPct: 24,
            });
            if (!aRes.ok) break;
            const st = await waitSettledFrame(520);
            if (st.sig && lastSig && diffPostMatchSignatures(lastSig, st.sig) < 1.8) break;
            lastSig = st.sig || lastSig;
          }
          const MAX_MICRO = 28;
          for (let m = 1; m <= MAX_MICRO; m += 1) {
            if (postResultSweepRef.current.cancel) break;
            audit = auditResultCompleteness(blocksByRank, expectedTeams, expectedTotalPlayers);
            if (audit.missingRanks.length === 0) break;

            setFinalizingResultMsg(
              `Pass 3 Micro-Seek ${m}/${MAX_MICRO} • Cari ${audit.missingRanks.slice(0, 4).map((r) => `#${r}`).join(',')}…`
            );
            const mRes = await reliableSwipe({
              serial: adb.serial,
              direction: seekDir,
              durationMs: 850,
              xPct: 72,
              lowPct: 61,
              highPct: 50,
            });
            if (!mRes.ok) break;
            const settled = await waitSettledFrame(640);
            const activeGeo = settled.geo || geo;
            const hitWall = settled.sig && lastSig && diffPostMatchSignatures(lastSig, settled.sig) < 1.6;
            lastSig = settled.sig || lastSig;
            const page = await extractPostMatchPageBlocksFromCanvas(
              settled.frame.canvas,
              settled.frame.ctx,
              workerPool,
              activeGeo,
              { includeTopTwo: true, includeRight: true, skipClipped: !hitWall }
            );
            absorbPage(page, activeGeo, settled.frame.canvas, targetSrcKey);
            if (hitWall) {
              appendLog('info', `Pass 3 Micro-Seek tamat di hujung selepas ${m} langkah halus.`);
              break;
            }
          }
        }

        if (blocksByRank.size === 0) {
          appendLog('warn', 'Tiada rank berjaya dibaca daripada page Result.');
          return false;
        }

        const finalAudit = auditResultCompleteness(blocksByRank, expectedTeams, expectedTotalPlayers);
        if (!finalAudit.conservationOk && !rondoRecallModeRef.current) {
          const msg = `Amaran Matematik PUBG: Jumlah kill dikesan (${finalAudit.totalKills}) melebihi siling pemain sebenar (${finalAudit.maxPossibleKills} daripada ${finalAudit.initialPlayers} IGN) — semak semula kad bacaan tinggi.`;
          setSensorAlertBanner(msg);
          appendLog('warn', msg);
        } else if (finalAudit.missingRanks.length > 0) {
          appendLog(
            'warn',
            `Baki rank belum penuh selepas 3 pusingan (1→N, N→1 & Micro-Seek): ${finalAudit.missingRanks.map((r) => `#${r}`).join(', ')}`
          );
        } else {
          appendLog(
            'info',
            `Semakan Matematik OK: ${blocksByRank.size}/${finalAudit.checkUpTo} rank lengkap • Jumlah ${finalAudit.totalKills}/${finalAudit.maxPossibleKills} kill (${finalAudit.initialPlayers} IGN).`
          );
        }

        const scanOut = finalizeMatchResultBlocks(blocksByRank, effectiveRoster);
        commitFinalMatchResults(scanOut, matchTargetIdx, {
          labelPrefix: 'AUTO RESULT 1–22 (ADB 2-HALA)',
          stopAfter: autoTriggered,
        });
        return true;
      } catch (err) {
        const msg = `Gagal imbas Result 1–22: ${err?.message || 'Ralat tidak diketahui'}`;
        setSensorAlertBanner(msg);
        appendLog('error', msg);
        return false;
      } finally {
        postResultSweepRef.current = { active: false, cancel: false };
        setIsSweepingResult(false);
        setFinalizingResultMsg('');
      }
    },
    [buildEffectiveResultRoster, ensureWorker, commitFinalMatchResults, appendLog, resultTargetSrc]
  );

  // Manual Screen Result OCR (zero ADB): snap the currently visible Black-Yellow Result page on chosen screen A/B/C
  // using the exact same high-accuracy pubgOcrEngine.js pipeline as OCR Scanner (Upload Akhir), accumulating ranks across scrolls.
  const handleSnapResultFromScreen = useCallback(async () => {
    if (isSnappingResult || isSweepingResult) return;
    const srcKey =
      streamsRef.current[resultTargetSrc] && videoRefs.current[resultTargetSrc]?.videoWidth
        ? resultTargetSrc
        : ['A', 'B', 'C'].find((k) => streamsRef.current[k] && videoRefs.current[k]?.videoWidth);
    if (!srcKey) {
      const msg = `Sumber ${resultTargetSrc} belum disambung — sambung skrin yang memaparkan Result Hitam Kuning dahulu.`;
      setSensorAlertBanner(msg);
      appendLog('warn', msg);
      return;
    }
    const video = videoRefs.current[srcKey];
    if (!video || video.readyState < 2 || !video.videoWidth) {
      const msg = `Video Sumber ${srcKey} belum sedia — pastikan tetingkap tidak diminimumkan.`;
      setSensorAlertBanner(msg);
      appendLog('warn', msg);
      return;
    }

    const matchTargetIdx = activeMatchIdxRef.current;
    if (manualResultBlocksRef.current.matchIdx !== matchTargetIdx) {
      manualResultBlocksRef.current = { matchIdx: matchTargetIdx, map: new Map() };
      setManualResultRankCount(0);
    }

    setIsSnappingResult(true);
    setSensorAlertBanner('');
    setFinalizingResultMsg(`Imbas OCR Result Sumber ${srcKey}…`);
    try {
      const canvas = document.createElement('canvas');
      // Match OCR Scanner (1080p) clarity so thin digits & gold right cards read identically to uploaded screenshots
      const scale = video.videoHeight > 1080 ? 1080 / video.videoHeight : 1;
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const geo = detectPostMatchResultScreen(ctx, canvas.width, canvas.height);
      if (!geo) {
        const msg = `Skrin Result Hitam Kuning (#1/#2 & kolum emas) tidak dikesan di Sumber ${srcKey}. Pilih skrin yang betul (A/B/C).`;
        setSensorAlertBanner(msg);
        appendLog('warn', msg);
        return;
      }

      const workerPool = await ensureWorker();
      const blocksMap = manualResultBlocksRef.current.map;
      const page = await extractPostMatchPageBlocksFromCanvas(canvas, ctx, workerPool, geo, {
        includeTopTwo: !blocksMap.has(1) || !blocksMap.has(2),
        includeRight: true,
        skipClipped: false,
      });

      const grabbedRanks = [];
      for (const cand of [...(page.blocks || []), ...(page.rightBlocks || [])]) {
        if (!cand || !cand.rank || cand.rank < 1 || cand.rank > 25) continue;
        const prev = blocksMap.get(cand.rank);
        if (
          !prev ||
          (cand.players?.length || 0) > (prev.players?.length || 0) ||
          ((cand.players?.length || 0) === (prev.players?.length || 0) && (cand.totalKills || 0) > (prev.totalKills || 0))
        ) {
          blocksMap.set(cand.rank, cand);
        }
        if (!grabbedRanks.includes(cand.rank)) grabbedRanks.push(cand.rank);
      }
      grabbedRanks.sort((a, b) => a - b);
      setManualResultRankCount(blocksMap.size);

      const oCanvas = overlayRefs.current[srcKey];
      if (oCanvas) {
        oCanvas.width = canvas.width;
        oCanvas.height = canvas.height;
        const b1 = blocksMap.get(1);
        const b2 = blocksMap.get(2);
        drawCalibrationOverlay(oCanvas, cropsRef.current[srcKey], {
          isPostMatchResult: true,
          postGeo: geo,
          postMatch: {
            wwcd: b1 ? { totalKills: b1.totalKills } : null,
            second: b2 ? { totalKills: b2.totalKills } : null,
            rightBlocks: page.rightBlocks,
            rightOverlayMeta: page.rightOverlayMeta,
          },
        });
      }

      if (grabbedRanks.length === 0) {
        appendLog('warn', `OCR Skrin ${srcKey}: tiada rank jelas ditemui pada paparan ini — cuba laraskan scroll sedikit.`);
      } else {
        appendLog(
          'info',
          `OCR Skrin ${srcKey}: berjaya baca ${grabbedRanks.map((r) => `#${r}`).join(', ')} (terkumpul ${blocksMap.size} rank — scroll & klik lagi, atau tekan Simpan).`
        );
      }
    } catch (err) {
      const msg = `Gagal OCR Skrin ${srcKey}: ${err?.message || 'Ralat tidak diketahui'}`;
      setSensorAlertBanner(msg);
      appendLog('error', msg);
    } finally {
      setIsSnappingResult(false);
      setFinalizingResultMsg('');
    }
  }, [isSnappingResult, isSweepingResult, resultTargetSrc, ensureWorker, appendLog]);

  const handleCommitManualResultSnaps = useCallback(() => {
    const blocksMap = manualResultBlocksRef.current.map;
    if (!blocksMap || blocksMap.size === 0) return;
    const matchTargetIdx = activeMatchIdxRef.current;
    const effectiveRoster = buildEffectiveResultRoster();
    const scanOut = finalizeMatchResultBlocks(blocksMap, effectiveRoster);
    commitFinalMatchResults(scanOut, matchTargetIdx, {
      labelPrefix: `OCR SKRIN ${resultTargetSrc} (${blocksMap.size} RANK)`,
      stopAfter: false,
    });
    manualResultBlocksRef.current = { matchIdx: matchTargetIdx, map: new Map() };
    setManualResultRankCount(0);
  }, [buildEffectiveResultRoster, commitFinalMatchResults, resultTargetSrc]);

  const handleClearManualResultSnaps = useCallback(() => {
    manualResultBlocksRef.current = { matchIdx: activeMatchIdxRef.current, map: new Map() };
    setManualResultRankCount(0);
    appendLog('info', 'Tangkapan OCR Skrin Result dikosongkan.');
  }, [appendLog]);

  useEffect(() => {
    runPostMatchFullResultSweepRef.current = runPostMatchFullResultSweep;
  }, [runPostMatchFullResultSweep]);

  const processFinalResultFiles = async (files) => {
    if (!files || files.length === 0) return;
    const matchTargetIdx = activeMatchIdxRef.current;
    setSensorAlertBanner('');
    setFinalizingResultMsg(`Mengimbas Result Akhir Match ${matchTargetIdx + 1} (${files.length} gambar)…`);
    try {
      const effectiveRoster = buildEffectiveResultRoster();
      const scanOut = await extractMatchResultsFromFiles(files, effectiveRoster, (p) => {
        if (p?.label) setFinalizingResultMsg(p.label);
      });
      commitFinalMatchResults(scanOut, matchTargetIdx, { labelPrefix: 'FINAL RESULT' });
    } catch (err) {
      const msg = `Gagal imbas Result Akhir: ${err?.message || 'Ralat tidak diketahui'}`;
      setSensorAlertBanner(msg);
      appendLog('error', msg);
    } finally {
      setFinalizingResultMsg('');
    }
  };

  const handleUploadFinalResultScreenshots = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await processFinalResultFiles(files);
  };

  const handleDropFinalResultScreenshots = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setResultDropActive(false);
    if (finalizingResultMsg) return;
    const { files, error } = await extractImagesFromDropEvent(e.dataTransfer);
    if (error && files.length === 0) {
      setSensorAlertBanner(error);
      appendLog('warn', error);
      return;
    }
    await processFinalResultFiles(files);
  };

  const buildForensicDebugPayload = useCallback(() => {
    const { rows: activeRows } = getActiveSheetRows(rowsRef.current || []);
    const activeMatchObj = matches?.[activeMatchIdx] || null;
    const sheetVsEngine = activeRows.map((r, idx) => {
      const slot = Number(r?.slot) || idx + 1;
      const t = trackedSlots?.[slot] || null;
      const sk = Number(r?.kills) || 0;
      const ek = t ? Number(t.kills) || 0 : null;
      const sr = Number(r?.rank) || null;
      const er = t ? Number(t.elimRank) || null : null;
      const flags = [];
      if (t && ek !== sk) flags.push('KILL_DIFF');
      if (t && er !== sr) flags.push('RANK_DIFF');
      return {
        slot,
        teamName: r?.teamName || '',
        sheetRank: sr,
        engineRank: er,
        sheetKills: sk,
        engineKills: ek,
        sheetOut: Boolean(r?.eliminated),
        engineOut: Boolean(t?.eliminated),
        sheetPlayers: String(r?.players || ''),
        enginePlayers: (t?.players || []).map((p) => `${p.ign || '?'}:${p.kills}`).join(', '),
        flags,
      };
    });
    return {
      exportedAt: new Date().toISOString(),
      activeMatch: {
        index: activeMatchIdx,
        matchNo: activeMatchIdx + 1,
        map: activeMatchObj?.map || '',
        mvpIgn: activeMatchObj?.mvpIgn || '',
        mvpKills: activeMatchObj?.mvpKills ?? '',
      },
      config: {
        captureMode,
        syncMode,
        intervalMs,
        endgameTurbo,
        adbEnabled: adbConfig.enabled,
        pagesMode: adbConfig.pagesMode,
      },
      forensicStats: { ...forensicStatsRef.current },
      health,
      adbConfig: {
        bridgeOnline: adbConfig.bridgeOnline,
        serial: adbConfig.serial,
        adbPath: adbConfig.adbPath,
        lastError: adbConfig.lastError,
      },
      sourceMeta,
      sheetVsEngine,
      trackedSlots: sortedTracked,
      eventLog,
      history: debugHistoryRef.current,
      forensicSummary: forensicRecorderRef.current?.getStats?.() || null,
      forensicEvents: forensicRecorderRef.current?.events || [],
    };
  }, [activeMatchIdx, matches, captureMode, syncMode, intervalMs, endgameTurbo, adbConfig, health, sourceMeta, trackedSlots, sortedTracked, eventLog]);

  const handleConnectCustomAdb = useCallback(async () => {
    const target = customAdbTarget.trim();
    if (!target) {
      refreshAdbStatus(true);
      return;
    }
    const res = await connectAdbTarget(target);
    appendLog(
      res.ok ? 'info' : 'error',
      res.ok
        ? `ADB bersambung ke ${target}${res.message ? `: ${res.message}` : ''}`
        : `Gagal connect ${target}: ${res.message || res.error || 'tidak balas'}`
    );
    setCustomAdbTarget('');
    refreshAdbStatus(false);
  }, [customAdbTarget, refreshAdbStatus, appendLog]);

  const handleScreenshotSource = useCallback(
    (slotKey) => {
      const video = videoRefs.current[slotKey];
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        appendLog('warn', `Sumber ${slotKey} belum sedia untuk screenshot — pastikan tingkap aktif & tidak diminimumkan.`);
        return;
      }
      const c = document.createElement('canvas');
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, c.width, c.height);

      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const mNo = activeMatchIdxRef.current + 1;
      const mapSlug = String(activeMatchMapName || 'match').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'match';
      const filename = `scrimhub_m${mNo}_${mapSlug}_${slotKey}_${stamp}.png`;

      c.toBlob((blob) => {
        if (!blob) {
          appendLog('error', `Gagal jana PNG screenshot untuk Sumber ${slotKey}.`);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setShotFlashSrc(slotKey);
        setTimeout(() => setShotFlashSrc((cur) => (cur === slotKey ? '' : cur)), 1200);
        appendLog('info', `Screenshot Sumber ${slotKey} disimpan (${c.width}×${c.height}): ${filename}`);
      }, 'image/png');
    },
    [activeMatchMapName, appendLog]
  );

  const handleDownloadSnapshotFrames = () => {
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    let savedCount = 0;
    for (const key of ['A', 'B', 'C']) {
      const c = workCanvasRefs.current[key];
      if (!c || !c.width || !c.height) continue;
      c.toBlob(
        (blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `scrimhub-frame-${key}-${ts}.jpg`;
          a.click();
          URL.revokeObjectURL(url);
        },
        'image/jpeg',
        0.92
      );
      savedCount += 1;
    }
    if (savedCount === 0) {
      appendLog('warn', 'Tiada frame aktif untuk disimpan. Sambung sumber emulator dahulu.');
    } else {
      appendLog('info', `Frame JPG (${savedCount} sumber) dimuat turun untuk semakan AI.`);
    }
  };

  const renderSourceCard = (slotKey, title, subtitle) => {
    const meta = sourceMeta[slotKey];
    const crop = crops[slotKey];
    const status =
      slotKey === 'A' ? health.aStatus : slotKey === 'B' ? health.bStatus : health.cStatus;

    return (
      <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl p-3.5 space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-white uppercase tracking-wider">{title}</span>
              {status && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    status.level === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : status.level === 'warn'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {status.level === 'ok'
                    ? `LOCKED • ${meta.occupiedCount} KAD (${(meta.detectedSlots || []).map((s) => `#${String(s).padStart(2, '0')}`).join(',') || '-'})`
                    : status.code === 'SLOT_PARTIAL'
                    ? `SLOT PARTIAL • ${meta.detectedSlots?.length || 0}/${meta.occupiedCount}`
                    : status.code}
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">{subtitle}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlePickScreen(slotKey)}
              className="h-8 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{meta.streamActive ? 'Tukar Tingkap' : 'Pilih Tingkap'}</span>
            </button>
            {meta.streamActive && (
              <>
                <button
                  type="button"
                  onClick={() => handleScreenshotSource(slotKey)}
                  title={`Simpan screenshot PNG resolusi penuh dari Sumber ${slotKey} (fallback manual untuk upload Results Akhir)`}
                  aria-label={`Screenshot Sumber ${slotKey}`}
                  className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition cursor-pointer ${
                    shotFlashSrc === slotKey
                      ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-300'
                      : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/[0.08] text-zinc-200 hover:text-white'
                  }`}
                >
                  {shotFlashSrc === slotKey ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => stopSourceStream(slotKey)}
                  className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 border border-white/[0.08] text-zinc-300 hover:text-rose-200 text-xs font-semibold transition cursor-pointer"
                >
                  Putus
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Video Preview + Calibration Grid Overlay */}
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/[0.07] flex items-center justify-center">
          <video
            ref={(el) => {
              videoRefs.current[slotKey] = el;
            }}
            muted
            playsInline
            autoPlay
            className={`w-full h-full object-contain ${meta.streamActive ? 'block' : 'hidden'}`}
          />
          <canvas
            ref={(el) => {
              overlayRefs.current[slotKey] = el;
            }}
            className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${
              meta.streamActive ? 'block' : 'hidden'
            }`}
          />
          {!meta.streamActive && (
            <div data-um-dark="1" className="text-center px-4 py-8 space-y-2">
              <Video className="w-7 h-7 text-zinc-600 mx-auto" />
              <p className="text-xs font-semibold text-zinc-400">
                Tiada tangkapan aktif — tekan <strong className="text-zinc-200">Pilih Tingkap</strong> di atas dan pilih tingkap GameLoop / BlueStacks.
              </p>
            </div>
          )}
          {meta.streamActive && (
            <div className="absolute bottom-2 left-2 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-16px)]">
              <div className="px-2 py-0.5 rounded bg-black/75 border border-white/10 text-[10px] font-mono text-zinc-300">
                {meta.width}×{meta.height} {meta.remainingTeams ? `• Team ${meta.remainingTeams}` : ''}
                {meta.frozenSeconds >= 5 ? ` • Beku ${meta.frozenSeconds}s` : ''}
              </div>
              {meta.width > 0 && (meta.width < 1280 || meta.height < 680) && (
                <div className="px-2 py-0.5 rounded bg-amber-500/90 text-[10px] font-bold text-zinc-950">
                  Resolusi rendah — besarkan tingkap (≥1280×720)
                </div>
              )}
            </div>
          )}
        </div>

        {/* Emulator Preset + Fine Crop Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 flex-1 min-w-[180px]">
            <label className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
              Preset Crop:
            </label>
            <select
              value={crop.id || 'custom'}
              onChange={(e) => {
                const preset = EMULATOR_CROP_PRESETS[e.target.value];
                if (!preset) return;
                slotCacheRefs.current[slotKey].clear();
                setCrops((prev) => ({ ...prev, [slotKey]: { ...preset } }));
              }}
              className="flex-1 bg-[#141418] border border-white/[0.1] rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
            >
              {Object.values(EMULATOR_CROP_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              {crop.id === 'custom' && <option value="custom">Custom (%)</option>}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setShowFineCrop((p) => ({ ...p, [slotKey]: !p[slotKey] }))}
            className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 transition cursor-pointer"
          >
            <Sliders className="w-3 h-3" />
            <span>Laras Grid (%)</span>
          </button>
        </div>

        {showFineCrop[slotKey] && (
          <div className="grid grid-cols-4 gap-2 p-2.5 rounded-lg bg-black/50 border border-white/[0.06]">
            {[
              { k: 'topPct', label: 'Atas %' },
              { k: 'bottomPct', label: 'Bawah %' },
              { k: 'leftPct', label: 'Kiri %' },
              { k: 'rightPct', label: 'Kanan %' },
            ].map(({ k, label }) => (
              <div key={k} className="space-y-1">
                <label className="block text-[10px] font-mono text-zinc-400">{label}</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={crop[k]}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(30, Number(e.target.value) || 0));
                    slotCacheRefs.current[slotKey].clear();
                    setCrops((prev) => ({
                      ...prev,
                      [slotKey]: { ...prev[slotKey], id: 'custom', [k]: val },
                    }));
                  }}
                  className="w-full bg-[#141418] border border-white/10 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Dual/Single Selector (Ultramock flat card) */}
      <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[24px] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Radio className={`w-4 h-4 ${isRunning ? 'text-emerald-400 animate-pulse' : 'text-[#D7FF00]'}`} />
            <h2 className="text-sm font-bold text-white tracking-tight">
              Live Emulator Capture
            </h2>
          </div>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {engineSource === 'legacy_ocr' ? (
              <>Tesseract OCR · Auto-Fit 3×3 &amp; IGN Langsung</>
            ) : engineSource === BETA_ENGINE_KEY ? (
              <span className="text-sky-300">{BETA_ENGINE_META.subtitle}</span>
            ) : (
              <>Rust ONNX (Beta) · Persistent ADB Shell</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" className="inline-flex p-0.5 rounded-full bg-[#101012]">
            <button
              type="button"
              onClick={() => setEngineSource('legacy_ocr')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                engineSource === 'legacy_ocr' ? 'bg-[#D7FF00] text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Tesseract OCR
            </button>
            <button
              type="button"
              onClick={() => setEngineSource(BETA_ENGINE_KEY)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                engineSource === BETA_ENGINE_KEY ? 'bg-sky-400 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {BETA_ENGINE_META.label}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsRunning(false);
                setEngineSource('rust_onnx');
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                engineSource === 'rust_onnx' ? 'bg-amber-400 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Rust ONNX
            </button>
          </div>
          {engineSource !== 'rust_onnx' && (
            <>
              <div role="group" className="inline-flex p-0.5 rounded-full bg-[#101012]">
                <button
                  type="button"
                  onClick={() => setCaptureMode('dual')}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                    captureMode === 'dual' ? 'bg-white text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Dual (A+B)
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMode('triple')}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                    captureMode === 'triple' ? 'bg-emerald-400 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Triple (A+B+C)
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMode('single')}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                    captureMode === 'single' ? 'bg-white text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  1 Emulator
                </button>
              </div>
              {captureMode === 'dual' && (
                <button
                  type="button"
                  onClick={handleSwapSources}
                  className="h-7 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Tukar A↔B</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Persistent Mid-Game Alert Banner */}
      {sensorAlertBanner && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 border border-rose-500/50 p-3.5 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-black text-rose-200 uppercase tracking-wide">
                SENSOR AMARAN — TINDAKAN DIPERLUKAN
              </p>
              <p className="text-xs text-rose-100 mt-0.5 leading-relaxed">{sensorAlertBanner}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSensorAlertBanner('')}
            className="text-xs font-bold text-rose-300 hover:text-white px-2 py-1 rounded bg-rose-500/20 cursor-pointer"
          >
            Faham
          </button>
        </div>
      )}

      {engineSource === 'rust_onnx' ? (
        <RustOnnxEnginePanel
          sheetRows={rows}
          onTick={handleRustEngineTick}
          onAnomaly={handleRustEngineAnomaly}
          onLog={appendLog}
          onStatusChange={onSensorSummaryChange}
          onErrorBanner={setSensorAlertBanner}
        />
      ) : (
        <>
      {/* Pre-Flight & Live Health Sensor Card */}
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          health.overall === 'ready'
            ? 'bg-emerald-500/[0.07] border-emerald-500/35'
            : health.overall === 'warn'
            ? 'bg-amber-500/[0.07] border-amber-500/35'
            : 'bg-rose-500/[0.08] border-rose-500/40'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {health.overall === 'ready' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : health.overall === 'warn' ? (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
            )}
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-white">
                {health.overall === 'ready'
                  ? 'STATUS SENSOR: SEDIA UNTUK RUN'
                  : health.overall === 'warn'
                  ? 'STATUS SENSOR: BOLEH JALAN (ADA PERHATIAN)'
                  : 'STATUS SENSOR: TIDAK BOLEH RUN LAGI'}
              </p>
              <p className="text-[11px] text-zinc-300 mt-0.5">
                {health.overall === 'ready'
                  ? `Semua semakan lulus • ${health.activeSheetTeams} pasukan dalam Sheets siap dipadankan.`
                  : 'Semak senarai pengesanan di bawah untuk tahu apa yang silap dan langkah pembetulan.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoPauseOnError((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                autoPauseOnError
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-white/[0.04] border-white/10 text-zinc-400'
              }`}
            >
              Auto-Pause Ralat: {autoPauseOnError ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setAudioAlerts((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                audioAlerts
                  ? 'bg-white/[0.08] border-white/20 text-white'
                  : 'bg-white/[0.03] border-white/10 text-zinc-500'
              }`}
            >
              {audioAlerts ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>Bunyi Alert</span>
            </button>
            <button
              type="button"
              onClick={runSingleCaptureCycle}
              disabled={!sourceMeta.A.streamActive && !sourceMeta.B.streamActive}
              className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-40 text-xs font-bold text-white transition cursor-pointer"
            >
              Test Sensor 1×
            </button>
          </div>
        </div>

        {health.issues.length > 0 && (
          <ul className="space-y-1.5 pt-1 border-t border-white/[0.08]">
            {health.issues.map((iss, idx) => (
              <li
                key={`${iss.code}-${idx}`}
                className={`text-xs flex items-start gap-2 ${
                  iss.level === 'error' ? 'text-rose-200' : 'text-amber-200'
                }`}
              >
                <span className="font-black uppercase text-[10px] px-1.5 py-0.5 rounded bg-black/40 shrink-0 mt-0.5">
                  {iss.level === 'error' ? 'GAGAL' : 'INFO'}
                </span>
                <span>{iss.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Triple (A+B+C): Zero ADB during live 3x3 capture, keep compact ADB selector for Sumber B Post-Match Result (hitam kuning) */}
      {!replayState.active && captureMode === 'triple' && (
        <div className="bg-[#1c1c1f] border border-emerald-500/25 rounded-2xl px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="text-xs font-bold text-white tracking-tight">
                ADB Result Akhir (Sumber B · Hitam Kuning)
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-[10px] font-bold text-emerald-300 uppercase shrink-0">
                Live 3×3: Zero ADB
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[10px] font-medium ${
                  adbConfig.bridgeOnline && adbConfig.serial ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    adbConfig.bridgeOnline && adbConfig.serial ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                {adbConfig.bridgeOnline && adbConfig.serial
                  ? adbConfig.serial
                  : adbConfig.bridgeOnline
                  ? 'Tiada peranti ADB'
                  : 'Bridge offline'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => refreshAdbStatus(true)}
              className="h-7 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-300 hover:text-white transition cursor-pointer"
            >
              Semak / Connect
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1 flex-1 min-w-[220px]">
              <label className="block text-[10px] font-mono text-zinc-400">
                Peranti ADB (Semua USB / WiFi / Emulator · {adbConfig.devices.length})
              </label>
              <select
                value={adbConfig.serial}
                onChange={(e) => setAdbConfig((p) => ({ ...p, serial: e.target.value, lastError: '' }))}
                className="w-full bg-[#141418] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white"
              >
                {adbConfig.devices.length === 0 ? (
                  <option value="">-- Tiada peranti --</option>
                ) : (
                  adbConfig.devices.map((d) => (
                    <option key={d.serial} value={d.serial}>
                      {formatAdbDeviceLabel(d)}
                    </option>
                  ))
                )}
              </select>
            </div>
            <button
              type="button"
              onClick={handleConnectCustomAdb}
              className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-zinc-200 cursor-pointer shrink-0"
              title="Sambung peranti USB/WiFi/Emulator tersuai (cth: 192.168.1.20:5555 atau 127.0.0.1:5565)"
            >
              + Connect
            </button>
            <input
              type="text"
              value={customAdbTarget}
              onChange={(e) => setCustomAdbTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConnectCustomAdb();
              }}
              placeholder="WiFi/Port (192.168.x.x:5555)"
              className="h-8 w-48 bg-[#141418] border border-white/10 rounded-lg px-2 text-[11px] font-mono text-white placeholder:text-zinc-500"
            />
            <button
              type="button"
              disabled={!adbConfig.bridgeOnline || !adbConfig.serial}
              onClick={async () => {
                const res = await sendAdbScrollSwipe({
                  serial: adbConfig.serial,
                  direction: 'down',
                  durationMs: 760,
                  xPct: 72,
                  lowPct: 68,
                  highPct: 48,
                });
                appendLog(
                  res.ok ? 'info' : 'error',
                  res.ok
                    ? `Test ADB Scroll Result (${adbConfig.serial} · X 72% · Y 68%→48%) berjaya!`
                    : `Gagal scroll Result: ${res.error}`
                );
              }}
              className="h-8 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 border border-emerald-500/40 text-xs font-bold text-emerald-200 cursor-pointer shrink-0"
            >
              Test Scroll Result
            </button>
          </div>
          <p className="text-[10px] text-zinc-400 leading-snug">
            Semasa live 3×3 (A+B+C), tiada auto-scroll dijalankan. Bila match tamat &amp; Sumber B berada di skrin Result Hitam Kuning, tekan <strong className="text-emerald-300">Result ADB</strong> untuk imbas 1–22 automatik pada peranti yang dipilih.
          </p>
        </div>
      )}
      {!replayState.active && captureMode !== 'triple' && (
        <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[24px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white tracking-tight">
                  {captureMode === 'dual' ? 'ADB Auto-Scroll (Emulator B: #12–#20 ↔ #21–#22)' : 'ADB Auto-Scroll'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-medium ${
                    !adbConfig.enabled
                      ? 'text-zinc-500'
                      : adbConfig.bridgeOnline && adbConfig.serial
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      !adbConfig.enabled
                        ? 'bg-zinc-600'
                        : adbConfig.bridgeOnline && adbConfig.serial
                        ? 'bg-emerald-400'
                        : 'bg-rose-400'
                    }`}
                  />
                  {!adbConfig.enabled
                    ? 'Dimatikan'
                    : adbConfig.bridgeOnline && adbConfig.serial
                    ? adbConfig.serial
                    : adbConfig.bridgeOnline
                    ? 'Tiada peranti ADB'
                    : 'Bridge offline'}
                </span>
              </div>
              <p className="text-[10px] text-zinc-500 mt-0.5 truncate max-w-[460px]">
                {adbConfig.adbPath || 'ADB Bridge terbina di port 4177'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setShowAdbGuide((v) => !v)}
                className="h-7 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1 transition cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
                <span>Panduan</span>
              </button>
              <button
                type="button"
                onClick={() => refreshAdbStatus(true)}
                className="h-7 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                title="Imbas semua peranti ADB (USB, WiFi, GameLoop, BlueStacks, MSI, LDPlayer, Nox, MuMu)"
              >
                Imbas Semua ADB
              </button>
              <button
                type="button"
                onClick={() => setAdbConfig((p) => ({ ...p, enabled: !p.enabled, lastError: '' }))}
                className={`h-7 px-3 rounded-full text-[11px] font-bold transition cursor-pointer ${
                  adbConfig.enabled
                    ? 'bg-[#D7FF00] text-zinc-950'
                    : 'bg-white/[0.06] text-zinc-300 hover:text-white'
                }`}
              >
                {adbConfig.enabled ? 'Auto-Scroll ON' : 'Auto-Scroll OFF'}
              </button>
            </div>
          </div>

          {showAdbGuide && (
            <div className="rounded-lg bg-sky-500/[0.07] border border-sky-500/25 p-3 text-xs text-zinc-200 space-y-1.5 leading-relaxed">
              <p className="font-bold text-sky-300">Macam Mana ADB Auto-Scroll Berfungsi Walaupun GameLoop Di Tab Lain?</p>
              <p className="text-zinc-300">
                Enjin tidak gerakkan cursor mouse Windows. Sebaliknya, ADB hantar arahan sentuhan (<code>input swipe</code>) terus ke port tempatan Android <code>127.0.0.1:5555</code> di dalam GameLoop/BlueStacks — jadi emulator tetap skrol automatik walaupun tetingkapnya di belakang app lain (jangan minimize sahaja).
              </p>
              <p className="font-bold text-sky-300 pt-1">Cara Pasang Paling Mudah:</p>
              <ol className="list-decimal list-inside space-y-0.5 text-zinc-300">
                <li>Hidupkan tetapan <strong>ADB Debugging</strong> dalam setting GameLoop / BlueStacks.</li>
                <li>Guna app desktop <strong>ScrimHub Overlay Station</strong>: ADB Bridge sudah terbina di port <code>4177</code> (tiada setup tambahan).</li>
                <li>Jika guna Chrome biasa tanpa Overlay Station, klik dua kali fail <code>scripts\Start-ADB-Bridge.bat</code> sekali, kemudian klik <strong>Imbas Semua ADB</strong>.</li>
                <li><strong>Telefon USB / Third-Party:</strong> hidupkan <em>USB Debugging</em> &amp; tekan <em>Allow</em> pada telefon — ia terus muncul bertanda <code>USB</code>.</li>
                <li><strong>Telefon WiFi (Wireless Debugging):</strong> masukkan <code>IP:Port</code> telefon (cth <code>192.168.1.20:5555</code>) pada kotak <strong>WiFi/Port</strong> dan klik <strong>+ Connect</strong>.</li>
              </ol>
            </div>
          )}

          {adbConfig.enabled && (
            <>
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.07]">
                <input
                  type="text"
                  value={customAdbTarget}
                  onChange={(e) => setCustomAdbTarget(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConnectCustomAdb();
                  }}
                  placeholder="Sambung WiFi / Port tersuai (cth 192.168.1.20:5555)"
                  className="h-8 flex-1 min-w-[220px] bg-[#141418] border border-white/10 rounded-lg px-2.5 text-[11px] font-mono text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={handleConnectCustomAdb}
                  className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-zinc-200 cursor-pointer shrink-0"
                  title="Sambung peranti Android WiFi (Wireless Debugging) atau port emulator tersuai"
                >
                  + Connect WiFi/Port
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 items-end">
              <div className="space-y-1">
                <label className="block text-[10px] font-mono text-zinc-400">
                  {captureMode === 'dual' ? `Peranti ADB · ${adbConfig.devices.length} dikesan` : `Peranti ADB (${adbConfig.devices.length})`}
                </label>
                <select
                  value={adbConfig.serial}
                  onChange={(e) => setAdbConfig((p) => ({ ...p, serial: e.target.value, lastError: '' }))}
                  className="w-full bg-[#141418] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  {adbConfig.devices.length === 0 ? (
                    <option value="">-- Tiada peranti --</option>
                  ) : (
                    adbConfig.devices.map((d) => (
                      <option key={d.serial} value={d.serial}>
                        {formatAdbDeviceLabel(d)}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-mono text-zinc-400">Kitaran Halaman</label>
                <select
                  value={captureMode === 'dual' ? 4 : adbConfig.pagesMode}
                  disabled={captureMode === 'dual'}
                  onChange={(e) => {
                    adbPageStepRef.current = 0;
                    setAdbConfig((p) => ({ ...p, pagesMode: Number(e.target.value) || 3 }));
                  }}
                  className="w-full bg-[#141418] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white disabled:opacity-75"
                >
                  {captureMode === 'dual' ? (
                    <option value={4}>Dual B: Tengah ↔ Bawah (#12–#20 ↔ #21–#22)</option>
                  ) : (
                    <>
                      <option value={3}>3 Halaman (Atas → Tengah → Bawah)</option>
                      <option value={2}>2 Halaman (Atas ↔ Bawah)</option>
                    </>
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-mono text-zinc-400">Tunggu Per Halaman</label>
                <select
                  value={adbConfig.pageHoldMs}
                  onChange={(e) => setAdbConfig((p) => ({ ...p, pageHoldMs: Number(e.target.value) || 2800 }))}
                  className="w-full bg-[#141418] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  <option value={1800}>1.8s (Pantas)</option>
                  <option value={2800}>2.8s (Disyorkan)</option>
                  <option value={4000}>4.0s (Santai)</option>
                </select>
              </div>
              <button
                type="button"
                disabled={!adbConfig.bridgeOnline || !adbConfig.serial}
                onClick={async () => {
                  const cal = adbScrollMemRef.current.cal;
                  const res = await sendAdbScrollSwipe({
                    serial: adbConfig.serial,
                    direction: 'down',
                    durationMs: cal.midDurationMs,
                    xPct: cal.xPct,
                    lowPct: cal.midLowPct,
                    highPct: cal.midHighPct,
                  });
                  if (res.ok) slotCacheRefs.current[captureMode === 'dual' ? 'B' : 'A'].clear();
                  appendLog(res.ok ? 'info' : 'error', res.ok ? `Test ADB Scroll Bawah (X ${cal.xPct}% · Y ${cal.midLowPct}%→${cal.midHighPct}%) berjaya!` : `Gagal scroll: ${res.error}`);
                }}
                className="h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 border border-sky-500/40 text-xs font-bold text-sky-200 cursor-pointer"
              >
                Test Scroll Bawah
              </button>
              <button
                type="button"
                disabled={!adbConfig.bridgeOnline || !adbConfig.serial}
                onClick={async () => {
                  const cal = adbScrollMemRef.current.cal;
                  const res = await sendAdbScrollSwipe({
                    serial: adbConfig.serial,
                    direction: 'up',
                    durationMs: cal.topDurationMs,
                    xPct: cal.xPct,
                    lowPct: cal.topLowPct,
                    highPct: cal.topHighPct,
                  });
                  if (res.ok) slotCacheRefs.current[captureMode === 'dual' ? 'B' : 'A'].clear();
                  appendLog(res.ok ? 'info' : 'error', res.ok ? 'Test ADB Scroll Atas (#03) berjaya!' : `Gagal scroll: ${res.error}`);
                }}
                className="h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 border border-sky-500/40 text-xs font-bold text-sky-200 cursor-pointer"
              >
                Test Scroll Atas
              </button>
              <div className="col-span-full flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[10px] font-mono text-zinc-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                    Laluan Pintar: {adbMemoryUi.routeText}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/10 text-zinc-300">
                    Memori Paksi: X {adbMemoryUi.xPct}% · Y {adbMemoryUi.midLowPct}%→{adbMemoryUi.midHighPct}%
                    {adbMemoryUi.tunedCount > 0 ? ` (auto-laras ${adbMemoryUi.tunedCount}×)` : ''}
                  </span>
                  {adbMemoryUi.lastDriftNote && (
                    <span className="text-amber-300 truncate max-w-[380px]" title={adbMemoryUi.lastDriftNote}>
                      {adbMemoryUi.lastDriftNote}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const rk = adbScrollMemRef.current.resKey || 'default';
                    const fresh = createAdbScrollMemory('__reset__');
                    fresh.resKey = rk;
                    saveAdbScrollCalibration(rk, fresh.cal);
                    adbScrollMemRef.current = fresh;
                    setAdbMemoryUi({
                      routeText: adbConfig.pagesMode === 2 ? 'TOP ↔ BOT' : 'TOP ↔ MID ↔ BOT',
                      xPct: fresh.cal.xPct,
                      midLowPct: fresh.cal.midLowPct,
                      midHighPct: fresh.cal.midHighPct,
                      tunedCount: 0,
                      lastDriftNote: '',
                    });
                    appendLog('info', `Memori paksi Y/X ADB (${rk}) direset ke lalai.`);
                  }}
                  className="px-2 py-0.5 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-zinc-300 cursor-pointer"
                >
                  Reset Memori Y/X
                </button>
              </div>
            </div>
            </>
          )}
        </div>
      )}

      {/* Video Viewports (Single / Dual / Triple A+B+C) */}
      <div
        className={`grid gap-4 ${
          captureMode === 'triple'
            ? 'grid-cols-1 lg:grid-cols-3'
            : captureMode === 'dual'
            ? 'grid-cols-1 lg:grid-cols-2'
            : 'grid-cols-1'
        }`}
      >
        {renderSourceCard(
          'A',
          'Sumber A — Skrin Atas',
          captureMode === 'triple'
            ? 'Contoh: Slot #03 – #11'
            : 'Contoh: GameLoop memaparkan Slot #03 – #13'
        )}
        {(captureMode === 'dual' || captureMode === 'triple') &&
          renderSourceCard(
            'B',
            captureMode === 'triple' ? 'Sumber B — Skrin Tengah' : 'Sumber B — Skrin Bawah (Emulator 2)',
            captureMode === 'triple'
              ? 'Contoh: Slot #12 – #20'
              : 'Contoh: BlueStacks memaparkan Slot #14 – #22'
          )}
        {captureMode === 'triple' &&
          renderSourceCard('C', 'Sumber C — Page 3 (Bawah)', 'Fokus khas Slot #21, #22 & #23 sahaja (tanpa ADB)')}
      </div>
        </>
      )}

      {/* Execution Control Bar (Ultramock flat card: 1 groove row + quiet ghost actions + 1 primary CTA) */}
      <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[24px] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" className="inline-flex p-0.5 rounded-full bg-[#101012]">
            <button
              type="button"
              onClick={() => setSyncMode('preview')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                syncMode === 'preview' ? 'bg-sky-500 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSyncMode('live');
                pushTrackedToStandings(true);
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                syncMode === 'live' ? 'bg-emerald-400 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Live Sync</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleCycleRecallOverride}
            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition cursor-pointer border ${
              isRondoRecallMode
                ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25'
                : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
            }`}
            title="Klik untuk tukar Recall Mode: AUTO (auto-ON bila map Rondo) → ON (paksa ON untuk Event Recall Erangel/Miramar) → OFF (paksa OFF)"
          >
            <span>
              Recall: {recallOverride === 'auto' ? (isRondoRecallMode ? 'AUTO · ON' : 'AUTO') : recallOverride.toUpperCase()}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPreflightOpen((v) => !v)}
            aria-expanded={preflightOpen}
            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition cursor-pointer border ${
              preflightHasWarn
                ? 'bg-amber-500/12 border-amber-400/35 text-amber-200 hover:bg-amber-500/20'
                : 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/20'
            }`}
            title="Buka Pre-Flight Checklist sebelum mula live (Resolusi, Sync, Roster/IGN, Recall, Android/iOS)"
          >
            {preflightHasWarn ? (
              <AlertTriangle className="w-3 h-3 text-amber-300" />
            ) : (
              <ShieldCheck className="w-3 h-3 text-emerald-300" />
            )}
            <span>
              Pre-Flight {preflightPassCount}/{preflightCoreTotal}
            </span>
            {preflightOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          {preflightOpen && (
            <div className="w-full p-2.5 rounded-xl bg-zinc-950/90 border border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {preflightChecks.map((item) => (
                <div
                  key={item.id}
                  className={`px-2.5 py-2 rounded-lg border flex items-start gap-2 ${
                    item.info
                      ? 'bg-sky-500/[0.06] border-sky-400/20'
                      : item.ok
                      ? 'bg-emerald-500/[0.06] border-emerald-400/20'
                      : 'bg-amber-500/[0.08] border-amber-400/30'
                  }`}
                >
                  {item.info ? (
                    <HelpCircle className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" />
                  ) : item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-zinc-100 leading-tight">{item.label}</div>
                    <div className="text-[10px] text-zinc-400 leading-snug mt-0.5">{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {isRunning && syncMode === 'preview' && (
            <div className="w-full px-3 py-2 rounded-xl bg-amber-500/12 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-amber-300">
                Mod Preview — Side Ranking, Sheets &amp; OBS tidak sedang dikemas kini.
              </span>
              <button
                type="button"
                onClick={() => {
                  setSyncMode('live');
                  pushTrackedToStandings(true);
                }}
                className="px-2.5 py-1 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-[11px] font-bold cursor-pointer"
              >
                Aktifkan Live Sync
              </button>
            </div>
          )}

          {/* Match & Map Selector */}
          {Array.isArray(matches) && matches.length > 0 && onSelectMatch && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Pilih Match Aktif"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-[#101012]"
              >
                {matches.map((m, idx) => {
                  const isActive = idx === activeMatchIdx;
                  const savedCount = isActive
                    ? Object.keys(trackedSlots).length
                    : Number(matchSlotCounts[String(idx)]) || 0;
                  return (
                    <button
                      key={m?.id || idx}
                      type="button"
                      onClick={() => onSelectMatch(idx)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
                        isActive ? 'bg-[#D7FF00] text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                      }`}
                      title={`Tukar ke Match ${idx + 1}${m?.map ? ` (${m.map})` : ''}`}
                    >
                      <span>M{idx + 1}</span>
                      {savedCount > 0 && (
                        <span
                          className={`text-[9px] font-mono tabular-nums ${
                            isActive ? 'text-zinc-950/75' : 'text-zinc-500'
                          }`}
                        >
                          {savedCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {onChangeMatchMap && (
                <select
                  aria-label={`Pilih Map Match ${activeMatchIdx + 1}`}
                  value={String(matches[activeMatchIdx]?.map || 'Erangel')}
                  onChange={(e) => onChangeMatchMap(e.target.value)}
                  className="h-7 bg-[#101012] border border-white/[0.06] rounded-full px-2.5 text-[11px] font-medium text-white cursor-pointer focus:outline-none focus:border-[#D7FF00]"
                  title="Tukar Map Match aktif (pilih Rondo untuk auto-aktifkan Rondo Recall Mode)"
                >
                  {(Array.isArray(mapOptions) && mapOptions.length > 0
                    ? mapOptions
                    : ['Erangel', 'Miramar', 'Rondo', 'Sanhok', 'Vikendi']
                  ).map((mp) => (
                    <option key={mp} value={mp} className="bg-zinc-950 text-white">
                      {mp}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {engineSource !== 'rust_onnx' && (
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 ml-auto">
              <span className="whitespace-nowrap">Imbas</span>
              <select
                value={intervalMs}
                onChange={(e) => setIntervalMs(Number(e.target.value) || 1500)}
                className="h-7 bg-[#101012] border border-white/[0.06] rounded-full px-2.5 text-[11px] font-medium text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
              >
                <option value={350}>0.35s (Pro)</option>
                <option value={650}>0.65s (Ultra)</option>
                <option value={1000}>1.0s (Laju)</option>
                <option value={1500}>1.5s (Disyorkan)</option>
                <option value={2500}>2.5s (Jimat CPU)</option>
              </select>
              {endgameTurbo && (
                <span
                  className="px-2 py-0.5 rounded-full bg-amber-400/20 text-[10px] font-bold text-amber-300 animate-pulse whitespace-nowrap"
                  title="<= 4 pasukan hidup: imbasan automatik 0.35s & halaman pasukan mati dilangkau"
                >
                  ⚡ 0.35s
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.05]">
      {/* Local MP4 Replay Controls Bar */}
      {replayState.active && (
        <div className="w-full rounded-xl bg-[#101218]/95 border border-cyan-400/25 px-3.5 py-2.5 flex flex-wrap items-center gap-2.5">
          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
            REPLAY · {replayState.matchId}
          </span>
          <button
            type="button"
            onClick={() => {
              const v = videoRefs.current.A;
              if (!v) return;
              if (v.paused) v.play().catch(() => {});
              else v.pause();
            }}
            className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {replayState.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{replayState.playing ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleReplaySeek(-5)}
            className="h-8 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-zinc-200 cursor-pointer"
          >
            -5s
          </button>
          <button
            type="button"
            onClick={() => handleReplaySeek(5)}
            className="h-8 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-zinc-200 cursor-pointer"
          >
            +5s
          </button>
          <div className="flex-1 min-w-[180px]">
            <UmSlider
              label="Replay Timeline"
              valueText={`${fmtReplayTime(replayState.currentTime)} / ${fmtReplayTime(replayState.duration)}`}
              min={0}
              max={Math.max(1, replayState.duration)}
              step={0.1}
              value={replayState.currentTime}
              onChange={(e) => handleReplaySeek(Number(e.target.value), true)}
            />
          </div>
          <div className="inline-flex items-center rounded-lg border border-white/10 bg-black/40 p-0.5">
            {[0.5, 1, 1.5, 2].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleReplaySpeed(spd)}
                className={`h-7 px-2 rounded text-[11px] font-mono font-bold transition cursor-pointer ${
                  replayState.speed === spd ? 'bg-[#D7FF00] text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !replaySandboxRef.current;
              replaySandboxRef.current = next;
              setReplayState((p) => ({ ...p, sandbox: next }));
            }}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
              replayState.sandbox
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'bg-white/[0.04] border-white/10 text-zinc-400'
            }`}
            title="ON: Sync OBS/Deck sahaja tanpa menimpa data Sheets sebenar"
          >
            {replayState.sandbox ? 'Sandbox ON' : 'Sandbox OFF'}
          </button>
          <button
            type="button"
            disabled={replayCleaning}
            onClick={handleCleanReplayData}
            className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-[11px] font-bold text-rose-200 cursor-pointer disabled:opacity-50"
          >
            {replayCleaning ? 'Membersih…' : 'Clean Replay Data'}
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !replayHistoryOpen;
              setReplayHistoryOpen(next);
              if (next) fetchReplayHistory();
            }}
            className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-bold text-zinc-200 cursor-pointer"
          >
            History ({replayHistory.length})
          </button>
          <button
            type="button"
            onClick={handleCloseReplay}
            className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-bold text-zinc-300 cursor-pointer"
          >
            Tutup
          </button>
          {replayHistoryOpen && (
            <div className="w-full mt-1 pt-2 border-t border-white/10 overflow-x-auto">
              {replayHistory.length === 0 ? (
                <div className="text-[11px] text-zinc-500 py-1">Tiada rekod benchmark lagi.</div>
              ) : (
                <table className="w-full text-left text-[11px] font-mono text-zinc-300">
                  <thead className="text-zinc-500 uppercase text-[10px]">
                    <tr>
                      <th className="pr-3 py-1">Match ID</th>
                      <th className="pr-3 py-1">Fail</th>
                      <th className="pr-3 py-1">Ver</th>
                      <th className="pr-3 py-1">Spd</th>
                      <th className="pr-3 py-1">Frames</th>
                      <th className="pr-3 py-1">Kills</th>
                      <th className="pr-3 py-1">U_lock</th>
                      <th className="pr-3 py-1">Anom</th>
                      <th className="py-1">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {replayHistory.slice(0, 10).map((run) => (
                      <tr key={run.id || run.matchId}>
                        <td className="pr-3 py-1 text-cyan-200">{run.matchId}</td>
                        <td className="pr-3 py-1 truncate max-w-[140px]">{run.videoFilename}</td>
                        <td className="pr-3 py-1">{run.appVersion}</td>
                        <td className="pr-3 py-1">{run.playbackSpeed}x</td>
                        <td className="pr-3 py-1">{run.totalFramesScanned}</td>
                        <td className="pr-3 py-1 text-[#D7FF00]">{run.finalTotalKills}</td>
                        <td className="pr-3 py-1">{run.finalNonKillDeaths}</td>
                        <td className="pr-3 py-1">{run.anomaliesTriggered}</td>
                        <td className="py-1 text-zinc-400">{run.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      <input
            ref={replayFileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={handleLoadReplayFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => replayFileInputRef.current?.click()}
            className="h-8 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            title="Muat rakaman .mp4 GameLoop terus ke Live Capture (Mod ADB Pasif + Sandbox)"
          >
            <Video className="w-3.5 h-3.5 text-cyan-400" />
            <span>Replay</span>
          </button>
          <input
            ref={finalResultInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleUploadFinalResultScreenshots}
            className="hidden"
          />
          {engineSource !== 'rust_onnx' && (
            <div className="inline-flex items-center gap-0.5 rounded-full bg-white/[0.04] p-0.5 border border-white/[0.08]">
              <div
                className="inline-flex items-center rounded-full bg-black/40 p-0.5"
                title="Pilih sumber skrin (A / B / C) yang memaparkan skrin Result Hitam Kuning PUBG"
              >
                {(['A', 'B', 'C']).map((sk) => {
                  const isConnected = Boolean(sourceMeta?.[sk]?.streamActive);
                  const active = resultTargetSrc === sk;
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => setResultTargetSrc(sk)}
                      className={`h-6 px-2 rounded-full text-[10px] font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                        active
                          ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40'
                          : isConnected
                          ? 'text-zinc-300 hover:text-white'
                          : 'text-zinc-600 hover:text-zinc-400'
                      }`}
                      title={`Pilih Sumber ${sk} untuk OCR Result${isConnected ? ' (Aktif)' : ' (Belum sambung)'}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isConnected ? 'bg-emerald-400' : 'bg-zinc-600'
                        }`}
                      />
                      <span>{sk}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={isSnappingResult || isSweepingResult}
                onClick={handleSnapResultFromScreen}
                className="h-7 px-2.5 rounded-full hover:bg-white/[0.08] disabled:opacity-45 text-[11px] font-medium text-emerald-300 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                title={`Imbas OCR terus dari Sumber ${resultTargetSrc} tanpa ADB — sokong Emulator, Android (scrcpy) & iPhone/iPad (scroll manual, klik setiap halaman Result, kemudian tekan Simpan)`}
              >
                {isSnappingResult ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>
                  {isSnappingResult
                    ? `OCR ${resultTargetSrc}…`
                    : manualResultRankCount > 0
                    ? `+Imbas ${resultTargetSrc} (${manualResultRankCount})`
                    : `OCR Skrin ${resultTargetSrc}`}
                </span>
              </button>
              {manualResultRankCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleCommitManualResultSnaps}
                    className="h-7 px-2.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ring-1 ring-emerald-400/40"
                    title={`Simpan ${manualResultRankCount} rank terkumpul terus ke Standings Sheets & OBS`}
                  >
                    <span>Simpan ({manualResultRankCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearManualResultSnaps}
                    className="h-7 w-7 rounded-full hover:bg-white/[0.08] text-[11px] font-bold text-zinc-400 hover:text-rose-300 inline-flex items-center justify-center transition cursor-pointer"
                    title="Kosongkan tangkapan OCR Skrin Result"
                  >
                    ×
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isSweepingResult) {
                    postResultSweepRef.current.cancel = true;
                    return;
                  }
                  runPostMatchFullResultSweep(false, resultTargetSrc);
                }}
                className="h-7 px-2 rounded-full hover:bg-white/[0.06] text-[10px] font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                title={`Auto-scroll & imbas Result 1–22 di Sumber ${resultTargetSrc} melalui ADB`}
              >
                {isSweepingResult ? (
                  <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" />
                ) : null}
                <span>
                  {isSweepingResult
                    ? `${finalizingResultMsg || 'Mengimbas…'} (Batal)`
                    : 'ADB'}
                </span>
              </button>
            </div>
          )}
          {engineSource !== 'rust_onnx' && (
            <button
              type="button"
              disabled={isBootstrappingIgns}
              onClick={handleBootstrapIgnsLocalAi}
              className="h-8 px-2.5 rounded-full hover:bg-white/[0.06] disabled:opacity-45 text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Phase 1: Baca semua IGN (CJK/Katakana/Simbol) + Sobel 64×16 ZNCC guna RapidOCR lokal (:4178) tanpa ganggu kiraan kill Tesseract"
            >
              {isBootstrappingIgns ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>
                {isBootstrappingIgns
                  ? 'Membaca IGN…'
                  : bootstrapPhase === 'PHASE_1_BOOTSTRAP'
                  ? `IGN (${bootstrapProgress.done}/${bootstrapProgress.total})`
                  : bootstrapPhase === 'PHASE_2_LIVE'
                  ? 'Phase 2 ✓'
                  : 'IGN AI'}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={Boolean(finalizingResultMsg)}
            onClick={() => finalResultInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!resultDropActive) setResultDropActive(true);
            }}
            onDragLeave={() => setResultDropActive(false)}
            onDrop={handleDropFinalResultScreenshots}
            className={`h-8 px-2.5 rounded-full disabled:opacity-45 text-[11px] font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              resultDropActive
                ? 'bg-[#D7FF00]/20 text-[#D7FF00] ring-1 ring-dashed ring-[#D7FF00]'
                : 'hover:bg-white/[0.06] text-zinc-300 hover:text-white'
            }`}
            title="Klik atau seret & lepas 5–7 screenshot Result akhir (PC / Discord / WhatsApp / Website)"
          >
            {finalizingResultMsg && !isSweepingResult ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" /> : <Upload className="w-3.5 h-3.5 text-amber-400" />}
            <span>
              {resultDropActive
                ? 'Lepas SS!'
                : finalizingResultMsg && !isSweepingResult
                ? finalizingResultMsg
                : 'Upload Akhir'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleResetTracker}
            className="h-8 px-2.5 rounded-full hover:bg-white/[0.06] text-[11px] font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          {engineSource !== 'rust_onnx' && (
            <button
              type="button"
              onClick={() => {
                const vidA = videoRefs.current.A;
                const hasActiveSourceA = Boolean(
                  streamsRef.current.A ||
                    (replayActiveRef.current && vidA && vidA.readyState >= 2 && vidA.videoWidth > 0)
                );
                if (!isRunning && !health.canRun && !hasActiveSourceA) {
                  const blocker = health.issues.find((i) => i.level === 'error')?.message || 'Sila sambung tingkap emulator dahulu.';
                  setSensorAlertBanner(blocker);
                  if (audioAlerts) playSensorTone('error');
                  return;
                }
                if (!isRunning) {
                  setSensorAlertBanner('');
                  window.setTimeout(() => {
                    runSingleCaptureCycleRef.current?.();
                  }, 50);
                }
                setIsRunning((v) => !v);
                appendLog('info', !isRunning ? `Live Capture DIMULAKAN (${syncMode === 'live' ? 'AUTO-SYNC OBS' : 'PREVIEW'})` : 'Live Capture DIJEDA.');
              }}
              className={`h-8 px-4 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ml-auto ${
                isRunning
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : health.canRun
                  ? 'bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950'
                  : 'bg-[#101012] hover:bg-white/[0.08] text-rose-400'
              }`}
            >
              {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isRunning ? 'Henti Capture' : 'Mula Live Capture'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live MVP Match + Overall Multi-Match Leaderboard Strip (Ultramock flat card) */}
      {(liveMatchMvp || overallMvpList.length > 0) && (
        <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[24px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                Live MVP · M{activeMatchIdx + 1}
              </div>
              <div className="text-xs font-bold text-white truncate">
                {liveMatchMvp
                  ? `${liveMatchMvp.ign} · ${liveMatchMvp.kills} Kills${liveMatchMvp.teamName ? ` (${liveMatchMvp.teamName})` : ''}`
                  : 'Menunggu bacaan kill individu player…'}
              </div>
            </div>
          </div>

          {overallMvpList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-zinc-500">
                <Award className="w-3.5 h-3.5 text-[#D7FF00]" />
                {matches.length || 5}M
              </span>
              {overallMvpList.slice(0, 4).map((pl, idx) => (
                <span
                  key={pl.key}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono inline-flex items-center gap-1.5 whitespace-nowrap ${
                    idx === 0
                      ? 'bg-amber-400/15 text-amber-300 font-bold'
                      : 'bg-white/[0.04] text-zinc-300'
                  }`}
                >
                  <span>#{idx + 1} {pl.ign}</span>
                  <span className="text-[#D7FF00] font-bold tabular-nums">{pl.totalKills}K</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Live Detected Matrix + Side Live Standing (Stage) + Activity Log */}
      <div className="grid grid-cols-1 gap-3">
        <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[20px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-200 tracking-wide whitespace-nowrap">
              Bacaan Slot · M{activeMatchIdx + 1} ({sortedTracked.length})
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-zinc-400 whitespace-nowrap shrink-0">
              <span className={`w-1.5 h-1.5 rounded-full ${syncMode === 'live' ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
              {syncMode === 'live' ? 'Live Sync' : 'Preview'}
            </span>
          </div>
          {sortedTracked.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Belum ada slot dikesan. Pilih tingkap emulator dan tekan <strong className="text-zinc-300">Test Sensor 1×</strong> atau <strong className="text-zinc-300">Mula Live Capture</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[340px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-black/25 text-[10px] font-mono uppercase text-zinc-500 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 whitespace-nowrap">Slot</th>
                    <th className="px-3 py-2 whitespace-nowrap">Pasukan</th>
                    <th className="px-3 py-2 whitespace-nowrap">Sumber</th>
                    <th className="px-3 py-2 text-center whitespace-nowrap">Kills</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {sortedTracked.map((item) => (
                    <tr key={item.slot} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-mono font-bold text-[#D7FF00] whitespace-nowrap">
                        #{String(item.slot).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2 font-semibold text-white">
                        <div>
                          {item.teamName}
                          {!item.matchedSheet && (
                            <span className="ml-1.5 text-[10px] text-amber-400 font-normal">(Tiada di Sheets)</span>
                          )}
                        </div>
                        {Array.isArray(item.players) && item.players.length > 0 && (
                          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 mt-0.5">
                            {item.players.map((pl, pIdx) => (
                              <span
                                key={`${item.slot}-${pIdx}`}
                                className="text-[10px] font-mono text-zinc-400 whitespace-nowrap"
                              >
                                {pl.ign || `P${pIdx + 1}`} <span className="text-[#D7FF00] font-semibold tabular-nums">{pl.kills}K</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-zinc-400 whitespace-nowrap">Skrin {item.source}</td>
                      <td className="px-3 py-2 font-mono font-bold text-center text-white whitespace-nowrap">
                        {engineSource === 'rust_onnx' ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleRustManualOverride(item, { deltaKills: -1 })}
                              className="w-6 h-6 rounded-md bg-white/[0.05] hover:bg-rose-500/25 text-xs font-bold text-zinc-200 cursor-pointer"
                              aria-label={`Tolak 1 kill Slot ${item.slot}`}
                            >
                              −
                            </button>
                            <span className="min-w-[20px] inline-block text-center tabular-nums">{item.kills}</span>
                            <button
                              type="button"
                              onClick={() => handleRustManualOverride(item, { deltaKills: 1 })}
                              className="w-6 h-6 rounded-md bg-white/[0.05] hover:bg-emerald-500/25 text-xs font-bold text-zinc-200 cursor-pointer"
                              aria-label={`Tambah 1 kill Slot ${item.slot}`}
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <span className="tabular-nums">{item.kills}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {engineSource === 'rust_onnx' ? (
                          <button
                            type="button"
                            onClick={() => handleRustManualOverride(item, { toggleEliminated: true })}
                            className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold transition cursor-pointer whitespace-nowrap ${
                              item.eliminated
                                ? 'bg-rose-500/18 hover:bg-rose-500/30 text-rose-300'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/28 text-emerald-300'
                            }`}
                            title="Klik untuk tukar ALIVE / OUT terus di Rust Engine & OBS"
                          >
                            {item.eliminated ? `OUT · #${item.elimRank || '?'}` : 'ALIVE'}
                          </button>
                        ) : item.eliminated ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/18 text-rose-300 font-mono text-[10px] font-semibold whitespace-nowrap">
                            OUT · #{item.elimRank || '?'}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-semibold whitespace-nowrap">
                            ALIVE
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Side Live Standing Preview synced 1:1 with Stage HUD (ELM + PTS) */}
        <div className="bg-[#1c1c1f] border border-white/[0.055] rounded-[20px] overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-200 tracking-wide whitespace-nowrap">
              Ringkasan Stage · M{activeMatchIdx + 1}
            </span>
            <button
              type="button"
              onClick={() => pushTrackedToStandings(true)}
              disabled={sortedTracked.length === 0}
              className="h-7 px-3 rounded-full bg-emerald-500/18 hover:bg-emerald-500/30 disabled:opacity-40 text-[11px] font-semibold text-emerald-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              title="Tolak semua bacaan tracker Match aktif terus ke Side Live Standing & OBS Stage"
            >
              <Zap className="w-3 h-3" />
              <span>Sync</span>
            </button>
          </div>
          {stageStandings.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Tiada senarai pasukan dalam Sheets lagi.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[340px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-black/25 text-[10px] font-mono uppercase text-zinc-500 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 w-10 text-center whitespace-nowrap">Rank</th>
                    <th className="px-3 py-2 whitespace-nowrap">Team</th>
                    <th className="px-3 py-2 text-center whitespace-nowrap">ELM</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">PTS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {stageStandings.map((team, rIdx) => (
                    <tr
                      key={team.id}
                      className={team.eliminated ? 'opacity-55 bg-black/20' : 'hover:bg-white/[0.02]'}
                    >
                      <td className="px-3 py-1.5 font-mono font-bold text-center text-zinc-300 tabular-nums">
                        {rIdx + 1}
                      </td>
                      <td className="px-3 py-1.5 font-bold text-white truncate max-w-[170px]">
                        <span className={team.eliminated ? 'line-through text-zinc-400' : ''}>
                          {team.teamTag || team.teamName}
                        </span>
                        <span className="ml-1.5 text-[10px] font-mono text-zinc-500">
                          #{String(team.slot).padStart(2, '0')}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 font-mono font-bold text-center text-zinc-200 tabular-nums">
                        {team.disqualified ? '-' : team.kills}
                      </td>
                      <td className="px-3 py-1.5 font-mono font-black text-right text-[#D7FF00] tabular-nums">
                        {team.disqualified ? 'DISQ' : team.totalPts}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-xs font-black text-white uppercase tracking-wider">Log Sensor &amp; Peristiwa</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !forensicEnabled;
                  setForensicEnabled(next);
                  forensicRecorderRef.current?.setEnabled(next);
                }}
                className={`h-7 px-2 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  forensicEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-800 border-white/10 text-zinc-400'
                }`}
                title="Hidupkan/matikan Flight Recorder forensik (auto-snapshot gambar + log ditolak)"
              >
                <ShieldAlert className="w-3 h-3" />
                <span>Forensik: {forensicEnabled ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const rec = forensicRecorderRef.current;
                    if (!rec) {
                      appendLog('warn', 'Forensik Recorder belum bersedia.');
                      return;
                    }
                    const payload = buildForensicDebugPayload();
                    const { filename, blob, entryCount } = rec.buildZipBlob(payload);
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = filename;
                    a.style.display = 'none';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
                    appendLog('info', `Export Forensik .zip siap (${entryCount} fail: report + summary + frames/crops).`);
                  } catch (err) {
                    appendLog('error', `Gagal muat turun Forensik .zip: ${err?.message || err}`);
                  }
                }}
                className="h-7 px-2.5 rounded-md bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/45 text-[10px] font-black text-[#D7FF00] inline-flex items-center gap-1 cursor-pointer"
                title="Muat turun 1 fail .zip lengkap: forensic-report.json + summary.txt + semua gambar skrin & crop kad"
              >
                <Download className="w-3 h-3" />
                <span>Forensik .zip</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showForensicDiskDrawer;
                  setShowForensicDiskDrawer(next);
                  if (next) refreshForensicDiskSessions();
                }}
                className="h-7 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                title="Lihat & muat turun sesi log forensik yang tersimpan selamat di cakera PC (%APPDATA%)"
              >
                <Eye className="w-3 h-3 text-amber-300" />
                <span>Sesi Disk</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const payload = buildForensicDebugPayload();
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
                    setDebugCopied(true);
                    window.setTimeout(() => setDebugCopied(false), 2000);
                  } catch {
                    appendLog('warn', 'Gagal salin ke clipboard — guna Export .json di sebelah.');
                  }
                }}
                className="h-7 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                title="Salin JSON forensik lengkap (Sheets vs Enjin + metrik kad + raw OCR) untuk terus paste ke AI"
              >
                {debugCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-sky-400" />}
                <span>{debugCopied ? 'Disalin!' : 'Salin Debug'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSnapshotFrames}
                className="h-7 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                title="Muat turun gambar frame tepat (1280px .jpg) yang dilihat enjin OCR untuk dihantar ke AI"
              >
                <Camera className="w-3 h-3 text-emerald-400" />
                <span>Frame .jpg</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const payload = buildForensicDebugPayload();
                  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `scrimhub-debug-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="h-7 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                title="Muat turun fail forensik lengkap (.json)"
              >
                <Download className="w-3 h-3 text-[#D7FF00]" />
                <span>.json</span>
              </button>
            </div>
          </div>

          {/* Forensic Flight Recorder stats & filter bar */}
          {(() => {
            void forensicTick;
            const rec = forensicRecorderRef.current;
            const fStats = rec ? rec.getStats() : { totalEvents: 0, rejectedCount: 0, commitCount: 0, statusCount: 0, adbCount: 0, frameCount: 0, cropCount: 0, diskFolderPath: '' };
            const filteredForensic = forensicFilter === 'SIMPLE' ? [] : rec ? rec.getRecentEvents(220, forensicFilter) : [];
            return (
              <>
                <div className="px-3 py-2 border-b border-white/[0.06] bg-white/[0.015] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { id: 'ALL', label: `Semua (${fStats.totalEvents})` },
                      { id: 'REJECTED', label: `Ditolak (${fStats.rejectedCount})`, danger: fStats.rejectedCount > 0 },
                      { id: 'OVERLAY', label: `Overlay & Rank (${(fStats.overlayCount || 0) + (fStats.sideRankingCount || 0)})` },
                      { id: 'COMMIT', label: `Commit (${fStats.commitCount})` },
                      { id: 'STATUS', label: `Status/OUT (${fStats.statusCount})` },
                      { id: 'ADB', label: `ADB/Fizik (${fStats.adbCount})` },
                      { id: 'SIMPLE', label: `Log Ringkas (${eventLog.length})` },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setForensicFilter(tab.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${
                          forensicFilter === tab.id
                            ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                            : tab.danger
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400 flex items-center gap-2">
                    <span>{fStats.frameCount} skrin · {fStats.cropCount} crop</span>
                    {fStats.diskFolderPath ? (
                      <span className="text-emerald-400/90" title={fStats.diskFolderPath}>● Disk Auto-Save</span>
                    ) : null}
                  </div>
                </div>

                {showForensicDiskDrawer && (
                  <div className="px-3 py-2.5 border-b border-white/[0.08] bg-[#0B0B10] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10px] font-mono text-zinc-300 truncate" title={forensicDiskInfo.rootDir}>
                        Folder Cakera: <span className="text-[#D7FF00]">{forensicDiskInfo.rootDir || '%APPDATA%\\my.rykhor.scrimhub.overlay\\forensic-logs'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={refreshForensicDiskSessions}
                        className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-[10px] font-bold text-zinc-200 cursor-pointer"
                      >
                        Segar Semula
                      </button>
                    </div>
                    {forensicDiskInfo.sessions.length === 0 ? (
                      <p className="text-[11px] text-zinc-500">Tiada sesi cakera ditemui lagi.</p>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {forensicDiskInfo.sessions.map((s) => (
                          <div
                            key={s.matchId}
                            className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06] text-[10px] font-mono"
                          >
                            <div className="truncate text-zinc-200">
                              <span className="font-bold text-white">{s.matchId}</span>
                              <span className="text-zinc-400 ml-2">
                                {s.eventCount} evt · {s.rejectedCount} ditolak · {s.frameCount} skrin · {Math.max(1, Math.round((s.sizeBytes || 0) / 1024))} KB
                              </span>
                            </div>
                            <a
                              href={`http://127.0.0.1:3030/api/forensic/export/${encodeURIComponent(s.matchId)}`}
                              download={`scrimhub-forensic-${s.matchId}.zip`}
                              className="px-2 py-0.5 rounded bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/40 text-[#D7FF00] font-bold shrink-0"
                            >
                              .zip
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-3 space-y-1.5 overflow-y-auto max-h-[300px] font-mono text-[11px]">
                  {forensicFilter === 'SIMPLE' ? (
                    eventLog.length === 0 ? (
                      <p className="text-zinc-500 text-center py-6 font-sans text-xs">
                        Semua perubahan kill, status team mati &amp; amaran sensor akan direkodkan di sini.
                      </p>
                    ) : (
                      eventLog.map((ev) => (
                        <div
                          key={ev.id}
                          className={`px-2 py-1 rounded border ${
                            ev.kind === 'error'
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                              : ev.kind === 'elim'
                              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                              : ev.kind === 'warn'
                              ? 'bg-amber-500/5 border-amber-500/20 text-amber-300'
                              : 'bg-white/[0.02] border-white/[0.05] text-zinc-300'
                          }`}
                        >
                          <span className="text-zinc-500 mr-2">[{ev.time}]</span>
                          <span>{ev.msg}</span>
                        </div>
                      ))
                    )
                  ) : filteredForensic.length === 0 ? (
                    <p className="text-zinc-500 text-center py-6 font-sans text-xs">
                      Tiada rekod forensik untuk penapis ini lagi. Mulakan Live Capture atau Video Replay.
                    </p>
                  ) : (
                    filteredForensic.map((fe) => {
                      const isRej = fe.category === 'KILL_REJECTED' || fe.priority === 'high';
                      const isCommit = fe.category === 'KILL_COMMIT';
                      const hasImg = Boolean(fe.frameFile || fe.cropFile);
                      return (
                        <button
                          key={fe.seq}
                          type="button"
                          onClick={() => setForensicPreviewEvt(fe)}
                          className={`w-full text-left px-2 py-1.5 rounded border flex items-center justify-between gap-2 transition cursor-pointer ${
                            isRej
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-100 hover:bg-rose-500/15'
                              : isCommit
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100 hover:bg-emerald-500/15'
                              : 'bg-white/[0.02] border-white/[0.06] text-zinc-300 hover:bg-white/[0.05]'
                          }`}
                        >
                          <div className="min-w-0 truncate">
                            <span className="text-zinc-500 mr-1.5">#{fe.seq}</span>
                            <span className="text-zinc-400 mr-1.5">{String(fe.ts || '').slice(11, 19)}</span>
                            <span className="px-1 py-0.5 rounded bg-black/40 text-[9px] font-bold uppercase mr-1.5">
                              {fe.reasonCode || fe.action}
                            </span>
                            {fe.slot != null ? (
                              <span className="text-[#D7FF00] font-bold mr-1.5">S{String(fe.slot).padStart(2, '0')}</span>
                            ) : null}
                            <span>{fe.message}</span>
                          </div>
                          {hasImg ? (
                            <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-[9px] font-bold text-sky-300">
                              <Camera className="w-2.5 h-2.5" />
                              <span>Foto</span>
                            </span>
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>

                {forensicPreviewEvt && (
                  <div
                    className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setForensicPreviewEvt(null)}
                  >
                    <div
                      className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#101015] border border-white/15 p-4 space-y-3 shadow-2xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 text-xs font-black text-white">
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 font-mono text-[10px]">
                              {forensicPreviewEvt.reasonCode || forensicPreviewEvt.action}
                            </span>
                            {forensicPreviewEvt.slot != null && (
                              <span className="text-[#D7FF00]">Slot #{String(forensicPreviewEvt.slot).padStart(2, '0')}</span>
                            )}
                            <span className="text-zinc-400 font-mono text-[10px]">#{forensicPreviewEvt.seq} · {forensicPreviewEvt.ts}</span>
                          </div>
                          <p className="text-xs text-zinc-200">{forensicPreviewEvt.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setForensicPreviewEvt(null)}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
                          aria-label="Tutup pratonton forensik"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="md:col-span-2 rounded-xl bg-black/50 border border-white/10 p-2 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-zinc-400">
                            Skrin Sebenar ({forensicPreviewEvt.frameFile || 'Tiada gambar'})
                          </div>
                          {rec?.getFrameDataUrl(forensicPreviewEvt.frameFile) ? (
                            <img
                              src={rec.getFrameDataUrl(forensicPreviewEvt.frameFile)}
                              alt="Full frame snapshot"
                              className="w-full rounded border border-white/10"
                            />
                          ) : (
                            <div className="py-10 text-center text-xs text-zinc-500">Tiada snapshot skrin penuh untuk peristiwa ini.</div>
                          )}
                        </div>
                        <div className="rounded-xl bg-black/50 border border-white/10 p-2 space-y-2">
                          <div className="text-[10px] font-bold uppercase text-zinc-400">
                            Zoom Kad ({forensicPreviewEvt.cropFile || 'Tiada crop'})
                          </div>
                          {rec?.getCropDataUrl(forensicPreviewEvt.cropFile) ? (
                            <img
                              src={rec.getCropDataUrl(forensicPreviewEvt.cropFile)}
                              alt="Card crop snapshot"
                              className="w-full rounded border border-[#D7FF00]/40"
                            />
                          ) : (
                            <div className="py-6 text-center text-xs text-zinc-500">Tiada crop kad.</div>
                          )}
                          <div className="text-[10px] font-mono text-zinc-300 space-y-1 pt-1 border-t border-white/10">
                            <div>Sebelum: <span className="text-white">{String(forensicPreviewEvt.before ?? '-')}</span></div>
                            <div>Selepas/Bacaan: <span className="text-[#D7FF00]">{String(forensicPreviewEvt.after ?? '-')}</span></div>
                            {forensicPreviewEvt.simNowMs != null && (
                              <div>Masa Replay: <span className="text-sky-300">{(forensicPreviewEvt.simNowMs / 1000).toFixed(2)}s</span></div>
                            )}
                          </div>
                        </div>
                      </div>

                      <pre className="p-2.5 rounded-xl bg-black/70 border border-white/10 text-[10px] font-mono text-zinc-300 overflow-x-auto max-h-44">
                        {JSON.stringify(forensicPreviewEvt, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
      </div>
    </div>
  );
}
