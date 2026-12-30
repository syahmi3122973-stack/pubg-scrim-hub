import React, { useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  Magnet,
  Maximize2,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import {
  TODAYS_MATCHES_PRESETS,
  mergeTodaysMatchesSource,
} from './todaysMatchesConfig';
import { uploadPlayerCutoutToStorage } from './sync';

const TABS = [
  { id: 'text', label: 'Teks & Match' },
  { id: 'color', label: 'Warna' },
  { id: 'font', label: 'Font & Saiz' },
  { id: 'layout', label: 'Susunan' },
];

function SurfaceCard({ title, mode, onMode, c1, onC1, c2, onC2, angle, onAngle, extra = null }) {
  return (
    <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-200">{title}</span>
        <div className="inline-flex rounded-md bg-zinc-950 border border-white/10 p-0.5">
          {['solid', 'gradient'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onMode(m)}
              className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase cursor-pointer transition ${
                mode === m ? 'bg-blue-500/25 text-blue-200' : 'text-zinc-500 hover:text-zinc-200'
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
          <input type="color" value={c1} onChange={(e) => onC1(e.target.value)} className="w-full h-7 rounded bg-zinc-950 border border-white/15 cursor-pointer" />
        </label>
        {mode === 'gradient' ? (
          <>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Warna 2</span>
              <input type="color" value={c2} onChange={(e) => onC2(e.target.value)} className="w-full h-7 rounded bg-zinc-950 border border-white/15 cursor-pointer" />
            </label>
            <label className="space-y-0.5">
              <span className="flex justify-between text-[9px] font-bold uppercase text-zinc-400">
                <span>Sudut</span>
                <span className="font-mono text-zinc-200">{angle}°</span>
              </span>
              <input type="range" min={0} max={360} step={5} value={angle} onChange={(e) => onAngle(Number(e.target.value))} className="w-full accent-blue-500" />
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
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="w-full h-7 rounded bg-zinc-950 border border-white/15 cursor-pointer" />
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
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-500" />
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
        className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-blue-400 cursor-pointer"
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

export default function TodaysMatchesEditorPanel({
  config,
  sourceObj,
  roomId = 'shared',
  onUpdateSource,
  onRemoveSource,
  onUpdateStyle,
  onReplayReveal,
}) {
  const [tab, setTab] = useState('text');
  const [uploadingIdx, setUploadingIdx] = useState(-1);
  const uploadInputRef = useRef(null);
  const uploadTargetIdxRef = useRef(0);

  const tm = mergeTodaysMatchesSource(config?.todaysMatchesSource);
  const matches = Array.isArray(config?.standings?.matches) && config.standings.matches.length > 0
    ? config.standings.matches
    : [{ map: 'Rondo' }, { map: 'Erangel' }, { map: 'Miramar' }, { map: 'Erangel' }, { map: 'Miramar' }];

  const handleCustomArtUpload = async (file, idx) => {
    if (!file) return;
    setUploadingIdx(idx);
    try {
      const url = await uploadPlayerCutoutToStorage(file, roomId);
      onUpdateStyle({
        customMapArt: {
          ...(tm.customMapArt || {}),
          [String(idx)]: url,
        },
      });
    } catch {
      // Ignore silently — keep existing map art
    } finally {
      setUploadingIdx(-1);
    }
  };

  return (
    <div className="rounded-xl bg-[#0A0A0C] border border-amber-400/25 p-3.5 space-y-3">
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleCustomArtUpload(f, uploadTargetIdxRef.current);
        }}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="block text-xs font-black uppercase tracking-wider text-amber-300">
            Today&apos;s Matches · Transparent Source
          </span>
          <span className="block text-[10px] text-zinc-400 mt-0.5">
            Auto ikut map &amp; match aktif dalam Sheets. Seret &amp; resize terus di Stage.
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

      {/* Top Actions */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onReplayReveal}
          className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Replay Reveal
        </button>
        <button
          type="button"
          onClick={() => onUpdateStyle({ scale: 1, offsetX: 0, offsetY: 0 })}
          className="h-8 px-2.5 rounded-lg bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/45 text-[#D7FF00] text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          Fit Stage
        </button>
        <button
          type="button"
          onClick={() => onUpdateStyle({ snapEnabled: !tm.snapEnabled })}
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
            tm.snapEnabled
              ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
              : 'bg-zinc-950 border-white/10 text-zinc-400'
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
          Snap {tm.snapEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-zinc-950 border border-white/[0.08]">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-7 rounded-md text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
              tab === t.id ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TEKS & MATCH */}
      {tab === 'text' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Teks Kiri (TODAY&apos;S)</span>
              <input type="text" value={tm.titleLeft} onChange={(e) => onUpdateStyle({ titleLeft: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Teks Kanan (MATCHES)</span>
              <input type="text" value={tm.titleRight} onChange={(e) => onUpdateStyle({ titleRight: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Prefix Badge</span>
              <input type="text" value={tm.badgePrefix} onChange={(e) => onUpdateStyle({ badgePrefix: e.target.value })} placeholder="M" className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-amber-400" />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Label Match Aktif</span>
              <input type="text" value={tm.activeBadgeTagText} onChange={(e) => onUpdateStyle({ activeBadgeTagText: e.target.value })} placeholder="LIVE" className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-amber-400" />
            </label>
          </div>

          {/* Match Highlight Sync */}
          <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 space-y-2">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              Sync Match Aktif (Dari Sheets)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                ['auto', 'Auto ikut Sheets'],
                ['manual', 'Pilih Manual'],
                ['none', 'Semua Sama'],
              ].map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onUpdateStyle({ activeMode: m })}
                  className={`h-7 rounded-lg border text-[10px] font-bold cursor-pointer ${
                    tm.activeMode === m
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-zinc-950 border-white/10 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {tm.activeMode === 'manual' && (
              <div className="flex flex-wrap gap-1 pt-1">
                {matches.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onUpdateStyle({ manualActiveIdx: idx })}
                    className={`h-7 px-2.5 rounded-md border text-[10px] font-bold cursor-pointer ${
                      tm.manualActiveIdx === idx
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-950 border-white/10 text-zinc-300'
                    }`}
                  >
                    M{idx + 1} · {String(m?.map || 'Erangel').toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Optional Custom Artwork per Card */}
          <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 space-y-1.5">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              Ganti Gambar Map Tersuai (Pilihan)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {matches.slice(0, 8).map((m, idx) => {
                const hasCustom = Boolean(tm.customMapArt?.[String(idx)]);
                return (
                  <div key={idx} className="inline-flex items-center gap-1 rounded-md bg-zinc-950 border border-white/10 px-2 py-1">
                    <span className="text-[10px] font-bold text-zinc-200">
                      M{idx + 1} {String(m?.map || 'Erangel').slice(0, 4)}
                    </span>
                    <button
                      type="button"
                      disabled={uploadingIdx === idx}
                      onClick={() => {
                        uploadTargetIdxRef.current = idx;
                        uploadInputRef.current?.click();
                      }}
                      title="Upload gambar map custom untuk kad ini"
                      className="text-amber-300 hover:text-amber-200 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3 h-3" />
                    </button>
                    {hasCustom && (
                      <button
                        type="button"
                        title="Reset ke gambar asal"
                        onClick={() => {
                          const next = { ...(tm.customMapArt || {}) };
                          delete next[String(idx)];
                          onUpdateStyle({ customMapArt: next });
                        }}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WARNA */}
      {tab === 'color' && (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          <div className="flex flex-wrap gap-1.5">
            {TODAYS_MATCHES_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  const { id: _id, label: _lbl, ...colors } = preset;
                  onUpdateStyle(colors);
                }}
                className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full border border-white/20" style={{ background: preset.titleRightColor1 }} />
                {preset.label}
              </button>
            ))}
          </div>

          <SurfaceCard
            title="Teks Kiri (TODAY'S)"
            mode={tm.titleLeftMode}
            onMode={(m) => onUpdateStyle({ titleLeftMode: m })}
            c1={tm.titleLeftColor1}
            onC1={(v) => onUpdateStyle({ titleLeftColor1: v })}
            c2={tm.titleLeftColor2}
            onC2={(v) => onUpdateStyle({ titleLeftColor2: v })}
            angle={tm.titleLeftAngle}
            onAngle={(v) => onUpdateStyle({ titleLeftAngle: v })}
          />
          <SurfaceCard
            title="Teks Kanan (MATCHES)"
            mode={tm.titleRightMode}
            onMode={(m) => onUpdateStyle({ titleRightMode: m })}
            c1={tm.titleRightColor1}
            onC1={(v) => onUpdateStyle({ titleRightColor1: v })}
            c2={tm.titleRightColor2}
            onC2={(v) => onUpdateStyle({ titleRightColor2: v })}
            angle={tm.titleRightAngle}
            onAngle={(v) => onUpdateStyle({ titleRightAngle: v })}
          />
          <SurfaceCard
            title="Teks Nama Map"
            mode={tm.mapTextMode}
            onMode={(m) => onUpdateStyle({ mapTextMode: m })}
            c1={tm.mapTextColor}
            onC1={(v) => onUpdateStyle({ mapTextColor: v })}
            c2={tm.mapTextColor2}
            onC2={(v) => onUpdateStyle({ mapTextColor2: v })}
            angle={tm.mapTextAngle}
            onAngle={(v) => onUpdateStyle({ mapTextAngle: v })}
            extra={
              <div className="grid grid-cols-4 gap-2">
                <MiniColor label="Garis Dash" value={tm.dashColor} onChange={(v) => onUpdateStyle({ dashColor: v })} />
                <MiniColor label="Border Kad" value={tm.cardBorderColor} onChange={(v) => onUpdateStyle({ cardBorderColor: v })} />
                <MiniColor label="Border Aktif" value={tm.cardActiveBorderColor} onChange={(v) => onUpdateStyle({ cardActiveBorderColor: v })} />
                <MiniColor label="Outline WWCD" value={tm.wwcdBorderColor} onChange={(v) => onUpdateStyle({ wwcdBorderColor: v })} />
              </div>
            }
          />
          <SurfaceCard
            title="Badge (M1..M5)"
            mode={tm.badgeBgMode}
            onMode={(m) => onUpdateStyle({ badgeBgMode: m })}
            c1={tm.badgeBgColor1}
            onC1={(v) => onUpdateStyle({ badgeBgColor1: v })}
            c2={tm.badgeBgColor2}
            onC2={(v) => onUpdateStyle({ badgeBgColor2: v })}
            angle={tm.badgeBgAngle}
            onAngle={(v) => onUpdateStyle({ badgeBgAngle: v })}
            extra={
              <div className="grid grid-cols-2 gap-2">
                <MiniColor label="Teks Badge" value={tm.badgeTextColor} onChange={(v) => onUpdateStyle({ badgeTextColor: v })} />
                <MiniColor label="Border Badge" value={tm.badgeBorderColor} onChange={(v) => onUpdateStyle({ badgeBorderColor: v })} />
              </div>
            }
          />
          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-zinc-200 block">Garis Divider</span>
            <div className="grid grid-cols-2 gap-2">
              <MiniColor label="Garis Kiri" value={tm.dividerLeftColor} onChange={(v) => onUpdateStyle({ dividerLeftColor: v })} />
              <MiniColor label="Garis Kanan" value={tm.dividerRightColor} onChange={(v) => onUpdateStyle({ dividerRightColor: v })} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FONT & SAIZ */}
      {tab === 'font' && (
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">Teks Kiri (TODAY&apos;S)</span>
            <FontSelect label="Font" value={tm.titleLeftFont} onChange={(v) => onUpdateStyle({ titleLeftFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz" value={tm.titleLeftSizePx} min={36} max={180} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleLeftSizePx: v })} />
              <MiniSlider label="Tracking" value={tm.titleLeftTrackingPx} min={-8} max={24} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleLeftTrackingPx: v })} />
            </div>
            <button type="button" onClick={() => onUpdateStyle({ titleLeftItalic: !tm.titleLeftItalic })} className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${tm.titleLeftItalic ? 'bg-amber-500/20 border-amber-400/40 text-amber-200' : 'bg-zinc-950 border-white/10 text-zinc-400'}`}>
              Italic: {tm.titleLeftItalic ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">Teks Kanan (MATCHES)</span>
            <FontSelect label="Font" value={tm.titleRightFont} onChange={(v) => onUpdateStyle({ titleRightFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz" value={tm.titleRightSizePx} min={36} max={180} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleRightSizePx: v })} />
              <MiniSlider label="Tracking" value={tm.titleRightTrackingPx} min={-8} max={24} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleRightTrackingPx: v })} />
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => onUpdateStyle({ titleRightItalic: !tm.titleRightItalic })} className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${tm.titleRightItalic ? 'bg-amber-500/20 border-amber-400/40 text-amber-200' : 'bg-zinc-950 border-white/10 text-zinc-400'}`}>
                Italic: {tm.titleRightItalic ? 'ON' : 'OFF'}
              </button>
              <button type="button" onClick={() => onUpdateStyle({ titleShadow: !tm.titleShadow })} className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold cursor-pointer ${tm.titleShadow ? 'bg-amber-500/20 border-amber-400/40 text-amber-200' : 'bg-zinc-950 border-white/10 text-zinc-400'}`}>
                Bayang: {tm.titleShadow ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">Kad Map &amp; Badge</span>
            <div className="grid grid-cols-2 gap-2">
              <FontSelect label="Font Map" value={tm.mapFont} onChange={(v) => onUpdateStyle({ mapFont: v })} />
              <FontSelect label="Font Badge" value={tm.badgeFont} onChange={(v) => onUpdateStyle({ badgeFont: v })} />
              <MiniSlider label="Saiz Map" value={tm.mapSizePx} min={22} max={64} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ mapSizePx: v })} />
              <MiniSlider label="Saiz Badge" value={tm.badgeSizePx} min={14} max={40} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ badgeSizePx: v })} />
              <MiniSlider label="Tinggi Kad" value={tm.cardHeightPx} min={400} max={720} step={4} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ cardHeightPx: v })} />
              <MiniSlider label="Jarak Kad" value={tm.cardGapPx} min={6} max={44} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ cardGapPx: v })} />
              <MiniSlider label="Border Kad" value={tm.cardBorderPx} min={0} max={8} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ cardBorderPx: v })} />
              <MiniSlider label="Radius Kad" value={tm.cardRadiusPx} min={0} max={24} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ cardRadiusPx: v })} />
              <MiniSlider label="Jarak Tajuk" value={tm.titleGapPx} min={0} max={72} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ titleGapPx: v })} />
              <MiniSlider label="Gelap Bawah" value={tm.scrimOpacity} min={0} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ scrimOpacity: v })} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUSUNAN & ANIMASI */}
      {tab === 'layout' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <MiniSlider label="Saiz Semua" value={tm.scale} min={0.45} max={1.35} step={0.01} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => onUpdateStyle({ scale: v })} />
            <MiniSlider label="Posisi X" value={tm.offsetX} min={-600} max={600} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ offsetX: v })} />
            <MiniSlider label="Posisi Y" value={tm.offsetY} min={-400} max={400} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ offsetY: v })} />
          </div>
          <button type="button" onClick={() => onUpdateStyle({ offsetX: 0, offsetY: 0 })} className="w-full h-7 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer">
            <AlignCenterHorizontal className="w-3.5 h-3.5" /> Tengahkan Semua (X: 0, Y: 0)
          </button>
          <div className="grid grid-cols-2 gap-2">
            <MiniSlider label="Had Kad (0=Auto)" value={tm.maxCards} min={0} max={8} fmt={(v) => (v === 0 ? 'Auto' : `${v}`)} onChange={(v) => onUpdateStyle({ maxCards: v })} />
            <MiniSlider label="Opacity Tak Aktif" value={tm.inactiveOpacity} min={0.25} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ inactiveOpacity: v })} />
            <MiniSlider label="Gelap Selesai" value={tm.completedDimOpacity} min={0.25} max={0.9} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ completedDimOpacity: v })} />
            <MiniSlider label="Saiz Logo WWCD" value={tm.wwcdLogoSizePx} min={56} max={170} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ wwcdLogoSizePx: v })} />
            <MiniSlider label="Tempoh Anim" value={tm.animDurationScale} min={0.4} max={2} step={0.05} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => onUpdateStyle({ animDurationScale: v })} />
            <MiniSlider label="Stagger Kad" value={tm.cardStaggerMs} min={20} max={180} fmt={(v) => `${v}ms`} onChange={(v) => onUpdateStyle({ cardStaggerMs: v })} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              ['showTitleLeft', "TODAY'S"],
              ['showTitleRight', 'MATCHES'],
              ['showDivider', 'Divider'],
              ['dimInactiveCards', 'Malap Lain'],
              ['dimCompletedMatches', 'Malap Selesai'],
              ['showWwcdOverlay', 'Logo WWCD'],
              ['cardActiveGlow', 'Glow Aktif'],
              ['showActiveBadgeTag', 'Tag LIVE'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => onUpdateStyle({ [k]: !tm[k] })}
                className={`h-7 px-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  tm[k] ? 'bg-amber-500/20 border-amber-400/40 text-amber-200' : 'bg-zinc-950 border-white/10 text-zinc-500'
                }`}
              >
                {lbl}: {tm[k] ? 'ON' : 'OFF'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex justify-end pt-1.5 border-t border-white/[0.06]">
        <button type="button" onClick={onRemoveSource} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer">
          <Trash2 className="w-3.5 h-3.5" />
          Padam Layer
        </button>
      </div>
    </div>
  );
}
