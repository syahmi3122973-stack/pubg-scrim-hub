import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const isDesktopShell =
  typeof window !== 'undefined' &&
  Boolean(
    window.__SCRIMHUB_DESKTOP__ ||
      window.__TAURI__ ||
      window.__TAURI_INTERNALS__ ||
      window.location.hostname === 'tauri.localhost'
  );

class RootErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch() {
    if (!isDesktopShell) return;
    const inv = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    if (inv) {
      inv('ota_rollback_web_update', { reason: 'ROOT_ERROR_BOUNDARY' })
        .then(() => window.location.reload())
        .catch(() => {});
    }
  }

  handleRecover = async () => {
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // ignore cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            background: '#08090D',
            color: '#F4F4F5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            fontFamily: "'Geist', system-ui, sans-serif",
          }}
        >
          <div
            style={{
              maxWidth: '460px',
              width: '100%',
              background: '#11131A',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '14px',
              padding: '20px',
            }}
          >
            <h1 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 8px' }}>
              Ralat Paparan Aplikasi
            </h1>
            <p
              style={{
                fontSize: '12px',
                color: '#A1A1AA',
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                wordBreak: 'break-word',
                margin: '0 0 16px',
              }}
            >
              {String(this.state.error?.message || this.state.error)}
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              style={{
                height: '38px',
                padding: '0 16px',
                borderRadius: '8px',
                border: 'none',
                background: '#D7FF00',
                color: '#09090B',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Bersihkan Cache &amp; Muat Semula
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

if (typeof window !== 'undefined') {
  window.__pwaInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__pwaInstallPrompt = e;
    window.dispatchEvent(new CustomEvent('scrimhub-pwa-installable'));
  });
  window.addEventListener('appinstalled', () => {
    window.__pwaInstallPrompt = null;
    window.dispatchEvent(new CustomEvent('scrimhub-pwa-installed'));
  });

  if (isDesktopShell) {
    // Confirm healthy boot to disarm the 10-second Web-OTA rollback watchdog
    const tauriInvoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    const confirmBoot = () => {
      const httpConfirm = () => fetch('http://127.0.0.1:3030/api/ota/confirm', { method: 'POST' }).catch(() => {});
      if (tauriInvoke) {
        tauriInvoke('ota_confirm_healthy').catch(httpConfirm);
      } else {
        httpConfirm();
      }
    };
    window.setTimeout(confirmBoot, 250);

    // Trigger immediate OTA rollback if a lazy-loaded JS chunk fails after initial boot
    let chunkRollbackSent = false;
    const maybeRollbackChunkErr = (msg) => {
      if (chunkRollbackSent) return;
      const text = String(msg || '');
      if (!/dynamically imported module|ChunkLoadError|Loading chunk \d+ failed/i.test(text)) return;
      chunkRollbackSent = true;
      if (tauriInvoke) {
        tauriInvoke('ota_rollback_web_update', { reason: 'DYNAMIC_CHUNK_ERROR' })
          .then(() => window.location.reload())
          .catch(() => {});
      } else {
        fetch('http://127.0.0.1:3030/api/ota/rollback', { method: 'POST' })
          .then(() => window.location.reload())
          .catch(() => {});
      }
    };
    window.addEventListener('error', (e) => maybeRollbackChunkErr(e?.message));
    window.addEventListener('unhandledrejection', (e) => maybeRollbackChunkErr(e?.reason?.message || e?.reason));

    // Always reload Desktop Studio when backend broadcasts FORCE_RELOAD over local WS
    try {
      const connectReloadWs = () => {
        const ws = new WebSocket('ws://127.0.0.1:3030/ws');
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg?.type === 'FORCE_RELOAD') window.location.reload();
          } catch {
            // ignore non-JSON frames
          }
        };
        ws.onclose = () => window.setTimeout(connectReloadWs, 5000);
      };
      connectReloadWs();
    } catch {
      // ignore if WS unavailable
    }

    // Desktop shell loads bundled local assets; never let a cached SW serve stale chunk hashes across updates
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
    if ('caches' in window) {
      window.caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((k) => k.startsWith('scrimhub-')).map((k) => window.caches.delete(k)))
        )
        .catch(() => {});
    }
  } else if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          const nextWorker = reg.installing;
          if (!nextWorker) return;
          nextWorker.addEventListener('statechange', () => {
            if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('scrimhub-app-update'));
            }
          });
        });
      }).catch(() => {});
    });
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
)
