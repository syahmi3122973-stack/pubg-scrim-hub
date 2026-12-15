import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Crown, Download, Image as ImageIcon, ImagePlus, Minus, Plus, RotateCcw, Share2, X } from 'lucide-react';
import { computeStandingsSorted, resolveMasterFontFamily } from './overlayEngine';
import { uploadPosterBgToStorage } from './sync';

const TEMPLATE_WIDTH = 819;
const TEMPLATE_HEIGHT = 1024;
const MIN_FONT_SCALE = 0.75;
const MAX_FONT_SCALE = 1.6;
const TRANSPARENT_1PX_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function dataUrlToBlob(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : '';
  const body = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function blobToDataUrl(blob) {
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function fetchUrlAsDataUrl(url) {
  // Try direct CORS first, then fall back to same-origin Vercel proxy (/api/media-proxy)
  // so Safari/iPad disk caches or alternate origins (www / vercel.app) never drop team logos.
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (res.ok) {
      const dataUrl = await blobToDataUrl(await res.blob());
      if (dataUrl) return dataUrl;
    }
  } catch {
    // Fall through to same-origin proxy
  }
  try {
    const proxyRes = await fetch(`/api/media-proxy?url=${encodeURIComponent(url)}`);
    if (!proxyRes.ok) return null;
    return await blobToDataUrl(await proxyRes.blob());
  } catch {
    return null;
  }
}

function isAppleTouchDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  );
}

const POSTER_THEMES = {
  derhaka: {
    id: 'derhaka',
    label: 'DERHAKA',
    filePrefix: 'derhaka-overall-result',
    tableTop: 256,
    tableLeft: 25,
    tableWidth: 771,
    tableHeight: 537,
    halfWidth: 384,
    headerHeight: 37,
    showLogo: false,
    useRankBadgeFill: true,
    rankBadgeBg: 'linear-gradient(180deg, #F2A912 0%, #DF9208 100%)',
    rankBadgeColor: '#0A0A0C',
    rankDivider: 'none',
    borderColor: 'rgba(217, 148, 16, 0.72)',
    headerBorderBottom: '1.5px solid #D99B16',
    headerBg: 'linear-gradient(180deg, rgba(235, 162, 16, 0.24) 0%, rgba(28, 20, 10, 0.92) 100%)',
    headerColor: '#F5EFE0',
    rowBorder: 'rgba(208, 142, 14, 0.52)',
    tableBg: 'rgba(11, 10, 9, 0.94)',
    textColor: '#F6EFE0',
    mvpTopNormal: 844,
    mvpTopCompact: 838,
    mvpLeft: 25,
    mvpWidth: 771,
    mvpBorder: '#D99B16',
    mvpBg: 'rgba(9, 9, 12, 0.90)',
    mvpHeaderBg: 'linear-gradient(180deg, #F5B81D 0%, #DA9410 100%)',
    mvpHeaderColor: '#0A0A0C',
    mvpDivider: 'rgba(217, 155, 22, 0.65)',
    mvpTextColor: '#F6EFE0',
    mvpIgnColor: '#FFFFFF',
  },
  gempur: {
    id: 'gempur',
    label: 'GEMPUR',
    filePrefix: 'gempur-overall-result',
    tableTop: 229,
    tableLeft: 26,
    tableWidth: 767,
    tableHeight: 483,
    halfWidth: 381,
    headerHeight: 38,
    showLogo: true,
    useRankBadgeFill: false,
    rankBadgeBg: 'transparent',
    rankBadgeColor: '#F8FAFC',
    rankDivider: '1px solid rgba(34, 211, 238, 0.22)',
    borderColor: 'rgba(56, 189, 248, 0.72)',
    headerBorderBottom: '1.5px solid #22D3EE',
    headerBg: 'linear-gradient(180deg, rgba(14, 116, 144, 0.56) 0%, rgba(6, 30, 40, 0.94) 100%)',
    headerColor: '#F8FAFC',
    rowBorder: 'rgba(34, 211, 238, 0.42)',
    tableBg: 'rgba(5, 22, 30, 0.90)',
    textColor: '#F8FAFC',
    mvpTopNormal: 757,
    mvpTopCompact: 752,
    mvpLeft: 26,
    mvpWidth: 767,
    mvpBorder: 'rgba(56, 189, 248, 0.78)',
    mvpBg: 'rgba(5, 22, 30, 0.92)',
    mvpHeaderBg: 'linear-gradient(180deg, rgba(14, 116, 144, 0.62) 0%, rgba(6, 32, 44, 0.94) 100%)',
    mvpHeaderColor: '#F8FAFC',
    mvpDivider: 'rgba(56, 189, 248, 0.55)',
    mvpTextColor: '#F8FAFC',
    mvpIgnColor: '#FFFFFF',
  },
};

function clampFontScale(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(MIN_FONT_SCALE, Math.min(MAX_FONT_SCALE, Math.round(n * 100) / 100));
}

function formatDefaultUpperDate() {
  try {
    return new Date()
      .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      .toUpperCase();
  } catch {
    return 'LIVE SCRIM';
  }
}

function pad2(val) {
  const n = Math.round(Number(val) || 0);
  if (n < 0) return `-${String(Math.abs(n)).padStart(2, '0')}`;
  return String(n).padStart(2, '0');
}

function findMatchWwcdTeam(match, rows) {
  const scores = match?.scores;
  if (!scores || typeof scores !== 'object' || !Array.isArray(rows)) return '';
  for (const row of rows) {
    if (!row?.id) continue;
    const sc = scores[row.id];
    if (sc && Number(sc.rank) === 1) {
      return String(row.teamName || '').trim();
    }
  }
  return '';
}

