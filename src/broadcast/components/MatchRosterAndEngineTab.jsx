import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  FolderOpen,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  getMatchEngineSnapshot,
  listCalibrationProfiles,
  pickOnnxModelFilePath,
  pickReplayFolderPath,
  registerAndLoadModel,
  resolveVisionAnomaly,
  runOfflineReplayBenchmark,
  saveLobbyRoster,
  saveMatchSettings,
} from '../api/localSocket';

function buildEmptySlotGrid(minSlot = 3, maxSlot = 22, existing = []) {
  const bySlot = new Map();
  for (const row of existing) {
    if (!row) continue;
    const s = Number(row.slotNumber);
    if (!bySlot.has(s)) {
      bySlot.set(s, {
        slotNumber: s,
        teamTag: row.teamTag || '',
        teamName: row.teamName || '',
        teamLogoPath: row.teamLogoPath || '',
        priorOverallPoints: Number(row.priorOverallPoints) || 0,
        igns: ['', '', '', ''],
      });
    }
    const card = bySlot.get(s);
    if (!card.teamTag && row.teamTag) card.teamTag = row.teamTag;
    if (!card.teamName && row.teamName) card.teamName = row.teamName;
    if (!card.teamLogoPath && row.teamLogoPath) card.teamLogoPath = row.teamLogoPath;
    if (row.priorOverallPoints) card.priorOverallPoints = Number(row.priorOverallPoints) || 0;
    const ri = Number(row.rowIndex);
    if (ri >= 0 && ri < 4 && row.playerIgn) {
      card.igns[ri] = row.playerIgn;
    }
  }

  const out = [];
  for (let s = minSlot; s <= maxSlot; s += 1) {
    out.push(
      bySlot.get(s) || {
        slotNumber: s,
        teamTag: '',
        teamName: '',
        teamLogoPath: '',
        priorOverallPoints: 0,
        igns: ['', '', '', ''],
      }
    );
  }
  return out;
}

