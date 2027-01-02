/**
 * Pure Canvas 2D renderer for WWCD Bumper Template 2 ("Gold Kinetic").
 * Precision-matched to the reference video: auto-fitted ultra-condensed typography,
 * hairline vector outlines, dark espresso carbon-weave sheen with crisp curved bronze
 * rims, curved-slash chicken platter offscreen silhouette, connected C-bar zoom slam,
 * slatted gold->dark reveal transition (zero blank frames), and clean non-overlapping HUD.
 */

export const WWCD_T2_FINAL_START_MS = 2800;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInOutQuart = (t) =>
  t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;

function hexToRgb(hex, fallback = [12, 7, 3]) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// Deterministic pseudo-random for Phase 4 letter-by-letter kinetic flicker
function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Draws the roast-chicken-on-trapezoid-platter onto an isolated canvas with
 * crisp curved black slash separating the right drumstick from the breast dome
 * (matching reference frame t=0.25s cleanly with zero overdraw artifacts).
 */
function buildChickenSprite(colorHex) {
  if (typeof document === 'undefined') return null;
  const cw = 900;
  const ch = 570;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d');
  g.save();
  g.scale(cw / 1200, ch / 760);
  g.fillStyle = colorHex;

  // Breast dome body + tail nub (left)
  g.beginPath();
  g.moveTo(165, 368);
  g.bezierCurveTo(222, 178, 420, 82, 682, 108);
  g.bezierCurveTo(646, 196, 622, 310, 646, 434);
  g.lineTo(760, 434);
  g.bezierCurveTo(735, 466, 690, 474, 625, 474);
  g.lineTo(225, 474);
  g.bezierCurveTo(132, 468, 76, 418, 112, 355);
  g.bezierCurveTo(135, 336, 154, 348, 165, 368);
  g.closePath();
  g.fill();

  // Drumstick & thigh (right)
  g.beginPath();
  g.moveTo(705, 134);
  g.bezierCurveTo(765, 96, 862, 118, 932, 186);
  g.bezierCurveTo(985, 236, 1034, 172, 1068, 88);
  g.bezierCurveTo(1096, 36, 1152, 54, 1130, 110);
  g.bezierCurveTo(1168, 114, 1164, 176, 1110, 182);
  g.bezierCurveTo(1070, 260, 996, 366, 884, 420);
  g.bezierCurveTo(785, 466, 692, 474, 645, 474);
  g.bezierCurveTo(622, 348, 642, 212, 705, 134);
  g.closePath();
  g.fill();

  // Carve crisp curved diagonal slash + tapered underside arc like reference t=0.25s
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  g.beginPath();
  g.moveTo(676, 78);
  g.bezierCurveTo(628, 184, 608, 304, 628, 434);
  g.lineTo(654, 432);
  g.bezierCurveTo(638, 310, 658, 194, 712, 92);
  g.closePath();
  g.fill();

  g.beginPath();
  g.moveTo(718, 444);
  g.bezierCurveTo(818, 424, 916, 372, 1004, 286);
  g.lineTo(1038, 316);
  g.bezierCurveTo(942, 412, 838, 466, 718, 470);
  g.closePath();
  g.fill();

  g.globalCompositeOperation = 'source-over';
  g.fillStyle = colorHex;

  // Clean trapezoid serving platter with crisp dark horizontal gap beneath body
  g.beginPath();
  g.moveTo(42, 526);
  g.lineTo(1140, 526);
  g.bezierCurveTo(1118, 622, 1062, 698, 990, 706);
  g.lineTo(182, 706);
  g.bezierCurveTo(114, 698, 60, 622, 42, 526);
  g.closePath();
  g.fill();

  g.restore();
  return c;
}

