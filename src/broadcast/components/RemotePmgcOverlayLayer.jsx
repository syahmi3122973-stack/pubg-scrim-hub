import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown } from 'lucide-react';
import { computeStandingsSorted } from '../../components/overlay/overlayEngine';
import {
  PmgcEventBannerView,
  StatusPillView,
  Top4EndgameHudView,
  animateBroadcastBanner,
  animateTop4HudIntro,
} from './ObsOverlayCanvas';
import {
  computeLiveOverallPts,
  computeTop4SurvivalProbs,
  findFirstBloodActor,
  findMatchElimLeader,
  findTopKillTeam,
  stepThroneHysteresis,
} from './overlayBroadcastMath';
import {
  EVENT_TYPE_TO_WIDGET_KEY,
  SAMPLE_TOP4_TEAMS,
  WIDGET_SAMPLE_EVENTS,
  mergeOverlayWidgets,
} from './overlayWidgetsConfig';

const EVENT_PRIORITY = {
  WWCD: 1,
  THRONE_OVERTAKE: 2,
  FIRST_BLOOD: 3,
  UNSTOPPABLE: 3,
  MOST_KILL: 4,
  KILL_LEADER: 4,
  SQUAD_WIPE: 5,
};

const MOST_ELIMS_COOLDOWN_MS = 60_000;
const THRONE_OVERTAKE_COOLDOWN_MS = 45_000;

function standingsToLeaderboard(standings) {
  const rows = Array.isArray(standings?.rows) ? standings.rows : [];
  const matches =
    Array.isArray(standings?.matches) && standings.matches.length > 0 ? standings.matches : null;
  const activeIdx = matches
    ? Math.max(0, Math.min(matches.length - 1, Math.floor(Number(standings?.activeMatchIdx) || 0)))
    : 0;
  const overallSorted = computeStandingsSorted(standings);
  const overallById = new Map(overallSorted.map((r) => [r.id, r]));

  const teams = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r || r.hidden) continue;
    const id = r.id || `row-${i + 1}`;
    const ov = overallById.get(id);
    const teamTag = String(r.teamTag || r.teamName || '').trim().slice(0, 12);
    if (!teamTag && !ov) continue;

    const score = matches ? matches[activeIdx]?.scores?.[id] || {} : r;
    const isEliminated = Boolean(r.disqualified || score.eliminated);
    const rawAlive = Number(score.aliveCount);
    const aliveCount = isEliminated
      ? 0
      : Number.isFinite(rawAlive)
      ? Math.max(0, Math.min(4, Math.round(rawAlive)))
      : 4;
    const pStats = Array.isArray(score.playerStats) ? score.playerStats : [];
    const playerKills = pStats.map((p) => Math.max(0, Number(p?.kills) || 0));
    const playerIgns = pStats.map((p) => String(p?.ign || p?.name || '').trim());

    teams.push({
      id,
      slotNumber: Number(r.slot) || i + 1,
      teamTag: teamTag || `SLOT ${Number(r.slot) || i + 1}`,
      teamLogoPath: r.logoUrl ? String(r.logoUrl) : '',
      teamKills: Math.max(0, Number(score.kills) || 0),
      overallPoints: ov ? ov.totalPts : Math.max(0, Number(score.kills) || 0),
      isEliminated,
      aliveCount,
      aliveMask: Array.isArray(score.aliveMask)
        ? score.aliveMask.map(Boolean)
        : [0, 1, 2, 3].map((idx) => idx < aliveCount),
      playerKills,
      playerIgns,
    });
  }

  teams.sort(
    (a, b) =>
      computeLiveOverallPts(b) - computeLiveOverallPts(a) ||
      b.teamKills - a.teamKills ||
      a.slotNumber - b.slotNumber
  );

  const activeTeams = teams.filter((t) => !t.isEliminated && t.aliveCount > 0);
  return {
    leaderboard: teams,
    teamsAlive: activeTeams.length,
    playersRemaining: activeTeams.reduce((sum, t) => sum + t.aliveCount, 0),
    totalLobbyKills: teams.reduce((sum, t) => sum + t.teamKills, 0),
    matchKey: `${activeIdx}:${standings?.matchLabel || ''}`,
  };
}

