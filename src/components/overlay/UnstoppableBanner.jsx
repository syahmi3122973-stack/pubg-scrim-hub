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

const TOTAL_SEC = 3.9;
const INTRO_SKIP_SEC = 0.41; // Skip Phase 1 (Split Digit Slam & Flare) -> launch straight into Banner
const ACTIVE_SEC = TOTAL_SEC - INTRO_SKIP_SEC;
const STAGE_W = 1920;
const CARD_W = 580;
const CARD_H = 112;
const LEFT_W = Math.round(CARD_W * 0.35); // ~35% Left Panel (Logo Card, stepped taller)
const RIGHT_TOP = 14; // stepped edge: Left Panel is 14px taller on top
const RIGHT_H = CARD_H - RIGHT_TOP;
const RIGHT_SPLIT_PCT = (LEFT_W / CARD_W) * 100;
const FONT_STACK = "'Oswald', 'Teko', 'Impact', 'Arial Narrow', sans-serif";

/**
 * Esports 5-Phase "UNSTOPPABLE" Notification (~3.90s) over transparent background.
 * Triggered once per match when teamsAlive drops from >15 to <=15 for the kill leader team.
 * Uses GPU-accelerated `transform`, `opacity`, `filter`, and `clip-path` ONLY via GSAP Timeline.
 */
