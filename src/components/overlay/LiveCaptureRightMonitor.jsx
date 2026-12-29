import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Monitor, Square, Trophy, Zap } from 'lucide-react';
import OverlayStage from './OverlayStage';
import RemotePmgcOverlayLayer from '../../broadcast/components/RemotePmgcOverlayLayer';
import { computeStandingsSorted } from './overlayEngine';
import { getPlacementPoints } from './presets';

const MINI_STAGE_STORAGE_KEY = 'scrimhub_livecap_mini_stage_v1';
const KILL_POP_DURATION_MS = 1800;
const ELIM_FLASH_DURATION_MS = 2000;

function readInitialMiniStage() {
  try {
    const raw = localStorage.getItem(MINI_STAGE_STORAGE_KEY);
    return raw == null ? true : raw === '1';
  } catch {
    return true;
  }
}

function getRowAliveCount(row, matchScore) {
  if (row?.eliminated || matchScore?.eliminated) return 0;
  const raw = matchScore?.aliveCount ?? row?.aliveCount;
  if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw))) {
    return Math.max(0, Math.min(4, Math.round(Number(raw))));
  }
  const mask = matchScore?.aliveMask ?? row?.aliveMask;
  if (Array.isArray(mask) && mask.length > 0) {
    return Math.max(0, Math.min(4, mask.slice(0, 4).filter(Boolean).length));
  }
  return 4;
}

