import { createWorker } from 'tesseract.js';
import { lookupTeamDirectoryEntry, normalizeTeamDirName } from './sync';

export function clampInt(val, min, max, fallback = 0) {
  const n = Math.trunc(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeIgnCore(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[Ł£]/g, 'L')
    .replace(/[Ø]/g, 'O')
    .replace(/[ÉÈÊË]/g, 'E')
    .replace(/[ÁÀÂÃ]/g, 'A')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? dp[j - 1] : Math.min(dp[j - 1], prev, dp[j]) + 1;
      dp[j - 1] = prev;
      prev = cost;
    }
    dp[b.length] = prev;
  }
  return dp[b.length];
}

function normalizeIgnOcrFuzzy(raw) {
  return normalizeIgnCore(raw)
    .replace(/RN/g, 'M')
    .replace(/VV/g, 'W')
    .replace(/CL/g, 'D')
    .replace(/[YV]/g, 'Y')
    .replace(/[93]/g, '3')
    .replace(/[Z2]/g, '2')
    .replace(/[D0O]/g, '0')
    .replace(/[IJL1]/g, '1')
    .replace(/[S5]/g, '5')
    .replace(/[BGQ8]/g, '8');
}

export function ignSimilarity(rawA, rawB) {
  const a = normalizeIgnCore(rawA);
  const b = normalizeIgnCore(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    return 0.86;
  }
  const dist = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  const exactSim = Math.max(0, 1 - dist / maxLen);

  // Also compare OCR-confusion-normalized forms (e.g. '39' vs '99', 'Ryp2222' vs 'Rypz222')
  const fa = normalizeIgnOcrFuzzy(rawA);
  const fb = normalizeIgnOcrFuzzy(rawB);
  if (fa && fb) {
    if (fa === fb) return Math.max(exactSim, 0.95);
    const fDist = levenshtein(fa, fb);
    const fMax = Math.max(fa.length, fb.length);
    const fuzzySim = Math.max(0, 1 - fDist / fMax) * 0.94;
    return Math.max(exactSim, fuzzySim);
  }
  return exactSim;
}

function inferTeamPrefixFromPlayers(players) {
  const cleaned = (players || []).map((p) => String(p || '').trim()).filter((p) => p.length >= 3);
  if (cleaned.length < 2) return '';
  const tokens = cleaned.map((p) => {
    const m = p.match(/^([A-Za-z0-9]{2,6})(?:[\s|._→-]+|(?=[A-Z][a-z]))/);
    if (m?.[1]) return m[1].toUpperCase();
    const caps = p.match(/^([A-Z0-9]{2,5})/);
    return caps?.[1] || '';
  });
  const counts = new Map();
  for (const t of tokens) {
    if (!t) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [tok, cnt] of counts.entries()) {
    if (cnt >= 2 && cnt > bestCount) {
      best = tok;
      bestCount = cnt;
    }
  }
  return best;
}

async function loadImageToCanvas(file, maxHeight = 0) {
  const bmp = await createImageBitmap(file);
  const scale = maxHeight > 0 && bmp.height > maxHeight ? maxHeight / bmp.height : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return { canvas, ctx, width: canvas.width, height: canvas.height };
}

/**
 * Crops a rectangle, upscales cleanly, and converts bright/colored text on dark or gold HUD
 * into crisp black text on pure white background with local background subtraction.
 */