export default function UnstoppableBanner({
  killCount = '10',
  teamLogoUrl = '',
  teamTag = 'RC',
  teamMeta = '',
  tierText = 'UNSTOPPABLE',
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
    const measure = () => setStageRatio((el.clientWidth || STAGE_W) / STAGE_W);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [inline]);

  const killsStr = String(killCount ?? '0').trim() || '0';
  const digits = useMemo(() => killsStr.split(''), [killsStr]);
  const resolvedTag = String(teamTag || '').trim().toUpperCase().slice(0, 10) || 'TEAM';
  const resolvedMeta = String(teamMeta || '').trim().toUpperCase().slice(0, 8);
  const resolvedTier = String(tierText || 'UNSTOPPABLE').trim().toUpperCase();
  const ws = widgetStyle || {};
  const mainFont = ws.fontFamily && ws.fontFamily !== 'default' ? resolveFontFamilyByName(ws.fontFamily) : FONT_STACK;
  const numFont = ws.numberFont && ws.numberFont !== 'default' ? resolveFontFamilyByName(ws.numberFont) : mainFont;
  const subFont = ws.subFontFamily && ws.subFontFamily !== 'default' ? resolveFontFamilyByName(ws.subFontFamily) : mainFont;
  const fStyle = ws.fontWeightStyle === 'normal' ? 'normal' : 'italic';
  const showLogo = ws.showLogo !== false;
  const showFlare = ws.showShutterBars !== false;
  const showShards = ws.showSlamFlash !== false;
  const accentCol = ws.accentColor || '#E61919';
  const leftBgHex = ws.wingBgColor || accentCol;
  const rightBg1 = ws.bgColor || '#0D0505';
  const rightBg2 = ws.bgColor2 || '#4A0808';
  const bottomAccentHex = ws.barBgColor && ws.barBgColor !== '#090B10' ? ws.barBgColor : '#FF6B00';
  const bgAlpha = Number.isFinite(Number(ws.bgOpacity)) ? Number(ws.bgOpacity) : 0.98;
  const surfStyle = ws.surfaceStyle || 'faceted';
  const hasCustomGrad = Array.isArray(ws.gradStops) && ws.gradStops.length >= 2;
  const gTarget = ws.gradTarget || 'wing';
  const rightSurface =
    hasCustomGrad && (gTarget === 'body' || gTarget === 'all' || gTarget === 'right')
      ? buildTop4GradientCss(ws, { fallbackColor1: rightBg1, fallbackColor2: rightBg2, opacityOverride: bgAlpha })
      : surfaceBackground(rightBg1, rightBg2, bgAlpha, surfStyle);
  const leftSurface =
    hasCustomGrad && (gTarget === 'wing' || gTarget === 'all' || gTarget === 'left')
      ? buildTop4GradientCss(ws, { fallbackColor1: leftBgHex, fallbackColor2: shadeHex(leftBgHex, 0.72), opacityOverride: bgAlpha })
      : surfaceBackground(leftBgHex, shadeHex(leftBgHex, 0.72), bgAlpha, surfStyle);
  const barSurface =
    hasCustomGrad && (gTarget === 'bar' || gTarget === 'all')
      ? buildTop4GradientCss(ws, { fallbackColor1: bottomAccentHex, fallbackColor2: shadeHex(bottomAccentHex, 0.7), opacityOverride: 1 })
      : bottomAccentHex;
  const tierBannerSurface =
    hasCustomGrad && (gTarget === 'body' || gTarget === 'all' || gTarget === 'right')
      ? buildTop4GradientCss(ws, { fallbackColor1: rightBg1, fallbackColor2: accentCol, opacityOverride: bgAlpha })
      : `linear-gradient(90deg, ${hexToRgba(rightBg1, bgAlpha)} 0%, ${hexToRgba(rightBg2, bgAlpha)} 78%, ${hexToRgba(accentCol, bgAlpha)} 100%)`;
  const borderCol = hexToRgba(ws.borderColor || '#FFFFFF', Number.isFinite(Number(ws.borderOpacity)) ? Number(ws.borderOpacity) : 0.14);
  const borderW = Number.isFinite(Number(ws.borderWidth)) ? Math.max(0, Number(ws.borderWidth)) : 0;
  const borderCss = borderW > 0 ? `${borderW}px solid ${borderCol}` : 'none';
  const cardRadius = ws.bannerShape === 'rounded' ? Math.max(8, Number(ws.borderRadius ?? 8)) : Number(ws.borderRadius ?? 0);
  const textCol = ws.textColor || '#FFFFFF';
  const labelCol = ws.badgeTextColor || (accentCol.toUpperCase() === '#E61919' ? '#FF5A5A' : '#FFFFFF');
  const numFontPx = Number(ws.numberFontSize) > 0 ? Number(ws.numberFontSize) : 74;
  const subFontPx = Number(ws.subFontSize) > 0 ? Number(ws.subFontSize) : 15;
  const elimsFontPx = Math.max(20, Math.min(48, Math.round(subFontPx * 2.4)));
  const skewDeg =
    ws.bannerShape === 'rect' || ws.bannerShape === 'rounded'
      ? 0
      : -Math.max(0, Math.min(26, Math.round(Number(ws.bannerSkewPx ?? 18) * 0.8)));
  const logoSrc = String(teamLogoUrl || '').trim();
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => { setLogoFailed(false); }, [logoSrc]);
  const isScrubMode = Number.isFinite(previewElapsedMs);

  useLayoutEffect(() => {
    const scope = rootRef.current;
    if (!scope) return undefined;

    const q = (sel) => scope.querySelector(sel);
    const qa = (sel) => Array.from(scope.querySelectorAll(sel));

    const ctx = gsap.context(() => {
      if (tlRef.current) {
        tlRef.current.kill();
        tlRef.current = null;
      }

      const p1Wrap = q('[data-us="p1-wrap"]');
      const p1Digits = qa('[data-us-digit]');
      const flare = q('[data-us="flare"]');
      const shardRed = q('[data-us="shard-red"]');
      const shardOrange = q('[data-us="shard-orange"]');
      const p2Banner = q('[data-us="p2-banner"]');
      const p2Wedge = q('[data-us="p2-wedge"]');
      const p2Text = q('[data-us="p2-text"]');
      const p2White = q('[data-us="p2-white"]');
      const p2RedTip = q('[data-us="p2-red-tip"]');

      const rightPanel = q('[data-us="right-panel"]');
      const rightTopLine = q('[data-us="right-top-line"]');
      const rExitText = q('[data-us="r-exit-text"]');
      const rNum = q('[data-us="r-num"]');
      const rElims = q('[data-us="r-elims"]');
      const rTier = q('[data-us="r-tier"]');

      const leftPanel = q('[data-us="left-panel"]');
      const lLogoWrap = q('[data-us="l-logo-wrap"]');
      const lMetaWrap = q('[data-us="l-meta-wrap"]');

      const wipeRed = q('[data-us="wipe-red"]');
      const wipeOrange = q('[data-us="wipe-orange"]');
      const wipeWhite = q('[data-us="wipe-white"]');

      const allEls = [
        p1Wrap,
        ...p1Digits,
        flare,
        shardRed,
        shardOrange,
        p2Banner,
        p2Wedge,
        p2Text,
        p2White,
        p2RedTip,
        rightPanel,
        rightTopLine,
        rExitText,
        rNum,
        rElims,
        rTier,
        leftPanel,
        lLogoWrap,
        lMetaWrap,
        wipeRed,
        wipeOrange,
        wipeWhite,
      ].filter(Boolean);

      gsap.set(allEls, { clearProps: 'transform,opacity,filter,clipPath' });

      // Phase 1 baseline: split digits (first from bottom, second from top; single from top)
      gsap.set(p1Wrap, { opacity: 1, y: 0 });
      p1Digits.forEach((dEl, idx) => {
        const isFirstOfMulti = p1Digits.length >= 2 && idx === 0;
        gsap.set(dEl, {
          opacity: 0,
          y: isFirstOfMulti ? 88 : -88,
          scale: 1.25,
          filter: 'blur(8px)',
        });
      });
      gsap.set(flare, { opacity: 0, scaleX: 0.08, scaleY: 0.5, transformOrigin: '50% 50%' });

      // Phase 2 baseline
      gsap.set(shardRed, { opacity: 0, x: 0, y: 0, scaleX: 0.15, transformOrigin: '0% 50%' });
      gsap.set(shardOrange, { opacity: 0, x: 0, y: 0, scaleX: 0.15, transformOrigin: '100% 50%' });
      gsap.set(p2Banner, { opacity: 0, clipPath: 'inset(0% 100% 0% 0%)', xPercent: -18 });
      gsap.set(p2Wedge, { opacity: 0, x: -28, scaleX: 0.4, transformOrigin: '0% 100%' });
      gsap.set(p2Text, { opacity: 0, x: -26 });
      gsap.set(p2White, { opacity: 1, scaleX: 1, transformOrigin: '100% 50%' });
      gsap.set(p2RedTip, { opacity: 1 });

      // Phase 3 baseline
      gsap.set(rightPanel, { opacity: 0 });
      gsap.set(rightTopLine, { scaleX: 0, transformOrigin: '0% 50%' });
      gsap.set(rExitText, { opacity: 0, x: 0 });
      gsap.set(rNum, { opacity: 0, x: -48 });
      gsap.set(rElims, { opacity: 0, clipPath: 'inset(100% 0% 0% 0%)' });
      gsap.set(rTier, { opacity: 0, clipPath: 'inset(100% 0% 0% 0%)' });

      gsap.set(leftPanel, { opacity: 0, xPercent: -108 });
      gsap.set(lLogoWrap, { opacity: 0, scale: 0.78 });
      gsap.set(lMetaWrap, { opacity: 0, y: -8 });

      // Phase 5 chevron wipes baseline
      gsap.set(wipeRed, { opacity: 0, clipPath: 'polygon(0% 0%, 0% 0%, 0% 50%, 0% 100%, 0% 100%)' });
      gsap.set(wipeOrange, { opacity: 0, clipPath: 'polygon(0% 0%, 0% 0%, 0% 50%, 0% 100%, 0% 100%)' });
      gsap.set(wipeWhite, { opacity: 0, clipPath: 'polygon(0% 0%, 0% 0%, 0% 50%, 0% 100%, 0% 100%)' });

      if (staticGuide) {
        gsap.set(p1Wrap, { opacity: 0 });
        gsap.set(rightPanel, { opacity: 1 });
        gsap.set(rightTopLine, { scaleX: 1 });
        gsap.set(rNum, { opacity: 1, x: 0 });
        gsap.set(rElims, { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' });
        gsap.set(rTier, { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' });
        gsap.set(leftPanel, { opacity: 1, xPercent: 0 });
        gsap.set(lLogoWrap, { opacity: 1, scale: 1 });
        gsap.set(lMetaWrap, { opacity: 1, y: 0 });
        return;
      }

      const tl = gsap.timeline({
        paused: isScrubMode,
        onComplete: () => {
          gsap.set(allEls, { opacity: 0, clearProps: 'transform,filter,clipPath' });
          if (!isScrubMode) onCompleteRef.current?.();
        },
      });

      // ── PHASE 1: Split Digit Slam & Flare (0.00s – 0.41s) ──
      p1Digits.forEach((dEl, idx) => {
        const start = idx * 0.035;
        tl.to(dEl, { opacity: 1, duration: 0.05, ease: 'none' }, start);
        tl.to(
          dEl,
          { y: 0, scale: 1, filter: 'blur(0px)', duration: 0.28, ease: 'expo.out' },
          start
        );
      });
      tl.to(
        flare,
        { opacity: 1, scaleX: 1.32, scaleY: 1, duration: 0.16, ease: 'power4.out' },
        0.04
      );
      tl.to(
        flare,
        { opacity: 0.3, scaleX: 0.9, scaleY: 0.62, duration: 0.21, ease: 'power3.out' },
        0.2
      );

      // ── PHASE 2: Burst Shards & "UNSTOPPABLE" Banner (0.41s – 1.00s) ──
      tl.to(
        shardRed,
        { opacity: 1, x: 195, y: -42, scaleX: 1, duration: 0.22, ease: 'expo.out' },
        0.41
      );
      tl.to(shardRed, { opacity: 0, x: 255, duration: 0.24, ease: 'power2.in' }, 0.64);
      tl.to(
        shardOrange,
        { opacity: 1, x: -185, y: 38, scaleX: 1, duration: 0.24, ease: 'expo.out' },
        0.41
      );
      tl.to(shardOrange, { opacity: 0, x: -250, duration: 0.22, ease: 'power2.in' }, 0.66);

      // Fade & nudge Phase 1 digits slightly upward
      tl.to(p1Wrap, { opacity: 0.15, y: -18, duration: 0.22, ease: 'power3.out' }, 0.42);
      tl.to(flare, { opacity: 0, duration: 0.18, ease: 'power2.out' }, 0.44);
      tl.to(p1Wrap, { opacity: 0, duration: 0.14, ease: 'none' }, 0.66);

      // Dark banner with bottom-left orange wedge + right white stripe & red tip slides from left
      tl.set(p2Banner, { opacity: 1 }, 0.43);
      tl.to(
        p2Banner,
        { clipPath: 'inset(0% 0% 0% 0%)', xPercent: 0, duration: 0.26, ease: 'power4.out' },
        0.43
      );
      tl.to(p2Wedge, { opacity: 1, x: 0, scaleX: 1, duration: 0.24, ease: 'expo.out' }, 0.49);
      tl.to(p2Text, { opacity: 1, x: 0, duration: 0.24, ease: 'expo.out' }, 0.48);
      // Right white stripe shrinks out cleanly before Phase 3 begins
      tl.to(p2White, { scaleX: 0, opacity: 0, duration: 0.16, ease: 'power4.in' }, 0.84);

      // ── PHASE 3: Left Red Logo Panel In & Right Text Slide Transition (1.00s – 1.66s) ──
      // Prepare right panel underneath seamlessly (zero dark gap!)
      tl.set(rightPanel, { opacity: 1 }, 0.99);
      tl.set(rExitText, { opacity: 1, x: 0 }, 0.99);
      tl.set(p2Banner, { opacity: 0 }, 1.0);
      tl.to(p2Wedge, { opacity: 0, duration: 0.12, ease: 'none' }, 1.0);

      // Left red logo panel (#E61919, stepped edge + orange bottom) slides in from LEFT to ~35%
      tl.set(leftPanel, { opacity: 1 }, 1.0);
      tl.to(leftPanel, { xPercent: 0, duration: 0.34, ease: 'expo.out' }, 1.0);
      tl.to(rightTopLine, { scaleX: 1, duration: 0.28, ease: 'expo.out' }, 1.08);

      // Simultaneously push old "UNSTOPPABLE" right while revealing [killCount], "ELIMS", sub "UNSTOPPABLE"
      tl.to(rExitText, { x: 240, opacity: 0, duration: 0.3, ease: 'power4.in' }, 1.02);
      tl.to(rNum, { opacity: 1, x: 0, duration: 0.34, ease: 'expo.out' }, 1.14);
      tl.to(
        rElims,
        { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.26, ease: 'power4.out' },
        1.24
      );
      tl.to(
        rTier,
        { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.26, ease: 'power4.out' },
        1.32
      );

      // Logo + TeamMeta fade + subtle scale pop inside Left Panel
      tl.to(lLogoWrap, { opacity: 1, scale: 1, duration: 0.3, ease: 'expo.out' }, 1.24);
      tl.to(lMetaWrap, { opacity: 1, y: 0, duration: 0.24, ease: 'power3.out' }, 1.32);

      // ── PHASE 4: Static Crisp Hold (1.66s – 3.25s | 1.59s) ──
      tl.to({}, { duration: 1.59 }, 1.66);

      // ── PHASE 5: Triple-Layer Diagonal Chevron Wipe Out (3.25s – 3.90s) ──
      const chevClosedLeft = 'polygon(0% 0%, 0% 0%, 0% 50%, 0% 100%, 0% 100%)';
      const chevFullRight = 'polygon(0% 0%, 108% 0%, 118% 50%, 108% 100%, 0% 100%)';
      const chevThinRight = 'polygon(98.5% 0%, 108% 0%, 118% 50%, 108% 100%, 98.5% 100%)';
      const chevGoneRight = 'polygon(112% 0%, 112% 0%, 122% 50%, 112% 100%, 112% 100%)';

      // Layer 1: Red (#E61919) sweeps Right Panel stats closed
      tl.set(wipeRed, { opacity: 1, clipPath: chevClosedLeft }, 3.25);
      tl.to(wipeRed, { clipPath: chevFullRight, duration: 0.22, ease: 'power4.out' }, 3.25);

      // Layer 2: Orange chevron (#FF6B00) sweeps tightly behind red (+80ms)
      tl.set(wipeOrange, { opacity: 1, clipPath: chevClosedLeft }, 3.33);
      tl.to(wipeOrange, { clipPath: chevFullRight, duration: 0.22, ease: 'power4.out' }, 3.33);

      // Layer 3: White chevron (#FFFFFF) sweeps tightly behind orange (+80ms)
      tl.set(wipeWhite, { opacity: 1, clipPath: chevClosedLeft }, 3.41);
      tl.to(wipeWhite, { clipPath: chevFullRight, duration: 0.22, ease: 'power4.out' }, 3.41);

      // Hide 2-panel content cleanly underneath full solid wipe
      tl.set([leftPanel, rightPanel, lLogoWrap, lMetaWrap], { opacity: 0 }, 3.6);

      // Left edge chases right edge across all 3 layers -> thin slanted white line -> transparent!
      tl.to(wipeRed, { clipPath: chevGoneRight, duration: 0.22, ease: 'power4.in' }, 3.62);
      tl.to(wipeOrange, { clipPath: chevGoneRight, duration: 0.23, ease: 'power4.in' }, 3.64);
      tl.to(wipeWhite, { clipPath: chevThinRight, duration: 0.16, ease: 'power4.in' }, 3.66);
      tl.to(
        wipeWhite,
        { clipPath: chevGoneRight, opacity: 0, duration: 0.08, ease: 'power2.in' },
        3.82
      );
      tl.to({}, { duration: 0.01 }, TOTAL_SEC);

      tlRef.current = tl;
      // Skip Phase 1 (Split Digit Slam & Flare) cleanly — launch straight into Banner
      gsap.set([p1Wrap, flare], { opacity: 0, display: 'none' });
      if (isScrubMode) {
        tl.pause(INTRO_SKIP_SEC + Math.max(0, Math.min(ACTIVE_SEC, previewElapsedMs / 1000)), false);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey, isScrubMode, staticGuide, killsStr]);

  useEffect(() => {
    if (!isScrubMode || staticGuide || !tlRef.current) return;
    tlRef.current.pause(INTRO_SKIP_SEC + Math.max(0, Math.min(ACTIVE_SEC, previewElapsedMs / 1000)), false);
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
              width: CARD_W,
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
              width: CARD_W,
              height: CARD_H,
              opacity: safeOpacity,
              transform: `translate(-50%, -50%) scale(${effectiveScale})`,
              transformOrigin: '50% 50%',
              fontFamily: FONT_STACK,
            }
      }
    >
      {/* ── PHASE 1: Horizontal Red-White Anamorphic Lens Flare ── */}
      <div
        data-us="flare"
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
          boxShadow: `0 0 26px ${hexToRgba(accentCol, 0.82)}`,
          willChange: 'transform, opacity',
        }}
      />

      {/* ── PHASE 1: Split Digit Slam [killCount] ── */}
      <div
        data-us="p1-wrap"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          willChange: 'transform, opacity',
        }}
      >
        {digits.map((ch, idx) => (
          <span
            key={`${ch}-${idx}`}
            data-us-digit
            style={{
              display: 'inline-block',
              fontSize: 108,
              fontWeight: 900,
              fontStyle: 'italic',
              lineHeight: 1,
              color: textCol,
              textShadow: `0 0 24px ${hexToRgba(accentCol, 0.95)}, 0 0 56px ${hexToRgba(accentCol, 0.55)}`,
              willChange: 'transform, opacity, filter',
            }}
          >
            {ch}
          </span>
        ))}
      </div>

      {/* ── Shared Uniform skewX Broadcast Coordinate Frame ── */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `skewX(${skewDeg}deg)`,
          transformOrigin: '50% 50%',
        }}
      >
        {/* PHASE 2: Sharp Polygon Shards (red top-right, orange bottom-left) */}
        <div
          data-us="shard-red"
          style={{
            position: 'absolute',
            right: '24%',
            top: '20%',
            width: 158,
            height: 16,
            visibility: showShards ? 'visible' : 'hidden',
            background: `linear-gradient(90deg, ${accentCol} 0%, ${hexToRgba(accentCol, 0.12)} 100%)`,
            clipPath: 'polygon(0% 0%, 100% 35%, 88% 100%, 0% 100%)',
            willChange: 'transform, opacity',
          }}
        />
        <div
          data-us="shard-orange"
          style={{
            position: 'absolute',
            left: '22%',
            bottom: '18%',
            width: 164,
            height: 14,
            visibility: showShards ? 'visible' : 'hidden',
            background: `linear-gradient(90deg, ${hexToRgba(bottomAccentHex, 0.12)} 0%, ${bottomAccentHex} 100%)`,
            clipPath: 'polygon(12% 0%, 100% 0%, 100% 100%, 0% 72%)',
            willChange: 'transform, opacity',
          }}
        />

        {/* PHASE 2: Orange Bottom-Left Protruding Wedge */}
        <div
          data-us="p2-wedge"
          style={{
            position: 'absolute',
            left: '3%',
            bottom: 8,
            width: 82,
            height: 14,
            background: barSurface,
            clipPath: 'polygon(0% 0%, 100% 0%, 82% 100%, 0% 100%)',
            willChange: 'transform, opacity',
          }}
        />

        {/* PHASE 2: Dark Banner "UNSTOPPABLE" + Right White Stripe & Red Tip */}
        <div
          data-us="p2-banner"
          style={{
            position: 'absolute',
            left: '5%',
            right: '5%',
            top: RIGHT_TOP + 12,
            height: RIGHT_H - 24,
            background: tierBannerSurface,
            borderTop: `2px solid ${accentCol}`,
            borderBottom: `2px solid ${hexToRgba(bottomAccentHex, 0.55)}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            boxShadow: '0 14px 36px rgba(0,0,0,0.62)',
            willChange: 'transform, opacity, clip-path',
          }}
        >
          <div
            data-us="p2-text"
            style={{
              transform: `skewX(${-skewDeg}deg)`,
              fontFamily: mainFont,
              fontSize: Number(ws.fontSize) > 0 ? Math.min(44, Math.max(26, Number(ws.fontSize) + 10)) : 40,
              fontWeight: 900,
              fontStyle: fStyle,
              letterSpacing: '0.12em',
              color: textCol,
              whiteSpace: 'nowrap',
              textShadow: '0 2px 10px rgba(0,0,0,0.6)',
              willChange: 'transform, opacity',
            }}
          >
            {resolvedTier}
          </div>
          <div
            data-us="p2-white"
            style={{
              position: 'absolute',
              right: 12,
              top: 0,
              bottom: 0,
              width: 14,
              backgroundColor: '#FFFFFF',
              willChange: 'transform, opacity',
            }}
          />
          <div
            data-us="p2-red-tip"
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              bottom: 0,
              width: 12,
              backgroundColor: accentCol,
            }}
          />
        </div>

        {/* ── FINAL CARD: Right Panel (~65% width, Stat Card) ── */}
        <div
          data-us="right-panel"
          style={{
            position: 'absolute',
            left: `${RIGHT_SPLIT_PCT - 1}%`, // -1% tuck behind Left Panel avoids subpixel seam
            right: 0,
            top: RIGHT_TOP,
            height: RIGHT_H,
            background: rightSurface,
            border: borderCss,
            borderRadius: `${cardRadius}px`,
            boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
            overflow: 'hidden',
            willChange: 'opacity',
          }}
        >
          {/* Thin top accent line */}
          <div
            data-us="right-top-line"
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

          {/* Exiting "UNSTOPPABLE" text pushed right in Phase 3 */}
          <div
            data-us="r-exit-text"
            style={{
              position: 'absolute',
              inset: 0,
              transform: 'skewX(16deg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 38,
              fontWeight: 900,
              fontStyle: 'italic',
              letterSpacing: '0.1em',
              color: '#FFFFFF',
              whiteSpace: 'nowrap',
              willChange: 'transform, opacity',
            }}
          >
            {resolvedTier}
          </div>

          {/* Revealed Stat Layout: [killCount] | ELIMS / UNSTOPPABLE */}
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
              paddingRight: 24,
            }}
          >
            <span
              data-us="r-num"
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
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1 }}>
              <span
                data-us="r-elims"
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
                data-us="r-tier"
                style={{
                  fontFamily: subFont,
                  fontSize: subFontPx,
                  fontWeight: 800,
                  fontStyle: fStyle,
                  letterSpacing: '0.12em',
                  color: labelCol,
                  marginTop: 5,
                  whiteSpace: 'nowrap',
                  textShadow: '0 1px 6px rgba(0,0,0,0.75)',
                  willChange: 'clip-path, opacity',
                }}
              >
                {resolvedTier}
              </span>
            </div>
          </div>
        </div>

        {/* ── FINAL CARD: Left Panel (~35% width, Logo Card #E61919 stepped taller) ── */}
        <div
          data-us="left-panel"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${RIGHT_SPLIT_PCT}%`,
            height: CARD_H,
            background: leftSurface,
            border: borderCss,
            borderRadius: `${cardRadius}px`,
            boxShadow: '0 16px 38px rgba(0,0,0,0.58)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            willChange: 'transform, opacity',
          }}
        >
          {/* Bottom accent line */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 5,
              background: barSurface,
            }}
          />

          {/* Top-right teamMeta badge (readable 19px!) */}
          {resolvedMeta ? (
            <div
              style={{
                position: 'absolute',
                top: 7,
                right: 14,
                transform: `skewX(${-skewDeg}deg)`,
              }}
            >
              <span
                data-us="l-meta-wrap"
                style={{
                  display: 'inline-block',
                  fontFamily: subFont,
                  fontSize: 19,
                  fontWeight: 900,
                  fontStyle: fStyle,
                  letterSpacing: '0.06em',
                  color: ws.badgeTextColor || textCol,
                  lineHeight: 1,
                  textShadow: '0 1px 5px rgba(0,0,0,0.72)',
                  willChange: 'transform, opacity',
                }}
              >
                {resolvedMeta}
              </span>
            </div>
          ) : null}

          {/* Centered Team Logo / fallback tag */}
          <div
            style={{
              transform: `skewX(${-skewDeg}deg)`,
              marginTop: resolvedMeta ? 12 : 0,
            }}
          >
            <div
              data-us="l-logo-wrap"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                willChange: 'transform, opacity',
              }}
            >
              {showLogo && logoSrc && !logoFailed ? (
                <img
                  src={logoSrc}
                  alt={resolvedTag}
                  onError={() => setLogoFailed(true)}
                  style={{
                    maxWidth: 96,
                    maxHeight: 68,
                    objectFit: 'contain',
                    filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.45))',
                  }}
                />
              ) : (
                <span
                  style={{
                    fontFamily: mainFont,
                    fontSize: 34,
                    fontWeight: 900,
                    fontStyle: fStyle,
                    letterSpacing: '0.06em',
                    color: textCol,
                    lineHeight: 1,
                    textShadow: '0 2px 10px rgba(0,0,0,0.4)',
                  }}
                >
                  {resolvedTag}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ── PHASE 5: Triple-Layer Diagonal Chevron Wipe Out (Red -> Orange -> White) ── */}
        <div
          data-us="wipe-red"
          style={{
            position: 'absolute',
            left: '-2%',
            right: '-2%',
            top: 0,
            height: CARD_H,
            backgroundColor: accentCol,
            willChange: 'clip-path, opacity',
          }}
        />
        <div
          data-us="wipe-orange"
          style={{
            position: 'absolute',
            left: '-2%',
            right: '-2%',
            top: 0,
            height: CARD_H,
            background: barSurface,
            willChange: 'clip-path, opacity',
          }}
        />
        <div
          data-us="wipe-white"
          style={{
            position: 'absolute',
            left: '-2%',
            right: '-2%',
            top: 0,
            height: CARD_H,
            backgroundColor: '#FFFFFF',
            willChange: 'clip-path, opacity',
          }}
        />
      </div>
    </div>
  );

  if (inline) return cardInner;

  return (
    <div
      ref={hostRef}
      className="pointer-events-none select-none overflow-hidden"
      style={{
        position: 'absolute',
        inset: 0,
        background: 'transparent',
        zIndex: 35,
      }}
      aria-hidden="true"
    >
      {cardInner}
    </div>
  );
}
