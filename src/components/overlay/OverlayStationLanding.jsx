import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronDown,
  Cpu,
  Eye,
  Layers,
  Mail,
  Monitor,
  Moon,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import UmSlider from './UmSlider';

const INITIAL_TEAMS = [
  { rank: 1, tag: 'MBDK', alive: 4, pts: 55, kills: 34, elim: false },
  { rank: 2, tag: 'VSPA', alive: 4, pts: 54, kills: 38, elim: false },
  { rank: 3, tag: 'AIVE', alive: 3, pts: 51, kills: 50, elim: false },
  { rank: 4, tag: '10K', alive: 4, pts: 46, kills: 32, elim: false },
  { rank: 5, tag: 'Z1S', alive: 2, pts: 32, kills: 22, elim: false },
  { rank: 6, tag: 'ARTX', alive: 0, pts: 27, kills: 13, elim: true },
  { rank: 7, tag: 'VSA', alive: 3, pts: 25, kills: 25, elim: false },
  { rank: 8, tag: '4MT', alive: 0, pts: 24, kills: 15, elim: true },
];

const ECOSYSTEM_LOGOS = [
  'OBS STUDIO',
  'GAMELOOP',
  'ONNX v3',
  'ADB BRIDGE',
  'RAPIDOCR',
  'WEBSOCKET :3030',
  'TAURI RUST',
  'SUPABASE',
  'CLOUDFLARE',
];

const WORKFLOW_STEPS = [
  {
    idx: '01',
    title: 'Sambung & Imbas',
    desc: 'Tangkap skrin GameLoop secara terus dan biar ADB auto-scroll 3×3 menyapu setiap kad tanpa terpotong.',
    Icon: Monitor,
  },
  {
    idx: '02',
    title: 'Proses AI Hibrid',
    desc: 'ONNX v3 (99.76% val) bergabung dengan Tesseract, pengesan Elims ML 16×16 dan penapis EMA untuk kiraan stabil.',
    Icon: Cpu,
  },
  {
    idx: '03',
    title: 'Pancarkan ke OBS',
    desc: 'Side Ranking, Top 4 HUD, Kill Pop dan Result Akhir dikemas kini masa nyata terus ke satu URL Browser Source.',
    Icon: Radio,
  },
];

const OPERATOR_CARDS = [
  {
    idx: '01',
    title: 'Host Scrim Harian',
    desc: 'Urus Match 1 hingga Match 5 untuk Tier 1–3, Open Community dan SSS tanpa perlu kira kill manual setiap pusingan.',
    Icon: Layers,
  },
  {
    idx: '02',
    title: 'Caster & Producer OBS',
    desc: 'Kawal Side Ranking, Top 4 HUD dan animasi elimination dari satu paparan bersih dengan preview mini stage.',
    Icon: SlidersHorizontal,
  },
  {
    idx: '03',
    title: 'Komuniti & Pasukan',
    desc: 'Keputusan terus disimpan ke Team Matrix dan halaman profil pasukan SEO di scrim.rykhor.my/team/:slug.',
    Icon: Activity,
  },
];

const FAQS = [
  {
    q: 'Perlu pasang perisian tambahan untuk guna Overlay Station?',
    a: 'Tidak wajib. Versi Web Studio (/overlay-studio) terus berjalan di browser bersama OBS Browser Source. Untuk AI ONNX v3 tempatan, RapidOCR (:4178), ADB auto-scroll dan live forensik, gunakan aplikasi desktop ScrimHub Overlay Station (.exe).',
  },
  {
    q: 'Apa beza Tesseract OCR dengan Engine Testing Beta (ONNX v3)?',
    a: 'Production kekal guna Tesseract OCR yang stabil. Engine Testing Beta menggabungkan ONNX v3 (0.059 ms/digit, 100% tolak trap huruf E) dengan Tesseract sebagai penimbang tara, ditambah pengesan cop bulat Elims 16×16 dan EMA.',
  },
  {
    q: 'Adakah ia menyokong Map Rondo yang ada ciri Recall?',
    a: 'Ya. Hidupkan suis Rondo Recall di bar bawah Live Capture — kematian pertama kekal boleh dihidupkan semula sehingga kematian kedua disahkan.',
  },
  {
    q: 'Bagaimana kalau saya mahu kemas kini versi terbaru?',
    a: 'Ciri Fast Web-OTA memuat turun kemas kini antara muka secara automatik dalam ~35 saat tanpa perlu pasang semula fail .exe setiap kali.',
  },
  {
    q: 'Boleh tarik logo team terus dari Discord atau WhatsApp?',
    a: 'Boleh. Drag-and-drop dari File Manager, Discord atau WhatsApp terus ke ruangan logo Sheets dengan pelarasan saiz seragam.',
  },
  {
    q: 'Adakah Overlay Station masih berhubung dengan data ScrimHub?',
    a: 'Ya, sepenuhnya. Ia sebahagian daripada scrim.rykhor.my — setiap match yang disahkan boleh terus dihantar ke Standings, Rekod Scrim, Team Matrix, dan poster.',
  },
];

const BETA_EMAIL = 'rykhordid@gmail.com';
const BETA_MAILTO = `mailto:${BETA_EMAIL}?subject=${encodeURIComponent('Request for Beta Testing — ScrimHub Overlay Station')}`;