export default function MatchRosterAndEngineTab() {
  const [settings, setSettings] = useState({
    matchId: 'active-match',
    totalTeams: 20,
    validSlotMin: 3,
    validSlotMax: 22,
    recallEnabled: false,
    placementPtsJson: '[10,6,5,4,3,2,1,1,0,0,0,0,0,0,0,0,0,0,0,0]',
    killPointValue: 1,
    debounceFrames: 3,
    minConfidence: 0.85,
    minMargin: 0.15,
  });
  const [rosterSlots, setRosterSlots] = useState(() => buildEmptySlotGrid(3, 22));
  const [onnxStatus, setOnnxStatus] = useState({ loaded: false, versionTag: '', onnxPath: '' });
  const [models, setModels] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [roiConfig, setRoiConfig] = useState(null);

  const [modelTag, setModelTag] = useState('v1');
  const [modelPath, setModelPath] = useState('');
  const [replayFolder, setReplayFolder] = useState('');
  const [replayReport, setReplayReport] = useState(null);
  const [promoteResolved, setPromoteResolved] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flashNotice = useCallback((msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2500);
  }, []);

  const loadSnapshot = useCallback(async () => {
    try {
      const [snap, calProfs] = await Promise.all([
        getMatchEngineSnapshot('active-match'),
        listCalibrationProfiles().catch(() => []),
      ]);
      if (snap?.settings) {
        setSettings(snap.settings);
        setRosterSlots(
          buildEmptySlotGrid(
            snap.settings.validSlotMin ?? 3,
            snap.settings.validSlotMax ?? 22,
            snap.roster || []
          )
        );
      }
      if (snap?.onnxStatus) setOnnxStatus(snap.onnxStatus);
      if (Array.isArray(snap?.models)) setModels(snap.models);
      if (Array.isArray(snap?.anomalies)) setAnomalies(snap.anomalies);
      if (Array.isArray(calProfs) && calProfs.length > 0) {
        try {
          setRoiConfig(JSON.parse(calProfs[0].roiConfigJson));
        } catch {
          // Ignore malformed ROI
        }
      }
    } catch (err) {
      setError(err?.message || 'Gagal memuat snapshot enjin');
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const handleSaveSettings = async (ev) => {
    ev?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await saveMatchSettings(settings);
      setSettings(saved);
      setRosterSlots((prev) =>
        buildEmptySlotGrid(
          saved.validSlotMin,
          saved.validSlotMax,
          prev.flatMap((team) =>
            [0, 1, 2, 3].map((ri) => ({
              slotNumber: team.slotNumber,
              rowIndex: ri,
              teamTag: team.teamTag,
              teamName: team.teamName,
              teamLogoPath: team.teamLogoPath,
              priorOverallPoints: team.priorOverallPoints,
              playerIgn: team.igns[ri] || '',
            }))
          )
        )
      );
      flashNotice('Tetapan match & gate AI disimpan');
    } catch (err) {
      setError(err?.message || 'Gagal menyimpan match settings');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoster = async () => {
    setBusy(true);
    setError('');
    try {
      const entries = [];
      for (const team of rosterSlots) {
        for (let ri = 0; ri < 4; ri += 1) {
          entries.push({
            matchId: settings.matchId || 'active-match',
            slotNumber: team.slotNumber,
            rowIndex: ri,
            teamTag: team.teamTag || '',
            teamName: team.teamName || '',
            teamLogoPath: team.teamLogoPath || '',
            playerIgn: team.igns[ri] || '',
            priorOverallPoints: Number(team.priorOverallPoints) || 0,
          });
        }
      }
      const count = await saveLobbyRoster(settings.matchId || 'active-match', entries);
      flashNotice(`Roster disimpan (${count} baris ke SQLite lobby_roster)`);
      await loadSnapshot();
    } catch (err) {
      setError(err?.message || 'Gagal menyimpan roster');
    } finally {
      setBusy(false);
    }
  };

  const handlePickModel = async () => {
    const p = await pickOnnxModelFilePath();
    if (p) setModelPath(p);
  };

  const handleHotReloadModel = async (ev) => {
    ev?.preventDefault();
    if (!modelPath.trim() || !modelTag.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await registerAndLoadModel({
        versionTag: modelTag.trim(),
        onnxFilePath: modelPath.trim(),
      });
      if (res?.onnxStatus) setOnnxStatus(res.onnxStatus);
      await loadSnapshot();
      flashNotice(`Model ONNX "${modelTag.trim()}" dimuat & aktif tanpa restart!`);
    } catch (err) {
      setError(err?.message || 'Gagal memuat model ONNX');
    } finally {
      setBusy(false);
    }
  };

  const handlePickReplayFolder = async () => {
    const p = await pickReplayFolderPath();
    if (p) setReplayFolder(p);
  };

  const handleRunReplay = async (ev) => {
    ev?.preventDefault();
    if (!replayFolder.trim()) return;
    setBusy(true);
    setError('');
    try {
      const report = await runOfflineReplayBenchmark({
        folderPath: replayFolder.trim(),
        matchId: settings.matchId || 'active-match',
        roiConfig,
      });
      setReplayReport(report);
      flashNotice(`Replay selesai: ${report.framesProcessed} frame (${report.avgInferenceMsPerFrame}ms/frame)`);
    } catch (err) {
      setError(err?.message || 'Gagal menjalankan Offline Replay Benchmark');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveAnomaly = async (anomalyId, digit) => {
    try {
      await resolveVisionAnomaly({
        anomalyId,
        resolvedValue: digit,
        promoteToDataset: promoteResolved,
      });
      setAnomalies((prev) => prev.filter((a) => a.id !== anomalyId));
      flashNotice(`Anomali #${anomalyId} disahkan = ${digit}`);
    } catch (err) {
      setError(err?.message || 'Gagal menyelesaikan anomali');
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08090D] text-zinc-100 overflow-hidden">
      <div className="px-3 sm:px-4 py-2.5 bg-[#0D0E14] border-b border-white/[0.08] flex items-center justify-between gap-2.5 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/40 flex items-center justify-center text-[#D7FF00]">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-white leading-tight">
              AI ONNX Engine, Roster &amp; Offline Replay
            </h2>
            <p className="text-[10px] font-mono text-zinc-400">
              Pure-Rust tract-onnx · Pre-mapped Slot 3–22 · Self-Healing Physics Guards
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full border text-[10px] font-mono font-bold ${
              onnxStatus.loaded
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/45 text-amber-300'
            }`}
          >
            {onnxStatus.loaded
              ? `ONNX AKTIF: ${onnxStatus.versionTag}`
              : 'TIADA MODEL .ONNX AKTIF'}
          </span>
          <button
            type="button"
            onClick={loadSnapshot}
            title="Segarkan snapshot SQLite"
            className="h-8 w-8 rounded-lg bg-[#14151D] hover:bg-[#1E202C] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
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

      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] gap-4">
        {/* Left: Lobby Roster Mapper (Slots 3-22 x 4 IGNs) */}
        <section className="rounded-2xl bg-[#0D0E14] border border-white/[0.08] flex flex-col min-h-[420px] overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#12131B] border-b border-white/[0.08] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Users className="w-4 h-4 text-[#D7FF00]" />
              <span>Lobby Roster Pre-Map (lobby_roster)</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveRoster}
              className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Roster SQLite</span>
            </button>
          </div>
          <div className="flex-1 overflow-auto p-2.5 space-y-2">
            {rosterSlots.map((team, tIdx) => (
              <div
                key={team.slotNumber}
                className="rounded-xl bg-[#13141C] border border-white/[0.07] p-2.5 space-y-2"
              >
                <div className="grid grid-cols-[52px_72px_1fr_76px] gap-1.5 items-center">
                  <div className="h-8 rounded bg-[#090A0E] border border-white/[0.08] flex items-center justify-center font-mono text-xs font-black text-[#D7FF00]">
                    #{String(team.slotNumber).padStart(2, '0')}
                  </div>
                  <input
                    type="text"
                    value={team.teamTag}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setRosterSlots((prev) =>
                        prev.map((x, i) => (i === tIdx ? { ...x, teamTag: val } : x))
                      );
                    }}
                    placeholder="TAG"
                    maxLength={10}
                    className="h-8 rounded bg-[#090A0E] border border-white/[0.08] px-2 text-xs font-mono font-bold uppercase text-white focus:outline-none focus:border-[#D7FF00]"
                  />
                  <input
                    type="text"
                    value={team.teamName}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setRosterSlots((prev) =>
                        prev.map((x, i) => (i === tIdx ? { ...x, teamName: val } : x))
                      );
                    }}
                    placeholder={`Nama Pasukan Slot ${team.slotNumber}`}
                    className="h-8 rounded bg-[#090A0E] border border-white/[0.08] px-2 text-xs font-semibold uppercase text-white focus:outline-none focus:border-[#D7FF00]"
                  />
                  <input
                    type="number"
                    value={team.priorOverallPoints}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      setRosterSlots((prev) =>
                        prev.map((x, i) => (i === tIdx ? { ...x, priorOverallPoints: val } : x))
                      );
                    }}
                    title="Mata Overall terdahulu (Prior Points)"
                    placeholder="Prior"
                    className="h-8 rounded bg-[#090A0E] border border-white/[0.08] px-2 text-xs font-mono text-center text-sky-300 focus:outline-none focus:border-[#D7FF00]"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[0, 1, 2, 3].map((ri) => (
                    <input
                      key={ri}
                      type="text"
                      value={team.igns[ri]}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRosterSlots((prev) =>
                          prev.map((x, i) => {
                            if (i !== tIdx) return x;
                            const nextIgns = [...x.igns];
                            nextIgns[ri] = val;
                            return { ...x, igns: nextIgns };
                          })
                        );
                      }}
                      placeholder={`IGN Row ${ri + 1}`}
                      className="h-7 rounded bg-[#090A0E] border border-white/[0.06] px-2 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-emerald-400"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Stack: ONNX Registry, Match Settings, Offline Replay, Anomaly Queue */}
        <div className="space-y-4">
          {/* 1. Hot-Reload ONNX Model */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/[0.08] p-3.5 space-y-2.5 text-xs">
            <div className="font-bold text-white flex items-center justify-between">
              <span>Model Registry (Hot-Reload .onnx)</span>
              <span className="text-[10px] font-mono text-zinc-500">NCHW [1,1,24,16]</span>
            </div>
            <form onSubmit={handleHotReloadModel} className="space-y-2">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={modelTag}
                  onChange={(e) => setModelTag(e.target.value)}
                  placeholder="v1"
                  className="w-20 h-8 rounded-lg bg-[#14151D] border border-white/[0.10] px-2 font-mono text-white"
                />
                <input
                  type="text"
                  value={modelPath}
                  onChange={(e) => setModelPath(e.target.value)}
                  placeholder="ml-trainer/output/pubg_digits_v1.onnx"
                  className="flex-1 min-w-0 h-8 rounded-lg bg-[#14151D] border border-white/[0.10] px-2 font-mono text-white"
                />
                <button
                  type="button"
                  onClick={handlePickModel}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] border border-white/[0.10] text-zinc-200 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="submit"
                disabled={busy || !modelPath.trim()}
                className="w-full h-8 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 font-bold text-xs cursor-pointer disabled:opacity-45"
              >
                Daftar &amp; Hot-Reload Model ONNX
              </button>
            </form>
            {models.length > 0 && (
              <div className="space-y-1 max-h-24 overflow-y-auto pt-1">
                {models.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded bg-[#14151D] px-2 py-1 font-mono text-[10px]"
                  >
                    <span className={m.isActive ? 'text-emerald-300 font-bold' : 'text-zinc-400'}>
                      {m.versionTag} · {m.onnxFilePath}
                    </span>
                    {m.isActive && <span className="text-emerald-400">AKTIF</span>}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Match Physics Settings */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/[0.08] p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Physics &amp; Gate Settings</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveSettings}
                className="h-7 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] cursor-pointer"
              >
                Simpan Settings
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
              <label className="space-y-1">
                <span className="text-zinc-400 block">Min Conf</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.3"
                  max="0.99"
                  value={settings.minConfidence}
                  onChange={(e) => setSettings((s) => ({ ...s, minConfidence: Number(e.target.value) }))}
                  className="w-full h-7 rounded bg-[#14151D] border border-white/[0.10] px-2 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 block">Min Margin</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="0.8"
                  value={settings.minMargin}
                  onChange={(e) => setSettings((s) => ({ ...s, minMargin: Number(e.target.value) }))}
                  className="w-full h-7 rounded bg-[#14151D] border border-white/[0.10] px-2 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 block">Consensus</span>
                <input
                  type="number"
                  min="1"
                  max="8"
                  value={settings.debounceFrames}
                  onChange={(e) => setSettings((s) => ({ ...s, debounceFrames: Number(e.target.value) }))}
                  className="w-full h-7 rounded bg-[#14151D] border border-white/[0.10] px-2 text-white"
                />
              </label>
            </div>
            <label className="flex items-center justify-between text-[11px] text-zinc-300 cursor-pointer pt-1">
              <span>Recall Mode Enabled (buka kunci kematian &amp; conservation)</span>
              <input
                type="checkbox"
                checked={Boolean(settings.recallEnabled)}
                onChange={(e) => setSettings((s) => ({ ...s, recallEnabled: e.target.checked }))}
                className="accent-[#D7FF00]"
              />
            </label>
          </section>

          {/* 3. Offline Golden Replay Benchmarker */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/[0.08] p-3.5 space-y-2.5 text-xs">
            <div className="font-bold text-white">Offline Golden Replay Benchmarker</div>
            <form onSubmit={handleRunReplay} className="flex gap-1.5">
              <input
                type="text"
                value={replayFolder}
                onChange={(e) => setReplayFolder(e.target.value)}
                placeholder="Folder screenshot berurutan (e.g. C:\scrims\m1)"
                className="flex-1 min-w-0 h-8 rounded-lg bg-[#14151D] border border-white/[0.10] px-2 font-mono text-white"
              />
              <button
                type="button"
                onClick={handlePickReplayFolder}
                className="h-8 px-2.5 rounded-lg bg-[#191B24] border border-white/[0.10] text-zinc-200 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
              <button
                type="submit"
                disabled={busy || !replayFolder.trim()}
                className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <Play className="w-3 h-3" />
                <span>Uji</span>
              </button>
            </form>

            {replayReport && (
              <div className="rounded-xl bg-[#11131B] border border-white/[0.08] p-2.5 space-y-1.5 font-mono text-[11px]">
                <div className="grid grid-cols-2 gap-1.5">
                  <div>Frames: <b className="text-white">{replayReport.framesProcessed}</b></div>
                  <div>Avg ms: <b className="text-[#D7FF00]">{replayReport.avgInferenceMsPerFrame} ms</b></div>
                  <div>Kills: <b className="text-emerald-300">{replayReport.confirmedKills}</b></div>
                  <div>Anomalies: <b className="text-amber-300">{replayReport.anomalyCount}</b></div>
                </div>
                {replayReport.events?.length > 0 && (
                  <div className="text-[10px] text-sky-300 pt-1 border-t border-white/[0.06]">
                    Events: {replayReport.events.map((e) => e.label).join(' · ')}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4. Vision Anomaly Queue */}
          <section className="rounded-2xl bg-[#0D0E14] border border-white/[0.08] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Anomaly Queue ({anomalies.length})</span>
              </div>
              <label className="inline-flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoteResolved}
                  onChange={(e) => setPromoteResolved(e.target.checked)}
                  className="accent-[#D7FF00]"
                />
                <span>Promote ke Dataset</span>
              </label>
            </div>
            {anomalies.length === 0 ? (
              <p className="text-[11px] font-mono text-zinc-500">Tiada anomali tertunggak.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {anomalies.map((anom) => (
                  <div
                    key={anom.id}
                    className="rounded-lg bg-[#14151D] border border-amber-500/30 p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {anom.croppedRoiBase64 && (
                        <img
                          src={`data:image/png;base64,${anom.croppedRoiBase64}`}
                          alt="Anomaly ROI"
                          style={{ imageRendering: 'pixelated' }}
                          className="h-7 w-auto rounded bg-black border border-white/[0.10]"
                        />
                      )}
                      <div className="flex-1 min-w-0 font-mono text-[10px]">
                        <div className="text-white font-bold">
                          Slot #{anom.slotNumber} R{(anom.rowIndex ?? 0) + 1} · {anom.rejectionReason}
                        </div>
                        <div className="text-zinc-400">
                          Prev:{anom.previousValue ?? 0} | C1:{anom.candidate1Val} ({((anom.candidate1Score || 0) * 100).toFixed(0)}%) | C2:{anom.candidate2Val}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleResolveAnomaly(anom.id, d)}
                          className="w-6 h-6 rounded bg-[#1E202C] hover:bg-[#D7FF00] hover:text-zinc-950 font-mono text-[10px] font-bold cursor-pointer"
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
