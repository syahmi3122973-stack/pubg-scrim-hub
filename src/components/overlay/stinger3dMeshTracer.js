/**
 * Pure JS PNG/SVG alpha silhouette -> smoothed THREE.Shape[] contour tracer.
 * Uses Marching Squares + Douglas-Peucker simplification + Chaikin corner smoothing
 * + exact point-in-polygon hole nesting so ANY transparent logo PNG becomes a
 * razor-sharp True 3D Extruded Mesh with crisp bevels and holes.
 */
import * as THREE from 'three';

function signedArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function perpDist(pt, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq));
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy));
}

function simplifyClosedRing(pts, eps = 0.85) {
  if (pts.length <= 6) return pts;
  const rdp = (arr, out) => {
    if (arr.length <= 2) return;
    let maxD = 0;
    let idx = 0;
    const first = arr[0];
    const last = arr[arr.length - 1];
    for (let i = 1; i < arr.length - 1; i += 1) {
      const d = perpDist(arr[i], first, last);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > eps) {
      rdp(arr.slice(0, idx + 1), out);
      out.push(arr[idx]);
      rdp(arr.slice(idx), out);
    }
  };

  // Split ring at farthest vertex from index 0 so closed curve simplifies symmetrically
  let farIdx = Math.floor(pts.length / 2);
  let farD = -1;
  for (let i = 1; i < pts.length; i += 1) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > farD) {
      farD = d;
      farIdx = i;
    }
  }
  const partA = pts.slice(0, farIdx + 1);
  const partB = [...pts.slice(farIdx), pts[0]];
  const resA = [partA[0]];
  rdp(partA, resA);
  resA.push(partA[partA.length - 1]);
  const resB = [];
  rdp(partB, resB);
  const combined = [...resA, ...resB];
  return combined.length >= 3 ? combined : pts;
}

