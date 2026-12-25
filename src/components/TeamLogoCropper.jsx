import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Crop, RotateCw, ZoomIn, ZoomOut, RefreshCw, Check, X, Sparkles } from 'lucide-react';
import { cutSolidBackgroundInPlace, renderUniformLogoCanvas } from '../utils/logoAutoCutout';

const CROP_VIEWPORT_PX = 240;
const EXPORT_SIZE_PX = 512;
const CUT_WORK_MAX_PX = 512;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.5;

const BG_MODES = [
  { key: 'transparent', label: 'Lutsinar', fill: null, previewBg: '#121216', isChecker: true },
  { key: 'dark', label: 'Gelap', fill: '#000000', previewBg: '#000000', isChecker: false },
  { key: 'light', label: 'Putih', fill: '#ffffff', previewBg: '#ffffff', isChecker: false }
];

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

export default function TeamLogoCropper({
  imageSrc,
  teamName = '',
  defaultAutoCut = true,
  isSubmitting = false,
  onCancel,
  onConfirm
}) {
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [bgMode, setBgMode] = useState('transparent');
  const [autoCutBg, setAutoCutBg] = useState(Boolean(defaultAutoCut));
  const [cutTolerance, setCutTolerance] = useState(42);
  const [cutPreviewUrl, setCutPreviewUrl] = useState('');
  const [cutMeta, setCutMeta] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const imgRef = useRef(null);
  const cutCanvasRef = useRef(null);
  const activePointersRef = useRef(new Map());
  const pinchStartDistRef = useRef(null);
  const pinchStartZoomRef = useRef(1);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete) {
      const w = el.naturalWidth || el.width;
      const h = el.naturalHeight || el.height;
      if (w > 0 && h > 0) {
        setNaturalSize({ width: w, height: h });
      }
    }
  }, [imageSrc]);

  useEffect(() => {
    const el = imgRef.current;
    const natW = naturalSize.width;
    const natH = naturalSize.height;
    if (!autoCutBg || !el || !natW || !natH) {
      cutCanvasRef.current = null;
      setCutPreviewUrl('');
      setCutMeta(null);
      return;
    }

    try {
      const scale = Math.min(1, CUT_WORK_MAX_PX / Math.max(natW, natH));
      const workW = Math.max(16, Math.round(natW * scale));
      const workH = Math.max(16, Math.round(natH * scale));
      const off = document.createElement('canvas');
      off.width = workW;
      off.height = workH;
      const ctx = off.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, workW, workH);
      const imgData = ctx.getImageData(0, 0, workW, workH);
      const res = cutSolidBackgroundInPlace(imgData.data, workW, workH, { tolerance: cutTolerance });
      if (res.cutApplied) {
        ctx.putImageData(imgData, 0, 0);
      }
      // Always normalize into uniform 92%-fill canonical square so preview & export match every other team logo
      const normalized = renderUniformLogoCanvas(off, {
        outputSize: CUT_WORK_MAX_PX,
        padRatio: 0.04,
        trimMargin: true,
      });
      cutCanvasRef.current = normalized;
      setCutPreviewUrl(normalized.toDataURL('image/png'));
      setCutMeta(res);
    } catch {
      cutCanvasRef.current = null;
      setCutPreviewUrl('');
      setCutMeta({ cutApplied: false, reason: 'CORS_TAINTED' });
    }
  }, [autoCutBg, cutTolerance, naturalSize.width, naturalSize.height, imageSrc]);

  const baseScale = naturalSize.width > 0 && naturalSize.height > 0
    ? CROP_VIEWPORT_PX / Math.max(naturalSize.width, naturalSize.height)
    : 1;

  const clampPan = useCallback(
    (nextX, nextY, nextZoom = zoom, nextRotation = rotation) => {
      if (!naturalSize.width || !naturalSize.height) return { x: nextX, y: nextY };
      const isSwapped = Math.abs(nextRotation) % 180 !== 0;
      const effW = (isSwapped ? naturalSize.height : naturalSize.width) * baseScale * nextZoom;
      const effH = (isSwapped ? naturalSize.width : naturalSize.height) * baseScale * nextZoom;
      const maxX = Math.max(CROP_VIEWPORT_PX * 0.45, effW * 0.5 + CROP_VIEWPORT_PX * 0.2);
      const maxY = Math.max(CROP_VIEWPORT_PX * 0.45, effH * 0.5 + CROP_VIEWPORT_PX * 0.2);
      return {
        x: clamp(nextX, -maxX, maxX),
        y: clamp(nextY, -maxY, maxY)
      };
    },
    [naturalSize.width, naturalSize.height, baseScale, zoom, rotation]
  );

  const handleImageLoad = (e) => {
    const el = e.currentTarget;
    const w = el.naturalWidth || el.width;
    const h = el.naturalHeight || el.height;
    if (w > 0 && h > 0) {
      setNaturalSize({ width: w, height: h });
      setLoadError('');
    }
  };

  const handlePointerDown = (e) => {
    if (isSubmitting || isExporting || !naturalSize.width) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handlePointerMove = (e) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    const prevPt = activePointersRef.current.get(e.pointerId);
    const currPt = { x: e.clientX, y: e.clientY };
    activePointersRef.current.set(e.pointerId, currPt);

    if (activePointersRef.current.size === 1) {
      const dx = currPt.x - prevPt.x;
      const dy = currPt.y - prevPt.y;
      setPan((prev) => clampPan(prev.x + dx, prev.y + dy));
    } else if (activePointersRef.current.size === 2 && pinchStartDistRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = clamp(
        Number((pinchStartZoomRef.current * (dist / pinchStartDistRef.current)).toFixed(2)),
        MIN_ZOOM,
        MAX_ZOOM
      );
      setZoom(nextZoom);
      setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
    }
  };

  const handlePointerUp = (e) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
  };

  const handleWheel = (e) => {
    if (!naturalSize.width) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.1 : -0.1;
    const nextZoom = clamp(Number((zoom + step).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
    setZoom(nextZoom);
    setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
  };

  const handleReset = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setPan((prev) => clampPan(prev.x, prev.y, zoom, nextRot));
  };

  const handleConfirmCrop = async () => {
    const imgEl = imgRef.current;
    const natW = naturalSize.width || imgEl?.naturalWidth || imgEl?.width || 0;
    const natH = naturalSize.height || imgEl?.naturalHeight || imgEl?.height || 0;
    if (!imgEl || !natW || !natH || isExporting || isSubmitting) {
      setLoadError('Gambar belum siap load lagi. Tunggu kejap atau pilih semula.');
      return;
    }

    setIsExporting(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = EXPORT_SIZE_PX;
      canvas.height = EXPORT_SIZE_PX;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tak support canvas.');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const selectedBg = BG_MODES.find((b) => b.key === bgMode);
      if (selectedBg?.fill) {
        ctx.fillStyle = selectedBg.fill;
        ctx.fillRect(0, 0, EXPORT_SIZE_PX, EXPORT_SIZE_PX);
      } else {
        ctx.clearRect(0, 0, EXPORT_SIZE_PX, EXPORT_SIZE_PX);
      }

      const effBaseScale = CROP_VIEWPORT_PX / Math.max(natW, natH);
      const ratio = EXPORT_SIZE_PX / CROP_VIEWPORT_PX;
      const drawW = natW * effBaseScale * ratio;
      const drawH = natH * effBaseScale * ratio;

      const drawSource = autoCutBg && cutCanvasRef.current ? cutCanvasRef.current : imgEl;
      const isDefaultTransform = Math.abs(zoom - 1) < 0.005 && Math.abs(pan.x) < 0.5 && Math.abs(pan.y) < 0.5;
      let exportCanvas = canvas;

      if (isDefaultTransform) {
        // Auto-fit into one canonical 512x512 square (92% fill, zero clipping) so all team logos share one uniform size
        const rotW = Math.abs(rotation) % 180 !== 0 ? natH : natW;
        const rotH = Math.abs(rotation) % 180 !== 0 ? natW : natH;
        const srcScale = Math.min(1, EXPORT_SIZE_PX / Math.max(rotW, rotH));
        const tmpCanvas = document.createElement('canvas');
        tmpCanvas.width = Math.max(16, Math.round(rotW * srcScale));
        tmpCanvas.height = Math.max(16, Math.round(rotH * srcScale));
        const tCtx = tmpCanvas.getContext('2d', { willReadFrequently: true });
        if (tCtx) {
          tCtx.imageSmoothingEnabled = true;
          tCtx.imageSmoothingQuality = 'high';
          tCtx.save();
          tCtx.translate(tmpCanvas.width / 2, tmpCanvas.height / 2);
          tCtx.rotate((rotation * Math.PI) / 180);
          const sW = drawSource.width || natW;
          const sH = drawSource.height || natH;
          const fit = Math.min(tmpCanvas.width / Math.max(1, sW), tmpCanvas.height / Math.max(1, sH));
          tCtx.drawImage(drawSource, -(sW * fit) / 2, -(sH * fit) / 2, sW * fit, sH * fit);
          tCtx.restore();
          exportCanvas = renderUniformLogoCanvas(tmpCanvas, {
            outputSize: EXPORT_SIZE_PX,
            padRatio: 0.04,
            bgFill: selectedBg?.fill || null,
            trimMargin: true,
          });
        }
      } else {
        const effDrawW = drawSource === cutCanvasRef.current ? EXPORT_SIZE_PX : drawW;
        const effDrawH = drawSource === cutCanvasRef.current ? EXPORT_SIZE_PX : drawH;
        ctx.save();
        ctx.translate(EXPORT_SIZE_PX / 2 + pan.x * ratio, EXPORT_SIZE_PX / 2 + pan.y * ratio);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.scale(zoom, zoom);
        ctx.drawImage(drawSource, -effDrawW / 2, -effDrawH / 2, effDrawW, effDrawH);
        ctx.restore();
      }

      const previewDataUrl = exportCanvas.toDataURL('image/png');
      const blob = await new Promise((resolve) => {
        exportCanvas.toBlob((b) => resolve(b), 'image/png');
      });

      const finalBlob = blob || await (await fetch(previewDataUrl)).blob();
      const croppedFile = new File([finalBlob], `team_logo_${Date.now()}.png`, { type: 'image/png' });
      await onConfirm(croppedFile, previewDataUrl);
    } catch (err) {
      setLoadError(err?.message || 'Tak dapat proses gambar. Cuba upload dari phone/PC.');
    } finally {
      setIsExporting(false);
    }
  };

  const activeBgObj = BG_MODES.find((b) => b.key === bgMode) || BG_MODES[0];
  const busy = isSubmitting || isExporting;

  return (
    <div className="space-y-4 overflow-y-auto pr-0.5 flex-1 overscroll-contain">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-[#D7FF00]/15 text-[#D7FF00] flex items-center justify-center shrink-0">
            <Crop className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-black text-white truncate">
              Crop Logo {teamName ? `• ${teamName}` : ''}
            </h4>
            <p className="text-[10px] text-zinc-400">
              Drag untuk adjust posisi, pinch atau guna slider untuk zoom
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-[11px] font-bold transition cursor-pointer shrink-0 disabled:opacity-50"
        >
          Batal
        </button>
      </div>

      {/* Interactive Square Crop Viewport (240x240px) */}
      <div className="flex flex-col items-center gap-2.5">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          style={{
            width: `${CROP_VIEWPORT_PX}px`,
            height: `${CROP_VIEWPORT_PX}px`,
            backgroundColor: activeBgObj.previewBg,
            ...(activeBgObj.isChecker
              ? {
                  backgroundImage:
                    'linear-gradient(45deg, #1f1f27 25%, transparent 25%), linear-gradient(-45deg, #1f1f27 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f1f27 75%), linear-gradient(-45deg, transparent 75%, #1f1f27 75%)',
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px'
                }
              : {})
          }}
          className="relative rounded-3xl overflow-hidden border-2 border-[#D7FF00]/75 shadow-[0_12px_36px_rgba(0,0,0,0.65)] touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
        >
          {imageSrc && (
            <>
              <img
                ref={imgRef}
                src={imageSrc}
                crossOrigin={imageSrc.startsWith('data:') || imageSrc.startsWith('blob:') ? undefined : 'anonymous'}
                alt=""
                aria-hidden="true"
                onLoad={handleImageLoad}
                onError={() =>
                  setLoadError('Link gambar luar kena block CORS. Cuba upload gambar terus dari device.')
                }
                className="hidden"
              />
              <img
                src={autoCutBg && cutPreviewUrl ? cutPreviewUrl : imageSrc}
                alt="Preview Crop Logo"
                draggable={false}
                style={{
                  width:
                    autoCutBg && cutPreviewUrl
                      ? `${CROP_VIEWPORT_PX}px`
                      : naturalSize.width
                      ? `${naturalSize.width * baseScale}px`
                      : 'auto',
                  height:
                    autoCutBg && cutPreviewUrl
                      ? `${CROP_VIEWPORT_PX}px`
                      : naturalSize.height
                      ? `${naturalSize.height * baseScale}px`
                      : 'auto',
                  maxWidth: 'none',
                  maxHeight: 'none',
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) rotate(${rotation}deg) scale(${zoom})`,
                  transformOrigin: 'center center'
                }}
                className="pointer-events-none select-none"
              />
            </>
          )}

          {/* Subtle Alignment Rule-of-Thirds & Safe Rounded Frame Guide */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 border border-white/15 rounded-3xl"
          >
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/10" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/10" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/10" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/10" />
            <div className="absolute inset-2.5 rounded-2xl border border-dashed border-[#D7FF00]/35" />
          </div>
        </div>

        {loadError && (
          <p className="text-[11px] font-bold text-rose-400 text-center max-w-xs">{loadError}</p>
        )}
      </div>

      {/* Zoom & Quick Transform Controls */}
      <div className="p-3.5 rounded-2xl bg-zinc-950/75 border border-white/10 space-y-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Zum keluar"
            onClick={() => {
              const nextZoom = clamp(Number((zoom - 0.15).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
              setZoom(nextZoom);
              setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
            }}
            className="w-8 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <input
            type="range"
            aria-label="Tahap zum logo"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.02}
            value={zoom}
            onChange={(e) => {
              const nextZoom = clamp(Number(e.target.value), MIN_ZOOM, MAX_ZOOM);
              setZoom(nextZoom);
              setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
            }}
            className="flex-1 accent-[#D7FF00] cursor-pointer h-1.5"
          />

          <button
            type="button"
            aria-label="Zum masuk"
            onClick={() => {
              const nextZoom = clamp(Number((zoom + 0.15).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
              setZoom(nextZoom);
              setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
            }}
            className="w-8 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <span className="text-[11px] font-mono font-bold text-[#D7FF00] w-11 text-right tabular-nums shrink-0">
            {zoom.toFixed(2)}x
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
          {/* Background Fill Mode */}
          <div className="flex items-center gap-1 bg-zinc-900/90 p-0.5 rounded-full border border-white/5">
            {BG_MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setBgMode(m.key)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition cursor-pointer ${
                  bgMode === m.key
                    ? 'bg-[#D7FF00] text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRotate}
              className="px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer border border-white/10 active:scale-95"
              title="Putar 90 darjah"
            >
              <RotateCw className="w-3 h-3 text-[#D7FF00]" />
              <span>90°</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer border border-white/10 active:scale-95"
              title="Pusatkan semula"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>
        {/* Auto Background Cutout Controls */}
        <div className="pt-2 border-t border-white/[0.07] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAutoCutBg((v) => !v)}
              aria-pressed={autoCutBg}
              className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer border ${
                autoCutBg
                  ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                  : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Buang BG Auto: {autoCutBg ? 'ON' : 'OFF'}</span>
            </button>
            <span className="text-[10px] font-mono text-zinc-400 truncate">
              {!autoCutBg
                ? 'Kekalkan latar asal'
                : cutMeta?.cutApplied
                ? `BG dibuang (${Math.round((cutMeta.removedRatio || 0) * 100)}%)`
                : cutMeta?.reason === 'ALREADY_TRANSPARENT'
                ? 'Logo sudah lutsinar'
                : cutMeta?.reason === 'NON_UNIFORM_BORDER'
                ? 'Latar tepi bercorak (dikekalkan)'
                : cutMeta?.reason === 'SAFETY_ABORT_OVER_CUT'
                ? 'Kurangkan toleransi'
                : 'Sedia'}
            </span>
          </div>

          {autoCutBg && (
            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 shrink-0">
                Sensitiviti
              </span>
              <input
                type="range"
                aria-label="Sensitiviti buang latar belakang"
                min={18}
                max={85}
                step={1}
                value={cutTolerance}
                onChange={(e) => setCutTolerance(Number(e.target.value))}
                className="flex-1 accent-[#D7FF00] cursor-pointer h-1.5"
              />
              <span className="text-[10px] font-mono font-bold text-[#D7FF00] w-7 text-right tabular-nums shrink-0">
                {cutTolerance}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Footer CTA */}
      <div className="flex items-center gap-2.5 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="px-4 py-2.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer border border-white/10 disabled:opacity-50"
        >
          <X className="w-3.5 h-3.5" />
          <span>Batal</span>
        </button>

        <button
          type="button"
          onClick={handleConfirmCrop}
          disabled={busy || Boolean(loadError)}
          className="flex-1 py-2.5 px-4 rounded-2xl bg-[#D7FF00] hover:bg-[#c5ea00] text-black font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition shadow-[0_0_20px_rgba(215,255,0,0.22)] cursor-pointer active:scale-[0.99] disabled:opacity-50"
        >
          {busy ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Uploading...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Guna &amp; Upload Logo</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
