import React, { useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  Clock,
  Magnet,
  Maximize2,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import {
  DEFAULT_SIDEBAR_ART,
  IKLAN_BREAKTIME_PRESETS,
  mergeIklanBreaktimeSource,
} from './iklanBreaktimeConfig';
import { uploadPlayerCutoutToStorage } from './sync';

const TABS = [
  { id: 'text', label: 'Teks & Masa' },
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

export default function IklanBreaktimeEditorPanel({
  config,
  sourceObj,
  roomId = 'shared',
  onUpdateSource,
  onRemoveSource,
  onUpdateStyle,
  onReplayReveal,
}) {
  const [tab, setTab] = useState('text');
  const [uploadingKey, setUploadingKey] = useState('');
  const uploadInputRef = useRef(null);
  const uploadTargetRef = useRef({ kind: 'sidebarArt', idx: 0 });

  const ib = mergeIklanBreaktimeSource(config?.iklanBreaktimeSource);
  const matches = Array.isArray(config?.standings?.matches) && config.standings.matches.length > 0
    ? config.standings.matches
    : [{ map: 'Rondo' }, { map: 'Erangel' }, { map: 'Miramar' }, { map: 'Erangel' }, { map: 'Miramar' }];

  const handleUpload = async (file) => {
    if (!file) return;
    const { kind, idx } = uploadTargetRef.current;
    setUploadingKey(`${kind}-${idx}`);
    try {
      const url = await uploadPlayerCutoutToStorage(file, roomId);
      if (kind === 'sidebarArt') onUpdateStyle({ sidebarArtUrl: url });
      else if (kind === 'sidebarLogo') onUpdateStyle({ sidebarLogoUrl: url, showSidebarLogo: true });
      else if (kind === 'mapArt') {
        onUpdateStyle({ customMapArt: { ...(ib.customMapArt || {}), [String(idx)]: url } });
      }
    } catch {
      // Keep existing image cleanly
    } finally {
      setUploadingKey('');
    }
  };

  return (
    <div className="rounded-xl bg-[#0A0A0C] border border-blue-400/25 p-3.5 space-y-3">
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleUpload(f);
        }}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="block text-xs font-black uppercase tracking-wider text-blue-300">
            Iklan Breaktime · Transparent Frame
          </span>
          <span className="block text-[10px] text-zinc-400 mt-0.5">
            Ruang atas kanan lutsinar untuk video iklan. Match &amp; logo WWCD auto sync dari Sheets.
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

      {/* Top Quick Controls (including explicit Time Box ON/OFF!) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onReplayReveal}
          className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Replay Reveal
        </button>
        <button
          type="button"
          onClick={() => onUpdateStyle({ showTimeBox: !ib.showTimeBox })}
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition ${
            ib.showTimeBox
              ? 'bg-blue-500/25 border-blue-400/50 text-blue-200'
              : 'bg-zinc-950 border-white/10 text-zinc-400'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Kotak Masa: {ib.showTimeBox ? 'ON' : 'OFF'}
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
          onClick={() => onUpdateStyle({ snapEnabled: !ib.snapEnabled })}
          className={`h-8 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
            ib.snapEnabled
              ? 'bg-[#D7FF00]/15 border-[#D7FF00]/45 text-[#D7FF00]'
              : 'bg-zinc-950 border-white/10 text-zinc-400'
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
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
              tab === t.id ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TEKS & MASA */}
      {tab === 'text' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Tab (RECAP)</span>
              <input type="text" value={ib.tabText} onChange={(e) => onUpdateStyle({ tabText: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-blue-400" />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Prefix Badge</span>
              <input type="text" value={ib.badgePrefix} onChange={(e) => onUpdateStyle({ badgePrefix: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-blue-400" />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[9px] font-bold uppercase text-zinc-400">Label WWCD</span>
              <input type="text" value={ib.wwcdLabel} onChange={(e) => onUpdateStyle({ wwcdLabel: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] font-semibold text-white focus:outline-none focus:border-blue-400" />
            </label>
          </div>

          {/* Per-match time inputs */}
          <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                Jadual Waktu Match (Kotak Biru)
              </span>
              <button
                type="button"
                onClick={() => onUpdateStyle({ showTimeBox: !ib.showTimeBox })}
                className={`px-2 py-0.5 rounded text-[9px] font-black uppercase cursor-pointer ${
                  ib.showTimeBox ? 'bg-blue-500/25 text-blue-200' : 'bg-zinc-900 text-zinc-500'
                }`}
              >
                {ib.showTimeBox ? 'PAPAR' : 'SEMBUNYI'}
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {matches.slice(0, 8).map((m, idx) => (
                <label key={idx} className="space-y-0.5">
                  <span className="block text-[9px] font-bold uppercase text-zinc-400 truncate">
                    M{idx + 1} · {String(m?.map || 'Erangel').slice(0, 4)}
                  </span>
                  <input
                    type="text"
                    value={ib.matchTimes?.[String(idx)] ?? ''}
                    placeholder="17:15"
                    onChange={(e) =>
                      onUpdateStyle({
                        matchTimes: { ...(ib.matchTimes || {}), [String(idx)]: e.target.value },
                      })
                    }
                    className="w-full h-7 px-1.5 rounded bg-zinc-950 border border-white/15 text-[11px] font-mono font-bold text-white text-center focus:outline-none focus:border-blue-400"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Sidebar texts & media */}
          <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 space-y-2">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              Sidebar Kiri (Gambar &amp; Teks Pilihan)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={ib.sidebarTextTop} placeholder="Teks atas (opsyenal)" onChange={(e) => onUpdateStyle({ sidebarTextTop: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-400" />
              <input type="text" value={ib.sidebarTextBottom} placeholder="Teks bawah (opsyenal)" onChange={(e) => onUpdateStyle({ sidebarTextBottom: e.target.value })} className="w-full h-7 px-2 rounded bg-zinc-950 border border-white/15 text-[11px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-400" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={uploadingKey === 'sidebarArt-0'}
                onClick={() => {
                  uploadTargetRef.current = { kind: 'sidebarArt', idx: 0 };
                  uploadInputRef.current?.click();
                }}
                className="h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/15 text-[10px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" /> Ganti Gambar Sidebar
              </button>
              {ib.sidebarArtUrl !== DEFAULT_SIDEBAR_ART && (
                <button
                  type="button"
                  onClick={() => onUpdateStyle({ sidebarArtUrl: DEFAULT_SIDEBAR_ART })}
                  className="h-7 px-2 rounded-md bg-white/5 text-[10px] font-bold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Asal
                </button>
              )}
              <button
                type="button"
                disabled={uploadingKey === 'sidebarLogo-0'}
                onClick={() => {
                  uploadTargetRef.current = { kind: 'sidebarLogo', idx: 0 };
                  uploadInputRef.current?.click();
                }}
                className="h-7 px-2.5 rounded-md bg-blue-500/20 border border-blue-400/35 text-[10px] font-bold text-blue-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" /> Upload Logo Bawah Kiri
              </button>
            </div>
          </div>

          {/* Custom map art per card */}
          <div className="flex flex-wrap gap-1.5">
            {matches.slice(0, 8).map((m, idx) => (
              <div key={idx} className="inline-flex items-center gap-1 rounded-md bg-zinc-950 border border-white/10 px-2 py-1">
                <span className="text-[10px] font-bold text-zinc-200">M{idx + 1} {String(m?.map || 'Erangel').slice(0, 4)}</span>
                <button
                  type="button"
                  onClick={() => {
                    uploadTargetRef.current = { kind: 'mapArt', idx };
                    uploadInputRef.current?.click();
                  }}
                  title="Upload gambar map custom"
                  className="text-blue-300 hover:text-blue-200 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                </button>
                {ib.customMapArt?.[String(idx)] && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...(ib.customMapArt || {}) };
                      delete next[String(idx)];
                      onUpdateStyle({ customMapArt: next });
                    }}
                    className="text-rose-400 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: WARNA */}
      {tab === 'color' && (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          <div className="flex flex-wrap gap-1.5">
            {IKLAN_BREAKTIME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  const { id: _id, label: _lbl, ...colors } = preset;
                  onUpdateStyle(colors);
                }}
                className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full border border-white/20" style={{ background: preset.tabColor1 }} />
                {preset.label}
              </button>
            ))}
          </div>

          <SurfaceCard title="Tab RECAP" mode={ib.tabMode} onMode={(m) => onUpdateStyle({ tabMode: m })} c1={ib.tabColor1} onC1={(v) => onUpdateStyle({ tabColor1: v })} c2={ib.tabColor2} onC2={(v) => onUpdateStyle({ tabColor2: v })} angle={ib.tabAngle} onAngle={(v) => onUpdateStyle({ tabAngle: v })} extra={
            <div className="grid grid-cols-2 gap-2">
              <MiniColor label="Teks Tab" value={ib.tabTextColor} onChange={(v) => onUpdateStyle({ tabTextColor: v })} />
              <MiniColor label="Border Tab" value={ib.tabBorderColor} onChange={(v) => onUpdateStyle({ tabBorderColor: v })} />
            </div>
          } />

          <SurfaceCard title="Header Kad Match" mode={ib.cardHeaderBgMode} onMode={(m) => onUpdateStyle({ cardHeaderBgMode: m })} c1={ib.cardHeaderBg1} onC1={(v) => onUpdateStyle({ cardHeaderBg1: v })} c2={ib.cardHeaderBg2} onC2={(v) => onUpdateStyle({ cardHeaderBg2: v })} angle={ib.cardHeaderBgAngle} onAngle={(v) => onUpdateStyle({ cardHeaderBgAngle: v })} extra={
            <div className="grid grid-cols-3 gap-2">
              <MiniColor label="M1..M5" value={ib.badgeColor} onChange={(v) => onUpdateStyle({ badgeColor: v })} />
              <MiniColor label="Nama Map" value={ib.cardHeaderTextColor} onChange={(v) => onUpdateStyle({ cardHeaderTextColor: v })} />
              <MiniColor label="Border Kad" value={ib.cardBorderColor} onChange={(v) => onUpdateStyle({ cardBorderColor: v })} />
              <MiniColor label="Border Aktif" value={ib.cardActiveBorderColor} onChange={(v) => onUpdateStyle({ cardActiveBorderColor: v })} />
              <MiniColor label="Outline WWCD" value={ib.wwcdBorderColor} onChange={(v) => onUpdateStyle({ wwcdBorderColor: v })} />
            </div>
          } />

          <SurfaceCard title="Kotak Masa (17:15)" mode={ib.timeBoxBgMode} onMode={(m) => onUpdateStyle({ timeBoxBgMode: m })} c1={ib.timeBoxColor1} onC1={(v) => onUpdateStyle({ timeBoxColor1: v })} c2={ib.timeBoxColor2} onC2={(v) => onUpdateStyle({ timeBoxColor2: v })} angle={ib.timeBoxAngle} onAngle={(v) => onUpdateStyle({ timeBoxAngle: v })} extra={
            <MiniColor label="Teks Masa" value={ib.timeBoxTextColor} onChange={(v) => onUpdateStyle({ timeBoxTextColor: v })} />
          } />

          <SurfaceCard title="Background Sidebar Kiri" mode={ib.sidebarBgMode} onMode={(m) => onUpdateStyle({ sidebarBgMode: m })} c1={ib.sidebarBgColor1} onC1={(v) => onUpdateStyle({ sidebarBgColor1: v })} c2={ib.sidebarBgColor2} onC2={(v) => onUpdateStyle({ sidebarBgColor2: v })} angle={ib.sidebarBgAngle} onAngle={(v) => onUpdateStyle({ sidebarBgAngle: v })} extra={
            <div className="grid grid-cols-3 gap-2 items-end">
              <MiniColor label="Garis Biru" value={ib.sidebarLineColor} onChange={(v) => onUpdateStyle({ sidebarLineColor: v })} />
              <MiniColor label="Garis Emas" value={ib.sidebarAccentLineColor} onChange={(v) => onUpdateStyle({ sidebarAccentLineColor: v })} />
              <MiniSlider label="Opacity BG" value={ib.sidebarBgOpacity} min={0} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ sidebarBgOpacity: v })} />
            </div>
          } />
        </div>
      )}

      {/* TAB 3: FONT & SAIZ */}
      {tab === 'font' && (
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">Tab RECAP</span>
            <FontSelect label="Font" value={ib.tabFont} onChange={(v) => onUpdateStyle({ tabFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz Teks" value={ib.tabSizePx} min={22} max={68} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ tabSizePx: v })} />
              <MiniSlider label="Condong (Skew)" value={ib.tabSkewDeg} min={-24} max={24} fmt={(v) => `${v}°`} onChange={(v) => onUpdateStyle({ tabSkewDeg: v })} />
            </div>
          </div>

          <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-200">Kad Match &amp; Sidebar</span>
            <FontSelect label="Font Kad" value={ib.cardFont} onChange={(v) => onUpdateStyle({ cardFont: v })} />
            <div className="grid grid-cols-2 gap-2">
              <MiniSlider label="Saiz M1..M5" value={ib.badgeSizePx} min={14} max={36} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ badgeSizePx: v })} />
              <MiniSlider label="Saiz Map" value={ib.mapSizePx} min={12} max={32} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ mapSizePx: v })} />
              <MiniSlider label="Saiz Masa" value={ib.timeSizePx} min={12} max={30} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ timeSizePx: v })} />
              <MiniSlider label="Tinggi Strip" value={ib.stripHeightPx} min={150} max={320} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ stripHeightPx: v })} />
              <MiniSlider label="Lebar Sidebar" value={ib.sidebarWidthPx} min={200} max={520} step={4} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ sidebarWidthPx: v })} />
              <MiniSlider label="Tinggi Art %" value={ib.sidebarArtHeightPct} min={40} max={96} fmt={(v) => `${v}%`} onChange={(v) => onUpdateStyle({ sidebarArtHeightPct: v })} />
              <MiniSlider label="Saiz Logo WWCD" value={ib.wwcdLogoSizePx} min={40} max={120} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ wwcdLogoSizePx: v })} />
              <MiniSlider label="Gelap Selesai" value={ib.completedDimOpacity} min={0.25} max={0.9} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onUpdateStyle({ completedDimOpacity: v })} />
              <MiniSlider label="Jarak Kad" value={ib.cardGapPx} min={0} max={20} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ cardGapPx: v })} />
              <MiniSlider label="Border Kad" value={ib.cardBorderPx} min={0} max={6} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ cardBorderPx: v })} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUSUNAN & TOGGLES */}
      {tab === 'layout' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <MiniSlider label="Saiz Semua" value={ib.scale} min={0.45} max={1.35} step={0.01} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => onUpdateStyle({ scale: v })} />
            <MiniSlider label="Posisi X" value={ib.offsetX} min={-600} max={600} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ offsetX: v })} />
            <MiniSlider label="Posisi Y" value={ib.offsetY} min={-400} max={400} step={2} fmt={(v) => `${v}px`} onChange={(v) => onUpdateStyle({ offsetY: v })} />
          </div>
          <button type="button" onClick={() => onUpdateStyle({ offsetX: 0, offsetY: 0 })} className="w-full h-7 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer">
            <AlignCenterHorizontal className="w-3.5 h-3.5" /> Tengahkan Semua (X: 0, Y: 0)
          </button>
          <div className="grid grid-cols-3 gap-2">
            <MiniSlider label="Had Kad" value={ib.maxCards} min={0} max={8} fmt={(v) => (v === 0 ? 'Auto' : `${v}`)} onChange={(v) => onUpdateStyle({ maxCards: v })} />
            <MiniSlider label="Tempoh Anim" value={ib.animDurationScale} min={0.4} max={2} step={0.05} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => onUpdateStyle({ animDurationScale: v })} />
            <MiniSlider label="Stagger Kad" value={ib.cardStaggerMs} min={20} max={160} fmt={(v) => `${v}ms`} onChange={(v) => onUpdateStyle({ cardStaggerMs: v })} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              ['showSidebar', 'Sidebar'],
              ['showSidebarArt', 'Art Sidebar'],
              ['showSidebarLogo', 'Logo Sidebar'],
              ['showDividerLines', 'Garis Divider'],
              ['showTab', 'Tab RECAP'],
              ['showTimeBox', 'Kotak Masa'],
              ['dimCompletedMatches', 'Malap Selesai'],
              ['showWwcdOverlay', 'Logo WWCD'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => onUpdateStyle({ [k]: !ib[k] })}
                className={`h-7 px-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  ib[k] ? 'bg-blue-500/20 border-blue-400/40 text-blue-200' : 'bg-zinc-950 border-white/10 text-zinc-500'
                }`}
              >
                {lbl}: {ib[k] ? 'ON' : 'OFF'}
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