export function prepareOcrCropCanvas(
  sourceCanvas,
  sx,
  sy,
  sw,
  sh,
  {
    scale = 2.8,
    mode = 'luma',
    threshold = 85,
    gain = 2.8,
    adaptiveBg = false,
    autoStretch = false,
    bgMargin = 18,
    pad = 14,
  } = {}
) {
  const rx = Math.max(0, Math.round(sx));
  const ry = Math.max(0, Math.round(sy));
  const rw = Math.max(2, Math.min(sourceCanvas.width - rx, Math.round(sw)));
  const rh = Math.max(2, Math.min(sourceCanvas.height - ry, Math.round(sh)));

  const tw = Math.max(6, Math.round(rw * scale));
  const th = Math.max(6, Math.round(rh * scale));
  const tmp = document.createElement('canvas');
  tmp.width = tw;
  tmp.height = th;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(sourceCanvas, rx, ry, rw, rh, 0, 0, tw, th);

  const imgData = tctx.getImageData(0, 0, tw, th);
  const data = imgData.data;

  const getMetric = (r, g, b) => {
    if (mode === 'blue') return b;
    if (mode === 'min') return Math.min(r, g, b);
    if (mode === 'max') return Math.max(r, g, b);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  };

  let bgBaseline = threshold;
  let effectiveGain = gain;
  if (adaptiveBg || autoStretch) {
    const samples = [];
    for (let i = 0; i < data.length; i += 16) {
      samples.push(getMetric(data[i], data[i + 1], data[i + 2]));
    }
    samples.sort((a, b) => a - b);
    const p32 = samples[Math.floor(samples.length * 0.32)] ?? threshold;
    bgBaseline = p32 + bgMargin;
    if (autoStretch) {
      const p97 = samples[Math.floor(samples.length * 0.97)] ?? 200;
      const span = Math.max(38, p97 - bgBaseline);
      effectiveGain = Math.min(4.8, Math.max(1.5, 245 / span));
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    const metric = getMetric(data[i], data[i + 1], data[i + 2]);
    const v =
      metric <= bgBaseline ? 255 : Math.max(0, 255 - Math.round((metric - bgBaseline) * effectiveGain));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  tctx.putImageData(imgData, 0, 0);

  const outW = tw + pad * 2;
  const outH = th + pad * 2;
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d', { willReadFrequently: true });
  octx.fillStyle = '#FFFFFF';
  octx.fillRect(0, 0, outW, outH);
  octx.drawImage(tmp, pad, pad);
  return out;
}

/**
 * Splits a bright-text card vertically into individual active player row bands
 * by detecting actual horizontal dark gaps between the 1..4 player lines.
 */
export function detectActiveRowBands(ctx, sx, sy, sw, sh, maxRows = 4, useBlue = false, customThresh = 0) {
  const rx = Math.max(0, Math.round(sx));
  const ry = Math.max(0, Math.round(sy));
  const rw = Math.max(2, Math.min(ctx.canvas.width - rx, Math.round(sw)));
  const rh = Math.max(6, Math.min(ctx.canvas.height - ry, Math.round(sh)));
  const data = ctx.getImageData(rx, ry, rw, rh).data;

  // Estimate card background floor dynamically so dim rows (e.g. 0 kills / compressed JPEG) stay visible
  const bgSamples = [];
  for (let y = 0; y < rh; y += 2) {
    const base = y * rw * 4;
    for (let x = 0; x < rw; x += 6) {
      const idx = base + x * 4;
      bgSamples.push(useBlue ? data[idx + 2] : (data[idx] + data[idx + 1] + data[idx + 2]) / 3);
    }
  }
  bgSamples.sort((a, b) => a - b);
  const lineThresh = customThresh > 0 ? customThresh : useBlue ? 92 : 115;

  const rowBright = new Float32Array(rh);
  for (let y = 0; y < rh; y += 1) {
    let cnt = 0;
    const base = y * rw * 4;
    for (let x = 0; x < rw; x += 2) {
      const idx = base + x * 4;
      const metric = useBlue ? data[idx + 2] : (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      if (metric > lineThresh) cnt += 1;
    }
    rowBright[y] = cnt;
  }

  // Group contiguous bright horizontal text lines
  const segments = [];
  let inSeg = false;
  let segStart = 0;
  for (let y = 0; y < rh; y += 1) {
    const active = rowBright[y] >= 2;
    if (active && !inSeg) {
      inSeg = true;
      segStart = y;
    } else if ((!active || y === rh - 1) && inSeg) {
      const segEnd = active ? y + 1 : y;
      if (segEnd - segStart >= 3) {
        segments.push({ top: segStart, bot: segEnd });
      }
      inSeg = false;
    }
  }

  // Split oversized segments where vertical glow caused 2+ player rows to bleed together
  const approxRowH = rh / maxRows;
  const bandPad = Math.max(3, Math.round(rh * 0.042));
  const minSegH = Math.max(3, Math.round(rh * 0.042));
  const filteredSegs = segments.filter((s) => s.bot - s.top >= minSegH);
  const segList = filteredSegs.length > 0 ? filteredSegs : segments;
  const normalizedSegs = [];
  for (const seg of segList) {
    const shSeg = seg.bot - seg.top;
    if (shSeg > Math.max(18, approxRowH * 1.42)) {
      const splits = Math.min(maxRows - normalizedSegs.length, Math.max(2, Math.round(shSeg / approxRowH)));
      const subH = shSeg / splits;
      for (let k = 0; k < splits; k += 1) {
        normalizedSegs.push({
          top: Math.round(seg.top + k * subH),
          bot: Math.round(seg.top + (k + 1) * subH),
        });
      }
    } else {
      normalizedSegs.push(seg);
    }
  }

  if (normalizedSegs.length >= 1 && normalizedSegs.length <= maxRows) {
    return normalizedSegs.map((s) => ({
      y: Math.max(0, ry + s.top - bandPad),
      h: Math.max(8, s.bot - s.top + bandPad * 2),
    }));
  }

  // Fallback to equal rows when background bleed merges segments
  const step = rh / maxRows;
  const bands = [];
  for (let r = 0; r < maxRows; r += 1) {
    const localStart = Math.round(r * step);
    const localEnd = Math.round((r + 1) * step);
    let brightSum = 0;
    for (let y = localStart; y < localEnd; y += 1) brightSum += rowBright[y];
    if (brightSum >= 3) {
      bands.push({ y: ry + localStart, h: Math.max(8, localEnd - localStart) });
    }
  }
  return bands;
}

function cleanOcrIgnLine(rawText) {
  return String(rawText || '')
    .replace(/\r/g, '\n')
    .split('\n')[0]
    .replace(/\/?\s*\d+\s*eliminations?/gi, '')
    .replace(/^\|\s*/, '')
    .replace(/\s*\/\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
}

function parseKillsLineMeta(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return { kills: null, isSingular: false, isPlural: false };
  const lower = raw.toLowerCase();
  const isSingular =
    (/\belimination\b/i.test(lower) || /\b[deil]{1,2}minat[a-z]{1,2}n\b/i.test(lower)) &&
    !/\beliminations\b/i.test(lower) &&
    !/tons\b|tions\b|ons\b/i.test(lower);
  const isPlural = /\beliminations\b|\belims\b|[a-z]{4,}ons\b/i.test(lower);
  const fixed = raw
    .replace(/(?:^|\s)[OQDU[\]()@©]+(?=\s+(?:elim|e\b|s[a-z]{2,}|dmn|denn|emn|ebm|skm|shn|sb))/g, ' 0 ')
    .replace(/O(?=\s*(?:elim|e\b))/gi, '0')
    .replace(/(?:^|\s)[Il|!]+(?=\s+(?:elim|e\b|d[a-z]{2,}|m[a-z]{2,}|s[a-z]{2,}|[a-z]{4,}))/g, ' 1 ')
    .replace(/^[Bb](?=\s*(?:elim|e|d))/g, '6');

  // Prefer number cleanly followed by whitespace + elim-word, avoiding '31' merged with 'e'/'l'
  const mWord = fixed.match(/(?:^|\s)(\d{1,2})\s+(?:e|elim|elims|elimination|eliminations|d[a-z]*on|[a-z]{4,})/i);
  if (mWord?.[1]) {
    let val = clampInt(mWord[1], 0, 40, 0);
    // Reject single-player >24 hallucination from digit+'1' (e.g. "3 eliminations" -> "31")
    if (val >= 25 && val % 10 === 1) val = Math.trunc(val / 10);
    return { kills: val, isSingular, isPlural };
  }

  const mGlued = fixed.match(/(?:^|\s)(\d{1,2})\s*(?:e|elim|elims|elimination|eliminations|d[a-z]*on)/i);
  if (mGlued?.[1]) {
    let val = clampInt(mGlued[1], 0, 40, 0);
    if (val >= 25 && val % 10 === 1) val = Math.trunc(val / 10);
    return { kills: val, isSingular, isPlural };
  }

  if (isSingular) {
    return { kills: 1, isSingular: true, isPlural: false };
  }
  if (/^[Il|!]\b/.test(raw)) {
    return { kills: 1, isSingular, isPlural };
  }
  return { kills: null, isSingular, isPlural };
}

function matchBlockToAttendance(blockPlayers, attendanceRoster, blockedSlots = null) {
  if (!Array.isArray(attendanceRoster) || attendanceRoster.length === 0) {
    return { slot: null, teamName: '', confidence: 0, score: 0, matchedPlayers: [] };
  }

  let bestSlot = null;
  let bestScore = 0;
  let bestMatchedPairs = [];

  for (const team of attendanceRoster) {
    if (blockedSlots && blockedSlots.has(team.slot)) continue;
    const rosterIgns = Array.isArray(team.players) ? team.players : [];
    let totalSim = 0;
    let hits = 0;
    const pairs = [];
    const usedRosterIgns = new Set();

    if (rosterIgns.length > 0) {
      // Match highest-confidence IGNs first so short prefixes like "DACS" don't steal longer IGNs like "DACSMonalisa"
      const sortedPlayers = [...blockPlayers].sort((a, b) => (b.ign || '').length - (a.ign || '').length);
      for (const bp of sortedPlayers) {
        let rowBestSim = 0;
        let rowBestIgn = '';
        for (const rIgn of rosterIgns) {
          if (usedRosterIgns.has(rIgn)) continue;
          const sim = ignSimilarity(bp.ign, rIgn);
          if (sim > rowBestSim) {
            rowBestSim = sim;
            rowBestIgn = rIgn;
          }
        }
        if (rowBestSim >= 0.46) {
          hits += 1;
          totalSim += rowBestSim;
          usedRosterIgns.add(rowBestIgn);
          pairs.push({ rawIgn: bp.ign, canonicalIgn: rowBestIgn, kills: bp.kills, sim: rowBestSim });
        }
      }
    }

    // Fallback prefix/tag matching when a Sheets row only has teamTag / teamName without player IGNs yet
    let tagScore = 0;
    if (hits === 0 && (team.teamTag || team.teamName)) {
      const tokens = [
        normalizeIgnCore(team.teamTag),
        ...String(team.teamName || '')
          .split(/[\s|._-]+/)
          .filter((w) => !/^(TEAM|SQUAD|SLOT|ESPORT|ESPORTS|GAMING|PROJECT|PA|RF)$/i.test(w))
          .map(normalizeIgnCore),
      ].filter((t) => t.length >= 2);
      if (tokens.length > 0) {
        let tokenHits = 0;
        for (const bp of blockPlayers) {
          const core = normalizeIgnCore(bp.ign);
          if (!core) continue;
          if (tokens.some((tok) => core.startsWith(tok) || (tok.length >= 3 && core.includes(tok)))) {
            tokenHits += 1;
          }
        }
        if (tokenHits > 0) {
          tagScore = tokenHits * 0.55;
        }
      }
    }

    const combinedScore = hits > 0 ? hits * 1.5 + totalSim : tagScore;
    if ((hits > 0 || tagScore > 0) && combinedScore > bestScore) {
      bestScore = combinedScore;
      bestSlot = team;
      bestMatchedPairs = pairs;
    }
  }

  if (!bestSlot) {
    return { slot: null, teamName: '', confidence: 0, score: 0, matchedPlayers: [] };
  }

  const confidence = Math.min(
    1,
    bestMatchedPairs.reduce((s, p) => s + p.sim, 0) / Math.max(1, blockPlayers.length)
  );
  return {
    slot: bestSlot.slot,
    teamName: bestSlot.teamName,
    teamTag: bestSlot.teamTag || '',
    logoUrl: bestSlot.logoUrl || '',
    confidence: Math.round(confidence * 100),
    score: bestScore,
    matchedPlayers: bestMatchedPairs,
  };
}

/**
 * Detects the 3 horizontal squad-card rows in an Attendance screenshot dynamically
 * (works whether scrolled to top, middle, or bottom across 16:9, 20:9, and iPad aspect ratios).
 */
function detectAttendanceRowBands(ctx, width, height, hudLeft, hudW) {
  const colXs = [hudLeft + hudW * 0.045, hudLeft + hudW * 0.355, hudLeft + hudW * 0.665];
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const yActive = new Uint8Array(height);

  for (let y = Math.round(height * 0.12); y < Math.round(height * 0.97); y += 1) {
    let bright = 0;
    const base = y * width * 4;
    for (const cx of colXs) {
      const xEnd = Math.min(width, Math.round(cx + hudW * 0.13));
      for (let x = Math.round(cx); x < xEnd; x += 2) {
        const idx = base + x * 4;
        const mx = Math.max(imgData[idx], imgData[idx + 1], imgData[idx + 2]);
        if (mx > 108) bright += 1;
      }
    }
    if (bright >= 2) yActive[y] = 1;
  }

  // Merge small vertical gaps within the same card (space between its 4 IGN lines)
  const gapMax = Math.round(height * 0.042);
  let lastTrue = -999;
  for (let y = 0; y < height; y += 1) {
    if (yActive[y]) {
      if (lastTrue >= 0 && y - lastTrue <= gapMax) {
        for (let k = lastTrue + 1; k < y; k += 1) yActive[k] = 1;
      }
      lastTrue = y;
    }
  }

  const bands = [];
  let inBand = false;
  let bStart = 0;
  for (let y = 0; y < height; y += 1) {
    if (yActive[y] && !inBand) {
      inBand = true;
      bStart = y;
    } else if ((!yActive[y] || y === height - 1) && inBand) {
      const bEnd = yActive[y] ? y + 1 : y;
      const bh = bEnd - bStart;
      if (bh >= height * 0.1) {
        const top = Math.max(0, bStart - 7);
        bands.push({
          top,
          height: Math.min(height - top, bh + 14),
        });
      }
      inBand = false;
    }
  }

  if (bands.length >= 2 && bands.length <= 3) {
    return bands;
  }
  return [0.135, 0.425, 0.715].map((r) => ({
    top: Math.round(height * r),
    height: Math.round(height * 0.235),
  }));
}

function detectAttendanceIgnSegments(ctx, sx, sy, sw, sh) {
  const rx = Math.max(0, Math.round(sx));
  const ry = Math.max(0, Math.round(sy));
  const rw = Math.max(2, Math.min(ctx.canvas.width - rx, Math.round(sw)));
  const rh = Math.max(6, Math.min(ctx.canvas.height - ry, Math.round(sh)));
  const data = ctx.getImageData(rx, ry, rw, rh).data;
  const active = new Uint8Array(rh);

  for (let y = 0; y < rh; y += 1) {
    let cnt = 0;
    const base = y * rw * 4;
    for (let x = 0; x < rw; x += 2) {
      const idx = base + x * 4;
      if ((data[idx] + data[idx + 1] + data[idx + 2]) / 3 > 102) cnt += 1;
    }
    if (cnt >= 2) active[y] = 1;
  }

  const segs = [];
  let inSeg = false;
  let s0 = 0;
  for (let y = 0; y < rh; y += 1) {
    if (active[y] && !inSeg) {
      inSeg = true;
      s0 = y;
    } else if ((!active[y] || y === rh - 1) && inSeg) {
      const s1 = active[y] ? y + 1 : y;
      if (s1 - s0 >= 3) {
        segs.push({ y: Math.max(0, ry + s0 - 5), h: s1 - s0 + 10 });
      }
      inSeg = false;
    }
  }
  return segs.slice(0, 4);
}

/**
 * Repairs missing or misread slot numbers in ascending 3x3 reading order
 * (e.g. "8" between 17 and 19 -> 18, "" between 04 and 07 -> 05).
 */
function repairAscendingSlots(rawCards) {
  const cards = rawCards.map((c) => ({ ...c }));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < cards.length; i += 1) {
      let prevSlot = 0;
      for (let p = i - 1; p >= 0; p -= 1) {
        if (cards[p].slot > 0) {
          prevSlot = cards[p].slot;
          break;
        }
      }
      let nextSlot = 0;
      for (let n = i + 1; n < cards.length; n += 1) {
        if (cards[n].slot > 0 && cards[n].slot > prevSlot) {
          nextSlot = cards[n].slot;
          break;
        }
      }

      const cur = cards[i].slot;
      const rawDigits = cards[i].rawDigits || '';

      // Single digit like "8" after 17 -> 18, "9" after 18 -> 19
      if (prevSlot >= 10 && cur > 0 && cur < 10) {
        const tensCand = 10 + cur;
        if (tensCand > prevSlot && (!nextSlot || tensCand < nextSlot)) {
          cards[i].slot = tensCand;
          continue;
        }
      }

      // Strictly bracketed gap of exactly 1 slot (e.g. 04 -> _ -> 06, or 18 -> _ -> 20)
      if (prevSlot > 0 && nextSlot > 0 && nextSlot - prevSlot === 2) {
        cards[i].slot = prevSlot + 1;
        continue;
      }

      // Swapped 2-digit misread like "21" after 11 (meant "12")
      if (prevSlot >= 10 && cur > prevSlot + 4 && !nextSlot) {
        const rev = String(cur).split('').reverse().join('');
        if (Number(rev) === prevSlot + 1) {
          cards[i].slot = prevSlot + 1;
          continue;
        }
      }

      // Out-of-order misread like "90" between 08 and 10, or "13" between 18 and 20
      if ((cur <= prevSlot || (nextSlot > 0 && cur >= nextSlot)) && prevSlot > 0) {
        if (rawDigits.includes(String((prevSlot + 1) % 10))) {
          const cand = prevSlot + 1;
          if (!nextSlot || cand < nextSlot) {
            cards[i].slot = cand;
          }
        }
      }
    }
  }
  return cards.filter((c) => c.slot >= 1 && c.slot <= 25);
}

/**
 * Extracts Slot # (1-25) and up to 4 Player IGNs from PUBG Mobile Attendance screenshots.
 * Runs 100% client-side with Tesseract.js (free, zero API limits).
 */
export async function extractAttendanceFromFiles(
  files,
  { directoryEntries = [], existingRows = [], onProgress } = {}
) {
  const fileList = Array.from(files || []).filter(
    (f) => f && String(f.type || '').startsWith('image/')
  );
  if (fileList.length === 0) {
    throw new Error('Pilih sekurang-kurangnya 1 gambar screenshot Attendance.');
  }

  const worker = await createWorker('eng');
  const cardsBySlot = new Map();

  try {
    const totalCards = fileList.length * 9;
    let doneCards = 0;

    for (let fIdx = 0; fIdx < fileList.length; fIdx += 1) {
      const { canvas, ctx, width, height } = await loadImageToCanvas(fileList[fIdx]);
      const hudW = Math.min(width, Math.round(height * (16 / 9)));
      const hudLeft = Math.round((width - hudW) / 2);
      const ignStarts = [
        hudLeft + hudW * 0.058,
        hudLeft + hudW * 0.362,
        hudLeft + hudW * 0.666,
      ];
      const slotStarts = [
        hudLeft + hudW * 0.0295,
        hudLeft + hudW * 0.3335,
        hudLeft + hudW * 0.6385,
      ];
      const rowBands = detectAttendanceRowBands(ctx, width, height, hudLeft, hudW);
      const pageCards = [];

      for (let r = 0; r < rowBands.length; r += 1) {
        const band = rowBands[r];
        for (let c = 0; c < 3; c += 1) {
          const ignX = ignStarts[c];
          const slotX = slotStarts[c];
          doneCards += 1;
          onProgress?.({
            phase: 'attendance',
            current: doneCards,
            total: Math.max(doneCards, totalCards),
            pct: Math.min(99, Math.round((doneCards / Math.max(1, totalCards)) * 100)),
            label: `Mengimbas Attendance ${fIdx + 1}/${fileList.length} • Kotak ${r * 3 + c + 1}/${rowBands.length * 3}`,
          });

          // 1. Extract 2-digit Slot # using exact measured column span (zero IGN bleed, zero clipping)
          const slotCrop = prepareOcrCropCanvas(
            canvas,
            slotX,
            band.top,
            hudW * 0.027,
            Math.min(band.height * 0.34, height * 0.068),
            { scale: 3.6, mode: 'max', threshold: 72, gain: 2.4, pad: 14 }
          );
          await worker.setParameters({
            tessedit_char_whitelist: '0123456789',
            tessedit_pageseg_mode: '7',
          });
          worker.__shParamKey = null;
          const slotRes = await worker.recognize(slotCrop);
          let rawDigits = String(slotRes?.data?.text || '').replace(/\D/g, '');
          if (rawDigits.length < 2) {
            await worker.setParameters({
              tessedit_char_whitelist: '0123456789',
              tessedit_pageseg_mode: '8',
            });
            worker.__shParamKey = null;
            const slotRes8 = await worker.recognize(slotCrop);
            const d8 = String(slotRes8?.data?.text || '').replace(/\D/g, '');
            if (d8.length >= 2 || (!rawDigits && d8)) {
              rawDigits = d8;
            }
          }
          let slotNum = clampInt(rawDigits.slice(0, 2), 1, 25, 0);
          if (!slotNum && rawDigits.length >= 1) {
            slotNum = clampInt(rawDigits[0], 1, 25, 0);
          }

          // 2. Extract IGN column ONLY (exact starts 2px past slot digits, stopping before '/0 Eliminations')
          const ignCrop = prepareOcrCropCanvas(
            canvas,
            ignX,
            band.top,
            hudW * 0.155,
            band.height,
            { scale: 3.4, mode: 'luma', threshold: 76, gain: 2.2, pad: 14 }
          );
          await worker.setParameters({
            tessedit_char_whitelist: '',
            tessedit_pageseg_mode: '6',
          });
          worker.__shParamKey = null;
          const ignRes = await worker.recognize(ignCrop);
          const rawLines = String(ignRes?.data?.text || '')
            .replace(/\r/g, '\n')
            .split('\n')
            .map(cleanOcrIgnLine)
            .filter(Boolean)
            .slice(0, 4);
          let players = rawLines.filter((line) => line.length >= 2);

          // Rescue dropped short top/middle lines (e.g. '6BS Q' misread as 'a' by PSM 6) via per-line PSM 7
          if (players.length < 4) {
            const lineX = ignX + hudW * 0.0025;
            const lineW = hudW * 0.153;
            const segs = detectAttendanceIgnSegments(ctx, lineX, band.top, lineW, band.height);
            if (segs.length > players.length) {
              const psm7Players = [];
              await worker.setParameters({
                tessedit_char_whitelist: '',
                tessedit_pageseg_mode: '7',
              });
              worker.__shParamKey = null;
              for (let sIdx = 0; sIdx < segs.length; sIdx += 1) {
                if (rawLines.length === segs.length && rawLines[sIdx]?.length >= 2) {
                  psm7Players.push(rawLines[sIdx]);
                  continue;
                }
                const seg = segs[sIdx];
                const lineCrop = prepareOcrCropCanvas(canvas, lineX, seg.y, lineW, seg.h, {
                  scale: 3.4,
                  mode: 'luma',
                  threshold: 76,
                  gain: 2.2,
                  pad: 18,
                });
                const lr = await worker.recognize(lineCrop);
                const txt = cleanOcrIgnLine(lr?.data?.text);
                if (txt.length >= 2) psm7Players.push(txt);
              }
              if (psm7Players.length > players.length) {
                players = psm7Players.slice(0, 4);
              }
            }
          }

          if (players.length > 0) {
            pageCards.push({ slot: slotNum, rawDigits, players });
          }
        }
      }

      const repairedPage = repairAscendingSlots(pageCards);
      for (const card of repairedPage) {
        const existingForSlot = existingRows.find(
          (row, idx) => (Number(row?.slot) || idx + 1) === card.slot
        );
        const inferredPrefix = inferTeamPrefixFromPlayers(card.players);

        // Find matching team in Data Manager by squad player similarity if slot/name unknown
        let squadDirMatch = null;
        let bestSquadScore = 0;
        for (const entry of directoryEntries) {
          const savedPlayers = String(entry?.players || '')
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);
          if (savedPlayers.length === 0) continue;
          let hits = 0;
          let simSum = 0;
          for (const cp of card.players) {
            let bestP = 0;
            for (const sp of savedPlayers) {
              const sim = ignSimilarity(cp, sp);
              if (sim > bestP) bestP = sim;
            }
            if (bestP >= 0.72) {
              hits += 1;
              simSum += bestP;
            }
          }
          if (hits >= 2 && hits + simSum > bestSquadScore) {
            bestSquadScore = hits + simSum;
            squadDirMatch = entry;
          }
        }

        const candidateTeamName =
          normalizeTeamDirName(existingForSlot?.teamName) ||
          normalizeTeamDirName(squadDirMatch?.teamName) ||
          (inferredPrefix ? inferredPrefix : `TEAM SLOT ${String(card.slot).padStart(2, '0')}`);
        const dirMatch =
          lookupTeamDirectoryEntry(directoryEntries, candidateTeamName) ||
          squadDirMatch ||
          (inferredPrefix ? lookupTeamDirectoryEntry(directoryEntries, inferredPrefix) : null);

        // Restore unclipped canonical IGN spelling (fixes in-game y/g/p/q/j clipped descenders)
        const canonicalPool = [
          ...String(existingForSlot?.players || '')
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean),
          ...String(dirMatch?.players || '')
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean),
        ];
        const restoredPlayers = card.players.map((rawIgn) => {
          let bestSaved = '';
          let bestSim = 0;
          for (const saved of canonicalPool) {
            const sim = ignSimilarity(rawIgn, saved);
            if (sim > bestSim) {
              bestSim = sim;
              bestSaved = saved;
            }
          }
          return bestSim >= 0.78 && bestSaved ? bestSaved : rawIgn;
        });

        const prevCard = cardsBySlot.get(card.slot);
        if (!prevCard || restoredPlayers.length > prevCard.players.length) {
          cardsBySlot.set(card.slot, {
            slot: card.slot,
            teamName: normalizeTeamDirName(dirMatch?.teamName || candidateTeamName),
            teamTag: dirMatch?.teamTag || existingForSlot?.teamTag || inferredPrefix || '',
            logoUrl: dirMatch?.logoUrl || existingForSlot?.logoUrl || '',
            players: restoredPlayers,
          });
        }
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  return Array.from(cardsBySlot.values()).sort((a, b) => a.slot - b.slot);
}

/**
 * Finds the continuous vertical gold divider spine between Left (#1/#2) and Right (#3+) columns.
 * Uses longest contiguous run (allowing small inter-card breaks) so the top-center yellow
 * "PUBG MOBILE" logo never pulls splitX/splitTop upward on letterboxed PhoneCast/iPad frames.
 */
function findResultGoldSpine(imgData, width, height) {
  let bestSplitX = Math.round(width * 0.525);
  let bestRun = 0;
  let bestGoldCount = 0;
  let splitTop = Math.round(height * 0.178);
  let splitBottom = Math.round(height * 0.86);
  const yStart = Math.round(height * 0.12);
  const yEnd = Math.round(height * 0.92);
  const maxGapPx = Math.max(8, Math.round(height * 0.018));

  for (let x = Math.round(width * 0.4); x <= Math.round(width * 0.62); x += 1) {
    let runStart = -1;
    let lastHitY = -1;
    let runHits = 0;
    let colBestRun = 0;
    let colBestHits = 0;
    let colBestTop = yStart;
    let colBestBottom = yStart;

    for (let y = yStart; y <= yEnd; y += 2) {
      const idx = (y * width + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r > 140 && g > 100 && b < 85 && r - b > 75) {
        if (runStart < 0 || y - lastHitY > maxGapPx) {
          runStart = y;
          runHits = 1;
        } else {
          runHits += 1;
        }
        lastHitY = y;
        const span = lastHitY - runStart;
        if (span > colBestRun || (span === colBestRun && runHits > colBestHits)) {
          colBestRun = span;
          colBestHits = runHits;
          colBestTop = runStart;
          colBestBottom = lastHitY;
        }
      }
    }

    if (colBestRun > bestRun || (colBestRun === bestRun && colBestHits > bestGoldCount)) {
      bestRun = colBestRun;
      bestGoldCount = colBestHits;
      bestSplitX = x;
      if (colBestHits > 20) {
        splitTop = colBestTop;
        splitBottom = colBestBottom;
      }
    }
  }

  return { bestSplitX, bestGoldCount, splitTop, splitBottom };
}

/**
 * Finds the gold vertical divider + left/right result table bounds in PUBG Match Result screenshots.
 */
function detectResultTableGeometry(ctx, width, height) {
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const { bestSplitX, splitTop, splitBottom } = findResultGoldSpine(imgData, width, height);

  const panelH = Math.max(120, splitBottom - splitTop);
  const hudW = Math.min(width, Math.round(height * 1.88));
  const rightPanelX = bestSplitX + 2;
  // Detect actual right edge of gold cards so any screen (PhoneCast letterbox, Infinix 20:9, iPhone 19.5:9, ROG 21:9, iPad 4:3, emulator 16:9) matches 1:1
  const fallbackRightW = Math.min(width - rightPanelX - 4, Math.round(hudW * 0.445));
  const minRightW = Math.round(hudW * 0.24);
  const maxRightW = Math.min(width - rightPanelX - 4, Math.round(hudW * 0.49));
  let detectedRightEnd = 0;
  const edgeY0 = Math.max(0, splitTop + 12);
  const edgeY1 = Math.min(height, splitBottom - 12);
  for (let x = maxRightW; x >= minRightW; x -= 2) {
    let warmHits = 0;
    let total = 0;
    const absX = rightPanelX + x;
    if (absX >= width) continue;
    for (let y = edgeY0; y < edgeY1; y += 6) {
      const idx = (y * width + absX) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r - b > 14 && (r + g + b) / 3 > 22) warmHits += 1;
      total += 1;
    }
    if (total > 0 && warmHits / total >= 0.45) {
      detectedRightEnd = x + 2;
      break;
    }
  }
  const rightPanelW =
    detectedRightEnd >= minRightW && detectedRightEnd <= maxRightW
      ? detectedRightEnd
      : fallbackRightW;
  // Left (#1/#2) cards in PUBG Mobile are ~1.155x wider than right (#3+) cards because of the trophy/rank gutter.
  // Detect the real vertical bronze/gold left border of Card #1 first so IGN crops never clip on any device.
  const hasRealRightW = detectedRightEnd >= minRightW && detectedRightEnd <= maxRightW;
  const approxLeftW = hasRealRightW
    ? Math.round(rightPanelW * 1.155)
    : Math.round(hudW * 0.435);
  let leftPanelX = Math.max(0, bestSplitX - 4 - approxLeftW);
  if (hasRealRightW) {
    const lScanMin = Math.max(0, Math.round(bestSplitX - 4 - rightPanelW * 1.26));
    const lScanMax = Math.max(lScanMin, Math.round(bestSplitX - 4 - rightPanelW * 1.05));
    const lY0 = Math.max(0, splitTop + 6);
    const lY1 = Math.min(height, splitTop + Math.round(panelH * 0.4));
    for (let x = lScanMin; x <= lScanMax; x += 1) {
      let borderHits = 0;
      let total = 0;
      for (let y = lY0; y < lY1; y += 4) {
        const idx = (y * width + x) * 4;
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];
        if (r - b > 16 && (r + g + b) / 3 > 18) borderHits += 1;
        total += 1;
      }
      if (total > 0 && borderHits / total >= 0.55) {
        leftPanelX = x;
        break;
      }
    }
  }
  const leftPanelW = Math.max(80, bestSplitX - leftPanelX - 4);

  const rightTop = Math.max(0, splitTop - 4);
  const rightBottom = Math.min(height, splitBottom + 4);
  const rightScanH = rightBottom - rightTop;
  const rowMean = new Float32Array(rightScanH);
  const rowWarmth = new Float32Array(rightScanH);
  const rowBrightGold = new Float32Array(rightScanH);
  const rowLeftYellowBar = new Float32Array(rightScanH);
  const barXEnd = rightPanelX + Math.max(10, Math.round(rightPanelW * 0.032));
  for (let y = 0; y < rightScanH; y += 1) {
    let sum = 0;
    let warmSum = 0;
    let goldEdges = 0;
    let cnt = 0;
    let barGold = 0;
    let barCnt = 0;
    const absY = rightTop + y;
    for (let x = rightPanelX; x < barXEnd && x < width; x += 2) {
      const idx = (absY * width + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r > 130 && g > 105 && b < 110 && r - b > 55) barGold += 1;
      barCnt += 1;
    }
    for (
      let x = rightPanelX + Math.round(rightPanelW * 0.05);
      x < rightPanelX + Math.round(rightPanelW * 0.9);
      x += 3
    ) {
      const idx = (absY * width + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      sum += (r + g + b) / 3;
      warmSum += r - b;
      if (r > 135 && g > 95 && b < 85 && r - b > 68) goldEdges += 1;
      cnt += 1;
    }
    rowMean[y] = cnt ? sum / cnt : 0;
    rowWarmth[y] = cnt ? warmSum / cnt : 0;
    rowBrightGold[y] = cnt ? goldEdges / cnt : 0;
    rowLeftYellowBar[y] = barCnt ? barGold / barCnt : 0;
  }

  // Detect true inter-card dark gaps, breaks in the left yellow vertical bar, OR bright gold divider lines
  const dividerRows = [];
  let inSep = false;
  let sepStart = 0;
  for (let y = 0; y < rightScanH; y += 1) {
    const isDarkGap = rowMean[y] < 30 || rowWarmth[y] < 14;
    const isLeftBarGap = rowLeftYellowBar[y] < 0.22 && rowMean[y] < 72;
    const isGoldBorderLine = rowBrightGold[y] > 0.32;
    const isSep = isDarkGap || isLeftBarGap || isGoldBorderLine;
    if (isSep && !inSep) {
      inSep = true;
      sepStart = y;
    } else if (!isSep && inSep) {
      dividerRows.push(Math.round((sepStart + y - 1) / 2));
      inSep = false;
    }
  }
  if (inSep) dividerRows.push(Math.round((sepStart + rightScanH - 1) / 2));

  // Build segments between consecutive separators (ignore tiny noise bands < 10% panelH)
  const rawSegments = [];
  const bounds = [0, ...dividerRows.filter((y) => y > 8 && y < rightScanH - 8), rightScanH - 1];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const sTop = bounds[i];
    const sBot = bounds[i + 1];
    const segH = sBot - sTop;
    if (segH < rightScanH * 0.08) continue;
    // Verify interior has warm gold card body (skip empty top/bottom margins)
    let interiorWarm = 0;
    let interiorCnt = 0;
    for (let y = sTop + 4; y < sBot - 4; y += 3) {
      interiorWarm += rowWarmth[y];
      interiorCnt += 1;
    }
    if (interiorCnt > 0 && interiorWarm / interiorCnt > 14) {
      rawSegments.push({ top: rightTop + sTop, height: segH });
    }
  }

  // Estimate full card height from median of realistic full-card segments (typically ~28–36% of panelH)
  const fullHeightCands = rawSegments
    .map((s) => s.height)
    .filter((h) => h >= rightScanH * 0.24 && h <= rightScanH * 0.4)
    .sort((a, b) => a - b);
  const expectedCardH =
    fullHeightCands.length > 0
      ? fullHeightCands[Math.floor(fullHeightCands.length / 2)]
      : Math.round(panelH / 3);

  const rightBlocks =
    rawSegments.length >= 1 && rawSegments.length <= 5
      ? rawSegments.map((s) => {
          const touchesTop = s.top <= rightTop + 10;
          const touchesBot = s.top + s.height >= rightBottom - 10;
          const isClipped =
            s.height < expectedCardH * 0.8 ||
            ((touchesTop || touchesBot) && s.height < expectedCardH * 0.92);
          return { ...s, isClipped };
        })
      : // Never slice blindly into equal thirds as "unclipped" — mark fallback clipped so half-cards never corrupt ranks
        [0, 1, 2].map((i) => ({
          top: Math.round(splitTop + (i * panelH) / 3),
          height: Math.round(panelH / 3),
          isClipped: true,
        }));

  return {
    leftPanelX,
    leftPanelW,
    leftTop: splitTop,
    leftCardH: Math.round(panelH * 0.435),
    rightPanelX,
    rightPanelW,
    expectedCardH,
    rightBlocks,
  };
}

