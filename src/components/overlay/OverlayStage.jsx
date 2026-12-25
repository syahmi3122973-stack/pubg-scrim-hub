import React, { useEffect, useMemo, useRef, useState } from 'react';
import { diyEliminatedBanner, getStageOutputSize, resolveConfigForScene } from './presets';
import ElimKillFlareBanner from './ElimKillFlareBanner';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  drawErangelSimulation,
  drawSafeZones,
  getActiveSponsors,
  getCachedImage,
  getCornerStageRect,
  getElimNotificationRect,
  getImageSourceRect,
  getInGameStandingsRect,
  getLogoTransformBox,
  getPodiumStageRect,
  getSponsorImageTransformBox,
  getStandingsSourceRect,
  getTextSourceRect,
  getTickerStageRect,
  renderElimNotificationGuide,
  renderEliminatedNotification,
  renderLayerOnStage,
  renderSourceLayer,
  renderStingerFrame,
  syncVideoPlayback,
} from './overlayEngine';

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export default function OverlayStage({
  config,
  backdrop,
  customBackdropUrl = null,
  showSafeZones,
  loopPaused,
  stingerRunKey,
  layer = 'all',
  isObs = false,
  activeSceneId = null,
  selectedLayerKey = 'logo',
  previewSponsorId = null,
  onSelectLayer = null,
  onActiveSponsorChange,
  onStingerActiveChange,
  onUpdateLoopTransform = null,
  onUpdateSponsorTransform = null,
  onUpdateSource = null,
  elimNoticeEvent = null,
  elimPreviewOverride = null,
}) {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);

  const [dragState, setDragState] = useState(null);
  const [hoveredTarget, setHoveredTarget] = useState(null);
  const [armedSideRankKey, setArmedSideRankKey] = useState(null);
  const [activeFlareElim, setActiveFlareElim] = useState(null);
  const armedSideRankElRef = useRef(null);
  const activeFlareKeyRef = useRef(0);
  const stageResolution = config?.stageResolution;
  const outputSize = useMemo(() => getStageOutputSize({ stageResolution }), [stageResolution]);

  const configRef = useRef(config);
  const outputSizeRef = useRef(outputSize);
  const backdropRef = useRef(backdrop);
  const customBackdropUrlRef = useRef(customBackdropUrl);
  const loopPausedRef = useRef(loopPaused);
  const showSafeZonesRef = useRef(showSafeZones);
  const layerRef = useRef(layer);
  const activeSceneIdRef = useRef(activeSceneId);
  const selectedLayerKeyRef = useRef(selectedLayerKey);
  const previewSponsorIdRef = useRef(previewSponsorId);
  const onActiveSponsorChangeRef = useRef(onActiveSponsorChange);
  const onStingerActiveChangeRef = useRef(onStingerActiveChange);
  const onUpdateSourceRef = useRef(onUpdateSource);
  const interactiveLayersRef = useRef([]);
  const elimNoticeRef = useRef(elimNoticeEvent);
  const elimPreviewOverrideRef = useRef(elimPreviewOverride);

  useEffect(() => {
    configRef.current = config;
    outputSizeRef.current = outputSize;
    backdropRef.current = backdrop;
    customBackdropUrlRef.current = customBackdropUrl;
    loopPausedRef.current = loopPaused;
    showSafeZonesRef.current = showSafeZones;
    layerRef.current = layer;
    activeSceneIdRef.current = activeSceneId;
    selectedLayerKeyRef.current = selectedLayerKey;
    previewSponsorIdRef.current = previewSponsorId;
    onActiveSponsorChangeRef.current = onActiveSponsorChange;
    onStingerActiveChangeRef.current = onStingerActiveChange;
    onUpdateSourceRef.current = onUpdateSource;
    elimNoticeRef.current = elimNoticeEvent;
    elimPreviewOverrideRef.current = elimPreviewOverride;
  });

  const stingerStartRef = useRef(null);
  const lastStingerKeyRef = useRef(stingerRunKey);
  const wasStingerActiveRef = useRef(false);
  const lastSponsorIdxRef = useRef(-1);
  const activeElimRef = useRef({ key: 0, startPerf: 0, notice: null });
  const elimQueueRef = useRef([]);
  const seenElimKeysRef = useRef(new Set());

  useEffect(() => {
    getCachedImage(diyEliminatedBanner);
  }, []);

  useEffect(() => {
    (config?.sponsors || []).forEach((sp) => {
      if (sp?.logoDataUrl) getCachedImage(sp.logoDataUrl);
    });
  }, [config?.sponsors]);

  useEffect(() => {
    if (config?.stinger?.emblemDataUrl) {
      getCachedImage(config.stinger.emblemDataUrl);
    }
  }, [config?.stinger?.emblemDataUrl]);

  useEffect(() => {
    const targetSceneId = activeSceneId || config?.activeSceneId;
    const allSources = [];
    (config?.scenes || []).forEach((sc) => {
      const isTarget = sc.id === targetSceneId;
      // In OBS mode, only preload assets for the active/locked scene to avoid unnecessary egress
      if (isObs && !isTarget) return;
      if (sc?.imageDataUrl) getCachedImage(sc.imageDataUrl);
      (sc?.sources || []).forEach((src) => {
        if (src?.dataUrl && src?.visible !== false) getCachedImage(src.dataUrl);
        if (isTarget) {
          allSources.push(src);
        }
      });
    });
    syncVideoPlayback(allSources, !isObs && loopPaused);
  }, [config?.scenes, config?.activeSceneId, activeSceneId, loopPaused, isObs]);

  useEffect(() => {
    if (stingerRunKey !== lastStingerKeyRef.current) {
      lastStingerKeyRef.current = stingerRunKey;
      if (stingerRunKey > 0) {
        stingerStartRef.current = performance.now();
      }
    }
  }, [stingerRunKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let lastNow = performance.now();
    let elapsed = 0;

    const tick = (now) => {
      const dt = Math.min(100, now - lastNow);
      lastNow = now;
      if (!loopPausedRef.current) {
        elapsed += dt;
      }

      const cfg = configRef.current;
      const activeLayer = layerRef.current || 'all';
      const stageW = STAGE_WIDTH;
      const stageH = STAGE_HEIGHT;
      const { width: outW, height: outH, scale: outScale } = outputSizeRef.current;
      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, outW, outH);
      ctx.setTransform(outScale, 0, 0, outScale, 0, 0);

      if (!isObs && activeLayer === 'all') {
        const bgMode = backdropRef.current;
        if (bgMode === 'erangel') {
          drawErangelSimulation(ctx, stageW, stageH, elapsed);
        } else if (bgMode === 'custom' && customBackdropUrlRef.current) {
          const customImg = getCachedImage(customBackdropUrlRef.current);
          if (customImg) {
            ctx.drawImage(customImg, 0, 0, stageW, stageH);
          }
        }
      }

      const scenes = cfg?.scenes || [];
      const targetSceneId = activeSceneIdRef.current || cfg?.activeSceneId;
      const activeScene =
        scenes.find((s) => s.id === targetSceneId) || scenes[0] || null;
      const sceneCfg = resolveConfigForScene(cfg, targetSceneId);
      const previewId = !isObs ? previewSponsorIdRef.current : null;

      if (activeLayer === 'all' || activeLayer === 'loop' || activeLayer === 'scene') {
        const sceneSources = Array.isArray(activeScene?.sources) ? activeScene.sources : [];
        for (let i = sceneSources.length - 1; i >= 0; i--) {
          const src = sceneSources[i];
          if (src && src.visible !== false) {
            renderSourceLayer(ctx, sceneCfg, src, elapsed, previewId);
          }
        }
      } else if (
        activeLayer === 'logo-only' ||
        activeLayer === 'corner' ||
        activeLayer === 'ticker' ||
        activeLayer === 'podium'
      ) {
        renderLayerOnStage(ctx, sceneCfg, activeLayer, elapsed, previewId);
      }

      const activeSponsors = getActiveSponsors(sceneCfg);
      if (activeSponsors.length > 0 && onActiveSponsorChangeRef.current) {
        const hold = Math.max(1500, (Number(sceneCfg?.loop?.logoDurationSec) || 3.5) * 1000);
        const idx = Math.floor(elapsed / hold) % activeSponsors.length;
        if (idx !== lastSponsorIdxRef.current) {
          lastSponsorIdxRef.current = idx;
          onActiveSponsorChangeRef.current(idx);
        }
      }

      const elimSrc = Array.isArray(activeScene?.sources)
        ? activeScene.sources.find((s) => s?.type === 'elim-notification')
        : null;
      const isInGameStandingsScene =
        activeScene?.id === 'in-game-standings' ||
        (Array.isArray(activeScene?.sources) &&
          activeScene.sources.some((s) => s?.type === 'ingame-standings' && s?.visible !== false));
      const canShowElim = elimSrc
        ? elimSrc.visible !== false
        : !activeScene?.elimNotificationSeeded && isInGameStandingsScene;

      const elimIsFlare = elimSrc?.animPreset === 'crimson-flare-5phase';
      const elimDuration = elimIsFlare ? 3910 : Math.max(2000, Number(elimSrc?.durationMs) || 6000);
      const elimOverride = !isObs ? elimPreviewOverrideRef.current : null;

      // Enqueue unseen elimination notices strictly in chronological press order without interrupting active playback
      const rawEvt = elimNoticeRef.current;
      const evtList = Array.isArray(rawEvt) ? rawEvt : rawEvt ? [rawEvt] : [];
      const candidates = cfg?.standings?.lastElimNotice
        ? [...evtList, cfg.standings.lastElimNotice]
        : evtList;
      if (candidates.length > 1) {
        candidates.sort((a, b) => (Number(a?.triggeredAt) || 0) - (Number(b?.triggeredAt) || 0));
      }
      const nowWall = Date.now();
      let queuedAdded = false;
      for (const cand of candidates) {
        const ts = Number(cand?.triggeredAt) || 0;
        if (!ts) continue;
        const evKey = `${cand.teamId || cand.id || cand.teamName || 'team'}:${ts}`;
        if (seenElimKeysRef.current.has(evKey) || nowWall - ts >= 25000) continue;
        seenElimKeysRef.current.add(evKey);
        if (seenElimKeysRef.current.size > 80) {
          const oldest = seenElimKeysRef.current.values().next().value;
          seenElimKeysRef.current.delete(oldest);
        }
        elimQueueRef.current.push(cand);
        queuedAdded = true;
      }
      if (queuedAdded && elimQueueRef.current.length > 1) {
        elimQueueRef.current.sort((a, b) => (Number(a?.triggeredAt) || 0) - (Number(b?.triggeredAt) || 0));
      }
      if (elimQueueRef.current.length > 10) {
        elimQueueRef.current = elimQueueRef.current.slice(-10);
      }

      if (activeElimRef.current.notice && now - activeElimRef.current.startPerf >= elimDuration) {
        activeElimRef.current = { key: 0, startPerf: 0, notice: null };
        if (activeFlareKeyRef.current !== 0) {
          activeFlareKeyRef.current = 0;
          setActiveFlareElim(null);
        }
      }
      const layerAllowsElim = activeLayer === 'all' || activeLayer === 'scene' || activeLayer === 'loop';
      if (!activeElimRef.current.notice && canShowElim && layerAllowsElim && elimQueueRef.current.length > 0) {
        const nextNotice = elimQueueRef.current.shift();
        if (nextNotice) {
          activeElimRef.current = {
            key: nextNotice.triggeredAt,
            startPerf: now,
            notice: nextNotice,
          };
          if (elimIsFlare) {
            const matchedRow = !nextNotice.logoUrl
              ? (cfg?.standings?.rows || []).find((r) => r?.id === nextNotice.teamId)
              : null;
            const enrichedNotice =
              matchedRow?.logoUrl && !nextNotice.logoUrl
                ? { ...nextNotice, logoUrl: matchedRow.logoUrl }
                : nextNotice;
            activeFlareKeyRef.current = nextNotice.triggeredAt;
            setActiveFlareElim({ key: nextNotice.triggeredAt, notice: enrichedNotice });
          } else if (activeFlareKeyRef.current !== 0) {
            activeFlareKeyRef.current = 0;
            setActiveFlareElim(null);
          }
        }
      }

      if (
        (canShowElim || elimOverride) &&
        layerAllowsElim
      ) {
        if (elimOverride?.notice) {
          const overrideNotice = elimOverride.notice;
          renderEliminatedNotification(
            ctx,
            overrideNotice,
            Math.max(0, Math.min(elimDuration, Number(elimOverride.elapsedMs) || 0)),
            elimDuration,
            elimSrc
          );
        } else {
          const elimElapsed = activeElimRef.current.notice
            ? now - activeElimRef.current.startPerf
            : Infinity;
          if (activeElimRef.current.notice && elimElapsed < elimDuration) {
            const rawNotice = activeElimRef.current.notice;
            const matchedRow = !rawNotice.logoUrl
              ? (cfg?.standings?.rows || []).find((r) => r?.id === rawNotice.teamId)
              : null;
            const enrichedNotice =
              matchedRow?.logoUrl && !rawNotice.logoUrl
                ? { ...rawNotice, logoUrl: matchedRow.logoUrl }
                : rawNotice;
            renderEliminatedNotification(ctx, enrichedNotice, elimElapsed, elimDuration, elimSrc);
          } else if (!isObs && elimSrc && selectedLayerKeyRef.current === elimSrc.id) {
            renderElimNotificationGuide(ctx, elimSrc);
          }
        }
      }

      if (
        (activeLayer === 'all' || activeLayer === 'stinger') &&
        stingerStartRef.current !== null &&
        cfg?.stinger
      ) {
        const duration = Math.max(400, Number(cfg.stinger.durationMs) || 1400);
        const sElapsed = now - stingerStartRef.current;
        if (sElapsed < duration) {
          renderStingerFrame(ctx, cfg.stinger, sElapsed / duration);
          if (!wasStingerActiveRef.current) {
            wasStingerActiveRef.current = true;
            onStingerActiveChangeRef.current?.(true);
          }
        } else {
          stingerStartRef.current = null;
          if (wasStingerActiveRef.current) {
            wasStingerActiveRef.current = false;
            onStingerActiveChangeRef.current?.(false);
          }
        }
      }

      if (!isObs && showSafeZonesRef.current) {
        drawSafeZones(ctx, stageW, stageH);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isObs]);

  const stageStyle = useMemo(() => {
    if (isObs || backdrop === 'chroma' || backdrop === 'transparent') {
      return { background: 'transparent', backgroundColor: 'transparent' };
    }
    if (backdrop === 'alpha') {
      return {
        backgroundColor: '#0c0c10',
        backgroundImage:
          'linear-gradient(45deg, rgba(255,255,255,0.05) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.05) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.05) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.05) 75%)',
        backgroundSize: '24px 24px',
        backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0',
      };
    }
    return { backgroundColor: '#070709' };
  }, [isObs, backdrop]);

  const interactiveLayers = useMemo(() => {
    if (isObs) return [];
    const scenes = config?.scenes || [];
    const targetSceneId = activeSceneId || config?.activeSceneId;
    const activeScene = scenes.find((s) => s.id === targetSceneId) || scenes[0] || null;
    const sceneCfg = resolveConfigForScene(config, targetSceneId);
    const sources = Array.isArray(activeScene?.sources) ? activeScene.sources : [];
    const items = [];
    const allowAll = layer === 'all' || layer === 'loop';
    const total = sources.length;

    sources.forEach((src, idx) => {
      if (!src || src.visible === false) return;
      const zOrder = 10 + (total - idx);

      if (src.type === 'image' && allowAll && typeof onUpdateSource === 'function') {
        items.push({
          key: src.id,
          sourceId: src.id,
          sourceType: 'image',
          label: src.name || 'Imej',
          box: getImageSourceRect(src),
          minS: 0.08,
          maxS: 4.5,
          accent: src.isFrame ? '#38BDF8' : '#D7FF00',
          zOrder,
        });
        return;
      }

      if (src.type === 'video' && allowAll && typeof onUpdateSource === 'function') {
        items.push({
          key: src.id,
          sourceId: src.id,
          sourceType: 'video',
          label: src.name || 'Video MP4',
          box: getImageSourceRect(src),
          minS: 0.08,
          maxS: 4.5,
          accent: '#A855F7',
          zOrder,
        });
        return;
      }

      if (
        (src.type === 'text' || src.type === 'match-label') &&
        allowAll &&
        typeof onUpdateSource === 'function'
      ) {
        const isMatchLabel = src.type === 'match-label';
        items.push({
          key: src.id,
          sourceId: src.id,
          sourceType: src.type,
          label: src.name || (isMatchLabel ? 'Label Match' : 'Teks'),
          box: getTextSourceRect(
            src,
            isMatchLabel ? config?.standings?.matchLabel || 'Match 1 / 6' : 'TEKS SIARAN'
          ),
          minS: 0.25,
          maxS: 4.0,
          accent: isMatchLabel ? '#D7FF00' : '#38BDF8',
          zOrder,
        });
        return;
      }

      if (
        src.type === 'elim-notification' &&
        selectedLayerKey === src.id &&
        allowAll &&
        typeof onUpdateSource === 'function'
      ) {
        items.push({
          key: src.id,
          sourceId: src.id,
          sourceType: 'elim-notification',
          label: src.name || 'Notifikasi Eliminated',
          box: getElimNotificationRect(src),
          minS: 0.35,
          maxS: 2.5,
          accent: '#F43F5E',
          zOrder: zOrder + 50,
        });
        return;
      }

      if (src.type === 'ingame-standings' && allowAll && typeof onUpdateSource === 'function') {
        items.push({
          key: src.id,
          sourceId: src.id,
          sourceType: 'ingame-standings',
          label: src.name || 'In-Game Standings',
          box: getInGameStandingsRect(config, src),
          srcXPct: src.xPct ?? 50,
          srcYPct: src.yPct ?? 50,
          minS: 0.25,
          maxS: 2.5,
          accent: '#D7FF00',
          zOrder: zOrder + 25,
        });
        return;
      }

      if (src.type === 'standings' && allowAll && typeof onUpdateSource === 'function') {
        items.push({
          key: src.id,
          sourceId: src.id,
          sourceType: 'standings',
          label: src.name || 'Standings',
          box: getStandingsSourceRect(src),
          minS: 0.2,
          maxS: 2.0,
          accent: '#FACC15',
          zOrder,
        });
        return;
      }

      if (src.type === 'logo-loop' && (allowAll || layer === 'logo-only')) {
        const targetSponsor = previewSponsorId
          ? (sceneCfg?.sponsors || []).find((s) => s.id === previewSponsorId && s.active) ||
            (sceneCfg?.sponsors || []).find((s) => s.id === previewSponsorId)
          : null;
        if (targetSponsor && typeof onUpdateSponsorTransform === 'function') {
          items.push({
            key: 'sponsor-img',
            sourceId: src.id,
            sponsorId: targetSponsor.id,
            label: targetSponsor.name || 'Logo Imej',
            box: getSponsorImageTransformBox(sceneCfg, targetSponsor),
            minS: 0.25,
            maxS: 3.0,
            accent: targetSponsor.accentColor || '#FACC15',
            zOrder,
          });
        } else if (typeof onUpdateLoopTransform === 'function') {
          items.push({
            key: src.id,
            sourceId: src.id,
            loopLayerKey: 'logo',
            label: src.name || 'Kotak Logo',
            box: getLogoTransformBox(sceneCfg),
            xKey: 'logoStageX',
            yKey: 'logoStageY',
            sKey: 'logoStageScale',
            minS: 0.25,
            maxS: 2.5,
            accent: '#FACC15',
            zOrder,
          });
        }
        return;
      }

      if (src.type === 'corner' && (allowAll || layer === 'corner') && typeof onUpdateLoopTransform === 'function') {
        const rect = getCornerStageRect(sceneCfg);
        items.push({
          key: src.id,
          sourceId: src.id,
          loopLayerKey: 'corner',
          label: src.name || 'Corner Badge',
          box: { cx: rect.cx, cy: rect.cy, halfW: rect.w / 2, halfH: rect.h / 2, scale: rect.scale },
          xKey: 'cornerStageX',
          yKey: 'cornerStageY',
          sKey: 'cornerScale',
          minS: 0.35,
          maxS: 2.2,
          accent: '#38BDF8',
          zOrder,
        });
        return;
      }

      if (src.type === 'ticker' && (allowAll || layer === 'ticker') && typeof onUpdateLoopTransform === 'function') {
        const rect = getTickerStageRect(sceneCfg);
        items.push({
          key: src.id,
          sourceId: src.id,
          loopLayerKey: 'ticker',
          label: src.name || 'Ticker Bar',
          box: { cx: rect.cx, cy: rect.cy, halfW: rect.w / 2, halfH: rect.h / 2, scale: rect.scale },
          xKey: 'tickerStageX',
          yKey: 'tickerStageY',
          sKey: 'tickerScale',
          minS: 0.35,
          maxS: 1.5,
          accent: '#34D399',
          zOrder,
        });
        return;
      }

      if (src.type === 'podium' && (allowAll || layer === 'podium') && typeof onUpdateLoopTransform === 'function') {
        const rect = getPodiumStageRect(sceneCfg);
        items.push({
          key: src.id,
          sourceId: src.id,
          loopLayerKey: 'podium',
          label: src.name || 'Podium Card',
          box: { cx: rect.cx, cy: rect.cy, halfW: rect.w / 2, halfH: rect.h / 2, scale: rect.scale },
          xKey: 'podiumStageX',
          yKey: 'podiumStageY',
          sKey: 'podiumScale',
          minS: 0.35,
          maxS: 2.2,
          accent: '#A78BFA',
          zOrder,
        });
      }
    });

    return items.map((it) => {
      const width = ((it.box.halfW * 2) / STAGE_WIDTH) * 100;
      const height = ((it.box.halfH * 2) / STAGE_HEIGHT) * 100;
      return {
        ...it,
        left: ((it.box.cx - it.box.halfW) / STAGE_WIDTH) * 100,
        top: ((it.box.cy - it.box.halfH) / STAGE_HEIGHT) * 100,
        width,
        height,
        isFullCanvas: width >= 92 && height >= 92,
        xPct: Math.round((it.box.cx / STAGE_WIDTH) * 1000) / 10,
        yPct: Math.round((it.box.cy / STAGE_HEIGHT) * 1000) / 10,
        scalePct: Math.round((it.sponsorId ? it.box.imgScale : it.box.scale) * 100),
      };
    });
  }, [
    isObs,
    layer,
    config,
    activeSceneId,
    selectedLayerKey,
    previewSponsorId,
    onUpdateLoopTransform,
    onUpdateSponsorTransform,
    onUpdateSource,
  ]);

  useEffect(() => {
    interactiveLayersRef.current = interactiveLayers;
  }, [interactiveLayers]);

  useEffect(() => {
    setArmedSideRankKey(null);
  }, [activeSceneId]);

  useEffect(() => {
    if (!armedSideRankKey) return undefined;
    const onOutsidePointerDown = (ev) => {
      const boxEl = armedSideRankElRef.current;
      if (boxEl && boxEl.contains(ev.target)) return;
      setArmedSideRankKey(null);
    };
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        setArmedSideRankKey(null);
        return;
      }
      if (
        ev.key !== 'ArrowLeft' &&
        ev.key !== 'ArrowRight' &&
        ev.key !== 'ArrowUp' &&
        ev.key !== 'ArrowDown'
      ) {
        return;
      }
      const tag = ev.target?.tagName;
      if (
        ev.target?.isContentEditable ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT'
      ) {
        return;
      }
      const item = interactiveLayersRef.current.find((it) => it.key === armedSideRankKey);
      const updateSource = onUpdateSourceRef.current;
      if (!item || !item.sourceId || typeof updateSource !== 'function') return;

      ev.preventDefault();
      const pxStep = ev.shiftKey ? 10 : 1;
      const stepXPct = (pxStep / STAGE_WIDTH) * 100;
      const stepYPct = (pxStep / STAGE_HEIGHT) * 100;
      let dxPct = 0;
      let dyPct = 0;
      if (ev.key === 'ArrowLeft') dxPct = -stepXPct;
      else if (ev.key === 'ArrowRight') dxPct = stepXPct;
      else if (ev.key === 'ArrowUp') dyPct = -stepYPct;
      else if (ev.key === 'ArrowDown') dyPct = stepYPct;

      const curX = Number(item.srcXPct ?? 50);
      const curY = Number(item.srcYPct ?? 50);
      const nextX = clamp(Math.round((curX + dxPct) * 100) / 100, -60, 160);
      const nextY = clamp(Math.round((curY + dyPct) * 100) / 100, -60, 160);
      updateSource(item.sourceId, { xPct: nextX, yPct: nextY }, { immediateRemote: false });
    };
    window.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [armedSideRankKey]);

  const beginLayerPointerAction = (item, mode, corner, e) => {
    if (!stageRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (item.sourceType === 'ingame-standings' && armedSideRankKey !== item.key) {
      setArmedSideRankKey(item.key);
      onSelectLayer?.(item.key, item.sourceId || null);
      return;
    }
    onSelectLayer?.(item.key, item.sourceId || null);

    const rect = stageRef.current.getBoundingClientRect();
    const origX = (item.box.cx / STAGE_WIDTH) * 100;
    const origY = (item.box.cy / STAGE_HEIGHT) * 100;
    const origSrcX = item.srcXPct ?? origX;
    const origSrcY = item.srcYPct ?? origY;
    const origScale = item.sponsorId ? item.box.imgScale : item.box.scale;
    const origOffX = item.box.imgOffsetX || 0;
    const origOffY = item.box.imgOffsetY || 0;
    const boxScale = item.box.boxScale || 1;
    const startX = e.clientX;
    const startY = e.clientY;
    const centerPxX = rect.left + (origX / 100) * rect.width;
    const centerPxY = rect.top + (origY / 100) * rect.height;
    const origDist = Math.max(18, Math.hypot(startX - centerPxX, startY - centerPxY));

    setDragState({ target: item.key, mode, corner, snapped: null });
    let lastSnapKey = '';

    const onMove = (ev) => {
      if (item.sourceType && onUpdateSource) {
        if (mode === 'move') {
          let dxPct = ((ev.clientX - startX) / rect.width) * 100;
          let dyPct = ((ev.clientY - startY) / rect.height) * 100;
          let snapped = null;
          if (item.sourceType === 'ingame-standings') {
            const snapZone = 1.6;
            const candLeft = item.left + dxPct;
            const candRight = candLeft + item.width;
            const candTop = item.top + dyPct;
            const candBottom = candTop + item.height;
            const snapLeft = Math.abs(candLeft) <= snapZone;
            const snapRight = !snapLeft && Math.abs(candRight - 100) <= snapZone;
            const snapTop = Math.abs(candTop) <= snapZone;
            const snapBottom = !snapTop && Math.abs(candBottom - 100) <= snapZone;
            if (snapLeft) dxPct = -item.left;
            else if (snapRight) dxPct = 100 - (item.left + item.width);
            if (snapTop) dyPct = -item.top;
            else if (snapBottom) dyPct = 100 - (item.top + item.height);
            if (snapLeft || snapRight || snapTop || snapBottom) {
              snapped = { left: snapLeft, right: snapRight, top: snapTop, bottom: snapBottom };
            }
          }
          const snapKey = snapped
            ? `${snapped.left ? 'L' : ''}${snapped.right ? 'R' : ''}${snapped.top ? 'T' : ''}${snapped.bottom ? 'B' : ''}`
            : '';
          if (snapKey !== lastSnapKey) {
            lastSnapKey = snapKey;
            setDragState({ target: item.key, mode, corner, snapped });
          }
          const boundMin =
            item.sourceType === 'elim-notification'
              ? 4
              : item.sourceType === 'ingame-standings'
              ? -60
              : -25;
          const boundMax =
            item.sourceType === 'elim-notification'
              ? 96
              : item.sourceType === 'ingame-standings'
              ? 160
              : 125;
          const roundX = snapped?.left || snapped?.right ? 100 : 10;
          const roundY = snapped?.top || snapped?.bottom ? 100 : 10;
          const nextX = clamp(Math.round((origSrcX + dxPct) * roundX) / roundX, boundMin, boundMax);
          const nextY = clamp(Math.round((origSrcY + dyPct) * roundY) / roundY, boundMin, boundMax);
          onUpdateSource(item.sourceId, { xPct: nextX, yPct: nextY }, { immediateRemote: false });
        } else {
          const curDist = Math.max(10, Math.hypot(ev.clientX - centerPxX, ev.clientY - centerPxY));
          const nextScale = clamp(
            Math.round(origScale * (curDist / origDist) * 100) / 100,
            item.minS,
            item.maxS
          );
          onUpdateSource(item.sourceId, { scale: nextScale }, { immediateRemote: false });
        }
        return;
      }

      if (item.sponsorId && onUpdateSponsorTransform) {
        if (mode === 'move') {
          const dxStage = ((ev.clientX - startX) / rect.width) * STAGE_WIDTH;
          const dyStage = ((ev.clientY - startY) / rect.height) * STAGE_HEIGHT;
          const nextOffX = Math.round(clamp(origOffX + dxStage / boxScale, -900, 900));
          const nextOffY = Math.round(clamp(origOffY + dyStage / boxScale, -500, 500));
          onUpdateSponsorTransform(item.sponsorId, {
            imgOffsetX: nextOffX,
            imgOffsetY: nextOffY,
          });
        } else {
          const curDist = Math.max(10, Math.hypot(ev.clientX - centerPxX, ev.clientY - centerPxY));
          const nextScale = clamp(
            Math.round(origScale * (curDist / origDist) * 100) / 100,
            item.minS,
            item.maxS
          );
          onUpdateSponsorTransform(item.sponsorId, { imgScale: nextScale });
        }
        return;
      }

      if (mode === 'move') {
        const dxPct = ((ev.clientX - startX) / rect.width) * 100;
        const dyPct = ((ev.clientY - startY) / rect.height) * 100;
        const nextX = clamp(Math.round((origX + dxPct) * 10) / 10, 4, 96);
        const nextY = clamp(Math.round((origY + dyPct) * 10) / 10, 4, 96);
        onUpdateLoopTransform?.({ [item.xKey]: nextX, [item.yKey]: nextY });
      } else {
        const curDist = Math.max(10, Math.hypot(ev.clientX - centerPxX, ev.clientY - centerPxY));
        const nextScale = clamp(
          Math.round(origScale * (curDist / origDist) * 100) / 100,
          item.minS,
          item.maxS
        );
        onUpdateLoopTransform?.({ [item.sKey]: nextScale });
      }
    };

    const onUp = () => {
      setDragState(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      ref={stageRef}
      className={
        isObs
          ? 'w-screen h-screen bg-transparent overflow-hidden'
          : 'relative isolate z-0 w-full aspect-video rounded-xl select-none'
      }
      style={isObs ? stageStyle : undefined}
    >
      <div
        className={
          isObs
            ? 'w-full h-full'
            : `w-full h-full rounded-xl overflow-hidden border border-white/[0.12] ${
                backdrop === 'chroma' || backdrop === 'transparent' ? 'bg-transparent' : 'bg-[#070709]'
              }`
        }
        style={isObs ? undefined : stageStyle}
      >
        <canvas
          ref={canvasRef}
          width={outputSize.width}
          height={outputSize.height}
          className="w-full h-full block object-contain pointer-events-none"
        />
      </div>

      {(() => {
        const scList = config?.scenes || [];
        const scId = activeSceneId || config?.activeSceneId;
        const scObj = scList.find((s) => s.id === scId) || scList[0] || null;
        const elSrc = Array.isArray(scObj?.sources)
          ? scObj.sources.find((s) => s?.type === 'elim-notification')
          : null;
        if (elSrc?.animPreset !== 'crimson-flare-5phase') return null;
        const layerOk = layer === 'all' || layer === 'scene' || layer === 'loop';
        if (!layerOk) return null;
        const canShow = elSrc.visible !== false;
        const ov = !isObs ? elimPreviewOverride : null;
        if (!canShow && !ov) return null;

        const posProps = {
          xPct: Number.isFinite(Number(elSrc.xPct)) ? Number(elSrc.xPct) : 50,
          yPct: Number.isFinite(Number(elSrc.yPct)) ? Number(elSrc.yPct) : 18.5,
          scale: Number.isFinite(Number(elSrc.scale)) ? Number(elSrc.scale) : 1,
          opacity: Number.isFinite(Number(elSrc.opacity)) ? Number(elSrc.opacity) : 1,
        };

        if (ov?.notice) {
          const n = ov.notice;
          return (
            <ElimKillFlareBanner
              killCount={n.kills ?? 5}
              tierText={n.tierText || elSrc.flareTierText || ''}
              teamLogoUrl={n.logoUrl || ''}
              teamTag={n.teamTag || n.teamName || 'TEAM'}
              countryFlag={n.countryFlag || elSrc.flareCountryFlag || ''}
              countryCode={n.countryCode || elSrc.flareCountryCode || ''}
              previewElapsedMs={Math.max(0, Math.min(3910, Number(ov.elapsedMs) || 0))}
              {...posProps}
            />
          );
        }

        if (activeFlareElim?.notice) {
          const n = activeFlareElim.notice;
          return (
            <ElimKillFlareBanner
              key={`kf-live-${activeFlareElim.key}`}
              replayKey={activeFlareElim.key}
              killCount={n.kills ?? 0}
              tierText={n.tierText || elSrc.flareTierText || ''}
              teamLogoUrl={n.logoUrl || ''}
              teamTag={n.teamTag || n.teamName || 'TEAM'}
              countryFlag={n.countryFlag || elSrc.flareCountryFlag || ''}
              countryCode={n.countryCode || elSrc.flareCountryCode || ''}
              onComplete={() => {
                if (activeFlareKeyRef.current === activeFlareElim.key) {
                  activeFlareKeyRef.current = 0;
                  setActiveFlareElim(null);
                  activeElimRef.current = { key: 0, startPerf: 0, notice: null };
                }
              }}
              {...posProps}
            />
          );
        }

        if (!isObs && selectedLayerKey === elSrc.id) {
          return (
            <ElimKillFlareBanner
              staticGuide
              killCount={5}
              tierText={elSrc.flareTierText || 'DOMINATING'}
              teamTag="DIY"
              countryFlag={elSrc.flareCountryFlag || ''}
              countryCode={elSrc.flareCountryCode || 'TUR'}
              {...posProps}
            />
          );
        }

        return null;
      })()}

      {!isObs && dragState?.snapped && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-50">
          {dragState.snapped.left && (
            <div className="absolute inset-y-0 left-0 w-[2px] bg-[#D7FF00] shadow-[0_0_8px_#D7FF00]" />
          )}
          {dragState.snapped.right && (
            <div className="absolute inset-y-0 right-0 w-[2px] bg-[#D7FF00] shadow-[0_0_8px_#D7FF00]" />
          )}
          {dragState.snapped.top && (
            <div className="absolute inset-x-0 top-0 h-[2px] bg-[#D7FF00] shadow-[0_0_8px_#D7FF00]" />
          )}
          {dragState.snapped.bottom && (
            <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#D7FF00] shadow-[0_0_8px_#D7FF00]" />
          )}
        </div>
      )}

      {interactiveLayers.map((item) => {
        const isSideRankLock = item.sourceType === 'ingame-standings';
        const isArmed = !isSideRankLock || armedSideRankKey === item.key;
        const isSelected = isArmed && selectedLayerKey === item.key;
        const isHovered = hoveredTarget === item.key;
        const isActive =
          isArmed && (isSelected || isHovered || dragState?.target === item.key);
        const baseZ = item.zOrder || 10;
        const layerZ = item.isFullCanvas
          ? baseZ
          : isSelected
          ? baseZ + 30
          : isActive
          ? baseZ + 15
          : baseZ;
        const pillInsideTop = item.top < 8;
        return (
          <div
            key={item.key}
            ref={isSideRankLock && isArmed ? armedSideRankElRef : undefined}
            role="group"
            aria-label={
              isArmed
                ? `Seret posisi ${item.label}, atau tarik bucu untuk saiz`
                : `Klik untuk aktifkan pindah ${item.label}`
            }
            onPointerEnter={() => setHoveredTarget(item.key)}
            onPointerLeave={() =>
              setHoveredTarget((prev) => (prev === item.key ? null : prev))
            }
            onPointerDown={(e) => beginLayerPointerAction(item, 'move', null, e)}
            style={{
              left: `${item.left}%`,
              top: `${item.top}%`,
              width: `${item.width}%`,
              height: `${item.height}%`,
              borderColor: isActive
                ? item.accent
                : !isArmed && isHovered
                ? `${item.accent}66`
                : isArmed
                ? `${item.accent}55`
                : 'transparent',
              backgroundColor: isActive ? `${item.accent}0D` : 'transparent',
              zIndex: layerZ,
            }}
            className={`absolute rounded-lg transition-colors ${
              isArmed ? 'cursor-move border border-dashed' : 'cursor-pointer border border-dashed'
            } ${isSelected || isActive ? 'border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]' : ''}`}
          >
            {isActive && (
              <div
                style={{ borderColor: `${item.accent}88`, color: item.accent }}
                className={`absolute left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/90 border text-[10px] font-semibold whitespace-nowrap pointer-events-none shadow-lg ${
                  pillInsideTop ? 'top-2' : '-top-7'
                }`}
              >
                {item.label} · X {item.xPct}% · Y {item.yPct}% · {item.scalePct}%
              </div>
            )}
            {!isArmed && isHovered && (
              <div
                style={{ borderColor: `${item.accent}66`, color: item.accent }}
                className={`absolute left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/90 border text-[10px] font-semibold whitespace-nowrap pointer-events-none shadow-lg ${
                  pillInsideTop ? 'top-2' : '-top-7'
                }`}
              >
                Klik untuk aktifkan pindah
              </div>
            )}

            {isArmed &&
              [
                { id: 'nw', pos: '-top-1.5 -left-1.5', cursor: 'cursor-nwse-resize' },
                { id: 'ne', pos: '-top-1.5 -right-1.5', cursor: 'cursor-nesw-resize' },
                { id: 'sw', pos: '-bottom-1.5 -left-1.5', cursor: 'cursor-nesw-resize' },
                { id: 'se', pos: '-bottom-1.5 -right-1.5', cursor: 'cursor-nwse-resize' },
              ].map((h) => (
                <button
                  key={h.id}
                  type="button"
                  aria-label={`Ubah saiz ${item.label} dari bucu ${h.id.toUpperCase()}`}
                  onPointerDown={(e) => beginLayerPointerAction(item, 'resize', h.id, e)}
                  style={{ borderColor: item.accent }}
                  className={`absolute ${h.pos} ${h.cursor} w-3.5 h-3.5 rounded-full bg-white border-2 shadow-md transition-transform hover:scale-125 focus:outline-none ${
                    isActive ? 'opacity-100 scale-100' : 'opacity-65 scale-90'
                  }`}
                />
              ))}
          </div>
        );
      })}
    </div>
  );
}
