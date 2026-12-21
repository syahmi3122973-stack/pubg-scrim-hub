import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Eye,
  Monitor,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Video,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  EMULATOR_CROP_PRESETS,
  computeSpectatorGridLayout,
  createSpectatorWorker,
  evaluateCaptureSensorHealth,
  playSensorTone,
  scanSpectatorCanvas,
} from './liveSpectatorCapture';

const CROP_STORAGE_KEY = 'scrimhub_live_capture_crops_v1';

function loadSavedCrops() {
  try {
    const raw = window.localStorage.getItem(CROP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        A: parsed?.A || { ...EMULATOR_CROP_PRESETS.gameloop_win },
        B: parsed?.B || { ...EMULATOR_CROP_PRESETS.bluestacks_win },
      };
    }
  } catch {
    // ignore storage read errors
  }
  return {
    A: { ...EMULATOR_CROP_PRESETS.gameloop_win },
    B: { ...EMULATOR_CROP_PRESETS.bluestacks_win },
  };
}

function drawCalibrationOverlay(overlayCanvas, crop, lastScan) {
  if (!overlayCanvas) return;
  const ctx = overlayCanvas.getContext('2d');
  const { width, height } = overlayCanvas;
  ctx.clearRect(0, 0, width, height);
  if (!width || !height) return;

  const layout = computeSpectatorGridLayout(width, height, crop);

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
      const label = `#${card.slot || '?'} • ${card.totalKills ?? 0}K${isElim ? ' • OUT' : ''}`;
      ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = isElim ? 'rgba(159, 18, 57, 0.92)' : 'rgba(6, 78, 59, 0.9)';
      ctx.fillRect(rect.x + 4, rect.y + 4, tw, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, rect.x + 10, rect.y + 18);
    }
  }
}

