import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Eye,
  EyeOff,
  Grid,
  Monitor,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Zap,
} from 'lucide-react';
import { createWorker } from 'tesseract.js';
import { readSpectatorCardIgnsByBands, readSpectatorCardSlot } from './liveSpectatorCapture';

const DEFAULT_ROI_OVERLAY = {
  remainingBox: { x: 0.055, y: 0.062, w: 0.115, h: 0.072 },
  teamCountBox: { x: 0.178, y: 0.062, w: 0.105, h: 0.072 },
  colsX: [0.044, 0.344, 0.644],
  rowsY: [0.155, 0.422, 0.689],
  cardW: 0.286,
  cardH: 0.244,
};

const RUST_API_BASE = 'http://127.0.0.1:3030';
const RUST_WS_URL = 'ws://127.0.0.1:3030/ws';

function formatAdbAnchorLabel(adbStatus) {
  if (!adbStatus) return 'IDLE';
  if (adbStatus.endgameLocked) return 'ENDGAME_LOCK';
  const anchor = String(adbStatus.currentAnchor || '').toUpperCase();
  if (anchor === 'TOP' || anchor === 'MID' || anchor === 'BOTTOM') return anchor;
  if (adbStatus.schedulerRunning) return String(adbStatus.sweepState || 'RUNNING').toUpperCase();
  return 'IDLE';
}