/**
 * Reads a large white rank integer on dark or olive/gold card background.
 * Uses blue channel subtraction so gold gradients disappear cleanly.
 */
async function recognizeCardRankNumber(worker, canvas, { x, y, w, h }) {
  const rankScale = Math.max(0.75, Math.min(2.4, 110 / Math.max(24, h)));
  const crop = prepareOcrCropCanvas(canvas, x + w * 0.01, y + h * 0.14, w * 0.17, h * 0.72, {
    scale: rankScale,
    mode: 'blue',
    threshold: 115,
    gain: 5.0,
    pad: 20,
  });
  for (const psm of ['10', '7', '8']) {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: psm,
    });
    worker.__shParamKey = null;
    const res = await worker.recognize(crop);
    const digits = String(res?.data?.text || '').replace(/\D/g, '');
    const num = clampInt(digits.slice(0, 2), 1, 25, 0);
    if (num >= 2) return num;
  }
  return 0;
}

/**
 * Shared structural classifier for condensed PUBG kill digits (used by both Live Capture & OCR Scanner).
 * Disambiguates 5 vs 3, 9 vs 6 (with strict 6 guard so OCR '9' is never overwritten by weak bleed), and twin '11'.
 */
export function analyzeKillDigitStructure(
  data,
  width,
  height,
  dStart,
  sliceW,
  yMin,
  inkH,
  darkThreshold = 152,
  colInk = null
) {
  const dEnd = Math.min(width - 1, dStart + sliceW - 1);
  const subRuns = [];
  let inSub = false;
  let subStart = dStart;
  let subGap = 0;
  const colDarkCount = (x) => {
    if (colInk) return colInk[x];
    let c = 0;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4] < darkThreshold) c += 1;
    }
    return c;
  };
  for (let x = dStart; x <= dEnd; x += 1) {
    if (colDarkCount(x) >= 2) {
      if (!inSub) {
        inSub = true;
        subStart = x;
      }
      subGap = 0;
    } else if (inSub) {
      subGap += 1;
      if (subGap >= 2) {
        subRuns.push({ start: subStart, end: x - subGap, w: x - subGap - subStart + 1 });
        inSub = false;
        subGap = 0;
      }
    }
  }
  if (inSub) {
    const endX = dEnd - subGap;
    subRuns.push({ start: subStart, end: endX, w: Math.max(1, endX - subStart + 1) });
  }

  const twoDigitLikely = subRuns.length >= 2;
  const singleDigitLikely = !twoDigitLikely && sliceW <= Math.round(inkH * 0.72);
  const looksLikeEleven =
    subRuns.length === 2 &&
    subRuns.every((r) => r.w <= Math.round(inkH * 0.44)) &&
    sliceW <= Math.round(inkH * 1.15);

  const boxRatio = (yf0, yf1, xf0, xf1) => {
    const ya = Math.max(0, Math.round(yMin + inkH * yf0));
    const yb = Math.min(height, Math.max(ya + 1, Math.round(yMin + inkH * yf1)));
    const xa = Math.max(0, Math.round(dStart + sliceW * xf0));
    const xb = Math.min(width, Math.max(xa + 1, Math.round(dStart + sliceW * xf1)));
    let dark = 0;
    let tot = 0;
    for (let y = ya; y < yb; y += 1) {
      for (let x = xa; x < xb; x += 1) {
        tot += 1;
        if (data[(y * width + x) * 4] < darkThreshold) dark += 1;
      }
    }
    return tot > 0 ? dark / tot : 0;
  };

  const tlUpper = boxRatio(0.16, 0.36, 0.0, 0.4);
  const tlSpine = boxRatio(0.26, 0.44, 0.0, 0.24);
  const trUpper = boxRatio(0.16, 0.36, 0.6, 1.0);
  const mlBay = boxRatio(0.5, 0.68, 0.0, 0.32);
  const midBar = boxRatio(0.38, 0.56, 0.15, 0.85);
  const mrBot = boxRatio(0.58, 0.84, 0.6, 1.0);
  const topBar = boxRatio(0.0, 0.18, 0.1, 0.9);
  const botBar = boxRatio(0.8, 1.0, 0.1, 0.9);

  const looksLikeFive =
    singleDigitLikely &&
    topBar >= 0.34 &&
    tlUpper >= 0.45 &&
    tlUpper - trUpper >= 0.35 &&
    mlBay <= 0.34 &&
    botBar >= 0.3;

  const looksLikeNine =
    singleDigitLikely &&
    !looksLikeFive &&
    tlUpper >= 0.38 &&
    tlSpine >= 0.36 &&
    tlUpper - mlBay >= 0.18 &&
    trUpper >= 0.4 &&
    mlBay <= 0.28 &&
    trUpper - mlBay >= 0.2 &&
    mrBot >= 0.34 &&
    midBar >= 0.28 &&
    topBar >= 0.34 &&
    botBar >= 0.24;

  const looksLikeSix =
    singleDigitLikely &&
    !looksLikeFive &&
    !looksLikeNine &&
    tlUpper >= 0.42 &&
    trUpper <= 0.24 &&
    tlUpper - trUpper >= 0.26 &&
    mlBay >= 0.42 &&
    mlBay - trUpper >= 0.22 &&
    mrBot >= 0.36 &&
    midBar >= 0.3 &&
    botBar >= 0.3;
  const sixStrict = looksLikeSix && trUpper <= 0.18 && mlBay >= 0.46;

  // Structural 0 vs 1 disambiguation for PUBG condensed font (prevents '/0' misread as '|'/'[1]'/'1]')
  const centerHole = boxRatio(0.3, 0.7, 0.34, 0.66);
  const aspectRatio = sliceW / Math.max(1, inkH);
  const looksLikeZero =
    singleDigitLikely &&
    !looksLikeFive &&
    !looksLikeSix &&
    !looksLikeNine &&
    aspectRatio >= 0.35 &&
    aspectRatio <= 0.88 &&
    topBar >= 0.24 &&
    botBar >= 0.24 &&
    tlUpper >= 0.26 &&
    trUpper >= 0.26 &&
    mrBot >= 0.26 &&
    centerHole <= 0.15;
  const looksLikeOne =
    singleDigitLikely &&
    !looksLikeZero &&
    !looksLikeFive &&
    !looksLikeSix &&
    !looksLikeNine &&
    aspectRatio <= 0.32;

  return {
    singleDigitLikely,
    twoDigitLikely,
    looksLikeZero,
    looksLikeOne,
    looksLikeFive,
    looksLikeSix,
    sixStrict,
    looksLikeNine,
    looksLikeEleven,
    topLeftRatio: tlUpper,
    topRightRatio: trUpper,
  };
}

