/**
 * Pure Canvas 2D renderer for WWCD Bumper Template 2 ("Gold Kinetic").
 * Mirrors the verified EffectCraft master composition (`WWCD_Bumper_Template2.ecproj`)
 * at 60fps for Animation Studio, Stage, Mini Stage, Local OBS, and Remote OBS.
 */

export const WWCD_T2_FINAL_START_MS = 2800;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInOutQuart = (t) =>
  t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;

function hexToRgb(hex, fallback = [18, 10, 4]) {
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
 * Draws the exact roast-chicken-on-trapezoid-platter silhouette (matches EffectCraft PNG asset)
 * scaled into a centered box of `w` × `w * 0.633`.
 */
function drawRoastChickenPlatter(ctx, cx, cy, w, color) {
  const sx = w / 1200;
  const sy = sx;
  ctx.save();
  ctx.translate(cx - 600 * sx, cy - 380 * sy);
  ctx.scale(sx, sy);
  ctx.fillStyle = color;

  // Main breast dome body
  ctx.beginPath();
  ctx.moveTo(172, 360);
  ctx.bezierCurveTo(225, 180, 415, 82, 662, 102);
  ctx.bezierCurveTo(620, 192, 596, 305, 614, 424);
  ctx.lineTo(748, 424);
  ctx.bezierCurveTo(732, 455, 690, 468, 620, 468);
  ctx.lineTo(225, 468);
  ctx.bezierCurveTo(132, 462, 76, 412, 112, 350);
  ctx.bezierCurveTo(136, 332, 158, 342, 172, 360);
  ctx.closePath();
  ctx.fill();

  // Drumstick & thigh (right side separated by crisp curved slash)
  ctx.beginPath();
  ctx.moveTo(696, 138);
  ctx.bezierCurveTo(755, 98, 856, 118, 928, 188);
  ctx.bezierCurveTo(980, 235, 1030, 175, 1062, 92);
  ctx.bezierCurveTo(1088, 42, 1148, 58, 1125, 112);
  ctx.bezierCurveTo(1166, 116, 1162, 174, 1110, 180);
  ctx.bezierCurveTo(1072, 256, 998, 358, 888, 412);
  ctx.bezierCurveTo(790, 458, 695, 470, 648, 468);
  ctx.bezierCurveTo(618, 345, 638, 215, 696, 138);
  ctx.closePath();
  ctx.fill();

  // Carve curved diagonal slash between body and drumstick using destination-out?
  // No — drawing on a main canvas needs exact background cut OR separate non-overlapping paths.
  // The two Bezier paths above already leave a crisp natural gap cleanly with zero overdraw!

  // Trapezoid serving platter
  ctx.beginPath();
  ctx.moveTo(38, 512);
  ctx.lineTo(1142, 512);
  ctx.bezierCurveTo(1118, 608, 1062, 692, 990, 702);
  ctx.lineTo(180, 702);
  ctx.bezierCurveTo(114, 692, 58, 608, 38, 512);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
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

function drawCondensedText(ctx, text, cx, cy, opts) {
  const {
    fontPx,
    scaleX = 1,
    scaleY = 1,
    fill = null,
    stroke = null,
    strokeWidth = 2,
    letterSpacing = 0,
  } = opts;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scaleX, scaleY);
  ctx.font = `900 ${fontPx}px Impact, "Arial Narrow", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${letterSpacing}px`;
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, 0, 0);
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
  }
  ctx.restore();
}

/**
 * Draws a single row of Phase 4 kinetic letter-by-letter fill-in flicker text.
 */
