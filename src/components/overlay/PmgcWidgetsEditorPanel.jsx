import React from 'react';
import { Crown, Eye, EyeOff, Pin, PinOff, Play, RotateCcw, Sparkles } from 'lucide-react';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import {
  DEFAULT_OVERLAY_WIDGETS,
  OVERLAY_WIDGET_KEYS,
  OVERLAY_WIDGET_META,
  WIDGET_SAMPLE_EVENTS,
  buildThemeFromSideRanking,
  flushOverlayWidgetsSync,
  mergeOverlayWidgets,
} from '../../broadcast/components/overlayWidgetsConfig';

const WIDGET_FONT_OPTIONS = [
  ...OVERLAY_FONT_PRESETS.filter((f) => f.id !== 'default'),
  { id: 'JetBrains Mono', label: 'JetBrains Mono (Angka)' },
  { id: 'Inter', label: 'Inter (Bersih)' },
];

function ColorField({ label, value, onChange, ariaLabel }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-md bg-[#0A0A0C] border border-white/[0.08] px-2 py-1.5 cursor-pointer hover:border-white/25 transition">
      <span className="text-[10px] font-semibold text-zinc-300 truncate">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="font-mono text-[9px] uppercase text-zinc-500">{value}</span>
        <input
          type="color"
          aria-label={ariaLabel || label}
          value={/^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '#0A0A0A'}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-5 rounded bg-transparent border-0 cursor-pointer"
        />
      </div>
    </label>
  );
}