function isolateLeadingDigitCanvas(lineCanvas) {
  const ctx = lineCanvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = lineCanvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const colInk = new Uint16Array(width);
  let yMin = height;
  let yMax = 0;
  for (let x = 0; x < width; x += 1) {
    let dark = 0;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4] < 175) {
        dark += 1;
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
    }
    colInk[x] = dark;
  }
  const inkHeight = Math.max(12, yMax - yMin + 1);
  let inDigit = false;
  let dStart = 0;
  let dEnd = width - 1;
  let gapCnt = 0;
  for (let x = 0; x < width; x += 1) {
    if (colInk[x] >= 3) {
      if (!inDigit) {
        inDigit = true;
        dStart = x;
      }
      gapCnt = 0;
    } else if (inDigit) {
      gapCnt += 1;
      // Cut cleanly at the word space before "eliminations" or max 2-digit width
      if (gapCnt >= 5 || x - dStart >= Math.round(inkHeight * 1.25)) {
        dEnd = x - gapCnt;
        break;
      }
    }
  }
  if (!inDigit || dEnd <= dStart) return null;
  const sliceW = Math.min(Math.round(inkHeight * 1.28), dEnd - dStart + 1);
  const struct = analyzeKillDigitStructure(data, width, height, dStart, sliceW, yMin, inkHeight, 175, colInk);

  const out = document.createElement('canvas');
  out.width = Math.max(24, sliceW + 32);
  out.height = height;
  const octx = out.getContext('2d');
  octx.fillStyle = '#FFFFFF';
  octx.fillRect(0, 0, out.width, out.height);
  octx.drawImage(lineCanvas, dStart, 0, sliceW, height, 16, 0, sliceW, height);
  return { canvas: out, ...struct };
}

