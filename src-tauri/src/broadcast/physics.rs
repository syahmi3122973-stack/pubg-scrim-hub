use std::collections::{BTreeMap, VecDeque};

use serde::{Deserialize, Serialize};

use crate::broadcast::db::BroadcastDb;

pub const AFTERLIFE_WATCH_MS: u64 = 60_000;
pub const INITIAL_PLAYER_LOCK_MS: u64 = 15_000;
pub const CEILING_BUFFER_MS: u64 = 2_500;
pub const CEILING_BUFFER_SLACK: i32 = 4;
pub const VOTE_WINDOW_CAP: usize = 5;
pub const ALIVE_LUMA_THRESHOLD: f32 = 165.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AdbDirective {
    Phase1CompleteSweep,
    HoldOnDoubt,
    AlivePrioritySweep,
    UrgentBottomDip,
    AfterlifeCheckDip,
    ReanchorAndCalibrateMid,
    EndgameLock,
    ResultHandoff,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AfterlifeWatchEntry {
    pub slot: i32,
    pub wiped_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowObservation {
    pub player_uid: String,
    pub tess_kills: Option<i32>,
    pub onnx_kills: Option<i32>,
    pub onnx_conf: Option<f32>,
    pub row_max_luma: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardObservation {
    pub slot: i32,
    pub is_dimmed: bool,
    pub has_elims_badge: bool,
    #[serde(default)]
    pub shifted_frame_suspect: bool,
    #[serde(default)]
    pub rows: Vec<RowObservation>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObserveBatchRequest {
    pub match_id: Option<String>,
    pub zone: Option<String>,
    pub sweep_seq: Option<u64>,
    pub sim_now_ms: Option<u64>,
    pub full_sweep_completed: Option<bool>,
    pub phase1_complete: Option<bool>,
    pub is_post_match_result: Option<bool>,
    pub remaining_players: Option<i32>,
    pub remaining_teams: Option<i32>,
    pub recall_enabled: Option<bool>,
    pub slot_disappeared_from_top_mid: Option<bool>,
    pub cards: Vec<CardObservation>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommittedSlotUpdate {
    pub slot: i32,
    pub team_kills: i32,
    pub is_eliminated: bool,
    pub player_kills: BTreeMap<String, i32>,
    pub afterlife_watch: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnomalyNotice {
    pub slot: i32,
    pub player_uid: String,
    pub candidate_kills: i32,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObserveBatchResponse {
    pub ok: bool,
    pub directive: AdbDirective,
    pub hold_ms: u64,
    pub initial_players: i32,
    pub last_verified_remaining: i32,
    pub total_confirmed_kills: i32,
    pub pending_unattributed_deaths: i32,
    pub confirmed_non_kill_deaths: i32,
    pub strict_ceiling: i32,
    pub afterlife_watch: Vec<AfterlifeWatchEntry>,
    pub committed_slots: Vec<CommittedSlotUpdate>,
    pub anomalies: Vec<AnomalyNotice>,
}

#[derive(Debug, Clone)]
struct PlayerVoteSample {
    kills: i32,
    weight: f32,
}

#[derive(Debug, Clone, Default)]
struct PendingCeilingHold {
    candidate_kills: i32,
    started_at_ms: u64,
}

#[derive(Debug, Clone, Default)]
struct PlayerRuntime {
    committed_kills: i32,
    window: VecDeque<PlayerVoteSample>,
    ceiling_hold: Option<PendingCeilingHold>,
}

#[derive(Debug, Clone)]
pub struct PubgPhysicsBrain {
    pub match_id: String,
    pub started_at_ms: Option<u64>,
    pub initial_players: i32,
    pub last_verified_remaining: i32,
    pub last_teams_alive: i32,
    pub recall_enabled: bool,
    pub pending_unattributed_deaths: i32,
    pub pending_drop_at_ms: Option<u64>,
    pub pending_recorded_sweep: u64,
    pub confirmed_non_kill_deaths: i32, // U_locked
    pub last_full_sweep_seq: u64,
    pub afterlife_watch: Vec<AfterlifeWatchEntry>,
    pub last_seen_at_ms: BTreeMap<i32, u64>,
    players: BTreeMap<(i32, String), PlayerRuntime>,
    eliminated_slots: BTreeMap<i32, bool>,
}

impl PubgPhysicsBrain {
    pub fn new(match_id: &str) -> Self {
        Self {
            match_id: match_id.to_string(),
            started_at_ms: None,
            initial_players: 0,
            last_verified_remaining: 0,
            last_teams_alive: 20,
            recall_enabled: false,
            pending_unattributed_deaths: 0,
            pending_drop_at_ms: None,
            pending_recorded_sweep: 0,
            confirmed_non_kill_deaths: 0,
            last_full_sweep_seq: 0,
            afterlife_watch: Vec::new(),
            last_seen_at_ms: BTreeMap::new(),
            players: BTreeMap::new(),
            eliminated_slots: BTreeMap::new(),
        }
    }

    /// Returns true when every currently alive slot and every slot in afterlife_watch
    /// has been observed strictly after `drop_at_ms + 300ms`.
    pub fn all_required_slots_seen_after_drop(&self, drop_at_ms: u64) -> bool {
        let threshold = drop_at_ms.saturating_add(300);
        let required: Vec<i32> = self
            .eliminated_slots
            .iter()
            .filter(|(slot, &is_elim)| !is_elim || self.is_slot_in_afterlife_watch(**slot, threshold))
            .map(|(slot, _)| *slot)
            .collect();
        if required.is_empty() {
            return false;
        }
        required
            .into_iter()
            .all(|s| self.last_seen_at_ms.get(&s).copied().unwrap_or(0) > threshold)
    }

    pub fn total_confirmed_kills(&self) -> i32 {
        self.players.values().map(|p| p.committed_kills).sum()
    }

    pub fn strict_ceiling(&self) -> i32 {
        if self.initial_players <= 0 {
            return i32::MAX / 2;
        }
        if self.recall_enabled {
            return (self.initial_players + 40).max(40);
        }
        let drops = (self.initial_players - self.last_verified_remaining).max(0);
        (drops - self.confirmed_non_kill_deaths).max(0)
    }

    pub fn prune_afterlife_watch(&mut self, now_ms: u64) {
        self.afterlife_watch
            .retain(|e| now_ms.saturating_sub(e.wiped_at_ms) < AFTERLIFE_WATCH_MS);
    }

    pub fn is_slot_in_afterlife_watch(&self, slot: i32, now_ms: u64) -> bool {
        self.afterlife_watch
            .iter()
            .any(|e| e.slot == slot && now_ms.saturating_sub(e.wiped_at_ms) < AFTERLIFE_WATCH_MS)
    }

    /// Manual +1 override from /deck: decrements U_locked when accounting for a late afterlife kill.
    pub fn apply_manual_delta(&mut self, slot: i32, player_uid: &str, delta: i32) {
        let entry = self
            .players
            .entry((slot, player_uid.to_string()))
            .or_default();
        entry.committed_kills = (entry.committed_kills + delta).max(0);
        entry.ceiling_hold = None;
        entry.window.clear();
        if delta > 0 && self.confirmed_non_kill_deaths > 0 {
            self.confirmed_non_kill_deaths = (self.confirmed_non_kill_deaths - delta).max(0);
        }
    }

    /// 2-Pass Kill Cross-Check weights (Tesseract x pubg_digits_v2.onnx).
    pub fn vote_weight_for_row(
        tess_kills: Option<i32>,
        onnx_kills: Option<i32>,
    ) -> (Option<i32>, f32, bool) {
        match (tess_kills, onnx_kills) {
            (Some(t), Some(o)) if t == o => (Some(t), 1.5, true),
            (Some(t), Some(_o)) => (Some(t), 0.6, false),
            (Some(t), None) => (Some(t), 1.0, false),
            (None, Some(o)) => (Some(o), 1.0, false),
            (None, None) => (None, 0.0, false),
        }
    }

    pub fn process_observe(
        &mut self,
        req: &ObserveBatchRequest,
        now_ms: u64,
        db: Option<&BroadcastDb>,
    ) -> ObserveBatchResponse {
        if let Some(mid) = &req.match_id {
            if !mid.trim().is_empty() {
                self.match_id = mid.trim().to_string();
            }
        }
        if let Some(rc) = req.recall_enabled {
            self.recall_enabled = rc;
        }
        let effective_now_ms = req.sim_now_ms.unwrap_or(now_ms);
        if self.started_at_ms.is_none() {
            self.started_at_ms = Some(effective_now_ms);
        }
        self.prune_afterlife_watch(effective_now_ms);

        let sweep_seq = req.sweep_seq.unwrap_or(self.last_full_sweep_seq);
        let prev_rem = self.last_verified_remaining;
        let prev_teams = self.last_teams_alive;
        let elim_count = self.eliminated_slots.values().filter(|&&e| e).count();
        let mut any_rem_dropped = false;
        let mut any_team_dropped = false;

        // 15-Second Initial Player Lock (P_0): track max observed Remaining while elimSquads == 0
        if let Some(rem) = req.remaining_players.filter(|&n| (1..=100).contains(&n)) {
            let elapsed = effective_now_ms.saturating_sub(self.started_at_ms.unwrap_or(effective_now_ms));
            if self.initial_players == 0 {
                self.initial_players = rem;
                self.last_verified_remaining = rem;
            } else if elapsed <= INITIAL_PLAYER_LOCK_MS && elim_count == 0 && rem > self.initial_players {
                self.initial_players = rem;
                self.last_verified_remaining = rem;
            } else if self.recall_enabled {
                if rem < self.last_verified_remaining {
                    any_rem_dropped = true;
                }
                self.last_verified_remaining = rem;
            } else {
                // Alive-floor guard: Remaining cannot exceed current alive count nor jump sharply up
                let visible_alive_players: i32 = req
                    .cards
                    .iter()
                    .flat_map(|c| c.rows.iter())
                    .filter(|r| r.row_max_luma >= ALIVE_LUMA_THRESHOLD)
                    .count() as i32;
                let guarded_rem = rem.max(visible_alive_players);
                if guarded_rem < self.last_verified_remaining {
                    let delta_rem = self.last_verified_remaining - guarded_rem;
                    self.last_verified_remaining = guarded_rem;
                    any_rem_dropped = true;
                    // Queue any deaths not yet matched by immediate kills into pending_unattributed_deaths
                    let drops = (self.initial_players - self.last_verified_remaining).max(0);
                    let accounted = self.total_confirmed_kills() + self.confirmed_non_kill_deaths;
                    let slack = (drops - accounted).max(0);
                    if slack > 0 && delta_rem > 0 {
                        self.pending_unattributed_deaths = slack;
                        self.pending_recorded_sweep = sweep_seq;
                        if self.pending_drop_at_ms.is_none() {
                            self.pending_drop_at_ms = Some(effective_now_ms);
                        }
                    }
                }
            }
        }

        if let Some(teams) = req.remaining_teams.filter(|&n| (1..=25).contains(&n)) {
            if prev_teams > 0 && teams < prev_teams {
                any_team_dropped = true;
            }
            if self.recall_enabled || teams <= self.last_teams_alive || self.last_teams_alive == 0 {
                self.last_teams_alive = teams;
            }
        }

        let mut any_doubt = false;
        let mut any_shift_on_mid = false;
        let mut committed_slots = Vec::new();
        let mut anomalies = Vec::new();

        for card in &req.cards {
            if card.shifted_frame_suspect {
                if req.zone.as_deref().unwrap_or("").eq_ignore_ascii_case("mid") {
                    any_shift_on_mid = true;
                }
                continue;
            }

            self.last_seen_at_ms.insert(card.slot, effective_now_ms);

            // Per-row alive guard: if ANY row is bright white, forbid SQUAD_WIPE even if Elims badge flickers
            let any_row_alive = card
                .rows
                .iter()
                .any(|r| r.row_max_luma >= ALIVE_LUMA_THRESHOLD);
            let was_elim = *self.eliminated_slots.get(&card.slot).unwrap_or(&false);
            let now_elim = if any_row_alive {
                false
            } else if card.is_dimmed && card.has_elims_badge {
                true
            } else {
                was_elim && !self.recall_enabled
            };
            if !was_elim && now_elim {
                self.afterlife_watch.push(AfterlifeWatchEntry {
                    slot: card.slot,
                    wiped_at_ms: effective_now_ms,
                });
            }
            self.eliminated_slots.insert(card.slot, now_elim);

            let allow_afterlife = self.is_slot_in_afterlife_watch(card.slot, effective_now_ms);
            let mut slot_player_kills = BTreeMap::new();

            for row in &card.rows {
                let (cand_opt, weight, agreed) =
                    Self::vote_weight_for_row(row.tess_kills, row.onnx_kills);
                let Some(cand) = cand_opt else {
                    continue;
                };
                if !agreed && row.tess_kills.is_some() && row.onnx_kills.is_some() {
                    any_doubt = true;
                }

                if let Some(database) = db {
                    let _ = database.record_player_kill_vote(
                        &self.match_id,
                        card.slot,
                        &row.player_uid,
                        sweep_seq as i64,
                        row.tess_kills,
                        row.onnx_kills,
                        row.onnx_conf.map(|c| c as f64),
                        agreed,
                        row.row_max_luma as f64,
                    );
                }

                let key = (card.slot, row.player_uid.clone());
                let cur_total_kills = self.total_confirmed_kills();
                let ceiling = self.strict_ceiling();
                let runtime = self.players.entry(key).or_default();

                runtime.window.push_back(PlayerVoteSample {
                    kills: cand,
                    weight,
                });
                if runtime.window.len() > VOTE_WINDOW_CAP {
                    runtime.window.pop_front();
                }

                let sum_w: f32 = runtime
                    .window
                    .iter()
                    .filter(|s| s.kills == cand)
                    .map(|s| s.weight)
                    .sum();
                let delta = cand - runtime.committed_kills;
                let needed_w = if delta == 1 && agreed && !now_elim {
                    1.5
                } else if !agreed {
                    2.4
                } else {
                    2.0
                };

                if delta > 0 {
                    // OUT card can only gain kills while in 60s Afterlife Watch (unless recall)
                    if now_elim && !allow_afterlife && !self.recall_enabled {
                        slot_player_kills.insert(row.player_uid.clone(), runtime.committed_kills);
                        continue;
                    }
                    let projected_total = cur_total_kills + delta;
                    if projected_total <= ceiling {
                        if sum_w >= needed_w {
                            runtime.committed_kills = cand;
                            runtime.ceiling_hold = None;
                            runtime.window.clear();
                            if self.pending_unattributed_deaths > 0 {
                                self.pending_unattributed_deaths =
                                    (self.pending_unattributed_deaths - delta).max(0);
                            }
                        } else {
                            any_doubt = true;
                        }
                    } else if projected_total <= ceiling + CEILING_BUFFER_SLACK {
                        // 2.5s delayed-commit buffer (never leaks to OBS before Remaining catches up)
                        any_doubt = true;
                        match &runtime.ceiling_hold {
                            Some(h) if h.candidate_kills == cand => {
                                if effective_now_ms.saturating_sub(h.started_at_ms) >= CEILING_BUFFER_MS {
                                    anomalies.push(AnomalyNotice {
                                        slot: card.slot,
                                        player_uid: row.player_uid.clone(),
                                        candidate_kills: cand,
                                        reason: format!(
                                            "CEILING_BUFFER_EXPIRED ({projected_total} > {ceiling})"
                                        ),
                                    });
                                    runtime.ceiling_hold = None;
                                    runtime.window.clear();
                                }
                            }
                            _ => {
                                runtime.ceiling_hold = Some(PendingCeilingHold {
                                    candidate_kills: cand,
                                    started_at_ms: effective_now_ms,
                                });
                            }
                        }
                    } else {
                        anomalies.push(AnomalyNotice {
                            slot: card.slot,
                            player_uid: row.player_uid.clone(),
                            candidate_kills: cand,
                            reason: format!(
                                "ABOVE_CEILING_HARD ({projected_total} > {ceiling}+{CEILING_BUFFER_SLACK})"
                            ),
                        });
                    }
                } else if delta < 0 && agreed && sum_w >= 2.5 {
                    runtime.committed_kills = cand;
                    runtime.ceiling_hold = None;
                    runtime.window.clear();
                } else if delta == 0 {
                    runtime.ceiling_hold = None;
                }
                slot_player_kills.insert(row.player_uid.clone(), runtime.committed_kills);
            }

            let team_kills: i32 = slot_player_kills.values().sum();
            committed_slots.push(CommittedSlotUpdate {
                slot: card.slot,
                team_kills,
                is_eliminated: now_elim,
                player_kills: slot_player_kills,
                afterlife_watch: allow_afterlife,
            });
        }

        // Safe per-slot banking gate: only bank U_locked once every alive slot & afterlife_watch slot
        // was seen strictly after T_drop + 300ms (fallback: full_sweep_completed when no slots tracked yet).
        let mut need_afterlife_dip = false;
        if !self.recall_enabled && self.pending_unattributed_deaths > 0 {
            let per_slot_ready = self
                .pending_drop_at_ms
                .map(|t_drop| self.all_required_slots_seen_after_drop(t_drop))
                .unwrap_or(false);
            let zone_is_bottom = req.zone.as_deref().unwrap_or("").eq_ignore_ascii_case("bottom");
            if req.full_sweep_completed.unwrap_or(false)
                && !self.afterlife_watch.is_empty()
                && !zone_is_bottom
                && !per_slot_ready
            {
                need_afterlife_dip = true;
            } else if per_slot_ready
                || (self.eliminated_slots.is_empty()
                    && req.full_sweep_completed.unwrap_or(false)
                    && sweep_seq >= self.pending_recorded_sweep.saturating_add(1))
            {
                self.confirmed_non_kill_deaths += self.pending_unattributed_deaths;
                self.pending_unattributed_deaths = 0;
                self.pending_drop_at_ms = None;
                self.last_full_sweep_seq = sweep_seq;
            }
        } else if req.full_sweep_completed.unwrap_or(false) {
            self.last_full_sweep_seq = sweep_seq;
        }

        // Closed-Loop ADB Directive Priority
        let (directive, hold_ms) = if req.is_post_match_result.unwrap_or(false) {
            (AdbDirective::ResultHandoff, 0)
        } else if !req.phase1_complete.unwrap_or(true) {
            (AdbDirective::Phase1CompleteSweep, 0)
        } else if any_shift_on_mid {
            (AdbDirective::ReanchorAndCalibrateMid, 0)
        } else if any_doubt {
            (AdbDirective::HoldOnDoubt, 1000)
        } else if need_afterlife_dip {
            (AdbDirective::AfterlifeCheckDip, 0)
        } else if any_team_dropped || req.slot_disappeared_from_top_mid.unwrap_or(false) {
            (AdbDirective::UrgentBottomDip, 0)
        } else if self.last_teams_alive > 0 && self.last_teams_alive <= 9 {
            (AdbDirective::EndgameLock, 0)
        } else if any_rem_dropped || (prev_rem > self.last_verified_remaining && !any_team_dropped) {
            (AdbDirective::AlivePrioritySweep, 0)
        } else {
            (AdbDirective::AlivePrioritySweep, 0)
        };

        if let Some(database) = db {
            let watch_json =
                serde_json::to_string(&self.afterlife_watch).unwrap_or_else(|_| "[]".to_string());
            let _ = database.save_integrity_state_ext(
                &self.match_id,
                self.initial_players,
                self.last_verified_remaining,
                self.total_confirmed_kills(),
                self.confirmed_non_kill_deaths,
                self.pending_unattributed_deaths,
                self.pending_unattributed_deaths,
                self.confirmed_non_kill_deaths,
                self.last_full_sweep_seq as i64,
                &watch_json,
            );
        }

        ObserveBatchResponse {
            ok: true,
            directive,
            hold_ms,
            initial_players: self.initial_players,
            last_verified_remaining: self.last_verified_remaining,
            total_confirmed_kills: self.total_confirmed_kills(),
            pending_unattributed_deaths: self.pending_unattributed_deaths,
            confirmed_non_kill_deaths: self.confirmed_non_kill_deaths,
            strict_ceiling: self.strict_ceiling(),
            afterlife_watch: self.afterlife_watch.clone(),
            committed_slots,
            anomalies,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_req(rem: i32, teams: i32, sweep: u64, full: bool, zone: &str, cards: Vec<CardObservation>) -> ObserveBatchRequest {
        ObserveBatchRequest {
            match_id: Some("phys-test".to_string()),
            zone: Some(zone.to_string()),
            sweep_seq: Some(sweep),
            sim_now_ms: None,
            full_sweep_completed: Some(full),
            phase1_complete: Some(true),
            is_post_match_result: Some(false),
            remaining_players: Some(rem),
            remaining_teams: Some(teams),
            recall_enabled: Some(false),
            slot_disappeared_from_top_mid: Some(false),
            cards,
        }
    }

    #[test]
    fn test_per_slot_last_seen_banking_and_sim_clock() {
        let mut brain = PubgPhysicsBrain::new("sim-test");
        let alive_card = |slot: i32| CardObservation {
            slot,
            is_dimmed: false,
            has_elims_badge: false,
            shifted_frame_suspect: false,
            rows: vec![RowObservation {
                player_uid: format!("S{slot:02}_P0"),
                tess_kills: Some(0),
                onnx_kills: Some(0),
                onnx_conf: Some(0.95),
                row_max_luma: 215.0,
            }],
        };

        // 16-team lobby (slots #03 and #18 seen) using sim_now_ms (independent of wall clock)
        let mut r0 = mk_req(64, 16, 1, false, "top", vec![alive_card(3), alive_card(18)]);
        r0.sim_now_ms = Some(1_000);
        let _ = brain.process_observe(&r0, 999_999, None);

        // 2 blue-zone deaths at sim_now_ms = 2000 (slot #3 seen, #18 NOT yet seen after drop)
        let mut r1 = mk_req(62, 16, 2, true, "bottom", vec![alive_card(3)]);
        r1.sim_now_ms = Some(2_000);
        let res1 = brain.process_observe(&r1, 999_999, None);
        assert_eq!(res1.pending_unattributed_deaths, 2);
        assert_eq!(res1.confirmed_non_kill_deaths, 0, "must NOT bank before slot #18 seen > T_drop+300ms");

        // Slot #18 seen at 2200ms (<= 2300ms) -> still wait
        let mut r2 = mk_req(62, 16, 3, false, "bottom", vec![alive_card(18)]);
        r2.sim_now_ms = Some(2_200);
        let res2 = brain.process_observe(&r2, 999_999, None);
        assert_eq!(res2.confirmed_non_kill_deaths, 0);

        // Both #3 and #18 seen > 2300ms -> banks 2 cleanly into U_locked!
        let mut r3 = mk_req(62, 16, 4, false, "top", vec![alive_card(3), alive_card(18)]);
        r3.sim_now_ms = Some(2_500);
        let res3 = brain.process_observe(&r3, 999_999, None);
        assert_eq!(res3.pending_unattributed_deaths, 0);
        assert_eq!(res3.confirmed_non_kill_deaths, 2);
    }

    #[test]
    fn test_blue_zone_banking_and_manual_override_decrement() {
        let mut brain = PubgPhysicsBrain::new("phys-test");
        // Initial lock P_0 = 80
        let _ = brain.process_observe(&mk_req(80, 20, 1, false, "top", vec![]), 1_000, None);
        // 3 blue-zone deaths (Remaining 80 -> 77, 0 kills)
        let r1 = brain.process_observe(&mk_req(77, 20, 2, false, "top", vec![]), 4_000, None);
        assert_eq!(r1.pending_unattributed_deaths, 3);
        assert_eq!(r1.confirmed_non_kill_deaths, 0);

        // Next full sweep completes (no afterlife watch) -> banks 3 into U_locked
        let r2 = brain.process_observe(&mk_req(77, 20, 3, true, "bottom", vec![]), 7_000, None);
        assert_eq!(r2.pending_unattributed_deaths, 0);
        assert_eq!(r2.confirmed_non_kill_deaths, 3);
        assert_eq!(r2.strict_ceiling, 0);

        // Manual +1 afterlife override decrements U_locked from 3 -> 2
        brain.apply_manual_delta(14, "S14_P0", 1);
        assert_eq!(brain.confirmed_non_kill_deaths, 2);
        assert_eq!(brain.total_confirmed_kills(), 1);
    }

    #[test]
    fn test_2500ms_delayed_commit_buffer_and_reject() {
        let mut brain = PubgPhysicsBrain::new("phys-test");
        let _ = brain.process_observe(&mk_req(80, 20, 1, false, "top", vec![]), 1_000, None);
        // Spike +2 kills while Remaining is still 80 (strict_ceiling = 0, inside 0..=4 buffer)
        let card = CardObservation {
            slot: 3,
            is_dimmed: false,
            has_elims_badge: false,
            shifted_frame_suspect: false,
            rows: vec![RowObservation {
                player_uid: "S03_P0".to_string(),
                tess_kills: Some(2),
                onnx_kills: Some(2),
                onnx_conf: Some(0.96),
                row_max_luma: 220.0,
            }],
        };
        let r_hold = brain.process_observe(&mk_req(80, 20, 2, false, "top", vec![card.clone()]), 2_000, None);
        assert_eq!(r_hold.directive, AdbDirective::HoldOnDoubt);
        assert_eq!(r_hold.total_confirmed_kills, 0);
        assert!(r_hold.anomalies.is_empty());

        // Still above ceiling after 2.6s -> reject and emit anomaly
        let r_exp = brain.process_observe(&mk_req(80, 20, 3, false, "top", vec![card]), 4_600, None);
        assert_eq!(r_exp.total_confirmed_kills, 0);
        assert_eq!(r_exp.anomalies.len(), 1);
        assert!(r_exp.anomalies[0].reason.contains("CEILING_BUFFER_EXPIRED"));
    }

    #[test]
    fn test_afterlife_watch_and_directives_and_crosscheck() {
        let mut brain = PubgPhysicsBrain::new("phys-test");
        let (k1, w1, ag1) = PubgPhysicsBrain::vote_weight_for_row(Some(3), Some(3));
        assert_eq!((k1, w1, ag1), (Some(3), 1.5, true));
        let (_k2, w2, ag2) = PubgPhysicsBrain::vote_weight_for_row(Some(2), Some(5));
        assert_eq!((w2, ag2), (0.6, false));

        // Squad 14 wipes at t=10s
        let _ = brain.process_observe(&mk_req(80, 20, 1, false, "top", vec![]), 10_000, None);
        let wipe = CardObservation {
            slot: 14,
            is_dimmed: true,
            has_elims_badge: true,
            shifted_frame_suspect: false,
            rows: vec![RowObservation {
                player_uid: "S14_P0".to_string(),
                tess_kills: Some(0),
                onnx_kills: Some(0),
                onnx_conf: Some(0.95),
                row_max_luma: 90.0,
            }],
        };
        let r_wipe = brain.process_observe(&mk_req(76, 19, 2, false, "top", vec![wipe]), 11_000, None);
        assert_eq!(r_wipe.directive, AdbDirective::UrgentBottomDip);
        assert!(brain.is_slot_in_afterlife_watch(14, 40_000));
        assert!(!brain.is_slot_in_afterlife_watch(14, 75_000));

        // Pending unattributed death with active afterlife watch -> AFTERLIFE_CHECK_DIP on non-bottom sweep
        let r_dip = brain.process_observe(&mk_req(75, 19, 3, true, "top", vec![]), 20_000, None);
        assert_eq!(r_dip.directive, AdbDirective::AfterlifeCheckDip);
    }

    #[test]
    fn test_per_row_alive_guard_blocks_false_wipe() {
        let mut brain = PubgPhysicsBrain::new("phys-test");
        let _ = brain.process_observe(&mk_req(40, 12, 1, false, "top", vec![]), 1_000, None);
        let card = CardObservation {
            slot: 7,
            is_dimmed: true,
            has_elims_badge: true, // false badge flicker
            shifted_frame_suspect: false,
            rows: vec![
                RowObservation { player_uid: "S07_P0".into(), tess_kills: Some(0), onnx_kills: Some(0), onnx_conf: Some(0.9), row_max_luma: 215.0 }, // 1 alive!
                RowObservation { player_uid: "S07_P1".into(), tess_kills: Some(0), onnx_kills: Some(0), onnx_conf: Some(0.9), row_max_luma: 85.0 },
            ],
        };
        let res = brain.process_observe(&mk_req(37, 12, 2, false, "top", vec![card]), 2_000, None);
        assert!(!res.committed_slots[0].is_eliminated);
    }
}
