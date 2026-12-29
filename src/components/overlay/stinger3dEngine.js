/**
 * True WebGL (Three.js) 3D Extruded Mesh Logo Stinger Transition Engine.
 * Traces ANY uploaded transparent PNG/SVG/JPG into a real beveled 3D solid mesh
 * with PBR metallic anodized walls, procedural studio softbox reflections,
 * real perspective FOV, and razor-sharp mask-wiped broadcast typography.
 * Exports transparent alpha WebM straight into OBS Stinger Transitions.
 */
import * as THREE from 'three';
import {
  buildDefaultEsportsEmblemShapes,
  traceLogoToShapes,
} from './stinger3dMeshTracer';
import {
  DEFAULT_STINGER3D,
  STINGER3D_HEIGHT,
  STINGER3D_PALETTES,
  STINGER3D_WIDTH,
  getStinger3dMetrics,
  mergeStinger3d,
} from './stinger3dConfig';

export {
  DEFAULT_STINGER3D,
  STINGER3D_HEIGHT,
  STINGER3D_PALETTES,
  STINGER3D_WIDTH,
  getStinger3dMetrics,
  mergeStinger3d,
};

function hexToRgb(hex) {
  const m = String(hex || '#FFFFFF')
    .replace('#', '')
    .match(/^([0-9a-f]{6})$/i);
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t) => t * t * t;
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

function resolveFontFamily(name) {
  const clean = String(name || 'Barlow Condensed').trim();
  if (!clean || clean === 'default') {
    return '"Barlow Condensed", "Oswald", "Arial Narrow", sans-serif';
  }
  return `"${clean}", "Barlow Condensed", "Oswald", sans-serif`;
}

/**
 * Guarantees Google webfont faces are loaded before rendering preview or exporting WebM.
 */
export async function ensureStingerFontsLoaded(fontFamily = 'Barlow Condensed') {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const clean = String(fontFamily || 'Barlow Condensed').trim();
  const face = clean === 'default' ? 'Barlow Condensed' : clean;
  try {
    await Promise.allSettled([
      document.fonts.load(`700 96px "${face}"`),
      document.fonts.load(`800 96px "${face}"`),
      document.fonts.load(`900 96px "${face}"`),
    ]);
  } catch {
    // Graceful fallback if font CDN is unreachable offline
  }
}

/**
 * Procedural studio softbox environment texture for true metallic specular streaks
 * across extruded 3D side walls (zero external HDRI download required!).
 */