async function readIsolatedDigitCandidate(worker, lineCanvas, lineHint = null) {
  const iso = isolateLeadingDigitCanvas(lineCanvas);
  if (!iso) return null;
  if (iso.looksLikeEleven) return { value: 11, conf: 95 };
  if (iso.looksLikeFive) return { value: 5, conf: 95 };
  if (iso.looksLikeNine && (lineHint === null || lineHint === 6 || lineHint === 9 || lineHint === 8)) {
    return { value: 9, conf: 92 };
  }
  if (iso.looksLikeSix && (lineHint !== 9 || iso.sixStrict)) return { value: 6, conf: 92 };

  const psmList = iso.singleDigitLikely ? ['10', '8', '7'] : ['7', '8'];
  for (const psm of psmList) {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: psm,
    });
    worker.__shParamKey = null;
    const dRes = await worker.recognize(iso.canvas);
    const dStr = String(dRes?.data?.text || '').replace(/\D/g, '');
    if (!dStr) continue;
    let val = clampInt(iso.singleDigitLikely ? dStr[0] : dStr.slice(0, 2), 0, 40, 0);
    if (val >= 25 && val % 10 === 1) val = Math.trunc(val / 10);
    if (
      iso.singleDigitLikely &&
      val === 3 &&
      iso.topLeftRatio > 0.34 &&
      iso.topLeftRatio - iso.topRightRatio > 0.14
    ) {
      val = 5;
    }
    if (val === 6 && lineHint === 9 && !iso.sixStrict) {
      val = 9;
    }
    const conf = Number(dRes?.data?.confidence) || 0;
    return { value: val, conf };
  }
  return null;
}

/**
 * Reads "X elimination(s)" using auto-stretched multi-pass crops, Live Capture structural digit classifier,
 * and PUBG Mobile singular/plural grammar checks ("1 elimination" vs "X eliminations").
 */
async function recognizeKillsInRow(worker, canvas, band, x, w, isGoldBg) {
  // Gold cards (#3+) clear emulator crate button (~0.719) & PhoneCast white scrollbar (~0.985+).
  // Dark cards (#1/#2) have no crate button or scrollbar, so keep wide 0.66..0.995 margin even on iPad 4:3.
  const kStart = isGoldBg ? 0.72 : 0.66;
  const kWidth = isGoldBg ? 0.255 : 0.335;
  const kx = x + w * kStart;
  const kw = w * kWidth;
  const padY = Math.max(1, Math.round(band.h * 0.085));
  const cropH = Math.max(8, band.h + padY * 2);
  // Keep upscaled digit height in Tesseract LSTM's optimal ~56-70px range at any screenshot resolution
  const scaleA = Math.max(1.4, Math.min(5.0, 56 / cropH));
  const scaleB = Math.max(1.7, Math.min(6.0, 67 / cropH));
  const scaleC = Math.max(1.8, Math.min(6.2, 70 / cropH));

  const lineCropA = prepareOcrCropCanvas(canvas, kx, band.y - padY, kw, cropH, {
    scale: scaleA,
    mode: isGoldBg ? 'blue' : 'luma',
    adaptiveBg: true,
    autoStretch: isGoldBg,
    bgMargin: isGoldBg ? 12 : 8,
    gain: isGoldBg ? 2.4 : 2.6,
    pad: 16,
  });

  await worker.setParameters({
    tessedit_char_whitelist: '',
    tessedit_pageseg_mode: '7',
  });
  const res1 = await worker.recognize(lineCropA);
  const meta1 = parseKillsLineMeta(res1?.data?.text);
  const conf1 = Number(res1?.data?.confidence) || 0;
  if (meta1.isSingular && (meta1.kills === null || meta1.kills <= 1)) {
    return 1;
  }

  // Verify leading digit on dedicated isolated numeric crop using Live Capture's structural classifier
  const d1 = await readIsolatedDigitCandidate(worker, lineCropA, meta1.kills);
  if (meta1.kills !== null && d1 !== null && meta1.kills === d1.value && !(meta1.isPlural && d1.value === 1)) {
    return meta1.kills;
  }

  // Cross-check with higher-resolution gentle luma/blue contrast crop when Pass 1 and isolated digit disagree or miss
  const lineCropB = prepareOcrCropCanvas(canvas, kx, band.y - padY, kw, cropH, {
    scale: scaleB,
    mode: isGoldBg ? 'blue' : 'luma',
    adaptiveBg: true,
    autoStretch: isGoldBg,
    bgMargin: isGoldBg ? 15 : 11,
    gain: isGoldBg ? 2.5 : 2.9,
    pad: 16,
  });
  await worker.setParameters({
    tessedit_char_whitelist: '',
    tessedit_pageseg_mode: '7',
  });
  const res2 = await worker.recognize(lineCropB);
  const meta2 = parseKillsLineMeta(res2?.data?.text);
  const conf2 = Number(res2?.data?.confidence) || 0;
  if (meta2.isSingular && (meta2.kills === null || meta2.kills <= 1)) {
    return 1;
  }

  const d2 = await readIsolatedDigitCandidate(worker, lineCropB, meta2.kills ?? meta1.kills);

  // 3rd pass: luma pass on gold cards, or ultra-gentle shadow-preserving pass on dark cards (protects '5' vs '3')
  const lineCropC = prepareOcrCropCanvas(canvas, kx, band.y - padY, kw, cropH, {
    scale: scaleC,
    mode: 'luma',
    adaptiveBg: true,
    autoStretch: true,
    bgMargin: isGoldBg ? 18 : 6,
    pad: 16,
  });
  await worker.setParameters({
    tessedit_char_whitelist: '',
    tessedit_pageseg_mode: '7',
  });
  worker.__shParamKey = null;
  const res3 = await worker.recognize(lineCropC);
  const meta3 = parseKillsLineMeta(res3?.data?.text);
  const conf3 = Number(res3?.data?.confidence) || 0;
  if (meta3.isSingular && (meta3.kills === null || meta3.kills <= 1)) {
    return 1;
  }
  const d3 = await readIsolatedDigitCandidate(worker, lineCropC, meta3.kills ?? meta2.kills ?? meta1.kills);

  const pluralSeen = meta1.isPlural || meta2.isPlural || meta3.isPlural;
  const votes = new Map();
  const addVote = (val, weight, conf = 80) => {
    if (val === null || val === undefined || !Number.isFinite(val)) return;
    // Scale down low-confidence guesses (e.g. isolated '6' guessed as '5' at conf=35)
    const confFactor = conf >= 75 ? 1 : conf >= 55 ? 0.65 : 0.25;
    // If line clearly says plural "eliminations", 1 is grammatically impossible in PUBG Mobile
    const wgt = (pluralSeen && val === 1 ? weight * 0.2 : weight) * confFactor;
    votes.set(val, (votes.get(val) || 0) + wgt);
  };
  addVote(d2?.value, 2.0, d2?.conf);
  addVote(d1?.value, 2.0, d1?.conf);
  addVote(d3?.value, 1.9, d3?.conf);
  addVote(meta2.kills, 1.9, conf2);
  addVote(meta3.kills, 1.8, conf3);
  addVote(meta1.kills, 1.6, conf1);

  let bestVal = null;
  let bestWeight = 0;
  for (const [val, wgt] of votes.entries()) {
    if (wgt > bestWeight) {
      bestWeight = wgt;
      bestVal = val;
    }
  }
  return bestVal ?? 0;
}

