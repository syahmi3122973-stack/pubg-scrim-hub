import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Grid3X3,
  Image as ImageIcon,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Type,
  Upload,
} from 'lucide-react';
import UmSlider from './UmSlider';
import { OVERLAY_FONT_PRESETS } from './overlayEngine';
import { getSupportedWebmMimeType, normalizeWebmTimestamps } from './webmExporter';
import {
  DEFAULT_STINGER3D,
  STINGER3D_HEIGHT,
  STINGER3D_PALETTES,
  STINGER3D_WIDTH,
  getStinger3dMetrics,
  mergeStinger3d,
} from './stinger3dConfig';
import {
  createStinger3dRenderer,
  ensureStingerFontsLoaded,
} from './stinger3dEngine';
import { mergeOverlayWidgets } from '../../broadcast/components/overlayWidgetsConfig';

const COLOR_GROUPS = [
  {
    title: 'Logo 3D & Dinding Extrusion',
    items: [
      { key: 'faceColor1', label: 'Muka Depan (1)' },
      { key: 'faceColor2', label: 'Muka Depan (2)' },
      { key: 'wallColor1', label: 'Dinding 3D (Atas)' },
      { key: 'wallColor2', label: 'Dinding 3D (Bawah)' },
      { key: 'bevelColor', label: 'Garis Bevel' },
    ],
  },
  {
    title: 'Latar Belakang & Tekstur',
    items: [
      { key: 'bgColor1', label: 'Latar Utama' },
      { key: 'bgColor2', label: 'Latar Tengah' },
      { key: 'stripeColor', label: 'Jalur Serong' },
      { key: 'watermarkColor', label: 'Watermark Outline' },
      { key: 'chevronColor', label: 'Chevron Sudut' },
    ],
  },
  {
    title: 'Teks Lockup & Badge',
    items: [
      { key: 'titleColor', label: 'Teks Tajuk' },
      { key: 'badgeBgColor', label: 'Latar Badge' },
      { key: 'badgeTextColor', label: 'Teks Badge' },
    ],
  },
];

const WIPE_STYLES = [
  { id: 'angled-slash', label: 'Diagonal Sweep (Pro)' },
  { id: 'center-doors', label: 'Center Doors' },
  { id: 'slide-left', label: 'Slide Kiri' },
  { id: 'radial', label: 'Radial' },
  { id: 'fade', label: 'Fade' },
];

const BG_MODES = [
  { id: 'textured', label: 'Gradient + Jalur' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'solid', label: 'Solid' },
  { id: 'alpha', label: 'Alpha Sahaja' },
];

const FX_TOGGLES = [
  { key: 'fxStripes', label: 'Jalur Serong' },
  { key: 'fxWatermark', label: 'Watermark Latar' },
  { key: 'fxChevrons', label: 'Chevron Sudut' },
  { key: 'fxFaceSheen', label: 'Kilauan Muka Logo' },
  { key: 'fxWallSpecular', label: 'Specular Dinding 3D' },
  { key: 'fxDropShadow', label: 'Bayang Kedalaman' },
  { key: 'fxDepthBlur', label: 'Depth Blur (Dekat Skrin)' },
];

function ColorSwatchField({ label, value, onChange }) {
  const safe = /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : '#072227';
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg bg-[#121216] border border-white/[0.08] px-2.5 py-1.5 cursor-pointer hover:border-white/25 transition min-h-[36px]">
      <div className="min-w-0">
        <span className="block text-[11px] font-medium text-zinc-200 truncate">{label}</span>
        <span className="block text-[9px] font-mono uppercase text-zinc-500">{safe}</span>
      </div>
      <input
        type="color"
        aria-label={`Warna ${label}`}
        value={safe}
        onChange={(e) => onChange(e.target.value)}
        className="w-7 h-6 rounded bg-transparent border border-white/15 cursor-pointer shrink-0 p-0.5"
      />
    </label>
  );
}

/**
 * Downscale any uploaded PNG/SVG/JPG to <= 420px PNG DataURL preserving transparency
 * so saved configs stay compact across Supabase / Cloudflare WS sync.
 */
function compressLogoToDataUrl(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maxDim = 420;
        const sw = img.naturalWidth || img.width || maxDim;
        const sh = img.naturalHeight || img.height || maxDim;
        const scale = Math.min(1, maxDim / Math.max(sw, sh));
        const dw = Math.max(1, Math.round(sw * scale));
        const dh = Math.max(1, Math.round(sh * scale));
        const c = document.createElement('canvas');
        c.width = dw;
        c.height = dh;
        const x = c.getContext('2d');
        if (!x) {
          resolve({ dataUrl: src, img });
          return;
        }
        x.drawImage(img, 0, 0, dw, dh);
        const outUrl = c.toDataURL('image/png');
        const outImg = new Image();
        outImg.onload = () => resolve({ dataUrl: outUrl, img: outImg });
        outImg.onerror = () => resolve({ dataUrl: src, img });
        outImg.src = outUrl;
      };
      img.src = src;
    };
    reader.readAsDataURL(fileOrBlob);
  });
}

function loadImageUrl(url) {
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
    img.onerror = reject;
    img.src = clean;
  });
}

/**
 * Pro Producer & Designer Studio for the 3D Extruded Logo Stinger Transition.
 * Works with ANY uploaded organization logo PNG/SVG/JPG and exports transparent WebM Alpha
 * directly for OBS Stinger Transitions.
 */
