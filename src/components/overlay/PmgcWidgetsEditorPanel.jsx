import React, { useEffect, useRef, useState } from 'react';
import UmSlider from './UmSlider';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import {
  DEFAULT_OVERLAY_WIDGETS,
  OVERLAY_WIDGET_KEYS,
  OVERLAY_WIDGET_META,
  WIDGET_SAMPLE_EVENTS,
  buildThemeFromSideRanking,
  buildTop4GradientCss,
  flushOverlayWidgetsSync,
  getContrastTextColor,
  mergeOverlayWidgets,
  normalizeGradStops,
  shadeHex,
  TOP4_STOCK_TEMPLATES,
} from '../../broadcast/components/overlayWidgetsConfig';

const TOP4_GRADIENT_PRESETS = [
  {
    label: 'Ice → Ember',
    angle: 100,
    type: 'linear',
    stops: [
      { color: '#67E8F9', pos: 0, opacity: 1 },
      { color: '#3B82F6', pos: 45, opacity: 1 },
      { color: '#EA580C', pos: 100, opacity: 1 },
    ],
  },
  {
    label: 'Cyber Neon',
    angle: 115,
    type: 'linear',
    stops: [
      { color: '#06B6D4', pos: 0, opacity: 1 },
      { color: '#6366F1', pos: 52, opacity: 1 },
      { color: '#EC4899', pos: 100, opacity: 1 },
    ],
  },
  {
    label: 'Gold Royal',
    angle: 135,
    type: 'linear',
    stops: [
      { color: '#FDE047', pos: 0, opacity: 1 },
      { color: '#D97706', pos: 55, opacity: 1 },
      { color: '#451A03', pos: 100, opacity: 1 },
    ],
  },
  {
    label: 'Crimson Dark',
    angle: 120,
    type: 'linear',
    stops: [
      { color: '#DC2626', pos: 0, opacity: 1 },
      { color: '#7F1D1D', pos: 60, opacity: 1 },
      { color: '#09090B', pos: 100, opacity: 1 },
    ],
  },
  {
    label: 'Emerald',
    angle: 110,
    type: 'linear',
    stops: [
      { color: '#34D399', pos: 0, opacity: 1 },
      { color: '#047857', pos: 58, opacity: 1 },
      { color: '#022C22', pos: 100, opacity: 1 },
    ],
  },
  {
    label: 'Obsidian',
    angle: 180,
    type: 'linear',
    stops: [
      { color: '#3F3F46', pos: 0, opacity: 1 },
      { color: '#18181B', pos: 50, opacity: 1 },
      { color: '#09090B', pos: 100, opacity: 1 },
    ],
  },
];

const GRAD_ANGLE_CHIPS = [0, 90, 115, 135, 180, 270];

export function getGradTargetOptions(widgetKey) {
  if (widgetKey === 'top4Endgame') {
    return [
      { id: 'left', label: 'Kiri' },
      { id: 'right', label: 'Kanan' },
      { id: 'both', label: 'Kedua' },
    ];
  }
  if (widgetKey === 'statusPill') {
    return [
      { id: 'left', label: 'Badge' },
      { id: 'right', label: 'Bar' },
      { id: 'both', label: 'Kedua' },
    ];
  }
  if (widgetKey === 'liveSidebar') {
    return [
      { id: 'left', label: 'Header' },
      { id: 'right', label: 'Baris' },
      { id: 'both', label: 'Kedua' },
    ];
  }
  if (widgetKey === 'throneCrown') {
    return [
      { id: 'wing', label: 'Logo' },
      { id: 'body', label: 'Data' },
      { id: 'bar', label: 'Bar' },
      { id: 'all', label: 'Semua' },
    ];
  }
  return [
    { id: 'body', label: 'Badan' },
    { id: 'wing', label: 'Sayap' },
    { id: 'bar', label: 'Bar' },
    { id: 'all', label: 'Semua' },
  ];
}

