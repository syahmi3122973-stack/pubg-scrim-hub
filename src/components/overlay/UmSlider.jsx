import React from 'react';

/**
 * Ultramock-style label-inside-slider (e.g. `LIGHT BRIGHTNESS | 100`).
 * Renders a 34px tick-track well with left uppercase label, right tabular value,
 * hairline indicator blade thumb, and a native transparent range input on top.
 */
export default function UmSlider({
  label,
  valueText,
  min = 0,
  max = 100,
  step = 1,
  value = 0,
  onChange,
  disabled = false,
  ariaLabel,
  accentColor,
  className = '',
}) {
  const numVal = Number(value);
  const ratio = max > min ? Math.max(0, Math.min(1, (numVal - min) / (max - min))) : 0;
  const pct = `${(ratio * 100).toFixed(2)}%`;

  return (
    <div
      className={`um-islider ${disabled ? 'opacity-40 pointer-events-none' : ''} ${className}`}
      style={{
        '--um-pct': pct,
        ...(accentColor ? { '--um-slide-accent': accentColor } : {}),
      }}
    >
      <div className="um-islider-ticks" aria-hidden="true" />
      <div className="um-islider-fill" aria-hidden="true" />
      <div className="um-islider-blade" aria-hidden="true" />
      <span className="um-islider-label">{label}</span>
      <span className="um-islider-val">{valueText ?? numVal}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(numVal) ? numVal : min}
        disabled={disabled}
        aria-label={ariaLabel || label}
        onChange={onChange}
        className="um-islider-native"
      />
    </div>
  );
}
