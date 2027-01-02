import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { resolveFontFamilyByName } from './overlayEngine';
import { buildTop4GradientCss, hexToRgba, shadeHex } from '../../broadcast/components/overlayWidgetsConfig';

function surfaceBackground(c1Hex, c2Hex, opacity, surfaceStyle = 'faceted') {
  const c1 = hexToRgba(c1Hex, opacity);
  if (surfaceStyle === 'solid') return c1;
  const c2 = hexToRgba(c2Hex || shadeHex(c1Hex, 0.52), opacity);
  if (surfaceStyle === 'gradient') return `linear-gradient(125deg, ${c1} 0%, ${c2} 100%)`;
  return `linear-gradient(125deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 38%), linear-gradient(125deg, ${c1} 0%, ${c2} 100%)`;
}

const TOTAL_SEC = 3.91;
const INTRO_SKIP_SEC = 0.45; // Skip Phase 1 (Intro Nombor & Anamorphic Flare) -> launch straight into Banner
const ACTIVE_SEC = TOTAL_SEC - INTRO_SKIP_SEC;
const STAGE_W = 1920;
const LEFT_W = 340; // Fixed width for [killCount] + ELIMS + team logo/tag (RC)
const CARD_H = 112;
const LEFT_TOP = 14; // stepped edge: Right Panel is 14px taller on top
const LEFT_H = CARD_H - LEFT_TOP;
const FONT_STACK = "'Oswald', 'Teko', 'Impact', 'Arial Narrow', sans-serif";

function defaultTierForKills(kills) {
  const n = Math.max(0, Number(kills) || 0);
  if (n >= 5) return 'DOMINATING';
  if (n === 4) return 'RAMPAGE';
  if (n === 3) return 'TRIPLE KILL';
  return 'ELIMINATED';
}

function isImageUrl(val) {
  return typeof val === 'string' && /^(https?:\/\/|data:image\/|\/)/i.test(val.trim());
}

/**
 * Esports 5-Phase Crimson-Orange Elimination Notification (~3.91s) over transparent background.
 * Uses GPU-accelerated `transform`, `opacity`, and `clip-path` ONLY via GSAP Timeline.
 */