function chaikinSmoothClosed(pts, passes = 2) {
  let cur = pts;
  for (let p = 0; p < passes; p += 1) {
    if (cur.length < 3 || cur.length > 600) break;
    const next = [];
    for (let i = 0; i < cur.length; i += 1) {
      const a = cur[i];
      const b = cur[(i + 1) % cur.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Preserve sharp corners on long straight architectural edges
      if (len > 22) {
        next.push(a);
      } else {
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
    }
    cur = next;
  }
  return cur;
}

function keyPt(x, y) {
  return `${Math.round(x * 2)},${Math.round(y * 2)}`;
}

/**
 * Extract closed vector rings from binary/alpha grid using Marching Squares.
 * Coordinates returned in grid space with Y flipped downward (standard canvas space).
 */
function marchingSquaresContours(alphaGrid, w, h, threshold = 110) {
  const sample = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    return alphaGrid[y * w + x] >= threshold ? 1 : 0;
  };
  const val = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    return alphaGrid[y * w + x];
  };
  const interp = (aVal, bVal) => {
    const d = bVal - aVal;
    if (Math.abs(d) < 1e-4) return 0.5;
    return Math.max(0.05, Math.min(0.95, (threshold - aVal) / d));
  };

  // Directed segments (inside on left) so outer rings & holes chain unambiguously
  const adj = new Map();
  const segments = [];
  const addSeg = (ax, ay, bx, by) => {
    const seg = { ax, ay, bx, by, used: false };
    const id = segments.length;
    segments.push(seg);
    const k = keyPt(ax, ay);
    let list = adj.get(k);
    if (!list) {
      list = [];
      adj.set(k, list);
    }
    list.push(id);
  };

  for (let y = -1; y < h; y += 1) {
    for (let x = -1; x < w; x += 1) {
      const tl = sample(x, y);
      const tr = sample(x + 1, y);
      const br = sample(x + 1, y + 1);
      const bl = sample(x, y + 1);
      const mask = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (mask === 0 || mask === 15) continue;

      const vTL = val(x, y);
      const vTR = val(x + 1, y);
      const vBR = val(x + 1, y + 1);
      const vBL = val(x, y + 1);

      const T = [x + interp(vTL, vTR), y];
      const R = [x + 1, y + interp(vTR, vBR)];
      const B = [x + interp(vBL, vBR), y + 1];
      const L = [x, y + interp(vTL, vBL)];

      // Standard oriented cases keeping solid region on the right of each directed segment
      switch (mask) {
        case 1:
          addSeg(B[0], B[1], L[0], L[1]);
          break;
        case 2:
          addSeg(R[0], R[1], B[0], B[1]);
          break;
        case 3:
          addSeg(R[0], R[1], L[0], L[1]);
          break;
        case 4:
          addSeg(T[0], T[1], R[0], R[1]);
          break;
        case 5: {
          const center = (vTL + vTR + vBR + vBL) * 0.25;
          if (center >= threshold) {
            addSeg(T[0], T[1], L[0], L[1]);
            addSeg(B[0], B[1], R[0], R[1]);
          } else {
            addSeg(T[0], T[1], R[0], R[1]);
            addSeg(B[0], B[1], L[0], L[1]);
          }
          break;
        }
        case 6:
          addSeg(T[0], T[1], B[0], B[1]);
          break;
        case 7:
          addSeg(T[0], T[1], L[0], L[1]);
          break;
        case 8:
          addSeg(L[0], L[1], T[0], T[1]);
          break;
        case 9:
          addSeg(B[0], B[1], T[0], T[1]);
          break;
        case 10: {
          const center = (vTL + vTR + vBR + vBL) * 0.25;
          if (center >= threshold) {
            addSeg(L[0], L[1], B[0], B[1]);
            addSeg(R[0], R[1], T[0], T[1]);
          } else {
            addSeg(L[0], L[1], T[0], T[1]);
            addSeg(R[0], R[1], B[0], B[1]);
          }
          break;
        }
        case 11:
          addSeg(R[0], R[1], T[0], T[1]);
          break;
        case 12:
          addSeg(L[0], L[1], R[0], R[1]);
          break;
        case 13:
          addSeg(B[0], B[1], R[0], R[1]);
          break;
        case 14:
          addSeg(L[0], L[1], B[0], B[1]);
          break;
        default:
          break;
      }
    }
  }

  const loops = [];
  const MAX_LOOPS = 64;
  for (let i = 0; i < segments.length && loops.length < MAX_LOOPS; i += 1) {
    if (segments[i].used) continue;
    const loop = [];
    let cur = segments[i];
    let guard = 0;
    const maxSteps = Math.min(segments.length + 2, 1800);
    while (cur && !cur.used && guard < maxSteps) {
      cur.used = true;
      loop.push([cur.ax, cur.ay]);
      const nextList = adj.get(keyPt(cur.bx, cur.by));
      if (!nextList || nextList.length === 0) break;
      let chosen = null;
      for (let k = 0; k < nextList.length; k += 1) {
        const cand = segments[nextList[k]];
        if (!cand.used) {
          chosen = cand;
          break;
        }
      }
      cur = chosen;
      guard += 1;
    }
    if (loop.length >= 6) loops.push(loop);
  }
  return loops;
}

/**
 * Traces ANY HTMLImageElement / HTMLCanvasElement into normalized THREE.Shape[]
 * (centered at 0,0 with bounding max dimension = 2.0 world units) plus UV bounds
 * for razor-sharp original-color front-face mapping.
 */
