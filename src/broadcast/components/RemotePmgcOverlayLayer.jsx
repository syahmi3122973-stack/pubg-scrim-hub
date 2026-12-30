import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown } from 'lucide-react';
import { computeStandingsSorted } from '../../components/overlay/overlayEngine';
import {
  PmgcEventBannerView,
  StatusPillView,
  Top4EndgameHudView,
  animateBroadcastBanner,
  animateTop4HudIntro,
  isStandaloneFlareEvent,
} from './ObsOverlayCanvas';
import {
  computeLiveOverallPts,
  computeTop4SurvivalProbs,
} from './overlayBroadcastMath';
import { usePmgcBroadcastController } from '../hooks/usePmgcBroadcastController';
import { recordGlobalForensicEvent } from '../../components/overlay/liveForensicRecorder';
import {
  EVENT_TYPE_TO_WIDGET_KEY,
  OVERLAY_WIDGETS_CHANNEL,
  SAMPLE_TOP4_TEAMS,
  WIDGET_SAMPLE_EVENTS,
  mergeOverlayWidgets,
} from './overlayWidgetsConfig';
import WwcdBumperOverlayPlayer from './WwcdBumperOverlayPlayer';
import OverallRankingAnimatedView from '../../components/overlay/OverallRankingAnimatedView';
import { OVERALL_RANKING_SOURCE_TYPE } from '../../components/overlay/overallRankingConfig';
import TodaysMatchesView from '../../components/overlay/TodaysMatchesView';
import { TODAYS_MATCHES_SOURCE_TYPE } from '../../components/overlay/todaysMatchesConfig';
import IklanBreaktimeView from '../../components/overlay/IklanBreaktimeView';
import { IKLAN_BREAKTIME_SOURCE_TYPE } from '../../components/overlay/iklanBreaktimeConfig';

function isOffLocalhost() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h !== '127.0.0.1' && h !== 'localhost' && h !== '::1';
}

function sanitizeRemoteAssetUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (isOffLocalhost() && /^https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0)(?::\d+)?\//i.test(s)) {
    return '';
  }
  return s;
}

