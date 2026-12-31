import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.SCRIMHUB_ADB_PORT || 4178);
const HOST = '127.0.0.1';

const CANDIDATE_ADB_PATHS = [
  process.env.SCRIMHUB_ADB_PATH,
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe') : '',
  'D:\\TxGameAssistant\\ui\\adb.exe',
  'C:\\Program Files\\TxGameAssistant\\ui\\adb.exe',
  'C:\\Program Files (x86)\\TxGameAssistant\\ui\\adb.exe',
  'C:\\Program Files\\BlueStacks_nxt\\HD-Adb.exe',
  'adb',
].filter(Boolean);

function resolveAdbBinary() {
  for (const candidate of CANDIDATE_ADB_PATHS) {
    if (candidate === 'adb') return candidate;
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // ignore access errors
    }
  }
  return 'adb';
}

const adbSizeCache = new Map();

async function runAdb(args, timeout = 6000) {
  const bin = resolveAdbBinary();
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, { timeout, windowsHide: true });
    return { ok: true, bin, stdout: String(stdout || ''), stderr: String(stderr || '') };
  } catch (err) {
    return {
      ok: false,
      bin,
      stdout: String(err?.stdout || ''),
      stderr: String(err?.stderr || err?.message || 'ADB command failed'),
    };
  }
}

function parseAdbDevices(rawStdout) {
  const devices = [];
  for (const line of String(rawStdout || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('List of devices')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2) {
      const modelPart = parts.find((p) => p.startsWith('model:'));
      const model = modelPart ? modelPart.slice(6) : '';
      devices.push({ serial: parts[0], state: parts[1], model });
    }
  }
  return devices;
}

const COMMON_ADB_PORTS = [5555, 5556, 5565, 5575, 5585, 5595, 62001, 62025, 7555, 16384];

async function getLandscapeResolution(serial) {
  if (adbSizeCache.has(serial)) return adbSizeCache.get(serial);
  const res = await runAdb(['-s', serial, 'shell', 'wm', 'size'], 4000);
  const m = (res.stdout || '').match(/(\d{3,4})\s*x\s*(\d{3,4})/g);
  let w = 1280;
  let h = 720;
  if (m && m.length > 0) {
    const last = m[m.length - 1].match(/(\d{3,4})\s*x\s*(\d{3,4})/);
    if (last) {
      const a = Number(last[1]);
      const b = Number(last[2]);
      // PUBG Mobile Spectator HUD runs in landscape
      w = Math.max(a, b);
      h = Math.min(a, b);
    }
  }
  const size = { w, h };
  adbSizeCache.set(serial, size);
  return size;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 32_768) req.destroy();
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
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const p = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'GET' && (p === '/' || p === '/adb/status')) {
    let devOut = await runAdb(['devices', '-l'], 5000);
    let devices = parseAdbDevices(devOut.stdout);
    const online = devices.filter((d) => d.state === 'device');
    if (online.length === 0) {
      // Auto-probe all common GameLoop/BlueStacks/MSI/LDPlayer/Nox/MuMu local ports
      await Promise.all(
        COMMON_ADB_PORTS.map((port) => runAdb(['connect', `127.0.0.1:${port}`], 1500))
      );
      devOut = await runAdb(['devices', '-l'], 5000);
      devices = parseAdbDevices(devOut.stdout);
    }
    const onlineDevices = devices.filter((d) => d.state === 'device');
    sendJson(res, 200, {
      ok: devOut.ok,
      service: 'scrimhub-adb-bridge',
      port: PORT,
      adbPath: devOut.bin,
      devices,
      preferredSerial: onlineDevices[0]?.serial || '',
      error: devOut.ok ? '' : devOut.stderr,
    });
    return;
  }

  if (req.method === 'POST' && p === '/adb/connect') {
    const body = await readJsonBody(req);
    const target = String(body.target || '127.0.0.1:5555').trim();
    const conn = await runAdb(['connect', target], 5000);
    const devOut = await runAdb(['devices', '-l'], 5000);
    const devices = parseAdbDevices(devOut.stdout);
    const onlineDevices = devices.filter((d) => d.state === 'device');
    sendJson(res, 200, {
      ok: conn.ok && onlineDevices.length > 0,
      message: (conn.stdout || conn.stderr || '').trim(),
      devices,
      preferredSerial: onlineDevices[0]?.serial || '',
    });
    return;
  }

  if (req.method === 'POST' && p === '/adb/swipe') {
    const body = await readJsonBody(req);
    let serial = String(body.serial || '').trim();
    if (!serial) {
      const devOut = await runAdb(['devices'], 4000);
      const online = parseAdbDevices(devOut.stdout).filter((d) => d.state === 'device');
      serial = online[0]?.serial || '';
    }
    if (!serial) {
      sendJson(res, 400, { ok: false, error: 'Tiada peranti ADB aktif ditemui.' });
      return;
    }

    const { w, h } = await getLandscapeResolution(serial);
    const direction = body.direction === 'up' ? 'up' : 'down';
    const durationMs = Math.max(180, Math.min(1800, Number(body.durationMs) || 520));
    const xPct = Math.max(15, Math.min(85, Number(body.xPct) || 50)) / 100;
    const x = Math.round(w * xPct);
    // Allow fine micro-scrolls (e.g. 61->50% on Result screen) while keeping lowY >= highY + 4%
    const rawLow = Number(body.lowPct) || 74;
    const rawHigh = Number(body.highPct) || 26;
    const lowPctVal = Math.max(40, Math.min(92, rawLow));
    const highPctVal = Math.max(12, Math.min(lowPctVal - 4, rawHigh));
    const lowY = Math.round(h * (lowPctVal / 100));
    const highY = Math.round(h * (highPctVal / 100));
    const y1 = direction === 'down' ? lowY : highY;
    const y2 = direction === 'down' ? highY : lowY;

    let swipeRes = await runAdb(
      ['-s', serial, 'shell', 'input', 'swipe', String(x), String(y1), String(x), String(y2), String(durationMs)],
      5000
    );
    if (!swipeRes.ok && /closed|offline|not found|device/i.test(swipeRes.stderr)) {
      if (serial.includes(':')) {
        await runAdb(['connect', serial], 3000);
      } else {
        await runAdb(['reconnect', 'offline'], 2500);
      }
      swipeRes = await runAdb(
        ['-s', serial, 'shell', 'input', 'swipe', String(x), String(y1), String(x), String(y2), String(durationMs)],
        5000
      );
    }
    if (!swipeRes.ok) {
      adbSizeCache.delete(serial);
    }
    sendJson(res, swipeRes.ok ? 200 : 500, {
      ok: swipeRes.ok,
      serial,
      direction,
      coords: { x, y1, y2, w, h, durationMs },
      error: swipeRes.ok ? '' : swipeRes.stderr,
    });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[ScrimHub ADB Bridge] Aktif di http://${HOST}:${PORT} (ADB: ${resolveAdbBinary()})`);
});