export default function RustOnnxEnginePanel({
  sheetRows = [],
  onTick,
  onAnomaly,
  onLog,
  onStatusChange,
  onErrorBanner,
}) {
  const [wsConnected, setWsConnected] = useState(false);
  const [engineOnline, setEngineOnline] = useState(false);
  const [windows, setWindows] = useState([]);
  const [selectedWindowId, setSelectedWindowId] = useState('');
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileName, setSelectedProfileName] = useState('');
  const [onnxTag, setOnnxTag] = useState('—');
  const [resultOnnxTag, setResultOnnxTag] = useState('');
  const [onnxLoaded, setOnnxLoaded] = useState(false);
  const [adbStatus, setAdbStatus] = useState(null);
  const [pendingAnomalies, setPendingAnomalies] = useState(0);
  const [cycleMs, setCycleMs] = useState(null);
  const [showPreview, setShowPreview] = useState(true);
  const [showRoiGrid, setShowRoiGrid] = useState(true);
  const [autoRoiConfig, setAutoRoiConfig] = useState(null);
  const [autoRoiBadge, setAutoRoiBadge] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewSize, setPreviewSize] = useState({ w: 0, h: 0 });
  const [previewErr, setPreviewErr] = useState('');
  const [lastTickMeta, setLastTickMeta] = useState({
    seq: 0,
    teamsAlive: null,
    playersRemaining: null,
    totalKills: 0,
    uiMode: 'SIDEBAR',
  });
  const [busyAction, setBusyAction] = useState('');
  const [diagSummary, setDiagSummary] = useState('');
  const [ignScanCount, setIgnScanCount] = useState(0);
  const [ignScanning, setIgnScanning] = useState(false);

  const lastTickAtRef = useRef(0);
  const previewBlobRef = useRef('');
  const previewImgRef = useRef(null);
  const ignWorkerRef = useRef(null);
  const ignCacheRef = useRef(new Map());
  const ignInFlightRef = useRef(false);
  const cardSlotsRef = useRef([]);
  const lastSeqRef = useRef(0);
  const scanLiveIgnsRef = useRef(null);
  const activeRoiOverlayRef = useRef(DEFAULT_ROI_OVERLAY);
  const sheetRowsRef = useRef(sheetRows);
  const onTickRef = useRef(onTick);
  const onAnomalyRef = useRef(onAnomaly);
  const onLogRef = useRef(onLog);
  const onStatusChangeRef = useRef(onStatusChange);
  const onErrorBannerRef = useRef(onErrorBanner);

  useEffect(() => {
    sheetRowsRef.current = sheetRows;
    onTickRef.current = onTick;
    onAnomalyRef.current = onAnomaly;
    onLogRef.current = onLog;
    onStatusChangeRef.current = onStatusChange;
    onErrorBannerRef.current = onErrorBanner;
  }, [sheetRows, onTick, onAnomaly, onLog, onStatusChange, onErrorBanner]);

  useEffect(() => {
    return () => {
      const w = ignWorkerRef.current;
      ignWorkerRef.current = null;
      if (w) {
        w.terminate?.().catch(() => {});
      }
    };
  }, []);

  const hydrateEngineMetadata = useCallback(async () => {
    try {
      const [snapRes, winRes, profRes] = await Promise.all([
        fetch(`${RUST_API_BASE}/api/engine/snapshot`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`${RUST_API_BASE}/api/capture/windows`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`${RUST_API_BASE}/api/calibration/profiles`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      if (snapRes?.ok && snapRes.snapshot) {
        const s = snapRes.snapshot;
        setEngineOnline(true);
        setOnnxLoaded(Boolean(s.onnxStatus?.loaded));
        setOnnxTag(s.onnxStatus?.versionTag || (s.onnxStatus?.loaded ? 'loaded' : 'tiada'));
        const resDom = s.onnxStatus?.domains?.RESULT_GOLD;
        setResultOnnxTag(resDom?.loaded ? resDom.versionTag : '');
        if (s.adbStatus) {
          setAdbStatus(s.adbStatus);
          if (s.adbStatus.activeWindowId) {
            setSelectedWindowId((prev) => prev || String(s.adbStatus.activeWindowId));
          }
        }
        const openAnoms = Array.isArray(s.anomalies)
          ? s.anomalies.filter((a) => a.resolvedValue == null).length
          : 0;
        setPendingAnomalies(openAnoms);
        if (Array.isArray(s.cardSlots)) {
          cardSlotsRef.current = s.cardSlots;
        }
        setLastTickMeta((prev) => ({
          ...prev,
          teamsAlive: s.teamsAlive ?? prev.teamsAlive,
          playersRemaining: s.playersRemaining ?? prev.playersRemaining,
          totalKills: s.totalConfirmedKills ?? prev.totalKills,
        }));
      } else {
        setEngineOnline(false);
      }

      if (winRes?.ok && Array.isArray(winRes.windows)) {
        setWindows(winRes.windows);
        setSelectedWindowId((prev) => {
          if (prev && winRes.windows.some((w) => String(w.id) === prev)) return prev;
          const gl = winRes.windows.find((w) => /gameloop|bluestacks|txgame/i.test(String(w.title || '')));
          return gl ? String(gl.id) : winRes.windows[0] ? String(winRes.windows[0].id) : '';
        });
      }

      if (profRes?.ok && Array.isArray(profRes.profiles)) {
        setProfiles(profRes.profiles);
        setSelectedProfileName((prev) =>
          prev && profRes.profiles.some((p) => p.profileName === prev)
            ? prev
            : profRes.profiles[0]?.profileName || ''
        );
      }
    } catch {
      setEngineOnline(false);
    }
  }, []);

  useEffect(() => {
    hydrateEngineMetadata();
    const poll = window.setInterval(hydrateEngineMetadata, 4000);
    return () => window.clearInterval(poll);
  }, [hydrateEngineMetadata]);

  // Persistent WebSocket subscription to Rust Pipeline B (`BROADCAST_TICK` & `ANOMALY_ALERT`)
  useEffect(() => {
    let closed = false;
    let ws = null;
    let retryTimer = null;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(RUST_WS_URL);
      } catch {
        setWsConnected(false);
        retryTimer = window.setTimeout(connect, 2200);
        return;
      }
      ws.onopen = () => {
        if (closed) return;
        setWsConnected(true);
        setEngineOnline(true);
        onLogRef.current?.('info', 'Rust ONNX Engine WS bersambung (ws://127.0.0.1:3030/ws).');
      };
      ws.onmessage = (ev) => {
        if (closed) return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === 'BROADCAST_TICK') {
            const now = performance.now();
            if (lastTickAtRef.current > 0) {
              setCycleMs(Math.round(now - lastTickAtRef.current));
            }
            lastTickAtRef.current = now;
            const tickSeq = Number(msg.seq) || 0;
            if (lastSeqRef.current > 0 && tickSeq < lastSeqRef.current) {
              ignCacheRef.current.clear();
              setIgnScanCount(0);
            }
            lastSeqRef.current = tickSeq;
            if (Array.isArray(msg.cardSlots)) {
              cardSlotsRef.current = msg.cardSlots;
              const hasNewSlot = msg.cardSlots.some(
                (sn) => Number(sn) >= 3 && Number(sn) <= 22 && !ignCacheRef.current.has(Number(sn))
              );
              if (hasNewSlot && !ignInFlightRef.current) {
                scanLiveIgnsRef.current?.({ force: false });
              }
            }
            setLastTickMeta({
              seq: tickSeq,
              teamsAlive: msg.teamsAlive ?? null,
              playersRemaining: msg.playersRemaining ?? null,
              totalKills: Number(msg.totalConfirmedKills) || 0,
              uiMode: msg.uiMode || 'SIDEBAR',
            });
            if (msg.endgameLocked) {
              setAdbStatus((prev) => (prev ? { ...prev, endgameLocked: true } : prev));
            }
            onTickRef.current?.(msg);
          } else if (msg?.type === 'ANOMALY_ALERT') {
            setPendingAnomalies((c) => c + 1);
            onAnomalyRef.current?.(msg);
          }
        } catch {
          // ignore malformed WS frames
        }
      };
      ws.onclose = () => {
        if (closed) return;
        setWsConnected(false);
        retryTimer = window.setTimeout(connect, 2200);
      };
      ws.onerror = () => {
        setWsConnected(false);
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      try {
        ws?.close();
      } catch {
        // ignore close error
      }
    };
  }, []);

  const schedulerRunning = Boolean(adbStatus?.schedulerRunning);
  const adbAnchorLabel = formatAdbAnchorLabel(adbStatus);

  const activeRoiOverlay = (() => {
    if (autoRoiConfig && Array.isArray(autoRoiConfig?.colsX) && Array.isArray(autoRoiConfig?.rowsY)) {
      return autoRoiConfig;
    }
    const chosen = profiles.find((p) => p.profileName === selectedProfileName);
    if (chosen?.roiConfigJson) {
      try {
        const parsed = JSON.parse(chosen.roiConfigJson);
        if (Array.isArray(parsed?.colsX) && Array.isArray(parsed?.rowsY)) return parsed;
      } catch {
        // fallback to default ROI overlay
      }
    }
    return DEFAULT_ROI_OVERLAY;
  })();

  useEffect(() => {
    activeRoiOverlayRef.current = activeRoiOverlay;
  }, [activeRoiOverlay]);

  const ensureIgnWorker = useCallback(async () => {
    if (!ignWorkerRef.current) {
      ignWorkerRef.current = await createWorker('eng');
    }
    return ignWorkerRef.current;
  }, []);

  const pushRosterIgnsToRust = useCallback(async (slotIgnMap) => {
    const activeRows = Array.isArray(sheetRowsRef.current) ? sheetRowsRef.current : [];
    const rowBySlot = new Map();
    activeRows.forEach((r, idx) => {
      const slot = Number(r?.slot) || idx + 1;
      if (slot >= 3 && slot <= 22) rowBySlot.set(slot, r);
    });
    const slots = new Set([...slotIgnMap.keys()]);
    const entries = [];
    slots.forEach((slot) => {
      if (slot < 3 || slot > 22) return;
      const r = rowBySlot.get(slot);
      const scanned = slotIgnMap.get(slot) || [];
      const sheetIgns = String(r?.players || '')
        .split(',')
        .map((s) => s.trim());
      const teamTag = String(r?.teamTag || '').trim().toUpperCase();
      const teamName = String(r?.teamName || '').trim().toUpperCase();
      const logoPath = String(r?.logoUrl || '').trim();
      for (let ri = 0; ri < 4; ri += 1) {
        const ign = String(scanned[ri] || '').trim() || String(sheetIgns[ri] || '').trim();
        entries.push({
          matchId: 'active-match',
          slotNumber: slot,
          rowIndex: ri,
          teamTag,
          teamName,
          teamLogoPath: logoPath,
          playerIgn: ign,
          priorOverallPoints: 0,
        });
      }
    });
    if (entries.length === 0) return 0;
    const res = await fetch(`${RUST_API_BASE}/api/engine/roster`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId: 'active-match', entries }),
    }).then((r) => r.json());
    return res?.ok ? slots.size : 0;
  }, []);

  const scanLiveIgnsFromPreview = useCallback(
    async ({ force = false } = {}) => {
      if (ignInFlightRef.current) return 0;
      const img = previewImgRef.current;
      if (!img || !img.naturalWidth || !img.naturalHeight) {
        if (force) {
          onLogRef.current?.('warn', 'Pratonton GameLoop belum sedia untuk imbas IGN.');
        }
        return 0;
      }

      const knownSlots = Array.isArray(cardSlotsRef.current) ? cardSlotsRef.current : [];
      const roi = activeRoiOverlayRef.current || DEFAULT_ROI_OVERLAY;
      const colsX = Array.isArray(roi.colsX) ? roi.colsX : DEFAULT_ROI_OVERLAY.colsX;
      const rowsY = Array.isArray(roi.rowsY) ? roi.rowsY : DEFAULT_ROI_OVERLAY.rowsY;
      const cardW = Number(roi.cardW) || DEFAULT_ROI_OVERLAY.cardW;
      const cardH = Number(roi.cardH) || DEFAULT_ROI_OVERLAY.cardH;
      const rowYRanges = Array.isArray(roi.playerRowY) && roi.playerRowY.length === 4
        ? roi.playerRowY
        : [
            { start: 0.05, end: 0.26 },
            { start: 0.27, end: 0.48 },
            { start: 0.49, end: 0.70 },
            { start: 0.71, end: 0.92 },
          ];

      const needCards = [];
      for (let cardIdx = 0; cardIdx < 9; cardIdx += 1) {
        const mappedSlot = Number(knownSlots[cardIdx]) || 0;
        const ry = Number(rowsY[Math.floor(cardIdx / 3)]) || 0;
        if (ry < 0.02 || ry + cardH > 0.99) continue;
        if (mappedSlot >= 3 && mappedSlot <= 22) {
          if (force || !ignCacheRef.current.has(mappedSlot)) {
            needCards.push({ cardIdx, slot: mappedSlot });
          }
        } else if (force) {
          needCards.push({ cardIdx, slot: 0 });
        }
      }
      if (needCards.length === 0) return 0;

      ignInFlightRef.current = true;
      setIgnScanning(true);
      let updatedSlots = 0;
      try {
        const fw = img.naturalWidth;
        const fh = img.naturalHeight;
        const off = document.createElement('canvas');
        off.width = fw;
        off.height = fh;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, fw, fh);

        const worker = await ensureIgnWorker();
        const updates = new Map();

        for (const item of needCards) {
          const r = Math.floor(item.cardIdx / 3);
          const c = item.cardIdx % 3;
          const rect = {
            x: Math.round((Number(colsX[c]) || 0) * fw),
            y: Math.round((Number(rowsY[r]) || 0) * fh),
            w: Math.round(cardW * fw),
            h: Math.round(cardH * fh),
          };
          if (rect.w < 40 || rect.h < 30) continue;

          // Estimate whether this card is dimmed (eliminated) so Tesseract uses the right threshold
          let brightCount = 0;
          let sampleCount = 0;
          const sd = ctx.getImageData(
            Math.max(0, Math.round(rect.x + rect.w * 0.16)),
            Math.max(0, Math.round(rect.y + rect.h * 0.06)),
            Math.max(4, Math.min(fw - rect.x, Math.round(rect.w * 0.48))),
            Math.max(4, Math.min(fh - rect.y, Math.round(rect.h * 0.88)))
          ).data;
          for (let i = 0; i < sd.length; i += 16) {
            const maxC = Math.max(sd[i], sd[i + 1], sd[i + 2]);
            sampleCount += 1;
            if (maxC >= 150) brightCount += 1;
          }
          const isDimmedCard = sampleCount > 0 && brightCount / sampleCount < 0.012;

          let slotNum = item.slot;
          if (!slotNum) {
            const readSlot = await readSpectatorCardSlot(worker, off, rect).catch(() => null);
            if (readSlot && readSlot >= 3 && readSlot <= 22) {
              slotNum = readSlot;
            }
          }
          if (!slotNum || slotNum < 3 || slotNum > 22) continue;

          // Align 4 exact row bands 1:1 with Rust playerKills[0..3] for accurate MVP attribution
          const bands = rowYRanges.map((rng) => ({
            y: rect.y + rect.h * (Number(rng?.start) || 0),
            h: rect.h * Math.max(0.08, (Number(rng?.end) || 0.25) - (Number(rng?.start) || 0)),
          }));
          const rawIgns = await readSpectatorCardIgnsByBands(worker, off, ctx, rect, bands, isDimmedCard);
          const prevIgns = ignCacheRef.current.get(slotNum) || ['', '', '', ''];
          const merged = [0, 1, 2, 3].map((idx) => {
            const fresh = String(rawIgns[idx] || '').trim();
            return fresh.length >= 2 ? fresh : String(prevIgns[idx] || '').trim();
          });
          if (merged.some((name) => name.length >= 2)) {
            ignCacheRef.current.set(slotNum, merged);
            updates.set(slotNum, merged);
          }
        }

        if (updates.size > 0) {
          updatedSlots = await pushRosterIgnsToRust(updates);
          setIgnScanCount(ignCacheRef.current.size);
          onLogRef.current?.(
            'info',
            `IGN terus dari GameLoop berjaya dikemas kini untuk ${updatedSlots} slot (jumlah cache: ${ignCacheRef.current.size}/20).`
          );
        } else if (force) {
          onLogRef.current?.('warn', 'Tiada IGN baru dijumpai pada skrin semasa (pastikan papan 3×3 terbuka).');
        }
      } catch (err) {
        onLogRef.current?.('error', `Imbas IGN gagal: ${err?.message || err}`);
      } finally {
        ignInFlightRef.current = false;
        setIgnScanning(false);
      }
      return updatedSlots;
    },
    [ensureIgnWorker, pushRosterIgnsToRust]
  );

  useEffect(() => {
    scanLiveIgnsRef.current = scanLiveIgnsFromPreview;
  }, [scanLiveIgnsFromPreview]);

  const fetchPreviewFrame = useCallback(async () => {
    if (!selectedWindowId) return;
    try {
      const resp = await fetch(`${RUST_API_BASE}/api/capture/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ windowId: Number(selectedWindowId) }),
      });
      if (!resp.ok) {
        setPreviewErr('Tidak dapat tangkap bingkai tingkap (pastikan GameLoop tidak diminimize).');
        return;
      }
      const blob = await resp.blob();
      const nextUrl = URL.createObjectURL(blob);
      const prevUrl = previewBlobRef.current;
      previewBlobRef.current = nextUrl;
      setPreviewUrl(nextUrl);
      setPreviewErr('');
      if (prevUrl) URL.revokeObjectURL(prevUrl);
    } catch {
      setPreviewErr('Pratonton `xcap` gagal dihubungi (:3030).');
    }
  }, [selectedWindowId]);

  useEffect(() => {
    if (!showPreview || !engineOnline || !selectedWindowId) return undefined;
    fetchPreviewFrame();
    const timer = window.setInterval(fetchPreviewFrame, schedulerRunning ? 650 : 1200);
    return () => window.clearInterval(timer);
  }, [showPreview, engineOnline, selectedWindowId, schedulerRunning, fetchPreviewFrame]);

  useEffect(() => {
    return () => {
      if (previewBlobRef.current) {
        URL.revokeObjectURL(previewBlobRef.current);
        previewBlobRef.current = '';
      }
    };
  }, []);

  useEffect(() => {
    onStatusChangeRef.current?.({
      isRunning: schedulerRunning,
      overall: engineOnline && wsConnected && onnxLoaded ? 'ready' : engineOnline ? 'warn' : 'blocked',
      canRun: engineOnline && onnxLoaded && Boolean(selectedWindowId),
      activeStreams: schedulerRunning ? 1 : 0,
    });
  }, [schedulerRunning, engineOnline, wsConnected, onnxLoaded, selectedWindowId]);

  const syncSheetsRosterToRust = useCallback(async () => {
    const activeRows = Array.isArray(sheetRows) ? sheetRows : [];
    const entries = [];
    activeRows.forEach((r, idx) => {
      const slot = Number(r?.slot) || idx + 1;
      if (slot < 3 || slot > 22) return;
      const igns = String(r?.players || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const teamTag = String(r?.teamTag || '').trim().toUpperCase();
      const teamName = String(r?.teamName || '').trim().toUpperCase();
      const logoPath = String(r?.logoUrl || '').trim();
      for (let ri = 0; ri < 4; ri += 1) {
        const cachedIgns = ignCacheRef.current.get(slot) || [];
        const ign = String(igns[ri] || '').trim() || String(cachedIgns[ri] || '').trim();
        entries.push({
          matchId: 'active-match',
          slotNumber: slot,
          rowIndex: ri,
          teamTag,
          teamName,
          teamLogoPath: logoPath,
          playerIgn: ign,
          priorOverallPoints: 0,
        });
      }
    });
    if (entries.length === 0) return 0;
    const res = await fetch(`${RUST_API_BASE}/api/engine/roster`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId: 'active-match', entries }),
    }).then((r) => r.json());
    if (res?.ok) {
      onLogRef.current?.('info', `Roster & IGN Sheets disync ke Rust ONNX (${activeRows.length} pasukan).`);
      return activeRows.length;
    }
    return 0;
  }, [sheetRows]);

  const handleAutoDetectRoi = useCallback(async () => {
    if (!selectedWindowId) return null;
    setBusyAction('autoroi');
    try {
      const res = await fetch(`${RUST_API_BASE}/api/capture/auto-roi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ windowId: Number(selectedWindowId) }),
      }).then((r) => r.json());
      if (res?.ok && res.result?.detected && res.result.roiConfig) {
        setAutoRoiConfig(res.result.roiConfig);
        setAutoRoiBadge(`Auto ${res.result.colsFound}×${res.result.rowsFound}`);
        onLogRef.current?.(
          'info',
          `Auto-ROI berjaya kesan grid ${res.result.colsFound}×${res.result.rowsFound} (${res.result.frameWidth}×${res.result.frameHeight}).`
        );
        return res.result.roiConfig;
      }
      setAutoRoiBadge('Fallback ROI');
      onLogRef.current?.(
        'warn',
        'Auto-ROI belum jumpa papan 3×3 (buka tab Nearby/Scoreboard dalam GameLoop dahulu).'
      );
      return null;
    } catch (err) {
      onLogRef.current?.('error', `Auto-ROI gagal: ${err?.message || err}`);
      return null;
    } finally {
      setBusyAction('');
    }
  }, [selectedWindowId]);

  const handleStartScheduler = async () => {
    setBusyAction('start');
    onErrorBannerRef.current?.('');
    try {
      // 1. Always push latest Sheets team names + IGNs into Rust lobby_roster before starting
      await syncSheetsRosterToRust().catch(() => {});

      const chosenProfile = profiles.find((p) => p.profileName === selectedProfileName);
      let roiConfig = autoRoiConfig || undefined;
      if (chosenProfile?.roiConfigJson) {
        try {
          roiConfig = JSON.parse(chosenProfile.roiConfigJson);
        } catch {
          roiConfig = autoRoiConfig || undefined;
        }
      }
      // 2. If no custom profile saved, auto-detect 3x3 scoreboard boxes automatically (like Tesseract!)
      if (!roiConfig && selectedWindowId) {
        const detected = await handleAutoDetectRoi();
        if (detected) roiConfig = detected;
      }
      const body = {
        windowId: selectedWindowId ? Number(selectedWindowId) : undefined,
        teamsAlive: Number(lastTickMeta.teamsAlive) || 20,
      };
      if (roiConfig) body.roiConfig = roiConfig;

      const res = await fetch(`${RUST_API_BASE}/api/adb/scheduler/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());

      if (!res?.ok) {
        const msg = res?.error || 'Gagal mulakan Rust ONNX Scheduler.';
        onErrorBannerRef.current?.(msg);
        onLogRef.current?.('error', msg);
      } else {
        setAdbStatus(res.status || null);
        onLogRef.current?.(
          'info',
          `Rust ONNX Engine DIMULAKAN (model: ${onnxTag}, window: ${selectedWindowId || 'auto'}, profile: ${selectedProfileName || 'default'}).`
        );
      }
    } catch (err) {
      const msg = `Tidak dapat hubungi enjin Rust (:3030): ${err?.message || err}`;
      onErrorBannerRef.current?.(msg);
      onLogRef.current?.('error', msg);
    } finally {
      setBusyAction('');
    }
  };

  const handleStopScheduler = async () => {
    setBusyAction('stop');
    try {
      const res = await fetch(`${RUST_API_BASE}/api/adb/scheduler/stop`, {
        method: 'POST',
      }).then((r) => r.json());
      if (res?.ok && res.status) setAdbStatus(res.status);
      onLogRef.current?.('info', 'Rust ONNX Engine DIHENTIKAN.');
    } catch (err) {
      onLogRef.current?.('error', `Gagal hentikan scheduler: ${err?.message || err}`);
    } finally {
      setBusyAction('');
    }
  };

  const handleDummyTick = async () => {
    setBusyAction('dummy');
    try {
      const res = await fetch(`${RUST_API_BASE}/api/dummy-tick`, { method: 'POST' }).then((r) => r.json());
      if (res?.ok && res.tick) {
        onLogRef.current?.('info', `Dummy BROADCAST_TICK #${res.tick.seq} dihantar ke Live Standing & OBS.`);
      }
    } catch (err) {
      onLogRef.current?.('error', `Gagal hantar dummy tick: ${err?.message || err}`);
    } finally {
      setBusyAction('');
    }
  };

  const handleRunDiagnostics = async () => {
    setBusyAction('diag');
    try {
      const res = await fetch(`${RUST_API_BASE}/api/engine/diagnostics`, { method: 'POST' }).then((r) => r.json());
      if (res?.ok && res.report) {
        const passed = (res.report.checks || []).filter((c) => c.status === 'PASS').length;
        const total = (res.report.checks || []).length;
        setDiagSummary(`${passed}/${total} ${res.report.overall} (${Math.round(res.report.totalLatencyMs || 0)}ms)`);
        onLogRef.current?.(
          res.report.overall === 'PASS' ? 'info' : 'warn',
          `Self-Test Rust Engine: ${passed}/${total} ${res.report.overall} (${Math.round(res.report.totalLatencyMs || 0)}ms)`
        );
      }
    } catch (err) {
      setDiagSummary('GAGAL');
      onLogRef.current?.('error', `Self-Test gagal: ${err?.message || err}`);
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div className="bg-[#0F0F13] border border-[#D7FF00]/30 rounded-xl p-4 space-y-3">
      {/* Top Status & Compact Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black border ${
              wsConnected && engineOnline
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${wsConnected ? 'animate-pulse' : ''}`} />
            {wsConnected && engineOnline ? 'RUST ONNX LIVE (:3030)' : 'MENYAMBUNG :3030…'}
          </span>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-mono text-zinc-200">
            <Cpu className="w-3.5 h-3.5 text-[#D7FF00]" />
            Model: <strong className={onnxLoaded ? 'text-[#D7FF00]' : 'text-amber-300'}>{onnxTag}</strong>
          </span>

          {resultOnnxTag && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-400/35 text-[11px] font-mono text-amber-200">
              Result: <strong>{resultOnnxTag}</strong>
            </span>
          )}

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-mono text-zinc-200">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            Cycle: <strong>{cycleMs != null ? `${cycleMs}ms` : '—'}</strong>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-bold ${
              adbAnchorLabel === 'ENDGAME_LOCK'
                ? 'bg-amber-400/15 border-amber-400/45 text-amber-200'
                : adbStatus?.connected
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                : 'bg-white/[0.04] border-white/10 text-zinc-400'
            }`}
          >
            ADB: {adbAnchorLabel}
            {adbStatus?.activeGear ? ` • ${String(adbStatus.activeGear).replace('GEAR_', 'G')}` : ''}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono ${
              pendingAnomalies > 0
                ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 font-bold'
                : 'bg-white/[0.04] border-white/10 text-zinc-400'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Anomali: {pendingAnomalies}
          </span>

          {diagSummary && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-200">
              <ShieldCheck className="w-3 h-3" />
              {diagSummary}
            </span>
          )}
        </div>

        <div className="text-[11px] font-mono text-zinc-400">
          {lastTickMeta.playersRemaining != null ? `Alive ${lastTickMeta.playersRemaining}` : 'Alive —'}
          {lastTickMeta.teamsAlive != null ? ` • Team ${lastTickMeta.teamsAlive}` : ''}
          {` • ${lastTickMeta.totalKills}K • Tick #${lastTickMeta.seq}`}
        </div>
      </div>

      {/* Controls: Window + ROI Profile + Start/Stop + Verify */}
      <div className="flex flex-wrap items-end gap-2.5 pt-1">
        <div className="flex-1 min-w-[200px] space-y-1">
          <label className="block text-[10px] font-mono uppercase text-zinc-400">
            Tingkap GameLoop (xcap direct)
          </label>
          <div className="flex items-center gap-1.5">
            <select
              value={selectedWindowId}
              onChange={(e) => setSelectedWindowId(e.target.value)}
              className="flex-1 h-9 bg-[#141418] border border-white/[0.12] rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
            >
              {windows.length === 0 && <option value="">Tiada tingkap dikesan</option>}
              {windows.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  [{w.id}] {w.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={hydrateEngineMetadata}
              className="h-9 w-9 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
              title="Muat semula senarai tingkap & profil kalibrasi"
              aria-label="Muat semula senarai tingkap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="w-52 space-y-1">
          <label className="block text-[10px] font-mono uppercase text-zinc-400">
            Profil ROI (SQLite)
          </label>
          <select
            value={selectedProfileName}
            onChange={(e) => setSelectedProfileName(e.target.value)}
            className="w-full h-9 bg-[#141418] border border-white/[0.12] rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
          >
            {profiles.length === 0 && <option value="">Default ROI</option>}
            {profiles.map((p) => (
              <option key={p.id || p.profileName} value={p.profileName}>
                {p.profileName}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={handleRunDiagnostics}
          className="h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-50 border border-white/10 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Self-Test</span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={handleDummyTick}
          className="h-9 px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-xs font-extrabold text-sky-200 inline-flex items-center gap-1.5 cursor-pointer"
          title="Hantar BROADCAST_TICK ujian ke Live Standing, Stage, Sheets & OBS"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Dummy Tick</span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={schedulerRunning ? handleStopScheduler : handleStartScheduler}
          className={`h-9 px-4 rounded-lg text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-50 transition cursor-pointer ${
            schedulerRunning
              ? 'bg-rose-500 hover:bg-rose-400 text-white'
              : 'bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950'
          }`}
        >
          {schedulerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{schedulerRunning ? 'Henti Engine ONNX' : 'Mula Engine ONNX'}</span>
        </button>
      </div>

      {/* Live GameLoop xcap Preview Screen + Optional ROI Grid Overlay */}
      <div className="rounded-xl border border-white/[0.08] bg-[#08090C] overflow-hidden">
        <div className="px-3 py-2 border-b border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-300">
            <Monitor className="w-3.5 h-3.5 text-[#D7FF00]" />
            <span className="font-bold text-white">Pratonton Langsung GameLoop (xcap)</span>
            {previewSize.w > 0 && (
              <span className="text-zinc-500">
                {previewSize.w}×{previewSize.h}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {autoRoiBadge && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono text-emerald-200">
                {autoRoiBadge}
              </span>
            )}
            <button
              type="button"
              disabled={Boolean(busyAction) || !selectedWindowId}
              onClick={handleAutoDetectRoi}
              className="h-7 px-2 rounded-md border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 text-[10px] font-mono font-bold text-cyan-200 cursor-pointer"
              title="Auto-kesan kotak papan 3×3 daripada skrin GameLoop"
            >
              Auto-ROI
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction) || ignScanning || !previewUrl}
              onClick={() => scanLiveIgnsFromPreview({ force: true })}
              className="h-7 px-2 rounded-md border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 text-[10px] font-mono font-bold text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
              title="Imbas nama IGN player terus daripada skrin GameLoop (Tesseract 1× cache per slot)"
            >
              <UserCheck className="w-3 h-3" />
              <span>{ignScanning ? 'Imbas IGN…' : ignScanCount > 0 ? `IGN ${ignScanCount}/20` : 'Imbas IGN'}</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={syncSheetsRosterToRust}
              className="h-7 px-2 rounded-md border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-45 text-[10px] font-mono font-bold text-amber-200 cursor-pointer"
              title="Hantar nama team & IGN player dari Sheets ke enjin Rust ONNX"
            >
              Sync IGN
            </button>
            <button
              type="button"
              onClick={() => setShowRoiGrid((v) => !v)}
              className={`h-7 px-2 rounded-md border text-[10px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer ${
                showRoiGrid
                  ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
                  : 'bg-white/[0.04] border-white/10 text-zinc-400'
              }`}
              title="Papar / sorok kotak ROI 3×3"
            >
              <Grid className="w-3 h-3" />
              <span>ROI</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className={`h-7 px-2 rounded-md border text-[10px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer ${
                showPreview
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-white/[0.04] border-white/10 text-zinc-400'
              }`}
              title="Hidup / matikan pratonton skrin"
            >
              {showPreview ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{showPreview ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {showPreview && (
          <div className="relative w-full aspect-video max-h-[380px] bg-black flex items-center justify-center overflow-hidden">
            {previewUrl ? (
              <div className="relative inline-block max-w-full max-h-full leading-none">
                <img
                  ref={previewImgRef}
                  src={previewUrl}
                  alt="Pratonton langsung tingkap GameLoop"
                  onLoad={(e) =>
                    setPreviewSize({
                      w: e.currentTarget.naturalWidth || 0,
                      h: e.currentTarget.naturalHeight || 0,
                    })
                  }
                  className="block max-w-full max-h-[380px] w-auto h-auto object-contain select-none"
                />
                {showRoiGrid && (
                  <div className="pointer-events-none absolute inset-0">
                    {activeRoiOverlay.remainingBox && (
                      <div
                        className="absolute border border-sky-400/90 bg-sky-400/10"
                        style={{
                          left: `${activeRoiOverlay.remainingBox.x * 100}%`,
                          top: `${activeRoiOverlay.remainingBox.y * 100}%`,
                          width: `${activeRoiOverlay.remainingBox.w * 100}%`,
                          height: `${activeRoiOverlay.remainingBox.h * 100}%`,
                        }}
                      />
                    )}
                    {activeRoiOverlay.teamCountBox && (
                      <div
                        className="absolute border border-sky-400/90 bg-sky-400/10"
                        style={{
                          left: `${activeRoiOverlay.teamCountBox.x * 100}%`,
                          top: `${activeRoiOverlay.teamCountBox.y * 100}%`,
                          width: `${activeRoiOverlay.teamCountBox.w * 100}%`,
                          height: `${activeRoiOverlay.teamCountBox.h * 100}%`,
                        }}
                      />
                    )}
                    {[0, 1, 2].map((r) =>
                      [0, 1, 2].map((c) => (
                        <div
                          key={`${r}-${c}`}
                          className="absolute border border-[#D7FF00]/75"
                          style={{
                            left: `${(activeRoiOverlay.colsX?.[c] ?? 0) * 100}%`,
                            top: `${(activeRoiOverlay.rowsY?.[r] ?? 0) * 100}%`,
                            width: `${(activeRoiOverlay.cardW ?? 0.28) * 100}%`,
                            height: `${(activeRoiOverlay.cardH ?? 0.24) * 100}%`,
                          }}
                        />
                      ))
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="px-4 text-center text-xs font-mono text-zinc-500">
                {previewErr || 'Pilih tingkap GameLoop untuk paparkan skrin langsung.'}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
        <Monitor className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
        <span>
          Mod Hibrid: <strong className="text-zinc-200">Rust `tract-onnx`</strong> baca digit/kill/alive secara pantas &amp; tepat; <strong className="text-zinc-200">Tesseract IGN (1× cache/slot)</strong> baca nama pemain terus dari skrin GameLoop untuk MVP &amp; Sheets.
        </span>
      </p>
    </div>
  );
}