async function readRankBlockFromRegion(
  worker,
  canvas,
  ctx,
  { x, y, w, h, fixedRank = null, isGoldBg = true, allowZeroRank = false }
) {
  const rank = fixedRank || (await recognizeCardRankNumber(worker, canvas, { x, y, w, h }));
  if (!rank && !allowZeroRank) return null;

  // Stop IGN scan before the floating supply-crate button (~0.664 of right card width) so it never merges row 3 & 4
  const ignBands = detectActiveRowBands(ctx, x + w * 0.2, y + h * 0.04, w * 0.44, h * 0.92, 4, isGoldBg);
  // Also scan the right "X eliminations" column so players with blank/invisible IGNs (e.g. Rank 18 row 4: "2 eliminations") are never skipped
  const killStart = isGoldBg ? 0.72 : 0.66;
  const killWidth = isGoldBg ? 0.255 : 0.335;
  const killBands = detectActiveRowBands(ctx, x + w * killStart, y + h * 0.04, w * killWidth, h * 0.92, 4, isGoldBg);
  const bands = [...ignBands];
  for (const kb of killBands) {
    const kMid = kb.y + kb.h / 2;
    const matched = ignBands.some((ib) => Math.abs(ib.y + ib.h / 2 - kMid) <= Math.max(ib.h, kb.h) * 0.65);
    if (!matched && bands.length < 4) bands.push(kb);
  }
  bands.sort((a, b) => a.y - b.y);
  if (bands.length === 0) return null;

  const players = [];
  for (const band of bands) {
    const ignScale = Math.max(1.4, Math.min(4.0, 42 / Math.max(8, band.h)));
    const retryIgnScale = Math.max(1.8, Math.min(5.0, 56 / Math.max(8, band.h)));
    const ignCrop = prepareOcrCropCanvas(canvas, x + w * 0.2, band.y, w * 0.44, band.h, {
      scale: ignScale,
      mode: isGoldBg ? 'blue' : 'luma',
      adaptiveBg: true,
      bgMargin: isGoldBg ? 25 : 18,
      gain: 1.9,
      pad: 12,
    });
    await worker.setParameters({
      tessedit_char_whitelist: '',
      tessedit_pageseg_mode: '7',
    });
    worker.__shParamKey = null;
    const ignRes = await worker.recognize(ignCrop);
    let ign = cleanOcrIgnLine(ignRes?.data?.text);
    if (ign.length < 3) {
      const retryIgnCrop = prepareOcrCropCanvas(canvas, x + w * 0.205, band.y, w * 0.435, band.h, {
        scale: retryIgnScale,
        mode: isGoldBg ? 'blue' : 'luma',
        adaptiveBg: true,
        autoStretch: true,
        bgMargin: isGoldBg ? 16 : 10,
        pad: 14,
      });
      const retryRes = await worker.recognize(retryIgnCrop);
      const retryIgn = cleanOcrIgnLine(retryRes?.data?.text);
      if (retryIgn.length > ign.length) ign = retryIgn;
    }
    const rawKills = await recognizeKillsInRow(worker, canvas, band, x, w, isGoldBg);
    // Reject impossible single-player OCR hallucinations (e.g. "0"/"4" misread as "40" on blurry frames)
    const kills = rawKills > 25 ? 0 : rawKills;

    if (ign.length >= 2 || kills > 0) {
      players.push({ ign: ign || `Player ${players.length + 1}`, kills });
    }
  }

  if (players.length === 0) return null;
  const totalKills = players.reduce((s, p) => s + (Number(p.kills) || 0), 0);
  return { rank: rank || 0, players, totalKills };
}

/**
 * Repairs consecutive ranks within one screenshot's right column (always N, N+1, N+2)
 * using consensus anchors so missed/misread rank badges like 6, 7, 9, 11, or 15 recover cleanly.
 */
function repairConsecutiveRightRanks(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return [];
  const list = blocks.map((b, origIdx) => (b ? { ...b, _origIdx: origIdx } : null));
  let bestAnchorIdx = -1;
  let bestMatches = 0;

  for (let i = 0; i < list.length; i += 1) {
    const r = Number(list[i]?.rank) || 0;
    if (r < 3 || r > 25) continue;
    let matches = 0;
    for (let j = 0; j < list.length; j += 1) {
      const rj = Number(list[j]?.rank) || 0;
      if (rj >= 3 && rj === r + (j - i)) matches += 1;
    }
    if (matches > bestMatches || (matches === bestMatches && i > bestAnchorIdx)) {
      bestMatches = matches;
      bestAnchorIdx = i;
    }
  }

  if (bestAnchorIdx < 0) {
    const seen = new Set();
    return list.filter((b) => {
      if (!b || b.rank < 2 || b.rank > 25 || seen.has(b.rank)) return false;
      seen.add(b.rank);
      return true;
    });
  }

  const baseRank = list[bestAnchorIdx].rank;
  const repaired = [];
  const seen = new Set();
  for (let j = 0; j < list.length; j += 1) {
    const blk = list[j];
    if (!blk) continue;
    const expected = baseRank + (j - bestAnchorIdx);
    if (expected >= 3 && expected <= 25 && !seen.has(expected)) {
      seen.add(expected);
      blk.rank = expected;
      repaired.push(blk);
    }
  }
  return repaired;
}

export function computePostMatchRightSignature(ctx, geo) {
  if (!ctx || !geo || geo.rightPanelW < 40 || geo.leftCardH < 30) return null;
  const cols = 12;
  const rows = 24;
  const x0 = geo.rightPanelX + Math.round(geo.rightPanelW * 0.08);
  const w = Math.max(12, Math.round(geo.rightPanelW * 0.84));
  const y0 = geo.leftTop;
  const h = Math.max(24, Math.round(geo.leftCardH * 2.15));
  const out = new Float32Array(cols * rows);
  try {
    const img = ctx.getImageData(x0, y0, w, h).data;
    for (let ry = 0; ry < rows; ry += 1) {
      const py = Math.min(h - 1, Math.round(((ry + 0.5) * h) / rows));
      for (let cx = 0; cx < cols; cx += 1) {
        const px = Math.min(w - 1, Math.round(((cx + 0.5) * w) / cols));
        const idx = (py * w + px) * 4;
        out[ry * cols + cx] = 0.3 * img[idx] + 0.59 * img[idx + 1] + 0.11 * img[idx + 2];
      }
    }
    return out;
  } catch {
    return null;
  }
}

export function diffPostMatchSignatures(sigA, sigB) {
  if (!sigA || !sigB || sigA.length !== sigB.length || sigA.length === 0) return 999;
  let sum = 0;
  for (let i = 0; i < sigA.length; i += 1) sum += Math.abs(sigA[i] - sigB[i]);
  return sum / sigA.length;
}

/**
 * Extracts #1 (WWCD), #2 (2ND), and all visible right-column rank cards (#3..#22)
 * from a single Post-Match Result screen frame using a worker or worker pool.
 */
export async function extractPostMatchPageBlocksFromCanvas(
  canvas,
  ctx,
  workerOrPool,
  preGeo = null,
  { includeTopTwo = true, includeRight = true, skipClipped = true } = {}
) {
  const geo = preGeo || detectPostMatchResultScreen(ctx, canvas.width, canvas.height);
  if (!geo) {
    return {
      ok: false,
      reason: 'NOT_RESULT_SCREEN',
      geo: null,
      blocks: [],
      rightBlocks: [],
      rightOverlayMeta: [],
    };
  }

  const exec =
    workerOrPool && typeof workerOrPool.withWorker === 'function'
      ? workerOrPool
      : { withWorker: (fn) => fn(workerOrPool) };

  const leftPad = Math.round(geo.leftPanelW * 0.14);
  const scanLeftX = Math.max(8, geo.leftPanelX - leftPad);
  const scanLeftW = geo.leftPanelW + (geo.leftPanelX - scanLeftX);

  const tasks = [];
  if (includeTopTwo) {
    tasks.push(
      exec.withWorker((w) =>
        readRankBlockFromRegion(w, canvas, ctx, {
          x: scanLeftX,
          y: geo.leftTop,
          w: scanLeftW,
          h: geo.leftCardH,
          fixedRank: 1,
          isGoldBg: false,
        })
      ),
      exec.withWorker((w) =>
        readRankBlockFromRegion(w, canvas, ctx, {
          x: scanLeftX,
          y: geo.leftTop + geo.leftCardH + 4,
          w: scanLeftW,
          h: Math.round(geo.leftCardH * 1.05),
          fixedRank: 2,
          isGoldBg: false,
        })
      )
    );
  }
  const rightTaskSlots = [];
  const rightList = geo.rightBlocks || [];
  if (includeRight) {
    for (const blk of rightList) {
      if (skipClipped && blk.isClipped) {
        rightTaskSlots.push(null);
      } else {
        rightTaskSlots.push(
          exec.withWorker((w) =>
            readRankBlockFromRegion(w, canvas, ctx, {
              x: geo.rightPanelX,
              y: blk.top,
              w: geo.rightPanelW,
              h: blk.height,
              isGoldBg: true,
              allowZeroRank: true,
            })
          )
        );
      }
    }
  }

  const [settledTop, settledRight] = await Promise.all([
    Promise.all(tasks),
    Promise.all(rightTaskSlots.map((p) => (p ? p : Promise.resolve(null)))),
  ]);
  const blocks = [];
  if (includeTopTwo) {
    if (settledTop[0]) blocks.push(settledTop[0]);
    if (settledTop[1]) blocks.push(settledTop[1]);
  }
  const rightBlocks = includeRight ? repairConsecutiveRightRanks(settledRight) : [];
  for (const rb of rightBlocks) blocks.push(rb);

  // Align overlay labels strictly 1-to-1 by original block index so two cards NEVER show the same rank label
  const repairedByIdx = new Map(rightBlocks.map((rb) => [rb._origIdx, rb]));
  const rightOverlayMeta = rightList.map((blk, idx) => {
    if (skipClipped && blk.isClipped) return { isClipped: true };
    const raw = settledRight[idx];
    if (!raw) return { isClipped: false };
    const repaired = repairedByIdx.get(idx);
    return {
      isClipped: false,
      rank: repaired?.rank || null,
      totalKills: raw.totalKills ?? 0,
    };
  });

  return { ok: true, reason: 'OK', geo, blocks, rightBlocks, rightOverlayMeta };
}