export default function Stinger3dStudioSection({ config, onChangeOverlayWidgets }) {
  const widgets = useMemo(() => mergeOverlayWidgets(config?.overlayWidgets), [config?.overlayWidgets]);
  const cfg = useMemo(() => mergeStinger3d(widgets.stinger3d), [widgets.stinger3d]);
  const metrics = useMemo(() => getStinger3dMetrics(cfg), [cfg]);

  const [inspectorTab, setInspectorTab] = useState('logo');
  const [previewBg, setPreviewBg] = useState('alpha'); // 'alpha' | 'dark'
  const [isPlaying, setIsPlaying] = useState(true);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [scrubMs, setScrubMs] = useState(0);
  const [dropActive, setDropActive] = useState(false);

  const [loadedLogoImg, setLoadedLogoImg] = useState(null);
  const [logoStatus, setLogoStatus] = useState('Emblem Vektor 3D (Upload PNG bebas)');

  const [copiedJson, setCopiedJson] = useState(false);
  const [importDraft, setImportDraft] = useState('');
  const [importNotice, setImportNotice] = useState('');

  const [exportRes, setExportRes] = useState('1280x720');
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportNotice, setExportNotice] = useState('');

  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const currentMsRef = useRef(0);
  const cfgRef = useRef(cfg);
  const logoRef = useRef(null);
  const playRef = useRef({ isPlaying: true, loop: true });
  const exportAbortRef = useRef(false);
  const isExportingRef = useRef(false);

  const supportedMime = useMemo(() => getSupportedWebmMimeType(), []);

  // Dispose WebGL context cleanly on unmount (prevents GPU context exhaustion)
  useEffect(() => {
    return () => {
      try {
        rendererRef.current?.dispose?.();
      } catch {
        // noop
      }
      rendererRef.current = null;
    };
  }, []);

  // Ensure selected condensed broadcast webfont is loaded before canvas draw
  useEffect(() => {
    let alive = true;
    ensureStingerFontsLoaded(cfg.fontFamily).then(() => {
      if (alive) {
        const canvas = canvasRef.current;
        const renderer = rendererRef.current;
        if (canvas && renderer) {
          const ctx = canvas.getContext('2d');
          if (ctx) renderer.renderFrame(ctx, currentMsRef.current, cfgRef.current, logoRef.current);
        }
      }
    });
    return () => {
      alive = false;
    };
  }, [cfg.fontFamily]);

  // Decode persisted logoDataUrl when present
  useEffect(() => {
    let cancelled = false;
    if (!cfg.logoDataUrl) {
      setLoadedLogoImg(null);
      setLogoStatus('Emblem Vektor 3D (Upload PNG bebas)');
      return undefined;
    }
    loadImageUrl(cfg.logoDataUrl)
      .then((img) => {
        if (!cancelled) {
          setLoadedLogoImg(img);
          setLogoStatus(`Logo Tersimpan (${img.naturalWidth || img.width}×${img.naturalHeight || img.height})`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedLogoImg(null);
          setLogoStatus('Gagal muat logo — guna lalai');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cfg.logoDataUrl]);

  // null triggers pure mathematical Bezier 3D mesh inside stinger3dEngine (infinite sharpness!)
  const activeLogoSource = loadedLogoImg || null;
  const thumbPreviewUrl = cfg.logoDataUrl || '';

  const drawNow = useCallback((ms) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!rendererRef.current && typeof document !== 'undefined') {
      rendererRef.current = createStinger3dRenderer(STINGER3D_WIDTH, STINGER3D_HEIGHT);
    }
    const renderer = rendererRef.current;
    if (!renderer) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderer.renderFrame(ctx, ms, cfgRef.current, logoRef.current);
  }, []);

  // Sync refs & repaint immediately on any designer edit
  useEffect(() => {
    cfgRef.current = cfg;
    logoRef.current = activeLogoSource;
    playRef.current = { isPlaying, loop: loopEnabled };
    drawNow(currentMsRef.current);
  }, [cfg, activeLogoSource, isPlaying, loopEnabled, drawNow]);

  // Smooth 60fps loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let uiAcc = 0;

    const tick = (now) => {
      const dt = Math.min(50, Math.max(0, now - lastTs));
      lastTs = now;
      const ps = playRef.current;
      if (ps.isPlaying && !isExportingRef.current) {
        const m = getStinger3dMetrics(cfgRef.current);
        let nextMs = currentMsRef.current + dt * (cfgRef.current.speed || 1);
        if (nextMs >= m.totalMs) {
          if (ps.loop) {
            // Brief 180ms transparent pause between loops so producer sees exact cut & reveal
            nextMs = 0;
          } else {
            nextMs = m.totalMs;
            playRef.current.isPlaying = false;
            setIsPlaying(false);
          }
        }
        currentMsRef.current = nextMs;
        drawNow(nextMs);

        uiAcc += dt;
        if (uiAcc >= 42 || !playRef.current.isPlaying) {
          uiAcc = 0;
          setScrubMs(Math.round(nextMs));
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    drawNow(currentMsRef.current);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawNow]);

  const patchCfg = useCallback(
    (patch) => {
      if (!onChangeOverlayWidgets) return;
      const next = mergeStinger3d({ ...cfgRef.current, ...patch });
      onChangeOverlayWidgets({
        ...widgets,
        stinger3d: next,
      });
    },
    [onChangeOverlayWidgets, widgets]
  );

  const resetToDefault = useCallback(() => {
    if (!onChangeOverlayWidgets) return;
    onChangeOverlayWidgets({
      ...widgets,
      stinger3d: { ...DEFAULT_STINGER3D, logoDataUrl: cfgRef.current.logoDataUrl || '' },
    });
  }, [onChangeOverlayWidgets, widgets]);

  const playFromStart = useCallback(() => {
    currentMsRef.current = 0;
    setScrubMs(0);
    setIsPlaying(true);
    drawNow(0);
  }, [drawNow]);

  const jumpToMs = useCallback(
    (ms, autoPlay = false) => {
      const m = getStinger3dMetrics(cfgRef.current);
      const clamped = Math.max(0, Math.min(m.totalMs, ms));
      currentMsRef.current = clamped;
      setScrubMs(Math.round(clamped));
      setIsPlaying(autoPlay);
      drawNow(clamped);
    },
    [drawNow]
  );

  const handleUploadLogoFile = useCallback(
    async (fileOrBlob, label = 'PNG') => {
      if (!fileOrBlob) return;
      try {
        const { dataUrl, img } = await compressLogoToDataUrl(fileOrBlob);
        setLoadedLogoImg(img);
        setLogoStatus(`${label} (${img.naturalWidth || img.width}×${img.naturalHeight || img.height})`);
        patchCfg({ logoDataUrl: dataUrl });
        playFromStart();
      } catch {
        setLogoStatus('Fail gambar tidak sah — cuba PNG/SVG/JPG lain.');
      }
    },
    [patchCfg, playFromStart]
  );

  // Global Ctrl+V clipboard paste for instant logo testing from Discord/Photoshop
  useEffect(() => {
    const onPaste = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (!imgItem) return;
      const blob = imgItem.getAsFile();
      if (blob) {
        handleUploadLogoFile(blob, 'Clipboard PNG');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadLogoFile]);

  const handleUseExistingStingerLogo = () => {
    const existing = String(config?.stinger?.emblemDataUrl || '').trim();
    if (!existing) {
      setLogoStatus('Tiada logo dalam Stinger lama — upload PNG terus.');
      return;
    }
    patchCfg({ logoDataUrl: existing.length <= 220000 ? existing : '' });
    playFromStart();
  };

  const handleCopyJson = async () => {
    try {
      const exportable = { ...cfg };
      delete exportable.logoDataUrl;
      await navigator.clipboard.writeText(JSON.stringify(exportable, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      setCopiedJson(false);
    }
  };

  const handleApplyJson = () => {
    try {
      const parsed = JSON.parse(importDraft);
      if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
      // Keep current logo if preset JSON omits logoDataUrl
      const next = { ...parsed };
      if (!('logoDataUrl' in next)) next.logoDataUrl = cfg.logoDataUrl;
      patchCfg(next);
      setImportNotice('Preset JSON berjaya digunakan.');
      setTimeout(() => setImportNotice(''), 2200);
    } catch {
      setImportNotice('Format JSON tidak sah.');
    }
  };

  // Transparent 60fps WebM Alpha Export ready for OBS Stinger Transition
  const handleExportWebm = async () => {
    if (exporting || !supportedMime) return;
    exportAbortRef.current = false;
    isExportingRef.current = true;
    setExporting(true);
    setExportProgress(0);
    setExportNotice('');

    let createdTempRenderer = false;
    let exportRenderer = null;
    try {
      await document.fonts?.ready?.catch(() => {});
      await ensureStingerFontsLoaded(cfgRef.current.fontFamily);
      const [outW, outH] = exportRes === '1920x1080' ? [1920, 1080] : [1280, 720];
      const offCanvas = document.createElement('canvas');
      offCanvas.width = outW;
      offCanvas.height = outH;
      const offCtx = offCanvas.getContext('2d', { alpha: true });
      // Reuse the live preview WebGL context so Chromium/WebView2 never drops context or runs out of GPU slots
      if (rendererRef.current) {
        exportRenderer = rendererRef.current;
      } else {
        exportRenderer = createStinger3dRenderer(STINGER3D_WIDTH, STINGER3D_HEIGHT);
        createdTempRenderer = true;
      }
      if (!offCtx) throw new Error('Gagal cipta kanvas export.');
      offCtx.imageSmoothingEnabled = true;
      offCtx.imageSmoothingQuality = 'high';

      const fps = 60;
      const curCfg = cfgRef.current;
      const curMetrics = getStinger3dMetrics(curCfg);
      const speed = Math.max(0.5, Number(curCfg.speed) || 1);
      const realDurationMs = Math.max(400, Math.round(curMetrics.totalMs / speed));
      const totalFrames = Math.max(24, Math.ceil((realDurationMs / 1000) * fps));

      // Prefer deterministic frame-stepped captureStream(0) + requestFrame() + timestamp normalization
      // (same proven path as webmExporter.js) so slow CPU frames NEVER turn into a choppy 4-5s slow-motion video.
      const dummyProbe = typeof offCanvas.captureStream === 'function' ? offCanvas.captureStream(0) : null;
      const probeTrack = dummyProbe?.getVideoTracks?.()[0];
      const canStepFrame = typeof probeTrack?.requestFrame === 'function';
      probeTrack?.stop?.();

      const stream = offCanvas.captureStream(canStepFrame ? 0 : fps);
      const videoTrack = stream.getVideoTracks()[0];
      const recorder = new MediaRecorder(stream, {
        mimeType: supportedMime,
        videoBitsPerSecond: outW === 1920 ? 28_000_000 : 18_000_000,
      });

      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = (err) => reject(err?.error || new Error('Ralat MediaRecorder.'));
      });

      const renderAt = (tRealMs) => {
        offCtx.save();
        offCtx.setTransform(1, 0, 0, 1, 0, 0);
        offCtx.clearRect(0, 0, outW, outH);
        if (outW !== STINGER3D_WIDTH || outH !== STINGER3D_HEIGHT) {
          offCtx.scale(outW / STINGER3D_WIDTH, outH / STINGER3D_HEIGHT);
        }
        exportRenderer.renderFrame(offCtx, tRealMs * speed, curCfg, logoRef.current);
        offCtx.restore();
      };

      const frameTimes = [];
      if (canStepFrame) {
        const stepDelayMs = outW >= 1920 ? 38 : 26;
        renderAt(0);
        recorder.start();
        videoTrack.requestFrame();
        frameTimes.push(0);
        setExportProgress(1);
        await new Promise((r) => setTimeout(r, stepDelayMs));

        for (let i = 1; i <= totalFrames + 2; i += 1) {
          if (exportAbortRef.current) break;
          const clampedIdx = Math.min(i, totalFrames);
          const tReal = (clampedIdx / totalFrames) * realDurationMs;
          renderAt(tReal);
          videoTrack.requestFrame();
          frameTimes.push(i <= totalFrames ? Math.round(tReal) : realDurationMs + (i - totalFrames));
          setExportProgress(Math.min(99, Math.round((clampedIdx / totalFrames) * 100)));
          await new Promise((r) => setTimeout(r, stepDelayMs));
        }
      } else {
        recorder.start();
        const frameIntervalMs = 1000 / fps;
        const startWall = performance.now();
        for (let i = 0; i <= totalFrames; i += 1) {
          if (exportAbortRef.current) break;
          const tReal = Math.min(realDurationMs, i * frameIntervalMs);
          renderAt(tReal);
          setExportProgress(Math.min(99, Math.round((i / Math.max(1, totalFrames)) * 100)));
          const targetTime = startWall + (i + 1) * frameIntervalMs;
          const waitMs = Math.max(4, targetTime - performance.now());
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      await donePromise;
      stream.getTracks().forEach((tr) => tr.stop());

      if (exportAbortRef.current) {
        setExportNotice('Export dibatalkan.');
        return;
      }

      const rawBlob = new Blob(chunks, { type: supportedMime });
      const blob =
        canStepFrame && frameTimes.length > 0
          ? new Blob(
              [normalizeWebmTimestamps(await rawBlob.arrayBuffer(), frameTimes, realDurationMs)],
              { type: supportedMime }
            )
          : rawBlob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scrimhub-stinger-3d-${outW}x${outH}-cut${curMetrics.obsCutMsAtSpeed}ms.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      setExportProgress(100);
      setExportNotice(
        `Siap! Set OBS Stinger Transition Point kepada ${curMetrics.obsCutMsAtSpeed} ms (${Math.round(curMetrics.cutPointRatio * 100)}%).`
      );
    } catch (err) {
      setExportNotice(`Export gagal: ${err?.message || 'Tidak diketahui'}`);
    } finally {
      if (createdTempRenderer) {
        try {
          exportRenderer?.dispose?.();
        } catch {
          // noop
        }
      }
      isExportingRef.current = false;
      drawNow(currentMsRef.current);
      setExporting(false);
    }
  };

  const phaseButtons = [
    { label: '1. Fly-In', ms: Math.round(metrics.cutMs * 0.5) },
    { label: '2. Cut Point', ms: metrics.cutMs },
    { label: '3. 3D Spin', ms: Math.round(metrics.cutMs + metrics.spinMs * 0.55) },
    { label: '4. Reveal Teks', ms: Math.round(metrics.settleMs + metrics.splitMs * 0.7) },
    { label: '5. Hold', ms: Math.round(metrics.holdStartMs + metrics.holdMs * 0.5) },
    { label: '6. Fly-Out', ms: Math.round(metrics.collapseMs + metrics.outMs * 0.65) },
  ];

  const cutPct = Math.round(metrics.cutPointRatio * 1000) / 10;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_440px] gap-4 items-start">
      {/* LEFT: Live 16:9 Canvas Stage + Timeline with Cut Point Marker */}
      <div className="space-y-3 min-w-0">
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropActive(false);
            const f = Array.from(e.dataTransfer?.files || []).find((x) => x.type.startsWith('image/'));
            if (f) handleUploadLogoFile(f, f.name);
          }}
          className={`bg-[#1c1c1f] rounded-[24px] border p-3.5 space-y-3 transition ${
            dropActive ? 'border-[#D7FF00] ring-2 ring-[#D7FF00]/30' : 'border-white/[0.055]'
          }`}
        >
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setPreviewBg((b) => (b === 'alpha' ? 'dark' : 'alpha'))}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition border ${
                  previewBg === 'alpha'
                    ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00] font-bold'
                    : 'bg-[#141418] text-zinc-300 border-white/[0.08] hover:border-white/25'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>{previewBg === 'alpha' ? 'Alpha Grid' : 'Latar Gelap'}</span>
              </button>
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                True 3D PBR
              </span>
              <span className="text-[11px] font-mono text-zinc-400 px-1">
                OBS Cut: <span className="text-cyan-300 font-bold">{metrics.obsCutMsAtSpeed}ms</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={playFromStart}
                className="min-h-[34px] px-3 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Main Stinger</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (currentMsRef.current >= metrics.totalMs) {
                    playFromStart();
                    return;
                  }
                  setIsPlaying((p) => !p);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#141418] hover:bg-[#1E1E24] border border-white/[0.10] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Jeda' : 'Sambung'}</span>
              </button>
              <button
                type="button"
                onClick={resetToDefault}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#141418] hover:bg-rose-500/15 border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer transition"
                title="Set semula gaya Stinger 3D (logo dikekalkan)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* 16:9 Live Preview Canvas */}
          <div
            className="relative rounded-xl overflow-hidden border border-white/[0.08] aspect-video"
            style={
              previewBg === 'alpha'
                ? {
                    backgroundColor: '#0c0c10',
                    backgroundImage:
                      'linear-gradient(45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.06) 75%)',
                    backgroundSize: '26px 26px',
                    backgroundPosition: '0 0, 0 13px, 13px -13px, -13px 0',
                  }
                : { backgroundColor: '#09090B' }
            }
          >
            <canvas
              ref={canvasRef}
              width={STINGER3D_WIDTH}
              height={STINGER3D_HEIGHT}
              className="w-full h-full block"
            />
            {dropActive && (
              <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2 pointer-events-none">
                <Upload className="w-8 h-8 text-[#D7FF00]" />
                <span className="text-sm font-bold text-white">
                  Lepaskan Logo PNG / SVG untuk Jadi 3D Stinger
                </span>
              </div>
            )}
          </div>

          {/* Timeline Scrubber with Cut Point Indicator */}
          <div className="rounded-xl bg-[#121217] border border-white/[0.07] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-zinc-300">
                Timeline Stinger:{' '}
                <span className="font-mono text-[#D7FF00] tabular-nums">
                  {scrubMs}ms / {metrics.totalMs}ms
                </span>
                <span className="ml-2 text-[10px] font-mono text-cyan-300">
                  (OBS {(metrics.obsTotalMsAtSpeed / 1000).toFixed(2)}s · Cut {metrics.obsCutMsAtSpeed}ms)
                </span>
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loopEnabled}
                  onChange={(e) => setLoopEnabled(e.target.checked)}
                  className="accent-[#D7FF00]"
                />
                <span>Loop</span>
              </label>
            </div>

            <div className="relative">
              <UmSlider
                label="Timeline Stinger 3D"
                valueText={`${scrubMs}ms`}
                min={0}
                max={metrics.totalMs}
                step={10}
                value={Math.min(metrics.totalMs, scrubMs)}
                onChange={(e) => jumpToMs(Number(e.target.value), false)}
              />
              <div
                aria-hidden="true"
                title={`Titik Cut OBS: ${metrics.cutMs}ms (${cutPct}%)`}
                style={{ left: `${cutPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {phaseButtons.map((pb) => (
                <button
                  key={pb.label}
                  type="button"
                  onClick={() => jumpToMs(pb.ms, false)}
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer transition ${
                    pb.label.includes('Cut Point')
                      ? 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/35 text-cyan-200'
                      : 'bg-[#1A1A22] hover:bg-white/[0.10] border-white/[0.06] text-zinc-300 hover:text-white'
                  }`}
                >
                  {pb.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Producer Export Bar */}
          <div className="rounded-xl bg-[#121217] border border-white/[0.07] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white">
                Siap Untuk Semua Organisasi &amp; OBS Stinger
              </div>
              <div className="text-[10px] text-zinc-400">
                Upload mana-mana logo PNG bebas, ubah warna &amp; teks, kemudian muat turun WebM Alpha 60fps terus ke OBS.
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Resolusi export WebM Stinger 3D"
                value={exportRes}
                onChange={(e) => setExportRes(e.target.value)}
                disabled={exporting}
                className="min-h-[34px] px-2 rounded-lg bg-[#0B0B0F] border border-white/[0.10] text-xs font-mono font-bold text-white cursor-pointer"
              >
                <option value="1280x720">720p 60fps</option>
                <option value="1920x1080">1080p 60fps</option>
              </select>
              <button
                type="button"
                disabled={exporting || !supportedMime}
                onClick={handleExportWebm}
                className="min-h-[34px] px-3 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? `Export ${exportProgress}%` : 'Export WebM Alpha'}</span>
              </button>
            </div>
            {exportNotice && (
              <div className="w-full text-[11px] font-medium text-cyan-300 pt-1 border-t border-white/[0.06]">
                {exportNotice}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* RIGHT: 5-Tab Pro Producer & Designer Inspector */}
      <aside className="bg-[#1c1c1f] rounded-[24px] border border-white/[0.055] overflow-hidden flex flex-col">
        <div
          role="tablist"
          aria-label="Bahagian Pro Designer Stinger 3D"
          className="grid grid-cols-5 gap-1 p-1.5 bg-[#101012] border-b border-white/[0.06]"
        >
          {[
            { id: 'logo', label: 'Logo', Icon: ImageIcon },
            { id: 'color', label: 'Warna', Icon: Palette },
            { id: 'text', label: 'Teks', Icon: Type },
            { id: 'fx', label: 'Efek', Icon: Sparkles },
            { id: 'preset', label: 'Preset', Icon: Sliders },
          ].map(({ id, label, Icon }) => {
            const active = inspectorTab === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`min-h-[34px] px-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition ${
                  active
                    ? 'bg-[#D7FF00] text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 space-y-4 max-h-[760px] overflow-y-auto">
          {/* TAB 1: LOGO & 3D EXTRUSION */}
          {inspectorTab === 'logo' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#121217] border border-dashed border-white/[0.15] p-3 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-black/60 border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden p-1">
                    {thumbPreviewUrl ? (
                      <img src={thumbPreviewUrl} alt="" className="w-full h-full object-contain" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-cyan-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">Logo Organisasi / Kejohanan</div>
                    <div className="text-[10px] text-zinc-400 truncate">{logoStatus}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex-1 min-h-[34px] px-3 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Logo Bebas</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadLogoFile(f, f.name);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {config?.stinger?.emblemDataUrl && (
                    <button
                      type="button"
                      onClick={handleUseExistingStingerLogo}
                      className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-zinc-200 cursor-pointer transition"
                    >
                      Guna Stinger
                    </button>
                  )}
                  {cfg.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => patchCfg({ logoDataUrl: '' })}
                      className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 text-[11px] font-semibold text-zinc-300 hover:text-rose-200 cursor-pointer transition"
                    >
                      Lalai
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                  <ClipboardPaste className="w-3 h-3 shrink-0" />
                  <span>Sokong PNG transparan, SVG &amp; JPG. Drag atas kanvas atau tekan Ctrl+V.</span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Gaya Muka Logo
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'tint', label: 'Putih / Tint' },
                    { id: 'original', label: 'Warna Asal' },
                    { id: 'gradient', label: 'Gradient' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => patchCfg({ logoFaceMode: m.id })}
                      className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                        cfg.logoFaceMode === m.id
                          ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00] font-bold'
                          : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Geometri &amp; Putaran 3D
                </span>
                <UmSlider
                  label="Saiz Logo Utama"
                  valueText={`${cfg.logoSize}px`}
                  min={120}
                  max={480}
                  step={4}
                  value={cfg.logoSize}
                  onChange={(e) => patchCfg({ logoSize: Number(e.target.value) })}
                />
                <UmSlider
                  label="Ketebalan Blok 3D (Extrusion)"
                  valueText={`${cfg.extrusionDepth}px`}
                  min={8}
                  max={120}
                  step={2}
                  value={cfg.extrusionDepth}
                  onChange={(e) => patchCfg({ extrusionDepth: Number(e.target.value) })}
                />
                <UmSlider
                  label="Ketebalan Garis Bevel"
                  valueText={`${cfg.bevelThickness}`}
                  min={0}
                  max={5}
                  step={1}
                  value={cfg.bevelThickness}
                  onChange={(e) => patchCfg({ bevelThickness: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kilauan Specular Dinding"
                  valueText={`${cfg.specularIntensity}%`}
                  min={0}
                  max={100}
                  step={2}
                  value={cfg.specularIntensity}
                  onChange={(e) => patchCfg({ specularIntensity: Number(e.target.value) })}
                />
                <UmSlider
                  label="Sudut Pusingan Awal (Y)"
                  valueText={`${cfg.startAngleDeg}°`}
                  min={25}
                  max={88}
                  step={1}
                  value={cfg.startAngleDeg}
                  onChange={(e) => patchCfg({ startAngleDeg: Number(e.target.value) })}
                />

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {[
                    { id: 'ltr', label: 'Pusing Kiri → Kanan' },
                    { id: 'rtl', label: 'Pusing Kanan → Kiri' },
                  ].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => patchCfg({ rotateDir: d.id })}
                      className={`min-h-[32px] px-2 rounded-lg text-[10px] font-bold border cursor-pointer transition ${
                        cfg.rotateDir === d.id
                          ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00]'
                          : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Susunan Lockup (Logo + Teks)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.showLockup}
                    onClick={() => patchCfg({ showLockup: !cfg.showLockup })}
                    className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                      cfg.showLockup
                        ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                        : 'bg-white/[0.06] text-zinc-500'
                    }`}
                  >
                    {cfg.showLockup ? 'ON' : 'OFF'}
                  </button>
                </div>

                {cfg.showLockup && (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'left', label: 'Logo Kiri · Teks Kanan' },
                        { id: 'right', label: 'Teks Kiri · Logo Kanan' },
                      ].map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => patchCfg({ splitSide: s.id })}
                          className={`min-h-[32px] px-2 rounded-lg text-[10px] font-bold border cursor-pointer transition ${
                            cfg.splitSide === s.id
                              ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00]'
                              : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                    <UmSlider
                      label="Anjakan Logo (Split)"
                      valueText={`${cfg.splitOffsetX}px`}
                      min={80}
                      max={460}
                      step={5}
                      value={cfg.splitOffsetX}
                      onChange={(e) => patchCfg({ splitOffsetX: Number(e.target.value) })}
                    />
                    <UmSlider
                      label="Jarak Logo ↔ Teks"
                      valueText={`${cfg.lockupGap}px`}
                      min={16}
                      max={130}
                      step={2}
                      value={cfg.lockupGap}
                      onChange={(e) => patchCfg({ lockupGap: Number(e.target.value) })}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: WARNA & PALET */}
          {inspectorTab === 'color' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Palet Pantas Broadcast
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {STINGER3D_PALETTES.map((pal) => (
                    <button
                      key={pal.name}
                      type="button"
                      onClick={() => patchCfg(pal.patch)}
                      className="min-h-[34px] flex items-center justify-center gap-1.5 px-2 rounded-lg bg-[#121217] hover:bg-[#1B1B22] border border-white/[0.08] hover:border-white/25 text-[11px] font-semibold text-zinc-200 cursor-pointer transition"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: pal.dot }}
                      />
                      <span className="truncate">{pal.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {COLOR_GROUPS.map((grp) => (
                <div key={grp.title} className="space-y-2 pt-3 border-t border-white/[0.06]">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    {grp.title}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {grp.items.map((item) => (
                      <ColorSwatchField
                        key={item.key}
                        label={item.label}
                        value={cfg[item.key]}
                        onChange={(hex) => patchCfg({ [item.key]: hex })}
                      />
                    ))}
                  </div>
                </div>
              ))}

              <div className="pt-2">
                <UmSlider
                  label="Sudut Gradient Latar"
                  valueText={`${cfg.bgAngle}°`}
                  min={0}
                  max={360}
                  step={5}
                  value={cfg.bgAngle}
                  onChange={(e) => patchCfg({ bgAngle: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* TAB 3: TEKS & TIPOGRAFI */}
          {inspectorTab === 'text' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Kandungan Teks Lockup
                </span>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">Baris 1 (Tajuk Atas)</span>
                  <input
                    type="text"
                    value={cfg.line1}
                    onChange={(e) => patchCfg({ line1: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">Baris 2 (Tajuk Utama)</span>
                  <input
                    type="text"
                    value={cfg.line2}
                    onChange={(e) => patchCfg({ line2: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="block text-[10px] font-semibold text-zinc-400">Baris 3 (Kotak Badge)</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cfg.showBadge}
                      onClick={() => patchCfg({ showBadge: !cfg.showBadge })}
                      className={`h-5 px-2 rounded-full text-[9px] font-bold uppercase cursor-pointer transition ${
                        cfg.showBadge
                          ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                          : 'bg-white/[0.06] text-zinc-500'
                      }`}
                    >
                      {cfg.showBadge ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={cfg.line3}
                    onChange={(e) => patchCfg({ line3: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </div>
                <label className="block space-y-1 pt-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Teks Watermark Outline (Latar Belakang)
                  </span>
                  <input
                    type="text"
                    value={cfg.watermarkText}
                    onChange={(e) => patchCfg({ watermarkText: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Font &amp; Dimensi Tipografi
                </span>
                <select
                  aria-label="Pilih font Stinger 3D"
                  value={cfg.fontFamily}
                  onChange={(e) => patchCfg({ fontFamily: e.target.value })}
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.10] text-xs font-semibold text-white cursor-pointer"
                >
                  {OVERLAY_FONT_PRESETS.map((f) => (
                    <option key={f.id} value={f.id} className="bg-zinc-950">
                      {f.label}
                    </option>
                  ))}
                </select>
                <UmSlider
                  label="Saiz Tajuk Utama"
                  valueText={`${cfg.titleSize}px`}
                  min={42}
                  max={148}
                  step={2}
                  value={cfg.titleSize}
                  onChange={(e) => patchCfg({ titleSize: Number(e.target.value) })}
                />
                <UmSlider
                  label="Jarak Baris (Line Height)"
                  valueText={`${cfg.titleLineHeight.toFixed(2)}`}
                  min={0.82}
                  max={1.32}
                  step={0.02}
                  value={cfg.titleLineHeight}
                  onChange={(e) => patchCfg({ titleLineHeight: Number(e.target.value) })}
                />
                <UmSlider
                  label="Saiz Teks Badge"
                  valueText={`${cfg.badgeSize}px`}
                  min={22}
                  max={84}
                  step={1}
                  value={cfg.badgeSize}
                  onChange={(e) => patchCfg({ badgeSize: Number(e.target.value) })}
                />
                <UmSlider
                  label="Jarak Huruf (Tracking)"
                  valueText={`${cfg.letterSpacing}px`}
                  min={-2}
                  max={16}
                  step={1}
                  value={cfg.letterSpacing}
                  onChange={(e) => patchCfg({ letterSpacing: Number(e.target.value) })}
                />
                <UmSlider
                  label="Lebar Kotak Badge (Pad X)"
                  valueText={`${cfg.badgePadX}px`}
                  min={10}
                  max={64}
                  step={2}
                  value={cfg.badgePadX}
                  onChange={(e) => patchCfg({ badgePadX: Number(e.target.value) })}
                />
                <UmSlider
                  label="Radius Sudut Badge"
                  valueText={`${cfg.badgeRadius}px`}
                  min={0}
                  max={32}
                  step={1}
                  value={cfg.badgeRadius}
                  onChange={(e) => patchCfg({ badgeRadius: Number(e.target.value) })}
                />
                <UmSlider
                  label="Condong Badge (Skew)"
                  valueText={`${cfg.badgeSkew}°`}
                  min={-20}
                  max={20}
                  step={1}
                  value={cfg.badgeSkew}
                  onChange={(e) => patchCfg({ badgeSkew: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* TAB 4: EFEK & MASA PRODUCER */}
          {inspectorTab === 'fx' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Gaya Latar Belakang
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {BG_MODES.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => patchCfg({ bgMode: b.id })}
                      className={`min-h-[32px] px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                        cfg.bgMode === b.id
                          ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00] font-bold'
                          : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Gaya Wipe Transisi
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {WIPE_STYLES.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => patchCfg({ wipeStyle: w.id })}
                      className={`min-h-[32px] px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                        cfg.wipeStyle === w.id
                          ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00] font-bold'
                          : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Suis Elemen Visual
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {FX_TOGGLES.map((fx) => {
                    const on = Boolean(cfg[fx.key]);
                    return (
                      <button
                        key={fx.key}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        onClick={() => patchCfg({ [fx.key]: !on })}
                        className={`min-h-[34px] flex items-center justify-between gap-2 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition ${
                          on
                            ? 'bg-[#D7FF00]/[0.08] border-[#D7FF00]/35 text-white'
                            : 'bg-[#121217] border-white/[0.07] text-zinc-500'
                        }`}
                      >
                        <span className="truncate">{fx.label}</span>
                        <span
                          className={`text-[9px] font-bold uppercase ${
                            on ? 'text-[#D7FF00]' : 'text-zinc-500'
                          }`}
                        >
                          {on ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {cfg.fxDepthBlur && (
                  <UmSlider
                    label="Kekuatan Depth Blur"
                    valueText={`${cfg.depthBlurPx}px`}
                    min={0}
                    max={48}
                    step={1}
                    value={cfg.depthBlurPx}
                    onChange={(e) => patchCfg({ depthBlurPx: Number(e.target.value) })}
                  />
                )}
                <UmSlider
                  label="Kelegapan Jalur Serong"
                  valueText={`${cfg.stripeOpacity}%`}
                  min={0}
                  max={35}
                  step={1}
                  value={cfg.stripeOpacity}
                  onChange={(e) => patchCfg({ stripeOpacity: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kelegapan Watermark"
                  valueText={`${cfg.watermarkOpacity}%`}
                  min={0}
                  max={30}
                  step={1}
                  value={cfg.watermarkOpacity}
                  onChange={(e) => patchCfg({ watermarkOpacity: Number(e.target.value) })}
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Kawalan Masa Producer (ms)
                </span>
                <UmSlider
                  label="Fasa 1: Masuk Tutup (Cut Point)"
                  valueText={`${cfg.inMs}ms`}
                  min={100}
                  max={900}
                  step={10}
                  value={cfg.inMs}
                  onChange={(e) => patchCfg({ inMs: Number(e.target.value) })}
                />
                <UmSlider
                  label="Fasa 2: Pusing & Zoom-Back 3D"
                  valueText={`${cfg.spinMs}ms`}
                  min={140}
                  max={1100}
                  step={10}
                  value={cfg.spinMs}
                  onChange={(e) => patchCfg({ spinMs: Number(e.target.value) })}
                />
                <UmSlider
                  label="Fasa 3: Split & Wipe Teks"
                  valueText={`${cfg.splitMs}ms`}
                  min={100}
                  max={700}
                  step={10}
                  value={cfg.splitMs}
                  onChange={(e) => patchCfg({ splitMs: Number(e.target.value) })}
                />
                <UmSlider
                  label="Fasa 4: Tempoh Hold Lockup"
                  valueText={`${(cfg.holdMs / 1000).toFixed(2)}s`}
                  min={0}
                  max={3000}
                  step={50}
                  value={cfg.holdMs}
                  onChange={(e) => patchCfg({ holdMs: Number(e.target.value) })}
                />
                <UmSlider
                  label="Fasa 5: Keluar Fly-Through"
                  valueText={`${cfg.outMs}ms`}
                  min={180}
                  max={1100}
                  step={10}
                  value={cfg.outMs}
                  onChange={(e) => patchCfg({ outMs: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kelajuan Master"
                  valueText={`${cfg.speed.toFixed(2)}×`}
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={cfg.speed}
                  onChange={(e) => patchCfg({ speed: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* TAB 5: PRESET & JSON */}
          {inspectorTab === 'preset' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 p-3 space-y-1">
                <div className="text-[11px] font-bold text-cyan-200">Panduan OBS Stinger Transition</div>
                <div className="text-[11px] text-zinc-300 leading-relaxed">
                  1. Klik <strong className="text-white">Export WebM Alpha</strong> di bawah kanvas.<br />
                  2. Dalam OBS → Scene Transitions → Add <strong className="text-white">Stinger</strong>.<br />
                  3. Pilih fail `.webm` dan set <strong className="text-cyan-300">Transition Point = {metrics.obsCutMsAtSpeed} ms</strong>.
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  {copiedJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedJson ? 'Disalin!' : 'Salin JSON Preset'}</span>
                </button>
                <button
                  type="button"
                  onClick={resetToDefault}
                  className="min-h-[36px] px-3 rounded-lg bg-[#121217] hover:bg-rose-500/15 border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-rose-300 cursor-pointer transition"
                >
                  Reset Gaya
                </button>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Import / Tampal Preset Organisasi
                </span>
                <textarea
                  rows={4}
                  value={importDraft}
                  onChange={(e) => setImportDraft(e.target.value)}
                  placeholder="Tampal JSON gaya Stinger 3D di sini..."
                  className="w-full p-2.5 rounded-xl bg-[#121217] border border-white/[0.08] text-[11px] font-mono text-zinc-200 placeholder:text-zinc-600"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-zinc-400">{importNotice}</span>
                  <button
                    type="button"
                    onClick={handleApplyJson}
                    disabled={!importDraft.trim()}
                    className="min-h-[32px] px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-40 text-xs font-bold text-white cursor-pointer transition"
                  >
                    Guna JSON
                  </button>
                </div>
              </div>

              <pre className="p-2.5 rounded-xl bg-[#101012] border border-white/[0.06] text-[10px] font-mono text-zinc-400 overflow-x-auto max-h-52">
                {JSON.stringify({ ...cfg, logoDataUrl: cfg.logoDataUrl ? '[PNG tersimpan]' : '' }, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
