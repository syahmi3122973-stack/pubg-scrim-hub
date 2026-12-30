import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { resolveFontFamilyByName } from './overlayEngine';
import { buildSurfaceBg, hexToRgba } from './overallRankingConfig';
import {
  getMatchWwcdWinner,
  mergeTodaysMatchesSource,
  resolveMapArtworkUrl,
} from './todaysMatchesConfig';

const CANVAS_W = 1920;
const CANVAS_H = 1080;

/**
 * Transparent 1920x1080 animated "TODAY'S MATCHES" broadcast source.
 * Syncs automatically with `config.standings.matches` & `config.standings.activeMatchIdx`.
 * Supports whole-poster drag+snap & 4 corner resize handles in Stage edit mode.
 */
export default function TodaysMatchesView({
  config,
  sourceConfig,
  replaySignal = 0,
  isStageMode = false,
  interactiveEdit = false,
  onChangeStyle = null,
}) {
  const style = useMemo(
    () => mergeTodaysMatchesSource(sourceConfig || config?.todaysMatchesSource),
    [sourceConfig, config?.todaysMatchesSource]
  );

  const [groupOverride, setGroupOverride] = useState(null);
  const [snapGuides, setSnapGuides] = useState([]);
  const [obsTriggerCount, setObsTriggerCount] = useState(0);
  const dragRef = useRef(null);
  const rootRef = useRef(null);

  const matchesRaw = useMemo(() => {
    const list = Array.isArray(config?.standings?.matches) && config.standings.matches.length > 0
      ? config.standings.matches
      : [
          { map: 'Rondo' },
          { map: 'Erangel' },
          { map: 'Miramar' },
          { map: 'Erangel' },
          { map: 'Miramar' },
        ];
    return style.maxCards > 0 ? list.slice(0, style.maxCards) : list.slice(0, 8);
  }, [config?.standings?.matches, style.maxCards]);

  const cards = useMemo(() => {
    const occCount = new Map();
    return matchesRaw.map((m, idx) => {
      const mapName = String(m?.map || 'Erangel').trim();
      const key = mapName.toLowerCase();
      const occ = occCount.get(key) || 0;
      occCount.set(key, occ + 1);
      return {
        idx,
        badge: `${style.badgePrefix || 'M'}${idx + 1}`,
        mapLabel: mapName.toUpperCase(),
        artUrl: resolveMapArtworkUrl(mapName, occ, style.customMapArt?.[String(idx)] || ''),
        wwcd: getMatchWwcdWinner(config?.standings, idx),
      };
    });
  }, [matchesRaw, style.badgePrefix, style.customMapArt, config?.standings]);

  const activeMatchIdx = useMemo(() => {
    if (style.activeMode === 'none') return -1;
    if (style.activeMode === 'manual') {
      return Math.max(0, Math.min(cards.length - 1, style.manualActiveIdx || 0));
    }
    const rawIdx = Math.floor(Number(config?.standings?.activeMatchIdx) || 0);
    return Math.max(0, Math.min(cards.length - 1, rawIdx));
  }, [style.activeMode, style.manualActiveIdx, config?.standings?.activeMatchIdx, cards.length]);

  const titleLeftFont = useMemo(() => resolveFontFamilyByName(style.titleLeftFont), [style.titleLeftFont]);
  const titleRightFont = useMemo(() => resolveFontFamilyByName(style.titleRightFont), [style.titleRightFont]);
  const badgeFont = useMemo(() => resolveFontFamilyByName(style.badgeFont), [style.badgeFont]);
  const mapFont = useMemo(() => resolveFontFamilyByName(style.mapFont), [style.mapFont]);

  // OBS CEF scene-switch + browser visibility/pageshow auto-replay triggers
  useEffect(() => {
    if (isStageMode || typeof window === 'undefined') return undefined;
    const trigger = () => setObsTriggerCount((n) => n + 1);
    const onActive = (ev) => {
      if (ev?.detail?.active !== false) trigger();
    };
    const onVisible = (ev) => {
      if (ev?.detail?.visible !== false) trigger();
    };
    const onDocVis = () => {
      if (document.visibilityState === 'visible') trigger();
    };
    const onPageShow = () => trigger();
    window.addEventListener('obsSourceActiveChanged', onActive);
    window.addEventListener('obsSourceVisibleChanged', onVisible);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onDocVis);
    return () => {
      window.removeEventListener('obsSourceActiveChanged', onActive);
      window.removeEventListener('obsSourceVisibleChanged', onVisible);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onDocVis);
    };
  }, [isStageMode]);

  // Full cinematic GSAP reveal choreography (fires on mount, OBS scene switch, & Replay button)
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const spd = Math.max(0.4, Math.min(2.2, style.animDurationScale || 1));
    const stagger = Math.max(0.025, Math.min(0.22, (style.cardStaggerMs || 85) / 1000));

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      const titleEls = root.querySelectorAll('[data-tm-title]');
      const divEl = root.querySelector('[data-tm-divider]');
      const cardEls = root.querySelectorAll('[data-tm-card]');
      const artEls = root.querySelectorAll('[data-tm-art]');
      const badgeEls = root.querySelectorAll('[data-tm-badge]');
      const labelEls = root.querySelectorAll('[data-tm-label]');
      const sheenEl = root.querySelector('[data-tm-active-sheen]');

      if (titleEls.length > 0) {
        tl.fromTo(
          titleEls,
          { opacity: 0, y: -24, clipPath: 'inset(0% 100% 0% 0%)' },
          {
            opacity: 1,
            y: 0,
            clipPath: 'inset(0% 0% 0% 0%)',
            duration: 0.46 * spd,
            stagger: 0.1 * spd,
            ease: 'power3.out',
          },
          0
        );
      }
      if (divEl) {
        tl.fromTo(
          divEl,
          { scaleX: 0, transformOrigin: 'left center', opacity: 0 },
          { scaleX: 1, opacity: 1, duration: 0.5 * spd, ease: 'power2.out' },
          0.16 * spd
        );
      }
      if (cardEls.length > 0) {
        tl.fromTo(
          cardEls,
          { opacity: 0, y: 64, clipPath: 'inset(100% 0% 0% 0%)' },
          {
            opacity: 1,
            y: 0,
            clipPath: 'inset(0% 0% 0% 0%)',
            duration: 0.62 * spd,
            stagger: { each: stagger * spd, from: 'start' },
            ease: 'power4.out',
          },
          0.22 * spd
        );
      }
      if (artEls.length > 0) {
        tl.fromTo(
          artEls,
          { scale: 1.18 },
          {
            scale: 1,
            duration: 0.9 * spd,
            stagger: { each: stagger * spd, from: 'start' },
            ease: 'power2.out',
          },
          0.24 * spd
        );
      }
      if (badgeEls.length > 0) {
        tl.fromTo(
          badgeEls,
          { opacity: 0, scale: 0.6, y: -12 },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.36 * spd,
            stagger: { each: stagger * spd, from: 'start' },
            ease: 'back.out(1.7)',
          },
          0.42 * spd
        );
      }
      if (labelEls.length > 0) {
        tl.fromTo(
          labelEls,
          { opacity: 0, y: 22 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4 * spd,
            stagger: { each: stagger * spd, from: 'start' },
            ease: 'power3.out',
          },
          0.48 * spd
        );
      }
      if (sheenEl) {
        tl.fromTo(
          sheenEl,
          { xPercent: -160, opacity: 0.9 },
          { xPercent: 260, opacity: 0, duration: 0.78 * spd, ease: 'power2.inOut' },
          (0.62 + cards.length * stagger) * spd
        );
      }
    }, root);
    return () => ctx.revert();
  }, [replaySignal, obsTriggerCount, style.animDurationScale, style.cardStaggerMs, cards.length]);

  // Subtle sheen sweep when active match switches (e.g. M1 -> M2 in Sheets)
  useEffect(() => {
    const root = rootRef.current;
    if (!root || activeMatchIdx < 0) return undefined;
    const sheenEl = root.querySelector('[data-tm-active-sheen]');
    if (!sheenEl) return undefined;
    const tween = gsap.fromTo(
      sheenEl,
      { xPercent: -160, opacity: 0.85 },
      { xPercent: 260, opacity: 0, duration: 0.72, ease: 'power2.inOut' }
    );
    return () => tween.kill();
  }, [activeMatchIdx]);

  const handleGroupDragStart = useCallback(
    (e, mode = 'move', corner = 'se') => {
      if (!interactiveEdit) return;
      e.stopPropagation();
      const parentRect = rootRef.current?.parentElement?.getBoundingClientRect();
      const canvasScale = parentRect ? parentRect.width / CANVAS_W : 1;
      dragRef.current = {
        mode,
        corner,
        startX: e.clientX,
        startY: e.clientY,
        origOffsetX: style.offsetX || 0,
        origOffsetY: style.offsetY || 0,
        origScale: style.scale || 1,
        canvasScale: Math.max(0.08, canvasScale),
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [interactiveEdit, style.offsetX, style.offsetY, style.scale]
  );

  const handlePointerMove = useCallback(
    (e) => {
      const gd = dragRef.current;
      if (!gd) return;
      const dx = (e.clientX - gd.startX) / gd.canvasScale;
      const dy = (e.clientY - gd.startY) / gd.canvasScale;
      if (gd.mode === 'move') {
        let nx = gd.origOffsetX + dx;
        let ny = gd.origOffsetY + dy;
        const guides = [];
        if (style.snapEnabled) {
          if (Math.abs(nx) <= 18) {
            nx = 0;
            guides.push({ axis: 'x', pos: CANVAS_W / 2 });
          }
          if (Math.abs(ny) <= 18) {
            ny = 0;
            guides.push({ axis: 'y', pos: CANVAS_H / 2 });
          }
        }
        setGroupOverride({
          offsetX: Math.round(Math.max(-600, Math.min(600, nx))),
          offsetY: Math.round(Math.max(-400, Math.min(400, ny))),
          scale: gd.origScale,
        });
        setSnapGuides(guides);
      } else {
        const signX = gd.corner.includes('w') ? -1 : 1;
        const signY = gd.corner.includes('n') ? -1 : 1;
        const nextScale =
          Math.round(Math.max(0.45, Math.min(1.35, gd.origScale + (dx * signX + dy * signY) / 1400)) * 100) /
          100;
        setGroupOverride({
          offsetX: gd.origOffsetX,
          offsetY: gd.origOffsetY,
          scale: nextScale,
        });
        setSnapGuides([]);
      }
    },
    [style.snapEnabled]
  );

  const handlePointerUp = useCallback(() => {
    const gd = dragRef.current;
    if (!gd) return;
    dragRef.current = null;
    setSnapGuides([]);
    if (groupOverride) onChangeStyle?.(groupOverride);
    setGroupOverride(null);
  }, [groupOverride, onChangeStyle]);

  const effScale = groupOverride?.scale ?? style.scale;
  const effOffsetX = groupOverride?.offsetX ?? style.offsetX;
  const effOffsetY = groupOverride?.offsetY ?? style.offsetY;

  const textStyleFor = (mode, c1, c2, angle) =>
    mode === 'gradient'
      ? {
          backgroundImage: `linear-gradient(${angle}deg, ${c1}, ${c2})`,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          color: 'transparent',
        }
      : { color: c1 };

  const badgeBg = buildSurfaceBg(
    style.badgeBgMode,
    style.badgeBgColor1,
    style.badgeBgColor2,
    style.badgeBgAngle,
    0.94
  );

  // Scale map label cleanly when many cards (>5)
  const mapFontAutoPx =
    cards.length >= 7
      ? Math.round(style.mapSizePx * 0.72)
      : cards.length === 6
      ? Math.round(style.mapSizePx * 0.84)
      : style.mapSizePx;

  return (
    <div
      onPointerMove={interactiveEdit ? handlePointerMove : undefined}
      onPointerUp={interactiveEdit ? handlePointerUp : undefined}
      onPointerCancel={interactiveEdit ? handlePointerUp : undefined}
      className={`${
        interactiveEdit ? 'pointer-events-auto' : 'pointer-events-none'
      } select-none w-[1920px] h-[1080px] relative overflow-hidden bg-transparent`}
    >
      {/* Snap Guides */}
      {interactiveEdit &&
        snapGuides.map((g, i) =>
          g.axis === 'x' ? (
            <div
              key={`gx-${i}`}
              className="pointer-events-none absolute inset-y-0 w-[3px] bg-[#D7FF00] z-[90] opacity-90"
              style={{ left: `${g.pos}px` }}
            />
          ) : (
            <div
              key={`gy-${i}`}
              className="pointer-events-none absolute inset-x-0 h-[3px] bg-[#D7FF00] z-[90] opacity-90"
              style={{ top: `${g.pos}px` }}
            />
          )
        )}

      {/* Transformable poster wrapper */}
      <div
        ref={rootRef}
        onPointerDown={interactiveEdit ? (e) => handleGroupDragStart(e, 'move') : undefined}
        className={`absolute inset-0 ${interactiveEdit ? 'cursor-move' : ''}`}
        style={{
          transform:
            effScale !== 1 || effOffsetX !== 0 || effOffsetY !== 0
              ? `translate(${effOffsetX}px, ${effOffsetY}px) scale(${effScale})`
              : 'none',
          transformOrigin: 'center center',
        }}
      >
        {interactiveEdit && (
          <div className="pointer-events-none absolute inset-[22px] border-[3px] border-dashed border-[#D7FF00]/80 rounded-lg z-[80]">
            <div className="absolute -top-9 left-3 px-2.5 py-1 rounded bg-black/85 border border-[#D7FF00]/60 text-[#D7FF00] font-mono text-[18px] font-bold whitespace-nowrap">
              Today&apos;s Matches · {(effScale * 100).toFixed(0)}% ({effOffsetX}, {effOffsetY})
            </div>
            {[
              ['nw', '-top-4 -left-4 cursor-nwse-resize'],
              ['ne', '-top-4 -right-4 cursor-nesw-resize'],
              ['sw', '-bottom-4 -left-4 cursor-nesw-resize'],
              ['se', '-bottom-4 -right-4 cursor-nwse-resize'],
            ].map(([corner, posCls]) => (
              <div
                key={corner}
                onPointerDown={(e) => handleGroupDragStart(e, 'resize', corner)}
                className={`pointer-events-auto absolute w-8 h-8 rounded-md bg-[#D7FF00] border-[3px] border-zinc-950 shadow-xl ${posCls}`}
              />
            ))}
          </div>
        )}

        {/* Content container matching mockup geometry */}
        <div className="absolute inset-x-[150px] top-[92px] flex flex-col">
          {/* Header: TODAY'S MATCHES */}
          <div
            className="flex items-baseline justify-center whitespace-nowrap mb-[14px]"
            style={{
              gap: `${style.titleGapPx}px`,
              filter: style.titleShadow ? 'drop-shadow(0 8px 26px rgba(0,0,0,0.48))' : 'none',
            }}
          >
            {style.showTitleLeft && (
              <span
                data-tm-title
                className="font-black uppercase leading-[0.9]"
                style={{
                  fontFamily: titleLeftFont,
                  fontSize: `${style.titleLeftSizePx}px`,
                  letterSpacing: `${style.titleLeftTrackingPx}px`,
                  fontStyle: style.titleLeftItalic ? 'italic' : 'normal',
                  ...textStyleFor(
                    style.titleLeftMode,
                    style.titleLeftColor1,
                    style.titleLeftColor2,
                    style.titleLeftAngle
                  ),
                }}
              >
                {style.titleLeft}
              </span>
            )}
            {style.showTitleRight && (
              <span
                data-tm-title
                className="font-black uppercase leading-[0.9]"
                style={{
                  fontFamily: titleRightFont,
                  fontSize: `${style.titleRightSizePx}px`,
                  letterSpacing: `${style.titleRightTrackingPx}px`,
                  fontStyle: style.titleRightItalic ? 'italic' : 'normal',
                  ...textStyleFor(
                    style.titleRightMode,
                    style.titleRightColor1,
                    style.titleRightColor2,
                    style.titleRightAngle
                  ),
                }}
              >
                {style.titleRight}
              </span>
            )}
          </div>

          {/* Hairline gold + blue divider */}
          {style.showDivider && (
            <div data-tm-divider className="w-full h-[3px] flex mb-[34px]">
              <div className="w-[14%]" style={{ background: style.dividerLeftColor }} />
              <div className="flex-1" style={{ background: style.dividerRightColor }} />
            </div>
          )}

          {/* Dynamic Map Cards Row */}
          <div
            className="grid w-full"
            style={{
              gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))`,
              gap: `${style.cardGapPx}px`,
            }}
          >
            {cards.map((card) => {
              const isCompleted = Boolean(card.wwcd);
              const isActive = activeMatchIdx === card.idx;
              const isDimmed =
                (isCompleted && style.dimCompletedMatches) ||
                (activeMatchIdx >= 0 && !isActive && style.dimInactiveCards && !isCompleted);
              const borderColor = isCompleted
                ? style.wwcdBorderColor
                : isActive
                ? style.cardActiveBorderColor
                : style.cardBorderColor;
              return (
                <div key={card.idx} data-tm-card className="relative">
                  <div
                    className="relative overflow-hidden transition-[opacity,transform,box-shadow,border-color] duration-300"
                    style={{
                      height: `${style.cardHeightPx}px`,
                      border: `${style.cardBorderPx}px solid ${borderColor}`,
                      borderRadius: `${style.cardRadiusPx}px`,
                      opacity: !isCompleted && isDimmed ? style.inactiveOpacity : 1,
                      transform: isActive && !isCompleted ? 'translateY(-10px)' : 'none',
                      boxShadow:
                        isActive && !isCompleted && style.cardActiveGlow
                          ? `0 18px 46px ${hexToRgba(style.cardActiveBorderColor, 0.42)}`
                          : '0 14px 36px rgba(0,0,0,0.42)',
                    }}
                  >
                    {/* Map Artwork (zoom settle animation) */}
                    <img
                      data-tm-art
                      src={card.artUrl}
                      alt={card.mapLabel}
                      className="absolute inset-0 w-full h-full object-cover"
                      style={{
                        filter:
                          isCompleted && style.dimCompletedMatches
                            ? 'grayscale(0.75) brightness(0.45)'
                            : 'none',
                      }}
                    />

                    {/* Dimmed overlay + WWCD Winner Logo (auto from Sheets rank #1) */}
                    {isCompleted && style.dimCompletedMatches && (
                      <div
                        className="absolute inset-0 pointer-events-none z-[5]"
                        style={{ background: `rgba(6, 9, 18, ${style.completedDimOpacity})` }}
                      />
                    )}
                    {isCompleted && style.showWwcdOverlay && card.wwcd && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-3 z-[15] pointer-events-none">
                        <span
                          className="px-3 py-0.5 text-[15px] font-black uppercase tracking-[0.14em]"
                          style={{
                            background: style.wwcdBorderColor,
                            color: '#0A0D14',
                            fontFamily: badgeFont,
                          }}
                        >
                          {style.wwcdLabel || 'WWCD'}
                        </span>
                        {card.wwcd.logoUrl && (
                          <img
                            src={card.wwcd.logoUrl}
                            alt={card.wwcd.teamTag}
                            className="object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.85)]"
                            style={{
                              width: `${style.wwcdLogoSizePx}px`,
                              height: `${style.wwcdLogoSizePx}px`,
                            }}
                          />
                        )}
                        <span
                          className="font-black uppercase tracking-[0.04em] text-center leading-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]"
                          style={{
                            color: '#FFFFFF',
                            fontFamily: mapFont,
                            fontSize: `${Math.max(20, Math.round(mapFontAutoPx * 0.78))}px`,
                          }}
                        >
                          {card.wwcd.teamTag}
                        </span>
                      </div>
                    )}

                    {/* Active card diagonal light sheen sweep */}
                    {isActive && (
                      <div
                        data-tm-active-sheen
                        className="pointer-events-none absolute inset-y-0 w-[180px] -skew-x-12 z-20"
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.34) 50%, rgba(255,255,255,0) 100%)',
                          opacity: 0,
                        }}
                      />
                    )}

                    {/* Bottom dark gradient scrim for crisp legibility */}
                    <div
                      className="absolute inset-x-0 bottom-0 h-[44%] pointer-events-none"
                      style={{
                        background: `linear-gradient(180deg, rgba(6,8,14,0) 0%, rgba(6,8,14,${style.scrimOpacity}) 100%)`,
                      }}
                    />

                    {/* Top-left Match Badge (M1..MN) + optional LIVE pill */}
                    <div
                      data-tm-badge
                      className="absolute top-[16px] left-[16px] flex items-center gap-2 z-10"
                    >
                      <span
                        className="px-3 py-1 font-black uppercase leading-none shadow-lg"
                        style={{
                          background: badgeBg,
                          color: style.badgeTextColor,
                          border: `1.5px solid ${style.badgeBorderColor}`,
                          fontFamily: badgeFont,
                          fontSize: `${style.badgeSizePx}px`,
                        }}
                      >
                        {card.badge}
                      </span>
                      {isActive && style.showActiveBadgeTag && style.activeBadgeTagText && (
                        <span
                          className="px-2.5 py-1 font-black uppercase leading-none shadow-lg"
                          style={{
                            background: style.cardActiveBorderColor,
                            color: '#0A0D14',
                            fontFamily: badgeFont,
                            fontSize: `${Math.max(13, style.badgeSizePx - 6)}px`,
                          }}
                        >
                          {style.activeBadgeTagText}
                        </span>
                      )}
                    </div>

                    {/* Bottom dash + map name */}
                    <div
                      data-tm-label
                      className="absolute inset-x-0 bottom-[22px] flex flex-col items-center gap-[10px] px-2 z-10"
                    >
                      <span
                        className="w-[46px] h-[3px]"
                        style={{ background: isActive ? style.cardActiveBorderColor : style.dashColor }}
                      />
                      <span
                        className="font-black uppercase tracking-[0.04em] leading-none text-center whitespace-nowrap"
                        style={{
                          fontFamily: mapFont,
                          fontSize: `${mapFontAutoPx}px`,
                          filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.7))',
                          ...textStyleFor(
                            style.mapTextMode,
                            style.mapTextColor,
                            style.mapTextColor2,
                            style.mapTextAngle
                          ),
                        }}
                      >
                        {card.mapLabel}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