/**
 * Remote OBS Browser Source PMGC overlay layer mounted over `<OverlayStage isObs />`
 * on `overlay-studio?obs=1&room=...` so remote users (e.g. Salad) receive all PMGC
 * live banners, Top 4 Survival %, Throne Crown, and Status Bar through the existing
 * Cloudflare Worker / Supabase Realtime channel with zero tunnels or Rust changes.
 */
export default function RemotePmgcOverlayLayer({
  config,
  activeSceneId,
  pinnedWidgetKey = null,
  testEvent = null,
  onClearPin = null,
  onClearTestEvent = null,
}) {
  const [activeEvent, setActiveEvent] = useState(null);
  const [viewportScale, setViewportScale] = useState(1);
  const [confirmedThroneSlot, setConfirmedThroneSlot] = useState(null);

  const bannerRef = useRef(null);
  const top4Ref = useRef(null);
  const top4IntroPlayedRef = useRef(false);
  const queueRef = useRef([]);
  const busyRef = useRef(false);
  const cooldownRef = useRef(null);
  const widgetsRef = useRef(mergeOverlayWidgets(config?.overlayWidgets));
  const trackersRef = useRef({
    initialized: false,
    matchKey: '',
    prevLobbyKills: 0,
    prevTeamsAlive: 0,
    prevElimSlots: new Set(),
    firstBloodFired: false,
    currentMvpKills: 0,
    currentMvpKey: '',
    lastMvpAtMs: 0,
    currentThroneSlot: null,
    currentThroneTag: '',
    pendingThroneSlot: null,
    pendingThroneTicks: 0,
    pendingThroneSinceMs: 0,
    lastThroneAtMs: 0,
  });

  const widgets = useMemo(
    () => mergeOverlayWidgets(config?.overlayWidgets),
    [config?.overlayWidgets]
  );
  useEffect(() => {
    widgetsRef.current = widgets;
  }, [widgets]);

  const activeScene = useMemo(() => {
    const scenes = Array.isArray(config?.scenes) ? config.scenes : [];
    return scenes.find((s) => s.id === activeSceneId) || scenes[0] || null;
  }, [config?.scenes, activeSceneId]);

  const isIngameScene = Boolean(
    activeScene &&
      (activeScene.id === 'in-game-standings' ||
        activeScene.kind === 'in-game-standings' ||
        (activeScene.sources || []).some((s) => s?.type === 'ingame-standings'))
  );

  const snapshot = useMemo(
    () => standingsToLeaderboard(config?.standings),
    [config?.standings]
  );

  useEffect(() => {
    const updateScale = () => {
      const vw = window.innerWidth || 1920;
      const vh = window.innerHeight || 1080;
      setViewportScale(vw === 1920 && vh === 1080 ? 1 : Math.min(vw / 1920, vh / 1080));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const pumpQueue = () => {
    if (busyRef.current || queueRef.current.length === 0) return;
    queueRef.current.sort((a, b) => (a._priority ?? 9) - (b._priority ?? 9));
    const next = queueRef.current.shift();
    if (!next) return;
    busyRef.current = true;
    setActiveEvent(next);
  };

  const enqueue = (events, { bypassEnabled = false } = {}) => {
    if (!Array.isArray(events) || events.length === 0) return;
    const wNow = widgetsRef.current;
    for (const ev of events) {
      if (!ev?.eventType) continue;
      const wk = EVENT_TYPE_TO_WIDGET_KEY[ev.eventType];
      if (!bypassEnabled && wk && wNow[wk]?.enabled === false) continue;
      queueRef.current.push({
        ...ev,
        _priority: EVENT_PRIORITY[ev.eventType] ?? 9,
        _uid: `${ev.eventType}:${Date.now()}:${Math.random()}`,
      });
    }
    pumpQueue();
  };

  // Forward remote Test Trigger clicks from Studio (Cloudflare / Supabase)
  useEffect(() => {
    if (!testEvent || !isIngameScene) return;
    enqueue([testEvent], { bypassEnabled: true });
    onClearTestEvent?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testEvent, isIngameScene]);

  // Derive PMGC live events from synced `config.standings` updates
  useEffect(() => {
    if (!isIngameScene || snapshot.leaderboard.length === 0) return;
    const tr = trackersRef.current;
    const { leaderboard, teamsAlive, totalLobbyKills, matchKey } = snapshot;

    // Seed baseline cleanly on cold open or match switch so stale banners don't fire
    if (!tr.initialized || tr.matchKey !== matchKey || (totalLobbyKills === 0 && tr.prevLobbyKills > 0)) {
      const elimSet = new Set(leaderboard.filter((t) => t.isEliminated).map((t) => t.slotNumber));
      trackersRef.current = {
        initialized: true,
        matchKey,
        prevLobbyKills: totalLobbyKills,
        prevTeamsAlive: teamsAlive,
        prevElimSlots: elimSet,
        firstBloodFired: totalLobbyKills > 0,
        hasTriggeredUnstoppable: false,
        currentMvpKills: 0,
        currentMvpKey: '',
        lastMvpAtMs: 0,
        currentThroneSlot: leaderboard[0]?.slotNumber ?? null,
        currentThroneTag: leaderboard[0]?.teamTag || '',
        pendingThroneSlot: null,
        pendingThroneTicks: 0,
        pendingThroneSinceMs: 0,
        lastThroneAtMs: 0,
      };
      setConfirmedThroneSlot(leaderboard[0]?.slotNumber ?? null);
      return;
    }

    const now = Date.now();
    const derived = [];

    // Auto-unpin dummy preview when live match progresses
    if (pinnedWidgetKey && (totalLobbyKills > tr.prevLobbyKills || teamsAlive < tr.prevTeamsAlive)) {
      onClearPin?.();
    }

    // 1) First Blood (0 -> >= 1 total lobby kills)
    if (!tr.firstBloodFired && tr.prevLobbyKills === 0 && totalLobbyKills >= 1) {
      const actor = findFirstBloodActor(leaderboard);
      tr.firstBloodFired = true;
      derived.push({
        eventType: 'FIRST_BLOOD',
        slotNumber: actor?.slotNumber ?? 0,
        teamTag: actor?.teamTag || '',
        teamLogoPath: actor?.teamLogoPath || '',
        label:
          actor?.ign && actor.ign !== actor.teamTag
            ? `${actor.teamTag} · ${actor.ign}`
            : actor?.teamTag || 'FIRST ELIM',
      });
    }

    // 1b) UNSTOPPABLE (one-shot when teamsAlive transitions from >15 to <=15; highest kills > 0)
    if (
      !tr.hasTriggeredUnstoppable &&
      tr.prevTeamsAlive !== null &&
      tr.prevTeamsAlive > 15 &&
      teamsAlive > 0 &&
      teamsAlive <= 15
    ) {
      const topKiller = findTopKillTeam(leaderboard);
      if (topKiller) {
        tr.hasTriggeredUnstoppable = true;
        derived.push({
          eventType: 'UNSTOPPABLE',
          slotNumber: topKiller.slotNumber,
          killCount: topKiller.teamKills,
          teamTag: topKiller.teamTag,
          teamMeta: `#${topKiller.slotNumber}`,
          teamLogoPath: topKiller.teamLogoPath,
          label: `${topKiller.teamTag} · ${topKiller.teamKills} ELIMS`,
        });
      }
    }

    // 2) Match Elimination Leader (>= 4 kills, overtake OR +2 self-extend, 60s cooldown)
    const leader = findMatchElimLeader(leaderboard);
    if (leader && leader.kills >= 4 && now - tr.lastMvpAtMs >= MOST_ELIMS_COOLDOWN_MS) {
      const isNew = leader.key !== tr.currentMvpKey && leader.kills > tr.currentMvpKills;
      const isExtend = leader.key === tr.currentMvpKey && leader.kills >= tr.currentMvpKills + 2;
      if (isNew || isExtend) {
        tr.currentMvpKey = leader.key;
        tr.currentMvpKills = leader.kills;
        tr.lastMvpAtMs = now;
        derived.push({
          eventType: 'MOST_KILL',
          slotNumber: leader.slotNumber,
          killCount: leader.kills,
          playerIgn: leader.ign,
          teamTag: leader.teamTag,
          teamLogoPath: leader.teamLogoPath,
          label: `${leader.ign} · ${leader.teamTag} · ${leader.kills} ELIMS`,
        });
      }
    }

    // Keep prevElimSlots synced silently — `OverlayStage` already renders `Notifikasi Eliminated` on remote OBS
    for (const team of leaderboard) {
      if (team.isEliminated) tr.prevElimSlots.add(team.slotNumber);
      else tr.prevElimSlots.delete(team.slotNumber);
    }

    // 4) Time + tick gated Throne Switch / Overtake (Top 10 Crown, Top 6 Banner)
    const throneRes = stepThroneHysteresis(tr, leaderboard[0], leaderboard[1] || null, now);
    if (throneRes.initial || throneRes.switched) {
      setConfirmedThroneSlot(throneRes.confirmedSlot);
    }
    if (
      throneRes.switched &&
      teamsAlive > 0 &&
      teamsAlive <= 6 &&
      now - tr.lastThroneAtMs >= THRONE_OVERTAKE_COOLDOWN_MS
    ) {
      tr.lastThroneAtMs = now;
      derived.push({
        eventType: 'THRONE_OVERTAKE',
        slotNumber: leaderboard[0].slotNumber,
        teamTag: leaderboard[0].teamTag,
        teamLogoPath: leaderboard[0].teamLogoPath,
        label: `${throneRes.newTag} OVERTAKES ${throneRes.oldTag} (+${throneRes.gapPts} PTS)`,
      });
    }

    tr.prevLobbyKills = totalLobbyKills;
    tr.prevTeamsAlive = teamsAlive;
    if (derived.length > 0) enqueue(derived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIngameScene, snapshot]);

  const pinnedBannerEvent = pinnedWidgetKey ? WIDGET_SAMPLE_EVENTS[pinnedWidgetKey] || null : null;
  const displayedEvent = pinnedBannerEvent || activeEvent;
  const isDisplayedMostKill =
    displayedEvent?.eventType === 'MOST_KILL' ||
    displayedEvent?.eventType === 'KILL_LEADER' ||
    displayedEvent?.eventType === 'UNSTOPPABLE';

  useEffect(() => {
    if (!activeEvent || pinnedBannerEvent) return undefined;
    if (
      activeEvent.eventType === 'MOST_KILL' ||
      activeEvent.eventType === 'KILL_LEADER' ||
      activeEvent.eventType === 'UNSTOPPABLE'
    ) {
      return undefined; // Driven by standalone 5-phase GSAP banner + onComplete
    }
    const el = bannerRef.current;
    if (!el) return undefined;
    const wk = EVENT_TYPE_TO_WIDGET_KEY[activeEvent.eventType];
    const wStyle = (wk && widgetsRef.current?.[wk]) || {};
    const tl = animateBroadcastBanner(el, () => {
      setActiveEvent(null);
      cooldownRef.current = setTimeout(() => {
        busyRef.current = false;
        pumpQueue();
      }, 500);
    }, wStyle);
    return () => tl?.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEvent, pinnedBannerEvent]);

  useEffect(() => () => cooldownRef.current && clearTimeout(cooldownRef.current), []);

  const top4Teams = useMemo(() => {
    const aliveOnly = snapshot.leaderboard.filter((t) => !t.isEliminated && t.aliveCount > 0);
    const chosen = (aliveOnly.length > 0 ? aliveOnly : snapshot.leaderboard).slice(0, 4);
    if (chosen.length === 0 && pinnedWidgetKey === 'top4Endgame') return SAMPLE_TOP4_TEAMS;
    return chosen;
  }, [snapshot.leaderboard, pinnedWidgetKey]);

  const top4Probs = useMemo(() => computeTop4SurvivalProbs(top4Teams), [top4Teams]);
  const top4LeaderPct = useMemo(() => Math.max(...Array.from(top4Probs.values()), 0), [top4Probs]);
  const rankBySlot = useMemo(() => {
    const list = snapshot.leaderboard.length > 0 ? snapshot.leaderboard : top4Teams;
    return new Map(list.map((t, i) => [t.slotNumber, i + 1]));
  }, [snapshot.leaderboard, top4Teams]);

  const showTop4 =
    isIngameScene &&
    (pinnedWidgetKey === 'top4Endgame' ||
      (widgets.top4Endgame.enabled &&
        snapshot.teamsAlive > 0 &&
        snapshot.teamsAlive <= 4 &&
        top4Teams.length > 0));

  // Play Top 4 Slam intro once when entering Top 4 mode (NO outro — stays locked!)
  useEffect(() => {
    if (showTop4 && !top4IntroPlayedRef.current && top4Ref.current) {
      top4IntroPlayedRef.current = true;
      const tl = animateTop4HudIntro(top4Ref.current, widgetsRef.current?.top4Endgame || {});
      return () => tl?.kill();
    }
    if (!showTop4) {
      top4IntroPlayedRef.current = false;
    }
    return undefined;
  }, [showTop4]);

  if (!isIngameScene) return null;

  const showStatusPill =
    widgets.statusPill.enabled || pinnedWidgetKey === 'statusPill';
  const showCrown = false; // Replaced by UNSTOPPABLE banner via activeEvent / pinnedWidgetKey
  const crownedTeam =
    snapshot.leaderboard.find((t) => t.slotNumber === confirmedThroneSlot) ||
    snapshot.leaderboard[0] ||
    null;

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden select-none pointer-events-none z-20">
      <div
        className="relative w-[1920px] h-[1080px] shrink-0 overflow-hidden"
        style={{
          transform: viewportScale === 1 ? 'none' : `scale(${viewportScale})`,
          transformOrigin: 'center center',
        }}
      >
        {showStatusPill && (
          <div
            className="absolute top-6 left-1/2"
            style={{ zIndex: widgets.statusPill.zIndex ?? 25 }}
          >
            <StatusPillView
              playersRemaining={snapshot.playersRemaining}
              teamsAlive={snapshot.teamsAlive}
              wsConnected
              widgetStyle={widgets.statusPill}
            />
          </div>
        )}

        {showCrown && crownedTeam && (
          <div
            className="absolute top-7 right-[340px] flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#0A0A0A]/85 border border-white/15 shadow-xl"
            style={{ zIndex: widgets.throneCrown.zIndex ?? 35 }}
          >
            <Crown
              style={{
                width: `${widgets.throneCrown.iconSize}px`,
                height: `${widgets.throneCrown.iconSize}px`,
                color: widgets.throneCrown.crownColor,
              }}
            />
            <span
              className="text-[11px] font-bold tracking-wider text-white uppercase"
              style={{ fontFamily: "'Oswald', sans-serif" }}
            >
              #1 {crownedTeam.teamTag}
            </span>
          </div>
        )}

        {displayedEvent && (
          <div
            className="absolute bottom-44 left-1/2"
            style={{
              zIndex:
                widgets[EVENT_TYPE_TO_WIDGET_KEY[displayedEvent.eventType]]?.zIndex ?? 45,
            }}
          >
            <PmgcEventBannerView
              ref={bannerRef}
              event={displayedEvent}
              widgets={widgets}
              staticGuide={isDisplayedMostKill && Boolean(pinnedBannerEvent)}
              replayKey={displayedEvent?._uid || 0}
              onComplete={
                isDisplayedMostKill && !pinnedBannerEvent
                  ? () => {
                      setActiveEvent(null);
                      cooldownRef.current = setTimeout(() => {
                        busyRef.current = false;
                        pumpQueue();
                      }, 500);
                    }
                  : null
              }
            />
          </div>
        )}

        {showTop4 && (
          <section
            ref={top4Ref}
            className="absolute bottom-7 left-1/2 w-[1260px]"
            style={{ zIndex: widgets.top4Endgame.zIndex ?? 30 }}
          >
            <Top4EndgameHudView
              teams={top4Teams}
              rankBySlot={rankBySlot}
              top4Probs={top4Probs}
              top4LeaderPct={top4LeaderPct}
              widgetStyle={widgets.top4Endgame}
            />
          </section>
        )}
      </div>
    </div>
  );
}
