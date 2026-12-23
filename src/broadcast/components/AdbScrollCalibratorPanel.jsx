import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Lock,
  MoveVertical,
  Play,
  Plug,
  RefreshCw,
  Save,
  Smartphone,
  Square,
} from 'lucide-react';
import {
  connectAdbShell,
  getActiveFramePreviewBlob,
  getAdbScrollStatus,
  listCalibrationProfiles,
  listCaptureWindows,
  runAdbManualScroll,
  saveAdbScrollProfile,
  startAdbScheduler,
  stopAdbScheduler,
  updateAdbLiveTeams,
} from '../api/localSocket';

const DEFAULT_PROFILE = {
  id: 0,
  profileName: 'GameLoop Default',
  adbSerial: '127.0.0.1:5555',
  swipeX: 960,
  topFlingYStart: 300,
  topFlingYEnd: 950,
  midDragYStart: 820,
  midDragYEnd: 240,
  midDragDurationMs: 700,
  bottomFlingYStart: 900,
  bottomFlingYEnd: 200,
  settleWaitMs: 250,
  enableYAutosnap: true,
};

export default function AdbScrollCalibratorPanel() {
  const [status, setStatus] = useState(null);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [windows, setWindows] = useState([]);
  const [selectedWinId, setSelectedWinId] = useState('');
  const [roiConfig, setRoiConfig] = useState(null);
  const [teamsAlive, setTeamsAlive] = useState(20);
  const [showAutosnapDebug, setShowAutosnapDebug] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canvasRef = useRef(null);
  const [frameBitmap, setFrameBitmap] = useState(null);
  const [frameDims, setFrameDims] = useState({ w: 1920, h: 1080 });
  const bitmapUrlRef = useRef('');

  const flashNotice = useCallback((msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2200);
  }, []);

  const refreshActivePreview = useCallback(async () => {
    try {
      const blob = await getActiveFramePreviewBlob();
      const nextUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        if (bitmapUrlRef.current) URL.revokeObjectURL(bitmapUrlRef.current);
        bitmapUrlRef.current = nextUrl;
        setFrameDims({ w: img.naturalWidth || 1920, h: img.naturalHeight || 1080 });
        setFrameBitmap(img);
      };
      img.onerror = () => URL.revokeObjectURL(nextUrl);
      img.src = nextUrl;
    } catch {
      // No active frame cached yet
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [adbRes, wins, calProfs] = await Promise.all([
        getAdbScrollStatus(),
        listCaptureWindows().catch(() => []),
        listCalibrationProfiles().catch(() => []),
      ]);
      if (adbRes?.status) {
        setStatus(adbRes.status);
        setTeamsAlive(adbRes.status.teamsAlive ?? 20);
      }
      if (adbRes?.profile) {
        setProfile((prev) => ({ ...prev, ...adbRes.profile }));
      }
      if (Array.isArray(wins) && wins.length > 0) {
        setWindows(wins);
        setSelectedWinId((prev) =>
          prev && wins.some((w) => String(w.id) === String(prev)) ? prev : String(wins[0].id)
        );
      }
      if (Array.isArray(calProfs) && calProfs.length > 0) {
        try {
          setRoiConfig(JSON.parse(calProfs[0].roiConfigJson));
        } catch {
          // Ignore malformed ROI JSON
        }
      }
      await refreshActivePreview();
    } catch (err) {
      setError(err?.message || 'Pelayan :3030 belum bersedia');
    }
  }, [refreshActivePreview]);

  useEffect(() => {
    loadInitialData();
    return () => {
      if (bitmapUrlRef.current) URL.revokeObjectURL(bitmapUrlRef.current);
    };
  }, [loadInitialData]);

  // Listen to live ADB_SCHEDULER_STATUS state transitions via WS /ws
  useEffect(() => {
    let ws = null;
    let cancelled = false;
    let reconnectTimer = null;

    const connectWs = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket('ws://127.0.0.1:3030/ws');
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg?.type === 'ADB_SCHEDULER_STATUS' && msg.status) {
              setStatus(msg.status);
              if (msg.status.schedulerRunning && msg.status.sweepState === 'MERGING') {
                refreshActivePreview();
              }
            }
          } catch {
            // Ignore malformed WS frame
          }
        };
        ws.onclose = () => {
          if (!cancelled) reconnectTimer = setTimeout(connectWs, 1500);
        };
      } catch {
        // Silent WS retry
      }
    };
    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try { ws?.close(); } catch {}
    };
  }, [refreshActivePreview]);

  // Draw preview frame + optional MID Dynamic Y Auto-Snap debug lines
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
      ctx.font = `600 ${Math.round(W * 0.017)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Tekan Go Top / Go Mid / Go Bottom untuk tangkap bingkai selepas skrol', W / 2, H / 2);
    }

    const snap = status?.lastAutoSnap;
    if (showAutosnapDebug && snap) {
      const sx0 = snap.scanXStart * W;
      const sxW = Math.max(4, (snap.scanXEnd - snap.scanXStart) * W);
      const sy0 = snap.searchYStart * H;
      const syH = (snap.searchYEnd - snap.searchYStart) * H;
      const expY = snap.expectedTopY * H;
      const detY = snap.detectedTopY * H;

      ctx.save();
      // Narrow Column 1 vertical scan strip
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(sx0, sy0, sxW, syH);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx0, sy0, sxW, syH);

      // Expected top edge (dashed cyan)
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, expY);
      ctx.lineTo(W, expY);
      ctx.stroke();

      // Detected card top edge (solid lime)
      ctx.setLineDash([]);
      ctx.strokeStyle = '#D7FF00';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, detY);
      ctx.lineTo(W, detY);
      ctx.stroke();

      const label = `AUTO-SNAP ${snap.applied ? 'ACTIVE' : 'DETECT'} • ΔY ${(snap.deltaY * 100).toFixed(2)}% (${Math.round(snap.deltaY * H)}px)`;
      const fPx = Math.max(12, Math.round(W * 0.011));
      ctx.font = `800 ${fPx}px ui-monospace, monospace`;
      const tw = ctx.measureText(label).width + 16;
      ctx.fillStyle = 'rgba(9, 10, 14, 0.9)';
      ctx.fillRect(14, Math.max(10, detY - fPx - 14), tw, fPx + 10);
      ctx.strokeStyle = '#D7FF00';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(14, Math.max(10, detY - fPx - 14), tw, fPx + 10);
      ctx.fillStyle = '#D7FF00';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 22, Math.max(10, detY - fPx - 14) + (fPx + 10) / 2);
      ctx.restore();
    }
  }, [frameBitmap, frameDims, showAutosnapDebug, status?.lastAutoSnap]);

  const handleConnect = async (ev) => {
    ev?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const nextStatus = await connectAdbShell(profile.adbSerial);
      setStatus(nextStatus);
      await saveAdbScrollProfile(profile);
      flashNotice(`Shell ADB kekal aktif pada ${nextStatus.targetSerial}`);
    } catch (err) {
      setError(err?.message || 'Gagal menyambung ADB');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    setBusy(true);
    setError('');
    try {
      const saved = await saveAdbScrollProfile(profile);
      setProfile((prev) => ({ ...prev, ...saved }));
      flashNotice('Tetapan skrol ADB disimpan ke SQLite');
    } catch (err) {
      setError(err?.message || 'Gagal menyimpan profil ADB');
    } finally {
      setBusy(false);
    }
  };

  const handleManualScroll = async (anchor) => {
    setBusy(true);
    setError('');
    try {
      const nextStatus = await runAdbManualScroll({
        anchor,
        windowId: selectedWinId ? Number(selectedWinId) : null,
        roiConfig,
        profile,
      });
      setStatus(nextStatus);
      await refreshActivePreview();
      flashNotice(`Skrol ${anchor} selesai (${nextStatus.borderDiffPct?.toFixed(2) ?? '0.00'}% diff)`);
    } catch (err) {
      setError(err?.message || `Gagal skrol ${anchor}`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleScheduler = async () => {
    setBusy(true);
    setError('');
    try {
      if (status?.schedulerRunning) {
        const nextStatus = await stopAdbScheduler();
        setStatus(nextStatus);
      } else {
        await saveAdbScrollProfile(profile);
        const nextStatus = await startAdbScheduler({
          windowId: selectedWinId ? Number(selectedWinId) : null,
          teamsAlive,
          roiConfig,
        });
        setStatus(nextStatus);
      }
    } catch (err) {
      setError(err?.message || 'Gagal kawal penjadual ADB');
    } finally {
      setBusy(false);
    }
  };

  const handleTeamsAliveChange = async (val) => {
    const clean = Math.max(0, Math.min(24, Number(val) || 0));
    setTeamsAlive(clean);
    if (status?.schedulerRunning) {
      try {
        const next = await updateAdbLiveTeams(clean, false);
        setStatus(next);
      } catch {
        // Silent
      }
    }
  };

  const cycleModeLabel =
    status?.endgameLocked || teamsAlive <= 9
      ? 'ENDGAME LOCK · TOP 300ms'
      : teamsAlive >= 19
      ? 'FULL CYCLE · TOP → MID → BOT'
      : 'ADAPTIVE · TOP → MID (+DIP)';

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08090D] text-zinc-100 overflow-hidden">
      {/* Top ADB Connection & State Machine Bar */}
      <div className="px-3 sm:px-4 py-2.5 bg-[#0D0E14] border-b border-white/[0.08] flex items-center justify-between gap-2.5 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-white leading-tight">
              ADB Auto-Scroll &amp; Adaptive Scheduler
            </h2>
            <p className="text-[10px] font-mono text-zinc-400">
              Persistent Shell stdin · Scroll-Freeze Gate (&lt;1%) · Endgame Lock (&le;9)
            </p>
          </div>

          <span
            className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold inline-flex items-center gap-1.5 ${
              status?.persistentShellAlive
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                : status?.connected
                ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                : 'bg-rose-500/15 border-rose-500/45 text-rose-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status?.persistentShellAlive ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
              }`}
            />
            {status?.persistentShellAlive
              ? 'SHELL KEKAL AKTIF'
              : status?.connected
              ? 'STANDBY'
              : 'TIADA SAMBUNGAN'}
          </span>

          <span className="px-2 py-0.5 rounded-md bg-[#14151D] border border-white/[0.10] text-[10px] font-mono font-bold text-[#D7FF00]">
            STATE: {status?.sweepState || 'IDLE'}
          </span>
        </div>

        <form onSubmit={handleConnect} className="flex items-center gap-1.5 flex-wrap">
          <input
            type="text"
            value={profile.adbSerial}
            onChange={(e) => setProfile((p) => ({ ...p, adbSerial: e.target.value }))}
            aria-label="Alamat ADB host:port"
            placeholder="127.0.0.1:5555"
            className="h-8 w-36 rounded-lg bg-[#14151D] border border-white/[0.12] px-2.5 text-xs font-mono text-white focus:outline-none focus:border-[#D7FF00]"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Plug className="w-3.5 h-3.5" />
            <span>Connect</span>
          </button>
          <select
            value={selectedWinId}
            onChange={(e) => setSelectedWinId(e.target.value)}
            aria-label="Tetingkap GameLoop untuk Freeze Gate"
            className="h-8 max-w-[200px] rounded-lg bg-[#14151D] border border-white/[0.12] px-2 text-xs text-zinc-200 focus:outline-none"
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
            onClick={loadInitialData}
            title="Segarkan status ADB & tetingkap"
            className="h-8 w-8 rounded-lg bg-[#14151D] hover:bg-[#1F212C] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>

      {(error || notice || status?.lastError) && (
        <div
          className={`px-4 py-1.5 text-xs font-mono border-b shrink-0 flex items-center justify-between ${
            error || status?.lastError
              ? 'bg-rose-950/40 border-rose-500/35 text-rose-300'
              : 'bg-emerald-950/35 border-emerald-500/35 text-emerald-300'
          }`}
        >
          <span>{error || notice || status?.lastError}</span>
          {notice && <Check className="w-3.5 h-3.5" />}
        </div>
      )}

      {/* Workspace Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 min-h-0 bg-[#050608] p-3 flex flex-col items-center justify-center overflow-auto">
          <div className="w-full max-w-4xl flex items-center justify-between mb-2 px-1 gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
              <span>Anchor: <b className="text-white">{status?.currentAnchor || '--'}</b></span>
              <span>·</span>
              <span>Diff Gate: <b className="text-emerald-300 tabular-nums">{(status?.borderDiffPct ?? 0).toFixed(2)}%</b></span>
              <span>·</span>
              <span>Sweeps: <b className="text-white tabular-nums">{status?.sweepCount ?? 0}</b></span>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showAutosnapDebug}
                onChange={(e) => setShowAutosnapDebug(e.target.checked)}
                className="accent-[#D7FF00] cursor-pointer"
              />
              <span>Debug Auto-Snap Line</span>
            </label>
          </div>
          <div className="relative max-w-full max-h-full rounded-xl border border-white/[0.10] overflow-hidden shadow-2xl bg-black">
            <canvas
              ref={canvasRef}
              className="block max-w-full max-h-[calc(100vh-225px)] w-auto h-auto"
            />
          </div>
        </div>

        <aside className="w-full lg:w-[350px] shrink-0 bg-[#0B0C11] border-t lg:border-t-0 lg:border-l border-white/[0.08] p-3 overflow-y-auto space-y-3.5">
          {/* Manual Test Buttons */}
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Ujian Anchor Manual</span>
              <span className="text-[10px] font-mono text-zinc-400">MIDI mula dari TOP</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleManualScroll('TOP')}
                className="h-10 rounded-lg bg-[#191B24] hover:bg-[#252836] border border-white/[0.10] text-xs font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <ArrowUp className="w-3.5 h-3.5 text-sky-400" />
                <span>Go Top</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleManualScroll('MID')}
                className="h-10 rounded-lg bg-[#191B24] hover:bg-[#252836] border border-[#D7FF00]/35 text-xs font-bold text-[#D7FF00] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <MoveVertical className="w-3.5 h-3.5" />
                <span>Go Mid</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleManualScroll('BOTTOM')}
                className="h-10 rounded-lg bg-[#191B24] hover:bg-[#252836] border border-white/[0.10] text-xs font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <ArrowDown className="w-3.5 h-3.5 text-amber-400" />
                <span>Go Bottom</span>
              </button>
            </div>
          </section>

          {/* Mid Drag & Settle Precision Sliders */}
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">Kalibrasi Drag &amp; Settle (SQLite)</span>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveProfile}
                className="h-7 px-2.5 rounded-lg bg-[#D7FF00] hover:bg-[#e6ff55] text-zinc-950 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <Save className="w-3 h-3" />
                <span>Simpan</span>
              </button>
            </div>

            {[
              { key: 'midDragYStart', label: 'mid_drag_y_start', min: 200, max: 1050, unit: 'px' },
              { key: 'midDragYEnd', label: 'mid_drag_y_end', min: 100, max: 900, unit: 'px' },
              { key: 'midDragDurationMs', label: 'mid_drag_duration_ms', min: 450, max: 1100, unit: 'ms' },
              { key: 'settleWaitMs', label: 'settle_wait_ms', min: 100, max: 900, unit: 'ms' },
              { key: 'swipeX', label: 'swipe_x', min: 200, max: 1800, unit: 'px' },
            ].map((sl) => (
              <div key={sl.key} className="space-y-1">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-zinc-400">{sl.label}</span>
                  <span className="text-[#D7FF00] font-bold tabular-nums">
                    {profile[sl.key]}{sl.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={sl.min}
                  max={sl.max}
                  step={5}
                  value={profile[sl.key]}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, [sl.key]: Number(e.target.value) }))
                  }
                  className="w-full accent-[#D7FF00] cursor-pointer"
                />
              </div>
            ))}

            <label className="pt-1 flex items-center justify-between text-[11px] text-zinc-300 cursor-pointer">
              <span>Aktifkan Dynamic Y Auto-Snap (MID)</span>
              <input
                type="checkbox"
                checked={Boolean(profile.enableYAutosnap)}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, enableYAutosnap: e.target.checked }))
                }
                className="accent-[#D7FF00] cursor-pointer"
              />
            </label>
          </section>

          {/* Adaptive Sweep Scheduler Control */}
          <section className="rounded-xl bg-[#11131B] border border-white/[0.08] p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white">Adaptive Sweep Scheduler</span>
              {status?.endgameLocked && (
                <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-300 font-mono text-[10px] font-bold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>ENDGAME LOCK</span>
                </span>
              )}
            </div>

            <div className="rounded-lg bg-[#090A0E] border border-white/[0.06] px-2.5 py-2 text-[11px] font-mono text-emerald-300">
              {cycleModeLabel}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[11px]">
                <span className="text-zinc-400">Simulasi teams_alive</span>
                <span className="text-white font-bold tabular-nums">{teamsAlive} Team</span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                step={1}
                value={teamsAlive}
                onChange={(e) => handleTeamsAliveChange(e.target.value)}
                className="w-full accent-emerald-400 cursor-pointer"
              />
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {[20, 14, 9].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleTeamsAliveChange(preset)}
                    className={`py-1 rounded border text-[10px] font-mono font-bold cursor-pointer ${
                      teamsAlive === preset
                        ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                        : 'bg-[#171923] border-white/[0.08] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {preset <= 9 ? `${preset} LOCK` : `${preset} Team`}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleToggleScheduler}
              className={`w-full h-9 rounded-lg font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                status?.schedulerRunning
                  ? 'bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-300'
                  : 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300'
              }`}
            >
              {status?.schedulerRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{status?.schedulerRunning ? 'Henti Auto-Sweep' : 'Mula Adaptive Sweep'}</span>
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
