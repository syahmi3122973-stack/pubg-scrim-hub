import React, { useEffect, useMemo, useRef, useState } from 'react';
import UmSlider from './UmSlider';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Calendar,
  Crown,
  Download,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  Minus,
  Move,
  Palette,
  Plus,
  RotateCcw,
  Share2,
  Type,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  OVERLAY_FONT_PRESETS,
  computeOverallPlayerMvpList,
  computeStandingsSorted,
  resolveFontFamilyByName,
  resolveMasterFontFamily,
} from './overlayEngine';
import { uploadOverlayFontToStorage, uploadPosterBgToStorage } from './sync';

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

const MOVABLE_POSTER_BLOCKS = [
  {
    key: 'table',
    label: 'Kotak Atas (#1–20)',
    shortLabel: 'Jadual #1–20',
    sub: 'Kedua-dua kolum team, rank, elims, PTS & WWCD',
  },
  {
    key: 'mvp',
    label: 'Kotak Bawah (MVP & WWCD)',
    shortLabel: 'Match MVP',
    sub: 'Deretan kad WWCD × Match MVP',
  },
];

function clampBlockCoord(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function clampBlockScale(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.max(0.65, Math.min(1.35, n)) * 100) / 100;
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

const GRADIENT_DIRS = [
  { id: '180deg', label: 'Menegak ↓' },
  { id: '90deg', label: 'Mendatar →' },
  { id: '135deg', label: 'Pepenjuru ↘' },
];

const POSTER_BOX_SPECS = [
  {
    key: 'header',
    label: 'Header Jadual',
    sub: 'Baris tajuk RANK • TEAM • ELIMS • PTS',
    allowTransparent: false,
    hasBorder: true,
    hasSubText: false,
    defaults: {
      derhaka: { bgType: 'gradient', gradientDir: '180deg', color1: '#3D2908', color2: '#1C140A', textColor: '#F5EFE0', borderColor: '#D99B16' },
      gempur: { bgType: 'gradient', gradientDir: '180deg', color1: '#0E7490', color2: '#061E28', textColor: '#F8FAFC', borderColor: '#22D3EE' },
    },
  },
  {
    key: 'rank',
    label: 'Kotak Rank (#)',
    sub: 'Lajur nombor kedudukan #1 hingga #20',
    allowTransparent: true,
    hasBorder: false,
    hasSubText: false,
    defaults: {
      derhaka: { bgType: 'gradient', gradientDir: '180deg', color1: '#F2A912', color2: '#DF9208', textColor: '#0A0A0C' },
      gempur: { bgType: 'transparent', gradientDir: '180deg', color1: '#0E7490', color2: '#061E28', textColor: '#F8FAFC' },
    },
  },
  {
    key: 'table',
    label: 'Baris Team & PTS',
    sub: 'Latar kotak senarai team, teks, bingkai & garis row',
    allowTransparent: true,
    hasBorder: true,
    hasRowBorder: true,
    hasSubText: false,
    defaults: {
      derhaka: { bgType: 'solid', gradientDir: '180deg', color1: '#0B0A09', color2: '#1B150E', textColor: '#F6EFE0', borderColor: '#D99410', rowBorder: '#D08E0E' },
      gempur: { bgType: 'solid', gradientDir: '180deg', color1: '#05161E', color2: '#0A2C3B', textColor: '#F8FAFC', borderColor: '#38BDF8', rowBorder: '#22D3EE' },
    },
  },
  {
    key: 'mvpHeader',
    label: 'Header Match MVP',
    sub: 'Kotak tajuk MATCH 1–N di bahagian bawah',
    allowTransparent: false,
    hasBorder: false,
    hasSubText: false,
    defaults: {
      derhaka: { bgType: 'gradient', gradientDir: '180deg', color1: '#F5B81D', color2: '#DA9410', textColor: '#0A0A0C' },
      gempur: { bgType: 'gradient', gradientDir: '180deg', color1: '#0E7490', color2: '#06202C', textColor: '#F8FAFC' },
    },
  },
  {
    key: 'mvpBody',
    label: 'Kad Isi MVP',
    sub: 'Latar, teks Team/Kills, IGN player & garis kad MVP',
    allowTransparent: true,
    hasBorder: true,
    hasRowBorder: true,
    hasSubText: true,
    subTextLabel: 'Teks IGN',
    defaults: {
      derhaka: { bgType: 'solid', gradientDir: '180deg', color1: '#09090C', color2: '#18140E', textColor: '#F6EFE0', subTextColor: '#FFFFFF', borderColor: '#D99B16', rowBorder: '#D99B16' },
      gempur: { bgType: 'solid', gradientDir: '180deg', color1: '#05161E', color2: '#0B2D3D', textColor: '#F8FAFC', subTextColor: '#FFFFFF', borderColor: '#38BDF8', rowBorder: '#38BDF8' },
    },
  },
  {
    key: 'date',
    label: 'Tarikh Poster',
    sub: 'Teks tarikh di penjuru atas kanan poster',
    allowTransparent: true,
    hasBorder: false,
    hasSubText: false,
    defaults: {
      derhaka: { bgType: 'transparent', gradientDir: '180deg', color1: '#0B0A09', color2: '#251C0E', textColor: '#F6EFE0' },
      gempur: { bgType: 'transparent', gradientDir: '180deg', color1: '#05161E', color2: '#0E7490', textColor: '#F8FAFC' },
    },
  },
];

function buildBoxBgStyle(override, defaultBg) {
  if (!override || !override.bgType) return defaultBg;
  if (override.bgType === 'transparent') return 'transparent';
  const c1 = override.color1 || '#111114';
  if (override.bgType === 'solid') return c1;
  const c2 = override.color2 || c1;
  const dir = override.gradientDir || '180deg';
  return `linear-gradient(${dir}, ${c1} 0%, ${c2} 100%)`;
}

function getSpecDefaults(spec, templateId) {
  return spec.defaults[templateId] || spec.defaults.derhaka;
}

function resolveEffectivePosterTheme(baseTheme, posterStyle, defaultFontFamily, customFontUrl) {
  const ps = posterStyle && typeof posterStyle === 'object' ? posterStyle : {};
  const resolveBoxFont = (boxKey) => {
    const f = ps[boxKey]?.fontFamily;
    if (!f || f === 'inherit') return defaultFontFamily;
    return resolveFontFamilyByName(f, customFontUrl);
  };
  const h = ps.header;
  const r = ps.rank;
  const t = ps.table;
  const mh = ps.mvpHeader;
  const mb = ps.mvpBody;
  const dt = ps.date;

  return {
    ...baseTheme,
    headerBg: buildBoxBgStyle(h, baseTheme.headerBg),
    headerColor: h?.textColor || baseTheme.headerColor,
    headerBorderBottom: h?.borderColor ? `1.5px solid ${h.borderColor}` : baseTheme.headerBorderBottom,
    headerFontFamily: resolveBoxFont('header'),

    rankBadgeBg: buildBoxBgStyle(r, baseTheme.rankBadgeBg),
    rankBadgeColor: r?.textColor || baseTheme.rankBadgeColor,
    rankFontFamily: resolveBoxFont('rank'),

    tableBg: buildBoxBgStyle(t, baseTheme.tableBg),
    textColor: t?.textColor || baseTheme.textColor,
    borderColor: t?.borderColor || baseTheme.borderColor,
    rowBorder: t?.rowBorder || baseTheme.rowBorder,
    tableFontFamily: resolveBoxFont('table'),

    mvpHeaderBg: buildBoxBgStyle(mh, baseTheme.mvpHeaderBg),
    mvpHeaderColor: mh?.textColor || baseTheme.mvpHeaderColor,
    mvpHeaderFontFamily: resolveBoxFont('mvpHeader'),

    mvpBg: buildBoxBgStyle(mb, baseTheme.mvpBg),
    mvpTextColor: mb?.textColor || baseTheme.mvpTextColor,
    mvpIgnColor: mb?.subTextColor || baseTheme.mvpIgnColor,
    mvpBorder: mb?.borderColor || baseTheme.mvpBorder,
    mvpDivider: mb?.rowBorder || baseTheme.mvpDivider,
    mvpBodyFontFamily: resolveBoxFont('mvpBody'),

    dateBg: buildBoxBgStyle(dt, 'transparent'),
    dateColor: dt?.textColor || t?.textColor || baseTheme.textColor,
    dateFontFamily: resolveBoxFont('date'),
  };
}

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
  return Math.max(7.5, Math.min(26, Math.round(scaled * 10) / 10));
}

function scalePx(basePx, fontScale, minPx, maxPx) {
  return Math.max(minPx, Math.min(maxPx, Math.round(basePx * fontScale * 10) / 10));
}

function ChickenHeaderIcon() {
  return (
    <svg
      viewBox="0 0 32 22"
      className="w-[24px] h-[16px]"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5 14.5c0-3.3 3.2-6 8-6 3.7 0 6.8 1.5 7.7 4.2.5.1 1.4.4 2.8-.6.6-.4 1.3-.3 1.7.2.4.5.3 1.2-.2 1.6-1.3 1-2.6 1.3-3.6 1.3-.3.8-.7 1.4-1.3 1.8H5.5c-.3-.8-.5-1.6-.5-2.5zm19.8-1.4a1.3 1.3 0 1 1 2.2-1.4 1.3 1.3 0 0 1-2.2 1.4zM2.5 18h22.8c.4 0 .7.3.7.7 0 1-1.3 1.8-3.2 1.8H5.7c-1.9 0-3.2-.8-3.2-1.8 0-.4.3-.7.7-.7z" />
    </svg>
  );
}

