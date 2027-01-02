import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getCountryFlagDataUrl } from '../../components/overlay/countryFlags';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { Crown } from 'lucide-react';
import { resolveFontFamilyByName } from '../../components/overlay/overlayEngine';
import ElimKillFlareBanner from '../../components/overlay/ElimKillFlareBanner';
import {
  computeLiveOverallPts,
  computeTop4SurvivalProbs,
} from './overlayBroadcastMath';
import { usePmgcBroadcastController } from '../hooks/usePmgcBroadcastController';
import UnstoppableBanner from '../../components/overlay/UnstoppableBanner';
import WwcdBumperOverlayPlayer from './WwcdBumperOverlayPlayer';
import {
  EVENT_TYPE_TO_WIDGET_KEY,
  OVERLAY_WIDGET_META,
  OVERLAY_WIDGETS_CHANNEL,
  OVERLAY_WIDGETS_STORAGE_KEY,
  SAMPLE_TOP4_TEAMS,
  WIDGET_SAMPLE_EVENTS,
  broadcastOverlayWidgetsMsg,
  flushOverlayWidgetsSync,
  buildTop4GradientCss,
  getContrastTextColor,
  hexToRgba,
  loadOverlayWidgetsLocal,
  mergeOverlayWidgets,
  saveOverlayWidgetsLocal,
  shadeHex,
} from './overlayWidgetsConfig';

gsap.registerPlugin(Flip);

// Remove unused duplicate priority/cooldown constants (centralized in usePmgcBroadcastController)

const FALLBACK_EVENT_ACCENTS = {
  WWCD: { badge: 'WINNER WINNER CHICKEN DINNER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  THRONE_OVERTAKE: { badge: 'NEW THRONE LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  FIRST_BLOOD: { badge: 'FIRST ELIMINATION', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  MOST_KILL: { badge: 'MOST ELIMS', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
  KILL_LEADER: { badge: 'MATCH KILL LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  SQUAD_WIPE: { badge: 'SQUAD ELIMINATED', accent: '#FFFFFF', tagBg: '#27272A', tagText: '#FFFFFF' },
  HOT_STREAK: { badge: 'ELIMINATION STREAK', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
};

function resolveWidgetFont(fontName) {
  const key = String(fontName || 'default').trim();
  if (key === 'JetBrains Mono') return "'JetBrains Mono', ui-monospace, monospace";
  if (key === 'Inter') return "'Inter', sans-serif";
  return resolveFontFamilyByName(key);
}

function normalizeAliveMask(mask, aliveCount = null) {
  let count = 0;
  if (
    aliveCount !== null &&
    aliveCount !== undefined &&
    aliveCount !== '' &&
    Number.isFinite(Number(aliveCount))
  ) {
    count = Math.max(0, Math.min(4, Math.round(Number(aliveCount))));
  } else if (Array.isArray(mask) && mask.length >= 1) {
    count = Math.max(0, Math.min(4, mask.slice(0, 4).filter(Boolean).length));
  } else if (typeof mask === 'string' && mask.length >= 4) {
    count = [0, 1, 2, 3].filter((i) => mask[i] === '1').length;
  }
  // Compact alive bars cleanly left-to-right so dead bars stack on the right (███░ -> ██░░ -> █░░░ -> ░░░░)
  return [0, 1, 2, 3].map((idx) => idx < count);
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
    const ptsDiff = computeLiveOverallPts(b) - computeLiveOverallPts(a);
    if (ptsDiff !== 0) return ptsDiff;
    const matchDiff = (b.matchPoints ?? 0) - (a.matchPoints ?? 0);
    if (matchDiff !== 0) return matchDiff;
    const killsDiff = (b.teamKills ?? 0) - (a.teamKills ?? 0);
    if (killsDiff !== 0) return killsDiff;
    return (a.slotNumber ?? 0) - (b.slotNumber ?? 0);
  });
}

function AnimatedCounter({ value, suffix = '', className = '', style }) {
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
          numRef.current.textContent = `${Math.round(tweenState.current.val)}${suffix}`;
        }
      },
    });
    return () => tween.kill();
  }, [value, suffix]);

  return (
    <span ref={numRef} className={className} style={style}>
      {Math.round(Number(value) || 0)}{suffix}
    </span>
  );
}

