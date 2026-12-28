// Live Capture Forensic Flight Recorder (RAM ring buffer + pure-JS STORE-ZIP + crash-safe Rust disk mirror).
// Zero external dependencies. Keeps high-priority REJECTED / ANOMALY / DISAGREE snapshots protected from eviction.

const MAX_EVENTS = 3000;
const MAX_FULL_FRAMES = 180;
const MAX_CARD_CROPS = 300;
const DEFAULT_COOLDOWN_MS = 800;

let activeGlobalForensicRecorder = null;

export function setActiveForensicRecorder(recorder) {
  activeGlobalForensicRecorder = recorder || null;
}

export function getActiveForensicRecorder() {
  return activeGlobalForensicRecorder;
}

/**
 * Lightweight bridge so Side Ranking sync (`OverlayMotionStudioView`) and PMGC Overlays
 * (`usePmgcBroadcastController` / `RemotePmgcOverlayLayer`) log directly into the active
 * Forensic Flight Recorder without prop drilling or extra React re-renders.
 */
export function recordGlobalForensicEvent(opts = {}) {
  const rec = activeGlobalForensicRecorder;
  if (!rec || !rec.enabled) return null;
  return rec.record({ captureSnapshot: false, ...opts });
}

function sanitizeToken(raw = '', fallback = 'item') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function makeSessionId(matchNo = 1, explicitId = '') {
  const clean = sanitizeToken(explicitId, '');
  if (clean) return clean;
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `live_m${Math.max(1, Number(matchNo) || 1)}_${ts}`;
}