export default function ElimKillFlareBanner({
  killCount = '5',
  tierText = '',
  playerIgn = '',
  teamLogoUrl = '',
  teamTag = '',
  countryFlag = '',
  countryCode = '',
  xPct = 50,
  yPct = 18.5,
  scale = 1,
  opacity = 1,
  previewElapsedMs = null,
  replayKey = 0,
  staticGuide = false,
  inline = false,
  widgetStyle = null,
  style = null,
  className = '',
  onPointerDown = null,
  onComplete = null,
}) {
  const hostRef = useRef(null);
  const rootRef = useRef(null);
  const tlRef = useRef(null);
  const onCompleteRef = useRef(onComplete);
  const [stageRatio, setStageRatio] = useState(1);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  useEffect(() => {
    if (inline) return undefined;
    const el = hostRef.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      setStageRatio(w / STAGE_W);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [inline]);

  const killsStr = String(killCount ?? '0');
  const resolvedTier = String(tierText || '').trim().toUpperCase() || defaultTierForKills(killCount);
  const resolvedCode = String(countryCode || '').trim().toUpperCase().slice(0, 4);
  const resolvedTag = String(teamTag || '').trim().toUpperCase().slice(0, 12) || 'TEAM';
  const resolvedIgn = String(playerIgn || '').trim().toUpperCase() || resolvedTag;
  const ws = widgetStyle || {};
  const mainFont = ws.fontFamily && ws.fontFamily !== 'default' ? resolveFontFamilyByName(ws.fontFamily) : FONT_STACK;
  const numFont = ws.numberFont && ws.numberFont !== 'default' ? resolveFontFamilyByName(ws.numberFont) : mainFont;
  const subFont = ws.subFontFamily && ws.subFontFamily !== 'default' ? resolveFontFamilyByName(ws.subFontFamily) : mainFont;
  const fStyle = ws.fontWeightStyle === 'normal' ? 'normal' : 'italic';
  const showLogo = ws.showLogo !== false;
  const showFlare = ws.showShutterBars !== false;
  const showShards = ws.showSlamFlash !== false;
  const numFontPx = Number(ws.numberFontSize) > 0 ? Number(ws.numberFontSize) : 74;
  const subFontPx = Number(ws.subFontSize) > 0 ? Number(ws.subFontSize) : 16;
  const elimsFontPx = Math.max(20, Math.min(48, Math.round(subFontPx * 2.25)));
  const accentCol = ws.accentColor && ws.accentColor !== '#250B3B' ? ws.accentColor : '#E61919';
  const rightBgHex = ws.wingBgColor || accentCol;
  const leftBg1 = ws.bgColor || '#0D0505';
  const leftBg2 = ws.bgColor2 || '#5E0A0A';
  const bottomAccentHex = ws.barBgColor && ws.barBgColor !== '#090B10' ? ws.barBgColor : '#FF6B00';
  const bgAlpha = Number.isFinite(Number(ws.bgOpacity)) ? Number(ws.bgOpacity) : 0.96;
  const surfStyle = ws.surfaceStyle || 'faceted';
  const hasCustomGrad = Array.isArray(ws.gradStops) && ws.gradStops.length >= 2;
  const gTarget = ws.gradTarget || 'body';
  const leftSurface =
    hasCustomGrad && (gTarget === 'body' || gTarget === 'all' || gTarget === 'left')
      ? buildTop4GradientCss(ws, { fallbackColor1: leftBg1, fallbackColor2: leftBg2, opacityOverride: bgAlpha })
      : surfaceBackground(leftBg1, leftBg2, bgAlpha, surfStyle);
  const rightSurface =
    hasCustomGrad && (gTarget === 'wing' || gTarget === 'all' || gTarget === 'right')
      ? buildTop4GradientCss(ws, { fallbackColor1: rightBgHex, fallbackColor2: shadeHex(rightBgHex, 0.72), opacityOverride: bgAlpha })
      : surfaceBackground(rightBgHex, shadeHex(rightBgHex, 0.72), bgAlpha, surfStyle);
  const barSurface =
    hasCustomGrad && (gTarget === 'bar' || gTarget === 'all')
      ? buildTop4GradientCss(ws, { fallbackColor1: bottomAccentHex, fallbackColor2: shadeHex(bottomAccentHex, 0.7), opacityOverride: 1 })
      : bottomAccentHex;
  const tierBannerSurface =
    hasCustomGrad && (gTarget === 'body' || gTarget === 'all' || gTarget === 'left')
      ? buildTop4GradientCss(ws, { fallbackColor1: leftBg1, fallbackColor2: accentCol, opacityOverride: bgAlpha })
      : `linear-gradient(90deg, ${hexToRgba(leftBg1, bgAlpha)} 0%, ${hexToRgba(leftBg2, bgAlpha)} 78%, ${hexToRgba(accentCol, bgAlpha)} 100%)`;
  const borderCol = hexToRgba(ws.borderColor || '#FFFFFF', Number.isFinite(Number(ws.borderOpacity)) ? Number(ws.borderOpacity) : 0.14);
  const borderW = Number.isFinite(Number(ws.borderWidth)) ? Math.max(0, Number(ws.borderWidth)) : 0;
  const borderCss = borderW > 0 ? `${borderW}px solid ${borderCol}` : 'none';
  const textCol = ws.textColor || '#FFFFFF';
  const labelCol = ws.badgeTextColor || (accentCol.toUpperCase() === '#E61919' ? '#FF5A5A' : accentCol);
  const baseIgnPx = resolvedIgn.length > 20 ? 24 : resolvedIgn.length > 15 ? 28 : 32;
  const ignFontPx = Number(ws.fontSize) > 0 && Number(ws.fontSize) !== 28 ? Number(ws.fontSize) : baseIgnPx;
  const skewDeg =
    ws.bannerShape === 'rect' || ws.bannerShape === 'rounded'
      ? 0
      : -Math.max(0, Math.min(26, Math.round(Number(ws.bannerSkewPx ?? 18) * 0.8)));
  const cardRadius = ws.bannerShape === 'rounded' ? Math.max(8, Number(ws.borderRadius ?? 8)) : Number(ws.borderRadius ?? 0);
  const rightW = Math.max(260, Math.min(540, Math.round(resolvedIgn.length * (ignFontPx * 0.62) + 84)));
  const cardW = LEFT_W + rightW;
  const rightSplitPct = (LEFT_W / cardW) * 100;
  const flagIsImg = isImageUrl(countryFlag);
  const isScrubMode = Number.isFinite(previewElapsedMs);

  const [logoFailed, setLogoFailed] = useState(false);
  const [flagFailed, setFlagFailed] = useState(false);
  const logoSrc = useMemo(() => String(teamLogoUrl || '').trim(), [teamLogoUrl]);
  useEffect(() => { setLogoFailed(false); }, [logoSrc]);
  useEffect(() => { setFlagFailed(false); }, [countryFlag]);

  // Build deterministic 5-phase GSAP timeline once per replay/mode
  useLayoutEffect(() => {
    const scope = rootRef.current;
    if (!scope) return undefined;

    const q = (sel) => scope.querySelector(sel);
    const ctx = gsap.context(() => {
      if (tlRef.current) {
        tlRef.current.kill();
        tlRef.current = null;
      }

      const p1Num = q('[data-kf="p1-num"]');
      const flare = q('[data-kf="flare"]');
      const shardRed = q('[data-kf="shard-red"]');
      const shardOrange = q('[data-kf="shard-orange"]');
      const p2Banner = q('[data-kf="p2-banner"]');
      const p2Text = q('[data-kf="p2-text"]');
      const p2Stripe = q('[data-kf="p2-stripe"]');
      const leftPanel = q('[data-kf="left-panel"]');
      const leftTopLine = q('[data-kf="left-top-line"]');
      const crimsonBlock = q('[data-kf="crimson-block"]');
      const crimsonOrangeBar = q('[data-kf="crimson-orange-bar"]');
      const lNum = q('[data-kf="l-num"]');
      const lElims = q('[data-kf="l-elims"]');
      const lTier = q('[data-kf="l-tier"]');
      const rLogoWrap = q('[data-kf="r-logo-wrap"]');
      const rFlagWrap = q('[data-kf="r-flag-wrap"]');
      const invertLayer = q('[data-kf="invert-layer"]');
      const orangeWipe = q('[data-kf="orange-wipe"]');

      const allEls = [
        p1Num, flare, shardRed, shardOrange, p2Banner, p2Text, p2Stripe,
        leftPanel, leftTopLine, crimsonBlock, crimsonOrangeBar,
        lNum, lElims, lTier, rLogoWrap, rFlagWrap, invertLayer, orangeWipe,
      ].filter(Boolean);

      // Clean reset baseline (GPU props only)
      gsap.set(allEls, { clearProps: 'transform,opacity,clipPath' });
      gsap.set(p1Num, { opacity: 0, scale: 2.35, transformOrigin: '50% 50%' });
      gsap.set(flare, { opacity: 0, scaleX: 0.08, scaleY: 0.5, transformOrigin: '50% 50%' });
      gsap.set(shardRed, { opacity: 0, x: 0, y: 0, scaleX: 0.15, transformOrigin: '100% 50%' });
      gsap.set(shardOrange, { opacity: 0, x: 0, y: 0, scaleX: 0.15, transformOrigin: '0% 50%' });
      gsap.set(p2Banner, { opacity: 0, xPercent: -24, clipPath: 'inset(0% 100% 0% 0%)' });
      gsap.set(p2Text, { opacity: 0, x: -24 });
      gsap.set(p2Stripe, { opacity: 0, scaleY: 0.2, transformOrigin: '50% 50%' });

      gsap.set(leftPanel, { opacity: 0 });
      gsap.set(leftTopLine, { scaleX: 0, transformOrigin: '0% 50%' });
      gsap.set(crimsonBlock, { opacity: 0, clipPath: 'inset(0% 100% 0% 0%)' });
      gsap.set(crimsonOrangeBar, { opacity: 1 });
      gsap.set(lNum, { opacity: 0, y: 18, scale: 1.08 });
      gsap.set(lElims, { opacity: 0, clipPath: 'inset(100% 0% 0% 0%)' });
      gsap.set(lTier, { opacity: 0, clipPath: 'inset(100% 0% 0% 0%)' });
      gsap.set(rLogoWrap, { opacity: 0, scale: 0.78 });
      gsap.set(rFlagWrap, { opacity: 0, y: -8 });

      gsap.set(invertLayer, {
        opacity: 0,
        clipPath: 'polygon(0% 100%, 0% 100%, 0% 100%)',
      });
      gsap.set(orangeWipe, { opacity: 0, clipPath: 'inset(0% 100% 0% 0%)' });

      if (staticGuide) {
        gsap.set(leftPanel, { opacity: 1 });
        gsap.set(leftTopLine, { scaleX: 1 });
        gsap.set(crimsonBlock, { opacity: 1, clipPath: `inset(0% 0% 0% ${rightSplitPct}%)` });
        gsap.set(lNum, { opacity: 1, y: 0, scale: 1 });
        gsap.set(lElims, { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' });
        gsap.set(lTier, { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' });
        gsap.set(rLogoWrap, { opacity: 1, scale: 1 });
        gsap.set(rFlagWrap, { opacity: 1, y: 0 });
        return;
      }

      const tl = gsap.timeline({
        paused: isScrubMode,
        onComplete: () => {
          gsap.set(allEls, { opacity: 0, clearProps: 'transform,clipPath' });
          if (!isScrubMode) {
            onCompleteRef.current?.();
          }
        },
      });

      // ── PHASE 1: Intro Nombor & Anamorphic Flare (0.00s – 0.45s) ──
      tl.to(p1Num, { opacity: 1, duration: 0.06, ease: 'none' }, 0);
      tl.to(p1Num, { scale: 1, duration: 0.34, ease: 'expo.out' }, 0);
      tl.to(
        flare,
        { opacity: 1, scaleX: 1.32, scaleY: 1, duration: 0.16, ease: 'power4.out' },
        0.04
      );
      tl.to(
        flare,
        { opacity: 0.34, scaleX: 0.92, scaleY: 0.65, duration: 0.25, ease: 'power3.out' },
        0.2
      );

      // ── PHASE 2: Burst Shards & [tierText] Banner (0.45s – 1.05s) ──
      tl.to(
        shardRed,
        { opacity: 1, x: -175, y: -42, scaleX: 1, duration: 0.24, ease: 'expo.out' },
        0.45
      );
      tl.to(shardRed, { opacity: 0, x: -240, duration: 0.26, ease: 'power2.in' }, 0.7);
      tl.to(
        shardOrange,
        { opacity: 1, x: 185, y: 10, scaleX: 1, duration: 0.26, ease: 'expo.out' },
        0.45
      );
      tl.to(shardOrange, { opacity: 0, x: 255, duration: 0.24, ease: 'power2.in' }, 0.72);

      // Banner slides fast from left over fading [killCount], holds ~200ms (0.85s – 1.05s)
      tl.to(p1Num, { opacity: 0.12, scale: 0.86, duration: 0.24, ease: 'power3.out' }, 0.48);
      tl.to(flare, { opacity: 0, duration: 0.18, ease: 'power2.out' }, 0.52);
      tl.set(p2Banner, { opacity: 1 }, 0.48);
      tl.to(
        p2Banner,
        {
          xPercent: 0,
          clipPath: 'inset(0% 0% 0% 0%)',
          duration: 0.28,
          ease: 'power4.out',
        },
        0.48
      );
      tl.to(p2Stripe, { opacity: 1, scaleY: 1, duration: 0.2, ease: 'expo.out' }, 0.58);
      tl.to(p2Text, { opacity: 1, x: 0, duration: 0.24, ease: 'expo.out' }, 0.56);
      tl.to(p1Num, { opacity: 0, duration: 0.12, ease: 'none' }, 0.74);

      // ── PHASE 3: Crimson Wipe -> Same-Block Shrink to 2-Panel Card (1.05s – 1.85s) ──
      // Step A (~170ms): Solid #E61919 block w/ #FF6B00 bottom bar sweeps L->R
      tl.set(crimsonBlock, { opacity: 1 }, 1.05);
      tl.to(
        crimsonBlock,
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.17, ease: 'power4.out' },
        1.05
      );
      // Reveal dark Left Panel directly underneath BEFORE red block shrinks (zero dark gap!)
      tl.set(leftPanel, { opacity: 1 }, 1.2);
      tl.set(p2Banner, { opacity: 0 }, 1.22);

      // Step B (~150ms): SAME crimsonBlock pulls its left edge rightward to Right Panel
      tl.to(
        crimsonBlock,
        {
          clipPath: `inset(0% 0% 0% ${rightSplitPct}%)`,
          duration: 0.16,
          ease: 'power4.out',
        },
        1.22
      );
      tl.to(leftTopLine, { scaleX: 1, duration: 0.24, ease: 'expo.out' }, 1.24);

      // Step C (~450ms): Staggered Left Panel stats + Right Panel logo & flag
      tl.to(lNum, { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'expo.out' }, 1.36);
      tl.to(
        lElims,
        { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.26, ease: 'power4.out' },
        1.42
      );
      tl.to(
        lTier,
        { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.26, ease: 'power4.out' },
        1.5
      );
      tl.to(rLogoWrap, { opacity: 1, scale: 1, duration: 0.3, ease: 'expo.out' }, 1.44);
      tl.to(rFlagWrap, { opacity: 1, y: 0, duration: 0.24, ease: 'power3.out' }, 1.54);

      // ── PHASE 4: Static Flicker-Free Hold (1.85s – 3.15s | 1.30s) ──
      tl.to({}, { duration: 1.3 }, 1.85);

      // ── PHASE 5: Diagonal Color-Invert & Orange Wipe Exit (3.15s – 3.91s) ──
      // Step A (~180ms): True 45° diagonal white wipe bottom-left -> top-right inverts Left Panel
      tl.set(invertLayer, { opacity: 1 }, 3.15);
      tl.to(
        invertLayer,
        {
          clipPath: 'polygon(0% 100%, 210% 100%, 0% -110%)',
          duration: 0.18,
          ease: 'power4.out',
        },
        3.15
      );
      tl.to([rLogoWrap, rFlagWrap], { opacity: 0, duration: 0.14, ease: 'power2.out' }, 3.15);

      // Step B (~260ms): Solid #FF6B00 orange block wipes L->R over entire card
      tl.set(orangeWipe, { opacity: 1 }, 3.31);
      tl.to(
        orangeWipe,
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.26, ease: 'power4.out' },
        3.31
      );
      // Cleanly hide panels behind full orange cover
      tl.set([leftPanel, invertLayer, crimsonBlock, rLogoWrap, rFlagWrap], { opacity: 0 }, 3.57);

      // Step C (~240ms + fade tail to 3.91s): Left edge chases right edge into thin slanted line
      tl.to(
        orangeWipe,
        { clipPath: 'inset(0% 0% 0% 96.5%)', duration: 0.2, ease: 'power4.in' },
        3.59
      );
      tl.to(
        orangeWipe,
        { clipPath: 'inset(0% 0% 0% 100%)', opacity: 0, duration: 0.12, ease: 'power2.in' },
        3.79
      );
      tl.to({}, { duration: 0.01 }, TOTAL_SEC);

      tlRef.current = tl;

      // Skip Phase 1 (Intro Nombor & Flare) cleanly — launch straight into Banner
      gsap.set([p1Num, flare], { opacity: 0, display: 'none' });
      if (isScrubMode) {
        const clampedSec = Math.max(0, Math.min(ACTIVE_SEC, previewElapsedMs / 1000));
        tl.pause(INTRO_SKIP_SEC + clampedSec, false);
      } else {
        tl.play(INTRO_SKIP_SEC);
      }
    }, scope);

    return () => {
      if (tlRef.current) {
        tlRef.current.kill();
        tlRef.current = null;
      }
      ctx.revert();
    };
    // Re-build timeline on replay, scrub-mode switch, or width ratio change; scrub ticks handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey, isScrubMode, staticGuide, rightSplitPct]);

  // Smooth deterministic scrub without rebuilding timeline on every frame
  useEffect(() => {
    if (!isScrubMode || staticGuide || !tlRef.current) return;
    const clampedSec = Math.max(0, Math.min(ACTIVE_SEC, previewElapsedMs / 1000));
    tlRef.current.pause(INTRO_SKIP_SEC + clampedSec, false);
  }, [isScrubMode, staticGuide, previewElapsedMs]);

  const effectiveScale = Math.max(0.05, stageRatio * (Number(scale) || 1));
  const safeOpacity = Math.max(0, Math.min(1, Number.isFinite(Number(opacity)) ? Number(opacity) : 1));

  const cardInner = (
      <div
        ref={rootRef}
        className={inline ? className : undefined}
        onPointerDown={inline ? onPointerDown : undefined}
        style={
          inline
            ? {
                position: 'relative',
                width: cardW,
                height: CARD_H,
                opacity: safeOpacity,
                fontFamily: FONT_STACK,
                background: 'transparent',
                ...style,
              }
            : {
                position: 'absolute',
                left: `${Number.isFinite(Number(xPct)) ? Number(xPct) : 50}%`,
                top: `${Number.isFinite(Number(yPct)) ? Number(yPct) : 18.5}%`,
                width: cardW,
                height: CARD_H,
                opacity: safeOpacity,
                transform: `translate(-50%, -50%) scale(${effectiveScale})`,
                transformOrigin: '50% 50%',
                fontFamily: FONT_STACK,
              }
        }
      >
        {/* ── PHASE 1: Horizontal Red-White Anamorphic Flare ── */}
        <div
          data-kf="flare"
          style={{
            position: 'absolute',
            left: '-22%',
            right: '-22%',
            top: '50%',
            height: 22,
            marginTop: -11,
            visibility: showFlare ? 'visible' : 'hidden',
            background: `linear-gradient(90deg, ${hexToRgba(accentCol, 0)} 0%, ${hexToRgba(accentCol, 0.85)} 28%, rgba(255,255,255,0.98) 50%, ${hexToRgba(accentCol, 0.85)} 72%, ${hexToRgba(accentCol, 0)} 100%)`,
            filter: 'blur(3px)',
            boxShadow: `0 0 26px ${hexToRgba(accentCol, 0.8)}`,
            willChange: 'transform, opacity',
          }}
        />

        {/* ── PHASE 1: Center Slam [killCount] ── */}
        <div
          data-kf="p1-num"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 108,
            fontWeight: 900,
            fontStyle: 'italic',
            lineHeight: 1,
            color: textCol,
            textShadow: `0 0 24px ${hexToRgba(accentCol, 0.95)}, 0 0 56px ${hexToRgba(accentCol, 0.55)}`,
            willChange: 'transform, opacity',
          }}
        >
          {killsStr}
        </div>

        {/* ── Shared Uniform skewX Broadcast Coordinate Frame ── */}
        <div
          data-kf="skew-frame"
          style={{
            position: 'absolute',
            inset: 0,
            transform: `skewX(${skewDeg}deg)`,
            transformOrigin: '50% 50%',
          }}
        >
          {/* PHASE 2: Sharp Burst Shards */}
          <div
            data-kf="shard-red"
            style={{
              position: 'absolute',
              left: '26%',
              top: '30%',
              width: 148,
              height: 18,
              visibility: showShards ? 'visible' : 'hidden',
              background: `linear-gradient(90deg, ${hexToRgba(accentCol, 0.1)} 0%, ${accentCol} 100%)`,
              willChange: 'transform, opacity',
            }}
          />
          <div
            data-kf="shard-orange"
            style={{
              position: 'absolute',
              right: '24%',
              top: '48%',
              width: 164,
              height: 12,
              visibility: showShards ? 'visible' : 'hidden',
              background: `linear-gradient(90deg, ${bottomAccentHex} 0%, ${hexToRgba(bottomAccentHex, 0.15)} 100%)`,
              willChange: 'transform, opacity',
            }}
          />

          {/* PHASE 2: Dark Black-Red [tierText] Banner + White Right Stripe */}
          <div
            data-kf="p2-banner"
            style={{
              position: 'absolute',
              left: '6%',
              right: '6%',
              top: LEFT_TOP + 12,
              height: LEFT_H - 24,
              background: tierBannerSurface,
              borderTop: `2px solid ${accentCol}`,
              borderBottom: `2px solid ${hexToRgba(bottomAccentHex, 0.65)}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
              willChange: 'transform, opacity, clip-path',
            }}
          >
            <div
              data-kf="p2-text"
              style={{
                transform: `skewX(${-skewDeg}deg)`,
                fontFamily: mainFont,
                fontSize: 40,
                fontWeight: 900,
                fontStyle: fStyle,
                letterSpacing: '0.12em',
                color: textCol,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                textShadow: '0 2px 10px rgba(0,0,0,0.6)',
                willChange: 'transform, opacity',
              }}
            >
              {resolvedTier}
            </div>
            <div
              data-kf="p2-stripe"
              style={{
                position: 'absolute',
                right: 0,
                top: 0,
                bottom: 0,
                width: 14,
                backgroundColor: '#FFFFFF',
                willChange: 'transform, opacity',
              }}
            />
          </div>

          {/* ── FINAL CARD: Left Panel (fixed width, lower stepped top — [killCount] + ELIMS + Team/RC) ── */}
          <div
            data-kf="left-panel"
            style={{
              position: 'absolute',
              left: 0,
              top: LEFT_TOP,
              width: `${rightSplitPct + 1}%`, // +1% tuck under Right Panel prevents seam gap
              height: LEFT_H,
              background: leftSurface,
              border: borderCss,
              borderRadius: `${cardRadius}px`,
              boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
              overflow: 'hidden',
              willChange: 'opacity',
            }}
          >
            {/* Thin top accent line */}
            <div
              data-kf="left-top-line"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 0,
                height: 3,
                backgroundColor: accentCol,
                willChange: 'transform',
              }}
            />
            {/* Unwarped content */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                transform: `skewX(${-skewDeg}deg)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start',
                gap: 18,
                paddingLeft: 38,
                paddingRight: 20,
              }}
            >
              <span
                data-kf="l-num"
                style={{
                  fontFamily: numFont,
                  fontSize: numFontPx,
                  fontWeight: 900,
                  fontStyle: fStyle,
                  lineHeight: 0.92,
                  color: textCol,
                  fontVariantNumeric: 'tabular-nums',
                  textShadow: '0 3px 14px rgba(0,0,0,0.55)',
                  willChange: 'transform, opacity',
                }}
              >
                {killsStr}
              </span>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  lineHeight: 1,
                  minWidth: 0,
                }}
              >
                <span
                  data-kf="l-elims"
                  style={{
                    fontFamily: subFont,
                    fontSize: elimsFontPx,
                    fontWeight: 900,
                    fontStyle: fStyle,
                    letterSpacing: '0.04em',
                    color: textCol,
                    lineHeight: 0.95,
                    willChange: 'clip-path, opacity',
                  }}
                >
                  ELIMS
                </span>
                <span
                  data-kf="l-tier"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontFamily: subFont,
                    fontSize: subFontPx,
                    fontWeight: 800,
                    fontStyle: fStyle,
                    letterSpacing: '0.1em',
                    color: labelCol,
                    marginTop: 5,
                    whiteSpace: 'nowrap',
                    textShadow: '0 1px 6px rgba(0,0,0,0.75)',
                    willChange: 'clip-path, opacity',
                  }}
                >
                  {showLogo && logoSrc && !logoFailed ? (
                    <img
                      src={logoSrc}
                      alt={resolvedTag}
                      onError={() => setLogoFailed(true)}
                      style={{
                        width: 18,
                        height: 18,
                        objectFit: 'contain',
                        filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.5))',
                      }}
                    />
                  ) : null}
                  <span>{resolvedTag}</span>
                </span>
              </div>
            </div>
          </div>

          {/* ── PHASE 5 Step A: Diagonal White Color-Invert Layer (exact Left Panel footprint) ── */}
          <div
            data-kf="invert-layer"
            style={{
              position: 'absolute',
              left: 0,
              top: LEFT_TOP,
              width: `${rightSplitPct + 1}%`,
              height: LEFT_H,
              backgroundColor: '#FFFFFF',
              overflow: 'hidden',
              willChange: 'clip-path, opacity',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                transform: 'skewX(16deg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start',
                gap: 18,
                paddingLeft: 38,
                paddingRight: 20,
              }}
            >
              <span
                style={{
                  fontSize: 74,
                  fontWeight: 900,
                  fontStyle: 'italic',
                  lineHeight: 0.92,
                  color: accentCol,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {killsStr}
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1 }}>
                <span
                  style={{
                    fontSize: 38,
                    fontWeight: 900,
                    fontStyle: 'italic',
                    letterSpacing: '0.04em',
                    color: accentCol,
                    lineHeight: 0.95,
                  }}
                >
                  ELIMS
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 16,
                    fontWeight: 800,
                    fontStyle: 'italic',
                    letterSpacing: '0.1em',
                    color: leftBg1,
                    marginTop: 5,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {resolvedTag}
                </span>
              </div>
            </div>
          </div>

          {/* ── PHASE 3 Step A & B: Single Solid #E61919 Block (NEVER swapped!) ──
               Sweeps 0%->100%, then shrinks left edge rightward to become Right Panel (~35%) */}
          <div
            data-kf="crimson-block"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: '100%',
              height: CARD_H,
              background: rightSurface,
              border: borderCss,
              borderRadius: `${cardRadius}px`,
              boxShadow: '0 16px 38px rgba(0,0,0,0.58)',
              overflow: 'hidden',
              willChange: 'clip-path, opacity',
            }}
          >
            {/* #FF6B00 bottom-right accent line attached to the same block */}
            <div
              data-kf="crimson-orange-bar"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: 5,
                background: barSurface,
              }}
            />
          </div>

          {/* ── Right Panel Content Overlay (auto-sized for full IGN, unwarped) ── */}
          <div
            style={{
              position: 'absolute',
              left: `${rightSplitPct}%`,
              right: 0,
              top: 0,
              height: CARD_H,
              pointerEvents: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: 24,
              paddingRight: 24,
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 6,
                right: 14,
                transform: `skewX(${-skewDeg}deg)`,
              }}
            >
              <div
                data-kf="r-flag-wrap"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  willChange: 'transform, opacity',
                }}
              >
                {countryFlag ? (
                  flagIsImg && !flagFailed ? (
                    <img
                      src={countryFlag}
                      alt={resolvedCode || 'Flag'}
                      onError={() => setFlagFailed(true)}
                      style={{
                        width: 22,
                        height: 15,
                        objectFit: 'cover',
                        borderRadius: 1,
                        boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 16, lineHeight: 1 }}>{countryFlag}</span>
                  )
                ) : null}
                {resolvedCode ? (
                  <span
                    style={{
                      fontFamily: subFont,
                      fontSize: 16,
                      fontWeight: 900,
                      fontStyle: fStyle,
                      letterSpacing: '0.07em',
                      color: ws.badgeTextColor || textCol,
                      lineHeight: 1,
                      textShadow: '0 1px 4px rgba(0,0,0,0.65)',
                    }}
                  >
                    {resolvedCode}
                  </span>
                ) : null}
              </div>
            </div>

            <div
              style={{
                transform: `skewX(${-skewDeg}deg)`,
                marginTop: resolvedCode || countryFlag ? 12 : 0,
              }}
            >
              <div
                data-kf="r-logo-wrap"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  willChange: 'transform, opacity',
                }}
              >
                <span
                  style={{
                    fontFamily: mainFont,
                    fontSize: ignFontPx,
                    fontWeight: 900,
                    fontStyle: fStyle,
                    letterSpacing: '0.04em',
                    color: textCol,
                    lineHeight: 1,
                    whiteSpace: 'nowrap',
                    textShadow: '0 2px 10px rgba(0,0,0,0.45)',
                  }}
                >
                  {resolvedIgn}
                </span>
              </div>
            </div>
          </div>

          {/* ── PHASE 5 Step B & C: Solid Orange Wipe Exit ── */}
          <div
            data-kf="orange-wipe"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: '100%',
              height: CARD_H,
              background: barSurface,
              willChange: 'clip-path, opacity',
            }}
          />
        </div>
      </div>
  );

  if (inline) {
    return cardInner;
  }

  return (
    <div
      ref={hostRef}
      className="pointer-events-none select-none overflow-hidden"
      style={{
        position: 'absolute',
        inset: 0,
        background: 'transparent',
        zIndex: 25,
      }}
      aria-hidden="true"
    >
      {cardInner}
    </div>
  );
}
