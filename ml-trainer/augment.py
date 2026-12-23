"""
Day-1 Synthetic Translucent-Noise Augmentation & Rust-Parity 16x24 Preprocessor.

Tensor Contract (locked with src-tauri/src/broadcast/vision_preprocess.rs):
  - Tensor shape: NCHW [1, 24, 16] float32 (C=1, H=24, W=16)
  - Range: continuous 0.0..1.0 (NO binary thresholding)
  - Aspect-preserving fit into 14x22 centered inside 16x24
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

TENSOR_W = 16
TENSOR_H = 24
NUM_CLASSES = 11  # 0..9 + 10=NOISE/SLASH
CLASS_FOLDERS = [str(i) for i in range(10)] + ["10_noise"]


def preprocess_crop_to_tensor_16x24(
    rgb_or_bgr: np.ndarray,
    region_type: str = "KILL_HEADER",
    is_bgr: bool = True,
) -> np.ndarray:
    """
    Replicates Rust `vision_preprocess::build_continuous_tensor_16x24` cleanly:
      - SLOT: Max-Channel max(R, G, B) so colored slots (cyan/gold/red/purple/green) stay bright.
      - KILL_HEADER: BT.601 grayscale + local percentile contrast stretch.
      - Aspect-preserving bilinear resize into 14x22 centered in 16x24 float32 [0.0..1.0].
    Returns ndarray shape (1, 24, 16), dtype float32.
    """
    if rgb_or_bgr is None or rgb_or_bgr.size == 0:
        return np.zeros((1, TENSOR_H, TENSOR_W), dtype=np.float32)

    if rgb_or_bgr.ndim == 2:
        plane = rgb_or_bgr.astype(np.float32)
    else:
        if is_bgr:
            b, g, r = rgb_or_bgr[:, :, 0], rgb_or_bgr[:, :, 1], rgb_or_bgr[:, :, 2]
        else:
            r, g, b = rgb_or_bgr[:, :, 0], rgb_or_bgr[:, :, 1], rgb_or_bgr[:, :, 2]

        if region_type.upper() == "SLOT":
            plane = np.maximum(np.maximum(r, g), b).astype(np.float32)
        else:
            plane = (
                0.299 * r.astype(np.float32)
                + 0.587 * g.astype(np.float32)
                + 0.114 * b.astype(np.float32)
            )

    ch, cw = plane.shape
    if cw == 0 or ch == 0:
        return np.zeros((1, TENSOR_H, TENSOR_W), dtype=np.float32)

    flat = np.sort(plane.reshape(-1))
    bg_ref = float(flat[int(round((flat.size - 1) * 0.20))])
    max_ref = float(flat[int(round((flat.size - 1) * 0.98))])
    denom = max(max_ref - bg_ref, 20.0)
    norm_src = np.clip((plane - bg_ref) / denom, 0.0, 1.0).astype(np.float32)

    # Exact aspect-preserving fit inside 14x22 centered on 16x24
    scale = min(14.0 / float(cw), 22.0 / float(ch))
    dst_w = max(1, min(TENSOR_W, int(round(cw * scale))))
    dst_h = max(1, min(TENSOR_H, int(round(ch * scale))))
    pad_x = (TENSOR_W - dst_w) // 2
    pad_y = (TENSOR_H - dst_h) // 2

    resized = cv2.resize(norm_src, (dst_w, dst_h), interpolation=cv2.INTER_LINEAR)
    canvas = np.zeros((TENSOR_H, TENSOR_W), dtype=np.float32)
    canvas[pad_y : pad_y + dst_h, pad_x : pad_x + dst_w] = np.clip(resized, 0.0, 1.0)
    return canvas[np.newaxis, :, :]


def _render_synthetic_digit_patch(digit: int, rng: np.random.Generator) -> np.ndarray:
    """Renders crisp condensed HUD-like digit glyph patch when a class has scarce real crops."""
    h, w = 36, 24
    canvas_u8 = np.zeros((h, w), dtype=np.uint8)
    fonts = [cv2.FONT_HERSHEY_SIMPLEX, cv2.FONT_HERSHEY_DUPLEX, cv2.FONT_HERSHEY_COMPLEX_SMALL]
    font = int(rng.choice(fonts))
    scale = float(rng.uniform(0.75, 0.95))
    thickness = int(rng.choice([1, 2]))
    text = str(digit)
    (tw, th), _ = cv2.getTextSize(text, font, scale, thickness)
    x = max(1, (w - tw) // 2 + int(rng.integers(-1, 2)))
    y = min(h - 2, max(th + 2, (h + th) // 2 + int(rng.integers(-1, 2))))
    cv2.putText(canvas_u8, text, (x, y), font, scale, 255, thickness, cv2.LINE_AA)
    canvas = canvas_u8.astype(np.float32) / 255.0
    ys, xs = np.where(canvas > 0.15)
    if ys.size > 0 and xs.size > 0:
        y0, y1 = max(0, int(ys.min()) - 1), min(h, int(ys.max()) + 2)
        x0, x1 = max(0, int(xs.min()) - 1), min(w, int(xs.max()) + 2)
        canvas = canvas[y0:y1, x0:x1]
    return np.clip(canvas, 0.0, 1.0)


def _render_noise_patch(rng: np.random.Generator) -> np.ndarray:
    """Generates realistic 10_noise patches: slashes '/', borders, dark clouds, clipped fragments."""
    h = int(rng.integers(18, 32))
    w = int(rng.integers(10, 22))
    patch = np.zeros((h, w, 3), dtype=np.float32)

    bg_base = rng.uniform(12.0, 48.0, size=(1, 1, 3))
    patch += bg_base

    mode = int(rng.integers(0, 4))
    if mode == 0:
        # Diagonal '/' slash fragment often touching kill strip
        x0 = int(rng.integers(1, max(2, w // 3)))
        x1 = int(rng.integers(max(x0 + 2, (2 * w) // 3), max(x0 + 3, w - 1)))
        col = float(rng.uniform(140.0, 240.0))
        cv2.line(patch, (x0, h - 2), (x1, 2), (col, col, col), thickness=int(rng.choice([1, 2])), lineType=cv2.LINE_AA)
    elif mode == 1:
        # Vertical card divider line / stray edge artifact
        vx = int(rng.integers(0, w))
        col = rng.uniform(90.0, 210.0, size=(3,))
        cv2.line(patch, (vx, 0), (vx, h - 1), tuple(float(c) for c in col), thickness=int(rng.choice([1, 2])))
    elif mode == 2:
        # Half-clipped edge fragment / speckle from 'E' of Eliminations
        for _ in range(int(rng.integers(1, 3))):
            cx = int(rng.integers(0, w))
            cy = int(rng.integers(0, h))
            rad = int(rng.integers(2, 5))
            cv2.circle(patch, (cx, cy), rad, (170.0, 170.0, 170.0), -1)
    else:
        # Pure translucent cloud / flare background with no glyph
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        grad = (xx / max(1, w)) * rng.uniform(25.0, 90.0) + (yy / max(1, h)) * rng.uniform(15.0, 60.0)
        patch[:, :, 0] += grad * 0.5
        patch[:, :, 1] += grad * 0.8
        patch[:, :, 2] += grad * 1.1

    return np.clip(patch, 0.0, 255.0).astype(np.uint8)


def augment_bgr_crop(
    bgr: np.ndarray,
    region_type: str,
    rng: np.random.Generator,
    force_dimmed: Optional[bool] = None,
) -> np.ndarray:
    """
    Applies realistic GameLoop translucent-noise augmentations in color space BEFORE continuous
    tensor normalization:
      - Random background bleed (gradients, smoke clouds, warm orange flare patches)
      - Dead-row dimming compression
      - Colored slot tints (cyan/gold/red/purple/green) for SLOT crops
      - Micro geometric jitter (+-1.5px shift, +-4% scale), subtle blur, JPEG compression
    """
    img = bgr.astype(np.float32).copy()
    h, w = img.shape[:2]

    # Subtle geometric jitter (+-1.5px shift, +-4% scale)
    scale = float(rng.uniform(0.96, 1.04))
    tx = float(rng.uniform(-1.5, 1.5))
    ty = float(rng.uniform(-1.5, 1.5))
    M = np.array([[scale, 0.0, tx], [0.0, scale, ty]], dtype=np.float32)
    border_val = tuple(float(v) for v in np.median(img.reshape(-1, 3), axis=0))
    img = cv2.warpAffine(
        img,
        M,
        (w, h),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=border_val,
    )

    # Colored slot variation if SLOT or randomly for diversity
    if region_type.upper() == "SLOT" and rng.random() < 0.75:
        palettes = [
            np.array([1.0, 0.85, 0.15]),  # Cyan (BGR)
            np.array([0.20, 0.82, 1.0]),  # Gold (BGR)
            np.array([0.25, 0.25, 1.0]),  # Red (BGR)
            np.array([0.95, 0.35, 0.82]), # Purple (BGR)
            np.array([0.35, 0.95, 0.40]), # Green (BGR)
        ]
        tint = palettes[int(rng.integers(0, len(palettes)))]
        lum = np.max(img, axis=2, keepdims=True)
        bg_est = float(np.percentile(lum, 20))
        fg = np.clip((lum - bg_est) / 220.0, 0.0, 1.0)
        img = img * (1.0 - 0.65 * fg) + (fg * 240.0 * tint.reshape(1, 1, 3)) * 0.65

    # Semi-transparent background bleed: random gradient + smoke blob + warm orange flare
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    if rng.random() < 0.80:
        gx = float(rng.uniform(-25.0, 35.0))
        gy = float(rng.uniform(-20.0, 30.0))
        bleed = (xx / max(1.0, w - 1.0)) * gx + (yy / max(1.0, h - 1.0)) * gy
        img += bleed[:, :, np.newaxis]

    if rng.random() < 0.65:
        # Cloud / smoke / orange flare Gaussian blob behind card
        cx = float(rng.uniform(0.0, max(1.0, w)))
        cy = float(rng.uniform(0.0, max(1.0, h)))
        sigma = float(rng.uniform(max(3.0, min(w, h) * 0.35), max(6.0, max(w, h) * 0.9)))
        blob = np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2.0 * sigma * sigma))
        if rng.random() < 0.5:
            # Warm orange flare (BGR)
            flare = np.array([18.0, 85.0, 155.0], dtype=np.float32) * float(rng.uniform(0.25, 0.70))
        else:
            # Bright smoke/cloud
            val = float(rng.uniform(25.0, 85.0))
            flare = np.array([val, val, val], dtype=np.float32)
        img += blob[:, :, np.newaxis] * flare.reshape(1, 1, 3)

    # Dead-row dimming compression
    is_dimmed = force_dimmed if force_dimmed is not None else (rng.random() < 0.38)
    if is_dimmed:
        factor = float(rng.uniform(0.38, 0.68))
        lift = float(rng.uniform(8.0, 26.0))
        img = img * factor + lift

    # Slight motion/emulator blur
    if rng.random() < 0.55:
        k = int(rng.choice([3]))
        img = cv2.GaussianBlur(img, (k, k), sigmaX=float(rng.uniform(0.3, 0.85)))

    # Emulator scaling & JPEG compression artifacts
    out_u8 = np.clip(img, 0.0, 255.0).astype(np.uint8)
    if rng.random() < 0.60:
        q = int(rng.integers(52, 88))
        ok, enc = cv2.imencode(".jpg", out_u8, [int(cv2.IMWRITE_JPEG_QUALITY), q])
        if ok:
            dec = cv2.imdecode(enc, cv2.IMREAD_COLOR)
            if dec is not None:
                out_u8 = dec

    return out_u8


def load_real_crops_by_class(data_dir: Path) -> Dict[int, List[Tuple[np.ndarray, str]]]:
    """
    Loads real PNG crops exported by Rust into `raw_dataset/<0..9 | 10_noise>/`
    alongside `metadata.json` (`regionType`) when available.
    """
    meta_by_file: Dict[str, str] = {}
    meta_path = data_dir / "metadata.json"
    if meta_path.is_file():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            for item in meta.get("samples", []):
                rel = str(item.get("file", "")).replace("\\", "/")
                meta_by_file[rel] = str(item.get("regionType", "KILL_HEADER"))
        except Exception:
            pass

    by_class: Dict[int, List[Tuple[np.ndarray, str]]] = {i: [] for i in range(NUM_CLASSES)}
    for cls_idx, folder in enumerate(CLASS_FOLDERS):
        cls_dir = data_dir / folder
        if not cls_dir.is_dir():
            continue
        for p in sorted(cls_dir.glob("*.png")):
            img = cv2.imread(str(p), cv2.IMREAD_COLOR)
            if img is None or img.size == 0:
                continue
            rel = f"{folder}/{p.name}"
            region_type = meta_by_file.get(rel, "SLOT" if cls_idx >= 0 and "slot" in p.name.lower() else "KILL_HEADER")
            by_class[cls_idx].append((img, region_type))
    return by_class


def build_augmented_dataset(
    data_dir: Path,
    target_per_class: int = 600,
    seed: int = 42,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, Dict[str, int]]:
    """
    Returns `(X_train, y_train, X_val, y_val, real_counts)` with tensors in `NCHW [N, 1, 24, 16]`
    `float32` `0.0..1.0`. Reserves real crops for validation cleanly before augmentation when >=2
    real samples exist for a class.
    """
    rng = np.random.default_rng(seed)
    real_by_cls = load_real_crops_by_class(data_dir)
    real_counts = {CLASS_FOLDERS[i]: len(real_by_cls[i]) for i in range(NUM_CLASSES)}

    x_train_list: List[np.ndarray] = []
    y_train_list: List[int] = []
    x_val_list: List[np.ndarray] = []
    y_val_list: List[int] = []

    for cls_idx in range(NUM_CLASSES):
        real_items = list(real_by_cls[cls_idx])
        rng.shuffle(real_items)

        # Hold out ~20% of real samples (when >= 2 real samples exist) so val sees real held-out digits
        if len(real_items) >= 2:
            val_split = max(1, int(round(len(real_items) * 0.20)))
            val_real = real_items[:val_split]
            train_real = real_items[val_split:]
        else:
            val_real = []
            train_real = real_items

        # Unmodified held-out real tensors + light translucent val copies so val covers all 11 classes
        for img, rtype in val_real:
            x_val_list.append(preprocess_crop_to_tensor_16x24(img, region_type=rtype, is_bgr=True))
            y_val_list.append(cls_idx)

        val_needed = max(25, target_per_class // 8) - len(val_real)
        for _ in range(max(0, val_needed)):
            if cls_idx == 10:
                seed_bgr = _render_noise_patch(rng)
                rtype = "KILL_HEADER"
            elif val_real:
                seed_bgr, rtype = val_real[int(rng.integers(0, len(val_real)))]
            elif train_real and len(real_items) == 1:
                seed_bgr, rtype = train_real[0]
            else:
                alpha = _render_synthetic_digit_patch(cls_idx, rng)
                rgb_val = (alpha * rng.uniform(170.0, 245.0) + rng.uniform(15.0, 35.0)).astype(np.uint8)
                seed_bgr = np.repeat(rgb_val[:, :, np.newaxis], 3, axis=2)
                rtype = "SLOT" if rng.random() < 0.35 else "KILL_HEADER"

            aug_bgr = augment_bgr_crop(seed_bgr, rtype, rng)
            x_val_list.append(preprocess_crop_to_tensor_16x24(aug_bgr, region_type=rtype, is_bgr=True))
            y_val_list.append(cls_idx)

        # Include clean real train crops first
        for img, rtype in train_real:
            x_train_list.append(preprocess_crop_to_tensor_16x24(img, region_type=rtype, is_bgr=True))
            y_train_list.append(cls_idx)

        # Synthesize augmented training crops up to target_per_class (total across 11 classes = 6,600+)
        rem = max(0, target_per_class - len(train_real))
        for _ in range(rem):
            if cls_idx == 10:
                if train_real and rng.random() < 0.45:
                    seed_bgr, rtype = train_real[int(rng.integers(0, len(train_real)))]
                else:
                    seed_bgr = _render_noise_patch(rng)
                    rtype = "KILL_HEADER"
            elif train_real and rng.random() < 0.82:
                seed_bgr, rtype = train_real[int(rng.integers(0, len(train_real)))]
            else:
                alpha = _render_synthetic_digit_patch(cls_idx, rng)
                rgb_val = (alpha * rng.uniform(175.0, 248.0) + rng.uniform(14.0, 36.0)).astype(np.uint8)
                seed_bgr = np.repeat(rgb_val[:, :, np.newaxis], 3, axis=2)
                rtype = "SLOT" if rng.random() < 0.35 else "KILL_HEADER"

            aug_bgr = augment_bgr_crop(seed_bgr, rtype, rng)
            x_train_list.append(preprocess_crop_to_tensor_16x24(aug_bgr, region_type=rtype, is_bgr=True))
            y_train_list.append(cls_idx)

    X_train = np.stack(x_train_list, axis=0).astype(np.float32)
    y_train = np.array(y_train_list, dtype=np.int64)
    X_val = np.stack(x_val_list, axis=0).astype(np.float32)
    y_val = np.array(y_val_list, dtype=np.int64)

    perm_tr = rng.permutation(len(y_train))
    perm_va = rng.permutation(len(y_val))
    return X_train[perm_tr], y_train[perm_tr], X_val[perm_va], y_val[perm_va], real_counts
