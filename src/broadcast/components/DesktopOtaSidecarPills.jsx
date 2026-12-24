import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

function getTauriInvoke() {
  if (typeof window === 'undefined') return null;
  return window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke || null;
}

function isDesktopEnv() {
  return (
    typeof window !== 'undefined' &&
    Boolean(
      window.__SCRIMHUB_DESKTOP__ ||
        window.__TAURI__ ||
        window.__TAURI_INTERNALS__ ||
        (window.location.hostname === '127.0.0.1' && window.location.port === '3030')
    )
  );
}

async function otaCall(cmd, httpPath, method = 'GET') {
  const inv = getTauriInvoke();
  if (inv) {
    try {
      return await inv(cmd);
    } catch {
      // Fallback straight to loopback Axum API if Tauri IPC ACL blocks remote origin
    }
  }
  const r = await fetch(`http://127.0.0.1:3030${httpPath}`, { method });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    throw new Error(data?.error || `HTTP ${r.status}`);
  }
  return data;
}

/**
 * Compact header pills for Desktop Shell only:
 * 1) Hot Web-Bundle OTA ("Refresh Web Update") — checks on mount + every 5 min, 1-click apply & reload
 * 2) Auto-managed Python RapidOCR Sidecar status dot + 1-click restart
 */
export default function DesktopOtaSidecarPills() {
  const [otaInfo, setOtaInfo] = useState(null);
  const [otaStatus, setOtaStatus] = useState(null);
  const [otaBusy, setOtaBusy] = useState(false);
  const [otaMsg, setOtaMsg] = useState('');
  const [sidecar, setSidecar] = useState(null);
  const [sidecarBusy, setSidecarBusy] = useState(false);
  const [sidecarOpen, setSidecarOpen] = useState(false);

  const checkOta = useCallback(async () => {
    try {
      const [statusRes, checkRes] = await Promise.all([
        otaCall('ota_get_state', '/api/ota/status', 'GET').catch(() => null),
        otaCall('ota_check_web_update', '/api/ota/check', 'POST').catch(() => null),
      ]);
      if (statusRes) setOtaStatus(statusRes);
      if (checkRes) setOtaInfo(checkRes);
    } catch {
      // Offline scrims silently keep current bundle
    }
  }, []);

  const pollSidecar = useCallback(async () => {
    try {
      const res = await otaCall('get_sidecar_status', '/api/sidecar/status', 'GET');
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
    setOtaBusy(true);
    setOtaMsg('Menyemak Web OTA…');
    try {
      if (otaInfo?.updateAvailable) {
        setOtaMsg(`Memuat turun ${otaInfo?.manifest?.version || 'kemaskini'}…`);
        await otaCall('ota_apply_web_update', '/api/ota/apply', 'POST');
        setOtaMsg('Siap — memuat semula…');
        window.location.reload();
        return;
      }
      const res = await otaCall('ota_check_web_update', '/api/ota/check', 'POST');
      if (res) {
        setOtaInfo(res);
        setOtaMsg(res.message || (res.updateAvailable ? 'Kemaskini Web OTA tersedia — klik lagi untuk pasang.' : 'Web UI sudah terkini.'));
      } else {
        setOtaMsg('Tiada respons dari pelayan OTA.');
      }
    } catch (err) {
      const m = err?.message || String(err || 'OTA gagal');
      setOtaInfo((prev) => ({
        ...(prev || {}),
        updateAvailable: false,
        message: m,
      }));
      setOtaMsg(m);
    } finally {
      setOtaBusy(false);
      window.setTimeout(() => setOtaMsg(''), 5000);
    }
  };

  const handleRestartSidecar = async () => {
    setSidecarBusy(true);
    try {
      const res = await otaCall('restart_sidecar', '/api/sidecar/restart', 'POST');
      if (res) setSidecar(res);
    } catch {
      await pollSidecar();
    } finally {
      setSidecarBusy(false);
    }
  };

  const hasWebUpdate = Boolean(otaInfo?.updateAvailable);
  const exeVer = otaStatus?.currentExeVersion || otaInfo?.currentExeVersion || '';
  const bundleVer = (otaStatus?.state?.activeBundleVersion || otaStatus?.activeBundleVersion || otaInfo?.activeBundleVersion || '').replace(/^commit-/, '');
  const versionBadge = exeVer ? `v${exeVer}${bundleVer ? ` · ${bundleVer}` : ''}` : bundleVer;
  const sidecarOk = Boolean(sidecar?.healthy);
  const sidecarReason = sidecarOk
    ? `RapidOCR Sidecar aktif (${sidecar?.url || 'http://127.0.0.1:4178'})`
    : sidecar?.lastError ||
      (!sidecar?.pythonPath
        ? 'Python tidak ditemui di PC (pasang Python 3 + rapidocr_onnxruntime).'
        : 'Port 127.0.0.1:4178 tidak bertindak balas (semak sama ada rapidocr_onnxruntime dipasang).');

  return (
    <>
      {versionBadge && (
        <span
          title={`Desktop: ${exeVer ? `v${exeVer}` : '-'} | Web Bundle: ${bundleVer || 'embedded'}`}
          className="hidden lg:inline-flex items-center px-2 py-1 rounded-lg border border-white/[0.08] bg-white/[0.02] font-mono tabular-nums text-[10px] font-semibold text-zinc-400 select-text"
        >
          {versionBadge}
        </span>
      )}
      <div className="relative hidden sm:inline-flex">
        <button
          type="button"
          onClick={() => setSidecarOpen((v) => !v)}
          title={`${sidecarReason} — klik untuk lihat butiran / restart`}
          aria-label="Status & diagnostik RapidOCR Sidecar"
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-white/[0.10] hover:border-white/[0.24] bg-white/[0.02] hover:bg-white/[0.06] text-[11px] font-semibold text-zinc-300 transition cursor-pointer"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              sidecarBusy ? 'bg-amber-400 animate-pulse' : sidecarOk ? 'bg-emerald-400' : 'bg-rose-400'
            }`}
          />
          <span>IGN AI</span>
        </button>
        {sidecarOpen && (
          <div className="absolute right-0 top-full mt-2 w-72 z-50 rounded-xl bg-[#11131A]/95 backdrop-blur-md border border-white/15 p-3 shadow-2xl text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">RapidOCR Sidecar (:4178)</span>
              <button
                type="button"
                onClick={() => setSidecarOpen(false)}
                className="text-zinc-500 hover:text-white px-1 cursor-pointer"
                aria-label="Tutup"
              >
                ×
              </button>
            </div>
            <div className={sidecarOk ? 'text-emerald-300' : 'text-rose-300'}>
              {sidecarReason}
            </div>
            <div className="text-[10px] font-mono text-zinc-400 space-y-0.5 break-all">
              <div>Python: {sidecar?.pythonPath || 'tiada'}</div>
              <div>Script: {sidecar?.scriptPath || 'tiada'}</div>
              <div>PID: {sidecar?.pid ?? '-'}</div>
            </div>
            <button
              type="button"
              disabled={sidecarBusy}
              onClick={handleRestartSidecar}
              className="w-full h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
            >
              {sidecarBusy ? 'Memulakan semula…' : 'Restart Sidecar'}
            </button>
          </div>
        )}
      </div>

      <div className="relative inline-flex">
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
        {otaMsg && (
          <div className="absolute right-0 top-full mt-2 w-64 z-50 rounded-xl bg-[#11131A]/95 backdrop-blur-md border border-white/15 px-3 py-2 shadow-2xl text-[11px] font-medium text-zinc-200">
            {otaMsg}
          </div>
        )}
      </div>
    </>
  );
}