function drawImageContain(ctx, img, cx, cy, maxW, maxH) {
  if (!img) return;
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.min(maxW / iw, maxH / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
}

function drawImageBottomAnchored(ctx, img, cx, bottomY, maxW, maxH) {
  if (!img) return;
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.min(maxW / iw, maxH / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, cx - dw / 2, bottomY - dh, dw, dh);
}

const FONT_STACK = 'Impact, "Arial Narrow", "Bahnschrift Condensed", sans-serif';
const BASE_FONT_PX = 160;
const BASE_CAP_H = 128; // empirical Impact cap height at 160px

/**
 * Draws a single row strictly auto-fitted to `[targetW, targetH]` so long or custom
 * phrases NEVER overflow the frame, with crisp non-bloated hairline stroke outlines.
 */
function drawFittedRow(ctx, text, cx, cy, targetW, targetH, opts = {}) {
  const {
    fill = null,
    stroke = null,
    strokePx = 1.35,
    letterSpacing = 2,
    scaleMul = 1.0,
    skewX = 0,
    maxNaturalScaleX = 0.92,
  } = opts;
  const str = String(text || '').toUpperCase();
  if (!str) return { w: 0, h: 0 };

  ctx.save();
  ctx.font = `900 ${BASE_FONT_PX}px ${FONT_STACK}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${letterSpacing}px`;
  const rawW = Math.max(1, ctx.measureText(str).width);
  const sy = (targetH / BASE_CAP_H) * scaleMul;
  const sxFit = (targetW / rawW) * scaleMul;
  const sx = Math.min(sxFit, sy * maxNaturalScaleX);

  ctx.translate(cx, cy);
  if (skewX) ctx.transform(1, 0, skewX, 1, 0, 0);
  ctx.scale(sx, sy);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(0.8, strokePx / Math.sqrt(Math.max(0.15, sx * sy)));
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeText(str, 0, 4);
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillText(str, 0, 4);
  }
  ctx.restore();
  return { w: rawW * sx, h: BASE_CAP_H * sy };
}

/**
 * Phase 4 kinetic letter-by-letter fill-in flicker matching REF t=2.22s–2.47s:
 * strictly auto-fitted to `[targetW, targetH]` with hairline outline & staged taupe fill.
 */
