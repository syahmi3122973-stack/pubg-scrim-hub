import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  WWCD_BUMPER_HEIGHT,
  WWCD_BUMPER_WIDTH,
  createWwcdBumperRenderer,
  getWwcdBumperTotalDurationMs,
  makeFallbackCrestCanvas,
  mergeWwcdBumper,
} from '../../components/overlay/wwcdBumperEngine';

const easeInOutQuart = (t) =>
  t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;

function loadImageSmart(url) {
  return new Promise((resolve, reject) => {
    const clean = String(url || '').trim();
    if (!clean) {
      reject(new Error('empty'));
      return;
    }
    const img = new Image();
    if (!clean.startsWith('data:') && !clean.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (img.crossOrigin) {
        const retry = new Image();
        retry.onload = () => resolve(retry);
        retry.onerror = reject;
        retry.src = clean;
      } else {
        reject(new Error('load failed'));
      }
    };
    img.src = clean;
  });
}

/**
 * Fullscreen 16:9 Broadcast WWCD Bumper player mounted inside Stage, Mini Stage,
 * Remote OBS (`?obs=1`), and Local OBS (`/overlay`).
 * Unmounts completely to transparent when idle (zero GPU/CPU cost when inactive).
 */
export default function WwcdBumperOverlayPlayer({
  event = null,
  bumperConfig = null,
  teamLogoUrl = '',
  baseOrigin = '',
  onComplete = null,
}) {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const onCompleteRef = useRef(onComplete);
  const [loadedLogoImg, setLoadedLogoImg] = useState(null);

  const cfg = useMemo(
    () => mergeWwcdBumper(event?._overrideConfig || bumperConfig),
    [event?._overrideConfig, bumperConfig]
  );

  const resolvedLogoUrl = useMemo(() => {
    const raw = String(teamLogoUrl || event?.logoUrl || '').trim();
    if (!raw) return '';
    if (
      raw.startsWith('data:') ||
      raw.startsWith('blob:') ||
      raw.startsWith('http://') ||
      raw.startsWith('https://')
    ) {
      return raw;
    }
    if (baseOrigin && raw.startsWith('/')) {
      return `${baseOrigin.replace(/\/+$/, '')}${raw}`;
    }
    return raw;
  }, [teamLogoUrl, event?.logoUrl, baseOrigin]);

  const fallbackCrest = useMemo(() => {
    if (!event) return null;
    return makeFallbackCrestCanvas(event.tag || 'WWCD', '#F59E0B', '#DC2626');
  }, [event]);

  const activeLogoRef = useRef(null);
  const cfgRef = useRef(cfg);
  const eventRef = useRef(event);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    cfgRef.current = cfg;
    eventRef.current = event;
  }, [cfg, event]);

  // Decode the real team logo PNG in the background while Intro/Rings/Marquee play
  useEffect(() => {
    let cancelled = false;
    setLoadedLogoImg(null);
    if (!resolvedLogoUrl) return undefined;
    loadImageSmart(resolvedLogoUrl)
      .then((img) => {
        if (!cancelled) setLoadedLogoImg(img);
      })
      .catch(() => {
        // Fallback crest remains active
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedLogoUrl]);

  useEffect(() => {
    activeLogoRef.current = loadedLogoImg || fallbackCrest;
  }, [loadedLogoImg, fallbackCrest]);

  const runKey = event ? `${event._ts || 0}|${event.teamId || event.name || ''}` : '';

  // Drive 60fps one-shot broadcast playback and dissolve cleanly back to transparent
  useEffect(() => {
    if (!runKey) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    if (!rendererRef.current && typeof document !== 'undefined') {
      rendererRef.current = createWwcdBumperRenderer();
    }
    const renderer = rendererRef.current;
    if (!renderer) return undefined;

    let rafId = 0;
    let elapsedMs = 0;
    let lastTs = performance.now();
    let finished = false;

    const drawStep = (now) => {
      const dt = Math.min(50, Math.max(0, now - lastTs));
      lastTs = now;
      const curCfg = cfgRef.current;
      const curEv = eventRef.current;
      if (!curEv) return;

      elapsedMs += dt * (curCfg.speed || 1);
      const totalMs = getWwcdBumperTotalDurationMs(curCfg);
      const t = Math.min(totalMs, elapsedMs);

      // Smooth broadcast dissolve in (0..90ms) and dissolve out (final 400ms) — zero black flash on OBS
      let alpha = 1;
      if (t < 90) {
        alpha = t / 90;
      } else if (t >= totalMs - 400) {
        alpha = 1 - easeInOutQuart(Math.min(1, (t - (totalMs - 400)) / 400));
      }
      canvas.style.opacity = alpha.toFixed(3);

      renderer.renderFrame(
        ctx,
        t,
        curCfg,
        {
          slot: curEv.slot || '01',
          tag: curEv.tag || 'WWCD',
          name: curEv.name || 'WINNER',
          kills: curEv.kills ?? 0,
          match: curEv.match || 'MATCH 1',
          logoSource: activeLogoRef.current,
        },
        { fadeOutAtEnd: false }
      );

      if (elapsedMs >= totalMs) {
        if (!finished) {
          finished = true;
          canvas.style.opacity = '0';
          onCompleteRef.current?.();
        }
        return;
      }
      rafId = requestAnimationFrame(drawStep);
    };

    // Draw first frame immediately at t=0
    canvas.style.opacity = '0';
    rafId = requestAnimationFrame(drawStep);
    return () => cancelAnimationFrame(rafId);
  }, [runKey]);

  if (!event) return null;

  return (
    <div
      data-testid="wwcd-bumper-overlay"
      className="pointer-events-none absolute inset-0 z-[95] overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        width={WWCD_BUMPER_WIDTH}
        height={WWCD_BUMPER_HEIGHT}
        className="w-full h-full block"
      />
    </div>
  );
}