/**
 * Audits Result screen completeness (missing ranks 1..N, incomplete squads, PUBG Kill Conservation Law).
 * Uses the actual scanned player count and team count × 4 ceiling so incomplete Sheets don't false-alarm.
 */
export function auditResultCompleteness(blocksByRank, expectedTeams = 0, _expectedTotalPlayers = 0) {
  const target = Math.max(0, Number(expectedTeams) || 0);
  const presentRanks = Array.from(blocksByRank.keys()).sort((a, b) => a - b);
  const maxSeen = presentRanks.length ? presentRanks[presentRanks.length - 1] : 0;
  const checkUpTo = target >= 2 ? target : maxSeen;
  const missingRanks = [];
  const incompleteRanks = [];
  let totalKills = 0;
  let scannedPlayers = 0;

  for (let rk = 1; rk <= checkUpTo; rk += 1) {
    const blk = blocksByRank.get(rk);
    if (!blk) {
      missingRanks.push(rk);
      continue;
    }
    totalKills += Math.max(0, Number(blk.totalKills) || 0);
    scannedPlayers += blk.players?.length || 0;
    if ((blk.players?.length || 0) < 2) {
      incompleteRanks.push(rk);
    }
  }

  // PUBG Physics: total eliminations cannot exceed actual lobby players minus 1 (never undercount incomplete Sheets)
  const initialPlayers = Math.max(4, checkUpTo * 4, scannedPlayers);
  const maxPossibleKills = Math.max(1, initialPlayers - 1);
  const conservationOk = totalKills <= maxPossibleKills;
  return {
    checkUpTo,
    initialPlayers,
    missingRanks,
    incompleteRanks,
    totalKills,
    maxPossibleKills,
    conservationOk,
    complete: missingRanks.length === 0 && incompleteRanks.length === 0 && conservationOk,
  };
}

/**
 * Matches collected rank blocks (#1..#N) uniquely against the Attendance Roster,
 * computes match MVP, and infers the final missing 0-kill team when only 1 remains.
 */
export function finalizeMatchResultBlocks(blocksByRank, attendanceRoster = []) {
  const sortedBlocks = Array.from(blocksByRank.values()).sort((a, b) => a.rank - b.rank);
  const activeRoster = (Array.isArray(attendanceRoster) ? attendanceRoster : []).filter((t) => {
    if (!t) return false;
    if (Array.isArray(t.players) && t.players.length > 0) return true;
    const name = String(t.teamName || '').trim();
    return Boolean(t.teamTag || (name && !/^(TEAM|SQUAD|SLOT)\s*\d*$/i.test(name)));
  });

  // Assign each Rank block to a unique Attendance team (greedy best score prevents duplicates)
  const assignments = new Map();
  const usedSlots = new Set();
  const rankCandidates = sortedBlocks
    .map((blk) => ({ blk, best: matchBlockToAttendance(blk.players, activeRoster) }))
    .sort((a, b) => (b.best.score || 0) - (a.best.score || 0));

  for (const { blk, best } of rankCandidates) {
    const match =
      best.slot && !usedSlots.has(best.slot)
        ? best
        : matchBlockToAttendance(blk.players, activeRoster, usedSlots);
    if (match.slot) usedSlots.add(match.slot);
    assignments.set(blk.rank, match);
  }

  let topMvp = { ign: '', kills: -1, teamName: '', slot: null };

  const matchedResults = sortedBlocks.map((blk) => {
    const match = assignments.get(blk.rank) || {
      slot: null,
      teamName: '',
      teamTag: '',
      logoUrl: '',
      confidence: 0,
      matchedPlayers: [],
    };
    const rosterTeam = match.slot ? activeRoster.find((t) => t.slot === match.slot) : null;
    const claimedIgns = new Set(match.matchedPlayers.map((mp) => mp.canonicalIgn));
    const remainingRosterIgns = rosterTeam
      ? (rosterTeam.players || []).filter((ign) => !claimedIgns.has(ign))
      : [];
    const unresolvedIdx = [];
    const preResolved = blk.players.map((bp, idx) => {
      const pair = match.matchedPlayers.find((mp) => mp.rawIgn === bp.ign);
      if (pair?.canonicalIgn) {
        return { ign: pair.canonicalIgn, rawIgn: bp.ign, kills: bp.kills };
      }
      unresolvedIdx.push(idx);
      return { ign: bp.ign, rawIgn: bp.ign, kills: bp.kills };
    });
    if (unresolvedIdx.length === 1 && remainingRosterIgns.length === 1) {
      preResolved[unresolvedIdx[0]].ign = remainingRosterIgns[0];
    }
    const resolvedPlayers = preResolved.map((rp) => {
      if (rp.kills > topMvp.kills) {
        topMvp = {
          ign: rp.ign,
          kills: rp.kills,
          teamName: match.teamName || `RANK #${blk.rank}`,
          slot: match.slot,
        };
      }
      return rp;
    });

    return {
      rank: blk.rank,
      slot: match.slot,
      teamName: match.teamName,
      teamTag: match.teamTag || '',
      logoUrl: match.logoUrl || '',
      confidence: match.confidence,
      totalKills: blk.totalKills,
      players: resolvedPlayers,
    };
  });

  // Auto-identify the last missing team ONLY when it is the bottom rank (admin skipped scrolling to final 0-kill team).
  // Never fabricate a 0-kill team in a mid-table rank gap (e.g. missing #3/#5 due to OCR drop/shift).
  const unmatchedTeams = activeRoster.filter((t) => !usedSlots.has(t.slot));
  if (unmatchedTeams.length === 1 && matchedResults.length >= Math.max(2, activeRoster.length - 1)) {
    const presentRanks = new Set(matchedResults.map((r) => r.rank));
    const maxRank = matchedResults.reduce((m, r) => Math.max(m, r.rank), 0);
    let missingRank = 0;
    for (let rk = 1; rk <= Math.max(maxRank + 1, activeRoster.length); rk += 1) {
      if (!presentRanks.has(rk)) {
        missingRank = rk;
        break;
      }
    }
    if (missingRank > 0 && missingRank >= maxRank) {
      const lastTeam = unmatchedTeams[0];
      matchedResults.push({
        rank: missingRank,
        slot: lastTeam.slot,
        teamName: lastTeam.teamName,
        teamTag: lastTeam.teamTag || '',
        logoUrl: lastTeam.logoUrl || '',
        confidence: 100,
        totalKills: 0,
        autoInferred: true,
        players: (lastTeam.players || []).map((ign) => ({ ign, rawIgn: ign, kills: 0 })),
      });
      matchedResults.sort((a, b) => a.rank - b.rank);
    }
  }

  // Remap impossible out-of-range rank (e.g. #21 in a 20-team lobby) into the missing 1..N rank slot
  if (activeRoster.length >= 2) {
    const present = new Set(matchedResults.map((r) => r.rank));
    const missingInRange = [];
    for (let rk = 1; rk <= activeRoster.length; rk += 1) {
      if (!present.has(rk)) missingInRange.push(rk);
    }
    const overRange = matchedResults.filter((r) => r.rank > activeRoster.length);
    if (overRange.length === 1 && missingInRange.length === 1) {
      overRange[0].rank = missingInRange[0];
      matchedResults.sort((a, b) => a.rank - b.rank);
    }
  }

  const remainingUnmatched = activeRoster
    .filter((t) => !matchedResults.some((r) => r.slot === t.slot))
    .map((t) => ({ slot: t.slot, teamName: t.teamName || '' }));

  return {
    results: matchedResults,
    mvp: topMvp.kills >= 0 ? topMvp : null,
    unmatchedTeams: remainingUnmatched,
  };
}

/**
 * Extracts Match Placement + Player Eliminations + MVP from SS1..SS7 PUBG End-of-Match screenshots,
 * deduplicates overlapping ranks, and maps each rank to the Attendance Roster.
 */