function standingsToLeaderboard(standings) {
  const rows = Array.isArray(standings?.rows) ? standings.rows : [];
  const matches =
    Array.isArray(standings?.matches) && standings.matches.length > 0 ? standings.matches : null;
  const activeIdx = matches
    ? Math.max(0, Math.min(matches.length - 1, Math.floor(Number(standings?.activeMatchIdx) || 0)))
    : 0;
  const overallSorted = computeStandingsSorted(standings);
  const overallById = new Map(overallSorted.map((r) => [r.id, r]));
  const overallRankById = new Map(overallSorted.map((r, idx) => [r.id, idx + 1]));

  const teams = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r || r.hidden) continue;
    const id = r.id || `row-${i + 1}`;
    const ov = overallById.get(id);
    const teamTag = String(r.teamTag || r.teamName || '').trim().slice(0, 12);
    if (!teamTag && !ov) continue;

    const score = matches ? matches[activeIdx]?.scores?.[id] || {} : r;
    const isEliminated = Boolean(r.disqualified || (matches ? score.eliminated : r.eliminated));
    const pickAliveCount = (val) => {
      if (val === '' || val === null || val === undefined) return null;
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.round(n))) : null;
    };
    const maskCount = (m) =>
      Array.isArray(m) && m.length > 0 ? Math.max(0, Math.min(4, m.slice(0, 4).filter(Boolean).length)) : null;
    const pStats = Array.isArray(score.playerStats) ? score.playerStats : [];
    const statsAlive =
      pStats.length > 0
        ? Math.max(0, Math.min(4, pStats.slice(0, 4).filter((p) => p && p.alive !== false && !p.dead && !p.eliminated).length))
        : null;
    const aliveCount = isEliminated
      ? 0
      : pickAliveCount(score.aliveCount) ??
        maskCount(score.aliveMask) ??
        pickAliveCount(r.aliveCount) ??
        maskCount(r.aliveMask) ??
        statsAlive ??
        4;
    const playerKills = pStats.map((p) => Math.max(0, Number(p?.kills) || 0));
    const playerIgns = pStats.map((p) => String(p?.ign || p?.name || '').trim());

    teams.push({
      id,
      slotNumber: Number(r.slot) || i + 1,
      teamTag: teamTag || `SLOT ${Number(r.slot) || i + 1}`,
      teamLogoPath: r.logoUrl ? sanitizeRemoteAssetUrl(String(r.logoUrl)) : '',
      countryFlag: String(r.countryFlag || '').trim(),
      countryCode: String(r.countryCode || '').trim().toUpperCase(),
      teamKills: Math.max(0, Number(score.kills) || 0),
      overallPoints: ov ? ov.totalPts : Math.max(0, Number(score.kills) || 0),
      overallRank: overallRankById.get(id) ?? 999,
      isEliminated,
      aliveCount,
      aliveMask: [0, 1, 2, 3].map((idx) => idx < aliveCount),
      playerKills,
      playerIgns,
    });
  }

  teams.sort(
    (a, b) =>
      (a.overallRank ?? 999) - (b.overallRank ?? 999) ||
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
  mode = 'fullscreen',
  pinnedWidgetKey = null,
  suppressedWidgetKey = null,
  suppressBanner = false,
  testEvent = null,
  resetSignal = 0,
  onClearPin = null,
  onClearTestEvent = null,
  wwcdBumperEvent = null,
  onClearWwcdBumper = null,
  overallReplaySignal = 0,
  overallInteractiveEdit = false,
  selectedOverallBlock = null,
  onSelectOverallBlock = null,
  onChangeOverallStyle = null,
  todaysMatchesReplaySignal = 0,
  todaysMatchesInteractiveEdit = false,
  onChangeTodaysMatchesStyle = null,
  iklanBreaktimeReplaySignal = 0,
  iklanBreaktimeInteractiveEdit = false,
  onChangeIklanBreaktimeStyle = null,
}) {
  const isStageMode = mode === 'stage';
  const stageHostRef = useRef(null);
  const [viewportScale, setViewportScale] = useState(isStageMode ? 0.5 : 1);

  const bannerRef = useRef(null);
  const top4Ref = useRef(null);
  const top4IntroPlayedRef = useRef(false);
  const widgetsRef = useRef(mergeOverlayWidgets(config?.overlayWidgets));

  const widgets = useMemo(
    () => mergeOverlayWidgets(config?.overlayWidgets),
    [config?.overlayWidgets]
  );
  useEffect(() => {
    widgetsRef.current = widgets;
  }, [widgets]);

  const {
    activeEvent,
    confirmedThroneSlot,
    enqueueEvents,
    finishActiveEvent,
    resetTrackers,
    processSnapshot,
  } = usePmgcBroadcastController({
    widgets,
    surface: isStageMode ? 'stage' : 'obs',
    onLiveActivityPinClear: () => onClearPin?.(),
  });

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

  const wwcdSourceAllowed = useMemo(() => {
    const wwcdSrc = (activeScene?.sources || []).find((s) => s?.type === 'pmgc-wwcd-bumper');
    return !wwcdSrc || wwcdSrc.visible !== false;
  }, [activeScene?.sources]);

  const showOverallAnimated = useMemo(() => {
    const ovSrc = (activeScene?.sources || []).find((s) => s?.type === OVERALL_RANKING_SOURCE_TYPE);
    return Boolean(ovSrc && ovSrc.visible !== false);
  }, [activeScene?.sources]);

  const showTodaysMatches = useMemo(() => {
    const tmSrc = (activeScene?.sources || []).find((s) => s?.type === TODAYS_MATCHES_SOURCE_TYPE);
    return Boolean(tmSrc && tmSrc.visible !== false);
  }, [activeScene?.sources]);

  const showIklanBreaktime = useMemo(() => {
    const ibSrc = (activeScene?.sources || []).find((s) => s?.type === IKLAN_BREAKTIME_SOURCE_TYPE);
    return Boolean(ibSrc && ibSrc.visible !== false);
  }, [activeScene?.sources]);

  const shouldRenderLayer =
    isIngameScene ||
    showOverallAnimated ||
    showTodaysMatches ||
    showIklanBreaktime ||
    Boolean(wwcdBumperEvent && wwcdSourceAllowed);

  const snapshot = useMemo(
    () => standingsToLeaderboard(config?.standings),
    [config?.standings]
  );

  useEffect(() => {
    if (isStageMode) {
      const el = stageHostRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return undefined;
      const updateStageScale = () => {
        const w = el.clientWidth || 960;
        setViewportScale(w / 1920);
      };
      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || el.clientWidth || 960;
        setViewportScale(w / 1920);
      });
      ro.observe(el);
      updateStageScale();
      return () => ro.disconnect();
    }
    const updateScale = () => {
      const vw = window.innerWidth || 1920;
      const vh = window.innerHeight || 1080;
      setViewportScale(vw === 1920 && vh === 1080 ? 1 : Math.min(vw / 1920, vh / 1080));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [isStageMode, shouldRenderLayer]);

  // Trigger tracker reset when parent bumps resetSignal (Stage Reset Trackers button / remote sync)
  useEffect(() => {
    if (resetSignal > 0) {
      resetTrackers(snapshot.matchKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  // Listen for manual OVERLAY_RESET_TRACKERS control signal
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel(OVERLAY_WIDGETS_CHANNEL);
    ch.onmessage = (e) => {
      if (e?.data?.type === 'OVERLAY_RESET_TRACKERS') {
        resetTrackers(snapshot.matchKey);
      }
    };
    return () => ch.close();
  }, [resetTrackers, snapshot.matchKey]);

  // Forward remote Test Trigger clicks from Studio (Cloudflare / Supabase)
  useEffect(() => {
    if (!testEvent || !isIngameScene) return;
    enqueueEvents([testEvent], { bypassEnabledCheck: true });
    onClearTestEvent?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testEvent, isIngameScene]);

  // Delegate PMGC live event derivation, hysteresis, deduplication & arbiter to shared hook
  useEffect(() => {
    if (!isIngameScene || snapshot.leaderboard.length === 0) return;
    processSnapshot({
      matchId: snapshot.matchKey,
      leaderboard: snapshot.leaderboard,
      teamsAlive: snapshot.teamsAlive,
      totalLobbyKills: snapshot.totalLobbyKills,
      nowMs: Date.now(),
      seedBaselineOnColdOpen: true,
      hasPinnedPreview: Boolean(pinnedWidgetKey),
    });
  }, [isIngameScene, snapshot, pinnedWidgetKey, processSnapshot]);

  const pinnedBannerEvent = !isStageMode && pinnedWidgetKey ? WIDGET_SAMPLE_EVENTS[pinnedWidgetKey] || null : null;
  const displayedEvent = suppressBanner ? null : pinnedBannerEvent || activeEvent;
  const isDisplayedStandalone = Boolean(displayedEvent && isStandaloneFlareEvent(displayedEvent, widgets));

  useEffect(() => {
    if (!activeEvent || pinnedBannerEvent) return undefined;
    if (isStandaloneFlareEvent(activeEvent, widgetsRef.current)) {
      return undefined; // Driven by standalone 5-phase GSAP banner + onComplete
    }
    const el = bannerRef.current;
    if (!el) return undefined;
    const wk = EVENT_TYPE_TO_WIDGET_KEY[activeEvent.eventType];
    const wStyle = (wk && widgetsRef.current?.[wk]) || {};
    const tl = animateBroadcastBanner(el, () => {
      finishActiveEvent();
    }, wStyle);
    return () => tl?.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEvent, pinnedBannerEvent, finishActiveEvent]);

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
    return new Map(
      list.map((t, i) => [t.slotNumber, Number.isFinite(t.overallRank) && t.overallRank < 999 ? t.overallRank : i + 1])
    );
  }, [snapshot.leaderboard, top4Teams]);

  const showTop4 =
    isIngameScene &&
    suppressedWidgetKey !== 'top4Endgame' &&
    ((!isStageMode && pinnedWidgetKey === 'top4Endgame') ||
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

  const showStatusPill =
    suppressedWidgetKey !== 'statusPill' &&
    (widgets.statusPill.enabled || (!isStageMode && pinnedWidgetKey === 'statusPill'));

  // Edge-triggered forensic telemetry so we always know whether Top 4 HUD, Status Pill, or a live
  // banner actually APPEARED or was BLOCKED (wrong scene, widget disabled, or editor suppression).
  const prevHudStateRef = useRef({ top4: null, pill: null, suppressedEventUid: null, wrongScene: false });
  useEffect(() => {
    const surface = isStageMode ? 'stage' : 'obs';
    const prev = prevHudStateRef.current;
    if (!isIngameScene && snapshot.totalLobbyKills > 0 && !prev.wrongScene) {
      prev.wrongScene = true;
      recordGlobalForensicEvent({
        category: 'OVERLAY_EVENT',
        action: 'OVERLAY_BLOCKED',
        reasonCode: 'NOT_INGAME_SCENE',
        priority: 'high',
        message: `Overlay PMGC (${surface.toUpperCase()}) tidak dipaparkan kerana scene aktif '${activeScene?.name || activeSceneId}' bukan Ingame Ranking`,
        details: { surface, activeSceneId, activeSceneName: activeScene?.name || '' },
      });
    } else if (isIngameScene) {
      prev.wrongScene = false;
    }

    const top4State = !isIngameScene
      ? 'WRONG_SCENE'
      : snapshot.teamsAlive > 0 && snapshot.teamsAlive <= 4
      ? showTop4
        ? 'SHOWN'
        : suppressedWidgetKey === 'top4Endgame'
        ? 'SUPPRESSED_BY_EDITOR'
        : !widgets.top4Endgame.enabled
        ? 'WIDGET_DISABLED'
        : 'NO_TEAMS'
      : 'INACTIVE';
    if (prev.top4 !== top4State) {
      const was = prev.top4;
      prev.top4 = top4State;
      if (top4State === 'SHOWN') {
        recordGlobalForensicEvent({
          category: 'OVERLAY_EVENT',
          action: 'OVERLAY_SHOWN',
          reasonCode: 'TOP4_HUD_SHOWN',
          priority: 'normal',
          before: was,
          after: `${snapshot.teamsAlive}T`,
          message: `HUD Top 4 Survival % MUNCUL di ${surface.toUpperCase()} (${top4Teams.map((t) => `${t.teamTag}:${top4Probs.get(t.slotNumber) ?? 0}%`).join(', ')})`,
          details: { surface, teamsAlive: snapshot.teamsAlive, teams: top4Teams.map((t) => ({ slot: t.slotNumber, tag: t.teamTag, alive: t.aliveCount, pct: top4Probs.get(t.slotNumber) ?? 0 })) },
        });
      } else if (top4State === 'WIDGET_DISABLED' || top4State === 'SUPPRESSED_BY_EDITOR') {
        recordGlobalForensicEvent({
          category: 'OVERLAY_EVENT',
          action: 'OVERLAY_BLOCKED',
          reasonCode: `TOP4_${top4State}`,
          priority: 'high',
          message: `HUD Top 4 Survival % DITOLAK di ${surface.toUpperCase()} pada ${snapshot.teamsAlive} team (${top4State})`,
          details: { surface, teamsAlive: snapshot.teamsAlive, reason: top4State },
        });
      }
    }

    const pillState = !isIngameScene
      ? 'WRONG_SCENE'
      : showStatusPill
      ? 'SHOWN'
      : suppressedWidgetKey === 'statusPill'
      ? 'SUPPRESSED_BY_EDITOR'
      : 'WIDGET_DISABLED';
    if (prev.pill !== pillState && (pillState === 'SHOWN' || pillState === 'WIDGET_DISABLED')) {
      prev.pill = pillState;
      recordGlobalForensicEvent({
        category: 'OVERLAY_EVENT',
        action: pillState === 'SHOWN' ? 'OVERLAY_SHOWN' : 'OVERLAY_BLOCKED',
        reasonCode: pillState === 'SHOWN' ? 'STATUS_PILL_SHOWN' : 'STATUS_PILL_DISABLED',
        priority: 'low',
        message:
          pillState === 'SHOWN'
            ? `Status Bar Live MUNCUL di ${surface.toUpperCase()} (Alive=${snapshot.playersRemaining}, Teams=${snapshot.teamsAlive})`
            : `Status Bar Live DITOLAK di ${surface.toUpperCase()} (widget dimatikan)`,
        details: { surface, playersRemaining: snapshot.playersRemaining, teamsAlive: snapshot.teamsAlive },
      });
    }

    if (suppressBanner && activeEvent && prev.suppressedEventUid !== activeEvent._uid) {
      prev.suppressedEventUid = activeEvent._uid;
      recordGlobalForensicEvent({
        category: 'OVERLAY_EVENT',
        action: 'OVERLAY_BLOCKED',
        reasonCode: 'SUPPRESSED_BY_EDITOR',
        priority: 'normal',
        slot: activeEvent.slotNumber ?? null,
        teamName: activeEvent.teamTag || '',
        message: `Banner live ${activeEvent.eventType} disembunyikan di STAGE kerana editor/preview sedang dipilih`,
        details: { surface, eventType: activeEvent.eventType, suppressedWidgetKey },
      });
    }
  }, [
    isStageMode,
    isIngameScene,
    activeScene?.name,
    activeSceneId,
    showTop4,
    showStatusPill,
    suppressBanner,
    suppressedWidgetKey,
    activeEvent,
    snapshot.teamsAlive,
    snapshot.playersRemaining,
    snapshot.totalLobbyKills,
    widgets.top4Endgame.enabled,
    top4Teams,
    top4Probs,
  ]);

  const wwcdMatchedRow = useMemo(() => {
    if (!wwcdBumperEvent) return null;
    const rows = Array.isArray(config?.standings?.rows) ? config.standings.rows : [];
    const evTag = String(wwcdBumperEvent.tag || '').trim().toUpperCase();
    return (
      rows.find((r) => wwcdBumperEvent.teamId && String(r?.id) === String(wwcdBumperEvent.teamId)) ||
      rows.find((r) => Number(r?.slot) === Number(wwcdBumperEvent.slot)) ||
      (evTag ? rows.find((r) => String(r?.teamTag || '').trim().toUpperCase() === evTag) : null) ||
      null
    );
  }, [wwcdBumperEvent, config?.standings?.rows]);

  const wwcdTeamLogoUrl = useMemo(
    () => sanitizeRemoteAssetUrl(wwcdMatchedRow?.logoUrl || wwcdBumperEvent?.logoUrl || ''),
    [wwcdMatchedRow, wwcdBumperEvent]
  );

  const wwcdPlayerPhotos = useMemo(() => {
    const raw = Array.isArray(wwcdMatchedRow?.playerPhotos) ? wwcdMatchedRow.playerPhotos : [];
    return raw
      .map((p) => (p && p.url ? { ...p, url: sanitizeRemoteAssetUrl(p.url) } : null))
      .filter((p) => p && p.url);
  }, [wwcdMatchedRow]);

  if (!shouldRenderLayer) return null;
  const showCrown = false; // Replaced by UNSTOPPABLE banner via activeEvent / pinnedWidgetKey
  const crownedTeam =
    snapshot.leaderboard.find((t) => t.slotNumber === confirmedThroneSlot) ||
    snapshot.leaderboard[0] ||
    null;

  return (
    <div
      ref={isStageMode ? stageHostRef : undefined}
      className={
        isStageMode
          ? 'pointer-events-none absolute inset-0 overflow-hidden select-none z-[15]'
          : 'fixed inset-0 flex items-center justify-center overflow-hidden select-none pointer-events-none z-20'
      }
    >
      <div
        className={
          isStageMode
            ? 'relative w-[1920px] h-[1080px] origin-top-left overflow-hidden'
            : 'relative w-[1920px] h-[1080px] shrink-0 overflow-hidden'
        }
        style={{
          transform: viewportScale === 1 ? 'none' : `scale(${viewportScale})`,
          transformOrigin: isStageMode ? 'top left' : 'center center',
        }}
      >
        {isIngameScene && showStatusPill && (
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

        {isIngameScene && showCrown && crownedTeam && (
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

        {isIngameScene && displayedEvent && (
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
              staticGuide={isDisplayedStandalone && Boolean(pinnedBannerEvent)}
              replayKey={displayedEvent?._uid || 0}
              onComplete={
                isDisplayedStandalone && !pinnedBannerEvent
                  ? finishActiveEvent
                  : null
              }
            />
          </div>
        )}

        {isIngameScene && showTop4 && (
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

        {showIklanBreaktime && (
          <div className="absolute inset-0 z-20 pointer-events-none">
            <IklanBreaktimeView
              config={config}
              sourceConfig={config?.iklanBreaktimeSource}
              replaySignal={iklanBreaktimeReplaySignal}
              isStageMode={isStageMode}
              interactiveEdit={isStageMode && iklanBreaktimeInteractiveEdit}
              onChangeStyle={onChangeIklanBreaktimeStyle}
            />
          </div>
        )}

        {showTodaysMatches && (
          <div className="absolute inset-0 z-20 pointer-events-none">
            <TodaysMatchesView
              config={config}
              sourceConfig={config?.todaysMatchesSource}
              replaySignal={todaysMatchesReplaySignal}
              isStageMode={isStageMode}
              interactiveEdit={isStageMode && todaysMatchesInteractiveEdit}
              onChangeStyle={onChangeTodaysMatchesStyle}
            />
          </div>
        )}

        {showOverallAnimated && (
          <div className="absolute inset-0 z-20 pointer-events-none">
            <OverallRankingAnimatedView
              config={config}
              sourceConfig={config?.overallRankingSource}
              replaySignal={overallReplaySignal}
              isStageMode={isStageMode}
              interactiveEdit={isStageMode && overallInteractiveEdit}
              selectedBlock={selectedOverallBlock}
              onSelectBlock={onSelectOverallBlock}
              onChangeOverallStyle={onChangeOverallStyle}
            />
          </div>
        )}

        {wwcdBumperEvent && wwcdSourceAllowed && (
          <WwcdBumperOverlayPlayer
            event={wwcdBumperEvent}
            bumperConfig={widgets.wwcdBumper}
            teamLogoUrl={wwcdTeamLogoUrl}
            playerPhotos={wwcdPlayerPhotos}
            onComplete={onClearWwcdBumper}
          />
        )}
      </div>
    </div>
  );
}
