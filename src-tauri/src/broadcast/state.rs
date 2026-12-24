use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};
use std::path::Path;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use image::RgbaImage;
use serde::Serialize;
use serde_json::{json, Value};

use crate::broadcast::adb::ScrollAnchor;
use crate::broadcast::capture::load_file_rgba;
use crate::broadcast::db::{
    BroadcastDb, KillVoteEntry, LiveTeamStateDbRow, LobbyRosterEntry, MatchSettingsRow,
    NewVisionAnomaly,
};
use crate::broadcast::inference::{
    infer_number_from_tensors, infer_number_with_split_fallback, LoadedOnnxModel, MultiDigitOutcome,
};
use crate::broadcast::vision::ScoreboardRoiConfig;
use crate::broadcast::vision_preprocess::{
    segment_header_number_tensors, segment_scoreboard_digits, ExtractedDigitCrop,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BroadcastSyntheticEvent {
    pub event_type: String,
    pub match_id: String,
    pub slot_number: Option<i32>,
    pub row_index: Option<i32>,
    pub label: String,
    pub payload: Value,
    pub timestamp_ms: u64,
}

const KILL_VOTE_WINDOW_CAP: usize = 5;

#[derive(Debug, Clone)]
pub struct KillVoteSample {
    pub sweep_seq: u64,
    pub predicted_kills: u32,
    pub confidence: f32,
    #[allow(dead_code)]
    pub row_max_luma: f32,
}

#[derive(Debug, Clone)]
struct RowConsensusTracker {
    dim_streak: u32,
    bright_streak: u32,
    locked_dead: bool,
    vote_window: VecDeque<KillVoteSample>,
    pending_kill_val: Option<u32>,
    pending_kill_streak: u32,
    conservation_hold_since_ms: Option<u64>,
    low_conf_since_ms: Option<u64>,
    last_anomaly_logged_ms: Option<u64>,
}

impl Default for RowConsensusTracker {
    fn default() -> Self {
        Self {
            dim_streak: 0,
            bright_streak: 0,
            locked_dead: false,
            vote_window: VecDeque::with_capacity(KILL_VOTE_WINDOW_CAP),
            pending_kill_val: None,
            pending_kill_streak: 0,
            conservation_hold_since_ms: None,
            low_conf_since_ms: None,
            last_anomaly_logged_ms: None,
        }
    }
}

/// Computes confidence-weighted winner across the sliding 5-sweep kill vote window.
/// Returns `(winning_kills, total_confidence_weight, winner_votes, runner_up_weight)`.
pub fn weighted_kill_winner(window: &VecDeque<KillVoteSample>) -> Option<(u32, f32, usize, f32)> {
    if window.is_empty() {
        return None;
    }
    let mut scores: BTreeMap<u32, (f32, usize)> = BTreeMap::new();
    for s in window {
        let entry = scores.entry(s.predicted_kills).or_insert((0.0, 0));
        entry.0 += s.confidence.max(0.0);
        entry.1 += 1;
    }
    let mut ranked: Vec<(u32, f32, usize)> = scores
        .into_iter()
        .map(|(k, (w, c))| (k, w, c))
        .collect();
    // Highest weighted confidence wins; tie-break by count, then higher kill value
    ranked.sort_by(|a, b| {
        b.1.total_cmp(&a.1)
            .then_with(|| b.2.cmp(&a.2))
            .then_with(|| b.0.cmp(&a.0))
    });
    let (best_k, best_w, best_c) = ranked[0];
    let second_w = ranked.get(1).map(|r| r.1).unwrap_or(0.0);
    Some((best_k, best_w, best_c, second_w))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamLiveSnapshot {
    pub slot_number: i32,
    pub team_tag: String,
    pub team_name: String,
    pub team_logo_path: String,
    pub player_igns: [String; 4],
    pub prior_overall_points: i32,
    pub alive_mask: [bool; 4],
    pub alive_count: i32,
    pub player_kills: [u32; 4],
    pub team_kills: u32,
    pub elim_queue_index: Option<i32>,
    pub placement_rank: Option<i32>,
    pub placement_points: i32,
    pub match_points: i32,
    pub overall_points: i32,
    pub is_eliminated: bool,
}

#[derive(Debug, Clone)]
struct TeamInternalState {
    slot_number: i32,
    team_tag: String,
    team_name: String,
    team_logo_path: String,
    player_igns: [String; 4],
    prior_overall_points: i32,
    alive_mask: [bool; 4],
    player_kills: [u32; 4],
    player_hot_tier: [u32; 4],
    trackers: [RowConsensusTracker; 4],
    all_dimmed_streak: u32,
    elim_queue_index: Option<i32>,
    placement_rank: Option<i32>,
    placement_points: i32,
    is_eliminated: bool,
}

impl TeamInternalState {
    fn from_slot(slot: i32) -> Self {
        Self {
            slot_number: slot,
            team_tag: format!("S{slot:02}"),
            team_name: format!("TEAM {slot:02}"),
            team_logo_path: String::new(),
            player_igns: [String::new(), String::new(), String::new(), String::new()],
            prior_overall_points: 0,
            alive_mask: [true, true, true, true],
            player_kills: [0, 0, 0, 0],
            player_hot_tier: [0, 0, 0, 0],
            trackers: std::array::from_fn(|_| RowConsensusTracker::default()),
            all_dimmed_streak: 0,
            elim_queue_index: None,
            placement_rank: None,
            placement_points: 0,
            is_eliminated: false,
        }
    }

    fn alive_count(&self) -> i32 {
        if self.is_eliminated {
            0
        } else {
            self.alive_mask.iter().filter(|&&v| v).count() as i32
        }
    }

    fn team_kills(&self) -> u32 {
        self.player_kills.iter().sum()
    }

    fn to_snapshot(&self, kill_point_value: i32) -> TeamLiveSnapshot {
        let kills = self.team_kills();
        let match_pts = self.placement_points + (kills as i32) * kill_point_value;
        TeamLiveSnapshot {
            slot_number: self.slot_number,
            team_tag: self.team_tag.clone(),
            team_name: self.team_name.clone(),
            team_logo_path: self.team_logo_path.clone(),
            player_igns: self.player_igns.clone(),
            prior_overall_points: self.prior_overall_points,
            alive_mask: self.alive_mask,
            alive_count: self.alive_count(),
            player_kills: self.player_kills,
            team_kills: kills,
            elim_queue_index: self.elim_queue_index,
            placement_rank: self.placement_rank,
            placement_points: self.placement_points,
            match_points: match_pts,
            overall_points: self.prior_overall_points + match_pts,
            is_eliminated: self.is_eliminated,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoneRadarSnapshot {
    pub top_alive: i32,
    pub mid_alive: i32,
    pub bottom_alive: i32,
    pub active_anchors: Vec<ScrollAnchor>,
    pub locked_anchor: Option<ScrollAnchor>,
    pub hot_anchor: Option<ScrollAnchor>,
    pub skipped_mid: bool,
    pub safety_sweep_active: bool,
    pub dead_frozen_count: i32,
    pub last_header_interrupt: bool,
}

#[derive(Debug, Clone)]
pub struct AliveZonePlan {
    pub active_anchors: Vec<ScrollAnchor>,
    pub locked_anchor: Option<ScrollAnchor>,
    pub hot_anchor: Option<ScrollAnchor>,
    pub safety_sweep_active: bool,
    pub radar: ZoneRadarSnapshot,
}

pub struct MatchState {
    pub settings: MatchSettingsRow,
    pub placement_table: Vec<i32>,
    teams: BTreeMap<i32, TeamInternalState>,
    pub initial_players: i32,
    pub last_verified_remaining: i32,
    pub header_teams_alive: i32,
    pub total_confirmed_kills: i32,
    pub non_kill_deaths: i32,
    pub unattributed_deaths: i32,
    pub next_elim_order: i32,
    pub first_blood_awarded: bool,
    pub top_4_triggered: bool,
    pub wwcd_triggered: bool,
    pub finalized: bool,
    pub broadcast_seq: u64,
    pub state_rev: u64,
    pub sweep_seq: u64,
    pub physics: crate::broadcast::physics::PubgPhysicsBrain,
    card_hashes: [u64; 9],
    card_last_slot: [Option<i32>; 9],
    zone_slots: [BTreeSet<i32>; 3],
    last_kill_at_ms: [u64; 3],
    last_header_interrupt: bool,
    pending_non_kill_drop: i32,
}

impl MatchState {
    pub fn new(settings: MatchSettingsRow, roster: &[LobbyRosterEntry]) -> Self {
        let placement_table = parse_placement_table(&settings.placement_pts_json);
        let mut teams = BTreeMap::new();
        for slot in settings.valid_slot_min..=settings.valid_slot_max {
            teams.insert(slot, TeamInternalState::from_slot(slot));
        }
        for entry in roster {
            if entry.slot_number < settings.valid_slot_min || entry.slot_number > settings.valid_slot_max {
                continue;
            }
            let team = teams
                .entry(entry.slot_number)
                .or_insert_with(|| TeamInternalState::from_slot(entry.slot_number));
            if !entry.team_tag.trim().is_empty() {
                team.team_tag = entry.team_tag.trim().to_string();
            }
            if !entry.team_name.trim().is_empty() {
                team.team_name = entry.team_name.trim().to_string();
            }
            if !entry.team_logo_path.trim().is_empty() {
                team.team_logo_path = entry.team_logo_path.trim().to_string();
            }
            team.prior_overall_points = entry.prior_overall_points;
            if (0..4).contains(&entry.row_index) && !entry.player_ign.trim().is_empty() {
                team.player_igns[entry.row_index as usize] = entry.player_ign.trim().to_string();
            }
        }
        let init_players = settings.total_teams * 4;
        let settings_match_id = settings.match_id.clone();
        Self {
            header_teams_alive: settings.total_teams,
            initial_players: init_players,
            last_verified_remaining: init_players,
            settings,
            placement_table,
            teams,
            total_confirmed_kills: 0,
            non_kill_deaths: 0,
            unattributed_deaths: 0,
            next_elim_order: 1,
            first_blood_awarded: false,
            top_4_triggered: false,
            wwcd_triggered: false,
            finalized: false,
            broadcast_seq: 0,
            state_rev: 0,
            sweep_seq: 0,
            physics: crate::broadcast::physics::PubgPhysicsBrain::new(&settings_match_id),
            card_hashes: [0u64; 9],
            card_last_slot: [None; 9],
            zone_slots: [BTreeSet::new(), BTreeSet::new(), BTreeSet::new()],
            last_kill_at_ms: [0, 0, 0],
            last_header_interrupt: false,
            pending_non_kill_drop: 0,
        }
    }

    pub fn reload_settings_and_roster(&mut self, settings: MatchSettingsRow, roster: &[LobbyRosterEntry]) {
        self.placement_table = parse_placement_table(&settings.placement_pts_json);
        self.settings = settings;
        for entry in roster {
            if entry.slot_number < self.settings.valid_slot_min
                || entry.slot_number > self.settings.valid_slot_max
            {
                continue;
            }
            let team = self
                .teams
                .entry(entry.slot_number)
                .or_insert_with(|| TeamInternalState::from_slot(entry.slot_number));
            if !entry.team_tag.trim().is_empty() {
                team.team_tag = entry.team_tag.trim().to_string();
            }
            if !entry.team_name.trim().is_empty() {
                team.team_name = entry.team_name.trim().to_string();
            }
            if !entry.team_logo_path.trim().is_empty() {
                team.team_logo_path = entry.team_logo_path.trim().to_string();
            }
            team.prior_overall_points = entry.prior_overall_points;
            if (0..4).contains(&entry.row_index) {
                team.player_igns[entry.row_index as usize] = entry.player_ign.trim().to_string();
            }
        }
    }

    pub fn active_teams_alive(&self) -> i32 {
        let alive_teams = self.teams.values().filter(|t| !t.is_eliminated).count() as i32;
        if self.header_teams_alive > 0 && self.header_teams_alive <= self.settings.total_teams {
            alive_teams.min(self.header_teams_alive)
        } else {
            alive_teams
        }
    }

    pub fn sorted_leaderboard(&self) -> Vec<TeamLiveSnapshot> {
        let mut list: Vec<TeamLiveSnapshot> = self
            .teams
            .values()
            .map(|t| t.to_snapshot(self.settings.kill_point_value))
            .collect();
        list.sort_by(|a, b| {
            b.overall_points
                .cmp(&a.overall_points)
                .then_with(|| b.placement_points.cmp(&a.placement_points))
                .then_with(|| b.team_kills.cmp(&a.team_kills))
                .then_with(|| a.slot_number.cmp(&b.slot_number))
        });
        list
    }

    fn anchor_index(anchor: ScrollAnchor) -> usize {
        match anchor {
            ScrollAnchor::Top => 0,
            ScrollAnchor::Mid => 1,
            ScrollAnchor::Bottom => 2,
        }
    }

    pub fn record_slot_in_anchor(&mut self, anchor: ScrollAnchor, slot_number: i32) {
        if slot_number < self.settings.valid_slot_min || slot_number > self.settings.valid_slot_max {
            return;
        }
        self.zone_slots[Self::anchor_index(anchor)].insert(slot_number);
    }

    pub fn record_non_kill_death_if_idle(&mut self) {
        if self.pending_non_kill_drop > 0 {
            self.non_kill_deaths += self.pending_non_kill_drop;
            self.pending_non_kill_drop = 0;
        }
    }

    fn effective_zone_slots(&self, anchor: ScrollAnchor) -> BTreeSet<i32> {
        let idx = Self::anchor_index(anchor);
        if !self.zone_slots[idx].is_empty() {
            return self.zone_slots[idx].clone();
        }
        let (lo, hi) = match anchor {
            ScrollAnchor::Top => (self.settings.valid_slot_min, (self.settings.valid_slot_min + 8).min(self.settings.valid_slot_max)),
            ScrollAnchor::Mid => ((self.settings.valid_slot_min + 6).min(self.settings.valid_slot_max), (self.settings.valid_slot_min + 14).min(self.settings.valid_slot_max)),
            ScrollAnchor::Bottom => (self.settings.valid_slot_max.saturating_sub(8).max(self.settings.valid_slot_min), self.settings.valid_slot_max),
        };
        (lo..=hi).collect()
    }

    /// Computes the minimal set of ADB anchors needed to monitor ONLY alive squads.
    /// Prefers hard-wall anchors (`TOP` & `BOTTOM`) over `MID` to prevent inertia/cut-off rows,
    /// triggers True Single-Zone Lock when all alive squads fit on 1 screen, and forces a safety
    /// sweep if `header_teams_alive` exceeds known alive squads (or during Recall lobbies).
    pub fn compute_alive_zone_plan(&self, now_ms: u64) -> AliveZonePlan {
        let alive_slots: BTreeSet<i32> = self
            .teams
            .values()
            .filter(|t| !t.is_eliminated)
            .map(|t| t.slot_number)
            .collect();
        let dead_frozen_count = if self.settings.recall_enabled {
            0
        } else {
            self.teams.values().filter(|t| t.is_eliminated).count() as i32
        };

        let top_set = self.effective_zone_slots(ScrollAnchor::Top);
        let mid_set = self.effective_zone_slots(ScrollAnchor::Mid);
        let bot_set = self.effective_zone_slots(ScrollAnchor::Bottom);

        let top_alive_slots: BTreeSet<i32> = alive_slots.intersection(&top_set).copied().collect();
        let mid_alive_slots: BTreeSet<i32> = alive_slots.intersection(&mid_set).copied().collect();
        let bot_alive_slots: BTreeSet<i32> = alive_slots.intersection(&bot_set).copied().collect();

        let top_n = top_alive_slots.len() as i32;
        let mid_n = mid_alive_slots.len() as i32;
        let bot_n = bot_alive_slots.len() as i32;

        let safety_sweep_active = self.header_teams_alive > (alive_slots.len() as i32)
            || (alive_slots.is_empty() && self.header_teams_alive > 0);

        let active_anchors = if safety_sweep_active {
            vec![ScrollAnchor::Top, ScrollAnchor::Mid, ScrollAnchor::Bottom]
        } else if !alive_slots.is_empty() && top_alive_slots == alive_slots {
            vec![ScrollAnchor::Top]
        } else if !alive_slots.is_empty() && bot_alive_slots == alive_slots {
            vec![ScrollAnchor::Bottom]
        } else if !alive_slots.is_empty() && mid_alive_slots == alive_slots {
            vec![ScrollAnchor::Mid]
        } else {
            // Greedy cover preferring hard-wall TOP & BOTTOM first (zero cut-off drift)
            let mut covered: BTreeSet<i32> = BTreeSet::new();
            let mut chosen: Vec<ScrollAnchor> = Vec::new();
            if !top_alive_slots.is_empty() {
                covered.extend(top_alive_slots.iter().copied());
                chosen.push(ScrollAnchor::Top);
            }
            if !bot_alive_slots.is_empty() {
                covered.extend(bot_alive_slots.iter().copied());
                chosen.push(ScrollAnchor::Bottom);
            }
            if covered != alive_slots && !mid_alive_slots.is_empty() {
                chosen.push(ScrollAnchor::Mid);
            }
            if chosen.is_empty() {
                vec![ScrollAnchor::Top]
            } else {
                chosen
            }
        };

        let locked_anchor = if active_anchors.len() == 1 && !safety_sweep_active {
            Some(active_anchors[0])
        } else {
            None
        };
        let skipped_mid = !active_anchors.contains(&ScrollAnchor::Mid);

        // Fight-priority hint: highlight active anchor with a confirmed kill in the last 5s
        let hot_anchor = active_anchors
            .iter()
            .copied()
            .filter(|a| {
                let ts = self.last_kill_at_ms[Self::anchor_index(*a)];
                ts > 0 && now_ms.saturating_sub(ts) <= 5000
            })
            .max_by_key(|a| self.last_kill_at_ms[Self::anchor_index(*a)]);

        let radar = ZoneRadarSnapshot {
            top_alive: top_n,
            mid_alive: mid_n,
            bottom_alive: bot_n,
            active_anchors: active_anchors.clone(),
            locked_anchor,
            hot_anchor,
            skipped_mid,
            safety_sweep_active,
            dead_frozen_count,
            last_header_interrupt: self.last_header_interrupt,
        };
        AliveZonePlan {
            active_anchors,
            locked_anchor,
            hot_anchor,
            safety_sweep_active,
            radar,
        }
    }

    pub fn card_last_slot(&self) -> [Option<i32>; 9] {
        self.card_last_slot
    }

    pub fn build_broadcast_tick(
        &mut self,
        events: Vec<BroadcastSyntheticEvent>,
        endgame_locked: bool,
        now_ms: u64,
    ) -> Value {
        self.broadcast_seq += 1;
        let teams_alive = self.active_teams_alive();
        let zone_plan = self.compute_alive_zone_plan(now_ms);
        let endgame = endgame_locked || zone_plan.locked_anchor.is_some() || teams_alive <= 9;
        let ui_mode = if teams_alive > 0 && teams_alive <= 4 {
            "TOP_4_ENDGAME"
        } else {
            "SIDEBAR"
        };
        json!({
            "type": "BROADCAST_TICK",
            "seq": self.broadcast_seq,
            "stateRev": self.state_rev,
            "timestampMs": now_ms,
            "matchId": self.settings.match_id,
            "teamsAlive": teams_alive,
            "playersRemaining": self.last_verified_remaining,
            "totalConfirmedKills": self.total_confirmed_kills,
            "nonKillDeaths": self.non_kill_deaths,
            "unattributedDeaths": self.unattributed_deaths,
            "endgameLocked": endgame,
            "matchFinalized": self.finalized,
            "uiMode": ui_mode,
            "cardSlots": self.card_last_slot,
            "zoneRadar": zone_plan.radar,
            "events": events,
            "leaderboard": self.sorted_leaderboard(),
        })
    }

    /// Applies an explicit per-player kill resolution from anomaly resolver (bypasses Monotonic Guard).
    pub fn resolve_anomaly_kill_override(
        &mut self,
        slot_number: i32,
        row_index: i32,
        resolved_kills: i32,
        db: Option<&BroadcastDb>,
    ) -> Result<(), String> {
        if !(0..=3).contains(&row_index) {
            return Err(format!("row_index tidak sah: {row_index}"));
        }
        let Some(team) = self.teams.get_mut(&slot_number) else {
            return Err(format!("Slot #{slot_number} tiada dalam julat aktif"));
        };
        let ri = row_index as usize;
        team.player_kills[ri] = resolved_kills.max(0) as u32;
        team.trackers[ri].pending_kill_val = None;
        team.trackers[ri].pending_kill_streak = 0;
        team.trackers[ri].conservation_hold_since_ms = None;
        team.trackers[ri].low_conf_since_ms = None;
        self.recompute_global_kills();
        if let Some(database) = db {
            self.persist_team_row(database, slot_number);
            let _ = database.save_integrity_state(
                &self.settings.match_id,
                self.initial_players,
                self.last_verified_remaining,
                self.total_confirmed_kills,
                self.non_kill_deaths,
                self.unattributed_deaths,
            );
        }
        Ok(())
    }

    /// Locks final match standings, assigns WWCD (#1) and any unranked teams, persists SQLite, and returns JSON/CSV export.
    pub fn finalize_match(
        &mut self,
        db: Option<&BroadcastDb>,
        now_ms: u64,
    ) -> (Vec<BroadcastSyntheticEvent>, Value) {
        let mut events = Vec::new();
        let mut unranked_slots: Vec<(i32, i32, u32)> = self
            .teams
            .values()
            .filter(|t| t.placement_rank.is_none())
            .map(|t| (t.slot_number, t.alive_count(), t.team_kills()))
            .collect();
        unranked_slots.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| b.2.cmp(&a.2)).then_with(|| a.0.cmp(&b.0)));

        let mut next_rank = 1i32;
        let used_ranks: std::collections::HashSet<i32> = self
            .teams
            .values()
            .filter_map(|t| t.placement_rank)
            .collect();

        let mut wwcd_winner: Option<(i32, String, i32)> = None;
        for (slot, _, _) in unranked_slots {
            while used_ranks.contains(&next_rank) {
                next_rank += 1;
            }
            let pts = placement_points_for(&self.placement_table, next_rank);
            if let Some(team) = self.teams.get_mut(&slot) {
                team.placement_rank = Some(next_rank);
                team.placement_points = pts;
                if next_rank == 1 {
                    wwcd_winner = Some((slot, team.team_tag.clone(), pts));
                }
            }
            next_rank += 1;
        }

        if wwcd_winner.is_none() {
            if let Some(w) = self.teams.values().find(|t| t.placement_rank == Some(1)) {
                wwcd_winner = Some((w.slot_number, w.team_tag.clone(), w.placement_points));
            }
        }

        if !self.wwcd_triggered {
            if let Some((w_slot, w_tag, w_pts)) = wwcd_winner.clone() {
                self.wwcd_triggered = true;
                self.emit_and_record_event(
                    db,
                    &mut events,
                    "WWCD",
                    Some(w_slot),
                    None,
                    format!("WINNER WINNER CHICKEN DINNER · {w_tag}"),
                    json!({ "rank": 1, "placementPoints": w_pts, "finalized": true }),
                    now_ms,
                );
            }
        }

        self.finalized = true;
        self.recompute_global_kills();

        if let Some(database) = db {
            let slots: Vec<i32> = self.teams.keys().copied().collect();
            for s in slots {
                self.persist_team_row(database, s);
            }
            let _ = database.save_integrity_state(
                &self.settings.match_id,
                self.initial_players,
                self.last_verified_remaining,
                self.total_confirmed_kills,
                self.non_kill_deaths,
                self.unattributed_deaths,
            );
        }

        let mut standings = self.sorted_leaderboard();
        standings.sort_by(|a, b| {
            a.placement_rank
                .unwrap_or(99)
                .cmp(&b.placement_rank.unwrap_or(99))
                .then_with(|| b.match_points.cmp(&a.match_points))
                .then_with(|| b.team_kills.cmp(&a.team_kills))
        });

        let csv = format_standings_csv(&standings);
        let export = json!({
            "matchId": self.settings.match_id,
            "finalizedAtMs": now_ms,
            "totalConfirmedKills": self.total_confirmed_kills,
            "wwcdSlot": wwcd_winner.as_ref().map(|x| x.0),
            "wwcdTag": wwcd_winner.as_ref().map(|x| x.1.clone()),
            "standings": standings,
            "csv": csv,
        });
        (events, export)
    }

    pub fn manual_override(
        &mut self,
        slot_number: i32,
        player_kills: Option<[u32; 4]>,
        alive_mask: Option<[bool; 4]>,
        is_eliminated: Option<bool>,
        db: Option<&BroadcastDb>,
    ) -> Result<(), String> {
        let Some(team) = self.teams.get_mut(&slot_number) else {
            return Err(format!("Slot #{slot_number} tiada dalam julat aktif"));
        };
        if let Some(pk) = player_kills {
            let old_pk = team.player_kills;
            team.player_kills = pk;
            for r in 0..4 {
                team.trackers[r].pending_kill_val = None;
                team.trackers[r].pending_kill_streak = 0;
                team.trackers[r].conservation_hold_since_ms = None;
                let delta = pk[r] as i32 - old_pk[r] as i32;
                if delta != 0 {
                    let uid = format!("S{slot_number:02}_P{r}");
                    self.physics.apply_manual_delta(slot_number, &uid, delta);
                }
            }
        }
        if let Some(mask) = alive_mask {
            team.alive_mask = mask;
            for r in 0..4 {
                team.trackers[r].locked_dead = !mask[r] && !self.settings.recall_enabled;
                team.trackers[r].dim_streak = 0;
            }
        }
        if let Some(elim) = is_eliminated {
            team.is_eliminated = elim;
            if elim {
                team.alive_mask = [false, false, false, false];
            }
        }
        self.recompute_global_kills();
        if let Some(database) = db {
            self.persist_team_row(database, slot_number);
            let _ = database.save_integrity_state(
                &self.settings.match_id,
                self.initial_players,
                self.last_verified_remaining,
                self.total_confirmed_kills,
                self.non_kill_deaths,
                self.unattributed_deaths,
            );
        }
        Ok(())
    }

    fn recompute_global_kills(&mut self) {
        self.state_rev += 1;
        self.total_confirmed_kills = self.teams.values().map(|t| t.team_kills() as i32).sum();
        self.unattributed_deaths =
            (self.initial_players - self.last_verified_remaining) - self.total_confirmed_kills;
    }

    /// Evaluates Alive-Floor guard on header `teams_alive`: never accepts a header count
    /// below the number of visibly glowing alive cards detected on the current frame.
    pub fn apply_header_teams_alive(&mut self, candidate_teams_alive: i32, visible_alive_cards: i32) -> bool {
        if !(1..=32).contains(&candidate_teams_alive) {
            return false;
        }
        if candidate_teams_alive < visible_alive_cards {
            return false;
        }
        if self.settings.recall_enabled || candidate_teams_alive <= self.header_teams_alive {
            self.header_teams_alive = candidate_teams_alive;
            return true;
        }
        false
    }

    /// Evaluates per-row `row_max_luma` and multi-frame wipe guard for a team card.
    /// Hard rule: if ANY of the 4 rows has `row_max_luma >= threshold`, the team CANNOT be
    /// marked eliminated — even when `badge_detected` is true. Requires >= 2 consecutive
    /// settled frames of all 4 rows dimmed before returning `true` (squad wipe).
    pub fn evaluate_team_alive_guard(
        &mut self,
        slot_number: i32,
        row_max_lumas: [f32; 4],
        threshold: f32,
        _badge_detected: bool,
    ) -> bool {
        let recall = self.settings.recall_enabled;
        let Some(team) = self.teams.get_mut(&slot_number) else {
            return false;
        };
        let any_row_bright = row_max_lumas.iter().any(|&lv| lv >= threshold);
        for row_idx in 0..4usize {
            let tracker = &mut team.trackers[row_idx];
            let is_dimmed = row_max_lumas[row_idx] < threshold;
            if is_dimmed {
                tracker.dim_streak += 1;
                tracker.bright_streak = 0;
                if tracker.dim_streak >= 2 && team.alive_mask[row_idx] {
                    team.alive_mask[row_idx] = false;
                    if !recall {
                        tracker.locked_dead = true;
                    }
                }
            } else {
                tracker.bright_streak += 1;
                tracker.dim_streak = 0;
                if recall && tracker.locked_dead && tracker.bright_streak >= 2 {
                    tracker.locked_dead = false;
                    team.alive_mask[row_idx] = true;
                }
            }
        }
        if any_row_bright {
            team.all_dimmed_streak = 0;
            return false;
        }
        team.all_dimmed_streak += 1;
        !team.is_eliminated && team.all_dimmed_streak >= 2 && team.alive_mask.iter().all(|&a| !a)
    }

    /// Pushes a kill vote into the 5-sweep sliding window for `(slot_number, row_index)`,
    /// persists to `kill_vote_window`, and returns `(updated_kills, conservation_anomaly)`.
    /// Allows `OUT` teams to self-correct before `finalize_match()` when higher-confidence
    /// reads overtake an earlier noisy read.
    pub fn record_kill_vote_and_apply(
        &mut self,
        slot_number: i32,
        row_index: usize,
        sweep_seq: u64,
        cand_k: u32,
        confidence: f32,
        row_max_luma: f32,
        now_ms: u64,
        db: Option<&BroadcastDb>,
    ) -> (Option<u32>, Option<NewVisionAnomaly>) {
        if self.finalized || row_index >= 4 {
            return (None, None);
        }
        if let Some(database) = db {
            let _ = database.record_kill_vote(&KillVoteEntry {
                match_id: self.settings.match_id.clone(),
                slot_number,
                row_index: row_index as i32,
                sweep_seq,
                predicted_kills: cand_k,
                onnx_confidence: confidence,
                row_max_luma,
            });
        }

        let recall = self.settings.recall_enabled;
        let base_debounce = self.settings.debounce_frames.max(1) as usize;
        let teams_alive_now = self.active_teams_alive();
        let min_votes_alive = if teams_alive_now <= 4 {
            base_debounce.min(2)
        } else {
            base_debounce
        };
        let min_conf = self.settings.min_confidence;
        let current_total_kills = self.total_confirmed_kills;
        let total_deaths = (self.initial_players - self.last_verified_remaining).max(0);
        let match_id = self.settings.match_id.clone();

        let Some(team) = self.teams.get_mut(&slot_number) else {
            return (None, None);
        };
        let is_out_team = team.is_eliminated;
        let tracker = &mut team.trackers[row_index];
        tracker.low_conf_since_ms = None;

        tracker.vote_window.push_back(KillVoteSample {
            sweep_seq,
            predicted_kills: cand_k,
            confidence,
            row_max_luma,
        });
        while tracker.vote_window.len() > KILL_VOTE_WINDOW_CAP {
            tracker.vote_window.pop_front();
        }

        let Some((winner_k, winner_w, winner_cnt, runner_up_w)) =
            weighted_kill_winner(&tracker.vote_window)
        else {
            return (None, None);
        };

        let old_k = team.player_kills[row_index];
        if winner_k == old_k {
            tracker.pending_kill_val = None;
            tracker.pending_kill_streak = 0;
            tracker.conservation_hold_since_ms = None;
            return (None, None);
        }

        // OUT teams (before Finalize Match) may self-correct in EITHER direction once
        // the new winner's confidence weight strictly beats the old runner-up weight.
        // Alive teams remain monotonic upward and require weighted vote consensus.
        let allowed_vote = if is_out_team {
            winner_cnt >= 2 && winner_w > runner_up_w && winner_w >= min_conf * 1.6
        } else {
            winner_k > old_k && winner_cnt >= min_votes_alive && winner_w > runner_up_w
        };
        if !allowed_vote {
            return (None, None);
        }

        // Soft-Bayesian Global Kill Conservation:
        // allow `unattributed_deaths >= 0` (blue-zone / fall / self-kills);
        // hold any increase causing `unattributed_deaths < 0` for 1.5s, then reject & queue anomaly.
        let proposed_total = current_total_kills - (old_k as i32) + (winner_k as i32);
        let proposed_unattributed = total_deaths - proposed_total;
        if !recall && winner_k > old_k && proposed_unattributed < 0 {
            let held_since = *tracker.conservation_hold_since_ms.get_or_insert(now_ms);
            let cooled = tracker
                .last_anomaly_logged_ms
                .is_none_or(|t| now_ms.saturating_sub(t) >= 5000);
            if now_ms.saturating_sub(held_since) >= 1500 && cooled {
                tracker.last_anomaly_logged_ms = Some(now_ms);
                tracker.pending_kill_val = None;
                tracker.pending_kill_streak = 0;
                tracker.conservation_hold_since_ms = None;
                return (
                    None,
                    Some(NewVisionAnomaly {
                        match_id,
                        slot_number: Some(slot_number),
                        row_index: Some(row_index as i32),
                        previous_value: Some(old_k as i32),
                        candidate_1_val: Some(winner_k as i32),
                        candidate_1_score: Some(confidence),
                        candidate_2_val: Some(old_k as i32),
                        candidate_2_score: Some(runner_up_w),
                        rejection_reason: format!(
                            "CONSERVATION_VIOLATION (unattributed={proposed_unattributed}, total={proposed_total} > deaths={total_deaths})"
                        ),
                        cropped_roi_png: Vec::new(),
                    }),
                );
            }
            return (None, None);
        }

        team.player_kills[row_index] = winner_k;
        tracker.pending_kill_val = None;
        tracker.pending_kill_streak = 0;
        tracker.conservation_hold_since_ms = None;
        self.recompute_global_kills();
        (Some(winner_k), None)
    }

    fn persist_team_row(&self, db: &BroadcastDb, slot_number: i32) {
        let Some(team) = self.teams.get(&slot_number) else {
            return;
        };
        let mask_str: String = team
            .alive_mask
            .iter()
            .map(|&a| if a { '1' } else { '0' })
            .collect();
        let row = LiveTeamStateDbRow {
            match_id: self.settings.match_id.clone(),
            slot_number,
            alive_mask: mask_str,
            alive_count: team.alive_count(),
            player_kills_json: serde_json::to_string(&team.player_kills)
                .unwrap_or_else(|_| "[0,0,0,0]".to_string()),
            team_kills: team.team_kills() as i32,
            elim_queue_index: team.elim_queue_index,
            placement_rank: team.placement_rank,
            placement_points: team.placement_points,
            is_eliminated: team.is_eliminated,
        };
        let _ = db.save_live_team_state(&row);
    }

    fn emit_and_record_event(
        &self,
        db: Option<&BroadcastDb>,
        events: &mut Vec<BroadcastSyntheticEvent>,
        event_type: &str,
        slot_number: Option<i32>,
        row_index: Option<i32>,
        label: String,
        payload: Value,
        now_ms: u64,
    ) {
        if let Some(database) = db {
            let _ = database.insert_match_event(
                &self.settings.match_id,
                event_type,
                slot_number,
                row_index,
                &payload.to_string(),
            );
        }
        events.push(BroadcastSyntheticEvent {
            event_type: event_type.to_string(),
            match_id: self.settings.match_id.clone(),
            slot_number,
            row_index,
            label,
            payload,
            timestamp_ms: now_ms,
        });
    }

    /// Processes a single settled scoreboard frame through `tract-onnx` + PUBG Physics guards.
    pub fn ingest_frame(
        &mut self,
        frame: &RgbaImage,
        roi: &ScoreboardRoiConfig,
        model: &LoadedOnnxModel,
        anchor: Option<ScrollAnchor>,
        now_ms: u64,
        db: Option<&BroadcastDb>,
    ) -> Result<IngestFrameReport, String> {
        let min_conf = self.settings.min_confidence;
        let min_margin = self.settings.min_margin;
        let mut digits_evaluated = 0usize;
        let mut dirty = false;
        let mut events = Vec::new();
        let mut anomalies_out = Vec::new();
        let fw = frame.width();
        let fh = frame.height();
        let teams_alive_now = self.active_teams_alive();
        let prev_remaining = self.last_verified_remaining;
        let prev_kills_total = self.total_confirmed_kills;
        let mut remaining_dropped = false;
        self.last_header_interrupt = false;
        self.sweep_seq += 1;
        let current_sweep = self.sweep_seq;

        // Compute fast 64-point per-card luminance signatures so unchanged cards skip redundant ONNX passes
        let mut card_unchanged = [false; 9];
        let mut card_clipped = [false; 9];
        for card_idx in 0..9usize {
            let col = card_idx % 3;
            let row = card_idx / 3;
            let rx = roi.cols_x[col];
            let ry = roi.rows_y[row];
            let rw = roi.card_w;
            let rh = roi.card_h;
            // Partial-Card Rejection Gate: skip cut-off cards during mid-scroll self-correction
            if ry < 0.02 || ry + rh > 0.99 {
                card_clipped[card_idx] = true;
                continue;
            }
            let sig = compute_card_signature(frame, fw, fh, rx, ry, rw, rh);
            if sig != 0 && self.card_hashes[card_idx] == sig {
                card_unchanged[card_idx] = true;
            } else {
                self.card_hashes[card_idx] = sig;
            }
        }

        // 1. Segment 9 cards first so we have per-row `row_max_luma` and `visible_alive_cards`
        // for the Header Alive-Floor guard.
        let seg = segment_scoreboard_digits(frame, roi)?;
        let alive_threshold = roi.luma_threshold.clamp(0.0, 255.0);
        let mut visible_alive_cards = 0i32;
        for card_idx in 0..9usize {
            if card_clipped[card_idx] {
                continue;
            }
            let start = card_idx * 4;
            if start + 4 <= seg.row_max_luma.len()
                && seg.row_max_luma[start..start + 4]
                    .iter()
                    .any(|&lv| lv >= alive_threshold)
            {
                visible_alive_cards += 1;
            }
        }

        // 2. Header Remaining & Team count inference (with Alive-Floor guard)
        if let Ok(rem_crops) = segment_header_number_tensors(frame, roi.remaining_box) {
            digits_evaluated += rem_crops.len();
            if let MultiDigitOutcome::Value(rem_val, _) =
                infer_number_from_tensors(model, &rem_crops, min_conf, min_margin)?
            {
                let rem_i32 = rem_val as i32;
                if rem_i32 > 0 && rem_i32 <= 100 {
                    if rem_i32 > self.initial_players {
                        self.initial_players = rem_i32;
                    }
                    if self.settings.recall_enabled || rem_i32 <= self.last_verified_remaining {
                        if rem_i32 < prev_remaining {
                            remaining_dropped = true;
                        }
                        self.last_verified_remaining = rem_i32;
                        self.recompute_global_kills();
                        dirty = true;
                    }
                }
            }
        }
        if let Ok(tc_crops) = segment_header_number_tensors(frame, roi.team_count_box) {
            digits_evaluated += tc_crops.len();
            if let MultiDigitOutcome::Value(tc_val, _) =
                infer_number_from_tensors(model, &tc_crops, min_conf, min_margin)?
            {
                if self.apply_header_teams_alive(tc_val as i32, visible_alive_cards) {
                    dirty = true;
                }
            }
        }

        let mut slot_by_card: HashMap<usize, Vec<&ExtractedDigitCrop>> = HashMap::new();
        let mut kill_by_card_row: HashMap<(usize, usize), Vec<&ExtractedDigitCrop>> = HashMap::new();
        for c in &seg.slot_crops {
            slot_by_card.entry(c.card_index).or_default().push(c);
        }
        for c in &seg.kill_crops {
            if let Some(r) = c.row_index {
                kill_by_card_row.entry((c.card_index, r)).or_default().push(c);
            }
        }

        // Order cards bottom-to-top when resolving elimination turn queue on BOTTOM sweep
        let card_order: Vec<usize> = if anchor == Some(ScrollAnchor::Bottom) {
            (0..9).rev().collect()
        } else {
            (0..9).collect()
        };

        for card_idx in card_order {
            if card_clipped[card_idx] || card_unchanged[card_idx] || self.finalized {
                continue;
            }
            let Some(slot_crops) = slot_by_card.get(&card_idx) else {
                continue;
            };
            digits_evaluated += slot_crops.len();
            let slot_inputs: Vec<(Vec<f32>, String)> = slot_crops
                .iter()
                .map(|c| (c.tensor_f32.clone(), c.raw_crop_base64.clone()))
                .collect();

            let MultiDigitOutcome::Value(slot_u32, _) =
                infer_number_from_tensors(model, &slot_inputs, min_conf, min_margin)?
            else {
                continue;
            };
            let slot_num = slot_u32 as i32;

            // Slot Range Guard (`valid_slot_min..=valid_slot_max`, default 3..=22)
            if slot_num < self.settings.valid_slot_min || slot_num > self.settings.valid_slot_max {
                continue;
            }
            if !self.teams.contains_key(&slot_num) {
                continue;
            }
            self.card_last_slot[card_idx] = Some(slot_num);
            if let Some(a) = anchor {
                self.record_slot_in_anchor(a, slot_num);
            }

            // Per-row Max-Luma array for this card
            let base_row = card_idx * 4;
            let row_max_lumas: [f32; 4] = [
                seg.row_max_luma.get(base_row).copied().unwrap_or(0.0),
                seg.row_max_luma.get(base_row + 1).copied().unwrap_or(0.0),
                seg.row_max_luma.get(base_row + 2).copied().unwrap_or(0.0),
                seg.row_max_luma.get(base_row + 3).copied().unwrap_or(0.0),
            ];
            let prev_alive_mask = self.teams.get(&slot_num).map(|t| t.alive_mask).unwrap_or([true; 4]);
            let wipe_now =
                self.evaluate_team_alive_guard(slot_num, row_max_lumas, alive_threshold, false);
            if self.teams.get(&slot_num).map(|t| t.alive_mask) != Some(prev_alive_mask) {
                dirty = true;
            }

            for row_idx in 0..4usize {
                let row_crops = kill_by_card_row.get(&(card_idx, row_idx));
                let row_max_luma = row_max_lumas[row_idx];

                let kill_outcome = if let Some(rc) = row_crops {
                    digits_evaluated += rc.len();
                    let inputs: Vec<(Vec<f32>, String, Option<[Vec<f32>; 2]>)> = rc
                        .iter()
                        .map(|c| {
                            (
                                c.tensor_f32.clone(),
                                c.raw_crop_base64.clone(),
                                c.split_alt_tensors.clone(),
                            )
                        })
                        .collect();
                    Some(infer_number_with_split_fallback(
                        model, &inputs, min_conf, min_margin,
                    )?)
                } else {
                    None
                };

                let mut row_confirmed_kill: Option<(u32, String)> = None;
                let mut row_anomaly: Option<NewVisionAnomaly> = None;

                if let Some(outcome) = kill_outcome {
                    match outcome {
                        MultiDigitOutcome::Rejected {
                            reason,
                            cand,
                            crop_png_base64,
                        } => {
                            let team = self.teams.get_mut(&slot_num).expect("slot verified above");
                            let tracker = &mut team.trackers[row_idx];
                            let start_ms = *tracker.low_conf_since_ms.get_or_insert(now_ms);
                            let cooled = tracker
                                .last_anomaly_logged_ms
                                .is_none_or(|t| now_ms.saturating_sub(t) >= 5000);
                            if now_ms.saturating_sub(start_ms) >= 2000 && cooled {
                                tracker.last_anomaly_logged_ms = Some(now_ms);
                                let png_bytes = BASE64_STD.decode(crop_png_base64).unwrap_or_default();
                                row_anomaly = Some(NewVisionAnomaly {
                                    match_id: self.settings.match_id.clone(),
                                    slot_number: Some(slot_num),
                                    row_index: Some(row_idx as i32),
                                    previous_value: Some(team.player_kills[row_idx] as i32),
                                    candidate_1_val: Some(cand.top1_class as i32),
                                    candidate_1_score: Some(cand.top1_prob),
                                    candidate_2_val: Some(cand.top2_class as i32),
                                    candidate_2_score: Some(cand.top2_prob),
                                    rejection_reason: reason,
                                    cropped_roi_png: png_bytes,
                                });
                            }
                        }
                        MultiDigitOutcome::Value(cand_k, cand) => {
                            let prev_total_before = self.total_confirmed_kills;
                            let (confirmed, mut cons_anom) = self.record_kill_vote_and_apply(
                                slot_num,
                                row_idx,
                                current_sweep,
                                cand_k,
                                cand.top1_prob,
                                row_max_luma,
                                now_ms,
                                db,
                            );
                            if let Some(ref mut anom) = cons_anom {
                                anom.cropped_roi_png = row_crops
                                    .and_then(|v| v.first())
                                    .and_then(|c| BASE64_STD.decode(&c.raw_crop_base64).ok())
                                    .unwrap_or_default();
                                row_anomaly = cons_anom;
                            }
                            if let Some(new_k) = confirmed {
                                let p_ign = self
                                    .teams
                                    .get(&slot_num)
                                    .map(|t| t.player_igns[row_idx].clone())
                                    .unwrap_or_default();
                                row_confirmed_kill = Some((new_k, p_ign));
                                if !self.first_blood_awarded
                                    && prev_total_before == 0
                                    && self.total_confirmed_kills > 0
                                {
                                    self.first_blood_awarded = true;
                                    let tag = self
                                        .teams
                                        .get(&slot_num)
                                        .map(|t| t.team_tag.clone())
                                        .unwrap_or_default();
                                    let ign_fb = row_confirmed_kill
                                        .as_ref()
                                        .map(|x| x.1.clone())
                                        .unwrap_or_default();
                                    self.emit_and_record_event(
                                        db,
                                        &mut events,
                                        "FIRST_BLOOD",
                                        Some(slot_num),
                                        Some(row_idx as i32),
                                        format!("FIRST BLOOD · {tag} {ign_fb}"),
                                        json!({ "kills": new_k, "player": ign_fb }),
                                        now_ms,
                                    );
                                }
                            }
                        }
                        MultiDigitOutcome::Empty => {
                            if let Some(team) = self.teams.get_mut(&slot_num) {
                                team.trackers[row_idx].low_conf_since_ms = None;
                            }
                        }
                    }
                }

                if let Some(anom) = row_anomaly {
                    let anom_id = if let Some(database) = db {
                        database.enqueue_vision_anomaly(&anom).ok()
                    } else {
                        None
                    };
                    let (team_tag, player_ign) = self
                        .teams
                        .get(&slot_num)
                        .map(|t| (t.team_tag.clone(), t.player_igns[row_idx].clone()))
                        .unwrap_or_default();
                    anomalies_out.push(json!({
                        "type": "ANOMALY_ALERT",
                        "id": anom_id,
                        "anomalyId": anom_id,
                        "matchId": self.settings.match_id,
                        "slotNumber": anom.slot_number,
                        "rowIndex": anom.row_index,
                        "teamTag": team_tag,
                        "playerIgn": player_ign,
                        "previousValue": anom.previous_value,
                        "candidate1": anom.candidate_1_val,
                        "candidate1Val": anom.candidate_1_val,
                        "candidate1Score": anom.candidate_1_score,
                        "candidate2": anom.candidate_2_val,
                        "candidate2Val": anom.candidate_2_val,
                        "candidate2Score": anom.candidate_2_score,
                        "reason": anom.rejection_reason,
                        "rejectionReason": anom.rejection_reason,
                        "croppedRoiBase64": BASE64_STD.encode(&anom.cropped_roi_png),
                        "timestampMs": now_ms,
                    }));
                }

                if let Some((new_k, p_ign)) = row_confirmed_kill {
                    dirty = true;
                    if let Some(a) = anchor {
                        self.last_kill_at_ms[Self::anchor_index(a)] = now_ms;
                    }
                    // Hot Streak (4 / 6 / 8 kills milestones)
                    let milestone = [8u32, 6, 4].into_iter().find(|&m| new_k >= m).unwrap_or(0);
                    if milestone > 0 {
                        let should_fire = self
                            .teams
                            .get_mut(&slot_num)
                            .map(|t| {
                                if milestone > t.player_hot_tier[row_idx] {
                                    t.player_hot_tier[row_idx] = milestone;
                                    true
                                } else {
                                    false
                                }
                            })
                            .unwrap_or(false);
                        if should_fire {
                            let tag = self.teams.get(&slot_num).map(|t| t.team_tag.clone()).unwrap_or_default();
                            self.emit_and_record_event(
                                db,
                                &mut events,
                                "HOT_STREAK",
                                Some(slot_num),
                                Some(row_idx as i32),
                                format!("{milestone} ELIMS STREAK · {tag} {p_ign}"),
                                json!({ "kills": new_k, "tier": milestone, "player": p_ign }),
                                now_ms,
                            );
                        }
                    }
                }
            }

            // Elimination Turn-Queue Resolver (only after >=2 settled all-dimmed frames)
            if wipe_now {
                let elim_order = self.next_elim_order;
                self.next_elim_order += 1;
                let rank = (self.settings.total_teams - (elim_order - 1)).max(2);
                let pts = placement_points_for(&self.placement_table, rank);
                let tag = {
                    let team = self.teams.get_mut(&slot_num).expect("slot exists");
                    team.is_eliminated = true;
                    team.elim_queue_index = Some(elim_order);
                    team.placement_rank = Some(rank);
                    team.placement_points = pts;
                    team.team_tag.clone()
                };
                dirty = true;
                self.emit_and_record_event(
                    db,
                    &mut events,
                    "SQUAD_WIPE",
                    Some(slot_num),
                    None,
                    format!("SQUAD WIPED · {tag} (#{rank})"),
                    json!({ "rank": rank, "placementPoints": pts, "elimOrder": elim_order }),
                    now_ms,
                );
            }

            if dirty {
                if let Some(database) = db {
                    self.persist_team_row(database, slot_num);
                }
            }
        }

        // Top 4 Mode & WWCD detection
        let teams_alive = self.active_teams_alive();
        if teams_alive <= 4 && !self.top_4_triggered {
            self.top_4_triggered = true;
            dirty = true;
            self.emit_and_record_event(
                db,
                &mut events,
                "TOP_4_MODE",
                None,
                None,
                format!("TOP {teams_alive} ENDGAME"),
                json!({ "teamsAlive": teams_alive }),
                now_ms,
            );
        }
        if teams_alive == 1 && !self.wwcd_triggered {
            if let Some(winner_slot) = self
                .teams
                .values()
                .find(|t| !t.is_eliminated)
                .map(|t| t.slot_number)
            {
                self.wwcd_triggered = true;
                let pts = placement_points_for(&self.placement_table, 1);
                let tag = {
                    let w_team = self.teams.get_mut(&winner_slot).expect("winner exists");
                    w_team.placement_rank = Some(1);
                    w_team.placement_points = pts;
                    w_team.team_tag.clone()
                };
                dirty = true;
                if let Some(database) = db {
                    self.persist_team_row(database, winner_slot);
                }
                self.emit_and_record_event(
                    db,
                    &mut events,
                    "WWCD",
                    Some(winner_slot),
                    None,
                    format!("WINNER WINNER CHICKEN DINNER · {tag}"),
                    json!({ "rank": 1, "placementPoints": pts }),
                    now_ms,
                );
            }
        }

        if dirty {
            if let Some(database) = db {
                let _ = database.save_integrity_state(
                    &self.settings.match_id,
                    self.initial_players,
                    self.last_verified_remaining,
                    self.total_confirmed_kills,
                    self.non_kill_deaths,
                    self.unattributed_deaths,
                );
            }
        }

        let header_interrupt = remaining_dropped && self.total_confirmed_kills == prev_kills_total;
        if header_interrupt {
            self.last_header_interrupt = true;
            self.pending_non_kill_drop += (prev_remaining - self.last_verified_remaining).max(0);
        } else if self.total_confirmed_kills > prev_kills_total {
            self.pending_non_kill_drop = 0;
        }

        Ok(IngestFrameReport {
            dirty,
            digits_evaluated,
            events,
            anomalies: anomalies_out,
            teams_alive,
            header_interrupt,
        })
    }
}

pub struct IngestFrameReport {
    pub dirty: bool,
    pub digits_evaluated: usize,
    pub events: Vec<BroadcastSyntheticEvent>,
    pub anomalies: Vec<Value>,
    pub teams_alive: i32,
    #[allow(dead_code)]
    pub header_interrupt: bool,
}

pub fn parse_placement_table(raw_json: &str) -> Vec<i32> {
    serde_json::from_str::<Vec<i32>>(raw_json)
        .unwrap_or_else(|_| vec![10, 6, 5, 4, 3, 2, 1, 1, 0])
}

pub fn placement_points_for(table: &[i32], rank: i32) -> i32 {
    if rank <= 0 {
        return 0;
    }
    table.get((rank - 1) as usize).copied().unwrap_or(0)
}

fn compute_card_signature(
    frame: &RgbaImage,
    fw: u32,
    fh: u32,
    rx: f32,
    ry: f32,
    rw: f32,
    rh: f32,
) -> u64 {
    if fw == 0 || fh == 0 {
        return 0;
    }
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for sy in 0..8u32 {
        let ny = (ry + rh * ((sy as f32 + 0.5) / 8.0)).clamp(0.0, 0.999);
        let py = (ny * (fh as f32)) as u32;
        for sx in 0..8u32 {
            let nx = (rx + rw * ((sx as f32 + 0.5) / 8.0)).clamp(0.0, 0.999);
            let px = (nx * (fw as f32)) as u32;
            let p = frame.get_pixel(px.min(fw - 1), py.min(fh - 1));
            // Quantize slightly (>>3) to ignore tiny JPEG/encoder compression flicker
            let q = ((p[0] >> 3) as u64) ^ (((p[1] >> 3) as u64) << 5) ^ (((p[2] >> 3) as u64) << 10);
            hash ^= q;
            hash = hash.wrapping_mul(0x0100_0000_01b3);
        }
    }
    hash
}

pub fn format_standings_csv(rows: &[TeamLiveSnapshot]) -> String {
    let mut out = String::from("slot,rank,team_tag,team_name,alive_count,team_kills,placement_points,match_points,prior_overall_points,overall_points,is_eliminated,p1_ign,p1_kills,p2_ign,p2_kills,p3_ign,p3_kills,p4_ign,p4_kills\n");
    for r in rows {
        let esc = |s: &str| {
            if s.contains(',') || s.contains('"') {
                format!("\"{}\"", s.replace('"', "\"\""))
            } else {
                s.to_string()
            }
        };
        let rank_str = r.placement_rank.map(|v| v.to_string()).unwrap_or_default();
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\n",
            r.slot_number,
            rank_str,
            esc(&r.team_tag),
            esc(&r.team_name),
            r.alive_count,
            r.team_kills,
            r.placement_points,
            r.match_points,
            r.prior_overall_points,
            r.overall_points,
            if r.is_eliminated { 1 } else { 0 },
            esc(&r.player_igns[0]),
            r.player_kills[0],
            esc(&r.player_igns[1]),
            r.player_kills[1],
            esc(&r.player_igns[2]),
            r.player_kills[2],
            esc(&r.player_igns[3]),
            r.player_kills[3],
        ));
    }
    out
}

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineReplayReport {
    pub folder_path: String,
    pub frames_processed: usize,
    pub total_digits_evaluated: usize,
    pub total_inference_ms: f64,
    pub avg_inference_ms_per_frame: f64,
    pub confirmed_kills: i32,
    pub anomaly_count: usize,
    pub final_teams_alive: i32,
    pub final_remaining: i32,
    pub events: Vec<BroadcastSyntheticEvent>,
    pub leaderboard: Vec<TeamLiveSnapshot>,
}

/// Offline Golden Replay Benchmarker: feeds a folder of sequential scrim screenshots through the exact
/// `tract-onnx` + PUBG Physics pipeline cleanly at max CPU speed.
pub fn run_offline_replay_dir(
    folder_path: &str,
    match_id: &str,
    roi: &ScoreboardRoiConfig,
    loaded_model: std::sync::Arc<LoadedOnnxModel>,
    db: &BroadcastDb,
) -> Result<OfflineReplayReport, String> {
    let dir = Path::new(folder_path.trim());
    if !dir.is_dir() {
        return Err(format!("Folder replay tidak ditemui: {}", dir.display()));
    }

    let mut image_paths = Vec::new();
    for entry in std::fs::read_dir(dir).map_err(|e| format!("Gagal baca folder replay: {e}"))? {
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
            image_paths.push(path);
        }
    }
    image_paths.sort();
    if image_paths.is_empty() {
        return Err(format!("Tiada fail screenshot (.png/.jpg/.webp) di {}", dir.display()));
    }

    let settings = db.load_match_settings(match_id)?;
    let roster = db.list_lobby_roster(&settings.match_id)?;
    let mut sim_state = MatchState::new(settings, &roster);

    let mut total_digits = 0usize;
    let mut anomaly_count = 0usize;
    let mut all_events = Vec::new();
    let t0 = Instant::now();

    for (idx, path) in image_paths.iter().enumerate() {
        let img = load_file_rgba(&path.display().to_string())?;
        let sim_now_ms = 1_700_000_000_000u64 + (idx as u64) * 300;
        let report =
            sim_state.ingest_frame(&img, roi, &loaded_model, None, sim_now_ms, None)?;
        total_digits += report.digits_evaluated;
        anomaly_count += report.anomalies.len();
        all_events.extend(report.events);
    }

    let total_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let frames = image_paths.len();
    Ok(OfflineReplayReport {
        folder_path: dir.display().to_string(),
        frames_processed: frames,
        total_digits_evaluated: total_digits,
        total_inference_ms: (total_ms * 10.0).round() / 10.0,
        avg_inference_ms_per_frame: ((total_ms / frames.max(1) as f64) * 100.0).round() / 100.0,
        confirmed_kills: sim_state.total_confirmed_kills,
        anomaly_count,
        final_teams_alive: sim_state.active_teams_alive(),
        final_remaining: sim_state.last_verified_remaining,
        events: all_events,
        leaderboard: sim_state.sorted_leaderboard(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn match_state_roster_kills_death_lock_and_conservation_guards() {
        let mut settings = MatchSettingsRow::default_for("m-test");
        settings.total_teams = 2;
        settings.valid_slot_min = 3;
        settings.valid_slot_max = 4;

        let roster = vec![LobbyRosterEntry {
            match_id: "m-test".to_string(),
            slot_number: 3,
            row_index: 0,
            team_tag: "RYK".to_string(),
            team_name: "RYKHOR".to_string(),
            team_logo_path: String::new(),
            player_ign: "RYK_Ace".to_string(),
            prior_overall_points: 15,
        }];
        let mut st = MatchState::new(settings, &roster);
        assert_eq!(st.teams.get(&3).unwrap().team_tag, "RYK");
        assert_eq!(st.teams.get(&3).unwrap().player_igns[0], "RYK_Ace");

        // Manual override + monotonic snapshot math
        st.manual_override(3, Some([4, 2, 0, 0]), Some([true, false, false, false]), Some(false), None)
            .unwrap();
        let lb = st.sorted_leaderboard();
        assert_eq!(lb[0].slot_number, 3);
        assert_eq!(lb[0].team_kills, 6);
        assert_eq!(lb[0].overall_points, 15 + 6);

        // Phase 8: Anomaly kill resolution bypasses Monotonic Guard + Finalize Match locks WWCD & CSV
        st.resolve_anomaly_kill_override(3, 0, 2, None).unwrap();
        assert_eq!(st.teams.get(&3).unwrap().player_kills[0], 2);
        assert_eq!(st.total_confirmed_kills, 4);

        let (events, export) = st.finalize_match(None, 1_700_000_000_000);
        assert!(st.finalized);
        assert_eq!(export.get("wwcdTag").and_then(|v| v.as_str()), Some("S04"));
        assert!(events.iter().any(|e| e.event_type == "WWCD"));
        let csv = export.get("csv").and_then(|v| v.as_str()).unwrap_or("");
        assert!(csv.contains("RYK") && csv.contains("RYK_Ace"));
    }

    #[test]
    fn alive_zone_plan_skips_dead_mid_and_locks_single_living_zone() {
        let settings = MatchSettingsRow::default_for("m-zone");
        let mut st = MatchState::new(settings, &[]);
        st.header_teams_alive = 4;
        // Eliminate everyone except slots #3, #4 (TOP) and #17, #18 (BOTTOM)
        for slot in 3..=22 {
            let alive = matches!(slot, 3 | 4 | 17 | 18);
            st.manual_override(slot, Some([0, 0, 0, 0]), Some([alive; 4]), Some(!alive), None).unwrap();
        }
        // Learn realistic GameLoop zones
        for s in 3..=11 { st.record_slot_in_anchor(ScrollAnchor::Top, s); }
        for s in 9..=17 { st.record_slot_in_anchor(ScrollAnchor::Mid, s); }
        for s in 14..=22 { st.record_slot_in_anchor(ScrollAnchor::Bottom, s); }

        // Split TOP + BOTTOM -> MID must be skipped completely!
        let plan_split = st.compute_alive_zone_plan(1000);
        assert_eq!(plan_split.active_anchors, vec![ScrollAnchor::Top, ScrollAnchor::Bottom]);
        assert!(plan_split.radar.skipped_mid);
        assert_eq!(plan_split.locked_anchor, None);

        // Eliminate #3 and #4 -> only #17 & #18 remain -> True Single-Zone Lock on BOTTOM (NOT TOP!)
        st.header_teams_alive = 2;
        st.manual_override(3, Some([0, 0, 0, 0]), Some([false; 4]), Some(true), None).unwrap();
        st.manual_override(4, Some([0, 0, 0, 0]), Some([false; 4]), Some(true), None).unwrap();
        let plan_bot = st.compute_alive_zone_plan(2000);
        assert_eq!(plan_bot.active_anchors, vec![ScrollAnchor::Bottom]);
        assert_eq!(plan_bot.locked_anchor, Some(ScrollAnchor::Bottom));

        // Header mismatch safety sweep: header claims 3 teams alive but only 2 known -> sweep all 3 anchors
        st.header_teams_alive = 3;
        let plan_safe = st.compute_alive_zone_plan(3000);
        assert!(plan_safe.safety_sweep_active);
        assert_eq!(plan_safe.active_anchors, vec![ScrollAnchor::Top, ScrollAnchor::Mid, ScrollAnchor::Bottom]);
    }

    #[test]
    fn weighted_voting_self_corrects_out_team_before_finalize() {
        let tmp = std::env::temp_dir().join(format!(
            "scrimhub_vote_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let db = BroadcastDb::open_in_dir(&tmp).expect("open temp db");
        let mut settings = MatchSettingsRow::default_for("m-vote");
        settings.total_teams = 4;
        settings.valid_slot_min = 3;
        settings.valid_slot_max = 6;
        let mut st = MatchState::new(settings, &[]);
        st.initial_players = 40;
        st.last_verified_remaining = 20; // 20 deaths headroom

        // Mark slot #3 OUT with an earlier noisy kill count (7)
        st.manual_override(3, Some([7, 0, 0, 0]), Some([false; 4]), Some(true), Some(&db)).unwrap();

        // 1 weak noisy read of 7 (conf 0.65), then 2 strong reads of 10 (conf 0.96, 0.98)
        let _ = st.record_kill_vote_and_apply(3, 0, 1, 7, 0.65, 40.0, 1000, Some(&db));
        let (u2, _) = st.record_kill_vote_and_apply(3, 0, 2, 10, 0.96, 40.0, 1300, Some(&db));
        assert!(u2.is_none()); // needs >= 2 votes
        let (u3, a3) = st.record_kill_vote_and_apply(3, 0, 3, 10, 0.98, 40.0, 1600, Some(&db));
        assert_eq!(u3, Some(10));
        assert!(a3.is_none());
        assert_eq!(st.teams.get(&3).unwrap().player_kills[0], 10);

        // Verify vote window persisted in SQLite
        let rows = db.list_kill_votes_for_row("m-vote", 3, 0).unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[2].predicted_kills, 10);

        // Once finalized, OUT team can no longer self-correct
        let _ = st.finalize_match(Some(&db), 2000);
        let (u4, _) = st.record_kill_vote_and_apply(3, 0, 4, 15, 0.99, 40.0, 2300, Some(&db));
        assert!(u4.is_none());
        assert_eq!(st.teams.get(&3).unwrap().player_kills[0], 10);

        drop(db);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn max_row_luma_guard_blocks_wipe_when_one_player_alive_and_requires_two_dim_frames() {
        let mut settings = MatchSettingsRow::default_for("m-luma");
        settings.total_teams = 2;
        settings.valid_slot_min = 3;
        settings.valid_slot_max = 4;
        let mut st = MatchState::new(settings, &[]);

        // 3 rows dimmed (45), 1 row bright (190) WITH false 1-frame Elims badge -> CANNOT wipe!
        let w1 = st.evaluate_team_alive_guard(3, [45.0, 42.0, 48.0, 190.0], 85.0, true);
        let w2 = st.evaluate_team_alive_guard(3, [45.0, 42.0, 48.0, 190.0], 85.0, true);
        assert!(!w1 && !w2);
        assert_eq!(st.teams.get(&3).unwrap().alive_mask, [false, false, false, true]);
        assert!(!st.teams.get(&3).unwrap().is_eliminated);

        // All 4 rows dimmed for frame 1 -> still NOT wiped (requires >= 2 consecutive settled frames)
        let d1 = st.evaluate_team_alive_guard(3, [45.0, 42.0, 48.0, 40.0], 85.0, false);
        assert!(!d1);
        // Frame 2 all dimmed -> NOW eligible for SQUAD_WIPE
        let d2 = st.evaluate_team_alive_guard(3, [45.0, 42.0, 48.0, 40.0], 85.0, false);
        assert!(d2);
    }

    #[test]
    fn soft_bayesian_conservation_allows_zone_deaths_and_blocks_negative_spike_after_hold() {
        let mut settings = MatchSettingsRow::default_for("m-cons");
        settings.total_teams = 2;
        settings.valid_slot_min = 3;
        settings.valid_slot_max = 4;
        settings.debounce_frames = 2;
        let mut st = MatchState::new(settings, &[]);
        st.initial_players = 20;
        st.last_verified_remaining = 15; // 5 total deaths

        // 3 confirmed kills -> unattributed_deaths = 5 - 3 = 2 (>= 0, zone/fall deaths allowed)
        let _ = st.record_kill_vote_and_apply(3, 0, 1, 3, 0.95, 190.0, 1000, None);
        let (k_ok, a_ok) = st.record_kill_vote_and_apply(3, 0, 2, 3, 0.96, 190.0, 1300, None);
        assert_eq!(k_ok, Some(3));
        assert!(a_ok.is_none());
        assert_eq!(st.unattributed_deaths, 2);

        // Spike candidate to 8 kills -> proposed_unattributed = 5 - 8 = -3 (< 0)
        // First 2 frames inside 1.5s hold window -> held silently
        let _ = st.record_kill_vote_and_apply(3, 0, 3, 8, 0.96, 190.0, 2000, None);
        let (k_hold, a_hold) = st.record_kill_vote_and_apply(3, 0, 4, 8, 0.96, 190.0, 2400, None);
        assert!(k_hold.is_none());
        assert!(a_hold.is_none());
        assert_eq!(st.teams.get(&3).unwrap().player_kills[0], 3);

        // After 1500ms still negative -> rejected + CONSERVATION_VIOLATION anomaly emitted
        let (k_rej, a_rej) = st.record_kill_vote_and_apply(3, 0, 5, 8, 0.96, 190.0, 4100, None);
        assert!(k_rej.is_none());
        let anom = a_rej.expect("conservation anomaly emitted after 1.5s hold");
        assert!(anom.rejection_reason.contains("CONSERVATION_VIOLATION"));
        assert_eq!(st.teams.get(&3).unwrap().player_kills[0], 3);

        // Alive-Floor guard: header claiming 1 team alive when 2 alive cards visible MUST be rejected
        st.header_teams_alive = 2;
        assert!(!st.apply_header_teams_alive(1, 2));
        assert_eq!(st.header_teams_alive, 2);
        assert!(st.apply_header_teams_alive(2, 2));
    }

    #[test]
    fn test_state_rev_and_manual_override_decrements_u_locked() {
        let settings = MatchSettingsRow::default_for("rev-test");
        let mut ms = MatchState::new(settings, &[]);
        ms.physics.confirmed_non_kill_deaths = 3;
        let rev0 = ms.state_rev;
        ms.manual_override(3, Some([1, 0, 0, 0]), None, None, None).unwrap();
        assert!(ms.state_rev > rev0);
        assert_eq!(ms.physics.confirmed_non_kill_deaths, 2);
        let tick = ms.build_broadcast_tick(Vec::new(), false, 5_000);
        assert_eq!(tick.get("stateRev").and_then(|v| v.as_u64()), Some(ms.state_rev));
    }
}