function dataUrlToUint8Array(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

// Standard IEEE 802.3 CRC-32 table for pure-JS STORE-mode ZIP builder
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Pure-JS STORE-mode ZIP builder (no external npm package needed).
 * entries: Array<{ name: string, data: Uint8Array | string }>
 */
export function buildStoreZipBytes(entries = []) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    if (!entry?.name) continue;
    const nameBytes = encoder.encode(String(entry.name).replace(/^\/+/, ''));
    const dataBytes =
      entry.data instanceof Uint8Array
        ? entry.data
        : encoder.encode(typeof entry.data === 'string' ? entry.data : '');
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + filename)
    const lh = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(lh.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true); // version needed
    ldv.setUint16(6, 0x0800, true); // UTF-8 flag
    ldv.setUint16(8, 0, true); // STORE (0)
    ldv.setUint16(10, dosTime, true);
    ldv.setUint16(12, dosDate, true);
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, size, true);
    ldv.setUint32(22, size, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    // Central Directory Header (46 bytes + filename)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(ch.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, size, true);
    cdv.setUint32(24, size, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    localParts.push(lh, dataBytes);
    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, centralParts.length, true);
  edv.setUint16(10, centralParts.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

function captureFullFrameJpeg(canvas, quality = 0.68) {
  if (!canvas || !canvas.width || !canvas.height) return null;
  try {
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  }
}

function captureCardCropJpeg(canvas, rect, scratchCanvas, quality = 0.82) {
  if (!canvas || !canvas.width || !canvas.height || !rect) return null;
  const rx = Math.max(0, Math.floor(Number(rect.x) || 0) - 6);
  const ry = Math.max(0, Math.floor(Number(rect.y) || 0) - 6);
  const rw = Math.min(canvas.width - rx, Math.ceil(Number(rect.w) || 0) + 12);
  const rh = Math.min(canvas.height - ry, Math.ceil(Number(rect.h) || 0) + 12);
  if (rw < 12 || rh < 12) return null;
  try {
    const tmp = scratchCanvas || document.createElement('canvas');
    if (tmp.width !== rw) tmp.width = rw;
    if (tmp.height !== rh) tmp.height = rh;
    const ctx = tmp.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(canvas, rx, ry, rw, rh, 0, 0, rw, rh);
    return tmp.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  }
}

export class LiveForensicRecorder {
  constructor({ apiOrigin = 'http://127.0.0.1:3030', matchNo = 1, matchId = '' } = {}) {
    this.apiOrigin = apiOrigin;
    this.enabled = true;
    this.diskSyncEnabled = true;
    this.diskFolderPath = '';
    this.scratchCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this.reset({ matchNo, matchId });
  }

  reset({ matchNo = 1, matchId = '' } = {}) {
    this.matchNo = Math.max(1, Number(matchNo) || 1);
    this.matchId = makeSessionId(this.matchNo, matchId);
    this.startedAt = new Date().toISOString();
    this.seq = 0;
    this.events = [];
    this.frames = new Map(); // filename -> { dataUrl, priority, seq }
    this.crops = new Map(); // filename -> { dataUrl, priority, seq }
    this.cooldowns = new Map(); // key -> tsMs
    this.categoryCounts = {};
    this.actionCounts = {};
    this.reasonCounts = {};
    this.lastFrameKey = '';
    this.lastFrameFile = '';
    this.lastFrameAt = 0;
    this.diskSavedCount = 0;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  _evictIfNeeded(map, maxSize) {
    if (map.size < maxSize) return;
    // Prefer evicting oldest 'normal' entries first so 'high' REJECTED/ANOMALY evidence stays intact
    let victimKey = null;
    for (const [k, v] of map.entries()) {
      if (v.priority !== 'high') {
        victimKey = k;
        break;
      }
    }
    if (!victimKey) {
      victimKey = map.keys().next().value;
    }
    if (victimKey) map.delete(victimKey);
  }

  record({
    category = 'INFO',
    action = 'EVENT',
    reasonCode = '',
    priority = 'normal', // 'high' | 'normal' | 'low'
    slot = null,
    teamName = '',
    before = null,
    after = null,
    message = '',
    details = null,
    sweepSeq = null,
    simNowMs = null,
    source = '',
    canvas = null,
    cardRect = null,
    captureSnapshot = false,
    cooldownMs = DEFAULT_COOLDOWN_MS,
  } = {}) {
    if (!this.enabled) return null;
    const nowMs = Date.now();
    this.seq += 1;
    const seqStr = String(this.seq).padStart(4, '0');
    const cat = String(category || 'INFO').toUpperCase();
    const act = String(action || 'EVENT').toUpperCase();
    const rc = String(reasonCode || '').toUpperCase();

    this.categoryCounts[cat] = (this.categoryCounts[cat] || 0) + 1;
    this.actionCounts[act] = (this.actionCounts[act] || 0) + 1;
    if (rc) this.reasonCounts[rc] = (this.reasonCounts[rc] || 0) + 1;

    let frameFile = '';
    let frameDataUrl = null;
    let cropFile = '';
    let cropDataUrl = null;

    const srcNorm = String(source || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const srcTag = srcNorm ? `src${srcNorm}` : '';
    if (captureSnapshot && canvas && canvas.width > 0 && canvas.height > 0) {
      const cdKey = `${srcTag || 'all'}:${slot ?? 'global'}:${rc || action}`;
      const lastCd = this.cooldowns.get(cdKey) || 0;
      const allowShot = cooldownMs <= 0 || nowMs - lastCd >= cooldownMs;
      if (allowShot) {
        this.cooldowns.set(cdKey, nowMs);
        const slotTag = slot != null ? `s${String(slot).padStart(2, '0')}` : 'all';
        const reasonTag = sanitizeToken(rc || action, 'evt').slice(0, 28);
        const filePrefix = srcTag ? `${seqStr}_${srcTag}_${slotTag}_${reasonTag}` : `${seqStr}_${slotTag}_${reasonTag}`;

        // Reuse identical full frame ONLY for the exact same screen/source within the same scan sweep (<250ms)
        const frameGroupKey = `${srcTag || 'all'}:${sweepSeq ?? ''}:${Math.floor(nowMs / 250)}`;
        if (this.lastFrameKey === frameGroupKey && this.lastFrameFile && this.frames.has(this.lastFrameFile)) {
          frameFile = this.lastFrameFile;
        } else {
          const fullUrl = captureFullFrameJpeg(canvas, 0.72);
          if (fullUrl) {
            frameFile = `${filePrefix}.jpg`;
            this._evictIfNeeded(this.frames, MAX_FULL_FRAMES);
            this.frames.set(frameFile, { dataUrl: fullUrl, priority, seq: this.seq });
            frameDataUrl = fullUrl;
            this.lastFrameKey = frameGroupKey;
            this.lastFrameFile = frameFile;
            this.lastFrameAt = nowMs;
          }
        }

        if (cardRect) {
          const cropUrl = captureCardCropJpeg(canvas, cardRect, this.scratchCanvas, 0.84);
          if (cropUrl) {
            cropFile = `${filePrefix}_crop.jpg`;
            this._evictIfNeeded(this.crops, MAX_CARD_CROPS);
            this.crops.set(cropFile, { dataUrl: cropUrl, priority, seq: this.seq });
            cropDataUrl = cropUrl;
          }
        }
      }
    }

    const evt = {
      seq: this.seq,
      ts: new Date(nowMs).toISOString(),
      simNowMs: Number.isFinite(Number(simNowMs)) ? Number(simNowMs) : null,
      sweepSeq: Number.isFinite(Number(sweepSeq)) ? Number(sweepSeq) : null,
      matchNo: this.matchNo,
      matchId: this.matchId,
      source: srcNorm || null,
      category: cat,
      action: String(action || ''),
      reasonCode: rc,
      priority,
      slot: slot != null ? Number(slot) : null,
      teamName: String(teamName || ''),
      before,
      after,
      message: String(message || ''),
      details: details || null,
      frameFile: frameFile || null,
      cropFile: cropFile || null,
      cardRect: cardRect
        ? {
            x: Math.round(Number(cardRect.x) || 0),
            y: Math.round(Number(cardRect.y) || 0),
            w: Math.round(Number(cardRect.w) || 0),
            h: Math.round(Number(cardRect.h) || 0),
          }
        : null,
    };

    this.events.push(evt);
    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS);
    }

    // Async crash-safe mirror to local Rust server (%APPDATA%\...\forensic-logs\<matchId>\)
    if (this.diskSyncEnabled && this.apiOrigin) {
      fetch(`${this.apiOrigin}/api/forensic/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: this.matchId,
          event: evt,
          frameFile: frameFile || null,
          frameJpegBase64: frameDataUrl || null,
          cropFile: cropFile || null,
          cropJpegBase64: cropDataUrl || null,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.ok) {
            this.diskSavedCount += 1;
            if (data.folderPath) this.diskFolderPath = data.folderPath;
          }
        })
        .catch(() => {
          // Ignore when running standalone web without desktop backend
        });
    }

    return evt;
  }

  getStats() {
    const rejectedCount =
      (this.categoryCounts.KILL_REJECTED || 0) +
      (this.actionCounts.SIDE_RANKING_BLOCKED || 0) +
      (this.actionCounts.OVERLAY_BLOCKED || 0);
    return {
      matchId: this.matchId,
      totalEvents: this.events.length,
      rejectedCount,
      commitCount: this.categoryCounts.KILL_COMMIT || 0,
      statusCount: this.categoryCounts.STATUS_OUT || 0,
      adbCount: this.categoryCounts.ADB_SENSOR || 0,
      overlayCount: this.categoryCounts.OVERLAY_EVENT || 0,
      overlayBlockedCount: this.actionCounts.OVERLAY_BLOCKED || 0,
      overlayShownCount: this.actionCounts.OVERLAY_SHOWN || 0,
      sideRankingCount: this.categoryCounts.SIDE_RANKING || 0,
      sideRankingBlockedCount: this.actionCounts.SIDE_RANKING_BLOCKED || 0,
      selfCorrectCount:
        (this.actionCounts.SIDE_RANKING_SELF_CORRECT || 0) +
        (this.actionCounts.OVERLAY_SELF_CORRECT || 0) +
        (this.reasonCounts.LOWER_VOTE_CONSENSUS || 0) +
        (this.reasonCounts.ALIVE_REVIVE_COMMIT || 0),
      frameCount: this.frames.size,
      cropCount: this.crops.size,
      diskSavedCount: this.diskSavedCount,
      diskFolderPath: this.diskFolderPath,
      categoryCounts: { ...this.categoryCounts },
      actionCounts: { ...this.actionCounts },
      reasonCounts: { ...this.reasonCounts },
    };
  }

  getFrameDataUrl(filename) {
    return filename ? this.frames.get(filename)?.dataUrl || null : null;
  }

  getCropDataUrl(filename) {
    return filename ? this.crops.get(filename)?.dataUrl || null : null;
  }

  getRecentEvents(limit = 300, filter = 'ALL') {
    const f = String(filter || 'ALL').toUpperCase();
    const list = [];
    for (let i = this.events.length - 1; i >= 0 && list.length < limit; i -= 1) {
      const e = this.events[i];
      if (f === 'REJECTED') {
        if (
          e.category === 'KILL_REJECTED' ||
          e.action === 'OVERLAY_BLOCKED' ||
          e.action === 'SIDE_RANKING_BLOCKED' ||
          e.priority === 'high' ||
          e.reasonCode === 'TESS_ONNX_DISAGREE' ||
          e.reasonCode === 'PHYSICS_ANOMALY'
        ) {
          list.push(e);
        }
      } else if (f === 'OVERLAY') {
        if (e.category === 'OVERLAY_EVENT' || e.category === 'SIDE_RANKING') {
          list.push(e);
        }
      } else if (f === 'COMMIT') {
        if (e.category === 'KILL_COMMIT' || e.category === 'SYNC_OVERRIDE' || e.category === 'SIDE_RANKING') list.push(e);
      } else if (f === 'STATUS') {
        if (e.category === 'STATUS_OUT' || e.category === 'RANK_EVENT') list.push(e);
      } else if (f === 'ADB') {
        if (e.category === 'ADB_SENSOR' || e.category === 'BOOTSTRAP_IGN' || e.category === 'HEADER_MATH') {
          list.push(e);
        }
      } else {
        list.push(e);
      }
    }
    return list;
  }

  buildSummaryText(baseDebugPayload = {}) {
    const stats = this.getStats();
    const lines = [
      '====================================================================',
      'SCRIMHUB LIVE CAPTURE — FORENSIC FLIGHT RECORDER SUMMARY',
      '====================================================================',
      `Exported At : ${new Date().toISOString()}`,
      `Match ID    : ${this.matchId}`,
      `Match No    : M${this.matchNo} (${baseDebugPayload?.activeMatch?.map || '-'})`,
      `Disk Folder : ${this.diskFolderPath || '(RAM only / Web mode)'}`,
      `Total Events: ${stats.totalEvents}`,
      `Rejected    : ${stats.rejectedCount}`,
      `Kills Commit: ${stats.commitCount}`,
      `Side Ranking: ${stats.sideRankingCount}`,
      `Overlay Evts: ${stats.overlayCount}`,
      `Self-Correct: ${stats.selfCorrectCount}`,
      `Full Frames : ${stats.frameCount}`,
      `Card Crops  : ${stats.cropCount}`,
      '',
      '=== EVENTS BY CATEGORY ===',
      ...Object.entries(stats.categoryCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `  ${k.padEnd(20, ' ')} : ${v}`),
      '',
      '=== REJECTIONS & ACTIONS BY REASON CODE ===',
      ...Object.entries(stats.reasonCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `  ${k.padEnd(28, ' ')} : ${v}`),
      '',
      '=== SHEETS VS ENGINE DIFFS ===',
    ];
    const diffs = (baseDebugPayload?.sheetVsEngine || []).filter((r) => (r.flags || []).length > 0);
    if (diffs.length === 0) {
      lines.push('  (Tiada perbezaan KILL_DIFF / RANK_DIFF)');
    } else {
      for (const d of diffs) {
        lines.push(
          `  Slot #${String(d.slot).padStart(2, '0')} (${d.teamName}): Sheet=${d.sheetKills}K/#${d.sheetRank ?? '-'} vs Engine=${d.engineKills}K/#${d.engineRank ?? '-'} [${d.flags.join(',')}]`
        );
      }
    }
    lines.push('', '=== SIDE RANKING UPDATES, BLOCKS & SELF-CORRECTIONS (LATEST 40) ===');
    const srEvents = this.events.filter((e) => e.category === 'SIDE_RANKING').slice(-40).reverse();
    if (srEvents.length === 0) {
      lines.push('  (Tiada event Side Ranking direkodkan)');
    } else {
      for (const e of srEvents) {
        lines.push(
          `  [#${e.seq}] ${e.ts} | S${e.slot != null ? String(e.slot).padStart(2, '0') : '--'} | ${e.action}/${e.reasonCode || '-'} | ${e.before ?? '-'} -> ${e.after ?? '-'} | ${e.message}`
        );
      }
    }
    lines.push('', '=== OVERLAY TRIGGERS: SHOWN / BLOCKED / SELF-CORRECTED (LATEST 40) ===');
    const ovEvents = this.events.filter((e) => e.category === 'OVERLAY_EVENT').slice(-40).reverse();
    if (ovEvents.length === 0) {
      lines.push('  (Tiada event Overlay direkodkan)');
    } else {
      for (const e of ovEvents) {
        lines.push(
          `  [#${e.seq}] ${e.ts} | S${e.slot != null ? String(e.slot).padStart(2, '0') : '--'} | ${e.action}/${e.reasonCode || '-'} | ${e.before ?? '-'} -> ${e.after ?? '-'} | ${e.message}`
        );
      }
    }
    lines.push('', '=== LATEST 40 REJECTED / HIGH-PRIORITY EVENTS ===');
    const rej = this.getRecentEvents(40, 'REJECTED');
    if (rej.length === 0) {
      lines.push('  (Tiada event ditolak direkodkan)');
    } else {
      for (const e of rej) {
        lines.push(
          `  [#${e.seq}] ${e.ts} | S${e.slot != null ? String(e.slot).padStart(2, '0') : '--'} | ${e.reasonCode || e.action} | ${e.before ?? '-'} -> ${e.after ?? '-'} | ${e.message}${e.frameFile ? ` [frame:${e.frameFile}]` : ''}`
        );
      }
    }
    return lines.join('\n');
  }

  buildZipBlob(baseDebugPayload = {}) {
    const stats = this.getStats();
    const reportObj = {
      ...baseDebugPayload,
      forensicSession: {
        matchId: this.matchId,
        matchNo: this.matchNo,
        startedAt: this.startedAt,
        diskFolderPath: this.diskFolderPath || null,
        stats,
      },
      forensicEvents: this.events,
    };
    const entries = [
      { name: 'summary.txt', data: this.buildSummaryText(baseDebugPayload) },
      { name: 'forensic-report.json', data: JSON.stringify(reportObj, null, 2) },
    ];
    for (const [fname, item] of this.frames.entries()) {
      const bytes = dataUrlToUint8Array(item.dataUrl);
      if (bytes) entries.push({ name: `frames/${fname}`, data: bytes });
    }
    for (const [cname, item] of this.crops.entries()) {
      const bytes = dataUrlToUint8Array(item.dataUrl);
      if (bytes) entries.push({ name: `crops/${cname}`, data: bytes });
    }
    const zipBytes = buildStoreZipBytes(entries);
    return {
      filename: `scrimhub-forensic-${sanitizeToken(this.matchId, 'session')}.zip`,
      blob: new Blob([zipBytes], { type: 'application/zip' }),
      entryCount: entries.length,
    };
  }
}