function drawKineticFlickerText(ctx, text, cx, cy, opts) {
  const { fontPx, scaleX = 1, scaleY = 1, inkColor, p, letterSpacing = 4 } = opts;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scaleX, scaleY);
  ctx.font = `900 ${fontPx}px Impact, "Arial Narrow", "Segoe UI", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  const chars = Array.from(String(text || ''));
  const widths = chars.map((ch) => ctx.measureText(ch).width + letterSpacing);
  const totalW = widths.reduce((a, b) => a + b, 0) - (chars.length > 0 ? letterSpacing : 0);
  let x = -totalW / 2;

  // Deterministic discrete step every ~55ms for crisp broadcast flicker
  const stepIdx = Math.floor(p * 11);

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const cw = widths[i];
    if (ch !== ' ') {
      const lockThreshold = 0.25 + (i / Math.max(1, chars.length - 1)) * 0.55;
      const rnd = hash01(i * 17.3 + stepIdx * 7.1);
      const isSolid = p >= lockThreshold || p >= 0.86 || (p > 0.08 && rnd > 0.56);
      const isDim = !isSolid && rnd > 0.28 && p > 0.12;
      if (isSolid) {
        ctx.fillStyle = inkColor;
        ctx.fillText(ch, x, 0);
      } else {
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.strokeText(ch, x, 0);
        if (isDim) {
          ctx.fillStyle = rgba(inkColor, 0.35);
          ctx.fillText(ch, x, 0);
        }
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
  let squadPhotoImg = null;
  let squadPhotoUrlLoaded = '';

  function ensureDarkBg(cfg) {
    const key = `${cfg.t2BgColor}|${cfg.t2SheenColor}|${cfg.t2GoldColor}`;
    if (darkBgCanvas && darkBgKey === key) return darkBgCanvas;
    darkBgKey = key;
    if (typeof document === 'undefined') return null;

    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const [br, bg, bb] = hexToRgb(cfg.t2BgColor, [18, 10, 4]);
    const [sr, sg, sb] = hexToRgb(cfg.t2SheenColor, [208, 157, 108]);

    // Low-res procedural diagonal weave sheen stretched cleanly for speed & silk smoothness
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
        const dBeam = nx * 0.72 + ny * 0.68 - 0.88;
        const beam =
          Math.exp(-(dBeam * dBeam) / 0.036) *
          (0.32 + 0.68 * clamp01(nx * 0.9 - ny * 0.25 + 0.2));
        const r1 = Math.hypot((nx - 0.18) * 1.05, (ny - 0.82) * 0.95);
        const arcTL = Math.exp(-((r1 - 0.96) ** 2) / 0.0014) * 0.42;
        const r2 = Math.hypot((nx - 0.08) * 0.95, (ny - 0.08) * 1.0);
        const arcBR = Math.exp(-((r2 - 1.18) ** 2) / 0.00055) * 0.88;
        const lum = clamp01(beam * 0.78 + arcBR * 0.9 + arcTL * 0.45);
        const idx = (y * tw + x) * 4;
        d[idx] = Math.round(br + (sr - br) * lum);
        d[idx + 1] = Math.round(bg + (sg - bg) * lum);
        d[idx + 2] = Math.round(bb + (sb - bb) * lum);
        d[idx + 3] = 255;
      }
    }
    tg.putImageData(img, 0, 0);
    g.drawImage(tc, 0, 0, W, H);

    // Crisp diagonal brushed weave lines overlay (subtle filmic carbon-bronze look)
    g.save();
    g.strokeStyle = rgba(cfg.t2SheenColor, 0.085);
    g.lineWidth = 1.5;
    for (let i = -H; i < W + H; i += 7) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i - H * 0.85, H);
      g.stroke();
    }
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
    grad.addColorStop(0, `rgb(${Math.min(255, gr + 16)},${Math.min(255, gg + 16)},${Math.min(255, gb + 16)})`);
    grad.addColorStop(0.45, `rgb(${gr},${gg},${gb})`);
    grad.addColorStop(0.75, `rgb(${Math.max(0, gr - 22)},${Math.max(0, gg - 22)},${Math.max(0, gb - 20)})`);
    grad.addColorStop(1, `rgb(${Math.max(0, gr - 8)},${Math.max(0, gg - 10)},${Math.max(0, gb - 12)})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // Subtle diagonal satin light fold across center
    const sheen = g.createLinearGradient(W * 0.15, H, W * 0.85, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.48, 'rgba(255,248,225,0.22)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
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

  function drawTopHud(ctx, color, labelLeft = 'WINNER', labelRight = 'WINNER') {
    ctx.save();
    const y = Math.round(H * 0.044);
    ctx.fillStyle = rgba(color, 0.72);
    ctx.strokeStyle = rgba(color, 0.45);
    ctx.lineWidth = 1.2;
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';

    ctx.textAlign = 'left';
    ctx.fillText(labelLeft, Math.round(W * 0.14), y);
    ctx.textAlign = 'right';
    ctx.fillText(labelRight, Math.round(W * 0.86), y);

    // Center hairline divider + corner ticks
    ctx.beginPath();
    ctx.moveTo(W * 0.28, y);
    ctx.lineTo(W * 0.42, y);
    ctx.moveTo(W * 0.58, y);
    ctx.lineTo(W * 0.72, y);
    ctx.stroke();

    // Small corner registration marks
    ctx.strokeStyle = rgba(color, 0.55);
    ctx.lineWidth = 1.5;
    const m = 28;
    const tick = 8;
    ctx.beginPath();
    ctx.moveTo(m, m + tick);
    ctx.lineTo(m, m);
    ctx.lineTo(m + tick, m);
    ctx.moveTo(W - m - tick, m);
    ctx.lineTo(W - m, m);
    ctx.lineTo(W - m, m + tick);
    ctx.moveTo(m, H - m - tick);
    ctx.lineTo(m, H - m);
    ctx.lineTo(m + tick, H - m);
    ctx.moveTo(W - m - tick, H - m);
    ctx.lineTo(W - m, H - m);
    ctx.lineTo(W - m, H - m - tick);
    ctx.stroke();
    ctx.restore();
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

    const darkBg = ensureDarkBg(cfg);
    if (darkBg) ctx.drawImage(darkBg, 0, 0, W, H);
    else {
      ctx.fillStyle = cfg.t2BgColor || '#120A04';
      ctx.fillRect(0, 0, W, H);
    }

    // PHASE 1: 0 – 420ms | Roast Chicken Platter Zoom-Down + Solid WWCD
    if (t < 420) {
      const p = clamp01(t / 420);
      const scaleP = p < 0.35 ? 1.0 + (1 - easeOutCubic(p / 0.35)) * 0.28 : 1.0 - easeInOutQuart((p - 0.35) / 0.65) * 0.78;
      const alpha = p > 0.78 ? 1 - (p - 0.78) / 0.22 : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      // Subtle radial motion blur ghost behind chicken during fast zoom
      if (p > 0.35 && p < 0.92) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.22;
        drawRoastChickenPlatter(ctx, W * 0.5, H * 0.51, W * 0.96 * (scaleP * 1.12), chickenCol);
        ctx.restore();
      }
      drawRoastChickenPlatter(ctx, W * 0.5, H * 0.51, W * 0.94 * scaleP, chickenCol);
      ctx.restore();

      drawCondensedText(ctx, shortText, W * 0.455, H * 0.465, {
        fontPx: 148,
        scaleX: 1.08,
        scaleY: 1.02,
        fill: goldCol,
        letterSpacing: 16,
      });

      drawTopHud(ctx, goldCol);
    }
    // PHASE 2: 420 – 1250ms | Vertical Accent Bar + WWCD Zoom Slam + Whip Exit
    else if (t < 1250) {
      const p = clamp01((t - 420) / 830);
      let s = 1.0;
      let tx = W * 0.5;
      let blurStreak = 0;

      if (t < 640) {
        const up = easeOutExpo(clamp01((t - 420) / 180));
        s = 1.0 + up * 3.15;
        blurStreak = up * 0.35;
      } else if (t < 860) {
        const dn = easeOutCubic(clamp01((t - 640) / 200));
        s = 4.15 - dn * 3.15;
        blurStreak = (1 - dn) * 0.25;
      } else if (t < 1250) {
        const whip = easeInOutQuart(clamp01((t - 960) / 280));
        tx = W * 0.5 + whip * W * 1.05;
        blurStreak = Math.sin(whip * Math.PI) * 0.65;
      }

      // Vertical gold slash bar shooting up under C
      if (t >= 480 && t <= 760) {
        const bp = clamp01((t - 480) / 280);
        const bh = 88 * Math.sin(bp * Math.PI);
        ctx.fillStyle = goldCol;
        ctx.fillRect(W * 0.535, H * 0.64 - bh * 0.4, 15, bh);
      }

      if (blurStreak > 0.05) {
        for (const off of [-22, -11, 11, 22]) {
          ctx.save();
          ctx.globalAlpha = blurStreak * 0.22;
          drawCondensedText(ctx, shortText, tx + off * blurStreak * 2.2, H * 0.52, {
            fontPx: 148 * s,
            scaleX: 1.08,
            scaleY: 1.02,
            fill: goldCol,
            letterSpacing: 16 * s,
          });
          ctx.restore();
        }
      }
      ctx.save();
      ctx.globalAlpha = clamp01(1 - (p - 0.9) * 10);
      drawCondensedText(ctx, shortText, tx, H * 0.52, {
        fontPx: 148 * s,
        scaleX: 1.08,
        scaleY: 1.02,
        fill: goldCol,
        letterSpacing: 16 * s,
      });
      ctx.restore();

      drawRoastChickenPlatter(ctx, W * 0.5, H * 0.946, 56, goldCol);
      drawTopHud(ctx, goldCol);
    }
    // PHASE 3: 1250 – 1960ms | Triple-Row WINNER WINNER (Outline / Solid / Outline)
    else if (t < 1960) {
      const p = clamp01((t - 1250) / 710);
      const popS = 1.0 + (1 - easeOutExpo(clamp01((t - 1250) / 180))) * 0.14;

      // Sweeping diagonal satin gold sheen behind letters
      ctx.save();
      const beamX = -W * 0.3 + p * W * 0.65;
      const beam = ctx.createLinearGradient(beamX, H, beamX + W * 0.55, 0);
      beam.addColorStop(0, 'rgba(228,190,132,0)');
      beam.addColorStop(0.5, rgba(cfg.t2SheenColor || '#D09D6C', 0.34));
      beam.addColorStop(1, 'rgba(228,190,132,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      const rowOpts = { fontPx: 185, scaleX: 1.06, scaleY: 1.18, letterSpacing: 6 };
      drawCondensedText(ctx, row1Text, W * 0.5, H * 0.22, { ...rowOpts, stroke: goldCol, strokeWidth: 2.2 });
      drawCondensedText(ctx, row1Text, W * 0.5, H * 0.505, {
        ...rowOpts,
        scaleX: rowOpts.scaleX * popS,
        scaleY: rowOpts.scaleY * popS,
        fill: goldCol,
      });
      drawCondensedText(ctx, row1Text, W * 0.5, H * 0.79, { ...rowOpts, stroke: goldCol, strokeWidth: 2.2 });

      drawRoastChickenPlatter(ctx, W * 0.5, H * 0.946, 56, goldCol);
      drawTopHud(ctx, goldCol);
    }
    // PHASE 4: 1960 – 2800ms | Hard Invert Gold Satin + Kinetic Flicker CHICKEN DINNER!
    else if (t < 2800) {
      const p = clamp01((t - 1960) / 840);
      const goldBg = ensureGoldBg(cfg);
      if (goldBg) ctx.drawImage(goldBg, 0, 0, W, H);
      else {
        ctx.fillStyle = goldCol;
        ctx.fillRect(0, 0, W, H);
      }

      const rowOpts = { fontPx: 162, scaleX: 1.06, scaleY: 1.24, letterSpacing: 5 };
      drawCondensedText(ctx, row2Text, W * 0.5, H * 0.22, { ...rowOpts, stroke: inkCol, strokeWidth: 2.2 });
      drawKineticFlickerText(ctx, row2Text, W * 0.5, H * 0.505, {
        fontPx: rowOpts.fontPx,
        scaleX: rowOpts.scaleX,
        scaleY: rowOpts.scaleY,
        inkColor: inkCol,
        p,
        letterSpacing: rowOpts.letterSpacing,
      });
      drawCondensedText(ctx, row2Text, W * 0.5, H * 0.79, { ...rowOpts, stroke: inkCol, strokeWidth: 2.2 });

      drawRoastChickenPlatter(ctx, W * 0.5, H * 0.946, 56, inkCol);
      drawTopHud(ctx, inkCol);
    }
    // PHASE 5: 2800ms – end | Giant 3-Row Backdrop + Squad Photo OR Team Logo + Lower-Third Tile Bar
    else {
      const hMs = t - 2800;
      const wipeP = easeOutExpo(clamp01(hMs / 240));
      const holdPulse = 1 + Math.sin(hMs / 950) * 0.015;

      // Fast horizontal gold panel wipe out from Phase 4
      if (wipeP < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W * wipeP, H);
        ctx.clip();
      }

      // 3 giant stacked backdrop typography rows
      drawCondensedText(ctx, row1Text, W * 0.5, H * 0.245, {
        fontPx: 192,
        scaleX: 1.08,
        scaleY: 1.22,
        fill: creamCol,
        letterSpacing: 6,
      });
      drawCondensedText(ctx, row2Text, W * 0.5, H * 0.525, {
        fontPx: 168,
        scaleX: 1.07,
        scaleY: 1.2,
        fill: creamCol,
        letterSpacing: 5,
      });
      drawCondensedText(ctx, row1Text, W * 0.5, H * 0.96, {
        fontPx: 190,
        scaleX: 1.08,
        scaleY: 1.18,
        stroke: goldCol,
        strokeWidth: 2.2,
        letterSpacing: 6,
      });

      // Center hero visual: uploaded Squad Photo cutout PNG > real team logo PNG
      const customPhoto = ensureSquadPhoto(cfg.t2SquadPhotoDataUrl);
      const heroIn = easeOutExpo(clamp01((hMs - 40) / 300));
      const heroYOff = (1 - heroIn) * 65;

      if (customPhoto) {
        ctx.save();
        ctx.globalAlpha = heroIn;
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 24;
        drawImageBottomAnchored(ctx, customPhoto, W * 0.5, H + heroYOff, W * 0.92, H * 0.92 * holdPulse);
        ctx.restore();
      } else if (team.logoSource) {
        const logoBox = Math.round(cfg.logoSize || 290);
        const logoY = Math.round(H * ((cfg.logoY || 42) / 100) + heroYOff);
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
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = Math.max(12, Number(cfg.logoShadow ?? 40));
        ctx.shadowOffsetY = 14;
        drawImageContain(ctx, team.logoSource, W * 0.5, logoY, logoBox * holdPulse, logoBox * holdPulse);
        ctx.restore();
      }

      // Lower-third Cream Emblem Tile + Dark Translucent Bronze Bar + Gold Wipe Cap
      if (hMs >= 130) {
        const ltP = easeOutExpo(clamp01((hMs - 130) / 360));
        const barW = 508;
        const tileW = 92;
        const totalW = tileW + barW;
        const barH = 88;
        const startX = Math.round((W - totalW) / 2);
        const barY = Math.round(H * 0.728);

        ctx.save();
        ctx.globalAlpha = clamp01(ltP * 1.4);

        // Cream square tile (#E9E1D8)
        ctx.fillStyle = '#E9E1D8';
        ctx.fillRect(startX, barY, tileW, barH);

        // Dark bronze translucent bar (#26180C) with gold hairline border
        const revealW = Math.round(barW * ltP);
        ctx.fillStyle = 'rgba(38,24,12,0.92)';
        ctx.fillRect(startX + tileW, barY, revealW, barH);
        ctx.strokeStyle = rgba(goldCol, 0.45);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(startX + tileW, barY, revealW, barH);

        // Tag inside cream tile (short team tag or mini logo)
        const tagStr = String(team.tag || 'WIN').toUpperCase().slice(0, 5);
        if (customPhoto && team.logoSource) {
          drawImageContain(ctx, team.logoSource, startX + tileW / 2, barY + barH / 2, tileW - 18, barH - 18);
        } else {
          drawCondensedText(ctx, tagStr, startX + tileW / 2, barY + barH / 2 + 2, {
            fontPx: tagStr.length > 3 ? 34 : 44,
            fill: inkCol,
            letterSpacing: 1,
          });
        }

        // Team name inside bronze bar
        if (ltP > 0.35) {
          const teamName = String(
            (cfg.teamNameOverride || '').trim() || team.name || 'WINNER'
          ).toUpperCase();
          const nameAlpha = clamp01((ltP - 0.35) / 0.55);
          ctx.save();
          ctx.globalAlpha = nameAlpha;
          const maxTextW = barW - 44;
          let fontPx = Math.min(54, Math.max(30, Math.round((cfg.heroNameSize || 74) * 0.64)));
          ctx.font = `900 ${fontPx}px Impact, "Arial Narrow", "Segoe UI", sans-serif`;
          const rawW = ctx.measureText(teamName).width;
          if (rawW > maxTextW) {
            fontPx = Math.max(24, Math.floor(fontPx * (maxTextW / rawW)));
          }
          drawCondensedText(ctx, teamName, startX + tileW + barW / 2, barY + barH / 2 + 2, {
            fontPx,
            fill: '#E9E1D8',
            letterSpacing: 2,
          });
          ctx.restore();
        }

        // Sweeping gold wipe cap flashing across end during reveal (2920–3320ms)
        if (hMs >= 130 && hMs <= 540) {
          const wp = clamp01((hMs - 130) / 410);
          const capX = startX + Math.round(wp * totalW);
          ctx.fillStyle = rgba(goldCol, 1 - wp * 0.85);
          ctx.fillRect(Math.min(startX + totalW - 14, capX), barY, 16, barH);
        }

        // Optional meta strip directly below name bar (Match · Kills · Slot)
        if (cfg.showMeta) {
          const metaStr =
            (cfg.matchMetaOverride || '').trim() ||
            `${team.match || 'MATCH 1'}  ·  ${team.kills ?? 0} ELIMS  ·  SLOT #${team.slot || '01'}`;
          ctx.save();
          ctx.globalAlpha = clamp01((hMs - 260) / 280) * 0.82;
          ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = goldCol;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
          ctx.fillText(metaStr, W * 0.5, barY + barH + 14);
          ctx.restore();
        }

        ctx.restore();
      }

      drawTopHud(ctx, goldCol);

      if (wipeP < 1) ctx.restore();

      if (fadeOutAtEnd && t >= totalMs - 340) {
        const outP = easeInOutQuart(clamp01((t - (totalMs - 340)) / 340));
        ctx.fillStyle = `rgba(0,0,0,${outP.toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  return { renderTemplate2Frame };
}