export default function LiveCaptureRightMonitor({
  config,
  matches = [],
  activeMatchIdx = 0,
  backdrop = 'erangel',
  customBackdropUrl = '',
  loopPaused = false,
  stingerRunKey = 0,
  elimNotice = [],
  pmgcPinnedWidgetKey = null,
  pmgcTestEvent = null,
  pmgcResetSignal = 0,
  wwcdBumperEvent = null,
  onClearWwcdBumper = null,
  onTriggerWwcdBumper = null,
  onStopWwcdBumper = null,
  onUpdateRow,
}) {
  const [showMiniStage, setShowMiniStage] = useState(readInitialMiniStage);
  const [sortMode, setSortMode] = useState('slot'); // 'slot' (default, mirrors Standings Live Sheets) | 'rank'
  const [killPopMap, setKillPopMap] = useState({});
  const [elimFlashMap, setElimFlashMap] = useState({});

  const prevMatchIdxRef = useRef(activeMatchIdx);
  const prevKillsRef = useRef(new Map());
  const prevElimRef = useRef(new Map());
  const popSeqRef = useRef(0);

  const toggleMiniStage = () => {
    setShowMiniStage((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MINI_STAGE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const standings = useMemo(() => config?.standings || {}, [config?.standings]);
  const activeMatch = matches[activeMatchIdx] || null;
  const activeMapName = String(activeMatch?.map || 'Erangel');
  const activeScores = useMemo(
    () => (activeMatch?.scores && typeof activeMatch.scores === 'object' ? activeMatch.scores : {}),
    [activeMatch]
  );
  const rows = useMemo(
    () => (Array.isArray(standings.rows) ? standings.rows.filter((r) => r && !r.hidden) : []),
    [standings.rows]
  );
  const aliveBarColor = String(standings.ingameAliveBarColor || '').trim() || '#38BDF8';

  const overallSorted = useMemo(() => computeStandingsSorted(standings), [standings]);
  const overallById = useMemo(() => {
    const map = new Map();
    overallSorted.forEach((item, idx) => {
      map.set(item.id, { overallRank: idx + 1, overallPts: item.totalPts, overallKills: item.kills });
    });
    return map;
  }, [overallSorted]);

  // Detect per-team kill increases & newly-eliminated squads to drive visual pop animations
  useEffect(() => {
    const now = Date.now();
    if (prevMatchIdxRef.current !== activeMatchIdx) {
      prevMatchIdxRef.current = activeMatchIdx;
      const seedKills = new Map();
      const seedElim = new Map();
      for (const r of rows) {
        const sc = activeScores[r.id];
        seedKills.set(r.id, Math.max(0, Number(sc?.kills ?? r.kills) || 0));
        seedElim.set(r.id, Boolean(sc?.eliminated ?? r.eliminated));
      }
      prevKillsRef.current = seedKills;
      prevElimRef.current = seedElim;
      setKillPopMap({});
      setElimFlashMap({});
      return;
    }

    const nextKillsPop = {};
    const nextElimFlash = {};
    let hasNewPop = false;
    let hasNewElim = false;

    for (const r of rows) {
      const sc = activeScores[r.id];
      const curKills = Math.max(0, Number(sc?.kills ?? r.kills) || 0);
      const curElim = Boolean(sc?.eliminated ?? r.eliminated);
      const prevKills = prevKillsRef.current.get(r.id);
      const prevElim = prevElimRef.current.get(r.id);

      if (prevKills !== undefined && curKills > prevKills) {
        popSeqRef.current += 1;
        nextKillsPop[r.id] = {
          delta: curKills - prevKills,
          seq: popSeqRef.current,
          until: now + KILL_POP_DURATION_MS,
        };
        hasNewPop = true;
      }
      if (prevElim !== undefined && !prevElim && curElim) {
        nextElimFlash[r.id] = now + ELIM_FLASH_DURATION_MS;
        hasNewElim = true;
      }

      prevKillsRef.current.set(r.id, curKills);
      prevElimRef.current.set(r.id, curElim);
    }

    if (hasNewPop) {
      setKillPopMap((prev) => ({ ...prev, ...nextKillsPop }));
    }
    if (hasNewElim) {
      setElimFlashMap((prev) => ({ ...prev, ...nextElimFlash }));
    }
  }, [rows, activeScores, activeMatchIdx]);

  // Auto-clear expired kill pops & elimination flashes cleanly
  const hasActiveVisualFx = Object.keys(killPopMap).length > 0 || Object.keys(elimFlashMap).length > 0;
  useEffect(() => {
    if (!hasActiveVisualFx) return undefined;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setKillPopMap((prev) => {
        const next = {};
        let changed = false;
        for (const [k, v] of Object.entries(prev)) {
          if (v && v.until > now) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
      setElimFlashMap((prev) => {
        const next = {};
        let changed = false;
        for (const [k, until] of Object.entries(prev)) {
          if (until > now) next[k] = until;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 220);
    return () => window.clearInterval(timer);
  }, [hasActiveVisualFx]);

  const displayRows = useMemo(() => {
    const enriched = rows.map((row, idx) => {
      const sc = activeScores[row.id];
      const slotNum = Number(row.slot) || idx + 1;
      const kills = Math.max(0, Number(sc?.kills ?? row.kills) || 0);
      const rawRank = sc?.rank !== undefined ? sc.rank : row.rank;
      const rankNum = rawRank !== '' && rawRank !== null && rawRank !== undefined ? Number(rawRank) : 0;
      const bonusPts = Number(sc?.bonusPts ?? row.bonusPts) || 0;
      const placePts = rankNum >= 1 ? getPlacementPoints(rankNum) : 0;
      const matchPts = row.disqualified ? 0 : placePts + kills + bonusPts;
      const eliminated = Boolean(sc?.eliminated ?? row.eliminated);
      const aliveCount = getRowAliveCount(row, sc);
      const overall = overallById.get(row.id) || { overallRank: idx + 1, overallPts: matchPts, overallKills: kills };
      return {
        row,
        slotNum,
        kills,
        rawRank: rawRank ?? '',
        rankNum,
        matchPts,
        eliminated,
        aliveCount,
        overallRank: overall.overallRank,
        overallPts: overall.overallPts,
      };
    });

    if (sortMode === 'rank') {
      return enriched.sort((a, b) => a.overallRank - b.overallRank || a.slotNum - b.slotNum);
    }
    return enriched.sort((a, b) => a.slotNum - b.slotNum);
  }, [rows, activeScores, overallById, sortMode]);

  const aliveTeamsCount = useMemo(
    () => displayRows.filter((item) => !item.eliminated && !item.row.disqualified).length,
    [displayRows]
  );
  const totalMatchKills = useMemo(
    () => displayRows.reduce((acc, item) => acc + item.kills, 0),
    [displayRows]
  );

  return (
    <aside
      aria-label="Monitor Kanan Live Capture — Mini Stage & Sheets Standings"
      className="flex flex-col gap-3 min-w-0"
    >
      <style>{`
        @keyframes scrimKillCellPop {
          0% { transform: scale(1); }
          30% { transform: scale(1.22); }
          65% { transform: scale(0.96); }
          100% { transform: scale(1); }
        }
        @keyframes scrimKillDeltaFloat {
          0% { opacity: 0; transform: translate(-50%, 6px) scale(0.75); }
          20% { opacity: 1; transform: translate(-50%, -2px) scale(1.06); }
          80% { opacity: 1; transform: translate(-50%, -6px) scale(1); }
          100% { opacity: 0; transform: translate(-50%, -12px) scale(0.92); }
        }
      `}</style>

      {/* 1. Mini Stage Preview (Toggle ON / OFF) */}
      <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#121218]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                showMiniStage ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-zinc-600'
              }`}
            />
            <Monitor className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-white truncate">
              Mini Stage Preview
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showMiniStage}
            onClick={toggleMiniStage}
            title={showMiniStage ? 'Tutup Mini Stage Preview untuk jimat CPU & ruang Sheets' : 'Buka Mini Stage Preview (Live OBS)'}
            className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
              showMiniStage
                ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            {showMiniStage ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>{showMiniStage ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        {showMiniStage && (
          <div data-um-dark="1" className="relative w-full aspect-video bg-black overflow-hidden">
            <OverlayStage
              config={config}
              backdrop={backdrop}
              customBackdropUrl={customBackdropUrl}
              showSafeZones={false}
              loopPaused={loopPaused}
              stingerRunKey={stingerRunKey}
              elimNotice={elimNotice}
            />
            <RemotePmgcOverlayLayer
              mode="stage"
              config={config}
              activeSceneId={config?.activeSceneId}
              pinnedWidgetKey={pmgcPinnedWidgetKey}
              testEvent={pmgcTestEvent}
              resetSignal={pmgcResetSignal}
              wwcdBumperEvent={wwcdBumperEvent}
              onClearWwcdBumper={onClearWwcdBumper}
            />
          </div>
        )}
      </div>

      {/* 2. Live Sheets Standings (Default: Ikut Slot #01-#22, dengan Visual Kill Pop) */}
      <div className="bg-[#0F0F13] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
        <div className="px-3 py-2 border-b border-white/[0.08] bg-[#121218] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Trophy className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-white truncate">
              Sheets · M{activeMatchIdx + 1} {activeMapName}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-mono font-bold text-emerald-300 tabular-nums">
              {aliveTeamsCount} IN
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#D7FF00]/12 border border-[#D7FF00]/30 text-[9px] font-mono font-bold text-[#D7FF00] tabular-nums inline-flex items-center gap-0.5">
              <Zap className="w-2.5 h-2.5" />
              {totalMatchKills}
            </span>
          </div>

          <div
            role="group"
            aria-label="Susunan baris Sheets Live Capture"
            className="inline-flex p-0.5 rounded-md bg-black border border-white/10 shrink-0"
          >
            <button
              type="button"
              onClick={() => setSortMode('slot')}
              aria-pressed={sortMode === 'slot'}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                sortMode === 'slot' ? 'bg-[#D7FF00] text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Ikut Slot
            </button>
            <button
              type="button"
              onClick={() => setSortMode('rank')}
              aria-pressed={sortMode === 'rank'}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                sortMode === 'rank' ? 'bg-[#D7FF00] text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Ikut Rank
            </button>
          </div>
        </div>

        {wwcdBumperEvent && (
          <div className="px-3 py-1.5 border-b border-amber-400/25 bg-amber-500/12 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-200 truncate">
                WWCD Live · {wwcdBumperEvent.name || wwcdBumperEvent.tag}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onStopWwcdBumper?.()}
              className="px-2 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/40 text-[10px] font-bold text-rose-100 inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
              title="Hentikan animasi WWCD di OBS & Stage"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>Henti</span>
            </button>
          </div>
        )}

        <div
          className={`overflow-y-auto overflow-x-hidden ${
            showMiniStage ? 'max-h-[calc(100vh-370px)] min-h-[300px]' : 'max-h-[calc(100vh-155px)] min-h-[420px]'
          }`}
        >
          <table className="w-full border-collapse text-[11px] font-mono tabular-nums">
            <thead className="sticky top-0 z-10 bg-[#15151C] text-[9px] font-sans font-black uppercase tracking-wider text-zinc-400 border-b border-white/[0.08]">
              <tr>
                <th className="py-1.5 px-1 w-7 text-center">#</th>
                <th className="py-1.5 px-1.5 text-left">Team · Alive</th>
                <th className="py-1.5 px-0.5 w-10 text-center">Rank</th>
                <th className="py-1.5 px-0.5 w-11 text-center text-[#D7FF00]">Kill</th>
                <th className="py-1.5 px-0.5 w-10 text-center">Pts</th>
                <th className="py-1.5 px-1 w-11 text-center">Status</th>
                <th className="py-1.5 px-1 w-12 text-center text-amber-300">WWCD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {displayRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center font-sans text-xs text-zinc-500">
                    Tiada senarai pasukan dalam Sheets lagi.
                  </td>
                </tr>
              ) : (
                displayRows.map((item) => {
                  const { row, slotNum, kills, rawRank, matchPts, eliminated, aliveCount, overallPts } = item;
                  const killPop = killPopMap[row.id];
                  const isElimFlashing = Boolean(elimFlashMap[row.id]);
                  const isLocked = Boolean(row.locked);
                  const teamLabel = String(row.teamTag || row.teamName || `TEAM ${slotNum}`).trim();
                  const subName =
                    row.teamTag && row.teamName && row.teamTag.trim().toUpperCase() !== row.teamName.trim().toUpperCase()
                      ? row.teamName.trim()
                      : '';

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors duration-300 ${
                        killPop
                          ? 'bg-[#D7FF00]/[0.12]'
                          : isElimFlashing
                          ? 'bg-rose-500/20'
                          : eliminated
                          ? 'bg-rose-950/15 opacity-70'
                          : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <td className="py-1 px-1.5 text-center font-bold text-zinc-400 bg-[#101016]/70 border-r border-white/[0.05]">
                        {String(slotNum).padStart(2, '0')}
                      </td>

                      <td className="py-1 px-1.5 min-w-0 border-r border-white/[0.05]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {row.logoUrl ? (
                            <img
                              src={row.logoUrl}
                              alt=""
                              className="w-5 h-5 rounded object-contain shrink-0 bg-black/40"
                            />
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <div
                              className={`font-sans text-[11px] font-bold uppercase truncate leading-tight ${
                                eliminated ? 'text-zinc-400 line-through' : 'text-white'
                              }`}
                              title={row.teamName || teamLabel}
                            >
                              {teamLabel}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <div
                                role="group"
                                aria-label={`Ubah bilangan pemain hidup slot ${slotNum} (${eliminated ? 0 : aliveCount}/4)`}
                                className="inline-flex items-center -ml-1"
                              >
                                {[0, 1, 2, 3].map((barIdx) => {
                                  const isAliveBar = !eliminated && barIdx < aliveCount;
                                  const nextAlive =
                                    !eliminated && barIdx === aliveCount - 1 ? aliveCount - 1 : barIdx + 1;
                                  return (
                                    <button
                                      key={barIdx}
                                      type="button"
                                      disabled={isLocked}
                                      aria-label={`Slot ${slotNum}: set ${nextAlive} daripada 4 hidup`}
                                      title={
                                        isLocked
                                          ? 'Baris dikunci'
                                          : nextAlive === 0
                                          ? 'Klik: set 0/4 (OUT)'
                                          : `Klik: set ${nextAlive}/4 hidup`
                                      }
                                      onClick={() =>
                                        onUpdateRow?.(
                                          row.id,
                                          {
                                            aliveCount: nextAlive,
                                            aliveMask: [0, 1, 2, 3].map((k) => k < nextAlive),
                                            eliminated: nextAlive === 0,
                                          },
                                          { immediateRemote: true, flushNow: true }
                                        )
                                      }
                                      className="px-[2px] py-1 flex items-center justify-center rounded-[2px] hover:bg-white/[0.08] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#D7FF00] transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed group"
                                    >
                                      <span
                                        className="block w-[5px] h-[11px] rounded-[1px] transition-all duration-150 group-hover:scale-y-110"
                                        style={{
                                          backgroundColor: isAliveBar ? aliveBarColor : 'rgba(113, 113, 122, 0.35)',
                                        }}
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                              <span className="text-[9px] font-mono text-zinc-400 tabular-nums shrink-0">
                                {eliminated ? 'OUT' : `A${aliveCount}`}
                              </span>
                              {subName && (
                                <span className="font-sans text-[9px] text-zinc-500 truncate">
                                  {subName}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Rank Input */}
                      <td className="p-0.5 text-center border-r border-white/[0.05]">
                        <input
                          type="number"
                          min={1}
                          max={25}
                          disabled={isLocked}
                          aria-label={`Rank slot ${slotNum}`}
                          value={rawRank === '' || rawRank === null ? '' : rawRank}
                          placeholder="-"
                          onChange={(e) => {
                            const v = e.target.value;
                            onUpdateRow?.(
                              row.id,
                              { rank: v === '' ? '' : Math.max(1, Math.min(25, Number(v) || 1)) },
                              { immediateRemote: true, flushNow: true }
                            );
                          }}
                          className="w-9 h-7 rounded bg-transparent hover:bg-white/[0.05] focus:bg-[#D7FF00]/10 focus:outline-none focus:ring-1 focus:ring-[#D7FF00] text-center text-[11px] font-bold text-zinc-200 disabled:opacity-45 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>

                      {/* Kill Input with Visual Pop & +N Floating Delta Badge */}
                      <td className="p-0.5 text-center border-r border-white/[0.05] relative">
                        <div
                          key={killPop ? `pop-${row.id}-${killPop.seq}` : `idle-${row.id}`}
                          style={
                            killPop
                              ? { animation: 'scrimKillCellPop 0.55s cubic-bezier(0.22, 1, 0.36, 1)' }
                              : undefined
                          }
                          className={`relative inline-flex items-center justify-center rounded-md transition-all duration-300 ${
                            killPop
                              ? 'bg-[#D7FF00]/25 ring-2 ring-[#D7FF00] shadow-[0_0_16px_rgba(215,255,0,0.5)]'
                              : ''
                          }`}
                        >
                          {killPop && (
                            <span
                              style={{ animation: 'scrimKillDeltaFloat 1.5s ease-out forwards' }}
                              className="pointer-events-none absolute -top-2.5 left-1/2 px-1.5 py-0 rounded-full bg-[#D7FF00] text-zinc-950 text-[9px] font-black shadow-md z-20 whitespace-nowrap"
                            >
                              +{killPop.delta}
                            </span>
                          )}
                          <input
                            type="number"
                            min={0}
                            max={99}
                            disabled={isLocked}
                            aria-label={`Kill slot ${slotNum}`}
                            value={kills}
                            onChange={(e) => {
                              const nextK = Math.max(0, Math.min(99, Number(e.target.value) || 0));
                              onUpdateRow?.(row.id, { kills: nextK }, { immediateRemote: true, flushNow: true });
                            }}
                            className={`w-10 h-7 rounded bg-transparent hover:bg-white/[0.05] focus:bg-[#D7FF00]/10 focus:outline-none focus:ring-1 focus:ring-[#D7FF00] text-center text-[12px] font-black disabled:opacity-45 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                              killPop ? 'text-[#D7FF00]' : kills > 0 ? 'text-white' : 'text-zinc-500'
                            }`}
                          />
                        </div>
                      </td>

                      {/* Match PTS + Overall PTS */}
                      <td className="py-1 px-1 text-center border-r border-white/[0.05]">
                        <div className="font-black text-[#D7FF00] leading-tight">{matchPts}</div>
                        {matches.length > 1 && (
                          <div className="text-[9px] text-zinc-500 leading-tight" title="Jumlah Mata Keseluruhan">
                            {overallPts}
                          </div>
                        )}
                      </td>

                      {/* Clickable IN / OUT Status Pill */}
                      <td className="py-1 px-1 text-center border-r border-white/[0.05]">
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            onUpdateRow?.(
                              row.id,
                              { eliminated: !eliminated },
                              { immediateRemote: true, flushNow: true }
                            )
                          }
                          title="Klik untuk tukar status IN / OUT"
                          className={`w-10 h-6 rounded text-[9px] font-sans font-black uppercase tracking-wider border transition cursor-pointer disabled:opacity-45 ${
                            eliminated
                              ? isElimFlashing
                                ? 'bg-rose-500 text-white border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.75)]'
                                : 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-500/45 text-rose-300'
                              : 'bg-emerald-500/18 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-300'
                          }`}
                        >
                          {eliminated ? 'OUT' : 'IN'}
                        </button>
                      </td>

                      {/* 1-Click WWCD Bumper Trigger Button */}
                      <td className="py-1 px-1 text-center">
                        {(() => {
                          const isPlayingThisTeam = Boolean(
                            wwcdBumperEvent &&
                              (String(wwcdBumperEvent.teamId) === String(row.id) ||
                                Number(wwcdBumperEvent.slot) === slotNum)
                          );
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isLocked && (Number(rawRank) !== 1 || eliminated)) {
                                  onUpdateRow?.(
                                    row.id,
                                    { rank: 1, eliminated: false },
                                    { immediateRemote: true, flushNow: true, forceTakeRank: true }
                                  );
                                }
                                onTriggerWwcdBumper?.({
                                  teamId: row.id,
                                  slot: slotNum,
                                  tag: row.teamTag || teamLabel,
                                  name: row.teamName || teamLabel,
                                  kills,
                                  match: `MATCH ${activeMatchIdx + 1}`,
                                  logoUrl: row.logoUrl || '',
                                });
                              }}
                              aria-label={`Papar animasi WWCD untuk ${row.teamName || teamLabel}`}
                              title={`Klik untuk papar animasi WWCD (${row.teamName || teamLabel}) terus ke OBS & Stage`}
                              className={`h-6 px-1.5 rounded text-[9px] font-sans font-black uppercase tracking-wider border inline-flex items-center justify-center gap-0.5 transition cursor-pointer ${
                                isPlayingThisTeam
                                  ? 'bg-amber-400 text-zinc-950 border-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.75)] animate-pulse'
                                  : 'bg-amber-500/15 hover:bg-amber-400 hover:text-zinc-950 border-amber-400/40 text-amber-300'
                              }`}
                            >
                              <Trophy className="w-2.5 h-2.5 shrink-0" />
                              <span>{isPlayingThisTeam ? 'LIVE' : 'WIN'}</span>
                            </button>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </aside>
  );
}