function SurvivalBar({ percent, isLeader, leaderColor = '#CCFF00' }) {
  const barRef = useRef(null);
  useEffect(() => {
    if (!barRef.current) return;
    gsap.to(barRef.current, {
      width: `${Math.max(0, Math.min(100, Number(percent) || 0))}%`,
      duration: 0.55,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  }, [percent]);

  return (
    <div className="h-[3px] w-full bg-white/10 overflow-hidden">
      <div
        ref={barRef}
        className="h-full"
        style={{
          width: `${Math.max(0, Math.min(100, Number(percent) || 0))}%`,
          backgroundColor: isLeader ? leaderColor : 'rgba(255,255,255,0.45)',
        }}
      />
    </div>
  );
}

function TeamBadge({
  tag,
  logoPath,
  baseOrigin,
  sizeClass = 'w-7 h-7',
  sizePx = null,
  plain = false,
  eliminated = false,
  fontFamily,
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const url = resolveLogoUrl(logoPath, baseOrigin);

  useEffect(() => {
    setImgFailed(false);
  }, [logoPath]);

  const dimStyle = sizePx ? { width: `${sizePx}px`, height: `${sizePx}px` } : undefined;
  const dimClass = sizePx ? '' : sizeClass;

  if (url && !imgFailed) {
    return (
      <img
        src={url}
        alt={tag}
        onError={() => setImgFailed(true)}
        className={`${dimClass} object-contain shrink-0 ${plain ? '' : 'rounded-sm bg-black/40'} ${eliminated ? 'grayscale' : ''}`}
        style={dimStyle}
      />
    );
  }

  return (
    <div
      className={`${dimClass} shrink-0 flex items-center justify-center rounded-sm ${plain ? 'bg-white/10' : 'border border-white/15 bg-[#161616]'} text-[10px] font-bold tracking-wider text-white/85`}
      style={{ fontFamily: fontFamily || "'Oswald', sans-serif", ...dimStyle }}
    >
      {(tag || 'TM').slice(0, 3)}
    </div>
  );
}

function HelmetIcon({ alive, aliveColor = '#2DD4A0', sizePx = 20 }) {
  const px = Math.max(10, Math.min(40, Number(sizePx) || 20));
  return (
    <svg
      viewBox="0 0 24 24"
      className="shrink-0"
      style={{ width: `${px}px`, height: `${px}px` }}
      aria-hidden="true"
    >
      <path
        d="M12 3C7.2 3 3.5 6.8 3.5 11.6v3.2c0 1.4.8 2.6 2 3.2l1.8.9c.5.2 1.1.3 1.7.1V15h10v-3.4C19 6.8 16.8 3 12 3z"
        fill={alive ? aliveColor : '#3F3F46'}
        fillOpacity={alive ? 0.96 : 0.25}
      />
      <path
        d="M10.5 11.2h8.2v2.4h-8.2z"
        fill={alive ? '#090B10' : '#18181B'}
        fillOpacity={alive ? 0.72 : 0.45}
      />
    </svg>
  );
}

function resolveSurfaceCss(c1Hex, c2Hex, opacity, surfaceStyle = 'faceted') {
  const c1 = hexToRgba(c1Hex, opacity);
  if (surfaceStyle === 'solid') return c1;
  const c2 = hexToRgba(c2Hex || shadeHex(c1Hex, 0.52), opacity);
  if (surfaceStyle === 'gradient') {
    return `linear-gradient(115deg, ${c1} 0%, ${c2} 100%)`;
  }
  // 'faceted' — crystal diagonal highlight + gradient matching Notifikasi Eliminated
  return `linear-gradient(125deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 36%), linear-gradient(115deg, ${c1} 0%, ${c2} 100%)`;
}

function splitBannerContent(event, w) {
  const et = event?.eventType || 'FIRST_BLOOD';
  const slotNum = Math.max(1, Number(event?.slotNumber) || 7);
  const slotLabel = `#${slotNum}`;
  const rawLabel = String(event?.label || '').trim();
  const teamTag = String(event?.teamTag || 'TEAM').trim().toUpperCase();
  const parts = rawLabel.split('·').map((p) => p.trim()).filter(Boolean);

  let autoStage2 = rawLabel || teamTag;
  let autoBar = teamTag;
  let autoWingTop = slotLabel;
  let autoWingBot = 'OUT';

  if (et === 'FIRST_BLOOD') {
    autoStage2 = parts.length >= 2 ? parts[1] : rawLabel || teamTag;
    autoBar = teamTag;
    autoWingTop = slotLabel;
    autoWingBot = 'FIRST';
  } else if (et === 'MOST_KILL' || et === 'KILL_LEADER') {
    const elimPart = parts.find((p) => /ELIM/i.test(p)) || '7 ELIMS';
    autoStage2 = elimPart.toUpperCase();
    autoBar = parts[0] ? `${parts[0]} · ${teamTag}` : teamTag;
    autoWingTop = 'MVP';
    autoWingBot = slotLabel;
  } else if (et === 'THRONE_OVERTAKE') {
    const gapMatch = rawLabel.match(/\+\d+\s*PTS/i);
    autoStage2 = gapMatch ? gapMatch[0].toUpperCase() : '#1 OVERALL';
    autoBar = rawLabel.replace(/\s*\([^)]*\)\s*/, '').trim() || teamTag;
    autoWingTop = '#1';
    autoWingBot = 'THRONE';
  } else if (et === 'SQUAD_WIPE') {
    autoStage2 = 'ELIMINATED';
    autoBar = teamTag;
    autoWingTop = slotLabel;
    autoWingBot = 'OUT';
  }

  return {
    stage1Text: (w?.stage1Text || OVERLAY_WIDGET_META[EVENT_TYPE_TO_WIDGET_KEY[et]]?.badge || 'ALERT').toUpperCase(),
    stage2Text: (w?.stage2Text ? String(w.stage2Text) : autoStage2).toUpperCase(),
    leftPill: et === 'THRONE_OVERTAKE' ? '#1' : slotLabel,
    wingTop: autoWingTop,
    wingBottom: (w?.wingBottomText ? String(w.wingBottomText) : autoWingBot).toUpperCase(),
    barText: (w?.barSubText ? String(w.barSubText) : autoBar).toUpperCase(),
  };
}

function resolveBannerVisual(eventType, widgets) {
  const widgetKey = EVENT_TYPE_TO_WIDGET_KEY[eventType];
  const fallback = FALLBACK_EVENT_ACCENTS[eventType] || FALLBACK_EVENT_ACCENTS.HOT_STREAK;
  const w = (widgetKey && widgets?.[widgetKey]) || {};
  const accentHex = w.accentColor || fallback.accent || '#CF1C27';
  const accent2Hex = w.bgColor2 || shadeHex(accentHex, 0.56);
  const tagBg = w.badgeBgColor || accentHex;
  const tagText = w.badgeTextColor || getContrastTextColor(tagBg);
  const wingBg = w.wingBgColor || shadeHex(tagBg, 0.52);
  const wingText = w.badgeTextColor || getContrastTextColor(wingBg);
  const opacity = w.bgOpacity ?? 0.92;
  const shape = w.bannerShape || 'skewed';
  const skewPx = shape === 'skewed' ? Math.max(0, Number(w.bannerSkewPx ?? 18)) : 0;
  const borderRadius = shape === 'rounded' ? Math.max(6, Number(w.borderRadius ?? 8)) : Number(w.borderRadius ?? 0);

  const hasCustomGrad = Array.isArray(w.gradStops) && w.gradStops.length >= 2;
  const gTarget = w.gradTarget || 'body';
  const barHex = w.barBgColor || w.bgColor || '#090B10';
  const barAlpha = Math.min(1, opacity + 0.04);
  const bgSurface =
    hasCustomGrad && (gTarget === 'body' || gTarget === 'all' || gTarget === 'left')
      ? buildTop4GradientCss(w, { fallbackColor1: tagBg, fallbackColor2: accent2Hex })
      : resolveSurfaceCss(tagBg, accent2Hex, opacity, w.surfaceStyle || 'faceted');
  const wingSurface =
    hasCustomGrad && (gTarget === 'wing' || gTarget === 'all' || gTarget === 'right')
      ? buildTop4GradientCss(w, { fallbackColor1: wingBg, fallbackColor2: shadeHex(wingBg, 0.72) })
      : resolveSurfaceCss(wingBg, shadeHex(wingBg, 0.72), opacity, w.surfaceStyle || 'faceted');
  const barSurface =
    hasCustomGrad && (gTarget === 'bar' || gTarget === 'all')
      ? buildTop4GradientCss(w, { fallbackColor1: barHex, fallbackColor2: shadeHex(barHex, 0.72), opacityOverride: barAlpha })
      : hexToRgba(barHex, barAlpha);

  return {
    widgetKey,
    raw: w,
    badge: OVERLAY_WIDGET_META[widgetKey]?.badge || fallback.badge,
    accent: accentHex,
    accent2: accent2Hex,
    tagBg,
    tagText,
    wingBg,
    wingText,
    barBg: barSurface,
    bgSurface,
    wingSurface,
    textColor: w.textColor || '#FFFFFF',
    borderColor: hexToRgba(w.borderColor || '#FFFFFF', w.borderOpacity ?? 0.14),
    borderWidth: w.borderWidth ?? 1,
    padX: w.padX ?? 16,
    padY: w.padY ?? 10,
    textAlign: w.textAlign || 'center',
    fontFamily: resolveWidgetFont(w.fontFamily),
    fontStyle: w.fontWeightStyle === 'normal' ? 'normal' : 'italic',
    fontSize: w.fontSize ?? 28,
    borderRadius,
    shape,
    skewPx,
    clipPoly:
      shape === 'skewed' && skewPx > 0
        ? `polygon(${skewPx}px 0, 100% 0, calc(100% - ${skewPx}px) 100%, 0 100%)`
        : undefined,
    showWing: w.showWing !== false,
    showTeamBar: w.showTeamBar !== false,
    showLogo: w.showLogo !== false,
    showSheen: w.showSheen !== false,
    showSlamFlash: w.showSlamFlash !== false,
    showShutterBars: w.showShutterBars !== false,
    scale: w.scale ?? 1,
    x: w.x ?? 0,
    y: w.y ?? 0,
  };
}

/**
 * Full 3-Phase PMGC Broadcast Banner animation matching `Notifikasi Eliminated` DNA:
 *   Fasa 1 (0 → slamMs): 2 white shutter bars slide opposite L↔R, giant 1.78× split text
 *     snaps to 1.0×, banner body expands 25%→100% from center, lower dark bar appears at 45%,
 *     white impact flash (0.55) fires on lock-in, diagonal sheen #1 sweeps.
 *   Fasa 2 (morphStart → morphEnd): Body shifts -54px left, floating logo glides R→L with +10%
 *     pop, left pill fades out, main text cross-wipes to Stage 2 (1.16×→1.0× pop), right wing
 *     unfolds, lower bar shortens -178px, diagonal sheen #2 sweeps.
 *   Fasa 3 (exitStart → durationMs, skipped when includeOutro=false): Wing tucks back (0–36%),
 *     entire banner collapses to horizontal slit (scaleX 1.24, scaleY 0.03) and fades out.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function animateBroadcastBanner(containerEl, onComplete, widgetStyle = {}, { includeOutro = true, autoPlay = true } = {}) {
  if (!containerEl) return null;
  const root = containerEl.querySelector('[data-anim-root]') || containerEl;
  const body = containerEl.querySelector('[data-anim-body]');
  const bar = containerEl.querySelector('[data-anim-bar]');
  const pill = containerEl.querySelector('[data-anim-pill]');
  const s2 = containerEl.querySelector('[data-anim-s2]');
  const logo = containerEl.querySelector('[data-anim-logo]');
  const wing = containerEl.querySelector('[data-anim-wing]');
  const sheen = containerEl.querySelector('[data-anim-sheen]');
  const flash = containerEl.querySelector('[data-anim-flash]');
  const shTop = containerEl.querySelector('[data-anim-shutter-top]');
  const shBot = containerEl.querySelector('[data-anim-shutter-bot]');
  const splitWrap = containerEl.querySelector('[data-anim-split-wrap]');
  const splitTop = containerEl.querySelector('[data-anim-split-top]');
  const splitBot = containerEl.querySelector('[data-anim-split-bot]');

  const dur = Math.max(2.5, (Number(widgetStyle?.durationMs) || 6000) / 1000);
  const slam = Math.max(0.25, Math.min(dur * 0.45, (Number(widgetStyle?.slamMs) || 620) / 1000));
  const morphStart = Math.max(slam + 0.15, Math.min(dur - 0.8, (Number(widgetStyle?.morphStartMs) || 2750) / 1000));
  const morphDur = Math.max(0.2, Math.min(dur - morphStart - 0.25, (Number(widgetStyle?.morphDurationMs) || 750) / 1000));
  const morphEnd = morphStart + morphDur;
  const exitDur = Math.max(0.18, Math.min(dur - morphEnd - 0.05, (Number(widgetStyle?.exitMs) || 550) / 1000));
  const exitStart = Math.max(morphEnd + 0.1, dur - exitDur);
  const showWing = widgetStyle?.showWing !== false;
  const showSheen = widgetStyle?.showSheen !== false;
  const showFlash = widgetStyle?.showSlamFlash !== false;
  const showShutter = widgetStyle?.showShutterBars !== false;

  const tl = gsap.timeline({ paused: !autoPlay, onComplete });

  // Initial state at t = 0:
  // - Single unified Stage 1 text node (`splitTop` unmasks to full 0-100% once halves meet -> 0 seam, 0 jump!)
  // - White shutter bars stay BEHIND text and overlap the accent body expansion -> ZERO dark frame behind black text!
  tl.set(root, { opacity: 1, scaleX: 1, scaleY: 1, transformOrigin: 'center center' }, 0);
  if (body) tl.set(body, { scaleX: 0.35, x: 0, opacity: 1, transformOrigin: 'center center' }, 0);
  if (bar) tl.set(bar, { opacity: 0, width: 460, x: 0 }, 0);
  if (pill) tl.set(pill, { opacity: 0 }, 0);
  if (s2) tl.set(s2, { opacity: 0, x: 38, scale: 1.16 }, 0);
  if (logo) tl.set(logo, { x: 0, scale: 1, opacity: 0 }, 0);
  if (wing) tl.set(wing, { opacity: 0, x: -146 }, 0);
  if (sheen) tl.set(sheen, { xPercent: -140, opacity: 0 }, 0);
  if (flash) tl.set(flash, { opacity: 0 }, 0);
  if (shTop) tl.set(shTop, { x: 240, opacity: 0.94 }, 0);
  if (shBot) tl.set(shBot, { x: -240, opacity: 0.94 }, 0);
  if (splitWrap) tl.set(splitWrap, { scale: 1.78, x: 0, opacity: 1, transformOrigin: 'center center' }, 0);
  if (splitTop) tl.set(splitTop, { x: 220, opacity: 1, clipPath: 'inset(0 0 50% 0)' }, 0);
  if (splitBot) tl.set(splitBot, { x: -220, opacity: 1, clipPath: 'inset(50% 0 0 0)' }, 0);

  // FASA 1: Shutter bars L↔R + unified split text snap -> unmask 1 node -> yellow/accent box overlaps bars!
  const slamHalf = slam * 0.56;
  const snapStart = slam * 0.44;
  const boxStart = Math.max(0.06, slam * 0.22); // ~140ms earlier so NO dark gap ever shows behind text!
  if (showShutter && shTop && shBot) {
    tl.to(shTop, { x: 0, duration: slamHalf * 0.72, ease: 'expo.out' }, 0);
    tl.to(shBot, { x: 0, duration: slamHalf * 0.72, ease: 'expo.out' }, 0);
    // Keep white bars fully bright behind text until the yellow/accent box has fully covered them
    tl.to([shTop, shBot], { opacity: 0, duration: slam * 0.26, ease: 'power2.out' }, slam * 0.68);
  } else if (shTop && shBot) {
    tl.set([shTop, shBot], { opacity: 0 }, 0);
  }
  if (body) {
    tl.to(body, { scaleX: 1, opacity: 1, duration: slam * 0.52, ease: 'expo.out' }, boxStart);
  }
  if (splitTop && splitBot) {
    tl.to(splitTop, { x: 0, duration: slamHalf, ease: 'expo.out' }, 0);
    tl.to(splitBot, { x: 0, duration: slamHalf, ease: 'expo.out' }, 0);
    // Seamless single-node unmask the exact instant halves join at x=0 (no seam line, no weight flicker!)
    tl.set(splitTop, { clipPath: 'inset(0 0 0% 0)' }, slamHalf);
    tl.set(splitBot, { opacity: 0 }, slamHalf);
  }
  if (splitWrap) {
    // Lands strictly at scale=1, x=0 matching Stage 2 font size/tracking/center -> 0px jump on F & D!
    tl.to(splitWrap, { scale: 1, duration: slam - snapStart, ease: 'expo.out' }, snapStart);
  }
  if (pill) tl.to(pill, { opacity: 1, duration: 0.18, ease: 'power2.out' }, slam);
  if (logo) tl.to(logo, { opacity: 1, duration: 0.18, ease: 'power2.out' }, slam);
  if (bar) {
    tl.to(bar, { opacity: 1, duration: slam * 0.32, ease: 'power2.out' }, slam * 0.66);
  }
  if (showFlash && flash) {
    tl.fromTo(flash, { opacity: 0.55 }, { opacity: 0, duration: Math.max(0.18, slam * 0.42), ease: 'power2.out' }, slam * 0.58);
  }
  if (showSheen && sheen) {
    tl.fromTo(sheen, { xPercent: -140, opacity: 0.92 }, { xPercent: 280, opacity: 0.92, duration: 0.52, ease: 'power2.inOut' }, slam + 0.02);
    tl.set(sheen, { opacity: 0 }, slam + 0.56);
  }

  // FASA 2: Morph (body shifts -58px left, logo glides R→L +10% pop, cross-wipe unified S1→S2, wing out, bar -182px)
  const shiftX = showWing ? -58 : 0;
  if (body) tl.to(body, { x: shiftX, duration: morphDur, ease: 'power2.inOut' }, morphStart);
  if (bar) tl.to(bar, { x: shiftX - (showWing ? 91 : 0), width: showWing ? 278 : 460, duration: morphDur, ease: 'power2.inOut' }, morphStart);
  if (logo) {
    tl.to(logo, { x: -328, duration: morphDur, ease: 'power2.inOut' }, morphStart);
    tl.to(logo, { scale: 1.1, duration: morphDur * 0.5, ease: 'power1.out' }, morphStart);
    tl.to(logo, { scale: 1, duration: morphDur * 0.5, ease: 'power1.in' }, morphStart + morphDur * 0.5);
  }
  if (pill) tl.to(pill, { opacity: 0, duration: morphDur * 0.4, ease: 'power2.out' }, morphStart);
  if (splitWrap) {
    tl.to(splitWrap, { opacity: 0, x: shiftX - 42, duration: morphDur * 0.44, ease: 'power2.in' }, morphStart);
  }
  if (s2) {
    tl.to(
      s2,
      { opacity: 1, x: 0, scale: 1, duration: morphDur * 0.66, ease: 'expo.out' },
      morphStart + morphDur * 0.34
    );
  }
  if (showWing && wing) {
    tl.to(
      wing,
      { opacity: 1, x: shiftX, duration: morphDur * 0.76, ease: 'expo.out' },
      morphStart + morphDur * 0.24
    );
  }
  if (showSheen && sheen) {
    tl.fromTo(sheen, { xPercent: -140, opacity: 0.9 }, { xPercent: 280, opacity: 0.9, duration: 0.6, ease: 'power2.inOut' }, morphEnd + 0.02);
    tl.set(sheen, { opacity: 0 }, morphEnd + 0.64);
  }

  // FASA 3: Exit (0–36% wing tuck, 28–100% horizontal slit collapse scaleX 1.24, scaleY 0.03)
  if (includeOutro) {
    if (showWing && wing) {
      tl.to(wing, { opacity: 0, x: shiftX - 146, duration: exitDur * 0.36, ease: 'power2.in' }, exitStart);
    }
    tl.to(
      root,
      {
        scaleX: 1.24,
        scaleY: 0.03,
        opacity: 0,
        duration: exitDur * 0.72,
        ease: 'expo.in',
      },
      exitStart + exitDur * 0.28
    );
    tl.to(root, { duration: 0.01 }, dur);
  } else {
    tl.to(root, { duration: 0.01 }, Math.max(morphEnd + 0.7, dur));
  }

  return tl;
}

/**
 * Intro-only cinematic slam for `HUD Top 4 Survival %` (NO outro — stays locked on screen).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function animateTop4HudIntro(containerEl, widgetStyle = {}, onComplete = null, { autoPlay = true } = {}) {
  if (!containerEl) return null;
  const body = containerEl.querySelector('[data-top4-body]') || containerEl;
  const flash = containerEl.querySelector('[data-top4-flash]');
  const sheen = containerEl.querySelector('[data-top4-sheen]');
  const shTop = containerEl.querySelector('[data-top4-shutter-top]');
  const shBot = containerEl.querySelector('[data-top4-shutter-bot]');
  const splitWrap = containerEl.querySelector('[data-top4-split-wrap]');
  const splitTop = containerEl.querySelector('[data-top4-split-top]');
  const splitBot = containerEl.querySelector('[data-top4-split-bot]');

  const slam = Math.max(0.25, Math.min(1.5, (Number(widgetStyle?.slamMs) || 620) / 1000));
  const slamHalf = slam * 0.58;
  const snapStart = slam * 0.5;
  const showSheen = widgetStyle?.showSheen !== false;
  const showFlash = widgetStyle?.showSlamFlash !== false;
  const showShutter = widgetStyle?.showShutterBars !== false;

  const tl = gsap.timeline({ paused: !autoPlay, onComplete });
  tl.set(body, { scaleX: 0.35, opacity: 1, transformOrigin: 'center center' }, 0);
  if (flash) tl.set(flash, { opacity: 0 }, 0);
  if (sheen) tl.set(sheen, { xPercent: -140, opacity: 0 }, 0);
  if (shTop) tl.set(shTop, { x: 260, opacity: 0.94 }, 0);
  if (shBot) tl.set(shBot, { x: -260, opacity: 0.94 }, 0);
  if (splitWrap) tl.set(splitWrap, { scale: 1.78, opacity: 1 }, 0);
  if (splitTop) tl.set(splitTop, { x: 260, opacity: 1, clipPath: 'inset(0 0 50% 0)' }, 0);
  if (splitBot) tl.set(splitBot, { x: -260, opacity: 1, clipPath: 'inset(50% 0 0 0)' }, 0);

  if (showShutter && shTop && shBot) {
    tl.to(shTop, { x: 0, duration: slamHalf * 0.72, ease: 'expo.out' }, 0);
    tl.to(shBot, { x: 0, duration: slamHalf * 0.72, ease: 'expo.out' }, 0);
    tl.to([shTop, shBot], { opacity: 0, duration: slam * 0.26, ease: 'power2.out' }, slam * 0.68);
  } else if (shTop && shBot) {
    tl.set([shTop, shBot], { opacity: 0 }, 0);
  }
  // Start expanding body ~140ms earlier so there is ZERO dark gap behind text
  tl.to(body, { scaleX: 1, opacity: 1, duration: slam * 0.52, ease: 'expo.out' }, Math.max(0.06, slam * 0.22));
  if (splitTop && splitBot) {
    tl.to(splitTop, { x: 0, duration: slamHalf, ease: 'expo.out' }, 0);
    tl.to(splitBot, { x: 0, duration: slamHalf, ease: 'expo.out' }, 0);
    tl.set(splitTop, { clipPath: 'inset(0 0 0% 0)' }, slamHalf);
    tl.set(splitBot, { opacity: 0 }, slamHalf);
  }
  if (splitWrap) {
    tl.to(splitWrap, { scale: 1, duration: slam - snapStart, ease: 'expo.out' }, snapStart);
    tl.to(splitWrap, { opacity: 0, duration: 0.16, ease: 'power2.out' }, slam);
  }
  if (showFlash && flash) {
    tl.fromTo(flash, { opacity: 0.55 }, { opacity: 0, duration: Math.max(0.18, slam * 0.44), ease: 'power2.out' }, snapStart);
  }
  if (showSheen && sheen) {
    tl.fromTo(sheen, { xPercent: -140, opacity: 0.85 }, { xPercent: 280, opacity: 0.85, duration: 0.6, ease: 'power2.inOut' }, slam + 0.04);
    tl.set(sheen, { opacity: 0 }, slam + 0.66);
  }
  // NO OUTRO — stays locked visibly!
  return tl;
}

// eslint-disable-next-line react-refresh/only-export-components
export function resetBroadcastBanner(containerEl) {
  if (!containerEl) return;
  const selectors = [
    '[data-anim-root]',
    '[data-anim-body]',
    '[data-anim-bar]',
    '[data-anim-pill]',
    '[data-anim-s1]',
    '[data-anim-s2]',
    '[data-anim-logo]',
    '[data-anim-wing]',
    '[data-anim-flash]',
    '[data-anim-sheen]',
    '[data-anim-shutter-top]',
    '[data-anim-shutter-bot]',
    '[data-anim-split-wrap]',
    '[data-anim-split-top]',
    '[data-anim-split-bot]',
    '[data-top4-body]',
    '[data-top4-flash]',
    '[data-top4-sheen]',
    '[data-top4-shutter-top]',
    '[data-top4-shutter-bot]',
    '[data-top4-split-wrap]',
    '[data-top4-split-top]',
    '[data-top4-split-bot]',
  ];
  for (const sel of selectors) {
    const node = containerEl.querySelector(sel);
    if (node) gsap.killTweensOf(node);
  }
}

function isMostKillEvent(ev) {
  const et = ev?.eventType;
  return et === 'MOST_KILL' || et === 'KILL_LEADER';
}

function isUnstoppableEvent(ev) {
  return ev?.eventType === 'UNSTOPPABLE';
}

function resolveEffectiveAnimStyle(ev, widgets) {
  const wk = ev ? EVENT_TYPE_TO_WIDGET_KEY[ev.eventType] : null;
  const raw = wk && widgets?.[wk]?.animStyle;
  if (raw === 'flare' || raw === 'unstoppable' || raw === 'morph') return raw;
  if (isUnstoppableEvent(ev)) return 'unstoppable';
  if (isMostKillEvent(ev)) return 'flare';
  return 'morph';
}

export function isStandaloneFlareEvent(ev, widgets) {
  const mode = resolveEffectiveAnimStyle(ev, widgets);
  return mode === 'flare' || mode === 'unstoppable';
}

function extractKillCount(ev) {
  const direct = ev?.killCount ?? ev?.kills;
  if (Number.isFinite(Number(direct)) && Number(direct) >= 0) return String(Math.round(Number(direct)));
  const m = String(ev?.label || '').match(/(\d+)\s*ELIM/i);
  if (m) return m[1];
  return ev?.eventType === 'FIRST_BLOOD' ? '1' : '5';
}

function extractIgnFromEvent(ev) {
  if (ev?.playerIgn) return String(ev.playerIgn).trim();
  if (ev?.ign) return String(ev.ign).trim();
  const parts = String(ev?.label || '').split('·').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 0 && !/ELIM/i.test(parts[0])) return parts[0];
  return String(ev?.teamTag || 'MVP').trim();
}

/** Shared editable PMGC Event Banner (used by live /overlay, remote OBS, Studio & Animation Studio). */
export const PmgcEventBannerView = React.forwardRef(function PmgcEventBannerView(
  {
    event,
    widgets,
    baseOrigin = 'http://127.0.0.1:3030',
    previewElapsedMs = null,
    staticGuide = false,
    replayKey = 0,
    onComplete = null,
    style,
    className = '',
    onPointerDown,
  },
  ref
) {
  const localRef = useRef(null);
  const v = resolveBannerVisual(event?.eventType, widgets);
  const copy = splitBannerContent(event, v.raw);
  const effectiveAnimStyle = resolveEffectiveAnimStyle(event, widgets);
  const isFlareMode = effectiveAnimStyle === 'flare';
  const isUnstopMode = effectiveAnimStyle === 'unstoppable';
  const setRefs = (node) => {
    localRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };

  // Optional deterministic scrub mode for Animation Studio
  useEffect(() => {
    if (isFlareMode || isUnstopMode || previewElapsedMs === null || previewElapsedMs === undefined) return undefined;
    const el = localRef.current;
    if (!el) return undefined;
    const tl = animateBroadcastBanner(el, null, v.raw, { includeOutro: true, autoPlay: false });
    tl?.pause(Math.max(0, previewElapsedMs / 1000));
    return () => tl?.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlareMode, isUnstopMode, previewElapsedMs, v.raw?.durationMs, v.raw?.slamMs, v.raw?.morphStartMs, v.raw?.morphDurationMs, v.raw?.exitMs, v.showWing, v.showSheen, v.showSlamFlash, v.showShutterBars]);

  if (isUnstopMode) {
    const logoUrl = resolveLogoUrl(event?.teamLogoPath || event?.teamLogoUrl || '', baseOrigin);
    return (
      <UnstoppableBanner
        inline
        widgetStyle={v.raw}
        killCount={extractKillCount(event)}
        tierText={v.raw?.stage1Text || 'UNSTOPPABLE'}
        teamLogoUrl={logoUrl}
        teamTag={event?.teamTag || 'TEAM'}
        teamMeta={event?.teamMeta || (event?.slotNumber ? `#${event.slotNumber}` : '')}
        opacity={v.raw?.opacity ?? 1}
        previewElapsedMs={previewElapsedMs}
        staticGuide={staticGuide}
        replayKey={replayKey}
        onComplete={onComplete}
        onPointerDown={onPointerDown}
        className={className}
        style={{
          transform: `translate(calc(-50% + ${v.x}px), ${v.y}px) scale(${v.scale})`,
          transformOrigin: 'center center',
          ...style,
        }}
      />
    );
  }

  if (isFlareMode) {
    const customTier =
      event?.tierText ||
      (v.raw?.stage1Text && v.raw.stage1Text !== 'KILL LEADER' ? v.raw.stage1Text : '');
    const logoUrl = resolveLogoUrl(event?.teamLogoPath || event?.teamLogoUrl || '', baseOrigin);
    return (
      <ElimKillFlareBanner
        inline
        widgetStyle={v.raw}
        killCount={extractKillCount(event)}
        tierText={customTier}
        playerIgn={extractIgnFromEvent(event)}
        teamLogoUrl={logoUrl}
        teamTag={event?.teamTag || 'MVP'}
        countryFlag={event?.countryFlag || ''}
        countryCode={event?.countryCode || ''}
        opacity={v.raw?.opacity ?? 1}
        previewElapsedMs={previewElapsedMs}
        staticGuide={staticGuide}
        replayKey={replayKey}
        onComplete={onComplete}
        onPointerDown={onPointerDown}
        className={className}
        style={{
          transform: `translate(calc(-50% + ${v.x}px), ${v.y}px) scale(${v.scale})`,
          transformOrigin: 'center center',
          ...style,
        }}
      />
    );
  }

  const skewCss = v.skewPx > 0 ? `polygon(${v.skewPx}px 0, 100% 0, calc(100% - ${v.skewPx}px) 100%, 0 100%)` : undefined;
  const shiftStatic = v.showWing ? -58 : 0;
  const borderCss = v.borderWidth > 0 ? `${v.borderWidth}px solid ${v.borderColor}` : 'none';

  return (
    <div
      ref={setRefs}
      data-testid="event-banner"
      onPointerDown={onPointerDown}
      className={className}
      style={{
        position: 'relative',
        width: '612px',
        height: '104px',
        transform: `translate(calc(-50% + ${v.x}px), ${v.y}px) scale(${v.scale})`,
        transformOrigin: 'center center',
        ...style,
      }}
    >
      <div data-anim-root className="relative w-full h-full flex items-start justify-center">
        {/* Right Rank/Role Wing (unfolds in Fasa 2, settled cleanly in static Stage 2 preview) */}
        {v.showWing && (
          <div
            data-anim-wing
            className="absolute top-0 flex flex-col items-center justify-center shadow-xl"
            style={{
              left: '472px',
              width: '138px',
              height: '72px',
              paddingLeft: v.skewPx > 0 ? `${Math.round(v.skewPx * 0.5)}px` : 0,
              paddingRight: v.skewPx > 0 ? `${Math.round(v.skewPx * 0.5)}px` : 0,
              transform: `translateX(${shiftStatic}px)`,
              background: v.wingSurface,
              clipPath: skewCss,
              border: borderCss,
              borderRadius: v.shape === 'rounded' ? `${v.borderRadius}px` : 0,
              fontFamily: v.fontFamily,
              fontStyle: v.fontStyle,
              color: v.wingText,
            }}
          >
            <span
              className="font-extrabold leading-none tabular-nums tracking-tight"
              style={{
                fontFamily: v.raw?.numberFont && v.raw.numberFont !== 'default' ? resolveFontFamilyByName(v.raw.numberFont) : v.fontFamily,
                fontSize: `${Number(v.raw?.numberFontSize) > 0 ? Math.min(44, Number(v.raw.numberFontSize)) : 26}px`,
              }}
            >
              {copy.wingTop}
            </span>
            <span
              className="font-bold tracking-[0.14em] uppercase opacity-90 mt-1"
              style={{
                fontFamily: v.raw?.subFontFamily && v.raw.subFontFamily !== 'default' ? resolveFontFamilyByName(v.raw.subFontFamily) : v.fontFamily,
                fontSize: `${Number(v.raw?.subFontSize) > 0 ? Math.min(20, Number(v.raw.subFontSize)) : 11}px`,
              }}
            >
              {copy.wingBottom}
            </span>
          </div>
        )}

        {/* Main Banner Body */}
        <div
          data-anim-body
          className="relative flex items-center overflow-hidden shadow-2xl"
          style={{
            width: '460px',
            height: '72px',
            transform: `translateX(${shiftStatic}px)`,
            background: v.bgSurface,
            clipPath: skewCss,
            border: borderCss,
            borderRadius: v.shape === 'rounded' ? `${v.borderRadius}px` : 0,
            fontFamily: v.fontFamily,
            fontStyle: v.fontStyle,
          }}
        >
          {/* Stage 1 Left Pill (hidden during Slam & static Stage 2, fades out cleanly in Fasa 2 morph) */}
          <div
            data-anim-pill
            className="absolute left-5 top-4 flex items-center justify-center"
            style={{
              width: '56px',
              height: '40px',
              opacity: 0,
              backgroundColor: 'rgba(9, 11, 16, 0.58)',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              clipPath: v.skewPx > 0 ? `polygon(${Math.round(v.skewPx * 0.45)}px 0, 100% 0, calc(100% - ${Math.round(v.skewPx * 0.45)}px) 100%, 0 100%)` : undefined,
              color: v.tagText,
            }}
          >
            <span
              className="font-extrabold leading-none tabular-nums tracking-tight"
              style={{
                fontFamily: v.raw?.numberFont && v.raw.numberFont !== 'default' ? resolveFontFamilyByName(v.raw.numberFont) : v.fontFamily,
                fontSize: `${Number(v.raw?.numberFontSize) > 0 ? Math.min(32, Number(v.raw.numberFontSize)) : 19}px`,
              }}
            >
              {copy.leftPill}
            </span>
          </div>

          {/* Stage 2 Text (exact matching typography lock & symmetrical recenter when logo is OFF!) */}
          <div
            data-anim-s2
            className={`absolute inset-0 flex items-center justify-center pointer-events-none z-10 ${
              v.showLogo ? 'pl-[92px] pr-[34px]' : 'px-9'
            }`}
          >
            <span
              className="font-extrabold uppercase truncate drop-shadow leading-none"
              style={{
                color: v.textColor,
                fontSize: `${Math.max(18, Math.min(34, v.fontSize + 4))}px`,
                letterSpacing: '0.05em',
              }}
            >
              {copy.stage2Text}
            </span>
          </div>

          {/* Diagonal Specular Sheen */}
          <div
            data-anim-sheen
            className="pointer-events-none absolute inset-y-0 left-0 w-[34%] opacity-0"
            style={{
              background:
                'linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,245,0.38) 50%, rgba(255,255,255,0) 100%)',
            }}
          />

          {/* Lock-in Impact Flash */}
          <div data-anim-flash className="pointer-events-none absolute inset-0 bg-[#FFFFF5] opacity-0" />
        </div>

        {/* Lower Dark Team Nameplate Bar */}
        {v.showTeamBar && (
          <div
            data-anim-bar
            className="absolute top-[72px] flex items-center justify-center shadow-lg"
            style={{
              height: '26px',
              width: v.showWing ? '278px' : '460px',
              transform: `translateX(${shiftStatic - (v.showWing ? 91 : 0)}px)`,
              background: v.barBg,
              clipPath: v.skewPx > 0 ? `polygon(${Math.round(v.skewPx * 0.45)}px 0, 100% 0, calc(100% - ${Math.round(v.skewPx * 0.45)}px) 100%, 0 100%)` : undefined,
              border: borderCss,
              fontFamily: v.fontFamily,
              fontStyle: v.fontStyle,
            }}
          >
            <span
              className="font-extrabold tracking-[0.08em] uppercase truncate px-5"
              style={{
                color: v.textColor,
                fontFamily: v.raw?.subFontFamily && v.raw.subFontFamily !== 'default' ? resolveFontFamilyByName(v.raw.subFontFamily) : v.fontFamily,
                fontSize: `${Number(v.raw?.subFontSize) > 0 ? Math.min(20, Number(v.raw.subFontSize)) : 13}px`,
              }}
            >
              {copy.barText}
            </span>
          </div>
        )}

        {/* Floating Team Crest (Right in Stage 1 → glides -328px Left in Stage 2; hidden cleanly when showLogo=false) */}
        {v.showLogo && (
          <div
            data-anim-logo
            className="pointer-events-none absolute top-[8px] flex items-center justify-center"
            style={{
              left: '404px',
              width: '56px',
              height: '56px',
              transform: 'translateX(-328px)',
            }}
          >
            <TeamBadge
              tag={event?.teamTag || 'TM'}
              logoPath={event?.teamLogoPath}
              baseOrigin={baseOrigin}
              sizeClass="w-12 h-12 shadow-xl"
              fontFamily={v.fontFamily}
            />
          </div>
        )}

        {/* FASA 1 Kinetic White Shutter Bars — rendered BEHIND body/text so black text NEVER hits a dark frame! */}
        <div
          data-anim-shutter-top
          className="pointer-events-none absolute top-[1px] left-1/2 -translate-x-1/2 w-[460px] h-[36px] bg-white opacity-0 -z-10"
          style={{ clipPath: skewCss }}
        />
        <div
          data-anim-shutter-bot
          className="pointer-events-none absolute top-[35px] left-1/2 -translate-x-1/2 w-[460px] h-[37px] bg-white opacity-0 -z-10"
          style={{ clipPath: skewCss }}
        />

        {/* Unified Stage 1 / Split-Slam Text Layer (unclipped sibling locked to exact 460x72 center box -> 0px jump, 0 seam!) */}
        <div
          data-anim-split-wrap
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[460px] h-[72px] flex items-center justify-center z-20"
          style={{ opacity: 0, fontFamily: v.fontFamily, fontStyle: v.fontStyle }}
        >
          <span
            data-anim-split-top
            className="absolute font-extrabold uppercase whitespace-nowrap leading-none"
            style={{
              color: v.tagText,
              fontSize: `${Math.max(18, Math.min(34, v.fontSize + 4))}px`,
              letterSpacing: '0.05em',
              clipPath: 'inset(0 0 50% 0)',
            }}
          >
            {copy.stage1Text}
          </span>
          <span
            data-anim-split-bot
            className="absolute font-extrabold uppercase whitespace-nowrap leading-none"
            style={{
              color: v.tagText,
              fontSize: `${Math.max(18, Math.min(34, v.fontSize + 4))}px`,
              letterSpacing: '0.05em',
              clipPath: 'inset(50% 0 0 0)',
            }}
          >
            {copy.stage1Text}
          </span>
        </div>
      </div>
    </div>
  );
});

function Top4Flag({ team, flagSvgUrl, sizePx = 26 }) {
  const w = Math.max(14, Math.min(48, Number(sizePx) || 26));
  const h = Math.round(w * 0.62);
  if (flagSvgUrl) {
    return (
      <img
        src={flagSvgUrl}
        alt={team.countryCode || ''}
        className="object-cover shrink-0 border border-black/20"
        style={{ width: `${w}px`, height: `${h}px` }}
      />
    );
  }
  if (team.countryFlag) {
    return (
      <span className="leading-none shrink-0" style={{ fontSize: `${Math.round(w * 0.62)}px` }}>
        {team.countryFlag}
      </span>
    );
  }
  return null;
}

function Top4AliveBars({ aliveArr, color, sizePx = 20 }) {
  const h = Math.max(16, Math.min(40, Number(sizePx) || 20) + 8);
  const w = Math.max(6, Math.round(h * 0.32));
  return (
    <div className="flex items-center gap-[4px] shrink-0">
      {aliveArr.map((isAlive, idx) => (
        <span
          key={idx}
          className="block rounded-[1px]"
          style={{
            width: `${w}px`,
            height: `${h}px`,
            backgroundColor: isAlive ? color : 'rgba(148, 163, 184, 0.38)',
          }}
        />
      ))}
    </div>
  );
}

function Top4StockCard({
  layout,
  team,
  eliminated,
  aliveArr,
  winProb,
  isProbLeader,
  flagSvgUrl,
  widget: w,
  baseOrigin,
  displayFont,
  numberFont,
  lineCss,
}) {
  const showLogo = w.showLogo !== false;
  const showFlag = w.showFlag !== false;
  const logoPx = Number(w.logoSize) > 0 ? Math.max(16, Math.min(48, Number(w.logoSize))) : 26;
  const flagPx = Number(w.flagSize) > 0 ? Math.max(14, Math.min(48, Number(w.flagSize))) : 26;
  const helmetPx = Number(w.helmetSize) > 0 ? Math.max(12, Math.min(36, Number(w.helmetSize))) : 18;
  const tagPx = Math.max(13, Math.min(28, Number(w.fontSize) || 16));
  const wwcdPx = Number(w.subFontSize) > 0 ? Math.max(11, Math.min(24, Number(w.subFontSize))) : 15;
  const pctPx = Number(w.numberFontSize) > 0 ? Math.max(12, Math.min(26, Number(w.numberFontSize))) : 16;
  const wwcdLabel = String(w.stage2Text || '').trim() || 'WWCD';
  const headerBg = w.headerBgColor || w.accentColor || '#111111';
  const footerBg = w.accentColor || '#E10600';
  const statsBg = w.bgColor || '#F4F4F5';
  const headerText = w.textColor || '#FFFFFF';
  const footerText = w.badgeTextColor || getContrastTextColor(footerBg);
  const pctText = w.winTextColor || footerText;
  const aliveColor = w.leaderBarColor && w.leaderBarColor !== '#FFFFFF' ? w.leaderBarColor : '#22C55E';
  const barsOnHeader = layout === 'teal' || layout === 'slate';
  const helmetsOnHeader = layout === 'ember';
  const showHelmetRow = layout === 'crimson' || layout === 'forest';
  const flagFirst = layout !== 'slate';

  const identity = (
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      {showFlag && flagFirst ? <Top4Flag team={team} flagSvgUrl={flagSvgUrl} sizePx={flagPx} /> : null}
      {showLogo ? (
        <TeamBadge
          tag={team.teamTag}
          logoPath={team.teamLogoPath}
          baseOrigin={baseOrigin}
          sizePx={logoPx}
          plain
          eliminated={eliminated}
          fontFamily={displayFont}
        />
      ) : null}
      <span
        className="font-extrabold tracking-[0.04em] uppercase leading-none truncate"
        style={{ fontFamily: displayFont, fontSize: `${tagPx}px`, color: headerText }}
      >
        {team.teamTag}
      </span>
      {showFlag && !flagFirst ? <Top4Flag team={team} flagSvgUrl={flagSvgUrl} sizePx={flagPx} /> : null}
    </div>
  );

  return (
    <div
      className="relative w-[228px] shrink-0 overflow-hidden shadow-2xl flex flex-col"
      style={{
        opacity: eliminated ? 0.48 : 1,
        border: isProbLeader ? `1px solid ${hexToRgba(w.lastManColor || '#FFFFFF', 0.7)}` : lineCss,
        borderRadius: `${w.borderRadius || 0}px`,
      }}
    >
      <div className="flex items-stretch min-h-[42px]">
        <div
          className="flex items-center gap-2 px-2 py-1.5 min-w-0 flex-1"
          style={{ background: headerBg }}
        >
          {identity}
          {barsOnHeader ? <Top4AliveBars aliveArr={aliveArr} color={aliveColor} sizePx={helmetPx} /> : null}
        </div>
        {helmetsOnHeader ? (
          <div className="flex items-center gap-0.5 px-1.5 shrink-0" style={{ background: w.bgColor2 || '#111111' }}>
            {aliveArr.map((isAlive, idx) => (
              <HelmetIcon key={idx} alive={isAlive} aliveColor={aliveColor} sizePx={helmetPx} />
            ))}
          </div>
        ) : null}
      </div>

      {showHelmetRow ? (
        <div
          className="flex items-center gap-0.5 px-2"
          style={{ background: statsBg, minHeight: `${Math.max(28, helmetPx + 8)}px` }}
        >
          {aliveArr.map((isAlive, idx) => (
            <HelmetIcon key={idx} alive={isAlive} aliveColor={aliveColor} sizePx={helmetPx} />
          ))}
        </div>
      ) : null}

      <div
        className="flex items-center justify-between px-2.5 h-[28px] leading-none"
        style={{ background: footerBg }}
      >
        <span
          className="font-black uppercase tracking-[0.04em]"
          style={{ fontFamily: displayFont, fontSize: `${wwcdPx}px`, color: footerText }}
        >
          {wwcdLabel}
        </span>
        <span
          className="font-black tabular-nums"
          style={{ fontFamily: numberFont, fontSize: `${pctPx}px`, color: pctText }}
        >
          {winProb}%
        </span>
      </div>

      <div
        data-top4-sheen
        className="pointer-events-none absolute inset-y-0 left-0 w-[34%] opacity-0"
        style={{
          background:
            'linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,245,0.34) 50%, rgba(255,255,255,0) 100%)',
        }}
      />
    </div>
  );
}

/** Shared editable Top 4 Endgame HUD (same brand design + Slam intro, NO outro!). */
export function Top4EndgameHudView({
  teams,
  rankBySlot,
  top4Probs,
  top4LeaderPct,
  widgetStyle,
  baseOrigin = 'http://127.0.0.1:3030',
  previewElapsedMs = null,
  style,
  onPointerDown,
  className = '',
}) {
  const localRef = useRef(null);
  const w = widgetStyle;
  const displayFont = resolveWidgetFont(w.displayFont, "'Oswald', sans-serif");
  const numberFont = resolveWidgetFont(w.numberFont, "'JetBrains Mono', monospace");
  const gradTarget = w.gradTarget || 'left';
  const customGrad = buildTop4GradientCss(w);
  const leftSurface =
    gradTarget === 'left' || gradTarget === 'both'
      ? customGrad
      : resolveSurfaceCss(w.accentColor, w.bgColor2 || shadeHex(w.accentColor, 0.55), w.bgOpacity, w.surfaceStyle || 'faceted');
  const rightBg = hexToRgba(w.bgColor || '#090B10', Math.min(1, w.bgOpacity + 0.04));
  const lineCol = hexToRgba(w.borderColor || '#FFFFFF', w.borderOpacity ?? 0.14);
  const lineCss = (w.borderWidth ?? 1) > 0 ? `${w.borderWidth ?? 1}px solid ${lineCol}` : 'none';
  const rightStyle =
    gradTarget === 'right' || gradTarget === 'both'
      ? { background: gradTarget === 'both' ? 'transparent' : customGrad, borderLeft: lineCss }
      : { backgroundColor: rightBg, borderLeft: lineCss };
  const hdrTxt = w.badgeTextColor || getContrastTextColor(w.accentColor);
  const rankTxtCol = w.rankTextColor || hdrTxt;
  const winTxtCol = w.winTextColor || hdrTxt;
  const logoPx = Number(w.logoSize) > 0 ? Math.max(16, Math.min(44, Number(w.logoSize))) : 28;
  const rankPx = Number(w.numberFontSize) > 0 ? Math.min(24, Number(w.numberFontSize)) : 11;
  const winPx = Number(w.subFontSize) > 0 ? Math.min(20, Number(w.subFontSize)) : 9;
  const rankWinGap = Number.isFinite(Number(w.rankWinGap)) ? Math.max(0, Math.min(12, Number(w.rankWinGap))) : 2;
  const showLogo = w.showLogo !== false;
  const isPreset2 = w.layoutPreset === 'preset2';
  const stockLayout = ['crimson', 'forest', 'ember', 'teal', 'slate'].includes(w.layoutPreset)
    ? w.layoutPreset
    : '';
  const aliveHelmetCol =
    w.leaderBarColor && w.leaderBarColor !== '#FFFFFF'
      ? w.leaderBarColor
      : isPreset2
      ? '#5CE65C'
      : '#2DD4A0';
  const teamFontSize = Math.max(14, Math.min(34, w.fontSize + 2));
  const wwcdLabelText = String(w.stage2Text || '').trim() || 'WWCD';
  const p2TopBg =
    gradTarget === 'right' || gradTarget === 'both'
      ? customGrad
      : hexToRgba(w.bgColor || '#162F35', Math.min(1, w.bgOpacity + 0.06));
  const p2BotBg =
    gradTarget === 'left' || gradTarget === 'both'
      ? customGrad
      : resolveSurfaceCss(
          w.accentColor || '#2EE5CE',
          w.bgColor2 || shadeHex(w.accentColor || '#2EE5CE', 0.72),
          w.bgOpacity,
          w.surfaceStyle || 'solid'
        );
  const p2BotTxt = w.badgeTextColor || getContrastTextColor(w.accentColor || '#2EE5CE');
  const p2LogoPx = Number(w.logoSize) > 0 ? Math.max(24, Math.min(54, Number(w.logoSize))) : 42;
  const p2WwcdPx = Number(w.subFontSize) > 0 ? Math.max(12, Math.min(28, Number(w.subFontSize))) : 21;
  const p2PctPx = Number(w.numberFontSize) > 0 ? Math.max(12, Math.min(30, Number(w.numberFontSize))) : 22;

  useEffect(() => {
    if (previewElapsedMs === null || previewElapsedMs === undefined) return undefined;
    const el = localRef.current;
    if (!el) return undefined;
    const tl = animateTop4HudIntro(el, w, null, { autoPlay: false });
    tl?.pause(Math.max(0, previewElapsedMs / 1000));
    return () => tl?.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewElapsedMs, w.slamMs, w.showSheen, w.showSlamFlash, w.showShutterBars]);

  return (
    <div
      ref={localRef}
      onPointerDown={onPointerDown}
      className={`relative overflow-visible ${className}`}
      style={{
        transform: `translate(calc(-50% + ${w.x}px), ${w.y}px) scale(${w.scale})`,
        transformOrigin: 'center bottom',
        ...style,
      }}
    >
      {/* 4 separate sleek PMGC-style horizontal team cards, always centered for 4/3/2/1 teams */}
      <div
        data-top4-body
        className="relative flex flex-nowrap items-stretch justify-center gap-2.5"
      >
        {teams.map((team) => {
          const overallRank = rankBySlot?.get(team.slotNumber) ?? '-';
          const eliminated = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);
          const aliveArr = normalizeAliveMask(team.aliveMask, eliminated ? 0 : (team.aliveCount ?? 0));
          const winProb = top4Probs.get(team.slotNumber) ?? 0;
          const isProbLeader = !eliminated && winProb > 0 && winProb === top4LeaderPct;
          const flagSvgUrl = isPreset2 || stockLayout
            ? getCountryFlagDataUrl(team.countryCode || '', team.countryFlag || '')
            : '';

          if (stockLayout) {
            return (
              <Top4StockCard
                key={team.slotNumber}
                layout={stockLayout}
                team={team}
                eliminated={eliminated}
                aliveArr={aliveArr}
                winProb={winProb}
                isProbLeader={isProbLeader}
                flagSvgUrl={flagSvgUrl}
                widget={w}
                baseOrigin={baseOrigin}
                displayFont={displayFont}
                numberFont={numberFont}
                lineCss={lineCss}
              />
            );
          }

          if (isPreset2) {
            return (
              <div
                key={team.slotNumber}
                className="relative w-[248px] shrink-0 overflow-hidden shadow-2xl flex flex-col"
                style={{
                  opacity: eliminated ? 0.48 : 1,
                  border: isProbLeader
                    ? `1px solid ${hexToRgba(w.lastManColor || '#FFFFFF', 0.7)}`
                    : lineCss,
                  borderRadius: `${w.borderRadius}px`,
                }}
              >
                {/* Top Dark Row: [Flag] [Logo] | [4 Vertical Alive Bars] */}
                <div
                  className="flex items-center justify-between gap-2 px-3 h-[64px]"
                  style={{ background: p2TopBg }}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {flagSvgUrl ? (
                      <img
                        src={flagSvgUrl}
                        alt={team.countryCode || ''}
                        className="object-cover shrink-0 border border-white/20"
                        style={{
                          width: `${Number(w.flagSize) > 0 ? w.flagSize : 28}px`,
                          height: `${Math.round((Number(w.flagSize) > 0 ? w.flagSize : 28) * 0.64)}px`,
                        }}
                      />
                    ) : team.countryFlag ? (
                      <span
                        className="leading-none shrink-0"
                        style={{ fontSize: `${Math.round((Number(w.flagSize) > 0 ? w.flagSize : 28) * 0.64)}px` }}
                      >
                        {team.countryFlag}
                      </span>
                    ) : null}
                    {showLogo && (
                      <TeamBadge
                        tag={team.teamTag}
                        logoPath={team.teamLogoPath}
                        baseOrigin={baseOrigin}
                        sizePx={p2LogoPx}
                        plain
                        eliminated={eliminated}
                        fontFamily={displayFont}
                      />
                    )}
                    {!showLogo && (
                      <span
                        className="font-extrabold tracking-[0.05em] uppercase leading-none truncate"
                        style={{
                          fontFamily: displayFont,
                          fontSize: `${teamFontSize}px`,
                          color: w.textColor,
                        }}
                      >
                        {team.teamTag}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-[5px] shrink-0">
                    {aliveArr.map((isAlive, idx) => {
                      const barH = Number(w.helmetSize) > 0 ? Math.max(20, Number(w.helmetSize) + 12) : 36;
                      const barW = Math.max(7, Math.round(barH * 0.3));
                      return (
                        <span
                          key={idx}
                          className="block rounded-[1px] transition-colors duration-200"
                          style={{
                            width: `${barW}px`,
                            height: `${barH}px`,
                            backgroundColor: isAlive
                              ? aliveHelmetCol
                              : 'rgba(148, 163, 184, 0.44)',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Full-Width WWCD + Percentage Strip */}
                <div
                  className="flex items-center justify-between px-3.5 h-[34px] leading-none"
                  style={{ background: p2BotBg }}
                >
                  <span
                    className="font-black uppercase tracking-[0.04em]"
                    style={{
                      fontFamily: displayFont,
                      fontSize: `${p2WwcdPx}px`,
                      color: p2BotTxt,
                    }}
                  >
                    {wwcdLabelText}
                  </span>
                  <span
                    className="font-black tabular-nums tracking-[0.02em]"
                    style={{
                      fontFamily: numberFont,
                      fontSize: `${p2PctPx}px`,
                      color: w.winTextColor || p2BotTxt,
                    }}
                  >
                    {winProb}%
                  </span>
                </div>

                <div
                  data-top4-sheen
                  className="pointer-events-none absolute inset-y-0 left-0 w-[34%] opacity-0"
                  style={{
                    background:
                      'linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,245,0.34) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            );
          }

          return (
            <div
              key={team.slotNumber}
              className="relative w-[258px] shrink-0 overflow-hidden shadow-2xl"
              style={{
                opacity: eliminated ? 0.48 : 1,
                border: isProbLeader ? `1px solid ${hexToRgba(w.lastManColor || '#FFFFFF', 0.65)}` : lineCss,
                borderRadius: `${w.borderRadius}px`,
              }}
            >
              <div
                className="flex items-stretch h-[54px]"
                style={gradTarget === 'both' ? { background: customGrad } : undefined}
              >
                {/* Left Colored/Gradient Team Section: Logo -> Tag -> #Rank/Win% aligned right */}
                <div
                  className="flex items-center gap-1.5 px-2.5 flex-1 min-w-0 overflow-hidden"
                  style={gradTarget === 'both' ? undefined : { background: leftSurface }}
                >
                  {showLogo && (
                    <TeamBadge
                      tag={team.teamTag}
                      logoPath={team.teamLogoPath}
                      baseOrigin={baseOrigin}
                      sizePx={logoPx}
                      plain
                      eliminated={eliminated}
                      fontFamily={displayFont}
                    />
                  )}
                  <span
                    className="font-extrabold tracking-[0.05em] uppercase leading-none truncate flex-1 min-w-0"
                    style={{
                      fontFamily: displayFont,
                      fontSize: `${teamFontSize}px`,
                      color: w.textColor,
                    }}
                  >
                    {team.teamTag}
                  </span>
                  <div
                    className="flex flex-col items-end justify-center leading-none shrink-0 ml-auto min-w-[26px]"
                    style={{ gap: `${rankWinGap}px` }}
                  >
                    <span
                      className="font-bold opacity-90 tabular-nums"
                      style={{
                        color: rankTxtCol,
                        fontFamily: numberFont,
                        fontSize: `${rankPx}px`,
                      }}
                    >
                      #{overallRank}
                    </span>
                    <span
                      className="font-bold uppercase opacity-75 tabular-nums"
                      style={{
                        color: winTxtCol,
                        fontFamily: numberFont,
                        fontSize: `${winPx}px`,
                      }}
                    >
                      {winProb}%
                    </span>
                  </div>
                </div>

                {/* Right Dark Status Section with 4 PUBG Helmet Icons (shrink-0 = guaranteed unclipped!) */}
                <div
                  className="flex items-center justify-center gap-1 px-2 shrink-0 min-w-[112px]"
                  style={rightStyle}
                >
                  {aliveArr.map((isAlive, idx) => (
                    <HelmetIcon
                      key={idx}
                      alive={isAlive}
                      aliveColor={aliveHelmetCol}
                      sizePx={Number(w.helmetSize) > 0 ? w.helmetSize : 20}
                    />
                  ))}
                </div>
              </div>

              {/* Thin Bottom Survival % Progress Bar */}
              <SurvivalBar
                percent={winProb}
                isLeader={isProbLeader}
                leaderColor={isProbLeader ? aliveHelmetCol : 'rgba(255,255,255,0.4)'}
              />

              {/* Subtle sheen sweep across each card */}
              <div
                data-top4-sheen
                className="pointer-events-none absolute inset-y-0 left-0 w-[34%] opacity-0"
                style={{
                  background:
                    'linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,245,0.34) 50%, rgba(255,255,255,0) 100%)',
                }}
              />
            </div>
          );
        })}

        {/* Shared Impact Flash */}
        <div data-top4-flash className="pointer-events-none absolute inset-0 bg-[#FFFFF5] opacity-0" />
      </div>

      {/* Intro Shutter Bars (NO TOP 4 ENDGAME text, NO OUTRO) */}
      <div
        data-top4-shutter-top
        className="pointer-events-none absolute top-[6px] left-1/2 -translate-x-1/2 w-[900px] h-[12px] bg-white opacity-0"
      />
      <div
        data-top4-shutter-bot
        className="pointer-events-none absolute bottom-[6px] left-1/2 -translate-x-1/2 w-[900px] h-[10px] bg-white opacity-0"
      />
    </div>
  );
}

/** Shared editable Top Match Status Pill (used by live /overlay AND Studio Pin Preview). */
export function StatusPillView({
  playersRemaining = 0,
  teamsAlive = 0,
  wsConnected = true,
  widgetStyle,
  style,
  onPointerDown,
  className = '',
}) {
  const w = widgetStyle;
  const displayFont = resolveWidgetFont(w.displayFont, "'Oswald', sans-serif");
  const numberFont = resolveWidgetFont(w.numberFont, "'JetBrains Mono', monospace");
  const bg = hexToRgba(w.bgColor, w.bgOpacity);
  const subText = hexToRgba(w.textColor, 0.65);
  const labelFontSize = Math.max(9, Math.round(w.fontSize * 0.5));
  const lineCol = hexToRgba(w.borderColor || '#FFFFFF', w.borderOpacity ?? 0.11);
  const lineCss = (w.borderWidth ?? 1) > 0 ? `${w.borderWidth ?? 1}px solid ${lineCol}` : 'none';
  const badgeBg = w.badgeBgColor || w.accentColor;
  const badgeTxt = w.badgeTextColor || getContrastTextColor(badgeBg);
  const padX = w.padX ?? 14;
  const padY = w.padY ?? 6;
  const hasCustomGrad = Array.isArray(w.gradStops) && w.gradStops.length >= 2;
  const gTarget = w.gradTarget || 'left';
  const customGrad = buildTop4GradientCss(w, { fallbackColor1: badgeBg, fallbackColor2: shadeHex(badgeBg, 0.55) });
  const containerBg =
    hasCustomGrad && (gTarget === 'right' || gTarget === 'both' || gTarget === 'all')
      ? customGrad
      : bg;
  const badgeSurface =
    hasCustomGrad && (gTarget === 'left' || gTarget === 'both' || gTarget === 'all')
      ? gTarget === 'both' || gTarget === 'all'
        ? 'transparent'
        : customGrad
      : badgeBg;

  return (
    <div
      data-testid="status-pill"
      onPointerDown={onPointerDown}
      className={`flex items-stretch overflow-hidden ${className}`}
      style={{
        background: containerBg,
        border: lineCss,
        borderRadius: `${w.borderRadius}px`,
        transform: `translate(calc(-50% + ${w.x}px), ${w.y}px) scale(${w.scale})`,
        transformOrigin: 'center top',
        ...style,
      }}
    >
      <div
        className="flex items-center"
        style={{ background: badgeSurface, color: badgeTxt, padding: `${padY}px ${padX}px`, borderRight: lineCss }}
      >
        <span
          className="font-bold tracking-[0.12em] uppercase leading-none"
          style={{ fontFamily: displayFont, fontSize: `${labelFontSize}px` }}
        >
          {wsConnected ? 'LIVE' : 'OFFLINE'}
        </span>
      </div>

      <div className="flex items-baseline gap-2" style={{ padding: `${padY}px ${padX}px`, borderRight: lineCss }}>
        <span
          className="font-bold tracking-[0.1em] uppercase"
          style={{ fontFamily: displayFont, fontSize: `${labelFontSize}px`, color: subText }}
        >
          ALIVE
        </span>
        <AnimatedCounter
          value={playersRemaining}
          className="leading-none font-bold tabular-nums"
          style={{ fontFamily: numberFont, fontSize: `${w.fontSize}px`, color: w.textColor }}
        />
      </div>

      <div className="flex items-baseline gap-2" style={{ padding: `${padY}px ${padX}px` }}>
        <span
          className="font-bold tracking-[0.1em] uppercase"
          style={{ fontFamily: displayFont, fontSize: `${labelFontSize}px`, color: subText }}
        >
          TEAMS
        </span>
        <AnimatedCounter
          value={teamsAlive}
          className="leading-none font-bold tabular-nums"
          style={{ fontFamily: numberFont, fontSize: `${w.fontSize}px`, color: w.textColor }}
        />
      </div>
    </div>
  );
}

/** Shared editable Right Overall Standings Sidebar (used by live /overlay AND Studio Pin Preview). */
export const LiveSidebarView = React.forwardRef(function LiveSidebarView(
  {
    sortedLeaderboard,
    teamsAlive = 0,
    confirmedThroneSlot = null,
    widgetStyle,
    crownCfg,
    pinnedWidgetKey = null,
    baseOrigin = 'http://127.0.0.1:3030',
    sidebarListRef = null,
    rowRefs = null,
    style,
    onPointerDown,
    className = '',
  },
  ref
) {
  const w = widgetStyle;
  const displayFont = resolveWidgetFont(w.displayFont, "'Oswald', sans-serif");
  const numberFont = resolveWidgetFont(w.numberFont, "'JetBrains Mono', monospace");
  const bg = hexToRgba(w.bgColor, w.bgOpacity);
  const rowBg = hexToRgba(w.bgColor, Math.max(0, w.bgOpacity - 0.05));
  const subText = hexToRgba(w.textColor, 0.58);
  const ptsFontSize = Math.max(11, Math.round(w.fontSize + 1));
  const tagFontSize = Math.max(10, Math.round(w.fontSize - 1));
  const rankFontSize = Math.max(12, Math.round(w.fontSize + 2));
  const hasCustomGrad = Array.isArray(w.gradStops) && w.gradStops.length >= 2;
  const gTarget = w.gradTarget || 'left';
  const customGrad = buildTop4GradientCss(w, { fallbackColor1: w.accentColor, fallbackColor2: shadeHex(w.accentColor, 0.55) });
  const sidebarBg = hasCustomGrad && (gTarget === 'both' || gTarget === 'all') ? customGrad : bg;
  const headerBg =
    hasCustomGrad && (gTarget === 'left' || gTarget === 'all')
      ? customGrad
      : hexToRgba(w.bgColor, Math.min(1, w.bgOpacity + 0.04));
  const rowSurface = hasCustomGrad && gTarget === 'right' ? customGrad : rowBg;

  return (
    <aside
      ref={ref}
      data-testid="live-sidebar"
      onPointerDown={onPointerDown}
      className={`w-[348px] border border-white/15 overflow-hidden shadow-2xl ${className}`}
      style={{
        background: sidebarBg,
        borderRadius: `${w.borderRadius}px`,
        transform: `translate(${w.x}px, ${w.y}px) scale(${w.scale})`,
        transformOrigin: 'top right',
        ...style,
      }}
    >
      <div
        className="flex items-center justify-between px-3 py-2 border-b border-white/10"
        style={{ background: headerBg }}
      >
        <div className="flex items-center gap-2">
          <span className="w-1 h-3.5" style={{ backgroundColor: w.accentColor }} />
          <span
            className="font-bold tracking-[0.12em] uppercase"
            style={{ fontFamily: displayFont, fontSize: `${w.fontSize}px`, color: w.textColor }}
          >
            OVERALL STANDINGS
          </span>
        </div>
        <div
          className="grid grid-cols-[44px_38px_46px] gap-1 text-right text-[10px] font-bold tracking-widest uppercase"
          style={{ fontFamily: numberFont, color: subText }}
        >
          <span className="text-center">ALIVE</span>
          <span>ELIM</span>
          <span style={{ color: w.textColor }}>PTS</span>
        </div>
      </div>

      {sortedLeaderboard.length === 0 ? (
        <div className="px-4 py-6 text-center">
          <p className="text-[11px] font-semibold tracking-[0.14em] uppercase" style={{ color: subText }}>
            AWAITING BROADCAST TICK
          </p>
          {pinnedWidgetKey === 'throneCrown' && crownCfg.enabled && (
            <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-white/5 border border-white/10">
              <span className="text-[12px] font-bold" style={{ fontFamily: displayFont, color: w.textColor }}>
                #1 TEAM
              </span>
              <Crown
                style={{
                  width: `${crownCfg.iconSize}px`,
                  height: `${crownCfg.iconSize}px`,
                  color: crownCfg.crownColor,
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <div ref={sidebarListRef} className="divide-y divide-white/[0.06] p-1 space-y-[2px]">
          {sortedLeaderboard.map((team, idx) => {
            const rank = idx + 1;
            const eliminated = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);
            const aliveArr = normalizeAliveMask(team.aliveMask, eliminated ? 0 : (team.aliveCount ?? 0));
            const showThroneCrown =
              crownCfg.enabled &&
              ((pinnedWidgetKey === 'throneCrown' && idx === 0) ||
                (teamsAlive > 0 && teamsAlive <= 10 && confirmedThroneSlot === team.slotNumber));

            return (
              <div
                key={team.slotNumber}
                data-slot-key={team.slotNumber}
                ref={(el) => {
                  if (!rowRefs) return;
                  if (el) rowRefs.current.set(team.slotNumber, el);
                  else rowRefs.current.delete(team.slotNumber);
                }}
                className="relative flex items-center justify-between h-[36px] px-2 border border-white/10 rounded-[2px] overflow-hidden transition-opacity duration-300"
                style={{ background: rowSurface, opacity: eliminated ? 0.45 : 1 }}
              >
                <div
                  data-flash-bar
                  className="pointer-events-none absolute inset-0 opacity-0"
                  style={{ backgroundColor: hexToRgba(w.accentColor, 0.22) }}
                />

                <div className="relative flex items-center gap-2 min-w-0 flex-1 pr-2">
                  <span
                    className="w-5 text-center font-bold leading-none tabular-nums"
                    style={{
                      fontFamily: displayFont,
                      fontSize: `${rankFontSize}px`,
                      color: rank <= 3 && !eliminated ? w.textColor : subText,
                    }}
                  >
                    {rank}
                  </span>

                  <TeamBadge
                    tag={team.teamTag}
                    logoPath={team.teamLogoPath}
                    baseOrigin={baseOrigin}
                    sizeClass="w-6 h-6"
                    eliminated={eliminated}
                    fontFamily={displayFont}
                  />

                  <span
                    className="truncate font-bold tracking-wider uppercase inline-flex items-center gap-1"
                    style={{ fontFamily: displayFont, fontSize: `${tagFontSize}px`, color: w.textColor }}
                  >
                    {team.teamTag || `SLOT ${team.slotNumber}`}
                    {showThroneCrown && (
                      <Crown
                        aria-label="Throne Leader"
                        className="shrink-0"
                        style={{
                          width: `${crownCfg.iconSize}px`,
                          height: `${crownCfg.iconSize}px`,
                          color: crownCfg.crownColor,
                        }}
                      />
                    )}
                  </span>
                </div>

                <div className="relative grid grid-cols-[44px_38px_46px] items-center gap-1 shrink-0">
                  <div className="flex items-center justify-center gap-[3px]">
                    {aliveArr.map((isAlive, pIdx) => (
                      <span
                        key={pIdx}
                        className="w-[7px] h-[14px]"
                        style={{
                          backgroundColor: isAlive ? '#38BDF8' : 'rgba(148,163,184,0.28)',
                          boxShadow: isAlive ? '0 0 6px rgba(56,189,248,0.55)' : 'none',
                        }}
                      />
                    ))}
                  </div>

                  <AnimatedCounter
                    value={team.teamKills ?? 0}
                    className="text-right font-bold tabular-nums"
                    style={{ fontFamily: numberFont, fontSize: `${w.fontSize}px`, color: hexToRgba(w.textColor, 0.88) }}
                  />

                  <AnimatedCounter
                    value={computeLiveOverallPts(team)}
                    className="text-right font-extrabold tabular-nums"
                    style={{ fontFamily: numberFont, fontSize: `${ptsFontSize}px`, color: w.textColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
});

/**
 * Studio-only 1920x1080 scaled preview layer that displays the exact live PMGC widget
 * when pinned or test-triggered, with direct pointer drag for Canva-style X/Y moves.
 */
export function PmgcWidgetPreviewLayer({
  widgets,
  pinnedWidgetKey = null,
  studioSelectedWidgetKey = null,
  testEvent = null,
  onUpdateWidgetOffset = null,
  onCloseTestEvent = null,
}) {
  const hostRef = useRef(null);
  const previewBannerRef = useRef(null);
  const previewTop4Ref = useRef(null);
  const [scale, setScale] = useState(0.5);
  const dragRef = useRef(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width || 960;
      setScale(w / 1920);
    });
    ro.observe(el);
    setScale((el.clientWidth || 960) / 1920);
    return () => ro.disconnect();
  }, []);

  const merged = useMemo(() => mergeOverlayWidgets(widgets), [widgets]);

  useEffect(() => {
    if (!testEvent || pinnedWidgetKey) return undefined;
    if (testEvent.eventType === 'TOP4_INTRO' && previewTop4Ref.current) {
      const top4El = previewTop4Ref.current;
      const tl = animateTop4HudIntro(top4El, merged.top4Endgame, () => {
        onCloseTestEvent?.();
      });
      return () => {
        tl?.kill();
        resetBroadcastBanner(top4El);
      };
    }
    if (isStandaloneFlareEvent(testEvent, merged)) {
      return undefined; // Driven directly by standalone 5-phase GSAP banner + onComplete
    }
    const el = previewBannerRef.current;
    if (el) {
      const wk = EVENT_TYPE_TO_WIDGET_KEY[testEvent.eventType];
      const wStyle = (wk && merged[wk]) || {};
      const tl = animateBroadcastBanner(el, () => {
        resetBroadcastBanner(el);
        onCloseTestEvent?.();
      }, wStyle);
      return () => {
        tl?.kill();
        resetBroadcastBanner(el);
      };
    }
    const timer = setTimeout(() => onCloseTestEvent?.(), 3500);
    return () => clearTimeout(timer);
  }, [testEvent?._ts, pinnedWidgetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ensure switching layers or unpinning never leaves a hidden GSAP state behind
  useEffect(() => {
    resetBroadcastBanner(previewBannerRef.current);
    resetBroadcastBanner(previewTop4Ref.current);
  }, [studioSelectedWidgetKey, pinnedWidgetKey]);

  const sampleProbs = useMemo(() => computeTop4SurvivalProbs(SAMPLE_TOP4_TEAMS), []);
  const sampleRankMap = useMemo(
    () => new Map(SAMPLE_TOP4_TEAMS.map((t, i) => [t.slotNumber, i + 1])),
    []
  );
  const sampleLeaderPct = useMemo(() => Math.max(...Array.from(sampleProbs.values()), 0), [sampleProbs]);

  const startDrag = (widgetKey, e, mode = 'move') => {
    if (!onUpdateWidgetOffset) return;
    e.preventDefault();
    e.stopPropagation();
    const curW = merged[widgetKey];
    const isCrownKey = widgetKey === 'throneCrown';
    dragRef.current = {
      key: widgetKey,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: curW?.x || 0,
      origY: curW?.y || 0,
      origScale: isCrownKey ? (curW?.iconSize || 14) : (curW?.scale || 1),
      stageScale: Math.max(0.1, scale),
    };
    const onMove = (ev) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.mode === 'resize') {
        const deltaPx = (ev.clientX - d.startX + (ev.clientY - d.startY)) / d.stageScale;
        if (isCrownKey) {
          const nextSize = Math.round(Math.max(10, Math.min(48, d.origScale + deltaPx * 0.15)));
          onUpdateWidgetOffset(d.key, { iconSize: nextSize });
        } else {
          const nextScale = Number(Math.max(0.5, Math.min(1.8, d.origScale + deltaPx * 0.0028)).toFixed(2));
          onUpdateWidgetOffset(d.key, { scale: nextScale });
        }
        return;
      }
      const dx = Math.round((ev.clientX - d.startX) / d.stageScale);
      const dy = Math.round((ev.clientY - d.startY) / d.stageScale);
      onUpdateWidgetOffset(d.key, {
        x: Math.max(-1920, Math.min(1920, d.origX + dx)),
        y: Math.max(-1080, Math.min(1080, d.origY + dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      flushOverlayWidgetsSync();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderCanvaHandles = (widgetKey, metaLabel, wObj) => {
    const isCrownKey = widgetKey === 'throneCrown';
    const sizeText = isCrownKey
      ? `${wObj.iconSize}px`
      : `${Math.round((wObj.scale ?? 1) * 100)}%`;
    return (
      <>
        <div
          className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-black/90 border border-[#D7FF00]/70 text-[#D7FF00] text-[12px] font-semibold whitespace-nowrap shadow-lg"
        >
          {metaLabel} · X {wObj.x || 0}px · Y {wObj.y || 0}px · {sizeText}
        </div>
        {[
          { id: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
          { id: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
          { id: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' },
          { id: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
        ].map((h) => (
          <button
            key={h.id}
            type="button"
            aria-label={`Ubah saiz ${metaLabel}`}
            onPointerDown={(e) => startDrag(widgetKey, e, 'resize')}
            className={`absolute ${h.cls} z-10 w-4 h-4 rounded-full bg-white border-2 border-[#D7FF00] shadow-md hover:scale-125 transition-transform pointer-events-auto`}
          />
        ))}
      </>
    );
  };

  const effectivePreviewKey = pinnedWidgetKey || studioSelectedWidgetKey || null;
  const activeBannerEvent =
    (effectivePreviewKey && WIDGET_SAMPLE_EVENTS[effectivePreviewKey]) || testEvent || null;
  const activeBannerKey = activeBannerEvent ? EVENT_TYPE_TO_WIDGET_KEY[activeBannerEvent.eventType] : null;
  const showStatusPill = effectivePreviewKey === 'statusPill';
  const showSidebar = effectivePreviewKey === 'liveSidebar';
  const showTop4 = effectivePreviewKey === 'top4Endgame';
  const showCrown = false; // Replaced by UNSTOPPABLE banner via WIDGET_SAMPLE_EVENTS.throneCrown

  if (!activeBannerEvent && !showStatusPill && !showSidebar && !showTop4 && !showCrown) return null;

  return (
    <div ref={hostRef} className="pointer-events-none absolute inset-0 overflow-hidden z-20">
      <div
        className="relative w-[1920px] h-[1080px] origin-top-left"
        style={{ transform: `scale(${scale})` }}
      >
        {showStatusPill && (
          <div className="absolute top-6 left-1/2 pointer-events-auto cursor-move">
            <div
              className="relative inline-block"
              style={{
                transform: `translate(calc(-50% + ${merged.statusPill.x}px), ${merged.statusPill.y}px) scale(${merged.statusPill.scale})`,
                transformOrigin: 'center top',
              }}
            >
              {renderCanvaHandles('statusPill', OVERLAY_WIDGET_META.statusPill.label, merged.statusPill)}
              <StatusPillView
                playersRemaining={28}
                teamsAlive={9}
                wsConnected
                widgetStyle={merged.statusPill}
                style={{ transform: 'none' }}
                onPointerDown={(e) => startDrag('statusPill', e, 'move')}
                className="outline outline-2 outline-dashed outline-[#D7FF00]/80"
              />
            </div>
          </div>
        )}

        {showSidebar && (
          <div className="absolute top-7 right-7 pointer-events-auto cursor-move">
            <div
              className="relative inline-block"
              style={{
                transform: `translate(${merged.liveSidebar.x}px, ${merged.liveSidebar.y}px) scale(${merged.liveSidebar.scale})`,
                transformOrigin: 'top right',
              }}
            >
              {renderCanvaHandles('liveSidebar', OVERLAY_WIDGET_META.liveSidebar.label, merged.liveSidebar)}
              <LiveSidebarView
                sortedLeaderboard={SAMPLE_TOP4_TEAMS}
                teamsAlive={9}
                confirmedThroneSlot={SAMPLE_TOP4_TEAMS[0].slotNumber}
                widgetStyle={merged.liveSidebar}
                crownCfg={merged.throneCrown}
                style={{ transform: 'none' }}
                onPointerDown={(e) => startDrag('liveSidebar', e, 'move')}
                className="outline outline-2 outline-dashed outline-[#D7FF00]/80"
              />
            </div>
          </div>
        )}

        {activeBannerEvent && activeBannerKey && (
          <div className="absolute bottom-44 left-1/2 pointer-events-auto cursor-move">
            <div
              className="relative inline-block"
              style={{
                transform: `translate(calc(-50% + ${merged[activeBannerKey].x}px), ${merged[activeBannerKey].y}px) scale(${merged[activeBannerKey].scale})`,
                transformOrigin: 'center center',
              }}
            >
              {renderCanvaHandles(activeBannerKey, OVERLAY_WIDGET_META[activeBannerKey]?.label || activeBannerKey, merged[activeBannerKey])}
              <PmgcEventBannerView
                key={`${activeBannerKey}:${testEvent?._ts || 'static'}:${resolveEffectiveAnimStyle(activeBannerEvent, merged)}`}
                ref={previewBannerRef}
                event={activeBannerEvent}
                widgets={merged}
                staticGuide={isStandaloneFlareEvent(activeBannerEvent, merged) && !testEvent}
                replayKey={testEvent?._ts || 0}
                onComplete={isStandaloneFlareEvent(activeBannerEvent, merged) && testEvent ? () => onCloseTestEvent?.() : null}
                style={{ transform: 'none' }}
                onPointerDown={(e) => startDrag(activeBannerKey, e, 'move')}
                className="outline outline-2 outline-dashed outline-[#D7FF00]/80"
              />
            </div>
          </div>
        )}

        {showTop4 && (
          <div ref={previewTop4Ref} className="absolute bottom-7 left-1/2 pointer-events-auto cursor-move">
            <div
              className="relative w-[1260px]"
              style={{
                transform: `translate(calc(-50% + ${merged.top4Endgame.x}px), ${merged.top4Endgame.y}px) scale(${merged.top4Endgame.scale})`,
                transformOrigin: 'center bottom',
              }}
            >
              {renderCanvaHandles('top4Endgame', OVERLAY_WIDGET_META.top4Endgame.label, merged.top4Endgame)}
              <Top4EndgameHudView
                key={`top4:${testEvent?._ts || 'static'}`}
                teams={SAMPLE_TOP4_TEAMS}
                rankBySlot={sampleRankMap}
                top4Probs={sampleProbs}
                top4LeaderPct={sampleLeaderPct}
                widgetStyle={merged.top4Endgame}
                style={{ transform: 'none' }}
                onPointerDown={(e) => startDrag('top4Endgame', e, 'move')}
                className="outline outline-2 outline-dashed outline-[#D7FF00]/80"
              />
            </div>
          </div>
        )}

        {showCrown && (
          <div
            onPointerDown={(e) => startDrag('throneCrown', e, 'move')}
            className="absolute top-14 right-10 pointer-events-auto cursor-move"
            style={{
              transform: `translate(${merged.throneCrown.x || 0}px, ${merged.throneCrown.y || 0}px)`,
            }}
          >
            <div className="relative bg-[#0B0D12]/90 border border-white/[0.15] outline outline-2 outline-dashed outline-[#D7FF00]/80 px-4 py-2 flex items-center gap-2.5">
              {[
                { id: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
                { id: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
                { id: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' },
                { id: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
              ].map((h) => (
                <button
                  key={h.id}
                  type="button"
                  aria-label="Ubah saiz Mahkota Throne"
                  onPointerDown={(e) => startDrag('throneCrown', e, 'resize')}
                  className={`absolute ${h.cls} w-3.5 h-3.5 rounded-full bg-white border-2 border-[#D7FF00] shadow-md pointer-events-auto`}
                />
              ))}
              <span
                className="text-[20px] font-bold tracking-wider text-white uppercase inline-flex items-center gap-2"
                style={{ fontFamily: "'Oswald', sans-serif" }}
              >
                #1 MBDK
                {merged.throneCrown.enabled && (
                  <Crown
                    style={{
                      width: `${merged.throneCrown.iconSize * 1.4}px`,
                      height: `${merged.throneCrown.iconSize * 1.4}px`,
                      color: merged.throneCrown.crownColor,
                    }}
                  />
                )}
              </span>
              <span className="text-[11px] font-mono text-zinc-400">
                {merged.throneCrown.enabled ? `${merged.throneCrown.iconSize}px` : 'OFF'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ObsOverlayCanvas() {
  const [tick, setTick] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [forceShowOverall, setForceShowOverall] = useState(false);
  const [viewportScale, setViewportScale] = useState(1);
  const [overlayWidgets, setOverlayWidgets] = useState(() => loadOverlayWidgetsLocal());
  const [pinnedWidgetKey, setPinnedWidgetKey] = useState(null);
  const [wwcdBumperEvent, setWwcdBumperEvent] = useState(null);

  const stageRef = useRef(null);
  const sidebarListRef = useRef(null);
  const sidebarPanelRef = useRef(null);
  const top4PanelRef = useRef(null);
  const bannerRef = useRef(null);

  const flipStateRef = useRef(null);
  const prevStatsRef = useRef(new Map());
  const rowRefs = useRef(new Map());
  const latestTickRef = useRef(null);
  const overlayWidgetsRef = useRef(overlayWidgets);
  const pinnedWidgetKeyRef = useRef(pinnedWidgetKey);
  useEffect(() => {
    overlayWidgetsRef.current = overlayWidgets;
  }, [overlayWidgets]);
  useEffect(() => {
    pinnedWidgetKeyRef.current = pinnedWidgetKey;
  }, [pinnedWidgetKey]);

  const handleAutoUnpin = useCallback(() => {
    if (!pinnedWidgetKeyRef.current) return;
    setPinnedWidgetKey(null);
    broadcastOverlayWidgetsMsg('OVERLAY_WIDGETS_PIN', {
      widgetKey: null,
      reason: 'LIVE_ACTIVITY',
    });
  }, []);

  const {
    activeEvent,
    confirmedThroneSlot,
    enqueueEvents,
    finishActiveEvent,
    resetTrackers: resetMatchTrackers,
    processSnapshot,
  } = usePmgcBroadcastController({
    widgets: overlayWidgets,
    onLiveActivityPinClear: handleAutoUnpin,
  });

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
        scrollbar-gutter: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: 100% !important;
      }
      html::-webkit-scrollbar, body::-webkit-scrollbar {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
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

  const handleWidgetControlMsg = useCallback((msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'OVERLAY_WIDGETS_SYNC' && msg.overlayWidgets) {
      const next = mergeOverlayWidgets(msg.overlayWidgets);
      setOverlayWidgets(next);
      saveOverlayWidgetsLocal(next);
    } else if (msg.type === 'OVERLAY_WIDGETS_PIN') {
      setPinnedWidgetKey(msg.widgetKey || null);
    } else if (msg.type === 'OVERLAY_WIDGETS_TEST' && msg.event) {
      enqueueEvents([msg.event], { bypassEnabledCheck: true });
    } else if (msg.type === 'OVERLAY_WWCD_BUMPER' && msg.event) {
      setWwcdBumperEvent({
        ...msg.event,
        _overrideConfig: msg.wwcdBumper || null,
        _ts: Date.now(),
      });
    } else if (msg.type === 'OVERLAY_WWCD_BUMPER_STOP') {
      setWwcdBumperEvent(null);
    } else if (msg.type === 'OVERLAY_RESET_TRACKERS') {
      resetMatchTrackers(latestTickRef.current?.matchId || '');
    }
  }, [enqueueEvents, resetMatchTrackers]);

  // Listen to BroadcastChannel + localStorage storage events for instant same-origin sync
  useEffect(() => {
    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(OVERLAY_WIDGETS_CHANNEL);
      channel.onmessage = (e) => handleWidgetControlMsg(e.data);
    }
    const onStorage = (e) => {
      if (e.key === OVERLAY_WIDGETS_STORAGE_KEY && e.newValue) {
        try {
          setOverlayWidgets(mergeOverlayWidgets(JSON.parse(e.newValue)));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [handleWidgetControlMsg]);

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
        if (!closed) {
          setWsConnected(true);
          // Cold-start handshake: request latest widget styles from Studio (zero Rust changes)
          try {
            ws?.send(JSON.stringify({ type: 'OVERLAY_WIDGETS_REQUEST' }));
          } catch {
            // noop
          }
        }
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
        if (msg.type === 'RESET_MATCH') {
          resetMatchTrackers('');
          return;
        }
        if (
          msg.type === 'DECK_ACK' &&
          (msg.command === 'OVERLAY_WIDGETS_SYNC' ||
            msg.command === 'OVERLAY_WIDGETS_PIN' ||
            msg.command === 'OVERLAY_WIDGETS_TEST' ||
            msg.command === 'OVERLAY_WWCD_BUMPER' ||
            msg.command === 'OVERLAY_WWCD_BUMPER_STOP' ||
            msg.command === 'OVERLAY_RESET_TRACKERS')
        ) {
          handleWidgetControlMsg(msg.payload);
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

          const board = sortLeaderboard(Array.isArray(msg.leaderboard) ? msg.leaderboard : []);
          const totalLobbyKills = Number.isFinite(Number(msg.totalConfirmedKills))
            ? Number(msg.totalConfirmedKills)
            : board.reduce((sum, t) => sum + (Number(t?.teamKills) || 0), 0);
          const curMatchId = String(msg.matchId || '');
          // Delegate tracker state, hysteresis, deduplication, auto-unpin & priority queue to shared hook
          const now = Number.isFinite(Number(msg.simNowMs)) ? Number(msg.simNowMs) : Date.now();
          const aliveTeamsCount = Number(msg.teamsAlive ?? board.filter((t) => !t.isEliminated).length);
          processSnapshot({
            matchId: curMatchId,
            leaderboard: board,
            teamsAlive: aliveTeamsCount,
            totalLobbyKills,
            nowMs: now,
            rawEvents: msg.events,
            hasPinnedPreview: Boolean(pinnedWidgetKeyRef.current),
          });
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
      if (ws) {
        try {
          ws.close();
        } catch {
          // noop
        }
      }
    };
  }, [wsUrl, enqueueEvents, processSnapshot, handleWidgetControlMsg, resetMatchTrackers]);

  const pinnedBannerEvent = pinnedWidgetKey ? WIDGET_SAMPLE_EVENTS[pinnedWidgetKey] || null : null;
  const displayedEvent = pinnedBannerEvent || activeEvent;

  // Animate active PMGC event banner using shared Eliminated-style motion DNA
  useEffect(() => {
    if (!activeEvent || pinnedBannerEvent) return undefined;
    if (isStandaloneFlareEvent(activeEvent, overlayWidgetsRef.current)) return undefined; // Driven by standalone 5-phase GSAP banner + onComplete
    const el = bannerRef.current;
    if (!el) return undefined;

    const wk = EVENT_TYPE_TO_WIDGET_KEY[activeEvent.eventType];
    const wStyle = (wk && overlayWidgetsRef.current?.[wk]) || {};
    const tl = animateBroadcastBanner(el, () => {
      finishActiveEvent();
    }, wStyle);

    return () => {
      tl?.kill();
    };
  }, [activeEvent, pinnedBannerEvent, finishActiveEvent]);

  const sortedLeaderboard = useMemo(() => {
    const raw = tick?.leaderboard || [];
    return sortLeaderboard(raw).slice(0, 20);
  }, [tick]);

  const top4Teams = useMemo(() => {
    const aliveOnly = sortedLeaderboard.filter((t) => !t.isEliminated && (t.aliveCount ?? 0) > 0);
    const chosen = (aliveOnly.length > 0 ? aliveOnly : sortedLeaderboard).slice(0, 4);
    if (chosen.length === 0 && pinnedWidgetKey === 'top4Endgame') return SAMPLE_TOP4_TEAMS;
    return chosen;
  }, [sortedLeaderboard, pinnedWidgetKey]);

  const top4Probs = useMemo(() => computeTop4SurvivalProbs(top4Teams), [top4Teams]);
  const top4LeaderPct = useMemo(() => {
    let maxP = 0;
    for (const v of top4Probs.values()) {
      if (v > maxP) maxP = v;
    }
    return maxP;
  }, [top4Probs]);

  const rankBySlot = useMemo(() => {
    const map = new Map();
    const list = sortedLeaderboard.length > 0 ? sortedLeaderboard : top4Teams;
    list.forEach((team, idx) => {
      map.set(team.slotNumber, idx + 1);
    });
    return map;
  }, [sortedLeaderboard, top4Teams]);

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
        const accentHex = overlayWidgetsRef.current.liveSidebar.accentColor;
        if (rowEl && flashEl) {
          gsap.fromTo(
            flashEl,
            { opacity: 0.9, scaleX: 1 },
            { opacity: 0, duration: 0.75, ease: 'power2.out' }
          );
          gsap.fromTo(
            rowEl,
            { borderColor: hexToRgba(accentHex, 0.85) },
            { borderColor: 'rgba(255, 255, 255, 0.1)', duration: 0.85, ease: 'power2.out' }
          );
        }
      }
      prevStatsRef.current.set(team.slotNumber, { kills: currKills, pts: currPts });
    }
  }, [orderKey, sortedLeaderboard]);

  const isTop4Pinned = pinnedWidgetKey === 'top4Endgame';
  const isTop4Mode = Boolean(
    isTop4Pinned ||
      (overlayWidgets.top4Endgame.enabled &&
        tick &&
        tick.uiMode === 'TOP_4_ENDGAME' &&
        !forceShowOverall &&
        sortedLeaderboard.length > 0)
  );

  // Animate sidebar vs Top 4 HUD transition
  useEffect(() => {
    const showSidebar =
      !hudHidden &&
      !sidebarHidden &&
      !isTop4Mode &&
      (overlayWidgets.liveSidebar.enabled || pinnedWidgetKey === 'liveSidebar');
    if (sidebarPanelRef.current) {
      gsap.to(sidebarPanelRef.current, {
        x: showSidebar ? 0 : 420,
        opacity: showSidebar ? 1 : 0,
        duration: 0.45,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }
    if (top4PanelRef.current) {
      if (!hudHidden && isTop4Mode) {
        gsap.set(top4PanelRef.current, { y: 0, opacity: 1 });
        animateTop4HudIntro(top4PanelRef.current, overlayWidgetsRef.current?.top4Endgame || {});
      } else {
        gsap.set(top4PanelRef.current, { opacity: 0 });
      }
    }
  }, [hudHidden, sidebarHidden, isTop4Mode, overlayWidgets.liveSidebar.enabled, pinnedWidgetKey]);

  const teamsAlive = tick?.teamsAlive ?? 0;
  const playersRemaining = tick?.playersRemaining ?? 0;
  const crownCfg = overlayWidgets.throneCrown;
  const showStatusPill =
    !hudHidden && (overlayWidgets.statusPill.enabled || pinnedWidgetKey === 'statusPill');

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
        {showStatusPill && (
          <div
            className="absolute top-6 left-1/2"
            style={{ zIndex: overlayWidgets.statusPill.zIndex ?? 25 }}
          >
            <StatusPillView
              playersRemaining={playersRemaining}
              teamsAlive={teamsAlive}
              wsConnected={wsConnected}
              widgetStyle={overlayWidgets.statusPill}
            />
          </div>
        )}

        {/* Right Edge Auto-Sorting Live Overall Standings Sidebar */}
        <div
          className="absolute top-7 right-7"
          style={{ zIndex: overlayWidgets.liveSidebar.zIndex ?? 20 }}
        >
          <LiveSidebarView
            ref={sidebarPanelRef}
            sortedLeaderboard={sortedLeaderboard}
            teamsAlive={teamsAlive}
            confirmedThroneSlot={confirmedThroneSlot}
            widgetStyle={overlayWidgets.liveSidebar}
            crownCfg={crownCfg}
            pinnedWidgetKey={pinnedWidgetKey}
            baseOrigin={httpBaseOrigin}
            sidebarListRef={sidebarListRef}
            rowRefs={rowRefs}
            style={{
              opacity:
                hudHidden || isTop4Mode || (!overlayWidgets.liveSidebar.enabled && pinnedWidgetKey !== 'liveSidebar')
                  ? 0
                  : 1,
            }}
          />
        </div>

        {/* PMGC Broadcast Event Priority Banner */}
        {!hudHidden && displayedEvent && (
          <div
            className="absolute bottom-44 left-1/2"
            style={{
              zIndex:
                overlayWidgets[EVENT_TYPE_TO_WIDGET_KEY[displayedEvent.eventType]]?.zIndex ?? 45,
            }}
          >
            <PmgcEventBannerView
              ref={bannerRef}
              event={displayedEvent}
              widgets={overlayWidgets}
              baseOrigin={httpBaseOrigin}
              staticGuide={isStandaloneFlareEvent(displayedEvent, overlayWidgets) && Boolean(pinnedBannerEvent)}
              replayKey={displayedEvent?._uid || 0}
              onComplete={
                isStandaloneFlareEvent(displayedEvent, overlayWidgets) && !pinnedBannerEvent
                  ? finishActiveEvent
                  : null
              }
            />
          </div>
        )}

        {/* Dynamic Top 4 Endgame Comparison HUD */}
        <section
          ref={top4PanelRef}
          data-testid="top4-hud"
          className="absolute bottom-7 left-1/2 w-[1260px]"
          style={{
            opacity: !hudHidden && isTop4Mode ? 1 : 0,
            pointerEvents: 'none',
            zIndex: overlayWidgets.top4Endgame.zIndex ?? 30,
          }}
        >
          <Top4EndgameHudView
            teams={top4Teams}
            rankBySlot={rankBySlot}
            top4Probs={top4Probs}
            top4LeaderPct={top4LeaderPct}
            widgetStyle={overlayWidgets.top4Endgame}
            baseOrigin={httpBaseOrigin}
          />
        </section>

        {/* Fullscreen 16:9 WWCD End-of-Match Bumper */}
        {wwcdBumperEvent && (
          <WwcdBumperOverlayPlayer
            event={wwcdBumperEvent}
            bumperConfig={overlayWidgets.wwcdBumper}
            teamLogoUrl={
              wwcdBumperEvent.logoUrl ||
              sortedLeaderboard.find(
                (t) => Number(t.slotNumber) === Number(wwcdBumperEvent.slot)
              )?.teamLogoPath ||
              ''
            }
            baseOrigin={httpBaseOrigin}
            onComplete={() => setWwcdBumperEvent(null)}
          />
        )}
      </div>
    </div>
  );
}
