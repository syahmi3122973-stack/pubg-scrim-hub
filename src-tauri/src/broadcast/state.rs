use std::collections::{BTreeMap, HashMap};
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
    BroadcastDb, LiveTeamStateDbRow, LobbyRosterEntry, MatchSettingsRow, NewVisionAnomaly,
};
use crate::broadcast::inference::{infer_number_from_tensors, LoadedOnnxModel, MultiDigitOutcome};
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

#[derive(Debug, Clone)]
struct RowConsensusTracker {
    dim_streak: u32,
    bright_streak: u32,
    locked_dead: bool,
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
            pending_kill_val: None,
            pending_kill_streak: 0,
            conservation_hold_since_ms: None,
            low_conf_since_ms: None,
            last_anomaly_logged_ms: None,
        }
    }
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

pub struct MatchState {
    pub settings: MatchSettingsRow,
    pub placement_table: Vec<i32>,
    teams: BTreeMap<i32, TeamInternalState>,
    pub initial_players: i32,
    pub last_verified_remaining: i32,
    pub header_teams_alive: i32,
    pub total_confirmed_kills: i32,
    pub non_kill_deaths: i32,
    pub next_elim_order: i32,
    pub first_blood_awarded: bool,
    pub top_4_triggered: bool,
    pub wwcd_triggered: bool,
    pub finalized: bool,
    pub broadcast_seq: u64,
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
        Self {
            header_teams_alive: settings.total_teams,
            initial_players: init_players,
            last_verified_remaining: init_players,
            settings,
            placement_table,
            teams,
            total_confirmed_kills: 0,
            non_kill_deaths: 0,
            next_elim_order: 1,
            first_blood_awarded: false,
            top_4_triggered: false,
            wwcd_triggered: false,
            finalized: false,
            broadcast_seq: 0,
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

    pub fn build_broadcast_tick(
        &mut self,
        events: Vec<BroadcastSyntheticEvent>,
        endgame_locked: bool,
        now_ms: u64,
    ) -> Value {
        self.broadcast_seq += 1;
        let teams_alive = self.active_teams_alive();
        let endgame = endgame_locked || teams_alive <= 9;
        let ui_mode = if teams_alive > 0 && teams_alive <= 4 {
            "TOP_4_ENDGAME"
        } else {
            "SIDEBAR"
        };
        json!({
            "type": "BROADCAST_TICK",
            "seq": self.broadcast_seq,
            "timestampMs": now_ms,
            "matchId": self.settings.match_id,
            "teamsAlive": teams_alive,
            "playersRemaining": self.last_verified_remaining,
            "totalConfirmedKills": self.total_confirmed_kills,
            "endgameLocked": endgame,
            "matchFinalized": self.finalized,
            "uiMode": ui_mode,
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
            team.player_kills = pk;
            for r in 0..4 {
                team.trackers[r].pending_kill_val = None;
                team.trackers[r].pending_kill_streak = 0;
                team.trackers[r].conservation_hold_since_ms = None;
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
            );
        }
        Ok(())
    }

    fn recompute_global_kills(&mut self) {
        self.total_confirmed_kills = self.teams.values().map(|t| t.team_kills() as i32).sum();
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

        // 1. Header Remaining & Team count inference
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
                        self.last_verified_remaining = rem_i32;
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
                let tc_i32 = tc_val as i32;
                if (1..=32).contains(&tc_i32)
                    && (self.settings.recall_enabled || tc_i32 <= self.header_teams_alive)
                {
                    self.header_teams_alive = tc_i32;
                    dirty = true;
                }
            }
        }

        // 2. Segment 9 cards (SLOT + KILL_HEADER)
        let seg = segment_scoreboard_digits(frame, roi)?;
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

            for row_idx in 0..4usize {
                let row_crops = kill_by_card_row.get(&(card_idx, row_idx));
                let is_dimmed = row_crops
                    .and_then(|v| v.first())
                    .map(|c| c.is_dimmed_row)
                    .unwrap_or(false);

                // Extract kill prediction first (outside &mut borrow)
                let kill_outcome = if let Some(rc) = row_crops {
                    digits_evaluated += rc.len();
                    let inputs: Vec<(Vec<f32>, String)> = rc
                        .iter()
                        .map(|c| (c.tensor_f32.clone(), c.raw_crop_base64.clone()))
                        .collect();
                    Some(infer_number_from_tensors(model, &inputs, min_conf, min_margin)?)
                } else {
                    None
                };

                // Apply 2-Frame Death Lock, 3-Frame Kill Consensus, Monotonic Guard & Conservation Law
                let mut row_confirmed_kill: Option<(u32, String)> = None;
                let mut row_anomaly: Option<NewVisionAnomaly> = None;
                let mut row_need_persist = false;

                {
                    let recall = self.settings.recall_enabled;
                    let debounce = self.settings.debounce_frames.max(1) as u32;
                    let max_possible_kills =
                        (self.initial_players - self.last_verified_remaining).max(0);
                    let current_total_kills = self.total_confirmed_kills;

                    let team = self.teams.get_mut(&slot_num).expect("slot verified above");
                    let tracker = &mut team.trackers[row_idx];

                    // A) 2-Frame Death Lock
                    if is_dimmed {
                        tracker.dim_streak += 1;
                        tracker.bright_streak = 0;
                        if tracker.dim_streak >= 2 && team.alive_mask[row_idx] {
                            team.alive_mask[row_idx] = false;
                            if !recall {
                                tracker.locked_dead = true;
                            }
                            row_need_persist = true;
                        }
                    } else if row_crops.is_some() {
                        tracker.bright_streak += 1;
                        tracker.dim_streak = 0;
                        if recall && tracker.locked_dead && tracker.bright_streak >= 2 {
                            tracker.locked_dead = false;
                            team.alive_mask[row_idx] = true;
                            row_need_persist = true;
                        }
                    }

                    // B) Kill Inference + Consensus + Monotonic + Conservation
                    if let Some(outcome) = kill_outcome {
                        match outcome {
                            MultiDigitOutcome::Rejected {
                                reason,
                                cand,
                                crop_png_base64,
                            } => {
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
                                tracker.low_conf_since_ms = None;
                                let old_k = team.player_kills[row_idx];
                                // Monotonic Kill Guard
                                if cand_k > old_k {
                                    if tracker.pending_kill_val == Some(cand_k) {
                                        tracker.pending_kill_streak += 1;
                                    } else {
                                        tracker.pending_kill_val = Some(cand_k);
                                        tracker.pending_kill_streak = 1;
                                        tracker.conservation_hold_since_ms = None;
                                    }

                                    // 3-Frame Kill Consensus
                                    if tracker.pending_kill_streak >= debounce {
                                        let proposed_total =
                                            current_total_kills - (old_k as i32) + (cand_k as i32);
                                        if !recall && proposed_total > max_possible_kills {
                                            // Global Kill Conservation Law with 1.5s pending buffer
                                            let held_since = *tracker
                                                .conservation_hold_since_ms
                                                .get_or_insert(now_ms);
                                            let cooled = tracker
                                                .last_anomaly_logged_ms
                                                .is_none_or(|t| now_ms.saturating_sub(t) >= 5000);
                                            if now_ms.saturating_sub(held_since) >= 1500 && cooled {
                                                tracker.last_anomaly_logged_ms = Some(now_ms);
                                                tracker.pending_kill_val = None;
                                                tracker.pending_kill_streak = 0;
                                                tracker.conservation_hold_since_ms = None;
                                                let png_bytes = row_crops
                                                    .and_then(|v| v.first())
                                                    .and_then(|c| BASE64_STD.decode(&c.raw_crop_base64).ok())
                                                    .unwrap_or_default();
                                                row_anomaly = Some(NewVisionAnomaly {
                                                    match_id: self.settings.match_id.clone(),
                                                    slot_number: Some(slot_num),
                                                    row_index: Some(row_idx as i32),
                                                    previous_value: Some(old_k as i32),
                                                    candidate_1_val: Some(cand_k as i32),
                                                    candidate_1_score: Some(cand.top1_prob),
                                                    candidate_2_val: Some(cand.top2_class as i32),
                                                    candidate_2_score: Some(cand.top2_prob),
                                                    rejection_reason: format!(
                                                        "CONSERVATION_VIOLATION ({proposed_total} > {max_possible_kills})"
                                                    ),
                                                    cropped_roi_png: png_bytes,
                                                });
                                            }
                                        } else {
                                            team.player_kills[row_idx] = cand_k;
                                            tracker.pending_kill_val = None;
                                            tracker.pending_kill_streak = 0;
                                            tracker.conservation_hold_since_ms = None;
                                            let p_ign = team.player_igns[row_idx].clone();
                                            row_confirmed_kill = Some((cand_k, p_ign));
                                            row_need_persist = true;
                                        }
                                    }
                                } else {
                                    tracker.pending_kill_val = None;
                                    tracker.pending_kill_streak = 0;
                                    tracker.conservation_hold_since_ms = None;
                                }
                            }
                            MultiDigitOutcome::Empty => {
                                tracker.low_conf_since_ms = None;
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
                    let was_zero = !self.first_blood_awarded && self.total_confirmed_kills == 0;
                    self.recompute_global_kills();
                    if was_zero && self.total_confirmed_kills > 0 {
                        self.first_blood_awarded = true;
                        let tag = self.teams.get(&slot_num).map(|t| t.team_tag.clone()).unwrap_or_default();
                        self.emit_and_record_event(
                            db,
                            &mut events,
                            "FIRST_BLOOD",
                            Some(slot_num),
                            Some(row_idx as i32),
                            format!("FIRST BLOOD · {tag} {p_ign}"),
                            json!({ "kills": new_k, "player": p_ign }),
                            now_ms,
                        );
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

                if row_need_persist {
                    dirty = true;
                }
            }

            // Elimination Turn-Queue Resolver
            let wipe_now = {
                let team = self.teams.get(&slot_num).expect("slot exists");
                !team.is_eliminated && team.alive_mask.iter().all(|&a| !a)
            };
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
                );
            }
        }

        Ok(IngestFrameReport {
            dirty,
            digits_evaluated,
            events,
            anomalies: anomalies_out,
            teams_alive,
        })
    }
}

pub struct IngestFrameReport {
    pub dirty: bool,
    pub digits_evaluated: usize,
    pub events: Vec<BroadcastSyntheticEvent>,
    pub anomalies: Vec<Value>,
    pub teams_alive: i32,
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
}
