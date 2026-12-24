import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Crown,
  Database,
  Download,
  ImagePlus,
  Plus,
  RefreshCw,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import TeamLogoCropper from '../TeamLogoCropper';
import { extractImagesFromDropEvent } from '../../utils/extractDroppedImages';
import {
  computeScrimMvpLeaderboard,
  extractAttendanceFromFiles,
  extractMatchResultsFromFiles,
} from './pubgOcrEngine';
import {
  lookupTeamDirectoryEntry,
  normalizeTeamDirKey,
  normalizeTeamDirName,
  uploadTeamLogoToStorage,
} from './sync';

/**
 * Page/Panel: Data Manager (Simpan & Urus Logo + TAG Team secara kekal).
 */
export function TeamDataManagerPanel({
  entries = [],
  currentRows = [],
  roomId = 'shared',
  onSaveEntries,
  onApplyTeamToSlot,
}) {
  const [search, setSearch] = useState('');
  const [formTeamName, setFormTeamName] = useState('');
  const [formTag, setFormTag] = useState('');
  const [formLogoUrl, setFormLogoUrl] = useState('');
  const [editingKey, setEditingKey] = useState('');
  const [cropSrc, setCropSrc] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [notice, setNotice] = useState('');
  const logoInputRef = useRef(null);

  const filtered = useMemo(() => {
    const safeEntries = (Array.isArray(entries) ? entries : []).filter(
      (item) => item && typeof item === 'object'
    );
    const q = search.trim().toUpperCase();
    if (!q) return safeEntries;
    return safeEntries.filter(
      (e) =>
        String(e?.teamName || '').toUpperCase().includes(q) ||
        String(e?.teamTag || '').toUpperCase().includes(q)
    );
  }, [entries, search]);

  const handleOpenCrop = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    if (cropSrc.startsWith('blob:')) URL.revokeObjectURL(cropSrc);
    setCropSrc(URL.createObjectURL(file));
  };

  const handleConfirmCrop = async (croppedFile) => {
    setUploadingLogo(true);
    setNotice('');
    try {
      const url = await uploadTeamLogoToStorage(croppedFile, roomId);
      setFormLogoUrl(url);
      if (cropSrc.startsWith('blob:')) URL.revokeObjectURL(cropSrc);
      setCropSrc('');
    } catch (err) {
      setNotice(err?.message || 'Gagal muat naik logo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const resetForm = () => {
    setFormTeamName('');
    setFormTag('');
    setFormLogoUrl('');
    setEditingKey('');
  };

  const handleSaveTeam = (e) => {
    e.preventDefault();
    const cleanName = normalizeTeamDirName(formTeamName);
    const key = normalizeTeamDirKey(cleanName);
    if (!cleanName || !key) {
      setNotice('Masukkan nama team dahulu.');
      return;
    }
    const cleanTag = String(formTag || '').trim().toUpperCase().slice(0, 12);
    const nextEntry = {
      key,
      teamName: cleanName,
      teamTag: cleanTag,
      logoUrl: String(formLogoUrl || '').trim(),
      updatedAt: Date.now(),
    };
    const nextList = entries
      .filter((item) => item.key !== key && item.key !== editingKey)
      .concat(nextEntry)
      .sort((a, b) => a.teamName.localeCompare(b.teamName));
    onSaveEntries?.(nextList);
    resetForm();
    setNotice(`Disimpan: ${cleanName}`);
  };

  const handleDeleteEntry = (key, name) => {
    if (!window.confirm(`Padam "${name}" daripada Data Manager?`)) return;
    const nextList = entries.filter((item) => item.key !== key);
    onSaveEntries?.(nextList);
    if (editingKey === key) resetForm();
  };

  const handleImportFromCurrentSheets = () => {
    const incoming = (currentRows || [])
      .filter((r) => String(r?.teamName || '').trim() && (r?.logoUrl || r?.teamTag))
      .map((r) => ({
        key: normalizeTeamDirKey(r.teamName),
        teamName: normalizeTeamDirName(r.teamName),
        teamTag: String(r.teamTag || '').trim().toUpperCase().slice(0, 12),
        logoUrl: String(r.logoUrl || '').trim(),
        updatedAt: Date.now(),
      }))
      .filter((r) => r.key);
    if (incoming.length === 0) {
      setNotice('Tiada team dengan Logo/TAG dalam Sheets semasa.');
      return;
    }
    const byKey = new Map(entries.map((item) => [item.key, item]));
    for (const item of incoming) {
      const prev = byKey.get(item.key);
      byKey.set(item.key, {
        key: item.key,
        teamName: item.teamName,
        teamTag: item.teamTag || prev?.teamTag || '',
        logoUrl: item.logoUrl || prev?.logoUrl || '',
        updatedAt: Date.now(),
      });
    }
    const merged = Array.from(byKey.values()).sort((a, b) => a.teamName.localeCompare(b.teamName));
    onSaveEntries?.(merged);
    setNotice(`${incoming.length} team diimport ke Data Manager.`);
  };

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-3.5 sm:p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
              Data Manager • Logo &amp; TAG Team ({entries.length})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Bila tulis nama team di Sheets, Logo &amp; TAG akan muncul automatik walaupun selepas Reset.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleImportFromCurrentSheets}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-cyan-300" />
          <span>Import Dari Sheets Semasa</span>
        </button>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-[11px] text-cyan-200 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-cyan-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add / Edit Team Form */}
      <form
        onSubmit={handleSaveTeam}
        className="rounded-xl bg-[#0A0A0E] border border-white/[0.07] p-3 flex flex-wrap items-center gap-2"
      >
        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          onChange={handleOpenCrop}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => logoInputRef.current?.click()}
          title="Muat naik / tukar logo team"
          className="w-10 h-10 rounded-xl bg-[#16161C] border border-white/15 hover:border-cyan-400/50 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer transition"
        >
          {formLogoUrl ? (
            <img src={formLogoUrl} alt="" className="w-full h-full object-contain p-1" />
          ) : (
            <ImagePlus className="w-4 h-4 text-zinc-400" />
          )}
        </button>
        <input
          type="text"
          maxLength={12}
          value={formTag}
          onChange={(e) => setFormTag(e.target.value.toUpperCase())}
          placeholder="TAG"
          className="w-24 shrink-0 h-10 bg-[#16161C] border border-white/10 rounded-xl px-2.5 text-xs font-mono font-bold uppercase text-center text-[#D7FF00] placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-cyan-400"
        />
        <input
          type="text"
          maxLength={32}
          value={formTeamName}
          onChange={(e) => setFormTeamName(e.target.value.toUpperCase())}
          placeholder="NAMA FULL TEAM (HURUF BESAR)"
          className="flex-1 min-w-[180px] h-10 bg-[#16161C] border border-white/10 rounded-xl px-3 text-xs font-bold uppercase text-white placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-cyan-400"
        />
        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          <button
            type="submit"
            className="min-h-[40px] px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-zinc-950 text-xs font-black inline-flex items-center gap-1 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{editingKey ? 'Kemaskini' : 'Simpan'}</span>
          </button>
          {editingKey && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[40px] px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold cursor-pointer"
            >
              Batal
            </button>
          )}
        </div>
      </form>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama team atau TAG dalam Data Manager..."
          className="w-full bg-[#0A0A0E] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-cyan-400"
        />
      </div>

      {/* Saved Teams Grid */}
      {filtered.length === 0 ? (
        <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-white/10 rounded-xl">
          Belum ada team tersimpan dalam Data Manager. Upload logo atau klik Import Dari Sheets Semasa.
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-2.5 max-h-[62vh] overflow-y-auto overflow-x-hidden pr-1 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent]">
          {filtered.map((item, idx) => {
            const safeName = String(item?.teamName || 'TEAM').trim() || 'TEAM';
            const ignCount = String(item?.players || '')
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean).length;
            return (
              <div
                key={item?.key || `${safeName}-${idx}`}
                className="min-w-0 overflow-hidden rounded-xl bg-[#0B0B10] hover:bg-[#13131B] border border-white/[0.08] hover:border-white/[0.15] px-3 py-2.5 flex items-center justify-between gap-2.5 transition"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-[#16161C] border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                    {item.logoUrl ? (
                      <img src={item.logoUrl} alt="" className="w-full h-full object-contain p-1" />
                    ) : (
                      <span className="text-[10px] font-mono text-zinc-600">NO</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      title={safeName}
                      className="text-xs font-black uppercase tracking-tight text-white truncate"
                    >
                      {safeName}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                      {item.teamTag ? (
                        <span className="px-1.5 py-0.5 rounded bg-[#D7FF00]/10 text-[10px] font-mono font-bold text-[#D7FF00] truncate">
                          {item.teamTag}
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-zinc-500 truncate">
                          Tiada TAG
                        </span>
                      )}
                      {ignCount > 0 && (
                        <span className="text-[9px] font-mono text-zinc-500 shrink-0">
                          • {ignCount} IGN
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onApplyTeamToSlot && (
                    <button
                      type="button"
                      onClick={() => onApplyTeamToSlot(item)}
                      title="Masukkan team ini ke slot kosong seterusnya dalam Sheets"
                      className="h-8 px-2.5 rounded-lg bg-[#D7FF00]/12 hover:bg-[#D7FF00]/22 border border-[#D7FF00]/20 text-[#D7FF00] text-[11px] font-bold transition cursor-pointer"
                    >
                      +Slot
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingKey(item?.key || '');
                      setFormTeamName(safeName);
                      setFormTag(item?.teamTag || '');
                      setFormLogoUrl(item?.logoUrl || '');
                    }}
                    title="Edit team"
                    className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 text-[11px] font-semibold transition cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteEntry(item?.key || '', safeName)}
                    aria-label={`Padam ${safeName}`}
                    className="w-8 h-8 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 flex items-center justify-center transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {cropSrc && (
        <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative w-full max-w-md rounded-3xl bg-[#111115] border border-white/[0.12] p-5 z-10 shadow-2xl max-h-[92vh] flex flex-col">
            <TeamLogoCropper
              imageSrc={cropSrc}
              teamName={formTeamName || 'Logo Team'}
              isSubmitting={uploadingLogo}
              onCancel={() => {
                if (cropSrc.startsWith('blob:')) URL.revokeObjectURL(cropSrc);
                setCropSrc('');
              }}
              onConfirm={handleConfirmCrop}
            />
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Page/Panel: Free Unlimited Client-Side OCR Auto-Calculator
 * 1) Scan Attendance screenshots (Slot # + IGNs)
 * 2) Scan Match Result SS1..SS7 screenshots (Rank + Eliminations per player)
 * 3) Auto-match & fill into Sheets + calculate Match MVP & Overall Scrim MVP.
 */
export function ScrimOcrAutoPanel({
  matches = [],
  activeMatchIdx = 0,
  currentRows = [],
  directoryEntries = [],
  onSelectMatch,
  onApplyAttendanceToSheets,
  onApplyMatchResultsToSheets,
}) {
  const [roster, setRoster] = useState(() =>
    (currentRows || [])
      .map((r, idx) => {
        const players = String(r?.players || '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        return {
          slot: Number(r?.slot) || idx + 1,
          teamName: normalizeTeamDirName(r?.teamName),
          teamTag: String(r?.teamTag || '').trim().toUpperCase(),
          logoUrl: String(r?.logoUrl || '').trim(),
          players,
        };
      })
      .filter((r) => r.players.length > 0 || r.teamName)
  );
  const [scannedByMatch, setScannedByMatch] = useState({});
  const [busyMsg, setBusyMsg] = useState('');
  const [busyPct, setBusyPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [appliedFlash, setAppliedFlash] = useState('');
  const [dragZone, setDragZone] = useState(''); // '' | 'attendance' | 'results'
  const attInputRef = useRef(null);
  const resInputRef = useRef(null);

  const activeScan = scannedByMatch[activeMatchIdx] || null;
  const overallMvpList = useMemo(
    () => computeScrimMvpLeaderboard(scannedByMatch),
    [scannedByMatch]
  );

  const processAttendanceFiles = async (files) => {
    if (!files || files.length === 0) return;
    setErrorMsg('');
    setBusyPct(5);
    setBusyMsg('Memulakan OCR Attendance (Percuma / Offline Engine)…');
    try {
      const detected = await extractAttendanceFromFiles(files, {
        directoryEntries,
        existingRows: currentRows,
        onProgress: (p) => {
          setBusyPct(p?.pct || 0);
          setBusyMsg(p?.label || 'Mengimbas Attendance…');
        },
      });
      if (detected.length === 0) {
        setErrorMsg('Tiada kotak Attendance dikesan. Pastikan gambar jelas & tidak terlalu terpotong.');
      } else {
        setRoster(detected);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Ralat semasa scan Attendance.');
    } finally {
      setBusyMsg('');
      setBusyPct(0);
    }
  };

  const handleAttendanceUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await processAttendanceFiles(files);
  };

  const handleLoadRosterFromSheets = () => {
    const fromSheets = (currentRows || [])
      .map((r, idx) => ({
        slot: Number(r?.slot) || idx + 1,
        teamName: normalizeTeamDirName(r?.teamName),
        teamTag: String(r?.teamTag || '').trim().toUpperCase(),
        logoUrl: String(r?.logoUrl || '').trim(),
        players: String(r?.players || '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
      }))
      .filter((r) => r.players.length > 0 || r.teamName);
    if (fromSheets.length === 0) {
      setErrorMsg('Sheets semasa belum ada IGN player atau nama team.');
      return;
    }
    setErrorMsg('');
    setRoster(fromSheets);
  };

  const processMatchResultFiles = async (files) => {
    if (!files || files.length === 0) return;
    setErrorMsg('');
    setBusyPct(5);
    setBusyMsg(`Mengimbas Result Match ${activeMatchIdx + 1}…`);
    try {
      const effectiveRoster =
        roster.length > 0
          ? roster
          : (currentRows || []).map((r, idx) => ({
              slot: Number(r?.slot) || idx + 1,
              teamName: normalizeTeamDirName(r?.teamName),
              teamTag: String(r?.teamTag || '').trim().toUpperCase(),
              logoUrl: String(r?.logoUrl || '').trim(),
              players: String(r?.players || '')
                .split(',')
                .map((p) => p.trim())
                .filter(Boolean),
            }));
      let scanOut = await extractMatchResultsFromFiles(files, effectiveRoster, (p) => {
        setBusyPct(p?.pct || 0);
        setBusyMsg(p?.label || `Mengimbas Match ${activeMatchIdx + 1}…`);
      });

      // Fallback to Live Capture's Spectator Grid engine when uploaded images are 3x3 scoreboard screenshots
      if ((scanOut?.results || []).length === 0) {
        setBusyMsg(`Fallback ke enjin Live Capture (Spectator Grid) Match ${activeMatchIdx + 1}…`);
        const { createSpectatorWorkerPool, EMULATOR_CROP_PRESETS, scanSpectatorCanvas } = await import(
          './liveSpectatorCapture'
        );
        const pool = await createSpectatorWorkerPool(2);
        const bySlot = new Map();
        try {
          for (let i = 0; i < files.length; i += 1) {
            setBusyPct(Math.round(((i + 0.5) / files.length) * 100));
            const url = URL.createObjectURL(files[i]);
            try {
              const img = await new Promise((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = reject;
                el.src = url;
              });
              const c = document.createElement('canvas');
              const s = img.naturalWidth > 1280 ? 1280 / img.naturalWidth : 1;
              c.width = Math.round(img.naturalWidth * s);
              c.height = Math.round(img.naturalHeight * s);
              c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
              const res = await scanSpectatorCanvas(c, EMULATOR_CROP_PRESETS.auto, pool, {
                sheetRows: effectiveRoster,
                extractIgns: true,
              });
              if (res?.ok && Array.isArray(res.cards)) {
                for (const card of res.cards) {
                  if (!card.isOccupied || !card.slot) continue;
                  const prev = bySlot.get(card.slot);
                  const cardKills = Math.max(0, Number(card.totalKills) || 0);
                  if (!prev || cardKills > prev.totalKills || (card.players?.length || 0) > (prev.players?.length || 0)) {
                    bySlot.set(card.slot, {
                      slot: card.slot,
                      totalKills: cardKills,
                      players: (card.players || []).map((p) => ({
                        ign: p.ign || '',
                        rawIgn: p.ign || '',
                        kills: Math.max(0, Number(p.kills) || 0),
                      })),
                      eliminated: Boolean(card.isEliminated),
                    });
                  }
                }
              }
            } finally {
              URL.revokeObjectURL(url);
            }
          }
        } finally {
          await pool.terminate().catch(() => {});
        }
        if (bySlot.size > 0) {
          const rosterMap = new Map(effectiveRoster.map((t) => [Number(t.slot), t]));
          let topMvp = null;
          const entries = Array.from(bySlot.values()).sort((a, b) => {
            if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
            return b.totalKills - a.totalKills;
          });
          const fallbackResults = entries.map((e, idx) => {
            const rt = rosterMap.get(Number(e.slot));
            for (const p of e.players) {
              if (!topMvp || p.kills > topMvp.kills) {
                topMvp = { ign: p.ign, kills: p.kills, teamName: rt?.teamName || `SLOT #${e.slot}`, slot: e.slot };
              }
            }
            return {
              rank: idx + 1,
              slot: e.slot,
              teamName: rt?.teamName || `SLOT #${String(e.slot).padStart(2, '0')}`,
              teamTag: rt?.teamTag || '',
              logoUrl: rt?.logoUrl || '',
              confidence: 100,
              totalKills: e.totalKills,
              players: e.players,
            };
          });
          scanOut = { results: fallbackResults, mvp: topMvp };
        }
      }

      setScannedByMatch((prev) => ({ ...prev, [activeMatchIdx]: scanOut }));
    } catch (err) {
      setErrorMsg(err?.message || 'Ralat semasa scan screenshot Result.');
    } finally {
      setBusyMsg('');
      setBusyPct(0);
    }
  };

  const handleMatchResultsUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await processMatchResultFiles(files);
  };

  const handleZoneDrop = async (e, zone) => {
    e.preventDefault();
    e.stopPropagation();
    setDragZone('');
    if (busyMsg) return;
    const { files, error } = await extractImagesFromDropEvent(e.dataTransfer);
    if (error && files.length === 0) {
      setErrorMsg(error);
      return;
    }
    if (zone === 'attendance') {
      await processAttendanceFiles(files);
    } else {
      await processMatchResultFiles(files);
    }
  };

  const updateRosterRow = (slotNum, patch) => {
    setRoster((prev) =>
      prev.map((item) => {
        if (item.slot !== slotNum) return item;
        const next = { ...item, ...patch };
        if (typeof patch.teamName === 'string') {
          const upper = patch.teamName.toUpperCase();
          next.teamName = upper;
          const dir = lookupTeamDirectoryEntry(directoryEntries, upper);
          if (dir) {
            if (!next.logoUrl && dir.logoUrl) next.logoUrl = dir.logoUrl;
            if (!next.teamTag && dir.teamTag) next.teamTag = dir.teamTag;
          }
        }
        return next;
      })
    );
  };

  const updateResultRow = (rankNum, patch) => {
    setScannedByMatch((prev) => {
      const cur = prev[activeMatchIdx];
      if (!cur) return prev;
      const nextResults = cur.results.map((r) => (r.rank === rankNum ? { ...r, ...patch } : r));
      // Recompute Match MVP across edited rows
      let mvp = null;
      for (const r of nextResults) {
        for (const p of r.players || []) {
          const k = Number(p.kills) || 0;
          if (!mvp || k > mvp.kills) {
            mvp = { ign: p.ign, kills: k, teamName: r.teamName || `RANK #${r.rank}`, slot: r.slot };
          }
        }
      }
      return { ...prev, [activeMatchIdx]: { results: nextResults, mvp } };
    });
  };

  const handleSaveAttendanceClick = () => {
    onApplyAttendanceToSheets?.(roster);
    setAppliedFlash('Roster & Logo Attendance diisi ke Sheets!');
    setTimeout(() => setAppliedFlash(''), 2500);
  };

  const handleApplyMatchClick = () => {
    if (!activeScan) return;
    onApplyMatchResultsToSheets?.(activeMatchIdx, activeScan);
    setAppliedFlash(`Rank, Kills & MVP Match ${activeMatchIdx + 1} diisi ke Sheets!`);
    setTimeout(() => setAppliedFlash(''), 2800);
  };

  return (
    <section className="rounded-2xl border border-[#D7FF00]/25 bg-[#111116] p-3.5 sm:p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#D7FF00]/15 border border-[#D7FF00]/35 text-[#D7FF00] flex items-center justify-center shrink-0">
            <ScanText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-black uppercase tracking-wider text-white truncate">
              OCR Auto-Calculate (Attendance + Result SS1–SS7 + MVP)
            </h3>
            <p className="text-[11px] text-zinc-400">
              Enjin OCR lokal dalam pelayar (Tesseract) • 100% Percuma &amp; Tiada Had Kuota API
            </p>
          </div>
        </div>
        {appliedFlash && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-bold text-emerald-300">
            <Check className="w-3.5 h-3.5" />
            {appliedFlash}
          </span>
        )}
      </div>

      {busyMsg && (
        <div className="rounded-xl bg-[#0A0A0E] border border-[#D7FF00]/30 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-[#D7FF00]">
            <span className="inline-flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              {busyMsg}
            </span>
            <span className="font-mono tabular-nums">{busyPct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-[#D7FF00] transition-all duration-200"
              style={{ width: `${Math.max(6, Math.min(100, busyPct))}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
      {/* STEP 1: ATTENDANCE SCANNER */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (dragZone !== 'attendance') setDragZone('attendance');
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragZone('');
        }}
        onDrop={(e) => handleZoneDrop(e, 'attendance')}
        className={`rounded-xl bg-[#0A0A0E] border p-3 space-y-3 transition ${
          dragZone === 'attendance'
            ? 'border-dashed border-cyan-400 bg-cyan-500/[0.06] ring-2 ring-cyan-400/40'
            : 'border-white/[0.08]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-black text-white">
              Langkah 1: Attendance (Slot &amp; IGN Player)
            </div>
            <p className="text-[11px] text-zinc-400">
              Upload 1–3 gambar Attendance In-Game (3×3 petak slot). Boleh juga tarik IGN dari Sheets.{' '}
              <span className="text-zinc-500">
                (Ekor huruf y/g/q/j yang terpotong dalam game dipadan &amp; diingat automatik sekali saja apabila disimpan ke Data Manager.)
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={attInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleAttendanceUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={handleLoadRosterFromSheets}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Tarik Dari Sheets</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => attInputRef.current?.click()}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-zinc-950 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Attendance (2 Gambar)</span>
            </button>
          </div>
        </div>

        {roster.length === 0 && (
          <div className="rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-3 py-3 text-center text-[11px] text-zinc-400">
            Seret &amp; lepas gambar Attendance di sini (dari PC / Discord / WhatsApp / Website) atau klik butang di atas.
          </div>
        )}

        {roster.length > 0 && (
          <div className="space-y-2">
            <div className="max-h-[60vh] overflow-auto rounded-lg border border-white/[0.07]">
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="bg-[#15151C] text-zinc-400 uppercase text-[10px]">
                  <tr>
                    <th className="py-1.5 px-2 w-12">Slot</th>
                    <th className="py-1.5 px-2 min-w-[130px]">Nama Team</th>
                    <th className="py-1.5 px-2">IGN Player (Dipisahkan Koma)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {roster.map((item) => (
                    <tr key={item.slot} className="bg-[#0D0D12]">
                      <td className="py-1 px-2 font-bold text-[#D7FF00]">
                        #{String(item.slot).padStart(2, '0')}
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="text"
                          value={item.teamName}
                          maxLength={32}
                          onChange={(e) =>
                            updateRosterRow(item.slot, { teamName: e.target.value.toUpperCase() })
                          }
                          className="w-full bg-[#17171F] rounded px-2 py-1 text-[11px] font-sans font-bold uppercase text-white focus:outline-none focus:ring-1 focus:ring-cyan-400"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="text"
                          value={(item.players || []).join(', ')}
                          onChange={(e) =>
                            updateRosterRow(item.slot, {
                              players: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="w-full bg-[#17171F] rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveAttendanceClick}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Simpan {roster.length} Slot Attendance ke Sheets</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* STEP 2: MATCH RESULT SS1-SS7 SCANNER */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (dragZone !== 'results') setDragZone('results');
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragZone('');
        }}
        onDrop={(e) => handleZoneDrop(e, 'results')}
        className={`rounded-xl bg-[#0A0A0E] border p-3 space-y-3 transition ${
          dragZone === 'results'
            ? 'border-dashed border-[#D7FF00] bg-[#D7FF00]/[0.06] ring-2 ring-[#D7FF00]/40'
            : 'border-white/[0.08]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-black text-white">
              Langkah 2: Result In-Game Match {activeMatchIdx + 1} (SS1–SS7)
            </div>
            <p className="text-[11px] text-zinc-400">
              Pilih 5–7 keping gambar result Match {activeMatchIdx + 1}. Sistem automatik gabung, buang rank bertindih &amp; padan ke slot.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={activeMatchIdx}
              onChange={(e) => onSelectMatch?.(Number(e.target.value))}
              className="h-9 bg-[#16161C] border border-white/15 rounded-xl px-2.5 text-xs font-bold text-white cursor-pointer"
            >
              {(matches || []).map((m, i) => (
                <option key={m.matchNo || i} value={i}>
                  Match {i + 1} ({m.map || 'Erangel'})
                </option>
              ))}
            </select>
            <input
              ref={resInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleMatchResultsUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => resInputRef.current?.click()}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#D7FF00] hover:bg-[#c2e600] text-zinc-950 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Upload Result SS1–SS7</span>
            </button>
          </div>
        </div>

        {!activeScan && (
          <div className="rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-3 py-3 text-center text-[11px] text-zinc-400">
            Seret &amp; lepas gambar Result SS1–SS7 di sini (dari PC / Discord / WhatsApp / Website) atau klik butang di atas.
          </div>
        )}

        {activeScan && (
          <div className="space-y-2.5">
            {activeScan.mvp && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-300" />
                  <span className="text-xs font-black text-amber-200">
                    MVP Match {activeMatchIdx + 1}: {activeScan.mvp.ign} ({activeScan.mvp.kills} Kills)
                  </span>
                </div>
                <span className="text-[10px] font-mono text-amber-300/80">
                  {activeScan.mvp.teamName}
                </span>
              </div>
            )}

            <div className="max-h-[60vh] overflow-auto rounded-lg border border-white/[0.07]">
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="bg-[#15151C] text-zinc-400 uppercase text-[10px]">
                  <tr>
                    <th className="py-1.5 px-2 w-12">Rank</th>
                    <th className="py-1.5 px-2 min-w-[140px]">Padan ke Slot</th>
                    <th className="py-1.5 px-2 w-16 text-center">Elims</th>
                    <th className="py-1.5 px-2">Player &amp; Kill Dikesan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {activeScan.results.map((r) => (
                    <tr key={r.rank} className="bg-[#0D0D12]">
                      <td className="py-1.5 px-2 font-black text-[#D7FF00]">
                        #{r.rank}
                        {r.autoInferred && (
                          <span className="ml-1 px-1 py-0.5 rounded bg-emerald-500/20 text-[9px] font-bold text-emerald-300">
                            AUTO
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5">
                        <select
                          value={r.slot ?? ''}
                          onChange={(e) => {
                            const nextSlot = e.target.value ? Number(e.target.value) : null;
                            const chosen = roster.find((it) => it.slot === nextSlot);
                            updateResultRow(r.rank, {
                              slot: nextSlot,
                              teamName: chosen?.teamName || '',
                              confidence: nextSlot ? 100 : 0,
                            });
                          }}
                          className={`w-full bg-[#17171F] rounded px-2 py-1 text-[11px] font-sans font-bold ${
                            r.slot ? 'text-white' : 'text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          <option value="">-- Pilih Slot Manual --</option>
                          {(roster.length > 0 ? roster : currentRows.map((cr, idx) => ({ slot: Number(cr?.slot) || idx + 1, teamName: cr?.teamName }))).map((opt) => (
                            <option key={opt.slot} value={opt.slot}>
                              #{String(opt.slot).padStart(2, '0')} {opt.teamName || 'TEAM'}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1 px-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={r.totalKills}
                          onChange={(e) =>
                            updateResultRow(r.rank, {
                              totalKills: Math.max(0, Math.min(99, Math.trunc(Number(e.target.value) || 0))),
                            })
                          }
                          className="w-12 bg-[#17171F] rounded px-1 py-1 text-center font-black text-white"
                        />
                      </td>
                      <td className="py-1 px-2 text-[10px] text-zinc-300">
                        {(r.players || []).map((p) => `${p.ign} (${p.kills})`).join(' • ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">
                {activeScan.results.filter((r) => r.slot).length}/{activeScan.results.length} rank dipadankan ke slot.
              </span>
              <button
                type="button"
                onClick={handleApplyMatchClick}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Isi Rank, Kills &amp; MVP ke Match {activeMatchIdx + 1}</span>
              </button>
            </div>
          </div>
        )}
      </div>
      </div>

      {/* STEP 3: OVERALL SCRIM MVP LEADERBOARD */}
      {overallMvpList.length > 0 && (
        <div className="rounded-xl bg-[#0A0A0E] border border-amber-400/25 p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-black text-amber-300 uppercase">
            <Crown className="w-4 h-4" />
            <span>Top Kills Player (Overall MVP Leaderboard Scrim Ini)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
            {overallMvpList.slice(0, 8).map((p, idx) => (
              <div
                key={p.key}
                className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 ${
                  idx === 0
                    ? 'bg-amber-400/15 border-amber-400/45 text-amber-200'
                    : 'bg-[#13131A] border-white/[0.06] text-zinc-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-black truncate">
                    #{idx + 1} {p.ign}
                  </div>
                  <div className="text-[9px] font-mono text-zinc-400 truncate">
                    {p.teamName || '-'} • {p.matchesPlayed} Match
                  </div>
                </div>
                <span className="font-mono font-black text-xs text-[#D7FF00] shrink-0">
                  {p.totalKills} K
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
