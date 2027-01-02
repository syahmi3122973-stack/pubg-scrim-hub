import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Pause, Play, RotateCcw } from 'lucide-react';
import UmSlider from './UmSlider';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import {
  PmgcEventBannerView,
  StatusPillView,
  Top4EndgameHudView,
} from '../../broadcast/components/ObsOverlayCanvas';
import { computeTop4SurvivalProbs } from '../../broadcast/components/overlayBroadcastMath';
import {
  DEFAULT_OVERLAY_WIDGETS,
  OVERLAY_WIDGET_KEYS,
  OVERLAY_WIDGET_META,
  SAMPLE_TOP4_TEAMS,
  TOP4_STOCK_TEMPLATES,
  WIDGET_SAMPLE_EVENTS,
  buildThemeFromSideRanking,
  flushOverlayWidgetsSync,
  mergeOverlayWidgets,
} from '../../broadcast/components/overlayWidgetsConfig';
import { GradientStudio, getGradTargetOptions } from './PmgcWidgetsEditorPanel';

const COLOR_PRESETS = [
  { label: 'Crimson', primary: '#CF1C27', bg2: '#7F1D1D' },
  { label: 'Ungu', primary: '#250B3B', bg2: '#140821' },
  { label: 'Biru Gelap', primary: '#0F172A', bg2: '#060A14' },
  { label: 'Hijau', primary: '#064E3B', bg2: '#03291F' },
  { label: 'Emas', primary: '#78350F', bg2: '#3D1A06' },
  { label: 'Hitam', primary: '#18181B', bg2: '#09090B' },
];

const SHAPE_OPTIONS = [
  { id: 'skewed', label: 'Senget (Slam)' },
  { id: 'rect', label: 'Lurus' },
  { id: 'rounded', label: 'Rounded' },
];

const SURFACE_OPTIONS = [
  { id: 'faceted', label: 'Kristal Facet' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'solid', label: 'Solid Flat' },
];

const ANIM_STYLE_OPTIONS = [
  { id: 'auto', label: 'Auto (Lalai)' },
  { id: 'morph', label: 'PMGC Morph' },
  { id: 'flare', label: 'Esports Flare' },
  { id: 'unstoppable', label: 'Chevron Wipe' },
];