function formatTwoLineHeaderLabel(raw, fallback) {
  const txt = String(raw || '').trim() || fallback;
  if (txt.includes('\n')) return txt;
  const parts = txt.split(/\s+/);
  if (parts.length === 2 && txt.length > 6) return `${parts[0]}\n${parts[1]}`;
  return txt;
}

function PosterHalfTable({
  startRank,
  rows,
  rowCount,
  fontScale,
  teamFontScale = 1,
  statsFontScale = 1,
  theme,
  uniformTeamFontPx,
  reserveLogoCol,
  customLogoSizePx = 0,
  headerFontPx = 0,
  headerLabels = null,
  teamFontOverrides = null,
  teamAlign = 'center',
  teamOffsetX = 0,
}) {
  const showLogoCol = Boolean(theme.showLogo);
  const defaultLogoSizePx = rowCount <= 9 ? 38 : 34;
  const logoSizePx =
    Number(customLogoSizePx) >= 16
      ? Math.max(16, Math.min(48, Math.round(Number(customLogoSizePx))))
      : defaultLogoSizePx;
  const effectiveHeaderFontPx =
    Number(headerFontPx) >= 7
      ? Math.max(7, Math.min(18, Number(headerFontPx)))
      : 10.5;
  const anyRowHasLogo =
    reserveLogoCol ?? (showLogoCol && rows.some((r) => Boolean(String(r?.logoUrl || '').trim())));
  const lblRank = String(headerLabels?.colRank || '').trim() || 'RANK';
  const lblTeam = String(headerLabels?.colTeam || '').trim() || 'TEAM';
  const lblElims = String(headerLabels?.colElims || '').trim() || 'ELIMS';
  const lblPlace = formatTwoLineHeaderLabel(headerLabels?.colPlace, 'PLACE\nPTS');
  const lblTotal = formatTwoLineHeaderLabel(headerLabels?.colTotal, 'TOTAL\nPTS');
  const hdrTeamAlign =
    headerLabels?.teamAlign === 'left' || headerLabels?.teamAlign === 'right'
      ? headerLabels.teamAlign
      : 'center';
  const rawHdrTeamOx = Number(headerLabels?.teamOffsetX);
  const hdrTeamOffsetX = Number.isFinite(rawHdrTeamOx)
    ? Math.max(-60, Math.min(60, Math.round(rawHdrTeamOx)))
    : 0;
  const rowTeamAlign =
    teamAlign === 'left' || teamAlign === 'right' ? teamAlign : 'center';
  const rawRowTeamOx = Number(teamOffsetX);
  const rowTeamOffsetX = Number.isFinite(rawRowTeamOx)
    ? Math.max(-60, Math.min(60, Math.round(rawRowTeamOx)))
    : 0;

  return (
    <div
      className="flex flex-col select-none pointer-events-none overflow-hidden"
      style={{
        width: `${theme.halfWidth}px`,
        height: `${theme.tableHeight}px`,
        border: `1px solid ${theme.borderColor}`,
        background: theme.tableBg,
        fontFamily: theme.tableFontFamily,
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
          fontFamily: theme.headerFontFamily,
          fontSize: `${effectiveHeaderFontPx}px`,
          lineHeight: 1.05,
        }}
      >
        <div className="w-[36px] text-center shrink-0 truncate">{lblRank}</div>
        <div className="flex-1 min-w-0 flex items-center px-2 overflow-hidden">
          <div
            className="w-full truncate"
            style={{
              textAlign: hdrTeamAlign,
              transform: hdrTeamOffsetX !== 0 ? `translateX(${hdrTeamOffsetX}px)` : undefined,
            }}
          >
            {lblTeam}
          </div>
        </div>
        <div className="w-[38px] text-center shrink-0 truncate">{lblElims}</div>
        <div className="w-[42px] text-center shrink-0 leading-[1.02] whitespace-pre-line">
          {lblPlace}
        </div>
        <div className="w-[42px] text-center shrink-0 leading-[1.02] whitespace-pre-line">
          {lblTotal}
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
          const perTeamPx = row?.id ? Number(teamFontOverrides?.[row.id]) || 0 : 0;
          const teamFontPx =
            perTeamPx >= 7.5
              ? Math.max(7.5, Math.min(26, perTeamPx))
              : uniformTeamFontPx ||
                computeFittedTeamFontPx(
                  teamLabel,
                  showLogoCol ? 13 : 13.2,
                  fontScale * teamFontScale,
                  anyRowHasLogo
                );
          const numFontPx = scalePx(13.5, fontScale * statsFontScale, 8, 22);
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
                  fontFamily: theme.rankFontFamily,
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
                <div className="flex-1 min-w-0 flex items-center overflow-hidden">
                  <span
                    className="font-black uppercase tracking-tight w-full block truncate"
                    style={{
                      color: theme.textColor,
                      fontSize: `${teamFontPx}px`,
                      lineHeight: 1.08,
                      textAlign: rowTeamAlign,
                      transform:
                        rowTeamOffsetX !== 0 ? `translateX(${rowTeamOffsetX}px)` : undefined,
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
                style={{ color: theme.textColor, fontSize: `${Math.max(7.5, numFontPx - 0.5)}px` }}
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
  editorLayout = false,
  mvpOnly = false,
  onUpdateMatchMvp,
  onSelectMatchWwcd,
  onUpdatePosterDate,
  onUpdatePosterTemplate,
  onUpdatePosterFontScale,
  onUpdatePosterTeamFontScale,
  onUpdatePosterStatsFontScale,
  onUpdatePosterUniformTeamFont,
  onUpdatePosterCustomBgUrl,
  onUpdatePosterStyle,
  onUpdatePosterLayout,
  onUpdatePosterCustomFont,
}) {
  const wrapRef = useRef(null);
  const artboardRef = useRef(null);
  const mvpBlockRef = useRef(null);
  const bgInputRef = useRef(null);
  const fontInputRef = useRef(null);
  const [scale, setScale] = useState(0.55);
  const [, setFontEpoch] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [bgUploading, setBgUploading] = useState(false);
  const [fontUploading, setFontUploading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [exportedPoster, setExportedPoster] = useState(null);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [selectedBoxKey, setSelectedBoxKey] = useState('header');
  const [selectedPerTeamRowId, setSelectedPerTeamRowId] = useState('');
  const [editorInspectorTab, setEditorInspectorTab] = useState('appearance');
  const [compactStyleOpen, setCompactStyleOpen] = useState(false);
  const [moveMode, setMoveMode] = useState(Boolean(editorLayout));
  const [selectedMoveBlock, setSelectedMoveBlock] = useState('table');
  const [mvpMeasuredH, setMvpMeasuredH] = useState(96);
  const [dragState, setDragState] = useState(null);
  const dragLatestRef = useRef(null);
  const dragContextRef = useRef({});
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
  const baseTheme = POSTER_THEMES[activeTemplateId];
  const posterStyle = useMemo(
    () => (standings?.posterStyle && typeof standings.posterStyle === 'object' ? standings.posterStyle : {}),
    [standings?.posterStyle]
  );
  const posterLayout = useMemo(
    () => (standings?.posterLayout && typeof standings.posterLayout === 'object' ? standings.posterLayout : {}),
    [standings?.posterLayout]
  );
  const clampColScale = (raw) => {
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0.65, Math.min(1.8, Math.round(n * 100) / 100)) : 1;
  };
  const fontScale = clampFontScale(standings?.posterFontScale ?? 1);
  const teamFontScale = clampColScale(standings?.posterTeamFontScale);
  const statsFontScale = clampColScale(standings?.posterStatsFontScale);
  const uniformTeamFont = Boolean(standings?.posterUniformTeamFont);
  const customBgUrl = String(standings?.posterCustomBgUrl || '').trim();
  const posterFontFamily = resolveMasterFontFamily(standings);
  const customFontUrl = standings?.ingameCustomFontUrl || '';
  const customFontName = standings?.ingameCustomFontName || 'Font Custom';
  const ingameFontFamily = standings?.ingameFontFamily || 'default';
  const theme = useMemo(
    () => resolveEffectivePosterTheme(baseTheme, posterStyle, posterFontFamily, customFontUrl),
    [baseTheme, posterStyle, posterFontFamily, customFontUrl]
  );
  const posterStyleSignature = useMemo(() => JSON.stringify(posterStyle), [posterStyle]);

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
  }, [ingameFontFamily, customFontUrl, posterStyleSignature]);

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
      fontScale * teamFontScale,
      reserveLogoCol
    );
  }, [uniformTeamFont, theme.showLogo, fontScale, teamFontScale, reserveLogoCol]);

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
  const blockBases = useMemo(
    () => ({
      table: {
        x: theme.tableLeft,
        y: theme.tableTop,
        width: theme.tableWidth,
        height: theme.tableHeight,
      },
      mvp: {
        x: theme.mvpLeft,
        y: compactMvpGrid ? theme.mvpTopCompact : theme.mvpTopNormal,
        width: theme.mvpWidth,
        height: mvpMeasuredH,
      },
    }),
    [theme, compactMvpGrid, mvpMeasuredH]
  );

  const resolvedBlocks = useMemo(() => {
    const resolveOne = (key) => {
      const base = blockBases[key];
      const saved = posterLayout[key] && typeof posterLayout[key] === 'object' ? posterLayout[key] : {};
      const boxScale = clampBlockScale(saved.scale);
      const baseX = clampBlockCoord(saved.x, -200, 760, base.x);
      const baseY = clampBlockCoord(saved.y, -80, 980, base.y);
      const isDragging = dragState?.key === key;
      return {
        x: isDragging ? dragState.draftX : baseX,
        y: isDragging ? dragState.draftY : baseY,
        scale: boxScale,
        baseWidth: base.width,
        baseHeight: base.height,
        hasOverride:
          saved.x !== undefined || saved.y !== undefined || (saved.scale !== undefined && boxScale !== 1),
      };
    };
    return { table: resolveOne('table'), mvp: resolveOne('mvp') };
  }, [blockBases, posterLayout, dragState]);

  useEffect(() => {
    const el = mvpBlockRef.current;
    if (!el) return;
    const h = el.offsetHeight;
    if (h > 20 && h !== mvpMeasuredH) {
      setMvpMeasuredH(h);
    }
  }, [safeMatches.length, fontScale, activeTemplateId, compactMvpGrid, mvpMeasuredH]);

  useEffect(() => {
    dragContextRef.current = {
      scale,
      posterLayout,
      onUpdatePosterLayout,
    };
  }, [scale, posterLayout, onUpdatePosterLayout]);

  const isDraggingAny = Boolean(dragState);
  useEffect(() => {
    if (!isDraggingAny || typeof window === 'undefined') return undefined;
    const handleMove = (ev) => {
      const ctx = dragContextRef.current;
      const curScale = Math.max(0.25, ctx.scale || 0.55);
      const prev = dragLatestRef.current;
      if (!prev) return;
      const dx = (ev.clientX - prev.startClientX) / curScale;
      const dy = (ev.clientY - prev.startClientY) / curScale;
      let nextX = clampBlockCoord(prev.origX + dx, -200, 760, prev.origX);
      const nextY = clampBlockCoord(prev.origY + dy, -80, 980, prev.origY);
      const centerX = nextX + (prev.baseWidth * prev.boxScale) / 2;
      let snapCenter = false;
      if (Math.abs(centerX - TEMPLATE_WIDTH / 2) <= 7) {
        nextX = Math.round((TEMPLATE_WIDTH - prev.baseWidth * prev.boxScale) / 2);
        snapCenter = true;
      }
      const nextSnap = { ...prev, draftX: nextX, draftY: nextY, snapCenter };
      dragLatestRef.current = nextSnap;
      setDragState(nextSnap);
    };
    const handleUp = () => {
      const finalDrag = dragLatestRef.current;
      dragLatestRef.current = null;
      setDragState(null);
      if (!finalDrag) return;
      const ctx = dragContextRef.current;
      const curSaved =
        ctx.posterLayout[finalDrag.key] && typeof ctx.posterLayout[finalDrag.key] === 'object'
          ? ctx.posterLayout[finalDrag.key]
          : {};
      ctx.onUpdatePosterLayout?.({
        ...ctx.posterLayout,
        [finalDrag.key]: {
          ...curSaved,
          x: Math.round(finalDrag.draftX),
          y: Math.round(finalDrag.draftY),
        },
      });
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDraggingAny]);

  const handleStartBlockDrag = (blockKey, ev) => {
    if (!moveMode || !onUpdatePosterLayout) return;
    ev.preventDefault();
    ev.stopPropagation();
    setSelectedMoveBlock(blockKey);
    const blk = resolvedBlocks[blockKey];
    const startSnap = {
      key: blockKey,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: blk.x,
      origY: blk.y,
      draftX: blk.x,
      draftY: blk.y,
      baseWidth: blk.baseWidth,
      boxScale: blk.scale,
      snapCenter: false,
    };
    dragLatestRef.current = startSnap;
    setDragState(startSnap);
  };

  const handlePatchBlockLayout = (blockKey, patch) => {
    if (!onUpdatePosterLayout) return;
    const cur =
      posterLayout[blockKey] && typeof posterLayout[blockKey] === 'object'
        ? posterLayout[blockKey]
        : {};
    onUpdatePosterLayout({
      ...posterLayout,
      [blockKey]: { ...cur, ...patch },
    });
  };

  const handleCenterBlockX = (blockKey) => {
    const blk = resolvedBlocks[blockKey];
    const centeredX = Math.round((TEMPLATE_WIDTH - blk.baseWidth * blk.scale) / 2);
    handlePatchBlockLayout(blockKey, { x: centeredX });
  };

  const handleResetBlockLayout = (blockKey) => {
    if (!onUpdatePosterLayout) return;
    const next = { ...posterLayout };
    delete next[blockKey];
    onUpdatePosterLayout(next);
  };

  const handleResetAllPosterLayouts = () => {
    onUpdatePosterLayout?.({});
  };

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

  const handlePatchBoxStyle = (boxKey, patch) => {
    if (!onUpdatePosterStyle) return;
    const cur = posterStyle[boxKey] && typeof posterStyle[boxKey] === 'object' ? posterStyle[boxKey] : {};
    onUpdatePosterStyle({
      ...posterStyle,
      [boxKey]: { ...cur, ...patch },
    });
  };

  const handleSwitchBoxBgType = (spec, nextBgType) => {
    const def = getSpecDefaults(spec, activeTemplateId);
    const cur = posterStyle[spec.key] || {};
    handlePatchBoxStyle(spec.key, {
      bgType: nextBgType,
      gradientDir: cur.gradientDir || def.gradientDir || '180deg',
      color1: cur.color1 || def.color1 || '#111114',
      ...(nextBgType === 'gradient' ? { color2: cur.color2 || def.color2 || '#1E1E24' } : {}),
    });
  };

  const handleApplyFontToAllBoxes = (fontKey) => {
    if (!onUpdatePosterStyle) return;
    const next = { ...posterStyle };
    for (const spec of POSTER_BOX_SPECS) {
      const cur = next[spec.key] && typeof next[spec.key] === 'object' ? next[spec.key] : {};
      next[spec.key] = { ...cur, fontFamily: fontKey };
    }
    onUpdatePosterStyle(next);
  };

  const handleResetBoxStyle = (boxKey) => {
    if (!onUpdatePosterStyle) return;
    const next = { ...posterStyle };
    delete next[boxKey];
    onUpdatePosterStyle(next);
  };

  const handleResetAllPosterStyles = () => {
    onUpdatePosterStyle?.({});
  };

  const handleSelectCustomPosterFont = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDownloadError('');
    setFontUploading(true);
    try {
      const url = await uploadOverlayFontToStorage(file, roomId);
      const cleanName = String(file.name || 'Custom Font')
        .replace(/\.[^/.]+$/, '')
        .slice(0, 40);
      onUpdatePosterCustomFont?.({ url, name: cleanName || 'Custom Font' });
      handlePatchBoxStyle(selectedBoxKey, { fontFamily: 'custom' });
    } catch (err) {
      setDownloadError(err?.message || 'Gagal memuat naik fail font custom.');
    } finally {
      setFontUploading(false);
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

  const defaultLogoPx = rowsPerSide <= 9 ? 38 : 34;
  const customLogoSizePx = Number(posterStyle?.table?.logoSizePx) >= 16
    ? Math.max(16, Math.min(48, Math.round(Number(posterStyle.table.logoSizePx))))
    : 0;
  const activeLogoSizePx = customLogoSizePx || defaultLogoPx;
  const customHeaderFontPx = Number(posterStyle?.header?.fontSizePx) >= 7
    ? Math.max(7, Math.min(18, Number(posterStyle.header.fontSizePx)))
    : 0;
  const activeHeaderFontPx = customHeaderFontPx || 10.5;
  const activeHeaderTeamAlign =
    posterStyle?.header?.teamAlign === 'left' || posterStyle?.header?.teamAlign === 'right'
      ? posterStyle.header.teamAlign
      : 'center';
  const rawHeaderTeamOffsetX = Number(posterStyle?.header?.teamOffsetX);
  const activeHeaderTeamOffsetX = Number.isFinite(rawHeaderTeamOffsetX)
    ? Math.max(-60, Math.min(60, Math.round(rawHeaderTeamOffsetX)))
    : 0;
  const activeRowTeamAlign =
    posterStyle?.table?.teamAlign === 'left' || posterStyle?.table?.teamAlign === 'right'
      ? posterStyle.table.teamAlign
      : 'center';
  const rawRowTeamOffsetX = Number(posterStyle?.table?.teamOffsetX);
  const activeRowTeamOffsetX = Number.isFinite(rawRowTeamOffsetX)
    ? Math.max(-60, Math.min(60, Math.round(rawRowTeamOffsetX)))
    : 0;
  const teamFontOverrides = useMemo(
    () =>
      posterStyle?.table?.teamFontOverrides && typeof posterStyle.table.teamFontOverrides === 'object'
        ? posterStyle.table.teamFontOverrides
        : {},
    [posterStyle?.table?.teamFontOverrides]
  );
  const customPerTeamCount = Object.keys(teamFontOverrides).length;

  const handleSetPerTeamFontPx = (rowId, nextPx) => {
    if (!rowId) return;
    const nextMap = { ...teamFontOverrides };
    if (!nextPx || nextPx < 7.5) {
      delete nextMap[rowId];
    } else {
      nextMap[rowId] = Math.round(Math.max(7.5, Math.min(26, nextPx)) * 10) / 10;
    }
    handlePatchBoxStyle('table', {
      teamFontOverrides: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    });
  };

  const resultTextSizers = [
    {
      key: 'team',
      label: 'Saiz Nama Team (Global)',
      sub: 'Skala semua nama pasukan dalam senarai #1–20',
      value: teamFontScale,
      onChange: (v) => onUpdatePosterTeamFontScale?.(clampColScale(v)),
    },
    {
      key: 'stats',
      label: 'Saiz ELMS / PP / Total PTS / Chicken',
      sub: 'Nombor kills, place pts, total pts & x0 WWCD',
      value: statsFontScale,
      onChange: (v) => onUpdatePosterStatsFontScale?.(clampColScale(v)),
    },
  ];

  const renderResultTextSizingControls = () => {
    const activeTeamRow =
      visiblePosterRows.find((r) => r?.id === selectedPerTeamRowId) || visiblePosterRows[0] || null;
    const activeTeamAutoPx = activeTeamRow
      ? uniformTeamFontPx ||
        computeFittedTeamFontPx(
          String(activeTeamRow.teamName || '').trim().toUpperCase(),
          theme.showLogo ? 13 : 13.2,
          fontScale * teamFontScale,
          reserveLogoCol
        )
      : 13;
    const activeTeamSavedPx = activeTeamRow ? Number(teamFontOverrides[activeTeamRow.id]) || 0 : 0;
    const activeTeamDisplayPx = activeTeamSavedPx >= 7.5 ? activeTeamSavedPx : activeTeamAutoPx;

    return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
          <Type className="w-3 h-3 text-[#D7FF00]" />
          <span>Saiz Logo, Header &amp; Teks Result</span>
        </span>
        {(teamFontScale !== 1 ||
          statsFontScale !== 1 ||
          customLogoSizePx > 0 ||
          customHeaderFontPx > 0 ||
          activeHeaderTeamAlign !== 'center' ||
          activeHeaderTeamOffsetX !== 0 ||
          activeRowTeamAlign !== 'center' ||
          activeRowTeamOffsetX !== 0 ||
          customPerTeamCount > 0) && (
          <button
            type="button"
            onClick={() => {
              onUpdatePosterTeamFontScale?.(1);
              onUpdatePosterStatsFontScale?.(1);
              handlePatchBoxStyle('table', {
                logoSizePx: undefined,
                teamFontOverrides: undefined,
                teamAlign: undefined,
                teamOffsetX: undefined,
              });
              handlePatchBoxStyle('header', {
                fontSizePx: undefined,
                teamAlign: undefined,
                teamOffsetX: undefined,
              });
            }}
            className="text-[10px] font-bold text-[#D7FF00] hover:underline cursor-pointer"
          >
            Reset Semua
          </button>
        )}
      </div>

      {/* Logo Team Size Slider (GEMPUR default 38px / 34px, adjustable 16–48px) */}
      {theme.showLogo && (
        <div className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">Saiz Logo Team</div>
              <div className="text-[10px] text-zinc-400 truncate">
                Default GEMPUR {defaultLogoPx}px (ikut tinggi baris)
              </div>
            </div>
            <button
              type="button"
              onClick={() => handlePatchBoxStyle('table', { logoSizePx: undefined })}
              title={`Klik untuk reset ke default (${defaultLogoPx}px)`}
              className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-[#D7FF00] tabular-nums shrink-0 cursor-pointer"
            >
              {customLogoSizePx ? `${activeLogoSizePx}px` : `Auto ${defaultLogoPx}px`}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Kecilkan saiz logo team"
              onClick={() =>
                handlePatchBoxStyle('table', { logoSizePx: Math.max(16, activeLogoSizePx - 1) })
              }
              className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <div className="flex-1 min-w-0">
              <UmSlider
                label="Saiz Logo Team"
                valueText={customLogoSizePx ? `${activeLogoSizePx}px` : `Auto ${defaultLogoPx}px`}
                min={16}
                max={48}
                step={1}
                value={activeLogoSizePx}
                onChange={(e) =>
                  handlePatchBoxStyle('table', { logoSizePx: Number(e.target.value) })
                }
              />
            </div>
            <button
              type="button"
              aria-label="Besarkan saiz logo team"
              onClick={() =>
                handlePatchBoxStyle('table', { logoSizePx: Math.min(48, activeLogoSizePx + 1) })
              }
              className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Header Text Size Slider */}
      <div className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white truncate">Saiz Teks Header Jadual</div>
            <div className="text-[10px] text-zinc-400 truncate">
              RANK • TEAM • ELIMS • PLACE PTS • TOTAL PTS
            </div>
          </div>
          <button
            type="button"
            onClick={() => handlePatchBoxStyle('header', { fontSizePx: undefined })}
            title="Klik untuk reset ke asal (10.5px)"
            className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-[#D7FF00] tabular-nums shrink-0 cursor-pointer"
          >
            {customHeaderFontPx ? `${activeHeaderFontPx}px` : '10.5px'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Kecilkan saiz teks header"
            onClick={() =>
              handlePatchBoxStyle('header', {
                fontSizePx: Math.max(7, Math.round((activeHeaderFontPx - 0.5) * 10) / 10),
              })
            }
            className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <div className="flex-1 min-w-0">
            <UmSlider
              label="Header"
              valueText={customHeaderFontPx ? `${activeHeaderFontPx}px` : '10.5px'}
              min={7}
              max={18}
              step={0.5}
              value={activeHeaderFontPx}
              onChange={(e) =>
                handlePatchBoxStyle('header', { fontSizePx: Number(e.target.value) })
              }
            />
          </div>
          <button
            type="button"
            aria-label="Besarkan saiz teks header"
            onClick={() =>
              handlePatchBoxStyle('header', {
                fontSizePx: Math.min(18, Math.round((activeHeaderFontPx + 0.5) * 10) / 10),
              })
            }
            className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Header TEAM Alignment (Kiri / Tengah / Kanan) + X Offset Slider */}
      <div className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white truncate">
              Susunan &amp; Posisi Header TEAM
            </div>
            <div className="text-[10px] text-zinc-400 truncate">
              Kiri / Tengah / Kanan + laras halus kiri-kanan
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              handlePatchBoxStyle('header', { teamAlign: undefined, teamOffsetX: undefined })
            }
            title="Reset posisi Header TEAM ke tengah (0px)"
            className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-[#D7FF00] tabular-nums shrink-0 cursor-pointer"
          >
            {activeHeaderTeamOffsetX > 0 ? `+${activeHeaderTeamOffsetX}px` : `${activeHeaderTeamOffsetX}px`}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0E0E12] border border-white/[0.07]">
          {[
            { val: 'left', label: 'Kiri', Icon: AlignLeft },
            { val: 'center', label: 'Tengah', Icon: AlignCenter },
            { val: 'right', label: 'Kanan', Icon: AlignRight },
          ].map(({ val, label, Icon: AlignIcon }) => {
            const active = activeHeaderTeamAlign === val;
            return (
              <button
                key={val}
                type="button"
                aria-pressed={active}
                onClick={() => handlePatchBoxStyle('header', { teamAlign: val })}
                className={`min-h-[30px] px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                  active
                    ? 'bg-[#D7FF00] text-zinc-950'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <AlignIcon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Anjak Header TEAM ke kiri"
            onClick={() =>
              handlePatchBoxStyle('header', {
                teamOffsetX: Math.max(-60, activeHeaderTeamOffsetX - 2),
              })
            }
            className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <div className="flex-1 min-w-0">
            <UmSlider
              label="Anjak X"
              valueText={activeHeaderTeamOffsetX > 0 ? `+${activeHeaderTeamOffsetX}px` : `${activeHeaderTeamOffsetX}px`}
              min={-60}
              max={60}
              step={1}
              value={activeHeaderTeamOffsetX}
              onChange={(e) =>
                handlePatchBoxStyle('header', { teamOffsetX: Number(e.target.value) })
              }
            />
          </div>
          <button
            type="button"
            aria-label="Anjak Header TEAM ke kanan"
            onClick={() =>
              handlePatchBoxStyle('header', {
                teamOffsetX: Math.min(60, activeHeaderTeamOffsetX + 2),
              })
            }
            className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Team Name Alignment (Kiri / Tengah / Kanan) + X Offset Slider */}
      <div className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white truncate">
              Susunan &amp; Posisi Nama Team
            </div>
            <div className="text-[10px] text-zinc-400 truncate">
              Kiri / Tengah / Kanan + laras halus kiri-kanan
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              handlePatchBoxStyle('table', { teamAlign: undefined, teamOffsetX: undefined })
            }
            title="Reset posisi Nama Team ke tengah (0px)"
            className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-[#D7FF00] tabular-nums shrink-0 cursor-pointer"
          >
            {activeRowTeamOffsetX > 0 ? `+${activeRowTeamOffsetX}px` : `${activeRowTeamOffsetX}px`}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0E0E12] border border-white/[0.07]">
          {[
            { val: 'left', label: 'Kiri', Icon: AlignLeft },
            { val: 'center', label: 'Tengah', Icon: AlignCenter },
            { val: 'right', label: 'Kanan', Icon: AlignRight },
          ].map(({ val, label, Icon: AlignIcon }) => {
            const active = activeRowTeamAlign === val;
            return (
              <button
                key={val}
                type="button"
                aria-pressed={active}
                onClick={() => handlePatchBoxStyle('table', { teamAlign: val })}
                className={`min-h-[30px] px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                  active
                    ? 'bg-[#D7FF00] text-zinc-950'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <AlignIcon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Anjak Nama Team ke kiri"
            onClick={() =>
              handlePatchBoxStyle('table', {
                teamOffsetX: Math.max(-60, activeRowTeamOffsetX - 2),
              })
            }
            className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <div className="flex-1 min-w-0">
            <UmSlider
              label="Anjak X"
              valueText={activeRowTeamOffsetX > 0 ? `+${activeRowTeamOffsetX}px` : `${activeRowTeamOffsetX}px`}
              min={-60}
              max={60}
              step={1}
              value={activeRowTeamOffsetX}
              onChange={(e) =>
                handlePatchBoxStyle('table', { teamOffsetX: Number(e.target.value) })
              }
            />
          </div>
          <button
            type="button"
            aria-label="Anjak Nama Team ke kanan"
            onClick={() =>
              handlePatchBoxStyle('table', {
                teamOffsetX: Math.min(60, activeRowTeamOffsetX + 2),
              })
            }
            className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {resultTextSizers.map((sz) => (
        <div
          key={sz.key}
          className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">{sz.label}</div>
              <div className="text-[10px] text-zinc-400 truncate">{sz.sub}</div>
            </div>
            <button
              type="button"
              onClick={() => sz.onChange(1)}
              title="Klik untuk reset ke 100%"
              className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-[#D7FF00] tabular-nums shrink-0 cursor-pointer"
            >
              {Math.round(sz.value * 100)}%
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`Kecilkan ${sz.label}`}
              onClick={() => sz.onChange(sz.value - 0.05)}
              className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <div className="flex-1 min-w-0">
              <UmSlider
                label={sz.label}
                valueText={`${Math.round(sz.value * 100)}%`}
                min={0.65}
                max={1.8}
                step={0.05}
                value={sz.value}
                onChange={(e) => sz.onChange(Number(e.target.value))}
              />
            </div>
            <button
              type="button"
              aria-label={`Besarkan ${sz.label}`}
              onClick={() => sz.onChange(sz.value + 0.05)}
              className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      ))}

      {/* Per-Team Individual Name Size Control */}
      {visiblePosterRows.length > 0 && activeTeamRow && (
        <div className="rounded-xl bg-[#16161B] border border-white/[0.06] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">
                Saiz Setiap Nama Team
                {customPerTeamCount > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#D7FF00]/15 text-[#D7FF00] font-mono text-[9px]">
                    {customPerTeamCount} diubah
                  </span>
                )}
              </div>
              <div className="text-[10px] text-zinc-400 truncate">
                Pilih mana-mana pasukan untuk laras saiz teksnya sendiri
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleSetPerTeamFontPx(activeTeamRow.id, 0)}
              title="Reset saiz nama team ini ke Auto"
              className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-mono font-bold text-[#D7FF00] tabular-nums shrink-0 cursor-pointer"
            >
              {activeTeamSavedPx >= 7.5 ? `${activeTeamSavedPx}px` : `Auto ${activeTeamAutoPx}px`}
            </button>
          </div>
          <select
            aria-label="Pilih team untuk laras saiz teks"
            value={activeTeamRow.id}
            onChange={(e) => setSelectedPerTeamRowId(e.target.value)}
            className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0E0E12] border border-white/[0.1] text-[11px] font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
          >
            {visiblePosterRows.map((r, idx) => {
              const savedPx = Number(teamFontOverrides[r.id]) || 0;
              const name = String(r.teamName || `SLOT ${r.slot || idx + 1}`).trim().toUpperCase();
              return (
                <option key={r.id} value={r.id} className="bg-zinc-950 text-white">
                  #{idx + 1} {name}
                  {savedPx >= 7.5 ? ` • ${savedPx}px` : ''}
                </option>
              );
            })}
          </select>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Kecilkan saiz nama team dipilih"
              onClick={() => handleSetPerTeamFontPx(activeTeamRow.id, activeTeamDisplayPx - 0.5)}
              className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <div className="flex-1 min-w-0">
              <UmSlider
                label="Nama Team"
                valueText={activeTeamSavedPx >= 7.5 ? `${activeTeamSavedPx}px` : `Auto ${activeTeamAutoPx}px`}
                min={8}
                max={26}
                step={0.5}
                value={activeTeamDisplayPx}
                onChange={(e) => handleSetPerTeamFontPx(activeTeamRow.id, Number(e.target.value))}
              />
            </div>
            <button
              type="button"
              aria-label="Besarkan saiz nama team dipilih"
              onClick={() => handleSetPerTeamFontPx(activeTeamRow.id, activeTeamDisplayPx + 0.5)}
              className="w-7 h-7 rounded-lg bg-[#1E1E25] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
    );
  };

  const activeBoxSpec =
    POSTER_BOX_SPECS.find((s) => s.key === selectedBoxKey) || POSTER_BOX_SPECS[0];
  const activeBoxOverride = posterStyle[activeBoxSpec.key] || {};
  const activeBoxDefaults = getSpecDefaults(activeBoxSpec, activeTemplateId);
  const activeBgType =
    activeBoxOverride.bgType || activeBoxDefaults.bgType || (activeBoxSpec.allowTransparent ? 'transparent' : 'solid');
  const activeGradDir = activeBoxOverride.gradientDir || activeBoxDefaults.gradientDir || '180deg';
  const activeColor1 = activeBoxOverride.color1 || activeBoxDefaults.color1 || '#111114';
  const activeColor2 = activeBoxOverride.color2 || activeBoxDefaults.color2 || '#1E1E26';
  const activeTextColor = activeBoxOverride.textColor || activeBoxDefaults.textColor || '#FFFFFF';
  const activeSubTextColor =
    activeBoxOverride.subTextColor || activeBoxDefaults.subTextColor || '#FFFFFF';
  const activeBorderColor =
    activeBoxOverride.borderColor || activeBoxDefaults.borderColor || '#D99B16';
  const activeRowBorder = activeBoxOverride.rowBorder || activeBoxDefaults.rowBorder || '#D08E0E';
  const activeBoxFont = activeBoxOverride.fontFamily || 'inherit';
  const hasCustomBoxOverrides = Object.keys(posterStyle).length > 0;

  const renderColorInputRow = (label, value, onChange) => (
    <div className="flex items-center justify-between gap-1.5 bg-[#16161B] border border-white/[0.06] rounded-xl px-2.5 py-2">
      <span className="text-[11px] font-semibold text-zinc-200 whitespace-nowrap">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[10px] font-mono uppercase text-zinc-400">{value}</span>
        <input
          type="color"
          aria-label={label}
          value={/^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '#111114'}
          onChange={(e) => onChange(e.target.value)}
          className="w-7 h-6 rounded-md bg-transparent border border-white/15 cursor-pointer p-0.5"
        />
      </div>
    </div>
  );

  const renderBoxInspectorSection = () => (
    <section className="um-card p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/30 text-[#D7FF00] flex items-center justify-center shrink-0">
            <Palette className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
              Rupa, Warna &amp; Font Kotak
            </h3>
            <p className="text-[10px] text-zinc-400 truncate">
              Pilih mana-mana kotak untuk ubah warna, gradient &amp; jenis font
            </p>
          </div>
        </div>
        {hasCustomBoxOverrides && (
          <button
            type="button"
            onClick={handleResetAllPosterStyles}
            title="Kembalikan semua kotak kepada tema asal template"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#19191E] hover:bg-rose-950/60 border border-white/[0.08] text-[10px] font-bold text-zinc-300 hover:text-rose-300 transition cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Semua</span>
          </button>
        )}
      </div>

      {/* Box Selector Pills (flat inside single card) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-1" role="tablist" aria-label="Pilih kotak poster">
        {POSTER_BOX_SPECS.map((spec) => {
          const isSel = selectedBoxKey === spec.key;
          const ov = posterStyle[spec.key] || {};
          const def = getSpecDefaults(spec, activeTemplateId);
          const previewBg = buildBoxBgStyle(
            ov.bgType ? ov : { bgType: def.bgType, color1: def.color1, color2: def.color2, gradientDir: def.gradientDir },
            'transparent'
          );
          const hasEdited = Object.keys(ov).length > 0;
          return (
            <button
              key={spec.key}
              type="button"
              role="tab"
              aria-selected={isSel}
              onClick={() => setSelectedBoxKey(spec.key)}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-left transition flex items-center gap-2 cursor-pointer ${
                isSel
                  ? 'bg-[#D7FF00]/14 text-white font-semibold'
                  : 'hover:bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full ring-1 ring-white/25 shrink-0"
                style={{
                  background: previewBg === 'transparent' ? '#19191E' : previewBg,
                }}
              />
              <div className="min-w-0 flex-1 flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold truncate">{spec.label}</span>
                {hasEdited && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D7FF00] shrink-0" title="Telah diubah" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Box Appearance Controls (Flat, role-separated: Warna → Teks/Font → Saiz) */}
      <div className="pt-3 border-t border-white/[0.06] space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-black text-white">{activeBoxSpec.label}</div>
            <div className="text-[10px] text-zinc-400">{activeBoxSpec.sub}</div>
          </div>
          {posterStyle[activeBoxSpec.key] && (
            <button
              type="button"
              onClick={() => handleResetBoxStyle(activeBoxSpec.key)}
              className="px-2 py-1 rounded-lg bg-[#1C1C22] hover:bg-white/10 text-[10px] font-bold text-zinc-300 hover:text-white transition cursor-pointer shrink-0"
            >
              Reset Kotak
            </button>
          )}
        </div>

        {/* Fill Type: Solid vs Gradient (vs Transparent where supported) */}
        <div className="space-y-2">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Jenis Warna Kotak
          </span>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0E0E12] border border-white/[0.07]">
            {[
              { id: 'solid', label: 'Solid Color' },
              { id: 'gradient', label: 'Gradient' },
              ...(activeBoxSpec.allowTransparent ? [{ id: 'transparent', label: 'Lutsinar' }] : []),
            ].map((modeOpt) => {
              const active = activeBgType === modeOpt.id;
              return (
                <button
                  key={modeOpt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSwitchBoxBgType(activeBoxSpec, modeOpt.id)}
                  className={`flex-1 min-h-[34px] rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#D7FF00] text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {modeOpt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Color Pickers for Fill */}
        {activeBgType !== 'transparent' && (
          <div className="space-y-2">
            <div className={`grid gap-2 ${activeBgType === 'gradient' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              {renderColorInputRow(
                activeBgType === 'gradient' ? 'Warna Mula (1)' : 'Warna Latar',
                activeColor1,
                (val) =>
                  handlePatchBoxStyle(activeBoxSpec.key, {
                    bgType: activeBgType,
                    color1: val,
                  })
              )}
              {activeBgType === 'gradient' &&
                renderColorInputRow('Warna Akhir (2)', activeColor2, (val) =>
                  handlePatchBoxStyle(activeBoxSpec.key, {
                    bgType: 'gradient',
                    gradientDir: activeGradDir,
                    color1: activeColor1,
                    color2: val,
                  })
                )}
            </div>
            {activeBgType === 'gradient' && (
              <div className="flex items-center gap-1.5">
                {GRADIENT_DIRS.map((dir) => (
                  <button
                    key={dir.id}
                    type="button"
                    aria-pressed={activeGradDir === dir.id}
                    onClick={() =>
                      handlePatchBoxStyle(activeBoxSpec.key, {
                        bgType: 'gradient',
                        gradientDir: dir.id,
                        color1: activeColor1,
                        color2: activeColor2,
                      })
                    }
                    className={`flex-1 min-h-[32px] rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                      activeGradDir === dir.id
                        ? 'bg-[#D7FF00]/15 border-[#D7FF00]/50 text-[#D7FF00]'
                        : 'bg-[#19191E] border-white/[0.06] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {dir.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Text & Border Color Pickers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {renderColorInputRow('Teks', activeTextColor, (val) =>
            handlePatchBoxStyle(activeBoxSpec.key, { textColor: val })
          )}
          {activeBoxSpec.hasSubText &&
            renderColorInputRow(activeBoxSpec.subTextLabel || 'Teks IGN', activeSubTextColor, (val) =>
              handlePatchBoxStyle(activeBoxSpec.key, { subTextColor: val })
            )}
          {activeBoxSpec.hasBorder &&
            renderColorInputRow('Bingkai', activeBorderColor, (val) =>
              handlePatchBoxStyle(activeBoxSpec.key, { borderColor: val })
            )}
          {activeBoxSpec.hasRowBorder &&
            renderColorInputRow('Garis Row', activeRowBorder, (val) =>
              handlePatchBoxStyle(activeBoxSpec.key, { rowBorder: val })
            )}
        </div>

        {/* Font Selector per Box + Apply All */}
        <div className="pt-2 border-t border-white/[0.06] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              <Type className="w-3 h-3 text-[#D7FF00]" />
              <span>Jenis Font Kotak Ini</span>
            </span>
            <button
              type="button"
              onClick={() => handleApplyFontToAllBoxes(activeBoxFont)}
              className="text-[10px] font-bold text-[#D7FF00] hover:underline cursor-pointer"
            >
              Guna Untuk Semua Kotak
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label={`Pilih font untuk ${activeBoxSpec.label}`}
              value={activeBoxFont}
              onChange={(e) => handlePatchBoxStyle(activeBoxSpec.key, { fontFamily: e.target.value })}
              className="flex-1 min-w-0 min-h-[38px] bg-[#0E0E12] border border-white/[0.10] rounded-xl px-2.5 text-xs font-semibold text-white focus:outline-none focus:border-[#D7FF00] cursor-pointer"
            >
              <option value="inherit" className="bg-zinc-950 text-zinc-200">
                Ikut Font Profile Semasa
              </option>
              {customFontUrl && (
                <option value="custom" className="bg-zinc-950 text-[#D7FF00]">
                  ★ Custom: {customFontName}
                </option>
              )}
              {OVERLAY_FONT_PRESETS.map((f) => (
                <option key={f.id} value={f.id} className="bg-zinc-950 text-white">
                  {f.label}
                </option>
              ))}
            </select>
            {onUpdatePosterCustomFont && (
              <>
                <input
                  ref={fontInputRef}
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                  hidden
                  onChange={handleSelectCustomPosterFont}
                />
                <button
                  type="button"
                  disabled={fontUploading}
                  onClick={() => fontInputRef.current?.click()}
                  title="Muat naik fail font sendiri (.ttf, .otf, .woff2)"
                  className="min-h-[38px] px-3 rounded-xl bg-[#D7FF00]/15 hover:bg-[#D7FF00]/25 border border-[#D7FF00]/35 text-[11px] font-bold text-[#D7FF00] inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{fontUploading ? 'Memuat…' : 'Upload'}</span>
                </button>
              </>
            )}
          </div>
        </div>
        {activeBoxSpec.key === 'header' && (
          <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Saiz &amp; Teks Header Jadual
            </span>
            <UmSlider
              label="Saiz Teks Header"
              valueText={`${activeHeaderFontPx}px`}
              min={7}
              max={18}
              step={0.5}
              value={activeHeaderFontPx}
              onChange={(e) =>
                handlePatchBoxStyle('header', { fontSizePx: Number(e.target.value) })
              }
            />
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { k: 'colRank', ph: 'RANK' },
                { k: 'colTeam', ph: 'TEAM' },
                { k: 'colElims', ph: 'ELIMS' },
                { k: 'colPlace', ph: 'PLACE PTS' },
                { k: 'colTotal', ph: 'TOTAL PTS' },
              ].map((col) => (
                <input
                  key={col.k}
                  type="text"
                  maxLength={18}
                  placeholder={col.ph}
                  aria-label={`Teks header ${col.ph}`}
                  value={posterStyle?.header?.[col.k] || ''}
                  onChange={(e) => handlePatchBoxStyle('header', { [col.k]: e.target.value })}
                  className="w-full px-1.5 py-1.5 rounded-lg bg-[#0E0E12] border border-white/[0.08] text-[10px] font-bold uppercase text-center text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00]"
                />
              ))}
            </div>
          </div>
        )}
        {activeBoxSpec.key === 'table' && (
          <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
            {renderResultTextSizingControls()}
          </div>
        )}
      </div>
    </section>
  );

  const activeMoveSpec =
    MOVABLE_POSTER_BLOCKS.find((b) => b.key === selectedMoveBlock) || MOVABLE_POSTER_BLOCKS[0];
  const activeMoveBlk = resolvedBlocks[activeMoveSpec.key];
  const hasAnyCustomLayout = Boolean(posterLayout.table || posterLayout.mvp);

  const renderLayoutInspectorSection = () => (
    <section className="um-card p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/30 text-[#D7FF00] flex items-center justify-center shrink-0">
            <Move className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
              Susun Posisi &amp; Saiz Kotak
            </h3>
            <p className="text-[10px] text-zinc-400 truncate">
              Seret terus di pratonton poster atau laras halus di bawah
            </p>
          </div>
        </div>
        {hasAnyCustomLayout && (
          <button
            type="button"
            onClick={handleResetAllPosterLayouts}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#19191E] hover:bg-rose-950/60 border border-white/[0.08] text-[10px] font-bold text-zinc-300 hover:text-rose-300 transition cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Asal</span>
          </button>
        )}
      </div>

      {/* Drag Mode Status Switch */}
      <button
        type="button"
        role="switch"
        aria-checked={moveMode}
        onClick={() => setMoveMode((v) => !v)}
        className={`w-full min-h-[40px] px-3 py-2 rounded-xl border flex items-center justify-between text-xs font-bold transition cursor-pointer ${
          moveMode
            ? 'bg-[#D7FF00]/12 border-[#D7FF00]/50 text-[#D7FF00]'
            : 'bg-[#16161B] border-white/[0.08] text-zinc-300 hover:border-white/20'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          {moveMode ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          <span>{moveMode ? 'Mod Seret Kotak: AKTIF' : 'Mod Seret Kotak: DIKUNCI'}</span>
        </span>
        <span className="text-[10px] font-mono uppercase opacity-80">
          {moveMode ? 'Klik untuk kunci' : 'Klik untuk gerak'}
        </span>
      </button>

      {/* Select Movable Block */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="tablist" aria-label="Pilih blok untuk digerakkan">
        {MOVABLE_POSTER_BLOCKS.map((blkSpec) => {
          const active = selectedMoveBlock === blkSpec.key;
          const blk = resolvedBlocks[blkSpec.key];
          return (
            <button
              key={blkSpec.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedMoveBlock(blkSpec.key)}
              className={`min-h-[46px] p-2.5 rounded-xl border text-left transition cursor-pointer ${
                active
                  ? 'bg-[#D7FF00]/12 border-[#D7FF00]/60 text-white'
                  : 'bg-[#16161B] border-white/[0.07] text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-black truncate">{blkSpec.label}</span>
                {blk.hasOverride && (
                  <span className="text-[9px] font-mono text-[#D7FF00] uppercase shrink-0">Diubah</span>
                )}
              </div>
              <div className="text-[10px] font-mono text-zinc-400 mt-0.5 tabular-nums">
                X:{blk.x} · Y:{blk.y} · {Math.round(blk.scale * 100)}%
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Block Controls */}
      <div className="rounded-2xl bg-[#141418] border border-white/[0.07] p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-black text-white">{activeMoveSpec.label}</div>
            <div className="text-[10px] text-zinc-400">{activeMoveSpec.sub}</div>
          </div>
          {activeMoveBlk.hasOverride && (
            <button
              type="button"
              onClick={() => handleResetBlockLayout(activeMoveSpec.key)}
              className="px-2 py-1 rounded-lg bg-[#1C1C22] hover:bg-white/10 text-[10px] font-bold text-zinc-300 hover:text-white transition cursor-pointer shrink-0"
            >
              Reset Blok
            </button>
          )}
        </div>

        {/* Scale Control */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-300">Saiz Keseluruhan Blok</span>
            <span className="font-mono font-bold text-[#D7FF00] tabular-nums">
              {Math.round(activeMoveBlk.scale * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`Kecilkan saiz ${activeMoveSpec.label}`}
              onClick={() =>
                handlePatchBlockLayout(activeMoveSpec.key, {
                  scale: clampBlockScale(activeMoveBlk.scale - 0.05),
                })
              }
              className="w-8 h-8 rounded-lg bg-[#19191E] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <div className="flex-1 min-w-0">
              <UmSlider
                label="Skala Blok"
                valueText={`${Math.round(activeMoveBlk.scale * 100)}%`}
                min={0.65}
                max={1.35}
                step={0.01}
                value={activeMoveBlk.scale}
                onChange={(e) =>
                  handlePatchBlockLayout(activeMoveSpec.key, {
                    scale: clampBlockScale(e.target.value),
                  })
                }
              />
            </div>
            <button
              type="button"
              aria-label={`Besarkan saiz ${activeMoveSpec.label}`}
              onClick={() =>
                handlePatchBlockLayout(activeMoveSpec.key, {
                  scale: clampBlockScale(activeMoveBlk.scale + 0.05),
                })
              }
              className="w-8 h-8 rounded-lg bg-[#19191E] hover:bg-white/10 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Fine X / Y Coordinates + Center X */}
        <div className="grid grid-cols-2 gap-2">
          {[
            { axis: 'x', label: 'Kiri–Kanan (X)', min: -200, max: 760, val: activeMoveBlk.x },
            { axis: 'y', label: 'Atas–Bawah (Y)', min: -80, max: 980, val: activeMoveBlk.y },
          ].map((ctl) => (
            <label
              key={ctl.axis}
              className="bg-[#16161B] border border-white/[0.06] rounded-xl px-2.5 py-2 space-y-1 block"
            >
              <span className="block text-[10px] font-bold text-zinc-400">{ctl.label}</span>
              <input
                type="number"
                min={ctl.min}
                max={ctl.max}
                aria-label={`${ctl.label} ${activeMoveSpec.label}`}
                value={ctl.val}
                onChange={(e) =>
                  handlePatchBlockLayout(activeMoveSpec.key, {
                    [ctl.axis]: clampBlockCoord(e.target.value, ctl.min, ctl.max, ctl.val),
                  })
                }
                className="w-full bg-[#0E0E12] border border-white/[0.08] rounded-lg px-2 py-1 text-xs font-mono font-bold text-white focus:outline-none focus:border-[#D7FF00]"
              />
            </label>
          ))}
        </div>

        <button
          type="button"
          onClick={() => handleCenterBlockX(activeMoveSpec.key)}
          className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#19191E] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <AlignCenter className="w-3.5 h-3.5 text-[#D7FF00]" />
          <span>Ratakan Tengah Kanvas (Center X)</span>
        </button>

        <div className="pt-2 border-t border-white/[0.06]">
          {renderResultTextSizingControls()}
        </div>
      </div>
    </section>
  );

  const renderMatchWwcdControl = (m, idx, wwcdTeam) => {
    const selectedId =
      Object.entries(m?.scores || {}).find(([, sc]) => Number(sc?.rank) === 1)?.[0] || '';
    if (onSelectMatchWwcd) {
      return (
        <select
          aria-label={`Pilih WWCD Match ${idx + 1}`}
          value={selectedId}
          onChange={(e) => onSelectMatchWwcd(idx, e.target.value)}
          className={`max-w-[155px] px-2 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer border focus:outline-none focus:ring-1 focus:ring-[#D7FF00] ${
            selectedId
              ? 'bg-[#D7FF00]/15 text-[#D7FF00] border-[#D7FF00]/35'
              : 'bg-[#19191E] text-zinc-400 border-white/[0.08]'
          }`}
        >
          <option value="" className="bg-zinc-950 text-zinc-400">
            Tiada WWCD
          </option>
          {rows
            .filter((r) => Boolean(String(r?.teamName || r?.teamTag || '').trim()))
            .map((r, rIdx) => (
              <option key={r.id || rIdx} value={r.id} className="bg-zinc-950 text-white">
                #{String(Number(r?.slot) || rIdx + 1).padStart(2, '0')} {String(r.teamName || r.teamTag).toUpperCase()}
              </option>
            ))}
        </select>
      );
    }
    return (
      <span
        className={`inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-bold uppercase truncate max-w-[132px] ${
          wwcdTeam
            ? 'bg-[#D7FF00]/15 text-[#D7FF00] border border-[#D7FF00]/30'
            : 'bg-[#19191E] text-zinc-500'
        }`}
        title={wwcdTeam ? `WWCD: ${wwcdTeam}` : 'Pilih WWCD di jadual atas'}
      >
        {wwcdTeam || 'Tiada WWCD'}
      </span>
    );
  };

  const renderMvpEditorSection = () => (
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
                    {renderMatchWwcdControl(m, idx, wwcdTeam)}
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
                        {renderMatchWwcdControl(m, idx, wwcdTeam)}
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
        {(() => {
          const overallList = computeOverallPlayerMvpList(safeMatches, rows);
          if (overallList.length === 0) return null;
          return (
            <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                Overall MVP Leaderboard ({safeMatches.length} Match)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {overallList.slice(0, 5).map((pl, idx) => (
                  <span
                    key={pl.key}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-mono inline-flex items-center gap-1.5 ${
                      idx === 0
                        ? 'bg-amber-400/15 border-amber-400/45 text-amber-200 font-black'
                        : 'bg-[#19191E] border-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <span>#{idx + 1} {pl.ign}</span>
                    {pl.teamName && <span className="text-[9px] text-zinc-400">({pl.teamName})</span>}
                    <span className="text-[#D7FF00] font-black">{pl.totalKills}K</span>
                  </span>
                ))}
              </div>
            </div>
          );
        })()}
      </section>
  );

  const renderPreviewSection = () => (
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

            {onUpdatePosterLayout && (
              <button
                type="button"
                role="switch"
                aria-checked={moveMode}
                onClick={() => setMoveMode((v) => !v)}
                title={
                  moveMode
                    ? 'Mod Seret Kotak aktif — klik untuk kunci posisi supaya tidak terseret'
                    : 'Aktifkan untuk seret & susun kedudukan kotak #1–20 dan MVP'
                }
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-black tracking-wide border transition cursor-pointer ${
                  moveMode
                    ? 'bg-[#D7FF00]/18 border-[#D7FF00]/55 text-[#D7FF00]'
                    : 'bg-[#19191E] border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/20'
                }`}
              >
                {moveMode ? <Move className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>Gerak Kotak: {moveMode ? 'ON' : 'OFF'}</span>
              </button>
            )}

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
                    background: theme.dateBg,
                    padding: theme.dateBg && theme.dateBg !== 'transparent' ? '4px 10px' : undefined,
                    borderRadius: theme.dateBg && theme.dateBg !== 'transparent' ? '6px' : undefined,
                    color: theme.dateColor,
                    fontFamily: theme.dateFontFamily,
                    fontSize: `${scalePx(18, fontScale, 14, 24)}px`,
                    textShadow: '0 2px 6px rgba(0,0,0,0.85)',
                  }}
                >
                  {displayDate}
                </div>
              )}

              {/* Exact 2-Column Standings Table (Movable Group 1: #1–20) */}
              <div
                className="absolute flex items-start justify-between"
                style={{
                  left: `${resolvedBlocks.table.x}px`,
                  top: `${resolvedBlocks.table.y}px`,
                  width: `${theme.tableWidth}px`,
                  height: `${theme.tableHeight}px`,
                  transform:
                    resolvedBlocks.table.scale !== 1
                      ? `scale(${resolvedBlocks.table.scale})`
                      : undefined,
                  transformOrigin: 'top left',
                }}
              >
                <PosterHalfTable
                  startRank={1}
                  rows={topLeftRows}
                  rowCount={rowsPerSide}
                  fontScale={fontScale}
                  teamFontScale={teamFontScale}
                  statsFontScale={statsFontScale}
                  theme={theme}
                  uniformTeamFontPx={uniformTeamFontPx}
                  reserveLogoCol={reserveLogoCol}
                  customLogoSizePx={customLogoSizePx}
                  headerFontPx={customHeaderFontPx}
                  headerLabels={posterStyle?.header}
                  teamFontOverrides={teamFontOverrides}
                  teamAlign={activeRowTeamAlign}
                  teamOffsetX={activeRowTeamOffsetX}
                />
                <PosterHalfTable
                  startRank={rowsPerSide + 1}
                  rows={topRightRows}
                  rowCount={rowsPerSide}
                  fontScale={fontScale}
                  teamFontScale={teamFontScale}
                  statsFontScale={statsFontScale}
                  theme={theme}
                  uniformTeamFontPx={uniformTeamFontPx}
                  reserveLogoCol={reserveLogoCol}
                  customLogoSizePx={customLogoSizePx}
                  headerFontPx={customHeaderFontPx}
                  headerLabels={posterStyle?.header}
                  teamFontOverrides={teamFontOverrides}
                  teamAlign={activeRowTeamAlign}
                  teamOffsetX={activeRowTeamOffsetX}
                />
              </div>

              {/* WWCD x Match MVP Dynamic Cards (Movable Group 2: MVP & WWCD) */}
              <div
                ref={mvpBlockRef}
                className="absolute grid select-none pointer-events-none"
                style={{
                  left: `${resolvedBlocks.mvp.x}px`,
                  width: `${theme.mvpWidth}px`,
                  top: `${resolvedBlocks.mvp.y}px`,
                  transform:
                    resolvedBlocks.mvp.scale !== 1 ? `scale(${resolvedBlocks.mvp.scale})` : undefined,
                  transformOrigin: 'top left',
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
                        background: theme.mvpBg,
                        fontFamily: theme.mvpBodyFontFamily,
                        lineHeight: 1,
                      }}
                    >
                      <div
                        className="flex items-center justify-center text-center px-1 font-black uppercase"
                        style={{
                          background: theme.mvpHeaderBg,
                          color: theme.mvpHeaderColor,
                          fontFamily: theme.mvpHeaderFontFamily,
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

            {/* Interactive Drag Overlay (kept outside artboardRef so PNG exports stay 100% clean) */}
            {moveMode && onUpdatePosterLayout && !downloading && (
              <div
                aria-label="Kawasan seret susunan kotak poster"
                className="absolute inset-0 pointer-events-none select-none z-20"
              >
                {dragState?.snapCenter && (
                  <div
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 left-1/2 -translate-x-px border-l border-dashed border-[#D7FF00]"
                  />
                )}
                {MOVABLE_POSTER_BLOCKS.map((blkSpec) => {
                  const blk = resolvedBlocks[blkSpec.key];
                  const isSel = selectedMoveBlock === blkSpec.key;
                  const isDrag = dragState?.key === blkSpec.key;
                  return (
                    <div
                      key={blkSpec.key}
                      role="button"
                      tabIndex={0}
                      aria-label={`Seret ${blkSpec.label}`}
                      onPointerDown={(ev) => handleStartBlockDrag(blkSpec.key, ev)}
                      onKeyDown={(ev) => {
                        const step = ev.shiftKey ? 10 : 2;
                        if (ev.key === 'ArrowLeft') {
                          ev.preventDefault();
                          handlePatchBlockLayout(blkSpec.key, { x: clampBlockCoord(blk.x - step, -200, 760, blk.x) });
                        } else if (ev.key === 'ArrowRight') {
                          ev.preventDefault();
                          handlePatchBlockLayout(blkSpec.key, { x: clampBlockCoord(blk.x + step, -200, 760, blk.x) });
                        } else if (ev.key === 'ArrowUp') {
                          ev.preventDefault();
                          handlePatchBlockLayout(blkSpec.key, { y: clampBlockCoord(blk.y - step, -80, 980, blk.y) });
                        } else if (ev.key === 'ArrowDown') {
                          ev.preventDefault();
                          handlePatchBlockLayout(blkSpec.key, { y: clampBlockCoord(blk.y + step, -80, 980, blk.y) });
                        }
                      }}
                      style={{
                        left: `${Math.round(blk.x * scale)}px`,
                        top: `${Math.round(blk.y * scale)}px`,
                        width: `${Math.max(40, Math.round(blk.baseWidth * blk.scale * scale))}px`,
                        height: `${Math.max(24, Math.round(blk.baseHeight * blk.scale * scale))}px`,
                        touchAction: 'none',
                      }}
                      className={`absolute pointer-events-auto rounded-md border-2 border-dashed transition-colors cursor-grab active:cursor-grabbing ${
                        isDrag
                          ? 'border-[#D7FF00] bg-[#D7FF00]/[0.08] shadow-[0_0_0_1px_rgba(215,255,0,0.4)]'
                          : isSel
                            ? 'border-[#D7FF00]/80 hover:border-[#D7FF00]'
                            : 'border-white/35 hover:border-[#D7FF00]/70'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-br-md text-[10px] font-mono font-bold shadow ${
                          isDrag || isSel
                            ? 'bg-[#D7FF00] text-zinc-950'
                            : 'bg-black/80 text-zinc-200 border-r border-b border-white/20'
                        }`}
                      >
                        <Move className="w-2.5 h-2.5" />
                        <span>{blkSpec.shortLabel}</span>
                        {isDrag && <span className="opacity-80">({blk.x},{blk.y})</span>}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
  );

  const saveModalNode = showSaveModal && exportedPoster && (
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
  );

  if (mvpOnly) {
    return <div className="pt-2">{renderMvpEditorSection()}</div>;
  }

  if (editorLayout) {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_440px] gap-4 items-start">
        <div className="min-w-0">{renderPreviewSection()}</div>
        <div className="space-y-3 xl:sticky xl:top-4">
          <div
            role="tablist"
            aria-label="Bahagian Poster Editor"
            className="grid grid-cols-3 p-1 rounded-2xl bg-[#111114] border border-white/[0.08] gap-1"
          >
            {[
              { id: 'appearance', label: 'Rupa Kotak', Icon: Palette },
              { id: 'layout', label: 'Posisi & Saiz', Icon: Move },
              { id: 'mvp', label: 'Match MVP', Icon: Crown },
            ].map((tab) => {
              const active = editorInspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setEditorInspectorTab(tab.id);
                    if (tab.id === 'layout') setMoveMode(true);
                  }}
                  className={`min-h-[40px] px-2.5 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-[#D7FF00] text-zinc-950 shadow-xs'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <tab.Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
          {editorInspectorTab === 'appearance' ? (
            renderBoxInspectorSection()
          ) : editorInspectorTab === 'layout' ? (
            renderLayoutInspectorSection()
          ) : (
            renderMvpEditorSection()
          )}
        </div>
        {saveModalNode}
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-2">
      {renderMvpEditorSection()}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setCompactStyleOpen((v) => !v)}
          aria-expanded={compactStyleOpen}
          className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-[#141418] hover:bg-[#19191F] border border-white/[0.08] flex items-center justify-between text-xs font-bold text-zinc-200 transition cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#D7FF00]" />
            <span>Edit Warna, Gradient &amp; Font Kotak Poster</span>
          </span>
          <span className="text-[11px] font-mono text-zinc-400">
            {compactStyleOpen ? 'Tutup ▲' : 'Buka ▼'}
          </span>
        </button>
        {compactStyleOpen && renderBoxInspectorSection()}
      </div>
      {renderPreviewSection()}
      {saveModalNode}
    </div>
  );
}
