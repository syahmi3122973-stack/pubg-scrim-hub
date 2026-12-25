/**
 * Tiny cross-layer singleton arbiter preventing Canvas 2D `elim-notification` (OverlayStage.jsx)
 * and DOM/GSAP PMGC banners (ObsOverlayCanvas.jsx / RemotePmgcOverlayLayer.jsx) from visually
 * overlapping on OBS. Enforces a 500ms inter-banner cooldown gap.
 */
const INTER_BANNER_GAP_MS = 500;

const state = {
  activeOwner: null, // 'PMGC' | 'ELIM' | null
  cooldownUntilMs: 0,
  pmgcWaiting: false,
};

export function setPmgcWaiting(isWaiting) {
  state.pmgcWaiting = Boolean(isWaiting);
}

export function canClaimBanner(owner, nowMs = Date.now()) {
  if (state.activeOwner === owner) return true;
  if (state.activeOwner !== null) return false;
  if (nowMs < state.cooldownUntilMs) return false;
  // Give PMGC banners priority whenever both layers have waiting items
  if (owner === 'ELIM' && state.pmgcWaiting) return false;
  return true;
}

export function claimBanner(owner, nowMs = Date.now()) {
  if (!canClaimBanner(owner, nowMs)) return false;
  state.activeOwner = owner;
  return true;
}

export function releaseBanner(owner, nowMs = Date.now(), gapMs = INTER_BANNER_GAP_MS) {
  if (state.activeOwner === owner) {
    state.activeOwner = null;
    state.cooldownUntilMs = nowMs + Math.max(0, Number(gapMs) || 0);
  }
}

export function resetBannerArbiter() {
  state.activeOwner = null;
  state.cooldownUntilMs = 0;
  state.pmgcWaiting = false;
}
