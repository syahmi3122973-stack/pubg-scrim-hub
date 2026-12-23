import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Check, Copy, Cpu, Crosshair, Eye, Radio, RefreshCw, Send, Smartphone, Tag } from 'lucide-react';
import { fetchBroadcastLanUrls, fireBroadcastDummyTick } from '../api/localSocket';

export default function BroadcastServerWidget({
  alwaysVisible = false,
  onOpenCalibrator = null,
  onOpenAdbCalibrator = null,
  onOpenDatasetLabeler = null,
  onOpenEngineRoster = null,
  onOpenVisionManager = null,
  onOpenDiagnostics = null,
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [firing, setFiring] = useState(false);
  const [lastTick, setLastTick] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const popRef = useRef(null);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchBroadcastLanUrls();
      setStatus(data);
      setError(data?.error || '');
    } catch (err) {
      setStatus(null);
      setError(err?.message || 'Pelayan :3030 luar talian');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (ev) => {
      if (popRef.current && !popRef.current.contains(ev.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  if (!alwaysVisible && !status?.listening && !open) {
    return null;
  }

  const handleCopy = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleFireDummy = async () => {
    setFiring(true);
    setError('');
    try {
      const tick = await fireBroadcastDummyTick();
      setLastTick(tick);
      await refreshStatus();
    } catch (err) {
      setError(err?.message || 'Gagal hantar dummy tick');
    } finally {
      setFiring(false);
    }
  };

  const online = Boolean(status?.listening);

  return (
    <div ref={popRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) refreshStatus();
        }}
        aria-expanded={open}
        title="Broadcast Server Status (Axum :3030 & SQLite)"
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold transition cursor-pointer ${
          online
            ? 'border-[#D7FF00]/40 bg-[#D7FF00]/10 text-[#D7FF00] hover:bg-[#D7FF00]/20'
            : 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-[#D7FF00] animate-pulse' : 'bg-rose-400'}`} />
        <Radio className="w-3 h-3" />
        <span>:3030</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-2 w-80 sm:w-96 rounded-2xl bg-[#0D0E13] border border-white/[0.14] shadow-[0_24px_64px_rgba(0,0,0,0.88)] p-3.5 z-[90] space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-white flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                <span>Broadcast Server Status</span>
              </div>
              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                Axum 0.0.0.0:{status?.port || 3030} · SQLite {status?.dbTables ?? 0} jadual
              </p>
            </div>
            <button
              type="button"
              onClick={refreshStatus}
              disabled={loading}
              aria-label="Segarkan status pelayan"
              className="w-7 h-7 rounded-lg bg-[#171820] hover:bg-[#222430] border border-white/[0.10] text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-500/12 border border-rose-500/35 px-2.5 py-1.5 text-[11px] text-rose-300 font-mono break-all">
              {error}
            </div>
          )}

          <div className="space-y-1.5 font-mono text-[11px]">
            {[
              { key: 'obs', label: 'OBS /overlay (Local)', url: status?.localOverlayUrl || 'http://localhost:3030/overlay' },
              { key: 'deck', label: 'Tablet /deck (LAN)', url: status?.lanDeckUrl || 'http://127.0.0.1:3030/deck' },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#14151D] border border-white/[0.08] px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="text-[9px] uppercase tracking-wider text-zinc-500">{item.label}</div>
                  <div className="text-zinc-200 truncate">{item.url}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item.key, item.url)}
                  aria-label={`Salin ${item.label}`}
                  className="px-2 py-1 rounded bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 shrink-0 cursor-pointer"
                >
                  {copiedKey === item.key ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
            <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
              {lastTick
                ? `Tick #${lastTick.seq} · ${lastTick.teamsAlive} Team`
                : `Seq: ${status?.seq ?? 0}`}
            </div>
            <div className="flex items-center gap-1.5">
              {onOpenCalibrator && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenCalibrator();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-zinc-200 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5 text-[#D7FF00]" />
                  <span>ROI</span>
                </button>
              )}
              {onOpenAdbCalibrator && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenAdbCalibrator();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-zinc-200 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5 text-sky-400" />
                  <span>ADB</span>
                </button>
              )}
              {onOpenDatasetLabeler && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenDatasetLabeler();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-zinc-200 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Dataset</span>
                </button>
              )}
              {onOpenEngineRoster && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenEngineRoster();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-zinc-200 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Cpu className="w-3.5 h-3.5 text-amber-400" />
                  <span>Engine</span>
                </button>
              )}
              {onOpenVisionManager && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenVisionManager();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-zinc-200 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-rose-400" />
                  <span>Vision</span>
                </button>
              )}
              {onOpenDiagnostics && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenDiagnostics();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#191B24] hover:bg-[#232634] border border-white/[0.10] text-zinc-200 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5 text-[#D7FF00]" />
                  <span>Self-Test</span>
                </button>
              )}
              <button
                type="button"
                disabled={firing}
                onClick={handleFireDummy}
                className="h-8 px-3 rounded-lg bg-[#D7FF00] hover:bg-[#e5ff47] active:scale-95 text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{firing ? 'Menghantar...' : 'Fire Dummy Tick'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
