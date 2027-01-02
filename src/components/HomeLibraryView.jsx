import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Settings,
  ChevronLeft,
  ChevronRight,
  Heart,
  ArrowDownCircle,
  Clock,
  LayoutGrid,
  Users,
  Trophy,
  Radio,
  Play,
  X,
  ExternalLink,
  Trash2,
  Upload,
  ArrowUp,
  ArrowDown,
  Plus,
  Moon,
  Sun,
  User,
  Bookmark,
  Edit3,
  ScanLine,
  Video,
} from 'lucide-react';
import { safeExternalUrl, safeMediaUrl } from '../utils/security';

const PLACEHOLDER_LOGO = 'images.unsplash.com/photo-1542751371';
const FAV_TEAMS_KEY = 'scrimhub_fav_teams_v1';
const SAVED_TOURS_KEY = 'scrimhub_saved_tours_v1';
const TOP_PICK_STORAGE_KEY = 'scrimhub_top_pick_v1';
const DOMINANT_COLOR_CACHE = new Map();

function readSavedTours() {
  try {
    const raw = window.localStorage.getItem(SAVED_TOURS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildAuraFromRgb([r, g, b]) {
  const shift = (vr, vg, vb) => [
    Math.max(0, Math.min(255, Math.round(vr))),
    Math.max(0, Math.min(255, Math.round(vg))),
    Math.max(0, Math.min(255, Math.round(vb))),
  ];
  const [br, bg, bb] = shift(r * 1.15, g * 1.15, b * 1.15);
  const [tr, tg, tb] = shift(r * 0.72 + 24, g * 0.85 + 22, b * 1.05 + 32);
  const [rr, rg, rb] = shift(b * 0.55 + 16, r * 0.4 + 28, g * 0.7 + 90);
  return {
    base: `rgb(${Math.round(r * 0.08)}, ${Math.round(g * 0.09)}, ${Math.round(b * 0.12)})`,
    aura: `radial-gradient(ellipse 92% 72% at 0% 96%, rgba(${br}, ${bg}, ${bb}, 0.92) 0%, rgba(${br}, ${bg}, ${bb}, 0.36) 38%, transparent 68%), radial-gradient(ellipse 78% 68% at 14% 4%, rgba(${tr}, ${tg}, ${tb}, 0.68) 0%, transparent 70%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(${rr}, ${rg}, ${rb}, 0.88) 0%, transparent 70%)`,
  };
}

function extractDominantRgb(url) {
  if (!url) return Promise.resolve(null);
  if (DOMINANT_COLOR_CACHE.has(url)) return Promise.resolve(DOMINANT_COLOR_CACHE.get(url));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let best = null;
        let bestScore = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 140) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (r + g + b) / 3;
          if (lum < 28 || lum > 238) continue;
          if (sat > 0.22) {
            const score = sat * (1 - Math.abs(lum - 135) / 150);
            if (score > bestScore) {
              bestScore = score;
              best = [r, g, b];
            }
            rSum += r * score;
            gSum += g * score;
            bSum += b * score;
            count += score;
          }
        }
        const picked =
          count > 0.8
            ? [rSum / count, gSum / count, bSum / count]
            : best && bestScore > 0.16
            ? best
            : null;
        DOMINANT_COLOR_CACHE.set(url, picked);
        resolve(picked);
      } catch {
        DOMINANT_COLOR_CACHE.set(url, null);
        resolve(null);
      }
    };
    img.onerror = () => {
      DOMINANT_COLOR_CACHE.set(url, null);
      resolve(null);
    };
    img.src = url;
  });
}

const COVER_TONES = [
  'from-[#1d4ed8] via-[#0f172a] to-[#38bdf8]',
  'from-[#059669] via-[#eab308] to-[#f97316]',
  'from-[#c084fc] via-[#7c3aed] to-[#3b0764]',
  'from-[#0f766e] via-[#042f2e] to-[#5eead4]',
  'from-[#db2777] via-[#4a044e] to-[#fb7185]',
  'from-[#334155] via-[#0f172a] to-[#fbbf24]',
];

const CATEGORY_HERO_STYLE = {
  'top-pick': { bg: 'bg-[#1c0e04] border-amber-400/20', label: 'text-amber-200/90' },
  'most-hosted': { bg: 'bg-[#041226] border-sky-400/20', label: 'text-sky-200/90' },
  livestream: { bg: 'bg-[#1f0606] border-rose-400/20', label: 'text-rose-200/90' },
};

const DEFAULT_TOP_PICK_CONFIG = {
  sssLogoUrl: '',
  order: ['sss'],
};

function readFavTeams() {
  try {
    const raw = window.localStorage.getItem(FAV_TEAMS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readTopPickConfig() {
  try {
    const raw = window.localStorage.getItem(TOP_PICK_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_TOP_PICK_CONFIG;
    return {
      sssLogoUrl: typeof parsed.sssLogoUrl === 'string' ? parsed.sssLogoUrl : '',
      order: Array.isArray(parsed.order) && parsed.order.length > 0 ? parsed.order : ['sss'],
    };
  } catch {
    return DEFAULT_TOP_PICK_CONFIG;
  }
}

function hasRealLogo(url) {
  const safe = safeMediaUrl(url);
  return Boolean(safe && !safe.includes(PLACEHOLDER_LOGO));
}

const LOGO_CARD_GRADIENTS = [
  {
    base: '#081118',
    aura:
      'radial-gradient(ellipse 92% 72% at 0% 96%, rgba(128, 242, 60, 0.92) 0%, rgba(46, 229, 157, 0.42) 34%, transparent 66%), radial-gradient(ellipse 78% 68% at 14% 4%, rgba(27, 179, 162, 0.72) 0%, rgba(18, 92, 118, 0.25) 45%, transparent 72%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(27, 56, 245, 0.9) 0%, rgba(14, 34, 128, 0.42) 40%, transparent 70%)',
  },
  {
    base: '#120a18',
    aura:
      'radial-gradient(ellipse 90% 70% at 0% 96%, rgba(255, 176, 32, 0.9) 0%, rgba(249, 115, 22, 0.42) 34%, transparent 66%), radial-gradient(ellipse 76% 66% at 16% 6%, rgba(255, 77, 109, 0.68) 0%, transparent 68%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(109, 40, 217, 0.9) 0%, rgba(59, 7, 100, 0.42) 42%, transparent 72%)',
  },
  {
    base: '#07101f',
    aura:
      'radial-gradient(ellipse 92% 72% at 0% 96%, rgba(34, 211, 238, 0.9) 0%, rgba(56, 189, 248, 0.42) 34%, transparent 66%), radial-gradient(ellipse 78% 68% at 18% 4%, rgba(14, 165, 233, 0.68) 0%, transparent 68%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(67, 56, 202, 0.92) 0%, rgba(30, 27, 75, 0.45) 42%, transparent 72%)',
  },
  {
    base: '#140814',
    aura:
      'radial-gradient(ellipse 92% 72% at 0% 96%, rgba(244, 63, 142, 0.9) 0%, rgba(251, 113, 133, 0.4) 34%, transparent 66%), radial-gradient(ellipse 78% 68% at 14% 4%, rgba(192, 132, 252, 0.64) 0%, transparent 68%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(8, 145, 178, 0.88) 0%, rgba(8, 51, 68, 0.42) 42%, transparent 72%)',
  },
  {
    base: '#09120e',
    aura:
      'radial-gradient(ellipse 92% 72% at 0% 96%, rgba(215, 255, 0, 0.9) 0%, rgba(74, 222, 128, 0.4) 34%, transparent 66%), radial-gradient(ellipse 78% 68% at 14% 4%, rgba(52, 211, 153, 0.62) 0%, transparent 68%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(14, 116, 144, 0.92) 0%, rgba(10, 42, 62, 0.44) 42%, transparent 72%)',
  },
  {
    base: '#120e0a',
    aura:
      'radial-gradient(ellipse 92% 72% at 0% 96%, rgba(251, 146, 60, 0.9) 0%, rgba(250, 204, 21, 0.38) 34%, transparent 66%), radial-gradient(ellipse 78% 68% at 14% 4%, rgba(244, 63, 94, 0.58) 0%, transparent 68%), radial-gradient(ellipse 88% 76% at 100% 94%, rgba(37, 99, 235, 0.92) 0%, rgba(23, 37, 84, 0.44) 42%, transparent 72%)',
  },
];

function logoCardGradient(seed = '') {
  let hash = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash + s.charCodeAt(i) * (i + 1)) % LOGO_CARD_GRADIENTS.length;
  }
  return LOGO_CARD_GRADIENTS[hash];
}

function isTournamentPosterPost(post) {
  return Boolean(post && post.type === 'tournament_poster');
}

function extractYouTubeVideoId(url = '') {
  const raw = String(url || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\.|^m\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['live', 'shorts', 'embed', 'v'].includes(p.toLowerCase()));
      if (markerIdx >= 0 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    const match = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|live\/|shorts\/|embed\/))([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  }
  return null;
}

function stubColorFromRgb(rgb) {
  if (!rgb) return '#18242b';
  const [r, g, b] = rgb;
  // Deep, muted cinema-ticket stub tone guaranteeing high white-text contrast
  const sr = Math.round(r * 0.34 + 16);
  const sg = Math.round(g * 0.34 + 18);
  const sb = Math.round(b * 0.36 + 22);
  return `rgb(${sr}, ${sg}, ${sb})`;
}

function parseTournamentMeta(post) {
  const raw = String(post?.caption || '').trim();
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          format: parsed.format || '',
          mode: parsed.mode || '',
          location: parsed.location || '',
          entry: parsed.entry || '',
          tencentApproved: Boolean(parsed.tencentApproved),
          regDates: parsed.regDates || '',
          tourDates: parsed.tourDates || post?.date || '',
          otherPrizes: parsed.otherPrizes || '',
          openTo: parsed.openTo || '',
          ageLimit: parsed.ageLimit || '',
          notes: parsed.notes || '',
        };
      }
    } catch {
      // fall through to legacy plain-text caption
    }
  }
  return {
    format: '',
    mode: '',
    location: '',
    entry: '',
    tencentApproved: false,
    regDates: '',
    tourDates: post?.date || '',
    otherPrizes: '',
    openTo: raw || '',
    ageLimit: '',
    notes: '',
  };
}

/**
 * Cinema-Ticket Tournament Poster Card with complete community tournament details
 */
