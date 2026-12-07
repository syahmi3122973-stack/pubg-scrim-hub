import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Crown, Download, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { computeStandingsSorted, resolveMasterFontFamily } from './overlayEngine';

const TEMPLATE_WIDTH = 819;
const TEMPLATE_HEIGHT = 1024;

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
  const n = Math.max(0, Math.round(Number(val) || 0));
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

function PosterHalfTable({ startRank, rows, fontFamily }) {
  return (
    <div
      className="flex flex-col select-none pointer-events-none overflow-hidden"
      style={{
        width: '384px',
        height: '537px',
        border: '1px solid rgba(217, 148, 16, 0.72)',
        backgroundColor: 'rgba(11, 10, 9, 0.94)',
        fontFamily,
      }}
    >
      {/* Header Row */}
      <div
        className="flex items-center shrink-0 uppercase font-black tracking-tight"
        style={{
          height: '37px',
          borderBottom: '1.5px solid #D99B16',
          background:
            'linear-gradient(180deg, rgba(235, 162, 16, 0.24) 0%, rgba(28, 20, 10, 0.92) 100%)',
          color: '#F5EFE0',
          fontSize: '10.5px',
          lineHeight: 1.05,
        }}
      >
        <div className="w-[36px] text-center shrink-0">RANK</div>
        <div className="flex-1 text-center px-1">TEAM</div>
        <div className="w-[40px] text-center shrink-0">ELIMS</div>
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
        <div className="w-[42px] flex items-center justify-center shrink-0">
          <ChickenHeaderIcon />
        </div>
      </div>

      {/* 10 Exact Equal-Height Rows */}
      <div className="flex-1 grid grid-rows-10 min-h-0">
        {Array.from({ length: 10 }, (_, idx) => {
          const rankLabel = `#${startRank + idx}`;
          const row = rows[idx];
          const teamLabel = row && String(row.teamName || '').trim() ? String(row.teamName).toUpperCase() : '';
          return (
            <div
              key={rankLabel}
              className="flex items-stretch min-h-0"
              style={{
                borderBottom: idx < 9 ? '1px solid rgba(208, 142, 14, 0.52)' : 'none',
              }}
            >
              {/* Amber Rank Badge */}
              <div
                className="w-[36px] shrink-0 flex items-center justify-center font-black tabular-nums"
                style={{
                  background: 'linear-gradient(180deg, #F2A912 0%, #DF9208 100%)',
                  color: '#0A0A0C',
                  fontSize: '15.5px',
                  borderBottom: idx < 9 ? '1px solid rgba(10, 10, 12, 0.22)' : 'none',
                }}
              >
                {rankLabel}
              </div>

              {/* Team Name */}
              <div className="flex-1 min-w-0 flex items-center justify-center text-center px-2">
                <span
                  className="font-black uppercase tracking-tight truncate w-full"
                  style={{
                    color: '#F6EFE0',
                    fontSize: teamLabel.length > 16 ? '11.5px' : '13px',
                    lineHeight: 1.05,
                  }}
                >
                  {teamLabel}
                </span>
              </div>

              {/* Elims */}
              <div
                className="w-[40px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: '#F6EFE0', fontSize: '13.5px' }}
              >
                {row ? pad2(row.kills) : ''}
              </div>

              {/* Place Pts */}
              <div
                className="w-[42px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: '#F6EFE0', fontSize: '13.5px' }}
              >
                {row ? pad2(row.placePts) : ''}
              </div>

              {/* Total Pts */}
              <div
                className="w-[42px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: '#F6EFE0', fontSize: '13.5px' }}
              >
                {row ? pad2(row.totalPts) : ''}
              </div>

              {/* WWCD */}
              <div
                className="w-[42px] shrink-0 flex items-center justify-center tabular-nums font-black"
                style={{ color: '#F6EFE0', fontSize: '13px' }}
              >
                {row ? `x${Math.max(0, Number(row.wwcd) || 0)}` : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Live 4:5 (819x1024) Overall Result poster + Match MVP admin editor
 * exclusive to scrimhubmaster1@gmail.com.
 */
export default function DerhakaOverallPoster({
  standings,
  matches,
  onUpdateMatchMvp,
  onUpdatePosterDate,
}) {
  const wrapRef = useRef(null);
  const artboardRef = useRef(null);
  const [scale, setScale] = useState(0.55);
  const [, setFontEpoch] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  const defaultDate = useMemo(() => formatDefaultUpperDate(), []);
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
  const topLeftRows = useMemo(() => sortedStandings.slice(0, 10), [sortedStandings]);
  const topRightRows = useMemo(() => sortedStandings.slice(10, 20), [sortedStandings]);
  const displayDate = String(standings?.posterDate || '').trim() || defaultDate;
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

  const handleDownloadPoster = async () => {
    if (!artboardRef.current || downloading) return;
    setDownloadError('');
    setDownloading(true);
    try {
      await document.fonts?.ready?.catch(() => {});
      const { toPng } = await import('html-to-image');
      const dataUrl = await toPng(artboardRef.current, {
        width: TEMPLATE_WIDTH,
        height: TEMPLATE_HEIGHT,
        pixelRatio: 2,
        quality: 0.98,
        style: {
          transform: 'scale(1)',
          transformOrigin: 'top left',
        },
      });
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      link.download = `derhaka-overall-result-${stamp}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      setDownloadError(err?.message || 'Gagal menjana fail PNG poster.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4 pt-2">
      {/* Match MVP Admin Editor (Quick Score Table Style) */}
      <section className="bg-[#111114] rounded-3xl p-4 sm:p-5 space-y-4 border border-white/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-white">
                WWCD × Match MVP
              </h2>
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
                placeholder={defaultDate}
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
                  className={`p-3 space-y-2 transition ${
                    isActive ? 'bg-[#D7FF00]/[0.06]' : ''
                  }`}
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
                      {/* Match # + Map */}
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

                      {/* Auto WWCD Team Pill */}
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

                      {/* Nama IGN MVP */}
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

                      {/* MVP Kills (- / input / +) matching Quick Score Elims */}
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#D7FF00]/15 border border-[#D7FF00]/30 text-[#D7FF00] flex items-center justify-center shrink-0">
              <ImageIcon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
                Poster Overall Result (Live)
              </h3>
              <p className="text-[10px] text-zinc-400">
                Tanpa gambar latar (PNG Lutsinar 4:5 • 1638×2048) — teks, nombor &amp; kotak sahaja
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPoster}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] text-zinc-950 text-xs font-black transition cursor-pointer disabled:opacity-50 active:scale-95"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.5]" />
            {downloading ? 'Menjana PNG…' : 'Muat Turun Poster PNG'}
          </button>
        </div>

        {downloadError && (
          <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
            {downloadError}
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
              {/* Top-right dynamic date */}
              <div
                className="absolute text-right font-black uppercase italic tracking-wider select-none pointer-events-none"
                style={{
                  top: '19px',
                  right: '24px',
                  color: '#F6EFE0',
                  fontSize: '18px',
                  textShadow: '0 2px 6px rgba(0,0,0,0.85)',
                }}
              >
                {displayDate}
              </div>

              {/* Exact 2-Column Standings Table (#1..#10 Left, #11..#20 Right) */}
              <div
                className="absolute flex items-start justify-between"
                style={{ left: '25px', top: '256px', width: '771px', height: '537px' }}
              >
                <PosterHalfTable startRank={1} rows={topLeftRows} fontFamily={posterFontFamily} />
                <PosterHalfTable startRank={11} rows={topRightRows} fontFamily={posterFontFamily} />
              </div>

              {/* WWCD x Match MVP Dynamic Cards */}
              <div
                className="absolute grid select-none pointer-events-none"
                style={{
                  left: '25px',
                  width: '771px',
                  top: compactMvpGrid ? '838px' : '844px',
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
                  return (
                    <div
                      key={m?.matchNo || idx}
                      style={{
                        border: '1.5px solid #D99B16',
                        backgroundColor: 'rgba(9, 9, 12, 0.90)',
                        fontFamily: posterFontFamily,
                      }}
                    >
                      <div
                        className="text-center font-black uppercase tracking-wide"
                        style={{
                          background: 'linear-gradient(180deg, #F5B81D 0%, #DA9410 100%)',
                          color: '#0A0A0C',
                          fontSize: compactMvpGrid ? '10.5px' : '13px',
                          padding: compactMvpGrid ? '2px 3px' : '3px 4px',
                          lineHeight: 1.1,
                        }}
                      >
                        {`MATCH ${idx + 1}`}
                      </div>
                      <div
                        className="flex items-center justify-center text-center px-1.5 font-black uppercase"
                        style={{
                          borderTop: '1px solid rgba(217, 155, 22, 0.65)',
                          color: '#F6EFE0',
                          fontSize: compactMvpGrid
                            ? '9px'
                            : wwcdTeam.length > 13
                              ? '10px'
                              : '11.5px',
                          height: compactMvpGrid ? '17px' : '24px',
                        }}
                      >
                        <span className="truncate w-full">{wwcdTeam || '-'}</span>
                      </div>
                      <div
                        className="flex items-center justify-center text-center px-1.5 font-extrabold"
                        style={{
                          borderTop: '1px solid rgba(217, 155, 22, 0.65)',
                          color: '#FFFFFF',
                          fontSize: compactMvpGrid ? '9px' : ign.length > 13 ? '10px' : '11.5px',
                          height: compactMvpGrid ? '17px' : '24px',
                        }}
                      >
                        <span className="truncate w-full">{ign || '-'}</span>
                      </div>
                      <div
                        className="grid grid-cols-2 text-center font-black tabular-nums"
                        style={{
                          borderTop: '1px solid rgba(217, 155, 22, 0.65)',
                          color: '#F6EFE0',
                          fontSize: compactMvpGrid ? '9px' : '11.5px',
                          height: compactMvpGrid ? '16px' : '22px',
                        }}
                      >
                        <div className="flex items-center justify-center">{killsTxt}</div>
                        <div
                          className="flex items-center justify-center uppercase"
                          style={{ borderLeft: '1px solid rgba(217, 155, 22, 0.65)' }}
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
    </div>
  );
}
