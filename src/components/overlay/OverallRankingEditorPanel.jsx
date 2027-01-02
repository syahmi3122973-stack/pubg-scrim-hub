import React, { useState } from 'react';
import {
  AlignCenterHorizontal,
  ImagePlus,
  Magnet,
  Maximize2,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { OVERLAY_FONT_PRESETS, computeStandingsSorted } from './overlayEngine';
import {
  DEFAULT_OVERALL_LAYOUT,
  OVERALL_BLOCKS,
  OVERALL_THEME_PRESETS,
  formatShortMatchLabel,
  mergeOverallRankingSource,
} from './overallRankingConfig';

const TABS = [
  { id: 'text', label: 'Teks' },
  { id: 'color', label: 'Warna' },
  { id: 'font', label: 'Font & Saiz' },
  { id: 'layout', label: 'Susunan' },
];

function SurfaceColorCard({
  title,
  mode,
  onMode,
  c1,
  onC1,
  c2,
  onC2,
  angle,
  onAngle,
  extra = null,
}) {
  return (
    <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-200">
          {title}
        </span>
        <div className="inline-flex rounded-md bg-zinc-950 border border-white/10 p-0.5">
          {['solid', 'gradient'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onMode(m)}
              className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase cursor-pointer transition ${
                mode === m
                  ? 'bg-[#D7FF00] text-zinc-950'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {m === 'solid' ? 'Solid' : 'Gradient'}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 items-end">
        <label className="space-y-0.5">
          <span className="block text-[9px] font-bold uppercase text-zinc-400">
            {mode === 'gradient' ? 'Warna 1' : 'Warna'}
          </span>
          <input
            type="color"
            value={c1}
            onChange={(e) => onC1(e.target.value)}
            className="w-full h-7 rounded bg-zinc-950 border border-white/15 cursor-pointer"
          />
        </label>
        {mode === 'gradient' ? (
          <>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Warna 2</span>
              <input
                type="color"
                value={c2}
                onChange={(e) => onC2(e.target.value)}
                className="w-full h-7 rounded bg-zinc-950 border border-white/15 cursor-pointer"
              />
            </label>
            <label className="space-y-0.5">
              <span className="flex justify-between text-[9px] font-bold uppercase text-zinc-400">
                <span>Sudut</span>
                <span className="font-mono text-zinc-200">{angle}°</span>
              </span>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={angle}
                onChange={(e) => onAngle(Number(e.target.value))}
                className="w-full accent-[#D7FF00]"
              />
            </label>
          </>
        ) : (
          <div className="col-span-2" />
        )}
      </div>
      {extra}
    </div>
  );
}

function MiniColor({ label, value, onChange }) {
  return (
    <label className="space-y-0.5">
      <span className="block text-[9px] font-bold uppercase text-zinc-400 truncate">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-7 rounded bg-zinc-950 border border-white/15 cursor-pointer"
      />
    </label>
  );
}

function MiniSlider({ label, value, min, max, step = 1, fmt = (v) => String(v), onChange }) {
  return (
    <label className="space-y-1">
      <span className="flex justify-between text-[9px] font-bold uppercase text-zinc-400">
        <span className="truncate">{label}</span>
        <span className="font-mono text-zinc-200 shrink-0 ml-1">{fmt(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#D7FF00]"
      />
    </label>
  );
}

function FontSelect({ label, value, onChange }) {
  return (
    <label className="space-y-0.5">
      <span className="block text-[9px] font-bold uppercase text-zinc-400">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
      >
        {OVERLAY_FONT_PRESETS.map((f) => (
          <option key={f.id} value={f.id} className="bg-zinc-950">
            {f.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function OverallRankingEditorPanel({
  config,
  sourceObj,
  selectedBlock,
  onSelectBlock,
  onUpdateSource,
  onRemoveSource,
  onUpdateStyle,
  onReplayReveal,
  onOpenPlayerCutout,
  onUpdateStandingsRow,
}) {
  const [tab, setTab] = useState('text');
  const ov = mergeOverallRankingSource(config?.overallRankingSource);
  const sortedOv = computeStandingsSorted(config?.standings);
  const top1Ov = sortedOv[0] || null;
  const top1Raw = top1Ov
    ? (config?.standings?.rows || []).find((r) => r.id === top1Ov.id) || null
    : null;
  const top1Manual = top1Raw?.manualStats || { damage: '', knocks: '', avgSurvival: '' };

  const isWholeMode = !selectedBlock || selectedBlock === 'all';
  const activeBlockId = OVERALL_BLOCKS.some((b) => b.id === selectedBlock)
    ? selectedBlock
    : 'banner';
  const activeBlockPos = ov.layout?.[activeBlockId] || DEFAULT_OVERALL_LAYOUT[activeBlockId];

  const handleFitToStage = () => {
    onUpdateStyle({
      scale: 0.96,
      offsetX: 0,
      offsetY: 0,
      layout: DEFAULT_OVERALL_LAYOUT,
    });
    onSelectBlock?.('all');
  };

  const updateBlockPos = (blockId, patch) => {
    onUpdateStyle({
      layout: {
        ...DEFAULT_OVERALL_LAYOUT,
        ...(ov.layout || {}),
        [blockId]: {
          ...(ov.layout?.[blockId] || DEFAULT_OVERALL_LAYOUT[blockId]),
          ...patch,
        },
      },
    });
  };

  const centerActiveBlockX = () => {
    const estW = activeBlockId === 'banner' || activeBlockId === 'table' ? 1728 : activeBlockId === 'title' ? 420 : 420;
    const x = Math.round((1920 - estW * (activeBlockPos.scale || 1)) / 2);
    updateBlockPos(activeBlockId, { x });
  };

  return (
    <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="block text-xs font-black uppercase tracking-wider text-[#D7FF00]">
            Animasi Overall Ranking · Designer Studio
          </span>
          <span className="block text-[10px] text-zinc-400 mt-0.5">
            Seret blok terus di Stage dengan Snap Guide. Live OBS sentiasa transparent &amp; bersih.
          </span>
        </div>
        <button
          type="button"
          onClick={() => onUpdateSource({ visible: sourceObj.visible === false })}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border cursor-pointer shrink-0 ${
            sourceObj.visible !== false
              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
              : 'bg-zinc-900 border-white/10 text-zinc-400'
          }`}
        >
          {sourceObj.visible !== false ? 'Aktif' : 'Sembunyi'}
        </button>
      </div>

      {/* Primary actions */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onReplayReveal}
          className="h-8 px-3 rounded-full bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Replay Reveal
        </button>
        <button
          type="button"
          onClick={onOpenPlayerCutout}
          className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          Foto Player Top 1
        </button>
        <button
          type="button"
          onClick={() => onUpdateStyle({ showPlayerCutouts: !ov.showPlayerCutouts })}
          title="ON: papar 4 gambar player di kiri banner • OFF: susunan Hero dicenterkan kemas tanpa gambar"
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-black cursor-pointer transition ${
            ov.showPlayerCutouts
              ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
              : 'bg-zinc-950 border-white/15 text-zinc-300'
          }`}
        >
          Gambar Player: {ov.showPlayerCutouts ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          onClick={handleFitToStage}
          title="Fit semula seluruh poster kemas ke tengah Stage 1920x1080"
          className="h-8 px-2.5 rounded-lg bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/45 text-[#D7FF00] text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          Fit Stage
        </button>
        <button
          type="button"
          onClick={() => onUpdateStyle({ snapEnabled: !ov.snapEnabled })}
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
            ov.snapEnabled
              ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
              : 'bg-zinc-950 border-white/10 text-zinc-400'
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
          Snap {ov.snapEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-zinc-950 border border-white/[0.08]">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-7 rounded-md text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
              tab === t.id
                ? 'bg-[#D7FF00] text-zinc-950'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TEKS & DATA */}
      {tab === 'text' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[
              ['titleText', 'Tajuk Utama', 'RANKING'],
              ['emptyTeamText', 'Teks Slot Kosong', 'TEAM NAME'],
              ['eventText', 'Teks Event (Pill Kiri)', config?.eventTitle || 'GEMPUR V23'],
              [
                'matchTextOverride',
                'Teks Match (Pill Kanan)',
                formatShortMatchLabel(config?.standings?.matchLabel),
              ],
            ].map(([key, lbl, ph]) => (
              <label key={key} className="space-y-0.5">
                <span className="block text-[9px] font-bold uppercase text-zinc-400">{lbl}</span>
                <input
                  type="text"
                  value={ov[key] || ''}
                  placeholder={ph}
                  onChange={(e) => onUpdateStyle({ [key]: e.target.value })}
                  className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00]"
                />
              </label>
            ))}
          </div>

          {/* Option C */}
          <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 space-y-2">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              3 Kotak Stat Banner Top 1 (Opsyen C)
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                ['auto', 'Auto (Place / Elims / Total)'],
                ['manual', 'Manual (Damage / Knocks / Avg)'],
              ].map(([mode, lbl]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateStyle({ statsMode: mode })}
                  className={`h-7 px-2 rounded-lg border text-[10px] font-bold cursor-pointer transition ${
                    ov.statsMode === mode
                      ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                      : 'bg-zinc-950 border-white/10 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(ov.statsMode === 'manual'
                ? [
                    ['manualStatLabel1', 'Label 1', 'DAMAGE'],
                    ['manualStatLabel2', 'Label 2', 'KNOCKS'],
                    ['manualStatLabel3', 'Label 3', 'AVG. SURVIVAL'],
                  ]
                : [
                    ['autoStatLabel1', 'Label 1', 'PLACE PTS.'],
                    ['autoStatLabel2', 'Label 2', 'ELIMS'],
                    ['autoStatLabel3', 'Label 3', 'TOTAL PTS.'],
                  ]
              ).map(([k, lbl, ph]) => (
                <label key={k} className="space-y-0.5">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400">{lbl}</span>
                  <input
                    type="text"
                    value={ov[k] || ''}
                    placeholder={ph}
                    onChange={(e) => onUpdateStyle({ [k]: e.target.value })}
                    className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[10px] font-semibold text-white focus:outline-none focus:border-[#D7FF00]"
                  />
                </label>
              ))}
            </div>
            {ov.statsMode === 'manual' && top1Raw && (
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-white/[0.06]">
                {[
                  ['damage', ov.manualStatLabel1 || 'DAMAGE', '1900'],
                  ['knocks', ov.manualStatLabel2 || 'KNOCKS', '8'],
                  ['avgSurvival', ov.manualStatLabel3 || 'AVG. SURVIVAL', '27:57'],
                ].map(([k, lbl, ph]) => (
                  <label key={k} className="space-y-0.5">
                    <span className="block text-[9px] font-bold uppercase text-[#D7FF00] truncate">
                      {lbl} ({top1Raw.teamTag || top1Raw.teamName})
                    </span>
                    <input
                      type="text"
                      defaultValue={top1Manual[k] || ''}
                      key={`${top1Raw.id}-${k}-${top1Manual[k] || ''}`}
                      placeholder={ph}
                      onBlur={(e) =>
                        onUpdateStandingsRow(
                          top1Raw.id,
                          { manualStats: { ...top1Manual, [k]: e.target.value.trim() } },
                          { immediateRemote: true, flushNow: true }
                        )
                      }
                      className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-mono font-bold text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D7FF00]"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Table Column Headers */}
          <div className="grid grid-cols-5 gap-1.5">
            {[
              ['colRankLabel', 'Rank'],
              ['colTeamLabel', 'Teams'],
              ['colPlaceLabel', 'Place'],
              ['colElimsLabel', 'Elims'],
              ['colTotalLabel', 'Total'],
            ].map(([k, lbl]) => (
              <label key={k} className="space-y-0.5">
                <span className="block text-[9px] font-bold uppercase text-zinc-400">{lbl}</span>
                <input
                  type="text"
                  value={ov[k] || ''}
                  onChange={(e) => onUpdateStyle({ [k]: e.target.value })}
                  className="w-full h-7 px-1.5 rounded bg-zinc-950 border border-white/15 text-[10px] font-bold text-white text-center focus:outline-none focus:border-[#D7FF00]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: WARNA (Solid & Gradient) */}
      {tab === 'color' && (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          <div className="flex flex-wrap gap-1.5">
            {OVERALL_THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  const { id: _id, label: _lbl, ...colors } = preset;
                  onUpdateStyle(colors);
                }}
                className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/20"
                  style={{ background: preset.bannerColor1 }}
                />
                {preset.label}
              </button>
            ))}
          </div>

          <SurfaceColorCard
            title="Tajuk (RANKING)"
            mode={ov.titleColorMode}
            onMode={(m) => onUpdateStyle({ titleColorMode: m })}
            c1={ov.titleColor}
            onC1={(v) => onUpdateStyle({ titleColor: v })}
            c2={ov.titleColor2}
            onC2={(v) => onUpdateStyle({ titleColor2: v })}
            angle={ov.titleGradAngle}
            onAngle={(v) => onUpdateStyle({ titleGradAngle: v })}
          />

          <SurfaceColorCard
            title="Pill Kiri · EVENT"
            mode={ov.pillEventMode}
            onMode={(m) => onUpdateStyle({ pillEventMode: m })}
            c1={ov.pillBg}
            onC1={(v) => onUpdateStyle({ pillBg: v })}
            c2={ov.pillBg2}
            onC2={(v) => onUpdateStyle({ pillBg2: v })}
            angle={ov.pillEventAngle}
            onAngle={(v) => onUpdateStyle({ pillEventAngle: v })}
            extra={
              <MiniColor
                label="Teks Event"
                value={ov.pillEventTextColor}
                onChange={(v) => onUpdateStyle({ pillEventTextColor: v })}
              />
            }
          />

          <SurfaceColorCard
            title="Pill Kanan · MATCH"
            mode={ov.pillMatchMode}
            onMode={(m) => onUpdateStyle({ pillMatchMode: m })}
            c1={ov.pillAccentBg}
            onC1={(v) => onUpdateStyle({ pillAccentBg: v })}
            c2={ov.pillAccentBg2}
            onC2={(v) => onUpdateStyle({ pillAccentBg2: v })}
            angle={ov.pillMatchAngle}
            onAngle={(v) => onUpdateStyle({ pillMatchAngle: v })}
            extra={
              <div className="grid grid-cols-2 gap-2 items-end">
                <MiniColor
                  label="Teks Match"
                  value={ov.pillMatchTextColor}
                  onChange={(v) => onUpdateStyle({ pillMatchTextColor: v })}
                />
                <MiniSlider
                  label="Radius Pill"
                  value={ov.pillRadiusPx}
                  min={0}
                  max={28}
                  fmt={(v) => `${v}px`}
                  onChange={(v) => onUpdateStyle({ pillRadiusPx: v })}
                />
              </div>
            }
          />

          <SurfaceColorCard
            title="Hero Banner Top 1"
            mode={ov.bannerMode}
            onMode={(m) => onUpdateStyle({ bannerMode: m })}
            c1={ov.bannerColor1}
            onC1={(v) => onUpdateStyle({ bannerColor1: v })}
            c2={ov.bannerColor2}
            onC2={(v) => onUpdateStyle({ bannerColor2: v })}
            angle={ov.bannerGradAngle}
            onAngle={(v) => onUpdateStyle({ bannerGradAngle: v })}
            extra={
              <div className="grid grid-cols-4 gap-2">
                <MiniColor label="Border" value={ov.bannerBorderColor} onChange={(v) => onUpdateStyle({ bannerBorderColor: v })} />
                <MiniColor label="Tag #1" value={ov.bannerTagColor} onChange={(v) => onUpdateStyle({ bannerTagColor: v })} />
                <MiniColor label="Label" value={ov.bannerLabelColor} onChange={(v) => onUpdateStyle({ bannerLabelColor: v })} />
                <MiniColor label="Nilai Stat" value={ov.bannerTextColor} onChange={(v) => onUpdateStyle({ bannerTextColor: v })} />
                <div className="col-span-2">
                  <MiniSlider label="Opacity Banner" value={ov.bannerOpacity} min={0.3} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ bannerOpacity: v })} />
                </div>
                <MiniSlider label="Border" value={ov.bannerBorderPx} min={0} max={8} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ bannerBorderPx: v })} />
                <MiniSlider label="Radius" value={ov.bannerRadiusPx} min={0} max={28} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ bannerRadiusPx: v })} />
              </div>
            }
          />

          <SurfaceColorCard
            title="Baris Jadual (#2–#20)"
            mode={ov.rowMode}
            onMode={(m) => onUpdateStyle({ rowMode: m })}
            c1={ov.rowBgColor}
            onC1={(v) => onUpdateStyle({ rowBgColor: v })}
            c2={ov.rowBgColor2}
            onC2={(v) => onUpdateStyle({ rowBgColor2: v })}
            angle={ov.rowGradAngle}
            onAngle={(v) => onUpdateStyle({ rowGradAngle: v })}
            extra={
              <div className="grid grid-cols-4 gap-2">
                <MiniColor label="Teks" value={ov.rowTextColor} onChange={(v) => onUpdateStyle({ rowTextColor: v })} />
                <MiniColor label="Slot Kosong" value={ov.rowMutedTextColor} onChange={(v) => onUpdateStyle({ rowMutedTextColor: v })} />
                <MiniColor label="Total Pts" value={ov.rowTotalColor} onChange={(v) => onUpdateStyle({ rowTotalColor: v })} />
                <MiniColor label="Header" value={ov.headerTextColor} onChange={(v) => onUpdateStyle({ headerTextColor: v })} />
                <MiniColor label="Border" value={ov.rowBorderColor} onChange={(v) => onUpdateStyle({ rowBorderColor: v })} />
                <MiniColor label="Diamond" value={ov.diamondColor} onChange={(v) => onUpdateStyle({ diamondColor: v })} />
                <div className="col-span-2">
                  <MiniSlider label="Opacity Baris" value={ov.rowOpacity} min={0.25} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ rowOpacity: v })} />
                </div>
              </div>
            }
          />

          <SurfaceColorCard
            title="Highlight Baris #1"
            mode={ov.rowRank1Mode}
            onMode={(m) => onUpdateStyle({ rowRank1Mode: m })}
            c1={ov.rowRank1Bg}
            onC1={(v) => onUpdateStyle({ rowRank1Bg: v })}
            c2={ov.rowRank1Bg2}
            onC2={(v) => onUpdateStyle({ rowRank1Bg2: v })}
            angle={ov.rowRank1Angle}
            onAngle={(v) => onUpdateStyle({ rowRank1Angle: v })}
            extra={
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-2">
                  <MiniColor label="Border #1" value={ov.rowRank1Border} onChange={(v) => onUpdateStyle({ rowRank1Border: v })} />
                  <MiniColor label="BG Logo #1" value={ov.rowLogo1Bg} onChange={(v) => onUpdateStyle({ rowLogo1Bg: v })} />
                  <MiniColor label="BG Logo" value={ov.rowLogoBgColor} onChange={(v) => onUpdateStyle({ rowLogoBgColor: v })} />
                  <MiniSlider label="Radius" value={ov.rowRadiusPx} min={0} max={18} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ rowRadiusPx: v })} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateStyle({ showRowLogoBg: !ov.showRowLogoBg })}
                    className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                      ov.showRowLogoBg
                        ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
                        : 'bg-zinc-950 border-white/10 text-zinc-500'
                    }`}
                  >
                    Background Logo: {ov.showRowLogoBg ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateStyle({ showTableLogo: !ov.showTableLogo })}
                    className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                      ov.showTableLogo
                        ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
                        : 'bg-zinc-950 border-white/10 text-zinc-500'
                    }`}
                  >
                    Logo Jadual: {ov.showTableLogo ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateStyle({ showTableFlag: !ov.showTableFlag })}
                    className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                      ov.showTableFlag
                        ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
                        : 'bg-zinc-950 border-white/10 text-zinc-500'
                    }`}
                  >
                    Flag Jadual: {ov.showTableFlag ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            }
          />
        </div>
      )}

      {/* TAB 3: FONT & SAIZ */}
      {tab === 'font' && (
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">
              Tajuk (RANKING)
            </span>
            <FontSelect label="Font" value={ov.titleFont} onChange={(v) => onUpdateStyle({ titleFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz" value={ov.titleSizePx} min={48} max={200} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleSizePx: v })} />
              <MiniSlider label="Tracking" value={ov.titleTrackingPx} min={-10} max={20} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleTrackingPx: v })} />
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateStyle({ titleItalic: !ov.titleItalic })}
                className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  ov.titleItalic ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]' : 'bg-zinc-950 border-white/10 text-zinc-400'
                }`}
              >
                Italic: {ov.titleItalic ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => onUpdateStyle({ titleShadow: !ov.titleShadow })}
                className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  ov.titleShadow ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]' : 'bg-zinc-950 border-white/10 text-zinc-400'
                }`}
              >
                Bayang: {ov.titleShadow ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">
              Pill Event &amp; Match
            </span>
            <FontSelect label="Font" value={ov.pillFont} onChange={(v) => onUpdateStyle({ pillFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz Teks" value={ov.pillSizePx} min={14} max={44} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ pillSizePx: v })} />
              <MiniSlider label="Lebar Max Event" value={ov.pillEventMaxW} min={160} max={640} step={10} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ pillEventMaxW: v })} />
            </div>
          </div>

          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">
              Hero Banner Top 1
            </span>
            <FontSelect label="Font" value={ov.bannerFont} onChange={(v) => onUpdateStyle({ bannerFont: v })} />
            <div className="grid grid-cols-3 gap-2">
              <MiniSlider label="Saiz Tag" value={ov.bannerTagSizePx} min={28} max={84} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ bannerTagSizePx: v })} />
              <MiniSlider label="Saiz Stat" value={ov.bannerStatSizePx} min={30} max={88} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ bannerStatSizePx: v })} />
              <MiniSlider label="Saiz Label" value={ov.bannerLabelSizePx} min={11} max={26} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ bannerLabelSizePx: v })} />
            </div>
          </div>

          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">
              Jadual (#1–#20)
            </span>
            <FontSelect label="Font" value={ov.tableFont} onChange={(v) => onUpdateStyle({ tableFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz Baris" value={ov.tableRowSizePx} min={13} max={30} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ tableRowSizePx: v })} />
              <MiniSlider label="Saiz Header" value={ov.tableHeaderSizePx} min={10} max={22} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ tableHeaderSizePx: v })} />
              <MiniSlider label="Tinggi Baris" value={ov.tableRowHeightPx} min={30} max={56} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ tableRowHeightPx: v })} />
              <MiniSlider label="Jarak Baris" value={ov.rowGapPx} min={0} max={16} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ rowGapPx: v })} />
              <MiniSlider label="Jarak Kolum" value={ov.tableColGapPx} min={8} max={64} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ tableColGapPx: v })} />
              <MiniSlider label="Border Baris" value={ov.rowBorderPx} min={0} max={4} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ rowBorderPx: v })} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUSUNAN & ANIMASI */}
      {tab === 'layout' && (
        <div className="space-y-3">
          <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-zinc-200">
                Mod Drag di Stage
              </span>
              <button
                type="button"
                onClick={handleFitToStage}
                className="h-6 px-2 rounded bg-white/5 hover:bg-white/10 text-[9px] font-bold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset &amp; Fit
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1">
              <button
                type="button"
                onClick={() => onSelectBlock?.('all')}
                className={`h-7 rounded-md border text-[9px] font-black uppercase cursor-pointer transition truncate px-1 ${
                  isWholeMode
                    ? 'bg-[#D7FF00]/20 border-[#D7FF00]/60 text-[#D7FF00]'
                    : 'bg-zinc-950 border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                Semua
              </button>
              {OVERALL_BLOCKS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBlock?.(b.id)}
                  className={`h-7 rounded-md border text-[9px] font-bold uppercase cursor-pointer transition truncate px-1 ${
                    !isWholeMode && activeBlockId === b.id
                      ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                      : 'bg-zinc-950 border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {b.id === 'pill' ? 'Pill' : b.id === 'banner' ? 'Banner' : b.id === 'table' ? 'Jadual' : b.label}
                </button>
              ))}
            </div>
            {isWholeMode ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <MiniSlider
                    label="Saiz Semua"
                    value={ov.scale}
                    min={0.4}
                    max={1.45}
                    step={0.01}
                    fmt={(v) => `${v.toFixed(2)}×`}
                    onChange={(v) => onUpdateStyle({ scale: v })}
                  />
                  <MiniSlider
                    label="Posisi X"
                    value={ov.offsetX}
                    min={-600}
                    max={600}
                    step={2}
                    fmt={(v) => `${v}px`}
                    onChange={(v) => onUpdateStyle({ offsetX: v })}
                  />
                  <MiniSlider
                    label="Posisi Y"
                    value={ov.offsetY}
                    min={-400}
                    max={400}
                    step={2}
                    fmt={(v) => `${v}px`}
                    onChange={(v) => onUpdateStyle({ offsetY: v })}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateStyle({ offsetX: 0, offsetY: 0 })}
                  className="w-full h-7 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                  Tengahkan Semua (X: 0, Y: 0)
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <MiniSlider
                    label="Posisi X"
                    value={activeBlockPos.x}
                    min={-200}
                    max={1800}
                    step={2}
                    fmt={(v) => `${v}px`}
                    onChange={(v) => updateBlockPos(activeBlockId, { x: v })}
                  />
                  <MiniSlider
                    label="Posisi Y"
                    value={activeBlockPos.y}
                    min={-120}
                    max={980}
                    step={2}
                    fmt={(v) => `${v}px`}
                    onChange={(v) => updateBlockPos(activeBlockId, { y: v })}
                  />
                  <MiniSlider
                    label="Saiz Blok"
                    value={activeBlockPos.scale}
                    min={0.4}
                    max={1.8}
                    step={0.01}
                    fmt={(v) => `${v.toFixed(2)}×`}
                    onChange={(v) => updateBlockPos(activeBlockId, { scale: v })}
                  />
                </div>
                <button
                  type="button"
                  onClick={centerActiveBlockX}
                  className="w-full h-7 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                  Tengahkan Secara Mendatar ({OVERALL_BLOCKS.find((b) => b.id === activeBlockId)?.label})
                </button>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <MiniSlider label="Tempoh Anim" value={ov.animDurationScale} min={0.4} max={2} step={0.05} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => onUpdateStyle({ animDurationScale: v })} />
            <MiniSlider label="Stagger Baris" value={ov.rowStaggerMs} min={12} max={100} fmt={(v) => `${v}ms`} onChange={(v) => onUpdateStyle({ rowStaggerMs: v })} />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              ['showTitle', 'Tajuk'],
              ['showPill', 'Pill'],
              ['showBanner', 'Banner'],
              ['showTable', 'Jadual'],
              ['showPlayerCutouts', 'Foto Player'],
              ['showTop1Flag', 'Flag #1'],
              ['showTop1Logo', 'Logo #1'],
              ['showTableFlag', 'Flag Jadual'],
              ['showTableLogo', 'Logo Jadual'],
              ['showRowLogoBg', 'BG Logo'],
              ['showRankDiamonds', 'Diamond'],
              ['enablePlayerPop', 'Pop Player'],
              ['enableSheen', 'Kilauan #1'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => onUpdateStyle({ [k]: !ov[k] })}
                className={`h-7 px-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  ov[k]
                    ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
                    : 'bg-zinc-950 border-white/10 text-zinc-500'
                }`}
              >
                {lbl}: {ov[k] ? 'ON' : 'OFF'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Footer Delete */}
      <div className="flex justify-end pt-1.5 border-t border-white/[0.06]">
        <button
          type="button"
          onClick={onRemoveSource}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Padam Layer
        </button>
      </div>
    </div>
  );
}
