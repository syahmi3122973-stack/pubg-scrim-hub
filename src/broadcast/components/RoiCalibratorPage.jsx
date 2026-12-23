import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crosshair,
  FolderOpen,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  captureWindowPreviewBlob,
  deleteCalibrationProfile,
  listCalibrationProfiles,
  listCaptureWindows,
  loadImageBytesPreviewBlob,
  loadImagePreviewBlob,
  pickScreenshotFilePath,
  sampleRoiLuminance,
  saveCalibrationProfile,
} from '../api/localSocket';

const DEFAULT_ROI_CONFIG = {
  remainingBox: { x: 0.055, y: 0.062, w: 0.115, h: 0.072 },
  teamCountBox: { x: 0.178, y: 0.062, w: 0.105, h: 0.072 },
  colsX: [0.044, 0.344, 0.644],
  rowsY: [0.155, 0.422, 0.689],
  cardW: 0.286,
  cardH: 0.244,
  slotNumberBox: { x: 0.015, y: 0.05, w: 0.135, h: 0.32 },
  playerRowY: [
    { start: 0.05, end: 0.26 },
    { start: 0.27, end: 0.48 },
    { start: 0.49, end: 0.70 },
    { start: 0.71, end: 0.92 },
  ],
  ignLumaX: { start: 0.155, end: 0.58 },
  killStripX: { start: 0.67, end: 0.97 },
  lumaThreshold: 85,
};

const clamp01 = (v, min = 0, max = 1) => Math.max(min, Math.min(max, Number(v) || 0));

function cloneDefaultRoi() {
  return JSON.parse(JSON.stringify(DEFAULT_ROI_CONFIG));
}

function normalizeLoadedRoi(raw) {
  const def = cloneDefaultRoi();
  if (!raw || typeof raw !== 'object') return def;
  const pickRect = (src, fb) => ({
    x: clamp01(src?.x ?? fb.x, 0, 0.98),
    y: clamp01(src?.y ?? fb.y, 0, 0.98),
    w: clamp01(src?.w ?? fb.w, 0.015, 1),
    h: clamp01(src?.h ?? fb.h, 0.015, 1),
  });
  const pickRange = (src, fb) => ({
    start: clamp01(src?.start ?? fb.start, 0, 0.98),
    end: clamp01(src?.end ?? fb.end, 0.02, 1),
  });
  return {
    remainingBox: pickRect(raw.remainingBox, def.remainingBox),
    teamCountBox: pickRect(raw.teamCountBox, def.teamCountBox),
    colsX: [0, 1, 2].map((i) => clamp01(raw.colsX?.[i] ?? def.colsX[i], 0, 0.95)),
    rowsY: [0, 1, 2].map((i) => clamp01(raw.rowsY?.[i] ?? def.rowsY[i], 0, 0.95)),
    cardW: clamp01(raw.cardW ?? def.cardW, 0.05, 0.9),
    cardH: clamp01(raw.cardH ?? def.cardH, 0.05, 0.9),
    slotNumberBox: pickRect(raw.slotNumberBox, def.slotNumberBox),
    playerRowY: [0, 1, 2, 3].map((i) => pickRange(raw.playerRowY?.[i], def.playerRowY[i])),
    ignLumaX: pickRange(raw.ignLumaX, def.ignLumaX),
    killStripX: pickRange(raw.killStripX, def.killStripX),
    lumaThreshold: Math.max(0, Math.min(255, Number(raw.lumaThreshold ?? def.lumaThreshold))),
  };
}