export function GradientStudio({
  style,
  patchWidget,
  targetOptions,
  defaultTarget = 'body',
  onApplyAll,
  applyAllDone = false,
}) {
  const trackRef = useRef(null);
  const draggingIdxRef = useRef(-1);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const stops =
    Array.isArray(style.gradStops) && style.gradStops.length >= 2
      ? normalizeGradStops(style.gradStops)
      : [
          { color: style.accentColor || '#250B3B', pos: 0, opacity: 1 },
          { color: style.bgColor2 || shadeHex(style.accentColor || '#250B3B', 0.55), pos: 100, opacity: 1 },
        ];
  const safeSel = Math.min(selectedIdx, stops.length - 1);
  const curStop = stops[safeSel];
  const [hexDraft, setHexDraft] = useState(curStop.color.toUpperCase());
  useEffect(() => {
    setHexDraft(curStop.color.toUpperCase());
  }, [curStop.color, safeSel]);
  const previewCss = buildTop4GradientCss({ ...style, gradStops: stops }, { forceGradientOnly: true });
  const activeTarget = style.gradTarget || defaultTarget;

  const commitStops = (nextStops, immediate = false) => {
    const clean = nextStops
      .slice(0, 5)
      .map((s) => ({ ...s, pos: Math.max(0, Math.min(100, Math.round(s.pos))) }));
    patchWidget({ gradStops: clean }, immediate);
  };

  const posFromClientX = (clientX) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 50;
    return Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)));
  };

  const handleTrackClick = (e) => {
    if (stops.length >= 5) return;
    if (e.target !== e.currentTarget) return;
    const pos = posFromClientX(e.clientX);
    const baseColor = curStop?.color || '#FFFFFF';
    const next = [...stops, { color: baseColor, pos, opacity: 1 }].sort((a, b) => a.pos - b.pos);
    const newIdx = next.findIndex((s) => s.pos === pos && s.color === baseColor);
    setSelectedIdx(newIdx >= 0 ? newIdx : next.length - 1);
    commitStops(next, true);
  };

  const handleHandlePointerDown = (idx, e) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    draggingIdxRef.current = idx;
    setSelectedIdx(idx);
  };

  const handleHandlePointerMove = (e) => {
    const idx = draggingIdxRef.current;
    if (idx < 0) return;
    const nextPos = posFromClientX(e.clientX);
    const next = stops.map((s, i) => (i === idx ? { ...s, pos: nextPos } : s));
    commitStops(next, false);
  };

  const handleHandlePointerUp = (e) => {
    if (draggingIdxRef.current < 0) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    draggingIdxRef.current = -1;
    const sorted = [...stops].sort((a, b) => a.pos - b.pos);
    commitStops(sorted, true);
    flushOverlayWidgetsSync();
  };

  const updateStop = (patch, immediate = false) => {
    const next = stops.map((s, i) => (i === safeSel ? { ...s, ...patch } : s));
    commitStops(next, immediate);
  };

  const removeStop = () => {
    if (stops.length <= 2) return;
    const next = stops.filter((_, i) => i !== safeSel);
    setSelectedIdx(Math.max(0, safeSel - 1));
    commitStops(next, true);
  };

  const reverseStops = () => {
    const next = stops
      .map((s) => ({ ...s, pos: 100 - s.pos }))
      .sort((a, b) => a.pos - b.pos);
    commitStops(next, true);
  };

  const distributeStops = () => {
    const next = stops.map((s, i) => ({
      ...s,
      pos: Math.round((i / Math.max(1, stops.length - 1)) * 100),
    }));
    commitStops(next, true);
  };

  const applyAutoContrast = () => {
    const baseHex = stops[0]?.color || style.accentColor || '#250B3B';
    const nextTxt = getContrastTextColor(baseHex);
    patchWidget({ badgeTextColor: nextTxt }, true);
  };

  return (
    <div className="pt-2.5 border-t border-white/[0.06] space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-semibold text-zinc-100">Gradient Studio</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={applyAutoContrast}
            title="Auto warna teks hitam/putih ikut kecerahan gradient"
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
          >
            Kontras
          </button>
          <button
            type="button"
            onClick={reverseStops}
            title="Songsangkan arah warna"
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
          >
            ⇄ Balik
          </button>
          <button
            type="button"
            onClick={distributeStops}
            title="Ratakan jarak semua stop"
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
          >
            Ratakan
          </button>
          <button
            type="button"
            onClick={() =>
              patchWidget(
                { gradStops: [], gradAngle: 115, gradType: 'linear', gradTarget: defaultTarget, surfaceStyle: 'faceted' },
                true
              )
            }
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-300 cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Surface Style + Target Zone */}
      <div className="space-y-1.5">
        <div className="flex p-0.5 rounded-lg bg-[#0A0A0C] gap-0.5">
          {[
            { id: 'solid', label: 'Solid' },
            { id: 'gradient', label: 'Grad' },
            { id: 'faceted', label: 'Facet' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => patchWidget({ surfaceStyle: opt.id }, true)}
              className={`flex-1 py-1 rounded-md text-[10px] font-bold cursor-pointer transition ${
                (style.surfaceStyle || 'faceted') === opt.id
                  ? 'bg-[#D7FF00] text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex p-0.5 rounded-lg bg-[#0A0A0C] gap-0.5">
          {targetOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => patchWidget({ gradTarget: opt.id }, true)}
              className={`flex-1 py-1 rounded-md text-[10px] font-bold cursor-pointer transition ${
                activeTarget === opt.id
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Multi-Stop Gradient Bar */}
      <div className="space-y-1">
        <div
          ref={trackRef}
          onClick={handleTrackClick}
          onPointerMove={handleHandlePointerMove}
          onPointerUp={handleHandlePointerUp}
          title={stops.length < 5 ? 'Klik bar untuk tambah stop warna (maks 5), seret pin untuk ubah posisi' : 'Seret pin untuk ubah posisi warna'}
          className="relative h-7 rounded-lg cursor-crosshair select-none touch-none ring-1 ring-white/15"
          style={{ background: previewCss }}
        >
          {stops.map((s, idx) => {
            const active = idx === safeSel;
            return (
              <button
                key={`${idx}-${s.pos}`}
                type="button"
                aria-label={`Stop ${idx + 1} (${s.pos}%)`}
                onPointerDown={(e) => handleHandlePointerDown(idx, e)}
                style={{ left: `${s.pos}%`, backgroundColor: s.color }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-7 rounded-full border-2 shadow-lg cursor-ew-resize transition-transform ${
                  active ? 'border-[#D7FF00] scale-110 z-20' : 'border-white/90 z-10 hover:scale-105'
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-zinc-500">
          <span>{stops.length}/5 stop · klik bar tambah warna</span>
          <span>Stop #{safeSel + 1}: {curStop.pos}%</span>
        </div>
      </div>

      {/* Selected Stop Inspector (flat single row + opacity slider) */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            aria-label="Warna stop dipilih"
            value={curStop.color}
            onChange={(e) => updateStop({ color: e.target.value }, false)}
            className="w-8 h-7 rounded bg-transparent border border-white/15 cursor-pointer shrink-0"
          />
          <input
            type="text"
            aria-label="Kod hex stop"
            value={hexDraft}
            maxLength={7}
            onChange={(e) => {
              const v = e.target.value.toUpperCase();
              setHexDraft(v);
              if (/^#[0-9A-F]{6}$/.test(v.trim())) updateStop({ color: v.trim() }, true);
            }}
            onBlur={() => setHexDraft(curStop.color.toUpperCase())}
            className="w-20 bg-[#0A0A0C] border border-white/[0.10] rounded-md px-2 py-1 text-[10px] font-mono font-bold text-white uppercase focus:outline-none focus:border-[#D7FF00]"
          />
          <div className="flex-1 min-w-0">
            <SliderRow
              label="Posisi"
              value={curStop.pos}
              min={0}
              max={100}
              displayValue={`${curStop.pos}%`}
              onChange={(val) => updateStop({ pos: val }, false)}
            />
          </div>
          {stops.length > 2 && (
            <button
              type="button"
              onClick={removeStop}
              aria-label="Buang stop warna"
              title="Buang stop"
              className="w-7 h-7 rounded-md bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-xs font-bold shrink-0 cursor-pointer"
            >
              ×
            </button>
          )}
        </div>
        <SliderRow
          label="Opacity Stop"
          value={curStop.opacity ?? 1}
          min={0}
          max={1}
          step={0.01}
          displayValue={`${Math.round((curStop.opacity ?? 1) * 100)}%`}
          onChange={(val) => updateStop({ opacity: Number(val.toFixed(2)) }, false)}
        />
      </div>

      {/* Type (Linear/Radial) + Angle */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <div className="flex p-0.5 rounded-lg bg-[#0A0A0C] gap-0.5 shrink-0">
            {[
              { id: 'linear', label: 'Linear' },
              { id: 'radial', label: 'Radial' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => patchWidget({ gradType: t.id }, true)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition ${
                  (style.gradType || 'linear') === t.id
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {(style.gradType || 'linear') === 'linear' && (
            <div className="flex-1 min-w-0">
              <SliderRow
                label="Sudut"
                value={style.gradAngle ?? 115}
                min={0}
                max={360}
                displayValue={`${style.gradAngle ?? 115}°`}
                onChange={(val) => patchWidget({ gradAngle: val }, false)}
              />
            </div>
          )}
        </div>
        {(style.gradType || 'linear') === 'linear' && (
          <div className="grid grid-cols-6 gap-1">
            {GRAD_ANGLE_CHIPS.map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => patchWidget({ gradAngle: deg }, true)}
                className={`py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition ${
                  (style.gradAngle ?? 115) === deg
                    ? 'bg-[#D7FF00] text-zinc-950'
                    : 'bg-[#0A0A0C] text-zinc-400 hover:text-white'
                }`}
              >
                {deg}°
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Pro Gradient Presets */}
      <div className="grid grid-cols-3 gap-1.5">
        {TOP4_GRADIENT_PRESETS.map((gp) => (
          <button
            key={gp.label}
            type="button"
            onClick={() =>
              patchWidget(
                {
                  surfaceStyle: style.surfaceStyle === 'solid' ? 'gradient' : style.surfaceStyle || 'faceted',
                  gradType: gp.type,
                  gradAngle: gp.angle,
                  gradStops: gp.stops,
                },
                true
              )
            }
            className="group relative h-7 rounded-md overflow-hidden ring-1 ring-white/15 hover:ring-[#D7FF00] transition cursor-pointer"
            style={{
              background: `linear-gradient(${gp.angle}deg, ${gp.stops.map((s) => `${s.color} ${s.pos}%`).join(', ')})`,
            }}
            title={gp.label}
          >
            <span className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/10 text-[9px] font-bold text-white drop-shadow">
              {gp.label}
            </span>
          </button>
        ))}
      </div>

      {typeof onApplyAll === 'function' && (
        <button
          type="button"
          onClick={onApplyAll}
          className={`w-full py-1.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
            applyAllDone
              ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40'
              : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100'
          }`}
        >
          {applyAllDone ? '✓ Style disalin ke semua banner' : 'Apply Style ke Semua Banner'}
        </button>
      )}
    </div>
  );
}

const ACCENT_PRESETS = [
  { label: 'Ungu', hex: '#250B3B' },
  { label: 'Biru Gelap', hex: '#0F172A' },
  { label: 'Merah', hex: '#7F1D1D' },
  { label: 'Hijau', hex: '#064E3B' },
  { label: 'Emas Gelap', hex: '#78350F' },
  { label: 'Hitam', hex: '#18181B' },
];

const ALIGN_OPTIONS = [
  { id: 'left', label: 'Kiri' },
  { id: 'center', label: 'Tengah' },
  { id: 'right', label: 'Kanan' },
];

function SwatchBox({ label, value, onChange, ariaLabel }) {
  const safeVal = /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : '#0B0D12';
  return (
    <label className="flex flex-col items-center gap-1 rounded-md bg-[#0A0A0C] border border-white/[0.08] px-1.5 py-1.5 cursor-pointer hover:border-white/25 transition">
      <input
        type="color"
        aria-label={ariaLabel || label}
        value={safeVal}
        onChange={(e) => onChange(e.target.value)}
        className="w-7 h-5 rounded bg-transparent border-0 cursor-pointer"
      />
      <span className="text-[10px] font-bold text-zinc-300 truncate max-w-full">{label}</span>
    </label>
  );
}

function SliderRow({ label, value, min, max, step = 1, displayValue, onChange, ariaLabel }) {
  return (
    <div
      onPointerUp={flushOverlayWidgetsSync}
      onKeyUp={flushOverlayWidgetsSync}
    >
      <UmSlider
        label={label}
        ariaLabel={ariaLabel || label}
        valueText={displayValue}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/**
 * Full customizer Inspector matching `Teks Live · In-Game Standings`:
 * position/scale/opacity, theme presets, per-zone colors, box padding/borders,
 * typography, alignment, and per-section Reset buttons.
 */
export default function PmgcWidgetsEditorPanel({
  overlayWidgets,
  standings,
  selectedWidgetKey,
  onSelectWidgetKey,
  pinnedWidgetKey,
  onTogglePinWidget,
  onTestTrigger,
  onChangeWidgets,
  singleLayerMode = false,
  titleOverride = null,
}) {
  const [applyAllDone, setApplyAllDone] = useState(false);
  const widgets = mergeOverlayWidgets(overlayWidgets);
  const activeKey = OVERLAY_WIDGET_KEYS.includes(selectedWidgetKey)
    ? selectedWidgetKey
    : 'top4Endgame';
  const meta = OVERLAY_WIDGET_META[activeKey];
  const style = widgets[activeKey];
  const defStyle = DEFAULT_OVERLAY_WIDGETS[activeKey];
  const isPinned = pinnedWidgetKey === activeKey;
  const isBanner = meta.kind === 'banner';
  const isTop4 = activeKey === 'top4Endgame';
  const isCrown = activeKey === 'throneCrown';
  const hasDualFonts =
    activeKey === 'top4Endgame' || activeKey === 'statusPill' || activeKey === 'liveSidebar';
  const gradTargetOptions = getGradTargetOptions(activeKey);
  const defaultGradTarget = defStyle.gradTarget || (isTop4 ? 'left' : isCrown ? 'wing' : 'body');

  const accentHex = isCrown ? style.accentColor || style.crownColor : style.accentColor;
  const curAccentLower = String(accentHex || '').toLowerCase();

  const patchWidget = (patch, immediateRemote = true) => {
    const next = mergeOverlayWidgets({
      ...widgets,
      [activeKey]: { ...style, ...patch },
    });
    onChangeWidgets(next, immediateRemote);
  };

  const handleApplyStyleToAll = () => {
    const nextMap = { ...widgets };
    const shared = {
      surfaceStyle: style.surfaceStyle || 'faceted',
      gradType: style.gradType || 'linear',
      gradAngle: style.gradAngle ?? 115,
      gradStops: Array.isArray(style.gradStops) ? style.gradStops : [],
      accentColor: style.accentColor,
      bgColor2: style.bgColor2,
      badgeBgColor: style.badgeBgColor || '',
      wingBgColor: style.wingBgColor || '',
      barBgColor: style.barBgColor || '',
      borderColor: style.borderColor,
      borderOpacity: style.borderOpacity,
    };
    for (const key of OVERLAY_WIDGET_KEYS) {
      if (key === activeKey) continue;
      nextMap[key] = { ...nextMap[key], ...shared };
    }
    onChangeWidgets(mergeOverlayWidgets(nextMap), true);
    setApplyAllDone(true);
    window.setTimeout(() => setApplyAllDone(false), 1800);
  };

  const handleResetStyle = () => {
    const next = mergeOverlayWidgets({
      ...widgets,
      [activeKey]: { ...defStyle },
    });
    onChangeWidgets(next, true);
  };

  const handleSyncFromSideRanking = () => {
    const synced = buildThemeFromSideRanking(standings, widgets);
    onChangeWidgets(synced, true);
  };

  return (
    <div className="rounded-xl bg-[#0A0A0C] border border-white/[0.10] p-3.5 space-y-3">
      {/* Header matching `Teks Live · In-Game Standings` */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-white truncate">
          {titleOverride || meta.label}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {(isBanner || isTop4) && (
            <button
              type="button"
              onClick={() =>
                onTestTrigger(
                  isTop4 ? { eventType: 'TOP4_INTRO' } : WIDGET_SAMPLE_EVENTS[activeKey]
                )
              }
              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white cursor-pointer"
            >
              Test
            </button>
          )}
          <button
            type="button"
            aria-pressed={isPinned}
            onClick={() => onTogglePinWidget(isPinned ? null : activeKey)}
            className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
              isPinned
                ? 'bg-[#D7FF00] text-zinc-950'
                : 'bg-white/10 hover:bg-white/20 text-zinc-200'
            }`}
          >
            {isPinned ? 'Unpin' : 'Pin OBS'}
          </button>
          <button
            type="button"
            onClick={handleResetStyle}
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-zinc-300 cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Optional selector only when not mounted inside a single SOURCES layer */}
      {!singleLayerMode && (
        <div className="grid grid-cols-4 gap-1">
          {OVERLAY_WIDGET_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onSelectWidgetKey?.(key)}
              className={`px-1.5 py-1 rounded text-[10px] font-bold cursor-pointer truncate ${
                key === activeKey
                  ? 'bg-[#D7FF00] text-zinc-950'
                  : 'bg-[#121216] text-zinc-400 hover:text-white'
              }`}
            >
              {OVERLAY_WIDGET_META[key].shortLabel}
            </button>
          ))}
        </div>
      )}

      {/* 1. Saiz & Posisi */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3">
          <SliderRow
            label="Saiz"
            value={style.scale}
            min={0.5}
            max={1.8}
            step={0.05}
            displayValue={`${Math.round(style.scale * 100)}%`}
            onChange={(val) => patchWidget({ scale: Number(val.toFixed(2)) }, false)}
          />
          <SliderRow
            label="Opacity"
            value={isCrown ? style.opacity ?? style.bgOpacity : style.bgOpacity}
            min={0.1}
            max={1}
            step={0.05}
            displayValue={`${Math.round((isCrown ? style.opacity ?? style.bgOpacity : style.bgOpacity) * 100)}%`}
            onChange={(val) => {
              const v = Number(val.toFixed(2));
              patchWidget(isCrown ? { bgOpacity: v, opacity: v } : { bgOpacity: v }, false);
            }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SliderRow
            label="Posisi X"
            value={style.x}
            min={-1920}
            max={1920}
            step={5}
            displayValue={`${style.x}px`}
            onChange={(val) => patchWidget({ x: val }, false)}
          />
          <SliderRow
            label="Posisi Y"
            value={style.y}
            min={-1080}
            max={1080}
            step={5}
            displayValue={`${style.y}px`}
            onChange={(val) => patchWidget({ y: val }, false)}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-zinc-400">
            {isCrown
              ? 'Auto-trigger 1× bila baki pasukan turun >15 → ≤15 (kill tertinggi > 0).'
              : 'Seret terus kotak di Stage untuk pindah atau tarik bucu untuk saiz'}
          </span>
          <button
            type="button"
            onClick={() =>
              patchWidget(
                {
                  x: 0,
                  y: 0,
                  scale: 1,
                  bgOpacity: defStyle.bgOpacity,
                  ...(isCrown ? { opacity: defStyle.opacity ?? 0.98 } : {}),
                },
                true
              )
            }
            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-zinc-200 cursor-pointer shrink-0"
          >
            Reset Posisi
          </button>
        </div>

        {isTop4 && (
          <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-200">Preset Susun Atur</span>
              <button
                type="button"
                onClick={() =>
                  patchWidget(
                    {
                      layoutPreset: 'preset2',
                      bgColor: '#162F35',
                      accentColor: '#2EE5CE',
                      bgColor2: '#1BC4B0',
                      leaderBarColor: '#5CE65C',
                      badgeTextColor: '#0A0A0C',
                      winTextColor: '#0A0A0C',
                      surfaceStyle: 'solid',
                      borderRadius: 0,
                      bgOpacity: 0.96,
                    },
                    true
                  )
                }
                className="px-2 py-0.5 rounded-full bg-teal-400/15 hover:bg-teal-400/25 border border-teal-400/35 text-[9px] font-bold text-teal-200 cursor-pointer"
                title="Guna gaya warna teal & hijau asal untuk Preset 2"
              >
                Warna PMGC
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-black/50 border border-white/[0.08]">
              {TOP4_STOCK_TEMPLATES.map((tpl) => {
                const active = (style.layoutPreset || 'preset1') === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => patchWidget(tpl.patch, true)}
                    className={`h-8 rounded-md text-[10px] font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#D7FF00] text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Warna & Gradient (flat Ultramock sections, no nested heavy cards) */}
      <div className="pt-2.5 border-t border-white/[0.08] space-y-3">
            {/* Tema Warna Utama */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">Tema Warna Utama</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase text-zinc-400">
                    {style.accentColor}
                  </span>
                  <button
                    type="button"
                    onClick={handleSyncFromSideRanking}
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
                  >
                    Ikut Side Ranking
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  type="color"
                  aria-label="Warna utama layer"
                  value={style.accentColor}
                  onChange={(e) =>
                    patchWidget(
                      {
                        accentColor: e.target.value,
                        badgeBgColor: '',
                        badgeTextColor: '',
                        ...(isCrown ? { crownColor: e.target.value } : {}),
                      },
                      false
                    )
                  }
                  className="w-8 h-7 rounded bg-transparent border border-white/15 cursor-pointer shrink-0"
                />
                {ACCENT_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.label}
                    onClick={() =>
                      patchWidget(
                        {
                          accentColor: p.hex,
                          badgeBgColor: '',
                          badgeTextColor: '',
                          ...(isCrown ? { crownColor: p.hex } : {}),
                        },
                        true
                      )
                    }
                    className={`w-6 h-6 rounded-md border transition cursor-pointer ${
                      curAccentLower === p.hex.toLowerCase()
                        ? 'border-[#D7FF00] scale-110'
                        : 'border-white/20 hover:border-white/60'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                ))}
              </div>
            </div>

            {/* Warna Kotak Baris (per-zon) */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  {isBanner ? 'Warna Zon (Utama / Data / Sayap / Bar)' : 'Warna Kotak (Label / Data / Garis)'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patchWidget(
                      {
                        bgColor: defStyle.bgColor,
                        bgColor2: defStyle.bgColor2,
                        badgeBgColor: '',
                        wingBgColor: '',
                        barBgColor: defStyle.barBgColor,
                        borderColor: '#FFFFFF',
                        ...(isTop4 ? { headerBgColor: '#090B10', leaderBarColor: defStyle.leaderBarColor } : {}),
                        ...(isCrown ? { crownColor: defStyle.crownColor } : {}),
                      },
                      true
                    )
                  }
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
                >
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <SwatchBox
                  label={isBanner ? 'Utama' : 'Label'}
                  value={style.badgeBgColor || style.accentColor}
                  onChange={(val) =>
                    patchWidget(
                      isBanner ? { accentColor: val, badgeBgColor: val } : { badgeBgColor: val },
                      false
                    )
                  }
                />
                <SwatchBox
                  label="Data"
                  value={style.bgColor}
                  onChange={(val) => patchWidget({ bgColor: val }, false)}
                />
                {isBanner ? (
                  <>
                    <SwatchBox
                      label={isCrown ? 'Panel Logo' : 'Sayap'}
                      value={style.wingBgColor || style.accentColor}
                      onChange={(val) => patchWidget({ wingBgColor: val }, false)}
                    />
                    <SwatchBox
                      label="Wipe / Bar"
                      value={
                        (style.animStyle === 'flare' || style.animStyle === 'unstoppable' || activeKey === 'mostKillLeader' || isCrown) &&
                        (!style.barBgColor || style.barBgColor.toUpperCase() === '#090B10')
                          ? '#FF6B00'
                          : style.barBgColor || defStyle.barBgColor || '#FF6B00'
                      }
                      onChange={(val) => patchWidget({ barBgColor: val }, false)}
                    />
                  </>
                ) : (
                  <>
                    <SwatchBox
                      label="Garis"
                      value={style.borderColor || '#FFFFFF'}
                      onChange={(val) => patchWidget({ borderColor: val }, false)}
                    />
                    {isTop4 ? (
                      <SwatchBox
                        label="Header"
                        value={style.headerBgColor || '#090B10'}
                        onChange={(val) => patchWidget({ headerBgColor: val }, false)}
                      />
                    ) : (
                      <SwatchBox
                        label="Accent"
                        value={style.accentColor}
                        onChange={(val) => patchWidget({ accentColor: val }, false)}
                      />
                    )}
                  </>
                )}
              </div>
              {isBanner && (
                <div className="grid grid-cols-3 gap-1.5">
                  <SwatchBox
                    label="Accent 2"
                    value={style.bgColor2 || shadeHex(style.accentColor, 0.55)}
                    onChange={(val) => patchWidget({ bgColor2: val }, false)}
                  />
                  <SwatchBox
                    label="Garis"
                    value={style.borderColor || '#FFFFFF'}
                    onChange={(val) => patchWidget({ borderColor: val }, false)}
                  />
                  {isCrown ? (
                    <SwatchBox
                      label="Mahkota"
                      value={style.crownColor || style.accentColor}
                      onChange={(val) => patchWidget({ crownColor: val }, false)}
                    />
                  ) : (
                    <SwatchBox
                      label="Teks"
                      value={style.textColor}
                      onChange={(val) => patchWidget({ textColor: val }, false)}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Unified Designer Gradient Studio (ALL banners & widgets!) */}
            <GradientStudio
              style={style}
              patchWidget={patchWidget}
              targetOptions={gradTargetOptions}
              defaultTarget={defaultGradTarget}
              onApplyAll={handleApplyStyleToAll}
              applyAllDone={applyAllDone}
            />

            {/* Warna Teks */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Warna Teks{isTop4 ? ' (Label / Data / #Rank / Win%)' : ' (Label / Data)'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      patchWidget(
                        {
                          textColor: '#FFFFFF',
                          badgeTextColor: '#FFFFFF',
                          ...(isTop4 ? { rankTextColor: '', winTextColor: '' } : {}),
                        },
                        true
                      )
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-white cursor-pointer"
                  >
                    Putih
                  </button>
                  <button
                    type="button"
                    onClick={() => patchWidget({ badgeTextColor: '#09090B' }, true)}
                    className="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 text-[9px] font-bold text-amber-200 cursor-pointer"
                  >
                    Hitam (Label)
                  </button>
                </div>
              </div>
              <div className={`grid gap-1.5 ${isTop4 ? 'grid-cols-4' : 'grid-cols-2'}`}>
                <SwatchBox
                  label="Label"
                  value={style.badgeTextColor || '#FFFFFF'}
                  onChange={(val) => patchWidget({ badgeTextColor: val }, false)}
                />
                <SwatchBox
                  label="Data"
                  value={style.textColor}
                  onChange={(val) => patchWidget({ textColor: val }, false)}
                />
                {isTop4 && (
                  <>
                    <SwatchBox
                      label="#Rank"
                      value={style.rankTextColor || style.badgeTextColor || '#FFFFFF'}
                      onChange={(val) => patchWidget({ rankTextColor: val }, false)}
                    />
                    <SwatchBox
                      label="Win%"
                      value={style.winTextColor || style.badgeTextColor || '#FFFFFF'}
                      onChange={(val) => patchWidget({ winTextColor: val }, false)}
                    />
                  </>
                )}
              </div>
              {isTop4 && (
                <div className="grid grid-cols-2 gap-1.5">
                  <SwatchBox
                    label="Leader / Helmet"
                    value={style.leaderBarColor}
                    onChange={(val) => patchWidget({ leaderBarColor: val }, false)}
                  />
                  <SwatchBox
                    label="Last Man"
                    value={style.lastManColor}
                    onChange={(val) => patchWidget({ lastManColor: val }, false)}
                  />
                </div>
              )}
            </div>

            {/* 3. Teks & Sizing (HUD Top 4 extra designer sliders included!) */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  {isTop4 ? 'Font & Sizing (Logo / TAG / #Rank / Win%)' : 'Jenis Font'}
                </span>
                {isTop4 && (
                  <button
                    type="button"
                    onClick={() =>
                      patchWidget(
                        { logoSize: 28, fontSize: 18, numberFontSize: 11, subFontSize: 9, rankWinGap: 2 },
                        true
                      )
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
                  >
                    Reset Saiz
                  </button>
                )}
              </div>
              {hasDualFonts ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Display Font"
                    value={style.displayFont}
                    onChange={(e) => patchWidget({ displayFont: e.target.value }, true)}
                    className="w-full min-w-0 bg-[#0A0A0C] border border-white/[0.10] rounded-lg px-2 py-1.5 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
                  >
                    {OVERLAY_FONT_PRESETS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Number Font"
                    value={style.numberFont}
                    onChange={(e) => patchWidget({ numberFont: e.target.value }, true)}
                    className="w-full min-w-0 bg-[#0A0A0C] border border-white/[0.10] rounded-lg px-2 py-1.5 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
                  >
                    {OVERLAY_FONT_PRESETS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <select
                  aria-label="Jenis Font"
                  value={style.fontFamily}
                  onChange={(e) => patchWidget({ fontFamily: e.target.value }, true)}
                  className="w-full min-w-0 bg-[#0A0A0C] border border-white/[0.10] rounded-lg px-2 py-1.5 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
                >
                  {OVERLAY_FONT_PRESETS.map((f) => (
                    <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                      {f.label}
                    </option>
                  ))}
                </select>
              )}

              <SliderRow
                label={isTop4 ? 'Saiz Nama Team (TAG)' : 'Saiz Font'}
                value={style.fontSize}
                min={10}
                max={48}
                displayValue={`${style.fontSize}px`}
                onChange={(val) => patchWidget({ fontSize: val }, false)}
              />

              {isTop4 && (
                <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
                  <SliderRow
                    label="Saiz Logo"
                    value={Number(style.logoSize) > 0 ? Number(style.logoSize) : 28}
                    min={16}
                    max={48}
                    displayValue={`${Number(style.logoSize) > 0 ? Number(style.logoSize) : 28}px`}
                    onChange={(val) => patchWidget({ logoSize: val }, false)}
                  />
                  <SliderRow
                    label="Saiz Flag"
                    value={Number(style.flagSize) > 0 ? Number(style.flagSize) : 26}
                    min={14}
                    max={48}
                    displayValue={`${Number(style.flagSize) > 0 ? Number(style.flagSize) : 26}px`}
                    onChange={(val) => patchWidget({ flagSize: val }, false)}
                  />
                  <SliderRow
                    label="Saiz Helmet"
                    value={Number(style.helmetSize) > 0 ? Number(style.helmetSize) : 20}
                    min={12}
                    max={36}
                    displayValue={`${Number(style.helmetSize) > 0 ? Number(style.helmetSize) : 20}px`}
                    onChange={(val) => patchWidget({ helmetSize: val }, false)}
                  />
                  <SliderRow
                    label="Gap #Rank / Win%"
                    value={Number.isFinite(Number(style.rankWinGap)) ? Number(style.rankWinGap) : 2}
                    min={0}
                    max={10}
                    displayValue={`${Number.isFinite(Number(style.rankWinGap)) ? Number(style.rankWinGap) : 2}px`}
                    onChange={(val) => patchWidget({ rankWinGap: val }, false)}
                  />
                  <SliderRow
                    label="Saiz #Rank"
                    value={Number(style.numberFontSize) > 0 ? Math.min(24, Number(style.numberFontSize)) : 11}
                    min={9}
                    max={24}
                    displayValue={`${Number(style.numberFontSize) > 0 ? Math.min(24, Number(style.numberFontSize)) : 11}px`}
                    onChange={(val) => patchWidget({ numberFontSize: val }, false)}
                  />
                  <SliderRow
                    label="Saiz Win%"
                    value={Number(style.subFontSize) > 0 ? Math.min(20, Number(style.subFontSize)) : 9}
                    min={8}
                    max={20}
                    displayValue={`${Number(style.subFontSize) > 0 ? Math.min(20, Number(style.subFontSize)) : 9}px`}
                    onChange={(val) => patchWidget({ subFontSize: val }, false)}
                  />
                </div>
              )}

              {isBanner && (
                <div className="space-y-1">
                  <span className="block text-[10px] text-zinc-400">Penjajaran Teks</span>
                  <div className="grid grid-cols-3 gap-1">
                    {ALIGN_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchWidget({ textAlign: opt.id }, true)}
                        className={`py-1 rounded text-[10px] font-bold border cursor-pointer transition ${
                          (style.textAlign || 'left') === opt.id
                            ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                            : 'bg-[#0A0A0C] border-white/[0.08] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Bentuk & Garis */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Bentuk &amp; Garis
                </span>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={style.showLogo !== false}
                      onChange={(e) => patchWidget({ showLogo: e.target.checked }, true)}
                      className="accent-[#D7FF00]"
                    />
                    <span>Logo</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      patchWidget(
                        {
                          padX: isTop4 ? 16 : 14,
                          padY: isTop4 ? 12 : 8,
                          borderWidth: 1,
                          borderOpacity: 0.11,
                          borderRadius: 0,
                        },
                        true
                      )
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-zinc-200 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
                <SliderRow
                  label="Padding Kiri/Kanan"
                  value={style.padX ?? 14}
                  min={4}
                  max={48}
                  displayValue={`${style.padX ?? 14}px`}
                  onChange={(val) => patchWidget({ padX: val }, false)}
                />
                <SliderRow
                  label="Padding Atas/Bawah"
                  value={style.padY ?? 8}
                  min={2}
                  max={32}
                  displayValue={`${style.padY ?? 8}px`}
                  onChange={(val) => patchWidget({ padY: val }, false)}
                />
                <SliderRow
                  label="Tebal Garis"
                  value={style.borderWidth ?? 1}
                  min={0}
                  max={6}
                  displayValue={`${style.borderWidth ?? 1}px`}
                  onChange={(val) => patchWidget({ borderWidth: val }, false)}
                />
                <SliderRow
                  label="Opacity Garis"
                  value={style.borderOpacity ?? 0.11}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round((style.borderOpacity ?? 0.11) * 100)}%`}
                  onChange={(val) => patchWidget({ borderOpacity: Number(val.toFixed(2)) }, false)}
                />
              </div>
              <SliderRow
                label="Radius Bucu"
                value={style.borderRadius}
                min={0}
                max={20}
                displayValue={`${style.borderRadius}px`}
                onChange={(val) => patchWidget({ borderRadius: val }, false)}
              />
            </div>
      </div>
    </div>
  );
}