export function traceLogoToShapes(imageSource, gridMax = 240) {
  if (!imageSource || typeof document === 'undefined') return null;
  const sw = imageSource.naturalWidth || imageSource.width || 0;
  const sh = imageSource.naturalHeight || imageSource.height || 0;
  if (!sw || !sh) return null;

  const pad = 4;
  const innerMax = gridMax - pad * 2;
  const scale = innerMax / Math.max(sw, sh);
  const drawW = Math.max(4, Math.round(sw * scale));
  const drawH = Math.max(4, Math.round(sh * scale));
  const gw = drawW + pad * 2;
  const gh = drawH + pad * 2;

  const c = document.createElement('canvas');
  c.width = gw;
  c.height = gh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, gw, gh);
  ctx.drawImage(imageSource, pad, pad, drawW, drawH);

  let data;
  try {
    data = ctx.getImageData(0, 0, gw, gh).data;
  } catch {
    return null;
  }

  // Detect if uploaded image is opaque JPG (no transparency) -> use clean brightness cutout
  let transparentPixels = 0;
  const totalPixels = gw * gh;
  const alphaGrid = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const a = data[i * 4 + 3];
    alphaGrid[i] = a;
    if (a < 200) transparentPixels += 1;
  }

  const isOpaque = transparentPixels < totalPixels * 0.04;
  if (isOpaque) {
    // Sample 4 corner colors to cleanly isolate logo from solid background
    const corners = [0, gw - 1, (gh - 1) * gw, gh * gw - 1];
    let br = 0;
    let bg = 0;
    let bb = 0;
    corners.forEach((idx) => {
      br += data[idx * 4];
      bg += data[idx * 4 + 1];
      bb += data[idx * 4 + 2];
    });
    br /= 4;
    bg /= 4;
    bb /= 4;
    for (let i = 0; i < totalPixels; i += 1) {
      const dist = Math.hypot(
        data[i * 4] - br,
        data[i * 4 + 1] - bg,
        data[i * 4 + 2] - bb
      );
      alphaGrid[i] = dist > 42 ? 255 : 0;
    }
  }

  const rawLoops = marchingSquaresContours(alphaGrid, gw, gh, 120);
  if (rawLoops.length === 0) return null;

  // Simplify + smooth + compute signed areas & bounding boxes
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const processed = rawLoops
    .map((ring) => {
      const rawArea = signedArea(ring);
      if (Math.abs(rawArea) < 18) return null; // Drop tiny speckle noise
      const simp = simplifyClosedRing(ring, 0.72);
      const smooth = chaikinSmoothClosed(simp, 2);
      const area = signedArea(smooth);
      if (smooth.length < 3 || Math.abs(area) < 18) return null;
      let bMinX = Infinity;
      let bMinY = Infinity;
      let bMaxX = -Infinity;
      let bMaxY = -Infinity;
      for (let i = 0; i < smooth.length; i += 1) {
        const px = smooth[i][0];
        const py = smooth[i][1];
        if (px < bMinX) bMinX = px;
        if (py < bMinY) bMinY = py;
        if (px > bMaxX) bMaxX = px;
        if (py > bMaxY) bMaxY = py;
      }
      if (bMinX < minX) minX = bMinX;
      if (bMinY < minY) minY = bMinY;
      if (bMaxX > maxX) maxX = bMaxX;
      if (bMaxY > maxY) maxY = bMaxY;
      return { pts: smooth, area, absArea: Math.abs(area), bMinX, bMinY, bMaxX, bMaxY };
    })
    .filter(Boolean)
    .sort((a, b) => b.absArea - a.absArea);

  if (processed.length === 0) return null;

  // Determine nesting depth via point-in-polygon so islands-inside-holes work cleanly too!
  const nodes = processed.map((item, idx) => {
    const testPt = item.pts[0];
    let parentIdx = -1;
    let depth = 0;
    for (let j = 0; j < processed.length; j += 1) {
      if (j === idx || processed[j].absArea <= item.absArea) continue;
      const p = processed[j];
      if (testPt[0] < p.bMinX || testPt[0] > p.bMaxX || testPt[1] < p.bMinY || testPt[1] > p.bMaxY) {
        continue;
      }
      if (pointInPolygon(testPt[0], testPt[1], p.pts)) {
        depth += 1;
        parentIdx = j; // Since sorted descending by area, last hit is immediate tightest parent
      }
    }
    return { ...item, parentIdx, depth, isHole: depth % 2 === 1 };
  });

  // Normalize to centered 3D world space (max side = 2.0, Y upward)
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const normScale = 2.0 / Math.max(1, maxX - minX, maxY - minY);
  const toWorld = (px, py) => [(px - cx) * normScale, -(py - cy) * normScale];

  const shapesByNodeIdx = new Map();
  const rootShapes = [];

  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (n.isHole) continue;
    const shape = new THREE.Shape();
    const wPts = n.pts.map(([x, y]) => toWorld(x, y));
    // Ensure outer ring CCW in world Y-up space
    if (signedArea(wPts) < 0) wPts.reverse();
    shape.moveTo(wPts[0][0], wPts[0][1]);
    for (let k = 1; k < wPts.length; k += 1) {
      shape.lineTo(wPts[k][0], wPts[k][1]);
    }
    shape.closePath();
    shapesByNodeIdx.set(i, shape);
    rootShapes.push(shape);
  }

  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (!n.isHole || n.parentIdx < 0) continue;
    const parentShape = shapesByNodeIdx.get(n.parentIdx);
    if (!parentShape) continue;
    const hole = new THREE.Path();
    const hPts = n.pts.map(([x, y]) => toWorld(x, y));
    // Ensure hole ring CW in world Y-up space
    if (signedArea(hPts) > 0) hPts.reverse();
    hole.moveTo(hPts[0][0], hPts[0][1]);
    for (let k = 1; k < hPts.length; k += 1) {
      hole.lineTo(hPts[k][0], hPts[k][1]);
    }
    hole.closePath();
    parentShape.holes.push(hole);
  }

  return {
    shapes: rootShapes,
    // Exact UV mapping rectangle inside the original image for crisp 'original' color mode
    uvMap: {
      uMin: (minX - pad) / drawW,
      uMax: (maxX - pad) / drawW,
      vMin: 1 - (maxY - pad) / drawH,
      vMax: 1 - (minY - pad) / drawH,
      wMinX: (minX - cx) * normScale,
      wMaxX: (maxX - cx) * normScale,
      wMinY: -(maxY - cy) * normScale,
      wMaxY: -(minY - cy) * normScale,
    },
  };
}

