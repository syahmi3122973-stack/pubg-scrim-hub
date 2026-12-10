import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck, X } from 'lucide-react';

/**
 * Native top-layer modal dialog requesting a server-signed SVG CAPTCHA before AI OCR runs.
 */
export default function OcrCaptchaModal({
  isOpen,
  supabase,
  fileName = '',
  externalError = '',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const titleId = useId();
  const inputId = useId();
  const errorId = useId();

  const [challengeToken, setChallengeToken] = useState('');
  const [svgDataUrl, setSvgDataUrl] = useState('');
  const [answer, setAnswer] = useState('');
  const [localError, setLocalError] = useState('');
  const [isLoadingChallenge, setIsLoadingChallenge] = useState(false);

  const loadChallenge = useCallback(async () => {
    if (!supabase) return;
    setIsLoadingChallenge(true);
    setLocalError('');
    setAnswer('');
    try {
      const { data: sessionRes } = await supabase.auth.getSession();
      const accessToken = sessionRes?.session?.access_token;
      if (!accessToken) {
        setLocalError('Sesi log masuk tidak ditemui. Sila log masuk semula.');
        return;
      }
      const { data, error } = await supabase.functions.invoke('extract-scrim-standings', {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: { action: 'captcha_challenge' },
      });
      if (error || !data?.token || !data?.svgDataUrl) {
        setLocalError(data?.error || error?.message || 'Gagal memuat kod CAPTCHA. Cuba tekan Muat Semula.');
        return;
      }
      setChallengeToken(data.token);
      setSvgDataUrl(data.svgDataUrl);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } catch (err) {
      setLocalError(err?.message || 'Sambungan tergendala. Sila muat semula kod CAPTCHA.');
    } finally {
      setIsLoadingChallenge(false);
    }
  }, [supabase]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      loadChallenge();
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
      setAnswer('');
      setLocalError('');
    }
    return undefined;
  }, [isOpen, loadChallenge]);

  const displayedError = localError || externalError;

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = answer.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!challengeToken) {
      setLocalError('Kod CAPTCHA belum sedia. Tekan Muat Semula dahulu.');
      return;
    }
    if (cleaned.length < 4) {
      setLocalError('Masukkan 5 aksara kod pengesahan seperti dalam gambar.');
      inputRef.current?.focus();
      return;
    }
    onConfirm?.({ captchaToken: challengeToken, captchaAnswer: cleaned });
  };

  const handleCancelClick = () => {
    onCancel?.();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel?.();
      }}
      className="scrim-captcha-dialog m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-white/[0.14] bg-[#0B0B0F]/95 p-5 sm:p-6 text-white shadow-2xl"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#D7FF00]/12 border border-[#D7FF00]/30 flex items-center justify-center text-[#D7FF00] shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 id={titleId} className="text-base font-black tracking-tight text-white">
                Pengesahan Manusia
              </h1>
              <p className="text-[11px] text-zinc-400 leading-snug">
                Halang bot sebelum AI OCR memproses poster.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancelClick}
            aria-label="Tutup pengesahan CAPTCHA"
            className="min-w-[44px] min-h-[44px] -m-1.5 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {fileName && (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] text-zinc-300 truncate">
            Fail dipilih: <span className="font-semibold text-white">{fileName}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div className="flex items-center gap-2.5">
            <div className="flex-1 h-[80px] rounded-2xl border border-white/[0.12] bg-[#09090B] flex items-center justify-center overflow-hidden">
              {isLoadingChallenge ? (
                <span className="text-xs font-mono text-zinc-400 animate-pulse">
                  Menjana kod keselamatan...
                </span>
              ) : svgDataUrl ? (
                <img
                  src={svgDataUrl}
                  alt="Kod pengesahan CAPTCHA"
                  className="w-full h-full object-contain select-none pointer-events-none"
                  draggable={false}
                />
              ) : (
                <span className="text-xs text-zinc-500">Kod tiada</span>
              )}
            </div>
            <button
              type="button"
              onClick={loadChallenge}
              disabled={isLoadingChallenge}
              title="Muat semula kod CAPTCHA"
              aria-label="Muat semula kod CAPTCHA"
              className="min-w-[48px] h-[80px] rounded-2xl border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-zinc-200 flex flex-col items-center justify-center gap-1 transition disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingChallenge ? 'animate-spin text-[#D7FF00]' : ''}`} />
              <span className="text-[10px] font-semibold">Tukar</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={inputId} className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300">
              Taip 5 aksara di atas
            </label>
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                if (localError) setLocalError('');
              }}
              placeholder="CONTOH: A7K3M"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={6}
              aria-invalid={Boolean(displayedError)}
              aria-describedby={displayedError ? errorId : undefined}
              className="w-full min-h-[48px] rounded-2xl border border-white/[0.14] bg-black/70 px-4 text-center font-mono text-lg font-black tracking-[0.28em] text-[#D7FF00] placeholder:text-zinc-600 placeholder:text-xs placeholder:tracking-normal focus:outline-none focus:border-[#D7FF00]/70"
            />
          </div>

          {displayedError && (
            <p
              id={errorId}
              aria-live="polite"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 font-medium"
            >
              {displayedError}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCancelClick}
              className="flex-1 min-h-[44px] rounded-2xl border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-zinc-200 transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLoadingChallenge || !challengeToken}
              className="flex-[1.5] min-h-[44px] rounded-2xl bg-[#D7FF00] hover:bg-[#e1ff3d] text-xs font-black text-black shadow-lg shadow-[#D7FF00]/15 transition disabled:opacity-45 cursor-pointer"
            >
              Sahkan &amp; Scan AI
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
