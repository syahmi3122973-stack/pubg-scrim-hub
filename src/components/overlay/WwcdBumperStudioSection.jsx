import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Image as ImageIcon,
  Layers,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Trophy,
  Type,
  Upload,
} from 'lucide-react';
import UmSlider from './UmSlider';
import {
  DEFAULT_WWCD_BUMPER,
  WWCD_BUMPER_HEIGHT,
  WWCD_BUMPER_WIDTH,
  WWCD_DESIGNER_PALETTES,
  createWwcdBumperRenderer,
  getWwcdBumperFinalStartMs,
  getWwcdBumperTotalDurationMs,
  makeFallbackCrestCanvas,
  mergeWwcdBumper,
} from './wwcdBumperEngine';
import { mergeOverlayWidgets } from '../../broadcast/components/overlayWidgetsConfig';

const FALLBACK_SAMPLE_TEAMS = [
  { id: 'sample-arti', slot: '05', tag: 'ARTI', name: 'ARTI COFFEE', kills: 19, match: 'MATCH 3', logoUrl: '' },
  { id: 'sample-jjr', slot: '21', tag: 'JJR', name: 'JUJUTSU REJECT', kills: 16, match: 'MATCH 3', logoUrl: '' },
  { id: 'sample-mdesa', slot: '07', tag: 'MDESA', name: 'MDESA', kills: 12, match: 'MATCH 3', logoUrl: '' },
  { id: 'sample-fox', slot: '08', tag: 'FOX', name: 'FOXURA XAVIER', kills: 11, match: 'MATCH 3', logoUrl: '' },
  { id: 'sample-6bsr', slot: '02', tag: '6BSR', name: '6BS REDZONE', kills: 8, match: 'MATCH 3', logoUrl: '' },
  { id: 'sample-star', slot: '12', tag: 'STAR', name: 'STAR MANUK', kills: 9, match: 'MATCH 3', logoUrl: '' },
];

const FALLBACK_COLORS = [
  ['#F59E0B', '#DC2626'],
  ['#A855F7', '#EC4899'],
  ['#38BDF8', '#2563EB'],
  ['#F97316', '#EF4444'],
  ['#22D3EE', '#0284C7'],
  ['#84CC16', '#16A34A'],
];

const PHASE_CHECKPOINTS = [
  { label: '1. Intro 3D', ms: 60 },
  { label: '2. Rings', ms: 550 },
  { label: '3. #1 Swap', ms: 950 },
  { label: '4. Marquee', ms: 2350 },
  { label: '5. Bendera', ms: 3950 },
  { label: '6. Logo & Nama', ms: 5100 },
];

const PHASE_CHECKPOINTS_T2 = [
  { label: '1. Ayam WWCD', ms: 80 },
  { label: '2. Zoom Slam', ms: 580 },
  { label: '3. WINNER ×3', ms: 1350 },
  { label: '4. Gold Flicker', ms: 2250 },
  { label: '5. Team & Bar', ms: 3650 },
];

const T2_PALETTES = [
  {
    name: 'Champagne',
    dot: '#E4BE84',
    patch: {
      t2BgColor: '#120A04',
      t2GoldColor: '#E4BE84',
      t2SheenColor: '#D09D6C',
      t2ChickenColor: '#9D784B',
      t2CreamColor: '#F1EAE2',
      t2InkColor: '#1A1008',
    },
  },
  {
    name: 'Crimson',
    dot: '#EF4444',
    patch: {
      t2BgColor: '#110406',
      t2GoldColor: '#F43F5E',
      t2SheenColor: '#B91C1C',
      t2ChickenColor: '#9F1239',
      t2CreamColor: '#FFF1F2',
      t2InkColor: '#160408',
    },
  },
  {
    name: 'Volt',
    dot: '#D7FF00',
    patch: {
      t2BgColor: '#060A04',
      t2GoldColor: '#D7FF00',
      t2SheenColor: '#84CC16',
      t2ChickenColor: '#65A30D',
      t2CreamColor: '#F7FEE7',
      t2InkColor: '#0B1204',
    },
  },
  {
    name: 'Cyber Cyan',
    dot: '#22D3EE',
    patch: {
      t2BgColor: '#030911',
      t2GoldColor: '#22D3EE',
      t2SheenColor: '#0284C7',
      t2ChickenColor: '#0369A1',
      t2CreamColor: '#ECFEFF',
      t2InkColor: '#04121D',
    },
  },
];

const T2_COLOR_ITEMS = [
  { key: 't2BgColor', label: 'Latar Espresso' },
  { key: 't2GoldColor', label: 'Emas Utama' },
  { key: 't2SheenColor', label: 'Kilauan Satin' },
  { key: 't2ChickenColor', label: 'Ayam Panggang' },
  { key: 't2CreamColor', label: 'Teks Krim' },
  { key: 't2InkColor', label: 'Ink Gelap' },
];

const COLOR_GROUPS = [
  {
    title: 'Intro 3D & Gelung Teks',
    items: [
      { key: 'introBg', label: 'Latar Gelap' },
      { key: 'crestColor', label: 'Emblem 3D' },
      { key: 'ringInnerColor', label: 'Gelung Dalam' },
      { key: 'ringMidColor', label: 'Gelung Tengah' },
      { key: 'ringOuterColor', label: 'Gelung Luar' },
      { key: 'centerSwapColor', label: 'Simbol #1' },
    ],
  },
  {
    title: 'Marquee Wall (Brutalist)',
    items: [
      { key: 'marqueeBg1', label: 'Latar Tengah' },
      { key: 'marqueeBg2', label: 'Latar Tepi' },
      { key: 'marqueeTextColor', label: 'Teks & Ikon' },
      { key: 'microHudColor', label: 'Teks Sudut' },
    ],
  },
  {
    title: 'Bendera 3D, Watermark & Nameplate',
    items: [
      { key: 'flagStripeColor', label: 'Jalur Bendera' },
      { key: 'flagDarkColor', label: 'Asas Bendera' },
      { key: 'watermarkTint', label: 'Ink Watermark' },
      { key: 'topChevronsColor', label: 'Chevron Atas' },
      { key: 'hazardBandColor', label: 'Jalur Bawah' },
      { key: 'eyebrowColor', label: 'Teks Eyebrow' },
      { key: 'heroNameColor1', label: 'Nama (Mula)' },
      { key: 'heroNameColor2', label: 'Nama (Akhir)' },
    ],
  },
];

