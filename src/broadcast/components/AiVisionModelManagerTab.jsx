import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Database,
  Download,
  FileJson,
  FolderOpen,
  RefreshCw,
  Trophy,
  X,
} from 'lucide-react';
import {
  activateRegisteredModel,
  dismissVisionAnomaly,
  exportDatasetForPython,
  finalizeMatchAndExport,
  getDatasetStats,
  getMatchEngineSnapshot,
  pickOnnxModelFilePath,
  registerAndLoadModel,
  resolveVisionAnomaly,
} from '../api/localSocket';

const LABEL_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10_noise'];

function downloadTextFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AiVisionModelManagerTab() {
  const [recentAnomalies, setRecentAnomalies] = useState([]);
  const [datasetStats, setDatasetStats] = useState({ total: 0, exportedCount: 0, byLabel: {} });
  const [models, setModels] = useState([]);
  const [onnxStatus, setOnnxStatus] = useState({ loaded: false, versionTag: '', onnxPath: '', domains: {} });
  const [finalExport, setFinalExport] = useState(null);

  const [versionTag, setVersionTag] = useState('v2');
  const [modelDomain, setModelDomain] = useState('SPECTATOR_3X3');
  const [onnxPath, setOnnxPath] = useState('');
  const [valAccuracy, setValAccuracy] = useState('');
  const [sampleCount, setSampleCount] = useState('');
  const [exportSummary, setExportSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flashNotice = useCallback((msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2800);
  }, []);

  const refreshAll = useCallback(async () => {
    setError('');
    try {
      const [snap, stats] = await Promise.all([
        getMatchEngineSnapshot('active-match'),
        getDatasetStats().catch(() => null),
      ]);
      if (snap) {
        setRecentAnomalies(snap.recentAnomalies || snap.anomalies || []);
        setModels(snap.models || []);
        if (snap.onnxStatus) setOnnxStatus(snap.onnxStatus);
        if (snap.datasetStats) setDatasetStats(snap.datasetStats);
      }
      if (stats) setDatasetStats(stats);
    } catch (err) {
      setError(err?.message || 'Gagal memuat data AI Vision & Model Manager');
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleResolve = async (anom, value) => {
    setError('');
    try {
      await resolveVisionAnomaly({
        anomalyId: anom.id,
        resolvedValue: value,
        promoteToDataset: true,
        slotNumber: anom.slotNumber ?? null,
        rowIndex: anom.rowIndex ?? null,
        source: 'DESKTOP_REVIEW',
      });
      flashNotice(`Anomali #${anom.id} disahkan = ${value === 10 ? 'NOISE' : value} & masuk dataset`);
      await refreshAll();
    } catch (err) {
      setError(err?.message || 'Gagal menyelesaikan anomali');
    }
  };

  const handleDismiss = async (anomId) => {
    setError('');
    try {
      await dismissVisionAnomaly(anomId);
      flashNotice(`Anomali #${anomId} diketepikan`);
      await refreshAll();
    } catch (err) {
      setError(err?.message || 'Gagal mengetepikan anomali');
    }
  };

  const handleExportDataset = async () => {
    setBusy(true);
    setError('');
    try {
      const summary = await exportDatasetForPython();
      setExportSummary(summary);
      flashNotice(`Dataset dieksport (${summary.totalExported} sampel) ke ${summary.exportDir}`);
      await refreshAll();
    } catch (err) {
      setError(err?.message || 'Gagal eksport dataset Python');
    } finally {
      setBusy(false);
    }
  };

  const handleImportModel = async (ev) => {
    ev.preventDefault();
    if (!versionTag.trim() || !onnxPath.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await registerAndLoadModel({
        versionTag: versionTag.trim(),
        onnxFilePath: onnxPath.trim(),
        validationAccuracy: valAccuracy !== '' ? Number(valAccuracy) : null,
        trainingSamplesCount: sampleCount !== '' ? Number(sampleCount) : null,
        domain: modelDomain,
      });
      if (res?.onnxStatus) setOnnxStatus(res.onnxStatus);
      flashNotice(`Model "${versionTag.trim()}" (${modelDomain}) diimport & hot-reload aktif!`);
      await refreshAll();
    } catch (err) {
      setError(err?.message || 'Gagal import / hot-reload model ONNX');
    } finally {
      setBusy(false);
    }
  };

  const handleActivateModel = async (m) => {
    setBusy(true);
    setError('');
    try {
      const dom = m.domain || 'SPECTATOR_3X3';
      const res = await activateRegisteredModel({
        modelId: m.id,
        versionTag: m.versionTag,
        domain: dom,
      });
      if (res?.onnxStatus) setOnnxStatus(res.onnxStatus);
      flashNotice(`Model "${m.versionTag}" (${dom}) diaktifkan & hot-reload tanpa restart!`);
      await refreshAll();
    } catch (err) {
      setError(err?.message || 'Gagal aktifkan model');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalizeMatch = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await finalizeMatchAndExport();
      setFinalExport(res?.export || null);
      flashNotice('Match dikunci & keputusan WWCD sedia dieksport!');
    } catch (err) {
      setError(err?.message || 'Gagal mengunci match');
    } finally {
      setBusy(false);
    }
  };

  const maxClassCount = Math.max(
    1,
    ...LABEL_KEYS.map((k) => Number(datasetStats.byLabel?.[k] || 0))
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08090D] text-zinc-100 overflow-hidden">
      {/* Header */}
      <header className="px-4 py-3 bg-[#0D0E14] border-b border-white/10 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#CCFF00]/15 border border-[#CCFF00]/40 flex items-center justify-center text-[#CCFF00]">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white leading-tight">
              AI Vision Review &amp; Model Manager
            </h1>
            <p className="text-[11px] font-mono text-zinc-400">
              Self-Learning Anomaly Loop · Hot-Reload tract-onnx · Finalize Match Export
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {['SPECTATOR_3X3', 'RESULT_GOLD'].map((dom) => {
            const st = onnxStatus.domains?.[dom] || (dom === 'SPECTATOR_3X3' ? onnxStatus : null);
            const active = Boolean(st?.loaded);
            return (
              <span
                key={dom}
                className={`px-2.5 py-1 rounded-full border text-[10px] font-mono font-bold ${
                  active
                    ? dom === 'RESULT_GOLD'
                      ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-white/[0.04] border-white/10 text-zinc-400'
                }`}
              >
                {dom === 'RESULT_GOLD' ? 'RESULT' : 'SPEC'}: {active ? st.versionTag : 'tiada'}
              </span>
            );
          })}
          <button
            type="button"
            onClick={refreshAll}
            className="h-8 w-8 rounded-lg bg-[#151722] border border-white/10 text-zinc-200 flex items-center justify-center cursor-pointer"
            title="Segarkan"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {(error || notice) && (
        <div
          className={`px-4 py-2 text-xs font-mono border-b shrink-0 flex items-center justify-between ${
            error
              ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
              : 'bg-emerald-950/35 border-emerald-500/35 text-emerald-300'
          }`}
        >
          <span>{error || notice}</span>
          {notice && <Check className="w-3.5 h-3.5" />}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-4">
        {/* Left: Anomaly Review Queue */}
        <section className="rounded-2xl bg-[#0D0E14] border border-white/10 flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#12131B] border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <AlertTriangle className="w-4 h-4" />
              <span>Vision Anomaly Queue ({recentAnomalies.length})</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">
              1-klik sahkan → promote ke ai_training_dataset
            </span>
          </div>

          <div className="p-3 space-y-2.5 max-h-[620px] overflow-y-auto">
            {recentAnomalies.length === 0 ? (
              <p className="text-xs font-mono text-zinc-500 py-8 text-center">
                Tiada rekod anomali lagi. Anomali akan muncul secara automatik bila confidence rendah atau conservation violation.
              </p>
            ) : (
              recentAnomalies.map((a) => {
                const resolved = a.resolvedValue !== null && a.resolvedValue !== undefined;
                return (
                  <div
                    key={a.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      resolved
                        ? 'bg-[#101218] border-white/5 opacity-70'
                        : 'bg-[#15140E] border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {a.croppedRoiBase64 && (
                        <img
                          src={`data:image/png;base64,${a.croppedRoiBase64}`}
                          alt="Crop ROI"
                          style={{ imageRendering: 'pixelated' }}
                          className="h-10 w-auto min-w-[36px] rounded bg-black border border-white/15 p-0.5 shrink-0"
                        />
                      )}
                      <div className="flex-1 min-w-0 font-mono text-[11px]">
                        <div className="font-bold text-white truncate">
                          #{a.id} · Slot #{a.slotNumber ?? '?'} {a.teamTag || ''} R{(a.rowIndex ?? 0) + 1}{' '}
                          {a.playerIgn ? `(${a.playerIgn})` : ''}
                        </div>
                        <div className="text-zinc-400 truncate">
                          {a.rejectionReason} · C1:{a.candidate1Val} ({Math.round((a.candidate1Score || 0) * 100)}%) · C2:{a.candidate2Val}
                        </div>
                      </div>
                      {resolved ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-bold shrink-0">
                          {a.resolvedValue === -1
                            ? 'DISMISSED'
                            : a.resolvedValue === 10
                            ? 'NOISE'
                            : `VAL=${a.resolvedValue}`}
                          {a.promotedToDataset ? ' · SAVED' : ''}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDismiss(a.id)}
                          className="w-7 h-7 rounded bg-white/10 hover:bg-rose-500/30 text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
                          title="Dismiss"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {!resolved && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleResolve(a, d)}
                            className="w-8 h-8 rounded-lg bg-[#1F2230] hover:bg-[#CCFF00] hover:text-zinc-950 font-mono text-xs font-bold cursor-pointer"
                          >
                            {d}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleResolve(a, 10)}
                          className="h-8 px-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 font-mono text-[11px] font-bold cursor-pointer"
                        >
                          10_noise
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Stack: Dataset Balance, Model Registry, Finalize & Export */}
        <div className="space-y-4">
          {/* Dataset Balance */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Database className="w-4 h-4 text-[#CCFF00]" />
                <span>Dataset Balance ({datasetStats.total || 0} sampel)</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleExportDataset}
                className="h-8 px-3 rounded-lg bg-[#CCFF00] hover:bg-[#e1ff57] text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export for Python</span>
              </button>
            </div>
            <div className="space-y-1.5 font-mono text-[11px]">
              {LABEL_KEYS.map((key) => {
                const count = Number(datasetStats.byLabel?.[key] || 0);
                const pct = Math.round((count / maxClassCount) * 100);
                return (
                  <div key={key} className="grid grid-cols-[72px_1fr_38px] items-center gap-2">
                    <span className="text-zinc-300">{key}</span>
                    <div className="h-2.5 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${key === '10_noise' ? 'bg-amber-400' : 'bg-[#CCFF00]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-right text-zinc-400 tabular-nums">{count}</span>
                  </div>
                );
              })}
            </div>
            {exportSummary && (
              <div className="rounded-lg bg-[#11131B] border border-white/10 p-2.5 font-mono text-[10px] text-emerald-300 break-all">
                Dieksport ({exportSummary.totalExported}) ke: {exportSummary.exportDir}
              </div>
            )}
          </section>

          {/* Model Registry */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/10 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-white">Model Manager (Dual-Domain · Hot-Reload)</div>
              <select
                value={modelDomain}
                onChange={(e) => setModelDomain(e.target.value)}
                aria-label="Pilih domain model ONNX"
                className="h-7 rounded-lg bg-[#151722] border border-white/15 px-2 font-mono text-[10px] text-white"
              >
                <option value="SPECTATOR_3X3">SPECTATOR_3X3</option>
                <option value="RESULT_GOLD">RESULT_GOLD</option>
              </select>
            </div>
            <form onSubmit={handleImportModel} className="space-y-2">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={versionTag}
                  onChange={(e) => setVersionTag(e.target.value)}
                  placeholder="v2"
                  className="w-20 h-8 rounded-lg bg-[#151722] border border-white/10 px-2 font-mono text-white"
                />
                <input
                  type="text"
                  value={onnxPath}
                  onChange={(e) => setOnnxPath(e.target.value)}
                  placeholder="ml-trainer/output/pubg_digits_v2.onnx"
                  className="flex-1 min-w-0 h-8 rounded-lg bg-[#151722] border border-white/10 px-2 font-mono text-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await pickOnnxModelFilePath();
                    if (p) setOnnxPath(p);
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#1C1F2D] border border-white/10 text-zinc-200 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <input
                  type="number"
                  step="0.01"
                  value={valAccuracy}
                  onChange={(e) => setValAccuracy(e.target.value)}
                  placeholder="Val Accuracy % (cth 99.4)"
                  className="h-8 rounded-lg bg-[#151722] border border-white/10 px-2 text-white"
                />
                <input
                  type="number"
                  value={sampleCount}
                  onChange={(e) => setSampleCount(e.target.value)}
                  placeholder="Jumlah sampel (cth 6400)"
                  className="h-8 rounded-lg bg-[#151722] border border-white/10 px-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !onnxPath.trim()}
                className="w-full h-9 rounded-lg bg-[#CCFF00] hover:bg-[#e1ff57] text-zinc-950 font-bold text-xs cursor-pointer disabled:opacity-45"
              >
                Import &amp; Hot-Reload .onnx (Zero Restart)
              </button>
            </form>

            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {models.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#141620] border border-white/10 px-2.5 py-2 font-mono text-[10px]"
                >
                  <div className="min-w-0">
                    <div className={`font-bold flex items-center gap-1.5 ${m.isActive ? 'text-[#CCFF00]' : 'text-zinc-200'}`}>
                      <span>{m.versionTag}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] border ${
                          (m.domain || 'SPECTATOR_3X3') === 'RESULT_GOLD'
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                            : 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                        }`}
                      >
                        {(m.domain || 'SPECTATOR_3X3') === 'RESULT_GOLD' ? 'RESULT_GOLD' : 'SPECTATOR_3X3'}
                      </span>
                      <span className="font-normal text-zinc-400">
                        {m.validationAccuracy != null ? `${m.validationAccuracy}%` : ''}
                        {m.trainingSamplesCount != null ? ` · ${m.trainingSamplesCount}s` : ''}
                      </span>
                    </div>
                    <div className="text-zinc-500 truncate">{m.onnxFilePath}</div>
                  </div>
                  {m.isActive ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold shrink-0">
                      AKTIF
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleActivateModel(m)}
                      className="h-7 px-2.5 rounded bg-white/10 hover:bg-[#CCFF00] hover:text-zinc-950 text-zinc-200 font-bold shrink-0 cursor-pointer"
                    >
                      Set Active
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Finalize & Export Match */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/10 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span>Finalize &amp; Export Match</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleFinalizeMatch}
                className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-xs cursor-pointer disabled:opacity-50"
              >
                Lock WWCD &amp; Finalize
              </button>
            </div>
            {finalExport && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-zinc-300">
                  WWCD: <b className="text-[#CCFF00]">{finalExport.wwcdTag || `Slot #${finalExport.wwcdSlot}`}</b> ·{' '}
                  Total Kills: <b>{finalExport.totalConfirmedKills}</b>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `scrimhub-${finalExport.matchId || 'match'}-final.json`,
                        JSON.stringify(finalExport, null, 2),
                        'application/json'
                      )
                    }
                    className="flex-1 h-9 rounded-lg bg-[#191C28] border border-white/15 text-zinc-100 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5 text-sky-400" />
                    <span>Muat Turun JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `scrimhub-${finalExport.matchId || 'match'}-final.csv`,
                        finalExport.csv || '',
                        'text/csv;charset=utf-8'
                      )
                    }
                    className="flex-1 h-9 rounded-lg bg-[#191C28] border border-white/15 text-zinc-100 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Muat Turun CSV</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
