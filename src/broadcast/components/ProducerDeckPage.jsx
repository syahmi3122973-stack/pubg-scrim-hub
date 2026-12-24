import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  EyeOff,
  Flag,
  LayoutPanelLeft,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react';

function normalizeMask(mask, aliveCount = 0) {
  if (Array.isArray(mask) && mask.length === 4) return mask.map(Boolean);
  if (typeof mask === 'string' && mask.length >= 4) {
    return [mask[0] === '1', mask[1] === '1', mask[2] === '1', mask[3] === '1'];
  }
  return [0, 1, 2, 3].map((i) => i < aliveCount);
}

export default function ProducerDeckPage() {
  const [wsConnected, setWsConnected] = useState(false);
  const [tick, setTick] = useState(null);
  const [anomalies, setAnomalies] = useState([]);
  const [customOpenId, setCustomOpenId] = useState(null);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [forceOverall, setForceOverall] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [adbRunning, setAdbRunning] = useState(false);
  const [finalizeArmed, setFinalizeArmed] = useState(false);
  const [sortMode, setSortMode] = useState('slot'); // 'slot' | 'points'
  const [selectedTeamSlot, setSelectedTeamSlot] = useState(null);
  const [toast, setToast] = useState('');

  const wsRef = useRef(null);
  const toastTimerRef = useRef(null);

  const originBase = useMemo(() => {
    if (typeof window === 'undefined') return 'http://127.0.0.1:3030';
    return window.location.port === '3030' ? window.location.origin : 'http://127.0.0.1:3030';
  }, []);

  const wsUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'ws://127.0.0.1:3030/ws';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.port === '3030' ? window.location.host : '127.0.0.1:3030';
    return `${proto}//${host}/ws`;
  }, []);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2200);
  }, []);

  const sendWs = useCallback((payload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    showToast('WebSocket terputus — cuba sambung semula...');
    return false;
  }, [showToast]);

  const hydrateFromHttp = useCallback(async () => {
    try {
      const resp = await fetch(`${originBase}/api/engine/snapshot`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      const snap = data?.snapshot;
      if (!snap) return;
      if (Array.isArray(snap.anomalies)) setAnomalies(snap.anomalies);
      if (snap.adbStatus && typeof snap.adbStatus.schedulerRunning === 'boolean') {
        setAdbRunning(snap.adbStatus.schedulerRunning);
      }
      if (Array.isArray(snap.leaderboard) && snap.leaderboard.length > 0) {
        setTick((prev) =>
          prev || {
            type: 'BROADCAST_TICK',
            teamsAlive: snap.teamsAlive ?? 0,
            playersRemaining: snap.playersRemaining ?? 0,
            totalConfirmedKills: snap.totalConfirmedKills ?? 0,
            matchFinalized: Boolean(snap.matchFinalized),
            leaderboard: snap.leaderboard,
          }
        );
      }
    } catch {
      // Offline / waiting for WS
    }
  }, [originBase]);

  useEffect(() => {
    hydrateFromHttp();
  }, [hydrateFromHttp]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer = null;

    const connect = () => {
      if (closed) return;
      let ws;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        reconnectTimer = setTimeout(connect, 1000);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closed) {
          setWsConnected(true);
          hydrateFromHttp();
        }
      };

      ws.onmessage = (evt) => {
        if (closed) return;
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (!msg?.type) return;

        if (msg.type === 'FORCE_RELOAD') {
          window.location.reload();
          return;
        }
        if (msg.type === 'BROADCAST_TICK') {
          setTick(msg);
        } else if (msg.type === 'ANOMALY_ALERT') {
          const aid = msg.anomalyId ?? msg.id ?? Date.now();
          setAnomalies((prev) => {
            if (prev.some((x) => (x.id ?? x.anomalyId) === aid)) return prev;
            return [{ ...msg, id: aid }, ...prev].slice(0, 20);
          });
        } else if (msg.type === 'ANOMALY_RESOLVED') {
          const aid = msg.anomalyId;
          if (aid != null) {
            setAnomalies((prev) => prev.filter((x) => (x.id ?? x.anomalyId) !== aid));
          }
        } else if (msg.type === 'ADB_STATUS') {
          setAdbRunning(Boolean(msg.status?.schedulerRunning));
        } else if (msg.type === 'HIDE_ALL_HUD' && typeof msg.hidden === 'boolean') {
          setHudHidden(msg.hidden);
        } else if (msg.type === 'TOGGLE_SIDEBAR' && typeof msg.hidden === 'boolean') {
          setSidebarHidden(msg.hidden);
        } else if (msg.type === 'FORCE_SHOW_OVERALL' && typeof msg.active === 'boolean') {
          setForceOverall(msg.active);
        } else if (msg.type === 'MATCH_FINALIZED') {
          showToast('Match dikunci · WWCD disahkan!');
          setFinalizeArmed(false);
        }
      };

      ws.onclose = () => {
        if (!closed) {
          setWsConnected(false);
          reconnectTimer = setTimeout(connect, 1000);
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // noop
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      try {
        wsRef.current?.close();
      } catch {
        // noop
      }
    };
  }, [wsUrl, hydrateFromHttp, showToast]);

  const teams = useMemo(() => {
    const raw = Array.isArray(tick?.leaderboard) ? tick.leaderboard : [];
    return [...raw].sort((a, b) => {
      if (sortMode === 'points') {
        const d = (b.overallPoints ?? 0) - (a.overallPoints ?? 0);
        if (d !== 0) return d;
      }
      return (a.slotNumber ?? 0) - (b.slotNumber ?? 0);
    });
  }, [tick, sortMode]);

  const resolveAnomaly = (anom, value, dismiss = false) => {
    const anomalyId = anom.id ?? anom.anomalyId ?? null;
    const sent = sendWs({
      type: 'RESOLVE_ANOMALY',
      anomalyId,
      slotNumber: anom.slotNumber ?? null,
      rowIndex: anom.rowIndex ?? null,
      resolvedValue: dismiss ? -1 : Number(value),
      promoteToDataset: !dismiss,
      dismiss,
      source: 'TABLET_CONFIRMED',
    });
    if (sent) {
      setAnomalies((prev) => prev.filter((x) => (x.id ?? x.anomalyId) !== anomalyId));
      setCustomOpenId(null);
      showToast(dismiss ? 'Anomali diketepikan' : `Disahkan = ${value} (OBS + Dataset)`);
    }
  };

  const adjustPlayerKill = (team, rowIdx, delta) => {
    const kills = Array.isArray(team.playerKills) ? [...team.playerKills] : [0, 0, 0, 0];
    kills[rowIdx] = Math.max(0, (Number(kills[rowIdx]) || 0) + delta);
    sendWs({
      type: 'OVERRIDE_TEAM',
      slotNumber: team.slotNumber,
      playerKills: kills,
    });
  };

  const togglePlayerAlive = (team, rowIdx) => {
    const mask = normalizeMask(team.aliveMask, team.aliveCount ?? 0);
    mask[rowIdx] = !mask[rowIdx];
    const allDead = mask.every((v) => !v);
    sendWs({
      type: 'OVERRIDE_TEAM',
      slotNumber: team.slotNumber,
      aliveMask: mask,
      isEliminated: allDead,
    });
  };

  const handleToggleSidebar = () => {
    const next = !sidebarHidden;
    setSidebarHidden(next);
    sendWs({ type: 'TOGGLE_SIDEBAR', hidden: next });
  };

  const handleForceTop4 = () => {
    const next = !forceOverall;
    setForceOverall(next);
    sendWs({ type: 'FORCE_SHOW_OVERALL', active: next });
  };

  const handleHideAllHud = () => {
    const next = !hudHidden;
    setHudHidden(next);
    sendWs({ type: 'HIDE_ALL_HUD', hidden: next });
  };

  const handleTriggerKillLeader = () => {
    sendWs({ type: 'TRIGGER_KILL_LEADER' });
    showToast('Kill Leader card dihantar ke OBS');
  };

  const handleToggleAdb = () => {
    sendWs({ type: 'ADB_TOGGLE_PAUSE' });
  };

  const handleFinalize = () => {
    if (!finalizeArmed) {
      setFinalizeArmed(true);
      setTimeout(() => setFinalizeArmed(false), 4000);
      return;
    }
    sendWs({ type: 'FINALIZE_MATCH' });
  };

  const activeAnomaly = anomalies[0] || null;
  const activeTeamForModal = useMemo(
    () => (selectedTeamSlot != null ? teams.find((t) => t.slotNumber === selectedTeamSlot) || null : null),
    [selectedTeamSlot, teams]
  );

  return (
    <div
      className="min-h-screen bg-[#08090C] text-zinc-100 flex flex-col select-none"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 px-4 py-3 bg-[#0C0E14]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#CCFF00]/15 border border-[#CCFF00]/45 flex items-center justify-center text-[#CCFF00]">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h1
              className="text-base font-bold tracking-wider uppercase leading-none text-white"
              style={{ fontFamily: "'Oswald', sans-serif" }}
            >
              ScrimHub Producer Deck
            </h1>
            <div className="flex items-center gap-3 mt-1 text-[11px] font-mono text-zinc-400 tabular-nums flex-wrap">
              <span className={wsConnected ? 'text-[#CCFF00]' : 'text-rose-400'}>
                {wsConnected ? 'LIVE WS' : 'RECONNECTING'}
              </span>
              <span>ALIVE {tick?.playersRemaining ?? '--'}</span>
              <span>TEAMS {tick?.teamsAlive ?? '--'}</span>
              <span>KILLS {tick?.totalConfirmedKills ?? '--'}</span>
              {tick?.zoneRadar && (
                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-sky-300">
                  {tick.zoneRadar.lockedAnchor
                    ? `LOCK ${tick.zoneRadar.lockedAnchor}`
                    : `TOP ${tick.zoneRadar.topAlive} · MID ${tick.zoneRadar.skippedMid ? 'SKIP' : tick.zoneRadar.midAlive} · BOT ${tick.zoneRadar.bottomAlive}`}
                </span>
              )}
              {tick?.matchFinalized && <span className="text-amber-300 font-bold">FINALIZED</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {anomalies.length > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-300 text-xs font-mono font-bold inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              {anomalies.length} ANOMALI
            </span>
          )}
          <button
            type="button"
            onClick={() => setSortMode((m) => (m === 'slot' ? 'points' : 'slot'))}
            className="min-h-[44px] px-3.5 rounded-lg bg-[#141720] border border-white/15 text-xs font-bold text-zinc-200 cursor-pointer active:scale-95"
          >
            Susun: {sortMode === 'slot' ? 'SLOT' : 'POINTS'}
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#CCFF00] text-zinc-950 font-bold text-xs shadow-2xl">
          {toast}
        </div>
      )}

      {/* 1-Tap Live Anomaly Resolver Slide-In Card */}
      {activeAnomaly && (
        <section className="mx-3 mt-3 rounded-2xl bg-[#14120B] border-2 border-amber-400/70 p-4 shadow-2xl space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {activeAnomaly.croppedRoiBase64 ? (
                <img
                  src={`data:image/png;base64,${activeAnomaly.croppedRoiBase64}`}
                  alt="ROI Crop"
                  style={{ imageRendering: 'pixelated' }}
                  className="h-14 w-auto min-w-[44px] object-contain rounded-lg bg-black border border-white/20 p-1 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-mono font-bold text-amber-300 uppercase tracking-wider">
                  ANOMALI #{activeAnomaly.id} · {activeAnomaly.rejectionReason || activeAnomaly.reason}
                </div>
                <div className="text-lg font-extrabold text-white truncate">
                  Slot #{activeAnomaly.slotNumber ?? '?'} {activeAnomaly.teamTag ? `· ${activeAnomaly.teamTag}` : ''}{' '}
                  {activeAnomaly.playerIgn ? `(${activeAnomaly.playerIgn})` : `R${(activeAnomaly.rowIndex ?? 0) + 1}`}
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  Sebelum: <b className="text-white">{activeAnomaly.previousValue ?? 0}</b>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => resolveAnomaly(activeAnomaly, -1, true)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer"
              aria-label="Ketepikan anomali"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => resolveAnomaly(activeAnomaly, activeAnomaly.candidate1Val ?? activeAnomaly.candidate1 ?? 0)}
              className="min-h-[52px] px-4 rounded-xl bg-[#CCFF00] text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              <Check className="w-4 h-4" />
              <span>
                Sahkan: {activeAnomaly.candidate1Val ?? activeAnomaly.candidate1 ?? '?'} (
                {Math.round((activeAnomaly.candidate1Score || 0) * 100)}%)
              </span>
            </button>

            <button
              type="button"
              onClick={() => resolveAnomaly(activeAnomaly, activeAnomaly.candidate2Val ?? activeAnomaly.candidate2 ?? 0)}
              className="min-h-[52px] px-4 rounded-xl bg-[#1D2230] border border-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              <span>
                Sahkan: {activeAnomaly.candidate2Val ?? activeAnomaly.candidate2 ?? '?'} (
                {Math.round((activeAnomaly.candidate2Score || 0) * 100)}%)
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setCustomOpenId((prev) => (prev === activeAnomaly.id ? null : activeAnomaly.id))
              }
              className="min-h-[52px] px-4 rounded-xl bg-[#191B24] border border-sky-500/45 text-sky-300 font-bold text-sm cursor-pointer active:scale-95"
            >
              Digit Lain (0–9)
            </button>

            <button
              type="button"
              onClick={() => resolveAnomaly(activeAnomaly, -1, true)}
              className="min-h-[52px] px-4 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 font-bold text-sm cursor-pointer active:scale-95"
            >
              Dismiss
            </button>
          </div>

          {customOpenId === activeAnomaly.id && (
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-2 border-t border-white/10">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => resolveAnomaly(activeAnomaly, d)}
                  className="min-h-[48px] rounded-xl bg-[#222634] hover:bg-[#CCFF00] hover:text-zinc-950 text-white font-mono text-lg font-extrabold cursor-pointer active:scale-95"
                >
                  {d}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Broadcast Director Controls */}
      <section className="px-3 pt-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={handleToggleSidebar}
            className={`min-h-[54px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
              sidebarHidden
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                : 'bg-[#12151E] border-white/15 text-zinc-100'
            }`}
          >
            <LayoutPanelLeft className="w-4 h-4 shrink-0" />
            <span>{sidebarHidden ? 'Show Sidebar' : 'Hide Sidebar'}</span>
          </button>

          <button
            type="button"
            onClick={handleForceTop4}
            className={`min-h-[54px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
              forceOverall
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'bg-[#12151E] border-white/15 text-zinc-100'
            }`}
          >
            <Flag className="w-4 h-4 shrink-0" />
            <span>{forceOverall ? 'Overall Forced' : 'Auto Top 4 HUD'}</span>
          </button>

          <button
            type="button"
            onClick={handleHideAllHud}
            className={`min-h-[54px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
              hudHidden
                ? 'bg-rose-600/30 border-rose-400 text-rose-100'
                : 'bg-[#12151E] border-white/15 text-zinc-100'
            }`}
          >
            <EyeOff className="w-4 h-4 shrink-0" />
            <span>{hudHidden ? 'HUD Hidden' : 'Hide All HUD'}</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerKillLeader}
            className="min-h-[54px] px-3 rounded-xl bg-[#12151E] border border-[#CCFF00]/40 text-[#CCFF00] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95"
          >
            <Award className="w-4 h-4 shrink-0" />
            <span>Kill Leader Card</span>
          </button>

          <button
            type="button"
            onClick={handleToggleAdb}
            className={`min-h-[54px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
              adbRunning
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-[#12151E] border-white/15 text-zinc-300'
            }`}
          >
            {adbRunning ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0" />}
            <span>{adbRunning ? 'Pause ADB Scroll' : 'Resume ADB Scroll'}</span>
          </button>

          <button
            type="button"
            onClick={handleFinalize}
            className={`min-h-[54px] px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
              finalizeArmed
                ? 'bg-[#CCFF00] border-[#CCFF00] text-zinc-950'
                : 'bg-[#1B170A] border-amber-400/50 text-amber-300'
            }`}
          >
            <Trophy className="w-4 h-4 shrink-0" />
            <span>{finalizeArmed ? 'TAP AGAIN: LOCK WWCD' : 'Finalize Match'}</span>
          </button>
        </div>
      </section>

      {/* Fast Team Override Touch Grid */}
      <main className="flex-1 p-3">
        {teams.length === 0 ? (
          <div className="rounded-2xl bg-[#101219] border border-white/10 p-8 text-center text-sm text-zinc-400 font-mono">
            Menunggu data live match daripada server :3030...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {teams.map((team) => {
              const mask = normalizeMask(team.aliveMask, team.aliveCount ?? 0);
              const kills = Array.isArray(team.playerKills) ? team.playerKills : [0, 0, 0, 0];
              const elim = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);

              return (
                <article
                  key={team.slotNumber}
                  className={`rounded-xl bg-[#10131C] border p-3 space-y-2.5 transition ${
                    elim ? 'border-white/5 opacity-60' : 'border-white/12'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTeamSlot(team.slotNumber)}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <span
                        className="px-2 py-0.5 rounded bg-black border border-white/15 font-mono text-xs font-extrabold text-[#CCFF00]"
                      >
                        #{String(team.slotNumber).padStart(2, '0')}
                      </span>
                      <span className="font-bold text-sm text-white truncate">
                        {team.teamTag || `SLOT ${team.slotNumber}`}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums shrink-0">
                      <span className="text-zinc-300">K:{team.teamKills ?? 0}</span>
                      <span className="text-[#CCFF00] font-extrabold">{team.overallPoints ?? 0}p</span>
                    </div>
                  </div>

                  {/* 4 Player Touch Rows */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {[0, 1, 2, 3].map((ri) => {
                      const alive = mask[ri];
                      const pKill = Number(kills[ri]) || 0;
                      const ign = team.playerIgns?.[ri] || `P${ri + 1}`;
                      return (
                        <div
                          key={ri}
                          className="flex items-center gap-1 rounded-lg bg-[#0A0C12] border border-white/10 p-1"
                        >
                          <button
                            type="button"
                            onClick={() => togglePlayerAlive(team, ri)}
                            className={`flex-1 min-w-0 min-h-[44px] px-2 rounded-md text-left text-[11px] font-bold truncate cursor-pointer active:scale-95 ${
                              alive
                                ? 'bg-[#CCFF00]/15 text-[#CCFF00] border border-[#CCFF00]/35'
                                : 'bg-zinc-900 text-zinc-500 line-through border border-white/5'
                            }`}
                          >
                            {ign}
                          </button>
                          <button
                            type="button"
                            onClick={() => adjustPlayerKill(team, ri, -1)}
                            aria-label={`Tolak kill ${ign}`}
                            className="w-11 h-11 rounded-md bg-[#161A25] text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-5 text-center font-mono text-xs font-extrabold text-white tabular-nums">
                            {pKill}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustPlayerKill(team, ri, 1)}
                            aria-label={`Tambah kill ${ign}`}
                            className="w-11 h-11 rounded-md bg-[#CCFF00] text-zinc-950 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Quick Team Elimination Modal */}
      {activeTeamForModal && (
        <div className="fixed inset-0 z-40 bg-black/75 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11141D] border border-white/15 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-white">
                Slot #{activeTeamForModal.slotNumber} · {activeTeamForModal.teamName || activeTeamForModal.teamTag}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeamSlot(null)}
                className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  sendWs({
                    type: 'OVERRIDE_TEAM',
                    slotNumber: activeTeamForModal.slotNumber,
                    aliveMask: [true, true, true, true],
                    isEliminated: false,
                  });
                  setSelectedTeamSlot(null);
                }}
                className="min-h-[48px] rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-xs cursor-pointer"
              >
                Revive Full Squad
              </button>
              <button
                type="button"
                onClick={() => {
                  sendWs({
                    type: 'OVERRIDE_TEAM',
                    slotNumber: activeTeamForModal.slotNumber,
                    aliveMask: [false, false, false, false],
                    isEliminated: true,
                  });
                  setSelectedTeamSlot(null);
                }}
                className="min-h-[48px] rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 font-bold text-xs cursor-pointer"
              >
                Mark Eliminated
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