const FX_TOGGLES = [
  { key: 'fxIntro3D', label: 'Intro 3D Crest' },
  { key: 'fxRings', label: 'Gelung Teks' },
  { key: 'fxBurstIcons', label: 'Ikon Pemisah' },
  { key: 'fxCornerHud', label: 'Micro-HUD Sudut' },
  { key: 'fxTopChevrons', label: 'Chevron Kanan' },
  { key: 'fxHazardBand', label: 'Jalur Chevron Bawah' },
];

const SEPARATOR_ICONS = [
  { id: 'burst', label: 'Bintang' },
  { id: 'crown', label: 'Mahkota' },
  { id: 'diamond', label: 'Berlian' },
  { id: 'slash', label: 'Slash ///' },
];

function ColorSwatchField({ label, value, onChange }) {
  const safe = /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : '#0B0D12';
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
      // Retry without crossOrigin if remote host omits CORS headers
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
 * Pro Designer Animation Studio editor for the WWCD Bumper.
 * Live-synced across Stage, Local OBS (/overlay), and Remote OBS (?obs=1).
 */
export default function WwcdBumperStudioSection({
  config,
  onChangeOverlayWidgets,
  onTriggerWwcdBumper = null,
  onStopWwcdBumper = null,
  wwcdBumperEvent = null,
  onOpenPlayerCutout = null,
}) {
  const widgets = useMemo(() => mergeOverlayWidgets(config?.overlayWidgets), [config?.overlayWidgets]);
  const cfg = useMemo(() => mergeWwcdBumper(widgets.wwcdBumper), [widgets.wwcdBumper]);
  const isT2 = cfg.templateId === 'gold-kinetic';
  const totalDurationMs = useMemo(() => getWwcdBumperTotalDurationMs(cfg), [cfg]);
  const activeCheckpoints = isT2 ? PHASE_CHECKPOINTS_T2 : PHASE_CHECKPOINTS;

  const [inspectorTab, setInspectorTab] = useState('logo');
  const [isPlaying, setIsPlaying] = useState(true);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [holdFinal, setHoldFinal] = useState(false);
  const [scrubMs, setScrubMs] = useState(0);
  const [dropActive, setDropActive] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [importDraft, setImportDraft] = useState('');
  const [importNotice, setImportNotice] = useState('');

  // Local preview logo overrides per team ID (Drag & Drop / Upload / Ctrl+V without mutating Sheets)
  const [customLogos, setCustomLogos] = useState({});
  // Cache of loaded real HTMLImageElements keyed by URL
  const [loadedUrlImages, setLoadedUrlImages] = useState({});

  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const currentMsRef = useRef(0);
  const cfgRef = useRef(cfg);
  const activeTeamRef = useRef(null);
  const playStateRef = useRef({ isPlaying: true, loop: false, holdFinal: false });

  // Extract real teams directly from ScrimHub Standings Sheets
  const sheetsTeams = useMemo(() => {
    const standings = config?.standings;
    const rawRows = Array.isArray(standings?.rows) ? standings.rows : [];
    const activeMatchIdx = Math.max(0, Number(standings?.activeMatchIdx) || 0);
    const activeMatch = standings?.matches?.[activeMatchIdx];
    const activeScores = activeMatch?.scores || {};
    const matchName =
      String(activeMatch?.label || activeMatch?.name || `MATCH ${activeMatchIdx + 1}`).toUpperCase();

    const visibleRows = rawRows.filter((r) => !r?.hidden && (r?.teamName || r?.teamTag || r?.logoUrl));
    const sourceRows = visibleRows.length > 0 ? visibleRows : [];

    if (sourceRows.length === 0) return FALLBACK_SAMPLE_TEAMS;

    return sourceRows
      .slice()
      .sort((a, b) => (Number(a?.slot) || 0) - (Number(b?.slot) || 0))
      .map((r, idx) => {
        const score = activeScores[r.id] || r;
        const slotStr = String(Number(r.slot) || idx + 1).padStart(2, '0');
        const name = String(r.teamName || r.teamTag || `TEAM ${slotStr}`).trim();
        const tag = String(r.teamTag || name.split(/\s+/)[0] || `T${slotStr}`)
          .trim()
          .toUpperCase()
          .slice(0, 6);
        return {
          id: String(r.id || `slot-${slotStr}`),
          slot: slotStr,
          tag,
          name,
          kills: Math.max(0, Number(score?.kills ?? r?.kills) || 0),
          match: matchName,
          logoUrl: String(r.logoUrl || '').trim(),
        };
      });
  }, [config?.standings]);

  const [selectedTeamId, setSelectedTeamId] = useState(() => sheetsTeams[0]?.id || 'sample-arti');

  const activeTeamMeta = useMemo(() => {
    return sheetsTeams.find((t) => t.id === selectedTeamId) || sheetsTeams[0] || FALLBACK_SAMPLE_TEAMS[0];
  }, [sheetsTeams, selectedTeamId]);

  const activeTeamPlayerPhotos = useMemo(() => {
    const rawRows = Array.isArray(config?.standings?.rows) ? config.standings.rows : [];
    const matched =
      rawRows.find((r) => activeTeamMeta?.id && String(r?.id) === String(activeTeamMeta.id)) ||
      rawRows.find((r) => Number(r?.slot) === Number(activeTeamMeta?.slot)) ||
      null;
    const raw = Array.isArray(matched?.playerPhotos) ? matched.playerPhotos : [];
    return raw.filter((p) => p && p.url).slice(0, 4);
  }, [config?.standings?.rows, activeTeamMeta]);

  // Fallback generated crest cache per team ID
  const fallbackCrests = useMemo(() => {
    const map = {};
    sheetsTeams.forEach((team, idx) => {
      const [c1, c2] = FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
      map[team.id] = makeFallbackCrestCanvas(team.tag, c1, c2);
    });
    return map;
  }, [sheetsTeams]);

  // Load real Sheets team logoUrl when active team changes
  useEffect(() => {
    const url = activeTeamMeta?.logoUrl;
    if (!url || loadedUrlImages[url]) return undefined;
    let cancelled = false;
    loadImageSmart(url)
      .then((img) => {
        if (!cancelled) {
          setLoadedUrlImages((prev) => (prev[url] ? prev : { ...prev, [url]: img }));
        }
      })
      .catch(() => {
        // Fallback crest remains active
      });
    return () => {
      cancelled = true;
    };
  }, [activeTeamMeta?.logoUrl, loadedUrlImages]);

  // Resolve active renderable team object with priority: local studio override > real Sheets PNG > fallback crest
  const resolvedTeam = useMemo(() => {
    const custom = customLogos[activeTeamMeta.id];
    const sheetsImg = activeTeamMeta.logoUrl ? loadedUrlImages[activeTeamMeta.logoUrl] : null;
    const fallbackCanvas = fallbackCrests[activeTeamMeta.id] || null;
    const logoSource = custom?.img || sheetsImg || fallbackCanvas;
    const thumbUrl = custom?.dataUrl || activeTeamMeta.logoUrl || (fallbackCanvas ? fallbackCanvas.toDataURL() : '');
    const logoOrigin = custom
      ? `Logo Ujian (${custom.label})`
      : sheetsImg
        ? 'Logo Sebenar Sheets'
        : 'Logo Placeholder (Tiada PNG di Sheets)';
    return {
      ...activeTeamMeta,
      logoSource,
      thumbUrl,
      logoOrigin,
      hasCustomOverride: Boolean(custom),
      hasRealLogo: Boolean(custom || sheetsImg),
    };
  }, [activeTeamMeta, customLogos, loadedUrlImages, fallbackCrests]);

  const drawNow = useCallback((ms) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!rendererRef.current && typeof document !== 'undefined') {
      rendererRef.current = createWwcdBumperRenderer();
    }
    const renderer = rendererRef.current;
    if (!renderer) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ps = playStateRef.current;
    renderer.renderFrame(ctx, ms, cfgRef.current, activeTeamRef.current, {
      fadeOutAtEnd: !ps.loop && !ps.holdFinal,
    });
  }, []);

  // Keep refs fresh for 60fps rAF loop & re-render current frame on config/team changes
  useEffect(() => {
    cfgRef.current = cfg;
    activeTeamRef.current = resolvedTeam;
    playStateRef.current = { isPlaying, loop: loopEnabled, holdFinal };
    drawNow(currentMsRef.current);
  }, [cfg, resolvedTeam, isPlaying, loopEnabled, holdFinal, drawNow]);

  // Smooth 60fps animation loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let uiSyncAcc = 0;

    const tick = (now) => {
      const dt = Math.min(50, Math.max(0, now - lastTs));
      lastTs = now;
      const ps = playStateRef.current;

      if (ps.isPlaying) {
        const dynTotalMs = getWwcdBumperTotalDurationMs(cfgRef.current);
        const finalStartMs = getWwcdBumperFinalStartMs(cfgRef.current);
        let nextMs = currentMsRef.current + dt * (cfgRef.current.speed || 1);
        if (ps.holdFinal && nextMs >= finalStartMs + 1740) {
          const holdBase = finalStartMs + 840;
          nextMs = holdBase + ((nextMs - holdBase) % 900);
        } else if (nextMs >= dynTotalMs) {
          if (ps.loop) {
            nextMs = 0;
          } else {
            nextMs = dynTotalMs;
            playStateRef.current.isPlaying = false;
            setIsPlaying(false);
          }
        }
        currentMsRef.current = nextMs;
        drawNow(nextMs);

        uiSyncAcc += dt;
        if (uiSyncAcc >= 48 || !playStateRef.current.isPlaying) {
          uiSyncAcc = 0;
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
      const nextBumper = mergeWwcdBumper({ ...cfgRef.current, ...patch });
      onChangeOverlayWidgets({
        ...widgets,
        wwcdBumper: nextBumper,
      });
    },
    [onChangeOverlayWidgets, widgets]
  );

  const resetToDefault = useCallback(() => {
    if (!onChangeOverlayWidgets) return;
    onChangeOverlayWidgets({
      ...widgets,
      wwcdBumper: { ...DEFAULT_WWCD_BUMPER },
    });
  }, [onChangeOverlayWidgets, widgets]);

  const playFromStart = useCallback(() => {
    currentMsRef.current = 0;
    setScrubMs(0);
    setIsPlaying(true);
    drawNow(0);
  }, [drawNow]);

  const jumpToMs = useCallback(
    (ms, autoPlay = true) => {
      const dynTotalMs = getWwcdBumperTotalDurationMs(cfgRef.current);
      const clamped = Math.max(0, Math.min(dynTotalMs, ms));
      currentMsRef.current = clamped;
      setScrubMs(Math.round(clamped));
      setIsPlaying(autoPlay);
      drawNow(clamped);
    },
    [drawNow]
  );

  const applyLocalLogoFile = useCallback(
    (teamId, fileOrBlob, label = 'PNG') => {
      if (!fileOrBlob) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const img = new Image();
        img.onload = () => {
          setCustomLogos((prev) => ({
            ...prev,
            [teamId]: { img, dataUrl, label },
          }));
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(fileOrBlob);
    },
    []
  );

  // Global Ctrl+V clipboard paste support while WWCD Bumper Studio is mounted
  useEffect(() => {
    const onPaste = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (!imgItem) return;
      const blob = imgItem.getAsFile();
      if (blob) {
        applyLocalLogoFile(activeTeamMeta.id, blob, 'Clipboard PNG');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeTeamMeta.id, applyLocalLogoFile]);

  const handleDropImage = (e, teamId = activeTeamMeta.id, replay = false) => {
    e.preventDefault();
    setDropActive(false);
    const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    setSelectedTeamId(teamId);
    applyLocalLogoFile(teamId, file, file.name);
    if (replay) playFromStart();
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(cfg, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      setCopiedJson(false);
    }
  };

  const handleApplyJson = () => {
    try {
      const parsed = JSON.parse(importDraft);
      if (!parsed || typeof parsed !== 'object') throw new Error('JSON tidak sah');
      patchCfg(parsed);
      setImportNotice('Preset JSON berjaya digunakan.');
      setTimeout(() => setImportNotice(''), 2200);
    } catch {
      setImportNotice('Format JSON tidak sah — semak semula kurungan.');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_440px] gap-4 items-start">
      {/* LEFT COLUMN: 16:9 Live Preview Canvas + Timeline + Sheets Team Trigger Grid */}
      <div className="space-y-3 min-w-0">
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(e) => handleDropImage(e, activeTeamMeta.id, false)}
          className={`bg-[#1c1c1f] rounded-[24px] border p-3.5 space-y-3 transition ${
            dropActive ? 'border-[#D7FF00] ring-2 ring-[#D7FF00]/30' : 'border-white/[0.055]'
          }`}
        >
          {/* Stage Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <div
                role="group"
                aria-label="Pilih Template WWCD Bumper"
                className="inline-flex items-center p-0.5 rounded-xl bg-[#101012] border border-white/[0.08]"
              >
                {[
                  { id: 'classic', label: 'Template 1 · Bendera' },
                  { id: 'gold-kinetic', label: 'Template 2 · Gold Kinetic' },
                ].map((tpl) => {
                  const active = cfg.templateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        patchCfg({ templateId: tpl.id });
                        currentMsRef.current = 0;
                        setScrubMs(0);
                        setIsPlaying(true);
                      }}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                        active
                          ? 'bg-[#D7FF00] text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <Trophy className="w-3 h-3" />
                <span>Live OBS Ready</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={playFromStart}
                className="min-h-[34px] px-3 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Play Dari Awal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (currentMsRef.current >= totalDurationMs) {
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
              {onTriggerWwcdBumper && (
                <button
                  type="button"
                  onClick={() =>
                    onTriggerWwcdBumper({
                      teamId: activeTeamMeta.id,
                      slot: activeTeamMeta.slot,
                      tag: activeTeamMeta.tag,
                      name: activeTeamMeta.name,
                      kills: activeTeamMeta.kills,
                      match: activeTeamMeta.match,
                      logoUrl:
                        customLogos[activeTeamMeta.id]?.dataUrl || activeTeamMeta.logoUrl || '',
                    })
                  }
                  className="min-h-[34px] px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                  title="Hantar animasi WWCD ke semua skrin Stage & OBS live sekarang"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Uji Ke OBS</span>
                </button>
              )}
              {wwcdBumperEvent && onStopWwcdBumper && (
                <button
                  type="button"
                  onClick={onStopWwcdBumper}
                  className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1 cursor-pointer transition"
                  title="Hentikan animasi WWCD yang sedang berjalan di OBS"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Henti OBS</span>
                </button>
              )}
              <button
                type="button"
                onClick={resetToDefault}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#141418] hover:bg-rose-500/15 border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer transition"
                title="Set semula semua gaya WWCD Bumper kepada lalai"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Master 16:9 Canvas */}
          <div className="relative rounded-xl overflow-hidden border border-white/[0.08] bg-black aspect-video">
            <canvas
              ref={canvasRef}
              width={WWCD_BUMPER_WIDTH}
              height={WWCD_BUMPER_HEIGHT}
              className="w-full h-full block"
            />
            {dropActive && (
              <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none">
                <Upload className="w-8 h-8 text-[#D7FF00]" />
                <span className="text-sm font-bold text-white">
                  Lepaskan PNG Logo untuk {activeTeamMeta.name}
                </span>
              </div>
            )}
          </div>

          {/* Timeline Scrubber + Phase Jumps */}
          <div className="rounded-xl bg-[#121217] border border-white/[0.07] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-zinc-300">
                Timeline Bumper:{' '}
                <span className="font-mono text-[#D7FF00] tabular-nums">
                  {(scrubMs / 1000).toFixed(2)}s / {(totalDurationMs / 1000).toFixed(2)}s
                </span>
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={holdFinal}
                    onChange={(e) => setHoldFinal(e.target.checked)}
                    className="accent-[#D7FF00]"
                  />
                  <span>Tahan Akhir (Kain Berkibar)</span>
                </label>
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
            </div>

            <UmSlider
              label="Timeline WWCD Bumper"
              valueText={`${(scrubMs / 1000).toFixed(2)}s`}
              min={0}
              max={totalDurationMs}
              step={20}
              value={Math.min(totalDurationMs, scrubMs)}
              onChange={(e) => jumpToMs(Number(e.target.value), false)}
            />

            <UmSlider
              label="Tempoh Logo & Nama Berkibar (Fasa Akhir)"
              valueText={`${cfg.finalHoldSec.toFixed(1)}s`}
              min={1.0}
              max={20.0}
              step={0.5}
              value={cfg.finalHoldSec}
              onChange={(e) => patchCfg({ finalHoldSec: Number(e.target.value) })}
            />

            <div className="flex flex-wrap gap-1.5">
              {activeCheckpoints.map((cp) => (
                <button
                  key={cp.label}
                  type="button"
                  onClick={() => jumpToMs(cp.ms, true)}
                  className="px-2.5 py-1 rounded-lg bg-[#1A1A22] hover:bg-white/[0.10] border border-white/[0.06] text-[10px] font-semibold text-zinc-300 hover:text-white cursor-pointer transition"
                >
                  {cp.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Real Sheets Team Trigger Panel */}
        <section className="bg-[#1c1c1f] rounded-[24px] border border-white/[0.055] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                Uji Team Dari Sheets ({sheetsTeams.length})
              </h2>
              <p className="text-[11px] text-zinc-500">
                Klik mana-mana team untuk pratonton WWCD dengan logo sebenar &amp; nama team. Drag PNG atau Ctrl+V untuk uji logo lain.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[260px] overflow-y-auto pr-1">
            {sheetsTeams.map((team) => {
              const isSelected = activeTeamMeta.id === team.id;
              const custom = customLogos[team.id];
              const thumb = custom?.dataUrl || team.logoUrl || '';
              return (
                <div
                  key={team.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDropImage(e, team.id, true)}
                  className={`flex items-center gap-2 p-2 rounded-xl border transition ${
                    isSelected
                      ? 'border-[#D7FF00] bg-[#D7FF00]/[0.08]'
                      : 'border-white/[0.07] bg-[#121217] hover:border-white/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeamId(team.id);
                      if (cfg.teamNameOverride || cfg.matchMetaOverride) {
                        patchCfg({ teamNameOverride: '', matchMetaOverride: '' });
                      }
                      playFromStart();
                    }}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-black/50 border border-white/[0.07] flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                      {thumb ? (
                        <img src={thumb} alt="" className="w-full h-full object-contain" />
                      ) : (
                        <span className="text-[9px] font-black text-zinc-400">{team.tag.slice(0, 4)}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-white truncate">{team.name}</div>
                      <div className="text-[10px] font-mono text-zinc-400 truncate">
                        #{team.slot} · {team.kills}K {custom ? '· Ujian' : team.logoUrl ? '· PNG' : ''}
                      </div>
                    </div>
                  </button>
                  <label
                    title={`Uji PNG logo lain untuk ${team.name}`}
                    className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.12] border border-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0 transition"
                  >
                    <Upload className="w-3 h-3" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setSelectedTeamId(team.id);
                          applyLocalLogoFile(team.id, f, f.name);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN: 5-Tab Pro Designer Inspector */}
      <aside className="bg-[#1c1c1f] rounded-[24px] border border-white/[0.055] overflow-hidden flex flex-col">
        {/* Inspector Tabs */}
        <div
          role="tablist"
          aria-label="Bahagian Pro Designer WWCD Bumper"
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
          {/* TAB 1: LOGO & WATERMARK */}
          {inspectorTab === 'logo' && (
            <div className="space-y-4">
              {/* Active Logo Card */}
              <div className="rounded-xl bg-[#121217] border border-dashed border-white/[0.14] p-3 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-black/60 border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden p-1">
                    {resolvedTeam.thumbUrl ? (
                      <img src={resolvedTeam.thumbUrl} alt="" className="w-full h-full object-contain" />
                    ) : (
                      <Layers className="w-5 h-5 text-zinc-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{resolvedTeam.name}</div>
                    <div className="text-[11px] text-zinc-400 truncate">{resolvedTeam.logoOrigin}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex-1 min-h-[34px] px-3 rounded-lg bg-[#D7FF00] hover:bg-[#c5e800] text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Muat Naik PNG Uji</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) applyLocalLogoFile(activeTeamMeta.id, f, f.name);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {resolvedTeam.hasCustomOverride && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomLogos((prev) => {
                          const next = { ...prev };
                          delete next[activeTeamMeta.id];
                          return next;
                        })
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 cursor-pointer transition"
                    >
                      Guna Sheets
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                  <ClipboardPaste className="w-3 h-3 shrink-0" />
                  <span>Tip: Drag PNG atas kanvas atau tekan Ctrl+V dari Discord untuk uji segera.</span>
                </div>
              </div>

              {/* Foreground Logo Controls */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Logo Depan (Fasa Akhir)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.showLogo !== false}
                    onClick={() => patchCfg({ showLogo: cfg.showLogo === false })}
                    className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                      cfg.showLogo !== false
                        ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                        : 'bg-white/[0.06] text-zinc-500'
                    }`}
                  >
                    {cfg.showLogo !== false ? 'ON' : 'OFF'}
                  </button>
                </div>
                <UmSlider
                  label="Posisi Kotak Nama (X)"
                  valueText={`${cfg.teamBarOffsetX || 0}px`}
                  min={-420}
                  max={420}
                  step={4}
                  value={cfg.teamBarOffsetX || 0}
                  onChange={(e) => patchCfg({ teamBarOffsetX: Number(e.target.value) })}
                />
                <UmSlider
                  label="Posisi Kotak Nama (Y)"
                  valueText={`${cfg.teamBarOffsetY || 0}px`}
                  min={-420}
                  max={160}
                  step={4}
                  value={cfg.teamBarOffsetY || 0}
                  onChange={(e) => patchCfg({ teamBarOffsetY: Number(e.target.value) })}
                />
                <UmSlider
                  label="Saiz Logo Depan"
                  valueText={`${cfg.logoSize}px`}
                  min={140}
                  max={420}
                  step={4}
                  value={cfg.logoSize}
                  onChange={(e) => patchCfg({ logoSize: Number(e.target.value) })}
                />
                <UmSlider
                  label="Posisi Menegak (Y)"
                  valueText={`${cfg.logoY}%`}
                  min={24}
                  max={62}
                  step={1}
                  value={cfg.logoY}
                  onChange={(e) => patchCfg({ logoY: Number(e.target.value) })}
                />
                <UmSlider
                  label="Bayang Drop Shadow"
                  valueText={`${cfg.logoShadow}px`}
                  min={0}
                  max={80}
                  step={2}
                  value={cfg.logoShadow}
                  onChange={(e) => patchCfg({ logoShadow: Number(e.target.value) })}
                />

                <div className="rounded-xl bg-[#121217] border border-white/[0.07] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-200">
                      Cahaya Rim Belakang Logo
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Warna Cahaya Rim Logo"
                        value={cfg.logoGlowColor}
                        onChange={(e) => patchCfg({ logoGlowColor: e.target.value })}
                        className="w-6 h-5 rounded bg-transparent border border-white/15 cursor-pointer p-0.5"
                      />
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cfg.logoGlow}
                        onClick={() => patchCfg({ logoGlow: !cfg.logoGlow })}
                        className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                          cfg.logoGlow
                            ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                            : 'bg-white/[0.06] text-zinc-500'
                        }`}
                      >
                        {cfg.logoGlow ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                  {cfg.logoGlow && (
                    <UmSlider
                      label="Keamatan Cahaya Rim"
                      valueText={`${cfg.logoGlowAmt}%`}
                      min={0}
                      max={100}
                      step={2}
                      value={cfg.logoGlowAmt}
                      onChange={(e) => patchCfg({ logoGlowAmt: Number(e.target.value) })}
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#121217] border border-white/[0.07] px-3 py-2">
                  <span className="text-[11px] font-medium text-zinc-200">
                    Guna Logo Team di Intro 3D (0.0s)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.introUseTeamLogo}
                    onClick={() => patchCfg({ introUseTeamLogo: !cfg.introUseTeamLogo })}
                    className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                      cfg.introUseTeamLogo
                        ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                        : 'bg-white/[0.06] text-zinc-500'
                    }`}
                  >
                    {cfg.introUseTeamLogo ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Template 2: Linked Overall Player Photos + Optional Squad Photo Cutout PNG */}
              {isT2 && (
                <div className="rounded-xl bg-[#1a150e] border border-[#E4BE84]/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#E4BE84]">
                      Template 2 · Foto Skuad (Pilihan)
                    </span>
                    <span className="text-[9px] font-mono text-emerald-400">
                      Link Overall · {activeTeamPlayerPhotos.length}/4
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-snug">
                    Bersambung terus dengan gambar player di <strong className="text-zinc-200">Overall Ranking</strong> ({activeTeamMeta?.teamName || 'Team'}). Bila team ini menang WWCD, foto player dipaparkan automatik.
                  </p>
                  {activeTeamPlayerPhotos.length > 0 && (
                    <div className="flex items-center gap-1.5 py-1">
                      {activeTeamPlayerPhotos.map((p, idx) => (
                        <img
                          key={p.id || p.slotIdx || idx}
                          src={p.url}
                          alt=""
                          className="w-10 h-10 rounded-lg object-contain bg-black/50 border border-[#E4BE84]/30"
                        />
                      ))}
                    </div>
                  )}
                  {onOpenPlayerCutout && (
                    <button
                      type="button"
                      onClick={() => onOpenPlayerCutout(activeTeamMeta?.id || null)}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#E4BE84] hover:bg-[#ecd0a0] text-[#1A1008] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>
                        {activeTeamPlayerPhotos.length > 0
                          ? `Edit Foto Player (${activeTeamPlayerPhotos.length}/4)`
                          : 'Isi Foto Player (Overall)'}
                      </span>
                    </button>
                  )}
                  <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
                    <label className="flex-1 min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{cfg.t2SquadPhotoDataUrl ? 'Tukar PNG Override' : 'Upload PNG Override'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            patchCfg({ t2SquadPhotoDataUrl: String(reader.result || '') });
                          };
                          reader.readAsDataURL(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {cfg.t2SquadPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() => patchCfg({ t2SquadPhotoDataUrl: '' })}
                        className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-xs font-semibold text-zinc-200 hover:text-rose-200 cursor-pointer transition"
                      >
                        Buang
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-500 truncate">
                    Sumber: row.playerPhotos · WWCD_Bumper_Template2.ecproj
                  </div>
                </div>
              )}

              {/* Cloth Watermark Controls */}
              <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Logo Watermark Dalam Kain Bendera
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.watermarkEnabled}
                    onClick={() => patchCfg({ watermarkEnabled: !cfg.watermarkEnabled })}
                    className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                      cfg.watermarkEnabled
                        ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                        : 'bg-white/[0.06] text-zinc-500'
                    }`}
                  >
                    {cfg.watermarkEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'mono', label: 'Cetakan Kain Mono' },
                    { id: 'color', label: 'Warna Asal Logo' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => patchCfg({ watermarkMode: mode.id })}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer transition border ${
                        cfg.watermarkMode === mode.id
                          ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00] font-bold'
                          : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <UmSlider
                  label="Saiz Watermark Kain"
                  valueText={`${cfg.watermarkScale}%`}
                  min={45}
                  max={130}
                  step={2}
                  value={cfg.watermarkScale}
                  onChange={(e) => patchCfg({ watermarkScale: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kelegapan Watermark"
                  valueText={`${cfg.watermarkOpacity}%`}
                  min={0}
                  max={90}
                  step={2}
                  value={cfg.watermarkOpacity}
                  onChange={(e) => patchCfg({ watermarkOpacity: Number(e.target.value) })}
                />
                <UmSlider
                  label="Sudut Condong Watermark"
                  valueText={`${cfg.watermarkAngle}°`}
                  min={-25}
                  max={25}
                  step={1}
                  value={cfg.watermarkAngle}
                  onChange={(e) => patchCfg({ watermarkAngle: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* TAB 2: WARNA & PALET */}
          {inspectorTab === 'color' && isT2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#E4BE84]">
                  Palet Pantas Template 2 (Gold Kinetic)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {T2_PALETTES.map((pal) => (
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
              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Warna Granular Template 2
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {T2_COLOR_ITEMS.map((item) => (
                    <ColorSwatchField
                      key={item.key}
                      label={item.label}
                      value={cfg[item.key]}
                      onChange={(hex) => patchCfg({ [item.key]: hex })}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'color' && !isT2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Palet Pantas Designer
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {WWCD_DESIGNER_PALETTES.map((pal) => (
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
                  label="Sudut Gradient Nama Team"
                  valueText={`${cfg.nameGradAngle}°`}
                  min={0}
                  max={180}
                  step={5}
                  value={cfg.nameGradAngle}
                  onChange={(e) => patchCfg({ nameGradAngle: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* TAB 3: TEKS & TIPOGRAFI */}
          {inspectorTab === 'text' && isT2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#E4BE84]">
                  Teks Template 2 (EffectCraft Master)
                </span>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Teks Pendek Intro (0.0–1.25s)
                  </span>
                  <input
                    type="text"
                    value={cfg.t2ShortText}
                    onChange={(e) => patchCfg({ t2ShortText: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Baris 1 (Triple Stack &amp; Backdrop)
                  </span>
                  <input
                    type="text"
                    value={cfg.t2TopPhrase}
                    onChange={(e) => patchCfg({ t2TopPhrase: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Baris 2 (Gold Flicker &amp; Backdrop)
                  </span>
                  <input
                    type="text"
                    value={cfg.t2BottomPhrase}
                    onChange={(e) => patchCfg({ t2BottomPhrase: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
              </div>
              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Paparan Team (Fasa Akhir)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">
                      Override Nama Team
                    </span>
                    <input
                      type="text"
                      placeholder={activeTeamMeta.name}
                      value={cfg.teamNameOverride}
                      onChange={(e) => patchCfg({ teamNameOverride: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase placeholder:text-zinc-600"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">
                      Override Match / Kills
                    </span>
                    <input
                      type="text"
                      placeholder="Auto Sheets"
                      value={cfg.matchMetaOverride}
                      onChange={(e) => patchCfg({ matchMetaOverride: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase placeholder:text-zinc-600"
                    />
                  </label>
                </div>
                <UmSlider
                  label="Saiz Nama Team"
                  valueText={`${cfg.heroNameSize}px`}
                  min={44}
                  max={104}
                  step={2}
                  value={cfg.heroNameSize}
                  onChange={(e) => patchCfg({ heroNameSize: Number(e.target.value) })}
                />
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#121217] border border-white/[0.07] px-3 py-2">
                  <span className="text-[11px] font-medium text-zinc-200">
                    Papar Info Match &amp; Kills (Bawah)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.showMeta}
                    onClick={() => patchCfg({ showMeta: !cfg.showMeta })}
                    className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                      cfg.showMeta
                        ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                        : 'bg-white/[0.06] text-zinc-500'
                    }`}
                  >
                    {cfg.showMeta ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'text' && !isT2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Gelung Teks &amp; Simbol Tengah
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">Gelung 1</span>
                    <input
                      type="text"
                      value={cfg.ringText1}
                      onChange={(e) => patchCfg({ ringText1: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">Gelung 2</span>
                    <input
                      type="text"
                      value={cfg.ringText2}
                      onChange={(e) => patchCfg({ ringText2: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Simbol Tengah (Swap 0.72s)
                  </span>
                  <input
                    type="text"
                    value={cfg.centerSwapText}
                    onChange={(e) => patchCfg({ centerSwapText: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Marquee Wall &amp; Micro-HUD
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">
                      Baris 1 &amp; 3
                    </span>
                    <input
                      type="text"
                      value={cfg.marqueeA}
                      onChange={(e) => patchCfg({ marqueeA: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">
                      Baris 2 &amp; 4 (pisah koma)
                    </span>
                    <input
                      type="text"
                      value={cfg.marqueeB}
                      onChange={(e) => patchCfg({ marqueeB: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Teks Sudut Atas-Kiri
                  </span>
                  <input
                    type="text"
                    value={cfg.microTL}
                    onChange={(e) => patchCfg({ microTL: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Paparan Akhir (Lower-Third)
                </span>
                <label className="block space-y-1">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Eyebrow (Teks Atas)
                  </span>
                  <input
                    type="text"
                    value={cfg.eyebrowText}
                    onChange={(e) => patchCfg({ eyebrowText: e.target.value })}
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">
                      Override Nama Team
                    </span>
                    <input
                      type="text"
                      placeholder={activeTeamMeta.name}
                      value={cfg.teamNameOverride}
                      onChange={(e) => patchCfg({ teamNameOverride: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase placeholder:text-zinc-600"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold text-zinc-400">
                      Override Match / Kills
                    </span>
                    <input
                      type="text"
                      placeholder="Auto Sheets"
                      value={cfg.matchMetaOverride}
                      onChange={(e) => patchCfg({ matchMetaOverride: e.target.value })}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#121217] border border-white/[0.08] text-xs font-semibold text-white uppercase placeholder:text-zinc-600"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#121217] border border-white/[0.07] px-3 py-2">
                  <span className="text-[11px] font-medium text-zinc-200">
                    Papar Info Match &amp; Kills (Kanan)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.showMeta}
                    onClick={() => patchCfg({ showMeta: !cfg.showMeta })}
                    className={`h-6 px-2.5 rounded-full text-[9px] font-bold uppercase tracking-wider cursor-pointer transition ${
                      cfg.showMeta
                        ? 'bg-[#D7FF00]/20 text-[#D7FF00]'
                        : 'bg-white/[0.06] text-zinc-500'
                    }`}
                  >
                    {cfg.showMeta ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Tipografi &amp; Proporsi
                </span>
                <UmSlider
                  label="Ketebalan Huruf"
                  valueText={`${cfg.strokeWeight}%`}
                  min={20}
                  max={34}
                  step={1}
                  value={cfg.strokeWeight}
                  onChange={(e) => patchCfg({ strokeWeight: Number(e.target.value) })}
                />
                <UmSlider
                  label="Jarak Huruf (Tracking)"
                  valueText={`${cfg.tracking}%`}
                  min={4}
                  max={24}
                  step={1}
                  value={cfg.tracking}
                  onChange={(e) => patchCfg({ tracking: Number(e.target.value) })}
                />
                <UmSlider
                  label="Saiz Nama Team"
                  valueText={`${cfg.heroNameSize}px`}
                  min={44}
                  max={104}
                  step={2}
                  value={cfg.heroNameSize}
                  onChange={(e) => patchCfg({ heroNameSize: Number(e.target.value) })}
                />
                <UmSlider
                  label="Saiz Teks Eyebrow"
                  valueText={`${cfg.eyebrowSize}px`}
                  min={18}
                  max={42}
                  step={1}
                  value={cfg.eyebrowSize}
                  onChange={(e) => patchCfg({ eyebrowSize: Number(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* TAB 4: EFEK & PERGERAKAN */}
          {inspectorTab === 'fx' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Suis Elemen (ON / OFF)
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

                <div className="space-y-1.5 pt-2">
                  <span className="block text-[10px] font-semibold text-zinc-400">
                    Bentuk Ikon Pemisah Marquee
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SEPARATOR_ICONS.map((ic) => (
                      <button
                        key={ic.id}
                        type="button"
                        onClick={() => patchCfg({ separatorIcon: ic.id })}
                        className={`min-h-[32px] px-2 rounded-lg text-[10px] font-bold cursor-pointer transition border ${
                          cfg.separatorIcon === ic.id
                            ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00]'
                            : 'bg-[#121217] text-zinc-300 border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        {ic.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Pergerakan &amp; Bendera 3D
                </span>
                <UmSlider
                  label="Tempoh Logo & Nama Berkibar (Fasa Akhir)"
                  valueText={`${cfg.finalHoldSec.toFixed(1)}s`}
                  min={1.0}
                  max={20.0}
                  step={0.5}
                  value={cfg.finalHoldSec}
                  onChange={(e) => patchCfg({ finalHoldSec: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kelajuan Master"
                  valueText={`${cfg.speed.toFixed(2)}×`}
                  min={0.5}
                  max={1.6}
                  step={0.05}
                  value={cfg.speed}
                  onChange={(e) => patchCfg({ speed: Number(e.target.value) })}
                />
                <UmSlider
                  label="Laju Ombak Bendera"
                  valueText={`${cfg.flagWaveSpeed.toFixed(1)}×`}
                  min={0.8}
                  max={6.5}
                  step={0.2}
                  value={cfg.flagWaveSpeed}
                  onChange={(e) => patchCfg({ flagWaveSpeed: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kedalaman Lipatan Kain"
                  valueText={`${cfg.flagWaveAmp}%`}
                  min={20}
                  max={160}
                  step={5}
                  value={cfg.flagWaveAmp}
                  onChange={(e) => patchCfg({ flagWaveAmp: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kekerapan Jalur Bendera"
                  valueText={`${cfg.flagStripes.toFixed(2)}`}
                  min={1.4}
                  max={5.0}
                  step={0.15}
                  value={cfg.flagStripes}
                  onChange={(e) => patchCfg({ flagStripes: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kilauan Satin Kain"
                  valueText={`${cfg.flagSheen}%`}
                  min={0}
                  max={90}
                  step={2}
                  value={cfg.flagSheen}
                  onChange={(e) => patchCfg({ flagSheen: Number(e.target.value) })}
                />
                <UmSlider
                  label="Kelegapan Jalur Hitam"
                  valueText={`${cfg.hazardBandOpacity}%`}
                  min={0}
                  max={100}
                  step={5}
                  value={cfg.hazardBandOpacity}
                  onChange={(e) => patchCfg({ hazardBandOpacity: Number(e.target.value) })}
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Tekstur Filem &amp; Atmosfera
                </span>
                <UmSlider
                  label="Tekstur Debu Filem"
                  valueText={`${cfg.dustOpacity}%`}
                  min={0}
                  max={85}
                  step={2}
                  value={cfg.dustOpacity}
                  onChange={(e) => patchCfg({ dustOpacity: Number(e.target.value) })}
                />
                <UmSlider
                  label="Vignette Tepi"
                  valueText={`${cfg.vignette}%`}
                  min={0}
                  max={85}
                  step={2}
                  value={cfg.vignette}
                  onChange={(e) => patchCfg({ vignette: Number(e.target.value) })}
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-medium text-zinc-300">
                    Stutter Debu Filem
                  </span>
                  <div className="flex items-center gap-1">
                    {[12, 24, 60].map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => patchCfg({ dustFps: fps })}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition border ${
                          cfg.dustFps === fps
                            ? 'bg-[#D7FF00] text-zinc-950 border-[#D7FF00]'
                            : 'bg-[#121217] text-zinc-400 border-white/[0.08] hover:text-white'
                        }`}
                      >
                        {fps}fps
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: PRESET JSON */}
          {inspectorTab === 'preset' && (
            <div className="space-y-3">
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Semua perubahan di atas disimpan automatik dalam konfigurasi ScrimHub anda. Gunakan JSON di bawah untuk eksport atau tampal preset kejohanan lain.
              </p>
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
                  Reset Default
                </button>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Import / Tampal JSON Preset
                </span>
                <textarea
                  rows={4}
                  value={importDraft}
                  onChange={(e) => setImportDraft(e.target.value)}
                  placeholder='Tampal JSON dari preview di sini...'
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

              <pre className="p-2.5 rounded-xl bg-[#101012] border border-white/[0.06] text-[10px] font-mono text-zinc-400 overflow-x-auto max-h-56">
                {JSON.stringify(cfg, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