/**
 * Pure mathematical Bezier default esports emblem (infinite sharpness at 4K!).
 * Mirrors the sharp angular shield / winged G-blade aesthetic of Tier-1 tournaments.
 */
export function buildDefaultEsportsEmblemShapes() {
  const shapes = [];

  // 1. Left sweeping curved shield wing
  const s1 = new THREE.Shape();
  s1.moveTo(-0.56, 0.42);
  s1.quadraticCurveTo(-0.84, -0.22, -0.02, -0.96);
  s1.lineTo(0.20, -0.74);
  s1.quadraticCurveTo(-0.46, -0.18, -0.34, 0.30);
  s1.closePath();
  shapes.push(s1);

  // 2. Top helmet / crest blades (3 razor fins)
  const s2 = new THREE.Shape();
  s2.moveTo(-0.34, 0.38);
  s2.quadraticCurveTo(-0.24, 0.80, 0.30, 0.98);
  s2.lineTo(0.36, 0.82);
  s2.lineTo(0.18, 0.72);
  s2.lineTo(0.28, 0.62);
  s2.lineTo(0.08, 0.52);
  s2.lineTo(0.16, 0.42);
  s2.lineTo(-0.18, 0.16);
  s2.closePath();
  shapes.push(s2);

  // 3. Central bold geometric G-blade core
  const s3 = new THREE.Shape();
  s3.moveTo(-0.26, -0.06);
  s3.lineTo(0.28, 0.44);
  s3.lineTo(0.56, 0.18);
  s3.quadraticCurveTo(0.68, -0.26, 0.02, -0.74);
  s3.lineTo(-0.16, -0.54);
  s3.quadraticCurveTo(0.30, -0.20, 0.28, 0.08);
  s3.lineTo(0.12, 0.20);
  s3.lineTo(-0.10, -0.18);
  s3.closePath();
  shapes.push(s3);

  // 4. Right outer speed fang
  const s4 = new THREE.Shape();
  s4.moveTo(0.52, 0.30);
  s4.quadraticCurveTo(0.92, -0.06, 0.58, -0.68);
  s4.lineTo(0.44, -0.54);
  s4.quadraticCurveTo(0.66, -0.12, 0.40, 0.16);
  s4.closePath();
  shapes.push(s4);

  return {
    shapes,
    uvMap: null,
  };
}
