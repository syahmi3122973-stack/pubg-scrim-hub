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
      'X-Craft-Doc-Name, X-Craft-Artboard-Name, X-Craft-Sidebar-Width-Px, X-Craft-Divider-Hex, X-Craft-Mode, X-Craft-Meta-Json',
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

function extractArtboardMeta(abNode, abRect) {
  const [ax, ay, aw, ah] = abRect || [0, 0, 2560, 1440];
  const meta = {
    showTab: undefined,
    tabText: undefined,
    tabFont: undefined,
    tabBounds: null,
    tabBgBounds: null,
    matchTimes: {},
  };
  let foundRecapText = false;
  let foundRecapBg = false;

  const walk = (node, parentVisible = true) => {
    if (!node) return;
    const vis = parentVisible && node.visible !== false && Number(node.opacity ?? 1) > 0.02;
    const name = String(node.name || '').trim();
    const bounds = Array.isArray(node.bounds) && node.bounds.length === 4 ? node.bounds : null;
    const relBounds = bounds
      ? [bounds[0] - ax, bounds[1] - ay, bounds[2], bounds[3]]
      : null;

    if (node.kind === 'Shape' && /recap\s*badge\s*bg/i.test(name)) {
      foundRecapBg = true;
      meta.showTab = vis;
      if (relBounds && relBounds[2] > 20 && relBounds[3] > 20) {
        meta.tabBgBounds = relBounds;
      }
    } else if (node.kind === 'Type' && /recap\s*text/i.test(name)) {
      foundRecapText = true;
      const rawTxt = String(node.text?.text ?? '').trim();
      meta.tabText = vis ? rawTxt : '';
      if (node.text?.font) meta.tabFont = String(node.text.font).trim();
      if (relBounds && relBounds[2] > 4 && relBounds[3] > 4) {
        meta.tabBounds = relBounds;
      }
    } else if (node.kind === 'Type') {
      const mTime = name.match(/^M(\d+)\s*-\s*Time$/i);
      if (mTime) {
        const idx = Math.max(0, Number(mTime[1]) - 1);
        const rawTime = String(node.text?.text ?? '').trim();
        meta.matchTimes[String(idx)] = vis ? rawTime : '';
      }
    }

    for (const ch of node.children || []) walk(ch, vis);
  };
  walk(abNode, true);

  if (foundRecapBg && meta.showTab === false) {
    meta.tabText = '';
  } else if (!foundRecapText) {
    // Text layer deleted in PhotoCraft -> clear text cleanly in ScrimHub
    meta.tabText = '';
  }
  // Keep bounds clipped within artboard size
  const clampBox = (b) => {
    if (!b) return null;
    const x0 = Math.max(0, Math.min(aw - 1, Math.round(b[0])));
    const y0 = Math.max(0, Math.min(ah - 1, Math.round(b[1])));
    const x1 = Math.max(x0 + 1, Math.min(aw, Math.round(b[0] + b[2])));
    const y1 = Math.max(y0 + 1, Math.min(ah, Math.round(b[1] + b[3])));
    return [x0, y0, x1, y1];
  };
  meta.tabBounds = clampBox(meta.tabBounds);
  meta.tabBgBounds = clampBox(meta.tabBgBounds);
  return meta;
}

