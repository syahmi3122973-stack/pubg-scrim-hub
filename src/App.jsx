import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import { 
  Trophy, 
  Swords, 
  Search, 
  Plus, 
  Minus, 
  CheckCircle, 
  Users, 
  Copy, 
  Play, 
  Pause,
  Save, 
  RefreshCw, 
  Check, 
  Sparkles, 
  Download, 
  Filter, 
  LogIn,
  LogOut, 
  User, 
  ArrowRight, 
  Lock, 
  Mail, 
  MessageCircle, 
  Share2, 
  ExternalLink, 
  Upload, 
  X, 
  Eye, 
  EyeOff,
  Trash2, 
  Edit3, 
  LockKeyhole, 
  Unlock, 
  Award, 
  BarChart2, 
  Info, 
  Bug, 
  Crosshair, 
  Share, 
  Medal, 
  Globe, 
  Link as LinkIcon, 
  Video, 
  HelpCircle, 
  Cloud,  
  ShieldCheck, 
  Menu, 
  Database, 
  Clock,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Home,
  Crown,
  Camera,
  Crop,
  MoreVertical,
  GitMerge,
  Layers,
  Image as ImageIcon,
  Moon,
  Sun
} from 'lucide-react';
import { supabase } from './supabaseClient';
import ScrimDualLineChart, { buildScrimTrendSeries, computeSmoothBezierSegments, buildSvgLinePath } from './components/ScrimDualLineChart';
import AuroraPetalCanvas from './components/AuroraPetalCanvas';
const ScrimDataHubView = React.lazy(() => import('./components/ScrimDataHubView'));
const OcrCaptchaModal = React.lazy(() => import('./components/OcrCaptchaModal'));
const TeamLogoCropper = React.lazy(() => import('./components/TeamLogoCropper'));
const PortalTournamentView = React.lazy(() => import('./components/PortalTournamentView'));
const OverlayMotionStudioView = React.lazy(() => import('./components/overlay/OverlayMotionStudioView'));
const OverlayStationLanding = React.lazy(() => import('./components/overlay/OverlayStationLanding'));
const RoiCalibratorPage = React.lazy(() => import('./broadcast/components/RoiCalibratorPage'));
const AdbScrollCalibratorPanel = React.lazy(() => import('./broadcast/components/AdbScrollCalibratorPanel'));
const DatasetLabelerTab = React.lazy(() => import('./broadcast/components/DatasetLabelerTab'));
const MatchRosterAndEngineTab = React.lazy(() => import('./broadcast/components/MatchRosterAndEngineTab'));
const ObsOverlayCanvas = React.lazy(() => import('./broadcast/components/ObsOverlayCanvas'));
const ProducerDeckPage = React.lazy(() => import('./broadcast/components/ProducerDeckPage'));
const AiVisionModelManagerTab = React.lazy(() => import('./broadcast/components/AiVisionModelManagerTab'));
const DiagnosticsPanel = React.lazy(() => import('./broadcast/components/DiagnosticsPanel'));
import { BackButtonHandler } from './hooks/useMobileBackButton';
import {
  safeExternalUrl,
  safeMediaUrl,
  buildSafeContactUrl,
  sanitizeTextInput,
  generateSecureToken,
  validateUploadFile
} from './utils/security';
import { uploadHybridMedia } from './utils/mediaStorage';

const MASTER_ADMIN_EMAIL = (import.meta.env.VITE_MASTER_ADMIN_EMAIL || 'syahmi3122973@gmail.com')
  .trim()
  .toLowerCase();

const GOOGLE_OAUTH_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '1030961819771-ffjmlat1k80e6bu6sds6so8dt25r9k6l.apps.googleusercontent.com';

async function generateGsiNoncePair() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const rawNonce = btoa(String.fromCharCode(...bytes));
  const encoded = new TextEncoder().encode(rawNonce);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const hashedNonce = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { rawNonce, hashedNonce };
}

function GoogleIdentityButton({ isRegisterMode, isBusy, disabled, onCredential, onFallbackClick }) {
  const btnContainerRef = useRef(null);
  const rawNonceRef = useRef('');
  const onCredentialRef = useRef(onCredential);
  const [isGsiRendered, setIsGsiRendered] = useState(false);

  onCredentialRef.current = onCredential;

  useEffect(() => {
    if (typeof window === 'undefined' || !GOOGLE_OAUTH_CLIENT_ID) return;
    const isProductionOrigin = window.location.hostname === 'scrim.rykhor.my';
    if (!isProductionOrigin && !import.meta.env.VITE_GOOGLE_CLIENT_ID) return;

    let cancelled = false;
    let retryTimer = null;

    const mountGsi = async () => {
      if (cancelled) return;
      const gsiId = window.google?.accounts?.id;
      const hostEl = btnContainerRef.current;
      if (!gsiId || !hostEl) {
        retryTimer = window.setTimeout(mountGsi, 250);
        return;
      }

      try {
        const { rawNonce, hashedNonce } = await generateGsiNoncePair();
        if (cancelled || !btnContainerRef.current) return;
        rawNonceRef.current = rawNonce;

        gsiId.initialize({
          client_id: GOOGLE_OAUTH_CLIENT_ID,
          nonce: hashedNonce,
          use_fedcm_for_prompt: true,
          callback: (resp) => {
            if (resp?.credential) {
              onCredentialRef.current?.(resp.credential, rawNonceRef.current);
            }
          }
        });

        hostEl.innerHTML = '';
        const targetWidth = Math.max(240, Math.min(380, hostEl.parentElement?.clientWidth || 340));
        gsiId.renderButton(hostEl, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text: isRegisterMode ? 'signup_with' : 'continue_with',
          logo_alignment: 'center',
          width: targetWidth
        });
        setIsGsiRendered(true);
      } catch {
        setIsGsiRendered(false);
      }
    };

    mountGsi();
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [isRegisterMode]);

  return (
    <div className="w-full space-y-2">
      <div
        ref={btnContainerRef}
        className={isGsiRendered && !isBusy ? 'w-full flex justify-center min-h-[44px]' : 'hidden'}
      />
      {(!isGsiRendered || isBusy) && (
        <button
          type="button"
          onClick={onFallbackClick}
          disabled={disabled || isBusy}
          className="w-full min-h-[48px] px-4 py-2.5 bg-white hover:bg-zinc-100 text-zinc-950 font-bold rounded-xl transition text-sm flex items-center justify-center gap-2.5 active:scale-[0.99] cursor-pointer disabled:opacity-60 shadow-xs"
        >
          {isBusy ? (
            <>
              <progress className="loading-spinner loading-spinner-dark w-4 h-4" aria-hidden="true" />
              <span>Menghubung ke Google...</span>
            </>
          ) : (
            <>
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-2H12z" />
                <path fill="#34A853" d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 8.3 2.5 5.1 4.5 3.6 7.4z" />
                <path fill="#FBBC05" d="M12 21.5c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-3.9 0-5.2-2.6-5.5-3.9l-3.2 2.4c1.6 3.1 4.9 5.3 8.7 5.3z" />
                <path fill="#4285F4" d="M21.1 12.2c0-.6-.1-1.1-.2-2H12v3.9h5.5c-.3 1.4-1.1 2.4-2.1 3.1l3 2.5c1.8-1.6 2.7-4.1 2.7-7.5z" />
              </svg>
              <span>{isRegisterMode ? 'Daftar dengan Google (Gmail)' : 'Log Masuk dengan Google (Gmail)'}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
import {
  cleanTeamDisplayName,
  getCanonicalTeamKey,
  getCompactTeamSignature,
  pickPreferredTeamDisplayName,
  resolveTeamDisplayName,
  saveCustomTeamAlias,
  findPotentialDuplicatePairs
} from './utils/teamAlias';
import {
  buildMonthOptions,
  matchesPeriodFilter,
  scoreAndRankTeams
} from './utils/teamRanking';
import { parseWhatsAppTeamImport } from './utils/waImport';

const TAB_AURORA_THEMES = {
  home: { key: 'home', anchorX: 0.46, anchorY: 0.56, radius: 0.64, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.4 },
  playground: { key: 'home', anchorX: 0.46, anchorY: 0.56, radius: 0.64, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.4 },
  teams: { key: 'teams', anchorX: 0.5, anchorY: 0.58, radius: 0.6, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.36 },
  database: { key: 'teams', anchorX: 0.5, anchorY: 0.58, radius: 0.6, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.36 },
  history: { key: 'history', anchorX: 0.34, anchorY: 0.56, radius: 0.58, primaryColor: '#FFFFFF', accentColor: '#34D399', intensity: 0.36 },
  leaderboard: { key: 'history', anchorX: 0.34, anchorY: 0.56, radius: 0.58, primaryColor: '#FFFFFF', accentColor: '#34D399', intensity: 0.36 },
  'scrim-data': { key: 'scrim-data', anchorX: 0.66, anchorY: 0.54, radius: 0.58, primaryColor: '#FFFFFF', accentColor: '#F472B6', intensity: 0.36 },
  scorer: { key: 'scorer', anchorX: 0.32, anchorY: 0.58, radius: 0.56, primaryColor: '#FFFFFF', accentColor: '#60A5FA', intensity: 0.36 },
  admin: { key: 'admin', anchorX: 0.66, anchorY: 0.5, radius: 0.56, primaryColor: '#FFFFFF', accentColor: '#A78BFA', intensity: 0.36 },
  hosts: { key: 'hosts', anchorX: 0.38, anchorY: 0.52, radius: 0.55, primaryColor: '#FFFFFF', accentColor: '#FBBF24', intensity: 0.34 },
  showcase: { key: 'showcase', anchorX: 0.64, anchorY: 0.54, radius: 0.56, primaryColor: '#FFFFFF', accentColor: '#FB7185', intensity: 0.34 },
  about: { key: 'about', anchorX: 0.5, anchorY: 0.44, radius: 0.56, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.34 },
  privacy: { key: 'privacy', anchorX: 0.3, anchorY: 0.46, radius: 0.5, primaryColor: '#FFFFFF', accentColor: '#A1A1AA', intensity: 0.28 },
  terms: { key: 'terms', anchorX: 0.7, anchorY: 0.46, radius: 0.5, primaryColor: '#FFFFFF', accentColor: '#A1A1AA', intensity: 0.28 },
  register: { key: 'portal', anchorX: 0.48, anchorY: 0.48, radius: 0.6, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.36 },
  status: { key: 'portal', anchorX: 0.52, anchorY: 0.5, radius: 0.58, primaryColor: '#FFFFFF', accentColor: '#34D399', intensity: 0.34 },
  'portal-tournament': { key: 'portal', anchorX: 0.48, anchorY: 0.48, radius: 0.6, primaryColor: '#FFFFFF', accentColor: '#D7FF00', intensity: 0.36 },
};

const InstagramIcon = ({ className = "w-3.5 h-3.5" }) => (
  <svg 
    className={className} 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round"
  >
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const TikTokIcon = ({ className = "w-3.5 h-3.5" }) => (
  <svg 
    className={className} 
    viewBox="0 0 24 24" 
    fill="currentColor"
  >
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.42a6.34 6.34 0 0 0-.86-.06 6.34 6.34 0 1 0 6.34 6.34V8.71a8.23 8.23 0 0 0 4.77 1.52V6.78c-.33 0-.67-.03-1-.09z"/>
  </svg>
);

function TikTokPreviewCard({ post }) {
  const fallbackThumbnail = "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=1200&q=80";
  const safeMedia = safeMediaUrl(post.media_url) || fallbackThumbnail;
  const safeExtUrl = safeExternalUrl(post.external_url);

  return (
    <div data-um-dark="1" className="relative w-full max-w-[320px] mx-auto aspect-[9/15] rounded-3xl overflow-hidden bg-[#111114] shadow-2xl flex flex-col justify-between p-4 group select-none">
      <img
        src={safeMedia}
        alt={post.title}
        className="absolute inset-0 w-full h-full object-cover opacity-60 scale-100 group-hover:scale-105 transition-transform duration-500 ease-out"
      />
      <div className="absolute inset-0 bg-black/55" />

      <div className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#141418] text-white text-[11px] font-bold">
          <TikTokIcon className="w-3.5 h-3.5 text-[#00f2fe]" />
          <span>TikTok Clip</span>
        </div>

        <span className="px-2.5 py-0.5 rounded-full bg-lime-400 text-slate-950 text-[10px] font-mono font-black uppercase tracking-wider shadow-sm">
          {post.rank || 'Highlight'}
        </span>
      </div>

      {safeExtUrl ? (
        <a
          href={safeExtUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="relative z-10 flex flex-col items-center justify-center my-auto group/btn cursor-pointer"
        >
          <div className="w-16 h-16 rounded-full bg-[#1C1C22] flex items-center justify-center text-white shadow-2xl transition-all duration-300 group-hover/btn:scale-110 group-hover/btn:bg-lime-400 group-hover/btn:text-slate-950">
            <Play className="w-7 h-7 fill-current translate-x-0.5" />
          </div>
          <span className="mt-2.5 text-xs font-mono font-semibold text-slate-300 tracking-wide uppercase group-hover/btn:text-white transition-colors">
            Tap to Watch Clip
          </span>
        </a>
      ) : (
        <div className="relative z-10 flex flex-col items-center justify-center my-auto opacity-60">
          <div className="w-16 h-16 rounded-full bg-[#1C1C22] flex items-center justify-center text-white">
            <Play className="w-7 h-7 fill-current translate-x-0.5" />
          </div>
          <span className="mt-2.5 text-xs font-mono text-slate-400 uppercase">Pautan Tiada</span>
        </div>
      )}

      <div className="relative z-10 space-y-3 pt-4">
        <div>
          <span className="text-[10px] font-mono text-lime-400 uppercase tracking-wider block font-bold">
            @{post.author || 'creator'} • {post.tournament || 'SCRIM HUB'}
          </span>
          <h4 className="text-sm font-black text-white line-clamp-2 leading-snug mt-0.5">
            {post.title}
          </h4>
        </div>

        {safeExtUrl && (
          <a
            href={safeExtUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-950 text-xs font-black flex items-center justify-center gap-2 shadow-lg transition-all"
          >
            <TikTokIcon className="w-4 h-4" />
            <span>Open in TikTok App</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </a>
        )}
      </div>
    </div>
  );
}

const getPlacementPoints = (placement) => {
  const p = parseInt(placement, 10);
  switch (p) {
    case 1: return 10;
    case 2: return 6;
    case 3: return 5;
    case 4: return 4;
    case 5: return 3;
    case 6: return 2;
    case 7:
    case 8: return 1;
    default: return 0;
  }
};

const TIER_OPTIONS = ['Tier 1 (Pro)', 'Tier 2 (Semi-Pro)', 'Tier 3 (Amateur)', 'Open Community'];

const HALL_OF_FAME_FILTERS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'SSS', label: 'SSS' },
  { key: 'TIER_1', label: 'Tier 1' },
  { key: 'TIER_2', label: 'Tier 2' },
  { key: 'TIER_3', label: 'Tier 3' },
  { key: 'OPEN', label: 'Open' }
];

const HALL_OF_FAME_EVENT_TOGGLES = [
  { key: 'Scrim', label: 'Scrim' },
  { key: 'Tour', label: 'Tournament' }
];

// Separated SSS Tier-2 Season & Stage architecture (scalable for Grand Final + Semi Group A/B):
const SSS_DEFAULT_SELECTION = { season: 'ALL', stage: 'GRAND_FINAL' };

const SSS_BASE_SEASONS_DESC = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4];

const buildSssSeasonOptions = (scrimList = []) => {
  const seasonSet = new Set(SSS_BASE_SEASONS_DESC);
  (scrimList || []).forEach((s) => {
    const txt = [s?.title, s?.description].filter(Boolean).join(' ');
    if (!/(?:^|[^a-z0-9])sss(?=[0-9]|[^a-z0-9]|$)/i.test(txt)) return;
    const match = txt.match(/(?:sss\s*[-_#]?\s*s?0?(\d+)|\bseason\s*0?(\d+)|\bs0?(\d+))/i);
    const num = Number(match?.[1] || match?.[2] || match?.[3]);
    if (Number.isInteger(num) && num >= 1 && num <= 99) {
      seasonSet.add(num);
    }
  });
  const sortedDesc = Array.from(seasonSet).sort((a, b) => b - a);
  const minS = sortedDesc[sortedDesc.length - 1];
  const maxS = sortedDesc[0];
  return [
    { value: 'ALL', label: `All Seasons (S${minS}-S${maxS})`, shortLabel: `S${minS} - S${maxS}` },
    ...sortedDesc.map((seasonNum) => ({
      value: String(seasonNum),
      season: seasonNum,
      label: `Season ${seasonNum}`,
      shortLabel: `S${seasonNum}`
    }))
  ];
};

const SSS_SEASON_OPTIONS = buildSssSeasonOptions();

const SSS_STAGE_OPTIONS = [
  { key: 'GRAND_FINAL', label: 'Grand Final' },
  { key: 'SEMI_FINAL_A', label: 'Semi Group A' },
  { key: 'SEMI_FINAL_B', label: 'Semi Group B' },
  { key: 'ALL', label: 'Semua Stage' }
];

const formatSssSelectionLabel = (selection = SSS_DEFAULT_SELECTION, seasonOptions = SSS_SEASON_OPTIONS) => {
  const season = selection?.season ?? 'ALL';
  const stage = selection?.stage || 'GRAND_FINAL';
  const seasonObj = seasonOptions.find((opt) => opt.value === String(season)) || seasonOptions[0];
  const stageObj = SSS_STAGE_OPTIONS.find((opt) => opt.key === stage) || SSS_STAGE_OPTIONS[0];

  if (season === 'ALL') return `${seasonObj.label.replace('All Seasons', 'All Seasons')} • ${stageObj.label}`;
  return `SSS ${seasonObj.label} — ${stageObj.label}`;
};

const matchesStatsFilter = (result, filterKey, eventTypeFilter = 'ALL', sssSelection = SSS_DEFAULT_SELECTION, periodFilter = 'ALL') => {
  if (periodFilter && periodFilter !== 'ALL') {
    if (!matchesPeriodFilter(result?.date || result?.scrimData?.date, periodFilter)) return false;
  }
  if (eventTypeFilter && eventTypeFilter !== 'ALL') {
    if ((result?.eventType || 'Scrim') !== eventTypeFilter) return false;
  }
  if (!filterKey || filterKey === 'ALL') return true;
  if (filterKey === 'SSS') {
    const titleHostText = [result?.scrimName, result?.scrimData?.title, result?.hostName]
      .filter(Boolean)
      .join(' ');
    if (!/(?:^|[^a-z0-9])sss(?=[0-9]|[^a-z0-9]|$)/i.test(titleHostText)) {
      return false;
    }

    const activeSeason = sssSelection?.season ?? 'ALL';
    const activeStage = sssSelection?.stage || 'GRAND_FINAL';

    const fullSssText = [
      result?.scrimName,
      result?.scrimData?.title,
      result?.scrimData?.description,
      result?.scrimData?.sssStage,
      result?.hostName
    ]
      .filter(Boolean)
      .join(' ');

    if (activeSeason !== 'ALL') {
      const seasonNum = Number(activeSeason);
      const metaSeason = result?.scrimData?.sssSeason ?? result?.sssSeason;
      const seasonRegex = new RegExp(
        `(?:sss\\s*[-_#]?\\s*s?0?${seasonNum}(?!\\d)|\\bseason\\s*0?${seasonNum}(?!\\d)|\\bs0?${seasonNum}(?!\\d))`,
        'i'
      );
      const matchesSeason = metaSeason !== undefined && metaSeason !== null
        ? Number(metaSeason) === seasonNum
        : seasonRegex.test(fullSssText);

      if (!matchesSeason) return false;
    }

    if (activeStage !== 'ALL') {
      const metaStage = String(result?.scrimData?.sssStage || result?.sssStage || '').toUpperCase();
      if (metaStage) {
        return metaStage === activeStage;
      }

      if (activeStage === 'SEMI_FINAL_A') {
        return /\b(?:semi(?:\s*-?\s*final)?\s*(?:group|grp)?\s*a|(?:group|grp)\s*a)\b/i.test(fullSssText);
      }
      if (activeStage === 'SEMI_FINAL_B') {
        return /\b(?:semi(?:\s*-?\s*final)?\s*(?:group|grp)?\s*b|(?:group|grp)\s*b)\b/i.test(fullSssText);
      }
      if (activeStage === 'GRAND_FINAL') {
        // Existing SSS S4-S12 records without explicit Semi/Group labels represent Grand Final sessions.
        const isExplicitSemi = /\bsemi(?:\s*-?\s*final)?\b|\b(?:group|grp)\s*[ab]\b/i.test(fullSssText);
        return !isExplicitSemi || /grand\s*-?\s*final|\bgf\b/i.test(fullSssText);
      }
    }
    return true;
  }
  if (filterKey === 'Scrim' || filterKey === 'Tour') {
    return (result?.eventType || 'Scrim') === filterKey;
  }
  const tierRaw = String(result?.scrimTier || result?.scrimData?.tier || '').toLowerCase();
  if (filterKey === 'TIER_1') return tierRaw.includes('tier 1') || /(?:^|[^a-z-])pro(?:[^a-z]|$)/i.test(tierRaw);
  if (filterKey === 'TIER_2') return tierRaw.includes('tier 2') || tierRaw.includes('semi');
  if (filterKey === 'TIER_3') return tierRaw.includes('tier 3') || tierRaw.includes('amateur');
  if (filterKey === 'OPEN') return tierRaw.includes('open') || tierRaw.includes('community');
  return true;
};

const INITIAL_FALLBACK_TEAMS = [
  { id: 'tm_1', name: 'Geek Fam MY', tag: 'GEEK' },
  { id: 'tm_2', name: 'Yoodo Alliance', tag: 'YALL' },
  { id: 'tm_3', name: 'SEM9 Esports', tag: 'SEM9' },
  { id: 'tm_4', name: 'Vampire Esports', tag: 'VPE' },
  { id: 'tm_5', name: 'Bigetron RA', tag: 'BTR' },
  { id: 'tm_6', name: 'Alter Ego Ares', tag: 'AE' },
  { id: 'tm_7', name: 'FaZe Clan SEA', tag: 'FAZE' },
  { id: 'tm_8', name: 'Talon Esports', tag: 'TLN' },
  { id: 'tm_9', name: 'HomeBois', tag: 'HB' },
  { id: 'tm_10', name: 'Team Secret MY', tag: 'TS' },
  { id: 'tm_11', name: "D'Xavier", tag: 'DX' },
  { id: 'tm_12', name: 'Crit VIP', tag: 'CRIT' },
  { id: 'tm_13', name: '4Rivals', tag: '4R' },
  { id: 'tm_14', name: 'Genesis Esports', tag: 'GEN' },
  { id: 'tm_15', name: 'NSJ Esports', tag: 'NSJ' },
  { id: 'tm_16', name: 'Rampage Pro', tag: 'RPG' },
  { id: 'tm_17', name: 'Morph Esports', tag: 'MRPH' },
  { id: 'tm_18', name: 'BTR Arctic', tag: 'BTRA' },
  { id: 'tm_19', name: 'DRS Gaming', tag: 'DRS' },
  { id: 'tm_20', name: 'Stalwart Esports', tag: 'STE' },
  { id: 'tm_21', name: 'IHC Esports', tag: 'IHC' },
  { id: 'tm_22', name: 'Nigma Galaxy', tag: 'NGX' },
  { id: 'tm_23', name: 'Alpha7 Esports', tag: 'A7' },
  { id: 'tm_24', name: 'S2G Esports', tag: 'S2G' },
  { id: 'tm_mec', name: 'MEC', tag: 'MEC' }
];

const PLAYGROUND_DEFAULT_MAPS = ['Erangel', 'Erangel', 'Miramar', 'Miramar', 'Rondo'];

const DEMO_PLAYGROUND_TEAMS = [
  { name: 'Geek Fam', elims: 9, placement: 1, wwcd: true },
  { name: 'SEM9', elims: 6, placement: 2, wwcd: false },
  { name: 'YALL', elims: 5, placement: 3, wwcd: false },
  { name: 'Bigetron RA', elims: 7, placement: 4, wwcd: false },
  { name: 'Vampire Esports', elims: 4, placement: 5, wwcd: false },
  { name: 'Morph Team', elims: 3, placement: 6, wwcd: false },
  { name: 'Alter Ego', elims: 5, placement: 7, wwcd: false },
  { name: 'FaZe Clan', elims: 2, placement: 8, wwcd: false },
  { name: "D'Xavier", elims: 4, placement: 9, wwcd: false },
  { name: 'Talon Esports', elims: 3, placement: 10, wwcd: false },
  { name: '4Rivals', elims: 2, placement: 11, wwcd: false },
  { name: 'Genesis Esports', elims: 1, placement: 12, wwcd: false },
  { name: 'HomeBois', elims: 2, placement: 13, wwcd: false },
  { name: 'Todak', elims: 1, placement: 14, wwcd: false },
  { name: 'Crit VIP', elims: 0, placement: 15, wwcd: false },
  { name: 'RSG', elims: 1, placement: 16, wwcd: false },
];

// Sesi Scrim Bersih: Tiada markah atau nama team pro sedia ada supaya tidak mengelirukan pengunjung baru
const createDefaultPlaygroundSession = (teamCount = 16) => {
  const defaultMaps = PLAYGROUND_DEFAULT_MAPS;
  const matches = defaultMaps.map((mapName, mIdx) => ({
    matchNo: mIdx + 1,
    title: `Match ${mIdx + 1}`,
    map: mapName,
    slots: Array.from({ length: teamCount }, (_, idx) => ({
      slot: idx + 1,
      teamName: `Slot ${idx + 1}`,
      placement: '',
      elims: 0,
      wwcd: false,
      placePts: 0,
      totalPts: 0
    }))
  }));

  return {
    title: 'PUBG Mobile Scrim Session',
    matches,
    synced: false
  };
};

// Sesi Scrim Demo: Digunakan secara eksplisit jika pengguna ingin pratonton fungsi poster & kiraan mata
const createDemoPlaygroundSession = (teamCount = 16) => {
  const defaultMaps = PLAYGROUND_DEFAULT_MAPS;
  const initialTeams = DEMO_PLAYGROUND_TEAMS.slice(0, teamCount);
  while (initialTeams.length < teamCount) {
    initialTeams.push({ name: `Slot ${initialTeams.length + 1}`, elims: 0, placement: '', wwcd: false });
  }

  const matches = defaultMaps.map((mapName, mIdx) => ({
    matchNo: mIdx + 1,
    title: `Match ${mIdx + 1}`,
    map: mapName,
    slots: initialTeams.map((t, idx) => {
      const placement = mIdx === 0 ? t.placement : '';
      const elims = mIdx === 0 ? t.elims : 0;
      const wwcd = mIdx === 0 ? Boolean(t.wwcd) : false;
      const placePts = placement !== '' ? getPlacementPoints(placement) : 0;
      return {
        slot: idx + 1,
        teamName: t.name,
        placement,
        elims,
        wwcd,
        placePts,
        totalPts: placePts + elims
      };
    })
  }));

  return {
    title: 'PUBG Mobile Scrim Demo',
    matches,
    synced: false
  };
};

const uploadMediaToSupabase = async (file, folder = 'uploads') => {
  if (!file) return null;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.user) {
    throw new Error('Sila log masuk dulu sebelum muat naik fail.');
  }
  const safeFolder = ['avatars', 'logos', 'team-logos', 'showcase', 'uploads', 'receipts', 'qr-codes', 'rules'].includes(folder)
    ? folder
    : 'uploads';
  const check = validateUploadFile(file, {
    allowVideo: safeFolder === 'showcase',
    allowPdf: safeFolder === 'rules',
    maxMb: safeFolder === 'showcase' ? 20 : safeFolder === 'rules' ? 10 : 5
  });
  if (!check.ok) {
    throw new Error(check.error);
  }
  const tokenName = generateSecureToken(`${Date.now()}_`);
  const fileName = `${safeFolder}/${tokenName}.${check.ext}`;
  const resolvedContentType = file.type || (check.ext === 'pdf' ? 'application/pdf' : undefined);

  return uploadHybridMedia({
    fileOrBlob: file,
    folder: safeFolder,
    ext: check.ext,
    contentType: resolvedContentType,
    keyName: tokenName,
    accessToken: sessionData.session.access_token,
    supabasePath: fileName,
  });
};

const getScrimOcrPosterUrl = (scrim) => {
  const raw = scrim?.matches?.[0]?.ocrPosterUrl;
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? raw : null;
  } catch {
    return null;
  }
};

const WHY_SWITCH_FAQS = [
  {
    id: 'sheet-vs-scrimhub',
    badge: 'Formula Kebal Ralat',
    question: 'Kenapa penganjur tak patut lagi guna Google Sheet atau Excel?',
    answer: 'Formula Google Sheet mudah rosak atau terpadam bila ramai orang edit. Di samping itu, spreadsheet tidak menyusun tiebreaker automatik dan perlukan Canva asing untuk lukis poster. Di sini, kiraan PMGC dan rekaan poster Standings HD siap serentak dalam beberapa saat.',
    highlights: ['Formula PMGC kebal ralat', 'Auto-jana poster HD', 'Mesra skrin telefon bimbit']
  },
  {
    id: 'import-whatsapp-discord',
    badge: 'Pendaftaran 1-Klik',
    question: 'Bagaimana cara susun 16 slot pasukan dalam masa 2 saat?',
    answer: 'Gunakan fungsi "Import WA". Hanya salin mesej pendaftaran pasukan daripada WhatsApp atau Discord, tekan butang Import, dan sistem akan mengesan serta mengisi 16 slot pasukan secara tersusun tanpa perlu taip satu per satu.',
    highlights: ['Salin & tampal teks mesej', 'Tapis nombor dan simbol automatik', 'Jimat 90% masa persediaan match']
  },
  {
    id: 'pmgc-scoring-standard',
    badge: 'Format Rasmi PMGC',
    question: 'Adakah kiraan mata dan kedudukan mengikut peraturan rasmi PMGC?',
    answer: 'Ya, 100% mematuhi sistem mata rasmi PMGC (WWCD = 10 mata, Tempat Ke-2 = 6 mata, setiap Elimination = 1 mata). Sistem turut mengira pemecah seri (Tiebreaker) automatik mengikut keutamaan: Jumlah Mata > Mata Penempatan > Jumlah Elims > Kemenangan WWCD.',
    highlights: ['Standard PMGC 10-Point System', 'Auto-tiebreaker rasmi', 'Keputusan adil & telus']
  },
  {
    id: 'mobile-hd-posters',
    badge: 'Eksport Segera',
    question: 'Bolehkah poster Overall Standings dijana terus dari telefon bimbit?',
    answer: 'Ya. Bila markah selesai diisi, tekan satu butang "Export PNG". Poster Overall Standings resolusi HD sedia dimuat turun terus ke galeri telefon bimbit anda untuk dikongsi ke WhatsApp Status & Instagram Story tanpa watermark.',
    highlights: ['1-Klik Export PNG', 'Resolusi HD tajam', 'Sesuai untuk WhatsApp & IG']
  },
  {
    id: 'collective-database-ecosystem',
    badge: 'Portfolio Pasukan & Penaja',
    question: 'Bagaimana rekod kejohanan membantu pasukan dapatkan tajaan & scouting?',
    answer: 'Setiap perlawanan yang dianjurkan oleh mana-mana admin di seluruh Malaysia disimpan secara kolektif. Pasukan boleh menggunakan rekod konsistensi ini sebagai portfolio rasmi untuk pitching tajaan, manakala pasukan profesional luar boleh merujuk database ini untuk scouting bakat baharu.',
    highlights: ['Portfolio rasmi tajaan', 'Rujukan scouting pro team', 'Data kolektif seluruh Malaysia']
  }
];

const HASH_TAB_PATHS = {
  standings: '/history',
  leaderboard: '/history',
  history: '/history',
  teams: '/teams',
  database: '/teams',
  hosts: '/hosts',
  showcase: '/showcase',
  about: '/about',
  privacy: '/privacy',
  terms: '/terms',
  admin: '/admin',
  'scrim-data': '/scrim-data',
  scorer: '/scorer',
  profile: '/profile',
  station: '/station',
  register: '/register',
  status: '/status',
  'portal-tournament': '/portal-tournament',
  overlay: '/overlay',
  deck: '/deck',
  'vision-manager': '/vision-manager',
  'self-test': '/self-test',
  'overlay-studio': '/overlay-studio',
  'overlay-standings': '/overlay-standings',
  'overlay-caster': '/overlay-caster',
  calibrator: '/calibrator',
  'adb-calibrator': '/adb-calibrator',
  'dataset-labeler': '/dataset-labeler',
  engine: '/engine'
};

function tabFromPublicHash(hash) {
  if (hash === 'standings' || hash === 'leaderboard') return 'history';
  if (hash === 'database') return 'teams';
  if (hash === 'home' || hash === 'playground') return 'playground';
  return hash;
}

export default function App() {
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (path === '/register') return 'register';
      if (path === '/status') return 'status';
      if (path === '/portal-tournament') return 'portal-tournament';
      if (path === '/overlay-studio') return 'overlay-studio';
      if (path === '/overlay-standings') return 'overlay-standings';
      if (path === '/overlay-caster') return 'overlay-caster';
      if (path === '/calibrator') return 'calibrator';
      if (path === '/adb-calibrator') return 'adb-calibrator';
      if (path === '/overlay') return 'overlay';
      if (path === '/deck') return 'deck';
      if (path === '/vision-manager') return 'vision-manager';
      if (path === '/self-test') return 'self-test';
      if (path === '/dataset-labeler') return 'dataset-labeler';
      if (path === '/engine') return 'engine';
      if (path === '/station' || path === '/overlay-station') return 'station';
      if (path === '/teams' || path.startsWith('/team/')) return 'teams';
      if (path === '/history' || path.startsWith('/scrim/')) return 'history';
      if (path === '/scorer') return 'scorer';
      if (path === '/admin') return 'admin';
      if (path === '/scrim-data') return 'scrim-data';
      if (path === '/hosts') return 'hosts';
      if (path === '/showcase') return 'showcase';
      if (path === '/about') return 'about';
      if (path === '/privacy') return 'privacy';
      if (path === '/terms') return 'terms';
      if (path === '/profile') return 'profile';
      const hash = window.location.hash.replace('#', '').toLowerCase();
      if (['playground', 'home', 'standings', 'leaderboard', 'history', 'teams', 'database', 'hosts', 'showcase', 'about', 'privacy', 'terms', 'admin', 'scrim-data', 'scorer', 'profile', 'station', 'register', 'status', 'portal-tournament', 'overlay', 'deck', 'vision-manager', 'self-test', 'overlay-studio', 'overlay-standings', 'overlay-caster', 'calibrator', 'adb-calibrator', 'dataset-labeler', 'engine'].includes(hash)) {
        if (hash === 'standings' || hash === 'leaderboard') return 'history';
        if (hash === 'database') return 'teams';
        if (hash === 'home') return 'playground';
        return hash;
      }
      if (window.__SCRIMHUB_DESKTOP__) return 'overlay-studio';
    } catch {
      // ignore
    }
    return 'playground';
  });
  const [portalSection, setPortalSection] = useState(() => {
    try {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (path === '/status') return 'status';
    } catch {
      // ignore
    }
    return 'register';
  });

  // Page / Tab History Stack & OCR Inner Overlay State for Mobile Back-Button Navigation
  const [tabHistory, setTabHistory] = useState([]);
  const [navDirection, setNavDirection] = useState('forward');
  const [tabBlurStage, setTabBlurStage] = useState('idle');
  const tabTransitionTimerRef = useRef(null);
  const activeTabRef = useRef(activeTab);
  const [ocrOverlayCount, setOcrOverlayCount] = useState(0);
  const closeOcrOverlayRef = useRef(null);
  const [ocrCaptchaRequest, setOcrCaptchaRequest] = useState(null);
  const [ocrJob, setOcrJob] = useState(() => ({
    isProcessing: false,
    progress: 0,
    errorMsg: '',
    file: null,
    previewUrl: null,
    scrimName: '',
    scrimDate: new Date().toISOString().split('T')[0],
    scrimTier: 'Tier 1 (Pro)',
    eventType: 'Scrim',
    standings: []
  }));
  const ocrRunIdRef = useRef(0);
  const ocrProgressTimerRef = useRef(null);
  const ocrSettleTimerRef = useRef(null);
  const ocrPreviewUrlRef = useRef(null);

  useEffect(() => {
    ocrPreviewUrlRef.current = ocrJob.previewUrl;
  }, [ocrJob.previewUrl]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (tabTransitionTimerRef.current) {
        window.clearTimeout(tabTransitionTimerRef.current);
      }
      if (ocrProgressTimerRef.current) {
        window.clearInterval(ocrProgressTimerRef.current);
      }
      if (ocrSettleTimerRef.current) {
        window.clearTimeout(ocrSettleTimerRef.current);
      }
    };
  }, []);

  // Top Right Hamburger 3-Line Menu State
  const [isNavMenuOpen, setIsNavMenuOpen] = useState(false);
  const [activeHeaderInfo, setActiveHeaderInfo] = useState(null);
  const toggleHeaderInfo = (key) => setActiveHeaderInfo(prev => prev === key ? null : key);

  // Guide Presentation Modal State (Auto-buka jika URL ada #guide atau #panduan)
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(() => {
    try {
      const hash = window.location.hash.replace('#', '').toLowerCase();
      return hash === 'guide' || hash === 'panduan' || hash === 'tutorial';
    } catch {
      return false;
    }
  });
  const [currentGuideSlide, setCurrentGuideSlide] = useState(0);
  const [aboutGuideTab, setAboutGuideTab] = useState('host');
  const [umTheme, setUmTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      return window.localStorage.getItem('scrimhub_um_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const toggleUmTheme = useCallback(() => {
    setUmTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try {
        window.localStorage.setItem('scrimhub_um_theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  useEffect(() => {
    const light = umTheme === 'light';
    const root = document.documentElement;
    root.classList.toggle('um-light', light);
    root.style.colorScheme = light ? 'light' : 'dark';
    document.body.style.backgroundColor = light ? '#ececee' : '#000000';
    document.body.style.color = light ? '#18181b' : '#F4F4F5';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#ececee' : '#000000');
  }, [umTheme]);
  useEffect(() => {
    try {
      const next = window.localStorage.getItem('scrimhub_um_theme') === 'light' ? 'light' : 'dark';
      setUmTheme((prev) => (prev === next ? prev : next));
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);
  const dockNavRef = useRef(null);
  const [dockPill, setDockPill] = useState({ x: 0, y: 0, w: 0, h: 0, on: false, animate: false });
  const dockTabKey =
    activeTab === 'playground' || activeTab === 'home' ? 'home'
      : activeTab === 'history' || activeTab === 'leaderboard' ? 'rekod'
        : activeTab === 'teams' || activeTab === 'database' ? 'teams'
          : activeTab === 'profile' ? 'profile'
            : '';
  useLayoutEffect(() => {
    const dock = dockNavRef.current;
    if (!dock || !dockTabKey) {
      setDockPill((prev) => (prev.on ? { ...prev, on: false, animate: false } : prev));
      return undefined;
    }
    const place = () => {
      const tab = dock.querySelector(`.um-dock-tab[data-dock-tab="${dockTabKey}"]`);
      if (!tab) return;
      const dr = dock.getBoundingClientRect();
      const tr = tab.getBoundingClientRect();
      setDockPill((prev) => ({
        x: tr.left - dr.left + 1,
        y: tr.top - dr.top + 1,
        w: Math.max(44, tr.width - 2),
        h: Math.max(42, tr.height - 2),
        on: true,
        animate: prev.on
      }));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(dock);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [dockTabKey, umTheme]);
  const [aboutSimRank, setAboutSimRank] = useState(1);
  const [aboutSimKills, setAboutSimKills] = useState(8);

  // Admin Live Leaderboard Poster Ref & State
  const adminPosterRef = useRef(null);
  const [adminPosterViewMode, setAdminPosterViewMode] = useState('overall'); // 'overall' or 'match'
  const [isDownloadingAdminPoster, setIsDownloadingAdminPoster] = useState(false);
  const [isCreateScrimOpen, setIsCreateScrimOpen] = useState(false);
  const [isQuickCreateModalOpen, setIsQuickCreateModalOpen] = useState(false);
  
  // Playground Local-First State & Poster Ref
  const posterRef = useRef(null);
  const [isDownloadingPoster, setIsDownloadingPoster] = useState(false);
  const [isSavingCloudMatch, setIsSavingCloudMatch] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingCloudSync, setPendingCloudSync] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState(() => {
    try {
      const raw = localStorage.getItem('pubg_saved_accounts');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse saved accounts:', e);
    }
    return [];
  });

  const [currentPlaygroundMatchIdx, setCurrentPlaygroundMatchIdx] = useState(0);
  const [posterViewMode, setPosterViewMode] = useState('overall'); // 'overall' (default) or 'match'

  // Quick WhatsApp / Discord Text Import Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importRawText, setImportRawText] = useState('');

  // Mobile Scorer View Scroll Tracking
  const [isScrolledToPoster, setIsScrolledToPoster] = useState(false);
  const [expandedWhyIdx, setExpandedWhyIdx] = useState(0);
  const [isHallOfFameSearchOpen, setIsHallOfFameSearchOpen] = useState(false);
  const [isHallOfFameFullView, setIsHallOfFameFullView] = useState(false);
  const [isHistorySearchOpen, setIsHistorySearchOpen] = useState(false);
  const [historyStatusFilter, setHistoryStatusFilter] = useState('ALL');

  // Homepage Interactive Card Slider State (5 cards + 2 clones for seamless forward loop)
  const HOME_SLIDER_TOTAL = 5;
  const [homeSlideTrackIdx, setHomeSlideTrackIdx] = useState(0);
  const [isHomeSliderAnimating, setIsHomeSliderAnimating] = useState(true);
  const [isHomeSliderPaused, setIsHomeSliderPaused] = useState(false);
  const homeSliderTouchStartX = useRef(null);

  const activeHomeSlide = homeSlideTrackIdx % HOME_SLIDER_TOTAL;

  const advanceHomeSlider = useCallback(() => {
    setIsHomeSliderAnimating(true);
    setHomeSlideTrackIdx(prev => (prev >= HOME_SLIDER_TOTAL ? 1 : prev + 1));
  }, []);

  const prevHomeSlider = useCallback(() => {
    setIsHomeSliderAnimating(true);
    setHomeSlideTrackIdx(prev => (prev <= 0 ? HOME_SLIDER_TOTAL - 1 : prev - 1));
  }, []);

  const goToHomeSlide = useCallback((targetIdx) => {
    setIsHomeSliderAnimating(true);
    setHomeSlideTrackIdx(targetIdx);
  }, []);

  useEffect(() => {
    if (homeSlideTrackIdx === HOME_SLIDER_TOTAL) {
      const resetTimer = setTimeout(() => {
        setIsHomeSliderAnimating(false);
        setHomeSlideTrackIdx(0);
      }, 700);
      return () => clearTimeout(resetTimer);
    }
    if (!isHomeSliderAnimating && homeSlideTrackIdx === 0) {
      let raf2;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setIsHomeSliderAnimating(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }
  }, [homeSlideTrackIdx, isHomeSliderAnimating]);

  useEffect(() => {
    if (activeTab !== 'playground' && activeTab !== 'home') return;
    if (isHomeSliderPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const interval = setInterval(() => {
      advanceHomeSlider();
    }, 4000);

    return () => clearInterval(interval);
  }, [activeTab, isHomeSliderPaused, advanceHomeSlider, homeSlideTrackIdx]);

  const [playgroundSession, setPlaygroundSession] = useState(() => {
    try {
      const saved = localStorage.getItem('scrim_active_match');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.matches) && parsed.matches.length > 0) {
          // Migrasi: Jika cache menyimpan mock default lama (Geek Fam & SEM9), gantikan dengan format bersih
          const firstTeam = parsed.matches[0]?.slots?.[0]?.teamName;
          const secondTeam = parsed.matches[0]?.slots?.[1]?.teamName;
          if (firstTeam === 'Geek Fam' && secondTeam === 'SEM9') {
            return createDefaultPlaygroundSession(16);
          }
          return parsed;
        }
        if (parsed && Array.isArray(parsed.slots) && parsed.slots.length > 0) {
          const m1Slots = parsed.slots;
          const defaultMaps = PLAYGROUND_DEFAULT_MAPS;
          const matches = defaultMaps.map((mapName, mIdx) => ({
            matchNo: mIdx + 1,
            title: `Match ${mIdx + 1}`,
            map: mIdx === 0 ? (parsed.map || mapName) : mapName,
            slots: m1Slots.map(s => ({
              slot: s.slot,
              teamName: s.teamName,
              placement: mIdx === 0 ? s.placement : '',
              elims: mIdx === 0 ? s.elims : 0,
              wwcd: mIdx === 0 ? Boolean(s.wwcd) : false,
              placePts: mIdx === 0 ? s.placePts : 0,
              totalPts: mIdx === 0 ? s.totalPts : 0
            }))
          }));
          return {
            title: parsed.title || 'PUBG Mobile Scrim Season',
            matches,
            synced: false
          };
        }
      }
    } catch (e) {
      console.warn('Failed to parse localStorage scrim_active_match:', e);
    }
    return createDefaultPlaygroundSession(16);
  });

  useEffect(() => {
    try {
      localStorage.setItem('scrim_active_match', JSON.stringify(playgroundSession));
    } catch (e) {
      console.warn('Failed to sync scrim_active_match to localStorage:', e);
    }
  }, [playgroundSession]);

  const skipTabScrollUntilRef = useRef(0);

  // Pastikan skrin sentiasa kembali ke atas (scroll to top) apabila bertukar tab/feature (kecuali card morph)
  useEffect(() => {
    if (Date.now() < skipTabScrollUntilRef.current) {
      return undefined;
    }
    window.scrollTo(0, 0);
    const timer = setTimeout(() => {
      if (Date.now() >= skipTabScrollUntilRef.current) {
        window.scrollTo(0, 0);
      }
    }, 20);
    return () => clearTimeout(timer);
  }, [activeTab]);

  // Kesan sama ada pengguna sedang berada di bahagian poster untuk navigasi pantas mobile
  useEffect(() => {
    if (activeTab !== 'scorer' && activeTab !== 'admin') return;
    const targetId = activeTab === 'admin' ? 'admin-leaderboard-preview' : 'quick-scorer-leaderboard';
    const target = document.getElementById(targetId);
    if (!target) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsScrolledToPoster(entry.isIntersecting);
      },
      { threshold: 0.15 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [activeTab]);

  // Keyboard navigation untuk slide presentation panduan
  useEffect(() => {
    if (!isGuideModalOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'ArrowRight') {
        setCurrentGuideSlide(prev => Math.min(prev + 1, 3));
      } else if (e.key === 'ArrowLeft') {
        setCurrentGuideSlide(prev => Math.max(prev - 1, 0));
      } else if (e.key === 'Escape') {
        setIsGuideModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGuideModalOpen]);

  // Dengar perubahan URL hash untuk buka panduan jika pelawat tekan pautan #guide
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '').toLowerCase();
      if (hash === 'guide' || hash === 'panduan' || hash === 'tutorial') {
        setIsGuideModalOpen(true);
        return;
      }
      if (hash in HASH_TAB_PATHS || hash === 'playground' || hash === 'home') {
        const tab = tabFromPublicHash(hash);
        const nextPath = HASH_TAB_PATHS[hash];
        if (nextPath) {
          const currentPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
          if (currentPath !== nextPath) {
            window.history.replaceState({ tab }, '', nextPath);
          }
        }
        setActiveTab(tab);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    try {
      const hash = window.location.hash.replace('#', '').toLowerCase();
      const nextPath = HASH_TAB_PATHS[hash];
      if (!nextPath) return;
      const currentPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      if (currentPath !== nextPath) {
        window.history.replaceState(window.history.state, '', nextPath);
      }
    } catch {
      // ignore
    }
  }, []);

  const currentMatch = useMemo(() => {
    return playgroundSession.matches[currentPlaygroundMatchIdx] || playgroundSession.matches[0];
  }, [playgroundSession, currentPlaygroundMatchIdx]);

  // Overall Standings across all 5 matches
  const sortedOverallLeaderboard = useMemo(() => {
    if (!playgroundSession || !playgroundSession.matches || playgroundSession.matches.length === 0) return [];
    const firstMatchSlots = playgroundSession.matches[0]?.slots || [];
    const slotCount = firstMatchSlots.length;
    
    const aggregated = [];
    for (let i = 0; i < slotCount; i++) {
      const slotNum = i + 1;
      const teamName = firstMatchSlots[i]?.teamName || `Squad ${slotNum}`;
      let totalWWCD = 0;
      let totalPlacePts = 0;
      let totalElims = 0;
      let bestPlacement = 999;
      let matchesPlayed = 0;

      playgroundSession.matches.forEach(m => {
        const slotData = m.slots?.[i];
        if (slotData) {
          const elims = Number(slotData.elims) || 0;
          const placePts = Number(slotData.placePts) || 0;
          const isWWCD = slotData.wwcd || Number(slotData.placement) === 1;
          if (isWWCD) totalWWCD += 1;
          totalElims += elims;
          totalPlacePts += placePts;

          if (slotData.placement !== '' && !isNaN(Number(slotData.placement))) {
            const p = Number(slotData.placement);
            if (p < bestPlacement) bestPlacement = p;
            matchesPlayed += 1;
          }
        }
      });

      const totalPts = totalPlacePts + totalElims;
      aggregated.push({
        slot: slotNum,
        teamName,
        totalWWCD,
        totalPlacePts,
        totalElims,
        totalPts,
        bestPlacement,
        matchesPlayed
      });
    }

    return aggregated.sort((a, b) => {
      // 1. Total Points (descending)
      if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      // 2. Placement Points (descending, tiebreaker 1: Placement Points First!)
      if (b.totalPlacePts !== a.totalPlacePts) return b.totalPlacePts - a.totalPlacePts;
      // 3. Total Elims (descending, tiebreaker 2)
      if (b.totalElims !== a.totalElims) return b.totalElims - a.totalElims;
      // 4. Total WWCD (descending, tiebreaker 3)
      if (b.totalWWCD !== a.totalWWCD) return b.totalWWCD - a.totalWWCD;
      // 5. Best single match placement (ascending, tiebreaker 4)
      if (a.bestPlacement !== b.bestPlacement) return a.bestPlacement - b.bestPlacement;
      // 6. Slot # ascending
      return a.slot - b.slot;
    });
  }, [playgroundSession]);

  const hasAnyPlaygroundScores = useMemo(() => {
    return sortedOverallLeaderboard.some(r => r.totalPts > 0 || r.matchesPlayed > 0);
  }, [sortedOverallLeaderboard]);

  // Current single match sorted leaderboard
  const sortedCurrentMatchLeaderboard = useMemo(() => {
    if (!currentMatch || !currentMatch.slots) return [];
    return [...currentMatch.slots].sort((a, b) => {
      // 1. Total Points (descending)
      if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      // 2. Placement Points (descending, tiebreaker 1: Placement Points First!)
      if (b.placePts !== a.placePts) return b.placePts - a.placePts;
      // 3. Elims (descending, tiebreaker 2)
      if (b.elims !== a.elims) return b.elims - a.elims;
      // 4. Placement (ascending)
      const placeA = Number(a.placement) || 999;
      const placeB = Number(b.placement) || 999;
      if (placeA !== placeB) return placeA - placeB;
      return a.slot - b.slot;
    });
  }, [currentMatch]);

  const handlePlaygroundSlotChange = (slotIndex, field, value) => {
    setPlaygroundSession(prev => {
      const updatedMatches = prev.matches.map((m, mIdx) => {
        // If teamName changes, keep team names in sync across all matches!
        if (field === 'teamName') {
          const updatedSlots = [...m.slots];
          if (updatedSlots[slotIndex]) {
            updatedSlots[slotIndex] = { ...updatedSlots[slotIndex], teamName: value };
          }
          return { ...m, slots: updatedSlots };
        }

        // Other fields apply ONLY to the currently selected match
        if (mIdx !== currentPlaygroundMatchIdx) return m;

        const updatedSlots = [...m.slots];
        const row = { ...updatedSlots[slotIndex] };

        if (field === 'elims') {
          const e = Math.max(0, parseInt(value, 10) || 0);
          row.elims = e;
          row.totalPts = row.placePts + e;
          updatedSlots[slotIndex] = row;
        } else if (field === 'placement') {
          const newPlace = value === '' ? '' : parseInt(value, 10);
          const oldPlace = row.placement !== '' && !isNaN(parseInt(row.placement, 10)) ? parseInt(row.placement, 10) : '';

          if (newPlace === '' || isNaN(newPlace)) {
            row.placement = '';
            row.placePts = 0;
            row.wwcd = false;
            row.totalPts = row.elims;
            updatedSlots[slotIndex] = row;
          } else {
            const conflictIdx = updatedSlots.findIndex((s, i) => i !== slotIndex && Number(s.placement) === newPlace);
            row.placement = newPlace;
            row.placePts = getPlacementPoints(newPlace);
            row.wwcd = newPlace === 1;
            row.totalPts = row.placePts + row.elims;
            updatedSlots[slotIndex] = row;

            if (conflictIdx !== -1) {
              const conflicting = { ...updatedSlots[conflictIdx] };
              conflicting.placement = oldPlace !== '' ? oldPlace : '';
              conflicting.placePts = conflicting.placement !== '' ? getPlacementPoints(conflicting.placement) : 0;
              conflicting.wwcd = conflicting.placement === 1;
              conflicting.totalPts = conflicting.placePts + conflicting.elims;
              updatedSlots[conflictIdx] = conflicting;
            }
          }
        } else if (field === 'wwcd') {
          const isNowWWCD = Boolean(value);
          if (isNowWWCD) {
            const existingChampIdx = updatedSlots.findIndex((s, i) => i !== slotIndex && Number(s.placement) === 1);
            const oldPlace = row.placement !== '' && !isNaN(parseInt(row.placement, 10)) ? parseInt(row.placement, 10) : '';
            row.placement = 1;
            row.placePts = 10;
            row.wwcd = true;
            row.totalPts = 10 + row.elims;
            updatedSlots[slotIndex] = row;

            if (existingChampIdx !== -1) {
              const prevChamp = { ...updatedSlots[existingChampIdx] };
              prevChamp.placement = oldPlace !== '' ? oldPlace : '';
              prevChamp.placePts = prevChamp.placement !== '' ? getPlacementPoints(prevChamp.placement) : 0;
              prevChamp.wwcd = false;
              prevChamp.totalPts = prevChamp.placePts + prevChamp.elims;
              updatedSlots[existingChampIdx] = prevChamp;
            }
          } else {
            row.wwcd = false;
            row.placement = '';
            row.placePts = 0;
            row.totalPts = row.elims;
            updatedSlots[slotIndex] = row;
          }
        }

        return { ...m, slots: updatedSlots };
      });

      return { ...prev, matches: updatedMatches, synced: false };
    });
  };

  const handleAddPlaygroundTeam = () => {
    setPlaygroundSession(prev => {
      const currentCount = prev.matches[0]?.slots?.length || 16;
      if (currentCount >= 25) {
        showToast('Limit 25 slot dah penuh.');
        return prev;
      }
      const newSlotNo = currentCount + 1;
      const defaultName = `Squad ${newSlotNo}`;

      const updatedMatches = prev.matches.map(m => ({
        ...m,
        slots: [
          ...m.slots,
          {
            slot: newSlotNo,
            teamName: defaultName,
            placement: '',
            elims: 0,
            wwcd: false,
            placePts: 0,
            totalPts: 0
          }
        ]
      }));

      showToast(`Slot #${newSlotNo} ditambah (${newSlotNo} team).`);
      return { ...prev, matches: updatedMatches, synced: false };
    });
  };

  const handleRemovePlaygroundTeam = () => {
    setPlaygroundSession(prev => {
      const currentCount = prev.matches[0]?.slots?.length || 16;
      if (currentCount <= 2) {
        showToast('Perlu sekurang-kurangnya 2 team.');
        return prev;
      }
      const updatedMatches = prev.matches.map(m => ({
        ...m,
        slots: m.slots.slice(0, -1)
      }));

      showToast(`Slot #${currentCount} dibuang (${currentCount - 1} team).`);
      return { ...prev, matches: updatedMatches, synced: false };
    });
  };



  const [selectedMatchIdx, setSelectedMatchIdx] = useState(0);
  const [inputMap, setInputMap] = useState('Erangel');


  
  // Dynamic Match Slots
  const [showSlotIgn, setShowSlotIgn] = useState(false);
  const [scorerSlotQuery, setScorerSlotQuery] = useState('');
  const [matchSlots, setMatchSlots] = useState(() => {
    return Array.from({ length: 16 }, (_, idx) => ({
      slot: idx + 1,
      teamId: '',
      teamName: '',
      tag: '',
      players: '',
      placement: '',
      kills: 0,
      placePts: 0,
      totalPts: 0
    }));
  });

  
  const handleParseAndImportTeams = () => {
    if (!importRawText.trim()) return;

    const parsed = parseWhatsAppTeamImport(importRawText);
    if (!parsed.teamCount) {
      showToast('Tak jumpa nama team dalam teks ni.');
      return;
    }

    const { mode, slotMap, rosterMap, teamCount, minSlot, maxSlot } = parsed;
    const isExplicitRooms = mode === 'EXPLICIT_SLOTS';
    const hasImportedIgn = Boolean(rosterMap && rosterMap.size > 0);

    if (activeTab === 'admin' || activeTab === 'scorer') {
      if (activeAdminScrim?.is_finished) {
        showToast('Sesi dah lock. Unlock dulu sebelum Import WA.');
        return;
      }

      const targetCount = Math.min(25, Math.max(matchSlots.length || 16, maxSlot || 16));
      const resolveSlotMeta = (teamName) => {
        const cleanVal = teamName.trim();
        const matched = teams.find(t => t.name.toLowerCase() === cleanVal.toLowerCase());
        if (matched) {
          return { teamId: matched.id, tag: matched.tag };
        }
        return {
          teamId: cleanVal ? ('tm_' + cleanVal.replace(/\s+/g, '_').toLowerCase()) : '',
          tag: cleanVal ? cleanVal.slice(0, 4).toUpperCase() : ''
        };
      };

      setMatchSlots(prev => {
        return Array.from({ length: targetCount }, (_, idx) => {
          const slotNo = idx + 1;
          const existingSlot = prev[idx];
          const importedName = slotMap.get(slotNo);
          const importedPlayers = rosterMap?.get(slotNo) || '';
          const newTeamName = isExplicitRooms
            ? (importedName || '')
            : (importedName || existingSlot?.teamName || '');
          const newPlayers = importedPlayers
            ? importedPlayers
            : (isExplicitRooms ? '' : (existingSlot?.players || ''));
          const meta = importedName
            ? resolveSlotMeta(importedName)
            : isExplicitRooms
            ? { teamId: '', tag: '' }
            : { teamId: existingSlot?.teamId || '', tag: existingSlot?.tag || '' };
          return {
            slot: slotNo,
            teamId: meta.teamId,
            teamName: newTeamName,
            tag: meta.tag,
            players: newPlayers,
            placement: (!newTeamName && isExplicitRooms) ? '' : (existingSlot?.placement ?? ''),
            kills: (!newTeamName && isExplicitRooms) ? 0 : (existingSlot?.kills ?? 0),
            placePts: (!newTeamName && isExplicitRooms) ? 0 : (existingSlot?.placePts ?? 0),
            totalPts: (!newTeamName && isExplicitRooms) ? 0 : (existingSlot?.totalPts ?? 0),
            wwcd: (!newTeamName && isExplicitRooms) ? false : (existingSlot?.wwcd ?? false)
          };
        });
      });

      // Sync imported team names & IGNs across all matches in active session by exact room slot number
      if (activeAdminScrim && Array.isArray(activeAdminScrim.matches)) {
        setScrims(prevScrims => prevScrims.map(scrim => {
          if (scrim.id !== activeAdminScrim.id) return scrim;
          const updatedMatches = (scrim.matches || []).map(m => {
            if (!Array.isArray(m.results) || m.results.length === 0) return m;
            const bySlot = new Map();
            m.results.forEach((r, idx) => {
              const sNum = Number(r?.slot) || (idx + 1);
              bySlot.set(sNum, r);
            });
            const updatedResults = [];
            for (let sNum = 1; sNum <= Math.max(targetCount, ...bySlot.keys()); sNum += 1) {
              const existingRow = bySlot.get(sNum);
              const importedName = slotMap.get(sNum);
              const importedPlayers = rosterMap?.get(sNum) || '';
              if (importedName) {
                const meta = resolveSlotMeta(importedName);
                updatedResults.push({
                  ...(existingRow || { placement: '', kills: 0, placePts: 0, totalPts: 0, wwcd: false }),
                  slot: sNum,
                  teamId: meta.teamId,
                  teamName: importedName,
                  tag: meta.tag,
                  ...(importedPlayers ? { players: importedPlayers } : {})
                });
              } else if (!isExplicitRooms && existingRow) {
                updatedResults.push(existingRow);
              }
            }
            return { ...m, results: updatedResults };
          });
          return { ...scrim, matches: updatedMatches };
        }));
      }

      if (hasImportedIgn) {
        setShowSlotIgn(true);
      }

      const emptyPrefixNote = minSlot > 1 ? ` (Slot #${minSlot}–#${maxSlot}, Slot #1–#${minSlot - 1} kosong)` : '';
      const ignNote = hasImportedIgn ? ` + ${rosterMap.size} roster IGN` : '';
      showToast(`${teamCount} pasukan${ignNote} diimport ke Quick Scorer!${emptyPrefixNote}`);
      setIsImportModalOpen(false);
      setImportRawText('');
      return;
    }

    // Fallback: Kemaskini playgroundSession
    setPlaygroundSession(prev => {
      const targetCount = Math.min(25, Math.max(prev.matches[0]?.slots?.length || 16, maxSlot || 16));

      const updatedMatches = prev.matches.map((m) => {
        const slots = Array.from({ length: targetCount }, (_, idx) => {
          const slotNo = idx + 1;
          const existingSlot = m.slots?.[idx];
          const importedName = slotMap.get(slotNo);
          const newTeamName = isExplicitRooms
            ? (importedName || '')
            : (importedName || existingSlot?.teamName || `Slot ${slotNo}`);
          return {
            slot: slotNo,
            teamName: newTeamName,
            placement: existingSlot?.placement ?? '',
            elims: existingSlot?.elims ?? 0,
            wwcd: existingSlot?.wwcd ?? false,
            placePts: existingSlot?.placePts ?? 0,
            totalPts: existingSlot?.totalPts ?? 0
          };
        });
        return { ...m, slots };
      });

      return { ...prev, matches: updatedMatches, synced: false };
    });

    showToast(`${teamCount} team dah masuk ke semua 5 match.`);
    setIsImportModalOpen(false);
    setImportRawText('');
  };

  const handleSetPlaygroundTitle = (newTitle) => {
    setPlaygroundSession(prev => ({
      ...prev,
      title: newTitle,
      synced: false
    }));
  };

  const handleCellKeyDown = (e, rowIdx, colName) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (colName === 'teamName') {
        const nextInput = document.querySelector(`[data-cell="teamName-${rowIdx + 1}"]`);
        if (nextInput) {
          nextInput.focus();
          nextInput.select?.();
        }
      } else if (colName === 'elims') {
        const nextInput = document.querySelector(`[data-cell="elims-${rowIdx + 1}"]`);
        if (nextInput) {
          nextInput.focus();
          nextInput.select?.();
        }
      } else if (colName === 'placement') {
        const nextInput = document.querySelector(`[data-cell="placement-${rowIdx + 1}"]`);
        if (nextInput) nextInput.focus();
      }
    } else if (e.key === 'ArrowDown') {
      const nextInput = document.querySelector(`[data-cell="${colName}-${rowIdx + 1}"]`);
      if (nextInput) {
        e.preventDefault();
        nextInput.focus();
        nextInput.select?.();
      }
    } else if (e.key === 'ArrowUp') {
      const prevInput = document.querySelector(`[data-cell="${colName}-${rowIdx - 1}"]`);
      if (prevInput) {
        e.preventDefault();
        prevInput.focus();
        prevInput.select?.();
      }
    }
  };

  const handleClearPlaygroundForm = () => {
    if (!window.confirm('Clear semua markah untuk 5 match? Nama team masih kekal.')) return;
    setPlaygroundSession(prev => {
      const updatedMatches = prev.matches.map(m => ({
        ...m,
        slots: m.slots.map(s => ({
          ...s,
          placement: '',
          elims: 0,
          wwcd: false,
          placePts: 0,
          totalPts: 0
        }))
      }));
      return { ...prev, matches: updatedMatches, synced: false };
    });
    showToast('Markah dah clear.');
  };

  const handleResetPlaygroundToDefault = () => {
    if (!window.confirm('Reset balik form ke 16 slot kosong?')) return;
    setPlaygroundSession(createDefaultPlaygroundSession(16));
    setCurrentPlaygroundMatchIdx(0);
    showToast('Form dah reset ke 16 slot.');
  };

  const handleLoadDemoPlaygroundData = () => {
    setPlaygroundSession(createDemoPlaygroundSession(16));
    setCurrentPlaygroundMatchIdx(0);
    showToast('Data demo dah load.');
    setTimeout(() => {
      const el = document.getElementById('quick-scorer-workspace');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const handleCopyGuideLink = () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}#guide`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
          showToast('Link panduan dah copy.');
        }).catch(() => {
          showToast(`Link panduan: ${url}`);
        });
      } else {
        showToast(`Link panduan: ${url}`);
      }
    } catch {
      showToast('Link: ' + window.location.href);
    }
  };

  const handleDownloadPlaygroundPoster = async () => {
    if (!posterRef.current) return;
    try {
      setIsDownloadingPoster(true);
      const { toPng } = await import('html-to-image');
      const dataUrl = await toPng(posterRef.current, {
        quality: 0.98,
        pixelRatio: 2,
        backgroundColor: '#0D0D0D'
      });
      const link = document.createElement('a');
      const cleanTitle = (playgroundSession.title || 'pubg-scrim-results')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      const suffix = posterViewMode === 'overall' 
        ? 'overall-standings-5-matches' 
        : `match-${currentPlaygroundMatchIdx + 1}-${currentMatch.map.toLowerCase()}`;
      link.download = `${cleanTitle}-${suffix}.png`;
      link.href = dataUrl;
      link.click();
      showToast('Poster Leaderboard PNG dah download.');
    } catch (err) {
      console.error('Error generating poster:', err);
      showToast('Tak dapat download poster: ' + err.message);
    } finally {
      setIsDownloadingPoster(false);
    }
  };

  const handleDownloadAdminPoster = async () => {
    if (!adminPosterRef.current || !activeAdminScrim) return;
    try {
      setIsDownloadingAdminPoster(true);
      const { toPng } = await import('html-to-image');
      const dataUrl = await toPng(adminPosterRef.current, {
        quality: 0.99,
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: '#070709'
      });
      const link = document.createElement('a');
      const cleanTitle = (activeAdminScrim.title || 'scrim-hub')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      const suffix = adminPosterViewMode === 'overall' 
        ? 'overall-standings' 
        : `match-${selectedMatchIdx + 1}-${(inputMap || 'map').toLowerCase()}`;
      link.download = `${cleanTitle}-${suffix}.png`;
      link.href = dataUrl;
      link.click();
      showToast('Poster Standings PNG dah download.');
    } catch (err) {
      console.error('Error generating poster:', err);
      showToast('Tak dapat download poster: ' + err.message);
    } finally {
      setIsDownloadingAdminPoster(false);
    }
  };

  const syncMatchToCloud = async (user, sessionToSync) => {
    if (!user || !sessionToSync) return;
    try {
      setIsSavingCloudMatch(true);
      const sessionId = 'scrim_' + Date.now();

      // Compile all matches
      const compiledMatches = sessionToSync.matches.map((m, mIdx) => ({
        matchNo: mIdx + 1,
        map: m.map,
        results: m.slots.map(s => {
          const cleanName = s.teamName ? s.teamName.trim() : `Slot #${s.slot}`;
          return {
            teamId: 'tm_' + cleanName.replace(/\s+/g, '_').toLowerCase(),
            teamName: cleanName,
            tag: cleanName.slice(0, 4).toUpperCase(),
            placement: Number(s.placement) || s.slot,
            kills: Number(s.elims) || 0,
            placePts: Number(s.placePts) || 0,
            totalPts: Number(s.totalPts) || 0,
            wwcd: s.wwcd ? 1 : (Number(s.placement) === 1 ? 1 : 0)
          };
        })
      }));

      // Register any new teams into teams directory & database so they feed into Team Performance Info
      const sessionTeamNames = [...new Set(sessionToSync.matches.flatMap(m => m.slots.map(s => s.teamName ? s.teamName.trim() : `Slot #${s.slot}`)))];
      const newTeamsToRegister = [];
      sessionTeamNames.forEach(tName => {
        const cleanTName = resolveTeamDisplayName(cleanTeamDisplayName(tName)) || tName;
        const key = getCanonicalTeamKey(cleanTName);
        if (!teams.some(t => getCanonicalTeamKey(t.name) === key)) {
          const isMec = key === 'mec';
          const finalName = isMec ? 'MEC' : cleanTName;
          const finalTag = isMec ? 'MEC' : finalName.slice(0, 4).toUpperCase();
          newTeamsToRegister.push({
            id: isMec ? 'tm_mec' : ('tm_' + finalName.replace(/\s+/g, '_').toLowerCase() + '_' + Date.now().toString(36)),
            name: finalName,
            tag: finalTag
          });
        }
      });

      if (newTeamsToRegister.length > 0) {
        setTeams(prev => [...prev, ...newTeamsToRegister]);
        try {
          await supabase.from('teams').insert(newTeamsToRegister);
        } catch (tErr) {
          console.info('Teams table sync note:', tErr);
        }
      }

      const newSession = {
        id: sessionId,
        title: sessionToSync.title || 'PUBG Mobile Scrim Season',
        event_type: 'Scrim',
        tier: 'Tier 1 (Pro)',
        description: `Official 5-Match Scrim: Erangel, Erangel, Miramar, Miramar, Rondo.`,
        date: new Date().toISOString().split('T')[0],
        logo_url: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=400&q=80',
        host_name: profileName || user.email.split('@')[0],
        host_contact: profileContact || '',
        total_matches: sessionToSync.matches.length,
        matches: compiledMatches,
        created_by: user.id,
        co_hosts: [],
        claim_token: generateSecureToken('token_'),
        is_finished: true
      };

      const { error } = await supabase.from('scrims').insert([newSession]);
      if (!error) {
        setScrims(prev => [newSession, ...prev]);
        setAdminSelectedScrimId(newSession.id);
        setSelectedScrimId(newSession.id);
      }

      setPlaygroundSession(prev => ({ ...prev, synced: true }));
      try {
        localStorage.setItem('scrim_active_match', JSON.stringify({ ...sessionToSync, synced: true }));
      } catch {
        // ignore
      }

      showToast('5 Match dah save ke Dashboard & Team Matrix.');
      setIsAuthModalOpen(false);
      setPendingCloudSync(false);
    } catch (err) {
      console.error('Error syncing match to cloud:', err);
      showToast('Match sync note: ' + err.message);
    } finally {
      setIsSavingCloudMatch(false);
    }
  };

  const handleSaveMatchClick = () => {
    if (!currentUser) {
      setPendingCloudSync(true);
      setIsAuthModalOpen(true);
    } else {
      syncMatchToCloud(currentUser, playgroundSession);
    }
  };
  
  const [teams, setTeams] = useState(() => {
    try {
      const raw = localStorage.getItem('pubg_hub_custom_teams');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const map = new Map(INITIAL_FALLBACK_TEAMS.map(t => [t.name.toLowerCase(), t]));
          parsed.forEach(t => {
            if (t && t.name) {
              map.set(t.name.toLowerCase(), { ...map.get(t.name.toLowerCase()), ...t });
            }
          });
          return Array.from(map.values());
        }
      }
    } catch {
      // ignore
    }
    return INITIAL_FALLBACK_TEAMS;
  });
  const [scrims, setScrims] = useState([]);
  const [posts, setPosts] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [selectedScrimId, setSelectedScrimId] = useState('');
  const [adminSelectedScrimId, setAdminSelectedScrimId] = useState('');
  const [isSessionPickerOpen, setIsSessionPickerOpen] = useState(false);
  const [sessionPickerQuery, setSessionPickerQuery] = useState('');
  const [sessionPickerFilter, setSessionPickerFilter] = useState('ALL');
  const [toastMessage, setToastMessage] = useState(null);
  
  const [tierFilter, setTierFilter] = useState('All');
  const [searchScrimQuery, setSearchScrimQuery] = useState('');
  const [leaderboardEventTypeFilter, setLeaderboardEventTypeFilter] = useState('All');
  const [teamStatsCategory, setTeamStatsCategory] = useState('ALL');
  const [teamStatsEventType, setTeamStatsEventType] = useState('ALL');
  const [teamStatsPeriod, setTeamStatsPeriod] = useState('ALL');
  const [teamStatsRankMode, setTeamStatsRankMode] = useState('AVG'); // 'AVG' | 'TOTAL'
  const [sssFilterSelection, setSssFilterSelection] = useState(() => ({ ...SSS_DEFAULT_SELECTION }));

  const activeSssOptionId = `${sssFilterSelection.season}_${sssFilterSelection.stage}`;

  const monthOptions = useMemo(() => buildMonthOptions(scrims), [scrims]);

  const sssSeasonOptions = useMemo(
    () => buildSssSeasonOptions(scrims),
    [scrims]
  );

  const activeSssSummaryLabel = useMemo(
    () => formatSssSelectionLabel(sssFilterSelection, sssSeasonOptions),
    [sssFilterSelection, sssSeasonOptions]
  );

  // Combined filter state object connected to Team Matrix Supabase aggregation
  const teamMatrixFilterState = useMemo(() => ({
    category: teamStatsCategory,
    eventType: teamStatsEventType,
    period: teamStatsPeriod,
    season: teamStatsCategory === 'SSS' ? sssFilterSelection.season : 'ALL',
    stage: teamStatsCategory === 'SSS' ? sssFilterSelection.stage : 'ALL'
  }), [teamStatsCategory, teamStatsEventType, teamStatsPeriod, sssFilterSelection]);

  const handleSelectTeamStatsCategory = (nextCategory) => {
    setTeamStatsCategory(nextCategory);
    if (nextCategory === 'SSS') {
      if (teamStatsCategory !== 'SSS') {
        setSssFilterSelection({ ...SSS_DEFAULT_SELECTION });
      }
    } else {
      setSssFilterSelection({ ...SSS_DEFAULT_SELECTION });
    }
  };

  const handleSelectSssSeason = (seasonValue) => {
    setSssFilterSelection((prev) => ({
      ...prev,
      season: seasonValue === 'ALL' ? 'ALL' : Number(seasonValue)
    }));
  };

  const handleSelectSssStage = (stageKey) => {
    setSssFilterSelection((prev) => ({
      ...prev,
      stage: stageKey || 'GRAND_FINAL'
    }));
  };

  // Auth State
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [isForgotPasswordMode, setIsForgotPasswordMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [isGoogleAuthLoading, setIsGoogleAuthLoading] = useState(false);
  const [isPasswordRecoveryModalOpen, setIsPasswordRecoveryModalOpen] = useState(false);
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('');
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [isUpdatingRecoveryPassword, setIsUpdatingRecoveryPassword] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [confirmAccountPassword, setConfirmAccountPassword] = useState('');
  const [showNewAccountPassword, setShowNewAccountPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  // Master Admin Authorization Check
  const isMasterAdmin = useMemo(() => {
    if (!currentUser || !currentUser.email) return false;
    return currentUser.email.trim().toLowerCase() === MASTER_ADMIN_EMAIL;
  }, [currentUser]);

  const [portalApprovalRecord, setPortalApprovalRecord] = useState(null);
  const isApprovedPortalAdmin = Boolean(isMasterAdmin || portalApprovalRecord?.status === 'approved');

  useEffect(() => {
    let active = true;
    if (activeTab === 'overlay' || activeTab === 'deck' || activeTab === 'overlay-studio' || activeTab === 'overlay-standings' || activeTab === 'overlay-caster' || !currentUser || isMasterAdmin) {
      setPortalApprovalRecord(null);
      return undefined;
    }
    const loadPortalApproval = async () => {
      try {
        const emailLower = String(currentUser.email || '').trim().toLowerCase();
        const filterExpr = emailLower
          ? `user_id.eq.${currentUser.id},user_email.ilike.${emailLower}`
          : `user_id.eq.${currentUser.id}`;
        const { data, error } = await supabase
          .from('portal_admin_approvals')
          .select('*')
          .or(filterExpr)
          .maybeSingle();
        if (active && !error) {
          setPortalApprovalRecord(data || null);
        }
      } catch {
        if (active) setPortalApprovalRecord(null);
      }
    };
    loadPortalApproval();
    return () => {
      active = false;
    };
  }, [activeTab, currentUser, isMasterAdmin]);

  const [isTeamManagerModalOpen, setIsTeamManagerModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [mergeTeamDraft, setMergeTeamDraft] = useState(null);
  const [teamAliasVersion, setTeamAliasVersion] = useState(0);
  const [teamManagerSearch, setTeamManagerSearch] = useState('');
  const [isSavingTeam, setIsSavingTeam] = useState(false);
  const [isUploadingTeamLogo, setIsUploadingTeamLogo] = useState(false);
  const [logoCropSource, setLogoCropSource] = useState(null);
  const logoFileInputRef = useRef(null);

  // Modals & Popovers
  const [inspectedScrim, setInspectedScrim] = useState(null);
  const [inspectedPost, setInspectedPost] = useState(null);
  const [isEditScrimModalOpen, setIsEditScrimModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isEditProfileMode, setIsEditProfileMode] = useState(false);
  const [isOrgPopoverOpen, setIsOrgPopoverOpen] = useState(false);
  const [isScorerActionsMenuOpen, setIsScorerActionsMenuOpen] = useState(false);
  const [isPerformanceModalOpen, setIsPerformanceModalOpen] = useState(false);
  const [performanceTeam, setPerformanceTeam] = useState(null);
  const [selectedPerformanceHost, setSelectedPerformanceHost] = useState('ALL');
  const [performanceModalCategory, setPerformanceModalCategory] = useState('ALL');
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [canInstallPwa, setCanInstallPwa] = useState(() => Boolean(typeof window !== 'undefined' && window.__pwaInstallPrompt));
  const [availableBuildId, setAvailableBuildId] = useState('');
  const [dismissedBuildId, setDismissedBuildId] = useState('');
  const isAppUpdateAvailable = Boolean(availableBuildId) && availableBuildId !== dismissedBuildId;
  const [isAppUpdateConfirmOpen, setIsAppUpdateConfirmOpen] = useState(false);
  const [isRefreshingApp, setIsRefreshingApp] = useState(false);
  const [desktopUpdate, setDesktopUpdate] = useState(null);

  useEffect(() => {
    const syncInstallable = () => setCanInstallPwa(Boolean(window.__pwaInstallPrompt));
    const onInstalled = () => setCanInstallPwa(false);
    window.addEventListener('scrimhub-pwa-installable', syncInstallable);
    window.addEventListener('scrimhub-pwa-installed', onInstalled);
    return () => {
      window.removeEventListener('scrimhub-pwa-installable', syncInstallable);
      window.removeEventListener('scrimhub-pwa-installed', onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || typeof window === 'undefined') return;
    const localBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
    let lastCheckedAt = 0;

    const checkLatestVersion = async () => {
      const now = Date.now();
      if (now - lastCheckedAt < 8_000) return;
      lastCheckedAt = now;
      try {
        const res = await fetch(`/version.json?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.buildId && localBuildId && data.buildId !== localBuildId) {
          setAvailableBuildId(data.buildId);
        }
      } catch {
        // Ignore offline/transient network check errors
      }
    };

    const onSwUpdate = () => setAvailableBuildId((prev) => prev || 'sw');
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkLatestVersion();
        navigator.serviceWorker?.getRegistration?.().then((reg) => reg?.update?.()).catch(() => {});
      }
    };
    const onPageShowOrOnline = () => {
      checkLatestVersion();
      navigator.serviceWorker?.getRegistration?.().then((reg) => reg?.update?.()).catch(() => {});
    };

    window.addEventListener('scrimhub-app-update', onSwUpdate);
    window.addEventListener('focus', onFocusOrVisible);
    window.addEventListener('pageshow', onPageShowOrOnline);
    window.addEventListener('online', onPageShowOrOnline);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const startupTimer = window.setTimeout(checkLatestVersion, 4000);
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') checkLatestVersion();
    }, 30_000);

    return () => {
      window.removeEventListener('scrimhub-app-update', onSwUpdate);
      window.removeEventListener('focus', onFocusOrVisible);
      window.removeEventListener('pageshow', onPageShowOrOnline);
      window.removeEventListener('online', onPageShowOrOnline);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearTimeout(startupTimer);
      window.clearInterval(pollTimer);
    };
  }, []);

  useEffect(() => {
    const listen = window.__TAURI__?.event?.listen;
    if (!listen) return undefined;
    let unlistenAvail = null;
    let unlistenProg = null;
    listen('desktop-update-available', (ev) => {
      const payload = ev?.payload;
      if (payload?.version) {
        setDesktopUpdate({
          state: 'available',
          version: payload.version,
          percent: 0,
          error: '',
        });
      }
    }).then((fn) => { unlistenAvail = fn; }).catch(() => {});
    listen('desktop-update-progress', (ev) => {
      const pct = Number(ev?.payload?.percent);
      setDesktopUpdate((prev) =>
        prev
          ? {
              ...prev,
              state: 'downloading',
              percent: Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : prev.percent,
            }
          : prev
      );
    }).then((fn) => { unlistenProg = fn; }).catch(() => {});
    return () => {
      unlistenAvail?.();
      unlistenProg?.();
    };
  }, []);

  const handleDownloadDesktopUpdate = async () => {
    const tauriInvoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    if (!tauriInvoke) return;
    setDesktopUpdate((prev) => (prev ? { ...prev, state: 'downloading', percent: 0, error: '' } : prev));
    try {
      const installedVer = await tauriInvoke('desktop_download_and_install_update');
      setDesktopUpdate({ state: 'ready', version: installedVer || desktopUpdate?.version || '', percent: 100, error: '' });
    } catch (err) {
      setDesktopUpdate((prev) =>
        prev
          ? { ...prev, state: 'error', error: err?.message || String(err || 'Gagal muat turun kemaskini') }
          : { state: 'error', version: '', percent: 0, error: String(err || 'Gagal muat turun kemaskini') }
      );
    }
  };

  const handleRestartDesktopApp = async () => {
    const tauriInvoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    if (!tauriInvoke) return;
    try {
      await tauriInvoke('desktop_restart_app');
    } catch (err) {
      showToast(`Gagal restart: ${err?.message || err}`);
    }
  };

  const handleApplyAppUpdate = async () => {
    setIsRefreshingApp(true);
    try {
      const tauriInvoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
      if (tauriInvoke) {
        try {
          const found = await tauriInvoke('desktop_check_update');
          if (found?.version) {
            setDesktopUpdate({ state: 'available', version: found.version, percent: 0, error: '' });
            setIsRefreshingApp(false);
            return;
          }
          showToast('Versi desktop sudah terkini — menyegarkan profil & UI...');
        } catch (err) {
          console.warn('Desktop updater check note:', err);
        }
      }
      await refreshProfilesFromCloud(true);
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('scrimhub-')).map((k) => window.caches.delete(k)));
      }
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await reg?.update?.();
      await fetch(window.location.href, { cache: 'reload' });
    } catch {
      // Proceed straight to hard reload even if cache API is unavailable
    }
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('_v', Date.now().toString(36));
      window.location.replace(nextUrl.toString());
    } catch {
      window.location.reload();
    }
  };

  const handleInstallPwa = async () => {
    const promptEvent = window.__pwaInstallPrompt;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        window.__pwaInstallPrompt = null;
        setCanInstallPwa(false);
        showToast('SCRIMHUB sedang dipasang sebagai Web App.');
      }
    } catch {
      // ignore cancelled prompt
    }
  };

  // Clear any legacy hardcoded organization entries from localStorage & transient _v cache-bust param
  useEffect(() => {
    try {
      localStorage.removeItem('scrim_hub_user_orgs');
      localStorage.removeItem('scrim_hub_active_org');
      const curUrl = new URL(window.location.href);
      if (curUrl.searchParams.has('_v')) {
        curUrl.searchParams.delete('_v');
        window.history.replaceState(window.history.state, '', curUrl.pathname + curUrl.search + curUrl.hash);
      }
    } catch {
      // ignore
    }
  }, []);

  // Feedback Modal
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState('Bug Report');
  const [feedbackEmail, setFeedbackEmail] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);

  const [searchHostQuery, setSearchHostQuery] = useState('');
  const [homeHofSlide, setHomeHofSlide] = useState(0);
  const [isHomeHofPaused, setIsHomeHofPaused] = useState(false);
  const [isHomeHofInteracting, setIsHomeHofInteracting] = useState(false);
  const [homeContendersCategory, setHomeContendersCategory] = useState('ALL');

  useEffect(() => {
    if (activeTab !== 'playground' || isHomeHofPaused || isHomeHofInteracting) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setTimeout(() => {
      setHomeHofSlide((prev) => (prev === 0 ? 1 : 0));
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [activeTab, isHomeHofPaused, isHomeHofInteracting, homeHofSlide]);

  // User Profile States
  const [profileName, setProfileName] = useState('');
  const [profileContact, setProfileContact] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const avatarDisplaySrc = useMemo(() => {
    if (avatarFile) {
      try {
        return URL.createObjectURL(avatarFile);
      } catch {
        return null;
      }
    }
    return profileAvatarUrl || null;
  }, [avatarFile, profileAvatarUrl]);

  // New Scrim Modal States
  const [newScrimTitle, setNewScrimTitle] = useState('');
  const [newHostName, setNewHostName] = useState('');
  const [newEventType, setNewEventType] = useState('Scrim');
  const [newScrimTier, setNewScrimTier] = useState('Tier 1 (Pro)');
  const [newScrimDesc, setNewScrimDesc] = useState('');
  const [newScrimDate, setNewScrimDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newHostContact, setNewHostContact] = useState('');
  const [logoFile, setLogoFile] = useState(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  const toastTimerRef = useRef(null);
  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const sortScrimsNewest = (list) =>
    [...list].sort((a, b) => {
      const timeA = parseInt(String(a?.id || '').replace(/\D+/g, ''), 10) || 0;
      const timeB = parseInt(String(b?.id || '').replace(/\D+/g, ''), 10) || 0;
      return timeB - timeA;
    });

  const withPromiseTimeout = (promise, ms, timeoutMessage = 'Timeout') =>
    new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(timeoutMessage)), ms);
      Promise.resolve(promise).then(
        (val) => {
          window.clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          window.clearTimeout(timer);
          reject(err);
        }
      );
    });

  const lastScrimSyncRef = useRef(0);
  const refreshScrimsFromCloud = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastScrimSyncRef.current < 90_000) return;
    lastScrimSyncRef.current = now;
    try {
      const { data: scrimData, error } = await supabase
        .from('scrims')
        .select('*')
        .order('date', { ascending: false });
      if (error || !Array.isArray(scrimData)) return;
      const dbIds = new Set(scrimData.map((s) => s.id));
      let nextTopId = '';
      setScrims((prev) => {
        const unsavedDrafts = prev.filter((s) => s?.is_draft && s.id && !dbIds.has(s.id));
        const sorted = sortScrimsNewest([...scrimData, ...unsavedDrafts]);
        nextTopId = sorted[0]?.id || '';
        return sorted;
      });
      if (nextTopId) {
        setSelectedScrimId((prevId) => prevId || nextTopId);
        setAdminSelectedScrimId((prevId) => prevId || nextTopId);
      }
    } catch {
      // Silently ignore transient offline background sync errors
    }
  }, []);

  const lastProfileSyncRef = useRef(0);
  const refreshProfilesFromCloud = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastProfileSyncRef.current < 90_000) return;
    lastProfileSyncRef.current = now;
    try {
      const { data: profileData, error } = await supabase
        .from('profiles')
        .select('*');
      if (!error && Array.isArray(profileData)) {
        setProfiles(profileData);
      }
    } catch {
      // Silently ignore transient offline profile sync errors
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'overlay' || activeTab === 'deck' || activeTab === 'overlay-studio' || activeTab === 'overlay-standings' || activeTab === 'overlay-caster') return undefined;
    const channel = supabase
      .channel('public-scrims-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scrims' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = payload.old?.id;
            if (!deletedId) return;
            setScrims((prev) => prev.filter((s) => s.id !== deletedId));
            return;
          }
          const row = payload.new;
          if (!row?.id) return;
          setScrims((prev) => sortScrimsNewest([row, ...prev.filter((s) => s.id !== row.id)]));
          setSelectedScrimId((prevId) => prevId || row.id);
          setAdminSelectedScrimId((prevId) => prevId || row.id);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = payload.old?.id;
            if (!deletedId) return;
            setProfiles((prev) => prev.filter((p) => p.id !== deletedId));
            return;
          }
          const row = payload.new;
          if (!row?.id) return;
          setProfiles((prev) => [row, ...prev.filter((p) => p.id !== row.id)]);
        }
      )
      .subscribe();

    const onVisibleOrFocused = () => {
      if (document.visibilityState === 'visible') {
        refreshScrimsFromCloud();
        refreshProfilesFromCloud();
      }
    };
    window.addEventListener('focus', onVisibleOrFocused);
    document.addEventListener('visibilitychange', onVisibleOrFocused);

    return () => {
      window.removeEventListener('focus', onVisibleOrFocused);
      document.removeEventListener('visibilitychange', onVisibleOrFocused);
      supabase.removeChannel(channel);
    };
  }, [activeTab, refreshScrimsFromCloud, refreshProfilesFromCloud]);

  useEffect(() => {
    if (activeTab === 'history' || activeTab === 'leaderboard') {
      refreshScrimsFromCloud();
    } else if (activeTab === 'hosts') {
      refreshProfilesFromCloud();
    }
  }, [activeTab, refreshScrimsFromCloud, refreshProfilesFromCloud]);

  const hasBootedScrimHubCloudRef = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
      setIsPasswordRecoveryModalOpen(true);
    }

    const isObsMode =
      typeof window !== 'undefined' &&
      window.location.pathname.startsWith('/overlay-studio') &&
      new URLSearchParams(window.location.search).get('obs') === '1';

    let isMounted = true;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setCurrentUser(u);
      setIsAuthChecking(false);
      if (event === 'PASSWORD_RECOVERY') {
        setIsAuthModalOpen(false);
        setIsPasswordRecoveryModalOpen(true);
      } else if (event === 'SIGNED_IN' && u) {
        setIsAuthModalOpen(false);
        setIsForgotPasswordMode(false);
        let restoredOverlayReturn = false;
        try {
          const pendingOverlayUrl = window.localStorage.getItem('scrimhub:post-auth-overlay-url');
          if (pendingOverlayUrl) {
            window.localStorage.removeItem('scrimhub:post-auth-overlay-url');
            if (pendingOverlayUrl.startsWith('/overlay-studio') || pendingOverlayUrl === '/') {
              window.history.replaceState({ tab: 'overlay-studio' }, '', '/overlay-studio');
              setActiveTab('overlay-studio');
              restoredOverlayReturn = true;
            }
          }
        } catch {}
        if (
          !restoredOverlayReturn &&
          window.location.pathname !== '/overlay' &&
          window.location.pathname !== '/deck' &&
          window.location.pathname.startsWith('/overlay-studio') === false &&
          window.location.pathname.startsWith('/overlay-standings') === false &&
          window.location.pathname.startsWith('/overlay-caster') === false
        ) {
          refreshProfilesFromCloud();
        }
      }
      if (!u || event === 'SIGNED_OUT') {
        setProfileName('');
        setProfileContact('');
        setProfileBio('');
        setProfileAvatarUrl('');
        setAvatarFile(null);
        setNewHostName('');
        setNewHostContact('');
        setNewScrimTitle('');
        setAdminSelectedScrimId('');
        setIsOrgPopoverOpen(false);
        setIsProfileModalOpen(false);
        setIsChangePasswordOpen(false);
      }
    });

    async function initAuthSession() {
      if (isObsMode) {
        if (isMounted) setIsAuthChecking(false);
        return;
      }
      try {
        const { data: { session } } = await withPromiseTimeout(
          supabase.auth.getSession(),
          2500,
          'Semakan sesi lambat'
        );
        if (!isMounted) return;
        const user = session?.user || null;
        setCurrentUser(user);
        if (user && session) {
          const acc = {
            id: user.id,
            email: user.email,
            name: user.email.split('@')[0],
            avatarUrl: '',
            session: {
              access_token: session.access_token,
              refresh_token: session.refresh_token
            },
            lastActive: Date.now()
          };
          setSavedAccounts(prev => {
            const idx = prev.findIndex(a => a.email.toLowerCase() === acc.email.toLowerCase());
            let nextList;
            if (idx !== -1) {
              nextList = [...prev];
              nextList[idx] = { ...prev[idx], session: acc.session, lastActive: Date.now() };
            } else {
              nextList = [acc, ...prev];
            }
            try {
              localStorage.setItem('pubg_saved_accounts', JSON.stringify(nextList));
            } catch {}
            return nextList;
          });
        }
      } catch (err) {
        console.warn('Auth session check note:', err);
      } finally {
        if (isMounted) setIsAuthChecking(false);
      }
    }

    initAuthSession();
    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [refreshProfilesFromCloud]);

  useEffect(() => {
    if (activeTab === 'overlay' || activeTab === 'deck' || activeTab === 'overlay-studio' || activeTab === 'overlay-standings' || activeTab === 'overlay-caster' || hasBootedScrimHubCloudRef.current) return undefined;
    hasBootedScrimHubCloudRef.current = true;

    let isMounted = true;
    let localSavedScrims = [];
    try {
      const rawTeams = localStorage.getItem('pubg_hub_custom_teams');
      if (rawTeams) {
        const parsedTeams = JSON.parse(rawTeams);
        if (Array.isArray(parsedTeams) && parsedTeams.length > 0) {
          setTeams(parsedTeams);
        }
      }
    } catch {}
    try {
      const rawLocal = localStorage.getItem('pubg_hub_saved_scrims');
      if (rawLocal) {
        const parsedLocal = JSON.parse(rawLocal);
        if (Array.isArray(parsedLocal) && parsedLocal.length > 0) {
          localSavedScrims = parsedLocal;
          const cachedSorted = sortScrimsNewest(parsedLocal);
          setScrims(cachedSorted);
          setSelectedScrimId((prevId) => prevId || cachedSorted[0].id);
          setAdminSelectedScrimId((prevId) => prevId || cachedSorted[0].id);
          setIsDataLoading(false);
        }
      }
    } catch (e) {
      console.warn('Failed to read local saved scrims:', e);
    }

    async function loadScrimHubCloudData() {
      try {
        const [teamsRes, scrimsRes, postsRes, profilesRes] = await withPromiseTimeout(
          Promise.allSettled([
            supabase.from('teams').select('*').order('name', { ascending: true }),
            supabase.from('scrims').select('*').order('date', { ascending: false }),
            supabase.from('posts').select('*').order('created_at', { ascending: false }).limit(60),
            supabase.from('profiles').select('*')
          ]),
          10000,
          'Pangkalan data lambat membalas'
        );

        if (!isMounted) return;

        const teamsData = teamsRes.status === 'fulfilled' ? teamsRes.value?.data : null;
        if (teamsData && teamsData.length > 0) {
          setTeams(() => {
            const map = new Map(teamsData.map(t => [(t.name || '').trim().toLowerCase(), t]));
            try {
              const raw = localStorage.getItem('pubg_hub_custom_teams');
              if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                  parsed.forEach(pt => {
                    if (pt && pt.name) {
                      const key = pt.name.trim().toLowerCase();
                      const existing = map.get(key);
                      // Cloud (existing) must win; only keep local entry if missing in Cloud or Cloud lacks a logo
                      if (!existing) {
                        map.set(key, pt);
                      } else {
                        map.set(key, {
                          ...pt,
                          ...existing,
                          logo_url: existing.logo_url || pt.logo_url || null,
                          tag: existing.tag || pt.tag
                        });
                      }
                    }
                  });
                }
              }
            } catch {}
            const mergedTeams = Array.from(map.values());
            try {
              localStorage.setItem('pubg_hub_custom_teams', JSON.stringify(mergedTeams));
            } catch {}
            return mergedTeams;
          });
        }

        const scrimData = scrimsRes.status === 'fulfilled' ? scrimsRes.value?.data : null;
        if (Array.isArray(scrimData)) {
          lastScrimSyncRef.current = Date.now();
          const dbIds = new Set(scrimData.map((s) => s.id));
          const mergedScrims = [
            ...scrimData,
            ...localSavedScrims.filter((s) => s && s.id && !dbIds.has(s.id))
          ];
          if (mergedScrims.length > 0) {
            const sorted = sortScrimsNewest(mergedScrims);
            setScrims(sorted);
            setSelectedScrimId((prevId) => prevId || sorted[0].id);
            setAdminSelectedScrimId((prevId) => prevId || sorted[0].id);
          }
        }

        const postData = postsRes.status === 'fulfilled' ? postsRes.value?.data : null;
        if (postData && postData.length > 0) {
          setPosts(postData);
        }

        const profileData = profilesRes.status === 'fulfilled' ? profilesRes.value?.data : null;
        if (profileData) {
          lastProfileSyncRef.current = Date.now();
          setProfiles(profileData);
        }
      } catch (err) {
        console.warn('Initial cloud sync timeout/note:', err);
      } finally {
        if (isMounted) setIsDataLoading(false);
      }
    }

    loadScrimHubCloudData();
    return () => {
      isMounted = false;
    };
  }, [activeTab]);

  const persistSignedInSession = async (data) => {
    if (!data?.user) return;
    setCurrentUser(data.user);
    showToast('Welcome back, ' + data.user.email);
    setAuthPassword('');
    setIsAuthModalOpen(false);
    refreshProfilesFromCloud();
    if (data.session) {
      const acc = {
        id: data.user.id,
        email: data.user.email,
        name: data.user.user_metadata?.full_name || data.user.email.split('@')[0],
        avatarUrl: data.user.user_metadata?.avatar_url || '',
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token
        },
        lastActive: Date.now()
      };
      setSavedAccounts(prev => {
        const filtered = prev.filter(a => a.email.toLowerCase() !== acc.email.toLowerCase());
        const nextList = [acc, ...filtered];
        try {
          localStorage.setItem('pubg_saved_accounts', JSON.stringify(nextList));
        } catch {}
        return nextList;
      });
    }
    if (pendingCloudSync) {
      await syncMatchToCloud(data.user, playgroundSession);
    }
  };

  const handleGoogleIdTokenLogin = async (credential, rawNonce) => {
    if (!credential) return;
    setIsGoogleAuthLoading(true);
    try {
      const { data, error } = await withPromiseTimeout(
        supabase.auth.signInWithIdToken({
          provider: 'google',
          token: credential,
          nonce: rawNonce
        }),
        15000,
        'Pelayan Supabase lambat membalas. Cuba sebentar lagi.'
      );
      if (error) {
        showToast('Log masuk Google gagal: ' + error.message);
      } else {
        await persistSignedInSession(data);
      }
    } catch (err) {
      showToast('Log masuk Google gagal: ' + (err?.message || 'Ralat rangkaian'));
    } finally {
      setIsGoogleAuthLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setIsGoogleAuthLoading(true);
    try {
      const isOnOverlayStudio =
        typeof window !== 'undefined' && window.location.pathname.startsWith('/overlay-studio');
      if (isOnOverlayStudio) {
        try {
          window.localStorage.setItem(
            'scrimhub:post-auth-overlay-url',
            window.location.pathname + window.location.search
          );
        } catch {}
      }
      const { error } = await withPromiseTimeout(
        supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: isOnOverlayStudio ? window.location.href : window.location.origin
          }
        }),
        12000,
        'Pelayan Supabase lambat membalas. Cuba sebentar lagi.'
      );
      if (error) {
        const msg = String(error.message || '');
        if (/not enabled|unsupported provider/i.test(msg)) {
          showToast('Google/Gmail OAuth belum diaktifkan di Supabase Auth Dashboard (Providers -> Google).');
        } else {
          showToast('Log masuk Google gagal: ' + msg);
        }
      }
    } catch (err) {
      showToast('Log masuk Google gagal: ' + (err?.message || 'Ralat rangkaian'));
    } finally {
      setIsGoogleAuthLoading(false);
    }
  };

  const handleUpdateAccountPassword = async ({ nextPassword, confirmPassword, onSuccess, setBusy }) => {
    if (!nextPassword || nextPassword.length < 8) {
      showToast('Password baru mestilah sekurang-kurangnya 8 aksara.');
      return;
    }
    if (nextPassword !== confirmPassword) {
      showToast('Pengesahan password baru tidak sepadan.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: nextPassword });
      if (error) {
        showToast('Tukar password gagal: ' + error.message);
      } else {
        showToast('Password akaun berjaya dikemaskini!');
        onSuccess?.();
      }
    } catch (err) {
      showToast('Tukar password gagal: ' + (err?.message || 'Ralat rangkaian'));
    } finally {
      setBusy(false);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showToast('Masukkan alamat email yang sah.');
      return;
    }

    if (isForgotPasswordMode) {
      setAuthLoading(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: window.location.origin
        });
        if (error) {
          showToast('Reset password gagal: ' + error.message);
        } else {
          showToast(`Link reset password dihantar ke ${cleanEmail}. Semak Inbox atau Spam.`);
          setIsForgotPasswordMode(false);
        }
      } catch (err) {
        showToast('Reset password gagal: ' + (err?.message || 'Ralat rangkaian'));
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    if (isRegisterMode && authPassword.length < 8) {
      showToast('Password mestilah sekurang-kurangnya 8 aksara.');
      return;
    }
    setAuthLoading(true);
    try {
      if (isRegisterMode) {
        const { data, error } = await withPromiseTimeout(
          supabase.auth.signUp({
            email: cleanEmail,
            password: authPassword
          }),
          15000,
          'Pelayan Supabase lambat membalas. Cuba sebentar lagi.'
        );

        if (error) {
          showToast('Daftar gagal: ' + error.message);
        } else {
          showToast('Akaun siap! Boleh log masuk sekarang.');
          setIsRegisterMode(false);
          refreshProfilesFromCloud();
          if (data?.user) {
            setCurrentUser(data.user);
            setIsAuthModalOpen(false);
            if (pendingCloudSync) {
              await syncMatchToCloud(data.user, playgroundSession);
            }
          }
        }
      } else {
        const { data, error } = await withPromiseTimeout(
          supabase.auth.signInWithPassword({
            email: cleanEmail,
            password: authPassword
          }),
          15000,
          'Pelayan Supabase lambat membalas. Cuba sebentar lagi.'
        );

        if (error) {
          showToast('Log masuk gagal: ' + error.message);
        } else {
          await persistSignedInSession(data);
        }
      }
    } catch (err) {
      showToast('Log masuk gagal: ' + (err?.message || 'Ralat rangkaian'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSwitchAccount = async (targetAccount) => {
    if (!targetAccount) return;
    if (currentUser?.email?.toLowerCase() === targetAccount.email?.toLowerCase()) {
      setIsOrgPopoverOpen(false);
      return;
    }
    if (!targetAccount.session?.access_token || !targetAccount.session?.refresh_token) {
      setAuthEmail(targetAccount.email || '');
      setAuthPassword('');
      setIsAuthModalOpen(true);
      setIsOrgPopoverOpen(false);
      return;
    }
    setIsOrgPopoverOpen(false);
    showToast(`Tukar ke ${targetAccount.name || targetAccount.email}...`);
    try {
      const { data, error } = await supabase.auth.setSession({
        access_token: targetAccount.session.access_token,
        refresh_token: targetAccount.session.refresh_token
      });
      if (error) {
        showToast('Sesi dah expired. Log masuk semula.');
        setAuthEmail(targetAccount.email);
        setAuthPassword('');
        setIsAuthModalOpen(true);
      } else if (data?.user) {
        setCurrentUser(data.user);
        showToast(`Dah tukar ke ${targetAccount.name || data.user.email}`);
      }
    } catch (err) {
      showToast('Error tukar akaun: ' + err.message);
    }
  };

  const handleRemoveSavedAccount = (e, emailToRemove) => {
    e.stopPropagation();
    const nextList = savedAccounts.filter(a => a.email.toLowerCase() !== emailToRemove.toLowerCase());
    setSavedAccounts(nextList);
    try {
      localStorage.setItem('pubg_saved_accounts', JSON.stringify(nextList));
    } catch {}
    showToast(`${emailToRemove} dibuang dari device ni.`);
    if (currentUser?.email?.toLowerCase() === emailToRemove.toLowerCase()) {
      handleLogout();
    }
  };

  const handleLogout = async () => {
    const loggedOutEmail = currentUser?.email?.toLowerCase();
    await supabase.auth.signOut();
    if (loggedOutEmail) {
      setSavedAccounts(prev => {
        const sanitized = prev.map(a =>
          a.email?.toLowerCase() === loggedOutEmail ? { ...a, session: null } : a
        );
        try {
          localStorage.setItem('pubg_saved_accounts', JSON.stringify(sanitized));
        } catch {}
        return sanitized;
      });
    }
    setCurrentUser(null);
    setProfileName('');
    setProfileContact('');
    setProfileBio('');
    setProfileAvatarUrl('');
    setAvatarFile(null);
    setNewHostName('');
    setNewHostContact('');
    setNewScrimTitle('');
    setAdminSelectedScrimId('');
    showToast('Dah log keluar.');
  };

  const isUserOwnScrim = useCallback((scrim) => {
    if (!currentUser || !scrim) return false;
    const isOwner = scrim.created_by === currentUser.id || scrim.created_by === currentUser.email;
    const isCoHost = Array.isArray(scrim.co_hosts) && scrim.co_hosts.includes(currentUser.id);
    return isOwner || isCoHost;
  }, [currentUser]);

  const isAuthorizedAdmin = useCallback((scrim) => {
    if (!currentUser || !scrim) return false;
    if (currentUser.email && currentUser.email.trim().toLowerCase() === MASTER_ADMIN_EMAIL) {
      return true;
    }
    return isUserOwnScrim(scrim);
  }, [currentUser, isUserOwnScrim]);

  const adminHostedScrims = useMemo(() => {
    if (!currentUser) return [];
    return scrims.filter(s => isAuthorizedAdmin(s));
  }, [scrims, currentUser, isAuthorizedAdmin]);

  const portalAuthorizedScrims = useMemo(() => {
    return adminHostedScrims.filter((s) => Boolean(s.portal_enabled));
  }, [adminHostedScrims]);

  const userPendingScrimCount = useMemo(() => {
    if (!currentUser) return 0;
    return scrims.filter((s) => s && !s.is_finished && isUserOwnScrim(s)).length;
  }, [scrims, currentUser, isUserOwnScrim]);

  const formattedDateJoined = useMemo(() => {
    if (currentUser?.created_at) {
      try {
        const d = new Date(currentUser.created_at);
        if (!isNaN(d.getTime())) {
          return `Joined ${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
        }
      } catch {
        // ignore
      }
    }
    return 'Joined Aug 2026';
  }, [currentUser]);

  const primaryAccountName = useMemo(() => {
    return profileName || (currentUser?.email ? currentUser.email.split('@')[0] : 'Host Admin');
  }, [profileName, currentUser]);

  const activeOrganizationName = primaryAccountName;

  useEffect(() => {
    if (adminHostedScrims.length > 0 && !adminHostedScrims.some(s => s.id === adminSelectedScrimId)) {
      setAdminSelectedScrimId(adminHostedScrims[0].id);
    }
  }, [adminHostedScrims, adminSelectedScrimId]);

  const fallbackDraftScrim = useMemo(() => {
    if (!currentUser) return null;
    const hostDisplayName = profileName || (currentUser?.email ? currentUser.email.split('@')[0] : 'Host Admin');
    const defaultMatches = PLAYGROUND_DEFAULT_MAPS.map((mapName, mIdx) => ({
      matchNo: mIdx + 1,
      map: mapName,
      results: []
    }));
    return {
      id: 'scrim_draft_' + currentUser.id,
      title: 'Official Scrim - Session 1',
      event_type: 'Scrim',
      tier: 'Tier 1 (Pro)',
      description: 'Official PUBG Mobile Scrim Session.',
      date: new Date().toISOString().split('T')[0],
      logo_url: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=400&q=80',
      host_name: hostDisplayName,
      host_contact: profileContact || '',
      total_matches: defaultMatches.length,
      matches: defaultMatches,
      created_by: currentUser.id,
      co_hosts: [],
      claim_token: 'token_' + (currentUser.id ? currentUser.id.slice(0, 8) : 'admin'),
      is_finished: false,
      is_draft: true
    };
  }, [currentUser, profileName, profileContact]);

  const activeAdminScrim = useMemo(() => {
    const found = adminHostedScrims.find(s => s.id === adminSelectedScrimId);
    if (found) return found;
    if (adminHostedScrims.length > 0) return adminHostedScrims[0];
    return fallbackDraftScrim;
  }, [adminHostedScrims, adminSelectedScrimId, fallbackDraftScrim]);

  // Normalized reactive matches array for activeAdminScrim
  const adminMatchesList = useMemo(() => {
    if (!activeAdminScrim) return [];
    if (Array.isArray(activeAdminScrim.matches) && activeAdminScrim.matches.length > 0) {
      return activeAdminScrim.matches;
    }
    const count = (activeAdminScrim.total_matches && activeAdminScrim.total_matches > 0) ? activeAdminScrim.total_matches : 5;
    return Array.from({ length: count }, (_, mIdx) => ({
      matchNo: mIdx + 1,
      map: PLAYGROUND_DEFAULT_MAPS[mIdx % 5] || 'Erangel',
      results: []
    }));
  }, [activeAdminScrim]);

  const adminMatchCount = adminMatchesList.length;

  useEffect(() => {
    if (adminMatchCount > 0 && selectedMatchIdx >= adminMatchCount) {
      setSelectedMatchIdx(adminMatchCount - 1);
    }
  }, [adminMatchCount, selectedMatchIdx]);

  const toCloudScrimPayload = (scrim) => {
    if (!scrim) return scrim;
    const { is_draft: _omitDraft, ...cloudPayload } = scrim;
    return cloudPayload;
  };

  const handleQuickNewSession = useCallback(async () => {
    if (!currentUser) return;
    const hostDisplayName = profileName || (currentUser?.email ? currentUser.email.split('@')[0] : 'Host Admin');
    const sessionNum = adminHostedScrims.length + 1;
    const defaultMatches = PLAYGROUND_DEFAULT_MAPS.map((mapName, mIdx) => ({
      matchNo: mIdx + 1,
      map: mapName,
      results: []
    }));
    const newSession = {
      id: 'scrim_' + Date.now(),
      title: `Official Scrim - Session ${sessionNum}`,
      event_type: 'Scrim',
      portal_enabled: false,
      tier: 'Tier 1 (Pro)',
      description: 'Official PUBG Mobile Scrim Session.',
      date: new Date().toISOString().split('T')[0],
      logo_url: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=400&q=80',
      host_name: hostDisplayName,
      host_contact: profileContact || '',
      total_matches: defaultMatches.length,
      matches: defaultMatches,
      created_by: currentUser.id,
      co_hosts: [],
      claim_token: generateSecureToken('token_'),
      is_finished: false
    };
    setScrims(prev => [{ ...newSession, is_draft: true }, ...prev]);
    setAdminSelectedScrimId(newSession.id);
    setSelectedScrimId(newSession.id);
    setSelectedMatchIdx(0);
    setInputMap('Erangel');
    setScorerSlotQuery('');
    setMatchSlots(Array.from({ length: 16 }, (_, idx) => ({
      slot: idx + 1,
      teamId: '',
      teamName: '',
      tag: '',
      players: '',
      placement: '',
      kills: 0,
      placePts: 0,
      totalPts: 0,
      wwcd: false
    })));

    try {
      const { error } = await supabase.from('scrims').insert([newSession]);
      if (error) {
        showToast(`Sesi "${newSession.title}" lokal sahaja (Cloud sync gagal: ${error.message})`);
      } else {
        setScrims(prev => prev.map(s => (s.id === newSession.id ? newSession : s)));
        showToast(`Sesi baru "${newSession.title}" siap & sync ke Cloud (Pending)!`);
      }
    } catch (err) {
      showToast(`Sesi "${newSession.title}" lokal sahaja (${err?.message || 'offline'})`);
    }
  }, [currentUser, profileName, profileContact, adminHostedScrims.length]);

  const profilesRef = useRef(profiles);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

  useEffect(() => {
    let isMounted = true;
    const activeUserId = currentUser?.id || '';

    async function syncUserProfile() {
      if (!activeUserId) {
        setProfileName('');
        setProfileContact('');
        setProfileBio('');
        setProfileAvatarUrl('');
        setAvatarFile(null);
        return;
      }

      const cached = profilesRef.current.find(p => p.id === activeUserId);
      if (cached) {
        setProfileName(cached.display_name || '');
        setProfileContact(cached.contact || '');
        setProfileBio(cached.bio || '');
        setProfileAvatarUrl(cached.avatar_url || '');
      }

      try {
        const { data: userProf } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', activeUserId)
          .maybeSingle();

        if (isMounted) {
          if (userProf) {
            setProfileName(userProf.display_name || '');
            setProfileContact(userProf.contact || '');
            setProfileBio(userProf.bio || '');
            setProfileAvatarUrl(userProf.avatar_url || '');
            setProfiles(prev => {
              const filtered = prev.filter(p => p.id !== userProf.id);
              return [...filtered, userProf];
            });
          } else if (!cached) {
            setProfileName('');
            setProfileContact('');
            setProfileBio('');
            setProfileAvatarUrl('');
          }
        }
      } catch (err) {
        console.error('Error fetching user profile:', err);
      }
    }

    syncUserProfile();

    return () => {
      isMounted = false;
    };
  }, [currentUser?.id]);

  const toggleEditProfileMode = useCallback(() => {
    setIsEditProfileMode((prev) => {
      const next = !prev;
      if (next) {
        setTimeout(() => {
          document.getElementById('profile-drawer-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
        }, 50);
      }
      return next;
    });
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!currentUser) return;

    try {
      setIsSavingProfile(true);
      let newAvatarUrl = profileAvatarUrl;

      if (avatarFile) {
        newAvatarUrl = await uploadMediaToSupabase(avatarFile, 'avatars');
      }

      const payload = {
        id: currentUser.id,
        display_name: sanitizeTextInput(profileName, 60) || currentUser.email.split('@')[0],
        contact: sanitizeTextInput(profileContact, 120),
        bio: sanitizeTextInput(profileBio, 400),
        avatar_url: safeMediaUrl(newAvatarUrl),
        updated_at: new Date().toISOString()
      };

      const { error } = await supabase.from('profiles').upsert(payload, { onConflict: 'id' });

      if (error) {
        showToast('Profile error: ' + error.message);
      } else {
        setProfiles(prev => {
          const filtered = prev.filter(p => p.id !== currentUser.id);
          return [...filtered, payload];
        });
        setProfileName(payload.display_name);
        setProfileContact(payload.contact);
        setProfileBio(payload.bio);
        setProfileAvatarUrl(newAvatarUrl);
        setAvatarFile(null);
        setIsEditProfileMode(false);
        setIsProfileModalOpen(false);
        showToast('Profile dah update!');
      }
    } catch (err) {
      showToast('Tak dapat upload gambar: ' + err.message);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    const cleanMessage = sanitizeTextInput(feedbackMessage, 1500);
    if (!cleanMessage) return;

    try {
      setIsSendingFeedback(true);
      const payload = {
        id: generateSecureToken('fb_'),
        user_email: sanitizeTextInput(feedbackEmail, 120) || currentUser?.email || 'Anonymous Public User',
        category: sanitizeTextInput(feedbackCategory, 40) || 'General',
        message: cleanMessage,
        created_at: new Date().toISOString()
      };

      const { error } = await supabase.from('feedbacks').insert([payload]);

      if (error) {
        showToast('Error: ' + error.message);
      } else {
        showToast('Feedback dah hantar ke ry.khor. Thank you!');
        setFeedbackMessage('');
        setIsFeedbackModalOpen(false);
      }
    } catch (err) {
      showToast('Tak dapat hantar: ' + err.message);
    } finally {
      setIsSendingFeedback(false);
    }
  };

  const [editTargetScrim, setEditTargetScrim] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editHostName, setEditHostName] = useState('');
  const [editEventType, setEditEventType] = useState('Scrim');
  const [editTier, setEditTier] = useState('Tier 1 (Pro)');
  const [editDate, setEditDate] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editLogoFile, setEditLogoFile] = useState(null);
  const [editRemoveLogo, setEditRemoveLogo] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const lastHydratedScrimIdRef = useRef('');

  useEffect(() => {
    const activeScrimId = activeAdminScrim?.id || '';
    const isSameScrim = Boolean(activeScrimId && lastHydratedScrimIdRef.current === activeScrimId);
    lastHydratedScrimIdRef.current = activeScrimId;

    if (activeAdminScrim && activeAdminScrim.matches && activeAdminScrim.matches[selectedMatchIdx]) {
      const saved = activeAdminScrim.matches[selectedMatchIdx];
      setInputMap(saved.map || PLAYGROUND_DEFAULT_MAPS[selectedMatchIdx % 5] || 'Erangel');
      if (saved.results && saved.results.length > 0) {
        const bySlot = new Map();
        saved.results.forEach((r, i) => {
          const sNum = Number(r?.slot) || (i + 1);
          bySlot.set(sNum, r);
        });
        const slotCeiling = Math.min(25, Math.max(16, saved.results.length, ...bySlot.keys()));
        setMatchSlots(
          Array.from({ length: slotCeiling }, (_, i) => {
            const slotNo = i + 1;
            const r = bySlot.get(slotNo);
            return {
              slot: slotNo,
              teamId: r?.teamId || '',
              teamName: r?.teamName || '',
              tag: r?.tag || '',
              players: r?.players || '',
              placement: r && r.placement !== undefined && r.placement !== null && r.placement !== '' ? r.placement : '',
              kills: Number(r?.kills) || 0,
              placePts: Number(r?.placePts) || 0,
              totalPts: Number(r?.totalPts) || 0,
              wwcd: Boolean(r?.wwcd || Number(r?.placement) === 1)
            };
          })
        );
        return;
      }
    } else {
      setInputMap(PLAYGROUND_DEFAULT_MAPS[selectedMatchIdx % 5] || 'Erangel');
    }

    const seedResults =
      activeAdminScrim?.matches?.find((m) => Array.isArray(m?.results) && m.results.length > 0)?.results || [];
    const seedBySlot = new Map();
    seedResults.forEach((r, i) => {
      const sNum = Number(r?.slot) || (i + 1);
      seedBySlot.set(sNum, r);
    });
    const maxSeedSlot = seedBySlot.size > 0 ? Math.max(...seedBySlot.keys()) : 16;

    setMatchSlots(prev => {
      const currentCount = isSameScrim
        ? Math.min(25, Math.max(16, prev.length || 16, maxSeedSlot))
        : Math.min(25, Math.max(16, maxSeedSlot));
      const prevHasAnyTeam = isSameScrim && prev.some((s) => Boolean(s?.teamName?.trim() || s?.players?.trim()));

      return Array.from({ length: currentCount }, (_, idx) => {
        const slotNo = idx + 1;
        const source = prevHasAnyTeam ? prev[idx] : seedBySlot.get(slotNo);
        return {
          slot: slotNo,
          teamId: source?.teamId || '',
          teamName: source?.teamName || '',
          tag: source?.tag || '',
          players: source?.players || '',
          placement: '',
          kills: 0,
          placePts: 0,
          totalPts: 0,
          wwcd: false
        };
      });
    });
  }, [activeAdminScrim, selectedMatchIdx]);

  // Rekod Scrim: paparkan sesi milik user sendiri/co-host, manakala Master Admin (syahmi3122973@gmail.com) akses semua rekod
  const filteredScrims = useMemo(() => {
    if (!currentUser) return [];
    return scrims.filter(s => {
      if (!isAuthorizedAdmin(s)) return false;
      const matchTier = tierFilter === 'All' || s.tier === tierFilter;
      const matchType = leaderboardEventTypeFilter === 'All' || (s.event_type || 'Scrim') === leaderboardEventTypeFilter;
      const matchStatus =
        historyStatusFilter === 'ALL'
          ? true
          : historyStatusFilter === 'Completed'
          ? Boolean(s.is_finished)
          : !s.is_finished;
      const q = searchScrimQuery.toLowerCase();
      const matchSearch =
        !q ||
        s.title.toLowerCase().includes(q) ||
        (s.tier && s.tier.toLowerCase().includes(q)) ||
        (s.host_name && s.host_name.toLowerCase().includes(q));
      return matchTier && matchType && matchStatus && matchSearch;
    });
  }, [scrims, currentUser, isAuthorizedAdmin, tierFilter, leaderboardEventTypeFilter, historyStatusFilter, searchScrimQuery]);

  const activePublicScrim = useMemo(() => {
    if (!filteredScrims.length) return null;
    return filteredScrims.find(s => s.id === selectedScrimId) || filteredScrims[0] || null;
  }, [filteredScrims, selectedScrimId]);

  useEffect(() => {
    if (filteredScrims.length > 0 && !filteredScrims.some(s => s.id === selectedScrimId)) {
      setSelectedScrimId(filteredScrims[0].id);
    }
  }, [filteredScrims, selectedScrimId]);

  const handleDeleteScrim = async (scrimId) => {
    if (!currentUser) return;
    const target = scrims.find(s => s.id === scrimId);
    if (!target || !isAuthorizedAdmin(target)) {
      showToast('Awak tak ada akses untuk padam sesi ni.');
      return;
    }

    if (!window.confirm(`Confirm nak padam "${target.title}"? Semua rekod match akan hilang sekali.`)) {
      return;
    }

    try {
      const { error } = await supabase.from('scrims').delete().eq('id', scrimId);
      if (error) throw error;

      try {
        const rawLocal = localStorage.getItem('pubg_hub_saved_scrims');
        if (rawLocal) {
          const parsedLocal = JSON.parse(rawLocal);
          if (Array.isArray(parsedLocal)) {
            localStorage.setItem(
              'pubg_hub_saved_scrims',
              JSON.stringify(parsedLocal.filter((s) => s && s.id !== scrimId))
            );
          }
        }
      } catch {
        // ignore localStorage cleanup errors
      }

      const updated = scrims.filter(s => s.id !== scrimId);
      setScrims(updated);

      if (adminSelectedScrimId === scrimId) {
        setAdminSelectedScrimId(updated[0]?.id || '');
      }
      if (selectedScrimId === scrimId) {
        setSelectedScrimId(updated[0]?.id || '');
      }

      showToast('Sesi dah padam.');
    } catch (err) {
      showToast('Tak dapat padam sesi: ' + err.message);
    }
  };

  const openEditScrimModal = (scrimOverride = null) => {
    const targetScrim = scrimOverride && scrimOverride.id ? scrimOverride : activeAdminScrim;
    if (!targetScrim) return;
    if (!isAuthorizedAdmin(targetScrim)) {
      showToast('Host sesi ini sahaja boleh edit info.');
      return;
    }
    setEditTargetScrim(targetScrim);
    setEditTitle(targetScrim.title || '');
    setEditHostName(targetScrim.host_name || '');
    setEditEventType(targetScrim.event_type || 'Scrim');
    setEditTier(targetScrim.tier || 'Tier 1 (Pro)');
    setEditDate(targetScrim.date || new Date().toISOString().split('T')[0]);
    setEditDesc(targetScrim.description || '');
    setEditContact(targetScrim.host_contact || '');
    setEditLogoFile(null);
    setEditRemoveLogo(false);
    setIsEditScrimModalOpen(true);
  };

  const handleUpdateScrimSettings = async (e) => {
    e.preventDefault();
    const editingScrim = editTargetScrim || activeAdminScrim;
    if (!editingScrim || !isAuthorizedAdmin(editingScrim)) {
      showToast('Akses tak dibenarkan.');
      return;
    }

    try {
      setIsSavingEdit(true);
      let updatedLogoUrl = editingScrim.logo_url;

      if (editLogoFile) {
        updatedLogoUrl = await uploadMediaToSupabase(editLogoFile, 'logos');
      } else if (editRemoveLogo) {
        updatedLogoUrl = '';
      }

      const updatedData = {
        title: sanitizeTextInput(editTitle, 120),
        host_name: sanitizeTextInput(editHostName, 80) || editingScrim.host_name || 'Tournament Organizer',
        event_type: editEventType === 'Tour' ? 'Tour' : 'Scrim',
        tier: sanitizeTextInput(editTier, 40) || 'Tier 1 (Pro)',
        date: editDate || editingScrim.date || new Date().toISOString().split('T')[0],
        description: sanitizeTextInput(editDesc, 400),
        host_contact: sanitizeTextInput(editContact, 120),
        logo_url: safeMediaUrl(updatedLogoUrl)
      };

      const { error } = await supabase
        .from('scrims')
        .update(updatedData)
        .eq('id', editingScrim.id);

      if (error) {
        showToast('Update gagal: ' + error.message);
      } else {
        const merged = { ...editingScrim, ...updatedData };
        setScrims(prev => {
          const exists = prev.some(s => s.id === editingScrim.id);
          if (exists) {
            return prev.map(s => s.id === editingScrim.id ? merged : s);
          } else {
            return [merged, ...prev];
          }
        });
        try {
          const rawLocal = localStorage.getItem('pubg_hub_saved_scrims');
          if (rawLocal) {
            const parsedLocal = JSON.parse(rawLocal);
            if (Array.isArray(parsedLocal) && parsedLocal.some((s) => s && s.id === editingScrim.id)) {
              localStorage.setItem(
                'pubg_hub_saved_scrims',
                JSON.stringify(parsedLocal.map((s) => (s && s.id === editingScrim.id ? merged : s)))
              );
            }
          }
        } catch {
          // ignore localStorage sync errors
        }
        setInspectedScrim(prev => (prev && prev.id === editingScrim.id ? merged : prev));
        setIsEditScrimModalOpen(false);
        setEditTargetScrim(null);
        showToast('Setting sesi dah save.');
      }
    } catch (err) {
      showToast('Tak dapat upload logo: ' + err.message);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleFinishScrim = async () => {
    if (!activeAdminScrim || !isAuthorizedAdmin(activeAdminScrim)) {
      showToast('Host sesi ni sahaja boleh lock atau unlock.');
      return;
    }

    const nextState = !activeAdminScrim.is_finished;
    const { error } = await supabase
      .from('scrims')
      .update({ is_finished: nextState })
      .eq('id', activeAdminScrim.id);

    if (error) {
      showToast('Tak dapat update status: ' + error.message);
    } else {
      const updated = { ...activeAdminScrim, is_finished: nextState };
      setScrims(scrims.map(s => s.id === activeAdminScrim.id ? updated : s));
      setSelectedScrimId(activeAdminScrim.id);
      showToast(nextState ? 'Sesi dah lock (tamat).' : 'Sesi dibuka balik untuk kira markah.');
    }
  };

  const handleAddNewMatch = async () => {
    if (!activeAdminScrim) {
      showToast('Pilih atau buat sesi dulu.');
      return;
    }
    if (activeAdminScrim.is_finished) {
      showToast('Sesi dah lock, tak boleh tambah match.');
      return;
    }

    const currentMatches = adminMatchesList.length > 0 ? [...adminMatchesList] : [];
    const nextMatchNo = currentMatches.length + 1;
    const defaultMap = PLAYGROUND_DEFAULT_MAPS[(nextMatchNo - 1) % 5] || 'Erangel';

    // Roster carry-over: preserve exact room slot numbers (leaving empty observer slots empty)
    const carrySlots = (currentMatches[0]?.results?.length > 0)
      ? currentMatches[0].results.map((r, i) => ({
          slot: Number(r.slot) || (i + 1),
          teamId: r.teamId || '',
          teamName: r.teamName || '',
          tag: r.tag || '',
          placement: '',
          kills: 0,
          placePts: 0,
          totalPts: 0,
          wwcd: 0
        }))
      : matchSlots
          .filter(s => s.teamName && s.teamName.trim())
          .map((s) => ({
            slot: s.slot,
            teamId: s.teamId || '',
            teamName: s.teamName.trim(),
            tag: s.tag || '',
            placement: '',
            kills: 0,
            placePts: 0,
            totalPts: 0,
            wwcd: 0
          }));

    const newMatch = {
      matchNo: nextMatchNo,
      map: defaultMap,
      results: carrySlots
    };

    const updatedMatches = [...currentMatches, newMatch];
    const updatedScrim = {
      ...activeAdminScrim,
      matches: updatedMatches,
      total_matches: updatedMatches.length
    };

    setScrims(prev => {
      const exists = prev.some(s => s.id === activeAdminScrim.id);
      if (exists) {
        return prev.map(s => s.id === activeAdminScrim.id ? updatedScrim : s);
      } else {
        return [updatedScrim, ...prev];
      }
    });
    setSelectedMatchIdx(updatedMatches.length - 1);
    setInputMap(defaultMap);
    showToast(`Match ${nextMatchNo} (${defaultMap}) dah tambah.`);

    try {
      await supabase.from('scrims').upsert(toCloudScrimPayload(updatedScrim));
    } catch (err) {
      console.error('Error persisting new round:', err);
    }
  };

  const handleRemoveLastMatch = async () => {
    if (!activeAdminScrim || !isAuthorizedAdmin(activeAdminScrim)) return;
    if (activeAdminScrim.is_finished) {
      showToast('Sesi dah lock, tak boleh padam match.');
      return;
    }

    const currentMatches = adminMatchesList.length > 0 ? [...adminMatchesList] : [];
    if (currentMatches.length <= 1) {
      showToast('Perlu sekurang-kurangnya 1 match.');
      return;
    }

    const lastMatchIndex = currentMatches.length - 1;
    const lastMatch = currentMatches[lastMatchIndex];
    const hasRecordedScores = Boolean(lastMatch?.results?.some(
      r => Number(r.totalPts) > 0 || Number(r.kills) > 0 || (r.placement !== '' && r.placement !== null && r.placement !== undefined)
    ));

    // Confirm only if this match already has saved scores
    if (hasRecordedScores) {
      if (!window.confirm(`Match ${lastMatchIndex + 1} dah ada markah. Confirm nak padam?`)) {
        return;
      }
    }

    const trimmed = currentMatches.slice(0, -1);
    const updatedScrim = {
      ...activeAdminScrim,
      matches: trimmed,
      total_matches: trimmed.length
    };

    setScrims(prev => {
      const exists = prev.some(s => s.id === activeAdminScrim.id);
      if (exists) {
        return prev.map(s => s.id === activeAdminScrim.id ? updatedScrim : s);
      } else {
        return [updatedScrim, ...prev];
      }
    });
    
    // Maintain current index unless it exceeds remaining matches
    if (selectedMatchIdx >= trimmed.length) {
      setSelectedMatchIdx(trimmed.length - 1);
    }

    showToast(`Match ${lastMatchIndex + 1} dah padam.`);

    try {
      await supabase.from('scrims').upsert(toCloudScrimPayload(updatedScrim));
    } catch (err) {
      console.error('Error removing round:', err);
    }
  };

  const handleAddTeamSlot = () => {
    if (activeAdminScrim?.is_finished) {
      showToast('Sesi dah lock, markah tak boleh ubah.');
      return;
    }
    if (matchSlots.length >= 25) {
      showToast('Limit 25 slot dah penuh.');
      return;
    }

    setMatchSlots(prev => {
      const nextSlotNum = prev.length + 1;
      const newSlot = {
        slot: nextSlotNum,
        teamId: '',
        teamName: '',
        tag: '',
        players: '',
        placement: '',
        kills: 0,
        placePts: 0,
        totalPts: 0,
        wwcd: false
      };

      return [...prev, newSlot];
    });

    showToast(`Slot #${matchSlots.length + 1} dah tambah.`);
  };

  const handleRemoveTeamSlot = () => {
    if (activeAdminScrim?.is_finished) {
      showToast('Sesi dah lock, markah tak boleh ubah.');
      return;
    }
    if (matchSlots.length <= 2) {
      showToast('Perlu sekurang-kurangnya 2 team.');
      return;
    }

    setMatchSlots(prev => prev.slice(0, -1));
    showToast(`Slot #${matchSlots.length} dah buang.`);
  };

  const handleClearAdminForm = () => {
    if (activeAdminScrim?.is_finished) {
      showToast('Markah dah lock.');
      return;
    }
    setMatchSlots(prev => prev.map(s => ({
      ...s,
      placement: '',
      kills: 0,
      placePts: 0,
      totalPts: 0,
      wwcd: false
    })));
    showToast(`Markah Match ${selectedMatchIdx + 1} dah clear.`);
  };

  const handleAdminCellKeyDown = (e, rowIdx, colName) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (colName === 'teamName') {
        const nextInput = document.querySelector(`[data-cell="admin-teamName-${rowIdx + 1}"]`);
        if (nextInput) {
          nextInput.focus();
          nextInput.select?.();
        }
      } else if (colName === 'elims') {
        const nextInput = document.querySelector(`[data-cell="admin-elims-${rowIdx + 1}"]`);
        if (nextInput) {
          nextInput.focus();
          nextInput.select?.();
        }
      } else if (colName === 'placement') {
        const nextInput = document.querySelector(`[data-cell="admin-placement-${rowIdx + 1}"]`);
        if (nextInput) nextInput.focus();
      }
    } else if (e.key === 'ArrowDown') {
      const nextInput = document.querySelector(`[data-cell="admin-${colName}-${rowIdx + 1}"]`);
      if (nextInput) {
        e.preventDefault();
        nextInput.focus();
        nextInput.select?.();
      }
    } else if (e.key === 'ArrowUp') {
      const prevInput = document.querySelector(`[data-cell="admin-${colName}-${rowIdx - 1}"]`);
      if (prevInput) {
        e.preventDefault();
        prevInput.focus();
        prevInput.select?.();
      }
    }
  };

  const handleSlotChange = (index, field, value) => {
    if (activeAdminScrim?.is_finished) {
      showToast('Sesi dah lock, markah tak boleh ubah.');
      return;
    }

    setMatchSlots(prev => {
      const updated = [...prev];
      const currentRow = { ...updated[index] };

      if (field === 'placement') {
        const newPlacement = value === '' ? '' : parseInt(value, 10);
        const oldPlacement = currentRow.placement !== '' && !isNaN(parseInt(currentRow.placement, 10))
          ? parseInt(currentRow.placement, 10)
          : '';

        if (newPlacement === '' || isNaN(newPlacement)) {
          currentRow.placement = '';
          currentRow.placePts = 0;
          currentRow.wwcd = false;
          currentRow.totalPts = currentRow.kills;
          updated[index] = currentRow;
        } else {
          // Check if another slot currently has this placement
          const conflictIdx = updated.findIndex((r, i) => i !== index && Number(r.placement) === newPlacement);

          currentRow.placement = newPlacement;
          currentRow.placePts = getPlacementPoints(newPlacement);
          currentRow.wwcd = newPlacement === 1;
          currentRow.totalPts = currentRow.placePts + currentRow.kills;
          updated[index] = currentRow;

          // If another team already had this rank, swap cleanly!
          if (conflictIdx !== -1) {
            const conflictingRow = { ...updated[conflictIdx] };
            conflictingRow.placement = oldPlacement !== '' ? oldPlacement : '';
            conflictingRow.placePts = conflictingRow.placement !== '' ? getPlacementPoints(conflictingRow.placement) : 0;
            conflictingRow.wwcd = conflictingRow.placement === 1;
            conflictingRow.totalPts = conflictingRow.placePts + conflictingRow.kills;
            updated[conflictIdx] = conflictingRow;
          }
        }
      } else if (field === 'wwcd') {
        const isNowWWCD = Boolean(value);
        if (isNowWWCD) {
          const existingChampIdx = updated.findIndex((s, i) => i !== index && Number(s.placement) === 1);
          const oldPlace = currentRow.placement !== '' && !isNaN(parseInt(currentRow.placement, 10)) ? parseInt(currentRow.placement, 10) : '';
          currentRow.placement = 1;
          currentRow.placePts = 10;
          currentRow.wwcd = true;
          currentRow.totalPts = 10 + currentRow.kills;
          updated[index] = currentRow;

          if (existingChampIdx !== -1) {
            const prevChamp = { ...updated[existingChampIdx] };
            prevChamp.placement = oldPlace !== '' ? oldPlace : '';
            prevChamp.placePts = prevChamp.placement !== '' ? getPlacementPoints(prevChamp.placement) : 0;
            prevChamp.wwcd = false;
            prevChamp.totalPts = prevChamp.placePts + prevChamp.kills;
            updated[existingChampIdx] = prevChamp;
          }
        } else {
          currentRow.wwcd = false;
          currentRow.placement = '';
          currentRow.placePts = 0;
          currentRow.totalPts = currentRow.kills;
          updated[index] = currentRow;
        }
      } else if (field === 'kills') {
        const kills = Math.max(0, parseInt(value, 10) || 0);
        currentRow.kills = kills;
        currentRow.totalPts = currentRow.placePts + kills;
        updated[index] = currentRow;
      } else if (field === 'players') {
        currentRow.players = value;
        updated[index] = currentRow;
      } else if (field === 'teamName') {
        currentRow.teamName = value;
        const cleanVal = value.trim();
        const matched = teams.find(t => 
          t.name.toLowerCase() === cleanVal.toLowerCase() || 
          t.tag.toLowerCase() === cleanVal.toLowerCase()
        );
        if (matched) {
          currentRow.teamId = matched.id;
          currentRow.tag = matched.tag;
        } else {
          currentRow.teamId = cleanVal ? ('tm_' + cleanVal.replace(/\s+/g, '_').toLowerCase()) : '';
          currentRow.tag = cleanVal ? cleanVal.slice(0, 4).toUpperCase() : '';
        }
        updated[index] = currentRow;
      }

      return updated;
    });

    // Propagate teamName or player IGNs across other matches in activeAdminScrim matching room slot
    if ((field === 'teamName' || field === 'players') && activeAdminScrim && activeAdminScrim.matches) {
      const targetSlot = Number(matchSlots[index]?.slot) || (index + 1);
      setScrims(prevScrims => prevScrims.map(scrim => {
        if (scrim.id !== activeAdminScrim.id) return scrim;
        const updatedMatches = (scrim.matches || []).map(m => {
          if (!m.results) return m;
          const matchIdx = m.results.findIndex((r, idx) => (r.slot != null ? Number(r.slot) === targetSlot : idx === index));
          if (matchIdx === -1) return m;
          const updatedResults = [...m.results];
          updatedResults[matchIdx] = { ...updatedResults[matchIdx], [field]: value };
          return { ...m, results: updatedResults };
        });
        return { ...scrim, matches: updatedMatches };
      }));
    }
  };

  const handleAdjustKills = (index, delta) => {
    if (activeAdminScrim?.is_finished) {
      showToast('Markah dah lock.');
      return;
    }
    const current = matchSlots[index].kills;
    handleSlotChange(index, 'kills', Math.max(0, current + delta));
  };

  const handleRandomizeTestData = () => {
    if (activeAdminScrim?.is_finished) {
      showToast('Sesi ni dah lock.');
      return;
    }
    const count = matchSlots.length;
    const placements = Array.from({ length: count }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    setMatchSlots(prev => {
      return prev.map((row, idx) => {
        const place = placements[idx];
        const kills = Math.floor(Math.random() * 12);
        const placePts = getPlacementPoints(place);
        return {
          ...row,
          placement: place,
          kills: kills,
          placePts: placePts,
          totalPts: placePts + kills,
          wwcd: place === 1
        };
      });
    });
    showToast('Data demo dah masuk.');
  };

  const handleSaveMatchScore = async () => {
    if (!currentUser) {
      showToast('Log masuk dulu untuk save markah.');
      return;
    }
    if (!activeAdminScrim) {
      showToast('Pilih atau buat sesi dulu.');
      return;
    }
    if (activeAdminScrim.is_finished) {
      showToast('Sesi dah tamat & markah dah lock.');
      return;
    }

    const compiledResults = matchSlots
      .filter((s) => {
        const hasName = Boolean(s.teamName && s.teamName.trim());
        const hasScore = (s.placement !== '' && s.placement !== null && s.placement !== undefined) || Number(s.kills) > 0 || Boolean(s.wwcd);
        return hasName || hasScore;
      })
      .map((s, idx) => {
        const p = parseInt(s.placement, 10);
        const validPlacement = !isNaN(p) && p > 0 ? p : idx + 1;
        const placePoints = getPlacementPoints(validPlacement);
        const kills = Number(s.kills) || 0;
        const cleanName = s.teamName && s.teamName.trim() ? s.teamName.trim() : `Team ${s.slot}`;
        const tag = s.tag || cleanName.slice(0, 4).toUpperCase();
        const teamId = s.teamId || ('tm_' + cleanName.replace(/\s+/g, '_').toLowerCase());

        const cleanPlayers = sanitizeTextInput(s.players || '', 160);

        return {
          slot: Number(s.slot) || (idx + 1),
          teamId,
          teamName: cleanName,
          tag,
          ...(cleanPlayers ? { players: cleanPlayers } : {}),
          placement: validPlacement,
          kills,
          placePts: placePoints,
          totalPts: placePoints + kills,
          wwcd: validPlacement === 1 || Boolean(s.wwcd) ? 1 : 0
        };
      });

    // Register any new teams into teams directory & database so they feed into Team Performance Info
    const sessionTeamNames = [...new Set(compiledResults.map(r => r.teamName))];
    const newTeamsToRegister = [];
    sessionTeamNames.forEach(tName => {
      const cleanTName = resolveTeamDisplayName(cleanTeamDisplayName(tName)) || tName;
      const key = getCanonicalTeamKey(cleanTName);
      if (!teams.some(t => getCanonicalTeamKey(t.name) === key)) {
        const isMec = key === 'mec';
        const finalName = isMec ? 'MEC' : cleanTName;
        const finalTag = isMec ? 'MEC' : finalName.slice(0, 4).toUpperCase();
        newTeamsToRegister.push({
          id: isMec ? 'tm_mec' : ('tm_' + finalName.replace(/\s+/g, '_').toLowerCase() + '_' + Date.now().toString(36)),
          name: finalName,
          tag: finalTag
        });
      }
    });

    if (newTeamsToRegister.length > 0) {
      setTeams(prev => [...prev, ...newTeamsToRegister]);
      try {
        await supabase.from('teams').insert(newTeamsToRegister);
      } catch (tErr) {
        console.info('Teams table sync note:', tErr);
      }
    }

    const existingMatches = adminMatchesList.length > 0 ? [...adminMatchesList] : [];
    while (existingMatches.length <= selectedMatchIdx) {
      const idx = existingMatches.length;
      existingMatches.push({
        matchNo: idx + 1,
        map: PLAYGROUND_DEFAULT_MAPS[idx % 5] || 'Erangel',
        results: []
      });
    }

    const matchData = {
      matchNo: selectedMatchIdx + 1,
      map: inputMap || existingMatches[selectedMatchIdx]?.map || 'Erangel',
      results: compiledResults
    };

    existingMatches[selectedMatchIdx] = matchData;

    const targetId = (activeAdminScrim.id && !activeAdminScrim.id.startsWith('scrim_draft_'))
      ? activeAdminScrim.id
      : 'scrim_' + Date.now();

    const updatedScrim = toCloudScrimPayload({
      ...activeAdminScrim,
      id: targetId,
      matches: existingMatches,
      total_matches: existingMatches.length
    });

    const { error } = await supabase.from('scrims').upsert(updatedScrim);

    if (error) {
      showToast('Error: ' + error.message);
    } else {
      setScrims(prev => {
        const filtered = prev.filter(s => s.id !== activeAdminScrim.id && s.id !== targetId);
        return [updatedScrim, ...filtered];
      });
      setAdminSelectedScrimId(targetId);
      setSelectedScrimId(targetId);
      showToast(`Match ${selectedMatchIdx + 1} dah save ke Cloud!`);
    }
  };

  const handleCreateNewScrim = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      showToast('Log masuk sebagai host dulu untuk buat sesi.');
      return;
    }
    if (!newScrimTitle.trim()) return;

    try {
      setIsUploadingLogo(true);
      let uploadedLogoUrl = '';

      if (logoFile) {
        uploadedLogoUrl = await uploadMediaToSupabase(logoFile, 'logos');
      }

      const generatedToken = generateSecureToken('token_');
      const hostDisplayName = sanitizeTextInput(newHostName, 80) || profileName || currentUser.email.split('@')[0];

      const defaultMatches = PLAYGROUND_DEFAULT_MAPS.map((mapName, mIdx) => ({
        matchNo: mIdx + 1,
        map: mapName,
        results: []
      }));

      const newSession = {
        id: 'scrim_' + Date.now(),
        title: sanitizeTextInput(newScrimTitle, 120),
        event_type: newEventType === 'Tour' ? 'Tour' : 'Scrim',
        portal_enabled: false,
        tier: sanitizeTextInput(newScrimTier, 40) || 'Tier 1 (Pro)',
        description: sanitizeTextInput(newScrimDesc, 400) || `Official PUBG Mobile ${newEventType === 'Tour' ? 'Tournament' : 'Scrim'} Session.`,
        date: newScrimDate || new Date().toISOString().split('T')[0],
        logo_url: safeMediaUrl(uploadedLogoUrl) || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=400&q=80',
        host_name: hostDisplayName,
        host_contact: sanitizeTextInput(newHostContact, 120) || profileContact || '',
        total_matches: defaultMatches.length,
        matches: defaultMatches,
        created_by: currentUser.id,
        co_hosts: [],
        claim_token: generatedToken,
        is_finished: false
      };

      const { error } = await supabase.from('scrims').insert([newSession]);

      if (error) {
        showToast('Error: ' + error.message);
      } else {
        setScrims([newSession, ...scrims]);
        setAdminSelectedScrimId(newSession.id);
        setSelectedScrimId(newSession.id);
        setSelectedMatchIdx(0);
        setNewScrimTitle('');
        setNewHostName('');
        setNewScrimDesc('');
        setNewHostContact('');
        setLogoFile(null);
        setIsCreateScrimOpen(false);
        showToast(`Sesi ${newEventType === 'Tour' ? 'Tournament' : 'Scrim'} dah siap!`);
      }
    } catch (err) {
      showToast('Upload gagal: ' + err.message);
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSavePortalTournament = useCallback(async (payload, existingScrimId = null) => {
    if (!currentUser || !isApprovedPortalAdmin) {
      return { error: `Akses ditolak. Akaun anda perlukan kelulusan ${MASTER_ADMIN_EMAIL} untuk membuka tournament.` };
    }

    const { rules_url: rulesUrl, rules_file_name: rulesFileName, ...scrimPayload } = payload || {};
    const applyRulesToMatches = (baseMatches) => {
      if (rulesUrl === undefined) return baseMatches;
      const list = Array.isArray(baseMatches) && baseMatches.length > 0
        ? baseMatches.map((m) => ({ ...m }))
        : [{ matchNo: 1, map: PLAYGROUND_DEFAULT_MAPS[0] || 'Erangel', results: [] }];
      const first = { ...list[0] };
      if (rulesUrl) {
        first.rulesUrl = rulesUrl;
        first.rulesFileName = rulesFileName || 'Peraturan Tournament';
      } else {
        delete first.rulesUrl;
        delete first.rulesFileName;
      }
      list[0] = first;
      return list;
    };

    if (existingScrimId) {
      const target = scrims.find((s) => s.id === existingScrimId);
      if (!target || !isAuthorizedAdmin(target)) {
        return { error: 'Akses edit tournament ini tidak dibenarkan.' };
      }
      const nextMatches = applyRulesToMatches(target.matches);
      const updatePatch = {
        ...scrimPayload,
        ...(rulesUrl !== undefined ? { matches: nextMatches } : {}),
        portal_enabled: true
      };
      const { error } = await supabase
        .from('scrims')
        .update(updatePatch)
        .eq('id', existingScrimId);
      if (error) return { error: error.message };

      setScrims((prev) => prev.map((s) => (s.id === existingScrimId ? { ...s, ...updatePatch } : s)));
      showToast('Maklumat tournament portal berjaya dikemas kini!');
      return { ok: true };
    }

    const requestedMatches = Math.min(12, Math.max(1, Number.parseInt(scrimPayload?.total_matches, 10) || 5));
    const defaultMatches = applyRulesToMatches(
      Array.from({ length: requestedMatches }, (_, idx) => ({
        matchNo: idx + 1,
        map: PLAYGROUND_DEFAULT_MAPS[idx % PLAYGROUND_DEFAULT_MAPS.length] || 'Erangel',
        results: []
      }))
    );

    const newPortalSession = {
      id: 'portal_' + Date.now(),
      event_type: 'Tour',
      tier: 'Open Community',
      room_type: 'Squad TPP',
      host_name: profileName || currentUser.email?.split('@')[0] || 'Host Admin',
      host_contact: profileContact || '',
      logo_url: null,
      created_by: currentUser.id,
      co_hosts: [],
      claim_token: generateSecureToken('token_'),
      is_finished: false,
      ...scrimPayload,
      matches: defaultMatches,
      total_matches: requestedMatches,
      portal_enabled: true
    };

    const { error } = await supabase.from('scrims').insert([newPortalSession]);
    if (error) return { error: error.message };

    setScrims((prev) => [newPortalSession, ...prev]);
    showToast(`Tournament "${newPortalSession.title}" berjaya dibuka di Portal Tournament!`);
    return { ok: true };
  }, [currentUser, isApprovedPortalAdmin, scrims, isAuthorizedAdmin, profileName, profileContact, showToast]);

  const handleRequestPortalAccess = useCallback(async (note = '') => {
    if (!currentUser?.email) {
      showToast('Sila log masuk dulu untuk memohon akses Urus.');
      return { error: 'Perlu log masuk.' };
    }
    const emailLower = currentUser.email.trim().toLowerCase();
    const requestRow = {
      user_id: currentUser.id,
      user_email: emailLower,
      display_name: profileName || emailLower.split('@')[0],
      note: sanitizeTextInput(note, 140) || 'Permohonan akses Urus Portal Tournament',
      status: 'pending'
    };
    const { data, error } = await supabase
      .from('portal_admin_approvals')
      .insert([requestRow])
      .select('*')
      .single();
    if (error) {
      showToast(`Permohonan gagal: ${error.message}`);
      return { error: error.message };
    }
    setPortalApprovalRecord(data);
    showToast(`Permohonan akses Urus dihantar kepada ${MASTER_ADMIN_EMAIL}!`);
    return { ok: true, data };
  }, [currentUser, profileName, showToast]);

  const handleTogglePortalRegistration = useCallback(async (scrim) => {
    if (!scrim || !isAuthorizedAdmin(scrim)) {
      showToast('Akses tidak dibenarkan.');
      return;
    }
    const nextFinished = !scrim.is_finished;
    const { error } = await supabase
      .from('scrims')
      .update({ is_finished: nextFinished })
      .eq('id', scrim.id);
    if (error) {
      showToast(`Gagal kemas kini status: ${error.message}`);
      return;
    }
    setScrims((prev) => prev.map((s) => (s.id === scrim.id ? { ...s, is_finished: nextFinished } : s)));
    showToast(nextFinished ? `Pendaftaran "${scrim.title}" ditutup.` : `Pendaftaran "${scrim.title}" dibuka semula!`);
  }, [isAuthorizedAdmin, showToast]);

  const handleAutoSeedSession = useCallback(async (targetScrim, reg) => {
    if (!targetScrim || !reg) {
      return { error: 'Maklumat sesi atau pendaftaran tidak lengkap.' };
    }

    const cleanName = sanitizeTextInput(reg.team_name, 80);
    const cleanTag = sanitizeTextInput(reg.team_tag, 10).toUpperCase() || cleanName.slice(0, 4).toUpperCase();
    const canonicalKey = getCanonicalTeamKey(cleanName);
    let existingTeam = teams.find((t) => getCanonicalTeamKey(t.name) === canonicalKey);

    if (!existingTeam) {
      const createdTeam = {
        id: 'tm_' + cleanName.replace(/\s+/g, '_').toLowerCase() + '_' + Date.now().toString(36),
        name: cleanName,
        tag: cleanTag
      };
      setTeams((prev) => [...prev, createdTeam]);
      try {
        await supabase.from('teams').insert([createdTeam]);
      } catch {
        // Non-fatal if duplicate or network note
      }
      existingTeam = createdTeam;
    }

    const maxSlots = Math.min(25, Math.max(2, Number(targetScrim.max_slots || 16)));
    const existingMatches = Array.isArray(targetScrim.matches) && targetScrim.matches.length > 0
      ? targetScrim.matches.map((m) => ({
          ...m,
          results: Array.isArray(m?.results) ? [...m.results] : []
        }))
      : PLAYGROUND_DEFAULT_MAPS.map((mapName, idx) => ({
          matchNo: idx + 1,
          map: mapName,
          results: []
        }));

    // Check if team already has a slot in Match 1; reuse it or pick first empty slot 1..maxSlots
    const matchZeroResults = existingMatches[0]?.results || [];
    const alreadySeated = matchZeroResults.find(
      (r) => getCanonicalTeamKey(r?.teamName) === canonicalKey || (existingTeam.id && r?.teamId === existingTeam.id)
    );
    let assignedSlot = alreadySeated?.slot ? Number(alreadySeated.slot) : null;

    if (!assignedSlot) {
      const occupiedSlots = new Set(
        matchZeroResults
          .filter((r) => r && (r.teamName || r.teamId))
          .map((r) => Number(r.slot))
      );
      for (let slot = 1; slot <= maxSlots; slot += 1) {
        if (!occupiedSlots.has(slot)) {
          assignedSlot = slot;
          break;
        }
      }
    }

    if (!assignedSlot) {
      return { error: `Semua ${maxSlots} slot leaderboard untuk sesi ini sudah penuh.` };
    }

    const seededRow = {
      slot: assignedSlot,
      teamId: existingTeam.id,
      teamName: existingTeam.name,
      tag: existingTeam.tag || cleanTag,
      players: '',
      placement: '',
      kills: 0,
      placePts: 0,
      totalPts: 0,
      wwcd: 0
    };

    const nextMatches = existingMatches.map((m, idx) => {
      const hasSlot = m.results.some((r) => Number(r?.slot) === assignedSlot);
      if (idx === 0 || !hasSlot) {
        const filtered = m.results.filter((r) => Number(r?.slot) !== assignedSlot);
        filtered.push({ ...seededRow });
        filtered.sort((a, b) => Number(a.slot) - Number(b.slot));
        return { ...m, results: filtered };
      }
      return m;
    });

    const updatedScrim = toCloudScrimPayload({
      ...targetScrim,
      matches: nextMatches,
      total_matches: nextMatches.length
    });

    const { error } = await supabase.from('scrims').upsert(updatedScrim);
    if (error) {
      return { error: error.message };
    }

    setScrims((prev) => prev.map((s) => (s.id === updatedScrim.id ? updatedScrim : s)));
    return { assignedSlot };
  }, [teams]);

  const handleOpenPortalQuickScore = useCallback(async (targetScrim) => {
    if (!targetScrim?.id) return;
    let workingScrim = scrims.find((s) => s.id === targetScrim.id) || targetScrim;

    try {
      const { data: regRows, error: regError } = await supabase
        .from('tournament_registrations')
        .select('id, team_name, team_tag, status, assigned_slot, created_at')
        .eq('scrim_id', workingScrim.id)
        .in('status', ['verified', 'pending_verification'])
        .order('created_at', { ascending: true });

      if (!regError && Array.isArray(regRows) && regRows.length > 0) {
        const sortedRegs = [...regRows].sort((a, b) => {
          const aVer = a.status === 'verified' ? 0 : 1;
          const bVer = b.status === 'verified' ? 0 : 1;
          if (aVer !== bVer) return aVer - bVer;
          if (a.assigned_slot && b.assigned_slot) return a.assigned_slot - b.assigned_slot;
          return 0;
        });

        const maxSlots = Math.min(25, Math.max(2, Number(workingScrim.max_slots || 16)));
        const existingMatches = Array.isArray(workingScrim.matches) && workingScrim.matches.length > 0
          ? workingScrim.matches.map((m) => ({
              ...m,
              results: Array.isArray(m?.results) ? [...m.results] : []
            }))
          : Array.from({ length: Math.min(12, Math.max(1, Number(workingScrim.total_matches || 5))) }, (_, idx) => ({
              matchNo: idx + 1,
              map: PLAYGROUND_DEFAULT_MAPS[idx % PLAYGROUND_DEFAULT_MAPS.length] || 'Erangel',
              results: []
            }));

        const match0Results = existingMatches[0]?.results || [];
        const presentKeys = new Set(
          match0Results
            .filter((r) => r && r.teamName)
            .map((r) => getCanonicalTeamKey(r.teamName))
        );
        const occupiedSlots = new Set(
          match0Results
            .filter((r) => r && (r.teamName || r.teamId) && Number(r.slot) > 0)
            .map((r) => Number(r.slot))
        );

        const newlySeededRows = [];
        const createdTeams = [];
        let localTeamsSnapshot = [...teams];

        for (const reg of sortedRegs) {
          const cleanName = sanitizeTextInput(reg.team_name, 80);
          if (!cleanName) continue;
          const canonicalKey = getCanonicalTeamKey(cleanName);
          if (presentKeys.has(canonicalKey)) continue;

          let targetSlot = reg.assigned_slot ? Number(reg.assigned_slot) : null;
          if (!targetSlot || occupiedSlots.has(targetSlot) || targetSlot > maxSlots) {
            targetSlot = null;
            for (let slot = 1; slot <= maxSlots; slot += 1) {
              if (!occupiedSlots.has(slot)) {
                targetSlot = slot;
                break;
              }
            }
          }
          if (!targetSlot) break;

          const cleanTag = sanitizeTextInput(reg.team_tag, 10).toUpperCase() || cleanName.slice(0, 4).toUpperCase();
          let existingTeam = localTeamsSnapshot.find((t) => getCanonicalTeamKey(t.name) === canonicalKey);
          if (!existingTeam) {
            existingTeam = {
              id: 'tm_' + cleanName.replace(/\s+/g, '_').toLowerCase() + '_' + Date.now().toString(36) + '_' + newlySeededRows.length,
              name: cleanName,
              tag: cleanTag
            };
            localTeamsSnapshot.push(existingTeam);
            createdTeams.push(existingTeam);
          }

          presentKeys.add(canonicalKey);
          occupiedSlots.add(targetSlot);
          newlySeededRows.push({
            slot: targetSlot,
            teamId: existingTeam.id,
            teamName: existingTeam.name,
            tag: existingTeam.tag || cleanTag,
            players: '',
            placement: '',
            kills: 0,
            placePts: 0,
            totalPts: 0,
            wwcd: 0
          });
        }

        if (createdTeams.length > 0) {
          setTeams((prev) => [...prev, ...createdTeams]);
          try {
            await supabase.from('teams').insert(createdTeams);
          } catch {
            // Ignore team sync duplicates
          }
        }

        if (newlySeededRows.length > 0) {
          const updatedMatches = existingMatches.map((m, idx) => {
            const nextResults = [...m.results];
            for (const row of newlySeededRows) {
              const hasSlot = nextResults.some((r) => Number(r?.slot) === row.slot);
              if (idx === 0 || !hasSlot) {
                const filtered = nextResults.filter((r) => Number(r?.slot) !== row.slot);
                filtered.push({ ...row });
                nextResults.splice(0, nextResults.length, ...filtered);
              }
            }
            nextResults.sort((a, b) => Number(a.slot) - Number(b.slot));
            return { ...m, results: nextResults };
          });

          workingScrim = toCloudScrimPayload({
            ...workingScrim,
            matches: updatedMatches,
            total_matches: updatedMatches.length
          });
          setScrims((prev) => prev.map((s) => (s.id === workingScrim.id ? workingScrim : s)));
          try {
            await supabase.from('scrims').upsert(workingScrim);
          } catch {
            // Keep hydrated state even if offline
          }
        }
      }
    } catch {
      // Fall back to existing scrim roster on query failure
    }

    setAdminSelectedScrimId(workingScrim.id);
    setSelectedMatchIdx(0);
  }, [scrims, teams]);

  const handleCopyHostShareLink = () => {
    if (!activeAdminScrim) return;
    const shareUrl = `${window.location.origin}?claim_scrim=${activeAdminScrim.id}&token=${activeAdminScrim.claim_token || 'shared'}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      showToast('Link invite Co-Host dah copy!');
    });
  };

  const [copyFeedback, setCopyFeedback] = useState(false);

  const calculateLeaderboard = (targetScrim, filterType) => {
    if (!targetScrim || !targetScrim.matches || targetScrim.matches.length === 0) {
      return [];
    }

    if (filterType === 'overall') {
      const summaryMap = {};
      const sigToSummaryKey = {};

      targetScrim.matches.forEach((m) => {
        if (!m) return;
        (m.results || []).forEach(r => {
          if (!r || !r.teamId) return;
          const cleanName = cleanTeamDisplayName(r.teamName);
          const isPlaceholder = !cleanName || /^(?:slot\s+\d+|squad\s+#\d+)$/i.test(cleanName);
          const rawKey = (!isPlaceholder && getCanonicalTeamKey(cleanName)) || r.teamId;
          const sig = !isPlaceholder ? getCompactTeamSignature(cleanName) : '';
          let summaryKey = rawKey;
          if (sig) {
            if (sigToSummaryKey[sig]) {
              summaryKey = sigToSummaryKey[sig];
            } else {
              sigToSummaryKey[sig] = rawKey;
            }
          }
          const isMec = summaryKey === 'mec';
          const isDacsVictim = summaryKey === 'dacs x victim';
          const resolvedDisplayName = resolveTeamDisplayName(cleanName);
          const displayTeamName = isMec ? 'MEC' : isDacsVictim ? 'DACS X VICTIM' : (resolvedDisplayName || cleanName || r.teamName);
          const displayTag = isMec ? 'MEC' : isDacsVictim ? 'DACS' : r.tag;
          if (!summaryMap[summaryKey]) {
            summaryMap[summaryKey] = {
              teamId: isMec ? 'tm_mec' : r.teamId,
              teamName: displayTeamName,
              tag: displayTag,
              matchesPlayed: 0,
              wwcd: 0,
              placePts: 0,
              killPts: 0,
              totalPts: 0
            };
          } else if (resolvedDisplayName && resolvedDisplayName.length > (summaryMap[summaryKey].teamName || '').length && (/\b(?:esports?|gaming|official)\b/i.test(resolvedDisplayName) || /\s/.test(resolvedDisplayName))) {
            summaryMap[summaryKey].teamName = resolvedDisplayName;
          }
          const hasScore = (r.placement !== '' && r.placement !== null && r.placement !== undefined) || Number(r.kills) > 0 || Number(r.totalPts) > 0;
          if (hasScore) {
            summaryMap[summaryKey].matchesPlayed += 1;
            summaryMap[summaryKey].wwcd += (typeof r.wwcd === 'number' ? r.wwcd : (r.wwcd ? 1 : (Number(r.placement) === 1 ? 1 : 0)));
            summaryMap[summaryKey].placePts += (Number(r.placePts) || 0);
            summaryMap[summaryKey].killPts += (Number(r.kills) || 0);
            summaryMap[summaryKey].totalPts += (Number(r.totalPts) || 0);
          }
        });
      });

      const list = Object.values(summaryMap);
      list.sort((a, b) => {
        if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
        if (b.placePts !== a.placePts) return b.placePts - a.placePts;
        if (b.killPts !== a.killPts) return b.killPts - a.killPts;
        return b.wwcd - a.wwcd;
      });

      return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
    } else {
      const mIdx = parseInt(filterType, 10);
      const match = targetScrim.matches[mIdx];
      if (!match) return [];

      const list = [...(match.results || [])].sort((a, b) => {
        if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
        if (b.placePts !== a.placePts) return b.placePts - a.placePts;
        return b.kills - a.kills;
      });

      return list.map((item, idx) => ({
        ...item,
        rank: idx + 1,
        matchesPlayed: 1,
        killPts: item.kills
      }));
    }
  };

  // Admin Live Standings (Overall or Live Match Slots)
  const adminLiveStandings = useMemo(() => {
    if (!activeAdminScrim) return [];
    const activeRows = matchSlots.filter(
      (row) => (row.teamName && row.teamName.trim()) || row.placement || Number(row.kills) > 0
    );
    if (adminPosterViewMode === 'match') {
      return [...activeRows].sort((a, b) => {
        if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
        if (b.placePts !== a.placePts) return b.placePts - a.placePts;
        if (b.kills !== a.kills) return b.kills - a.kills;
        const pA = Number(a.placement) || 999;
        const pB = Number(b.placement) || 999;
        return pA - pB;
      }).map((row, idx) => ({
        rank: idx + 1,
        teamName: row.teamName || `Squad #${row.slot}`,
        matchesPlayed: 1,
        wwcd: Number(row.placement) === 1 ? 1 : 0,
        placePts: row.placePts || 0,
        killPts: row.kills || 0,
        totalPts: row.totalPts || 0,
        slot: row.slot
      }));
    } else {
      const calculated = calculateLeaderboard(activeAdminScrim, 'overall');
      if (calculated.length > 0) return calculated;
      return [...activeRows].sort((a, b) => {
        if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
        if (b.placePts !== a.placePts) return b.placePts - a.placePts;
        if (b.kills !== a.kills) return b.kills - a.kills;
        return a.slot - b.slot;
      }).map((row, idx) => ({
        rank: idx + 1,
        teamName: row.teamName || `Squad #${row.slot}`,
        matchesPlayed: row.placement ? 1 : 0,
        wwcd: Number(row.placement) === 1 ? 1 : 0,
        placePts: row.placePts || 0,
        killPts: row.kills || 0,
        totalPts: row.totalPts || 0,
        slot: row.slot
      }));
    }
  }, [activeAdminScrim, adminPosterViewMode, matchSlots]);

  const handleCopyDiscordText = (targetSession = activeAdminScrim || activePublicScrim) => {
    if (!targetSession) return;
    const dataToUse = calculateLeaderboard(targetSession, 'overall');
    if (!dataToUse.length) {
      showToast('Belum ada markah untuk copy.');
      return;
    }

    const eventLabel = (targetSession?.event_type === 'Tour' ? 'TOURNAMENT' : 'SCRIM');
    let output = '**' + (targetSession?.title || eventLabel).toUpperCase() + '**\n';
    output += `Type: ${eventLabel} | Tier: ${targetSession?.tier || 'Tier 1'} | Date: ${targetSession?.date || ''}\n`;
    if (targetSession?.is_finished) output += 'STATUS: COMPLETED (FINAL STANDINGS)\n';
    if (targetSession?.host_contact) output += `Contact Host: ${targetSession.host_contact}\n`;
    output += '============================\n';
    output += '# | TEAM | MATCH | WWCD | ELIMS | TOTAL\n';
    output += '============================\n';
    dataToUse.forEach(r => {
      output += `${r.rank}. ${r.teamName} | ${r.matchesPlayed || 1}M | ${r.wwcd || 0}W | ${r.killPts || 0} Elims | ${r.totalPts || 0}PTS\n`;
    });
    output += '============================\n';
    output += 'Generated by scrim.rykhor.my';

    navigator.clipboard.writeText(output).then(() => {
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2500);
      showToast('Teks standings dah copy.');
    }).catch(() => {
      showToast('Tak dapat copy teks standings.');
    });
  };

  const handleDownloadOcrPoster = async (scrim, explicitUrl) => {
    const posterUrl = explicitUrl || getScrimOcrPosterUrl(scrim);
    if (!posterUrl) {
      showToast('Tiada poster asal OCR untuk rekod ini.');
      return;
    }
    const baseName = sanitizeTextInput(scrim?.title || 'scrim-poster', 60)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'scrim-poster';
    const extMatch = posterUrl.match(/\.([a-z0-9]{3,4})(?:[?#]|$)/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const fileName = scrim?.matches?.[0]?.ocrPosterFileName || `${baseName}-poster.${ext}`;

    try {
      const host = new URL(posterUrl).hostname.toLowerCase();
      if (host.endsWith('google.com') || host.endsWith('googleusercontent.com')) {
        window.open(posterUrl, '_blank', 'noopener,noreferrer');
        showToast('Membuka muat turun poster asal dari Google Drive.');
        return;
      }
    } catch {
      return;
    }

    try {
      const res = await fetch(posterUrl);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      showToast('Poster asal OCR berjaya dimuat turun.');
    } catch {
      window.open(posterUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // INSTAGRAM STORY INFOGRAPHIC ENGINE
  const handleShareToInstagramStory = async (team, stats, hostFilterName, eventTypeLabel) => {
    if (!team || !stats) {
      showToast('Belum ada statistik untuk buat kad.');
      return;
    }

    const drawRoundRect = (ctx, x, y, w, h, r) => {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    };

    const truncateText = (ctx, text, maxWidth) => {
      const str = String(text || '');
      if (ctx.measureText(str).width <= maxWidth) return str;
      let truncated = str;
      while (truncated.length > 1 && ctx.measureText(truncated + '...').width > maxWidth) {
        truncated = truncated.slice(0, -1);
      }
      return truncated + '...';
    };

    const loadCorsImage = (url) => new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 4000);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });

    try {
      setIsGeneratingStory(true);
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const fontSans = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const fontMono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

      // 1. Matte dark solid background matching in-app Team Profile mood
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, 1080, 1920);

      // Subtle hairline grid overlay
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 1;
      for (let gx = 64; gx < 1080; gx += 95) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, 1920);
        ctx.stroke();
      }

      const padX = 64;
      const contentW = 1080 - padX * 2; // 952

      // Top Header Bar
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 22px ${fontSans}`;
      ctx.fillText('SCRIM HUB', padX, 102);

      ctx.fillStyle = '#71717a';
      ctx.font = `700 18px ${fontMono}`;
      ctx.fillText('•  TEAM ANALYTICS', padX + ctx.measureText('SCRIM HUB').width + 16, 101);

      const scopeTopLabel = `${(eventTypeLabel || 'OFFICIAL SCRIM & TOUR').toUpperCase()} • ${hostFilterName === 'ALL' ? 'ALL HOSTS' : String(hostFilterName || '').toUpperCase()}`;
      ctx.font = `700 16px ${fontMono}`;
      const clampedScopeTop = truncateText(ctx, scopeTopLabel, 460);
      const scopePillW = Math.min(480, ctx.measureText(clampedScopeTop).width + 36);
      drawRoundRect(ctx, 1080 - padX - scopePillW, 72, scopePillW, 42, 21);
      ctx.fillStyle = '#141418';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#a1a1aa';
      ctx.textAlign = 'center';
      ctx.fillText(clampedScopeTop, 1080 - padX - scopePillW / 2, 99);

      // 2. Team Identity Hero Card
      const heroY = 128;
      const heroH = 248;
      drawRoundRect(ctx, padX, heroY, contentW, heroH, 34);
      ctx.fillStyle = '#141418';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Team Avatar (logo_url or solid lime tag box)
      const avatarX = padX + 36;
      const avatarY = heroY + 28;
      const avatarSize = 126;
      const teamLogoImg = await loadCorsImage(team.logo_url);

      if (teamLogoImg) {
        ctx.save();
        drawRoundRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 28);
        ctx.clip();
        ctx.fillStyle = '#09090b';
        ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
        const scale = Math.max(avatarSize / teamLogoImg.width, avatarSize / teamLogoImg.height);
        const drawW = teamLogoImg.width * scale;
        const drawH = teamLogoImg.height * scale;
        ctx.drawImage(
          teamLogoImg,
          avatarX + (avatarSize - drawW) / 2,
          avatarY + (avatarSize - drawH) / 2,
          drawW,
          drawH
        );
        ctx.restore();
        drawRoundRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 28);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        drawRoundRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 28);
        ctx.fillStyle = '#D7FF00';
        ctx.fill();
        ctx.fillStyle = '#000000';
        ctx.font = `900 36px ${fontSans}`;
        ctx.textAlign = 'center';
        ctx.fillText(truncateText(ctx, team.tag || 'TM', avatarSize - 20), avatarX + avatarSize / 2, avatarY + 76);
      }

      // Compute overall rank matching Team Matrix (#rank without 'Global')
      const targetTeamKey = getCanonicalTeamKey(team.name);
      const rankIdx = Array.isArray(validTeamList)
        ? validTeamList.findIndex(t => getCanonicalTeamKey(t.name) === targetTeamKey)
        : -1;
      const overallRank = rankIdx >= 0 ? rankIdx + 1 : null;

      // Team Name + #Rank pill
      const infoX = avatarX + avatarSize + 30;
      const rightEdgeHero = padX + contentW - 36;
      const sessionCount = stats.results ? stats.results.length : 0;

      ctx.font = `900 42px ${fontSans}`;
      const rankText = overallRank ? `#${overallRank}` : '';
      let rankPillW = 0;
      if (rankText) {
        ctx.font = `900 22px ${fontSans}`;
        rankPillW = ctx.measureText(rankText).width + 30;
      }

      ctx.font = `900 42px ${fontSans}`;
      const maxNameW = rightEdgeHero - infoX - (rankPillW ? rankPillW + 16 : 0);
      const displayTeamName = truncateText(ctx, team.name || 'UNKNOWN TEAM', maxNameW);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(displayTeamName, infoX, avatarY + 52);

      if (rankText) {
        const nameW = ctx.measureText(displayTeamName).width;
        const rPillX = infoX + nameW + 14;
        const rPillY = avatarY + 20;
        drawRoundRect(ctx, rPillX, rPillY, rankPillW, 38, 19);
        ctx.fillStyle = 'rgba(215, 255, 0, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(215, 255, 0, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#D7FF00';
        ctx.font = `900 22px ${fontSans}`;
        ctx.textAlign = 'center';
        ctx.fillText(rankText, rPillX + rankPillW / 2, rPillY + 26);
      }

      // Team subtitle
      ctx.textAlign = 'left';
      ctx.fillStyle = '#a1a1aa';
      ctx.font = `600 20px ${fontSans}`;
      ctx.fillText(`Tag: [${team.tag || '---'}]  •  ${sessionCount} Sesi Berdaftar`, infoX, avatarY + 96);

      // Divider & Scope Pills inside Hero Card
      const scopeRowY = heroY + 178;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX + 36, scopeRowY);
      ctx.lineTo(padX + contentW - 36, scopeRowY);
      ctx.stroke();

      ctx.fillStyle = '#71717a';
      ctx.font = `800 17px ${fontSans}`;
      ctx.textAlign = 'left';
      ctx.fillText('SKOP:', padX + 36, scopeRowY + 42);

      const activeScopeText = eventTypeLabel === 'Tournament'
        ? 'Tournament Sahaja'
        : (eventTypeLabel === 'Scrim' ? 'Scrim Sahaja' : 'Semua Rekod');
      ctx.font = `800 18px ${fontSans}`;
      const activePillW = ctx.measureText(activeScopeText).width + 36;
      const scopePillStartX = padX + 106;
      drawRoundRect(ctx, scopePillStartX, scopeRowY + 16, activePillW, 38, 12);
      ctx.fillStyle = '#D7FF00';
      ctx.fill();
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.fillText(activeScopeText, scopePillStartX + activePillW / 2, scopeRowY + 41);

      if (hostFilterName && hostFilterName !== 'ALL') {
        const hostTagText = truncateText(ctx, `Host: ${hostFilterName}`, 420);
        ctx.font = `700 17px ${fontSans}`;
        const hostPillW = ctx.measureText(hostTagText).width + 32;
        const hostPillX = scopePillStartX + activePillW + 12;
        drawRoundRect(ctx, hostPillX, scopeRowY + 16, hostPillW, 38, 12);
        ctx.fillStyle = '#18181b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#d4d4d8';
        ctx.fillText(hostTagText, hostPillX + hostPillW / 2, scopeRowY + 41);
      }

      // 3. 4 Bento Stats Cards (2x2 Grid matching Team Profile UI)
      const gridY = 398;
      const gridGap = 18;
      const cardW = (contentW - gridGap) / 2; // 467
      const cardH = 160;
      const matchesCount = stats.matchesCount || 0;
      const avgKillsPerMatch = matchesCount > 0
        ? (Number(stats.totalKills || 0) / matchesCount).toFixed(1)
        : '0.0';

      const bentoCards = [
        {
          x: padX,
          y: gridY,
          label: 'TOTAL POINTS',
          value: String(stats.totalPts || 0),
          valueColor: '#D7FF00',
          sub: `~${stats.avgPts || '0.0'} pts / sesi`,
          glow: 'rgba(215, 255, 0, 0.08)'
        },
        {
          x: padX + cardW + gridGap,
          y: gridY,
          label: 'ELIMINATIONS',
          value: String(stats.totalKills || 0),
          valueColor: '#ffffff',
          sub: `~${avgKillsPerMatch} Elims / match`,
          glow: 'rgba(255, 255, 255, 0.04)'
        },
        {
          x: padX,
          y: gridY + cardH + gridGap,
          label: 'WWCD DINNERS',
          value: String(stats.totalWwcd || 0),
          valueColor: '#D7FF00',
          sub: `${stats.winRate || '0%'} Win Rate`,
          glow: 'rgba(245, 158, 11, 0.07)'
        },
        {
          x: padX + cardW + gridGap,
          y: gridY + cardH + gridGap,
          label: 'SESI / MATCH',
          value: String(sessionCount),
          valueColor: '#ffffff',
          sub: `${matchesCount} match beraksi`,
          glow: 'rgba(16, 185, 129, 0.06)'
        }
      ];

      bentoCards.forEach((c) => {
        drawRoundRect(ctx, c.x, c.y, cardW, cardH, 28);
        ctx.fillStyle = '#121216';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#a1a1aa';
        ctx.font = `800 16px ${fontSans}`;
        ctx.fillText(c.label, c.x + cardW / 2, c.y + 38);

        ctx.fillStyle = c.valueColor;
        ctx.font = `900 62px ${fontSans}`;
        ctx.fillText(c.value, c.x + cardW / 2, c.y + 102);

        ctx.fillStyle = '#71717a';
        ctx.font = `600 17px ${fontMono}`;
        ctx.fillText(c.sub, c.x + cardW / 2, c.y + 138);
      });

      // 4. Profil Gaya Permainan Card (KP vs PP Split Bar)
      const ratioY = gridY + cardH * 2 + gridGap + 22; // 758
      const ratioH = 172;
      const totalPtsNum = Number(stats.totalPts || 0);
      const totalKillsNum = Number(stats.totalKills || 0);
      const placementPtsNum = Math.max(0, totalPtsNum - totalKillsNum);
      const kpPercent = totalPtsNum > 0 ? Math.round((totalKillsNum / totalPtsNum) * 100) : 0;
      const ppPercent = totalPtsNum > 0 ? Math.max(0, 100 - kpPercent) : 0;

      drawRoundRect(ctx, padX, ratioY, contentW, ratioH, 28);
      ctx.fillStyle = '#121216';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#a1a1aa';
      ctx.font = `800 16px ${fontSans}`;
      ctx.fillText('PROFIL GAYA PERMAINAN', padX + 36, ratioY + 42);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 22px ${fontSans}`;
      ctx.fillText('Taburan Mata Pasukan', padX + 36, ratioY + 72);

      // Elims / PP percentage readout on right
      const ppText = `PP: ${ppPercent}%`;
      const kpText = `Elims: ${kpPercent}%`;
      ctx.font = `900 22px ${fontMono}`;
      const ppW = ctx.measureText(ppText).width;
      const dotSep = '  •  ';
      const sepW = ctx.measureText(dotSep).width;
      const rightEdgeRatio = padX + contentW - 36;

      ctx.textAlign = 'right';
      ctx.fillStyle = '#2dd4bf';
      ctx.fillText(ppText, rightEdgeRatio, ratioY + 62);

      ctx.fillStyle = '#52525b';
      ctx.fillText(dotSep, rightEdgeRatio - ppW, ratioY + 62);

      ctx.fillStyle = '#D7FF00';
      ctx.fillText(kpText, rightEdgeRatio - ppW - sepW, ratioY + 62);

      // Segmented Progress Bar
      const barX = padX + 36;
      const barY = ratioY + 94;
      const barW = contentW - 72;
      const barH = 20;

      drawRoundRect(ctx, barX, barY, barW, barH, 10);
      ctx.fillStyle = '#27272a';
      ctx.fill();

      ctx.save();
      drawRoundRect(ctx, barX, barY, barW, barH, 10);
      ctx.clip();
      const kpFillW = (barW * kpPercent) / 100;
      if (kpFillW > 0) {
        ctx.fillStyle = '#D7FF00';
        ctx.fillRect(barX, barY, kpFillW, barH);
      }
      if (barW - kpFillW > 0) {
        ctx.fillStyle = '#10b981';
        ctx.fillRect(barX + kpFillW, barY, barW - kpFillW, barH);
      }
      ctx.restore();

      // Legend Row
      const legendY = ratioY + 148;
      ctx.fillStyle = '#D7FF00';
      ctx.beginPath();
      ctx.arc(barX + 7, legendY - 6, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#d4d4d8';
      ctx.font = `600 18px ${fontSans}`;
      ctx.fillText(`Elimination Points (${totalKillsNum} pts)`, barX + 22, legendY);

      const rightLegendText = `Placement Points (${placementPtsNum} pts)`;
      ctx.textAlign = 'right';
      ctx.fillText(rightLegendText, barX + barW, legendY);
      const rightLegendW = ctx.measureText(rightLegendText).width;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(barX + barW - rightLegendW - 16, legendY - 6, 6.5, 0, Math.PI * 2);
      ctx.fill();

      // 5. Merged Smooth Dual-Line Chart (Elims vs PP per Scrim)
      const chartY = ratioY + ratioH + 22; // 952
      const chartH = 424;
      const trendSeries = buildScrimTrendSeries(stats.results || [], 8);

      drawRoundRect(ctx, padX, chartY, contentW, chartH, 28);
      ctx.fillStyle = '#121216';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Chart Header & Dual Legend Pills
      ctx.textAlign = 'left';
      ctx.fillStyle = '#a1a1aa';
      ctx.font = `800 16px ${fontSans}`;
      ctx.fillText('TREN PRESTASI PER SCRIM', padX + 36, chartY + 42);

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 24px ${fontSans}`;
      ctx.fillText('Elims vs Placement Points (PP)', padX + 36, chartY + 74);

      const drawLegendPill = (px, py, label, dotColor, bgTint, borderTint, textColor) => {
        ctx.font = `800 16px ${fontMono}`;
        const pw = ctx.measureText(label).width + 46;
        drawRoundRect(ctx, px, py, pw, 34, 17);
        ctx.fillStyle = bgTint;
        ctx.fill();
        ctx.strokeStyle = borderTint;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(px + 18, py + 17, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = textColor;
        ctx.textAlign = 'left';
        ctx.fillText(label, px + 32, py + 23);
        return pw;
      };

      const ppPillLabel = 'PP';
      ctx.font = `800 16px ${fontMono}`;
      const ppPillW = ctx.measureText(ppPillLabel).width + 46;
      const killsPillLabel = 'Elims';
      const killsPillW = ctx.measureText(killsPillLabel).width + 46;
      const pillRightEdge = padX + contentW - 36;
      drawLegendPill(pillRightEdge - ppPillW, chartY + 34, ppPillLabel, '#2DD4BF', 'rgba(45, 212, 191, 0.12)', 'rgba(45, 212, 191, 0.35)', '#5eead4');
      drawLegendPill(pillRightEdge - ppPillW - 12 - killsPillW, chartY + 34, killsPillLabel, '#D7FF00', 'rgba(215, 255, 0, 0.12)', 'rgba(215, 255, 0, 0.35)', '#D7FF00');

      // Chart Insight KPI Strip
      const stripY = chartY + 96;
      const stripGap = 14;
      const stripCardW = (contentW - 72 - stripGap * 2) / 3;
      const insightCards = [
        {
          label: 'PURATA ELIMS',
          val: `${trendSeries.avgKills} / sesi`,
          color: '#D7FF00'
        },
        {
          label: 'PURATA PP',
          val: `${trendSeries.avgPp} / sesi`,
          color: '#2DD4BF'
        },
        {
          label: 'PUNCAK TERBAIK',
          val: trendSeries.bestScrim ? `${trendSeries.bestScrim.points} PTS` : '-',
          color: '#ffffff'
        }
      ];

      insightCards.forEach((ic, idx) => {
        const ix = padX + 36 + idx * (stripCardW + stripGap);
        drawRoundRect(ctx, ix, stripY, stripCardW, 52, 14);
        ctx.fillStyle = '#0d0d11';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#71717a';
        ctx.font = `700 12px ${fontMono}`;
        ctx.fillText(ic.label, ix + 16, stripY + 20);

        ctx.fillStyle = ic.color;
        ctx.font = `900 19px ${fontMono}`;
        ctx.fillText(truncateText(ctx, ic.val, stripCardW - 32), ix + 16, stripY + 43);
      });

      // Plot Area
      const plotLeft = padX + 42;
      const plotRight = padX + contentW - 64;
      const plotW = plotRight - plotLeft;
      const plotTop = chartY + 186;
      const plotBottom = chartY + 354;
      const plotH = plotBottom - plotTop;

      // Gridlines & Y Scale
      [0, 0.5, 1].forEach((ratio) => {
        const gy = plotBottom - ratio * plotH;
        const yVal = Math.round(trendSeries.yMax * ratio);
        ctx.save();
        ctx.strokeStyle = ratio === 0 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1.2;
        if (ratio !== 0) ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(plotLeft, gy);
        ctx.lineTo(plotRight, gy);
        ctx.stroke();
        ctx.restore();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#71717a';
        ctx.font = `700 15px ${fontMono}`;
        ctx.fillText(String(yVal), plotRight + 12, gy + 5);
      });

      const tItems = trendSeries.items;
      if (tItems.length === 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#71717a';
        ctx.font = `600 18px ${fontSans}`;
        ctx.fillText('Tiada data graf scrim dalam skop ini.', padX + contentW / 2, (plotTop + plotBottom) / 2);
      } else {
        const nPts = tItems.length;
        const getChartX = (idx) => (nPts === 1 ? plotLeft + plotW / 2 : plotLeft + (idx / (nPts - 1)) * plotW);
        const getChartY = (val) => plotBottom - (Math.max(0, val) / trendSeries.yMax) * plotH;

        const killsPts = tItems.map((d, i) => ({ x: getChartX(i), y: getChartY(d.kills), data: d }));
        const ppPts = tItems.map((d, i) => ({ x: getChartX(i), y: getChartY(d.pp), data: d }));
        const killsSegs = computeSmoothBezierSegments(killsPts, plotTop, plotBottom, 0.2);
        const ppSegs = computeSmoothBezierSegments(ppPts, plotTop, plotBottom, 0.2);

        const drawCanvasCurve = (pts, segs, lineColor, areaTopRgba, glowColor) => {
          if (pts.length === 1) {
            ctx.save();
            ctx.strokeStyle = lineColor;
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 8]);
            ctx.beginPath();
            ctx.moveTo(plotLeft, pts[0].y);
            ctx.lineTo(plotRight, pts[0].y);
            ctx.stroke();
            ctx.restore();
            return;
          }

          // Solid translucent area fill
          ctx.beginPath();
          ctx.moveTo(pts[0].x, plotBottom);
          ctx.lineTo(pts[0].x, pts[0].y);
          segs.forEach((s) => ctx.bezierCurveTo(s.cp1x, s.cp1y, s.cp2x, s.cp2y, s.x, s.y));
          ctx.lineTo(pts[pts.length - 1].x, plotBottom);
          ctx.closePath();
          ctx.fillStyle = areaTopRgba;
          ctx.fill();

          // Glowing smooth line
          ctx.save();
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = 14;
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          segs.forEach((s) => ctx.bezierCurveTo(s.cp1x, s.cp1y, s.cp2x, s.cp2y, s.x, s.y));
          ctx.stroke();
          ctx.restore();
        };

        drawCanvasCurve(ppPts, ppSegs, '#2DD4BF', 'rgba(45, 212, 191, 0.10)', 'rgba(45, 212, 191, 0.55)');
        drawCanvasCurve(killsPts, killsSegs, '#D7FF00', 'rgba(215, 255, 0, 0.12)', 'rgba(215, 255, 0, 0.60)');

        // Nodes, Peak Callouts & Scrim Labels
        tItems.forEach((d, idx) => {
          const kp = killsPts[idx];
          const pp = ppPts[idx];
          const isPeakK = idx === trendSeries.peakKillsIdx;
          const isPeakP = idx === trendSeries.peakPpIdx;

          // PP Node
          ctx.beginPath();
          ctx.arc(pp.x, pp.y, isPeakP ? 8 : 6, 0, Math.PI * 2);
          ctx.fillStyle = '#09090b';
          ctx.fill();
          ctx.strokeStyle = '#2DD4BF';
          ctx.lineWidth = isPeakP ? 4 : 3;
          ctx.stroke();

          // Kills Node
          ctx.beginPath();
          ctx.arc(kp.x, kp.y, isPeakK ? 8.5 : 6.5, 0, Math.PI * 2);
          ctx.fillStyle = '#09090b';
          ctx.fill();
          ctx.strokeStyle = '#D7FF00';
          ctx.lineWidth = isPeakK ? 4 : 3;
          ctx.stroke();

          // Peak / Key numeric callouts
          ctx.textAlign = 'center';
          if (isPeakK || nPts <= 4) {
            ctx.fillStyle = '#D7FF00';
            ctx.font = `900 14px ${fontMono}`;
            const labelX = Math.max(plotLeft + 28, Math.min(plotRight - 28, kp.x));
            ctx.fillText(`${d.kills} Elims`, labelX, Math.max(plotTop - 6, kp.y - 14));
          }
          if (isPeakP || nPts <= 4) {
            ctx.fillStyle = '#2DD4BF';
            ctx.font = `900 15px ${fontMono}`;
            const labelY = Math.abs(kp.y - pp.y) < 24 && pp.y >= kp.y
              ? Math.min(plotBottom - 4, pp.y + 22)
              : Math.max(plotTop - 6, pp.y - 14);
            ctx.fillText(`${d.pp}PP`, pp.x, labelY);
          }

          // X-axis label & short date
          ctx.fillStyle = '#a1a1aa';
          ctx.font = `700 14px ${fontSans}`;
          ctx.fillText(d.shortLabel, kp.x, plotBottom + 24);
          if (d.shortDate) {
            ctx.fillStyle = '#52525b';
            ctx.font = `600 13px ${fontMono}`;
            ctx.fillText(d.shortDate, kp.x, plotBottom + 44);
          }
        });
      }

      // 6. Sejarah Perlawanan (Top 3 Recent Sessions matching accordion summary cards)
      const histHeaderY = chartY + chartH + 34; // 1410
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 20px ${fontSans}`;
      ctx.fillText('SEJARAH PERLAWANAN', padX, histHeaderY);

      const recBadgeText = `${sessionCount} Rekod`;
      ctx.font = `700 16px ${fontSans}`;
      const recBadgeW = ctx.measureText(recBadgeText).width + 28;
      drawRoundRect(ctx, padX + contentW - recBadgeW, histHeaderY - 24, recBadgeW, 30, 15);
      ctx.fillStyle = '#141418';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#a1a1aa';
      ctx.textAlign = 'center';
      ctx.fillText(recBadgeText, padX + contentW - recBadgeW / 2, histHeaderY - 4);

      const recentResults = (stats.results || []).slice(0, 3);
      const rowStartY = histHeaderY + 18; // 1428
      const rowH = 94;
      const rowGap = 14;

      if (recentResults.length === 0) {
        drawRoundRect(ctx, padX, rowStartY, contentW, 130, 22);
        ctx.fillStyle = '#121216';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.stroke();
        ctx.fillStyle = '#71717a';
        ctx.font = `600 20px ${fontSans}`;
        ctx.textAlign = 'center';
        ctx.fillText('Tiada rekod perlawanan dalam skop ini.', 540, rowStartY + 72);
      } else {
        recentResults.forEach((res, idx) => {
          const ry = rowStartY + idx * (rowH + rowGap);
          drawRoundRect(ctx, padX, ry, contentW, rowH, 22);
          ctx.fillStyle = '#121216';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Left Accent Icon Tile
          const tileX = padX + 20;
          const tileY = ry + 18;
          const tileSize = 58;
          drawRoundRect(ctx, tileX, tileY, tileSize, tileSize, 15);
          ctx.fillStyle = res.ranking === 1 ? 'rgba(245, 158, 11, 0.14)' : '#18181b';
          ctx.fill();
          ctx.strokeStyle = res.ranking === 1 ? 'rgba(245, 158, 11, 0.35)' : 'rgba(255, 255, 255, 0.08)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = res.ranking === 1 ? '#fbbf24' : '#a1a1aa';
          ctx.font = `900 20px ${fontMono}`;
          ctx.textAlign = 'center';
          ctx.fillText(`#${res.ranking || '-'}`, tileX + tileSize / 2, tileY + 36);

          // Right Rank Pill
          const rightRankStr = `#${res.ranking || '-'}`;
          ctx.font = `900 20px ${fontSans}`;
          const rightPillW = Math.max(68, ctx.measureText(rightRankStr).width + 28);
          const rightPillX = padX + contentW - 22 - rightPillW;
          const rightPillY = ry + 26;
          drawRoundRect(ctx, rightPillX, rightPillY, rightPillW, 42, 13);
          ctx.fillStyle = res.ranking <= 3 ? 'rgba(215, 255, 0, 0.14)' : '#18181b';
          ctx.fill();
          ctx.strokeStyle = res.ranking <= 3 ? 'rgba(215, 255, 0, 0.35)' : 'rgba(255, 255, 255, 0.08)';
          ctx.stroke();
          ctx.fillStyle = res.ranking <= 3 ? '#D7FF00' : '#e4e4e7';
          ctx.textAlign = 'center';
          ctx.fillText(rightRankStr, rightPillX + rightPillW / 2, rightPillY + 28);

          // Event Title + Type Pill + Tier Pill
          const textX = tileX + tileSize + 18;
          const titleMaxW = rightPillX - textX - 180;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 22px ${fontSans}`;
          const eventTitle = truncateText(ctx, res.scrimName || 'Scrim Session', Math.max(200, titleMaxW));
          ctx.fillText(eventTitle, textX, ry + 40);
          const titleActualW = ctx.measureText(eventTitle).width;

          // Event Type Badge (SCRIM / TOUR)
          const typeLabel = res.eventType === 'Tour' ? 'TOUR' : 'SCRIM';
          ctx.font = `900 13px ${fontSans}`;
          const typeBadgeW = ctx.measureText(typeLabel).width + 16;
          let badgeCursorX = textX + titleActualW + 10;
          drawRoundRect(ctx, badgeCursorX, ry + 22, typeBadgeW, 22, 6);
          ctx.fillStyle = res.eventType === 'Tour' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(215, 255, 0, 0.12)';
          ctx.fill();
          ctx.strokeStyle = res.eventType === 'Tour' ? 'rgba(245, 158, 11, 0.35)' : 'rgba(215, 255, 0, 0.30)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = res.eventType === 'Tour' ? '#fbbf24' : '#D7FF00';
          ctx.textAlign = 'center';
          ctx.fillText(typeLabel, badgeCursorX + typeBadgeW / 2, ry + 37);
          badgeCursorX += typeBadgeW + 8;

          // Scrim Tier Badge
          if (res.scrimTier) {
            const tierLabel = truncateText(ctx, res.scrimTier, Math.max(60, rightPillX - badgeCursorX - 14));
            ctx.font = `700 13px ${fontSans}`;
            const tierBadgeW = ctx.measureText(tierLabel).width + 16;
            if (badgeCursorX + tierBadgeW < rightPillX - 10) {
              drawRoundRect(ctx, badgeCursorX, ry + 22, tierBadgeW, 22, 6);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
              ctx.fill();
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
              ctx.stroke();
              ctx.fillStyle = '#d4d4d8';
              ctx.textAlign = 'center';
              ctx.fillText(tierLabel, badgeCursorX + tierBadgeW / 2, ry + 37);
            }
          }

          // Bottom metadata line: Date • PTS • Kills • PP • WWCD
          const rowPp = Math.max(0, (res.points || 0) - (res.kills || 0));
          ctx.textAlign = 'left';
          ctx.fillStyle = '#71717a';
          ctx.font = `600 16px ${fontMono}`;
          const datePart = res.date ? `${res.date}  •  ` : '';
          ctx.fillText(datePart, textX, ry + 70);
          const datePartW = datePart ? ctx.measureText(datePart).width : 0;

          ctx.fillStyle = '#D7FF00';
          ctx.font = `800 16px ${fontMono}`;
          const ptsPart = `${res.points || 0} PTS`;
          ctx.fillText(ptsPart, textX + datePartW, ry + 70);
          const ptsPartW = ctx.measureText(ptsPart).width;

          ctx.fillStyle = '#a1a1aa';
          ctx.font = `600 16px ${fontMono}`;
          const extraStats = `  •  ${res.kills || 0} Elims + ${rowPp} PP${res.wwcd > 0 ? `  •  ${res.wwcd} WWCD` : ''}`;
          ctx.fillText(extraStats, textX + datePartW + ptsPartW, ry + 70);
        });

        if (stats.results.length > 3) {
          const extraY = rowStartY + 3 * (rowH + rowGap) + 18;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#71717a';
          ctx.font = `600 17px ${fontSans}`;
          ctx.fillText(`+ ${stats.results.length - 3} lagi rekod perlawanan di Scrim Hub`, 540, extraY);
        }
      }

      // 6. Clean Matte Footer
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, 1796);
      ctx.lineTo(1080 - padX, 1796);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 24px ${fontSans}`;
      ctx.fillText('SCRIM HUB', padX, 1850);

      ctx.fillStyle = '#71717a';
      ctx.font = `600 18px ${fontSans}`;
      ctx.fillText('BY RY.KHOR  •  OFFICIAL ANALYTICS', padX + ctx.measureText('SCRIM HUB').width + 20, 1849);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#D7FF00';
      ctx.font = `900 26px ${fontSans}`;
      ctx.fillText('scrim.rykhor.my', 1080 - padX, 1850);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;

      const fileSlug = (team.tag || 'team').replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'team';
      const scopeSlug = (eventTypeLabel || 'stats').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
      const fileName = `${fileSlug}-${scopeSlug}-stats.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `[${team.tag}] ${eventTypeLabel} Stats`,
            text: `Statistik pasukan ${team.name} di SCRIM HUB! (scrim.rykhor.my)`
          });
          showToast('Kad Story 9:16 ready untuk share!');
        } catch (err) {
          if (err.name !== 'AbortError') showToast('Error: ' + err.message);
        }
      } else {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = fileName;
        link.href = objectUrl;
        link.click();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
        showToast('Kad statistik dah download!');
      }

    } catch (error) {
      showToast('Tak dapat buat kad: ' + error.message);
    } finally {
      setIsGeneratingStory(false);
    }
  };

  const [teamSearchQuery, setTeamSearchQuery] = useState('');
  const [selectedTeamProfile, setSelectedTeamProfile] = useState('');
  const pendingTeamSlugRef = useRef((() => {
    try {
      const m = window.location.pathname.match(/^\/team\/([^/]+)\/?$/i);
      return m ? decodeURIComponent(m[1]).toLowerCase() : '';
    } catch {
      return '';
    }
  })());
  const pendingScrimIdRef = useRef((() => {
    try {
      const m = window.location.pathname.match(/^\/scrim\/([^/]+)\/?$/i);
      return m ? decodeURIComponent(m[1]) : '';
    } catch {
      return '';
    }
  })());
  const [expandedTeamScrimIdxs, setExpandedTeamScrimIdxs] = useState({});

  useEffect(() => {
    if (!selectedTeamProfile) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const raf = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
    const timer = setTimeout(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, 20);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [selectedTeamProfile]);

  const toggleTeamScrimExpand = (idx) => {
    setExpandedTeamScrimIdxs(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };

  const teamsStats = useMemo(() => {
    // Recompute when user-defined custom team merges update localStorage aliases
    if (teamAliasVersion < 0) return {};
    const registeredByKey = {};
    const statsByKey = {};
    const signatureToKey = {};

    const resolveUnifiedKey = (rawName) => {
      const baseKey = getCanonicalTeamKey(rawName);
      if (!baseKey) return '';
      const sig = getCompactTeamSignature(rawName);
      if (sig && signatureToKey[sig]) {
        return signatureToKey[sig];
      }
      if (sig) {
        signatureToKey[sig] = baseKey;
      }
      return baseKey;
    };

    // Seed registered teams by canonical key so alias variants share canonical metadata
    teams.forEach(t => {
      if (!t || !t.name) return;
      const cleanName = cleanTeamDisplayName(t.name);
      const teamKey = resolveUnifiedKey(cleanName);
      if (!teamKey) return;

      const isMecKey = teamKey === 'mec';
      const isDacsVictimKey = teamKey === 'dacs x victim';
      const resolvedName = resolveTeamDisplayName(cleanName);
      const targetName = isMecKey
        ? (resolvedName || 'MEC')
        : isDacsVictimKey
          ? 'DACS X VICTIM'
          : (resolvedName || cleanName || t.name);
      const targetTag = isMecKey
        ? 'MEC'
        : isDacsVictimKey
          ? 'DACS'
          : (t.tag || cleanName.slice(0, 4).toUpperCase());

      const existingReg = registeredByKey[teamKey];
      if (!existingReg) {
        registeredByKey[teamKey] = {
          ...t,
          name: targetName,
          tag: targetTag,
          logo_url: t.logo_url || null
        };
      } else {
        if (isMecKey && !/mec/i.test(existingReg.name)) {
          existingReg.name = targetName;
          existingReg.tag = 'MEC';
        } else if (isDacsVictimKey && !/^dacs x victim$/i.test(existingReg.name)) {
          existingReg.name = 'DACS X VICTIM';
          existingReg.tag = 'DACS';
        }
        if (!existingReg.logo_url && t.logo_url) {
          existingReg.logo_url = t.logo_url;
        }
      }

      if (!statsByKey[teamKey]) {
        statsByKey[teamKey] = {
          canonicalKey: teamKey,
          nameCounts: new Map([[targetName, 1]]),
          name: targetName,
          tag: targetTag,
          logo_url: t.logo_url || null,
          scrimResults: [],
          totalKills: 0,
          totalPoints: 0,
          totalWWCD: 0,
          matchesCount: 0
        };
      } else {
        statsByKey[teamKey].nameCounts.set(targetName, (statsByKey[teamKey].nameCounts.get(targetName) || 0) + 1);
        if (!statsByKey[teamKey].logo_url && t.logo_url) {
          statsByKey[teamKey].logo_url = t.logo_url;
        }
      }
    });

    scrims.forEach(scrim => {
      const scrimSummary = {};
      const eventType = scrim.event_type || 'Scrim';

      (scrim.matches || []).forEach(m => {
        if (!m || !m.results || m.results.length === 0) return;

        // Ensure match has at least some valid scoring or placement data
        const matchHasData = m.results.some(r =>
          (r.placement !== '' && r.placement !== null && r.placement !== undefined && Number(r.placement) > 0) ||
          Number(r.kills) > 0 ||
          Number(r.totalPts) > 0 ||
          Boolean(r.wwcd)
        );
        if (!matchHasData) return;

        m.results.forEach(r => {
          if (!r || !r.teamName || !r.teamName.trim()) return;
          // Clean country flag emojis, spaces/unicode & resolve canonical alias key
          const cleanTeamName = cleanTeamDisplayName(r.teamName);
          const teamKey = resolveUnifiedKey(cleanTeamName);
          if (!cleanTeamName || !teamKey) return;

          // Verify this specific team actually played or has recorded points/kills/placement
          const teamHasPlayed =
            (r.placement !== '' && r.placement !== null && r.placement !== undefined && Number(r.placement) > 0) ||
            Number(r.kills) > 0 ||
            Number(r.totalPts) > 0 ||
            Boolean(r.wwcd);
          if (!teamHasPlayed) return;

          const isMecKey = teamKey === 'mec';
          const isDacsVictimKey = teamKey === 'dacs x victim';
          const resolvedCleanName = resolveTeamDisplayName(cleanTeamName);
          const fallbackTeamName = isMecKey
            ? (resolvedCleanName || 'MEC')
            : isDacsVictimKey
              ? 'DACS X VICTIM'
              : (resolvedCleanName || cleanTeamName);
          const fallbackTag = isMecKey
            ? 'MEC'
            : isDacsVictimKey
              ? 'DACS'
              : (r.tag || cleanTeamName.slice(0, 4).toUpperCase());

          if (!scrimSummary[teamKey]) {
            const dbTeam = registeredByKey[teamKey];
            scrimSummary[teamKey] = {
              teamKey,
              nameCounts: new Map(),
              teamName: dbTeam?.name || fallbackTeamName,
              tag: isMecKey ? 'MEC' : isDacsVictimKey ? 'DACS' : (r.tag || dbTeam?.tag || fallbackTag),
              logo_url: dbTeam?.logo_url || null,
              totalPts: 0,
              totalKills: 0,
              wwcd: 0,
              matches: 0
            };
          }
          scrimSummary[teamKey].nameCounts.set(
            fallbackTeamName,
            (scrimSummary[teamKey].nameCounts.get(fallbackTeamName) || 0) + 1
          );
          if (cleanTeamName !== fallbackTeamName) {
            scrimSummary[teamKey].nameCounts.set(cleanTeamName, (scrimSummary[teamKey].nameCounts.get(cleanTeamName) || 0));
          }
          if (!scrimSummary[teamKey].tag && r.tag) {
            scrimSummary[teamKey].tag = r.tag;
          }
          scrimSummary[teamKey].totalPts += (Number(r.totalPts) || 0);
          scrimSummary[teamKey].totalKills += (Number(r.kills) || 0);
          scrimSummary[teamKey].matches += 1;
          scrimSummary[teamKey].wwcd += (typeof r.wwcd === 'number' ? r.wwcd : (r.wwcd ? 1 : (Number(r.placement) === 1 ? 1 : 0)));
        });
      });

      const sortedTeams = Object.values(scrimSummary)
        .filter(teamRes => teamRes.matches > 0)
        .sort((a, b) => b.totalPts - a.totalPts || b.wwcd - a.wwcd);

      sortedTeams.forEach((teamRes, idx) => {
        const teamKey = teamRes.teamKey;
        const dbTeam = registeredByKey[teamKey];
        if (!statsByKey[teamKey]) {
          statsByKey[teamKey] = {
            canonicalKey: teamKey,
            nameCounts: new Map(),
            name: teamRes.teamName,
            tag: teamRes.tag,
            logo_url: dbTeam?.logo_url || null,
            scrimResults: [],
            totalKills: 0,
            totalPoints: 0,
            totalWWCD: 0,
            matchesCount: 0
          };
        } else if (!statsByKey[teamKey].logo_url && dbTeam?.logo_url) {
          statsByKey[teamKey].logo_url = dbTeam.logo_url;
        }

        teamRes.nameCounts.forEach((count, rawVariant) => {
          statsByKey[teamKey].nameCounts.set(
            rawVariant,
            (statsByKey[teamKey].nameCounts.get(rawVariant) || 0) + count
          );
        });

        statsByKey[teamKey].totalKills += teamRes.totalKills;
        statsByKey[teamKey].totalPoints += teamRes.totalPts;
        statsByKey[teamKey].totalWWCD += teamRes.wwcd;
        statsByKey[teamKey].matchesCount += teamRes.matches;

        statsByKey[teamKey].scrimResults.push({
          scrimId: scrim.id,
          scrimData: scrim,
          scrimName: scrim.title,
          scrimTier: scrim.tier || 'Tier 1 (Pro)',
          eventType: eventType,
          ranking: idx + 1,
          points: teamRes.totalPts,
          kills: teamRes.totalKills,
          wwcd: teamRes.wwcd,
          matches: teamRes.matches,
          date: scrim.date,
          isFinished: scrim.is_finished,
          hostKey: scrim.created_by || scrim.host_name || 'Admin',
          hostName: scrim.host_name || 'Tournament Organizer'
        });
      });
    });

    // Only return teams that actually have recorded match data, using canonical display names!
    const activeStats = {};
    Object.values(statsByKey).forEach(t => {
      if (t.matchesCount > 0 && t.scrimResults && t.scrimResults.length > 0) {
        const dbTeam = registeredByKey[t.canonicalKey];
        const isMec = t.canonicalKey === 'mec';
        const isDacsVictim = t.canonicalKey === 'dacs x victim';
        const finalName = pickPreferredTeamDisplayName(t.nameCounts, dbTeam?.name || null, t.canonicalKey) || (isMec ? 'MEC' : isDacsVictim ? 'DACS X VICTIM' : t.name);
        const aliases = Array.from(t.nameCounts.keys());
        if (isMec && !aliases.some(a => /maqna/i.test(a))) {
          aliases.push('MAQNA', 'MAQNA Esports');
        }
        if (isDacsVictim && !aliases.some(a => /dacs xvictim/i.test(a))) {
          aliases.push('DACS XVICTIM');
        }
        activeStats[finalName] = {
          name: finalName,
          canonicalKey: t.canonicalKey,
          aliases,
          tag: (isMec && (!dbTeam?.tag || /^(?:mqn|maqna)$/i.test(dbTeam.tag)))
            ? 'MEC'
            : (isDacsVictim ? 'DACS' : (dbTeam?.tag || t.tag)),
          logo_url: dbTeam?.logo_url || t.logo_url || null,
          scrimResults: t.scrimResults,
          totalKills: t.totalKills,
          totalPoints: t.totalPoints,
          totalWWCD: t.totalWWCD,
          matchesCount: t.matchesCount
        };
      }
    });

    return activeStats;
  }, [scrims, teams, teamAliasVersion]);

  const validTeamList = useMemo(() => {
    const active = Object.values(teamsStats).filter(
      (t) => t.matchesCount > 0 && t.scrimResults && t.scrimResults.length > 0
    );
    return scoreAndRankTeams(
      active.map((t) => ({
        ...t,
        scopedPoints: t.totalPoints,
        scopedKills: t.totalKills,
        scopedWWCD: t.totalWWCD,
        scopedMatches: t.matchesCount,
        scopedEvents: t.scrimResults.length
      })),
      'AVG'
    ).ranked;
  }, [teamsStats]);

  const categoryTeamList = useMemo(() => {
    const { category, eventType, period, season, stage } = teamMatrixFilterState;
    const sssScope = { season, stage };
    if (category === 'ALL' && eventType === 'ALL' && period === 'ALL') {
      return validTeamList;
    }
    const scopedRows = validTeamList
      .map((t) => {
        const filtered = (t.scrimResults || []).filter((r) =>
          matchesStatsFilter(r, category, eventType, sssScope, period)
        );
        if (filtered.length === 0) return null;
        return {
          ...t,
          scopedPoints: filtered.reduce((acc, c) => acc + (Number(c.points) || 0), 0),
          scopedKills: filtered.reduce((acc, c) => acc + (Number(c.kills) || 0), 0),
          scopedWWCD: filtered.reduce((acc, c) => acc + (Number(c.wwcd) || 0), 0),
          scopedMatches: filtered.reduce((acc, c) => acc + (Number(c.matches) || 1), 0),
          scopedEvents: filtered.length
        };
      })
      .filter(Boolean);
    return scoreAndRankTeams(scopedRows, teamStatsRankMode).ranked;
  }, [validTeamList, teamMatrixFilterState, teamStatsRankMode]);

  const tier3RankedTeams = useMemo(() => {
    const t3Rows = validTeamList
      .map((t) => {
        const res = (t.scrimResults || []).filter((r) =>
          matchesStatsFilter(r, 'TIER_3', teamStatsEventType, SSS_DEFAULT_SELECTION, teamStatsPeriod)
        );
        if (res.length === 0) return null;
        const tier3Points = res.reduce((acc, c) => acc + (Number(c.points) || 0), 0);
        const tier3Kills = res.reduce((acc, c) => acc + (Number(c.kills) || 0), 0);
        const tier3WWCD = res.reduce((acc, c) => acc + (Number(c.wwcd) || 0), 0);
        const tier3Matches = res.reduce((acc, c) => acc + (Number(c.matches) || 1), 0);
        return {
          ...t,
          tier3Points,
          tier3Kills,
          tier3WWCD,
          tier3Events: res.length,
          tier3Matches,
          scopedPoints: tier3Points,
          scopedKills: tier3Kills,
          scopedWWCD: tier3WWCD,
          scopedMatches: tier3Matches,
          scopedEvents: res.length
        };
      })
      .filter(Boolean);
    return scoreAndRankTeams(t3Rows, teamStatsRankMode).ranked.map((t, idx) => ({
      ...t,
      tier3Avg: t.avgPts,
      tier3Events: t.scopedEvents,
      tier3Qualified: t.isQualified,
      tier3Rank: idx + 1
    }));
  }, [validTeamList, teamStatsEventType, teamStatsPeriod, teamStatsRankMode]);

  const tier3RankByTeam = useMemo(() => {
    const map = new Map();
    tier3RankedTeams.forEach((t) => {
      map.set(t.name, t);
    });
    return map;
  }, [tier3RankedTeams]);

  const filteredTeamList = useMemo(() => {
    const query = teamSearchQuery.toLowerCase().trim();
    return categoryTeamList.filter(t => 
      !query || 
      t.name.toLowerCase().includes(query) || 
      (t.tag && t.tag.toLowerCase().includes(query)) ||
      (Array.isArray(t.aliases) && t.aliases.some(alias => alias.toLowerCase().includes(query)))
    );
  }, [categoryTeamList, teamSearchQuery]);

  // Master Admin (Kuasa Mutlak) Manageable Teams Directory
  const allManageableTeams = useMemo(() => {
    const map = new Map();
    const signatureToKey = {};

    const resolveKey = (rawName) => {
      const base = getCanonicalTeamKey(rawName);
      if (!base) return '';
      const sig = getCompactTeamSignature(rawName);
      if (sig && signatureToKey[sig]) return signatureToKey[sig];
      if (sig) signatureToKey[sig] = base;
      return base;
    };

    // 1. Registered teams from state
    teams.forEach(t => {
      if (t && t.name) {
        const cleanName = cleanTeamDisplayName(t.name);
        const key = resolveKey(cleanName);
        if (!key) return;
        const resolvedName = resolveTeamDisplayName(cleanName);
        const targetName = key === 'mec'
          ? (resolvedName || 'MEC')
          : key === 'dacs x victim'
            ? 'DACS X VICTIM'
            : (resolvedName || cleanName);
        const targetTag = key === 'mec'
          ? 'MEC'
          : key === 'dacs x victim'
            ? 'DACS'
            : ((t.tag || cleanName.slice(0, 4)).trim().toUpperCase());
        const existing = map.get(key);
        map.set(key, {
          id: existing?.id || t.id || ('tm_' + cleanName.replace(/\s+/g, '_').toLowerCase()),
          name: existing?.name && /\s/.test(existing.name) && !/\s/.test(targetName) ? existing.name : targetName,
          tag: targetTag,
          logo_url: existing?.logo_url || t.logo_url || ''
        });
      }
    });

    // 2. Teams appearing in scrims/Team Matrix
    Object.values(teamsStats).forEach(st => {
      if (st && st.name) {
        const cleanName = cleanTeamDisplayName(st.name);
        const key = resolveKey(cleanName);
        if (!key) return;
        const resolvedName = resolveTeamDisplayName(cleanName);
        const targetName = key === 'mec'
          ? (resolvedName || 'MEC')
          : key === 'dacs x victim'
            ? 'DACS X VICTIM'
            : (resolvedName || cleanName);
        const targetTag = key === 'mec'
          ? 'MEC'
          : key === 'dacs x victim'
            ? 'DACS'
            : ((st.tag || cleanName.slice(0, 4)).trim().toUpperCase());
        if (!map.has(key)) {
          map.set(key, {
            id: 'tm_' + cleanName.replace(/\s+/g, '_').toLowerCase(),
            name: targetName,
            tag: targetTag,
            logo_url: st.logo_url || ''
          });
        } else if (!map.get(key).logo_url && st.logo_url) {
          map.get(key).logo_url = st.logo_url;
        }
      }
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [teams, teamsStats]);

  const resetOcrJob = useCallback(() => {
    ocrRunIdRef.current += 1;
    if (ocrProgressTimerRef.current) {
      window.clearInterval(ocrProgressTimerRef.current);
      ocrProgressTimerRef.current = null;
    }
    if (ocrSettleTimerRef.current) {
      window.clearTimeout(ocrSettleTimerRef.current);
      ocrSettleTimerRef.current = null;
    }
    if (ocrPreviewUrlRef.current && String(ocrPreviewUrlRef.current).startsWith('blob:')) {
      URL.revokeObjectURL(ocrPreviewUrlRef.current);
    }
    setOcrJob((prev) => ({
      ...prev,
      isProcessing: false,
      progress: 0,
      errorMsg: '',
      file: null,
      previewUrl: null,
      posterUrl: null,
      posterFileName: '',
      scrimName: '',
      scrimDate: new Date().toISOString().split('T')[0],
      standings: []
    }));
  }, []);

  const startBackgroundOcrScan = useCallback(async (selectedFile, { onSuccess, captchaToken = '', captchaAnswer = '' } = {}) => {
    if (!currentUser) {
      showToast('Sila log masuk atau daftar akaun dulu untuk guna AI OCR Scanner.');
      setIsAuthModalOpen(true);
      return;
    }
    if (!selectedFile) return;
    if (!captchaToken || !captchaAnswer) {
      setOcrCaptchaRequest({ file: selectedFile, onSuccess, errorMsg: '' });
      return;
    }
    const runId = ocrRunIdRef.current + 1;
    ocrRunIdRef.current = runId;

    if (ocrProgressTimerRef.current) {
      window.clearInterval(ocrProgressTimerRef.current);
      ocrProgressTimerRef.current = null;
    }
    if (ocrSettleTimerRef.current) {
      window.clearTimeout(ocrSettleTimerRef.current);
      ocrSettleTimerRef.current = null;
    }
    if (ocrPreviewUrlRef.current && String(ocrPreviewUrlRef.current).startsWith('blob:')) {
      URL.revokeObjectURL(ocrPreviewUrlRef.current);
    }

    const objectUrl = URL.createObjectURL(selectedFile);
    setOcrJob((prev) => ({
      ...prev,
      isProcessing: true,
      progress: 6,
      errorMsg: '',
      file: selectedFile,
      previewUrl: objectUrl,
      posterUrl: null,
      posterFileName: '',
      scrimName: '',
      standings: []
    }));

    ocrProgressTimerRef.current = window.setInterval(() => {
      if (ocrRunIdRef.current !== runId) return;
      setOcrJob((prev) => {
        if (!prev.isProcessing || prev.progress >= 92) return prev;
        const step = Math.max(1, Math.round((93 - prev.progress) * 0.12));
        return { ...prev, progress: Math.min(92, prev.progress + step) };
      });
    }, 150);

    const { executePosterOcrExtraction } = await import('./components/ScrimDataHubView');
    const res = await executePosterOcrExtraction({
      selectedFile,
      supabase,
      knownTeams: allManageableTeams,
      uploaderName: profileName || (currentUser?.email ? currentUser.email.split('@')[0] : 'Guest'),
      captchaToken,
      captchaAnswer,
      onStageProgress: (pct) => {
        if (ocrRunIdRef.current !== runId) return;
        setOcrJob((prev) => ({ ...prev, progress: Math.max(prev.progress, pct) }));
      }
    });

    if (ocrRunIdRef.current !== runId) return;

    if (ocrProgressTimerRef.current) {
      window.clearInterval(ocrProgressTimerRef.current);
      ocrProgressTimerRef.current = null;
    }

    setOcrJob((prev) => ({
      ...prev,
      progress: res.ok ? 100 : 0,
      isProcessing: Boolean(res.ok),
      errorMsg: res.ok ? '' : (res.toastMessage || 'Tak dapat ekstrak poster.'),
      scrimName: res.scrimName ?? prev.scrimName,
      scrimDate: res.scrimDate ?? prev.scrimDate,
      posterUrl: res.posterUrl ?? null,
      posterFileName: res.posterFileName ?? '',
      standings: res.standings ?? prev.standings
    }));

    showToast(res.toastMessage);
    if (!res.ok && res.captchaError) {
      setOcrCaptchaRequest({
        file: selectedFile,
        onSuccess,
        errorMsg: res.toastMessage || 'Kod CAPTCHA salah. Sila cuba kod baru.'
      });
      return;
    }
    if (res.ok && activeTabRef.current === 'scrim-data') {
      onSuccess?.();
    }

    if (res.ok) {
      ocrSettleTimerRef.current = window.setTimeout(() => {
        if (ocrRunIdRef.current !== runId) return;
        setOcrJob((prev) => ({ ...prev, isProcessing: false, progress: 0 }));
      }, 650);
    }
  }, [allManageableTeams, profileName, currentUser]);

  const potentialDuplicatePairs = useMemo(
    () => findPotentialDuplicatePairs(allManageableTeams),
    [allManageableTeams]
  );

  const filteredManageableTeams = useMemo(() => {
    const q = teamManagerSearch.toLowerCase().trim();
    if (!q) return allManageableTeams;
    return allManageableTeams.filter(t => 
      t.name.toLowerCase().includes(q) || 
      (t.tag && t.tag.toLowerCase().includes(q))
    );
  }, [allManageableTeams, teamManagerSearch]);

  const handleSaveTeamDetails = async (updatedTeam) => {
    if (!currentUser || !isMasterAdmin) {
      showToast('Akses terhad kepada Master Admin.');
      return;
    }
    const cleanName = sanitizeTextInput(updatedTeam?.name, 60);
    if (!updatedTeam || !cleanName) {
      showToast('Masukkan nama team yang betul.');
      return;
    }

    setIsSavingTeam(true);
    try {
      const cleanTeam = {
        id: updatedTeam.id || ('tm_' + Date.now().toString(36)),
        name: cleanName,
        tag: sanitizeTextInput(updatedTeam.tag || cleanName.slice(0, 4), 10).toUpperCase(),
        logo_url: safeMediaUrl(updatedTeam.logo_url) || null
      };

      // 1. Update React state & localStorage
      setTeams(prevTeams => {
        const map = new Map(prevTeams.map(t => [t.name.trim().toLowerCase(), t]));
        if (updatedTeam._originalName && updatedTeam._originalName.trim().toLowerCase() !== cleanTeam.name.toLowerCase()) {
          map.delete(updatedTeam._originalName.trim().toLowerCase());
        }
        map.set(cleanTeam.name.toLowerCase(), cleanTeam);
        const nextTeams = Array.from(map.values());
        try {
          localStorage.setItem('pubg_hub_custom_teams', JSON.stringify(nextTeams));
        } catch (err) {
          console.warn('LocalStorage save error:', err);
        }
        return nextTeams;
      });

      // 2. Persist to Supabase teams table
      let syncError = null;
      try {
        const { data: existingTeams, error: findErr } = await supabase
          .from('teams')
          .select('id, name')
          .ilike('name', cleanTeam.name);

        if (findErr) throw findErr;

        const existingTeam = existingTeams && existingTeams.length > 0 ? existingTeams[0] : null;

        if (existingTeam) {
          const { error: updErr } = await supabase
            .from('teams')
            .update({
              tag: cleanTeam.tag,
              logo_url: cleanTeam.logo_url
            })
            .eq('id', existingTeam.id);
          if (updErr) throw updErr;
        } else {
          const { error: insErr } = await supabase
            .from('teams')
            .insert({
              id: cleanTeam.id,
              name: cleanTeam.name,
              tag: cleanTeam.tag,
              logo_url: cleanTeam.logo_url
            });
          if (insErr) throw insErr;
        }
      } catch (dbErr) {
        syncError = dbErr;
        console.warn('Supabase teams sync note:', dbErr);
      }

      if (syncError && syncError.message?.includes('logo_url')) {
        showToast(`${cleanTeam.name} save kat device sahaja. Tambah column logo_url di Supabase teams.`);
      } else if (syncError) {
        showToast(`Team dah save (Cloud: ${syncError.message})`);
      } else {
        showToast(`${cleanTeam.name} & logo dah save ke Cloud!`);
      }
      setEditingTeam(null);
    } catch (error) {
      showToast('Tak dapat save: ' + error.message);
    } finally {
      setIsSavingTeam(false);
    }
  };

  const handleMergeTeams = async (sourceNameRaw, targetNameRaw) => {
    if (!currentUser || !isMasterAdmin) {
      showToast('Akses terhad kepada Master Admin.');
      return;
    }
    const sourceName = cleanTeamDisplayName(sanitizeTextInput(sourceNameRaw, 60));
    const targetName = cleanTeamDisplayName(sanitizeTextInput(targetNameRaw, 60));
    if (!sourceName || !targetName) {
      showToast('Pilih team asal dan team sasaran.');
      return;
    }

    const sourceKey = getCanonicalTeamKey(sourceName);
    const sourceSig = getCompactTeamSignature(sourceName);
    const targetKey = getCanonicalTeamKey(targetName);
    const targetSig = getCompactTeamSignature(targetName);
    if (!sourceKey || !targetKey || (sourceKey === targetKey && sourceSig === targetSig && sourceName.toLowerCase() === targetName.toLowerCase())) {
      showToast('Team asal dan sasaran sama je. Pilih dua team berbeza.');
      return;
    }

    const sourceObj = allManageableTeams.find(t => t.name === sourceName) || teams.find(t => getCanonicalTeamKey(t.name) === sourceKey);
    const targetObj = allManageableTeams.find(t => t.name === targetName) || teams.find(t => getCanonicalTeamKey(t.name) === targetKey);
    const finalTargetId = targetObj?.id || ('tm_' + targetName.replace(/[^a-z0-9]+/gi, '_').toLowerCase());
    const finalTargetTag = (targetObj?.tag || targetName.slice(0, 4)).trim().toUpperCase();
    const inheritedLogo = targetObj?.logo_url || sourceObj?.logo_url || null;

    setMergeTeamDraft(prev => prev ? { ...prev, isSubmitting: true } : { sourceName, targetName, isSubmitting: true });

    try {
      // 1. Persist canonical alias rule so future scans/imports auto-resolve
      saveCustomTeamAlias(sourceName, targetName);
      setTeamAliasVersion(v => v + 1);

      // 2. Rewrite matching rows inside scrims (state + localStorage + Supabase)
      const changedScrims = [];
      const nextScrims = scrims.map(scrim => {
        let modified = false;
        const nextMatches = (scrim.matches || []).map(m => {
          const nextResults = (m.results || []).map(r => {
            if (!r || !r.teamName) return r;
            const rKey = getCanonicalTeamKey(r.teamName);
            const rSig = getCompactTeamSignature(r.teamName);
            const matchesSource =
              r.teamName.trim().toLowerCase() === sourceName.toLowerCase() ||
              (sourceKey && rKey === sourceKey) ||
              (sourceSig && rSig === sourceSig);
            if (!matchesSource) return r;

            modified = true;
            return {
              ...r,
              teamId: finalTargetId,
              teamName: targetName,
              tag: finalTargetTag
            };
          });
          return { ...m, results: nextResults };
        });

        if (!modified) return scrim;
        const updatedScrim = { ...scrim, matches: nextMatches };
        changedScrims.push(updatedScrim);
        return updatedScrim;
      });

      if (changedScrims.length > 0) {
        setScrims(nextScrims);
        try {
          const localRaw = localStorage.getItem('pubg_hub_saved_scrims');
          if (localRaw) {
            const parsedLocal = JSON.parse(localRaw);
            if (Array.isArray(parsedLocal)) {
              const changedMap = new Map(changedScrims.map(cs => [cs.id, cs]));
              localStorage.setItem(
                'pubg_hub_saved_scrims',
                JSON.stringify(parsedLocal.map(ls => changedMap.get(ls?.id) || ls))
              );
            }
          }
        } catch {
          // ignore localStorage error
        }

        for (const updated of changedScrims) {
          try {
            await supabase
              .from('scrims')
              .update({ matches: updated.matches })
              .eq('id', updated.id);
          } catch (scErr) {
            console.warn('Scrim merge cloud sync note:', scErr);
          }
        }
      }

      // 3. Merge teams directory & logo
      setTeams(prevTeams => {
        const filtered = prevTeams.filter(t => {
          if (!t || !t.name) return false;
          const tk = getCanonicalTeamKey(t.name);
          return t.name.trim().toLowerCase() !== sourceName.toLowerCase() && tk !== sourceKey;
        });
        const idx = filtered.findIndex(t => getCanonicalTeamKey(t.name) === targetKey || t.name.trim().toLowerCase() === targetName.toLowerCase());
        const mergedEntry = {
          id: finalTargetId,
          name: targetName,
          tag: finalTargetTag,
          logo_url: inheritedLogo
        };
        if (idx >= 0) {
          filtered[idx] = { ...filtered[idx], ...mergedEntry };
        } else {
          filtered.push(mergedEntry);
        }
        try {
          localStorage.setItem('pubg_hub_custom_teams', JSON.stringify(filtered));
        } catch {
          // ignore
        }
        return filtered;
      });

      try {
        if (sourceObj?.id && sourceObj.id !== finalTargetId) {
          await supabase.from('teams').delete().eq('id', sourceObj.id);
        }
      } catch {
        // Ignore if RLS blocks delete; alias mapping + scrim rewrite handles it cleanly
      }

      setMergeTeamDraft(null);
      setEditingTeam(null);
      showToast(`"${sourceName}" dah digabung ke "${targetName}" (${changedScrims.length} scrim dikemas kini).`);
    } catch (err) {
      showToast('Gagal gabung team: ' + (err?.message || 'Ralat'));
      setMergeTeamDraft(prev => prev ? { ...prev, isSubmitting: false } : null);
    }
  };

  const readFileAsDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleUploadLogoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Pilih file gambar sahaja (PNG, JPG, WEBP).');
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setLogoCropSource(dataUrl);
    } catch (err) {
      showToast('Tak dapat baca file gambar: ' + err.message);
    } finally {
      if (logoFileInputRef.current) {
        logoFileInputRef.current.value = '';
      }
    }
  };

  const handleOpenExistingLogoCrop = async () => {
    const src = editingTeam?.logo_url?.trim();
    if (!src) return;
    if (src.startsWith('data:') || src.startsWith('blob:')) {
      setLogoCropSource(src);
      return;
    }

    try {
      const res = await fetch(src, { mode: 'cors' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const dataUrl = await readFileAsDataUrl(blob);
      setLogoCropSource(dataUrl);
    } catch {
      setLogoCropSource(src);
    }
  };

  const handleConfirmLogoCrop = async (croppedFile, previewDataUrl) => {
    setIsUploadingTeamLogo(true);
    try {
      let publicUrl = null;
      try {
        publicUrl = await uploadMediaToSupabase(croppedFile, 'team-logos');
      } catch (storageErr) {
        console.warn('Storage upload error, using local data URL fallback:', storageErr);
      }

      setEditingTeam(prev => (prev ? { ...prev, logo_url: publicUrl || previewDataUrl } : prev));
      setLogoCropSource(null);
      showToast('Logo dah crop & upload!');
    } catch (err) {
      showToast('Tak dapat upload gambar: ' + err.message);
    } finally {
      setIsUploadingTeamLogo(false);
    }
  };

  const currentSelectedTeam = useMemo(() => {
    if (!selectedTeamProfile) return '';
    if (validTeamList.some(t => t.name === selectedTeamProfile)) {
      return selectedTeamProfile;
    }
    const targetKey = getCanonicalTeamKey(selectedTeamProfile);
    const matched = validTeamList.find(t => getCanonicalTeamKey(t.name) === targetKey);
    return matched ? matched.name : '';
  }, [selectedTeamProfile, validTeamList]);

  const activeTeamData = currentSelectedTeam ? (teamsStats[currentSelectedTeam] || null) : null;

  const activeTeamScopedStats = useMemo(() => {
    if (!activeTeamData) return null;
    const { category, eventType, period, season, stage } = teamMatrixFilterState;
    const sssScope = { season, stage };
    const all = activeTeamData.scrimResults || [];
    const filtered = (category === 'ALL' && eventType === 'ALL' && period === 'ALL')
      ? all
      : all.filter(r => matchesStatsFilter(r, category, eventType, sssScope, period));

    const totalPoints = filtered.reduce((acc, c) => acc + (Number(c.points) || 0), 0);
    const totalKills = filtered.reduce((acc, c) => acc + (Number(c.kills) || 0), 0);
    const totalWWCD = filtered.reduce((acc, c) => acc + (Number(c.wwcd) || 0), 0);
    const matchesCount = filtered.reduce((acc, c) => acc + (Number(c.matches) || 1), 0);

    return {
      filteredResults: filtered,
      totalPoints,
      totalKills,
      totalWWCD,
      eventsCount: filtered.length,
      matchesCount
    };
  }, [activeTeamData, teamMatrixFilterState]);

  const organizersList = useMemo(() => {
    const map = {};

    profiles.forEach(prof => {
      if (!prof?.id) return;
      map[prof.id] = {
        id: prof.id,
        name: prof.display_name || 'Host Berdaftar',
        contact: prof.contact || '',
        bio: prof.bio || 'Penganjur berdaftar di Scrim Hub.',
        avatar_url: prof.avatar_url || '',
        scrims: []
      };
    });

    scrims.forEach(s => {
      const hostKey = s.created_by || s.host_name || 'Admin';
      if (!map[hostKey]) {
        const prof = profiles.find(p => p.id === s.created_by);
        map[hostKey] = {
          id: s.created_by,
          name: prof?.display_name || s.host_name || 'Tournament Organizer',
          contact: prof?.contact || s.host_contact || '',
          bio: prof?.bio || 'Official Tournament Host & Scrim Coordinator.',
          avatar_url: prof?.avatar_url || '',
          scrims: []
        };
      }
      map[hostKey].scrims.push(s);
    });

    const query = searchHostQuery.toLowerCase().trim();
    return Object.values(map)
      .filter(h =>
        !query ||
        h.name.toLowerCase().includes(query) ||
        h.contact.toLowerCase().includes(query) ||
        h.bio.toLowerCase().includes(query)
      )
      .sort((a, b) => (b.scrims.length - a.scrims.length) || a.name.localeCompare(b.name));
  }, [scrims, profiles, searchHostQuery]);

  const filteredTeamPerformance = useMemo(() => {
    if (!performanceTeam) return null;
    const allResults = performanceTeam.scrimResults || [];
    
    let results = allResults;
    if (selectedPerformanceHost !== 'ALL') {
      results = results.filter(r => r.hostKey === selectedPerformanceHost || r.hostName === selectedPerformanceHost);
    }
    if (performanceModalCategory !== 'ALL') {
      results = results.filter(r => matchesStatsFilter(r, performanceModalCategory));
    }

    const totalPts = results.reduce((acc, cur) => acc + cur.points, 0);
    const totalKills = results.reduce((acc, cur) => acc + cur.kills, 0);
    const totalWwcd = results.reduce((acc, cur) => acc + (cur.wwcd || 0), 0);
    const matchesCount = results.reduce((acc, cur) => acc + (cur.matches || 1), 0);

    return {
      results,
      totalPts,
      totalKills,
      totalWwcd,
      matchesCount,
      avgPts: results.length ? (totalPts / results.length).toFixed(1) : '0',
      avgKills: results.length ? (totalKills / results.length).toFixed(1) : '0',
      winRate: matchesCount ? ((totalWwcd / matchesCount) * 100).toFixed(0) + '%' : '0%'
    };
  }, [performanceTeam, selectedPerformanceHost, performanceModalCategory]);

  const [showcaseFilter, setShowcaseFilter] = useState('all');
  const [isShowcaseModalOpen, setIsShowcaseModalOpen] = useState(false);
  const [postSourceMode, setPostSourceMode] = useState('upload');
  const [postTitle, setPostTitle] = useState('');
  const [postType, _setPostType] = useState('poster');
  const [postTournament, _setPostTournament] = useState('');
  const [postRankBadge, setPostRankBadge] = useState('Official Tournament');
  const [postCaption, setPostCaption] = useState('');
  const [showcaseFile, setShowcaseFile] = useState(null);
  const [externalSocialUrl, setExternalSocialUrl] = useState('');
  const [socialPlatform, setSocialPlatform] = useState('instagram');
  const [isUploadingShowcase, setIsUploadingShowcase] = useState(false);

  const handleCreateShowcasePost = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      showToast('Log masuk dulu untuk post content.');
      return;
    }
    const cleanTitle = sanitizeTextInput(postTitle, 120);
    if (!cleanTitle) return;
    let safeExtLink = null;
    if (postSourceMode === 'social_link' && externalSocialUrl.trim()) {
      safeExtLink = safeExternalUrl(externalSocialUrl);
      if (!safeExtLink) {
        showToast('URL pautan tidak sah. Mesti bermula dengan http:// atau https://');
        return;
      }
    }

    try {
      setIsUploadingShowcase(true);
      let mediaUrl = 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=80';
      let resolvedMediaType = postType === 'clip' ? 'video' : 'image';

      if (postSourceMode === 'upload' && showcaseFile) {
        mediaUrl = await uploadMediaToSupabase(showcaseFile, 'showcase');
      } else if (postSourceMode === 'social_link') {
        resolvedMediaType = 'social_link';
        if (socialPlatform === 'tiktok') {
          mediaUrl = 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=1200&q=80';
        } else if (socialPlatform === 'instagram') {
          mediaUrl = 'https://images.unsplash.com/photo-1611262588024-d12430b98920?auto=format&fit=crop&w=1200&q=80';
        } else {
          mediaUrl = 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=80';
        }
      }

      const hostProfile = profiles.find(p => p.id === currentUser.id);

      const newPost = {
        id: generateSecureToken('post_'),
        author: sanitizeTextInput(hostProfile?.display_name || currentUser.email.split('@')[0], 60),
        created_by: currentUser.id,
        player_role: 'Tournament Host',
        team_tag: 'PUBGM',
        type: postType === 'clip' ? 'clip' : 'achievement',
        title: cleanTitle,
        tournament: sanitizeTextInput(postTournament, 100) || activePublicScrim?.title || 'SCRIM HUB',
        rank: sanitizeTextInput(postRankBadge, 40) || 'Official Tournament',
        caption: sanitizeTextInput(postCaption, 500) || 'Official competitive content update.',
        media_type: resolvedMediaType,
        media_url: safeMediaUrl(mediaUrl),
        external_url: safeExtLink,
        platform: postSourceMode === 'social_link' ? socialPlatform : null,
        likes: 1,
        date: 'Just now',
        tags: ['#PUBGM', '#Tournament', '#EsportsHub']
      };

      const { error } = await supabase.from('posts').insert([newPost]);

      if (error) {
        showToast('Tak dapat post: ' + error.message);
      } else {
        setPosts([newPost, ...posts]);
        setIsShowcaseModalOpen(false);
        setPostTitle('');
        setShowcaseFile(null);
        setExternalSocialUrl('');
        setPostCaption('');
        showToast('Content dah post!');
      }
    } catch (err) {
      showToast('Upload error: ' + err.message);
    } finally {
      setIsUploadingShowcase(false);
    }
  };

  const handleDeletePost = async (postId, postOwnerId) => {
    if (!currentUser) return;
    if (postOwnerId && postOwnerId !== currentUser.id && postOwnerId !== currentUser.email) {
      showToast('Awak boleh padam post sendiri sahaja.');
      return;
    }

    if (!window.confirm('Confirm nak padam post ni?')) return;

    const { error } = await supabase.from('posts').delete().eq('id', postId);

    if (error) {
      showToast('Tak dapat padam: ' + error.message);
    } else {
      setPosts(posts.filter(p => p.id !== postId));
      showToast('Post dah padam.');
    }
  };

  const mainStageRef = useRef(null);
  const lastExpandedHomeCardRef = useRef(null);
  const lastExpandedTeamCardRef = useRef(null);
  const [homeMorphState, setHomeMorphState] = useState(null);
  const [teamMorphState, setTeamMorphState] = useState(null);
  const [isCardMorphSettled, setIsCardMorphSettled] = useState(false);
  const morphFgWindowRef = useRef(null);
  const morphFgContentRef = useRef(null);
  const morphTintRef = useRef(null);
  const morphBgRef = useRef(null);
  const morphTimerRef = useRef(null);
  const morphRevealTimerRef = useRef(null);

  const cancelElementAnimations = useCallback((el) => {
    if (!el || typeof el.getAnimations !== 'function') return;
    el.getAnimations().forEach((anim) => {
      try {
        anim.cancel();
      } catch {}
    });
  }, []);

  const clearMorphTimers = useCallback(() => {
    if (morphTimerRef.current) {
      window.clearTimeout(morphTimerRef.current);
      morphTimerRef.current = null;
    }
    if (morphRevealTimerRef.current) {
      window.clearTimeout(morphRevealTimerRef.current);
      morphRevealTimerRef.current = null;
    }
    cancelElementAnimations(morphFgWindowRef.current);
    cancelElementAnimations(morphFgContentRef.current);
    cancelElementAnimations(morphTintRef.current);
    cancelElementAnimations(morphBgRef.current);
    if (typeof document !== 'undefined') {
      document.querySelectorAll('[data-vt-card], [data-vt-team-slot]').forEach((el) => {
        el.style.opacity = '';
        el.style.transition = '';
      });
    }
  }, [cancelElementAnimations]);

  useEffect(() => {
    return () => clearMorphTimers();
  }, [clearMorphTimers]);

  const measureElementMorphRect = useCallback((el) => {
    if (!el || typeof window === 'undefined') return null;
    const r = el.getBoundingClientRect();
    const stageEl = mainStageRef.current;
    const stageR = stageEl ? stageEl.getBoundingClientRect() : null;
    const mainEl = stageEl?.closest('main');
    const vpLeft = mainEl ? parseFloat(window.getComputedStyle(mainEl).paddingLeft) || 0 : 0;
    const clientW = document.documentElement.clientWidth || window.innerWidth || 390;
    const vpW = Math.max(clientW - vpLeft, 240);
    const vpH = window.innerHeight || 844;
    const cs = window.getComputedStyle(el);
    const borderRadius = parseFloat(cs.borderTopLeftRadius) || 12;
    const bg =
      cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent'
        ? cs.backgroundColor
        : (umTheme === 'light' ? '#ffffff' : '#18181D');
    return {
      left: r.left,
      top: r.top,
      width: Math.max(r.width, 44),
      height: Math.max(r.height, 44),
      vpLeft,
      vpW,
      vpH,
      stageLeft: stageR ? stageR.left : vpLeft,
      stageTop: stageR ? stageR.top : 0,
      stageWidth: stageR ? stageR.width : vpW,
      borderRadius,
      bg
    };
  }, [umTheme]);

  const buildSpringMorphKeyframes = useCallback((rect, vpLeft, vpW, vpH, direction = 'open', steps = 20) => {
    const safeRect = rect || {
      left: vpLeft + vpW * 0.1,
      top: vpH * 0.2,
      width: vpW * 0.8,
      height: 180,
      borderRadius: 12
    };
    const x0 = safeRect.left - vpLeft;
    const y0 = safeRect.top;
    const w0 = Math.max(safeRect.width, 44);
    const h0 = Math.max(safeRect.height, 44);
    const r0 = safeRect.borderRadius || 12;

    const easeSpring = (u) => {
      if (u <= 0) return 0;
      if (u >= 1) return 1;
      return 1 - Math.pow(1 - u, direction === 'open' ? 3.15 : 2.75);
    };

    const frames = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const e = easeSpring(u);
      const p = direction === 'open' ? e : 1 - e;

      const x = x0 * (1 - p);
      const y = y0 * (1 - p);
      const w = w0 + (vpW - w0) * p;
      const h = h0 + (vpH - h0) * p;
      const rad = r0 * (1 - p);

      const s = Math.min(1, Math.max(w / vpW, h / vpH, 0.08));
      const clipW = Math.min(vpW, w / s);
      const clipH = Math.min(vpH, h / s);
      const clipX = Math.max(0, (vpW - clipW) / 2);
      const clipBottom = Math.max(0, vpH - clipH);
      const tx = x - clipX * s;
      const ty = y;
      const clipR = Math.min(260, rad / s);

      const frame = {
        transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s.toFixed(5)})`,
        clipPath: `inset(0px ${clipX.toFixed(2)}px ${clipBottom.toFixed(2)}px ${clipX.toFixed(2)}px round ${clipR.toFixed(2)}px)`,
        offset: u
      };

      if (direction === 'close') {
        frame.opacity = i === steps ? 0 : u >= 0.78 ? Math.max(0, 1 - (u - 0.78) / 0.22) : 1;
      }

      frames.push(frame);
    }

    return frames;
  }, []);

  useLayoutEffect(() => {
    const activeMorph = teamMorphState || homeMorphState;
    if (!activeMorph || typeof window === 'undefined') return undefined;

    const isTeamMorph = Boolean(teamMorphState);
    const fgEl = morphFgWindowRef.current;
    const fgContentEl = morphFgContentRef.current;
    const tintEl = morphTintRef.current;
    const bgEl = morphBgRef.current;

    const mainEl = mainStageRef.current?.closest('main');
    const vpLeft = mainEl ? parseFloat(window.getComputedStyle(mainEl).paddingLeft) || 0 : activeMorph.rect?.vpLeft || 0;
    const clientW = document.documentElement.clientWidth || window.innerWidth || 390;
    const vpW = Math.max(clientW - vpLeft, 240);
    const vpH = window.innerHeight || 844;

    cancelElementAnimations(fgEl);
    cancelElementAnimations(fgContentEl);
    cancelElementAnimations(tintEl);
    cancelElementAnimations(bgEl);

    const findCardEl = () => {
      if (isTeamMorph) {
        const slotEl = Array.from(document.querySelectorAll('[data-vt-team-slot]'))
          .find((el) => el.dataset.vtTeamSlot === activeMorph.slotKey);
        if (slotEl) return slotEl;
        return Array.from(document.querySelectorAll('[data-vt-team]'))
          .find((el) => el.dataset.vtTeam === activeMorph.teamName) || null;
      }
      return Array.from(document.querySelectorAll('[data-vt-card]'))
        .find((el) => el.dataset.vtCard === activeMorph.cardId) || null;
    };

    const bgSpringEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    let activeCardEl = null;
    let rafId = 0;
    let cancelled = false;

    if (activeMorph.phase === 'open') {
      const duration = 420;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

      activeCardEl = findCardEl();
      if (activeCardEl) {
        activeCardEl.style.transition = 'none';
        activeCardEl.style.opacity = '0';
      }

      const frames = buildSpringMorphKeyframes(activeMorph.rect, vpLeft, vpW, vpH, 'open', 20);
      if (fgEl && frames[0]) {
        fgEl.style.transform = frames[0].transform;
        fgEl.style.clipPath = frames[0].clipPath;
        fgEl.style.opacity = '1';
      }
      if (tintEl) {
        tintEl.style.opacity = '1';
      }
      if (bgEl) {
        bgEl.style.transform = 'scale(1)';
        bgEl.style.opacity = '1';
      }

      const finishOpen = () => {
        if (cancelled) return;
        if (morphTimerRef.current) {
          window.clearTimeout(morphTimerRef.current);
          morphTimerRef.current = null;
        }
        if (activeCardEl) {
          activeCardEl.style.opacity = '';
          activeCardEl.style.transition = '';
        }
        if (isTeamMorph) {
          setTeamMorphState(null);
        } else {
          setHomeMorphState(null);
        }
      };

      // Defer WAAPI clock start to next frame so heavy DOM mount does not swallow initial progress
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const fgAnim = fgEl?.animate(frames, {
          duration,
          easing: 'linear',
          fill: 'forwards'
        });

        tintEl?.animate(
          [
            { opacity: 1, offset: 0 },
            { opacity: 0.72, offset: 0.14 },
            { opacity: 0, offset: 0.36 },
            { opacity: 0, offset: 1 }
          ],
          { duration, easing: 'ease-out', fill: 'forwards' }
        );

        bgEl?.animate(
          [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(0.95)', opacity: 0.32 }
          ],
          { duration, easing: bgSpringEasing, fill: 'forwards' }
        );

        if (fgEl) {
          fgEl.style.transform = '';
          fgEl.style.clipPath = '';
          fgEl.style.opacity = '';
        }
        if (tintEl) tintEl.style.opacity = '';
        if (bgEl) {
          bgEl.style.transform = '';
          bgEl.style.opacity = '';
        }

        if (fgAnim?.finished) {
          fgAnim.finished.then(finishOpen).catch(() => {});
        }
        morphTimerRef.current = window.setTimeout(finishOpen, duration + 32);
      });
    } else {
      const duration = 380;
      const bgScrollY = activeMorph.bgScrollY || 0;
      window.scrollTo({ top: bgScrollY, left: 0, behavior: 'instant' });

      activeCardEl = findCardEl();
      const liveRect = (activeCardEl ? measureElementMorphRect(activeCardEl) : null) || activeMorph.rect;
      if (activeCardEl) {
        activeCardEl.style.transition = 'none';
        activeCardEl.style.opacity = '0';
      }

      const frames = buildSpringMorphKeyframes(liveRect, vpLeft, vpW, vpH, 'close', 20);
      if (fgEl && frames[0]) {
        fgEl.style.transform = frames[0].transform;
        fgEl.style.clipPath = frames[0].clipPath;
        fgEl.style.opacity = '1';
      }
      if (tintEl) {
        tintEl.style.opacity = '0';
      }
      if (bgEl) {
        bgEl.style.transform = 'scale(0.95)';
        bgEl.style.opacity = '0.32';
      }

      const finishClose = () => {
        if (cancelled) return;
        if (morphTimerRef.current) {
          window.clearTimeout(morphTimerRef.current);
          morphTimerRef.current = null;
        }
        if (activeCardEl) {
          activeCardEl.style.transition = '';
          activeCardEl.style.opacity = '';
        }
        if (isTeamMorph) {
          setSelectedTeamProfile('');
          setTeamMorphState(null);
        } else {
          setHomeMorphState(null);
        }
      };

      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const fgAnim = fgEl?.animate(frames, {
          duration,
          easing: 'linear',
          fill: 'forwards'
        });

        tintEl?.animate(
          [
            { opacity: 0, offset: 0 },
            { opacity: 0, offset: 0.14 },
            { opacity: 1, offset: 0.6 },
            { opacity: 1, offset: 1 }
          ],
          { duration, easing: 'ease-out', fill: 'forwards' }
        );

        bgEl?.animate(
          [
            { transform: 'scale(0.95)', opacity: 0.32 },
            { transform: 'scale(1)', opacity: 1 }
          ],
          { duration, easing: bgSpringEasing, fill: 'forwards' }
        );

        if (fgEl) {
          fgEl.style.transform = '';
          fgEl.style.clipPath = '';
          fgEl.style.opacity = '';
        }
        if (tintEl) tintEl.style.opacity = '';
        if (bgEl) {
          bgEl.style.transform = '';
          bgEl.style.opacity = '';
        }

        // Reveal the real card beneath while fgEl is still 100% opaque solid card-color (0 flash)
        morphRevealTimerRef.current = window.setTimeout(() => {
          if (cancelled) return;
          if (activeCardEl) {
            activeCardEl.style.opacity = '1';
          }
        }, Math.round(duration * 0.72));

        if (fgAnim?.finished) {
          fgAnim.finished.then(finishClose).catch(() => {});
        }
        morphTimerRef.current = window.setTimeout(finishClose, duration + 32);
      });
    }

    return () => {
      cancelled = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      cancelElementAnimations(fgEl);
      cancelElementAnimations(fgContentEl);
      cancelElementAnimations(tintEl);
      cancelElementAnimations(bgEl);
      if (fgEl) {
        fgEl.style.transform = '';
        fgEl.style.clipPath = '';
        fgEl.style.opacity = '';
      }
      if (tintEl) tintEl.style.opacity = '';
      if (bgEl) {
        bgEl.style.transform = '';
        bgEl.style.opacity = '';
      }
      if (activeCardEl) {
        activeCardEl.style.opacity = '';
        activeCardEl.style.transition = '';
      }
    };
  }, [homeMorphState, teamMorphState, buildSpringMorphKeyframes, measureElementMorphRect, cancelElementAnimations]);

  const runBlurSwap = useCallback((_shouldBlurOut, applyUpdate) => {
    if (tabTransitionTimerRef.current) {
      window.clearTimeout(tabTransitionTimerRef.current);
      tabTransitionTimerRef.current = null;
    }
    setTabBlurStage('idle');
    applyUpdate();
  }, []);

  const openTeamProfile = useCallback((teamName, sourceEl = null, slotKey = null) => {
    if (!teamName) return;
    clearMorphTimers();
    const savedScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    const resolvedSlotKey = slotKey || `main_${teamName}`;
    const cardEl =
      sourceEl ||
      Array.from(document.querySelectorAll('[data-vt-team-slot]')).find((el) => el.dataset.vtTeamSlot === resolvedSlotKey) ||
      Array.from(document.querySelectorAll('[data-vt-team]')).find((el) => el.dataset.vtTeam === teamName) ||
      null;
    const rect = measureElementMorphRect(cardEl);

    lastExpandedTeamCardRef.current = {
      teamName,
      slotKey: resolvedSlotKey,
      scrollY: savedScrollY,
      rect
    };

    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setIsCardMorphSettled(true);
    setNavDirection('forward');
    setSelectedTeamProfile(teamName);
    try {
      if (typeof window !== 'undefined' && window.history?.pushState) {
        const key = getCanonicalTeamKey(teamName) || teamName;
        const slug = String(key).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
        if (slug) {
          const target = `/team/${encodeURIComponent(slug)}`;
          if (window.location.pathname !== target) {
            window.history.pushState({ tab: 'teams', teamSlug: slug }, '', target);
          }
        }
      }
    } catch {}

    if (rect && !reducedMotion) {
      setTeamMorphState({
        phase: 'open',
        teamName,
        slotKey: resolvedSlotKey,
        rect,
        bgScrollY: savedScrollY,
        fgScrollY: 0
      });
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [clearMorphTimers, measureElementMorphRect]);

  const closeTeamProfile = useCallback(() => {
    clearMorphTimers();
    const saved = lastExpandedTeamCardRef.current;
    lastExpandedTeamCardRef.current = null;
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setIsCardMorphSettled(true);
    setNavDirection('backward');

    if (saved && !reducedMotion) {
      const currentFgScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
      setTeamMorphState({
        phase: 'close',
        teamName: saved.teamName,
        slotKey: saved.slotKey,
        rect: saved.rect,
        bgScrollY: saved.scrollY ?? 0,
        fgScrollY: currentFgScrollY
      });
    } else {
      setSelectedTeamProfile('');
      window.scrollTo({ top: saved?.scrollY ?? 0, left: 0, behavior: 'instant' });
    }
    try {
      if (typeof window !== 'undefined' && window.history?.pushState && window.location.pathname.startsWith('/team/')) {
        window.history.pushState({ tab: 'teams' }, '', '/teams');
      }
    } catch {}
  }, [clearMorphTimers]);

  const navigateToTab = useCallback((tab, options = {}) => {
    const { sourceCardId = null, sourceEl = null } = options;
    const normalizedNext = tab === 'home' ? 'playground' : tab;
    const normalizedCurrent = activeTabRef.current === 'home' ? 'playground' : activeTabRef.current;
    setIsQuickCreateModalOpen(false);
    setIsSessionPickerOpen(false);
    setIsOrgPopoverOpen(false);
    setIsScorerActionsMenuOpen(false);
    setIsNavMenuOpen(false);
    setActiveHeaderInfo(null);
    clearMorphTimers();
    setTeamMorphState(null);

    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyTabNavigation = () => {
      setSelectedTeamProfile('');
      setNavDirection('forward');
      if (normalizedNext === 'register' || normalizedNext === 'status' || normalizedNext === 'portal-tournament') {
        setPortalSection(normalizedNext === 'status' ? 'status' : 'register');
      }
      if (typeof window !== 'undefined' && window.history?.pushState) {
        const currentPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
        const currentHash = window.location.hash.replace('#', '').toLowerCase();
        if (normalizedNext === 'register' && currentPath !== '/register') {
          window.history.pushState({ tab: 'register' }, '', '/register');
        } else if (normalizedNext === 'status' && currentPath !== '/status') {
          window.history.pushState({ tab: 'status' }, '', '/status');
        } else if (normalizedNext === 'portal-tournament' && currentPath !== '/portal-tournament') {
          window.history.pushState({ tab: 'portal-tournament' }, '', '/portal-tournament');
        } else if (normalizedNext === 'overlay-studio' && currentPath !== '/overlay-studio') {
          window.history.pushState({ tab: 'overlay-studio' }, '', '/overlay-studio');
        } else if (normalizedNext === 'overlay-standings' && currentPath !== '/overlay-standings') {
          window.history.pushState({ tab: 'overlay-standings' }, '', '/overlay-standings');
        } else if (normalizedNext === 'overlay-caster' && currentPath !== '/overlay-caster') {
          window.history.pushState({ tab: 'overlay-caster' }, '', '/overlay-caster');
        } else if (normalizedNext === 'calibrator' && currentPath !== '/calibrator') {
          window.history.pushState({ tab: 'calibrator' }, '', '/calibrator');
        } else if (normalizedNext === 'adb-calibrator' && currentPath !== '/adb-calibrator') {
          window.history.pushState({ tab: 'adb-calibrator' }, '', '/adb-calibrator');
        } else if (normalizedNext === 'overlay' && currentPath !== '/overlay') {
          window.history.pushState({ tab: 'overlay' }, '', '/overlay');
        } else if (normalizedNext === 'deck' && currentPath !== '/deck') {
          window.history.pushState({ tab: 'deck' }, '', '/deck');
        } else if (normalizedNext === 'vision-manager' && currentPath !== '/vision-manager') {
          window.history.pushState({ tab: 'vision-manager' }, '', '/vision-manager');
        } else if (normalizedNext === 'self-test' && currentPath !== '/self-test') {
          window.history.pushState({ tab: 'self-test' }, '', '/self-test');
        } else if (normalizedNext === 'dataset-labeler' && currentPath !== '/dataset-labeler') {
          window.history.pushState({ tab: 'dataset-labeler' }, '', '/dataset-labeler');
        } else if (normalizedNext === 'engine' && currentPath !== '/engine') {
          window.history.pushState({ tab: 'engine' }, '', '/engine');
        } else if (normalizedNext === 'station' && currentPath !== '/station') {
          window.history.pushState({ tab: 'station' }, '', '/station');
        } else if (normalizedNext === 'teams' && currentPath !== '/teams' && !currentPath.startsWith('/team/')) {
          window.history.pushState({ tab: 'teams' }, '', '/teams');
        } else if (normalizedNext === 'history' && currentPath !== '/history' && !currentPath.startsWith('/scrim/')) {
          window.history.pushState({ tab: 'history' }, '', '/history');
        } else if (normalizedNext === 'scorer' && currentPath !== '/scorer') {
          window.history.pushState({ tab: 'scorer' }, '', '/scorer');
        } else if (normalizedNext === 'admin' && currentPath !== '/admin') {
          window.history.pushState({ tab: 'admin' }, '', '/admin');
        } else if (normalizedNext === 'scrim-data' && currentPath !== '/scrim-data') {
          window.history.pushState({ tab: 'scrim-data' }, '', '/scrim-data');
        } else if (normalizedNext === 'hosts' && currentPath !== '/hosts') {
          window.history.pushState({ tab: 'hosts' }, '', '/hosts');
        } else if (normalizedNext === 'showcase' && currentPath !== '/showcase') {
          window.history.pushState({ tab: 'showcase' }, '', '/showcase');
        } else if (normalizedNext === 'about' && currentPath !== '/about') {
          window.history.pushState({ tab: 'about' }, '', '/about');
        } else if (normalizedNext === 'privacy' && currentPath !== '/privacy') {
          window.history.pushState({ tab: 'privacy' }, '', '/privacy');
        } else if (normalizedNext === 'terms' && currentPath !== '/terms') {
          window.history.pushState({ tab: 'terms' }, '', '/terms');
        } else if (normalizedNext === 'profile' && currentPath !== '/profile') {
          window.history.pushState({ tab: 'profile' }, '', '/profile');
        } else if (
          !['register', 'status', 'portal-tournament', 'overlay', 'deck', 'vision-manager', 'self-test', 'overlay-studio', 'overlay-standings', 'overlay-caster', 'calibrator', 'adb-calibrator', 'dataset-labeler', 'engine', 'station', 'teams', 'history', 'scorer', 'admin', 'scrim-data', 'hosts', 'showcase', 'about', 'privacy', 'terms', 'profile'].includes(normalizedNext) &&
          (['/register', '/status', '/portal-tournament', '/overlay', '/deck', '/vision-manager', '/self-test', '/overlay-studio', '/overlay-standings', '/overlay-caster', '/calibrator', '/adb-calibrator', '/dataset-labeler', '/engine', '/station', '/overlay-station', '/teams', '/history', '/scorer', '/admin', '/scrim-data', '/hosts', '/showcase', '/about', '/privacy', '/terms', '/profile'].includes(currentPath) || currentPath.startsWith('/team/') || currentPath.startsWith('/scrim/') || ['standings', 'leaderboard', 'history', 'teams', 'database', 'hosts', 'showcase', 'about', 'privacy', 'terms', 'admin', 'scrim-data', 'scorer', 'profile', 'station', 'register', 'status', 'portal-tournament', 'overlay', 'deck', 'vision-manager', 'self-test', 'overlay-studio', 'overlay-standings', 'overlay-caster', 'calibrator', 'adb-calibrator', 'dataset-labeler', 'engine'].includes(currentHash))
        ) {
          window.history.pushState({ tab: normalizedNext }, '', '/');
        }
      }
      setActiveTab((prevTab) => {
        const normalizedPrev = prevTab === 'home' ? 'playground' : prevTab;
        if (normalizedNext === 'playground') {
          setTabHistory([]);
        } else if (normalizedNext !== normalizedPrev) {
          setTabHistory((prevStack) => [...prevStack, normalizedPrev]);
        }
        return normalizedNext;
      });
    };

    if (sourceCardId && sourceEl) {
      skipTabScrollUntilRef.current = Date.now() + 250;
      const savedScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
      const rect = measureElementMorphRect(sourceEl);
      lastExpandedHomeCardRef.current = {
        cardId: sourceCardId,
        targetTab: normalizedNext,
        scrollY: savedScrollY,
        rect
      };
      lastExpandedTeamCardRef.current = null;
      setIsCardMorphSettled(true);
      applyTabNavigation();

      if (rect && !reducedMotion) {
        setHomeMorphState({
          phase: 'open',
          cardId: sourceCardId,
          targetTab: normalizedNext,
          rect,
          bgScrollY: savedScrollY,
          fgScrollY: 0
        });
      } else {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
      return;
    }

    const activeHomeOrigin = lastExpandedHomeCardRef.current;
    if (
      normalizedNext === 'playground' &&
      activeHomeOrigin &&
      activeHomeOrigin.targetTab === normalizedCurrent
    ) {
      skipTabScrollUntilRef.current = Date.now() + 600;
      const currentFgScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
      lastExpandedHomeCardRef.current = null;
      lastExpandedTeamCardRef.current = null;
      setIsCardMorphSettled(true);
      setSelectedTeamProfile('');
      setNavDirection('backward');
      setTabHistory([]);
      setActiveTab('playground');

      if (!reducedMotion) {
        setHomeMorphState({
          phase: 'close',
          cardId: activeHomeOrigin.cardId,
          targetTab: activeHomeOrigin.targetTab,
          rect: activeHomeOrigin.rect,
          bgScrollY: activeHomeOrigin.scrollY ?? 0,
          fgScrollY: currentFgScrollY
        });
      } else {
        window.scrollTo({ top: activeHomeOrigin.scrollY ?? 0, left: 0, behavior: 'instant' });
      }
      return;
    }

    setIsCardMorphSettled(false);
    setHomeMorphState(null);
    lastExpandedHomeCardRef.current = null;
    lastExpandedTeamCardRef.current = null;
    applyTabNavigation();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [clearMorphTimers, measureElementMorphRect]);

  const handleNavigateBackTab = useCallback(() => {
    setActiveHeaderInfo(null);
    setIsNavMenuOpen(false);
    const normalizedCurrent = activeTab === 'home' ? 'playground' : activeTab;
    const previousTab = tabHistory.length > 0 ? (tabHistory[tabHistory.length - 1] || 'playground') : 'playground';
    const activeHomeOrigin = lastExpandedHomeCardRef.current;

    if (
      previousTab === 'playground' &&
      activeHomeOrigin &&
      activeHomeOrigin.targetTab === normalizedCurrent
    ) {
      navigateToTab('playground');
      return true;
    }

    clearMorphTimers();
    setHomeMorphState(null);
    setTeamMorphState(null);
    setIsCardMorphSettled(false);

    if (tabHistory.length > 0) {
      setSelectedTeamProfile('');
      setNavDirection('backward');
      setTabHistory((prev) => prev.slice(0, -1));
      setActiveTab(previousTab);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      return true;
    }

    if (activeTab !== 'playground' && activeTab !== 'home') {
      setSelectedTeamProfile('');
      setNavDirection('backward');
      setActiveTab('playground');
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      return true;
    }

    return false;
  }, [tabHistory, activeTab, navigateToTab, clearMorphTimers]);

  const handleStartScoringSession = () => {
    navigateToTab('scorer');
  };

  const renderSignUpLegalNotice = () => {
    if (!isRegisterMode || isForgotPasswordMode) return null;
    const openLegalTab = (e, tab) => {
      e.preventDefault();
      setIsAuthModalOpen(false);
      setPendingCloudSync(false);
      navigateToTab(tab);
    };
    return (
      <p className="text-[11px] text-zinc-400 text-center leading-relaxed px-2">
        By joining, you agree to our{' '}
        <a
          href="#terms"
          onClick={(e) => openLegalTab(e, 'terms')}
          className="text-zinc-200 hover:text-[#D7FF00] underline underline-offset-2 font-medium transition-colors"
        >
          Terms of Service
        </a>{' '}
        and{' '}
        <a
          href="#privacy"
          onClick={(e) => openLegalTab(e, 'privacy')}
          className="text-zinc-200 hover:text-[#D7FF00] underline underline-offset-2 font-medium transition-colors"
        >
          Privacy Policy
        </a>
      </p>
    );
  };

  const renderAuthPortalBody = ({ idPrefix, headingId, subtitleDefault, footerSlot = null }) => {
    const titleText = isForgotPasswordMode
      ? 'Reset Password'
      : isRegisterMode
        ? 'Create Host Account'
        : 'Host Account Portal';
    const subtitleText = isForgotPasswordMode
      ? 'Masukkan email Gmail anda untuk terima link reset password.'
      : isRegisterMode
        ? 'Perlawanan pertama anda cuma selangkah selepas mendaftar.'
        : subtitleDefault;

    return (
      <>
        <div className="space-y-1.5 text-center">
          <h2 id={headingId} className="text-xl font-black tracking-tight text-white text-balance">
            {titleText}
          </h2>
          <p className="text-xs text-zinc-400 text-pretty">
            {subtitleText}
          </p>
        </div>

        {!isForgotPasswordMode && (
          <>
            <GoogleIdentityButton
              isRegisterMode={isRegisterMode}
              isBusy={isGoogleAuthLoading}
              disabled={authLoading}
              onCredential={handleGoogleIdTokenLogin}
              onFallbackClick={handleGoogleAuth}
            />

            <div className="relative flex items-center justify-center py-0.5">
              <div className="w-full border-t border-white/10" />
              <span className="px-3 text-[10px] font-mono uppercase tracking-wider text-zinc-500 bg-transparent shrink-0">
                atau guna email
              </span>
              <div className="w-full border-t border-white/10" />
            </div>
          </>
        )}

        <form onSubmit={handleAuthSubmit} aria-labelledby={headingId} className="space-y-4">
          <div>
            <label htmlFor={`${idPrefix}-email`} className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Email / Gmail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id={`${idPrefix}-email`}
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint={isForgotPasswordMode ? 'done' : 'next'}
                placeholder="nama@gmail.com"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full min-h-[48px] bg-zinc-900/90 border border-white/15 rounded-xl pl-10 pr-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00] transition"
              />
            </div>
          </div>

          {!isForgotPasswordMode && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor={`${idPrefix}-password`} className="block text-xs font-semibold text-zinc-300">
                  Password
                </label>
                {!isRegisterMode && (
                  <button
                    type="button"
                    onClick={() => setIsForgotPasswordMode(true)}
                    className="text-[11px] font-semibold text-zinc-400 hover:text-[#D7FF00] transition cursor-pointer py-0.5 px-1 rounded focus-visible:outline-2 focus-visible:outline-[#D7FF00]"
                  >
                    Lupa password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id={`${idPrefix}-password`}
                  name="password"
                  type={showAuthPassword ? 'text' : 'password'}
                  required
                  minLength={isRegisterMode ? 8 : undefined}
                  autoComplete={isRegisterMode ? 'new-password' : 'current-password'}
                  enterKeyHint="done"
                  placeholder="••••••••"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full min-h-[48px] bg-zinc-900/90 border border-white/15 rounded-xl pl-10 pr-12 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowAuthPassword(prev => !prev)}
                  aria-pressed={showAuthPassword}
                  aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white focus-visible:outline-2 focus-visible:outline-[#D7FF00] transition cursor-pointer"
                >
                  {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="w-full min-h-[48px] py-3 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl transition text-sm flex items-center justify-center gap-2 active:scale-[0.99] cursor-pointer disabled:opacity-60"
          >
            {authLoading ? (
              <>
                <progress className="loading-spinner loading-spinner-dark w-4 h-4" aria-hidden="true" />
                <span>Processing...</span>
              </>
            ) : (
              <span>
                {isForgotPasswordMode
                  ? 'Hantar Link Reset Password'
                  : isRegisterMode
                    ? 'Create Account'
                    : 'Sign In'}
              </span>
            )}
          </button>

          {renderSignUpLegalNotice()}

          <div className="text-center pt-0.5 space-y-1">
            {isForgotPasswordMode ? (
              <button
                type="button"
                onClick={() => setIsForgotPasswordMode(false)}
                className="text-xs text-[#D7FF00] hover:underline font-semibold cursor-pointer py-1"
              >
                Kembali ke Log Masuk
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsForgotPasswordMode(false);
                  setIsRegisterMode(!isRegisterMode);
                }}
                className="text-xs text-[#D7FF00] hover:underline font-semibold cursor-pointer py-1"
              >
                {isRegisterMode ? 'Dah ada akaun? Log Masuk' : 'Belum ada akaun? Daftar sini'}
              </button>
            )}
          </div>

          {footerSlot}
        </form>
      </>
    );
  };

  const handleOpenGuide = (slideIdx = 0) => {
    setCurrentGuideSlide(slideIdx);
    setIsGuideModalOpen(true);
    setIsNavMenuOpen(false);
  };

  const handleCloseGuide = useCallback(() => {
    setIsGuideModalOpen(false);
    try {
      if (window.location.hash === '#guide' || window.location.hash === '#panduan' || window.location.hash === '#tutorial') {
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const titleMap = {
      playground: 'SCRIMHUB (SCRIM HUB) — Ranking Team, Team Matrix & Rekod Scrim PUBG Mobile',
      home: 'SCRIMHUB (SCRIM HUB) — Ranking Team, Team Matrix & Rekod Scrim PUBG Mobile',
      teams: selectedTeamProfile
        ? `${selectedTeamProfile} — Profil & Ranking Team | SCRIMHUB`
        : 'Team Matrix & Ranking Team — SCRIMHUB (SCRIM HUB)',
      history: 'Rekod Scrim & Live Leaderboard — SCRIMHUB (SCRIM HUB)',
      leaderboard: 'Rekod Scrim & Live Leaderboard — SCRIMHUB (SCRIM HUB)',
      admin: 'Live Standings Scorer — SCRIMHUB (SCRIM HUB)',
      scorer: 'Live Standings Scorer — SCRIMHUB (SCRIM HUB)',
      'scrim-data': 'Scrim Data Hub & Analytics — SCRIMHUB (SCRIM HUB)',
      hosts: 'Senarai Host & Scrim Organizers — SCRIMHUB',
      showcase: 'Showcase Poster & Kad Story — SCRIMHUB',
      about: 'Tentang SCRIMHUB — Platform Esports PUBG Mobile by ry.khor',
      privacy: 'Dasar Privasi — SCRIMHUB',
      terms: 'Terma Penggunaan — SCRIMHUB',
      profile: 'Profil Pengguna — SCRIMHUB',
      register: 'Portal Tournament — Daftar Sesi | SCRIMHUB',
      status: 'Portal Tournament — Semak Status | SCRIMHUB',
      'portal-tournament': 'Portal Tournament — SCRIMHUB',
      'overlay-studio': 'Overlay Motion Studio — SCRIMHUB',
      station: 'Overlay Station — Enjin Siaran & AI Live Capture PUBG Mobile | SCRIMHUB',
      'overlay-standings': 'Standings Live Admin — SCRIMHUB',
      'overlay-caster': 'Caster Live Monitor — SCRIMHUB',
      calibrator: 'Visual ROI Calibrator — SCRIMHUB',
      'adb-calibrator': 'ADB Scroll Calibrator — SCRIMHUB',
      overlay: 'OBS Broadcast Overlay — SCRIMHUB',
      deck: 'Producer Deck — SCRIMHUB',
      'vision-manager': 'AI Vision & Model Manager — SCRIMHUB',
      'self-test': 'Engine Self-Test — SCRIMHUB',
      'dataset-labeler': 'AI Dataset Labeler — SCRIMHUB',
      engine: 'ONNX Engine & Roster — SCRIMHUB'
    };
    document.title = titleMap[activeTab] || 'SCRIMHUB (SCRIM HUB) — by ry.khor';
  }, [activeTab, selectedTeamProfile]);

  // Deep-link hydration for /team/:slug and /scrim/:id once Supabase data finishes loading
  useEffect(() => {
    const slug = pendingTeamSlugRef.current;
    if (!slug || !validTeamList.length) return;
    const toSlug = (raw) => {
      const key = getCanonicalTeamKey(raw) || String(raw || '');
      return key.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    };
    const match =
      validTeamList.find((t) => toSlug(t.name) === slug) ||
      validTeamList.find((t) => toSlug(t.name).replace(/-/g, '') === slug.replace(/-/g, ''));
    if (match) {
      pendingTeamSlugRef.current = '';
      setActiveTab('teams');
      setSelectedTeamProfile(match.name);
    }
  }, [validTeamList]);

  useEffect(() => {
    const sid = pendingScrimIdRef.current;
    if (!sid || !scrims.length) return;
    if (scrims.some((s) => s.id === sid)) {
      pendingScrimIdRef.current = '';
      setActiveTab('history');
      setSelectedScrimId(sid);
    }
  }, [scrims]);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (path === '/register') {
        setPortalSection('register');
        setActiveTab('register');
      } else if (path === '/status') {
        setPortalSection('status');
        setActiveTab('status');
      } else if (path === '/portal-tournament') {
        setPortalSection('register');
        setActiveTab('portal-tournament');
      } else if (path === '/overlay-studio') {
        setActiveTab('overlay-studio');
      } else if (path === '/overlay-standings') {
        setActiveTab('overlay-standings');
      } else if (path === '/overlay-caster') {
        setActiveTab('overlay-caster');
      } else if (path === '/calibrator') {
        setActiveTab('calibrator');
      } else if (path === '/adb-calibrator') {
        setActiveTab('adb-calibrator');
      } else if (path === '/overlay') {
        setActiveTab('overlay');
      } else if (path === '/deck') {
        setActiveTab('deck');
      } else if (path === '/vision-manager') {
        setActiveTab('vision-manager');
      } else if (path === '/self-test') {
        setActiveTab('self-test');
      } else if (path === '/dataset-labeler') {
        setActiveTab('dataset-labeler');
      } else if (path === '/engine') {
        setActiveTab('engine');
      } else if (path === '/station' || path === '/overlay-station') {
        setActiveTab('station');
      } else if (path === '/teams') {
        setSelectedTeamProfile('');
        setActiveTab('teams');
      } else if (path.startsWith('/team/')) {
        const slug = decodeURIComponent(path.slice(6));
        const toSlug = (raw) => {
          const key = getCanonicalTeamKey(raw) || String(raw || '');
          return key.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
        };
        const hit = validTeamList.find((t) => toSlug(t.name) === slug);
        setActiveTab('teams');
        if (hit) setSelectedTeamProfile(hit.name);
        else pendingTeamSlugRef.current = slug;
      } else if (path === '/history') {
        setActiveTab('history');
      } else if (path.startsWith('/scrim/')) {
        const rawId = decodeURIComponent(window.location.pathname.replace(/\/+$/, '').slice(7));
        setActiveTab('history');
        setSelectedScrimId(rawId);
      } else if (path === '/scorer') {
        setActiveTab('scorer');
      } else if (path === '/admin') {
        setActiveTab('admin');
      } else if (path === '/scrim-data') {
        setActiveTab('scrim-data');
      } else if (path === '/hosts') {
        setActiveTab('hosts');
      } else if (path === '/showcase') {
        setActiveTab('showcase');
      } else if (path === '/about') {
        setActiveTab('about');
      } else if (path === '/privacy') {
        setActiveTab('privacy');
      } else if (path === '/terms') {
        setActiveTab('terms');
      } else if (path === '/profile') {
        setActiveTab('profile');
      } else if (['register', 'status', 'portal-tournament', 'overlay', 'deck', 'vision-manager', 'self-test', 'overlay-studio', 'overlay-standings', 'overlay-caster', 'calibrator', 'adb-calibrator', 'dataset-labeler', 'engine', 'station', 'teams', 'history', 'scorer', 'admin', 'scrim-data', 'hosts', 'showcase', 'about', 'privacy', 'terms', 'profile'].includes(activeTabRef.current)) {
        setSelectedTeamProfile('');
        setActiveTab('playground');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [validTeamList]);

  // --- MOBILE BACK BUTTON, MODAL SAFETY & PAGE HISTORY NAVIGATION ---
  const activeOverlayCount =
    (isImportModalOpen ? 1 : 0) +
    (isSessionPickerOpen ? 1 : 0) +
    (isQuickCreateModalOpen ? 1 : 0) +
    (isPerformanceModalOpen ? 1 : 0) +
    (inspectedScrim ? 1 : 0) +
    (inspectedPost ? 1 : 0) +
    (isEditScrimModalOpen ? 1 : 0) +
    (isCreateScrimOpen ? 1 : 0) +
    (isAuthModalOpen ? 1 : 0) +
    (isFeedbackModalOpen ? 1 : 0) +
    (isShowcaseModalOpen ? 1 : 0) +
    (isGuideModalOpen ? 1 : 0) +
    ocrOverlayCount +
    (isProfileModalOpen ? 1 : 0) +
    (isOrgPopoverOpen ? 1 : 0) +
    (isTeamManagerModalOpen ? 1 : 0) +
    (isNavMenuOpen ? 1 : 0) +
    (activeTab === 'teams' && selectedTeamProfile && teamMorphState?.phase !== 'close' ? 1 : 0) +
    (activeHeaderInfo ? 1 : 0);

  const closeTopmostOverlay = useCallback(() => {
    if (isSessionPickerOpen) { setIsSessionPickerOpen(false); return true; }
    if (isImportModalOpen) { setIsImportModalOpen(false); return true; }
    if (isQuickCreateModalOpen) { setIsQuickCreateModalOpen(false); return true; }
    if (isTeamManagerModalOpen) {
      if (logoCropSource) {
        setLogoCropSource(null);
        return true;
      }
      if (mergeTeamDraft) {
        setMergeTeamDraft(null);
        return true;
      }
      if (editingTeam) {
        setEditingTeam(null);
        return true;
      }
      setIsTeamManagerModalOpen(false);
      return true;
    }
    if (isPerformanceModalOpen) { setIsPerformanceModalOpen(false); return true; }
    if (inspectedScrim) { setInspectedScrim(null); return true; }
    if (inspectedPost) { setInspectedPost(null); return true; }
    if (isEditScrimModalOpen) { setIsEditScrimModalOpen(false); return true; }
    if (isCreateScrimOpen) { setIsCreateScrimOpen(false); return true; }
    if (isAuthModalOpen) { setIsAuthModalOpen(false); setPendingCloudSync(false); return true; }
    if (isFeedbackModalOpen) { setIsFeedbackModalOpen(false); return true; }
    if (isShowcaseModalOpen) { setIsShowcaseModalOpen(false); return true; }
    if (isGuideModalOpen) { handleCloseGuide(); return true; }
    if (ocrOverlayCount > 0 && typeof closeOcrOverlayRef.current === 'function') {
      const closedOcr = closeOcrOverlayRef.current();
      if (closedOcr) return true;
    }
    if (isProfileModalOpen) {
      if (isEditProfileMode) {
        setIsEditProfileMode(false);
        return true;
      }
      setIsProfileModalOpen(false);
      return true;
    }
    if (isOrgPopoverOpen) { setIsOrgPopoverOpen(false); return true; }
    if (isNavMenuOpen) { setIsNavMenuOpen(false); return true; }
    if (activeTab === 'teams' && selectedTeamProfile && teamMorphState?.phase !== 'close') {
      closeTeamProfile();
      return true;
    }
    if (activeHeaderInfo) { setActiveHeaderInfo(null); return true; }
    return false;
  }, [
    isSessionPickerOpen,
    isImportModalOpen,
    isQuickCreateModalOpen,
    isTeamManagerModalOpen,
    logoCropSource,
    mergeTeamDraft,
    editingTeam,
    isPerformanceModalOpen,
    inspectedScrim,
    inspectedPost,
    isEditScrimModalOpen,
    isCreateScrimOpen,
    isAuthModalOpen,
    isFeedbackModalOpen,
    isShowcaseModalOpen,
    isGuideModalOpen,
    handleCloseGuide,
    ocrOverlayCount,
    isProfileModalOpen,
    isEditProfileMode,
    isOrgPopoverOpen,
    isNavMenuOpen,
    activeTab,
    selectedTeamProfile,
    teamMorphState,
    closeTeamProfile,
    activeHeaderInfo
  ]);

  const renderThemeToggle = () => (
    <button
      type="button"
      onClick={toggleUmTheme}
      title={umTheme === 'light' ? 'Tukar ke Dark Mode' : 'Tukar ke Light Mode'}
      aria-label={umTheme === 'light' ? 'Tukar ke Dark Mode' : 'Tukar ke Light Mode'}
      aria-pressed={umTheme === 'light'}
      className="um-moon-btn"
    >
      <Moon className="um-theme-icon um-theme-icon-moon w-4 h-4 stroke-[1.9]" aria-hidden="true" />
      <Sun className="um-theme-icon um-theme-icon-sun w-4 h-4 stroke-[1.9]" aria-hidden="true" />
    </button>
  );

  const renderOrgPopoverCard = (positionClass) => (
    <>
      <div
        className="fixed inset-0 z-30"
        onClick={() => setIsOrgPopoverOpen(false)}
      />
      <div className={`absolute z-40 ${positionClass}`}>
        <div
          role="dialog"
          aria-label="Active User Account"
          className="w-full bg-[#141418] shadow-[0_20px_50px_rgba(0,0,0,0.9)] rounded-2xl p-3 space-y-2.5 origin-top animate-dropdown-reveal overscroll-contain"
        >
          <div className="flex items-center justify-between px-1.5 pt-0.5">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400">
              Akaun Log Masuk
            </span>
            <button
              type="button"
              onClick={() => setIsOrgPopoverOpen(false)}
              aria-label="Tutup"
              className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto no-scrollbar">
            {savedAccounts.length > 0 ? (
              savedAccounts.map((acc) => {
                const isActive = currentUser?.email?.toLowerCase() === acc.email?.toLowerCase();
                const displayName = acc.name || acc.email.split('@')[0];
                return (
                  <div
                    key={acc.email}
                    onClick={() => {
                      if (!isActive) handleSwitchAccount(acc);
                      else setIsOrgPopoverOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-2xl font-bold flex items-center justify-between gap-2 text-left text-xs transition cursor-pointer ${
                      isActive
                        ? 'bg-[#1F240D] text-white'
                        : 'bg-[#1B1B21] hover:bg-[#23232B] text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-full font-black text-[11px] flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-[#D7FF00] text-black' : 'bg-zinc-800 text-zinc-300'
                      }`}>
                        {displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{displayName}</span>
                          {isActive && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#D7FF00] text-black font-black">
                              Aktif
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-zinc-400">{acc.email}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isActive ? (
                        <Check className="w-4 h-4 text-[#D7FF00] shrink-0" />
                      ) : (
                        <span className="text-[10px] font-mono text-zinc-400 group-hover:text-[#D7FF00]">
                          Pilih
                        </span>
                      )}
                      {savedAccounts.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => handleRemoveSavedAccount(e, acc.email)}
                          title="Padam akaun dari senarai ini"
                          className="w-5 h-5 rounded-full hover:bg-white/10 text-zinc-500 hover:text-rose-400 flex items-center justify-center transition"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="w-full px-3 py-2 rounded-2xl bg-[#1F240D] text-white font-bold flex items-center justify-between gap-2 text-left text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#D7FF00] text-black font-black text-[11px] flex items-center justify-center shrink-0">
                    {primaryAccountName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white">{primaryAccountName}</div>
                    <div className="truncate text-[10px] text-zinc-400">{currentUser?.email}</div>
                  </div>
                </div>
                <Check className="w-4 h-4 text-[#D7FF00] shrink-0" />
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-white/10 space-y-1">
            <button
              type="button"
              onClick={() => {
                setIsOrgPopoverOpen(false);
                setIsRegisterMode(false);
                setAuthEmail('');
                setAuthPassword('');
                setIsAuthModalOpen(true);
              }}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-[#D7FF00] text-xs font-bold flex items-center justify-between transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Tambah Akaun</span>
              </div>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOrgPopoverOpen(false);
                handleLogout();
              }}
              className="w-full px-3 py-1.5 rounded-xl hover:bg-rose-500/10 text-zinc-400 hover:text-rose-400 text-[11px] font-semibold flex items-center justify-between transition cursor-pointer"
            >
              <span>Log Keluar Akaun Ini</span>
              <LogOut className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </>
  );

  // =========================================================================================
  // DUAL-LAYER iOS 26 CARD MORPH WRAPPERS (Preserves DOM Tree Depth so Unwrap = 0 Remount)
  // =========================================================================================
  const renderMorphBgLayer = (morphState, content) => {
    const isFixedBackdrop = morphState?.phase === 'open';
    const rect = morphState?.rect;
    return (
      <div
        ref={morphState ? morphBgRef : undefined}
        style={
          morphState
            ? isFixedBackdrop
              ? {
                  position: 'fixed',
                  top: 0,
                  right: 0,
                  bottom: 0,
                  zIndex: 30,
                  overflow: 'hidden',
                  backgroundColor: umTheme === 'light' ? '#ececee' : '#000000',
                  pointerEvents: 'none',
                  transformOrigin: `${Math.round(
                    (rect?.left ?? 0) - (rect?.vpLeft ?? 0) + (rect?.width ?? 200) / 2
                  )}px ${Math.round((rect?.top ?? 120) + (rect?.height ?? 120) / 2)}px`,
                  willChange: 'transform, opacity',
                }
              : {
                  position: 'relative',
                  zIndex: 10,
                  pointerEvents: 'none',
                  transformOrigin: `50% ${Math.round(
                    (morphState.bgScrollY || 0) + (rect?.vpH || 844) * 0.42
                  )}px`,
                  willChange: 'transform, opacity',
                }
            : undefined
        }
        className={
          morphState
            ? isFixedBackdrop
              ? 'left-0 md:left-[252px] lg:left-[268px] ios-morph-freeze select-none'
              : 'ios-morph-freeze select-none'
            : undefined
        }
      >
        <div
          style={
            isFixedBackdrop && rect
              ? {
                  position: 'absolute',
                  left: `${Math.round((rect.stageLeft ?? rect.vpLeft ?? 0) - (rect.vpLeft ?? 0))}px`,
                  top: `${Math.round(rect.stageTop ?? 0)}px`,
                  width: `${Math.round(rect.stageWidth ?? rect.vpW ?? 362)}px`,
                  pointerEvents: 'none',
                }
              : undefined
          }
        >
          {content}
        </div>
      </div>
    );
  };

  const renderMorphFgWindow = (morphState, content) => {
    return (
      <div
        ref={morphState ? morphFgWindowRef : undefined}
        style={
          morphState
            ? {
                position: 'fixed',
                top: 0,
                right: 0,
                bottom: 0,
                zIndex: 42,
                backgroundColor: umTheme === 'light' ? '#ececee' : '#000000',
                overflow: 'hidden',
                contain: 'strict',
                pointerEvents: 'none',
                transformOrigin: '0 0',
                willChange: 'transform, clip-path, opacity',
              }
            : undefined
        }
        className={morphState ? 'left-0 md:left-[252px] lg:left-[268px] ios-morph-freeze' : undefined}
      >
        <div
          className={
            morphState
              ? 'max-w-[1440px] w-full mx-auto px-3.5 sm:px-6 lg:px-10 xl:px-12 py-4 sm:py-6 pb-28 md:pb-10'
              : undefined
          }
        >
          <div
            ref={morphState ? morphFgContentRef : undefined}
            style={
              morphState
                ? {
                    marginTop:
                      morphState.phase === 'close' && morphState.fgScrollY
                        ? `-${Math.round(morphState.fgScrollY)}px`
                        : undefined,
                  }
                : undefined
            }
          >
            {content}
          </div>
        </div>
        <div
          ref={morphState ? morphTintRef : undefined}
          style={
            morphState
              ? {
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: morphState.rect?.bg || (umTheme === 'light' ? '#ffffff' : '#18181D'),
                  pointerEvents: 'none',
                  zIndex: 50,
                  opacity: morphState.phase === 'open' ? 1 : 0,
                  willChange: 'opacity',
                }
              : { display: 'none' }
          }
        />
      </div>
    );
  };

  const renderQuickScorerWorkspace = () => (
                <div id="admin-workspace-grid" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-20">
                  
                  {/* LEFT PANEL: Match Rounds & Scoring Table (Identikal seperti Scorer) */}
                  <div className="lg:col-span-7 space-y-4">
                    
                    <div data-aurora-target={activeTab === 'admin' ? 'admin' : 'scorer'} className="bg-[#111114] rounded-3xl p-4 sm:p-5 space-y-4">
                      
                      {/* Clean Workspace Header with Actions (Exact Quick Scorer Style) */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
                        <div>
                          <h2 className="text-sm sm:text-base font-black text-white">
                            Isi Markah Match
                          </h2>
                          <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                            Match {selectedMatchIdx + 1} of {adminMatchCount} • {matchSlots.length} Pasukan • [{activeAdminScrim?.title || 'Sesi Aktif'}]
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
                          {/* Quick WhatsApp / Text Import Button (High Contrast Emerald) */}
                          <button
                            type="button"
                            onClick={() => setIsImportModalOpen(true)}
                            disabled={activeAdminScrim?.is_finished}
                            className="px-2.5 py-1.5 bg-emerald-950 hover:bg-emerald-900 disabled:opacity-40 text-emerald-300 rounded-xl text-xs font-medium transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
                            title="Paste list team dari WhatsApp / Discord"
                          >
                            <Copy className="w-3.5 h-3.5 text-emerald-300"/>
                            <span>Import WA</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleRandomizeTestData}
                            disabled={activeAdminScrim?.is_finished}
                            className="px-2.5 py-1.5 bg-[#19191E] hover:bg-[#23232A] disabled:opacity-40 text-zinc-100 rounded-xl text-xs font-medium transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
                            title="Isi markah demo untuk test"
                          >
                            <Eye className="w-3.5 h-3.5 text-zinc-100"/>
                            <span>Demo</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleClearAdminForm}
                            disabled={activeAdminScrim?.is_finished}
                            className="px-2.5 py-1.5 bg-[#19191E] hover:bg-rose-950 hover:text-rose-300 text-zinc-200 rounded-xl text-xs font-medium transition flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                            title="Clear markah match ni"
                          >
                            <Trash2 className="w-3.5 h-3.5"/>
                            <span className="hidden sm:inline">Clear</span>
                          </button>
                        </div>
                      </div>

                      {/* Match Navigation Selector Bar & Dynamic + / - Match */}
                      <div className="relative group">
                        <div className="p-1 bg-[#16161B] rounded-2xl flex items-center gap-1 overflow-x-auto scroll-smooth no-scrollbar [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {adminMatchesList.map((m, mIdx) => {
                            const isSelected = selectedMatchIdx === mIdx;
                            const savedMap = m.map || PLAYGROUND_DEFAULT_MAPS[mIdx % 5] || 'Erangel';
                            const displayedMap = isSelected ? (inputMap || savedMap) : savedMap;
                            const hasSaved = Boolean(m.results && m.results.length > 0 && m.results.some(r => Number(r.totalPts) > 0 || Number(r.kills) > 0 || (r.placement !== '' && r.placement !== null && r.placement !== undefined)));
                            return (
                              <button
                                key={mIdx}
                                type="button"
                                onClick={() => setSelectedMatchIdx(mIdx)}
                                className={'py-1.5 px-3 rounded-xl text-xs font-black transition flex flex-col items-center justify-center gap-0.5 min-w-[76px] sm:flex-1 shrink-0 ' + (
                                  isSelected 
                                    ? 'bg-[#23232A] text-[#D7FF00]' 
                                    : 'text-zinc-400 hover:text-white hover:bg-[#1C1C22]'
                                )}
                              >
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px]">Match {mIdx + 1}</span>
                                  {hasSaved && <span className="w-1.5 h-1.5 rounded-full bg-[#D7FF00]" title="Markah Disimpan"></span>}
                                </div>
                                <span className={'text-[9px] font-mono uppercase px-1.5 py-0.2 rounded font-bold ' + (
                                  isSelected ? 'bg-[#D7FF00]/20 text-[#D7FF00]' : 'text-zinc-500'
                                )}>
                                  {displayedMap}
                                </span>
                              </button>
                            );
                          })}

                          {/* Dynamic + Match & - Match buttons (Advance feature!) */}
                          {!activeAdminScrim?.is_finished && (
                            <div className="flex items-center gap-1 pl-1 shrink-0">
                              {adminMatchCount > 1 && (
                                <button
                                  type="button"
                                  onClick={handleRemoveLastMatch}
                                  className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-rose-500/20 hover:text-rose-400 text-zinc-400 border border-white/10 flex items-center justify-center transition active:scale-90"
                                  title="Padam match terakhir"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={handleAddNewMatch}
                                className="h-8 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-[#D7FF00] border border-[#D7FF00]/30 font-black text-xs transition flex items-center gap-1 active:scale-95"
                                title="Tambah match baru"
                              >
                                <Plus className="w-3.5 h-3.5 text-[#D7FF00]" />
                                <span>Match</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Clean Single Row: Map Selector + Session Title + Inline Team Slot Stepper (Exact Quick Scorer Style) */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                        {/* Map Selector for this match */}
                        <div className="flex items-center gap-2 bg-zinc-950/70 px-3 py-1.5 rounded-xl shrink-0">
                          <span className="text-[11px] font-bold text-zinc-400">Map (M{selectedMatchIdx + 1}):</span>
                          <select
                            disabled={activeAdminScrim?.is_finished}
                            value={inputMap}
                            onChange={(e) => {
                              const newMap = e.target.value;
                              setInputMap(newMap);
                              if (activeAdminScrim) {
                                const current = adminMatchesList.length > 0 ? [...adminMatchesList] : [];
                                if (current[selectedMatchIdx]) {
                                  current[selectedMatchIdx] = { ...current[selectedMatchIdx], map: newMap };
                                  const updatedScrim = { ...activeAdminScrim, matches: current };
                                  setScrims(prev => {
                                    const exists = prev.some(s => s.id === activeAdminScrim.id);
                                    if (exists) {
                                      return prev.map(s => s.id === activeAdminScrim.id ? updatedScrim : s);
                                    } else {
                                      return [updatedScrim, ...prev];
                                    }
                                  });
                                }
                              }
                            }}
                            className="bg-[#19191E] rounded-lg px-2 py-0.5 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-[#D7FF00] transition cursor-pointer"
                          >
                            <option value="Erangel" className="bg-zinc-950 text-white">Erangel</option>
                            <option value="Miramar" className="bg-zinc-950 text-white">Miramar</option>
                            <option value="Rondo" className="bg-zinc-950 text-white">Rondo</option>
                            <option value="Sanhok" className="bg-zinc-950 text-white">Sanhok</option>
                            <option value="Vikendi" className="bg-zinc-950 text-white">Vikendi</option>
                          </select>
                        </div>

                        {/* Middle: Session Title & Edit Info link */}
                        <button
                          type="button"
                          onClick={openEditScrimModal}
                          className="hidden md:flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white truncate px-2 py-1 rounded-lg hover:bg-zinc-800/50 transition cursor-pointer group"
                          title="Tap untuk edit info sesi"
                        >
                          <span className="text-[#D7FF00] font-mono font-bold">[{activeAdminScrim?.tier || 'Tier 1'}]</span>
                          <span className="truncate group-hover:text-[#D7FF00] transition font-bold">{activeAdminScrim?.title || 'PUBG Mobile Scrim'}</span>
                          <Edit3 className="w-3 h-3 text-zinc-500 group-hover:text-[#D7FF00] shrink-0" />
                        </button>

                        {/* Inline IGN Toggle + Team Slot Stepper */}
                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setShowSlotIgn(prev => !prev)}
                            aria-pressed={showSlotIgn}
                            className={
                              'px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95 cursor-pointer border ' +
                              (showSlotIgn
                                ? 'bg-[#D7FF00]/15 text-[#D7FF00] border-[#D7FF00]/40'
                                : 'bg-[#16161B] hover:bg-[#1F1F26] text-zinc-300 border-white/5')
                            }
                            title="Tunjuk atau sembunyi ruangan IGN player bagi setiap slot"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>IGN</span>
                            {matchSlots.some(s => Boolean(s.players && s.players.trim())) && (
                              <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-mono tabular-nums text-zinc-200">
                                {matchSlots.filter(s => Boolean(s.players && s.players.trim())).length}
                              </span>
                            )}
                          </button>

                          <div className="flex items-center gap-2 bg-[#16161B] px-3 py-1.5 rounded-xl shrink-0">
                            <span className="text-[11px] font-bold text-zinc-400">Slot:</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleRemoveTeamSlot}
                                disabled={activeAdminScrim?.is_finished || matchSlots.length <= 2}
                                className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-rose-950 hover:text-rose-300 text-zinc-300 flex items-center justify-center font-bold text-xs disabled:opacity-30 transition"
                                title="Buang slot terakhir"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono font-black text-xs text-white px-1">
                                {matchSlots.length} Slot
                              </span>
                              <button
                                type="button"
                                onClick={handleAddTeamSlot}
                                disabled={activeAdminScrim?.is_finished || matchSlots.length >= 25}
                                className="w-6 h-6 rounded-lg bg-[#D7FF00] hover:bg-[#c2e600] text-black flex items-center justify-center font-black text-xs disabled:opacity-30 transition shadow-xs"
                                title="Tambah slot (maks 25)"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Quick Search Team / Player IGN Bar */}
                      {(() => {
                        const qIgn = scorerSlotQuery.trim().toLowerCase();
                        const indexedSlots = matchSlots.map((row, idx) => ({ row, idx }));
                        const visibleSlots = qIgn
                          ? indexedSlots.filter(({ row }) =>
                              String(row.slot).includes(qIgn) ||
                              (row.teamName && row.teamName.toLowerCase().includes(qIgn)) ||
                              (row.players && row.players.toLowerCase().includes(qIgn))
                            )
                          : indexedSlots;

                        return (
                          <>
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="search"
                                enterKeyHint="search"
                                value={scorerSlotQuery}
                                onChange={(e) => setScorerSlotQuery(e.target.value)}
                                placeholder="Cari nama team atau IGN player (cth: Kira, Sora)..."
                                className="w-full bg-[#121216] border border-white/[0.07] focus:border-[#D7FF00]/50 rounded-xl pl-8 pr-20 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none transition [&::-webkit-search-cancel-button]:hidden"
                              />
                              {qIgn && (
                                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                                  <span className="text-[10px] font-mono text-[#D7FF00] bg-[#D7FF00]/10 px-1.5 py-0.5 rounded-md tabular-nums">
                                    {visibleSlots.length} padan
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setScorerSlotQuery('')}
                                    aria-label="Clear carian team atau IGN"
                                    className="w-6 h-6 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Quick Input Grid Table (Identikal seperti Scorer) */}
                            <div className="rounded-2xl overflow-hidden bg-[#0D0D10]">
                              <div className="overflow-x-auto scroll-smooth no-scrollbar [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-[#16161B] text-zinc-400 uppercase text-[10px] font-bold tracking-wider">
                                    <tr>
                                      <th className="py-2.5 px-3 w-12 text-center">Slot</th>
                                      <th className="py-2.5 px-3 min-w-[170px]">Team Name{showSlotIgn ? ' & IGN' : ''}</th>
                                      <th className="py-2.5 px-2 w-24 text-center">Placement</th>
                                      <th className="py-2.5 px-2 w-28 text-center">Elims</th>
                                      <th className="py-2.5 px-2 w-20 text-center">WWCD</th>
                                      <th className="py-2.5 px-3 w-20 text-center text-[#D7FF00]">Total Pts</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                                    {visibleSlots.length === 0 ? (
                                      <tr>
                                        <td colSpan={6} className="py-8 px-4 text-center font-sans text-xs text-zinc-400">
                                          Tiada team atau IGN padan dengan &ldquo;{scorerSlotQuery}&rdquo;.
                                        </td>
                                      </tr>
                                    ) : visibleSlots.map(({ row, idx }) => {
                                      const isWWCD = Number(row.placement) === 1 || Boolean(row.wwcd);
                                      const shouldShowIgnField = showSlotIgn || Boolean(qIgn && row.players);
                                      return (
                                        <tr 
                                          key={row.slot || idx} 
                                          className={'transition ' + (isWWCD ? 'bg-[#D7FF00]/[0.06] hover:bg-[#D7FF00]/[0.1]' : 'hover:bg-zinc-800/40')}
                                        >
                                          {/* Slot # */}
                                          <td className="py-2 px-3 text-center text-zinc-500 font-bold tabular-nums align-top pt-3">
                                            #{String(row.slot).padStart(2, '0')}
                                          </td>

                                          {/* Team Name + Optional Player IGN */}
                                          <td className="py-2 px-3 font-sans space-y-1.5">
                                            <input
                                              type="text"
                                              disabled={activeAdminScrim?.is_finished}
                                              data-cell={`admin-teamName-${idx}`}
                                              value={row.teamName}
                                              onChange={(e) => handleSlotChange(idx, 'teamName', e.target.value)}
                                              onKeyDown={(e) => handleAdminCellKeyDown(e, idx, 'teamName')}
                                              placeholder={`Squad ${row.slot}...`}
                                              className="w-full bg-[#19191E] rounded-lg px-2.5 py-1 text-xs text-white font-semibold focus:outline-none focus:ring-1 focus:ring-[#D7FF00] placeholder:text-zinc-600 disabled:opacity-40"
                                            />
                                            {shouldShowIgnField && (
                                              <input
                                                type="text"
                                                disabled={activeAdminScrim?.is_finished}
                                                value={row.players || ''}
                                                onChange={(e) => handleSlotChange(idx, 'players', e.target.value)}
                                                placeholder="IGN: player1, player2, player3, player4"
                                                aria-label={`IGN player untuk Slot ${row.slot}`}
                                                className="w-full bg-[#121216] border border-white/[0.06] focus:border-[#D7FF00]/50 rounded-lg px-2.5 py-1 text-[11px] font-mono text-zinc-300 focus:text-white focus:outline-none placeholder:text-zinc-600 disabled:opacity-40"
                                              />
                                            )}
                                          </td>

                                          {/* Placement Dropdown */}
                                          <td className="py-2 px-2 text-center">
                                            <select
                                              disabled={activeAdminScrim?.is_finished}
                                              data-cell={`admin-placement-${idx}`}
                                              value={row.placement || ''}
                                              onChange={(e) => handleSlotChange(idx, 'placement', e.target.value)}
                                              onKeyDown={(e) => handleAdminCellKeyDown(e, idx, 'placement')}
                                              className="w-full bg-[#19191E] rounded-lg py-1 px-1 font-bold tabular-nums text-white focus:outline-none focus:ring-1 focus:ring-[#D7FF00] text-xs text-center disabled:opacity-40"
                                            >
                                              <option value="" className="bg-zinc-950 text-white">--</option>
                                              {Array.from({ length: matchSlots.length }, (_, i) => i + 1).map((num) => (
                                                <option key={num} value={num} className="bg-zinc-950 text-white">
                                                  #{num}
                                                </option>
                                              ))}
                                            </select>
                                          </td>

                                          {/* Elims with - / + buttons */}
                                          <td className="py-2 px-2 text-center">
                                            <div className="flex items-center justify-center gap-1">
                                              <button
                                                type="button"
                                                disabled={activeAdminScrim?.is_finished}
                                                onClick={() => handleAdjustKills(idx, -1)}
                                                className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-200 flex items-center justify-center font-black text-xs transition active:scale-90 disabled:opacity-40"
                                              >
                                                -
                                              </button>
                                              <input
                                                type="number"
                                                min="0"
                                                disabled={activeAdminScrim?.is_finished}
                                                data-cell={`admin-elims-${idx}`}
                                                value={row.kills}
                                                onChange={(e) => handleSlotChange(idx, 'kills', e.target.value)}
                                                onKeyDown={(e) => handleAdminCellKeyDown(e, idx, 'elims')}
                                                className="w-11 bg-[#19191E] rounded-lg text-center py-1 text-xs font-bold tabular-nums text-white focus:outline-none focus:ring-1 focus:ring-[#D7FF00] disabled:opacity-40 font-mono"
                                              />
                                              <button
                                                type="button"
                                                disabled={activeAdminScrim?.is_finished}
                                                onClick={() => handleAdjustKills(idx, 1)}
                                                className="w-6 h-6 rounded-lg bg-[#23232A] hover:bg-[#2E2E37] text-zinc-100 flex items-center justify-center font-black text-xs transition active:scale-90 disabled:opacity-40"
                                              >
                                                +
                                              </button>
                                            </div>
                                          </td>

                                          {/* WWCD Button */}
                                          <td className="py-2 px-2 text-center font-sans">
                                            <button
                                              type="button"
                                              disabled={activeAdminScrim?.is_finished}
                                              onClick={() => handleSlotChange(idx, 'wwcd', !isWWCD)}
                                              className={'px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition active:scale-95 ' + (
                                                isWWCD 
                                                  ? 'bg-[#D7FF00] text-zinc-950 shadow-xs font-bold' 
                                                  : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
                                              )}
                                            >
                                              {isWWCD ? 'WWCD' : 'Normal'}
                                            </button>
                                          </td>

                                          {/* Total Pts */}
                                          <td className="py-2 px-3 text-center text-[#D7FF00] font-black tabular-nums text-sm">
                                            {row.totalPts}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </>
                        );
                      })()}

                      {/* PMGC Standard Scoring Micro Note */}
                      <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono px-1">
                        <span>PMGC: WWCD=10pts • Elim=1pt</span>
                        <span>Total = Place + Elims</span>
                      </div>

                      {/* Save to Cloud Button & Mobile Jump */}
                      <div className="pt-2 border-t border-white/5 flex flex-col sm:flex-row items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveMatchScore}
                          disabled={activeAdminScrim?.is_finished}
                          className={'flex-1 w-full py-3 px-4 font-black rounded-2xl text-xs uppercase tracking-wider flex items-center justify-center space-x-2 transition shadow-[0_0_20px_rgba(215, 255, 0,0.18)] active:scale-98 ' + (
                            activeAdminScrim?.is_finished 
                              ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' 
                              : 'bg-[#D7FF00] hover:bg-[#c2e600] text-black'
                          )}
                        >
                          <Save className="w-4 h-4"/>
                          <span>{activeAdminScrim?.is_finished ? 'Keputusan Dah Lock' : `Save Match ${selectedMatchIdx + 1} ke Cloud`}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            document.getElementById('admin-leaderboard-preview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className="lg:hidden w-full py-3 px-4 bg-[#19191E] hover:bg-[#23232A] text-white rounded-2xl font-black text-xs transition flex items-center justify-center gap-2 active:scale-98 uppercase tracking-wider"
                        >
                          <ImageIcon className="w-4 h-4 text-[#D7FF00]" />
                          <span>Lihat Poster ↓</span>
                        </button>
                      </div>

                    </div>
                  </div>

                  {/* RIGHT PANEL: Live Real-Time Leaderboard & Poster Preview (Sama seperti Scorer!) */}
                  <div id="admin-leaderboard-preview" className="lg:col-span-5 lg:sticky lg:top-6 space-y-3.5 scroll-mt-6">
                    
                    {/* Mode Selector Toggle: Overall Standings vs Current Match */}
                    <div className="flex items-center gap-1.5 bg-[#111114] p-1 rounded-2xl text-xs">
                      <button
                        type="button"
                        onClick={() => setAdminPosterViewMode('overall')}
                        className={'flex-1 py-1.5 px-2 rounded-xl text-center transition flex items-center justify-center gap-1.5 cursor-pointer ' + (
                          adminPosterViewMode === 'overall'
                            ? 'bg-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#19191E] text-zinc-400 hover:text-zinc-200'
                        )}
                      >
                        <span>Overall</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminPosterViewMode('match')}
                        className={'flex-1 py-1.5 px-2 rounded-xl text-center transition flex items-center justify-center gap-1.5 cursor-pointer ' + (
                          adminPosterViewMode === 'match'
                            ? 'bg-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#19191E] text-zinc-400 hover:text-zinc-200'
                        )}
                      >
                        <span>Match {selectedMatchIdx + 1}</span>
                      </button>
                    </div>

                    {/* Esports Visual Poster Card — 1:1 Square Hierarchy with SCRIMHUB Matrix / About Design */}
                    {(() => {
                      const rawDate = String(activeAdminScrim?.date || '').trim();
                      let formattedPosterDate = rawDate ? rawDate.toUpperCase() : '';
                      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
                        const dt = new Date(`${rawDate}T00:00:00`);
                        if (!isNaN(dt.getTime())) {
                          const weekday = dt.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
                          const day = dt.getDate();
                          const month = dt.toLocaleDateString('en-US', { month: 'long' }).toUpperCase();
                          const year = dt.getFullYear();
                          formattedPosterDate = `${weekday} , ${day} ${month} ${year}`;
                        }
                      }
                      const rawLogo = activeAdminScrim?.logo_url || '';
                      const hasCustomLogo = Boolean(rawLogo && !rawLogo.includes('images.unsplash.com/photo-1542751371'));
                      const hostBrandMark = (activeAdminScrim?.host_name || 'SCRIMHUB').trim().toUpperCase();
                      const isCompactRows = adminLiveStandings.length > 16;

                      return (
                        <div
                          ref={adminPosterRef}
                          className="w-full min-h-[340px] sm:min-h-[440px] text-white rounded-2xl p-2.5 sm:p-3 shadow-2xl relative font-sans select-none"
                          style={{
                            backgroundColor: '#070709',
                            backgroundImage: [
                              'radial-gradient(ellipse 85% 42% at 50% 0%, rgba(215, 255, 0, 0.14), transparent 70%)',
                              'radial-gradient(ellipse 70% 35% at 50% 100%, rgba(16, 185, 129, 0.10), transparent 70%)',
                              'linear-gradient(to right, rgba(255, 255, 255, 0.035) 1px, transparent 1px)',
                              'linear-gradient(to bottom, rgba(255, 255, 255, 0.035) 1px, transparent 1px)'
                            ].join(', '),
                            backgroundSize: '100% 100%, 100% 100%, 24px 24px, 24px 24px'
                          }}
                        >
                          {/* Outer SCRIMHUB Hairline Box Frame */}
                          <div className="w-full rounded-xl border border-white/[0.14] bg-[#09090B]/70 p-2.5 sm:p-3 flex flex-col justify-between gap-2 relative">
                            {/* Subtle Top Volt-Lime Accent Bar */}
                            <div
                              aria-hidden="true"
                              className="absolute inset-x-10 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#D7FF00]/80 to-transparent"
                            />

                            {/* Level 1-3: Centered Hero Header Box */}
                            <div className="rounded-xl border border-white/[0.08] bg-[#101014]/90 px-3 py-2 text-center space-y-0.5 shrink-0">
                              {hasCustomLogo ? (
                                <img
                                  src={rawLogo}
                                  alt={hostBrandMark}
                                  crossOrigin="anonymous"
                                  className="h-8 sm:h-10 w-auto max-w-[150px] object-contain mx-auto mb-1"
                                />
                              ) : (
                                <div className="text-xl sm:text-2xl font-black italic uppercase tracking-tighter text-white leading-none pb-0.5 truncate">
                                  {hostBrandMark}
                                </div>
                              )}

                              <h3 className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-[#D7FF00] leading-tight truncate px-1">
                                {activeAdminScrim?.title ? activeAdminScrim.title.toUpperCase() : 'SCRIM EDITION'}
                              </h3>

                              <div className="flex items-center justify-center gap-1.5 flex-wrap pt-0.5">
                                <span className="text-[8px] sm:text-[9px] font-mono font-bold uppercase tracking-wider text-zinc-200 leading-tight truncate">
                                  {adminPosterViewMode === 'match'
                                    ? `${formattedPosterDate ? `${formattedPosterDate} • ` : ''}MATCH ${selectedMatchIdx + 1} (${(inputMap || 'ERANGEL').toUpperCase()})`
                                    : (formattedPosterDate || (activeAdminScrim?.event_type === 'Tour' ? 'OFFICIAL TOURNAMENT' : 'OFFICIAL SCRIM'))}
                                </span>
                              </div>
                            </div>

                            {/* Level 4: Boxed 6-Column Leaderboard Table */}
                            <div className="flex-1 rounded-xl border border-white/[0.09] bg-[#0B0B0F]/92 overflow-hidden flex flex-col justify-start">
                              {adminLiveStandings.length === 0 ? (
                                <div className="text-center text-[11px] text-zinc-500 font-medium py-6">
                                  Isi markah untuk jana poster standings 1:1.
                                </div>
                              ) : (
                                <table className="w-full table-fixed border-collapse text-center">
                                  <thead>
                                    <tr className="bg-[#14141A] border-b border-white/[0.08] text-[7.5px] sm:text-[9px] font-mono font-black uppercase tracking-wider text-zinc-300">
                                      <th className="w-[8%] py-1 font-black">#</th>
                                      <th className="w-[44%] py-1 font-black">TEAM NAME</th>
                                      <th className="w-[10%] py-1 font-black">
                                        <span className="inline-flex items-center justify-center" title="WWCD">
                                          <svg className="w-2.5 h-2.5 sm:w-3 sm:h-3" viewBox="0 0 24 24" aria-hidden="true">
                                            <path fill="#EF4444" d="M12 2c1.2 0 2.1.8 2.3 1.9.6-.2 1.3.1 1.6.7.4.7.1 1.5-.6 1.8l-.6.3H9.3l-.6-.3c-.7-.3-1-1.1-.6-1.8.3-.6 1-.9 1.6-.7C9.9 2.8 10.8 2 12 2z" />
                                            <circle cx="12" cy="13" r="7" fill="#FFFFFF" />
                                            <polygon points="12,14 15,15.5 12,17" fill="#F59E0B" />
                                            <circle cx="10.2" cy="11.5" r="1" fill="#111111" />
                                          </svg>
                                        </span>
                                      </th>
                                      <th className="w-[13%] py-1 font-black">PLACE</th>
                                      <th className="w-[12%] py-1 font-black">KILLS</th>
                                      <th className="w-[13%] py-1 font-black text-[#D7FF00]">TOTAL</th>
                                    </tr>
                                  </thead>
                                  <tbody className={'divide-y divide-white/[0.05] font-mono tabular-nums ' + (isCompactRows ? 'text-[7.5px] sm:text-[9px] leading-tight' : 'text-[8.5px] sm:text-[10px] leading-tight')}>
                                    {adminLiveStandings.map((row, pos) => {
                                      const isTop1 = pos === 0;
                                      const isTop3 = pos < 3;
                                      const rowBg = isTop1
                                        ? 'bg-[#D7FF00]/[0.10]'
                                        : isTop3
                                        ? 'bg-white/[0.03]'
                                        : '';
                                      const rowText = isTop1
                                        ? 'text-[#D7FF00]'
                                        : isTop3
                                        ? 'text-[#F5D66B]'
                                        : 'text-zinc-100';
                                      const wwcdVal = Number(row.wwcd) || 0;
                                      const cellPad = isCompactRows ? 'py-[1px]' : 'py-[2px]';
                                      return (
                                        <tr key={pos} className={`${rowBg} ${rowText} font-bold`}>
                                          <td className={cellPad}>{pos + 1}</td>
                                          <td className={`${cellPad} px-1 font-sans font-extrabold truncate uppercase tracking-tight`}>
                                            {row.teamName}
                                          </td>
                                          <td className={cellPad}>
                                            {wwcdVal > 0 ? wwcdVal : ''}
                                          </td>
                                          <td className={cellPad}>{row.placePts}</td>
                                          <td className={cellPad}>{row.killPts}</td>
                                          <td className={`${cellPad} font-black ${isTop1 ? 'text-[#D7FF00]' : isTop3 ? 'text-[#F5D66B]' : 'text-[#D7FF00]/90'}`}>
                                            {row.totalPts}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>

                            {/* Level 5: Boxed Footer Tagline + Branding */}
                            <div className="rounded-lg border border-white/[0.08] bg-[#101014]/90 px-2.5 py-1.5 text-center shrink-0 space-y-0.5">
                              <p className="text-[7.5px] sm:text-[9px] font-black uppercase tracking-wide text-[#D7FF00] leading-tight">
                                CONGRATULATIONS TO ALL THE TEAMS &amp; KEEP GRINDING!
                              </p>
                              <p className="text-[6.5px] sm:text-[7.5px] font-mono uppercase tracking-widest text-zinc-400 leading-none">
                                POWERED BY SCRIMHUB · scrim.rykhor.my
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Primary Poster Action Buttons */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleDownloadAdminPoster}
                        disabled={isDownloadingAdminPoster}
                        className="w-full py-3 px-4 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-2xl shadow-[0_0_20px_rgba(215, 255, 0,0.18)] text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-50"
                      >
                        {isDownloadingAdminPoster ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin"/>
                            <span>Rendering Poster PNG...</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-4 h-4 text-black"/>
                            <span>Export PNG</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyDiscordText(activeAdminScrim)}
                        className="w-full py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 font-bold rounded-2xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.99]"
                      >
                        {copyFeedback ? <Check className="w-4 h-4 text-[#D7FF00]"/> : <Copy className="w-4 h-4 text-zinc-400"/>}
                        <span>Salin Teks</span>
                      </button>

                      {/* Mobile Jump Back Up to Scoring Form */}
                      <button
                        type="button"
                        onClick={() => {
                          document.getElementById('admin-workspace-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="w-full lg:hidden py-2.5 px-4 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-2xl text-xs font-bold transition border border-white/5 flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 rotate-90 text-[#D7FF00]" />
                        <span>Balik Ke Borang ↑</span>
                      </button>
                    </div>

                  </div>

                </div>
  );

  const appUpdatePromptNode = isAppUpdateAvailable ? (
    <div
      role="region"
      aria-live="polite"
      aria-label="Refresh to Update"
      className={`fixed top-[max(3.25rem,calc(env(safe-area-inset-top,0px)+2.75rem))] md:top-4 left-1/2 ${
        activeTab === 'overlay-studio' ? '' : 'md:left-[calc(50%+126px)] lg:left-[calc(50%+134px)] '
      }-translate-x-1/2 z-[85] max-w-[calc(100vw-1.5rem)] animate-feedback-pop`}
    >
      {!isAppUpdateConfirmOpen ? (
        <div className="rounded-full bg-[#141418]/95 backdrop-blur-md border border-[#D7FF00]/30 shadow-[0_12px_32px_rgba(0,0,0,0.75)] pl-3 pr-1 py-1 flex items-center gap-2">
          <span className="text-[11px] font-semibold text-zinc-100 whitespace-nowrap">
            Refresh to Update
          </span>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsAppUpdateConfirmOpen(true)}
              className="h-7 px-2.5 rounded-full bg-[#D7FF00] hover:bg-[#e5ff47] active:scale-95 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00]"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              aria-label="Tutup notifikasi kemas kini"
              onClick={() => {
                setIsAppUpdateConfirmOpen(false);
                setDismissedBuildId(availableBuildId);
              }}
              className="w-7 h-7 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div
          role="alertdialog"
          aria-labelledby="update-save-warning-title"
          className="w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl bg-[#141418]/95 backdrop-blur-xl border border-amber-400/35 shadow-[0_18px_48px_rgba(0,0,0,0.85)] p-3.5 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <span className="w-2 h-2 rounded-full bg-amber-400 mt-1.5 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5 min-w-0 flex-1">
              <p id="update-save-warning-title" className="text-xs font-bold text-amber-300 leading-snug">
                Save match dulu sebelum refresh
              </p>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                Pastikan semua markah atau import yang belum disimpan telah di-save ke Cloud supaya data tidak hilang.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              disabled={isRefreshingApp}
              onClick={() => setIsAppUpdateConfirmOpen(false)}
              className="h-8 px-3 rounded-xl border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
            >
              Kembali &amp; Save
            </button>
            <button
              type="button"
              disabled={isRefreshingApp}
              onClick={handleApplyAppUpdate}
              className="h-8 px-3 rounded-xl bg-[#D7FF00] hover:bg-[#e5ff47] active:scale-95 text-zinc-950 text-[11px] font-black inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshingApp ? 'animate-spin' : ''}`} />
              <span>{isRefreshingApp ? 'Refreshing...' : 'Dah Save, Refresh'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  ) : null;

  if (activeTab === 'overlay') {
    return (
      <React.Suspense fallback={null}>
        <ObsOverlayCanvas />
      </React.Suspense>
    );
  }

  if (activeTab === 'deck') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#08090C]" />}>
        <ProducerDeckPage />
      </React.Suspense>
    );
  }

  if (activeTab === 'calibrator' || activeTab === 'adb-calibrator' || activeTab === 'dataset-labeler' || activeTab === 'engine' || activeTab === 'vision-manager' || activeTab === 'self-test') {
    return (
      <div className="min-h-screen h-screen flex flex-col bg-[#08090D]">
        <React.Suspense fallback={<div className="min-h-screen bg-black" />}>
          {activeTab === 'adb-calibrator' ? (
            <AdbScrollCalibratorPanel />
          ) : activeTab === 'dataset-labeler' ? (
            <DatasetLabelerTab />
          ) : activeTab === 'engine' ? (
            <MatchRosterAndEngineTab />
          ) : activeTab === 'vision-manager' ? (
            <AiVisionModelManagerTab />
          ) : activeTab === 'self-test' ? (
            <DiagnosticsPanel />
          ) : (
            <RoiCalibratorPage />
          )}
        </React.Suspense>
      </div>
    );
  }

  if (activeTab === 'overlay-standings' || activeTab === 'overlay-caster') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-black" />}>
        <OverlayMotionStudioView
          mode={activeTab === 'overlay-caster' ? 'caster' : 'standings'}
          ownerEmail={currentUser?.email || null}
          ownerUserId={currentUser?.id || null}
        />
      </React.Suspense>
    );
  }

  if (activeTab === 'station') {
    return (
      <React.Suspense
        fallback={
          <div className="min-h-screen bg-[#0a0a0a] text-zinc-400 flex items-center justify-center font-mono text-xs">
            Memuatkan Overlay Station…
          </div>
        }
      >
        <OverlayStationLanding
          onOpenStudio={() => navigateToTab('overlay-studio')}
          onBackToHub={() => navigateToTab('playground')}
        />
      </React.Suspense>
    );
  }

  if (activeTab === 'overlay-studio') {
    const isObsOverlayRoute =
      typeof window !== 'undefined' &&
      window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/overlay-studio' &&
      new URLSearchParams(window.location.search).get('obs') === '1';

    if (!isObsOverlayRoute && isAuthChecking) {
      return (
        <div className="min-h-screen bg-[#050506] text-zinc-300 flex items-center justify-center p-6">
          <div className="inline-flex items-center gap-2.5 text-xs font-mono text-zinc-400">
            <progress
              aria-label="Memuatkan Overlay Studio"
              className="loading-spinner"
              style={{ '--size': '14px', '--thickness': '2px' }}
            />
            <span>Memuatkan Overlay Studio…</span>
          </div>
        </div>
      );
    }

    return (
      <>
        {!isObsOverlayRoute && appUpdatePromptNode}
        {desktopUpdate && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 right-4 z-[999] w-[320px] rounded-2xl bg-[#0D0F16]/95 backdrop-blur-md border border-[#D7FF00]/45 shadow-[0_20px_56px_rgba(0,0,0,0.85)] p-3.5 text-zinc-100 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white">
                  {desktopUpdate.state === 'ready'
                    ? `Update v${desktopUpdate.version} Sedia Dipasang`
                    : desktopUpdate.state === 'downloading'
                    ? `Memuat Turun v${desktopUpdate.version}...`
                    : desktopUpdate.state === 'error'
                    ? 'Gagal Kemaskini Desktop'
                    : `Kemaskini v${desktopUpdate.version} Tersedia`}
                </div>
                <div className="text-[11px] font-mono text-zinc-400 mt-0.5 truncate">
                  {desktopUpdate.state === 'ready'
                    ? 'Tekan Restart untuk terus guna versi baru.'
                    : desktopUpdate.state === 'downloading'
                    ? `${desktopUpdate.percent || 0}% selesai`
                    : desktopUpdate.state === 'error'
                    ? desktopUpdate.error
                    : 'Muat turun & pasang tanpa install manual.'}
                </div>
              </div>
              {desktopUpdate.state !== 'downloading' && (
                <button
                  type="button"
                  onClick={() => setDesktopUpdate(null)}
                  className="text-zinc-500 hover:text-white text-xs px-1 cursor-pointer"
                  aria-label="Tutup notifikasi update"
                >
                  ×
                </button>
              )}
            </div>

            {desktopUpdate.state === 'downloading' && (
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#D7FF00] transition-all duration-200"
                  style={{ width: `${Math.max(4, desktopUpdate.percent || 0)}%` }}
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              {desktopUpdate.state === 'available' && (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadDesktopUpdate}
                    className="flex-1 h-9 rounded-lg bg-[#D7FF00] hover:bg-[#e7ff5e] text-zinc-950 font-extrabold text-xs cursor-pointer"
                  >
                    Download &amp; Install
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesktopUpdate(null)}
                    className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 font-semibold text-xs cursor-pointer"
                  >
                    Nanti
                  </button>
                </>
              )}
              {desktopUpdate.state === 'ready' && (
                <button
                  type="button"
                  onClick={handleRestartDesktopApp}
                  className="w-full h-9 rounded-lg bg-[#D7FF00] hover:bg-[#e7ff5e] text-zinc-950 font-extrabold text-xs cursor-pointer"
                >
                  Restart to Update
                </button>
              )}
              {desktopUpdate.state === 'error' && (
                <button
                  type="button"
                  onClick={handleDownloadDesktopUpdate}
                  className="w-full h-9 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs cursor-pointer"
                >
                  Cuba Semula
                </button>
              )}
            </div>
          </div>
        )}
        <React.Suspense fallback={<div className="min-h-screen bg-black" />}>
          <OverlayMotionStudioView
            ownerEmail={currentUser?.email || null}
            ownerUserId={currentUser?.id || null}
            hasAppUpdate={Boolean(availableBuildId)}
            isRefreshingApp={isRefreshingApp}
            onRefreshApp={handleApplyAppUpdate}
            onOpenAuth={() => {
              try {
                const targetReturn =
                  window.location.pathname.startsWith('/overlay-studio')
                    ? window.location.pathname + window.location.search
                    : '/overlay-studio';
                window.localStorage.setItem('scrimhub:post-auth-overlay-url', targetReturn);
              } catch {}
              window.history.pushState({ tab: 'home' }, '', '/');
              setActiveTab('home');
              setIsAuthModalOpen(true);
            }}
          />
        </React.Suspense>
      </>
    );
  }

  return (
    <div className={`um-app ${umTheme === 'light' ? 'um-light' : ''} min-h-screen ${umTheme === 'light' ? 'text-zinc-900' : 'text-zinc-100'} flex flex-col font-sans antialiased selection:bg-[#D7FF00] selection:text-black pb-24 md:pb-8 relative overflow-x-clip`}>
      <BackButtonHandler
        activeTab={activeTab}
        tabHistory={tabHistory}
        activeOverlayCount={activeOverlayCount}
        closeTopmostOverlay={closeTopmostOverlay}
        onNavigateBackTab={handleNavigateBackTab}
      />

      {/* App Update Prompt Pill (Compact Floating Top Pill + Save-Before-Refresh Warning Banner) */}
      {appUpdatePromptNode}

      {/* Toast Alert: Ergonomik di Thumb Zone (Bawah) pada telefon & centered pada workspace PC */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-8 left-1/2 md:left-[calc(50%+126px)] lg:left-[calc(50%+134px)] -translate-x-1/2 z-[70] bg-[#18181D] text-[#D7FF00] px-4 py-2.5 rounded-full shadow-[0_12px_36px_rgba(0,0,0,0.75)] font-bold text-xs flex items-center gap-2 animate-feedback-pop max-w-[90vw] text-center"
        >
          <CheckCircle className="w-4 h-4 text-[#D7FF00] shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* STANDALONE PORTAL TOURNAMENT SHELL (Separate from main Scrim Hub nav) */}
      {['register', 'status', 'portal-tournament'].includes(activeTab) && (
        <div className="relative z-10 flex-1 w-full">
          <React.Suspense fallback={<div className="min-h-screen bg-black" />}>
            <PortalTournamentView
              supabase={supabase}
              scrims={scrims}
              currentUser={currentUser}
              authGateNode={renderAuthPortalBody({
                idPrefix: 'portal-auth',
                headingId: 'portal-auth-heading',
                subtitleDefault: 'Log masuk atau daftar akaun untuk menghantar pendaftaran & resit pasukan.'
              })}
              uploadMediaToSupabase={uploadMediaToSupabase}
              showToast={showToast}
              portalSection={portalSection}
              onChangePortalSection={(nextSection) => {
                setPortalSection(nextSection);
                if (nextSection === 'register' || nextSection === 'status') {
                  navigateToTab(nextSection);
                }
              }}
              onExitPortal={() => navigateToTab('playground')}
              canManageRegistrations={Boolean(currentUser && isApprovedPortalAdmin)}
              isMasterAdmin={isMasterAdmin}
              portalApprovalRecord={portalApprovalRecord}
              onRequestPortalAccess={handleRequestPortalAccess}
              authorizedScrims={portalAuthorizedScrims}
              onAutoSeedSession={handleAutoSeedSession}
              onSavePortalTournament={handleSavePortalTournament}
              onTogglePortalRegistration={handleTogglePortalRegistration}
              onOpenPortalQuickScore={handleOpenPortalQuickScore}
              renderQuickScorer={() => renderQuickScorerWorkspace()}
            />
          </React.Suspense>
        </div>
      )}

      {/* PC / DESKTOP FIXED LEFT VERCEL GEIST SIDEBAR NAVIGATION */}
      <aside
        aria-label="Desktop Sidebar Navigation"
        className={'vt-desktop-nav geist-sidebar hidden md:flex-col md:fixed md:top-2.5 md:bottom-2.5 md:left-2.5 md:z-40 md:w-[232px] lg:w-[248px] ' + (
          ['register', 'status', 'portal-tournament'].includes(activeTab) ? 'md:hidden' : 'md:flex'
        )}
      >
        {(() => {
          const getNavBtnClass = (isActive) =>
            'relative w-full flex items-center gap-2.5 px-2.5 py-1.5 min-h-[36px] rounded-[12px] text-[13px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00]/50 ' +
            (isActive
              ? 'um-nav-chip text-white font-medium'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] font-normal');

          const renderActiveRail = () => null;

          const primaryItems = [
            { id: 'playground', label: 'Home', Icon: Home, active: activeTab === 'playground' || activeTab === 'home' },
            { id: 'history', label: 'Rekod', Icon: Trophy, active: activeTab === 'history' || activeTab === 'leaderboard' },
            { id: 'teams', label: 'Teams', Icon: Users, active: activeTab === 'teams' || activeTab === 'database' },
            { id: 'admin', label: 'Portal Host', Icon: currentUser ? ShieldCheck : Lock, active: activeTab === 'admin' }
          ];

          const toolItems = [
            { id: 'scorer', label: 'Quick Scorer', Icon: Edit3, active: activeTab === 'scorer' },
            { id: 'scrim-data', label: 'Imbas Keputusan', Icon: currentUser ? Upload : Lock, active: activeTab === 'scrim-data' },
            { id: 'overlay-studio', label: 'Overlay Studio OBS', Icon: Layers, active: activeTab === 'overlay-studio' }
          ];

          const otherItems = [
            { id: 'hosts', label: 'Direktori Host', Icon: Award, active: activeTab === 'hosts' },
            { id: 'showcase', label: 'Content', Icon: Video, active: activeTab === 'showcase' }
          ];

          return (
            <div className="flex-1 min-h-0 flex flex-col relative">
              {/* Sidebar Top: Geist Brand Path & Workspace Switcher */}
              <div className="relative px-3 py-3 border-b border-white/[0.08] space-y-2.5 shrink-0">
                <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateToTab('playground')}
                  className="min-w-0 flex-1 flex items-center justify-between gap-2 px-1.5 py-1 rounded-md hover:bg-white/[0.04] transition-colors text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  title="Kembali ke Laman Utama"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src="/logo.png"
                      alt="RYKHOR Scrim Hub"
                      className="w-6 h-6 rounded-md object-cover shrink-0 border border-white/10"
                    />
                    <span className="text-zinc-600 text-xs font-mono select-none" aria-hidden="true">/</span>
                    <span className="text-[13px] font-semibold tracking-tight text-zinc-100 group-hover:text-white truncate">
                      scrimhub
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 px-1.5 py-0.5 rounded border border-white/[0.08] bg-white/[0.02] shrink-0">
                    ry.khor
                  </span>
                </button>
                {renderThemeToggle()}
                </div>

                {currentUser && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsOrgPopoverOpen(prev => !prev)}
                      aria-expanded={isOrgPopoverOpen}
                      aria-haspopup="dialog"
                      className="w-full px-2.5 py-1.5 rounded-md border border-white/[0.08] bg-[#111113] hover:bg-[#17171A] hover:border-white/[0.14] flex items-center justify-between gap-2 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                      title="Tukar atau urus akaun aktif"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="relative w-6 h-6 rounded-full bg-[#1C1C20] flex items-center justify-center overflow-hidden shrink-0 border border-white/10">
                          {profileAvatarUrl ? (
                            <img
                              src={profileAvatarUrl}
                              alt={primaryAccountName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] font-semibold text-[#D7FF00]">
                              {primaryAccountName.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full bg-emerald-400 ring-1 ring-[#0A0A0A]" />
                        </div>
                        <div className="min-w-0 text-left">
                          <span className="text-[12px] font-medium text-zinc-100 truncate block leading-tight">
                            {activeOrganizationName}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono truncate block leading-tight">
                            {adminHostedScrims.length} hosted
                          </span>
                        </div>
                      </div>
                      <ChevronDown
                        className={
                          'w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 shrink-0 transition-transform duration-200 ' +
                          (isOrgPopoverOpen ? 'rotate-180 text-white' : '')
                        }
                      />
                    </button>
                    {isOrgPopoverOpen && renderOrgPopoverCard('left-0 top-full mt-1.5 w-60 lg:w-64')}
                  </div>
                )}
              </div>

              {/* Sidebar Scrollable Navigation Sections */}
              <nav
                aria-label="Navigasi Utama PC"
                className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-2.5 py-3 space-y-4"
              >
                <div className="space-y-0.5">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">
                    Utama
                  </div>
                  {primaryItems.map(({ id, label, Icon, active }) => (
                    <button
                      key={id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => navigateToTab(id)}
                      className={getNavBtnClass(active)}
                    >
                      {renderActiveRail(active)}
                      <Icon className={'w-4 h-4 shrink-0 ' + (active ? 'text-[#D7FF00]' : 'text-zinc-500')} aria-hidden="true" />
                      <span className="truncate">{label}</span>
                      {id === 'history' && userPendingScrimCount > 0 && (
                        <span
                          title={`${userPendingScrimCount} scrim pending`}
                          aria-label={`${userPendingScrimCount} scrim pending`}
                          className="ml-auto inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/35 text-[10px] font-mono font-bold tabular-nums text-orange-400 shrink-0"
                        >
                          <span className="relative flex h-2 w-2" aria-hidden="true">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
                          </span>
                          <span>{userPendingScrimCount}</span>
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="space-y-0.5">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">
                    Alatan
                  </div>
                  {toolItems.map(({ id, label, Icon, active }) => (
                    <button
                      key={id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => navigateToTab(id)}
                      className={getNavBtnClass(active)}
                    >
                      {renderActiveRail(active)}
                      <Icon className={'w-4 h-4 shrink-0 ' + (active ? 'text-[#D7FF00]' : 'text-zinc-500')} aria-hidden="true" />
                      <span className="truncate">{label}</span>
                      {id === 'scrim-data' && ocrJob.isProcessing && (
                        <span
                          aria-live="polite"
                          aria-label={`Mengimbas ${ocrJob.progress}%`}
                          className="ml-auto inline-flex items-center gap-1.5 font-mono tabular-nums text-[11px] font-medium text-zinc-300 shrink-0"
                        >
                          <progress
                            aria-hidden="true"
                            className="loading-spinner"
                            style={{ '--size': '11px', '--thickness': '1.5px' }}
                          />
                          <span>{ocrJob.progress}%</span>
                        </span>
                      )}
                    </button>
                  ))}

                  {isMasterAdmin && (
                    <button
                      type="button"
                      onClick={() => setIsTeamManagerModalOpen(true)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 min-h-[34px] rounded-md text-[13px] text-[#D7FF00] hover:bg-white/[0.04] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      <Database className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Urus Pasukan &amp; Logo</span>
                    </button>
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">
                    Lain-lain
                  </div>
                  <button
                    type="button"
                    aria-current={['register', 'status', 'portal-tournament'].includes(activeTab) ? 'page' : undefined}
                    onClick={() => navigateToTab('register')}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 min-h-[34px] rounded-md text-[13px] text-[#D7FF00] hover:bg-white/[0.04] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Portal Tournament</span>
                  </button>
                  {otherItems.map(({ id, label, Icon, active }) => (
                    <button
                      key={id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => navigateToTab(id)}
                      className={getNavBtnClass(active)}
                    >
                      {renderActiveRail(active)}
                      <Icon className={'w-4 h-4 shrink-0 ' + (active ? 'text-[#D7FF00]' : 'text-zinc-500')} aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => handleOpenGuide(0)}
                    className={getNavBtnClass(false)}
                  >
                    <BookOpen className="w-4 h-4 shrink-0 text-zinc-500" aria-hidden="true" />
                    <span className="truncate">Slide Panduan</span>
                  </button>

                  <button
                    type="button"
                    aria-current={activeTab === 'about' ? 'page' : undefined}
                    onClick={() => navigateToTab('about')}
                    className={getNavBtnClass(activeTab === 'about')}
                  >
                    {renderActiveRail(activeTab === 'about')}
                    <Info className={'w-4 h-4 shrink-0 ' + (activeTab === 'about' ? 'text-[#D7FF00]' : 'text-zinc-500')} aria-hidden="true" />
                    <span className="truncate">About Scrim Hub</span>
                  </button>
                </div>
              </nav>

              {/* Sidebar Footer: Profile, Feedback & Auth Action */}
              <div className="p-2.5 border-t border-white/[0.08] space-y-0.5 shrink-0">
                <button
                  type="button"
                  aria-current={activeTab === 'profile' ? 'page' : undefined}
                  onClick={() => navigateToTab('profile')}
                  className={getNavBtnClass(activeTab === 'profile')}
                >
                  {renderActiveRail(activeTab === 'profile')}
                  <User className={'w-4 h-4 shrink-0 ' + (activeTab === 'profile' ? 'text-[#D7FF00]' : 'text-zinc-500')} aria-hidden="true" />
                  <span className="truncate">{currentUser ? primaryAccountName : 'Profile'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFeedbackModalOpen(true)}
                  className={getNavBtnClass(false)}
                >
                  <Bug className="w-4 h-4 shrink-0 text-zinc-500" aria-hidden="true" />
                  <span className="truncate">Feedback / Bug</span>
                </button>

                {canInstallPwa && (
                  <button
                    type="button"
                    onClick={handleInstallPwa}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 min-h-[34px] rounded-md text-[13px] text-[#D7FF00] hover:bg-[#D7FF00]/10 font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Install Web App</span>
                  </button>
                )}

                {currentUser ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 min-h-[34px] rounded-md text-[13px] text-rose-400 hover:bg-rose-500/10 font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/50"
                  >
                    <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Log Keluar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setIsRegisterMode(false);
                      setPendingCloudSync(false);
                      setIsAuthModalOpen(true);
                    }}
                    className="um-keycap-primary w-full mt-2 px-3 py-2 min-h-[36px] text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00]/60"
                  >
                    <LogIn className="w-3.5 h-3.5 text-zinc-950 stroke-[2.2]" aria-hidden="true" />
                    <span>Log Masuk</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </aside>

      {/* PERSISTENT BACKLIT WEBGL PETALED AURORA (Ignites cleanly behind primary cards per tab) */}
      {(() => {
        const base = TAB_AURORA_THEMES[activeTab] || TAB_AURORA_THEMES.home;
        const theme = (activeTab === 'teams' || activeTab === 'database') && teamMatrixFilterState?.category === 'TIER_3'
          ? { ...base, accentColor: '#FACC15' }
          : base;
        return (
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute top-0 left-0 right-0 md:left-[252px] lg:left-[268px] h-[620px] sm:h-[680px] lg:h-[720px] overflow-hidden z-0"
          >
            <AuroraPetalCanvas
              ignitionKey={theme.key}
              anchorX={theme.anchorX}
              anchorY={theme.anchorY}
              radius={theme.radius}
              primaryColor={theme.primaryColor}
              accentColor={theme.accentColor}
              intensity={theme.intensity}
            />
            <div className="home-hero-grid absolute inset-0" />
          </div>
        );
      })()}

      {/* MOBILE LOCKED HEADER BAR (Hidden on PC since desktop uses left SaaS sidebar) */}
      {!['register', 'status', 'portal-tournament'].includes(activeTab) && (activeTab === 'playground' || activeTab === 'home') && (
        <div className="md:hidden h-[70px]" aria-hidden="true" />
      )}
      <header style={{ '--open-delay': '0ms' }} className={`um-topbar fixed top-2 inset-x-2.5 z-40 px-3 pt-2 pb-2 ${isCardMorphSettled || homeMorphState || teamMorphState ? '' : 'animate-linear-open'} ${!['register', 'status', 'portal-tournament'].includes(activeTab) && (activeTab === 'playground' || activeTab === 'home') ? 'block md:hidden' : 'hidden'}`}>
        <div className="max-w-[1600px] mx-auto flex items-center justify-between relative">
          
          {/* TOP LEFT: Circular User Profile Avatar Button (when authenticated) or Brand Home Button */}
          <div className="flex items-center gap-2.5 z-10">
            {currentUser ? (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsProfileModalOpen(true)}
                  aria-label="Open Host Profile Drawer"
                  title="Profil Host & Ringkasan Sesi"
                  className="relative w-10 h-10 rounded-full bg-[#18181D] hover:bg-[#222229] flex items-center justify-center overflow-hidden transition-all active:scale-95 cursor-pointer group"
                >
                  {profileAvatarUrl ? (
                    <img
                      src={profileAvatarUrl}
                      alt={primaryAccountName}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <span className="text-xs font-black text-[#D7FF00] tracking-tight">
                      {primaryAccountName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span
                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#080808]"
                    title="Authenticated Session Active"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => navigateToTab('playground')}
                  className="hidden sm:flex flex-col text-left cursor-pointer group"
                  title="Kembali ke Laman Utama"
                >
                  <span className="text-sm font-black tracking-wide text-white group-hover:text-[#D7FF00] transition-colors leading-none">
                    RYKHOR
                  </span>
                  <span className="text-[11px] text-zinc-300 font-mono mt-1 leading-none">
                    Scrim Hub
                  </span>
                </button>
              </div>
            ) : (
              <div 
                onClick={() => navigateToTab('playground')}
                className="flex items-center gap-2.5 cursor-pointer select-none group"
                title="Kembali ke Laman Utama"
              >
                <img 
                  src="/logo.png" 
                  alt="RYKHOR Scrim Hub" 
                  className="w-9 h-9 rounded-full object-cover group-hover:scale-105 transition-transform" 
                />
                <div className="flex flex-col leading-none">
                  <span className="text-sm font-black tracking-wide text-white group-hover:text-[#D7FF00] transition-colors">
                    RYKHOR
                  </span>
                  <span className="text-[11px] text-zinc-300 font-mono mt-0.5">
                    Scrim Hub
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* TOP CENTER: Current Active Logged-In Account Selector (Small, Clean, Clickable with Floating Popover Card) */}
          {currentUser && (
            <div className="absolute left-1/2 -translate-x-1/2 z-30">
              <button
                type="button"
                onClick={() => setIsOrgPopoverOpen(prev => !prev)}
                aria-expanded={isOrgPopoverOpen}
                aria-haspopup="dialog"
                className="px-2 py-1 flex items-center gap-1.5 text-sm font-bold text-white hover:text-[#D7FF00] transition-colors active:scale-95 cursor-pointer max-w-[190px] sm:max-w-[240px]"
                title="Akaun Aktif Semasa"
              >
                <span className="truncate">{activeOrganizationName}</span>
                <ChevronDown
                  className={
                    'w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ' +
                    (isOrgPopoverOpen ? 'rotate-180 text-[#D7FF00]' : '')
                  }
                />
              </button>

              {/* Non-Intrusive Floating Popover Card (Shows Only Logged-In User Account) */}
              {isOrgPopoverOpen && renderOrgPopoverCard('left-1/2 -translate-x-1/2 top-full mt-2.5 w-64 sm:w-72')}
            </div>
          )}

          {/* TOP RIGHT: Desktop Navigation & Menu */}
          <div className="flex items-center gap-2 z-10">
            {renderThemeToggle()}
            <nav className="hidden md:flex space-x-1 glass-nav-liquid p-1 rounded-2xl text-xs font-semibold items-center">
              <button
                type="button"
                onClick={() => navigateToTab('playground')}
                title="Command Center (Home)"
                aria-label="Home"
                className={'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-all active:scale-95 cursor-pointer ' + (
                  activeTab === 'playground' || activeTab === 'home'
                    ? 'bg-zinc-800 text-[#D7FF00] font-black shadow-xs' 
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800/50'
                )}
              >
                <Home className="w-4 h-4"/>
                <span className="hidden xl:inline">Home</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('history')}
                title={userPendingScrimCount > 0 ? `Rekod Kejohanan (${userPendingScrimCount} Pending Scrim)` : 'Rekod Kejohanan & Live Leaderboard'}
                aria-label={userPendingScrimCount > 0 ? `Rekod Kejohanan (${userPendingScrimCount} pending scrim)` : 'Rekod Kejohanan'}
                className={'relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-all active:scale-95 cursor-pointer ' + (
                  activeTab === 'history' || activeTab === 'leaderboard'
                    ? 'bg-emerald-500/20 text-emerald-300 font-black' 
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800/50'
                )}
              >
                <span className="relative inline-flex">
                  <Trophy className="w-4 h-4 text-emerald-400" />
                  {userPendingScrimCount > 0 && (
                    <span className="xl:hidden absolute -top-1 -right-1 flex h-2 w-2" aria-hidden="true">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500 ring-1 ring-[#0E0E11]" />
                    </span>
                  )}
                </span>
                <span className="hidden xl:inline">Rekod</span>
                {userPendingScrimCount > 0 && (
                  <span className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-[10px] font-mono font-bold text-orange-400 leading-none">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500" aria-hidden="true" />
                    <span>{userPendingScrimCount}</span>
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('teams')}
                title="Team Matrix & Direktori Pasukan"
                aria-label="Team Matrix"
                className={'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-all active:scale-95 cursor-pointer ' + (
                  activeTab === 'teams'
                    ? 'bg-[#D7FF00]/20 text-[#D7FF00] font-black' 
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800/50'
                )}
              >
                <Users className="w-4 h-4 text-[#D7FF00]" />
                <span className="hidden xl:inline">Teams</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('admin')}
                title="Host Workspace & Portal Penganjur"
                aria-label="Host Portal"
                className={'flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl transition-all active:scale-95 cursor-pointer ' + (
                  activeTab === 'admin'
                    ? 'bg-[#D7FF00]/20 text-[#D7FF00] font-black' 
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800/50 font-bold'
                )}
              >
                {currentUser ? (
                  <ShieldCheck className="w-4 h-4 text-[#D7FF00]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-zinc-300" />
                )}
                <span>Host</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('profile')}
                title="Profil Akaun & Pengurusan"
                aria-label="Profile"
                className={'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-all active:scale-95 cursor-pointer ' + (
                  activeTab === 'profile'
                    ? 'bg-[#D7FF00]/20 text-[#D7FF00] font-black' 
                    : 'text-zinc-300 hover:text-white hover:bg-zinc-800/50'
                )}
              >
                <User className="w-4 h-4 text-[#D7FF00]" />
                <span className="hidden xl:inline">Profile</span>
              </button>
            </nav>

            {!currentUser && (
              <button
                type="button"
                onClick={() => {
                  setIsRegisterMode(false);
                  setPendingCloudSync(false);
                  setIsAuthModalOpen(true);
                }}
                className="um-keycap-primary px-4 py-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                title="Log masuk akaun penganjur"
              >
                <LogIn className="w-3.5 h-3.5 text-black stroke-[2.4]" />
                <span>Log Masuk</span>
              </button>
            )}

            {/* 3-Line Hamburger Menu Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsNavMenuOpen(!isNavMenuOpen)}
                className={'um-keycap w-11 h-11 rounded-full transition flex items-center justify-center cursor-pointer ' + (
                  isNavMenuOpen 
                    ? 'text-[#D7FF00]' 
                    : 'text-zinc-300 hover:text-white'
                )}
                title="Menu"
                aria-label="Navigation Menu"
                aria-expanded={isNavMenuOpen}
                aria-haspopup="menu"
              >
                <Menu className="w-4 h-4" />
              </button>

              {isNavMenuOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsNavMenuOpen(false)}
                  />
                  <div className="um-menu absolute right-0 mt-2.5 w-[min(17.5rem,calc(100vw-1.5rem))] z-50 origin-top-right animate-dropdown-reveal" role="menu" aria-label="Menu navigasi">
                    {isMasterAdmin && (
                      <div className="um-menu-group">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsNavMenuOpen(false);
                            setIsTeamManagerModalOpen(true);
                          }}
                          className="um-menu-item um-menu-item-accent"
                        >
                          Urus Pasukan &amp; Logo
                        </button>
                      </div>
                    )}
                    <div className="um-menu-group">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          navigateToTab('register');
                          setIsNavMenuOpen(false);
                        }}
                        className="um-menu-item um-menu-item-accent"
                      >
                        <ExternalLink className="w-4 h-4 shrink-0" />
                        <span>Portal Tournament</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          navigateToTab('overlay-studio');
                          setIsNavMenuOpen(false);
                        }}
                        className="um-menu-item um-menu-item-accent"
                      >
                        <Video className="w-4 h-4 shrink-0" />
                        <span>Overlay Studio OBS</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleOpenGuide(0)}
                        className="um-menu-item"
                      >
                        Slide Panduan App
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          navigateToTab('showcase');
                          setIsNavMenuOpen(false);
                        }}
                        className={'um-menu-item' + (activeTab === 'showcase' ? ' um-menu-item-active' : '')}
                      >
                        Content
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          navigateToTab('hosts');
                          setIsNavMenuOpen(false);
                        }}
                        className={'um-menu-item' + (activeTab === 'hosts' ? ' um-menu-item-active' : '')}
                      >
                        Direktori Host
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          navigateToTab('about');
                          setIsNavMenuOpen(false);
                        }}
                        className={'um-menu-item' + (activeTab === 'about' ? ' um-menu-item-active' : '')}
                      >
                        About Scrim Hub
                      </button>
                    </div>
                    <div className="um-menu-group">
                      {canInstallPwa && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsNavMenuOpen(false);
                            handleInstallPwa();
                          }}
                          className="um-menu-item um-menu-item-accent"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Install Web App</span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsFeedbackModalOpen(true);
                          setIsNavMenuOpen(false);
                        }}
                        className="um-menu-item"
                      >
                        Feedback / Report Bug
                      </button>
                      {currentUser && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsNavMenuOpen(false);
                            handleLogout();
                          }}
                          className="um-menu-item um-menu-item-danger"
                        >
                          Log Keluar Akaun
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

        </div>
      </header>

      {/* MAIN CONTAINER (Shifted right on md+ for Fixed Left Sidebar) */}
      <main style={{ '--open-delay': '90ms' }} className={`relative z-10 flex-1 w-full md:pl-[252px] lg:pl-[268px] ${['register', 'status', 'portal-tournament'].includes(activeTab) ? 'hidden' : ''} ${isCardMorphSettled || homeMorphState || teamMorphState ? '' : 'animate-linear-open'}`}>
        <div className="max-w-[1440px] w-full mx-auto px-3.5 sm:px-6 lg:px-10 xl:px-12 py-4 sm:py-6 pb-28 md:pb-10">
        <div
          ref={mainStageRef}
          tabIndex={-1}
          className={`tab-blur-stage relative focus:outline-none ${
            isCardMorphSettled || homeMorphState || teamMorphState
              ? 'ios-morph-freeze'
              : tabBlurStage === 'out'
              ? 'tab-blur-exiting'
              : activeTab === 'teams'
              ? 'animate-teams-enter'
              : activeTab === 'scorer' || activeTab === 'admin' || activeTab === 'scrim-data'
              ? 'animate-tab-bottom'
              : navDirection === 'backward'
              ? 'animate-tab-backward'
              : 'animate-tab-forward'
          }`}
        >

        {/* VIEW 0: AUTHENTICATION GUARD & BENTO-GRID COMMAND CENTER (ROOT ROUTE /) */}
        {(activeTab === 'playground' || activeTab === 'home' || Boolean(homeMorphState)) && (() => {
          // 1. LOADING SESSION STATE: Semantic Spinner & Frosted Glass Skeleton
          if (isAuthChecking) {
            return (
              <div className="max-w-xl md:max-w-full mx-auto space-y-4 pt-2 pb-6" aria-busy="true" aria-label="Memuatkan sesi">
                <div className="flex items-center justify-between px-1">
                  <div className="h-5 w-48 rounded-full bg-white/[0.06] animate-pulse" />
                  <div className="h-7 rounded-full glass-pill flex items-center gap-2 px-3">
                    <progress aria-label="Menyemak sesi" className="loading-spinner" style={{ '--size': '14px', '--thickness': '2px' }} />
                    <span className="text-[11px] font-mono text-zinc-300">Check sesi...</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-5">
                  <div className="col-span-2 lg:col-span-6 h-44 lg:h-96 rounded-3xl glass-panel animate-pulse p-6 flex flex-col justify-between">
                    <div className="h-6 w-40 rounded-full bg-white/[0.08]" />
                    <div className="space-y-2">
                      <div className="h-4 w-56 rounded-full bg-white/[0.06]" />
                      <div className="h-3 w-36 rounded-full bg-white/[0.04]" />
                    </div>
                  </div>
                  <div className="col-span-1 lg:col-span-3 h-72 lg:h-96 rounded-3xl glass-panel animate-pulse" />
                  <div className="col-span-1 lg:col-span-3 space-y-3.5 lg:space-y-5">
                    <div className="h-[137px] lg:h-[182px] rounded-3xl glass-panel animate-pulse" />
                    <div className="h-[137px] lg:h-[182px] rounded-3xl glass-panel animate-pulse" />
                  </div>
                </div>
              </div>
            );
          }

          // 2. BENTO-GRID COMMAND CENTER (Available for both Guests & Authenticated Users)
          const leadingTeam = validTeamList[0] || null;
          const topThreePreview = validTeamList.slice(0, 3);
          const tier3Leader = tier3RankedTeams[0] || null;
          const tier3TopThree = tier3RankedTeams.slice(0, 3);
          const desktopContendersSource = homeContendersCategory === 'TIER_3' ? tier3RankedTeams : validTeamList;
          const desktopContenders = desktopContendersSource.slice(0, 4);
          const desktopTopPoints = Math.max(
            homeContendersCategory === 'TIER_3'
              ? (desktopContenders[0]?.tier3Avg ?? desktopContenders[0]?.tier3Points ?? 1)
              : (desktopContenders[0]?.avgPts ?? desktopContenders[0]?.totalPoints ?? 1),
            1
          );
          const recentSessionsDock = scrims.slice(0, 3);

          const highestKillTeam = validTeamList.reduce((best, cur) => {
            const curAvg = cur.scrimResults?.length ? cur.totalKills / cur.scrimResults.length : 0;
            const bestAvg = best?.scrimResults?.length ? best.totalKills / best.scrimResults.length : 0;
            return curAvg > bestAvg ? cur : best;
          }, validTeamList[0] || null);
          const highestKillAvgVal = highestKillTeam?.scrimResults?.length
            ? (highestKillTeam.totalKills / highestKillTeam.scrimResults.length).toFixed(1)
            : '9.4';

          const tier3HighestKillTeam = tier3RankedTeams.reduce((best, cur) => {
            const curAvg = cur.tier3Events ? cur.tier3Kills / cur.tier3Events : 0;
            const bestAvg = best?.tier3Events ? best.tier3Kills / best.tier3Events : 0;
            return curAvg > bestAvg ? cur : best;
          }, tier3RankedTeams[0] || null);
          const tier3KillAvgVal = tier3HighestKillTeam?.tier3Events
            ? (tier3HighestKillTeam.tier3Kills / tier3HighestKillTeam.tier3Events).toFixed(1)
            : '0.0';

          const lastScannedRecord = scrims.find(
            s => s.created_by === 'public_ocr' || (s.description && s.description.toLowerCase().includes('ocr'))
          ) || scrims[0] || null;
          const lastScannedLabel = lastScannedRecord
            ? `${lastScannedRecord.title} • ${lastScannedRecord.date || 'Today'}`
            : 'Belum ada scan terkini';

          const quickScorerPreviewTitle =
            playgroundSession?.title && playgroundSession.title !== 'PUBG Mobile Scrim Season'
              ? playgroundSession.title
              : scrims[0]?.title || 'Sesi Pantas PMGC';

          const latestRekodSession = scrims[0] || null;
          const latestRekodTitle = latestRekodSession?.title || 'Belum ada sesi lagi';
          const latestRekodFinished = latestRekodSession ? Boolean(latestRekodSession.is_finished) : true;

          return renderMorphBgLayer(
            homeMorphState,
            <div className="max-w-xl md:max-w-full mx-auto space-y-4 sm:space-y-6 lg:space-y-7 pt-2 sm:pt-3 pb-6 md:pb-12 relative">
              
              {/* TIER 1: Authenticated Header OR Vercel-Inspired Guest Intro Showcase (!currentUser) */}
              {currentUser ? (
                <div
                  className="relative z-10 flex flex-wrap gap-3 px-1.5 md:px-1 py-2.5 sm:py-4 animate-home-tier items-center justify-between"
                  style={{ '--home-delay': '0ms' }}
                >
                  <div className="min-w-0">
                    <h1 className="text-lg sm:text-2xl md:text-3xl lg:text-4xl font-black text-white tracking-tight text-balance">
                      Selamat kembali, {activeOrganizationName}
                    </h1>
                    <p className="hidden md:block text-xs md:text-sm text-zinc-300 mt-1 text-pretty">
                      Urus rekod scrim, check prestasi team &amp; scan poster keputusan.
                    </p>
                  </div>

                  <div className="items-center gap-2 shrink-0 flex flex-wrap">
                    <div className="hidden lg:flex items-center gap-2">
                      <div className="px-3.5 py-2 rounded-full glass-pill text-xs font-mono font-bold text-zinc-200 flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-[#D7FF00]" />
                        <span><strong className="text-white">{validTeamList.length}</strong> Pasukan</span>
                      </div>
                      <div className="px-3.5 py-2 rounded-full glass-pill text-xs font-mono font-bold text-zinc-200 flex items-center gap-1.5">
                        <BarChart2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span><strong className="text-white">{scrims.length}</strong> Rekod</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateToTab('register')}
                      className="px-3.5 py-1.5 md:px-4 md:py-2 rounded-full bg-[#D7FF00] hover:bg-[#e5ff47] text-[11px] md:text-xs font-extrabold text-zinc-950 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 stroke-[2.2]" />
                      <span>Portal Tournament</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsProfileModalOpen(true)}
                      className="px-3 py-1.5 md:px-4 md:py-2 rounded-full glass-pill glass-tile-hover text-[11px] md:text-xs font-mono font-bold text-zinc-200 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#D7FF00]" />
                      <span>{adminHostedScrims.length} Hosted</span>
                    </button>
                  </div>
                </div>
              ) : (() => {
                const snippetTeams = topThreePreview.length > 0
                  ? topThreePreview
                  : [
                      { name: '52', tag: '52', totalPoints: 1585, totalKills: 1141, totalWWCD: 18 },
                      { name: 'VAMOS', tag: 'VMS', totalPoints: 1183, totalKills: 828, totalWWCD: 15 },
                      { name: 'MEC', tag: 'MEC', totalPoints: 1119, totalKills: 772, totalWWCD: 20 }
                    ];
                const singleScrimForSnippet = scrims.find(
                  (s) => Array.isArray(s?.matches) && s.matches.some((m) => Array.isArray(m?.results) && m.results.length > 0)
                ) || null;
                const quickScorerSnippetTitle = singleScrimForSnippet?.title || 'BEN Esports Scrim';
                const singleScrimRows = (() => {
                  if (!singleScrimForSnippet) {
                    return [
                      { name: 'BEN ESPORT', pp: 26, kills: 58, pts: 84 },
                      { name: '52', pp: 18, kills: 49, pts: 67 },
                      { name: 'MEC', pp: 22, kills: 44, pts: 66 }
                    ];
                  }
                  const map = new Map();
                  (singleScrimForSnippet.matches || []).forEach((m) => {
                    (m?.results || []).forEach((r) => {
                      const rawName = (r?.teamName || '').trim();
                      if (!rawName) return;
                      const key = rawName.toLowerCase();
                      const kills = Number(r.kills) || 0;
                      const pts = Number(r.totalPts) || 0;
                      const pp = r.placePts !== undefined && r.placePts !== null
                        ? (Number(r.placePts) || 0)
                        : Math.max(0, pts - kills);
                      const cur = map.get(key) || { name: rawName, pp: 0, kills: 0, pts: 0 };
                      cur.pp += pp;
                      cur.kills += kills;
                      cur.pts += pts;
                      map.set(key, cur);
                    });
                  });
                  return Array.from(map.values())
                    .sort((a, b) => b.pts - a.pts || b.kills - a.kills)
                    .slice(0, 3);
                })();
                const analyticsLeader = leadingTeam || {
                  name: '52',
                  tag: '52',
                  totalPoints: 1585,
                  totalKills: 1141,
                  totalWWCD: 18,
                  scrimResults: [
                    { scrimName: 'S9 F', date: '2026-07-16', kills: 78, points: 108 },
                    { scrimName: 'S10 A', date: '2026-08-19', kills: 99, points: 142 },
                    { scrimName: 'S10 F', date: '2026-08-21', kills: 84, points: 117 },
                    { scrimName: 'S12 F', date: '2026-10-28', kills: 95, points: 135 },
                    { scrimName: 'S13 A', date: '2026-11-20', kills: 102, points: 144 }
                  ]
                };
                const analyticsPts = Math.max(0, Number(analyticsLeader.totalPoints) || 0);
                const analyticsKills = Math.max(0, Number(analyticsLeader.totalKills) || 0);
                const analyticsPlace = Math.max(0, analyticsPts - analyticsKills);
                const analyticsKpPct = analyticsPts > 0 ? Math.round((analyticsKills / analyticsPts) * 100) : 70;
                const analyticsPpPct = Math.max(0, 100 - analyticsKpPct);
                const analyticsSeries = buildScrimTrendSeries(analyticsLeader.scrimResults || [], 8);
                const analyticsSpark = (() => {
                  const W = 230;
                  const H = 64;
                  const padX = 6;
                  const padY = 8;
                  const innerW = W - padX * 2;
                  const innerH = H - padY * 2;
                  const bottom = padY + innerH;
                  const list = analyticsSeries.items.length >= 2
                    ? analyticsSeries.items
                    : [
                        { kills: 60, pp: 24 },
                        { kills: 88, pp: 34 },
                        { kills: 74, pp: 30 },
                        { kills: 102, pp: 42 }
                      ];
                  const yMaxVal = Math.max(analyticsSeries.yMax || 10, ...list.map((d) => Math.max(d.kills, d.pp)), 10);
                  const getX = (i) => padX + (i / (list.length - 1)) * innerW;
                  const getY = (v) => bottom - (Math.max(0, v) / yMaxVal) * innerH;
                  const kPts = list.map((d, i) => ({ x: getX(i), y: getY(d.kills) }));
                  const pPts = list.map((d, i) => ({ x: getX(i), y: getY(d.pp) }));
                  const kSeg = computeSmoothBezierSegments(kPts, padY, bottom, 0.2);
                  const pSeg = computeSmoothBezierSegments(pPts, padY, bottom, 0.2);
                  return {
                    W,
                    H,
                    padY,
                    bottom,
                    kPath: buildSvgLinePath(kPts, kSeg),
                    pPath: buildSvgLinePath(pPts, pSeg),
                    kLast: kPts[kPts.length - 1],
                    pLast: pPts[pPts.length - 1]
                  };
                })();
                return (
                  <section
                    aria-label="Pengenalan ScrimHub"
                    className="relative z-10 px-1 pt-2 sm:pt-4 pb-2 sm:pb-4 space-y-6 sm:space-y-8 animate-home-tier"
                    style={{ '--home-delay': '0ms' }}
                  >
                    {/* Subtle atmospheric radial glow behind hero */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-10 left-1/4 w-72 sm:w-[460px] h-64 sm:h-80 rounded-full bg-white/[0.04] blur-3xl"
                    />

                    {/* Concise Vercel-Style Hero Intro */}
                    <div className="max-w-xl space-y-2 relative">
                      <h1 className="text-[27px] sm:text-4xl lg:text-[42px] font-semibold text-white tracking-[-0.03em] leading-[1.08] text-balance">
                        Urus markah scrim &amp; ranking pasukan dalam satu sistem
                      </h1>
                    </div>

                    {/* Reference Layout: Overlapping App Snippets (Left) + Bold/Muted Copy & Features (Right) */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center relative">
                      {/* LEFT: Layered Quick Scorer (Back) + Team Matrix (Front) Snippets */}
                      <div className="lg:col-span-7 relative">
                        {/* Back Window: Quick Scorer Single-Scrim Snippet */}
                        <div className="w-[84%] sm:w-[76%] rounded-xl border border-white/[0.08] bg-[#0B0B0D]/90 p-3.5 sm:p-4 select-none opacity-80">
                          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
                            <div className="flex items-center gap-1.5 min-w-0 text-xs truncate">
                              <span className="font-semibold text-white shrink-0">Quick Scorer</span>
                              <span className="text-zinc-600 shrink-0">|</span>
                              <span className="font-mono text-[11px] text-zinc-400 truncate">
                                {quickScorerSnippetTitle}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 font-mono text-[9px] text-zinc-400 shrink-0">
                              <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-white">Overall</span>
                            </div>
                          </div>

                          <div className="mt-2.5 space-y-1.5 font-mono tabular-nums text-[10px]">
                            <div className="grid grid-cols-12 text-zinc-500 px-1">
                              <span className="col-span-6">SQUAD</span>
                              <span className="col-span-2 text-right">PP</span>
                              <span className="col-span-2 text-right">KILL</span>
                              <span className="col-span-2 text-right">PTS</span>
                            </div>
                            {singleScrimRows.map((t, i) => (
                              <div
                                key={`qs_prev_${t.name}_${i}`}
                                className="grid grid-cols-12 items-center px-1.5 py-1 rounded bg-white/[0.02] text-zinc-300"
                              >
                                <span className="col-span-6 truncate font-sans font-medium">
                                  #{i + 1} {t.name}
                                </span>
                                <span className="col-span-2 text-right text-zinc-400">{t.pp}</span>
                                <span className="col-span-2 text-right text-zinc-300">{t.kills}</span>
                                <span className="col-span-2 text-right text-[#D7FF00] font-bold">{t.pts}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Front Overlapping Window: Team Matrix Snippet */}
                        <div className="relative -mt-14 sm:-mt-20 ml-auto w-[90%] sm:w-[82%] rounded-xl border border-white/[0.14] bg-[#0A0A0C]/95 backdrop-blur-md shadow-[0_24px_70px_rgba(0,0,0,0.92)] overflow-hidden">
                          {/* Window Top Chrome */}
                          <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-white/[0.015]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2 h-2 rounded-full bg-[#D7FF00] shrink-0" />
                              <span className="text-xs font-medium text-zinc-200 truncate">
                                Team Matrix
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigateToTab('teams')}
                              className="text-[11px] font-mono text-zinc-400 hover:text-white inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <span>Buka penuh</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>

                          {/* Matrix Header + Live Counters */}
                          <div className="p-3.5 sm:p-4 space-y-3">
                            <div className="flex items-baseline justify-between gap-2">
                              <div className="text-sm sm:text-base font-extrabold uppercase tracking-tight leading-none flex items-baseline gap-1.5">
                                <span className="font-team-matrix text-white">TEAM</span>
                                <span className="font-jetbrains text-[#D7FF00]">MATRIX</span>
                              </div>
                              <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                                {validTeamList.length} Team · {scrims.length} Sesi
                              </span>
                            </div>

                            {/* Live Top 3 Rows */}
                            <div className="rounded-lg border border-white/[0.08] bg-[#070709] divide-y divide-white/[0.08]">
                              {snippetTeams.map((team, idx) => (
                                <button
                                  key={`tm_prev_${team.name}_${idx}`}
                                  type="button"
                                  onClick={() => navigateToTab('teams')}
                                  className="w-full px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-white/[0.03] transition-colors text-left cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className={`font-mono tabular-nums text-[11px] font-bold w-4 shrink-0 ${
                                      idx === 0 ? 'text-[#D7FF00]' : idx === 1 ? 'text-zinc-200' : 'text-amber-300'
                                    }`}>
                                      #{idx + 1}
                                    </span>
                                    {team.logo_url ? (
                                      <img
                                        src={team.logo_url}
                                        alt=""
                                        className="w-5 h-5 rounded object-contain shrink-0"
                                      />
                                    ) : (
                                      <span className="w-5 h-5 rounded border border-white/[0.08] text-[9px] font-mono font-bold text-zinc-300 flex items-center justify-center shrink-0">
                                        {(team.tag || team.name.slice(0, 2)).toUpperCase()}
                                      </span>
                                    )}
                                    <span className="text-xs font-semibold text-white truncate">
                                      {team.name}
                                    </span>
                                  </div>
                                  <div className="font-mono tabular-nums text-[11px] shrink-0 flex items-center gap-2">
                                    <span className="text-zinc-500 hidden sm:inline">
                                      {team.totalPoints || 0}P · {team.scopedEvents || team.scrimResults?.length || 1}S
                                    </span>
                                    <span className={idx === 0 ? 'text-[#D7FF00] font-bold' : 'text-zinc-200 font-semibold'}>
                                      {team.avgPts !== undefined ? `${team.avgPts.toFixed(1)} AVG` : `${team.totalPoints || 0} PTS`}
                                    </span>
                                  </div>
                                </button>
                              ))}
                            </div>

                            {/* Bottom Quick Launch Strip (Vercel Prompt Box Inspired) */}
                            <div className="rounded-lg border border-white/[0.08] bg-[#0D0D10] p-1.5 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => navigateToTab('teams')}
                                className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-medium text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                              >
                                <Users className="w-3.5 h-3.5 text-[#D7FF00]" />
                                <span>Team Matrix</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => navigateToTab('scorer')}
                                className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-md bg-[#D7FF00] hover:bg-[#c2e600] text-[11px] font-bold text-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                              >
                                <span>Quick Scorer</span>
                                <ArrowRight className="w-3.5 h-3.5 text-black" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Lower Docked Card: Team Analytics Snippet */}
                        <div className="mt-3 rounded-xl border border-white/[0.1] bg-[#0A0A0C]/95 backdrop-blur-md overflow-hidden">
                          <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-white/[0.015]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-medium text-zinc-200 shrink-0">Team Analytics</span>
                              <span className="text-zinc-600 shrink-0">·</span>
                              <span className="text-xs font-semibold text-white truncate">{analyticsLeader.name}</span>
                              <span className="px-1.5 py-0.5 rounded border border-[#D7FF00]/25 bg-[#D7FF00]/[0.06] text-[#D7FF00] font-mono tabular-nums text-[10px] font-bold shrink-0">
                                #1
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setTeamStatsEventType('ALL');
                                handleSelectTeamStatsCategory('ALL');
                                navigateToTab('teams');
                                if (leadingTeam) {
                                  setSelectedTeamProfile(leadingTeam.name);
                                }
                              }}
                              className="text-[11px] font-mono text-zinc-400 hover:text-white inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                            >
                              <span>Analitik penuh</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
                            {/* Left: 3 KPIs + Elims vs PP Ratio */}
                            <div className="sm:col-span-6 p-3.5 flex flex-col justify-between gap-3">
                              <div className="grid grid-cols-3 divide-x divide-white/[0.08] pb-2.5 border-b border-white/[0.08] font-mono tabular-nums">
                                <div className="pr-2.5">
                                  <span className="text-[9px] uppercase text-zinc-500 block">PTS</span>
                                  <span className="text-sm font-bold text-[#D7FF00]">{analyticsPts}</span>
                                </div>
                                <div className="px-2.5">
                                  <span className="text-[9px] uppercase text-zinc-500 block">Elims</span>
                                  <span className="text-sm font-bold text-white">{analyticsKills}</span>
                                </div>
                                <div className="pl-2.5">
                                  <span className="text-[9px] uppercase text-zinc-500 block">WWCD</span>
                                  <span className="text-sm font-bold text-emerald-400">{analyticsLeader.totalWWCD || 0}</span>
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                                  <span className="text-zinc-500 uppercase">Gaya Main</span>
                                  <span>
                                    <span className="text-[#D7FF00]">Elims {analyticsKpPct}%</span>
                                    <span className="text-zinc-600"> · </span>
                                    <span className="text-emerald-400">PP {analyticsPpPct}%</span>
                                  </span>
                                </div>
                                <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden flex">
                                  <div
                                    style={{ width: `${Math.max(analyticsKpPct, 4)}%` }}
                                    className="h-full bg-[#D7FF00]"
                                    title={`Elims: ${analyticsKills} PTS`}
                                  />
                                  <div
                                    style={{ width: `${Math.max(analyticsPpPct, 4)}%` }}
                                    className="h-full bg-emerald-500"
                                    title={`Placement: ${analyticsPlace} PTS`}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Right: Smooth Dual-Line Elims vs PP Sparkline */}
                            <div className="sm:col-span-6 p-3.5 flex flex-col justify-between gap-1.5">
                              <div className="flex items-center justify-between text-[10px] font-mono">
                                <span className="text-zinc-400">Elims vs PP</span>
                                <div className="flex items-center gap-2.5">
                                  <span className="inline-flex items-center gap-1 text-[#D7FF00]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#D7FF00]" />
                                    Elims
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-teal-300">
                                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                                    PP
                                  </span>
                                </div>
                              </div>

                              <svg
                                viewBox={`0 0 ${analyticsSpark.W} ${analyticsSpark.H}`}
                                className="w-full h-14 overflow-visible"
                                aria-hidden="true"
                              >
                                <line x1="0" y1={analyticsSpark.padY} x2={analyticsSpark.W} y2={analyticsSpark.padY} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                                <line x1="0" y1={analyticsSpark.bottom} x2={analyticsSpark.W} y2={analyticsSpark.bottom} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                                <path d={analyticsSpark.pPath} fill="none" stroke="#2DD4BF" strokeWidth="1.75" strokeLinecap="round" />
                                <path d={analyticsSpark.kPath} fill="none" stroke="#D7FF00" strokeWidth="2" strokeLinecap="round" />
                                {analyticsSpark.pLast && (
                                  <circle cx={analyticsSpark.pLast.x} cy={analyticsSpark.pLast.y} r="2.5" fill="#2DD4BF" />
                                )}
                                {analyticsSpark.kLast && (
                                  <circle cx={analyticsSpark.kLast.x} cy={analyticsSpark.kLast.y} r="3" fill="#D7FF00" />
                                )}
                              </svg>

                              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500">
                                <span>Purata {analyticsSeries.avgKills} Elims · {analyticsSeries.avgPp} PP</span>
                                <span>{analyticsLeader.scrimResults?.length || 0} sesi</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* RIGHT: Editorial Intro Statement + Features List + Auth CTA */}
                      <div className="lg:col-span-5 space-y-5 px-0.5">
                        <p className="text-lg sm:text-xl font-medium tracking-tight leading-snug text-pretty">
                          <span className="text-white font-semibold">ScrimHub menyatukan penganjur</span>{' '}
                          <span className="text-zinc-400">
                            untuk kira markah Match, imbas poster AI dan rekod ranking pasukan PUBG Mobile.
                          </span>
                        </p>

                        <div className="space-y-1.5">
                          <span className="text-xs font-medium text-zinc-500 block">
                            Features
                          </span>
                          <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                            {[
                              { label: 'Portal Tournament & Daftar Sesi', tab: 'register' },
                              { label: 'Team Matrix Leaderboard', tab: 'teams' },
                              { label: 'Quick Scorer 5-Match', tab: 'scorer' },
                              { label: 'AI Poster OCR Scanner', tab: 'scrim-data' },
                              { label: 'Kad Story 9:16 & Analitik', tab: 'teams' }
                            ].map((feat) => (
                              <button
                                key={feat.label}
                                type="button"
                                onClick={() => navigateToTab(feat.tab)}
                                className="w-full py-2 flex items-center justify-between text-left text-xs sm:text-sm font-semibold text-white hover:text-[#D7FF00] transition-colors cursor-pointer group"
                              >
                                <span>{feat.label}</span>
                                <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-[#D7FF00] group-hover:translate-x-0.5 transition-all" />
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => navigateToTab('register')}
                            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] text-zinc-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer active:scale-[0.98]"
                          >
                            <ExternalLink className="w-3.5 h-3.5 stroke-[2.2]" />
                            <span>Portal Tournament</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsRegisterMode(true);
                              setIsAuthModalOpen(true);
                            }}
                            className="min-h-[40px] px-4 py-2 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold transition cursor-pointer active:scale-[0.98]"
                          >
                            Daftar Percuma
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsRegisterMode(false);
                              setIsAuthModalOpen(true);
                            }}
                            className="min-h-[40px] px-4 py-2 rounded-lg border border-white/[0.14] hover:border-white/[0.3] hover:bg-white/[0.04] text-white text-xs sm:text-sm font-medium transition cursor-pointer active:scale-[0.98]"
                          >
                            Log Masuk
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })()}

                {/* TIER 2: BENTO GRID LAYOUT (Mobile: 2-col intact | Desktop lg+: Wide 12-col Arena) */}
                <div className="grid grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-4 lg:gap-5">
                  
                  {/* CARD A: Focal Hero Card (Acid Lime Accent) — [Team Matrix + Tier 3 Rank Slide] */}
                  <div
                    role="button"
                    tabIndex={0}
                    data-vt-card="home-teams"
                    data-aurora-target="home"
                    data-hof-slide={homeHofSlide}
                    onClick={(e) => {
                      setTeamStatsEventType('ALL');
                      handleSelectTeamStatsCategory(homeHofSlide === 1 ? 'TIER_3' : 'ALL');
                      navigateToTab('teams', { sourceCardId: 'home-teams', sourceEl: e.currentTarget });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setTeamStatsEventType('ALL');
                        handleSelectTeamStatsCategory(homeHofSlide === 1 ? 'TIER_3' : 'ALL');
                        navigateToTab('teams', { sourceCardId: 'home-teams', sourceEl: e.currentTarget });
                      }
                    }}
                    onMouseEnter={() => setIsHomeHofInteracting(true)}
                    onMouseLeave={() => setIsHomeHofInteracting(false)}
                    onFocus={() => setIsHomeHofInteracting(true)}
                    onBlur={() => setIsHomeHofInteracting(false)}
                    style={{ '--home-delay': '80ms' }}
                    className="col-span-2 lg:col-span-6 lg:row-span-2 rounded-3xl p-5 sm:p-6 lg:p-7 home-card-lime hof-hero-card text-zinc-950 lg:hover:-translate-y-1 active:scale-[0.985] [&:has([data-hof-controls]:active)]:scale-100 cursor-pointer relative overflow-hidden group select-none flex flex-col justify-between animate-home-tier"
                  >
                    <div className="relative z-10 flex flex-col justify-between gap-3.5 lg:h-full">
                      {/* Top Row: Smooth Crossfading Section Label, Title & Reactive Trophy Icon */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="hof-crossfade-stack text-[11px] font-mono font-bold text-zinc-900 leading-tight">
                            <span
                              data-active={homeHofSlide === 0}
                              aria-hidden={homeHofSlide !== 0}
                              className="hof-crossfade-item block"
                            >
                              Semua Team
                            </span>
                            <span
                              data-active={homeHofSlide === 1}
                              aria-hidden={homeHofSlide !== 1}
                              className="hof-crossfade-item block"
                            >
                              Tier 3
                            </span>
                          </div>
                          <h2 className="text-2xl sm:text-3xl lg:text-4xl tracking-tight text-zinc-950 leading-none pt-0.5 flex items-baseline gap-2">
                            <span className="font-team-matrix font-extrabold uppercase">Team</span>
                            <span className="font-jetbrains font-extrabold uppercase tracking-tight">Matrix</span>
                          </h2>
                        </div>

                        <ArrowRight className="w-5 h-5 text-zinc-950 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1" />
                      </div>

                      {/* Slide Carousel Viewport (Composited Slide + Soft Depth Breath) */}
                      <div
                        role="region"
                        aria-roledescription="carousel"
                        aria-label="Ringkasan Team Matrix dan Tier 3"
                        className="overflow-hidden rounded-2xl"
                      >
                        <div
                          className="hof-slide-track"
                          style={{ transform: `translate3d(-${homeHofSlide * 100}%, 0, 0)` }}
                        >
                          {/* SLIDE 1: OVERALL RANKING (SEMUA) */}
                          <div
                            role="group"
                            aria-roledescription="slide"
                            aria-label="1 of 2"
                            data-active={homeHofSlide === 0}
                            inert={homeHofSlide !== 0 ? true : undefined}
                            className="hof-slide-panel space-y-3"
                          >
                            <div className="grid grid-cols-2 gap-2.5 lg:gap-3 pt-1">
                              <div className="hof-stat-tile home-card-lime-tile rounded-2xl p-3 lg:p-3.5">
                                <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-zinc-800 block">
                                  #1 Leading Clan
                                </span>
                                <div className="flex items-baseline justify-between gap-1 mt-0.5">
                                  <span className="text-sm sm:text-base lg:text-lg font-black text-zinc-950 truncate">
                                    {leadingTeam ? leadingTeam.name : 'Geek Fam'}
                                  </span>
                                  <span className="text-xs font-mono font-black text-zinc-950 shrink-0">
                                    {leadingTeam ? `${leadingTeam.totalPoints} PTS` : '148 PTS'}
                                  </span>
                                </div>
                              </div>

                              <div className="hof-stat-tile home-card-lime-tile rounded-2xl p-3 lg:p-3.5">
                                <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-zinc-800 block">
                                  Elim Avg • WWCD Streak
                                </span>
                                <div className="flex items-baseline justify-between gap-1 mt-0.5">
                                  <span className="text-sm sm:text-base lg:text-lg font-black text-zinc-950 font-mono">
                                    {highestKillAvgVal} Elims
                                  </span>
                                  <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-full bg-zinc-950 text-white shrink-0">
                                    {leadingTeam ? `${leadingTeam.totalWWCD} WWCD` : '4 WWCD'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {topThreePreview.length > 0 && (
                              <div className="hof-stat-tile hof-podium-strip hidden lg:flex flex-col gap-2 pt-0.5">
                                <div className="flex items-center justify-between text-[10px] font-mono font-black uppercase tracking-wider text-zinc-900 px-0.5">
                                  <span>Live Podium Top 3 • Semua</span>
                                  <span className="inline-flex items-center gap-1 text-zinc-950 group-hover:translate-x-1 transition-transform">
                                    <span>Buka Leaderboard</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2.5">
                                  {topThreePreview.map((team, idx) => (
                                    <div
                                      key={team.name}
                                      className="rounded-xl home-card-lime-tile px-3 py-2 flex items-center gap-2 min-w-0"
                                    >
                                      <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-mono font-black shrink-0 ${
                                        idx === 0 ? 'bg-zinc-950 text-[#D7FF00]' : 'bg-zinc-950 text-white'
                                      }`}>
                                        #{idx + 1}
                                      </span>
                                      {team.logo_url && (
                                        <img
                                          src={team.logo_url}
                                          alt=""
                                          className="w-6 h-6 rounded-lg object-cover shrink-0 bg-zinc-950"
                                        />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-black text-zinc-950 truncate leading-tight">
                                          {team.name}
                                        </div>
                                        <div className="text-[10px] font-mono font-bold text-zinc-800 leading-tight">
                                          {team.totalPoints} PTS • {team.totalWWCD}W
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* SLIDE 2: TIER 3 (AMATEUR) RANKING SPOTLIGHT */}
                          <div
                            role="group"
                            aria-roledescription="slide"
                            aria-label="2 of 2"
                            data-active={homeHofSlide === 1}
                            inert={homeHofSlide !== 1 ? true : undefined}
                            className="hof-slide-panel space-y-3"
                          >
                            <div className="grid grid-cols-2 gap-2.5 lg:gap-3 pt-1">
                              <div className="hof-stat-tile home-card-lime-tile rounded-2xl p-3 lg:p-3.5">
                                <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-zinc-800 block">
                                  #1 Tier 3 Leader
                                </span>
                                <div className="flex items-baseline justify-between gap-1 mt-0.5">
                                  <span className="text-sm sm:text-base lg:text-lg font-black text-zinc-950 truncate">
                                    {tier3Leader ? tier3Leader.name : 'Belum ada rekod'}
                                  </span>
                                  <span className="text-xs font-mono font-black text-zinc-950 shrink-0">
                                    {tier3Leader ? `${tier3Leader.tier3Points} PTS` : 'Tier 3'}
                                  </span>
                                </div>
                              </div>

                              <div className="hof-stat-tile home-card-lime-tile rounded-2xl p-3 lg:p-3.5">
                                <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-zinc-800 block">
                                  Tier 3 Elim Avg • Aktif
                                </span>
                                <div className="flex items-baseline justify-between gap-1 mt-0.5">
                                  <span className="text-sm sm:text-base lg:text-lg font-black text-zinc-950 font-mono">
                                    {tier3KillAvgVal} Elims
                                  </span>
                                  <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-full bg-zinc-950 text-white shrink-0">
                                    {tier3Leader ? `${tier3RankedTeams.length} Team` : 'Amateur'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {tier3TopThree.length > 0 ? (
                              <div className="hof-stat-tile hof-podium-strip hidden lg:flex flex-col gap-2 pt-0.5">
                                <div className="flex items-center justify-between text-[10px] font-mono font-black uppercase tracking-wider text-zinc-900 px-0.5">
                                  <span>Podium Top 3 • Tier 3 (Amateur)</span>
                                  <span className="inline-flex items-center gap-1 text-zinc-950 group-hover:translate-x-1 transition-transform">
                                    <span>Buka Rank Tier 3</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2.5">
                                  {tier3TopThree.map((team, idx) => (
                                    <div
                                      key={`t3_${team.name}`}
                                      className="rounded-xl home-card-lime-tile px-3 py-2 flex items-center gap-2 min-w-0"
                                    >
                                      <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-mono font-black shrink-0 ${
                                        idx === 0 ? 'bg-zinc-950 text-[#D7FF00]' : 'bg-zinc-950 text-white'
                                      }`}>
                                        #{idx + 1}
                                      </span>
                                      {team.logo_url && (
                                        <img
                                          src={team.logo_url}
                                          alt=""
                                          className="w-6 h-6 rounded-lg object-cover shrink-0 bg-zinc-950"
                                        />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-black text-zinc-950 truncate leading-tight">
                                          {team.name}
                                        </div>
                                        <div className="text-[10px] font-mono font-bold text-zinc-800 leading-tight">
                                          {team.tier3Points} PTS • {team.tier3WWCD}W
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <div className="hof-stat-tile hof-podium-strip hidden lg:flex items-center justify-between rounded-xl home-card-lime-tile px-3.5 py-2.5 text-xs font-bold text-zinc-950">
                                <span>Rekod Tier 3 akan keluar kat sini lepas match disimpan.</span>
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase text-zinc-950 shrink-0">
                                  <span>Buka Tier 3</span>
                                  <ArrowRight className="w-3 h-3" />
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Bottom Slide Switcher Bar + Crossfading Teaser + Sliding Toggle Control */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                        <div className="hof-crossfade-stack text-[10px] font-mono font-bold text-zinc-900 min-w-0 flex-1">
                          <span
                            data-active={homeHofSlide === 0}
                            aria-hidden={homeHofSlide !== 0}
                            className="hof-crossfade-item truncate block"
                          >
                            {tier3Leader
                              ? `Tier 3 #1: ${tier3Leader.name} (${tier3Leader.tier3Points} PTS)`
                              : 'Tap untuk buka Leaderboard penuh'}
                          </span>
                          <span
                            data-active={homeHofSlide === 1}
                            aria-hidden={homeHofSlide !== 1}
                            className="hof-crossfade-item truncate block"
                          >
                            {tier3TopThree.length > 1
                              ? `#2 ${tier3TopThree[1].name} • #3 ${tier3TopThree[2]?.name || '-'}`
                              : 'Tap untuk buka Ranking Tier 3'}
                          </span>
                        </div>

                        <div
                          data-hof-controls
                          className="flex items-center gap-1 bg-zinc-950 rounded-full p-0.5 touch-manipulation shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative grid grid-cols-2 items-center rounded-full">
                            <span
                              aria-hidden="true"
                              className="hof-toggle-thumb pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-full bg-[#D7FF00]"
                              style={{ transform: `translate3d(${homeHofSlide * 100}%, 0, 0)` }}
                            />
                            <button
                              type="button"
                              onClick={() => setHomeHofSlide(0)}
                              aria-label="Paparan Semua Ranking"
                              aria-current={homeHofSlide === 0 ? 'true' : undefined}
                              className={`relative z-10 px-2.5 py-1 rounded-full text-[10px] font-mono font-black transition-colors duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00] active:scale-95 touch-manipulation text-center ${
                                homeHofSlide === 0 ? 'text-zinc-950' : 'text-zinc-300 hover:text-white'
                              }`}
                            >
                              Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => setHomeHofSlide(1)}
                              aria-label="Paparan Ranking Tier 3"
                              aria-current={homeHofSlide === 1 ? 'true' : undefined}
                              className={`relative z-10 px-2.5 py-1 rounded-full text-[10px] font-mono font-black transition-colors duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00] active:scale-95 touch-manipulation text-center ${
                                homeHofSlide === 1 ? 'text-zinc-950' : 'text-zinc-300 hover:text-white'
                              }`}
                            >
                              Tier 3
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsHomeHofPaused((prev) => !prev)}
                            aria-label={isHomeHofPaused ? 'Mainkan slaid' : 'Jeda slaid'}
                            title={isHomeHofPaused ? 'Mainkan slaid automatik' : 'Jeda slaid automatik'}
                            className="w-6 h-6 rounded-full bg-zinc-800 hover:bg-[#D7FF00] hover:text-zinc-950 text-white flex items-center justify-center transition duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00] active:scale-90 touch-manipulation"
                          >
                            {isHomeHofPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* CARD B: Left Tall Card (Bright Pink) — [Results Scanner] */}
                  <div
                    role="button"
                    tabIndex={0}
                    data-vt-card="home-scrim-data"
                    onClick={(e) => navigateToTab('scrim-data', { sourceCardId: 'home-scrim-data', sourceEl: e.currentTarget })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigateToTab('scrim-data', { sourceCardId: 'home-scrim-data', sourceEl: e.currentTarget });
                      }
                    }}
                    style={{ '--home-delay': '160ms' }}
                    className="col-span-1 row-span-2 lg:col-span-3 lg:row-span-2 rounded-3xl p-5 lg:p-6 home-card-pink text-zinc-950 lg:hover:-translate-y-1 active:scale-[0.98] transition-[transform,background-color] duration-200 cursor-pointer flex flex-col justify-between relative overflow-hidden group select-none min-h-[290px] sm:min-h-[320px] lg:min-h-[380px] animate-home-tier"
                  >
                    {/* Top Icon */}
                    <div className="flex items-center justify-between gap-2 relative z-10">
                      <div className="w-11 h-11 rounded-2xl bg-[#EE7EB1] text-zinc-950 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Upload className="w-5 h-5 stroke-[2]" />
                      </div>
                      {ocrJob.isProcessing ? (
                        <span
                          aria-live="polite"
                          aria-label={`Mengimbas ${ocrJob.progress}%`}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-zinc-950 text-white font-mono tabular-nums text-[11px] font-semibold"
                        >
                          <progress
                            aria-hidden="true"
                            className="loading-spinner"
                            style={{ '--size': '10px', '--thickness': '1.5px' }}
                          />
                          <span>{ocrJob.progress}%</span>
                        </span>
                      ) : (
                        <ArrowRight className="w-4 h-4 text-zinc-950 group-hover:translate-x-0.5 transition-transform" />
                      )}
                    </div>

                    {/* Specific Capability Summary */}
                    <div className="my-auto py-4 relative z-10">
                      <p className="text-xs font-semibold text-zinc-900 leading-relaxed text-pretty">
                        Upload poster untuk extract &amp; check markah.
                      </p>
                    </div>

                    {/* Bottom Title & Last Scanned History */}
                    <div className="space-y-1.5 relative z-10">
                      <h2 className="text-xl sm:text-2xl font-black tracking-tight text-zinc-950 leading-tight text-balance">
                        Imbas Keputusan
                      </h2>
                      <p className="text-[11px] font-medium text-zinc-900 leading-snug line-clamp-2">
                        Terkini: <strong className="text-zinc-950 font-bold">{lastScannedLabel}</strong>
                      </p>
                    </div>
                  </div>

                  {/* CARD C: Top-Right Card (Bright Sky Blue) — [Quick Scorer] */}
                  <div
                    role="button"
                    tabIndex={0}
                    data-vt-card="home-scorer"
                    onClick={(e) => navigateToTab('scorer', { sourceCardId: 'home-scorer', sourceEl: e.currentTarget })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigateToTab('scorer', { sourceCardId: 'home-scorer', sourceEl: e.currentTarget });
                      }
                    }}
                    style={{ '--home-delay': '230ms' }}
                    className="col-span-1 lg:col-span-3 lg:row-span-1 rounded-3xl p-4 sm:p-5 lg:p-6 home-card-blue text-zinc-950 lg:hover:-translate-y-1 active:scale-[0.98] transition-[transform,background-color] duration-200 cursor-pointer flex flex-col justify-between relative overflow-hidden group select-none min-h-[140px] sm:min-h-[152px] lg:min-h-[180px] animate-home-tier"
                  >
                    <div className="flex items-center justify-between gap-2 relative z-10">
                      <div className="w-10 h-10 rounded-2xl bg-[#6EAEF2] text-zinc-950 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Edit3 className="w-4 h-4 stroke-[2]" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-zinc-950 group-hover:translate-x-0.5 transition-transform" />
                    </div>

                    <div className="space-y-1 pt-3 relative z-10">
                      <h2 className="text-base sm:text-lg lg:text-xl font-black tracking-tight text-zinc-950 leading-tight text-balance">
                        Quick Scorer
                      </h2>
                      <p className="text-[11px] font-semibold text-zinc-900 truncate">
                        {quickScorerPreviewTitle}
                      </p>
                    </div>
                  </div>

                  {/* CARD D: Bottom-Right Card (Bright Mint Emerald) — [Rekod / Match Logs] */}
                  <div
                    role="button"
                    tabIndex={0}
                    data-vt-card="home-history"
                    onClick={(e) => navigateToTab('history', { sourceCardId: 'home-history', sourceEl: e.currentTarget })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigateToTab('history', { sourceCardId: 'home-history', sourceEl: e.currentTarget });
                      }
                    }}
                    style={{ '--home-delay': '300ms' }}
                    className="col-span-1 lg:col-span-3 lg:row-span-1 rounded-3xl p-4 sm:p-5 lg:p-6 home-card-emerald text-zinc-950 lg:hover:-translate-y-1 active:scale-[0.98] transition-[transform,background-color] duration-200 cursor-pointer flex flex-col justify-between relative overflow-hidden group select-none min-h-[140px] sm:min-h-[152px] lg:min-h-[180px] animate-home-tier"
                  >
                    <div className="flex items-center justify-between gap-2 relative z-10">
                      <div className="w-10 h-10 rounded-2xl bg-[#61CF8B] text-zinc-950 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Clock className="w-4 h-4 stroke-[2]" />
                      </div>

                      {latestRekodSession && (
                        latestRekodFinished ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-950 text-white text-[10px] font-mono font-bold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>Selesai</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-950 text-white text-[10px] font-mono font-bold">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                            <span>Live</span>
                          </span>
                        )
                      )}
                    </div>

                    <div className="space-y-1 pt-3 relative z-10">
                      <h2 className="text-base sm:text-lg lg:text-xl font-black tracking-tight text-zinc-950 leading-tight text-balance">
                        Rekod Kejohanan
                      </h2>
                      <p className="text-[11px] font-semibold text-zinc-900 truncate">
                        {latestRekodTitle}
                      </p>
                    </div>
                  </div>

                </div>

                {/* TIER 3: DESKTOP IMMERSIVE LIVE ARENA DOCK (Vercel Hairline Panels — Zero Card-in-Card) */}
                <div
                  className="hidden lg:grid lg:grid-cols-12 lg:gap-5 animate-home-tier"
                  style={{ '--home-delay': '370ms' }}
                >
                  {/* Left: Top Contenders Live Standings */}
                  <div className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                          {homeContendersCategory === 'TIER_3' ? 'Top Contenders · Tier 3' : 'Top Contenders Semasa'}
                        </h3>
                        <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                          Tap nama team untuk tengok rekod &amp; graf
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-white/[0.02] p-0.5">
                          <button
                            type="button"
                            onClick={() => setHomeContendersCategory('ALL')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                              homeContendersCategory === 'ALL'
                                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            Semua
                          </button>
                          <button
                            type="button"
                            onClick={() => setHomeContendersCategory('TIER_3')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                              homeContendersCategory === 'TIER_3'
                                ? 'bg-amber-400 text-zinc-950 font-semibold'
                                : 'text-amber-300/80 hover:text-amber-200'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            <span>Tier 3</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setTeamStatsEventType('ALL');
                            handleSelectTeamStatsCategory(homeContendersCategory);
                            navigateToTab('teams');
                          }}
                          className="h-8 px-3 rounded-lg border border-white/[0.1] hover:border-white/[0.22] hover:bg-white/[0.04] text-xs font-medium text-zinc-200 hover:text-white flex items-center gap-1.5 transition cursor-pointer shrink-0"
                        >
                          <span>Team Matrix</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isDataLoading && desktopContenders.length === 0 ? (
                      <div className="divide-y divide-white/[0.06]" aria-busy="true" aria-label="Memuatkan kedudukan pasukan">
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="px-5 py-3.5 flex items-center gap-3.5 animate-pulse">
                            <div className="w-5 h-4 rounded bg-white/[0.08] shrink-0" />
                            <div className="w-7 h-7 rounded-md bg-white/[0.06] shrink-0" />
                            <div className="flex-1 space-y-2">
                              <div className="h-3.5 w-36 rounded bg-white/[0.08]" />
                              <div className="h-1.5 w-48 rounded bg-white/[0.05]" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : desktopContenders.length > 0 ? (
                      <div className="divide-y divide-white/[0.06] flex-1">
                        {desktopContenders.map((team, idx) => {
                          const pts = homeContendersCategory === 'TIER_3' ? team.tier3Points : team.totalPoints;
                          const avgScore = homeContendersCategory === 'TIER_3'
                            ? (team.tier3Avg ?? team.tier3Points)
                            : (team.avgPts ?? team.totalPoints);
                          const kills = homeContendersCategory === 'TIER_3' ? team.tier3Kills : team.totalKills;
                          const wwcd = homeContendersCategory === 'TIER_3' ? team.tier3WWCD : team.totalWWCD;
                          const tier3Info = homeContendersCategory === 'ALL' ? tier3RankByTeam.get(team.name) : null;
                          const pct = Math.max(12, Math.round((avgScore / desktopTopPoints) * 100));
                          return (
                            <button
                              key={`${homeContendersCategory}_${team.name}`}
                              type="button"
                              onClick={() => {
                                setTeamStatsEventType('ALL');
                                handleSelectTeamStatsCategory(homeContendersCategory);
                                navigateToTab('teams');
                                setSelectedTeamProfile(team.name);
                              }}
                              className="w-full text-left px-5 py-3.5 hover:bg-white/[0.03] flex items-center gap-3.5 transition-colors cursor-pointer group"
                            >
                              <span
                                className={`w-6 font-mono tabular-nums font-bold text-xs shrink-0 ${
                                  idx === 0
                                    ? (homeContendersCategory === 'TIER_3' ? 'text-amber-300' : 'text-[#D7FF00]')
                                    : idx === 1
                                    ? 'text-zinc-200'
                                    : idx === 2
                                    ? 'text-amber-400'
                                    : 'text-zinc-500'
                                }`}
                              >
                                #{idx + 1}
                              </span>

                              {team.logo_url ? (
                                <img
                                  src={team.logo_url}
                                  alt=""
                                  className="w-7 h-7 rounded-md object-contain shrink-0"
                                />
                              ) : (
                                <span className="w-7 h-7 rounded-md border border-white/[0.08] text-zinc-300 font-mono font-bold text-[10px] flex items-center justify-center shrink-0">
                                  {(team.tag || team.name.slice(0, 3)).toUpperCase()}
                                </span>
                              )}

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[13px] font-semibold text-white truncate group-hover:text-[#D7FF00] transition-colors">
                                      {team.name}
                                    </span>
                                    {team.tag && (
                                      <span className="text-[10px] font-mono font-semibold text-zinc-500 shrink-0">
                                        {team.tag}
                                      </span>
                                    )}
                                    {tier3Info && (
                                      <span className="text-[10px] font-mono font-semibold text-amber-300/90 shrink-0">
                                        T3 #{tier3Info.tier3Rank}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2.5 sm:gap-3 text-xs font-mono tabular-nums shrink-0">
                                    <span className="text-zinc-500 hidden sm:inline">{kills}E · {wwcd}W</span>
                                    <span className="text-zinc-400">{pts}P</span>
                                    <span className={`${homeContendersCategory === 'TIER_3' ? 'text-amber-300' : 'text-[#D7FF00]'} font-bold`}>
                                      {Number(avgScore).toFixed(1)} AVG
                                    </span>
                                  </div>
                                </div>

                                <div className="w-full h-1 rounded-full bg-white/[0.06] overflow-hidden">
                                  <div
                                    style={{ width: `${pct}%` }}
                                    className={`h-full rounded-full transition-all duration-500 ${
                                      idx === 0
                                        ? (homeContendersCategory === 'TIER_3' ? 'bg-amber-400' : 'bg-[#D7FF00]')
                                        : 'bg-zinc-600 group-hover:bg-zinc-400'
                                    }`}
                                  />
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-12 text-center text-xs text-zinc-500">
                        {homeContendersCategory === 'TIER_3'
                          ? 'Belum ada rekod Tier 3 lagi.'
                          : 'Belum ada data ranking team lagi.'}
                      </div>
                    )}
                  </div>

                  {/* Right: Recent Sessions & Quick Portal Actions */}
                  <div className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden flex flex-col justify-between">
                    <div className="flex-1 flex flex-col">
                      <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                            Arkib Sesi Terkini
                          </h3>
                          <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                            Tap sesi untuk tengok scoreboard penuh
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigateToTab('history')}
                          className="h-8 px-3 rounded-lg border border-white/[0.1] hover:border-white/[0.22] hover:bg-white/[0.04] text-xs font-medium text-emerald-300 hover:text-emerald-200 flex items-center gap-1.5 transition cursor-pointer shrink-0"
                        >
                          <span>Semua Rekod</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {isDataLoading && recentSessionsDock.length === 0 ? (
                        <div className="divide-y divide-white/[0.06]" aria-busy="true" aria-label="Memuatkan arkib sesi">
                          {[0, 1, 2].map((i) => (
                            <div key={i} className="px-5 py-3.5 flex items-center gap-3 animate-pulse">
                              <div className="w-7 h-7 rounded-md bg-white/[0.07] shrink-0" />
                              <div className="flex-1 space-y-1.5">
                                <div className="h-3.5 w-40 rounded bg-white/[0.08]" />
                                <div className="h-2.5 w-24 rounded bg-white/[0.05]" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : recentSessionsDock.length > 0 ? (
                        <div className="divide-y divide-white/[0.06]">
                          {recentSessionsDock.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setInspectedScrim(s)}
                              className="w-full text-left px-5 py-3.5 hover:bg-white/[0.03] flex items-center justify-between gap-3 transition-colors cursor-pointer group"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {s.logo_url ? (
                                  <img
                                    src={s.logo_url}
                                    alt=""
                                    className="w-7 h-7 rounded-md object-cover shrink-0"
                                  />
                                ) : (
                                  <span className="w-7 h-7 rounded-md border border-white/[0.08] text-[#D7FF00] font-mono font-bold text-[10px] flex items-center justify-center shrink-0">
                                    {s.event_type === 'Tour' ? 'TR' : 'SC'}
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <div className="text-[13px] font-semibold text-white truncate group-hover:text-[#D7FF00] transition-colors">
                                    {s.title}
                                  </div>
                                  <div className="flex items-center gap-2 text-[11px] text-zinc-500 font-mono">
                                    <span>{s.date || 'Tarikh -'}</span>
                                    <span>·</span>
                                    <span>{s.matches?.length || s.total_matches || 1} Match</span>
                                  </div>
                                </div>
                              </div>

                              <span
                                className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-medium shrink-0 ${
                                  s.is_finished ? 'text-emerald-400' : 'text-amber-300'
                                }`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${s.is_finished ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                                <span>{s.is_finished ? 'Selesai' : 'Live'}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="py-12 text-center text-xs text-zinc-500">
                          Belum ada rekod sesi terkini.
                        </div>
                      )}
                    </div>

                    {/* Flush Vercel Split Footer Shortcuts */}
                    <div className="grid grid-cols-2 divide-x divide-white/[0.08] border-t border-white/[0.08] bg-white/[0.015]">
                      <button
                        type="button"
                        onClick={() => navigateToTab('scrim-data')}
                        className="py-3 px-4 hover:bg-white/[0.04] text-pink-300 hover:text-pink-200 text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {ocrJob.isProcessing && (
                          <progress
                            aria-hidden="true"
                            className="loading-spinner"
                            style={{ '--size': '11px', '--thickness': '1.5px' }}
                          />
                        )}
                        <span>Scan Poster AI</span>
                        {ocrJob.isProcessing && (
                          <span className="font-mono tabular-nums text-[11px] text-white">{ocrJob.progress}%</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToTab('admin')}
                        className="py-3 px-4 hover:bg-white/[0.04] text-[#D7FF00] text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Portal Host</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          // NOTA: Paparan legacy guest landing view (Card slider, FAQ dsb.) kini telah diasingkan
          // ke dalam komponen `LegacyGuestLandingView.jsx` dan sedia untuk dipanggil bila-bila masa.
        })()}

        {/* NOTA: Quick Scorer kini telah dinaiktaraf sepenuhnya menggunakan enjin Admin Scorer */}

        {/* VIEW 1: TEAM STATS (TEAM MATRIX - REFERENCE DIAL & SUMMARY LAYOUT) */}
        {(activeTab === 'teams' || homeMorphState?.targetTab === 'teams') && (() => {
          const { category, eventType, period, season, stage } = teamMatrixFilterState;
          const sssScope = { season, stage };

          const scopedRowsRaw = categoryTeamList.map((t) => {
            const allRes = t.scrimResults || [];
            const scopedRes = (category === 'ALL' && eventType === 'ALL' && period === 'ALL')
              ? allRes
              : allRes.filter(r => matchesStatsFilter(r, category, eventType, sssScope, period));
            return {
              ...t,
              scopedPoints: scopedRes.reduce((acc, c) => acc + (Number(c.points) || 0), 0),
              scopedKills: scopedRes.reduce((acc, c) => acc + (Number(c.kills) || 0), 0),
              scopedWWCD: scopedRes.reduce((acc, c) => acc + (Number(c.wwcd) || 0), 0),
              scopedMatches: scopedRes.reduce((acc, c) => acc + (Number(c.matches) || 1), 0),
              scopedEvents: scopedRes.length
            };
          });

          const {
            ranked: rankedUnindexed,
            minQualifyingEvents: activeMinScrims
          } = scoreAndRankTeams(scopedRowsRaw, teamStatsRankMode);

          const allRankedTeamsWithStats = rankedUnindexed.map((t, idx) => ({
            ...t,
            globalRank: idx + 1
          }));

          const scopedScrimList = (category === 'ALL' && eventType === 'ALL' && period === 'ALL')
            ? scrims
            : scrims.filter((s) =>
                matchesStatsFilter(
                  {
                    scrimName: s.title,
                    scrimData: s,
                    date: s.date,
                    scrimTier: s.tier || 'Tier 1 (Pro)',
                    eventType: s.event_type || 'Scrim',
                    hostName: s.host_name || 'Tournament Organizer'
                  },
                  category,
                  eventType,
                  sssScope,
                  period
                )
              );

          const totalTeamsCount = (category === 'ALL' && eventType === 'ALL' && period === 'ALL')
            ? validTeamList.length
            : allRankedTeamsWithStats.length;
          const totalScrimsCount = scopedScrimList.filter(s => (s.event_type || 'Scrim') !== 'Tour').length;
          const totalToursCount = scopedScrimList.filter(s => s.event_type === 'Tour').length;

          const query = teamSearchQuery.toLowerCase().trim();
          const rankedTeamsWithStats = query
            ? allRankedTeamsWithStats.filter(t =>
                t.name.toLowerCase().includes(query) ||
                (t.tag && t.tag.toLowerCase().includes(query))
              )
            : allRankedTeamsWithStats;

          // DEDICATED FULL-PAGE VIEW FOR TEAM PROFILE & INTERACTIVE STATS (Replaces floating modal card)
          let teamProfileNode = null;
          if (selectedTeamProfile && activeTeamData && activeTeamScopedStats) {
            const teamInRanked = allRankedTeamsWithStats.find(t => t.name === activeTeamData.name);
            const globalFallbackIndex = validTeamList.findIndex(t => t.name === activeTeamData.name);
            const overallRank = teamInRanked?.globalRank ?? (globalFallbackIndex !== -1 ? globalFallbackIndex + 1 : '-');
            const placementPoints = Math.max(0, activeTeamScopedStats.totalPoints - activeTeamScopedStats.totalKills);
            const kpPercent = activeTeamScopedStats.totalPoints > 0
              ? Math.round((activeTeamScopedStats.totalKills / activeTeamScopedStats.totalPoints) * 100)
              : 0;
            const ppPercent = Math.max(0, 100 - kpPercent);
            const avgPtsPerEvent = activeTeamScopedStats.eventsCount > 0
              ? (activeTeamScopedStats.totalPoints / activeTeamScopedStats.eventsCount).toFixed(1)
              : '0.0';
            const avgKillsPerMatch = activeTeamScopedStats.matchesCount > 0
              ? (activeTeamScopedStats.totalKills / activeTeamScopedStats.matchesCount).toFixed(1)
              : '0.0';
            const winRatePercent = activeTeamScopedStats.matchesCount > 0
              ? Math.round((activeTeamScopedStats.totalWWCD / activeTeamScopedStats.matchesCount) * 100)
              : 0;

            teamProfileNode = (
              <div className="max-w-xl lg:max-w-full mx-auto space-y-4 lg:space-y-5 pt-1 pb-28 md:pb-10 animate-teams-enter relative">
                {/* 1. TOP NAVIGATION BAR (Vercel Hairline Style) */}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={closeTeamProfile}
                    className="inline-flex items-center gap-2 text-zinc-300 hover:text-white transition cursor-pointer group py-1 active:scale-[0.98]"
                    title="Kembali ke Team Matrix"
                  >
                    <span className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#09090B]/85 group-hover:border-white/[0.22] group-hover:bg-white/[0.04] flex items-center justify-center transition">
                      <ChevronLeft className="w-4 h-4 text-zinc-400 group-hover:text-[#D7FF00] transition" />
                    </span>
                    <span className="text-sm font-medium tracking-tight">
                      Kembali ke Team Matrix
                    </span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const key = getCanonicalTeamKey(activeTeamData.name) || activeTeamData.name;
                        const slug = String(key).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
                        const shareUrl = `https://scrim.rykhor.my/team/${encodeURIComponent(slug)}`;
                        navigator.clipboard?.writeText(shareUrl).then(() => {
                          showToast(`Link profil ${activeTeamData.name} disalin!`);
                        }).catch(() => {
                          showToast(shareUrl);
                        });
                      }}
                      className="h-8 px-3 rounded-lg border border-white/[0.1] hover:border-white/[0.25] bg-[#09090B]/85 hover:bg-white/[0.06] text-xs font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer active:scale-[0.98]"
                      title="Salin link profil pasukan untuk WhatsApp / Discord"
                    >
                      <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      <span className="hidden sm:inline">Salin Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPerformanceTeam(activeTeamData);
                        setSelectedPerformanceHost('ALL');
                        setPerformanceModalCategory(
                          teamStatsCategory !== 'ALL' ? teamStatsCategory : (teamStatsEventType !== 'ALL' ? teamStatsEventType : 'ALL')
                        );
                        setIsPerformanceModalOpen(true);
                      }}
                      className="h-8 px-3 rounded-lg border border-white/[0.1] hover:border-[#D7FF00]/50 bg-[#09090B]/85 hover:bg-[#D7FF00]/[0.06] text-xs font-medium text-zinc-200 hover:text-[#D7FF00] inline-flex items-center gap-1.5 transition cursor-pointer active:scale-[0.98]"
                      title="Jana IG Story 9:16"
                    >
                      <Share2 className="w-3.5 h-3.5 text-[#D7FF00]" />
                      <span>Story 9:16</span>
                    </button>
                  </div>
                </div>

                {/* 2. TEAM IDENTITY HERO + SCOPE PANEL (Vercel Hairline Container) */}
                <div className="rounded-xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                  <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-white/[0.08] flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                      {activeTeamData.logo_url ? (
                        <img
                          src={activeTeamData.logo_url}
                          alt={activeTeamData.name}
                          className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-white/[0.08] bg-white/[0.03] flex items-center justify-center text-[#D7FF00] font-mono font-bold text-lg shrink-0">
                          {activeTeamData.tag || activeTeamData.name.slice(0, 3).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h1 className="text-lg sm:text-2xl font-bold text-white tracking-tight truncate">
                            {activeTeamData.name}
                          </h1>
                          <span className="px-2 py-0.5 rounded-md border border-[#D7FF00]/25 bg-[#D7FF00]/[0.06] text-[#D7FF00] font-mono tabular-nums text-xs font-bold">
                            #{overallRank}
                          </span>
                        </div>
                        <p className="text-xs font-mono tabular-nums text-zinc-400 mt-1 flex items-center gap-2">
                          <span>Tag: <strong className="text-zinc-200">[{activeTeamData.tag}]</strong></span>
                          <span className="text-zinc-600">·</span>
                          <span>{activeTeamScopedStats.eventsCount} Sesi</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Category Filter Scope Strip */}
                  <div className="px-4 sm:px-6 py-2.5 bg-white/[0.015] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <span className="text-[10px] font-mono font-semibold text-zinc-500 uppercase tracking-wider shrink-0 mr-1">
                      Skop:
                    </span>
                    {HALL_OF_FAME_EVENT_TOGGLES.map((ev) => {
                      const isEvActive = teamStatsEventType === ev.key;
                      return (
                        <button
                          key={ev.key}
                          type="button"
                          aria-pressed={isEvActive}
                          onClick={() => setTeamStatsEventType(prev => (prev === ev.key ? 'ALL' : ev.key))}
                          className={`px-3 py-1.5 rounded-full text-xs transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                            isEvActive
                              ? 'bg-zinc-100 text-zinc-950 font-semibold'
                              : 'bg-[#18181D] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200'
                          }`}
                        >
                          <span>{ev.label}</span>
                        </button>
                      );
                    })}
                    <span className="w-px h-4 bg-white/[0.08] shrink-0 mx-0.5" aria-hidden="true" />
                    {HALL_OF_FAME_FILTERS.map(cat => {
                      const isActive = teamStatsCategory === cat.key;
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => handleSelectTeamStatsCategory(cat.key)}
                          className={`px-3 py-1.5 rounded-full text-xs transition-all shrink-0 cursor-pointer ${
                            isActive
                              ? 'bg-zinc-100 text-zinc-950 font-semibold'
                              : 'bg-[#18181D] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                    {teamStatsCategory === 'SSS' && (
                      <div className="sss-tier2-reveal shrink-0 flex items-center gap-1.5 pl-1">
                        <label htmlFor="profile-sss-season-select" className="sr-only">
                          Pilih Musim SSS
                        </label>
                        <select
                          id="profile-sss-season-select"
                          name="profileSssSeason"
                          value={String(sssFilterSelection.season)}
                          onChange={(e) => handleSelectSssSeason(e.target.value)}
                          className="sss-brand-select"
                        >
                          {sssSeasonOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <label htmlFor="profile-sss-stage-select" className="sr-only">
                          Pilih Stage SSS
                        </label>
                        <select
                          id="profile-sss-stage-select"
                          name="profileSssStage"
                          value={sssFilterSelection.stage}
                          onChange={(e) => handleSelectSssStage(e.target.value)}
                          className="sss-brand-select"
                        >
                          {SSS_STAGE_OPTIONS.map((st) => (
                            <option key={st.key} value={st.key}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                {/* DESKTOP 2-COLUMN ANALYTICS & MATCH LOGS SPLIT (Mobile stays vertical) */}
                <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:space-y-0 lg:items-start">
                  <div className="space-y-4 lg:col-span-7">
                    {/* 3. UNIFIED TELEMETRY PANEL (4 KPI CELLS + GAYA MAIN — ZERO CARD-IN-CARD) */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                      <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-white/[0.08]">
                        {/* Points */}
                        <div className="p-3.5 sm:p-4 flex flex-col justify-between border-r border-b sm:border-b-0 border-white/[0.08]">
                          <span className="text-[10px] font-mono uppercase font-semibold text-zinc-500 tracking-wider">Total Points</span>
                          <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#D7FF00] my-1">
                            {activeTeamScopedStats.totalPoints}
                          </span>
                          <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                            ~{avgPtsPerEvent} pts / sesi
                          </span>
                        </div>

                        {/* Elims */}
                        <div className="p-3.5 sm:p-4 flex flex-col justify-between border-b sm:border-b-0 sm:border-r border-white/[0.08]">
                          <span className="text-[10px] font-mono uppercase font-semibold text-zinc-500 tracking-wider">Eliminations</span>
                          <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white my-1">
                            {activeTeamScopedStats.totalKills}
                          </span>
                          <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                            ~{avgKillsPerMatch} Elims / match
                          </span>
                        </div>

                        {/* WWCD */}
                        <div className="p-3.5 sm:p-4 flex flex-col justify-between border-r border-white/[0.08]">
                          <span className="text-[10px] font-mono uppercase font-semibold text-zinc-500 tracking-wider">WWCD Dinners</span>
                          <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#D7FF00] my-1">
                            {activeTeamScopedStats.totalWWCD}
                          </span>
                          <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                            {winRatePercent}% Win Rate
                          </span>
                        </div>

                        {/* Matches / Sesi */}
                        <div className="p-3.5 sm:p-4 flex flex-col justify-between">
                          <span className="text-[10px] font-mono uppercase font-semibold text-zinc-500 tracking-wider">Sesi / Match</span>
                          <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-zinc-100 my-1">
                            {activeTeamScopedStats.eventsCount}
                          </span>
                          <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                            {activeTeamScopedStats.matchesCount} match
                          </span>
                        </div>
                      </div>

                      {/* 4. TACTICAL PLAYSTYLE COMBAT RATIO (Integrated Row) */}
                      <div className="px-4 sm:px-5 py-3.5 sm:py-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono uppercase font-semibold text-zinc-400 tracking-wider">
                            Gaya Main (Elims vs PP)
                          </span>
                          <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
                            <span className="text-[#D7FF00] font-semibold">Elims: {kpPercent}%</span>
                            <span className="text-zinc-600">·</span>
                            <span className="text-emerald-400 font-semibold">PP: {ppPercent}%</span>
                          </div>
                        </div>

                        {/* Dual-color Segmented Bar */}
                        <div className="w-full h-2 bg-white/[0.06] rounded-full overflow-hidden flex">
                          <div
                            style={{ width: `${Math.max(kpPercent, 4)}%` }}
                            className="h-full bg-[#D7FF00] transition-all duration-500"
                            title={`Elimination Points: ${activeTeamScopedStats.totalKills} PTS (${kpPercent}%)`}
                          />
                          <div
                            style={{ width: `${Math.max(ppPercent, 4)}%` }}
                            className="h-full bg-emerald-500 transition-all duration-500"
                            title={`Placement Points: ${placementPoints} PTS (${ppPercent}%)`}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-[#D7FF00]" />
                            <span>Elims ({activeTeamScopedStats.totalKills} pts)</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-400" />
                            <span>Placement ({placementPoints} pts)</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 4B. MERGED SMOOTH DUAL-LINE PERFORMANCE CHART (ELIMS VS PP PER SCRIM) */}
                    <ScrimDualLineChart results={activeTeamScopedStats.filteredResults} />

                    {/* 5. SHARE / STORY GENERATOR CTA BUTTON */}
                    <button
                      type="button"
                      onClick={() => {
                        setPerformanceTeam(activeTeamData);
                        setSelectedPerformanceHost('ALL');
                        setPerformanceModalCategory(
                          teamStatsCategory !== 'ALL' ? teamStatsCategory : (teamStatsEventType !== 'ALL' ? teamStatsEventType : 'ALL')
                        );
                        setIsPerformanceModalOpen(true);
                      }}
                      className="w-full py-3 px-4 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-bold rounded-xl text-xs sm:text-sm transition flex items-center justify-center gap-2 active:scale-[0.99] cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-black" />
                      <span>Buat Kad Story 9:16</span>
                    </button>
                  </div>

                  {/* 6. SEJARAH PERLAWANAN (Vercel Hairline Ledger Panel — Zero Card-in-Card) */}
                  <div className="lg:col-span-5">
                    <div className="rounded-xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                      <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white tracking-tight">
                          Rekod Match
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                          {activeTeamScopedStats.filteredResults.length} Rekod
                        </span>
                      </div>

                      {activeTeamScopedStats.filteredResults && activeTeamScopedStats.filteredResults.length > 0 ? (
                        <div className="divide-y divide-white/[0.08]">
                          {activeTeamScopedStats.filteredResults.map((item, idx) => {
                            const isFirst = item.ranking === 1;
                            const itemKey = item.scrimData?.id || `${item.scrimName}_${idx}`;
                            const isExpanded = Boolean(expandedTeamScrimIdxs[itemKey]);
                            const itemPP = Math.max(0, item.points - item.kills);

                            return (
                              <div
                                key={itemKey}
                                className={`transition-colors ${
                                  isFirst ? 'bg-[#D7FF00]/[0.03]' : ''
                                }`}
                              >
                                {/* Summary Row */}
                                <div
                                  onClick={() => toggleTeamScrimExpand(itemKey)}
                                  className="px-4 py-3 hover:bg-white/[0.03] flex items-center justify-between gap-3 cursor-pointer select-none transition-colors"
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    {item.scrimData?.logo_url ? (
                                      <img
                                        src={item.scrimData.logo_url}
                                        alt=""
                                        className="w-8 h-8 rounded-lg object-cover shrink-0"
                                      />
                                    ) : (
                                      <span className={`w-8 h-8 rounded-lg border border-white/[0.08] flex items-center justify-center font-mono font-bold text-xs shrink-0 ${
                                        isFirst ? 'text-[#D7FF00] border-[#D7FF00]/30 bg-[#D7FF00]/[0.06]' : 'text-zinc-300'
                                      }`}>
                                        #{item.ranking}
                                      </span>
                                    )}

                                    <div className="min-w-0 flex-1">
                                      <div className="font-semibold text-xs sm:text-[13px] text-white flex items-center gap-1.5 flex-wrap">
                                        <span className="truncate max-w-[160px] sm:max-w-none">{item.scrimName}</span>
                                        <span
                                          className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold shrink-0 ${
                                            (item.eventType || 'Scrim') === 'Tour'
                                              ? 'bg-amber-500/15 text-amber-300'
                                              : 'bg-[#D7FF00]/10 text-[#D7FF00]'
                                          }`}
                                        >
                                          {(item.eventType || 'Scrim').toUpperCase()}
                                        </span>
                                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                                          {item.scrimTier || item.scrimData?.tier || 'Tier 1 (Pro)'}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                                        <span>{item.date || 'Tarikh -'}</span>
                                        <span className="text-zinc-600">·</span>
                                        <span className="text-[#D7FF00] font-semibold">{item.points} PTS</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Right: Rank Index + Flat Chevron */}
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`text-xs font-bold font-mono tabular-nums ${
                                        isFirst ? 'text-[#D7FF00]' : 'text-zinc-300'
                                      }`}
                                    >
                                      #{item.ranking}
                                    </span>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleTeamScrimExpand(itemKey);
                                      }}
                                      aria-label={isExpanded ? "Tutup maklumat scrim" : "Buka maklumat scrim"}
                                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                        isExpanded
                                          ? 'text-[#D7FF00] bg-white/[0.06]'
                                          : 'text-zinc-500 hover:text-white hover:bg-white/[0.04]'
                                      }`}
                                    >
                                      <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                    </button>
                                  </div>
                                </div>

                                {/* Dropdown Content - Hairline Grid, Zero Nested Cards */}
                                {isExpanded && (
                                  <div className="border-t border-white/[0.06] bg-white/[0.015] origin-top animate-dropdown-reveal">
                                    <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-white/[0.06] text-center text-xs">
                                      <div className="p-2.5 border-r border-b sm:border-b-0 border-white/[0.06]">
                                        <span className="text-[10px] font-mono uppercase text-zinc-500 block">Elims</span>
                                        <span className="font-mono tabular-nums font-bold text-white">{item.kills}</span>
                                      </div>
                                      <div className="p-2.5 border-b sm:border-b-0 sm:border-r border-white/[0.06]">
                                        <span className="text-[10px] font-mono uppercase text-zinc-500 block">PP</span>
                                        <span className="font-mono tabular-nums font-bold text-emerald-400">{itemPP}</span>
                                      </div>
                                      <div className="p-2.5 border-r border-white/[0.06]">
                                        <span className="text-[10px] font-mono uppercase text-zinc-500 block">Tier</span>
                                        <span className="font-mono font-bold text-[#D7FF00] truncate block">{item.scrimTier || 'Umum'}</span>
                                      </div>
                                      <div className="p-2.5">
                                        <span className="text-[10px] font-mono uppercase text-zinc-500 block">Host</span>
                                        <span className="font-mono font-bold text-zinc-200 truncate block">{item.hostName || 'Admin'}</span>
                                      </div>
                                    </div>

                                    <div className="p-3">
                                      <button
                                        type="button"
                                        onClick={() => setInspectedScrim(item.scrimData)}
                                        className="w-full py-2 px-3 rounded-lg border border-white/[0.1] hover:border-[#D7FF00]/50 hover:bg-[#D7FF00]/[0.06] text-[#D7FF00] hover:text-white text-xs font-medium transition flex items-center justify-center gap-1.5 cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Tengok Scoreboard Penuh</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-8 text-center text-zinc-500 text-xs">
                          Belum ada rekod untuk kategori ni.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          if (teamProfileNode && !teamMorphState) {
            return renderMorphFgWindow(
              homeMorphState?.targetTab === 'teams' ? homeMorphState : null,
              <>
                {null}
                {renderMorphFgWindow(null, teamProfileNode)}
              </>
            );
          }

          const showAllTeams = isHallOfFameFullView || Boolean(teamSearchQuery.trim());
          const displayedRankedTeams = showAllTeams
            ? rankedTeamsWithStats
            : rankedTeamsWithStats.slice(0, 10);

          // Generate full 360-deg precision tick ring centered at (200, 190) for continuous smooth rotation
          const dialTicks = [];
          for (let deg = 0; deg < 360; deg += 3) {
            const rad = ((deg - 90) * Math.PI) / 180;
            const cx = 200;
            const cy = 190;
            const isCardinal = deg % 90 === 0;
            const isMajor = deg % 15 === 0;
            const rInner = isCardinal ? 146 : isMajor ? 149 : 152;
            const rOuter = isCardinal ? 164 : isMajor ? 162 : 160;
            const x1 = cx + rInner * Math.cos(rad);
            const y1 = cy + rInner * Math.sin(rad);
            const x2 = cx + rOuter * Math.cos(rad);
            const y2 = cy + rOuter * Math.sin(rad);
            const opacity = isCardinal ? 0.92 : isMajor ? 0.56 : 0.26;
            dialTicks.push({ deg, x1, y1, x2, y2, opacity, isCardinal });
          }

          const teamListNode = renderMorphBgLayer(
            teamMorphState,
            <div className="max-w-xl md:max-w-full mx-auto space-y-5 sm:space-y-7 pt-1 pb-28 md:pb-12 relative">
              {/* 1. TOP NAVIGATION BAR (Top-level tab: no back chevron) */}
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  Teams
                </h2>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsHallOfFameSearchOpen(prev => !prev)}
                    className={
                      'w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ' +
                      (isHallOfFameSearchOpen || teamSearchQuery
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#18181D] hover:bg-[#222229] text-zinc-300 hover:text-white')
                    }
                    title="Cari pasukan"
                    aria-label="Cari pasukan"
                  >
                    <Search className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleHeaderInfo('teams')}
                    className={
                      'w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ' +
                      (activeHeaderInfo === 'teams'
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#18181D] hover:bg-[#222229] text-zinc-400 hover:text-white')
                    }
                    title="Info Team Matrix"
                    aria-label="Info Team Matrix"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Expandable Info Card (if toggled) */}
              {activeHeaderInfo === 'teams' && (
                <div className="p-3.5 bg-[#141418] border border-white/[0.08] rounded-2xl text-xs text-zinc-300 flex items-start gap-2.5 origin-top animate-dropdown-reveal mx-1">
                  <div className="leading-relaxed flex-1 space-y-1">
                    <p className="text-white font-semibold">Cara Ranking Team Matrix Dikira</p>
                    <p className="text-zinc-400">
                      <strong className="text-[#D7FF00]">Purata (Default)</strong> kira <strong>Total Mata ÷ Bilangan Scrim</strong>. Team perlu main <strong>minimum 3 scrim</strong> untuk layak masuk Top Ranking — jadi team yang spam 20 scrim lemah takkan potong team power, dan team yang baru menang 1 scrim pun belum boleh rampas #1. Anda boleh tukar ke mod <strong>Total</strong> atau tapis ikut <strong>Bulan</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveHeaderInfo(null)}
                    className="text-zinc-500 hover:text-white p-0.5 rounded transition shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* 2. TWO-TIER HORIZONTAL FILTER, MONTH WINDOW & EVENT TOGGLE BAR */}
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 px-1">
                {/* Event Format Toggle Switch + Month/Period Selector */}
                <div
                  role="group"
                  aria-label="Toggle Jenis Acara & Tempoh Masa"
                  className="inline-flex items-center gap-1.5 self-start shrink-0 flex-nowrap w-max max-w-full overflow-x-auto"
                >
                  <button
                    type="button"
                    aria-pressed={teamStatsEventType === 'ALL'}
                    onClick={() => setTeamStatsEventType('ALL')}
                    className={
                      'px-2.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all cursor-pointer ' +
                      (teamStatsEventType === 'ALL'
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#18181D] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200')
                    }
                  >
                    Semua Event
                  </button>
                  {HALL_OF_FAME_EVENT_TOGGLES.map((ev) => {
                    const isEvActive = teamStatsEventType === ev.key;
                    return (
                      <button
                        key={ev.key}
                        type="button"
                        aria-pressed={isEvActive}
                        onClick={() => setTeamStatsEventType(prev => (prev === ev.key ? 'ALL' : ev.key))}
                        className={
                          'px-2.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ' +
                          (isEvActive
                            ? 'bg-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#18181D] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200')
                        }
                      >
                        <span>{ev.label}</span>
                      </button>
                    );
                  })}

                  <label htmlFor="team-matrix-period-select" className="sr-only">
                    Tapis Bulan / Tempoh Masa
                  </label>
                  <select
                    id="team-matrix-period-select"
                    name="teamMatrixPeriod"
                    value={teamStatsPeriod}
                    data-active={teamStatsPeriod !== 'ALL' ? 'true' : 'false'}
                    onChange={(e) => setTeamStatsPeriod(e.target.value)}
                    className="sss-brand-select matrix-period-select w-auto max-w-full"
                    title="Tapis ranking ikut bulan atau 30 hari terkini"
                  >
                    {monthOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tier 1 (Category Pills) + Tier 2 (Conditional SSS Season Dropdown) */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
                  <div
                    role="group"
                    aria-label="Tapis Tier Team Matrix"
                    className="relative z-10 flex items-center gap-2 overflow-x-auto no-scrollbar pr-6 max-w-full py-4 -my-3 px-2 -mx-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    {HALL_OF_FAME_FILTERS.map((cat) => {
                      const isActive = teamStatsCategory === cat.key;
                      const isSssFilter = cat.key === 'SSS';
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => handleSelectTeamStatsCategory(cat.key)}
                          className={
                            'px-4 py-1.5 rounded-full text-xs whitespace-nowrap transition-all shrink-0 flex items-center gap-1.5 cursor-pointer active:scale-95 ' +
                            (isSssFilter
                              ? isActive
                                ? 'sss-filter-pill-active'
                                : 'sss-filter-pill'
                              : isActive
                                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                                : 'bg-[#18181D] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200')
                          }
                        >
                          <span className="relative z-10">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Tier 2 Conditional Selectors: Separated Season & Stage dropdowns revealed ONLY when "SSS" is active */}
                  {teamStatsCategory === 'SSS' && (
                    <div
                      key="sss-tier2-selector"
                      className="sss-tier2-reveal relative z-20 flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0"
                    >
                      <div className="min-w-0 shrink-0">
                        <label htmlFor="team-matrix-sss-season-select" className="sr-only">
                          Pilih Musim SSS
                        </label>
                        <select
                          id="team-matrix-sss-season-select"
                          name="sssSeason"
                          value={String(sssFilterSelection.season)}
                          onChange={(e) => handleSelectSssSeason(e.target.value)}
                          className="sss-brand-select w-auto max-w-full"
                        >
                          {sssSeasonOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0 shrink-0">
                        <label htmlFor="team-matrix-sss-stage-select" className="sr-only">
                          Pilih Stage SSS
                        </label>
                        <select
                          id="team-matrix-sss-stage-select"
                          name="sssStage"
                          value={sssFilterSelection.stage}
                          onChange={(e) => handleSelectSssStage(e.target.value)}
                          className="sss-brand-select w-auto max-w-full"
                        >
                          {SSS_STAGE_OPTIONS.map((st) => (
                            <option key={st.key} value={st.key}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Search Bar (Toggled by top-right Search icon) */}
              {(isHallOfFameSearchOpen || teamSearchQuery) && (
                <div className="relative px-1 origin-top animate-dropdown-reveal">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-3" />
                  <input
                    type="search"
                    enterKeyHint="search"
                    placeholder="Cari nama atau tag team..."
                    value={teamSearchQuery}
                    onChange={(e) => setTeamSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-full glass-tile rounded-2xl pl-10 pr-9 py-2.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]/50 transition font-semibold placeholder:text-zinc-500 [&::-webkit-search-cancel-button]:hidden"
                  />
                  {teamSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setTeamSearchQuery('')}
                      className="absolute right-4 top-2.5 text-zinc-500 hover:text-white p-0.5"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* 3. MINIMALIST SEMI-CIRCULAR DIAL + TEAM MATRIX CENTERPIECE (No Floating Icons Around It) */}
              <div className="relative pt-2 pb-3 flex flex-col items-center text-center select-none overflow-hidden">
                <svg
                  viewBox="0 0 400 124"
                  className="w-full max-w-[380px] sm:max-w-[430px] h-auto overflow-hidden pointer-events-none"
                  aria-hidden="true"
                >
                  {/* Stationary 12-o'clock Center Indicator Pointers */}
                  <line
                    x1="200"
                    y1="10"
                    x2="200"
                    y2="21"
                    stroke="#D7FF00"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="200"
                    y1="48"
                    x2="200"
                    y2="59"
                    stroke="#FFFFFF"
                    strokeOpacity="0.85"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />

                  {/* Continuously Rotating Chronograph Tick Ring */}
                  <g className="animate-dial-spin">
                    {dialTicks.map((t) => (
                      <line
                        key={t.deg}
                        x1={t.x1}
                        y1={t.y1}
                        x2={t.x2}
                        y2={t.y2}
                        stroke={t.isCardinal ? '#D7FF00' : '#E4E4E7'}
                        strokeOpacity={t.opacity}
                        strokeWidth={t.isCardinal ? '2' : '1.25'}
                        strokeLinecap="round"
                      />
                    ))}
                  </g>
                </svg>

                {/* Center Text Inside the Dial Arc (Slow Exclusive Blur Reveal) */}
                <div
                  className="-mt-14 sm:-mt-16 relative z-10 px-4 space-y-2.5 max-w-2xl animate-teams-blur"
                  style={{ '--blur-delay': '140ms' }}
                >
                  <h1 className="text-[clamp(2rem,1.25rem+3.4vw,3.65rem)] font-extrabold uppercase leading-none flex items-baseline justify-center gap-2.5 sm:gap-3.5">
                    <span className="font-team-matrix tracking-[-0.02em] text-white">
                      TEAM
                    </span>
                    <span className="font-jetbrains font-extrabold tracking-tight text-[#D7FF00]">
                      MATRIX
                    </span>
                  </h1>

                  {teamStatsCategory === 'SSS' && (
                    <p className="text-[10px] sm:text-[11px] font-mono tracking-wide text-zinc-400 -mt-1">
                      Scrim Saja-Saja powered by <span className="text-yellow-300/90 font-semibold">Scrimlabs</span>
                    </p>
                  )}

                  {/* Stats Line: Jumlah Team - Jumlah Scrim - Jumlah Tournament */}
                  <div className="flex items-center justify-center gap-4 sm:gap-5 text-xs sm:text-sm font-mono tabular-nums text-zinc-300">
                    <span>
                      <strong className="text-white font-bold">{totalTeamsCount}</strong> Team
                    </span>
                    <span>
                      <strong className="text-white font-bold">{totalScrimsCount}</strong> Scrim
                    </span>
                    {(teamStatsCategory !== 'SSS' || totalToursCount > 0) && (
                      <span>
                        <strong className="text-white font-bold">{totalToursCount}</strong> Tournament
                      </span>
                    )}
                  </div>

                  {/* Description Paragraph */}
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-xs sm:max-w-sm mx-auto pt-0.5 text-pretty">
                    Ranking team, rekod WWCD &amp; kad Story 9:16.
                  </p>
                </div>
              </div>

              {/* 3B. TIER 3 SPOTLIGHT HIERARCHY (Vercel Hairline Panel — Zero Card-in-Card, No Icon) */}
              {teamStatsCategory === 'ALL' && !teamSearchQuery.trim() && tier3RankedTeams.length > 0 && (
                <div
                  className="rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden animate-teams-blur relative"
                  style={{ '--blur-delay': '260ms' }}
                >
                  <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-semibold text-white tracking-tight">
                          Division Amateur
                        </h2>
                        <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                          {tier3RankedTeams.length} Team · Tier 3
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        Top team kategori Tier 3
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectTeamStatsCategory('TIER_3')}
                      className="px-3 py-1.5 rounded-full border border-amber-400/25 hover:border-amber-400/50 bg-transparent hover:bg-amber-400/[0.06] text-amber-300 hover:text-amber-200 font-medium text-xs inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 active:scale-[0.98]"
                    >
                      <span>Rank Tier 3</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
                    {tier3RankedTeams.slice(0, 3).map((t3Team, idx) => (
                      <button
                        key={`hof_t3_${t3Team.name}`}
                        type="button"
                        data-vt-team={t3Team.name}
                        data-vt-team-slot={`t3_${t3Team.name}`}
                        onClick={(e) => openTeamProfile(t3Team.name, e.currentTarget, `t3_${t3Team.name}`)}
                        className="w-full text-left px-4 py-3 hover:bg-white/[0.03] flex items-center justify-between gap-3 transition-colors cursor-pointer group active:bg-white/[0.05]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`font-mono tabular-nums font-bold text-xs w-5 shrink-0 ${
                            idx === 0
                              ? 'text-amber-300'
                              : idx === 1
                              ? 'text-zinc-200'
                              : 'text-zinc-500'
                          }`}>
                            #{idx + 1}
                          </span>

                          {t3Team.logo_url ? (
                            <img
                              src={t3Team.logo_url}
                              alt=""
                              className="w-7 h-7 rounded-md object-contain shrink-0"
                            />
                          ) : (
                            <span className="w-7 h-7 rounded-md border border-white/[0.08] text-zinc-300 font-mono font-bold text-[10px] flex items-center justify-center shrink-0">
                              {(t3Team.tag || t3Team.name.slice(0, 3)).toUpperCase()}
                            </span>
                          )}

                          <div className="min-w-0">
                            <div className="text-xs sm:text-[13px] font-semibold text-white truncate group-hover:text-[#D7FF00] transition-colors">
                              {t3Team.name}
                            </div>
                            <div className="text-[10px] font-mono tabular-nums text-zinc-500">
                              {t3Team.tier3Kills} Elims · {t3Team.tier3WWCD} WWCD
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-sm font-bold text-white leading-none">
                            {teamStatsRankMode === 'TOTAL'
                              ? t3Team.tier3Points
                              : (t3Team.tier3Avg || 0).toFixed(1)}
                          </div>
                          <div className="text-[9px] text-zinc-500 font-medium mt-0.5">
                            {teamStatsRankMode === 'TOTAL' ? 'T3 PTS' : 'T3 AVG'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. TOP PERFORM TEAM PANEL (Vercel Dashboard Table & Split Spotlight — Zero Card-in-Card) */}
              <div
                data-aurora-target="teams"
                className="rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden animate-teams-blur"
                style={{ '--blur-delay': '360ms' }}
              >
                <div className="px-4 sm:px-6 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                      {teamStatsCategory === 'SSS'
                        ? `Top Perform Team · ${activeSssSummaryLabel}${teamStatsEventType !== 'ALL' ? ` (${HALL_OF_FAME_EVENT_TOGGLES.find(f => f.key === teamStatsEventType)?.label || teamStatsEventType})` : ''}`
                        : teamStatsEventType === 'Tour'
                        ? `Top Perform Team · Tournament${teamStatsCategory !== 'ALL' ? ` (${HALL_OF_FAME_FILTERS.find(f => f.key === teamStatsCategory)?.label || teamStatsCategory})` : ''}`
                        : teamStatsEventType === 'Scrim'
                        ? `Top Perform Team · Scrim${teamStatsCategory !== 'ALL' ? ` (${HALL_OF_FAME_FILTERS.find(f => f.key === teamStatsCategory)?.label || teamStatsCategory})` : ''}`
                        : 'Top Perform Team'}
                    </h2>
                    <span className="text-[11px] font-mono text-zinc-400 block mt-0.5">
                      {teamStatsPeriod !== 'ALL' ? `${monthOptions.find(m => m.value === teamStatsPeriod)?.label || teamStatsPeriod} · ` : ''}
                      {teamStatsCategory === 'SSS' ? `${activeSssSummaryLabel} · ` : ''}
                      {teamSearchQuery.trim()
                        ? `Jumpa ${displayedRankedTeams.length} team`
                        : showAllTeams
                        ? `Semua ${rankedTeamsWithStats.length} team`
                        : `Top ${Math.min(10, rankedTeamsWithStats.length)} team`}
                      {' · '}
                      {teamStatsRankMode === 'TOTAL'
                        ? 'Jumlah Mata Terkumpul'
                        : activeMinScrims >= 3
                        ? 'Purata / Scrim (Min. 3 Scrim)'
                        : 'Purata Mata / Scrim'}
                    </span>
                  </div>

                  {/* Ranking Mode Toggle + Top-Right View Full Action */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <div
                      role="group"
                      aria-label="Mod Kiraan Ranking"
                      className="inline-flex items-center p-0.5 rounded-lg border border-white/[0.08] bg-[#141418] text-[11px] font-medium"
                    >
                      {[
                        { key: 'AVG', label: 'Purata' },
                        { key: 'TOTAL', label: 'Total' }
                      ].map((m) => {
                        const active = teamStatsRankMode === m.key;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setTeamStatsRankMode(m.key)}
                            className={
                              'px-2.5 py-1 rounded-md transition cursor-pointer ' +
                              (active
                                ? 'bg-[#D7FF00] text-black font-bold'
                                : 'text-zinc-400 hover:text-white')
                            }
                            title={
                              m.key === 'AVG'
                                ? 'Purata Mata setiap Scrim (Syarat layak Top Ranking: Min. 3 Scrim)'
                                : 'Jumlah Semua Mata Terkumpul'
                            }
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    {!teamSearchQuery.trim() && rankedTeamsWithStats.length > 10 && (
                      <button
                        type="button"
                        onClick={() => setIsHallOfFameFullView(prev => !prev)}
                        className={
                          'h-8 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-medium transition cursor-pointer shrink-0 active:scale-[0.98] ' +
                          (isHallOfFameFullView
                            ? 'border-[#D7FF00]/45 bg-[#D7FF00]/[0.08] text-[#D7FF00]'
                            : 'border-white/[0.1] hover:border-white/[0.22] hover:bg-white/[0.04] text-zinc-300 hover:text-white')
                        }
                        title={isHallOfFameFullView ? 'Tutup senarai penuh' : 'Lihat senarai penuh semua pasukan'}
                      >
                        <span>{isHallOfFameFullView ? 'Top 10' : 'View Full'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isDataLoading && validTeamList.length === 0 ? (
                  <div className="divide-y divide-white/[0.06]" aria-busy="true" aria-label="Memuatkan ranking pasukan">
                    <div className="flex items-center justify-center gap-2 py-4">
                      <progress aria-label="Memuatkan Team Matrix" className="loading-spinner" style={{ '--size': '16px', '--thickness': '2px' }} />
                      <span className="text-xs font-mono text-zinc-300">Loading ranking team...</span>
                    </div>
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 animate-pulse">
                        <div className="flex items-center gap-3">
                          <div className="w-6 h-4 rounded bg-white/[0.08]" />
                          <div className="w-12 h-5 rounded bg-white/[0.07]" />
                          <div className="w-32 h-4 rounded bg-white/[0.08]" />
                        </div>
                        <div className="w-14 h-4 rounded bg-white/[0.07]" />
                      </div>
                    ))}
                  </div>
                ) : validTeamList.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <Users className="w-6 h-6 text-zinc-500 mx-auto" />
                    <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                      Belum ada rekod match. Markah yang dah save akan masuk sini.
                    </p>
                  </div>
                ) : displayedRankedTeams.length === 0 ? (() => {
                  const tierLabel = teamStatsCategory === 'ALL'
                    ? ''
                    : teamStatsCategory === 'SSS'
                    ? activeSssSummaryLabel
                    : (HALL_OF_FAME_FILTERS.find(f => f.key === teamStatsCategory)?.label || teamStatsCategory);
                  const eventLabel = teamStatsEventType === 'ALL'
                    ? ''
                    : (HALL_OF_FAME_EVENT_TOGGLES.find(f => f.key === teamStatsEventType)?.label || teamStatsEventType);
                  const activeFilterLabel = [eventLabel, tierLabel].filter(Boolean).join(' · ') || 'Semua';
                  return (
                    <div
                      key={`teams_empty_${teamStatsCategory}_${teamStatsEventType}_${activeSssOptionId}`}
                      className="min-h-[280px] flex flex-col items-center justify-center py-12 px-4 text-center space-y-3 animate-teams-scope"
                    >
                      <div className="text-zinc-400 mx-auto">
                        {teamSearchQuery.trim() ? <Search className="w-5 h-5" /> : <Users className="w-5 h-5 text-[#D7FF00]/80" />}
                      </div>
                      <div className="space-y-1 max-w-xs mx-auto">
                        <p className="text-xs sm:text-sm font-semibold text-white">
                          {teamSearchQuery.trim()
                            ? `Tak jumpa team "${teamSearchQuery.trim()}"`
                            : `Belum ada rekod ${activeFilterLabel}`}
                        </p>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          {teamSearchQuery.trim()
                            ? 'Cuba cari nama atau tag team lain.'
                            : `Ranking akan keluar lepas rekod ${activeFilterLabel} disimpan.`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (teamSearchQuery.trim()) {
                            setTeamSearchQuery('');
                          } else {
                            handleSelectTeamStatsCategory('ALL');
                            setTeamStatsEventType('ALL');
                            setTeamStatsPeriod('ALL');
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg border border-white/[0.12] hover:border-[#D7FF00]/50 hover:bg-[#D7FF00]/[0.06] text-xs font-medium text-[#D7FF00] transition cursor-pointer"
                      >
                        {teamSearchQuery.trim() ? 'Reset Carian' : 'Lihat Semua Data'}
                      </button>
                    </div>
                  );
                })() : (() => {
                  const isSearchingTeams = Boolean(teamSearchQuery.trim());
                  const top3Teams = isSearchingTeams ? [] : displayedRankedTeams.slice(0, 3);
                  const listTeams = isSearchingTeams ? displayedRankedTeams : displayedRankedTeams.slice(3);

                  // Arrange podium slots visually: [#2 Left, #1 Center, #3 Right]
                  const podiumSlots =
                    top3Teams.length === 3
                      ? [
                          { team: top3Teams[1], slotRank: 2 },
                          { team: top3Teams[0], slotRank: 1 },
                          { team: top3Teams[2], slotRank: 3 }
                        ]
                      : top3Teams.length === 2
                      ? [
                          { team: top3Teams[1], slotRank: 2 },
                          { team: top3Teams[0], slotRank: 1 }
                        ]
                      : top3Teams.map((t, i) => ({ team: t, slotRank: i + 1 }));

                  return (
                    <div
                      key={`teams_scope_${teamStatsCategory}_${teamStatsEventType}_${activeSssOptionId}`}
                      className="animate-teams-scope"
                    >
                      {/* TOP 3 PODIUM SHOWCASE (Hairline Partitioned Cells — No Nested Cards) */}
                      {podiumSlots.length > 0 && (
                        <div
                          className={`grid divide-x divide-white/[0.08] border-b border-white/[0.08] ${
                            podiumSlots.length === 1
                              ? 'grid-cols-1'
                              : podiumSlots.length === 2
                              ? 'grid-cols-2'
                              : 'grid-cols-3'
                          }`}
                        >
                          {podiumSlots.map(({ team, slotRank }) => {
                            const rankNum = team.globalRank || slotRank;
                            const isSelected = currentSelectedTeam === team.name;
                            const isFirst = slotRank === 1;
                            const isSecond = slotRank === 2;
                            const podiumDelay = isFirst ? '160ms' : isSecond ? '260ms' : '350ms';

                            const slotToneClass = isFirst
                              ? 'bg-gradient-to-b from-[#D7FF00]/[0.07] via-transparent to-transparent hover:from-[#D7FF00]/[0.11]'
                              : isSecond
                              ? 'bg-gradient-to-b from-white/[0.03] via-transparent to-transparent hover:from-white/[0.05]'
                              : 'bg-gradient-to-b from-amber-400/[0.035] via-transparent to-transparent hover:from-amber-400/[0.06]';

                            const rankTextClass = isFirst
                              ? 'text-[#D7FF00]'
                              : isSecond
                              ? 'text-zinc-200'
                              : 'text-amber-300';

                            const ptsColorClass = isFirst
                              ? 'text-[#D7FF00]'
                              : isSecond
                              ? 'text-zinc-300'
                              : 'text-amber-300';

                            return (
                              <div
                                key={team.name}
                                role="button"
                                tabIndex={0}
                                data-vt-team={team.name}
                                data-vt-team-slot={`main_${team.name}`}
                                onClick={(e) => openTeamProfile(team.name, e.currentTarget, `main_${team.name}`)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openTeamProfile(team.name, e.currentTarget, `main_${team.name}`);
                                  }
                                }}
                                style={{ '--blur-delay': podiumDelay }}
                                className={`transition-colors duration-200 cursor-pointer group flex flex-col justify-between select-none px-2.5 sm:px-5 py-3.5 sm:py-5 animate-teams-blur ${
                                  isFirst ? 'min-h-[176px] sm:min-h-[228px]' : 'min-h-[164px] sm:min-h-[214px]'
                                } ${slotToneClass} ${isSelected ? 'bg-[#D7FF00]/[0.1]' : ''}`}
                              >
                                {/* Top Row: Rank Index + Optional T3 Rank */}
                                <div className="flex items-center justify-between gap-1 w-full">
                                  <span
                                    className={`font-mono font-bold text-xs sm:text-sm leading-none ${rankTextClass}`}
                                  >
                                    #{rankNum}
                                  </span>
                                  {teamStatsCategory === 'ALL' && tier3RankByTeam.has(team.name) ? (
                                    <span className="font-mono font-semibold text-[9px] sm:text-[10px] text-amber-300/90 leading-none shrink-0">
                                      T3 #{tier3RankByTeam.get(team.name).tier3Rank}
                                    </span>
                                  ) : (
                                    <Eye className="hidden sm:block w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-colors" />
                                  )}
                                </div>

                                {/* Centered Logo (No boxed wrapper around real logos) */}
                                <div className="flex items-center justify-center my-2.5 sm:my-3.5">
                                  {team.logo_url ? (
                                    <img
                                      src={team.logo_url}
                                      alt={team.name}
                                      className={`object-contain rounded-lg group-hover:scale-105 transition-transform duration-300 ${
                                        isFirst ? 'w-12 h-12 sm:w-18 sm:h-18' : 'w-11 h-11 sm:w-14 sm:h-14'
                                      }`}
                                    />
                                  ) : (
                                    <div
                                      className={`rounded-lg border border-white/[0.1] flex items-center justify-center font-mono font-bold group-hover:scale-105 transition-transform duration-300 ${
                                        isFirst
                                          ? 'w-12 h-12 sm:w-18 sm:h-18 text-xs sm:text-base text-[#D7FF00]'
                                          : 'w-11 h-11 sm:w-14 sm:h-14 text-xs sm:text-sm text-zinc-200'
                                      }`}
                                    >
                                      {team.tag || team.name.slice(0, 3).toUpperCase()}
                                    </div>
                                  )}
                                </div>

                                {/* Bottom Identity & Points Summary */}
                                <div className="text-center space-y-1 w-full">
                                  <div className="text-[11px] sm:text-sm font-semibold uppercase tracking-tight text-white leading-tight line-clamp-2 min-h-[2.2em] flex items-center justify-center group-hover:text-[#D7FF00] transition-colors">
                                    {team.name}
                                  </div>

                                  <div className="flex items-baseline justify-center gap-1 font-mono font-bold tabular-nums">
                                    <span className={`leading-none text-white ${isFirst ? 'text-base sm:text-2xl' : 'text-sm sm:text-xl'}`}>
                                      {teamStatsRankMode === 'TOTAL'
                                        ? team.scopedPoints
                                        : (team.avgPts || 0).toFixed(1)}
                                    </span>
                                    <span className={`text-[9px] sm:text-[11px] font-semibold ${ptsColorClass}`}>
                                      {teamStatsRankMode === 'TOTAL' ? 'PTS' : 'AVG'}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-center gap-1 sm:gap-1.5 text-[9px] sm:text-[11px] font-mono text-zinc-400 tabular-nums tracking-tight whitespace-nowrap pt-0.5">
                                    {teamStatsRankMode === 'TOTAL' ? (
                                      <>
                                        <span>{(team.avgPts || 0).toFixed(1)}/S</span>
                                        <span className="text-zinc-700">·</span>
                                        <span>{team.scopedWWCD}W</span>
                                        <span className="text-zinc-700">·</span>
                                        <span>{team.scopedEvents}S</span>
                                      </>
                                    ) : (
                                      <>
                                        <span>{team.scopedPoints}P</span>
                                        <span className="text-zinc-700">·</span>
                                        <span>{team.scopedWWCD}W</span>
                                        <span className="text-zinc-700">·</span>
                                        <span>{team.scopedEvents}S</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* RANK #4 TO #10+ VERCEL FLAT TABLE ROWS */}
                      {listTeams.length > 0 && (
                        <div className="divide-y divide-white/[0.06]">
                          {listTeams.map((team, idx) => {
                            const rankNum = team.globalRank || (isSearchingTeams ? idx + 1 : idx + 4);
                            const isSelected = currentSelectedTeam === team.name;
                            const tagText = (team.tag || team.name.slice(0, 3)).toUpperCase();

                            return (
                              <div
                                key={team.name}
                                role="button"
                                tabIndex={0}
                                data-vt-team={team.name}
                                data-vt-team-slot={`main_${team.name}`}
                                onClick={(e) => openTeamProfile(team.name, e.currentTarget, `main_${team.name}`)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openTeamProfile(team.name, e.currentTarget, `main_${team.name}`);
                                  }
                                }}
                                style={{ '--blur-delay': `${380 + Math.min(idx, 6) * 45}ms` }}
                                className={`team-list-row px-4 sm:px-6 py-3 transition-colors duration-150 flex items-center justify-between gap-2.5 sm:gap-4 cursor-pointer group animate-teams-blur select-none ${
                                  isSelected
                                    ? 'bg-[#D7FF00]/[0.07]'
                                    : 'hover:bg-white/[0.03] active:bg-white/[0.05]'
                                }`}
                              >
                                {/* Left: Rank # + Avatar/Tag + Full Readable Team Identity */}
                                <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                                  <span
                                    className={`w-6 sm:w-7 text-center font-mono tabular-nums font-bold text-xs sm:text-sm shrink-0 ${
                                      rankNum === 1
                                        ? 'text-[#D7FF00]'
                                        : rankNum === 2
                                        ? 'text-zinc-200'
                                        : rankNum === 3
                                        ? 'text-amber-400'
                                        : 'text-zinc-500'
                                    }`}
                                  >
                                    {rankNum}
                                  </span>

                                  {team.logo_url ? (
                                    <img
                                      src={team.logo_url}
                                      alt=""
                                      className="sm:hidden w-7 h-7 rounded-md object-contain shrink-0"
                                    />
                                  ) : (
                                    <span className="sm:hidden w-9 text-center font-mono font-semibold text-[10px] uppercase shrink-0 text-zinc-400">
                                      {tagText}
                                    </span>
                                  )}

                                  <span className="hidden sm:inline-block min-w-[52px] font-mono font-semibold text-xs uppercase shrink-0 text-zinc-400">
                                    {tagText}
                                  </span>

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="text-[13px] sm:text-sm font-semibold uppercase tracking-tight text-white group-hover:text-[#D7FF00] transition-colors leading-tight break-words sm:truncate">
                                        {team.name}
                                      </span>

                                      {teamStatsRankMode === 'AVG' && activeMinScrims >= 3 && !team.isQualified && (
                                        <span className="inline-flex px-1.5 py-0.5 rounded border border-white/[0.08] bg-white/[0.03] font-mono tabular-nums text-[9px] text-zinc-400 shrink-0">
                                          {team.scopedEvents}/3 Scrim
                                        </span>
                                      )}

                                      {teamStatsCategory === 'ALL' && tier3RankByTeam.has(team.name) && (
                                        <span className="hidden sm:inline-flex font-mono tabular-nums font-semibold text-[10px] text-amber-300/90 shrink-0">
                                          T3 #{tier3RankByTeam.get(team.name).tier3Rank}
                                        </span>
                                      )}
                                    </div>

                                    {/* Mobile sub-row: Tag + Tier 3 badge + Stats without cramping team name */}
                                    <div className="flex sm:hidden flex-wrap items-center gap-1.5 mt-1">
                                      {team.logo_url && (
                                        <span className="font-mono font-semibold text-[10px] uppercase text-zinc-400 leading-none">
                                          {tagText}
                                        </span>
                                      )}
                                      {teamStatsCategory === 'ALL' && tier3RankByTeam.has(team.name) && (
                                        <span className="font-mono tabular-nums font-semibold text-[10px] text-amber-300/90 leading-none">
                                          · T3 #{tier3RankByTeam.get(team.name).tier3Rank}
                                        </span>
                                      )}
                                      <span className="font-mono tabular-nums text-[10px] text-zinc-500 leading-none">
                                        · {team.scopedPoints}P ÷ {team.scopedEvents}S · {team.scopedWWCD}W
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Right: Desktop Mini Logo + Stats + Points + Subtle Eye Affordance */}
                                <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                                  <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-zinc-500">
                                    {team.scopedPoints} PTS ÷ {team.scopedEvents} Scrim · {team.scopedWWCD}W
                                  </span>

                                  {team.logo_url && (
                                    <img
                                      src={team.logo_url}
                                      alt=""
                                      className="hidden sm:block w-6 h-6 rounded-md object-contain shrink-0"
                                    />
                                  )}

                                  <div className="flex items-baseline gap-1 font-mono tabular-nums font-bold min-w-[54px] sm:min-w-[68px] justify-end">
                                    <span className="text-sm sm:text-base text-white">
                                      {teamStatsRankMode === 'TOTAL'
                                        ? team.scopedPoints
                                        : (team.avgPts || 0).toFixed(1)}
                                    </span>
                                    <span className="text-[9px] text-zinc-500 font-semibold">
                                      {teamStatsRankMode === 'TOTAL' ? 'PTS' : 'AVG'}
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openTeamProfile(
                                        team.name,
                                        e.currentTarget.closest('[data-vt-team-slot]') || e.currentTarget,
                                        `main_${team.name}`
                                      );
                                    }}
                                    className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-500 hover:text-[#D7FF00] group-hover:text-zinc-300 transition shrink-0 cursor-pointer"
                                    title={`Lihat maklumat ${team.name}`}
                                    aria-label={`Lihat maklumat ${team.name}`}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Flush Vercel Table Footer Toggle */}
                {!teamSearchQuery.trim() && rankedTeamsWithStats.length > 10 && (
                  <button
                    type="button"
                    onClick={() => setIsHallOfFameFullView(prev => !prev)}
                    className="w-full py-3 border-t border-white/[0.08] bg-white/[0.015] hover:bg-white/[0.04] text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                  >
                    {isHallOfFameFullView
                      ? 'Tunjuk Top 10 Sahaja ↑'
                      : `Tengok Semua ${rankedTeamsWithStats.length} Team ↓`}
                  </button>
                )}
              </div>

              {/* 5. DATA SOURCE DISCLAIMER FOOTNOTE */}
              <div className="pt-1 pb-2 px-3 text-center space-y-1">
                {teamStatsCategory === 'SSS' ? (() => {
                  const sssNums = sssSeasonOptions
                    .map((opt) => Number(opt.value))
                    .filter((n) => Number.isFinite(n) && n > 0);
                  const minSss = sssNums.length > 0 ? Math.min(...sssNums) : 4;
                  const maxSss = sssNums.length > 0 ? Math.max(...sssNums) : 13;
                  return (
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      {sssFilterSelection.season === 'ALL' && sssFilterSelection.stage === 'GRAND_FINAL' ? (
                        <>
                          Nota: Rekod <strong className="text-[#D7FF00] font-semibold">SSS</strong> dikumpul dari <strong className="text-zinc-200 font-semibold">Season {minSss} hingga Season {maxSss} (S{minSss}-S{maxSss})</strong>.
                        </>
                      ) : (
                        <>
                          Nota: Statistik untuk <strong className="text-[#D7FF00] font-semibold">{activeSssSummaryLabel}</strong> · Rekod SSS S{minSss}-S{maxSss}.
                        </>
                      )}
                    </p>
                  );
                })() : (
                  <>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Nota: Data scrim mula dikumpul sejak <strong className="text-zinc-300 font-semibold">November 2026</strong>.
                    </p>
                    <p className="text-[10px] font-mono text-zinc-400/90 tracking-wide leading-relaxed">
                      MEC SCRIMS • BUNNYKUN SCRIMS • BEN ESPORTS SCRIMS • CT SCRIMS • KxLatte SCRIMS
                    </p>
                  </>
                )}
              </div>

            </div>
          );

          return renderMorphFgWindow(
            homeMorphState?.targetTab === 'teams' ? homeMorphState : null,
            <>
              {teamListNode}
              {teamMorphState && teamProfileNode
                ? renderMorphFgWindow(teamMorphState, teamProfileNode)
                : null}
            </>
          );
        })()}

        {/* VIEW 2: LIVE LEADERBOARD & REKOD KEJOHANAN */}
        {(activeTab === 'history' || activeTab === 'leaderboard' || homeMorphState?.targetTab === 'history') && renderMorphFgWindow(
          homeMorphState?.targetTab === 'history' ? homeMorphState : null,
          <div className="max-w-xl md:max-w-full mx-auto space-y-5 sm:space-y-6 pt-1 pb-28 md:pb-12">
            
            {/* 1. TOP NAVIGATION BAR (Top-level tab: no back chevron) */}
            <div className="flex items-center justify-between px-1">
              <span className="text-base sm:text-lg font-bold tracking-tight text-white">
                Rekod
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsHistorySearchOpen(prev => !prev)}
                  className={
                    'w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ' +
                    (isHistorySearchOpen || searchScrimQuery
                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                      : 'bg-[#18181D] hover:bg-[#222229] text-zinc-300 hover:text-white')
                  }
                  title="Cari sesi scrim atau kejohanan"
                  aria-label="Cari sesi scrim atau kejohanan"
                >
                  <Search className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => toggleHeaderInfo('history')}
                  className={
                    'w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ' +
                    (activeHeaderInfo === 'history'
                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                      : 'bg-[#18181D] hover:bg-[#222229] text-zinc-400 hover:text-white')
                  }
                  title="Info Rekod & Arkib"
                  aria-label="Info Rekod & Arkib"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Expandable Info Card (if toggled) */}
            {activeHeaderInfo === 'history' && (
              <div className="p-3.5 bg-[#141418] rounded-2xl text-xs text-zinc-300 flex items-start sm:items-center gap-2.5 origin-top animate-dropdown-reveal mx-1">
                <p className="leading-relaxed flex-1">
                  Arkib rekod scrim &amp; tournament, status sesi, dan export poster HD.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveHeaderInfo(null)}
                  className="text-zinc-500 hover:text-white p-0.5 rounded transition shrink-0"
                  title="Tutup info"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 2. HEADING + FILTER PILLS BAR */}
            <div className="space-y-3.5 px-1">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white text-balance">
                  Rekod Kejohanan &amp; Scrim
                </h1>

                {currentUser ? (
                  <button
                    type="button"
                    onClick={() => navigateToTab('admin')}
                    className="px-4 py-2 bg-[#D7FF00] hover:bg-[#c2e600] text-zinc-950 font-black rounded-full text-xs transition flex items-center gap-1.5 active:scale-95 cursor-pointer shrink-0"
                    title="Cipta atau urus sesi kejohanan baru di Portal Host"
                  >
                    <Plus className="w-3.5 h-3.5 text-zinc-950 stroke-[2.5]" />
                    <span>Sesi Baru</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAuthModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#D7FF00] hover:bg-[#c2e600] text-xs font-black text-zinc-950 shrink-0 cursor-pointer active:scale-95 transition"
                  >
                    <LogIn className="w-3.5 h-3.5 text-zinc-950" />
                    <span>Log Masuk</span>
                  </button>
                )}
              </div>

              {/* High-Contrast Neutral Filter Pills Row */}
              <div className="relative flex items-center gap-2 overflow-x-auto no-scrollbar py-1 pr-6 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  {
                    key: 'ALL',
                    label: 'Semua',
                    isActive: historyStatusFilter === 'ALL' && leaderboardEventTypeFilter === 'All',
                    onClick: () => {
                      setHistoryStatusFilter('ALL');
                      setLeaderboardEventTypeFilter('All');
                    }
                  },
                  {
                    key: 'Completed',
                    label: 'Completed',
                    isActive: historyStatusFilter === 'Completed',
                    onClick: () => setHistoryStatusFilter(prev => (prev === 'Completed' ? 'ALL' : 'Completed'))
                  },
                  {
                    key: 'Pending',
                    label: 'Pending',
                    isActive: historyStatusFilter === 'Pending',
                    onClick: () => setHistoryStatusFilter(prev => (prev === 'Pending' ? 'ALL' : 'Pending'))
                  },
                  {
                    key: 'Scrim',
                    label: 'Scrim',
                    isActive: leaderboardEventTypeFilter === 'Scrim',
                    onClick: () => setLeaderboardEventTypeFilter(prev => (prev === 'Scrim' ? 'All' : 'Scrim'))
                  },
                  {
                    key: 'Tour',
                    label: 'Tournament',
                    isActive: leaderboardEventTypeFilter === 'Tour',
                    onClick: () => setLeaderboardEventTypeFilter(prev => (prev === 'Tour' ? 'All' : 'Tour'))
                  }
                ].map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={pill.onClick}
                    className={
                      'px-4 py-1.5 rounded-full text-xs whitespace-nowrap transition-all shrink-0 cursor-pointer ' +
                      (pill.isActive
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#18181D] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200')
                    }
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {/* Search Bar & Tier Filter Row (Toggled via Top-Right Search Icon or Active Query) */}
              {(isHistorySearchOpen || searchScrimQuery || tierFilter !== 'All') && (
                <div className="flex items-center gap-2 origin-top animate-dropdown-reveal">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                    <input
                      type="search"
                      enterKeyHint="search"
                      placeholder="Cari nama scrim, host atau tier..."
                      value={searchScrimQuery}
                      onChange={(e) => setSearchScrimQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-full glass-tile rounded-2xl pl-10 pr-8 py-2.5 text-xs text-white focus:outline-none focus:border-[#D7FF00]/50 font-semibold placeholder:text-zinc-500 [&::-webkit-search-cancel-button]:hidden"
                    />
                    {searchScrimQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchScrimQuery('')}
                        className="absolute right-3 top-2.5 text-zinc-500 hover:text-white p-0.5"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <select
                    value={tierFilter}
                    onChange={(e) => setTierFilter(e.target.value)}
                    aria-label="Tapis mengikut Tier"
                    className="glass-tile text-zinc-100 text-xs font-bold rounded-2xl px-3.5 py-2.5 focus:outline-none focus:border-[#D7FF00]/50 cursor-pointer shrink-0 [color-scheme:dark]"
                  >
                    <option value="All">Semua Tier</option>
                    <option value="Tier 1 (Pro)">Tier 1 (Pro)</option>
                    <option value="Tier 2 (Semi-Pro)">Tier 2 (Semi-Pro)</option>
                    <option value="Tier 3 (Amateur)">Tier 3 (Amateur)</option>
                    <option value="Open Community">Open</option>
                  </select>
                </div>
              )}
            </div>

            {/* 3. SESSION LIST PANEL (Vercel Deployment-Style Rows — Zero Card-in-Card) */}
            <div
              data-aurora-target="history"
              className="rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden"
            >
              <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">Senarai Sesi</span>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                    {filteredScrims.length} rekod
                  </span>
                </div>
                <span className="hidden sm:inline text-[11px] font-mono text-zinc-500">
                  Status · Tarikh
                </span>
              </div>

              {isDataLoading && filteredScrims.length === 0 ? (
                <div className="divide-y divide-white/[0.06]" aria-busy="true" aria-label="Memuatkan rekod sesi">
                  <div className="flex items-center justify-center gap-2 py-4 text-xs font-mono text-zinc-300">
                    <progress aria-label="Memuatkan arkib sesi" className="loading-spinner" style={{ '--size': '16px', '--thickness': '2px' }} />
                    <span>Loading rekod...</span>
                  </div>
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="px-4 sm:px-6 py-3.5 flex items-center gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-md bg-white/[0.08] shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-40 rounded bg-white/[0.08]" />
                        <div className="h-2.5 w-24 rounded bg-white/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredScrims.length === 0 ? (
                <div
                  key={`rekod_empty_${historyStatusFilter}_${leaderboardEventTypeFilter}_${tierFilter}`}
                  className="min-h-[280px] flex flex-col items-center justify-center py-12 px-6 text-center space-y-3 animate-filter-reveal"
                >
                  <Clock className="w-8 h-8 mx-auto opacity-30 text-zinc-500" />
                  <h3 className="font-semibold text-white text-sm">
                    {currentUser ? 'Tiada Rekod Lagi' : 'Log Masuk untuk Rekod Anda'}
                  </h3>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                    {currentUser
                      ? 'Belum ada sesi scrim atau tournament anda untuk filter ni. Boleh buat sesi baru kat Portal Host.'
                      : 'Tab Rekod cuma paparkan scrim & tournament yang anda buat sendiri.'}
                  </p>
                  {currentUser ? (
                    <button
                      type="button"
                      onClick={() => navigateToTab('admin')}
                      className="px-3.5 py-1.5 rounded-lg border border-[#D7FF00]/40 bg-[#D7FF00]/[0.08] hover:bg-[#D7FF00]/[0.15] text-[#D7FF00] font-medium text-xs transition cursor-pointer"
                    >
                      Buka Portal Host →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsAuthModalOpen(true)}
                      className="px-4 py-2 rounded-lg bg-[#D7FF00] hover:bg-[#c2e600] text-black font-bold text-xs transition cursor-pointer"
                    >
                      Log Masuk Sekarang
                    </button>
                  )}
                </div>
              ) : (
                <div
                  key={`rekod_list_${historyStatusFilter}_${leaderboardEventTypeFilter}_${tierFilter}`}
                  className="divide-y divide-white/[0.06] animate-filter-reveal"
                >
                  {filteredScrims.map((s, idx) => {
                    const isFinished = Boolean(s.is_finished);
                    const ocrPosterUrl = getScrimOcrPosterUrl(s);

                    return (
                      <div
                        key={s.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setInspectedScrim(s)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setInspectedScrim(s);
                          }
                        }}
                        style={{ animationDelay: `${40 + Math.min(idx, 8) * 35}ms` }}
                        className="px-4 sm:px-6 py-3.5 hover:bg-white/[0.03] active:bg-white/[0.05] transition-colors cursor-pointer group flex items-center justify-between gap-3 animate-stagger-card"
                      >
                        {/* Left: Scrim Logo / Code + Title & Meta */}
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          {s.logo_url ? (
                            <img
                              src={s.logo_url}
                              alt=""
                              className="w-9 h-9 rounded-md object-cover shrink-0"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-md border border-white/[0.08] text-[#D7FF00] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                              {s.event_type === 'Tour' ? 'TR' : 'SC'}
                            </span>
                          )}

                          <div className="min-w-0 flex-1">
                            <h3 className="font-semibold text-sm text-white group-hover:text-[#D7FF00] transition-colors leading-snug truncate">
                              {s.title}
                            </h3>

                            <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px] font-mono">
                              <span
                                className={`inline-flex items-center gap-1.5 font-medium ${
                                  isFinished ? 'text-[#D7FF00]' : 'text-amber-300'
                                }`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${isFinished ? 'bg-[#D7FF00]' : 'bg-amber-400'}`} />
                                <span>{isFinished ? 'Completed' : 'Pending'}</span>
                              </span>

                              <span className="text-zinc-700">·</span>

                              <span className="text-zinc-400">
                                {s.date || 'Tiada Tarikh'}
                              </span>

                              {s.host_name && (
                                <>
                                  <span className="hidden sm:inline text-zinc-700">·</span>
                                  <span className="hidden sm:inline text-zinc-500 truncate max-w-[160px]">
                                    {s.host_name}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right: OCR Poster Download, Quick Edit (for Hosts) & Chevron */}
                        <div className="flex items-center gap-2 shrink-0">
                          {ocrPosterUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadOcrPoster(s, ocrPosterUrl);
                              }}
                              aria-label={`Muat turun Poster Original OCR ${s.title}`}
                              title="Poster Original (OCR)"
                              className="h-7 px-2 rounded-md border border-white/[0.08] hover:border-[#D7FF00]/40 hover:bg-[#D7FF00]/[0.08] text-zinc-300 hover:text-[#D7FF00] inline-flex items-center gap-1 text-[11px] font-medium transition cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00]"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Poster Original</span>
                            </button>
                          )}
                          {isAuthorizedAdmin(s) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditScrimModal(s);
                              }}
                              aria-label={`Ubah tarikh dan info ${s.title}`}
                              title="Ubah tarikh & maklumat sesi"
                              className="w-7 h-7 rounded-md border border-white/[0.08] hover:border-[#D7FF00]/40 hover:bg-[#D7FF00]/[0.08] text-zinc-400 hover:text-[#D7FF00] flex items-center justify-center transition cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF00]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-[#D7FF00] group-hover:translate-x-0.5 transition shrink-0" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        )}

        {/* VIEW 3: HOST DIRECTORY (Vercel / Team Matrix & About Hairline Grid) */}
        {activeTab === 'hosts' && (() => {
          const totalHostedSessions = organizersList.reduce((acc, h) => acc + h.scrims.length, 0);
          const activeHostCount = organizersList.filter((h) => h.scrims.length > 0).length;

          return (
            <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6 pt-1 pb-28 md:pb-12">

              {/* 1. ABOUT-STYLE GRID HERO HEADER + INTEGRATED SEARCH */}
              <div className="rounded-2xl border border-white/[0.08] vercel-grid-surface relative overflow-hidden">
                <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="space-y-2.5 min-w-0">
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#0A0A0A]/90 text-[11px] font-mono text-zinc-300">
                      <span className="text-[#D7FF00] font-semibold">Directory</span>
                      <span className="text-zinc-600">/</span>
                      <span>Penganjur Berdaftar</span>
                    </div>

                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                      <span>Direktori Penganjur</span>
                    </h1>

                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-xl text-pretty">
                      Semua akaun host, penganjur scrim &amp; kejohanan berdaftar di SCRIM HUB.
                    </p>
                  </div>

                  {/* Team Matrix Monospace Counter Strip */}
                  <div className="flex items-center gap-4 sm:gap-5 text-xs font-mono tabular-nums text-zinc-300 shrink-0 pt-1 sm:pt-0">
                    <span>
                      <strong className="text-[#D7FF00] font-bold">{organizersList.length}</strong> Penganjur
                    </span>
                    <span>
                      <strong className="text-white font-bold">{activeHostCount}</strong> Aktif
                    </span>
                    <span>
                      <strong className="text-white font-bold">{totalHostedSessions}</strong> Sesi
                    </span>
                  </div>
                </div>

                {/* Hairline Divided Search Row */}
                <div className="px-4 sm:px-6 py-3 border-t border-white/[0.08] bg-[#0A0A0A]/80 flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      enterKeyHint="search"
                      placeholder="Cari nama host, bio atau contact..."
                      value={searchHostQuery}
                      onChange={(e) => setSearchHostQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-full bg-black/60 border border-white/[0.1] focus:border-[#D7FF00]/60 rounded-xl pl-9 pr-9 py-2 min-h-[40px] text-xs text-white placeholder:text-zinc-500 focus:outline-none transition [&::-webkit-search-cancel-button]:hidden"
                    />
                    {searchHostQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchHostQuery('')}
                        aria-label="Clear carian penganjur"
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. TEAM MATRIX STYLE HAIRLINE HOST DIRECTORY PANEL */}
              <div className="rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs sm:text-sm font-semibold text-white tracking-tight">
                      Senarai Host &amp; Akaun
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {organizersList.length} akaun
                    </span>
                  </div>
                  <span className="hidden sm:inline text-[11px] font-mono text-zinc-500">
                    Profil · Sesi Terkini
                  </span>
                </div>

                {organizersList.length === 0 ? (
                  <div className="min-h-[240px] flex flex-col items-center justify-center py-12 px-4 text-center space-y-3">
                    <Award className="w-7 h-7 text-zinc-600 mx-auto" />
                    <div className="space-y-1 max-w-xs">
                      <p className="text-xs sm:text-sm font-semibold text-white">
                        {searchHostQuery.trim()
                          ? `Tiada penganjur padan dengan "${searchHostQuery.trim()}"`
                          : 'Belum ada penganjur berdaftar lagi'}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {searchHostQuery.trim()
                          ? 'Cuba cari nama atau contact lain.'
                          : 'Akaun baru yang mendaftar akan automatik dipaparkan di sini.'}
                      </p>
                    </div>
                    {searchHostQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => setSearchHostQuery('')}
                        className="px-3.5 py-1.5 rounded-lg border border-white/[0.12] hover:border-white/[0.25] text-xs font-medium text-zinc-200 hover:bg-white/[0.04] transition cursor-pointer"
                      >
                        Reset Carian
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 divide-y divide-white/[0.06] md:divide-y-0">
                    {organizersList.map((host, idx) => {
                      const safeHostHref = buildSafeContactUrl(host.contact);
                      const isRightCol = idx % 2 === 1;
                      const isSecondRowPlus = idx >= 2;

                      return (
                        <div
                          key={host.id || `${host.name}_${idx}`}
                          data-aurora-target={idx === 0 ? 'hosts' : undefined}
                          className={
                            'p-4 sm:p-5 flex flex-col justify-between gap-3.5 hover:bg-white/[0.025] transition-colors border-white/[0.06] ' +
                            (!isRightCol ? 'md:border-r ' : '') +
                            (isSecondRowPlus ? 'md:border-t' : '')
                          }
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {host.avatar_url ? (
                                  <img
                                    src={host.avatar_url}
                                    alt={host.name}
                                    className="w-11 h-11 rounded-xl object-cover border border-white/[0.1] bg-[#141418] shrink-0"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded-xl border border-white/[0.1] bg-[#141418] text-[#D7FF00] font-mono font-bold flex items-center justify-center text-sm shrink-0">
                                    {host.name.slice(0, 2).toUpperCase()}
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <h3 className="font-bold text-sm text-white truncate">
                                    {host.name}
                                  </h3>
                                  <div className="flex items-center gap-2 mt-0.5 flex-wrap text-[11px] font-mono">
                                    <span className={`inline-flex items-center gap-1.5 ${host.scrims.length > 0 ? 'text-[#D7FF00]' : 'text-zinc-400'}`}>
                                      <span className={`w-1.5 h-1.5 rounded-full ${host.scrims.length > 0 ? 'bg-[#D7FF00]' : 'bg-zinc-500'}`} />
                                      <span>{host.scrims.length} Sesi</span>
                                    </span>
                                    {host.contact && (
                                      <>
                                        <span className="text-zinc-700">·</span>
                                        <span className="text-zinc-400 truncate max-w-[130px]">{host.contact}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {safeHostHref && (
                                <a
                                  href={safeHostHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[36px] px-3 py-1.5 bg-[#D7FF00] hover:bg-[#e5ff47] text-black font-bold rounded-lg text-xs inline-flex items-center gap-1.5 active:scale-95 transition shrink-0"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>Mesej</span>
                                </a>
                              )}
                            </div>

                            <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2 text-pretty">
                              {host.bio}
                            </p>
                          </div>

                          <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
                            <span className="text-[10px] font-mono font-medium text-zinc-500 uppercase tracking-wider block">
                              Sesi Kejohanan
                            </span>
                            {host.scrims.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {host.scrims.slice(0, 4).map((s) => (
                                  <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => setInspectedScrim(s)}
                                    className="px-2.5 py-1 rounded-md bg-black/50 border border-white/[0.08] text-[11px] font-medium text-zinc-200 hover:border-[#D7FF00]/45 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                                  >
                                    <span className="truncate max-w-[140px]">{s.title}</span>
                                    <span className="text-[10px] text-zinc-500 font-mono">{s.event_type === 'Tour' ? 'TR' : 'SC'}</span>
                                    <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" />
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[11px] font-mono text-zinc-500">Belum ada sesi kejohanan lagi.</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          );
        })()}

        {/* VIEW 4: SHOWCASE */}
        {activeTab === 'showcase' && (
          <div className="space-y-4">
            
            <div className="glass-panel rounded-3xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#D7FF00]"/>
                  <span>Showcase Komuniti</span>
                </h2>
                <p className="text-[11px] text-zinc-400">Klip &amp; highlight komuniti.</p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                <div className="flex items-center gap-1 text-xs">
                  <button
                    onClick={() => setShowcaseFilter('all')}
                    className={'px-2.5 py-1 rounded-lg font-bold ' + (showcaseFilter === 'all' ? 'bg-zinc-800 text-white border border-white/10' : 'text-zinc-400 hover:text-white')}
                  >
                    Semua
                  </button>
                  <button
                    onClick={() => setShowcaseFilter('achievement')}
                    className={'px-2.5 py-1 rounded-lg font-bold ' + (showcaseFilter === 'achievement' ? 'bg-zinc-800 text-white border border-white/10' : 'text-zinc-400 hover:text-white')}
                  >
                    Kejohanan
                  </button>
                  <button
                    onClick={() => setShowcaseFilter('clip')}
                    className={'px-2.5 py-1 rounded-lg font-bold ' + (showcaseFilter === 'clip' ? 'bg-zinc-800 text-white border border-white/10' : 'text-zinc-400 hover:text-white')}
                  >
                    Klip
                  </button>
                </div>

                {currentUser && (
                  <button
                    onClick={() => setIsShowcaseModalOpen(true)}
                    className="px-3 py-1.5 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl text-xs flex items-center gap-1.5 shadow-[0_0_15px_rgba(215, 255, 0,0.18)] transition active:scale-95"
                  >
                    <Plus className="w-4 h-4 text-black"/>
                    <span>Siar Klip</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {posts.map((post, postIdx) => {
                const isMyPost = currentUser && (post.created_by === currentUser.id || post.author === currentUser.email?.split('@')[0]);

                return (
                  <div key={post.id} data-aurora-target={postIdx === 0 ? 'showcase' : undefined} className="glass-panel rounded-3xl overflow-hidden flex flex-col justify-between">
                    <div className="relative bg-black aspect-video overflow-hidden flex items-center justify-center">
                      {post.media_type === 'video' ? (
                        <video src={safeMediaUrl(post.media_url) || undefined} controls className="w-full h-full object-cover" />
                      ) : (
                        <img src={safeMediaUrl(post.media_url) || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=80'} alt={post.title} className="w-full h-full object-cover" />
                      )}

                      <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#D7FF00] text-black">
                          {post.rank || 'Featured'}
                        </span>
                        {post.platform && (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-zinc-950/90 text-white border border-white/10 flex items-center gap-1">
                            {post.platform === 'tiktok' ? <TikTokIcon className="w-2.5 h-2.5"/> : post.platform === 'instagram' ? <InstagramIcon className="w-2.5 h-2.5"/> : <LinkIcon className="w-2.5 h-2.5"/>}
                            <span>{post.platform}</span>
                          </span>
                        )}
                      </div>

                      {isMyPost && (
                        <button
                          onClick={() => handleDeletePost(post.id, post.created_by)}
                          className="absolute top-3 right-3 p-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-md transition"
                          title="Delete My Post"
                        >
                          <Trash2 className="w-3.5 h-3.5"/>
                        </button>
                      )}
                    </div>

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-200">[{post.team_tag}] {post.author}</span>
                        <span className="text-[10px] text-zinc-400">{post.tournament}</span>
                      </div>

                      <h3 className="font-bold text-sm text-white leading-snug">{post.title}</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">{post.caption}</p>

                      <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2">
                        <button
                          onClick={() => setInspectedPost(post)}
                          className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#D7FF00]"/>
                          <span>Info</span>
                        </button>

                        {safeExternalUrl(post.external_url) && (
                          <a
                            href={safeExternalUrl(post.external_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] text-black text-xs font-black transition flex items-center gap-1 shadow-[0_0_15px_rgba(215, 255, 0,0.18)] active:scale-95"
                          >
                            <span>Pautan</span>
                            <ExternalLink className="w-3 h-3"/>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

          </div>
        )}

        {/* VIEW 5: ABOUT & USER GUIDE (Vercel / Geist Interactive Documentation Layout) */}
        {activeTab === 'about' && (() => {
          const aboutTabs = [
            { key: 'host', label: '01 / Host Setup' },
            { key: 'pmgc', label: '02 / Kiraan PMGC' },
            { key: 'poster', label: '03 / Poster & OCR' },
            { key: 'matrix', label: '04 / Team Matrix' }
          ];
          const simPlacePts = getPlacementPoints(aboutSimRank);
          const simTotalPts = simPlacePts + Number(aboutSimKills || 0);
          const waSampleText = `1. YANGON GALACTICOS\n2. 4KRV BLACK NUMBER\n3. ELIMINATOR\n4. GEEK FAM`;

          const handleCopyWaSample = async () => {
            try {
              await navigator.clipboard.writeText(waSampleText);
              showToast('Contoh senarai Import WA disalin!');
            } catch {
              showToast('Tak dapat salin ke clipboard.');
            }
          };

          const handleAboutTabKeyDown = (e, idx) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const nextIdx = e.key === 'ArrowRight'
              ? (idx + 1) % aboutTabs.length
              : (idx - 1 + aboutTabs.length) % aboutTabs.length;
            const nextKey = aboutTabs[nextIdx].key;
            setAboutGuideTab(nextKey);
            document.getElementById(`about-tab-${nextKey}`)?.focus();
          };

          return (
            <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6 pt-1 pb-28 md:pb-12">

              {/* 1. VERCEL-STYLE HERO OVERVIEW WITH REAL APP LOGO */}
              <div data-aurora-target="about" className="rounded-2xl border border-white/[0.08] vercel-grid-surface relative overflow-hidden">
                <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
                  <div className="lg:col-span-8 p-5 sm:p-8 flex flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#0A0A0A]/90 text-[11px] font-mono text-zinc-300">
                        <span className="text-[#D7FF00] font-semibold">v2.7.0</span>
                        <span className="text-zinc-600">/</span>
                        <span>Esports Tournament Engine</span>
                      </div>
                      <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white text-balance">
                        SCRIM HUB <span className="text-zinc-500 font-normal">by</span>{' '}
                        <span className="text-[#D7FF00]">ry.khor</span>
                      </h1>
                      <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-xl text-pretty">
                        Platform operasi kejohanan &amp; scrim PUBG Mobile. Urus markah format rasmi PMGC, imbas poster keputusan dengan AI OCR, pantau prestasi pasukan dalam Team Matrix, dan eksport poster HD terus dari browser.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigateToTab('teams')}
                        className="px-3.5 py-2 min-h-[38px] rounded-md bg-[#EDEDED] hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98]"
                      >
                        <Users className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Buka Team Matrix</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToTab('scorer')}
                        className="px-3.5 py-2 min-h-[38px] rounded-md border border-white/[0.12] bg-[#0F0F12] hover:bg-[#18181C] text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#D7FF00]" aria-hidden="true" />
                        <span>Quick Scorer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToTab('scrim-data')}
                        className="px-3.5 py-2 min-h-[38px] rounded-md border border-white/[0.12] bg-[#0F0F12] hover:bg-[#18181C] text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-pink-300" aria-hidden="true" />
                        <span>Imbas Poster AI</span>
                      </button>
                    </div>
                  </div>

                  {/* Right Cell: Clean App Logo Showcase (No AI Mockup) */}
                  <div className="lg:col-span-4 p-5 sm:p-7 bg-[#050506]/80 flex flex-col items-center justify-center gap-4">
                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border border-white/[0.12] bg-[#0A0A0A] shadow-[0_0_48px_rgba(215,255,0,0.08)]">
                      <img
                        src="/logo.png"
                        alt="SCRIMHUB Official Logo"
                        width={2000}
                        height={2000}
                        className="w-full h-full object-cover block"
                      />
                    </div>
                    <div className="w-full grid grid-cols-3 divide-x divide-white/[0.08] border border-white/[0.08] rounded-lg bg-[#0A0A0A] text-center">
                      <div className="py-2 px-1">
                        <span className="text-[10px] font-mono text-zinc-500 block">TEAM</span>
                        <span className="text-xs font-mono font-semibold text-white">{validTeamList.length}</span>
                      </div>
                      <div className="py-2 px-1">
                        <span className="text-[10px] font-mono text-zinc-500 block">REKOD</span>
                        <span className="text-xs font-mono font-semibold text-white">{scrims.length}</span>
                      </div>
                      <div className="py-2 px-1">
                        <span className="text-[10px] font-mono text-zinc-500 block">SYSTEM</span>
                        <span className="text-xs font-mono font-semibold text-[#D7FF00]">10-PT</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. INTERACTIVE GEIST TABBED DOCUMENTATION & PMGC SIMULATOR */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#0A0A0A] overflow-hidden">
                <div className="px-4 sm:px-6 pt-4 pb-0 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white">
                      Panduan Interaktif &amp; Spesifikasi Sistem
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Pilih modul untuk lihat aliran kerja host, simulasi mata PMGC, dan alat eksport.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenGuide(0)}
                    className="self-start sm:self-auto px-2.5 py-1.5 rounded-md border border-white/[0.1] bg-[#111114] hover:bg-[#19191E] text-[11px] font-mono text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer mb-2 sm:mb-0"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#D7FF00]" aria-hidden="true" />
                    <span>Buka Slide Ringkas</span>
                  </button>
                </div>

                {/* Single-row accessible Tablist with border-bottom active indicator */}
                <div
                  role="tablist"
                  aria-label="Panduan Platform SCRIM HUB"
                  className="flex items-center overflow-x-auto no-scrollbar border-b border-white/[0.08] px-3 sm:px-5 bg-[#070708]"
                >
                  {aboutTabs.map((tab, idx) => {
                    const isSelected = aboutGuideTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        id={`about-tab-${tab.key}`}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => setAboutGuideTab(tab.key)}
                        onKeyDown={(e) => handleAboutTabKeyDown(e, idx)}
                        className={
                          'vercel-tab shrink-0 px-3.5 py-3 text-xs font-mono transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ' +
                          (isSelected
                            ? 'text-white font-semibold'
                            : 'text-zinc-500 hover:text-zinc-200 font-medium')
                        }
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* TAB PANEL 1: HOST SETUP */}
                <div
                  role="tabpanel"
                  aria-labelledby="about-tab-host"
                  hidden={aboutGuideTab !== 'host'}
                  tabIndex={aboutGuideTab === 'host' ? 0 : undefined}
                >
                  <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 space-y-2.5">
                      {[
                        { n: '01', title: 'Log Masuk Portal Host', desc: 'Buka tab Portal Host dan sahkan akaun untuk simpan rekod ke Supabase Cloud.' },
                        { n: '02', title: 'Pilih Format & Info Event', desc: 'Tetapkan kategori Scrim atau Tournament, Tier (T1/T2/T3/SSS), dan muat naik logo jika ada.' },
                        { n: '03', title: 'Set Slot Pasukan (2–24 Slot)', desc: 'Guna butang + / - atau tampal senarai pasukan terus dengan Import WA.' },
                        { n: '04', title: 'Isi Markah & Peta Setiap Match', desc: 'Pilih map (Erangel, Miramar, Sanhok, Rondo) dan masukkan placement serta jumlah elims.' },
                        { n: '05', title: 'Save Cloud & Lock Keputusan', desc: 'Tekan Save untuk live leaderboard. Bila tamat semua match, lock sesi melalui menu ⋮.' }
                      ].map((step) => (
                        <div
                          key={step.n}
                          className="flex items-start gap-3 p-3 rounded-lg border border-white/[0.06] bg-[#111114]"
                        >
                          <span className="px-1.5 py-0.5 rounded bg-[#D7FF00]/10 border border-[#D7FF00]/25 text-[#D7FF00] font-mono text-[10px] font-semibold shrink-0 mt-0.5">
                            {step.n}
                          </span>
                          <div className="min-w-0">
                            <strong className="text-xs font-semibold text-white block">{step.title}</strong>
                            <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{step.desc}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="lg:col-span-5 flex flex-col justify-between gap-4 p-4 rounded-xl border border-white/[0.08] bg-[#070708]">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-zinc-400">Contoh Format Import WA</span>
                          <button
                            type="button"
                            onClick={handleCopyWaSample}
                            className="px-2 py-1 rounded border border-white/[0.1] bg-[#141418] hover:bg-[#1E1E24] text-[10px] font-mono text-zinc-200 cursor-pointer transition"
                          >
                            Salin Format
                          </button>
                        </div>
                        <pre className="p-3 rounded-lg bg-black border border-white/[0.06] text-[11px] font-mono text-zinc-300 leading-relaxed overflow-x-auto">
                          {waSampleText}
                        </pre>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          Sistem auto-bersihkan nombor slot, emoji, dan tag supaya nama pasukan sepadan terus dengan rekod Team Matrix.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigateToTab('admin')}
                        className="w-full py-2 px-3 rounded-md bg-[#D7FF00] hover:bg-[#e3ff3b] text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Buka Portal Host Sekarang</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* TAB PANEL 2: INTERACTIVE PMGC CALCULATOR */}
                <div
                  role="tabpanel"
                  aria-labelledby="about-tab-pmgc"
                  hidden={aboutGuideTab !== 'pmgc'}
                  tabIndex={aboutGuideTab === 'pmgc' ? 0 : undefined}
                >
                  <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-6 p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-mono text-[#D7FF00] block">SIMULATOR LIVE</span>
                          <h3 className="text-sm font-semibold text-white">Cuba Kiraan 10-Point PMGC</h3>
                        </div>
                        <div className="text-right font-mono">
                          <span className="text-[10px] text-zinc-500 block">TOTAL</span>
                          <span className="text-xl font-bold text-[#D7FF00] tabular-nums">{simTotalPts} PTS</span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="text-[11px] font-mono text-zinc-400 block">Pilih Placement Match:</span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4, 5, 6, 7, 9].map((rankVal) => {
                            const isRankActive = aboutSimRank === rankVal;
                            const label = rankVal === 1 ? '#1 WWCD' : rankVal === 7 ? '#7–#8' : rankVal === 9 ? '#9–#24' : `#${rankVal}`;
                            return (
                              <button
                                key={rankVal}
                                type="button"
                                onClick={() => setAboutSimRank(rankVal)}
                                className={
                                  'py-2 px-1.5 rounded-md font-mono text-[11px] transition cursor-pointer border ' +
                                  (isRankActive
                                    ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00] font-bold'
                                    : 'bg-[#09090B] text-zinc-300 border-white/[0.08] hover:border-white/20')
                                }
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-3 rounded-lg bg-[#09090B] border border-white/[0.08]">
                        <div>
                          <span className="text-xs font-medium text-white block">Jumlah Eliminations</span>
                          <span className="text-[11px] font-mono text-zinc-500">1 Elim = 1 Point</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAboutSimKills(prev => Math.max(0, prev - 1))}
                            aria-label="Kurangkan jumlah elims"
                            className="w-8 h-8 rounded-md border border-white/[0.12] bg-[#141418] hover:bg-[#1E1E24] text-white font-mono text-sm cursor-pointer"
                          >
                            −
                          </button>
                          <span className="w-10 text-center font-mono text-sm font-bold text-white tabular-nums">
                            {aboutSimKills}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAboutSimKills(prev => Math.min(35, prev + 1))}
                            aria-label="Tambah jumlah elims"
                            className="w-8 h-8 rounded-md border border-white/[0.12] bg-[#141418] hover:bg-[#1E1E24] text-white font-mono text-sm cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center font-mono">
                        <div className="p-2.5 rounded-lg bg-[#09090B] border border-white/[0.06]">
                          <span className="text-[10px] text-zinc-500 block">PLACE PTS</span>
                          <span className="text-sm font-semibold text-white">{simPlacePts}</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#09090B] border border-white/[0.06]">
                          <span className="text-[10px] text-zinc-500 block">ELIM PTS</span>
                          <span className="text-sm font-semibold text-white">{aboutSimKills}</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#1A1F0A] border border-[#D7FF00]/30">
                          <span className="text-[10px] text-[#D7FF00] block">JUMLAH</span>
                          <span className="text-sm font-bold text-[#D7FF00]">{simTotalPts} PTS</span>
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-6 p-4 rounded-xl border border-white/[0.08] bg-[#070708] space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold text-white">Jadual Rasmi &amp; Tiebreaker PMGC</h3>
                        <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                          Jika jumlah mata terikat, sistem susun secara automatik mengikut urutan: Total PTS → Placement PTS → Elims → WWCD.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        {[
                          ['1st (WWCD)', '10 PTS', true],
                          ['2nd Place', '6 PTS', false],
                          ['3rd Place', '5 PTS', false],
                          ['#4 Place', '4 PTS', false],
                          ['#5 Place', '3 PTS', false],
                          ['#6 Place', '2 PTS', false],
                          ['#7 – #8', '1 PT', false],
                          ['#9 – #24', '0 PTS', false]
                        ].map(([rankLabel, ptsLabel, highlight]) => (
                          <div
                            key={rankLabel}
                            className="px-3 py-2 rounded-md border border-white/[0.06] bg-[#111114] flex items-center justify-between"
                          >
                            <span className="text-zinc-300">{rankLabel}</span>
                            <span className={highlight ? 'text-[#D7FF00] font-bold' : 'text-white font-semibold'}>
                              {ptsLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* TAB PANEL 3: POSTER & AI OCR */}
                <div
                  role="tabpanel"
                  aria-labelledby="about-tab-poster"
                  hidden={aboutGuideTab !== 'poster'}
                  tabIndex={aboutGuideTab === 'poster' ? 0 : undefined}
                >
                  <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-2">
                      <Download className="w-4 h-4 text-[#D7FF00]" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white">Eksport Poster HD</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Hasilkan poster PNG resolusi tinggi terus dalam browser sehingga 24 pasukan dengan mod Overall atau Match-by-Match.
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-2">
                      <Upload className="w-4 h-4 text-pink-300" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white">Imbas Keputusan AI OCR</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Muat naik gambar poster scoreboard sedia ada untuk ekstrak ranking, WWCD, placement &amp; elims secara automatik.
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-2">
                      <CheckCircle className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white">Salin Jadual WhatsApp</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Salin jadual teks standings dalam 1 klik untuk terus dihantar ke grup WhatsApp atau pengumuman Discord.
                      </p>
                    </div>
                  </div>
                </div>

                {/* TAB PANEL 4: TEAM MATRIX & STORY 9:16 */}
                <div
                  role="tabpanel"
                  aria-labelledby="about-tab-matrix"
                  hidden={aboutGuideTab !== 'matrix'}
                  tabIndex={aboutGuideTab === 'matrix' ? 0 : undefined}
                >
                  <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-2">
                      <BarChart2 className="w-4 h-4 text-[#D7FF00]" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white">Penapis Matrix Terperinci</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Tapis ranking pasukan mengikut kategori Event (Scrim / Tournament), Tier 1–3, atau kejohanan khas SSS mengikut musim.
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-2">
                      <Share className="w-4 h-4 text-sky-300" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white">Kad IG Story 9:16</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Klik mana-mana pasukan untuk buka profil, semak graf trend Elims vs PP, dan eksport kad Story 9:16 sedia muat naik.
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-white/[0.08] bg-[#111114] space-y-2">
                      <Video className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white">Showcase Komuniti</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Kongsikan highlight kejuaraan atau pautan TikTok &amp; Instagram pasukan terus di ruangan Content.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. CREDITS & TECHNICAL STACK (VERCEL MONOCHROME BENTO) */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#0A0A0A] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-zinc-500 uppercase">Developer</span>
                    <span className="text-[11px] font-mono text-zinc-400">scrim.rykhor.my</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">ry.khor (RYAN.)</h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Frontend engineer &amp; pembangun platform analitik esports Malaysia.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <a
                      href="https://rykhor.my"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-md border border-white/[0.12] bg-[#121215] hover:bg-[#1B1B20] text-[#D7FF00] font-medium text-xs inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>rykhor.my</span>
                      <ExternalLink className="w-3 h-3 text-zinc-500" aria-hidden="true" />
                    </a>
                    <a
                      href="https://instagram.com/ry.khor"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-md border border-white/[0.12] bg-[#121215] hover:bg-[#1B1B20] text-zinc-100 font-medium text-xs inline-flex items-center gap-1.5 transition-colors"
                    >
                      <InstagramIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>@ry.khor</span>
                      <ExternalLink className="w-3 h-3 text-zinc-500" aria-hidden="true" />
                    </a>
                  </div>
                </div>

                <div className="p-5 space-y-3">
                  <span className="text-[11px] font-mono text-zinc-500 uppercase block">Architecture</span>
                  <div>
                    <h3 className="text-sm font-semibold text-white font-mono">React 19 • Tailwind v4 • Supabase</h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Enjin pengiraan masa nyata dengan segerak Cloud Supabase, penapis Team Matrix, dan penjanaan poster PNG dalam browser.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px]">
                    <span className="px-2 py-1 rounded border border-white/[0.08] bg-[#111114] text-zinc-300">Geist Typography</span>
                    <span className="px-2 py-1 rounded border border-white/[0.08] bg-[#111114] text-zinc-300">AI Poster OCR</span>
                    <span className="px-2 py-1 rounded border border-white/[0.08] bg-[#111114] text-zinc-300">9:16 Story PNG</span>
                  </div>
                </div>
              </div>

            </div>
          );
        })()}

        {/* VIEW 5B: RESULTS SCANNER (AI POSTER OCR — AUTHENTICATED USERS ONLY) */}
        {(activeTab === 'scrim-data' || homeMorphState?.targetTab === 'scrim-data') && renderMorphFgWindow(
          homeMorphState?.targetTab === 'scrim-data' ? homeMorphState : null,
          !currentUser ? (
            <div data-aurora-target="scrim-data" className="glass-modal rounded-3xl max-w-md mx-auto my-6 sm:my-10 p-6 sm:p-7 space-y-5">
              {renderAuthPortalBody({
                idPrefix: 'ocr-auth',
                headingId: 'ocr-login-heading',
                subtitleDefault: 'Log masuk atau daftar akaun untuk guna AI Imbas Keputusan (OCR).',
                footerSlot: (
                  <div className="pt-3 border-t border-white/10 text-center">
                    <button
                      type="button"
                      onClick={() => navigateToTab('playground')}
                      className="text-xs text-zinc-400 hover:text-white font-semibold transition cursor-pointer"
                    >
                      Kembali ke Laman Utama →
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <React.Suspense fallback={<div className="min-h-[40vh]" />}>
              <ScrimDataHubView
                navigateToTab={navigateToTab}
                onBack={handleNavigateBackTab}
                onActiveOverlayChange={setOcrOverlayCount}
                closeOverlayRef={closeOcrOverlayRef}
                supabase={supabase}
                currentUser={currentUser}
                profileName={activeOrganizationName || profileName}
                scrims={scrims}
                setScrims={setScrims}
                knownTeams={allManageableTeams}
                showToast={showToast}
                ocrJob={ocrJob}
                setOcrJob={setOcrJob}
                onStartBackgroundScan={startBackgroundOcrScan}
                onResetOcrJob={resetOcrJob}
              />
            </React.Suspense>
          )
        )}

        {/* VIEW 6: QUICK SCORER (POWERED BY FULL ADMIN SCORER ENGINE) */}
        {(activeTab === 'scorer' || activeTab === 'admin' || homeMorphState?.targetTab === 'scorer') && renderMorphFgWindow(
          homeMorphState?.targetTab === 'scorer' ? homeMorphState : null,
          <div className="space-y-4 sm:space-y-6">
            
            {!currentUser ? (
              <div data-aurora-target={activeTab === 'admin' ? 'admin' : 'scorer'} className="glass-modal rounded-3xl max-w-md mx-auto my-6 sm:my-10 p-6 sm:p-7 space-y-5">
                {renderAuthPortalBody({
                  idPrefix: 'admin-auth',
                  headingId: 'admin-login-heading',
                  subtitleDefault: 'Log masuk untuk urus sesi & save rekod ke Cloud.',
                  footerSlot: (
                    <div className="pt-3 border-t border-white/10 text-center">
                      <button
                        type="button"
                        onClick={() => navigateToTab('scorer')}
                        className="text-xs text-zinc-400 hover:text-white font-semibold transition cursor-pointer"
                      >
                        Atau guna Quick Scorer tanpa login →
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-6 pb-28 md:pb-12">
                
                {/* STRATEGIC PAGE HEADER: OFFICIAL SCRIM SCORING */}
                <div className="bg-[#111114] rounded-2xl sm:rounded-3xl p-5 sm:p-6 relative overflow-hidden space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 relative z-10">
                    <div className="space-y-2.5 flex-1 min-w-0">
                      {/* Top Bar: Navigation Back Link (Left) & Info Action (Right) */}
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={handleNavigateBackTab}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#19191E] hover:bg-[#222229] text-zinc-300 hover:text-white text-xs font-medium transition active:scale-95 cursor-pointer"
                          title="Kembali ke Laman Utama"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Laman Utama</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleHeaderInfo('admin')}
                          className={'p-1.5 sm:p-2 rounded-xl transition cursor-pointer shrink-0 ' + (
                            activeHeaderInfo === 'admin'
                              ? 'bg-zinc-100 text-zinc-950 font-semibold'
                              : 'bg-[#19191E] hover:bg-[#222229] text-zinc-400 hover:text-white'
                          )}
                          title="Info portal penganjur"
                          aria-label="Info portal penganjur"
                        >
                          <Info className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                        </button>
                      </div>

                      {/* Big Highlight Title */}
                      <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
                        Quick Scorer
                      </h1>

                      {/* Memorable Helper Text */}
                      <p className="text-xs sm:text-sm text-zinc-400 font-normal">
                        Kira Markah, Simpan Cloud &amp; Eksport Poster HD
                      </p>

                      {/* Expandable Info Card */}
                      {activeHeaderInfo === 'admin' && (
                        <div className="p-3 sm:p-3.5 bg-[#19191E] rounded-2xl text-xs text-zinc-300 flex items-start sm:items-center gap-2.5 origin-top animate-dropdown-reveal max-w-xl">
                          <ShieldCheck className="w-4 h-4 text-[#D7FF00] shrink-0 mt-0.5 sm:mt-0" />
                          <p className="leading-relaxed flex-1">
                            Urus scrim, invite Co-Host &amp; save rekod ke Cloud.
                          </p>
                          <button
                            type="button"
                            onClick={() => setActiveHeaderInfo(null)}
                            className="text-zinc-500 hover:text-white p-0.5 rounded transition shrink-0"
                            title="Tutup info"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Right User Badge / Relocated Poster Jump Trigger / Logout Action */}
                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
                      <div className="px-3 py-1.5 rounded-xl bg-[#19191E] text-xs font-mono text-zinc-300 flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-emerald-400"></div>
                        <span className="font-bold text-white truncate max-w-[140px]">{profileName || currentUser.email.split('@')[0]}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          document.getElementById('admin-leaderboard-preview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#1F1F26] hover:bg-[#292932] text-zinc-100 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                        title="Lihat pratonton & eksport poster"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-[#D7FF00]" />
                        <span>Poster</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleLogout}
                        className="px-2.5 py-1.5 rounded-xl bg-[#1F1F26] hover:bg-rose-950 hover:text-rose-300 text-zinc-300 text-xs font-bold transition active:scale-95 cursor-pointer"
                        title="Log Keluar Akaun Host"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 1. ADVANCE SESSION CONTROL BAR (No Overflow, Consolidated More Actions Menu) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 bg-[#111114] rounded-3xl">
                  {/* Left: Active Session Dropdown Selector */}
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        {adminHostedScrims.length > 0 ? (
                          <div className="relative flex-1 min-w-0 max-w-sm">
                            <button
                              type="button"
                              onClick={() => {
                                setSessionPickerQuery('');
                                setIsSessionPickerOpen(true);
                              }}
                              aria-haspopup="dialog"
                              aria-expanded={isSessionPickerOpen}
                              className="w-full bg-[#19191E] hover:bg-[#222229] rounded-xl px-3 py-2 text-xs text-white font-black transition flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] min-w-0"
                              title="Tukar atau cari sesi kejohanan / scrim"
                            >
                              <span className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-black uppercase shrink-0 ${
                                    activeAdminScrim?.event_type === 'Tour'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-[#26262F] text-zinc-200'
                                  }`}
                                >
                                  {activeAdminScrim?.event_type === 'Tour' ? 'Tour' : 'Scrim'}
                                </span>
                                <span className="truncate">
                                  {activeAdminScrim?.title || 'Pilih Sesi'}
                                </span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0 text-zinc-400">
                                <span className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-md bg-[#26262F] text-zinc-300">
                                  {adminHostedScrims.length}
                                </span>
                                <ChevronDown className={`w-4 h-4 transition-transform ${isSessionPickerOpen ? 'rotate-180 text-[#D7FF00]' : ''}`} />
                              </span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="text-xs font-black text-white px-2.5 py-1 rounded-xl bg-[#19191E] truncate">
                              {activeAdminScrim?.title || 'Official Scrim - Session 1'}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400 font-bold shrink-0">
                              (Sedia Diisi)
                            </span>
                          </div>
                        )}

                        <span className={'inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ' + (
                          activeAdminScrim?.is_finished 
                            ? 'bg-amber-950 text-amber-300' 
                            : 'bg-[#19191E] text-zinc-200'
                        )}>
                          <span className={'w-1.5 h-1.5 rounded-full ' + (activeAdminScrim?.is_finished ? 'bg-amber-400' : 'bg-emerald-400')} />
                          <span>{activeAdminScrim?.is_finished ? 'LOCKED' : (activeAdminScrim?.is_draft ? 'READY' : 'CLOUD')}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Primary + Sesi Baru CTA & Consolidated More Actions (⋮) Menu */}
                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={handleQuickNewSession}
                      className="px-3.5 py-2 bg-[#D7FF00] hover:bg-[#c2e600] text-zinc-950 font-black rounded-xl text-xs transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
                      title="Buat sesi baru"
                    >
                      <Plus className="w-3.5 h-3.5 text-zinc-950 stroke-[3]" />
                      <span>Sesi Baru</span>
                    </button>

                    {activeAdminScrim && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setIsScorerActionsMenuOpen(prev => !prev)}
                          aria-label="More Session Actions"
                          aria-expanded={isScorerActionsMenuOpen}
                          title="Menu sesi (Edit, Lock, Co-Host, Padam)"
                          className="w-9 h-9 rounded-xl bg-[#19191E] hover:bg-[#23232A] text-zinc-100 flex items-center justify-center transition active:scale-95 cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {isScorerActionsMenuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setIsScorerActionsMenuOpen(false)}
                            />
                            <div className="absolute right-0 mt-2 w-48 bg-[#141418] shadow-[0_20px_50px_rgba(0,0,0,0.92)] rounded-2xl overflow-hidden z-40 py-1.5 divide-y divide-white/5 text-xs origin-top-right animate-dropdown-reveal">
                              <div className="py-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsScorerActionsMenuOpen(false);
                                    openEditScrimModal();
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-zinc-100 hover:bg-zinc-800/80 flex items-center gap-2 font-semibold transition cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Edit Info Sesi</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsScorerActionsMenuOpen(false);
                                    handleToggleFinishScrim();
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-zinc-100 hover:bg-zinc-800/80 flex items-center gap-2 font-semibold transition cursor-pointer"
                                >
                                  {activeAdminScrim.is_finished ? (
                                    <>
                                      <Unlock className="w-3.5 h-3.5 text-amber-300" />
                                      <span>Unlock Sesi</span>
                                    </>
                                  ) : (
                                    <>
                                      <LockKeyhole className="w-3.5 h-3.5 text-zinc-400" />
                                      <span>Lock Keputusan</span>
                                    </>
                                  )}
                                </button>

                                {isAuthorizedAdmin(activeAdminScrim) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsScorerActionsMenuOpen(false);
                                      handleCopyHostShareLink();
                                    }}
                                    className="w-full px-3.5 py-2 text-left text-zinc-100 hover:bg-zinc-800/80 flex items-center gap-2 font-semibold transition cursor-pointer"
                                  >
                                    <Share2 className="w-3.5 h-3.5 text-zinc-400" />
                                    <span>Copy Link Co-Host</span>
                                  </button>
                                )}
                              </div>

                              <div className="py-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsScorerActionsMenuOpen(false);
                                    navigateToTab('register');
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-[#D7FF00] hover:bg-zinc-800/80 flex items-center gap-2 font-bold transition cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5 text-[#D7FF00]" />
                                  <span>Portal Tournament</span>
                                </button>
                              </div>

                              <div className="py-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsScorerActionsMenuOpen(false);
                                    handleDeleteScrim(activeAdminScrim.id);
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 font-bold transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Padam Sesi Ini</span>
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {renderQuickScorerWorkspace()}

              </div>
            )}
          </div>
        )}

        {/* VIEW 7: NOTIS PRIVASI */}
        {activeTab === 'privacy' && (
          <div className="max-w-3xl mx-auto space-y-5 pt-1 pb-28 md:pb-12">
            <div className="flex items-center justify-between gap-3 px-1">
              <button
                type="button"
                onClick={handleNavigateBackTab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-medium transition active:scale-95 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateToTab('privacy')}
                  className="px-3.5 py-1.5 rounded-full text-xs bg-zinc-100 text-zinc-950 font-semibold cursor-pointer"
                >
                  Notis Privasi
                </button>
                <button
                  type="button"
                  onClick={() => navigateToTab('terms')}
                  className="px-3.5 py-1.5 rounded-full text-xs bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                >
                  Terma Penggunaan
                </button>
              </div>
            </div>

            <div data-aurora-target="privacy" className="bg-zinc-950 border border-zinc-800 rounded-3xl p-5 sm:p-7 space-y-5">
              <div className="space-y-1.5 border-b border-zinc-800 pb-4">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D7FF00]">
                  Keselamatan &amp; Data
                </span>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  Notis Privasi
                </h1>
                <p className="text-xs text-zinc-400">
                  Kemas kini terakhir: November 2026 • SCRIM HUB (scrim.rykhor.my)
                </p>
              </div>

              <div className="space-y-4 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">1. Data Yang Dikumpul</h2>
                  <p>
                    Bila anda guna SCRIM HUB, kami hanya simpan maklumat yang perlu untuk jalankan fungsi app:
                  </p>
                  <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                    <li>
                      <strong className="text-white">Akaun Host:</strong> Email, nama paparan, gambar profil, bio, dan contact (WhatsApp / Telegram) jika anda daftar atau log masuk.
                    </li>
                    <li>
                      <strong className="text-white">Rekod Scrim &amp; Team:</strong> Tajuk sesi, tarikh, tier, nama team, tag, logo yang dimuat naik, serta markah perlawanan (Placement, Elims, WWCD).
                    </li>
                    <li>
                      <strong className="text-white">Feedback:</strong> Email (pilihan) dan mesej laporan bug atau cadangan yang anda hantar.
                    </li>
                  </ul>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">2. Cara Data Disimpan &amp; Diproses</h2>
                  <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                    <li>
                      <strong className="text-white">Supabase Cloud:</strong> Data akaun, profil host, logo, dan rekod sesi yang disimpan ke Cloud diurus melalui perkhidmatan Supabase.
                    </li>
                    <li>
                      <strong className="text-white">Storan Peranti (LocalStorage):</strong> Draf Quick Scorer, cache pasukan, dan senarai akaun untuk fungsi tukar akaun pantas disimpan secara setempat dalam browser anda sendiri.
                    </li>
                    <li>
                      <strong className="text-white">Results Scanner (AI OCR):</strong> Gambar poster yang anda muat naik dihantar ke pelayan untuk baca nama team dan markah sahaja. Sila semak semula keputusan sebelum save ke rekod awam.
                    </li>
                  </ul>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">3. Paparan Awam</h2>
                  <p>
                    Nama team, markah kejohanan, statistik Team Matrix, dan profil host (nama serta contact yang anda letak sebagai penganjur) boleh dilihat oleh pengguna lain sebagai rekod kejohanan. Jangan masukkan maklumat peribadi sensitif pada tajuk sesi atau borang awam.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">4. Kawalan Data Anda</h2>
                  <p>
                    Anda boleh edit profil, buang akaun dari peranti, atau padam sesi yang anda host pada bila-bila masa. Untuk permintaan padam akaun atau data sepenuhnya, hubungi pembangun melalui butang{' '}
                    <button
                      type="button"
                      onClick={() => setIsFeedbackModalOpen(true)}
                      className="text-[#D7FF00] font-semibold hover:underline cursor-pointer"
                    >
                      Feedback
                    </button>
                    .
                  </p>
                </section>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 8: TERMA PENGGUNAAN */}
        {activeTab === 'terms' && (
          <div className="max-w-3xl mx-auto space-y-5 pt-1 pb-28 md:pb-12">
            <div className="flex items-center justify-between gap-3 px-1">
              <button
                type="button"
                onClick={handleNavigateBackTab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-medium transition active:scale-95 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateToTab('privacy')}
                  className="px-3.5 py-1.5 rounded-full text-xs bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                >
                  Notis Privasi
                </button>
                <button
                  type="button"
                  onClick={() => navigateToTab('terms')}
                  className="px-3.5 py-1.5 rounded-full text-xs bg-zinc-100 text-zinc-950 font-semibold cursor-pointer"
                >
                  Terma Penggunaan
                </button>
              </div>
            </div>

            <div data-aurora-target="terms" className="bg-zinc-950 border border-zinc-800 rounded-3xl p-5 sm:p-7 space-y-5">
              <div className="space-y-1.5 border-b border-zinc-800 pb-4">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D7FF00]">
                  Syarat &amp; Penafian
                </span>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  Terma Penggunaan
                </h1>
                <p className="text-xs text-zinc-400">
                  Kemas kini terakhir: November 2026 • SCRIM HUB (scrim.rykhor.my)
                </p>
              </div>

              <div className="space-y-4 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">1. Penggunaan Platform</h2>
                  <p>
                    Dengan menggunakan SCRIM HUB, anda bersetuju untuk menggunakan platform ini bagi tujuan pengurusan scrim, kejohanan, kiraan markah, dan rekod pasukan secara sah dan beretika.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">2. Kandungan &amp; Tanggungjawab Host</h2>
                  <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                    <li>Host bertanggungjawab penuh ke atas ketepatan markah, nama pasukan, pautan media sosial, dan logo yang dimuat naik.</li>
                    <li>Dilarang memuat naik kandungan lucah, ujaran kebencian, penipuan, atau bahan yang melanggar hak cipta pihak lain.</li>
                    <li>Akses Co-Host hanya perlu dikongsi dengan pihak yang dipercayai. Pihak kami berhak membuang kandungan atau menyekat akses jika berlaku salah guna.</li>
                  </ul>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">3. Ketepatan Kiraan &amp; AI Scanner</h2>
                  <p>
                    Hasil imbasan poster menggunakan AI OCR boleh mengandungi ralat bacaan bergantung pada kualiti gambar. Host wajib menyemak kiraan PP + Elims dan nama pasukan sebelum mengesahkan atau menerbitkan keputusan rasmi.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-white">4. Penafian Rasmi (Disclaimer)</h2>
                  <p>
                    SCRIM HUB dibangunkan secara bebas oleh <strong className="text-white">ry.khor</strong> untuk komuniti esports tempatan. Platform ini tidak bergabung, disokong, atau ditaja oleh Krafton, Tencent Games, atau PUBG Mobile. Perkhidmatan disediakan sebagaimana adanya (&quot;as-is&quot;) tanpa jaminan bebas ralat atau gangguan pelayan.
                  </p>
                </section>
              </div>
            </div>
          </div>
        )}

        </div>

        {/* FOOTER NAVIGATION & LEGAL LINKS */}
        <footer className="mt-10 pt-5 pb-3 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-center sm:text-left">
          <span className="text-[11px] font-mono text-zinc-500">
            © 2026 SCRIM HUB by ry.khor
          </span>

          <div className="flex items-center flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
            <button
              type="button"
              onClick={() => navigateToTab('privacy')}
              className={`py-1 transition cursor-pointer ${
                activeTab === 'privacy'
                  ? 'text-[#D7FF00] font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Notis Privasi
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('terms')}
              className={`py-1 transition cursor-pointer ${
                activeTab === 'terms'
                  ? 'text-[#D7FF00] font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Terma
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('about')}
              className={`py-1 transition cursor-pointer ${
                activeTab === 'about'
                  ? 'text-[#D7FF00] font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setIsFeedbackModalOpen(true)}
              className="py-1 text-zinc-400 hover:text-white transition cursor-pointer"
            >
              Feedback
            </button>
          </div>
        </footer>
        </div>

      </main>

      {/* MODAL 1: TEAM PERFORMANCE & IG STORY EXPORT */}
      {isPerformanceModalOpen && performanceTeam && filteredTeamPerformance && (
        <div
          onClick={() => setIsPerformanceModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-3xl max-w-2xl w-full h-[84dvh] sm:h-[620px] max-h-[90vh] flex flex-col overflow-y-auto p-4 sm:p-6 space-y-4 animate-card-entrance"
          >
            
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-[#D7FF00] flex items-center justify-center text-black font-black text-base shadow-sm">
                  {performanceTeam.tag}
                </div>
                <div>
                  <h3 className="font-black text-base text-white">
                    <span>{performanceTeam.name}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-300">Statistik team &amp; export Story 9:16</span>
                </div>
              </div>

              <button 
                onClick={() => setIsPerformanceModalOpen(false)} 
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-zinc-900/60 p-3 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <span className="text-xs font-bold text-zinc-300 flex items-center gap-1 mb-1">
                  <Medal className="w-3.5 h-3.5 text-[#D7FF00]"/>
                  <span>Event Category:</span>
                </span>
                <select
                  value={performanceModalCategory}
                  onChange={(e) => setPerformanceModalCategory(e.target.value)}
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[#D7FF00]"
                >
                  <option value="ALL" className="bg-zinc-950 text-white">Semua (Scrim + Tour)</option>
                  <option value="SSS" className="bg-zinc-950 text-white">SSS (Bermula Season 4)</option>
                  <option value="TIER_1" className="bg-zinc-950 text-white">Tier 1 (Pro)</option>
                  <option value="TIER_2" className="bg-zinc-950 text-white">Tier 2 (Semi-Pro)</option>
                  <option value="TIER_3" className="bg-zinc-950 text-white">Tier 3 (Amateur)</option>
                  <option value="OPEN" className="bg-zinc-950 text-white">Open Community</option>
                  <option value="Scrim" className="bg-zinc-950 text-white">Scrim Sahaja</option>
                  <option value="Tour" className="bg-zinc-950 text-white">Tournament Sahaja</option>
                </select>
              </div>

              <div>
                <span className="text-xs font-bold text-zinc-300 flex items-center gap-1 mb-1">
                  <Filter className="w-3.5 h-3.5 text-[#D7FF00]"/>
                  <span>Host / Organizer:</span>
                </span>
                <select
                  value={selectedPerformanceHost}
                  onChange={(e) => setSelectedPerformanceHost(e.target.value)}
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[#D7FF00]"
                >
                  <option value="ALL" className="bg-zinc-950 text-white">All Hosts</option>
                  {organizersList.filter(h => h.scrims.length > 0).map(h => (
                    <option key={h.id || h.name} value={h.id || h.name} className="bg-zinc-950 text-white">
                      Host: {h.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              key={`perf_filter_${performanceModalCategory}_${selectedPerformanceHost}`}
              className="space-y-4 animate-filter-reveal flex-1"
            >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div className="p-3 bg-zinc-900/60 rounded-2xl">
                <span className="text-[9px] uppercase font-bold text-zinc-500 block">Avg Pts / Sesi</span>
                <span className="text-base font-black font-mono text-[#D7FF00]">
                  {filteredTeamPerformance.avgPts}
                </span>
              </div>
              <div className="p-3 bg-zinc-900/60 rounded-2xl">
                <span className="text-[9px] uppercase font-bold text-zinc-500 block">Avg Elims / Sesi</span>
                <span className="text-base font-black font-mono text-white">
                  {filteredTeamPerformance.avgKills}
                </span>
              </div>
              <div className="p-3 bg-zinc-900/60 rounded-2xl">
                <span className="text-[9px] uppercase font-bold text-zinc-500 block">Win Rate (WWCD)</span>
                <span className="text-base font-black font-mono text-[#D7FF00]">
                  {filteredTeamPerformance.winRate}
                </span>
              </div>
              <div className="p-3 bg-zinc-900/60 rounded-2xl">
                <span className="text-[9px] uppercase font-bold text-zinc-500 block">Jumlah Sesi</span>
                <span className="text-base font-black font-mono text-zinc-300">
                  {filteredTeamPerformance.results.length} Sesi
                </span>
              </div>
            </div>

            <ScrimDualLineChart results={filteredTeamPerformance.results} compact />
            </div>

            <div className="pt-2 flex items-center justify-between">
              <button
                onClick={() => handleShareToInstagramStory(
                  performanceTeam, 
                  filteredTeamPerformance, 
                  selectedPerformanceHost === 'ALL' 
                    ? 'ALL' 
                    : (organizersList.find(h => h.id === selectedPerformanceHost || h.name === selectedPerformanceHost)?.name || selectedPerformanceHost),
                  performanceModalCategory === 'ALL'
                    ? 'Official Scrim & Tour'
                    : (
                        [...HALL_OF_FAME_FILTERS, ...HALL_OF_FAME_EVENT_TOGGLES]
                          .find(f => f.key === performanceModalCategory)?.label || performanceModalCategory
                      )
                )}
                disabled={isGeneratingStory}
                className="px-4 py-2.5 bg-[#BE185D] hover:bg-[#9D174D] active:scale-95 text-white font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md transition"
              >
                <Share className="w-4 h-4"/>
                <span>{isGeneratingStory ? 'Menjana...' : 'Export Story'}</span>
              </button>

              <button
                onClick={() => setIsPerformanceModalOpen(false)}
                className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 font-bold rounded-xl text-xs transition"
              >
                Tutup
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL 0: SLIDE PRESENTATION PANDUAN APLIKASI (QUICK SCORER & ADMIN FOCUS) */}
      {isGuideModalOpen && (
        <div
          onClick={handleCloseGuide}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-2xl sm:rounded-3xl max-w-2xl w-full p-3.5 sm:p-6 space-y-3 sm:space-y-4 relative overflow-hidden flex flex-col h-[90dvh] sm:h-[520px] sm:max-h-[88vh] animate-card-entrance"
          >
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/5 pb-2.5 sm:pb-3 flex-shrink-0 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#D7FF00]/10 border border-[#D7FF00]/20 text-[#D7FF00] flex items-center justify-center flex-shrink-0 shadow-2xs">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-xs sm:text-sm text-white truncate">
                    Slide Panduan SCRIM HUB
                  </h3>
                  <span className="text-[10px] text-zinc-300 block truncate">Panduan Penggunaan Quick Scorer &amp; Host</span>
                </div>
              </div>

              {/* Action Buttons: Copy Link + Close */}
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleCopyGuideLink}
                  className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-2xs active:scale-95"
                  title="Salin pautan terus panduan ini untuk dikongsi (#guide)"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#D7FF00]" />
                  <span className="text-[11px] font-bold hidden xs:inline sm:inline">Salin Link</span>
                </button>

                <button 
                  onClick={handleCloseGuide} 
                  className="p-1.5 rounded-xl hover:bg-zinc-900 text-zinc-400 hover:text-white transition"
                  title="Tutup panduan"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Quick Jump Category Pills */}
            <div className="relative group flex-shrink-0">
              <div className="flex items-center gap-2 overflow-x-auto scroll-smooth no-scrollbar pb-1 px-1 flex-shrink-0 touch-pan-x [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  { label: '1. Overview', idx: 0 },
                  { label: '2. Quick Scorer', idx: 1 },
                  { label: '3. Host Portal', idx: 2 },
                  { label: '4. Database', idx: 3 },
                ].map(item => {
                  const isActive = currentGuideSlide === item.idx;
                  return (
                    <button
                      key={item.idx}
                      type="button"
                      onClick={() => setCurrentGuideSlide(item.idx)}
                      className={'py-1.5 px-3.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1 shrink-0 ' + (
                        isActive
                          ? 'bg-zinc-800 text-[#D7FF00] font-bold border border-[#D7FF00]/50 shadow-xs'
                          : 'bg-zinc-900/70 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-white/5 transition-colors'
                      )}
                    >
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slide Body (Scrollable with mobile touch momentum) */}
            <div className="flex-1 overflow-y-auto pr-1 py-1 space-y-3 sm:space-y-3.5 touch-pan-y">
              
              {/* SLIDE 0: PENGENALAN */}
              {currentGuideSlide === 0 && (
                <div className="space-y-3 animate-filter-reveal">
                  <div className="space-y-1">
                    <span className="text-[9px] sm:text-[10px] uppercase font-mono font-black text-[#D7FF00] bg-[#D7FF00]/10 px-2.5 py-0.5 rounded-full border border-[#D7FF00]/20">
                      PENGENALAN PLATFORM
                    </span>
                    <h2 className="text-base sm:text-xl font-black text-white">
                      Selamat Datang ke SCRIM HUB
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed font-normal">
                      Web app untuk kira markah scrim PUBG Mobile, buat poster standings &amp; simpan rekod team. Percuma untuk host &amp; squad.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 pt-1">
                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <span className="text-[9px] font-black uppercase text-[#D7FF00] bg-[#D7FF00]/10 px-2 py-0.5 rounded inline-block">1. Format PMGC</span>
                      <h4 className="text-xs font-bold text-white">Standard 10-Point</h4>
                      <p className="text-[11px] text-zinc-400 leading-snug">#1 (10pts), #2 (6pts), #3 (5pts) sampai #8 (1pt) + 1 point setiap Elim.</p>
                    </div>
                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <span className="text-[9px] font-black uppercase text-[#D7FF00] bg-[#D7FF00]/10 px-2 py-0.5 rounded inline-block">2. Poster HD</span>
                      <h4 className="text-xs font-bold text-white">Live Standings</h4>
                      <p className="text-[11px] text-zinc-400 leading-snug">Export terus jadi poster PNG atau copy teks untuk WhatsApp &amp; Discord.</p>
                    </div>
                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <span className="text-[9px] font-black uppercase text-[#D7FF00] bg-[#D7FF00]/10 px-2 py-0.5 rounded inline-block">3. Cloud Sync</span>
                      <h4 className="text-xs font-bold text-white">Simpan Rekod</h4>
                      <p className="text-[11px] text-zinc-400 leading-snug">Log masuk sebagai Host untuk save sesi ke Cloud &amp; update Team Matrix.</p>
                    </div>
                  </div>
                </div>
              )}

              {/* SLIDE 1: PANDUAN QUICK SCORER (TEKANAN UTAMA) */}
              {currentGuideSlide === 1 && (
                <div className="space-y-3 animate-filter-reveal">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] sm:text-[10px] uppercase font-mono font-black text-[#D7FF00] bg-[#D7FF00]/10 px-2.5 py-0.5 rounded-full border border-[#D7FF00]/20">
                        PANDUAN 1: QUICK SCORER
                      </span>
                      <span className="text-[9px] sm:text-[10px] font-bold text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded-md border border-white/5">Tanpa Perlu Login</span>
                    </div>
                    <h2 className="text-base sm:text-xl font-black text-white">
                      Cara Guna Quick Scorer (Kiraan Pantas)
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed font-normal">
                      Buka dan terus isi markah untuk match harian.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">1</span>
                        <h4 className="text-xs font-bold text-white">Pilih Match</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Tap <strong>Match 1</strong> sampai <strong>Match 5</strong> atau tekan <strong>+ Match</strong> untuk tambah pusingan.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">2</span>
                        <h4 className="text-xs font-bold text-white">Isi Nama Team</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Taip nama team kat ruang <em>Team Name</em> atau guna <strong>Import WA</strong>. Nama team akan sync ke match lain.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">3</span>
                        <h4 className="text-xs font-bold text-white">Pilih Placement &amp; Elims</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Pilih rank (cth: <code>#1</code>) &amp; masuk Elims. Markah dan badge WWCD dikira terus.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">4</span>
                        <h4 className="text-xs font-bold text-white">Export Poster PNG</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Check Live Leaderboard &amp; tekan <strong>Export PNG</strong> untuk download poster.
                      </p>
                    </div>
                  </div>

                  <div className="p-2.5 sm:p-3 bg-zinc-900/80 border border-[#D7FF00]/30 rounded-xl sm:rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[11px] sm:text-xs text-zinc-300 leading-snug">
                      <strong>Tip:</strong> Guna butang <em>Tambah/Kurang Team</em> untuk tetapkan 2 hingga 24 slot skuad.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseGuide();
                        navigateToTab('scorer');
                      }}
                      className="w-full sm:w-auto px-3.5 py-2 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl text-xs transition flex items-center justify-center gap-1.5 shrink-0 active:scale-95"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Buka Quick Scorer →</span>
                    </button>
                  </div>
                </div>
              )}

              {/* SLIDE 2: PANDUAN HOST WORKSPACE (TEKANAN UTAMA) */}
              {currentGuideSlide === 2 && (
                <div className="space-y-3 animate-filter-reveal">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] sm:text-[10px] uppercase font-mono font-black text-black bg-[#D7FF00] px-2.5 py-0.5 rounded-full border border-[#D7FF00]">
                        PANDUAN 2: HOST WORKSPACE
                      </span>
                      <span className="text-[9px] sm:text-[10px] font-bold text-[#D7FF00] bg-[#D7FF00]/10 px-2 py-0.5 rounded-md border border-[#D7FF00]/20">Simpanan Cloud</span>
                    </div>
                    <h2 className="text-base sm:text-xl font-black text-white">
                      Cara Guna Host Workspace (Penganjur Rasmi)
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed font-normal">
                      Untuk host liga, qualifier atau scrim harian yang nak rekod tersimpan dalam Cloud.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">1</span>
                        <h4 className="text-xs font-bold text-white">Daftar Akaun Host</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Log masuk atau daftar dengan email untuk buka akses save ke Cloud.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">2</span>
                        <h4 className="text-xs font-bold text-white">Buat Sesi Baru</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Tekan <strong>Sesi Baru</strong>, kemudian set tajuk, format Scrim/Tour &amp; bilangan match.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">3</span>
                        <h4 className="text-xs font-bold text-white">Isi Markah &amp; Live Ranking</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Isi rank &amp; Elims macam biasa sambil preview poster standings kat sebelah kanan.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#D7FF00] text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">4</span>
                        <h4 className="text-xs font-bold text-white">Lock Sesi Bila Tamat</h4>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug pl-7">
                        Lepas habis semua match, tekan <strong>Lock Keputusan</strong> supaya markah tak diubah lagi.
                      </p>
                    </div>
                  </div>

                  <div className="p-2.5 sm:p-3 bg-zinc-900 border border-white/10 text-white rounded-xl sm:rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[11px] sm:text-xs text-zinc-300 leading-snug">
                      <strong>Ciri Penganjur:</strong> Boleh jemput <em>Co-Host</em> isi markah serentak dan muat naik logo penaja rasmi.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseGuide();
                        navigateToTab('admin');
                      }}
                      className="w-full sm:w-auto px-3.5 py-2 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-[0_0_20px_rgba(215, 255, 0,0.18)] shrink-0 active:scale-95"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-black" />
                      <span>Buka Host Workspace →</span>
                    </button>
                  </div>
                </div>
              )}

              {/* SLIDE 3: HISTORY & DATABASE */}
              {currentGuideSlide === 3 && (
                <div className="space-y-3 animate-filter-reveal">
                  <div className="space-y-1">
                    <span className="text-[9px] sm:text-[10px] uppercase font-mono font-black text-zinc-300 bg-zinc-900 px-2.5 py-0.5 rounded-full border border-white/10">
                       REKOD &amp; ANALITIK
                    </span>
                    <h2 className="text-base sm:text-xl font-black text-white">
                      Arkib History &amp; Database Prestasi
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed font-normal">
                      Semua sesi yang dah save akan masuk ke tab Rekod dan Team Matrix.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                    <div className="p-2.5 sm:p-3.5 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-[#D7FF00]"/>
                        <span>Tab Rekod (Arkib Sesi)</span>
                      </h4>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        Senarai scrim &amp; tournament lepas. Tap mana-mana sesi untuk tengok scoreboard penuh atau edit balik kalau ada silap.
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-3.5 bg-zinc-900/60 rounded-xl sm:rounded-2xl space-y-1">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Database className="w-4 h-4 text-[#D7FF00]"/>
                        <span>Tab Teams (Team Matrix)</span>
                      </h4>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        Ranking team ikut total points, Elims, WWCD &amp; graf prestasi setiap scrim.
                      </p>
                    </div>
                  </div>

                  <div className="p-2.5 sm:p-3 bg-pink-950/50 border border-pink-500/25 rounded-xl sm:rounded-2xl flex items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-black uppercase text-pink-400">Export ke IG Story</span>
                      <p className="text-[11px] text-zinc-300 leading-snug">
                        Dalam tab Teams, pilih mana-mana team dan tekan <strong>Story 9:16</strong> untuk download kad statistik.
                      </p>
                    </div>
                  </div>
                </div>
              )}

            </div>

            {/* Modal Footer Controls (Next / Prev & Indicators) */}
            <div className="flex items-center justify-between border-t border-white/5 pt-2.5 sm:pt-3 flex-shrink-0 gap-2">
              <button
                type="button"
                onClick={() => setCurrentGuideSlide(prev => Math.max(prev - 1, 0))}
                disabled={currentGuideSlide === 0}
                className="px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 transition flex items-center gap-1 disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden xs:inline sm:inline">Sebelumnya</span>
              </button>

              {/* Progress Dots */}
              <div className="flex items-center gap-1.5">
                {[0, 1, 2, 3].map(dotIdx => (
                  <button
                    key={dotIdx}
                    type="button"
                    onClick={() => setCurrentGuideSlide(dotIdx)}
                    className={'h-2 rounded-full transition-all ' + (
                      currentGuideSlide === dotIdx 
                        ? 'w-5 sm:w-6 bg-[#D7FF00]' 
                        : 'w-2 bg-zinc-700 hover:bg-zinc-600'
                    )}
                    title={`Lompat ke slide ${dotIdx + 1}`}
                  />
                ))}
              </div>

              {currentGuideSlide < 3 ? (
                <button
                  type="button"
                  onClick={() => setCurrentGuideSlide(prev => Math.min(prev + 1, 3))}
                  className="px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black bg-[#D7FF00] hover:bg-[#c2e600] text-black transition flex items-center gap-1 shadow-xs active:scale-95 shrink-0"
                >
                  <span>Seterusnya</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCloseGuide}
                  className="px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black bg-zinc-900 hover:bg-zinc-800 text-[#D7FF00] border border-white/10 transition flex items-center gap-1.5 shadow-sm active:scale-95 shrink-0"
                >
                  <span>Selesai</span>
                </button>
              )}
            </div>

          </div>
        </div>
      )}

      {/* AUTH MODAL (LOGIN / SIGN UP FOR GUEST-PLAYGROUND & DASHBOARD) */}
      {isAuthModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsAuthModalOpen(false);
              setPendingCloudSync(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="glass-modal rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-5 relative"
          >
            <button
              type="button"
              onClick={() => {
                setIsAuthModalOpen(false);
                setPendingCloudSync(false);
              }}
              className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            {pendingCloudSync && (
              <div className="p-3 bg-[#D7FF00]/10 border border-[#D7FF00]/20 rounded-2xl text-xs text-[#D7FF00] font-semibold flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#D7FF00] flex-shrink-0" />
                <span>Data match akan terus save ke Cloud lepas log masuk.</span>
              </div>
            )}

            {renderAuthPortalBody({
              idPrefix: 'auth-modal',
              headingId: 'auth-modal-title',
              subtitleDefault: 'Log masuk untuk buka dashboard host.'
            })}
          </div>
        </div>
      )}

      {/* PASSWORD RECOVERY MODAL (FROM EMAIL RESET LINK) */}
      {isPasswordRecoveryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsPasswordRecoveryModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="password-recovery-title"
            className="glass-modal rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-5 relative"
          >
            <button
              type="button"
              onClick={() => setIsPasswordRecoveryModalOpen(false)}
              className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition cursor-pointer"
              aria-label="Tutup modal reset password"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center space-y-1.5 px-6">
              <div className="w-11 h-11 rounded-2xl bg-[#D7FF00]/15 text-[#D7FF00] border border-[#D7FF00]/25 flex items-center justify-center mx-auto mb-2">
                <LockKeyhole className="w-5 h-5" />
              </div>
              <h2 id="password-recovery-title" className="text-xl font-black tracking-tight text-white">
                Tetapkan Password Baru
              </h2>
              <p className="text-xs text-zinc-400">
                Masukkan password baru untuk akaun {currentUser?.email || 'anda'} (minimum 8 aksara).
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleUpdateAccountPassword({
                  nextPassword: recoveryNewPassword,
                  confirmPassword: recoveryConfirmPassword,
                  setBusy: setIsUpdatingRecoveryPassword,
                  onSuccess: () => {
                    setRecoveryNewPassword('');
                    setRecoveryConfirmPassword('');
                    setIsPasswordRecoveryModalOpen(false);
                    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
                      window.history.replaceState(null, '', window.location.pathname + window.location.search);
                    }
                  }
                });
              }}
              className="space-y-4"
            >
              <div>
                <label htmlFor="recovery-new-password" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Password Baru
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="recovery-new-password"
                    type={showRecoveryPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Minimum 8 aksara"
                    value={recoveryNewPassword}
                    onChange={(e) => setRecoveryNewPassword(e.target.value)}
                    className="w-full min-h-[48px] bg-zinc-900/90 border border-white/15 rounded-xl pl-10 pr-12 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRecoveryPassword((prev) => !prev)}
                    aria-label={showRecoveryPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white transition cursor-pointer"
                  >
                    {showRecoveryPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="recovery-confirm-password" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Sahkan Password Baru
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="recovery-confirm-password"
                    type={showRecoveryPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Taip semula password baru"
                    value={recoveryConfirmPassword}
                    onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                    className="w-full min-h-[48px] bg-zinc-900/90 border border-white/15 rounded-xl pl-10 pr-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D7FF00] transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isUpdatingRecoveryPassword}
                className="w-full min-h-[48px] py-3 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl transition text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isUpdatingRecoveryPassword ? (
                  <>
                    <progress className="loading-spinner loading-spinner-dark w-4 h-4" aria-hidden="true" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Password Baru</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* OCR AI CAPTCHA GATE DIALOG */}
      <React.Suspense fallback={null}>
        <OcrCaptchaModal
          isOpen={Boolean(ocrCaptchaRequest)}
          supabase={supabase}
          fileName={ocrCaptchaRequest?.file?.name || ''}
          externalError={ocrCaptchaRequest?.errorMsg || ''}
          onCancel={() => setOcrCaptchaRequest(null)}
          onConfirm={({ captchaToken, captchaAnswer }) => {
            const pending = ocrCaptchaRequest;
            setOcrCaptchaRequest(null);
            if (pending?.file) {
              startBackgroundOcrScan(pending.file, {
                onSuccess: pending.onSuccess,
                captchaToken,
                captchaAnswer
              });
            }
          }}
        />
      </React.Suspense>

      {/* MODAL 2: DEVELOPER FEEDBACK MODAL */}
      {isFeedbackModalOpen && (
        <div
          onClick={() => setIsFeedbackModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-3xl max-w-md w-full p-6 space-y-4 animate-card-entrance"
          >
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#D7FF00]/10 text-[#D7FF00] border border-[#D7FF00]/20 flex items-center justify-center">
                  <Bug className="w-4 h-4"/>
                </div>
                <div>
                  <h3 className="font-black text-sm text-white">Developer Feedback & Bug Report</h3>
                  <span className="text-[10px] text-zinc-400">Mesej terus ke ry.khor</span>
                </div>
              </div>
              <button 
                onClick={() => setIsFeedbackModalOpen(false)} 
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 uppercase font-bold mb-1">Category</label>
                <select
                  value={feedbackCategory}
                  onChange={(e) => setFeedbackCategory(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white focus:outline-none focus:border-[#D7FF00]"
                >
                  <option value="Bug Report" className="bg-zinc-950 text-white">Bug Report / Error</option>
                  <option value="Feature Request" className="bg-zinc-950 text-white">Feature Request / Suggestion</option>
                  <option value="UI/Design Feedback" className="bg-zinc-950 text-white">UI & Design Feedback</option>
                  <option value="Other Inquiry" className="bg-zinc-950 text-white">General Inquiry</option>
                </select>
              </div>

              <div>
                <label className="block text-zinc-400 uppercase font-bold mb-1">Your Email (Optional)</label>
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="name@email.com (kalau perlu reply)"
                  value={feedbackEmail}
                  onChange={(e) => setFeedbackEmail(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#D7FF00]"
                />
              </div>

              <div>
                <label className="block text-zinc-400 uppercase font-bold mb-1">Message / Issue Details</label>
                <textarea
                  rows="3"
                  required
                  placeholder="Tulis detail bug atau cadangan..."
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#D7FF00]"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFeedbackModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSendingFeedback}
                  className="px-5 py-2 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black shadow-xs"
                >
                  {isSendingFeedback ? 'Sending...' : 'Send Feedback'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: FULL PAGE HOST PROFILE SUMMARY (SCREENSHOT-MATCHED FULL MOBILE SCREEN) */}
      {(isProfileModalOpen || activeTab === 'profile') && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-drawer-title"
          id="profile-drawer-scroll" className="fixed inset-0 z-50 bg-black w-full h-[100dvh] overflow-y-auto no-scrollbar overscroll-contain animate-drawer-up flex flex-col select-none"
        >
          <div className="w-full max-w-md md:max-w-[1560px] mx-auto flex-1 flex flex-col min-h-full pb-36 sm:pb-20 md:px-6 lg:px-10 xl:px-12 animate-linear-open">
            {/* Top Frosted Glass Cover Banner */}
            <div className="relative h-44 md:h-60 lg:h-64 w-full overflow-hidden glass-panel shrink-0 rounded-b-3xl md:rounded-3xl md:mt-4">
              {/* Header Navigation: Back / Close & Quick Edit */}
              <div className="relative z-10 flex items-center justify-between px-5 pt-6 sm:pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileModalOpen(false);
                    if (activeTab === 'profile') {
                      handleNavigateBackTab();
                    }
                  }}
                  aria-label="Kembali"
                  className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white hover:bg-black/70 active:scale-95 transition cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                {currentUser && (
                  <button
                    type="button"
                    onClick={toggleEditProfileMode}
                    aria-label={isEditProfileMode ? "Tutup Edit" : "Edit Profile"}
                    className={`w-10 h-10 md:w-auto md:px-4 rounded-full backdrop-blur-md flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer ${
                      isEditProfileMode
                        ? 'bg-[#D7FF00] text-black font-black'
                        : 'bg-black/50 text-zinc-300 hover:text-white hover:bg-black/70'
                    }`}
                  >
                    <Edit3 className="w-4 h-4 stroke-[2.2]" />
                    <span className="hidden md:inline text-xs font-bold">{isEditProfileMode ? "Tutup Edit" : "Edit Profile"}</span>
                  </button>
                )}
              </div>
            </div>

            {!currentUser ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 my-auto">
                <div className="w-20 h-20 rounded-3xl bg-zinc-900 flex items-center justify-center text-[#D7FF00] shadow-xl">
                  <User className="w-10 h-10" />
                </div>
                <div className="space-y-1.5 max-w-xs">
                  <h3 className="text-lg font-black text-white">Profil &amp; Akaun Host</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Log masuk untuk tengok profile, statistik sesi &amp; rekod Cloud.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  className="px-6 py-3 rounded-2xl bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black text-xs transition active:scale-95 shadow-[0_0_20px_rgba(215,255,0,0.3)] cursor-pointer flex items-center gap-2"
                >
                  <User className="w-4 h-4 text-black" />
                  <span>Log Masuk / Daftar Akaun</span>
                </button>
              </div>
            ) : (
              <>
            {/* Overlapping Profile Avatar + Display Name + Badges */}
            <div className="relative -mt-16 md:-mt-20 flex flex-col md:flex-row items-center md:items-end justify-between px-5 md:px-6 lg:px-8 pb-6 gap-6">
              <div className="flex flex-col md:flex-row items-center md:items-end gap-4 md:gap-6 text-center md:text-left">
                <div className="relative">
                  <div className="w-28 h-28 md:w-36 md:h-36 rounded-full p-1 bg-black shadow-2xl">
                    <div className="w-full h-full rounded-full overflow-hidden bg-zinc-900 flex items-center justify-center">
                      {avatarDisplaySrc ? (
                        <img
                          src={avatarDisplaySrc}
                          alt="Profile Avatar"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-zinc-800 flex items-center justify-center font-black text-2xl md:text-3xl text-[#D7FF00]">
                          {(profileName || activeOrganizationName || 'H').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Camera / Upload Badge */}
                  <label
                    title="Tukar foto profil"
                    className="absolute bottom-1 right-1 w-8 h-8 md:w-9 md:h-9 rounded-full bg-[#D7FF00] hover:bg-[#c2e600] text-black flex items-center justify-center cursor-pointer shadow-lg active:scale-90 transition hover:scale-105"
                  >
                    <Camera className="w-4 h-4 stroke-[2.5]" />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setAvatarFile(e.target.files[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Display Name & Badges */}
                <div className="space-y-1.5">
                  <h3 id="profile-drawer-title" className="text-xl md:text-3xl font-black text-white tracking-tight">
                    {profileName || activeOrganizationName || 'Host Penganjur'}
                  </h3>

                  {/* Badges: Verified Host & Joined Date */}
                  <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] md:text-xs font-black bg-[#D7FF00]/15 text-[#D7FF00] shadow-xs">
                      <Crown className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Verified Host</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] md:text-xs font-semibold bg-zinc-800/80 text-zinc-300">
                      <Clock className="w-3 h-3 text-zinc-400" />
                      <span>{formattedDateJoined}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Desktop Quick Action */}
              <div className="hidden md:flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleEditProfileMode}
                  className="px-4 py-2.5 rounded-2xl bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black text-xs transition active:scale-95 shadow-[0_0_20px_rgba(215,255,0,0.2)] flex items-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 stroke-[2.5]" />
                  <span>{isEditProfileMode ? 'Tutup Edit' : 'Edit Profile'}</span>
                </button>
              </div>
            </div>

            {/* INLINE EDIT MODE FORM (Vercel Hairline Panel — Zero Nested Icon Cards) */}
            {isEditProfileMode && (
              <div className="px-5 md:px-6 lg:px-8 mb-6 origin-top animate-dropdown-reveal">
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-3xl border border-white/[0.08] bg-[#09090B]/90 overflow-hidden"
                >
                  <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                    <h4 className="text-sm font-semibold text-white tracking-tight">Edit Profile</h4>
                    <button
                      type="button"
                      onClick={() => setIsEditProfileMode(false)}
                      className="text-xs font-medium text-zinc-400 hover:text-white transition px-2.5 py-1 rounded-lg border border-white/[0.08] hover:border-white/[0.2] cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>

                  <div className="p-4 sm:p-6 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                      <div className="md:col-span-1">
                        <label className="block text-zinc-400 uppercase font-mono font-medium mb-1.5 text-[10px] tracking-wider">
                          Nama Paparan (Display Name)
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="name"
                          placeholder="cth: RYKHOR Esports Organizer"
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          className="w-full bg-black/60 border border-white/[0.1] focus:border-white/[0.3] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none font-semibold transition"
                        />
                      </div>

                      <div className="md:col-span-1">
                        <label className="block text-zinc-400 uppercase font-mono font-medium mb-1.5 text-[10px] tracking-wider">
                          Contact
                        </label>
                        <input
                          type="text"
                          autoComplete="tel"
                          placeholder="+60123456789 atau @username"
                          value={profileContact}
                          onChange={(e) => setProfileContact(e.target.value)}
                          className="w-full bg-black/60 border border-white/[0.1] focus:border-white/[0.3] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none transition"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-zinc-400 uppercase font-mono font-medium mb-1.5 text-[10px] tracking-wider">
                          Bio
                        </label>
                        <textarea
                          rows="3"
                          placeholder="Peraturan kejohanan, jadual mingguan, slot pendaftaran..."
                          value={profileBio}
                          onChange={(e) => setProfileBio(e.target.value)}
                          className="w-full bg-black/60 border border-white/[0.1] focus:border-white/[0.3] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none transition"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => setIsEditProfileMode(false)}
                        className="px-3.5 py-2 rounded-lg border border-white/[0.1] hover:border-white/[0.2] text-zinc-300 font-medium text-xs cursor-pointer transition"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingProfile}
                        className="px-4 py-2 rounded-lg bg-[#D7FF00] hover:bg-[#c2e600] text-black font-semibold text-xs cursor-pointer transition flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                      >
                        {isSavingProfile ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Menyimpan...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>Simpan Profil</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {/* SECTION 1: SESI DIANJURKAN (Compact — 3 Latest Scrims) */}
            <div className="px-5 md:px-6 lg:px-8 mb-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                <div className="px-3.5 sm:px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h4 className="text-xs sm:text-sm font-semibold text-white tracking-tight">Sesi Dianjurkan</h4>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                      {adminHostedScrims.length > 3 ? `3 / ${adminHostedScrims.length}` : adminHostedScrims.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileModalOpen(false);
                        navigateToTab('history');
                      }}
                      className="h-7 px-2.5 rounded-lg border border-white/[0.08] hover:border-white/[0.2] hover:bg-white/[0.04] text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <span>Semua</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileModalOpen(false);
                        handleQuickNewSession();
                      }}
                      className="h-7 px-2.5 rounded-lg border border-[#D7FF00]/30 hover:border-[#D7FF00]/60 bg-[#D7FF00]/[0.06] hover:bg-[#D7FF00]/[0.12] text-[11px] font-medium text-[#D7FF00] inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Sesi Baru</span>
                    </button>
                  </div>
                </div>

                {adminHostedScrims.length > 0 ? (
                  <div className="divide-y divide-white/[0.06]">
                    {adminHostedScrims.slice(0, 3).map((s) => (
                      <div
                        key={s.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setAdminSelectedScrimId(s.id);
                          setIsProfileModalOpen(false);
                          navigateToTab('admin');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setAdminSelectedScrimId(s.id);
                            setIsProfileModalOpen(false);
                            navigateToTab('admin');
                          }
                        }}
                        className="px-3.5 sm:px-4 py-2 min-h-[44px] hover:bg-white/[0.03] active:bg-white/[0.05] flex items-center justify-between gap-2.5 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {s.poster_url ? (
                            <img src={s.poster_url} alt="" className="w-7 h-7 rounded-md object-cover shrink-0" />
                          ) : (
                            <span className="w-7 h-7 rounded-md border border-white/[0.08] font-mono font-bold text-[10px] text-[#D7FF00] flex items-center justify-center shrink-0">
                              {s.event_type === 'Tour' ? 'TR' : 'SC'}
                            </span>
                          )}
                          <div className="min-w-0">
                            <h5 className="text-xs font-semibold text-white truncate group-hover:text-[#D7FF00] transition-colors leading-tight">
                              {s.title || 'Official Scrim'}
                            </h5>
                            <span className="text-[10px] text-zinc-500 font-mono block leading-tight mt-0.5">
                              {s.total_matches || s.matches?.length || 4} Match{s.date ? ` · ${s.date}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-medium ${
                            s.is_finished ? 'text-emerald-400' : 'text-amber-300'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${s.is_finished ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                            <span>{s.is_finished ? 'Selesai' : 'Live'}</span>
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-5 px-4 text-center text-xs text-zinc-500">
                    Belum ada sesi dianjurkan lagi.
                  </div>
                )}
              </div>
            </div>

            {/* SECTION 2: PROFIL & MAKLUMAT (Vercel 3-Column Divider Panel — Zero Nested Cards or Icon Boxes) */}
            <div className="px-5 md:px-6 lg:px-8 mb-6">
              <div className="rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-white tracking-tight">Profil &amp; Maklumat</h4>
                  <button
                    type="button"
                    onClick={toggleEditProfileMode}
                    className="h-8 px-2.5 rounded-lg border border-white/[0.08] hover:border-white/[0.2] hover:bg-white/[0.04] text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <span>{isEditProfileMode ? 'Tutup Edit' : 'Edit'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
                  {/* Cell 1: Official Contact */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
                    <span className="text-[10px] font-mono font-semibold text-zinc-500 uppercase tracking-wider">
                      Contact
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-white line-clamp-2">
                      {profileContact || 'Belum ditetapkan'}
                    </p>
                    {buildSafeContactUrl(profileContact) ? (
                      <a
                        href={buildSafeContactUrl(profileContact)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium text-emerald-400 hover:underline inline-flex items-center gap-1 w-fit"
                      >
                        <span>Buka Chat</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-[10px] font-mono text-zinc-500">
                        {profileContact ? 'Format contact teks' : 'Tekan edit untuk isi'}
                      </span>
                    )}
                  </div>

                  {/* Cell 2: Bio & Rules */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
                    <span className="text-[10px] font-mono font-semibold text-zinc-500 uppercase tracking-wider">
                      Bio
                    </span>
                    <p className="text-xs sm:text-sm text-zinc-300 line-clamp-3 leading-relaxed">
                      {profileBio || 'Host PUBG Mobile Scrims.'}
                    </p>
                    <span className="text-[10px] font-mono text-zinc-500">Terkini</span>
                  </div>

                  {/* Cell 3: Clan / Organization */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between gap-2.5">
                    <span className="text-[10px] font-mono font-semibold text-zinc-500 uppercase tracking-wider">
                      Organisasi
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {activeOrganizationName || 'Clan Utama'}
                    </p>
                    <span className="text-[10px] font-mono text-sky-400">Akaun Aktif</span>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 3: KESELAMATAN & PASSWORD */}
            <div className="px-5 md:px-6 lg:px-8 mb-6">
              <div className="rounded-3xl border border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-white tracking-tight">Keselamatan &amp; Password</h4>
                    <p className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">{currentUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsChangePasswordOpen((prev) => !prev)}
                    className="h-9 px-3 rounded-lg border border-white/[0.1] hover:border-white/[0.22] hover:bg-white/[0.05] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <LockKeyhole className="w-3.5 h-3.5 text-[#D7FF00]" />
                    <span>{isChangePasswordOpen ? 'Tutup' : 'Tukar Password'}</span>
                  </button>
                </div>

                {isChangePasswordOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleUpdateAccountPassword({
                        nextPassword: newAccountPassword,
                        confirmPassword: confirmAccountPassword,
                        setBusy: setIsSavingPassword,
                        onSuccess: () => {
                          setNewAccountPassword('');
                          setConfirmAccountPassword('');
                          setIsChangePasswordOpen(false);
                        }
                      });
                    }}
                    className="p-4 sm:p-5 space-y-3.5"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label htmlFor="profile-new-password" className="block text-zinc-400 uppercase font-mono font-medium mb-1.5 text-[10px] tracking-wider">
                          Password Baru (Min. 8 aksara)
                        </label>
                        <div className="relative">
                          <input
                            id="profile-new-password"
                            type={showNewAccountPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            placeholder="••••••••"
                            value={newAccountPassword}
                            onChange={(e) => setNewAccountPassword(e.target.value)}
                            className="w-full min-h-[44px] bg-black/60 border border-white/[0.1] focus:border-[#D7FF00] rounded-xl pl-3.5 pr-11 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none transition"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewAccountPassword((prev) => !prev)}
                            aria-label={showNewAccountPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                          >
                            {showNewAccountPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="profile-confirm-password" className="block text-zinc-400 uppercase font-mono font-medium mb-1.5 text-[10px] tracking-wider">
                          Sahkan Password Baru
                        </label>
                        <input
                          id="profile-confirm-password"
                          type={showNewAccountPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          placeholder="Taip semula password baru"
                          value={confirmAccountPassword}
                          onChange={(e) => setConfirmAccountPassword(e.target.value)}
                          className="w-full min-h-[44px] bg-black/60 border border-white/[0.1] focus:border-[#D7FF00] rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none transition"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsChangePasswordOpen(false);
                          setNewAccountPassword('');
                          setConfirmAccountPassword('');
                        }}
                        className="px-3.5 py-2 rounded-lg border border-white/[0.1] hover:border-white/[0.2] text-zinc-300 font-medium text-xs cursor-pointer transition"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingPassword}
                        className="px-4 py-2 rounded-lg bg-[#D7FF00] hover:bg-[#c2e600] text-black font-semibold text-xs cursor-pointer transition flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                      >
                        {isSavingPassword ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Menyimpan...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>Simpan Password</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* BOTTOM ACTIONS: LOGOUT */}
            <div className="mt-auto px-5 md:px-6 lg:px-8 pt-2 pb-6 flex justify-center">
              {currentUser && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full md:max-w-md py-3 px-5 rounded-lg border border-rose-500/25 hover:border-rose-500/45 bg-rose-500/[0.06] hover:bg-rose-500/[0.12] text-rose-400 font-medium text-xs sm:text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Log Keluar Akaun</span>
                </button>
              )}
            </div>
          </>
        )}
          </div>
        </div>
      )}

      {/* MODAL: PENGURUSAN PASUKAN & LOGO (MASTER ADMIN) */}
      {isTeamManagerModalOpen && isMasterAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pengurusan Pasukan & Logo"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => {
            if (logoCropSource) setLogoCropSource(null);
            else if (mergeTeamDraft) setMergeTeamDraft(null);
            else if (editingTeam) setEditingTeam(null);
            else setIsTeamManagerModalOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg glass-modal rounded-3xl p-5 sm:p-6 space-y-4 h-[82dvh] sm:h-[78vh] flex flex-col relative animate-card-entrance overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#D7FF00] flex items-center justify-center text-black font-black shrink-0 shadow-sm">
                  <Crown className="w-5 h-5 text-black" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-sm sm:text-base text-white truncate">
                    Pengurusan Pasukan &amp; Logo
                  </h3>
                  <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                    {currentUser?.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (logoCropSource) setLogoCropSource(null);
                  else if (mergeTeamDraft) setMergeTeamDraft(null);
                  else if (editingTeam) setEditingTeam(null);
                  else setIsTeamManagerModalOpen(false);
                }}
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Hidden File Input for Logo upload */}
            <input
              type="file"
              ref={logoFileInputRef}
              accept="image/*"
              onChange={handleUploadLogoFile}
              className="hidden"
            />

            {/* View A: Crop Logo OR Merge Teams OR Edit Team Form */}
            {editingTeam && logoCropSource ? (
              <React.Suspense fallback={<div className="py-12 text-center text-xs text-zinc-400">Memuatkan cropper...</div>}>
                <TeamLogoCropper
                  key={logoCropSource}
                  imageSrc={logoCropSource}
                  teamName={editingTeam.name}
                  isSubmitting={isUploadingTeamLogo}
                  onCancel={() => setLogoCropSource(null)}
                  onConfirm={handleConfirmLogoCrop}
                />
              </React.Suspense>
            ) : mergeTeamDraft ? (
              <div className="space-y-4 overflow-y-auto pr-0.5 flex-1 overscroll-contain">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setMergeTeamDraft(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-[#D7FF00] transition cursor-pointer min-h-[36px]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Kembali ke Senarai</span>
                  </button>
                  <span className="text-[10px] font-mono font-bold text-[#D7FF00] uppercase tracking-wider">
                    Gabung Duplikat
                  </span>
                </div>

                {/* Auto-detected near-duplicate pairs */}
                {potentialDuplicatePairs.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-black border border-amber-400/25 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                        Duplikat Dikesan ({potentialDuplicatePairs.length})
                      </span>
                      <span className="text-[10px] text-zinc-400">Tap untuk pilih</span>
                    </div>
                    <div className="space-y-2 max-h-40 overflow-y-auto pr-0.5">
                      {potentialDuplicatePairs.map((pair, pIdx) => (
                        <div
                          key={`${pair.source.name}_${pair.target.name}_${pIdx}`}
                          className="p-2.5 rounded-xl bg-[#19191E] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate">
                              <span className="text-zinc-400 line-through mr-1.5">{pair.source.name}</span>
                              <span className="text-[#D7FF00]">→ {pair.target.name}</span>
                            </p>
                            <p className="text-[10px] text-zinc-500 mt-0.5">{pair.reason}</p>
                          </div>
                          <button
                            type="button"
                            disabled={mergeTeamDraft.isSubmitting}
                            onClick={() =>
                              setMergeTeamDraft({
                                sourceName: pair.source.name,
                                targetName: pair.target.name,
                                isSubmitting: false
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#D7FF00]/15 hover:bg-[#D7FF00] text-[#D7FF00] hover:text-black text-[11px] font-black transition shrink-0 cursor-pointer"
                          >
                            Pilih
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Manual Source -> Target Merge Form */}
                <div className="p-4 rounded-2xl bg-[#19191E] space-y-3.5">
                  <div>
                    <label className="block text-[11px] uppercase font-bold text-zinc-400 mb-1.5">
                      Team Lama / Salah Ejaan (Akan Digabung)
                    </label>
                    <select
                      value={mergeTeamDraft.sourceName || ''}
                      onChange={(e) => setMergeTeamDraft(prev => ({ ...prev, sourceName: e.target.value }))}
                      className="w-full bg-[#111114] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-bold focus:outline-none focus:ring-1 focus:ring-[#D7FF00]"
                    >
                      <option value="">-- Pilih team asal --</option>
                      {allManageableTeams.map(t => (
                        <option key={`src_${t.id}_${t.name}`} value={t.name}>
                          {t.name} [{t.tag}]
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex justify-center">
                    <div className="w-8 h-8 rounded-full bg-zinc-950 border border-white/10 flex items-center justify-center text-[#D7FF00]">
                      <GitMerge className="w-4 h-4" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase font-bold text-zinc-400 mb-1.5">
                      Team Rasmi / Kekal (Sasaran)
                    </label>
                    <select
                      value={mergeTeamDraft.targetName || ''}
                      onChange={(e) => setMergeTeamDraft(prev => ({ ...prev, targetName: e.target.value }))}
                      className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-bold focus:outline-none focus:border-[#D7FF00]"
                    >
                      <option value="">-- Pilih team rasmi --</option>
                      {allManageableTeams
                        .filter(t => t.name !== mergeTeamDraft.sourceName)
                        .map(t => (
                          <option key={`tgt_${t.id}_${t.name}`} value={t.name}>
                            {t.name} [{t.tag}]
                          </option>
                        ))}
                    </select>
                  </div>

                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Semua rekod match, Elims, WWCD dan mata daripada team lama akan dipindahkan terus ke team rasmi dan disimpan sebagai alias kekal.
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMergeTeamDraft(null)}
                    className="flex-1 py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={
                      mergeTeamDraft.isSubmitting ||
                      !mergeTeamDraft.sourceName ||
                      !mergeTeamDraft.targetName ||
                      mergeTeamDraft.sourceName === mergeTeamDraft.targetName
                    }
                    onClick={() => handleMergeTeams(mergeTeamDraft.sourceName, mergeTeamDraft.targetName)}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] disabled:opacity-40 text-black text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                  >
                    {mergeTeamDraft.isSubmitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-black" />
                        <span>Menggabung...</span>
                      </>
                    ) : (
                      <>
                        <GitMerge className="w-3.5 h-3.5 text-black" />
                        <span>Gabung Sekarang</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : editingTeam ? (
              <div className="space-y-4 overflow-y-auto pr-0.5 flex-1 overscroll-contain">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setLogoCropSource(null);
                      setEditingTeam(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-[#D7FF00] transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Kembali ke Senarai</span>
                  </button>
                  <span className="text-[10px] text-zinc-500 font-mono font-bold truncate max-w-[150px]">
                    {editingTeam.id}
                  </span>
                </div>

                {/* Logo Editor Card */}
                <div className="p-4 rounded-2xl bg-[#19191E] space-y-3">
                  <label className="block text-[11px] uppercase font-bold text-zinc-400">
                    Gambar Logo Pasukan
                  </label>
                  <div className="flex items-center gap-4">
                    {editingTeam.logo_url ? (
                      <div className="relative group shrink-0">
                        <img
                          src={editingTeam.logo_url}
                          alt="Logo Preview"
                          className="w-18 h-18 sm:w-20 sm:h-20 rounded-3xl object-cover bg-[#111114]"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingTeam(prev => ({ ...prev, logo_url: '' }))}
                          title="Buang logo"
                          className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer transition"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-3xl bg-zinc-900 border border-dashed border-white/20 flex flex-col items-center justify-center text-zinc-500 shrink-0">
                        <Camera className="w-6 h-6 mb-1 text-zinc-500" />
                        <span className="text-[9px] font-bold">Tiada Logo</span>
                      </div>
                    )}

                    <div className="space-y-2 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => logoFileInputRef.current?.click()}
                        disabled={isUploadingTeamLogo}
                        className="w-full py-2.5 px-3 rounded-xl bg-[#25252D] hover:bg-[#2F2F38] text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                      >
                        {isUploadingTeamLogo ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#D7FF00]" />
                            <span>Memuat naik...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 text-[#D7FF00]" />
                            <span>Pilih &amp; Crop Gambar</span>
                          </>
                        )}
                      </button>

                      {editingTeam.logo_url && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleOpenExistingLogoCrop}
                            className="flex-1 py-1.5 px-2.5 rounded-xl bg-[#25252D] hover:bg-[#2F2F38] text-[10px] font-bold text-[#D7FF00] inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.98]"
                          >
                            <Crop className="w-3 h-3" />
                            <span>Crop Logo Ini</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTeam(prev => ({ ...prev, logo_url: '' }))}
                            className="py-1.5 px-2.5 rounded-xl text-[10px] font-bold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            Padam
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-1">
                      Atau paste link URL gambar:
                    </label>
                    <input
                      type="url"
                      value={editingTeam.logo_url || ''}
                      onChange={(e) => setEditingTeam(prev => ({ ...prev, logo_url: e.target.value }))}
                      placeholder="https://... (PNG/JPG/WEBP)"
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#D7FF00] font-mono transition placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                {/* Team Name & Tag Input */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] uppercase font-bold text-zinc-400 mb-1.5">
                      Nama Penuh Pasukan
                    </label>
                    <input
                      type="text"
                      required
                      value={editingTeam.name || ''}
                      onChange={(e) => setEditingTeam(prev => ({ ...prev, name: e.target.value }))}
                      placeholder="cth: Geek Fam MY"
                      className="w-full bg-zinc-950/70 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-[#D7FF00] font-bold transition placeholder:text-zinc-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase font-bold text-zinc-400 mb-1.5">
                      Tag Singkatan Pasukan (Contoh: GEEK, SEM9)
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={editingTeam.tag || ''}
                      onChange={(e) => setEditingTeam(prev => ({ ...prev, tag: e.target.value.toUpperCase() }))}
                      placeholder="cth: GEEK"
                      className="w-full bg-zinc-950/70 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-[#D7FF00] font-mono font-bold transition uppercase placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                {/* Quick Merge Shortcut */}
                {!editingTeam._isNew && (
                  <button
                    type="button"
                    onClick={() => {
                      const original = editingTeam._originalName || editingTeam.name;
                      setMergeTeamDraft({
                        sourceName: original,
                        targetName: '',
                        isSubmitting: false
                      });
                    }}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-white/10 text-zinc-300 hover:text-[#D7FF00] text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <GitMerge className="w-3.5 h-3.5 text-[#D7FF00]" />
                    <span>Gabung team ini ke team lain...</span>
                  </button>
                )}

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingTeam(null)}
                    className="flex-1 py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isSavingTeam || !editingTeam.name?.trim()}
                    onClick={() => handleSaveTeamDetails(editingTeam)}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] disabled:opacity-50 text-black text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-[0_0_15px_rgba(215,255,0,0.2)] active:scale-[0.98]"
                  >
                    {isSavingTeam ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-black" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5 text-black" />
                        <span>Simpan Perubahan</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              /* View B: Search and Simple Team List */
              <>
                {/* Search Bar & Add Button */}
                <div className="space-y-2.5 shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={teamManagerSearch}
                      onChange={(e) => setTeamManagerSearch(e.target.value)}
                      placeholder="Cari nama atau tag pasukan..."
                      className="w-full bg-zinc-950/80 border border-white/10 rounded-xl pl-9 pr-9 py-2.5 text-xs text-white focus:outline-none focus:border-[#D7FF00] font-medium transition placeholder:text-zinc-500"
                    />
                    {teamManagerSearch && (
                      <button
                        type="button"
                        onClick={() => setTeamManagerSearch('')}
                        className="absolute right-3 top-2.5 text-zinc-500 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="text-zinc-400 font-mono">
                      {filteredManageableTeams.length} team
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const firstPair = potentialDuplicatePairs[0];
                          setMergeTeamDraft({
                            sourceName: firstPair?.source?.name || '',
                            targetName: firstPair?.target?.name || '',
                            isSubmitting: false
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-white/10 text-zinc-200 hover:text-[#D7FF00] font-bold transition cursor-pointer"
                      >
                        <GitMerge className="w-3 h-3 text-[#D7FF00]" />
                        <span>Gabung Team</span>
                        {potentialDuplicatePairs.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-amber-400/20 text-amber-300 text-[9px] font-black">
                            {potentialDuplicatePairs.length}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTeam({
                            id: 'tm_new_' + Date.now().toString(36),
                            name: '',
                            tag: '',
                            logo_url: '',
                            _isNew: true
                          });
                        }}
                        className="inline-flex items-center gap-1 text-[#D7FF00] hover:underline font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Team</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Team List */}
                <div className="space-y-2 overflow-y-auto pr-0.5 flex-1 min-h-0 overscroll-contain">
                  {filteredManageableTeams.length > 0 ? (
                    filteredManageableTeams.map((team) => {
                      return (
                        <div
                          key={team.id || team.name}
                          className="p-3 rounded-2xl bg-[#19191E] hover:bg-[#222229] flex items-center justify-between gap-3 transition group"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {team.logo_url ? (
                              <img
                                src={team.logo_url}
                                alt={team.name}
                                className="w-11 h-11 rounded-2xl object-cover shrink-0 bg-[#111114]"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-2xl bg-[#111114] flex items-center justify-center font-black text-xs text-[#D7FF00] shrink-0">
                                {team.tag || team.name.slice(0, 3).toUpperCase()}
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <h4 className="text-xs sm:text-sm font-bold text-white leading-snug break-words group-hover:text-[#D7FF00] transition">
                                {team.name}
                              </h4>
                              <p className="text-[10px] text-zinc-400 font-mono mt-0.5 flex items-center gap-2">
                                <span>Tag: <strong className="text-zinc-300">[{team.tag}]</strong></span>
                                {team.logo_url ? (
                                  <span className="text-emerald-400 flex items-center gap-0.5">
                                    <Check className="w-2.5 h-2.5" /> Ada Logo
                                  </span>
                                ) : (
                                  <span className="text-zinc-500">Tiada Logo</span>
                                )}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingTeam({
                                ...team,
                                _originalName: team.name
                              });
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#25252D] group-hover:bg-[#D7FF00] text-zinc-200 group-hover:text-black text-xs font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-zinc-500 text-xs">
                      Tak jumpa team "{teamManagerSearch}".
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {isCreateScrimOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="fixed inset-0" onClick={() => setIsCreateScrimOpen(false)} />
          <div className="relative w-full max-w-lg glass-modal rounded-3xl p-5 sm:p-6 space-y-4 z-10 animate-card-entrance max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-white/5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#D7FF00] text-black flex items-center justify-center font-black">
                  <Plus className="w-4 h-4 stroke-[3]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white">Create Session</h3>
                  <p className="text-[11px] text-zinc-400">Data Saved</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateScrimOpen(false)}
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center bg-[#19191E] p-1 rounded-2xl text-xs">
              <button
                type="button"
                onClick={() => setNewEventType('Scrim')}
                className={'flex-1 py-2 rounded-xl font-black transition flex items-center justify-center gap-1.5 ' + (
                  newEventType === 'Scrim'
                    ? 'bg-[#D7FF00] text-black shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                <span>Scrim</span>
              </button>
              <button
                type="button"
                onClick={() => setNewEventType('Tour')}
                className={'flex-1 py-2 rounded-xl font-black transition flex items-center justify-center gap-1.5 ' + (
                  newEventType === 'Tour'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                <span>Tournament</span>
              </button>
            </div>

            <form onSubmit={handleCreateNewScrim} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] uppercase font-bold text-zinc-300 mb-1">
                  {newEventType === 'Tour' ? 'Nama Tournament' : 'Nama Sesi Scrim'}
                </label>
                <input
                  type="text"
                  placeholder={newEventType === 'Tour' ? 'cth: PMSL SEA Qualifier Season 2' : 'cth: Pro Night Scrim Fast 5 Maps'}
                  value={newScrimTitle}
                  onChange={(e) => setNewScrimTitle(e.target.value)}
                  required
                  className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D7FF00] font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] uppercase font-bold text-zinc-300 mb-1">Kategori / Tier</label>
                  <select
                    value={newScrimTier}
                    onChange={(e) => setNewScrimTier(e.target.value)}
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-2.5 py-2 text-white focus:outline-none focus:border-[#D7FF00] font-semibold"
                  >
                    {TIER_OPTIONS.map(t => (
                      <option key={t} value={t} className="bg-zinc-950 text-white">{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase font-bold text-zinc-300 mb-1">Tarikh</label>
                  <input
                    type="date"
                    value={newScrimDate}
                    onChange={(e) => setNewScrimDate(e.target.value)}
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#D7FF00] font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase font-bold text-zinc-300 mb-1">Nama Penganjur / Host</label>
                <input
                  type="text"
                  placeholder="cth: RYKHOR Esports"
                  value={newHostName}
                  onChange={(e) => setNewHostName(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D7FF00]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase font-bold text-zinc-300 mb-1">Penerangan / Peraturan (Pada Poster)</label>
                <input
                  type="text"
                  placeholder="cth: 16 Pasukan Jemputan, sistem mata rasmi PMGC"
                  value={newScrimDesc}
                  onChange={(e) => setNewScrimDesc(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D7FF00]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase font-bold text-zinc-300 mb-1">Logo Kejohanan (Opsional)</label>
                <label className="flex items-center justify-center gap-1.5 w-full bg-zinc-900 hover:bg-zinc-850 border border-dashed border-white/15 rounded-xl px-3 py-2.5 text-zinc-300 cursor-pointer transition">
                  <Upload className="w-3.5 h-3.5 text-[#D7FF00]" />
                  <span className="truncate">{logoFile ? logoFile.name : 'Pilih Fail Logo Dari Peranti'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setLogoFile(e.target.files[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => setIsCreateScrimOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-zinc-400 hover:text-white hover:bg-zinc-900 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUploadingLogo}
                  className="px-5 py-2.5 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl text-xs transition shadow-[0_0_15px_rgba(215, 255, 0,0.2)] active:scale-95 disabled:opacity-50"
                >
                  {isUploadingLogo ? 'Memproses...' : 'Create Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: EDIT EVENT SETTINGS */}
      {isEditScrimModalOpen && (
        <div
          onClick={() => {
            setIsEditScrimModalOpen(false);
            setEditTargetScrim(null);
          }}
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md overflow-hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[88dvh] sm:max-h-[90vh] flex flex-col overflow-hidden relative z-10 animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-2 duration-200"
          >
            <div className="flex items-center justify-between border-b border-white/5 p-4 sm:p-5 pb-3 shrink-0">
              <h3 id="edit-scrim-modal-title" className="font-black text-sm text-white flex items-center gap-1.5">
                <Edit3 className="w-4 h-4 text-[#D7FF00]"/>
                <span>Edit Event Settings</span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  form="edit-scrim-form"
                  disabled={isSavingEdit}
                  className="sm:hidden px-3.5 py-1.5 rounded-full bg-[#D7FF00] hover:bg-[#c2e600] disabled:opacity-50 text-black font-black text-xs active:scale-95 transition shadow-sm"
                >
                  {isSavingEdit ? 'Saving...' : 'Save'}
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setIsEditScrimModalOpen(false);
                    setEditTargetScrim(null);
                  }} 
                  aria-label="Tutup modal edit"
                  className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form
              id="edit-scrim-form"
              aria-labelledby="edit-scrim-modal-title"
              onSubmit={handleUpdateScrimSettings}
              className="flex flex-col flex-1 min-h-0 text-xs"
            >
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 pt-3 space-y-3.5 overscroll-contain">
                <div className="bg-zinc-900/60 border border-white/5 text-zinc-300 p-2.5 rounded-2xl flex items-center gap-2 text-xs">
                  <Info className="w-4 h-4 text-[#D7FF00] shrink-0" />
                  <span className="leading-snug">
                    Tukar <strong>nama sesi</strong>, <strong>tarikh</strong>, <strong>logo</strong> &amp; <strong>description</strong> kat sini.
                  </span>
                </div>

                <div>
                  <span className="block text-zinc-400 uppercase font-bold mb-1">Event Category</span>
                  <div className="flex items-center bg-zinc-950 p-1 rounded-xl border border-white/10">
                    <button
                      type="button"
                      onClick={() => setEditEventType('Scrim')}
                      className={'flex-1 py-1.5 rounded-lg font-black transition ' + (editEventType === 'Scrim' ? 'bg-[#D7FF00] text-black shadow-xs' : 'text-zinc-400 hover:text-white')}
                    >
                      Scrim
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditEventType('Tour')}
                      className={'flex-1 py-1.5 rounded-lg font-black transition ' + (editEventType === 'Tour' ? 'bg-amber-500 text-white shadow-xs' : 'text-zinc-400 hover:text-white')}
                    >
                      Tournament
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label htmlFor="edit-scrim-title" className="block text-zinc-400 uppercase font-bold mb-1">
                      Event Title <span aria-hidden="true" className="text-[#D7FF00]">*</span>
                    </label>
                    <input
                      id="edit-scrim-title"
                      name="title"
                      type="text"
                      required
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 min-h-[44px] sm:min-h-[40px] text-base sm:text-xs text-white placeholder-zinc-500 focus:outline-none focus-visible:border-[#D7FF00] focus-visible:ring-1 focus-visible:ring-[#D7FF00] font-semibold"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-scrim-date" className="block text-zinc-400 uppercase font-bold mb-1">
                      Tarikh Sesi <span aria-hidden="true" className="text-[#D7FF00]">*</span>
                    </label>
                    <input
                      id="edit-scrim-date"
                      name="date"
                      type="date"
                      required
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 min-h-[44px] sm:min-h-[40px] text-base sm:text-xs text-white [color-scheme:dark] focus:outline-none focus-visible:border-[#D7FF00] focus-visible:ring-1 focus-visible:ring-[#D7FF00] font-semibold font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="edit-scrim-host" className="block text-zinc-400 uppercase font-bold mb-1">
                      Host / Organizer Name <span aria-hidden="true" className="text-[#D7FF00]">*</span>
                    </label>
                    <input
                      id="edit-scrim-host"
                      name="host_name"
                      type="text"
                      required
                      value={editHostName}
                      onChange={(e) => setEditHostName(e.target.value)}
                      className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 min-h-[44px] sm:min-h-[40px] text-base sm:text-xs text-white placeholder-zinc-500 focus:outline-none focus-visible:border-[#D7FF00] focus-visible:ring-1 focus-visible:ring-[#D7FF00] font-semibold"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-scrim-tier" className="block text-zinc-400 uppercase font-bold mb-1">Tier / Division</label>
                    <select
                      id="edit-scrim-tier"
                      name="tier"
                      value={editTier}
                      onChange={(e) => setEditTier(e.target.value)}
                      className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 min-h-[44px] sm:min-h-[40px] text-base sm:text-xs text-white focus:outline-none focus-visible:border-[#D7FF00] focus-visible:ring-1 focus-visible:ring-[#D7FF00] font-semibold"
                    >
                      {TIER_OPTIONS.map(t => (
                        <option key={t} value={t} className="bg-zinc-950 text-white">{t}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-zinc-400 uppercase font-bold mb-1">Event / Poster Logo (Optional)</span>
                  {(() => {
                    const editingLogoUrl = (editTargetScrim || activeAdminScrim)?.logo_url || '';
                    const hasCustomCurrentLogo = Boolean(
                      editingLogoUrl && !editingLogoUrl.includes('images.unsplash.com/photo-1542751371')
                    );
                    const hasActiveLogo = Boolean(editLogoFile) || (hasCustomCurrentLogo && !editRemoveLogo);

                    return (
                      <div className="space-y-2">
                        {hasActiveLogo && (
                          <div className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-zinc-900/70 border border-white/10">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {!editLogoFile && hasCustomCurrentLogo ? (
                                <img
                                  src={editingLogoUrl}
                                  alt="Event logo"
                                  className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/30 flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-4 h-4 text-[#D7FF00]" />
                                </div>
                              )}
                              <span className="text-[11px] font-medium text-zinc-200 truncate">
                                {editLogoFile ? editLogoFile.name : 'Logo poster aktif'}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setEditLogoFile(null);
                                setEditRemoveLogo(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer shrink-0 active:scale-95"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Padam Logo</span>
                            </button>
                          </div>
                        )}

                        {editRemoveLogo && !editLogoFile && (
                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-300">
                            <span>Logo akan dipadam selepas klik Save (guna teks nama host di poster).</span>
                            <button
                              type="button"
                              onClick={() => setEditRemoveLogo(false)}
                              className="font-bold underline hover:text-amber-200 shrink-0 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        )}

                        <label className="flex items-center justify-center gap-2 w-full bg-zinc-900/80 hover:bg-zinc-800 border border-dashed border-white/15 rounded-xl p-2.5 min-h-[44px] text-zinc-300 cursor-pointer transition">
                          <Upload className="w-4 h-4 text-[#D7FF00]"/>
                          <span className="truncate">{editLogoFile ? editLogoFile.name : 'Choose new event logo image'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const picked = e.target.files[0] || null;
                              setEditLogoFile(picked);
                              if (picked) setEditRemoveLogo(false);
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label htmlFor="edit-scrim-contact" className="block text-zinc-400 uppercase font-bold mb-1">Host Contact</label>
                  <input
                    id="edit-scrim-contact"
                    name="host_contact"
                    type="text"
                    value={editContact}
                    onChange={(e) => setEditContact(e.target.value)}
                    placeholder="e.g. +60123456789"
                    className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 min-h-[44px] sm:min-h-[40px] text-base sm:text-xs text-white placeholder-zinc-500 focus:outline-none focus-visible:border-[#D7FF00] focus-visible:ring-1 focus-visible:ring-[#D7FF00]"
                  />
                </div>

                <div>
                  <label htmlFor="edit-scrim-desc" className="block text-zinc-400 uppercase font-bold mb-1">Description & Rules (Shown on Poster)</label>
                  <textarea
                    id="edit-scrim-desc"
                    name="description"
                    rows="2"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-base sm:text-xs text-white placeholder-zinc-500 resize-y focus:outline-none focus-visible:border-[#D7FF00] focus-visible:ring-1 focus-visible:ring-[#D7FF00]"
                  />
                </div>
              </div>

              {/* Pinned Bottom Footer with Safe Area Padding & Full Touch Targets */}
              <div className="flex items-center gap-2.5 p-3.5 sm:p-4 pb-6 sm:pb-4 border-t border-white/10 bg-zinc-950 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditScrimModalOpen(false);
                    setEditTargetScrim(null);
                  }}
                  className="w-1/3 sm:w-auto px-4 py-3 rounded-xl bg-[#19191E] hover:bg-[#23232A] text-zinc-300 font-bold active:scale-95 transition text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="w-2/3 sm:flex-1 px-5 py-3 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] disabled:opacity-50 text-black font-black text-xs sm:text-sm shadow-md active:scale-95 transition text-center"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: PUBLIC DETAILS MODAL */}
      {inspectedScrim && (
        <div
          onClick={() => setInspectedScrim(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-3xl max-w-2xl lg:max-w-3xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 lg:p-7 space-y-4 lg:space-y-5 animate-card-entrance"
          >
            
            <div className="flex items-start justify-between pb-2 gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {inspectedScrim.logo_url ? (
                  <img src={inspectedScrim.logo_url} alt="" className="w-12 h-12 rounded-2xl object-cover bg-[#19191E] shrink-0 mt-0.5" />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-[#19191E] text-[#D7FF00] font-mono font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {inspectedScrim.event_type === 'Tour' ? 'TR' : 'SC'}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-base sm:text-lg font-black text-white leading-snug break-words">
                    {inspectedScrim.title}
                  </h3>

                  {/* Clean, Non-overlapping Metadata Badges */}
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    <span className={'text-[10px] font-black px-2.5 py-0.5 rounded-full font-mono shrink-0 ' + (
                      inspectedScrim.event_type === 'Tour'
                        ? 'bg-[#241B0B] text-amber-300'
                        : 'bg-[#1F240D] text-[#D7FF00]'
                    )}>
                      {(inspectedScrim.event_type || 'Scrim').toUpperCase()}
                    </span>

                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#19191E] text-zinc-300 font-mono shrink-0">
                      {inspectedScrim.tier || 'Tier 1'}
                    </span>

                    {isAuthorizedAdmin(inspectedScrim) ? (
                      <button
                        type="button"
                        onClick={() => openEditScrimModal(inspectedScrim)}
                        title="Klik untuk ubah tarikh sesi"
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-300 hover:text-[#D7FF00] bg-[#19191E] hover:bg-[#23232A] px-2.5 py-0.5 rounded-full transition shrink-0 cursor-pointer"
                      >
                        <Clock className="w-2.5 h-2.5 text-zinc-400" />
                        <span>{inspectedScrim.date || 'Set Tarikh'}</span>
                        <Edit3 className="w-2.5 h-2.5 text-[#D7FF00]" />
                      </button>
                    ) : (
                      inspectedScrim.date && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-400 bg-[#19191E] px-2.5 py-0.5 rounded-full shrink-0">
                          <Clock className="w-2.5 h-2.5 text-zinc-500" />
                          <span>{inspectedScrim.date}</span>
                        </span>
                      )
                    )}

                    {inspectedScrim.is_finished && (
                      <span className="inline-flex items-center gap-1 text-[10px] bg-[#D7FF00] text-black font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>Final</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button 
                type="button"
                onClick={() => setInspectedScrim(null)} 
                className="w-8 h-8 rounded-full bg-[#19191E] hover:bg-[#23232A] flex items-center justify-center text-zinc-400 hover:text-white transition shrink-0 cursor-pointer active:scale-95"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#19191E] p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-[10px] text-zinc-500 uppercase font-bold block">Host / Organizer</span>
                <span className="font-bold text-white">{inspectedScrim.host_name || 'Official Host'}</span>
                <p className="text-[11px] text-zinc-400 mt-0.5">{inspectedScrim.description}</p>
              </div>

              {buildSafeContactUrl(inspectedScrim.host_contact) && (
                <a
                  href={buildSafeContactUrl(inspectedScrim.host_contact)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl text-xs flex items-center gap-1 shadow-sm transition"
                >
                  <MessageCircle className="w-3.5 h-3.5"/>
                  <span>Mesej</span>
                </a>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-white tracking-wider">
                  Live Official Standings
                </span>
              </div>

              <div className="space-y-1.5 h-60 overflow-y-auto">
                {calculateLeaderboard(inspectedScrim, 'overall').map((teamRow) => (
                  <div
                    key={teamRow.teamId}
                    className="p-2.5 bg-[#19191E] rounded-xl flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center space-x-2.5">
                      <span className={'w-6 text-center font-black ' + (teamRow.rank === 1 ? 'text-[#D7FF00]' : 'text-zinc-500')}>
                        #{teamRow.rank}
                      </span>
                      <span className="font-bold text-white">{teamRow.teamName}</span>
                      {teamRow.wwcd > 0 && (
                        <span className="text-[9px] text-[#D7FF00] bg-[#1F240D] px-1.5 py-0.2 rounded font-mono font-bold">
                          WWCD{teamRow.wwcd > 1 ? ` x${teamRow.wwcd}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-3 text-right font-mono shrink-0">
                      <span className="hidden sm:inline text-zinc-500 text-[11px]">{teamRow.placePts} P</span>
                      <span className="text-zinc-400 text-[11px]">{teamRow.killPts} Elims</span>
                      <span className="text-[#D7FF00] font-black text-sm">{teamRow.totalPts} PTS</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-zinc-500 font-mono text-center pt-1">
                *Susunan ikut Total PTS → Placement PTS → Elim PTS → WWCD.
              </p>
            </div>

            <div className="pt-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {isAuthorizedAdmin(inspectedScrim) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditScrimModal(inspectedScrim)}
                      className="px-3.5 py-2 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      <Edit3 className="w-3.5 h-3.5"/>
                      <span>Ubah Info &amp; Tarikh</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAdminSelectedScrimId(inspectedScrim.id);
                        setInspectedScrim(null);
                        navigateToTab('admin');
                      }}
                      className="px-3 py-2 bg-[#19191E] hover:bg-[#23232A] text-zinc-200 font-bold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5"/>
                      <span>Portal Host</span>
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#19191E] text-[11px] font-semibold text-zinc-400">
                    <Lock className="w-3 h-3 text-zinc-500" />
                    <span>Lihat Sahaja</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyDiscordText(inspectedScrim)}
                  className="px-3 py-2 bg-[#19191E] hover:bg-[#23232A] text-zinc-300 font-bold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-zinc-400"/>
                  <span>Salin Teks</span>
                </button>

                {getScrimOcrPosterUrl(inspectedScrim) && (
                  <button
                    type="button"
                    onClick={() => handleDownloadOcrPoster(inspectedScrim)}
                    className="px-3 py-2 bg-[#19191E] hover:bg-[#23232A] text-zinc-300 hover:text-[#D7FF00] font-bold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    <Download className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Poster Original</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setInspectedScrim(null)}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 font-bold rounded-xl text-xs transition"
              >
                Tutup
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL 6: SHOWCASE POST DETAIL MODAL */}
      {inspectedPost && (
        <div
          onClick={() => setInspectedPost(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 animate-card-entrance"
          >
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#D7FF00] text-black font-mono">
                  {inspectedPost.rank || 'Featured'}
                </span>
                <span className="text-xs text-zinc-400 font-mono">{inspectedPost.date}</span>
              </div>
              <button 
                onClick={() => setInspectedPost(null)}
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Media Display */}
            <div className="relative bg-zinc-900/50 rounded-2xl overflow-hidden flex items-center justify-center border border-white/10 p-2 sm:p-4">
              {inspectedPost.platform === 'tiktok' ? (
                <TikTokPreviewCard post={inspectedPost} />
              ) : inspectedPost.media_type === 'video' ? (
                <div className="w-full aspect-video">
                  <video src={safeMediaUrl(inspectedPost.media_url) || undefined} controls className="w-full h-full object-cover rounded-xl" />
                </div>
              ) : (
                <div className="w-full aspect-video">
                  <img src={safeMediaUrl(inspectedPost.media_url) || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=80'} alt={inspectedPost.title} className="w-full h-full object-cover rounded-xl" />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
                  <span className="font-bold text-white">Author: [{inspectedPost.team_tag}] {inspectedPost.author}</span>
                  <span className="font-mono text-[#D7FF00] font-bold">{inspectedPost.tournament}</span>
                </div>
                <h2 className="text-base sm:text-lg font-black text-white">{inspectedPost.title}</h2>
              </div>

              <div className="bg-zinc-900/60 p-3.5 rounded-2xl">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-1">Content Details & Caption</span>
                <p className="text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed">{inspectedPost.caption}</p>
              </div>

              {safeExternalUrl(inspectedPost.external_url) && (
                <div className="p-3 bg-zinc-900/80 border border-[#D7FF00]/20 rounded-2xl flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="p-2 bg-[#D7FF00] text-black rounded-xl">
                      {inspectedPost.platform === 'tiktok' ? <TikTokIcon className="w-4 h-4"/> : inspectedPost.platform === 'instagram' ? <InstagramIcon className="w-4 h-4"/> : <LinkIcon className="w-4 h-4"/>}
                    </span>
                    <div>
                      <span className="text-xs font-bold text-white block">Linked on {inspectedPost.platform ? inspectedPost.platform.toUpperCase() : 'External Platform'}</span>
                      <span className="text-[10px] text-zinc-400 truncate max-w-xs block">{safeExternalUrl(inspectedPost.external_url)}</span>
                    </div>
                  </div>

                  <a
                    href={safeExternalUrl(inspectedPost.external_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-[#D7FF00] hover:bg-[#c2e600] text-black font-bold text-xs rounded-xl flex items-center gap-1 transition"
                  >
                    <span>Pautan</span>
                    <ExternalLink className="w-3 h-3"/>
                  </a>
                </div>
              )}
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setInspectedPost(null)}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 font-bold rounded-xl text-xs transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: PUBLISH CONTENT WITH SOCIAL MEDIA / FILE OPTIONS */}
      {isShowcaseModalOpen && (
        <div
          onClick={() => setIsShowcaseModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-3xl max-w-lg w-full p-6 space-y-4 animate-card-entrance"
          >
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <h3 className="font-black text-sm text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#D7FF00]"/>
                <span>Post Your Content</span>
              </h3>
              <button 
                onClick={() => setIsShowcaseModalOpen(false)} 
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateShowcasePost} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 uppercase font-bold mb-1">Source Type</label>
                <div className="flex items-center bg-zinc-950 p-1 rounded-xl border border-white/10">
                  <button
                    type="button"
                    onClick={() => setPostSourceMode('upload')}
                    className={'flex-1 py-1.5 rounded-lg font-black transition ' + (postSourceMode === 'upload' ? 'bg-[#D7FF00] text-black shadow-xs' : 'text-zinc-400 hover:text-white')}
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostSourceMode('social_link')}
                    className={'flex-1 py-1.5 rounded-lg font-black transition ' + (postSourceMode === 'social_link' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400 hover:text-white')}
                  >
                    TikTok / Instagram Link
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-zinc-400 uppercase font-bold mb-1">Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Grand Final Matchday Highlights"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#D7FF00] font-semibold"
                />
              </div>

              {postSourceMode === 'upload' ? (
                <div>
                  <label className="block text-zinc-400 uppercase font-bold mb-1">Select File from Device</label>
                  <label className="flex items-center justify-center gap-2 w-full bg-zinc-900/80 hover:bg-zinc-800 border border-dashed border-white/15 rounded-xl p-3 text-zinc-300 cursor-pointer transition">
                    <Upload className="w-4 h-4 text-[#D7FF00]"/>
                    <span className="font-medium truncate">{showcaseFile ? showcaseFile.name : 'Click to Upload Image / MP4 Video'}</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      onChange={(e) => setShowcaseFile(e.target.files[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-zinc-400 uppercase font-bold mb-1">Platform</label>
                      <select
                        value={socialPlatform}
                        onChange={(e) => setSocialPlatform(e.target.value)}
                        className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white focus:outline-none focus:border-[#D7FF00] font-semibold"
                      >
                        <option value="instagram" className="bg-zinc-950 text-white">Instagram</option>
                        <option value="tiktok" className="bg-zinc-950 text-white">TikTok</option>
                        <option value="youtube" className="bg-zinc-950 text-white">YouTube</option>
                        <option value="web" className="bg-zinc-950 text-white">Other Website Link</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-zinc-400 uppercase font-bold mb-1">Content Badge</label>
                      <input
                        type="text"
                        value={postRankBadge}
                        onChange={(e) => setPostRankBadge(e.target.value)}
                        placeholder="e.g. Viral Clip"
                        className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#D7FF00]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-zinc-400 uppercase font-bold mb-1">Platform URL</label>
                    <input
                      type="url"
                      required
                      value={externalSocialUrl}
                      onChange={(e) => setExternalSocialUrl(e.target.value)}
                      placeholder="https://www.tiktok.com/@... or https://instagram.com/reel/..."
                      className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#D7FF00]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-zinc-400 uppercase font-bold mb-1">Caption / Tournament Info</label>
                <textarea
                  rows="3"
                  placeholder="Share details, team tags, or requirements..."
                  value={postCaption}
                  onChange={(e) => setPostCaption(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#D7FF00]"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsShowcaseModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#19191E] hover:bg-[#222229] text-zinc-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingShowcase}
                  className="px-5 py-2 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] text-black font-black"
                >
                  {isUploadingShowcase ? 'Publishing...' : 'Publish Content'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK CREATE ACTION SHEET MODAL (+ NAVBAR 3-SELECTION MENU) */}
      {isQuickCreateModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
          <div 
            className="fixed inset-0"
            onClick={() => setIsQuickCreateModalOpen(false)}
          />
          <div className="relative w-full max-w-sm glass-modal rounded-3xl p-5 space-y-4 z-10 animate-card-entrance">
            <div className="flex items-center justify-between pb-3 border-b border-white/5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D7FF00] text-black flex items-center justify-center font-black shadow-sm">
                  <Plus className="w-5 h-5 stroke-[3]" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Cipta atau Imbas</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickCreateModalOpen(false)}
                className="w-7 h-7 rounded-full glass-tile glass-tile-hover flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {/* Option 1: Quick Scorer */}
              <button
                type="button"
                onClick={() => {
                  setIsQuickCreateModalOpen(false);
                  navigateToTab('scorer');
                }}
                className="w-full p-3.5 rounded-2xl glass-tile glass-tile-hover transition flex items-center gap-3 text-left group active:scale-[0.99] cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[#D7FF00] text-black flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Edit3 className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-black text-white block">Quick Scorer</span>
                  <p className="text-[11px] text-zinc-300 leading-snug mt-0.5">
                    Kira Markah, Simpan Cloud &amp; Eksport Poster HD
                  </p>
                </div>
              </button>

              {/* Option 2: Results Scanner */}
              <button
                type="button"
                onClick={() => {
                  setIsQuickCreateModalOpen(false);
                  navigateToTab('scrim-data');
                }}
                className="w-full p-3.5 rounded-2xl bg-[#1A1F0C] hover:bg-[#232A10] transition flex items-center gap-3 text-left group active:scale-[0.99] cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl glass-tile text-[#D7FF00] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Upload className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-black text-white block">Imbas Keputusan</span>
                  <p className="text-[11px] text-zinc-200 leading-snug mt-0.5">
                    Upload poster untuk extract &amp; check markah.
                  </p>
                </div>
                {ocrJob.isProcessing && (
                  <span
                    aria-live="polite"
                    aria-label={`Mengimbas ${ocrJob.progress}%`}
                    className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[11px] font-semibold text-zinc-200 shrink-0"
                  >
                    <progress
                      aria-hidden="true"
                      className="loading-spinner"
                      style={{ '--size': '11px', '--thickness': '1.5px' }}
                    />
                    <span>{ocrJob.progress}%</span>
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK IMPORT DARI WHATSAPP / DISCORD MODAL */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
          <div 
            className="fixed inset-0"
            onClick={() => setIsImportModalOpen(false)}
          />
          <div className="relative w-full max-w-lg glass-modal rounded-3xl p-5 sm:p-6 space-y-4 z-10 animate-card-entrance">
            <div className="flex items-center justify-between pb-3 border-b border-white/5">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-black flex items-center justify-center font-black shadow-sm">
                  <Copy className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white">Import Pasukan (WhatsApp / Teks)</h3>
                  <p className="text-[11px] text-zinc-400">Paste list team dari WhatsApp atau Discord</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3 bg-zinc-900/60 border border-emerald-500/20 rounded-2xl text-[11px] text-emerald-400 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Format Yang Boleh Masuk:</span>
                </div>
                <p className="text-zinc-300 leading-relaxed font-mono text-[10px]">
                  6. YANGON GALACTICOS (Kira, Sora, LynX, Vex)<br/>
                  7. DACS ROOKIE - IGN: Afiq, Dani, Zim, Ray<br/>
                  ...<br/>
                  25. AUTOTOOSOON
                </p>
                <p className="text-[10px] text-zinc-400">Nombor slot (#1–#25) &amp; IGN player dikekalkan automatik — slot observer yang tiada dibiarkan kosong.</p>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-300 uppercase mb-1">
                  Tampal Senarai Pasukan Di Sini:
                </label>
                <textarea
                  rows={6}
                  value={importRawText}
                  onChange={(e) => setImportRawText(e.target.value)}
                  placeholder={`1. Geek Fam\n2. SEM9\n3. Yoodo Alliance\n4. Vampire Esports\n5. Bigetron RA\n...`}
                  className="w-full bg-zinc-900/90 border border-white/10 rounded-2xl p-3 text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition resize-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-zinc-400 font-medium">
                  {importRawText.trim() ? `${importRawText.trim().split(/\r?\n/).filter(l => l.trim().length > 0).length} baris` : 'Tunggu input...'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsImportModalOpen(false);
                      setImportRawText('');
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-zinc-300 hover:bg-zinc-900 border border-white/10 transition"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleParseAndImportTeams}
                    disabled={!importRawText.trim()}
                    className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-black rounded-xl text-xs transition shadow-md shadow-emerald-500/20 active:scale-95 flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Sahkan &amp; Isi Slot</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QUICK SCORER SEARCHABLE SESSION PICKER SHEET / PALETTE (Handles 100+ sessions cleanly on Mobile & PC) */}
      {isSessionPickerOpen && (() => {
        const q = sessionPickerQuery.trim().toLowerCase();
        const filteredPickerScrims = adminHostedScrims.filter((s) => {
          if (sessionPickerFilter === 'ACTIVE' && s.is_finished) return false;
          if (sessionPickerFilter === 'LOCKED' && !s.is_finished) return false;
          if (sessionPickerFilter === 'Scrim' && (s.event_type || 'Scrim') !== 'Scrim') return false;
          if (sessionPickerFilter === 'Tour' && s.event_type !== 'Tour') return false;
          if (!q) return true;
          return (
            (s.title || '').toLowerCase().includes(q) ||
            (s.date || '').toLowerCase().includes(q) ||
            (s.tier || '').toLowerCase().includes(q) ||
            (s.event_type || '').toLowerCase().includes(q)
          );
        });

        const activeCount = adminHostedScrims.filter(s => !s.is_finished).length;
        const lockedCount = adminHostedScrims.filter(s => Boolean(s.is_finished)).length;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="session-picker-title"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setIsSessionPickerOpen(false);
              }
            }}
            className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-0 sm:p-4"
            onClick={() => setIsSessionPickerOpen(false)}
          >
            <div
              aria-hidden="true"
              className="fixed inset-0 cursor-pointer"
              onClick={() => setIsSessionPickerOpen(false)}
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-3xl flex flex-col h-[76dvh] sm:h-[74vh] overflow-hidden animate-drawer-up"
            >
              {/* Mobile Drag Handle */}
              <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
                <div className="w-10 h-1 rounded-full bg-white/20" />
              </div>

              {/* Sticky Top Header + Quick New CTA + Search + Filter Pills */}
              <div className="p-4 sm:p-5 pb-3 space-y-3 shrink-0 bg-white/[0.04] border-b border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 id="session-picker-title" className="text-base sm:text-lg font-black text-white tracking-tight truncate">
                      Pilih Sesi Scorer
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] font-mono font-bold text-zinc-300 shrink-0">
                      {adminHostedScrims.length} Sesi
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSessionPickerOpen(false);
                        handleQuickNewSession();
                      }}
                      className="px-3 py-1.5 rounded-full bg-[#D7FF00] hover:bg-[#c2e600] text-black text-xs font-black flex items-center gap-1 shadow-[0_0_16px_rgba(215,255,0,0.2)] transition active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Sesi Baru</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSessionPickerOpen(false)}
                      aria-label="Tutup pemilih sesi"
                      className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    enterKeyHint="search"
                    value={sessionPickerQuery}
                    onChange={(e) => setSessionPickerQuery(e.target.value)}
                    placeholder="Cari nama sesi, tarikh atau tier..."
                    className="w-full bg-black border border-zinc-800 rounded-2xl pl-10 pr-9 py-2.5 text-xs sm:text-sm text-white font-semibold placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#D7FF00]/60 [&::-webkit-search-cancel-button]:hidden"
                  />
                  {sessionPickerQuery && (
                    <button
                      type="button"
                      onClick={() => setSessionPickerQuery('')}
                      aria-label="Kosongkan carian"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Compact Filter Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-6">
                  {[
                    { key: 'ALL', label: `Semua (${adminHostedScrims.length})` },
                    { key: 'ACTIVE', label: `Aktif (${activeCount})` },
                    { key: 'LOCKED', label: `Locked (${lockedCount})` },
                    { key: 'Scrim', label: 'Scrim' },
                    { key: 'Tour', label: 'Tournament' }
                  ].map((chip) => {
                    const isChipActive = sessionPickerFilter === chip.key;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => setSessionPickerFilter(chip.key)}
                        className={`px-3 py-1.5 rounded-full text-[11px] whitespace-nowrap shrink-0 transition-all cursor-pointer active:scale-95 ${
                          isChipActive
                            ? 'bg-zinc-100 text-zinc-950 font-semibold shadow-sm'
                            : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 font-medium'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Bounded Session List (Fixed window height + animated filter switch) */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 [scrollbar-gutter:stable]">
                <div key={sessionPickerFilter} className="space-y-1.5 min-h-full animate-filter-reveal">
                {filteredPickerScrims.length > 0 ? (
                  filteredPickerScrims.map((s) => {
                    const isSelected = s.id === adminSelectedScrimId;
                    const isTour = s.event_type === 'Tour';
                    const isLocked = Boolean(s.is_finished);
                    const matchCount = s.matches?.length || s.total_matches || 1;

                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedMatchIdx(0);
                          setAdminSelectedScrimId(s.id);
                          setIsSessionPickerOpen(false);
                          setSessionPickerQuery('');
                        }}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`w-full text-left rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 transition cursor-pointer group active:scale-[0.99] ${
                          isSelected
                            ? 'bg-[#D7FF00]/15 shadow-[0_0_18px_rgba(215,255,0,0.08)]'
                            : 'bg-black border border-zinc-800/80 hover:bg-zinc-950'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {s.logo_url ? (
                            <img
                              src={s.logo_url}
                              alt=""
                              className="w-9 h-9 rounded-xl object-cover shrink-0 bg-zinc-900"
                            />
                          ) : (
                            <div
                              className={`w-9 h-9 rounded-xl font-mono font-black text-[11px] flex items-center justify-center shrink-0 ${
                                isTour
                                  ? 'bg-[#241B0B] text-amber-300'
                                  : 'bg-[#1F240D] text-[#D7FF00]'
                              }`}
                            >
                              {isTour ? 'TR' : 'SC'}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`text-xs sm:text-sm font-black truncate ${
                                  isSelected ? 'text-[#D7FF00]' : 'text-white group-hover:text-[#D7FF00] transition-colors'
                                }`}
                              >
                                {s.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 mt-0.5 truncate">
                              <span>{isTour ? 'Tour' : 'Scrim'}</span>
                              <span>•</span>
                              <span>{s.date || 'Tanpa tarikh'}</span>
                              <span>•</span>
                              <span>{matchCount}M</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              isLocked
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {isLocked && <Lock className="w-2.5 h-2.5" />}
                            <span>{isLocked ? 'Locked' : 'Aktif'}</span>
                          </span>

                          {isSelected && (
                            <span className="w-6 h-6 rounded-full bg-[#D7FF00] text-black flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="py-10 text-center space-y-2.5">
                    <p className="text-xs text-zinc-400">
                      Tak jumpa sesi untuk filter ni.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSessionPickerQuery('');
                        setSessionPickerFilter('ALL');
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-[#D7FF00] transition cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  </div>
                )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MINIMALIST FLOATING PILL MOBILE NAVBAR (FIXED SLOTS, ZERO JITTER, SLEEK & THIN) */}
      <nav
        aria-label="Mobile Navigation"
        className={'vt-mobile-nav md:hidden fixed bottom-3 sm:bottom-4 inset-x-0 mx-auto z-50 w-[calc(100%-2rem)] max-w-[340px] pointer-events-auto ' + (isEditScrimModalOpen || ['register', 'status', 'portal-tournament'].includes(activeTab) ? 'hidden pointer-events-none' : '')}
      >
        <div ref={dockNavRef} className="glass-dock um-dock relative rounded-[28px] px-1 py-1 flex items-center justify-between">
          <span
            aria-hidden="true"
            className={'um-dock-pill' + (dockPill.on ? ' is-on' : '') + (dockPill.animate ? ' is-animate' : '')}
            style={{ left: dockPill.x, top: dockPill.y, width: dockPill.w, height: dockPill.h }}
          />
          
          {/* Tab 1: Home */}
          <button
            type="button"
            onClick={() => navigateToTab('playground')}
            title="Laman Utama"
            aria-label="Home"
            data-dock-tab="home"
            className={'um-dock-tab flex-1 flex flex-col items-center justify-center py-1.5 min-h-[48px] transition-colors select-none active:scale-95 ' + (
              activeTab === 'playground' || activeTab === 'home'
                ? 'is-active text-[#D7FF00]'
                : 'text-zinc-200 hover:text-white'
            )}
          >
            <span className="relative z-[1] inline-flex">
              <Home className={'w-5 h-5 ' + (activeTab === 'playground' || activeTab === 'home' ? 'stroke-[2.2]' : 'stroke-[1.75]')} />
            </span>
            <span className={'relative z-[1] text-[11px] tracking-tight mt-1 leading-none ' + (activeTab === 'playground' || activeTab === 'home' ? 'font-bold' : 'font-medium')}>
              Home
            </span>
          </button>

          {/* Tab 2: Standings / Rekod */}
          <button
            type="button"
            onClick={() => navigateToTab('history')}
            title={userPendingScrimCount > 0 ? `Live Standings & Rekod (${userPendingScrimCount} Pending)` : 'Live Standings & Rekod'}
            aria-label={userPendingScrimCount > 0 ? `Rekod (${userPendingScrimCount} pending scrim)` : 'Rekod'}
            data-dock-tab="rekod"
            className={'um-dock-tab flex-1 flex flex-col items-center justify-center py-1.5 min-h-[48px] transition-colors select-none active:scale-95 ' + (
              activeTab === 'history' || activeTab === 'leaderboard'
                ? 'is-active text-[#D7FF00]'
                : 'text-zinc-200 hover:text-white'
            )}
          >
            <span className="relative z-[1] inline-flex">
              <Trophy className={'w-5 h-5 ' + (activeTab === 'history' || activeTab === 'leaderboard' ? 'stroke-[2.2]' : 'stroke-[1.75]')} />
              {userPendingScrimCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1.5 flex h-2.5 w-2.5"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-orange-500 ring-2 ring-[#0E0E11] shadow-[0_0_8px_rgba(249,115,22,0.85)]" />
                </span>
              )}
            </span>
            <span className={'relative z-[1] text-[11px] tracking-tight mt-1 leading-none ' + (activeTab === 'history' || activeTab === 'leaderboard' ? 'font-bold' : 'font-medium')}>
              Rekod
            </span>
          </button>

          {/* CENTER HERO: [+] Action Menu */}
          <div className="relative z-[2] shrink-0 px-1">
            <button
              type="button"
              onClick={() => setIsQuickCreateModalOpen(prev => !prev)}
              title="Cipta atau imbas keputusan"
              aria-label="Open Action Menu"
              className={'relative w-11 h-11 rounded-full flex items-center justify-center select-none transition-all duration-200 ease-out active:scale-90 cursor-pointer bg-[#D7FF00] text-black ' + (
                isQuickCreateModalOpen || activeTab === 'scorer' || activeTab === 'scrim-data'
                  ? 'shadow-[0_0_24px_rgba(215,255,0,0.45)] scale-105'
                  : 'shadow-[0_4px_16px_rgba(215,255,0,0.28)] hover:scale-105'
              )}
            >
              <Plus className={'w-5 h-5 text-black stroke-[2.5] transition-transform duration-200 ' + (
                isQuickCreateModalOpen ? 'rotate-45' : 'rotate-0'
              )} />
            </button>
          </div>

          {/* Tab 4: Teams */}
          <button
            type="button"
            onClick={() => navigateToTab('teams')}
            title="Team Matrix & Database Pasukan"
            aria-label="Teams"
            data-dock-tab="teams"
            className={'um-dock-tab flex-1 flex flex-col items-center justify-center py-1.5 min-h-[48px] transition-colors select-none active:scale-95 ' + (
              activeTab === 'teams' || activeTab === 'database'
                ? 'is-active text-[#D7FF00]'
                : 'text-zinc-200 hover:text-white'
            )}
          >
            <span className="relative z-[1] inline-flex">
              <Users className={'w-5 h-5 ' + (activeTab === 'teams' || activeTab === 'database' ? 'stroke-[2.2]' : 'stroke-[1.75]')} />
            </span>
            <span className={'relative z-[1] text-[11px] tracking-tight mt-1 leading-none ' + (activeTab === 'teams' || activeTab === 'database' ? 'font-bold' : 'font-medium')}>
              Teams
            </span>
          </button>

          {/* Tab 5: Profile */}
          <button
            type="button"
            onClick={() => navigateToTab('profile')}
            title="Profil Pengguna"
            aria-label="Profile"
            data-dock-tab="profile"
            className={'um-dock-tab flex-1 flex flex-col items-center justify-center py-1.5 min-h-[48px] transition-colors select-none active:scale-95 relative ' + (
              activeTab === 'profile'
                ? 'is-active text-[#D7FF00]'
                : 'text-zinc-200 hover:text-white'
            )}
          >
            <div className="relative z-[1]">
              <User className={'w-5 h-5 ' + (activeTab === 'profile' ? 'stroke-[2.2]' : 'stroke-[1.75]')} />
              {currentUser && activeTab !== 'profile' && (
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#D7FF00] border border-zinc-950"></span>
              )}
            </div>
            <span className={'relative z-[1] text-[11px] tracking-tight mt-1 leading-none ' + (activeTab === 'profile' ? 'font-black' : 'font-medium')}>
              Profile
            </span>
          </button>

        </div>
      </nav>

    </div>
  );
}