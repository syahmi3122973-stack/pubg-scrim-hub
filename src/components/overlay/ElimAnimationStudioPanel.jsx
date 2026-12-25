import React, { useEffect, useMemo, useState } from 'react';
import {
  AlignCenter,
  Clock,
  Eye,
  Film,
  Grid3X3,
  Move,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Shapes,
  Sparkles,
  Type,
} from 'lucide-react';
import OverlayStage from './OverlayStage';
import PmgcAnimStudioSection from './PmgcAnimStudioSection';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import { ELIM_ANIM_PRESETS, normalizeSceneSource } from './presets';

const ELIM_QUICK_THEMES = [
  { label: 'PMGC Crimson', primary: '#CF1C27', badgeBg: '#18090D' },
  { label: 'Cyber Cyan', primary: '#0891B2', badgeBg: '#061A24' },
  { label: 'Gold Champion', primary: '#D97706', badgeBg: '#171107' },
  { label: 'Neon Lime', primary: '#65A30D', badgeBg: '#0E1706' },
  { label: 'Royal Purple', primary: '#7C3AED', badgeBg: '#140B24' },
  { label: 'Stealth Dark', primary: '#27272A', badgeBg: '#09090B' },
];

const BADGE_SHAPE_OPTIONS = [
  { id: 'rect', label: 'Simple Rectangle' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Bulat' },
  { id: 'hex', label: 'Polygon' },
  { id: 'none', label: 'Tiada Kotak' },
];

const BANNER_SHAPE_OPTIONS = [
  { id: 'skewed', label: 'Senget (Slam)' },
  { id: 'rect', label: 'Rectangle Lurus' },
  { id: 'rounded', label: 'Rounded' },
];

const SURFACE_STYLE_OPTIONS = [
  { id: 'faceted', label: 'Kristal Facet' },
  { id: 'gradient', label: 'Gradient Bersih' },
  { id: 'solid', label: 'Solid Flat' },
];

const ELIM_COLOR_FIELDS = [
  { key: 'primaryColor', label: 'Banner Utama', def: '#CF1C27', required: true },
  { key: 'primaryColor2', label: 'Gradient Akhir', def: '#7F1D1D', required: false },
  { key: 'wingColor', label: 'Sayap Rank (#7)', def: '#5B1118', required: false },
  { key: 'teamBarBgColor', label: 'Bar Nama Team', def: '#1A070B', required: false },
  { key: 'badgeBgColor', label: 'Kotak Logo (DIY)', def: '#18090D', required: true },
  { key: 'mainTextColor', label: 'Teks Utama', def: '#FFFFFF', required: true },
  { key: 'rankTextColor', label: 'Teks #Rank', def: '#FFFFFF', required: true },
  { key: 'teamBarTextColor', label: 'Teks Bar Team', def: '#FFFFFF', required: true },
  { key: 'badgeTextColor', label: 'Teks Kotak (DIY)', def: '#FFFFFF', required: true },
];

const ELIM_TIMING_FIELDS = [
  { key: 'durationMs', label: 'Tempoh Penuh Animasi', min: 2500, max: 12000, step: 100, def: 6000 },
  { key: 'slamMs', label: 'Kelajuan Masuk (Slam)', min: 250, max: 1500, step: 20, def: 620 },
  { key: 'morphStartMs', label: 'Masa Mula Tukar ke Kills', min: 800, max: 9500, step: 50, def: 2750 },
  { key: 'morphDurationMs', label: 'Kelajuan Transisi Kills', min: 200, max: 2500, step: 25, def: 750 },
  { key: 'exitMs', label: 'Kelajuan Keluar', min: 180, max: 1500, step: 20, def: 550 },
];

/**
 * Dedicated Active Studio page for customizing every shape, color, timing, typography,
 * and stage placement detail of the Eliminated notification animation.
 */
export default function ElimAnimationStudioPanel({
  config,
  backdrop,
  customBackdropUrl = null,
  onSetBackdrop,
  onUpdateSceneSource,
  onSwitchToStage,
  onTriggerRealNotice,
  pinnedWidgetKey = null,
  onChangeOverlayWidgets = null,
  onTogglePinWidget = null,
  onTestTriggerWidget = null,
}) {
  const scenes = useMemo(
    () => (Array.isArray(config?.scenes) ? config.scenes : []),
    [config?.scenes]
  );
  const elimScenes = useMemo(
    () => scenes.filter((sc) => (sc.sources || []).some((s) => s?.type === 'elim-notification')),
    [scenes]
  );

  const [targetSceneId, setTargetSceneId] = useState(() => {
    const activeSc = scenes.find((sc) => sc.id === config?.activeSceneId);
    if (activeSc && (activeSc.sources || []).some((s) => s?.type === 'elim-notification')) {
      return activeSc.id;
    }
    const ingameSc = scenes.find(
      (sc) => sc.id === 'in-game-standings' || sc.kind === 'in-game-standings'
    );
    return elimScenes[0]?.id || ingameSc?.id || activeSc?.id || scenes[0]?.id || 'in-game-standings';
  });

  const targetScene =
    scenes.find((sc) => sc.id === targetSceneId) || elimScenes[0] || scenes[0] || null;
  const existingElimSource =
    (targetScene?.sources || []).find((s) => s?.type === 'elim-notification') || null;
  const elimSource = useMemo(
    () =>
      existingElimSource ||
      normalizeSceneSource({
        id: 'src-elim-notification',
        type: 'elim-notification',
        name: 'Notifikasi Eliminated',
        visible: true,
      }),
    [existingElimSource]
  );
  const stageConfig = useMemo(() => {
    if (existingElimSource || !targetScene) return config;
    return {
      ...config,
      scenes: scenes.map((sc) =>
        sc.id === targetScene.id
          ? { ...sc, sources: [elimSource, ...(sc.sources || [])] }
          : sc
      ),
    };
  }, [config, existingElimSource, targetScene, scenes, elimSource]);

  const [inspectorTab, setInspectorTab] = useState('shapes');
  const [selectedAnimLayer, setSelectedAnimLayer] = useState('elim');
  const [sampleTeam, setSampleTeam] = useState('DIY REVENANT');
  const [sampleKills, setSampleKills] = useState(5);
  const [sampleRank, setSampleRank] = useState(7);
  const [sampleTier, setSampleTier] = useState('DOMINATING');
  const [sampleFlag, setSampleFlag] = useState('🇹🇷');
  const [sampleCountryCode, setSampleCountryCode] = useState('TUR');
  const [useSampleLogo, setUseSampleLogo] = useState(false);

  const isFlarePreset = (elimSource?.animPreset || 'pmgc-crimson') === 'crimson-flare-5phase';
  const durationMs = isFlarePreset ? 3910 : Math.max(2500, Number(elimSource?.durationMs) || 6000);
  const slamMs = Math.max(250, Number(elimSource?.slamMs) || 620);
  const morphStartMs = Math.max(slamMs + 150, Number(elimSource?.morphStartMs) || 2750);
  const morphDurMs = Math.max(200, Number(elimSource?.morphDurationMs) || 750);
  const exitMs = Math.max(180, Number(elimSource?.exitMs) || 550);

  const [scrubMs, setScrubMs] = useState(() => Math.min(2500, durationMs - 700));
  const [isPlayingLoop, setIsPlayingLoop] = useState(false);
  const [autoLoop, setAutoLoop] = useState(true);

  useEffect(() => {
    if (!isPlayingLoop) return undefined;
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
          return Math.min(durationMs - 400, morphStartMs + morphDurMs + 200);
        }
        return next;
      });
      if (stopNow) {
        setIsPlayingLoop(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlayingLoop, autoLoop, durationMs, morphStartMs, morphDurMs]);

  const sampleLogoUrl = useMemo(() => {
    if (!useSampleLogo) return '';
    const found = (config?.standings?.rows || []).find((r) => Boolean(r?.logoUrl));
    return found?.logoUrl || '';
  }, [useSampleLogo, config?.standings?.rows]);

  const previewOverride = useMemo(
    () => ({
      elapsedMs: Math.max(0, Math.min(durationMs, scrubMs)),
      notice: {
        id: 'anim-studio-sample',
        teamName: sampleTeam || 'DIY REVENANT',
        kills: Math.max(0, Number(sampleKills) || 0),
        rank: Math.max(1, Number(sampleRank) || 7),
        logoUrl: sampleLogoUrl,
        ...(isFlarePreset
          ? {
              tierText: sampleTier,
              countryFlag: sampleFlag,
              countryCode: sampleCountryCode,
            }
          : {}),
      },
    }),
    [
      durationMs,
      scrubMs,
      sampleTeam,
      sampleKills,
      sampleRank,
      sampleLogoUrl,
      isFlarePreset,
      sampleTier,
      sampleFlag,
      sampleCountryCode,
    ]
  );

  const patchElim = (patch, opts = { immediateRemote: true }) => {
    if (!targetScene) return;
    if (!existingElimSource) {
      const nextSrc = normalizeSceneSource({ ...elimSource, ...patch });
      onUpdateSceneSource?.(targetScene.id, nextSrc.id, nextSrc, opts);
      return;
    }
    onUpdateSceneSource?.(targetScene.id, elimSource.id, patch, opts);
  };

  const resetAllElimToDefault = () => {
    if (!targetScene) return;
    const fresh = normalizeSceneSource({
      id: elimSource.id,
      type: 'elim-notification',
      name: elimSource.name || 'Notifikasi Eliminated',
      visible: elimSource.visible !== false,
    });
    onUpdateSceneSource?.(targetScene.id, elimSource.id, fresh, { immediateRemote: true });
  };

  const phaseCheckpoints = isFlarePreset
    ? [
        { label: '1. Intro & Flare', ms: 180 },
        { label: '2. Banner Tier', ms: 750 },
        { label: '3. Wipe & 2-Panel', ms: 1480 },
        { label: '4. Hold', ms: 2500 },
        { label: '5. Invert & Exit', ms: 3260 },
      ]
    : [
        { label: '1. Slam', ms: Math.round(slamMs * 0.55) },
        { label: '2. Eliminated', ms: Math.round((slamMs + morphStartMs) * 0.5) },
        { label: '3. Morph', ms: Math.round(morphStartMs + morphDurMs * 0.5) },
        { label: '4. Kills & Rank', ms: Math.min(durationMs - exitMs - 150, Math.round(morphStartMs + morphDurMs + 450)) },
        { label: '5. Keluar', ms: Math.max(0, Math.round(durationMs - exitMs * 0.45)) },
      ];

  if (!targetScene) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="rounded-2xl bg-[#0A0A0D] border border-white/[0.08] p-6 text-center space-y-3">
          <Film className="w-8 h-8 text-zinc-500 mx-auto" />
          <div className="text-sm font-bold text-white">Tiada Scene Ditemui</div>
          <button
            type="button"
            onClick={onSwitchToStage}
            className="min-h-[38px] px-4 rounded-lg bg-[#D7FF00] text-zinc-950 text-xs font-bold cursor-pointer"
          >
            Buka OBS Studio &amp; Stage
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 overflow-y-auto flex-1">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Top Studio Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                Animation Studio · Notifikasi Eliminated
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-[10px] font-mono font-bold text-rose-300 uppercase">
                Live Sync OBS
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Ubah bentuk kotak badge, warna setiap elemen, kelajuan fasa animasi, font &amp; posisi terus ke stage OBS.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {scenes.length > 1 && (
              <select
                aria-label="Pilih scene animasi"
                value={targetScene.id}
                onChange={(e) => setTargetSceneId(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-[#141418] border border-white/[0.10] text-xs font-semibold text-white cursor-pointer"
              >
                {scenes.map((sc) => (
                  <option key={sc.id} value={sc.id} className="bg-zinc-950">
                    Scene: {sc.name}
                  </option>
                ))}
              </select>
            )}
            {!existingElimSource && (
              <button
                type="button"
                onClick={() => patchElim({}, { immediateRemote: true })}
                className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold cursor-pointer"
              >
                + Pasang ke Scene Ini
              </button>
            )}
            <button
              type="button"
              onClick={resetAllElimToDefault}
              className="h-8 px-3 rounded-lg bg-[#141418] hover:bg-rose-950/60 border border-white/[0.10] text-xs font-semibold text-zinc-300 hover:text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Semua</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToStage}
              className="h-8 px-3 rounded-lg bg-[#141418] hover:bg-[#1C1C22] border border-white/[0.10] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Buka Stage Penuh →</span>
            </button>
          </div>
        </div>

        {/* Layer Switcher: Notifikasi Eliminated + all PMGC layers */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'elim', label: 'Notifikasi Eliminated' },
            { id: 'firstBlood', label: 'First Blood' },
            { id: 'mostKillLeader', label: 'Most Kill Leader' },
            { id: 'throneOvertake', label: 'Throne Overtake' },
            { id: 'top4Endgame', label: 'HUD Top 4 %' },
            { id: 'statusPill', label: 'Status Bar' },
            { id: 'throneCrown', label: 'Mahkota Throne' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedAnimLayer(item.id)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                selectedAnimLayer === item.id
                  ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                  : 'bg-[#0A0A0D] border-white/[0.08] text-zinc-300 hover:border-white/25 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {selectedAnimLayer !== 'elim' ? (
          <PmgcAnimStudioSection
            widgetKey={selectedAnimLayer}
            config={config}
            pinnedWidgetKey={pinnedWidgetKey}
            onChangeOverlayWidgets={onChangeOverlayWidgets}
            onTogglePinWidget={onTogglePinWidget}
            onTestTriggerWidget={onTestTriggerWidget}
          />
        ) : (
        /* Main Workspace: Live Stage + Scrubber (Left) & 4-Tab Inspector (Right) */
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_440px] gap-4 items-start">
          {/* Left: Live 16:9 Stage Preview + Timeline Controls + Sample Data */}
          <div className="space-y-3 min-w-0">
            <section className="bg-[#0B0B0E] rounded-2xl border border-white/[0.08] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: 'erangel', label: 'PUBG Sim', Icon: Eye },
                    { id: 'alpha', label: 'Alpha Grid', Icon: Grid3X3 },
                  ].map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onSetBackdrop?.(b.id)}
                      className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                        backdrop === b.id
                          ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                          : 'bg-[#141418] border border-white/[0.08] text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <b.Icon className="w-3.5 h-3.5" />
                      <span>{b.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setScrubMs(0);
                      setIsPlayingLoop(true);
                    }}
                    className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Play Dari Awal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlayingLoop((p) => !p)}
                    className="h-8 px-3 rounded-lg bg-[#141418] hover:bg-[#1E1E24] border border-white/[0.10] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isPlayingLoop ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlayingLoop ? 'Jeda' : 'Sambung'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerRealNotice?.(previewOverride.notice)}
                    className="h-8 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Hantar notifikasi ujian ke semua skrin OBS live"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Uji Ke OBS</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-black">
                <OverlayStage
                  config={stageConfig}
                  backdrop={backdrop === 'alpha' ? 'alpha' : 'erangel'}
                  customBackdropUrl={customBackdropUrl}
                  showSafeZones={false}
                  loopPaused={false}
                  stingerRunKey={0}
                  layer="all"
                  activeSceneId={targetScene.id}
                  selectedLayerKey={elimSource.id}
                  elimPreviewOverride={previewOverride}
                  onUpdateSource={(srcId, patch, opts) =>
                    onUpdateSceneSource?.(targetScene.id, srcId, patch, opts)
                  }
                />
              </div>

              {/* Interactive Timeline Scrubber & Phase Checkpoints */}
              <div className="rounded-xl bg-[#121217] border border-white/[0.07] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-zinc-300">
                    Timeline Animasi:{' '}
                    <span className="font-mono text-[#D7FF00] tabular-nums">
                      {Math.round(scrubMs)}ms / {durationMs}ms
                    </span>
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoLoop}
                      onChange={(e) => setAutoLoop(e.target.checked)}
                      className="accent-[#D7FF00]"
                    />
                    <span>Ulang Automatik (Loop)</span>
                  </label>
                </div>

                <input
                  type="range"
                  aria-label="Timeline scrubber animasi eliminated"
                  min={0}
                  max={durationMs}
                  step={20}
                  value={Math.min(durationMs, scrubMs)}
                  onChange={(e) => {
                    setIsPlayingLoop(false);
                    setScrubMs(Number(e.target.value));
                  }}
                  className="w-full accent-[#D7FF00] cursor-pointer"
                />

                <div className="flex items-center gap-1.5 flex-wrap">
                  {phaseCheckpoints.map((cp) => (
                    <button
                      key={cp.label}
                      type="button"
                      onClick={() => {
                        setIsPlayingLoop(false);
                        setScrubMs(cp.ms);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#191920] hover:bg-[#23232D] border border-white/[0.07] text-[10px] font-mono font-bold text-zinc-300 hover:text-[#D7FF00] transition cursor-pointer"
                    >
                      {cp.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sample Team Tester */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <label className="col-span-2 sm:col-span-1 bg-[#121217] border border-white/[0.07] rounded-xl px-2.5 py-1.5 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Nama Team Ujian</span>
                  <input
                    type="text"
                    maxLength={24}
                    value={sampleTeam}
                    onChange={(e) => setSampleTeam(e.target.value.toUpperCase())}
                    className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-xl px-2.5 py-1.5 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">#Rank</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={sampleRank}
                    onChange={(e) => setSampleRank(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                  />
                </label>
                <label className="bg-[#121217] border border-white/[0.07] rounded-xl px-2.5 py-1.5 block">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">Kills</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={sampleKills}
                    onChange={(e) => setSampleKills(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setUseSampleLogo((v) => !v)}
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                    useSampleLogo
                      ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                      : 'bg-[#121217] border-white/[0.07] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  {useSampleLogo ? 'Logo Team: ON' : 'Badge Kotak: ON'}
                </button>
              </div>

              {isFlarePreset && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="bg-[#121217] border border-white/[0.07] rounded-xl px-2.5 py-1.5 block">
                    <span className="block text-[9px] font-bold uppercase text-zinc-400">Tier Text</span>
                    <input
                      type="text"
                      maxLength={24}
                      value={sampleTier}
                      onChange={(e) => {
                        const v = e.target.value.toUpperCase();
                        setSampleTier(v);
                        patchElim({ flareTierText: v }, { immediateRemote: false });
                      }}
                      placeholder="DOMINATING"
                      className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                    />
                  </label>
                  <label className="bg-[#121217] border border-white/[0.07] rounded-xl px-2.5 py-1.5 block">
                    <span className="block text-[9px] font-bold uppercase text-zinc-400">Bendera (Emoji/URL)</span>
                    <input
                      type="text"
                      value={sampleFlag}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSampleFlag(v);
                        patchElim({ flareCountryFlag: v }, { immediateRemote: false });
                      }}
                      placeholder="🇹🇷"
                      className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                    />
                  </label>
                  <label className="bg-[#121217] border border-white/[0.07] rounded-xl px-2.5 py-1.5 block">
                    <span className="block text-[9px] font-bold uppercase text-zinc-400">Kod Negara</span>
                    <input
                      type="text"
                      maxLength={4}
                      value={sampleCountryCode}
                      onChange={(e) => {
                        const v = e.target.value.toUpperCase();
                        setSampleCountryCode(v);
                        patchElim({ flareCountryCode: v }, { immediateRemote: false });
                      }}
                      placeholder="TUR"
                      className="w-full bg-transparent text-xs font-mono font-bold text-white focus:outline-none"
                    />
                  </label>
                </div>
              )}
            </section>
          </div>

          {/* Right: 4-Tab Complete Inspector */}
          <div className="space-y-3 xl:sticky xl:top-4">
            <div
              role="tablist"
              aria-label="Bahagian Animation Studio"
              className="grid grid-cols-4 p-1 rounded-2xl bg-[#111114] border border-white/[0.08] gap-1"
            >
              {[
                { id: 'shapes', label: 'Bentuk', Icon: Shapes },
                { id: 'colors', label: 'Warna', Icon: Palette },
                { id: 'timing', label: 'Timing', Icon: Clock },
                { id: 'font', label: 'Teks', Icon: Type },
              ].map((t) => {
                const active = inspectorTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setInspectorTab(t.id)}
                    className={`min-h-[38px] px-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                      active
                        ? 'bg-[#D7FF00] text-zinc-950 shadow-xs'
                        : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <t.Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            <section className="bg-[#111114] rounded-2xl border border-white/[0.08] p-4 space-y-4">
              {/* TAB 1: SHAPES */}
              {inspectorTab === 'shapes' && (
                <div className="space-y-4">
                  {/* Animation Preset Selector */}
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Gaya Animasi
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ELIM_ANIM_PRESETS.map((pr) => {
                        const active = (elimSource.animPreset || 'pmgc-crimson') === pr.id;
                        return (
                          <button
                            key={pr.id}
                            type="button"
                            onClick={() => {
                            patchElim({ animPreset: pr.id, pmgcCrimsonSeeded: true });
                            if (pr.id === 'crimson-flare-5phase') {
                              setScrubMs(0);
                              setIsPlayingLoop(true);
                            }
                          }}
                            className={`px-2.5 py-2 rounded-xl border text-left text-[11px] font-bold transition cursor-pointer ${
                              active
                                ? 'bg-[#D7FF00]/15 border-[#D7FF00]/55 text-[#D7FF00]'
                                : 'bg-[#16161B] border-white/[0.07] text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            <div className="truncate">{pr.label}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Badge / Logo Box Shape */}
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Bentuk Kotak Logo / Tag Pasukan
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {BADGE_SHAPE_OPTIONS.map((opt) => {
                        const active = (elimSource.badgeShape || 'rect') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patchElim({ badgeShape: opt.id })}
                            className={`min-h-[34px] px-2.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                              active
                                ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00]'
                                : 'bg-[#16161B] border-white/[0.07] text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(elimSource.badgeBorderEnabled)}
                        onClick={() =>
                          patchElim({ badgeBorderEnabled: !elimSource.badgeBorderEnabled })
                        }
                        className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-between cursor-pointer ${
                          elimSource.badgeBorderEnabled
                            ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                            : 'bg-[#16161B] border-white/[0.07] text-zinc-400'
                        }`}
                      >
                        <span>Border Kotak</span>
                        <span className="font-mono text-[10px]">
                          {elimSource.badgeBorderEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(elimSource.badgeBackplateOnLogo)}
                        onClick={() =>
                          patchElim({ badgeBackplateOnLogo: !elimSource.badgeBackplateOnLogo })
                        }
                        className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-between cursor-pointer ${
                          elimSource.badgeBackplateOnLogo
                            ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
                            : 'bg-[#16161B] border-white/[0.07] text-zinc-400'
                        }`}
                      >
                        <span>Kotak Belakang Logo</span>
                        <span className="font-mono text-[10px]">
                          {elimSource.badgeBackplateOnLogo ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>

                    {elimSource.badgeBorderEnabled && (
                      <div className="flex items-center gap-2 bg-[#16161B] border border-white/[0.07] rounded-xl px-2.5 py-2">
                        <span className="text-[11px] font-semibold text-zinc-300">Warna &amp; Tebal Border</span>
                        <input
                          type="color"
                          aria-label="Warna border kotak logo"
                          value={elimSource.badgeBorderColor || '#F59E0B'}
                          onChange={(e) =>
                            patchElim({ badgeBorderColor: e.target.value }, { immediateRemote: false })
                          }
                          className="w-7 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
                        />
                        <input
                          type="range"
                          aria-label="Ketebalan border kotak logo"
                          min={1}
                          max={6}
                          step={0.5}
                          value={Number(elimSource.badgeBorderWidth ?? 2)}
                          onChange={(e) => patchElim({ badgeBorderWidth: Number(e.target.value) })}
                          className="flex-1 accent-[#D7FF00] cursor-pointer"
                        />
                      </div>
                    )}
                  </div>

                  {/* Banner & Wing Shape */}
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Bentuk Banner &amp; Corak Permukaan
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {BANNER_SHAPE_OPTIONS.map((opt) => {
                        const active = (elimSource.bannerShape || 'skewed') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patchElim({ bannerShape: opt.id })}
                            className={`min-h-[34px] px-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                              active
                                ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00]'
                                : 'bg-[#16161B] border-white/[0.07] text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {(elimSource.bannerShape || 'skewed') === 'skewed' && (
                      <div className="flex items-center gap-2 bg-[#16161B] border border-white/[0.07] rounded-xl px-2.5 py-2">
                        <span className="text-[11px] font-semibold text-zinc-300 shrink-0">
                          Sudut Senget
                        </span>
                        <input
                          type="range"
                          aria-label="Sudut senget banner"
                          min={0}
                          max={36}
                          step={1}
                          value={Number(elimSource.bannerSkewPx ?? 22)}
                          onChange={(e) => patchElim({ bannerSkewPx: Number(e.target.value) })}
                          className="flex-1 accent-[#D7FF00] cursor-pointer"
                        />
                        <span className="text-[11px] font-mono text-[#D7FF00] w-9 text-right">
                          {Number(elimSource.bannerSkewPx ?? 22)}px
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5">
                      {SURFACE_STYLE_OPTIONS.map((opt) => {
                        const active = (elimSource.surfaceStyle || 'faceted') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patchElim({ surfaceStyle: opt.id })}
                            className={`min-h-[34px] px-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                              active
                                ? 'bg-white text-zinc-950 border-white'
                                : 'bg-[#16161B] border-white/[0.07] text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {[
                        { key: 'showWing', label: 'Sayap #Rank Kanan', cur: elimSource.showWing !== false },
                        { key: 'showTeamBar', label: 'Bar Team Bawah', cur: elimSource.showTeamBar !== false },
                      ].map((tg) => (
                        <button
                          key={tg.key}
                          type="button"
                          role="switch"
                          aria-checked={tg.cur}
                          onClick={() => patchElim({ [tg.key]: !tg.cur })}
                          className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-between cursor-pointer ${
                            tg.cur
                              ? 'bg-[#D7FF00]/12 border-[#D7FF00]/45 text-white'
                              : 'bg-[#16161B] border-white/[0.07] text-zinc-500'
                          }`}
                        >
                          <span className="truncate">{tg.label}</span>
                          <span className="font-mono text-[10px]">{tg.cur ? 'ON' : 'OFF'}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: COLORS */}
              {inspectorTab === 'colors' && (
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Tema Warna Pantas
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ELIM_QUICK_THEMES.map((th) => (
                        <button
                          key={th.label}
                          type="button"
                          onClick={() =>
                            patchElim({
                              primaryColor: th.primary,
                              badgeBgColor: th.badgeBg,
                              primaryColor2: '',
                              wingColor: '',
                              teamBarBgColor: '',
                            })
                          }
                          className="px-2 py-2 rounded-xl bg-[#16161B] hover:bg-[#1E1E25] border border-white/[0.08] flex items-center gap-2 text-left cursor-pointer"
                        >
                          <span
                            className="w-4 h-4 rounded border border-white/20 shrink-0"
                            style={{ backgroundColor: th.primary }}
                          />
                          <span className="text-[10px] font-bold text-zinc-200 truncate">{th.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                    {ELIM_COLOR_FIELDS.map((cf) => {
                      const val = elimSource[cf.key] || cf.def;
                      const isOverridden = Boolean(elimSource[cf.key]);
                      return (
                        <div
                          key={cf.key}
                          className="flex items-center justify-between gap-1.5 bg-[#16161B] border border-white/[0.06] rounded-xl px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <span className="block text-[11px] font-semibold text-zinc-200 truncate">
                              {cf.label}
                            </span>
                            {!cf.required && isOverridden && (
                              <button
                                type="button"
                                onClick={() => patchElim({ [cf.key]: '' })}
                                className="text-[9px] font-mono text-[#D7FF00] hover:underline cursor-pointer"
                              >
                                Auto
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono uppercase text-zinc-400">
                              {!cf.required && !isOverridden ? 'AUTO' : val}
                            </span>
                            <input
                              type="color"
                              aria-label={`Warna ${cf.label}`}
                              value={/^#[0-9a-f]{6}$/i.test(val) ? val : cf.def}
                              onChange={(e) =>
                                patchElim({ [cf.key]: e.target.value }, { immediateRemote: false })
                              }
                              className="w-7 h-6 rounded border border-white/15 bg-transparent cursor-pointer p-0.5"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: TIMING & FX */}
              {inspectorTab === 'timing' && (
                <div className="space-y-3">
                  {ELIM_TIMING_FIELDS.map((tf) => {
                    const val = Number(elimSource[tf.key] ?? tf.def);
                    return (
                      <div
                        key={tf.key}
                        className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-white">{tf.label}</span>
                          <span className="font-mono font-bold text-[#D7FF00] tabular-nums">
                            {(val / 1000).toFixed(2)}s ({val}ms)
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={tf.label}
                          min={tf.min}
                          max={tf.max}
                          step={tf.step}
                          value={val}
                          onChange={(e) => patchElim({ [tf.key]: Number(e.target.value) })}
                          className="w-full accent-[#D7FF00] cursor-pointer"
                        />
                      </div>
                    );
                  })}

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                    {[
                      { key: 'showSheen', label: 'Kilau Cahaya (Sheen)', cur: elimSource.showSheen !== false },
                      { key: 'showSlamFlash', label: 'Kilat Impak Slam', cur: elimSource.showSlamFlash !== false },
                    ].map((fx) => (
                      <button
                        key={fx.key}
                        type="button"
                        role="switch"
                        aria-checked={fx.cur}
                        onClick={() => patchElim({ [fx.key]: !fx.cur })}
                        className={`min-h-[38px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-between cursor-pointer ${
                          fx.cur
                            ? 'bg-[#D7FF00]/12 border-[#D7FF00]/45 text-white'
                            : 'bg-[#16161B] border-white/[0.07] text-zinc-500'
                        }`}
                      >
                        <span className="truncate">{fx.label}</span>
                        <span className="font-mono text-[10px]">{fx.cur ? 'ON' : 'OFF'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: TYPOGRAPHY & PLACEMENT */}
              {inspectorTab === 'font' && (
                <div className="space-y-3.5">
                  <div className="space-y-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Jenis &amp; Gaya Tulisan
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Pilih font notifikasi eliminated"
                        value={elimSource.fontFamily || 'default'}
                        onChange={(e) => patchElim({ fontFamily: e.target.value })}
                        className="flex-1 min-w-0 min-h-[38px] bg-[#0E0E12] border border-white/[0.10] rounded-xl px-2.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        {OVERLAY_FONT_PRESETS.map((f) => (
                          <option key={f.id} value={f.id} className="bg-zinc-950">
                            {f.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          patchElim({
                            fontWeightStyle:
                              elimSource.fontWeightStyle === 'normal' ? 'italic' : 'normal',
                          })
                        }
                        className="min-h-[38px] px-3 rounded-xl bg-[#16161B] hover:bg-[#1E1E26] border border-white/[0.10] text-xs font-bold text-white shrink-0 cursor-pointer"
                      >
                        {elimSource.fontWeightStyle === 'normal' ? 'Tegak' : 'Italic'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        <Move className="w-3 h-3 text-[#D7FF00]" />
                        <span>Posisi &amp; Skala di Stage</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => patchElim({ xPct: 50 })}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D7FF00] hover:underline cursor-pointer"
                      >
                        <AlignCenter className="w-3 h-3" />
                        <span>Ratakan Tengah X</span>
                      </button>
                    </div>

                    {[
                      { key: 'xPct', label: 'Kiri–Kanan (X %)', min: 4, max: 96, step: 0.5, def: 50, suffix: '%' },
                      { key: 'yPct', label: 'Atas–Bawah (Y %)', min: 4, max: 96, step: 0.5, def: 18.5, suffix: '%' },
                      { key: 'scale', label: 'Saiz / Skala', min: 0.35, max: 2.5, step: 0.05, def: 1, suffix: 'x' },
                      { key: 'opacity', label: 'Kelegapan (Opacity)', min: 0.1, max: 1, step: 0.05, def: 1, suffix: '' },
                    ].map((pl) => {
                      const val = Number(elimSource[pl.key] ?? pl.def);
                      return (
                        <div
                          key={pl.key}
                          className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-zinc-200">{pl.label}</span>
                            <span className="font-mono font-bold text-[#D7FF00] tabular-nums">
                              {pl.key === 'scale' || pl.key === 'opacity'
                                ? `${Math.round(val * 100)}%`
                                : `${val}${pl.suffix}`}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label={pl.label}
                            min={pl.min}
                            max={pl.max}
                            step={pl.step}
                            value={val}
                            onChange={(e) => patchElim({ [pl.key]: Number(e.target.value) })}
                            className="w-full accent-[#D7FF00] cursor-pointer"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