function buildStudioEnvTexture(renderer) {
  const envCanvas = document.createElement('canvas');
  envCanvas.width = 512;
  envCanvas.height = 256;
  const ctx = envCanvas.getContext('2d');
  if (ctx) {
    // Deep studio ambient dome
    const bg = ctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#102127');
    bg.addColorStop(0.45, '#19353E');
    bg.addColorStop(0.55, '#071418');
    bg.addColorStop(1, '#0D262D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 256);

    // Primary razor-sharp studio softbox strip (creates iconic vertical specular bar!)
    const strip1 = ctx.createLinearGradient(90, 0, 165, 0);
    strip1.addColorStop(0, 'rgba(255,255,255,0)');
    strip1.addColorStop(0.42, 'rgba(255,255,255,0.95)');
    strip1.addColorStop(0.58, 'rgba(255,255,255,1.0)');
    strip1.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = strip1;
    ctx.fillRect(90, 0, 75, 256);

    // Secondary rim softbox opposite side
    const strip2 = ctx.createLinearGradient(340, 0, 425, 0);
    strip2.addColorStop(0, 'rgba(255,255,255,0)');
    strip2.addColorStop(0.5, 'rgba(220,252,255,0.88)');
    strip2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = strip2;
    ctx.fillRect(340, 0, 85, 256);

    // Horizon sheen band
    const hor = ctx.createLinearGradient(0, 112, 0, 148);
    hor.addColorStop(0, 'rgba(255,255,255,0)');
    hor.addColorStop(0.5, 'rgba(255,255,255,0.52)');
    hor.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hor;
    ctx.fillRect(0, 112, 512, 36);
  }

  const equirect = new THREE.CanvasTexture(envCanvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT;
}

/**
 * Generates a vertical brushed-metal gradient texture for 3D extruded walls & face.
 */
function buildGradientTexture(color1, color2, brushed = false) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, color1);
    g.addColorStop(0.5, color2);
    g.addColorStop(1, color1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    if (brushed) {
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      for (let y = 0; y < 256; y += 3) {
        if ((y * 7) % 5 === 0) ctx.fillRect(0, y, 128, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Applies exact planar UV projection onto front & back caps of ExtrudeGeometry
 * so ANY full-color org PNG maps crisply onto the 3D logo face!
 */
function applyPlanarFaceUVs(geometry, uvMap) {
  if (!uvMap) return;
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  if (!pos || !uv) return;
  const wSpan = Math.max(1e-5, uvMap.wMaxX - uvMap.wMinX);
  const hSpan = Math.max(1e-5, uvMap.wMaxY - uvMap.wMinY);
  const uSpan = uvMap.uMax - uvMap.uMin;
  const vSpan = uvMap.vMax - uvMap.vMin;
  for (let i = 0; i < pos.count; i += 1) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const nx = (px - uvMap.wMinX) / wSpan;
    const ny = (py - uvMap.wMinY) / hSpan;
    uv.setXY(i, uvMap.uMin + nx * uSpan, uvMap.vMin + ny * vSpan);
  }
  uv.needsUpdate = true;
}

/**
 * Isolated WebGL Three.js renderer + 2D broadcast composite pipeline.
 * Reusable across live Studio preview AND 60fps transparent WebM Alpha export!
 */
export function createStinger3dRenderer(outWidth = STINGER3D_WIDTH, outHeight = STINGER3D_HEIGHT) {
  if (typeof document === 'undefined') {
    return {
      renderFrame() {},
      dispose() {},
      isWebGL: false,
    };
  }

  let webglFailed = false;
  let glRenderer = null;
  let scene = null;
  let camera = null;
  let logoGroup = null;
  let mesh = null;
  let envRT = null;
  let glCanvas = null;
  let sheenLight = null;
  let faceMat = null;
  let wallMat = null;
  let faceGradTex = null;
  let wallGradTex = null;
  let origLogoTex = null;

  try {
    glCanvas = document.createElement('canvas');
    glCanvas.width = outWidth;
    glCanvas.height = outHeight;
    glRenderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    glRenderer.setSize(outWidth, outHeight, false);
    glRenderer.setPixelRatio(1);
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    glRenderer.toneMappingExposure = 1.08;
    glRenderer.outputColorSpace = THREE.SRGBColorSpace;
    glRenderer.setClearColor(0x000000, 0);

    scene = new THREE.Scene();
    envRT = buildStudioEnvTexture(glRenderer);
    scene.environment = envRT.texture;

    // Perspective FOV 32° gives crisp cinematic broadcast lens depth without fisheye warp
    const aspect = outWidth / outHeight;
    camera = new THREE.PerspectiveCamera(32, aspect, 0.1, 80);
    camera.position.set(0, 0, 10.5);

    // Three-point broadcast studio lighting rig
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5.5, 4.2, 7.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0fcff, 2.8);
    rimLight.position.set(-6.0, 2.4, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.HemisphereLight(0xeefcff, 0x0a252a, 0.9);
    scene.add(fillLight);

    // Animated studio sweep light gliding across front face during hold
    sheenLight = new THREE.PointLight(0xffffff, 0, 14, 1.5);
    sheenLight.position.set(0, 0.4, 3.2);
    scene.add(sheenLight);

    logoGroup = new THREE.Group();
    scene.add(logoGroup);

    faceMat = new THREE.MeshStandardMaterial({
      color: 0xf8fbfc,
      roughness: 0.32,
      metalness: 0.1,
      envMapIntensity: 0.75,
    });

    wallMat = new THREE.MeshPhysicalMaterial({
      color: 0x3ce0e8,
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.55,
    });
  } catch {
    webglFailed = true;
  }

  let cachedLogoRef = null;
  let cachedTraced = null;
  let cachedGeomKey = '';
  let cachedMatKey = '';

  function rebuildLogoGeometry(logoSource, cfg) {
    if (!logoGroup || webglFailed) return;

    if (cachedLogoRef !== logoSource) {
      cachedLogoRef = logoSource;
      cachedTraced = logoSource
        ? traceLogoToShapes(logoSource, 240) || buildDefaultEsportsEmblemShapes()
        : buildDefaultEsportsEmblemShapes();

      // Rebuild crisp original PNG texture for 'original' face mode
      if (origLogoTex) {
        origLogoTex.dispose();
        origLogoTex = null;
      }
      if (logoSource && cachedTraced?.uvMap) {
        origLogoTex = new THREE.CanvasTexture(logoSource);
        origLogoTex.colorSpace = THREE.SRGBColorSpace;
        origLogoTex.anisotropy = 4;
      }
      cachedGeomKey = '';
      cachedMatKey = '';
    }

    const depth = (cfg.extrusionDepth / 56) * 0.48;
    const bevel = (cfg.bevelThickness / 3) * 0.032;
    const gKey = `${depth.toFixed(3)}|${bevel.toFixed(3)}|${cfg.logoFaceMode}`;

    if (cachedGeomKey !== gKey && cachedTraced?.shapes?.length) {
      cachedGeomKey = gKey;
      let geom = null;
      try {
        geom = new THREE.ExtrudeGeometry(cachedTraced.shapes, {
          depth,
          bevelEnabled: bevel > 0.002,
          bevelThickness: bevel,
          bevelSize: bevel * 0.78,
          bevelOffset: 0,
          bevelSegments: bevel > 0.002 ? 3 : 0,
          curveSegments: 10,
          steps: 1,
        });
      } catch {
        // Fallback to pure mathematical Bezier emblem if a custom PNG contour self-intersects
        const fallback = buildDefaultEsportsEmblemShapes();
        cachedTraced = fallback;
        geom = new THREE.ExtrudeGeometry(fallback.shapes, {
          depth,
          bevelEnabled: bevel > 0.002,
          bevelThickness: bevel,
          bevelSize: bevel * 0.78,
          bevelOffset: 0,
          bevelSegments: bevel > 0.002 ? 3 : 0,
          curveSegments: 10,
          steps: 1,
        });
      }
      // Center exact Z thickness around 0 so Y-rotation pivots through logo's true core!
      geom.translate(0, 0, -depth * 0.5);
      geom.computeVertexNormals();

      if (cfg.logoFaceMode === 'original' && cachedTraced.uvMap) {
        applyPlanarFaceUVs(geom, cachedTraced.uvMap);
      }

      if (mesh) {
        mesh.geometry.dispose();
        mesh.geometry = geom;
      } else {
        mesh = new THREE.Mesh(geom, [faceMat, wallMat]);
        logoGroup.add(mesh);
      }
    }

    const mKey = [
      cfg.logoFaceMode,
      cfg.faceColor1,
      cfg.faceColor2,
      cfg.wallColor1,
      cfg.wallColor2,
      cfg.specularIntensity,
      cfg.fxWallSpecular ? 1 : 0,
    ].join('|');

    if (cachedMatKey !== mKey && faceMat && wallMat) {
      cachedMatKey = mKey;
      if (faceGradTex) {
        faceGradTex.dispose();
        faceGradTex = null;
      }
      if (wallGradTex) {
        wallGradTex.dispose();
        wallGradTex = null;
      }

      if (cfg.logoFaceMode === 'original' && origLogoTex) {
        faceMat.map = origLogoTex;
        faceMat.color.set('#FFFFFF');
        faceMat.roughness = 0.36;
        faceMat.metalness = 0.05;
      } else if (cfg.logoFaceMode === 'gradient') {
        faceGradTex = buildGradientTexture(cfg.faceColor1, cfg.faceColor2, false);
        faceMat.map = faceGradTex;
        faceMat.color.set('#FFFFFF');
        faceMat.roughness = 0.28;
        faceMat.metalness = 0.16;
      } else {
        faceMat.map = null;
        faceMat.color.set(cfg.faceColor1);
        faceMat.roughness = 0.3;
        faceMat.metalness = 0.08;
      }
      faceMat.needsUpdate = true;

      wallGradTex = buildGradientTexture(cfg.wallColor1, cfg.wallColor2, true);
      wallMat.map = wallGradTex;
      wallMat.color.set('#FFFFFF');
      const specMul = cfg.fxWallSpecular ? cfg.specularIntensity / 100 : 0;
      wallMat.metalness = 0.35 + specMul * 0.45;
      wallMat.roughness = 0.52 - specMul * 0.34;
      wallMat.clearcoat = specMul * 0.9;
      wallMat.envMapIntensity = 0.45 + specMul * 1.45;
      wallMat.needsUpdate = true;
    }
  }

  /**
   * Sleek angled sweep matte (replaces boxy black hourglass doors!)
   */
  function applyWipeClip(ctx, cfg, closeProgress, openProgress) {
    const W = STINGER3D_WIDTH;
    const H = STINGER3D_HEIGHT;
    const amt = Math.max(0, Math.min(1, closeProgress * (1 - openProgress)));
    if (amt <= 0.001) return false;
    if (amt >= 0.999) {
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();
      return true;
    }

    ctx.beginPath();
    if (cfg.wipeStyle === 'center-doors') {
      if (openProgress <= 0) {
        const half = (W / 2) * closeProgress;
        const slant = 160 * (1 - closeProgress);
        ctx.moveTo(0, 0);
        ctx.lineTo(half + slant, 0);
        ctx.lineTo(half - slant, H);
        ctx.lineTo(0, H);
        ctx.closePath();
        ctx.moveTo(W, 0);
        ctx.lineTo(W - half - slant, 0);
        ctx.lineTo(W - half + slant, H);
        ctx.lineTo(W, H);
        ctx.closePath();
      } else {
        const gap = (W / 2) * openProgress;
        const slant = 160 * (1 - openProgress);
        ctx.moveTo(0, 0);
        ctx.lineTo(W / 2 - gap + slant, 0);
        ctx.lineTo(W / 2 - gap - slant, H);
        ctx.lineTo(0, H);
        ctx.closePath();
        ctx.moveTo(W, 0);
        ctx.lineTo(W / 2 + gap - slant, 0);
        ctx.lineTo(W / 2 + gap + slant, H);
        ctx.lineTo(W, H);
        ctx.closePath();
      }
      ctx.clip();
      return true;
    }

    if (cfg.wipeStyle === 'slide-left') {
      if (openProgress <= 0) ctx.rect(0, 0, W * closeProgress, H);
      else ctx.rect(W * openProgress, 0, W * (1 - openProgress), H);
      ctx.clip();
      return true;
    }

    if (cfg.wipeStyle === 'radial') {
      const maxR = Math.hypot(W, H) * 0.56;
      if (openProgress <= 0) {
        ctx.arc(W / 2, H / 2, maxR * closeProgress, 0, Math.PI * 2);
        ctx.clip();
      } else {
        ctx.rect(0, 0, W, H);
        ctx.moveTo(W / 2 + maxR * openProgress, H / 2);
        ctx.arc(W / 2, H / 2, maxR * openProgress, 0, Math.PI * 2, true);
        ctx.clip('evenodd');
      }
      return true;
    }

    if (cfg.wipeStyle === 'fade') {
      ctx.rect(0, 0, W, H);
      ctx.clip();
      return true;
    }

    // Default: 'angled-slash' (sweeps seamlessly with the giant 3D logo motion!)
    const slant = 340;
    const isRtl = cfg.rotateDir === 'rtl';
    if (openProgress <= 0) {
      const p = closeProgress;
      if (!isRtl) {
        const edge = (W + slant) * p;
        ctx.moveTo(W - edge - slant, 0);
        ctx.lineTo(W + 20, 0);
        ctx.lineTo(W + 20, H);
        ctx.lineTo(W - edge, H);
      } else {
        const edge = (W + slant) * p;
        ctx.moveTo(-20, 0);
        ctx.lineTo(edge, 0);
        ctx.lineTo(edge - slant, H);
        ctx.lineTo(-20, H);
      }
    } else {
      const p = openProgress;
      if (!isRtl) {
        const edge = (W + slant) * p - slant;
        ctx.moveTo(-20, 0);
        ctx.lineTo(W - edge, 0);
        ctx.lineTo(W - edge - slant, H);
        ctx.lineTo(-20, H);
      } else {
        const edge = (W + slant) * p - slant;
        ctx.moveTo(edge + slant, 0);
        ctx.lineTo(W + 20, 0);
        ctx.lineTo(W + 20, H);
        ctx.lineTo(edge, H);
      }
    }
    ctx.closePath();
    ctx.clip();
    return true;
  }

  function drawBackground(ctx, cfg, timeSec) {
    if (cfg.bgMode === 'alpha') return;
    const W = STINGER3D_WIDTH;
    const H = STINGER3D_HEIGHT;

    if (cfg.bgMode === 'solid') {
      ctx.fillStyle = cfg.bgColor1;
      ctx.fillRect(0, 0, W, H);
      return;
    }

    // Rich directional cinematic studio base
    const ang = (cfg.bgAngle * Math.PI) / 180;
    const dx = Math.cos(ang) * W * 0.55;
    const dy = Math.sin(ang) * H * 0.55;
    const g = ctx.createLinearGradient(W * 0.5 - dx, H * 0.5 - dy, W * 0.5 + dx, H * 0.5 + dy);
    g.addColorStop(0, cfg.bgColor1);
    g.addColorStop(0.54, cfg.bgColor2);
    g.addColorStop(1, cfg.bgColor1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle upper-right studio light beam (adds depth matching PMGO reference!)
    const [wr, wg, wb] = hexToRgb(cfg.wallColor1);
    const beam = ctx.createRadialGradient(W * 0.86, H * 0.08, 20, W * 0.78, H * 0.16, W * 0.62);
    beam.addColorStop(0, `rgba(${wr},${wg},${wb},0.22)`);
    beam.addColorStop(0.5, `rgba(${wr},${wg},${wb},0.06)`);
    beam.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, W, H);

    // Deep bottom-left mood vignette
    const vig = ctx.createRadialGradient(W * 0.52, H * 0.48, H * 0.25, W * 0.5, H * 0.5, W * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.44)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    if (cfg.bgMode === 'gradient') return;

    // Ultra-refined diagonal hairline ribs (classy architectural feel — never noisy!)
    if (cfg.fxStripes && cfg.stripeOpacity > 0) {
      const [sr, sg, sb] = hexToRgb(cfg.stripeColor);
      ctx.save();
      ctx.strokeStyle = `rgba(${sr},${sg},${sb},${((cfg.stripeOpacity / 100) * 0.75).toFixed(3)})`;
      ctx.lineWidth = 5;
      const pitch = 28;
      const drift = (timeSec * 22) % pitch;
      for (let x = -H - 120; x < W + H + 120; x += pitch) {
        ctx.beginPath();
        ctx.moveTo(x + drift, H + 40);
        ctx.lineTo(x + drift + H * 0.96, -40);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crisp thin-stroke hollow watermark banners along diagonal corners
    if (cfg.fxWatermark && cfg.watermarkOpacity > 0 && cfg.watermarkText) {
      const wmStr = `${String(cfg.watermarkText).toUpperCase()}   `;
      const [mr, mg, mb] = hexToRgb(cfg.watermarkColor);
      ctx.save();
      ctx.strokeStyle = `rgba(${mr},${mg},${mb},${(cfg.watermarkOpacity / 100).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.font = `800 138px ${resolveFontFamily(cfg.fontFamily)}`;
      ctx.textBaseline = 'middle';
      ctx.letterSpacing = '6px';
      const drift = timeSec * 28;

      ctx.save();
      ctx.translate(-90, 270);
      ctx.rotate(-0.62);
      ctx.strokeText(wmStr.repeat(3), -drift, 0);
      ctx.restore();

      ctx.save();
      ctx.translate(W - 580, H + 52);
      ctx.rotate(-0.62);
      ctx.strokeText(wmStr.repeat(3), drift * 0.75 - 120, 0);
      ctx.restore();
      ctx.restore();
    }

    // Subtle lower-right broadcast accent chevrons
    if (cfg.fxChevrons) {
      const [chr, chg, chb] = hexToRgb(cfg.chevronColor);
      ctx.save();
      ctx.fillStyle = `rgba(${chr},${chg},${chb},0.16)`;
      const h = 44;
      const w = 26;
      const t = 11;
      for (let i = 0; i < 6; i += 1) {
        const ox = W - 260 + i * 36;
        const oy = H - 78;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + t, oy);
        ctx.lineTo(ox + w + t, oy + h / 2);
        ctx.lineTo(ox + t, oy + h);
        ctx.lineTo(ox, oy + h);
        ctx.lineTo(ox + w, oy + h / 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawLockupText(ctx, cfg, logoCxPx, logoCyPx, revealP) {
    if (!cfg.showLockup || revealP <= 0.005) return;
    const isLeft = cfg.splitSide !== 'right';
    const fontStr = resolveFontFamily(cfg.fontFamily);
    const titleSz = cfg.titleSize;
    const lh = Math.round(titleSz * cfg.titleLineHeight);
    const badgeSz = cfg.badgeSize;

    const line1 = String(cfg.line1 || '').trim().toUpperCase();
    const line2 = String(cfg.line2 || '').trim().toUpperCase();
    const line3 = String(cfg.line3 || '').trim().toUpperCase();

    ctx.save();
    ctx.textBaseline = 'top';
    ctx.letterSpacing = `${cfg.letterSpacing}px`;

    ctx.font = `800 ${titleSz}px ${fontStr}`;
    const w1 = line1 ? ctx.measureText(line1).width : 0;
    const w2 = line2 ? ctx.measureText(line2).width : 0;

    ctx.font = `800 ${badgeSz}px ${fontStr}`;
    const bTextW = line3 ? ctx.measureText(line3).width : 0;
    const badgeW = line3 ? bTextW + cfg.badgePadX * 2 : 0;
    const badgeH = badgeSz + cfg.badgePadY * 2;
    const blockW = Math.max(w1, w2, cfg.showBadge ? badgeW : 0, 140);

    const hasTop = Boolean(line1 || line2);
    const topH = (line1 ? lh : 0) + (line2 ? lh : 0);
    const gapBetween = hasTop && cfg.showBadge && line3 ? 14 : 0;
    const totalH = topH + gapBetween + (cfg.showBadge && line3 ? badgeH : 0);

    const halfLogo = cfg.logoSize * 0.42;
    const anchorX = isLeft
      ? logoCxPx + halfLogo + cfg.lockupGap
      : logoCxPx - halfLogo - cfg.lockupGap - blockW;
    const startY = logoCyPx - totalH / 2;

    // Razor-sharp vertical clip-path mask wipe (matches PMGO reveal!)
    const clipW = (blockW + 26) * revealP;
    ctx.beginPath();
    if (isLeft) {
      ctx.rect(anchorX - 10, startY - 24, clipW, totalH + 48);
    } else {
      ctx.rect(anchorX + blockW + 10 - clipW, startY - 24, clipW, totalH + 48);
    }
    ctx.clip();

    const slideOffset = (1 - revealP) * (isLeft ? -24 : 24);
    const drawX = anchorX + slideOffset;
    ctx.textAlign = isLeft ? 'left' : 'right';
    const textEdgeX = isLeft ? drawX : drawX + blockW;

    let curY = startY;
    ctx.fillStyle = cfg.titleColor;
    ctx.font = `800 ${titleSz}px ${fontStr}`;
    if (line1) {
      ctx.fillText(line1, textEdgeX, curY);
      curY += lh;
    }
    if (line2) {
      ctx.fillText(line2, textEdgeX, curY);
      curY += lh;
    }
    if (cfg.showBadge && line3) {
      curY += gapBetween;
      const bx = isLeft ? drawX : drawX + blockW - badgeW;
      ctx.save();
      if (cfg.badgeSkew !== 0) {
        const sk = Math.tan((cfg.badgeSkew * Math.PI) / 180);
        ctx.translate(bx + badgeW / 2, curY + badgeH / 2);
        ctx.transform(1, 0, sk, 1, 0, 0);
        ctx.translate(-(bx + badgeW / 2), -(curY + badgeH / 2));
      }
      ctx.fillStyle = cfg.badgeBgColor;
      ctx.beginPath();
      ctx.roundRect(bx, curY, badgeW, badgeH, cfg.badgeRadius);
      ctx.fill();

      ctx.fillStyle = cfg.badgeTextColor;
      ctx.font = `800 ${badgeSz}px ${fontStr}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(line3, bx + badgeW / 2, curY + badgeH / 2 + 1);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Renders a single crisp 16:9 frame at `tMs` (0..totalMs).
   * Always clears to transparent alpha first for OBS Stinger WebM export.
   */
  function renderFrame(ctx, tMs, rawCfg, logoSource = null) {
    if (!ctx) return;
    const cfg = rawCfg || DEFAULT_STINGER3D;
    const m = getStinger3dMetrics(cfg);
    const t = Math.max(0, Math.min(m.totalMs, tMs));
    const W = STINGER3D_WIDTH;
    const H = STINGER3D_HEIGHT;

    ctx.clearRect(0, 0, W, H);
    if (t <= 0 || t >= m.totalMs) return;

    const dirSign = cfg.rotateDir === 'rtl' ? -1 : 1;
    const splitSign = cfg.splitSide === 'right' ? 1 : -1;

    // 1. Background sweep close/open synced directly with 3D logo momentum
    let closeP = 1;
    let openP = 0;
    let bgAlpha = 1;

    if (t < m.cutMs) {
      closeP = easeOutCubic(clamp01(t / m.inMs));
      if (cfg.wipeStyle === 'fade') bgAlpha = closeP;
    } else if (t > m.collapseMs + m.outMs * 0.34) {
      const pOutBg = clamp01((t - (m.collapseMs + m.outMs * 0.34)) / (m.outMs * 0.66));
      openP = easeInCubic(pOutBg);
      if (cfg.wipeStyle === 'fade') bgAlpha = 1 - openP;
    }

    ctx.save();
    ctx.globalAlpha = bgAlpha;
    if (applyWipeClip(ctx, cfg, closeP, openP)) {
      drawBackground(ctx, cfg, t / 1000);
    }
    ctx.restore();

    // 2. Exact PMGO-inspired 5-phase 3D camera & logo choreography
    let yawDeg = 0;
    let pitchDeg = 0;
    let scaleMul = 1.0;
    let offsetXPx = 0;
    let revealP = 0;
    let logoAlpha = 1;
    let sheenIntensity = 0;
    let sheenX = 0;

    const heroAngle = Math.min(72, Math.max(32, Number(cfg.startAngleDeg) || 62));

    if (t < m.cutMs) {
      // Phase 1: Giant 3/4 gleaming wall flies in from front side, sealing the cut!
      const p = easeOutCubic(clamp01(t / m.inMs));
      yawDeg = dirSign * (heroAngle + (1 - p) * 18);
      pitchDeg = (1 - p) * 4;
      scaleMul = 3.15 - p * 1.1; // 3.15x -> 2.05x dramatic close-up!
      offsetXPx = dirSign * (1 - p) * 260;
      logoAlpha = clamp01(p * 2.2);
    } else if (t < m.settleMs) {
      // Phase 2: Iconic 3/4 metallic pull-back showcasing thick beveled wall before snapping 0°
      const p = easeOutCubic(clamp01((t - m.cutMs) / m.spinMs));
      yawDeg = dirSign * heroAngle * (1 - p);
      pitchDeg = Math.sin(p * Math.PI) * 3.5;
      scaleMul = 2.05 - p * 1.05; // 2.05x -> 1.0x crisp hero lockup
      offsetXPx = 0;
    } else if (t < m.holdStartMs) {
      // Phase 3: Logo slides cleanly aside + vertical mask wipe opens condensed typography
      const p = easeOutExpo(clamp01((t - m.settleMs) / m.splitMs));
      if (cfg.showLockup) {
        offsetXPx = splitSign * cfg.splitOffsetX * p;
        revealP = p;
      }
      yawDeg = 0;
      scaleMul = 1.0;
    } else if (t < m.collapseMs) {
      // Phase 4: Readable brand hold + studio sheen sweep across white front face
      const p = m.holdMs > 0 ? clamp01((t - m.holdStartMs) / m.holdMs) : 0;
      if (cfg.showLockup) {
        offsetXPx = splitSign * cfg.splitOffsetX;
        revealP = 1;
      }
      scaleMul = 1.0 + Math.sin(p * Math.PI) * 0.022;
      yawDeg = Math.sin(p * Math.PI * 2) * 2.5;
      if (cfg.fxFaceSheen) {
        sheenIntensity = Math.sin(p * Math.PI) * 14;
        sheenX = -2.2 + p * 4.4;
      }
    } else {
      // Phase 5: Rapid text retract -> opposite 3/4 twist -> fly straight past camera!
      const outP = clamp01((t - m.collapseMs) / m.outMs);
      if (outP < 0.34) {
        const tp = easeInCubic(outP / 0.34);
        if (cfg.showLockup) {
          offsetXPx = splitSign * cfg.splitOffsetX * (1 - tp);
          revealP = 1 - tp;
        }
        yawDeg = -dirSign * (tp * 18);
        scaleMul = 1.0 + tp * 0.14;
      } else {
        const fp = easeInCubic((outP - 0.34) / 0.66);
        offsetXPx = -dirSign * fp * 140;
        revealP = 0;
        yawDeg = -dirSign * (18 + fp * (heroAngle - 6));
        pitchDeg = -fp * 5;
        scaleMul = 1.14 + fp * 2.85; // 1.14x -> 3.99x crisp fly-through!
        logoAlpha = 1 - clamp01((fp - 0.72) / 0.28);
      }
    }

    const logoCxPx = W / 2 + offsetXPx;
    const logoCyPx = H / 2;

    // 3. Crisp mask-wiped typography behind logo front edge
    if (revealP > 0.01 && logoAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logoAlpha;
      drawLockupText(ctx, cfg, logoCxPx, logoCyPx, revealP);
      ctx.restore();
    }

    // 4. Render True WebGL PBR 3D Extruded Mesh and composite cleanly onto 2D output canvas
    const ctxLost = glRenderer?.getContext?.()?.isContextLost?.() === true;
    if (!webglFailed && !ctxLost && glRenderer && scene && camera && logoGroup && logoAlpha > 0.01) {
      rebuildLogoGeometry(logoSource, cfg);

      // Map 1080p pixel dimensions exactly into Three.js camera frustum at Z=0
      const camDist = camera.position.z;
      const visH = 2 * Math.tan((camera.fov * Math.PI) / 360) * camDist;
      const visW = visH * camera.aspect;
      const worldPerPxY = visH / H;
      const worldPerPxX = visW / W;

      // Normalized mesh max dimension is 2.0 world units
      const baseWorldScale = (cfg.logoSize * worldPerPxY) / 2.0;
      const finalScale = baseWorldScale * scaleMul;

      logoGroup.position.set(offsetXPx * worldPerPxX, 0, 0);
      logoGroup.scale.set(finalScale, finalScale, finalScale);
      logoGroup.rotation.set(
        (pitchDeg * Math.PI) / 180,
        (yawDeg * Math.PI) / 180,
        0
      );

      if (sheenLight) {
        sheenLight.intensity = sheenIntensity;
        sheenLight.position.set(offsetXPx * worldPerPxX + sheenX, 0.35, 3.0);
      }

      glRenderer.setRenderTarget(null);
      glRenderer.clear(true, true, true);
      glRenderer.render(scene, camera);
      // Force synchronous GPU flush so offscreen frame-stepped WebM capture never reads an empty framebuffer
      glRenderer.getContext()?.finish?.();

      ctx.save();
      ctx.globalAlpha = logoAlpha;
      if (cfg.fxDropShadow && Math.abs(yawDeg) < 35 && scaleMul < 1.5) {
        ctx.shadowColor = 'rgba(0,0,0,0.42)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetX = -Math.sin((yawDeg * Math.PI) / 180) * 14;
        ctx.shadowOffsetY = 10;
      }
      ctx.drawImage(glCanvas, 0, 0, W, H);
      ctx.restore();
    } else if (logoAlpha > 0.01 && logoSource) {
      // Safe 2D fallback ONLY if WebGL context is unavailable or lost on legacy GPUs
      const sw = logoSource.naturalWidth || logoSource.width || cfg.logoSize;
      const sh = logoSource.naturalHeight || logoSource.height || cfg.logoSize;
      const box = cfg.logoSize * scaleMul;
      const fit = Math.min(box / Math.max(1, sw), box / Math.max(1, sh));
      const cosY = Math.max(0.08, Math.abs(Math.cos((yawDeg * Math.PI) / 180)));
      const dw = sw * fit;
      const dh = sh * fit;
      ctx.save();
      ctx.globalAlpha = logoAlpha;
      ctx.translate(logoCxPx, logoCyPx);
      ctx.scale(cosY, 1);
      ctx.drawImage(logoSource, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
  }

  function dispose() {
    try {
      mesh?.geometry?.dispose();
      faceMat?.dispose();
      wallMat?.dispose();
      faceGradTex?.dispose();
      wallGradTex?.dispose();
      origLogoTex?.dispose();
      envRT?.dispose();
      glRenderer?.dispose();
    } catch {
      // Safe cleanup on unmount
    }
  }

  return {
    renderFrame,
    dispose,
    isWebGL: !webglFailed,
  };
}
