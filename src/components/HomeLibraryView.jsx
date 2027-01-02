import React, { useMemo, useRef, useState } from 'react';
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
  Zap,
  History,
  Video,
  X,
  CalendarDays,
  Layers,
  ExternalLink,
  Trash2,
  Upload,
  ArrowUp,
  ArrowDown,
  Plus,
} from 'lucide-react';
import { safeExternalUrl, safeMediaUrl } from '../utils/security';

const PLACEHOLDER_LOGO = 'images.unsplash.com/photo-1542751371';
const FAV_TEAMS_KEY = 'scrimhub_fav_teams_v1';
const TOP_PICK_STORAGE_KEY = 'scrimhub_top_pick_v1';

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
      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
        {label || 'LIVE'}
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-white/60 border border-white/15 whitespace-nowrap shrink-0">
      {label || 'DONE'}
    </span>
  );
}

/**
 * Apple Music Replay-style pure-black cover card:
 * Renders the logo crisp on #000000 with progressive frosted blur melting smoothly at BOTH top & bottom edges.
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
  if (!valid) {
    return (
      <span
        className={`relative flex items-center justify-center overflow-hidden bg-black ${className}`}
      >
        <span
          className={`absolute inset-0 bg-gradient-to-br ${coverTone(label || '')} opacity-45 blur-xl scale-125 pointer-events-none`}
          aria-hidden="true"
        />
        <span className="relative z-10 text-sm font-black tracking-wide text-white/95 uppercase">
          {String(label || '?').slice(0, 3)}
        </span>
        {children}
      </span>
    );
  }
  return (
    <span className={`relative flex items-center justify-center overflow-hidden bg-black ${className}`}>
      {/* Base crisp emblem on pure #000000 */}
      <img
        src={safe}
        alt={label || ''}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`relative z-[1] ${sizeClass} object-contain group-hover:scale-[1.04] transition-transform duration-300`}
      />

      {showEdgeBlur ? (
        <>
          {/* Top progressive frosted blur melt */}
          <img
            src={safe}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 z-[2] w-full h-full object-cover scale-125 blur-[16px] opacity-65 saturate-135 pointer-events-none select-none"
            style={{
              WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.38) 18%, rgba(0,0,0,0) 38%)',
              maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.38) 18%, rgba(0,0,0,0) 38%)',
            }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 z-[3] h-[34%] bg-gradient-to-b from-black/55 via-black/15 to-transparent pointer-events-none"
          />

          {/* Bottom progressive frosted blur melt (exact Apple Music Replay signature) */}
          <img
            src={safe}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 z-[2] w-full h-full object-cover scale-125 blur-[22px] opacity-90 saturate-140 pointer-events-none select-none"
            style={{
              WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 28%, rgba(0,0,0,0) 68%)',
              maskImage: 'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 28%, rgba(0,0,0,0) 68%)',
            }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 z-[3] h-[54%] bg-gradient-to-t from-black/80 via-black/32 to-transparent pointer-events-none"
          />
        </>
      ) : null}

      {children}
    </span>
  );
}

function Shelf({ children }) {
  return (
    <div className="flex items-start gap-2.5 sm:gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-3.5 sm:scroll-px-0 pb-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x">
      {children}
    </div>
  );
}

function SectionHeader({ icon: Icon, title, meta, onMore }) {
  return (
    <button
      type="button"
      onClick={onMore}
      className="w-full flex items-center justify-between gap-3 cursor-pointer text-left group min-h-[44px]"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-lg bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-white/90 shrink-0">
          <Icon className="w-4 h-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold text-white leading-tight tracking-tight truncate">{title}</h2>
          {meta ? <p className="text-xs text-white/50 truncate tabular-nums mt-0.5">{meta}</p> : null}
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-white/45 group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" aria-hidden="true" />
    </button>
  );
}