function computeFittedTeamFontPx(text, basePx, fontScale, reserveLogoSpace) {
  const len = String(text || '').trim().length;
  let lengthFactor = 1;
  if (len > 24) lengthFactor = 0.64;
  else if (len > 19) lengthFactor = 0.73;
  else if (len > 15) lengthFactor = 0.82;
  else if (len > 11) lengthFactor = 0.91;

  if (reserveLogoSpace && len > 12) {
    lengthFactor = Math.max(0.6, lengthFactor - 0.04);
  }
  const scaled = basePx * lengthFactor * fontScale;
  return Math.max(8, Math.min(22.5, Math.round(scaled * 10) / 10));
}

function scalePx(basePx, fontScale, minPx, maxPx) {
  return Math.max(minPx, Math.min(maxPx, Math.round(basePx * fontScale * 10) / 10));
}

function ChickenHeaderIcon() {
  return (
    <svg
      viewBox="0 0 32 22"
      className="w-[24px] h-[16px] text-white"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5 14.5c0-3.3 3.2-6 8-6 3.7 0 6.8 1.5 7.7 4.2.5.1 1.4.4 2.8-.6.6-.4 1.3-.3 1.7.2.4.5.3 1.2-.2 1.6-1.3 1-2.6 1.3-3.6 1.3-.3.8-.7 1.4-1.3 1.8H5.5c-.3-.8-.5-1.6-.5-2.5zm19.8-1.4a1.3 1.3 0 1 1 2.2-1.4 1.3 1.3 0 0 1-2.2 1.4zM2.5 18h22.8c.4 0 .7.3.7.7 0 1-1.3 1.8-3.2 1.8H5.7c-1.9 0-3.2-.8-3.2-1.8 0-.4.3-.7.7-.7z" />
    </svg>
  );
}