function TournamentTicketCard({
  post,
  isSaved,
  canDelete,
  onOpen,
  onToggleSave,
  onDelete,
}) {
  const posterSrc = safeMediaUrl(post.media_url);
  const extUrl = safeExternalUrl(post.external_url);
  const meta = parseTournamentMeta(post);
  const [dominantRgb, setDominantRgb] = useState(() =>
    posterSrc && DOMINANT_COLOR_CACHE.has(posterSrc) ? DOMINANT_COLOR_CACHE.get(posterSrc) : null
  );

  useEffect(() => {
    if (!posterSrc) return undefined;
    let alive = true;
    extractDominantRgb(posterSrc).then((rgb) => {
      if (alive && rgb) setDominantRgb(rgb);
    });
    return () => {
      alive = false;
    };
  }, [posterSrc]);

  const stubBg = stubColorFromRgb(dominantRgb);
  const modePill = [meta.mode, meta.location].filter(Boolean).join(' · ');
  const detailRows = [
    { label: 'REGISTRATION', value: meta.regDates, essential: true },
    { label: 'TOURNAMENT', value: meta.tourDates, essential: true },
    { label: 'PRIZE POOL', value: post.team_tag, essential: true },
    { label: 'OTHER PRIZES', value: meta.otherPrizes, essential: false },
    { label: 'OPEN TO', value: meta.openTo, essential: false },
    { label: 'AGE LIMIT', value: meta.ageLimit, essential: false },
  ].filter((r) => Boolean(r.value));

  return (
    <article
      data-um-dark="1"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen?.();
        }
      }}
      className="relative rounded-[20px] overflow-hidden flex flex-col text-left cursor-pointer group active:scale-[0.99] transition shadow-[0_14px_30px_-12px_rgba(0,0,0,0.48)] [.um-light_&]:shadow-[0_12px_26px_-10px_rgba(0,0,0,0.22)] ring-1 ring-inset ring-white/10"
      style={{ backgroundColor: stubBg }}
    >
      {/* Top Portrait Poster (keeps full QR codes & art visible) */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#111216]">
        {posterSrc ? (
          <img
            src={posterSrc}
            alt={post.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        ) : (
          <span
            className={`absolute inset-0 bg-gradient-to-br ${coverTone(post.title || post.id)} flex items-center justify-center`}
          >
            <Trophy className="w-10 h-10 text-white/45" aria-hidden="true" />
          </span>
        )}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/55 to-transparent pointer-events-none"
        />
        <div className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 z-10">
          <TournamentStatusPill post={post} />
        </div>
        <div className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 z-10 flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            aria-label={isSaved ? 'Buang dari simpanan' : 'Simpan tournament'}
            onClick={onToggleSave}
            className={
              'w-6 h-6 sm:w-8 sm:h-8 rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition ' +
              (isSaved
                ? 'bg-[#D7FF00] text-[#09090b] border-[#D7FF00]/60'
                : 'bg-black/60 text-white border-white/15 hover:bg-black/80')
            }
          >
            <Bookmark className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>
          {canDelete ? (
            <button
              type="button"
              aria-label="Padam poster"
              onClick={onDelete}
              className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-black/60 text-rose-300 border border-white/15 backdrop-blur-md flex items-center justify-center cursor-pointer hover:bg-black/80 transition"
            >
              <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Perforated Ticket-Stub Notches */}
      <div className="relative h-0 pointer-events-none z-20" aria-hidden="true">
        <span
          className="absolute -left-2 -top-2 w-4 h-4 rounded-full"
          style={{ backgroundColor: 'var(--g-page, #ececee)' }}
        />
        <span
          className="absolute -right-2 -top-2 w-4 h-4 rounded-full"
          style={{ backgroundColor: 'var(--g-page, #ececee)' }}
        />
      </div>

      {/* Complete Tournament Details Stub (compact 2-col on mobile, full table on sm+) */}
      <div className="p-2.5 sm:p-4 flex-1 flex flex-col gap-2 sm:gap-3" style={{ backgroundColor: stubBg }}>
        {/* Title & Organizer */}
        <div className="space-y-0.5">
          <h3 className="um-home-on-black text-[12px] sm:text-[16px] font-extrabold uppercase tracking-tight leading-tight sm:leading-snug line-clamp-2">
            {post.title}
          </h3>
          <p className="text-[10px] sm:text-[12px] text-white/75 truncate">
            by <span className="text-white/90 font-medium">{post.tournament || post.author || 'PUBG MOBILE'}</span>
          </p>
        </div>

        {/* Tag Pills (Format, Mode/Location, Entry, Tencent Approved) */}
        {(meta.format || modePill || meta.entry || meta.tencentApproved) ? (
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            {meta.format ? (
              <span className="px-1.5 sm:px-2.5 py-0.5 rounded-full bg-white/[0.11] border border-white/10 text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-white/95">
                {meta.format}
              </span>
            ) : null}
            {modePill ? (
              <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-white/[0.11] border border-white/10 text-[10px] font-bold uppercase tracking-wide text-white/95">
                {modePill}
              </span>
            ) : null}
            {meta.entry ? (
              <span className="px-1.5 sm:px-2.5 py-0.5 rounded-full bg-white/[0.11] border border-white/10 text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-white/95">
                {meta.entry}
              </span>
            ) : null}
            {meta.tencentApproved ? (
              <span className="px-1.5 sm:px-2.5 py-0.5 rounded-full bg-[#D7FF00] text-[#09090b] text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wide">
                &#10003; TENCENT<span className="hidden sm:inline"> APPROVED</span>
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Structured Detail Rows */}
        {detailRows.length > 0 ? (
          <dl className="pt-2 sm:pt-2.5 border-t border-dashed border-white/18 space-y-1 sm:space-y-1.5 text-[10px] sm:text-[12px]">
            {detailRows.map((row) => (
              <div
                key={row.label}
                className={
                  (row.essential ? 'grid' : 'hidden sm:grid') +
                  ' grid-cols-1 sm:grid-cols-[104px_1fr] gap-0 sm:gap-2 items-baseline'
                }
              >
                <dt className="font-mono text-[8.5px] sm:text-[10px] uppercase tracking-[0.06em] text-white/55 shrink-0">
                  {row.label}
                </dt>
                <dd className="um-home-on-black font-semibold leading-snug break-words truncate sm:whitespace-normal">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {/* Bottom Action Buttons (Sign up / Daftar + Details) */}
        <div className="mt-auto pt-1.5 sm:pt-2 flex items-center gap-1.5 sm:gap-2">
          {extUrl ? (
            <a
              href={extUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex-1 sm:flex-initial min-h-[30px] sm:min-h-[36px] px-2 sm:px-4 rounded-lg sm:rounded-xl bg-[#D7FF00] hover:bg-[#e8ff66] text-[#09090b] text-[10px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-0.5 sm:gap-1 transition active:scale-95 whitespace-nowrap"
            >
              Daftar
              <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen?.();
            }}
            className="flex-1 sm:flex-initial min-h-[30px] sm:min-h-[36px] px-2 sm:px-4 rounded-lg sm:rounded-xl bg-white/[0.12] hover:bg-white/[0.20] border border-white/15 um-home-on-black text-[10px] sm:text-xs font-bold inline-flex items-center justify-center gap-0.5 sm:gap-1 cursor-pointer transition active:scale-95 whitespace-nowrap"
          >
            Details
            <ExternalLink className="hidden sm:inline w-3.5 h-3.5 opacity-80" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Apple App Store "Now Trending" Hero Card for Livestream Scrim Platform
 * Auto-pulls real YouTube Live HD thumbnail straight from the live URL.
 */
function LivestreamHeroCard({ item, canDelete, onDelete }) {
  const url = safeExternalUrl(item.external_url);
  const isTikTok =
    item.platform === 'tiktok' || String(url || '').toLowerCase().includes('tiktok.com');
  const videoId = !isTikTok ? extractYouTubeVideoId(url) : null;
  const [thumbQuality, setThumbQuality] = useState('maxresdefault'); // maxresdefault -> hqdefault -> none
  const thumbSrc =
    videoId && thumbQuality !== 'none'
      ? `https://i.ytimg.com/vi/${videoId}/${thumbQuality}.jpg`
      : '';

  const handleThumbError = () => {
    setThumbQuality((prev) => (prev === 'maxresdefault' ? 'hqdefault' : 'none'));
  };

  const handleThumbLoad = (e) => {
    // YouTube serves a 120x90 grey placeholder when maxresdefault does not exist
    if (thumbQuality === 'maxresdefault' && e.currentTarget.naturalWidth <= 120) {
      setThumbQuality('hqdefault');
    }
  };

  return (
    <article
      data-um-dark="1"
      className="relative rounded-[26px] overflow-hidden aspect-[4/4.2] min-h-[300px] sm:min-h-[330px] flex flex-col justify-end shadow-[0_18px_40px_-14px_rgba(0,0,0,0.5)] [.um-light_&]:shadow-[0_16px_32px_-12px_rgba(0,0,0,0.22)] ring-1 ring-inset ring-white/15 group"
      style={{ backgroundColor: isTikTok ? '#100c18' : '#141418' }}
    >
      {/* Full-bleed YouTube Live Thumbnail (or TikTok neon fallback) */}
      {thumbSrc ? (
        <img
          src={thumbSrc}
          alt={item.title}
          loading="lazy"
          decoding="async"
          onError={handleThumbError}
          onLoad={handleThumbLoad}
          className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-500"
        />
      ) : (
        <span
          aria-hidden="true"
          className={`absolute inset-0 bg-gradient-to-br ${
            isTikTok
              ? 'from-[#16272e] via-[#12101c] to-[#3a0d22]'
              : 'from-[#2a0a0e] via-[#16141a] to-[#0c0c10]'
          }`}
        />
      )}

      {/* Progressive Frosted Blur Melt (Apple App Store editorial signature) */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[62%] pointer-events-none"
        style={{
          backdropFilter: 'blur(24px) saturate(145%)',
          WebkitBackdropFilter: 'blur(24px) saturate(145%)',
          WebkitMaskImage:
            'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 45%, rgba(0,0,0,0) 100%)',
          maskImage:
            'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 45%, rgba(0,0,0,0) 100%)',
        }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, rgba(10,10,14,0.88) 0%, rgba(12,12,16,0.58) 38%, rgba(12,12,16,0.08) 70%, rgba(0,0,0,0.18) 100%)',
        }}
      />

      {/* Top-right Delete (owner/admin) */}
      {canDelete ? (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Padam livestream"
          className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 backdrop-blur-md text-rose-300 flex items-center justify-center cursor-pointer transition"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      ) : null}

      {/* Editorial Text Overlay */}
      <div className="relative z-10 px-4 sm:px-5 pb-3.5 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.12em] text-white/90">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
          LIVE NOW
        </div>
        <h3 className="um-home-on-black text-[19px] sm:text-[22px] font-extrabold leading-[1.16] tracking-tight line-clamp-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.4)]">
          {item.title}
        </h3>
        <p className="text-[12px] text-white/82 leading-snug line-clamp-2">
          Siaran langsung oleh <strong className="um-home-on-black font-semibold">{item.author || 'Host'}</strong>. Tekan Buka untuk tonton terus di {isTikTok ? 'TikTok Live' : 'YouTube Live'}.
        </p>
      </div>

      {/* Bottom Frosted App-Store Dock Strip */}
      <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-white/[0.14] backdrop-blur-xl border-t border-white/20">
        <div className="flex items-center gap-2.5 min-w-0">
          {isTikTok ? (
            <span className="w-10 h-10 rounded-xl bg-black border border-white/20 flex items-center justify-center text-xs font-black text-white shrink-0 shadow">
              TT
            </span>
          ) : (
            <span className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0 shadow">
              <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
                <rect x="2" y="5" width="20" height="14" rx="4.5" fill="#FF0033" />
                <path d="M10 9l5.5 3-5.5 3V9z" fill="#FFFFFF" />
              </svg>
            </span>
          )}
          <div className="min-w-0">
            <p className="um-home-on-black text-[13px] font-bold leading-tight truncate">
              {isTikTok ? 'TikTok' : 'YouTube'}
            </p>
            <p className="text-[11px] text-white/78 leading-tight truncate">
              Live Stream &middot; {item.author || 'Host'}
            </p>
          </div>
        </div>

        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 min-h-[34px] px-4 rounded-full bg-white/28 hover:bg-white/40 border border-white/30 backdrop-blur-md text-[12px] font-bold um-home-on-black inline-flex items-center justify-center transition active:scale-95"
          >
            Buka
          </a>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Compact 16:9 Live Now Card for Home SCRIM Tab
 * Auto-pulls YouTube HD thumbnail straight from the live link with fallback to hqdefault.
 */
function LiveNowCard({ item }) {
  const url = safeExternalUrl(item.external_url);
  const isTikTok =
    item.platform === 'tiktok' || String(url || '').toLowerCase().includes('tiktok.com');
  const videoId = !isTikTok ? extractYouTubeVideoId(url) : null;
  const [thumbQuality, setThumbQuality] = useState('maxresdefault');
  const thumbSrc =
    videoId && thumbQuality !== 'none'
      ? `https://i.ytimg.com/vi/${videoId}/${thumbQuality}.jpg`
      : '';

  const handleThumbError = () => {
    setThumbQuality((prev) => (prev === 'maxresdefault' ? 'hqdefault' : 'none'));
  };

  const handleThumbLoad = (e) => {
    if (thumbQuality === 'maxresdefault' && e.currentTarget.naturalWidth <= 120) {
      setThumbQuality('hqdefault');
    }
  };

  const Wrapper = url ? 'a' : 'div';
  const wrapperProps = url
    ? { href: url, target: '_blank', rel: 'noopener noreferrer' }
    : {};

  return (
    <Wrapper
      {...wrapperProps}
      className="w-[260px] sm:w-[300px] shrink-0 snap-start flex flex-col items-stretch justify-start text-left cursor-pointer group active:scale-[0.98] transition"
    >
      <div
        data-um-dark="1"
        className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#111216] border border-white/[0.12] [.um-light_&]:border-black/[0.12] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.48)] [.um-light_&]:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.22)]"
      >
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={item.title}
            loading="lazy"
            decoding="async"
            onError={handleThumbError}
            onLoad={handleThumbLoad}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <span
            aria-hidden="true"
            className={`absolute inset-0 bg-gradient-to-br flex items-center justify-center ${
              isTikTok
                ? 'from-[#16272e] via-[#12101c] to-[#3a0d22]'
                : 'from-[#2a0a0e] via-[#16141a] to-[#0c0c10]'
            }`}
          >
            <Radio className="w-8 h-8 text-white/45" aria-hidden="true" />
          </span>
        )}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none"
        />
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold uppercase tracking-wider shadow">
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
          LIVE
        </span>
        {url ? (
          <span className="absolute bottom-2.5 right-2.5 min-h-[28px] px-3 rounded-full bg-[#D7FF00] text-[#09090b] text-[11px] font-extrabold inline-flex items-center gap-1 shadow group-hover:bg-[#e8ff66] transition">
            Tonton
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div className="um-home-ink mt-2 text-[13px] sm:text-sm font-bold leading-tight truncate">
        {item.title}
      </div>
      <div className="um-home-ink-dim text-xs truncate mt-0.5">
        {item.author || 'Host'} &middot; {isTikTok ? 'TikTok Live' : 'YouTube Live'}
      </div>
    </Wrapper>
  );
}

function tournamentBadgeLabel(post) {
  const custom = String(post?.player_role || '').trim();
  if (custom) return custom.toUpperCase();
  const st = String(post?.rank || '').toUpperCase();
  if (st === 'LIVE') return 'LIVE NOW';
  if (st === 'DONE') return 'SELESAI';
  return 'OPENS SOON';
}

function TournamentStatusPill({ post }) {
  const st = String(post?.rank || 'UPCOMING').toUpperCase();
  const label = tournamentBadgeLabel(post);
  if (st === 'LIVE') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[8.5px] sm:text-[11px] font-extrabold tracking-wide uppercase bg-[#D7FF00] text-[#09090b] shadow-[0_4px_14px_rgba(0,0,0,0.4)] whitespace-nowrap">
        {label}
      </span>
    );
  }
  if (st === 'DONE') {
    return (
      <span className="inline-flex items-center px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[8.5px] sm:text-[11px] font-extrabold tracking-wide uppercase bg-black/72 text-white/90 border border-white/15 backdrop-blur-md shadow-[0_4px_12px_rgba(0,0,0,0.4)] whitespace-nowrap">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[8.5px] sm:text-[11px] font-extrabold tracking-wide uppercase bg-[#e0f2fe]/95 text-[#0f172a] shadow-[0_4px_12px_rgba(0,0,0,0.3)] whitespace-nowrap">
      {label}
    </span>
  );
}

function coverTone(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash + seed.charCodeAt(i) * (i + 1)) % COVER_TONES.length;
  }
  return COVER_TONES[hash];
}

function isLiveSession(scrim) {
  return Boolean(scrim && scrim.is_finished === false);
}

function isLivestreamPost(post) {
  if (!post) return false;
  const ext = safeExternalUrl(post.external_url);
  if (!ext) return false;
  const lower = ext.toLowerCase();
  const isYtOrTt = lower.includes('youtu') || lower.includes('tiktok.com');
  const tagged =
    post.type === 'livestream' ||
    String(post.rank || '').toUpperCase() === 'LIVE' ||
    (Array.isArray(post.tags) && post.tags.some((t) => String(t).toLowerCase().includes('livestream')));
  return isYtOrTt && tagged;
}

function detectStreamPlatform(url = '') {
  const lower = String(url).toLowerCase();
  if (lower.includes('tiktok.com')) return 'tiktok';
  if (lower.includes('youtu')) return 'youtube';
  return null;
}

function formatMonthKey(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return {
    key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    label: d.toLocaleString('en-US', { month: 'short' }),
    full: d.toLocaleString('en-US', { month: 'long' }),
    year: d.getFullYear(),
  };
}

function platformNameFromTitle(title = '') {
  const cleaned = String(title)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s*[-–:]\s*\d+\s*$/g, '')
    .replace(/\s+\d+\s*$/g, '')
    .replace(/\s+S\d+(\s+FINAL)?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || String(title).trim() || 'Scrim Platform';
}

function buildPlatforms(scrims = []) {
  const map = new Map();
  scrims.forEach((scrim) => {
    if ((scrim?.event_type || 'Scrim') === 'Tour') return;
    const name = platformNameFromTitle(scrim?.title);
    const key = name.toLowerCase();
    const current = map.get(key) || {
      id: key,
      name,
      hostName: scrim?.host_name || 'Organizer',
      avatar_url: '',
      scrims: [],
      liveCount: 0,
    };
    current.scrims.push(scrim);
    if (isLiveSession(scrim)) current.liveCount += 1;
    if (!current.avatar_url && hasRealLogo(scrim?.logo_url)) current.avatar_url = scrim.logo_url;
    map.set(key, current);
  });
  return Array.from(map.values()).sort((a, b) => b.scrims.length - a.scrims.length);
}

function StatusBadge({ live, label }) {
  if (live) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#D7FF00]/18 text-[#D7FF00] [.um-light_&]:bg-lime-700/15 [.um-light_&]:text-lime-800 border border-[#D7FF00]/30 [.um-light_&]:border-lime-700/25 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-[#D7FF00] [.um-light_&]:bg-lime-700 animate-pulse" aria-hidden="true" />
        {label || 'LIVE'}
      </span>
    );
  }
  return (
    <span className="um-home-surface um-home-ink-dim px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0">
      {label || 'DONE'}
    </span>
  );
}

/**
 * Vibrant inner-edge gradient logo card:
 * Renders a crisp team emblem over a calm dark core framed by a luminous multi-stop radial edge aura.
 */
function LogoEmblem({
  src,
  label,
  className = '',
  sizeClass = 'w-[76%] h-[76%]',
  showEdgeBlur = true,
  children = null,
}) {
  const [failed, setFailed] = useState(false);
  const safe = safeMediaUrl(src);
  const valid = Boolean(safe && !safe.includes(PLACEHOLDER_LOGO) && !failed);
  const [dominantRgb, setDominantRgb] = useState(() =>
    safe && DOMINANT_COLOR_CACHE.has(safe) ? DOMINANT_COLOR_CACHE.get(safe) : null
  );

  useEffect(() => {
    if (!showEdgeBlur || !valid || !safe) return undefined;
    let alive = true;
    extractDominantRgb(safe).then((rgb) => {
      if (alive && rgb) setDominantRgb(rgb);
    });
    return () => {
      alive = false;
    };
  }, [showEdgeBlur, valid, safe]);

  const palette = useMemo(
    () => (dominantRgb ? buildAuraFromRgb(dominantRgb) : logoCardGradient(label || safe || '')),
    [dominantRgb, label, safe]
  );

  const gradientLayers = showEdgeBlur ? (
    <>
      <span
        aria-hidden="true"
        className="absolute inset-0 z-0 pointer-events-none transition-opacity duration-300"
        style={{ background: palette.aura }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 z-[1] pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 44%, rgba(8, 12, 18, 0.90) 0%, rgba(8, 12, 18, 0.56) 54%, rgba(8, 12, 18, 0.08) 100%)',
        }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 z-[3] h-[44%] bg-gradient-to-t from-black/72 via-black/22 to-transparent pointer-events-none"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 z-[4] rounded-[inherit] ring-1 ring-inset ring-white/15 pointer-events-none"
      />
    </>
  ) : null;

  if (!valid) {
    return (
      <span
        className={`relative flex items-center justify-center overflow-hidden ${className}`}
        style={{ backgroundColor: showEdgeBlur ? palette.base : '#000000' }}
      >
        {gradientLayers || (
          <span
            className={`absolute inset-0 bg-gradient-to-br ${coverTone(label || '')} opacity-45 blur-xl scale-125 pointer-events-none`}
            aria-hidden="true"
          />
        )}
        <span className="um-home-on-black relative z-[2] text-sm font-black tracking-wide uppercase">
          {String(label || '?').slice(0, 3)}
        </span>
        {children}
      </span>
    );
  }
  return (
    <span
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      style={{ backgroundColor: showEdgeBlur ? palette.base : '#000000' }}
    >
      {gradientLayers}
      <img
        src={safe}
        alt={label || ''}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`relative z-[2] ${sizeClass} object-contain ${showEdgeBlur ? 'mix-blend-lighten' : ''} drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)] group-hover:scale-[1.05] transition-transform duration-300`}
      />
      {children}
    </span>
  );
}

function Shelf({ children }) {
  return (
    <div className="flex items-start gap-2.5 sm:gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-3.5 sm:scroll-px-0 pt-1 pb-6 -mb-5 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}

function SectionHeader({ title, meta, onMore }) {
  return (
    <button
      type="button"
      onClick={onMore}
      className="w-full flex items-center justify-between gap-3 cursor-pointer text-left group min-h-[44px]"
    >
      <div className="min-w-0">
        <h2 className="um-home-ink text-[16px] font-bold leading-tight tracking-tight truncate">{title}</h2>
        {meta ? <p className="um-home-ink-dim text-xs truncate tabular-nums mt-0.5">{meta}</p> : null}
      </div>
      <ChevronRight className="um-home-ink-dim w-4 h-4 group-hover:translate-x-0.5 transition shrink-0" aria-hidden="true" />
    </button>
  );
}

function QuickToolCard({ title, subtitle, seed, imageUrl, onClick }) {
  const src = safeMediaUrl(imageUrl);
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-[138px] sm:w-[168px] shrink-0 snap-start flex flex-col items-stretch justify-start text-left cursor-pointer group active:scale-[0.97] transition"
    >
      <span className="block relative aspect-square rounded-2xl overflow-hidden bg-black border border-white/[0.08] [.um-light_&]:border-black/[0.10] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.48)] [.um-light_&]:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.22)]">
        {src ? (
          <img src={src} alt="" className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform" />
        ) : (
          <span className={`absolute inset-0 bg-gradient-to-br ${coverTone(seed || title)}`} />
        )}
      </span>
      <span className="um-home-ink block mt-2 text-[13px] font-semibold truncate">{title}</span>
      <span className="um-home-ink-dim block text-xs line-clamp-1 leading-snug mt-0.5">{subtitle}</span>
    </button>
  );
}

export default function HomeLibraryView({
  scrims = [],
  teams = [],
  posts = [],
  currentUser = null,
  isMasterAdmin = false,
  onNavigate,
  onOpenTeam,
  onOpenScrim,
  onOpenProfile,
  onOpenAuth,
  onPostLivestream,
  onPostTournament,
  onDeleteLivestream,
  onUploadMedia,
  topPickConfig = null,
  onSaveTopPickConfig,
  umTheme = 'light',
  onToggleTheme,
}) {
  const [libraryTab, setLibraryTab] = useState('scrim');
  const [activeCategory, setActiveCategory] = useState(null); // 'top-pick' | 'most-hosted' | 'livestream' | 'liked' | null
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [tourFilter, setTourFilter] = useState('ALL');
  const [favTeamNames, setFavTeamNames] = useState(() => readFavTeams());
  const [savedTourIds, setSavedTourIds] = useState(() => readSavedTours());
  const headerNavRef = useRef(null);
  const [headerPill, setHeaderPill] = useState({ left: 0, width: 0, visible: false });
  const [localTopPickCfg, setLocalTopPickCfg] = useState(() => readTopPickConfig());
  const topPickCfg = topPickConfig || localTopPickCfg;

  const toggleSavedTour = (id, e) => {
    e?.stopPropagation();
    setSavedTourIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(SAVED_TOURS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useLayoutEffect(() => {
    const nav = headerNavRef.current;
    if (!nav || activeCategory) {
      setHeaderPill((p) => (p.visible ? { ...p, visible: false } : p));
      return undefined;
    }
    const syncPill = () => {
      const activeBtn = nav.querySelector(`[data-home-tab="${libraryTab}"]`);
      if (!activeBtn) return;
      setHeaderPill({ left: activeBtn.offsetLeft, width: activeBtn.offsetWidth, visible: true });
    };
    syncPill();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(syncPill);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [libraryTab, activeCategory]);

  // Livestream post form state (for signed-in users inside Livestream Scrim Platform)
  const [liveTitle, setLiveTitle] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [liveError, setLiveError] = useState('');
  const [liveSubmitting, setLiveSubmitting] = useState(false);
  const [addPickKey, setAddPickKey] = useState('');
  const [uploadingSssLogo, setUploadingSssLogo] = useState(false);
  const [sssUploadError, setSssUploadError] = useState('');
  const sssLogoInputRef = useRef(null);

  // Tournament poster board state
  const [tourFormOpen, setTourFormOpen] = useState(false);
  const [tourTitle, setTourTitle] = useState('');
  const [tourOrganizer, setTourOrganizer] = useState('');
  const [tourRegDates, setTourRegDates] = useState('');
  const [tourDateRange, setTourDateRange] = useState('');
  const [tourPrize, setTourPrize] = useState('');
  const [tourOtherPrizes, setTourOtherPrizes] = useState('');
  const [tourFormat, setTourFormat] = useState('SQUAD');
  const [tourMode, setTourMode] = useState('ONLINE');
  const [tourLocation, setTourLocation] = useState('');
  const [tourEntry, setTourEntry] = useState('FREE ENTRY');
  const [tourTencentApproved, setTourTencentApproved] = useState(false);
  const [tourOpenTo, setTourOpenTo] = useState('');
  const [tourAgeLimit, setTourAgeLimit] = useState('');
  const [tourStatus, setTourStatus] = useState('UPCOMING');
  const [tourBadge, setTourBadge] = useState('');
  const [tourLink, setTourLink] = useState('');
  const [tourDetails, setTourDetails] = useState('');
  const [tourPosterFile, setTourPosterFile] = useState(null);
  const [tourPosterPreview, setTourPosterPreview] = useState('');
  const [tourError, setTourError] = useState('');
  const [tourSubmitting, setTourSubmitting] = useState(false);
  const [activePoster, setActivePoster] = useState(null);
  const tourPosterInputRef = useRef(null);

  const persistTopPick = (next) => {
    setLocalTopPickCfg(next);
    try {
      window.localStorage.setItem(TOP_PICK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
    if (onSaveTopPickConfig) {
      return onSaveTopPickConfig(next);
    }
    return undefined;
  };

  const toggleFavTeam = (name, e) => {
    e.stopPropagation();
    setFavTeamNames((prev) => {
      const exists = prev.includes(name);
      const next = exists ? prev.filter((x) => x !== name) : [...prev, name];
      try {
        window.localStorage.setItem(FAV_TEAMS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const platforms = useMemo(() => buildPlatforms(scrims), [scrims]);

  // Curated SSS (Scrim Saja Saja) entry always available in Top Pick Platform
  const sssPlatform = useMemo(() => {
    const matched = platforms.find((p) => /\bsss\b|scrim\s*saja/i.test(p.name));
    return {
      id: 'sss',
      name: 'SSS (Scrim Saja Saja)',
      hostName: 'Master Curated',
      avatar_url: topPickCfg.sssLogoUrl || matched?.avatar_url || '',
      scrims: matched?.scrims || [],
      liveCount: matched?.liveCount || 0,
      isCurated: true,
    };
  }, [platforms, topPickCfg.sssLogoUrl]);

  const topPickRows = useMemo(() => {
    const byId = new Map(platforms.map((p) => [p.id, p]));
    byId.set('sss', sssPlatform);
    const ordered = [];
    const seen = new Set();
    (topPickCfg.order || ['sss']).forEach((id) => {
      if (seen.has(id)) return;
      const item = byId.get(id);
      if (item) {
        ordered.push(item);
        seen.add(id);
      }
    });
    if (!seen.has('sss')) ordered.unshift(sssPlatform);
    return ordered;
  }, [platforms, sssPlatform, topPickCfg.order]);

  const livestreams = useMemo(() => (posts || []).filter(isLivestreamPost), [posts]);

  const categories = useMemo(
    () => [
      {
        id: 'top-pick',
        cardLabel: 'Top Pick\nPlatform',
        title: 'Top Pick Platform',
        subtitle: `SSS (Scrim Saja Saja)${topPickRows.length > 1 ? ` + ${topPickRows.length - 1} pilihan` : ''}`,
        badge: 'heart',
        coverImage: '/covers/top-pick-platform.webp',
        coverLogo: topPickCfg.sssLogoUrl || '',
        rows: topPickRows,
      },
      {
        id: 'most-hosted',
        cardLabel: 'Most Hosted\nScrim',
        title: 'Most Hosted Scrim',
        subtitle: `${platforms.length} platform paling kerap hos`,
        badge: 'heart+download',
        coverImage: '/covers/most-hosted-scrim.webp',
        coverLogo: '',
        rows: platforms,
      },
      {
        id: 'livestream',
        cardLabel: 'Livestream\nPlatform',
        title: 'Livestream Scrim Platform',
        subtitle:
          livestreams.length > 0
            ? `${livestreams.length} siaran YouTube / TikTok`
            : 'Post link live YouTube / TikTok',
        badge: 'live',
        coverImage: '/covers/livestream-scrim.webp',
        coverLogo: '',
        rows: livestreams,
      },
    ],
    [platforms, topPickRows, topPickCfg.sssLogoUrl, livestreams]
  );

  const logoTeams = useMemo(() => (teams || []).filter((t) => hasRealLogo(t.logo_url)), [teams]);

  const query = searchQuery.trim().toLowerCase();

  const filteredCategories = useMemo(
    () =>
      !query
        ? categories
        : categories.filter(
            (c) =>
              c.title.toLowerCase().includes(query) ||
              c.subtitle.toLowerCase().includes(query) ||
              (c.id !== 'livestream' && c.rows.some((p) => String(p.name || '').toLowerCase().includes(query)))
          ),
    [categories, query]
  );

  const filteredTeams = useMemo(
    () =>
      logoTeams.filter(
        (t) =>
          !query ||
          String(t.name || '').toLowerCase().includes(query) ||
          String(t.tag || '').toLowerCase().includes(query)
      ),
    [logoTeams, query]
  );

  const favTeams = useMemo(
    () => logoTeams.filter((t) => favTeamNames.includes(t.name)),
    [logoTeams, favTeamNames]
  );

  const tournamentPosters = useMemo(
    () => (posts || []).filter(isTournamentPosterPost),
    [posts]
  );

  const filteredTournaments = useMemo(() => {
    const statusWeight = { LIVE: 0, UPCOMING: 1, DONE: 2 };
    return tournamentPosters
      .filter((p) => {
        const st = String(p?.rank || 'UPCOMING').toUpperCase();
        if (tourFilter === 'SAVED' && !savedTourIds.includes(p.id)) return false;
        if (tourFilter !== 'ALL' && tourFilter !== 'SAVED' && st !== tourFilter) return false;
        if (query) {
          const hay = `${p.title || ''} ${p.tournament || ''} ${p.team_tag || ''} ${p.caption || ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const wa = statusWeight[String(a?.rank || 'UPCOMING').toUpperCase()] ?? 1;
        const wb = statusWeight[String(b?.rank || 'UPCOMING').toUpperCase()] ?? 1;
        return wa - wb;
      });
  }, [tournamentPosters, tourFilter, savedTourIds, query]);

  const monthOptions = useMemo(() => {
    const seen = new Map();
    scrims.forEach((s) => {
      const m = formatMonthKey(s?.date);
      if (m && !seen.has(m.key)) seen.set(m.key, m);
    });
    return Array.from(seen.values())
      .sort((a, b) => b.key.localeCompare(a.key))
      .slice(0, 4);
  }, [scrims]);

  const hubScopedScrims = useMemo(() => {
    if (selectedMonth === 'ALL') return scrims;
    return scrims.filter((s) => formatMonthKey(s?.date)?.key === selectedMonth);
  }, [scrims, selectedMonth]);

  const top4Teams = useMemo(
    () =>
      [...(teams || [])]
        .sort(
          (a, b) =>
            (Number(b.totalPoints ?? b.scopedPoints) || 0) -
            (Number(a.totalPoints ?? a.scopedPoints) || 0)
        )
        .slice(0, 4),
    [teams]
  );

  const activeCategoryObj = categories.find((c) => c.id === activeCategory) || null;
  const activeLivestream = livestreams[0] || null; // Mini-bar ONLY shows when real livestream exists!

  const handleTabSwitch = (nextTab) => {
    setLibraryTab(nextTab);
    setActiveCategory(null);
  };

  const handleSubmitLivestream = async (e) => {
    e.preventDefault();
    setLiveError('');
    if (!currentUser) {
      onOpenAuth?.();
      return;
    }
    const detected = detectStreamPlatform(liveUrl);
    if (!liveTitle.trim()) {
      setLiveError('Masukkan tajuk scrim atau livestream.');
      return;
    }
    if (!safeExternalUrl(liveUrl) || !detected) {
      setLiveError('Masukkan pautan YouTube atau TikTok Live yang sah.');
      return;
    }
    if (!onPostLivestream) {
      setLiveError('Fungsi siaran belum bersedia.');
      return;
    }
    setLiveSubmitting(true);
    try {
      const res = await onPostLivestream({ title: liveTitle.trim(), url: liveUrl.trim(), platform: detected });
      if (res?.ok) {
        setLiveTitle('');
        setLiveUrl('');
      } else if (res?.error) {
        setLiveError(res.error);
      }
    } finally {
      setLiveSubmitting(false);
    }
  };

  const handleSssLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSssUploadError('');
    setUploadingSssLogo(true);
    try {
      if (!onUploadMedia) {
        setSssUploadError('Fungsi muat naik cloud belum bersedia.');
        return;
      }
      const uploadedUrl = await onUploadMedia(file);
      if (!uploadedUrl) {
        setSssUploadError('Gagal muat naik logo ke cloud.');
        return;
      }
      const res = await persistTopPick({ ...topPickCfg, sssLogoUrl: uploadedUrl });
      if (res && res.ok === false && res.error) {
        setSssUploadError(res.error);
      }
    } catch (err) {
      setSssUploadError(err?.message || 'Gagal muat naik logo ke cloud.');
    } finally {
      setUploadingSssLogo(false);
    }
  };

  const moveTopPick = (idx, dir) => {
    const nextOrder = topPickRows.map((p) => p.id);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= nextOrder.length) return;
    [nextOrder[idx], nextOrder[swapIdx]] = [nextOrder[swapIdx], nextOrder[idx]];
    persistTopPick({ ...topPickCfg, order: nextOrder });
  };

  const addPlatformToTopPick = () => {
    if (!addPickKey) return;
    const nextOrder = Array.from(new Set([...topPickRows.map((p) => p.id), addPickKey]));
    persistTopPick({ ...topPickCfg, order: nextOrder });
    setAddPickKey('');
  };

  const removeFromTopPick = (id) => {
    if (id === 'sss') return;
    persistTopPick({ ...topPickCfg, order: topPickRows.map((p) => p.id).filter((x) => x !== id) });
  };

  const resetTourForm = () => {
    setTourTitle('');
    setTourOrganizer('');
    setTourRegDates('');
    setTourDateRange('');
    setTourPrize('');
    setTourOtherPrizes('');
    setTourFormat('SQUAD');
    setTourMode('ONLINE');
    setTourLocation('');
    setTourEntry('FREE ENTRY');
    setTourTencentApproved(false);
    setTourOpenTo('');
    setTourAgeLimit('');
    setTourStatus('UPCOMING');
    setTourBadge('');
    setTourLink('');
    setTourDetails('');
    setTourPosterFile(null);
    if (tourPosterPreview) {
      URL.revokeObjectURL(tourPosterPreview);
      setTourPosterPreview('');
    }
    setTourError('');
  };

  const handleTourPosterChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setTourError('Pilih fail gambar poster (PNG, JPG atau WebP).');
      return;
    }
    setTourError('');
    setTourPosterFile(file);
    if (tourPosterPreview) URL.revokeObjectURL(tourPosterPreview);
    setTourPosterPreview(URL.createObjectURL(file));
  };

  const handleSubmitTournamentPoster = async (e) => {
    e.preventDefault();
    setTourError('');
    if (!currentUser) {
      onOpenAuth?.();
      return;
    }
    if (!tourTitle.trim()) {
      setTourError('Masukkan tajuk pertandingan.');
      return;
    }
    if (tourLink.trim() && !safeExternalUrl(tourLink.trim())) {
      setTourError('Pautan daftar / info mesti bermula dengan https://');
      return;
    }
    if (!onPostTournament) {
      setTourError('Fungsi kongsi poster belum bersedia.');
      return;
    }
    setTourSubmitting(true);
    try {
      let posterUrl = null;
      if (tourPosterFile && onUploadMedia) {
        posterUrl = await onUploadMedia(tourPosterFile);
      }
      const res = await onPostTournament({
        title: tourTitle.trim(),
        organizer: tourOrganizer.trim(),
        regDates: tourRegDates.trim(),
        tourDates: tourDateRange.trim(),
        dateRange: tourDateRange.trim(),
        prizePool: tourPrize.trim(),
        otherPrizes: tourOtherPrizes.trim(),
        format: tourFormat,
        mode: tourMode,
        location: tourLocation.trim(),
        entry: tourEntry.trim(),
        tencentApproved: tourTencentApproved,
        openTo: tourOpenTo.trim(),
        ageLimit: tourAgeLimit.trim(),
        status: tourStatus,
        badgeLabel: tourBadge.trim(),
        details: tourDetails.trim(),
        posterUrl,
        externalUrl: tourLink.trim(),
      });
      if (res?.ok) {
        resetTourForm();
        setTourFormOpen(false);
      } else if (res?.error) {
        setTourError(res.error);
      }
    } catch (err) {
      setTourError(err?.message || 'Gagal muat naik poster.');
    } finally {
      setTourSubmitting(false);
    }
  };

  const glowClass =
    libraryTab === 'hub' && !activeCategory
      ? 'um-home-hub-glow'
      : libraryTab === 'tournament' && !activeCategory
      ? 'um-home-tour-glow'
      : '';

  return (
    <div
      className={`um-home-ink w-full max-w-xl md:max-w-3xl lg:max-w-5xl mx-auto flex flex-col px-3.5 sm:px-5 pt-2.5 sm:pt-2 ${
        activeLivestream ? 'min-h-[calc(100vh-110px)] pb-[calc(108px+env(safe-area-inset-bottom))] md:pb-20' : 'pb-6 md:pb-10'
      } rounded-none sm:rounded-[28px] ${glowClass}`}
    >
      {/* Top Header: Search/Back | SCRIM · HUB · TOURNAMENT | Settings */}
      <header className="flex items-center justify-between gap-1.5 sm:gap-2 pb-3">
        <button
          type="button"
          onClick={() => {
            if (activeCategory) setActiveCategory(null);
            else setSearchOpen((v) => !v);
          }}
          aria-label={activeCategory ? 'Kembali' : 'Cari'}
          className="um-home-keycap w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer shrink-0"
        >
          {activeCategory ? (
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Search className="w-5 h-5" aria-hidden="true" />
          )}
        </button>

        <nav
          ref={headerNavRef}
          role="tablist"
          aria-label="Pilih pustaka utama"
          className="um-home-track relative p-1 rounded-full inline-flex items-center gap-0.5 max-w-full min-w-0"
        >
          <span
            aria-hidden="true"
            className="um-home-tab-active absolute top-1 bottom-1 left-0 rounded-full pointer-events-none"
            style={{
              width: `${headerPill.width}px`,
              transform: `translateX(${headerPill.left}px)`,
              opacity: headerPill.visible ? 1 : 0,
              transition:
                'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease',
            }}
          />
          {[
            { id: 'scrim', label: 'SCRIM' },
            { id: 'hub', label: 'HUB' },
            { id: 'tournament', label: 'TOURNAMENT' },
          ].map((tab) => {
            const active = libraryTab === tab.id && !activeCategory;
            return (
              <button
                key={tab.id}
                data-home-tab={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabSwitch(tab.id)}
                className={
                  'relative z-10 min-h-[34px] px-2.5 sm:px-4 rounded-full text-[11px] sm:text-xs font-bold tracking-wide whitespace-nowrap transition-colors flex items-center gap-1 sm:gap-1.5 cursor-pointer shrink-0 ' +
                  (active
                    ? headerPill.visible
                      ? 'text-[#09090b] [.um-light_&]:text-white'
                      : 'um-home-tab-active'
                    : 'um-home-tab-idle')
                }
              >
                {active ? <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" /> : null}
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-label="Tetapan"
            aria-expanded={settingsOpen}
            aria-haspopup="menu"
            className="um-home-keycap w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer shrink-0"
          >
            <Settings className="w-5 h-5" aria-hidden="true" />
          </button>

          {settingsOpen ? (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setSettingsOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                data-um-surface="popover"
                className="absolute right-0 top-full mt-2 z-50 w-52 rounded-2xl p-1.5 space-y-1 shadow-[0_18px_42px_-12px_rgba(0,0,0,0.45)] border border-white/15 [.um-light_&]:border-black/12 backdrop-blur-2xl"
                style={{ backgroundColor: umTheme === 'light' ? 'rgba(255,255,255,0.98)' : 'rgba(24,24,27,0.97)' }}
              >
                {onToggleTheme ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleTheme();
                      setSettingsOpen(false);
                    }}
                    className="um-home-ink w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold hover:bg-white/[0.08] [.um-light_&]:hover:bg-black/[0.06] transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      {umTheme === 'light' ? (
                        <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      {umTheme === 'light' ? 'Dark Mode' : 'Light Mode'}
                    </span>
                    <span className="um-home-ink-dim text-[10px] font-medium uppercase">
                      {umTheme === 'light' ? 'Light' : 'Dark'}
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    if (currentUser) onOpenProfile?.();
                    else onOpenAuth?.();
                  }}
                  className="um-home-ink w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold hover:bg-white/[0.08] [.um-light_&]:hover:bg-black/[0.06] transition cursor-pointer"
                >
                  <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{currentUser ? 'Profil & Akaun' : 'Log Masuk / Daftar'}</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </header>

      {/* Expandable Inline Search */}
      {searchOpen && !activeCategory ? (
        <div className="pb-4">
          <div className="um-home-surface flex items-center gap-2 px-3.5 h-11 rounded-2xl">
            <Search className="um-home-ink-dim w-4 h-4 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari team, platform scrim, atau tournament..."
              className="um-home-ink w-full bg-transparent text-sm placeholder:opacity-50 outline-none"
              autoFocus
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Padam carian"
                className="um-home-ink-dim w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Drill-Down: Liked Teams */}
      {activeCategory === 'liked' ? (
        <section className="space-y-4 pt-1">
          <div>
            <h1 className="um-home-ink text-2xl font-bold tracking-tight">Liked Teams</h1>
            <p className="um-home-ink-dim text-xs mt-0.5 tabular-nums">{favTeams.length} team ditanda kegemaran</p>
          </div>
          {favTeams.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3">
              {favTeams.map((team) => (
                <button
                  key={team.name}
                  type="button"
                  onClick={(e) => onOpenTeam?.(team.name, e.currentTarget)}
                  className="text-left cursor-pointer group active:scale-95 transition"
                >
                  <LogoEmblem
                    src={team.logo_url}
                    label={team.tag || team.name}
                    sizeClass="w-[74%] h-[74%] -translate-y-2"
                    className="w-full aspect-[4/5] rounded-2xl border border-white/[0.1] shadow-[0_10px_26px_rgba(0,0,0,0.55)]"
                  >
                    <span className="absolute inset-x-2 bottom-2.5 z-10 text-center">
                      <span className="um-home-on-black block text-xs font-bold truncate drop-shadow">
                        {team.tag || team.name}
                      </span>
                    </span>
                  </LogoEmblem>
                </button>
              ))}
            </div>
          ) : (
            <p className="um-home-ink-dim text-sm py-8 text-center">
              Belum ada team kegemaran. Tekan ikon hati pada mana-mana kad logo team.
            </p>
          )}
        </section>
      ) : null}

      {/* Drill-Down: Livestream Scrim Platform (YouTube / TikTok posting for signed-in users) */}
      {activeCategory === 'livestream' ? (
        <section className="space-y-4 pt-1">
          <div data-um-dark="1" className={`relative rounded-3xl p-5 border shadow-xl overflow-hidden ${CATEGORY_HERO_STYLE.livestream.bg}`}>
            <img
              src="/covers/livestream-scrim.webp"
              alt=""
              aria-hidden="true"
              className="absolute right-0 top-0 h-full w-auto max-w-[65%] object-cover object-center opacity-55 pointer-events-none select-none"
              style={{
                WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%)',
                maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%)',
              }}
            />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/45 text-[11px] font-bold text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" aria-hidden="true" />
                KHAS AKAUN SCRIMHUB
              </div>
              <h1 className="text-2xl font-bold text-white mt-2">Livestream Scrim Platform</h1>
              <p className="text-xs text-white/85 mt-1">
                Post siaran langsung scrim sendiri guna pautan YouTube Live atau TikTok Live.
              </p>
            </div>
          </div>

          {/* Post Form or Sign-In Gate */}
          {currentUser ? (
            <form onSubmit={handleSubmitLivestream} className="um-home-surface rounded-2xl p-3.5 space-y-2.5">
              <div className="um-home-ink text-xs font-semibold">Siarkan Livestream Baru</div>
              <input
                type="text"
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Tajuk scrim (cth: SSS Malam Minggu M1–M5)"
                className="um-home-track um-home-ink w-full h-11 px-3.5 rounded-xl text-sm placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
              />
              <input
                type="url"
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="Link YouTube Live atau TikTok Live"
                className="um-home-track um-home-ink w-full h-11 px-3.5 rounded-xl text-sm placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
              />
              {liveError ? <p className="text-xs text-rose-400">{liveError}</p> : null}
              <button
                type="submit"
                disabled={liveSubmitting}
                className="um-home-cta w-full h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.985] transition disabled:opacity-60"
              >
                <Radio className="w-4 h-4" aria-hidden="true" />
                {liveSubmitting ? 'Menyiarkan...' : 'Siarkan Live Sekarang'}
              </button>
            </form>
          ) : (
            <div className="um-home-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="um-home-ink text-sm font-semibold">Nak post livestream kau sendiri?</div>
                <div className="um-home-ink-dim text-xs mt-0.5">Log masuk akaun ScrimHub untuk letak link YouTube atau TikTok Live.</div>
              </div>
              <button
                type="button"
                onClick={() => onOpenAuth?.()}
                className="um-home-cta min-h-[44px] px-4 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
              >
                Log Masuk / Daftar
              </button>
            </div>
          )}

          {/* Active Livestream List — Apple App Store "Now Trending" Hero Cards */}
          <div>
            {livestreams.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {livestreams.map((item) => {
                  const canDelete = Boolean(
                    currentUser &&
                      (isMasterAdmin || item.created_by === currentUser.id || item.created_by === currentUser.email)
                  );
                  return (
                    <LivestreamHeroCard
                      key={item.id}
                      item={item}
                      canDelete={canDelete}
                      onDelete={() => onDeleteLivestream?.(item.id, item.created_by)}
                    />
                  );
                })}
              </div>
            ) : (
              <p className="um-home-ink-dim text-sm py-6 text-center">
                Belum ada livestream aktif. Jadilah yang pertama kongsi pautan live YouTube / TikTok.
              </p>
            )}
          </div>
        </section>
      ) : null}

      {/* Drill-Down: Top Pick / Most Hosted Platform Category */}
      {activeCategoryObj && activeCategoryObj.id !== 'livestream' ? (
        <section className="space-y-4 pt-1">
          <div data-um-dark="1" className={`relative rounded-3xl p-5 border shadow-xl overflow-hidden ${(CATEGORY_HERO_STYLE[activeCategoryObj.id] || CATEGORY_HERO_STYLE['top-pick']).bg}`}>
            {activeCategoryObj.coverImage ? (
              <img
                src={activeCategoryObj.coverImage}
                alt=""
                aria-hidden="true"
                className="absolute right-0 top-0 h-full w-auto max-w-[65%] object-cover object-center opacity-55 pointer-events-none select-none"
                style={{
                  WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%)',
                  maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%)',
                }}
              />
            ) : null}
            <div className="relative z-10">
              <p className={`text-xs font-semibold uppercase tracking-wider ${(CATEGORY_HERO_STYLE[activeCategoryObj.id] || CATEGORY_HERO_STYLE['top-pick']).label}`}>Scrim Platform</p>
              <h1 className="text-2xl font-bold text-white mt-1">{activeCategoryObj.title}</h1>
              <p className="text-xs text-white/85 mt-1">{activeCategoryObj.subtitle}</p>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={
                  'min-h-[38px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ' +
                  (cat.id === activeCategoryObj.id ? 'um-home-tab-active' : 'um-home-surface um-home-ink-mid')
                }
              >
                {cat.title.replace(' Platform', '')}
              </button>
            ))}
          </div>

          {/* Master Admin Curated Controls for Top Pick Platform */}
          {activeCategoryObj.id === 'top-pick' && isMasterAdmin ? (
            <div className="um-home-surface rounded-2xl p-3.5 space-y-3 border border-[#D7FF00]/25 [.um-light_&]:border-lime-700/25">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#D7FF00] [.um-light_&]:text-lime-800 truncate">Panel Master &middot; Top Pick &amp; Logo SSS</span>
                <input
                  ref={sssLogoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleSssLogoUpload}
                />
                <button
                  type="button"
                  onClick={() => sssLogoInputRef.current?.click()}
                  disabled={uploadingSssLogo}
                  className="um-home-cta min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {uploadingSssLogo ? 'Muat naik...' : 'Upload Logo SSS'}
                </button>
              </div>
              {sssUploadError ? (
                <p className="text-xs text-rose-400 font-medium">{sssUploadError}</p>
              ) : null}
              <div className="flex gap-2">
                <select
                  value={addPickKey}
                  onChange={(e) => setAddPickKey(e.target.value)}
                  className="um-home-track um-home-ink flex-1 h-10 px-3 rounded-xl text-xs outline-none min-w-0"
                >
                  <option value="">+ Tambah platform ke Top Pick...</option>
                  {platforms
                    .filter((p) => !topPickRows.some((r) => r.id === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#111] text-white [.um-light_&]:bg-white [.um-light_&]:text-zinc-900">
                        {p.name} ({p.scrims.length} sesi)
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={addPlatformToTopPick}
                  className="um-home-keycap h-10 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
            </div>
          ) : null}

          <div className="space-y-2.5">
            {activeCategoryObj.rows.map((platform, idx) => {
              const target = platform.scrims.find(isLiveSession) || platform.scrims[0];
              return (
                <div
                  key={platform.id}
                  className="um-home-surface w-full rounded-2xl p-3 flex items-center gap-3 transition"
                >
                  <button
                    type="button"
                    onClick={() => (target ? onOpenScrim?.(target) : onNavigate?.('hosts'))}
                    className="flex-1 min-w-0 flex items-center gap-3 cursor-pointer text-left"
                  >
                    <LogoEmblem
                      src={platform.avatar_url}
                      label={platform.id === 'sss' ? 'SSS' : platform.name}
                      className="w-12 h-12 rounded-xl border border-white/10 shrink-0"
                      sizeClass="w-[74%] h-[74%]"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="um-home-ink block text-sm font-semibold truncate">{platform.name}</span>
                      <span className="um-home-ink-dim block text-xs truncate tabular-nums">
                        {platform.hostName} &middot; {platform.scrims.length} sesi
                      </span>
                    </span>
                    <StatusBadge live={platform.liveCount > 0} label={platform.isCurated && !platform.scrims.length ? 'TOP PICK' : undefined} />
                  </button>

                  {activeCategoryObj.id === 'top-pick' && isMasterAdmin ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveTopPick(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Naikkan"
                        className="um-home-keycap w-8 h-8 rounded-lg disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTopPick(idx, 1)}
                        disabled={idx === activeCategoryObj.rows.length - 1}
                        aria-label="Turunkan"
                        className="um-home-keycap w-8 h-8 rounded-lg disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {platform.id !== 'sss' ? (
                        <button
                          type="button"
                          onClick={() => removeFromTopPick(platform.id)}
                          aria-label="Buang"
                          className="um-home-keycap w-8 h-8 rounded-lg text-rose-400 [.um-light_&]:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* TAB 1: SCRIM (Exact Image 2 Layout) */}
      {!activeCategory && libraryTab === 'scrim' ? (
        <div className="space-y-5 sm:space-y-6 pt-1">
          {/* Minimalist 2x3 Shortcut Grid */}
          <section className="grid grid-cols-3 gap-x-1 sm:gap-x-2 gap-y-0.5">
            {[
              { label: 'Liked', icon: Heart, onClick: () => setActiveCategory('liked') },
              { label: 'Saved', icon: ArrowDownCircle, onClick: () => onNavigate?.('history') },
              { label: 'History', icon: Clock, onClick: () => onNavigate?.('history') },
              { label: 'Platforms', icon: LayoutGrid, onClick: () => setActiveCategory('top-pick') },
              { label: 'Teams', icon: Users, onClick: () => onNavigate?.('teams') },
              { label: 'Tournaments', icon: Trophy, onClick: () => handleTabSwitch('tournament') },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="um-home-ink-mid min-h-[44px] px-1.5 sm:px-2 py-2 rounded-xl flex items-center gap-1.5 sm:gap-2 text-left text-[11px] sm:text-xs font-medium hover:bg-white/[0.06] [.um-light_&]:hover:bg-black/[0.04] active:scale-[0.97] transition cursor-pointer min-w-0"
                >
                  <Icon className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap truncate">{item.label}</span>
                </button>
              );
            })}
          </section>

          {/* Live Now (16:9 Live Thumbnail Shelf) */}
          <section className="space-y-2.5 sm:space-y-3">
            <SectionHeader
              title="Live Now"
              meta={
                livestreams.length > 0
                  ? `${livestreams.length} siaran sedang berlangsung`
                  : 'Kongsi pautan YouTube / TikTok Live'
              }
              onMore={() => setActiveCategory('livestream')}
            />
            {livestreams.length > 0 ? (
              <Shelf>
                {livestreams.map((item) => (
                  <LiveNowCard key={item.id} item={item} />
                ))}
              </Shelf>
            ) : (
              <div className="um-home-surface rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="um-home-icon-chip w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
                    <Radio className="w-4 h-4 text-rose-500 [.um-light_&]:text-rose-600" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="um-home-ink text-xs sm:text-[13px] font-semibold truncate">Tiada siaran live sekarang</p>
                    <p className="um-home-ink-dim text-[11px] truncate">Letak link YouTube / TikTok Live untuk muncul di sini.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCategory('livestream')}
                  className="um-home-cta min-h-[34px] px-3.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Post Live
                </button>
              </div>
            )}
          </section>

          {/* Scrim Platform (3 Categorized Cards matching Image 2 Playlists) */}
          <section className="space-y-2.5 sm:space-y-3">
            <SectionHeader
              title="Scrim Platform"
              meta={`${platforms.length} platform · 3 kategori`}
              onMore={() => setActiveCategory('top-pick')}
            />
            <Shelf>
              {filteredCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className="w-[138px] sm:w-[176px] shrink-0 snap-start flex flex-col items-stretch justify-start text-left cursor-pointer group active:scale-[0.97] transition"
                >
                  <div className="relative w-full aspect-square rounded-2xl border border-white/[0.12] [.um-light_&]:border-black/[0.10] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.48)] [.um-light_&]:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.22)] overflow-hidden bg-black">
                    <img
                      src={cat.coverImage}
                      alt={cat.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="um-home-ink mt-2 text-[13px] sm:text-sm font-semibold leading-tight line-clamp-2">{cat.title}</div>
                  <div className="um-home-ink-dim text-xs line-clamp-2 leading-snug mt-0.5">{cat.subtitle}</div>
                </button>
              ))}
            </Shelf>
          </section>

          {/* Teams (Anti-pixelation Logo-only Cards -> tap opens Team Performance Profile) */}
          <section className="space-y-2.5 sm:space-y-3">
            <SectionHeader
              title="Teams"
              meta={`${filteredTeams.length} team · Ketuk logo untuk prestasi`}
              onMore={() => onNavigate?.('teams')}
            />
            {filteredTeams.length > 0 ? (
              <Shelf>
                {filteredTeams.slice(0, 28).map((team) => {
                  const isFav = favTeamNames.includes(team.name);
                  return (
                    <button
                      key={team.name}
                      type="button"
                      onClick={(e) => onOpenTeam?.(team.name, e.currentTarget)}
                      className="w-[106px] sm:w-[126px] shrink-0 snap-start text-left cursor-pointer group active:scale-95 transition"
                    >
                      <LogoEmblem
                        src={team.logo_url}
                        label={team.tag || team.name}
                        className="w-full aspect-[4/5] rounded-2xl border border-white/[0.12] [.um-light_&]:border-black/[0.12] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.48)] [.um-light_&]:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.22)]"
                        sizeClass="w-[68%] h-[68%] -translate-y-3"
                      >
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={isFav ? `Buang ${team.name} dari kegemaran` : `Tambah ${team.name} ke kegemaran`}
                          onClick={(e) => toggleFavTeam(team.name, e)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') toggleFavTeam(team.name, e);
                          }}
                          className={
                            'absolute top-2 right-2 z-20 w-6 h-6 rounded-full flex items-center justify-center transition backdrop-blur-md ' +
                            (isFav ? 'bg-white text-black shadow' : 'bg-black/55 um-home-on-black border border-white/15')
                          }
                        >
                          <Heart className={`w-3 h-3 ${isFav ? 'fill-black' : ''}`} aria-hidden="true" />
                        </span>
                        <span className="absolute inset-x-2 bottom-2.5 z-10 text-center">
                          <span className="um-home-on-black block text-xs font-bold truncate drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
                            {team.tag || team.name}
                          </span>
                        </span>
                      </LogoEmblem>
                    </button>
                  );
                })}
              </Shelf>
            ) : (
              <p className="um-home-ink-dim text-xs py-4">Belum ada team dengan logo sepadan.</p>
            )}
          </section>
        </div>
      ) : null}

      {/* TAB 2: HUB — Stats (consistent BM copy, clear active month underline, clean Ultramock tool cards) */}
      {!activeCategory && libraryTab === 'hub' ? (
        <div className="space-y-6 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h1 className="um-home-ink text-3xl font-bold tracking-tight">Stats</h1>
            <span className="um-home-keycap px-3.5 py-1.5 rounded-full text-xs font-semibold tabular-nums">
              {monthOptions[0]?.year || new Date().getFullYear()}
            </span>
          </div>

          <div className="um-home-divider flex items-center gap-5 border-b text-sm font-semibold overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { key: 'ALL', label: 'Semua' },
              ...monthOptions.map((m) => ({ key: m.key, label: m.label })),
            ].map((m) => {
              const active = selectedMonth === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setSelectedMonth(m.key)}
                  className={`relative pb-2.5 whitespace-nowrap cursor-pointer transition ${
                    active ? 'um-home-ink' : 'um-home-ink-dim hover:opacity-80'
                  }`}
                >
                  {m.label}
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#D7FF00] [.um-light_&]:bg-[#18181b]"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <p className="um-home-ink-mid text-xl leading-snug font-medium">
            <strong className="um-home-ink font-bold tabular-nums">{hubScopedScrims.length} scrim</strong>{' '}
            direkod{' '}
            {selectedMonth === 'ALL'
              ? 'keseluruhan.'
              : `pada ${monthOptions.find((m) => m.key === selectedMonth)?.full || 'bulan ini'}.`}
          </p>

          {top4Teams.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader
                title="Top 4 Team"
                meta="Ikut jumlah mata keseluruhan · Sepanjang masa"
                onMore={() => onNavigate?.('teams')}
              />
              <Shelf>
                {top4Teams.map((team, idx) => (
                  <button
                    key={team.name}
                    type="button"
                    onClick={(e) => onOpenTeam?.(team.name, e.currentTarget)}
                    className="w-[158px] sm:w-[186px] h-[214px] sm:h-[228px] shrink-0 snap-start rounded-2xl text-left cursor-pointer group active:scale-[0.97] transition"
                  >
                    <LogoEmblem
                      src={team.logo_url}
                      label={team.tag || team.name}
                      className="w-full h-full rounded-2xl border border-white/[0.12] [.um-light_&]:border-black/[0.12] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.48)] [.um-light_&]:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.22)]"
                      sizeClass="w-[72%] h-[72%] -translate-y-2.5"
                    >
                      <span className="um-home-on-black absolute top-3 left-3.5 z-10 text-2xl font-bold tabular-nums leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
                        {idx + 1}
                      </span>
                      <span className="absolute inset-x-3 bottom-3.5 z-10 text-center block">
                        <span className="um-home-on-black block text-sm font-bold truncate drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
                          {team.name}
                        </span>
                        <span className="um-home-on-black-dim block text-xs tabular-nums mt-0.5 drop-shadow">
                          {Number(team.totalPoints) || 0} pts &middot; {Number(team.totalWWCD) || 0} WWCD
                        </span>
                      </span>
                    </LogoEmblem>
                  </button>
                ))}
              </Shelf>
            </section>
          ) : null}

          <section className="space-y-3">
            <SectionHeader
              title="Alatan Scrim Hub"
              meta="Akses pantas scorer, imbasan & rekod"
              onMore={() => onNavigate?.('admin')}
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {[
                { title: 'Quick Scorer', subtitle: 'Isi markah match', Icon: Edit3, tab: 'admin' },
                { title: 'Imbas Keputusan', subtitle: 'Scan SS1 hingga SS7', Icon: ScanLine, tab: 'scrim-data' },
                { title: 'Rekod Sesi', subtitle: `${scrims.length} sesi tersimpan`, Icon: Clock, tab: 'history' },
                { title: 'Content', subtitle: `${posts.length} siaran komuniti`, Icon: Video, tab: 'showcase' },
              ].map(({ title, subtitle, Icon, tab }) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => onNavigate?.(tab)}
                  className="um-home-surface rounded-2xl p-3.5 text-left flex flex-col gap-2.5 cursor-pointer active:scale-[0.97] transition min-w-0"
                >
                  <span className="um-home-icon-chip w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="um-home-ink block text-[13px] font-bold leading-tight truncate">{title}</span>
                    <span className="um-home-ink-dim block text-[11px] leading-snug mt-0.5 truncate">{subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          {scrims.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader
                title="Sesi Terkini"
                meta={`${hubScopedScrims.length} sesi direkod`}
                onMore={() => onNavigate?.('history')}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                {hubScopedScrims.slice(0, 8).map((s, idx) => (
                  <button
                    key={s.id || idx}
                    type="button"
                    onClick={() => onOpenScrim?.(s)}
                    className="w-full flex items-center gap-3 py-1.5 px-2 rounded-xl hover:bg-white/[0.05] [.um-light_&]:hover:bg-black/[0.04] transition cursor-pointer text-left"
                  >
                    <span className="um-home-ink-dim w-4 text-xs font-bold tabular-nums text-center shrink-0">
                      {idx + 1}
                    </span>
                    <LogoEmblem src={s.logo_url} label={s.title} className="w-10 h-10 rounded-lg border border-white/10 shrink-0" sizeClass="w-[74%] h-[74%]" />
                    <span className="flex-1 min-w-0">
                      <span className="um-home-ink block text-sm font-semibold truncate">{s.title}</span>
                      <span className="um-home-ink-dim block text-xs truncate">
                        {s.host_name || 'Scrim Hub'} &middot; {s.date || 'TBA'}
                      </span>
                    </span>
                    <StatusBadge live={isLiveSession(s)} />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {posts.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Content" meta={`${posts.length} siaran`} onMore={() => onNavigate?.('showcase')} />
              <Shelf>
                {posts.slice(0, 10).map((post) => (
                  <QuickToolCard
                    key={post.id}
                    title={post.title || 'Highlight'}
                    subtitle={post.author || 'Komuniti'}
                    imageUrl={post.media_type === 'video' ? '' : post.media_url}
                    seed={post.title || post.id}
                    onClick={() => onNavigate?.('showcase')}
                  />
                ))}
              </Shelf>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: TOURNAMENT — Community Poster & Info Board */}
      {!activeCategory && libraryTab === 'tournament' ? (
        <div className="space-y-4 sm:space-y-5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: 'Semua' },
              { id: 'LIVE', label: 'LIVE' },
              { id: 'UPCOMING', label: 'Akan Datang' },
              { id: 'DONE', label: 'Selesai' },
              ...(savedTourIds.length > 0 ? [{ id: 'SAVED', label: `Disimpan (${savedTourIds.length})` }] : []),
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTourFilter(f.id)}
                className={
                  'min-h-[38px] px-3.5 rounded-full text-xs font-bold cursor-pointer transition whitespace-nowrap ' +
                  (tourFilter === f.id ? 'um-home-tab-active' : 'um-home-surface um-home-ink-mid')
                }
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onOpenAuth?.();
                  return;
                }
                setTourFormOpen((v) => !v);
              }}
              className="um-home-cta ml-auto min-h-[38px] px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition active:scale-95"
            >
              {tourFormOpen ? <X className="w-3.5 h-3.5" aria-hidden="true" /> : <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              {tourFormOpen ? 'Tutup' : 'Kongsi Poster'}
            </button>
          </div>

          {tourFormOpen ? (
            <form onSubmit={handleSubmitTournamentPoster} className="um-home-surface rounded-2xl p-3.5 sm:p-4 space-y-3 overflow-hidden min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="um-home-ink text-sm font-bold">Kongsi Poster Pertandingan</h3>
                  <p className="um-home-ink-dim text-xs">Terbuka untuk komuniti kongsi poster &amp; maklumat kejohanan.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-4 items-start min-w-0">
                {/* Poster Upload + Accurate 16:10 Preview */}
                <div className="min-w-0">
                  <input
                    ref={tourPosterInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleTourPosterChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => tourPosterInputRef.current?.click()}
                    className="w-full max-w-[240px] mx-auto sm:mx-0 aspect-[3/4] rounded-2xl overflow-hidden bg-black/40 border border-dashed border-white/20 [.um-light_&]:border-black/20 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:border-[#D7FF00]/60 transition relative group"
                  >
                    {tourPosterPreview ? (
                      <>
                        <img src={tourPosterPreview} alt="Pratonton poster" className="w-full h-full object-cover" />
                        <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-xs font-bold um-home-on-black gap-1.5">
                          <Upload className="w-4 h-4" aria-hidden="true" /> Tukar Poster
                        </span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-5 h-5 um-home-ink-dim" aria-hidden="true" />
                        <span className="um-home-ink-mid text-xs font-semibold">Muat naik poster (3:4)</span>
                        <span className="um-home-ink-dim text-[11px]">PNG, JPG atau WebP · Maks 5MB</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Fields */}
                <div className="space-y-2.5 min-w-0">
                  <input
                    type="text"
                    value={tourTitle}
                    onChange={(e) => setTourTitle(e.target.value)}
                    placeholder="Tajuk pertandingan (cth. Piala Presiden AZH) *"
                    className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                  />
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 min-w-0">
                    <input
                      type="text"
                      value={tourOrganizer}
                      onChange={(e) => setTourOrganizer(e.target.value)}
                      placeholder="Penganjur (cth. KELAB AZH)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                    <input
                      type="text"
                      value={tourBadge}
                      onChange={(e) => setTourBadge(e.target.value)}
                      placeholder="Badge (OPENS 9 JAN)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                  </div>
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 min-w-0">
                    <input
                      type="text"
                      value={tourRegDates}
                      onChange={(e) => setTourRegDates(e.target.value)}
                      placeholder="Tarikh daftar (1 Dec – 1 Jan)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                    <input
                      type="text"
                      value={tourDateRange}
                      onChange={(e) => setTourDateRange(e.target.value)}
                      placeholder="Tarikh match (2 Jan – 24 Jan)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                  </div>
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 min-w-0">
                    <input
                      type="text"
                      value={tourPrize}
                      onChange={(e) => setTourPrize(e.target.value)}
                      placeholder="Prize Pool (RM 150,000)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                    <input
                      type="text"
                      value={tourOtherPrizes}
                      onChange={(e) => setTourOtherPrizes(e.target.value)}
                      placeholder="Hadiah lain (cth. TBD / Trofi)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                  </div>
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 min-w-0">
                    <select
                      value={tourFormat}
                      onChange={(e) => setTourFormat(e.target.value)}
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs outline-none"
                    >
                      <option value="SQUAD" className="bg-white text-zinc-900">SQUAD</option>
                      <option value="DUO" className="bg-white text-zinc-900">DUO</option>
                      <option value="SOLO" className="bg-white text-zinc-900">SOLO</option>
                    </select>
                    <select
                      value={tourMode}
                      onChange={(e) => setTourMode(e.target.value)}
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs outline-none"
                    >
                      <option value="ONLINE" className="bg-white text-zinc-900">ONLINE</option>
                      <option value="OFFLINE" className="bg-white text-zinc-900">OFFLINE</option>
                    </select>
                    <input
                      type="text"
                      value={tourEntry}
                      onChange={(e) => setTourEntry(e.target.value)}
                      placeholder="Yuran (FREE ENTRY)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                  </div>
                  {tourMode === 'OFFLINE' ? (
                    <input
                      type="text"
                      value={tourLocation}
                      onChange={(e) => setTourLocation(e.target.value)}
                      placeholder="Lokasi offline (cth. KUALA LUMPUR)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                  ) : null}
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 min-w-0">
                    <input
                      type="text"
                      value={tourOpenTo}
                      onChange={(e) => setTourOpenTo(e.target.value)}
                      placeholder="Open to (cth. ALL MALAYSIAN PLAYERS)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                    <input
                      type="text"
                      value={tourAgeLimit}
                      onChange={(e) => setTourAgeLimit(e.target.value)}
                      placeholder="Age limit (cth. 16 and above)"
                      className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {[
                      { id: 'UPCOMING', label: 'Akan Datang' },
                      { id: 'LIVE', label: 'LIVE NOW' },
                      { id: 'DONE', label: 'Selesai' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setTourStatus(s.id)}
                        className={
                          'flex-1 min-w-0 min-h-[34px] px-2 rounded-full text-[11px] font-bold cursor-pointer transition whitespace-nowrap ' +
                          (tourStatus === s.id ? 'um-home-tab-active' : 'um-home-track um-home-ink-mid')
                        }
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold um-home-ink-mid cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={tourTencentApproved}
                      onChange={(e) => setTourTencentApproved(e.target.checked)}
                      className="w-4 h-4 accent-[#D7FF00] rounded cursor-pointer"
                    />
                    <span>&#10003; Tencent Approved</span>
                  </label>
                </div>
              </div>

              <input
                type="url"
                value={tourLink}
                onChange={(e) => setTourLink(e.target.value)}
                placeholder="Pautan pendaftaran / WhatsApp / info (https://... pilihan)"
                className="um-home-track um-home-ink w-full min-w-0 h-10 px-3 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60"
              />
              <textarea
                rows={2}
                value={tourDetails}
                onChange={(e) => setTourDetails(e.target.value)}
                placeholder="Maklumat tambahan: slot, yuran, mod squad/solo, nombor hubungi..."
                className="um-home-track um-home-ink w-full min-w-0 px-3 py-2 rounded-xl text-xs placeholder:opacity-50 outline-none focus:ring-1 focus:ring-[#D7FF00]/60 resize-none"
              />

              {tourError ? <p className="text-xs text-rose-400 font-medium">{tourError}</p> : null}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetTourForm();
                    setTourFormOpen(false);
                  }}
                  className="um-home-surface um-home-ink-mid min-h-[38px] px-4 rounded-full text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={tourSubmitting}
                  className="um-home-cta min-h-[38px] px-5 rounded-full text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {tourSubmitting ? 'Menyiarkan...' : 'Siarkan Poster'}
                </button>
              </div>
            </form>
          ) : null}

          <section className="space-y-3">
            <SectionHeader
              title="Poster Pertandingan"
              meta={`${filteredTournaments.length} siaran komuniti`}
              onMore={() => {
                if (!currentUser) onOpenAuth?.();
                else setTourFormOpen(true);
              }}
            />

            {filteredTournaments.length > 0 ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 items-stretch">
                {filteredTournaments.map((post) => (
                  <TournamentTicketCard
                    key={post.id}
                    post={post}
                    isSaved={savedTourIds.includes(post.id)}
                    canDelete={Boolean(
                      currentUser && (isMasterAdmin || post.created_by === currentUser.id)
                    )}
                    onOpen={() => setActivePoster(post)}
                    onToggleSave={(e) => toggleSavedTour(post.id, e)}
                    onDelete={(e) => {
                      e.stopPropagation();
                      onDeleteLivestream?.(post.id, post.created_by);
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="um-home-surface rounded-2xl p-8 text-center space-y-3">
                <span className="um-home-icon-chip w-11 h-11 rounded-2xl flex items-center justify-center mx-auto">
                  <Trophy className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <p className="um-home-ink text-sm font-bold">Belum ada poster pertandingan</p>
                  <p className="um-home-ink-dim text-xs max-w-xs mx-auto">
                    Kongsi poster dan maklumat kejohanan supaya pemain &amp; team lain mudah jumpa dan daftar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) onOpenAuth?.();
                    else setTourFormOpen(true);
                  }}
                  className="um-home-cta min-h-[38px] px-4 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Kongsi Poster Pertama
                </button>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Poster Detail Modal */}
      {activePoster ? (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActivePoster(null)}
          role="dialog"
          aria-modal="true"
          aria-label={activePoster.title}
        >
          <div
            className="um-home-surface w-full max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div data-um-dark="1" className="relative bg-black shrink-0">
              {safeMediaUrl(activePoster.media_url) ? (
                <img
                  src={safeMediaUrl(activePoster.media_url)}
                  alt={activePoster.title}
                  className="w-full max-h-[48vh] object-contain bg-black"
                />
              ) : (
                <div className={`w-full aspect-[16/10] bg-gradient-to-br ${coverTone(activePoster.title || activePoster.id)} flex items-center justify-center`}>
                  <Trophy className="w-12 h-12 text-white/50" aria-hidden="true" />
                </div>
              )}
              <div className="absolute top-3 left-3">
                <TournamentStatusPill post={activePoster} />
              </div>
              <button
                type="button"
                onClick={() => setActivePoster(null)}
                aria-label="Tutup"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/70 text-white border border-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">
              {(() => {
                const m = parseTournamentMeta(activePoster);
                const modePill = [m.mode, m.location].filter(Boolean).join(' · ');
                const rows = [
                  { label: 'REGISTRATION', value: m.regDates },
                  { label: 'TOURNAMENT', value: m.tourDates },
                  { label: 'PRIZE POOL', value: activePoster.team_tag },
                  { label: 'OTHER PRIZES', value: m.otherPrizes },
                  { label: 'OPEN TO', value: m.openTo },
                  { label: 'AGE LIMIT', value: m.ageLimit },
                ].filter((r) => Boolean(r.value));
                return (
                  <>
                    <div className="space-y-1">
                      <h2 className="um-home-ink text-lg font-extrabold uppercase leading-tight">
                        {activePoster.title}
                      </h2>
                      <p className="um-home-ink-mid text-xs font-medium">
                        by {activePoster.tournament || activePoster.author || 'PUBG MOBILE'}
                      </p>
                    </div>

                    {(m.format || modePill || m.entry || m.tencentApproved) ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.format ? (
                          <span className="um-home-keycap px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide">
                            {m.format}
                          </span>
                        ) : null}
                        {modePill ? (
                          <span className="um-home-keycap px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide">
                            {modePill}
                          </span>
                        ) : null}
                        {m.entry ? (
                          <span className="um-home-keycap px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide">
                            {m.entry}
                          </span>
                        ) : null}
                        {m.tencentApproved ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#D7FF00] text-[#09090b] text-[10px] font-extrabold uppercase tracking-wide">
                            &#10003; TENCENT APPROVED
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {rows.length > 0 ? (
                      <dl className="pt-2.5 border-t um-home-divider space-y-1.5 text-xs">
                        {rows.map((row) => (
                          <div key={row.label} className="grid grid-cols-[108px_1fr] gap-2 items-baseline">
                            <dt className="um-home-ink-dim font-mono text-[10px] uppercase tracking-[0.06em]">
                              {row.label}
                            </dt>
                            <dd className="um-home-ink font-semibold leading-snug break-words">
                              {row.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}

                    {m.notes ? (
                      <p className="um-home-ink-mid text-sm leading-relaxed whitespace-pre-line pt-1">
                        {m.notes}
                      </p>
                    ) : null}
                  </>
                );
              })()}

              <p className="um-home-ink-dim text-xs pt-1 border-t um-home-divider">
                Dikongsi oleh <strong className="um-home-ink-mid font-semibold">{activePoster.author || 'Komuniti'}</strong>
              </p>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={(e) => toggleSavedTour(activePoster.id, e)}
                  className={
                    'min-h-[42px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition ' +
                    (savedTourIds.includes(activePoster.id) ? 'um-home-tab-active' : 'um-home-surface um-home-ink-mid')
                  }
                >
                  <Bookmark className={`w-3.5 h-3.5 ${savedTourIds.includes(activePoster.id) ? 'fill-current' : ''}`} aria-hidden="true" />
                  {savedTourIds.includes(activePoster.id) ? 'Disimpan' : 'Simpan'}
                </button>
                {safeExternalUrl(activePoster.external_url) ? (
                  <a
                    href={safeExternalUrl(activePoster.external_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="um-home-cta flex-1 min-h-[42px] px-4 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    Buka Pautan / Daftar
                  </a>
                ) : null}
                {currentUser && (isMasterAdmin || activePoster.created_by === currentUser.id) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = activePoster.id;
                      const owner = activePoster.created_by;
                      setActivePoster(null);
                      onDeleteLivestream?.(id, owner);
                    }}
                    className="um-home-surface min-h-[42px] px-4 rounded-full text-xs font-bold text-rose-400 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Padam
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating Mini-Bar — ONLY appears when a real YouTube/TikTok Livestream Scrim is active */}
      {activeLivestream ? (
        <div className="sticky bottom-[96px] md:bottom-4 z-30 mt-auto pt-5">
          <button
            type="button"
            onClick={() => setActiveCategory('livestream')}
            className="um-home-minibar w-full md:max-w-[440px] mx-auto flex items-center gap-3 px-3 py-2 rounded-[22px] active:scale-[0.985] transition cursor-pointer"
          >
            <span
              className={`w-11 h-11 rounded-xl shrink-0 relative flex items-center justify-center text-xs font-black text-white ${
                activeLivestream.platform === 'tiktok'
                  ? 'bg-gradient-to-br from-[#25f4ee] via-[#111] to-[#fe2c55]'
                  : 'bg-gradient-to-br from-rose-600 to-red-800'
              }`}
            >
              {activeLivestream.platform === 'tiktok' ? 'TT' : 'YT'}
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#D7FF00] ring-2 ring-[#18181b] animate-pulse" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="um-home-ink block text-[13px] font-semibold truncate">{activeLivestream.title}</span>
              <span className="um-home-ink-dim block text-xs truncate">
                {activeLivestream.author || 'Host'} &middot; {activeLivestream.platform === 'tiktok' ? 'TikTok Live' : 'YouTube Live'}
              </span>
            </span>
            <span className="w-8 h-8 rounded-full flex items-center justify-center text-[#D7FF00] [.um-light_&]:text-lime-700 shrink-0">
              <Radio className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="um-home-cta w-9 h-9 rounded-full flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
