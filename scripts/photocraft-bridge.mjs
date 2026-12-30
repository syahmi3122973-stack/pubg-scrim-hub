import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.SCRIMHUB_CRAFT_PORT || 4179);
const HOST = '127.0.0.1';
const CRAFT_HOST = '127.0.0.1';
const CRAFT_PORT = Number(process.env.SCRIMHUB_CRAFT_TCP_PORT || 7878);

const DEFAULT_ARTBOARD = 'Artboard 4 - Broadcast Overlay';

const TOKEN_CANDIDATES = [
  process.env.SCRIMHUB_CRAFT_TOKEN_FILE,
  path.join(os.homedir(), 'Documents', 'ArtCraft-MCP', 'photocraft-control.token'),
].filter(Boolean);

const WRITE_ROOT =
  process.env.SCRIMHUB_CRAFT_WRITE_ROOT ||
  path.join(os.homedir(), 'OneDrive', 'Desktop');

function readControlToken() {
  for (const p of TOKEN_CANDIDATES) {
    try {
      if (fs.existsSync(p)) {
        const t = fs.readFileSync(p, 'utf8').trim();
        if (t) return { token: t, path: p };
      }
    } catch {
      // ignore access errors
    }
  }
  return { token: '', path: '' };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Expose-Headers':
      'X-Craft-Doc-Name, X-Craft-Artboard-Name, X-Craft-Sidebar-Width-Px, X-Craft-Divider-Hex, X-Craft-Mode',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function probeTcp(host, port, timeoutMs = 900) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

let rpcSeq = 1;
function callPhotoCraftRpc(method, params = {}, timeoutMs = 25000) {
  const { token } = readControlToken();
  return new Promise((resolve, reject) => {
    const id = rpcSeq++;
    const sock = net.createConnection({ host: CRAFT_HOST, port: CRAFT_PORT });
    let buffer = '';
    let settled = false;

    const finish = (err, data) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      if (err) reject(err);
      else resolve(data);
    };

    sock.setTimeout(timeoutMs);
    sock.once('timeout', () => finish(new Error(`PhotoCraft timeout (${method})`)));
    sock.once('error', (err) => {
      finish(new Error(`Tidak dapat sambung ke PhotoCraft Live MCP (${CRAFT_HOST}:${CRAFT_PORT}): ${err.message}`));
    });
    sock.once('connect', () => {
      if (token) {
        sock.write(`${JSON.stringify({ id: 0, method: 'auth', params: { token } })}\n`);
      } else {
        sock.write(`${JSON.stringify({ id, method, params })}\n`);
      }
    });
    let authed = !token;
    sock.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let nlIdx;
      while ((nlIdx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nlIdx).trim();
        buffer = buffer.slice(nlIdx + 1);
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed.error || parsed.ok === false) {
            const msg =
              typeof parsed.error === 'string'
                ? parsed.error
                : parsed.error?.message || JSON.stringify(parsed.error || parsed);
            finish(new Error(`PhotoCraft: ${msg}`));
            return;
          }
          if (!authed && parsed.id === 0) {
            authed = true;
            sock.write(`${JSON.stringify({ id, method, params })}\n`);
            continue;
          }
          if (parsed.id === id) {
            finish(null, parsed.result ?? parsed);
            return;
          }
        } catch (err) {
          finish(new Error(`Jawapan PhotoCraft tidak sah: ${err.message}`));
          return;
        }
      }
    });
  });
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function getArtboardRect(l) {
  const r = l?.artboard?.rect || l?.bounds?.rect;
  return Array.isArray(r) && r.length === 4 ? r : null;
}

function findMatchingArtboard(layers = [], query = DEFAULT_ARTBOARD) {
  const q = String(query || DEFAULT_ARTBOARD).trim().toLowerCase();
  const candidates = (layers || []).filter((l) => {
    const r = getArtboardRect(l);
    return r && r[2] >= 400 && r[3] >= 300;
  });
  // 1. Exact or substring match
  const byName =
    candidates.find((l) => String(l.name || '').trim().toLowerCase() === q) ||
    candidates.find((l) => String(l.name || '').trim().toLowerCase().includes(q));
  if (byName) return byName;
  // 2. Fallback match for "artboard 4" / "broadcast overlay"
  return (
    candidates.find((l) => /artboard\s*4|broadcast\s*overlay/i.test(String(l.name || ''))) ||
    candidates[0] ||
    null
  );
}

