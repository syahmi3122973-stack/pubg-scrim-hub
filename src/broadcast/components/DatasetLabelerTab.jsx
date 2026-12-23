import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Database,
  FolderDown,
  Images,
  Keyboard,
  RefreshCw,
  Tag,
} from 'lucide-react';
import {
  captureWindowPreviewBlob,
  exportDatasetForPython,
  extractDatasetCrops,
  getDatasetStats,
  listCalibrationProfiles,
  listCaptureWindows,
  loadImageBytesPreviewBlob,
  saveDatasetLabels,
} from '../api/localSocket';

const FALLBACK_ROI = {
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

const LABEL_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10_noise'];

export default function DatasetLabelerTab() {
  const [windows, setWindows] = useState([]);
  const [selectedWinId, setSelectedWinId] = useState('');
  const [roiConfig, setRoiConfig] = useState(FALLBACK_ROI);
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileName, setSelectedProfileName] = useState('');

  const [screenshots, setScreenshots] = useState([]); // { id, name, buffer }
  const [activeShotId, setActiveShotId] = useState('');
  const [extraction, setExtraction] = useState(null); // { slotCrops, killCrops }
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [lastAnchorIdx, setLastAnchorIdx] = useState(null);
  const [labeledMap, setLabeledMap] = useState(() => new Map()); // cropKey -> '0'..'9' | '10_noise'

  const [stats, setStats] = useState(null);
  const [exportInfo, setExportInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const multiFileRef = useRef(null);

  const flashNotice = useCallback((msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2500);
  }, []);

  const refreshMeta = useCallback(async () => {
    try {
      const [wins, profs, st] = await Promise.all([
        listCaptureWindows().catch(() => []),
        listCalibrationProfiles().catch(() => []),
        getDatasetStats().catch(() => null),
      ]);
      setWindows(wins);
      if (wins.length > 0) {
        setSelectedWinId((prev) =>
          prev && wins.some((w) => String(w.id) === String(prev)) ? prev : String(wins[0].id)
        );
      }
      setProfiles(profs);
      if (profs.length > 0) {
        setSelectedProfileName((prev) => prev || profs[0].profileName);
        try {
          setRoiConfig(JSON.parse(profs[0].roiConfigJson));
        } catch {
          // Keep fallback ROI
        }
      }
      if (st) setStats(st);
    } catch (err) {
      setError(err?.message || 'Gagal memuat metadata dataset');
    }
  }, []);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  const allCrops = useMemo(() => {
    if (!extraction) return [];
    const tagPrefix = activeShotId || 'live';
    return [
      ...(extraction.slotCrops || []).map((c) => ({ ...c, cropKey: `${tagPrefix}:${c.tempId}` })),
      ...(extraction.killCrops || []).map((c) => ({ ...c, cropKey: `${tagPrefix}:${c.tempId}` })),
    ];
  }, [extraction, activeShotId]);

  const runSegmentation = useCallback(
    async (cfg) => {
      const res = await extractDatasetCrops(cfg || roiConfig);
      setExtraction(res);
      const firstKey =
        res.slotCrops?.[0]?.tempId || res.killCrops?.[0]?.tempId || '';
      const tagPrefix = activeShotId || 'live';
      setSelectedIds(firstKey ? new Set([`${tagPrefix}:${firstKey}`]) : new Set());
      setLastAnchorIdx(0);
    },
    [roiConfig, activeShotId]
  );

  const handleFilesPicked = async (ev) => {
    const files = Array.from(ev.target.files || []);
    ev.target.value = '';
    if (files.length === 0) return;

    setBusy(true);
    setError('');
    try {
      const loaded = await Promise.all(
        files.map(async (f, i) => ({
          id: `ss-${Date.now()}-${i}`,
          name: f.name,
          buffer: await f.arrayBuffer(),
        }))
      );
      setScreenshots((prev) => [...prev, ...loaded]);
      const first = loaded[0];
      setActiveShotId(first.id);
      await loadImageBytesPreviewBlob(first.buffer);
      const res = await extractDatasetCrops(roiConfig);
      setExtraction(res);
      const fk = res.slotCrops?.[0]?.tempId || res.killCrops?.[0]?.tempId || '';
      setSelectedIds(fk ? new Set([`${first.id}:${fk}`]) : new Set());
      setLastAnchorIdx(0);
      flashNotice(`${loaded.length} screenshot dimuat • ${(res.slotCrops?.length || 0) + (res.killCrops?.length || 0)} crop diekstrak`);
    } catch (err) {
      setError(err?.message || 'Gagal memproses screenshot');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectScreenshot = async (shot) => {
    setBusy(true);
    setError('');
    try {
      setActiveShotId(shot.id);
      await loadImageBytesPreviewBlob(shot.buffer);
      const res = await extractDatasetCrops(roiConfig);
      setExtraction(res);
      const fk = res.slotCrops?.[0]?.tempId || res.killCrops?.[0]?.tempId || '';
      setSelectedIds(fk ? new Set([`${shot.id}:${fk}`]) : new Set());
      setLastAnchorIdx(0);
    } catch (err) {
      setError(err?.message || 'Gagal menukar screenshot');
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureLiveWindow = async () => {
    if (!selectedWinId) return;
    setBusy(true);
    setError('');
    try {
      await captureWindowPreviewBlob(selectedWinId);
      const liveId = `live-${Date.now()}`;
      setActiveShotId(liveId);
      const res = await extractDatasetCrops(roiConfig);
      setExtraction(res);
      const fk = res.slotCrops?.[0]?.tempId || res.killCrops?.[0]?.tempId || '';
      setSelectedIds(fk ? new Set([`${liveId}:${fk}`]) : new Set());
      setLastAnchorIdx(0);
      flashNotice(`Frame GameLoop ditangkap · ${(res.slotCrops?.length || 0) + (res.killCrops?.length || 0)} crop`);
    } catch (err) {
      setError(err?.message || 'Gagal menangkap tetingkap GameLoop');
    } finally {
      setBusy(false);
    }
  };

  const applyLabelToSelection = useCallback(
    async (labelValue) => {
      if (allCrops.length === 0 || selectedIds.size === 0) return;
      const targets = allCrops.filter((c) => selectedIds.has(c.cropKey));
      if (targets.length === 0) return;

      const cleanLabel =
        labelValue.toUpperCase() === 'X' || labelValue === '10_noise'
          ? '10_noise'
          : labelValue;

      // Optimistic local badge + advance selection to next unlabeled crop
      setLabeledMap((prev) => {
        const next = new Map(prev);
        for (const t of targets) next.set(t.cropKey, cleanLabel);
        return next;
      });

      const lastSelected = targets[targets.length - 1];
      const lastPos = allCrops.findIndex((c) => c.cropKey === lastSelected.cropKey);
      let nextFocusIdx = -1;
      for (let i = lastPos + 1; i < allCrops.length; i += 1) {
        if (!labeledMap.has(allCrops[i].cropKey) && !selectedIds.has(allCrops[i].cropKey)) {
          nextFocusIdx = i;
          break;
        }
      }
      if (nextFocusIdx >= 0) {
        setSelectedIds(new Set([allCrops[nextFocusIdx].cropKey]));
        setLastAnchorIdx(nextFocusIdx);
      }

      try {
        const payload = targets.map((t) => ({
          regionType: t.regionType,
          trueLabel: cleanLabel,
          isDimmedRow: Boolean(t.isDimmedRow),
          rawCropBase64: t.rawCropBase64,
          source: 'MANUAL_TRAINER',
        }));
        const nextStats = await saveDatasetLabels(payload);
        if (nextStats) setStats(nextStats);
        flashNotice(
          `${targets.length} crop dilabel [${cleanLabel === '10_noise' ? 'NOISE' : cleanLabel}] & disimpan`
        );
      } catch (err) {
        setError(err?.message || 'Gagal menyimpan label ke SQLite');
      }
    },
    [allCrops, selectedIds, labeledMap, flashNotice]
  );

  // Fast Keyboard Shortcuts: 0–9 and X (NOISE), Arrow navigation
  useEffect(() => {
    const onKeyDown = (ev) => {
      const tag = ev.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (allCrops.length === 0) return;

      const k = ev.key;
      if (/^[0-9]$/.test(k)) {
        ev.preventDefault();
        applyLabelToSelection(k);
      } else if (k === 'x' || k === 'X') {
        ev.preventDefault();
        applyLabelToSelection('10_noise');
      } else if (k === 'ArrowRight' || k === 'ArrowDown') {
        ev.preventDefault();
        const cur = lastAnchorIdx ?? 0;
        const nxt = Math.min(allCrops.length - 1, cur + 1);
        setSelectedIds(new Set([allCrops[nxt].cropKey]));
        setLastAnchorIdx(nxt);
      } else if (k === 'ArrowLeft' || k === 'ArrowUp') {
        ev.preventDefault();
        const cur = lastAnchorIdx ?? 0;
        const prv = Math.max(0, cur - 1);
        setSelectedIds(new Set([allCrops[prv].cropKey]));
        setLastAnchorIdx(prv);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allCrops, lastAnchorIdx, applyLabelToSelection]);

  const handleCropClick = (crop, idx, ev) => {
    if (ev.shiftKey && lastAnchorIdx !== null) {
      const lo = Math.min(lastAnchorIdx, idx);
      const hi = Math.max(lastAnchorIdx, idx);
      const next = new Set(ev.ctrlKey || ev.metaKey ? selectedIds : []);
      for (let i = lo; i <= hi; i += 1) {
        if (allCrops[i]) next.add(allCrops[i].cropKey);
      }
      setSelectedIds(next);
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(crop.cropKey)) next.delete(crop.cropKey);
        else next.add(crop.cropKey);
        return next;
      });
      setLastAnchorIdx(idx);
      return;
    }
    setSelectedIds(new Set([crop.cropKey]));
    setLastAnchorIdx(idx);
  };

  const handleExportDataset = async () => {
    setBusy(true);
    setError('');
    try {
      const summary = await exportDatasetForPython();
      setExportInfo(summary);
      await refreshMeta();
      flashNotice(`Dieksport ${summary.totalExported} imej ke ml-trainer/raw_dataset/`);
    } catch (err) {
      setError(err?.message || 'Gagal eksport dataset ke Python');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectProfile = async (name) => {
    setSelectedProfileName(name);
    const match = profiles.find((p) => p.profileName === name);
    if (!match) return;
    try {
      const parsed = JSON.parse(match.roiConfigJson);
      setRoiConfig(parsed);
      if (extraction) {
        await runSegmentation(parsed);
      }
    } catch {
      // Ignore malformed profile
    }
  };

  const renderCropCard = (crop, globalIdx) => {
    const isSel = selectedIds.has(crop.cropKey);
    const lbl = labeledMap.get(crop.cropKey);
    return (
      <button
        key={crop.cropKey}
        type="button"
        onClick={(ev) => handleCropClick(crop, globalIdx, ev)}
        className={`group rounded-xl p-2 border text-left transition cursor-pointer flex flex-col gap-1.5 ${
          isSel
            ? 'bg-[#D7FF00]/12 border-[#D7FF00] ring-2 ring-[#D7FF00]/40'
            : lbl
            ? 'bg-emerald-950/20 border-emerald-500/40 hover:border-emerald-400'
            : 'bg-[#11131B] border-white/[0.08] hover:border-white/[0.22]'
        }`}
      >
        <div className="flex items-center justify-between gap-1 text-[9px] font-mono">
          <span className="text-zinc-400">
            C{crop.cardIndex + 1}
            {crop.rowIndex !== null && crop.rowIndex !== undefined ? `·R${crop.rowIndex + 1}` : ''}
          </span>
          {lbl ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-zinc-950 font-black">
              {lbl === '10_noise' ? 'NOISE' : lbl}
            </span>
          ) : crop.isDimmedRow ? (
            <span className="px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">DIM</span>
          ) : (
            <span className="text-zinc-500">#{crop.digitIndex + 1}</span>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 bg-black/70 rounded-lg p-1.5 border border-white/[0.05]">
          <img
            src={`data:image/png;base64,${crop.rawCropBase64}`}
            alt="Raw crop"
            style={{ imageRendering: 'pixelated' }}
            className="h-9 w-auto max-w-[36px] object-contain"
          />
          <span className="text-zinc-600 text-[9px]">→</span>
          <img
            src={`data:image/png;base64,${crop.norm16x24Base64}`}
            alt="16x24 tensor"
            style={{ imageRendering: 'pixelated' }}
            className="h-9 w-6 object-contain border border-white/[0.10] bg-black"
          />
        </div>

        <div className="flex items-center justify-between text-[9px] font-mono text-zinc-500">
          <span>{crop.srcW}×{crop.srcH}</span>
          <span>16×24</span>
        </div>
      </button>
    );
  };

  const slotCount = extraction?.slotCrops?.length || 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08090D] text-zinc-100 overflow-hidden">
      <input
        ref={multiFileRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleFilesPicked}
      />

      {/* Top Toolbar */}
      <div className="px-3 sm:px-4 py-2.5 bg-[#0D0E14] border-b border-white/[0.08] flex items-center justify-between gap-2.5 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-7 h-7 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/40 flex items-center justify-center text-[#D7FF00]">
            <Tag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-white leading-tight">
              AI Dataset Labeler (30-Second Trainer)
            </h2>
            <p className="text-[10px] font-mono text-zinc-400">
              Max-Channel SLOT + Anchor `/`..`E` KILL · Tensor NCHW [1, 1, 24, 16] f32
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {profiles.length > 0 && (
            <select
              value={selectedProfileName}
              onChange={(e) => handleSelectProfile(e.target.value)}
              aria-label="Profil kalibrasi ROI"
              className="h-8 max-w-[180px] rounded-lg bg-[#14151D] border border-white/[0.10] px-2 text-xs text-zinc-200"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.profileName} className="bg-zinc-950">
                  ROI: {p.profileName}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => multiFileRef.current?.click()}
            className="h-8 px-3 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.12] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Images className="w-3.5 h-3.5 text-[#D7FF00]" />
            <span>Muat Banyak Screenshot</span>
          </button>

          <select
            value={selectedWinId}
            onChange={(e) => setSelectedWinId(e.target.value)}
            aria-label="Pilih tetingkap GameLoop"
            className="h-8 max-w-[170px] rounded-lg bg-[#14151D] border border-white/[0.10] px-2 text-xs text-zinc-200"
          >
            {windows.length === 0 && <option value="">Tiada Tetingkap</option>}
            {windows.map((w) => (
              <option key={w.id} value={String(w.id)} className="bg-zinc-950">
                {w.isGameloopHint ? '★ ' : ''}
                {w.title || w.appName}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busy || !selectedWinId}
            onClick={handleCaptureLiveWindow}
            className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.12] text-xs font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" />
            <span>Capture Live</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleExportDataset}
            className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <FolderDown className="w-3.5 h-3.5" />
            <span>Export Dataset for Python</span>
          </button>
        </div>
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

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Grouped Crops Grid */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {screenshots.length > 0 && (
            <div className="px-3 py-1.5 bg-[#0A0B10] border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto shrink-0">
              <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                {screenshots.length} Fail:
              </span>
              {screenshots.map((shot) => (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => handleSelectScreenshot(shot)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono truncate max-w-[160px] border cursor-pointer shrink-0 ${
                    activeShotId === shot.id
                      ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00] font-bold'
                      : 'bg-[#14151D] border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  {shot.name}
                </button>
              ))}
            </div>
          )}

          {/* Fast Keyboard Action Strip */}
          <div className="px-3 py-2 bg-[#0E1017] border-b border-white/[0.06] flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-300">
              <Keyboard className="w-3.5 h-3.5 text-[#D7FF00]" />
              <span>Tekan <b className="text-white">0–9</b> atau <b className="text-rose-300">X (NOISE)</b> untuk label ({selectedIds.size} dipilih · Shift+Klik pilih julat)</span>
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => applyLabelToSelection(d)}
                  className="w-7 h-7 rounded bg-[#181A24] hover:bg-[#D7FF00] hover:text-zinc-950 border border-white/[0.10] font-mono text-xs font-black transition cursor-pointer disabled:opacity-35"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => applyLabelToSelection('10_noise')}
                className="h-7 px-2 rounded bg-rose-500/15 hover:bg-rose-500/35 border border-rose-500/40 text-rose-300 font-mono text-[10px] font-bold cursor-pointer disabled:opacity-35"
              >
                X NOISE
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-5">
            {!extraction ? (
              <div className="h-full min-h-[260px] rounded-2xl border border-dashed border-white/[0.12] bg-[#0B0C11] flex flex-col items-center justify-center p-6 text-center space-y-2">
                <Images className="w-8 h-8 text-zinc-600" />
                <p className="text-sm font-bold text-zinc-200">
                  Muatkan Screenshot GameLoop atau Tekan Capture Live
                </p>
                <p className="text-xs text-zinc-400 max-w-md">
                  Rust akan memotong setiap digit SLOT (Max-Channel) dan digit KILL_HEADER (`/` .. `E`) secara automatik menjadi tensor berterusan `16×24` (`0.0–1.0`).
                </p>
              </div>
            ) : (
              <>
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      SLOT Digits · Color-Safe Max-Channel ({extraction.slotCrops?.length || 0})
                    </h3>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-9 gap-2">
                    {(extraction.slotCrops || []).map((c, idx) => renderCropCard(c, idx))}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#D7FF00]">
                      KILL_HEADER Digits · Anchor `/` .. `E` ({extraction.killCrops?.length || 0})
                    </h3>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-9 gap-2">
                    {(extraction.killCrops || []).map((c, idx) =>
                      renderCropCard(c, slotCount + idx)
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>

        {/* Right: SQLite Class Histogram & Python Export Info */}
        <aside className="w-full lg:w-[310px] shrink-0 bg-[#0B0C11] border-t lg:border-t-0 lg:border-l border-white/[0.08] p-3 overflow-y-auto space-y-3.5">
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Database className="w-3.5 h-3.5 text-[#D7FF00]" />
                <span>ai_training_dataset</span>
              </div>
              <button
                type="button"
                onClick={refreshMeta}
                title="Segarkan statistik SQLite"
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">Jumlah Sampel:</span>
              <span className="text-[#D7FF00] font-black tabular-nums">{stats?.total ?? 0}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
              {LABEL_KEYS.map((lbl) => (
                <div
                  key={lbl}
                  className="rounded-lg bg-[#090A0E] border border-white/[0.06] px-2 py-1 flex items-center justify-between"
                >
                  <span className={lbl === '10_noise' ? 'text-rose-300 font-bold' : 'text-zinc-300 font-bold'}>
                    {lbl === '10_noise' ? 'NOISE' : lbl}
                  </span>
                  <span className="text-white tabular-nums">{stats?.byLabel?.[lbl] ?? 0}</span>
                </div>
              ))}
            </div>
          </section>

          {exportInfo && (
            <section className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 p-3 space-y-1.5 text-[11px] font-mono">
              <div className="font-sans text-xs font-bold text-emerald-300">
                Eksport Python Selesai ({exportInfo.totalExported} imej)
              </div>
              <div className="text-zinc-300 break-all">{exportInfo.exportDir}</div>
              <div className="text-zinc-400 break-all">{exportInfo.metadataPath}</div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
