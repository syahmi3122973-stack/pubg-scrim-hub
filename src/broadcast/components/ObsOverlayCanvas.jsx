import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';

gsap.registerPlugin(Flip);

const EVENT_PRIORITY = {
  WWCD: 0,
  SQUAD_WIPE: 1,
  FIRST_BLOOD: 2,
  KILL_LEADER: 2,
  HOT_STREAK: 3,
};

const EVENT_ACCENTS = {
  WWCD: { badge: 'WINNER WINNER CHICKEN DINNER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  SQUAD_WIPE: { badge: 'SQUAD ELIMINATED', accent: '#FFFFFF', tagBg: '#27272A', tagText: '#FFFFFF' },
  FIRST_BLOOD: { badge: 'FIRST BLOOD', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  KILL_LEADER: { badge: 'MATCH KILL LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  HOT_STREAK: { badge: 'ELIMINATION STREAK', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
};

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
    const ptsDiff = (b.overallPoints ?? 0) - (a.overallPoints ?? 0);
    if (ptsDiff !== 0) return ptsDiff;
    const matchDiff = (b.matchPoints ?? 0) - (a.matchPoints ?? 0);
    if (matchDiff !== 0) return matchDiff;
    const killsDiff = (b.teamKills ?? 0) - (a.teamKills ?? 0);
    if (killsDiff !== 0) return killsDiff;
    return (a.slotNumber ?? 0) - (b.slotNumber ?? 0);
  });
}

function AnimatedCounter({ value, className = '', style }) {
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
          numRef.current.textContent = String(Math.round(tweenState.current.val));
        }
      },
    });
    return () => tween.kill();
  }, [value]);

  return (
    <span ref={numRef} className={className} style={style}>
      {Math.round(Number(value) || 0)}
    </span>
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
      if (ev.eventType !== 'KILL_LEADER' && seenEventIdsRef.current.has(eventKey)) {
        continue;
      }
      if (ev.eventType !== 'KILL_LEADER') {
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
        if (msg.type === 'BROADCAST_TICK') {
          if (sidebarListRef.current) {
            const items = sidebarListRef.current.querySelectorAll('[data-slot-key]');
            if (items.length > 0) {
              flipStateRef.current = Flip.getState(items);
            }
          }
          latestTickRef.current = msg;
          setTick(msg);
          if (Array.isArray(msg.events) && msg.events.length > 0) {
            enqueueEvents(msg.events);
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
  }, [wsUrl, enqueueEvents]);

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

                      <span className="truncate text-[12px] font-bold tracking-wider text-white uppercase">
                        {team.teamTag || `SLOT ${team.slotNumber}`}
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
                        value={team.overallPoints ?? 0}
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
                const eliminated = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);

                return (
                  <div
                    key={team.slotNumber}
                    className="flex flex-col justify-between p-4 bg-[#0D0D0D]"
                    style={{ opacity: eliminated ? 0.5 : 1 }}
                  >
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
                          <div className="text-[10px] text-zinc-400 tracking-wider uppercase truncate mt-1">
                            OVERALL #{overallRank}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold tracking-widest text-zinc-400 uppercase">
                          PTS
                        </div>
                        <AnimatedCounter
                          value={team.overallPoints ?? 0}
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
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[10px] font-semibold tracking-widest text-zinc-400 uppercase">
                          ELIMS
                        </span>
                        <AnimatedCounter
                          value={team.teamKills ?? 0}
                          className="text-[16px] font-bold text-white leading-none tabular-nums"
                          style={{ fontFamily: "'JetBrains Mono', monospace" }}
                        />
                      </div>
                    </div>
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