async function cropArtboardWithPython({ fullPath, outPath, rect, mode }) {
  const [rx, ry, rw, rh] = rect;
  const py = `
from PIL import Image
import numpy as np, json, sys
im = Image.open(sys.argv[1]).convert('RGBA')
rx, ry, rw, rh = map(int, sys.argv[2:6])
mode = sys.argv[6]
out_path = sys.argv[7]
ab = im.crop((rx, ry, rx + rw, ry + rh))
meta = {"sidebarWidthPx": 359, "dividerHex": "#3346FF"}
if mode == 'sidebar':
    arr = np.array(ab)
    # Sample in upper transparent sky (y=8%) so the soldier's blue katana never tricks the divider scan
    x0, x1 = int(rw * 0.14), int(rw * 0.24)
    y_sample = int(rh * 0.08)
    row = arr[y_sample, x0:x1, :]
    blue_mask = (row[:,2] > 170) & (row[:,0] < 110) & (row[:,3] > 200)
    xs = np.where(blue_mask)[0]
    if len(xs) > 0:
        vx = x0 + int(xs[0])
        rgb = row[int(xs[0]), :3]
        meta["dividerHex"] = f"#{int(rgb[0]):02X}{int(rgb[1]):02X}{int(rgb[2]):02X}"
        meta["sidebarWidthPx"] = int(round(vx * (1920.0 / rw)))
    else:
        vx = int(round(rw * (359.0 / 1920.0)))
    sb = ab.crop((0, 0, max(100, vx), rh))
    sb.save(out_path, 'WEBP', quality=92)
else:
    ab.save(out_path, 'WEBP', quality=92)
print(json.dumps(meta))
`;
  const { stdout } = await execFileAsync(
    'python',
    ['-c', py, fullPath, String(rx), String(ry), String(rw), String(rh), mode, outPath],
    { timeout: 15000, windowsHide: true }
  );
  try {
    return JSON.parse(String(stdout || '{}').trim());
  } catch {
    return { sidebarWidthPx: 359, dividerHex: '#3346FF' };
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers':
        'X-Craft-Doc-Name, X-Craft-Artboard-Name, X-Craft-Sidebar-Width-Px, X-Craft-Divider-Hex, X-Craft-Mode',
    });
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'GET' && urlObj.pathname === '/health') {
    const online = await probeTcp(CRAFT_HOST, CRAFT_PORT);
    const { token, path: tokenPath } = readControlToken();
    sendJson(res, 200, {
      ok: true,
      photocraftOnline: online,
      craftPort: CRAFT_PORT,
      tokenFound: Boolean(token),
      tokenPath: tokenPath ? path.basename(tokenPath) : '',
      defaultArtboard: DEFAULT_ARTBOARD,
      writeRoot: WRITE_ROOT,
    });
    return;
  }

  if (req.method === 'GET' && urlObj.pathname === '/docs') {
    try {
      const info = await callPhotoCraftRpc('ui.inspect', {});
      const docs = info?.session?.documents || [];
      let artboards = [];
      if (docs.length > 0) {
        artboards = (info?.document?.layers || [])
          .filter((l) => Boolean(getArtboardRect(l)))
          .map((l) => ({ name: l.name, rect: getArtboardRect(l), visible: l.visible !== false }));
      }
      sendJson(res, 200, { ok: true, documents: docs, artboards, active: info?.session?.active ?? null });
    } catch (err) {
      sendJson(res, 502, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && urlObj.pathname === '/export') {
    const body = await readJsonBody(req);
    const online = await probeTcp(CRAFT_HOST, CRAFT_PORT);
    if (!online) {
      sendJson(res, 503, {
        ok: false,
        error: 'PhotoCraft Live MCP belum dibuka (port 7878 offline). Klik shortcut "ScrimHub Craft Bridge" di Desktop.',
      });
      return;
    }

    try {
      const artboardQuery = String(body.artboard || DEFAULT_ARTBOARD).trim() || DEFAULT_ARTBOARD;
      const mode = body.mode === 'full' ? 'full' : 'sidebar';

      const uiState = await callPhotoCraftRpc('ui.inspect', {});
      const docState = uiState?.document || null;
      if (!docState) {
        throw new Error('Tiada dokumen dibuka dalam PhotoCraft Live MCP.');
      }
      const docName = String(docState?.name || 'artboard');
      const matchedAb = findMatchingArtboard(docState?.layers || [], artboardQuery);

      const outDir = path.join(WRITE_ROOT, 'scrimhub-craft-sync');
      fs.mkdirSync(outDir, { recursive: true });
      const relFull = 'scrimhub-craft-sync/full-export.png';
      const absFull = path.join(WRITE_ROOT, relFull);
      const absOut = path.join(outDir, mode === 'sidebar' ? 'artboard4-sidebar.webp' : 'artboard-full.webp');

      await callPhotoCraftRpc('app.save', { path: relFull });
      if (!fs.existsSync(absFull)) {
        throw new Error(`Fail export tidak ditemui di ${absFull}`);
      }

      const rect = getArtboardRect(matchedAb) || [0, 0, Number(docState?.width) || 1920, Number(docState?.height) || 1080];
      const artboardName = matchedAb?.name || docName;

      let outBuf;
      let contentType = 'image/webp';
      let meta = { sidebarWidthPx: 359, dividerHex: '#3346FF' };

      try {
        meta = await cropArtboardWithPython({ fullPath: absFull, outPath: absOut, rect, mode });
        outBuf = fs.readFileSync(absOut);
      } catch {
        // Fallback if Python Pillow is unavailable
        outBuf = fs.readFileSync(absFull);
        contentType = 'image/png';
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': outBuf.byteLength,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers':
          'X-Craft-Doc-Name, X-Craft-Artboard-Name, X-Craft-Sidebar-Width-Px, X-Craft-Divider-Hex, X-Craft-Mode',
        'X-Craft-Doc-Name': encodeURIComponent(docName),
        'X-Craft-Artboard-Name': encodeURIComponent(artboardName),
        'X-Craft-Sidebar-Width-Px': String(meta.sidebarWidthPx || 359),
        'X-Craft-Divider-Hex': String(meta.dividerHex || '#3346FF'),
        'X-Craft-Mode': mode,
        'Cache-Control': 'no-store',
      });
      res.end(outBuf);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  const { token } = readControlToken();
  console.log(
    `[ScrimHub Craft Bridge] Aktif di http://${HOST}:${PORT} -> ${DEFAULT_ARTBOARD} (Token: ${
      token ? 'OK' : 'TIADA'
    }, WriteRoot: ${WRITE_ROOT})`
  );
});