function QuickToolCard({ title, subtitle, seed, imageUrl, onClick }) {
  const src = safeMediaUrl(imageUrl);
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-[138px] sm:w-[168px] shrink-0 snap-start text-left cursor-pointer group active:scale-[0.97] transition"
    >
      <span className="block relative aspect-square rounded-2xl overflow-hidden bg-[#18181d] border border-white/10 shadow-[0_10px_26px_rgba(0,0,0,0.42)]">
        {src ? (
          <img src={src} alt="" className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform" />
        ) : (
          <span className={`absolute inset-0 bg-gradient-to-br ${coverTone(seed || title)}`} />
        )}
        <span className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/75 to-transparent">
          <span className="block text-white text-[14px] font-bold leading-tight line-clamp-2">{title}</span>
        </span>
      </span>
      <span className="block mt-2 text-[13px] font-semibold text-white truncate">{title}</span>
      <span className="block text-xs text-white/50 line-clamp-2 leading-snug mt-0.5">{subtitle}</span>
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
  onDeleteLivestream,
  onUploadMedia,
}) {
  const [libraryTab, setLibraryTab] = useState('scrim');
  const [activeCategory, setActiveCategory] = useState(null); // 'top-pick' | 'most-hosted' | 'livestream' | 'liked' | null
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [tourFilter, setTourFilter] = useState('ALL');
  const [favTeamNames, setFavTeamNames] = useState(() => readFavTeams());
  const [topPickCfg, setTopPickCfg] = useState(() => readTopPickConfig());

  // Livestream post form state (for signed-in users inside Livestream Scrim Platform)
  const [liveTitle, setLiveTitle] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [liveError, setLiveError] = useState('');
  const [liveSubmitting, setLiveSubmitting] = useState(false);
  const [addPickKey, setAddPickKey] = useState('');
  const [uploadingSssLogo, setUploadingSssLogo] = useState(false);
  const sssLogoInputRef = useRef(null);

  const persistTopPick = (next) => {
    setTopPickCfg(next);
    try {
      window.localStorage.setItem(TOP_PICK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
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

  const tournamentSessions = useMemo(
    () => (scrims || []).filter((s) => (s.event_type || 'Scrim') === 'Tour'),
    [scrims]
  );

  const filteredTournaments = useMemo(
    () =>
      tournamentSessions.filter((s) => {
        if (tourFilter === 'LIVE' && !isLiveSession(s)) return false;
        if (tourFilter === 'DONE' && isLiveSession(s)) return false;
        if (query && !String(s.title || '').toLowerCase().includes(query)) return false;
        return true;
      }),
    [tournamentSessions, tourFilter, query]
  );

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
    setUploadingSssLogo(true);
    try {
      if (onUploadMedia) {
        const uploadedUrl = await onUploadMedia(file);
        if (uploadedUrl) {
          persistTopPick({ ...topPickCfg, sssLogoUrl: uploadedUrl });
          return;
        }
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          persistTopPick({ ...topPickCfg, sssLogoUrl: reader.result });
        }
      };
      reader.readAsDataURL(file);
    } catch {
      // ignore failed upload; user can retry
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

  const ambientStyle =
    libraryTab === 'hub' && !activeCategory
      ? {
          background:
            'radial-gradient(ellipse 95% 42% at 92% 4%, rgba(235,38,60,0.52) 0%, rgba(220,82,42,0.22) 38%, rgba(6,6,8,0) 74%), radial-gradient(ellipse 65% 30% at 15% 0%, rgba(160,120,45,0.14) 0%, rgba(6,6,8,0) 70%), #060608',
        }
      : libraryTab === 'tournament' && !activeCategory
      ? {
          background:
            'radial-gradient(ellipse 88% 34% at 88% 0%, rgba(56,118,246,0.32) 0%, rgba(124,58,237,0.16) 44%, rgba(6,6,8,0) 75%), #060608',
        }
      : {
          background:
            'radial-gradient(ellipse 80% 24% at 50% 0%, rgba(255,255,255,0.055) 0%, rgba(6,6,8,0) 70%), #060608',
        };

  return (
    <div
      style={ambientStyle}
      className="w-full max-w-xl md:max-w-3xl lg:max-w-5xl mx-auto min-h-[calc(100vh-110px)] flex flex-col rounded-none sm:rounded-[34px] px-3.5 sm:px-5 pt-2.5 sm:pt-3 pb-[calc(112px+env(safe-area-inset-bottom))] md:pb-24 text-[#f5f5f7]"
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
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-white/85 hover:bg-white/10 active:scale-95 transition cursor-pointer shrink-0"
        >
          {activeCategory ? (
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Search className="w-5 h-5" aria-hidden="true" />
          )}
        </button>

        <nav
          role="tablist"
          aria-label="Pilih pustaka utama"
          className="p-1 rounded-full bg-white/[0.08] backdrop-blur-xl border border-white/[0.11] inline-flex items-center gap-0.5 max-w-full min-w-0"
        >
          {[
            { id: 'scrim', label: 'SCRIM' },
            { id: 'hub', label: 'HUB' },
            { id: 'tournament', label: 'TOURNAMENT' },
          ].map((tab) => {
            const active = libraryTab === tab.id && !activeCategory;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabSwitch(tab.id)}
                className={
                  'min-h-[34px] px-2.5 sm:px-4 rounded-full text-[11px] sm:text-xs font-semibold tracking-wide whitespace-nowrap transition flex items-center gap-1 sm:gap-1.5 cursor-pointer shrink-0 ' +
                  (active
                    ? 'bg-gradient-to-b from-white/25 to-white/12 text-white shadow-[0_0_18px_rgba(255,255,255,0.14),inset_0_1px_0_rgba(255,255,255,0.28)]'
                    : 'text-white/60 hover:text-white/90')
                }
              >
                {active ? <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" aria-hidden="true" /> : null}
                {tab.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => (currentUser ? onOpenProfile?.() : onOpenAuth?.())}
          aria-label="Tetapan"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-white/80 hover:bg-white/10 active:scale-95 transition cursor-pointer shrink-0"
        >
          <Settings className="w-5 h-5" aria-hidden="true" />
        </button>
      </header>

      {/* Expandable Inline Search */}
      {searchOpen && !activeCategory ? (
        <div className="pb-4">
          <div className="flex items-center gap-2 px-3.5 h-11 rounded-2xl bg-white/[0.08] border border-white/[0.12] backdrop-blur-xl">
            <Search className="w-4 h-4 text-white/55 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari team, platform scrim, atau tournament..."
              className="w-full bg-transparent text-sm text-white placeholder-white/45 outline-none"
              autoFocus
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Padam carian"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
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
            <h1 className="text-2xl font-bold text-white tracking-tight">Liked Teams</h1>
            <p className="text-xs text-white/55 mt-0.5 tabular-nums">{favTeams.length} team ditanda kegemaran</p>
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
                      <span className="block text-xs font-bold text-white truncate drop-shadow">
                        {team.tag || team.name}
                      </span>
                    </span>
                  </LogoEmblem>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-white/50 py-8 text-center">
              Belum ada team kegemaran. Tekan ikon hati pada mana-mana kad logo team.
            </p>
          )}
        </section>
      ) : null}

      {/* Drill-Down: Livestream Scrim Platform (YouTube / TikTok posting for signed-in users) */}
      {activeCategory === 'livestream' ? (
        <section className="space-y-4 pt-1">
          <div className={`relative rounded-3xl p-5 border shadow-xl overflow-hidden ${CATEGORY_HERO_STYLE.livestream.bg}`}>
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
            <form onSubmit={handleSubmitLivestream} className="rounded-2xl bg-white/[0.06] border border-white/[0.1] p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-white/85">Siarkan Livestream Baru</div>
              <input
                type="text"
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Tajuk scrim (cth: SSS Malam Minggu M1–M5)"
                className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/[0.12] text-sm text-white placeholder-white/40 outline-none focus:border-white/35"
              />
              <input
                type="url"
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="Link YouTube Live atau TikTok Live"
                className="w-full h-11 px-3.5 rounded-xl bg-black/35 border border-white/[0.12] text-sm text-white placeholder-white/40 outline-none focus:border-white/35"
              />
              {liveError ? <p className="text-xs text-rose-300">{liveError}</p> : null}
              <button
                type="submit"
                disabled={liveSubmitting}
                className="w-full h-11 rounded-xl bg-white text-black text-sm font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.985] transition disabled:opacity-60"
              >
                <Radio className="w-4 h-4" aria-hidden="true" />
                {liveSubmitting ? 'Menyiarkan...' : 'Siarkan Live Sekarang'}
              </button>
            </form>
          ) : (
            <div className="rounded-2xl bg-white/[0.05] border border-white/[0.1] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">Nak post livestream kau sendiri?</div>
                <div className="text-xs text-white/55 mt-0.5">Log masuk akaun ScrimHub untuk letak link YouTube atau TikTok Live.</div>
              </div>
              <button
                type="button"
                onClick={() => onOpenAuth?.()}
                className="min-h-[44px] px-4 rounded-xl bg-white text-black text-xs font-bold shrink-0 cursor-pointer"
              >
                Log Masuk / Daftar
              </button>
            </div>
          )}

          {/* Active Livestream List */}
          <div className="space-y-2.5">
            {livestreams.length > 0 ? (
              livestreams.map((item) => {
                const url = safeExternalUrl(item.external_url);
                const isTikTok = item.platform === 'tiktok' || String(url || '').toLowerCase().includes('tiktok.com');
                const canDelete = Boolean(
                  currentUser &&
                    (isMasterAdmin || item.created_by === currentUser.id || item.created_by === currentUser.email)
                );
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-white/[0.06] border border-white/[0.09] p-3 flex items-center gap-3"
                  >
                    <span
                      className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center text-xs font-black text-white ${
                        isTikTok ? 'bg-gradient-to-br from-[#25f4ee] via-[#111] to-[#fe2c55]' : 'bg-gradient-to-br from-rose-600 to-red-800'
                      }`}
                    >
                      {isTikTok ? 'TT' : 'YT'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{item.title}</div>
                      <div className="text-xs text-white/55 truncate">
                        {item.author || 'Host'} &middot; {isTikTok ? 'TikTok Live' : 'YouTube Live'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-3 rounded-full bg-white text-black text-xs font-bold inline-flex items-center gap-1"
                        >
                          Tonton
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => onDeleteLivestream?.(item.id, item.created_by)}
                          aria-label="Padam livestream"
                          className="w-9 h-9 rounded-full bg-white/[0.08] text-rose-300 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-white/50 py-6 text-center">
                Belum ada livestream aktif. Jadilah yang pertama kongsi pautan live YouTube / TikTok.
              </p>
            )}
          </div>
        </section>
      ) : null}

      {/* Drill-Down: Top Pick / Most Hosted Platform Category */}
      {activeCategoryObj && activeCategoryObj.id !== 'livestream' ? (
        <section className="space-y-4 pt-1">
          <div className={`relative rounded-3xl p-5 border shadow-xl overflow-hidden ${(CATEGORY_HERO_STYLE[activeCategoryObj.id] || CATEGORY_HERO_STYLE['top-pick']).bg}`}>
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
                  'min-h-[38px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition ' +
                  (cat.id === activeCategoryObj.id
                    ? 'bg-white text-black'
                    : 'bg-white/[0.08] border border-white/[0.1] text-white/75 hover:text-white')
                }
              >
                {cat.title.replace(' Platform', '')}
              </button>
            ))}
          </div>

          {/* Master Admin Curated Controls for Top Pick Platform */}
          {activeCategoryObj.id === 'top-pick' && isMasterAdmin ? (
            <div className="rounded-2xl bg-white/[0.06] border border-amber-400/25 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-200">Panel Master &middot; Susun Top Pick &amp; Logo SSS</span>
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
                  className="min-h-[36px] px-3 rounded-xl bg-white text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {uploadingSssLogo ? 'Muat naik...' : 'Upload Logo SSS'}
                </button>
              </div>
              <div className="flex gap-2">
                <select
                  value={addPickKey}
                  onChange={(e) => setAddPickKey(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none"
                >
                  <option value="">+ Tambah platform ke Top Pick...</option>
                  {platforms
                    .filter((p) => !topPickRows.some((r) => r.id === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#111]">
                        {p.name} ({p.scrims.length} sesi)
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={addPlatformToTopPick}
                  className="h-10 px-3 rounded-xl bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                  className="w-full rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] p-3 flex items-center gap-3 transition"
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
                      <span className="block text-sm font-semibold text-white truncate">{platform.name}</span>
                      <span className="block text-xs text-white/55 truncate tabular-nums">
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
                        className="w-8 h-8 rounded-lg bg-white/10 text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTopPick(idx, 1)}
                        disabled={idx === activeCategoryObj.rows.length - 1}
                        aria-label="Turunkan"
                        className="w-8 h-8 rounded-lg bg-white/10 text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {platform.id !== 'sss' ? (
                        <button
                          type="button"
                          onClick={() => removeFromTopPick(platform.id)}
                          aria-label="Buang"
                          className="w-8 h-8 rounded-lg bg-white/10 text-rose-300 flex items-center justify-center cursor-pointer"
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
                  className="min-h-[44px] px-1.5 sm:px-2 py-2 rounded-xl flex items-center gap-1.5 sm:gap-2 text-left text-[11px] sm:text-xs font-medium text-white/90 hover:bg-white/[0.08] active:scale-[0.97] transition cursor-pointer min-w-0"
                >
                  <Icon className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-white/90 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap truncate">{item.label}</span>
                </button>
              );
            })}
          </section>

          {/* Scrim Platform (3 Categorized Cards matching Image 2 Playlists) */}
          <section className="space-y-2.5 sm:space-y-3">
            <SectionHeader
              icon={Layers}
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
                  <div className="relative w-full aspect-square rounded-2xl border border-white/[0.12] shadow-[0_12px_28px_rgba(0,0,0,0.45)] overflow-hidden bg-black">
                    <img
                      src={cat.coverImage}
                      alt={cat.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="mt-2 text-[13px] sm:text-sm font-semibold text-white leading-tight line-clamp-2">{cat.title}</div>
                  <div className="text-xs text-white/50 line-clamp-2 leading-snug mt-0.5">{cat.subtitle}</div>
                </button>
              ))}
            </Shelf>
          </section>

          {/* Teams (Anti-pixelation Logo-only Cards -> tap opens Team Performance Profile) */}
          <section className="space-y-2.5 sm:space-y-3">
            <SectionHeader
              icon={Users}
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
                        className="w-full aspect-[4/5] rounded-2xl border border-white/[0.12] shadow-[0_10px_28px_rgba(0,0,0,0.62)]"
                        sizeClass="w-[74%] h-[74%] -translate-y-2.5"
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
                            (isFav ? 'bg-white text-black shadow' : 'bg-black/55 text-white/85 border border-white/15')
                          }
                        >
                          <Heart className={`w-3 h-3 ${isFav ? 'fill-black' : ''}`} aria-hidden="true" />
                        </span>
                        <span className="absolute inset-x-2 bottom-2.5 z-10 text-center">
                          <span className="block text-xs font-bold text-white truncate drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
                            {team.tag || team.name}
                          </span>
                        </span>
                      </LogoEmblem>
                    </button>
                  );
                })}
              </Shelf>
            ) : (
              <p className="text-xs text-white/50 py-4">Belum ada team dengan logo sepadan.</p>
            )}
          </section>
        </div>
      ) : null}

      {/* TAB 2: HUB (Exact Image 1 — Apple Music Replay Style with Real Data) */}
      {!activeCategory && libraryTab === 'hub' ? (
        <div className="space-y-6 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-white">Replay</h1>
            <span className="px-3.5 py-1.5 rounded-full bg-white/[0.1] border border-white/[0.12] text-xs font-semibold text-white tabular-nums">
              {monthOptions[0]?.year || new Date().getFullYear()}
            </span>
          </div>

          <div className="flex items-center gap-5 border-b border-white/10 pb-2 text-sm font-semibold overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setSelectedMonth('ALL')}
              className={`whitespace-nowrap cursor-pointer transition ${selectedMonth === 'ALL' ? 'text-white' : 'text-white/40 hover:text-white/75'}`}
            >
              All
            </button>
            {monthOptions.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMonth(m.key)}
                className={`whitespace-nowrap cursor-pointer transition ${selectedMonth === m.key ? 'text-white' : 'text-white/40 hover:text-white/75'}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <p className="text-xl leading-snug text-white/60 font-medium">
            You tracked{' '}
            <strong className="text-white font-bold tabular-nums">{hubScopedScrims.length} scrims</strong>{' '}
            {selectedMonth === 'ALL'
              ? 'overall.'
              : `in ${monthOptions.find((m) => m.key === selectedMonth)?.full || 'this month'}.`}
          </p>

          {top4Teams.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader
                icon={Users}
                title="Your Top Teams"
                meta="Ikut jumlah mata keseluruhan"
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
                      className="w-full h-full rounded-2xl border border-white/[0.12] shadow-[0_14px_34px_rgba(0,0,0,0.62)]"
                      sizeClass="w-[72%] h-[72%] -translate-y-2.5"
                    >
                      <span className="absolute top-3 left-3.5 z-10 text-2xl font-bold text-white/95 tabular-nums leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
                        {idx + 1}
                      </span>
                      <span className="absolute inset-x-3 bottom-3.5 z-10 text-center block">
                        <span className="block text-sm font-bold text-white truncate drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
                          {team.name}
                        </span>
                        <span className="block text-xs text-white/85 tabular-nums mt-0.5 drop-shadow">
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
              icon={Zap}
              title="Alatan Scrim Hub"
              meta="Scorer, OCR Scanner & Rekod"
              onMore={() => onNavigate?.('admin')}
            />
            <Shelf>
              <QuickToolCard title="Quick Scorer" subtitle="Isi markah match dengan pantas." seed="scorer" onClick={() => onNavigate?.('admin')} />
              <QuickToolCard title="Imbas Keputusan" subtitle="Scan poster SS1 hingga SS7." seed="ocr" onClick={() => onNavigate?.('scrim-data')} />
              <QuickToolCard title="Rekod Sesi" subtitle={`${scrims.length} sesi tersimpan.`} seed="rekod" onClick={() => onNavigate?.('history')} />
              <QuickToolCard title="Content" subtitle={`${posts.length} siaran komuniti.`} seed="content" onClick={() => onNavigate?.('showcase')} />
            </Shelf>
          </section>

          {scrims.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader
                icon={History}
                title="Top Sessions"
                meta={`${hubScopedScrims.length} sesi direkod`}
                onMore={() => onNavigate?.('history')}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                {hubScopedScrims.slice(0, 8).map((s, idx) => (
                  <button
                    key={s.id || idx}
                    type="button"
                    onClick={() => onOpenScrim?.(s)}
                    className="w-full flex items-center gap-3 py-1.5 px-1.5 rounded-xl hover:bg-white/[0.06] transition cursor-pointer text-left"
                  >
                    <span className="w-4 text-xs font-bold text-white/80 tabular-nums text-center shrink-0">
                      {idx + 1}
                    </span>
                    <LogoEmblem src={s.logo_url} label={s.title} className="w-10 h-10 rounded-lg border border-white/10 shrink-0" sizeClass="w-[74%] h-[74%]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-white truncate">{s.title}</span>
                      <span className="block text-xs text-white/50 truncate">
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
              <SectionHeader icon={Video} title="Content" meta={`${posts.length} siaran`} onMore={() => onNavigate?.('showcase')} />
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

      {/* TAB 3: TOURNAMENT */}
      {!activeCategory && libraryTab === 'tournament' ? (
        <div className="space-y-5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: 'Semua' },
              { id: 'LIVE', label: 'LIVE' },
              { id: 'DONE', label: 'Selesai' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTourFilter(f.id)}
                className={
                  'min-h-[38px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition ' +
                  (tourFilter === f.id
                    ? 'bg-white text-black'
                    : 'bg-white/[0.08] border border-white/[0.1] text-white/75 hover:text-white')
                }
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onNavigate?.('register')}
              className="ml-auto min-h-[38px] px-3.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
              Portal
            </button>
          </div>

          <section className="space-y-2.5">
            <SectionHeader
              icon={Trophy}
              title="Tournament"
              meta={`${filteredTournaments.length} kejohanan`}
              onMore={() => onNavigate?.('history')}
            />
            {filteredTournaments.length > 0 ? (
              <div className="space-y-2">
                {filteredTournaments.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => onOpenScrim?.(session)}
                    className="w-full rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] p-3 flex items-center gap-3 cursor-pointer text-left transition"
                  >
                    <LogoEmblem src={session.logo_url} label={session.title} className="w-11 h-11 rounded-xl border border-white/10 shrink-0" sizeClass="w-[74%] h-[74%]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-white truncate">{session.title}</span>
                      <span className="block text-xs text-white/55 truncate">
                        {session.host_name || 'Host'} &middot; {session.date || 'TBA'}
                      </span>
                    </span>
                    <StatusBadge live={isLiveSession(session)} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-8 text-center">
                <p className="text-sm text-white/60">Belum ada rekod tournament sepadan.</p>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Floating Mini-Bar — ONLY appears when a real YouTube/TikTok Livestream Scrim is active */}
      {activeLivestream ? (
        <div className="sticky bottom-[96px] md:bottom-4 z-30 mt-auto pt-5">
          <button
            type="button"
            onClick={() => setActiveCategory('livestream')}
            className="w-full md:max-w-[440px] mx-auto flex items-center gap-3 px-3 py-2 rounded-[22px] bg-[#1c1c20]/86 border border-white/[0.12] backdrop-blur-2xl shadow-[0_12px_34px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] active:scale-[0.985] transition cursor-pointer"
          >
            <span
              className={`w-11 h-11 rounded-xl shrink-0 relative flex items-center justify-center text-xs font-black text-white ${
                activeLivestream.platform === 'tiktok'
                  ? 'bg-gradient-to-br from-[#25f4ee] via-[#111] to-[#fe2c55]'
                  : 'bg-gradient-to-br from-rose-600 to-red-800'
              }`}
            >
              {activeLivestream.platform === 'tiktok' ? 'TT' : 'YT'}
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#1c1c20] animate-pulse" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[13px] font-semibold text-white truncate">{activeLivestream.title}</span>
              <span className="block text-xs text-white/60 truncate">
                {activeLivestream.author || 'Host'} &middot; {activeLivestream.platform === 'tiktok' ? 'TikTok Live' : 'YouTube Live'}
              </span>
            </span>
            <span className="w-8 h-8 rounded-full flex items-center justify-center text-emerald-300 shrink-0">
              <Radio className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="w-9 h-9 rounded-full bg-white/[0.14] text-white flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-white ml-0.5" aria-hidden="true" />
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
