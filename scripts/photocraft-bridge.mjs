import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.SCRIMHUB_CRAFT_PORT || 4179);
const HOST = '127.0.0.1';
const CRAFT_HOST = '127.0.0.1';
const CRAFT_PORT = Number(process.env.SCRIMHUB_CRAFT_TCP_PORT || 7878);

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
    'Access-Control-Expose-Headers': 'X-Craft-Doc-Name, X-Craft-Export-Path',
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
function callPhotoCraftRpc(method, params = {}, timeoutMs = 15000) {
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
      // PhotoCraft JSON-lines control protocol requires an initial `auth` frame on each connection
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

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers': 'X-Craft-Doc-Name, X-Craft-Export-Path',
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
      tokenPath: tokenFoundLabel(tokenPath),
      writeRoot: WRITE_ROOT,
    });
    return;
  }

  if (req.method === 'GET' && urlObj.pathname === '/docs') {
    try {
      const info = await callPhotoCraftRpc('ui.inspect', {});
      sendJson(res, 200, { ok: true, info });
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
        error: 'PhotoCraft Live MCP belum dibuka (port 7878 offline). Buka shortcut "PhotoCraft Live MCP" di Desktop.',
      });
      return;
    }

    try {
      const outDir = path.join(WRITE_ROOT, 'scrimhub-craft-sync');
      fs.mkdirSync(outDir, { recursive: true });
      const relPath = 'scrimhub-craft-sync/latest-craft.png';
      const absPath = path.join(WRITE_ROOT, relPath);

      let docName = String(body.docName || '').trim();
      if (!docName) {
        try {
          const uiInfo = await callPhotoCraftRpc('ui.inspect', {});
          docName = String(uiInfo?.activeDocument?.name || uiInfo?.document?.name || uiInfo?.name || 'artboard');
        } catch {
          docName = 'artboard';
        }
      }

      // Ask PhotoCraft desktop to export active document as full-res transparent PNG
      await callPhotoCraftRpc('doc.export', { path: relPath });

      if (!fs.existsSync(absPath)) {
        throw new Error(`Fail export tidak ditemui di ${absPath}`);
      }
      const pngBuf = fs.readFileSync(absPath);
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': pngBuf.byteLength,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'X-Craft-Doc-Name, X-Craft-Export-Path',
        'X-Craft-Doc-Name': encodeURIComponent(docName),
        'X-Craft-Export-Path': encodeURIComponent(relPath),
        'Cache-Control': 'no-store',
      });
      res.end(pngBuf);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

function tokenFoundLabel(p) {
  return p ? path.basename(p) : '';
}

server.listen(PORT, HOST, () => {
  const { token } = readControlToken();
  console.log(
    `[ScrimHub Craft Bridge] Aktif di http://${HOST}:${PORT} -> PhotoCraft ${CRAFT_HOST}:${CRAFT_PORT} (Token: ${
      token ? 'OK' : 'TIADA'
    }, WriteRoot: ${WRITE_ROOT})`
  );
});