export default function RoiCalibratorPage() {
  const [sourceMode, setSourceMode] = useState('live'); // 'live' | 'offline'
  const [windows, setWindows] = useState([]);
  const [selectedWinId, setSelectedWinId] = useState('');
  const [liveLoopOn, setLiveLoopOn] = useState(false);
  const [offlinePath, setOfflinePath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [roi, setRoi] = useState(() => cloneDefaultRoi());
  const [frameBitmap, setFrameBitmap] = useState(null);
  const [frameDims, setFrameDims] = useState({ w: 1920, h: 1080 });
  const [lumaResult, setLumaResult] = useState(null);

  const [profiles, setProfiles] = useState([]);
  const [profileNameInput, setProfileNameInput] = useState('GameLoop 1080p Default');
  const [savingProfile, setSavingProfile] = useState(false);

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const dragRef = useRef(null);
  const bitmapUrlRef = useRef('');

  const showNotice = useCallback((msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2200);
  }, []);

  const refreshProfiles = useCallback(async () => {
    try {
      const list = await listCalibrationProfiles();
      setProfiles(Array.isArray(list) ? list : []);
    } catch {
      // Ignore initial backend offline notice; status handles it cleanly
    }
  }, []);

  const refreshWindows = useCallback(async () => {
    try {
      const list = await listCaptureWindows();
      setWindows(list);
      if (list.length > 0) {
        setSelectedWinId((prev) =>
          prev && list.some((w) => String(w.id) === String(prev)) ? prev : String(list[0].id)
        );
      }
      setError('');
    } catch (err) {
      setError(err?.message || 'Gagal menyenaraikan tetingkap GameLoop');
    }
  }, []);

  useEffect(() => {
    refreshWindows();
    refreshProfiles();
    return () => {
      if (bitmapUrlRef.current) URL.revokeObjectURL(bitmapUrlRef.current);
    };
  }, [refreshWindows, refreshProfiles]);

  const applyBlobFrame = useCallback((blob) => {
    const nextUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      if (bitmapUrlRef.current) URL.revokeObjectURL(bitmapUrlRef.current);
      bitmapUrlRef.current = nextUrl;
      setFrameDims({ w: img.naturalWidth || 1920, h: img.naturalHeight || 1080 });
      setFrameBitmap(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(nextUrl);
      setError('Gagal mendekod imej pratinjau');
    };
    img.src = nextUrl;
  }, []);

  const handleCaptureWindow = useCallback(async () => {
    if (!selectedWinId) return;
    setBusy(true);
    setError('');
    try {
      const blob = await captureWindowPreviewBlob(selectedWinId);
      applyBlobFrame(blob);
    } catch (err) {
      setLiveLoopOn(false);
      setError(err?.message || 'Gagal menangkap tetingkap sasaran');
    } finally {
      setBusy(false);
    }
  }, [selectedWinId, applyBlobFrame]);

  useEffect(() => {
    if (!liveLoopOn || sourceMode !== 'live' || !selectedWinId) return undefined;
    let cancelled = false;
    let timer = null;
    const tick = async () => {
      if (cancelled) return;
      try {
        const blob = await captureWindowPreviewBlob(selectedWinId);
        if (!cancelled) applyBlobFrame(blob);
      } catch (err) {
        if (!cancelled) {
          setLiveLoopOn(false);
          setError(err?.message || 'Live preview dihentikan');
        }
        return;
      }
      if (!cancelled) timer = setTimeout(tick, 450);
    };
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [liveLoopOn, sourceMode, selectedWinId, applyBlobFrame]);

  const handlePickOfflineFile = async () => {
    setError('');
    const nativePath = await pickScreenshotFilePath();
    if (nativePath) {
      setOfflinePath(nativePath);
      setBusy(true);
      try {
        const blob = await loadImagePreviewBlob(nativePath);
        applyBlobFrame(blob);
      } catch (err) {
        setError(err?.message || 'Gagal memuat fail screenshot');
      } finally {
        setBusy(false);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleBrowserFileSelected = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setOfflinePath(file.name);
    setBusy(true);
    setError('');
    try {
      const buf = await file.arrayBuffer();
      const blob = await loadImageBytesPreviewBlob(buf);
      applyBlobFrame(blob);
    } catch (err) {
      setError(err?.message || 'Gagal membaca fail imej');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadManualPath = async (ev) => {
    ev.preventDefault();
    if (!offlinePath.trim()) return;
    setBusy(true);
    setError('');
    try {
      const blob = await loadImagePreviewBlob(offlinePath.trim());
      applyBlobFrame(blob);
    } catch (err) {
      setError(err?.message || 'Gagal membuka fail screenshot');
    } finally {
      setBusy(false);
    }
  };

  // Sample all 36 player row luminances from Rust whenever active frame or ROI shifts
  useEffect(() => {
    if (!frameBitmap) return undefined;
    const snapshot = roi;
    const timer = setTimeout(async () => {
      try {
        const res = await sampleRoiLuminance(snapshot);
        setLumaResult(res);
      } catch {
        // Silent if frame not yet cached in backend
      }
    }, 35);
    return () => clearTimeout(timer);
  }, [frameBitmap, roi]);

  // Build interactive drag handles list in canvas coordinate space
  const buildHandles = useCallback((cfg, W, H) => {
    const hs = [];
    const addBox = (id, rect, kindMove, kindResize, color) => {
      hs.push({
        id,
        kind: kindResize,
        x: (rect.x + rect.w) * W - 7,
        y: (rect.y + rect.h) * H - 7,
        w: 14,
        h: 14,
        color,
      });
      hs.push({
        id,
        kind: kindMove,
        x: rect.x * W,
        y: rect.y * H,
        w: rect.w * W,
        h: rect.h * H,
        color,
      });
    };

    addBox('remaining', cfg.remainingBox, 'move-rem', 'resize-rem', '#38BDF8');
    addBox('teamCount', cfg.teamCountBox, 'move-team', 'resize-team', '#A78BFA');

    const c0x = cfg.colsX[0] * W;
    const c0y = cfg.rowsY[0] * H;
    const cw = cfg.cardW * W;
    const ch = cfg.cardH * H;

    // Card 0 internal handles (slot number + ign_luma_x + kill_strip_x edges + grid card resize)
    const sb = cfg.slotNumberBox;
    hs.push({
      id: 'slot-resize',
      kind: 'resize-slot',
      x: c0x + (sb.x + sb.w) * cw - 6,
      y: c0y + (sb.y + sb.h) * ch - 6,
      w: 12,
      h: 12,
      color: '#FBBF24',
    });
    hs.push({
      id: 'slot-move',
      kind: 'move-slot',
      x: c0x + sb.x * cw,
      y: c0y + sb.y * ch,
      w: sb.w * cw,
      h: sb.h * ch,
      color: '#FBBF24',
    });

    // Edge drag handles on Card 0 for ignLumaX & killStripX
    hs.push({
      id: 'ign-start',
      kind: 'ign-start',
      x: c0x + cfg.ignLumaX.start * cw - 5,
      y: c0y,
      w: 10,
      h: ch,
      color: '#34D399',
    });
    hs.push({
      id: 'ign-end',
      kind: 'ign-end',
      x: c0x + cfg.ignLumaX.end * cw - 5,
      y: c0y,
      w: 10,
      h: ch,
      color: '#34D399',
    });
    hs.push({
      id: 'kill-start',
      kind: 'kill-start',
      x: c0x + cfg.killStripX.start * cw - 5,
      y: c0y,
      w: 10,
      h: ch,
      color: '#D7FF00',
    });
    hs.push({
      id: 'kill-end',
      kind: 'kill-end',
      x: c0x + cfg.killStripX.end * cw - 5,
      y: c0y,
      w: 10,
      h: ch,
      color: '#D7FF00',
    });

    // Shared 3x3 card size corner handle on Card 0
    hs.push({
      id: 'grid-size',
      kind: 'resize-card',
      x: c0x + cw - 8,
      y: c0y + ch - 8,
      w: 16,
      h: 16,
      color: '#D7FF00',
    });

    // Move handles for all 9 cards
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        hs.push({
          id: `card-${r}-${c}`,
          kind: 'move-card',
          gridRow: r,
          gridCol: c,
          x: cfg.colsX[c] * W,
          y: cfg.rowsY[r] * H,
          w: cw,
          h: ch,
          color: '#FFFFFF',
        });
      }
    }
    return hs;
  }, []);

  // Paint Canvas overlay frame + ROIs + 36 live ALIVE/DEAD luminance badges
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = frameDims.w || 1920;
    const H = frameDims.h || 1080;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, W, H);
    if (frameBitmap) {
      ctx.drawImage(frameBitmap, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#090A0E';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#71717A';
      ctx.font = `600 ${Math.round(W * 0.018)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Tangkap tetingkap GameLoop atau muat screenshot untuk mula kalibrasi ROI', W / 2, H / 2);
    }

    const rowMap = new Map();
    if (lumaResult?.rows) {
      for (const item of lumaResult.rows) {
        rowMap.set(`${item.cardIndex}:${item.rowIndex}`, item);
      }
    }

    const drawHeaderBox = (rect, label, stroke) => {
      const rx = rect.x * W;
      const ry = rect.y * H;
      const rw = rect.w * W;
      const rh = rect.h * H;
      ctx.save();
      ctx.fillStyle = `${stroke}22`;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(2, W * 0.0018);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = stroke;
      const fontPx = Math.max(12, Math.round(W * 0.01));
      ctx.font = `700 ${fontPx}px ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(label, rx + 4, Math.max(fontPx + 2, ry - 4));
      // Resize square
      ctx.fillRect(rx + rw - 10, ry + rh - 10, 10, 10);
      ctx.restore();
    };

    drawHeaderBox(roi.remainingBox, 'REMAINING X', '#38BDF8');
    drawHeaderBox(roi.teamCountBox, 'TEAM Y', '#A78BFA');

    const cw = roi.cardW * W;
    const ch = roi.cardH * H;

    for (let cardIdx = 0; cardIdx < 9; cardIdx += 1) {
      const gr = Math.floor(cardIdx / 3);
      const gc = cardIdx % 3;
      const cx = roi.colsX[gc] * W;
      const cy = roi.rowsY[gr] * H;

      ctx.save();
      ctx.strokeStyle = cardIdx === 0 ? 'rgba(215, 255, 0, 0.9)' : 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = cardIdx === 0 ? Math.max(2.5, W * 0.002) : Math.max(1.5, W * 0.0012);
      ctx.strokeRect(cx, cy, cw, ch);

      // Slot number relative box
      const sx = cx + roi.slotNumberBox.x * cw;
      const sy = cy + roi.slotNumberBox.y * ch;
      const sw = roi.slotNumberBox.w * cw;
      const sh = roi.slotNumberBox.h * ch;
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = Math.max(1.5, W * 0.0013);
      ctx.strokeRect(sx, sy, sw, sh);
      if (cardIdx === 0) {
        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(sx + sw - 9, sy + sh - 9, 9, 9);
      }

      // Kill strip right band
      const kx0 = cx + roi.killStripX.start * cw;
      const kw = (roi.killStripX.end - roi.killStripX.start) * cw;
      ctx.strokeStyle = 'rgba(215, 255, 0, 0.8)';
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(kx0, cy + 2, kw, ch - 4);
      ctx.setLineDash([]);

      // 4 player row luminance strips + live badges
      for (let rIdx = 0; rIdx < 4; rIdx += 1) {
        const py0 = cy + roi.playerRowY[rIdx].start * ch;
        const ph = (roi.playerRowY[rIdx].end - roi.playerRowY[rIdx].start) * ch;
        const ix0 = cx + roi.ignLumaX.start * cw;
        const iw = (roi.ignLumaX.end - roi.ignLumaX.start) * cw;

        const sample = rowMap.get(`${cardIdx}:${rIdx}`);
        const isAlive = sample ? sample.alive : true;
        const tint = sample
          ? isAlive
            ? 'rgba(16, 185, 129, 0.88)'
            : 'rgba(244, 63, 94, 0.88)'
          : 'rgba(52, 211, 153, 0.65)';

        ctx.fillStyle = sample
          ? isAlive
            ? 'rgba(16, 185, 129, 0.14)'
            : 'rgba(244, 63, 94, 0.16)'
          : 'rgba(52, 211, 153, 0.08)';
        ctx.fillRect(ix0, py0, iw, ph);
        ctx.strokeStyle = tint;
        ctx.lineWidth = Math.max(1.2, W * 0.0011);
        ctx.strokeRect(ix0, py0, iw, ph);

        if (sample) {
          const badgeText = `${Math.round(sample.avgLuma)} ${isAlive ? 'ALIVE' : 'DEAD'}`;
          const fontPx = Math.max(10, Math.round(W * 0.008));
          ctx.font = `800 ${fontPx}px ui-monospace, monospace`;
          const tw = ctx.measureText(badgeText).width + 10;
          const bx = ix0 + iw - tw - 3;
          const by = py0 + Math.max(2, (ph - (fontPx + 6)) / 2);
          ctx.fillStyle = isAlive ? 'rgba(6, 78, 59, 0.92)' : 'rgba(136, 19, 55, 0.92)';
          ctx.fillRect(bx, by, tw, fontPx + 6);
          ctx.strokeStyle = isAlive ? '#34D399' : '#FB7185';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx, by, tw, fontPx + 6);
          ctx.fillStyle = isAlive ? '#6EE7B7' : '#FDA4AF';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + 5, by + (fontPx + 6) / 2);
        }
      }

      // Card 0 master card size resize handle
      if (cardIdx === 0) {
        ctx.fillStyle = '#D7FF00';
        ctx.fillRect(cx + cw - 12, cy + ch - 12, 12, 12);
      }
      ctx.restore();
    }
  }, [frameBitmap, frameDims, roi, lumaResult]);

  const toCanvasCoords = (ev) => {
    const canvas = canvasRef.current;
    if (!canvas) return { px: 0, py: 0, W: 1920, H: 1080 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      px: (ev.clientX - rect.left) * scaleX,
      py: (ev.clientY - rect.top) * scaleY,
      W: canvas.width,
      H: canvas.height,
    };
  };

  const handleCanvasPointerDown = (ev) => {
    const { px, py, W, H } = toCanvasCoords(ev);
    const handles = buildHandles(roi, W, H);
    const hit = handles.find(
      (h) => px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h
    );
    if (!hit) return;
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    dragRef.current = {
      hit,
      startPx: px,
      startPy: py,
      W,
      H,
      snapshot: JSON.parse(JSON.stringify(roi)),
    };
  };

  const handleCanvasPointerMove = (ev) => {
    const d = dragRef.current;
    if (!d) return;
    const { px, py } = toCanvasCoords(ev);
    const dx = (px - d.startPx) / d.W;
    const dy = (py - d.startPy) / d.H;
    const s = d.snapshot;
    const h = d.hit;

    setRoi((prev) => {
      const next = { ...prev };
      if (h.kind === 'move-rem') {
        next.remainingBox = {
          ...s.remainingBox,
          x: clamp01(s.remainingBox.x + dx, 0, 1 - s.remainingBox.w),
          y: clamp01(s.remainingBox.y + dy, 0, 1 - s.remainingBox.h),
        };
      } else if (h.kind === 'resize-rem') {
        next.remainingBox = {
          ...s.remainingBox,
          w: clamp01(s.remainingBox.w + dx, 0.02, 1 - s.remainingBox.x),
          h: clamp01(s.remainingBox.h + dy, 0.02, 1 - s.remainingBox.y),
        };
      } else if (h.kind === 'move-team') {
        next.teamCountBox = {
          ...s.teamCountBox,
          x: clamp01(s.teamCountBox.x + dx, 0, 1 - s.teamCountBox.w),
          y: clamp01(s.teamCountBox.y + dy, 0, 1 - s.teamCountBox.h),
        };
      } else if (h.kind === 'resize-team') {
        next.teamCountBox = {
          ...s.teamCountBox,
          w: clamp01(s.teamCountBox.w + dx, 0.02, 1 - s.teamCountBox.x),
          h: clamp01(s.teamCountBox.h + dy, 0.02, 1 - s.teamCountBox.y),
        };
      } else if (h.kind === 'resize-card') {
        next.cardW = clamp01(s.cardW + dx, 0.08, 0.6);
        next.cardH = clamp01(s.cardH + dy, 0.08, 0.6);
      } else if (h.kind === 'move-card') {
        const nextCols = [...s.colsX];
        const nextRows = [...s.rowsY];
        nextCols[h.gridCol] = clamp01(s.colsX[h.gridCol] + dx, 0, 1 - s.cardW);
        nextRows[h.gridRow] = clamp01(s.rowsY[h.gridRow] + dy, 0, 1 - s.cardH);
        next.colsX = nextCols;
        next.rowsY = nextRows;
      } else if (h.kind === 'move-slot') {
        next.slotNumberBox = {
          ...s.slotNumberBox,
          x: clamp01(s.slotNumberBox.x + dx / s.cardW, 0, 1 - s.slotNumberBox.w),
          y: clamp01(s.slotNumberBox.y + dy / s.cardH, 0, 1 - s.slotNumberBox.h),
        };
      } else if (h.kind === 'resize-slot') {
        next.slotNumberBox = {
          ...s.slotNumberBox,
          w: clamp01(s.slotNumberBox.w + dx / s.cardW, 0.04, 0.45),
          h: clamp01(s.slotNumberBox.h + dy / s.cardH, 0.08, 0.65),
        };
      } else if (h.kind === 'ign-start') {
        next.ignLumaX = {
          ...s.ignLumaX,
          start: clamp01(s.ignLumaX.start + dx / s.cardW, 0.05, s.ignLumaX.end - 0.05),
        };
      } else if (h.kind === 'ign-end') {
        next.ignLumaX = {
          ...s.ignLumaX,
          end: clamp01(s.ignLumaX.end + dx / s.cardW, s.ignLumaX.start + 0.05, 0.95),
        };
      } else if (h.kind === 'kill-start') {
        next.killStripX = {
          ...s.killStripX,
          start: clamp01(s.killStripX.start + dx / s.cardW, 0.25, s.killStripX.end - 0.05),
        };
      } else if (h.kind === 'kill-end') {
        next.killStripX = {
          ...s.killStripX,
          end: clamp01(s.killStripX.end + dx / s.cardW, s.killStripX.start + 0.05, 1),
        };
      }
      return next;
    });
  };

  const handleCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const handleSaveProfile = async (ev) => {
    ev.preventDefault();
    const clean = profileNameInput.trim();
    if (!clean) return;
    setSavingProfile(true);
    setError('');
    try {
      await saveCalibrationProfile(clean, roi);
      await refreshProfiles();
      showNotice(`Profil "${clean}" disimpan ke SQLite`);
    } catch (err) {
      setError(err?.message || 'Gagal menyimpan profil kalibrasi');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLoadProfile = (prof) => {
    try {
      const parsed = JSON.parse(prof.roiConfigJson);
      setRoi(normalizeLoadedRoi(parsed));
      setProfileNameInput(prof.profileName);
      showNotice(`Profil "${prof.profileName}" dimuat`);
    } catch {
      setError(`JSON ROI profil "${prof.profileName}" rosak`);
    }
  };

  const handleDeleteProfile = async (name) => {
    try {
      await deleteCalibrationProfile(name);
      await refreshProfiles();
      showNotice(`Profil "${name}" dipadam`);
    } catch (err) {
      setError(err?.message || 'Gagal memadam profil');
    }
  };

  const aliveSummary = useMemo(() => {
    const rows = lumaResult?.rows || [];
    const alive = rows.filter((r) => r.alive).length;
    return { total: rows.length, alive, dead: rows.length - alive };
  }, [lumaResult]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08090D] text-zinc-100 overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleBrowserFileSelected}
      />

      {/* Top Controls Bar */}
      <div className="px-3 sm:px-4 py-2.5 bg-[#0D0E14] border-b border-white/[0.08] flex items-center justify-between gap-2.5 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/40 flex items-center justify-center text-[#D7FF00]">
              <Crosshair className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-white leading-tight">
                Visual ROI Calibrator
              </h2>
              <p className="text-[10px] font-mono text-zinc-400">
                Normalized 0.0–1.0 · 3x3 Grid &amp; 36-Row Luminance
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Mod sumber frame kalibrasi"
            className="inline-flex items-center rounded-lg bg-[#14151D] border border-white/[0.10] p-0.5"
          >
            <button
              type="button"
              onClick={() => setSourceMode('live')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                sourceMode === 'live'
                  ? 'bg-[#D7FF00] text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Live GameLoop Window</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLiveLoopOn(false);
                setSourceMode('offline');
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                sourceMode === 'offline'
                  ? 'bg-[#D7FF00] text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Offline Screenshot File</span>
            </button>
          </div>
        </div>

        {sourceMode === 'live' ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={selectedWinId}
              onChange={(e) => setSelectedWinId(e.target.value)}
              aria-label="Pilih tetingkap GameLoop"
              className="h-8 max-w-[260px] rounded-lg bg-[#14151D] border border-white/[0.12] px-2.5 text-xs text-zinc-100 focus:outline-none focus:border-[#D7FF00]"
            >
              {windows.length === 0 && <option value="">Tiada tetingkap dikesan</option>}
              {windows.map((w) => (
                <option key={w.id} value={String(w.id)} className="bg-zinc-950">
                  {w.isGameloopHint ? '★ ' : ''}
                  {w.title || w.appName} ({w.width}×{w.height})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={refreshWindows}
              title="Muat semula senarai tetingkap"
              className="h-8 w-8 rounded-lg bg-[#14151D] hover:bg-[#1E202B] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={busy || !selectedWinId}
              onClick={handleCaptureWindow}
              className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] disabled:opacity-45 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Capture Frame</span>
            </button>
            <button
              type="button"
              disabled={!selectedWinId}
              onClick={() => setLiveLoopOn((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                liveLoopOn
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                  : 'bg-[#14151D] border-white/[0.10] text-zinc-200 hover:bg-[#1E202B]'
              }`}
            >
              {liveLoopOn ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3 text-emerald-400" />}
              <span>{liveLoopOn ? 'Stop Live' : 'Auto 2 FPS'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleLoadManualPath} className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handlePickOfflineFile}
              className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Pilih Screenshot</span>
            </button>
            <input
              type="text"
              value={offlinePath}
              onChange={(e) => setOfflinePath(e.target.value)}
              placeholder="C:\...\gameloop_scoreboard.png"
              className="h-8 w-56 rounded-lg bg-[#14151D] border border-white/[0.10] px-2.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00]"
            />
            <button
              type="submit"
              disabled={busy || !offlinePath.trim()}
              className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-40"
            >
              Muat Path
            </button>
          </form>
        )}
      </div>

      {(error || notice) && (
        <div
          className={`px-4 py-1.5 text-xs font-mono border-b shrink-0 flex items-center justify-between ${
            error
              ? 'bg-rose-950/40 border-rose-500/35 text-rose-300'
              : 'bg-emerald-950/35 border-emerald-500/35 text-emerald-300'
          }`}
        >
          <span>{error || notice}</span>
          {notice && <Check className="w-3.5 h-3.5" />}
        </div>
      )}

      {/* Main Split Workspace: Interactive Canvas + Precision Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 min-h-0 bg-[#050608] p-3 flex flex-col items-center justify-center overflow-auto">
          <div className="relative max-w-full max-h-full rounded-xl border border-white/[0.10] overflow-hidden shadow-2xl bg-black">
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className="block max-w-full max-h-[calc(100vh-190px)] w-auto h-auto cursor-crosshair touch-none"
            />
          </div>
          <p className="mt-2 text-[11px] font-mono text-zinc-500 text-center">
            Seret kotak <span className="text-sky-400">Remaining</span>, <span className="text-violet-400">Team</span>, atau mana-mana kad 3×3 untuk alih posisi • Petak penjuru kad #1 ubah saiz 9 kad serentak • Sempadan hijau/kuning ubah lebar IGN &amp; Kill Strip.
          </p>
        </div>

        <aside className="w-full lg:w-[340px] shrink-0 bg-[#0B0C11] border-t lg:border-t-0 lg:border-l border-white/[0.08] p-3 overflow-y-auto space-y-4">
          {/* Luminance Threshold Slider & 36-row Summary */}
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Sliders className="w-3.5 h-3.5 text-[#D7FF00]" />
                <span>Ambang Kecerahan (ALIVE / DEAD)</span>
              </div>
              <span className="font-mono text-xs font-black text-[#D7FF00] tabular-nums">
                {Math.round(roi.lumaThreshold)} / 255
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={255}
              step={1}
              value={roi.lumaThreshold}
              onChange={(e) => setRoi((prev) => ({ ...prev, lumaThreshold: Number(e.target.value) }))}
              aria-label="Ambang kecerahan luma"
              className="w-full accent-[#D7FF00] cursor-pointer"
            />
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-emerald-400 font-bold">ALIVE: {aliveSummary.alive}</span>
              <span className="text-rose-400 font-bold">DEAD: {aliveSummary.dead}</span>
              <span className="text-zinc-400">{frameDims.w}×{frameDims.h}</span>
            </div>

            {lumaResult?.rows && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {Array.from({ length: 9 }, (_, cIdx) => {
                  const cardRows = lumaResult.rows.filter((r) => r.cardIndex === cIdx);
                  return (
                    <div
                      key={`luma-card-${cIdx}`}
                      className="rounded-lg bg-[#090A0E] border border-white/[0.06] p-1.5 space-y-0.5 font-mono text-[10px]"
                    >
                      <div className="text-[9px] text-zinc-500 font-bold">KAD #{cIdx + 1}</div>
                      {cardRows.map((rw) => (
                        <div key={rw.rowIndex} className="flex items-center justify-between tabular-nums">
                          <span className="text-zinc-500">R{rw.rowIndex + 1}</span>
                          <span className={rw.alive ? 'text-emerald-400 font-bold' : 'text-rose-400'}>
                            {Math.round(rw.avgLuma)}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Save / Load SQLite Calibration Profiles */}
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Profil SQLite (calibration_profiles)</span>
              <button
                type="button"
                onClick={() => setRoi(cloneDefaultRoi())}
                title="Set semula nilai lalai 16:9 GameLoop"
                className="text-[10px] font-mono text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Default</span>
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="flex items-center gap-1.5">
              <input
                type="text"
                value={profileNameInput}
                onChange={(e) => setProfileNameInput(e.target.value)}
                placeholder="Nama profil…"
                className="flex-1 min-w-0 h-8 rounded-lg bg-[#090A0E] border border-white/[0.10] px-2.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
              />
              <button
                type="submit"
                disabled={savingProfile || !profileNameInput.trim()}
                className="h-8 px-2.5 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            </form>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {profiles.length === 0 ? (
                <p className="text-[11px] font-mono text-zinc-500">Tiada profil disimpan lagi.</p>
              ) : (
                profiles.map((prof) => (
                  <div
                    key={prof.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/[0.06] px-2 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadProfile(prof)}
                      className="flex-1 min-w-0 text-left font-medium text-zinc-200 hover:text-[#D7FF00] truncate cursor-pointer"
                    >
                      {prof.profileName}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProfile(prof.profileName)}
                      aria-label={`Padam ${prof.profileName}`}
                      className="text-zinc-500 hover:text-rose-400 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Player Row Vertical Offset Sliders + Card Strips */}
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2 text-[11px] font-mono">
            <div className="font-sans text-xs font-bold text-white">Pelarasan Dalaman Kad (0.0–1.0)</div>
            <div className="grid grid-cols-2 gap-2 text-zinc-400">
              <div>cardW: <span className="text-zinc-200">{roi.cardW.toFixed(3)}</span></div>
              <div>cardH: <span className="text-zinc-200">{roi.cardH.toFixed(3)}</span></div>
              <div>ignX: <span className="text-emerald-300">{roi.ignLumaX.start.toFixed(2)}–{roi.ignLumaX.end.toFixed(2)}</span></div>
              <div>killX: <span className="text-[#D7FF00]">{roi.killStripX.start.toFixed(2)}–{roi.killStripX.end.toFixed(2)}</span></div>
            </div>
            {[0, 1, 2, 3].map((rIdx) => (
              <div key={`pry-${rIdx}`} className="flex items-center gap-2">
                <span className="w-7 text-zinc-500">R{rIdx + 1} Y</span>
                <input
                  type="range"
                  min={0}
                  max={0.95}
                  step={0.01}
                  value={roi.playerRowY[rIdx].start}
                  onChange={(e) => {
                    const st = Number(e.target.value);
                    setRoi((prev) => {
                      const nextRows = [...prev.playerRowY];
                      const height = Math.max(0.06, nextRows[rIdx].end - nextRows[rIdx].start);
                      nextRows[rIdx] = { start: st, end: Math.min(1, st + height) };
                      return { ...prev, playerRowY: nextRows };
                    });
                  }}
                  className="flex-1 accent-emerald-400"
                />
                <span className="w-20 text-right text-zinc-300 tabular-nums">
                  {roi.playerRowY[rIdx].start.toFixed(2)}–{roi.playerRowY[rIdx].end.toFixed(2)}
                </span>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </div>
  );
}
