import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { Crown } from 'lucide-react';
import {
  computeLiveOverallPts,
  computeTop4SurvivalProbs,
  findFirstBloodActor,
  findMatchElimLeader,
} from './overlayBroadcastMath';

gsap.registerPlugin(Flip);

// Priority order: WWCD (1) > THRONE_OVERTAKE (2) > FIRST_BLOOD (3) > MOST_KILL (4) > SQUAD_WIPE (5)
const EVENT_PRIORITY = {
  WWCD: 1,
  THRONE_OVERTAKE: 2,
  FIRST_BLOOD: 3,
  MOST_KILL: 4,
  KILL_LEADER: 4,
  SQUAD_WIPE: 5,
  HOT_STREAK: 6,
};

const EVENT_ACCENTS = {
  WWCD: { badge: 'WINNER WINNER CHICKEN DINNER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  THRONE_OVERTAKE: { badge: 'NEW THRONE LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  FIRST_BLOOD: { badge: 'FIRST ELIMINATION', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  MOST_KILL: { badge: 'MOST ELIMS', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
  KILL_LEADER: { badge: 'MATCH KILL LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  SQUAD_WIPE: { badge: 'SQUAD ELIMINATED', accent: '#FFFFFF', tagBg: '#27272A', tagText: '#FFFFFF' },
  HOT_STREAK: { badge: 'ELIMINATION STREAK', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
};

const MOST_ELIMS_COOLDOWN_MS = 60_000;
const THRONE_OVERTAKE_COOLDOWN_MS = 45_000;

function normalizeAliveMask(mask, aliveCount = 0) {
  if (Array.isArray(mask) && mask.length === 4) {
    return mask.map(Boolean);
  }
  if (typeof mask === 'string' && mask.length >= 4) {
    return [mask[0] === '1', mask[1] === '1', mask[2] === '1', mask[3] === '1'];
  }
  return [0, 1, 2, 3].map((idx) => idx < aliveCount);
}

function resolveLogoUrl(logoPath, baseOrigin) {
  if (!logoPath || typeof logoPath !== 'string') return '';
  const trimmed = logoPath.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\/+/, '').replace(/^assets\//i, '');
  return `${baseOrigin}/assets/${clean}`;
}

function sortLeaderboard(teams) {
  return [...teams].sort((a, b) => {
    const ptsDiff = computeLiveOverallPts(b) - computeLiveOverallPts(a);
    if (ptsDiff !== 0) return ptsDiff;
    const matchDiff = (b.matchPoints ?? 0) - (a.matchPoints ?? 0);
    if (matchDiff !== 0) return matchDiff;
    const killsDiff = (b.teamKills ?? 0) - (a.teamKills ?? 0);
    if (killsDiff !== 0) return killsDiff;
    return (a.slotNumber ?? 0) - (b.slotNumber ?? 0);
  });
}

function AnimatedCounter({ value, suffix = '', className = '', style }) {
  const numRef = useRef(null);
  const tweenState = useRef({ val: Number(value) || 0 });

  useEffect(() => {
    const target = Number(value) || 0;
    const el = numRef.current;
    if (!el) return;
    const tween = gsap.to(tweenState.current, {
      val: target,
      duration: 0.45,
      ease: 'power2.out',
      onUpdate: () => {
        if (numRef.current) {
          numRef.current.textContent = `${Math.round(tweenState.current.val)}${suffix}`;
        }
      },
    });
    return () => tween.kill();
  }, [value, suffix]);

  return (
    <span ref={numRef} className={className} style={style}>
      {Math.round(Number(value) || 0)}{suffix}
    </span>
  );
}

function SurvivalBar({ percent, isLeader }) {
  const barRef = useRef(null);
  useEffect(() => {
    if (!barRef.current) return;
    gsap.to(barRef.current, {
      width: `${Math.max(0, Math.min(100, Number(percent) || 0))}%`,
      duration: 0.55,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  }, [percent]);

  return (
    <div className="h-[3px] w-full bg-white/10 overflow-hidden">
      <div
        ref={barRef}
        className="h-full"
        style={{
          width: `${Math.max(0, Math.min(100, Number(percent) || 0))}%`,
          backgroundColor: isLeader ? '#CCFF00' : 'rgba(255,255,255,0.45)',
        }}
      />
    </div>
  );
}

function TeamBadge({ tag, logoPath, baseOrigin, sizeClass = 'w-7 h-7', eliminated = false }) {
  const [imgFailed, setImgFailed] = useState(false);
  const url = resolveLogoUrl(logoPath, baseOrigin);

  useEffect(() => {
    setImgFailed(false);
  }, [logoPath]);

  if (url && !imgFailed) {
    return (
      <img
        src={url}
        alt={tag}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-contain shrink-0 rounded-sm bg-black/40 ${eliminated ? 'grayscale' : ''}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center rounded-sm border border-white/15 bg-[#161616] text-[10px] font-bold tracking-wider text-white/85`}
      style={{ fontFamily: "'Oswald', sans-serif" }}
    >
      {(tag || 'TM').slice(0, 3)}
    </div>
  );
}

export default function ObsOverlayCanvas() {
  const [tick, setTick] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [forceShowOverall, setForceShowOverall] = useState(false);
  const [activeEvent, setActiveEvent] = useState(null);
  const [viewportScale, setViewportScale] = useState(1);

  const stageRef = useRef(null);
  const sidebarListRef = useRef(null);
  const sidebarPanelRef = useRef(null);
  const top4PanelRef = useRef(null);
  const bannerRef = useRef(null);

  const flipStateRef = useRef(null);
  const prevStatsRef = useRef(new Map());
  const rowRefs = useRef(new Map());
  const seenEventIdsRef = useRef(new Set());
  const eventQueueRef = useRef([]);
  const eventBusyRef = useRef(false);
  const cooldownTimerRef = useRef(null);
  const latestTickRef = useRef(null);
  const matchTrackersRef = useRef({
    matchId: '',
    prevLobbyKills: 0,
    firstBloodFired: false,
    currentMvpKills: 0,
    currentMvpKey: '',
    lastMvpAtMs: 0,
    currentThroneSlot: null,
    currentThroneTag: '',
    pendingThroneSlot: null,
    pendingThroneTicks: 0,
    lastThroneAtMs: 0,
  });
  const [confirmedThroneSlot, setConfirmedThroneSlot] = useState(null);

  const resetMatchTrackers = useCallback((nextMatchId = '') => {
    matchTrackersRef.current = {
      matchId: nextMatchId,
      prevLobbyKills: 0,
      firstBloodFired: false,
      currentMvpKills: 0,
      currentMvpKey: '',
      lastMvpAtMs: 0,
      currentThroneSlot: null,
      currentThroneTag: '',
      pendingThroneSlot: null,
      pendingThroneTicks: 0,
      lastThroneAtMs: 0,
    };
    seenEventIdsRef.current.clear();
    eventQueueRef.current = [];
    setConfirmedThroneSlot(null);
  }, []);

  const httpBaseOrigin = useMemo(() => {
    if (typeof window === 'undefined') return 'http://127.0.0.1:3030';
    return window.location.port === '3030' ? window.location.origin : 'http://127.0.0.1:3030';
  }, []);

  const wsUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'ws://127.0.0.1:3030/ws';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.port === '3030' ? window.location.host : '127.0.0.1:3030';
    return `${proto}//${host}/ws`;
  }, []);

  // Force transparent background on html, body, #root for clean OBS Browser Source compositing
  useEffect(() => {
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-obs-transparent', 'true');
    styleEl.textContent = `
      html, body, #root {
        background: transparent !important;
        background-color: transparent !important;
        overflow: hidden !important;
        margin: 0 !important;
        padding: 0 !important;
      }
    `;
    document.head.appendChild(styleEl);

    const updateScale = () => {
      const vw = window.innerWidth || 1920;
      const vh = window.innerHeight || 1080;
      if (vw === 1920 && vh === 1080) {
        setViewportScale(1);
      } else {
        setViewportScale(Math.min(vw / 1920, vh / 1080));
      }
    };
    updateScale();
    window.addEventListener('resize', updateScale);

    return () => {
      window.removeEventListener('resize', updateScale);
      styleEl.remove();
    };
  }, []);

  const pumpEventQueue = useCallback(() => {
    if (eventBusyRef.current || eventQueueRef.current.length === 0) return;
    eventQueueRef.current.sort((a, b) => (a._priority ?? 99) - (b._priority ?? 99));
    const next = eventQueueRef.current.shift();
    if (!next) return;
    eventBusyRef.current = true;
    setActiveEvent(next);
  }, []);

  const enqueueEvents = useCallback((incomingEvents) => {
    if (!Array.isArray(incomingEvents) || incomingEvents.length === 0) return;
    for (const ev of incomingEvents) {
      if (!ev || !ev.eventType) continue;
      const eventKey = `${ev.eventType}:${ev.slotNumber ?? ''}:${ev.rowIndex ?? ''}:${ev.label ?? ''}`;
      const repeatable = ev.eventType === 'KILL_LEADER' || ev.eventType === 'MOST_KILL' || ev.eventType === 'THRONE_OVERTAKE';
      if (!repeatable && seenEventIdsRef.current.has(eventKey)) {
        continue;
      }
      if (!repeatable) {
        seenEventIdsRef.current.add(eventKey);
        if (seenEventIdsRef.current.size > 300) {
          const first = seenEventIdsRef.current.values().next().value;
          seenEventIdsRef.current.delete(first);
        }
      }
      const priority = EVENT_PRIORITY[ev.eventType] ?? 9;
      eventQueueRef.current.push({ ...ev, _priority: priority, _uid: `${eventKey}:${Date.now()}:${Math.random()}` });
    }
    pumpEventQueue();
  }, [pumpEventQueue]);

  // WebSocket client with auto-reconnect and Flip state capture right before tick state commits
  useEffect(() => {
    let closed = false;
    let ws = null;
    let reconnectTimer = null;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        reconnectTimer = setTimeout(connect, 1000);
        return;
      }

      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        if (closed) return;
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (!msg || !msg.type) return;

        if (msg.type === 'FORCE_RELOAD') {
          window.location.reload();
          return;
        }
        if (msg.type === 'RESET_MATCH') {
          resetMatchTrackers('');
          return;
        }
        if (msg.type === 'BROADCAST_TICK') {
          if (sidebarListRef.current) {
            const items = sidebarListRef.current.querySelectorAll('[data-slot-key]');
            if (items.length > 0) {
              flipStateRef.current = Flip.getState(items);
            }
          }
          latestTickRef.current = msg;
          setTick(msg);

          const board = sortLeaderboard(Array.isArray(msg.leaderboard) ? msg.leaderboard : []);
          const totalLobbyKills = Number.isFinite(Number(msg.totalConfirmedKills))
            ? Number(msg.totalConfirmedKills)
            : board.reduce((sum, t) => sum + (Number(t?.teamKills) || 0), 0);
          const curMatchId = String(msg.matchId || '');
          const tr = matchTrackersRef.current;

          // Clean reset on new match or Reset Tracker (kills drop back to 0)
          if (
            (curMatchId && tr.matchId && curMatchId !== tr.matchId) ||
            (totalLobbyKills === 0 && tr.prevLobbyKills > 0)
          ) {
            resetMatchTrackers(curMatchId);
          } else if (curMatchId && !tr.matchId) {
            tr.matchId = curMatchId;
          }

          const now = Date.now();
          const derivedEvents = [];

          // 1) First Blood (0 -> >= 1 total lobby kills, once per match)
          if (!tr.firstBloodFired && tr.prevLobbyKills === 0 && totalLobbyKills >= 1) {
            const actor = findFirstBloodActor(board);
            tr.firstBloodFired = true;
            derivedEvents.push({
              eventType: 'FIRST_BLOOD',
              slotNumber: actor?.slotNumber ?? 0,
              teamTag: actor?.teamTag || '',
              teamLogoPath: actor?.teamLogoPath || '',
              label: actor?.ign && actor.ign !== actor.teamTag ? `${actor.teamTag} · ${actor.ign}` : actor?.teamTag || 'FIRST ELIM',
            });
          }
          tr.prevLobbyKills = totalLobbyKills;

          // 2) Match Elimination Leader (MOST_ELIMS: >= 4 kills, overtake OR +2 self-extend, 60s cooldown)
          const leader = findMatchElimLeader(board);
          if (leader && leader.kills >= 4 && now - tr.lastMvpAtMs >= MOST_ELIMS_COOLDOWN_MS) {
            const isNewLeader = leader.key !== tr.currentMvpKey && leader.kills > tr.currentMvpKills;
            const isSelfExtend = leader.key === tr.currentMvpKey && leader.kills >= tr.currentMvpKills + 2;
            if (isNewLeader || isSelfExtend) {
              tr.currentMvpKey = leader.key;
              tr.currentMvpKills = leader.kills;
              tr.lastMvpAtMs = now;
              derivedEvents.push({
                eventType: 'MOST_KILL',
                slotNumber: leader.slotNumber,
                teamTag: leader.teamTag,
                teamLogoPath: leader.teamLogoPath,
                label: `${leader.ign} · ${leader.teamTag} · ${leader.kills} ELIMS`,
              });
            }
          }

          // 3) Live Throne Switch (Top 10 Crown) & Throne Overtake Banner (Top 6, 45s cooldown)
          //    Hysteresis: require >= 2 consecutive ticks at #1 Overall before confirming switch.
          if (board.length > 0) {
            const topTeam = board[0];
            const secondTeam = board[1] || null;
            const topSlot = topTeam.slotNumber;
            const topPts = computeLiveOverallPts(topTeam);
            const gapPts = secondTeam ? Math.max(0, topPts - computeLiveOverallPts(secondTeam)) : 0;

            if (tr.currentThroneSlot === null) {
              tr.currentThroneSlot = topSlot;
              tr.currentThroneTag = topTeam.teamTag || `SLOT ${topSlot}`;
              setConfirmedThroneSlot(topSlot);
            } else if (topSlot === tr.currentThroneSlot) {
              tr.pendingThroneSlot = null;
              tr.pendingThroneTicks = 0;
            } else {
              if (tr.pendingThroneSlot === topSlot) {
                tr.pendingThroneTicks += 1;
              } else {
                tr.pendingThroneSlot = topSlot;
                tr.pendingThroneTicks = 1;
              }
              if (tr.pendingThroneTicks >= 2) {
                const oldTag = tr.currentThroneTag;
                tr.currentThroneSlot = topSlot;
                tr.currentThroneTag = topTeam.teamTag || `SLOT ${topSlot}`;
                tr.pendingThroneSlot = null;
                tr.pendingThroneTicks = 0;
                setConfirmedThroneSlot(topSlot);

                const aliveTeamsCount = Number(msg.teamsAlive ?? board.filter((t) => !t.isEliminated).length);
                if (
                  aliveTeamsCount > 0 &&
                  aliveTeamsCount <= 6 &&
                  now - tr.lastThroneAtMs >= THRONE_OVERTAKE_COOLDOWN_MS
                ) {
                  tr.lastThroneAtMs = now;
                  derivedEvents.push({
                    eventType: 'THRONE_OVERTAKE',
                    slotNumber: topSlot,
                    teamTag: topTeam.teamTag || '',
                    teamLogoPath: topTeam.teamLogoPath || '',
                    label: `${topTeam.teamTag || `SLOT ${topSlot}`} OVERTAKES ${oldTag} (+${gapPts} PTS)`,
                  });
                }
              }
            }
          }

          const combined = [
            ...(Array.isArray(msg.events) ? msg.events : []),
            ...derivedEvents,
          ];
          if (combined.length > 0) {
            enqueueEvents(combined);
          }
        } else if (msg.type === 'HIDE_ALL_HUD') {
          setHudHidden((prev) => (typeof msg.hidden === 'boolean' ? msg.hidden : !prev));
        } else if (msg.type === 'TOGGLE_SIDEBAR') {
          setSidebarHidden((prev) => (typeof msg.hidden === 'boolean' ? msg.hidden : !prev));
        } else if (msg.type === 'FORCE_SHOW_OVERALL') {
          setForceShowOverall((prev) => (typeof msg.active === 'boolean' ? msg.active : !prev));
        } else if (msg.type === 'TRIGGER_KILL_LEADER') {
          const payload = msg.payload || {};
          let tag = payload.teamTag;
          let kills = payload.teamKills;
          let slot = payload.slotNumber;
          if (!tag && latestTickRef.current?.leaderboard?.length) {
            const topKiller = [...latestTickRef.current.leaderboard].sort(
              (a, b) => (b.teamKills ?? 0) - (a.teamKills ?? 0)
            )[0];
            if (topKiller) {
              tag = topKiller.teamTag;
              kills = topKiller.teamKills;
              slot = topKiller.slotNumber;
            }
          }
          enqueueEvents([
            {
              eventType: 'KILL_LEADER',
              slotNumber: slot ?? 0,
              label: `${tag || 'LEADER'} · ${kills ?? 0} ELIMS`,
              payload: { teamTag: tag, teamKills: kills },
            },
          ]);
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
          ws?.close();
        } catch {
          // noop
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
      if (ws) {
        try {
          ws.close();
        } catch {
          // noop
        }
      }
    };
  }, [wsUrl, enqueueEvents, resetMatchTrackers]);

  // Animate active PMGC event banner (3.5s display + 0.5s cooldown gap)
  useEffect(() => {
    if (!activeEvent) return undefined;
    const el = bannerRef.current;
    if (!el) return undefined;

    const tl = gsap.timeline({
      onComplete: () => {
        setActiveEvent(null);
        cooldownTimerRef.current = setTimeout(() => {
          eventBusyRef.current = false;
          pumpEventQueue();
        }, 500);
      },
    });

    tl.fromTo(
      el,
      { y: 28, opacity: 0, scale: 0.96 },
      { y: 0, opacity: 1, scale: 1, duration: 0.4, ease: 'power3.out' }
    )
      .to(el, { duration: 2.7 })
      .to(el, { y: -14, opacity: 0, duration: 0.4, ease: 'power2.in' });

    return () => {
      tl.kill();
    };
  }, [activeEvent, pumpEventQueue]);

  const sortedLeaderboard = useMemo(() => {
    const raw = tick?.leaderboard || [];
    return sortLeaderboard(raw).slice(0, 20);
  }, [tick]);

  const top4Teams = useMemo(() => {
    const aliveOnly = sortedLeaderboard.filter((t) => !t.isEliminated && (t.aliveCount ?? 0) > 0);
    return (aliveOnly.length > 0 ? aliveOnly : sortedLeaderboard).slice(0, 4);
  }, [sortedLeaderboard]);

  const top4Probs = useMemo(() => computeTop4SurvivalProbs(top4Teams), [top4Teams]);
  const top4LeaderPct = useMemo(() => {
    let maxP = 0;
    for (const v of top4Probs.values()) {
      if (v > maxP) maxP = v;
    }
    return maxP;
  }, [top4Probs]);

  const rankBySlot = useMemo(() => {
    const map = new Map();
    sortedLeaderboard.forEach((team, idx) => {
      map.set(team.slotNumber, idx + 1);
    });
    return map;
  }, [sortedLeaderboard]);

  const orderKey = useMemo(
    () => sortedLeaderboard.map((t) => t.slotNumber).join(','),
    [sortedLeaderboard]
  );

  // Execute GSAP Flip smoothly whenever team ranks change, plus #CCFF00 delta flash
  useLayoutEffect(() => {
    if (flipStateRef.current) {
      const state = flipStateRef.current;
      flipStateRef.current = null;
      Flip.from(state, {
        duration: 0.6,
        ease: 'power2.out',
        simple: true,
        prune: true,
      });
    }

    for (const team of sortedLeaderboard) {
      const prev = prevStatsRef.current.get(team.slotNumber);
      const currKills = team.teamKills ?? 0;
      const currPts = team.overallPoints ?? 0;

      if (prev && (currKills > prev.kills || currPts > prev.pts)) {
        const rowEl = rowRefs.current.get(team.slotNumber);
        const flashEl = rowEl?.querySelector('[data-flash-bar]');
        if (rowEl && flashEl) {
          gsap.fromTo(
            flashEl,
            { opacity: 0.9, scaleX: 1 },
            { opacity: 0, duration: 0.75, ease: 'power2.out' }
          );
          gsap.fromTo(
            rowEl,
            { borderColor: 'rgba(204, 255, 0, 0.85)' },
            { borderColor: 'rgba(255, 255, 255, 0.1)', duration: 0.85, ease: 'power2.out' }
          );
        }
      }
      prevStatsRef.current.set(team.slotNumber, { kills: currKills, pts: currPts });
    }
  }, [orderKey, sortedLeaderboard]);

  const isTop4Mode = Boolean(
    tick && tick.uiMode === 'TOP_4_ENDGAME' && !forceShowOverall && sortedLeaderboard.length > 0
  );

  // Animate sidebar vs Top 4 HUD transition
  useEffect(() => {
    if (sidebarPanelRef.current) {
      const showSidebar = !hudHidden && !sidebarHidden && !isTop4Mode;
      gsap.to(sidebarPanelRef.current, {
        x: showSidebar ? 0 : 420,
        opacity: showSidebar ? 1 : 0,
        duration: 0.45,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }
    if (top4PanelRef.current) {
      gsap.to(top4PanelRef.current, {
        y: !hudHidden && isTop4Mode ? 0 : 180,
        opacity: !hudHidden && isTop4Mode ? 1 : 0,
        duration: 0.5,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }
  }, [hudHidden, sidebarHidden, isTop4Mode]);

  const teamsAlive = tick?.teamsAlive ?? 0;
  const playersRemaining = tick?.playersRemaining ?? 0;
  const activeStyle = activeEvent ? EVENT_ACCENTS[activeEvent.eventType] || EVENT_ACCENTS.HOT_STREAK : null;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center overflow-hidden select-none pointer-events-none"
      style={{ background: 'transparent' }}
    >
      <div
        ref={stageRef}
        className="relative w-[1920px] h-[1080px] shrink-0 overflow-hidden"
        style={{
          background: 'transparent',
          transform: viewportScale === 1 ? 'none' : `scale(${viewportScale})`,
          transformOrigin: 'center center',
          fontFamily: "'Inter', sans-serif",
        }}
      >
        {/* Top Match Status Bar */}
        {!hudHidden && (
          <div
            data-testid="status-pill"
            className="absolute top-6 left-1/2 -translate-x-1/2 flex items-center bg-[#0A0A0A]/95 border border-white/15 rounded-sm px-5 py-2 shadow-2xl"
          >
            <div className="flex items-center gap-2 pr-4 border-r border-white/10">
              <span
                className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-[#CCFF00]' : 'bg-zinc-600'}`}
              />
              <span
                className="text-[11px] font-bold tracking-[0.2em] text-white/70 uppercase"
                style={{ fontFamily: "'Oswald', sans-serif" }}
              >
                LIVE STANDINGS
              </span>
            </div>

            <div className="flex items-baseline gap-2.5 px-4 border-r border-white/10">
              <span className="text-[11px] font-semibold tracking-[0.16em] text-zinc-400 uppercase">
                ALIVE
              </span>
              <AnimatedCounter
                value={playersRemaining}
                className="text-[22px] leading-none font-bold text-[#CCFF00] tabular-nums"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              />
            </div>

            <div className="flex items-baseline gap-2.5 pl-4">
              <span className="text-[11px] font-semibold tracking-[0.16em] text-zinc-400 uppercase">
                TEAMS
              </span>
              <AnimatedCounter
                value={teamsAlive}
                className="text-[22px] leading-none font-bold text-white tabular-nums"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              />
            </div>
          </div>
        )}

        {/* Right Edge Auto-Sorting Live Overall Standings Sidebar */}
        <aside
          ref={sidebarPanelRef}
          data-testid="live-sidebar"
          className="absolute top-7 right-7 w-[348px] bg-[#0A0A0A]/95 border border-white/15 rounded-sm overflow-hidden shadow-2xl"
          style={{ opacity: hudHidden || isTop4Mode ? 0 : 1 }}
        >
          {/* Sidebar Header */}
          <div className="flex items-center justify-between px-3 py-2 bg-[#121212] border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="w-1 h-3.5 bg-[#CCFF00]" />
              <span
                className="text-[13px] font-bold tracking-[0.12em] text-white uppercase"
                style={{ fontFamily: "'Oswald', sans-serif" }}
              >
                OVERALL STANDINGS
              </span>
            </div>
            <div
              className="grid grid-cols-[44px_38px_46px] gap-1 text-right text-[10px] font-bold tracking-widest text-zinc-400 uppercase"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              <span className="text-center">STAT</span>
              <span>ELIM</span>
              <span className="text-[#CCFF00]">PTS</span>
            </div>
          </div>

          {/* Empty waiting banner when no ticks yet */}
          {sortedLeaderboard.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-zinc-500 uppercase">
                AWAITING BROADCAST TICK
              </p>
            </div>
          ) : (
            <div ref={sidebarListRef} className="divide-y divide-white/[0.06] p-1 space-y-[2px]">
              {sortedLeaderboard.map((team, idx) => {
                const rank = idx + 1;
                const eliminated = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);
                const aliveArr = normalizeAliveMask(team.aliveMask, team.aliveCount ?? 0);

                return (
                  <div
                    key={team.slotNumber}
                    data-slot-key={team.slotNumber}
                    ref={(el) => {
                      if (el) rowRefs.current.set(team.slotNumber, el);
                      else rowRefs.current.delete(team.slotNumber);
                    }}
                    className="relative flex items-center justify-between h-[36px] px-2 bg-[#121212]/90 border border-white/10 rounded-[2px] overflow-hidden transition-opacity duration-300"
                    style={{ opacity: eliminated ? 0.45 : 1 }}
                  >
                    {/* Brief #CCFF00 delta flash strip */}
                    <div
                      data-flash-bar
                      className="pointer-events-none absolute inset-0 bg-[#CCFF00]/20 opacity-0"
                    />

                    {/* Rank + Logo + Tag */}
                    <div className="relative flex items-center gap-2 min-w-0 flex-1 pr-2">
                      <span
                        className={`w-5 text-center text-[15px] font-bold leading-none tabular-nums ${
                          rank <= 3 && !eliminated ? 'text-[#CCFF00]' : 'text-zinc-400'
                        }`}
                        style={{ fontFamily: "'Oswald', sans-serif" }}
                      >
                        {rank}
                      </span>

                      <TeamBadge
                        tag={team.teamTag}
                        logoPath={team.teamLogoPath}
                        baseOrigin={httpBaseOrigin}
                        sizeClass="w-6 h-6"
                        eliminated={eliminated}
                      />

                      <span className="truncate text-[12px] font-bold tracking-wider text-white uppercase inline-flex items-center gap-1">
                        {team.teamTag || `SLOT ${team.slotNumber}`}
                        {teamsAlive > 0 && teamsAlive <= 10 && confirmedThroneSlot === team.slotNumber && (
                          <Crown className="w-3.5 h-3.5 text-[#CCFF00] shrink-0" aria-label="Throne Leader" />
                        )}
                      </span>
                    </div>

                    {/* 4 Alive/Dead Micro-Bars | Match Kills | Live Overall Pts */}
                    <div className="relative grid grid-cols-[44px_38px_46px] items-center gap-1 shrink-0">
                      <div className="flex items-center justify-center gap-[3px]">
                        {aliveArr.map((isAlive, pIdx) => (
                          <span
                            key={pIdx}
                            className={`w-[7px] h-[14px] rounded-[1px] ${
                              isAlive ? 'bg-[#CCFF00]' : 'bg-zinc-700/80'
                            }`}
                          />
                        ))}
                      </div>

                      <AnimatedCounter
                        value={team.teamKills ?? 0}
                        className="text-right text-[13px] font-bold text-zinc-200 tabular-nums"
                        style={{ fontFamily: "'JetBrains Mono', monospace" }}
                      />

                      <AnimatedCounter
                        value={computeLiveOverallPts(team)}
                        className="text-right text-[14px] font-extrabold text-[#CCFF00] tabular-nums"
                        style={{ fontFamily: "'JetBrains Mono', monospace" }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* PMGC Broadcast Event Priority Banner */}
        {!hudHidden && activeEvent && activeStyle && (
          <div
            ref={bannerRef}
            data-testid="event-banner"
            className="absolute bottom-44 left-1/2 -translate-x-1/2 min-w-[540px] max-w-[760px] bg-[#0A0A0A]/95 border border-white/20 rounded-sm overflow-hidden shadow-2xl"
          >
            <div className="h-[3px] w-full" style={{ backgroundColor: activeStyle.accent }} />
            <div className="flex items-center justify-between gap-6 px-6 py-4">
              <div className="flex items-center gap-4 min-w-0">
                {activeEvent.teamLogoPath || activeEvent.teamTag ? (
                  <TeamBadge
                    tag={activeEvent.teamTag || 'TM'}
                    logoPath={activeEvent.teamLogoPath}
                    baseOrigin={httpBaseOrigin}
                    sizeClass="w-9 h-9"
                  />
                ) : null}
                <span
                  className="px-2.5 py-1 text-[11px] font-extrabold tracking-[0.18em] uppercase rounded-[2px] shrink-0"
                  style={{
                    backgroundColor: activeStyle.tagBg,
                    color: activeStyle.tagText,
                    fontFamily: "'Oswald', sans-serif",
                  }}
                >
                  {activeStyle.badge}
                </span>
                <span
                  className="truncate text-[26px] font-bold tracking-wide text-white uppercase leading-none"
                  style={{ fontFamily: "'Oswald', sans-serif" }}
                >
                  {activeEvent.label || activeEvent.eventType}
                </span>
              </div>
              {activeEvent.slotNumber > 0 && (
                <span
                  className="text-[13px] font-bold text-zinc-400 tabular-nums shrink-0"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  #{activeEvent.slotNumber}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Dynamic Top 4 Endgame Comparison HUD */}
        <section
          ref={top4PanelRef}
          data-testid="top4-hud"
          className="absolute bottom-7 left-1/2 -translate-x-1/2 w-[1120px]"
          style={{
            opacity: !hudHidden && isTop4Mode ? 1 : 0,
            pointerEvents: 'none',
          }}
        >
          <div className="bg-[#0A0A0A]/95 border border-white/15 rounded-sm overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-1.5 bg-[#121212] border-b border-white/10">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-3.5 bg-[#CCFF00]" />
                <span
                  className="text-[12px] font-bold tracking-[0.18em] text-white uppercase"
                  style={{ fontFamily: "'Oswald', sans-serif" }}
                >
                  TOP 4 ENDGAME COMPARISON
                </span>
              </div>
              <span
                className="text-[11px] font-semibold tracking-[0.14em] text-[#CCFF00] uppercase"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                ENDGAME LOCKED
              </span>
            </div>

            <div className="grid grid-cols-4 divide-x divide-white/10">
              {top4Teams.map((team) => {
                const overallRank = rankBySlot.get(team.slotNumber) ?? '-';
                const aliveArr = normalizeAliveMask(team.aliveMask, team.aliveCount ?? 0);
                const aliveCount = aliveArr.filter(Boolean).length;
                const eliminated = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);
                const winProb = top4Probs.get(team.slotNumber) ?? 0;
                const isProbLeader = !eliminated && winProb > 0 && winProb === top4LeaderPct;

                return (
                  <div
                    key={team.slotNumber}
                    className="flex flex-col justify-between bg-[#0D0D0D]"
                    style={{ opacity: eliminated ? 0.5 : 1 }}
                  >
                    <div className="flex flex-col justify-between p-4">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TeamBadge
                            tag={team.teamTag}
                            logoPath={team.teamLogoPath}
                            baseOrigin={httpBaseOrigin}
                            sizeClass="w-9 h-9"
                            eliminated={eliminated}
                          />
                          <div className="min-w-0">
                            <div
                              className="text-[20px] font-bold tracking-wider text-white uppercase leading-none truncate"
                              style={{ fontFamily: "'Oswald', sans-serif" }}
                            >
                              {team.teamTag}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[10px] text-zinc-400 tracking-wider uppercase truncate">
                                OVERALL #{overallRank}
                              </span>
                              {!eliminated && aliveCount === 1 && (
                                <span className="px-1 py-[1px] rounded-[2px] bg-white/10 border border-white/15 text-[8px] font-bold tracking-widest text-zinc-200 uppercase">
                                  LAST MAN
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[10px] font-semibold tracking-widest text-zinc-400 uppercase">
                            PTS
                          </div>
                          <AnimatedCounter
                            value={computeLiveOverallPts(team)}
                            className="text-[24px] font-extrabold text-[#CCFF00] leading-none tabular-nums"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-white/10">
                        <div className="flex items-center gap-1.5">
                          {aliveArr.map((isAlive, idx) => (
                            <span
                              key={idx}
                              className={`w-4 h-2.5 rounded-[1px] ${
                                isAlive ? 'bg-[#CCFF00]' : 'bg-zinc-700'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex items-baseline gap-1">
                            <span className="text-[9px] font-semibold tracking-widest text-zinc-400 uppercase">
                              ELIM
                            </span>
                            <AnimatedCounter
                              value={team.teamKills ?? 0}
                              className="text-[15px] font-bold text-white leading-none tabular-nums"
                              style={{ fontFamily: "'JetBrains Mono', monospace" }}
                            />
                          </div>
                          <div className="flex items-baseline gap-1">
                            <span className="text-[9px] font-semibold tracking-widest text-zinc-400 uppercase">
                              WWCD
                            </span>
                            <AnimatedCounter
                              value={winProb}
                              suffix="%"
                              className={`text-[15px] font-extrabold leading-none tabular-nums ${
                                isProbLeader ? 'text-[#CCFF00]' : 'text-zinc-200'
                              }`}
                              style={{ fontFamily: "'JetBrains Mono', monospace" }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                    <SurvivalBar percent={winProb} isLeader={isProbLeader} />
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
