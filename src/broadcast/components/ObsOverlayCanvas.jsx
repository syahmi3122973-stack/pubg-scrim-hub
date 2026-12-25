import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { Crown } from 'lucide-react';
import { resolveFontFamilyByName } from '../../components/overlay/overlayEngine';
import {
  computeLiveOverallPts,
  computeTop4SurvivalProbs,
  findFirstBloodActor,
  findMatchElimLeader,
  stepThroneHysteresis,
} from './overlayBroadcastMath';
import {
  EVENT_TYPE_TO_WIDGET_KEY,
  OVERLAY_WIDGET_META,
  OVERLAY_WIDGETS_CHANNEL,
  OVERLAY_WIDGETS_STORAGE_KEY,
  SAMPLE_TOP4_TEAMS,
  WIDGET_SAMPLE_EVENTS,
  broadcastOverlayWidgetsMsg,
  flushOverlayWidgetsSync,
  getContrastTextColor,
  hexToRgba,
  loadOverlayWidgetsLocal,
  mergeOverlayWidgets,
  saveOverlayWidgetsLocal,
} from './overlayWidgetsConfig';

gsap.registerPlugin(Flip);

// Priority order: WWCD (1) > THRONE_OVERTAKE (2) > FIRST_BLOOD (3) > MOST_KILL (4) > SQUAD_WIPE (5)
const EVENT_PRIORITY = {
  WWCD: 1,
  THRONE_OVERTAKE: 2,
  FIRST_BLOOD: 3,
  MOST_KILL: 4,
  KILL_LEADER: 4,
  SQUAD_WIPE: 5,
  HOT_STREAK: 6,
};