function drawFittedFlickerRow(ctx, text, cx, cy, targetW, targetH, opts = {}) {
  const { inkColor, p = 0, letterSpacing = 2, maxNaturalScaleX = 0.92 } = opts;
  const str = String(text || '').toUpperCase();
  if (!str) return;

  ctx.save();
  ctx.font = `900 ${BASE_FONT_PX}px ${FONT_STACK}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  const chars = Array.from(str);
  const widths = chars.map((ch) => ctx.measureText(ch).width + letterSpacing);
  const rawW = Math.max(1, widths.reduce((a, b) => a + b, 0) - letterSpacing);
  const sy = targetH / BASE_CAP_H;
  const sx = Math.min(targetW / rawW, sy * maxNaturalScaleX);

  ctx.translate(cx, cy);
  ctx.scale(sx, sy);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const strokeW = Math.max(0.85, 1.35 / Math.sqrt(Math.max(0.15, sx * sy)));
  const stepIdx = Math.floor(p * 12);
  let x = -rawW / 2;

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const cw = widths[i];
    if (ch !== ' ') {
      const rnd = hash01(i * 19.7 + stepIdx * 11.3);
      const lockAt = 0.35 + (i / Math.max(1, chars.length - 1)) * 0.45;
      const isSolid = p >= 0.86 || (p >= lockAt && rnd > 0.25) || (p > 0.06 && rnd > 0.62);
      const isDim = !isSolid && p > 0.14 && rnd > 0.3;

      ctx.strokeStyle = inkColor;
      ctx.lineWidth = strokeW;
      ctx.lineJoin = 'round';
      ctx.strokeText(ch, x, 4);

      if (isSolid) {
        ctx.fillStyle = inkColor;
        ctx.fillText(ch, x, 4);
      } else if (isDim) {
        ctx.fillStyle = rgba(inkColor, 0.42);
        ctx.fillText(ch, x, 4);
      }
    }
    x += cw;
  }
  ctx.restore();
}

export function createWwcdTemplate2Renderer(W = 1280, H = 720) {
  let darkBgCanvas = null;
  let darkBgKey = '';
  let goldBgCanvas = null;
  let goldBgKey = '';
  let chickenSprites = {};
  let squadPhotoImg = null;
  let squadPhotoUrlLoaded = '';

  function getChickenSprite(colorHex) {
    if (!chickenSprites[colorHex]) {
      chickenSprites[colorHex] = buildChickenSprite(colorHex);
    }
    return chickenSprites[colorHex];
  }

  function ensureDarkBg(cfg) {
    const key = `${cfg.t2BgColor}|${cfg.t2SheenColor}|${cfg.t2GoldColor}`;
    if (darkBgCanvas && darkBgKey === key) return darkBgCanvas;
    darkBgKey = key;
    if (typeof document === 'undefined') return null;

    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const [br, bg, bb] = hexToRgb(cfg.t2BgColor, [12, 7, 3]);
    const [sr, sg, sb] = hexToRgb(cfg.t2SheenColor, [208, 157, 108]);

    // Deep dark espresso base matching reference contrast (far darker than v1!)
    const tw = 320;
    const th = 180;
    const tc = document.createElement('canvas');
    tc.width = tw;
    tc.height = th;
    const tg = tc.getContext('2d');
    const img = tg.createImageData(tw, th);
    const d = img.data;
    for (let y = 0; y < th; y += 1) {
      const ny = y / th;
      for (let x = 0; x < tw; x += 1) {
        const nx = x / tw;
        // Tight diagonal satin shaft upper-right corner (not a muddy center blob)
        const dBeam = nx * 0.78 + ny * 0.62 - 0.96;
        const beam =
          Math.exp(-(dBeam * dBeam) / 0.011) *
          (0.18 + 0.82 * clamp01(nx * 1.15 - ny * 0.45 + 0.1));
        const cornerGlow = Math.exp(-((nx - 0.96) ** 2 + (ny - 0.04) ** 2) / 0.08) * 0.34;
        const rimLeft = Math.exp(-((nx * 0.88 + ny * 0.46 - 0.08) ** 2) / 0.0022) * 0.25;
        const lum = clamp01(beam * 0.62 + cornerGlow + rimLeft);
        const idx = (y * tw + x) * 4;
        d[idx] = Math.round(br * 0.75 + (sr - br * 0.75) * lum);
        d[idx + 1] = Math.round(bg * 0.75 + (sg - bg * 0.75) * lum);
        d[idx + 2] = Math.round(bb * 0.75 + (sb - bb * 0.75) * lum);
        d[idx + 3] = 255;
      }
    }
    tg.putImageData(img, 0, 0);
    g.drawImage(tc, 0, 0, W, H);

    // Subtle diagonal carbon-weave lines concentrated lightly over frame
    g.save();
    g.strokeStyle = rgba(cfg.t2SheenColor, 0.065);
    g.lineWidth = 1;
    for (let i = -H; i < W + H; i += 6) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i - H * 0.85, H);
      g.stroke();
    }
    g.restore();

    // Crisp sweeping metallic bronze arc rims matching REF t=1.00s & t=1.50s
    g.save();
    g.strokeStyle = rgba(cfg.t2GoldColor || '#E4BE84', 0.42);
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(W * 0.05, H * 0.04, W * 1.03, 0.05, 0.62);
    g.stroke();
    g.strokeStyle = rgba(cfg.t2SheenColor || '#D09D6C', 0.26);
    g.lineWidth = 18;
    g.beginPath();
    g.arc(W * 0.05, H * 0.04, W * 1.06, 0.02, 0.65);
    g.stroke();
    // Subtle dark-bronze curved bracket top-left
    g.strokeStyle = rgba(cfg.t2SheenColor || '#D09D6C', 0.22);
    g.lineWidth = 2;
    g.beginPath();
    g.arc(W * 0.85, H * 0.92, W * 0.92, Math.PI * 1.1, Math.PI * 1.32);
    g.stroke();
    g.restore();

    darkBgCanvas = c;
    return c;
  }

  function ensureGoldBg(cfg) {
    const key = `${cfg.t2GoldColor}`;
    if (goldBgCanvas && goldBgKey === key) return goldBgCanvas;
    goldBgKey = key;
    if (typeof document === 'undefined') return null;

    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const [gr, gg, gb] = hexToRgb(cfg.t2GoldColor, [228, 190, 132]);

    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, `rgb(${Math.min(255, gr + 10)},${Math.min(255, gg + 10)},${Math.min(255, gb + 12)})`);
    grad.addColorStop(0.5, `rgb(${gr},${gg},${gb})`);
    grad.addColorStop(1, `rgb(${Math.max(0, gr - 20)},${Math.max(0, gg - 22)},${Math.max(0, gb - 22)})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // Subtle soft diagonal satin folds (matching REF t=2.22s)
    const sheen1 = g.createLinearGradient(W * 0.05, H, W * 0.72, 0);
    sheen1.addColorStop(0, 'rgba(255,250,235,0)');
    sheen1.addColorStop(0.45, 'rgba(255,248,225,0.2)');
    sheen1.addColorStop(0.54, 'rgba(90,62,28,0.08)');
    sheen1.addColorStop(1, 'rgba(255,250,235,0)');
    g.fillStyle = sheen1;
    g.fillRect(0, 0, W, H);

    goldBgCanvas = c;
    return c;
  }

  function ensureSquadPhoto(url) {
    const clean = String(url || '').trim();
    if (!clean) {
      squadPhotoImg = null;
      squadPhotoUrlLoaded = '';
      return null;
    }
    if (squadPhotoUrlLoaded === clean) return squadPhotoImg;
    squadPhotoUrlLoaded = clean;
    squadPhotoImg = null;
    if (typeof Image === 'undefined') return null;
    const im = new Image();
    if (!clean.startsWith('data:') && !clean.startsWith('blob:')) im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (squadPhotoUrlLoaded === clean) squadPhotoImg = im;
    };
    im.src = clean;
    return null;
  }

  function drawTopHud(ctx, color, showMetaText = '') {
    ctx.save();
    const y = Math.round(H * 0.042);
    ctx.fillStyle = rgba(color, 0.76);
    ctx.strokeStyle = rgba(color, 0.45);
    ctx.lineWidth = 1.1;
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';

    ctx.textAlign = 'left';
    ctx.fillText('WINNER', Math.round(W * 0.14), y);
    ctx.textAlign = 'right';
    ctx.fillText('WINNER', Math.round(W * 0.86), y);

    ctx.beginPath();
    ctx.moveTo(W * 0.27, y);
    ctx.lineTo(W * 0.42, y);
    ctx.moveTo(W * 0.58, y);
    ctx.lineTo(W * 0.73, y);
    ctx.stroke();

    if (showMetaText) {
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(color, 0.85);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2.5px';
      ctx.fillText(showMetaText, W * 0.5, y);
    }

    // Crisp corner registration marks
    ctx.strokeStyle = rgba(color, 0.58);
    ctx.lineWidth = 1.4;
    const m = 24;
    const tick = 7;
    ctx.beginPath();
    ctx.moveTo(m, m + tick); ctx.lineTo(m, m); ctx.lineTo(m + tick, m);
    ctx.moveTo(W - m - tick, m); ctx.lineTo(W - m, m); ctx.lineTo(W - m, m + tick);
    ctx.moveTo(m, H - m - tick); ctx.lineTo(m, H - m); ctx.lineTo(m + tick, H - m);
    ctx.moveTo(W - m - tick, H - m); ctx.lineTo(W - m, H - m); ctx.lineTo(W - m, H - m - tick);
    ctx.stroke();
    ctx.restore();
  }

  function renderGoldPhase4Body(ctx, p, cfg, row2Text, goldCol, inkCol) {
    const goldBg = ensureGoldBg(cfg);
    if (goldBg) ctx.drawImage(goldBg, 0, 0, W, H);
    else {
      ctx.fillStyle = goldCol;
      ctx.fillRect(0, 0, W, H);
    }
    const targetW = W * 0.90;
    const rowH = H * 0.232;
    drawFittedRow(ctx, row2Text, W * 0.5, H * 0.215, targetW, rowH, {
      stroke: rgba(inkCol, 0.75),
      strokePx: 1.05,
      letterSpacing: 7,
      maxNaturalScaleX: 0.72,
    });
    drawFittedFlickerRow(ctx, row2Text, W * 0.5, H * 0.495, targetW, rowH, {
      inkColor: inkCol,
      p,
      letterSpacing: 7,
      maxNaturalScaleX: 0.72,
    });
    drawFittedRow(ctx, row2Text, W * 0.5, H * 0.775, targetW, rowH, {
      stroke: rgba(inkCol, 0.75),
      strokePx: 1.05,
      letterSpacing: 7,
      maxNaturalScaleX: 0.72,
    });
    const tinyInk = getChickenSprite(inkCol);
    if (tinyInk) drawImageContain(ctx, tinyInk, W * 0.5, H * 0.946, 48, 32);
    drawTopHud(ctx, inkCol);
  }

  function renderDarkPhase5Body(ctx, hMs, cfg, team, goldCol, creamCol, inkCol, row1Text, row2Text) {
    const darkBg = ensureDarkBg(cfg);
    if (darkBg) ctx.drawImage(darkBg, 0, 0, W, H);
    else {
      ctx.fillStyle = cfg.t2BgColor || '#120A04';
      ctx.fillRect(0, 0, W, H);
    }

    const holdPulse = 1 + Math.sin(hMs / 950) * 0.012;

    // 3 giant stacked backdrop typography rows — STRICTLY fitted inside viewport width
    drawFittedRow(ctx, row1Text, W * 0.5, H * 0.225, W * 0.92, H * 0.252, {
      fill: creamCol,
      letterSpacing: 7,
      maxNaturalScaleX: 0.76,
    });
    drawFittedRow(ctx, row2Text, W * 0.5, H * 0.495, W * 0.92, H * 0.245, {
      fill: creamCol,
      letterSpacing: 7,
      maxNaturalScaleX: 0.75,
    });
    // Bottom edge hairline hollow gold outline row (cleanly tucked lower so bar pops!)
    drawFittedRow(ctx, row1Text, W * 0.5, H * 0.965, W * 0.92, H * 0.245, {
      stroke: rgba(goldCol, 0.55),
      strokePx: 1.05,
      letterSpacing: 7,
      maxNaturalScaleX: 0.76,
    });

    // Center hero visual: uploaded Squad Photo cutout PNG > real team logo PNG
    const customPhoto = ensureSquadPhoto(cfg.t2SquadPhotoDataUrl);
    const heroIn = easeOutExpo(clamp01((hMs - 30) / 280));
    const heroYOff = (1 - heroIn) * 58;

    if (customPhoto) {
      ctx.save();
      ctx.globalAlpha = heroIn;
      ctx.shadowColor = 'rgba(0,0,0,0.62)';
      ctx.shadowBlur = 22;
      drawImageBottomAnchored(ctx, customPhoto, W * 0.5, H + heroYOff, W * 0.92, H * 0.92 * holdPulse);
      ctx.restore();
    } else if (cfg.showLogo !== false && team.logoSource) {
      const logoBox = Math.round(cfg.logoSize || 275);
      const logoY = Math.round(H * ((cfg.logoY || 39) / 100) + heroYOff);
      if (cfg.logoGlow && cfg.logoGlowAmt > 0) {
        const rad = logoBox * 0.78;
        const halo = ctx.createRadialGradient(W / 2, logoY, rad * 0.1, W / 2, logoY, rad);
        halo.addColorStop(0, rgba(goldCol, (cfg.logoGlowAmt / 100) * 0.65 * heroIn));
        halo.addColorStop(1, rgba(goldCol, 0));
        ctx.fillStyle = halo;
        ctx.fillRect(W / 2 - rad, logoY - rad, rad * 2, rad * 2);
      }
      ctx.save();
      ctx.globalAlpha = heroIn;
      ctx.shadowColor = 'rgba(0,0,0,0.88)';
      ctx.shadowBlur = Math.max(14, Number(cfg.logoShadow ?? 42));
      ctx.shadowOffsetY = 14;
      drawImageContain(ctx, team.logoSource, W * 0.5, logoY, logoBox * holdPulse, logoBox * holdPulse);
      ctx.restore();
    }

    // Lower-third Cream Emblem Tile + Dark Translucent Bronze Bar + Gold Wipe Cap
    if (hMs >= 120) {
      const ltP = easeOutExpo(clamp01((hMs - 120) / 360));
      const tileW = 92;
      const barW = 472;
      const totalW = tileW + barW;
      const barH = 82;
      const barOffX = Number(cfg.teamBarOffsetX) || 0;
      const barOffY = Number(cfg.teamBarOffsetY) || 0;
      const startX = Math.round((W - totalW) / 2 + barOffX);
      const barY = Math.round(H * 0.725 + barOffY);

      ctx.save();
      ctx.globalAlpha = clamp01(ltP * 1.45);

      // Cream square tile (#E9E1D8)
      ctx.fillStyle = '#E9E1D8';
      ctx.fillRect(startX, barY, tileW, barH);

      // Dark bronze translucent bar (#26180C) with crisp hairline gold border
      const revealW = Math.round(barW * ltP);
      ctx.fillStyle = 'rgba(30,19,9,0.92)';
      ctx.fillRect(startX + tileW, barY, revealW, barH);
      ctx.strokeStyle = rgba(goldCol, 0.45);
      ctx.lineWidth = 1.25;
      ctx.strokeRect(startX + tileW, barY, revealW, barH);

      // Tag inside cream tile (slightly slanted athletic mark matching ref K9!)
      const tagStr = String(team.tag || 'WIN').toUpperCase().slice(0, 5);
      if (customPhoto && team.logoSource) {
        drawImageContain(ctx, team.logoSource, startX + tileW / 2, barY + barH / 2, tileW - 18, barH - 18);
      } else {
        drawFittedRow(ctx, tagStr, startX + tileW / 2, barY + barH / 2, tileW - 18, barH * 0.62, {
          fill: inkCol,
          skewX: -0.1,
          letterSpacing: 1,
          maxNaturalScaleX: 0.92,
        });
      }

      // Team name inside bronze bar
      if (ltP > 0.3) {
        const teamName = String(
          (cfg.teamNameOverride || '').trim() || team.name || 'WINNER'
        ).toUpperCase();
        const nameAlpha = clamp01((ltP - 0.3) / 0.55);
        ctx.save();
        ctx.globalAlpha = nameAlpha;
        drawFittedRow(
          ctx,
          teamName,
          startX + tileW + barW / 2,
          barY + barH / 2,
          barW - 44,
          Math.min(48, Math.max(32, Math.round((cfg.heroNameSize || 74) * 0.58))),
          {
            fill: '#E9E1D8',
            letterSpacing: 4,
            maxNaturalScaleX: 0.85,
          }
        );
        ctx.restore();
      }

      // Sweeping gold wipe cap flashing across end during reveal (2920–3320ms)
      if (hMs >= 120 && hMs <= 520) {
        const wp = clamp01((hMs - 120) / 400);
        const capX = startX + Math.round(wp * totalW);
        ctx.fillStyle = rgba(goldCol, 1 - wp * 0.85);
        ctx.fillRect(Math.min(startX + totalW - 14, capX), barY, 16, barH);
      }

      ctx.restore();
    }

    // Place Match · Elims · Slot cleanly in the TOP HUD center slot — ZERO collision with bottom text!
    const metaStr = cfg.showMeta
      ? (cfg.matchMetaOverride || '').trim() ||
        `${team.match || 'MATCH 1'}  ·  ${team.kills ?? 0} ELIMS  ·  #${team.slot || '01'}`
      : '';
    drawTopHud(ctx, goldCol, metaStr);
  }

  function renderTemplate2Frame(ctx, tMs, cfg, team = {}, opts = {}) {
    const { fadeOutAtEnd = false } = opts;
    const t = Math.max(0, tMs);
    const totalMs =
      WWCD_T2_FINAL_START_MS +
      Math.round(Math.max(1, Math.min(20, Number(cfg.finalHoldSec) || 2.2)) * 1000);

    const goldCol = cfg.t2GoldColor || '#E4BE84';
    const creamCol = cfg.t2CreamColor || '#F1EAE2';
    const inkCol = cfg.t2InkColor || '#1A1008';
    const chickenCol = cfg.t2ChickenColor || '#9D784B';
    const shortText = String(cfg.t2ShortText || 'WWCD').toUpperCase();
    const row1Text = String(cfg.t2TopPhrase || 'WINNER WINNER').toUpperCase();
    const row2Text = String(cfg.t2BottomPhrase || 'CHICKEN DINNER!').toUpperCase();

    // Hard clip to viewport bounds so no animation can ever bleed outside the 16:9 canvas
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    // PHASE 1: 0 – 420ms | Roast Chicken Platter Zoom-Down + Narrow Tall WWCD
    if (t < 420) {
      const darkBg = ensureDarkBg(cfg);
      if (darkBg) ctx.drawImage(darkBg, 0, 0, W, H);

      const p = clamp01(t / 420);
      const scaleP =
        p < 0.35
          ? 1.0 + (1 - easeOutCubic(p / 0.35)) * 0.24
          : 1.0 - easeInOutQuart((p - 0.35) / 0.65) * 0.72;
      const alpha = p > 0.78 ? 1 - (p - 0.78) / 0.22 : 1;
      const sprite = getChickenSprite(chickenCol);

      if (sprite) {
        ctx.save();
        ctx.globalAlpha = alpha;
        // Soft radial motion ghost matching ref t=0.25s
        if (p > 0.1) {
          ctx.save();
          ctx.globalAlpha = alpha * 0.22;
          drawImageContain(ctx, sprite, W * 0.5, H * 0.515, W * 1.06 * scaleP, H * 0.99 * scaleP);
          ctx.restore();
        }
        drawImageContain(ctx, sprite, W * 0.5, H * 0.515, W * 0.98 * scaleP, H * 0.94 * scaleP);
        ctx.restore();
      }

  // Narrow tall WWCD nestled cleanly on the chicken body just above the platter gap
      drawFittedRow(ctx, shortText, W * 0.455, H * 0.485, W * 0.305, H * 0.145, {
        fill: goldCol,
        letterSpacing: 36,
        maxNaturalScaleX: 0.72,
      });

      drawTopHud(ctx, goldCol);
    }
    // PHASE 2: 420 – 1250ms | W C D Zoom Slam + Connected C-Bar + Bold Snap + Whip Exit
    else if (t < 1250) {
      const darkBg = ensureDarkBg(cfg);
      if (darkBg) ctx.drawImage(darkBg, 0, 0, W, H);

      let targetW = W * 0.34;
      let targetH = H * 0.22;
      let tx = W * 0.5;
      let blurStreak = 0;

      if (t < 640) {
        // Peak shows FULL W  C  D cleanly across screen (NOT zoomed off-edge!)
        const up = easeOutExpo(clamp01((t - 420) / 170));
        targetW = W * (0.34 + up * 0.68);
        targetH = H * (0.22 + up * 0.34);
        blurStreak = up * 0.32;
      } else if (t < 860) {
        const dn = easeOutCubic(clamp01((t - 640) / 190));
        targetW = W * (1.02 - dn * 0.68);
        targetH = H * (0.56 - dn * 0.34);
        blurStreak = (1 - dn) * 0.22;
      } else {
        // Hold crisp large WWCD (ref t=1.00s) then whip-blur exit right
        const whip = easeInOutQuart(clamp01((t - 960) / 280));
        tx = W * 0.5 + whip * W * 1.1;
        blurStreak = Math.sin(whip * Math.PI) * 0.6;
      }

      // Crisp vertical gold bar connected directly underneath the center curve of C (REF t=0.75s)
      if (t >= 460 && t <= 760) {
        const bp = clamp01((t - 460) / 300);
        const barH = Math.round(H * 0.21 * Math.sin(bp * Math.PI));
        ctx.fillStyle = goldCol;
        ctx.fillRect(Math.round(W * 0.635 - 11), Math.round(H * 0.675), 22, barH);
      }

      const rowOpts = {
        fill: goldCol,
        letterSpacing: t < 840 ? 42 : 12,
        maxNaturalScaleX: 0.78,
      };
      if (blurStreak > 0.04) {
        for (const off of [-20, -10, 10, 20]) {
          ctx.save();
          ctx.globalAlpha = blurStreak * 0.2;
          drawFittedRow(ctx, shortText, tx + off * blurStreak * 2.4, H * 0.51, targetW, targetH, rowOpts);
          ctx.restore();
        }
      }
      ctx.save();
      ctx.globalAlpha = clamp01(1 - (t - 1150) / 100);
      drawFittedRow(ctx, shortText, tx, H * 0.51, targetW, targetH, rowOpts);
      ctx.restore();

      const tinyGold = getChickenSprite(goldCol);
      if (tinyGold) drawImageContain(ctx, tinyGold, W * 0.5, H * 0.946, 48, 32);
      drawTopHud(ctx, goldCol);
    }
    // PHASE 3: 1250 – 1960ms | Triple-Row WINNER WINNER (Hairline Outline / Solid / Outline)
    else if (t < 1960) {
      const darkBg = ensureDarkBg(cfg);
      if (darkBg) ctx.drawImage(darkBg, 0, 0, W, H);

      const p = clamp01((t - 1250) / 710);
      const popS = 1.0 + (1 - easeOutExpo(clamp01((t - 1250) / 170))) * 0.1;

      // Crisp diagonal golden satin ribbon slicing behind upper-right letters
      ctx.save();
      const beamX = -W * 0.28 + p * W * 0.58;
      const beam = ctx.createLinearGradient(beamX, H, beamX + W * 0.52, 0);
      beam.addColorStop(0, 'rgba(228,190,132,0)');
      beam.addColorStop(0.5, rgba(cfg.t2SheenColor || '#D09D6C', 0.3));
      beam.addColorStop(1, 'rgba(228,190,132,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      const targetW = W * 0.915;
      const rowH = H * 0.232;
      drawFittedRow(ctx, row1Text, W * 0.5, H * 0.215, targetW, rowH, {
        stroke: rgba(goldCol, 0.78),
        strokePx: 1.05,
        letterSpacing: 8,
        maxNaturalScaleX: 0.72,
      });
      drawFittedRow(ctx, row1Text, W * 0.5, H * 0.495, targetW, rowH, {
        fill: goldCol,
        scaleMul: popS,
        letterSpacing: 8,
        maxNaturalScaleX: 0.72,
      });
      drawFittedRow(ctx, row1Text, W * 0.5, H * 0.775, targetW, rowH, {
        stroke: rgba(goldCol, 0.78),
        strokePx: 1.05,
        letterSpacing: 8,
        maxNaturalScaleX: 0.72,
      });

      const tinyGold = getChickenSprite(goldCol);
      if (tinyGold) drawImageContain(ctx, tinyGold, W * 0.5, H * 0.946, 48, 32);
      drawTopHud(ctx, goldCol);
    }
    // PHASE 4: 1960 – 2800ms | Hard Invert Gold Satin + Kinetic Flicker CHICKEN DINNER!
    else if (t < 2800) {
      const p = clamp01((t - 1960) / 840);
      renderGoldPhase4Body(ctx, p, cfg, row2Text, goldCol, inkCol);
    }
    // PHASE 5: 2800ms – end | Slatted Reveal Transition (NO blank frame!) -> Backdrop + Hero + Bar
    else {
      const hMs = t - 2800;
      const revealDur = 260;

      if (hMs < revealDur) {
        // Draw Phase 4 underneath while slatted vertical bronze panels reveal Phase 5 cleanly!
        renderGoldPhase4Body(ctx, 1.0, cfg, row2Text, goldCol, inkCol);
        const rp = easeOutExpo(clamp01(hMs / revealDur));
        const slats = 4;
        const slatW = W / slats;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < slats; i += 1) {
          const delay = i * 0.1;
          const sp = clamp01((rp - delay) / (1 - delay * 0.5));
          const wOpen = slatW * sp;
          if (wOpen > 1) ctx.rect(i * slatW, 0, wOpen + 1, H);
        }
        ctx.clip();
        renderDarkPhase5Body(ctx, hMs, cfg, team, goldCol, creamCol, inkCol, row1Text, row2Text);
        ctx.restore();
      } else {
        renderDarkPhase5Body(ctx, hMs, cfg, team, goldCol, creamCol, inkCol, row1Text, row2Text);
      }

      if (fadeOutAtEnd && t >= totalMs - 340) {
        const outP = easeInOutQuart(clamp01((t - (totalMs - 340)) / 340));
        ctx.fillStyle = `rgba(0,0,0,${outP.toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }

    ctx.restore();
  }

  return { renderTemplate2Frame };
}
