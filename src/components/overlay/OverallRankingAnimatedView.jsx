import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { computeStandingsSorted } from './overlayEngine';
import { getCountryFlagDataUrl } from './countryFlags';
import {
  hexToRgba,
  mergeOverallRankingSource,
  normalizePlayerPhotos,
} from './overallRankingConfig';

function isOffLocalhost() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h !== '127.0.0.1' && h !== 'localhost' && h !== '::1';
}

function sanitizeUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (isOffLocalhost() && /^https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0)(?::\d+)?\//i.test(s)) {
    return '';
  }
  return s;
}

/**
 * Transparent 1920x1080 broadcast Overall Ranking poster with GSAP reveal choreography.
 * Automatically swaps Top 1 hero banner & player cutouts when #1 changes.
 * Replays automatically on OBS scene/source switch (`obsSourceActiveChanged` /
 * `obsSourceVisibleChanged`), `visibilitychange`, or remote `replaySignal` bump.
 */
export default function OverallRankingAnimatedView({
  config,
  sourceConfig,
  replaySignal = 0,
  isStageMode = false,
}) {
  const style = useMemo(
    () => mergeOverallRankingSource(sourceConfig || config?.overallRankingSource),
    [sourceConfig, config?.overallRankingSource]
  );

  const standings = config?.standings;
  const sortedRows = useMemo(() => computeStandingsSorted(standings), [standings]);
  const rawRowById = useMemo(() => {
    const map = new Map();
    for (const r of standings?.rows || []) {
      if (r?.id) map.set(r.id, r);
    }
    return map;
  }, [standings?.rows]);

  // Always render 20 slots (#1–#10 left, #11–#20 right) matching the broadcast mockup.
  const paddedRows = useMemo(() => {
    const list = [];
    for (let i = 0; i < 20; i += 1) {
      const ov = sortedRows[i] || null;
      const raw = ov ? rawRowById.get(ov.id) : null;
      list.push({
        displayRank: i + 1,
        isEmpty: !ov,
        id: ov?.id || `empty-${i + 1}`,
        teamTag: ov ? ov.teamTag || ov.teamName || `SLOT ${ov.slot}` : style.emptyTeamText,
        teamName: ov?.teamName || '',
        logoUrl: ov?.logoUrl ? sanitizeUrl(ov.logoUrl) : '',
        flagUrl: ov ? getCountryFlagDataUrl(ov.countryCode, ov.countryFlag) : '',
        placePts: ov ? ov.placePts : 0,
        kills: ov ? ov.kills : 0,
        totalPts: ov ? ov.totalPts : 0,
        playerPhotos: raw ? normalizePlayerPhotos(raw.playerPhotos) : [],
        manualStats: raw?.manualStats || null,
      });
    }
    return list;
  }, [sortedRows, rawRowById, style.emptyTeamText]);

  const top1 = paddedRows[0];
  const leftCol = paddedRows.slice(0, 10);
  const rightCol = paddedRows.slice(10, 20);

  const eventLabel = (style.eventText || config?.eventTitle || 'SCRIMHUB TOURNAMENT')
    .trim()
    .toUpperCase()
    .slice(0, 32);
  const matchLabel = (style.matchTextOverride || standings?.matchLabel || 'MATCH 1')
    .trim()
    .toUpperCase()
    .slice(0, 20);

  // Option C: Auto (Place / Elims / Total) OR Manual (Damage / Knocks / Avg. Survival)
  const heroStats = useMemo(() => {
    if (style.statsMode === 'manual') {
      return [
        {
          label: style.manualStatLabel1 || 'DAMAGE',
          value: top1?.manualStats?.damage || '0',
          numeric: Number(String(top1?.manualStats?.damage || '').replace(/[^\d.]/g, '')),
        },
        {
          label: style.manualStatLabel2 || 'KNOCKS',
          value: top1?.manualStats?.knocks || '0',
          numeric: Number(String(top1?.manualStats?.knocks || '').replace(/[^\d.]/g, '')),
        },
        {
          label: style.manualStatLabel3 || 'AVG. SURVIVAL',
          value: top1?.manualStats?.avgSurvival || '00:00',
          numeric: NaN,
        },
      ];
    }
    return [
      { label: style.autoStatLabel1 || 'PLACE PTS.', value: String(top1?.placePts ?? 0), numeric: top1?.placePts ?? 0 },
      { label: style.autoStatLabel2 || 'ELIMS', value: String(top1?.kills ?? 0), numeric: top1?.kills ?? 0 },
      { label: style.autoStatLabel3 || 'TOTAL PTS.', value: String(top1?.totalPts ?? 0), numeric: top1?.totalPts ?? 0 },
    ];
  }, [style, top1]);

  const rootRef = useRef(null);
  const [obsTriggerCount, setObsTriggerCount] = useState(0);

  // Native OBS CEF source-switch + browser visibilitychange triggers (Salad OBS)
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
    window.addEventListener('obsSourceActiveChanged', onActive);
    window.addEventListener('obsSourceVisibleChanged', onVisible);
    document.addEventListener('visibilitychange', onDocVis);
    return () => {
      window.removeEventListener('obsSourceActiveChanged', onActive);
      window.removeEventListener('obsSourceVisibleChanged', onVisible);
      document.removeEventListener('visibilitychange', onDocVis);
    };
  }, [isStageMode]);

  // GSAP broadcast reveal choreography
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const spd = Math.max(0.4, Math.min(2.2, style.animDurationScale || 1));
    const stagger = Math.max(0.012, Math.min(0.12, (style.rowStaggerMs || 42) / 1000));

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      const titleEl = root.querySelector('[data-ov-title]');
      const pillEl = root.querySelector('[data-ov-pill]');
      const bannerEl = root.querySelector('[data-ov-banner]');
      const heroInfoEls = root.querySelectorAll('[data-ov-hero-info]');
      const playerEls = root.querySelectorAll('[data-ov-player]');
      const rowEls = root.querySelectorAll('[data-ov-row]');
      const sheenEl = root.querySelector('[data-ov-sheen]');
      const numEls = root.querySelectorAll('[data-ov-count]');

      if (titleEl) {
        tl.fromTo(
          titleEl,
          { opacity: 0, y: -26, clipPath: 'inset(0 100% 0 0)' },
          { opacity: 1, y: 0, clipPath: 'inset(0 0% 0 0)', duration: 0.42 * spd },
          0
        );
      }
      if (pillEl) {
        tl.fromTo(
          pillEl,
          { opacity: 0, x: 34 },
          { opacity: 1, x: 0, duration: 0.36 * spd },
          0.12 * spd
        );
      }
      if (bannerEl) {
        tl.fromTo(
          bannerEl,
          { opacity: 0, clipPath: 'inset(0 100% 0 0)' },
          { opacity: style.bannerOpacity, clipPath: 'inset(0 0% 0 0)', duration: 0.48 * spd },
          0.18 * spd
        );
      }
      if (playerEls.length > 0 && style.enablePlayerPop) {
        tl.fromTo(
          playerEls,
          { opacity: 0, y: 86 },
          {
            opacity: 1,
            y: 0,
            duration: 0.52 * spd,
            stagger: 0.075 * spd,
            ease: 'back.out(1.22)',
          },
          0.34 * spd
        );
      }
      if (heroInfoEls.length > 0) {
        tl.fromTo(
          heroInfoEls,
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 0.38 * spd, stagger: 0.06 * spd },
          0.36 * spd
        );
      }
      numEls.forEach((el) => {
        const target = Number(el.getAttribute('data-target'));
        if (!Number.isFinite(target) || target <= 0) return;
        const counter = { v: 0 };
        tl.to(
          counter,
          {
            v: target,
            duration: 0.65 * spd,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = String(Math.round(counter.v));
            },
          },
          0.42 * spd
        );
      });
      if (rowEls.length > 0) {
        tl.fromTo(
          rowEls,
          { opacity: 0, x: -20 },
          {
            opacity: 1,
            x: 0,
            duration: 0.32 * spd,
            stagger: { each: stagger * spd, from: 'start' },
            ease: 'power2.out',
          },
          0.56 * spd
        );
      }
      if (sheenEl && style.enableSheen) {
        tl.fromTo(
          sheenEl,
          { xPercent: -120, opacity: 0.85 },
          { xPercent: 220, opacity: 0, duration: 0.85 * spd, ease: 'power2.inOut' },
          1.2 * spd
        );
      }
    }, root);

    return () => ctx.revert();
  }, [replaySignal, obsTriggerCount, style.animDurationScale, style.rowStaggerMs, style.enablePlayerPop, style.enableSheen, style.bannerOpacity]);

  const bannerGradient = `linear-gradient(${style.bannerGradAngle}deg, ${style.bannerColor1}, ${style.bannerColor2})`;
  const rowBgRgba = hexToRgba(style.rowBgColor, style.rowOpacity);
  const rank1BgRgba = hexToRgba(style.rowRank1Bg, Math.min(1, style.rowOpacity + 0.04));

  const renderColumnHeader = () => (
    <div
      className="grid items-center h-[28px] px-3 text-[13px] font-bold uppercase tracking-[0.06em]"
      style={{
        gridTemplateColumns: '64px 44px 52px 1fr 112px 86px 116px',
        color: style.headerTextColor,
        fontFamily: "'Oswald', sans-serif",
      }}
    >
      <span className="text-center">{style.colRankLabel}</span>
      <span />
      <span />
      <span className="pl-2">{style.colTeamLabel}</span>
      <span className="text-center">{style.colPlaceLabel}</span>
      <span className="text-center">{style.colElimsLabel}</span>
      <span className="text-center">{style.colTotalLabel}</span>
    </div>
  );

  const renderRow = (row) => {
    const isRank1 = row.displayRank === 1 && !row.isEmpty;
    return (
      <div
        key={row.id}
        data-ov-row
        className="relative grid items-center h-[42px] px-3 overflow-hidden"
        style={{
          gridTemplateColumns: '64px 44px 52px 1fr 112px 86px 116px',
          background: isRank1 ? rank1BgRgba : rowBgRgba,
          border: isRank1 ? `1.5px solid ${style.rowRank1Border}` : '1px solid rgba(255,255,255,0.06)',
        }}
      >
        {/* Left diamond accent */}
        {style.showRankDiamonds && (
          <span
            className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[9px] h-[9px] rotate-45"
            style={{ background: isRank1 ? style.rowRank1Border : style.diamondColor }}
          />
        )}

        {/* Rank */}
        <span
          className="text-center text-[22px] font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTextColor,
            fontFamily: "'Oswald', sans-serif",
          }}
        >
          {row.displayRank}
        </span>

        {/* Flag */}
        <div className="flex items-center justify-center">
          {row.flagUrl ? (
            <img
              src={row.flagUrl}
              alt=""
              className="w-[26px] h-[17px] object-cover border border-white/20"
            />
          ) : (
            <span className="w-[26px] h-[17px] border border-white/10 bg-white/[0.03]" />
          )}
        </div>

        {/* Logo */}
        <div
          className="flex items-center justify-center h-[36px] w-[42px] mx-auto"
          style={{
            background: isRank1
              ? style.rowLogo1Bg
              : row.logoUrl
              ? '#FFFFFF'
              : 'rgba(255,255,255,0.04)',
          }}
        >
          {row.logoUrl ? (
            <img src={row.logoUrl} alt="" className="w-[32px] h-[32px] object-contain" />
          ) : null}
        </div>

        {/* Team Tag / Name */}
        <span
          className="pl-2.5 pr-2 text-[22px] font-black uppercase tracking-[0.02em] truncate leading-none"
          style={{
            color: row.isEmpty
              ? style.rowMutedTextColor
              : isRank1
              ? style.bannerTagColor
              : style.rowTextColor,
            fontFamily: "'Oswald', sans-serif",
          }}
        >
          {row.teamTag}
        </span>

        {/* Place Pts */}
        <span
          className="text-center text-[21px] font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTextColor,
            fontFamily: "'Oswald', sans-serif",
          }}
        >
          {row.placePts}
        </span>

        {/* Elims */}
        <span
          className="text-center text-[21px] font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTextColor,
            fontFamily: "'Oswald', sans-serif",
          }}
        >
          {row.kills}
        </span>

        {/* Total Pts */}
        <span
          className="text-center text-[24px] font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTotalColor,
            fontFamily: "'Oswald', sans-serif",
          }}
        >
          {row.totalPts}
        </span>
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      className="pointer-events-none select-none w-[1920px] h-[1080px] relative overflow-hidden bg-transparent"
      style={{
        transform: `translate(${style.offsetX}px, ${style.offsetY}px) scale(${style.scale})`,
        transformOrigin: 'center center',
      }}
    >
      <div className="absolute inset-x-[96px] top-[34px] bottom-[34px] flex flex-col justify-between">
        {/* Header: RANKING + Event/Match Pill */}
        <div className="relative h-[130px] flex items-end justify-between">
          <div className="w-[460px]" />
          <div
            data-ov-title
            className="text-[128px] font-black uppercase leading-[0.82] tracking-[-0.03em] text-center"
            style={{
              color: style.titleColor,
              fontFamily: "'Oswald', sans-serif",
              filter: 'drop-shadow(0 6px 24px rgba(0,0,0,0.35))',
            }}
          >
            {style.titleText}
          </div>
          <div
            data-ov-pill
            className="mb-[26px] flex items-stretch overflow-hidden shadow-2xl border border-white/10"
            style={{ height: '54px' }}
          >
            <span
              className="px-7 flex items-center text-[26px] font-black uppercase tracking-[0.04em] text-white whitespace-nowrap"
              style={{ background: style.pillBg, fontFamily: "'Oswald', sans-serif" }}
            >
              {eventLabel}
            </span>
            <span
              className="px-6 flex items-center text-[26px] font-black uppercase tracking-[0.04em] text-white whitespace-nowrap"
              style={{ background: style.pillAccentBg, fontFamily: "'Oswald', sans-serif" }}
            >
              {matchLabel}
            </span>
          </div>
        </div>

        {/* Hero Banner Top 1 with 4 overlapping player cutouts */}
        <div className="relative h-[282px] mt-[6px]">
          {/* Blue hero bar */}
          <div
            data-ov-banner
            className="absolute inset-x-0 bottom-0 h-[196px] flex items-center justify-end pr-[36px] overflow-hidden"
            style={{
              background: bannerGradient,
              borderTop: `2px solid ${style.bannerBorderColor}`,
              borderBottom: `2px solid ${style.bannerBorderColor}`,
              boxShadow: '0 18px 46px rgba(0,0,0,0.42)',
            }}
          >
            {/* Subtle sheen sweep */}
            <div
              data-ov-sheen
              className="pointer-events-none absolute inset-y-0 w-[260px] -skew-x-12"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 100%)',
                opacity: 0,
              }}
            />

            {/* Right-side team identity & 3 stats */}
            <div className="relative z-10 flex items-center gap-[26px]">
              {style.showTop1Flag && top1?.flagUrl && (
                <img
                  data-ov-hero-info
                  src={top1.flagUrl}
                  alt=""
                  className="w-[54px] h-[34px] object-cover border border-white/25 shadow"
                />
              )}
              {style.showTop1Logo && top1?.logoUrl && (
                <img
                  data-ov-hero-info
                  src={top1.logoUrl}
                  alt=""
                  className="w-[136px] h-[136px] object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.35)]"
                />
              )}

              <div className="flex flex-col">
                <div className="grid items-center mb-1" style={{ gridTemplateColumns: '170px 180px 136px 190px' }}>
                  <span
                    className="text-center text-[17px] font-bold uppercase tracking-[0.08em]"
                    style={{ color: hexToRgba(style.bannerTextColor, 0.72), fontFamily: "'Oswald', sans-serif" }}
                  >
                    TEAM
                  </span>
                  {heroStats.map((st) => (
                    <span
                      key={st.label}
                      className="text-center text-[17px] font-bold uppercase tracking-[0.08em]"
                      style={{ color: hexToRgba(style.bannerTextColor, 0.72), fontFamily: "'Oswald', sans-serif" }}
                    >
                      {st.label}
                    </span>
                  ))}
                </div>
                <div className="grid items-center" style={{ gridTemplateColumns: '170px 180px 136px 190px' }}>
                  <span
                    data-ov-hero-info
                    className="text-center text-[64px] font-black uppercase leading-none truncate px-2"
                    style={{ color: style.bannerTagColor, fontFamily: "'Oswald', sans-serif" }}
                  >
                    {top1?.teamTag || 'TEAM'}
                  </span>
                  {heroStats.map((st) => (
                    <div
                      key={st.label}
                      data-ov-hero-info
                      className="flex items-center justify-center h-[88px] border-l border-white/45"
                    >
                      <span
                        data-ov-count={Number.isFinite(st.numeric) ? '1' : undefined}
                        data-target={Number.isFinite(st.numeric) ? String(st.numeric) : undefined}
                        className="text-[64px] font-black tabular-nums leading-none"
                        style={{ color: style.bannerTextColor, fontFamily: "'Oswald', sans-serif" }}
                      >
                        {st.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 4 overlapping Top 1 player cutouts (clipped strictly at bottom edge of banner) */}
          {style.showPlayerCutouts && top1?.playerPhotos?.length > 0 && (
            <div className="absolute left-[26px] top-[-36px] bottom-[2px] w-[620px] overflow-hidden pointer-events-none z-20">
              {top1.playerPhotos.map((p) => (
                <img
                  key={p.id || p.slotIdx}
                  data-ov-player
                  src={sanitizeUrl(p.url)}
                  alt=""
                  className="absolute origin-bottom drop-shadow-[0_10px_22px_rgba(0,0,0,0.52)]"
                  style={{
                    left: `${p.x}px`,
                    bottom: `${p.y * -1}px`,
                    height: `${Math.round(290 * p.scale)}px`,
                    width: 'auto',
                    maxWidth: 'none',
                    zIndex: p.zIndex || 1,
                    transform: p.flipX ? 'scaleX(-1)' : 'none',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* 2-Column Standings Table (#1-#10 left, #11-#20 right) */}
        <div className="grid grid-cols-2 gap-x-[28px] mt-[8px]">
          <div className="flex flex-col" style={{ gap: `${style.rowGapPx}px` }}>
            {renderColumnHeader()}
            {leftCol.map(renderRow)}
          </div>
          <div className="flex flex-col" style={{ gap: `${style.rowGapPx}px` }}>
            {renderColumnHeader()}
            {rightCol.map(renderRow)}
          </div>
        </div>
      </div>
    </div>
  );
}