const FALLBACK_EVENT_ACCENTS = {
  WWCD: { badge: 'WINNER WINNER CHICKEN DINNER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  THRONE_OVERTAKE: { badge: 'NEW THRONE LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  FIRST_BLOOD: { badge: 'FIRST ELIMINATION', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  MOST_KILL: { badge: 'MOST ELIMS', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
  KILL_LEADER: { badge: 'MATCH KILL LEADER', accent: '#CCFF00', tagBg: '#CCFF00', tagText: '#0A0A0A' },
  SQUAD_WIPE: { badge: 'SQUAD ELIMINATED', accent: '#FFFFFF', tagBg: '#27272A', tagText: '#FFFFFF' },
  HOT_STREAK: { badge: 'ELIMINATION STREAK', accent: '#CCFF00', tagBg: '#18181B', tagText: '#CCFF00' },
};

const MOST_ELIMS_COOLDOWN_MS = 60_000;
const THRONE_OVERTAKE_COOLDOWN_MS = 45_000;

function resolveWidgetFont(fontName) {
  const key = String(fontName || 'default').trim();
  if (key === 'JetBrains Mono') return "'JetBrains Mono', ui-monospace, monospace";
  if (key === 'Inter') return "'Inter', sans-serif";
  return resolveFontFamilyByName(key);
}

function normalizeAliveMask(mask, aliveCount = 0) {
  if (Array.isArray(mask) && mask.length === 4) {
    return mask.map(Boolean);
  }
  if (typeof mask === 'string' && mask.length >= 4) {
    return [mask[0] === '1', mask[1] === '1', mask[2] === '1', mask[3] === '1'];
  }
  return [0, 1, 2, 3].map((idx) => idx < aliveCount);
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

function TeamBadge({ tag, logoPath, baseOrigin, sizeClass = 'w-7 h-7', eliminated = false, fontFamily }) {
  const [imgFailed, setImgFailed] = useState(false);
  const url = resolveLogoUrl(logoPath, baseOrigin);

  useEffect(() => {
    setImgFailed(false);
  }, [logoPath]);

  if (url && !imgFailed) {
    return (
      <img
        src={url}
        alt={tag}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-contain shrink-0 rounded-sm bg-black/40 ${eliminated ? 'grayscale' : ''}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center rounded-sm border border-white/15 bg-[#161616] text-[10px] font-bold tracking-wider text-white/85`}
      style={{ fontFamily: fontFamily || "'Oswald', sans-serif" }}
    >
      {(tag || 'TM').slice(0, 3)}
    </div>
  );
}

function resolveBannerVisual(eventType, widgets) {
  const widgetKey = EVENT_TYPE_TO_WIDGET_KEY[eventType];
  const fallback = FALLBACK_EVENT_ACCENTS[eventType] || FALLBACK_EVENT_ACCENTS.HOT_STREAK;
  if (!widgetKey || !widgets?.[widgetKey]) {
    return {
      widgetKey: null,
      badge: fallback.badge,
      accent: fallback.accent,
      tagBg: fallback.tagBg,
      tagText: fallback.tagText,
      bgColor: 'rgba(10, 10, 10, 0.95)',
      textColor: '#FFFFFF',
      fontFamily: "'Oswald', sans-serif",
      fontSize: 26,
      borderRadius: 2,
      scale: 1,
      x: 0,
      y: 0,
    };
  }
  const w = widgets[widgetKey];
  const tagBg = w.badgeBgColor || w.accentColor;
  const tagText = w.badgeTextColor || getContrastTextColor(tagBg);
  return {
    widgetKey,
    badge: OVERLAY_WIDGET_META[widgetKey]?.badge || fallback.badge,
    accent: w.accentColor,
    tagBg,
    tagText,
    bgColor: hexToRgba(w.bgColor, w.bgOpacity),
    textColor: w.textColor,
    borderColor: hexToRgba(w.borderColor || '#FFFFFF', w.borderOpacity ?? 0.11),
    borderWidth: w.borderWidth ?? 1,
    padX: w.padX ?? 14,
    padY: w.padY ?? 8,
    textAlign: w.textAlign || 'left',
    fontFamily: resolveWidgetFont(w.fontFamily),
    fontSize: w.fontSize,
    borderRadius: w.borderRadius,
    scale: w.scale,
    x: w.x,
    y: w.y,
  };
}

/**
 * Shared PMGC broadcast animation inspired by `Notifikasi Eliminated` motion DNA:
 *   1) Center-out shutter wipe-in (`expo.out`) + badge/text split snap
 *   2) Brief white impact flash at lock-in
 *   3) Diagonal specular sheen glint across the card
 *   4) Signature horizontal slit collapse exit (`expo.in`)
 * Targets the inner `[data-anim-shell]` so it never overwrites the user's Canva X/Y/scale.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function animateBroadcastBanner(containerEl, onComplete) {
  if (!containerEl) return null;
  const shell = containerEl.querySelector('[data-anim-shell]') || containerEl;
  const flash = containerEl.querySelector('[data-anim-flash]');
  const sheen = containerEl.querySelector('[data-anim-sheen]');
  const badge = containerEl.querySelector('[data-anim-badge]');
  const text = containerEl.querySelector('[data-anim-text]');

  const tl = gsap.timeline({ onComplete });

  tl.set(shell, {
    opacity: 0,
    scaleX: 0.72,
    scaleY: 1,
    clipPath: 'inset(0% 42% 0% 42%)',
    transformOrigin: 'center center',
  });
  if (flash) tl.set(flash, { opacity: 0 });
  if (sheen) tl.set(sheen, { xPercent: -140, opacity: 0 });
  if (badge) tl.set(badge, { x: -24, opacity: 0 });
  if (text) tl.set(text, { x: 22, opacity: 0 });

  // Phase 1: Kinetic center-out expand + split label snap
  tl.to(shell, {
    opacity: 1,
    scaleX: 1,
    clipPath: 'inset(0% 0% 0% 0%)',
    duration: 0.36,
    ease: 'expo.out',
  });
  if (badge) {
    tl.to(badge, { x: 0, opacity: 1, duration: 0.3, ease: 'expo.out' }, 0.08);
  }
  if (text) {
    tl.to(text, { x: 0, opacity: 1, duration: 0.34, ease: 'expo.out' }, 0.12);
  }

  // Phase 2: Impact flash sweep at lock-in
  if (flash) {
    tl.fromTo(
      flash,
      { opacity: 0.58 },
      { opacity: 0, duration: 0.3, ease: 'power2.out' },
      0.22
    );
  }

  // Phase 3: Specular diagonal light glint after lock-in
  if (sheen) {
    tl.fromTo(
      sheen,
      { xPercent: -140, opacity: 0.9 },
      { xPercent: 260, opacity: 0.9, duration: 0.58, ease: 'power2.inOut' },
      0.34
    );
    tl.set(sheen, { opacity: 0 }, 0.94);
    // Gentle second glint near end of hold
    tl.fromTo(
      sheen,
      { xPercent: -140, opacity: 0.65 },
      { xPercent: 260, opacity: 0.65, duration: 0.56, ease: 'power2.inOut' },
      2.15
    );
  }

  // Phase 4: Hold & signature vertical slit collapse exit
  tl.to(shell, { duration: 0.01 }, 2.92);
  tl.to(
    shell,
    {
      scaleX: 1.18,
      scaleY: 0.03,
      opacity: 0,
      duration: 0.38,
      ease: 'expo.in',
    },
    3.08
  );

  return tl;
}

// eslint-disable-next-line react-refresh/only-export-components
export function resetBroadcastBanner(containerEl) {
  if (!containerEl) return;
  for (const sel of ['[data-anim-shell]', '[data-anim-badge]', '[data-anim-text]', '[data-anim-flash]', '[data-anim-sheen]']) {
    const node = containerEl.querySelector(sel);
    if (node) gsap.set(node, { clearProps: 'transform,opacity,clipPath' });
  }
}

/** Shared editable PMGC Event Banner (used by live /overlay, remote OBS & Studio Pin Preview). */
export const PmgcEventBannerView = React.forwardRef(function PmgcEventBannerView(
  { event, widgets, baseOrigin = 'http://127.0.0.1:3030', style, className = '', onPointerDown },
  ref
) {
  const v = resolveBannerVisual(event?.eventType, widgets);
  const badgeFontSize = Math.max(10, Math.round(v.fontSize * 0.5));
  const slotFontSize = Math.max(11, Math.round(v.fontSize * 0.6));

  return (
    <div
      ref={ref}
      data-testid="event-banner"
      onPointerDown={onPointerDown}
      style={{
        transform: `translate(calc(-50% + ${v.x}px), ${v.y}px) scale(${v.scale})`,
        transformOrigin: 'center center',
        ...style,
      }}
    >
      <div
        data-anim-shell
        className={`relative flex items-stretch min-w-[440px] max-w-[700px] overflow-hidden ${className}`}
        style={{
          backgroundColor: v.bgColor,
          border: v.borderWidth > 0 ? `${v.borderWidth}px solid ${v.borderColor}` : 'none',
          borderRadius: `${v.borderRadius}px`,
        }}
      >
        {/* Left solid accent label block (matches Side Ranking Rank cell) */}
        <div
          data-anim-badge
          className="flex items-center shrink-0"
          style={{
            backgroundColor: v.tagBg,
            color: v.tagText,
            padding: `${v.padY}px ${v.padX}px`,
            borderRight: v.borderWidth > 0 ? `${v.borderWidth}px solid ${v.borderColor}` : 'none',
            fontFamily: v.fontFamily,
            fontSize: `${badgeFontSize}px`,
          }}
        >
          <span className="font-bold tracking-[0.1em] uppercase whitespace-nowrap leading-none">
            {v.badge}
          </span>
        </div>

        {/* Main data block (matches Side Ranking Team cell) */}
        <div
          data-anim-text
          className="flex items-center justify-between gap-4 flex-1 min-w-0"
          style={{ padding: `${v.padY}px ${v.padX}px` }}
        >
          <div
            className={`flex items-center gap-2.5 min-w-0 flex-1 ${
              v.textAlign === 'center'
                ? 'justify-center'
                : v.textAlign === 'right'
                ? 'justify-end'
                : 'justify-start'
            }`}
          >
            {event?.teamLogoPath || event?.teamTag ? (
              <TeamBadge
                tag={event.teamTag || 'TM'}
                logoPath={event.teamLogoPath}
                baseOrigin={baseOrigin}
                sizeClass="w-7 h-7"
                fontFamily={v.fontFamily}
              />
            ) : null}
            <span
              className="truncate font-bold tracking-[0.04em] uppercase leading-none"
              style={{
                color: v.textColor,
                fontFamily: v.fontFamily,
                fontSize: `${v.fontSize}px`,
              }}
            >
              {event?.label || event?.eventType}
            </span>
          </div>
          {event?.slotNumber > 0 && (
            <span
              className="font-bold tabular-nums shrink-0"
              style={{
                color: hexToRgba(v.textColor, 0.72),
                fontFamily: v.fontFamily,
                fontSize: `${slotFontSize}px`,
              }}
            >
              #{event.slotNumber}
            </span>
          )}
        </div>

        {/* Diagonal specular sheen sweep overlay */}
        <div
          data-anim-sheen
          className="pointer-events-none absolute inset-y-0 left-0 w-[38%] opacity-0"
          style={{
            background:
              'linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,245,0.34) 50%, rgba(255,255,255,0) 100%)',
          }}
        />

        {/* Lock-in white impact flash overlay */}
        <div
          data-anim-flash
          className="pointer-events-none absolute inset-0 bg-[#FFFFF5] opacity-0"
        />
      </div>
    </div>
  );
});

/** Shared editable Top 4 Endgame HUD (used by live /overlay AND Studio Pin Preview). */
export function Top4EndgameHudView({
  teams,
  rankBySlot,
  top4Probs,
  top4LeaderPct,
  widgetStyle,
  baseOrigin = 'http://127.0.0.1:3030',
  style,
  onPointerDown,
  className = '',
}) {
  const w = widgetStyle;
  const displayFont = resolveWidgetFont(w.displayFont, "'Oswald', sans-serif");
  const numberFont = resolveWidgetFont(w.numberFont, "'JetBrains Mono', monospace");
  const bg = hexToRgba(w.bgColor, w.bgOpacity);
  const subText = hexToRgba(w.textColor, 0.62);
  const lineCol = hexToRgba(w.borderColor || '#FFFFFF', w.borderOpacity ?? 0.11);
  const lineCss = (w.borderWidth ?? 1) > 0 ? `${w.borderWidth ?? 1}px solid ${lineCol}` : 'none';
  const hdrBg = w.badgeBgColor || w.accentColor;
  const hdrTxt = w.badgeTextColor || getContrastTextColor(hdrBg);
  const hdrBarBg = hexToRgba(w.headerBgColor || '#090B10', Math.min(1, w.bgOpacity + 0.14));
  const padX = w.padX ?? 16;
  const padY = w.padY ?? 12;
  const teamFontSize = w.fontSize;
  const ptsFontSize = Math.round(teamFontSize * 1.2);
  const statFontSize = Math.max(12, Math.round(teamFontSize * 0.75));
  const hdrFontSize = Math.max(10, Math.round(teamFontSize * 0.6));

  return (
    <div
      onPointerDown={onPointerDown}
      className={`overflow-hidden ${className}`}
      style={{
        backgroundColor: bg,
        border: lineCss,
        borderRadius: `${w.borderRadius}px`,
        transform: `translate(calc(-50% + ${w.x}px), ${w.y}px) scale(${w.scale})`,
        transformOrigin: 'center bottom',
        ...style,
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{ backgroundColor: hdrBarBg, borderBottom: lineCss }}
      >
        <div
          style={{
            backgroundColor: hdrBg,
            color: hdrTxt,
            padding: `${Math.max(4, Math.round(padY * 0.5))}px ${padX}px`,
            borderRight: lineCss,
          }}
        >
          <span
            className="font-bold tracking-[0.12em] uppercase leading-none"
            style={{ fontFamily: displayFont, fontSize: `${hdrFontSize}px` }}
          >
            TOP 4
          </span>
        </div>
        <span
          className="text-[10px] font-bold tracking-[0.12em] uppercase"
          style={{
            fontFamily: numberFont,
            color: hexToRgba(w.textColor, 0.72),
            padding: `${Math.max(4, Math.round(padY * 0.5))}px ${padX}px`,
          }}
        >
          ENDGAME
        </span>
      </div>

      <div className="grid grid-cols-4">
        {teams.map((team, tIdx) => {
          const overallRank = rankBySlot?.get(team.slotNumber) ?? '-';
          const aliveArr = normalizeAliveMask(team.aliveMask, team.aliveCount ?? 0);
          const aliveCount = aliveArr.filter(Boolean).length;
          const eliminated = Boolean(team.isEliminated || (team.aliveCount ?? 0) === 0);
          const winProb = top4Probs.get(team.slotNumber) ?? 0;
          const isProbLeader = !eliminated && winProb > 0 && winProb === top4LeaderPct;

          return (
            <div
              key={team.slotNumber}
              className="flex flex-col justify-between"
              style={{
                opacity: eliminated ? 0.5 : 1,
                backgroundColor: hexToRgba(w.bgColor, Math.max(0, w.bgOpacity - 0.04)),
                borderLeft: tIdx > 0 ? lineCss : 'none',
              }}
            >
              <div className="flex flex-col justify-between" style={{ padding: `${padY}px ${padX}px` }}>
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamBadge
                      tag={team.teamTag}
                      logoPath={team.teamLogoPath}
                      baseOrigin={baseOrigin}
                      sizeClass="w-9 h-9"
                      eliminated={eliminated}
                      fontFamily={displayFont}
                    />
                    <div className="min-w-0">
                      <div
                        className="font-bold tracking-wider uppercase leading-none truncate"
                        style={{ fontFamily: displayFont, fontSize: `${teamFontSize}px`, color: w.textColor }}
                      >
                        {team.teamTag}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className="text-[10px] tracking-wider uppercase truncate"
                          style={{ color: subText }}
                        >
                          OVERALL #{overallRank}
                        </span>
                        {!eliminated && aliveCount === 1 && (
                          <span
                            className="px-1 py-[1px] rounded-[2px] border text-[8px] font-bold tracking-widest uppercase"
                            style={{
                              color: w.lastManColor,
                              borderColor: hexToRgba(w.lastManColor, 0.35),
                              backgroundColor: hexToRgba(w.lastManColor, 0.14),
                            }}
                          >
                            LAST MAN
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-semibold tracking-widest uppercase" style={{ color: subText }}>
                      PTS
                    </div>
                    <AnimatedCounter
                      value={computeLiveOverallPts(team)}
                      className="font-extrabold leading-none tabular-nums"
                      style={{ fontFamily: numberFont, fontSize: `${ptsFontSize}px`, color: w.textColor }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.11]">
                  <div className="flex items-center gap-1.5">
                    {aliveArr.map((isAlive, idx) => (
                      <span
                        key={idx}
                        className="w-4 h-2.5"
                        style={{ backgroundColor: isAlive ? w.leaderBarColor : 'rgba(113,113,122,0.45)' }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-baseline gap-1">
                      <span className="text-[9px] font-semibold tracking-widest uppercase" style={{ color: subText }}>
                        ELIM
                      </span>
                      <AnimatedCounter
                        value={team.teamKills ?? 0}
                        className="font-bold leading-none tabular-nums"
                        style={{ fontFamily: numberFont, fontSize: `${statFontSize}px`, color: w.textColor }}
                      />
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-[9px] font-semibold tracking-widest uppercase" style={{ color: subText }}>
                        WWCD
                      </span>
                      <AnimatedCounter
                        value={winProb}
                        suffix="%"
                        className="font-extrabold leading-none tabular-nums"
                        style={{
                          fontFamily: numberFont,
                          fontSize: `${statFontSize}px`,
                          color: isProbLeader ? w.leaderBarColor : hexToRgba(w.textColor, 0.85),
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <SurvivalBar percent={winProb} isLeader={isProbLeader} leaderColor={w.leaderBarColor} />
            </div>
          );
        })}
      </div>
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

  return (
    <div
      data-testid="status-pill"
      onPointerDown={onPointerDown}
      className={`flex items-stretch overflow-hidden ${className}`}
      style={{
        backgroundColor: bg,
        border: lineCss,
        borderRadius: `${w.borderRadius}px`,
        transform: `translate(calc(-50% + ${w.x}px), ${w.y}px) scale(${w.scale})`,
        transformOrigin: 'center top',
        ...style,
      }}
    >
      <div
        className="flex items-center"
        style={{ backgroundColor: badgeBg, color: badgeTxt, padding: `${padY}px ${padX}px`, borderRight: lineCss }}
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

  return (
    <aside
      ref={ref}
      data-testid="live-sidebar"
      onPointerDown={onPointerDown}
      className={`w-[348px] border border-white/15 overflow-hidden shadow-2xl ${className}`}
      style={{
        backgroundColor: bg,
        borderRadius: `${w.borderRadius}px`,
        transform: `translate(${w.x}px, ${w.y}px) scale(${w.scale})`,
        transformOrigin: 'top right',
        ...style,
      }}
    >
      <div
        className="flex items-center justify-between px-3 py-2 border-b border-white/10"
        style={{ backgroundColor: hexToRgba(w.bgColor, Math.min(1, w.bgOpacity + 0.04)) }}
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
          <span className="text-center">STAT</span>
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
            const aliveArr = normalizeAliveMask(team.aliveMask, team.aliveCount ?? 0);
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
                style={{ backgroundColor: rowBg, opacity: eliminated ? 0.45 : 1 }}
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
                        style={{ backgroundColor: isAlive ? w.textColor : 'rgba(113,113,122,0.5)' }}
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

  useEffect(() => {
    if (!testEvent || pinnedWidgetKey) return undefined;
    const el = previewBannerRef.current;
    if (el) {
      const tl = animateBroadcastBanner(el, () => {
        resetBroadcastBanner(el);
        onCloseTestEvent?.();
      });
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
  }, [studioSelectedWidgetKey, pinnedWidgetKey]);

  const merged = useMemo(() => mergeOverlayWidgets(widgets), [widgets]);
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
        x: Math.max(-960, Math.min(960, d.origX + dx)),
        y: Math.max(-540, Math.min(540, d.origY + dy)),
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
  const showCrown = effectivePreviewKey === 'throneCrown';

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
                ref={previewBannerRef}
                event={activeBannerEvent}
                widgets={merged}
                style={{ transform: 'none' }}
                onPointerDown={(e) => startDrag(activeBannerKey, e, 'move')}
                className="outline outline-2 outline-dashed outline-[#D7FF00]/80"
              />
            </div>
          </div>
        )}

        {showTop4 && (
          <div className="absolute bottom-7 left-1/2 pointer-events-auto cursor-move">
            <div
              className="relative w-[1120px]"
              style={{
                transform: `translate(calc(-50% + ${merged.top4Endgame.x}px), ${merged.top4Endgame.y}px) scale(${merged.top4Endgame.scale})`,
                transformOrigin: 'center bottom',
              }}
            >
              {renderCanvaHandles('top4Endgame', OVERLAY_WIDGET_META.top4Endgame.label, merged.top4Endgame)}
              <Top4EndgameHudView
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
  const [activeEvent, setActiveEvent] = useState(null);
  const [viewportScale, setViewportScale] = useState(1);
  const [overlayWidgets, setOverlayWidgets] = useState(() => loadOverlayWidgetsLocal());
  const [pinnedWidgetKey, setPinnedWidgetKey] = useState(null);

  const stageRef = useRef(null);
  const sidebarListRef = useRef(null);
  const sidebarPanelRef = useRef(null);
  const top4PanelRef = useRef(null);
  const bannerRef = useRef(null);

  const flipStateRef = useRef(null);
  const prevStatsRef = useRef(new Map());
  const rowRefs = useRef(new Map());
  const seenEventIdsRef = useRef(new Set());
  const eventQueueRef = useRef([]);
  const eventBusyRef = useRef(false);
  const cooldownTimerRef = useRef(null);
  const latestTickRef = useRef(null);
  const overlayWidgetsRef = useRef(overlayWidgets);
  const pinnedWidgetKeyRef = useRef(pinnedWidgetKey);
  useEffect(() => {
    overlayWidgetsRef.current = overlayWidgets;
  }, [overlayWidgets]);
  useEffect(() => {
    pinnedWidgetKeyRef.current = pinnedWidgetKey;
  }, [pinnedWidgetKey]);

  const matchTrackersRef = useRef({
    matchId: '',
    prevLobbyKills: 0,
    prevTeamsAlive: null,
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
  const [confirmedThroneSlot, setConfirmedThroneSlot] = useState(null);

  const resetMatchTrackers = useCallback((nextMatchId = '') => {
    matchTrackersRef.current = {
      matchId: nextMatchId,
      prevLobbyKills: 0,
      prevTeamsAlive: null,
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
    };
    seenEventIdsRef.current.clear();
    eventQueueRef.current = [];
    setConfirmedThroneSlot(null);
  }, []);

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
        margin: 0 !important;
        padding: 0 !important;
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

  const pumpEventQueue = useCallback(() => {
    if (eventBusyRef.current || eventQueueRef.current.length === 0) return;
    eventQueueRef.current.sort((a, b) => (a._priority ?? 99) - (b._priority ?? 99));
    const next = eventQueueRef.current.shift();
    if (!next) return;
    eventBusyRef.current = true;
    setActiveEvent(next);
  }, []);

  const enqueueEvents = useCallback((incomingEvents, { bypassEnabledCheck = false } = {}) => {
    if (!Array.isArray(incomingEvents) || incomingEvents.length === 0) return;
    const widgetsNow = overlayWidgetsRef.current;
    for (const ev of incomingEvents) {
      if (!ev || !ev.eventType) continue;
      const widgetKey = EVENT_TYPE_TO_WIDGET_KEY[ev.eventType];
      if (!bypassEnabledCheck && widgetKey && widgetsNow?.[widgetKey]?.enabled === false) {
        continue;
      }
      const eventKey = `${ev.eventType}:${ev.slotNumber ?? ''}:${ev.rowIndex ?? ''}:${ev.label ?? ''}`;
      const repeatable =
        bypassEnabledCheck ||
        ev.eventType === 'KILL_LEADER' ||
        ev.eventType === 'MOST_KILL' ||
        ev.eventType === 'THRONE_OVERTAKE';
      if (!repeatable && seenEventIdsRef.current.has(eventKey)) {
        continue;
      }
      if (!repeatable) {
        seenEventIdsRef.current.add(eventKey);
        if (seenEventIdsRef.current.size > 300) {
          const first = seenEventIdsRef.current.values().next().value;
          seenEventIdsRef.current.delete(first);
        }
      }
      const priority = EVENT_PRIORITY[ev.eventType] ?? 9;
      eventQueueRef.current.push({ ...ev, _priority: priority, _uid: `${eventKey}:${Date.now()}:${Math.random()}` });
    }
    pumpEventQueue();
  }, [pumpEventQueue]);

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
    }
  }, [enqueueEvents]);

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
            msg.command === 'OVERLAY_WIDGETS_TEST')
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
          const tr = matchTrackersRef.current;

          // Clean reset on new match or Reset Tracker (kills drop back to 0)
          if (
            (curMatchId && tr.matchId && curMatchId !== tr.matchId) ||
            (totalLobbyKills === 0 && tr.prevLobbyKills > 0)
          ) {
            resetMatchTrackers(curMatchId);
          } else if (curMatchId && !tr.matchId) {
            tr.matchId = curMatchId;
          }

          const now = Number.isFinite(Number(msg.simNowMs)) ? Number(msg.simNowMs) : Date.now();
          const aliveTeamsCount = Number(msg.teamsAlive ?? board.filter((t) => !t.isEliminated).length);
          const hasSquadWipeEvent =
            Array.isArray(msg.events) && msg.events.some((ev) => ev?.eventType === 'SQUAD_WIPE');
          const hasKillProgress = totalLobbyKills > tr.prevLobbyKills;
          const hasElimProgress =
            tr.prevTeamsAlive !== null && aliveTeamsCount > 0 && aliveTeamsCount < tr.prevTeamsAlive;

          // Auto-unpin preview on real live match activity so dummy previews never stick during broadcast
          if (pinnedWidgetKeyRef.current && (hasKillProgress || hasElimProgress || hasSquadWipeEvent)) {
            setPinnedWidgetKey(null);
            broadcastOverlayWidgetsMsg('OVERLAY_WIDGETS_PIN', {
              widgetKey: null,
              reason: 'LIVE_ACTIVITY',
            });
          }
          if (aliveTeamsCount > 0) {
            tr.prevTeamsAlive = aliveTeamsCount;
          }

          const derivedEvents = [];

          // 1) First Blood (0 -> >= 1 total lobby kills, once per match)
          if (!tr.firstBloodFired && tr.prevLobbyKills === 0 && totalLobbyKills >= 1) {
            const actor = findFirstBloodActor(board);
            tr.firstBloodFired = true;
            derivedEvents.push({
              eventType: 'FIRST_BLOOD',
              slotNumber: actor?.slotNumber ?? 0,
              teamTag: actor?.teamTag || '',
              teamLogoPath: actor?.teamLogoPath || '',
              label: actor?.ign && actor.ign !== actor.teamTag ? `${actor.teamTag} · ${actor.ign}` : actor?.teamTag || 'FIRST ELIM',
            });
          }
          tr.prevLobbyKills = totalLobbyKills;

          // 2) Match Elimination Leader (MOST_ELIMS: >= 4 kills, overtake OR +2 self-extend, 60s cooldown)
          const leader = findMatchElimLeader(board);
          if (leader && leader.kills >= 4 && now - tr.lastMvpAtMs >= MOST_ELIMS_COOLDOWN_MS) {
            const isNewLeader = leader.key !== tr.currentMvpKey && leader.kills > tr.currentMvpKills;
            const isSelfExtend = leader.key === tr.currentMvpKey && leader.kills >= tr.currentMvpKills + 2;
            if (isNewLeader || isSelfExtend) {
              tr.currentMvpKey = leader.key;
              tr.currentMvpKills = leader.kills;
              tr.lastMvpAtMs = now;
              derivedEvents.push({
                eventType: 'MOST_KILL',
                slotNumber: leader.slotNumber,
                teamTag: leader.teamTag,
                teamLogoPath: leader.teamLogoPath,
                label: `${leader.ign} · ${leader.teamTag} · ${leader.kills} ELIMS`,
              });
            }
          }

          // 3) Live Throne Switch (Top 10 Crown) & Throne Overtake Banner (Top 6, 45s cooldown)
          //    Time + tick gated hysteresis: >= 2 consecutive ticks AND >= 2500ms at #1 Overall.
          if (board.length > 0) {
            const topTeam = board[0];
            const secondTeam = board[1] || null;
            const res = stepThroneHysteresis(tr, topTeam, secondTeam, now);
            if (res.initial || res.switched) {
              setConfirmedThroneSlot(res.confirmedSlot);
            }
            if (
              res.switched &&
              aliveTeamsCount > 0 &&
              aliveTeamsCount <= 6 &&
              now - tr.lastThroneAtMs >= THRONE_OVERTAKE_COOLDOWN_MS
            ) {
              tr.lastThroneAtMs = now;
              derivedEvents.push({
                eventType: 'THRONE_OVERTAKE',
                slotNumber: topTeam.slotNumber,
                teamTag: topTeam.teamTag || '',
                teamLogoPath: topTeam.teamLogoPath || '',
                label: `${res.newTag} OVERTAKES ${res.oldTag} (+${res.gapPts} PTS)`,
              });
            }
          }

          const combined = [
            ...(Array.isArray(msg.events) ? msg.events : []),
            ...derivedEvents,
          ];
          if (combined.length > 0) {
            enqueueEvents(combined);
          }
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
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
      if (ws) {
        try {
          ws.close();
        } catch {
          // noop
        }
      }
    };
  }, [wsUrl, enqueueEvents, resetMatchTrackers, handleWidgetControlMsg]);

  const pinnedBannerEvent = pinnedWidgetKey ? WIDGET_SAMPLE_EVENTS[pinnedWidgetKey] || null : null;
  const displayedEvent = pinnedBannerEvent || activeEvent;

  // Animate active PMGC event banner using shared Eliminated-style motion DNA
  useEffect(() => {
    if (!activeEvent || pinnedBannerEvent) return undefined;
    const el = bannerRef.current;
    if (!el) return undefined;

    const tl = animateBroadcastBanner(el, () => {
      setActiveEvent(null);
      cooldownTimerRef.current = setTimeout(() => {
        eventBusyRef.current = false;
        pumpEventQueue();
      }, 500);
    });

    return () => {
      tl?.kill();
    };
  }, [activeEvent, pinnedBannerEvent, pumpEventQueue]);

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
      gsap.to(top4PanelRef.current, {
        y: !hudHidden && isTop4Mode ? 0 : 180,
        opacity: !hudHidden && isTop4Mode ? 1 : 0,
        duration: 0.5,
        ease: 'power3.out',
        overwrite: 'auto',
      });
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
            />
          </div>
        )}

        {/* Dynamic Top 4 Endgame Comparison HUD */}
        <section
          ref={top4PanelRef}
          data-testid="top4-hud"
          className="absolute bottom-7 left-1/2 w-[1120px]"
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
      </div>
    </div>
  );
}