async function cropArtboardWithPython({ fullPath, outPath, rect, mode, artMeta }) {
  const [rx, ry, rw, rh] = rect;
  const py = `
from PIL import Image
import numpy as np, json, sys
im = Image.open(sys.argv[1]).convert('RGBA')
rx, ry, rw, rh = map(int, sys.argv[2:6])
mode = sys.argv[6]
out_path = sys.argv[7]
art_meta = json.loads(sys.argv[8]) if len(sys.argv) > 8 and sys.argv[8] else {}
ab = im.crop((rx, ry, rx + rw, ry + rh))
meta = {"sidebarWidthPx": 359, "dividerHex": "#3346FF", "tabColor1": None, "recapPixelVisible": None}
arr = np.array(ab)
if mode in ('sidebar', 'art+text'):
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

if mode == 'art+text':
    bg_box = art_meta.get("tabBgBounds")
    txt_box = art_meta.get("tabBounds")
    if bg_box:
        bx0, by0, bx1, by1 = bg_box
        bw, bh = max(1, bx1 - bx0), max(1, by1 - by0)
        # Sample badge fill from clean outer margin strips (left + top/bottom bands), never hitting centered text
        s_left = arr[by0 + int(bh * 0.12):by1 - int(bh * 0.12), bx0 + 6:bx0 + max(10, int(bw * 0.09)), :]
        s_top = arr[by0 + 6:by0 + max(10, int(bh * 0.14)), bx0 + int(bw * 0.08):bx1 - int(bw * 0.25), :]
        s_bot = arr[by1 - max(10, int(bh * 0.14)):by1 - 6, bx0 + int(bw * 0.08):bx1 - int(bw * 0.25), :]
        samples = np.concatenate([s_left.reshape(-1, 4), s_top.reshape(-1, 4), s_bot.reshape(-1, 4)], axis=0)
        opaque = samples[samples[:, 3] > 200][:, :3]
        if len(opaque) > 0:
            med = np.median(opaque, axis=0)
            meta["tabColor1"] = f"#{int(round(med[0])):02X}{int(round(med[1])):02X}{int(round(med[2])):02X}"
            # Verify RECAP text is ACTUALLY rendered (guards against stale PhotoCraft visible metadata)
            tbox = txt_box or [bx0 + int(bw * 0.12), by0 + int(bh * 0.18), bx1 - int(bw * 0.28), by1 - int(bh * 0.18)]
            tx0, ty0, tx1, ty1 = tbox
            tpatch = arr[ty0:ty1, tx0:tx1, :]
            topaque = tpatch[tpatch[:, :, 3] > 180][:, :3].astype(np.float32)
            if len(topaque) > 0:
                diff = np.max(np.abs(topaque - med.astype(np.float32)), axis=1)
                ratio = float((diff > 70.0).mean())
                meta["recapPixelVisible"] = ratio >= 0.025
print(json.dumps(meta))
`;
  const { stdout } = await execFileAsync(
    'python',
    [
      '-c',
      py,
      fullPath,
      String(rx),
      String(ry),
      String(rw),
      String(rh),
      mode,
      outPath,
      JSON.stringify(artMeta || {}),
    ],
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
      const mode =
        body.mode === 'full'
          ? 'full'
          : body.mode === 'art+text'
          ? 'art+text'
          : 'sidebar';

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
      const absOut = path.join(outDir, mode === 'full' ? 'artboard-full.webp' : 'artboard4-sidebar.webp');

      await callPhotoCraftRpc('app.save', { path: relFull });
      if (!fs.existsSync(absFull)) {
        throw new Error(`Fail export tidak ditemui di ${absFull}`);
      }

      const rect = getArtboardRect(matchedAb) || [0, 0, Number(docState?.width) || 1920, Number(docState?.height) || 1080];
      const artboardName = matchedAb?.name || docName;
      const artMeta = mode === 'art+text' && matchedAb ? extractArtboardMeta(matchedAb, rect) : null;

      let outBuf;
      let contentType = 'image/webp';
      let meta = { sidebarWidthPx: 359, dividerHex: '#3346FF' };

      try {
        meta = await cropArtboardWithPython({ fullPath: absFull, outPath: absOut, rect, mode, artMeta });
        outBuf = fs.readFileSync(absOut);
      } catch {
        // Fallback if Python Pillow is unavailable
        outBuf = fs.readFileSync(absFull);
        contentType = 'image/png';
      }

      let syncPayload = null;
      if (mode === 'art+text' && artMeta) {
        const recapVisibleByPixel = meta?.recapPixelVisible;
        const effectiveTabText =
          recapVisibleByPixel === false ? '' : String(artMeta.tabText ?? '');
        syncPayload = {
          showTab: artMeta.showTab,
          tabText: effectiveTabText,
          tabFont: artMeta.tabFont || undefined,
          tabColor1: /^#[0-9a-f]{6}$/i.test(String(meta?.tabColor1 || ''))
            ? meta.tabColor1
            : undefined,
          matchTimes: artMeta.matchTimes || {},
        };
      }

      const respHeaders = {
        'Content-Type': contentType,
        'Content-Length': outBuf.byteLength,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers':
          'X-Craft-Doc-Name, X-Craft-Artboard-Name, X-Craft-Sidebar-Width-Px, X-Craft-Divider-Hex, X-Craft-Mode, X-Craft-Meta-Json',
        'X-Craft-Doc-Name': encodeURIComponent(docName),
        'X-Craft-Artboard-Name': encodeURIComponent(artboardName),
        'X-Craft-Sidebar-Width-Px': String(meta.sidebarWidthPx || 359),
        'X-Craft-Divider-Hex': String(meta.dividerHex || '#3346FF'),
        'X-Craft-Mode': mode,
        'Cache-Control': 'no-store',
      };
      if (syncPayload) {
        respHeaders['X-Craft-Meta-Json'] = encodeURIComponent(JSON.stringify(syncPayload));
      }
      res.writeHead(200, respHeaders);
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
