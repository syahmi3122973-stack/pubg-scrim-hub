import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { resolveFontFamilyByName } from './overlayEngine';
import { buildSurfaceBg, hexToRgba } from './overallRankingConfig';
import {
  getMatchWwcdWinner,
  resolveMapArtworkUrl,
} from './todaysMatchesConfig';
import { mergeIklanBreaktimeSource } from './iklanBreaktimeConfig';

const CANVAS_W = 1920;
const CANVAS_H = 1080;

/**
 * Transparent 1920x1080 animated "IKLAN BREAKTIME" broadcast frame.
 * - Left sidebar with soldier artwork (editable/replaceable) & vertical divider.
 * - Giant transparent top-right ad window so any video/scene underneath shines right through.
 * - Bottom match strip synced live from `config.standings.matches`:
 *     - Slanted RECAP tab (editable text/font/solid+gradient).
 *     - Optional blue TIME box (`showTimeBox` ON/OFF) with editable schedule time per match.
 *     - Completed matches (`rank === 1` in Sheets) auto-dim with winning WWCD team logo & tag!
 * - GSAP reveal replays automatically on OBS Salad scene switches.
 */
export default function IklanBreaktimeView({
  config,
  sourceConfig,
  replaySignal = 0,
  isStageMode = false,
  interactiveEdit = false,
  onChangeStyle = null,
}) {
  const style = useMemo(
    () => mergeIklanBreaktimeSource(sourceConfig || config?.iklanBreaktimeSource),
    [sourceConfig, config?.iklanBreaktimeSource]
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
        timeText: String(style.matchTimes?.[String(idx)] ?? '').trim(),
        artUrl: resolveMapArtworkUrl(mapName, occ, style.customMapArt?.[String(idx)] || ''),
        wwcd: getMatchWwcdWinner(config?.standings, idx),
      };
    });
  }, [matchesRaw, style.badgePrefix, style.matchTimes, style.customMapArt, config?.standings]);

  const activeMatchIdx = useMemo(() => {
    if (style.activeMode === 'none') return -1;
    if (style.activeMode === 'manual') {
      return Math.max(0, Math.min(cards.length - 1, style.manualActiveIdx || 0));
    }
    const rawIdx = Math.floor(Number(config?.standings?.activeMatchIdx) || 0);
    return Math.max(0, Math.min(cards.length - 1, rawIdx));
  }, [style.activeMode, style.manualActiveIdx, config?.standings?.activeMatchIdx, cards.length]);

  const tabFont = useMemo(() => resolveFontFamilyByName(style.tabFont), [style.tabFont]);
  const cardFont = useMemo(() => resolveFontFamilyByName(style.cardFont), [style.cardFont]);

  // OBS Salad auto-replay triggers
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

  // GSAP reveal animation
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const spd = Math.max(0.4, Math.min(2.2, style.animDurationScale || 1));
    const stagger = Math.max(0.02, Math.min(0.18, (style.cardStaggerMs || 75) / 1000));

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      const sidebarEl = root.querySelector('[data-ib-sidebar]');
      const vlineEl = root.querySelector('[data-ib-vline]');
      const tabEl = root.querySelector('[data-ib-tab]');
      const cardEls = root.querySelectorAll('[data-ib-card]');
      const wwcdEls = root.querySelectorAll('[data-ib-wwcd]');

      if (sidebarEl) {
        tl.fromTo(
          sidebarEl,
          { opacity: 0, x: -70 },
          { opacity: 1, x: 0, duration: 0.52 * spd, ease: 'power3.out' },
          0
        );
      }
      if (vlineEl) {
        tl.fromTo(
          vlineEl,
          { scaleY: 0, transformOrigin: 'top center' },
          { scaleY: 1, duration: 0.5 * spd },
          0.1 * spd
        );
      }
      if (tabEl) {
        tl.fromTo(
          tabEl,
          { opacity: 0, x: -42, clipPath: 'inset(0% 100% 0% 0%)' },
          { opacity: 1, x: 0, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.44 * spd },
          0.2 * spd
        );
      }
      if (cardEls.length > 0) {
        tl.fromTo(
          cardEls,
          { opacity: 0, y: 54 },
          {
            opacity: 1,
            y: 0,
            duration: 0.48 * spd,
            stagger: { each: stagger * spd, from: 'start' },
            ease: 'power3.out',
          },
          0.24 * spd
        );
      }
      if (wwcdEls.length > 0) {
        tl.fromTo(
          wwcdEls,
          { opacity: 0, scale: 0.65 },
          {
            opacity: 1,
            scale: 1,
            duration: 0.36 * spd,
            stagger: { each: 0.06 * spd, from: 'start' },
            ease: 'back.out(1.65)',
          },
          0.62 * spd
        );
      }
    }, root);
    return () => ctx.revert();
  }, [replaySignal, obsTriggerCount, style.animDurationScale, style.cardStaggerMs, cards.length]);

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

  const sidebarBg = buildSurfaceBg(
    style.sidebarBgMode,
    style.sidebarBgColor1,
    style.sidebarBgColor2,
    style.sidebarBgAngle,
    style.sidebarBgOpacity
  );
  const tabBg = buildSurfaceBg(style.tabMode, style.tabColor1, style.tabColor2, style.tabAngle, 1);
  const headerBg = buildSurfaceBg(
    style.cardHeaderBgMode,
    style.cardHeaderBg1,
    style.cardHeaderBg2,
    style.cardHeaderBgAngle,
    0.96
  );
  const timeBoxBg = buildSurfaceBg(
    style.timeBoxBgMode,
    style.timeBoxColor1,
    style.timeBoxColor2,
    style.timeBoxAngle,
    1
  );

  const stripLeftPx = style.showSidebar ? style.sidebarWidthPx : 0;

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
            <div key={`gx-${i}`} className="pointer-events-none absolute inset-y-0 w-[3px] bg-[#D7FF00] z-[90] opacity-90" style={{ left: `${g.pos}px` }} />
          ) : (
            <div key={`gy-${i}`} className="pointer-events-none absolute inset-x-0 h-[3px] bg-[#D7FF00] z-[90] opacity-90" style={{ top: `${g.pos}px` }} />
          )
        )}

      {/* Transformable frame wrapper */}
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
          <div className="pointer-events-none absolute inset-[12px] border-[3px] border-dashed border-[#D7FF00]/75 rounded-lg z-[80]">
            <div className="absolute top-2 left-3 px-2.5 py-1 rounded bg-black/85 border border-[#D7FF00]/60 text-[#D7FF00] font-mono text-[16px] font-bold whitespace-nowrap">
              Iklan Breaktime · {(effScale * 100).toFixed(0)}% ({effOffsetX}, {effOffsetY})
            </div>
            {[
              ['nw', '-top-3 -left-3 cursor-nwse-resize'],
              ['ne', '-top-3 -right-3 cursor-nesw-resize'],
              ['sw', '-bottom-3 -left-3 cursor-nesw-resize'],
              ['se', '-bottom-3 -right-3 cursor-nwse-resize'],
            ].map(([corner, posCls]) => (
              <div
                key={corner}
                onPointerDown={(e) => handleGroupDragStart(e, 'resize', corner)}
                className={`pointer-events-auto absolute w-7 h-7 rounded-md bg-[#D7FF00] border-[3px] border-zinc-950 shadow-xl ${posCls}`}
              />
            ))}
          </div>
        )}

        {/* Left Sidebar */}
        {style.showSidebar && (
          <div
            data-ib-sidebar
            className="absolute left-0 top-0 bottom-0 flex flex-col overflow-hidden"
            style={{
              width: `${style.sidebarWidthPx}px`,
              background: style.sidebarBgOpacity > 0 ? sidebarBg : 'transparent',
            }}
          >
            {style.showSidebarArt && style.sidebarArtUrl && (
              <div
                className="relative w-full overflow-hidden shrink-0"
                style={{ height: `${style.sidebarArtHeightPct}%` }}
              >
                <img
                  src={style.sidebarArtUrl}
                  alt=""
                  className="w-full h-full object-cover object-top"
                />
                {/* Thin bottom gold hairline like the mockup */}
                {style.showDividerLines && (
                  <div
                    className="absolute inset-x-0 bottom-0 h-[3px]"
                    style={{ background: style.sidebarAccentLineColor }}
                  />
                )}
              </div>
            )}

            {/* Lower-left optional logo & custom text area (transparent over scene unless bg opacity > 0) */}
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
              {style.showSidebarLogo && style.sidebarLogoUrl && (
                <img
                  src={style.sidebarLogoUrl}
                  alt=""
                  className="max-w-[180px] max-h-[120px] object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
                />
              )}
              {style.sidebarTextTop && (
                <span
                  className="text-[28px] font-black uppercase tracking-[0.08em] leading-tight drop-shadow"
                  style={{ color: style.sidebarTextColor, fontFamily: cardFont }}
                >
                  {style.sidebarTextTop}
                </span>
              )}
              {style.showDividerLines && (
                <span
                  className="w-[75%] h-[2px]"
                  style={{ background: style.sidebarLineColor }}
                />
              )}
              {style.sidebarTextBottom && (
                <span
                  className="text-[18px] font-bold uppercase tracking-[0.1em] opacity-85 drop-shadow"
                  style={{ color: style.sidebarTextColor, fontFamily: cardFont }}
                >
                  {style.sidebarTextBottom}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Vertical divider line separating sidebar from transparent ad stage */}
        {style.showSidebar && style.showDividerLines && (
          <div
            data-ib-vline
            className="absolute top-0 bottom-0 w-[3px] z-20"
            style={{
              left: `${style.sidebarWidthPx}px`,
              background: style.sidebarLineColor,
            }}
          />
        )}

        {/* Bottom-right RECAP tab + synced Match Cards Strip */}
        <div
          className="absolute right-0 bottom-0 z-20 flex flex-col items-start"
          style={{ left: `${stripLeftPx}px` }}
        >
          {/* Slanted RECAP tab */}
          {style.showTab && (
            <div
              data-ib-tab
              className="relative mb-0 px-8 py-1.5 flex items-center justify-center shadow-xl"
              style={{
                background: tabBg,
                borderTop: `2px solid ${style.tabBorderColor}`,
                borderRight: `3px solid ${style.tabBorderColor}`,
                transform: `skewX(${style.tabSkewDeg}deg)`,
                transformOrigin: 'bottom left',
                marginLeft: '0px',
              }}
            >
              <span
                className="font-black uppercase tracking-[0.06em] leading-none whitespace-nowrap"
                style={{
                  color: style.tabTextColor,
                  fontFamily: tabFont,
                  fontSize: `${style.tabSizePx}px`,
                  transform: `skewX(${-style.tabSkewDeg}deg)`,
                }}
              >
                {style.tabText || 'RECAP'}
              </span>
            </div>
          )}

          {/* Match cards strip */}
          <div
            className="w-full grid"
            style={{
              gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))`,
              gap: `${style.cardGapPx}px`,
              borderTop: `2px solid ${style.cardBorderColor}`,
              background: '#050812',
            }}
          >
            {cards.map((card) => {
              const isCompleted = Boolean(card.wwcd);
              const isActive = activeMatchIdx === card.idx;
              const borderColor = isCompleted
                ? style.wwcdBorderColor
                : isActive
                ? style.cardActiveBorderColor
                : style.cardBorderColor;
              return (
                <div
                  key={card.idx}
                  data-ib-card
                  className="relative flex flex-col overflow-hidden"
                  style={{
                    height: `${style.stripHeightPx}px`,
                    border: `${style.cardBorderPx}px solid ${borderColor}`,
                    boxShadow: isActive && !isCompleted
                      ? `0 0 22px ${hexToRgba(style.cardActiveBorderColor, 0.35)}`
                      : 'none',
                  }}
                >
                  {/* Card Top Bar: M1 | RONDO + optional Time Box (ON/OFF) */}
                  <div
                    className="flex items-stretch justify-between shrink-0"
                    style={{
                      height: `${style.cardHeaderH}px`,
                      background: headerBg,
                    }}
                  >
                    <div className="flex items-center gap-2 px-2.5 min-w-0">
                      <span
                        className="font-black uppercase leading-none shrink-0"
                        style={{
                          color: style.badgeColor,
                          fontFamily: cardFont,
                          fontSize: `${style.badgeSizePx}px`,
                        }}
                      >
                        {card.badge}
                      </span>
                      <span className="h-[55%] w-[1px] bg-white/30 shrink-0" />
                      <span
                        className="font-black uppercase tracking-[0.04em] leading-none truncate"
                        style={{
                          color: style.cardHeaderTextColor,
                          fontFamily: cardFont,
                          fontSize: `${style.mapSizePx}px`,
                        }}
                      >
                        {card.mapLabel}
                      </span>
                    </div>

                    {/* Blue TIME BOX — controlled by showTimeBox ON/OFF */}
                    {style.showTimeBox && card.timeText && (
                      <div
                        className="px-2.5 flex items-center justify-center shrink-0"
                        style={{ background: timeBoxBg }}
                      >
                        <span
                          className="font-black tabular-nums leading-none whitespace-nowrap"
                          style={{
                            color: style.timeBoxTextColor,
                            fontFamily: cardFont,
                            fontSize: `${style.timeSizePx}px`,
                          }}
                        >
                          {card.timeText}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Map artwork area */}
                  <div className="relative flex-1 overflow-hidden">
                    <img
                      src={card.artUrl}
                      alt={card.mapLabel}
                      className="w-full h-full object-cover"
                      style={{
                        filter:
                          isCompleted && style.dimCompletedMatches
                            ? 'grayscale(0.75) brightness(0.45)'
                            : 'none',
                      }}
                    />

                    {/* Completed match dim + WWCD winning team logo */}
                    {isCompleted && style.dimCompletedMatches && (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{ background: `rgba(6, 9, 18, ${style.completedDimOpacity})` }}
                      />
                    )}
                    {isCompleted && style.showWwcdOverlay && card.wwcd && (
                      <div
                        data-ib-wwcd
                        className="absolute inset-0 flex items-center justify-center gap-2.5 px-2 z-10 pointer-events-none"
                      >
                        {card.wwcd.logoUrl && (
                          <img
                            src={card.wwcd.logoUrl}
                            alt={card.wwcd.teamTag}
                            className="object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] shrink-0"
                            style={{
                              width: `${style.wwcdLogoSizePx}px`,
                              height: `${style.wwcdLogoSizePx}px`,
                            }}
                          />
                        )}
                        <div className="flex flex-col items-start leading-tight min-w-0">
                          <span
                            className="px-1.5 py-0.5 text-[11px] font-black uppercase tracking-[0.1em] mb-0.5"
                            style={{
                              background: style.wwcdBorderColor,
                              color: '#0A0D14',
                              fontFamily: cardFont,
                            }}
                          >
                            {style.wwcdLabel || 'WWCD'}
                          </span>
                          <span
                            className="font-black uppercase truncate max-w-[140px] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
                            style={{
                              color: '#FFFFFF',
                              fontFamily: cardFont,
                              fontSize: `${Math.max(18, style.mapSizePx)}px`,
                            }}
                          >
                            {card.wwcd.teamTag}
                          </span>
                        </div>
                      </div>
                    )}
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
