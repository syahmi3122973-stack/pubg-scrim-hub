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
