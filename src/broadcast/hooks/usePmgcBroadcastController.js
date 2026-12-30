import { useCallback, useEffect, useRef, useState } from 'react';
import {
  findFirstBloodActor,
  findMatchElimLeader,
  stepThroneHysteresis,
  stepUnstoppableHysteresis,
} from '../components/overlayBroadcastMath';
import {
  claimBanner,
  releaseBanner,
  setPmgcWaiting,
} from '../components/overlayQueueArbiter';
import { EVENT_TYPE_TO_WIDGET_KEY } from '../components/overlayWidgetsConfig';
import { recordGlobalForensicEvent } from '../../components/overlay/liveForensicRecorder';

// Priority order: WWCD (1) > THRONE_OVERTAKE (2) > FIRST_BLOOD (3) = UNSTOPPABLE (3) > MOST_KILL (4) > SQUAD_WIPE (5)
export const PMGC_EVENT_PRIORITY = {
  WWCD: 1,
  THRONE_OVERTAKE: 2,
  FIRST_BLOOD: 3,
  UNSTOPPABLE: 3,
  MOST_KILL: 4,
  KILL_LEADER: 4,
  SQUAD_WIPE: 5,
  HOT_STREAK: 6,
};

const MOST_ELIMS_COOLDOWN_MS = 60_000;
const THRONE_OVERTAKE_COOLDOWN_MS = 45_000;
const MAX_SEEN_IDS = 300;
const INTER_BANNER_GAP_MS = 500;

function createEmptyTracker(matchId = '') {
  return {
    matchId,
    prevLobbyKills: 0,
    prevTeamsAlive: null,
    hasSeenAbove15: false,
    pendingUnstoppableTicks: 0,
    pendingUnstoppableSinceMs: 0,
    hasTriggeredUnstoppable: false,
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
    initialized: false,
  };
}

/**
 * Shared PMGC broadcast tracker & priority-queue controller used by BOTH
 * `ObsOverlayCanvas.jsx` (local WS) and `RemotePmgcOverlayLayer.jsx` (remote CF/Supabase)
 * so event deduplication, hysteresis, cooldowns, arbiter locking, and manual resets
 * behave identically across local and remote OBS setups.
 */
