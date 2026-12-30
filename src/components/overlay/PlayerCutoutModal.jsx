import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FlipHorizontal2,
  Layers,
  Loader2,
  Paintbrush,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  DEFAULT_OVERALL_RANKING_SOURCE,
  PLAYER_LAYOUT_PRESETS,
  buildSurfaceBg,
  mergeOverallRankingSource,
  normalizeManualStats,
  normalizePlayerPhotos,
} from './overallRankingConfig';
import { resolveFontFamilyByName } from './overlayEngine';
import { getCountryFlagDataUrl } from './countryFlags';
import {
  cutPlayerBackgroundAI,
  cutPlayerBackgroundFast,
  fileToWorkingCanvas,
  processPlayerPortraitSmart,
  trimCanvasToPortraitBlob,
} from '../../utils/playerCutout';
import { uploadPlayerCutoutToStorage } from './sync';

// Exact 1:1 coordinate space matching OverallRankingAnimatedView Hero Banner (1728px wide, 196px blue bar).
const HERO_W = 1728;
const HERO_H = 340;
const HERO_BAR_H = 196;
const HERO_CUTOUT_ORIGIN_X = 26;
const HERO_CUTOUT_BOTTOM = 2;

export default function PlayerCutoutModal({
  open,
  onClose,
  rows = [],
  initialRowId = null,
  overallStyle = DEFAULT_OVERALL_RANKING_SOURCE,
  roomId = 'shared',
  onSaveRow,
}) {
  const style = useMemo(() => mergeOverallRankingSource(overallStyle), [overallStyle]);
  const [activeRowId, setActiveRowId] = useState(initialRowId || rows[0]?.id || '');
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [photos, setPhotos] = useState([]);
  const [manualStats, setManualStats] = useState({ damage: '', knocks: '', avgSurvival: '' });
  const [tolerance, setTolerance] = useState(46);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busySlot, setBusySlot] = useState(-1);
  const [brushMode, setBrushMode] = useState(null); // null | { slotIdx, tool: 'erase'|'restore', size: 22 }
  const [rawSlots, setRawSlots] = useState({});
  const [heroPreviewScale, setHeroPreviewScale] = useState(0.4);
  const [rosterFilter, setRosterFilter] = useState('all'); // 'all' | 'missing' | 'ready'

  const rawFilesRef = useRef(new Map()); // slotIdx -> original File for re-cutting with new tolerance
  const previewRef = useRef(null);
  const dragRef = useRef(null);
  const brushCanvasRef = useRef(null);
  const origCanvasRef = useRef(null);
  const brushDrawRef = useRef(false);
  const fileInputRefs = useRef([null, null, null, null]);

  const activeRow = useMemo(
    () => rows.find((r) => r.id === activeRowId) || rows[0] || null,
    [rows, activeRowId]
  );

  useEffect(() => {
    if (!open) return;
    const nextId = initialRowId && rows.some((r) => r.id === initialRowId)
      ? initialRowId
      : rows[0]?.id || '';
    setActiveRowId(nextId);
  }, [open, initialRowId, rows]);

  useEffect(() => {
    if (!activeRow) return;
    setPhotos(normalizePlayerPhotos(activeRow.playerPhotos));
    setManualStats({
      damage: activeRow.manualStats?.damage ?? '',
      knocks: activeRow.manualStats?.knocks ?? '',
      avgSurvival: activeRow.manualStats?.avgSurvival ?? '',
    });
    setStatusMsg('');
    setErrorMsg('');
    setBrushMode(null);
    rawFilesRef.current.clear();
    setRawSlots({});
  }, [activeRow?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitPhotos = useCallback(
    (nextPhotos, nextStats = manualStats) => {
      if (!activeRow) return;
      const cleaned = normalizePlayerPhotos(nextPhotos);
      const cleanedStats = normalizeManualStats(nextStats);
      setPhotos(cleaned);
      onSaveRow?.(
        activeRow.id,
        {
          playerPhotos: cleaned.length > 0 ? cleaned : null,
          manualStats: cleanedStats,
        },
        { immediateRemote: true, flushNow: true }
      );
    },
    [activeRow, manualStats, onSaveRow]
  );

  const upsertPhotoSlot = (slotIdx, url, extra = {}) => {
    const defaults = PLAYER_LAYOUT_PRESETS.tight4;
    const existing = photos.find((p) => p.slotIdx === slotIdx);
    const ignFallback = String(activeRow?.players || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)[slotIdx] || `P${slotIdx + 1}`;
    const entry = existing
      ? { ...existing, url, ...extra }
      : {
          id: `pp-${slotIdx}-${Date.now()}`,
          slotIdx,
          ign: ignFallback,
          url,
          ...(defaults[slotIdx] || defaults[0]),
          ...extra,
        };
    const next = [...photos.filter((p) => p.slotIdx !== slotIdx), entry].sort(
      (a, b) => a.slotIdx - b.slotIdx
    );
    commitPhotos(next);
    setSelectedSlot(slotIdx);
  };

  const handleUploadSlot = async (slotIdx, file, forceAi = false) => {
    if (!file || !activeRow) return;
    setErrorMsg('');
    setBusySlot(slotIdx);
    setStatusMsg(forceAi ? 'Menjalankan AI Cut (model WASM)...' : 'Memproses gambar player...');
    try {
      rawFilesRef.current.set(slotIdx, file);
      setRawSlots((prev) => ({ ...prev, [slotIdx]: true }));
      let res;
      if (forceAi) {
        res = await cutPlayerBackgroundAI(file, {
          onProgress: (pct) => setStatusMsg(`Memuat AI model / memotong (${pct}%)...`),
        });
      } else {
        res = await processPlayerPortraitSmart(file, {
          tolerance,
          feather: 28,
          allowAiFallback: true,
          onStatus: (m) => setStatusMsg(m),
          onProgress: (pct) => setStatusMsg(`AI Cut (${pct}%)...`),
        });
      }
      if (!res?.blob) throw new Error('Gagal menghasilkan PNG cutout.');
      setStatusMsg('Memuat naik ke storan awan (R2)...');
      const uploadedUrl = await uploadPlayerCutoutToStorage(res.blob, roomId);
      upsertPhotoSlot(slotIdx, uploadedUrl);
      setStatusMsg(
        res.engine === 'ai' || forceAi
          ? `Slot P${slotIdx + 1} dipotong menggunakan AI & disimpan.`
          : res.engine === 'transparent'
          ? `Slot P${slotIdx + 1} (transparent sedia ada) disimpan.`
          : res.engine === 'fast-fallback'
          ? `Mod pantas digunakan (${res.aiError || 'AI tidak tersedia'}) — guna Berus untuk kemasan.`
          : `Slot P${slotIdx + 1} dipotong pantas & disimpan.`
      );
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses gambar player.');
      setStatusMsg('');
    } finally {
      setBusySlot(-1);
    }
  };

  const handleRecutTolerance = async (slotIdx, nextTol) => {
    const rawFile = rawFilesRef.current.get(slotIdx);
    if (!rawFile) {
      setErrorMsg('Muat naik semula gambar slot ini untuk laras Tolerance secara langsung.');
      return;
    }
    setBusySlot(slotIdx);
    setErrorMsg('');
    setStatusMsg(`Potong semula P${slotIdx + 1} (Tolerance ${nextTol})...`);
    try {
      const res = await cutPlayerBackgroundFast(rawFile, { tolerance: nextTol, feather: 28 });
      if (!res?.blob) throw new Error('Potongan gagal.');
      const url = await uploadPlayerCutoutToStorage(res.blob, roomId);
      upsertPhotoSlot(slotIdx, url);
      setStatusMsg(`Tolerance dikemas kini (${nextTol}).`);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal potong semula.');
    } finally {
      setBusySlot(-1);
    }
  };

  const handleRunAiOnExisting = async (slotIdx) => {
    const existing = photos.find((p) => p.slotIdx === slotIdx);
    const source = rawFilesRef.current.get(slotIdx) || existing?.url;
    if (!source) return;
    setBusySlot(slotIdx);
    setErrorMsg('');
    setStatusMsg(`Menjalankan AI Cut pada P${slotIdx + 1}...`);
    try {
      const res = await cutPlayerBackgroundAI(source, {
        onProgress: (pct) => setStatusMsg(`AI Cut (${pct}%)...`),
      });
      if (!res?.blob) throw new Error('AI Cut gagal menghasilkan imej.');
      const url = await uploadPlayerCutoutToStorage(res.blob, roomId);
      upsertPhotoSlot(slotIdx, url);
      setStatusMsg(`AI Cut P${slotIdx + 1} selesai.`);
    } catch (err) {
      setErrorMsg(err?.message || 'AI Cut gagal. Cuba guna Berus manual.');
    } finally {
      setBusySlot(-1);
    }
  };

  // Manual Erase / Restore Brush
  const openBrushEditor = async (slotIdx) => {
    const photo = photos.find((p) => p.slotIdx === slotIdx);
    if (!photo?.url) return;
    setErrorMsg('');
    setBrushMode({ slotIdx, tool: 'erase', size: 22 });
    try {
      const workCanvas = await fileToWorkingCanvas(photo.url, 560);
      const rawFile = rawFilesRef.current.get(slotIdx);
      const origCanvas = await fileToWorkingCanvas(rawFile || photo.url, 560);
      origCanvasRef.current = origCanvas;
      const target = brushCanvasRef.current;
      if (target) {
        target.width = workCanvas.width;
        target.height = workCanvas.height;
        const tCtx = target.getContext('2d');
        tCtx?.clearRect(0, 0, target.width, target.height);
        tCtx?.drawImage(workCanvas, 0, 0);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membuka editor berus.');
      setBrushMode(null);
    }
  };

  const applyBrushAt = (clientX, clientY) => {
    const canvas = brushCanvasRef.current;
    if (!canvas || !brushMode) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const r = brushMode.size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (brushMode.tool === 'erase') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (origCanvasRef.current) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(origCanvasRef.current, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  };

  const saveBrushResult = async () => {
    const canvas = brushCanvasRef.current;
    if (!canvas || !brushMode) return;
    setBusySlot(brushMode.slotIdx);
    setStatusMsg('Menyimpan hasil berus...');
    try {
      const blob = await trimCanvasToPortraitBlob(canvas);
      if (!blob) throw new Error('Gagal simpan imej berus.');
      const url = await uploadPlayerCutoutToStorage(blob, roomId);
      upsertPhotoSlot(brushMode.slotIdx, url);
      setBrushMode(null);
      setStatusMsg('Hasil berus disimpan ke storan awan.');
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan hasil berus.');
    } finally {
      setBusySlot(-1);
    }
  };

  const applyLayoutPreset = (presetKey) => {
    const preset = PLAYER_LAYOUT_PRESETS[presetKey] || PLAYER_LAYOUT_PRESETS.tight4;
    const sorted = [...photos].sort((a, b) => a.slotIdx - b.slotIdx);
    const next = sorted.map((p, idx) => {
      const d = preset[idx] || preset[preset.length - 1];
      return { ...p, x: d.x, y: d.y, scale: d.scale, zIndex: d.zIndex, flipX: false };
    });
    commitPhotos(next);
  };

  const updateSelectedPhoto = (patch) => {
    const next = photos.map((p) => (p.slotIdx === selectedSlot ? { ...p, ...patch } : p));
    setPhotos(next);
  };

  const commitSelectedPhotoPatch = (patch) => {
    const next = photos.map((p) => (p.slotIdx === selectedSlot ? { ...p, ...patch } : p));
    commitPhotos(next);
  };

  const handlePreviewPointerDown = (e, photo) => {
    e.stopPropagation();
    setSelectedSlot(photo.slotIdx);
    dragRef.current = {
      slotIdx: photo.slotIdx,
      startX: e.clientX,
      startY: e.clientY,
      origX: photo.x,
      origY: photo.y,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  // Keep 1:1 scaled Hero Banner preview fitted cleanly inside the modal
  useEffect(() => {
    if (!open) return undefined;
    const el = previewRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const w = el.clientWidth || 640;
      setHeroPreviewScale(w / HERO_W);
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    update();
    return () => ro.disconnect();
  }, [open, brushMode]);

  const handlePreviewPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || !previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const scaleFactor = HERO_W / Math.max(1, rect.width);
    const nx = Math.round(d.origX + (e.clientX - d.startX) * scaleFactor);
    const ny = Math.round(d.origY + (e.clientY - d.startY) * scaleFactor);
    setPhotos((prev) =>
      prev.map((p) =>
        p.slotIdx === d.slotIdx
          ? { ...p, x: Math.max(-200, Math.min(1200, nx)), y: Math.max(-160, Math.min(260, ny)) }
          : p
      )
    );
  };

  const handlePreviewPointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    commitPhotos(photos);
  };

  const visibleRows = useMemo(
    () => rows.filter((r) => r && !r.hidden),
    [rows]
  );
  const rosterStats = useMemo(() => {
    let fullTeams = 0;
    let totalPhotos = 0;
    for (const r of visibleRows) {
      const cnt = Array.isArray(r.playerPhotos) ? r.playerPhotos.filter((p) => p?.url).length : 0;
      totalPhotos += cnt;
      if (cnt >= 4) fullTeams += 1;
    }
    return {
      totalTeams: visibleRows.length,
      fullTeams,
      totalPhotos,
      maxPhotos: visibleRows.length * 4,
    };
  }, [visibleRows]);

  const filteredRoster = useMemo(() => {
    return visibleRows.filter((r) => {
      const cnt = Array.isArray(r.playerPhotos) ? r.playerPhotos.filter((p) => p?.url).length : 0;
      if (rosterFilter === 'ready') return cnt >= 4;
      if (rosterFilter === 'missing') return cnt < 4;
      return true;
    });
  }, [visibleRows, rosterFilter]);

  if (!open) return null;

  const selectedPhoto = photos.find((p) => p.slotIdx === selectedSlot) || null;
  const flagUrl = activeRow ? getCountryFlagDataUrl(activeRow.countryCode, activeRow.countryFlag) : '';
  const bannerBg = buildSurfaceBg(
    style.bannerMode,
    style.bannerColor1,
    style.bannerColor2,
    style.bannerGradAngle,
    1
  );
  const bannerFontStack = resolveFontFamilyByName(style.bannerFont);
  const teamTagDisplay = String(activeRow?.teamTag || activeRow?.teamName || 'TEAM').toUpperCase();
  const teamTagFitPx =
    teamTagDisplay.length >= 10
      ? Math.round(style.bannerTagSizePx * 0.62)
      : teamTagDisplay.length >= 7
      ? Math.round(style.bannerTagSizePx * 0.78)
      : style.bannerTagSizePx;
  const previewStats =
    style.statsMode === 'manual'
      ? [
          { label: style.manualStatLabel1 || 'DAMAGE', value: manualStats.damage || '0' },
          { label: style.manualStatLabel2 || 'KNOCKS', value: manualStats.knocks || '0' },
          { label: style.manualStatLabel3 || 'AVG. SURVIVAL', value: manualStats.avgSurvival || '00:00' },
        ]
      : [
          { label: style.autoStatLabel1 || 'PLACE PTS.', value: String(activeRow?.placePts ?? 0) },
          { label: style.autoStatLabel2 || 'ELIMS', value: String(activeRow?.kills ?? 0) },
          { label: style.autoStatLabel3 || 'TOTAL PTS.', value: String(activeRow?.totalPts ?? 0) },
        ];

  const activeIdxInVisible = visibleRows.findIndex((r) => r.id === activeRow?.id);
  const goPrevTeam = () => {
    if (visibleRows.length === 0) return;
    const prevIdx = activeIdxInVisible <= 0 ? visibleRows.length - 1 : activeIdxInVisible - 1;
    setActiveRowId(visibleRows[prevIdx].id);
  };
  const goNextTeam = () => {
    if (visibleRows.length === 0) return;
    const nextIdx = activeIdxInVisible >= visibleRows.length - 1 ? 0 : activeIdxInVisible + 1;
    setActiveRowId(visibleRows[nextIdx].id);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Database Foto Player 20 Pasukan"
    >
      <div className="relative w-full max-w-[1440px] max-h-[92vh] overflow-hidden flex flex-col rounded-2xl bg-[#0D0F14] border border-white/15 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#11141C]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-400/35 flex items-center justify-center text-blue-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black uppercase tracking-wide text-white truncate">
                Database Foto Player ({rosterStats.fullTeams}/{rosterStats.totalTeams} Team Sedia · {rosterStats.totalPhotos}/{rosterStats.maxPhotos} Foto)
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Isi sekali sebelum match → auto simpan ke DB &amp; muncul automatik bila team Top 1 / WWCD.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrevTeam}
              title="Pasukan sebelumnya"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              aria-label="Pilih pasukan"
              value={activeRow?.id || ''}
              onChange={(e) => setActiveRowId(e.target.value)}
              className="h-8 px-2.5 rounded-lg bg-[#0A0C10] border border-white/15 text-xs font-bold text-white uppercase focus:outline-none focus:border-blue-400"
            >
              {visibleRows.map((r, i) => {
                const cnt = Array.isArray(r.playerPhotos) ? r.playerPhotos.filter((p) => p?.url).length : 0;
                return (
                  <option key={r.id} value={r.id} className="bg-zinc-950">
                    #{r.slot || i + 1} · {r.teamTag || r.teamName || `Team ${i + 1}`} ({cnt}/4)
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              onClick={goNextTeam}
              title="Pasukan seterusnya"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-8 h-8 ml-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-[228px_332px_1fr] gap-4">
          {/* Far Left: 20-Team Pre-Match Readiness Checklist */}
          <div className="flex flex-col rounded-xl bg-[#0A0C11] border border-white/10 overflow-hidden max-h-[680px]">
            <div className="p-2 border-b border-white/10 space-y-1.5">
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{
                    width: `${rosterStats.maxPhotos > 0 ? Math.round((rosterStats.totalPhotos / rosterStats.maxPhotos) * 100) : 0}%`,
                  }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                {[
                  ['all', 'Semua'],
                  ['missing', 'Belum'],
                  ['ready', '4/4'],
                ].map(([f, lbl]) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRosterFilter(f)}
                    className={`h-6 rounded text-[9px] font-bold uppercase cursor-pointer ${
                      rosterFilter === f
                        ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                        : 'bg-white/5 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {filteredRoster.map((r, i) => {
                const cnt = Array.isArray(r.playerPhotos) ? r.playerPhotos.filter((p) => p?.url).length : 0;
                const isCur = r.id === activeRow?.id;
                const isFull = cnt >= 4;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRowId(r.id)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left border transition cursor-pointer ${
                      isCur
                        ? 'bg-blue-500/20 border-blue-400/60 text-white'
                        : 'bg-transparent border-transparent hover:bg-white/[0.06] text-zinc-300'
                    }`}
                  >
                    <span className="text-[10px] font-mono text-zinc-500 w-5 shrink-0">
                      #{r.slot || i + 1}
                    </span>
                    {r.logoUrl ? (
                      <img src={r.logoUrl} alt="" className="w-5 h-5 object-contain shrink-0 rounded-[2px]" />
                    ) : (
                      <span className="w-5 h-5 rounded-[2px] bg-white/5 shrink-0" />
                    )}
                    <span className="text-[11px] font-bold uppercase truncate flex-1">
                      {r.teamTag || r.teamName || `SLOT ${r.slot || i + 1}`}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 text-[9px] font-mono font-black px-1.5 py-0.5 rounded shrink-0 ${
                        isFull
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : cnt > 0
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-white/5 text-zinc-500'
                      }`}
                    >
                      {isFull && <CheckCircle2 className="w-2.5 h-2.5" />}
                      {cnt}/4
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Middle: 4 player upload slots */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                4 Slot Player ({photos.length}/4)
              </span>
              <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                Tol.
                <input
                  type="range"
                  min={16}
                  max={95}
                  value={tolerance}
                  onChange={(e) => setTolerance(Number(e.target.value))}
                  className="w-20 accent-blue-500"
                />
                <span className="font-mono text-zinc-200 w-6 text-right">{tolerance}</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[0, 1, 2, 3].map((slotIdx) => {
                const photo = photos.find((p) => p.slotIdx === slotIdx);
                const isSelected = selectedSlot === slotIdx;
                const isBusy = busySlot === slotIdx;
                return (
                  <div
                    key={slotIdx}
                    onClick={() => setSelectedSlot(slotIdx)}
                    className={`rounded-xl p-2 border transition cursor-pointer ${
                      isSelected
                        ? 'bg-blue-500/10 border-blue-400/60'
                        : 'bg-[#12151E] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <input
                      ref={(el) => {
                        fileInputRefs.current[slotIdx] = el;
                      }}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) handleUploadSlot(slotIdx, f, false);
                      }}
                    />

                    <div
                      className="relative h-28 rounded-lg overflow-hidden border border-white/10 flex items-center justify-center"
                      style={{
                        backgroundImage:
                          'repeating-conic-gradient(#1f2430 0% 25%, #161a24 0% 50%)',
                        backgroundSize: '14px 14px',
                      }}
                    >
                      {isBusy ? (
                        <Loader2 className="w-5 h-5 text-blue-300 animate-spin" />
                      ) : photo?.url ? (
                        <img
                          src={photo.url}
                          alt={`P${slotIdx + 1}`}
                          className="h-full w-full object-contain object-bottom"
                          style={{ transform: photo.flipX ? 'scaleX(-1)' : 'none' }}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRefs.current[slotIdx]?.click();
                          }}
                          className="flex flex-col items-center gap-1 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase">Muat Naik P{slotIdx + 1}</span>
                        </button>
                      )}
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-black text-zinc-200">
                        P{slotIdx + 1}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRefs.current[slotIdx]?.click();
                        }}
                        className="flex-1 h-7 rounded-md bg-white/10 hover:bg-white/15 text-[10px] font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        {photo ? 'Ganti' : 'Upload'}
                      </button>
                      {photo && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            title="Potong semula guna AI (untuk latar bilik/bersepah)"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRunAiOnExisting(slotIdx);
                            }}
                            className="h-7 px-1.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/35 text-[10px] font-bold text-indigo-200 inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                          >
                            <Wand2 className="w-3 h-3" />
                            AI
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            title="Berus Padam / Pulih manual"
                            onClick={(e) => {
                              e.stopPropagation();
                              openBrushEditor(slotIdx);
                            }}
                            className="h-7 px-1.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 cursor-pointer disabled:opacity-50"
                          >
                            <Eraser className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            title="Padam foto slot ini"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitPhotos(photos.filter((p) => p.slotIdx !== slotIdx));
                            }}
                            className="h-7 px-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedPhoto && rawSlots[selectedSlot] && (
              <button
                type="button"
                disabled={busySlot >= 0}
                onClick={() => handleRecutTolerance(selectedSlot, tolerance)}
                className="w-full h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                Guna Tolerance ({tolerance}) pada P{selectedSlot + 1}
              </button>
            )}

            {/* Option C: Per-team Manual Stats */}
            <div className="rounded-xl bg-[#12151E] border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                  Stat Manual Top 1 (Opsyen C)
                </span>
                <span className="text-[10px] text-zinc-500">Mod Manual</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  ['damage', style.manualStatLabel1 || 'DAMAGE', '1900'],
                  ['knocks', style.manualStatLabel2 || 'KNOCKS', '8'],
                  ['avgSurvival', style.manualStatLabel3 || 'AVG. SURVIVAL', '27:57'],
                ].map(([key, label, ph]) => (
                  <label key={key} className="space-y-1">
                    <span className="block text-[9px] font-bold uppercase text-zinc-400 truncate">
                      {label}
                    </span>
                    <input
                      type="text"
                      value={manualStats[key]}
                      placeholder={ph}
                      onChange={(e) =>
                        setManualStats((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      onBlur={() => commitPhotos(photos, manualStats)}
                      className="w-full h-8 px-2 rounded-lg bg-[#090B10] border border-white/15 text-xs font-mono font-bold text-white focus:outline-none focus:border-blue-400"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live Tight Group Editor Canvas + Brush Editor */}
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Susunan Rapat Atas Banner (Seret Player Untuk Laras)
              </span>
              <div className="flex flex-wrap gap-1">
                {[
                  ['tight4', 'Rapat 4'],
                  ['trio3', 'Trio 3'],
                  ['duo2', 'Duo 2'],
                  ['spread4', 'Sebar 4'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => applyLayoutPreset(k)}
                    className="h-7 px-2.5 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-bold text-zinc-200 cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {brushMode ? (
              <div className="rounded-xl border border-emerald-400/35 bg-[#090B10] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBrushMode((m) => ({ ...m, tool: 'erase' }))}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        brushMode.tool === 'erase'
                          ? 'bg-rose-500/25 border border-rose-400/50 text-rose-200'
                          : 'bg-white/5 text-zinc-300'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5" /> Padam
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrushMode((m) => ({ ...m, tool: 'restore' }))}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        brushMode.tool === 'restore'
                          ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                          : 'bg-white/5 text-zinc-300'
                      }`}
                    >
                      <Paintbrush className="w-3.5 h-3.5" /> Pulih
                    </button>
                    <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 ml-2">
                      Saiz
                      <input
                        type="range"
                        min={6}
                        max={64}
                        value={brushMode.size}
                        onChange={(e) =>
                          setBrushMode((m) => ({ ...m, size: Number(e.target.value) }))
                        }
                        className="w-20 accent-emerald-400"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBrushMode(null)}
                      className="h-8 px-2.5 rounded-lg bg-white/5 text-[11px] font-semibold text-zinc-300 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={busySlot >= 0}
                      onClick={saveBrushResult}
                      className="h-8 px-3 rounded-lg bg-emerald-500 text-zinc-950 text-[11px] font-black cursor-pointer"
                    >
                      Simpan Berus
                    </button>
                  </div>
                </div>
                <div
                  className="flex justify-center rounded-lg overflow-hidden border border-white/10"
                  style={{
                    backgroundImage:
                      'repeating-conic-gradient(#252a36 0% 25%, #161a24 0% 50%)',
                    backgroundSize: '18px 18px',
                  }}
                >
                  <canvas
                    ref={brushCanvasRef}
                    className="max-h-[300px] w-auto cursor-crosshair touch-none"
                    onPointerDown={(e) => {
                      brushDrawRef.current = true;
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      applyBrushAt(e.clientX, e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (brushDrawRef.current) applyBrushAt(e.clientX, e.clientY);
                    }}
                    onPointerUp={() => {
                      brushDrawRef.current = false;
                    }}
                  />
                </div>
              </div>
            ) : (
              <div
                ref={previewRef}
                onPointerMove={handlePreviewPointerMove}
                onPointerUp={handlePreviewPointerUp}
                onPointerCancel={handlePreviewPointerUp}
                className="relative w-full rounded-xl overflow-hidden border border-white/15 select-none touch-none"
                style={{
                  aspectRatio: `${HERO_W} / ${HERO_H}`,
                  backgroundImage:
                    'repeating-conic-gradient(#1a1e28 0% 25%, #12151d 0% 50%)',
                  backgroundSize: '18px 18px',
                }}
              >
                {/* Exact 1:1 1728x340 Hero Banner replica scaled to fit modal */}
                <div
                  className="absolute top-0 left-0 origin-top-left"
                  style={{
                    width: `${HERO_W}px`,
                    height: `${HERO_H}px`,
                    transform: `scale(${heroPreviewScale})`,
                  }}
                >
                  <div
                    className="absolute inset-x-0 bottom-0 flex items-center justify-end pr-[28px] overflow-hidden"
                    style={{
                      height: `${HERO_BAR_H}px`,
                      background: bannerBg,
                      opacity: style.bannerOpacity,
                      border: `${style.bannerBorderPx}px solid ${style.bannerBorderColor}`,
                      borderRadius: `${style.bannerRadiusPx}px`,
                    }}
                  >
                    <div className="relative z-10 flex items-center gap-[20px]">
                      {style.showTop1Flag && flagUrl && (
                        <img
                          src={flagUrl}
                          alt=""
                          className="w-[52px] h-[34px] object-cover border border-white/25 shadow shrink-0"
                        />
                      )}
                      {style.showTop1Logo && activeRow?.logoUrl && (
                        <img
                          src={activeRow.logoUrl}
                          alt=""
                          className="w-[126px] h-[126px] object-contain shrink-0"
                        />
                      )}
                      <div className="flex flex-col">
                        <div
                          className="grid items-center mb-1"
                          style={{ gridTemplateColumns: '250px 168px 132px 190px' }}
                        >
                          <span
                            className="text-center font-bold uppercase tracking-[0.08em]"
                            style={{
                              color: style.bannerLabelColor,
                              fontFamily: bannerFontStack,
                              fontSize: `${style.bannerLabelSizePx}px`,
                            }}
                          >
                            TEAM
                          </span>
                          {previewStats.map((st) => (
                            <span
                              key={st.label}
                              className="text-center font-bold uppercase tracking-[0.08em] whitespace-nowrap"
                              style={{
                                color: style.bannerLabelColor,
                                fontFamily: bannerFontStack,
                                fontSize: `${style.bannerLabelSizePx}px`,
                              }}
                            >
                              {st.label}
                            </span>
                          ))}
                        </div>
                        <div
                          className="grid items-center"
                          style={{ gridTemplateColumns: '250px 168px 132px 190px' }}
                        >
                          <span
                            className="text-center font-black uppercase leading-none whitespace-nowrap px-2"
                            style={{
                              color: style.bannerTagColor,
                              fontFamily: bannerFontStack,
                              fontSize: `${teamTagFitPx}px`,
                            }}
                          >
                            {teamTagDisplay}
                          </span>
                          {previewStats.map((st) => (
                            <div
                              key={st.label}
                              className="flex items-center justify-center h-[88px] border-l border-white/45"
                            >
                              <span
                                className="font-black tabular-nums leading-none whitespace-nowrap"
                                style={{
                                  color: style.bannerTextColor,
                                  fontFamily: bannerFontStack,
                                  fontSize: `${style.bannerStatSizePx}px`,
                                }}
                              >
                                {st.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Full-width cutout layer — clipped ONLY at bottom edge of banner (matches Stage & OBS 1:1) */}
                  <div
                    className="absolute inset-x-0 top-0 overflow-hidden z-20"
                    style={{ bottom: `${HERO_CUTOUT_BOTTOM}px` }}
                  >
                    {photos.map((photo) => {
                      const isSel = selectedSlot === photo.slotIdx;
                      return (
                        <img
                          key={photo.slotIdx}
                          src={photo.url}
                          alt={`P${photo.slotIdx + 1}`}
                          draggable={false}
                          onPointerDown={(e) => handlePreviewPointerDown(e, photo)}
                          className={`absolute origin-bottom cursor-grab active:cursor-grabbing ${
                            isSel ? 'drop-shadow-[0_0_16px_rgba(215,255,0,0.95)]' : ''
                          }`}
                          style={{
                            left: `${HERO_CUTOUT_ORIGIN_X + photo.x}px`,
                            bottom: `${photo.y * -1}px`,
                            height: `${Math.round(290 * photo.scale)}px`,
                            width: 'auto',
                            maxWidth: 'none',
                            zIndex: 10 + (photo.zIndex || 1),
                            transform: photo.flipX ? 'scaleX(-1)' : 'none',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
                {photos.length === 0 && (
                  <div className="absolute inset-x-0 top-3 text-center text-[11px] font-semibold text-zinc-300 drop-shadow">
                    Muat naik 1–4 gambar player di kiri — pratonton ini tepat 1:1 dengan Hero Banner sebenar.
                  </div>
                )}
              </div>
            )}

            {/* Selected player fine controls */}
            {selectedPhoto && !brushMode && (
              <div className="rounded-xl bg-[#12151E] border border-white/10 p-3 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <label className="space-y-1">
                  <span className="flex justify-between text-[10px] font-bold text-zinc-400 uppercase">
                    <span>Scale P{selectedPhoto.slotIdx + 1}</span>
                    <span className="font-mono text-white">{selectedPhoto.scale.toFixed(2)}×</span>
                  </span>
                  <input
                    type="range"
                    min={0.45}
                    max={1.8}
                    step={0.01}
                    value={selectedPhoto.scale}
                    onChange={(e) => updateSelectedPhoto({ scale: Number(e.target.value) })}
                    onPointerUp={(e) =>
                      commitSelectedPhotoPatch({ scale: Number(e.currentTarget.value) })
                    }
                    className="w-full accent-blue-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="flex justify-between text-[10px] font-bold text-zinc-400 uppercase">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3 h-3" /> Layer
                    </span>
                    <span className="font-mono text-white">{selectedPhoto.zIndex}</span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={selectedPhoto.zIndex}
                    onChange={(e) => updateSelectedPhoto({ zIndex: Number(e.target.value) })}
                    onPointerUp={(e) =>
                      commitSelectedPhotoPatch({ zIndex: Number(e.currentTarget.value) })
                    }
                    className="w-full accent-blue-500"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => commitSelectedPhotoPatch({ flipX: !selectedPhoto.flipX })}
                  className={`h-8 rounded-lg border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    selectedPhoto.flipX
                      ? 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                      : 'bg-white/5 border-white/10 text-zinc-200'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" /> Flip X
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const def = PLAYER_LAYOUT_PRESETS.tight4[selectedPhoto.slotIdx];
                    commitSelectedPhotoPatch(def);
                  }}
                  className="h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-zinc-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            )}

            {(statusMsg || errorMsg) && (
              <div
                className={`px-3 py-2 rounded-lg text-[11px] font-semibold border ${
                  errorMsg
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                    : 'bg-blue-500/10 border-blue-400/30 text-blue-200'
                }`}
              >
                {errorMsg || statusMsg}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
