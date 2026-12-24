import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

function getTauriInvoke() {
  if (typeof window === 'undefined') return null;
  return window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke || null;
}

function isDesktopEnv() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.__SCRIMHUB_DESKTOP__ || window.__TAURI__ || window.__TAURI_INTERNALS__)
  );
}

/**
 * Compact header pills for Desktop Shell only:
 * 1) Hot Web-Bundle OTA ("Refresh Web Update") — checks on mount + every 5 min, 1-click apply & reload
 * 2) Auto-managed Python RapidOCR Sidecar status dot + 1-click restart
 */
export default function DesktopOtaSidecarPills() {
  const [otaInfo, setOtaInfo] = useState(null);
  const [otaBusy, setOtaBusy] = useState(false);
  const [sidecar, setSidecar] = useState(null);
  const [sidecarBusy, setSidecarBusy] = useState(false);

  const checkOta = useCallback(async () => {
    const inv = getTauriInvoke();
    try {
      const res = inv
        ? await inv('ota_check_web_update')
        : await fetch('http://127.0.0.1:3030/api/ota/check', { method: 'POST' }).then((r) => r.json());
      if (res) setOtaInfo(res);
    } catch {
      // Offline scrims silently keep current bundle
    }
  }, []);

  const pollSidecar = useCallback(async () => {
    const inv = getTauriInvoke();
    try {
      const res = inv
        ? await inv('get_sidecar_status')
        : await fetch('http://127.0.0.1:3030/api/sidecar/status').then((r) => r.json());
      if (res) setSidecar(res);
    } catch {
      setSidecar({ running: false, healthy: false });
    }
  }, []);

  useEffect(() => {
    if (!isDesktopEnv()) return undefined;
    checkOta();
    pollSidecar();
    const otaTimer = window.setInterval(checkOta, 5 * 60 * 1000);
    const sidecarTimer = window.setInterval(pollSidecar, 15 * 1000);
    return () => {
      window.clearInterval(otaTimer);
      window.clearInterval(sidecarTimer);
    };
  }, [checkOta, pollSidecar]);

  if (!isDesktopEnv()) return null;

  const handleApplyOrCheck = async () => {
    const inv = getTauriInvoke();
    setOtaBusy(true);
    try {
      if (otaInfo?.updateAvailable) {
        if (inv) {
          await inv('ota_apply_web_update');
        } else {
          const r = await fetch('http://127.0.0.1:3030/api/ota/apply', { method: 'POST' });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
        }
        window.location.reload();
        return;
      }
      await checkOta();
    } catch (err) {
      setOtaInfo((prev) => ({
        ...(prev || {}),
        updateAvailable: false,
        message: err?.message || String(err || 'OTA gagal'),
      }));
    } finally {
      setOtaBusy(false);
    }
  };

  const handleRestartSidecar = async () => {
    const inv = getTauriInvoke();
    setSidecarBusy(true);
    try {
      const res = inv
        ? await inv('restart_sidecar')
        : await fetch('http://127.0.0.1:3030/api/sidecar/restart', { method: 'POST' }).then((r) => r.json());
      if (res) setSidecar(res);
    } catch {
      await pollSidecar();
    } finally {
      setSidecarBusy(false);
    }
  };

  const hasWebUpdate = Boolean(otaInfo?.updateAvailable);
  const sidecarOk = Boolean(sidecar?.healthy);

  return (
    <>
      <button
        type="button"
        disabled={sidecarBusy}
        onClick={handleRestartSidecar}
        title={
          sidecarOk
            ? `RapidOCR Sidecar aktif (${sidecar?.url || ':4178'}) — klik untuk restart`
            : sidecar?.lastError || 'RapidOCR Sidecar offline — klik untuk hidupkan semula'
        }
        aria-label="Status & restart RapidOCR Sidecar"
        className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-white/[0.10] hover:border-white/[0.24] bg-white/[0.02] hover:bg-white/[0.06] text-[11px] font-semibold text-zinc-300 transition cursor-pointer disabled:opacity-50"
      >
        <span
          className={`w-2 h-2 rounded-full ${
            sidecarBusy ? 'bg-amber-400 animate-pulse' : sidecarOk ? 'bg-emerald-400' : 'bg-rose-400'
          }`}
        />
        <span>IGN AI</span>
      </button>

      <button
        type="button"
        disabled={otaBusy}
        onClick={handleApplyOrCheck}
        title={otaInfo?.message || 'Semak & tarik kemaskini Web OTA pantas (~1–2s)'}
        aria-label="Refresh Web Update"
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer disabled:opacity-60 ${
          hasWebUpdate
            ? 'bg-[#D7FF00] hover:bg-[#e5ff47] border-[#D7FF00] text-zinc-950 font-black'
            : 'border-white/[0.10] hover:border-white/[0.24] bg-white/[0.02] hover:bg-white/[0.06] text-zinc-300 hover:text-white'
        }`}
      >
        <RefreshCw className={`w-3.5 h-3.5 ${otaBusy ? 'animate-spin' : ''}`} />
        <span className="hidden md:inline">
          {hasWebUpdate ? 'Refresh Web Update' : 'Web OTA'}
        </span>
      </button>
    </>
  );
}
