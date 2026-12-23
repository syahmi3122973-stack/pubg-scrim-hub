import React, { useCallback, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Play,
  Send,
  XCircle,
} from 'lucide-react';
import { fireBroadcastDummyTick, runDesktopDiagnostics } from '../api/localSocket';

const STATUS_STYLE = {
  PASS: {
    card: 'bg-emerald-950/20 border-emerald-500/40',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45',
    Icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  WARN: {
    card: 'bg-amber-950/20 border-amber-500/40',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/45',
    Icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  FAIL: {
    card: 'bg-rose-950/25 border-rose-500/45',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
    Icon: XCircle,
    iconColor: 'text-rose-400',
  },
};

export default function DiagnosticsPanel() {
  const [report, setReport] = useState(null);
  const [running, setRunning] = useState(false);
  const [firing, setFiring] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleRun = useCallback(async () => {
    setRunning(true);
    setError('');
    setNotice('');
    try {
      const res = await runDesktopDiagnostics();
      setReport(res);
      setNotice(`Self-Test selesai: ${res.overall} (${res.totalLatencyMs}ms)`);
    } catch (err) {
      setError(err?.message || 'Gagal menjalankan diagnostics');
    } finally {
      setRunning(false);
    }
  }, []);

  const handleDummyTick = useCallback(async () => {
    setFiring(true);
    setError('');
    try {
      const tick = await fireBroadcastDummyTick();
      setNotice(`Dummy tick #${tick?.seq ?? '?'} dihantar ke OBS (/overlay) & Tablet (/deck)`);
    } catch (err) {
      setError(err?.message || 'Gagal menghantar dummy tick');
    } finally {
      setFiring(false);
    }
  }, []);

  const overallStyle = report ? STATUS_STYLE[report.overall] || STATUS_STYLE.WARN : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#08090D] text-zinc-100 overflow-hidden">
      <header className="px-4 py-3 bg-[#0D0E14] border-b border-white/10 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#CCFF00]/15 border border-[#CCFF00]/40 flex items-center justify-center text-[#CCFF00]">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white leading-tight">
              Broadcast Engine Self-Test
            </h1>
            <p className="text-[11px] font-mono text-zinc-400">
              SQLite · Axum :3030 WS · xcap Capture · ADB · tract-onnx · Physics &amp; Pause/Resume
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="min-h-[40px] px-4 rounded-lg bg-[#CCFF00] hover:bg-[#e2ff5c] text-zinc-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? 'Menguji...' : 'Run Engine Self-Test'}</span>
          </button>

          <button
            type="button"
            disabled={firing}
            onClick={handleDummyTick}
            className="min-h-[40px] px-4 rounded-lg bg-[#161925] hover:bg-[#1E2334] border border-white/15 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-[#CCFF00]" />
            <span>{firing ? 'Menghantar...' : 'Fire Dummy Tick to OBS'}</span>
          </button>
        </div>
      </header>

      {(error || notice) && (
        <div
          className={`px-4 py-2 text-xs font-mono border-b shrink-0 ${
            error
              ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
              : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-300'
          }`}
        >
          {error || notice}
        </div>
      )}

      <main className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {report && overallStyle && (
          <div
            className={`rounded-2xl border p-4 flex items-center justify-between gap-3 flex-wrap ${overallStyle.card}`}
          >
            <div className="flex items-center gap-3">
              <overallStyle.Icon className={`w-6 h-6 ${overallStyle.iconColor}`} />
              <div>
                <div className="text-sm font-extrabold text-white">
                  Overall Status: {report.overall}
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  {report.checks.length} semakan selesai · Jumlah masa {report.totalLatencyMs} ms
                </div>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full border font-mono text-xs font-bold ${overallStyle.badge}`}
            >
              {report.overall}
            </span>
          </div>
        )}

        {!report ? (
          <div className="rounded-2xl bg-[#0D0E14] border border-white/10 p-8 text-center space-y-2">
            <Activity className="w-8 h-8 text-[#CCFF00] mx-auto opacity-80" />
            <p className="text-sm font-bold text-white">
              Sedia untuk menguji semua 6 subsistem ScrimHub Desktop
            </p>
            <p className="text-xs font-mono text-zinc-400 max-w-xl mx-auto">
              Tekan &ldquo;Run Engine Self-Test&rdquo; untuk mengesahkan SQLite 10 jadual, Axum :3030 WS loopback, xcap, ADB, ONNX runtime, dan Physics/Pause-Resume (menggunakan match sementara __diag_test__ yang dibersihkan automatik).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {report.checks.map((item) => {
              const st = STATUS_STYLE[item.status] || STATUS_STYLE.WARN;
              const Icon = st.Icon;
              return (
                <article
                  key={item.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${st.card}`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${st.iconColor}`} />
                        <h2 className="text-xs font-bold text-white truncate">{item.title}</h2>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full border font-mono text-[10px] font-bold shrink-0 ${st.badge}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-zinc-100">{item.summary}</p>
                    <p className="text-[11px] font-mono text-zinc-400 break-all">{item.detail}</p>
                  </div>
                  <div className="text-[10px] font-mono text-zinc-500 pt-2 border-t border-white/10 tabular-nums">
                    Latency: {item.latencyMs} ms
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