function SliderItem({ label, value, min, max, step = 1, unit = '', onChange }) {
  return (
    <div
      onPointerUp={flushOverlayWidgetsSync}
      onKeyUp={flushOverlayWidgetsSync}
    >
      <UmSlider
        label={label}
        valueText={`${value}${unit}`}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function ColorSwatch({ label, value, onChange, hint = '' }) {
  const safe = /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : '#0B0D12';
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg bg-[#121216] border border-white/[0.08] px-2.5 py-1.5 cursor-pointer hover:border-white/25 transition">
      <div className="min-w-0">
        <span className="block text-[11px] text-zinc-300 truncate">{label}</span>
        {hint ? <span className="block text-[9px] font-mono uppercase text-zinc-500">{hint}</span> : null}
      </div>
      <input
        type="color"
        value={safe}
        onChange={(e) => onChange(e.target.value)}
        className="w-7 h-5 rounded bg-transparent border-0 cursor-pointer shrink-0"
      />
    </label>
  );
}

/**
 * Full Animation Studio editor for any PMGC overlay layer (`firstBlood`, `mostKillLeader`,
 * `throneOvertake`, `squadWipe`, `top4Endgame`, `statusPill`, `throneCrown`), complete with
 * timeline scrubber, phase checkpoints, shapes, patterns, gradients, colors, texts & timing.
 */
export default function PmgcAnimStudioSection({
  widgetKey,
  config,
  pinnedWidgetKey,
  onChangeOverlayWidgets,
  onTogglePinWidget,
  onTestTriggerWidget,
}) {
  const widgets = mergeOverlayWidgets(config?.overlayWidgets);
  const meta = OVERLAY_WIDGET_META[widgetKey];
  const style = widgets[widgetKey];
  const def = DEFAULT_OVERLAY_WIDGETS[widgetKey];
  const isBanner = meta?.kind === 'banner';
  const isMostKill = widgetKey === 'mostKillLeader';
  const isUnstoppable = widgetKey === 'throneCrown';
  const isTop4 = widgetKey === 'top4Endgame';
  const isStatus = widgetKey === 'statusPill';
  const isCrown = false;
  const hasOutro = isBanner;
  const isPinned = pinnedWidgetKey === widgetKey;

  const [tab, setTab] = useState('shapes');
  const [sampleTeam, setSampleTeam] = useState(WIDGET_SAMPLE_EVENTS[widgetKey]?.teamTag || 'RC');
  const [sampleIgn, setSampleIgn] = useState('MBDK | jinbei');
  const [sampleSlot, setSampleSlot] = useState(WIDGET_SAMPLE_EVENTS[widgetKey]?.slotNumber || 9);
  const [sampleKillCount, setSampleKillCount] = useState(isUnstoppable ? 10 : 5);
  const sampleTier = 'DOMINATING';
  const [sampleFlag, setSampleFlag] = useState('🇹🇷');
  const [sampleCountryCode, setSampleCountryCode] = useState('TUR');

  const effectiveAnimMode = isBanner
    ? style?.animStyle === 'flare' || style?.animStyle === 'unstoppable' || style?.animStyle === 'morph'
      ? style.animStyle
      : isMostKill
      ? 'flare'
      : isUnstoppable
      ? 'unstoppable'
      : 'morph'
    : 'morph';

  const durationMs =
    isBanner && effectiveAnimMode === 'flare'
      ? 3910
      : isBanner && effectiveAnimMode === 'unstoppable'
      ? 3900
      : isTop4
      ? Math.max(1200, (Number(style?.slamMs) || 620) + 1200)
      : Math.max(2500, Number(style?.durationMs) || 6000);
  const slamMs = Math.max(250, Number(style?.slamMs) || 620);
  const morphStartMs = Math.max(slamMs + 150, Number(style?.morphStartMs) || 2750);
  const morphDurMs = Math.max(200, Number(style?.morphDurationMs) || 750);
  const exitMs = Math.max(180, Number(style?.exitMs) || 550);

  const [scrubMs, setScrubMs] = useState(() =>
    isTop4 ? slamMs + 400 : Math.min(durationMs - 900, morphStartMs + morphDurMs + 250)
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoLoop, setAutoLoop] = useState(true);
  const [applyAllDone, setApplyAllDone] = useState(false);

  const previewHostRef = useRef(null);
  const [stageScale, setStageScale] = useState(0.45);

  useEffect(() => {
    const el = previewHostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      setStageScale((entries[0]?.contentRect?.width || 800) / 1920);
    });
    ro.observe(el);
    setStageScale((el.clientWidth || 800) / 1920);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setScrubMs(isTop4 ? slamMs + 400 : isUnstoppable ? 2450 : Math.min(durationMs - 900, morphStartMs + morphDurMs + 250));
    setIsPlaying(false);
    if (isUnstoppable) setSampleKillCount(10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgetKey]);

  useEffect(() => {
    if (!isPlaying) return undefined;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now) => {
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      let stopNow = false;
      setScrubMs((prev) => {
        const next = prev + dt;
        if (next >= durationMs) {
          if (autoLoop) return 0;
          stopNow = true;
          return isTop4 ? durationMs : Math.min(durationMs - 500, morphStartMs + morphDurMs + 200);
        }
        return next;
      });
      if (stopNow) {
        setIsPlaying(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, autoLoop, durationMs, morphStartMs, morphDurMs, isTop4]);

  const patch = (nextPatch, immediate = true) => {
    onChangeOverlayWidgets?.(
      mergeOverlayWidgets({ ...widgets, [widgetKey]: { ...style, ...nextPatch } }),
      immediate
    );
  };

  const resetLayer = () => {
    onChangeOverlayWidgets?.(
      mergeOverlayWidgets({ ...widgets, [widgetKey]: { ...def } }),
      true
    );
  };

  const syncAllFromSideRanking = () => {
    onChangeOverlayWidgets?.(buildThemeFromSideRanking(config?.standings, widgets), true);
  };

  const applyStyleToAllWidgets = () => {
    const nextMap = { ...widgets };
    const shared = {
      surfaceStyle: style.surfaceStyle || 'faceted',
      gradType: style.gradType || 'linear',
      gradAngle: style.gradAngle ?? 115,
      gradStops: Array.isArray(style.gradStops) ? style.gradStops : [],
      accentColor: style.accentColor,
      bgColor: style.bgColor,
      bgColor2: style.bgColor2,
      badgeBgColor: style.badgeBgColor || '',
      wingBgColor: style.wingBgColor || '',
      barBgColor: style.barBgColor || '',
      borderColor: style.borderColor,
      borderOpacity: style.borderOpacity,
    };
    for (const key of OVERLAY_WIDGET_KEYS) {
      if (key === widgetKey) continue;
      nextMap[key] = { ...nextMap[key], ...shared };
    }
    onChangeOverlayWidgets?.(mergeOverlayWidgets(nextMap), true);
    setApplyAllDone(true);
    window.setTimeout(() => setApplyAllDone(false), 1800);
  };

  const sampleEvent = useMemo(() => {
    const base = WIDGET_SAMPLE_EVENTS[widgetKey] || WIDGET_SAMPLE_EVENTS.firstBlood;
    return {
      ...base,
      slotNumber: Math.max(1, Number(sampleSlot) || 7),
      teamTag: (sampleTeam || 'MBDK').toUpperCase(),
      ...(isMostKill
        ? {
            killCount: Math.max(0, Number(sampleKillCount) || 0),
            playerIgn: sampleIgn,
            tierText: sampleTier,
            countryFlag: sampleFlag,
            countryCode: sampleCountryCode,
          }
        : {}),
      ...(isUnstoppable
        ? {
            eventType: 'UNSTOPPABLE',
            killCount: Math.max(0, Number(sampleKillCount) || 0),
            teamMeta: `#${Math.max(1, Number(sampleSlot) || 9)}`,
          }
        : {}),
      label:
        widgetKey === 'firstBlood'
          ? `${sampleTeam} · ${sampleIgn}`
          : widgetKey === 'mostKillLeader'
          ? `${sampleIgn} · ${sampleTeam} · ${sampleKillCount} ELIMS`
          : widgetKey === 'throneCrown'
          ? `${sampleTeam} · ${sampleKillCount} ELIMS`
          : widgetKey === 'throneOvertake'
          ? `${sampleTeam} OVERTAKES MBDK (+3 PTS)`
          : `${sampleTeam} ELIMINATED #${sampleSlot}`,
    };
  }, [widgetKey, isMostKill, isUnstoppable, sampleTeam, sampleIgn, sampleSlot, sampleKillCount, sampleTier, sampleFlag, sampleCountryCode]);

  const sampleProbs = useMemo(() => computeTop4SurvivalProbs(SAMPLE_TOP4_TEAMS), []);
  const sampleRankMap = useMemo(
    () => new Map(SAMPLE_TOP4_TEAMS.map((t, i) => [t.slotNumber, i + 1])),
    []
  );
  const sampleLeaderPct = useMemo(() => Math.max(...Array.from(sampleProbs.values()), 0), [sampleProbs]);

  const checkpoints =
    isBanner && effectiveAnimMode === 'flare'
      ? [
          { label: '1. Intro & Flare', ms: 180 },
          { label: '2. Banner Tier', ms: 750 },
          { label: '3. Wipe & 2-Panel', ms: 1480 },
          { label: '4. Hold', ms: 2500 },
          { label: '5. Invert & Exit', ms: 3260 },
        ]
      : isBanner && effectiveAnimMode === 'unstoppable'
      ? [
          { label: '1. Split Digit', ms: 210 },
          { label: '2. Banner', ms: 720 },
          { label: '3. Panel Kiri', ms: 1350 },
          { label: '4. Hold', ms: 2450 },
          { label: '5. Chevron Exit', ms: 3500 },
        ]
      : isTop4
    ? [
        { label: '1. Slam', ms: Math.round(slamMs * 0.55) },
        { label: '2. Flash & Lock', ms: Math.round(slamMs * 0.92) },
        { label: '3. Sheen', ms: Math.round(slamMs + 280) },
        { label: '4. Kekal (Tiada Outro)', ms: Math.round(durationMs) },
      ]
    : [
        { label: '1. Slam', ms: Math.round(slamMs * 0.55) },
        { label: '2. Fasa 1', ms: Math.round((slamMs + morphStartMs) * 0.5) },
        { label: '3. Morph', ms: Math.round(morphStartMs + morphDurMs * 0.5) },
        { label: '4. Fasa 2', ms: Math.min(durationMs - exitMs - 120, Math.round(morphStartMs + morphDurMs + 420)) },
        { label: '5. Keluar', ms: Math.max(0, Math.round(durationMs - exitMs * 0.42)) },
      ];

  const tabs = isCrown
    ? [{ id: 'colors', label: 'Warna & Saiz' }]
    : [
        { id: 'shapes', label: 'Bentuk & Corak' },
        { id: 'colors', label: 'Warna & Gradient' },
        { id: 'text', label: 'Teks & Data' },
        ...(isBanner || isTop4 ? [{ id: 'timing', label: 'Masa Fasa' }] : []),
        { id: 'layout', label: 'Font & Posisi' },
      ];

  const activeTab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
      {/* Left: Live 16:9 Stage Preview + Timeline */}
      <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.08]">
          <span className="text-xs font-bold text-white">{meta?.label}</span>
          <div className="flex items-center gap-1.5">
            {(isBanner || isTop4) && (
              <button
                type="button"
                onClick={() =>
                  onTestTriggerWidget?.(
                    isTop4 ? { eventType: 'TOP4_INTRO' } : sampleEvent
                  )
                }
                className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white cursor-pointer"
              >
                Test OBS
              </button>
            )}
            <button
              type="button"
              onClick={() => onTogglePinWidget?.(isPinned ? null : widgetKey)}
              className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                isPinned ? 'bg-[#D7FF00] text-zinc-950' : 'bg-white/10 hover:bg-white/20 text-zinc-200'
              }`}
            >
              {isPinned ? 'Unpin' : 'Pin OBS'}
            </button>
            <button
              type="button"
              onClick={resetLayer}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] font-bold text-zinc-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* 16:9 Preview Canvas */}
        <div
          ref={previewHostRef}
          data-um-dark="1"
          className="relative w-full aspect-video bg-[radial-gradient(circle_at_center,#1b1f27_0%,#08090c_100%)] overflow-hidden"
        >
          <div
            className="absolute inset-0 w-[1920px] h-[1080px] origin-top-left"
            style={{ transform: `scale(${stageScale})` }}
          >
            {isBanner && (
              <div className="absolute top-1/2 left-1/2 -translate-y-1/2">
                <PmgcEventBannerView
                  event={sampleEvent}
                  widgets={{ ...widgets, [widgetKey]: { ...style, x: 0, y: 0, scale: 1.35 } }}
                  previewElapsedMs={scrubMs}
                />
              </div>
            )}
            {isTop4 && (
              <div className="absolute top-1/2 left-1/2 -translate-y-1/2 w-[1260px]">
                <Top4EndgameHudView
                  teams={SAMPLE_TOP4_TEAMS}
                  rankBySlot={sampleRankMap}
                  top4Probs={sampleProbs}
                  top4LeaderPct={sampleLeaderPct}
                  widgetStyle={{ ...style, x: 0, y: 0, scale: 1.25 }}
                  previewElapsedMs={scrubMs}
                />
              </div>
            )}
            {isStatus && (
              <div className="absolute top-1/2 left-1/2 -translate-y-1/2">
                <StatusPillView
                  playersRemaining={28}
                  teamsAlive={9}
                  wsConnected
                  widgetStyle={{ ...style, x: 0, y: 0, scale: 1.8 }}
                />
              </div>
            )}
            {isCrown && (
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-4 bg-[#0B0D12]/90 border border-white/15 px-8 py-5">
                <Crown style={{ width: `${style.iconSize * 2.5}px`, height: `${style.iconSize * 2.5}px`, color: style.crownColor }} />
                <span className="text-[44px] font-bold text-white uppercase">#1 MBDK</span>
              </div>
            )}
          </div>
        </div>

        {/* Scrubber & Checkpoints (for animated banners & Top 4 HUD) */}
        {(isBanner || isTop4) && (
          <div className="p-3 border-t border-white/[0.08] space-y-2.5 bg-[#0C0C10]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && scrubMs >= durationMs - 80) setScrubMs(0);
                  setIsPlaying((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D7FF00] text-zinc-950 text-[11px] font-bold cursor-pointer shrink-0"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <label className="inline-flex items-center gap-1 text-[11px] text-zinc-400 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={autoLoop}
                  onChange={(e) => setAutoLoop(e.target.checked)}
                  className="accent-[#D7FF00]"
                />
                Loop
              </label>
              <div className="flex-1 min-w-[140px]">
                <UmSlider
                  label="Timeline"
                  valueText={`${(scrubMs / 1000).toFixed(2)}s / ${(durationMs / 1000).toFixed(1)}s`}
                  min={0}
                  max={durationMs}
                  step={20}
                  value={Math.min(durationMs, scrubMs)}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setScrubMs(Number(e.target.value));
                  }}
                />
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {checkpoints.map((cp) => (
                <button
                  key={cp.label}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setScrubMs(cp.ms);
                  }}
                  className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] text-[10px] font-semibold text-zinc-200 cursor-pointer"
                >
                  {cp.label}
                </button>
              ))}
            </div>
            {isMostKill && (
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block col-span-2 sm:col-span-2">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">IGN Pemain</span>
                  <input
                    type="text"
                    maxLength={28}
                    value={sampleIgn}
                    onChange={(e) => setSampleIgn(e.target.value)}
                    placeholder="MBDK | jinbei"
                    className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Team (RC)</span>
                  <input
                    type="text"
                    maxLength={12}
                    value={sampleTeam}
                    onChange={(e) => setSampleTeam(e.target.value.toUpperCase())}
                    placeholder="RC"
                    className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Kills</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={sampleKillCount}
                    onChange={(e) => setSampleKillCount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Bendera</span>
                  <input
                    type="text"
                    value={sampleFlag}
                    onChange={(e) => setSampleFlag(e.target.value)}
                    placeholder="🇹🇷 / URL"
                    className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Kod Negara</span>
                  <input
                    type="text"
                    maxLength={4}
                    value={sampleCountryCode}
                    onChange={(e) => setSampleCountryCode(e.target.value.toUpperCase())}
                    placeholder="TUR"
                    className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                  />
                </label>
              </div>
            )}
            {isUnstoppable && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Team Tag</span>
                  <input
                    type="text"
                    maxLength={10}
                    value={sampleTeam}
                    onChange={(e) => setSampleTeam(e.target.value.toUpperCase())}
                    placeholder="RC"
                    className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Kill Count</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={sampleKillCount}
                    onChange={(e) => setSampleKillCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-lg px-2 py-1 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Slot Meta</span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={sampleSlot}
                    onChange={(e) => setSampleSlot(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Detailed Animation & Design Controls */}
      <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
        <div className="flex items-center gap-1 flex-wrap border-b border-white/[0.08] pb-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition ${
                activeTab === t.id
                  ? 'bg-[#D7FF00] text-zinc-950'
                  : 'bg-[#121216] text-zinc-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'shapes' && !isCrown && (
          <div className="space-y-3">
            {isTop4 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Stock Template Top 4</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {TOP4_STOCK_TEMPLATES.map((tpl) => {
                    const active = (style.layoutPreset || 'preset1') === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => patch(tpl.patch, true)}
                        className={`min-h-[44px] px-2 py-1.5 rounded-md border text-left cursor-pointer transition ${
                          active
                            ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                            : 'bg-[#121216] border-white/[0.08] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <span className="block text-[11px] font-bold leading-tight">{tpl.label}</span>
                        <span className={`block text-[9px] ${active ? 'text-zinc-800' : 'text-zinc-500'}`}>{tpl.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {isBanner && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Pilihan Gaya Animasi</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {ANIM_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        patch({ animStyle: opt.id }, true);
                        setScrubMs(0);
                        setIsPlaying(true);
                      }}
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-bold cursor-pointer ${
                        (style.animStyle || 'auto') === opt.id
                          ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                          : 'bg-[#121216] border-white/[0.08] text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isTop4 && (
              <button
                type="button"
                role="switch"
                aria-checked={style.showFlag === true}
                onClick={() => patch({ showFlag: style.showFlag !== true }, true)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer transition ${
                  style.showFlag === true
                    ? 'bg-[#D7FF00]/15 border-[#D7FF00]/55 text-[#D7FF00]'
                    : 'bg-[#121216] border-white/[0.08] text-zinc-400 hover:border-white/25'
                }`}
              >
                <span>Bendera Team (ON / OFF)</span>
                <span className="font-mono text-[10px]">{style.showFlag === true ? 'ON' : 'OFF'}</span>
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={style.showLogo !== false}
              onClick={() => patch({ showLogo: style.showLogo === false }, true)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer transition ${
                style.showLogo !== false
                  ? 'bg-[#D7FF00]/15 border-[#D7FF00]/55 text-[#D7FF00]'
                  : 'bg-[#121216] border-white/[0.08] text-zinc-400 hover:border-white/25'
              }`}
            >
              <span>Logo Team (ON / OFF)</span>
              <span className="font-mono text-[10px]">
                {style.showLogo !== false ? 'ON' : 'OFF'}
              </span>
            </button>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-300">Bentuk Banner</span>
              <div className="grid grid-cols-3 gap-1.5">
                {SHAPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patch({ bannerShape: opt.id }, true)}
                    className={`py-1.5 rounded-md border text-[11px] font-bold cursor-pointer ${
                      style.bannerShape === opt.id
                        ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                        : 'bg-[#121216] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {style.bannerShape === 'skewed' && (
              <SliderItem
                label="Sudut Senget (Skew)"
                value={style.bannerSkewPx ?? 18}
                min={0}
                max={32}
                unit="px"
                onChange={(val) => patch({ bannerSkewPx: val }, false)}
              />
            )}

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-300">Jenis Corak Permukaan</span>
              <div className="grid grid-cols-3 gap-1.5">
                {SURFACE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patch({ surfaceStyle: opt.id }, true)}
                    className={`py-1.5 rounded-md border text-[11px] font-bold cursor-pointer ${
                      style.surfaceStyle === opt.id
                        ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                        : 'bg-[#121216] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <SliderItem
                label="Radius Bucu"
                value={style.borderRadius}
                min={0}
                max={20}
                unit="px"
                onChange={(val) => patch({ borderRadius: val }, false)}
              />
              <SliderItem
                label="Tebal Garis"
                value={style.borderWidth}
                min={0}
                max={6}
                unit="px"
                onChange={(val) => patch({ borderWidth: val }, false)}
              />
            </div>

            <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-300">Elemen &amp; Kesan</span>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                {[
                  { key: 'showLogo', label: 'Logo & Badge' },
                  { key: 'showShutterBars', label: 'Shutter Bars' },
                  { key: 'showSlamFlash', label: 'Flash Impact' },
                  { key: 'showSheen', label: 'Diagonal Sheen' },
                  ...(isBanner ? [{ key: 'showWing', label: 'Sayap Kanan' }, { key: 'showTeamBar', label: 'Bar Nama Team' }] : []),
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2 rounded bg-[#121216] border border-white/[0.06] px-2.5 py-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={style[item.key] !== false}
                      onChange={(e) => patch({ [item.key]: e.target.checked }, true)}
                      className="accent-[#D7FF00]"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'colors' && (
          <div className="space-y-3">
            {isCrown ? (
              <>
                <ColorSwatch label="Warna Mahkota" value={style.crownColor} onChange={(v) => patch({ crownColor: v }, false)} />
                <SliderItem label="Saiz Ikon" value={style.iconSize} min={10} max={48} unit="px" onChange={(v) => patch({ iconSize: v }, false)} />
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-300 font-medium">Preset Pantas</span>
                  <button
                    type="button"
                    onClick={syncAllFromSideRanking}
                    className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-zinc-200 cursor-pointer"
                  >
                    Ikut Side Ranking
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {COLOR_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => patch({ accentColor: p.primary, bgColor2: p.bg2, badgeBgColor: '', wingBgColor: '' }, true)}
                      className="flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#121216] border border-white/[0.08] hover:border-white/30 text-[10px] font-bold text-zinc-200 cursor-pointer"
                    >
                      <span className="w-3.5 h-3.5 rounded-sm shrink-0" style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.bg2})` }} />
                      <span className="truncate">{p.label}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(() => {
                    const isFlareOrUnstop = isBanner && (effectiveAnimMode === 'flare' || effectiveAnimMode === 'unstoppable');
                    const effectiveBarColor =
                      isFlareOrUnstop && (!style.barBgColor || style.barBgColor.toUpperCase() === '#090B10')
                        ? '#FF6B00'
                        : style.barBgColor || '#090B10';
                    const effectiveAccentColor =
                      isFlareOrUnstop && (!style.accentColor || style.accentColor.toUpperCase() === '#250B3B')
                        ? '#E61919'
                        : style.accentColor || '#E61919';
                    return (
                      <>
                        <ColorSwatch
                          label="Warna Utama / Flare"
                          hint={effectiveAccentColor}
                          value={effectiveAccentColor}
                          onChange={(v) => patch({ accentColor: v, badgeBgColor: '', ...(isUnstoppable ? { crownColor: v } : {}) }, false)}
                        />
                        <ColorSwatch
                          label="Gradient Akhir"
                          hint={style.bgColor2}
                          value={style.bgColor2}
                          onChange={(v) => patch({ bgColor2: v }, false)}
                        />
                        <ColorSwatch
                          label="Latar Kad Gelap"
                          hint={style.bgColor}
                          value={style.bgColor}
                          onChange={(v) => patch({ bgColor: v }, false)}
                        />
                        {isTop4 && (
                          <ColorSwatch
                            label="Header Kad"
                            hint={style.headerBgColor || '#090B10'}
                            value={style.headerBgColor || '#090B10'}
                            onChange={(v) => patch({ headerBgColor: v }, false)}
                          />
                        )}
                        <ColorSwatch
                          label={isUnstoppable ? 'Panel Logo' : 'Sayap Kanan'}
                          hint={style.wingBgColor || effectiveAccentColor}
                          value={style.wingBgColor || effectiveAccentColor}
                          onChange={(v) => patch({ wingBgColor: v }, false)}
                        />
                        <ColorSwatch
                          label={isFlareOrUnstop ? 'Wipe / Shard / Bar' : 'Bar Bawah'}
                          hint={effectiveBarColor}
                          value={effectiveBarColor}
                          onChange={(v) => patch({ barBgColor: v }, false)}
                        />
                        <ColorSwatch
                          label="Garis Border"
                          hint={style.borderColor}
                          value={style.borderColor}
                          onChange={(v) => patch({ borderColor: v }, false)}
                        />
                        <ColorSwatch
                          label="Teks Utama"
                          hint={style.textColor}
                          value={style.textColor}
                          onChange={(v) => patch({ textColor: v }, false)}
                        />
                        <ColorSwatch
                          label="Teks Label"
                          hint={style.badgeTextColor || '#FFFFFF'}
                          value={style.badgeTextColor || '#FFFFFF'}
                          onChange={(v) => patch({ badgeTextColor: v }, false)}
                        />
                        {isFlareOrUnstop && (
                          <button
                            type="button"
                            onClick={() => patch({ barBgColor: effectiveAccentColor }, true)}
                            className="col-span-2 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-bold text-zinc-200 cursor-pointer transition"
                          >
                            Sama Warna Wipe / Shard dengan Warna Utama ({effectiveAccentColor.toUpperCase()})
                          </button>
                        )}
                      </>
                    );
                  })()}
                  {isTop4 && (
                    <>
                      <ColorSwatch label="Bar Leader" value={style.leaderBarColor} onChange={(v) => patch({ leaderBarColor: v }, false)} />
                      <ColorSwatch label="Tag Last Man" value={style.lastManColor} onChange={(v) => patch({ lastManColor: v }, false)} />
                    </>
                  )}
                </div>
                <GradientStudio
                  style={style}
                  patchWidget={patch}
                  targetOptions={getGradTargetOptions(widgetKey)}
                  defaultTarget={def?.gradTarget || (isTop4 ? 'left' : isUnstoppable ? 'wing' : 'body')}
                  onApplyAll={applyStyleToAllWidgets}
                  applyAllDone={applyAllDone}
                />
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <SliderItem
                    label="Transparency Bg"
                    value={Math.round(style.bgOpacity * 100)}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => patch({ bgOpacity: Number((v / 100).toFixed(2)) }, false)}
                  />
                  <SliderItem
                    label="Opacity Garis"
                    value={Math.round(style.borderOpacity * 100)}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => patch({ borderOpacity: Number((v / 100).toFixed(2)) }, false)}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === 'text' && !isCrown && (
          <div className="space-y-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Teks Fasa 1 (Slam)</span>
              <input
                type="text"
                maxLength={32}
                value={style.stage1Text || ''}
                onChange={(e) => patch({ stage1Text: e.target.value }, true)}
                className="w-full bg-[#121216] border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
              />
            </label>
            {isTop4 && (
              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Label WWCD (kosong = WWCD)</span>
                <input
                  type="text"
                  maxLength={16}
                  placeholder="WWCD"
                  value={style.stage2Text || ''}
                  onChange={(e) => patch({ stage2Text: e.target.value }, true)}
                  className="w-full bg-[#121216] border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
                />
              </label>
            )}
            {isBanner && (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Teks Fasa 2 (kosong = auto IGN / Elim / Pts)</span>
                  <input
                    type="text"
                    maxLength={36}
                    placeholder="Auto dari live data..."
                    value={style.stage2Text || ''}
                    onChange={(e) => patch({ stage2Text: e.target.value }, true)}
                    className="w-full bg-[#121216] border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Teks Bar Bawah (kosong = auto nama team)</span>
                  <input
                    type="text"
                    maxLength={36}
                    placeholder="Auto nama team..."
                    value={style.barSubText || ''}
                    onChange={(e) => patch({ barSubText: e.target.value }, true)}
                    className="w-full bg-[#121216] border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
                  />
                </label>
              </>
            )}
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">{isTop4 ? 'Teks Kanan Header' : 'Teks Sayap Kanan'}</span>
              <input
                type="text"
                maxLength={16}
                value={style.wingBottomText || ''}
                onChange={(e) => patch({ wingBottomText: e.target.value }, true)}
                className="w-full bg-[#121216] border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]"
              />
            </label>
            {isBanner && (
              <div className="pt-2 border-t border-white/[0.06] grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-500">Uji Team</span>
                  <input
                    type="text"
                    value={sampleTeam}
                    onChange={(e) => setSampleTeam(e.target.value)}
                    className="w-full bg-[#121216] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-500">Uji IGN</span>
                  <input
                    type="text"
                    value={sampleIgn}
                    onChange={(e) => setSampleIgn(e.target.value)}
                    className="w-full bg-[#121216] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-500">Uji Slot #</span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={sampleSlot}
                    onChange={(e) => setSampleSlot(Number(e.target.value) || 7)}
                    className="w-full bg-[#121216] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-white"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {activeTab === 'timing' && (isBanner || isTop4) && (
          <div className="space-y-2.5">
            {isBanner && (effectiveAnimMode === 'flare' || effectiveAnimMode === 'unstoppable') && (
              <p className="text-[11px] text-zinc-400 rounded-md bg-[#121216] border border-white/[0.08] px-2.5 py-2">
                Timeline 5-fasa terkunci ({effectiveAnimMode === 'flare' ? '3.91s' : '3.90s'}) — slider fasa tersuai di bawah hanya memberi kesan pada gaya <strong>PMGC Morph</strong>.
              </p>
            )}
            <SliderItem label="Kelajuan Masuk (Slam)" value={style.slamMs} min={250} max={1500} step={20} unit="ms" onChange={(v) => patch({ slamMs: v }, false)} />
            {hasOutro && (
              <>
                <SliderItem label="Tempoh Penuh Animasi" value={style.durationMs} min={2500} max={12000} step={100} unit="ms" onChange={(v) => patch({ durationMs: v }, false)} />
                <SliderItem label="Masa Mula Morph (Fasa 2)" value={style.morphStartMs} min={800} max={9500} step={50} unit="ms" onChange={(v) => patch({ morphStartMs: v }, false)} />
                <SliderItem label="Tempoh Morph" value={style.morphDurationMs} min={200} max={2500} step={25} unit="ms" onChange={(v) => patch({ morphDurationMs: v }, false)} />
                <SliderItem label="Kelajuan Keluar (Fasa 3)" value={style.exitMs} min={180} max={1500} step={20} unit="ms" onChange={(v) => patch({ exitMs: v }, false)} />
              </>
            )}
            {isTop4 && (
              <p className="text-[11px] text-zinc-400">
                HUD Top 4 hanya guna animasi masuk (Slam + Flash + Sheen) tanpa outro supaya kekal di skrin.
              </p>
            )}
          </div>
        )}

        {activeTab === 'layout' && !isCrown && (
          <div className="space-y-3">
            {/* 1. Teks Utama / Tajuk / IGN */}
            <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-white">Teks Utama (IGN / Tajuk)</span>
                <div className="flex gap-1">
                  {['italic', 'normal'].map((fw) => (
                    <button
                      key={fw}
                      type="button"
                      onClick={() => patch({ fontWeightStyle: fw }, true)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                        style.fontWeightStyle === fw
                          ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                          : 'bg-[#0A0A0C] border-white/[0.08] text-zinc-300'
                      }`}
                    >
                      {fw === 'italic' ? 'Italic' : 'Normal'}
                    </button>
                  ))}
                </div>
              </div>
              <select
                aria-label="Font teks utama"
                value={isTop4 || isStatus ? style.displayFont : style.fontFamily}
                onChange={(e) => patch(isTop4 || isStatus ? { displayFont: e.target.value } : { fontFamily: e.target.value }, true)}
                className="w-full bg-[#0A0A0C] border border-white/[0.10] rounded-md px-2 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
              >
                {OVERLAY_FONT_PRESETS.map((f) => (
                  <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                    {f.label}
                  </option>
                ))}
              </select>
              <SliderItem label="Saiz Teks Utama" value={style.fontSize} min={12} max={48} unit="px" onChange={(v) => patch({ fontSize: v }, false)} />
            </div>

            {/* 2. Angka / Nombor (Kills / #Rank / %) */}
            <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2">
              <span className="block text-[11px] font-bold text-white">Angka / Nombor (Kills / #Rank / %)</span>
              <select
                aria-label="Font angka"
                value={style.numberFont || 'default'}
                onChange={(e) => patch({ numberFont: e.target.value }, true)}
                className="w-full bg-[#0A0A0C] border border-white/[0.10] rounded-md px-2 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
              >
                {OVERLAY_FONT_PRESETS.map((f) => (
                  <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                    {f.label}
                  </option>
                ))}
              </select>
              <SliderItem
                label="Saiz Angka (0 = Auto)"
                value={style.numberFontSize || 0}
                min={0}
                max={96}
                step={2}
                unit={style.numberFontSize > 0 ? 'px' : ''}
                onChange={(v) => patch({ numberFontSize: v }, false)}
              />
            </div>

            {/* 3. Sub-Teks / Label Kecil (ELIMS / Tier / Bar Team) */}
            <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2">
              <span className="block text-[11px] font-bold text-white">Sub-Teks / Label (ELIMS / Tier / Team)</span>
              <select
                aria-label="Font sub-teks"
                value={style.subFontFamily || 'default'}
                onChange={(e) => patch({ subFontFamily: e.target.value }, true)}
                className="w-full bg-[#0A0A0C] border border-white/[0.10] rounded-md px-2 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
              >
                {OVERLAY_FONT_PRESETS.map((f) => (
                  <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                    {f.label}
                  </option>
                ))}
              </select>
              <SliderItem
                label="Saiz Sub-Teks (0 = Auto)"
                value={style.subFontSize || 0}
                min={0}
                max={32}
                step={1}
                unit={style.subFontSize > 0 ? 'px' : ''}
                onChange={(v) => patch({ subFontSize: v }, false)}
              />
            </div>

            {isTop4 && (
              <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2">
                <span className="block text-[11px] font-bold text-white">Saiz Logo / Flag / Helmet</span>
                <SliderItem
                  label="Saiz Logo"
                  value={Number(style.logoSize) > 0 ? Number(style.logoSize) : 28}
                  min={16}
                  max={48}
                  unit="px"
                  onChange={(v) => patch({ logoSize: v }, false)}
                />
                <SliderItem
                  label="Saiz Flag"
                  value={Number(style.flagSize) > 0 ? Number(style.flagSize) : 26}
                  min={14}
                  max={48}
                  unit="px"
                  onChange={(v) => patch({ flagSize: v }, false)}
                />
                <SliderItem
                  label="Saiz Helmet"
                  value={Number(style.helmetSize) > 0 ? Number(style.helmetSize) : 20}
                  min={12}
                  max={36}
                  unit="px"
                  onChange={(v) => patch({ helmetSize: v }, false)}
                />
              </div>
            )}

            {/* 4. Skala & Posisi */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <SliderItem label="Skala" value={Math.round(style.scale * 100)} min={50} max={180} step={5} unit="%" onChange={(v) => patch({ scale: Number((v / 100).toFixed(2)) }, false)} />
              <SliderItem label="Opacity" value={Math.round((style.bgOpacity ?? 0.9) * 100)} min={0} max={100} step={5} unit="%" onChange={(v) => patch({ bgOpacity: Number((v / 100).toFixed(2)) }, false)} />
              <SliderItem label="Posisi X" value={style.x} min={-1920} max={1920} step={5} unit="px" onChange={(v) => patch({ x: v }, false)} />
              <SliderItem label="Posisi Y" value={style.y} min={-1080} max={1080} step={5} unit="px" onChange={(v) => patch({ y: v }, false)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