function PosterHalfTable({
  startRank,
  rows,
  rowCount,
  fontFamily,
  fontScale,
  theme,
  uniformTeamFontPx,
  reserveLogoCol,
}) {
  const showLogoCol = Boolean(theme.showLogo);
  const logoSizePx = rowCount <= 9 ? 26 : 22;
  const anyRowHasLogo =
    reserveLogoCol ?? (showLogoCol && rows.some((r) => Boolean(String(r?.logoUrl || '').trim())));

  return (
    <div
      className="flex flex-col select-none pointer-events-none overflow-hidden"
      style={{
        width: `${theme.halfWidth}px`,
        height: `${theme.tableHeight}px`,
        border: `1px solid ${theme.borderColor}`,
        backgroundColor: theme.tableBg,
        fontFamily,
      }}
    >
      {/* Header Row */}
      <div
        className="flex items-center shrink-0 uppercase font-black tracking-tight"
        style={{
          height: `${theme.headerHeight}px`,
          borderBottom: theme.headerBorderBottom,
          background: theme.headerBg,
          color: theme.headerColor,
          fontSize: '10.5px',
          lineHeight: 1.05,
        }}
      >
        <div className="w-[36px] text-center shrink-0">RANK</div>
        <div className="flex-1 min-w-0 flex items-center px-1 gap-1.5">
          {anyRowHasLogo && (
            <div style={{ width: `${logoSizePx}px` }} className="shrink-0" aria-hidden="true" />
          )}
          <div className="flex-1 text-center">TEAM</div>
        </div>
        <div className="w-[38px] text-center shrink-0">ELIMS</div>
        <div className="w-[42px] text-center shrink-0 leading-[1.02]">
          PLACE
          <br />
          PTS
        </div>
        <div className="w-[42px] text-center shrink-0 leading-[1.02]">
          TOTAL
          <br />
          PTS
        </div>
        <div className="w-[40px] flex items-center justify-center shrink-0">
          <ChickenHeaderIcon />
        </div>
      </div>

      {/* Exact Equal-Height Rows (9 or 10 per side) */}
      <div
        className="flex-1 grid min-h-0"
        style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: rowCount }, (_, idx) => {
          const rankLabel = `#${startRank + idx}`;
          const row = rows[idx];
          const teamLabel =
            row && String(row.teamName || '').trim() ? String(row.teamName).trim().toUpperCase() : '';
          const logoUrl = showLogoCol && row?.logoUrl ? String(row.logoUrl).trim() : '';
          const teamFontPx =
            uniformTeamFontPx ||
            computeFittedTeamFontPx(
              teamLabel,
              showLogoCol ? 13 : 13.2,
              fontScale,
              anyRowHasLogo
            );
          const numFontPx = scalePx(13.5, fontScale, 10.5, 17);
          const rankFontPx = scalePx(showLogoCol ? 15.5 : 15.5, fontScale, 11.5, 19);

          return (
            <div
              key={rankLabel}
              className="flex items-stretch min-h-0"
              style={{
                borderBottom: idx < rowCount - 1 ? `1px solid ${theme.rowBorder}` : 'none',
              }}
            >
              {/* Rank Cell */}
              <div
                className="w-[36px] shrink-0 flex items-center justify-center font-black tabular-nums"
                style={{
                  background: theme.rankBadgeBg,
                  color: theme.rankBadgeColor,
                  fontSize: `${rankFontPx}px`,
                  borderRight: theme.rankDivider,
                  borderBottom:
                    theme.useRankBadgeFill && idx < rowCount - 1
                      ? '1px solid rgba(10, 10, 12, 0.22)'
                      : 'none',
                }}
              >
                {rankLabel}
              </div>

              {/* Team Logo (Optional Left Slot) + Auto-Sized Team Name */}
              <div className="flex-1 min-w-0 flex items-center px-1 gap-1.5 overflow-hidden">
                {anyRowHasLogo && (
                  <div
                    className="shrink-0 flex items-center justify-center"
                    style={{ width: `${logoSizePx}px`, height: `${logoSizePx}px` }}
                  >
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt=""
                        className="w-full h-full object-contain rounded-sm"
                      />
                    ) : null}
                  </div>
                )}
                <div className="flex-1 min-w-0 flex items-center justify-center text-center">
                  <span
                    className="font-black uppercase tracking-tight w-full block truncate"
                    style={{
                      color: theme.textColor,
                      fontSize: `${teamFontPx}px`,
                      lineHeight: 1.08,
                    }}
                  >
                    {teamLabel}
                  </span>
                </div>
              </div>

              {/* Elims */}
              <div
                className="w-[38px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: theme.textColor, fontSize: `${numFontPx}px` }}
              >
                {row ? (row.disqualified ? 'D' : pad2(row.kills)) : ''}
              </div>

              {/* Place Pts */}
              <div
                className="w-[42px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: theme.textColor, fontSize: `${numFontPx}px` }}
              >
                {row ? (row.disqualified ? 'I' : pad2(row.placePts)) : ''}
              </div>

              {/* Total Pts */}
              <div
                className="w-[42px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: theme.textColor, fontSize: `${numFontPx}px` }}
              >
                {row ? (row.disqualified ? 'S' : pad2(row.totalPts)) : ''}
              </div>

              {/* WWCD */}
              <div
                className="w-[40px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: theme.textColor, fontSize: `${Math.max(10, numFontPx - 0.5)}px` }}
              >
                {row ? (row.disqualified ? 'Q' : `x${Math.max(0, Number(row.wwcd) || 0)}`) : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Live 4:5 (819x1024) Overall Result poster (DERHAKA & GEMPUR) + Match MVP admin editor
 * exclusive to scrimhubmaster1@gmail.com.
 */
export default function DerhakaOverallPoster({
  standings,
  matches,
  roomId = 'shared',
  onUpdateMatchMvp,
  onUpdatePosterDate,
  onUpdatePosterTemplate,
  onUpdatePosterFontScale,
  onUpdatePosterUniformTeamFont,
  onUpdatePosterCustomBgUrl,
}) {
  const wrapRef = useRef(null);
  const artboardRef = useRef(null);
  const bgInputRef = useRef(null);
  const [scale, setScale] = useState(0.55);
  const [, setFontEpoch] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [bgUploading, setBgUploading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [exportedPoster, setExportedPoster] = useState(null);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const exportedBlobUrlRef = useRef('');

  useEffect(() => {
    return () => {
      if (exportedBlobUrlRef.current) {
        URL.revokeObjectURL(exportedBlobUrlRef.current);
      }
    };
  }, []);

  const defaultDate = useMemo(() => formatDefaultUpperDate(), []);
  const activeTemplateId = standings?.posterTemplate === 'gempur' ? 'gempur' : 'derhaka';
  const theme = POSTER_THEMES[activeTemplateId];
  const fontScale = clampFontScale(standings?.posterFontScale ?? 1);
  const uniformTeamFont = Boolean(standings?.posterUniformTeamFont);
  const customBgUrl = String(standings?.posterCustomBgUrl || '').trim();
  const posterFontFamily = resolveMasterFontFamily(standings);
  const customFontUrl = standings?.ingameCustomFontUrl || '';
  const ingameFontFamily = standings?.ingameFontFamily || 'default';

  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return undefined;
    let active = true;
    const bump = () => {
      if (active) setFontEpoch((n) => n + 1);
    };
    document.fonts.ready?.then(bump);
    document.fonts.addEventListener?.('loadingdone', bump);
    return () => {
      active = false;
      document.fonts.removeEventListener?.('loadingdone', bump);
    };
  }, [ingameFontFamily, customFontUrl]);

  const rows = useMemo(
    () => (Array.isArray(standings?.rows) ? standings.rows : []),
    [standings?.rows]
  );
  const sortedStandings = useMemo(() => computeStandingsSorted(standings), [standings]);
  const rosterIgnSuggestions = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const row of rows) {
      const raw = String(row?.players || '').trim();
      if (!raw) continue;
      for (const part of raw.split(/[,/|]+/)) {
        const ign = part.trim().slice(0, 32);
        if (!ign) continue;
        const key = ign.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ ign, team: String(row?.teamName || '').trim() });
      }
    }
    return list;
  }, [rows]);

  const rowsPerSide = activeTemplateId === 'gempur' && sortedStandings.length <= 18 ? 9 : 10;
  const topLeftRows = useMemo(
    () => sortedStandings.slice(0, rowsPerSide),
    [sortedStandings, rowsPerSide]
  );
  const topRightRows = useMemo(
    () => sortedStandings.slice(rowsPerSide, rowsPerSide * 2),
    [sortedStandings, rowsPerSide]
  );

  const visiblePosterRows = useMemo(
    () => [...topLeftRows, ...topRightRows],
    [topLeftRows, topRightRows]
  );
  const reserveLogoCol =
    Boolean(theme.showLogo) &&
    visiblePosterRows.some((r) => Boolean(String(r?.logoUrl || '').trim()));
  const uniformTeamFontPx = useMemo(() => {
    if (!uniformTeamFont) return null;
    // Standardize all rows to the exact 'D2W 7KILLER' (11-char) full font size
    return computeFittedTeamFontPx(
      'D2W 7KILLER',
      theme.showLogo ? 13 : 13.2,
      fontScale,
      reserveLogoCol
    );
  }, [uniformTeamFont, theme.showLogo, fontScale, reserveLogoCol]);

  const rawPosterDate = String(standings?.posterDate || '').trim();
  const displayDate = activeTemplateId === 'gempur' ? rawPosterDate : rawPosterDate || defaultDate;
  const safeMatches = Array.isArray(matches) ? matches : [];
  const activeMatchIdx = Math.max(
    0,
    Math.min(Math.max(0, safeMatches.length - 1), Math.floor(Number(standings?.activeMatchIdx) || 0))
  );
  const hasAnyMvp = safeMatches.some(
    (m) =>
      String(m?.mvpIgn || '').trim() !== '' ||
      (m?.mvpKills !== '' && m?.mvpKills !== null && m?.mvpKills !== undefined)
  );
  const compactMvpGrid = safeMatches.length > 6;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const updateScale = () => {
      const width = el.clientWidth || TEMPLATE_WIDTH;
      setScale(Math.min(1, Math.max(0.28, width / TEMPLATE_WIDTH)));
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleStepFontScale = (delta) => {
    const next = clampFontScale(fontScale + delta);
    onUpdatePosterFontScale?.(next);
  };

  const handleSelectCustomBg = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDownloadError('');
    setBgUploading(true);
    try {
      const uploadedUrl = await uploadPosterBgToStorage(file, roomId);
      onUpdatePosterCustomBgUrl?.(uploadedUrl);
    } catch (err) {
      setDownloadError(err?.message || 'Gagal memuat naik background poster.');
    } finally {
      setBgUploading(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!artboardRef.current || downloading) return;
    setDownloadError('');
    setDownloading(true);
    const swappedImgs = [];
    try {
      await document.fonts?.ready?.catch(() => {});
      const imgNodes = Array.from(artboardRef.current.querySelectorAll('img'));
      const remoteUrls = Array.from(
        new Set(
          imgNodes
            .map((img) => img.getAttribute('src') || '')
            .filter((src) => /^https?:\/\//i.test(src))
        )
      );
      if (remoteUrls.length > 0) {
        const resolvedEntries = await Promise.all(
          remoteUrls.map(async (u) => [u, await fetchUrlAsDataUrl(u)])
        );
        const dataMap = new Map(resolvedEntries);
        for (const img of imgNodes) {
          const origSrc = img.getAttribute('src') || '';
          const nextDataUrl = dataMap.get(origSrc);
          if (nextDataUrl) {
            swappedImgs.push({
              img,
              origSrc,
              origCrossOrigin: img.getAttribute('crossorigin'),
            });
            img.removeAttribute('crossorigin');
            img.setAttribute('src', nextDataUrl);
          }
        }
        await Promise.all(swappedImgs.map(({ img }) => img.decode?.().catch(() => {})));
      }

      const { toPng } = await import('html-to-image');
      const pngOptions = {
        width: TEMPLATE_WIDTH,
        height: TEMPLATE_HEIGHT,
        pixelRatio: 2,
        quality: 0.98,
        imagePlaceholder: TRANSPARENT_1PX_PNG,
        style: {
          transform: 'scale(1)',
          transformOrigin: 'top left',
        },
      };
      let dataUrl;
      try {
        dataUrl = await toPng(artboardRef.current, pngOptions);
      } catch {
        dataUrl = await toPng(artboardRef.current, { ...pngOptions, skipFonts: true });
      }
      if (!dataUrl || dataUrl.length < 1000) {
        dataUrl = await toPng(artboardRef.current, { ...pngOptions, skipFonts: true });
      }
      const blob = dataUrlToBlob(dataUrl);
      const blobUrl = URL.createObjectURL(blob);
      if (exportedBlobUrlRef.current) {
        URL.revokeObjectURL(exportedBlobUrlRef.current);
      }
      exportedBlobUrlRef.current = blobUrl;

      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `${theme.filePrefix}-${stamp}.png`;
      setExportedPoster({ blob, blobUrl, dataUrl, fileName });

      // On iPad/iPhone Safari, async link.click() after await toPng triggers a native
      // "[View] [Download]" dialog whose actions fail or open an empty tab. Show the
      // interactive Save modal instead so Share -> Save Image & long-press run synchronously.
      if (isAppleTouchDevice()) {
        setShowSaveModal(true);
      } else {
        const link = document.createElement('a');
        link.download = fileName;
        link.href = blobUrl;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        window.setTimeout(() => link.remove(), 1500);
      }
    } catch (err) {
      const detail =
        (typeof err?.message === 'string' && err.message) ||
        (typeof err?.type === 'string' && `Event:${err.type}`) ||
        'Gagal menjana fail PNG poster.';
      setDownloadError(`Gagal menjana fail PNG poster (${detail}).`);
    } finally {
      for (const item of swappedImgs) {
        item.img.setAttribute('src', item.origSrc);
        if (item.origCrossOrigin !== null) {
          item.img.setAttribute('crossorigin', item.origCrossOrigin);
        }
      }
      setDownloading(false);
    }
  };

  const handleShareExportedPoster = async () => {
    if (!exportedPoster?.blob) return;
    if (typeof navigator === 'undefined' || !navigator.share) {
      setShowSaveModal(true);
      setDownloadError('Browser ini tidak menyokong Share terus. Tekan & tahan gambar di bawah → Add to Photos.');
      return;
    }
    try {
      const file = new File([exportedPoster.blob], exportedPoster.fileName, { type: 'image/png' });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        setShowSaveModal(true);
        setDownloadError('Tekan & tahan gambar preview di bawah → Add to Photos, atau guna Muat Turun ke Files.');
        return;
      }
      await navigator.share({ files: [file], title: exportedPoster.fileName });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setShowSaveModal(true);
        setDownloadError(err?.message || 'Tidak dapat membuka Share Sheet. Tekan & tahan gambar di bawah untuk Save to Photos.');
      }
    }
  };

  return (
    <div className="space-y-4 pt-2">
      {/* Match MVP Admin Editor (Quick Score Table Style) */}
      <section className="bg-[#111114] rounded-3xl p-4 sm:p-5 space-y-4 border border-white/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-white">WWCD × Match MVP</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D7FF00]/15 text-[#D7FF00] text-[10px] font-bold uppercase tracking-wider">
                <Crown className="w-3 h-3" />
                Live Sync
              </span>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
              {safeMatches.length} Match • Nama IGN &amp; Kills terus masuk ke Poster
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto shrink-0">
            <div className="flex items-center gap-1.5 bg-[#16161B] px-2.5 py-1.5 rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <label htmlFor="derhaka-poster-date" className="text-[10px] font-bold text-zinc-400">
                Tarikh:
              </label>
              <input
                id="derhaka-poster-date"
                type="text"
                maxLength={28}
                value={standings?.posterDate || ''}
                onChange={(e) => onUpdatePosterDate?.(e.target.value)}
                placeholder={activeTemplateId === 'gempur' ? 'Pilihan...' : defaultDate}
                title={
                  activeTemplateId === 'gempur'
                    ? 'Pilihan untuk GEMPUR (biarkan kosong jika latar sudah ada logo/tajuk atas kanan)'
                    : 'Tarikh dipaparkan di penjuru atas kanan poster DERHAKA'
                }
                className="w-28 bg-[#19191E] rounded-lg px-2 py-0.5 text-xs font-bold uppercase text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#D7FF00]"
              />
            </div>

            {hasAnyMvp && (
              <button
                type="button"
                title="Kosongkan semua nama IGN & Kills MVP"
                onClick={() => {
                  safeMatches.forEach((_, idx) =>
                    onUpdateMatchMvp?.(idx, { mvpIgn: '', mvpKills: '' })
                  );
                }}
                className="px-2.5 py-1.5 bg-[#1B1B21] hover:bg-rose-950/60 hover:text-rose-300 text-zinc-300 rounded-xl text-xs font-medium transition flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Quick Score Style Table (Responsive Cards on Mobile + Full Table on Desktop) */}
        <div className="rounded-2xl overflow-hidden bg-[#141418]">
          {/* Mobile Fit Card List */}
          <div className="md:hidden divide-y divide-white/5">
            {safeMatches.map((m, idx) => {
              const isActive = idx === activeMatchIdx;
              const wwcdTeam = findMatchWwcdTeam(m, rows);
              const killsVal =
                m?.mvpKills === '' || m?.mvpKills === null || m?.mvpKills === undefined
                  ? ''
                  : String(m.mvpKills);
              const killsNum = Math.max(0, Number(m?.mvpKills) || 0);

              return (
                <div
                  key={m?.matchNo || idx}
                  className={`p-3 space-y-2 transition ${isActive ? 'bg-[#D7FF00]/[0.06]' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-black ${
                          isActive ? 'text-[#D7FF00]' : 'text-zinc-200'
                        }`}
                      >
                        Match {idx + 1}
                      </span>
                      <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                        {m?.map || 'Erangel'}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase truncate max-w-[160px] ${
                        wwcdTeam
                          ? 'bg-[#D7FF00]/15 text-[#D7FF00] border border-[#D7FF00]/30'
                          : 'bg-[#19191E] text-zinc-500'
                      }`}
                    >
                      {wwcdTeam || 'Tiada WWCD'}
                    </span>
                  </div>

                  <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                    <div className="space-y-0.5 min-w-0">
                      <span className="block text-[9px] font-sans font-bold uppercase tracking-wider text-zinc-400">
                        Nama IGN MVP
                      </span>
                      <input
                        type="text"
                        maxLength={32}
                        list={rosterIgnSuggestions.length > 0 ? 'derhaka-roster-ign-list' : undefined}
                        aria-label={`Nama IGN MVP Match ${idx + 1}`}
                        value={m?.mvpIgn || ''}
                        onChange={(e) => onUpdateMatchMvp?.(idx, { mvpIgn: e.target.value })}
                        placeholder="Masukkan IGN MVP..."
                        className="w-full bg-[#19191E] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-[#D7FF00]"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <span className="block text-[9px] font-sans font-bold uppercase tracking-wider text-zinc-400 text-center">
                        MVP Kills
                      </span>
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          aria-label={`Kurangkan kills MVP Match ${idx + 1}`}
                          onClick={() =>
                            onUpdateMatchMvp?.(idx, { mvpKills: Math.max(0, killsNum - 1) })
                          }
                          className="w-6 h-7 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-200 flex items-center justify-center font-black text-xs transition active:scale-90 cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          aria-label={`Kills MVP Match ${idx + 1}`}
                          value={killsVal}
                          onChange={(e) => {
                            const v = e.target.value;
                            onUpdateMatchMvp?.(idx, {
                              mvpKills:
                                v === ''
                                  ? ''
                                  : Math.max(0, Math.min(99, Math.floor(Number(v) || 0))),
                            });
                          }}
                          placeholder="0"
                          className="w-10 bg-[#19191E] rounded-lg text-center py-1.5 text-xs font-bold tabular-nums text-white placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-[#D7FF00] font-mono [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label={`Tambah kills MVP Match ${idx + 1}`}
                          onClick={() =>
                            onUpdateMatchMvp?.(idx, { mvpKills: Math.min(99, killsNum + 1) })
                          }
                          className="w-6 h-7 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-100 flex items-center justify-center font-black text-xs transition active:scale-90 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[490px]">
              <thead className="bg-[#16161B] text-zinc-400 uppercase text-[10px] font-bold tracking-wider">
                <tr>
                  <th className="py-2.5 px-2.5 w-24">Match</th>
                  <th className="py-2.5 px-2 w-32">WWCD Team</th>
                  <th className="py-2.5 px-2 min-w-[145px]">Nama IGN MVP</th>
                  <th className="py-2.5 px-2 w-28 text-center">MVP Kills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                {safeMatches.map((m, idx) => {
                  const isActive = idx === activeMatchIdx;
                  const wwcdTeam = findMatchWwcdTeam(m, rows);
                  const killsVal =
                    m?.mvpKills === '' || m?.mvpKills === null || m?.mvpKills === undefined
                      ? ''
                      : String(m.mvpKills);
                  const killsNum = Math.max(0, Number(m?.mvpKills) || 0);

                  return (
                    <tr
                      key={m?.matchNo || idx}
                      className={`transition ${
                        isActive
                          ? 'bg-[#D7FF00]/[0.06] hover:bg-[#D7FF00]/[0.10]'
                          : 'hover:bg-zinc-800/40'
                      }`}
                    >
                      <td className="py-2 px-2.5 font-sans">
                        <div className="flex flex-col leading-tight">
                          <span
                            className={`text-xs font-black ${
                              isActive ? 'text-[#D7FF00]' : 'text-zinc-200'
                            }`}
                          >
                            Match {idx + 1}
                          </span>
                          <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                            {m?.map || 'Erangel'}
                          </span>
                        </div>
                      </td>

                      <td className="py-2 px-2 font-sans">
                        <span
                          className={`inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-bold uppercase truncate max-w-[122px] ${
                            wwcdTeam
                              ? 'bg-[#D7FF00]/15 text-[#D7FF00] border border-[#D7FF00]/30'
                              : 'bg-[#19191E] text-zinc-500'
                          }`}
                          title={wwcdTeam ? `WWCD: ${wwcdTeam}` : 'Pilih WWCD di jadual atas'}
                        >
                          {wwcdTeam || 'Tiada WWCD'}
                        </span>
                      </td>

                      <td className="py-2 px-2 font-sans">
                        <input
                          type="text"
                          maxLength={32}
                          list={rosterIgnSuggestions.length > 0 ? 'derhaka-roster-ign-list' : undefined}
                          aria-label={`Nama IGN MVP Match ${idx + 1}`}
                          value={m?.mvpIgn || ''}
                          onChange={(e) => onUpdateMatchMvp?.(idx, { mvpIgn: e.target.value })}
                          placeholder="Masukkan IGN MVP..."
                          className="w-full bg-[#19191E] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-[#D7FF00]"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            aria-label={`Kurangkan kills MVP Match ${idx + 1}`}
                            onClick={() =>
                              onUpdateMatchMvp?.(idx, { mvpKills: Math.max(0, killsNum - 1) })
                            }
                            className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-200 flex items-center justify-center font-black text-xs transition active:scale-90 cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={99}
                            aria-label={`Kills MVP Match ${idx + 1}`}
                            value={killsVal}
                            onChange={(e) => {
                              const v = e.target.value;
                              onUpdateMatchMvp?.(idx, {
                                mvpKills:
                                  v === ''
                                    ? ''
                                    : Math.max(0, Math.min(99, Math.floor(Number(v) || 0))),
                              });
                            }}
                            placeholder="0"
                            className="w-10 bg-[#19191E] rounded-lg text-center py-1 text-xs font-bold tabular-nums text-white placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-[#D7FF00] font-mono [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            aria-label={`Tambah kills MVP Match ${idx + 1}`}
                            onClick={() =>
                              onUpdateMatchMvp?.(idx, { mvpKills: Math.min(99, killsNum + 1) })
                            }
                            className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-100 flex items-center justify-center font-black text-xs transition active:scale-90 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        {rosterIgnSuggestions.length > 0 && (
          <datalist id="derhaka-roster-ign-list">
            {rosterIgnSuggestions.map(({ ign, team }) => (
              <option key={ign} value={ign}>
                {team ? `${ign} — ${team}` : ign}
              </option>
            ))}
          </datalist>
        )}
      </section>

      {/* Live Overall Result Poster Preview & PNG Export */}
      <section className="bg-[#111114] rounded-3xl p-4 sm:p-5 space-y-3 border border-white/[0.06]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                activeTemplateId === 'gempur'
                  ? 'bg-cyan-400/15 border-cyan-400/35 text-cyan-300'
                  : 'bg-[#D7FF00]/15 border-[#D7FF00]/30 text-[#D7FF00]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
                Poster Overall Result ({theme.label})
              </h3>
                <p className="text-[10px] text-zinc-400">
                {customBgUrl ? 'PNG Dengan Background Custom 4:5 (1638×2048)' : 'PNG Lutsinar 4:5 (1638×2048)'} • {rowsPerSide * 2} Slot • Saiz teks &amp; susunan auto-fit
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Poster Design Selector: DERHAKA vs GEMPUR */}
            <div
              role="group"
              aria-label="Pilih rekaan poster"
              className="inline-flex items-center p-0.5 rounded-xl bg-[#19191E] border border-white/[0.08]"
            >
              {['derhaka', 'gempur'].map((tplId) => {
                const isSelected = activeTemplateId === tplId;
                const label = POSTER_THEMES[tplId].label;
                return (
                  <button
                    key={tplId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onUpdatePosterTemplate?.(tplId)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-black tracking-wide transition cursor-pointer ${
                      isSelected
                        ? tplId === 'gempur'
                          ? 'bg-cyan-400 text-zinc-950 shadow-xs'
                          : 'bg-[#D7FF00] text-zinc-950 shadow-xs'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Font Size Scaler Control */}
            <div
              role="group"
              aria-label="Kawalan saiz font poster"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#19191E] border border-white/[0.08]"
            >
              <button
                type="button"
                aria-label="Kecilkan saiz font poster"
                title="Kecilkan font poster"
                disabled={fontScale <= MIN_FONT_SCALE}
                onClick={() => handleStepFontScale(-0.05)}
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-35 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onUpdatePosterFontScale?.(1)}
                title="Klik untuk reset saiz font ke 100%"
                className="min-h-[34px] px-2 rounded-lg text-[11px] font-mono font-bold tabular-nums text-zinc-200 hover:text-[#D7FF00] transition cursor-pointer"
              >
                {Math.round(fontScale * 100)}%
              </button>
              <button
                type="button"
                aria-label="Besarkan saiz font poster"
                title="Besarkan font poster"
                disabled={fontScale >= MAX_FONT_SCALE}
                onClick={() => handleStepFontScale(0.05)}
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-35 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Uniform Team Font Size Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={uniformTeamFont}
              onClick={() => onUpdatePosterUniformTeamFont?.(!uniformTeamFont)}
              title={
                uniformTeamFont
                  ? 'Semua nama team guna saiz font seragam — klik untuk auto ikut panjang nama'
                  : 'Aktifkan supaya semua nama team guna saiz font yang sama rata'
              }
              className={`min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-black tracking-wide border transition cursor-pointer ${
                uniformTeamFont
                  ? activeTemplateId === 'gempur'
                    ? 'bg-cyan-400/18 border-cyan-400/55 text-cyan-300'
                    : 'bg-[#D7FF00]/18 border-[#D7FF00]/55 text-[#D7FF00]'
                  : 'bg-[#19191E] border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/20'
              }`}
            >
              Saiz Sama: {uniformTeamFont ? 'ON' : 'OFF'}
            </button>

            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              onChange={handleSelectCustomBg}
              className="hidden"
            />
            <button
              type="button"
              disabled={bgUploading}
              onClick={() => bgInputRef.current?.click()}
              title="Muat naik gambar background khas untuk Poster Final Result"
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                customBgUrl
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-[#19191E] border-white/[0.08] text-zinc-300 hover:text-white hover:border-white/20'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{bgUploading ? 'Memuat naik…' : customBgUrl ? 'Tukar BG' : 'Upload BG'}</span>
            </button>
            {customBgUrl && (
              <button
                type="button"
                onClick={() => onUpdatePosterCustomBgUrl?.('')}
                title="Buang background custom dan kembali ke PNG lutsinar"
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-bold bg-[#19191E] border border-white/[0.08] text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Lutsinar</span>
              </button>
            )}

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPoster}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-zinc-950 text-xs font-black transition cursor-pointer disabled:opacity-50 active:scale-95 ${
                activeTemplateId === 'gempur'
                  ? 'bg-cyan-400 hover:bg-cyan-300'
                  : 'bg-[#D7FF00] hover:bg-[#c2e600]'
              }`}
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              {downloading ? 'Menjana PNG…' : `Muat Turun ${theme.label}`}
            </button>
          </div>
        </div>

        {downloadError && (
          <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
            {downloadError}
          </div>
        )}

        {exportedPoster && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowSaveModal(true)}
                title="Besarkan gambar poster"
                className="rounded-lg border border-white/15 bg-black/50 shrink-0 overflow-hidden cursor-pointer hover:border-emerald-400/60 transition"
              >
                <img
                  src={exportedPoster.dataUrl || exportedPoster.blobUrl}
                  alt={`Hasil ${exportedPoster.fileName}`}
                  className="w-12 h-[60px] object-contain"
                />
              </button>
              <div className="min-w-0">
                <p className="text-xs font-black text-emerald-300 truncate">
                  Poster PNG Siap ({exportedPoster.fileName})
                </p>
                <p className="text-[11px] text-zinc-300 leading-snug">
                  <strong>Photos iPad/iPhone:</strong> tap <strong>Simpan / Share</strong> → <strong>Save Image</strong> (atau tap thumbnail &amp; tahan gambar). <strong>Muat Turun</strong> simpan ke <strong>Files → Downloads</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={handleShareExportedPoster}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-black transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Simpan / Share</span>
                </button>
              )}
              <a
                href={exportedPoster.blobUrl}
                download={exportedPoster.fileName}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Muat Turun</span>
              </a>
              <button
                type="button"
                aria-label="Tutup bar muat turun"
                onClick={() => {
                  setExportedPoster(null);
                  setShowSaveModal(false);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div
          ref={wrapRef}
          className="w-full overflow-hidden rounded-xl border border-white/[0.08]"
          style={{
            backgroundColor: '#0B0B0F',
            backgroundImage:
              'linear-gradient(45deg, rgba(255,255,255,0.03) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.03) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.03) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.03) 75%)',
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
          }}
        >
          <div
            className="relative mx-auto"
            style={{
              width: `${Math.round(TEMPLATE_WIDTH * scale)}px`,
              height: `${Math.round(TEMPLATE_HEIGHT * scale)}px`,
            }}
          >
            <div
              ref={artboardRef}
              className="relative overflow-hidden bg-transparent"
              style={{
                width: `${TEMPLATE_WIDTH}px`,
                height: `${TEMPLATE_HEIGHT}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                fontFamily: posterFontFamily,
              }}
            >
              {customBgUrl && (
                <img
                  src={customBgUrl}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                />
              )}
              {/* Top-right dynamic date */}
              {displayDate && (
                <div
                  className="absolute text-right font-black uppercase italic tracking-wider select-none pointer-events-none"
                  style={{
                    top: '19px',
                    right: '24px',
                    color: theme.textColor,
                    fontSize: `${scalePx(18, fontScale, 14, 24)}px`,
                    textShadow: '0 2px 6px rgba(0,0,0,0.85)',
                  }}
                >
                  {displayDate}
                </div>
              )}

              {/* Exact 2-Column Standings Table */}
              <div
                className="absolute flex items-start justify-between"
                style={{
                  left: `${theme.tableLeft}px`,
                  top: `${theme.tableTop}px`,
                  width: `${theme.tableWidth}px`,
                  height: `${theme.tableHeight}px`,
                }}
              >
                <PosterHalfTable
                  startRank={1}
                  rows={topLeftRows}
                  rowCount={rowsPerSide}
                  fontFamily={posterFontFamily}
                  fontScale={fontScale}
                  theme={theme}
                  uniformTeamFontPx={uniformTeamFontPx}
                  reserveLogoCol={reserveLogoCol}
                />
                <PosterHalfTable
                  startRank={rowsPerSide + 1}
                  rows={topRightRows}
                  rowCount={rowsPerSide}
                  fontFamily={posterFontFamily}
                  fontScale={fontScale}
                  theme={theme}
                  uniformTeamFontPx={uniformTeamFontPx}
                  reserveLogoCol={reserveLogoCol}
                />
              </div>

              {/* WWCD x Match MVP Dynamic Cards */}
              <div
                className="absolute grid select-none pointer-events-none"
                style={{
                  left: `${theme.mvpLeft}px`,
                  width: `${theme.mvpWidth}px`,
                  top: `${compactMvpGrid ? theme.mvpTopCompact : theme.mvpTopNormal}px`,
                  gridTemplateColumns: `repeat(${Math.max(1, Math.min(compactMvpGrid ? 6 : safeMatches.length, 6))}, minmax(0, 1fr))`,
                  gap: compactMvpGrid ? '5px' : '9px',
                }}
              >
                {safeMatches.map((m, idx) => {
                  const wwcdTeam = findMatchWwcdTeam(m, rows);
                  const ign = String(m?.mvpIgn || '').trim();
                  const hasKills =
                    m?.mvpKills !== '' && m?.mvpKills !== null && m?.mvpKills !== undefined;
                  const killsTxt = hasKills ? String(Math.max(0, Number(m.mvpKills) || 0)) : '-';
                  const mvpHeaderFont = scalePx(compactMvpGrid ? 10.5 : 13, fontScale, 9, 16);
                  const mvpTeamFont = computeFittedTeamFontPx(
                    wwcdTeam,
                    compactMvpGrid ? 9.5 : 11.5,
                    fontScale,
                    false
                  );
                  const mvpIgnFont = computeFittedTeamFontPx(
                    ign,
                    compactMvpGrid ? 9.5 : 11.5,
                    fontScale,
                    false
                  );
                  const mvpKillsFont = scalePx(compactMvpGrid ? 9.5 : 11.5, fontScale, 8.5, 14.5);

                  return (
                    <div
                      key={m?.matchNo || idx}
                      style={{
                        border: `1.5px solid ${theme.mvpBorder}`,
                        backgroundColor: theme.mvpBg,
                        fontFamily: posterFontFamily,
                        lineHeight: 1,
                      }}
                    >
                      <div
                        className="flex items-center justify-center text-center px-1 font-black uppercase"
                        style={{
                          background: theme.mvpHeaderBg,
                          color: theme.mvpHeaderColor,
                          fontSize: `${mvpHeaderFont}px`,
                          height: compactMvpGrid ? '18px' : activeTemplateId === 'gempur' ? '22px' : '21px',
                          lineHeight: 1,
                        }}
                      >
                        <span className="block w-full truncate" style={{ lineHeight: 1.05 }}>
                          {`MATCH ${idx + 1}`}
                        </span>
                      </div>
                      <div
                        className="flex items-center justify-center text-center px-1.5 font-black uppercase"
                        style={{
                          borderTop: `1px solid ${theme.mvpDivider}`,
                          color: theme.mvpTextColor,
                          fontSize: `${mvpTeamFont}px`,
                          height: compactMvpGrid ? '18px' : activeTemplateId === 'gempur' ? '28px' : '24px',
                          lineHeight: 1,
                        }}
                      >
                        <span className="block w-full truncate" style={{ lineHeight: 1.05 }}>
                          {wwcdTeam || '-'}
                        </span>
                      </div>
                      <div
                        className="flex items-center justify-center text-center px-1.5 font-extrabold"
                        style={{
                          borderTop: `1px solid ${theme.mvpDivider}`,
                          color: theme.mvpIgnColor,
                          fontSize: `${mvpIgnFont}px`,
                          height: compactMvpGrid ? '18px' : activeTemplateId === 'gempur' ? '29px' : '24px',
                          lineHeight: 1,
                        }}
                      >
                        <span className="block w-full truncate" style={{ lineHeight: 1.05 }}>
                          {ign || '-'}
                        </span>
                      </div>
                      <div
                        className="grid grid-cols-2 text-center font-black tabular-nums"
                        style={{
                          borderTop: `1px solid ${theme.mvpDivider}`,
                          color: theme.mvpTextColor,
                          fontSize: `${mvpKillsFont}px`,
                          height: compactMvpGrid ? '16px' : '22px',
                          lineHeight: 1,
                        }}
                      >
                        <div className="flex items-center justify-center leading-none">{killsTxt}</div>
                        <div
                          className="flex items-center justify-center uppercase leading-none"
                          style={{ borderLeft: `1px solid ${theme.mvpDivider}` }}
                        >
                          ELIMS
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {showSaveModal && exportedPoster && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Simpan Poster PNG"
          onClick={() => setShowSaveModal(false)}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-white truncate">Poster PNG Siap</h4>
                <p className="text-[11px] font-mono text-zinc-400 truncate">{exportedPoster.fileName}</p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal simpan poster"
                onClick={() => setShowSaveModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/60 p-2 flex items-center justify-center max-h-[55vh] overflow-hidden">
              <img
                src={exportedPoster.dataUrl || exportedPoster.blobUrl}
                alt={`Preview ${exportedPoster.fileName}`}
                style={{ WebkitTouchCallout: 'default', WebkitUserSelect: 'auto', userSelect: 'auto' }}
                className="max-h-[50vh] w-auto object-contain rounded-lg"
              />
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed text-center">
              <strong>Simpan ke Photos iPad/iPhone:</strong> Tap <strong>Simpan ke Photos / Share</strong> → <strong>Save Image</strong>, atau <strong>tekan &amp; tahan gambar di atas</strong> → <strong>Add to Photos</strong>.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={handleShareExportedPoster}
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-black transition cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Simpan ke Photos / Share</span>
                </button>
              )}
              <a
                href={exportedPoster.blobUrl}
                download={exportedPoster.fileName}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
              >
                <Download className="w-4 h-4" />
                <span>Muat Turun ke Files</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
