import React from 'react';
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
    <div>
      <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-[#D7FF00]">{displayValue}</span>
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

  const accentHex = isCrown ? style.crownColor : style.accentColor;
  const curAccentLower = String(accentHex || '').toLowerCase();

  const patchWidget = (patch, immediateRemote = true) => {
    const next = mergeOverlayWidgets({
      ...widgets,
      [activeKey]: { ...style, ...patch },
    });
    onChangeWidgets(next, immediateRemote);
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

      {isCrown ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <SliderRow
              label="Posisi X"
              value={style.x || 0}
              min={-960}
              max={960}
              step={5}
              displayValue={`${style.x || 0}px`}
              onChange={(val) => patchWidget({ x: val }, false)}
            />
            <SliderRow
              label="Posisi Y"
              value={style.y || 0}
              min={-540}
              max={540}
              step={5}
              displayValue={`${style.y || 0}px`}
              onChange={(val) => patchWidget({ y: val }, false)}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-zinc-400">
              Seret terus kotak di Stage untuk pindah atau tarik bucu untuk saiz
            </span>
            <button
              type="button"
              onClick={() => patchWidget({ x: 0, y: 0, iconSize: defStyle.iconSize }, true)}
              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-zinc-200 cursor-pointer shrink-0"
            >
              Reset Posisi
            </button>
          </div>
          <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">Warna Mahkota</span>
                <span className="font-mono text-[10px] uppercase text-zinc-400">{style.crownColor}</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  type="color"
                  aria-label="Warna Mahkota"
                  value={style.crownColor}
                  onChange={(e) => patchWidget({ crownColor: e.target.value }, false)}
                  className="w-8 h-7 rounded bg-transparent border border-white/15 cursor-pointer shrink-0"
                />
                {ACCENT_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.label}
                    onClick={() => patchWidget({ crownColor: p.hex }, true)}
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
            <SliderRow
              label="Saiz Ikon"
              value={style.iconSize}
              min={10}
              max={48}
              displayValue={`${style.iconSize}px`}
              onChange={(val) => patchWidget({ iconSize: val }, false)}
            />
          </div>
        </>
      ) : (
        <>
          {/* Saiz, Opacity, Posisi X, Posisi Y (identical to `Teks Live · In-Game Standings`) */}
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
              value={style.bgOpacity}
              min={0.1}
              max={1}
              step={0.05}
              displayValue={`${Math.round(style.bgOpacity * 100)}%`}
              onChange={(val) => patchWidget({ bgOpacity: Number(val.toFixed(2)) }, false)}
            />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <SliderRow
                label="Posisi X"
                value={style.x}
                min={-960}
                max={960}
                step={5}
                displayValue={`${style.x}px`}
                onChange={(val) => patchWidget({ x: val }, false)}
              />
              <SliderRow
                label="Posisi Y"
                value={style.y}
                min={-540}
                max={540}
                step={5}
                displayValue={`${style.y}px`}
                onChange={(val) => patchWidget({ y: val }, false)}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-zinc-400">
                Seret terus kotak di Stage untuk pindah atau tarik bucu untuk saiz
              </span>
              <button
                type="button"
                onClick={() =>
                  patchWidget({ x: 0, y: 0, scale: 1, bgOpacity: defStyle.bgOpacity }, true)
                }
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-zinc-200 cursor-pointer shrink-0"
              >
                Reset Posisi
              </button>
            </div>
          </div>

          {/* Theme Card mirroring `renderMaster1AccentColorCard` */}
          <div className="rounded-lg bg-[#121216] border border-white/[0.08] p-2.5 space-y-3">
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
                      { accentColor: e.target.value, badgeBgColor: '', badgeTextColor: '' },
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
                        { accentColor: p.hex, badgeBgColor: '', badgeTextColor: '' },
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

            {/* Warna Kotak Baris (Label / Data / Border / Header) */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Warna Kotak (Label / Data / Garis)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patchWidget(
                      {
                        bgColor: defStyle.bgColor,
                        badgeBgColor: '',
                        borderColor: '#FFFFFF',
                        ...(isTop4 ? { headerBgColor: '#090B10', leaderBarColor: defStyle.leaderBarColor } : {}),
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
                  label="Label"
                  value={style.badgeBgColor || style.accentColor}
                  onChange={(val) => patchWidget({ badgeBgColor: val }, false)}
                />
                <SwatchBox
                  label="Data"
                  value={style.bgColor}
                  onChange={(val) => patchWidget({ bgColor: val }, false)}
                />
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
              </div>
            </div>

            {/* Warna Teks */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Warna Teks (Label / Data{isTop4 ? ' / Leader / Last Man' : ''})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      patchWidget({ textColor: '#FFFFFF', badgeTextColor: '#FFFFFF' }, true)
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
                      label="Leader"
                      value={style.leaderBarColor}
                      onChange={(val) => patchWidget({ leaderBarColor: val }, false)}
                    />
                    <SwatchBox
                      label="Last Man"
                      value={style.lastManColor}
                      onChange={(val) => patchWidget({ lastManColor: val }, false)}
                    />
                  </>
                )}
              </div>
            </div>

            {/* Saiz Kotak & Garisan */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-200">
                  Saiz Kotak &amp; Garis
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

            {/* Jenis Font, Saiz Font & Penjajaran */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <span className="block text-[11px] font-medium text-zinc-200">Jenis Font</span>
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
                label="Saiz Font"
                value={style.fontSize}
                min={10}
                max={48}
                displayValue={`${style.fontSize}px`}
                onChange={(val) => patchWidget({ fontSize: val }, false)}
              />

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
          </div>
        </>
      )}
    </div>
  );
}