export async function extractMatchResultsFromFiles(files, attendanceRoster = [], onProgress) {
  const fileList = Array.from(files || []).filter(
    (f) => f && String(f.type || '').startsWith('image/')
  );
  if (fileList.length === 0) {
    throw new Error('Pilih sekurang-kurangnya 1 screenshot Result (SS1-SS7).');
  }

  const worker = await createWorker('eng');
  const blocksByRank = new Map();

  try {
    for (let fIdx = 0; fIdx < fileList.length; fIdx += 1) {
      onProgress?.({
        phase: 'result',
        current: fIdx + 1,
        total: fileList.length,
        pct: Math.round(((fIdx + 0.2) / fileList.length) * 100),
        label: `Memproses Result ${fIdx + 1}/${fileList.length}…`,
      });

      const { canvas, ctx, width, height } = await loadImageToCanvas(fileList[fIdx], 1080);
      const geo = detectResultTableGeometry(ctx, width, height);
      const candidates = [];

      // geo.leftPanelX already locks onto the real Card #1 left border (since d9c6ca0); no extra leftPad needed
      const scanLeftX = geo.leftPanelX;
      const scanLeftW = geo.leftPanelW;

      if (!blocksByRank.has(1)) {
        const b1 = await readRankBlockFromRegion(worker, canvas, ctx, {
          x: scanLeftX,
          y: geo.leftTop,
          w: scanLeftW,
          h: geo.leftCardH,
          fixedRank: 1,
          isGoldBg: false,
        });
        if (b1) candidates.push(b1);
      }
      if (!blocksByRank.has(2)) {
        const b2 = await readRankBlockFromRegion(worker, canvas, ctx, {
          x: scanLeftX,
          y: geo.leftTop + geo.leftCardH + 4,
          w: scanLeftW,
          h: Math.round(geo.leftCardH * 1.05),
          fixedRank: 2,
          isGoldBg: false,
        });
        if (b2) candidates.push(b2);
      }

      const rightRaw = [];
      for (const blk of geo.rightBlocks) {
        const parsed = await readRankBlockFromRegion(worker, canvas, ctx, {
          x: geo.rightPanelX,
          y: blk.top,
          w: geo.rightPanelW,
          h: blk.height,
          isGoldBg: true,
          allowZeroRank: true,
        });
        rightRaw.push(parsed);
      }
      for (const item of repairConsecutiveRightRanks(rightRaw)) {
        candidates.push(item);
      }

      for (const cand of candidates) {
        const prev = blocksByRank.get(cand.rank);
        if (
          !prev ||
          cand.players.length > prev.players.length ||
          (cand.players.length === prev.players.length && cand.totalKills > prev.totalKills)
        ) {
          blocksByRank.set(cand.rank, cand);
        }
      }

      onProgress?.({
        phase: 'result',
        current: fIdx + 1,
        total: fileList.length,
        pct: Math.round(((fIdx + 1) / fileList.length) * 100),
        label: `Result ${fIdx + 1}/${fileList.length} siap (${blocksByRank.size} rank dikesan)`,
      });
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  return finalizeMatchResultBlocks(blocksByRank, attendanceRoster);
}

/**
 * Verifies whether a canvas displays the official PUBG Mobile Post-Match Result screen
 * (gold right-column spine + top-center yellow PUBG badge + dark #1/#2 left panel + warm gold right cards).
 * Returns result geometry when unmistakably matched, or `null` otherwise.
 */
export function detectPostMatchResultScreen(ctx, width, height) {
  if (!ctx || width < 480 || height < 270) return null;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  // 1. Check solid vertical yellow/gold spine separating Left (#1/#2) and Right (#3..#19) columns
  const { bestGoldCount, splitTop, splitBottom } = findResultGoldSpine(imgData, width, height);
  const minSpineSamples = Math.max(32, Math.round(height * 0.08));
  if (bestGoldCount < minSpineSamples || splitBottom - splitTop < height * 0.45) {
    return null;
  }

  // 2. Check top-center yellow "PUBG MOBILE" badge (widened for iPad 4:3 letterbox & asymmetric notches)
  let badgeGold = 0;
  for (let y = Math.round(height * 0.01); y <= Math.round(height * 0.22); y += 2) {
    for (let x = Math.round(width * 0.39); x <= Math.round(width * 0.61); x += 2) {
      const idx = (y * width + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r > 155 && g > 105 && b < 90 && r - b > 80) badgeGold += 1;
    }
  }
  if (badgeGold < 16) return null;

  const geo = detectResultTableGeometry(ctx, width, height);
  if (geo.leftCardH < 60 || geo.leftPanelW < 80) return null;

  // 3. Left (#1/#2) cards must have dark background, while Right (#3+) cards have warm olive/gold tint
  let leftDark = 0;
  let leftTotal = 0;
  let leftSum = 0;
  for (let y = geo.leftTop + 8; y < Math.min(height, geo.leftTop + geo.leftCardH * 2); y += 4) {
    for (let x = geo.leftPanelX + 8; x < geo.leftPanelX + geo.leftPanelW - 8; x += 6) {
      const idx = (y * width + x) * 4;
      const lum = 0.3 * imgData[idx] + 0.59 * imgData[idx + 1] + 0.11 * imgData[idx + 2];
      leftSum += lum;
      leftTotal += 1;
      if (lum < 44) leftDark += 1;
    }
  }
  const leftMean = leftTotal ? leftSum / leftTotal : 99;
  const leftDarkRatio = leftTotal ? leftDark / leftTotal : 0;
  if (leftMean > 38 || leftDarkRatio < 0.55) return null;

  let rightRB = 0;
  let rightTot = 0;
  for (let y = geo.leftTop + 12; y < Math.min(height, geo.leftTop + geo.leftCardH * 1.8); y += 4) {
    for (
      let x = geo.rightPanelX + Math.round(geo.rightPanelW * 0.18);
      x < geo.rightPanelX + Math.round(geo.rightPanelW * 0.72);
      x += 6
    ) {
      const idx = (y * width + x) * 4;
      rightRB += imgData[idx] - imgData[idx + 2];
      rightTot += 1;
    }
  }
  const meanRightRB = rightTot ? rightRB / rightTot : 0;
  if (meanRightRB < 16) return null;

  return geo;
}

function buildResultRosterFromRows(sheetRows = []) {
  return (Array.isArray(sheetRows) ? sheetRows : [])
    .filter((r) => r && !r.hidden && !r.locked)
    .map((r, idx) => {
      const slot = Number(r.slot) || idx + 1;
      const players = Array.isArray(r.players)
        ? r.players.map((s) => String(s || '').trim()).filter(Boolean)
        : String(r.players || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      const teamName = String(r.teamName || '').trim();
      const teamTag = String(r.teamTag || '').trim();
      const hasRealName = Boolean(teamTag || (teamName && !/^(TEAM|SQUAD|SLOT)\s*\d*$/i.test(teamName)));
      if (players.length === 0 && !hasRealName) return null;
      return {
        slot,
        rowId: r.id || null,
        teamName,
        teamTag,
        logoUrl: r.logoUrl || '',
        players,
      };
    })
    .filter(Boolean);
}

function isConfidentTopTwoMatch(match, rosterTeam) {
  if (!match?.slot) return false;
  const matchedCount = match.matchedPlayers?.length || 0;
  const rosterCount = rosterTeam?.players?.length || 0;
  if (matchedCount >= 2) return true;
  if (matchedCount === 1 && (match.confidence >= 72 || rosterCount <= 1)) return true;
  if (matchedCount === 0 && rosterCount === 0 && match.score >= 1.1) return true;
  return false;
}

function resolveMatchedBlockSummary(blk, match, rosterTeam) {
  const claimedIgns = new Set((match.matchedPlayers || []).map((mp) => mp.canonicalIgn));
  const remainingRosterIgns = rosterTeam
    ? (rosterTeam.players || []).filter((ign) => !claimedIgns.has(ign))
    : [];
  const unresolvedIdx = [];
  const preResolved = (blk.players || []).map((bp, idx) => {
    const pair = (match.matchedPlayers || []).find((mp) => mp.rawIgn === bp.ign);
    if (pair?.canonicalIgn) {
      return { ign: pair.canonicalIgn, kills: Math.max(0, Number(bp.kills) || 0) };
    }
    unresolvedIdx.push(idx);
    return { ign: bp.ign, kills: Math.max(0, Number(bp.kills) || 0) };
  });
  if (unresolvedIdx.length === 1 && remainingRosterIgns.length === 1) {
    preResolved[unresolvedIdx[0]].ign = remainingRosterIgns[0];
  }
  return {
    rank: blk.rank,
    slot: match.slot,
    rowId: rosterTeam?.rowId || null,
    teamName: match.teamName || `SLOT #${String(match.slot).padStart(2, '0')}`,
    confidence: match.confidence || 0,
    matchedCount: match.matchedPlayers?.length || 0,
    totalKills: Math.min(45, Math.max(0, Number(blk.totalKills) || 0)),
    players: preResolved,
  };
}

/**
 * Extracts strictly #1 (WWCD) and #2 (2nd Place) from the default post-match Result screen
 * without requiring any scrolling, enforcing strict roster match confidence on both teams.
 */
export async function extractPostMatchTopTwoFromCanvas(
  canvas,
  ctx,
  workerOrPool,
  sheetRows = [],
  preGeo = null
) {
  const geo = preGeo || detectPostMatchResultScreen(ctx, canvas.width, canvas.height);
  if (!geo) return { ok: false, reason: 'NOT_RESULT_SCREEN', wwcd: null, second: null };

  const activeRoster = buildResultRosterFromRows(sheetRows);
  if (activeRoster.length < 2) {
    return { ok: false, reason: 'INSUFFICIENT_ROSTER', geo, wwcd: null, second: null };
  }

  const exec =
    workerOrPool && typeof workerOrPool.withWorker === 'function'
      ? workerOrPool
      : {
          withWorker: (fn) => fn(workerOrPool),
        };

  // geo.leftPanelX already locks onto the real Card #1 left border (since d9c6ca0); no extra leftPad needed
  const scanLeftX = geo.leftPanelX;
  const scanLeftW = geo.leftPanelW;

  const [b1, b2] = await Promise.all([
    exec.withWorker((w) =>
      readRankBlockFromRegion(w, canvas, ctx, {
        x: scanLeftX,
        y: geo.leftTop,
        w: scanLeftW,
        h: geo.leftCardH,
        fixedRank: 1,
        isGoldBg: false,
      })
    ),
    exec.withWorker((w) =>
      readRankBlockFromRegion(w, canvas, ctx, {
        x: scanLeftX,
        y: geo.leftTop + geo.leftCardH + 4,
        w: scanLeftW,
        h: geo.leftCardH,
        fixedRank: 2,
        isGoldBg: false,
      })
    ),
  ]);

  if (!b1 || !b2 || (b1.players?.length || 0) === 0 || (b2.players?.length || 0) === 0) {
    return { ok: false, reason: 'TOP2_UNREADABLE', geo, wwcd: null, second: null };
  }

  // Assign #1 and #2 uniquely prioritizing highest match score so the stronger match picks first
  const m1Raw = matchBlockToAttendance(b1.players, activeRoster);
  const m2Raw = matchBlockToAttendance(b2.players, activeRoster);
  let m1 = m1Raw;
  let m2 = m2Raw;
  if (m1.slot && m2.slot && m1.slot === m2.slot) {
    if ((m1.score || 0) >= (m2.score || 0)) {
      m2 = matchBlockToAttendance(b2.players, activeRoster, new Set([m1.slot]));
    } else {
      m1 = matchBlockToAttendance(b1.players, activeRoster, new Set([m2.slot]));
    }
  }

  const r1 = m1.slot ? activeRoster.find((t) => t.slot === m1.slot) : null;
  const r2 = m2.slot ? activeRoster.find((t) => t.slot === m2.slot) : null;
  if (
    !m1.slot ||
    !m2.slot ||
    m1.slot === m2.slot ||
    !isConfidentTopTwoMatch(m1, r1) ||
    !isConfidentTopTwoMatch(m2, r2)
  ) {
    return {
      ok: false,
      reason: 'LOW_CONFIDENCE_MATCH',
      geo,
      wwcd: null,
      second: null,
    };
  }

  return {
    ok: true,
    reason: 'OK',
    geo,
    wwcd: resolveMatchedBlockSummary(b1, m1, r1),
    second: resolveMatchedBlockSummary(b2, m2, r2),
  };
}

/**
 * Aggregates cumulative kills per player across multiple scanned matches in a Scrim session.
 */
export function computeScrimMvpLeaderboard(scannedMatchesByIdx = {}) {
  const playerMap = new Map();
  for (const [mIdxStr, matchScan] of Object.entries(scannedMatchesByIdx || {})) {
    const matchNo = Number(mIdxStr) + 1;
    for (const row of matchScan?.results || []) {
      for (const p of row.players || []) {
        const ign = String(p?.ign || '').trim();
        const key = normalizeIgnCore(ign);
        if (!ign || !key) continue;
        const prev = playerMap.get(key) || {
          key,
          ign,
          teamName: row.teamName || '',
          totalKills: 0,
          matchesPlayed: 0,
          matchBreakdown: {},
        };
        prev.totalKills += Math.max(0, Number(p.kills) || 0);
        prev.matchesPlayed += 1;
        prev.matchBreakdown[matchNo] = Math.max(0, Number(p.kills) || 0);
        if (row.teamName && !prev.teamName) prev.teamName = row.teamName;
        playerMap.set(key, prev);
      }
    }
  }
  return Array.from(playerMap.values()).sort(
    (a, b) =>
      b.totalKills - a.totalKills ||
      b.matchesPlayed - a.matchesPlayed ||
      a.ign.localeCompare(b.ign)
  );
}
