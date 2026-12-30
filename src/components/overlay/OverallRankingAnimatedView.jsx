import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { computeStandingsSorted, resolveFontFamilyByName } from './overlayEngine';
import { getCountryFlagDataUrl } from './countryFlags';
import {
  DEFAULT_OVERALL_LAYOUT,
  buildSurfaceBg,
  formatShortMatchLabel,
  hexToRgba,
  mergeOverallRankingSource,
  normalizePlayerPhotos,
} from './overallRankingConfig';

const CANVAS_W = 1920;
const CANVAS_H = 1080;
const SNAP_THRESHOLD = 12;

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
 * Transparent 1920x1080 broadcast Overall Ranking poster with:
 * - Independent draggable & scalable blocks (`title`, `pill`, `banner`, `table`) with live snap guides on Stage.
 * - Full Solid & Gradient coloring + per-block Google Font selection (`resolveFontFamilyByName`).
 * - GSAP reveal choreography triggered by OBS CEF events, `visibilitychange`, or remote WS `replaySignal`.
 */
export default function OverallRankingAnimatedView({
  config,
  sourceConfig,
  replaySignal = 0,
  isStageMode = false,
  interactiveEdit = false,
  selectedBlock = null,
  onSelectBlock = null,
  onChangeOverallStyle = null,
}) {
  const style = useMemo(
    () => mergeOverallRankingSource(sourceConfig || config?.overallRankingSource),
    [sourceConfig, config?.overallRankingSource]
  );

  // Live drag override so dragging feels 60fps instant without spamming DB/WS on every pixel
  const [dragOverride, setDragOverride] = useState(null); // { blockId, x, y }
  const [groupOverride, setGroupOverride] = useState(null); // { offsetX, offsetY, scale }
  const [snapGuides, setSnapGuides] = useState([]); // [{ axis: 'x'|'y', pos: number }]
  const dragRef = useRef(null);
  const groupDragRef = useRef(null);
  const rootRef = useRef(null);
  const blockRefs = useRef({ title: null, pill: null, banner: null, table: null });
  const [obsTriggerCount, setObsTriggerCount] = useState(0);

  const standings = config?.standings;
  const sortedRows = useMemo(() => computeStandingsSorted(standings), [standings]);
  const rawRowById = useMemo(() => {
    const map = new Map();
    for (const r of standings?.rows || []) {
      if (r?.id) map.set(r.id, r);
    }
    return map;
  }, [standings?.rows]);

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
    .slice(0, 40);
  const matchLabel = (
    style.matchTextOverride || formatShortMatchLabel(standings?.matchLabel)
  )
    .trim()
    .toUpperCase()
    .slice(0, 24);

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

  // Resolve fonts (auto-loads Google Fonts via existing overlayEngine helper!)
  const titleFontStack = useMemo(() => resolveFontFamilyByName(style.titleFont), [style.titleFont]);
  const pillFontStack = useMemo(() => resolveFontFamilyByName(style.pillFont), [style.pillFont]);
  const bannerFontStack = useMemo(() => resolveFontFamilyByName(style.bannerFont), [style.bannerFont]);
  const tableFontStack = useMemo(() => resolveFontFamilyByName(style.tableFont), [style.tableFont]);

  const getBlockPos = useCallback(
    (id) => {
      if (dragOverride && dragOverride.blockId === id) {
        return {
          x: dragOverride.x,
          y: dragOverride.y,
          scale: style.layout?.[id]?.scale ?? DEFAULT_OVERALL_LAYOUT[id].scale,
        };
      }
      return style.layout?.[id] || DEFAULT_OVERALL_LAYOUT[id];
    },
    [dragOverride, style.layout]
  );

  // Measure a block's unscaled box size on the 1920x1080 canvas for accurate snapping
  const measureBlockBox = useCallback((id) => {
    const el = blockRefs.current[id];
    const pos = style.layout?.[id] || DEFAULT_OVERALL_LAYOUT[id];
    const w = el ? el.offsetWidth * (pos.scale || 1) : 200;
    const h = el ? el.offsetHeight * (pos.scale || 1) : 60;
    return { x: pos.x, y: pos.y, w, h, cx: pos.x + w / 2, cy: pos.y + h / 2, r: pos.x + w, b: pos.y + h };
  }, [style.layout]);

  // Whole-poster drag (reposition all) & corner resize (scale all)
  const isWholeSelected = interactiveEdit && (!selectedBlock || selectedBlock === 'all');

  const handleGroupDragStart = useCallback(
    (e, mode = 'move', corner = 'se') => {
      if (!isWholeSelected) return;
      e.stopPropagation();
      const rootRect = rootRef.current?.parentElement?.getBoundingClientRect() || rootRef.current?.getBoundingClientRect();
      const canvasScale = rootRect ? rootRect.width / CANVAS_W : 1;
      groupDragRef.current = {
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
    [isWholeSelected, style.offsetX, style.offsetY, style.scale]
  );

  // Pointer drag + magnetic snap guides (Stage edit mode only)
  const handleBlockPointerDown = useCallback(
    (e, blockId) => {
      if (!interactiveEdit) return;
      if (isWholeSelected) {
        handleGroupDragStart(e, 'move');
        return;
      }
      e.stopPropagation();
      onSelectBlock?.(blockId);
      const pos = style.layout?.[blockId] || DEFAULT_OVERALL_LAYOUT[blockId];
      const rootRect = rootRef.current?.getBoundingClientRect();
      const canvasScale = rootRect ? rootRect.width / CANVAS_W : 1;
      dragRef.current = {
        blockId,
        startX: e.clientX,
        startY: e.clientY,
        origX: pos.x,
        origY: pos.y,
        canvasScale: Math.max(0.08, canvasScale),
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [interactiveEdit, isWholeSelected, handleGroupDragStart, onSelectBlock, style.layout]
  );

  const handleCanvasPointerMove = useCallback(
    (e) => {
      const gd = groupDragRef.current;
      if (gd) {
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
          // Corner resize: dragging outward increases scale uniformly
          const signX = gd.corner.includes('w') ? -1 : 1;
          const signY = gd.corner.includes('n') ? -1 : 1;
          const radialDelta = (dx * signX + dy * signY) / 1400;
          const nextScale = Math.round(Math.max(0.4, Math.min(1.45, gd.origScale + radialDelta)) * 100) / 100;
          setGroupOverride({
            offsetX: gd.origOffsetX,
            offsetY: gd.origOffsetY,
            scale: nextScale,
          });
          setSnapGuides([]);
        }
        return;
      }

      const d = dragRef.current;
      if (!d) return;
      let nx = d.origX + (e.clientX - d.startX) / d.canvasScale;
      let ny = d.origY + (e.clientY - d.startY) / d.canvasScale;
      const guides = [];

      if (style.snapEnabled) {
        const el = blockRefs.current[d.blockId];
        const bScale = style.layout?.[d.blockId]?.scale || 1;
        const bw = (el?.offsetWidth || 200) * bScale;
        const bh = (el?.offsetHeight || 60) * bScale;

        const xTargets = [
          { pos: 96, guide: 96 },
          { pos: CANVAS_W / 2, guide: CANVAS_W / 2 },
          { pos: CANVAS_W - 96, guide: CANVAS_W - 96 },
        ];
        const yTargets = [
          { pos: 54, guide: 54 },
          { pos: CANVAS_H / 2, guide: CANVAS_H / 2 },
          { pos: CANVAS_H - 54, guide: CANVAS_H - 54 },
        ];
        for (const other of ['title', 'pill', 'banner', 'table']) {
          if (other === d.blockId) continue;
          const ob = measureBlockBox(other);
          xTargets.push({ pos: ob.x, guide: ob.x }, { pos: ob.cx, guide: ob.cx }, { pos: ob.r, guide: ob.r });
          yTargets.push({ pos: ob.y, guide: ob.y }, { pos: ob.cy, guide: ob.cy }, { pos: ob.b, guide: ob.b });
        }

        // Check left/center/right edges against X targets
        let bestDx = SNAP_THRESHOLD + 1;
        let snapXGuide = null;
        for (const t of xTargets) {
          for (const offset of [0, bw / 2, bw]) {
            const diff = t.pos - (nx + offset);
            if (Math.abs(diff) < Math.abs(bestDx)) {
              bestDx = diff;
              snapXGuide = t.guide;
            }
          }
        }
        if (Math.abs(bestDx) <= SNAP_THRESHOLD && snapXGuide !== null) {
          nx += bestDx;
          guides.push({ axis: 'x', pos: snapXGuide });
        }

        // Check top/center/bottom edges against Y targets
        let bestDy = SNAP_THRESHOLD + 1;
        let snapYGuide = null;
        for (const t of yTargets) {
          for (const offset of [0, bh / 2, bh]) {
            const diff = t.pos - (ny + offset);
            if (Math.abs(diff) < Math.abs(bestDy)) {
              bestDy = diff;
              snapYGuide = t.guide;
            }
          }
        }
        if (Math.abs(bestDy) <= SNAP_THRESHOLD && snapYGuide !== null) {
          ny += bestDy;
          guides.push({ axis: 'y', pos: snapYGuide });
        }
      }

      nx = Math.round(Math.max(-400, Math.min(1850, nx)));
      ny = Math.round(Math.max(-200, Math.min(1020, ny)));
      setDragOverride({ blockId: d.blockId, x: nx, y: ny });
      setSnapGuides(guides);
    },
    [style.snapEnabled, style.layout, measureBlockBox]
  );

  const handleCanvasPointerUp = useCallback(() => {
    const gd = groupDragRef.current;
    if (gd) {
      groupDragRef.current = null;
      setSnapGuides([]);
      if (groupOverride) {
        onChangeOverallStyle?.({
          offsetX: groupOverride.offsetX,
          offsetY: groupOverride.offsetY,
          scale: groupOverride.scale,
        });
      }
      setGroupOverride(null);
      return;
    }

    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setSnapGuides([]);
    if (dragOverride && dragOverride.blockId === d.blockId) {
      const nextLayout = {
        ...DEFAULT_OVERALL_LAYOUT,
        ...(style.layout || {}),
        [d.blockId]: {
          ...(style.layout?.[d.blockId] || DEFAULT_OVERALL_LAYOUT[d.blockId]),
          x: dragOverride.x,
          y: dragOverride.y,
        },
      };
      onChangeOverallStyle?.({ layout: nextLayout });
    }
    setDragOverride(null);
  }, [groupOverride, dragOverride, style.layout, onChangeOverallStyle]);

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
          { opacity: 0, y: -24, clipPath: 'inset(0 100% 0 0)' },
          { opacity: 1, y: 0, clipPath: 'inset(0 0% 0 0)', duration: 0.42 * spd },
          0
        );
      }
      if (pillEl) {
        tl.fromTo(
          pillEl,
          { opacity: 0, x: 30 },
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
          { opacity: 0, y: 16 },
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

  // Surfaces (Solid or Gradient!)
  const bannerBackground = buildSurfaceBg(
    style.bannerMode,
    style.bannerColor1,
    style.bannerColor2,
    style.bannerGradAngle,
    1
  );
  const pillEventBackground = buildSurfaceBg(
    style.pillEventMode,
    style.pillBg,
    style.pillBg2,
    style.pillEventAngle,
    1
  );
  const pillMatchBackground = buildSurfaceBg(
    style.pillMatchMode,
    style.pillAccentBg,
    style.pillAccentBg2,
    style.pillMatchAngle,
    1
  );
  const rowBackground = buildSurfaceBg(
    style.rowMode,
    style.rowBgColor,
    style.rowBgColor2,
    style.rowGradAngle,
    style.rowOpacity
  );
  const rank1Background = buildSurfaceBg(
    style.rowRank1Mode,
    style.rowRank1Bg,
    style.rowRank1Bg2,
    style.rowRank1Angle,
    Math.min(1, style.rowOpacity + 0.04)
  );

  // Auto-shrink Top 1 team tag slightly if name is long (so "REDLINE 2K" never cuts to "RED...")
  const top1TagText = top1?.teamTag || 'TEAM';
  const top1TagFitPx =
    top1TagText.length >= 10
      ? Math.round(style.bannerTagSizePx * 0.62)
      : top1TagText.length >= 7
      ? Math.round(style.bannerTagSizePx * 0.78)
      : style.bannerTagSizePx;

  const titlePos = getBlockPos('title');
  const pillPos = getBlockPos('pill');
  const bannerPos = getBlockPos('banner');
  const tablePos = getBlockPos('table');

  const effScale = groupOverride?.scale ?? style.scale;
  const effOffsetX = groupOverride?.offsetX ?? style.offsetX;
  const effOffsetY = groupOverride?.offsetY ?? style.offsetY;

  const blockEditClass = (id) =>
    interactiveEdit
      ? isWholeSelected
        ? 'pointer-events-auto cursor-move'
        : `pointer-events-auto cursor-grab active:cursor-grabbing ${
            selectedBlock === id
              ? 'outline-2 outline-dashed outline-[#D7FF00] outline-offset-4'
              : 'hover:outline-1 hover:outline-dashed hover:outline-sky-400/70 hover:outline-offset-4'
          }`
      : 'pointer-events-none';

  const tableGridCols = [
    '62px',
    style.showTableFlag ? '42px' : null,
    style.showTableLogo ? '52px' : null,
    '1fr',
    '112px',
    '84px',
    '116px',
  ]
    .filter(Boolean)
    .join(' ');

  const renderColumnHeader = () => (
    <div
      className="grid items-center h-[28px] px-3 font-bold uppercase tracking-[0.06em]"
      style={{
        gridTemplateColumns: tableGridCols,
        color: style.headerTextColor,
        fontFamily: tableFontStack,
        fontSize: `${style.tableHeaderSizePx}px`,
      }}
    >
      <span className="text-center">{style.colRankLabel}</span>
      {style.showTableFlag && <span />}
      {style.showTableLogo && <span />}
      <span className="pl-2">{style.colTeamLabel}</span>
      <span className="text-center">{style.colPlaceLabel}</span>
      <span className="text-center">{style.colElimsLabel}</span>
      <span className="text-center">{style.colTotalLabel}</span>
    </div>
  );

  const renderRow = (row) => {
    const isRank1 = row.displayRank === 1 && !row.isEmpty;
    const rowBorder = isRank1
      ? `${Math.max(1, style.rowBorderPx || 1.5)}px solid ${style.rowRank1Border}`
      : `${style.rowBorderPx}px solid ${hexToRgba(style.rowBorderColor, 0.55)}`;
    const logoBoxBg = !style.showRowLogoBg
      ? 'transparent'
      : isRank1
      ? style.rowLogo1Bg
      : row.logoUrl
      ? style.rowLogoBgColor || '#FFFFFF'
      : 'rgba(255,255,255,0.04)';
    return (
      <div
        key={row.id}
        data-ov-row
        className="relative grid items-center px-3 overflow-hidden"
        style={{
          gridTemplateColumns: tableGridCols,
          height: `${style.tableRowHeightPx}px`,
          background: isRank1 ? rank1Background : rowBackground,
          border: rowBorder,
          borderRadius: `${style.rowRadiusPx}px`,
        }}
      >
        {style.showRankDiamonds && (
          <span
            className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[9px] h-[9px] rotate-45"
            style={{ background: isRank1 ? style.rowRank1Border : style.diamondColor }}
          />
        )}

        <span
          className="text-center font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTextColor,
            fontFamily: tableFontStack,
            fontSize: `${style.tableRowSizePx + 1}px`,
          }}
        >
          {row.displayRank}
        </span>

        {style.showTableFlag && (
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
        )}

        {style.showTableLogo && (
          <div
            className="flex items-center justify-center h-[34px] w-[40px] mx-auto"
            style={{
              background: logoBoxBg,
              borderRadius: `${Math.min(6, style.rowRadiusPx)}px`,
            }}
          >
            {row.logoUrl ? (
              <img src={row.logoUrl} alt="" className="w-[30px] h-[30px] object-contain" />
            ) : null}
          </div>
        )}

        <span
          className="pl-2.5 pr-2 font-black uppercase tracking-[0.02em] truncate leading-none"
          style={{
            color: row.isEmpty
              ? style.rowMutedTextColor
              : isRank1
              ? style.bannerTagColor
              : style.rowTextColor,
            fontFamily: tableFontStack,
            fontSize: `${style.tableRowSizePx}px`,
          }}
        >
          {row.teamTag}
        </span>

        <span
          className="text-center font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTextColor,
            fontFamily: tableFontStack,
            fontSize: `${style.tableRowSizePx}px`,
          }}
        >
          {row.placePts}
        </span>

        <span
          className="text-center font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTextColor,
            fontFamily: tableFontStack,
            fontSize: `${style.tableRowSizePx}px`,
          }}
        >
          {row.kills}
        </span>

        <span
          className="text-center font-black tabular-nums leading-none"
          style={{
            color: row.isEmpty ? style.rowMutedTextColor : style.rowTotalColor,
            fontFamily: tableFontStack,
            fontSize: `${style.tableRowSizePx + 3}px`,
          }}
        >
          {row.totalPts}
        </span>
      </div>
    );
  };

  return (
    <div
      onPointerMove={interactiveEdit ? handleCanvasPointerMove : undefined}
      onPointerUp={interactiveEdit ? handleCanvasPointerUp : undefined}
      onPointerCancel={interactiveEdit ? handleCanvasPointerUp : undefined}
      className={`${
        interactiveEdit ? 'pointer-events-auto' : 'pointer-events-none'
      } select-none w-[1920px] h-[1080px] relative overflow-hidden bg-transparent`}
    >
      {/* Live snap guides in 1920x1080 stage coordinates (Stage edit mode only) */}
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

      {/* Transform wrapper: moves & scales the entire poster together */}
      <div
        ref={rootRef}
        onPointerDown={isWholeSelected ? (e) => handleGroupDragStart(e, 'move') : undefined}
        className={`absolute inset-0 ${isWholeSelected ? 'cursor-move' : ''}`}
        style={{
          transform:
            effScale !== 1 || effOffsetX !== 0 || effOffsetY !== 0
              ? `translate(${effOffsetX}px, ${effOffsetY}px) scale(${effScale})`
              : 'none',
          transformOrigin: 'center center',
        }}
      >
        {/* Whole-poster bounding frame & 4 corner resize handles (Stage edit mode -> 'Semua') */}
        {isWholeSelected && (
          <div className="pointer-events-none absolute inset-[22px] border-[3px] border-dashed border-[#D7FF00]/80 rounded-lg z-[80]">
            <div className="absolute -top-9 left-3 px-2.5 py-1 rounded bg-black/85 border border-[#D7FF00]/60 text-[#D7FF00] font-mono text-[18px] font-bold whitespace-nowrap">
              Seret gerak semua · Bucu untuk resize · {(effScale * 100).toFixed(0)}% ({effOffsetX}, {effOffsetY})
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

      {/* Block 1: Title (RANKING) */}
      {style.showTitle && (
        <div
          ref={(el) => {
            blockRefs.current.title = el;
          }}
          onPointerDown={(e) => handleBlockPointerDown(e, 'title')}
          className={`absolute origin-top-left z-30 ${blockEditClass('title')}`}
          style={{
            left: `${titlePos.x}px`,
            top: `${titlePos.y}px`,
            transform: titlePos.scale === 1 ? 'none' : `scale(${titlePos.scale})`,
          }}
        >
          <div
            data-ov-title
            className="font-black uppercase leading-[0.86] whitespace-nowrap px-1"
            style={{
              fontFamily: titleFontStack,
              fontSize: `${style.titleSizePx}px`,
              letterSpacing: `${style.titleTrackingPx}px`,
              fontStyle: style.titleItalic ? 'italic' : 'normal',
              ...(style.titleColorMode === 'gradient'
                ? {
                    backgroundImage: `linear-gradient(${style.titleGradAngle}deg, ${style.titleColor}, ${style.titleColor2})`,
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    color: 'transparent',
                  }
                : { color: style.titleColor }),
              filter: style.titleShadow ? 'drop-shadow(0 6px 24px rgba(0,0,0,0.42))' : 'none',
            }}
          >
            {style.titleText}
          </div>
          {interactiveEdit && dragOverride?.blockId === 'title' && (
            <span className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-black/85 text-[#D7FF00] font-mono text-[14px] whitespace-nowrap">
              Tajuk · {dragOverride.x}, {dragOverride.y}
            </span>
          )}
        </div>
      )}

      {/* Block 2: Event | Match Pill */}
      {style.showPill && (
        <div
          ref={(el) => {
            blockRefs.current.pill = el;
          }}
          onPointerDown={(e) => handleBlockPointerDown(e, 'pill')}
          className={`absolute origin-top-left z-30 ${blockEditClass('pill')}`}
          style={{
            left: `${pillPos.x}px`,
            top: `${pillPos.y}px`,
            transform: pillPos.scale === 1 ? 'none' : `scale(${pillPos.scale})`,
          }}
        >
          <div
            data-ov-pill
            className="flex items-stretch overflow-hidden shadow-2xl border border-white/15 whitespace-nowrap"
            style={{ borderRadius: `${style.pillRadiusPx}px` }}
          >
            <span
              className="px-6 py-2 flex items-center font-black uppercase tracking-[0.04em] truncate"
              style={{
                background: pillEventBackground,
                color: style.pillEventTextColor,
                fontFamily: pillFontStack,
                fontSize: `${style.pillSizePx}px`,
                maxWidth: `${style.pillEventMaxW}px`,
                lineHeight: 1.15,
              }}
            >
              {eventLabel}
            </span>
            <span
              className="px-6 py-2 flex items-center font-black uppercase tracking-[0.04em] whitespace-nowrap"
              style={{
                background: pillMatchBackground,
                color: style.pillMatchTextColor,
                fontFamily: pillFontStack,
                fontSize: `${style.pillSizePx}px`,
                lineHeight: 1.15,
              }}
            >
              {matchLabel}
            </span>
          </div>
          {interactiveEdit && dragOverride?.blockId === 'pill' && (
            <span className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-black/85 text-[#D7FF00] font-mono text-[14px] whitespace-nowrap">
              Pill · {dragOverride.x}, {dragOverride.y}
            </span>
          )}
        </div>
      )}

      {/* Block 3: Hero Banner Top 1 + 4 Player Cutouts */}
      {style.showBanner && (
        <div
          ref={(el) => {
            blockRefs.current.banner = el;
          }}
          onPointerDown={(e) => handleBlockPointerDown(e, 'banner')}
          className={`absolute w-[1728px] h-[282px] origin-top-left z-20 ${blockEditClass('banner')}`}
          style={{
            left: `${bannerPos.x}px`,
            top: `${bannerPos.y}px`,
            transform: bannerPos.scale === 1 ? 'none' : `scale(${bannerPos.scale})`,
          }}
        >
          <div
            data-ov-banner
            className={`absolute inset-x-0 bottom-0 h-[196px] flex items-center overflow-hidden ${
              style.showPlayerCutouts && top1?.playerPhotos?.length > 0
                ? 'justify-end pr-[28px]'
                : 'justify-center px-[48px]'
            }`}
            style={{
              background: bannerBackground,
              opacity: style.bannerOpacity,
              borderTop: `${style.bannerBorderPx}px solid ${style.bannerBorderColor}`,
              borderBottom: `${style.bannerBorderPx}px solid ${style.bannerBorderColor}`,
              borderLeft: `${style.bannerBorderPx}px solid ${style.bannerBorderColor}`,
              borderRight: `${style.bannerBorderPx}px solid ${style.bannerBorderColor}`,
              borderRadius: `${style.bannerRadiusPx}px`,
              boxShadow: '0 18px 46px rgba(0,0,0,0.42)',
            }}
          >
            <div
              data-ov-sheen
              className="pointer-events-none absolute inset-y-0 w-[260px] -skew-x-12"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 100%)',
                opacity: 0,
              }}
            />

            {(() => {
              const hasHeroPhotos = Boolean(style.showPlayerCutouts && top1?.playerPhotos?.length > 0);
              const heroCols = hasHeroPhotos
                ? '250px 168px 132px 190px'
                : '340px 230px 190px 250px';
              return (
            <div className={`relative z-10 flex items-center ${hasHeroPhotos ? 'gap-[20px]' : 'gap-[36px]'}`}>
              {style.showTop1Flag && top1?.flagUrl && (
                <img
                  data-ov-hero-info
                  src={top1.flagUrl}
                  alt=""
                  className={
                    hasHeroPhotos
                      ? 'w-[52px] h-[34px] object-cover border border-white/25 shadow shrink-0'
                      : 'w-[68px] h-[44px] object-cover border border-white/25 shadow shrink-0'
                  }
                />
              )}
              {style.showTop1Logo && top1?.logoUrl && (
                <img
                  data-ov-hero-info
                  src={top1.logoUrl}
                  alt=""
                  className={
                    hasHeroPhotos
                      ? 'w-[126px] h-[126px] object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.35)] shrink-0'
                      : 'w-[152px] h-[152px] object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.35)] shrink-0'
                  }
                />
              )}

              <div className="flex flex-col">
                <div
                  className="grid items-center mb-1"
                  style={{ gridTemplateColumns: heroCols }}
                >
                  <span
                    className="text-center font-bold uppercase tracking-[0.08em]"
                    style={{
                      color: style.bannerLabelColor,
                      fontFamily: bannerFontStack,
                      fontSize: `${style.bannerLabelSizePx}px`,
                    }}
                  >
                    TEAM
                  </span>
                  {heroStats.map((st) => (
                    <span
                      key={st.label}
                      className="text-center font-bold uppercase tracking-[0.08em] whitespace-nowrap"
                      style={{
                        color: style.bannerLabelColor,
                        fontFamily: bannerFontStack,
                        fontSize: `${style.bannerLabelSizePx}px`,
                      }}
                    >
                      {st.label}
                    </span>
                  ))}
                </div>
                <div
                  className="grid items-center"
                  style={{ gridTemplateColumns: heroCols }}
                >
                  <span
                    data-ov-hero-info
                    className="text-center font-black uppercase leading-none whitespace-nowrap px-2"
                    style={{
                      color: style.bannerTagColor,
                      fontFamily: bannerFontStack,
                      fontSize: `${top1TagFitPx}px`,
                    }}
                  >
                    {top1TagText}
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
                        className="font-black tabular-nums leading-none whitespace-nowrap"
                        style={{
                          color: style.bannerTextColor,
                          fontFamily: bannerFontStack,
                          fontSize: `${style.bannerStatSizePx}px`,
                        }}
                      >
                        {st.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
              );
            })()}
          </div>

          {style.showPlayerCutouts && top1?.playerPhotos?.length > 0 && (
            <div className="absolute left-0 right-0 top-[-180px] bottom-[2px] overflow-hidden pointer-events-none z-20">
              {top1.playerPhotos.map((p) => (
                <img
                  key={p.id || p.slotIdx}
                  data-ov-player
                  src={sanitizeUrl(p.url)}
                  alt=""
                  className="absolute origin-bottom drop-shadow-[0_10px_22px_rgba(0,0,0,0.52)]"
                  style={{
                    left: `${26 + p.x}px`,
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
          {interactiveEdit && dragOverride?.blockId === 'banner' && (
            <span className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-black/85 text-[#D7FF00] font-mono text-[14px] whitespace-nowrap">
              Banner · {dragOverride.x}, {dragOverride.y}
            </span>
          )}
        </div>
      )}

      {/* Block 4: 2-Column Table (#1–#10 / #11–#20) */}
      {style.showTable && (
        <div
          ref={(el) => {
            blockRefs.current.table = el;
          }}
          onPointerDown={(e) => handleBlockPointerDown(e, 'table')}
          className={`absolute w-[1728px] origin-top-left z-10 ${blockEditClass('table')}`}
          style={{
            left: `${tablePos.x}px`,
            top: `${tablePos.y}px`,
            transform: tablePos.scale === 1 ? 'none' : `scale(${tablePos.scale})`,
          }}
        >
          <div className="grid grid-cols-2" style={{ columnGap: `${style.tableColGapPx}px` }}>
            <div className="flex flex-col" style={{ gap: `${style.rowGapPx}px` }}>
              {renderColumnHeader()}
              {leftCol.map(renderRow)}
            </div>
            <div className="flex flex-col" style={{ gap: `${style.rowGapPx}px` }}>
              {renderColumnHeader()}
              {rightCol.map(renderRow)}
            </div>
          </div>
          {interactiveEdit && dragOverride?.blockId === 'table' && (
            <span className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-black/85 text-[#D7FF00] font-mono text-[14px] whitespace-nowrap">
              Jadual · {dragOverride.x}, {dragOverride.y}
            </span>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
