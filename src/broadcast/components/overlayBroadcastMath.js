/**
 * Pure broadcast math helpers for ObsOverlayCanvas (PMGC-grade overlays).
 * - Largest Remainder Top 4 WWCD / Survival Probability % (strictly sums to 100%).
 * - Live Overall Points calculation.
 * - Single-player Match Elimination Leader extraction.
 */

export function computeTop4SurvivalProbs(teams = []) {
  const list = Array.isArray(teams) ? teams.slice(0, 4) : [];
  if (list.length === 0) return new Map();

  const weights = list.map((t) => {
    const alive = Math.max(0, Number(t?.aliveCount ?? 0));
    const eliminated = Boolean(t?.isEliminated || alive === 0);
    if (eliminated) return 0;
    const kills = Math.max(0, Number(t?.teamKills ?? 0));
    return Math.pow(alive, 1.45) + 0.06 * kills;
  });

  const sumW = weights.reduce((acc, w) => acc + w, 0);
  const out = new Map();
  if (sumW <= 0) {
    for (const t of list) out.set(t.slotNumber, 0);
    return out;
  }

  // Largest Remainder rounding so alive teams sum strictly to 100%
  const raw = weights.map((w) => (w / sumW) * 100);
  const floored = raw.map((r) => Math.floor(r));
  let remainder = 100 - floored.reduce((acc, v) => acc + v, 0);
  const order = raw
    .map((r, idx) => ({ idx, frac: r - floored[idx], weight: weights[idx] }))
    .filter((item) => item.weight > 0)
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.idx - b.idx);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floored[order[i].idx] += 1;
    remainder -= 1;
  }

  list.forEach((t, idx) => {
    out.set(t.slotNumber, floored[idx]);
  });
  return out;
}

export function computeLiveOverallPts(team) {
  if (!team) return 0;
  if (team.priorOverallPoints != null && team.placementPoints != null) {
    return (
      Number(team.priorOverallPoints || 0) +
      Number(team.teamKills || 0) +
      Number(team.placementPoints || 0)
    );
  }
  return Number(team.overallPoints ?? 0);
}

/**
 * Returns the highest single-player kill entry across the lobby if available,
 * or null if no player has >= 1 kill.
 */
export function findMatchElimLeader(leaderboard = []) {
  let best = null;
  for (const team of leaderboard || []) {
    const pk = Array.isArray(team?.playerKills) ? team.playerKills : [];
    const igns = Array.isArray(team?.playerIgns) ? team.playerIgns : [];
    for (let i = 0; i < pk.length; i += 1) {
      const k = Math.max(0, Number(pk[i]) || 0);
      if (k < 1) continue;
      if (!best || k > best.kills) {
        const ign = String(igns[i] || '').trim() || team.teamTag || `SLOT ${team.slotNumber}`;
        best = {
          key: `${team.slotNumber}:${i}`,
          slotNumber: team.slotNumber,
          teamTag: team.teamTag || `SLOT ${team.slotNumber}`,
          teamLogoPath: team.teamLogoPath || '',
          ign,
          kills: k,
        };
      }
    }
  }
  return best;
}

/**
 * Finds the first killer candidate when lobby kills jump from 0 -> >= 1.
 */
export function findFirstBloodActor(leaderboard = []) {
  const best = findMatchElimLeader(leaderboard);
  if (best) return best;
  const team = (leaderboard || []).find((t) => (Number(t?.teamKills) || 0) >= 1);
  if (!team) return null;
  return {
    key: `${team.slotNumber}:team`,
    slotNumber: team.slotNumber,
    teamTag: team.teamTag || `SLOT ${team.slotNumber}`,
    teamLogoPath: team.teamLogoPath || '',
    ign: team.teamTag || team.teamName || `SLOT ${team.slotNumber}`,
    kills: Number(team.teamKills) || 1,
  };
}

/**
 * Finds the team with the highest total team kills (> 0) for the UNSTOPPABLE trigger.
 * Returns null if no team has >= 1 kill.
 * Tie-breaker: alive teams first -> higher aliveCount -> earlier slotNumber.
 */
export function findTopKillTeam(leaderboard = []) {
  let best = null;
  for (const team of leaderboard || []) {
    const kills = Math.max(0, Number(team?.teamKills) || 0);
    if (kills <= 0) continue;
    const alive = Math.max(0, Number(team?.aliveCount) || 0);
    const isAlive = !team?.isEliminated && alive > 0;
    if (!best) {
      best = { team, kills, isAlive, alive, slot: Number(team?.slotNumber) || 999 };
      continue;
    }
    const slot = Number(team?.slotNumber) || 999;
    const beats =
      kills > best.kills ||
      (kills === best.kills && isAlive && !best.isAlive) ||
      (kills === best.kills && isAlive === best.isAlive && alive > best.alive) ||
      (kills === best.kills && isAlive === best.isAlive && alive === best.alive && slot < best.slot);
    if (beats) {
      best = { team, kills, isAlive, alive, slot };
    }
  }
  if (!best) return null;
  const t = best.team;
  return {
    slotNumber: Number(t.slotNumber) || 0,
    teamTag: t.teamTag || `SLOT ${t.slotNumber}`,
    teamLogoPath: t.teamLogoPath || '',
    teamKills: best.kills,
    aliveCount: best.alive,
    isEliminated: !best.isAlive,
  };
}