export default function LiveCapturePanel({
  rows = [],
  activeMatchIdx = 0,
  bridgeConnected = false,
  onApplyLiveCaptureUpdate,
  onSensorSummaryChange,
}) {
  const [crops, setCrops] = useState(loadSavedCrops);
  const [showFineCrop, setShowFineCrop] = useState({ A: false, B: false });
  const [captureMode, setCaptureMode] = useState('dual'); // 'dual' | 'single'
  const [syncMode, setSyncMode] = useState('preview'); // 'preview' | 'live'
  const [isRunning, setIsRunning] = useState(false);
  const [autoPauseOnError, setAutoPauseOnError] = useState(true);
  const [audioAlerts, setAudioAlerts] = useState(true);
  const [intervalMs, setIntervalMs] = useState(1500);
  const [sensorAlertBanner, setSensorAlertBanner] = useState('');
  const [eventLog, setEventLog] = useState([]);

  const [sourceMeta, setSourceMeta] = useState({
    A: {
      streamActive: false,
      width: 0,
      height: 0,
      occupiedCount: 0,
      detectedSlots: [],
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
      remainingTeams: null,
      lastScanReason: '',
      frozenSeconds: 0,
      lastScanAt: 0,
    },
  });

  const [trackedSlots, setTrackedSlots] = useState({});

  const videoRefs = useRef({ A: null, B: null });
  const overlayRefs = useRef({ A: null, B: null });
  const streamsRef = useRef({ A: null, B: null });
  const workCanvasRefs = useRef({ A: null, B: null });
  const workerRef = useRef(null);
  const slotCacheRefs = useRef({ A: new Map(), B: new Map() });
  const sigRefs = useRef({ A: { sig: null, unchangedSince: 0 }, B: { sig: null, unchangedSince: 0 } });
  const lastScanRefs = useRef({ A: null, B: null });
  const stabilityRef = useRef({});
  const elimCountRef = useRef(0);
  const prevHealthRef = useRef('ready');
  const scanningLockRef = useRef(false);

  const cropsRef = useRef(crops);
  const rowsRef = useRef(rows);
  const syncModeRef = useRef(syncMode);
  const isRunningRef = useRef(isRunning);

  useEffect(() => {
    cropsRef.current = crops;
    rowsRef.current = rows;
    syncModeRef.current = syncMode;
    isRunningRef.current = isRunning;
  }, [crops, rows, syncMode, isRunning]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CROP_STORAGE_KEY, JSON.stringify(crops));
    } catch {
      // ignore storage errors
    }
    drawCalibrationOverlay(overlayRefs.current.A, crops.A, lastScanRefs.current.A);
    drawCalibrationOverlay(overlayRefs.current.B, crops.B, lastScanRefs.current.B);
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
        rows,
        bridgeConnected,
        mode: captureMode,
      }),
    [sourceMeta, rows, bridgeConnected, captureMode]
  );

  useEffect(() => {
    onSensorSummaryChange?.({
      isRunning,
      overall: health.overall,
      canRun: health.canRun,
      activeStreams: (sourceMeta.A.streamActive ? 1 : 0) + (sourceMeta.B.streamActive ? 1 : 0),
    });
  }, [isRunning, health.overall, health.canRun, sourceMeta.A.streamActive, sourceMeta.B.streamActive, onSensorSummaryChange]);

  // Mid-game failure detector: if health drops from ok -> blocked while running, alert admin cleanly
  useEffect(() => {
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
  }, [health, isRunning, autoPauseOnError, audioAlerts, appendLog]);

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
      streamsSnap.A?.getTracks().forEach((t) => t.stop());
      streamsSnap.B?.getTracks().forEach((t) => t.stop());
      workerRef.current?.terminate?.().catch(() => {});
      workerRef.current = null;
    };
  }, []);

  const ensureWorker = useCallback(async () => {
    if (!workerRef.current) {
      workerRef.current = await createSpectatorWorker();
    }
    return workerRef.current;
  }, []);

  const processOneSource = useCallback(async (slotKey) => {
    const video = videoRefs.current[slotKey];
    const stream = streamsRef.current[slotKey];
    if (!video || !stream || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      stopSourceStream(slotKey, `Sumber ${slotKey} terputus (track stopped). Pilih semula tingkap emulator.`);
      return null;
    }

    let wCanvas = workCanvasRefs.current[slotKey];
    if (!wCanvas) {
      wCanvas = document.createElement('canvas');
      workCanvasRefs.current[slotKey] = wCanvas;
    }
    // Keep max width cleanly around 1280px so 16:9 captures run fast (<180ms/source)
    const scale = video.videoWidth > 1280 ? 1280 / video.videoWidth : 1;
    wCanvas.width = Math.round(video.videoWidth * scale);
    wCanvas.height = Math.round(video.videoHeight * scale);
    const wCtx = wCanvas.getContext('2d', { willReadFrequently: true });
    wCtx.drawImage(video, 0, 0, wCanvas.width, wCanvas.height);

    const worker = await ensureWorker();
    const crop = cropsRef.current[slotKey];
    const hasCachedAll = slotCacheRefs.current[slotKey].size >= 6;
    const scan = await scanSpectatorCanvas(wCanvas, crop, worker, {
      slotCacheByCell: slotCacheRefs.current[slotKey],
      skipSlotOcrIfCached: hasCachedAll,
    });
    lastScanRefs.current[slotKey] = scan;

    // Sync overlay canvas dimensions & draw HUD grid box indicators
    const ov = overlayRefs.current[slotKey];
    if (ov) {
      if (ov.width !== wCanvas.width || ov.height !== wCanvas.height) {
        ov.width = wCanvas.width;
        ov.height = wCanvas.height;
      }
      drawCalibrationOverlay(ov, crop, scan);
    }

    // Track freeze duration
    const now = Date.now();
    const sigState = sigRefs.current[slotKey];
    let frozenSeconds = 0;
    if (sigState.sig === scan.diag?.signature) {
      if (!sigState.unchangedSince) sigState.unchangedSince = now;
      frozenSeconds = Math.round((now - sigState.unchangedSince) / 1000);
    } else {
      sigState.sig = scan.diag?.signature;
      sigState.unchangedSince = now;
    }

    const detectedSlots = scan.cards.filter((c) => c.isOccupied && c.slot).map((c) => c.slot);
    setSourceMeta((prev) => ({
      ...prev,
      [slotKey]: {
        streamActive: true,
        width: video.videoWidth,
        height: video.videoHeight,
        occupiedCount: scan.occupiedCount,
        detectedSlots,
        remainingTeams: scan.remainingTeams,
        lastScanReason: scan.reason,
        frozenSeconds,
        lastScanAt: now,
      },
    }));

    return { slotKey, scan };
  }, [ensureWorker, stopSourceStream]);

  const applyStabilityAndSync = useCallback(
    (scanResults) => {
      const validResults = scanResults.filter((r) => r && r.scan?.ok);
      if (validResults.length === 0) return;

      const rowBySlot = new Map(
        (rowsRef.current || [])
          .filter((r) => !r?.hidden)
          .map((r, idx) => [Number(r?.slot) || idx + 1, r])
      );

      // Estimate total squads participating in match from Sheets or visible slots
      const totalSquads = Math.max(
        rowBySlot.size || 20,
        Object.keys(stabilityRef.current).length
      );

      const nextTracked = { ...trackedSlots };
      const batchUpdates = [];
      let didUpdate = false;

      for (const { slotKey, scan } of validResults) {
        for (const card of scan.cards) {
          if (!card.isOccupied || !card.slot) continue;
          const slotNum = Number(card.slot);
          const sheetRow = rowBySlot.get(slotNum);
          const prevSt = stabilityRef.current[slotNum] || {
            kills: Number(sheetRow?.kills) || 0,
            pendingKills: null,
            pendingKillsCount: 0,
            eliminated: Boolean(sheetRow?.eliminated),
            elimRank: Number(sheetRow?.rank) || null,
            pendingElimFrames: 0,
            source: slotKey,
          };

          // Respect manual lock on a row
          if (sheetRow?.locked) {
            stabilityRef.current[slotNum] = { ...prevSt, source: slotKey };
            continue;
          }

          let nextKills = prevSt.kills;
          // Monotonic anti-glitch consensus: require 2 consistent non-decreasing scans before updating kills
          if (card.totalKills > prevSt.kills && card.totalKills <= 45) {
            if (prevSt.pendingKills === card.totalKills) {
              prevSt.pendingKillsCount += 1;
            } else {
              prevSt.pendingKills = card.totalKills;
              prevSt.pendingKillsCount = 1;
            }
            if (prevSt.pendingKillsCount >= 2) {
              nextKills = card.totalKills;
              prevSt.pendingKills = null;
              prevSt.pendingKillsCount = 0;
              didUpdate = true;
              batchUpdates.push({
                slot: slotNum,
                rowId: sheetRow?.id || null,
                kills: nextKills,
                newlyEliminated: false,
                elimRank: prevSt.elimRank,
              });
              appendLog(
                'info',
                `Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}): ${prevSt.kills} → ${nextKills} Kills`
              );
            }
          } else {
            prevSt.pendingKills = null;
            prevSt.pendingKillsCount = 0;
          }

          let nextEliminated = prevSt.eliminated;
          let nextElimRank = prevSt.elimRank;

          if (!prevSt.eliminated && card.isEliminated) {
            prevSt.pendingElimFrames += 1;
            if (prevSt.pendingElimFrames >= 2) {
              nextEliminated = true;
              elimCountRef.current += 1;

              // Calculate descending placement from Team YY HUD or remaining active count
              const usedRanks = new Set(
                (rowsRef.current || [])
                  .map((r) => Number(r?.rank))
                  .filter((n) => Number.isFinite(n) && n >= 1)
              );
              let candidateRank =
                scan.remainingTeams && scan.remainingTeams >= 1 && scan.remainingTeams < totalSquads
                  ? scan.remainingTeams + 1
                  : Math.max(2, totalSquads - elimCountRef.current + 1);
              while (usedRanks.has(candidateRank) && candidateRank > 2) {
                candidateRank -= 1;
              }
              nextElimRank = candidateRank;
              didUpdate = true;
              batchUpdates.push({
                slot: slotNum,
                rowId: sheetRow?.id || null,
                kills: nextKills,
                newlyEliminated: true,
                elimRank: nextElimRank,
              });
              appendLog(
                'elim',
                `ELIMINATED: Slot #${String(slotNum).padStart(2, '0')} (${sheetRow?.teamName || 'Team'}) • Rank #${nextElimRank} • ${nextKills} Kills`
              );
              if (audioAlerts) playSensorTone('elim');
            }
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
          stabilityRef.current[slotNum] = updatedState;
          nextTracked[slotNum] = {
            slot: slotNum,
            teamName: sheetRow?.teamName || `SLOT #${String(slotNum).padStart(2, '0')}`,
            source: slotKey,
            kills: nextKills,
            eliminated: nextEliminated,
            elimRank: nextElimRank,
            matchedSheet: Boolean(sheetRow),
          };
        }
      }

      setTrackedSlots(nextTracked);
      if (didUpdate && syncModeRef.current === 'live' && batchUpdates.length > 0) {
        onApplyLiveCaptureUpdate?.(batchUpdates);
      }
    },
    [trackedSlots, appendLog, audioAlerts, onApplyLiveCaptureUpdate]
  );

  const runSingleCaptureCycle = useCallback(async () => {
    if (scanningLockRef.current) return;
    scanningLockRef.current = true;
    try {
      const tasks = [];
      if (streamsRef.current.A) tasks.push(processOneSource('A'));
      if (captureMode === 'dual' && streamsRef.current.B) tasks.push(processOneSource('B'));
      if (tasks.length === 0) return;
      const results = await Promise.all(tasks);
      applyStabilityAndSync(results);
    } catch (err) {
      const msg = `Ralat kitaran imbasan: ${err?.message || 'Ralat tidak diketahui'}`;
      setSensorAlertBanner(msg);
      appendLog('error', msg);
    } finally {
      scanningLockRef.current = false;
    }
  }, [captureMode, processOneSource, applyStabilityAndSync, appendLog]);

  useEffect(() => {
    if (!isRunning) return undefined;
    const timer = window.setInterval(() => {
      runSingleCaptureCycle();
    }, Math.max(900, intervalMs));
    runSingleCaptureCycle();
    return () => window.clearInterval(timer);
  }, [isRunning, intervalMs, runSingleCaptureCycle]);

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
          frameRate: { ideal: 5, max: 10 },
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

  const handleResetTracker = () => {
    stabilityRef.current = {};
    elimCountRef.current = 0;
    slotCacheRefs.current.A.clear();
    slotCacheRefs.current.B.clear();
    setTrackedSlots({});
    setSensorAlertBanner('');
    appendLog('warn', `Tracker Match ${activeMatchIdx + 1} direset.`);
  };

  const sortedTracked = useMemo(
    () => Object.values(trackedSlots).sort((a, b) => a.slot - b.slot),
    [trackedSlots]
  );

  const renderSourceCard = (slotKey, title, subtitle) => {
    const meta = sourceMeta[slotKey];
    const crop = crops[slotKey];
    const status = slotKey === 'A' ? health.aStatus : health.bStatus;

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
                    ? `LOCKED • ${meta.occupiedCount} KAD`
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
              <button
                type="button"
                onClick={() => stopSourceStream(slotKey)}
                className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 border border-white/[0.08] text-zinc-300 hover:text-rose-200 text-xs font-semibold transition cursor-pointer"
              >
                Putus
              </button>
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
            <div className="text-center px-4 py-8 space-y-2">
              <Video className="w-7 h-7 text-zinc-600 mx-auto" />
              <p className="text-xs font-semibold text-zinc-400">
                Tiada tangkapan aktif — tekan <strong className="text-zinc-200">Pilih Tingkap</strong> di atas dan pilih tingkap GameLoop / BlueStacks.
              </p>
            </div>
          )}
          {meta.streamActive && (
            <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-white/10 text-[10px] font-mono text-zinc-300">
              {meta.width}×{meta.height} {meta.remainingTeams ? `• Team ${meta.remainingTeams}` : ''}
              {meta.frozenSeconds >= 5 ? ` • Beku ${meta.frozenSeconds}s` : ''}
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
      {/* Header & Dual/Single Selector */}
      <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Radio className={`w-4 h-4 ${isRunning ? 'text-emerald-400 animate-pulse' : 'text-[#D7FF00]'}`} />
            <h2 className="text-sm font-black text-white tracking-tight">
              LIVE EMULATOR CAPTURE — AUTO KILL, RANK &amp; ELIMINATION
            </h2>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Tangkap skrin <strong className="text-zinc-200">GameLoop + BlueStacks</strong> serentak dalam Match {activeMatchIdx + 1}. Sensor kesihatan menyemak skrin &amp; memberi amaran serta-merta jika ada kegagalan mid-game.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-black border border-white/10">
            <button
              type="button"
              onClick={() => setCaptureMode('dual')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                captureMode === 'dual' ? 'bg-[#D7FF00] text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Dual Emulator (A+B)
            </button>
            <button
              type="button"
              onClick={() => setCaptureMode('single')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                captureMode === 'single' ? 'bg-[#D7FF00] text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              1 Emulator
            </button>
          </div>
          {captureMode === 'dual' && (
            <button
              type="button"
              onClick={handleSwapSources}
              className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Tukar A↔B</span>
            </button>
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

      {/* Dual Video Viewports */}
      <div className={`grid gap-4 ${captureMode === 'dual' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
        {renderSourceCard('A', 'Sumber A — Skrin Atas (Emulator 1)', 'Contoh: GameLoop memaparkan Slot #03 – #13')}
        {captureMode === 'dual' &&
          renderSourceCard('B', 'Sumber B — Skrin Bawah (Emulator 2)', 'Contoh: BlueStacks memaparkan Slot #14 – #22')}
      </div>

      {/* Execution Control Bar */}
      <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-black border border-white/10">
            <button
              type="button"
              onClick={() => setSyncMode('preview')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                syncMode === 'preview' ? 'bg-sky-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Sahaja</span>
            </button>
            <button
              type="button"
              onClick={() => setSyncMode('live')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                syncMode === 'live' ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Auto-Sync Live ke OBS</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-zinc-400 pl-2">
            <span>Kadar Imbas:</span>
            <select
              value={intervalMs}
              onChange={(e) => setIntervalMs(Number(e.target.value) || 1500)}
              className="bg-[#141418] border border-white/10 rounded-lg px-2 py-1 text-xs text-white"
            >
              <option value={1000}>1.0s (Laju)</option>
              <option value={1500}>1.5s (Disyorkan)</option>
              <option value={2500}>2.5s (Jimat CPU)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetTracker}
            className="h-9 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-zinc-300 inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Tracker</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isRunning && !health.canRun) {
                const blocker = health.issues.find((i) => i.level === 'error')?.message || 'Sila sambung tingkap emulator dahulu.';
                setSensorAlertBanner(blocker);
                if (audioAlerts) playSensorTone('error');
                return;
              }
              setIsRunning((v) => !v);
              appendLog('info', !isRunning ? `Live Capture DIMULAKAN (${syncMode === 'live' ? 'AUTO-SYNC OBS' : 'PREVIEW'})` : 'Live Capture DIJEDA.');
            }}
            className={`h-9 px-4 rounded-lg text-xs font-black inline-flex items-center gap-1.5 transition cursor-pointer ${
              isRunning
                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                : health.canRun
                ? 'bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-rose-500/40'
            }`}
          >
            {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isRunning ? 'Henti / Jeda Capture' : 'Mula Live Capture'}</span>
          </button>
        </div>
      </div>

      {/* Live Detected Matrix + Activity Log */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-4">
        <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between">
            <span className="text-xs font-black text-white uppercase tracking-wider">
              Bacaan Slot Langsung ({sortedTracked.length} Slot Dikesan)
            </span>
            <span className="text-[11px] font-mono text-zinc-400">
              Mod: {syncMode === 'live' ? 'TOLAK KE OBS & SHEETS' : 'PREVIEW SAHAJA'}
            </span>
          </div>
          {sortedTracked.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Belum ada slot dikesan. Pilih tingkap emulator dan tekan <strong className="text-zinc-300">Test Sensor 1×</strong> atau <strong className="text-zinc-300">Mula Live Capture</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[340px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-black/40 text-[10px] font-mono uppercase text-zinc-400 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Slot</th>
                    <th className="px-3 py-2">Pasukan (Sheets)</th>
                    <th className="px-3 py-2">Sumber</th>
                    <th className="px-3 py-2 text-center">Kills</th>
                    <th className="px-3 py-2 text-right">Status / Rank</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {sortedTracked.map((item) => (
                    <tr key={item.slot} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-mono font-bold text-[#D7FF00]">
                        #{String(item.slot).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2 font-semibold text-white">
                        {item.teamName}
                        {!item.matchedSheet && (
                          <span className="ml-1.5 text-[10px] text-amber-400 font-normal">(Tiada di Sheets)</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-zinc-400">Skrin {item.source}</td>
                      <td className="px-3 py-2 font-mono font-bold text-center text-white">{item.kills}</td>
                      <td className="px-3 py-2 text-right">
                        {item.eliminated ? (
                          <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono text-[10px] font-bold">
                            OUT • #{item.elimRank || '?'}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[10px] font-bold">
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

        <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-xs font-black text-white uppercase tracking-wider">Log Sensor &amp; Peristiwa</span>
          </div>
          <div className="p-3 space-y-1.5 overflow-y-auto max-h-[340px] font-mono text-[11px]">
            {eventLog.length === 0 ? (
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