function RangeField({ label, value, min, max, step = 1, unit = '', onChange, ariaLabel }) {
  return (
    <div>
      <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-[#D7FF00]">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        aria-label={ariaLabel || label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={flushOverlayWidgetsSync}
        onKeyUp={flushOverlayWidgetsSync}
        className="w-full accent-[#D7FF00]"
      />
    </div>
  );
}

/**
 * Canva-style editor panel for all 6 PMGC Live Overlay widgets.
 * Reuses Side Ranking color/font/slider conventions and updates `config.overlayWidgets`.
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
  const widgets = mergeOverlayWidgets(overlayWidgets);
  const activeKey = OVERLAY_WIDGET_KEYS.includes(selectedWidgetKey)
    ? selectedWidgetKey
    : 'top4Endgame';
  const meta = OVERLAY_WIDGET_META[activeKey];
  const style = widgets[activeKey];
  const isPinned = pinnedWidgetKey === activeKey;
  const isBanner = meta.kind === 'banner';
  const isTop4 = activeKey === 'top4Endgame';
  const hasDualFonts =
    activeKey === 'top4Endgame' || activeKey === 'statusPill' || activeKey === 'liveSidebar';
  const isCrown = activeKey === 'throneCrown';

  const patchWidget = (patch, immediateRemote = true) => {
    const next = mergeOverlayWidgets({
      ...widgets,
      [activeKey]: { ...style, ...patch },
    });
    onChangeWidgets(next, immediateRemote);
  };

  const handleResetActive = () => {
    const next = mergeOverlayWidgets({
      ...widgets,
      [activeKey]: { ...DEFAULT_OVERLAY_WIDGETS[activeKey] },
    });
    onChangeWidgets(next, true);
  };

  const handleSyncFromSideRanking = () => {
    const synced = buildThemeFromSideRanking(standings, widgets);
    onChangeWidgets(synced, true);
  };

  return (
    <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-3">
      {/* 1-Click Theme Sync */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-zinc-200 truncate">
          {titleOverride || (singleLayerMode ? meta.label : `PMGC Live Widgets (${OVERLAY_WIDGET_KEYS.length})`)}
        </span>
        <button
          type="button"
          onClick={handleSyncFromSideRanking}
          title="Salin warna (bg, teks, accent) & font Side Ranking ke semua 8 widget /overlay"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/40 text-[10px] font-bold text-[#D7FF00] transition cursor-pointer shrink-0"
        >
          <Sparkles className="w-3 h-3" />
          <span>Sync Tema Side Ranking</span>
        </button>
      </div>

      {/* Layer Selector Tabs (hidden when embedded inside a native SOURCES layer Inspector) */}
      {!singleLayerMode && (
        <div className="grid grid-cols-4 gap-1">
          {OVERLAY_WIDGET_KEYS.map((key) => {
            const m = OVERLAY_WIDGET_META[key];
            const w = widgets[key];
            const active = key === activeKey;
            const pinned = pinnedWidgetKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectWidgetKey?.(key)}
                className={`relative flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md border text-[10px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                    : 'bg-[#0A0A0C] border-white/[0.08] text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    w.enabled ? (active ? 'bg-zinc-950' : 'bg-emerald-400') : 'bg-zinc-600'
                  }`}
                />
                <span className="truncate">{m.shortLabel}</span>
                {pinned && (
                  <Pin className={`w-2.5 h-2.5 shrink-0 ${active ? 'text-zinc-950' : 'text-[#D7FF00]'}`} />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Widget Actions: Enable, Pin Preview, Test Trigger, Reset */}
      <div className="pt-2 border-t border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isCrown && <Crown className="w-3.5 h-3.5 text-[#D7FF00] shrink-0" />}
            <span className="text-[11px] font-bold text-white truncate">{meta.label}</span>
          </div>
          <button
            type="button"
            aria-pressed={style.enabled}
            onClick={() => patchWidget({ enabled: !style.enabled }, true)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer shrink-0 ${
              style.enabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-zinc-800 border-white/10 text-zinc-400'
            }`}
          >
            {style.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>{style.enabled ? 'Aktif' : 'Mati'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            aria-pressed={isPinned}
            onClick={() => onTogglePinWidget(isPinned ? null : activeKey)}
            className={`flex-1 min-w-[100px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold transition cursor-pointer ${
              isPinned
                ? 'bg-[#D7FF00] border-[#D7FF00] text-zinc-950'
                : 'bg-[#0A0A0C] border-white/[0.12] text-zinc-200 hover:border-[#D7FF00]/60'
            }`}
          >
            {isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
            <span>{isPinned ? 'Unpin OBS' : 'Pin ke OBS'}</span>
          </button>

          {isBanner && WIDGET_SAMPLE_EVENTS[activeKey] && (
            <button
              type="button"
              onClick={() => onTestTrigger(WIDGET_SAMPLE_EVENTS[activeKey])}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] font-bold text-white transition cursor-pointer"
            >
              <Play className="w-3 h-3" />
              <span>Test Trigger</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetActive}
            title="Reset gaya widget ini ke nilai asal"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-zinc-300 transition cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Style</span>
          </button>
        </div>

        {isPinned && !isCrown ? (
          <p className="text-[10px] text-amber-200 bg-amber-500/15 border border-amber-400/35 rounded px-2 py-1">
            Dipin ke OBS live (auto-unpin bila match aktif). Seret terus di kanvas Studio untuk ubah X/Y.
          </p>
        ) : singleLayerMode && !isCrown ? (
          <p className="text-[10px] text-[#D7FF00]/90 bg-[#D7FF00]/10 border border-[#D7FF00]/25 rounded px-2 py-1">
            Pratonton aktif di kanvas Studio sahaja — seret untuk ubah X/Y. Klik <strong>Pin ke OBS</strong> jika mahu beku di OBS.
          </p>
        ) : null}
      </div>

      {/* Controls: Crown vs Banner / Top 4 */}
      {isCrown ? (
        <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
          <ColorField
            label="Warna Crown"
            ariaLabel="Warna ikon Throne Crown"
            value={style.crownColor}
            onChange={(val) => patchWidget({ crownColor: val }, false)}
          />
          <RangeField
            label="Saiz Ikon Crown"
            ariaLabel="Saiz ikon Throne Crown"
            value={style.iconSize}
            min={10}
            max={32}
            step={1}
            unit="px"
            onChange={(val) => patchWidget({ iconSize: val }, false)}
          />
        </div>
      ) : (
        <>
          {/* Colors */}
          <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Warna
            </span>
            <div className="grid grid-cols-1 gap-1.5">
              <ColorField
                label="Background"
                value={style.bgColor}
                onChange={(val) => patchWidget({ bgColor: val }, false)}
              />
              <ColorField
                label="Teks"
                value={style.textColor}
                onChange={(val) => patchWidget({ textColor: val }, false)}
              />
              <ColorField
                label="Accent / Tag"
                value={style.accentColor}
                onChange={(val) => patchWidget({ accentColor: val }, false)}
              />
              {isTop4 && (
                <>
                  <ColorField
                    label="Bar Pendahulu (Leader)"
                    value={style.leaderBarColor}
                    onChange={(val) => patchWidget({ leaderBarColor: val }, false)}
                  />
                  <ColorField
                    label="Tag LAST MAN"
                    value={style.lastManColor}
                    onChange={(val) => patchWidget({ lastManColor: val }, false)}
                  />
                </>
              )}
            </div>
          </div>

          {/* Fonts */}
          <div className="pt-2 border-t border-white/[0.06] space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Tipografi
            </span>
            {hasDualFonts ? (
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-1">
                  <span className="block text-[10px] text-zinc-400">Display Font</span>
                  <select
                    aria-label={`${meta.label} Display Font`}
                    value={style.displayFont}
                    onChange={(e) => patchWidget({ displayFont: e.target.value }, true)}
                    className="w-full bg-[#0A0A0C] border border-white/[0.10] rounded-lg px-2 py-1 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
                  >
                    {WIDGET_FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] text-zinc-400">Font Angka</span>
                  <select
                    aria-label={`${meta.label} Number Font`}
                    value={style.numberFont}
                    onChange={(e) => patchWidget({ numberFont: e.target.value }, true)}
                    className="w-full bg-[#0A0A0C] border border-white/[0.10] rounded-lg px-2 py-1 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
                  >
                    {WIDGET_FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <label className="block space-y-1">
                <span className="block text-[10px] text-zinc-400">Jenis Font</span>
                <select
                  aria-label={`Font ${meta.label}`}
                  value={style.fontFamily}
                  onChange={(e) => patchWidget({ fontFamily: e.target.value }, true)}
                  className="w-full bg-[#0A0A0C] border border-white/[0.10] rounded-lg px-2 py-1.5 text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
                >
                  {WIDGET_FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Dimensions & Position */}
          <div className="pt-2 border-t border-white/[0.06] space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Saiz, Bentuk & Posisi
            </span>
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
              <RangeField
                label="Saiz Font"
                value={style.fontSize}
                min={12}
                max={48}
                unit="px"
                onChange={(val) => patchWidget({ fontSize: val }, false)}
              />
              <RangeField
                label="Opacity Bg"
                value={Math.round(style.bgOpacity * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(val) => patchWidget({ bgOpacity: Number((val / 100).toFixed(2)) }, false)}
              />
              <RangeField
                label="Bucu (Radius)"
                value={style.borderRadius}
                min={0}
                max={28}
                unit="px"
                onChange={(val) => patchWidget({ borderRadius: val }, false)}
              />
              <RangeField
                label="Scale"
                value={Math.round(style.scale * 100)}
                min={50}
                max={180}
                step={5}
                unit="%"
                onChange={(val) => patchWidget({ scale: Number((val / 100).toFixed(2)) }, false)}
              />
              <RangeField
                label="Posisi X"
                value={style.x}
                min={-900}
                max={900}
                step={5}
                unit="px"
                onChange={(val) => patchWidget({ x: val }, false)}
              />
              <RangeField
                label="Posisi Y"
                value={style.y}
                min={-500}
                max={500}
                step={5}
                unit="px"
                onChange={(val) => patchWidget({ y: val }, false)}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