/**
 * Multi-tick + time gated hysteresis for the UNSTOPPABLE (15-team) trigger.
 * Prevents 1-frame OCR dips (e.g. 16 -> 15 -> 16) from prematurely locking `hasTriggeredUnstoppable`.
 * Requires `hasSeenAbove15 === true` AND `teamsAlive > 0 && teamsAlive <= 15` to hold for BOTH
 * >= minTicks consecutive ticks AND >= minElapsedMs (defaults: 2 ticks AND 1500ms).
 */
export function stepUnstoppableHysteresis(
  tracker,
  teamsAlive,
  leaderboard,
  nowMs,
  { minTicks = 2, minElapsedMs = 1500 } = {}
) {
  if (!tracker || tracker.hasTriggeredUnstoppable) return { fired: false, event: null };
  const alive = Number(teamsAlive);
  if (!Number.isFinite(alive) || alive <= 0) return { fired: false, event: null };

  if (alive > 15) {
    tracker.hasSeenAbove15 = true;
    tracker.pendingUnstoppableTicks = 0;
    tracker.pendingUnstoppableSinceMs = 0;
    return { fired: false, event: null };
  }

  // Late-join safety: only fire after we genuinely saw > 15 teams in this match
  if (!tracker.hasSeenAbove15) {
    return { fired: false, event: null };
  }

  if ((tracker.pendingUnstoppableTicks || 0) >= 1) {
    tracker.pendingUnstoppableTicks += 1;
  } else {
    tracker.pendingUnstoppableTicks = 1;
    tracker.pendingUnstoppableSinceMs = nowMs;
  }

  const elapsedMs = Math.max(0, nowMs - (tracker.pendingUnstoppableSinceMs || nowMs));
  if (tracker.pendingUnstoppableTicks >= minTicks && elapsedMs >= minElapsedMs) {
    const topKiller = findTopKillTeam(leaderboard);
    if (!topKiller) return { fired: false, event: null };
    tracker.hasTriggeredUnstoppable = true;
    tracker.pendingUnstoppableTicks = 0;
    tracker.pendingUnstoppableSinceMs = 0;
    return {
      fired: true,
      event: {
        eventType: 'UNSTOPPABLE',
        slotNumber: topKiller.slotNumber,
        killCount: topKiller.teamKills,
        teamTag: topKiller.teamTag,
        teamMeta: `#${topKiller.slotNumber}`,
        teamLogoPath: topKiller.teamLogoPath,
        label: `${topKiller.teamTag} · ${topKiller.teamKills} ELIMS`,
      },
    };
  }

  return { fired: false, event: null };
}

/**
 * Time + tick gated Throne Switch hysteresis.
 * Requires the challenger to hold #1 Overall for BOTH >= minTicks consecutive ticks
 * AND >= minElapsedMs (defaults: 2 ticks AND 2500ms) so fast 2x replay ticks never flicker.
 */
export function stepThroneHysteresis(
  tracker,
  topTeam,
  secondTeam,
  nowMs,
  { minTicks = 2, minElapsedMs = 2500 } = {}
) {
  if (!tracker || !topTeam) return { switched: false, confirmedSlot: tracker?.currentThroneSlot ?? null };
  const topSlot = topTeam.slotNumber;
  const topTag = topTeam.teamTag || `SLOT ${topSlot}`;
  const topPts = computeLiveOverallPts(topTeam);
  const gapPts = secondTeam ? Math.max(0, topPts - computeLiveOverallPts(secondTeam)) : 0;

  if (tracker.currentThroneSlot === null || tracker.currentThroneSlot === undefined) {
    tracker.currentThroneSlot = topSlot;
    tracker.currentThroneTag = topTag;
    tracker.pendingThroneSlot = null;
    tracker.pendingThroneTicks = 0;
    tracker.pendingThroneSinceMs = 0;
    return { switched: false, initial: true, confirmedSlot: topSlot };
  }

  if (topSlot === tracker.currentThroneSlot) {
    tracker.pendingThroneSlot = null;
    tracker.pendingThroneTicks = 0;
    tracker.pendingThroneSinceMs = 0;
    return { switched: false, confirmedSlot: topSlot };
  }

  if (tracker.pendingThroneSlot === topSlot) {
    tracker.pendingThroneTicks = (tracker.pendingThroneTicks || 0) + 1;
  } else {
    tracker.pendingThroneSlot = topSlot;
    tracker.pendingThroneTicks = 1;
    tracker.pendingThroneSinceMs = nowMs;
  }

  const elapsedMs = Math.max(0, nowMs - (tracker.pendingThroneSinceMs || nowMs));
  if (tracker.pendingThroneTicks >= minTicks && elapsedMs >= minElapsedMs) {
    const oldTag = tracker.currentThroneTag;
    tracker.currentThroneSlot = topSlot;
    tracker.currentThroneTag = topTag;
    tracker.pendingThroneSlot = null;
    tracker.pendingThroneTicks = 0;
    tracker.pendingThroneSinceMs = 0;
    return { switched: true, confirmedSlot: topSlot, oldTag, newTag: topTag, gapPts };
  }

  return { switched: false, confirmedSlot: tracker.currentThroneSlot };
}