export function usePmgcBroadcastController({
  widgets,
  surface = 'obs',
  onLiveActivityPinClear = null,
}) {
  const [activeEvent, setActiveEvent] = useState(null);
  const [confirmedThroneSlot, setConfirmedThroneSlot] = useState(null);

  const trackersRef = useRef(createEmptyTracker(''));
  const hasColdSeededRef = useRef(false);
  const seenEventIdsRef = useRef(new Set());
  const eventQueueRef = useRef([]);
  const eventBusyRef = useRef(false);
  const cooldownTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const hysteresisTimerRef = useRef(null);
  const latestSnapshotRef = useRef(null);
  const processSnapshotRef = useRef(null);
  const forensicThrottleRef = useRef(new Map());
  const widgetsRef = useRef(widgets);
  const onPinClearRef = useRef(onLiveActivityPinClear);
  const pumpRef = useRef(null);

  const logOverlayForensic = useCallback(
    (opts, throttleKey = '', throttleMs = 2500) => {
      if (throttleKey) {
        const now = Date.now();
        const prev = forensicThrottleRef.current.get(throttleKey) || 0;
        if (now - prev < throttleMs) return;
        forensicThrottleRef.current.set(throttleKey, now);
      }
      recordGlobalForensicEvent({
        category: 'OVERLAY_EVENT',
        ...opts,
        details: { surface, ...(opts?.details || {}) },
      });
    },
    [surface]
  );

  useEffect(() => {
    widgetsRef.current = widgets;
  }, [widgets]);

  useEffect(() => {
    onPinClearRef.current = onLiveActivityPinClear;
  }, [onLiveActivityPinClear]);

  const pumpEventQueue = useCallback(() => {
    setPmgcWaiting(eventQueueRef.current.length > 0);
    if (eventBusyRef.current || eventQueueRef.current.length === 0) return;

    const nowWall = Date.now();
    if (!claimBanner('PMGC', nowWall)) {
      const topWaiting = eventQueueRef.current[0];
      logOverlayForensic(
        {
          action: 'OVERLAY_BLOCKED',
          reasonCode: 'ARBITER_BUSY_WAITING',
          priority: 'normal',
          slot: topWaiting?.slotNumber ?? null,
          teamName: topWaiting?.teamTag || '',
          message: `Banner ${topWaiting?.eventType || 'PMGC'} (${surface}) menunggu giliran arbiter (banner lain sedang aktif)`,
          details: { eventType: topWaiting?.eventType || null, queueLength: eventQueueRef.current.length },
        },
        `arbiter:${topWaiting?.eventType || 'pmgc'}`,
        2000
      );
      if (!retryTimerRef.current) {
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          pumpRef.current?.();
        }, 180);
      }
      return;
    }

    eventQueueRef.current.sort((a, b) => (a._priority ?? 99) - (b._priority ?? 99));
    const next = eventQueueRef.current.shift();
    setPmgcWaiting(eventQueueRef.current.length > 0);
    if (!next) {
      releaseBanner('PMGC', nowWall, 0);
      return;
    }
    eventBusyRef.current = true;
    setActiveEvent(next);
    logOverlayForensic({
      action: 'OVERLAY_SHOWN',
      reasonCode: `SHOWN_${next.eventType}`,
      priority: 'normal',
      slot: next.slotNumber ?? null,
      teamName: next.teamTag || '',
      after: next.killCount ?? null,
      message: `Overlay ${next.eventType} MUNCUL di ${surface.toUpperCase()}: ${next.label || next.teamTag || '-'}`,
      details: {
        eventType: next.eventType,
        label: next.label || '',
        killCount: next.killCount ?? null,
        playerIgn: next.playerIgn || '',
        remainingQueue: eventQueueRef.current.length,
      },
    });
  }, [logOverlayForensic, surface]);

  useEffect(() => {
    pumpRef.current = pumpEventQueue;
  }, [pumpEventQueue]);

  const finishActiveEvent = useCallback(() => {
    setActiveEvent(null);
    releaseBanner('PMGC', Date.now(), INTER_BANNER_GAP_MS);
    if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = setTimeout(() => {
      cooldownTimerRef.current = null;
      eventBusyRef.current = false;
      pumpEventQueue();
    }, INTER_BANNER_GAP_MS);
  }, [pumpEventQueue]);

  const enqueueEvents = useCallback(
    (incomingEvents, { bypassEnabledCheck = false } = {}) => {
      if (!Array.isArray(incomingEvents) || incomingEvents.length === 0) return;
      const wNow = widgetsRef.current;
      for (const ev of incomingEvents) {
        if (!ev || !ev.eventType) continue;
        const wk = EVENT_TYPE_TO_WIDGET_KEY[ev.eventType];
        if (!bypassEnabledCheck && wk && wNow?.[wk]?.enabled === false) {
          logOverlayForensic(
            {
              action: 'OVERLAY_BLOCKED',
              reasonCode: 'WIDGET_DISABLED',
              priority: 'high',
              slot: ev.slotNumber ?? null,
              teamName: ev.teamTag || '',
              message: `Overlay ${ev.eventType} DITOLAK di ${surface.toUpperCase()} kerana widget '${wk}' dimatikan (enabled=false)`,
              details: { eventType: ev.eventType, widgetKey: wk, label: ev.label || '' },
            },
            `disabled:${ev.eventType}`,
            4000
          );
          continue;
        }

        const eventKey = `${ev.eventType}:${ev.slotNumber ?? ''}:${ev.rowIndex ?? ''}:${ev.label ?? ''}`;
        const repeatable =
          bypassEnabledCheck ||
          ev.eventType === 'KILL_LEADER' ||
          ev.eventType === 'MOST_KILL' ||
          ev.eventType === 'THRONE_OVERTAKE';

        if (!repeatable && seenEventIdsRef.current.has(eventKey)) {
          logOverlayForensic(
            {
              action: 'OVERLAY_BLOCKED',
              reasonCode: 'ALREADY_FIRED_ONCE',
              priority: 'low',
              slot: ev.slotNumber ?? null,
              teamName: ev.teamTag || '',
              message: `Overlay ${ev.eventType} disekat (sudah pernah keluar dalam match ini: ${eventKey})`,
              details: { eventType: ev.eventType, eventKey },
            },
            `seen:${eventKey}`,
            8000
          );
          continue;
        }
        if (!repeatable) {
          seenEventIdsRef.current.add(eventKey);
          if (seenEventIdsRef.current.size > MAX_SEEN_IDS) {
            const first = seenEventIdsRef.current.values().next().value;
            seenEventIdsRef.current.delete(first);
          }
        }
        const priority = PMGC_EVENT_PRIORITY[ev.eventType] ?? 9;
        eventQueueRef.current.push({
          ...ev,
          _priority: priority,
          _uid: `${eventKey}:${Date.now()}:${Math.random()}`,
        });
      }
      pumpEventQueue();
    },
    [pumpEventQueue]
  );

  const resetTrackers = useCallback((nextMatchId = '') => {
    trackersRef.current = createEmptyTracker(nextMatchId);
    seenEventIdsRef.current.clear();
    eventQueueRef.current = [];
    if (hysteresisTimerRef.current) {
      clearTimeout(hysteresisTimerRef.current);
      hysteresisTimerRef.current = null;
    }
    setPmgcWaiting(false);
    setConfirmedThroneSlot(null);
  }, []);

  const processSnapshot = useCallback(
    ({
      matchId = '',
      leaderboard = [],
      teamsAlive = 0,
      totalLobbyKills = 0,
      nowMs = Date.now(),
      rawEvents = null,
      seedBaselineOnColdOpen = false,
      hasPinnedPreview = false,
    }) => {
      const tr = trackersRef.current;

      // Reset trackers on match change or full score wipe
      if (
        (matchId && tr.matchId && matchId !== tr.matchId) ||
        (totalLobbyKills === 0 && tr.prevLobbyKills > 0)
      ) {
        const resetReason = matchId && tr.matchId && matchId !== tr.matchId ? 'MATCH_SWITCH' : 'SCORE_WIPED_TO_ZERO';
        logOverlayForensic({
          action: 'OVERLAY_SELF_CORRECT',
          reasonCode: 'TRACKER_AUTO_RESET',
          priority: 'normal',
          before: tr.matchId || `${tr.prevLobbyKills}K`,
          after: matchId || '0K',
          message: `Tracker overlay ${surface.toUpperCase()} reset automatik (${resetReason})`,
          details: { resetReason, prevMatchId: tr.matchId, nextMatchId: matchId, prevLobbyKills: tr.prevLobbyKills },
        });
        resetTrackers(matchId);
      } else if (matchId && !tr.matchId) {
        tr.matchId = matchId;
      }

      const activeTr = trackersRef.current;

      // Cold-open baseline seeding ONLY once on initial mount (prevents stale banners on OBS refresh,
      // while ensuring Match 2 -> Match 3 switch or manual Reset Trackers NEVER swallows First Blood).
      if (seedBaselineOnColdOpen && !hasColdSeededRef.current && !activeTr.initialized) {
        hasColdSeededRef.current = true;
        activeTr.initialized = true;
        activeTr.prevLobbyKills = totalLobbyKills;
        activeTr.prevTeamsAlive = teamsAlive;
        activeTr.hasSeenAbove15 = teamsAlive > 15;
        activeTr.firstBloodFired = totalLobbyKills > 0;
        activeTr.currentThroneSlot = leaderboard[0]?.slotNumber ?? null;
        activeTr.currentThroneTag = leaderboard[0]?.teamTag || '';
        setConfirmedThroneSlot(activeTr.currentThroneSlot);
        logOverlayForensic({
          action: 'OVERLAY_SELF_CORRECT',
          reasonCode: 'COLD_OPEN_SEEDED',
          priority: 'low',
          message: `Baseline overlay ${surface.toUpperCase()} disemai (teams=${teamsAlive}, kills=${totalLobbyKills}, firstBloodArmed=${totalLobbyKills === 0}, unstoppableArmed=${teamsAlive > 15})`,
          details: { teamsAlive, totalLobbyKills, firstBloodFired: activeTr.firstBloodFired, hasSeenAbove15: activeTr.hasSeenAbove15 },
        });
        return;
      }
      hasColdSeededRef.current = true;
      activeTr.initialized = true;

      const hasSquadWipeEvent =
        Array.isArray(rawEvents) && rawEvents.some((ev) => ev?.eventType === 'SQUAD_WIPE');
      const hasKillProgress = totalLobbyKills > activeTr.prevLobbyKills;
      const hasElimProgress =
        activeTr.prevTeamsAlive !== null && teamsAlive > 0 && teamsAlive < activeTr.prevTeamsAlive;

      if (hasPinnedPreview && (hasKillProgress || hasElimProgress || hasSquadWipeEvent)) {
        logOverlayForensic({
          action: 'OVERLAY_SELF_CORRECT',
          reasonCode: 'AUTO_UNPIN_ON_LIVE',
          priority: 'normal',
          message: `Preview dipin dinyahpin secara automatik di ${surface.toUpperCase()} kerana aktiviti match live dikesan`,
          details: { hasKillProgress, hasElimProgress, hasSquadWipeEvent },
        });
        onPinClearRef.current?.();
      }

      if (teamsAlive > 0) {
        activeTr.prevTeamsAlive = teamsAlive;
      }

      const derivedEvents = [];

      // 1) First Blood (0 -> >= 1 total lobby kills, once per match)
      if (!activeTr.firstBloodFired && activeTr.prevLobbyKills === 0 && totalLobbyKills >= 1) {
        const actor = findFirstBloodActor(leaderboard);
        activeTr.firstBloodFired = true;
        derivedEvents.push({
          eventType: 'FIRST_BLOOD',
          slotNumber: actor?.slotNumber ?? 0,
          killCount: 1,
          teamTag: actor?.teamTag || '',
          teamLogoPath: actor?.teamLogoPath || '',
          label:
            actor?.ign && actor.ign !== actor.teamTag
              ? `${actor.teamTag} · ${actor.ign}`
              : actor?.teamTag || 'FIRST ELIM',
        });
      }
      activeTr.prevLobbyKills = totalLobbyKills;

      // 1b) UNSTOPPABLE (multi-tick + 1500ms time hysteresis when dropping >15 -> <=15)
      const prevPendingUnstop = activeTr.pendingUnstoppableTicks || 0;
      const unstopRes = stepUnstoppableHysteresis(activeTr, teamsAlive, leaderboard, nowMs);
      if (unstopRes.fired && unstopRes.event) {
        derivedEvents.push(unstopRes.event);
      } else if (prevPendingUnstop > 0 && teamsAlive > 15 && !activeTr.hasTriggeredUnstoppable) {
        logOverlayForensic({
          action: 'OVERLAY_SELF_CORRECT',
          reasonCode: 'UNSTOPPABLE_HYSTERESIS_CANCELLED',
          priority: 'normal',
          before: prevPendingUnstop,
          after: teamsAlive,
          message: `UNSTOPPABLE dibatalkan sendiri di ${surface.toUpperCase()} — teamsAlive naik semula ke ${teamsAlive} (>15) sebelum 1.5s`,
          details: { teamsAlive, prevPendingTicks: prevPendingUnstop },
        });
      } else if (!activeTr.hasTriggeredUnstoppable && activeTr.hasSeenAbove15 && teamsAlive > 0 && teamsAlive <= 15) {
        const elapsed = Math.max(0, nowMs - (activeTr.pendingUnstoppableSinceMs || nowMs));
        const reason =
          activeTr.pendingUnstoppableTicks >= 2 && elapsed >= 1500
            ? 'UNSTOPPABLE_NO_KILLER_DATA'
            : 'UNSTOPPABLE_HYSTERESIS_PENDING';
        logOverlayForensic(
          {
            action: 'OVERLAY_BLOCKED',
            reasonCode: reason,
            priority: reason === 'UNSTOPPABLE_NO_KILLER_DATA' ? 'high' : 'low',
            message:
              reason === 'UNSTOPPABLE_NO_KILLER_DATA'
                ? `UNSTOPPABLE ditahan di ${surface.toUpperCase()} pada ${teamsAlive} team kerana tiada pasukan mempunyai >= 1 kill`
                : `UNSTOPPABLE menunggu pengesahan histeresis di ${surface.toUpperCase()} (teams=${teamsAlive}, tick=${activeTr.pendingUnstoppableTicks}/2, ${elapsed}ms/1500ms)`,
            details: { teamsAlive, ticks: activeTr.pendingUnstoppableTicks, elapsedMs: elapsed, totalLobbyKills },
          },
          `unstop:${reason}`,
          2000
        );
      }

      // 2) Match Elimination Leader (MOST_ELIMS: >= 4 kills, overtake OR +2 self-extend, 60s cooldown)
      const leader = findMatchElimLeader(leaderboard);
      if (leader && leader.kills >= 4) {
        const isNewLeader = leader.key !== activeTr.currentMvpKey && leader.kills > activeTr.currentMvpKills;
        const isSelfExtend = leader.key === activeTr.currentMvpKey && leader.kills >= activeTr.currentMvpKills + 2;
        if (isNewLeader || isSelfExtend) {
          const cdElapsed = nowMs - activeTr.lastMvpAtMs;
          if (cdElapsed >= MOST_ELIMS_COOLDOWN_MS) {
            activeTr.currentMvpKey = leader.key;
            activeTr.currentMvpKills = leader.kills;
            activeTr.lastMvpAtMs = nowMs;
            derivedEvents.push({
              eventType: 'MOST_KILL',
              slotNumber: leader.slotNumber,
              killCount: leader.kills,
              playerIgn: leader.ign,
              teamTag: leader.teamTag,
              teamLogoPath: leader.teamLogoPath,
              label: `${leader.ign} · ${leader.teamTag} · ${leader.kills} ELIMS`,
            });
          } else {
            logOverlayForensic(
              {
                action: 'OVERLAY_BLOCKED',
                reasonCode: 'MOST_KILL_COOLDOWN_BLOCKED',
                priority: 'low',
                slot: leader.slotNumber,
                teamName: leader.teamTag,
                before: activeTr.currentMvpKills,
                after: leader.kills,
                message: `Kad Most Kill (${leader.ign} ${leader.kills}K) ditahan cooldown 60s (baki ${Math.ceil((MOST_ELIMS_COOLDOWN_MS - cdElapsed) / 1000)}s)`,
                details: { ign: leader.ign, kills: leader.kills, remainingCooldownMs: MOST_ELIMS_COOLDOWN_MS - cdElapsed },
              },
              `mvp_cd:${leader.key}:${leader.kills}`,
              5000
            );
          }
        }
      }

      // 3) Time + tick gated Throne Switch / Overtake (Top 6, 45s cooldown)
      if (leaderboard.length > 0) {
        const topTeam = leaderboard[0];
        const secondTeam = leaderboard[1] || null;
        const prevPendingThrone = activeTr.pendingThroneSlot;
        const res = stepThroneHysteresis(activeTr, topTeam, secondTeam, nowMs);
        if (res.initial || res.switched) {
          setConfirmedThroneSlot(res.confirmedSlot);
        }
        if (prevPendingThrone !== null && activeTr.pendingThroneSlot === null && !res.switched) {
          logOverlayForensic({
            action: 'OVERLAY_SELF_CORRECT',
            reasonCode: 'THRONE_HYSTERESIS_CANCELLED',
            priority: 'low',
            slot: prevPendingThrone,
            message: `Tukar takhta #1 (Slot #${prevPendingThrone}) dibatalkan sendiri sebelum 2.5s — elak kelipan OCR`,
            details: { cancelledSlot: prevPendingThrone, confirmedSlot: res.confirmedSlot },
          });
        } else if (activeTr.pendingThroneSlot !== null && teamsAlive > 0 && teamsAlive <= 6) {
          const elapsed = Math.max(0, nowMs - (activeTr.pendingThroneSinceMs || nowMs));
          logOverlayForensic(
            {
              action: 'OVERLAY_BLOCKED',
              reasonCode: 'THRONE_HYSTERESIS_PENDING',
              priority: 'low',
              slot: activeTr.pendingThroneSlot,
              teamName: topTeam.teamTag || '',
              message: `Throne Overtake (Slot #${activeTr.pendingThroneSlot}) menunggu pengesahan histeresis (${activeTr.pendingThroneTicks}/2 tick, ${elapsed}ms/2500ms)`,
              details: { pendingSlot: activeTr.pendingThroneSlot, ticks: activeTr.pendingThroneTicks, elapsedMs: elapsed },
            },
            `throne_pend:${activeTr.pendingThroneSlot}`,
            2500
          );
        }
        if (res.switched && teamsAlive > 0 && teamsAlive <= 6) {
          const cdElapsed = nowMs - activeTr.lastThroneAtMs;
          if (cdElapsed >= THRONE_OVERTAKE_COOLDOWN_MS) {
            activeTr.lastThroneAtMs = nowMs;
            derivedEvents.push({
              eventType: 'THRONE_OVERTAKE',
              slotNumber: topTeam.slotNumber,
              teamTag: topTeam.teamTag || `SLOT ${topTeam.slotNumber}`,
              teamLogoPath: topTeam.teamLogoPath || '',
              label: `${res.newTag} OVERTAKES ${res.oldTag} (+${res.gapPts} PTS)`,
            });
          } else {
            logOverlayForensic(
              {
                action: 'OVERLAY_BLOCKED',
                reasonCode: 'THRONE_COOLDOWN_BLOCKED',
                priority: 'low',
                slot: topTeam.slotNumber,
                teamName: res.newTag,
                message: `Banner Throne Overtake (${res.newTag} > ${res.oldTag}) ditahan cooldown 45s (baki ${Math.ceil((THRONE_OVERTAKE_COOLDOWN_MS - cdElapsed) / 1000)}s)`,
                details: { newTag: res.newTag, oldTag: res.oldTag, gapPts: res.gapPts, remainingCooldownMs: THRONE_OVERTAKE_COOLDOWN_MS - cdElapsed },
              },
              `throne_cd:${topTeam.slotNumber}`,
              5000
            );
          }
        }
      }

      const toEnqueue = [...(Array.isArray(rawEvents) ? rawEvents : []), ...derivedEvents];
      if (toEnqueue.length > 0) enqueueEvents(toEnqueue);

      // Schedule a 1-shot follow-up evaluation if UNSTOPPABLE (1.5s) or THRONE_OVERTAKE (2.5s)
      // is pending its time-hysteresis gate, so single-update standings snapshots never miss firing.
      latestSnapshotRef.current = {
        matchId,
        leaderboard,
        teamsAlive,
        totalLobbyKills,
        seedBaselineOnColdOpen: false,
        hasPinnedPreview,
      };
      if (hysteresisTimerRef.current) {
        clearTimeout(hysteresisTimerRef.current);
        hysteresisTimerRef.current = null;
      }
      const trAfter = trackersRef.current;
      let nextDueMs = Infinity;
      if (!trAfter.hasTriggeredUnstoppable && trAfter.pendingUnstoppableTicks >= 1 && trAfter.pendingUnstoppableSinceMs > 0) {
        const rem = Math.max(80, 1550 - (nowMs - trAfter.pendingUnstoppableSinceMs));
        nextDueMs = Math.min(nextDueMs, rem);
      }
      if (trAfter.pendingThroneSlot !== null && trAfter.pendingThroneTicks >= 1 && trAfter.pendingThroneSinceMs > 0) {
        const rem = Math.max(80, 2550 - (nowMs - trAfter.pendingThroneSinceMs));
        nextDueMs = Math.min(nextDueMs, rem);
      }
      if (Number.isFinite(nextDueMs) && nextDueMs <= 5000) {
        hysteresisTimerRef.current = setTimeout(() => {
          hysteresisTimerRef.current = null;
          const snap = latestSnapshotRef.current;
          if (snap) {
            processSnapshotRef.current?.({ ...snap, nowMs: Date.now() });
          }
        }, nextDueMs);
      }
    },
    [enqueueEvents, logOverlayForensic, resetTrackers, surface]
  );

  useEffect(() => {
    processSnapshotRef.current = processSnapshot;
  }, [processSnapshot]);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      if (hysteresisTimerRef.current) clearTimeout(hysteresisTimerRef.current);
      releaseBanner('PMGC', Date.now(), 0);
      setPmgcWaiting(false);
    };
  }, []);

  return {
    activeEvent,
    confirmedThroneSlot,
    enqueueEvents,
    finishActiveEvent,
    resetTrackers,
    processSnapshot,
  };
}