export default function OverlayStationLanding({ onOpenStudio, onBackToHub }) {
  const [theme, setTheme] = useState('dark');
  const [scrolled, setScrolled] = useState(false);

  // Live miniature editor interactive state
  const [mapMode, setMapMode] = useState('Erangel');
  const [engineMode, setEngineMode] = useState('beta');
  const [opacity, setOpacity] = useState(92);
  const [headerAlign, setHeaderAlign] = useState(50);
  const [rowGap, setRowGap] = useState(4);
  const [teams, setTeams] = useState(INITIAL_TEAMS);
  const [lastPop, setLastPop] = useState('');

  const isLight = theme === 'light';

  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    const prev = meta?.getAttribute('content') || 'width=device-width, initial-scale=1.0, viewport-fit=cover';
    if (meta) meta.setAttribute('content', 'width=1200');
    return () => {
      if (meta) meta.setAttribute('content', prev);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const aliveTeams = useMemo(() => teams.filter((t) => !t.elim).length, [teams]);
  const alivePlayers = useMemo(
    () => teams.reduce((sum, t) => sum + (t.elim ? 0 : t.alive), 0),
    [teams]
  );

  const handleSimulateKill = () => {
    setTeams((prev) => {
      const aliveIdx = prev.findIndex((t) => !t.elim && t.tag === 'VSPA');
      const targetIdx = aliveIdx >= 0 ? aliveIdx : prev.findIndex((t) => !t.elim);
      if (targetIdx < 0) return prev;
      const next = prev.map((t, i) =>
        i === targetIdx ? { ...t, kills: t.kills + 1, pts: t.pts + 1 } : t
      );
      next.sort((a, b) => b.pts - a.pts || b.kills - a.kills);
      setLastPop(`${prev[targetIdx].tag} +1 ELIM`);
      return next.map((t, i) => ({ ...t, rank: i + 1 }));
    });
  };

  const handleToggleElim = () => {
    setTeams((prev) => {
      const idx = prev.findIndex((t) => t.tag === 'Z1S');
      if (idx < 0) return prev;
      const willElim = !prev[idx].elim;
      setLastPop(willElim ? 'Z1S ELIMINATED' : 'Z1S RECALLED');
      return prev.map((t, i) =>
        i === idx ? { ...t, elim: willElim, alive: willElim ? 0 : 2 } : t
      );
    });
  };

  const handleResetDemo = () => {
    setTeams(INITIAL_TEAMS);
    setOpacity(92);
    setHeaderAlign(50);
    setRowGap(4);
    setMapMode('Erangel');
    setEngineMode('beta');
    setLastPop('');
  };

  // Surface token helpers matching Ultramock exact palette
  const pageBg = isLight ? 'bg-white text-[#09090b]' : 'bg-[#0a0a0a] text-[#fafafa]';
  const mutedText = isLight ? 'text-[#52525b]' : 'text-[#a1a1aa]';
  const subtleText = isLight ? 'text-[#71717a]' : 'text-[#71717a]';
  const hairlineBorder = isLight ? 'border-black/[0.08]' : 'border-white/[0.08]';
  const gridGapBg = isLight ? 'bg-black/[0.07]' : 'bg-white/[0.08]';
  const cellBg = isLight
    ? 'bg-white hover:bg-[#fbfbfb]'
    : 'bg-[#0a0a0a] hover:bg-[#111111]';
  const footerBg = isLight ? 'bg-[#fafafa]' : 'bg-[#111113]';
  const navGlass = isLight
    ? 'bg-white/75 border-black/[0.08]'
    : 'bg-[#0a0a0a]/75 border-white/[0.10]';

  const navLinkClass = `text-[12px] font-medium uppercase tracking-[0.06em] transition-colors ${
    isLight ? 'text-[#52525b] hover:text-[#09090b]' : 'text-[#a1a1aa] hover:text-[#fafafa]'
  }`;

  const chipStyle = isLight
    ? 'bg-[#d7ff00]/25 border-[#84a600]/30 text-[#3c4d00]'
    : 'bg-[#d7ff00]/[0.12] border-[#d7ff00]/25 text-[#d7ff00]';

  return (
    <div
      className={`min-h-screen overflow-x-clip transition-colors duration-300 ${pageBg}`}
      style={{ fontFamily: "'Geist', 'Inter', system-ui, sans-serif" }}
    >
      {/* 1. Floating Expanding Glass Capsule Navbar */}
      <header className="fixed top-0 inset-x-0 z-50 px-3 sm:px-4 pt-2.5 sm:pt-5 pointer-events-none">
        <div
          className={`pointer-events-auto mx-auto flex items-center justify-between gap-2 sm:gap-3 h-[48px] sm:h-[64px] px-3 sm:px-5 rounded-[18px] sm:rounded-[24px] border backdrop-blur-md transition-[max-width,background-color,border-color] duration-[320ms] ease-[cubic-bezier(0.77,0,0.175,1)] ${navGlass} ${
            scrolled ? 'max-w-[1100px]' : 'max-w-[780px]'
          }`}
        >
          <a
            href="#top"
            className="flex items-center gap-2 shrink-0 focus:outline-none"
            aria-label="ScrimHub Overlay Station"
          >
            <span
              className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full border flex items-center justify-center relative overflow-hidden ${
                isLight ? 'border-black/20 bg-[#09090b]' : 'border-white/20 bg-[#fafafa]'
              }`}
            >
              <span
                className={`absolute right-0 top-0 w-1/2 h-1/2 ${
                  isLight ? 'bg-[#d7ff00]' : 'bg-[#0a0a0a]'
                }`}
              />
              <span
                className={`absolute left-0 bottom-0 w-1/2 h-1/2 ${
                  isLight ? 'bg-white' : 'bg-[#d7ff00]'
                }`}
              />
            </span>
            <span className="text-[12px] sm:text-[13px] font-semibold tracking-[-0.01em] whitespace-nowrap">
              <span className="hidden sm:inline">Overlay </span>Station
            </span>
          </a>

          <nav className="hidden sm:flex items-center gap-3.5 md:gap-5" aria-label="Navigasi utama">
            <a href="#workflow" className={navLinkClass}>Workflow</a>
            <a href="#ciri" className={navLinkClass}>Ciri</a>
            <a href="#showcase" className={navLinkClass}>Modul</a>
            <a href="#edisi" className={navLinkClass}>Edisi</a>
            <a href="#faq" className={navLinkClass}>FAQ</a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme(isLight ? 'dark' : 'light')}
              aria-label={isLight ? 'Tukar ke Mod Gelap' : 'Tukar ke Mod Cerah'}
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-[11px] sm:rounded-[14px] flex items-center justify-center cursor-pointer transition ${
                isLight
                  ? 'um-lnd-sec-light text-[#09090b]'
                  : 'um-lnd-sec-dark text-[#fafafa]'
              }`}
            >
              {isLight ? <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>
            <button
              type="button"
              onClick={onBackToHub}
              className={`hidden sm:inline-flex items-center h-9 px-3.5 rounded-[14px] text-[13px] font-medium cursor-pointer transition ${
                isLight ? 'um-lnd-sec-light text-[#09090b]' : 'um-lnd-sec-dark text-[#fafafa]'
              }`}
            >
              ScrimHub
            </button>
            <button
              type="button"
              onClick={onOpenStudio}
              className={`inline-flex items-center h-8 sm:h-9 px-3 sm:px-3.5 rounded-[11px] sm:rounded-[14px] text-[11.5px] sm:text-[13px] font-semibold cursor-pointer transition whitespace-nowrap ${
                isLight ? 'um-lnd-cta um-lnd-cta-light' : 'um-lnd-cta um-lnd-cta-dark'
              }`}
            >
              Buka Studio
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* 2. Hero Section + Live Interactive Mini Studio */}
        <section className="max-w-[1180px] mx-auto px-3.5 sm:px-8 lg:px-10 pt-20 sm:pt-36 md:pt-44 pb-6 sm:pb-8 text-center">
          <h1
            className="mx-auto max-w-[920px] font-medium tracking-[-0.035em] leading-[0.98]"
            style={{ fontSize: 'clamp(1.75rem, 5.5vw, 4.5rem)' }}
          >
            Enjin siaran &amp; overlay live untuk PUBG Mobile
          </h1>
          <p className={`mx-auto max-w-[580px] mt-3 sm:mt-6 text-[13px] sm:text-[17px] leading-[1.5] ${mutedText}`}>
            Imbas skrin GameLoop secara masa nyata dengan AI ONNX v3, kemas kini Side Ranking,
            Top 4 HUD dan kill feed terus ke OBS — tanpa tekan manual setiap pusingan.
          </p>

          <div className="mt-5 sm:mt-9 flex items-center justify-center gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={onOpenStudio}
              className={`h-9 sm:h-12 px-4 sm:px-7 rounded-[12px] sm:rounded-[16px] text-[12px] sm:text-[14px] font-semibold cursor-pointer inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition active:scale-[0.98] ${
                isLight ? 'um-lnd-cta um-lnd-cta-light' : 'um-lnd-cta um-lnd-cta-dark'
              }`}
            >
              <span>Buka Studio</span>
              <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <a
              href="#edisi"
              className={`h-9 sm:h-12 px-3.5 sm:px-5 rounded-[12px] sm:rounded-[16px] text-[12px] sm:text-[14px] font-medium inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition ${
                isLight ? 'um-lnd-sec-light text-[#09090b]' : 'um-lnd-sec-dark text-[#fafafa]'
              }`}
            >
              <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Request Beta</span>
            </a>
          </div>

          {/* Interactive Miniature Studio Preview */}
          <div
            className={`mt-7 sm:mt-14 text-left rounded-[16px] sm:rounded-[24px] border overflow-hidden ${hairlineBorder} ${
              isLight ? 'bg-[#f4f4f5] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.16)]' : 'bg-[#101012] shadow-[0_40px_100px_-30px_rgba(0,0,0,0.85)]'
            }`}
          >
            {/* Editor Mini Toolbar */}
            <div
              className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-2 sm:py-3 border-b ${hairlineBorder} ${
                isLight ? 'bg-white/90' : 'bg-[#141416]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#d7ff00]" />
                <span className="font-mono text-[11px] uppercase tracking-[0.1em] opacity-80">
                  Live Preview · {mapMode}
                </span>
                <div className="hidden sm:flex items-center gap-1 ml-2">
                  {['Erangel', 'Rondo', 'Miramar'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMapMode(m)}
                      className={`h-7 px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition ${
                        mapMode === m
                          ? isLight
                            ? 'bg-[#09090b] text-white'
                            : 'bg-[#d7ff00] text-[#09090b]'
                          : isLight
                          ? 'text-[#52525b] hover:bg-black/5'
                          : 'text-[#a1a1aa] hover:bg-white/5'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEngineMode(engineMode === 'beta' ? 'tess' : 'beta')}
                  className={`h-7 px-2.5 rounded-full font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer border transition ${
                    engineMode === 'beta'
                      ? chipStyle
                      : isLight
                      ? 'border-black/10 text-[#52525b]'
                      : 'border-white/10 text-[#a1a1aa]'
                  }`}
                >
                  {engineMode === 'beta' ? 'Beta ONNX v3' : 'Tesseract OCR'}
                </button>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  aria-label="Reset preview"
                  className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition ${
                    isLight ? 'hover:bg-black/5 text-[#52525b]' : 'hover:bg-white/10 text-[#a1a1aa]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Viewport + Inspector Rail (side-by-side at md/768px so Chrome phone Desktop mode matches Ultramock) */}
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_250px] lg:grid-cols-[minmax(0,1fr)_280px]">
              {/* Simulated Broadcast 16:9 Stage (isolated dark surface — immune to Light Mode) */}
              <div
                className="relative min-h-[260px] sm:min-h-[380px] md:min-h-[420px] p-3.5 sm:p-6 md:p-7 flex flex-col justify-between overflow-hidden text-white"
                style={{
                  color: '#fafafa',
                  background:
                    mapMode === 'Rondo'
                      ? 'radial-gradient(circle at 20% 20%, #2a3322 0%, #0f120d 55%, #070807 100%)'
                      : mapMode === 'Miramar'
                      ? 'radial-gradient(circle at 25% 15%, #3d2d1d 0%, #16110c 55%, #080706 100%)'
                      : 'radial-gradient(circle at 22% 18%, #1f2b36 0%, #0f1318 55%, #07080a 100%)',
                }}
              >
                {/* Top HUD bar */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 rounded-[10px] border border-white/10 bg-black/55 backdrop-blur-md px-3 py-1.5 text-white">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                      Remaining
                    </span>
                    <span className="font-mono tabular-nums text-[15px] font-bold">
                      {alivePlayers}
                    </span>
                    <span className="w-px h-3.5 bg-white/15" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                      Team
                    </span>
                    <span className="font-mono tabular-nums text-[15px] font-bold text-[#d7ff00]">
                      {aliveTeams}
                    </span>
                  </div>

                  {lastPop && (
                    <div className="rounded-[10px] border border-[#d7ff00]/35 bg-[#d7ff00]/15 backdrop-blur-md px-3 py-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#d7ff00]">
                      {lastPop}
                    </div>
                  )}
                </div>

                {/* Live Side Ranking Mock */}
                <div className="self-end w-[205px] sm:w-[248px] rounded-[12px] sm:rounded-[14px] overflow-hidden border border-white/10 shadow-2xl mt-2"
                  style={{ opacity: opacity / 100 }}
                >
                  <div className="bg-gradient-to-r from-[#facc15] to-[#eab308] text-[#09090b] px-3 py-1.5 flex items-center justify-between text-[10px] font-bold tracking-[0.06em]">
                    <span>#</span>
                    <span
                      className="flex-1 px-2"
                      style={{
                        textAlign: headerAlign < 35 ? 'left' : headerAlign > 65 ? 'right' : 'center',
                      }}
                    >
                      TEAM
                    </span>
                    <span className="w-12 text-center">ALIVE</span>
                    <span className="w-8 text-right">PTS</span>
                  </div>
                  <div
                    className="bg-[#0b0b0e]/90 p-1.5 flex flex-col"
                    style={{ gap: `${rowGap}px` }}
                  >
                    {teams.map((t) => (
                      <div
                        key={t.tag}
                        className={`flex items-center justify-between px-2 py-1 rounded-[6px] text-[11px] font-mono tabular-nums transition-opacity ${
                          t.elim ? 'opacity-40 bg-white/[0.02] text-zinc-400' : 'bg-white/[0.05] text-white'
                        }`}
                      >
                        <span className="w-4 text-zinc-400">{t.rank}</span>
                        <span className="flex-1 px-2 font-sans font-semibold tracking-[0.02em] truncate">
                          {t.tag}
                        </span>
                        <span className="w-12 flex items-center justify-center gap-[3px]">
                          {[0, 1, 2, 3].map((b) => (
                            <span
                              key={b}
                              className={`w-[5px] h-[11px] rounded-[1.5px] transition-colors ${
                                !t.elim && b < t.alive ? 'bg-[#facc15]' : 'bg-white/15'
                              }`}
                            />
                          ))}
                        </span>
                        <span className="w-8 text-right font-bold">{t.pts}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom Timeline Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/50 backdrop-blur-md px-3 py-1 font-mono text-[10px] text-zinc-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>OBS WS :3030 · {engineMode === 'beta' ? 'ONNX v3 + Elims ML' : 'Tesseract'}</span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400">
                    Cuba slider kanan →
                  </span>
                </div>
              </div>

              {/* Right Inspector Rail (real UmSlider controls) */}
              <div
                className={`p-4 border-t md:border-t-0 md:border-l flex flex-col gap-4 ${hairlineBorder} ${
                  isLight ? 'bg-white' : 'bg-[#111113]'
                }`}
              >
                <div>
                  <p className={`font-mono text-[10px] uppercase tracking-[0.12em] mb-2.5 ${subtleText}`}>
                    Uji Simulasi Live
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleSimulateKill}
                      className={`h-9 rounded-[12px] text-[12px] font-medium cursor-pointer transition ${
                        isLight ? 'um-lnd-sec-light text-[#09090b]' : 'um-lnd-sec-dark text-[#fafafa]'
                      }`}
                    >
                      +1 Elim VSPA
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleElim}
                      className={`h-9 rounded-[12px] text-[12px] font-medium cursor-pointer transition ${
                        isLight ? 'um-lnd-sec-light text-[#09090b]' : 'um-lnd-sec-dark text-[#fafafa]'
                      }`}
                    >
                      {teams.find((t) => t.tag === 'Z1S')?.elim ? 'Recall Z1S' : 'Elim Z1S'}
                    </button>
                  </div>
                </div>

                <div className={`um-station ${isLight ? 'um-light' : ''} border-t pt-4 space-y-2.5 ${hairlineBorder}`}>
                  <p className={`font-mono text-[10px] uppercase tracking-[0.12em] ${subtleText}`}>
                    Side Ranking
                  </p>
                  <UmSlider
                    label="Opacity"
                    valueText={`${opacity}%`}
                    min={40}
                    max={100}
                    value={opacity}
                    accentColor={isLight ? '#84a600' : '#d7ff00'}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                  />
                  <UmSlider
                    label="Team Align"
                    valueText={headerAlign < 35 ? 'Kiri' : headerAlign > 65 ? 'Kanan' : 'Tengah'}
                    min={0}
                    max={100}
                    value={headerAlign}
                    accentColor={isLight ? '#84a600' : '#d7ff00'}
                    onChange={(e) => setHeaderAlign(Number(e.target.value))}
                  />
                  <UmSlider
                    label="Row Gap"
                    valueText={`${rowGap}px`}
                    min={0}
                    max={12}
                    value={rowGap}
                    accentColor={isLight ? '#84a600' : '#d7ff00'}
                    onChange={(e) => setRowGap(Number(e.target.value))}
                  />
                </div>

                <div className={`border-t pt-4 mt-auto flex items-center justify-between text-[11px] ${hairlineBorder} ${mutedText}`}>
                  <span>Elims ML 16×16</span>
                  <span className="font-mono text-emerald-500">96.6% TN</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Ecosystem Marquee Strip */}
        <section className="max-w-[1100px] mx-auto px-5 sm:px-8 pt-16 pb-4 text-center">
          <p className={`font-mono text-[11px] uppercase tracking-[0.16em] mb-6 ${subtleText}`}>
            Dikuasakan Oleh Ekosistem Siaran &amp; AI
          </p>
          <div className="relative overflow-hidden">
            <div className={`pointer-events-none absolute inset-y-0 left-0 w-16 z-10 bg-gradient-to-r ${isLight ? 'from-white' : 'from-[#0a0a0a]'} to-transparent`} />
            <div className={`pointer-events-none absolute inset-y-0 right-0 w-16 z-10 bg-gradient-to-l ${isLight ? 'from-white' : 'from-[#0a0a0a]'} to-transparent`} />
            <div className="um-lnd-marquee flex items-center gap-12 whitespace-nowrap w-max">
              {[...ECOSYSTEM_LOGOS, ...ECOSYSTEM_LOGOS].map((name, i) => (
                <span
                  key={`${name}_${i}`}
                  className={`font-mono text-[13px] font-semibold tracking-[0.14em] ${
                    isLight ? 'text-[#71717a]/80' : 'text-[#a1a1aa]/70'
                  }`}
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* 4. 3-Step Workflow (Hairline gap-px grid) */}
        <section id="workflow" className="max-w-[1180px] mx-auto px-4 sm:px-8 lg:px-10 mt-20 sm:mt-32 md:mt-40">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] md:items-end gap-4 md:gap-12 lg:gap-16 mb-7 sm:mb-10">
            <h2
              className="font-medium tracking-[-0.04em] leading-[0.95]"
              style={{ fontSize: 'clamp(1.7rem, 4.5vw, 3.75rem)' }}
            >
              Dari skrin game ke siaran OBS
            </h2>
            <p className={`text-[14px] sm:text-[15px] leading-[1.6] ${mutedText}`}>
              Aliran kerja ringkas dari GameLoop terus ke paparan broadcast. Tanpa taip mata,
              tanpa tukar tab semasa perlawanan berlangsung.
            </p>
          </div>

          <div className={`rounded-[18px] sm:rounded-[24px] border overflow-hidden grid grid-cols-1 sm:grid-cols-3 gap-px ${hairlineBorder} ${gridGapBg}`}>
            {WORKFLOW_STEPS.map(({ idx, title, desc, Icon }) => (
              <div key={idx} className={`p-5 sm:p-6 md:p-8 transition-colors ${cellBg}`}>
                <div className="flex items-center justify-between mb-5 sm:mb-8">
                  <span className={`w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] sm:rounded-[16px] border flex items-center justify-center ${chipStyle}`}>
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </span>
                  <span className={`font-mono text-[11px] ${subtleText}`}>[{idx}]</span>
                </div>
                <h3 className="text-[18px] sm:text-[20px] md:text-[22px] font-medium tracking-[-0.02em] leading-[1.15]">{title}</h3>
                <p className={`mt-2.5 sm:mt-3 text-[13px] sm:text-[14px] leading-[1.55] ${mutedText}`}>{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Alternating Bento Feature Stack */}
        <section id="ciri" className="max-w-[1180px] mx-auto px-4 sm:px-8 lg:px-10 mt-20 sm:mt-32 md:mt-40">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] md:items-end gap-4 md:gap-12 lg:gap-16 mb-7 sm:mb-10">
            <h2
              className="font-medium tracking-[-0.04em] leading-[0.95]"
              style={{ fontSize: 'clamp(1.7rem, 4.5vw, 3.75rem)' }}
            >
              Semua kawalan broadcast dalam satu studio
            </h2>
            <p className={`text-[14px] sm:text-[15px] leading-[1.6] ${mutedText}`}>
              Setiap modul direka khusus untuk kelajuan dan ketepatan siaran scrim PUBG Mobile —
              dari pembacaan AI sehingga reka bentuk poster.
            </p>
          </div>

          <div className="space-y-4 sm:space-y-5">
            {/* Row 1: Text L / Visual R */}
            <div className={`rounded-[18px] sm:rounded-[24px] border overflow-hidden grid grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)] lg:grid-cols-[360px_minmax(0,1fr)] ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0e0e10]'}`}>
              <div className="p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
                <h3 className="text-[19px] sm:text-[22px] font-medium tracking-[-0.02em]">
                  AI Vision Hibrid (ONNX v3 + Tesseract)
                </h3>
                <p className={`mt-2.5 sm:mt-3 text-[13px] sm:text-[14px] leading-[1.6] ${mutedText}`}>
                  ONNX v3 membaca digit kill dalam 0.059 ms, menolak perangkap huruf &lsquo;E&rsquo;
                  sepenuhnya, dan menggunakan Tesseract sebagai penimbang tara apabila keyakinan rendah.
                </p>
              </div>
              <div className={`p-5 sm:p-7 lg:p-10 border-t md:border-t-0 md:border-l flex items-center justify-center ${hairlineBorder} ${isLight ? 'bg-white' : 'bg-[#121215]'}`}>
                <div className={`w-full max-w-[440px] rounded-[18px] border p-5 space-y-3 ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0a0a0a]'}`}>
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className={subtleText}>MODEL AKTIF</span>
                    <span className="text-emerald-500">pubg_digits_v3.onnx</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { k: 'VAL ACC', v: '99.76%' },
                      { k: 'TRAP E', v: '40/40' },
                      { k: 'LATENSI', v: '0.059ms' },
                    ].map((st) => (
                      <div key={st.k} className={`rounded-[12px] border p-3 ${hairlineBorder}`}>
                        <p className={`font-mono text-[9px] uppercase tracking-[0.1em] ${subtleText}`}>{st.k}</p>
                        <p className="mt-1 font-mono tabular-nums text-[16px] font-semibold">{st.v}</p>
                      </div>
                    ))}
                  </div>
                  <div className={`rounded-[12px] border px-3 py-2 flex items-center justify-between text-[12px] ${hairlineBorder}`}>
                    <span className={mutedText}>Elims Circular Stamp ML (16×16)</span>
                    <span className={`font-mono text-[11px] ${isLight ? 'text-[#4d6100]' : 'text-[#d7ff00]'}`}>TP 92.5% · TN 96.6%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Row 2: Visual L / Text R */}
            <div className={`rounded-[18px] sm:rounded-[24px] border overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[minmax(0,1fr)_360px] ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0e0e10]'}`}>
              <div className={`order-2 md:order-1 p-5 sm:p-7 lg:p-10 border-t md:border-t-0 md:border-r flex items-center justify-center ${hairlineBorder} ${isLight ? 'bg-white' : 'bg-[#121215]'}`}>
                <div className={`w-full max-w-[440px] rounded-[18px] border p-5 space-y-3 ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0a0a0a]'}`}>
                  <div className="flex items-center justify-between text-[12px] font-medium">
                    <span>Kawalan Lajur Sheets</span>
                    <Eye className={`w-4 h-4 ${subtleText}`} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['Flag Negara', 'Logo Team', 'Nama IGN', 'Bar Alive', 'Legenda'].map((pill) => (
                      <span
                        key={pill}
                        className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[11px] font-medium ${hairlineBorder} ${
                          isLight ? 'bg-white text-[#09090b]' : 'bg-[#151518] text-[#fafafa]'
                        }`}
                      >
                        <Check className="w-3 h-3 text-emerald-500" />
                        {pill}
                      </span>
                    ))}
                  </div>
                  <p className={`text-[12px] ${mutedText}`}>
                    Susunan teks header <strong className="font-mono">TEAM</strong> &amp; nama pasukan boleh dilaras
                    (Kiri / Tengah / Kanan) serta pelaras ketelusan legenda.
                  </p>
                </div>
              </div>
              <div className="order-1 md:order-2 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
                <h3 className="text-[19px] sm:text-[22px] font-medium tracking-[-0.02em]">
                  Side Ranking PMGC &amp; Top 4 HUD
                </h3>
                <p className={`mt-2.5 sm:mt-3 text-[13px] sm:text-[14px] leading-[1.6] ${mutedText}`}>
                  Paparan 4 mini bar alive segerak terus dengan Remaining atas dan Top 4 HUD.
                  Sembunyi atau papar setiap lajur dengan satu klik ikon mata.
                </p>
              </div>
            </div>

            {/* Row 3: 2-column Bento Pair */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className={`rounded-[24px] border p-8 sm:p-9 ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0e0e10]'}`}>
                <span className={`w-10 h-10 rounded-[14px] border flex items-center justify-center mb-5 ${chipStyle}`}>
                  <Zap className="w-4 h-4" />
                </span>
                <h3 className="text-[22px] font-medium tracking-[-0.02em]">ADB Auto-Scroll Pintar</h3>
                <p className={`mt-2.5 text-[14px] leading-[1.6] ${mutedText}`}>
                  Ingat kedudukan setiap halaman 3×3 (P1 slot 3–11, P2 slot 12–20, P3) dan melangkau
                  halaman pasukan yang sudah terkeluar supaya pusingan imbas jauh lebih pantas.
                </p>
                <div className="mt-6 grid grid-cols-3 gap-2 font-mono text-[10px]">
                  <div className={`rounded-[10px] border p-2.5 ${hairlineBorder}`}>P1 · #03–#11<br /><span className="text-emerald-500">IMBAS</span></div>
                  <div className={`rounded-[10px] border p-2.5 ${hairlineBorder}`}>P2 · #12–#20<br /><span className="text-emerald-500">IMBAS</span></div>
                  <div className={`rounded-[10px] border p-2.5 opacity-50 ${hairlineBorder}`}>P3 · OUT<br /><span>LANGKAU</span></div>
                </div>
              </div>

              <div className={`rounded-[24px] border p-8 sm:p-9 ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0e0e10]'}`}>
                <span className={`w-10 h-10 rounded-[14px] border flex items-center justify-center mb-5 ${chipStyle}`}>
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <h3 className="text-[22px] font-medium tracking-[-0.02em]">Recall Rondo &amp; Live Forensik</h3>
                <p className={`mt-2.5 text-[14px] leading-[1.6] ${mutedText}`}>
                  Kawal peraturan Recall di map Rondo dan eksport pakej forensik ZIP lengkap
                  dengan snapshot kad untuk diagnosis ralat terus dari setiap match.
                </p>
                <div className="mt-6 flex flex-wrap gap-2 font-mono text-[10px]">
                  <span className={`rounded-full border px-3 py-1 ${hairlineBorder}`}>Rondo Recall 1×</span>
                  <span className={`rounded-full border px-3 py-1 ${hairlineBorder}`}>Fast Web-OTA</span>
                  <span className={`rounded-full border px-3 py-1 ${hairlineBorder}`}>Forensik ZIP</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Showcase Mosaic */}
        <section id="showcase" className="max-w-[1180px] mx-auto px-4 sm:px-8 lg:px-10 mt-20 sm:mt-32 md:mt-40">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] md:items-end gap-4 md:gap-12 lg:gap-16 mb-7 sm:mb-10">
            <h2
              className="font-medium tracking-[-0.04em] leading-[0.95]"
              style={{ fontSize: 'clamp(1.7rem, 4.5vw, 3.75rem)' }}
            >
              Modul siap guna untuk setiap babak
            </h2>
            <p className={`text-[14px] sm:text-[15px] leading-[1.6] ${mutedText}`}>
              Setiap lapisan disegerakkan secara automatik dari Sheets ke skrin siaran OBS anda.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {/* 1. Side Ranking PMGC */}
            <div className="relative h-56 sm:h-60 rounded-[20px] border border-white/[0.09] bg-gradient-to-br from-[#1b2230] via-[#0e1118] to-[#09090b] overflow-hidden flex flex-col text-white">
              <div className="flex-1 flex items-center justify-center p-4 pb-1">
                <div className="w-[186px] rounded-[10px] overflow-hidden border border-white/10 shadow-2xl">
                  <div className="bg-gradient-to-r from-[#facc15] to-[#eab308] text-[#09090b] px-2.5 py-1 flex items-center justify-between text-[8px] font-bold tracking-[0.06em]">
                    <span>#</span>
                    <span className="flex-1 text-center">TEAM</span>
                    <span className="w-9 text-center">ALIVE</span>
                    <span className="w-6 text-right">PTS</span>
                  </div>
                  <div className="bg-[#0b0b0e]/95 p-1 flex flex-col gap-[3px] font-mono tabular-nums text-[8.5px]">
                    {[
                      { r: 1, n: 'MBDK', a: 4, p: 55 },
                      { r: 2, n: 'VSPA', a: 4, p: 54 },
                      { r: 3, n: 'AIVE', a: 3, p: 51 },
                      { r: 4, n: '10K', a: 4, p: 46 },
                      { r: 5, n: 'ARTX', a: 0, p: 27, out: true },
                    ].map((row) => (
                      <div
                        key={row.n}
                        className={`flex items-center justify-between px-1.5 py-[3px] rounded-[4px] ${
                          row.out ? 'opacity-35 bg-white/[0.02]' : 'bg-white/[0.06]'
                        }`}
                      >
                        <span className="w-3 text-zinc-400">{row.r}</span>
                        <span className="flex-1 px-1 font-sans font-semibold text-white">{row.n}</span>
                        <span className="w-9 flex justify-center gap-[2px]">
                          {[0, 1, 2, 3].map((b) => (
                            <span
                              key={b}
                              className={`w-[3.5px] h-[7px] rounded-[1px] ${
                                !row.out && b < row.a ? 'bg-[#facc15]' : 'bg-white/15'
                              }`}
                            />
                          ))}
                        </span>
                        <span className="w-6 text-right font-bold">{row.p}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="px-5 pb-4 pt-2 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div>
                  <span className="inline-block font-mono text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-[#facc15]/15 text-[#facc15] border border-[#facc15]/25 mb-1.5">
                    LIVE
                  </span>
                  <p className="text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] leading-tight">
                    Side Ranking PMGC
                  </p>
                </div>
              </div>
            </div>

            {/* 2. Top 4 Alive HUD */}
            <div className="relative h-56 sm:h-60 rounded-[20px] border border-white/[0.09] bg-gradient-to-br from-[#272320] via-[#12100f] to-[#09090b] overflow-hidden flex flex-col text-white">
              <div className="flex-1 flex flex-col items-center justify-center gap-2.5 p-4 pb-1">
                <div className="w-full max-w-[235px] rounded-[8px] border border-white/10 bg-black/65 px-2.5 py-1 flex items-center justify-between font-mono text-[8.5px]">
                  <span className="text-zinc-400">TOP 4 HUD</span>
                  <span className="text-emerald-400 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    SYNCED · 15 ALIVE
                  </span>
                </div>
                <div className="w-full max-w-[235px] grid grid-cols-2 gap-2">
                  {[
                    { r: '#1', n: 'MBDK', a: 4, p: '55 PTS' },
                    { r: '#2', n: 'VSPA', a: 4, p: '54 PTS' },
                    { r: '#3', n: 'AIVE', a: 3, p: '51 PTS' },
                    { r: '#4', n: '10K', a: 4, p: '46 PTS' },
                  ].map((t) => (
                    <div
                      key={t.n}
                      className="rounded-[8px] border border-white/10 bg-[#141416]/95 px-2.5 py-2 shadow-lg"
                    >
                      <div className="flex items-center justify-between text-[9px] font-bold">
                        <span className="text-[#facc15] font-mono">{t.r}</span>
                        <span className="text-white">{t.n}</span>
                        <span className="text-zinc-400 font-mono text-[7.5px]">{t.p}</span>
                      </div>
                      <div className="mt-1.5 flex gap-1">
                        {[0, 1, 2, 3].map((b) => (
                          <span
                            key={b}
                            className={`h-[4px] flex-1 rounded-full ${
                              b < t.a ? 'bg-[#d7ff00]' : 'bg-white/15'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="px-5 pb-4 pt-2 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div>
                  <span className="inline-block font-mono text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 mb-1.5">
                    SYNC
                  </span>
                  <p className="text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] leading-tight">
                    Top 4 Alive HUD
                  </p>
                </div>
              </div>
            </div>

            {/* 3. Kill Pop Banner */}
            <div className="relative h-56 sm:h-60 rounded-[20px] border border-white/[0.09] bg-gradient-to-br from-[#2f2010] via-[#151009] to-[#09090b] overflow-hidden flex flex-col text-white">
              <div className="flex-1 flex flex-col items-center justify-center gap-2.5 p-4 pb-1">
                <div className="w-full max-w-[228px] rounded-[9px] border border-red-400/40 bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#991b1b] px-3 py-2 shadow-[0_10px_28px_-8px_rgba(220,38,38,0.55)] -skew-x-6">
                  <div className="skew-x-6 flex items-center justify-between">
                    <div>
                      <p className="font-mono text-[7.5px] uppercase tracking-[0.14em] text-red-200/80">
                        TEAM ELIMINATED
                      </p>
                      <p className="text-[12px] font-extrabold tracking-[0.04em] text-white">
                        AIM PAJAU · #13
                      </p>
                    </div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-black/35 text-[#facc15]">
                      4K
                    </span>
                  </div>
                </div>
                <div className="w-full max-w-[205px] rounded-[9px] border border-[#facc15]/40 bg-gradient-to-r from-[#facc15] via-[#eab308] to-[#ca8a04] px-3 py-1.5 shadow-[0_8px_22px_-6px_rgba(250,204,21,0.45)] -skew-x-6">
                  <div className="skew-x-6 flex items-center justify-between text-[#09090b]">
                    <span className="text-[10px] font-extrabold tracking-[0.03em]">
                      10K COMPE
                    </span>
                    <span className="font-mono text-[9.5px] font-black">
                      +1 ELIM · 12K
                    </span>
                  </div>
                </div>
              </div>
              <div className="px-5 pb-4 pt-2 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div>
                  <span className="inline-block font-mono text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/25 mb-1.5">
                    MOTION
                  </span>
                  <p className="text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] leading-tight">
                    Kill Pop Banner
                  </p>
                </div>
              </div>
            </div>

            {/* 4. Result Akhir OCR */}
            <div className="relative h-56 sm:h-60 rounded-[20px] border border-white/[0.09] bg-gradient-to-br from-[#172554] via-[#0d1326] to-[#09090b] overflow-hidden flex flex-col text-white">
              <div className="flex-1 flex items-center justify-center p-4 pb-1">
                <div className="w-full max-w-[238px] grid grid-cols-[1.1fr_1fr] gap-2">
                  <div className="rounded-[8px] border border-[#facc15]/40 bg-gradient-to-b from-[#2b2410] to-[#0b0b0c] p-2">
                    <div className="flex items-center justify-between text-[8px] font-bold text-[#facc15] mb-1">
                      <span>#1 WWCD</span>
                      <span>12K</span>
                    </div>
                    <div className="space-y-[3px] font-mono text-[7.5px] text-zinc-200">
                      <div className="flex justify-between"><span>FanzyXR</span><span>4</span></div>
                      <div className="flex justify-between"><span>Light10K</span><span>5</span></div>
                      <div className="flex justify-between"><span>Cidd10K</span><span>2</span></div>
                      <div className="flex justify-between"><span>Wannn10K</span><span>1</span></div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {[
                      { r: 2, n: 'DS II', k: '8K' },
                      { r: 3, n: 'AIVE', k: '6K' },
                      { r: 4, n: 'VSPA', k: '10K' },
                    ].map((c) => (
                      <div
                        key={c.r}
                        className="flex-1 rounded-[6px] border border-amber-300/30 bg-gradient-to-r from-[#a16207]/60 to-[#422006]/70 px-2 flex items-center justify-between font-mono text-[8px]"
                      >
                        <span className="font-bold text-[#fde047]">#{c.r}</span>
                        <span className="text-white font-sans font-semibold">{c.n}</span>
                        <span className="text-zinc-200">{c.k}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="px-5 pb-4 pt-2 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div>
                  <span className="inline-block font-mono text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-sky-400/15 text-sky-300 border border-sky-400/25 mb-1.5">
                    OCR
                  </span>
                  <p className="text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] leading-tight">
                    Result Akhir
                  </p>
                </div>
              </div>
            </div>

            {/* 5. Poster Gempur */}
            <div className="relative h-56 sm:h-60 rounded-[20px] border border-white/[0.09] bg-gradient-to-br from-[#1f2e08] via-[#101707] to-[#09090b] overflow-hidden flex flex-col text-white">
              <div className="flex-1 flex items-center justify-center p-3.5 pb-0.5">
                <div className="w-[118px] h-[142px] rounded-[9px] border border-[#d7ff00]/30 bg-gradient-to-b from-[#171b0d] to-[#090a07] p-2 shadow-2xl flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[6px] uppercase tracking-[0.12em] text-[#d7ff00]">
                      OVERALL
                    </span>
                    <span className="font-mono text-[5.5px] text-zinc-400">4:5 PNG</span>
                  </div>
                  <p className="text-[8.5px] font-extrabold tracking-[0.02em] text-white leading-none mb-2">
                    STANDINGS
                  </p>
                  <div className="space-y-[3px] flex-1 font-mono text-[6.5px]">
                    {[
                      { r: 1, n: 'MBDK', p: 55, top: true },
                      { r: 2, n: 'VSPA', p: 54 },
                      { r: 3, n: 'AIVE', p: 51 },
                      { r: 4, n: '10K', p: 46 },
                      { r: 5, n: 'Z1S', p: 32 },
                    ].map((row) => (
                      <div
                        key={row.n}
                        className={`flex items-center justify-between px-1.5 py-[2.5px] rounded-[3px] ${
                          row.top
                            ? 'bg-[#d7ff00] text-[#09090b] font-bold'
                            : 'bg-white/[0.07] text-zinc-200'
                        }`}
                      >
                        <span>#{row.r} {row.n}</span>
                        <span>{row.p}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-1 border-t border-white/10 text-[5px] font-mono text-zinc-500 text-center tracking-[0.12em]">
                    SCRIM.RYKHOR.MY
                  </div>
                </div>
              </div>
              <div className="px-5 pb-4 pt-2 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div>
                  <span className="inline-block font-mono text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-[#d7ff00]/15 text-[#d7ff00] border border-[#d7ff00]/25 mb-1.5">
                    EXPORT
                  </span>
                  <p className="text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] leading-tight">
                    Poster Gempur
                  </p>
                </div>
              </div>
            </div>

            {/* 6. Mini Stage Preview + 3x3 Live Capture */}
            <div className="relative h-56 sm:h-60 rounded-[20px] border border-white/[0.09] bg-gradient-to-br from-[#1f1f24] via-[#101013] to-[#09090b] overflow-hidden flex flex-col text-white">
              <div className="flex-1 flex items-center justify-center p-4 pb-1">
                <div className="w-full max-w-[238px] rounded-[10px] border border-white/10 bg-[#0b0b0e] p-2 grid grid-cols-[1.35fr_1fr] gap-2 shadow-2xl">
                  <div>
                    <div className="flex items-center justify-between font-mono text-[6px] text-zinc-400 mb-1">
                      <span>3×3 SCAN</span>
                      <span className="text-emerald-400">ONNX v3</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { s: '#03', out: true },
                        { s: '#04', out: true },
                        { s: '#05', out: false },
                        { s: '#06', out: true },
                        { s: '#07', out: false },
                        { s: '#08', out: true },
                        { s: '#09', out: false },
                        { s: '#10', out: true },
                        { s: '#11', out: false },
                      ].map((box) => (
                        <div
                          key={box.s}
                          className={`h-6 rounded-[3px] border px-0.5 flex flex-col justify-between font-mono text-[5.5px] ${
                            box.out
                              ? 'border-red-400/50 bg-red-500/10 text-red-300'
                              : 'border-emerald-400/55 bg-emerald-500/10 text-emerald-300'
                          }`}
                        >
                          <span>{box.s}</span>
                          <span className="opacity-70">{box.out ? 'OUT' : 'A4'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="rounded-[4px] border border-white/10 bg-[#14171c] p-1 flex items-center justify-between font-mono text-[5.5px]">
                      <span className="text-zinc-300">STAGE</span>
                      <span className="px-1 rounded bg-[#d7ff00]/20 text-[#d7ff00]">ON</span>
                    </div>
                    <div className="flex-1 rounded-[4px] border border-white/10 bg-black/50 p-1 flex flex-col justify-center gap-[3px] font-mono text-[6px]">
                      <div className="flex justify-between text-emerald-300"><span>#05 Z1S</span><span>8K</span></div>
                      <div className="flex justify-between text-zinc-200"><span>#07 MBDK</span><span>4K</span></div>
                      <div className="flex justify-between text-zinc-200"><span>#09 10K</span><span>9K</span></div>
                      <div className="flex justify-between text-red-300/70"><span>#03 EZ</span><span>OUT</span></div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="px-5 pb-4 pt-2 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div>
                  <span className="inline-block font-mono text-[9px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-white/10 text-zinc-200 border border-white/15 mb-1.5">
                    MONITOR
                  </span>
                  <p className="text-[16px] sm:text-[17px] font-medium tracking-[-0.02em] leading-tight">
                    Mini Stage Preview
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Borderless Editorial Pull-Quote */}
        <section className="max-w-[1100px] mx-auto px-4 sm:px-8 mt-20 sm:mt-32 md:mt-40">
          <p className={`font-mono text-[11px] uppercase tracking-[0.18em] mb-5 ${isLight ? 'text-[#4d6100]' : 'text-[#d7ff00]'}`}>
            SCRIMHUB BROADCAST
          </p>
          <blockquote
            className="max-w-[760px] font-medium tracking-[-0.025em] leading-[1.28]"
            style={{ fontSize: 'clamp(1.3rem, 3vw, 2rem)' }}
          >
            &ldquo;Apa yang dulu perlukan operator tambahan untuk taip kill setiap minit,
            kini berjalan terus dari skrin game ke OBS — dari drop pertama sampai WWCD.&rdquo;
          </blockquote>
          <p className="mt-5 sm:mt-6 text-[13px] sm:text-[14px]">
            <span className="font-semibold">ry.khor</span>{' '}
            <span className={mutedText}>· Pengasas SCRIMHUB</span>
          </p>
        </section>

        {/* 8. Built for Operators (3-col hairline grid) */}
        <section className="max-w-[1180px] mx-auto px-4 sm:px-8 lg:px-10 mt-20 sm:mt-32 md:mt-40">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] md:items-end gap-4 md:gap-12 lg:gap-16 mb-7 sm:mb-10">
            <h2
              className="font-medium tracking-[-0.04em] leading-[0.95]"
              style={{ fontSize: 'clamp(1.7rem, 4.5vw, 3.75rem)' }}
            >
              Dibina untuk setiap jenis penganjur
            </h2>
            <p className={`text-[14px] sm:text-[15px] leading-[1.6] ${mutedText}`}>
              Sama ada scrim komuniti malam ini atau liga berkala berbilang pusingan.
            </p>
          </div>
          <div className={`rounded-[18px] sm:rounded-[24px] border overflow-hidden grid grid-cols-1 sm:grid-cols-3 gap-px ${hairlineBorder} ${gridGapBg}`}>
            {OPERATOR_CARDS.map(({ idx, title, desc, Icon }) => (
              <div key={idx} className={`p-5 sm:p-6 md:p-8 transition-colors ${cellBg}`}>
                <div className="flex items-center justify-between mb-5 sm:mb-8">
                  <span className={`w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] sm:rounded-[16px] border flex items-center justify-center ${chipStyle}`}>
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </span>
                  <span className={`font-mono text-[11px] ${subtleText}`}>[{idx}]</span>
                </div>
                <h3 className="text-[18px] sm:text-[20px] md:text-[22px] font-medium tracking-[-0.02em] leading-[1.15]">{title}</h3>
                <p className={`mt-2.5 sm:mt-3 text-[13px] sm:text-[14px] leading-[1.55] ${mutedText}`}>{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 9. Web vs Desktop Edition (Prismatic Foil Frame) */}
        <section id="edisi" className="max-w-[1180px] mx-auto px-4 sm:px-8 lg:px-10 mt-20 sm:mt-32 md:mt-40">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] md:items-end gap-4 md:gap-12 lg:gap-16 mb-7 sm:mb-10">
            <h2
              className="font-medium tracking-[-0.04em] leading-[0.95]"
              style={{ fontSize: 'clamp(1.7rem, 4.5vw, 3.75rem)' }}
            >
              Mula di Web. Kuasa penuh di Desktop
            </h2>
            <p className={`text-[14px] sm:text-[15px] leading-[1.6] ${mutedText}`}>
              Kedua-dua edisi berkongsi data ScrimHub yang sama tanpa caj tambahan.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            {/* Web Edition */}
            <div className={`rounded-[24px] border p-8 flex flex-col ${hairlineBorder} ${isLight ? 'bg-[#fafafa]' : 'bg-[#0e0e10]'}`}>
              <p className={`text-[13px] font-medium ${mutedText}`}>Web Studio</p>
              <p className="mt-2 text-[36px] font-medium tracking-[-0.03em]">
                Percuma <span className={`text-[15px] font-normal ${mutedText}`}>di browser</span>
              </p>
              <button
                type="button"
                onClick={onOpenStudio}
                className={`mt-6 h-11 rounded-[14px] text-[14px] font-medium cursor-pointer transition ${
                  isLight ? 'um-lnd-sec-light text-[#09090b]' : 'um-lnd-sec-dark text-[#fafafa]'
                }`}
              >
                Buka Overlay Studio
              </button>
              <ul className="mt-7 space-y-3 text-[14px]">
                {[
                  'Editor overlay penuh (/overlay-studio)',
                  'Sheets Match 1–5 & drag-drop logo',
                  'Poster Editor & eksport PNG',
                  'OBS Browser Source cloud sync',
                ].map((f) => (
                  <li key={f} className={`flex items-center gap-2.5 ${mutedText}`}>
                    <span className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${hairlineBorder}`}>
                      <Check className="w-3 h-3" />
                    </span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Desktop Edition (Iridescent foil frame) */}
            <div className="um-lnd-foil p-[6px] rounded-[28px]">
              <div className={`rounded-[22px] p-8 h-full flex flex-col ${isLight ? 'bg-white' : 'bg-[#0d0d0f]'}`}>
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-medium">Desktop Station</p>
                  <span className={`font-mono text-[10px] uppercase tracking-[0.1em] px-2.5 py-0.5 rounded-full border ${chipStyle}`}>
                    v1.1.23
                  </span>
                </div>
                <p className="mt-2 text-[36px] font-medium tracking-[-0.03em]">
                  Windows <span className={`text-[15px] font-normal ${mutedText}`}>.exe tempatan</span>
                </p>
                <a
                  href={BETA_MAILTO}
                  className={`mt-6 h-11 rounded-[14px] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition ${
                    isLight ? 'um-lnd-cta um-lnd-cta-light' : 'um-lnd-cta um-lnd-cta-dark'
                  }`}
                >
                  <Mail className="w-4 h-4" />
                  <span>Request For Beta Testing</span>
                </a>
                <p className={`mt-2.5 text-center text-[12px] ${mutedText}`}>
                  Send request to email{' '}
                  <a
                    href={BETA_MAILTO}
                    className={`underline underline-offset-2 font-medium ${isLight ? 'text-[#09090b]' : 'text-[#fafafa]'}`}
                  >
                    {BETA_EMAIL}
                  </a>
                </p>
                <ul className="mt-7 space-y-3 text-[14px]">
                  {[
                    'Semua ciri Web Studio',
                    'AI ONNX v3 tempatan (99.76% val)',
                    'RapidOCR sidecar (:4178) untuk IGN CJK',
                    'ADB auto-scroll 3×3 pintar',
                    'WebSocket tempatan :3030 ultra-laju',
                    'Fast Web-OTA & log forensik ZIP',
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <span className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${chipStyle}`}>
                        <Check className="w-3 h-3" />
                      </span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 10. FAQ Accordion (left-aligned max-w 720px) */}
        <section id="faq" className="max-w-[1180px] mx-auto px-4 sm:px-8 lg:px-10 mt-20 sm:mt-32 md:mt-40">
          <h2
            className="font-medium tracking-[-0.04em] leading-[0.95] mb-7 sm:mb-10"
            style={{ fontSize: 'clamp(1.7rem, 4.4vw, 3.5rem)' }}
          >
            Soalan lazim
          </h2>
          <div className={`max-w-[720px] border-t ${hairlineBorder}`}>
            {FAQS.map((item) => (
              <details key={item.q} className={`group border-b ${hairlineBorder}`}>
                <summary className="list-none flex items-center justify-between gap-4 py-5 cursor-pointer text-[17px] font-medium tracking-[-0.01em] select-none">
                  <span>{item.q}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform duration-200 group-open:rotate-180 ${subtleText}`} />
                </summary>
                <p className={`pb-5 text-[14px] leading-[1.65] ${mutedText}`}>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 11. Final Conversion CTA */}
        <section className="max-w-[900px] mx-auto px-4 sm:px-8 mt-20 sm:mt-32 md:mt-40 mb-16 sm:mb-24 text-center">
          <div
            className={`w-16 h-16 mx-auto mb-8 rounded-full flex items-center justify-center border ${
              isLight ? 'border-black/10 bg-gradient-to-br from-white via-[#f4f4f5] to-[#e4e4e7]' : 'border-white/15 bg-gradient-to-br from-[#27272a] via-[#18181b] to-[#09090b]'
            }`}
            aria-hidden="true"
          >
            <Sparkles className={`w-7 h-7 ${isLight ? 'text-[#5b7300]' : 'text-[#d7ff00]'}`} />
          </div>
          <h2
            className="font-medium tracking-[-0.04em] leading-[0.95]"
            style={{ fontSize: 'clamp(2.2rem, 5vw, 3.75rem)' }}
          >
            Bawa kualiti siaran scrim anda ke tahap baharu
          </h2>
          <p className={`mt-5 max-w-[520px] mx-auto text-[16px] leading-[1.55] ${mutedText}`}>
            Lancarkan Overlay Studio terus dari browser atau pasang versi Desktop untuk enjin AI penuh.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenStudio}
              className={`h-12 px-7 rounded-[16px] text-[14px] font-semibold cursor-pointer inline-flex items-center gap-2 transition active:scale-[0.98] ${
                isLight ? 'um-lnd-cta um-lnd-cta-light' : 'um-lnd-cta um-lnd-cta-dark'
              }`}
            >
              <span>Buka Overlay Studio</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* 12. Lifted Footer + Watermark */}
      <footer className={`border-t pt-16 overflow-hidden ${hairlineBorder} ${footerBg}`}>
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8 lg:px-10 grid grid-cols-2 sm:grid-cols-4 gap-10 pb-14">
          <div className="col-span-2 sm:col-span-1 space-y-4">
            <p className="text-[14px] font-semibold tracking-[-0.01em]">
              SCRIMHUB · Overlay Station
            </p>
            <p className={`text-[13px] leading-[1.55] ${mutedText}`}>
              Studio siaran langsung &amp; AI OCR untuk komuniti esports PUBG Mobile Malaysia.
            </p>
            <div className={`inline-flex items-center p-1 rounded-full border ${hairlineBorder}`}>
              <button
                type="button"
                onClick={() => setTheme('light')}
                aria-label="Mod Cerah"
                className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition ${
                  isLight ? 'bg-black/10 text-[#09090b]' : 'text-[#71717a] hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                aria-label="Mod Gelap"
                className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition ${
                  !isLight ? 'bg-white/15 text-white' : 'text-[#71717a] hover:text-black'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-[13px]">
            <p className={`font-mono text-[11px] uppercase tracking-[0.14em] mb-3 ${subtleText}`}>Produk</p>
            <button type="button" onClick={onOpenStudio} className={`block cursor-pointer ${mutedText} hover:opacity-100`}>Buka Studio</button>
            <a href="#workflow" className={`block ${mutedText}`}>Workflow</a>
            <a href="#ciri" className={`block ${mutedText}`}>Ciri AI v3</a>
            <a href="#edisi" className={`block ${mutedText}`}>Edisi Desktop</a>
          </div>

          <div className="space-y-2.5 text-[13px]">
            <p className={`font-mono text-[11px] uppercase tracking-[0.14em] mb-3 ${subtleText}`}>Modul</p>
            <a href="/overlay-studio" className={`block ${mutedText}`}>Overlay Studio</a>
            <a href="/overlay-standings" className={`block ${mutedText}`}>Live Standings</a>
            <a href="/overlay-caster" className={`block ${mutedText}`}>Caster Monitor</a>
            <a href="/overlay" className={`block ${mutedText}`}>OBS Browser Source</a>
          </div>

          <div className="space-y-2.5 text-[13px]">
            <p className={`font-mono text-[11px] uppercase tracking-[0.14em] mb-3 ${subtleText}`}>ScrimHub</p>
            <a href="/" className={`block ${mutedText}`}>Utama</a>
            <a href="/teams" className={`block ${mutedText}`}>Team Matrix</a>
            <a href="/history" className={`block ${mutedText}`}>Rekod Scrim</a>
            <a href="#faq" className={`block ${mutedText}`}>FAQ</a>
          </div>
        </div>

        <div className="max-w-[1280px] mx-auto px-4 select-none pointer-events-none" aria-hidden="true">
          <p
            className={`font-mono font-bold uppercase text-center leading-[0.82] tracking-[0.06em] -mb-3 sm:-mb-5 whitespace-nowrap ${
              isLight ? 'text-black/[0.06]' : 'text-white/[0.05]'
            }`}
            style={{ fontSize: 'clamp(3rem, 11.5vw, 9.5rem)' }}
          >
            STATION
          </p>
        </div>
      </footer>
    </div>
  );
}
